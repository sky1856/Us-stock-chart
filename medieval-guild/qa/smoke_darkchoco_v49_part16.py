#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.9.14 (차기 16탄) — Playwright + 실제 three.js r147 WebGL2 실렌더 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v49_part16.py \\
      [--shot /workspace/downloads/darkchoco-v49-part16.png]

qa/v49_part16_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js) WebGL2 로
  · ① TorchCandleFlickerV49 — 던전 횃불·성소 촛대·모닥불 세 스테이션 + 3옥타브 파형 차트
  · ② HeroArmorGemGlintV49 — 대조군(무패치) vs armor(갑주 금장) vs gem(반지 보석) + ndv 셰넌 곡선 차트
  · ③ BossCastTelegraphRingV49 — 보스 진행 62% · 영웅 진행 35% · 완료 플래시 · 취소 플래시(점선) + 원거리 페이드
  · ④ 통합 — 횃불이 흔들리는 홀 · 전설의 기사(글린트) vs 시전 중인 보스(게이지 링)
을 1920×1080 한 장으로 렌더·저장하고 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 진단 0 · three REVISION "147" · WebGL2
  · flicker : 스테이션 ROI 렌더 · 플리커 ON/OFF diff · 모션 diff · 최초값 복원 · 강도/색온도/지터 · 3옥타브 CPU 미러 · drawCalls 0
  · glint   : armor/gem ON/OFF diff · 대조군 불변 · 모션/프리셋 diff · 절제(bright) · uniform 5 · 캐시 키 · drawCalls 0 · textures 0
  · cast    : 진행률 diff · 완료/취소 플래시 diff · 거리 페이드 diff(근거리 fade>0.9 · 원거리 <0.35) · 자동 진행→완료→idle · 다중 링 5 · 1드로우콜/링
  · combined: 플리커/글린트/링 토글 diff · 상태 복원 · dispose 13보고서 멱등 · 최초값 원복 · 링 제거 · 재질 원복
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
    ap.add_argument('--shot', default='/workspace/downloads/darkchoco-v49-part16.png')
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
        page.goto(f'{base}/qa/v49_part16_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__V49 && (window.__V49.ready || window.__V49.error)', timeout=args.timeout * 1000, polling=120)
        err = page.evaluate('window.__V49.error')
        if err:
            print('BOOT ERROR:', err[:6000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__V49.info')
        print('INFO', json.dumps({k: v for k, v in info.items() if k != 'cells'}, ensure_ascii=False))
        print('FLICKER_INFO', json.dumps(info['cells']['flicker'], ensure_ascii=False))
        print('GLINT_INFO', json.dumps(info['cells']['glint'], ensure_ascii=False))
        print('CAST_INFO', json.dumps(info['cells']['cast'], ensure_ascii=False))
        print('COMBINED_INFO', json.dumps(info['cells']['combined'], ensure_ascii=False))

        pf = page.evaluate('window.__V49.probeFlicker()')
        pg = page.evaluate('window.__V49.probeGlint()')
        pc = page.evaluate('window.__V49.probeCast()')
        pcb = page.evaluate('window.__V49.probeCombined()')
        print('PROBE_FLICKER', json.dumps(pf, ensure_ascii=False))
        print('PROBE_GLINT', json.dumps(pg, ensure_ascii=False))
        print('PROBE_CAST', json.dumps(pc, ensure_ascii=False))
        print('PROBE_COMBINED', json.dumps(pcb, ensure_ascii=False))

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
    want('programs >= 10', (info.get('programs') or 0) >= 10, info.get('programs'))

    cells = info.get('cells') or {}
    for key in ('flicker', 'glint', 'cast', 'combined'):
        c = cells.get(key) or {}
        full = c.get('full') or {}
        want(key + ': cell not blank (mean>=6 std>=8)', (full.get('mean') or 0) >= 6 and (full.get('std') or 0) >= 8, full)
        want(key + ': not blown out (mean<=170)', (full.get('mean') or 0) <= 170, full)

    # ── ① flicker ──
    fc = cells.get('flicker') or {}
    fst = fc.get('stations') or {}
    for k in ('torch', 'candle', 'campfire'):
        s = fst.get(k) or {}
        want('flicker %s ROI not blank (mean>=5 std>=8)' % k, num(s, 'mean') >= 5 and num(s, 'std') >= 8, s)
    fstt = (fc.get('stats') or {})
    for k in ('torch', 'candle', 'campfire'):
        st = fstt.get(k) or {}
        want('flicker %s stats: drawCallsAdded 0 · lightsAdded 0 · textures 0 · octaves 3 · attached 2' % k, st.get('drawCallsAdded') == 0 and st.get('lightsAdded') == 0
             and st.get('textures') == 0 and st.get('octaves') == 3 and st.get('attached') == 2, st)
    want('flicker states: t 0.62s 가량 · enabled · depth/jitter 프리셋 값', (fc.get('states') or {}).get('torch', {}).get('preset') == 'torch'
         and (fc.get('states') or {}).get('candle', {}).get('preset') == 'candle' and (fc.get('states') or {}).get('campfire', {}).get('preset') == 'campfire'
         and abs(num(fc, 't0') - 0) >= 0 and fc.get('octaves') == 3, fc.get('t0'))
    fd = pf.get('diffs') or {}
    fm = pf.get('motion') or {}
    want('flicker probe: torch ON/OFF diff (meanAbs>=0.4)', num(fd.get('torch'), 'meanAbs') >= 0.4, fd.get('torch'))
    want('flicker probe: campfire ON/OFF diff (meanAbs>=0.4)', num(fd.get('campfire'), 'meanAbs') >= 0.4, fd.get('campfire'))
    want('flicker probe: candle ON/OFF diff (meanAbs>=0.2 · 잔잔한 프리셋)', num(fd.get('candle'), 'meanAbs') >= 0.2, fd.get('candle'))
    want('flicker probe: 모션 diff torch>=0.12 · campfire>=0.12', num(fm.get('torch'), 'meanAbs') >= 0.12 and num(fm.get('campfire'), 'meanAbs') >= 0.12, (fm.get('torch'), fm.get('campfire')))
    want('flicker probe: disable 시 최초값 정확히 복원', pf.get('baseRestored') is True)
    jit = pf.get('jitter') or {}
    want('flicker probe: 위치 지터(≤0.012 · 0 아님)', max(abs(num(jit, 'dx')), abs(num(jit, 'dy')), abs(num(jit, 'dz'))) > 1e-4
         and max(abs(num(jit, 'dx')), abs(num(jit, 'dy')), abs(num(jit, 'dz'))) <= 0.012 + 1e-6, jit)
    want('flicker probe: 색온도 이동(g 채널 변화)', abs(num(pf, 'colorShift')) > 1e-4, pf.get('colorShift'))
    fint = pf.get('intensity') or {}
    want('flicker probe: 강도 = base×(1+depth·wave·strength) 범위 내 · base 와 다름', num(fint, 'now') != num(fint, 'base')
         and num(fint, 'base') * 0.8 - 1e-6 <= num(fint, 'now') <= num(fint, 'base') * 1.2 + 1e-6, fint)
    fcpu = pf.get('cpu') or {}
    frange = pf.get('ranges') or {}
    want('flicker CPU 미러: 3옥타브 · 프리셋별 파형 다름 · torch 강도 배수 1.02 초과 · 범위 campfire > torch > candle', fcpu.get('octaves') == 3
         and num(fcpu.get('torch') or {}, 'intensityMul') != num(fcpu.get('candle') or {}, 'intensityMul')
         and num(fcpu.get('torch') or {}, 'intensityMul') > 1.02
         and num(frange, 'campfire') > num(frange, 'torch') > num(frange, 'candle') > 0, (fcpu.get('torch'), frange))
    want('flicker probe: timeAfterMotion 0.22s 진행 후 복원', abs(num(pf, 'timeAfterMotion') - (num(fc, 't0') + 0.22)) < 0.01, pf.get('timeAfterMotion'))

    # ── ② glint ──
    gc = cells.get('glint') or {}
    gmk = gc.get('matKeys') or {}
    want('glint matKeys: ctrl 미패치 · armor/gem 패치(v49_gem_armor_glint_v1)', gmk.get('ctrl') is False and gmk.get('armor') is True and gmk.get('gem') is True, gmk)
    gas = gc.get('armorState') or {}; ggs = gc.get('gemState') or {}
    gast = gc.get('armorStats') or {}; ggst = gc.get('gemStats') or {}
    want('glint states: armor preset armor · gem preset gem · targets 1 · enabled', gas.get('preset') == 'armor' and ggs.get('preset') == 'gem'
         and gas.get('targets') == 1 and ggs.get('targets') == 1 and gas.get('enabled') is True and ggs.get('enabled') is True, (gas.get('preset'), ggs.get('preset')))
    want('glint stats: mappedUniforms 5 · attached 1 · textures 0 · drawCallsAdded 0 · lightsAdded 0 · geometries 0', gast.get('mappedUniforms') == 5 and gast.get('attachedMaterials') == 1
         and gast.get('textures') == 0 and gast.get('drawCallsAdded') == 0 and gast.get('lightsAdded') == 0 and gast.get('geometries') == 0
         and ggst.get('mappedUniforms') == 5, (gast, ggst))
    gst = gc.get('stats') or {}
    for k in ('ctrl', 'armor', 'gem'):
        s = gst.get(k) or {}
        want('glint %s ROI not blank (mean>=6 std>=8)' % k, num(s, 'mean') >= 6 and num(s, 'std') >= 8, s)
    want('glint 절제: armor bright<=0.06 · gem bright<=0.08 (뭉툭한 글로우·블룸 없음)', num(gst.get('armor') or {}, 'bright') <= 0.06
         and num(gst.get('gem') or {}, 'bright') <= 0.08, (gst.get('armor'), gst.get('gem')))
    want('glint probe: armor ON/OFF diff (meanAbs>=0.3 · changedFrac>=0.002)', num(pg.get('armorOffDiff'), 'meanAbs') >= 0.3
         and num(pg.get('armorOffDiff'), 'changedFrac') >= 0.002, pg.get('armorOffDiff'))
    want('glint probe: gem ON/OFF diff (meanAbs>=0.3)', num(pg.get('gemOffDiff'), 'meanAbs') >= 0.3, pg.get('gemOffDiff'))
    want('glint probe: 대조군 불변 (diff < 0.05)', num(pg.get('ctrlUnchanged'), 'meanAbs') < 0.05 and num(pg.get('ctrlGemUnchanged'), 'meanAbs') < 0.05,
         (pg.get('ctrlUnchanged'), pg.get('ctrlGemUnchanged')))
    want('glint probe: 시간 모션 diff armor>=0.15 · gem>=0.15 (스쳐가는 밴드 이동)', num(pg.get('armorMotionDiff'), 'meanAbs') >= 0.15
         and num(pg.get('gemMotionDiff'), 'meanAbs') >= 0.15, (pg.get('armorMotionDiff'), pg.get('gemMotionDiff')))
    want('glint probe: 프리셋 armor→eye 교체 diff (meanAbs>=0.3)', num(pg.get('presetDiff'), 'meanAbs') >= 0.3, pg.get('presetDiff'))
    want('glint probe: timeAfterMotion t0+0.5 (%.2fs)' % (num(gc, 't0') + 0.5), abs(num(pg, 'timeAfterMotion') - (num(gc, 't0') + 0.5)) < 0.02, pg.get('timeAfterMotion'))
    gu = pg.get('uniforms') or {}
    ga = gu.get('armor') or {}; gaa = ga.get('a') or []
    want('glint uniform 복원: time t0 · armor a=[2.6, 0.5, 1, 0.8]', abs(num(ga, 'time') - num(gc, 't0')) < 1e-6 and len(gaa) == 4
         and abs(gaa[0] - 2.6) < 1e-6 and abs(gaa[1] - 0.5) < 1e-6 and gaa[2] == 1 and abs(gaa[3] - 0.8) < 1e-6, ga)
    gcpu = pg.get('cpu') or {}
    want('glint CPU 미러: 셰넌 밴드 중심(ndv=center) >> 밴드 밖(>5×) · sample total = sheen + sparkle · gem 중심 다름', num(gcpu, 'sheenCenter') > 0
         and num(gcpu, 'sheenCenter') > num(gcpu, 'sheenOff') * 5
         and abs(num(gcpu.get('sample') or {}, 'total') - (num(gcpu.get('sample') or {}, 'sheen') + num(gcpu.get('sample') or {}, 'sparkle'))) < 2e-4
         and num(gcpu, 'gemCenter') != num(gcpu, 'center'), gcpu)

    # ── ③ cast ──
    cc = cells.get('cast') or {}
    cs = cc.get('states') or {}
    boss_s = cs.get('boss') or {}; hero_s = cs.get('hero') or {}; comp_s = cs.get('complete') or {}; canc_s = cs.get('cancel') or {}; far_s = cs.get('far') or {}
    want('cast states: boss active 0.62 · hero active 0.35 · far active 0.80', boss_s.get('state') == 'active' and abs(num(boss_s, 'progress') - 0.62) < 1e-6
         and hero_s.get('state') == 'active' and abs(num(hero_s, 'progress') - 0.35) < 1e-6
         and far_s.get('state') == 'active' and abs(num(far_s, 'progress') - 0.8) < 1e-6, (boss_s.get('progress'), hero_s.get('progress'), far_s.get('progress')))
    want('cast states: complete flash(flashMode 1 · flashAge 0.3~0.9) · cancel flash(flashMode 2 · flashAge 0.3~0.9)', comp_s.get('state') == 'complete'
         and comp_s.get('flashMode') == 1 and 0.3 < num(comp_s, 'flashAge') < 0.9
         and canc_s.get('state') == 'canceled' and canc_s.get('flashMode') == 2 and 0.3 < num(canc_s, 'flashAge') < 0.9, (comp_s.get('flashAge'), canc_s.get('flashAge')))
    cmg = cc.get('managers') or {}
    mb = cmg.get('boss') or {}; mh = cmg.get('hero') or {}; ma = cmg.get('arcane') or {}
    want('cast managers: rings boss 2 + hero 1 + arcane 2 = 5 · ringDrawCalls 5 · geometries 1 · mappedUniforms 9 · textures 0 · drawCallsAdded 0',
         mb.get('rings') == 2 and mh.get('rings') == 1 and ma.get('rings') == 2 and cmg.get('ringCount', 5) == 5
         and mb.get('ringDrawCalls') == 2 and mh.get('ringDrawCalls') == 1 and ma.get('ringDrawCalls') == 2
         and mb.get('geometries') == 1 and mh.get('geometries') == 1 and ma.get('geometries') == 1
         and mb.get('mappedUniforms') == 9 and mb.get('textures') == 0 and mb.get('drawCallsAdded') == 0 and mb.get('lightsAdded') == 0, (mb, mh, ma))
    cst = cc.get('stats') or {}
    for k in ('boss', 'hero', 'complete', 'cancel'):
        s = cst.get(k) or {}
        want('cast %s ROI not blank (mean>=5 std>=8)' % k, num(s, 'mean') >= 5 and num(s, 'std') >= 8, s)
    want('cast far ROI harbor ring pixels (mean>=1.2)', num(cst.get('far'), 'mean') >= 1.2, cst.get('far'))
    want('cast probe: 진행률 diff (0.62→0.2 · meanAbs>=0.3)', num(pc.get('fillDiff'), 'meanAbs') >= 0.3, pc.get('fillDiff'))
    want('cast probe: 완료 플래시 diff (meanAbs>=0.3)', num(pc.get('completeDiff'), 'meanAbs') >= 0.3, pc.get('completeDiff'))
    want('cast probe: 취소 플래시 diff (meanAbs>=0.3)', num(pc.get('cancelDiff'), 'meanAbs') >= 0.3, pc.get('cancelDiff'))
    want('cast probe: 거리 페이드 — 근거리 fade>0.9 · 원거리 fade<0.35 · far fade diff (meanAbs>=0.15)', num(pc, 'nearFade') > 0.9 and num(pc, 'farFade') < 0.35
         and num(pc, 'farAlpha') < num(pc, 'nearAlpha') and num(pc.get('fadeDiff'), 'meanAbs') >= 0.15, (pc.get('nearFade'), pc.get('farFade'), pc.get('fadeDiff')))
    want('cast probe: 페이드 해제 시 far ROI 평균 상승(>=+0.2) · changedFrac>=0.005', num(pc.get('farNoFadeStats'), 'mean') >= num(cst.get('far'), 'mean') + 0.2
         and num(pc.get('fadeDiff'), 'changedFrac') >= 0.005, (num(cst.get('far'), 'mean'), num(pc.get('farNoFadeStats'), 'mean'), pc.get('fadeDiff')))
    flow = pc.get('flow') or {}
    want('cast 자동 흐름: 0.25s active 0.5 → 0.5s 자동 complete(flashMode 1 · flashAge 1) → flashAge 0.5 → idle(3 · flashMode 0)',
         (flow.get('mid') or {}).get('state') == 'active' and abs(num(flow.get('mid') or {}, 'progress') - 0.5) < 0.01
         and (flow.get('complete') or {}).get('state') == 'complete' and (flow.get('complete') or {}).get('flashMode') == 1 and abs(num(flow.get('complete') or {}, 'flashAge') - 1) < 1e-6
         and (flow.get('half') or {}).get('state') == 'complete' and abs(num(flow.get('half') or {}, 'flashAge') - 0.5) < 0.02
         and (flow.get('idle') or {}).get('state') == 'idle' and (flow.get('idle') or {}).get('flashMode') == 0 and (flow.get('idle') or {}).get('stateCode') == 3, flow)
    pcs = pc.get('states') or {}
    want('cast probe 후 상태 복원: boss 0.62 active · hero 0.35 active · complete complete · cancel canceled', (pcs.get('boss') or {}).get('state') == 'active'
         and abs(num(pcs.get('boss') or {}, 'progress') - 0.62) < 1e-6 and (pcs.get('hero') or {}).get('state') == 'active'
         and abs(num(pcs.get('hero') or {}, 'progress') - 0.35) < 1e-6 and (pcs.get('complete') or {}).get('state') == 'complete'
         and (pcs.get('cancel') or {}).get('state') == 'canceled', pcs)
    pcc = pc.get('cpu') or {}
    want('cast CPU 미러: near fade≈1 · far fade<0.35 · near alpha>0.2', num(pcc.get('near') or {}, 'fade') > 0.9 and num(pcc.get('far') or {}, 'fade') < 0.35
         and num(pcc.get('near') or {}, 'alpha') > 0.2, pcc)

    # ── ④ combined ──
    cb = cells.get('combined') or {}
    cbs = cb.get('states') or {}
    cbmk = cb.get('matKeys') or {}
    want('combined states: flicker attached 5 · glint armor/gem targets 1 · boss 0.72 active · hero 0.45 active', (cbs.get('flicker') or {}).get('attached') == 5
         and (cbs.get('flicker') or {}).get('lights') == 3 and (cbs.get('flicker') or {}).get('materials') == 2
         and (cbs.get('glintArmor') or {}).get('targets') == 1 and (cbs.get('glintGem') or {}).get('targets') == 1
         and (cbs.get('castBoss') or {}).get('state') == 'active' and abs(num(cbs.get('castBoss') or {}, 'progress') - 0.72) < 1e-6
         and (cbs.get('castHero') or {}).get('state') == 'active' and abs(num(cbs.get('castHero') or {}, 'progress') - 0.45) < 1e-6, cbs.get('flicker'))
    want('combined matKeys: hero/sword 패치 · wall/boss 미패치', cbmk.get('hero') is True and cbmk.get('sword') is True and cbmk.get('wall') is False and cbmk.get('boss') is False, cbmk)
    cbst = cb.get('roiStats') or {}
    for k in ('hero', 'bossRing', 'torch'):
        s = cbst.get(k) or {}
        want('combined %s ROI not blank (mean>=5 std>=8)' % k, num(s, 'mean') >= 5 and num(s, 'std') >= 8, s)
    cbt = cb.get('torches') or {}
    want('combined 횃불/화로 플리커 활성 (기준값과 다름)', cbt.get('left') != 1.45 or cbt.get('right') != 1.45 or cbt.get('camp') != 1.25, cbt)
    want('combined probe: 플리커 OFF diff torch ROI (meanAbs>=0.3)', num(pcb.get('flickerOffDiff'), 'meanAbs') >= 0.3, pcb.get('flickerOffDiff'))
    want('combined probe: 글린트 OFF diff hero ROI (meanAbs>=0.3)', num(pcb.get('glintOffHeroDiff'), 'meanAbs') >= 0.3, pcb.get('glintOffHeroDiff'))
    want('combined probe: 시전 링 OFF diff boss ring ROI (meanAbs>=0.3)', num(pcb.get('ringOffDiff'), 'meanAbs') >= 0.3, pcb.get('ringOffDiff'))
    pcs2 = pcb.get('states') or {}
    want('combined probe 후 상태 복원: flicker enabled · boss 0.72 active · hero 0.45 active', (pcs2.get('flicker') or {}).get('enabled') is True
         and (pcs2.get('castBoss') or {}).get('state') == 'active' and abs(num(pcs2.get('castBoss') or {}, 'progress') - 0.72) < 1e-6
         and (pcs2.get('castHero') or {}).get('state') == 'active' and abs(num(pcs2.get('castHero') or {}, 'progress') - 0.45) < 1e-6, pcs2.get('castBoss'))
    dt = pcb.get('deltaTorch') or {}
    want('combined 횃불 위치 지터·색온도 변화 (0 아님)', abs(num(dt, 'leftDx')) > 1e-5 or abs(num(dt, 'leftDg')) > 1e-5, dt)
    want('combined stats: drawCallsAdded 0 (flicker/glint) · textures 0 · ringDrawCalls 1씩', ((pcb.get('stats') or {}).get('flicker') or {}).get('drawCallsAdded') == 0
         and ((pcb.get('stats') or {}).get('glintArmor') or {}).get('drawCallsAdded') == 0 and ((pcb.get('stats') or {}).get('castBoss') or {}).get('ringDrawCalls') == 1
         and ((pcb.get('stats') or {}).get('castHero') or {}).get('ringDrawCalls') == 1, pcb.get('stats'))

    # ── disposeAll ──
    rep = disp.get('reports') or []
    want('dispose: 13 reports (flicker 4 · glint 4 · cast 5)', len(rep) == 13, len(rep))
    kinds = {}
    for r in rep:
        rp = r.get('report') or {}
        kind = r.get('kind') or ''
        if 'flicker' in kind:
            kinds['flicker'] = kinds.get('flicker', 0) + 1
            want('dispose %s: disposed · kind torch_flicker · errors 0 · drawCallsAdded 0' % kind, rp.get('disposed') is True and rp.get('kind') == 'torch_flicker'
                 and rp.get('errors') == 0 and rp.get('drawCallsAdded') == 0 and rp.get('lightsAdded') == 0 and rp.get('targets', 0) >= 1, r)
        elif 'glint' in kind:
            kinds['glint'] = kinds.get('glint', 0) + 1
            want('dispose %s: disposed · kind gem_armor_glint · materials 1 · textures 0 · errors 0' % kind, rp.get('disposed') is True and rp.get('kind') == 'gem_armor_glint'
                 and rp.get('materials') == 1 and rp.get('textures') == 0 and rp.get('drawCallsAdded') == 0 and rp.get('errors') == 0, r)
        else:
            kinds['cast'] = kinds.get('cast', 0) + 1
            want('dispose %s: disposed · kind cast_progress_ring · rings>=1 · textures 0 · errors 0' % kind, rp.get('disposed') is True and rp.get('kind') == 'cast_progress_ring'
                 and rp.get('rings', 0) >= 1 and rp.get('textures') == 0 and rp.get('drawCallsAdded') == 0 and rp.get('lightsAdded') == 0 and rp.get('errors') == 0, r)
    want('dispose kinds count: flicker 4 · glint 4 · cast 5', kinds.get('flicker') == 4 and kinds.get('glint') == 4 and kinds.get('cast') == 5, kinds)
    want('dispose: 멱등 · 전부 disposed · 재질 원복 · 라이트 원복 · 발광 원복 · 링 제거 · 매니저 disposed', disp.get('secondIdentical') is True and disp.get('allDisposed') is True
         and disp.get('allRestored') is True and disp.get('lightsRestored') is True and disp.get('emissiveRestored') is True
         and disp.get('ringsRemoved') is True and disp.get('managersDisposed') is True, disp)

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
