#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.9.11 (차기 13탄) — Playwright + 실제 three.js r147 WebGL2 실렌더 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v49_part13.py \\
      [--shot /workspace/downloads/darkchoco-v49-part13.png]

qa/v49_part13_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js) WebGL2 로
  · ① LocomotionAccelBlendV49 — 걷기→뛰기 S커브 가속 커브(차트) & 본 포즈 비교(0.36s 걷기 vs 1.05s 뛰기)
  · ② StonePuddleMicroV49 — 왼쪽 마른 돌판 vs 오른쪽 V49 물웅덩이 반사 + 젖은 가장자리
  · ③ CampfireHeatHazeV49 — 왼쪽 불꽃만 vs 오른쪽 V49 열기 아지랑이 + 상승 불티
  · ④ 통합 — 물웅덩이 돌길 + 모닥불 아지랑이·불티 + 뛰는 주인공 (마을 모퉁이)
을 1920×1080 한 장으로 렌더·저장하고 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 진단 0 · three REVISION "147" · WebGL2
  · loco: S커브 가속(0.28s 걷기 선행 → runBlend 상승 → 1.05s 뛰기 4.2 m/s) · 감속 관성 · 크로스페이드 가중치 · 저입력 걷기 유지 · 턴 리닝 · bindPose 반영 · Mixer 가중치/복원
  · puddle: ON/OFF · 좌우 분할 diff · disabled→원본 동일 · 프리셋 교체 diff · 리플 모션 · clearPuddles diff · CPU 미러 · uniforms 9 · drawCalls 0 · textures 0
  · haze: ON/OFF diff · 상승 불티 warm 커버리지 증가 · 시간 모션 diff · 프리셋 교체 diff · 절제(과노출 아님) · uniforms 8 · 텍스처 0 · RT 0
  · combined: 물웅덩이/아지랑이/로코모션 토글 각각 diff · 상태 복원 · dispose 7보고서 멱등·전 재질 원복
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
    ap.add_argument('--shot', default='/workspace/downloads/darkchoco-v49-part13.png')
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
        page.goto(f'{base}/qa/v49_part13_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__V49 && (window.__V49.ready || window.__V49.error)', timeout=args.timeout * 1000, polling=120)
        err = page.evaluate('window.__V49.error')
        if err:
            print('BOOT ERROR:', err[:6000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__V49.info')
        print('INFO', json.dumps({k: v for k, v in info.items() if k != 'cells'}, ensure_ascii=False))
        print('LOCO_INFO', json.dumps({
            'walk': {'state': info['cells']['loco']['walk']['state'], 'stats': info['cells']['loco']['walk']['stats']},
            'run': {'state': info['cells']['loco']['run']['state'], 'stats': info['cells']['loco']['run']['stats']},
            'trace': info['cells']['loco']['trace'], 'rois': info['cells']['loco']['rois'],
        }, ensure_ascii=False))
        print('PUDDLE_INFO', json.dumps({
            'left': info['cells']['puddle']['left'], 'right': info['cells']['puddle']['right'],
            'state': info['cells']['puddle']['state'], 'stats': info['cells']['puddle']['stats'],
            'matKeys': info['cells']['puddle']['matKeys'],
        }, ensure_ascii=False))
        print('HAZE_INFO', json.dumps({
            'rightPlume': info['cells']['haze']['rightPlume'], 'leftPlume': info['cells']['haze']['leftPlume'],
            'rightEmber': info['cells']['haze']['rightEmber'], 'state': info['cells']['haze']['state'],
            'stats': info['cells']['haze']['stats'], 'matKeys': info['cells']['haze']['matKeys'],
        }, ensure_ascii=False))
        print('COMBINED_INFO', json.dumps(info['cells']['combined'], ensure_ascii=False))

        loco_p = page.evaluate('window.__V49.probeLoco()')
        print('PROBE_LOCO', json.dumps(loco_p, ensure_ascii=False))
        pud_p = page.evaluate('window.__V49.probePuddle()')
        print('PROBE_PUDDLE', json.dumps(pud_p, ensure_ascii=False))
        haze_p = page.evaluate('window.__V49.probeHaze()')
        print('PROBE_HAZE', json.dumps(haze_p, ensure_ascii=False))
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
    want('programs >= 6', (info.get('programs') or 0) >= 6, info.get('programs'))

    cells = info.get('cells') or {}
    for key in ('loco', 'puddle', 'haze', 'combined'):
        c = cells.get(key) or {}
        full = c.get('full') or {}
        want(key + ': cell not blank (mean>=6 std>=8)', (full.get('mean') or 0) >= 6 and (full.get('std') or 0) >= 8, full)
        want(key + ': not blown out (mean<=170)', (full.get('mean') or 0) <= 170, full)

    # ── ① loco ──
    lp = loco_p
    pdiff = lp.get('poseDiff') or {}
    want('loco probe: walk vs run pose visibly different (meanAbs>=0.5 · changedFrac>=0.02)', num(pdiff, 'meanAbs') >= 0.5 and num(pdiff, 'changedFrac') >= 0.02, pdiff)
    adiff = lp.get('adapterDiff') or {}
    want('loco probe: bindPose adapter re-poses mannequin to run (meanAbs>=0.5)', num(adiff, 'meanAbs') >= 0.5, adiff)
    want('loco probe: adapter state reached run', (lp.get('adapterState') or {}).get('mode') == 'run' and num(lp.get('adapterState'), 'runBlend') > 0.95, lp.get('adapterState'))
    tr = lp.get('trace') or {}
    want('loco trace: walks first — speed@0.28s ≈ walkSpeed (1.4~1.65)', 1.4 <= num(tr, 'speedAt028') <= 1.65, tr)
    want('loco trace: run blend starts right after walkHoldSec (0.28 <= firstRunBlendAt <= 0.32)', 0.28 <= num(tr, 'firstRunBlendAt') <= 0.32, tr)
    want('loco trace: S-curve ramp — 0.36s < 0.60s < 1.05s speed and reaches runSpeed 4.2 at 1.05s',
         num(tr, 'speedAt036') < num(tr, 'speedAt060') < num(tr, 'speedAt105') and 4.1 <= num(tr, 'speedAt105') <= 4.25, tr)
    want('loco trace: run mode engaged between 0.29s and 0.70s', 0.29 <= num(tr, 'firstRunModeAt') <= 0.70, tr)
    want('loco trace: acceleration monotonic during hold', tr.get('monotonic') is True, tr)
    want('loco trace: stop inertia after release@1.30s (1.40s slower than peak · end ~0)',
         num(tr, 'speedAt140') < num(tr, 'speedAt130') - 0.1 and num(tr, 'speedAt140') > 0.5 and num(tr, 'endSpeed') < 0.6, tr)
    wa = lp.get('weightsAt') or {}
    w015 = wa.get('0.15') or {}
    w036 = wa.get('0.36') or {}
    w060 = wa.get('0.6') or {}
    w105 = wa.get('1.05') or {}
    want('loco weights: at 0.15s walking only (walkWeight>=0.8 · runWeight<=0.01 · mode walk)', num(w015, 'walkWeight') >= 0.8 and num(w015, 'runWeight') <= 0.01 and w015.get('mode') == 'walk', w015)
    want('loco weights: crossfade at 0.60s (walkWeight>0.03 and runWeight>0.03)', num(w060, 'walkWeight') > 0.03 and num(w060, 'runWeight') > 0.03, w060)
    want('loco weights: at 1.05s running only (runWeight>=0.95 · walkWeight<=0.03 · mode run)', num(w105, 'runWeight') >= 0.95 and num(w105, 'walkWeight') <= 0.03 and w105.get('mode') == 'run', w105)
    want('loco weights: 0.36s is still mostly walking (runWeight<0.2 · walkWeight>0.5)', num(w036, 'runWeight') < 0.2 and num(w036, 'walkWeight') > 0.5, w036)
    li = lp.get('lowInput') or {}
    want('loco low input 0.3 stays walking (mode walk · runBlend 0 · runEngaged false · speed<=walkSpeed)',
         li.get('mode') == 'walk' and num(li, 'runBlend') == 0 and li.get('runEngaged') is False and 0.5 <= num(li, 'speed') <= 1.6, li)
    tn = lp.get('turn') or {}
    want('loco turn lean visible (maxAbsLeanRoll>=1.0°) and run pitch > walk pitch', num(tn, 'maxAbsLeanRoll') >= 1.0 and num(tn, 'pitchRun') > num(tn, 'pitchWalk') + 1.0, tn)
    ms = lp.get('mixSnapshot') or {}
    mr = lp.get('mixRestored') or {}
    want('loco mixer adapter: weights driven (walk~0 · run~1 · idle~0) · autoPlay · mixer.update driven', num(ms, 'walk') <= 0.02 and num(ms, 'run') >= 0.95 and num(ms, 'idle') <= 0.02 and ms.get('played') is True and num(ms, 'mixerTime') > 0.5, ms)
    want('loco mixer adapter: unbind restores original weights (1)', abs(num(mr, 'walk') - 1) < 1e-6 and abs(num(mr, 'run') - 1) < 1e-6 and abs(num(mr, 'idle') - 1) < 1e-6, mr)
    lst = lp.get('states') or {}
    want('loco states: walk state mode walk@0.36s · run state mode run@1.05s · enabled', (lst.get('walk') or {}).get('mode') == 'walk' and (lst.get('run') or {}).get('mode') == 'run' and (lst.get('walk') or {}).get('enabled') is True and (lst.get('run') or {}).get('enabled') is True, {k: (v.get('mode'), v.get('speed'), v.get('enabled')) for k, v in lst.items()})
    lsts = lp.get('stats') or {}
    want('loco stats: drawCalls 0 · lights 0 · textures 0 · boundPoseCallbacks 1',
         all((v or {}).get('drawCallsAdded') == 0 and (v or {}).get('lightsAdded') == 0 and (v or {}).get('textures') == 0 and (v or {}).get('poseCallbacks') == 1 for v in lsts.values()), lsts)
    lroi = cells.get('loco', {}).get('rois') or {}
    for side in ('walk', 'run'):
        s = (lroi.get(side) or {}).get('stats') or {}
        want('loco ROI %s not blank (mean>=6 std>=8)' % side, num(s, 'mean') >= 6 and num(s, 'std') >= 8, s)

    # ── ② puddle ──
    pd = cells.get('puddle') or {}
    pst = pd.get('state') or {}
    psg = pd.get('stats') or {}
    want('puddle info: preset rainy · enabled · puddles 4 · compiled>=4 · attached>=4', pst.get('preset') == 'rainy' and pst.get('enabled') is True and pst.get('puddles') == 4 and (pst.get('compiled') or 0) >= 4 and (pst.get('attached') or 0) >= 4, (pst.get('preset'), pst.get('puddles'), pst.get('compiled'), pst.get('attached')))
    want('puddle stats: drawCalls 0 · lightsAdded 0 · textures 0 · textureMemoryMB 0 · mappedUniforms 9 · maxPuddles 8',
         psg.get('drawCallsAdded') == 0 and psg.get('lightsAdded') == 0 and psg.get('textures') == 0 and psg.get('textureMemoryMB') == 0 and psg.get('mappedUniforms') == 9 and psg.get('maxPuddles') == 8, psg)
    pmk = pd.get('matKeys') or {}
    want('puddle matKeys: ground/slab/wall/wood/lamp all patched', all(v is True for v in pmk.values()), pmk)
    pp = pud_p
    want('puddle probe: ON/OFF differs on pavement (meanAbs>=1.0 · changedFrac>=0.05)', num(pp.get('onOffDiff'), 'meanAbs') >= 1.0 and num(pp.get('onOffDiff'), 'changedFrac') >= 0.05, pp.get('onOffDiff'))
    want('puddle probe: left/right split visible (meanAbs>=1.0)', num(pp.get('splitDiff'), 'meanAbs') >= 1.0, pp.get('splitDiff'))
    want('puddle probe: disabled → original dry stone identical (meanAbs<0.3)', num(pp.get('disabledVsLeft'), 'meanAbs') < 0.3, pp.get('disabledVsLeft'))
    want('puddle probe: preset rainy→moonlit changes reflection (meanAbs>=0.4)', num(pp.get('presetDiff'), 'meanAbs') >= 0.4, pp.get('presetDiff'))
    want('puddle probe: ripple time motion visible (meanAbs>=0.015)', num(pp.get('rippleMotion'), 'meanAbs') >= 0.015, pp.get('rippleMotion'))
    want('puddle probe: clearPuddles → dry pavement (meanAbs>=0.8)', num(pp.get('clearDiff'), 'meanAbs') >= 0.8, pp.get('clearDiff'))
    on_s = pp.get('onRightStats') or {}
    dry_s = pp.get('dryLeftStats') or {}
    want('puddle probe: wet half reflects sky-blue (on blue coverage > dry blue + 0.05 · dry blue ~0) and differs from dry (sat delta or blue delta)', num(on_s, 'blue') > num(dry_s, 'blue') + 0.05 and num(dry_s, 'blue') <= 0.01, (on_s.get('blue'), dry_s.get('blue'), on_s.get('mean'), dry_s.get('mean')))
    pcpu = pp.get('cpu') or {}
    want('puddle CPU mirror: center puddle mask>=0.85 · wet>=puddle · fresnel in (0.02,1) · linear reflect color > 0',
         num(pcpu, 'puddle') >= 0.85 and num(pcpu, 'wet') >= num(pcpu, 'puddle') and 0.02 < num(pcpu, 'fresnel') < 1.0 and sum(pcpu.get('color') or [0, 0, 0]) > 0.0, pcpu)
    want('puddle state restored: rainy · enabled', (pp.get('state') or {}).get('preset') == 'rainy' and (pp.get('state') or {}).get('enabled') is True, pp.get('state'))

    # ── ③ haze ──
    hz = cells.get('haze') or {}
    hst = hz.get('state') or {}
    hsg = hz.get('stats') or {}
    want('haze info: preset campfire · enabled · materials 2', hst.get('preset') == 'campfire' and hst.get('enabled') is True and hst.get('materials') == 2, (hst.get('preset'), hst.get('enabled'), hst.get('materials')))
    want('haze stats: mappedUniforms 8 (haze 4 + ember 5 − 공유 시간 1) · drawCallsAdded 0 · lightsAdded 0 · textures 0',
         hsg.get('mappedUniforms') == 8 and hsg.get('hazeUniforms') == 4 and hsg.get('emberUniforms') == 5 and hsg.get('drawCallsAdded') == 0 and hsg.get('lightsAdded') == 0 and hsg.get('textures') == 0, hsg)
    hmk = hz.get('matKeys') or {}
    want('haze matKeys: haze mesh material === createHazeMaterial · ember points material === createEmberMaterial', hmk.get('haze') is True and hmk.get('ember') is True, hmk)
    hp = haze_p
    hon = hp.get('onStats') or {}
    hoff = hp.get('offStats') or {}
    want('haze probe: V49 ON raises plume region brightness (on mean > off mean + 0.3 · change visible meanAbs>=0.5 · changedFrac>=0.01)', num(hon, 'mean') > num(hoff, 'mean') + 0.3 and num(hp.get('offDiff'), 'meanAbs') >= 0.5 and num(hp.get('offDiff'), 'changedFrac') >= 0.01, (hon.get('mean'), hoff.get('mean'), hp.get('offDiff')))
    want('haze probe: time motion (haze flow + rising embers) visible (meanAbs>=0.2)', num(hp.get('motionDiff'), 'meanAbs') >= 0.2, hp.get('motionDiff'))
    want('haze probe: preset campfire→forge changes plume (meanAbs>=0.3)', num(hp.get('presetDiff'), 'meanAbs') >= 0.3, hp.get('presetDiff'))
    he = hp.get('ember') or {}
    want('haze probe: embers add warm spark pixels above flame (onWarm > offWarm + 0.004 · onWarm>=0.008)', num(he, 'onWarm') >= 0.008 and num(he, 'onWarm') > num(he, 'offWarm') + 0.004, he)
    want('haze probe: embers alive at later time (laterWarm>=0.004)', num(he, 'laterWarm') >= 0.004, he)
    want('haze restrained: plume-top region (above flame) gently lit (topOn mean > topOff+0.2 · mean<=70 · bright<=0.05) and plume not blown out (mean<=155)',
         num(hp.get('topOn'), 'mean') > num(hp.get('topOff'), 'mean') + 0.2 and num(hp.get('topOn'), 'mean') <= 70 and num(hp.get('topOn'), 'bright') <= 0.05 and num(hon, 'mean') <= 155,
         (hp.get('topOn'), hp.get('topOff'), hon.get('mean')))
    hcpu = hp.get('cpu') or {}
    want('haze CPU mirror: streak alpha reaches >=0.12 · top fades (<=30% of max) · edge ~0 · ember rises', num(hcpu, 'gridMax') >= 0.12 and num(hcpu, 'topAlpha') <= num(hcpu, 'gridMax') * 0.3 and num(hcpu, 'edgeAlpha') <= 0.03 and num((hcpu.get('ember') or {}), 'y') > 0.0, hcpu)
    want('haze state restored: campfire · enabled', (hp.get('state') or {}).get('preset') == 'campfire' and (hp.get('state') or {}).get('enabled') is True, hp.get('state'))

    # ── ④ combined ──
    cb = cells.get('combined') or {}
    for k in ('hero', 'fire', 'path'):
        s = (cb.get(k) or {}).get('stats') or {}
        want('combined %s ROI not blank (mean>=5 std>=8)' % k, num(s, 'mean') >= 5 and num(s, 'std') >= 8, s)
    cbc = cb.get('loco') or {}
    want('combined loco: state run · speed≈4.2 · runBlend≈1 · enabled', (cbc.get('state') or {}).get('mode') == 'run' and 4.0 <= num(cbc.get('state') or {}, 'speed') <= 4.25 and num(cbc.get('state') or {}, 'runBlend') > 0.95 and (cbc.get('state') or {}).get('enabled') is True, cbc.get('state'))
    want('combined puddle: dusk · enabled · puddles 4 · compiled>=1', (cb.get('puddle') or {}).get('state', {}).get('preset') == 'dusk' and (cb.get('puddle') or {}).get('state', {}).get('enabled') is True and (cb.get('puddle') or {}).get('state', {}).get('puddles') == 4 and ((cb.get('puddle') or {}).get('stats') or {}).get('drawCallsAdded') == 0, cb.get('puddle'))
    want('combined haze: campfire · enabled · materials 2', (cb.get('haze') or {}).get('state', {}).get('preset') == 'campfire' and (cb.get('haze') or {}).get('state', {}).get('enabled') is True and ((cb.get('haze') or {}).get('stats') or {}).get('materials') == 2, cb.get('haze'))
    cmk = cb.get('matKeys') or {}
    want('combined matKeys: ground/slab/stone/wood/roof/lamp patched by puddle · flame/flameCore (Basic) not patched',
         cmk.get('ground') is True and cmk.get('slab') is True and cmk.get('stone') is True and cmk.get('wood') is True and cmk.get('roof') is True
         and cmk.get('lamp') is True and cmk.get('flame') is False and cmk.get('flameCore') is False, cmk)
    cp = comb_p
    want('combined probe: puddle toggle visible (meanAbs>=0.3)', num(cp.get('pathPuddleOff'), 'meanAbs') >= 0.3, cp.get('pathPuddleOff'))
    want('combined probe: haze toggle visible (meanAbs>=0.3)', num(cp.get('fireHazeOff'), 'meanAbs') >= 0.3, cp.get('fireHazeOff'))
    want('combined probe: hero locomotion pose visible (meanAbs>=0.5)', num(cp.get('heroPoseOff'), 'meanAbs') >= 0.5, cp.get('heroPoseOff'))
    cst = cp.get('states') or {}
    want('combined states restored: puddle enabled · haze enabled · loco enabled run',
         (cst.get('puddle') or {}).get('enabled') is True and (cst.get('haze') or {}).get('enabled') is True and (cst.get('loco') or {}).get('enabled') is True and (cst.get('loco') or {}).get('mode') == 'run', cst)

    # ── disposeAll ──
    rep = disp.get('reports') or []
    want('dispose: 7 reports (combined 3 · loco 2 · puddle 1 · haze 1)', len(rep) == 7, len(rep))
    for r in rep:
        rp = r.get('report') or {}
        kind = r.get('kind') or ''
        if 'loco' in kind:
            want('dispose %s: disposed · drawCalls 0 · lights 0 · textures 0 · errors 0' % kind,
                 rp.get('disposed') is True and rp.get('drawCallsAdded') == 0 and rp.get('lightsAdded') == 0 and rp.get('textures') == 0 and rp.get('errors') == 0, r)
        elif 'puddle' in kind:
            want('dispose %s: disposed · materials>=4 · textures 0 · textureMemoryMB 0 · errors 0' % kind,
                 rp.get('disposed') is True and (rp.get('materials') or 0) >= 4 and rp.get('textures') == 0 and rp.get('textureMemoryMB') == 0 and rp.get('errors') == 0, r)
        else:
            want('dispose %s: disposed · materials 2 · textures 0 · drawCalls 0 · errors 0' % kind,
                 rp.get('disposed') is True and rp.get('materials') == 2 and rp.get('textures') == 0 and rp.get('drawCallsAdded') == 0 and rp.get('errors') == 0, r)
    want('dispose: idempotent & all disposed', disp.get('secondIdentical') is True and disp.get('allDisposed') is True, disp)
    want('dispose: materials restored · puddles cleared · haze disabled · loco disabled',
         disp.get('puddleRestored') is True and disp.get('combinedRestored') is True and disp.get('puddleCellPuddlesCleared') is True
         and disp.get('hazeStateDisabled') is True and disp.get('locoDisabled') is True, disp)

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
