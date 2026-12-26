#!/usr/bin/env python3
"""weapon-straight-preview.html 헤드리스 Chromium 실화면 캡처·실측 검증 (2026-12-26).

  python3 qa/capture_weapon_straight.py            (medieval-guild 폴더에서)

무기 .glb 3종(화염 대검 · 태양 성검 · 수정 트윈블레이드)을
정면 + 정측면(90°) · 보정 전(왼쪽) → 보정 후(오른쪽) 나란히 렌더하고
측면 Z 중심선 최대 편차(mm · 칼날 길이 대비 %)를 실측해 기준선 통과를 판정한다.

산출(기본 → /workspace/downloads):
  weapon-straight-before-after.png   ⚔️ 전·측면 비교 검수 메인 시트 (1600×1120)
  weapon-straight-mobile.png         📱 812×375 가로 모바일 확인(겹침 0)
  /workspace/work/weapon_straight_probe.json  실측 리포트(수치 · 뷰포트 · 콘솔)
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
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
DOWNLOADS = '/workspace/downloads'


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


class QuietTCPServer(socketserver.TCPServer):
    allow_reuse_address = True
    request_queue_size = 64


def start_server(root):
    srv = QuietTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def attach_console(pg, bucket):
    pg.on('console', lambda m: bucket['console'].append({'type': m.type, 'text': m.text[:600]}) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: bucket['pageerrors'].append(str(e)[:800]))
    pg.on('requestfailed', lambda r: bucket['requestfailed'].append(r.url[:300] + ' ' + str(r.failure or '')))
    pg.on('response', lambda r: bucket['http_errors'].append(str(r.status) + ' ' + r.url[:300]) if r.status >= 400 else None)


def open_page(br, url, out, w, h):
    ctx = br.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1, user_agent=DESKTOP_UA)
    pg = ctx.new_page()
    attach_console(pg, out)
    last = None
    for _ in range(4):  # 공유 GPU 호스트의 간헐 ERR_ABORTED 대비
        try:
            pg.goto(url, wait_until='domcontentloaded', timeout=60000)
            last = None
            break
        except Exception as e:
            last = e
            time.sleep(2.5)
    if last is not None:
        raise last
    return ctx, pg


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    ap.add_argument('--width', type=int, default=1600)
    ap.add_argument('--height', type=int, default=1120)
    ap.add_argument('--out', default=f'{DOWNLOADS}/weapon-straight-before-after.png')
    ap.add_argument('--mobile-out', default=f'{DOWNLOADS}/weapon-straight-mobile.png')
    ap.add_argument('--probe', default='/workspace/work/weapon_straight_probe.json')
    ap.add_argument('--wait', type=float, default=180.0)
    ap.add_argument('--no-mobile', action='store_true')
    args = ap.parse_args()

    srv, port = start_server(args.root)
    base = f'http://127.0.0.1:{port}'
    out = {'base': base, 'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': [], 'info': None, 'shots': []}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx, pg = open_page(br, f'{base}/weapon-straight-preview.html?shot=1', out, args.width, args.height)
        t0 = time.time()
        try:
            pg.wait_for_function("() => window.__WEAPON_STRAIGHT__ && window.__WEAPON_STRAIGHT__.ready === true", timeout=int(args.wait * 1000))
        except Exception as e:
            out['ready_timeout'] = str(e)[:400]
        out['ready_seconds'] = round(time.time() - t0, 2)
        pg.wait_for_timeout(450)
        pg.screenshot(path=args.out, timeout=180000)
        info = pg.evaluate("() => window.__WEAPON_STRAIGHT_INFO__()")
        out['info'] = info
        out['shots'].append({'name': 'before-after', 'path': args.out, 'w': args.width, 'h': args.height})
        # 브라우저 안에서 기준선 자체 판정
        out['verdicts'] = pg.evaluate("""() => Object.values(window.__WEAPON_STRAIGHT__.reports).map(r => ({
            weaponId: r.weaponId, labelKo: r.labelKo, ok: r.ok,
            beforeMm: r.before.maxAbsMm, beforePct: r.before.bendRatioPct, beforeRmsMm: r.before.rmsMm,
            afterMm: r.after.maxAbsMm, afterPct: r.after.bendRatioPct, afterRmsMm: r.after.rmsMm,
            remainPct: r.improvement.remainPct, pass: r.improvement.pass,
            thickness: r.thickness, handle: r.handle, normals: r.normals,
            params: { handleCutoff: r.params.handleCutoff, bladeEnd: r.params.bladeEnd, minThickness: r.params.minThickness, scaleM: r.params.scaleM }
        }))""")
        ctx.close()

        if not args.no_mobile:
            ctx2, pg2 = open_page(br, f'{base}/weapon-straight-preview.html?shot=1', out, 812, 375)
            try:
                pg2.wait_for_function("() => window.__WEAPON_STRAIGHT__ && window.__WEAPON_STRAIGHT__.ready === true", timeout=int(args.wait * 1000))
            except Exception as e:
                out['mobile_timeout'] = str(e)[:300]
            pg2.evaluate("() => window.__WEAPON_STRAIGHT_RELAYOUT__ && window.__WEAPON_STRAIGHT_RELAYOUT__()")
            pg2.wait_for_timeout(500)
            pg2.screenshot(path=args.mobile_out, timeout=180000)
            out['mobile'] = pg2.evaluate("() => ({ innerW: window.innerWidth, scrollW: document.documentElement.scrollWidth, errors: window.__WEAPON_STRAIGHT__.errors.slice(0, 6) })")
            out['shots'].append({'name': 'mobile', 'path': args.mobile_out, 'w': 812, 'h': 375})
            ctx2.close()
        br.close()
    srv.shutdown()

    with open(args.probe, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)

    print(f"ready {out.get('ready_seconds')}s · console {len(out['console'])} · pageerrors {len(out['pageerrors'])} · http4xx {len(out['http_errors'])}")
    print(f"{'무기':<22}{'보정 전(mm)':>12}{'비율%':>8}{'보정 후(mm)':>13}{'비율%':>8}{'잔존%':>8}  판정")
    fails = 0
    for v in out.get('verdicts') or []:
        fails += 0 if v.get('ok') else 1
        print(f"{v['weaponId']:<22}{v['beforeMm']:>12.2f}{v['beforePct']:>8.2f}{v['afterMm']:>13.3f}{v['afterPct']:>8.3f}{v['remainPct']:>8.2f}  {'PASS' if v.get('ok') else 'FAIL'}  "
              f"(손잡이 {v['handle']['vertices']}정점 이동 {v['handle']['maxShift']:.1e} · 두께 {v['thickness']['minBeforeMm'] or 0:.1f}→{v['thickness']['minAfterMm'] or 0:.1f}mm · 보강 {v['thickness']['boostedBins']}단면)")
    if out['console'] or out['pageerrors'] or out['http_errors']:
        print('issues', json.dumps({'console': out['console'][:4], 'pageerrors': out['pageerrors'][:4], 'http_errors': out['http_errors'][:4]}, ensure_ascii=False)[:1200])
    if not out.get('verdicts') or fails:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
