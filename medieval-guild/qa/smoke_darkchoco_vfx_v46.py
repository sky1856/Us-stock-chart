#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.6 자체 화염·오라 셰이더 — Playwright WebGL 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_vfx_v46.py \
      [--shot /workspace/downloads/darkchoco-vfx-v46-preview.png]

qa/darkchoco_vfx_v46_preview.html 을 열어 실제 WebGL(three r169)로
화염 4종(횃불·화로·모닥불·무기) + 오라 5종(화염·냉기·비전·암흑·성스러움)을
한 장(1920×1080)으로 렌더·저장하고, 다음을 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 컴파일 에러 0
  · 실제 일렁임(flickerDiff > 0.5): 화로 영역 픽셀이 두 시점에 달라짐
  · 캐릭터 비가림(maxHeadDiff <= 1.5): 오라 on/off 시 머리(얼굴) 픽셀 차이 거의 0
  · dispose() 각 자원 1회 해제(통계와 일치) · 멱등 · group 비움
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

FLICKER_MIN = 0.5
HEAD_DIFF_MAX = 1.5
CELL_LUMA_MIN = 0.15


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
    ap.add_argument('--height', type=int, default=1080)
    args = ap.parse_args()
    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    errors = []
    console_errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = browser.new_context(viewport={'width': args.width, 'height': args.height}, device_scale_factor=1)
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:800]))
        page.on('console', lambda m: console_errors.append(m.text[:800]) if m.type == 'error' else None)
        page.goto(f'{base}/medieval-guild/qa/darkchoco_vfx_v46_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__V46 && (window.__V46.ready || window.__V46.error)', timeout=180000, polling=100)
        err = page.evaluate('window.__V46.error')
        if err:
            print('BOOT ERROR:', err[:3000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__V46.info')
        print('INFO', json.dumps(info, ensure_ascii=False))
        if args.shot:
            os.makedirs(os.path.dirname(os.path.abspath(args.shot)), exist_ok=True)
            page.screenshot(path=args.shot, timeout=60000)
            print('SHOT', args.shot, os.path.getsize(args.shot))
        disp = page.evaluate('window.__V46.disposeAll()')
        browser.close()
    srv.shutdown()

    ok = True
    if errors:
        print('PAGE ERRORS:', errors)
        ok = False
    if console_errors:
        print('CONSOLE ERRORS:', console_errors)
        ok = False
    if info.get('glError') not in (0, None):
        print('GL ERROR', info.get('glError'))
        ok = False
    if info.get('programErrors', 0) != 0:
        print('SHADER PROGRAM ERRORS', info.get('programErrors'))
        ok = False
    if not info.get('webgl2'):
        print('NOT WEBGL2')
        ok = False
    if info.get('flickerDiff') is None or info['flickerDiff'] < FLICKER_MIN:
        print('FLICKER TOO LOW', info.get('flickerDiff'))
        ok = False
    if info.get('maxHeadDiff') is None or info['maxHeadDiff'] > HEAD_DIFF_MAX:
        print('AURA COVERS CHARACTER HEAD', info.get('occlusion'))
        ok = False
    luma = info.get('cellLuma') or []
    if len(luma) != 10 or min(luma) < CELL_LUMA_MIN:
        print('CELL TOO DARK', luma)
        ok = False

    # dispose: 핸들 10개(화염 5 + 오라 5) 각각 통계와 일치·1회·멱등
    handles = info.get('handles') or []
    reports = disp.get('reports') or []
    if len(handles) != 10 or len(reports) != 10:
        print('HANDLE COUNT MISMATCH', len(handles), len(reports))
        ok = False
    for h, r in zip(handles, reports):
        rep = r.get('report') or {}
        st = h.get('stats') or {}
        if not (rep.get('disposed') and rep.get('geometries') == st.get('geometries') and rep.get('materials') == st.get('materials')
                and r.get('children') == 0 and r.get('isDisposed')):
            print('DISPOSE MISMATCH', h.get('kind'), h.get('style') or h.get('element'), rep, st, r.get('children'))
            ok = False
    if not disp.get('secondIdentical') or not disp.get('allDisposed'):
        print('DISPOSE IDEMPOTENCY FAIL', disp.get('secondIdentical'), disp.get('allDisposed'))
        ok = False
    print('DISPOSE', json.dumps({'handles': len(reports), 'secondIdentical': disp.get('secondIdentical'), 'allDisposed': disp.get('allDisposed')}, ensure_ascii=False))
    print('SMOKE', 'OK' if ok else 'FAIL')
    return 0 if ok else 1


if __name__ == '__main__':
    raise SystemExit(main())
