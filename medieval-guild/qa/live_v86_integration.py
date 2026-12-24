#!/usr/bin/env python3
"""《다크 솔트》 ?v=86 통합(갑옷·두건 v85 + 몬스터·동료 v86) 본편 헤드리스 WebGL2 실부팅 스모크.

  python3 medieval-guild/qa/live_v86_integration.py [--url URL] [--out-dir /workspace/downloads] [--only both|desktop|mobile]

· --url 미지정 시 저장소 루트를 로컬 HTTP 로 서빙해 /medieval-guild/?v=86 를 연다.
· 세션 2개: 데스크톱 1440×900 / 모바일 가로 844×390 @2x (iPhone UA · touch)
· 헤드리스 SwiftShader 는 WebGL 컨텍스트가 2개(가방 3D 뷰어 + 던전) 또는 비마을 장시간 렌더에서 수초 내 소실되는
  편차가 있어, 브라우저를 나눠 ① 마을 부팅 + 가방 장비(갑옷·두건 v85)  ② 던전 1층·보스 3층(몬스터·동료 v86) 를
  각각 별도 페이지로 검증한다(이전 v85 실배선 스모크와 같은 방식 · 비마을 페이지는 1024×640).
· 검증
  1) index.html 스크립트 ?v=86 · WebGL2 부트 성공 · 콘솔/페이지/HTTP 에러 0
  2) v49 브리지 features 전부 ok 유지 · lastErr null
  3) ?v=85 갑옷·두건 — 가방 장비 드로어 3D 영웅에서 v83 갑옷(흉갑·견갑)·두건 블록 부착 확인
     · PC/모바일 LOD 분기: 데스크톱 흉갑·두건 삼각형이 모바일보다 많음(실측치 기록)
  4) ?v=86 몬스터·동료 detailV86 — 던전 1층(해골 + 동료 카엘라·발렌 편성)·보스 3층(아즈고라스) 실부팅에서
     debug().v86 attached > 0 · lod == desktop/mobile · budgetOk · flashMats(trim/shade 피격 발광 합류) true
  5) 캡처: <out>/v86-live-desktop.png · <out>/v86-live-mobile.png (+ 가방/1층 추가 캡처)
"""
import argparse
import functools
import http.server
import json
import os
import socketserver
import threading
import time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
        '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--disable-gpu-watchdog']
IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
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


def skip_overlays(pg, n=30):
    quiet = 0
    for _ in range(n):
        r = pg.evaluate("""() => {
          const cut=document.getElementById('dgCutscene');
          if(cut && !cut.hidden){ const s=document.getElementById('dgCutSkip'); if(s){ s.click(); return 'cut'; } return 'cut-wait'; }
          const m=document.getElementById('dgModal');
          if(m && !m.hidden && getComputedStyle(m).display !== 'none'){
            const nx=m.querySelector('[data-dg-act=beat-next]'); if(nx){ nx.click(); return 'beat'; }
            const ch=m.querySelector('[data-dg-act=beat-choice]'); if(ch){ ch.click(); return 'choice'; }
            const btn=Array.from(m.querySelectorAll('button')).find(b=>/계속|닫기|확인|Continue/.test(b.textContent||'')); if(btn){ btn.click(); return 'btn'; }
            return 'modal-stuck';
          }
          return 'none';
        }""")
        if r == 'none':
            quiet += 1
            if quiet >= 4:
                break
        else:
            quiet = 0
        pg.wait_for_timeout(300)


def close_modals_short(pg):
    for _ in range(6):
        r = pg.evaluate("""() => {
          const cut = document.getElementById('dgCutscene');
          if (cut && !cut.hidden) { const s = document.getElementById('dgCutSkip'); if (s) s.click(); return 'cut'; }
          const m = document.getElementById('dgModal');
          if (m && !m.hidden && getComputedStyle(m).display !== 'none') {
            const nx = m.querySelector('[data-dg-act=beat-next]'); if (nx) { nx.click(); return 'beat'; }
            const ch = m.querySelector('[data-dg-act=beat-choice]'); if (ch) { ch.click(); return 'choice'; }
            const btn = Array.from(m.querySelectorAll('button')).find((b) => /계속|닫기|확인|Continue/.test(b.textContent || ''));
            if (btn) { btn.click(); return 'btn'; }
            return 'none';
          }
          return 'none';
        }""")
        if r == 'none':
            break
        pg.wait_for_timeout(80)


