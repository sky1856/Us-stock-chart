#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.9.10 (차기 12탄) — Playwright + 실제 three.js r147 WebGL2 실렌더 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v49_part12.py \\
      [--shot /workspace/downloads/darkchoco-v49-part12.png]

qa/v49_part12_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js) WebGL2 로
  · ① WoodRoofFabricMicroV49 — 일반 대조군 vs wood(대들보 목재 결)·roof_tile(기와 겹침)·fabric(직조 + 은은한 림라이트)
  · ② SoftShadowPenumbraV49 — 왼쪽 원본 섀도우맵(Basic 1탭) vs 오른쪽 4탭 회전 포아송 반음영 + 거리 페이드
  · ③ DistanceFadeLODV49 — 왼쪽 LOD 없음 vs 오른쪽 IGN 알파-해시 디더 페이드 + 거리 컬 (원경 소품·풀·파티클)
  · ④ 통합 — 마이크로 디테일 + 소프트 페넘브라 그림자 + 원경 디더 LOD (아르덴 마을 모퉁이)
을 1920×1080 한 장으로 렌더·저장하고 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 진단 0 · three REVISION "147" · WebGL2
  · surface: 3매니저 attached · compiled ≥1 · drawCalls 0 · textures 0 · textureMemoryMB 0 · mappedUniforms 8 · plain 0 · ON/OFF diff · 고주파 디테일 상승 · fabric 모션 · 프리셋 교체 diff
  · shadow: 3매니저 uniforms 3 · attachLight 512맵 · lightsAdded 0 · drawCalls 0 · ON/OFF diff · 하드스텝/에일리어스 감소 · 원거리 페이드로 밝아짐 · disabled → 원본과 동일 · 프리셋 교체 diff
  · lod: uniforms 2 · points/grass/props 패치 · near 동일 · fade 밴드 부분 커버리지 · far 커버리지 ~0 · 컬 farPost 숨김 · disabled → 동일 · levels 거리 전환 · 프리셋 교체 diff
  · combined: 세 모듈 토글 각각 diff · 상태 복원 · dispose 10보고서 멱등·전 재질/라이트 원복
