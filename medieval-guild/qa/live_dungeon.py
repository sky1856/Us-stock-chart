#!/usr/bin/env python3
"""《다크 솔트》 실화면 E2E 검증 + 캡처.

헤드리스 Chromium(SwiftShader WebGL)으로 실제 게임을 플레이한다:
  타이틀 → 시작(거점 마을·1막 컷신/스토리) → 심연 포탈 1층 → 전투(화염 휠윈드) → 드롭/루팅
  → 3층 보스 레이드(아즈고라스·광폭화·예고 장판) → 전설 빛기둥 → 승리 → 장비/연대기 드로어
데스크톱(1440×900)과 모바일(844×390) 모두 실행하고 콘솔 에러·HTTP 404 0건을 확인한다.

사용: python3 qa/live_dungeon.py [--shots-dir /workspace/downloads] [--mobile-only|--desktop-only]
"""
import argparse
import functools
import http.server
import json
import os
import socketserver
import sys
import threading
import time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser(
    '~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
)
LITE = False  # --lite: Batch 1 필수 캡처만 남기고 레거시 캡처를 건너뛴다(저사양 SwiftShader 시간 절약)
PARTIAL = []  # 예외 시에도 진행 기록을 보존(디버그)
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def start_server():
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def shot(pg, path):
    for _ in range(4):
        try:
            pg.wait_for_timeout(180)
            pg.screenshot(path=path, timeout=15000)
            return True
        except Exception:
            pg.wait_for_timeout(500)
    return False


def sj(pg, expr, arg=None):
    return pg.evaluate(expr, arg)


def handle_overlays(pg, limit=24):
    """컷신 · 스토리 비트(선택지 포함)를 차례로 넘긴다."""
    saw_cut = 0
    saw_beat = 0
    for _ in range(limit):
        r = sj(pg, """() => {
            const cut = document.getElementById('dgCutscene');
            if (cut && !cut.hidden) { document.getElementById('dgCutSkip').click(); return 'cut'; }
            const m = document.getElementById('dgModal');
            if (m && !m.hidden) {
                const ch = m.querySelector('[data-dg-act=beat-choice]');
                if (ch) { ch.click(); return 'choice'; }
                const nx = m.querySelector('[data-dg-act=beat-next]');
                if (nx) { nx.click(); return 'beat'; }
            }
            return 'none';
        }""")
        if r == 'cut':
            saw_cut += 1
            pg.wait_for_timeout(260)
        elif r == 'choice':
            saw_beat += 1
            pg.wait_for_timeout(220)
            sj(pg, "() => { const b = document.querySelector('#dgModal [data-dg-act=beat-next]'); if (b) b.click(); }")
            pg.wait_for_timeout(260)
        elif r == 'beat':
            saw_beat += 1
            pg.wait_for_timeout(260)
        else:
            break
    return {'cut': saw_cut, 'beat': saw_beat}


def mark(label, msg):
    print(f'[{label} {time.time():.1f}] {msg}', file=sys.stderr, flush=True)


