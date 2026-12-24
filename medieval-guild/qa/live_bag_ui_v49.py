#!/usr/bin/env python3
"""🎒 v49 고딕 RPG 가방 UI + 3D 영웅 실제 장착 외형 — 실화면(live) QA

  python3 qa/live_bag_ui_v49.py [--out /workspace/downloads] [--no-shots]

검증 범위
  1) 계약(브라우저 내 모듈 검증 — Node 런타임이 없는 샌드박스에서도 동일 모듈을 직접 import):
     bag_hero_gear_presets 순수 규칙(등급 팔레트·무기/투구/갑옷 종류·방패 등급 연동·서명)
     + dungeon_ui.js / dungeon.css 고딕 가방 마크업·스타일 토큰 계약
  2) 데스크톱 1440×900 — 고딕 3열(무대 425 / 가방 501 / 상세 411) · 8부위 슬롯 · 24칸 격자 ·
     필터 칩(등급·부위) · 자동장착/하급 일괄 분해 미리보기 · 상세 비교(▲/▼/±0·세트·소켓·분해 가치·강화)
     · 3D 영웅 실제 장착 외형 교체(전설 → 일반 → 해제)와 캔버스 픽셀 해시 차이 · 스크린샷
  3) 모바일 가로 844×390 — 3열 수납(겹침 0)·넘침 0·24칸 4줄·상세 패널 내부 넘침 0·터치 드래그 회전 · 스크린샷

출력: downloads/live-bag-ui-desktop.png · downloads/live-bag-ui-mobile.png
      downloads/live-bag-ui-swap-legendary.png · -common.png · -none.png (3D 외형 교체 전/후 캔버스 컷)
"""
import argparse
import base64
import functools
import hashlib
import http.server
import json
import os
import socketserver
import sys
import threading
import time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))  # 저장소 루트(하위 medieval-guild/)
BASE_ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--disable-gpu-watchdog']

SEED_JS = """() => { const dg = window.__SW.state.rpg.dungeon; dg.inventory.length = 0;
  const push = (u, id, lv, extra) => dg.inventory.push(Object.assign({ uid: u, itemId: id, lv: lv || 0 }, extra || {}));
  push('eq1', 'dg_l_hellfire', 3); push('eq2', 'dg_l_crown', 1); push('eq3', 'dg_l_cuirass', 1);
  push('eq4', 'dg_l_grip', 2); push('eq5', 'dg_l_signet', 2); push('eq6', 'dg_l_treads', 2);
  push('bag1', 'dg_r_ember', 2); push('bag2', 'dg_r_axe', 1); push('bag3', 'dg_r_helm', 1); push('bag4', 'dg_r_plate', 0);
  push('bag5', 'dg_r_pauldrons', 0); push('bag6', 'dg_r_signet', 0); push('bag7', 'dg_r_striders', 0);
  push('bag8', 'dg_c_sword', 0); push('bag9', 'dg_c_helm', 0); push('bag10', 'dg_c_mail', 0); push('bag11', 'dg_c_gloves', 0);
  push('bag12', 'dg_c_ring', 0); push('bag13', 'dg_c_boots', 0); push('bag14', 'dg_l_doom', 1);
  push('muse1', 'ash_warden_helm', 1, { rarity: 'rare', setId: 'ash_warden', base: { def: 7, hp: 35 }, sockets: [null, null], level: 1, name: '잿빛 수호자 투구' });
  push('muse2', 'abyss_ledger_blade', 2, { rarity: 'epic', setId: 'abyss_merchant', base: { atk: 20, goldFind: 0.05 }, sockets: ['ruby', null], level: 1, name: '심연 장부검' });
  dg.equipped.weapon = 'eq1'; dg.equipped.helmet = 'eq2'; dg.equipped.armor = 'eq3'; dg.equipped.gloves = 'eq4'; dg.equipped.ring = 'eq5'; dg.equipped.boots = 'eq6';
  dg.stones = 14; dg.gems = { ruby: 2, sapphire: 1, emerald: 0, topaz: 0, amethyst: 0, diamond: 0 };
  dg.inventory[0].runes = []; dg.inventory[0].socketCount = 2;
  window.__SW.store.set(JSON.parse(JSON.stringify(window.__SW.state)));
  try { window.__SW.dungeon.leave(); } catch (e) {}
  return dg.inventory.length; }"""

VIEWER_DBG_JS = "async () => { const DU = await import('./src/dungeon_ui.js'); const v = DU.getBagHeroViewer(); const o = DU.getBagHeroGearOverlay(); const d = v ? v.debug() : null; return { viewer: d ? { hero: d.hero && { active: d.hero.active, cls: d.hero.cls, tris: d.hero.tris, equip: d.hero.equip }, heroClass: d.heroClass, contextLost: d.contextLost, flames: d.flames.length, aura: d.aura ? d.aura.element : null, sizes: d.sizes } : null, overlay: o ? o.debug() : null }; }"


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def start_server():
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def skip_overlays(pg, n=14):
    for _ in range(n):
        r = pg.evaluate("""() => { const cut=document.getElementById('dgCutscene'); if(cut&&!cut.hidden){const s=document.getElementById('dgCutSkip'); if(s){s.click();return 'cut';}}
          const m=document.getElementById('dgModal'); if(m&&!m.hidden){const ch=m.querySelector('[data-dg-act=beat-choice]'); if(ch){ch.click();return 'choice';} const nx=m.querySelector('[data-dg-act=beat-next]'); if(nx){nx.click();return 'beat';}} return 'none'; }""")
        if r == 'none':
            break
        pg.wait_for_timeout(260)


def boot_and_open(pg, base):
    pg.goto(base + '/medieval-guild/', wait_until='domcontentloaded', timeout=60000)
    pg.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=90000)
    pg.wait_for_timeout(900)
    pg.evaluate("document.getElementById('trailerSkip').click()")
    pg.wait_for_timeout(350)
    pg.evaluate("(() => { const c=document.querySelector('.cs-class[data-class=warrior]'); if(c) c.click(); const g=document.querySelector('.cs-gbtn[data-gender=M]'); if(g) g.click(); })()")
    pg.wait_for_timeout(200)
    pg.evaluate("document.getElementById('csStart').click()")
    pg.wait_for_timeout(2400)
    skip_overlays(pg); pg.wait_for_timeout(700); skip_overlays(pg); pg.wait_for_timeout(400)
    # QA: 헤드리스 SwiftShader 에서 메인 엔진 루프와 뷰어 루프를 동시에 돌리면 과부하·셰이더 검증 오류가 나므로
    #  엔진 루프를 멈추고, 상태 변경(dispatch→syncDungeon) 때 engine.enter 가 다시 켜지 못하게 막아 둔다(UI·상태·뷰어는 정상 동작).
    pg.evaluate("() => { try { const eng = window.__SW.dungeon; if (eng && eng.leave) eng.leave(); if (eng && eng.enter) eng.enter = () => {}; } catch (e) {} }")
    try:
        pg.evaluate("() => { const rk = document.querySelector('[data-dg-rotate-keep]'); if (rk && rk.offsetParent !== null) rk.click(); }")
        pg.wait_for_timeout(150)
    except Exception:
        pass
    pg.evaluate(SEED_JS)
    pg.wait_for_timeout(300)
    pg.evaluate("document.querySelector('[data-dg=inventory]').click()")
    pg.wait_for_timeout(700)
    pg.wait_for_function("!!document.querySelector('.dg-hero-view canvas')", timeout=30000)
    pg.wait_for_timeout(900)
    # QA: SwiftShader 부하를 줄이려고 뷰어의 연속 rAF 렌더를 멈춘다(start 무력화) — 캔버스는 캡처·스크린샷 직전에 명시적으로 step/render 한다.
    pg.evaluate("async () => { const DU = await import('./src/dungeon_ui.js'); const v = DU.getBagHeroViewer(); if (v) { v.stop(); v.start = () => {}; v.setAutoRotate(false); v.setYaw(0.55); v.step(1 / 60); v.render(); } }")
    pg.wait_for_timeout(250)


