#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.8 — 렌더·그림자·대기·GPU 최적화 파이프라인 Playwright WebGL2 실렌더 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_render_v48.py \
      [--shot /workspace/downloads/darkchoco-v48-render-pipeline.png] [--out report.json]

qa/render_v48_preview.html 을 실제 three.js r147 WebGL2 (Playwright · SwiftShader)로 열어
  · 17그루 · 잎 547 인스턴스 InstancedMesh (GPU 바람 onBeforeCompile · frustumCulled · 0 B/frame)
  · PCFSoft 태양 그림자 2048² (텍셀 스냅 · 떨림 0 · 2048→1024→512→접지 폴백) + 접지 그림자 27개 1드로우콜
  · 5개 대기 존 프리셋(아르덴 낮·황혼·비/안개·카타콤·아즈고라스 아레나) 보간 전환 · 스카이돔 · PBR 림라이트 · ACES 색보정 패스
  · iOS Safari UA 컨텍스트(390×844)에서 HalfFloat FBO 우회·pixelRatio 상한 클램프 실렌더
를 1920×1080 한 장 + 390×844 모바일 한 장으로 렌더·저장하고 다음을 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 컴파일 에러 0 · WebGL2 · THREE r147
  · 페이지 내 체크(그림자·바람·대기·가드·프레임 p95) 전부 PASS · CPU 행렬 갱신 0 B/frame 실측
  · disposeAll 멱등 · 잔여 GL 에러 0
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
PAGE = '/medieval-guild/qa/render_v48_preview.html'
SHOT_NAME = 'darkchoco-v48-render-pipeline.png'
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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--shot', default='/workspace/downloads/' + SHOT_NAME)
    ap.add_argument('--mobile-shot', default='/workspace/downloads/darkchoco-v48-render-pipeline-mobile.png')
    ap.add_argument('--out', default='')
    ap.add_argument('--timeout', type=float, default=180)
    args = ap.parse_args()

    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    ok = True
    errors, mobile_errors = [], []
    with sync_playwright() as p:
        browser = launch(p)
        # ── 데스크톱 1920×1080 ──
        bctx = browser.new_context(viewport={'width': 1920, 'height': 1080}, device_scale_factor=1)
        pg = bctx.new_page()
        pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:800]))
        pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:800]) if m.type == 'error' else None)
        pg.goto(base + PAGE, wait_until='load', timeout=120000)
        pg.wait_for_function('window.__R48 && (window.__R48.ready || window.__R48.error)', timeout=args.timeout * 1000, polling=100)
        err = pg.evaluate('window.__R48.error')
        if err:
            print('BOOT ERROR:', str(err)[:4000])
            browser.close()
            srv.shutdown()
            return 1

        info = pg.evaluate('window.__R48.info')
        summary = {
            'threeRev': info.get('threeRev'), 'webgl2': info.get('webgl2'), 'moduleVersion': info.get('moduleVersion'),
            'treeCount': info.get('treeCount'), 'clusterTotal': info.get('clusterTotal'), 'oakInstances': info.get('oakInstances'), 'pineInstances': info.get('pineInstances'),
            'post': info.get('post'), 'shadowInfo': info.get('shadowInfo'), 'shadow': info.get('shadow'), 'contact': info.get('contact'),
            'foliage': info.get('foliage'), 'guard': {k: info.get('guard', {}).get(k) for k in ('isIOS', 'isSafari', 'isMobile', 'allowHalfFloatFBO', 'postPath', 'maxPixelRatio', 'pixelRatio', 'initialShadowTier', 'bypassReasons')},
            'benchmark': info.get('benchmark'), 'renderTimesMs': info.get('renderTimesMs'), 'programErrors': info.get('programErrors'),
        }
        print('INFO ' + json.dumps(summary, ensure_ascii=False))

        os.makedirs(os.path.dirname(os.path.abspath(args.shot)), exist_ok=True)
        pg.screenshot(path=args.shot, timeout=60000)
        dims = png_dims(args.shot)
        print('SHOT %s %d dims=%s' % (args.shot, os.path.getsize(args.shot), dims))
        if dims != (1920, 1080):
            print('SHOT DIM MISMATCH', dims)
            ok = False

        post = pg.evaluate('window.__R48.postChecks()')
        checks = post.get('checks') or []
        for c in checks:
            print(('PASS ' if c['ok'] else 'FAIL ') + c['name'] + (('  [' + str(c['detail']) + ']') if c.get('detail') else ''))
        passed = sum(1 for c in checks if c['ok'])
        print('PREVIEW CHECKS %d/%d' % (passed, len(checks)))
        if not checks or passed != len(checks):
            ok = False
        print('POST ' + json.dumps(post.get('stats') or {}, ensure_ascii=False))

        disp = pg.evaluate('window.__R48.disposeAll()')
        gl_after = pg.evaluate('window.__R48.probeGL()')
        bctx.close()

        # ── iPhone UA 390×844 (light 모드) ──
        mctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, user_agent=IPHONE_UA)
        mpg = mctx.new_page()
        mpg.on('pageerror', lambda e: mobile_errors.append('PAGEERROR ' + str(e)[:800]))
        mpg.on('console', lambda m: mobile_errors.append('CONSOLE ' + m.text[:800]) if m.type == 'error' else None)
        mpg.goto(base + PAGE + '?light=1', wait_until='load', timeout=120000)
        mpg.wait_for_function('window.__R48 && (window.__R48.ready || window.__R48.error)', timeout=args.timeout * 1000, polling=100)
        merr = mpg.evaluate('window.__R48.error')
        minfo = {}
        if merr:
            print('MOBILE BOOT ERROR:', str(merr)[:2000])
            ok = False
        else:
            minfo = mpg.evaluate('window.__R48.info')
            mg = minfo.get('guard') or {}
            mpost = minfo.get('post') or {}
            msum = {
                'webgl2': minfo.get('webgl2'), 'glError': minfo.get('glError'), 'programErrors': minfo.get('programErrors'),
                'size': minfo.get('size'), 'dpr': minfo.get('dpr'), 'bufferSize': minfo.get('bufferSize'),
                'guard': {k: mg.get(k) for k in ('isIOS', 'isSafari', 'isMobile', 'allowHalfFloatFBO', 'halfFloatBypassed', 'bypassReasons', 'postPath', 'maxPixelRatio', 'pixelRatio', 'initialShadowTier', 'initialShadowMapSize')},
                'post': mpost, 'foliageInstances': (minfo.get('foliage') or {}).get('instances'), 'shadowInfo': minfo.get('shadowInfo'),
            }
            print('MOBILE ' + json.dumps(msum, ensure_ascii=False))
            pg_m = mpost.get('path')
            checks_m = [
                ('iOS UA → isIOS·pixelRatio 1.5 상한', mg.get('isIOS') is True and abs(mg.get('pixelRatio') - 1.5) < 1e-9),
                ('iPhone HalfFloat FBO 자동 우회', mg.get('allowHalfFloatFBO') is False and mg.get('halfFloatBypassed') is True and 'ios-safari' in (mg.get('bypassReasons') or [])),
                ('iPhone ACES 직접 경로 렌더', mpost.get('enabled') is False and pg_m == 'direct-acES' and mpost.get('rtSize') is None),
                ('iPhone 캔버스 버퍼 = ceil(390×1.5)=585', minfo.get('bufferSize') == [585, 1266]),
                ('iPhone WebGL2 · GL/프로그램 오류 0', minfo.get('webgl2') is True and minfo.get('glError') == 0 and minfo.get('programErrors') == 0),
                ('iPhone 실렌더 잎 547 · 자동 초기 그림자 해상도(1024 또는 저사양 512)', (minfo.get('foliage') or {}).get('instances') == 547 and (minfo.get('shadowInfo') or {}).get('mapSize') == mg.get('initialShadowMapSize') and mg.get('initialShadowMapSize') in (1024, 512)),
            ]
            for name, cond in checks_m:
                print(('PASS ' if cond else 'FAIL ') + '[iOS] ' + name)
                if not cond:
                    ok = False
            mpg.screenshot(path=args.mobile_shot, timeout=60000)
            print('MOBILE SHOT %s %d dims=%s' % (args.mobile_shot, os.path.getsize(args.mobile_shot), png_dims(args.mobile_shot)))
        mctx.close()
        browser.close()
    srv.shutdown()

    if errors:
        print('CONSOLE/PAGE ERRORS:')
        for e in errors:
            print('  ' + e)
        ok = False
    if mobile_errors:
        print('MOBILE CONSOLE/PAGE ERRORS:')
        for e in mobile_errors:
            print('  ' + e)
        ok = False
    if info.get('glError') != 0 or gl_after != 0:
        print('GL ERROR', info.get('glError'), 'after dispose', gl_after)
        ok = False
    if info.get('programErrors') != 0:
        print('SHADER PROGRAM ERRORS', info.get('programErrors'))
        ok = False
    if not info.get('webgl2') or info.get('threeRev') != '147':
        print('WEBGL2/REV MISMATCH', info.get('webgl2'), info.get('threeRev'))
        ok = False
    reports = disp.get('reports') or []
    if len(reports) < 7 or not disp.get('allDisposed') or not disp.get('allIdempotent'):
        print('DISPOSE FAIL', json.dumps(disp.get('reports'), ensure_ascii=False)[:1200])
        ok = False
    print('DISPOSE ' + json.dumps({'handles': len(reports), 'allDisposed': disp.get('allDisposed'), 'allIdempotent': disp.get('allIdempotent')}, ensure_ascii=False))

    if args.out:
        with open(args.out, 'w', encoding='utf-8') as f:
            json.dump({'info': info, 'checks': checks, 'stats': post.get('stats'), 'dispose': {'allDisposed': disp.get('allDisposed'), 'allIdempotent': disp.get('allIdempotent')},
                       'mobile': minfo, 'errors': errors, 'mobileErrors': mobile_errors}, f, ensure_ascii=False, indent=1)
    print('SMOKE ' + ('OK' if ok else 'FAIL'))
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
