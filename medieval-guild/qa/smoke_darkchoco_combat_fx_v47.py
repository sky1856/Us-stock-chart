#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.7 — 무기 궤적·격돌 스파크·바닥 데칼·카메라 쉐이크 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_combat_fx_v47.py \
      [--shot /workspace/downloads/darkchoco-combat-fx-v47-preview.png] [--out report.json]

qa/combat_fx_v47_preview.html 을 실제 three.js r147 WebGL2 (Playwright · SwiftShader)로 열어
  · 히어로: 전사 검 휘두르기(emerald 리본 궤적) + 방패 격돌(백청색 섬광 코어 · 금빛 스파크 14선분 · 팽창 충격파 링)
    + 바닥 균열·그을음 데칼 + 피격 붉은 비네팅 + 카메라 미세 쉐이크
  · 궤적 프리셋 5종(steel·flame·emerald·arcane·holy) · 데칼 5종(scorch·crack·frost·poison·holy)
을 1920×1080 한 장으로 렌더·저장하고 다음을 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 컴파일 에러 0 · WebGL2 · THREE r147
  · 페이지 내 체크(버퍼 갱신·링 버퍼 상한·스파크 이동/링 팽창·데칼 배치·쉐이크/비네팅 활성·픽셀 기여·전 셀 밝기)
  · postChecks: 쉐이크 감쇠 0 복귀 · 비네팅 펄스 감쇠 · 스파크 소멸 · 궤적 자연 소멸 · 데칼 유지
  · disposeAll: 핸들 15개 각각 통계와 일치 · 1회 해제 · 멱등 · 그룹 비움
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
PAGE = '/medieval-guild/qa/combat_fx_v47_preview.html'
SHOT_NAME = 'darkchoco-combat-fx-v47-preview.png'
EXPECTED_HANDLES = 15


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
    ap.add_argument('--timeout', type=float, default=150)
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
        pg.wait_for_function('window.__CF47 && (window.__CF47.ready || window.__CF47.error)', timeout=args.timeout * 1000, polling=100)
        err = pg.evaluate('window.__CF47.error')
        if err:
            print('BOOT ERROR:', str(err)[:4000])
            browser.close()
            srv.shutdown()
            return 1

        info = pg.evaluate('window.__CF47.info')
        print('INFO ' + json.dumps(info, ensure_ascii=False))

        os.makedirs(os.path.dirname(os.path.abspath(args.shot)), exist_ok=True)
        pg.screenshot(path=args.shot, timeout=60000)
        print('SHOT %s %d' % (args.shot, os.path.getsize(args.shot)))

        post = pg.evaluate('window.__CF47.postChecks()')
        post_stats = post.get('stats') or {}
        print('POST ' + json.dumps(post_stats.get('post') or post_stats, ensure_ascii=False))

        disp = pg.evaluate('window.__CF47.disposeAll()')
        gl_after = pg.evaluate('window.__CF47.probeGL()')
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

    # dispose: 핸들 15개 각각 통계 일치 · 1회 해제 · 멱등 · 그룹 비움
    reports = disp.get('reports') or []
    if len(reports) != EXPECTED_HANDLES:
        print('HANDLE COUNT MISMATCH', len(reports), EXPECTED_HANDLES)
        ok = False
    for r in reports:
        rep = r.get('report') or {}
        st = r.get('stats') or {}
        label = r.get('kind') + (':' + r['preset'] if r.get('preset') else '') + (':' + r['palette'] if r.get('palette') else '')
        cond = (rep.get('disposed') is True
                and rep.get('geometries') == st.get('geometries')
                and rep.get('materials') == st.get('materials')
                and (r.get('children') in (0, None))
                and r.get('isDisposed') is True
                and r.get('secondIdentical') is True)
        if not cond:
            print('DISPOSE MISMATCH', label, rep, st, r.get('children'), r.get('secondIdentical'))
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