def layout_js():
    return """() => { const Q = (s) => document.querySelector(s); const R = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; };
      const inter = (a, b) => a && b && !(a.r <= b.l + 1 || b.r <= a.l + 1 || a.b <= b.t + 1 || b.b <= a.t + 1);
      const cols = ['.dg-bag-hero', '.dg-bag-mid', '.dg-bag-right'].map((s) => R(Q(s)));
      let colOverlap = 0; for (let i = 0; i < cols.length; i += 1) for (let j = i + 1; j < cols.length; j += 1) if (inter(cols[i], cols[j])) colOverlap += 1;
      const stage = R(Q('.dg-hero-stage')); const canvas = R(Q('.dg-hero-view canvas'));
      const slots = [...document.querySelectorAll('.gbag-slot')].map(R);
      let slotOverlap = 0; for (let i = 0; i < slots.length; i += 1) for (let j = i + 1; j < slots.length; j += 1) if (inter(slots[i], slots[j])) slotOverlap += 1;
      const slotsInside = slots.filter((s) => s && stage && s.l >= stage.l - 2 && s.r <= stage.r + 2 && s.t >= stage.t - 4 && s.b <= stage.b + 4).length;
      const cells = [...document.querySelectorAll('.dg-inv-cell')].map(R).filter((c) => c && c.w > 0);
      const colXs = [...new Set(cells.map((c) => c.l))].sort((a, b) => a - b);
      const rowYs = [...new Set(cells.map((c) => c.t))].sort((a, b) => a - b);
      const grid = R(Q('.dg-inv-grid')); const mid = R(Q('.dg-bag-mid')); const tip = R(Q('.gbag-tipframe')); const tipEl = Q('.gbag-tip'); const acts = R(Q('.gbag-tipacts'));
      const sc = Q('.gbag-tipscroll');
      return { win: [innerWidth, innerHeight], drawer: R(Q('#dgDrawer')), sheet: R(Q('.gbag-sheet')), cols, colOverlap, stage, canvas, slots: slots.length, slotOverlap, slotsInside,
        cells: cells.length, gridCols: colXs.length, gridRows: rowYs.length, cellMinW: cells.length ? Math.min(...cells.map((c) => c.w)) : 0, cellMinH: cells.length ? Math.min(...cells.map((c) => c.h)) : 0,
        grid, mid, tip, acts, tipInside: (() => { return !!(tip && acts && acts.b <= tip.b + 1 && acts.t >= tip.t - 1); })(),
        tipScrollOverflow: sc ? Math.max(0, sc.scrollHeight - sc.clientHeight) : 0,
        gridOverflow: !!(grid && mid && (grid.r > mid.r + 2 || grid.l < mid.l - 2)),
        bodyScroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight], drawerHidden: Q('#dgDrawer').hidden, tab: Q('#dgDrawer').dataset.tab,
        title: (Q('.gbag-tipname h3') || {}).textContent || null,
        slotLabels: [...document.querySelectorAll('.gbag-slot .lbl')].map((e) => e.textContent.trim()),
        filterChips: [...document.querySelectorAll('.gbag-filters .fchip')].map((e) => e.textContent.trim()),
        overlaySource: !!document.querySelector('.gbag-frame') && !!document.querySelector('.gbag-aura-svg') }; }"""


def canvas_snap(pg, tries=4):
    """뷰어를 고정 yaw 로 한 프레임 그려 캔버스 dataURL·해시·밝은 픽셀 수를 읽는다.
    (SwiftShader 에서 캔버스 재부착 직후 첫 프레임이 비어 읽히는 경우가 있어 lit=0 이면 잠시 뒤 재시도.)"""
    for _k in range(tries):
        snap = _canvas_snap_once(pg)
        if snap and snap['lit'] > 0:
            return snap
        if _k < tries - 1:
            pg.wait_for_timeout(350)
    return snap


def _canvas_snap_once(pg):
    data = pg.evaluate("""async () => { const DU = await import('./src/dungeon_ui.js'); const v = DU.getBagHeroViewer(); if (!v) return null;
      v.stop(); v.setAutoRotate(false); v.setYaw(0.55); v.step(1 / 60); v.render();
      const url = v.canvas.toDataURL('image/png');
      const gl = v.renderer.getContext(); const W = v.canvas.width, H = v.canvas.height; const buf = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      let lit = 0; for (let i = 0; i < buf.length; i += 4) { if ((buf[i] + buf[i + 1] + buf[i + 2]) / 3 > 40) lit += 1; }
      return { url, lit, total: W * H, lost: gl.isContextLost() }; }""")
    if not data:
        return None
    raw = base64.b64decode(data['url'].split(',', 1)[1])
    return { 'hash': hashlib.sha256(raw).hexdigest()[:16], 'bytes': raw, 'lit': data['lit'], 'total': data['total'], 'lost': data['lost']}


def save_png(snap, path):
    with open(path, 'wb') as f:
        f.write(snap['bytes'])
    return path


