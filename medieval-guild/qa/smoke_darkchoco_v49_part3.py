#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.9 3탄 — Playwright + 실제 three.js r147 WebGL2 실렌더 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v49_part3.py \
      [--shot /workspace/downloads/darkchoco-v49-part3.png]

qa/v49_part3_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js) WebGL2 로
  · ① DestructiblePropsV49 — 파괴 전 / 보스 돌진 파괴·파편 비산 / 가라앉기 (3셀)
  · ② RainRipplesLightningV49 — 비 프리셋 빗물 리플·웅덩이 / 폭풍 2단 펄스 번개 (2셀)
  · ③ SweptProjectileV49 — 고속 화염구·비전탄·화살 스윕 히트 + 풀링 리본 트레일 (1셀)
을 1920×1080 한 장으로 렌더·저장하고 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 진단 0 · three REVISION "147" · WebGL2
  · 셀 비공백/채도 · 파괴 전→파괴→가라앉기 픽셀 차 · 파편 평균 높이 하강 · 인스턴스 유한
  · 리플 모션 차 · 리플 on/off 차 · 웅덩이 on/off 차 · 1드로우콜
  · 번개 2단 펄스(피크1 → 골 → 피크2) · DirectionalLight 증폭/원복 · 하늘 번개 픽셀 증가
  · 스윕 한 프레임 3캡슐 히트 · 히트 이벤트 재사용 · 리본 트레일 on/off 픽셀 차 · NaN 0
  · disposeAll: 7핸들 각 1회 해제·멱등·group 분리·조명 원복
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
    ap.add_argument('--shot', default='/workspace/downloads/darkchoco-v49-part3.png')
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
        page.goto(f'{base}/qa/v49_part3_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__V49 && (window.__V49.ready || window.__V49.error)', timeout=args.timeout * 1000, polling=120)
        err = page.evaluate('window.__V49.error')
        if err:
            print('BOOT ERROR:', err[:5000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__V49.info')
        print('INFO', json.dumps(info, ensure_ascii=False))
        pd = page.evaluate('window.__V49.probeDestruction()')
        print('DESTRUCTION', json.dumps(pd, ensure_ascii=False))
        pr = page.evaluate('window.__V49.probeRipples()')
        print('RIPPLES', json.dumps(pr, ensure_ascii=False))
        pl = page.evaluate('window.__V49.probeLightning()')
        print('LIGHTNING', json.dumps(pl, ensure_ascii=False))
        ps = page.evaluate('window.__V49.probeSweep()')
        print('SWEEP', json.dumps(ps, ensure_ascii=False))
        if args.shot:
            os.makedirs(os.path.dirname(os.path.abspath(args.shot)), exist_ok=True)
            page.evaluate('window.__V49.freeze = true')
            page.evaluate('window.__V49.renderAt(2.35)')
            page.screenshot(path=args.shot, timeout=120000)
            print('SHOT', args.shot, os.path.getsize(args.shot))
        disp = page.evaluate('window.__V49.disposeAll()')
        print('DISPOSE', json.dumps(disp, ensure_ascii=False))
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
    for key in ('destruct_before', 'destruct_break', 'destruct_sink', 'ripple_rain', 'lightning_storm', 'sweep_fireball'):
        c = cells.get(key) or {}
        full = c.get('full') or {}
        roi = c.get('roi') or {}
        want(key + ': not blank (mean>=6 std>=8)', (full.get('mean') or 0) >= 6 and (full.get('std') or 0) >= 8, full)
        want(key + ': not blown out (mean<=150)', (full.get('mean') or 0) <= 150, full)
        want(key + ': ROI visible (mean>=6 std>=8)', (roi.get('mean') or 0) >= 6 and (roi.get('std') or 0) >= 8, roi)

    # ── ① 파괴 물리 ──
    db = (cells.get('destruct_before') or {}).get('destruct') or {}
    dk = (cells.get('destruct_break') or {}).get('destruct') or {}
    ds = (cells.get('destruct_sink') or {}).get('destruct') or {}
    sb = db.get('stats') or {}
    sk = dk.get('stats') or {}
    ss = ds.get('stats') or {}
    want('destruct before: 8 intact · 0 broken · 0 fragments', sb.get('intact') == 8 and sb.get('broken') == 0 and sb.get('activeFragments') == 0, sb)
    want('destruct before: intact instance matrix visible (pillar scale)', (db.get('intactMatrix') or 0) > 0.5, db.get('intactMatrix'))
    want('destruct before: fragment mesh 1 drawcall', sb.get('fragmentDrawCalls') == 1 and sb.get('fragmentMeshCount') == 160, sb)
    want('destruct break: all 8 broken', sk.get('broken') == 8 and sk.get('intact') == 0, sk)
    want('destruct break: 5~10 fragments per prop (40..80 spawned)', 40 <= (sk.get('spawned') or 0) <= 80, sk.get('spawned'))
    want('destruct break: fragments airborne mid-flight', (sk.get('flying') or 0) >= 40 and (sk.get('activeFragments') or 0) == sk.get('flying'), sk)
    want('destruct break: fragment mesh 1 drawcall · intact drawcalls 0', sk.get('fragmentDrawCalls') == 1 and sk.get('intactDrawCalls') == 0, sk)
    want('destruct sink: fragments sinking / settling', ss.get('broken') == 8 and ((ss.get('sinking') or 0) > 0 or (ss.get('activeFragments') or 0) < (sk.get('activeFragments') or 0)), ss)
    want('destruct sink: avg fragment height lowered vs break', ((dk.get('frag') or {}).get('avgY') or 9) - ((ds.get('frag') or {}).get('avgY') or 0) >= 0.25, ((dk.get('frag') or {}).get('avgY'), (ds.get('frag') or {}).get('avgY')))
    want('destruct sink: some fragments still visible (mid-sink)', (ds.get('frag') or {}).get('visible', 0) > 0, ds.get('frag'))
    want('destruct: instances finite', pd.get('finite') is True)
    want('destruct: before vs break pixels change (meanAbs>=1.0)', ((pd.get('beforeVsBreak') or {}).get('meanAbs') or 0) >= 1.0 and ((pd.get('beforeVsBreak') or {}).get('changedFrac') or 0) >= 0.02, pd.get('beforeVsBreak'))
    want('destruct: break vs sink pixels change (meanAbs>=0.15)', ((pd.get('breakVsSink') or {}).get('meanAbs') or 0) >= 0.15, pd.get('breakVsSink'))

    # ── ② 빗물 리플 ──
    rcell = cells.get('ripple_rain') or {}
    rp = rcell.get('ripple') or {}
    rs = rp.get('stats') or {}
    rm = rp.get('material') or {}
    ru = rp.get('uniforms') or {}
    want('ripple: 1 drawcall · 1 geometry · 1 material · sky off', rs.get('drawCalls') == 1 and rs.get('geometries') == 1 and rs.get('materials') == 1 and rp.get('sky') is False, rs)
    want('ripple: material transparent/NormalBlending/depthWrite false/polygonOffset', rm.get('transparent') is True and rm.get('depthWrite') is False and rm.get('blendingNormal') is True and rm.get('polygonOffset') is True and rm.get('shader') is True, rm)
    want('ripple: shader sources match module', rp.get('shadersMatch') is True)
    want('ripple: rain preset applied (0.88 / 1.0 / 0.86 / 0.56)', abs((ru.get('rippleOpacity') or 0) - 0.88) < 1e-6 and abs((ru.get('rippleRate') or 0) - 1.0) < 1e-6 and abs((ru.get('wetness') or 0) - 0.86) < 1e-6 and abs((ru.get('puddle') or 0) - 0.56) < 1e-6, ru)
    want('ripple: weather key rain', rp.get('weather') == 'rain')
    want('ripple: rings animate over time (meanAbs>=0.5 changedFrac>=0.02)', ((pr.get('motion') or {}).get('meanAbs') or 0) >= 0.5 and ((pr.get('motion') or {}).get('changedFrac') or 0) >= 0.02, pr.get('motion'))
    want('ripple: on/off visible (meanAbs>=0.5)', ((pr.get('rippleToggle') or {}).get('meanAbs') or 0) >= 0.5, pr.get('rippleToggle'))
    want('ripple: puddle mask visible (meanAbs>=0.15)', ((pr.get('puddleToggle') or {}).get('meanAbs') or 0) >= 0.15, pr.get('puddleToggle'))
    want('ripple: uniforms restored after probes', abs((pr.get('uniformsAfterRestore') or {}).get('op', -1) - 0.88) < 1e-6, pr.get('uniformsAfterRestore'))

    # ── ② 폭풍 번개 ──
    lcell = cells.get('lightning_storm') or {}
    le = lcell.get('lightning') or {}
    ls = le.get('stats') or {}
    lsky = le.get('sky') or {}
    p1 = pl.get('peak1') or {}
    vv = pl.get('valley') or {}
    p2 = pl.get('peak2') or {}
    want('lightning: sky dome + ground 2 drawcalls', ls.get('drawCalls') == 2 and lsky.get('shader') is True and lsky.get('backSide') is True and lsky.get('depthWrite') is False, ls)
    want('lightning: sky shader sources match module', lsky.get('shadersMatch') is True)
    want('lightning: storm preset applied', le.get('weather') == 'storm')
    want('lightning: peak1 flash >= 0.85 · bolt >= 0.8', (p1.get('flash') or 0) >= 0.85 and (p1.get('bolt') or 0) >= 0.8, p1)
    want('lightning: peak1 uniforms > 0.85', (p1.get('uniformFlash') or 0) > 0.85 and (p1.get('uniformBolt') or 0) > 0.8, p1)
    base_light = pl.get('baseLight') or 0
    want('lightning: DirectionalLight boosted at peak1 (>= base*(1+0.85*6))', (p1.get('light') or 0) >= base_light * (1 + 0.85 * 6.0), (base_light, p1.get('light')))
    want('lightning: valley flash <= 0.35', (vv.get('flash') or 9) <= 0.35, vv)
    want('lightning: second pulse peak2 >= 0.6 and >= valley*2', (p2.get('flash') or 0) >= 0.6 and (p2.get('flash') or 0) >= (vv.get('flash') or 0) * 2.0, (vv, p2))
    want('lightning: light dims at valley & re-boosts at peak2', (vv.get('light') or 0) < (p1.get('light') or 0) and (p2.get('light') or 0) > (vv.get('light') or 0), (vv.get('light'), p2.get('light')))
    want('lightning: pixels change at peak vs base (meanAbs>=3)', ((pl.get('baseVsPeak1') or {}).get('meanAbs') or 0) >= 3.0, pl.get('baseVsPeak1'))
    want('lightning: valley diff smaller than peak diff', ((pl.get('baseVsValley') or {}).get('meanAbs') or 99) < ((pl.get('baseVsPeak1') or {}).get('meanAbs') or 0), (pl.get('baseVsValley'), pl.get('baseVsPeak1')))
    want('lightning: sky white/bright pixels increase at peak', (pl.get('skyWhiteDelta') or 0) >= 0.001 or (pl.get('skyBrightDelta') or 0) >= 0.005, (pl.get('skyWhiteDelta'), pl.get('skyBrightDelta')))
    want('lightning: 3 strikes observed (base + peak1 + valley + peak2)', (pl.get('flashCount') or 0) >= 3, pl.get('flashCount'))

    # ── ③ 투사체 스윕 ──
    scell = cells.get('sweep_fireball') or {}
    se = scell.get('sweep') or {}
    ssx = se.get('stats') or {}
    sm = se.get('material') or {}
    want('sweep cell: ribbon trails built & 1 drawcall', (ssx.get('trailQuads') or 0) > 0 and ssx.get('drawCalls') == 1 and se.get('meshVisible') is True, ssx)
    want('sweep cell: drawRange matches trail vertices', se.get('drawRange') == ssx.get('trailVertices') and (se.get('drawRange') or 0) > 0, (se.get('drawRange'), ssx.get('trailVertices')))
    want('sweep cell: trail material additive/transparent/depthWrite false', sm.get('additive') is True and sm.get('depthWrite') is False and sm.get('transparent') is True and sm.get('shadersMatch') is True, sm)
    want('sweep cell: hits recorded on capsules (>=6 events)', (ssx.get('hits') or 0) >= 6 and len(se.get('events') or []) == ssx.get('hits'), (ssx.get('hits'), len(se.get('events') or [])))
    want('sweep cell: all hit events have capsule meta', all((e.get('target') or '').startswith('skeleton-') for e in (se.get('events') or [])), se.get('events'))
    want('sweep probe: one 15m frame hits 3 capsules', ps.get('hitCount') == 3 and [h.get('target') for h in (ps.get('hits') or [])] == ['probe-1', 'probe-2', 'probe-3'], ps.get('hits'))
    want('sweep probe: hit x on capsule surfaces (0.35 / 2.85 / 5.35)', all(abs((h.get('x') or 0) - ex) < 0.02 for h, ex in zip((ps.get('hits') or []), [0.35, 2.85, 5.35])), ps.get('hits'))
    want('sweep probe: hit event object reused (zero-alloc)', ps.get('eventReused') is True)
    want('sweep probe: 3 hits counted · projectile alive with pierce 0', ((ps.get('probeStats') or {}).get('hits') == 3) and ((ps.get('probeStats') or {}).get('activeProjectiles') == 1), ps.get('probeStats'))
    want('sweep probe: trail visible & quads > 0', ((ps.get('probeStats') or {}).get('trailQuads') or 0) > 0, ps.get('probeStats'))
    want('sweep: trail on/off pixel diff (meanAbs>=0.25)', ((ps.get('trailDiff') or {}).get('meanAbs') or 0) >= 0.25, ps.get('trailDiff'))

    # ── disposeAll ──
    reports = disp.get('reports') or []
    want('dispose: 7 reports', len(reports) == 7, len(reports))
    for r in reports:
        rep = r.get('report') or {}
        kind = r.get('kind')
        if kind == 'destructible_props':
            want('dispose %s %s: 5 geo/5 mat · group empty · detached' % (kind, r.get('key')),
                 rep.get('disposed') is True and rep.get('geometries') == 5 and rep.get('materials') == 5
                 and rep.get('removedFromParent') is True and r.get('children') == 0 and r.get('groupDetached') is True
                 and r.get('isDisposed') is True and r.get('same') is True, r)
        elif kind == 'rain_ripples_lightning':
            exp_geo = 2 if r.get('key') == 'storm' else 1
            want('dispose %s %s: %d geo/%d mat · light restored · detached' % (kind, r.get('key'), exp_geo, exp_geo),
                 rep.get('disposed') is True and rep.get('geometries') == exp_geo and rep.get('materials') == exp_geo
                 and rep.get('removedFromParent') is True and rep.get('lightRestored') is True and r.get('children') == 0
                 and r.get('groupDetached') is True and r.get('isDisposed') is True and r.get('same') is True
                 and abs((r.get('lightIntensity') or 0) - (r.get('lightBaseIntensity') or 0)) < 1e-9, r)
        else:
            want('dispose %s %s: 1 geo/1 mat · detached · idempotent' % (kind, r.get('key')),
                 rep.get('disposed') is True and rep.get('geometries') == 1 and rep.get('materials') == 1
                 and r.get('children') == 0 and r.get('groupDetached') is True and r.get('isDisposed') is True and r.get('same') is True, r)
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
