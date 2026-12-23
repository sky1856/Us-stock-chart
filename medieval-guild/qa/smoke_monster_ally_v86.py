#!/usr/bin/env python3
"""《다크 솔트》 v86 몬스터·동료 3D 디테일 고도화 — Playwright WebGL2 실렌더 스모크 & 전/후 비교 캡처.

  python3 medieval-guild/qa/smoke_monster_ally_v86.py \
      [--compare /workspace/downloads/v86-monster-ally-detail.png] \
      [--closeup /workspace/downloads/v86-monster-ally-closeup.png] [--out report.json]

· qa/monster_ally_v86_preview.html 을 three.js r147 전역빌드로 열어
  - downloads/v86-monster-ally-detail.png : 몬스터 4종 + 동료 4종 BEFORE(v47 원본) | AFTER(v86 부착) 비교 시트(4×2)
  - downloads/v86-monster-ally-closeup.png : 투구·견갑·흉갑 상반신 클로즈업(2×2, BEFORE | AFTER)
  를 실렌더 저장하고, v86 계약(12종 × PC/모바일 LOD 예산 · 노멀 방향 불일치 0 · 중복삼각 0 · rimQuad 0 ·
  퇴화 0 · 대비 재질 2종 · dispose 누수 0 · 콘솔 에러 0)을 검증한다.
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
PAGE = '/medieval-guild/qa/monster_ally_v86_preview.html'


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
    ap.add_argument('--compare', default='/workspace/downloads/v86-monster-ally-detail.png')
    ap.add_argument('--closeup', default='/workspace/downloads/v86-monster-ally-closeup.png')
    ap.add_argument('--out', default=os.path.join(HERE, 'monster_ally_v86_report.json'))
    ap.add_argument('--dsf', type=float, default=2.0)
    ap.add_argument('--skip-closeup', action='store_true')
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
        pg.on('console', lambda m: (errors.append('CONSOLE ' + m.text[:1200]), pg.evaluate("window.__V86 && window.__V86.consoleErrors && window.__V86.consoleErrors.push(arguments[0])", m.text[:400])) if m.type == 'error' else None)
        t0 = time.time()
        pg.goto(f'{base}{PAGE}?t={time.time()}', wait_until='load', timeout=120000)
        pg.wait_for_function('window.__V86 && (window.__V86.ready || window.__V86.error)', timeout=240000, polling=250)
        err = pg.evaluate('window.__V86.error')
        if err:
            print('BOOT ERROR:', err[:4000])
            browser.close()
            srv.shutdown()
            return 1
        report['bootSec'] = round(time.time() - t0, 2)
        report['renderInfo'] = pg.evaluate('window.__V86.renderInfo')

        def shot(fn, path, tries=2):
            last = ''
            for k in range(tries):
                try:
                    pg.evaluate(f'window.__V86.{fn}()')
                    pg.wait_for_timeout(450)
                    pg.screenshot(path=path, timeout=120000)
                    return True
                except Exception as e:  # noqa: BLE001
                    last = str(e)[:400]
                    pg.wait_for_timeout(900)
            report['errors'].append(f'{fn} screenshot failed: {last}')
            return False

        ok1 = shot('renderCompare', args.compare)
        report['compare'] = {'path': args.compare, 'ok': ok1, 'exists': os.path.exists(args.compare), 'bytes': os.path.getsize(args.compare) if os.path.exists(args.compare) else 0}
        if not args.skip_closeup:
            ok2 = shot('renderCloseup', args.closeup)
            report['closeup'] = {'path': args.closeup, 'ok': ok2, 'exists': os.path.exists(args.closeup), 'bytes': os.path.getsize(args.closeup) if os.path.exists(args.closeup) else 0}
        else:
            ok2 = True

        contract = pg.evaluate('window.__V86.testContract()')
        report['contract'] = contract
        report['shots'] = pg.evaluate('window.__V86.shots')
        report['errors'] = report['errors'] + errors
        report['errorsCount'] = len(report['errors'])
        report['ok'] = bool(ok1 and ok2 and contract.get('ok') and report['errorsCount'] == 0)
        pg.wait_for_timeout(150)
        browser.close()
    srv.shutdown()
    with open(args.out, 'w', encoding='utf-8') as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    print('OK' if report['ok'] else 'FAIL', '| bootSec', report['bootSec'], '| shots', report['shots'], '| errors', report['errorsCount'], '| gl', report['renderInfo'])
    for c in report['contract']['checks']:
        print(('  [ok] ' if c['ok'] else '  [FAIL] ') + c['name'] + ((' — ' + c['detail'][:200]) if not c['ok'] else ''))
    for e in report['errors'][:10]:
        print('  ERR', e[:400])
    print('report ->', args.out)
    return 0 if report['ok'] else 2


if __name__ == '__main__':
    raise SystemExit(main())