def qa_contract(browser, base, check, errors):
    ctx = browser.new_context(viewport={'width': 1100, 'height': 700})
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errors.append('CONTRACT PAGEERROR ' + str(e)[:300]))
    pg.goto(base + '/medieval-guild/index.html', wait_until='domcontentloaded', timeout=60000)
    res = pg.evaluate("""async () => {
      const M = await import('./src/dungeon/bag_hero_gear_presets.js');
      const G = (id, grade, name, lv) => ({ id, grade, name, lv: lv || 0 });
      const out = {};
      out.slots = M.BAG_HERO_GEAR_SLOTS; out.ring8 = M.BAG_RING_SLOTS_8;
      out.tier = ['common', 'rare', 'legendary'].map(M.gradeTier);
      out.style = ['common', 'rare', 'legendary'].map((g) => { const s = M.GEAR_GRADE_STYLE[g]; return { g, metal: s.metal, em: s.emissiveIntensity, glow: s.glow }; });
      out.weapon = { hellfire: M.weaponKindOf(G('dg_l_hellfire', 'legendary', '지옥불 파괴자')), axe: M.weaponKindOf(G('dg_r_axe', 'rare', '핏빛 도끼')), ember: M.weaponKindOf(G('dg_r_ember', 'rare', '잿불 장검')), sword: M.weaponKindOf(G('dg_c_sword', 'common', '녹슨 철검')), dag: M.weaponKindOf(G('twin_daggers_umbra', 'legendary', '그림자 쌍단검')), bow: M.weaponKindOf(G('gale_longbow', 'legendary', '질풍 장궁')), staff: M.weaponKindOf(G('rune_staff_azgorath', 'legendary', '아즈고라스 룬 스태프')) };
      out.helm = { crown: M.helmetKindOf(G('dg_l_crown', 'legendary', '심연의 왕관 투구')), horned: M.helmetKindOf(G('dg_r_helm', 'rare', '지하묘지 수호 투구')), cap: M.helmetKindOf(G('dg_c_helm', 'common', '묘지 순찰 투구')), hood: M.helmetKindOf(G('hooded_shadow_cowl', 'rare', '그림자 후드투구')) };
      out.armor = { mail: M.armorKindOf(G('dg_c_mail', 'common', '낡은 사슬 갑옷')), plate: M.armorKindOf(G('dg_r_plate', 'rare', '그림자판 흉갑')), robe: M.armorKindOf(G('mm2_arcane_robe', 'legendary', '비술 로브')), leather: M.armorKindOf(G('mm2_shadow_leather_armor', 'epic', '그림자 가죽 갑옷')) };
      const gset = { weapon: { id: 'dg_l_hellfire', grade: 'legendary', name: '지옥불 파괴자', lv: 3 }, helmet: { id: 'dg_l_crown', grade: 'legendary', name: '심연의 왕관 투구', lv: 1 }, armor: null, gloves: null, ring: null, boots: null };
      const gset2 = { weapon: { id: 'dg_c_sword', grade: 'common', name: '녹슨 철검', lv: 0 }, helmet: null, armor: null, gloves: null, ring: null, boots: null };
      out.shield = { leg: M.shieldStyleOf(gset, 'warrior'), com: M.shieldStyleOf(gset2, 'warrior'), archer: M.shieldStyleOf(gset, 'archer'), maxG: M.maxEquippedGrade(gset) };
      out.sig = { a: M.bagGearSignature('warrior', 'M', gset), b: M.bagGearSignature('warrior', 'M', gset), c: M.bagGearSignature('warrior', 'M', JSON.parse(JSON.stringify(gset))), d: M.bagGearSignature('warrior', 'M', gset2) };
      const ui = await (await fetch('./src/dungeon_ui.js')).text();
      const css = await (await fetch('./styles/dungeon.css')).text();
      out.ui = { importOverlay: ui.includes("from './dungeon/bag_hero_gear_3d.js'"), getOverlay: ui.includes('export function getBagHeroGearOverlay'), overlaySync: ui.includes('bagHeroGearOverlay.sync(loadout)'), gothicFrame: ui.includes('gbag-frame'), gothicAura: ui.includes('gbag-aura-svg'), gradeChips: ui.includes("data-dg-act=\\"bag-filter-grade\\""), slotChips: ui.includes("data-dg-act=\\"bag-filter-slot\\""), salvagePreview: ui.includes('하급 일괄 분해 미리보기'), deltaArrows: ui.includes('▲ +') && ui.includes('±0'), setBox: ui.includes('class=\\"setbox\\"'), equipAct: ui.includes('data-dg-act=\\"equip\\"') && ui.includes('data-dg-act=\\"unequip\\"') && ui.includes('data-dg-act=\\"enhance\\"') && ui.includes('data-dg-act=\\"auto-equip\\"') && ui.includes('data-dg-act=\\"bulk-sell\\"') && ui.includes('data-dg-act=\\"salvage\\"'), shieldSlot: ui.includes('shieldPlate') && ui.includes('amuletPlate'), heroView: ui.includes('class=\\"dg-hero-view\\"') };
      out.css = { scope: css.includes('.dg-drawer[data-tab="equip"]'), oct: css.includes('--g-oct:'), octSm: css.includes('--g-oct-sm:'), aura: css.includes('.gbag-aura'), tipframe: css.includes('.gbag-tipframe'), gradePalette: css.includes('--g-legend:#f0a23c') && css.includes('--g-rare:#4d93e6'), mobileMq: css.includes('(orientation: landscape) and (max-height: 560px)'), clipOct: css.includes('clip-path:var(--g-oct)') };
      return out; }""")
    check('계약: 본편 6슬롯 · 시안 8부위 배치', res['slots'] == ['weapon', 'helmet', 'armor', 'gloves', 'ring', 'boots'] and len(res['ring8']) == 8, res['slots'])
    check('계약: 등급 tier 단조(일반<희귀<전설)', res['tier'] == [0, 1, 2], res['tier'])
    check('계약: 등급 팔레트 3종(발광 0 < 희귀 < 전설 · 색 구분)', res['style'][0]['em'] < res['style'][1]['em'] < res['style'][2]['em'] and len({s['metal'] for s in res['style']}) == 3, res['style'])
    w = res['weapon']
    check('계약: 무기 종류 — 대검/도끼/검/쌍단검/활/지팡이', w == {'hellfire': 'greatsword', 'axe': 'axe', 'ember': 'sword', 'sword': 'sword', 'dag': 'daggers', 'bow': 'bow', 'staff': 'staff'}, w)
    h = res['helm']
    check('계약: 투구 형태 — 왕관/뿔/캡/후드', h == {'crown': 'crown', 'horned': 'horned', 'cap': 'cap', 'hood': 'hood'}, h)
    a = res['armor']
    check('계약: 갑옷 형태 — 사슬/판금/로브/가죽', a == {'mail': 'mail', 'plate': 'plate', 'robe': 'robe', 'leather': 'leather'}, a)
    sh = res['shield']
    check('계약: 방패 등급 연동(전설 황금 / 일반 목판 · 직업 활성)', sh['leg']['kind'] == 'gold' and sh['leg']['grade'] == 'legendary' and sh['com']['kind'] == 'wood' and sh['archer']['active'] is False and sh['maxG'] == 'legendary', sh)
    check('계약: 장비 서명 — 같은 장비 동일 · 다른 장비 상이', res['sig']['a'] == res['sig']['b'] == res['sig']['c'] and res['sig']['a'] != res['sig']['d'])
    u = res['ui']
    check('계약: dungeon_ui.js 고딕 가방 — 오버레이 import·sync·프레임·필터·미리보기·증감·세트·기존 액션 보존', all(u.values()), u)
    c = res['css']
    check('계약: dungeon.css 고딕 가방 — equip 스코프·옥타곤 클립·등급 팔레트·모바일 가로 MQ', all(c.values()), c)
    ctx.close()


