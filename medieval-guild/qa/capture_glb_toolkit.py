#!/usr/bin/env python3
"""glb-toolkit-preview.html · bowstring-preview.html 헤드리스 Chromium 실화면 캡처·실측 검증 v2.3 (2026-12-27).

  python3 qa/capture_glb_toolkit.py            (medieval-guild 폴더에서)

🧰 glb_toolkit_darkengine.js v2.3.0 검수:
  [v1 회귀 — API 100% 하위 호환]
    ① 칼날 직선화(weapon_straightener.js 재사용/re-export) 스모크
    ② 좌/우 X축 자동 분리 — b10-set-gauntlets-sf3d.glb · eq-cloth-boots-sf3d.glb
    ③ 원점·실척 스케일·광택 통일 — normalizeEquipGLB (bottom-center 0.28m · center)
  [v2.0 회귀]
    ⑤ UV 경계 고정 타우빈 스무딩 — v1(seamMode off) 대비 seam 틈새 0 · 찢어진 그룹 0 (weld · pin)
    ⑥ 자동 LOD 3단계 — buildLodLevels(left, [1.0, 0.5, 0.25]) · THREE.LOD 호환 · 비율/오차
    ⑦ 소켓 자동 피팅 — computeSocketFit 4소켓 (DEF-hand.R · DEF-forearm.L · DEF-head · back)
  [v2.1 신규 — ⑧ 활시위 모듈 attachBowstring / computeBowstringFit]
    ⑧-a 팁 자동 검출(PCA 장축 → tipBand → 표면 앵커) · 앵커 표면 안착 · 안정 접촉 · 축 정렬
    ⑧-b 반투명 발광 시위(transparent · opacity · 3레이어) · 지름/비율 상한 · 최대 당김
    ⑧-c setDraw(t): 0 직선 이탈 ≤0.05mm · 0.85/1.0 꼭짓점 변위 = t × maxDraw ±0.5mm · V자 꺾임
    ⑧-d 범용 활 3종(천상의 장궁 · 뼈 활 · 사냥꾼의 활) 자동 검출 PASS
    ⑧-e 수동 오프셋(tipA·tipB·drawDir · radius · maxDraw) 덮어쓰기 PASS
    ⑧-f bowstring-preview.html — 대기(0) ↔ 당김(0.85) 비교 캡처 · 한글 .ttf 폰트 로드 확인
  [v2.2 신규 — ⑧+ 활시위 등급별 발광 8단계 (rarity · setRarity)]
    ⑧-g 등급 프리셋 8단계(일반~신화) 팔레트 일치 · 일반~희귀 무발광 · 영웅 약한 윤기 · 세트 중간 오라 ·
        전설 #F5C542 선명 발광 + 노크 빛 · 유니크 강한 앰버 + 노크 빛 · 신화 크림슨 이중 오라 + 노크 빛
    ⑧-h 한글 등급명('일반'~'신화') 별칭 · 명시 옵션(color·opacity·glowOpacity) 우선 ·
        setRarity 런타임 전환(일반→신화→전설→일반) · 잘못된 이름 예외
    ⑧-i bowstring-preview.html?view=rarity — 8단계 나란히 비교 캡처(1600×960) · 등급명·발광 ON/OFF 라벨 · 한글 .ttf 폰트
  [v2.3 신규 — ⑧+ 불꽃 활시위 (GLSL 프레임 쉐이더 AdditiveBlending + 불씨 스파크 + update(dt))]
    ⑧-j glb-toolkit-preview.html API 검증(bowFlame) — 영웅(약한 퍼플·불씨 3)~신화 자동 활성 · 일반~희귀 정적 실 ·
        ShaderMaterial+Additive+fbm GLSL · 불씨 래더 3/12/28/44/64 · 신화 3층 오라 · update(dt) · setDraw 강도·두께 고조 · setRarity 전환 · flame:false
    ⑧-k bowstring-preview.html?view=rarity — 불꽃 켜진 8단계 + 피크 타임프레임 t 고정(update(dt)) 검증(flameChecks)
    ⑧-l bowstring-preview.html?view=flame&t=피크 — 영웅·세트·전설·유니크·신화 5종 클로즈업 비교 캡처(1600×960) · 한글 .ttf

산출(기본 → /workspace/downloads):
  glb-toolkit-v23-showcase.png        🧰 v2.3 4행 쇼케이스 (1600×1360)
  glb-toolkit-v23-mobile.png          📱 812×375 가로 모바일 확인(가로 넘침 0)
  bowstring-celestial-bow-preview.png 🏹 활시위 대기(직선) vs 당김(V자) 비교 (1600×900)
  bowstring-rarity-tiers-preview.png  🏆 활시위 등급별 발광·불꽃 8단계 비교 (1600×960)
  bowstring-flame-v23-preview.png     🔥 활시위 불꽃 쉐이더 5종 클로즈업 비교 — 영웅·세트·전설·유니크·신화 (1600×960)
  /workspace/work/glb_toolkit_v23_probe.json · /workspace/work/bowstring_preview_probe.json · /workspace/work/bowstring_rarity_probe.json · /workspace/work/bowstring_flame_probe.json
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
# glb_toolkit_darkengine.js BOWSTRING_STANDARD 와 동일 값 (판정 메시지용)
BOWSTRING_STD = {'chordAxisTiltMaxDeg': 3.0, 'anchorGapMaxMm': 4.0, 'restContactMaxMm': 2.5,
                 'drawStraightTolMm': 0.05, 'drawLinearTolMm': 0.5}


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
    lod: P.lod, sockets: P.sockets, socketChecks: P.socketChecks, handedness: P.handedness,
    bowstring: P.bowstring, bowstringGeneric: P.bowstringGeneric, bowManual: P.bowManual, bowRarity: P.bowRarity, bowFlame: P.bowFlame
  };
}"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    ap.add_argument('--width', type=int, default=1600)
    ap.add_argument('--height', type=int, default=1360)
    ap.add_argument('--out', default=f'{DOWNLOADS}/glb-toolkit-v23-showcase.png')
    ap.add_argument('--mobile-out', default=f'{DOWNLOADS}/glb-toolkit-v23-mobile.png')
    ap.add_argument('--bow-out', default=f'{DOWNLOADS}/bowstring-celestial-bow-preview.png')
    ap.add_argument('--rarity-out', default=f'{DOWNLOADS}/bowstring-rarity-tiers-preview.png')
    ap.add_argument('--flame-out', default=f'{DOWNLOADS}/bowstring-flame-v23-preview.png')
    ap.add_argument('--probe', default='/workspace/work/glb_toolkit_v23_probe.json')
    ap.add_argument('--bow-probe', default='/workspace/work/bowstring_preview_probe.json')
    ap.add_argument('--rarity-probe', default='/workspace/work/bowstring_rarity_probe.json')
    ap.add_argument('--flame-probe', default='/workspace/work/bowstring_flame_probe.json')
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

        # ── ⑧ 활시위 비교 페이지 (bowstring-preview.html) — 대기(0.00) vs 당김(0.85) ──
        bow = {'base': base, 'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': [], 'info': None, 'ready_seconds': None}
        ctx3, pg3 = open_page(br, f'{base}/bowstring-preview.html?shot=1', bow, 1600, 900)
        t3 = time.time()
        try:
            pg3.wait_for_function("() => window.__BOWSTRING_PREVIEW__ && window.__BOWSTRING_PREVIEW__.ready === true", timeout=int(args.wait * 1000))
        except Exception as e:
            bow['ready_timeout'] = str(e)[:400]
        bow['ready_seconds'] = round(time.time() - t3, 2)
        pg3.wait_for_timeout(700)
        pg3.screenshot(path=args.bow_out, timeout=180000)
        bow['info'] = pg3.evaluate("() => window.__BOWSTRING_INFO__()")
        bow['probe'] = pg3.evaluate("""() => {
          const P = window.__BOWSTRING_PREVIEW__;
          return { version: P.version, ready: P.ready, errors: P.errors, drawT: P.drawT,
                   report: P.report, restState: P.restState, drawState: P.drawState,
                   generic: P.generic, viewports: P.viewports };
        }""")
        # 추가 실험 — setDraw 곡선(0 → 0.5 → 1)을 페이지에서 직접 바꿔 꼭짓점 이동 실측
        bow['drawSweep'] = pg3.evaluate("""() => {
          const out = {};
          for (const t of [0, 0.25, 0.5, 0.85, 1]) {
            const r = window.__BOWSTRING_SET_DRAW__(t);
            out['t' + String(t).replace('.', '_')] = { draw: r.draw.draw, dispM: r.draw.displacementM, bendDeg: r.draw.bendAngleDeg, perpMm: r.draw.perpMm };
          }
          window.__BOWSTRING_SET_DRAW__(0.85);
          return out;
        }""")
        bow['shots'] = [{'name': 'bowstring-preview', 'path': args.bow_out, 'w': 1600, 'h': 900}]
        ctx3.close()
        out['bowstring'] = bow

        # ── ⑧+ 등급별 발광 8단계 비교 페이지 (bowstring-preview.html?view=rarity) ──
        rar = {'base': base, 'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': [], 'info': None, 'ready_seconds': None}
        ctx4, pg4 = open_page(br, f'{base}/bowstring-preview.html?view=rarity&shot=1', rar, 1600, 960)
        t4 = time.time()
        try:
            pg4.wait_for_function("() => window.__BOWSTRING_PREVIEW__ && window.__BOWSTRING_PREVIEW__.ready === true", timeout=int(args.wait * 1000))
        except Exception as e:
            rar['ready_timeout'] = str(e)[:400]
        rar['ready_seconds'] = round(time.time() - t4, 2)
        pg4.wait_for_timeout(900)
        pg4.screenshot(path=args.rarity_out, timeout=180000)
        rar['info'] = pg4.evaluate("() => window.__BOWSTRING_INFO__()")
        rar['probe'] = pg4.evaluate("""() => {
          const P = window.__BOWSTRING_PREVIEW__;
          return { version: P.version, view: P.view, ready: P.ready, errors: P.errors,
                   reportOk: P.report && P.report.ok, rarityTiers: P.rarityTiers,
                   rarityKorean: P.rarityKorean, rarityOverride: P.rarityOverride,
                   rarityRuntime: P.rarityRuntime, rarityChecks: P.rarityChecks,
                   flameChecks: P.flameChecks, flameTiers: P.flameTiers, flamePeakT: P.flamePeakT,
                   flameFrozenT: P.flameFrozenT, flameTime: P.flameTime, viewports: P.viewports };
        }""")
        rar['labels'] = pg4.evaluate("""() => ({
          cards: [...document.querySelectorAll('#rarity-board .rcard')].map((el) => ({
            id: el.id,
            name: (el.querySelector('.rname') || {}).textContent || '',
            en: (el.querySelector('.ren') || {}).textContent || '',
            badge: (el.querySelector('.rbadge b') || {}).textContent || '',
            badgeClass: (el.querySelector('.rbadge') || {}).className || '',
            foot: (el.querySelector('.rfoot') || {}).textContent || ''
          })),
          statsPass: (document.getElementById('stats-pass') || {}).textContent || '',
          statsLine: (document.getElementById('stats-line') || {}).textContent || '',
          titleMain: (document.getElementById('title-main') || {}).textContent || '',
          modeToggle: (document.getElementById('mode-toggle') || {}).textContent || ''
        })""")
        rar['shots'] = [{'name': 'bowstring-rarity-tiers', 'path': args.rarity_out, 'w': 1600, 'h': 960}]
        ctx4.close()
        out['rarity'] = rar

        # ── ⑧+ v2.3 불꽃 쉐이더 5종 클로즈업 비교 페이지 (bowstring-preview.html?view=flame&t=피크) ──
        peak_t = (rar.get('probe') or {}).get('flamePeakT') or 1.2
        flm = {'base': base, 'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': [], 'info': None, 'ready_seconds': None, 'peakT': peak_t}
        ctx5, pg5 = open_page(br, f'{base}/bowstring-preview.html?view=flame&shot=1&t={peak_t}', flm, 1600, 960)
        t5 = time.time()
        try:
            pg5.wait_for_function("() => window.__BOWSTRING_PREVIEW__ && window.__BOWSTRING_PREVIEW__.ready === true", timeout=int(args.wait * 1000))
        except Exception as e:
            flm['ready_timeout'] = str(e)[:400]
        flm['ready_seconds'] = round(time.time() - t5, 2)
        pg5.wait_for_timeout(900)
        pg5.screenshot(path=args.flame_out, timeout=180000)
        flm['info'] = pg5.evaluate("() => window.__BOWSTRING_INFO__()")
        flm['probe'] = pg5.evaluate("""() => {
          const P = window.__BOWSTRING_PREVIEW__;
          return { version: P.version, view: P.view, ready: P.ready, errors: P.errors,
                   flameView: P.flameView, flameChecks: P.flameChecks, flameFrozenT: P.flameFrozenT,
                   flamePeakT: P.flamePeakT, flameTime: P.flameTime, viewports: P.viewports };
        }""")
        flm['labels'] = pg5.evaluate("""() => ({
          titleMain: (document.getElementById('title-main') || {}).textContent || '',
          statsPass: (document.getElementById('stats-pass') || {}).textContent || '',
          statsLine: (document.getElementById('stats-line') || {}).textContent || '',
          chips: ['chip-f1', 'chip-f2', 'chip-f3', 'chip-f4'].map((id) => (document.getElementById(id + 'v') || {}).textContent || ''),
          cards: [...document.querySelectorAll('#flame-board .fcard:not(.info)')].map((el) => ({
            id: el.id,
            name: (el.querySelector('.rname') || {}).textContent || '',
            en: (el.querySelector('.ren') || {}).textContent || '',
            badge: (el.querySelector('.rbadge b') || {}).textContent || '',
            small: (el.querySelector('.rbadge small') || {}).textContent || '',
            chip: (el.querySelector('.rchip') || {}).textContent || '',
            foot: (el.querySelector('.rfoot') || {}).textContent || ''
          })),
          infoText: (document.getElementById('fcard-info') || {}).textContent || ''
        })""")
        flm['shots'] = [{'name': 'bowstring-flame-v23', 'path': args.flame_out, 'w': 1600, 'h': 960}]
        ctx5.close()
        out['flame'] = flm
        br.close()
    srv.shutdown()

    with open(args.probe, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    bow = out.get('bowstring') or {}
    if bow:
        with open(args.bow_probe, 'w', encoding='utf-8') as f:
            json.dump(bow, f, ensure_ascii=False, indent=1)
    rar_out = out.get('rarity') or {}
    if rar_out:
        with open(args.rarity_probe, 'w', encoding='utf-8') as f:
            json.dump(rar_out, f, ensure_ascii=False, indent=1)
    flm_out = out.get('flame') or {}
    if flm_out:
        with open(args.flame_probe, 'w', encoding='utf-8') as f:
            json.dump(flm_out, f, ensure_ascii=False, indent=1)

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

    if p.get('version') != '2.3.0':
        print('version mismatch', p.get('version'))
        fails += 1

    # ── ⑧ 활시위 모듈 (v2.1 신규) ──
    bs = p.get('bowstring') or {}
    bp = bs.get('pass') or {}
    bdc = bs.get('drawChecks') or {}
    bustr = bs.get('string') or {}
    bmat = bs.get('material') or {}
    banc = bs.get('anchors') or {}
    bs_ok = (bs.get('ok') is True and bs.get('method') == 'auto-pca-tips'
             and all(bp.get(k) is True for k in ['anchorsDetected', 'axisAligned', 'anchoredToSurface', 'restContact',
                                                  'thicknessOk', 'transparentGlow', 'drawStraight', 'drawLinear', 'finite']))
    print(f"[v2.1] ⑧-a 활시위 자동 팁 검출 : {'PASS' if bs_ok else 'FAIL'}  method {bs.get('method')} · 앵커 A {banc.get('a')} · B {banc.get('b')}")
    print(f"   표면 안착 앵커 {banc.get('gapA_mm', 0):.2f} / {banc.get('gapB_mm', 0):.2f} mm (≤{BOWSTRING_STD['anchorGapMaxMm']}mm) · 안정 접촉 {(bs.get('restContact') or {}).get('minVertexDistMm', 0):.2f} mm (≤{BOWSTRING_STD['restContactMaxMm']}mm) · 축 기울기 {bs.get('axisTiltDeg', 0):.2f}° (≤{BOWSTRING_STD['chordAxisTiltMaxDeg']}°)")
    b_thick = (bustr.get('diameterMm', 0), bustr.get('radiusRatioPct', 0), bustr.get('maxDrawM', 0))
    print(f"[v2.1] ⑧-b 반투명 발광 시위 : {'PASS' if (bp.get('thicknessOk') and bp.get('transparentGlow')) else 'FAIL'}  지름 {b_thick[0]:.2f} mm (현 {bs.get('chordLenM', 0):.3f}m × {b_thick[1]:.2f}%) · 최대 당김 {b_thick[2]*1000:.1f} mm · "
          f"레이어 {bustr.get('layers')} · core transparent {(bmat.get('core') or {}).get('transparent')} opacity {(bmat.get('core') or {}).get('opacity')} · glow additive {(bmat.get('glow') or {}).get('additive')}")
    d0, d85, d1 = bdc.get('d0') or {}, bdc.get('d0_85') or {}, bdc.get('d1') or {}
    linc = abs(d85.get('actualDispM', 0) - 0.85 * b_thick[2]) * 1000
    lin1 = abs(d1.get('actualDispM', 0) - b_thick[2]) * 1000
    print(f"[v2.1] ⑧-c setDraw(t) V자 : {'PASS' if (bp.get('drawStraight') and bp.get('drawLinear')) else 'FAIL'}  draw0 꺾임 {d0.get('bendAngleDeg', 0):.1f}°·직선 이탈 {d0.get('straightDeviationMm', 0):.4f} mm · "
          f"draw0.85 이동 {d85.get('actualDispM', 0)*1000:.2f} mm (오차 {linc:.3f} mm) 꺾임 {d85.get('bendAngleDeg', 0):.1f}°·신축 {d85.get('stretchPct', 0):.1f}% · draw1 이동 {d1.get('actualDispM', 0)*1000:.2f} mm (오차 {lin1:.3f} mm) 꺾임 {d1.get('bendAngleDeg', 0):.1f}°")
    bs_fail = 0 if bs_ok else 1
    bs_fail += 0 if (bp.get('thicknessOk') and bp.get('transparentGlow')) else 1
    bs_fail += 0 if (bp.get('drawStraight') and bp.get('drawLinear') and d0.get('bendAngleDeg', 0) >= 179.999 and 0 < d85.get('bendAngleDeg', 180) < 180) else 1

    bg = p.get('bowstringGeneric') or []
    bg_ok = len(bg) == 3 and all(g.get('ok') is True and g.get('method') == 'auto-pca-tips' for g in bg)
    print(f"[v2.1] ⑧-d 범용 활 3종 자동 검출 : {'PASS' if bg_ok else 'FAIL'}  " +
          ' · '.join(f"{g.get('label')} {g.get('chordLenM', 0):.3f}m/기울기{g.get('axisTiltDeg', 0):.2f}°/앵커{g.get('anchorGapA_mm', 0):.2f}+{g.get('anchorGapB_mm', 0):.2f}mm" for g in bg))
    bs_fail += 0 if bg_ok else 1

    bm = p.get('bowManual') or {}
    bm_ok = (bm.get('ok') is True and bm.get('method') == 'manual-tips' and abs(bm.get('radiusM', 0) - 0.004) < 1e-9
             and abs(bm.get('maxDrawM', 0) - 0.25) < 1e-9 and abs(bm.get('d085', 0) - 0.85 * 0.25) < 5e-4)
    print(f"[v2.1] ⑧-e 수동 오프셋 덮어쓰기 : {'PASS' if bm_ok else 'FAIL'}  method {bm.get('method')} · radius {bm.get('radiusM')}m · maxDraw {bm.get('maxDrawM')}m · draw0.85 이동 {bm.get('d085', 0)*1000:.2f} mm")
    bs_fail += 0 if bm_ok else 1

    # ── ⑧+ v2.2 등급 프리셋 8단계 (toolkit 페이지 API 검증) ──
    br = p.get('bowRarity') or {}
    brc = br.get('checks') or {}
    brt = br.get('tiers') or []
    br_keys = ['eightTiers', 'palettes', 'noGlowLow', 'epicWeak', 'setMedium', 'legendaryStrong', 'uniqueStrong', 'mythicDouble', 'runtime', 'override', 'korean', 'allOk']
    br_ok = br.get('allPass') is True and len(brt) == 8 and all(brc.get(k) is True for k in br_keys)
    print(f"[v2.2] ⑧-g 활시위 등급 프리셋 8단계 : {'PASS' if br_ok else 'FAIL'}  " +
          ' · '.join(f"{t.get('name')}({t.get('key')}) {t.get('palette')} {'발광ON' if t.get('glowOn') else '발광OFF'} emis{t.get('emissiveIntensity')} glow{t.get('glowOpacity')} nock{'ON' if t.get('nockLightVisible') else 'OFF'}" for t in brt))
    print(f"   한글 별칭 8/8 {br.get('korean')} · 명시 옵션 우선 {brc.get('override')} · setRarity 런타임 {brc.get('runtime')} (일반→신화→전설→일반 · 잘못된 이름 예외 {((br.get('runtime') or {}).get('bogusThrew'))})")
    if not br_ok:
        print('   bowRarity failed checks:', [k for k in br_keys if brc.get(k) is not True])
    bs_fail += 0 if br_ok else 1

    # ── bowstring-preview.html (대기 0 vs 당김 0.85 비교 페이지) ──
    bpage = bow.get('probe') or {}
    brep = bpage.get('report') or {}
    brst = bpage.get('restState') or {}
    bdrw = bpage.get('drawState') or {}
    bgen = bpage.get('generic') or []
    sweep = bow.get('drawSweep') or {}
    bpage_ok = (bpage.get('ready') is True and brep.get('ok') is True and brst.get('draw') == 0
                and abs(brst.get('bendAngleDeg', 0) - 180) < 1e-6 and abs(brst.get('perpMm', 1)) < 0.05
                and abs(bdrw.get('draw', 0) - 0.85) < 1e-9
                and abs(bdrw.get('displacementM', 0) - 0.85 * (brep.get('string') or {}).get('maxDrawM', 0)) * 1000 <= 0.5
                and len(bgen) == 3 and all(g.get('ok') is True for g in bgen)
                and not bow.get('console') and not bow.get('pageerrors') and not bow.get('http_errors')
                and not (bpage.get('errors') or []))
    # drawSweep 단조·선형성: 이동량 = t × maxDraw
    sw_ok = True
    md = (brep.get('string') or {}).get('maxDrawM', 0)
    for t in [0, 0.25, 0.5, 0.85, 1]:
        e = sweep.get('t' + str(t).replace('.', '_')) or {}
        if abs(e.get('dispM', 0) - t * md) * 1000 > 0.5:
            sw_ok = False
    fonts = (bow.get('info') or {}).get('fonts') or []
    ttf_ok = any('NanumGothicDE' in str(f) and 'loaded' in str(f) for f in fonts)
    print(f"[v2.1] ⑧-f 비교 페이지 bowstring-preview.html : {'PASS' if (bpage_ok and sw_ok and ttf_ok) else 'FAIL'}  ready {bow.get('ready_seconds')}s · console {len(bow.get('console') or [])} · pageerrors {len(bow.get('pageerrors') or [])} · "
          f"rest 꺾임 {brst.get('bendAngleDeg')}°·이탈 {brst.get('perpMm', 0):.4f}mm · draw0.85 이동 {bdrw.get('displacementM', 0)*1000:.2f} mm·꺾임 {bdrw.get('bendAngleDeg', 0):.1f}° · "
          f"범용 {sum(1 for g in bgen if g.get('ok'))}/{len(bgen)} · sweep 선형 {'OK' if sw_ok else 'NG'} · .ttf 폰트 {'로드' if ttf_ok else '미로드'} ({', '.join(fonts[:4])})")
    bs_fail += 0 if (bpage_ok and sw_ok and ttf_ok) else 1
    print(f"   산출: {args.bow_out} (1600×900) · probe {args.bow_probe}")

    # ── bowstring-preview.html?view=rarity (등급 8단계 나란히 비교 페이지) ──
    rar = out.get('rarity') or {}
    rpage = rar.get('probe') or {}
    rchk = rpage.get('rarityChecks') or {}
    rtiers = rpage.get('rarityTiers') or []
    rlbl = rar.get('labels') or {}
    rcards = rlbl.get('cards') or []
    expected_ko = ['일반', '고급', '희귀', '영웅', '세트', '전설', '유니크', '신화']
    expected_en = ['common', 'uncommon', 'rare', 'epic', 'set', 'legendary', 'unique', 'mythic']
    expected_pal = ['#6B6B6B', '#C29B61', '#3B82F6', '#A855F7', '#10D97E', '#F5C542', '#FF6D1A', '#E53935']
    labels_ok = (len(rcards) == 8
                 and all(c.get('name') == expected_ko[i] and c.get('en') == expected_en[i] for i, c in enumerate(rcards))
                 and all(c.get('badge') == ('발광 ON' if i >= 4 else '발광 OFF') for i, c in enumerate(rcards))
                 and all(c.get('badgeClass', '').startswith('rbadge ' + ('on' if i >= 4 else 'off')) for i, c in enumerate(rcards))
                 and all(expected_pal[i] in (c.get('foot') or '') for i, c in enumerate(rcards))
                 and '#F5C542' in (rcards[5].get('foot') or '') and '노크 빛 ON' in (rcards[5].get('foot') or '')
                 and '이중 오라' in (rcards[7].get('foot') or '') and '노크 빛 ON' in (rcards[7].get('foot') or '')
                 and '발광 OFF' in (rcards[0].get('foot') or ''))
    rtiers_ok = (len(rtiers) == 8
                 and all(t.get('key') == expected_en[i] and t.get('name') == expected_ko[i] and t.get('palette') == expected_pal[i] for i, t in enumerate(rtiers))
                 and all(t.get('reportOk') is True and (t.get('pass') or {}).get('rarityTier') is True and (t.get('pass') or {}).get('rarityRuntime') is True for t in rtiers)
                 and all(t.get('glowOn') is False for t in rtiers[:4]) and all(t.get('glowOn') is True for t in rtiers[4:]))
    rfonts = (rar.get('info') or {}).get('fonts') or []
    rtf_ok = any('NanumGothicDE' in str(f) and 'loaded' in str(f) for f in rfonts)
    rpage_ok = (rpage.get('version') == '2.3.0' and rpage.get('view') == 'rarity' and rpage.get('reportOk') is True
                and rchk.get('allPass') is True and rtiers_ok
                and all(v is True for k, v in rchk.items() if k != 'allPass')
                and not rar.get('console') and not rar.get('pageerrors') and not rar.get('http_errors')
                and not (rpage.get('errors') or [])
                and len(rpage.get('viewports') or []) == 8
                and labels_ok and rtf_ok)
    print(f"[v2.2] ⑧-i 등급별 비교 페이지 (view=rarity) : {'PASS' if rpage_ok else 'FAIL'}  ready {rar.get('ready_seconds')}s · cards {len(rcards)}/8 · viewports {len(rpage.get('viewports') or [])} · checks {sum(1 for v in rchk.values() if v)}/{len(rchk)} · labels {'OK' if labels_ok else 'NG'} · .ttf {'로드' if rtf_ok else '미로드'}")
    print(f"   등급 라벨: " + ' · '.join(f"{(c.get('name') or '')}({c.get('en') or ''})={c.get('badge') or ''}" for c in rcards))
    print(f"   stats: {(rlbl.get('statsPass') or '')[:70]} · fonts {rfonts[:4]}")
    if not rpage_ok:
        print('   rarity debug', json.dumps({'rchk': rchk, 'console': rar.get('console'), 'pageerrors': rar.get('pageerrors'), 'http': rar.get('http_errors'), 'errors': rpage.get('errors'), 'labels': rlbl}, ensure_ascii=False)[:1600])
    bs_fail += 0 if rpage_ok else 1
    print(f"   산출: {args.rarity_out} (1600×960) · probe {args.rarity_probe}")

    # ── ⑧-j v2.3 불꽃 쉐이더 API 검증 (toolkit 페이지 bowFlame) ──
    bf = p.get('bowFlame') or {}
    bfc = bf.get('checks') or {}
    bft = bf.get('tiers') or []
    bf_keys = ['tiersAuto', 'shaderGlsl', 'emberLadder', 'epicWeak', 'mythicAura', 'update', 'drawBoost', 'runtimeSwitch', 'optOff', 'reports']
    bf_ok = bf.get('allPass') is True and bfc.get('allPass') is True and len(bft) == 8 and all(bfc.get(k) is True for k in bf_keys)
    print(f"[v2.3] ⑧-j 활시위 불꽃 쉐이더 API (toolkit) : {'PASS' if bf_ok else 'FAIL'}  " +
          ' · '.join(f"{t.get('key')} {'ON' if t.get('active') else 'OFF'} 강도{t.get('baseIntensity', 0):.2f} 불씨{t.get('emberCount')}층{t.get('layers') and len(t.get('layers'))}" for t in bft))
    print(f"   update(dt) {((bf.get('update') or {}).get('t0'))}→{((bf.get('update') or {}).get('t1'))}s uniform {(bf.get('update') or {}).get('uniform')} · setDraw 강도 +{(bf.get('draw') or {}).get('intensityPct', 0):.0f}% 두께 +{(bf.get('draw') or {}).get('radiusPct', 0):.0f}% · setRarity 전환 {bfc.get('runtimeSwitch')} · flame:false OFF {bfc.get('optOff')}")
    if not bf_ok:
        print('   bowFlame failed checks:', [k for k in bf_keys if bfc.get(k) is not True])
    bs_fail += 0 if bf_ok else 1

    # ── ⑧-k bowstring-preview.html?view=rarity — 불꽃 켜진 8단계 + 피크 타임프레임 고정(update) ──
    fchk = rpage.get('flameChecks') or {}
    fchk_c = fchk.get('checks') or {}
    fchk_keys = ['tiersAuto', 'shaderGlsl', 'colors', 'intensityLadder', 'emberLadder', 'staticTiers', 'epicQuiet', 'mythicAura',
                 'update', 'drawBoost', 'runtimeSwitch', 'optOff', 'allReportsOk', 'frozen']
    rflame_ok = (fchk.get('allPass') is True and fchk_c.get('allPass') is True and all(fchk_c.get(k) is True for k in fchk_keys)
                 and rpage.get('flameFrozenT') is not None
                 and abs(float(rpage.get('flameFrozenT')) - float(rpage.get('flamePeakT') or 0)) < 1e-9
                 and len(rpage.get('flameTiers') or []) == 5)
    print(f"[v2.3] ⑧-k 등급 비교 페이지 불꽃 (view=rarity) : {'PASS' if rflame_ok else 'FAIL'}  frozen t={rpage.get('flameFrozenT')}s (피크 {rpage.get('flamePeakT')}s) · 불꽃 ON 등급 {[t.get('key') for t in (rpage.get('flameTiers') or [])]} · checks {sum(1 for v in fchk_c.values() if v)}/{len(fchk_c)} · 강도 (영웅→세트) {(fchk.get('epicIntensity') or 0):.2f}→{(fchk.get('setIntensity') or 0):.2f} · 불씨 {fchk.get('emberCounts')}")
    if not rflame_ok:
        print('   flame failed checks:', [k for k in fchk_keys if fchk_c.get(k) is not True], 'frozenT', rpage.get('flameFrozenT'), 'peakT', rpage.get('flamePeakT'))
    bs_fail += 0 if rflame_ok else 1

    # ── ⑧-l bowstring-preview.html?view=flame&t=피크 — 영웅·세트·전설·유니크·신화 5종 클로즈업 비교 ──
    flm = out.get('flame') or {}
    fp = flm.get('probe') or {}
    fv = fp.get('flameView') or {}
    fvc = fv.get('checks') or {}
    flbl = flm.get('labels') or {}
    fcards = flbl.get('cards') or []
    f_ko = ['영웅', '세트', '전설', '유니크', '신화']
    f_en = ['epic', 'set', 'legendary', 'unique', 'mythic']
    f_pal = ['#A855F7', '#10D97E', '#F5C542', '#FF6D1A', '#E53935']
    f_labels_ok = (len(fcards) == 5
                   and all(c.get('name') == f_ko[i] and c.get('en') == f_en[i] for i, c in enumerate(fcards))
                   and all(f_pal[i] in (c.get('foot') or '') for i, c in enumerate(fcards))
                   and all('불씨' in (c.get('foot') or '') for c in fcards)
                   and all(c.get('badge') == '🔥 불꽃 ON' for c in fcards)
                   and '영웅부터 약하게' in (flbl.get('infoText') or ''))
    ffonts = (flm.get('info') or {}).get('fonts') or []
    ftf_ok = any('NanumGothicDE' in str(f) and 'loaded' in str(f) for f in ffonts)
    peak_ref = float(flm.get('peakT') or 0)
    fcards_probe = fv.get('cards') or []
    flame_ok = (fp.get('version') == '2.3.0' and fp.get('view') == 'flame' and fp.get('ready') is True
                and fv.get('allPass') is True and fvc.get('allPass') is True
                and all(v is True for k, v in fvc.items() if k != 'allPass')
                and f_labels_ok and ftf_ok
                and len(fcards_probe) == 5
                and abs(float(fv.get('frozenT') if fv.get('frozenT') is not None else -1) - peak_ref) < 1e-9
                and all(abs(float(c.get('time', -1)) - peak_ref) < 1e-6 for c in fcards_probe)
                and all(abs(float(c.get('timeUniform', -1)) - peak_ref) < 1e-6 for c in fcards_probe)
                and not flm.get('console') and not flm.get('pageerrors') and not flm.get('http_errors')
                and not (fp.get('errors') or [])
                and len(fp.get('viewports') or []) == 5)
    print(f"[v2.3] ⑧-l 불꽃 5종 클로즈업 페이지 (view=flame&t={peak_ref}) : {'PASS' if flame_ok else 'FAIL'}  ready {flm.get('ready_seconds')}s · cards {len(fcards)}/5 · viewports {len(fp.get('viewports') or [])} · checks {sum(1 for v in fvc.values() if v)}/{len(fvc)} · labels {'OK' if f_labels_ok else 'NG'} · .ttf {'로드' if ftf_ok else '미로드'}")
    print(f"   불꽃 카드: " + ' · '.join(f"{(c.get('name') or '')}({c.get('key') or ''}) 강도{c.get('baseIntensity', 0):.2f} 불씨{c.get('emberCount')} t={c.get('time')}s" for c in fcards_probe))
    if not flame_ok:
        print('   flame view debug', json.dumps({'fvc': fvc, 'labels': flbl, 'console': flm.get('console'), 'pageerrors': flm.get('pageerrors'), 'http': flm.get('http_errors'), 'errors': fp.get('errors'), 'cards': fcards_probe}, ensure_ascii=False)[:1800])
    bs_fail += 0 if flame_ok else 1
    print(f"   산출: {args.flame_out} (1600×960) · probe {args.flame_probe}")
    fails += bs_fail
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
    print(f"ALL PASS · shots: {args.out} · {args.mobile_out} · {args.bow_out} · {args.rarity_out} · {args.flame_out} · probe: {args.probe} · {args.bow_probe} · {args.rarity_probe} · {args.flame_probe}")


if __name__ == '__main__':
    main()
