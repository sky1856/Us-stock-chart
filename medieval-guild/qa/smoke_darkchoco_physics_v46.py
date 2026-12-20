#!/usr/bin/env python3
"""darkchoco_physics_v46 미리보기 스모크 — qa/physics_v46_preview.html (1920×1080, Playwright).

  python3 qa/smoke_darkchoco_physics_v46.py [--shots-dir /workspace/downloads]

페이지 안에서 실제 모듈(darkchoco_physics_v46.js)로 4가지 시뮬레이션(슬라이딩 궤적·드롭 포물선 바운스·
질량 넉백·스프링 스웨이/Verlet 망토)을 돌려 window.__P46.checks 를 모은다.
모든 체크 PASS + 콘솔 에러 0 이면 1컷(darkchoco-physics-v46-preview.png)을 저장하고 0으로 종료한다.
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

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))  # work/gh-darkchoco-physics-v46
PAGE = '/medieval-guild/qa/physics_v46_preview.html'
SHOT_NAME = 'darkchoco-physics-v46-preview.png'


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def start_server():
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=REPO))
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--shots-dir', default='/workspace/downloads')
    ap.add_argument('--out', default='')
    args = ap.parse_args()

    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        bctx = browser.new_context(viewport={'width': 1920, 'height': 1080}, device_scale_factor=1)
        pg = bctx.new_page()
        pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:600]))
        pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:600]) if m.type == 'error' else None)
        pg.goto(base + PAGE, wait_until='load', timeout=60000)
        pg.wait_for_function('window.__P46 && (window.__P46.ready || window.__P46.error)', timeout=60000)
        err = pg.evaluate('window.__P46.error')
        if err:
            print('BOOT ERROR:', err[:1500])
            browser.close()
            return 1
        res = pg.evaluate('({ checks: window.__P46.checks, stats: window.__P46.stats })')
        checks = res['checks']
        stats = res['stats']
        passed = sum(1 for c in checks if c['ok'])
        for c in checks:
            print(('PASS ' if c['ok'] else 'FAIL ') + c['name'] + (('  [' + str(c['detail']) + ']') if c.get('detail') else ''))
        print('PREVIEW CHECKS %d/%d' % (passed, len(checks)))
        print('STATS ' + json.dumps(stats, ensure_ascii=False))
        os.makedirs(args.shots_dir, exist_ok=True)
        shot = os.path.join(args.shots_dir, SHOT_NAME)
        pg.screenshot(path=shot, timeout=30000)
        print('SHOT ' + shot)
        if args.out:
            with open(args.out, 'w', encoding='utf-8') as f:
                json.dump({'checks': checks, 'stats': stats}, f, ensure_ascii=False, indent=1)
        browser.close()
    srv.shutdown()
    if errors:
        print('CONSOLE/PAGE ERRORS:')
        for e in errors:
            print('  ' + e)
        return 1
    if passed != len(checks) or not len(checks):
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