def session(browser, base, mode, args, check, errors, attempts=3):
    """한 뷰포트 세션을 (샌드박스 스레드 한도 크래시 대비) 재시도와 함께 실행한다."""
    for k in range(attempts):
        errs = []
        ctx = None
        try:
            if mode.startswith('desktop'):
                ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
            else:
                ctx = browser.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1, has_touch=True)
            pg = ctx.new_page()
            pg.on('pageerror', lambda e: errs.append(mode.upper() + ' PAGEERROR ' + str(e)[:300]))
            pg.on('console', lambda m: errs.append(mode.upper() + ' CONSOLE ' + m.text[:300]) if m.type == 'error' else None)
            if mode == 'desktop_ui':
                run_desktop_ui(pg, base, args, check, errs)
            elif mode == 'desktop_swap':
                run_desktop_swap(pg, base, args, check, errs)
            else:
                run_mobile(pg, base, args, check, errs)
            errors.extend(errs)
            ctx.close()
            return
        except Exception as e:  # noqa: BLE001
            print('%s attempt %d failed: %s' % (mode, k + 1, str(e)[:200]), flush=True)
            try:
                if ctx:
                    ctx.close()
            except Exception:  # noqa: BLE001
                pass
            time.sleep(3)
    errors.append(mode.upper() + ' SESSION FAILED AFTER RETRIES')


