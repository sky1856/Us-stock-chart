#!/usr/bin/env python3
"""합성 렌더타깃(FBO) 완결성 검증·기본 렌더 폴백 테스트 — qa/rt_fallback_test.html.

  python3 qa/rt_fallback_test.py

검증: HalfFloat 합성 타깃이 FRAMEBUFFER_INCOMPLETE 인 환경에서 예외를 기다리지 않고
즉시 블룸 없는 기본 renderer.render(scene, camera) 경로로 내려가는지, webglcontextrestored 때
재확인하는지(복구 시 블룸 복귀·재불완전 시 다시 폴백), 정상 FBO 에서는 블룸이 유지되는지,
그리고 합성 타깃 1·2 는 COMPLETE 라도 UnrealBloomPass 내부 RT(renderTargetBright · renderTargetsHorizontal[] ·
renderTargetsVertical[])만 INCOMPLETE 이면 기본 렌더로 폴백되는지(⑤⑥⑦).
"""
import functools
import http.server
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
    srv, port = start_server()
    errors = []
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'])
        ctx = b.new_context(viewport={'width': 900, 'height': 700})
        pg = ctx.new_page()
        pg.set_default_timeout(90000)
        pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:400]))
        pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:400]) if m.type == 'error' else None)
        pg.goto(f'http://127.0.0.1:{port}/medieval-guild/qa/rt_fallback_test.html', wait_until='load', timeout=90000)
        pg.wait_for_function('window.__RT && window.__RT.done', timeout=120000)
        data = pg.evaluate('window.__RT')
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
    raise SystemExit(main())
