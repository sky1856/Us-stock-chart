#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.9.5 (차기 7탄) — Playwright + 실제 three.js r147 WebGL2 실렌더 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v49_part7.py \\
      [--shot /workspace/downloads/darkchoco-v49-part7.png]

qa/v49_part7_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js) WebGL2 로
  · ① TriplanarCliffV49 — 일반 UV(늘어짐) vs onBeforeCompile 3축 월드 매핑(윗면 잔디/측면 바위 경사 블렌드) + 경사 5단(0~90°)
  · ② WaterPlanarReflectionV49 — 기존 darkchoco_water_v47 물 셰이더만 vs + 평면 반사(하늘·성벽 실루엣·횃불 글린트·스파클)
  · ③ SkillVFX3DV49 — 전사 회전 베기(이중 호) · 궁수 유성 화살비(수직 광선+지면 충격파) · 마법사 비전 블랙홀(왜곡 링+파편)
을 1920×1080 한 장으로 렌더·저장하고 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 진단 0 · three REVISION "147" · WebGL2
  · triplanar: DataTexture 128² sRGB 밉맵 2장 · attach 1 · compiled ≥1 · ON/OFF 토글 픽셀 diff · 좌우 diff
               · 오른쪽 절반 잔디(green) 픽셀 존재 · 경사 5단 wedge 슬로프 단조 감소 · 0° 잔디 > 90° · 90° 잔디 ≈ 0
  · water: v47 물 실모듈 · wpr attached 1 · vWorldPos 재사용 패치 · ON/OFF 픽셀 diff · 시간 변화(모션) · warm 픽셀 증가
           · 렌더타깃 0 · HalfFloat 0 · 텍스처 0 · 드로우콜 0
  · skills: 3스킬 각각 ON/OFF diff · 모션 diff · 3메시/3재질/0텍스처 · 궁수 196정점·576인덱스 · 아처·전사 additive, 마법사 normal
  · disposeAll: tri 1 + tri2 1 + wpr 1 + vfx 1 각 1회 해제·멱등·water 셰이더 원복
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
    ap.add_argument('--shot', default='/workspace/downloads/darkchoco-v49-part7.png')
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
        page.goto(f'{base}/qa/v49_part7_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__V49 && (window.__V49.ready || window.__V49.error)', timeout=args.timeout * 1000, polling=120)
        err = page.evaluate('window.__V49.error')
        if err:
            print('BOOT ERROR:', err[:6000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__V49.info')
        print('INFO', json.dumps({k: v for k, v in info.items() if k != 'cells'}, ensure_ascii=False))
        print('TRI_INFO', json.dumps({k: v for k, v in info['cells']['triplanar'].items() if k not in ('left', 'right')}, ensure_ascii=False))
        print('WATER_INFO', json.dumps({k: v for k, v in info['cells']['water'].items() if k not in ('left', 'right')}, ensure_ascii=False))
        print('SKILL_INFO', json.dumps({k: v for k, v in info['cells']['skills'].items() if k not in ('state',)}, ensure_ascii=False))
        print('SLOPE_INFO', json.dumps([{k: w[k] for k in ('deg', 'ny', 'slope', 'rough', 'rgb')} for w in info['cells']['slope']['wedges']], ensure_ascii=False))

        tri_p = page.evaluate('window.__V49.probeTriplanar()')
        print('PROBE_TRI', json.dumps(tri_p, ensure_ascii=False))
        water_p = page.evaluate('window.__V49.probeWater()')
        print('PROBE_WATER', json.dumps(water_p, ensure_ascii=False))
        skills_p = page.evaluate('window.__V49.probeSkills()')
        print('PROBE_SKILLS', json.dumps(skills_p, ensure_ascii=False))
        slope_p = page.evaluate('window.__V49.probeSlope()')
        print('PROBE_SLOPE', json.dumps(slope_p, ensure_ascii=False))

        if args.shot:
            os.makedirs(os.path.dirname(os.path.abspath(args.shot)), exist_ok=True)
            page.evaluate('window.__V49.freeze = true')
            page.evaluate('window.__V49.renderAll(0.36, 0.62, 1.05, 1.35)')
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
    for key in ('triplanar', 'water', 'skills', 'slope'):
        c = cells.get(key) or {}
        full = c.get('full') or {}
        want(key + ': cell not blank (mean>=8 std>=10)', (full.get('mean') or 0) >= 8 and (full.get('std') or 0) >= 10, full)
        want(key + ': not blown out (mean<=150)', (full.get('mean') or 0) <= 150, full)

    # ── ① triplanar ──
    ti = cells.get('triplanar') or {}
    tst = ti.get('state') or {}
    tstats = ti.get('stats') or {}
    ttex = ti.get('textures') or {}
    want('tri info: attached 1 · compiled >=1 · topStyle grass', tst.get('attached') == 1 and (tst.get('compiled') or 0) >= 1 and tst.get('topStyle') == 'grass' and tst.get('enabled') is True, tst)
    want('tri info: stats 0 added draw calls · 2 textures owned', tstats.get('drawCallsAdded') == 0 and tstats.get('textures') == 2 and tstats.get('texturesOwned') == 2, tstats)
    want('tri info: DataTexture 128² sRGB mipmap top/side', (ttex.get('top') or {}).get('size') == 128 and (ttex.get('top') or {}).get('encoding') is True and (ttex.get('top') or {}).get('mipmap') is True
         and (ttex.get('side') or {}).get('size') == 128 and (ttex.get('side') or {}).get('encoding') is True, ttex)
    want('tri info: uv material NOT patched · tri material cache key marker', ti.get('uvMaterialAttached') is False and ti.get('triMaterialKey') is True, (ti.get('uvMaterialAttached'), ti.get('triMaterialKey')))
    want('tri: left (UV) non-blank · right (triplanar) non-blank', num(ti.get('left'), 'mean') >= 8 and num(ti.get('left'), 'std') >= 10 and num(ti.get('right'), 'mean') >= 8 and num(ti.get('right'), 'std') >= 10, (ti.get('left'), ti.get('right')))
    want('tri probe: left vs right differ (meanAbs>=4)', num(tri_p.get('lrDiff'), 'meanAbs') >= 4, tri_p.get('lrDiff'))
    want('tri probe: ON/OFF toggle visible (meanAbs>=2)', num(tri_p.get('toggle'), 'meanAbs') >= 2, tri_p.get('toggle'))
    want('tri probe: right half has grass green pixels (green>=0.02)', num(tri_p.get('rightStats'), 'green') >= 0.02, tri_p.get('rightStats'))
    want('tri probe: enabled restored', tri_p.get('enabledAfter') is True)

    # ── ② water ──
    wi = cells.get('water') or {}
    ww = wi.get('wpr') or {}
    wst = ww.get('state') or {}
    ws = ww.get('stats') or {}
    want('water info: v47 preset puddle · lights 3', (wi.get('water') or {}).get('preset') == 'puddle' and (wi.get('water') or {}).get('lightCount') == 3, wi.get('water'))
    want('water info: wpr attached 1 · patched with v49WprApply · reuses vWorldPos', ww.get('attached') == 1 and ww.get('patched') is True and ww.get('usesVWorldPos') is True, ww)
    want('water info: state torches 3 · walls 3 · strength ~1.25 · enabled', wst.get('torches') == 3 and wst.get('walls') == 3 and 1.1 <= num(wst, 'strength') <= 1.4 and wst.get('enabled') is True, wst)
    want('water info: stats 0 drawcalls · 0 textures · 0 renderTargets · no half float', ws.get('drawCallsAdded') == 0 and ws.get('textures') == 0 and ws.get('renderTargets') == 0 and ws.get('halfFloatUsed') is False, ws)
    want('water: left/right sub-ROI non-blank', num(wi.get('left'), 'mean') >= 5 and num(wi.get('right'), 'mean') >= 5 and num(wi.get('right'), 'std') >= 8, (wi.get('left'), wi.get('right')))
    want('water probe: ON/OFF diff visible (meanAbs>=0.8)', num(water_p.get('diff'), 'meanAbs') >= 0.8, water_p.get('diff'))
    want('water probe: toggle right half diff (meanAbs>=0.8)', num(water_p.get('toggle'), 'meanAbs') >= 0.8, water_p.get('toggle'))
    want('water probe: animated over time (motion meanAbs>=0.15)', num(water_p.get('motion'), 'meanAbs') >= 0.15, water_p.get('motion'))
    want('water probe: right ON warmer than left OFF (warm increases)', num(water_p.get('rightStats'), 'warm') > num(water_p.get('leftStats'), 'warm') + 0.002,
         (water_p.get('leftStats'), water_p.get('rightStats')))

    # ── ③ skills ──
    si = cells.get('skills') or {}
    sstats = si.get('stats') or {}
    want('skill info: 3 skills · 3 geometries · 3 materials · 0 textures', sstats.get('skills') == 3 and sstats.get('geometries') == 3 and sstats.get('materials') == 3 and sstats.get('textures') == 0, sstats)
    want('skill info: geometries archer 196 verts / 576 idx / 196 aPart · whirl/mage 4 verts', (si.get('geo') or {}).get('archerVerts') == 196 and (si.get('geo') or {}).get('archerIdx') == 576
         and (si.get('geo') or {}).get('archerParts') == 196 and (si.get('geo') or {}).get('whirlVerts') == 4 and (si.get('geo') or {}).get('mageVerts') == 4, si.get('geo'))
    sframes = si.get('frames') or {}
    want('skill info: frames active at default times (whirl 0.36 · archer 0.62 · mage 1.05)',
         (sframes.get('whirl') or {}).get('active') is True and (sframes.get('archer') or {}).get('active') is True and (sframes.get('mage') or {}).get('active') is True
         and abs(num(sframes.get('whirl'), 'progress') - 0.36 / 0.72) < 1e-3 and abs(num(sframes.get('archer'), 'progress') - 0.62 / 1.25) < 1e-3,
         {k: (v or {}).get('progress') for k, v in sframes.items()})
    for key in ('whirl', 'archer', 'mage'):
        sub = si.get(key) or {}
        want('skills ' + key + ': sub-cell not blank (mean>=4 std>=6)', (sub.get('mean') or 0) >= 4 and (sub.get('std') or 0) >= 6, sub)
    bd = skills_p.get('baseDiff') or []
    mo = skills_p.get('motion') or []
    want('skills probe: 3 base-vs-ON diffs present & visible (meanAbs>=1.2)', len(bd) == 3 and all(num(x, 'meanAbs') >= 1.2 and num(x, 'changedFrac') >= 0.01 for x in bd), bd)
    want('skills probe: 3 motion diffs present & visible (meanAbs>=0.3)', len(mo) == 3 and all(num(x, 'meanAbs') >= 0.3 for x in mo), mo)
    sst = skills_p.get('stats') or []
    want('skills probe: whirl warm · archer blue/bright · mage violet present',
         len(sst) == 3 and num(sst[0], 'warm') >= 0.01 and (num(sst[1], 'blue') >= 0.005 or num(sst[1], 'bright') >= 0.005) and num(sst[2], 'violet') >= 0.01,
         [(s.get('warm'), s.get('blue'), s.get('bright'), s.get('violet')) for s in sst])
    want('skills probe: stats active 3 · drawCallsAdded 3', num(skills_p.get('statsAll'), 'active') == 3 and num(skills_p.get('statsAll'), 'drawCallsAdded') == 3, skills_p.get('statsAll'))

    # ── ④ slope ──
    sl = cells.get('slope') or {}
    wed = sl.get('wedges') or []
    want('slope info: 5 wedges 0/55/65/75/90', [w.get('deg') for w in wed] == [0, 55, 65, 75, 90], [w.get('deg') for w in wed])
    slp = [w.get('slope') for w in wed]
    want('slope info: slope decreases monotonically (1 → ~0.95 → ~0.42 → 0 → 0)', slp == sorted(slp, reverse=True) and slp[0] == 1 and slp[-1] == 0 and slp[1] > 0.9 and 0.3 < slp[2] < 0.55, slp)
    for k, w in enumerate(wed):
        st = w.get('stats') or {}
        want('slope wedge %d (%s°): not blank' % (k, w.get('deg')), (st.get('mean') or 0) >= 8 and (st.get('std') or 0) >= 5, st)
    want('slope probe: wedge 0° green > wedge 90° green + 0.03 · wedge 90° green < 0.02',
         num(wed[0].get('stats') if wed else {}, 'green') > num(wed[-1].get('stats') if wed else {}, 'green') + 0.03 and num(wed[-1].get('stats') if wed else {}, 'green') < 0.02
         and num(wed[0].get('stats') if wed else {}, 'green') >= 0.05,
         [(w.get('deg'), (w.get('stats') or {}).get('green')) for w in wed])
    want('slope probe: wedge 65° mid blend has green between 0° and 90°', 0.01 < num(wed[2].get('stats') if len(wed) > 2 else {}, 'green') < num(wed[1].get('stats') if len(wed) > 1 else {}, 'green'),
         [(w.get('deg'), (w.get('stats') or {}).get('green')) for w in wed])

    # ── disposeAll ──
    rep = disp.get('reports') or []
    want('dispose: 4 reports (tri · tri2 · wpr · vfx)', len(rep) == 4, len(rep))
    for r in rep:
        rp = r.get('report') or {}
        if r.get('kind') == 'triplanar_cliff' or r.get('kind') == 'triplanar_cliff_slope':
            want('dispose %s: disposed · textures 2 · errors 0' % r.get('kind'), rp.get('disposed') is True and rp.get('textures') == 2 and rp.get('errors') == 0 and rp.get('drawCallsAdded') == 0, r)
        elif r.get('kind') == 'water_planar_reflection':
            want('dispose wpr: disposed · materials 1 · textures 0 · renderTargets 0 · halfFloat false · errors 0',
                 rp.get('disposed') is True and rp.get('materials') == 1 and rp.get('textures') == 0 and rp.get('renderTargets') == 0 and rp.get('halfFloatUsed') is False and rp.get('errors') == 0, r)
        else:
            want('dispose vfx: disposed · geometries 3 · materials 3 · removedFromParent 1 · textures 0 · errors 0',
                 rp.get('disposed') is True and rp.get('geometries') == 3 and rp.get('materials') == 3 and rp.get('removedFromParent') == 1 and rp.get('textures') == 0 and rp.get('errors') == 0, r)
    want('dispose: idempotent & all disposed', disp.get('secondIdentical') is True and disp.get('allDisposed') is True, disp)
    want('dispose: water shader restored (no v49WprApply) · uniform removed · water disposed', disp.get('waterRestored') is True and disp.get('waterUniformRemoved') is True and (disp.get('waterDispose') or {}).get('disposed') is True, disp)
    want('dispose: vfx group detached from skill scene', disp.get('skillGroupChildren') == -1, disp.get('skillGroupChildren'))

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
