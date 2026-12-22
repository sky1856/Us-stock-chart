#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.9.17 (차기 19탄) — Playwright + 실제 three.js r147 WebGL2 실렌더 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v49_part19.py \\
      [--shot /workspace/downloads/darkchoco-v49-part19.png]

qa/v49_part19_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js) WebGL2 로
  · ① CatacombLightShaftsV49 — 창살 빛줄기 3스테이션(catacomb 웜 · sanctum 쿨 · crypt 바이올렛) + 부유 먼지
  · ② WaterStepRippleV49 — 젖은 돌판 위 발밑 동심원 물결 링(최대 8링 풀 · 1드로우콜) + 반경/알파 커브
  · ③ BossPhaseAtmosphereV49 — 보스 아레나 phase1 → phase2 → enrage 안개·하늘·키라이트 색온도 3스트립
  · ④ 통합 — 빛줄기 성소 + 발밑 물결 + 보스 페이즈 분위기(phase1→phase2 50%)가 함께 구동
을 1920×1080 한 장으로 렌더·저장하고 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 진단 0 · three REVISION "147" · WebGL2
  · shafts   : 스테이션 ROI 렌더 · ON/OFF diff · 모션 diff · uniform 9 · drawCalls 2 · textures 0 · CPU 미러(edge/fresnel/상하 fade)
  · ripples  : 트레일 ROI 렌더 · clear OFF diff · 모션 diff · 8슬롯 재사용(recycles) · uniform 4 · 1드로우콜 · CPU 미러
  · phase    : 3스트립 렌더 · 색온도(K) 단조 · 팔레트 hex · 전환 50% CPU 미러 일치 · 완료 시 phase2 스트립 일치 · 원본 복원
  · combined : 빛줄기/물결/분위기 토글 diff · 상태·stats · dispose 10보고서 멱등 · 그룹 제거 · 씬 원본 원복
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
    ap.add_argument('--shot', default='/workspace/downloads/darkchoco-v49-part19.png')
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
        page.goto(f'{base}/qa/v49_part19_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__V49 && (window.__V49.ready || window.__V49.error)', timeout=args.timeout * 1000, polling=120)
        err = page.evaluate('window.__V49.error')
        if err:
            print('BOOT ERROR:', err[:6000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__V49.info')
        print('INFO', json.dumps({k: v for k, v in info.items() if k != 'cells'}, ensure_ascii=False))
        print('SHAFTS_INFO', json.dumps(info['cells']['shafts'], ensure_ascii=False))
        print('RIPPLES_INFO', json.dumps(info['cells']['ripples'], ensure_ascii=False))
        print('PHASE_INFO', json.dumps(info['cells']['phase'], ensure_ascii=False))
        print('COMBINED_INFO', json.dumps(info['cells']['combined'], ensure_ascii=False))

        ps = page.evaluate('window.__V49.probeShafts()')
        pr = page.evaluate('window.__V49.probeRipples()')
        pp = page.evaluate('window.__V49.probePhaseSky()')
        pc = page.evaluate('window.__V49.probeCombined()')
        print('PROBE_SHAFTS', json.dumps(ps, ensure_ascii=False))
        print('PROBE_RIPPLES', json.dumps(pr, ensure_ascii=False))
        print('PROBE_PHASE', json.dumps(pp, ensure_ascii=False))
        print('PROBE_COMBINED', json.dumps(pc, ensure_ascii=False))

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
    want('programs >= 3', (info.get('programs') or 0) >= 3, info.get('programs'))

    cells = info.get('cells') or {}
    for key in ('shafts', 'ripples', 'phase', 'combined'):
        c = cells.get(key) or {}
        full = c.get('full') or {}
        want(key + ': cell not blank (mean>=5 std>=8)', (full.get('mean') or 0) >= 5 and (full.get('std') or 0) >= 8, full)
        want(key + ': not blown out (mean<=170)', (full.get('mean') or 0) <= 170, full)

    # ── ① shafts ──
    sc = cells.get('shafts') or {}
    sst = sc.get('stations') or {}
    for k in ('catacomb', 'sanctum', 'crypt'):
        s = sst.get(k) or {}
        want('shafts %s ROI not blank (mean>=4 std>=6)' % k, num(s, 'mean') >= 4 and num(s, 'std') >= 6, s)
    s_state = sc.get('states') or {}
    want('shafts states: catacomb/sanctum/crypt preset · shafts 3 · dust 64/72/56 · color', (s_state.get('catacomb') or {}).get('preset') == 'catacomb'
         and (s_state.get('sanctum') or {}).get('preset') == 'sanctum' and (s_state.get('crypt') or {}).get('preset') == 'crypt'
         and (s_state.get('catacomb') or {}).get('shafts') == 3 and (s_state.get('sanctum') or {}).get('shafts') == 3 and (s_state.get('crypt') or {}).get('shafts') == 3
         and (s_state.get('catacomb') or {}).get('dustCount') == 64 and (s_state.get('sanctum') or {}).get('dustCount') == 72 and (s_state.get('crypt') or {}).get('dustCount') == 56
         and (s_state.get('catacomb') or {}).get('color') == '#ffd9a0' and (s_state.get('sanctum') or {}).get('color') == '#cfe3ff' and (s_state.get('crypt') or {}).get('color') == '#d7c4ff', s_state)
    s_stats = sc.get('stats') or {}
    for k in ('catacomb', 'sanctum', 'crypt'):
        st = s_stats.get(k) or {}
        want('shafts %s stats: drawCallsAdded 2 · mappedUniforms 9 · textures 0 · geometries 2 · lightsAdded 0 · vertexCount 36' % k,
             st.get('drawCallsAdded') == 2 and st.get('mappedUniforms') == 9 and st.get('textures') == 0 and st.get('geometries') == 2
             and st.get('lightsAdded') == 0 and st.get('vertexCount') == 36 and st.get('renderTargets') == 0 and st.get('rebuilds') == 1, st)
    su = sc.get('uniforms') or {}
    cu = su.get('catacomb') or {}
    want('shafts uniform catacomb: a=[5.55,0.72,1.7,0.36] · b=[0.10,1.6,1.5,1] · c=[0.22,0.32,3,0.38] · color linear #ffd9a0',
         abs((cu.get('a') or [0])[0] - 5.55) < 1e-6 and abs((cu.get('a') or [0, 0])[1] - 0.72) < 1e-6 and abs((cu.get('a') or [0, 0, 0])[2] - 1.7) < 1e-6
         and abs((cu.get('b') or [0])[0] - 0.10) < 1e-6 and abs((cu.get('b') or [0, 0])[1] - 1.6) < 1e-6 and (cu.get('b') or [0, 0, 0, 0])[3] == 1
         and abs((cu.get('c') or [0])[0] - 0.22) < 1e-6 and abs((cu.get('c') or [0, 0])[1] - 0.32) < 1e-6 and (cu.get('c') or [0, 0, 0])[2] == 3
         and abs((cu.get('color') or [0])[0] - 1.0) < 1e-3, cu)
    sd = ps.get('diffs') or {}
    sm_ = ps.get('motion') or {}
    for k in ('catacomb', 'sanctum', 'crypt'):
        want('shafts %s ON/OFF diff (meanAbs>=1.2)' % k, num(sd.get(k), 'meanAbs') >= 1.2, sd.get(k))
        want('shafts %s 모션 diff > 0 (flicker/먼지)' % k, num(sm_.get(k), 'meanAbs') > 0.02, sm_.get(k))
    scpu = ps.get('cpu') or {}
    for k in ('catacomb', 'sanctum', 'crypt'):
        c = scpu.get(k) or {}
        center = c.get('center') or {}
        edge = c.get('edge') or {}
        grazing = c.get('grazing') or {}
        top = c.get('top') or {}
        bottom = c.get('bottom') or {}
        want('shafts CPU %s: 중심 alpha>0.03 · 가장자리<0.01 · 프레넬 정면>스침 · 상하 alpha 0' % k,
             num(center, 'alpha') > 0.03 and num(edge, 'alpha') < 0.01 and num(center, 'alpha') > num(grazing, 'alpha') * 2
             and num(top, 'alpha') == 0 and num(bottom, 'alpha') == 0 and num(center, 'alpha') <= abs(num(center, 'alpha')) + 0.11, c)

    # ── ② ripples ──
    rc = cells.get('ripples') or {}
    rs = rc.get('roiStats') or {}
    want('ripples ROI not blank (mean>=4 std>=6)', num(rs, 'mean') >= 4 and num(rs, 'std') >= 6, rs)
    r_state = rc.get('state') or {}
    want('ripples state: puddle · maxRings 8 · ringsPerStep 2 · activeRings 7 · life 0.85 · color #bfe8ff',
         r_state.get('preset') == 'puddle' and r_state.get('maxRings') == 8 and r_state.get('ringsPerStep') == 2
         and r_state.get('activeRings') == 7 and abs(num(r_state, 'life') - 0.85) < 1e-6 and r_state.get('color') == '#bfe8ff'
         and len(r_state.get('ages') or []) == 8 and abs(r_state['ages'][0] - 0.42) < 1e-3 and abs(r_state['ages'][1] - 0.301) < 1e-3, r_state)
    rst = rc.get('stats') or {}
    want('ripples stats: drawCallsAdded 1 · mappedUniforms 4 · textures 0 · vertexCount 48 · ringsSpawned 8 · recycles 0 · poolRebuilds 0',
         rst.get('drawCallsAdded') == 1 and rst.get('mappedUniforms') == 4 and rst.get('textures') == 0 and rst.get('vertexCount') == 48
         and rst.get('ringsSpawned') == 8 and rst.get('recycles') == 0 and rst.get('poolRebuilds') == 0 and rst.get('lightsAdded') == 0, rst)
    ru = rc.get('uniforms') or {}
    want('ripples uniform: a=[0.22,1.35,0.13,0.85] · b=[0.62,2.2,1.5,0.55] · c=[1,2,8,0]',
         [round(x, 4) for x in (ru.get('a') or [])] == [0.22, 1.35, 0.13, 0.85]
         and [round(x, 4) for x in (ru.get('b') or [])] == [0.62, 2.2, 1.5, 0.55]
         and (ru.get('c') or [])[:3] == [1, 2, 8], ru)
    want('ripples probe: clear OFF diff (meanAbs>=0.3)', num(pr.get('offDiff'), 'meanAbs') >= 0.3, pr.get('offDiff'))
    want('ripples probe: 모션 diff (meanAbs>=0.1)', num(pr.get('motion'), 'meanAbs') >= 0.1, pr.get('motion'))
    want('ripples probe: 모션 후 ages[0] 0.56 (0.42+0.14)', abs(((pr.get('agesAfterMotion') or [0])[0]) - 0.56) < 1e-3, pr.get('agesAfterMotion'))
    want('ripples probe: 풀 재사용 recycleDelta 2 · activeAfterRecycle<=8', num(pr, 'recycleDelta') == 2 and num(pr, 'activeAfterRecycle') <= 8,
         (pr.get('recycleDelta'), pr.get('activeAfterRecycle')))
    rcu = pr.get('cpu') or {}
    sam = rcu.get('samples') or []
    want('ripples CPU 미러: 반경 단조 증가 · age 0 alpha=opacity(0.62) · age 1 alpha 0 · 먼 곳 band 0',
         len(sam) == 5 and all(sam[i]['radius'] < sam[i + 1]['radius'] for i in range(4)) and abs(num(sam[0], 'alpha') - 0.62) < 1e-3
         and num(sam[4], 'alpha') == 0 and num(rcu.get('far'), 'band') == 0, rcu)

    # ── ③ phase ──
    pc3 = cells.get('phase') or {}
    pst = pc3.get('strips') or {}
    for k in ('phase1', 'phase2', 'enrage'):
        s = pst.get(k) or {}
        want('phase %s strip not blank (mean>=4 std>=6)' % k, num(s, 'mean') >= 4 and num(s, 'std') >= 6, s)
    p1 = pst.get('phase1') or {}
    p2 = pst.get('phase2') or {}
    pe = pst.get('enrage') or {}
    want('phase strips: enrage r/b 비율 > phase1 · phase2 warm > phase1', (num(pe, 'r') / max(num(pe, 'b'), 1)) > (num(p1, 'r') / max(num(p1, 'b'), 1))
         and (num(p2, 'r') / max(num(p2, 'b'), 1)) > (num(p1, 'r') / max(num(p1, 'b'), 1)), (p1, p2, pe))
    pstates = pc3.get('states') or {}
    ps1 = pstates.get('phase1') or {}
    ps2 = pstates.get('phase2') or {}
    ps3 = pstates.get('enrage') or {}
    want('phase states: phase1 #16202e/#0d1420/#dfe8ff · phase2 #2a1d1c/#1a1010/#ffd9b0 · enrage #3a1212/#240a0a/#ff8a6a',
         ps1.get('fogColor') == '#16202e' and ps1.get('skyColor') == '#0d1420' and ps1.get('keyColor') == '#dfe8ff'
         and ps2.get('fogColor') == '#2a1d1c' and ps2.get('skyColor') == '#1a1010' and ps2.get('keyColor') == '#ffd9b0'
         and ps3.get('fogColor') == '#3a1212' and ps3.get('skyColor') == '#240a0a' and ps3.get('keyColor') == '#ff8a6a',
         (ps1.get('fogColor'), ps2.get('fogColor'), ps3.get('fogColor')))
    want('phase states: 색온도 단조 phase1 > phase2 > enrage · 밀도 1.00→1.25→1.58 · 강도 1.00→0.94→1.15',
         num(ps1, 'keyKelvin') > num(ps2, 'keyKelvin') > num(ps3, 'keyKelvin')
         and abs(num(ps1, 'fogDensity') - 0.022) < 1e-5 and abs(num(ps2, 'fogDensity') - 0.022 * 1.25) < 2e-5 and abs(num(ps3, 'fogDensity') - 0.022 * 1.58) < 5e-5
         and abs(num(ps2, 'keyIntensity') - 1.3 * 0.94) < 2e-4 and abs(num(ps3, 'keyIntensity') - 1.3 * 1.15) < 2e-4,
         (ps1.get('keyKelvin'), ps2.get('keyKelvin'), ps3.get('keyKelvin')))
    pstats = pc3.get('stats') or {}
    for k in ('phase1', 'phase2', 'enrage'):
        st = pstats.get(k) or {}
        want('phase %s stats: drawCallsAdded 0 · textures 0 · lightsAdded 0 · renderTargets 0' % k,
             st.get('drawCallsAdded') == 0 and st.get('textures') == 0 and st.get('lightsAdded') == 0 and st.get('renderTargets') == 0 and st.get('appliedFrames') > 0, st)
    mid = pp.get('midState') or {}
    cpu_mid = pp.get('cpuMid') or {}
    want('phase 전환 50%: progress 0.5 · eased 0.5 · fogRGB/keyRGB CPU 미러 일치 · keyKelvin 일치(±2)', abs(num(mid, 'progress') - 0.5) < 1e-3
         and abs(num(mid, 'eased') - 0.5) < 1e-3 and mid.get('transitioning') is True
         and all(abs((mid.get('fogRGB') or [0, 0, 0])[i] - (cpu_mid.get('fog') or [0, 0, 0])[i]) < 2e-3 for i in range(3))
         and all(abs((mid.get('keyRGB') or [0, 0, 0])[i] - (cpu_mid.get('key') or [0, 0, 0])[i]) < 2e-3 for i in range(3))
         and abs(num(mid, 'keyKelvin') - num(cpu_mid, 'keyKelvin')) <= 2, (mid, cpu_mid))
    want('phase 전환 50% 프레임 diff (phase1 대비 meanAbs>=0.8)', num(pp.get('midDiff'), 'meanAbs') >= 0.8, pp.get('midDiff'))
    want('phase 전환 완료: phase2 스트립과 일치 (meanAbs<=1.0) · 시작 대비 diff>=1.5', num(pp.get('phase2MatchDiff'), 'meanAbs') <= 1.0
         and num(pp.get('endVsStartDiff'), 'meanAbs') >= 1.5, (pp.get('phase2MatchDiff'), pp.get('endVsStartDiff')))
    end_st = pp.get('endState') or {}
    cpu_end = pp.get('cpuEnd') or {}
    want('phase 전환 완료 미러: fogHex #2a1d1c · keyKelvin 일치(±2) · eased 1', end_st.get('fogColor') == '#2a1d1c'
         and abs(num(end_st, 'keyKelvin') - num(cpu_end, 'keyKelvin')) <= 2 and num(end_st, 'eased') == 1, (end_st.get('fogColor'), end_st.get('keyKelvin'), cpu_end.get('keyKelvin')))

    # ── ④ combined ──
    cc = cells.get('combined') or {}
    crs = cc.get('roiStats') or {}
    for k in ('beam', 'ripple'):
        s = crs.get(k) or {}
        want('combined %s ROI not blank (mean>=4 std>=6)' % k, num(s, 'mean') >= 4 and num(s, 'std') >= 6, s)
    cst = cc.get('states') or {}
    want('combined states: shafts catacomb(3 shafts·64 dust) · ripple puddle activeRings 7 · atm standard phase2 progress 0.5 transitioning',
         (cst.get('shafts') or {}).get('preset') == 'catacomb' and (cst.get('shafts') or {}).get('shafts') == 3 and (cst.get('shafts') or {}).get('dustCount') == 64
         and (cst.get('ripple') or {}).get('preset') == 'puddle' and (cst.get('ripple') or {}).get('activeRings') == 7
         and (cst.get('atm') or {}).get('preset') == 'standard' and (cst.get('atm') or {}).get('phase') == 'phase2'
         and abs(num(cst.get('atm') or {}, 'progress') - 0.5) < 1e-3 and (cst.get('atm') or {}).get('transitioning') is True, cst)
    cstats = cc.get('stats') or {}
    want('combined stats: shafts 2dc · ripple 1dc · atm 0dc · textures 0',
         num(cstats.get('shafts') or {}, 'drawCallsAdded') == 2 and num(cstats.get('ripple') or {}, 'drawCallsAdded') == 1
         and num(cstats.get('atm') or {}, 'drawCallsAdded') == 0 and num(cstats.get('shafts') or {}, 'textures') == 0
         and num(cstats.get('ripple') or {}, 'textures') == 0 and num(cstats.get('atm') or {}, 'textures') == 0, cstats)
    want('combined probe: 빛줄기 OFF diff (meanAbs>=1.2)', num(pc.get('beamOffDiff'), 'meanAbs') >= 1.2, pc.get('beamOffDiff'))
    want('combined probe: 물결 OFF diff (meanAbs>=0.25)', num(pc.get('rippleOffDiff'), 'meanAbs') >= 0.25, pc.get('rippleOffDiff'))
    want('combined probe: 분위기 OFF diff 전체 (meanAbs>=0.6)', num(pc.get('atmOffDiff'), 'meanAbs') >= 0.6, pc.get('atmOffDiff'))

    # ── disposeAll ──
    rep = disp.get('reports') or []
    want('dispose: 10 reports (shafts 4 · ripple 2 · phase 4)', len(rep) == 10, len(rep))
    kinds = {}
    for r in rep:
        rp = r.get('report') or {}
        kind = r.get('kind') or ''
        rk = rp.get('kind')
        kinds[rk] = kinds.get(rk, 0) + 1
        if rk == 'light_shafts':
            want('dispose %s: disposed · light_shafts · drawCallsAdded 2 · textures 0 · lightsAdded 0 · errors 0' % kind, rp.get('disposed') is True
                 and rp.get('textures') == 0 and rp.get('lightsAdded') == 0 and rp.get('errors') == 0 and rp.get('drawCallsAdded') == 2, r)
        elif rk == 'step_ripple':
            want('dispose %s: disposed · step_ripple · maxRings 8 · drawCallsAdded 1 · textures 0 · errors 0' % kind, rp.get('disposed') is True
                 and rp.get('maxRings') == 8 and rp.get('drawCallsAdded') == 1 and rp.get('textures') == 0 and rp.get('lightsAdded') == 0 and rp.get('errors') == 0, r)
        elif rk == 'phase_atmosphere':
            want('dispose %s: disposed · phase_atmosphere · restored true · drawCallsAdded 0 · textures 0 · errors 0' % kind, rp.get('disposed') is True
                 and rp.get('restored') is True and rp.get('drawCallsAdded') == 0 and rp.get('textures') == 0 and rp.get('lightsAdded') == 0 and rp.get('errors') == 0, r)
        else:
            want('dispose %s: known kind (%s)' % (kind, rk), False, rp)
    want('dispose kinds count: light_shafts 4 · step_ripple 2 · phase_atmosphere 4', kinds.get('light_shafts') == 4 and kinds.get('step_ripple') == 2 and kinds.get('phase_atmosphere') == 4, kinds)
    want('dispose: 멱등 · 전부 disposed · 그룹 제거 · 씬 원본 원복 · 매니저 disposed', disp.get('secondIdentical') is True
         and disp.get('allDisposed') is True and disp.get('groupsRemoved') is True and disp.get('atmospheresRestored') is True
         and disp.get('managersDisposed') is True, disp)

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
