#!/usr/bin/env python3
"""weapon-fx-preview.html 헤드리스 Chromium 실화면 캡처·실측 검증 v2.4 (2026-12-27).

  python3 qa/capture_weapon_fx_v24.py            (medieval-guild 폴더에서)

attachWeaponFX v2.4.0 검수 (glb_toolkit_darkengine.js):
  A. 무기 유형 5종 × 등급 3단계 (에픽·전설·신화) — blade·polearm·staff·dagger·bow · 속성 flame · boost 1
     · 무기 유형 자동 감지 · 칼날축(상단 65% PCA + 가드 검출) · 창날(상단 28%) · 지팡이 오브 + 회전 룬 링 자동 피팅
  B. 대기(setBoost 0) ↔ 보조스킬 발동(setBoost 1) 대비 — 강도 ×1.65 · 입자 15→28 (v2.3 기준 강도 래더 0.42~1.62 계승)
  C. 5속성 프리셋 — flame · frost · lightning · holy(+회전 룬 링) · venom · setElement(el) 런타임 교체
  D. 등급 8단계 — 일반~희귀 OFF · 영웅 약한 퍼플 → 세트 에메랄드 → 전설 황금→백금 심 → 유니크 주황 → 신화 진홍 이중 오라
  E. v2.3 활시위 회귀 — attachBowstring 8단계 · 불꽃 래더 3/12/28/44/64 · GLSL fbm · update(dt) · setDraw 고조 · setRarity · flame:false
  F. 콘솔 에러 0 · HTTP 4xx 0 · 나눔고딕(.ttf) 로드 · 한글 라벨 깨짐(□/) 0

산출(기본 → /workspace/downloads):
  weapon-fx-v24-preview.png          다크엔진 무기 FX v2.4 검수 시트 (1600×1500)
  /workspace/work/weapon_fx_v24_probe.json
"""
import argparse, functools, http.server, json, os, socketserver, threading, time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1024']
DOWNLOADS = '/workspace/downloads'
WORK = '/workspace/work'


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


class QuietTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


