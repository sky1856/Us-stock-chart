#!/usr/bin/env python3
"""《다크 솔트》 ?v=87 본편 헤드리스 WebGL2 실부팅 스모크.

  python3 medieval-guild/qa/live_v87_integration.py [--url URL] [--out-dir /workspace/downloads] [--only both|desktop|mobile] [--prefix live-v87 | v87-live]

· --url 미지정 시 저장소 루트를 로컬 HTTP 로 서빙해 /medieval-guild/?v=87 를 연다.
· 세션: 데스크톱 1440×900 / 모바일 가로 844×390 @2x (iPhone UA · touch)
· 검증
  1) index.html 스크립트 ?v=87 · WebGL2 부트 · 콘솔/페이지/HTTP 에러 0
  2) v49 features 전부 ok · lastErr null · v87(#561~#564 CPU 계획/참조) 배선 확인
       - postfxBudgetPlan.runs ≥ 1 · last.ok · advisory:true · applied:false
       - terrainLodPreview.runs ≥ 1 · last.previewOnly:true · applied:false
       - cpuReferences SSR/AO: prepared:true · gpuPassRequired:true · active:false
  3) v87 UI 겹침 0 (마을 실화면 실측): 표시 중인 거리 마커(.dg-v48-markers)와 HUD(#a1v48Chip·#dgQuest·미니맵·.dg-vact)
     및 표시 중인 시설 라벨(.dg-vlabel, in-flow [💬 대화] 배지 포함) 사이의 교차 면적 0
  4) 가방(N 신규 장비): .dg-inv-cell .novb 배지가 셀을 덮지 않고(작은 배지) 아이콘 이미지가 로드됨
  5) 캡처: <prefix>-desktop.png · <prefix>-mobile.png · <prefix>-mobile-bag.png (+ desktop-bag · floor1)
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
    v87Feature: f['astra.v87.planners'] || null,
    v87: d.v87 || null,
    mobileTier: !!(d.villageV4 && d.villageV4.mobile), tier: (d.villageV4 || {}).tier,
    v86: d.v86 || null,
    v48Err: d.v48 ? d.v48.lastErr : null,
    v47Err: d.v47 ? d.v47.lastErr : null,
  };
}"""

OVERLAP_PROBE = """() => {
  const R = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height }; };
  const shown = (el) => { if (!el || el.hidden) return false; const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.05; };
  const area = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  const hud = {};
  for (const sel of ['#a1v48Chip', '#dgQuest', '.dg-minimap', '.dg-vact', '.dg-tut', '.dg-mhud', '.dg-interact']) {
    const el = document.querySelector(sel); if (shown(el)) hud[sel] = R(el);
  }
  const labels = [];
  for (const el of document.querySelectorAll('.dg-vlabel')) {
    if (!shown(el) || getComputedStyle(el).pointerEvents === 'none') continue;
    labels.push({ id: el.dataset.village, text: (el.querySelector('b') || {}).textContent || '', rect: R(el), cls: el.className });
  }
  const markers = [];
  for (const el of document.querySelectorAll('.dg-v48-markers > div')) {
    if (getComputedStyle(el).display === 'none' || +getComputedStyle(el).opacity <= 0.05) continue;
    markers.push({ text: el.textContent, rect: R(el) });
  }
  const hits = [];
  const check = (nameA, a, nameB, b) => { const ar = area(a, b); if (ar > 1) hits.push({ a: nameA, b: nameB, area: +ar.toFixed(1) }); };
  for (const m of markers) {
    for (const [k, h] of Object.entries(hud)) check('marker:' + m.text, m.rect, 'hud:' + k, h);
    for (const l of labels) check('marker:' + m.text, m.rect, 'label:' + l.id, l.rect);
  }
  for (const l of labels) for (const [k, h] of Object.entries(hud)) check('label:' + l.id, l.rect, 'hud:' + k, h);
  // 대화 배지(in-flow) 높이 포함 여부 실측: 라벨이 near+talk 이면 높이가 일반 라벨보다 커야 한다.
  const talkEl = document.querySelector('.dg-vlabel.near.talk');
  return { hud, labels, markers, hits, hitCount: hits.length, talkLabel: talkEl ? { id: talkEl.dataset.village, rect: R(talkEl), h: R(talkEl).h } : null };
}"""

BAG_PROBE = """async () => {
  const ui = await import('./src/dungeon_ui.js');
  ui.openDungeonDrawer('equip');
  return true;
}"""

