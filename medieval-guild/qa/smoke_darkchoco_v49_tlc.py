#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.9 1탄 — 지형 4채널 스플래팅 · 동적 포인트 라이트 풀 · 스킨드 천 체인 통합 모듈 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v49_tlc.py \
      [--shot /workspace/downloads/darkchoco-v49-terrain-lights-cloth.png] [--out report.json]

qa/terrain_lights_cloth_v49_preview.html 을 실제 three.js r147 WebGL2 (Playwright · SwiftShader)로 열어
  · 좌상단(1152×648): 지형 4채널 스플래팅(돌길·잔디·진흙·젖은 모래) + 동적 포인트 라이트 풀 8슬롯(횃불·화염구·마법·보스 장판)
  · 우상단(768×324): 스플랫맵 RGBA 4채널 + 합성 2D 패널
  · 우중단(768×324): 라이트 풀 선별 다이어그램 (소스 12 → 슬롯 8)
  · 하단(960×432 + 480×432 + 480×432): 영웅 망토 4본 · 여신 드레인 트레인 5본 · 시어 소매 3본
을 1920×1080 한 장으로 렌더·저장하고 다음을 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 컴파일 에러 0 · WebGL2 · THREE r147
  · 페이지 내 체크: 지형 4층 가중치(길/외곽/진흙/물가) · 스플랫 4채널 · 샘플러 13 · onBeforeCompile · 레이어 12장 ·
    라이트 풀 슬롯 8 고정(히어로 11→8 · 다이어그램 12→8 상위 정확) · PointLight 8개 불변 · 망토/트레인/소매 편차·클램프·정점 수 ·
    셀별 기여도(라이트·지형·스킨드 메쉬 표시 vs 숨김 diff) · 2D 스플랫 패널
  · postChecks: 포커스 이동 슬롯 교체(out+pending) · 횃불 플리커 변동 · paintDisk 실시간 갱신 · 천 정지 평형 ·
    과격 앞바람 16° 클램프 · 캡슐 히트 누적 · 80회 추가 갱신 후 라이트 8개 불변
  · disposeAll: 9개 핸들 전부 dispose 멱등(동일 보고서) · 부모 분리 · 유니폼 0 · 라이트/메쉬 숨김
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
PAGE = '/medieval-guild/qa/terrain_lights_cloth_v49_preview.html'
SHOT_NAME = 'darkchoco-v49-terrain-lights-cloth.png'
EXPECTED_HANDLES = 9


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
    ap.add_argument('--timeout', type=float, default=300)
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
        pg.wait_for_function('window.__TLC49 && (window.__TLC49.ready || window.__TLC49.error)', timeout=args.timeout * 1000, polling=100)
        err = pg.evaluate('window.__TLC49.error')
        if err:
            print('BOOT ERROR:', str(err)[:4000])
            browser.close()
            srv.shutdown()
            return 1

        info = pg.evaluate('window.__TLC49.info')
        print('INFO ' + json.dumps(info, ensure_ascii=False))

        os.makedirs(os.path.dirname(os.path.abspath(args.shot)), exist_ok=True)
        pg.screenshot(path=args.shot, timeout=60000)
        print('SHOT %s %d' % (args.shot, os.path.getsize(args.shot)))

        post = pg.evaluate('window.__TLC49.postChecks()')
        post_stats = post.get('stats') or {}
        print('POST ' + json.dumps(post_stats.get('post') or post_stats, ensure_ascii=False))

        disp = pg.evaluate('window.__TLC49.disposeAll()')
        gl_after = pg.evaluate('window.__TLC49.probeGL()')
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
    if len(reports) != EXPECTED_HANDLES:
        print('HANDLE COUNT MISMATCH', len(reports), EXPECTED_HANDLES)
        ok = False
    for r in reports:
        if not (r.get('ok') is True and r.get('disposed') is True and r.get('secondIdentical') is True and r.get('isDisposed') is True):
            print('DISPOSE MISMATCH', r)
            ok = False
    if not disp.get('allDisposed') or not disp.get('allIdempotent'):
        print('DISPOSE IDEMPOTENCY FAIL', disp.get('allDisposed'), disp.get('allIdempotent'))
        ok = False
    print('DISPOSE ' + json.dumps({'handles': len(reports), 'allDisposed': disp.get('allDisposed'), 'allIdempotent': disp.get('allIdempotent')}, ensure_ascii=False))

    if args.out:
        with open(args.out, 'w', encoding='utf-8') as f:
            json.dump({'info': info, 'post': post_stats.get('post') or post_stats, 'checks': checks,
                       'dispose': {'handles': len(reports), 'allDisposed': disp.get('allDisposed'), 'allIdempotent': disp.get('allIdempotent')},
                       'errors': errors}, f, ensure_ascii=False, indent=1)
    print('SMOKE ' + ('OK' if ok else 'FAIL'))
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