def wait_frames(pg, n=1, timeout_ms=25000):
    try:
        pg.evaluate("""([n, ms]) => new Promise((res) => {
          let done = false;
          const finish = (v) => { if (!done) { done = true; res(v); } };
          setTimeout(() => finish('timeout'), ms);
          let k = 0;
          const tick = () => { k += 1; if (k >= n) finish('raf:' + k); else requestAnimationFrame(tick); };
          requestAnimationFrame(tick);
        })""", [n, timeout_ms])
    except Exception as fe:
        print('WAIT-FRAMES', str(fe)[:200], flush=True)


def boot(pg, url):
    pg.goto(url, wait_until='domcontentloaded', timeout=60000)
    pg.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=90000)
    pg.wait_for_timeout(900)
    pg.evaluate("document.getElementById('trailerSkip').click()")
    pg.wait_for_timeout(350)
    pg.evaluate("(() => { const c=document.querySelector('.cs-class[data-class=warrior]'); if(c) c.click(); const g=document.querySelector('.cs-gbtn[data-gender=M]'); if(g) g.click(); })()")
    pg.wait_for_timeout(200)
    pg.evaluate("document.getElementById('csStart').click()")
    pg.wait_for_timeout(2200)
    for _ in range(3):
        skip_overlays(pg)
        pg.wait_for_timeout(700)
    pg.wait_for_function("document.getElementById('dgModal').hidden === true && document.getElementById('dgCutscene').hidden === true", timeout=30000)
    pg.wait_for_timeout(1200)
    pg.evaluate("""() => { const b = Array.from(document.querySelectorAll('button')).find(x => /계속 보기|닫기/.test(x.textContent || '') && x.offsetParent !== null); if (b) b.click(); }""")


VILLAGE_PROBE = """() => {
  const d = window.__SW.dungeon.debug();
  const v = d.v49 || {};
  const f = v.features || {};
  return {
    script: (document.querySelector('script[type=module][src*="main.js"]') || {}).src || null,
    theme: d.theme, frames: d.frames,
    v49Version: v.version, v49Err: v.lastErr, updates: v.updates,
    featureCount: Object.keys(f).length,
    badFeatures: Object.keys(f).filter(k => !f[k] || !f[k].ok),
    mobileTier: !!(d.villageV4 && d.villageV4.mobile), tier: (d.villageV4 || {}).tier,
    v86: d.v86 || null,
    v48Err: d.v48 ? d.v48.lastErr : null,
    v47Err: d.v47 ? d.v47.lastErr : null,
  };
}"""

GEAR_EQUIP_AND_OPEN = """async () => {
  const ui = await import('./src/dungeon_ui.js');
  const st = window.__SW.state; const dg = st.rpg.dungeon;
  const inv = dg.inventory = Array.isArray(dg.inventory) ? dg.inventory : [];
  if (!inv.some(it => it && it.uid === 'qa_v86_armor')) inv.push({ uid: 'qa_v86_armor', itemId: 'dg_v83_armor_arden_plate', lv: 0 });
  if (!inv.some(it => it && it.uid === 'qa_v86_hood')) inv.push({ uid: 'qa_v86_hood', itemId: 'dg_v83_helm_leather_hood', lv: 0 });
  const okA = window.__SW.dispatch({ type: 'DUNGEON_EQUIP', uid: 'qa_v86_armor' });
  const okH = window.__SW.dispatch({ type: 'DUNGEON_EQUIP', uid: 'qa_v86_hood' });
  ui.openDungeonDrawer('equip');
  const dg2 = window.__SW.state.rpg.dungeon;
  return { okA, okH, equipped: Object.assign({}, dg2.equipped || {}) };
}"""

GEAR_DEBUG = """async () => {
  const ui = await import('./src/dungeon_ui.js');
  const ov = ui.getBagHeroGearOverlay();
  if (!ov) return null;
  return ov.debug();
}"""

GEAR_SUMMARY_JS = """(dbg) => {
  if (!dbg) return null;
  const parts = dbg.parts || [];
  const pick = (slot, pres) => parts.find(p => p.slot === slot && pres.some(pre => String(p.part || '').indexOf(pre) === 0)) || null;
  const chest = pick('chest', ['v83_chest_', 'v83_armor_']);
  const helm = pick('helm', ['v83_helm_']);
  const shoulderL = pick('shoulderL', ['v83_shoulderL_']);
  return {
    status: dbg.status, error: dbg.error || null, heroClass: dbg.heroClass, attachErrors: dbg.attachErrors || [],
    totalTris: dbg.totalTris,
    chest: chest ? { part: chest.part, tris: chest.tris, meshes: chest.meshes } : null,
    helm: helm ? { part: helm.part, tris: helm.tris, meshes: helm.meshes } : null,
    shoulderL: shoulderL ? { part: shoulderL.part, tris: shoulderL.tris, meshes: shoulderL.meshes } : null,
  };
}"""

