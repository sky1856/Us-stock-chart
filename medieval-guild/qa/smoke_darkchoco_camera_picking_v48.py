#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.8 — 카메라 오클루전 · 벽 클램프 · 390px 터치 피킹 모듈 Playwright WebGL2 실렌더 스모크.

  python3 medieval-guild/qa/smoke_darkchoco_camera_picking_v48.py \
      [--shot /workspace/downloads/darkchoco-v48-camera-picking.png] [--out report.json]

qa/camera_picking_v48_preview.html 을 실제 three.js r147 WebGL2 (Playwright · SwiftShader)로 열어
  · ① 좌상단(1280×720): 쿼터뷰 카메라↔주인공·파티원 시선을 가리는 지붕(0.25)·벽(0.32)·기둥(0.34)·큰 나무(0.33) 반투명 페이드스루
  · ② 우상단(640×360): 반대편 시야 → 재질 원상 복구(opacity 1 · transparent 원복)
  · ③ 우중단(640×360): 탑뷰 직교 — 외곽 벽 margin 0.45m 안쪽 카메라 클램프
  · ④ 좌하단(640×360): 390×844 모바일 뷰포트 — 28px 확대 히트박스 + 5단계 우선순위 + 락온
  · ⑤ 중하단(640×360): 오클루전 클로즈업 · ⑥ 우하단(640×360): 복귀 스프링 실측 그래프
을 1920×1080 한 장으로 렌더·저장하고 다음을 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · WebGL2 · THREE r147
  · 페이지 내 체크: 4종 등록·재질 비복제 · 4종 0.25~0.34 페이드 · 페이드 전/후 히어로 픽셀 밝기 차이(실렌더 기여)
    · 시야 이탈 원상 복구 · 외곽 벽 클램프 · 스프링 단조·오버슈트 없음 · 390px 탭→보스 우선 선택·락온
    · 종류별 반경(42/36.4/28/33.6/32.2) · 지면 교차 · Raycaster mesh 폴백
  · postChecks: 락온 타임아웃 · 독립 페이더 복원(원본 mesh.material 스왑 해제 · 원본 재질 불변) · 차단체→스프링 복귀 · 바닥 클램프 · dispose 멱등
  · disposeAll: 모든 핸들 dispose 멱등 · 4종 mesh.material 원본 복원 · 원본 재질 opacity 1 · transparent 원복
"""
import argparse
import functools
import http.server
import json
import os
import socketserver
import sys
import threading
import time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
PAGE = '/medieval-guild/qa/camera_picking_v48_preview.html'
SHOT_NAME = 'darkchoco-v48-camera-picking.png'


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
        pg.wait_for_function('window.__CP48 && (window.__CP48.ready || window.__CP48.error)', timeout=args.timeout * 1000, polling=100)
        err = pg.evaluate('window.__CP48.error')
        if err:
            print('BOOT ERROR:', str(err)[:4000])
            browser.close()
            srv.shutdown()
            return 1

        # 몇 프레임 더 그려 안정된 화면 확보
        pg.wait_for_function('window.__CP48.frames >= 4', timeout=60000, polling=100)
        info = pg.evaluate('window.__CP48.info')
        print('INFO ' + json.dumps(info, ensure_ascii=False))

        os.makedirs(os.path.dirname(os.path.abspath(args.shot)), exist_ok=True)
        pg.screenshot(path=args.shot, timeout=60000)
        print('SHOT %s %d' % (args.shot, os.path.getsize(args.shot)))

        pg.evaluate('window.__CP48.stopLoop && window.__CP48.stopLoop()')
        post = pg.evaluate('window.__CP48.postChecks()')
        disp = pg.evaluate('window.__CP48.disposeAll()')
        gl_after = pg.evaluate('window.__CP48.probeGL()')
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
    if len(reports) < 4:
        print('DISPOSE REPORT COUNT', len(reports))
        ok = False
    for r in reports:
        if not (r.get('disposed') is True and r.get('secondIdentical') is True):
            print('DISPOSE MISMATCH', r)
            ok = False
    if not disp.get('allDisposed') or not disp.get('allIdempotent') or not disp.get('allRestored'):
        print('DISPOSE IDEMPOTENCY/RESTORE FAIL', disp.get('allDisposed'), disp.get('allIdempotent'), disp.get('allRestored'))
        ok = False
    print('DISPOSE ' + json.dumps({'reports': len(reports), 'allDisposed': disp.get('allDisposed'), 'allIdempotent': disp.get('allIdempotent'), 'allRestored': disp.get('allRestored')}, ensure_ascii=False))

    if args.out:
        with open(args.out, 'w', encoding='utf-8') as f:
            json.dump({'info': info, 'post': post.get('stats'), 'checks': checks, 'dispose': disp, 'errors': errors}, f, ensure_ascii=False, indent=1)
    print('SMOKE ' + ('OK' if ok else 'FAIL'))
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