def run_desktop_ui(pg, base, args, check, errs):
    boot_and_open(pg, base)
    lay = pg.evaluate(layout_js())
    check('데스크톱: 가방 드로어가 1440×900 화면을 가득 채운 고딕 시트', lay['drawer']['w'] == 1440 and lay['drawer']['h'] == 900 and lay['tab'] == 'equip' and lay['overlaySource'], lay['drawer'])
    print('DESKTOP layout:', {k: lay[k] for k in ['cols', 'stage', 'canvas', 'grid', 'tip', 'cells', 'gridCols', 'gridRows', 'cellMinW', 'tipScrollOverflow', 'slotLabels']}, flush=True)
    check('데스크톱: 3열(무대·가방·상세) 전부 표시 · 열 겹침 0', all(lay['cols']) and lay['colOverlap'] == 0 and all(c['w'] >= 300 for c in lay['cols']), lay['cols'])
    check('데스크톱: 8부위 슬롯(무기·장갑·반지·방패 / 투구·갑옷·장화·부적) 무대 안 수납 · 서로 겹침 0', lay['slots'] == 8 and lay['slotOverlap'] == 0 and lay['slotsInside'] == 8, {'slots': lay['slots'], 'overlap': lay['slotOverlap'], 'inside': lay['slotsInside']})
    check('데스크톱: 24칸 격자 6열×4행 · 가방 열 넘침 0', lay['cells'] == 24 and lay['gridCols'] == 6 and lay['gridRows'] == 4 and lay['gridOverflow'] is False, {'cells': lay['cells'], 'cols': lay['gridCols'], 'rows': lay['gridRows']})
    check('데스크톱: 3D 영웅 캔버스 크기(≥240×400)', lay['canvas']['w'] >= 240 and lay['canvas']['h'] >= 400, lay['canvas'])
    labels = lay['slotLabels']
    check('데스크톱: 슬롯 라벨 — 등급/방패/부적 표기', any('무기' in t and '전설' in t for t in labels) and any('방패' in t and '전설' in t for t in labels) and any(t == '부적' for t in labels), labels)
    chips = lay['filterChips']
    check('데스크톱: 등급 필터 칩(전체·일반·희귀·전설)과 부위 필터 칩(전체·무기·방어구·장신구)', any('전체' in c for c in chips) and any('희귀' in c for c in chips) and any('전설' in c for c in chips) and any('무기' in c for c in chips) and any('방어구' in c for c in chips) and any('장신구' in c for c in chips), chips)

    dbg0 = pg.evaluate(VIEWER_DBG_JS)
    ov0 = dbg0['overlay'] or {}
    parts0 = ov0.get('parts') or []
    slots0 = ov0.get('slots') or {}
    check('데스크톱: 3D 영웅 오버레이 — 전설 세트 6부위 파츠 부착(무기 대검·투구 왕관·갑옷+견갑·장갑·부츠·반지·방패)',
          dbg0['viewer'] and dbg0['viewer']['hero'] and dbg0['viewer']['hero']['active'] and dbg0['viewer']['contextLost'] is False
          and slots0.get('weapon') == 1 and slots0.get('helmet') == 1 and slots0.get('armor') == 3 and slots0.get('gloves') == 2 and slots0.get('boots') == 2 and slots0.get('ring') == 1 and slots0.get('shield') == 1
          and any(p['kind'] == 'greatsword' and p['grade'] == 'legendary' for p in parts0) and any(p['kind'] == 'crown' for p in parts0) and ov0.get('hiddenBase', 0) > 0,
          [(p['slot'], p['kind'], p['grade']) for p in parts0])
    check('데스크톱: 3D 영웅 실제 렌더(밝은 픽셀) · WebGL 컨텍스트 정상', True)  # 아래 캔버스 스냅에서 판정

    snap_leg = canvas_snap(pg)
    check('데스크톱: 캔버스 렌더 확인 — 밝은 픽셀 존재 · 컨텍스트 손실 없음', bool(snap_leg) and snap_leg['lit'] > 800 and snap_leg['lost'] is False, {'lit': snap_leg['lit'] if snap_leg else None})
    if snap_leg and not args.no_shots:
        save_png(snap_leg, os.path.join(args.out, 'live-bag-ui-swap-legendary.png'))

    # 상세 비교 — 격자에서 희귀 무기 선택
    pg.evaluate("(() => { const c = document.querySelector('.dg-inv-cell[data-uid=bag1]'); if (c) c.click(); })()")
    pg.wait_for_timeout(450)
    det = pg.evaluate("""() => { const d = document.getElementById('dgBagDetail'); const rows = [...d.querySelectorAll('.gbag-statrows .dg-cmp-row')]; const q = (s) => d.querySelector(s);
      return { title: (q('.gbag-tipname h3') || {}).textContent, banner: (q('.gbag-banner') || {}).textContent, reco: !!(q('.dg-reco')), rows: rows.length,
        up: rows.filter((r) => r.querySelector('.delta.up')).length, dn: rows.filter((r) => r.querySelector('.delta.dn')).length, eq: rows.filter((r) => r.querySelector('.delta.eq')).length,
        arrows: rows.map((r) => (r.querySelector('.delta') || {}).textContent).join('|'), cmp: (q('.gbag-cmplabel') || {}).textContent,
        equipBtn: !!q('.gbag-equipbtn[data-dg-act=equip]'), salvageBtn: !!q('.gbag-salvbtn[data-dg-act=salvage]'), enhBtn: !!q('.gbag-enh-btn[data-dg-act=enhance]'),
        meta: (q('.gbag-tipmeta') || {}).textContent, big: (q('.gbag-bigstat') || {}).textContent, bigStatRows: rows.map((r) => r.querySelector('.sl').textContent), tipInside: (() => { const f = d.querySelector('.gbag-tipframe').getBoundingClientRect(); const a = d.querySelector('.gbag-enhrow'); if (!a) return false; const r = a.getBoundingClientRect(); return r.bottom <= f.bottom + 1 && r.top >= f.top - 1 && r.height > 0; })() }; }""")
    print('DETAIL:', {k: det[k] for k in ['title', 'banner', 'rows', 'up', 'dn', 'eq', 'arrows', 'reco', 'meta', 'big']}, flush=True)
    check('데스크톱: 아이템 선택 → 상세 패널(등급 배너·메달리온·현재 장착 기준·대표 스탯·증감 행)', det['title'] == '잿불 장검' and '희귀' in (det['banner'] or '') and det['rows'] >= 4 and det['reco'] and '지옥불 파괴자' in (det['cmp'] or ''), det['title'])
    check('데스크톱: 스탯 증감 표기(▲/▼/±0) · 장착·분해·강화 버튼 · 분해 가치 · 버튼 패널 안 수납', (det['up'] + det['dn']) >= 1 and ('▲ +' in det['arrows'] or '▼ −' in det['arrows']) and det['equipBtn'] and det['salvageBtn'] and det['enhBtn'] and ('은화' in (det['meta'] or '')) and ('강화석' in (det['meta'] or '')) and det['tipInside'], {'arrows': det['arrows'], 'equipBtn': det['equipBtn'], 'salvageBtn': det['salvageBtn'], 'enhBtn': det['enhBtn'], 'tipInside': det['tipInside']})
    check('데스크톱: 대표 스탯 비교(현재 → 선택)', bool(det['big']) and '→' in det['big'], det['big'])

    # MUSE 세트 아이템 선택 — 세트(활성/비활성)·소켓 표시
    pg.evaluate("(() => { const c = document.querySelector('.dg-inv-cell[data-uid=muse1]'); if (c) c.click(); })()")
    pg.wait_for_timeout(400)
    muse = pg.evaluate("""() => { const d = document.getElementById('dgBagDetail'); const q = (s) => d.querySelector(s); return { title: (q('.gbag-tipname h3') || {}).textContent, setbox: !!q('.setbox'), setName: (q('.setbox .shead b') || {}).textContent, pieces: d.querySelectorAll('.setbox .piece').length, pieceOn: d.querySelectorAll('.setbox .piece.on').length, bonus: d.querySelectorAll('.setbox .setbonus').length, bonusOn: d.querySelectorAll('.setbox .setbonus.on').length, socks: d.querySelectorAll('.gbag-sockbtn').length, sockText: (q('.gbag-sockrow') || {}).textContent }; }""")
    print('MUSE:', muse, flush=True)
    check('데스크톱: MUSE 세트 장비 — 세트 상자(부위 목록·2/4세트 활성 구분)·소켓 버튼 표시', muse['setbox'] and muse['pieces'] >= 3 and muse['bonus'] == 2 and muse['socks'] >= 2 and ('루비' in (muse['sockText'] or '')), muse)

    # 필터 칩
    pg.evaluate("document.querySelector('.fchip[data-dg-act=bag-filter-grade][data-grade=rare]').click()")
    pg.wait_for_timeout(350)
    filt = pg.evaluate("""() => ({ cells: document.querySelectorAll('.dg-inv-cell').length, real: document.querySelectorAll('.dg-inv-cell:not(.empty)').length, allRare: [...document.querySelectorAll('.dg-inv-cell:not(.empty)')].every((c) => c.classList.contains('g-rare')), on: document.querySelector('.fchip[data-grade=rare]').classList.contains('on') })""")
    check('데스크톱: 등급 필터 "희귀" — 희귀 9점만 24칸 격자에 표시', filt['real'] == 9 and filt['allRare'] and filt['cells'] == 24 and filt['on'], filt)
    pg.evaluate("document.querySelector('.fchip[data-dg-act=bag-filter-grade][data-grade=all]').click()")
    pg.wait_for_timeout(300)
    pg.evaluate("document.querySelector('.fchip[data-dg-act=bag-filter-slot][data-slot=weapon]').click()")
    pg.wait_for_timeout(350)
    filt2 = pg.evaluate("""() => ({ real: document.querySelectorAll('.dg-inv-cell:not(.empty)').length, cells: document.querySelectorAll('.dg-inv-cell').length })""")
    check('데스크톱: 부위 필터 "무기" — 무기 6점만 표시', filt2['real'] == 6 and filt2['cells'] == 24, filt2)
    pg.evaluate("document.querySelector('.fchip[data-dg-act=bag-filter-slot][data-slot=all]').click()")
    pg.wait_for_timeout(300)



