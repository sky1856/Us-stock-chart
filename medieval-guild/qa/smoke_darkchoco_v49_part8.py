#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.9.6 (차기 8탄) — Playwright + 실제 three.js r147 WebGL2 실렌더 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v49_part8.py \\
      [--shot /workspace/downloads/darkchoco-v49-part8.png]

qa/v49_part8_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js) WebGL2 로
  · ① CloudShadowScatterV49 — 일반 재질 vs onBeforeCompile 구름 그림자 + 원경 햇살 공기 산란 (1드로우콜 패치)
  · ② WeatherSurfaceModulatorV49 — clear vs rain(젖음·wet sheen) vs freeze(서리 프로스트) 3분할
  · ③ BossTelegraph3DV49 — 부채꼴 브레스 · 도넛 안전지대 · 직선 돌진 레인 3종 (각 1드로우콜)
  · ③ stages — 부채꼴 브레스 충전 게이지 25→100% 4단 + 도넛/레인 폭발 프레임
을 1920×1080 한 장으로 렌더·저장하고 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 진단 0 · three REVISION "147" · WebGL2
  · cloud: attach 1 · compiled ≥1 · stats 0/0/false · 좌우 diff · ON/OFF 토글 · uCloudTime 모션 · 원경 산란 warm 증가
  · weather: 3상태(modulator 3기 · 각 재질 3개 attach) · clear/rain/freeze ROI diff · 토글 · wet glint 모션
  · boss: 3종 ON/OFF diff · 모션 · warm/blue 서명 · stats active 3 · drawCallsAdded 3
  · stages: 충전 게이지 4단 단조 증가 · 폭발 프레임(flash>0.5) · 도넛/레인 warm 서명 · active 6
  · disposeAll: 11보고서 각 1회 해제·멱등·오류 0 · 구름/날씨 패치 원복 · 그룹 분리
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
    ap.add_argument('--shot', default='/workspace/downloads/darkchoco-v49-part8.png')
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
        page.goto(f'{base}/qa/v49_part8_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__V49 && (window.__V49.ready || window.__V49.error)', timeout=args.timeout * 1000, polling=120)
        err = page.evaluate('window.__V49.error')
        if err:
            print('BOOT ERROR:', err[:6000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__V49.info')
        print('INFO', json.dumps({k: v for k, v in info.items() if k != 'cells'}, ensure_ascii=False))
        print('CLOUD_INFO', json.dumps({'state': info['cells']['cloud']['state'], 'stats': info['cells']['cloud']['stats'], 'material': info['cells']['cloud']['material']}, ensure_ascii=False))
        print('WEATHER_INFO', json.dumps({'wsm': info['cells']['weather']['wsm'], 'rois': info['cells']['weather']['rois']}, ensure_ascii=False))
        print('BOSS_INFO', json.dumps({'stats': info['cells']['boss']['stats'], 'geo': info['cells']['boss']['geo'], 'rois': info['cells']['boss']['rois']}, ensure_ascii=False))
        print('STAGES_INFO', json.dumps({'fans': [{'charge': f['charge'], 'mean': f['stats']['mean'], 'warm': f['stats']['warm'], 'roi': f['roi'], 'progress': f['frame']['progress'], 'chargeU': f['frame']['charge']} for f in info['cells']['stages']['fans']], 'flash': {'donut': info['cells']['stages']['flash']['donut']['stats'], 'lane': info['cells']['stages']['flash']['lane']['stats']}, 'frames': {'donut': info['cells']['stages']['flash']['donut']['frame'], 'lane': info['cells']['stages']['flash']['lane']['frame']}}, ensure_ascii=False))

        cloud_p = page.evaluate('window.__V49.probeCloud()')
        print('PROBE_CLOUD', json.dumps(cloud_p, ensure_ascii=False))
        weather_p = page.evaluate('window.__V49.probeWeather()')
        print('PROBE_WEATHER', json.dumps(weather_p, ensure_ascii=False))
        boss_p = page.evaluate('window.__V49.probeBoss()')
        print('PROBE_BOSS', json.dumps(boss_p, ensure_ascii=False))
        stages_p = page.evaluate('window.__V49.probeStages()')
        print('PROBE_STAGES', json.dumps(stages_p, ensure_ascii=False))

        if args.shot:
            os.makedirs(os.path.dirname(os.path.abspath(args.shot)), exist_ok=True)
            page.evaluate('window.__V49.freeze = true')
            page.evaluate('window.__V49.renderAll(13.0, 0)')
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
    for key in ('cloud', 'weather', 'boss', 'stages'):
        c = cells.get(key) or {}
        full = c.get('full') or {}
        want(key + ': cell not blank (mean>=8 std>=10)', (full.get('mean') or 0) >= 8 and (full.get('std') or 0) >= 10, full)
        want(key + ': not blown out (mean<=150)', (full.get('mean') or 0) <= 150, full)

    # ── ① cloud ──
    cl = cells.get('cloud') or {}
    cst = cl.get('state') or {}
    cstats = cl.get('stats') or {}
    cmat = cl.get('material') or {}
    want('cloud info: attached 1 · compiled >=1 · enabled', cst.get('attached') == 1 and (cst.get('compiled') or 0) >= 1 and cst.get('enabled') is True, cst)
    want('cloud info: stats 0 drawcalls · 0 textures · no half float', cstats.get('drawCallsAdded') == 0 and cstats.get('textures') == 0 and cstats.get('halfFloatUsed') is False, cstats)
    want('cloud info: flat plain material NOT patched · cloud material cache key marker', cmat.get('plainKey') is False and cmat.get('cloudMatKey') is True, cmat)
    want('cloud: left (plain) non-blank · right (cloud) non-blank', num(cl.get('left'), 'mean') >= 8 and num(cl.get('left'), 'std') >= 10 and num(cl.get('right'), 'mean') >= 8 and num(cl.get('right'), 'std') >= 10, (cl.get('left'), cl.get('right')))
    want('cloud probe: left vs right differ (meanAbs>=4)', num(cloud_p.get('lrDiff'), 'meanAbs') >= 4, cloud_p.get('lrDiff'))
    want('cloud probe: ON/OFF toggle visible (meanAbs>=1.5)', num(cloud_p.get('toggle'), 'meanAbs') >= 1.5, cloud_p.get('toggle'))
    want('cloud probe: cloud drifts over time (motion meanAbs>=0.25)', num(cloud_p.get('motion'), 'meanAbs') >= 0.25, cloud_p.get('motion'))
    want('cloud probe: far sunlight air scatter warms right (r-b +8 vs plain · blue drops)', num(cloud_p.get('rightFarStats'), 'rb') >= num(cloud_p.get('leftFarStats'), 'rb') + 8 and num(cloud_p.get('rightFarStats'), 'blue') <= num(cloud_p.get('leftFarStats'), 'blue') - 0.2,
         (cloud_p.get('leftFarStats'), cloud_p.get('rightFarStats')))
    want('cloud probe: enabled restored · time 13.0', cloud_p.get('enabledAfter') is True and abs(num(cloud_p, 'timeAfter') - 13.0) < 1e-6, (cloud_p.get('enabledAfter'), cloud_p.get('timeAfter')))

    # ── ② weather ──
    we = cells.get('weather') or {}
    wsm = we.get('wsm') or {}
    wr = wsm.get('rain') or {}
    wf = wsm.get('freeze') or {}
    wc = wsm.get('clear') or {}
    wrst = wr.get('state') or {}
    wfst = wf.get('state') or {}
    wrstats = wr.get('stats') or {}
    wfstats = wf.get('stats') or {}
    want('weather info: rain wetness 0.85 · sheenEffective ~0.98 (0.85·1.25 clamped 1) · enabled', abs(num(wrst, 'wetness') - 0.85) < 1e-6 and 0.9 <= num(wrst, 'sheenEffective') <= 1.0 and wrst.get('enabled') is True, wrst)
    want('weather info: freeze frost 1 · wetness 0.15', abs(num(wfst, 'frost') - 1) < 1e-6 and abs(num(wfst, 'wetness') - 0.15) < 1e-6, wfst)
    want('weather info: 3 modulators each attached 3 materials · compiled >= 3', wrstats.get('attachedMaterials') == 3 and (wrstats.get('compiled') or 0) >= 3 and wfstats.get('attachedMaterials') == 3 and (wfstats.get('compiled') or 0) >= 3 and (wc.get('stats') or {}).get('attachedMaterials') == 3,
         (wrstats, wfstats, wc.get('stats')))
    want('weather info: stats 0 drawcalls · 0 textures · no half float', wrstats.get('drawCallsAdded') == 0 and wrstats.get('textures') == 0 and wrstats.get('halfFloatUsed') is False, wrstats)
    for sid in ('clear', 'rain', 'freeze'):
        sub = (we.get('sub') or {}).get(sid) or {}
        want('weather sub %s: not blank (mean>=6 std>=8)' % sid, (sub.get('mean') or 0) >= 6 and (sub.get('std') or 0) >= 8, sub)
    want('weather probe: rain vs clear visible (meanAbs>=1.2)', num(weather_p.get('rainVsClear'), 'meanAbs') >= 1.2, weather_p.get('rainVsClear'))
    want('weather probe: freeze vs clear visible (meanAbs>=1.2)', num(weather_p.get('freezeVsClear'), 'meanAbs') >= 1.2, weather_p.get('freezeVsClear'))
    want('weather probe: rain ON/OFF toggle visible (meanAbs>=0.8)', num(weather_p.get('rainToggle'), 'meanAbs') >= 0.8, weather_p.get('rainToggle'))
    want('weather probe: freeze ON/OFF toggle visible (meanAbs>=0.8)', num(weather_p.get('freezeToggle'), 'meanAbs') >= 0.8, weather_p.get('freezeToggle'))
    want('weather probe: wet sheen glint animates over time (motion meanAbs>=0.08)', num(weather_p.get('rainMotion'), 'meanAbs') >= 0.08, weather_p.get('rainMotion'))
    want('weather probe: rain blue sheen > clear · wet darkening (dark frac <) · freeze pale frost blue > clear',
         num(weather_p.get('rainStats'), 'blue') > num(weather_p.get('clearStats'), 'blue') + 0.005
         and num(weather_p.get('rainStats'), 'dark') < num(weather_p.get('clearStats'), 'dark')
         and num(weather_p.get('freezeStats'), 'blue') > num(weather_p.get('clearStats'), 'blue') + 0.01,
         (weather_p.get('clearStats'), weather_p.get('rainStats'), weather_p.get('freezeStats')))
    want('weather probe: enabled restored after toggles', weather_p.get('rainEnabledAfter') is True and weather_p.get('freezeEnabledAfter') is True)

    # ── ③ boss ──
    bo = cells.get('boss') or {}
    bstats = bo.get('stats') or {}
    bgeo = bo.get('geo') or {}
    want('boss info: 3 telegraphs · 3 geo · 3 mat · 0 textures · active 3 · drawCalls 3', bstats.get('telegraphs') == 3 and bstats.get('geometries') == 3 and bstats.get('materials') == 3 and bstats.get('textures') == 0 and bstats.get('active') == 3 and bstats.get('drawCallsAdded') == 3, bstats)
    want('boss info: geometry 4 verts each (PlaneGeometry)', bgeo.get('fan_breath') == 4 and bgeo.get('donut_ring') == 4 and bgeo.get('charge_lane') == 4, bgeo)
    bframes = (boss_p.get('frames') or {})
    want('boss info: frames at default times (fan charge .72 · donut .80 · lane .65)',
         abs(num(bframes.get('fan'), 'charge') - 0.72) < 1e-3 and abs(num(bframes.get('donut'), 'charge') - 0.8) < 1e-3 and abs(num(bframes.get('lane'), 'charge') - 0.65) < 1e-3
         and (bframes.get('fan') or {}).get('active') is True and (bframes.get('donut') or {}).get('active') is True and (bframes.get('lane') or {}).get('active') is True,
         {k: ((v or {}).get('charge'), (v or {}).get('active')) for k, v in bframes.items()})
    for key in ('fan_breath', 'donut_ring', 'charge_lane'):
        sub = (bo.get('sub') or {}).get(key) or {}
        want('boss ' + key + ': sub-ROI not blank (mean>=5 std>=7)', (sub.get('mean') or 0) >= 5 and (sub.get('std') or 0) >= 7, sub)
    bd = boss_p.get('baseDiff') or []
    bm = boss_p.get('motion') or []
    want('boss probe: 3 base-vs-ON diffs present & visible (meanAbs>=1.2)', len(bd) == 3 and all(num(x, 'meanAbs') >= 1.2 and num(x, 'changedFrac') >= 0.01 for x in bd), bd)
    want('boss probe: 3 motion diffs present & visible (meanAbs>=0.2)', len(bm) == 3 and all(num(x, 'meanAbs') >= 0.2 for x in bm), bm)
    bst = boss_p.get('stats') or []
    want('boss probe: fan warm · donut blue or warm · lane warm', len(bst) == 3 and num(bst[0], 'warm') >= 0.01 and (num(bst[1], 'blue') >= 0.004 or num(bst[1], 'warm') >= 0.004) and num(bst[2], 'warm') >= 0.01,
         [(s.get('warm'), s.get('blue'), s.get('bright')) for s in bst])
    want('boss probe: stats active 3 · drawCallsAdded 3', num(boss_p.get('statsAll'), 'active') == 3 and num(boss_p.get('statsAll'), 'drawCallsAdded') == 3, boss_p.get('statsAll'))

    # ── ④ stages ──
    st = cells.get('stages') or {}
    sf = st.get('fans') or []
    want('stages info: 4 fan stages 0.25/0.5/0.75/1.0', [round(f.get('charge', 0), 2) for f in sf] == [0.25, 0.5, 0.75, 1.0], [f.get('charge') for f in sf])
    want('stages info: fan frames charge equals stage and active', len(sf) == 4 and all(abs((f.get('frame') or {}).get('charge', -1) - f.get('charge', -2)) < 1e-3 and (f.get('frame') or {}).get('active') is True for f in sf), [(f.get('charge'), (f.get('frame') or {}).get('charge')) for f in sf])
    means = [num(f.get('stats'), 'mean') for f in sf]
    deltas = psy_deltas = (stages_p or {}).get('deltas') or []
    want('stages probe: gauge fill delta (ON−OFF) increases 25→100%', len(deltas) == 4 and all(deltas[i + 1] > deltas[i] + 0.05 for i in range(3)) and deltas[-1] >= deltas[0] + 4, (means, deltas))
    want('stages info: last stage brighter than first', len(means) == 4 and means[-1] > means[0] + 1.0, means)
    sflash = st.get('flash') or {}
    sdf = (sflash.get('donut') or {}).get('frame') or {}
    slf = (sflash.get('lane') or {}).get('frame') or {}
    want('stages info: flash frames active with flash 0.5~0.85', 0.5 <= num(sdf, 'flash') <= 0.85 and 0.5 <= num(slf, 'flash') <= 0.85 and sdf.get('active') is True and slf.get('active') is True, (sdf.get('flash'), slf.get('flash')))
    psy = stages_p or {}
    want('stages probe: 4 fan stages not blank (mean>=4 std>=5)', all((f.get('stats') or {}).get('mean', 0) >= 4 and (f.get('stats') or {}).get('std', 0) >= 5 for f in (psy.get('fans') or [])), [(f.get('stats') or {}).get('mean') for f in (psy.get('fans') or [])])
    want('stages probe: fan stage 0 vs base visible (mean increases)', num(psy.get('fans', [{}])[0].get('stats') if psy.get('fans') else {}, 'mean') >= num(psy.get('fan0Base'), 'mean') + 0.5, (psy.get('fan0Base'), (psy.get('fans') or [{}])[0].get('stats')))
    want('stages probe: donut flash brighter than base (mean +2 · bright +0.005)', num(psy.get('donutStats'), 'mean') >= num(psy.get('donutBase'), 'mean') + 2 and num(psy.get('donutStats'), 'bright') >= num(psy.get('donutBase'), 'bright') + 0.005, (psy.get('donutBase'), psy.get('donutStats')))
    want('stages probe: lane flash brighter than base (mean +2 · bright +0.005)', num(psy.get('laneStats'), 'mean') >= num(psy.get('laneBase'), 'mean') + 2 and num(psy.get('laneStats'), 'bright') >= num(psy.get('laneBase'), 'bright') + 0.005, (psy.get('laneBase'), psy.get('laneStats')))
    want('stages probe: 6 stage telegraphs active', psy.get('activeCount') == 6, psy.get('activeCount'))

    # ── disposeAll ──
    rep = disp.get('reports') or []
    want('dispose: 11 reports (cloud · 3 weather · boss · 6 stage)', len(rep) == 11, len(rep))
    for r in rep:
        rp = r.get('report') or {}
        kind = r.get('kind') or ''
        if kind == 'cloud_shadow_scatter':
            want('dispose cloud: disposed · materials 1 · textures 0 · halfFloat false · drawCalls 0 · errors 0', rp.get('disposed') is True and rp.get('materials') == 1 and rp.get('textures') == 0 and rp.get('halfFloatUsed') is False and rp.get('drawCallsAdded') == 0 and rp.get('errors') == 0, r)
        elif kind.startswith('weather_'):
            want('dispose %s: disposed · materials 3 · textures 0 · halfFloat false · errors 0' % kind, rp.get('disposed') is True and rp.get('materials') == 3 and rp.get('textures') == 0 and rp.get('halfFloatUsed') is False and rp.get('errors') == 0, r)
        else:
            want('dispose %s: disposed · geometries 3 · materials 3 · removedFromParent 1 · textures 0 · errors 0' % kind,
                 rp.get('disposed') is True and rp.get('geometries') == 3 and rp.get('materials') == 3 and rp.get('removedFromParent') == 1 and rp.get('textures') == 0 and rp.get('errors') == 0, r)
    want('dispose: idempotent & all disposed', disp.get('secondIdentical') is True and disp.get('allDisposed') is True, disp)
    want('dispose: cloud patch restored · weather mats detached · tele group removed', disp.get('cloudMatRestored') is True and disp.get('weatherMatRestored') is True and disp.get('teleGroupChildren') == -1, disp)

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