def start_server(root):
    srv = QuietTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def open_page(br, base, path, w, h, key, timeout=180000):
    ctx = br.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1)
    pg = ctx.new_page()
    rec = {'console_errors': [], 'page_errors': [], 'http4xx': [], 'warnings': []}
    pg.on('console', lambda m: rec['console_errors'].append(m.text[:400]) if m.type == 'error' else (rec['warnings'].append(m.text[:200]) if m.type == 'warning' else None))
    pg.on('pageerror', lambda e: rec['page_errors'].append(str(e)[:600]))
    pg.on('response', lambda r: rec['http4xx'].append(f'{r.status} {r.url[:160]}') if r.status >= 400 else None)
    t0 = time.time()
    sep = '&' if '?' in path else '?'
    pg.goto(f'{base}{path}{sep}cb=qa_{int(time.time())}', wait_until='domcontentloaded', timeout=60000)
    ok = True
    try:
        pg.wait_for_function(f'() => window.{key} && window.{key}.ready === true', timeout=timeout)
    except Exception as e:
        ok = False
        rec['ready_timeout'] = str(e)[:300]
    pg.wait_for_timeout(900)
    rec['seconds'] = round(time.time() - t0, 1)
    return ctx, pg, rec, ok


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default=f'{DOWNLOADS}/weapon-fx-v24-preview.png')
    ap.add_argument('--width', type=int, default=1600)
    ap.add_argument('--height', type=int, default=1500)
    ap.add_argument('--no-extra', action='store_true', help='v2.3 페이지 회귀·모바일 생략')
    args = ap.parse_args()
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    srv, port = start_server(root)
    base = f'http://127.0.0.1:{port}'
    result = {'ok': False, 'checks': {}, 'pages': {}}

    # ── 1) 메인 검수 시트 + 2) v2.3 활시위 페이지 회귀 ──
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx, pg, rec, ready = open_page(br, base, '/weapon-fx-preview.html?shot=1', args.width, args.height, '__WEAPON_FX_PREVIEW__')
        pg.screenshot(path=args.out, timeout=120000)
        probe = pg.evaluate("""() => {
          const P = window.__WEAPON_FX_PREVIEW__;
          const labels = [...document.querySelectorAll('.card .tag, .card .badge, .card .cap')].map(e => e.textContent || '');
          const badGlyph = labels.filter(t => /[\uFFFD\u25A1]/.test(t)).length;
          const korean = labels.filter(t => /[가-힣]/.test(t)).length;
          const overflowX = document.documentElement.scrollWidth > window.innerWidth + 2;
          return {
            version: P.version, errors: P.errors.slice(0, 10), checks: P.checks, boardCount: [P.boardA.length, P.boardB.length, P.boardC.length],
            regression: P.regression && { checks: P.regression.checks, allPass: P.regression.allPass, passCount: P.regression.passCount, total: P.regression.total },
            boost: P.boost, fits: P.fits, autoElement: P.autoElement, fonts: P.fonts,
            labelsTotal: labels.length, labelsKorean: korean, badGlyph, overflowX,
            fontsStatus: [...document.fonts].filter(f => f.family.includes('NanumGothicDE')).map(f => f.family + ':' + f.weight + ':' + f.status),
            statsPass: (document.getElementById('stats-pass') || {}).textContent,
            statsLine: (document.getElementById('stats-line') || {}).textContent,
            viewports: P.viewports.length
          };
        }""")
        ctx.close()
        result['pages']['weapon_fx_preview'] = {
            'path': '/weapon-fx-preview.html?shot=1', 'ready': ready, 'console_errors': rec['console_errors'][:6],
            'page_errors': rec['page_errors'][:4], 'http4xx': rec['http4xx'][:4], 'seconds': rec['seconds'], 'screenshot': args.out
        }
        json.dump(probe, open(f'{WORK}/weapon_fx_v24_probe.json', 'w'), ensure_ascii=False, indent=1)
        c = probe.get('checks') or {}
        reg = (probe.get('regression') or {}).get('checks') or {}
        result['checks']['preview_ready'] = ready
        result['checks']['module_version_2_4_0'] = probe.get('version') == '2.4.0'
        result['checks']['console_errors_zero'] = len(rec['console_errors']) == 0 and len(rec['page_errors']) == 0
        result['checks']['http_4xx_zero'] = len(rec['http4xx']) == 0
        result['checks']['api_visual_checks_all_pass'] = bool(c) and all(c.values())
        result['checks']['v23_regression_all_pass'] = bool(reg) and all(reg.values())
        result['checks']['nanumgothic_loaded'] = all(s.endswith(':loaded') for s in probe.get('fontsStatus', [])) and len(probe.get('fontsStatus', [])) >= 2
        result['checks']['korean_labels_ok'] = probe.get('labelsKorean', 0) >= 80 and probe.get('badGlyph', 1) == 0
        result['checks']['layout_no_overflow'] = probe.get('overflowX') is False and probe.get('viewports') == 30
        result['checks']['boost_contrast'] = all(b['ratio'] >= 1.35 and b['emberRatio'] >= 1.45 for b in (probe.get('boost') or [])) and len(probe.get('boost') or []) == 5
        result['preview_checks'] = {k: bool(v) for k, v in c.items()}
        result['regression_checks'] = {k: bool(v) for k, v in reg.items()}
        result['stats_pass'] = probe.get('statsPass')

        if not args.no_extra:
            ctx2, pg2, rec2, ready2 = open_page(br, base, '/bowstring-preview.html?view=flame&shot=1', 1600, 960, '__BOWSTRING_PREVIEW__')
            b23 = pg2.evaluate("""() => { const P = window.__BOWSTRING_PREVIEW__; return { version: P.version, ready: P.ready, errors: P.errors, flameAllPass: P.flameView && P.flameView.allPass, flameChecks: P.flameView && P.flameView.checks, rarityAllPass: P.rarityChecks && P.rarityChecks.allPass, flames: (P.flameView && P.flameView.cards || []).map(c => [c.key, c.active, c.emberCount]) }; }""")
            ctx2.close()
            result['pages']['bowstring_v23_flame'] = {'ready': ready2, 'console_errors': rec2['console_errors'][:4], 'page_errors': rec2['page_errors'][:4], 'result': {k: b23.get(k) for k in ('version', 'flameAllPass', 'rarityAllPass', 'flames')}}
            result['checks']['v23_bowstring_page_regression'] = ready2 and bool(b23.get('flameAllPass')) and bool(b23.get('rarityAllPass')) and len(rec2['console_errors']) == 0 and len(rec2['page_errors']) == 0 and b23.get('version') == '2.4.0'
        br.close()

    if not args.no_extra:
        # ── 3) v2.3 툴킷 쇼케이스 회귀 (glb-toolkit-preview) — 무거운 페이지라 별도 브라우저 ──
        try:
            with sync_playwright() as pw3:
                br3 = pw3.chromium.launch(executable_path=CHROME, args=ARGS)
                ctx3, pg3, rec3, ready3 = open_page(br3, base, '/glb-toolkit-preview.html?shot=1', 1600, 1360, '__GLB_TOOLKIT__', timeout=240000)
                tk23 = pg3.evaluate("""() => { const P = window.__GLB_TOOLKIT__; return { version: P.version, ready: P.ready, errors: P.errors, bowOk: P.bowstring && P.bowstring.ok, bowRarityOk: P.bowRarity && P.bowRarity.allPass, bowFlameOk: P.bowFlame && P.bowFlame.allPass }; }""")
                ctx3.close(); br3.close()
            result['pages']['glb_toolkit_preview'] = {'ready': ready3, 'result': {k: tk23.get(k) for k in ('version', 'bowOk', 'bowRarityOk', 'bowFlameOk')}, 'console_errors': rec3['console_errors'][:4]}
            result['checks']['v23_toolkit_page_regression'] = ready3 and tk23.get('version') == '2.4.0' and bool(tk23.get('bowOk')) and bool(tk23.get('bowRarityOk')) and bool(tk23.get('bowFlameOk')) and len(rec3['console_errors']) == 0
        except Exception as e:
            result['pages']['glb_toolkit_preview'] = {'error': str(e)[:200]}
            result['checks']['v23_toolkit_page_regression'] = False

        # ── 4) 모바일 가로 812×375 — 가로 넘침 0 ──
        try:
            with sync_playwright() as pw4:
                br4 = pw4.chromium.launch(executable_path=CHROME, args=ARGS)
                ctx4, pg4, rec4, ready4 = open_page(br4, base, '/weapon-fx-preview.html?shot=1', 812, 375, '__WEAPON_FX_PREVIEW__')
                mob = pg4.evaluate("() => ({ overflowX: document.documentElement.scrollWidth > window.innerWidth + 2, sw: document.documentElement.scrollWidth, iw: window.innerWidth, cards: document.querySelectorAll('.card').length })")
                os.makedirs(f'{WORK}/weapon_fx_build', exist_ok=True)
                pg4.screenshot(path=f'{WORK}/weapon_fx_build/weapon-fx-v24-mobile.png', timeout=120000)
                ctx4.close(); br4.close()
            result['pages']['weapon_fx_mobile'] = {**mob, 'ready': ready4, 'console_errors': rec4['console_errors'][:3]}
            result['checks']['mobile_no_overflow'] = ready4 and mob['overflowX'] is False and mob['cards'] == 30
        except Exception as e:
            result['pages']['weapon_fx_mobile'] = {'error': str(e)[:200]}
            result['checks']['mobile_no_overflow'] = False

    srv.shutdown()
    result['ok'] = all(result['checks'].values())
    json.dump(result, open(f'{WORK}/weapon_fx_v24_qa.json', 'w'), ensure_ascii=False, indent=1)

    print('=' * 78)
    print('다크엔진 무기 FX v2.4 QA —', 'ALL PASS' if result['ok'] else 'FAIL')
    print(f"캡처: {args.out}  ({os.path.getsize(args.out) // 1024 if os.path.exists(args.out) else 0} KB)")
    print('검수 체크:', sum(1 for v in result['checks'].values() if v), '/', len(result['checks']), '실패:', [k for k, v in result['checks'].items() if not v])
    for k, v in result['checks'].items():
        print('  ', 'PASS' if v else 'FAIL', k)
    print('무기 FX API/시각:', sum(1 for v in result.get('preview_checks', {}).values() if v), '/', len(result.get('preview_checks', {})),
          '실패:', [k for k, v in result.get('preview_checks', {}).items() if not v])
    print('v2.3 회귀:', sum(1 for v in result.get('regression_checks', {}).values() if v), '/', len(result.get('regression_checks', {})),
          '실패:', [k for k, v in result.get('regression_checks', {}).items() if not v])
    print('stats:', result.get('stats_pass'))
    for name, p in result['pages'].items():
        print(' page', name, json.dumps({k: v for k, v in p.items() if k not in ('screenshot',)}, ensure_ascii=False)[:420])
    return 0 if result['ok'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