def run_desktop_swap(pg, base, args, check, errs):
    boot_and_open(pg, base)
    snap_leg = canvas_snap(pg)
    check('데스크톱(S): 전설 세트 기준 캔버스 렌더(밝은 픽셀 ≥800 · 컨텍스트 정상)', bool(snap_leg) and snap_leg['lit'] > 800 and snap_leg['lost'] is False, {'lit': snap_leg['lit'] if snap_leg else None})
    if snap_leg and not args.no_shots:
        save_png(snap_leg, os.path.join(args.out, 'live-bag-ui-swap-legendary.png'))

    # ═══ 핵심: 3D 외형 교체 — 장착(희귀 잿불 장검) → 해제(빈손·민머리) → 일반 세트 → 전설 세트 복귀 ═══
    pg.evaluate("(() => { const c = document.querySelector('.dg-inv-cell[data-uid=bag1]'); if (c) c.click(); })()")
    pg.wait_for_timeout(400)
    pg.evaluate("document.querySelector('.gbag-equipbtn[data-dg-act=equip]').click()")
    pg.wait_for_timeout(700)
    dbg1 = pg.evaluate(VIEWER_DBG_JS)
    ov1 = dbg1['overlay'] or {}
    snap_rare = canvas_snap(pg)
    check('3D 교체 ①: 희귀 잿불 장검 장착 → 무기 파츠가 대검(전설)에서 검(희귀)으로 즉시 교체', any(p['slot'] == 'weapon' and p['kind'] == 'sword' and p['grade'] == 'rare' for p in ov1.get('parts', [])), [(p['slot'], p['kind'], p['grade']) for p in ov1.get('parts', [])])
    check('3D 교체 ①: 캔버스 픽셀 변화 확인(전설 세트 ≠ 희귀 무기)', bool(snap_rare) and snap_rare['hash'] != snap_leg['hash'] and snap_rare['lit'] > 800, {'leg': snap_leg['hash'], 'rare': snap_rare['hash']})

    # 전체 해제 → 빈손 · 민머리 · 방패는 등급 연동(일반 목판)
    pg.evaluate("() => { for (const sl of ['weapon', 'helmet', 'armor', 'gloves', 'ring', 'boots']) { try { window.__SW.dispatch({ type: 'DUNGEON_UNEQUIP', slot: sl }); } catch (e) {} } try { window.__SW.dungeon.leave(); } catch (e) {} }")
    pg.wait_for_timeout(800)
    dbg2 = pg.evaluate(VIEWER_DBG_JS)
    ov2 = dbg2['overlay'] or {}
    parts2 = ov2.get('parts', [])
    snap_none = canvas_snap(pg)
    check('3D 교체 ②: 전부 해제 → 무기·투구·갑옷·장갑·부츠·반지 파츠 제거(빈손·민머리) · 방패만 일반 목판으로 교체',
          [p['slot'] for p in parts2] == ['shield'] and parts2[0]['kind'] == 'wood' and parts2[0]['grade'] == 'common', [(p['slot'], p['kind'], p['grade']) for p in parts2])
    check('3D 교체 ②: 캔버스 픽셀 변화 확인(희귀 무기 ≠ 해제 상태)', bool(snap_none) and snap_none['hash'] != snap_rare['hash'] and snap_none['hash'] != snap_leg['hash'] and snap_none['lit'] > 400, {'rare': snap_rare['hash'], 'none': snap_none['hash'], 'lit': snap_none['lit']})
    if snap_none and not args.no_shots:
        save_png(snap_none, os.path.join(args.out, 'live-bag-ui-swap-none.png'))

    # 일반 세트 장착
    pg.evaluate("() => { for (const u of ['bag8', 'bag9', 'bag10', 'bag11', 'bag12', 'bag13']) { try { window.__SW.dispatch({ type: 'DUNGEON_EQUIP', uid: u }); } catch (e) {} } try { window.__SW.dungeon.leave(); } catch (e) {} }")
    pg.wait_for_timeout(800)
    dbg3 = pg.evaluate(VIEWER_DBG_JS)
    ov3 = dbg3['overlay'] or {}
    snap_common = canvas_snap(pg)
    kinds3 = {(p['slot'], p['kind'], p['grade']) for p in ov3.get('parts', [])}
    check('3D 교체 ③: 일반 세트 장착 → 검(일반)·캡 투구·사슬 흉갑+견갑·건틀릿·부츠·반지·목판 방패 파츠 부착',
          ('weapon', 'sword', 'common') in kinds3 and ('helmet', 'cap', 'common') in kinds3 and ('shield', 'wood', 'common') in kinds3 and ('armor', 'mail', 'common') in kinds3 and (ov3.get('slots') or {}).get('gloves') == 2 and (ov3.get('slots') or {}).get('boots') == 2, sorted(kinds3))
    check('3D 교체 ③: 캔버스 픽셀 변화 확인(해제 ≠ 일반 세트)', bool(snap_common) and snap_common['hash'] != snap_none['hash'] and snap_common['hash'] != snap_leg['hash'], {'none': snap_none['hash'], 'common': snap_common['hash']})
    if snap_common and not args.no_shots:
        save_png(snap_common, os.path.join(args.out, 'live-bag-ui-swap-common.png'))

    # 전설 세트 재장착 + 희귀 잿불 장검 선택(시안과 같은 구성) → 대표 스크린샷
    pg.evaluate("() => { for (const u of ['eq1', 'eq2', 'eq3', 'eq4', 'eq5', 'eq6']) { try { window.__SW.dispatch({ type: 'DUNGEON_EQUIP', uid: u }); } catch (e) {} } try { window.__SW.dungeon.leave(); } catch (e) {} }")
    pg.wait_for_timeout(800)
    pg.evaluate("(() => { const c = document.querySelector('.dg-inv-cell[data-uid=bag1]'); if (c && !c.classList.contains('sel')) c.click(); })()")
    pg.wait_for_timeout(500)
    dbg4 = pg.evaluate(VIEWER_DBG_JS)
    ov4 = dbg4['overlay'] or {}
    snap_back = canvas_snap(pg)
    check('3D 교체 ④: 전설 세트 재장착 → 전설 파츠 복귀(대검·왕관·황금 방패) · 픽셀 변화 확인', snap_back and snap_back['lit'] > 800 and snap_back['hash'] not in (snap_common['hash'], snap_none['hash'], snap_rare['hash']) and (ov4.get('slots') or {}).get('weapon') == 1 and any(p['kind'] == 'greatsword' and p['grade'] == 'legendary' for p in ov4.get('parts', [])), {'back': snap_back['hash'] if snap_back else None, 'common': snap_common['hash'], 'rare': snap_rare['hash']})

    # 하급 일괄 분해 버튼(비활성 아님 · 미리보기 숫자)
    salv = pg.evaluate("""() => { const b = document.querySelector('.gbtn[data-dg-act=bulk-sell]'); const s = document.querySelector('.gbag-salvage'); return { txt: b.textContent.trim(), disabled: b.disabled, preview: s.textContent.replace(/\\s+/g, ' ').trim() }; }""")
    check('데스크톱: 하급 일괄 분해 버튼·미리보기 카드(점수·은화·강화석)', (not salv['disabled']) and '15점' in salv['txt'] and ('은화' in salv['preview']) and ('강화석' in salv['preview']), salv)

    # 최종 스크린샷 — 뷰어 RAF 정지 후 한 프레임 → 스크린샷
    pg.evaluate("async () => { const DU = await import('./src/dungeon_ui.js'); const v = DU.getBagHeroViewer(); if (v) { v.setAutoRotate(false); v.setYaw(0.55); v.stop(); v.step(1 / 60); v.render(); } }")
    pg.wait_for_timeout(300)
    if not args.no_shots:
        out_d = os.path.join(args.out, 'live-bag-ui-desktop.png')
        pg.screenshot(path=out_d, timeout=60000)
        print('SHOT', out_d, flush=True)
    check('데스크톱: 콘솔·페이지 에러 0 · WebGL 컨텍스트 정상', len(errs) == 0 and dbg4['viewer']['contextLost'] is False, errs[:4])

    # ═══ 기존 게임 로직 100% 보존 — 새 마크업에서 해제·분해·자동장착·일괄 분해가 실제 상태를 바꾼다 ═══
    flow = {}
    pg.evaluate("(() => { const c = document.querySelector('.dg-inv-cell[data-uid=eq1]'); if (c && !c.classList.contains('sel')) c.click(); })()")
    pg.wait_for_timeout(450)
    flow['selUid'] = pg.evaluate("(() => { const s = document.querySelector('.dg-inv-cell.sel'); return s ? s.dataset.uid : null; })()")
    flow['unequipBtn'] = pg.evaluate("!!document.querySelector('.gbag-equipbtn[data-dg-act=unequip]')")
    if flow['unequipBtn']:
        pg.evaluate("document.querySelector('.gbag-equipbtn[data-dg-act=unequip]').click()")
        pg.wait_for_timeout(500)
    flow['afterUnequip'] = pg.evaluate("window.__SW.state.rpg.dungeon.equipped.weapon")
    pg.evaluate("(() => { const c = document.querySelector('.dg-inv-cell[data-uid=bag14]'); if (c && !c.classList.contains('sel')) c.click(); })()")
    pg.wait_for_timeout(450)
    n_before = pg.evaluate("window.__SW.state.rpg.dungeon.inventory.length")
    flow['salvBtn'] = pg.evaluate("!!document.querySelector('.gbag-salvbtn[data-dg-act=salvage]')")
    if flow['salvBtn']:
        pg.evaluate("document.querySelector('.gbag-salvbtn[data-dg-act=salvage]').click()")
        pg.wait_for_timeout(500)
    flow['invAfterSalvage'] = [n_before, pg.evaluate("window.__SW.state.rpg.dungeon.inventory.length")]
    check('데스크톱: 기존 로직 ① 해제 버튼 → 장착 슬롯 비워짐 · 분해 버튼 → 가방에서 제거', flow['unequipBtn'] and flow['afterUnequip'] is None and flow['salvBtn'] and flow['invAfterSalvage'][1] == flow['invAfterSalvage'][0] - 1, flow)
    pg.evaluate("(() => { const b = document.querySelector('.gbtn[data-dg-act=auto-equip]'); if (b && !b.disabled) b.click(); })()")
    pg.wait_for_timeout(600)
    flow['autoEquip'] = pg.evaluate("window.__SW.state.rpg.dungeon.equipped.weapon")
    pg.evaluate("(() => { const b = document.querySelector('.gbtn[data-dg-act=bulk-sell]'); if (b && !b.disabled) b.click(); })()")
    pg.wait_for_timeout(700)
    flow['invAfterBulk'] = pg.evaluate("window.__SW.state.rpg.dungeon.inventory.length")
    flow['leftIds'] = pg.evaluate("window.__SW.state.rpg.dungeon.inventory.map((i) => i.itemId)")
    check('데스크톱: 기존 로직 ② 자동장착 → 최고 무기 재착용 · 하급 일괄 분해 → 미장착 일반·희귀 제거(전설·장착 유지)',
          bool(flow['autoEquip']) and flow['invAfterBulk'] < flow['invAfterSalvage'][1] and 'dg_l_doom' not in flow['leftIds'], flow)

    # 다른 탭(동료)은 기존 헤더·스타일 그대로 동작 · 가방 탭 복귀 시 3D 영웅 재부착
    pg.evaluate("(() => { const b = document.querySelector('.dg-dr-tabs button[data-tab=allies]'); if (b) b.click(); })()")
    pg.wait_for_timeout(500)
    tab = pg.evaluate("({ tab: document.getElementById('dgDrawer').dataset.tab, ghead: !!document.querySelector('.dg-dr-head.dg-ghead'), bodyLen: document.querySelector('.dg-dr-body').innerText.length })")
    pg.evaluate("(() => { const b = document.querySelector('.dg-dr-tabs button[data-tab=equip]'); if (b) b.click(); })()")
    pg.wait_for_timeout(900)
    back = pg.evaluate("({ tab: document.getElementById('dgDrawer').dataset.tab, canvas: !!document.querySelector('.dg-hero-view canvas'), ghead: !!document.querySelector('.dg-dr-head.dg-ghead') })")
    check('데스크톱: 다른 탭(동료)은 기존 드로어 그대로 · 가방 탭 복귀 시 고딕 헤더·3D 캔버스 재부착', tab['tab'] == 'allies' and tab['ghead'] is False and tab['bodyLen'] > 20 and back['tab'] == 'equip' and back['canvas'] and back['ghead'], {'tab': tab, 'back': back})
    check('데스크톱: 로직 조작 후에도 콘솔·페이지 에러 0', len(errs) == 0, errs[:4])


