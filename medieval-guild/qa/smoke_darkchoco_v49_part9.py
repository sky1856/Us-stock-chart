#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.9.7 (차기 9탄) — Playwright + 실제 three.js r147 WebGL2 실렌더 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v49_part9.py \\
      [--shot /workspace/downloads/darkchoco-v49-part9.png]

qa/v49_part9_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js) WebGL2 로
  · ① GroundTrailDeformV49 — 일반 지면(대조군) vs onBeforeCompile 지면 발자국 패임(snow·mud·sand) + 32포인트 Float DataTexture 링버퍼
  · ② CombatShieldRimV49 — 피격 0.12s 흰/붉은 림 플래시 + 육각 에너지 쉴드 구(마법사)·캡슐(보스) + 피격 파동 리플
  · ③ TorchPlume3DV49 — 인스턴스드 1드로우콜 3D 화염 혀 + 상승 연기 + 불씨 스파크 (거리 LOD·자동 페이드)
  · ③ stages — TorchPlume3DV49 시간 프레임 4컷(t=0.0·0.45·0.90·1.35s)
을 1920×1080 한 장으로 렌더·저장하고 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 진단 0 · three REVISION "147" · WebGL2
  · trail: 3매니저 attach 1 · compiled ≥1 · DataTexture 32×1 Float · drawCalls 0 · 토글 diff · 패임 어둡기(안쪽 vs 바깥) · fade 모션
  · shield: 2매니저(구·캡슐) · 대상별 flash(red 1.0 · white ≈0.444) · 림/쉴드 ON/OFF diff · 리플 diff · 펄스 모션 · blue/warm 서명
  · torch: 3횃불 · InstancedMesh 64(활성 48) · 1드로우콜 · 토글/모션 diff · LOD far(불씨 소멸) · 컬링 diff
  · stages: 4프레임 비백지 · 프레임 diff 모션 · warm/bright 서명
  · disposeAll: 7보고서 각 1회 해제·멱등·오류 0 · trail/shield 머티리얼 원복 · 쉴드/플룸 메시 분리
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
    ap.add_argument('--shot', default='/workspace/downloads/darkchoco-v49-part9.png')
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
        page.goto(f'{base}/qa/v49_part9_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__V49 && (window.__V49.ready || window.__V49.error)', timeout=args.timeout * 1000, polling=120)
        err = page.evaluate('window.__V49.error')
        if err:
            print('BOOT ERROR:', err[:6000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__V49.info')
        print('INFO', json.dumps({k: v for k, v in info.items() if k != 'cells'}, ensure_ascii=False))
        print('TRAIL_INFO', json.dumps({
            'texture': info['cells']['trail']['texture'],
            'cpuSample': {k: {'press': round(v['press'], 3), 'rim': round(v['rim'], 3), 'depth': round(v['depth'], 4)} for k, v in info['cells']['trail']['cpuSample'].items()},
            'zones': {k: {'matKeyV49': v['matKeyV49'], 'state': v.get('state'), 'statsEngine': v.get('statsEngine'), 'stats': v['stats']} for k, v in info['cells']['trail']['zones'].items()},
        }, ensure_ascii=False))
        print('SHIELD_INFO', json.dumps({
            'mage': {'state': info['cells']['shield']['mage']['state'], 'stats': info['cells']['shield']['mage']['stats']},
            'boss': {'state': info['cells']['shield']['boss']['state'], 'stats': info['cells']['shield']['boss']['stats']},
            'flashers': info['cells']['shield']['flashers'], 'matKeys': info['cells']['shield']['matKeys'],
            'rois': {k: v['stats'] for k, v in info['cells']['shield']['rois'].items()},
        }, ensure_ascii=False))
        print('TORCH_INFO', json.dumps({
            'state': {k: info['cells']['torch']['state'][k] for k in ('time', 'enabled', 'torches', 'capacity', 'particlesPerTorch', 'flamesPerTorch', 'smokePerTorch', 'embersPerTorch', 'flameHeight', 'smokeHeight', 'flicker', 'opacity', 'wind', 'lod')},
            'stats': info['cells']['torch']['stats'], 'attrs': info['cells']['torch']['attrs'], 'material': info['cells']['torch']['material'], 'geoVerts': info['cells']['torch']['geoVerts'],
            'rois': {k: v['stats'] for k, v in info['cells']['torch']['rois'].items()},
        }, ensure_ascii=False))
        print('STAGES_INFO', json.dumps({'frames': info['cells']['stages']['frames'], 'state': {k: info['cells']['stages']['state'][k] for k in ('time', 'torches', 'capacity')}, 'stats': info['cells']['stages']['stats']}, ensure_ascii=False))

        trail_p = page.evaluate('window.__V49.probeTrail()')
        print('PROBE_TRAIL', json.dumps(trail_p, ensure_ascii=False))
        shield_p = page.evaluate('window.__V49.probeShield()')
        print('PROBE_SHIELD', json.dumps({k: shield_p[k] for k in ('baseDiff', 'rippleDiff', 'motion', 'flashes')}, ensure_ascii=False))
        print('PROBE_SHIELD_STATS', json.dumps({k: {'on': shield_p['onStats'][k], 'base': shield_p['baseStats'][k]} for k in shield_p['onStats']}, ensure_ascii=False))
        torch_p = page.evaluate('window.__V49.probeTorch()')
        print('PROBE_TORCH', json.dumps({k: torch_p[k] for k in ('toggle', 'togglePer', 'motion', 'lodFar', 'cullDiff', 'onStats', 'offStats', 'cullStats', 'emberOnStats', 'smokeOnStats')}, ensure_ascii=False))
        stages_p = page.evaluate('window.__V49.probeStages()')
        print('PROBE_STAGES', json.dumps(stages_p, ensure_ascii=False))

        if args.shot:
            os.makedirs(os.path.dirname(os.path.abspath(args.shot)), exist_ok=True)
            page.evaluate('window.__V49.freeze = true')
            page.evaluate('window.__V49.renderAll(3.4)')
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
    for key in ('trail', 'shield', 'torch', 'stages'):
        c = cells.get(key) or {}
        full = c.get('full') or {}
        want(key + ': cell not blank (mean>=8 std>=10)', (full.get('mean') or 0) >= 8 and (full.get('std') or 0) >= 10, full)
        want(key + ': not blown out (mean<=150)', (full.get('mean') or 0) <= 150, full)

    # ── ① trail ──
    tr = cells.get('trail') or {}
    tz = tr.get('zones') or {}
    tx = tr.get('texture') or {}
    want('trail info: DataTexture 32×1 RGBA Float32 (1023/1015) · data length 128', tx.get('width') == 32 and tx.get('height') == 1 and tx.get('format') == 1023 and tx.get('type') == 1015 and tx.get('floatType') == 1015 and tx.get('dataFloat') is True and tx.get('length') == 128, tx)
    for zid in ('snow', 'mud', 'sand'):
        z = tz.get(zid) or {}
        st = z.get('state') or {}
        eng = z.get('statsEngine') or {}
        want('trail %s: attached 1 · compiled >=1 · points 16 · enabled · surface' % zid, st.get('attached') == 1 and (st.get('compiled') or 0) >= 1 and st.get('points') == 16 and st.get('enabled') is True and st.get('surface') == zid, st)
        want('trail %s: stats drawCalls 0 · texture 1(float32) · no half float' % zid, eng.get('drawCallsAdded') == 0 and eng.get('textures') == 1 and eng.get('textureType') == 'float32' and eng.get('halfFloatUsed') is False, eng)
        want('trail %s: patched material cache key carries v49 marker' % zid, z.get('matKeyV49') is True, z.get('matKeyV49'))
        want('trail %s: zone not blank (mean>=8 std>=10)' % zid, num(z.get('stats'), 'mean') >= 8 and num(z.get('stats'), 'std') >= 10, z.get('stats'))
    want('trail plain control: NOT patched · zone non-blank', (tz.get('plain') or {}).get('matKeyV49') is False and num((tz.get('plain') or {}).get('stats'), 'mean') >= 8 and num((tz.get('plain') or {}).get('stats'), 'std') >= 10, tz.get('plain'))
    cs = tr.get('cpuSample') or {}
    want('trail cpuSample: snow/mud/sand press >= 0.89 · rim > 0 · depth > 0.03', all(num(cs.get(k), 'press') >= 0.89 and num(cs.get(k), 'rim') > 0 and num(cs.get(k), 'depth') > 0.03 for k in ('snow', 'mud', 'sand')), cs)
    want('trail cpuSample: mud press > snow > sand depth order (mud deepest)', num(cs.get('mud'), 'depth') > num(cs.get('snow'), 'depth') > num(cs.get('sand'), 'depth'), {k: cs.get(k, {}).get('depth') for k in cs})
    togg = trail_p.get('toggle') or {}
    for zid in ('snow', 'mud', 'sand'):
        d = togg.get(zid) or {}
        want('trail probe: %s ON/OFF toggle visible (meanAbs>=1.5 · changed>=0.02)' % zid, num(d, 'meanAbs') >= 1.5 and num(d, 'changedFrac') >= 0.02, d)
    want('trail probe: plain vs snow differ (meanAbs>=1.0)', num(trail_p.get('plainVsSnow'), 'meanAbs') >= 1.0, trail_p.get('plainVsSnow'))
    io = trail_p.get('io') or {}
    for zid in ('snow', 'mud', 'sand'):
        w = io.get(zid) or {}
        want('trail probe %s: footprint inside darkens vs bare outside (insideDelta>=0.8 · inside > outside+0.5)' % zid, num(w, 'insideDelta') >= 0.8 and num(w, 'insideDelta') > num(w, 'outsideDelta') + 0.5, w)
    want('trail probe: fade motion over 1s visible (meanAbs>=0.15) · strength reduced', num(trail_p.get('fadeMotion'), 'meanAbs') >= 0.15 and 0 < num(trail_p, 'fadedStrength', 1) < 0.95, (trail_p.get('fadeMotion'), trail_p.get('fadedStrength')))
    tstates = trail_p.get('states') or {}
    want('trail probe: enabled restored after toggles · points restored 16', all((tstates.get(k) or {}).get('enabled') is True and (tstates.get(k) or {}).get('points') == 16 for k in ('snow', 'mud', 'sand')), {k: ((tstates.get(k) or {}).get('enabled'), (tstates.get(k) or {}).get('points')) for k in tstates})

    # ── ② shield ──
    sh = cells.get('shield') or {}
    mage = sh.get('mage') or {}
    boss = sh.get('boss') or {}
    mst = mage.get('state') or {}
    bst = boss.get('state') or {}
    mstats = mage.get('stats') or {}
    bstats = boss.get('stats') or {}
    want('shield mage info: attachedMaterials 3 · compiled >=3 · shield sphere · drawCalls 1 · textures 0 · geo 1 · mat 1', mst.get('attachedMaterials') == 3 and (mst.get('compiled') or 0) >= 3 and (mst.get('shield') or {}).get('shape') == 'sphere' and mst.get('activeFlashes') == 2 and mstats.get('drawCallsAdded') == 1 and mstats.get('patchDrawCallsAdded') == 0 and mstats.get('textures') == 0 and mstats.get('geometries') == 1 and mstats.get('materials') == 1, (mst, mstats))
    want('shield boss info: attachedMaterials 1 · compiled >=1 · shield capsule · drawCalls 1', bst.get('attachedMaterials') == 1 and (bst.get('compiled') or 1) >= 1 and (bst.get('shield') or {}).get('shape') == 'capsule' and bstats.get('drawCallsAdded') == 1 and bstats.get('textures') == 0, (bst, bstats))
    want('shield mage shield state: opacity 0.95 · ripple age 0.36 · rippleAmp ~0.562 · hitFlash 0', abs(num((mst.get('shield') or {}), 'opacity') - 0.95) < 1e-6 and abs(num((mst.get('shield') or {}), 'rippleAge') - 0.36) < 1e-3 and abs(num((mst.get('shield') or {}), 'rippleAmp') - pow(1 - 0.36 / 1.1, 1.5)) < 1e-3 and num((mst.get('shield') or {}), 'hitFlash') == 0, mst.get('shield'))
    want('shield boss shield state: ripple age 0.42 · rippleLife 1.2 amp ~0.622', abs(num((bst.get('shield') or {}), 'rippleAge') - 0.42) < 1e-3 and abs(num((bst.get('shield') or {}), 'rippleAmp') - pow(1 - 0.42 / 1.2, 1.5)) < 1e-3, bst.get('shield'))
    fl = sh.get('flashers') or {}
    want('shield flashers: red 1.0 · white ≈0.4444 · mage 0 · boss 0 (per-target isolation)', abs(num(fl, 'red') - 1) < 1e-6 and abs(num(fl, 'white') - 0.444444) < 1e-3 and num(fl, 'mage') == 0 and num(fl, 'boss') == 0, fl)
    mk = sh.get('matKeys') or {}
    want('shield material markers: plain NOT patched · red/mage/boss patched', mk.get('plain') is False and mk.get('red') is True and mk.get('mage') is True and mk.get('boss') is True, mk)
    srois = sh.get('rois') or {}
    for k in ('red', 'white', 'mage', 'boss'):
        r = srois.get(k) or {}
        want('shield ROI %s not blank (mean>=10 std>=10)' % k, num(r, 'stats') if False else num(r.get('stats'), 'mean') >= 10 and num(r.get('stats'), 'std') >= 10, r.get('stats'))
    bd = shield_p.get('baseDiff') or {}
    want('shield probe: base(OFF) vs ON diff red>=1.5 · white>=1.5 · mage>=6 · boss>=3.5 · plain 0', num(bd.get('red'), 'meanAbs') >= 1.5 and num(bd.get('white'), 'meanAbs') >= 1.5 and num(bd.get('mage'), 'meanAbs') >= 6 and num(bd.get('boss'), 'meanAbs') >= 3.5 and num(bd.get('plain'), 'meanAbs') < 0.3,
         {k: (v.get('meanAbs'), v.get('changedFrac')) for k, v in bd.items()})
    rd = shield_p.get('rippleDiff') or {}
    want('shield probe: hit-shield ripple visible (mage>=1.2 · boss>=1.2)', num(rd.get('mage'), 'meanAbs') >= 1.2 and num(rd.get('boss'), 'meanAbs') >= 1.2, rd)
    mo = shield_p.get('motion') or {}
    want('shield probe: hex shield pulse animates (time+0.6 · mage>=0.25 · boss>=0.25)', num(mo.get('mage'), 'meanAbs') >= 0.25 and num(mo.get('boss'), 'meanAbs') >= 0.25, mo)
    ons = shield_p.get('onStats') or {}
    bas = shield_p.get('baseStats') or {}
    want('shield probe: mage shield adds blue (blue frac up)', num(ons.get('mage'), 'blue') >= num(bas.get('mage'), 'blue') + 0.02, (num(bas.get('mage'), 'blue'), num(ons.get('mage'), 'blue')))
    want('shield probe: boss shield adds warm/violet (warm+violet up)', (num(ons.get('boss'), 'warm') + num(ons.get('boss'), 'violet')) >= (num(bas.get('boss'), 'warm') + num(bas.get('boss'), 'violet')) + 0.02, (num(bas.get('boss'), 'warm') + num(bas.get('boss'), 'violet'), num(ons.get('boss'), 'warm') + num(ons.get('boss'), 'violet')))
    want('shield probe: red rim flash brightens red ROI (mean up)', num(ons.get('red'), 'mean') >= num(bas.get('red'), 'mean') + 0.4, (num(bas.get('red'), 'mean'), num(ons.get('red'), 'mean')))
    want('shield probe: white crit rim brightens white ROI (mean up)', num(ons.get('white'), 'mean') >= num(bas.get('white'), 'mean') + 0.4, (num(bas.get('white'), 'mean'), num(ons.get('white'), 'mean')))
    want('shield probe: plain control unchanged in ON (mean delta small)', abs(num(ons.get('plain'), 'mean') - num(bas.get('plain'), 'mean')) < 0.5, (num(bas.get('plain'), 'mean'), num(ons.get('plain'), 'mean')))

    # ── ③ torch ──
    tc = cells.get('torch') or {}
    tstate = tc.get('state') or {}
    tstats = tc.get('stats') or {}
    tattrs = tc.get('attrs') or {}
    tmat = tc.get('material') or {}
    want('torch info: 3 torches · capacity 64 · active 48 · particles 16', tstate.get('torches') == 3 and tstate.get('capacity') == 64 and tstats.get('activeInstances') == 48 and tstats.get('particlesPerTorch') == 16 and tstats.get('flameInstances') == 20 and tstats.get('smokeInstances') == 16 and tstats.get('emberInstances') == 28, (tstate.get('torches'), tstats))
    want('torch info: 1 draw call · 0 textures · geo 1 · mat 1 · frozen', tstats.get('drawCallsAdded') == 1 and tstats.get('textures') == 0 and tstats.get('geometries') == 1 and tstats.get('materials') == 1, tstats)
    want('torch info: instanced attrs aKind 64 · aIntensity 64 · aSeed 64×4 · geo 240 verts', tattrs.get('aKind') == 64 and tattrs.get('aIntensity') == 64 and tattrs.get('aSeed') == 64 and tattrs.get('aSeedSize') == 4 and tc.get('geoVerts') == 240, (tattrs, tc.get('geoVerts')))
    want('torch info: material premultiplied CustomBlending(5) · transparent · depthWrite false · DoubleSide(2)', tmat.get('blending') == 5 and tmat.get('custom') == 5 and tmat.get('transparent') is True and tmat.get('depthWrite') is False and tmat.get('side') == 2, tmat)
    tro = tc.get('rois') or {}
    for i in range(3):
        r = tro.get('t%d' % i) or {}
        want('torch ROI t%d not blank (mean>=8 std>=10)' % i, num(r.get('stats'), 'mean') >= 8 and num(r.get('stats'), 'std') >= 10, r.get('stats'))
    want('torch ROI center flame warm > 0.02 · bright > 0.003', num((tro.get('t1') or {}).get('stats'), 'warm') >= 0.02 and num((tro.get('t1') or {}).get('stats'), 'bright') >= 0.003, (tro.get('t1') or {}).get('stats'))
    tp = torch_p
    want('torch probe: ON/OFF toggle visible (meanAbs>=1.5 · changed>=0.02)', num(tp.get('toggle'), 'meanAbs') >= 1.5 and num(tp.get('toggle'), 'changedFrac') >= 0.02, tp.get('toggle'))
    tper = tp.get('togglePer') or {}
    want('torch probe: all 3 torch ROIs toggle ≥ 1.2', all(num(tper.get('t%d' % i), 'meanAbs') >= 1.2 for i in range(3)), {k: v.get('meanAbs') for k, v in tper.items()})
    want('torch probe: GPU time motion visible (t+0.23 · meanAbs>=0.4)', num(tp.get('motion'), 'meanAbs') >= 0.4, tp.get('motion'))
    lf = tp.get('lodFar') or {}
    want('torch probe: LOD far (lod=0) — embers fade out & smoke dims (diff visible)', lf.get('lod') == 0 and num(lf.get('ember'), 'meanAbs') >= 0.3 and num(lf.get('smoke'), 'meanAbs') >= 0.25, lf)
    want('torch probe: cull (dist>cullDist) hides everything (diff >= 2 · culled stats == OFF)', num(tp.get('cullDiff'), 'meanAbs') >= 2.0 and abs(num(tp.get('cullStats'), 'mean') - num(tp.get('offStats'), 'mean')) < 0.5, (tp.get('cullDiff'), num(tp.get('onStats'), 'mean'), num(tp.get('cullStats'), 'mean'), num(tp.get('offStats'), 'mean')))
    want('torch probe: restored state time 3.4 · enabled · lod 9/28/46', abs(num(tp.get('state'), 'time') - 3.4) < 1e-6 and (tp.get('state') or {}).get('enabled') is True and (tp.get('state') or {}).get('lod') == [9, 28, 46, 0.42], tp.get('state'))

    # ── ③ stages ──
    stg = cells.get('stages') or {}
    frames = stg.get('frames') or []
    want('stages info: 4 frames t=0.0/0.45/0.9/1.35', [f.get('t') for f in frames] == [0.0, 0.45, 0.9, 1.35], [f.get('t') for f in frames])
    for i, f in enumerate(frames):
        s = f.get('stats') or {}
        want('stages frame %d not blank (mean>=8 std>=10) · warm>0.01' % i, num(s, 'mean') >= 8 and num(s, 'std') >= 10 and num(s, 'warm') >= 0.01, s)
    sd = stages_p.get('diffs') or []
    want('stages probe: 3 consecutive frame diffs visible (meanAbs>=0.8)', len(sd) == 3 and all(num(d, 'meanAbs') >= 0.8 for d in sd), sd)
    want('stages probe: span frame0 vs frame2 differs (meanAbs>=1.0)', num(stages_p.get('spanDiff'), 'meanAbs') >= 1.0, stages_p.get('spanDiff'))
    want('stages probe: stage plume state time 1.35 · torches 1 · drawCalls 1', abs(num(stages_p.get('state'), 'time') - 1.35) < 1e-6 and (stages_p.get('state') or {}).get('torches') == 1 and num((stg.get('stats') or {}), 'drawCallsAdded') == 1, stages_p.get('state'))

    # ── disposeAll ──
    rep = disp.get('reports') or []
    want('dispose: 7 reports (3 trail · 2 shield · 2 plume)', len(rep) == 7, len(rep))
    for r in rep:
        rp = r.get('report') or {}
        kind = r.get('kind') or ''
        if kind.startswith('trail_'):
            want('dispose %s: disposed · materials 1 · textures 1 · drawCalls 0 · errors 0' % kind, rp.get('disposed') is True and rp.get('materials') == 1 and rp.get('textures') == 1 and rp.get('drawCallsAdded') == 0 and rp.get('halfFloatUsed') is False and rp.get('errors') == 0, r)
        elif kind.startswith('shield_'):
            want('dispose %s: disposed · unpatched %s · shieldMaterials 1 · geometries 1 · removedFromParent 1 · errors 0' % (kind, 3 if kind == 'shield_mage' else 1),
                 rp.get('disposed') is True and rp.get('unpatchedMaterials') == (3 if kind == 'shield_mage' else 1) and rp.get('shieldMaterials') == 1 and rp.get('geometries') == 1 and rp.get('textures') == 0 and rp.get('removedFromParent') == 1 and rp.get('errors') == 0, r)
        else:
            want('dispose %s: disposed · geometries 1 · materials 1 · textures 0 · removedFromParent 1 · errors 0' % kind, rp.get('disposed') is True and rp.get('geometries') == 1 and rp.get('materials') == 1 and rp.get('textures') == 0 and rp.get('removedFromParent') == 1 and rp.get('errors') == 0, r)
    want('dispose: idempotent & all disposed', disp.get('secondIdentical') is True and disp.get('allDisposed') is True, disp)
    want('dispose: trail materials restored · plain never patched · shield materials restored · shield/torch meshes removed',
         disp.get('trailMaterialsRestored') is True and disp.get('plainMaterialNeverPatched') is True and disp.get('shieldMaterialsRestored') is True
         and disp.get('shieldMeshesRemoved') is True and disp.get('torchMeshesRemoved') is True, disp)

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