FLOOR_PROBE = """() => {
  const d = window.__SW.dungeon.debug();
  const v = d.v49 || {};
  const f = v.features || {};
  return {
    theme: d.theme, floor: d.floor, alive: d.alive, total: d.total,
    allies: (d.allies || []).map(a => a.id),
    v86: d.v86 || null,
    v49Err: v.lastErr, badFeatures: Object.keys(f).filter(k => !f[k] || !f[k].ok),
    v48Err: d.v48 ? d.v48.lastErr : null,
  };
}"""


def _launch(p):
    return p.chromium.launch(executable_path=CHROME, args=ARGS)


def _new_page(bp, vw, vh, dsf, mobile, errs, req_fail):
    ctx = bp.new_context(
        viewport={'width': vw, 'height': vh}, device_scale_factor=dsf,
        is_mobile=mobile, has_touch=mobile,
        user_agent=(IPHONE_UA if mobile else DESKTOP_UA),
    )
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)[:300]))
    pg.on('console', lambda m: errs.append('CONSOLE ' + m.text[:300]) if m.type == 'error' else None)
    pg.on('response', lambda r: req_fail.append('%s %s' % (r.status, r.url[:200])) if r.status >= 400 else None)
    return pg


def try_shot(pg, path, attempts=2):
    for a in range(attempts):
        try:
            pg.wait_for_timeout(120)
            pg.screenshot(path=path, timeout=60000)
            if os.path.exists(path) and os.path.getsize(path) > 20000:
                return {'path': path, 'bytes': os.path.getsize(path)}
        except Exception as se:
            print('SHOT_RETRY', a, path, str(se)[:160], flush=True)
            try:
                wait_frames(pg, 1, 8000)
            except Exception:
                pass
    return {'path': path, 'bytes': os.path.getsize(path) if os.path.exists(path) else 0}


def wait_gear_ready(pg, timeout_s=120):
    t0 = time.time()
    last = None
    while time.time() - t0 < timeout_s:
        try:
            last = pg.evaluate("""async () => {
              const ui = await import('./src/dungeon_ui.js');
              const ov = ui.getBagHeroGearOverlay();
              return ov ? ov.debug().status : null;
            }""")
        except Exception:
            last = None
        if last in ('ready', 'error'):
            return last
        pg.wait_for_timeout(500)
    return last


def run_village_session(p, url, out_dir, label, vw, vh, dsf, mobile):
    """① 마을 부팅 + ?v=85 갑옷·두건(가방 장비 3D) — 브라우저 1개."""
    errs, req_fail = [], []
    res = {'label': label}
    bp = _launch(p)
    try:
        pg = _new_page(bp, vw, vh, dsf, mobile, errs, req_fail)
        boot(pg, url)
        res['village'] = pg.evaluate(VILLAGE_PROBE)
        print(label, 'VILLAGE', json.dumps({k: v for k, v in res['village'].items() if k != 'v86'}, ensure_ascii=False)[:1200], flush=True)
        print(label, 'V86_VILLAGE', json.dumps(res['village'].get('v86'), ensure_ascii=False)[:600], flush=True)
        res['shot_main'] = try_shot(pg, os.path.join(out_dir, 'v86-live-%s.png' % label))

        res['equip'] = pg.evaluate(GEAR_EQUIP_AND_OPEN)
        print(label, 'GEAR_EQUIP', json.dumps(res['equip'], ensure_ascii=False)[:400], flush=True)
        gear_dbg = None
        try:
            st = wait_gear_ready(pg, 120)
            print(label, 'GEAR_STATUS', st, flush=True)
            if st == 'error':
                # 로드 실패 시 드로어를 다시 열어 sync → startLoad 재시도 1회
                pg.evaluate("async () => { const ui = await import('./src/dungeon_ui.js'); ui.openDungeonDrawer('equip'); }")
                st = wait_gear_ready(pg, 60)
                print(label, 'GEAR_STATUS_RETRY', st, flush=True)
            if st == 'ready':
                wait_frames(pg, 2, 15000)
            gear_dbg = pg.evaluate(GEAR_DEBUG)
        except Exception as ge:
            print(label, 'GEAR_WAIT_ERR', str(ge)[:240], flush=True)
        res['gear'] = pg.evaluate(GEAR_SUMMARY_JS, gear_dbg) if gear_dbg else None
        print(label, 'GEAR', json.dumps(res['gear'], ensure_ascii=False)[:900], flush=True)
        res['shot_bag'] = try_shot(pg, os.path.join(out_dir, 'v86-live-%s-bag.png' % label))
        pg.evaluate("() => { const b = document.querySelector('[data-dg-act=\"drawer-close\"]'); if (b) b.click(); }")
        pg.wait_for_timeout(200)
    except Exception as ex:
        res['exception'] = str(ex)[:600]
        print(label, 'VILLAGE_EXCEPTION', str(ex)[:400], flush=True)
    finally:
        bp.close()
    res['errors'] = errs[:10]
    res['reqFail'] = req_fail[:10]
    res['error_count'] = len(errs)
    res['req_fail_count'] = len(req_fail)
    return res


