#!/usr/bin/env python3
"""darkchoco_skel_v47 미리보기 스모크 — qa/skel_v47_preview.html (1920×1080, Playwright · 실제 Three.js r147 WebGL).

  python3 qa/smoke_darkchoco_skel_v47.py [--shots-dir /workspace/downloads] [--out report.json]

페이지 안에서 실제 모듈(darkchoco_skel_v47.js) + 실제 three.min.js r147 WebGL 로
  · 프로시저럴 3D 관절 스켈레톤(SkinnedMesh 22본) 실렌더
  · AnimationMixer 클립 매핑 · walk←Run ×0.65 대체 · T포즈 방지 update(0)
  · 크로스페이드(가중치 합 1) · finished 원샷 복귀 · 히트스탑 동결/복원 · dead 종결
  · 손 소켓(Weapon_R/Shield/Head/Back) 무기·방패 장착 · 교체 · 분리 복원 · dispose
을 검증해 window.__SK47.checks 를 모은다. 공격(attack) 모션의 검 휘두름 구간에서 1컷을 저장한다.
모든 체크 PASS + 콘솔/페이지/WebGL 에러 0 이면 0으로 종료.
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
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))  # work/gh-darkchoco-skel-v47
PAGE = '/medieval-guild/qa/skel_v47_preview.html'
SHOT_NAME = 'darkchoco-skel-v47-preview.png'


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
    ap.add_argument('--shots-dir', default='/workspace/downloads')
    ap.add_argument('--out', default='')
    ap.add_argument('--timeout', type=float, default=90)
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
        pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:600]))
        pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:600]) if m.type == 'error' else None)
        pg.goto(base + PAGE, wait_until='load', timeout=60000)
        pg.wait_for_function('window.__SK47 && (window.__SK47.ready || window.__SK47.error)', timeout=args.timeout * 1000)
        err = pg.evaluate('window.__SK47.error')
        if err:
            print('BOOT ERROR:', str(err)[:3000])
            browser.close()
            srv.shutdown()
            return 1

        glinfo = pg.evaluate("""() => {
            const r = window.__SK47.renderer.getContext();
            const dbg = r.getExtension('WEBGL_debug_renderer_info');
            return {
              version: r.getParameter(r.VERSION),
              vendor: dbg ? r.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : r.getParameter(r.VENDOR),
              renderer: dbg ? r.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : r.getParameter(r.RENDERER),
              sl: r.getParameter(r.SHADING_LANGUAGE_VERSION),
            };
        }""")

        # 공격 모션의 검 휘두름 구간까지 기다렸다가 바로 캡처(SwiftShader 프레임 지연 보정: 0.26~0.34 에서 대기 시작 → 캡처 시 ~0.45)
        caught = False
        try:
            pg.wait_for_function(
                "window.__SK47.stats && window.__SK47.stats.state === 'attack' && window.__SK47.stats.clipT >= 0.26 && window.__SK47.stats.clipT <= 0.34",
                timeout=args.timeout * 1000)
            caught = True
        except Exception as e:
            print('ATTACK WINDOW TIMEOUT:', str(e)[:200])
        os.makedirs(args.shots_dir, exist_ok=True)
        shot = os.path.join(args.shots_dir, SHOT_NAME)
        pg.screenshot(path=shot, timeout=30000)
        res = pg.evaluate("({ checks: window.__SK47.checks, stats: window.__SK47.stats, frames: window.__SK47.frames, "
                          "glError: window.__SK47.glError, probe: window.__SK47.probeGL(), threeRev: window.__SK47.threeRev, "
                          "moduleId: window.__SK47.moduleId, moduleVersion: window.__SK47.moduleVersion })")
        checks = res['checks']
        stats = res['stats']
        passed = sum(1 for c in checks if c['ok'])
        for c in checks:
            print(('PASS ' if c['ok'] else 'FAIL ') + c['name'] + (('  [' + str(c['detail']) + ']') if c.get('detail') else ''))
        print('PREVIEW CHECKS %d/%d' % (passed, len(checks)))
        print('THREE r%s · %s · %s' % (res['threeRev'], res['moduleId'], res['moduleVersion']))
        print('GL[' + str(res['glError']) + '/' + str(res['probe']) + '] ' + json.dumps(glinfo, ensure_ascii=False))
        print('STATS ' + json.dumps(stats, ensure_ascii=False))
        print('FRAMES %s' % res['frames'])

        print('SHOT ' + shot)
        if args.out:
            with open(args.out, 'w', encoding='utf-8') as f:
                json.dump({'checks': checks, 'stats': stats, 'gl': glinfo, 'glError': res['glError'], 'caught': caught}, f, ensure_ascii=False, indent=1)
        browser.close()
    srv.shutdown()

    if errors:
        print('CONSOLE/PAGE ERRORS:')
        for e in errors:
            print('  ' + e)
        return 1
    if not caught:
        print('FAIL: attack capture window not reached')
        return 1
    if passed != len(checks) or not checks:
        return 1
    if res['glError'] != 0 or res['probe'] != 0:
        print('FAIL: WebGL error', res['glError'], res['probe'])
        return 1
    if not (stats.get('state') == 'attack'):
        print('FAIL: stats.state is not attack')
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
