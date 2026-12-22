#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.9.15 (차기 17탄) — Playwright + 실제 three.js r147 WebGL2 실렌더 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v49_part17.py \\
      [--shot /workspace/downloads/darkchoco-v49-part17.png]

qa/v49_part17_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js) WebGL2 로
  · ① WaterCausticsGroundV49 — 분수대·물웅덩이·수면 바닥 물빛 커스틱스 3스테이션 + 시간 곡선 차트
  · ② AmbientLeafAshDriftV49 — town 낙엽/꽃잎 · wasteland 잿빛 재/불씨 · abyss 불씨/재 3프리셋
  · ③ BossArenaBarrierV49 — 보스 아레나 룬 결계 벽 · 기사 접촉부 육각 룬 발광 · 먼 벽면 옅은 결계
  · ④ 통합 — 커스틱스 물바닥 + 불씨 드리프트 + 룬 결계 벽이 둘러선 보스 아레나
을 1920×1080 한 장으로 렌더·저장하고 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 진단 0 · three REVISION "147" · WebGL2
  · caustics : 스테이션 ROI 렌더 · ON/OFF diff · 모션 diff · uniform 4 · 캐시 키 · drawCalls 0 · textures 0 · CPU 미러
  · drift    : 프리셋 3존 ROI 렌더 · ON/OFF diff · 모션 diff · accent 비율 · uniform 7 · Point/1드로우콜 · textures 0
  · barrier  : 접촉 ROI/먼 벽면 ROI 렌더 · 접촉 OFF/이동 diff · enabled/reveal diff · 우세한 접촉부 · uniform 7 · 1드로우콜
  · combined : 커스틱스/드리프트/접촉/결계 토글 diff · 상태 복원 · dispose 10보고서 멱등 · 최초값 원복 · 재질 원복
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
    ap.add_argument('--shot', default='/workspace/downloads/darkchoco-v49-part17.png')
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
        page.goto(f'{base}/qa/v49_part17_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__V49 && (window.__V49.ready || window.__V49.error)', timeout=args.timeout * 1000, polling=120)
        err = page.evaluate('window.__V49.error')
        if err:
            print('BOOT ERROR:', err[:6000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__V49.info')
        print('INFO', json.dumps({k: v for k, v in info.items() if k != 'cells'}, ensure_ascii=False))
        print('CAUSTICS_INFO', json.dumps(info['cells']['caustics'], ensure_ascii=False))
        print('DRIFT_INFO', json.dumps(info['cells']['drift'], ensure_ascii=False))
        print('BARRIER_INFO', json.dumps(info['cells']['barrier'], ensure_ascii=False))
        print('COMBINED_INFO', json.dumps(info['cells']['combined'], ensure_ascii=False))

        pc = page.evaluate('window.__V49.probeCaustics()')
        pd = page.evaluate('window.__V49.probeDrift()')
        pb = page.evaluate('window.__V49.probeBarrier()')
        pcb = page.evaluate('window.__V49.probeCombined()')
        print('PROBE_CAUSTICS', json.dumps(pc, ensure_ascii=False))
        print('PROBE_DRIFT', json.dumps(pd, ensure_ascii=False))
        print('PROBE_BARRIER', json.dumps(pb, ensure_ascii=False))
        print('PROBE_COMBINED', json.dumps(pcb, ensure_ascii=False))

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
    want('programs >= 4', (info.get('programs') or 0) >= 4, info.get('programs'))

    cells = info.get('cells') or {}
    for key in ('caustics', 'drift', 'barrier', 'combined'):
        c = cells.get(key) or {}
        full = c.get('full') or {}
        want(key + ': cell not blank (mean>=5 std>=8)', (full.get('mean') or 0) >= 5 and (full.get('std') or 0) >= 8, full)
        want(key + ': not blown out (mean<=170)', (full.get('mean') or 0) <= 170, full)

    # ── ① caustics ──
    cc = cells.get('caustics') or {}
    cst = cc.get('stations') or {}
    for k in ('fountain', 'puddle', 'basin'):
        s = cst.get(k) or {}
        want('caustics %s ROI not blank (mean>=4 std>=6)' % k, num(s, 'mean') >= 4 and num(s, 'std') >= 6, s)
    cmk = cc.get('matKeys') or {}
    want('caustics matKeys: base 미패치 · fountain/puddle/basin 패치(v49_water_caustics_v1)', cmk.get('base') is False
         and cmk.get('fountain') is True and cmk.get('puddle') is True and cmk.get('basin') is True, cmk)
    cs_states = cc.get('states') or {}
    for k in ('fountain', 'puddle', 'basin'):
        st = cs_states.get(k) or {}
        want('caustics %s state: preset · enabled · targets 1 · causticColor' % k, st.get('preset') == k and st.get('enabled') is True
             and st.get('targets') == 1 and isinstance(st.get('causticColor'), str) and st.get('causticColor').startswith('#'), st)
    cs_stats = cc.get('stats') or {}
    for k in ('fountain', 'puddle', 'basin'):
        st = cs_stats.get(k) or {}
        want('caustics %s stats: mappedUniforms 4 · attached 1 · textures 0 · drawCallsAdded 0 · lightsAdded 0 · geometries 0' % k,
             st.get('mappedUniforms') == 4 and st.get('attachedMaterials') == 1 and st.get('textures') == 0 and st.get('drawCallsAdded') == 0
             and st.get('lightsAdded') == 0 and st.get('geometries') == 0, st)
    cd = pc.get('diffs') or {}
    cmot = pc.get('motion') or {}
    want('caustics probe: fountain ON/OFF diff (meanAbs>=0.25)', num(cd.get('fountain'), 'meanAbs') >= 0.25, cd.get('fountain'))
    want('caustics probe: puddle ON/OFF diff (meanAbs>=0.12 · 은은한 프리셋)', num(cd.get('puddle'), 'meanAbs') >= 0.12, cd.get('puddle'))
    want('caustics probe: basin ON/OFF diff (meanAbs>=0.25)', num(cd.get('basin'), 'meanAbs') >= 0.25, cd.get('basin'))
    want('caustics probe: 모션 diff 각 >=0.08 (시간 0.25s 흐름)', num(cmot.get('fountain'), 'meanAbs') >= 0.08
         and num(cmot.get('puddle'), 'meanAbs') >= 0.08 and num(cmot.get('basin'), 'meanAbs') >= 0.08, cmot)
    want('caustics probe: timeAfterMotion t0+0.25', abs(num(pc, 'timeAfterMotion') - (num(cc, 't0') + 0.25)) < 1e-6, pc.get('timeAfterMotion'))
    cu = pc.get('uniforms') or {}
    fu = cu.get('fountain') or {}
    fa = fu.get('a') or []
    want('caustics uniform 복원: fountain time t0 · a=[1.15, 0.85, 0.55, 2.6] · b=[0.42, 1, 0, 0]', abs(num(fu, 'time') - num(cc, 't0')) < 1e-6
         and len(fa) == 4 and abs(fa[0] - 1.15) < 1e-6 and abs(fa[1] - 0.85) < 1e-6 and abs(fa[2] - 0.55) < 1e-6 and abs(fa[3] - 2.6) < 1e-6
         and (fu.get('b') or [])[0] == 0.42 and (fu.get('b') or [])[1] == 1 and (fu.get('b') or [])[2] == 0, fu)
    cmean = pc.get('means') or {}
    want('caustics CPU 미러: 공간 평균 강도 basinMax > fountain > puddle · 시간 변화 존재', num(cmean, 'basinMax') > num(cmean, 'fountain') > num(cmean, 'puddle')
         and num(cmean, 'fountainT1') != num(cmean, 'fountain') and num(cmean, 'basinMax') > 0.05, cmean)
    cca = pc.get('cpuAtCenter') or {}
    want('caustics CPU 샘플: pattern 0..1 · line 0..1 · intensity = line×pulse×intensity 범위', all(
        isinstance(v, dict) and 0 <= num(v, 'pattern') <= 1 and 0 <= num(v, 'line') <= 1 and num(v, 'intensity') >= 0 for v in cca.values()) and len(cca) == 3, cca)

    # ── ② drift ──
    dc = cells.get('drift') or {}
    dz = dc.get('zones') or {}
    for k in ('town', 'wasteland', 'abyss'):
        s = dz.get(k) or {}
        want('drift %s ROI not blank (mean>=4 std>=6)' % k, num(s, 'mean') >= 4 and num(s, 'std') >= 6, s)
    ds_states = dc.get('states') or {}
    want('drift states: town leaf · wasteland ash · abyss ember · counts 48/58/54 · attached true', ds_states.get('town', {}).get('shape') == 'leaf'
         and ds_states.get('wasteland', {}).get('shape') == 'ash' and ds_states.get('abyss', {}).get('shape') == 'ember'
         and ds_states.get('town', {}).get('count') == 48 and ds_states.get('wasteland', {}).get('count') == 58
         and ds_states.get('abyss', {}).get('count') == 54 and all((ds_states.get(k) or {}).get('attached') is True for k in ('town', 'wasteland', 'abyss')), ds_states)
    du = dc.get('uniforms') or {}
    want('drift uniforms: shapeCode 0/1/2 · accentMix 0.35/0.16/0.42 · time t0', (du.get('town') or {}).get('d', [0, 0, 0, 0])[1] == 0
         and (du.get('wasteland') or {}).get('d', [0, 0, 0, 0])[1] == 1 and (du.get('abyss') or {}).get('d', [0, 0, 0, 0])[1] == 2
         and abs((du.get('town') or {}).get('d', [0, 0, 0, 0])[2] - 0.35) < 1e-6 and abs((du.get('wasteland') or {}).get('d', [0, 0, 0, 0])[2] - 0.16) < 1e-6
         and abs((du.get('abyss') or {}).get('d', [0, 0, 0, 0])[2] - 0.42) < 1e-6
         and abs(num(du.get('town') or {}, 'time') - num(dc, 't0')) < 1e-6, du)
    ds_stats = dc.get('stats') or {}
    for k in ('town', 'wasteland', 'abyss'):
        st = ds_stats.get(k) or {}
        want('drift %s stats: drawCallsAdded 1 · points 1 · mappedUniforms 7 · textures 0 · lightsAdded 0 · geometries 1' % k,
             st.get('drawCallsAdded') == 1 and st.get('points') == 1 and st.get('mappedUniforms') == 7 and st.get('textures') == 0
             and st.get('lightsAdded') == 0 and st.get('geometries') == 1, st)
    dd = pd.get('diffs') or {}
    dm = pd.get('motion') or {}
    want('drift probe: town ON/OFF diff (meanAbs>=0.12)', num(dd.get('town'), 'meanAbs') >= 0.12, dd.get('town'))
    want('drift probe: wasteland ON/OFF diff (meanAbs>=0.08)', num(dd.get('wasteland'), 'meanAbs') >= 0.08, dd.get('wasteland'))
    want('drift probe: abyss ON/OFF diff (meanAbs>=0.12)', num(dd.get('abyss'), 'meanAbs') >= 0.12, dd.get('abyss'))
    want('drift probe: 모션 diff 각 >=0.05 (0.25s 흐름)', num(dm.get('town'), 'meanAbs') >= 0.05 and num(dm.get('wasteland'), 'meanAbs') >= 0.05
         and num(dm.get('abyss'), 'meanAbs') >= 0.05, dm)
    want('drift probe: timeAfterMotion t0+0.25', abs(num(pd, 'timeAfterMotion') - (num(dc, 't0') + 0.25)) < 1e-6, pd.get('timeAfterMotion'))
    dcpu = pd.get('cpu') or {}
    want('drift CPU 미러: accent 비율 ≈ accentMix(±0.16) · 결정론 sample0 위치 범위 내', all(
        abs(num(dcpu.get(k) or {}, 'accentFrac') - num(dcpu.get(k) or {}, 'accentMix')) <= 0.16 for k in ('town', 'wasteland', 'abyss'))
         and all(abs(num((dcpu.get(k) or {}).get('sample0') or {}, 'x')) <= 6 and -1 <= num((dcpu.get(k) or {}).get('sample0') or {}, 'y') <= 10
                 and num((dcpu.get(k) or {}).get('sample0') or {}, 'fade') >= 0 for k in ('town', 'wasteland', 'abyss')), dcpu)

    # ── ③ barrier ──
    bc = cells.get('barrier') or {}
    brs = bc.get('roisStats') or {}
    for k in ('contact', 'far', 'center'):
        s = brs.get(k) or {}
        want('barrier %s ROI not blank (mean>=4 std>=6)' % k, num(s, 'mean') >= 4 and num(s, 'std') >= 6, s)
    bst = bc.get('state') or {}
    want('barrier state: boss · active · reveal 1 · radius 5.2 · height 3.05 · opacity 0.74 · proximity 2.7 · contactStrength 1', bst.get('preset') == 'boss'
         and bst.get('phase') == 'active' and bst.get('reveal') == 1 and abs(num(bst, 'radius') - 5.2) < 1e-6 and abs(num(bst, 'height') - 3.05) < 1e-6
         and abs(num(bst, 'opacity') - 0.74) < 1e-6 and abs(num(bst, 'proximityRadius') - 2.7) < 1e-6 and abs(num(bst, 'contactStrength') - 1) < 1e-6
         and bst.get('attached') is True, bst)
    bsm = bc.get('stats') or {}
    want('barrier stats: drawCallsAdded 1 · meshes 1 · geometries 1 · materials 1 · mappedUniforms 7 · textures 0 · lightsAdded 0',
         bsm.get('drawCallsAdded') == 1 and bsm.get('meshes') == 1 and bsm.get('geometries') == 1 and bsm.get('materials') == 1
         and bsm.get('mappedUniforms') == 7 and bsm.get('textures') == 0 and bsm.get('lightsAdded') == 0, bsm)
    bu = bc.get('uniforms') or {}
    want('barrier uniform: time t0 · a=[5.2, 3.05, 1, 1] · b=[1.25, 0.74, 2.7, 0.09] · contact=[cx,1.35,cz,1]', abs(num(bu, 'time') - num(bc, 't0')) < 1e-6
         and len(bu.get('a') or []) == 4 and abs(bu['a'][0] - 5.2) < 1e-6 and abs(bu['a'][1] - 3.05) < 1e-6 and bu['a'][2] == 1 and bu['a'][3] == 1
         and abs((bu.get('b') or [0, 0, 0, 0])[0] - 1.25) < 1e-6 and abs((bu.get('b') or [0, 0, 0, 0])[1] - 0.74) < 1e-6
         and abs((bu.get('b') or [0, 0, 0, 0])[2] - 2.7) < 1e-6 and abs((bu.get('b') or [0, 0, 0, 0])[3] - 0.09) < 1e-6
         and abs((bu.get('contact') or [0, 0, 0, 0])[1] - 1.35) < 1e-6 and abs((bu.get('contact') or [0, 0, 0, 0])[0] - num(bc.get('contactPt') or {}, 'x')) < 1e-4
         and abs((bu.get('contact') or [0, 0, 0, 0])[3] - 1) < 1e-6, bu)
    want('barrier probe: 접촉 OFF diff (meanAbs>=0.25) · 먼 벽면은 작음(<접촉의 0.5배)', num(pb.get('contactOffDiff'), 'meanAbs') >= 0.25
         and num(pb.get('farContactOffDiff'), 'meanAbs') < max(0.05, num(pb.get('contactOffDiff'), 'meanAbs') * 0.5),
         (pb.get('contactOffDiff'), pb.get('farContactOffDiff')))
    want('barrier probe: 접촉 이동 — 기존 접촉부 diff>=0.2 · 먼 벽면 diff>=0.1 (접촉 위치만 반응)', num(pb.get('movedContactDiff'), 'meanAbs') >= 0.2
         and num(pb.get('movedFarDiff'), 'meanAbs') >= 0.1, (pb.get('movedContactDiff'), pb.get('movedFarDiff')))
    want('barrier probe: enabled OFF diff (meanAbs>=0.3) · reveal OFF 평균 하락 · 복원 평균 일치', num(pb.get('enabledOffDiff'), 'meanAbs') >= 0.3
         and num(pb.get('onFullStats'), 'mean') >= num(pb.get('revealOffStats'), 'mean') + 0.4
         and abs(num(pb.get('backFullStats'), 'mean') - num(pb.get('onFullStats'), 'mean')) <= 0.5,
         (pb.get('enabledOffDiff'), pb.get('onFullStats'), pb.get('revealOffStats'), pb.get('backFullStats')))
    bcu = pb.get('cpu') or {}
    want('barrier CPU 미러: 접촉 근접 proximity>0.9 · contactAmt>0 · alpha>무접촉 · 원거리 proximity 0 · 육각 중심/경계', num(bcu.get('contact'), 'proximity') > 0.9
         and num(bcu.get('contact'), 'contactAmt') > 0 and num(bcu.get('contact'), 'alpha') > num(bcu.get('noContact'), 'alpha')
         and num(bcu.get('far'), 'proximity') == 0 and abs(num(bcu.get('hexCenter'), 'edgeDist') - 0.5) < 1e-3
         and num(bcu.get('hexEdge'), 'edgeDist') < 0.02, bcu)

    # ── ④ combined ──
    cbc = cells.get('combined') or {}
    cbr = cbc.get('roiStats') or {}
    for k in ('pool', 'air', 'contact', 'wall'):
        s = cbr.get(k) or {}
        want('combined %s ROI not blank (mean>=4 std>=6)' % k, num(s, 'mean') >= 4 and num(s, 'std') >= 6, s)
    cbs = cbc.get('states') or {}
    want('combined states: caust basin targets 1 · drift abyss 120 attached · barrier boss active reveal 1 contact 1', (cbs.get('caust') or {}).get('preset') == 'basin'
         and (cbs.get('caust') or {}).get('targets') == 1 and (cbs.get('drift') or {}).get('preset') == 'abyss'
         and (cbs.get('drift') or {}).get('count') == 120 and (cbs.get('drift') or {}).get('attached') is True
         and (cbs.get('barrier') or {}).get('preset') == 'boss' and (cbs.get('barrier') or {}).get('phase') == 'active'
         and (cbs.get('barrier') or {}).get('reveal') == 1 and abs(num(cbs.get('barrier') or {}, 'contactStrength') - 1) < 1e-6, cbs)
    cbmk = cbc.get('matKeys') or {}
    want('combined matKeys: pool 패치(v49_water_caustics_v1) · ctrl/floor 미패치', cbmk.get('pool') is True and cbmk.get('ctrl') is False and cbmk.get('floor') is False, cbmk)
    want('combined probe: 커스틱스 OFF diff pool ROI (meanAbs>=0.2)', num(pcb.get('caustOffDiff'), 'meanAbs') >= 0.2, pcb.get('caustOffDiff'))
    want('combined probe: 드리프트 OFF diff air ROI (meanAbs>=0.08)', num(pcb.get('driftOffDiff'), 'meanAbs') >= 0.08, pcb.get('driftOffDiff'))
    want('combined probe: 접촉 OFF diff contact ROI (meanAbs>=0.2)', num(pcb.get('contactOffDiff'), 'meanAbs') >= 0.2, pcb.get('contactOffDiff'))
    want('combined probe: 결계 OFF diff wall ROI (meanAbs>=0.1)', num(pcb.get('barrierOffDiff'), 'meanAbs') >= 0.1, pcb.get('barrierOffDiff'))
    want('combined CPU 미러: 접촉 proximity>0.9 · contactAmt>0 · 커스틱스 pattern 0..1', num(pcb.get('cpuContact'), 'proximity') > 0.9
         and num(pcb.get('cpuContact'), 'contactAmt') > 0 and 0 <= num(pcb.get('cpuCaust'), 'pattern') <= 1, (pcb.get('cpuContact'), pcb.get('cpuCaust')))
    pcb_st = pcb.get('stats') or {}
    want('combined stats: caust drawCallsAdded 0 · drift 1 · barrier 1 · textures 0', num(pcb_st.get('caust') or {}, 'drawCallsAdded') == 0
         and num(pcb_st.get('drift') or {}, 'drawCallsAdded') == 1 and num(pcb_st.get('barrier') or {}, 'drawCallsAdded') == 1
         and num(pcb_st.get('caust') or {}, 'textures') == 0 and num(pcb_st.get('drift') or {}, 'textures') == 0
         and num(pcb_st.get('barrier') or {}, 'textures') == 0, pcb_st)

    # ── disposeAll ──
    rep = disp.get('reports') or []
    want('dispose: 10 reports (caust 4 · drift 4 · barrier 2)', len(rep) == 10, len(rep))
    kinds = {}
    for r in rep:
        rp = r.get('report') or {}
        kind = r.get('kind') or ''
        if 'caust' in kind:
            kinds['caust'] = kinds.get('caust', 0) + 1
            want('dispose %s: disposed · kind water_caustics · materials>=1 · textures 0 · errors 0' % kind, rp.get('disposed') is True
                 and rp.get('kind') == 'water_caustics' and rp.get('materials', 0) >= 1 and rp.get('textures') == 0
                 and rp.get('drawCallsAdded') == 0 and rp.get('lightsAdded') == 0 and rp.get('errors') == 0, r)
        elif 'drift' in kind:
            kinds['drift'] = kinds.get('drift', 0) + 1
            want('dispose %s: disposed · kind ambient_drift · points 1 · textures 0 · errors 0' % kind, rp.get('disposed') is True
                 and rp.get('kind') == 'ambient_drift' and rp.get('points') == 1 and rp.get('textures') == 0
                 and rp.get('drawCallsAdded') == 1 and rp.get('lightsAdded') == 0 and rp.get('errors') == 0, r)
        else:
            kinds['barrier'] = kinds.get('barrier', 0) + 1
            want('dispose %s: disposed · kind arena_barrier · meshes 1 · textures 0 · errors 0' % kind, rp.get('disposed') is True
                 and rp.get('kind') == 'arena_barrier' and rp.get('meshes') == 1 and rp.get('textures') == 0
                 and rp.get('drawCallsAdded') == 1 and rp.get('lightsAdded') == 0 and rp.get('errors') == 0, r)
    want('dispose kinds count: caust 4 · drift 4 · barrier 2', kinds.get('caust') == 4 and kinds.get('drift') == 4 and kinds.get('barrier') == 2, kinds)
    want('dispose: 멱등 · 전부 disposed · 재질 원복 · 포인트 제거 · 결계 메시 제거 · 매니저 disposed', disp.get('secondIdentical') is True
         and disp.get('allDisposed') is True and disp.get('allRestored') is True and disp.get('pointsRemoved') is True
         and disp.get('barriersRemoved') is True and disp.get('managersDisposed') is True, disp)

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
