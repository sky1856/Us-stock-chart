#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.8 — GPU 인스턴스 파티클 풀·대시 잔상·발자국/스크래치 통합 모듈 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_gpu_particles_v48.py \
      [--shot /workspace/downloads/darkchoco-v48-gpu-particles.png] [--out report.json]

qa/gpu_particles_v48_preview.html 을 실제 three.js r147 WebGL2 (Playwright · SwiftShader)로 열어
  · 좌상단(1280×720): 던전 전투 디오라마 — 8종 파티클(검기 스파크·화염 불티·빙결 파편·마법 비산·피격 혈흔·발밑 먼지·여신 금빛 가루·비/눈 물보라)
    + 대시 잔상(청록)·보스 돌진 잔상(주황) + 흙 발자국·물웅덩이 물결·바닥 스크래치
  · 우상단(640×360): 잔상 트레일(프레넬 실루엣 6장 · 16 링버퍼)
  · 우중단(640×360): 발자국 풀(물웅덩이 물결 확장 · 장화 발자국 · 스크래치 · 64 링버퍼)
  · 하단(480×360 × 4): ① 검기 스파크·화염 불티 ② 빙결 파편·마법 비산 ③ 혈흔·금빛 가루·물보라·먼지 ④ 스로틀 비교 100%·50%·25%
을 1920×1080 한 장으로 렌더·저장하고 다음을 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 컴파일 에러 0 · WebGL2 · THREE r147
  · 페이지 내 체크: 1드로우콜 InstancedMesh 1024 + onBeforeCompile uTime 공유 · 8종 스폰 · 링버퍼 재사용 · 잔상 9장 · 발자국/물결/스크래치 ·
    스로틀 380/190/95 정확 · 셀별 기여도(파티클·잔상·발자국 표시 vs 숨김 픽셀 diff) · 임팩트 밝기 · 스로틀 밝은 픽셀 내림차순
  · postChecks: 3.4초 뒤 파티클·잔상 전부 소멸(발자국 일부 생존) · p95 저하 100프레임 → 0.25 자동 강하 → 빠른 프레임 복구 · 거버너 단독 강하
  · disposeAll: 11개 핸들 전부 dispose 멱등(동일 보고서) · 부모 분리 · uniform 0 · mesh 숨김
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
PAGE = '/medieval-guild/qa/gpu_particles_v48_preview.html'
SHOT_NAME = 'darkchoco-v48-gpu-particles.png'
EXPECTED_HANDLES = 11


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
    ap.add_argument('--timeout', type=float, default=240)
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
        pg.wait_for_function('window.__GP48 && (window.__GP48.ready || window.__GP48.error)', timeout=args.timeout * 1000, polling=100)
        err = pg.evaluate('window.__GP48.error')
        if err:
            print('BOOT ERROR:', str(err)[:4000])
            browser.close()
            srv.shutdown()
            return 1

        info = pg.evaluate('window.__GP48.info')
        print('INFO ' + json.dumps(info, ensure_ascii=False))

        os.makedirs(os.path.dirname(os.path.abspath(args.shot)), exist_ok=True)
        pg.screenshot(path=args.shot, timeout=60000)
        print('SHOT %s %d' % (args.shot, os.path.getsize(args.shot)))

        post = pg.evaluate('window.__GP48.postChecks()')
        post_stats = post.get('stats') or {}
        print('POST ' + json.dumps(post_stats.get('post') or post_stats, ensure_ascii=False))

        disp = pg.evaluate('window.__GP48.disposeAll()')
        gl_after = pg.evaluate('window.__GP48.probeGL()')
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
        cond = (r.get('disposed') is True and r.get('geometry') is True and r.get('material') is True
                and r.get('removedFromParent') is True and r.get('parentDetached') is True
                and r.get('secondIdentical') is True and r.get('isDisposed') is True
                and r.get('uniformZero') is True and r.get('meshHidden') is True)
        if not cond:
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
