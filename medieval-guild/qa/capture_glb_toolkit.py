#!/usr/bin/env python3
"""glb-toolkit-preview.html 헤드리스 Chromium 실화면 캡처·실측 검증 v2.0 (2026-12-26).

  python3 qa/capture_glb_toolkit.py            (medieval-guild 폴더에서)

🧰 glb_toolkit_darkengine.js v2.0.0 검수:
  [v1 회귀 — API 100% 하위 호환]
    ① 칼날 직선화(weapon_straightener.js 재사용/re-export) 스모크
    ② 좌/우 X축 자동 분리 — b10-set-gauntlets-sf3d.glb · eq-cloth-boots-sf3d.glb
    ③ 원점·실척 스케일·광택 통일 — normalizeEquipGLB (bottom-center 0.28m · center)
  [v2.0 신규]
    ⑤ UV 경계 고정 타우빈 스무딩 — v1(seamMode off) 대비 seam 틈새 0 · 찢어진 그룹 0 (weld · pin)
    ⑥ 자동 LOD 3단계 — buildLodLevels(left, [1.0, 0.5, 0.25]) · THREE.LOD 호환 · 비율/오차
    ⑦ 소켓 자동 피팅 — computeSocketFit 4소켓 (DEF-hand.R · DEF-forearm.L · DEF-head · back)

산출(기본 → /workspace/downloads):
  glb-toolkit-v2-showcase.png        🧰 v2.0 쇼케이스 (1600×1120)
  glb-toolkit-v2-mobile.png          📱 812×375 가로 모바일 확인(가로 넘침 0)
  /workspace/work/glb_toolkit_v2_probe.json  실측 리포트(수치 · 뷰포트 · 콘솔)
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


PROBE_JS = """() => {
  const P = window.__GLB_TOOLKIT__;
  const trim = (r) => r ? ({
    ok: r.ok, params: r.params, geometry: r.geometry, dihedral: r.dihedral, surface: r.surface, volume: r.volume,
    shift: r.shift, normals: r.normals, seam: r.seam, pass: r.pass
  }) : null;
  return {
    version: P.version, reused: P.reused, errors: P.errors,
    straighten: P.straighten, splitGauntlets: P.splitGauntlets, splitBoots: P.splitBoots, normalize: P.normalize,
    smoothLegacy: trim(P.smoothLegacy), smoothWeld: trim(P.smoothWeld), smoothPin: trim(P.smoothPin), smoothPair: P.smoothPair,
    lod: P.lod, sockets: P.sockets, socketChecks: P.socketChecks, handedness: P.handedness
  };
}"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    ap.add_argument('--width', type=int, default=1600)
    ap.add_argument('--height', type=int, default=1120)
    ap.add_argument('--out', default=f'{DOWNLOADS}/glb-toolkit-v2-showcase.png')
    ap.add_argument('--mobile-out', default=f'{DOWNLOADS}/glb-toolkit-v2-mobile.png')
    ap.add_argument('--probe', default='/workspace/work/glb_toolkit_v2_probe.json')
    ap.add_argument('--wait', type=float, default=240.0)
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
        pg.wait_for_timeout(700)
        pg.screenshot(path=args.out, timeout=180000)
        out['info'] = pg.evaluate("() => window.__GLB_TOOLKIT_INFO__()")
        out['probe'] = pg.evaluate(PROBE_JS)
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
    print(f"ready {out.get('ready_seconds')}s · console {len(out['console'])} · pageerrors {len(out['pageerrors'])} · http4xx {len(out['http_errors'])} · version {p.get('version')}")
    fails = 0

    # ── v1 회귀 ──
    st = p.get('straighten') or {}
    print(f"[v1] ① 칼날 직선화(재사용) : {'PASS' if st.get('ok') else 'FAIL'}  {st.get('labelKo')}  "
          f"{st.get('beforeMaxMm', 0):.2f}mm → {st.get('afterMaxMm', 0):.2f}mm  (weapon_straightener {st.get('reusedModule', {}).get('version')})")
    fails += 0 if st.get('ok') else 1

    sg = p.get('splitGauntlets') or {}
    print(f"[v1] ② 분리 건틀릿 : {'PASS' if sg.get('ok') else 'FAIL'}  양면 {sg.get('left', {}).get('vertices')}+{sg.get('right', {}).get('vertices')}정점 · "
          f"좌/우 균형 {sg.get('balance', {}).get('diffPct', 0):.2f}% · 손실 {'0' if sg.get('coverage', {}).get('lossless') else '있음'}")
    fails += 0 if sg.get('ok') else 1

    sb = p.get('splitBoots') or {}
    rl = ((sb.get('recenter') or {}).get('left') or {})
    ra = rl.get('after') or {}
    ra_size = (ra.get('bounds') or {}).get('size') or [0, 0, 0]
    print(f"[v1] ②+③ 분리·정규화 부츠 : {'PASS' if sb.get('ok') else 'FAIL'}  scale ×{rl.get('scale', 0):.3f} → H {ra_size[1]:.3f}m")
    fails += 0 if sb.get('ok') else 1

    nm = p.get('normalize') or {}
    print(f"[v1] ③ center 프리셋 검증 : {'PASS' if nm.get('ok') else 'FAIL'}")
    fails += 0 if nm.get('ok') else 1

    # ── ⑤ 경계 고정 스무딩 ──
    sw, sl, spn = p.get('smoothWeld') or {}, p.get('smoothLegacy') or {}, p.get('smoothPin') or {}
    seam_w, seam_l, seam_p = sw.get('seam') or {}, sl.get('seam') or {}, spn.get('seam') or {}
    dw, dl = sw.get('surface') or {}, sl.get('surface') or {}
    weld_ok = (sw.get('ok') is True and seam_w.get('tornGroupsAfter', 1) == 0
               and seam_w.get('maxGapAfterMm', 1) <= 0.001 and (sw.get('pass') or {}).get('crackFree') is True)
    pin_ok = (spn.get('ok') is True and seam_p.get('tornGroupsAfter', 1) == 0 and seam_p.get('maxGapAfterMm', 1) <= 0.001)
    legacy_tore = seam_l.get('tornGroupsAfter', 0) > 0 and seam_l.get('maxGapAfterMm', 0) > 0.001
    print(f"[v2] ⑤ 경계 고정 스무딩 : {'PASS' if (weld_ok and pin_ok) else 'FAIL'}  "
          f"seam {seam_w.get('seamGroups')}그룹/{seam_w.get('seamVertices')}정점 · "
          f"v1(off) 틈새 {seam_l.get('maxGapAfterMm', 0):.2f}mm·찢어짐 {seam_l.get('tornGroupsAfter')}그룹 → "
          f"weld {seam_w.get('maxGapAfterMm', 0):.3f}mm·{seam_w.get('tornGroupsAfter')}그룹 · pin {seam_p.get('maxGapAfterMm', 0):.3f}mm·{seam_p.get('tornGroupsAfter')}그룹")
    print(f"   각도 편차 weld: {(dw.get('before') or {}).get('meanDeg', 0):.2f}°→{(dw.get('after') or {}).get('meanDeg', 0):.2f}° "
          f"({(dw.get('delta') or {}).get('meanDropPct', 0):.1f}%↓) · P95 {(dw.get('before') or {}).get('p95Deg', 0):.2f}°→{(dw.get('after') or {}).get('p95Deg', 0):.2f}° · "
          f"체적 {(sw.get('volume') or {}).get('changePct', 0):+.2f}% · 노멀 용접 {(sw.get('normals') or {}).get('welded')}  "
          f"(v1 off: {(dl.get('before') or {}).get('meanDeg', 0):.2f}°→{(dl.get('after') or {}).get('meanDeg', 0):.2f}°)")
    print(f"   v1 레거시가 실제로 찢어짐(대조군) : {'OK' if legacy_tore else 'NO(대조 실패)'}")
    fails += 0 if weld_ok else 1
    fails += 0 if pin_ok else 1
    fails += 0 if legacy_tore else 1
    fails += 0 if (p.get('smoothPair') or {}).get('ok') else 1

    # ── ⑥ LOD ──
    lod = p.get('lod') or {}
    lv = lod.get('levels') or []
    lod_ok = lod.get('ok') is True and len(lv) == 3
    if lod_ok:
        lod_ok = (lv[0]['ratio'] == 1.0 and abs(lv[1]['ratio'] - 0.5) * 100 <= 10 and abs(lv[2]['ratio'] - 0.25) * 100 <= 10
                  and lv[0]['triangles'] > lv[1]['triangles'] > lv[2]['triangles'] and lod.get('threeLodIsLOD') is True)
    if len(lv) == 3:
        print(f"[v2] ⑥ 자동 LOD 3단계 : {'PASS' if lod_ok else 'FAIL'}  "
              f"LOD0 {lv[0]['triangles']}면 ({lv[0]['ratio']*100:.1f}%) → LOD1 {lv[1]['triangles']}면 ({lv[1]['ratio']*100:.1f}%, 오차 {lv[1]['errorPct']:.2f}%p) → "
              f"LOD2 {lv[2]['triangles']}면 ({lv[2]['ratio']*100:.1f}%, 오차 {lv[2]['errorPct']:.2f}%p) · THREE.LOD {lod.get('threeLodIsLOD')} · distances {(lod.get('lod') or {}).get('distances')}")
    else:
        print("[v2] ⑥ 자동 LOD 3단계 : FAIL (levels 없음)")
    fails += 0 if lod_ok else 1

    # ── ⑦ 소켓 ──
    sockets = p.get('sockets') or {}
    sock_names = [('handR', 'DEF-hand.R', -1), ('forearmL', 'DEF-forearm.L', 1), ('head', 'DEF-head', 0), ('back', 'back', 0)]
    for k, label, sign in sock_names:
        r = sockets.get(k) or {}
        ok = r.get('ok') is True and (r.get('socket') or {}).get('sign') == sign and (r.get('align') or {}).get('tiltAfterDeg', 9) <= 0.5
        extra = ''
        if r.get('straighten'):
            extra = f" · straighten {r['straighten'].get('beforeMaxMm', 0):.2f}→{r['straighten'].get('afterMaxMm', 0):.2f}mm"
        print(f"[v2] ⑦ 소켓 {label:14s}: {'PASS' if ok else 'FAIL'}  bone {r.get('socket', {}).get('bone')} · sign {(r.get('socket') or {}).get('sign')} "
              f"· pivot {r.get('pivot', {}).get('method')} {r.get('pivot', {}).get('point')} · H {r.get('heightM', 0):.3f}m (target {r.get('targetHeightM')}) "
              f"· tilt {(r.get('align') or {}).get('tiltBeforeDeg', 0):.2f}→{(r.get('align') or {}).get('tiltAfterDeg', 0):.3f}°{extra}")
        fails += 0 if ok else 1

    # ── ⑦ 보강: 누운 모형 자동 정렬 · 별칭 ──
    sc = p.get('socketChecks') or {}
    ly = sc.get('lying') or {}
    ly_ok = (ly.get('ok') is True and (ly.get('align') or {}).get('rotated') is True
             and (ly.get('align') or {}).get('sourceAxis') == 'x' and (ly.get('align') or {}).get('resultAxis') == 'y'
             and abs((ly.get('heightM') or 0) - 1.45) < 0.01)
    print(f"[v2] ⑦ 보강 X축 누운 모형 : {'PASS' if ly_ok else 'FAIL'}  sourceAxis {(ly.get('align') or {}).get('sourceAxis')} → "
          f"{(ly.get('align') or {}).get('resultAxis')} · rotated {(ly.get('align') or {}).get('rotated')} · H {ly.get('heightM', 0):.3f}m")
    fails += 0 if ly_ok else 1
    al = sc.get('alias') or {}
    al_ok = al.get('ok') is True and al.get('key') == 'DEF-forearm.L' and al.get('sign') == 1
    print(f"[v2] ⑦ 보강 별칭 'forearm.L' : {'PASS' if al_ok else 'FAIL'}  → {al.get('key')} / {al.get('bone')} · sign {al.get('sign')}")
    fails += 0 if al_ok else 1

    if p.get('version') != '2.0.0':
        print('version mismatch', p.get('version'))
        fails += 1
    if out['console'] or out['pageerrors'] or out['http_errors'] or (p.get('errors') or []):
        print('issues', json.dumps({'console': out['console'][:4], 'pageerrors': out['pageerrors'][:4],
                                    'http_errors': out['http_errors'][:4], 'page_errors': (p.get('errors') or [])[:4]},
                                   ensure_ascii=False)[:1200])
        fails += 1
    if not args.no_mobile and (out.get('mobile') or {}).get('scrollW', 0) > (out.get('mobile') or {}).get('innerW', 0) + 1:
        print('mobile overflow', out.get('mobile'))
        fails += 1
    if fails:
        raise SystemExit(1)
    print(f"ALL PASS · shots: {args.out} · {args.mobile_out} · probe: {args.probe}")


if __name__ == '__main__':
    main()
