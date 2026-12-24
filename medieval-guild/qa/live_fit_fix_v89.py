#!/usr/bin/env python3
"""《다크 솔트》 ?v=89 3D 피팅 보정 — 헤드리스 WebGL2 실부팅 QA 스모크.

  python3 medieval-guild/qa/live_fit_fix_v89.py [--out-dir /workspace/downloads] [--only all|bag|boss]

검증:
  A) 가방 3D 영웅(전 장비 해제 = 기본 복장 + 자동 방패):
       · 기본 복장 레이어 — chest v83_armor_traveler_cloth · belt v89_novice_harness · shoulderL/R traveler_cloth ·
         gauntlet(L/R) gloves_leather · greave(L/R) boots_leather (debug.parts 엔 장착 장비만: offhandL 1)
       · 자동 방패(v83_shield_round_wooden) 부착 본 = DEF-forearmL (손목 비틀림 탈피)
       · body 재질 톤 보정 — metalness ≤ 0.05 · roughness ≥ 0.9 · map 존재
       · 캡처 bag-fit-fix-live-*.png · 콘솔/페이지 에러 0
  B) 보스방(3층 아즈고라스) 프레이밍:
       · 보스 생존 중 카메라 pitchDeg ≈ 25 · dist ≈ 27 · look 고도 3.8
       · 보스 머리(월드 y 7.4) NDC y ≤ 0.82 (상단 HUD·명패 아래) · 플레이어 머리/발 화면 안
       · 캡처 boss-fit-fix-live.png · 콘솔/페이지 에러 0
"""
import argparse
import functools
import http.server
import json
import os
import socketserver
import threading
import time
import traceback

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
        '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--disable-gpu-watchdog']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


def start_server():
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=REPO))
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


SKIP_JS = """() => { const cut=document.getElementById('dgCutscene'); if(cut&&!cut.hidden){const s=document.getElementById('dgCutSkip'); if(s){s.click();return 'cut';} return 'cut-wait';}
  const a1=document.getElementById('a1v48Modal'); if(a1&&!a1.hidden&&getComputedStyle(a1).display!=='none'){ const b=a1.querySelector('[data-a1="ending-close"]')||a1.querySelector('[data-a1="ending-next"]')||a1.querySelector('[data-a1="modal-close"]'); if(b){b.click();return 'a1-close';} const any=a1.querySelector('button.a1v48-btn'); if(any){any.click();return 'a1-any';} return 'a1-stuck'; }
  const m=document.getElementById('dgModal'); if(m&&!m.hidden&&getComputedStyle(m).display!=='none'){ const nx=m.querySelector('[data-dg-act=beat-next]'); if(nx){nx.click();return 'beat';} const ch=m.querySelector('[data-dg-act=beat-choice]'); if(ch){ch.click();return 'choice';} const b=Array.from(m.querySelectorAll('button')).find(x=>x.offsetParent!==null); if(b){b.click();return 'btn';} return 'stuck'; }
  return 'none'; }"""


def skip_overlays(pg, n=20):
    for _ in range(n):
        r = pg.evaluate(SKIP_JS)
        if r == 'none':
            break
        pg.wait_for_timeout(250)


def boot(pg, url):
    pg.goto(url, wait_until='domcontentloaded', timeout=60000)
    pg.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=150000)
    pg.wait_for_timeout(800)
    pg.evaluate("() => { const b=document.getElementById('trailerSkip'); if(b) b.click(); }")
    pg.wait_for_timeout(300)
    pg.evaluate("() => { const c=document.querySelector('.cs-class[data-class=warrior]'); if(c) c.click(); const g=document.querySelector('.cs-gbtn[data-gender=M]'); if(g) g.click(); }")
    pg.wait_for_timeout(200)
    pg.evaluate("() => { const b=document.getElementById('csStart'); if(b) b.click(); }")
    pg.wait_for_timeout(2200)
    for _ in range(4):
        skip_overlays(pg)
        pg.wait_for_timeout(600)


