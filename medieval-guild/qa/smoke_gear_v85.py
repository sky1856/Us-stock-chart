#!/usr/bin/env python3
"""《다크 솔트》 ?v=85 다종 갑옷·두건 디테일 보강 — Playwright WebGL2 실렌더 스모크 & 비교/클로즈업 캡처.

  python3 medieval-guild/qa/smoke_gear_v85.py \
      [--compare /workspace/downloads/v85-gear-detail-compare.png] \
      [--closeup /workspace/downloads/v85-gear-detail-closeup.png] \
      [--fixed /workspace/downloads/v85-gear-detail-fixed.png] [--out report.json]

· qa/gear_v85_preview.html 을 three.js r147 전역빌드 + GLTFLoader 로 열어
  BEFORE(?v=83 gear_variety_v83_before.js) 와 AFTER(?v=85 src/dungeon/gear_variety_v83.js) 를
  같은 UAL 7등신 · 같은 카메라로 실렌더 비교한다.
  - v85-gear-detail-compare.png  : 일반(두건+천옷)·희귀 판금 세트 앞·뒤 BEFORE/AFTER + 설명 밴드
  - v85-gear-detail-closeup.png  : 두건 + 6종 갑옷 흉갑 클로즈업 BEFORE(위)/AFTER(아래)
  - v85-gear-detail-fixed.png    : DOT 리뷰 #7957511458 보완 시트 — BEFORE(v83) / AFTER desktop / AFTER mobile LOD + 실측 수치 밴드
  계약: 6종 갑옷 attach · 실측 gd2 기준 desktop/mobile 렌더 예산(회귀) · LOD 분리 · 법선 불일치 0 · 중복 삼각형 0 ·
        BEFORE 대비 증가 · 투구 6종 · 방패/망토 경로 · 3직업 등록 · 에러 0.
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
PAGE = '/medieval-guild/qa/gear_v85_preview.html'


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
    ap.add_argument('--compare', default='/workspace/downloads/v85-gear-detail-compare.png')
    ap.add_argument('--closeup', default='/workspace/downloads/v85-gear-detail-closeup.png')
    ap.add_argument('--fixed', default='/workspace/downloads/v85-gear-detail-fixed.png')
    ap.add_argument('--out', default=os.path.join(HERE, 'gear_v85_report.json'))
    ap.add_argument('--dsf', type=float, default=2.0)
    ap.add_argument('--only', choices=['all', 'measure', 'compare', 'closeup', 'fixed'], default='all')
    args = ap.parse_args()
    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    errors = []
    report = {'ok': False, 'checks': [], 'errors': [], 'errorsCount': 0}
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=[
            '--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl',
            '--ignore-gpu-blocklist', '--disable-dev-shm-usage', '--disable-gpu-watchdog'], timeout=180000)
        ctx = browser.new_context(viewport={'width': 1920, 'height': 1080}, device_scale_factor=args.dsf)
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:1500]))
        pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:1500]) if m.type == 'error' else None)
        t0 = time.time()
        pg.goto(f'{base}{PAGE}?t={time.time()}', wait_until='load', timeout=120000)
        pg.wait_for_function('window.__D85 && (window.__D85.ready || window.__D85.error)', timeout=300000, polling=250)
        err = pg.evaluate('window.__D85.error')
        if err:
            print('BOOT ERROR:', err[:4000])
            browser.close()
            srv.shutdown()
            return 1
        report['bootSec'] = round(time.time() - t0, 2)
        report['gl'] = pg.evaluate("(() => { const r = window.__D85 ? null : null; return { rev: THREE.REVISION, webgl2: true }; })()")
        report['meta'] = pg.evaluate('window.__D85.meta')
        report['measure'] = pg.evaluate('window.__D85.measure()')
        print('MEASURE', json.dumps(report['measure'], ensure_ascii=False))
        contract = pg.evaluate('window.__D85.testContract()')
        report['contract'] = contract
        report['tris'] = contract.get('tris')
        for c in contract['checks']:
            print(('  [ok] ' if c['ok'] else '  [FAIL] ') + c['name'] + ((' — ' + c['detail'][:700]) if c['ok'] else (' — ' + c['detail'][:1200])))
        print('TRI TABLE', json.dumps(contract.get('tris', {}).get('helms', {}), ensure_ascii=False))
        lod = contract.get('lod') or {}
        budget = contract.get('budgets') or {}
        print('BUDGET', json.dumps(budget, ensure_ascii=False))
        print('LOD TABLE', json.dumps({
            lod_name: {k: {s: v[s]['tris'] for s in ('chest', 'shoulderL', 'shoulderR', 'hood')} for k, v in (lod.get(lod_name, {}).get('armors') or {}).items()}
            for lod_name in ('desktop', 'mobile')
        }, ensure_ascii=False))
        audit = contract.get('audit') or {}
        print('AUDIT', json.dumps(audit.get('total', {}), ensure_ascii=False))

        def shot(fn, path, tries=2):
            last = ''
            for k in range(tries):
                try:
                    pg.evaluate(f'window.__D85.{fn}()')
                    pg.wait_for_timeout(400)
                    pg.screenshot(path=path, timeout=120000)
                    return True
                except Exception as e:  # noqa: BLE001
                    last = str(e)[:400]
                    pg.wait_for_timeout(900)
            report['errors'].append(f'{fn} screenshot failed: {last}')
            return False

        if args.only in ('all', 'compare'):
            ok1 = shot('renderCompare', args.compare)
            report['compare'] = {'path': args.compare, 'ok': ok1, 'exists': os.path.exists(args.compare), 'bytes': os.path.getsize(args.compare) if os.path.exists(args.compare) else 0}
            print('SHOT compare', report['compare'])
        if args.only in ('all', 'closeup'):
            ok2 = shot('renderCloseup', args.closeup)
            report['closeup'] = {'path': args.closeup, 'ok': ok2, 'exists': os.path.exists(args.closeup), 'bytes': os.path.getsize(args.closeup) if os.path.exists(args.closeup) else 0}
            print('SHOT closeup', report['closeup'])
        if args.only in ('all', 'fixed'):
            ok3 = shot('renderFixed', args.fixed)
            report['fixed'] = {'path': args.fixed, 'ok': ok3, 'exists': os.path.exists(args.fixed), 'bytes': os.path.getsize(args.fixed) if os.path.exists(args.fixed) else 0}
            print('SHOT fixed', report['fixed'])
        report['errors'] = report['errors'] + errors
        report['errorsCount'] = len(report['errors'])
        shots_ok = all(report.get(k, {}).get('ok', True) for k in ('compare', 'closeup', 'fixed') if k in report)
        report['ok'] = bool(contract.get('ok') and report['errorsCount'] == 0 and (args.only == 'measure' or shots_ok))
        pg.wait_for_timeout(150)
        browser.close()
    srv.shutdown()
    with open(args.out, 'w', encoding='utf-8') as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    print('OK' if report['ok'] else 'FAIL', '| bootSec', report['bootSec'], '| errors', report['errorsCount'])
    for e in report['errors'][:10]:
        print('  ERR', e[:500])
    print('report ->', args.out)
    return 0 if report['ok'] else 2


if __name__ == '__main__':
    raise SystemExit(main())
