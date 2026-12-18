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

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser(
    '~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
)
LITE = False  # --lite: Batch 1 필수 캡처만 남기고 레거시 캡처를 건너뛴다(저사양 SwiftShader 시간 절약)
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


def run_pass(p, base, label, viewport, dsf, mobile, shots_dir, checks):
    errors = []
    ctx = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'])
    bctx = ctx.new_context(viewport=viewport, device_scale_factor=dsf, is_mobile=mobile, has_touch=mobile)
    pg = bctx.new_page()
    pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:300]))
    pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:240]) if m.type == 'error' else None)
    pg.on('response', lambda r: errors.append(f'HTTP {r.status} {r.url[:140]}') if r.status >= 400 else None)
    tag = 'mobile' if mobile else 'desktop'
    rec = {'label': label, 'viewport': viewport, 'tag': tag}

    pg.goto(f'{base}/medieval-guild/', wait_until='load', timeout=90000)
    pg.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=90000)
    pg.wait_for_timeout(400)
    if not mobile:
        if not LITE: shot(pg, os.path.join(shots_dir, f'guild-title-{tag}.png'))
    rec['title'] = pg.title()
    checks.append((f'{tag}: 타이틀 = 다크 솔트', '다크 솔트' in pg.title()))

    # ── Batch 1: BYOK(탭 메모리 전용 · 키 없음 외부 호출 0 · 새로고침 소멸) ──
    bp = bctx.new_page()
    bp_errs = []
    bp.on('pageerror', lambda e: bp_errs.append('BYOK PAGEERROR ' + str(e)[:200]))
    bp.goto(f'{base}/medieval-guild/', wait_until='load', timeout=90000)
    bp.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=90000)
    byok0 = sj(bp, """async () => {
        const B = await import('./src/dungeon/banter.js');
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
        const B = await import('./src/dungeon/banter.js');
        const res = B.setKey('AIza' + 'k'.repeat(33));
        const lsDump = JSON.stringify(Object.assign({}, localStorage));
        const ssDump = JSON.stringify(Object.assign({}, sessionStorage));
        return { ok: res.ok, persist: res.persist, hasKey: B.hasKey(), masked: res.masked, leaked: /AIza|kkkkkkkk/.test(lsDump + ssDump), notice: B.GEMINI_NOTICE };
    }""")
    rec['byok_set'] = byok_set
    checks.append((f'{tag}: BYOK 키 켜기 = 탭 메모리 전용(memory) · 저장소 기록 0 · 안내 문구', byok_set['ok'] and byok_set['persist'] == 'memory' and byok_set['hasKey'] and (not byok_set['leaked']) and ('요금' in byok_set['notice']) and ('새로고침' in byok_set['notice'])))
    bp.reload(wait_until='load', timeout=90000)
    bp.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=90000)
    byok_reload = sj(bp, """async () => { const B = await import('./src/dungeon/banter.js'); return { hasKey: B.hasKey(), key: B.getKey() }; }""")
    rec['byok_reload'] = byok_reload
    checks.append((f'{tag}: BYOK 새로고침 후 키 즉시 소멸', (not byok_reload['hasKey']) and byok_reload['key'] == ''))
    checks.append((f'{tag}: BYOK 검증 페이지 오류 0', len(bp_errs) == 0))
    bp.close()

    # ── 시작 → 거점 마을(다크 RPG 메인 무대) + 1막 서사/컷신 ──
    # 타이틀 주인공 클래스 선택 — 3종 토글 확인(최종은 전사로 시작)
    if not mobile:
        cls_ok = sj(pg, "() => { const out = {}; for (const c of ['mage', 'rogue', 'warrior']) { const b = document.querySelector('[data-act=hero-class][data-class=\"' + c + '\"]'); if (b) b.click(); out[c] = window.__SW.state.rpg.heroClass; } return out; }")
        rec['hero_class_pick'] = cls_ok
        checks.append((f'{tag}: 주인공 클래스 3종 선택(마법사/암살자/전사)', cls_ok.get('mage') == 'mage' and cls_ok.get('rogue') == 'rogue' and cls_ok.get('warrior') == 'warrior'))
    sj(pg, "() => { const b = document.querySelector('[data-act=start]'); if (b) b.click(); }")
    pg.wait_for_timeout(900)
    rec['start_overlays'] = handle_overlays(pg)
    pg.wait_for_timeout(900)
    st = sj(pg, "() => ({ phase: window.__SW.state.phase, floor: window.__SW.state.rpg.dungeon.activeRun && window.__SW.state.rpg.dungeon.activeRun.floor, seen: window.__SW.state.rpg.dungeon.story.seen.slice(), engine: !!window.__SW.dungeon })")
    rec['after_start'] = st
    checks.append((f'{tag}: 시작 직후 다크 RPG 메인(거점 마을, DUNGEON/floor0)', st['phase'] == 'DUNGEON' and st['floor'] == 0 and st['engine']))
    checks.append((f'{tag}: 1막 서사 해금', 'act1_arrival' in st['seen']))
    pg.wait_for_timeout(700)
    rec['village_dbg'] = sj(pg, "() => { const d = window.__SW.dungeon.debug(); return { floorId: d.floorId, allies: d.allies.map(a=>a.id), player: d.player, frames: d.frames }; }")
    checks.append((f'{tag}: 거점 마을 3D — 파티(리아·코르반) 대기', rec['village_dbg']['floorId'] == 'village' and set(['lia', 'korban']).issubset(set(rec['village_dbg']['allies']))))
    if not LITE: shot(pg, os.path.join(shots_dir, f'guild-diablo-village-{tag}.png'))
    # ── Batch 1: 거점 마을 실화면 캡처 ──
    shot(pg, os.path.join(shots_dir, 'dark-salt-b1-village.png' if not mobile else 'dark-salt-b1-village-mobile.png'))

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
    shot(pg, os.path.join(shots_dir, 'dark-salt-b1-upgrade.png' if not mobile else 'dark-salt-b1-upgrade-mobile.png'))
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

    # ── 거점 마을 UI: 시설 라벨 클릭 → 심연 포탈 → 1층 ──
    rec['village_labels'] = sj(pg, "() => [...document.querySelectorAll('[data-village]')].map(e => e.dataset.village)")
    checks.append((f'{tag}: 거점 마을 시설 라벨 7종', len(rec['village_labels']) >= 7))
    sj(pg, "() => { const b = document.querySelector('[data-village=portal]'); if (b) b.click(); }")
    pg.wait_for_timeout(450)
    warped_via_ui = sj(pg, "() => { const b = document.querySelector('[data-dg-act=warp][data-floor=\"1\"]'); if (b) { b.click(); return true; } return false; }")
    if not warped_via_ui:
        sj(pg, "() => window.__SW.dispatch({ type: 'DUNGEON_WARP', floor: 1 })")
    rec['warp_via_ui'] = warped_via_ui
    pg.wait_for_timeout(900)
    rec['floor1_overlays'] = handle_overlays(pg)
    pg.wait_for_timeout(900)
    f1 = sj(pg, "() => { const d = window.__SW.dungeon.debug(); return { floor: d.floor, floorId: d.floorId, alive: d.alive, total: d.total, hp: d.player.hp, mp: d.player.mp, seen: window.__SW.state.rpg.dungeon.story.seen.slice() }; }")
    rec['floor1'] = f1
    checks.append((f'{tag}: 1층 고딕 지하묘지 진입 · 적 8종', f1['floor'] == 1 and f1['floorId'] == 'crypt' and f1['total'] == 8))
    checks.append((f'{tag}: 1층 서사(floor1_enter) 해금', 'floor1_enter' in f1['seen']))

    # ── 전투 — 적 무리 근처로 이동 → 화염 휠윈드 + 기본 공격 ──
    sj(pg, "() => { const e = window.__SW.dungeon; e.setPlayerPos(-2.5, 0.5); }")
    pg.wait_for_timeout(650)
    sj(pg, "() => { const e = window.__SW.dungeon; e.cast('roar'); e.cast('whirlwind'); }")
    pg.wait_for_timeout(260)
    sj(pg, "() => { window.__SW.dungeon.cast('smash'); }")
    pg.wait_for_timeout(380)
    if not LITE: shot(pg, os.path.join(shots_dir, f'guild-diablo-dungeon-{tag}.png'))
    shot(pg, os.path.join(shots_dir, 'dark-salt-b1-dungeon.png' if not mobile else 'dark-salt-b1-dungeon-mobile.png'))
    f1b = sj(pg, "() => { const d = window.__SW.dungeon.debug(); return { hp: d.player.hp, mp: d.player.mp, alive: d.alive, skillUsed: Object.keys(d.rt.cds).length, enemiesHit: d.enemies.filter(e=>e.hp<e.maxHp).length, rt: d.rt }; }")
    rec['combat1'] = f1b
    checks.append((f'{tag}: 스킬 시전 기록(휠윈드·강타·함성)', f1b['skillUsed'] >= 3))
    checks.append((f'{tag}: 전투 피해 발생', f1b['enemiesHit'] >= 1))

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
    checks.append((f'{tag}: 1층 클리어 판정 + 카엘라 합류 서사 큐', d1['cleared'] and ('kaela_join' in d1['unseen'])))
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
    checks.append((f'{tag}: 스토리 동료 카엘라 합류·동행', comp['joined'].get('kaela') is True and 'kaela' in comp['active']))
    # 포탈로 2층 → 바로 3층(보스 레이드) 으로
    sj(pg, "() => window.__SW.dispatch({ type: 'DUNGEON_DESCEND' })")
    pg.wait_for_timeout(800)
    rec['floor2_overlays'] = handle_overlays(pg)
    pg.wait_for_timeout(500)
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
    pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:300]))
    pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:240]) if m.type == 'error' else None)
    pg.on('response', lambda r: errors.append(f'HTTP {r.status} {r.url[:140]}') if r.status >= 400 else None)
    pg.goto(f'{base}/medieval-guild/', wait_until='load', timeout=90000)
    pg.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=90000)
    cont = sj(pg, "() => { const b = document.querySelector('[data-act=continue]'); if (b) { b.click(); return true; } return false; }")
    rec['continue_btn'] = cont
    pg.wait_for_timeout(900)
    handle_overlays(pg)
    pg.wait_for_timeout(600)
    rec['err_trace_cont'] = len(errors)
    sj(pg, "() => { const s = window.__SW.state; if (s.phase !== 'DUNGEON') { if (s.phase === 'HUB') window.__SW.dispatch({ type: 'ENTER_DUNGEON', village: true }); } }")
    pg.wait_for_timeout(500)
    rec['after_continue'] = sj(pg, "() => { const s = window.__SW.state; const r = s.rpg.dungeon.activeRun; return { phase: s.phase, floor: r && r.floor, inv: s.rpg.dungeon.inventory.length, joined: s.rpg.dungeon.comp.joined, seen: s.rpg.dungeon.story.seen.slice() }; }")
    checks.append((f'{tag}: 이어하기 세이브 복원(거점 마을·동료·서사 유지)', cont and rec['after_continue']['phase'] == 'DUNGEON' and rec['after_continue']['floor'] == 0 and rec['after_continue']['joined'].get('kaela') is True))
    sj(pg, "() => { const b = document.querySelector('[data-village=portal]'); if (b) b.click(); }")
    pg.wait_for_timeout(450)
    w3 = sj(pg, "() => { const b = document.querySelector('[data-dg-act=warp][data-floor=\"3\"]'); if (b) { b.click(); return true; } return false; }")
    if not w3:
        sj(pg, "() => { const s = window.__SW.state; if (s.phase === 'HUB') window.__SW.dispatch({ type: 'ENTER_DUNGEON', village: true }); window.__SW.dispatch({ type: 'DUNGEON_WARP', floor: 3 }); }")
    pg.wait_for_timeout(900)
    rec['floor3_overlays'] = handle_overlays(pg)
    pg.wait_for_timeout(1100)
    f3 = sj(pg, "() => { const d = window.__SW.dungeon.debug(); return { floor: d.floor, floorId: d.floorId, boss: d.boss, total: d.total, allies: d.allies.map(a=>a.id), seen: window.__SW.state.rpg.dungeon.story.seen.slice(), unseen: window.__SW.state.rpg.dungeon.story.unseen.slice(), joined: window.__SW.state.rpg.dungeon.comp.joined }; }")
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
    checks.append((f'{tag}: 스토리 동료 발렌 합류 · 3막 서사/보스 로어 해금', f3['joined'].get('valen') is True and 'floor3_enter' in f3['seen'] and ('azgorath_encounter' in f3['seen'] or 'azgorath_encounter' in f3.get('unseen', []))))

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
        for (let i = 0; i < 45; i++) {
            e.simulate(0.2);
            d = e.debug();
            if (d.boss && d.boss.raidPattern) { pat = d.boss.raidPattern; break; }
            if (!d.boss || !d.boss.alive || d.frozen) break;
        }
        return { raidPhase: d && d.boss && d.boss.raidPhase, raidPattern: pat, elapsedT: d && d.boss && d.boss.elapsedT, ai: d && d.boss && d.boss.aiState };
    }""")
    rec['boss_raid'] = raid_dbg
    checks.append((f'{tag}: 뮤즈 boss_raids — 페이즈 전환·패턴 선택(abyss_rift/salt_storm/lord_judgement)', raid_dbg['raidPhase'] is not None and raid_dbg['raidPhase'] >= 2 and raid_dbg['raidPattern'] in ('abyss_rift', 'salt_storm', 'lord_judgement')))
    checks.append((f'{tag}: 보스 HP 바 · 파티 HP 바 표시', boss_dbg['bossbar'] and boss_dbg['party'] >= 4))

    # 보스 처치 → 전설 확정 드롭 빛기둥 → 승리
    sj(pg, "() => { const e = window.__SW.dungeon; e.killAll(); e.simulate(0.06); }")
    pg.wait_for_timeout(300)
    ld = sj(pg, """() => { const s = window.__SW.state; const r = s.rpg.dungeon.activeRun; const d = window.__SW.dungeon.debug(); const p = r && r.pendingDrops ? r.pendingDrops.find(x => x.legend) : null; return { drops: d.drops.map(x => ({ grade: x.grade, itemId: x.itemId })), legendary: !!(r && r.pendingDrops && r.pendingDrops.some(x => x.grade === 'legendary')), labels: [...document.querySelectorAll('.dg-loot-label.grade-legendary')].map(e => e.innerText), legend: p ? { uid: p.legend.uid, name: p.legend.name, rarity: p.legend.rarity, affixes: p.legend.affixes.length, sockets: p.legend.sockets.length, gemId: p.gemId || null } : null }; }""")
    rec['boss_loot'] = ld
    rec['boss_loot_legend'] = ld.get('legend') if isinstance(ld, dict) else None
    ld_leg = rec['boss_loot_legend']
    checks.append((f'{tag}: 뮤즈 items_legendary — 전설 드롭 고유 uid·접사 5·소켓·보석', ld_leg is not None and str(ld_leg.get('uid', '')).startswith('drop_dg_') and ld_leg.get('affixes') == 5 and ld_leg.get('sockets', 0) >= 1 and ld_leg.get('rarity') == 'legendary'))
    rec['err_trace_loot'] = len(errors)
    if not LITE: shot(pg, os.path.join(shots_dir, f'guild-diablo-loot-{tag}.png'))
    checks.append((f'{tag}: 보스 처치 → 전설 확정 드롭(주황 빛기둥/라벨)', ld['legendary'] and len(ld['labels']) >= 1))
    try:
        pg.wait_for_function("() => { const s = window.__SW.state; const r = s.rpg.dungeon.activeRun; return !!(r && r.victory); }", timeout=12000)
    except Exception:
        pass
    pg.wait_for_timeout(350)
    vc = sj(pg, "() => { const s = window.__SW.state; const r = s.rpg.dungeon.activeRun; return { victory: r && r.victory, modal: !document.getElementById('dgModal').hidden, silver: s.silver, trust: s.trust, awe: s.awe, seen: s.rpg.dungeon.story.seen.slice(), unseen: s.rpg.dungeon.story.unseen.slice(), clears: s.rpg.dungeon.clears }; }")
    rec['victory'] = vc
    rec['err_trace_vic'] = len(errors)
    checks.append((f'{tag}: 승리 전이 · 연대기 엔딩 · 보상(신뢰/위압)', vc['victory'] and ('ending_cleanse' in vc['seen'] or 'ending_cleanse' in vc.get('unseen', [])) and vc['clears'] >= 1))
    # 승리 모달 → 다음 회차 대신 거점 귀환 → 장비/연대기 드로어 캡처
    sj(pg, "() => { const b = document.querySelector('#dgModal [data-dg-act=to-village]'); if (b) b.click(); else window.__SW.dispatch({ type: 'DUNGEON_TO_VILLAGE' }); }")
    pg.wait_for_timeout(700)
    handle_overlays(pg)
    pg.wait_for_timeout(400)
    # 장비 드로어
    sj(pg, "() => { const b = document.querySelector('[data-dg=inventory]'); if (b) b.click(); }")
    pg.wait_for_timeout(450)
    shot(pg, os.path.join(shots_dir, f'guild-diablo-inventory-{tag}.png'))
    inv = sj(pg, "() => { const s = window.__SW.state; const dg = s.rpg.dungeon; return { inv: dg.inventory.length, equipped: Object.values(dg.equipped).filter(Boolean).length, legendary: dg.legendary, stones: dg.stones, xp: s.rpg.chars.asel.xp, drawer: !document.getElementById('dgDrawer').hidden, cells: document.querySelectorAll('.dg-inv-cell:not(.empty)').length, slots: document.querySelectorAll('.dg-eq-slot').length }; }")
    rec['inventory'] = inv
    rec['err_trace_inv'] = len(errors)
    checks.append((f'{tag}: 장비 드로어 — 6슬롯·인벤토리·장착 반영', inv['drawer'] and inv['slots'] == 6 and inv['inv'] >= 1 and inv['legendary'] >= 1 and inv['xp'] > 0))
    leg_inv = sj(pg, "() => { const dg = window.__SW.state.rpg.dungeon; const it = dg.inventory.find(i => i.rarity); const gems = Object.values(dg.gems || {}).reduce((a, b) => a + b, 0); const btn = [...document.querySelectorAll('.dg-inv-cell')].some(c => c.getAttribute('title') && c.getAttribute('title').length > 0); return it ? { uid: it.uid, rarity: it.rarity, affixes: (it.affixes || []).length, sockets: (it.sockets || []).length, gems, name: it.name } : { gems, cells: btn }; }")
    rec['legend_inventory'] = leg_inv
    checks.append((f'{tag}: 인벤토리 전설 인스턴스(접사·소켓) 보존 · 보석', ('rarity' in leg_inv) and leg_inv['rarity'] == 'legendary' and leg_inv['affixes'] == 5 and leg_inv['gems'] >= 1))
    # 연대기 탭
    sj(pg, "() => { const b = document.querySelector('[data-dg-act=drawer-tab][data-tab=story]'); if (b) b.click(); }")
    pg.wait_for_timeout(350)
    if not LITE: shot(pg, os.path.join(shots_dir, f'guild-diablo-chronicle-{tag}.png'))
    chron = sj(pg, "() => ({ entries: document.querySelectorAll('.dg-chron-entry').length, cuts: document.querySelectorAll('[data-dg-act=cut-play]').length })")
    rec['chronicle'] = chron
    checks.append((f'{tag}: 연대기 탭 — 해금 서사·컷신 다시보기 3편', chron['entries'] >= 3 and chron['cuts'] == 3))
    # 세계지도(상인 거래 서브) 복귀 버튼
    sj(pg, "() => { const c = document.querySelector('[data-dg=drawer-close]'); if (c) c.click(); const b = document.querySelector('[data-dg=trade]'); if (b) b.click(); }")
    pg.wait_for_timeout(700)
    back = sj(pg, "() => ({ phase: window.__SW.state.phase, hudTop: !document.getElementById('hudTop').hidden, brand: document.querySelector('.sw-brand') ? document.querySelector('.sw-brand').textContent : '', rpgHome: !!document.querySelector('[data-act=to-dungeon]') })")
    rec['trade_back'] = back
    rec['err_trace_final'] = len(errors)
    checks.append((f'{tag}: 세계지도·상인 거래 서브 화면 복귀(HUB)', back['phase'] == 'HUB' and back['hudTop'] and '다크 솔트' in back['brand']))
    if not mobile:
        if not LITE: shot(pg, os.path.join(shots_dir, f'guild-trade-sub-{tag}.png'))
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
            recs.append(run_pass(p, base, 'desktop', {'width': 1440, 'height': 900}, 1, False, args.shots_dir, checks))
        if not args.desktop_only:
            recs.append(run_pass(p, base, 'mobile', {'width': 844, 'height': 390}, 2, True, args.shots_dir, checks))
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