BAG_OFF_JS = """() => { for (const sl of ['weapon','helmet','armor','gloves','ring','boots']) { try { window.__SW.dispatch({ type:'DUNGEON_UNEQUIP', slot: sl }); } catch (e) {} } return true; }"""
BAG_PROBE_JS = """async () => {
  const DU = await import('./src/dungeon_ui.js');
  const o = DU.getBagHeroGearOverlay(); const h = o && o.getHero(); const v = DU.getBagHeroViewer();
  if (!h) return { error: 'no hero' };
  const d = o.debug(); const slots = h.slots;
  let shield = null; h.root.traverse((n) => { if (n.userData && n.userData.slot === 'offhandL' && n.userData.blockId) shield = n; });
  const body = h.skinned && h.skinned.material ? h.skinned.material : null;
  // 기본 복장 블록 존재(hero blocks 기준)
  const base = { chest: slots.chest, shoulderL: slots.shoulderL, shoulderR: slots.shoulderR, belt: slots.belt, gauntletL: slots.gauntletL, gauntletR: slots.gauntletR, greaveL: slots.greaveL, greaveR: slots.greaveR };
  const out = {
    status: d.status, parts: d.parts.map((p) => p.slot + ':' + p.part), partSlots: Object.keys(d.slots),
    slots: { helm: slots.helm, weaponR: slots.weaponR, chest: slots.chest, belt: slots.belt, gauntletL: slots.gauntletL, greaveL: slots.greaveL, offhandL: slots.offhandL },
    base,
    shield: shield ? { blockId: shield.userData.blockId, parent: shield.parent && shield.parent.name, group: shield.name } : null,
    body: body ? { metalness: body.metalness, roughness: body.roughness, hasMap: !!body.map, color: body.color ? body.color.getHexString() : null } : null,
    attachErrors: d.attachErrors,
    viewer: v ? { yaw: v.getYaw && v.getYaw(), contextLost: v.debug().contextLost } : null,
  };
  return out;
}"""


def run_bag(p, url, out_dir, results, errs):
    bp = p.chromium.launch(executable_path=CHROME, args=ARGS)
    try:
        pg = bp.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1.0, user_agent=DESKTOP_UA).new_page()
        pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)[:240]))
        pg.on('console', lambda m: errs.append('CONSOLE ' + m.text[:240]) if m.type == 'error' else None)
        boot(pg, url + '?v=89dev')
        # 가방 열기 — v83 실가방 QA와 같은 경량 경로: 엔진 enter 정지 + 가방 시드(수습 투구 1점, 장착 없음)
        pg.evaluate("""() => { const eng = window.__SW.dungeon; try { if (eng && eng.leave) eng.leave(); if (eng) eng.enter = () => {}; } catch (e) {}
          const dg = window.__SW.state.rpg.dungeon; dg.inventory.length = 0;
          dg.inventory.push({ uid: 'N1', itemId: 'dg_c_helm', lv: 0 });
          dg.equipped.weapon = null; dg.equipped.helmet = null; dg.equipped.armor = null; dg.equipped.gloves = null; dg.equipped.ring = null; dg.equipped.boots = null;
          window.__SW.store.set(JSON.parse(JSON.stringify(window.__SW.state)));
          return dg.inventory.length; }""")
        pg.wait_for_timeout(500)
        pg.evaluate("() => { const rk=document.querySelector('[data-dg-rotate-keep]'); if (rk && rk.offsetParent!==null) rk.click(); }")
        pg.wait_for_timeout(150)
        pg.evaluate("() => { const b=document.querySelector('[data-dg=inventory]'); if (b) b.click(); }")
        pg.wait_for_function("!!document.querySelector('.dg-hero-view canvas')", timeout=40000)
        t0 = time.time()
        st = None
        while time.time() - t0 < 150:
            st = pg.evaluate("""async () => { const DU = await import('./src/dungeon_ui.js'); const o = DU.getBagHeroGearOverlay(); if (!o) return null; const d = o.debug(); return { status: d.status, error: d.error }; }""")
            if st and st.get('status') == 'ready':
                break
            if st and st.get('status') == 'error':
                break
            pg.wait_for_timeout(400)
        results['bag_ready'] = st
        # (시드가 전 장비 해제 상태) → 기본 복장 + 자동 방패
        pg.wait_for_timeout(600)
        pg.evaluate("""async () => { const DU = await import('./src/dungeon_ui.js'); const v = DU.getBagHeroViewer(); if (v) { v.setAutoRotate(false); v.setYaw(0.52); v.render(); } }""")
        pg.wait_for_timeout(400)
        results['bag_none'] = pg.evaluate(BAG_PROBE_JS)
        pg.screenshot(path=os.path.join(out_dir, 'bag-fit-fix-live-none.png'), timeout=60000)
        # 수습 투구 장착(실플레이 QA 상태 재현)
        pg.evaluate("() => { try { window.__SW.dispatch({ type:'DUNGEON_EQUIP', uid: 'N1' }); } catch(e) {} try { window.__SW.dungeon.leave(); } catch(e) {} return true; }")
        pg.wait_for_timeout(600)
        pg.evaluate("""async () => { const DU = await import('./src/dungeon_ui.js'); const v = DU.getBagHeroViewer(); if (v) { v.setAutoRotate(false); v.setYaw(0.52); v.render(); } }""")
        pg.wait_for_timeout(300)
        results['bag_helm'] = pg.evaluate(BAG_PROBE_JS)
        pg.screenshot(path=os.path.join(out_dir, 'bag-fit-fix-live-helm.png'), timeout=60000)
    finally:
        bp.close()