def run_pass(p, base, label, viewport, dsf, mobile, shots_dir, checks):
    errors = []
    ctx = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'])
    bctx = ctx.new_context(viewport=viewport, device_scale_factor=dsf, is_mobile=mobile, has_touch=mobile)
    pg = bctx.new_page()
    pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:300] + ' @@ ' + (getattr(e, 'stack', '') or '')[:500]))
    pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:240]) if m.type == 'error' else None)
    pg.on('response', lambda r: errors.append(f'HTTP {r.status} {r.url[:140]}') if r.status >= 400 else None)
    tag = 'mobile' if mobile else 'desktop'
    rec = {'label': label, 'viewport': viewport, 'tag': tag}
    PARTIAL.append(rec)

    pg.goto(f'{base}/medieval-guild/', wait_until='load', timeout=90000)
    pg.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=90000)
    pg.wait_for_timeout(400)
    # Batch 5 — 첫 진입 트레일러 모달(Skip) → 모닥불 캐릭터 선택 화면이 타이틀을 대신한다.
    sj(pg, "() => { const t=document.getElementById('trailerModal'); if (t && !t.hidden) { const b=document.getElementById('trailerSkip'); if (b) b.click(); } const ts=document.getElementById('trailerSkip'); if (ts) ts.click(); }")
    pg.wait_for_timeout(350)
    if not mobile:
        if not LITE: shot(pg, os.path.join(shots_dir, f'guild-title-{tag}.png'))
    rec['title'] = pg.title()
    checks.append((f'{tag}: 타이틀 = 다크 솔트', '다크 솔트' in pg.title()))

    mark('{tag}', 'start')

    mark('{tag}', 'byok-done')
    # ── 시작 → 거점 마을(다크 RPG 메인 무대) + 1막 서사/컷신 ──
    # 타이틀 주인공 클래스·성별 선택 — 4직업(전사·마법사·도적·궁수) + 남/여 토글 확인(최종은 전사·남성으로 시작)
    if not mobile:
        # Batch 5 — 모닥불 캐릭터 선택 화면: 8종 실사 스프라이트(남/여 4직업) 클릭으로 선택
        cls_ok = sj(pg, "() => { const out = {}; for (const c of ['mage', 'rogue', 'ranger', 'warrior']) { const b = document.querySelector('.cs-sprite[data-class=' + c + '][data-gender=M]') || document.querySelector('[data-act=hero-class][data-class=' + c + ']'); if (b) b.click(); out[c] = window.__SW.state.rpg.heroClass; } for (const g of ['F', 'M']) { const b = document.querySelector('.cs-sprite[data-class=warrior][data-gender=' + g + ']') || document.querySelector('[data-act=hero-gender][data-gender=' + g + ']'); if (b) b.click(); out['g' + g] = window.__SW.state.rpg.heroGender; } return out; }")
        rec['hero_class_pick'] = cls_ok
        checks.append((f'{tag}: 주인공 4직업(전사·마법사·도적·궁수)+성별(남/여) 선택', cls_ok.get('mage') == 'mage' and cls_ok.get('rogue') == 'rogue' and cls_ok.get('ranger') == 'ranger' and cls_ok.get('warrior') == 'warrior' and cls_ok.get('gF') == 'F' and cls_ok.get('gM') == 'M'))
    sj(pg, "() => { const b = document.getElementById('csStart') || document.querySelector('[data-act=start]'); if (b) b.click(); }")
    pg.wait_for_timeout(900)
    rec['start_overlays'] = handle_overlays(pg)
    pg.wait_for_timeout(900)
    st = sj(pg, "() => ({ phase: window.__SW.state.phase, floor: window.__SW.state.rpg.dungeon.activeRun && window.__SW.state.rpg.dungeon.activeRun.floor, seen: window.__SW.state.rpg.dungeon.story.seen.slice(), engine: !!window.__SW.dungeon })")
    rec['after_start'] = st
    checks.append((f'{tag}: 시작 직후 다크 RPG 메인(거점 마을, DUNGEON/floor0)', st['phase'] == 'DUNGEON' and st['floor'] == 0 and st['engine']))
    checks.append((f'{tag}: 1막 서사 해금', 'act1_arrival' in st['seen']))
    pg.wait_for_timeout(700)
    rec['village_dbg'] = sj(pg, "() => { const d = window.__SW.dungeon.debug(); return { floorId: d.floorId, allies: d.allies.map(a=>a.id), roster: window.__SW.state.rpg.guild && window.__SW.state.rpg.guild.roster, party: document.querySelectorAll('.dg-pmember').length, player: d.player, frames: d.frames }; }")
    # Batch 2(steering #3) — 솔로 시작: 게임 시작 직후 거점 마을에는 아셀 1인뿐(리아·코르반 미합류)
    checks.append((f'{tag}: 솔로 시작 — 거점 마을 아셀 1인(리아·코르반 미합류 · 파티 1인)', rec['village_dbg']['floorId'] == 'village' and rec['village_dbg']['allies'] == [] and rec['village_dbg']['roster'] == {'lia': False, 'korban': False} and rec['village_dbg']['party'] == 1))
    if not LITE: shot(pg, os.path.join(shots_dir, f'guild-diablo-village-{tag}.png'))
    # ── Batch 1: 거점 마을 실화면 캡처 ──
    if not LITE: shot(pg, os.path.join(shots_dir, 'dark-salt-b1-village.png' if not mobile else 'dark-salt-b1-village-mobile.png'))
    # ── Batch 3: 거점 마을 리모델링 · 2.5D 스프라이트 빌보드 · AI 모험가 8명 · 경량 물리 · 상인거래 버튼 제거/액트 지도 ──
    sj(pg, "() => { const e = window.__SW.dungeon; e.setPlayerPos(-0.9, 1.9); e.simulate(1.8); }")
    pg.wait_for_timeout(250)
    b3_village = sj(pg, "() => { const d = window.__SW.dungeon.debug(); return { sprites: d.sprites, physics: d.physics, aiUsers: d.aiUsers, aiCount: d.aiUsers.length, tradeBtn: !!document.querySelector('[data-dg=trade]'), actmapBtn: !!document.querySelector('[data-dg=actmap]'), topText: document.querySelector('.dg-topbar') ? document.querySelector('.dg-topbar').innerText : '' }; }")
    rec['b3_village'] = b3_village
    hv = (b3_village.get('sprites') or {}).get('hero3d') or {}
    checks.append((f'{tag}: 거점 마을 — 주인공 3D 히어로 v4.3(전사·남성 LOD 8k~15k tris·빌보드 제거)·물리 월드·AI 모험가 6~8명·상인거래 버튼 제거(액트 지도 버튼)', (not b3_village['sprites']['playerBillboard']) and hv.get('active') and hv.get('cls') == 'warrior' and 8000 <= hv.get('tris', 0) <= 15000 and b3_village['physics']['world'] and b3_village['aiCount'] >= 6 and b3_village['aiCount'] <= 8 and (not b3_village['tradeBtn']) and b3_village['actmapBtn'] and ('세계지도' not in b3_village['topText'])))
    if not mobile:
        shot(pg, os.path.join(shots_dir, 'dark-salt-b3-village.png'))
    else:
        shot(pg, os.path.join(shots_dir, 'dark-salt-b3-mobile.png'))

    mark('{tag}', 'village-shots')
    # ── Batch 2: 장비 교체 → 3D 외형(무기 종류·등급 색·전설 오라·뿔 투구·전설 갑주) 실시간 반영 ──
    sj(pg, """() => {
        const s0 = JSON.parse(JSON.stringify(window.__SW.state));
        const inv = s0.rpg.dungeon.inventory;
        const add = (uid, itemId) => { if (!inv.find(i => i.uid === uid)) inv.push({ uid, itemId }); };
        add('b2_sword', 'dg_c_sword'); add('b2_axe', 'dg_r_axe'); add('b2_great', 'dg_l_hellfire');
        add('b2_helm', 'dg_l_crown'); add('b2_cuirass', 'dg_l_cuirass'); add('b2_plate', 'dg_r_plate');
        s0.rpg.dungeon.equipped.weapon = 'b2_sword'; s0.rpg.dungeon.equipped.helmet = null; s0.rpg.dungeon.equipped.armor = null;
        window.__SW.store.set(s0);
    }""")
    pg.wait_for_timeout(450)
    eq_sword = sj(pg, "() => window.__SW.dungeon.debug().equipVisual")
    sj(pg, "() => { const s = JSON.parse(JSON.stringify(window.__SW.state)); s.rpg.dungeon.equipped.weapon = 'b2_axe'; s.rpg.dungeon.equipped.armor = 'b2_plate'; window.__SW.store.set(s); }")
    pg.wait_for_timeout(450)
    eq_axe = sj(pg, "() => window.__SW.dungeon.debug().equipVisual")
    sj(pg, "() => { const s = JSON.parse(JSON.stringify(window.__SW.state)); s.rpg.dungeon.equipped.weapon = 'b2_great'; s.rpg.dungeon.equipped.helmet = 'b2_helm'; s.rpg.dungeon.equipped.armor = 'b2_cuirass'; window.__SW.store.set(s); }")
    pg.wait_for_timeout(500)
    eq_legend = sj(pg, "() => window.__SW.dungeon.debug().equipVisual")
    rec['b2_equip'] = {'sword': eq_sword, 'axe': eq_axe, 'legend': eq_legend}
    checks.append((f'{tag}: 장비 교체 3D 반영 — 무기 종류(검→도끼→양손대검)·전설 날빛/오라·뿔 투구·전설 갑주', eq_sword['weaponKind'] == 'sword' and eq_axe['weaponKind'] == 'axe' and eq_legend['weaponKind'] == 'greatsword' and eq_legend['legendary'] and eq_legend['helmKind'] == 'horn' and eq_legend['armorGrade'] == 'legendary'))
    # v4.3 — 전설 장비 → 3D 히어로 5소켓 프리셋(화염 대검·왕관 투구·황금 카이트 실드·용비늘 폴드론) 반영
    eq_hero = sj(pg, "() => { const h = window.__SW.dungeon.debug().sprites.hero3d || {}; return { equip: h.equip || {}, items: h.items || [] }; }")
    rec['b2_equip_hero'] = eq_hero
    checks.append((f'{tag}: 전설 장비 → 3D 히어로 5소켓 프리셋(화염 대검·왕관 투구·황금 카이트 실드·용비늘 폴드론)', eq_hero['equip'].get('R_SwordSocket') == 'flame_sword' and eq_hero['equip'].get('HelmetSocket') == 'crown_helm' and eq_hero['equip'].get('L_ShieldSocket') == 'gold_kite_shield' and eq_hero['equip'].get('L_PauldronSocket') == 'dragon_pauldron' and len(eq_hero['items']) >= 5))
    # 카메라를 결정론적으로 정착(simulate)시켜 줌 인된 거점 마을 + 근접 장비 샷을 찍는다(저프레임 SwiftShader 편차 제거)
    sj(pg, "() => { const e = window.__SW.dungeon; if (e && e.setPlayerPos) e.setPlayerPos(1.2, 4.2); e.simulate(1.6); }")
    pg.wait_for_timeout(250)
    if not LITE: shot(pg, os.path.join(shots_dir, 'dark-salt-b2-village.png' if not mobile else 'dark-salt-b2-village-mobile.png'))
    # 화면 아래(카메라 쪽)를 클릭 → 주인공이 아래를 향해 걸어 정면 실루엣으로 장비(뿔 투구·견갑·대검·오라)가 보이게
    try:
        pg.mouse.click(int(viewport['width'] * 0.42), int(viewport['height'] * 0.72))
    except Exception:
        pass
    pg.wait_for_timeout(150)
    sj(pg, "() => { window.__SW.dungeon.simulate(0.85); }")
    pg.wait_for_timeout(250)
    if not LITE: shot(pg, os.path.join(shots_dir, 'dark-salt-b2-equip-3d.png' if not mobile else 'dark-salt-b2-equip-3d-mobile.png'))

    # ── Batch 3: 여성 궁수(ranger · F · bow) — 2.5D 실사 스프라이트 전환·화살 투사체 실화면 ──
    sj(pg, "() => { window.__SW.dispatch({ type: 'SET_HERO_CLASS', value: 'ranger' }); window.__SW.dispatch({ type: 'SET_HERO_GENDER', value: 'F' }); }")
    pg.wait_for_timeout(500)
    sj(pg, "() => { const e = window.__SW.dungeon; e.setPlayerPos(-1.4, 1.2); e.simulate(1.1); e.cast('hawk_eye'); e.cast('multishot'); e.simulate(0.16); e.cast('pierce_shot'); e.simulate(0.06); }")
    pg.wait_for_timeout(180)
    b3_ranger = sj(pg, "() => { const d = window.__SW.dungeon.debug(); return { heroClass: d.heroClass, heroGender: d.heroGender, sprite: d.sprites.player, hero3d: d.sprites.hero3d, billboard: d.sprites.playerBillboard, weaponKind: d.equipVisual.weaponKind, skills: d.classSkills, arrows: d.arrows }; }")
    rec['b3_ranger'] = b3_ranger
    if not mobile:
        shot(pg, os.path.join(shots_dir, 'dark-salt-b3-female-ranger.png'))
    hr = b3_ranger.get('hero3d') or {}
    checks.append((f'{tag}: 여성 궁수(4직업·bow) — 3D 히어로 v4.3 farcher(LOD)·화살 스킬 4종·투사체', b3_ranger['heroClass'] == 'ranger' and b3_ranger['heroGender'] == 'F' and (not b3_ranger['billboard']) and hr.get('active') and hr.get('cls') == 'farcher' and 8000 <= hr.get('tris', 0) <= 15000 and b3_ranger['weaponKind'] == 'bow' and set(b3_ranger['skills']) == {'multishot', 'pierce_shot', 'evade', 'hawk_eye'}))
    sj(pg, "() => { window.__SW.dispatch({ type: 'SET_HERO_CLASS', value: 'warrior' }); window.__SW.dispatch({ type: 'SET_HERO_GENDER', value: 'M' }); }")
    pg.wait_for_timeout(450)

    mark('{tag}', 'equip-3d')
    # ── Batch 1: 대장간 강화(강화석·재료·은화 소모) + 연금술사 제작 UI 실연결 ──
    sj(pg, """() => {
        const s = JSON.parse(JSON.stringify(window.__SW.state));
        s.rpg.dungeon.inventory.push({ uid: 'b1_e2e', itemId: 'dg_r_ember' });
        s.rpg.dungeon.equipped.weapon = 'b1_e2e';
        s.rpg.dungeon.stones = 12;
        s.rpg.dungeon.materials.salt_shard = 3;
        s.rpg.dungeon.materials.herb = 4;
        s.rpg.dungeon.materials.crystal = 4;
        s.silver = Math.max(s.silver, 800);
        window.__SW.store.set(s);
    }""")
    pg.wait_for_timeout(350)
    sj(pg, "() => { const b = document.querySelector('[data-village=forge]'); if (b) b.click(); }")
    pg.wait_for_timeout(450)
    sj(pg, "() => { const b = document.querySelector('[data-dg-act=select][data-uid=b1_e2e]'); if (b) b.click(); }")
    pg.wait_for_timeout(350)
    enh_before = sj(pg, "() => { const dg = window.__SW.state.rpg.dungeon; const it = dg.inventory.find(i => i.uid === 'b1_e2e'); return { lv: (it && it.lv) || 0, stones: dg.stones, silver: window.__SW.state.silver, btn: !!document.querySelector('[data-dg-act=enhance]') }; }")
    for _ in range(4):
        sj(pg, "() => { const b = document.querySelector('[data-dg-act=enhance]'); if (b && !b.disabled) b.click(); }")
        pg.wait_for_timeout(300)
        cur_lv = sj(pg, "() => { const dg = window.__SW.state.rpg.dungeon; const it = dg.inventory.find(i => i.uid === 'b1_e2e'); return (it && it.lv) || 0; }")
        if cur_lv >= 1:
            break
    enh_after = sj(pg, "() => { const s = window.__SW.state; const dg = s.rpg.dungeon; const it = dg.inventory.find(i => i.uid === 'b1_e2e'); return { lv: (it && it.lv) || 0, stones: dg.stones, silver: s.silver, tries: dg.enhanceTries, atk: s.rpg.dungeon && window.__SW.dungeon ? null : null }; }")
    rec['b1_enhance'] = {'before': enh_before, 'after': enh_after}
    if not LITE: shot(pg, os.path.join(shots_dir, 'dark-salt-b1-upgrade.png' if not mobile else 'dark-salt-b1-upgrade-mobile.png'))
    checks.append((f'{tag}: 대장간 강화(UI) — 강화 버튼·강화석/은화 소모·+레벨 상승', enh_before['btn'] and enh_after['lv'] >= 1 and enh_after['stones'] < enh_before['stones'] and enh_after['silver'] < enh_before['silver'] and enh_after['tries'] >= 1))
    # 연금술사 모달 — 제작 버튼으로 체력 물약 양조(재료 소모)
    sj(pg, "() => { const c = document.querySelector('[data-dg-act=drawer-close]'); if (c) c.click(); }")
    pg.wait_for_timeout(250)
    sj(pg, "() => { const b = document.querySelector('[data-village=alchemist]'); if (b) b.click(); }")
    pg.wait_for_timeout(400)
    craft_before = sj(pg, "() => { const dg = window.__SW.state.rpg.dungeon; return { herb: dg.materials.herb, crystal: dg.materials.crystal, craftBtns: document.querySelectorAll('[data-dg-act=craft]').length, modal: !document.getElementById('dgModal').hidden }; }")
    sj(pg, "() => { const b = document.querySelector('[data-dg-act=craft][data-recipe=hp_potion]'); if (b && !b.disabled) b.click(); }")
    pg.wait_for_timeout(350)
    craft_after = sj(pg, "() => { const dg = window.__SW.state.rpg.dungeon; return { herb: dg.materials.herb, crystal: dg.materials.crystal }; }")
    rec['b1_craft'] = {'before': craft_before, 'after': craft_after}
    checks.append((f'{tag}: 연금술사 제작(UI) — 레시피 버튼·재료 소모', craft_before['modal'] and craft_before['craftBtns'] >= 7 and craft_after['herb'] < craft_before['herb'] and craft_after['crystal'] < craft_before['crystal']))
    sj(pg, "() => { const b = document.querySelector('[data-dg-act=modal-close]'); if (b) b.click(); }")
    pg.wait_for_timeout(250)

    mark('{tag}', 'forge-craft')
    # ── 거점 마을 UI: 시설 라벨 클릭 → 심연 포탈 → 1층 ──
    rec['village_labels'] = sj(pg, "() => [...document.querySelectorAll('[data-village]')].map(e => e.dataset.village)")
    checks.append((f'{tag}: 거점 마을 시설 라벨 7종', len(rec['village_labels']) >= 7))
    sj(pg, "() => { const b = document.querySelector('[data-village=portal]'); if (b) b.click(); }")
    pg.wait_for_timeout(450)
    # ── Batch 3: 액트 지도(디아블로2식 웨이포인트) — 4개 랜드마크 핀 + 배경 지도 + 카드 4종 ──
    b3_actmap = sj(pg, "() => { const m = document.getElementById('dgModal'); const map = m ? m.querySelector('.dg-am-map') : null; const bg = map ? getComputedStyle(map).backgroundImage : ''; return { open: !!m && !m.hidden, pins: document.querySelectorAll('.dg-am-pin').length, cards: document.querySelectorAll('.dg-am-card').length, bg: bg.slice(0, 140), hasActs: m ? (m.innerText.includes('ACT I') && m.innerText.includes('ACT II') && m.innerText.includes('ACT III') && m.innerText.includes('ACT IV')) : false }; }")
    rec['b3_actmap'] = b3_actmap
    checks.append((f'{tag}: Batch3 액트 지도 — ACT I~IV 웨이포인트 핀 4개·act-map.png 배경·지역 카드 4종', b3_actmap['open'] and b3_actmap['pins'] == 4 and b3_actmap['cards'] == 4 and 'act-map.png' in b3_actmap['bg'] and b3_actmap['hasActs']))
    if not mobile:
        shot(pg, os.path.join(shots_dir, 'dark-salt-b3-actmap.png'))
    warped_via_ui = sj(pg, "() => { const b = document.querySelector('.dg-am-pin[data-act=act1]'); if (b) { b.click(); return true; } return false; }")
    if not warped_via_ui:
        sj(pg, "() => window.__SW.dispatch({ type: 'DUNGEON_WARP', floor: 1 })")
    rec['warp_via_ui'] = warped_via_ui
    pg.wait_for_timeout(900)
    rec['floor1_overlays'] = handle_overlays(pg)
    pg.wait_for_timeout(900)
    f1 = sj(pg, "() => { const d = window.__SW.dungeon.debug(); return { floor: d.floor, floorId: d.floorId, alive: d.alive, total: d.total, hp: d.player.hp, mp: d.player.mp, seen: window.__SW.state.rpg.dungeon.story.seen.slice() }; }")
    rec['floor1'] = f1
    checks.append((f'{tag}: 1층 고딕 지하묘지 진입 · 적 18마리', f1['floor'] == 1 and f1['floorId'] == 'crypt' and f1['total'] == 18))
    f1_b3 = sj(pg, "() => { const d = window.__SW.dungeon.debug(); return { sprites: d.sprites, aiUsers: d.aiUsers, physics: d.physics }; }")
    rec['b3_floor1'] = f1_b3
    checks.append((f'{tag}: Batch3 1층 — 해골 빌보드 스프라이트·AI 모험가 1~2명·물리 월드', 'skel' in f1_b3['sprites']['enemies'] and 1 <= len(f1_b3['aiUsers']) <= 2 and all(a['kind'] == 'dungeon' for a in f1_b3['aiUsers']) and f1_b3['physics']['world']))
    checks.append((f'{tag}: 1층 서사(floor1_enter) 해금', 'floor1_enter' in f1['seen']))
    f1_solo = sj(pg, "() => ({ allies: window.__SW.dungeon.debug().allies.map(a => a.id), roster: window.__SW.state.rpg.guild.roster, party: document.querySelectorAll('.dg-pmember').length })")
    rec['floor1_solo'] = f1_solo
    checks.append((f'{tag}: 1층 입장 시에도 솔로(아셀 1인) — 동료는 이후 순차 합류', f1_solo['allies'] == [] and f1_solo['party'] == 1))
    # ── Batch 2(steering #1): ☰ 설정 시트(전체화면 전환·아이폰 전체화면 안내) · PWA 메타/매니페스트 ──
    sj(pg, "() => { const b = document.querySelector('[data-dg=settings]'); if (b) b.click(); }")
    pg.wait_for_timeout(350)
    sheet_ui = sj(pg, """() => {
        const sh = document.getElementById('sheet');
        const vis = !!sh && !sh.hidden && getComputedStyle(sh).display !== 'none' && sh.getBoundingClientRect().height > 10;
        const txt = sh ? sh.innerText : '';
        const fsBtn = !!(sh && sh.querySelector('[data-act=fullscreen]'));
        const close = sh && sh.querySelector('[data-act=sheet-close]');
        if (close) close.click();
        const man = document.querySelector('link[rel=manifest]');
        const apple = document.querySelector('meta[name=apple-mobile-web-app-capable]');
        const status = document.querySelector('meta[name=apple-mobile-web-app-status-bar-style]');
        return { vis, fsBtn, hasFs: txt.includes('전체화면'), hasIphone: txt.includes('아이폰'), man: man ? man.getAttribute('href') : null, apple: apple ? apple.getAttribute('content') : null, status: status ? status.getAttribute('content') : null };
    }""")
    pg.wait_for_timeout(300)
    rec['b2_sheet_ui'] = sheet_ui
    checks.append((f'{tag}: ☰ 설정 시트 — 전체화면 전환 버튼·아이폰 전체화면 안내가 던전 위에 표시 + PWA 메타/매니페스트', sheet_ui['vis'] and sheet_ui['fsBtn'] and sheet_ui['hasFs'] and sheet_ui['hasIphone'] and sheet_ui['man'] == './manifest.webmanifest' and sheet_ui['apple'] == 'yes' and sheet_ui['status'] == 'black-translucent'))
    if mobile:
        # ── Batch 3: 세로 화면 회전 안내 오버레이(닫기 가능) ──
        pg.set_viewport_size({'width': 390, 'height': 844})
        pg.wait_for_timeout(350)
        rot0 = sj(pg, "() => { const r = document.getElementById('dgRotate'); const cs = r ? getComputedStyle(r) : null; return { hidden: !r || r.hidden, vis: !!cs && cs.display !== 'none', hasKeep: !!document.querySelector('[data-dg-rotate-keep]') }; }")
        sj(pg, "() => { const b = document.querySelector('[data-dg-rotate-keep]'); if (b) b.click(); }")
        pg.wait_for_timeout(250)
        rot1 = sj(pg, "() => { const r = document.getElementById('dgRotate'); return { hidden: !r || r.hidden }; }")
        pg.set_viewport_size(viewport)
        pg.wait_for_timeout(400)
        rec['b3_rotate'] = {'portrait': rot0, 'afterClose': rot1}
        checks.append((f'{tag}: Batch3 세로 화면 회전 안내 오버레이 표시·닫기 가능', (not rot0['hidden']) and rot0['vis'] and rot0['hasKeep'] and rot1['hidden']))
        # ── Batch 3: 모바일 HUD(디아블로 이모탈 식) 실측 — 좌하단 룬 조이스틱 · 우하단 대형 공격 + 부채꼴 스킬 4·회피·물약 2 · 좌상단 초상화/HP/MP · 우상단 미니맵/액트 지도 ──
        mob_hud = sj(pg, "() => { const atk = document.querySelector('.dg-attack'); const joy = document.querySelector('.dg-joy'); const mh = document.querySelector('.dg-mhud'); const mm = document.querySelector('.dg-minimap'); const vis = (e) => { if (!e) return false; const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden' && e.getBoundingClientRect().width > 0; }; const ra = atk.getBoundingClientRect(), rj = joy.getBoundingClientRect(), rmh = mh.getBoundingClientRect(), rmm = mm.getBoundingClientRect(); const slots = [...document.querySelectorAll('.dg-slots .dg-slot')].filter((el) => getComputedStyle(el).display !== 'none').map((el) => { const r = el.getBoundingClientRect(); return { skill: el.dataset.skill, x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; }); const hit = (a, b) => a && b && !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom); const slotsInView = slots.every((s) => s.x > 0 && s.x < innerWidth && s.y > 0 && s.y < innerHeight); const slotsHitAttack = slots.some((s) => hit({ left: s.x - s.w / 2, right: s.x + s.w / 2, top: s.y - s.w / 2, bottom: s.y + s.w / 2 }, ra)); const slotsHitJoy = slots.some((s) => hit({ left: s.x - s.w / 2, right: s.x + s.w / 2, top: s.y - s.w / 2, bottom: s.y + s.w / 2 }, rj)); return { atkVis: vis(atk), joyVis: vis(joy), mhudVis: vis(mh), mmVis: vis(mm), dodgeVis: vis(document.querySelector('.dg-dodge')), slots: slots.map((s) => s.skill), slotsInView, slotsHitAttack, slotsHitJoy, atkRight: innerWidth - ra.right, atkBottom: innerHeight - ra.bottom, atkSize: ra.width, joyLeft: rj.left, joyBottom: innerHeight - rj.bottom, mhudLeft: rmh.left, mhudTop: rmh.top, mmRight: innerWidth - rmm.right, mmTop: rmm.top, orbVis: vis(document.querySelector('.dg-orb-mp')), tradeBtn: !!document.querySelector('[data-dg=trade]'), actmapBtn: vis(document.querySelector('[data-dg=actmap]')), hasHpBar: !!document.querySelector('.dg-mhud-hp u'), hasMpBar: !!document.querySelector('.dg-mhud-mp u') }; }")
        rec['b3_mobile_hud'] = mob_hud
        checks.append((f'{tag}: Batch3 모바일 HUD(디아블로 이모탈) — 좌하단 룬 조이스틱·우하단 대형 공격 + 부채꼴 스킬 4·회피·물약 2·좌상단 초상화/HP/MP·우상단 미니맵/액트 지도', mob_hud['atkVis'] and mob_hud['joyVis'] and mob_hud['mhudVis'] and mob_hud['mmVis'] and mob_hud['dodgeVis'] and len(mob_hud['slots']) == 6 and mob_hud['slotsInView'] and (not mob_hud['slotsHitAttack']) and (not mob_hud['slotsHitJoy']) and mob_hud['atkRight'] <= 24 and mob_hud['atkBottom'] <= 24 and mob_hud['atkSize'] >= 84 and mob_hud['joyLeft'] <= 24 and mob_hud['joyBottom'] <= 24 and mob_hud['mhudLeft'] <= 16 and mob_hud['mhudTop'] <= 16 and mob_hud['mmRight'] <= 16 and mob_hud['mmTop'] <= 48 and (not mob_hud['orbVis']) and (not mob_hud['tradeBtn']) and mob_hud['actmapBtn'] and mob_hud['hasHpBar'] and mob_hud['hasMpBar']))
        # ── Batch 2(steering #1) + Batch 3: 모바일 가로(844×390) 퀘스트 박스 ↔ 우하단 공격 버튼 절대 비겹침(접힘·펼침) ──
        mob_ui = sj(pg, """() => {
            const q = document.querySelector('.dg-quest'); const orb = document.querySelector('.dg-attack');
            const rect = (e) => e.getBoundingClientRect();
            const hit = (a, b) => !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
            const r0 = rect(q), ro = rect(orb);
            const closedInter = hit(r0, ro);
            const closedH = r0.height;
            const toggle = q.querySelector('.dg-q-toggle');
            if (toggle) toggle.click();
            const r1 = rect(q);
            const open = q.classList.contains('is-open');
            const openInter = hit(r1, ro);
            return { closedInter, closedH, open, openInter, openH: r1.height, orbTop: ro.top, qBottomClosed: r0.bottom, qBottomOpen: r1.bottom, hasToggle: !!toggle };
        }""")
        sj(pg, "() => { const t = document.querySelector('.dg-quest .dg-q-toggle'); if (t) t.click(); }")
        pg.wait_for_timeout(200)
        rec['b2_mobile_quest'] = mob_ui
        checks.append((f'{tag}: 모바일 가로 퀘스트 박스 — 마나 구체와 비겹침(접힘·펼침)·접기/펼치기 토글', mob_ui['hasToggle'] and (not mob_ui['closedInter']) and mob_ui['open'] and (not mob_ui['openInter']) and mob_ui['qBottomOpen'] <= mob_ui['orbTop'] + 0.5))

    mark('{tag}', 'floor1-enter')
    # ── 전투 — 적 무리 근처로 이동 → 화염 휠윈드 + 기본 공격 ──
    sj(pg, "() => { const e = window.__SW.dungeon; e.setPlayerPos(-2.5, 0.5); e.simulate(1.6); }")
    pg.wait_for_timeout(200)
    sj(pg, "() => { const e = window.__SW.dungeon; e.cast('roar'); e.cast('whirlwind'); e.simulate(0.68); }")
    # ── Batch 2: 전투 타격감 캡처 — 강타 임팩트(지면 균열·불꽃 버스트) 직후 기본 공격 스워드 트레일이 살아 있는 프레임 ──
    sj(pg, "() => { const e = window.__SW.dungeon; e.cast('smash'); e.simulate(0.26); e.cast('attack'); e.simulate(0.28); }")
    # v4.3 — 주인공 3D 히어로 공격 모션 + 3D 검기 VFX(Weapon Trail·Slash Wave·Hit Sparks) 활성 확인
    vfx3d = sj(pg, "() => { const h = window.__SW.dungeon.debug().sprites.hero3d || {}; return { anim: h.anim, attackOn: h.attackOn, attackT: h.attackT, slash: h.slashVisible, tris: h.tris }; }")
    rec['hero3d_vfx'] = vfx3d
    checks.append((f'{tag}: 주인공 3D 히어로 공격 모션 + 3D 검기 VFX(Weapon Trail·Slash Wave·Hit Sparks) 활성', vfx3d['anim'] == 'attack' and vfx3d['attackOn'] and vfx3d['slash'] and 8000 <= vfx3d['tris'] <= 15000))
    pg.wait_for_timeout(90)
    if not LITE: shot(pg, os.path.join(shots_dir, 'dark-salt-b2-combat.png' if not mobile else 'dark-salt-b2-combat-mobile.png'))
    if not mobile:
        shot(pg, os.path.join(shots_dir, 'dark-salt-b3-combat.png'))
    pg.wait_for_timeout(120)
    if not LITE: shot(pg, os.path.join(shots_dir, f'guild-diablo-dungeon-{tag}.png'))
    if not LITE: shot(pg, os.path.join(shots_dir, 'dark-salt-b1-dungeon.png' if not mobile else 'dark-salt-b1-dungeon-mobile.png'))
    f1b = sj(pg, "() => { const d = window.__SW.dungeon.debug(); return { hp: d.player.hp, mp: d.player.mp, alive: d.alive, skillUsed: Object.keys(d.rt.cds).length, enemiesHit: d.enemies.filter(e=>e.hp<e.maxHp).length, rt: d.rt, lights: d.lights }; }")
    rec['combat1'] = f1b
    checks.append((f'{tag}: 스킬 시전 기록(휠윈드·강타·함성)', f1b['skillUsed'] >= 3))
    checks.append((f'{tag}: 전투 피해 발생', f1b['enemiesHit'] >= 1))

    mark('{tag}', 'combat-shot')
    # POE2식 구르기 회피 — Space/버튼 → 무적 프레임 + 쿨다운
    dj = sj(pg, "() => { const e = window.__SW.dungeon; const before = { x: e.debug().player.x, z: e.debug().player.z }; const ok = e.dodge(); const d = e.debug(); e.simulate(0.36); const d2 = e.debug(); return { ok, invuln: d.invuln, rolling: d.rolling, dodgeReady: d.dodgeReady, moved: Math.hypot(d2.player.x - before.x, d2.player.z - before.z), cdBlocked: e.dodge() }; }")
    rec['dodge'] = dj
    checks.append((f'{tag}: 긴급 구르기 회피 — 무적 프레임·이동·쿨다운', dj['ok'] and dj['invuln'] > 0 and dj['moved'] > 1.5 and dj['dodgeReady'] > 0 and dj['cdBlocked'] is False))
    # POE식 플라스크 자동 충전 — 물약을 먼저 소모시킨 뒤 처치로 재충전되는지 확인
    fl_before = sj(pg, "() => { const e = window.__SW.dungeon; e.damagePlayer(60); e.cast('potion_hp'); e.cast('potion_hp'); e.simulate(0.1); const d = e.debug(); return { potions: { ...d.rt.potions }, kills: d.rt.flaskKills || 0 }; }")
    # 루팅 — 1층 전멸 → 빛기둥 드롭 → 자동/클릭 루팅
    sj(pg, "() => window.__SW.dungeon.killAll()")
    pg.wait_for_timeout(700)
    fl_after = sj(pg, "() => { const d = window.__SW.dungeon.debug(); return { potions: { ...d.rt.potions }, kills: d.rt.flaskKills || 0 }; }")
    rec['flask'] = {'before': fl_before, 'after': fl_after}
    checks.append((f'{tag}: 적 처치 시 플라스크 자동 충전(POE식)', fl_after['kills'] >= 8 and fl_after['potions']['hp'] >= 4 and fl_after['potions']['mp'] >= 4))
    d1 = sj(pg, "() => { const d = window.__SW.dungeon.debug(); const r = window.__SW.state.rpg.dungeon.activeRun; return { alive: d.alive, drops: d.drops.length, pending: r.pendingDrops.length, cleared: r.floorCleared, unseen: window.__SW.state.rpg.dungeon.story.unseen.slice(), silver: window.__SW.state.silver }; }")
    rec['floor1_clear'] = d1
    checks.append((f'{tag}: 1층 전멸 → 바닥 빛기둥 드롭 생성', d1['alive'] == 0 and d1['drops'] >= 1 and d1['pending'] == d1['drops']))
    checks.append((f'{tag}: 1층 클리어 판정 · 1회 정화(스토리 동료는 아직 미합류)', d1['cleared'] and ('kaela_join' not in d1['unseen'])))
    # Batch 2(steering #3) — 1층 탐험·정화로 리아·코르반 순차 합류
    roster_after = sj(pg, "() => ({ roster: window.__SW.state.rpg.guild.roster, allies: window.__SW.dungeon.debug().allies.map(a => a.id), undead: window.__SW.state.rpg.guild.bestiary.kills.undead || 0, ach: window.__SW.state.rpg.guild.achievements.unlocked.length, floorClears: window.__SW.state.rpg.dungeon.floorClears })")
    rec['b2_roster_after_f1'] = roster_after
    checks.append((f'{tag}: 1층 정화 후에도 솔로 유지 — 리아·코르반 미합류(3층 보스 레이드 전용) · 도감·업적 기록', (not roster_after['roster']['lia']) and (not roster_after['roster']['korban']) and roster_after['allies'] == [] and roster_after['floorClears']['1'] == 1 and roster_after['undead'] >= 18 and roster_after['ach'] >= 1))
    # 드롭 클릭 루팅(첫 라벨 클릭)
    clicked = sj(pg, "() => { const b = document.querySelector('.dg-loot-label'); if (b) { b.click(); return true; } const d = window.__SW.state.rpg.dungeon.activeRun; if (d && d.pendingDrops[0]) { window.__SW.dungeon.pickupDrop(d.pendingDrops[0].id); return true; } return false; }")
    pg.wait_for_timeout(600)
    l1 = sj(pg, "() => { const s = window.__SW.state; const r = s.rpg.dungeon.activeRun; return { silver: s.silver, inv: s.rpg.dungeon.inventory.length, stones: s.rpg.dungeon.stones, pending: r.pendingDrops.length, loot: r.loot }; }")
    rec['loot1'] = l1
    checks.append((f'{tag}: 루팅 → 은화·인벤토리 반영', l1['silver'] > d1['silver'] or l1['inv'] >= 1 or l1['stones'] >= 1))
    # 스토리 비트(카엘라 합류) 넘기기
    rec['kaela_overlays'] = handle_overlays(pg)
    pg.wait_for_timeout(400)
    comp = sj(pg, "() => ({ joined: window.__SW.state.rpg.dungeon.comp.joined, active: window.__SW.state.rpg.dungeon.comp.active, affinity: window.__SW.state.rpg.dungeon.comp.affinity })")
    rec['companion'] = comp
    checks.append((f'{tag}: 스토리 동료 카엘라 미합류(1층 1회 정화 — 2회 정화 또는 누적 30처치 시 합류)', comp['joined'].get('kaela') is not True and len(comp['active']) == 0))
    # 포탈로 2층 → 바로 3층(보스 레이드) 으로
    sj(pg, "() => window.__SW.dispatch({ type: 'DUNGEON_DESCEND' })")
    pg.wait_for_timeout(800)
    rec['floor2_overlays'] = handle_overlays(pg)
    pg.wait_for_timeout(500)
    mark('{tag}', 'floor1-clear-loot')
    # ── 새 세션(페이지 재로드 → 이어하기): 소프트웨어 WebGL 장시간 세션의 컨텍스트 소실을 피하고, 세이브 복원도 함께 검증 ──
    # 소프트웨어 WebGL은 한 브라우저 프로세스에서 두 번째 캔버스를 열 때 셰이더 검증이 흔들리므로 브라우저를 새로 띄운다.
    # 세이브(localStorage)는 storage_state로 넘겨 이어하기를 검증한다.
    try: saved_state = bctx.storage_state()
    except Exception: saved_state = None
    try: bctx.close()
    except Exception: pass
    try: ctx.close()
    except Exception: pass
    ctx = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'])
    bctx = ctx.new_context(viewport=viewport, device_scale_factor=dsf, is_mobile=mobile, has_touch=mobile, storage_state=saved_state)
    pg = bctx.new_page()
    pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:300] + ' @@ ' + (getattr(e, 'stack', '') or '')[:500]))
    pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:240]) if m.type == 'error' else None)
    pg.on('response', lambda r: errors.append(f'HTTP {r.status} {r.url[:140]}') if r.status >= 400 else None)
    pg.goto(f'{base}/medieval-guild/', wait_until='load', timeout=90000)
    pg.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=90000)
    cont = sj(pg, "() => { let b = document.getElementById('csContinue') || document.querySelector('[data-act=continue]'); if (b) { if (b.closest('#csBranch') && b.closest('#csBranch').hidden) { const nc=document.getElementById('csNew'); if (nc) { nc.click(); return false; } } b.click(); return true; } return false; }")
    rec['continue_btn'] = cont
    pg.wait_for_timeout(900)
    handle_overlays(pg)
    pg.wait_for_timeout(600)
    rec['err_trace_cont'] = len(errors)
    sj(pg, "() => { const s = window.__SW.state; if (s.phase !== 'DUNGEON') { if (s.phase === 'HUB') window.__SW.dispatch({ type: 'ENTER_DUNGEON', village: true }); } }")
    pg.wait_for_timeout(500)
    rec['after_continue'] = sj(pg, "() => { const s = window.__SW.state; const r = s.rpg.dungeon.activeRun; return { phase: s.phase, floor: r && r.floor, inv: s.rpg.dungeon.inventory.length, joined: s.rpg.dungeon.comp.joined, seen: s.rpg.dungeon.story.seen.slice(), floorClears: s.rpg.dungeon.floorClears }; }")
    checks.append((f'{tag}: 이어하기 세이브 복원(거점 마을·정화 기록·서사 유지)', cont and rec['after_continue']['phase'] == 'DUNGEON' and rec['after_continue']['floor'] == 0 and rec['after_continue']['floorClears'].get('1') == 1 and rec['after_continue']['joined'].get('kaela') is not True))
    sj(pg, "() => { const b = document.querySelector('[data-village=portal]'); if (b) b.click(); }")
    pg.wait_for_timeout(450)
    w3 = sj(pg, "() => { const b = document.querySelector('.dg-am-card [data-dg-act=actmap-go][data-act=act3]'); if (b) { b.click(); return true; } return false; }")
    if not w3:
        sj(pg, "() => { const s = window.__SW.state; if (s.phase === 'HUB') window.__SW.dispatch({ type: 'ENTER_DUNGEON', village: true }); window.__SW.dispatch({ type: 'DUNGEON_WARP', floor: 3 }); }")
    pg.wait_for_timeout(900)
    rec['floor3_overlays'] = handle_overlays(pg)
    pg.wait_for_timeout(1100)
    f3 = sj(pg, "() => { const d = window.__SW.dungeon.debug(); return { floor: d.floor, floorId: d.floorId, boss: d.boss, total: d.total, allies: d.allies.map(a=>a.id), seen: window.__SW.state.rpg.dungeon.story.seen.slice(), unseen: window.__SW.state.rpg.dungeon.story.unseen.slice(), joined: window.__SW.state.rpg.dungeon.comp.joined, roster: window.__SW.state.rpg.guild.roster }; }")
    rec['floor3'] = f3
    rec['err_trace_f3'] = len(errors)
    # 보스 조우 로어 모달까지 모두 닫고 전투 화면을 연다
    for _ in range(4):
        ov = handle_overlays(pg)
        if ov['cut'] == 0 and ov['beat'] == 0:
            break
        pg.wait_for_timeout(350)
    pg.wait_for_timeout(300)
    f3['seenAfter'] = sj(pg, "() => window.__SW.state.rpg.dungeon.story.seen.slice()")
    checks.append((f'{tag}: 3층 불타는 심연 제단 — 아즈고라스 레이드', f3['floor'] == 3 and f3['floorId'] == 'abyss' and f3['boss'] is not None and f3['boss']['alive']))
    checks.append((f'{tag}: 3층 보스 레이드 기본 동료(리아·코르반) 합류 · 발렌은 돌파 후 재도전 · 3막 서사/보스 로어 해금', f3['joined'].get('valen') is not True and f3['roster'].get('lia') is True and f3['roster'].get('korban') is True and 'lia' in f3['allies'] and 'korban' in f3['allies'] and 'floor3_enter' in f3['seen'] and ('azgorath_encounter' in f3['seen'] or 'azgorath_encounter' in f3.get('unseen', []))))

    mark('{tag}', 'floor3')
    # 보스전 연출 — 50% 이하 광폭화 + 예고 장판이 뜨는 순간을 잡는다
    sj(pg, "() => { const e = window.__SW.dungeon; e.setPlayerPos(0, 2.2); e.hurtBossTo(0.46); }")
    pg.wait_for_timeout(500)
    sj(pg, "() => { const e = window.__SW.dungeon; e.cast('roar'); e.cast('whirlwind'); }")
    # 헤드리스 SwiftShader는 프레임이 느리므로 시뮬레이션 스텝으로 보스 패턴(광폭화 → 예고 장판)을 진행시킨다
    tg_seen = False
    tgn = None
    for _ in range(30):
        tgn = sj(pg, "() => { const e = window.__SW.dungeon; e.simulate(0.22); const d = e.debug(); return { tg: d.telegraphs, boss: d.boss, enr: d.boss && d.boss.enraged, ai: d.boss && d.boss.aiState, wkind: d.boss && d.boss.windupKind, freeze: d.frozen }; }")
        if tgn['tg'] > 0 or tgn['ai'] in ('eruption-cast', 'charge-windup', 'charging', 'sweep-windup'):
            tg_seen = True
            break
    rec['boss_telegraph'] = tgn
    if not LITE: shot(pg, os.path.join(shots_dir, f'guild-diablo-boss-{tag}.png'))
    boss_dbg = sj(pg, "() => { const d = window.__SW.dungeon.debug(); return { hp: d.boss && d.boss.hp, enraged: d.boss && d.boss.enraged, ai: d.boss && d.boss.aiState, tg: d.telegraphs, party: document.querySelectorAll('.dg-pmember').length, bossbar: !document.getElementById('dgBossBar').hidden }; }")
    rec['boss_shot'] = boss_dbg
    checks.append((f'{tag}: 아즈고라스 광폭화(50% 이하)·예고 장판 연출', boss_dbg['enraged'] and (tg_seen or boss_dbg['ai'] in ('enrage', 'eruption-cast', 'charge-windup', 'sweep-windup', 'recover'))))
    raid_dbg = sj(pg, """() => {
        const e = window.__SW.dungeon;
        let pat = null, d = null;
        for (let i = 0; i < 220; i++) { // Batch 4: 80 → 220 스텝(Batch 3 주석: 45 → 80) — 돌진·휩쓸기 분기에 가려 페이즈 패턴이 늦게 나와도 최대 44초 모사 안에 포획
            e.simulate(0.2);
            d = e.debug();
            if (d.boss && d.boss.raidPattern) { pat = d.boss.raidPattern; break; }
            if (!d.boss || !d.boss.alive || d.frozen) break;
        }
        return { raidPhase: d && d.boss && d.boss.raidPhase, raidPattern: pat, elapsedT: d && d.boss && d.boss.elapsedT, ai: d && d.boss && d.boss.aiState };
    }""")
    rec['boss_raid'] = raid_dbg
    checks.append((f'{tag}: 뮤즈 boss_raids — 페이즈 전환·패턴 선택(abyss_rift/salt_storm/lord_judgement)', raid_dbg['raidPhase'] is not None and raid_dbg['raidPhase'] >= 2 and raid_dbg['raidPattern'] in ('abyss_rift', 'salt_storm', 'lord_judgement')))
    checks.append((f'{tag}: 보스 HP 바 · 파티 HP 바 표시(원정대 최대 3인)', boss_dbg['bossbar'] and boss_dbg['party'] == 3))

    mark('{tag}', 'boss-telegraph')
    # 보스 처치 → 전설 확정 드롭 빛기둥 → 승리
    sj(pg, "() => { const e = window.__SW.dungeon; e.killAll(); e.simulate(0.06); }")
    pg.wait_for_timeout(300)
    ld = sj(pg, """() => { const s = window.__SW.state; const r = s.rpg.dungeon.activeRun; const dg = s.rpg.dungeon; const d = window.__SW.dungeon.debug(); const p = r && r.pendingDrops ? r.pendingDrops.find(x => x.legend) : null; const pInv = (dg.inventory || []).find(it => it && it.rarity === 'legendary'); return { drops: d.drops.map(x => ({ grade: x.grade, itemId: x.itemId })), legendary: !!(r && r.pendingDrops && r.pendingDrops.some(x => x.grade === 'legendary')) || !!pInv || dg.legendary >= 1, labels: [...document.querySelectorAll('.dg-loot-label.grade-legendary')].map(e => e.innerText), legend: p ? { uid: p.legend.uid, name: p.legend.name, rarity: p.legend.rarity, affixes: p.legend.affixes.length, sockets: p.legend.sockets.length, gemId: p.gemId || null } : (pInv ? { uid: pInv.uid, name: pInv.name, rarity: pInv.rarity, affixes: (pInv.affixes || []).length, sockets: (pInv.sockets || []).length, gemId: null } : null) }; }""")
    rec['boss_loot'] = ld
    rec['boss_loot_legend'] = ld.get('legend') if isinstance(ld, dict) else None
    ld_leg = rec['boss_loot_legend']
    checks.append((f'{tag}: 뮤즈 items_legendary — 전설 드롭 고유 uid·접사 5·소켓·보석', ld_leg is not None and str(ld_leg.get('uid', '')).startswith('drop_dg_') and ld_leg.get('affixes') == 5 and ld_leg.get('sockets', 0) >= 1 and ld_leg.get('rarity') == 'legendary'))
    rec['err_trace_loot'] = len(errors)
    if not LITE: shot(pg, os.path.join(shots_dir, f'guild-diablo-loot-{tag}.png'))
    checks.append((f'{tag}: 보스 최초 처치 → 전설 보장 드롭(자동 자석 흡입으로 인벤토리 귀속)', ld['legendary'] and ld_leg is not None))
    # 보스 격파 후 자동 전환 없음 — 하단 [다음으로 ▸] 버튼을 눌러 승리 정산으로 넘어간다
    sj(pg, "() => { const b = document.getElementById('dgBossNext'); if (b) b.click(); }")
    try:
        pg.wait_for_function("() => { const s = window.__SW.state; const r = s.rpg.dungeon.activeRun; return !!(r && r.victory); }", timeout=12000)
    except Exception:
        pass
    pg.wait_for_timeout(350)
    vc = sj(pg, "() => { const s = window.__SW.state; const r = s.rpg.dungeon.activeRun; return { victory: r && r.victory, modal: !document.getElementById('dgModal').hidden, silver: s.silver, trust: s.trust, awe: s.awe, seen: s.rpg.dungeon.story.seen.slice(), unseen: s.rpg.dungeon.story.unseen.slice(), clears: s.rpg.dungeon.clears }; }")
    rec['victory'] = vc
    rec['err_trace_vic'] = len(errors)
    checks.append((f'{tag}: 승리 전이 · 연대기 엔딩 · 보상(신뢰/위압)', vc['victory'] and ('ending_cleanse' in vc['seen'] or 'ending_cleanse' in vc.get('unseen', [])) and vc['clears'] >= 1))
    mark('{tag}', 'boss-kill-victory')
    # 승리 모달 → 다음 회차 대신 거점 귀환 → 장비/연대기 드로어 캡처
    sj(pg, "() => { const b = document.querySelector('#dgModal [data-dg-act=to-village]'); if (b) b.click(); else window.__SW.dispatch({ type: 'DUNGEON_TO_VILLAGE' }); }")
    pg.wait_for_timeout(700)
    handle_overlays(pg)
    pg.wait_for_timeout(400)
    # 장비 드로어
    sj(pg, "() => { const b = document.querySelector('[data-dg=inventory]'); if (b) b.click(); }")
    pg.wait_for_timeout(450)
    if not LITE: shot(pg, os.path.join(shots_dir, f'guild-diablo-inventory-{tag}.png'))
    inv = sj(pg, "() => { const s = window.__SW.state; const dg = s.rpg.dungeon; return { inv: dg.inventory.length, equipped: Object.values(dg.equipped).filter(Boolean).length, legendary: dg.legendary, stones: dg.stones, xp: s.rpg.chars.asel.xp, drawer: !document.getElementById('dgDrawer').hidden, cells: document.querySelectorAll('.dg-inv-cell:not(.empty)').length, slots: document.querySelectorAll('.dg-eq-slot').length }; }")
    rec['inventory'] = inv
    rec['err_trace_inv'] = len(errors)
    checks.append((f'{tag}: 장비 드로어 — 6슬롯·인벤토리·장착 반영', inv['drawer'] and inv['slots'] == 6 and inv['inv'] >= 1 and inv['legendary'] >= 1 and inv['xp'] > 0))
    leg_inv = sj(pg, "() => { const dg = window.__SW.state.rpg.dungeon; const it = dg.inventory.find(i => i.rarity); const gems = Object.values(dg.gems || {}).reduce((a, b) => a + b, 0); const btn = [...document.querySelectorAll('.dg-inv-cell')].some(c => c.getAttribute('title') && c.getAttribute('title').length > 0); return it ? { uid: it.uid, rarity: it.rarity, affixes: (it.affixes || []).length, sockets: (it.sockets || []).length, gems, name: it.name } : { gems, cells: btn }; }")
    rec['legend_inventory'] = leg_inv
    checks.append((f'{tag}: 인벤토리 전설 인스턴스(접사·소켓) 보존 · 보석', ('rarity' in leg_inv) and leg_inv['rarity'] == 'legendary' and leg_inv['affixes'] == 5 and leg_inv['gems'] >= 1))
    mark('{tag}', 'inventory')
    # ── Batch 2: 길드 탭(거점 5시설·업적 37·도감) · 제작 탭(오브·스킬 젬·패시브) 실UI ──
    sj(pg, "() => { const b = document.querySelector('[data-dg-act=drawer-tab][data-tab=guild]'); if (b) b.click(); }")
    pg.wait_for_timeout(450)
    guild_ui = sj(pg, "() => { const sh = document.querySelector('.dg-sheet.dg-guild'); return { shown: !!sh, facs: document.querySelectorAll('.dg-sheet .dg-fac').length, ach: document.querySelectorAll('.dg-ach').length, mons: document.querySelectorAll('.dg-mon').length, upBtn: !!document.querySelector('[data-dg-act=guild-upgrade][data-facility=smithy]'), silver: window.__SW.state.silver, gold: document.querySelectorAll('.dg-ach.on').length }; }")
    sj(pg, "() => { const s = JSON.parse(JSON.stringify(window.__SW.state)); s.silver = Math.max(s.silver, 900); window.__SW.store.set(s); }")
    pg.wait_for_timeout(300)
    sj(pg, "() => { const b = document.querySelector('[data-dg-act=guild-upgrade][data-facility=smithy]'); if (b && !b.disabled) b.click(); }")
    pg.wait_for_timeout(400)
    base_after = sj(pg, "() => ({ smithy: window.__SW.state.rpg.guild.base.smithy, silver: window.__SW.state.silver })")
    checks.append((f'{tag}: 길드 탭 UI — 거점 5시설·업적 37(달성 표시)·도감 표시 + 대장간 업그레이드(은화 차감)', guild_ui['shown'] and guild_ui['facs'] >= 9 and guild_ui['ach'] == 37 and guild_ui['mons'] >= 30 and guild_ui['upBtn'] and guild_ui['gold'] >= 1 and base_after['smithy'] == 1 and base_after['silver'] < guild_ui['silver']))
    sj(pg, "() => { const b = document.querySelector('[data-dg-act=bestiary-claim][data-species=undead]'); if (b && !b.disabled) b.click(); }")
    pg.wait_for_timeout(350)
    best_after = sj(pg, "() => ({ kills: window.__SW.state.rpg.guild.bestiary.kills.undead || 0, claimed: window.__SW.state.rpg.guild.bestiary.claimedTier.undead === undefined ? -1 : window.__SW.state.rpg.guild.bestiary.claimedTier.undead })")
    rec['b2_guild'] = {'ui': guild_ui, 'base': base_after, 'bestiary': best_after}
    checks.append((f'{tag}: 정예 도감(monster_bestiary) — 언데드 처치 기록·보상 수령 UI', best_after['kills'] >= 8 and best_after['claimed'] >= 0))
    mark('{tag}', 'guild-tab')
    # 제작 탭 — 오브 1개·패시브 포인트(Lv2)·젬 링크
    sj(pg, "() => { const b = document.querySelector('[data-dg-act=drawer-tab][data-tab=craft]'); if (b) b.click(); }")
    pg.wait_for_timeout(400)
    sj(pg, """() => {
        const s = JSON.parse(JSON.stringify(window.__SW.state));
        s.rpg.guild.orbs.transmutation = (s.rpg.guild.orbs.transmutation || 0) + 1;
        s.rpg.guild.supportGems.brutality = Math.max(1, s.rpg.guild.supportGems.brutality || 0);
        s.rpg.chars.asel.xp = Math.max(s.rpg.chars.asel.xp || 0, 25);
        const dg = s.rpg.dungeon;
        if (!dg.inventory.find(i => i.uid === 'b2_orb')) dg.inventory.push({ uid: 'b2_orb', itemId: 'dg_c_sword' });
        window.__SW.store.set(s);
    }""")
    pg.wait_for_timeout(400)
    orb_before = sj(pg, "() => window.__SW.state.rpg.guild.orbs.transmutation || 0")
    craft_ui = sj(pg, "() => ({ nodes: document.querySelectorAll('.dg-pnode').length, orbs: document.querySelectorAll('.dg-orb-pill').length, orbBtn: !!document.querySelector('[data-dg-act=orb-use][data-uid=b2_orb][data-orb=transmutation]'), allocBtn: !!document.querySelector('[data-dg-act=passive-alloc][data-node=might_1]'), gemBtns: document.querySelectorAll('[data-dg-act=gem-link]').length })")
    sj(pg, "() => { const b = document.querySelector('[data-dg-act=orb-use][data-uid=b2_orb][data-orb=transmutation]'); if (b && !b.disabled) b.click(); }")
    pg.wait_for_timeout(350)
    sj(pg, "() => { const b = document.querySelector('[data-dg-act=passive-alloc][data-node=might_1]'); if (!b || b.disabled) return false; if (b.click) b.click(); else b.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window })); return true; }")
    pg.wait_for_timeout(350)
    sj(pg, "() => { const b = document.querySelector('[data-dg-act=gem-link][data-skill-id=whirlwind][data-gem=brutality]'); if (b && !b.disabled) b.click(); }")
    pg.wait_for_timeout(350)
    craft_after = sj(pg, "async () => { const R = await import('./src/dungeon/rules.js'); const s = window.__SW.state; const it = s.rpg.dungeon.inventory.find(i => i.uid === 'b2_orb'); return { orbRarity: it && it.orbs ? it.orbs.rarity : null, orbMods: it && it.orbs ? it.orbs.mods.length : 0, wallet: s.rpg.guild.orbs.transmutation || 0, allocated: s.rpg.guild.passives.allocated.includes('might_1'), gemLinked: (s.rpg.guild.gemLinks.whirlwind || []).includes('brutality'), gemMore: R.skillGemPower(s, 'whirlwind'), atkPct: R.playerStats(s).guild.passives.atkPct } }")
    rec['b2_craft'] = {'ui': craft_ui, 'after': craft_after}
    checks.append((f'{tag}: 제작 탭 UI — 오브 크래프팅·패시브 트리 21노드 투자·스킬 젬 링크(전투 계수 반영)', craft_ui['nodes'] >= 21 and craft_ui['orbs'] == 5 and craft_ui['orbBtn'] and craft_ui['allocBtn'] and craft_ui['gemBtns'] >= 1 and craft_after['orbRarity'] == 'magic' and craft_after['orbMods'] >= 1 and craft_after['wallet'] == orb_before - 1 and craft_after['allocated'] and craft_after['atkPct'] == 8 and craft_after['gemLinked'] and craft_after['gemMore'] > 1))
    mark('{tag}', 'craft-tab')
    # 연대기 탭
    sj(pg, "() => { const b = document.querySelector('[data-dg-act=drawer-tab][data-tab=story]'); if (b) b.click(); }")
    pg.wait_for_timeout(350)
    if not LITE: shot(pg, os.path.join(shots_dir, f'guild-diablo-chronicle-{tag}.png'))
    chron = sj(pg, "() => ({ entries: document.querySelectorAll('.dg-chron-entry').length, cuts: document.querySelectorAll('[data-dg-act=cut-play]').length })")
    rec['chronicle'] = chron
    checks.append((f'{tag}: 연대기 탭 — 해금 서사·컷신 다시보기 3편', chron['entries'] >= 3 and chron['cuts'] == 3))
    mark('{tag}', 'chronicle')
    # ── Batch 2~3: 심연 균열 — 아즈고라스 처치 후 해금 · 액트 지도 ACT IV 웨이포인트로 즉시 출정 ──
    sj(pg, "() => { const c = document.querySelector('[data-dg-act=drawer-close]'); if (c) c.click(); const b = document.querySelector('[data-village=portal]'); if (b) b.click(); }")
    pg.wait_for_timeout(450)
    rift_ui = sj(pg, "() => { const m = document.getElementById('dgModal'); return { btns: document.querySelectorAll('[data-dg-act=actmap-go][data-act=act4]').length, hasRift: !!(m && !m.hidden && m.innerText.includes('무한 심연 균열')), pins: document.querySelectorAll('.dg-am-pin').length }; }")
    w_rift = sj(pg, '''() => { const b = document.querySelector('.dg-am-card [data-dg-act=actmap-go][data-act=act4]'); if (b) { b.click(); return true; } return false; }''')
    pg.wait_for_timeout(900)
    handle_overlays(pg)
    pg.wait_for_timeout(500)
    rstate = sj(pg, "() => { const s = window.__SW.state; const r = s.rpg.dungeon.activeRun; const d = window.__SW.dungeon.debug(); return { stage: r && r.riftStage, floor: r && r.floor, title: r && r.title, silver: s.silver, enemies: d.total }; }")
    sj(pg, "() => { window.__SW.dungeon.killAll(); }")
    pg.wait_for_timeout(900)
    handle_overlays(pg)
    pg.wait_for_timeout(300)
    rift_after = sj(pg, "() => { const s = window.__SW.state; const r = s.rpg.dungeon.activeRun; return { cleared: !!(r && r.riftCleared), highest: s.rpg.guild.abyss.highestCleared, essence: s.rpg.dungeon.materials.abyss_essence || 0, silver: s.silver }; }")
    rec['b2_rift'] = {'ui': rift_ui, 'state': rstate, 'after': rift_after}
    checks.append((f'{tag}: 심연 균열 — 아즈고라스 처치 후 해금·포탈 단계 선택·균열 1단계 입장·정화 정산(은화·심연 정수)', rift_ui['btns'] >= 1 and rift_ui['hasRift'] and w_rift and rstate['stage'] == 1 and '심연 균열 1단계' in str(rstate['title']) and rstate['floor'] == 1 and rift_after['cleared'] and rift_after['highest'] == 1 and rift_after['essence'] >= 1 and rift_after['silver'] > rstate['silver']))
    sj(pg, "() => { window.__SW.dispatch({ type: 'DUNGEON_TO_VILLAGE' }); }")
    pg.wait_for_timeout(700)
    handle_overlays(pg)
    pg.wait_for_timeout(400)
    # 은화 정수 표시 검증용 소수 잔액 — state.silver 원본은 그대로 두고 화면만 정수로
    sj(pg, "() => { const s = JSON.parse(JSON.stringify(window.__SW.state)); s.silver = 305.20896; window.__SW.store.set(s); }")
    pg.wait_for_timeout(300)
    mark('{tag}', 'rift')
    # Batch 3: 상인 턴제(세계지도·상인 거래) 진입 UI 완전 제거 — 상단 🗺️ 액트 지도 버튼·패널로 대체(다크 RPG 단일 화면 유지)
    sj(pg, "() => { const c = document.querySelector('[data-dg-act=drawer-close]'); if (c) c.click(); const b = document.querySelector('[data-dg=actmap]'); if (b) b.click(); }")
    pg.wait_for_timeout(700)
    back = sj(pg, "() => { const s = window.__SW.state; const m = document.getElementById('dgModal'); const bodyTxt = document.body.innerText; return { phase: s.phase, hudTopHidden: document.getElementById('hudTop').hidden, modOpen: !!m && !m.hidden, pins: document.querySelectorAll('.dg-am-pin').length, tradeBtn: !!document.querySelector('[data-dg=trade]'), tradeTxt: bodyTxt.includes('세계지도 · 상인 거래') }; }")
    rec['b3_actmap_back'] = back
    rec['err_trace_final'] = len(errors)
    checks.append((f'{tag}: Batch3 상인 턴제 UI 제거 — 다크 RPG 단일 화면 유지·🗺️ 액트 지도 패널(핀 4개)', back['phase'] == 'DUNGEON' and back['hudTopHidden'] and back['modOpen'] and back['pins'] == 4 and (not back['tradeBtn']) and (not back['tradeTxt'])))
    silver_ui = sj(pg, "() => { const el = document.querySelector('.dg-am-foot'); const s = window.__SW.state; return { txt: el ? el.textContent.trim() : '', silver: s.silver }; }")
    rec['b2_silver_ui'] = silver_ui
    checks.append((f'{tag}: 화면 은화 정수 통일(305.20896 → 305 표시 · 장부 소수 원본 보존)', ('305' in silver_ui['txt']) and ('305.20896' not in silver_ui['txt']) and abs(silver_ui['silver'] - 305.20896) < 1e-5))
    if not mobile:
        if not LITE: shot(pg, os.path.join(shots_dir, f'guild-actmap-{tag}.png'))
    mark('{tag}', 'actmap-back')
    # ── Batch 1: BYOK(탭 메모리 전용 · 키 없음 외부 호출 0 · 새로고침 소멸) — 게임 세션 뒤에 별도 탭에서 검증(게임 탭이 백그라운드로 내려가 캔버스가 비워지는 것 방지) ──
    # ── Batch 1: BYOK(탭 메모리 전용 · 키 없음 외부 호출 0 · 새로고침 소멸) ──
    bp = bctx.new_page()
    bp_errs = []
    bp.on('pageerror', lambda e: bp_errs.append('BYOK PAGEERROR ' + str(e)[:200]))
    bp.goto(f'{base}/medieval-guild/qa/byok.html', wait_until='load', timeout=90000)
    bp.wait_for_function("window.__B", timeout=30000)
    byok0 = sj(bp, """async () => {
        const B = window.__B;
        let calls = 0;
        const spy = async () => { calls += 1; return { ok: true, status: 200, json: async () => ({}) }; };
        const r = await B.requestBanter('advice', { who: '리아' }, { fetchImpl: spy });
        const stored = [];
        try { for (let i = 0; i < localStorage.length; i++) stored.push('L:' + localStorage.key(i)); } catch (e) {}
        try { for (let i = 0; i < sessionStorage.length; i++) stored.push('S:' + sessionStorage.key(i)); } catch (e) {}
        const lsDump = JSON.stringify(Object.assign({}, localStorage));
        return { hasKey: B.hasKey(), source: r.source, calls, text: r.text, stored, hasKeyInStorage: /gemini|AIza/i.test(lsDump) };
    }""")
    rec['byok_nokey'] = byok0
    checks.append((f'{tag}: BYOK 키 없음 → 로컬 폴백 · 외부 호출 0회 · 저장소 0건', (not byok0['hasKey']) and byok0['source'] == 'local' and byok0['calls'] == 0 and (not byok0['hasKeyInStorage'])))
    byok_set = sj(bp, """async () => {
        const B = window.__B;
        const res = B.setKey('AIza' + 'k'.repeat(33));
        const lsDump = JSON.stringify(Object.assign({}, localStorage));
        const ssDump = JSON.stringify(Object.assign({}, sessionStorage));
        return { ok: res.ok, persist: res.persist, hasKey: B.hasKey(), masked: res.masked, leaked: /AIza|kkkkkkkk/.test(lsDump + ssDump), notice: B.GEMINI_NOTICE };
    }""")
    rec['byok_set'] = byok_set
    checks.append((f'{tag}: BYOK 키 켜기 = 탭 메모리 전용(memory) · 저장소 기록 0 · 안내 문구', byok_set['ok'] and byok_set['persist'] == 'memory' and byok_set['hasKey'] and (not byok_set['leaked']) and ('요금' in byok_set['notice']) and ('새로고침' in byok_set['notice'])))
    bp.reload(wait_until='load', timeout=90000)
    bp.wait_for_function("window.__B", timeout=30000)
    byok_reload = sj(bp, """() => { const B = window.__B; return { hasKey: B.hasKey(), key: B.getKey() }; }""")
    rec['byok_reload'] = byok_reload
    checks.append((f'{tag}: BYOK 새로고침 후 키 즉시 소멸', (not byok_reload['hasKey']) and byok_reload['key'] == ''))
    checks.append((f'{tag}: BYOK 검증 페이지 오류 0', len(bp_errs) == 0))
    bp.close()

    rec['errors'] = errors[:20]
    checks.append((f'{tag}: 콘솔 에러·404 0건', len(errors) == 0))
    bctx.close()
    ctx.close()
    return rec


