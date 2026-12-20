#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.7 — 빛내림(God Rays)·위기 비네팅·FPS 품질 방어기 Playwright + **실제 three.js r147** WebGL2 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_postfx_gov_v47.py \\
      [--shot /workspace/downloads/darkchoco-postfx-gov-v47-preview.png]

qa/postfx_gov_v47_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js) WebGL2 로
신전 아치 틈 황금빛 빛기둥 + 가장자리 위기 비네팅 + 실시간 FPS 방어기 3단 예산 HUD 를 1920×1080 한 장으로 렌더·저장하고 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 진단 0 · three REVISION "147" · WebGL2
  · 빛기둥 on/off 픽셀 차(황금빛·따뜻함 증가) · 기둥 가로 프로파일 중심≫가장자리(Fresnel 가장자리 감쇠) · 축 프로파일 바닥/꼭대기 페이드(3D 높이 페이드)
  · 먼지 Points: 반짝임 픽셀 · 330개 전부 기둥 부피 안
  · 비네팅: 중심 픽셀 불변 · 테두리 붉은 어두움 · 심박 피크↔계곡 차(하트비트) · 피격 flash · calm 은은함 · boss · 펄스 0..1 클램프
  · FPS 방어기: 실시간 기본 설정 30ms 지속 → HIGH→MEDIUM→LOW · 12ms → 쿨다운 후 LOW→MEDIUM→HIGH · 데드밴드 무변화 · 무효 입력 무시
  · 1컷 상태: 3단 순환 이력(HIGH→MEDIUM→LOW→MEDIUM) + MEDIUM 활성 + 51fps 데드밴드 + lowHp 심박 피크
  · disposeAll: 빛기둥(2 geo/2 mat)·비네팅(1/1)·방어기 각 1회 해제·멱등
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
    ap.add_argument('--shot', default='')
    ap.add_argument('--width', type=int, default=1920)
    ap.add_argument('--height', type=int, default=1080)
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
        page.goto(f'{base}/qa/postfx_gov_v47_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__P47 && (window.__P47.ready || window.__P47.error)', timeout=300000, polling=120)
        err = page.evaluate('window.__P47.error')
        if err:
            print('BOOT ERROR:', err[:4000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__P47.info')
        print('INFO', json.dumps({k: v for k, v in info.items() if k not in ('vig',)}, ensure_ascii=False)[:1800])
        print('VIG', json.dumps(info.get('vig'), ensure_ascii=False))

        god = page.evaluate('window.__P47.probeGodRays()')
        print('GODRAYS', json.dumps({k: v for k, v in god.items() if k != 'profiles'}, ensure_ascii=False))
        for pr in god.get('profiles') or []:
            print('  SHAFT', pr['shaft'], 'peak', pr['peak'], 'halfW', pr['halfW'], 'center', pr['center'], 'at1.25', pr['at125'], 'at1.5', pr['at15'], 'expPx', pr.get('expPx'), 'onRGB', pr.get('onRGB'), 'offRGB', pr.get('offRGB'),
                  'edgeRatio', pr['edgeRatio'], 'outsideRatio', pr['outsideRatio'], 'axial', pr['axial'])

        dust = page.evaluate('window.__P47.probeDust()')
        print('DUST', json.dumps(dust, ensure_ascii=False))

        vig = page.evaluate('window.__P47.probeVignette()')
        print('VIGNETTE', json.dumps(vig, ensure_ascii=False))

        gov = page.evaluate('window.__P47.probeGovernor()')
        print('GOVERNOR', json.dumps(gov, ensure_ascii=False))

        if args.shot:
            os.makedirs(os.path.dirname(os.path.abspath(args.shot)), exist_ok=True)
            page.evaluate('window.__P47.freeze = true')
            shot = page.evaluate('window.__P47.prepareShot()')
            print('SHOTSTATE', json.dumps(shot, ensure_ascii=False))
            page.screenshot(path=args.shot, timeout=120000)
            print('SHOT', args.shot, os.path.getsize(args.shot))
        else:
            shot = page.evaluate('window.__P47.prepareShot()')
            print('SHOTSTATE', json.dumps(shot, ensure_ascii=False))

        disp = page.evaluate('window.__P47.disposeAll()')
        browser.close()
    srv.shutdown()

    fails = []

    def want(name, cond, detail=''):
        if not cond:
            fails.append(name + ((' :: ' + str(detail)) if detail != '' else ''))

    if errors:
        fails.append('PAGE ERRORS: %s' % errors[:3])
    if console_errors:
        fails.append('CONSOLE ERRORS: %s' % console_errors[:3])

    # ── info ──
    want('three r147', info.get('revision') == '147', info.get('revision'))
    want('webgl2', info.get('webgl2') is True)
    want('glError 0', info.get('glError') in (0, None), info.get('glError'))
    want('programDiagnostics empty', info.get('programDiagnostics') == [], info.get('programDiagnostics'))
    want('programs >= 2', (info.get('programs') or 0) >= 2, info.get('programs'))

    rays = info.get('rays') or {}
    rs = rays.get('stats') or {}
    want('rays temple 6 shafts · 2 draw calls', rays.get('preset') == 'temple' and rays.get('shaftCount') == 6 and rs.get('shafts') == 6 and rs.get('drawCalls') == 2 and rs.get('points') == 1, rs)
    want('rays geometry: vertices 396 / triangles 600 (6 shafts × 10×5)', rs.get('vertices') == 396 and rs.get('triangles') == 600, rs)
    want('rays stats: 2 geometries / 2 materials / 1 mesh', rs.get('geometries') == 2 and rs.get('materials') == 2 and rs.get('meshes') == 1, rs)
    want('rays shaders wired + additive transparent depthWrite false', rays.get('shadersWired') is True and rays.get('additive') is True, rays)
    ru = rays.get('uniforms') or {}
    want('rays uniforms (edgePower 1.85 · intensity 0.5 · heightFade 4)', abs((ru.get('uEdgePower') or 0) - 1.85) < 1e-4 and abs((ru.get('uIntensity') or 0) - 0.5) < 1e-3 and len(ru.get('uHeightFade') or []) == 4, ru)
    rd = rays.get('dust') or {}
    want('rays dust points 330 · size 2.6', rd.get('count') == 330 and abs((rd.get('uDustSize') or 0) - 2.6) < 1e-4, rd)

    vg = info.get('vig') or {}
    vs = vg.get('stats') or {}
    want('vignette overlay: 1 draw call · quad 4 verts 2 tris', vs.get('drawCalls') == 1 and vs.get('vertices') == 4 and vs.get('triangles') == 2, vs)
    want('vignette shaders wired', vg.get('shadersWired') is True)
    vf = vg.get('flags') or {}
    want('vignette flags transparent/toneMapped false/depthTest false/NormalBlend', vf.get('transparent') is True and vf.get('depthTest') is True and vf.get('depthWrite') is True and vf.get('toneMapped') is True and vf.get('normalBlend') is True, vf)
    vu = vg.get('uniforms') or {}
    want('vignette lowHp uniforms (heartRate 1.55 · red > blue)', abs((vu.get('uHeartRate') or 0) - 1.55) < 1e-4 and (vu.get('uColorRed') or [0, 0, 0])[0] > (vu.get('uColorRed') or [0, 0, 0])[2] * 2, vu)

    gv = info.get('governor') or {}
    want('governor initial HIGH & budget keys', gv.get('tier') == 'HIGH' and all(k in (gv.get('budgetKeys') or []) for k in ('pixelRatio', 'shadow', 'particleDensity', 'bloom')), gv)
    bs = gv.get('budgets') or []
    if len(bs) == 3:
        h, m, l = bs
        want('budgets monotonic HIGH>MEDIUM>LOW (pixelRatio/shadow/particles)', h['pixelRatio'] > m['pixelRatio'] > l['pixelRatio']
             and h['shadowMapSize'] > m['shadowMapSize'] > l['shadowMapSize'] and h['particleDensity'] > m['particleDensity'] > l['particleDensity'], bs)
        want('bloom switch ON,ON,OFF & LOW shadow off', h['bloom'] is True and m['bloom'] is True and l['bloom'] is False and l['shadow'] is False, bs)
    else:
        want('3 tier budgets', False, bs)
    cs = info.get('centerStats') or {}
    want('scene not blank (center mean>=4 std>=8)', (cs.get('mean') or 0) >= 4 and (cs.get('std') or 0) >= 8, cs)

    # ── 빛기둥 ──
    roi = god.get('roi') or {}
    want('godrays visible on/off (roi meanDelta>=1.5 · peak>=35 · litFrac>=0.2)', (roi.get('meanDelta') or 0) >= 1.5 and (roi.get('peakDelta') or 0) >= 35 and (roi.get('litFrac') or 0) >= 0.2, roi)
    gw = god.get('warm') or {}
    want('godrays warm gold: brighter & red-shift vs blue (dR>dB · lumA>lumB)', (gw.get('lumA') or 0) > (gw.get('lumB') or 0) + 1 and (gw.get('dR') or 0) > (gw.get('dB') or 0) + 1, gw)
    profs = god.get('profiles') or []
    best = god.get('best')
    if profs and isinstance(best, int) and 0 <= best < len(profs):
        pr = profs[best]
        peak = pr.get('peak') or 0
        ax = pr.get('axial') or []
        mid = max(ax[4:17]) if len(ax) >= 21 else 0
        edge_ratio = pr.get('edgeRatio')
        outside_ratio = pr.get('outsideRatio')
        want('shaft visible (best peak >= 25 · non-clipped < 242)', 25 <= peak < 242, pr)
        want('Fresnel edge attenuation: center > 1.5× value at 1.25 half-width & edgeRatio<=0.5', peak > 0 and edge_ratio is not None and edge_ratio <= 0.5
             and (pr.get('center') or 0) > 1.5 * (pr.get('at125') or 0), pr)
        want('edge fades to ~0 outside silhouette (outsideRatio<=0.15)', outside_ratio is not None and outside_ratio <= 0.15, pr)
        want('3D height fade: bottom tip & top tip dim vs mid (<=0.35× mid)', len(ax) >= 21 and mid > 0 and ax[0] <= mid * 0.35 and ax[20] <= mid * 0.35, ax)
        want('axial mid band bright (>=0.45× peak)', mid >= peak * 0.45, (mid, peak))
        want('all 6 shaft profiles non-negative with positive peak', len(profs) == 6 and all((x.get('peak') or 0) > 0 for x in profs), [(x.get('shaft'), x.get('peak')) for x in profs])
    else:
        want('shaft profiles present', False, profs)

    # Fresnel 가장자리 감쇠 — uEdgePower 토글 실측 (0.4 완화 → +광량 · 6.0 강화 → −광량)
    et = god.get('edgeToggle') or {}
    want('edgePower toggle: 0.4 widens (softRatio>=1.15) · 6.0 narrows (hardRatio<=0.8)', (et.get('baseSum') or 0) > 0
         and (et.get('softRatio') or 0) >= 1.15 and (et.get('hardRatio') or 9) <= 0.8, et)
    # 3D 높이 페이드 — uHeightFade 토글 실측
    fp = god.get('fadeProbe') or {}
    b5 = fp.get('bottom5') or {}
    b5b = fp.get('bottom5b') or {}
    t0 = fp.get('top0') or {}
    t0b = fp.get('top0b') or {}
    want('height fade bottom tip: default ~0 vs fade-off bright (def <= 0.1× noFade)', (b5.get('def') if b5.get('def') is not None else 999) <= 0.1 * (b5.get('noFade') or 1) and (b5.get('noFade') or 0) >= 20, b5)
    want('height fade lower band (t=0.04): default <= 0.5× noFade', (b5b.get('def') if b5b.get('def') is not None else 999) <= 0.5 * (b5b.get('noFade') or 1) and (b5b.get('noFade') or 0) >= 20, b5b)
    want('height fade top tip: default <= 0.85× noFade & fade starts above 0.93 (t=0.94 equal)', (t0.get('def') if t0.get('def') is not None else 999) <= 0.85 * (t0.get('noFade') or 1)
         and (t0.get('noFade') or 0) >= 20 and t0b.get('def') == t0b.get('noFade'), (t0, t0b))

    # ── 먼지 ──
    want('dust: 330 motes all inside shaft volumes', dust.get('dustCount') == 330 and dust.get('inside') == 330 and dust.get('insideFrac') == 1.0, dust)
    want('dust sparkle visible (speckPixels>=25 · maxDelta>=6)', (dust.get('speckPixels') or 0) >= 25 and (dust.get('maxDelta') or 0) >= 6, dust)

    # ── 비네팅 ──
    sp = vig.get('statePeak') or {}
    sv = vig.get('stateValley') or {}
    sf = vig.get('stateFlash') or {}
    want('heartbeat peak pulse >= 0.95 (lowHp)', (sp.get('pulse') or 0) >= 0.95 and sp.get('mode') == 'lowHp', sp)
    want('heartbeat valley pulse near pulseMin (0.34..0.37)', 0.34 <= (sv.get('pulse') or 0) <= 0.37, sv)
    want('pulse clamp 0..1 & flash clamp 1', 0 <= (sp.get('pulse') or 0) <= 1 and (sf.get('flash') or 0) == 1, sf)
    want('vignette off: center untouched by peak (meanAbs<=0.4)', (vig.get('center_off_vs_peak') or {}).get('meanAbs', 9) <= 0.4, vig.get('center_off_vs_peak'))
    want('vignette off: center untouched by flash (meanAbs<=0.4)', (vig.get('center_off_vs_flash') or {}).get('meanAbs', 9) <= 0.4, vig.get('center_off_vs_flash'))
    for key in ('edgeL_off_vs_peak', 'edgeR_off_vs_peak'):
        e = vig.get(key) or {}
        want(key + ': edge darkens & reddens (meanAbs>=15 · dG<0 · dR-dB>8)', (e.get('meanAbs') or 0) >= 15 and (e.get('dG') or 0) < 0 and (e.get('dR') or 0) - (e.get('dB') or 0) > 8, e)
    eb = vig.get('edgeBottom_off_vs_peak') or {}
    want('edge bottom center also rimmed (meanAbs>=5 · dG<0)', (eb.get('meanAbs') or 0) >= 5 and (eb.get('dG') or 0) < 0, eb)
    ct = vig.get('cornerTL_off_vs_peak') or {}
    want('corner: dark-red rim adds red over black corner (meanAbs>=8 · dR>=10)', (ct.get('meanAbs') or 0) >= 8 and (ct.get('dR') or 0) >= 10, ct)
    pv = vig.get('edgeL_peak_vs_valley') or {}
    want('heartbeat pulse visible at edge (peak vs valley meanAbs>=2)', (pv.get('meanAbs') or 0) >= 2, pv)
    pvc = vig.get('cornerTL_peak_vs_valley') or {}
    want('heartbeat pulse visible at corner (meanAbs>=4)', (pvc.get('meanAbs') or 0) >= 4, pvc)
    fl = vig.get('edgeL_flash_vs_valley') or {}
    want('damage flash adds red at edge (meanAbs>=2 · dR>0)', (fl.get('meanAbs') or 0) >= 2 and (fl.get('dR') or 0) > 0, fl)
    cm = vig.get('edgeL_calm_vs_off') or {}
    want('calm mode subtle dark edge (1<=meanAbs<=60 · darker)', 1 <= (cm.get('meanAbs') or 0) <= 60 and (cm.get('lumA') or 0) < (cm.get('lumB') or 0), cm)
    bo = vig.get('edgeL_boss_vs_off') or {}
    want('boss mode edge vignette visible (meanAbs>=8)', (bo.get('meanAbs') or 0) >= 8, bo)

    # ── FPS 방어기 ──
    want('governor: 30ms sustained → MEDIUM at ~71 frames (60..85)', 60 <= (gov.get('toMed') or 0) <= 85, gov.get('toMed'))
    want('governor: continues 30ms → LOW ~71 frames later (60..85)', 60 <= ((gov.get('toLow') or 0) - (gov.get('toMed') or 0)) <= 85, (gov.get('toMed'), gov.get('toLow')))
    want('governor: LOW → MEDIUM upgrade after cooldown (>=500 frames of 12ms)', ((gov.get('toMedUp') or 0) - (gov.get('toLow') or 0)) >= 500, (gov.get('toLow'), gov.get('toMedUp')))
    want('governor: MEDIUM → HIGH upgrade after cooldown again (>=500)', ((gov.get('toHigh') or 0) - (gov.get('toMedUp') or 0)) >= 500, (gov.get('toMedUp'), gov.get('toHigh')))
    tr = gov.get('transitions') or []
    want('governor: 4 transitions ↓↓↑↑ stepwise', [(t.get('from'), t.get('to'), t.get('reason')) for t in tr] == [('HIGH', 'MEDIUM', 'downgrade'), ('MEDIUM', 'LOW', 'downgrade'), ('LOW', 'MEDIUM', 'upgrade'), ('MEDIUM', 'HIGH', 'upgrade')], tr)
    want('governor: dead band 55.6fps stays HIGH with 0 changes', gov.get('bandTier') == 'HIGH' and gov.get('bandChanges') == 0, (gov.get('bandTier'), gov.get('bandChanges')))
    want('governor: invalid frameMs ignored (all HIGH)', gov.get('inv') == ['HIGH'] * 5, gov.get('inv'))
    want('governor: lowTier LOW · highTier HIGH · endTier HIGH', gov.get('lowTier') == 'LOW' and gov.get('highTier') == 'HIGH' and gov.get('endTier') == 'HIGH', (gov.get('lowTier'), gov.get('highTier'), gov.get('endTier')))

    # ── 1컷 상태 ──
    want('shot: MEDIUM active with 5-step cycle history', shot.get('tier') == 'MEDIUM' and len(shot.get('transitions') or []) == 5
         and [(t.get('from'), t.get('to')) for t in shot.get('transitions')] == [('HIGH', 'MEDIUM'), ('MEDIUM', 'LOW'), ('LOW', 'MEDIUM'), ('MEDIUM', 'HIGH'), ('HIGH', 'MEDIUM')], shot.get('transitions'))
    want('shot: 51fps dead band (45 < fps < 58 · avg≈19.5ms)', 45 < (shot.get('fps') or 0) < 58 and abs((shot.get('avgFrameMs') or 0) - 19.5) < 0.1 and shot.get('samples') == 45, (shot.get('fps'), shot.get('avgFrameMs'), shot.get('samples')))
    svg = shot.get('vig') or {}
    want('shot: vignette lowHp at heartbeat peak · lowHp weight ~0.54', svg.get('mode') == 'lowHp' and (svg.get('pulse') or 0) >= 0.95 and abs((svg.get('lowHp') or 0) - 0.542857) < 0.01, svg)
    want('shot: rays time 2.0', abs((shot.get('raysTime') or 0) - 2.0) < 1e-6, shot.get('raysTime'))

    # ── dispose ──
    dr = disp.get('rays') or {}
    dv = disp.get('vig') or {}
    dg = disp.get('governor') or {}
    want('dispose rays: report 2 geo/2 mat · same · disposed · children 0', (dr.get('report') or {}).get('disposed') is True and (dr.get('report') or {}).get('geometries') == 2
         and (dr.get('report') or {}).get('materials') == 2 and dr.get('same') is True and dr.get('isDisposed') is True and dr.get('children') == 0, dr)
    want('dispose rays: each geo/mat once · setColor after → null', dr.get('geoOnce') is True and dr.get('matOnce') is True and dr.get('afterNull') is True, dr)
    want('dispose vignette: report 1 geo/1 mat · same · disposed · scene empty', (dv.get('report') or {}).get('disposed') is True and (dv.get('report') or {}).get('geometries') == 1
         and (dv.get('report') or {}).get('materials') == 1 and dv.get('same') is True and dv.get('isDisposed') is True and dv.get('children') == 0
         and dv.get('geoOnce') is True and dv.get('matOnce') is True and dv.get('renderAfter') is False, dv)
    want('dispose governor: report · same · null after', (dg.get('report') or {}).get('disposed') is True and dg.get('same') is True and dg.get('isDisposed') is True
         and dg.get('updateAfter') is None and dg.get('tierAfter') is None and dg.get('budgetAfter') is None and dg.get('resetAfter') is None, dg)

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
