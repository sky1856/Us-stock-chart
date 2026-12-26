#!/usr/bin/env python3
"""glb-toolkit-preview.html 헤드리스 Chromium 실화면 캡처·실측 검증 (2026-12-26).

  python3 qa/capture_glb_toolkit.py            (medieval-guild 폴더에서)

🧰 glb_toolkit_darkengine.js 4종 통합 .glb 자동 다듬기 툴킷 검수:
  ① 칼날 직선화(weapon_straightener.js 재사용/re-export) 스모크
  ② 좌/우 X축 자동 분리 — b10-set-gauntlets-sf3d.glb(한 켤레) · eq-cloth-boots-sf3d.glb
  ③ 원점·실척 스케일·광택 통일 — normalizeEquipGLB (bottom-center 0.28m · center)
  ④ 타우빈 표면 다듬기 — smoothSurfaceGLB (iterations 2 · lambda 0.35) 전/후 각도 편차·체적·이동량

산출(기본 → /workspace/downloads):
  glb-toolkit-showcase.png           🧰 4종 통합 다듬기 검수 쇼케이스 (1600×1120)
  glb-toolkit-mobile.png             📱 812×375 가로 모바일 확인(가로 넘침 0)
  /workspace/work/glb_toolkit_probe.json  실측 리포트(수치 · 뷰포트 · 콘솔)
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


class QuietTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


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
    ap.add_argument('--out', default=f'{DOWNLOADS}/glb-toolkit-showcase.png')
    ap.add_argument('--mobile-out', default=f'{DOWNLOADS}/glb-toolkit-mobile.png')
    ap.add_argument('--probe', default='/workspace/work/glb_toolkit_probe.json')
    ap.add_argument('--wait', type=float, default=180.0)
    ap.add_argument('--no-mobile', action='store_true')
    args = ap.parse_args()

    srv, port = start_server(args.root)
    base = f'http://127.0.0.1:{port}'
    out = {'base': base, 'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': [], 'info': None, 'shots': []}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx, pg = open_page(br, f'{base}/glb-toolkit-preview.html?shot=1', out, args.width, args.height)
        t0 = time.time()
        try:
            pg.wait_for_function("() => window.__GLB_TOOLKIT__ && window.__GLB_TOOLKIT__.ready === true", timeout=int(args.wait * 1000))
        except Exception as e:
            out['ready_timeout'] = str(e)[:400]
        out['ready_seconds'] = round(time.time() - t0, 2)
        pg.wait_for_timeout(600)
        pg.screenshot(path=args.out, timeout=180000)
        out['info'] = pg.evaluate("() => window.__GLB_TOOLKIT_INFO__()")
        out['probe'] = pg.evaluate("""() => ({
            straighten: window.__GLB_TOOLKIT__.straighten,
            splitGauntlets: window.__GLB_TOOLKIT__.splitGauntlets,
            splitBoots: window.__GLB_TOOLKIT__.splitBoots,
            smooth: window.__GLB_TOOLKIT__.smooth,
            smoothPair: window.__GLB_TOOLKIT__.smoothPair,
            normalize: window.__GLB_TOOLKIT__.normalize,
            version: window.__GLB_TOOLKIT__.version,
            reused: window.__GLB_TOOLKIT__.reused,
            errors: window.__GLB_TOOLKIT__.errors
        })""")
        out['shots'].append({'name': 'showcase', 'path': args.out, 'w': args.width, 'h': args.height})
        ctx.close()

        if not args.no_mobile:
            ctx2, pg2 = open_page(br, f'{base}/glb-toolkit-preview.html?shot=1', out, 812, 375)
            try:
                pg2.wait_for_function("() => window.__GLB_TOOLKIT__ && window.__GLB_TOOLKIT__.ready === true", timeout=int(args.wait * 1000))
            except Exception as e:
                out['mobile_timeout'] = str(e)[:300]
            pg2.evaluate("() => window.__GLB_TOOLKIT_RELAYOUT__ && window.__GLB_TOOLKIT_RELAYOUT__()")
            pg2.wait_for_timeout(500)
            pg2.screenshot(path=args.mobile_out, timeout=180000)
            out['mobile'] = pg2.evaluate("() => ({ innerW: window.innerWidth, scrollW: document.documentElement.scrollWidth, errors: window.__GLB_TOOLKIT__.errors.slice(0, 6) })")
            out['shots'].append({'name': 'mobile', 'path': args.mobile_out, 'w': 812, 'h': 375})
            ctx2.close()
        br.close()
    srv.shutdown()

    with open(args.probe, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)

    p = out.get('probe') or {}
    print(f"ready {out.get('ready_seconds')}s · console {len(out['console'])} · pageerrors {len(out['pageerrors'])} · http4xx {len(out['http_errors'])}")
    fails = 0

    st = p.get('straighten') or {}
    print(f"① 칼날 직선화(재사용) : {'PASS' if st.get('ok') else 'FAIL'}  "
          f"{st.get('labelKo')}  {st.get('beforeMaxMm', 0):.2f}mm → {st.get('afterMaxMm', 0):.2f}mm  "
          f"(weapon_straightener {st.get('reusedModule', {}).get('version')})")
    fails += 0 if st.get('ok') else 1

    sg = p.get('splitGauntlets') or {}
    print(f"② 분리 건틀릿 : {'PASS' if sg.get('ok') else 'FAIL'}  양면 {sg.get('left', {}).get('vertices')}+{sg.get('right', {}).get('vertices')}정점 · "
          f"좌/우 균형 {sg.get('balance', {}).get('diffPct', 0):.2f}% · 간극 {sg.get('gap', {}).get('width', 0):.4f} ({sg.get('gap', {}).get('frac', 0) * 100:.1f}%) · "
          f"방법 {sg.get('method')} · 요소 {sg.get('components', {}).get('total')} · 손실 {'0' if sg.get('coverage', {}).get('lossless') else '있음'}")
    fails += 0 if sg.get('ok') else 1

    sb = p.get('splitBoots') or {}
    rl = ((sb.get('recenter') or {}).get('left') or {})
    ra = rl.get('after') or {}
    ra_size = (ra.get('bounds') or {}).get('size') or [0, 0, 0]
    ra_center = ra.get('center') or [0, 0, 0]
    print(f"②+③ 분리·정규화 부츠 : {'PASS' if sb.get('ok') else 'FAIL'}  좌 {sb.get('left', {}).get('vertices')} : 우 {sb.get('right', {}).get('vertices')}정점 · "
          f"scale ×{rl.get('scale', 0):.3f} → H {ra_size[1]:.3f}m · "
          f"minY {ra.get('floorY', 0):.5f} · 중심 X/Z {ra_center[0]:.5f}/{ra_center[2]:.5f}")
    m0 = (rl.get('material') or {}).get('items', [{}])[0] if (rl.get('material') or {}).get('items') else {}
    if m0:
        print(f"   광택 통일 : roughness {m0.get('before', {}).get('roughness', 0):.3f}→{m0.get('after', {}).get('roughness', 0):.3f} · "
              f"metalness {m0.get('before', {}).get('metalness', 0):.3f}→{m0.get('after', {}).get('metalness', 0):.3f}")
    fails += 0 if sb.get('ok') else 1

    sm = p.get('smooth') or {}
    d = sm.get('dihedral') or {}
    db, da = d.get('before', {}), d.get('after', {})
    print(f"④ 타우빈 스무딩 : {'PASS' if sm.get('ok') else 'FAIL'}  평균 각도 {db.get('meanDeg', 0):.2f}° → {da.get('meanDeg', 0):.2f}° "
          f"({(d.get('delta') or {}).get('meanDropPct', 0):.1f}%↓) · P95 {db.get('p95Deg', 0):.2f}° → {da.get('p95Deg', 0):.2f}° · "
          f"체적 {((sm.get('volume') or {}).get('changePct', 0)):+.2f}% · 이동 평균 {((sm.get('shift') or {}).get('meanPctOfHeight', 0)):.2f}%H")
    print(f"   원본 한 켤레 계측 : {'PASS' if (p.get('smoothPair') or {}).get('ok') else 'FAIL'}  "
          f"{(p.get('smoothPair') or {}).get('meanBefore', 0):.2f}° → {(p.get('smoothPair') or {}).get('meanAfter', 0):.2f}° · 체적 {((p.get('smoothPair') or {}).get('volumeChangePct', 0)):+.2f}%")
    fails += 0 if sm.get('ok') else 1
    fails += 0 if (p.get('smoothPair') or {}).get('ok') else 1

    nm = p.get('normalize') or {}
    print(f"③ center 프리셋 검증 : {'PASS' if nm.get('ok') else 'FAIL'}  중심 {(nm.get('after') or {}).get('center')} · 피벗 {nm.get('pivot')}")
    fails += 0 if nm.get('ok') else 1

    if out['console'] or out['pageerrors'] or out['http_errors'] or (p.get('errors') or []):
        print('issues', json.dumps({'console': out['console'][:4], 'pageerrors': out['pageerrors'][:4],
                                    'http_errors': out['http_errors'][:4], 'page_errors': (p.get('errors') or [])[:4]},
                                   ensure_ascii=False)[:1200])
    if (out.get('mobile') or {}).get('scrollW', 0) > (out.get('mobile') or {}).get('innerW', 0) + 1:
        print('mobile overflow', out.get('mobile'))
        fails += 1
    if fails:
        raise SystemExit(1)
    print(f"ALL PASS · shots: {args.out} · {args.mobile_out} · probe: {args.probe}")


if __name__ == '__main__':
    main()
