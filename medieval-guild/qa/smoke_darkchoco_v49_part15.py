#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.9.13 (차기 15탄) — Playwright + 실제 three.js r147 WebGL2 실렌더 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v49_part15.py \\
      [--shot /workspace/downloads/darkchoco-v49-part15.png]

qa/v49_part15_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js) WebGL2 로
  · ① DarkChocoWeatherCycleV49 — 한 장면을 day/dusk/night/storm 2×2 분할 렌더 + 크로스페이드/자동순환 CPU 미러
  · ② CharacterBuffAuraRimV49 — 대조군(무오라) vs legendary(금빛) vs enrage(진홍) 프레넬 실루엣 + 발밑 룬 링
  · ③ MobileShaderPrewarmV49 — 10개 스킬 셰이더 budgetMs 4ms 4프레임 분산 프리워밍 + 차트
  · ④ 통합 — 폭풍우 환경 + 전설의 기사(프레넬 오라 + 룬 링)
을 1920×1080 한 장으로 렌더·저장하고 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 진단 0 · three REVISION "147" · WebGL2
  · weather : 4상태 solo 렌더 통계(낮>밤 · 노을 따뜻함 · 폭풍우 어두움) · day/night·day/storm diff · 크로스페이드 blend 0.5 · 자동순환 CPU · applyTo 발광 가중치/노출
  · aura    : 림 OFF diff · 링 OFF diff · 대조군 불변 · 회전 모션 diff · 프리셋 교체 diff · 재질 패치 마커 · 절제(과노출 없음)
  · prewarm : CPU plan 일치 · 결정론(mock 재실행 동일) · 10잡 4프레임 · 예산 준수 · programs 증가 · 실측 · fail-closed 격리
  · combined: 림/링/날씨 토글 diff · 상태 복원 · dispose 6보고서 멱등 · 재질 원복 · 링 제거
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
    ap.add_argument('--shot', default='/workspace/downloads/darkchoco-v49-part15.png')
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
        page.goto(f'{base}/qa/v49_part15_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__V49 && (window.__V49.ready || window.__V49.error)', timeout=args.timeout * 1000, polling=120)
        err = page.evaluate('window.__V49.error')
        if err:
            print('BOOT ERROR:', err[:6000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__V49.info')
        print('INFO', json.dumps({k: v for k, v in info.items() if k != 'cells'}, ensure_ascii=False))
        print('WEATHER_INFO', json.dumps({
            'quads': info['cells']['weather']['quads'], 'state': info['cells']['weather']['state'], 'stats': info['cells']['weather']['stats'],
        }, ensure_ascii=False))
        print('AURA_INFO', json.dumps({
            'ctrlBody': info['cells']['aura']['ctrlBody']['stats'], 'legBody': info['cells']['aura']['legBody']['stats'],
            'enrBody': info['cells']['aura']['enrBody']['stats'], 'legRing': info['cells']['aura']['legRing']['stats'],
            'enrRing': info['cells']['aura']['enrRing']['stats'], 'legState': info['cells']['aura']['legState'],
            'legStats': info['cells']['aura']['legStats'], 'matKeys': info['cells']['aura']['matKeys'],
            'uniforms': info['cells']['aura']['uniforms'],
        }, ensure_ascii=False))
        print('PREWARM_INFO', json.dumps({
            'state': info['cells']['prewarm']['state'], 'stats': info['cells']['prewarm']['stats'],
            'ticks': info['cells']['prewarm']['ticks'], 'planCpu': info['cells']['prewarm']['planCpu'],
            'programsBefore': info['cells']['prewarm']['programsBefore'], 'programsAfterPrewarm': info['cells']['prewarm']['programsAfterPrewarm'],
            'jobDoneFrame': info['cells']['prewarm']['jobDoneFrame'],
        }, ensure_ascii=False))
        print('COMBINED_INFO', json.dumps({
            'full': info['cells']['combined']['full'], 'knight': info['cells']['combined']['knight']['stats'], 'ring': info['cells']['combined']['ring']['stats'],
            'weatherState': info['cells']['combined']['weatherState'], 'auraState': info['cells']['combined']['auraState'],
            'fogDensity': info['cells']['combined']['fogDensity'], 'torchIntensity': info['cells']['combined']['torchIntensity'],
            'windowIntensity': info['cells']['combined']['windowIntensity'], 'matKeys': info['cells']['combined']['matKeys'],
        }, ensure_ascii=False))

        wp = page.evaluate('window.__V49.probeWeather()')
        print('PROBE_WEATHER', json.dumps({k: v for k, v in wp.items() if k not in ('state', 'stats')}, ensure_ascii=False))
        ap_ = page.evaluate('window.__V49.probeAura()')
        print('PROBE_AURA', json.dumps(ap_, ensure_ascii=False))
        pp = page.evaluate('window.__V49.probePrewarm()')
        print('PROBE_PREWARM', json.dumps(pp, ensure_ascii=False))
        cp = page.evaluate('window.__V49.probeCombined()')
        print('PROBE_COMBINED', json.dumps(cp, ensure_ascii=False))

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
    want('programs >= 12', (info.get('programs') or 0) >= 12, info.get('programs'))

    cells = info.get('cells') or {}
    for key in ('weather', 'aura', 'prewarm', 'combined'):
        c = cells.get(key) or {}
        full = c.get('full') or {}
        want(key + ': cell not blank (mean>=6 std>=8)', (full.get('mean') or 0) >= 6 and (full.get('std') or 0) >= 8, full)
        want(key + ': not blown out (mean<=170)', (full.get('mean') or 0) <= 170, full)

    # ── ① weather ──
    wc = cells.get('weather') or {}
    ws = wp
    solo = ws.get('solo') or {}
    day = solo.get('day') or {}; dusk = solo.get('dusk') or {}; night = solo.get('night') or {}; storm = solo.get('storm') or {}
    want('weather solo: 4상태 모두 렌더 (mean>=5 std>=8)', all((s.get('mean') or 0) >= 5 and (s.get('std') or 0) >= 8 for s in (day, dusk, night, storm)), solo)
    want('weather: 낮 > 밤 + 25 (밤이 확실히 어둡다)', num(day, 'mean') > num(night, 'mean') + 25, (day.get('mean'), night.get('mean')))
    want('weather: 낮 > 폭풍우 + 10 (폭풍우 어둡고 안개)', num(day, 'mean') > num(storm, 'mean') + 10, (day.get('mean'), storm.get('mean')))
    want('weather: 노을 따뜻함 > 낮 따뜻함 + 0.03 (주황 안개/저고도 태양)', num(dusk, 'warm') > num(day, 'warm') + 0.03, (dusk.get('warm'), day.get('warm')))
    want('weather: 폭풍우 어두운 영역 > 낮 + 0.2 · 차가운 회색(노을의 따뜻함보다 낮음)', num(storm, 'dark') > num(day, 'dark') + 0.2 and num(storm, 'warm') < num(dusk, 'warm'), (storm.get('dark'), day.get('dark'), storm.get('warm'), dusk.get('warm')))
    want('weather probe: day vs night diff (meanAbs>=6)', num(ws.get('dayNightDiff'), 'meanAbs') >= 6, ws.get('dayNightDiff'))
    want('weather probe: day vs storm diff (meanAbs>=4)', num(ws.get('dayStormDiff'), 'meanAbs') >= 4, ws.get('dayStormDiff'))
    mid = ws.get('mid') or [{}, {}]
    want('weather 크로스페이드: 1s 시 blend≈0.5 transitioning · 2s 시 night 완료', abs(num(mid[0], 'blend') - 0.5) < 0.02 and mid[0].get('transitioning') is True
         and 30 < num(mid[0], 'elevation') < 35 and mid[1].get('state') == 'night' and mid[1].get('transitioning') is False and abs(num(mid[1], 'elevation') - 44) < 0.01, mid)
    auto = ws.get('auto') or {}
    mid17 = auto.get('mid17') or {}
    want('weather 자동순환 CPU: t=0 day · t=17s day→dusk blend 0.5 · t=40s night · 색 보간', auto.get('day') == 'day' and mid17.get('from') == 'day' and mid17.get('to') == 'dusk'
         and abs(num(mid17, 'blend') - 0.5) < 1e-3 and auto.get('night40') == 'night' and auto.get('mid17Color') != auto.get('dayColor'), auto)
    tg = ws.get('tGlow') or {}; wg = ws.get('wGlow') or {}; ex = ws.get('exps') or {}
    want('weather applyTo 가중치: 횃불 1.4×0.25=0.35 → 1.4×1.0=1.4 · 창문 0.9×0.15=0.135 → 0.9', abs(num(tg, 'day') - 0.35) < 1e-6 and abs(num(tg, 'night') - 1.4) < 1e-6
         and abs(num(wg, 'day') - 0.135) < 1e-6 and abs(num(wg, 'night') - 0.9) < 1e-6, (tg, wg))
    want('weather applyTo 노출: night < day (exposure 0.92 vs 1.0)', num(ex, 'night') < num(ex, 'day') and num(ex, 'day') > 0.85, ex)
    wst = wc.get('state') or {}; wsg = wc.get('stats') or {}
    want('weather state/stats: enabled · drawCalls 0 · lights 0 · textures 0 · transitions>=4', wst.get('enabled') is True and wsg.get('drawCallsAdded') == 0 and wsg.get('lightsAdded') == 0
         and wsg.get('textures') == 0 and (wsg.get('transitions') or 0) >= 4, (wst.get('enabled'), wsg))

    # ── ② aura ──
    au = cells.get('aura') or {}
    mk = au.get('matKeys') or {}
    want('aura matKeys: ctrl 미패치 · leg/enr 패치됨(v49_buff_aura_rim_v1)', mk.get('ctrl') is False and mk.get('leg') is True and mk.get('enr') is True, mk)
    lst = au.get('legState') or {}; lstats = au.get('legStats') or {}; est = au.get('enrState') or {}
    want('aura state: legendary · enabled · targets 1 · rings 1 · enrage preset', lst.get('preset') == 'legendary' and lst.get('enabled') is True and lst.get('targets') == 1 and lst.get('rings') == 1
         and est.get('preset') == 'enrage' and est.get('rimIntensity') > lst.get('rimIntensity'), (lst.get('preset'), lst.get('targets'), lst.get('rings')))
    want('aura stats: mappedUniforms 7 · rim 3 · ring 5 · attachedMaterials 1 · textures 0 · lights 0 · drawCallsAdded 0',
         lstats.get('mappedUniforms') == 7 and lstats.get('rimUniforms') == 3 and lstats.get('ringUniforms') == 5 and lstats.get('attachedMaterials') == 1
         and lstats.get('textures') == 0 and lstats.get('lightsAdded') == 0 and lstats.get('drawCallsAdded') == 0, lstats)
    for k in ('ctrlBody', 'legBody', 'enrBody'):
        s = ((au.get(k) or {}).get('stats')) or {}
        want('aura %s ROI not blank (mean>=8 std>=8)' % k, num(s, 'mean') >= 8 and num(s, 'std') >= 8, s)
    lr = ((au.get('legRing') or {}).get('stats')) or {}
    want('aura 룬 링 ROI 비지 않음 · 절제(과노출 없음 bright<=0.05)', num(lr, 'mean') >= 5 and num(lr, 'std') >= 4 and num(lr, 'bright') <= 0.05, lr)
    lb = ((au.get('legBody') or {}).get('stats')) or {}
    want('aura 오라 절제: legBody bright<=0.06 (뭉툭한 글로우·블룸 없음)', num(lb, 'bright') <= 0.06, lb)
    want('aura probe: 림 OFF diff (meanAbs>=0.4 · changedFrac>=0.004)', num(ap_.get('rimOffDiff'), 'meanAbs') >= 0.4 and num(ap_.get('rimOffDiff'), 'changedFrac') >= 0.004, ap_.get('rimOffDiff'))
    want('aura probe: 링 OFF diff (meanAbs>=0.4)', num(ap_.get('ringOffDiff'), 'meanAbs') >= 0.4, ap_.get('ringOffDiff'))
    want('aura probe: 대조군 불변 (림/링 OFF 에도 ctrl diff < 0.05)', num(ap_.get('ctrlUnchanged'), 'meanAbs') < 0.05 and num(ap_.get('ctrlRimOffUnchanged'), 'meanAbs') < 0.05, (ap_.get('ctrlUnchanged'), ap_.get('ctrlRimOffUnchanged')))
    want('aura probe: enrage 림 OFF diff (meanAbs>=0.4)', num(ap_.get('enrRimOffDiff'), 'meanAbs') >= 0.4, ap_.get('enrRimOffDiff'))
    want('aura probe: 룬 링 회전 모션 diff (meanAbs>=0.2) · 시간 +0.25s(clamp)', num(ap_.get('ringMotionDiff'), 'meanAbs') >= 0.2 and abs(num(ap_, 'timeAfterMotion') - 1.4) < 0.01, (ap_.get('ringMotionDiff'), ap_.get('timeAfterMotion')))
    want('aura probe: 프리셋 legendary→buff 교체 diff (body>=0.3 · ring>=0.3)', num(ap_.get('presetBodyDiff'), 'meanAbs') >= 0.3 and num(ap_.get('presetRingDiff'), 'meanAbs') >= 0.3, (ap_.get('presetBodyDiff'), ap_.get('presetRingDiff')))
    cpu = ap_.get('cpu') or {}
    want('aura CPU 미러: pulse 0.89~1 · fresnel(0) > fresnel(0.9) · 룬 외곽 링 alpha>0.1', 0.78 <= num(cpu, 'pulse') <= 1.0 and num(cpu, 'fresnel0') > num(cpu, 'fresnel9') * 5
         and num(cpu.get('ringSampleOuter') or {}, 'alpha') > 0.1 and num(cpu, 'fresnel9') < 0.05, cpu)
    auon = ap_.get('uniforms') or {}
    want('aura uniform 복원: time 1.15 · rimA.x 2.8 · rimA.z 1 · ringC.y 1', abs(num(auon, 'time') - 1.15) < 1e-6 and abs((auon.get('rimA') or [0])[0] - 2.8) < 1e-6
         and (auon.get('rimA') or [0, 0, 0])[2] == 1 and (auon.get('ringC') or [0, 0, 0])[1] == 1, auon)

    # ── ③ prewarm ──
    pwm = cells.get('prewarm') or {}
    want('prewarm info: 10 스킬 ShaderMaterial · state complete · done 10/10 · frames 4 · overflow 0 · errors 0 · rejects 0', pwm.get('skillMaterials') == 10 and pwm.get('skillShader') is True
         and (pwm.get('state') or {}).get('complete') is True and (pwm.get('state') or {}).get('done') == 10 and (pwm.get('state') or {}).get('frames') == 4
         and (pwm.get('stats') or {}).get('overflowRuns') == 0 and (pwm.get('stats') or {}).get('errors') == 0 and (pwm.get('stats') or {}).get('rejects') == 0, pwm.get('state'))
    want('prewarm stats: compileCalls 10 · maxFrameUsedMs 4 · 마지막 프레임 2.5ms/2잡', (pwm.get('stats') or {}).get('compileCalls') == 10 and abs(num(pwm.get('stats') or {}, 'maxFrameUsedMs') - 4) < 1e-6
         and abs(num(pwm.get('stats') or {}, 'lastFrameUsedMs') - 2.5) < 1e-6 and (pwm.get('stats') or {}).get('lastFrameJobs') == 2, pwm.get('stats'))
    jdf = pwm.get('jobDoneFrame') or {}
    want('prewarm 완료 프레임: skill0~2 F1 · skill3~4 F2 · skill5~7 F3 · skill8~9 F4', [jdf.get('skill%d' % i) for i in range(10)] == [1, 1, 1, 2, 2, 3, 3, 3, 4, 4], jdf)
    want('prewarm programs 증가 >= 10 (실제 renderer.compile 로 10개 프로그램)', (pwm.get('programsAfterPrewarm') or 0) - (pwm.get('programsBefore') or 0) >= 10, (pwm.get('programsBefore'), pwm.get('programsAfterPrewarm')))
    want('prewarm probe: CPU plan 일치 · 예산 준수 · maxUsedMs 4 · 4프레임', pp.get('planMatch') is True and pp.get('budgetRespected') is True and abs(num(pp, 'maxUsedMs') - 4) < 1e-6
         and len(pp.get('ticks') or []) == 4, (pp.get('planMatch'), pp.get('maxUsedMs')))
    want('prewarm probe: 결정론 (mock 재실행이 프레임별 ids·usedMs 완전 동일 · compile 10회)', pp.get('deterministic') is True and pp.get('mockCalls') == 10, (pp.get('deterministic'), pp.get('mockCalls')))
    fc = pp.get('failClosed') or {}
    want('prewarm fail-closed: 던지는 잡 오류 기록 · 정상 잡 계속 · 중복 거부', fc.get('ran') == 2 and fc.get('errors') == 1 and fc.get('boomErr') is True and fc.get('okWarm') is True
         and fc.get('dupReason') == 'duplicate' and fc.get('done') == 1, fc)
    want('prewarm 실측 now: measuredFrames>=1 (스케줄은 추정치 기준 유지)', (pp.get('measuredFrames') or 0) >= 1, pp.get('measuredFrames'))

    # ── ④ combined ──
    cb = cells.get('combined') or {}
    cws = cb.get('weatherState') or {}; cas = cb.get('auraState') or {}
    want('combined info: weather storm · enabled · aura legendary · targets 1 · rings 1', cws.get('state') == 'storm' and cws.get('enabled') is True and cas.get('preset') == 'legendary'
         and cas.get('targets') == 1 and cas.get('rings') == 1, (cws.get('state'), cas.get('preset'), cas.get('targets')))
    want('combined info: fog 0.055 · torch 1.5×0.85=1.275 · window 1.0×0.9=0.9', abs(num(cb, 'fogDensity') - 0.055) < 1e-6 and abs(num(cb, 'torchIntensity') - 1.275) < 1e-6
         and abs(num(cb, 'windowIntensity') - 0.9) < 1e-6, (cb.get('fogDensity'), cb.get('torchIntensity'), cb.get('windowIntensity')))
    cmk = cb.get('matKeys') or {}
    want('combined matKeys: knight 패치 · wall 미패치', cmk.get('knight') is True and cmk.get('wall') is False, cmk)
    for k in ('knight', 'ring'):
        s = ((cb.get(k) or {}).get('stats')) or {}
        want('combined %s ROI not blank' % k, num(s, 'mean') >= 6 and num(s, 'std') >= 6, s)
    want('combined probe: 림 OFF diff (meanAbs>=0.4)', num(cp.get('knightRimOff'), 'meanAbs') >= 0.4, cp.get('knightRimOff'))
    want('combined probe: 링 OFF diff (meanAbs>=0.4)', num(cp.get('ringOff'), 'meanAbs') >= 0.4, cp.get('ringOff'))
    want('combined probe: 날씨 storm→day diff (meanAbs>=6)', num(cp.get('weatherDayDiff'), 'meanAbs') >= 6 and num(cp.get('dayStats'), 'mean') > num(cp.get('onStats'), 'mean') + 15,
         (cp.get('weatherDayDiff'), num(cp.get('onStats'), 'mean'), num(cp.get('dayStats'), 'mean')))
    want('combined probe: 룬 링 회전 모션 diff (meanAbs>=0.3)', num(cp.get('ringMotion'), 'meanAbs') >= 0.3, cp.get('ringMotion'))
    want('combined probe: 상태 복원 storm · fog 0.055 · aura time 0.8 · enabled', (cp.get('weatherState') or {}).get('state') == 'storm' and abs(num(cp, 'fogDensity') - 0.055) < 1e-6
         and abs(num(cp.get('auraState') or {}, 'time') - 0.8) < 1e-6 and (cp.get('auraState') or {}).get('enabled') is True, (cp.get('weatherState'), cp.get('auraState')))

    # ── disposeAll ──
    rep = disp.get('reports') or []
    want('dispose: 6 reports (weather 2 · aura 3 · prewarm 1)', len(rep) == 6, len(rep))
    for r in rep:
        rp = r.get('report') or {}
        kind = r.get('kind') or ''
        if 'weather' in kind:
            want('dispose %s: disposed · kind weather_cycle · errors 0' % kind, rp.get('disposed') is True and rp.get('kind') == 'weather_cycle' and rp.get('errors') == 0, r)
        elif 'prewarm' in kind:
            want('dispose %s: disposed · kind shader_prewarm · jobs 10 · done 10 · frames 4 · errors 0' % kind, rp.get('disposed') is True and rp.get('kind') == 'shader_prewarm'
                 and rp.get('jobs') == 10 and rp.get('done') == 10 and rp.get('frames') == 4 and rp.get('errors') == 0, r)
        else:
            want('dispose %s: disposed · kind buff_aura_rim · materials 1 · rings 1 · textures 0 · errors 0' % kind, rp.get('disposed') is True and rp.get('kind') == 'buff_aura_rim'
                 and rp.get('materials') == 1 and rp.get('rings') == 1 and rp.get('textures') == 0 and rp.get('errors') == 0, r)
    want('dispose: 멱등 · 전부 disposed', disp.get('secondIdentical') is True and disp.get('allDisposed') is True, disp)
    want('dispose: 재질 원복 · 링 제거 · weather disabled · aura disabled · prewarm disposed', disp.get('allRestored') is True and disp.get('ringsRemoved') is True
         and disp.get('weatherDisabled') is True and disp.get('auraDisabled') is True and disp.get('prewarmDisposed') is True, disp)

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
