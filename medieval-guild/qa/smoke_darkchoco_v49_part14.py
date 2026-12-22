#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.9.12 (차기 14탄) — Playwright + 실제 three.js r147 WebGL2 실렌더 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v49_part14.py \\
      [--shot /workspace/downloads/darkchoco-v49-part14.png]

qa/v49_part14_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js) WebGL2 로
  · ① DungeonDustMotesLightV49 — 왼쪽 창(대조군) vs 오른쪽 성소 빛줄기+먼지 입자 · 오른쪽 횃불 빛줄기
  · ② CombatHitStopKnockbackV49 — 왼쪽 무피격 고렘 vs 오른쪽 heavy 일격 0.2s 후(림 플래시 + 넉백) + CPU 타임라인 차트
  · ③ DarkMuseEngineBridgeV49 — 다크초코 3D(lifecycle) + 다크뮤즈 블록 공장(pure) 이 한 결정론 프레임 루프에서 도는 스테이지
  · ④ 통합 — 성소 회랑의 빛줄기+먼지 · 기사의 일격(히트스탑·넉백·림 플래시) · 브리지 구동
을 1920×1080 한 장으로 렌더·저장하고 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 진단 0 · three REVISION "147" · WebGL2
  · dust   : ON/OFF diff · 대조군 불변 · 프리셋 교체 diff · 시간 모션 · 엣지 vs 중앙 페이드 · 절제(과노출 없음) · CPU 미러 · uniforms 8 · drawCalls 0 · textures 0
  · hitfeel: 림 플래시 OFF diff · 넉백 OFF diff · CPU 타임라인(동결 120ms · 피크 변위 · 플래시 감쇠) · uniforms 2 · attached/compiled · drawCalls 0
  · bridge : 결정론 24프레임 동일 · fail-closed 격리(던지는 블록만) · dispose 멱등 · 프레임 모션 diff
  · combined: 빛줄기/플래시/넉백 토글 각각 diff · 상태 복원 · dispose 7보고서 멱등 · 재질 원복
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
    ap.add_argument('--shot', default='/workspace/downloads/darkchoco-v49-part14.png')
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
        page.goto(f'{base}/qa/v49_part14_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__V49 && (window.__V49.ready || window.__V49.error)', timeout=args.timeout * 1000, polling=120)
        err = page.evaluate('window.__V49.error')
        if err:
            print('BOOT ERROR:', err[:6000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__V49.info')
        print('INFO', json.dumps({k: v for k, v in info.items() if k != 'cells'}, ensure_ascii=False))
        print('DUST_INFO', json.dumps({
            'leftWindow': info['cells']['dust']['leftWindow'], 'rightShaft': info['cells']['dust']['rightShaft'],
            'sanctuary': {'state': info['cells']['dust']['sanctuary']['state'], 'stats': info['cells']['dust']['sanctuary']['stats']},
            'torch': {'state': info['cells']['dust']['torch']['state'], 'stats': info['cells']['dust']['torch']['stats']},
            'matKeys': info['cells']['dust']['matKeys'],
        }, ensure_ascii=False))
        print('HITFEEL_INFO', json.dumps({
            'target': info['cells']['hitfeel']['target'], 'control': info['cells']['hitfeel']['control'],
            'hit': info['cells']['hitfeel']['hit'], 'state': info['cells']['hitfeel']['state'],
            'stats': info['cells']['hitfeel']['stats'], 'matKeys': info['cells']['hitfeel']['matKeys'],
        }, ensure_ascii=False))
        print('BRIDGE_INFO', json.dumps({
            'pod': info['cells']['bridge']['pod'], 'factory': info['cells']['bridge']['factory'],
            'frame': info['cells']['bridge']['frame'], 'results': info['cells']['bridge']['results'],
            'state': info['cells']['bridge']['state'], 'stats': info['cells']['bridge']['stats'],
            'bridgeId': info['cells']['bridge']['bridgeId'], 'bridgeVersion': info['cells']['bridge']['bridgeVersion'], 'bridgeKind': info['cells']['bridge']['bridgeKind'],
        }, ensure_ascii=False))
        print('COMBINED_INFO', json.dumps(info['cells']['combined'], ensure_ascii=False))

        dust_p = page.evaluate('window.__V49.probeDust()')
        print('PROBE_DUST', json.dumps(dust_p, ensure_ascii=False))
        hit_p = page.evaluate('window.__V49.probeHitFeel()')
        print('PROBE_HITFEEL', json.dumps(hit_p, ensure_ascii=False))
        bridge_p = page.evaluate('window.__V49.probeBridge()')
        print('PROBE_BRIDGE', json.dumps(bridge_p, ensure_ascii=False))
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
    for key in ('dust', 'hitfeel', 'bridge', 'combined'):
        c = cells.get(key) or {}
        full = c.get('full') or {}
        want(key + ': cell not blank (mean>=6 std>=8)', (full.get('mean') or 0) >= 6 and (full.get('std') or 0) >= 8, full)
        want(key + ': not blown out (mean<=170)', (full.get('mean') or 0) <= 170, full)

    # ── ① dust ──
    d = cells.get('dust') or {}
    ds = d.get('sanctuary') or {}
    dt_ = d.get('torch') or {}
    dst = ds.get('state') or {}
    dstats = ds.get('stats') or {}
    dtst = dt_.get('state') or {}
    dts = dt_.get('stats') or {}
    want('dust info: sanctuary · enabled · materials 2', dst.get('preset') == 'sanctuary' and dst.get('enabled') is True and dst.get('materials') == 2, (dst.get('preset'), dst.get('materials')))
    want('dust info: torch preset dungeonTorch · enabled · materials 2', dtst.get('preset') == 'dungeonTorch' and dtst.get('enabled') is True and dtst.get('materials') == 2, dtst.get('preset'))
    want('dust stats: mappedUniforms 8 · shaft 5 · mote 4 · drawCalls 0 · lightsAdded 0 · textures 0 · textureMemoryMB 0 · geometries 0',
         dstats.get('mappedUniforms') == 8 and dstats.get('shaftUniforms') == 5 and dstats.get('moteUniforms') == 4 and dstats.get('drawCallsAdded') == 0
         and dstats.get('lightsAdded') == 0 and dstats.get('textures') == 0 and dstats.get('textureMemoryMB') == 0 and dstats.get('geometries') == 0, dstats)
    dmk = d.get('matKeys') or {}
    want('dust matKeys: shaft/mote/torchShaft/torchMote all share manager uDustTime', all(v is True for v in dmk.values()), dmk)
    dp = dust_p
    want('dust probe: ON/OFF differs on right shaft (meanAbs>=0.4 · changedFrac>=0.01)', num(dp.get('offDiff'), 'meanAbs') >= 0.4 and num(dp.get('offDiff'), 'changedFrac') >= 0.01, dp.get('offDiff'))
    want('dust probe: left control window unchanged when toggling (meanAbs<0.25)', num(dp.get('leftDiff'), 'meanAbs') < 0.25, dp.get('leftDiff'))
    want('dust probe: shaft raises brightness (on mean > off mean + 0.8) & coverage increases', num(dp.get('onStats'), 'mean') > num(dp.get('offStats'), 'mean') + 0.8 and num(dp, 'onCov48') > num(dp, 'offCov48') + 0.01, (dp.get('onStats'), dp.get('offStats'), dp.get('onCov48'), dp.get('offCov48')))
    want('dust probe: time motion visible (meanAbs>=0.04)', num(dp.get('motionDiff'), 'meanAbs') >= 0.04, dp.get('motionDiff'))
    want('dust probe: preset sanctuary→dungeonTorch→ceilingCrack changes shaft (meanAbs>=0.2)', num(dp.get('presetTorchDiff'), 'meanAbs') >= 0.2 and num(dp.get('presetCrackDiff'), 'meanAbs') >= 0.2, (dp.get('presetTorchDiff'), dp.get('presetCrackDiff')))
    want('dust restrained: right shaft not blown out (mean<=110 · bright<=0.05)', num(dp.get('onStats'), 'mean') <= 110 and num(dp.get('onStats'), 'bright') <= 0.05, dp.get('onStats'))
    cs = dp.get('centerStrip') or {}
    el = dp.get('edgeL') or {}
    er = dp.get('edgeR') or {}
    tp = dp.get('topStrip') or {}
    bp = dp.get('botStrip') or {}
    want('dust edges fade: center brighter than left/right edges (center > edge + 0.3)', num(cs, 'mean') > num(el, 'mean') + 0.3 and num(cs, 'mean') > num(er, 'mean') + 0.3, (cs.get('mean'), el.get('mean'), er.get('mean')))
    want('dust edges fade: bottom strip dimmer than center (top fade는 CPU 미러 topMean 으로 검증)', num(bp, 'mean') < num(cs, 'mean') * 0.9 and num(tp, 'mean') > 0, (tp.get('mean'), bp.get('mean'), cs.get('mean')))
    dcpu = dp.get('cpu') or {}
    want('dust CPU mirror: gridMax 0.02~0.45 · centerMean>0.02 · edge<=5% · top<=15% · bottom<=5% of max',
         0.02 <= num(dcpu, 'gridMax') <= 0.45 and num(dcpu, 'centerMean') > 0.02 and num(dcpu, 'edgeMean') <= num(dcpu, 'gridMax') * 0.05
         and num(dcpu, 'topMean') <= num(dcpu, 'gridMax') * 0.15 and num(dcpu, 'botMean') <= num(dcpu, 'gridMax') * 0.05, dcpu)
    mcpu = dcpu.get('mote') or {}
    want('dust CPU mirror: mote alive (gate>0 · alpha>0 · size 1~24)', num(mcpu, 'gate') > 0 and num(mcpu, 'alpha') > 0 and 1 <= num(mcpu, 'size') <= 24, mcpu)
    want('dust state restored: sanctuary · enabled', (dp.get('state') or {}).get('preset') == 'sanctuary' and (dp.get('state') or {}).get('enabled') is True, dp.get('state'))

    # ── ② hitfeel ──
    h = cells.get('hitfeel') or {}
    hst = h.get('state') or {}
    hsg = h.get('stats') or {}
    hh = h.get('hit') or {}
    hsnap = hh.get('snap') or {}
    want('hitfeel info: preset heavy · flashSec 0.40 · flashIntensity 2.0 · enabled · targets 1',
         hst.get('preset') == 'heavy' and abs(num(hst, 'flashSec') - 0.40) < 1e-6 and abs(num(hst, 'flashIntensity') - 2.0) < 1e-6 and hst.get('enabled') is True and hst.get('targets') == 1, (hst.get('preset'), hst.get('flashSec'), hst.get('flashIntensity'), hst.get('targets')))
    want('hitfeel info: heavy hitStopMs 120 (0.06~0.12s) · displacement 1.0 · 0.2s 시점 kbX>0.4 · flash>0.2',
         hh.get('hitStopMs') == 120 and abs(num(hh, 'displacement') - 1.0) < 1e-6 and num(hsnap, 'kbX') > 0.4 and num(hsnap, 'flashIntensity') > 0.2, (hh, hsnap))
    want('hitfeel stats: mappedUniforms 2 · attachedMaterials 1 · compiled>=1 · drawCalls 0 · lightsAdded 0 · textures 0 · geometries 0',
         hsg.get('mappedUniforms') == 2 and hsg.get('attachedMaterials') == 1 and (hsg.get('compiled') or 0) >= 1 and hsg.get('drawCallsAdded') == 0
         and hsg.get('lightsAdded') == 0 and hsg.get('textures') == 0 and hsg.get('geometries') == 0, hsg)
    hmk = h.get('matKeys') or {}
    want('hitfeel matKeys: target patched with v49_rim_flash_v1 · control unpatched', hmk.get('target') is True and hmk.get('control') is False, hmk)
    tgt_s = h.get('target', {}).get('stats') or {}
    ctl_s = h.get('control', {}).get('stats') or {}
    want('hitfeel ROIs not blank (target & control mean>=8 std>=8)', num(tgt_s, 'mean') >= 8 and num(tgt_s, 'std') >= 8 and num(ctl_s, 'mean') >= 8 and num(ctl_s, 'std') >= 8, (tgt_s, ctl_s))
    hp = hit_p
    want('hitfeel probe: 림 플래시 OFF diff visible (meanAbs>=0.4 · changedFrac>=0.005)', num(hp.get('flashDiff'), 'meanAbs') >= 0.4 and num(hp.get('flashDiff'), 'changedFrac') >= 0.005, hp.get('flashDiff'))
    want('hitfeel probe: 넉백 변위 OFF diff visible (meanAbs>=0.3)', num(hp.get('kbDiff'), 'meanAbs') >= 0.3, hp.get('kbDiff'))
    hcpu = hp.get('cpu') or {}
    a20 = hcpu.get('at020') or {}
    a40 = hcpu.get('at040') or {}
    a70 = hcpu.get('at070') or {}
    want('hitfeel CPU: 히트스탑 120ms 동안 12스텝 완전 동결(scale 0) · 0.20s 에 scale 1 · 0.20s 시 넉백 x>0.4 · flash>0.2',
         hcpu.get('frozenFrames') == 12 and num(a20, 'scale') == 1 and num(a20, 'kb') > 0.4 and num(a20, 'flash') > 0.2, (hcpu.get('frozenFrames'), a20))
    want('hitfeel CPU: 넉백 피크 0.75~1.05m (tPeak 0.24~0.40s) · 0.40s > 0.70s 로 복귀 중 · 0.70s flash 0',
         0.75 <= num(hcpu, 'peakKb') <= 1.05 and 0.24 <= num(hcpu, 'tPeak') <= 0.40 and num(a40, 'kb') > num(a70, 'kb') and num(a70, 'kb') > 0.05 and num(a70, 'flash') <= 0.01, (hcpu.get('peakKb'), hcpu.get('tPeak'), a40.get('kb'), a70.get('kb'), a70.get('flash')))
    want('hitfeel state: preset heavy · targets 1', (hp.get('state') or {}).get('preset') == 'heavy' and (hp.get('state') or {}).get('targets') == 1, hp.get('state'))

    # ── ③ bridge ──
    b = cells.get('bridge') or {}
    bst = b.get('state') or {}
    bs = b.get('stats') or {}
    want('bridge info: id dark_muse_engine_bridge_v49 · v49.12.0 · kind lifecycle', b.get('bridgeId') == 'dark_muse_engine_bridge_v49' and b.get('bridgeVersion') == '49.12.0' and b.get('bridgeKind') == 'lifecycle', (b.get('bridgeId'), b.get('bridgeVersion'), b.get('bridgeKind')))
    want('bridge info: 24프레임 · time 0.4 · blocks 2 active 2 · errors 0 · quarantined []',
         bst.get('initialized') is True and bst.get('disposed') is False and bst.get('frame') == 24 and abs(num(bst, 'time') - 0.4) < 1e-6 and bst.get('blocks') == 2 and bst.get('active') == 2 and bst.get('errors') == 0 and bst.get('quarantined') == [], bst)
    bres = b.get('results') or {}
    bdark = bres.get('darkchoco3d_stage') or {}
    bmuse = bres.get('darkmuse_block_factory') or {}
    want('bridge results: lifecycle tick 24 · pure step 24 bars 12 · ran 2', bdark.get('tick') == 24 and bmuse.get('step') == 24 and len(bmuse.get('bars') or []) == 12 and b.get('ran') == 2, (bdark.get('tick'), bmuse.get('step'), len(bmuse.get('bars') or [])))
    want('bridge stats: frames 24 · updates 48 · errors 0 · rejects 0', bs.get('frames') == 24 and bs.get('updates') == 48 and bs.get('errors') == 0 and bs.get('rejects') == 0, bs)
    bp_ = bridge_p
    want('bridge probe: 결정론 24프레임 동일 (두 독립 브리지 JSON 완전 일치)', bp_.get('deterministic') is True, bp_.get('deterministic'))
    fc = bp_.get('failClosed') or {}
    want('bridge probe: fail-closed — 던지는 블록만 격리 · 정상 블록 계속 · 오류 1 · dispose 멱등 · disposed 후 update 거부',
         fc.get('ok') is True and fc.get('goodRan') is True and fc.get('quarantined') is True and fc.get('errors') is True and fc.get('disposed') is True and fc.get('disposedUpdateRefused') is True, fc)
    want('bridge probe: +6프레임 모션 diff (pod>=0.2 · factory>=0.2) · frame 30', num(bp_.get('motionPod'), 'meanAbs') >= 0.2 and num(bp_.get('motionFac'), 'meanAbs') >= 0.2 and bp_.get('frame') == 30, (bp_.get('motionPod'), bp_.get('motionFac'), bp_.get('frame')))
    want('bridge probe: errors 0 · state frame 30', bp_.get('errors') == 0 and (bp_.get('state') or {}).get('frame') == 30, bp_.get('state'))

    # ── ④ combined ──
    cb = cells.get('combined') or {}
    for k in ('golem', 'shaft'):
        s = (cb.get(k) or {}).get('stats') or {}
        want('combined %s ROI not blank (mean>=6 std>=8)' % k, num(s, 'mean') >= 6 and num(s, 'std') >= 8, s)
    cstage = cb.get('stage') or {}
    want('combined info: frame 24 · errors 0 · tick 24 · heavy hitStopMs 120 · scale 1(동결 해제) · flash 0.2~0.8 · kbX 0.5~1.2 · dustTime 0.4',
         cb.get('frame') == 24 and cb.get('errors') == 0 and cstage.get('tick') == 24 and cstage.get('hitStopMs') == 120 and cstage.get('scale') == 1
         and 0.2 <= num(cstage, 'flash') <= 0.8 and 0.5 <= num(cstage, 'kbX') <= 1.2 and abs(num(cstage, 'dustTime') - 0.4) < 1e-6, cstage)
    cmk = cb.get('matKeys') or {}
    want('combined matKeys: golem patched · knight/wall unpatched', cmk.get('golem') is True and cmk.get('knight') is False and cmk.get('wall') is False, cmk)
    cst = cb.get('state') or {}
    want('combined state: bridge initialized · active 2 · dust enabled 0.4 · feel enabled targets 1',
         cst.get('initialized') is True and cst.get('active') == 2 and (cb.get('dustState') or {}).get('enabled') is True and abs(num(cb.get('dustState') or {}, 'time') - 0.4) < 1e-6 and (cb.get('feelState') or {}).get('enabled') is True and (cb.get('feelState') or {}).get('targets') == 1, cst)
    cp = comb_p
    want('combined probe: 빛줄기 토글 diff >= 0.3', num(cp.get('shaftDustOff'), 'meanAbs') >= 0.3, cp.get('shaftDustOff'))
    want('combined probe: 림 플래시 토글 diff >= 0.3', num(cp.get('golemFlashOff'), 'meanAbs') >= 0.3, cp.get('golemFlashOff'))
    want('combined probe: 넉백 토글 diff >= 0.3', num(cp.get('golemKbOff'), 'meanAbs') >= 0.3, cp.get('golemKbOff'))
    cps = cp.get('states') or {}
    want('combined states restored: bridge ok · dust enabled · feel enabled',
         (cps.get('bridge') or {}).get('initialized') is True and (cps.get('bridge') or {}).get('disposed') is False and (cps.get('bridge') or {}).get('active') == 2 and (cps.get('bridge') or {}).get('errors') == 0
         and (cps.get('dust') or {}).get('enabled') is True and (cps.get('feel') or {}).get('enabled') is True, cps)

    # ── disposeAll ──
    rep = disp.get('reports') or []
    want('dispose: 7 reports (combined 3 · bridge 1 · feel 1 · dust 2)', len(rep) == 7, len(rep))
    for r in rep:
        rp = r.get('report') or {}
        kind = r.get('kind') or ''
        if 'bridge' in kind:
            want('dispose %s: disposed · errors 0 · blocks 2 · frames>0' % kind, rp.get('disposed') is True and rp.get('errors') == 0 and rp.get('blocks') == 2 and (rp.get('frames') or 0) > 0, r)
        elif 'feel' in kind:
            want('dispose %s: disposed · materials>=1 · textures 0 · drawCalls 0 · errors 0' % kind,
                 rp.get('disposed') is True and (rp.get('materials') or 0) >= 1 and rp.get('textures') == 0 and rp.get('drawCallsAdded') == 0 and rp.get('errors') == 0, r)
        else:
            want('dispose %s: disposed · materials>=2 · textures 0 · textureMemoryMB 0 · errors 0' % kind,
                 rp.get('disposed') is True and (rp.get('materials') or 0) >= 2 and rp.get('textures') == 0 and rp.get('textureMemoryMB') == 0 and rp.get('errors') == 0, r)
    want('dispose: idempotent & all disposed', disp.get('secondIdentical') is True and disp.get('allDisposed') is True, disp)
    want('dispose: 재질 원복 · dust/feel/bridge disabled', disp.get('allRestored') is True and disp.get('dustDisabled') is True and disp.get('feelDisabled') is True and disp.get('bridgeDisposed') is True, disp)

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
