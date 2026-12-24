#!/usr/bin/env python3
"""ASTRA GPU 화질 패스 v92 — 실제 Three.js r169 / WebGL2 브라우저 통합 픽스처 러너.

사용:
    python3 medieval-guild/qa/run_astra_gpu_passes_v92_browser.py

  · medieval-guild 폴더를 로컬 HTTP 로 제공하고 qa/astra_gpu_passes_v92_three_fixture.html 을 연다.
  · 실제 vendored three.module.min.js + EffectComposer(RenderPass·OutputPass) 로
    darkchoco_astra_gpu_passes_v92.mjs 를 구동한다(G-buffer → AO/Volume/SSR → 합성 패스 → 톤매핑).
  · 문서 본문의 `PASS <n> checks` 를 확인해 0/1 종료코드를 돌려준다.
"""
import functools
import http.server
import os
import socketserver
import sys
import threading

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..'))
FIXTURE = '/qa/astra_gpu_passes_v92_three_fixture.html'


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def main():
    from playwright.sync_api import sync_playwright
    handler = functools.partial(QuietHandler, directory=ROOT)
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), handler)
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    errors = []
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=[
                '--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader',
                '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
            ])
            pg = b.new_page(viewport={'width': 800, 'height': 600})
            pg.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
            pg.goto('http://127.0.0.1:%d%s' % (port, FIXTURE))
            pg.wait_for_function('window.__ASTRA92_FIXTURE__', timeout=30000)
            res = pg.evaluate('window.__ASTRA92_FIXTURE__')
            text = pg.inner_text('#out')
            b.close()
    finally:
        srv.shutdown()
    print(text)
    if errors:
        print('\n'.join(errors[:5]))
    ok = bool(res and res.get('ok') is True and 'PASS' in text)
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
