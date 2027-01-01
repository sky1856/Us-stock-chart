#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.9 2탄 — Playwright + 실제 three.js r147 WebGL2 실렌더 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v49_part2.py \
      [--shot /workspace/downloads/darkchoco-v49-foam-magic-ik.png]

qa/v49_part2_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js) WebGL2 로
  · ① ShorelineFoamV49 — harbor/stream/puddle (v4.7 물 + v4.9 물거품 오버레이)
  · ② MagicCircleDecalV49 — telegraph(충전 72% 게이지) · cast · heal · buff
  · ③ FootIKV49 — 계단 위 IK OFF vs IK ON
을 1920×1080 한 장으로 렌더·저장하고 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 진단 0 · three REVISION "147" · WebGL2
  · 셀 비공백/채도 · 물거품 모션(두 시점 픽셀 차) · 거품 켜기/끄기 차 · 젖은 지면 켜기/끄기 차
  · 마법진 회전 모션 차 · 보스 장판 충전 게이지 15% vs 95% 픽셀 차
  · IK ON 양발 오차 <= 0.01 · IK OFF 오른발 공중 >= 0.15 · restore 정확 원복
  · disposeAll: 물 3 + 물거품 3 + 마법진 4 + IK 1 = 11 핸들 각 1회 해제·멱등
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
    ap.add_argument('--shot', default='/workspace/downloads/darkchoco-v49-foam-magic-ik.png')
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
        page.goto(f'{base}/qa/v49_part2_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__V49 && (window.__V49.ready || window.__V49.error)', timeout=args.timeout * 1000, polling=120)
        err = page.evaluate('window.__V49.error')
        if err:
            print('BOOT ERROR:', err[:5000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__V49.info')
        print('INFO', json.dumps(info, ensure_ascii=False))
        foam_motion = page.evaluate('window.__V49.probeFoamMotion()')
        print('FOAM_MOTION', json.dumps(foam_motion, ensure_ascii=False))
        foam_toggle = page.evaluate('window.__V49.probeFoamToggle()')
        print('FOAM_TOGGLE', json.dumps(foam_toggle, ensure_ascii=False))
        magic_motion = page.evaluate('window.__V49.probeMagicMotion()')
        print('MAGIC_MOTION', json.dumps(magic_motion, ensure_ascii=False))
        magic_charge = page.evaluate('window.__V49.probeMagicCharge()')
        print('MAGIC_CHARGE', json.dumps(magic_charge, ensure_ascii=False))
        ik = page.evaluate('window.__V49.probeIK()')
        print('IK', json.dumps(ik, ensure_ascii=False))
        if args.shot:
            os.makedirs(os.path.dirname(os.path.abspath(args.shot)), exist_ok=True)
            page.evaluate('window.__V49.freeze = true')
            page.evaluate('window.__V49.renderAt(2.35)')
            page.screenshot(path=args.shot, timeout=120000)
            print('SHOT', args.shot, os.path.getsize(args.shot))
        disp = page.evaluate('window.__V49.disposeAll()')
        gl_after = page.evaluate('window.__V49._debug.renderer.getContext().getError()')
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
    want('three r147', info.get('revision') == '147', info.get('revision'))
    want('webgl2', info.get('webgl2') is True)
    want('glError 0', info.get('glError') in (0, None), info.get('glError'))
    want('glError after dispose 0', gl_after in (0, None), gl_after)
    want('programDiagnostics empty', info.get('programDiagnostics') == [], info.get('programDiagnostics'))
    want('programs >= 8', (info.get('programs') or 0) >= 8, info.get('programs'))

    cells = info.get('cells') or {}
    for key in ('harbor', 'stream', 'puddle'):
        c = cells.get(key) or {}
        full = c.get('full') or {}
        roi = c.get('roi') or {}
        fm = c.get('foam') or {}
        st = fm.get('stats') or {}
        want(key + ': not blank (mean>=8 std>=10)', (full.get('mean') or 0) >= 8 and (full.get('std') or 0) >= 10, full)
        want(key + ': not blown out (mean<=135)', (full.get('mean') or 0) <= 135, full)
        want(key + ': ROI visible (mean>=8 std>=8)', (roi.get('mean') or 0) >= 8 and (roi.get('std') or 0) >= 8, roi)
        want(key + ': foam stats 1/1/1/1 drawcall', st.get('geometries') == 1 and st.get('materials') == 1 and st.get('meshes') == 1 and st.get('drawCalls') == 1, st)
        want(key + ': foam verts > 1000 · triangles > 2000', (st.get('vertices') or 0) > 1000 and (st.get('triangles') or 0) > 2000, st)
        want(key + ': foam & wet vertices present', (st.get('foamVertices') or 0) > 0 and (st.get('wetVertices') or 0) > 0, st)
        want(key + ': foam shaders wired + transparent', fm.get('shaders') is True and fm.get('transparent') is True)
        want(key + ': v4.7 water handle present', ((fm.get('waterStats') or {}).get('geometries') == 1), fm.get('waterStats'))

    mg = cells.get('magic') or {}
    mg_full = mg.get('full') or {}
    want('magic cell not blank (mean>=6 std>=10)', (mg_full.get('mean') or 0) >= 6 and (mg_full.get('std') or 0) >= 10, mg_full)
    magic = mg.get('magic') or {}
    for mode, charge in (('telegraph', 0.72), ('cast', 0.92), ('heal', 1.0), ('buff', 1.0)):
        h = magic.get(mode) or {}
        st = h.get('stats') or {}
        want('magic %s: 1 drawcall stats' % mode, st.get('geometries') == 1 and st.get('materials') == 1 and st.get('meshes') == 1 and st.get('drawCalls') == 1, st)
        want('magic %s: shaders wired + additive emissive' % mode, h.get('shaders') is True and h.get('additive') is True)
        want('magic %s: charge near %.2f' % (mode, charge), abs((h.get('charge') or 0) - charge) < 1e-6, h.get('charge'))
        want('magic %s: angles updated (non-zero)' % mode, abs(h.get('castAngle') or 0) > 0.01 and abs(h.get('runeAngle') or 0) > 0.01, (h.get('castAngle'), h.get('runeAngle')))

    fk = cells.get('footik') or {}
    fk_full = fk.get('full') or {}
    want('footik cell not blank (mean>=8 std>=10)', (fk_full.get('mean') or 0) >= 8 and (fk_full.get('std') or 0) >= 10, fk_full)
    fk_ik = fk.get('ik') or {}
    on = fk_ik.get('on') or {}
    off = fk_ik.get('off') or {}
    want('footik: IK ON pelvis lowered (<= -0.15)', (on.get('pelvisShiftY') or 0) <= -0.15, on.get('pelvisShiftY'))
    want('footik: IK ON both legs grounded (errors <= 0.01)', ((on.get('legs') or {}).get('L') or {}).get('error', 9) <= 0.01 and ((on.get('legs') or {}).get('R') or {}).get('error', 9) <= 0.01, on.get('legs'))
    lg_l = ((on.get('legs') or {}).get('L') or {}).get('groundY')
    lg_r = ((on.get('legs') or {}).get('R') or {}).get('groundY')
    want('footik: IK ON straddles steps (L 1.6 / R 1.4)', abs((lg_l or 0) - 1.6) < 1e-6 and abs((lg_r or 0) - 1.4) < 1e-6, on.get('legs'))
    want('footik: IK OFF right foot floats >= 0.15', abs(off.get('R') or 0) >= 0.15 and abs(off.get('L') or 0) <= 0.02, off)

    for key in ('harbor', 'stream', 'puddle'):
        m = foam_motion.get(key) or {}
        min_abs = 0.3 if key == 'puddle' else 0.4
        min_chg = 0.015 if key == 'puddle' else 0.03
        want(key + ': foam animates (meanAbs>=%.1f changedFrac>=%.3f)' % (min_abs, min_chg), (m.get('meanAbs') or 0) >= min_abs and (m.get('changedFrac') or 0) >= min_chg, m)
        tg = foam_toggle.get(key) or {}
        want(key + ': foam on/off visible (foamDiff meanAbs>=0.25)', ((tg.get('foamDiff') or {}).get('meanAbs') or 0) >= 0.25, tg.get('foamDiff'))
        want(key + ': wet band on/off visible (wetDiff meanAbs>=0.10)', ((tg.get('wetDiff') or {}).get('meanAbs') or 0) >= 0.10, tg.get('wetDiff'))
    hb = foam_toggle.get('harbor') or {}
    want('harbor: foam adds white pixels or large diff', (hb.get('whiteDelta') or 0) >= 0.0005 or ((hb.get('foamDiff') or {}).get('meanAbs') or 0) >= 1.0, hb)

    want('magic: runes animate (meanAbs>=0.4 changedFrac>=0.03)', (magic_motion.get('meanAbs') or 0) >= 0.4 and (magic_motion.get('changedFrac') or 0) >= 0.03, magic_motion)
    want('magic: charge 15%→95% changes gauge pixels (diff meanAbs>=0.4)', ((magic_charge.get('diff') or {}).get('meanAbs') or 0) >= 0.4, magic_charge.get('diff'))
    want('magic: charge fill adds warm pixels', (magic_charge.get('warmDelta') or 0) >= 0.002 or ((magic_charge.get('high') or {}).get('warm') or 0) > ((magic_charge.get('low') or {}).get('warm') or 0), magic_charge)

    want('IK probe: restoredExact', ik.get('restoredExact') is True)
    re_err = ik.get('reapplyError')
    want('IK probe: reapplyError <= 0.01', isinstance(re_err, (int, float)) and re_err <= 0.01, re_err)
    want('IK probe: ON errors <= 0.01', ((ik.get('on') or {}).get('legs') or {}).get('L', {}).get('error', 9) <= 0.01 and ((ik.get('on') or {}).get('legs') or {}).get('R', {}).get('error', 9) <= 0.01, ik.get('on'))
    want('IK probe: OFF right foot gap >= 0.15', abs(((ik.get('off') or {}).get('R')) or 0) >= 0.15, ik.get('off'))
    ll = ik.get('legLengths') or {}
    want('IK probe: calibrated leg lengths ×1.12', abs(((ll.get('L') or {}).get('l1') or 0) - 0.44 * 1.12) < 1e-3 and abs(((ll.get('L') or {}).get('l2') or 0) - 0.385 * 1.12) < 1e-3, ll)

    reports = disp.get('reports') or []
    want('dispose: 11 reports', len(reports) == 11, len(reports))
    for r in reports:
        rep = r.get('report') or {}
        st = r.get('stats') or {}
        if r.get('kind') in ('shoreline_foam', 'magic_circle'):
            want('dispose %s %s: 1회 해제·일치·group 비움' % (r.get('kind'), r.get('key')),
                 rep.get('disposed') is True and rep.get('geometries') == st.get('geometries') and rep.get('materials') == st.get('materials')
                 and r.get('children') == 0 and r.get('isDisposed') is True and r.get('same') is True, r)
        else:
            want('dispose %s %s: clean' % (r.get('kind'), r.get('key')), rep.get('disposed') is True and r.get('same') is True and r.get('isDisposed') is True, r)
    want('dispose: idempotent & all disposed', disp.get('secondIdentical') is True and disp.get('allDisposed') is True, disp)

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
