#!/usr/bin/env python3
"""darkchoco_audio_anim_v46 미리보기 스모크 — qa/audio_anim_v46_preview.html (1920×1080, Playwright).

  python3 qa/smoke_darkchoco_audio_anim_v46.py [--shots-dir /workspace/downloads]

페이지 안에서 실제 모듈(darkchoco_audio_anim_v46.js)로
  · 실제 Web Audio AudioContext 합성 9종 프리셋 · 동시 발음 상한/선점 · 쿨다운 · 공간음 silent
  · 상태 머신 8종 · smoothstep 블렌드 · hitWindow 1회 발화 · 히트스탑 동결 · 보행 위상
을 검증해 window.__AA46.checks 를 모은다. 첫 제스처(마우스 클릭)로 iOS unlock 경로를 태운다.
모든 체크 PASS + 콘솔 에러 0 이면 1컷(darkchoco-audio-anim-v46-preview.png)을 저장하고 0으로 종료.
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
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))  # work/gh-darkchoco-audio-anim-v46
PAGE = '/medieval-guild/qa/audio_anim_v46_preview.html'
SHOT_NAME = 'darkchoco-audio-anim-v46-preview.png'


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
    args = ap.parse_args()

    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path=CHROME,
            args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--enable-web-audio'],
        )
        bctx = browser.new_context(viewport={'width': 1920, 'height': 1080}, device_scale_factor=1)
        pg = bctx.new_page()
        pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:600]))
        pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:600]) if m.type == 'error' else None)
        pg.goto(base + PAGE, wait_until='load', timeout=60000)
        pg.wait_for_function('window.__AA46 && (window.__AA46.ready || window.__AA46.error)', timeout=60000)
        err = pg.evaluate('window.__AA46.error')
        if err:
            print('BOOT ERROR:', err[:2000])
            browser.close()
            return 1
        # 첫 제스처 — bindGestureUnlock(pointerdown) → AudioContext.resume()
        pg.mouse.click(960, 540)
        try:
            pg.wait_for_function('window.__AA46.audioUnlocked === true', timeout=5000)
        except Exception:
            pass
        time.sleep(0.35)
        audio = pg.evaluate('window.__AA46.getAudio()')
        # 실제 합성/상태 머신 스모크 실행
        pg.evaluate('window.__AA46.runAudioSmoke()')
        # 데모 시퀀스가 공격/스킬(hitWindow·궤적) 구간에 들어올 때까지 기다렸다가 캐처
        try:
            pg.wait_for_function("window.__AA46.stats && (window.__AA46.stats.state === 'attack' || window.__AA46.stats.state === 'skill')", timeout=12000)
        except Exception:
            pass
        time.sleep(0.12)
        res = pg.evaluate('({ checks: window.__AA46.checks, stats: window.__AA46.stats, frames: window.__AA46.frames, unlocked: window.__AA46.audioUnlocked })')
        checks = res['checks']
        stats = res['stats']
        passed = sum(1 for c in checks if c['ok'])
        for c in checks:
            print(('PASS ' if c['ok'] else 'FAIL ') + c['name'] + (('  [' + str(c['detail']) + ']') if c.get('detail') else ''))
        print('PREVIEW CHECKS %d/%d' % (passed, len(checks)))
        print('AUDIO ' + json.dumps(audio, ensure_ascii=False))
        print('STATS ' + json.dumps(stats, ensure_ascii=False))
        print('FRAMES %s' % res['frames'])
        os.makedirs(args.shots_dir, exist_ok=True)
        shot = os.path.join(args.shots_dir, SHOT_NAME)
        pg.screenshot(path=shot, timeout=30000)
        print('SHOT ' + shot)
        if args.out:
            with open(args.out, 'w', encoding='utf-8') as f:
                json.dump({'checks': checks, 'stats': stats, 'audio': audio}, f, ensure_ascii=False, indent=1)
        browser.close()
    srv.shutdown()
    if errors:
        print('CONSOLE/PAGE ERRORS:')
        for e in errors:
            print('  ' + e)
        return 1
    if passed != len(checks) or not len(checks):
        return 1
    if not audio.get('unlocked'):
        print('AUDIO NOT UNLOCKED:', audio)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
