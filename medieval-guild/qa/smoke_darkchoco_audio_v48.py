#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.8 — 3D 공간 오디오 · 동적 BGM · iOS 언락 Playwright WebGL2/WebAudio 인터랙티브 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_audio_v48.py \
      [--shot /workspace/downloads/darkchoco-v48-audio-system.png] [--out report.json]

qa/audio_v48_preview.html 을 실제 three.js r147 WebGL2(SwiftShader) + 실제 WebAudio AudioContext 로 열어
  · 첫 제스처(마우스 pointerdown) → bindIosUnlock → AudioContext.resume() + 무음 1샘플 펄스 언락
  · SFX 12종 실제 절차 합성 · 3D 거리 감쇠/스테레오 패닝 실측 · 40ms 쿨다운 스로틀 · 16채널 보이스 풀/스틸
  · 외부 샘플 로드 실패(decodeAudioData 거절) → 절차 합성 즉시 폴백
  · 5개 존 BGM 크로스페이드 equalPower/linear/exponential 1.2~2.0s · 곡선 일치 · 완료 시 이전 트랙 gain 0(누수 0) · 인터럽트
  · visibilitychange 실제 ctx.suspend()/resume() 일시정지/복귀 · BGM/SFX 독립 볼륨/음소거 · dispose 멱등
를 1920×1080 1컷(darkchoco-v48-audio-system.png)으로 렌더·저장하고 검증한다.
  · 콘솔/페이지 에러 0 · 페이지 체크 전부 PASS · AudioContext state running · dispose 멱등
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
PAGE = '/medieval-guild/qa/audio_v48_preview.html'
SHOT_NAME = 'darkchoco-v48-audio-system.png'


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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--shot', default='/workspace/downloads/' + SHOT_NAME)
    ap.add_argument('--out', default='')
    ap.add_argument('--timeout', type=float, default=120)
    args = ap.parse_args()

    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    ok = True
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path=CHROME,
            args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl',
                  '--ignore-gpu-blocklist', '--disable-dev-shm-usage', '--disable-gpu-watchdog',
                  '--autoplay-policy=no-user-gesture-required', '--enable-web-audio'],
        )
        bctx = browser.new_context(viewport={'width': 1920, 'height': 1080}, device_scale_factor=1)
        pg = bctx.new_page()
        pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:800]))
        pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:800]) if m.type == 'error' else None)
        pg.goto(base + PAGE, wait_until='load', timeout=120000)
        pg.wait_for_function('window.__A48 && (window.__A48.ready || window.__A48.error)', timeout=args.timeout * 1000, polling=100)
        err = pg.evaluate('window.__A48.error')
        if err:
            print('BOOT ERROR:', str(err)[:4000])
            browser.close()
            srv.shutdown()
            return 1

        # ── 첫 제스처: 마우스 클릭(pointerdown) → iOS 언락 경로 ──
        pg.mouse.click(700, 400)
        try:
            pg.wait_for_function('window.__A48.audioUnlocked === true', timeout=6000, polling=50)
        except Exception:
            pass
        unlocked = pg.evaluate('window.__A48.audioUnlocked === true')
        print('GESTURE UNLOCK', unlocked)

        # ── 인터랙티브 스모크 시퀀스 (실제 WebAudio/WebGL2) ──
        res = pg.evaluate('window.__A48.runSmoke()')
        if not isinstance(res, dict):
            res = {'checks': pg.evaluate('window.__A48.checks'), 'info': pg.evaluate('window.__A48.info')}
        if res.get('error'):
            print('SMOKE ERROR:', str(res['error'])[:4000])
            ok = False

        checks = res.get('checks') or []
        info = res.get('info') or {}
        for c in checks:
            print(('PASS ' if c['ok'] else 'FAIL ') + c['name'] + (('  [' + str(c['detail']) + ']') if c.get('detail') else ''))
        passed = sum(1 for c in checks if c['ok'])
        print('PREVIEW CHECKS %d/%d' % (passed, len(checks)))
        if not checks or passed != len(checks):
            ok = False

        # 최종 화면 1컷
        os.makedirs(os.path.dirname(os.path.abspath(args.shot)), exist_ok=True)
        pg.screenshot(path=args.shot, timeout=60000)
        dims = png_dims(args.shot)
        print('SHOT %s %d dims=%s' % (args.shot, os.path.getsize(args.shot), dims))
        if dims != (1920, 1080):
            print('SHOT DIM MISMATCH', dims)
            ok = False

        print('INFO ' + json.dumps({
            'threeRev': info.get('threeRev'), 'webgl2': info.get('webgl2'), 'moduleVersion': info.get('moduleVersion'),
            'contextState': info.get('contextState'), 'sampleRate': info.get('sampleRate'), 'unlockState': info.get('unlockState'),
            'activeVoices': info.get('activeVoices'), 'maxVoices': info.get('maxVoices'),
            'bgm': {'currentZone': (info.get('bgm') or {}).get('currentZone'), 'fade': (info.get('bgm') or {}).get('fade'),
                    'gains': (info.get('bgm') or {}).get('gains'), 'activeTracks': (info.get('bgm') or {}).get('activeTracks')},
            'stats': info.get('stats'),
        }, ensure_ascii=False))
        print('WAVES ' + json.dumps(info.get('waves'), ensure_ascii=False))

        if not unlocked:
            print('AUDIO NOT UNLOCKED BY GESTURE')
            ok = False
        if info.get('contextState') != 'running':
            print('AUDIO CONTEXT NOT RUNNING:', info.get('contextState'))
            ok = False
        if info.get('webgl2') is not True:
            print('WEBGL2 NOT ACTIVE')
            ok = False

        if args.out:
            with open(args.out, 'w', encoding='utf-8') as f:
                json.dump({'checks': checks, 'info': info}, f, ensure_ascii=False, indent=1)
        browser.close()
    srv.shutdown()
    if errors:
        print('CONSOLE/PAGE ERRORS:')
        for e in errors:
            print('  ' + e)
        return 1
    print('SMOKE OK' if ok else 'SMOKE FAILED')
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
