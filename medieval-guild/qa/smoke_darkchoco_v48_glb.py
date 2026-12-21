#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.8 — CC0 GLB 로더 · crossFadeTo 상태기계 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v48_glb.py \
      [--shot /workspace/downloads/darkchoco-v48-glb-models.png] [--out report.json]

qa/v48_glb_loader_preview.html 을 실제 three.js r147 WebGL2 (Playwright · SwiftShader)로 열어
  · 실제 assets/models/cc0/*.glb 6종을 r147 GLTFLoader 로 실파싱:
      knight.glb(76애니) · skeleton_warrior.glb(95애니) · ual_standard.glb(46애니)
      + wine_barrel_01.glb · wooden_crate_01.glb · wooden_lantern_01.glb (Poly Haven 1k 소품)
  · createGLBAssetLibrary → SkeletonUtils.clone 6 액터(기사 3클론) + 5 소품(cloneProp) 실렌더
  · 결정론 타임라인(idle → walk → attack → hit, t=1.98s 동결)의 상태·가중치·crossFadeTo 중간값
  · AnimationMixer 종료 후 attack/hit → idle 자동 복귀 · death 고정
를 1920×1080 한 장으로 렌더·저장하고 다음을 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · WebGL2 · THREE r147
  · 페이지 내 체크(자산 6종 로드·클립 매핑·clone 공유/분리·상태기계·픽셀 실재·HUD)
  · disposeAll: 전체 핸들 dispose·멱등 · 라이브러리 자원 1회 해제 · renderer 메모리 반환 · 잔여 메시 0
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

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
PAGE = '/medieval-guild/qa/v48_glb_loader_preview.html'
SHOT_NAME = 'darkchoco-v48-glb-models.png'
EXPECTED_HANDLES = 6 + 5  # cloneActor 6 + cloneProp 5


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def start_server():
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=REPO))
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def open_page(p, base, errors):
    """SwiftShader 헤드리스 셸이 메모리 압박으로 간헐적 'Target crashed' 를 내면 4회까지 재시도."""
    last = None
    for attempt in range(4):
        browser = p.chromium.launch(
            executable_path=CHROME,
            args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl',
                  '--ignore-gpu-blocklist', '--disable-dev-shm-usage', '--disable-gpu-watchdog'],
        )
        try:
            bctx = browser.new_context(viewport={'width': 1920, 'height': 1080}, device_scale_factor=1)
            pg = bctx.new_page()
            pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:800]))
            pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:800]) if m.type == 'error' else None)
            pg.goto(base + PAGE, wait_until='load', timeout=120000)
            return browser, pg
        except Exception as exc:  # noqa: BLE001 — 브라우저 크래시 재시도
            last = exc
            print('LAUNCH RETRY %d/4: %s' % (attempt + 1, str(exc).splitlines()[-1][:160]))
            try:
                browser.close()
            except Exception:
                pass
            time.sleep(3)
    raise last


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--shot', default='/workspace/downloads/' + SHOT_NAME)
    ap.add_argument('--out', default='')
    ap.add_argument('--timeout', type=float, default=180)
    args = ap.parse_args()

    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    errors = []
    with sync_playwright() as p:
        browser, pg = open_page(p, base, errors)
        try:
            pg.wait_for_function('window.__V48 && (window.__V48.ready || window.__V48.error)', timeout=args.timeout * 1000, polling=100)
        except Exception as exc:  # noqa: BLE001
            print('WAIT TIMEOUT:', str(exc).splitlines()[-1][:200])
            print('ERRORS:', errors[:5])
            browser.close()
            srv.shutdown()
            return 1
        err = pg.evaluate('window.__V48.error')
        if err:
            print('BOOT ERROR:', str(err)[:4000])
            browser.close()
            srv.shutdown()
            return 1

        # 안정화: 프레임 2회 더 그리게 둔 뒤 스크린샷
        pg.evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))')
        info = pg.evaluate('window.__V48.info')
        print('INFO ' + json.dumps(info, ensure_ascii=False))

        os.makedirs(os.path.dirname(os.path.abspath(args.shot)), exist_ok=True)
        pg.screenshot(path=args.shot, timeout=60000)
        print('SHOT %s %d' % (args.shot, os.path.getsize(args.shot)))

        post = pg.evaluate('window.__V48.postChecks()')
        checks = post.get('checks') or []
        passed = sum(1 for c in checks if c['ok'])
        for c in checks:
            print(('PASS ' if c['ok'] else 'FAIL ') + c['name'] + (('  [' + str(c['detail']) + ']') if c.get('detail') not in ('', None) else ''))
        print('PREVIEW CHECKS %d/%d' % (passed, len(checks)))
        print('STATS ' + json.dumps(post.get('stats'), ensure_ascii=False))

        disp = pg.evaluate('window.__V48.disposeAll()')
        gl_after = pg.evaluate('window.__V48.probeGL()')
        browser.close()
    srv.shutdown()

    print('DISPOSE ' + json.dumps({
        'handles': len(disp.get('reports') or []),
        'allDisposed': disp.get('allDisposed'), 'allIdempotent': disp.get('allIdempotent'),
        'libDispose': {k: (disp.get('libDispose') or {}).get(k) for k in ('first', 'second', 'isDisposed', 'liveCount')},
        'libDisposedResources': (disp.get('libDispose') or {}).get('stats', {}).get('disposedResources'),
        'resources': disp.get('resources'), 'leftoverMeshes': disp.get('leftoverMeshes'), 'renderOk': disp.get('renderOk'),
    }, ensure_ascii=False))

    ok = True
    if errors:
        print('CONSOLE/PAGE ERRORS:')
        for e in errors:
            print('  ' + e)
        ok = False
    if info.get('glError') != 0 or gl_after != 0:
        print('GL ERROR', info.get('glError'), 'after dispose', gl_after)
        ok = False
    if info.get('programErrors', 0) != 0:
        print('SHADER PROGRAM ERRORS', info.get('programErrors'))
        ok = False
    if not info.get('webgl2'):
        print('NOT WEBGL2')
        ok = False
    if info.get('threeRev') != '147':
        print('THREE REV MISMATCH', info.get('threeRev'))
        ok = False
    if not checks or passed != len(checks):
        print('SOME PAGE CHECKS FAILED')
        ok = False

    reports = disp.get('reports') or []
    if len(reports) != EXPECTED_HANDLES:
        print('HANDLE COUNT MISMATCH', len(reports), EXPECTED_HANDLES)
        ok = False
    for r in reports:
        if not (r.get('disposed') is True and r.get('idempotent') is True and r.get('rootInScene') is False):
            print('HANDLE DISPOSE MISMATCH', r)
            ok = False
    libd = disp.get('libDispose') or {}
    dr = (libd.get('stats') or {}).get('disposedResources') or {}
    if not (disp.get('allDisposed') and disp.get('allIdempotent') and libd.get('first') is True and libd.get('second') is False
            and libd.get('isDisposed') is True and libd.get('liveCount') == 0):
        print('DISPOSE FLAGS FAIL', disp.get('allDisposed'), disp.get('allIdempotent'), libd.get('first'), libd.get('second'), libd.get('isDisposed'), libd.get('liveCount'))
        ok = False
    if not (dr.get('geometries', 0) > 0 and dr.get('materials', 0) > 0 and dr.get('textures', 0) > 0 and dr.get('skeletons', 0) >= 3):
        print('DISPOSED RESOURCES MISSING', dr)
        ok = False
    res = disp.get('resources') or {}
    before = res.get('before') or {}
    after = res.get('after') or {}
    if not (before.get('geometries', 0) > 0 and after.get('geometries', 99) < before.get('geometries', 0)
            and after.get('textures', 99) < before.get('textures', 0)):
        print('RENDERER MEMORY NOT RELEASED', before, after)
        ok = False
    if disp.get('leftoverMeshes') != 0 or disp.get('renderOk') is not True:
        print('LEFTOVER MESHES / RENDER FAIL', disp.get('leftoverMeshes'), disp.get('renderOk'))
        ok = False

    if args.out:
        with open(args.out, 'w', encoding='utf-8') as f:
            json.dump({'info': info, 'checks': checks, 'stats': post.get('stats'),
                       'dispose': {'reports': reports, 'libDispose': libd, 'resources': res,
                                   'leftoverMeshes': disp.get('leftoverMeshes'), 'renderOk': disp.get('renderOk')},
                       'errors': errors}, f, ensure_ascii=False, indent=1)
    print('SMOKE ' + ('OK' if ok else 'FAIL'))
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
