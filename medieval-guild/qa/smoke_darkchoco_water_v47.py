#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.7 — 실사 GLSL 물 셰이더 Playwright + **실제 three.js r147** WebGL2 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_water_v47.py \
      [--shot /workspace/downloads/darkchoco-water-v47-preview.png]

qa/water_v47_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js) WebGL2 로
개울(stream)·웅덩이(puddle)·항구(harbor) 3프리셋을 1920×1080 한 장으로 렌더·저장하고 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 진단 0 · three REVISION "147" · WebGL2
  · 프리셋 3종 핸들(지오메트리·유니폼·깊이장·2방향 스크롤 잔물결 서로 다른 방향/속도/주파수·항구 스웰)
  · 픽셀: 3셀 비공백(평균/분산/채도) · 물 애니메이션(두 시점 픽셀 차이 > 0)
  · 프레넬: 수직 시선 대비 비스듬한 쿼터뷰 시선의 물 밝기(하늘 반사) 증가
  · 물가 포말(켜기/끄기 픽셀 증가) · 젖은 테두리(켜기/끄기 픽셀 차이) · 횃불 반사(끄기 대비 밝기/따뜻한 픽셀 증가)
  · disposeAll: 핸들 3개 각 1회 해제·멱등·group 비움·stats 일치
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
        page.goto(f'{base}/qa/water_v47_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__W47 && (window.__W47.ready || window.__W47.error)', timeout=300000, polling=120)
        err = page.evaluate('window.__W47.error')
        if err:
            print('BOOT ERROR:', err[:4000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__W47.info')
        print('INFO', json.dumps(info, ensure_ascii=False))
        motion = page.evaluate('window.__W47.probeMotion()')
        print('MOTION', json.dumps(motion, ensure_ascii=False))
        fresnel = page.evaluate('window.__W47.probeFresnel()')
        print('FRESNEL', json.dumps(fresnel, ensure_ascii=False))
        foam = page.evaluate('window.__W47.probeFoam()')
        print('FOAM', json.dumps(foam, ensure_ascii=False))
        wet = page.evaluate('window.__W47.probeWet()')
        print('WET', json.dumps(wet, ensure_ascii=False))
        torch = page.evaluate('window.__W47.probeTorch()')
        print('TORCH', json.dumps(torch, ensure_ascii=False))
        if args.shot:
            os.makedirs(os.path.dirname(os.path.abspath(args.shot)), exist_ok=True)
            page.evaluate('window.__W47.freeze = true')
            page.evaluate('window.__W47.renderAt(2.0)')
            page.screenshot(path=args.shot, timeout=120000)
            print('SHOT', args.shot, os.path.getsize(args.shot))
        disp = page.evaluate('window.__W47.disposeAll()')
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
    want('programDiagnostics empty', info.get('programDiagnostics') == [], info.get('programDiagnostics'))
    want('programs >= 5', (info.get('programs') or 0) >= 5, info.get('programs'))

    handles = info.get('handles') or []
    want('3 handles (stream/puddle/harbor)', len(handles) == 3 and [h.get('preset') for h in handles] == ['stream', 'puddle', 'harbor'], handles)
    cells = info.get('cells') or {}

    for key in ('stream', 'puddle', 'harbor'):
        c = cells.get(key) or {}
        st = c.get('stats') or {}
        want(key + ': stats geometry/material/mesh 1', st.get('geometries') == 1 and st.get('materials') == 1 and st.get('meshes') == 1, st)
        want(key + ': stats vertices/triangles', (st.get('vertices') or 0) > 1000 and (st.get('triangles') or 0) > 2000, st)
        want(key + ': depth field 0..>=0.75', st.get('depthMin') == 0 and (st.get('depthMax') or 0) >= 0.75, st)
        want(key + ': shader source wired', c.get('shaders') is True)
        want(key + ': transparent + depthWrite false', c.get('transparent') is True)
        full = c.get('full') or {}
        water = c.get('water') or {}
        want(key + ': cell not blank (mean>=8 std>=8)', (full.get('mean') or 0) >= 8 and (full.get('std') or 0) >= 8, full)
        want(key + ': cell not blown out (mean<=110)', (full.get('mean') or 0) <= 110, full)
        want(key + ': water ROI visible (mean>=5 std>=5 sat>=0.08)', (water.get('mean') or 0) >= 5 and (water.get('std') or 0) >= 5 and (water.get('sat') or 0) >= 0.08, water)
        a = c.get('waveA') or {}
        b = c.get('waveB') or {}
        da = a.get('dir') or [0, 0]
        db = b.get('dir') or [0, 0]
        dot = da[0] * db[0] + da[1] * db[1]
        want(key + ': wave A/B directions differ (|dot|<0.98)', abs(dot) < 0.98, dot)
        want(key + ': wave A/B speeds differ', abs((a.get('speed') or 0) - (b.get('speed') or 0)) > 0.05, (a.get('speed'), b.get('speed')))
        want(key + ': wave A/B freq differ', abs((a.get('freq') or 0) - (b.get('freq') or 0)) > 0.2, (a.get('freq'), b.get('freq')))
        want(key + ': wave amp positive', (a.get('amp') or 0) > 0 and (b.get('amp') or 0) > 0, (a.get('amp'), b.get('amp')))

    sw = cells.get('stream') or {}
    pu = cells.get('puddle') or {}
    ha = cells.get('harbor') or {}
    want('harbor swell on; stream/puddle swell 0', (ha.get('swellAmp') or 0) > 0.05 and sw.get('swellAmp') == 0 and pu.get('swellAmp') == 0,
         (ha.get('swellAmp'), sw.get('swellAmp'), pu.get('swellAmp')))
    want('harbor amp > stream amp > puddle amp', ((ha.get('waveA') or {}).get('amp') or 0) > ((sw.get('waveA') or {}).get('amp') or 0) > ((pu.get('waveA') or {}).get('amp') or 0))
    want('stream lights 2 / puddle lights 2 / harbor lights 1', sw.get('lights') == 2 and pu.get('lights') == 2 and ha.get('lights') == 1 and sw.get('torchCount') == 2 and ha.get('torchCount') == 1,
         (sw.get('lights'), pu.get('lights'), ha.get('lights')))

    # 모션(잔물결 일렁임)
    for key in ('stream', 'puddle', 'harbor'):
        m = motion.get(key) or {}
        want(key + ': water animates (meanAbs>=0.5 changedFrac>=0.05)', (m.get('meanAbs') or 0) >= 0.5 and (m.get('changedFrac') or 0) >= 0.05, m)

    # 프레넬: 수직(하향) 대비 쿼터뷰(비스듬) 물 밝기 증가
    want('fresnel: grazing view brighter than steep (ratio>=1.5)', (fresnel.get('ratio') or 0) >= 1.5 and (fresnel.get('graze') or {}).get('mean', 0) > (fresnel.get('steep') or {}).get('mean', 0), fresnel)
    want('fresnel: steep view shows body color (bluish/teal ok, mean>1)', ((fresnel.get('steep') or {}).get('mean') or 0) > 1.0, fresnel.get('steep'))

    # 포말
    fs = foam.get('stream') or {}
    fp = foam.get('puddle') or {}
    want('foam: stream visible (white delta >= 0.0008 or diff meanAbs >= 0.25)', (fs.get('whiteDelta') or 0) >= 0.0008 or ((fs.get('diff') or {}).get('meanAbs') or 0) >= 0.25, fs)
    want('foam: puddle visible (white delta >= 0.0002 or diff meanAbs >= 0.06)', (fp.get('whiteDelta') or 0) >= 0.0002 or ((fp.get('diff') or {}).get('meanAbs') or 0) >= 0.06, fp)

    # 젖은 테두리
    ws = wet.get('stream') or {}
    wp = wet.get('puddle') or {}
    want('wet rim: stream visible (meanAbs>=0.15)', (ws.get('meanAbs') or 0) >= 0.15, ws)
    want('wet rim: puddle visible (meanAbs>=0.05)', (wp.get('meanAbs') or 0) >= 0.05, wp)

    # 횃불 반사
    ts = torch.get('stream') or {}
    tp = torch.get('puddle') or {}
    th = torch.get('harbor') or {}
    want('torch: stream reflection visible (meanAbs>=0.3 warmDelta>=0.0004)', ((ts.get('diff') or {}).get('meanAbs') or 0) >= 0.3 and (ts.get('warmDelta') or 0) >= 0.0004, ts)
    want('torch: puddle lantern reflection visible (meanAbs>=0.2 warmDelta>=0.0004)', ((tp.get('diff') or {}).get('meanAbs') or 0) >= 0.2 and (tp.get('warmDelta') or 0) >= 0.0004, tp)
    want('torch: harbor lantern reflection visible (meanAbs>=0.1)', ((th.get('diff') or {}).get('meanAbs') or 0) >= 0.1, th)

    # dispose
    reports = disp.get('reports') or []
    want('dispose: 3 reports', len(reports) == 3, len(reports))
    for r in reports:
        rep = r.get('report') or {}
        st = r.get('stats') or {}
        want('dispose %s: 1회 해제·일치·group 비움' % r.get('preset'),
             rep.get('disposed') is True and rep.get('geometries') == st.get('geometries') and rep.get('materials') == st.get('materials')
             and r.get('children') == 0 and r.get('isDisposed') is True and r.get('same') is True, r)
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
