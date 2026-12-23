#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.9 모바일 경량 상용화급 엔진 — Playwright iPhone UA WebGL2 스모크 + 실렌더 시트.

  python3 medieval-guild/qa/smoke_darkchoco_v49_mobile_lite.py \
      [--shot /workspace/downloads/darkchoco-v49-mobile-lite.png]

qa/v49_mobile_lite_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js) WebGL2 로
  · ① MobileTextureBudgetV49 — 1024² DataTexture 등록 즉시 알베도 512 · 노멀/러프니스 256 자동 다운스케일 + VRAM 96MB 예산 바
  · ② AdaptiveResolutionScalerV49 — 30프레임 p95 · DPR 1.5→1.25→1.0→0.85 · 30fps 모드 시뮬레이션 2D 차트
  · ③ MobileLODControllerV49 — 50명 3단계 LOD(14/26m) · 애니메이션 60/30/15Hz · 드로우콜 ≤35 · 트라이앵글 ≤65k 예산 가드
  · ④ MobileSafeRenderPassV49 — 단일 패스 가산 글로우 · 저비용 접촉 그림자 · InstancedMesh 상자 120개 배칭 (HalfFloat 0 · MRT 0)
을 검증한다.
  · (A) iPhone UA 컨텍스트(390×844 · deviceScaleFactor 3 · isMobile · hasTouch) — 로드·프로브·dispose 전부
  · (B) 데스크톱 컨텍스트(1920×1080) — 같은 프로브 + 실렌더 시트 PNG 저장
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 진단 0 · three REVISION "147" · WebGL2
"""
import argparse
import functools
import http.server
import json
import os
import socketserver
import threading

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..'))  # medieval-guild/

IPHONE_UA = ('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 '
             '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def start_server():
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def run_context(browser, base, label, ctx_opts, shot=None, timeout=300):
    errors = []
    console_errors = []
    ctx = browser.new_context(**ctx_opts)
    page = ctx.new_page()
    page.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:800]))
    page.on('console', lambda m: console_errors.append(m.text[:800]) if m.type == 'error' else None)
    page.goto(base + '/qa/v49_mobile_lite_preview.html', wait_until='load', timeout=120000)
    page.wait_for_function('window.__V49 && (window.__V49.ready || window.__V49.error)', timeout=timeout * 1000, polling=120)
    err = page.evaluate('window.__V49.error')
    if err:
        print(label, 'BOOT ERROR:', err[:5000])
        ctx.close()
        return {'boot_error': err}
    info = page.evaluate('window.__V49.info')
    print(label, 'INFO', json.dumps({k: v for k, v in info.items() if k != 'cells'}, ensure_ascii=False))
    for k in ('texture', 'scaler', 'lod', 'safe'):
        c = info['cells'].get(k)
        print(label, 'CELL_' + k.upper(), json.dumps(c, ensure_ascii=False)[:2400])
    probe_tex = page.evaluate('window.__V49.probeTexture()')
    print(label, 'PROBE_TEXTURE', json.dumps(probe_tex, ensure_ascii=False)[:1600])
    probe_scaler = page.evaluate('window.__V49.probeScaler()')
    print(label, 'PROBE_SCALER', json.dumps(probe_scaler, ensure_ascii=False)[:1600])
    probe_lod = page.evaluate('window.__V49.probeLOD()')
    print(label, 'PROBE_LOD', json.dumps(probe_lod, ensure_ascii=False)[:1600])
    probe_safe = page.evaluate('window.__V49.probeSafe()')
    print(label, 'PROBE_SAFE', json.dumps(probe_safe, ensure_ascii=False)[:1600])
    if shot:
        os.makedirs(os.path.dirname(os.path.abspath(shot)), exist_ok=True)
        page.evaluate('window.__V49.freeze = true')
        page.evaluate('window.__V49.renderAt(2.35)')
        page.screenshot(path=shot, timeout=120000)
        print(label, 'SHOT', shot, os.path.getsize(shot))
    disp = page.evaluate('window.__V49.disposeAll()')
    gl_after = page.evaluate('window.__V49._debug ? window.__V49._debug.renderer.getContext().getError() : 0')
    ctx.close()
    return {
        'label': label, 'info': info, 'texture': probe_tex, 'scaler': probe_scaler, 'lod': probe_lod, 'safe': probe_safe,
        'dispose': disp, 'errors': errors, 'console_errors': console_errors, 'gl_after': gl_after,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--shot', default='/workspace/downloads/darkchoco-v49-mobile-lite.png')
    ap.add_argument('--timeout', type=int, default=300)
    args = ap.parse_args()
    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    fails = []
    results = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        # (A) iPhone UA 390×844
        results.append(run_context(browser, base, 'IPHONE', {
            'viewport': {'width': 390, 'height': 844}, 'device_scale_factor': 3, 'is_mobile': True, 'has_touch': True,
            'user_agent': IPHONE_UA,
        }, timeout=args.timeout))
        # (B) 데스크톱 1920×1080 실렌더 시트
        results.append(run_context(browser, base, 'DESKTOP', {
            'viewport': {'width': 1920, 'height': 1080}, 'device_scale_factor': 1,
        }, shot=args.shot, timeout=args.timeout))
        browser.close()
    srv.shutdown()

    def want(cond, name, detail=''):
        if not cond:
            fails.append(name + ((' :: ' + str(detail)) if detail != '' else ''))

    MB = 1024 * 1024
    for r in results:
        L = r['label'] if 'label' in r else 'RUN'
        if 'boot_error' in r:
            fails.append(L + ' BOOT ERROR: ' + str(r['boot_error'])[:400])
            continue
        info = r['info']; cells = info.get('cells') or {}
        want(not r['errors'], L + ' page errors 0', r['errors'][:2])
        want(not r['console_errors'], L + ' console errors 0', r['console_errors'][:2])
        want(info.get('revision') == '147', L + ' three r147', info.get('revision'))
        want(info.get('webgl2') is True, L + ' webgl2')
        want(info.get('glError') in (0, None), L + ' glError 0', info.get('glError'))
        want(info.get('programDiagnostics') == [], L + ' programDiagnostics empty', info.get('programDiagnostics'))
        want((info.get('programs') or 0) >= 4, L + ' programs >= 4', info.get('programs'))

        # ① texture
        tc = cells.get('texture') or {}
        troi = tc.get('roi') or {}
        want((troi.get('mean') or 0) > 8 and (troi.get('std') or 0) > 8, L + ' texture roi non-blank', troi)
        ts = tc.get('stats') or {}
        want(ts.get('budgetMB') == 96, L + ' texture budget 96MB', ts.get('budgetMB'))
        want(ts.get('downscales') == 3, L + ' texture auto downscales 3', ts.get('downscales'))
        want(ts.get('registerCount') == 27, L + ' texture registerCount 27', ts.get('registerCount'))
        want(ts.get('usedBytes') == 26738688, L + ' texture usedBytes 25.5MiB', ts.get('usedBytes'))
        want(ts.get('overBudget') is False, L + ' texture not over budget')
        sz = tc.get('sizes') or {}
        want(sz.get('albedo') == 512 and sz.get('normal') == 256 and sz.get('rough') == 256, L + ' texture downscaled sizes 512/256/256', sz)
        pt = r['texture']
        want(pt['stats']['downscales'] == 3, L + ' probeTexture downscales 3')
        ent = {e['id']: e for e in pt['entries']}
        want(ent.get('hero_albedo', {}).get('width') == 512 and ent.get('hero_normal', {}).get('width') == 256 and ent.get('hero_rough', {}).get('width') == 256,
             L + ' probeTexture entry sizes', pt['entries'])
        lru = pt['lru']
        want(lru['sum']['evictions'] == 1 and lru['sum']['downscales'] == 0 and lru['sum']['usedBytes'] == 48 * MB,
             L + ' LRU idle eviction: 1 evict · 48MB', lru)
        want(lru['remain'] == ['f0', 'f2', 'f3'], L + ' LRU evicted idle f1 (f0 recently touched)', lru['remain'])
        ds = pt['downscaleStress']
        want(ds['usedBefore'] == 64 * MB and ds['sum']['downscales'] == 2 and ds['sum']['evictions'] == 0 and ds['sum']['usedBytes'] == 40 * MB,
             L + ' downscale stress 64MB → 2 downscales → 40MB', ds)
        want(sorted(ds['widths']) == [1024, 1024, 2048, 2048], L + ' downscale stress widths', ds['widths'])
        want(pt['zeroEnforced']['skipped'] is True, L + ' under budget enforce → ZERO_ENFORCE')

        # ② scaler
        sc = cells.get('scaler') or {}
        ps = r['scaler']
        want(ps['points'] == 555, L + ' scaler sim 555 frames', ps['points'])
        want(set(ps['visited']) == {1.5, 1.25, 1.0, 0.85}, L + ' scaler visited all 4 DPR steps', ps['visited'])
        want(len(ps['ratioEvents']) >= 4, L + ' scaler ratio changes >= 4', ps['ratioEvents'])
        want(any(f[1] == 30 for f in ps['fpsEvents']) and any(f[1] == 60 for f in ps['fpsEvents']), L + ' scaler fps 30 → 60 transition', ps['fpsEvents'])
        want(abs(ps['p95Max'] - 40) < 0.01, L + ' scaler p95 reaches 40ms', ps['p95Max'])
        cs = ps.get('chartStats') or {}
        want((cs.get('std') or 0) > 8 and (cs.get('coloredFrac') or 0) > 0.01, L + ' scaler chart non-blank/colored', cs)
        want((sc.get('final') or {}).get('pixelRatio') == 1.0, L + ' scaler final DPR recovered to 1.0', (sc.get('final') or {}).get('pixelRatio'))

        # ③ lod
        lc = cells.get('lod') or {}
        lroi = lc.get('roi') or {}
        want((lroi.get('mean') or 0) > 6 and (lroi.get('std') or 0) > 6, L + ' lod roi non-blank', lroi)
        pl = r['lod']
        st = pl['states']
        want(st['high'] + st['mid'] + st['low'] + st['hidden'] == 50, L + ' lod 50 targets', st)
        want(st['high'] >= 5 and st['mid'] >= 8 and st['low'] >= 8, L + ' lod three tiers populated', st)
        want(st['hidden'] == 15, L + ' lod budget culls 15 (50 → 35 calls)', st)
        want(pl['summary']['drawCalls'] == 35 and pl['summary']['triangles'] <= 65000 and pl['summary']['overBudget'] is False,
             L + ' lod budget drawCalls 35 · tris <= 65k', pl['summary'])
        want(pl['shadowOn'] == st['high'], L + ' shadow only on high LOD', (pl['shadowOn'], st['high']))
        want(pl['detailOn'] == st['high'], L + ' detail nodes only on high LOD', (pl['detailOn'], st['high']))
        want(pl['hiddenInvisible'] == 15 and pl['hiddenVisible'] == 0, L + ' hidden targets object.visible=false', (pl['hiddenInvisible'], pl['hiddenVisible']))
        want(pl['animSteps'] > 0 and pl['updates'] >= 2, L + ' lod animation stepped', (pl['animSteps'], pl['updates']))

        # ④ safe render pass
        sf = cells.get('safe') or {}
        sroi = sf.get('roi') or {}
        want((sroi.get('mean') or 0) > 6 and (sroi.get('std') or 0) > 6, L + ' safe roi non-blank', sroi)
        want((sroi.get('warm') or 0) > 0.001 and (sroi.get('cool') or 0) > 0.001, L + ' safe warm glow + cool glow pixels', sroi)
        psa = r['safe']
        sstat = psa['stats']
        want(sstat['glowCount'] == 11 and sstat['contactCount'] == 6, L + ' safe counts glow 11 · contact 6', sstat)
        want(sstat['instanceCount'] >= 120 and sstat['drawCalls'] == 3, L + ' safe 3 batches · 3 drawCalls · >=120 crate instances', sstat)
        want(sstat['safe']['halfFloat'] is False and sstat['safe']['mrt'] is False and sstat['safe']['renderTargets'] == 0, L + ' safe HalfFloat/MRT/renderTargets 0', sstat['safe'])
        cfg = psa.get('configured') or {}
        want(cfg.get('outputEncoding') == 3001 and cfg.get('shadowMapType') == 1, L + ' configureRenderer sRGB + PCF', cfg)
        want(psa['capabilities'].get('halfFloat') is False and psa['capabilities'].get('mrt') is False, L + ' capability report safe', psa['capabilities'])
        want(psa['glow']['drawCalls'] == 1 and psa['contact']['drawCalls'] == 1 and psa['batch']['drawCalls'] == 1, L + ' each batch 1 drawcall', (psa['glow'], psa['contact'], psa['batch']))
        want(psa['batch']['trianglesPerInstance'] == 12 and psa['batch']['totalTriangles'] == 12 * psa['batch']['count'], L + ' crate batch triangles 12/inst', psa['batch'])

        # dispose
        disp = r['dispose']
        want(disp.get('allDisposed') is True and disp.get('secondIdentical') is True, L + ' disposeAll called twice identical', disp.get('reports'))
        want(len(disp.get('reports') or []) == 4, L + ' disposeAll 4 handles', len(disp.get('reports') or []))
        want(r.get('gl_after') in (0, None), L + ' glError after dispose 0', r.get('gl_after'))

    if not os.path.exists(args.shot) or os.path.getsize(args.shot) < 60000:
        fails.append('SHEET missing/too small: %s' % args.shot)
    else:
        print('SHEET', args.shot, os.path.getsize(args.shot))

    if fails:
        print('\nSMOKE FAIL (%d):' % len(fails))
        for f in fails:
            print('  -', f)
        return 1
    print('\nSMOKE OK — iPhone UA 390×844 + desktop 1920×1080 · checks passed')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