BOSS_PROBE_JS = """() => {
  const d = window.__SW.dungeon; const dbg = d.debug(); const pp = d.playerPos(); const v = d.getCameraView();
  const c = dbg.camera; const D = Math.PI / 180; const yaw = v.yawDeg * D, pt = v.pitchDeg * D;
  const f = [-Math.cos(pt) * Math.sin(yaw), -Math.sin(pt), -Math.cos(pt) * Math.cos(yaw)];
  const rl = Math.hypot(f[2], f[0]); const r = [-f[2] / rl, 0, f[0] / rl];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const tv = Math.tan(c.fov * D / 2);
  const ND = (x, y, z) => { const dx = x - c.x, dy = y - c.y, dz = z - c.z; const dd = dx * f[0] + dy * f[1] + dz * f[2]; const uu = dx * u[0] + dy * u[1] + dz * u[2]; const rr = dx * r[0] + dy * r[1] + dz * r[2]; return { x: +(rr / dd / tv / c.aspect).toFixed(2), y: +(uu / dd / tv).toFixed(2) }; };
  const b = dbg.boss || { x: 0, z: -7.5 };
  return { floor: dbg.floor, floorId: dbg.floorId, camera: c, view: v, boss: b, playerPos: pp,
    proj: { bossTop: ND(b.x * 1.5, 7.4, b.z * 1.5), bossFeet: ND(b.x * 1.5, 0, b.z * 1.5), pHead: ND(pp.x * 1.5, 2.82, pp.z * 1.5), pFeet: ND(pp.x * 1.5, 0, pp.z * 1.5) },
    frames: dbg.frames };
}"""


