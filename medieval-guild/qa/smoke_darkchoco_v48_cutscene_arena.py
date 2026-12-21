#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.8 — 3D 컷신 카메라 감독 + 보스 아레나 금빛 마법진 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v48_cutscene_arena.py \
      [--shot /workspace/downloads/darkchoco-v48-cutscene-arena.png] [--out report.json]

qa/v48_cutscene_arena_preview.html 을 실제 three.js r147 WebGL2 (Playwright · SwiftShader)로 열어
  · 컷신 azgoras_entrance t=4.6s — cubic 로우앵글 푸시인 · 셰이크 · 자막 2(아즈고라스) DOM 일치 · controls 잠금
  · 보스 아레나: 금빛 방사형 마법진 + 회전 룬 링(abyss_avatar · phase 2) + 붉은 보스 웨이브 링 (실제 드로우콜 3)
              + 타겟 하이라이트 링 3개 (각 드로우콜 1)
을 1920×1080 한 장으로 렌더·저장하고 다음을 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · WebGL2 · THREE r147
  · 페이지 내 체크(컷신 자세·시선·자막·스킵 복원·자연 종료·아레나 유니폼·드로우콜 계수·화소 기여 금빛/붉은/어두운 석판)
  · disposeAll: 아레나(3/3) · 하이라이트 3개(1/1) · 감독 각각 1회 해제 · 멱등 · 잔여 메시 0 · 카메라/controls 복원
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
PAGE = '/medieval-guild/qa/v48_cutscene_arena_preview.html'
SHOT_NAME = 'darkchoco-v48-cutscene-arena.png'
EXPECTED_HANDLES = 4  # boss_arena 1 + target_highlight_ring 3 (cutscene_director 포함 5)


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
    ap.add_argument('--timeout', type=float, default=150)
    args = ap.parse_args()

    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    errors = []
    with sync_playwright() as p:
        browser, pg = open_page(p, base, errors)
        pg.wait_for_function('window.__V48 && (window.__V48.ready || window.__V48.error)', timeout=args.timeout * 1000, polling=100)
        err = pg.evaluate('window.__V48.error')
        if err:
            print('BOOT ERROR:', str(err)[:4000])
            browser.close()
            srv.shutdown()
            return 1

        info = pg.evaluate('window.__V48.info')
        print('INFO ' + json.dumps(info, ensure_ascii=False))

        os.makedirs(os.path.dirname(os.path.abspath(args.shot)), exist_ok=True)
        pg.screenshot(path=args.shot, timeout=60000)
        print('SHOT %s %d' % (args.shot, os.path.getsize(args.shot)))

        post = pg.evaluate('window.__V48.postChecks()')
        post_stats = post.get('stats') or {}
        print('POST ' + json.dumps(post_stats.get('post') or post_stats, ensure_ascii=False))

        disp = pg.evaluate('window.__V48.disposeAll()')
        gl_after = pg.evaluate('window.__V48.probeGL()')
        browser.close()
    srv.shutdown()

    checks = post.get('checks') or []
    passed = sum(1 for c in checks if c['ok'])
    for c in checks:
        print(('PASS ' if c['ok'] else 'FAIL ') + c['name'] + (('  [' + str(c['detail']) + ']') if c.get('detail') else ''))
    print('PREVIEW CHECKS %d/%d' % (passed, len(checks)))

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
    if len(reports) != EXPECTED_HANDLES + 1:
        print('HANDLE COUNT MISMATCH', len(reports), EXPECTED_HANDLES + 1)
        ok = False
    for r in reports:
        rep = r.get('report') or {}
        st = r.get('stats') or {}
        cond = (rep.get('disposed') is True
                and r.get('children') == 0
                and r.get('isDisposed') is True
                and r.get('secondIdentical') is True)
        if r.get('kind') == 'cutscene_director':
            cond = cond and rep.get('sequences') == 4
        else:
            cond = cond and rep.get('geometries') == st.get('createdGeometries') and rep.get('materials') == st.get('createdMaterials')
        if not cond:
            print('DISPOSE MISMATCH', r.get('kind'), rep, st, r.get('children'), r.get('secondIdentical'))
            ok = False
    if disp.get('leftoverArenaMeshes') != 0 or disp.get('leftoverHighlightMeshes') != 0:
        print('LEFTOVER MESHES', disp.get('leftoverArenaMeshes'), disp.get('leftoverHighlightMeshes'))
        ok = False
    if not disp.get('allDisposed') or not disp.get('allIdempotent'):
        print('DISPOSE IDEMPOTENCY FAIL', disp.get('allDisposed'), disp.get('allIdempotent'))
        ok = False
    if not disp.get('cameraRestoredAfterDispose'):
        print('CAMERA/CONTROLS NOT RESTORED AFTER DISPOSE')
        ok = False
    if not disp.get('renderOk'):
        print('RENDER AFTER DISPOSE FAILED')
        ok = False
    print('DISPOSE ' + json.dumps({'handles': len(reports), 'allDisposed': disp.get('allDisposed'), 'allIdempotent': disp.get('allIdempotent'),
                                    'leftoverArenaMeshes': disp.get('leftoverArenaMeshes'), 'leftoverHighlightMeshes': disp.get('leftoverHighlightMeshes'),
                                    'cameraRestoredAfterDispose': disp.get('cameraRestoredAfterDispose')}, ensure_ascii=False))

    if args.out:
        with open(args.out, 'w', encoding='utf-8') as f:
            json.dump({'info': info, 'post': post_stats.get('post') or post_stats, 'checks': checks,
                       'dispose': {'handles': len(reports), 'allDisposed': disp.get('allDisposed'), 'allIdempotent': disp.get('allIdempotent'),
                                   'leftoverArenaMeshes': disp.get('leftoverArenaMeshes'), 'leftoverHighlightMeshes': disp.get('leftoverHighlightMeshes'),
                                   'cameraRestoredAfterDispose': disp.get('cameraRestoredAfterDispose')},
                       'errors': errors}, f, ensure_ascii=False, indent=1)
    print('SMOKE ' + ('OK' if ok else 'FAIL'))
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