def run_dungeon_session(p, url, out_dir, label, mobile):
    """② 던전 1층(해골 + 동료) · 보스 3층(아즈고라스) — 브라우저 1개(비마을 1024×640 · 모바일은 844×390)."""
    errs, req_fail = [], []
    res = {'label': label}
    vw, vh, dsf = (844, 390, 2) if mobile else (1024, 640, 1)
    bp = _launch(p)
    try:
        pg = _new_page(bp, vw, vh, dsf, mobile, errs, req_fail)
        boot(pg, url)
        res['village2'] = pg.evaluate(VILLAGE_PROBE)
        print(label, 'DUNGEON_BOOT', json.dumps({'script': res['village2'].get('script'), 'theme': res['village2'].get('theme'), 'mobileTier': res['village2'].get('mobileTier'), 'v86': res['village2'].get('v86')}, ensure_ascii=False)[:700], flush=True)
        # 동료 2명(카엘라 → ally_mage_f · 발렌 → ally_valen) 편성 후 1층 진입(테스트 전용 임시 상태)
        res['comp'] = pg.evaluate("""() => {
          const dg = window.__SW.state.rpg.dungeon;
          dg.comp = dg.comp || {}; dg.comp.joined = dg.comp.joined || {};
          dg.comp.active = Array.isArray(dg.comp.active) ? dg.comp.active : [];
          dg.comp.joined.kaela = true; dg.comp.joined.valen = true;
          if (!dg.comp.active.includes('kaela')) dg.comp.active.push('kaela');
          if (dg.comp.active.length < 2 && !dg.comp.active.includes('valen')) dg.comp.active.push('valen');
          return { active: dg.comp.active.slice() };
        }""")
        pg.evaluate("() => window.__SW.dispatch({ type: 'DUNGEON_WARP', floor: 1 })")
        close_modals_short(pg)
        wait_frames(pg, 2, 25000)
        pg.wait_for_timeout(300)
        res['floor1'] = pg.evaluate(FLOOR_PROBE)
        print(label, 'FLOOR1', json.dumps({'theme': res['floor1'].get('theme'), 'floor': res['floor1'].get('floor'), 'alive': res['floor1'].get('alive'), 'allies': res['floor1'].get('allies'), 'v86': res['floor1'].get('v86')}, ensure_ascii=False)[:1800], flush=True)
        res['shot_floor1'] = try_shot(pg, os.path.join(out_dir, 'v86-live-%s-floor1.png' % label))
        pg.evaluate("() => window.__SW.dispatch({ type: 'DUNGEON_TO_VILLAGE' })")
        pg.wait_for_timeout(250)
        pg.evaluate("() => window.__SW.dispatch({ type: 'DUNGEON_WARP', floor: 3 })")
        close_modals_short(pg)
        wait_frames(pg, 1, 25000)
        pg.wait_for_timeout(300)
        res['floor3'] = pg.evaluate(FLOOR_PROBE)
        print(label, 'FLOOR3', json.dumps({'theme': res['floor3'].get('theme'), 'floor': res['floor3'].get('floor'), 'alive': res['floor3'].get('alive'), 'allies': res['floor3'].get('allies'), 'v86_kinds': (res['floor3'].get('v86') or {}).get('kinds'), 'attached': (res['floor3'].get('v86') or {}).get('attached'), 'sample': ((res['floor3'].get('v86') or {}).get('items') or [])[:2]}, ensure_ascii=False)[:1500], flush=True)
    except Exception as ex:
        res['exception'] = str(ex)[:600]
        print(label, 'DUNGEON_EXCEPTION', str(ex)[:400], flush=True)
    finally:
        bp.close()
    res['errors'] = errs[:10]
    res['reqFail'] = req_fail[:10]
    res['error_count'] = len(errs)
    res['req_fail_count'] = len(req_fail)
    return res