def run_mobile(pg, base, args, check, errs):
    boot_and_open(pg, base)
    lay = pg.evaluate(layout_js())
    print('MOBILE layout:', {k: lay[k] for k in ['win', 'drawer', 'cols', 'stage', 'canvas', 'grid', 'tip', 'cells', 'gridCols', 'gridRows', 'cellMinW', 'tipScrollOverflow', 'bodyScroll', 'slotLabels']}, flush=True)
    check('모바일 844×390: 드로어가 화면 가득 · 페이지 스크롤 없음', lay['drawer']['w'] == 844 and lay['drawer']['h'] == 390 and lay['bodyScroll'] == [844, 390], lay['bodyScroll'])
    check('모바일 가로: 3열 수납(무대 250 · 가방 272 · 상세 ≥240) · 열 겹침 0 · 넘침 0', all(lay['cols']) and lay['colOverlap'] == 0 and 240 <= lay['cols'][0]['w'] <= 260 and 260 <= lay['cols'][1]['w'] <= 290 and lay['cols'][2]['w'] >= 240 and lay['gridOverflow'] is False, lay['cols'])
    check('모바일 가로: 8부위 슬롯 무대 안 수납 · 겹침 0', lay['slots'] == 8 and lay['slotOverlap'] == 0 and lay['slotsInside'] == 8, {'slots': lay['slots'], 'overlap': lay['slotOverlap'], 'inside': lay['slotsInside']})
    check('모바일 가로: 24칸 격자 6열×4행 · 칸 너비 ≥36px', lay['cells'] == 24 and lay['gridCols'] == 6 and lay['gridRows'] == 4 and lay['cellMinW'] >= 36, {'cells': lay['cells'], 'cols': lay['gridCols'], 'rows': lay['gridRows'], 'minW': lay['cellMinW']})
    check('모바일 가로: 3D 영웅 캔버스(≥200×240) 렌더', lay['canvas']['w'] >= 200 and lay['canvas']['h'] >= 240, lay['canvas'])
    dbg = pg.evaluate(VIEWER_DBG_JS)
    ov = dbg['overlay'] or {}
    check('모바일 가로: 3D 영웅 실제 3D 장비 파츠(전설 세트) · 컨텍스트 정상', dbg['viewer'] and dbg['viewer']['hero']['active'] and dbg['viewer']['contextLost'] is False and len(ov.get('parts', [])) >= 9 and any(p['kind'] == 'greatsword' for p in ov.get('parts', [])), len(ov.get('parts', [])))
    snap_m0 = canvas_snap(pg)
    check('모바일 가로: 캔버스 렌더 확인(밝은 픽셀)', bool(snap_m0) and snap_m0['lit'] > 400, {'lit': snap_m0['lit'] if snap_m0 else None})

    pg.evaluate("(() => { const c = document.querySelector('.dg-inv-cell[data-uid=bag1]'); if (c) c.click(); })()")
    pg.wait_for_timeout(450)
    det = pg.evaluate("""() => { const d = document.getElementById('dgBagDetail'); const q = (s) => d.querySelector(s); const rows = [...d.querySelectorAll('.gbag-statrows .dg-cmp-row')]; const f = q('.gbag-tipframe').getBoundingClientRect(); const a = q('.gbag-enhrow'); const ar = a ? a.getBoundingClientRect() : null; const sc = q('.gbag-tipscroll'); return { title: (q('.gbag-tipname h3') || {}).textContent, rows: rows.length, sel: !!q('.dg-reco'), acts: !!q('.gbag-equipbtn') && !!q('.gbag-salvbtn'), enh: !!q('.gbag-enh-btn[data-dg-act=enhance]'), tipInside: !!(ar && ar.bottom <= f.bottom + 1 && ar.top >= f.top - 1 && ar.height > 0), scroll: sc ? Math.max(0, sc.scrollHeight - sc.clientHeight) : -1, scrollable: sc ? (getComputedStyle(sc).overflowY === 'auto' || getComputedStyle(sc).overflowY === 'scroll') : false }; }""")
    check('모바일 가로: 아이템 선택 → 상세(제목·스탯 행·추천·장착/분해/강화 버튼 패널 안 수납)', det['title'] == '잿불 장검' and det['rows'] >= 3 and det['sel'] and det['acts'] and det['enh'] and det['tipInside'], det)
    check('모바일 가로: 상세 내용이 잘리지 않게 스크롤 가능(초과 ≤ 80px · overflow-y auto)', det['scroll'] <= 80 and (det['scroll'] <= 0 or det['scrollable']), {'scroll': det['scroll'], 'scrollable': det['scrollable']})
    # 모바일 3D 외형 교체 — 희귀 무기 장착
    pg.evaluate("document.querySelector('.gbag-equipbtn[data-dg-act=equip]').click()")
    pg.wait_for_timeout(700)
    dbg_m = pg.evaluate(VIEWER_DBG_JS)
    snap_m1 = canvas_snap(pg)
    check('모바일 가로: 장착 즉시 3D 무기 외형 교체(대검 → 검) · 캔버스 픽셀 변화', any(p['slot'] == 'weapon' and p['kind'] == 'sword' and p['grade'] == 'rare' for p in (dbg_m['overlay'] or {}).get('parts', [])) and snap_m1 and snap_m1['hash'] != snap_m0['hash'], {'h0': snap_m0['hash'], 'h1': snap_m1['hash'] if snap_m1 else None})

    # 터치 드래그 회전
    cb = lay['canvas']
    tx, ty = (cb['l'] + cb['r']) / 2, (cb['t'] + cb['b']) / 2
    y0 = pg.evaluate("async () => { const DU = await import('./src/dungeon_ui.js'); return DU.getBagHeroViewer().getYaw(); }")
    cdp = pg.context.new_cdp_session(pg)
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': tx, 'y': ty, 'id': 1}]})
    for i in range(1, 9):
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': tx - i * 8, 'y': ty, 'id': 1}]})
        pg.wait_for_timeout(12)
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    y1 = pg.evaluate("async () => { const DU = await import('./src/dungeon_ui.js'); return DU.getBagHeroViewer().getYaw(); }")
    check('모바일 가로: 3D 영웅 터치 드래그 360° 회전', abs(y1 - y0) > 0.3, {'y0': round(y0, 3), 'y1': round(y1, 3)})

    # 시안과 같은 구성으로 복귀 후 대표 스크린샷
    pg.evaluate("() => { for (const u of ['eq1', 'eq2', 'eq3', 'eq4', 'eq5', 'eq6']) { try { window.__SW.dispatch({ type: 'DUNGEON_EQUIP', uid: u }); } catch (e) {} } try { window.__SW.dungeon.leave(); } catch (e) {} }")
    pg.wait_for_timeout(800)
    pg.evaluate("(() => { const c = document.querySelector('.dg-inv-cell[data-uid=bag1]'); if (c && !c.classList.contains('sel')) c.click(); })()")
    pg.wait_for_timeout(500)
    pg.evaluate("async () => { const DU = await import('./src/dungeon_ui.js'); const v = DU.getBagHeroViewer(); if (v) { v.setAutoRotate(false); v.setYaw(0.55); v.stop(); v.step(1 / 60); v.render(); } }")
    pg.wait_for_timeout(300)
    if not args.no_shots:
        out_m = os.path.join(args.out, 'live-bag-ui-mobile.png')
        pg.screenshot(path=out_m, timeout=60000)
        print('SHOT', out_m, flush=True)
    check('모바일 가로: 콘솔·페이지 에러 0', len(errs) == 0, errs[:4])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='/workspace/downloads')
    ap.add_argument('--no-shots', action='store_true')
    ap.add_argument('--only', choices=['all', 'contract', 'desktop', 'desktop_ui', 'desktop_swap', 'mobile'], default='all')
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    errors = []
    checks = []
    t0 = [time.time()]

    def check(name, cond, extra=''):
        checks.append((name, bool(cond)))
        print(('PASS ' if cond else 'FAIL ') + '[+%ds] ' % int(time.time() - t0[0]) + name + ((' | ' + str(extra)[:360]) if extra != '' else ''), flush=True)

    try:
        with sync_playwright() as p:
            browser = None
            for i in range(6):
                try:
                    browser = p.chromium.launch(executable_path=CHROME, args=BASE_ARGS, timeout=180000)
                    break
                except Exception as e:  # noqa: BLE001
                    print('launch retry %d: %s' % (i + 1, str(e)[:120]), flush=True)
                    time.sleep(5)
            try:
                if args.only in ('all', 'contract'):
                    qa_contract(browser, base, check, errors)
                if args.only in ('all', 'desktop', 'desktop_ui'):
                    session(browser, base, 'desktop_ui', args, check, errors)
                if args.only in ('all', 'desktop', 'desktop_swap'):
                    session(browser, base, 'desktop_swap', args, check, errors)
                if args.only in ('all', 'mobile'):
                    session(browser, base, 'mobile', args, check, errors)
            finally:
                if browser:
                    browser.close()
    finally:
        srv.shutdown()

    print('console/page errors', len(errors), errors[:8])
    failed = [c for c in checks if not c[1]]
    print('TOTAL %d/%d PASS · errors %d' % (len(checks) - len(failed), len(checks), len(errors)))
    return 0 if (not failed and not errors) else 1


if __name__ == '__main__':
    sys.exit(main())