def run_boss(p, url, out_dir, results, errs):
    bp = p.chromium.launch(executable_path=CHROME, args=ARGS)
    try:
        pg = bp.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1.0, user_agent=DESKTOP_UA).new_page()
        pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)[:240]))
        pg.on('console', lambda m: errs.append('CONSOLE ' + m.text[:240]) if m.type == 'error' else None)
        boot(pg, url + '?v=89dev')
        pg.wait_for_function("() => { const s=window.__SW.state; const r=s.rpg&&s.rpg.dungeon&&s.rpg.dungeon.activeRun; return s.phase==='DUNGEON' && r && r.floor===0; }", timeout=90000)
        pg.evaluate("() => { try { window.__SW.dispatch({ type:'DUNGEON_WARP', floor:3 }); } catch(e) {} }")
        pg.wait_for_function("() => { const s=window.__SW.state; const r=s.rpg&&s.rpg.dungeon&&s.rpg.dungeon.activeRun; return r && r.floor===3; }", timeout=60000)
        pg.wait_for_function("() => { try { const d=window.__SW.dungeon.debug(); return d && d.floor===3 && d.frames > 12; } catch(e) { return false; } }", timeout=150000)
        for _ in range(4):
            skip_overlays(pg)
            pg.wait_for_timeout(300)
        # 카메라 안착 — 헤드리스 저프레임에서도 확실히 수렴하도록 2.5초 시뮬레이션 후 오버레이 다시 정리
        try:
            pg.evaluate("() => { window.__SW.dungeon.simulate(2.5); return true; }")
        except Exception:
            pass
        for _ in range(4):
            skip_overlays(pg)
            pg.wait_for_timeout(300)
        pg.wait_for_function("() => { try { const d=window.__SW.dungeon.debug(); return d.frames > 18; } catch(e) { return false; } }", timeout=90000)
        pg.wait_for_timeout(400)
        results['boss'] = pg.evaluate(BOSS_PROBE_JS)
        pg.screenshot(path=os.path.join(out_dir, 'boss-fit-fix-live.png'), timeout=60000)
    finally:
        bp.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out-dir', default='/workspace/downloads')
    ap.add_argument('--only', choices=['all', 'bag', 'boss'], default='all')
    ap.add_argument('--report', default=os.path.join(HERE, 'live_fit_fix_v89_report.json'))
    a = ap.parse_args()
    srv, port = start_server()
    url = 'http://127.0.0.1:%d/medieval-guild/' % port
    results = {}
    errs_bag, errs_boss = [], []
    checks = []

    def check(name, cond, extra=None):
        checks.append({'name': name, 'ok': bool(cond), 'extra': extra})

    with sync_playwright() as p:
        if a.only in ('all', 'bag'):
            try:
                run_bag(p, url, a.out_dir, results, errs_bag)
            except Exception as e:
                results['bag_error'] = str(e)[:400]
                results['bag_trace'] = traceback.format_exc()[-1800:]
        if a.only in ('all', 'boss'):
            try:
                run_boss(p, url, a.out_dir, results, errs_boss)
            except Exception as e:
                results['boss_error'] = str(e)[:400]
                results['boss_trace'] = traceback.format_exc()[-1800:]
    srv.shutdown()

    bn = results.get('bag_none') or {}
    if a.only in ('all', 'bag'):
        check('가방 세션 완료(실부팅·가방 3D 오버레이 ready)', bool(bn) and not results.get('bag_error'), {'error': results.get('bag_error')})
    if bn:
        check('가방: 오버레이 ready · 에러 0', bn.get('status') == 'ready' and not bn.get('attachErrors'), {'status': bn.get('status'), 'attachErrors': bn.get('attachErrors')})
        slots = bn.get('slots') or {}
        check('가방 기본 복장: chest traveler_cloth · belt v89_novice_harness · gauntlet/greave leather · shoulder cloth',
              (bn.get('base') or {}).get('chest') == 'v83_armor_traveler_cloth' and (bn.get('base') or {}).get('belt') == 'v89_novice_harness'
              and (bn.get('base') or {}).get('shoulderL') == 'v83_shoulderL_traveler_cloth' and (bn.get('base') or {}).get('shoulderR') == 'v83_shoulderR_traveler_cloth'
              and (bn.get('base') or {}).get('gauntletL') == 'v83_glovesL_gloves_leather' and (bn.get('base') or {}).get('gauntletR') == 'v83_glovesR_gloves_leather'
              and (bn.get('base') or {}).get('greaveL') == 'v83_bootsL_boots_leather' and (bn.get('base') or {}).get('greaveR') == 'v83_bootsR_boots_leather', bn.get('base'))
        check('가방 기본 복장: debug.parts 는 장착 장비만(offhandL 1) · 투구/무기 null',
              bn.get('partSlots') == ['offhandL'] and slots.get('helm') is None and slots.get('weaponR') is None, {'parts': bn.get('parts'), 'slots': slots})
        sh = bn.get('shield') or {}
        check('방패 부착 본 DEF-forearmL · v83_shield_round_wooden', sh.get('parent') == 'DEF-forearmL' and sh.get('blockId') == 'v83_shield_round_wooden', sh)
        bd = bn.get('body') or {}
        check('body 재질 톤 보정: metalness ≤ 0.05 · roughness ≥ 0.9 · map',
              bd.get('metalness', 9) <= 0.05 and bd.get('roughness', 0) >= 0.9 and bd.get('hasMap') is True, bd)
    bh = results.get('bag_helm') or {}
    if bh:
        check('투구 장착(수습 투구): helm 장착 · 기본 복장(투구 아래) 유지 · 방패 DEF-forearmL',
              (bh.get('slots') or {}).get('helm') is not None and (bh.get('base') or {}).get('chest') == 'v83_armor_traveler_cloth'
              and ((bh.get('shield') or {}).get('parent') == 'DEF-forearmL'), {'slots': bh.get('slots'), 'shield': bh.get('shield')})
    check('가방 세션 콘솔/페이지 에러 0', len(errs_bag) == 0, errs_bag[:4])

    bs = results.get('boss') or {}
    if a.only in ('all', 'boss'):
        check('보스 세션 완료(실부팅·3층 보스방 도달)', bool(bs) and not results.get('boss_error'), {'error': results.get('boss_error')})
    if bs:
        pj = bs.get('proj') or {}
        check('보스방 3층 · 보스 생존', bs.get('floor') == 3 and (bs.get('boss') or {}).get('alive') is True, {'floor': bs.get('floor'), 'boss': bs.get('boss')})
        check('보스 프레이밍: pitchDeg 23~27 · dist 24~29 (기존 30°/22.5)',
              23 <= (bs.get('view') or {}).get('pitchDeg', 0) <= 27 and 24 <= (bs.get('view') or {}).get('dist', 0) <= 29, bs.get('view'))
        check('보스 머리 상단 NDC y ≤ 0.82 (상단 HUD·명패 아래) · 플레이어 머리/발 화면 안',
              (pj.get('bossTop') or {}).get('y', 9) <= 0.82 and -0.95 <= (pj.get('pHead') or {}).get('y', 9) <= 0.5 and (pj.get('pFeet') or {}).get('y', -9) >= -0.99, pj)
    check('보스 세션 콘솔/페이지 에러 0', len(errs_boss) == 0, errs_boss[:4])

    ok_n = sum(1 for c in checks if c['ok'])
    out = {'ok': ok_n == len(checks) and len(checks) > 0, 'pass': ok_n, 'total': len(checks), 'checks': checks, 'results': results, 'errors': {'bag': errs_bag[:6], 'boss': errs_boss[:6]}}
    try:
        json.dump(out, open(a.report, 'w'), ensure_ascii=False, indent=1)
    except Exception:
        pass
    for c in checks:
        print(('PASS ' if c['ok'] else 'FAIL ') + c['name'] + ('' if c['ok'] else ' :: ' + json.dumps(c.get('extra'), ensure_ascii=False)[:500]))
    if results.get('bag_error'):
        print('BAG_ERROR', results['bag_error'], '\n', results.get('bag_trace', ''))
    if results.get('boss_error'):
        print('BOSS_ERROR', results['boss_error'], '\n', results.get('boss_trace', ''))
    print('FINAL %s — %d/%d' % ('PASS' if out['ok'] else 'FAIL', ok_n, len(checks)))
    raise SystemExit(0 if out['ok'] else 1)


if __name__ == '__main__':
    main()
