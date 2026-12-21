#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.9 4탄 — Playwright + 실제 three.js r147 WebGL2 실렌더 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v49_part4.py \
      [--shot /workspace/downloads/darkchoco-v49-part4.png]

qa/v49_part4_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js) WebGL2 로
  · ① FogOfWarV49 — DataTexture 탐험 마스크 + 1드로우콜 오버레이 + getMinimapBitmap()/minimapTexture
  · ② CombatGroundDecalsV49 — 혈흔 · 화염 그을림 · 서리 3종 절차 데칼 + 15초 유지 → 페이드 타임라인
  · ③ CrowdRVO2DV49 — 44마리 몰림 회피 OFF vs ON (ORCA + 분리 반발)
을 1920×1080 한 장으로 렌더·저장하고 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 진단 0 · three REVISION "147" · WebGL2
  · fog: 밝기 상태(플레이어 1 · 지나온 자리 0.5 · 미탐험 0) · DataTexture 128² · 픽셀 모션 · 오버레이 ON/OFF 차 · revealAt · reset 복원
  · minimap: 비트맵 3색 팔레트([238,224,178]/[70,88,118]/[4,6,12]) · revision · 화면·데이터 모션 · minimapTexture 사용
  · decals: 1드로우콜 128슬롯 InstancedMesh · 절차 텍스처 3종 96² · 15초 유지 → 3초 페이드 알파 곡선(0.94→0.47→<0.02) · 픽셀 페이드 감소 · 3종 클러스터 색 서명
  · crowd: OFF 겹침 ≥ 900 vs ON 겹침 0 · 최소거리비 ≥ 0.98 · 목표 반경 팩 · 결정론 · 50마리 < 0.1ms/step · 화면 픽셀 분포(스프레드)
  · disposeAll: fog 1 + decals 1 + crowd 2 = 4 핸들 각 1회 해제·멱등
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
    ap.add_argument('--shot', default='/workspace/downloads/darkchoco-v49-part4.png')
    ap.add_argument('--width', type=int, default=1920)
    ap.add_argument('--height', type=int, default=1080)
    ap.add_argument('--timeout', type=int, default=300)
    args = ap.parse_args()
    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    errors = []
    console_errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = browser.new_context(viewport={'width': args.width, 'height': args.height}, device_scale_factor=1)
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:800]))
        page.on('console', lambda m: console_errors.append(m.text[:800]) if m.type == 'error' else None)
        page.goto(f'{base}/qa/v49_part4_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__V49 && (window.__V49.ready || window.__V49.error)', timeout=args.timeout * 1000, polling=120)
        err = page.evaluate('window.__V49.error')
        if err:
            print('BOOT ERROR:', err[:5000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__V49.info')
        print('INFO', json.dumps({k: v for k, v in info.items() if k != 'cells'}, ensure_ascii=False))
        print('FOG_INFO', json.dumps(info['cells']['fog'].get('fog'), ensure_ascii=False))
        print('DECAL_INFO', json.dumps(info['cells']['decals'].get('decal'), ensure_ascii=False))
        print('CROWD_INFO', json.dumps(info['cells']['crowd'].get('crowd'), ensure_ascii=False))

        fog = page.evaluate('window.__V49.probeFog()')
        print('PROBE_FOG', json.dumps(fog, ensure_ascii=False))
        minimap = page.evaluate('window.__V49.probeMinimap()')
        print('PROBE_MINIMAP', json.dumps(minimap, ensure_ascii=False))
        decals = page.evaluate('window.__V49.probeDecals()')
        print('PROBE_DECALS', json.dumps(decals, ensure_ascii=False))
        crowd = page.evaluate('window.__V49.probeCrowd()')
        print('PROBE_CROWD', json.dumps(crowd, ensure_ascii=False))

        if args.shot:
            os.makedirs(os.path.dirname(os.path.abspath(args.shot)), exist_ok=True)
            page.evaluate('window.__V49.freeze = true')
            page.evaluate('window.__V49.renderAt(2.35)')
            page.screenshot(path=args.shot, timeout=120000)
            print('SHOT', args.shot, os.path.getsize(args.shot))
        disp = page.evaluate('window.__V49.disposeAll()')
        gl_after = page.evaluate('window.__V49._debug.renderer.getContext().getError()')
        browser.close()
    srv.shutdown()

    fails = []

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
    want('programs >= 6', (info.get('programs') or 0) >= 6, info.get('programs'))

    cells = info.get('cells') or {}
    for key in ('fog', 'minimap', 'decals', 'crowd'):
        c = cells.get(key) or {}
        full = c.get('full') or {}
        roi = c.get('roi') or {}
        want(key + ': cell not blank (mean>=8 std>=10)', (full.get('mean') or 0) >= 8 and (full.get('std') or 0) >= 10, full)
        want(key + ': not blown out (mean<=140)', (full.get('mean') or 0) <= 140, full)
        want(key + ': ROI visible (mean>=8 std>=8)', (roi.get('mean') or 0) >= 8 and (roi.get('std') or 0) >= 8, roi)

    # ── ① fog info ──
    fgi = (cells.get('fog') or {}).get('fog') or {}
    st = fgi.get('stats') or {}
    want('fog: 1/1/1 drawcall · 2 textures · res 128', st.get('geometries') == 1 and st.get('materials') == 1 and st.get('meshes') == 1
         and st.get('drawCalls') == 1 and st.get('textures') == 2 and st.get('resolution') == 128, st)
    want('fog: overlay shaders wired · transparent', fgi.get('shaders') is True and fgi.get('transparent') is True)
    want('fog: dataTexture 128', fgi.get('texSize') == 128)
    atp = fgi.get('atPlayer') or {}
    ats = fgi.get('atStart') or {}
    atc = fgi.get('atCorner') or {}
    atf = fgi.get('atFar') or {}
    want('fog info: at player visible ~1 · light ~1', (atp.get('visibility') or 0) > 0.95 and (atp.get('light') or 0) > 0.95, atp)
    want('fog info: at start explored ≥0.7 · visibility 0 · light≈0.5×explored', (ats.get('explored') or 0) >= 0.7 and ats.get('visibility') == 0
         and 0.3 <= (ats.get('light') or 0) <= 0.56, ats)
    want('fog info: far / corner unexplored → light 0', (atc.get('light') or 0) == 0 and (atf.get('light') or 0) == 0, (atc, atf))
    want('fog info: explored ratio 4%~40%', 0.04 <= (fgi.get('exploredRatio') or 0) <= 0.4, fgi.get('exploredRatio'))
    want('fog info: vision radius 7.5 · opacity .96 · visible', fgi.get('visionRadius') == 7.5 and abs((fgi.get('opacity') or 0) - 0.96) < 1e-6 and fgi.get('overlayVisible') is True)

    # ── ① minimap info ──
    mmi = fgi.get('minimap') or {}
    want('minimap info: 64×64 bitmap · revision > 0', mmi.get('width') == 64 and mmi.get('height') == 64 and (mmi.get('revision') or 0) > 0, mmi)
    want('minimap info: visible & explored pixels present, unexplored remains', (mmi.get('visiblePixels') or 0) > 0 and (mmi.get('exploredPixels') or 0) > 0
         and (mmi.get('visiblePixels') or 0) + (mmi.get('exploredPixels') or 0) < 64 * 64, mmi)
    pv = mmi.get('pxVisible') or [0, 0, 0, 0]
    pe = mmi.get('pxExplored') or [0, 0, 0, 0]
    pc = mmi.get('pxCorner') or [255, 255, 255, 255]
    want('minimap info: visible pixel ≈ [238,224,178]', abs(pv[0] - 238) <= 22 and abs(pv[1] - 224) <= 22 and abs(pv[2] - 178) <= 22 and pv[3] == 255, pv)
    want('minimap info: explored pixel ≈ [70,88,118]', abs(pe[0] - 70) <= 26 and abs(pe[1] - 88) <= 26 and abs(pe[2] - 118) <= 26 and pe[3] == 255, pe)
    want('minimap info: corner unexplored = [4,6,12]', pc[0] == 4 and pc[1] == 6 and pc[2] == 12 and pc[3] == 255, pc)

    # ── ① probeFog ──
    want('fog: motion by moving player (meanAbs>=0.4 changed>=0.03)', ((fog.get('motion') or {}).get('meanAbs') or 0) >= 0.4 and ((fog.get('motion') or {}).get('changedFrac') or 0) >= 0.03, fog.get('motion'))
    want('fog: overlay on/off visible (meanAbs>=1.5)', ((fog.get('overlayOnOff') or {}).get('meanAbs') or 0) >= 1.5, fog.get('overlayOnOff'))
    fps = fog.get('playerState') or {}
    fss = fog.get('startState') or {}
    fcs = fog.get('cornerState') or {}
    want('fog probe: player light > 0.95 · start explored ≥0.7 & light≈half · corner light 0', (fps.get('light') or 0) > 0.95
         and (fss.get('explored') or 0) >= 0.7 and 0.3 <= (fss.get('light') or 0) <= 0.56 and (fcs.get('light') or 0) == 0, (fps, fss, fcs))
    st_on = fog.get('statsOn') or {}
    st_off = fog.get('statsOff') or {}
    want('fog probe: renders darker with overlay on (dark pixels on > off)', (st_on.get('dark') or 0) > (st_off.get('dark') or 0) + 0.02, (st_on.get('dark'), st_off.get('dark')))
    st_vis = fog.get('statsVis') or {}
    st_cor = fog.get('statsCorner') or {}
    want('fog probe: visible circle pixels brighter than unexplored corner', (st_vis.get('mean') or 0) > max(30.0, (st_cor.get('mean') or 0) * 2.0), (st_vis.get('mean'), st_cor.get('mean')))
    rv = fog.get('reveal') or {}
    want('fog probe: revealAt reveals unseen spot (explored ~1 · light ~0.5 · vis 0)', rv.get('before') == 0 and rv.get('revealed') is True
         and (rv.get('afterExplored') or 0) > 0.9 and abs((rv.get('afterLight') or 0) - 0.5 * (rv.get('afterExplored') or 0)) < 0.03 and rv.get('afterVis') == 0, rv)
    want('fog probe: reset+replay keeps explored ratio stable', 0.04 <= (fog.get('exploredRatio') or 0) <= 0.4, fog.get('exploredRatio'))

    # ── ① minimap probe ──
    want('minimap: bitmap & screen animate with player (data bytes changed · screen diff>=0.2)', (minimap.get('dataChangedBytes') or 0) > 100
         and ((minimap.get('screenDiff') or {}).get('meanAbs') or 0) >= 0.2, (minimap.get('dataChangedBytes'), minimap.get('screenDiff')))
    want('minimap: map plane uses fog.minimapTexture', minimap.get('mapIsMinimapTexture') is True)
    mroi = minimap.get('roiStats') or {}
    want('minimap cell: 3 palette colors visible on screen', (mroi.get('parchment') or 0) >= 0.003 and (mroi.get('blue') or 0) >= 0.01 and (mroi.get('dark') or 0) >= 0.15, mroi)
    want('minimap: bitmap pix consistent with info', minimap.get('width') == 64 and (minimap.get('visiblePixels') or 0) > 0 and (minimap.get('exploredPixels') or 0) > 0)

    # ── ② decals info ──
    di = (cells.get('decals') or {}).get('decal') or {}
    ds = di.get('stats') or {}
    dg = di.get('getStats') or {}
    want('decals: 1/1/1 drawcall · 3 textures · capacity 128 · InstancedMesh', ds.get('geometries') == 1 and ds.get('materials') == 1 and ds.get('meshes') == 1
         and ds.get('drawCalls') == 1 and ds.get('textures') == 3 and ds.get('capacity') == 128 and di.get('instanced') is True and di.get('meshCount') == 128, ds)
    want('decals: 3 procedural DataTextures 96² RGBA', len(di.get('textures') or []) == 3 and all(t.get('size') == 96 and t.get('bytes') == 96 * 96 * 4 for t in di.get('textures') or []), di.get('textures'))
    want('decals: shaders wired · transparent', di.get('shaders') is True and di.get('transparent') is True)
    want('decals: alive 19 at t=18.5 (5 timeline + 14 cluster) · time 18.5', di.get('alive') == 19 and abs((di.get('time') or 0) - 18.5) < 0.05, (di.get('alive'), di.get('time')))
    tl = di.get('timelineSlots') or []
    want('decals: timeline slots 5', len(tl) == 5 and len(set(tl)) == 5, tl)

    # ── ② probeDecals ──
    tl_now = decals.get('timeline') or []
    want('decals probe: timeline has 5 alive decals at 18.5', len(tl_now) == 5 and all(i.get('active') for i in tl_now), tl_now)
    if len(tl_now) == 5:
        want('decals probe: fresh age 0.3 · alpha 0.94', abs(tl_now[0].get('age', 9) - 0.3) < 0.02 and abs(tl_now[0].get('alpha', 0) - 0.94) < 0.02, tl_now[0])
        want('decals probe: age 8.0 / 14.6 still full alpha 0.94 (15초 유지)', abs(tl_now[1].get('age', 0) - 8.0) < 0.03 and abs(tl_now[1].get('alpha', 0) - 0.94) < 0.02
             and abs(tl_now[2].get('age', 0) - 14.6) < 0.03 and abs(tl_now[2].get('alpha', 0) - 0.94) < 0.02, (tl_now[1], tl_now[2]))
        want('decals probe: age 16.5 fading to half (alpha ≈ 0.47)', abs(tl_now[3].get('age', 0) - 16.5) < 0.03 and abs(tl_now[3].get('alpha', 0) - 0.47) < 0.03, tl_now[3])
        want('decals probe: age 17.4 almost gone (0 < alpha < 0.15)', abs(tl_now[4].get('age', 0) - 17.4) < 0.03 and 0 < tl_now[4].get('alpha', 9) < 0.15, tl_now[4])
    dfh = decals.get('fadeDiffFullVsHalf') or {}
    dhg = decals.get('fadeDiffHalfVsGone') or {}
    dfg = decals.get('fadeDiffFullVsGone') or {}
    want('decals probe: fade visible in pixels full→half (meanAbs>=0.4)', (dfh.get('meanAbs') or 0) >= 0.4, dfh)
    want('decals probe: fade continues half→gone (meanAbs>=0.15)', (dhg.get('meanAbs') or 0) >= 0.15, dhg)
    want('decals probe: full→gone diff > full→half', (dfg.get('meanAbs') or 0) > (dfh.get('meanAbs') or 0), (dfg.get('meanAbs'), dfh.get('meanAbs')))
    fred = decals.get('fadeRed') or {}
    want('decals probe: red pixels decrease through fade (full > half > gone)', (fred.get('full') or 0) > (fred.get('half') or 0) > (fred.get('gone') or 0), fred)
    al = decals.get('alive') or {}
    want('decals probe: alive 18→19→18 (born 18.2 joins, born 1.1 expires at 19.1)', al.get('at17') == 18 and al.get('at185') == 19 and al.get('at199') == 18, al)
    want('decals probe: toggle on/off visible (meanAbs>=1.5)', ((decals.get('toggleDiff') or {}).get('meanAbs') or 0) >= 1.5, decals.get('toggleDiff'))
    cl = decals.get('cluster') or {}
    bl = cl.get('blood') or {}
    sc = cl.get('scorch') or {}
    fr = cl.get('frost') or {}
    want('decals probe: blood cluster adds red pixels', ((bl.get('on') or {}).get('red') or 0) > ((bl.get('off') or {}).get('red') or -1) + 0.01, (bl.get('on', {}).get('red'), bl.get('off', {}).get('red')))
    want('decals probe: frost cluster adds blue pixels', ((fr.get('on') or {}).get('blue') or 0) > ((fr.get('off') or {}).get('blue') or -1) + 0.01, (fr.get('on', {}).get('blue'), fr.get('off', {}).get('blue')))
    want('decals probe: scorch cluster darkens floor (mean lower)', ((sc.get('on') or {}).get('mean') or 999) < ((sc.get('off') or {}).get('mean') or 0) - 1.0, (sc.get('on', {}).get('mean'), sc.get('off', {}).get('mean')))

    # ── ③ crowd info + probe ──
    ci = (cells.get('crowd') or {}).get('crowd') or {}
    con = ci.get('on') or {}
    coff = ci.get('off') or {}
    want('crowd info: OFF collapsed (overlaps>=900 · meanGoalDist<0.01)', (coff.get('overlaps') or 0) >= 900 and isinstance(coff.get('meanGoalDist'), (int, float)) and coff.get('meanGoalDist') < 0.01, coff)
    want('crowd info: ON overlap 0 · minDistRatio>=0.98 · meanGoalDist 1.8~4.0', con.get('overlaps') == 0 and (con.get('minDistRatio') or 0) >= 0.98
         and 1.8 <= (con.get('meanGoalDist') or 0) <= 4.0, con)
    want('crowd info: marker instanced mesh 88', ci.get('markerCount') == 88)
    pon = crowd.get('pxOn') or {}
    poff = crowd.get('pxOff') or {}
    want('crowd probe: OFF/ON measures', (crowd.get('off') or {}).get('overlaps', 0) >= 900 and (crowd.get('on') or {}).get('overlaps', 9) == 0
         and ((crowd.get('on') or {}).get('minDistRatio') or 0) >= 0.98, (crowd.get('on'), crowd.get('off')))
    want('crowd probe: deterministic bit-exact re-run', crowd.get('determinism') is True)
    perf50 = crowd.get('perf50') or 999
    want('crowd probe: 50 agents avg step < 0.1ms', perf50 < 0.1, perf50)
    want('crowd probe: 50-agent measure overlap 0', (crowd.get('perf50Measure') or {}).get('overlaps') == 0 and ((crowd.get('perf50Measure') or {}).get('minDistRatio') or 0) >= 0.98, crowd.get('perf50Measure'))
    want('crowd probe: pixel spread ON > OFF × 1.8 (de-overlap on screen)', (pon.get('spread') or 0) > (poff.get('spread') or 0) * 1.8 and (pon.get('count') or 0) > 200 and (poff.get('count') or 0) > 200, (pon, poff))
    want('crowd probe: solver spread ON > 1.5m · OFF < 0.2m', (crowd.get('spreadOn') or 0) > 1.5 and isinstance(crowd.get('spreadOff'), (int, float)) and crowd.get('spreadOff') < 0.2, (crowd.get('spreadOn'), crowd.get('spreadOff')))

    # ── disposeAll ──
    reports = disp.get('reports') or []
    want('dispose: 4 reports (fog · decals · crowd on/off)', len(reports) == 4, len(reports))
    for r in reports:
        rep = r.get('report') or {}
        if r.get('kind') == 'fog_of_war':
            want('dispose fog: 1 geom 1 mat 2 tex · removed parent · same report', rep.get('disposed') is True and rep.get('geometries') == 1
                 and rep.get('materials') == 1 and rep.get('textures') == 2 and rep.get('removedFromParent') == 1 and r.get('same') is True
                 and r.get('isDisposed') is True and rep.get('errors') == 0, r)
        elif r.get('kind') == 'combat_ground_decals':
            want('dispose decals: 1 geom 1 mat 3 tex · removed parent · same report', rep.get('disposed') is True and rep.get('geometries') == 1
                 and rep.get('materials') == 1 and rep.get('textures') == 3 and rep.get('removedFromParent') == 1 and r.get('same') is True
                 and r.get('isDisposed') is True and rep.get('errors') == 0, r)
        else:
            want('dispose %s %s: clean' % (r.get('kind'), r.get('key')), rep.get('disposed') is True and r.get('same') is True and r.get('isDisposed') is True, r)
    want('dispose: idempotent & all disposed', disp.get('secondIdentical') is True and disp.get('allDisposed') is True, disp)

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
