#!/usr/bin/env python3
"""《다크 솔트》 1막 던전 실사 PBR·소품 모듈 v4.5 — Playwright WebGL 스모크 1컷.

  python3 medieval-guild/qa/smoke_dungeon_realistic_v45.py \
      [--shot /workspace/downloads/dungeon-realistic-v45-preview.png]

qa/dungeon_realistic_v45.html 을 열어 카타콤(좌)·보스 성소(우)를 실제 WebGL(three r169)로
렌더한 한 장을 저장하고, 콘솔 에러 0 · 빌더 stats · dispose() 1회 해제를 확인한다.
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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--shot', default='')
    ap.add_argument('--width', type=int, default=1920)
    ap.add_argument('--height', type=int, default=800)
    args = ap.parse_args()
    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    errors = []
    console_errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = browser.new_context(viewport={'width': args.width, 'height': args.height}, device_scale_factor=1)
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:600]))
        page.on('console', lambda m: console_errors.append(m.text[:600]) if m.type == 'error' else None)
        page.goto(f'{base}/medieval-guild/qa/dungeon_realistic_v45.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__V45 && (window.__V45.ready || window.__V45.error)', timeout=180000, polling=100)
        err = page.evaluate('window.__V45.error')
        if err:
            print('BOOT ERROR:', err[:2000])
            browser.close()
            return 1
        info = page.evaluate('window.__V45.info')
        print('INFO', json.dumps(info, ensure_ascii=False))
        if args.shot:
            os.makedirs(os.path.dirname(args.shot), exist_ok=True)
            page.screenshot(path=args.shot, timeout=60000)
            print('SHOT', args.shot, os.path.getsize(args.shot))
        disp = page.evaluate('window.__V45.disposeBoth()')
        print('DISPOSE', json.dumps(disp, ensure_ascii=False))
        browser.close()
    srv.shutdown()
    ok = True
    if errors:
        print('PAGE ERRORS:', errors)
        ok = False
    if console_errors:
        print('CONSOLE ERRORS:', console_errors)
        ok = False
    c = disp['catacomb']
    s = disp['sanctum']
    if not (c['disposed'] and s['disposed'] and c['geometries'] == info['catacomb']['stats']['geometries']
            and c['materials'] == info['catacomb']['stats']['materials'] and c['textures'] == info['catacomb']['stats']['textures']
            and s['geometries'] == info['sanctum']['stats']['geometries'] and s['materials'] == info['sanctum']['stats']['materials']
            and s['textures'] == info['sanctum']['stats']['textures'] and disp['catGroupChildren'] == 0 and disp['sncGroupChildren'] == 0):
        print('DISPOSE MISMATCH')
        ok = False
    if info.get('glError') not in (0, None):
        print('GL ERROR', info.get('glError'))
        ok = False
    print('SMOKE', 'OK' if ok else 'FAIL')
    return 0 if ok else 1


if __name__ == '__main__':
    raise SystemExit(main())
