#!/usr/bin/env python3
"""《다크 솔트》 UAL 7등신 PBR 영웅 시안 — Playwright WebGL2 실렌더 스모크 & 시안 2장 캡처.

  python3 medieval-guild/qa/smoke_ual_pbr_hero.py \
      [--preview /workspace/downloads/ual-pbr-hero-preview.png] \
      [--closeup /workspace/downloads/ual-pbr-hero-closeup.png] [--out report.json]

qa/ual_pbr_hero_preview.html 을 three.js r147 전역빌드 + darkchoco_glb_loader_v48.js 로 열어
  · ual_standard.glb(46클립) 3직업(전사·궁수·마법사) + 원본 노란 마네킹 1체 실렌더
  · showHelm true/false 가시성(hairGroup.visible=false) · 14슬롯 장비 블록 탈착 반복 누수 0
  · 콘솔/페이지 에러 0 · 1920×1080 시안 2장 저장을 검증한다.
"""
import argparse, functools, http.server, json, os, socketserver, sys, threading, time
os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
PAGE = '/medieval-guild/qa/ual_pbr_hero_preview.html'


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


def start_server():
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=REPO))
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--preview', default='/workspace/downloads/ual-pbr-hero-preview.png')
    ap.add_argument('--closeup', default='/workspace/downloads/ual-pbr-hero-closeup.png')
    ap.add_argument('--out', default=os.path.join(HERE, 'ual_pbr_hero_report.json'))
    args = ap.parse_args()
    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    errors = []
    report = {'ok': False, 'checks': [], 'errors': [], 'errorsCount': 0}
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=[
            '--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl',
            '--ignore-gpu-blocklist', '--disable-dev-shm-usage', '--disable-gpu-watchdog'])
        ctx = browser.new_context(viewport={'width': 1920, 'height': 1080}, device_scale_factor=1)
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:800]))
        pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:800]) if m.type == 'error' else None)
        t0 = time.time()
        pg.goto(f'{base}{PAGE}?t={time.time()}', wait_until='load', timeout=120000)
        pg.wait_for_function('window.__UAL && (window.__UAL.ready || window.__UAL.error)', timeout=120000, polling=200)
        err = pg.evaluate('window.__UAL.error')
        if err:
            print('BOOT ERROR:', err[:2000]); browser.close(); srv.shutdown(); return 1
        report['bootSec'] = round(time.time() - t0, 2)
        report['clips'] = pg.evaluate('window.__UAL.clips')
        report['gl'] = pg.evaluate("(() => { const r = window.__UAL.renderer; return { rev: THREE.REVISION, webgl2: r.capabilities.isWebGL2, outputEncoding: r.outputEncoding, toneMapping: r.toneMapping }; })()")

        # ── API·블록 탈착·헤어 가시성 검증 ──
        tb = pg.evaluate('window.__UAL.testBlocks()')
        report['checks'] = tb['checks']
        report['blockTestOk'] = tb['ok']
        report['heroStats'] = pg.evaluate('window.__UAL.stats()')

        # ── 시안 1: 프리뷰 라인업 + 투구 ON 스트립 ──
        pg.evaluate('window.__UAL.renderPreview()')
        pg.wait_for_timeout(350)
        os.makedirs(os.path.dirname(os.path.abspath(args.preview)), exist_ok=True)
        pg.screenshot(path=args.preview, timeout=90000)
        # ── 시안 2: 클로즈업 2×2 (전사/마법사 · 투구 OFF/ON) ──
        pg.evaluate('window.__UAL.renderCloseup()')
        pg.wait_for_timeout(350)
        pg.screenshot(path=args.closeup, timeout=90000)
        report['shots'] = {
            'preview': {'path': args.preview, 'bytes': os.path.getsize(args.preview)},
            'closeup': {'path': args.closeup, 'bytes': os.path.getsize(args.closeup)},
        }
        report['errors'] = errors[:20]
        report['errorsCount'] = len(errors)
        report['totalSec'] = round(time.time() - t0, 2)
        browser.close()
    srv.shutdown()

    passed = sum(1 for c in report['checks'] if c['ok'])
    total = len(report['checks'])
    report['ok'] = bool(report.get('blockTestOk')) and passed == total and report['errorsCount'] == 0
    with open(args.out, 'w', encoding='utf-8') as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    print('=== UAL PBR HERO SMOKE ===')
    for c in report['checks']:
        print(('PASS ' if c['ok'] else 'FAIL ') + c['name'] + ((' [' + c['detail'] + ']') if c.get('detail') else ''))
    print('CHECKS %d/%d · console/page errors %d · boot %.1fs · total %.1fs' % (passed, total, report['errorsCount'], report['bootSec'], report['totalSec']))
    for e in report['errors']:
        print('ERR', e)
    print('SHOT preview', report['shots']['preview'] if 'shots' in report else args.preview)
    print('SMOKE ' + ('OK' if report['ok'] else 'FAIL'))
    return 0 if report['ok'] else 1


if __name__ == '__main__':
    sys.exit(main())
