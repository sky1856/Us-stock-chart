#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.8 — 타격감·프레넬·캐시 통합 모듈 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_combat_feel_v48.py \
      [--shot /workspace/downloads/darkchoco-v48-combat-feel.png] [--out report.json]

qa/combat_feel_v48_preview.html 을 실제 three.js r147 WebGL2 (Playwright · SwiftShader)로 열어
  · 히어로(1280×720): 크리티컬 타격 순간 — 히트스톱(anim/particle 0ms) 중 카메라 마이크로 쉐이크 진행
    + 피격 프레넬 플래시(흰/붉은) + 정예(보라)·빙결(푸른)·축복(금빛) 림
  · 사망 임펄스(640×360): 넉백 슬라이드 + 쓰러짐(토플) + 축소·침강 페이드 중간 프레임
  · 머터리얼 캐시(640×360): 반복 스폰 300회 → 공유 재질 4·지오메트리 3 인스턴스로 18명 표시
  · 프레넬 상태 비교(480×360 × 4): BEFORE(미패치) → AFTER(패치) — hit · frost · blessing · elite
을 1920×1080 한 장으로 렌더·저장하고 다음을 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 컴파일 에러 0 · WebGL2 · THREE r147
  · 페이지 내 체크(히트스톱 분리·쉐이크·프레넬 uniform on/off 픽셀 기여·사망 임펄스 진행·캐시 히트율·셀 밝기)
  · postChecks: 동결 해제 후 애니 재개 · 넉백 이동 · 쉐이크 수렴 · 플래시 만료 · 사망 임펄스 완료·분리 · 정예 무한 오라
  · disposeAll: 프레넬 뱅크 8개 unpatch·uniform 0·멱등 · 캐시 각 1회 해제·멱등 · 사망 임펄스·코어·넉백 풀 해제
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
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
PAGE = '/medieval-guild/qa/combat_feel_v48_preview.html'
SHOT_NAME = 'darkchoco-v48-combat-feel.png'
EXPECTED_BANKS = 8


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
    ap.add_argument('--shot', default='/workspace/downloads/' + SHOT_NAME)
    ap.add_argument('--out', default='')
    ap.add_argument('--timeout', type=float, default=180)
    args = ap.parse_args()

    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path=CHROME,
            args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl',
                  '--ignore-gpu-blocklist', '--disable-dev-shm-usage'],
        )
        bctx = browser.new_context(viewport={'width': 1920, 'height': 1080}, device_scale_factor=1)
        pg = bctx.new_page()
        pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:800]))
        pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:800]) if m.type == 'error' else None)
        pg.goto(base + PAGE, wait_until='load', timeout=120000)
        pg.wait_for_function('window.__CF48 && (window.__CF48.ready || window.__CF48.error)', timeout=args.timeout * 1000, polling=100)
        err = pg.evaluate('window.__CF48.error')
        if err:
            print('BOOT ERROR:', str(err)[:4000])
            browser.close()
            srv.shutdown()
            return 1

        info = pg.evaluate('window.__CF48.info')
        print('INFO ' + json.dumps(info, ensure_ascii=False))

        os.makedirs(os.path.dirname(os.path.abspath(args.shot)), exist_ok=True)
        pg.screenshot(path=args.shot, timeout=60000)
        print('SHOT %s %d' % (args.shot, os.path.getsize(args.shot)))

        post = pg.evaluate('window.__CF48.postChecks()')
        post_stats = post.get('stats') or {}
        print('POST ' + json.dumps(post_stats.get('post') or post_stats, ensure_ascii=False))

        disp = pg.evaluate('window.__CF48.disposeAll()')
        gl_after = pg.evaluate('window.__CF48.probeGL()')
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
    if len(reports) != EXPECTED_BANKS:
        print('BANK COUNT MISMATCH', len(reports), EXPECTED_BANKS)
        ok = False
    for r in reports:
        cond = (r.get('remainingAfter') == 0 and r.get('secondIdentical') is True and r.get('isDisposed') is True
                and r.get('uniformZero') is True and r.get('patchedBefore', 0) >= 5)
        if not cond:
            print('DISPOSE MISMATCH', r)
            ok = False
    if not disp.get('allDisposed') or not disp.get('allIdempotent') or not disp.get('allUnifZero'):
        print('DISPOSE IDEMPOTENCY FAIL', disp.get('allDisposed'), disp.get('allIdempotent'), disp.get('allUnifZero'))
        ok = False
    cache = disp.get('cache') or {}
    if not (cache.get('idempotent') is True and cache.get('materials') == 4 and cache.get('geometries') == 3 and cache.get('counts') == {'materials': 0, 'geometries': 0}):
        print('CACHE DISPOSE FAIL', cache)
        ok = False
    death = disp.get('death') or {}
    if not (death.get('idempotent') is True and death.get('activeAfter') == 0):
        print('DEATH DISPOSE FAIL', death)
        ok = False
    print('DISPOSE ' + json.dumps({'banks': len(reports), 'allDisposed': disp.get('allDisposed'), 'allIdempotent': disp.get('allIdempotent'),
                                   'cache': cache, 'death': death}, ensure_ascii=False))

    if args.out:
        with open(args.out, 'w', encoding='utf-8') as f:
            json.dump({'info': info, 'post': post_stats.get('post') or post_stats, 'checks': checks,
                       'dispose': {'banks': len(reports), 'allDisposed': disp.get('allDisposed'), 'allIdempotent': disp.get('allIdempotent'),
                                   'cache': cache, 'death': death},
                       'errors': errors}, f, ensure_ascii=False, indent=1)
    print('SMOKE ' + ('OK' if ok else 'FAIL'))
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
