#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.9 5탄 — Playwright + 실제 three.js r147 WebGL2 실렌더 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v49_part5.py \
      [--shot /workspace/downloads/darkchoco-v49-part5.png]

qa/v49_part5_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js) WebGL2 로
  · ① WeaponEnchantVFXV49 — 검·활·지팡이 onBeforeCompile 1드로우콜 패치(화염·냉기·번개·암흑/성광) + 등급 사다리
  · ② ContactGroundAOV49 — 단순 원판 AO vs 방향성·높이 페이드·경사 적응 타원 AO (1드로우콜 128슬롯)
  · ③ CinematicDirectorV49 — boss_intro t=0.95s (레터박스·비네팅·색수차·쉐이크) + boss_defeat 4컷 타임라인
을 1920×1080 한 장으로 렌더·저장하고 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 진단 0 · three REVISION "147" · WebGL2
  · enchant: 핸들 8개(포드 4 + 등급 4) 각 attached 1 · compiles ≥ 1 · drawCallsAdded 0 · ON/OFF 토글 픽셀 diff
             · 4속성 색 서명(warm / blue / bright / violet) 증가 · 등급 사다리 밝기 단조 증가 · 모션 diff
  · ao: InstancedMesh 128슬롯 1드로우콜 · 텍스처 0 · activeCount 5 · 태양 반대(+x·−z) 오프셋
        · 어둡게 만든 픽셀 무게중심이 원판(≈0) 대비 태양 반대쪽으로 이동 · 태양 반전 시 부호 반전
        · 경사면(36.9°) 법선 정렬 기저 · 경사 크레이트 AO 픽셀 diff
  · cinematic: t=0.95 레터박스 바 검정 · 중앙 장면 가시 · 비네팅 가장자리 어두움 · 색수차 가장자리 프린지 증가
               · t=0 오버레이 숨김 · timeScale 0.35 · applyTimeScale 0.0056 · 카메라 쉐이크 이동 · stop 복원
  · timeline: 4컷 바 두께 서열(0.05 인 < 0.35/1.00 만개 > 3.55 아웃) · 슬로우 1.00s = 0.25x · chromatic/letterbox 프레임
  · disposeAll: enchant 8 + ao 1 + cinematic 2 = 11 핸들 각 1회 해제·멱등·카메라 복원·오버레이 분리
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
    ap.add_argument('--shot', default='/workspace/downloads/darkchoco-v49-part5.png')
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
        page.goto(f'{base}/qa/v49_part5_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__V49 && (window.__V49.ready || window.__V49.error)', timeout=args.timeout * 1000, polling=120)
        err = page.evaluate('window.__V49.error')
        if err:
            print('BOOT ERROR:', err[:6000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__V49.info')
        print('INFO', json.dumps({k: v for k, v in info.items() if k != 'cells'}, ensure_ascii=False))
        print('ENCHANT_INFO', json.dumps({k: v for k, v in info['cells']['enchant'].items() if k not in ('pods', 'gradeRois', 'rois')}, ensure_ascii=False))
        print('AO_INFO', json.dumps(info['cells']['ao'].get('ao'), ensure_ascii=False))
        print('CINE_INFO', json.dumps(info['cells']['cinematic'], ensure_ascii=False))

        enchant = page.evaluate('window.__V49.probeEnchant()')
        print('PROBE_ENCHANT', json.dumps(enchant, ensure_ascii=False))
        ao = page.evaluate('window.__V49.probeAO()')
        print('PROBE_AO', json.dumps(ao, ensure_ascii=False))
        cine = page.evaluate('window.__V49.probeCinematic()')
        print('PROBE_CINE', json.dumps(cine, ensure_ascii=False))
        timeline = page.evaluate('window.__V49.probeTimeline()')
        print('PROBE_TIMELINE', json.dumps(timeline, ensure_ascii=False))

        if args.shot:
            os.makedirs(os.path.dirname(os.path.abspath(args.shot)), exist_ok=True)
            page.evaluate('window.__V49.freeze = true')
            page.evaluate('window.__V49.renderAll(2.0, 0.95)')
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
    want('programs >= 9', (info.get('programs') or 0) >= 9, info.get('programs'))

    cells = info.get('cells') or {}
    for key, stat_key in (('enchant', 'full'), ('ao', 'full'), ('cinematic', 'full')):
        c = cells.get(key) or {}
        full = c.get(stat_key) or {}
        want(key + ': cell not blank (mean>=8 std>=10)', (full.get('mean') or 0) >= 8 and (full.get('std') or 0) >= 10, full)
        want(key + ': not blown out (mean<=140)', (full.get('mean') or 0) <= 140, full)

    # ── ① enchant info ──
    ei = cells.get('enchant') or {}
    handles = ei.get('handles') or []
    want('enchant: 8 handles (4 pods + 4 grades) each attached 1', len(handles) == 8 and all(h.get('attached') == 1 for h in handles), handles)
    want('enchant: each compiled ≥1 (onBeforeCompile ran in real WebGL)', all((h.get('compiles') or 0) >= 1 for h in handles), [h.get('compiles') for h in handles])
    want('enchant: types fire/frost/lightning/holy present', [h.get('type') for h in handles[:4]] == ['fire', 'frost', 'lightning', 'holy'], [h.get('type') for h in handles])
    want('enchant: grades legendary/epic/legendary/mythic + ladder rare/epic/legendary/mythic',
         [h.get('grade') for h in handles[:4]] == ['legendary', 'epic', 'legendary', 'mythic'] and [h.get('grade') for h in handles[4:]] == ['rare', 'epic', 'legendary', 'mythic'],
         [h.get('grade') for h in handles])
    want('enchant: effective intensity ladder (epic<legendary<mythic)', all((handles[i].get('effectiveIntensity') or 0) < (handles[i + 1].get('effectiveIntensity') or 0) for i in range(4, 7)),
         [handles[i].get('effectiveIntensity') for i in range(4, 8)])
    pods_info = ei.get('pods') or {}
    for k in ('fire', 'frost', 'lightning', 'holy'):
        p = pods_info.get(k) or {}
        st = p.get('stats') or {}
        want('enchant pod ' + k + ': not blank', (st.get('mean') or 0) >= 6 and (st.get('std') or 0) >= 6, st)

    # ── ① probeEnchant ──
    want('enchant: handles all compiles ≥1 (probe)', all((c or 0) >= 1 for c in (enchant.get('compiles') or [])), enchant.get('compiles'))
    want('enchant: toggle ON/OFF visible overall (meanAbs>=0.5)', ((enchant.get('toggleFull') or {}).get('meanAbs') or 0) >= 0.5, enchant.get('toggleFull'))
    want('enchant: animated glow moves (motion meanAbs>=0.2)', ((enchant.get('motion') or {}).get('meanAbs') or 0) >= 0.2, enchant.get('motion'))
    ep = enchant.get('pods') or {}
    for k in ('fire', 'frost', 'lightning', 'holy'):
        p = ep.get(k) or {}
        want('enchant pod ' + k + ': glow toggles pixels (meanAbs>=0.4)', (p.get('toggle') or {}).get('meanAbs') is not None and num(p.get('toggle'), 'meanAbs') >= 0.4, p.get('toggle'))
        want('enchant pod ' + k + ': ON brighter than OFF (dMean>0.5)', num(p, 'dMean') > 0.5, p.get('dMean'))
    fire = ep.get('fire') or {}
    frost = ep.get('frost') or {}
    light = ep.get('lightning') or {}
    holy = ep.get('holy') or {}
    want('enchant fire: warm pixels increase (dWarm>0.01)', num(fire, 'dWarm') > 0.01, fire.get('dWarm'))
    want('enchant frost: blue pixels increase (dBlue>0.01)', num(frost, 'dBlue') > 0.01, frost.get('dBlue'))
    want('enchant lightning: bright pixels increase (dBright>0.002)', num(light, 'dBright') > 0.002, light.get('dBright'))
    want('enchant holy: violet pixels increase (dViolet>0.01) and bright pixels (dBright>0.004)', num(holy, 'dViolet') > 0.01 and num(holy, 'dBright') > 0.004, (holy.get('dViolet'), holy.get('dBright')))
    lad = (enchant.get('gradeLadder') or {}).get('on') or []
    lad_e = (enchant.get('gradeLadder') or {}).get('energy') or []
    want('enchant grade ladder: 5 rungs measured (none + 4 handles)', len(lad) == 5 and len(lad_e) == 5, len(lad))
    if len(lad_e) == 5:
        w_ex = [x.get('warmExcess') if x.get('warmExcess') is not None else 0 for x in lad_e]
        want('enchant grade ladder: warm glow energy none<rare<epic<legendary<mythic', w_ex[0] < w_ex[1] < w_ex[2] < w_ex[3] < w_ex[4] and w_ex[4] > w_ex[1] * 1.2, w_ex)

    # ── ② AO info ──
    ai = cells.get('ao') or {}
    aoi = ai.get('ao') or {}
    ast = aoi.get('stats') or {}
    want('ao: 1/1/1 drawcall · 0 textures · InstancedMesh 128', ast.get('geometries') == 1 and ast.get('materials') == 1 and ast.get('textures') == 0
         and ast.get('drawCalls') == 1 and ast.get('capacity') == 128 and aoi.get('instanced') is True and aoi.get('meshCount') == 128, ast)
    want('ao: 5 active slots · aAO instanced attr 128×4', (aoi.get('state') or {}).get('activeCount') == 5 and (aoi.get('aAO') or {}).get('len') == 512 and (aoi.get('aAO') or {}).get('isInstanced') is True, (aoi.get('state'), aoi.get('aAO')))
    slots = aoi.get('slots') or {}
    hero = slots.get('hero') or {}
    crate = slots.get('crate') or {}
    pillar = slots.get('pillar') or {}
    ramp = slots.get('ramp') or {}
    want('ao hero slot: sun-opposite offset +x·−z · major>minor · faded alpha', num(hero, 'offsetX') > 0.1 and num(hero, 'offsetZ') < -0.08
         and num(hero, 'major') > num(hero, 'minor') and 0.3 < num(hero, 'alpha') < 0.86, hero)
    want('ao taller → farther offset & fainter alpha (pillar > hero > crate offset; pillar alpha < crate alpha)',
         num(pillar, 'offsetX') > num(hero, 'offsetX') > num(crate, 'offsetX')
         and num(pillar, 'alpha') < num(hero, 'alpha') < num(crate, 'alpha'), (pillar.get('offsetX'), hero.get('offsetX'), crate.get('offsetX'), pillar.get('alpha'), hero.get('alpha'), crate.get('alpha')))
    by = ramp.get('basisY') or [0, 0, 0]
    bx = ramp.get('basisX') or [0, 0, 0]
    want('ao ramp slot: basisY = slope normal (0,0.8,0.6) · offset projected', by[1] == 0.8 and abs(by[2] - 0.6) < 1e-6
         and abs(bx[0] * 0 + bx[1] * 0.8 + bx[2] * 0.6) < 1e-6, ramp)

    # ── ② probeAO ──
    rH = ao.get('rightHero') or {}
    lH = ao.get('leftHero') or {}
    rp = ao.get('ramp') or {}
    fl = ao.get('sunFlip') or {}
    want('ao probe: right hero darkens (maxDiff>=20 · weighted>=2500 · meanOn<meanOff)', num(rH, 'maxDiff') >= 20 and num(rH, 'weighted') >= 2500
         and num(rH, 'meanOn') < num(rH, 'meanOff'), rH)
    want('ao probe: directional centroid shifted toward sun-opposite (+x screen) vs naive circle ≈ center',
         num(rH, 'dx') > 4.0 and num(rH, 'dx') - num(lH, 'dx') > 4.0 and abs(num(lH, 'dx')) < 3.0, (rH.get('dx'), lH.get('dx')))
    want('ao probe: sun flip (az +55) reverses centroid x', num(fl, 'dx') < -4.0 and num(rH, 'dx') - num(fl, 'dx') > 8.0, (rH.get('dx'), fl.get('dx')))
    want('ao probe: slope crate AO visible (maxDiff>=10 · weighted>=400)', num(rp, 'maxDiff') >= 10 and num(rp, 'weighted') >= 400, rp)

    # ── ③ cinematic info + probe ──
    ci = cells.get('cinematic') or {}
    cdir = ci.get('dir') or {}
    want('cine info: cue boss_intro · time 0.95 · timescale 0.35 · camera captured', cdir.get('cue') == 'boss_intro' and abs((cdir.get('time') or 0) - 0.95) < 0.01
         and abs((cdir.get('timeScale') or 0) - 0.35) < 1e-6 and cdir.get('cameraCaptured') is True, cdir)
    want('cine info: stats 1 drawcall · 0 textures', (ci.get('stats') or {}).get('drawCalls') == 1 and (ci.get('stats') or {}).get('textures') == 0 and (ci.get('stats') or {}).get('geometries') == 1, ci.get('stats'))

    fr = cine.get('frame') or {}
    want('cine probe: frame t=0.95 letterbox 0.115 · timescale 0.35 · chromatic>0.8 · shake>0.2',
         abs((fr.get('letterbox') or 0) - 0.115) < 1e-3 and abs((fr.get('timeScale') or 0) - 0.35) < 1e-6 and (fr.get('chromatic') or 0) > 0.8 and (fr.get('shake') or 0) > 0.2, fr)
    want('cine probe: applyTimeScale 0.016 → 0.0056', abs((cine.get('scaled') or 0) - 0.0056) < 1e-6, cine.get('scaled'))
    top = cine.get('barTopOn') or {}
    bot = cine.get('barBotOn') or {}
    topOff = cine.get('barTopOff') or {}
    cen = cine.get('centerOn') or {}
    cornerOn = cine.get('cornerOn') or {}
    cornerOff = cine.get('cornerOff') or {}
    want('cine probe: letterbox bars black (top/bot mean<=1)', num(top, 'mean', 99) <= 1.0 and num(bot, 'mean', 99) <= 1.0, (top.get('mean'), bot.get('mean')))
    want('cine probe: with overlay off top strip shows scene (topOff > topOn+3)', num(topOff, 'mean') > num(top, 'mean', 0) + 3, (topOff.get('mean'), top.get('mean')))
    want('cine probe: center of scene visible (mean>=10)', num(cen, 'mean') >= 10, cen)
    want('cine probe: vignette darkens interior toward corner (on < off×0.97)', num(cornerOn, 'mean', 999) < num(cornerOff, 'mean') * 0.97, (cornerOn.get('mean'), cornerOff.get('mean')))
    el_on = cine.get('edgeLOn') or {}
    el_off = cine.get('edgeLOff') or {}
    er_on = cine.get('edgeROn') or {}
    er_off = cine.get('edgeROff') or {}
    want('cine probe: chromatic fringe adds red/blue pixels on edges',
         num(el_on, 'red') + num(el_on, 'blue') > num(el_off, 'red') + num(el_off, 'blue') + 0.02
         and num(er_on, 'red') + num(er_on, 'blue') > num(er_off, 'red') + num(er_off, 'blue') + 0.02,
         (el_on.get('red'), el_on.get('blue'), el_off.get('red'), el_off.get('blue'), er_on.get('red'), er_on.get('blue'), er_off.get('red'), er_off.get('blue')))
    want('cine probe: overlay toggle diff large (meanAbs>=3)', (cine.get('toggle') or {}).get('meanAbs') is not None and num(cine.get('toggle'), 'meanAbs') >= 3, cine.get('toggle'))
    want('cine probe: t=0 overlay hidden (letterbox 0 · quad hidden · top row shows scene > bar+3)', num(cine.get('f0'), 'letterbox', 9) == 0 and cine.get('quadVis0') is False
         and num(cine.get('topRow0'), 'mean') > num(top, 'mean', 0) + 3, (cine.get('f0'), cine.get('quadVis0'), cine.get('topRow0')))
    want('cine probe: camera displaced by shake · stop restores base pose', num(cine, 'camMoved') > 1e-3 and num(cine, 'quatDelta') > 1e-7 and cine.get('restored') is True, (cine.get('camMoved'), cine.get('quatDelta'), cine.get('restored')))
    want('cine probe: stopped frame idle', (cine.get('stoppedFrame') or {}).get('cue') is None and (cine.get('stoppedFrame') or {}).get('timeScale') == 1, cine.get('stoppedFrame'))

    # ── ③ timeline ──
    tl = timeline.get('subs') or []
    want('timeline: 4 subframes', len(tl) == 4, len(tl))
    if len(tl) == 4:
        ts = [s.get('frame', {}).get('timeScale') for s in tl]
        want('timeline: timescale curve [1, ~0.85, 0.25, 1]', ts[0] == 1 and 0.7 < ts[1] < 0.95 and abs(ts[2] - 0.25) < 1e-6 and abs(ts[3] - 1.0) < 1e-6, ts)
        ch = [s.get('frame', {}).get('chromatic') for s in tl]
        want('timeline: chromatic impulse peaks at 0.35s then decays', ch[0] == 0 and ch[1] >= 1.0 and ch[2] > 0.1 and ch[3] < 0.02, ch)
        bars = [s.get('barPx') for s in tl]
        want('timeline: letterbox bar pixels (in 0.05 ≈0 < out 3.55 < full 0.35/1.00)', bars[0] <= 2 and bars[3] < bars[1] <= bars[2] + 1 and bars[1] >= 15 and bars[3] >= 5, bars)
        want('timeline: every subframe shows scene (centerMean>=8)', all(num(s, 'centerMean') >= 8 for s in tl), [s.get('centerMean') for s in tl])
        want('timeline: subframe frames active', all(s.get('frame', {}).get('active') for s in tl), [s.get('frame', {}).get('active') for s in tl])

    # ── disposeAll ──
    reports = disp.get('reports') or []
    want('dispose: 11 reports (ench 8 · ao 1 · cinematic 2)', len(reports) == 11, len(reports))
    for r in reports:
        rep = r.get('report') or {}
        if r.get('kind') == 'weapon_enchant':
            want('dispose ench: report disposed · materials 1 · restored 1 · drawCallsAdded 0',
                 rep.get('disposed') is True and rep.get('materials') == 1 and rep.get('restored') == 1 and rep.get('drawCallsAdded') == 0 and rep.get('errors', 0) == 0, r)
        elif r.get('kind') == 'contact_ground_ao':
            want('dispose ao: 1 geom 1 mat 0 tex · removed parent · errors 0', rep.get('disposed') is True and rep.get('geometries') == 1
                 and rep.get('materials') == 1 and rep.get('textures') == 0 and rep.get('removedFromParent') == 1 and rep.get('errors') == 0, r)
        else:
            want('dispose %s %s: 1/1/0 · removed parent · cameraRestored · errors 0' % (r.get('kind'), r.get('key')),
                 rep.get('disposed') is True and rep.get('geometries') == 1 and rep.get('materials') == 1 and rep.get('textures') == 0
                 and rep.get('removedFromParent') == 1 and rep.get('cameraRestored') is True and rep.get('errors') == 0, r)
    want('dispose: idempotent & all disposed', disp.get('secondIdentical') is True and disp.get('allDisposed') is True, disp)
    want('dispose: cameras restored · overlay scenes emptied', disp.get('camRestored') is True and disp.get('introSceneChildren') == 0 and disp.get('defeatSceneChildren') == 0, disp)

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