def main():
    global LITE
    ap = argparse.ArgumentParser()
    ap.add_argument('--shots-dir', default='/workspace/downloads')
    ap.add_argument('--desktop-only', action='store_true')
    ap.add_argument('--mobile-only', action='store_true')
    ap.add_argument('--out', default='')
    ap.add_argument('--lite', action='store_true', help='Batch 1 필수 캡처 외 레거시 캡처 생략(시간 절약)')
    args = ap.parse_args()
    LITE = bool(args.lite)
    srv, port = start_server()
    base = f'http://127.0.0.1:{port}'
    checks = []
    recs = []
    with sync_playwright() as p:
        if not args.mobile_only:
            try:
                recs.append(run_pass(p, base, 'desktop', {'width': 1280, 'height': 800}, 1, False, args.shots_dir, checks))
            except Exception as e:
                recs.append({**(PARTIAL[-1] if PARTIAL else {'label': 'desktop'}), 'error': str(e)[:500]}); checks.append(('desktop: run_pass 예외 없음', False))
        if not args.desktop_only:
            try:
                recs.append(run_pass(p, base, 'mobile', {'width': 844, 'height': 390}, 2, True, args.shots_dir, checks))
            except Exception as e:
                recs.append({**(PARTIAL[-1] if PARTIAL else {'label': 'mobile'}), 'error': str(e)[:500]}); checks.append(('mobile: run_pass 예외 없음', False))
    srv.shutdown()
    failed = [c for c in checks if not c[1]]
    report = {'total': len(checks), 'passed': len(checks) - len(failed), 'failed': [c[0] for c in failed], 'checks': [{'name': n, 'ok': ok} for n, ok in checks], 'runs': recs}
    if args.out:
        with open(args.out, 'w', encoding='utf-8') as f:
            json.dump(report, f, ensure_ascii=False, indent=2)
    print(json.dumps(report, ensure_ascii=False, indent=1))
    sys.exit(0 if not failed else 1)


if __name__ == '__main__':
    main()
