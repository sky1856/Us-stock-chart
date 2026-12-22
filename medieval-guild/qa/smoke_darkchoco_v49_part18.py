#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.9.16 (차기 18탄) — Playwright + 실제 three.js r147 WebGL2 실렌더 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v49_part18.py \\
      [--shot /workspace/downloads/darkchoco-v49-part18.png]

qa/v49_part18_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js) WebGL2 로
  · ① SnowSandSlopeOverlayV49 — 상향 법선 눈/모래/화산재 덮임 3스테이션(snow · sand · ash) — 윗면만 덮이고 수직 벽면은 원재질
  · ② HeroDashAfterimageV49 — 질주하는 기사 뒤 최대 4단 반투명 림 잔상 + 페이드 커브 차트
  · ③ CombatPulseVignetteV49 — 피격 붉은 맥동 · 저체력(<30%) 심장박동 · 보스전 시네마틱 가장자리 어둠 3스트립
  · ④ 통합 — 눈 덮인 성채 바위·지붕 + 대쉬 잔상 + 보스전 비네트가 함께 구동되는 2막·3막 확장 데모
을 1920×1080 한 장으로 렌더·저장하고 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 진단 0 · three REVISION "147" · WebGL2
  · overlay   : 스테이션 ROI 렌더 · ON/OFF diff(지붕·바위) · 수직 벽면 diff ≈ 0 · 모션 diff · uniform 5 · 캐시 키 · drawCalls 0 · textures 0 · CPU 미러
  · afterimage: 트레일 ROI 렌더 · clear OFF diff · 모션 diff · 최신 > 오래됨 밝기 · age/uniform 5 · 1드로우콜/ghost · textures 0 · CPU 미러
  · vignette  : 3스트립 corner OFF diff · 중앙 시야 차이 0 · 피격 peak/trough 맥동 · 저체력 peak/gap 심박 · uniform 6 · 1패스 · RenderTarget 0
  · combined  : 덮임/잔상/비네트 토글 diff · 중앙 시야 차이 0 · 상태 복원 · dispose 10보고서 멱등 · 최초값 원복 · 재질 원복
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
    ap.add_argument('--shot', default='/workspace/downloads/darkchoco-v49-part18.png')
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
        page.goto(f'{base}/qa/v49_part18_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__V49 && (window.__V49.ready || window.__V49.error)', timeout=args.timeout * 1000, polling=120)
        err = page.evaluate('window.__V49.error')
        if err:
            print('BOOT ERROR:', err[:6000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__V49.info')
        print('INFO', json.dumps({k: v for k, v in info.items() if k != 'cells'}, ensure_ascii=False))
        print('OVERLAY_INFO', json.dumps(info['cells']['overlay'], ensure_ascii=False))
        print('AFTERIMAGE_INFO', json.dumps(info['cells']['afterimage'], ensure_ascii=False))
        print('VIGNETTE_INFO', json.dumps(info['cells']['vignette'], ensure_ascii=False))
        print('COMBINED_INFO', json.dumps(info['cells']['combined'], ensure_ascii=False))

        po = page.evaluate('window.__V49.probeOverlay()')
        pa = page.evaluate('window.__V49.probeAfterimage()')
        pv = page.evaluate('window.__V49.probeVignette()')
        pc = page.evaluate('window.__V49.probeCombined()')
        print('PROBE_OVERLAY', json.dumps(po, ensure_ascii=False))
        print('PROBE_AFTERIMAGE', json.dumps(pa, ensure_ascii=False))
        print('PROBE_VIGNETTE', json.dumps(pv, ensure_ascii=False))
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
    want('programs >= 4', (info.get('programs') or 0) >= 4, info.get('programs'))

    cells = info.get('cells') or {}
    for key in ('overlay', 'afterimage', 'vignette', 'combined'):
        c = cells.get(key) or {}
        full = c.get('full') or {}
        want(key + ': cell not blank (mean>=5 std>=8)', (full.get('mean') or 0) >= 5 and (full.get('std') or 0) >= 8, full)
        want(key + ': not blown out (mean<=170)', (full.get('mean') or 0) <= 170, full)

    # ── ① overlay ──
    oc = cells.get('overlay') or {}
    ost = oc.get('stations') or {}
    for k in ('snow', 'sand', 'ash'):
        for part in ('roof', 'rock'):
            s = (ost.get(k) or {}).get(part) or {}
            want('overlay %s %s ROI not blank (mean>=4 std>=6)' % (k, part), num(s, 'mean') >= 4 and num(s, 'std') >= 6, s)
    omk = oc.get('matKeys') or {}
    want('overlay matKeys: base 미패치 · snow/sand/ash 패치(v49_slope_overlay_v1)', omk.get('base') is False
         and omk.get('snow') is True and omk.get('sand') is True and omk.get('ash') is True, omk)
    ostates = oc.get('states') or {}
    want('overlay states: snow 0.82 · sand 0.68 · ash 0.74 · targets 1 · enabled', (ostates.get('snow') or {}).get('preset') == 'snow'
         and abs(num(ostates.get('snow') or {}, 'coverage') - 0.82) < 1e-6 and (ostates.get('sand') or {}).get('preset') == 'sand'
         and abs(num(ostates.get('sand') or {}, 'coverage') - 0.68) < 1e-6 and (ostates.get('ash') or {}).get('preset') == 'ash'
         and abs(num(ostates.get('ash') or {}, 'coverage') - 0.74) < 1e-6
         and all((ostates.get(k) or {}).get('targets') == 1 and (ostates.get(k) or {}).get('enabled') is True for k in ('snow', 'sand', 'ash')), ostates)
    ostats = oc.get('stats') or {}
    for k in ('snow', 'sand', 'ash'):
        st = ostats.get(k) or {}
        want('overlay %s stats: mappedUniforms 5 · attached 1 · textures 0 · drawCallsAdded 0 · lightsAdded 0 · geometries 0' % k,
             st.get('mappedUniforms') == 5 and st.get('attachedMaterials') == 1 and st.get('textures') == 0 and st.get('drawCallsAdded') == 0
             and st.get('lightsAdded') == 0 and st.get('geometries') == 0 and st.get('meshesAdded') == 0, st)
    od = po.get('diffs') or {}
    for k, th in (('snow', 1.0), ('sand', 0.6), ('ash', 0.4)):
        d = od.get(k) or {}
        roof = d.get('roof') or {}
        rock = d.get('rock') or {}
        wall = d.get('wall') or {}
        want('overlay %s ON/OFF diff roof (meanAbs>=%.1f)' % (k, th), num(roof, 'meanAbs') >= th, roof)
        want('overlay %s ON/OFF diff rock top (meanAbs>=0.25)' % k, num(rock, 'meanAbs') >= 0.25, rock)
        want('overlay %s 수직 벽면 diff ≈ 0 (roof 의 0.15배 미만 & <=0.5)' % k,
             num(wall, 'meanAbs') <= max(0.5, num(roof, 'meanAbs') * 0.15), wall)
    omot = po.get('motion') or {}
    want('overlay 모션 diff 각 > 0 (시간 흐름 패치 이동)', all(num(omot.get(k), 'meanAbs') > 0 for k in ('snow', 'sand', 'ash')), omot)
    ou = po.get('uniforms') or {}
    fu = ou.get('snow') or {}
    want('overlay uniform 복원: snow time t0 · a=[0.82,0.16,0.95,0.72] · b=[0.35,0.35,0.6,1] · c=[0,0,0,0]',
         abs(num(fu, 'time') - num(po, 't0')) < 1e-6 and (fu.get('a') or [0])[0] == 0.82 and abs((fu.get('a') or [0, 0, 0, 0])[1] - 0.16) < 1e-6
         and abs((fu.get('a') or [0, 0, 0, 0])[2] - 0.95) < 1e-6 and abs((fu.get('a') or [0, 0, 0, 0])[3] - 0.72) < 1e-6
         and (fu.get('b') or [0, 0, 0, 0]) == [0.35, 0.35, 0.6, 1] and (fu.get('c') or [1])[0] == 0, fu)
    su = ou.get('sand') or {}
    au = ou.get('ash') or {}
    want('overlay uniform: sand a=[0.68,0.24,0.82,0.58] b=[0.2,0.04,0.5,1] · ash a=[0.74,0.2,0.88,0.68] b=[0.3,0.08,0.72,1]',
         abs((su.get('a') or [0])[0] - 0.68) < 1e-6 and abs((su.get('a') or [0, 0, 0, 0])[3] - 0.58) < 1e-6
         and (su.get('b') or [0, 0, 0, 0]) == [0.2, 0.04, 0.5, 1]
         and abs((au.get('a') or [0])[0] - 0.74) < 1e-6 and abs((au.get('a') or [0, 0, 0, 0])[3] - 0.68) < 1e-6
         and (au.get('b') or [0, 0, 0, 0]) == [0.3, 0.08, 0.72, 1], (su, au))
    ocu = po.get('cpu') or {}
    for k in ('snow', 'sand', 'ash'):
        c = ocu.get(k) or {}
        roof = c.get('roof') or {}
        rock = c.get('rockTop') or {}
        wall = c.get('wall') or {}
        want('overlay CPU %s: 윗면 roof cover>0.2 · rockTop cover>0 · 수직 벽면 cover 0' % k,
             num(roof, 'cover') > 0.2 and num(rock, 'cover') > 0 and num(wall, 'cover') == 0, c)

    # ── ② afterimage ──
    ac = cells.get('afterimage') or {}
    ars = ac.get('roisStats') or {}
    for k in ('trail', 'newest', 'oldest'):
        s = ars.get(k) or {}
        want('afterimage %s ROI not blank (mean>=4 std>=6)' % k, num(s, 'mean') >= 4 and num(s, 'std') >= 6, s)
    ast = ac.get('state') or {}
    want('afterimage state: dash · maxGhosts 4 · activeGhosts 4 · life 0.45 · ages [0.33,0.22,0.11,0] · attached',
         ast.get('preset') == 'dash' and ast.get('maxGhosts') == 4 and ast.get('activeGhosts') == 4 and abs(num(ast, 'life') - 0.45) < 1e-6
         and len(ast.get('ages') or []) == 4 and abs(ast['ages'][0] - 0.33) < 1e-6 and abs(ast['ages'][1] - 0.22) < 1e-6
         and abs(ast['ages'][2] - 0.11) < 1e-6 and ast['ages'][3] == 0 and ast.get('attached') is True, ast)
    asm = ac.get('stats') or {}
    want('afterimage stats: ghosts 4 · meshes 4 · geometries 1 · materials 4 · mappedUniforms 5 · textures 0 · drawCallsAdded 1 · poolRebuilds 0',
         asm.get('ghosts') == 4 and asm.get('meshes') == 4 and asm.get('geometries') == 1 and asm.get('materials') == 4
         and asm.get('mappedUniforms') == 5 and asm.get('textures') == 0 and asm.get('drawCallsAdded') == 1
         and asm.get('lightsAdded') == 0 and asm.get('poolRebuilds') == 0 and asm.get('maxDrawCalls') == 4, asm)
    auni = ac.get('uniforms') or []
    want('afterimage uniforms: 4슬롯 age [0.7333,0.4889,0.2444,0] · a=[0.72,0.3,3.2,1.6] · b=[1,0.45,0,0]',
         len(auni) == 4 and abs(auni[0]['age'] - 0.33 / 0.45) < 1e-3 and abs(auni[1]['age'] - 0.22 / 0.45) < 1e-3
         and abs(auni[2]['age'] - 0.11 / 0.45) < 1e-3 and auni[3]['age'] == 0
         and [round(x, 4) for x in auni[0]['a']] == [0.72, 0.3, 3.2, 1.6]
         and [round(x, 4) for x in auni[0]['b']] == [1, 0.45, 0, 0], auni)
    want('afterimage probe: clear OFF diff trail (meanAbs>=1.0)', num(pa.get('trailOffDiff'), 'meanAbs') >= 1.0, pa.get('trailOffDiff'))
    want('afterimage probe: 모션 diff (0.11s 진행, meanAbs>=0.2)', num(pa.get('motion'), 'meanAbs') >= 0.2, pa.get('motion'))
    want('afterimage probe: 최신 잔상 ROI 밝기 > 오래됨 ROI 밝기 (페이드 아웃)',
         num(pa.get('newestStats'), 'mean') > num(pa.get('oldestStats'), 'mean') + 1.0, (pa.get('newestStats'), pa.get('oldestStats')))
    want('afterimage probe: 모션 후 ages[0] 0.44 (0.33+0.11)', abs((pa.get('agesAfterMotion') or [0])[0] - 0.44) < 1e-4, pa.get('agesAfterMotion'))
    apcu = pa.get('cpu') or {}
    rim = apcu.get('rimAlpha') or []
    body = apcu.get('bodyAlpha') or []
    want('afterimage CPU 미러: rim/body alpha 단조 감소(age 0 → 최대) · rim > body · age 0 최대',
         len(rim) == 4 and len(body) == 4 and rim[0] < rim[1] < rim[2] < rim[3] and body[0] < body[1] < body[2] < body[3]
         and rim[3] > body[3] and rim[3] > 0.5 and body[0] >= 0, apcu)

    # ── ③ vignette ──
    vc = cells.get('vignette') or {}
    vrs = vc.get('roisStats') or {}
    for k in ('hitCorner', 'hitCenter', 'lowCorner', 'lowCenter', 'bossCorner', 'bossCenter'):
        s = vrs.get(k) or {}
        want('vignette %s ROI not blank (mean>=4 std>=6)' % k, num(s, 'mean') >= 4 and num(s, 'std') >= 6, s)
    vst = vc.get('states') or {}
    hit_s = vst.get('hit') or {}
    low_s = vst.get('low') or {}
    boss_s = vst.get('boss') or {}
    want('vignette state hit: standard · hitPulse ~1 · modes [hit]', hit_s.get('preset') == 'standard'
         and abs(num(hit_s, 'hitPulse') - 1) < 1e-3 and (hit_s.get('modes') or []) == ['hit'], hit_s)
    want('vignette state low: standard · health 0.16 · lowHealthAmount>0.4 · modes [lowHealth]', low_s.get('preset') == 'standard'
         and abs(num(low_s, 'healthRatio') - 0.16) < 1e-6 and num(low_s, 'lowHealthAmount') > 0.4 and (low_s.get('modes') or []) == ['lowHealth'], low_s)
    want('vignette state boss: cinematic · bossAmount 0.72 · modes [boss]', boss_s.get('preset') == 'cinematic'
         and abs(num(boss_s, 'bossAmount') - 0.72) < 1e-6 and (boss_s.get('modes') or []) == ['boss'], boss_s)
    vstats = vc.get('stats') or {}
    for k in ('hit', 'low', 'boss'):
        st = vstats.get(k) or {}
        want('vignette %s stats: drawCallsAdded 1 · passes 1 · meshes 1 · mappedUniforms 6 · textures 0 · renderTargets 0 · lightsAdded 0' % k,
             st.get('drawCallsAdded') == 1 and st.get('passes') == 1 and st.get('meshes') == 1 and st.get('mappedUniforms') == 6
             and st.get('textures') == 0 and st.get('renderTargets') == 0 and st.get('lightsAdded') == 0, st)
    vuni = vc.get('uniforms') or {}
    hv = vuni.get('hit') or {}
    lv = vuni.get('low') or {}
    bv = vuni.get('boss') or {}
    want('vignette uniform: hit a=[0.46,0.98,0.5926,1.25] b=[1,0,0,1] · low b=[0,~0.54,0,1] · boss a=[0.40,1.0,0.5926,1.1] b=[0,0,0.72,1]',
         abs((hv.get('a') or [0])[0] - 0.46) < 1e-6 and abs((hv.get('a') or [0, 0])[1] - 0.98) < 1e-6
         and abs((hv.get('a') or [0, 0, 0])[2] - 320 / 540) < 1e-3 and abs((hv.get('a') or [0, 0, 0, 0])[3] - 1.25) < 1e-6
         and abs((hv.get('b') or [0])[0] - 1) < 1e-3 and (hv.get('b') or [0, 0, 0, 1])[3] == 1
         and abs((lv.get('b') or [0, 0])[1] - 0.5436) < 0.02 and (lv.get('b') or [0, 0, 0, 1])[3] == 1
         and abs((bv.get('a') or [0])[0] - 0.40) < 1e-6 and abs((bv.get('a') or [0, 0])[1] - 1.0) < 1e-6
         and abs((bv.get('b') or [0, 0, 0])[2] - 0.72) < 1e-6, (hv, lv, bv))
    voff = pv.get('off') or {}
    for k, th in (('hit', 0.8), ('low', 0.25), ('boss', 1.2)):
        corner = (voff.get(k) or {}).get('corner') or {}
        center = (voff.get(k) or {}).get('center') or {}
        want('vignette %s OFF diff corner (meanAbs>=%.2f)' % (k, th), num(corner, 'meanAbs') >= th, corner)
        want('vignette %s 중앙 시야 가림 0 (center OFF diff <= 0.2)' % k, num(center, 'meanAbs') <= 0.2, center)
    want('vignette 피격 붉은 맥동: peak vs trough corner diff (meanAbs>=0.25)', num(pv.get('hitTroughDiff'), 'meanAbs') >= 0.25, pv.get('hitTroughDiff'))
    want('vignette 저체력 심장박동: peak vs gap corner diff (meanAbs>=0.15)', num(pv.get('lowGapDiff'), 'meanAbs') >= 0.15, pv.get('lowGapDiff'))
    vcu = pv.get('cpu') or {}
    want('vignette CPU 미러: 중앙 alpha 0(hit/low/boss) · 모서리 alpha>0.4 · 저체력 peak beat>0.9 > gap<0.1 · boss darkAmt>0',
         num(vcu.get('hitCenter'), 'alpha') == 0 and num(vcu.get('lowCenter'), 'alpha') == 0 and num(vcu.get('bossCenter'), 'alpha') == 0
         and num(vcu.get('hitCorner'), 'alpha') > 0.4 and num(vcu.get('lowPeak'), 'alpha') > num(vcu.get('lowGap'), 'alpha')
         and num(vcu.get('lowPeak'), 'beat') > 0.9 and num(vcu.get('lowGap'), 'beat') < 0.1
         and num(vcu.get('bossCorner'), 'darkAmt') > 0.1, vcu)

    # ── ④ combined ──
    cc = cells.get('combined') or {}
    crs = cc.get('roiStats') or {}
    for k in ('roof', 'trail', 'corner', 'center'):
        s = crs.get(k) or {}
        want('combined %s ROI not blank (mean>=4 std>=6)' % k, num(s, 'mean') >= 4 and num(s, 'std') >= 6, s)
    cst = cc.get('states') or {}
    want('combined states: snow preset·targets 1 · after activeGhosts 4 attached · vig cinematic hit+lowHealth+boss',
         (cst.get('snow') or {}).get('preset') == 'snow' and (cst.get('snow') or {}).get('targets') == 1
         and (cst.get('after') or {}).get('activeGhosts') == 4 and (cst.get('after') or {}).get('attached') is True
         and (cst.get('vig') or {}).get('preset') == 'cinematic' and (cst.get('vig') or {}).get('modes') == ['hit', 'lowHealth', 'boss'], cst)
    cmk = cc.get('matKeys') or {}
    want('combined matKeys: stone 패치 · floor/rim 미패치', cmk.get('stone') is True and cmk.get('floor') is False and cmk.get('rim') is False, cmk)
    want('combined probe: 덮임 OFF diff roof (meanAbs>=0.8)', num(pc.get('roofOffDiff'), 'meanAbs') >= 0.8, pc.get('roofOffDiff'))
    want('combined probe: 잔상 OFF diff trail (meanAbs>=0.8)', num(pc.get('trailOffDiff'), 'meanAbs') >= 0.8, pc.get('trailOffDiff'))
    want('combined probe: 비네트 OFF diff corner (meanAbs>=0.4) · 중앙 시야 차이 <=0.2',
         num(pc.get('cornerOffDiff'), 'meanAbs') >= 0.4 and num(pc.get('centerOffDiff'), 'meanAbs') <= 0.2,
         (pc.get('cornerOffDiff'), pc.get('centerOffDiff')))
    want('combined CPU 미러: snow cover>0.3 · vignette center alpha 0 · corner alpha>0',
         num(pc.get('cpuSnow'), 'cover') > 0.3 and num(pc.get('cpuVigCenter'), 'alpha') == 0 and num(pc.get('cpuVigCorner'), 'alpha') > 0.1,
         (pc.get('cpuSnow'), pc.get('cpuVigCenter'), pc.get('cpuVigCorner')))
    pcst = pc.get('stats') or {}
    want('combined stats: snow drawCallsAdded 0 · after 1 · vig 1 · textures 0',
         num(pcst.get('snow') or {}, 'drawCallsAdded') == 0 and num(pcst.get('after') or {}, 'drawCallsAdded') == 1
         and num(pcst.get('vig') or {}, 'drawCallsAdded') == 1 and num(pcst.get('snow') or {}, 'textures') == 0
         and num(pcst.get('after') or {}, 'textures') == 0 and num(pcst.get('vig') or {}, 'textures') == 0, pcst)

    # ── disposeAll ──
    rep = disp.get('reports') or []
    want('dispose: 10 reports (overlay 4 · afterimage 2 · vignette 4)', len(rep) == 10, len(rep))
    kinds = {}
    for r in rep:
        rp = r.get('report') or {}
        kind = r.get('kind') or ''
        if 'overlay' in kind:
            kinds['overlay'] = kinds.get('overlay', 0) + 1
            want('dispose %s: disposed · kind slope_overlay · materials>=1 · textures 0 · drawCallsAdded 0 · errors 0' % kind, rp.get('disposed') is True
                 and rp.get('kind') == 'slope_overlay' and rp.get('materials', 0) >= 1 and rp.get('textures') == 0
                 and rp.get('drawCallsAdded') == 0 and rp.get('lightsAdded') == 0 and rp.get('errors') == 0, r)
        elif 'afterimage' in kind:
            kinds['afterimage'] = kinds.get('afterimage', 0) + 1
            want('dispose %s: disposed · kind dash_afterimage · ghosts 4 · geometries 1 · textures 0 · errors 0' % kind, rp.get('disposed') is True
                 and rp.get('kind') == 'dash_afterimage' and rp.get('ghosts') == 4 and rp.get('geometries') == 1
                 and rp.get('textures') == 0 and rp.get('drawCallsAdded') == 1 and rp.get('lightsAdded') == 0 and rp.get('errors') == 0, r)
        else:
            kinds['vignette'] = kinds.get('vignette', 0) + 1
            want('dispose %s: disposed · kind combat_vignette · passes 1 · meshes 1 · textures 0 · renderTargets 0 · errors 0' % kind, rp.get('disposed') is True
                 and rp.get('kind') == 'combat_vignette' and rp.get('passes') == 1 and rp.get('meshes') == 1
                 and rp.get('textures') == 0 and rp.get('renderTargets') == 0 and rp.get('drawCallsAdded') == 1
                 and rp.get('lightsAdded') == 0 and rp.get('errors') == 0, r)
    want('dispose kinds count: overlay 4 · afterimage 2 · vignette 4', kinds.get('overlay') == 4 and kinds.get('afterimage') == 2 and kinds.get('vignette') == 4, kinds)
    want('dispose: 멱등 · 전부 disposed · 재질 원복 · 잔상 제거 · 비네트 씬 비움 · 매니저 disposed', disp.get('secondIdentical') is True
         and disp.get('allDisposed') is True and disp.get('allRestored') is True and disp.get('afterimagesRemoved') is True
         and disp.get('vignettesEmpty') is True and disp.get('managersDisposed') is True, disp)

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