def evaluate_checks(v, d, mobile):
    vv = v.get('village') or {}
    g = v.get('gear') or {}
    f1 = d.get('floor1') or {}
    f3 = d.get('floor3') or {}
    c = {}
    c['no_exception'] = not v.get('exception') and not d.get('exception')
    c['village_no_errors'] = v.get('error_count', 1) == 0 and v.get('req_fail_count', 1) == 0
    c['dungeon_no_errors'] = d.get('error_count', 1) == 0 and d.get('req_fail_count', 1) == 0
    c['script_v86'] = bool(vv.get('script')) and str(vv.get('script')).endswith('main.js?v=86')
    c['boot_village'] = vv.get('theme') == 'village' and (d.get('village2') or {}).get('theme') == 'village'
    c['v49_features_ok'] = vv.get('v49Err') is None and len(vv.get('badFeatures') or []) == 0 and (vv.get('featureCount') or 0) >= 30
    c['mobile_tier_branch'] = (vv.get('mobileTier') is True) if mobile else (vv.get('mobileTier') is False)
    c['v86_lod_village'] = ((vv.get('v86') or {}).get('lod') == ('mobile' if mobile else 'desktop'))
    c['shot_main'] = bool((v.get('shot_main') or {}).get('bytes', 0) > 200000)

    chest = g.get('chest') or {}
    helm = g.get('helm') or {}
    c['gear_ready'] = g.get('status') == 'ready' and len(g.get('attachErrors') or []) == 0
    c['gear_chest_v83'] = (str(chest.get('part', '')).startswith('v83_chest_') or str(chest.get('part', '')).startswith('v83_armor_')) and (chest.get('tris') or 0) > 0
    c['gear_helm_hood'] = str(helm.get('part', '')).startswith('v83_helm_') and (helm.get('tris') or 0) > 0
    c['gear_tris'] = {'chest': chest.get('tris'), 'helm': helm.get('tris'), 'shoulderL': (g.get('shoulderL') or {}).get('tris'), 'total': g.get('totalTris')}

    def v86_ok(fl, want_lod, kinds_any):
        dd = fl.get('v86') or {}
        items = dd.get('items') or []
        return {
            'attached': (dd.get('attached') or 0) > 0,
            'lod': bool(items) and dd.get('lod') == want_lod and all((it.get('lod') == want_lod) for it in items),
            'budget': bool(items) and all(it.get('budgetOk') is True for it in items),
            'flash': bool(items) and all(it.get('flashMats') is True for it in items),
            'kinds': any(k in (dd.get('kinds') or []) for k in kinds_any),
            'no_err': fl.get('v49Err') is None and len(fl.get('badFeatures') or []) == 0,
            'item_count': len(items),
            'kind_list': dd.get('kinds') or [],
            'attached_total': dd.get('attached'),
        }
    want_lod = 'mobile' if mobile else 'desktop'
    m1 = v86_ok(f1, want_lod, ['skeleton_warrior', 'skeleton_archer', 'skeleton_champion'])
    a1 = v86_ok(f1, want_lod, ['ally_mage_f', 'ally_valen', 'ally_korban', 'ally_lia'])
    m3 = v86_ok(f3, want_lod, ['azgorath'])
    c['floor1_monster_v86'] = m1['attached'] and m1['lod'] and m1['budget'] and m1['flash'] and m1['kinds'] and m1['no_err']
    c['floor1_ally_v86'] = a1['attached'] and a1['lod'] and a1['budget'] and a1['flash'] and a1['kinds'] and a1['no_err']
    c['floor3_boss_v86'] = m3['attached'] and m3['lod'] and m3['budget'] and m3['flash'] and m3['kinds'] and m3['no_err']
    c['floor1_detail'] = m1
    c['floor1_ally_detail'] = a1
    c['floor3_detail'] = m3
    return c


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', default=None)
    ap.add_argument('--out-dir', default='/workspace/downloads')
    ap.add_argument('--only', default='both', choices=['both', 'desktop', 'mobile'])
    ap.add_argument('--phase', default='both', choices=['both', 'village', 'dungeon'])
    args = ap.parse_args()
    os.makedirs(args.out_dir, exist_ok=True)
    srv = None
    if args.url:
        url = args.url
    else:
        srv, port = start_server()
        url = 'http://127.0.0.1:%d/medieval-guild/?v=86' % port
    print('URL', url, flush=True)
    report_path = os.path.join(args.out_dir, 'v86-live-report.json')
    out = {}
    if os.path.exists(report_path):
        try:
            with open(report_path, 'r', encoding='utf-8') as fh:
                out = json.load(fh)
        except Exception:
            out = {}
    with sync_playwright() as p:
        for label, mobile, vw, vh, dsf in ([('desktop', False, 1440, 900, 1), ('mobile', True, 844, 390, 2)] if args.only == 'both' else
                                          [('desktop', False, 1440, 900, 1)] if args.only == 'desktop' else [('mobile', True, 844, 390, 2)]):
            slot = out.setdefault(label, {})
            if args.phase in ('both', 'village'):
                slot['village'] = run_village_session(p, url, args.out_dir, label, vw, vh, dsf, mobile)
            if args.phase in ('both', 'dungeon'):
                slot['dungeon'] = run_dungeon_session(p, url, args.out_dir, label, mobile)
            if slot.get('village') and slot.get('dungeon'):
                slot['checks'] = evaluate_checks(slot['village'], slot['dungeon'], mobile)
    if srv:
        srv.shutdown()

    all_ok = True
    for lab in ('desktop', 'mobile'):
        if lab not in out or 'checks' not in out[lab]:
            continue
        r = out[lab]
        ck = r['checks']
        bad = [k for k, val in ck.items() if val is False]
        print('=== %s ===' % lab, flush=True)
        print('CHECKS', json.dumps({k: val for k, val in ck.items() if not k.endswith('_detail')}, ensure_ascii=False), flush=True)
        print('GEAR_TRIS', json.dumps(ck.get('gear_tris'), ensure_ascii=False), flush=True)
        print('V86', json.dumps({'floor1': ck.get('floor1_detail'), 'ally': ck.get('floor1_ally_detail'), 'boss': ck.get('floor3_detail')}, ensure_ascii=False), flush=True)
        print('SHOTS', json.dumps({'main': r['village'].get('shot_main'), 'bag': r['village'].get('shot_bag'), 'floor1': r['dungeon'].get('shot_floor1')}, ensure_ascii=False), flush=True)
        print('ERRORS village', json.dumps(r['village'].get('errors'), ensure_ascii=False)[:600], flush=True)
        print('ERRORS dungeon', json.dumps(r['dungeon'].get('errors'), ensure_ascii=False)[:600], flush=True)
        print('REQFAIL', json.dumps(r['village'].get('reqFail') + r['dungeon'].get('reqFail'), ensure_ascii=False)[:600], flush=True)
        print('FINAL %s %s' % (lab, 'PASS' if not bad else 'FAIL ' + ','.join(bad)), flush=True)
        if bad:
            all_ok = False
    if 'desktop' in out and 'mobile' in out and 'checks' in out['desktop'] and 'checks' in out['mobile']:
        dt = out['desktop']['checks'].get('gear_tris') or {}
        mt = out['mobile']['checks'].get('gear_tris') or {}
        cross = {k: [dt.get(k), mt.get(k)] for k in ('chest', 'helm', 'shoulderL', 'total')}
        lod_cross_ok = all((dt.get(k) or 0) > (mt.get(k) or 0) > 0 for k in ('chest', 'helm'))
        print('GEAR_LOD_CROSS', json.dumps({'ok': lod_cross_ok, 'desktop_vs_mobile': cross}, ensure_ascii=False), flush=True)
        if not lod_cross_ok:
            print('FINAL gear_lod_cross FAIL', flush=True)
            all_ok = False
        out['gear_lod_cross'] = {'ok': lod_cross_ok, 'desktop_vs_mobile': cross}
    try:
        with open(report_path, 'w', encoding='utf-8') as fh:
            json.dump(out, fh, ensure_ascii=False, indent=1)
    except Exception as je:
        print('REPORT_WRITE_ERR', str(je)[:200], flush=True)
    print('OVERALL', 'PASS' if all_ok else 'FAIL', flush=True)
    return 0 if all_ok else 1


if __name__ == '__main__':
    raise SystemExit(main())
