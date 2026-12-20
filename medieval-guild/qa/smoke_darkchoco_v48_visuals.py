#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.8 — 실사 나무 3종 + 타겟 적 붉은 외곽선 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v48_visuals.py \
      [--shot /workspace/downloads/darkchoco-v48-trees-outline.png] [--out report.json]

qa/v48_visuals_preview.html 을 실제 three.js r147 WebGL2 (Playwright · SwiftShader)로 열어
  · 실사 나무 9그루(참나무·소나무·자작나무 각 3): 비대칭 분기 줄기 머지 1드로우콜 + 절차 알파 잎 카드 InstancedMesh 3드로우콜
  · 타겟 적(해골 기사) 메시에만 붉은 BackSide 팽창 셸 + 프레넬 림 + 펄스 외곽선(피격 섬광) · 비타겟 적 외곽선 없음
  · 2본 SkinnedMesh 적(포즈 0°/45°/90° 관절 회전) + 앞쪽 불투명 벽 가림 — r147 WebGL2 USE_SKINNING 셸 실렌더
  · 잎 바람 GPU uniform(onBeforeCompile · aLeafWind · 정적 instanceMatrix) + 프러스텀 컬링
을 1920×1080 한 장으로 렌더·저장하고 다음을 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 컴파일 에러 0 · WebGL2 · THREE r147
  · 페이지 내 체크(나무 9·종별 3·드로우콜 4·잎 클러스터·줄기 속성·잎 텍스처 3종·바람 결정론·셸/재질·픽셀 기여: 나무/붉은 외곽선)
  · postChecks: 피격 섬광 hitDuration 후 0 복귀 · update(NaN) 무시 · 셸 트랜스폼 자동 추적 · clearTarget/setTarget 재부착
    · SkinnedMesh 0°/45°/90° USE_SKINNING 셸 실렌더(컴파일 링크·glError 0·붉은 외곽선 픽셀 추적·본체 경계 일치·벽 깊이 가림)
  · disposeAll: 세 핸들(나무·일반 외곽선·스킨 외곽선) 각각 1회 해제 · 멱등 · 그룹 비움 · 잔여 셸 0 · 보고서 수치 = 생성 수치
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
PAGE = '/medieval-guild/qa/v48_visuals_preview.html'
SHOT_NAME = 'darkchoco-v48-trees-outline.png'
EXPECTED_HANDLES = 3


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
                  '--ignore-gpu-blocklist', '--disable-dev-shm-usage', '--disable-gpu-watchdog'],
        )
        bctx = browser.new_context(viewport={'width': 1920, 'height': 1080}, device_scale_factor=1)
        pg = bctx.new_page()
        pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:800]))
        pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:800]) if m.type == 'error' else None)
        pg.goto(base + PAGE, wait_until='load', timeout=120000)
        pg.wait_for_function('window.__V48 && (window.__V48.ready || window.__V48.error)', timeout=args.timeout * 1000, polling=100)
        err = pg.evaluate('window.__V48.error')
        if err:
            print('BOOT ERROR:', str(err)[:4000])
            browser.close()
            srv.shutdown()
            return 1

        info = pg.evaluate('window.__V48.info')
        print('INFO ' + json.dumps(info, ensure_ascii=False))

        os.makedirs(os.path.dirname(os.path.abspath(args.shot)), exist_ok=True)
        pg.screenshot(path=args.shot, timeout=60000)
        print('SHOT %s %d' % (args.shot, os.path.getsize(args.shot)))

        post = pg.evaluate('window.__V48.postChecks()')
        post_stats = post.get('stats') or {}
        print('POST ' + json.dumps(post_stats.get('post') or post_stats, ensure_ascii=False))

        disp = pg.evaluate('window.__V48.disposeAll()')
        gl_after = pg.evaluate('window.__V48.probeGL()')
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
        rep = r.get('report') or {}
        st = r.get('stats') or {}
        cond = (rep.get('disposed') is True
                and rep.get('geometries') == st.get('createdGeometries')
                and rep.get('materials') == st.get('createdMaterials')
                and (r.get('kind') != 'realistic_tree_builder' or rep.get('textures') == st.get('createdTextures'))
                and r.get('children') == 0
                and r.get('isDisposed') is True
                and r.get('secondIdentical') is True)
        if not cond:
            print('DISPOSE MISMATCH', r.get('kind'), rep, st, r.get('children'), r.get('secondIdentical'))
            ok = False
    if disp.get('leftoverShells') != 0:
        print('LEFTOVER SHELLS', disp.get('leftoverShells'))
        ok = False
    if not disp.get('allDisposed') or not disp.get('allIdempotent'):
        print('DISPOSE IDEMPOTENCY FAIL', disp.get('allDisposed'), disp.get('allIdempotent'))
        ok = False
    print('DISPOSE ' + json.dumps({'handles': len(reports), 'allDisposed': disp.get('allDisposed'), 'allIdempotent': disp.get('allIdempotent'),
                                    'leftoverShells': disp.get('leftoverShells')}, ensure_ascii=False))

    if args.out:
        with open(args.out, 'w', encoding='utf-8') as f:
            json.dump({'info': info, 'post': post_stats.get('post') or post_stats, 'checks': checks,
                       'dispose': {'handles': len(reports), 'allDisposed': disp.get('allDisposed'), 'allIdempotent': disp.get('allIdempotent'),
                                   'leftoverShells': disp.get('leftoverShells')},
                       'errors': errors}, f, ensure_ascii=False, indent=1)
    print('SMOKE ' + ('OK' if ok else 'FAIL'))
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
