#!/usr/bin/env python3
"""초코 여신 GLB dispose/ready 경량 회귀 QA — qa/town_goddess_glb_test.html.

  python3 qa/town_goddess_glb_test.py

스크린샷·렌더 없이 텍스트 판정만 수행한다. GLTFLoader는 qa/town_goddess_gltf_stub.js로 대체한다.
"""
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
    srv, port = start_server()
    errors = []
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = b.new_context(viewport={'width': 800, 'height': 600})
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:400]))
        pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:400]) if m.type == 'error' else None)
        pg.goto(f'http://127.0.0.1:{port}/medieval-guild/qa/town_goddess_glb_test.html', wait_until='load', timeout=60000)
        pg.wait_for_function('window.__TG && window.__TG.done', timeout=60000)
        data = pg.evaluate('window.__TG')
        b.close()
    srv.shutdown()
    for r in data.get('results', []):
        print(('PASS  ' if r.get('ok') else 'FAIL  ') + r.get('name', '') + ((' — ' + r['detail']) if r.get('detail') else ''))
    print(data.get('report', 'NO REPORT'))
    for e in errors:
        print('ERR ' + e)
    ok = bool(data.get('results')) and all(r.get('ok') for r in data['results']) and not errors
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
