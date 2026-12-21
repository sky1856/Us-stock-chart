#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.8 — 통합 프레임 오케스트레이터·프리로드 매니저 Playwright WebGL2 실렌더 스모크.

  python3 medieval-guild/qa/smoke_darkchoco_coordinator_v48.py \
      [--shot /workspace/downloads/darkchoco-v48-coordinator.png] [--out report.json]

qa/coordinator_v48_preview.html 을 실제 three.js r147 WebGL2 (Playwright · SwiftShader)로 열어
  · ① 프리로드 매니저: 진행률 0→100 콜백 · 우선순위 큐 · dedup 1회 병합 · 지수 백오프 재시도 후 성공 · 폴백 · 40MiB 예산 LRU 언로드 2건
  · ② 프레임 오케스트레이터: 6개 서브시스템 고정 우선순위 실행 · 히트스톱 animDt/cameraDt 분배(전체 3프레임 + 부분 동결 프레임)
    · 서브시스템 p95 프로파일러 · p95 예산 초과 → 자동 티어 다운스케일 1회(high→medium) · 회복 후 추가 강등 0
    · 씬 전환 village→field→catacomb→boss · disposeZone 일회성 핸들 21개 정리 · leak 0 · dispose 멱등
를 1920×1080 한 장으로 렌더·저장하고 다음을 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · WebGL2 · THREE r147 · 페이지 내 체크 전부 PASS · draw call > 0
  · iPhone UA 390×844 컨텍스트: ios 프로파일(예산 22ms) 자동 감지 · 페이지 체크 전부 PASS · 에러 0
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
PAGE = '/medieval-guild/qa/coordinator_v48_preview.html'
SHOT_NAME = 'darkchoco-v48-coordinator.png'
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


def run_page(browser, base, vp, ua, shot, timeout, tag, expect_device, expect_budget):
    ctx = browser.new_context(viewport=vp, device_scale_factor=1, user_agent=ua) if ua else browser.new_context(viewport=vp, device_scale_factor=1)
    pg = ctx.new_page()
    errors = []
    pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:800]))
    pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:800]) if m.type == 'error' else None)
    pg.goto(base + PAGE, wait_until='load', timeout=120000)
    pg.wait_for_function('window.__C48 && (window.__C48.ready || window.__C48.error)', timeout=timeout * 1000, polling=100)
    err = pg.evaluate('window.__C48.error')
    if err:
        print('[' + tag + '] BOOT ERROR:', str(err)[:4000])
        ctx.close()
        return {'ok': False, 'errors': errors, 'passed': 0, 'total': 0}
    data = pg.evaluate('({ info: window.__C48.info, checks: window.__C48.checks, stats: window.__C48.stats, glError: window.__C48.glError })')
    info = data.get('info') or {}
    checks = data.get('checks') or []
    gl_error = data.get('glError')
    print('[' + tag + '] INFO ' + json.dumps({k: v for k, v in info.items() if k not in ('profile', 'zoneStats', 'preload', 'hitLog')}, ensure_ascii=False))
    print('[' + tag + '] DEVICE %s · budget %s ms · tier %s · frames %s · draws %s · glError %s' % (
        info.get('device'), info.get('frameBudgetMs'), info.get('tierName'), info.get('frameIndex'),
        info.get('draws'), gl_error))
    for c in checks:
        print(('[' + tag + '] ' + ('PASS ' if c.get('ok') else 'FAIL ')) + str(c.get('name')) + (('  [' + str(c.get('detail')) + ']') if c.get('detail') else ''))

    dim_ok = True
    dims = None
    if shot:
        os.makedirs(os.path.dirname(os.path.abspath(shot)), exist_ok=True)
        pg.screenshot(path=shot, timeout=60000)
        dims = png_dims(shot)
        print('[' + tag + '] SHOT %s %d bytes dims=%s' % (shot, os.path.getsize(shot), dims))
        dim_ok = dims == (vp['width'], vp['height'])
        if not dim_ok:
            print('[' + tag + '] SHOT DIM MISMATCH', dims)

    passed = sum(1 for c in checks if c.get('ok'))
    ctx.close()

    extra_ok = True
    if expect_device:
        if info.get('device') != expect_device or info.get('frameBudgetMs') != expect_budget:
            extra_ok = False
            print('[' + tag + '] DEVICE PROFILE MISMATCH — want %s/%s got %s/%s' % (expect_device, expect_budget, info.get('device'), info.get('frameBudgetMs')))
    if gl_error != 0:
        extra_ok = False
    print('[' + tag + '] CHECKS %d/%d · page errors %d · glError %s' % (passed, len(checks), len(errors), gl_error))
    for e in errors:
        print('[' + tag + '] ERROR ' + e)
    ok = bool(checks) and passed == len(checks) and len(errors) == 0 and dim_ok and extra_ok and len(errors) == 0
    return {'ok': ok, 'passed': passed, 'total': len(checks), 'errors': errors, 'dims': dims, 'info': info}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--shot', default='/workspace/downloads/' + SHOT_NAME)
    ap.add_argument('--out', default='')
    ap.add_argument('--timeout', type=float, default=180)
    ap.add_argument('--no-mobile', action='store_true')
    args = ap.parse_args()

    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    results = {}
    with sync_playwright() as p:
        browser = launch(p)
        results['desktop'] = run_page(browser, base, {'width': 1920, 'height': 1080}, None, args.shot, args.timeout, '1920', 'desktop', 16.7)
        if not args.no_mobile:
            results['mobile'] = run_page(browser, base, {'width': 390, 'height': 844}, IPHONE_UA, None, args.timeout, '390', 'ios', 22.0)
        browser.close()
    srv.shutdown()

    ok = all(r['ok'] for r in results.values())
    print('\nSMOKE ' + ('PASS' if ok else 'FAIL') + ' — ' + ', '.join(
        '%s %d/%d errors=%d' % (k, v.get('passed', 0), v.get('total', 0), len(v.get('errors', []))) for k, v in results.items()))
    if args.out:
        with open(args.out, 'w', encoding='utf-8') as f:
            json.dump({'ok': ok, 'results': results}, f, ensure_ascii=False, indent=1)
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
