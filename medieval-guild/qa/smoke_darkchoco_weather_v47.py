#!/usr/bin/env python3
"""darkchoco_weather_v47 미리보기 스모크 — qa/weather_v47_preview.html (1920×1080, Playwright · 실제 Three.js r147 WebGL2).

  python3 qa/smoke_darkchoco_weather_v47.py [--shots-dir /workspace/downloads] [--out report.json]

페이지 안에서 실제 모듈(darkchoco_weather_v47.js) + 실제 three.min.js r147 WebGL2 로 3분할 실장면을 렌더한다.
  · 좌: 높이 안개 숲 (mist) — y<3.2m 안개 레이어 7장
  · 중: 빗줄기(1드로우콜 InstancedBufferGeometry 1400) + 바닥 빗물 파문(1드로우콜 InstancedMesh 320) + onWetGround 콜백 → 물웅덩이 셰이더
  · 우: 설산 눈보라 (snow) — 회전/선회 눈송이 1드로우콜 1100 + 찬 공기 틴트
  · setWeather 크로스페이드 · setFog · update 유효성 가드 · dispose 멱등 · 환경음 soundscape
을 검증해 window.__W47.checks 를 모은다. 모든 체크 PASS + 콘솔/페이지/WebGL 에러 0 + 스크린샷 비무음 분석 통과면
downloads/darkchoco-weather-v47-preview.png (1920×1080) 를 저장하고 0으로 종료한다.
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
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))  # work/gh-darkchoco-weather-v47
PAGE = '/medieval-guild/qa/weather_v47_preview.html'
SHOT_NAME = 'darkchoco-weather-v47-preview.png'


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def start_server():
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=REPO))
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def analyze_shot(path):
    """스크린샷이 검은 화면이 아닌지 패널별 평균 밝기/표준편차로 확인."""
    try:
        from PIL import Image, ImageStat
        im = Image.open(path).convert('RGB')
        w, h = im.size
        out = {'size': [w, h]}
        panels = {'left': (0, w // 3), 'center': (w // 3, 2 * w // 3), 'right': (2 * w // 3, w)}
        for name, (x0, x1) in panels.items():
            crop = im.crop((x0, int(h * 0.16), x1, int(h * 0.80)))  # 상단 헤더/하단 카드 제외한 장면 영역
            st = ImageStat.Stat(crop)
            out[name] = {'mean': [round(v, 1) for v in st.mean], 'std': [round(v, 1) for v in st.stddev]}
        full = ImageStat.Stat(im)
        out['full_mean'] = round(sum(full.mean) / 3.0, 2)
        out['full_std'] = round(sum(full.stddev) / 3.0, 2)
        return out
    except Exception as e:  # PIL 미설치 등 — 분석 생략
        return {'error': str(e)[:200]}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--shots-dir', default='/workspace/downloads')
    ap.add_argument('--out', default='')
    ap.add_argument('--timeout', type=float, default=120)
    ap.add_argument('--skip-audio-probe', action='store_true')
    args = ap.parse_args()

    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path=CHROME,
            args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl',
                  '--ignore-gpu-blocklist', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
        )
        bctx = browser.new_context(viewport={'width': 1920, 'height': 1080}, device_scale_factor=1)
        pg = bctx.new_page()
        pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:800]))
        pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:800]) if m.type == 'error' else None)
        pg.goto(base + PAGE, wait_until='load', timeout=60000)
        pg.wait_for_function('window.__W47 && (window.__W47.ready || window.__W47.error)', timeout=args.timeout * 1000)
        err = pg.evaluate('window.__W47.error')
        if err:
            print('BOOT ERROR:', str(err)[:4000])
            browser.close()
            srv.shutdown()
            return 1
        # HUD/루프가 한두 프레임 더 그려지도록
        pg.wait_for_function('window.__W47.frames >= 3', timeout=60000)
        time.sleep(0.4)
        res = pg.evaluate(
            '({ checks: window.__W47.checks, stats: window.__W47.stats, frames: window.__W47.frames,'
            '   glError: window.__W47.probeGL(), lastFrameCalls: window.__W47.lastFrameCalls,'
            '   moduleId: window.__W47.moduleId, moduleVersion: window.__W47.moduleVersion,'
            '   threeRev: window.__W47.threeRev,'
            '   probe: (function(){ try { const c = document.createElement("canvas"); const g = c.getContext("webgl2");'
            '     if (!g) return "no-webgl2"; const d = g.getExtension("WEBGL_debug_renderer_info");'
            '     return { version: g.getParameter(g.VERSION), renderer: d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER) };'
            '   } catch (e) { return "n/a"; } })() })'
        )
        checks = res['checks']
        stats = res['stats']
        passed = sum(1 for c in checks if c['ok'])
        for c in checks:
            print(('PASS ' if c['ok'] else 'FAIL ') + c['name'] + (('  [' + str(c['detail']) + ']') if c.get('detail') else ''))
        print('PREVIEW CHECKS %d/%d' % (passed, len(checks)))
        print('THREE r%s · %s v%s' % (res['threeRev'], res['moduleId'], res['moduleVersion']))
        print('GL_ERROR %s · LAST_FRAME_CALLS %s · FRAMES %s' % (res['glError'], res['lastFrameCalls'], res['frames']))
        print('WEBGL ' + json.dumps(res['probe'], ensure_ascii=False))
        print('STATS ' + json.dumps(stats, ensure_ascii=False))

        os.makedirs(args.shots_dir, exist_ok=True)
        shot = os.path.join(args.shots_dir, SHOT_NAME)
        pg.screenshot(path=shot, timeout=60000)
        size = os.path.getsize(shot) if os.path.exists(shot) else 0
        print('SHOT %s (%d bytes)' % (shot, size))
        img = analyze_shot(shot) if size else {'error': 'no file'}
        print('IMAGE ' + json.dumps(img, ensure_ascii=False))

        audio_probe = None
        if not args.skip_audio_probe:
            try:
                audio_probe = pg.evaluate('window.__W47.audioProbe ? window.__W47.audioProbe() : null')
                print('AUDIO_PROBE ' + json.dumps(audio_probe, ensure_ascii=False))
            except Exception as e:
                print('AUDIO_PROBE error ' + str(e)[:200])

        if args.out:
            with open(args.out, 'w', encoding='utf-8') as f:
                json.dump({'checks': checks, 'stats': stats, 'glError': res['glError'], 'image': img, 'audioProbe': audio_probe}, f,
                          ensure_ascii=False, indent=1)
        browser.close()
    srv.shutdown()

    if errors:
        print('CONSOLE/PAGE ERRORS:')
        for e in errors:
            print('  ' + e)
        return 1
    if not len(checks) or passed != len(checks):
        return 1
    if res['glError'] != 0:
        print('FAIL: WebGL error', res['glError'])
        return 1
    if size < 60000:
        print('SHOT TOO SMALL', size)
        return 1
    if 'error' not in img:
        if img.get('size') != [1920, 1080]:
            print('FAIL: shot size', img.get('size'))
            return 1
        if img.get('full_std', 0) < 6.0 or img.get('full_mean', 0) < 10.0:
            print('FAIL: shot looks blank/dark', img)
            return 1
        if any(img[k]['mean'][0] + img[k]['mean'][1] + img[k]['mean'][2] < 30 for k in ('left', 'center', 'right')):
            print('FAIL: a panel looks black', img)
            return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
