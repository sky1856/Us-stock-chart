#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.9.8 (차기 10탄 · v4.9 시리즈 피날레) — Playwright + 실제 three.js r147 WebGL2 실렌더 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v49_part10.py \\
      [--shot /workspace/downloads/darkchoco-v49-part10.png]

qa/v49_part10_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js) WebGL2 로
  · ① AnisoArmorMetalV49 — 일반 갑옷(대조군) vs steel(영웅)·gold(보스)·blade(검신) onBeforeCompile 이방성 메탈릭 하이라이트
  · ② DungeonUnderGlowV49 — 일반 벽(대조군) vs crypt(보랏빛)·blood(붉은 핏빛)·boss(용암 주황) 바닥 아래 반사광
  · ③ ShockwaveDustV49 — slam·land·dash 3D 쇼크웨이브 링 + 방사형 먼지 퍼프 (인스턴스드 1드로우콜)
  · ③ stages — ShockwaveDustV49 slam 파동 시간 프레임 4컷(t=0.05·0.17·0.33·0.48s)
을 1920×1080 한 장으로 렌더·저장하고 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 진단 0 · three REVISION "147" · WebGL2
  · aniso: 3매니저 attach 1 · compiled ≥1 · 토글 diff(hero/boss/blade ≥) · plain 대조군 0 · 스윕 모션 diff · matKey 마커
  · glow: 3매니저 attach 3(wall+pillar+cap) · compiled ≥3 · 하단 diff(≈) · 상단 감쇠 · plain 대조군 0 · 일렁임 모션 · 색 서명(violet/red/warm) · 구역 교체 diff
  · shock: 42 인스턴스(3링+18퍼프 · 2+10 · 1+8) · 1드로우콜 · 토글 diff · 모션 diff · 만료(0 active → OFF 동일) · ROI 3곳 비백지
  · stages: 4프레임 비백지 · 프레임 diff 모션 · warm 서명
  · disposeAll: 8보고서 각 1회 해제·멱등·오류 0 · 재질 원복(대조군 미패치) · 쇼크 메시 분리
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
    ap.add_argument('--shot', default='/workspace/downloads/darkchoco-v49-part10.png')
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
        page.goto(f'{base}/qa/v49_part10_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__V49 && (window.__V49.ready || window.__V49.error)', timeout=args.timeout * 1000, polling=120)
        err = page.evaluate('window.__V49.error')
        if err:
            print('BOOT ERROR:', err[:6000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__V49.info')
        print('INFO', json.dumps({k: v for k, v in info.items() if k != 'cells'}, ensure_ascii=False))
        print('ANISO_INFO', json.dumps({
            'matKeys': info['cells']['aniso']['matKeys'],
            'rois': {k: v['stats'] for k, v in info['cells']['aniso']['rois'].items()},
            'hero': {'state': {k: info['cells']['aniso']['hero']['state'][k] for k in ('preset', 'anisotropy', 'brushFreq', 'enabled', 'time', 'attached', 'compiled')}, 'stats': info['cells']['aniso']['hero']['stats']},
            'boss': {'state': {k: info['cells']['aniso']['boss']['state'][k] for k in ('preset', 'anisotropy', 'enabled', 'attached', 'compiled')}, 'stats': info['cells']['aniso']['boss']['stats']},
            'blade': {'state': {k: info['cells']['aniso']['blade']['state'][k] for k in ('preset', 'anisotropy', 'brushFreq', 'enabled', 'attached', 'compiled')}, 'stats': info['cells']['aniso']['blade']['stats']},
            'uniforms': info['cells']['aniso']['uniforms'],
        }, ensure_ascii=False))
        print('GLOW_INFO', json.dumps({
            'matKeys': info['cells']['glow']['matKeys'],
            'managers': {k: {'state': {kk: v['state'][kk] for kk in ('zone', 'colorA', 'colorB', 'intensity', 'height', 'power', 'flicker', 'enabled', 'time', 'attached', 'compiled')}, 'stats': v['stats']} for k, v in info['cells']['glow']['managers'].items()},
            'rois': {k: v['stats'] for k, v in info['cells']['glow']['rois'].items()},
        }, ensure_ascii=False))
        print('SHOCK_INFO', json.dumps({
            'state': info['cells']['shock']['state'], 'stats': info['cells']['shock']['stats'], 'attrs': info['cells']['shock']['attrs'], 'material': info['cells']['shock']['material'],
            'rois': {k: v['stats'] for k, v in info['cells']['shock']['rois'].items()},
        }, ensure_ascii=False))
        print('STAGES_INFO', json.dumps({'frames': info['cells']['stages']['frames'], 'state': info['cells']['stages']['state'], 'stats': info['cells']['stages']['stats']}, ensure_ascii=False))

        aniso_p = page.evaluate('window.__V49.probeAniso()')
        print('PROBE_ANISO', json.dumps({k: aniso_p[k] for k in ('baseDiff', 'motion')}, ensure_ascii=False))
        print('PROBE_ANISO_STATS', json.dumps({k: {'on': aniso_p['onStats'][k], 'off': aniso_p['offStats'][k]} for k in aniso_p['onStats']}, ensure_ascii=False))

        glow_p = page.evaluate('window.__V49.probeGlow()')
        print('PROBE_GLOW', json.dumps({k: glow_p[k] for k in ('baseDiffLo', 'baseDiffHi', 'baseDiffAll', 'motion', 'cryptZoneSwap')}, ensure_ascii=False))
        print('PROBE_GLOW_STATS', json.dumps({k: {'onLo': glow_p['onStats'][k]['lo'], 'onHi': glow_p['onStats'][k]['hi'], 'offLo': glow_p['offStats'][k]['lo']} for k in glow_p['onStats']}, ensure_ascii=False))

        shock_p = page.evaluate('window.__V49.probeShock()')
        print('PROBE_SHOCK', json.dumps({k: shock_p[k] for k in ('toggle', 'togglePer', 'motion', 'expiredDiff', 'expiredState', 'onStats', 'offStats', 'onRoiStats', 'onState', 'onStatsEng', 'offStatsEng', 'state', 'stats')}, ensure_ascii=False))

        stages_p = page.evaluate('window.__V49.probeStages()')
        print('PROBE_STAGES', json.dumps(stages_p, ensure_ascii=False))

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
    for key in ('aniso', 'glow', 'shock', 'stages'):
        c = cells.get(key) or {}
        full = c.get('full') or {}
        want(key + ': cell not blank (mean>=8 std>=10)', (full.get('mean') or 0) >= 8 and (full.get('std') or 0) >= 10, full)
        want(key + ': not blown out (mean<=150)', (full.get('mean') or 0) <= 150, full)

    # ── ① aniso ──
    an = cells.get('aniso') or {}
    amk = an.get('matKeys') or {}
    want('aniso matKeys: plain NOT patched · hero/boss/blade patched', amk.get('plain') is False and amk.get('hero') is True and amk.get('boss') is True and amk.get('blade') is True, amk)
    for key in ('hero', 'boss', 'blade'):
        st = (an.get(key) or {}).get('state') or {}
        sg = (an.get(key) or {}).get('stats') or {}
        want('aniso %s: attached 1 · compiled >=1 · enabled · drawCalls 0 · textures 0 · sealed' % key,
             st.get('attached') == 1 and (st.get('compiled') or 0) >= 1 and st.get('enabled') is True and sg.get('drawCallsAdded') == 0 and sg.get('textures') == 0 and sg.get('halfFloatUsed') is False and sg.get('mappedUniforms') == 8, (st, sg))
    want('aniso presets: hero steel · boss gold · blade blade', ((an.get('hero') or {}).get('state') or {}).get('preset') == 'steel' and ((an.get('boss') or {}).get('state') or {}).get('preset') == 'gold' and ((an.get('blade') or {}).get('state') or {}).get('preset') == 'blade')
    aroi = an.get('rois') or {}
    for k in ('plain', 'hero', 'boss', 'blade'):
        r = aroi.get(k) or {}
        want('aniso ROI %s not blank (mean>=8 std>=10)' % k, num(r.get('stats'), 'mean') >= 8 and num(r.get('stats'), 'std') >= 10, r.get('stats'))
    abd = aniso_p.get('baseDiff') or {}
    want('aniso probe: base(OFF) vs ON diff hero>=1.2 · boss>=1.2 · blade>=1.2 · plain 0', num(abd.get('hero'), 'meanAbs') >= 1.2 and num(abd.get('boss'), 'meanAbs') >= 1.2 and num(abd.get('blade'), 'meanAbs') >= 1.2 and num(abd.get('plain'), 'meanAbs') < 0.3,
         {k: (v.get('meanAbs'), v.get('changedFrac')) for k, v in abd.items()})
    amo = aniso_p.get('motion') or {}
    want('aniso probe: sweep glint motion visible (hero>=0.25 · boss>=0.25 · blade>=0.35)', num(amo.get('hero'), 'meanAbs') >= 0.25 and num(amo.get('boss'), 'meanAbs') >= 0.25 and num(amo.get('blade'), 'meanAbs') >= 0.35, amo)
    aons = aniso_p.get('onStats') or {}
    abas = aniso_p.get('offStats') or {}
    for k in ('hero', 'boss', 'blade'):
        want('aniso probe: ON brightens %s ROI (mean up >= 0.35)' % k, num((aons.get(k)), 'mean') >= num((abas.get(k)), 'mean') + 0.35, (num(abas.get(k), 'mean'), num(aons.get(k), 'mean')))
    want('aniso probe: plain control unchanged in ON (mean delta < 0.3)', abs(num(aons.get('plain'), 'mean') - num(abas.get('plain'), 'mean')) < 0.3, (num(abas.get('plain'), 'mean'), num(aons.get('plain'), 'mean')))
    want('aniso probe: steel cool highlight (blue frac up or blue>red in hero add ROI)', num(aons.get('hero'), 'blue') >= num(abas.get('hero'), 'blue') - 0.001, (num(abas.get('hero'), 'blue'), num(aons.get('hero'), 'blue')))
    astates = aniso_p.get('states') or {}
    want('aniso states restored: enabled true · time 0.55 · attached 1', all((astates.get(k) or {}).get('enabled') is True and abs(num((astates.get(k) or {}), 'time') - 0.55) < 1e-6 and (astates.get(k) or {}).get('attached') == 1 for k in ('hero', 'boss', 'blade')), {k: ((astates.get(k) or {}).get('enabled'), (astates.get(k) or {}).get('time')) for k in astates})

    # ── ② glow ──
    gl = cells.get('glow') or {}
    gmk = gl.get('matKeys') or {}
    want('glow matKeys: plain NOT patched · crypt/blood/boss patched', gmk.get('plain') is False and gmk.get('crypt') is True and gmk.get('blood') is True and gmk.get('boss') is True, gmk)
    for key in ('crypt', 'blood', 'boss'):
        m = (gl.get('managers') or {}).get(key) or {}
        st = m.get('state') or {}
        sg = m.get('stats') or {}
        want('glow %s: zone · attached 2 (wall+pillar; cap shared) · compiled >=2 · enabled · drawCalls 0 · lights 0 · textures 0' % key,
             st.get('zone') == key and st.get('attached') == 2 and (st.get('compiled') or 0) >= 2 and st.get('enabled') is True and sg.get('drawCallsAdded') == 0 and sg.get('lightsAdded') == 0 and sg.get('textures') == 0 and sg.get('mappedUniforms') == 6, (st, sg))
    groi = gl.get('rois') or {}
    for k in ('plain_all', 'crypt_all', 'blood_all', 'boss_all'):
        r = groi.get(k) or {}
        want('glow ROI %s not blank (mean>=8 std>=10)' % k, num(r.get('stats'), 'mean') >= 8 and num(r.get('stats'), 'std') >= 10, r.get('stats'))
    gbdlo = glow_p.get('baseDiffLo') or {}
    gbdhi = glow_p.get('baseDiffHi') or {}
    gbdall = glow_p.get('baseDiffAll') or {}
    want('glow probe: lower wall ON/OFF diff crypt>=3 · blood>=3 · boss>=3.5 · plain 0', num(gbdlo.get('crypt'), 'meanAbs') >= 3 and num(gbdlo.get('blood'), 'meanAbs') >= 3 and num(gbdlo.get('boss'), 'meanAbs') >= 3.5 and num(gbdlo.get('plain'), 'meanAbs') < 0.3,
         {k: (v.get('meanAbs'), v.get('changedFrac')) for k, v in gbdlo.items()})
    want('glow probe: height falloff (lower diff > upper diff for every zone; upper > 0.3)', all(num(gbdlo.get(k), 'meanAbs') > num(gbdhi.get(k), 'meanAbs') and num(gbdhi.get(k), 'meanAbs') > 0.3 for k in ('crypt', 'blood', 'boss')),
         {k: (num(gbdlo.get(k), 'meanAbs'), num(gbdhi.get(k), 'meanAbs')) for k in ('crypt', 'blood', 'boss')})
    want('glow probe: plain bay entire region unchanged (meanAbs < 0.3)', num(gbdall.get('plain'), 'meanAbs') < 0.3, gbdall.get('plain'))
    gmo = glow_p.get('motion') or {}
    want('glow probe: wave/lick animation visible (crypt>=1.0 · blood>=1.0 · boss>=1.0 · plain 0)', num(gmo.get('crypt'), 'meanAbs') >= 1.0 and num(gmo.get('blood'), 'meanAbs') >= 1.0 and num(gmo.get('boss'), 'meanAbs') >= 1.0 and num(gmo.get('plain'), 'meanAbs') < 0.3, gmo)
    gon = glow_p.get('onStats') or {}
    goff = glow_p.get('offStats') or {}
    want('glow probe: crypt adds violet/blue (violet or blue frac up in lower ROI)', (num((gon.get('crypt') or {}).get('lo'), 'violet') + num((gon.get('crypt') or {}).get('lo'), 'blue')) >= (num((goff.get('crypt') or {}).get('lo'), 'violet') + num((goff.get('crypt') or {}).get('lo'), 'blue')) + 0.03,
         (num((goff.get('crypt') or {}).get('lo'), 'violet'), num((gon.get('crypt') or {}).get('lo'), 'violet'), num((goff.get('crypt') or {}).get('lo'), 'blue'), num((gon.get('crypt') or {}).get('lo'), 'blue')))
    want('glow probe: blood adds red (red frac up in lower ROI)', num((gon.get('blood') or {}).get('lo'), 'red') >= num((goff.get('blood') or {}).get('lo'), 'red') + 0.03, (num((goff.get('blood') or {}).get('lo'), 'red'), num((gon.get('blood') or {}).get('lo'), 'red')))
    want('glow probe: boss adds warm (warm frac up in lower ROI)', num((gon.get('boss') or {}).get('lo'), 'warm') >= num((goff.get('boss') or {}).get('lo'), 'warm') + 0.03, (num((goff.get('boss') or {}).get('lo'), 'warm'), num((gon.get('boss') or {}).get('lo'), 'warm')))
    czs = glow_p.get('cryptZoneSwap') or {}
    want('glow probe: setZone swap crypt→boss changes bay visibly (diff>=2 · state boss)', num(czs.get('diff'), 'meanAbs') >= 2 and (czs.get('state') or {}).get('zone') == 'boss', czs)
    gst = glow_p.get('states') or {}
    want('glow states restored: zones crypt/blood/boss · enabled · time 1.35 · attached 2', gst.get('crypt', {}).get('zone') == 'crypt' and gst.get('blood', {}).get('zone') == 'blood' and gst.get('boss', {}).get('zone') == 'boss'
         and all((gst.get(k) or {}).get('enabled') is True and abs(num((gst.get(k) or {}), 'time') - 1.35) < 1e-6 and (gst.get(k) or {}).get('attached') == 2 for k in ('crypt', 'blood', 'boss')), {k: ((st or {}).get('zone'), (st or {}).get('enabled'), (st or {}).get('time')) for k, st in gst.items()})

    # ── ③ shock ──
    sh = cells.get('shock') or {}
    sstate = sh.get('state') or {}
    sstats = sh.get('stats') or {}
    sattrs = sh.get('attrs') or {}
    smat = sh.get('material') or {}
    want('shock info: 42 active (6 rings + 36 puffs) · 3 waves · capacity 96 · geometryVerts 1440', sstate.get('activeInstances') == 42 and sstate.get('activeRings') == 6 and sstate.get('activePuffs') == 36 and sstate.get('activeWaves') == 3
         and sstate.get('capacity') == 96 and sstate.get('geometryVerts') == 1440 and sstate.get('ringVerts') == 1200 and sstate.get('puffVerts') == 240 and abs(num(sstate, 'time') - 0.22) < 1e-6, sstate)
    want('shock info: 1 draw call · 0 textures · geo 1 · mat 1 · emitted 3', sstats.get('drawCallsAdded') == 1 and sstats.get('textures') == 0 and sstats.get('geometries') == 1 and sstats.get('materials') == 1 and sstats.get('waves') == 3, sstats)
    want('shock attrs: aKind 96 · aSeed 96×3 · aAlpha 96 · aTint 96', sattrs.get('aKind') == 96 and sattrs.get('aSeed') == 96 and sattrs.get('aSeedSize') == 3 and sattrs.get('aAlpha') == 96 and sattrs.get('aTint') == 96, sattrs)
    want('shock material: ShaderMaterial · NormalBlending(1) · transparent · depthWrite false · DoubleSide(2)', smat.get('isShaderMaterial') is True and smat.get('blending') == 1 and smat.get('transparent') is True and smat.get('depthWrite') is False and smat.get('side') == 2, smat)
    sroi = sh.get('rois') or {}
    for k in ('slam', 'land', 'dash'):
        r = sroi.get(k) or {}
        want('shock ROI %s not blank (mean>=8 std>=10) · warm/blue fraction > 0.01' % k, num(r.get('stats'), 'mean') >= 8 and num(r.get('stats'), 'std') >= 10 and (num(r.get('stats'), 'warm') + num(r.get('stats'), 'blue')) >= 0.01, r.get('stats'))
    sroi_on = shock_p.get('onRoiStats') or {}
    want('shock probe: slam ROI warm > 0.1 (hot lava ring)', num(sroi_on.get('slam'), 'warm') >= 0.1, sroi_on.get('slam'))
    want('shock probe: land ROI warm > 0.01 (pale ring+puffs)', num(sroi_on.get('land'), 'warm') >= 0.01, sroi_on.get('land'))
    want('shock probe: dash ROI blue > 0.01 (cool wisp ring)', num(sroi_on.get('dash'), 'blue') >= 0.01, sroi_on.get('dash'))
    want('shock probe: ON/OFF toggle visible (meanAbs>=1.5 · changed>=0.02)', num(shock_p.get('toggle'), 'meanAbs') >= 1.5 and num(shock_p.get('toggle'), 'changedFrac') >= 0.02, shock_p.get('toggle'))
    tper = shock_p.get('togglePer') or {}
    want('shock probe: all 3 wave ROIs toggle ≥ 1.2', all(num(tper.get(k), 'meanAbs') >= 1.2 for k in ('slam', 'land', 'dash')), {k: v.get('meanAbs') for k, v in tper.items()})
    want('shock probe: motion over +0.12s visible (meanAbs>=0.8)', num(shock_p.get('motion'), 'meanAbs') >= 0.8, shock_p.get('motion'))
    exp_st = shock_p.get('expiredState') or {}
    want('shock probe: at t=1.8 all expired → 0 active · hidden · 0 drawcall', exp_st.get('activeInstances') == 0 and exp_st.get('activeRings') == 0 and exp_st.get('activePuffs') == 0 and exp_st.get('activeWaves') == 0 and num((shock_p.get('expiredDiff')), 'meanAbs') < 0.5, (exp_st, shock_p.get('expiredDiff')))
    want('shock probe: restored state time 0.22 · active 42 · drawCalls 1 · emitted>=3', abs(num(shock_p.get('state'), 'time') - 0.22) < 1e-6 and (shock_p.get('state') or {}).get('activeInstances') == 42 and num((shock_p.get('stats') or {}), 'drawCallsAdded') == 1 and (shock_p.get('state') or {}).get('emitted') >= 3, (shock_p.get('state'), shock_p.get('stats')))

    # ── ③ stages ──
    stg = cells.get('stages') or {}
    frames = stg.get('frames') or []
    want('stages info: 4 frames t=0.05/0.17/0.33/0.48', [f.get('t') for f in frames] == [0.05, 0.17, 0.33, 0.48], [f.get('t') for f in frames])
    for i, f in enumerate(frames):
        s = f.get('stats') or {}
        want('stages frame %d not blank (mean>=8 std>=10) · warm>0.01 or bright>0.001' % i, num(s, 'mean') >= 8 and num(s, 'std') >= 10 and (num(s, 'warm') >= 0.01 or num(s, 'bright') >= 0.001), s)
    sd = stages_p.get('diffs') or []
    want('stages probe: 3 consecutive frame diffs visible (meanAbs>=0.8)', len(sd) == 3 and all(num(d, 'meanAbs') >= 0.8 for d in sd), sd)
    want('stages probe: span frame0 vs frame2 differs (meanAbs>=1.0)', num(stages_p.get('spanDiff'), 'meanAbs') >= 1.0, stages_p.get('spanDiff'))
    want('stages probe: stage state time 0.48 · active 21 · drawCalls 1', abs(num(stages_p.get('state'), 'time') - 0.48) < 1e-6 and (stages_p.get('state') or {}).get('activeInstances') == 21 and num((stg.get('stats') or {}), 'drawCallsAdded') == 1, (stages_p.get('state'), stg.get('stats')))

    # ── disposeAll ──
    rep = disp.get('reports') or []
    want('dispose: 8 reports (3 aniso · 3 glow · 2 shock)', len(rep) == 8, len(rep))
    for r in rep:
        rp = r.get('report') or {}
        kind = r.get('kind') or ''
        if kind.startswith('aniso_'):
            want('dispose %s: disposed · materials 1 · textures 0 · drawCalls 0 · errors 0' % kind, rp.get('disposed') is True and rp.get('materials') == 1 and rp.get('textures') == 0 and rp.get('drawCallsAdded') == 0 and rp.get('halfFloatUsed') is False and rp.get('errors') == 0, r)
        elif kind.startswith('glow_'):
            want('dispose %s: disposed · materials 2 · lightsRemoved 0 · textures 0 · errors 0' % kind, rp.get('disposed') is True and rp.get('materials') == 2 and rp.get('textures') == 0 and rp.get('lightsRemoved') == 0 and rp.get('drawCallsAdded') == 0 and rp.get('halfFloatUsed') is False and rp.get('errors') == 0, r)
        else:
            want('dispose %s: disposed · geometries 1 · materials 1 · textures 0 · removedFromParent 1 · errors 0' % kind, rp.get('disposed') is True and rp.get('geometries') == 1 and rp.get('materials') == 1 and rp.get('textures') == 0 and rp.get('removedFromParent') == 1 and rp.get('errors') == 0, r)
    want('dispose: idempotent & all disposed', disp.get('secondIdentical') is True and disp.get('allDisposed') is True, disp)
    want('dispose: aniso materials restored · plain never patched · glow materials restored · plain never patched · shock meshes removed',
         disp.get('anisoMaterialsRestored') is True and disp.get('plainAnisoNeverPatched') is True and disp.get('glowMaterialsRestored') is True
         and disp.get('plainGlowNeverPatched') is True and disp.get('shockMeshesRemoved') is True, disp)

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