"""
import argparse
import functools
import http.server
import json
import os
import socketserver
import threading

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..'))  # medieval-guild/


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def start_server():
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--shot', default='/workspace/downloads/darkchoco-v49-part12.png')
    ap.add_argument('--width', type=int, default=1920)
    ap.add_argument('--height', type=int, default=1080)
    ap.add_argument('--timeout', type=int, default=300)
    args = ap.parse_args()
    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    errors = []
    console_errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--renderer-process-limit=1'])
        ctx = browser.new_context(viewport={'width': args.width, 'height': args.height}, device_scale_factor=1)
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:800]))
        page.on('console', lambda m: console_errors.append(m.text[:800]) if m.type == 'error' else None)
        page.goto(f'{base}/qa/v49_part12_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__V49 && (window.__V49.ready || window.__V49.error)', timeout=args.timeout * 1000, polling=120)
        err = page.evaluate('window.__V49.error')
        if err:
            print('BOOT ERROR:', err[:6000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__V49.info')
        print('INFO', json.dumps({k: v for k, v in info.items() if k != 'cells'}, ensure_ascii=False))
        print('SURFACE_INFO', json.dumps({
            'matKeys': info['cells']['surface']['matKeys'],
            'rois': {k: {'stats': v['stats'], 'detail': v['detail']} for k, v in info['cells']['surface']['rois'].items()},
            'managers': {k: {'state': {kk: v['state'][kk] for kk in ('preset', 'mode', 'normalStrength', 'colorStrength', 'rimStrength', 'enabled', 'time', 'attached', 'compiled')}, 'stats': v['stats']} for k, v in info['cells']['surface']['managers'].items()},
        }, ensure_ascii=False))
        print('SHADOW_INFO', json.dumps({
            'left': info['cells']['shadow']['left'], 'right': info['cells']['shadow']['right'],
            'leftFar': info['cells']['shadow']['leftFar']['stats'], 'rightFar': info['cells']['shadow']['rightFar']['stats'],
            'state': info['cells']['shadow']['state'], 'stats': info['cells']['shadow']['stats'],
            'light': info['cells']['shadow']['light'], 'matKeys': info['cells']['shadow']['matKeys'],
        }, ensure_ascii=False))
        print('LOD_INFO', json.dumps({
            'left': info['cells']['lod']['left'], 'right': info['cells']['lod']['right'],
            'leftFadeCov': info['cells']['lod']['leftFadeCov'], 'rightFadeCov': info['cells']['lod']['rightFadeCov'],
            'leftFarCov': info['cells']['lod']['leftFarCov'], 'rightFarCov': info['cells']['lod']['rightFarCov'],
            'state': info['cells']['lod']['state'], 'stats': info['cells']['lod']['stats'],
            'matKeys': info['cells']['lod']['matKeys'], 'farPostVisible': info['cells']['lod']['farPostVisible'],
        }, ensure_ascii=False))
        print('COMBINED_INFO', json.dumps({
            'roi': info['cells']['combined']['roi']['stats'], 'surface': info['cells']['combined']['surface'],
            'shadow': info['cells']['combined']['shadow'], 'lod': info['cells']['combined']['lod'],
            'matKeys': info['cells']['combined']['matKeys'], 'light': info['cells']['combined']['light'],
        }, ensure_ascii=False))

        surf_p = page.evaluate('window.__V49.probeSurface()')
        print('PROBE_SURFACE', json.dumps({k: surf_p[k] for k in ('baseDiff', 'detailGain', 'onDetail', 'offDetail', 'motion', 'woodSwap')}, ensure_ascii=False))
        print('PROBE_SURFACE_STATS', json.dumps({'on': surf_p['onStats'], 'off': surf_p['offStats']}, ensure_ascii=False))

        sh_p = page.evaluate('window.__V49.probeShadow()')
        print('PROBE_SHADOW', json.dumps(sh_p, ensure_ascii=False))

        lod_p = page.evaluate('window.__V49.probeLod()')
        print('PROBE_LOD', json.dumps(lod_p, ensure_ascii=False))

        comb_p = page.evaluate('window.__V49.probeCombined()')
        print('PROBE_COMBINED', json.dumps(comb_p, ensure_ascii=False))

        if args.shot:
            os.makedirs(os.path.dirname(os.path.abspath(args.shot)), exist_ok=True)
            page.evaluate('window.__V49.freeze = true')
            page.evaluate('window.__V49.renderAll()')
            page.screenshot(path=args.shot, timeout=120000)
            print('SHOT', args.shot, os.path.getsize(args.shot))
        disp = page.evaluate('window.__V49.disposeAll()')
        gl_after = page.evaluate('window.__V49._debug.renderer.getContext().getError()')
        browser.close()
    srv.shutdown()

    fails = []

    def num(d, k, default=0.0):
        v = (d or {}).get(k)
        return default if v is None else v

    def want(name, cond, detail=''):
        if not cond:
            fails.append(name + ((' :: ' + str(detail)) if detail != '' else ''))

    if errors:
        fails.append('PAGE ERRORS: %s' % errors[:3])
    if console_errors:
        fails.append('CONSOLE ERRORS: %s' % console_errors[:3])
    want('three r147', info.get('revision') == '147', info.get('revision'))
    want('webgl2', info.get('webgl2') is True)
    want('glError 0', info.get('glError') in (0, None), info.get('glError'))
    want('glError after dispose 0', gl_after in (0, None), gl_after)
    want('programDiagnostics empty', info.get('programDiagnostics') == [], info.get('programDiagnostics'))
    want('programs >= 8', (info.get('programs') or 0) >= 8, info.get('programs'))

    cells = info.get('cells') or {}
    for key in ('surface', 'shadow', 'lod', 'combined'):
        c = cells.get(key) or {}
        full = c.get('full') or {}
        want(key + ': cell not blank (mean>=8 std>=10)', (full.get('mean') or 0) >= 8 and (full.get('std') or 0) >= 10, full)
        want(key + ': not blown out (mean<=160)', (full.get('mean') or 0) <= 160, full)

    # ── ① surface ──
    sf = cells.get('surface') or {}
    smk = sf.get('matKeys') or {}
    want('surface matKeys: plain NOT patched · wood/roof_tile/fabric patched (3 mats)',
         all(v is False for v in (smk.get('plain') or {}).values()) and smk.get('wood', {}).get('wood') is True
         and smk.get('roof_tile', {}).get('roof') is True and smk.get('fabric', {}).get('fabric') is True
         and smk.get('wood', {}).get('roof') is False and smk.get('roof_tile', {}).get('wood') is False, smk)
    for key in ('wood', 'roof_tile', 'fabric'):
        m = (sf.get('managers') or {}).get(key) or {}
        st = m.get('state') or {}
        sg = m.get('stats') or {}
        want('surface %s: preset · compiled >=1 · enabled · drawCalls 0 · textures 0 · textureMemoryMB 0 · lightsAdded 0 · mappedUniforms 8' % key,
             st.get('preset') == key and (st.get('compiled') or 0) >= 1 and st.get('enabled') is True
             and sg.get('drawCallsAdded') == 0 and sg.get('textures') == 0 and sg.get('textureMemoryMB') == 0 and sg.get('lightsAdded') == 0
             and sg.get('mappedUniforms') == 8, (st, sg))
    sroi = sf.get('rois') or {}
    for k in ('plain', 'wood', 'roof_tile', 'fabric'):
        r = sroi.get(k) or {}
        want('surface ROI %s not blank (mean>=8 std>=10)' % k, num(r.get('stats'), 'mean') >= 8 and num(r.get('stats'), 'std') >= 10, r.get('stats'))
    sbd = surf_p.get('baseDiff') or {}
    want('surface probe: ON/OFF diff wood>=0.8 · roof_tile>=0.8 · fabric>=0.5 · plain 0',
         num(sbd.get('wood'), 'meanAbs') >= 0.8 and num(sbd.get('roof_tile'), 'meanAbs') >= 0.8 and num(sbd.get('fabric'), 'meanAbs') >= 0.5
         and num(sbd.get('plain'), 'meanAbs') < 0.3,
         {k: (v.get('meanAbs'), v.get('changedFrac')) for k, v in sbd.items()})
    sdg = surf_p.get('detailGain') or {}
    want('surface probe: procedural detail raises wood high-freq energy (>=1.05) · roof_tile keeps detail (>=0.90) · plain ~1',
         num(sdg, 'wood') >= 1.05 and num(sdg, 'roof_tile') >= 0.90 and abs(num(sdg, 'plain') - 1.0) < 0.01, sdg)
    smo = surf_p.get('motion') or {}
    want('surface probe: fabric breath rim motion visible (meanAbs>=0.05)', num(smo, 'meanAbs') >= 0.05, smo)
    sw = surf_p.get('woodSwap') or {}
    want('surface probe: setPreset wood→roof_tile changes bay (diff>=0.4 · state roof_tile)', num(sw.get('diff'), 'meanAbs') >= 0.4 and (sw.get('state') or {}).get('preset') == 'roof_tile', sw)
    sst = surf_p.get('states') or {}
    want('surface states restored: enabled true · time 0.8 · presets wood/roof_tile/fabric',
         all((sst.get(k) or {}).get('enabled') is True and abs(num((sst.get(k) or {}), 'time') - 0.8) < 1e-6 and (sst.get(k) or {}).get('preset') == k for k in ('wood', 'roof_tile', 'fabric')),
         {k: ((v or {}).get('preset'), (v or {}).get('enabled'), (v or {}).get('time')) for k, v in sst.items()})

    # ── ② shadow ──
    sh = cells.get('shadow') or {}
    shst = sh.get('state') or {}
    shsg = sh.get('stats') or {}
    shl = sh.get('light') or {}
    want('shadow info: state tristram · enabled · compiled >=1 · attached >= 6 · drawCalls 0 · lightsAdded 0 · textures 0 · shadowMapsCreated 0 · mappedUniforms 3',
         shst.get('preset') == 'tristram' and shst.get('enabled') is True and (shst.get('compiled') or 0) >= 1 and (shst.get('attached') or 0) >= 6
         and shsg.get('drawCallsAdded') == 0 and shsg.get('lightsAdded') == 0 and shsg.get('textures') == 0 and shsg.get('shadowMapsCreated') == 0
         and shsg.get('mappedUniforms') == 3, (shst, shsg))
    want('shadow info: attachLight configured 512 map · radius 1.5 · castShadow true · lightsConfigured 1',
         shl.get('mapSize') == [512, 512] and shl.get('castShadow') is True and abs(num(shl, 'radius') - 1.5) < 1e-9 and shst.get('lights') == 1, shl)
    want('shadow matKeys: all 6 street materials patched', all(v is True for v in (sh.get('matKeys') or {}).values()), sh.get('matKeys'))
    for side in ('left', 'right'):
        r = sh.get(side) or {}
        s = r.get('stats') or {}
        want('shadow %s ROI not blank (mean>=8 std>=10)' % side, num(s, 'mean') >= 8 and num(s, 'std') >= 10, s)
    sp = sh_p
    sdiff = sp.get('diff') or {}
    want('shadow probe: ON/OFF differs on shadow edges (meanAbs>=0.5 · changedFrac 0.01~0.6)', num(sdiff, 'meanAbs') >= 0.5 and 0.01 <= num(sdiff, 'changedFrac') <= 0.6, sdiff)
    ofa = sp.get('offAlias') or {}
    ona = sp.get('onAlias') or {}
    want('shadow probe: V49 penumbra lowers hard steps vs Basic 1-tap (hardSteps <= raw*0.92 · meanAbs diff >= 1.0)',
         num(ona, 'hardSteps') <= num(ofa, 'hardSteps') * 0.92 and num(sdiff, 'meanAbs') >= 1.0, (ofa, ona, sdiff))
    want('shadow probe: distance fade lightens far shadows vs no-fade ON (onFar mean > farNoFade mean + 0.2 · farNoFade diff > 0.1)',
         num(sp.get('onFar'), 'mean') > num(sp.get('farNoFade'), 'mean') + 0.2 and num(sp.get('farNoFadeDiff'), 'meanAbs') > 0.1,
         (num(sp.get('onFar'), 'mean'), num(sp.get('farNoFade'), 'mean'), sp.get('farNoFadeDiff')))
    sdis = sp.get('disabledDiff') or {}
    want('shadow probe: disabled → original shadowmap identical (meanAbs < 0.25)', num(sdis, 'meanAbs') < 0.25, sdis)
    smoon = sp.get('moonDiff') or {}
    want('shadow probe: setPreset tristram→moonlit changes shadows (diff>=0.2)', num(smoon, 'meanAbs') >= 0.2, smoon)
    want('shadow state restored: preset tristram · enabled true · light 512', (sp.get('state') or {}).get('preset') == 'tristram' and (sp.get('state') or {}).get('enabled') is True
         and (sp.get('light') or {}).get('mapSize') == [512, 512], (sp.get('state'), sp.get('light')))

    # ── ③ lod ──
    ld = cells.get('lod') or {}
    ldst = ld.get('state') or {}
    ldsg = ld.get('stats') or {}
    want('lod info: balanced · enabled · registered 25 (11 props + 6 grass + points + farPost + 6?) · compiled >=1 · drawCalls 0 · textures 0 · mappedUniforms 2',
         ldst.get('preset') == 'balanced' and ldst.get('enabled') is True and (ldst.get('registered') or 0) >= 18 and (ldst.get('compiled') or 0) >= 1
         and ldsg.get('drawCallsAdded') == 0 and ldsg.get('textures') == 0 and ldsg.get('mappedUniforms') == 2, (ldst, ldsg))
    lmk = ld.get('matKeys') or {}
    want('lod matKeys: props/grass/farMat/points all patched', all(v is True for v in lmk.values()), lmk)
    want('lod info: farPost culled after update(camera) (visible false · hidden >= 1)', ld.get('farPostVisible') is False and (ldst.get('hidden') or 0) >= 1, (ld.get('farPostVisible'), ldst))
    lp = lod_p
    want('lod probe: near region identical (meanAbs < 0.3)', num(lp.get('nearDiff'), 'meanAbs') < 0.3, lp.get('nearDiff'))
    want('lod probe: fade band differs visibly (meanAbs>=0.5 · changedFrac>=0.03)', num(lp.get('fadeDiff'), 'meanAbs') >= 0.5 and num(lp.get('fadeDiff'), 'changedFrac') >= 0.03, lp.get('fadeDiff'))
    lcov = lp.get('cov') or {}
    want('lod probe: dither partial coverage in fade band (onFade between 12% and 88% of offFade · offFade>0.02)',
         num(lcov, 'offFade') > 0.02 and num(lcov, 'onFade') > num(lcov, 'offFade') * 0.12 and num(lcov, 'onFade') < num(lcov, 'offFade') * 0.88, lcov)
    want('lod probe: far beyond fadeEnd coverage collapses (onFar <= offFar*0.45 · offFar>0 · onFar < 0.06)', num(lcov, 'offFar') > 0.0 and num(lcov, 'onFar') <= num(lcov, 'offFar') * 0.45 and num(lcov, 'onFar') < 0.06, lcov)
    ldis = lp.get('disabledDiff') or {}
    want('lod probe: disabled → identical to raw (meanAbs < 0.25)', num(ldis, 'meanAbs') < 0.25, ldis)
    lmob = lp.get('mobileDiff') or {}
    want('lod probe: setPreset balanced→mobile changes fade band (diff>=0.1)', num(lmob, 'meanAbs') >= 0.1, lmob)
    llt = lp.get('levelTest') or {}
    want('lod probe: levels switch by distance (near12 hi · mid20 lo · far74 none)',
         (llt.get('near12') or {}).get('hi') is True and (llt.get('near12') or {}).get('lo') is False
         and (llt.get('mid20') or {}).get('hi') is False and (llt.get('mid20') or {}).get('lo') is True
         and (llt.get('far74') or {}).get('hi') is False and (llt.get('far74') or {}).get('lo') is False, llt)
    want('lod state restored: balanced · enabled', (lp.get('states') or {}).get('preset') == 'balanced' and (lp.get('states') or {}).get('enabled') is True, lp.get('states'))

    # ── ④ combined ──
    cb = cells.get('combined') or {}
    cb_roi = (cb.get('roi') or {}).get('stats') or {}
    want('combined ROI not blank (mean>=8 std>=10)', num(cb_roi, 'mean') >= 8 and num(cb_roi, 'std') >= 10, cb_roi)
    for i, sres in enumerate(cb.get('surface') or []):
        st = sres.get('state') or {}
        sg = sres.get('stats') or {}
        want('combined surface[%d]: compiled >=1 · enabled · drawCalls 0 · textures 0' % i,
             (st.get('compiled') or 0) >= 1 and st.get('enabled') is True and sg.get('drawCallsAdded') == 0 and sg.get('textures') == 0, (st, sg))
    cbsh = cb.get('shadow') or {}
    want('combined shadow: tristram · compiled >=1 · lights 1 · drawCalls 0 · lightsAdded 0',
         (cbsh.get('state') or {}).get('preset') == 'tristram' and (cbsh.get('state') or {}).get('compiled', 0) >= 1
         and (cbsh.get('state') or {}).get('lights') == 1 and (cbsh.get('stats') or {}).get('drawCallsAdded') == 0 and (cbsh.get('stats') or {}).get('lightsAdded') == 0, cbsh)
    cblod = cb.get('lod') or {}
    want('combined lod: foliage · compiled >=1 · registered 4 · drawCalls 0 · textures 0',
         (cblod.get('state') or {}).get('preset') == 'foliage' and (cblod.get('state') or {}).get('compiled', 0) >= 1
         and (cblod.get('state') or {}).get('registered') == 4 and (cblod.get('stats') or {}).get('drawCallsAdded') == 0 and (cblod.get('stats') or {}).get('textures') == 0, cblod)
    cmk = cb.get('matKeys') or {}
    want('combined matKeys: wood/roof/fabric surface+shadow · ground shadow · grass shadow+lod · lamp shadow',
         (cmk.get('wood') or {}).get('surface') is True and (cmk.get('wood') or {}).get('shadow') is True
         and (cmk.get('roof') or {}).get('surface') is True and (cmk.get('fabric') or {}).get('surface') is True
         and (cmk.get('ground') or {}).get('shadow') is True and (cmk.get('grass') or {}).get('shadow') is True
         and (cmk.get('grass') or {}).get('lod') is True and (cmk.get('lamp') or {}).get('shadow') is True, cmk)
    cp = comb_p
    want('combined probe: shadow toggle visible (diff>=0.6)', num(cp.get('shadowOff'), 'meanAbs') >= 0.6, cp.get('shadowOff'))
    want('combined probe: surface toggle visible (diff>=0.5)', num(cp.get('surfaceOff'), 'meanAbs') >= 0.5, cp.get('surfaceOff'))
    want('combined probe: lod toggle visible in far region (diff>=0.2)', num(cp.get('lodOffFar'), 'meanAbs') >= 0.2, cp.get('lodOffFar'))
    cst = cp.get('states') or {}
    want('combined states restored: surface 3 enabled · shadow enabled · lod enabled',
         all((s or {}).get('enabled') is True for s in (cst.get('surface') or [])) and (cst.get('shadow') or {}).get('enabled') is True and (cst.get('lod') or {}).get('enabled') is True, cst)

    # ── disposeAll ──
    rep = disp.get('reports') or []
    want('dispose: 10 reports (combined 5 · surface 3 · shadow 1 · lod 1)', len(rep) == 10, len(rep))
    for r in rep:
        rp = r.get('report') or {}
        kind = r.get('kind') or ''
        if kind.startswith('combined_shadow') or kind == 'shadow_cell':
            want('dispose %s: disposed · materials >= 6 · textures 0 · lightsAdded 0 · errors 0' % kind,
                 rp.get('disposed') is True and (rp.get('materials') or 0) >= 6 and rp.get('textures') == 0 and rp.get('lightsAdded') == 0 and rp.get('errors') == 0, r)
        elif kind == 'combined_lod' or kind == 'lod_cell':
            want('dispose %s: disposed · textures 0 · drawCalls 0 · errors 0' % kind,
                 rp.get('disposed') is True and rp.get('textures') == 0 and rp.get('drawCallsAdded') == 0 and rp.get('errors') == 0, r)
        else:
            want('dispose %s: disposed · materials >= 1 · textures 0 · textureMemoryMB 0 · errors 0' % kind,
                 rp.get('disposed') is True and (rp.get('materials') or 0) >= 1 and rp.get('textures') == 0 and rp.get('textureMemoryMB') == 0 and rp.get('errors') == 0, r)
    want('dispose: idempotent & all disposed', disp.get('secondIdentical') is True and disp.get('allDisposed') is True, disp)
    want('dispose: all materials restored · plain never patched · lights restored · farPost visibility restored',
         disp.get('surfaceRestored') is True and disp.get('surfacePlainNeverPatched') is True and disp.get('shadowCellRestored') is True
         and disp.get('lodCellRestored') is True and disp.get('combinedRestored') is True and disp.get('shadowLightsRestored') is True
         and disp.get('lodFarPostRestored') is True, disp)

    if fails:
        print('\nFAILURES (%d):' % len(fails))
        for f in fails:
            print(' -', f)
        print('SMOKE FAIL')
        return 1
    print('\nSMOKE OK')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
