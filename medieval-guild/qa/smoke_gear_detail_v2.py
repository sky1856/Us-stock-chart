#!/usr/bin/env python3
"""《다크 솔트》 고급 3D 장비 리모델링 시안 v2 — Playwright WebGL2 실렌더 스모크 & 비교 시트 캡처.

  python3 medieval-guild/qa/smoke_gear_detail_v2.py \
      [--compare /workspace/downloads/gear-detail-v2-compare.png] \
      [--closeup /workspace/downloads/gear-detail-v2-closeup.png] [--out report.json]

· qa/gear_detail_v2_preview.html 을 three.js r147 전역빌드 + GLTFLoader 로 열어
  - downloads/gear-detail-v2-compare.png : 왼쪽(기존 레고풍 박스 장비 hero3d_v43+bag_hero_gear_3d)
                                          vs 오른쪽(7등신 UAL + 곡면·금테·엠블럼 고급 장비 v2 전신 3각도) + 하단 4항목 설명
  - downloads/gear-detail-v2-closeup.png : 투구·흉갑/견갑·방패·대검 디테일 클로즈업 (2×2)
  를 실렌더 저장하고, gear_detail_v2 계약(7슬롯·곡면 밀도·PBR·룬 발광·천 물리 망토·누수 0·콘솔 에러 0)을 검증한다.
"""
import argparse
import functools
import http.server
import json
import os
import socketserver
import threading
import time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
PAGE = '/medieval-guild/qa/gear_detail_v2_preview.html'


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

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
    ap.add_argument('--compare', default='/workspace/downloads/gear-detail-v2-compare.png')
    ap.add_argument('--closeup', default='/workspace/downloads/gear-detail-v2-closeup.png')
    ap.add_argument('--out', default=os.path.join(HERE, 'gear_detail_v2_report.json'))
    ap.add_argument('--dsf', type=float, default=2.0)
    args = ap.parse_args()
    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    errors = []
    report = {'ok': False, 'checks': [], 'errors': [], 'errorsCount': 0}
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=[
            '--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl',
            '--ignore-gpu-blocklist', '--disable-dev-shm-usage', '--disable-gpu-watchdog'])
        ctx = browser.new_context(viewport={'width': 1920, 'height': 1080}, device_scale_factor=args.dsf)
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:1200]))
        pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:1200]) if m.type == 'error' else None)
        t0 = time.time()
        pg.goto(f'{base}{PAGE}?t={time.time()}', wait_until='load', timeout=120000)
        pg.wait_for_function('window.__GD2 && (window.__GD2.ready || window.__GD2.error)', timeout=240000, polling=250)
        err = pg.evaluate('window.__GD2.error')
        if err:
            print('BOOT ERROR:', err[:4000])
            browser.close()
            srv.shutdown()
            return 1
        report['bootSec'] = round(time.time() - t0, 2)
        report['gl'] = pg.evaluate("(() => { const r = window.__GD2.renderer; return { rev: THREE.REVISION, webgl2: r.capabilities.isWebGL2, outputEncoding: r.outputEncoding, toneMapping: r.toneMapping }; })()")

        def shot(fn, path, tries=2):
            for k in range(tries):
                try:
                    pg.evaluate(f'window.__GD2.{fn}()')
                    pg.wait_for_timeout(350)
                    pg.screenshot(path=path, timeout=120000)
                    return True
                except Exception as e:  # noqa: BLE001
                    last = str(e)[:400]
                    pg.wait_for_timeout(800)
            report['errors'].append(f'{fn} screenshot failed: {last}')
            return False

        ok1 = shot('renderCompare', args.compare)
        report['compare'] = {'path': args.compare, 'ok': ok1, 'exists': os.path.exists(args.compare), 'bytes': os.path.getsize(args.compare) if os.path.exists(args.compare) else 0}
        ok2 = shot('renderCloseup', args.closeup)
        report['closeup'] = {'path': args.closeup, 'ok': ok2, 'exists': os.path.exists(args.closeup), 'bytes': os.path.getsize(args.closeup) if os.path.exists(args.closeup) else 0}

        contract = pg.evaluate('window.__GD2.testContract()')
        report['contract'] = contract
        report['shots'] = pg.evaluate('window.__GD2.shots')
        report['meta'] = pg.evaluate('window.__GD2.meta')
        report['errors'] = report['errors'] + errors
        report['errorsCount'] = len(report['errors'])
        report['ok'] = bool(ok1 and ok2 and contract.get('ok') and report['errorsCount'] == 0)
        pg.wait_for_timeout(150)
        browser.close()
    srv.shutdown()
    with open(args.out, 'w', encoding='utf-8') as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    print('OK' if report['ok'] else 'FAIL', '| bootSec', report['bootSec'], '| shots', report['shots'], '| errors', report['errorsCount'])
    for c in report['contract']['checks']:
        print(('  [ok] ' if c['ok'] else '  [FAIL] ') + c['name'] + ((' — ' + c['detail'][:160]) if not c['ok'] else ''))
    for e in report['errors'][:10]:
        print('  ERR', e[:400])
    print('report ->', args.out)
    return 0 if report['ok'] else 2


if __name__ == '__main__':
    raise SystemExit(main())