BAG_INSPECT = """() => {
  const cells = Array.from(document.querySelectorAll('.dg-inv-cell'));
  const items = [];
  for (const c of cells) {
    const nov = c.querySelector('.novb');
    const img = c.querySelector('img');
    if (!nov && !c.dataset.uid) continue;
    const cr = c.getBoundingClientRect(); const nr = nov ? nov.getBoundingClientRect() : null; const ir = img ? img.getBoundingClientRect() : null;
    items.push({
      uid: c.dataset.uid || null, cls: c.className,
      cell: [+cr.width.toFixed(1), +cr.height.toFixed(1)],
      nov: nr ? [+nr.width.toFixed(1), +nr.height.toFixed(1)] : null,
      novCoversCell: nr && cr.width > 0 ? (nr.width * nr.height) / (cr.width * cr.height) > 0.5 : null,
      imgSrc: img ? img.getAttribute('src') : null, imgLoaded: img ? (img.complete && img.naturalWidth > 0) : null,
      imgSize: ir ? [+ir.width.toFixed(1), +ir.height.toFixed(1)] : null,
    });
  }
  return { count: cells.length, items };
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
            pg.wait_for_timeout(150)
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


def run_session(p, url, out_dir, label, vw, vh, dsf, mobile, prefix):
    errs, req_fail = [], []
    res = {'label': label}
    bp = _launch(p)
    try:
        pg = _new_page(bp, vw, vh, dsf, mobile, errs, req_fail)
        boot(pg, url)
        # 라벨·마커가 자리 잡을 때까지 몇 프레임
        wait_frames(pg, 3, 15000)
        pg.wait_for_timeout(600)
        res['village'] = pg.evaluate(VILLAGE_PROBE)
        print(label, 'VILLAGE', json.dumps({k: v for k, v in res['village'].items() if k not in ('v87', 'v86')}, ensure_ascii=False)[:1000], flush=True)
        print(label, 'V87', json.dumps(res['village'].get('v87'), ensure_ascii=False)[:1500], flush=True)
        res['shot_main'] = try_shot(pg, os.path.join(out_dir, '%s-%s.png' % (prefix, label)))
        # 겹침 실측(2회 샘플 · 카메라 흔들림 대비)
        ovs = []
        for _ in range(3):
            ovs.append(pg.evaluate(OVERLAP_PROBE))
            pg.wait_for_timeout(500)
        res['overlap'] = ovs[-1]
        res['overlap_hits_max'] = max(o.get('hitCount', 0) for o in ovs)
        res['overlap_hits_all'] = [o.get('hits') for o in ovs]
        print(label, 'OVERLAP', json.dumps({'hitCounts': [o.get('hitCount') for o in ovs], 'hits': res['overlap'].get('hits'), 'talkLabel': res['overlap'].get('talkLabel'), 'markers': [m['text'] for m in res['overlap'].get('markers', [])], 'visibleLabels': [l['id'] for l in res['overlap'].get('labels', [])]}, ensure_ascii=False)[:1200], flush=True)

        # 가방 — N 신규 장비 배지/아이콘
        pg.evaluate(BAG_PROBE)
        pg.wait_for_timeout(900)
        for _ in range(2):
            wait_frames(pg, 1, 8000)
            pg.wait_for_timeout(300)
        res['bag'] = pg.evaluate(BAG_INSPECT)
        res['shot_bag'] = try_shot(pg, os.path.join(out_dir, '%s-%s-bag.png' % (prefix, label)))
        print(label, 'BAG', json.dumps({'count': res['bag'].get('count'), 'items': res['bag'].get('items')}, ensure_ascii=False)[:1600], flush=True)
        pg.evaluate("() => { const b = document.querySelector('[data-dg-act=\"drawer-close\"]'); if (b) b.click(); }")
        pg.wait_for_timeout(250)

        # 던전 1층 진입 짧은 확인(마커 회피 코드가 던전에서도 예외 없이 도는지 · 컨텍스트 소실 편차는 기록)
        res['floor1'] = None
        try:
            pg.evaluate("() => window.__SW.dispatch({ type: 'DUNGEON_WARP', floor: 1 })")
            skip_overlays(pg)
            wait_frames(pg, 2, 25000)
            pg.wait_for_timeout(300)
            res['floor1'] = pg.evaluate("""() => { const d = window.__SW.dungeon.debug(); const v = d.v49 || {}; const f = v.features || {}; return { theme: d.theme, floor: d.floor, alive: d.alive, v49Err: v.lastErr, badFeatures: Object.keys(f).filter(k => !f[k] || !f[k].ok), v48Err: d.v48 ? d.v48.lastErr : null, v87Runs: d.v87 ? [d.v87.postfxBudgetPlan.runs, d.v87.terrainLodPreview.runs, d.v87.terrainLodPreview.theme] : null }; }""")
            print(label, 'FLOOR1', json.dumps(res['floor1'], ensure_ascii=False)[:500], flush=True)
        except Exception as fe:
            res['floor1'] = {'error': str(fe)[:200]}
        res['shot_floor1'] = try_shot(pg, os.path.join(out_dir, '%s-%s-floor1.png' % (prefix, label)))
    except Exception as ex:
        res['exception'] = str(ex)[:600]
        print(label, 'EXCEPTION', str(ex)[:400], flush=True)
    finally:
        bp.close()
    res['errors'] = errs[:10]
    res['reqFail'] = req_fail[:10]
    res['error_count'] = len(errs)
    res['req_fail_count'] = len(req_fail)
    return res


def evaluate_checks(r, mobile):
    v = r.get('village') or {}
    c = {}
    c['no_exception'] = not r.get('exception')
    c['no_errors'] = r.get('error_count', 1) == 0 and r.get('req_fail_count', 1) == 0
    c['script_v87'] = bool(v.get('script')) and str(v.get('script')).endswith('main.js?v=87')
    c['boot_village'] = v.get('theme') == 'village'
    c['v49_features_ok'] = v.get('v49Err') is None and len(v.get('badFeatures') or []) == 0 and (v.get('featureCount') or 0) >= 30
    c['v87_feature_ok'] = bool(v.get('v87Feature')) and v.get('v87Feature', {}).get('ok') is True
    v87 = v.get('v87') or {}
    pf = v87.get('postfxBudgetPlan') or {}
    tl = v87.get('terrainLodPreview') or {}
    refs = v87.get('cpuReferences') or {}
    c['v87_selftest_all_ok'] = (v87.get('selfTest') or {}).get('allOk') is True
    c['v87_postfx_advisory'] = (pf.get('runs') or 0) >= 1 and (pf.get('last') or {}).get('ok') is True and pf.get('applied') is False and pf.get('advisory') is True
    c['v87_terrain_preview'] = (tl.get('runs') or 0) >= 1 and (tl.get('last') or {}).get('ok') is True and tl.get('previewOnly') is True and tl.get('applied') is False
    c['v87_terrain_grid'] = (tl.get('last') or {}).get('grid') == ('3x3' if mobile else '5x5')
    c['v87_cpu_refs_inactive'] = (refs.get('ssrDepthTrace') or {}).get('active') is False and (refs.get('aoDepthNormal') or {}).get('active') is False and (refs.get('ssrDepthTrace') or {}).get('prepared') is True
    c['mobile_tier_branch'] = (v.get('mobileTier') is True) if mobile else (v.get('mobileTier') is False)
    c['overlap_zero'] = r.get('overlap_hits_max', 1) == 0
    bag = r.get('bag') or {}
    items = bag.get('items') or []
    novs = [it for it in items if it.get('nov')]
    c['bag_has_novice_items'] = len(novs) >= 1
    c['bag_novb_small_not_covering'] = len(novs) >= 1 and all(it.get('novCoversCell') is False and it['nov'][0] <= 30 and it['nov'][1] <= 24 for it in novs)
    c['bag_icons_loaded'] = len(items) >= 2 and all(it.get('imgLoaded') is True for it in items if it.get('uid'))
    c['shot_main'] = bool((r.get('shot_main') or {}).get('bytes', 0) > 100000)
    c['shot_bag'] = bool((r.get('shot_bag') or {}).get('bytes', 0) > 100000)
    f1 = r.get('floor1') or {}
    c['floor1_no_err'] = f1.get('v49Err') is None and len(f1.get('badFeatures') or []) == 0 and f1.get('v48Err') is None
    return c


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', default=None)
    ap.add_argument('--out-dir', default='/workspace/downloads')
    ap.add_argument('--only', default='both', choices=['both', 'desktop', 'mobile'])
    ap.add_argument('--prefix', default='v87-live')
    ap.add_argument('--report', default=None)
    args = ap.parse_args()
    os.makedirs(args.out_dir, exist_ok=True)
    srv = None
    if args.url:
        url = args.url
    else:
        srv, port = start_server()
        url = 'http://127.0.0.1:%d/medieval-guild/?v=87' % port
    print('URL', url, flush=True)
    report_path = args.report or os.path.join(args.out_dir, 'v87-live-report.json')
    out = {}
    with sync_playwright() as p:
        sessions = [('desktop', False, 1440, 900, 1), ('mobile', True, 844, 390, 2)]
        if args.only != 'both':
            sessions = [s for s in sessions if (s[0] == args.only)]
        for label, mobile, vw, vh, dsf in sessions:
            r = run_session(p, url, args.out_dir, label, vw, vh, dsf, mobile, args.prefix)
            r['checks'] = evaluate_checks(r, mobile)
            out[label] = r
    if srv:
        srv.shutdown()

    all_ok = True
    for lab in ('desktop', 'mobile'):
        if lab not in out:
            continue
        r = out[lab]
        ck = r['checks']
        bad = [k for k, val in ck.items() if val is False]
        print('=== %s ===' % lab, flush=True)
        print('CHECKS', json.dumps(ck, ensure_ascii=False), flush=True)
        print('SHOTS', json.dumps({'main': r.get('shot_main'), 'bag': r.get('shot_bag'), 'floor1': r.get('shot_floor1')}, ensure_ascii=False), flush=True)
        print('ERRORS', json.dumps(r.get('errors'), ensure_ascii=False)[:500], flush=True)
        print('REQFAIL', json.dumps(r.get('reqFail'), ensure_ascii=False)[:500], flush=True)
        print('FINAL %s %s' % (lab, 'PASS' if not bad else 'FAIL ' + ','.join(bad)), flush=True)
        if bad:
            all_ok = False
    try:
        with open(report_path, 'w', encoding='utf-8') as fh:
            json.dump(out, fh, ensure_ascii=False, indent=1)
    except Exception as je:
        print('REPORT_WRITE_ERR', str(je)[:200], flush=True)
    print('OVERALL', 'PASS' if all_ok else 'FAIL', flush=True)
    return 0 if all_ok else 1


if __name__ == '__main__':
    raise SystemExit(main())
