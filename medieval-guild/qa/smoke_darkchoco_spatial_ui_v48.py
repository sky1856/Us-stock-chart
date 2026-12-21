#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.8 — 1드로우콜 GPU 데미지 아틀라스 · 3D 거리 마커 · 미니맵 레이더 Playwright WebGL2 실렌더 스모크.

  python3 medieval-guild/qa/smoke_darkchoco_spatial_ui_v48.py \
      [--shot /workspace/downloads/darkchoco-v48-spatial-ui.png] [--out report.json]

qa/spatial_ui_v48_preview.html 을 실제 three.js r147 WebGL2 (Playwright · SwiftShader)로 열어
  · 8×8 512px 한글/숫자/크리티컬 아이콘 아틀라스 1장 + InstancedBufferGeometry 1메시(1드로우콜)
    — 쇼케이스 10종(일반·치명타·회복·막기·면역·출혈·화상·빙결·기절·회피) 활성 슬롯 + 포물선·탄성 펀치·페이드
  · 10,000발 스트레스(256 링버퍼 상한 · 오버플로 0 · 만료 후 누수 0) · 600프레임 스텝 속성 업로드 0
  · 3D 거리 마커(대장간 25m 등) 안전영역 클램프·방향 화살표 · 콤팩트 프리셋
  · 10Hz 미니맵 레이더(블립 18 · 종류별 묶음 fill) — 1920×1080 한 장 + iPhone UA 390×844 한 장
을 렌더·저장하고 다음을 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 링크 성공 · WebGL2 · THREE r147
  · 페이지 내 체크 전부 PASS · dispose 멱등 · 잔여 GL 에러 0
"""
import argparse
import functools
import http.server
import json
import os
import socketserver
import struct
import sys
import threading

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
PAGE = '/medieval-guild/qa/spatial_ui_v48_preview.html'
IPHONE_UA = ('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 '
             '(KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1')


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def start_server():
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=REPO))
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def png_dims(path):
    with open(path, 'rb') as f:
        head = f.read(24)
    if head[:8] != b'\x89PNG\r\n\x1a\n':
        return None
    return struct.unpack('>II', head[16:24])


def launch(p):
    return p.chromium.launch(
        executable_path=CHROME,
        args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl',
              '--ignore-gpu-blocklist', '--disable-dev-shm-usage', '--disable-gpu-watchdog'],
    )


def run_page(browser, base, vp, ua, shot, timeout, tag):
    ctx = browser.new_context(viewport=vp, device_scale_factor=1, user_agent=ua) if ua else browser.new_context(viewport=vp, device_scale_factor=1)
    pg = ctx.new_page()
    errors = []
    pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:800]))
    pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:800]) if m.type == 'error' else None)
    pg.goto(base + PAGE, wait_until='load', timeout=120000)
    pg.wait_for_function('window.__S48 && (window.__S48.ready || window.__S48.error)', timeout=timeout * 1000, polling=100)
    err = pg.evaluate('window.__S48.error')
    if err:
        print('[' + tag + '] BOOT ERROR:', str(err)[:4000])
        ctx.close()
        return {'ok': False, 'errors': errors}
    info = pg.evaluate('window.__S48.info')
    print('[' + tag + '] INFO ' + json.dumps(info, ensure_ascii=False))
    os.makedirs(os.path.dirname(os.path.abspath(shot)), exist_ok=True)
    pg.screenshot(path=shot, timeout=60000)
    dims = png_dims(shot)
    print('[' + tag + '] SHOT %s %d dims=%s' % (shot, os.path.getsize(shot), dims))
    dim_ok = dims == (vp['width'], vp['height'])
    if not dim_ok:
        print('[' + tag + '] SHOT DIM MISMATCH', dims)
    post = pg.evaluate('window.__S48.postChecks()')
    checks = post.get('checks') or []
    for c in checks:
        print(('[' + tag + '] ' + ('PASS ' if c['ok'] else 'FAIL ')) + c['name'] + (('  [' + str(c['detail']) + ']') if c.get('detail') else ''))
    passed = sum(1 for c in checks if c['ok'])
    print('[' + tag + '] PREVIEW CHECKS %d/%d · page errors %d' % (passed, len(checks), len(errors)))
    for e in errors:
        print('[' + tag + '] ERROR ' + e)
    ok = bool(checks) and passed == len(checks) and len(errors) == 0 and dim_ok
    ctx.close()
    return {'ok': ok, 'passed': passed, 'total': len(checks), 'errors': errors, 'dims': dims, 'info': info}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--shot', default='/workspace/downloads/darkchoco-v48-spatial-ui.png')
    ap.add_argument('--mobile-shot', default='/workspace/downloads/darkchoco-v48-spatial-ui-mobile.png')
    ap.add_argument('--out', default='')
    ap.add_argument('--timeout', type=float, default=180)
    ap.add_argument('--no-mobile', action='store_true')
    args = ap.parse_args()

    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    results = {}
    with sync_playwright() as p:
        browser = launch(p)
        results['desktop'] = run_page(browser, base, {'width': 1920, 'height': 1080}, None, args.shot, args.timeout, '1920')
        if not args.no_mobile:
            results['mobile'] = run_page(browser, base, {'width': 390, 'height': 844}, IPHONE_UA, args.mobile_shot, args.timeout, '390')
        browser.close()
    srv.shutdown()

    ok = all(r['ok'] for r in results.values())
    print('\nSMOKE ' + ('PASS' if ok else 'FAIL') + ' — ' + ', '.join('%s %d/%d errors=%d' % (k, v.get('passed', 0), v.get('total', 0), len(v.get('errors', []))) for k, v in results.items()))
    if args.out:
        with open(args.out, 'w', encoding='utf-8') as f:
            json.dump({'ok': ok, 'results': results}, f, ensure_ascii=False, indent=1)
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
