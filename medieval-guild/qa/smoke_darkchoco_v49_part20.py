#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.9.18 (차기 20탄) — Playwright + 실제 three.js r147 WebGL2 실렌더 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v49_part20.py \\
      [--shot /workspace/downloads/darkchoco-v49-part20.png]

qa/v49_part20_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js) WebGL2 로
  · ① AstraShaderAdapterV49   — #501 레지스트리 위 v4.9 패치 3종(slope 100 → caustics 200 → glint 300) · OFF / seek 0.6 / seek 2.4 · detach 원복
  · ② AstraSceneStateAdapterV49 — #506 소유권 독점 클레임 · A(enrage) / B busy(화면 불변) / A 반납 → B 인계(phase2) 3스트립
  · ③ AstraFrameBudgetAdapterV49 — #507 스케줄러 위 프리워밍·백그라운드 조각 4프레임 (안전 예산 1.8ms 선 + 2D 막대 차트)
  · ④ 통합 — 셰이더 패치 3종(2재질) + 보스 분위기 독점(phase2 50%) + 프레임 작업이 한 장면에서 함께 구동
을 1920×1080 한 장으로 렌더·저장하고 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 진단 0 · three REVISION "147" · WebGL2
  · shader   : 스테이션 3종 ROI 렌더 · ON/OFF diff · seek 시간 diff · detach 원복 diff ≈ 0 · uniform 동기화 · 우선순위/프로그램키 · 훅 원복
  · state    : 스트립 3종 ROI 렌더 · A vs B(busy) diff ≈ 0 · A vs C(phase2) diff 큼 · 클레임/충돌/인계/원복 시퀀스 · 이전 lease 보호
  · budget   : 프레임별 ran/elapsed/safeBudget · 4프레임 요약 · 프리워밍 완료·오류 0 · 오류 전파 드라이런 · 초과 보고 드라이런
  · combined : 패치 OFF diff · 분위기 OFF diff · 원복 · 프레임 작업 완료
  · disposeAll: 어댑터 3종 + 매니저 3종 보고서 · 멱등 · 훅 원복 · 레지스트리 0 · 소유권 close · 스케줄러 close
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
    ap.add_argument('--shot', default='/workspace/downloads/darkchoco-v49-part20.png')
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
        page.goto(f'{base}/qa/v49_part20_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__V49 && (window.__V49.ready || window.__V49.error)', timeout=args.timeout * 1000, polling=120)
        err = page.evaluate('window.__V49.error')
        if err:
            print('BOOT ERROR:', err[:6000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__V49.info')
        print('INFO', json.dumps(info, ensure_ascii=False))

        ps = page.evaluate('window.__V49.probeShader()')
        pst = page.evaluate('window.__V49.probeSceneState()')
        pb = page.evaluate('window.__V49.probeFrameBudget()')
        pc = page.evaluate('window.__V49.probeCombined()')
        print('PROBE_SHADER', json.dumps(ps, ensure_ascii=False))
        print('PROBE_STATE', json.dumps(pst, ensure_ascii=False))
        print('PROBE_BUDGET', json.dumps(pb, ensure_ascii=False))
        print('PROBE_COMBINED', json.dumps(pc, ensure_ascii=False))

        if args.shot:
            os.makedirs(os.path.dirname(os.path.abspath(args.shot)), exist_ok=True)
            page.evaluate('window.__V49.freeze = true')
            page.evaluate('window.__V49.renderAll()')
            page.screenshot(path=args.shot, timeout=120000)
            print('SHOT', args.shot, os.path.getsize(args.shot))
        disp = page.evaluate('window.__V49.disposeAll()')
        print('DISPOSE', json.dumps(disp, ensure_ascii=False))
        gl_after = page.evaluate('window.__V49._debug.renderer.getContext().getError()')
        browser.close()
    srv.shutdown()

    fails = []

    def num(d, k, default=0.0):
        v = (d or {}).get(k)
        return default if v is None else v

    def close_hex(a, b, tol=2):
        if not isinstance(a, str) or not isinstance(b, str) or len(a) != 7 or len(b) != 7:
            return False
        try:
            return all(abs(int(a[i:i + 2], 16) - int(b[i:i + 2], 16)) <= tol for i in (1, 3, 5))
        except ValueError:
            return False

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
    want('programs >= 5', (info.get('programs') or 0) >= 5, info.get('programs'))
    want('module id/version', (info.get('module') or {}).get('id') == 'darkchoco_astra_core_adapter_v49' and (info.get('module') or {}).get('version') == '49.18.0', info.get('module'))

    cells = info.get('cells') or {}
    # 셀별 전체 밝기 통계 (shader/state/budget/combined)
    for key in ('shader', 'state', 'budget', 'combined'):
        c = cells.get(key) or {}
        if key == 'shader':
            sts = c.get('stations') or {}
            for s in ('s0', 's1', 's2'):
                v = sts.get(s) or {}
                want('shader station %s not blank (mean>=5 std>=10)' % s, num(v, 'mean') >= 5 and num(v, 'std') >= 10, v)
        elif key == 'state':
            sts = c.get('strips') or {}
            for s in ('a', 'b', 'c'):
                v = sts.get(s) or {}
                want('state strip %s not blank (mean>=5 std>=10)' % s, num(v, 'mean') >= 5 and num(v, 'std') >= 10, v)
        elif key == 'budget':
            v = c.get('roi') or {}
            want('budget roi not blank (mean>=4 std>=8)', num(v, 'mean') >= 4 and num(v, 'std') >= 8, v)
        elif key == 'combined':
            v = c.get('stats') or {}
            want('combined not blank (mean>=5 std>=8)', num(v, 'mean') >= 5 and num(v, 'std') >= 8, v)
            want('combined not blown out (mean<=170)', num(v, 'mean') <= 170, v)

    # ── ① shader ──
    want('shader: 패치 ON/OFF diff (meanAbs>=0.35)', num(ps.get('onVsOff'), 'meanAbs') >= 0.35, ps.get('onVsOff'))
    want('shader: seek 0.6↔2.4 시간 diff (meanAbs>=0.05)', num(ps.get('timeDiff'), 'meanAbs') >= 0.05, ps.get('timeDiff'))
    want('shader: detach 원복 strip2 diff≈0 (meanAbs<=0.2)', num(ps.get('detachRestoreDiff'), 'meanAbs') <= 0.2, ps.get('detachRestoreDiff'))
    want('shader: detach 원복 strip1 diff≈0 (meanAbs<=0.2)', num(ps.get('detachStrip1Diff'), 'meanAbs') <= 0.2, ps.get('detachStrip1Diff'))
    want('shader: detach 수 3 · 재부착 3종 ok', ps.get('detachedCount') == 3 and ps.get('reAttach') == [True, True, True], (ps.get('detachedCount'), ps.get('reAttach')))
    want('shader: detach 직후 훅 원본 복원', ps.get('hookRestoredAfterDetach') is True)
    u06 = ps.get('uniformsAt06') or {}
    u24 = ps.get('uniformsAt24') or {}
    want('shader: seek(0.6) → uniform 3종 0.6 동기화', ps.get('seek06', {}).get('ok') is True and ps.get('seek06', {}).get('effects') == 3
        and abs(num(u06, 'snow') - 0.6) < 1e-9 and abs(num(u06, 'caust') - 0.6) < 1e-9 and abs(num(u06, 'glint') - 0.6) < 1e-9, (ps.get('seek06'), u06))
    want('shader: seek(2.4) → uniform 3종 2.4 동기화', ps.get('seek24', {}).get('ok') is True
        and abs(num(u24, 'snow') - 2.4) < 1e-9 and abs(num(u24, 'caust') - 2.4) < 1e-9 and abs(num(u24, 'glint') - 2.4) < 1e-9, (ps.get('seek24'), u24))
    pr = ps.get('priorities') or {}
    want('shader: 표준 슬롯 priority 100/200/300/400/500', pr.get('slope') == 100 and pr.get('caustics') == 200 and pr.get('glint') == 300 and pr.get('aura') == 400 and pr.get('custom') == 500, pr)
    pk = ps.get('programKeys') or {}
    want('shader: programKey 3종', pk.get('slope') == 'v49-snow-slope-overlay-1' and pk.get('caustics') == 'v49-water-caustics-1' and pk.get('glint') == 'v49-gem-armor-glint-1', pk)
    mi = ((ps.get('materialInspect') or {}).get('material') or {}).get('ids') or []
    want('shader: 셰이더 재질 패치 3종(priority 순)', mi == ['v49_slope_overlay_v1', 'v49_water_caustics_v1', 'v49_gem_glint_v1'], mi)
    ast = ps.get('adapterStats') or {}
    want('shader: adapter definitions 3 · attachedPatches 9(3재질×3) · attachedMaterials 3 · applies>=3', ast.get('definitions') == 3 and ast.get('attachedPatches') == 9 and ast.get('attachedMaterials') == 3 and num(ast, 'applies') >= 3, ast)

    # ── ② state ──
    want('state: A vs B(busy) 화면 불변 diff≈0 (meanAbs<=0.35)', num(pst.get('aVsB'), 'meanAbs') <= 0.35, pst.get('aVsB'))
    want('state: A(enrage) vs C(phase2) diff 큼 (meanAbs>=0.8)', num(pst.get('aVsC'), 'meanAbs') >= 0.8, pst.get('aVsC'))
    sq = pst.get('seq') or {}
    want('state: 초기 isAvailable true · owners null', sq.get('initialAvailable') is True and (sq.get('initialOwners') or {}).get('fog') is None, sq.get('initialOwners'))
    want('state: A 클레임 ok(5목표) · enrage 적용 · 3채널 소유', sq.get('aOk') is True and sq.get('enrageChanged') is True
        and (sq.get('aOwners') or {}).get('fog') == 'bossA' and (sq.get('aOwners') or {}).get('sky') == 'bossA' and (sq.get('aOwners') or {}).get('keyLight') == 'bossA', sq.get('aOwners'))
    es = sq.get('enrageState') or {}
    want('state: enrage 팔레트 #3a1212/#240a0a/#ff8a6a (±2)', close_hex(es.get('fog'), '#3a1212') and close_hex(es.get('sky'), '#240a0a') and close_hex(es.get('key'), '#ff8a6a'), es)
    want('state: B 요청 → busy(conflictOwnerId bossA) · attach 0회 · 화면 불변', sq.get('bBusy') is True and sq.get('bAttachCalls') == 0 and sq.get('unchangedAfterBusy') is True, (sq.get('bBusy'), sq.get('bAttachCalls')))
    want('state: A 반납 → 원본 복원 · owners null · isAvailable', sq.get('aReleaseOk') is True and sq.get('restoredAfterA') is True
        and (sq.get('ownersAfterA') or {}).get('fog') is None and sq.get('availableAfterA') is True)
    want('state: B 인계 ok · phase2 팔레트 #2a1d1c/#1a1010/#ffd9b0 (±2) · 화면 변화', sq.get('handoffOk') is True
        and close_hex((sq.get('phase2State') or {}).get('fog'), '#2a1d1c') and close_hex((sq.get('phase2State') or {}).get('sky'), '#1a1010') and close_hex((sq.get('phase2State') or {}).get('key'), '#ffd9b0')
        and sq.get('phase2Changed') is True, sq.get('phase2State'))
    want('state: 이전 lease 재반납 alreadyReleased · B 화면 보호', sq.get('staleAlreadyReleased') is True)
    want('state: B 반납 → 원본 복원 · owners null', sq.get('bReleaseOk') is True)
    ss = sq.get('delta') or {}
    want('state: 시퀀스 델타 granted 2 · blocked 1 · attachFailures 0 · restoreFailed 0', ss.get('granted') == 2 and ss.get('blocked') == 1 and ss.get('attachFailures') == 0 and ss.get('restoreFailed') == 0, ss)
    want('state: 시퀀스 후 대상 비어 있음(availableAtRelease true)', sq.get('availableAtRelease') is True, sq.get('availableAtRelease'))

    # ── ③ budget ──
    frs = pb.get('frames') or []
    want('budget: 4프레임 · ran [2,2,1,1] · elapsed [1.1,1.1,0.5,0.25] · safeBudget 1.8 · 전부 withinSafeBudget',
         len(frs) == 4 and [f.get('ran') for f in frs] == [2, 2, 1, 1]
         and all(abs(num(f, 'elapsedMs') - e) < 1e-6 for f, e in zip(frs, [1.1, 1.1, 0.5, 0.25]))
         and all(abs(num(f, 'safeBudgetMs') - 1.8) < 1e-6 and f.get('withinSafeBudget') is True and num(f, 'overrunMs') == 0 for f in frs), frs)
    want('budget: 프리워밍 완료 2/2 · 오류 0 · finish 1회', pb.get('prewarmDone') == 2 and pb.get('prewarmErrors') == 0 and pb.get('finishCount') == 1, (pb.get('prewarmDone'), pb.get('prewarmErrors'), pb.get('finishCount')))
    bs = pb.get('stats') or {}
    want('budget: stats frames 4 · submitted 3 · done 3 · failed 0 · overrunFrames 0 · queued 0', bs.get('frames') == 4 and bs.get('submitted') == 3 and bs.get('done') == 3 and bs.get('failed') == 0 and bs.get('overrunFrames') == 0 and bs.get('queued') == 0, bs)
    stt = pb.get('states') or {}
    want('budget: 잡 상태 done 3종(v49:pre/chunk/finish)', all((stt.get(k) or {}).get('state') == 'done' for k in ('v49:pre', 'v49:chunk', 'v49:finish')), stt)
    fdr = pb.get('failDryRun') or {}
    want('budget: 오류 전파 드라이런 — pre failed · after blocked · ind done · afterRan 0 · indRan 2',
         (fdr.get('pre') or {}).get('state') == 'failed' and (fdr.get('after') or {}).get('state') == 'blocked' and (fdr.get('ind') or {}).get('state') == 'done'
         and fdr.get('afterRan') == 0 and fdr.get('indRan') == 2, fdr)
    odr = pb.get('overrunDryRun') or {}
    want('budget: 초과 보고 드라이런 — elapsed 2.4 · overrun 0.9 · withinSafe false · overrunFrames 1',
         abs(num(odr, 'elapsedMs') - 2.4) < 1e-6 and abs(num(odr, 'overrunMs') - 0.9) < 1e-6 and odr.get('withinSafeBudget') is False
         and (odr.get('stats') or {}).get('overrunFrames') == 1, odr)

    # ── ④ combined ──
    want('combined: 패치 OFF diff (meanAbs>=0.08)', num(pc.get('shaderOffDiff'), 'meanAbs') >= 0.08, pc.get('shaderOffDiff'))
    want('combined: 분위기 OFF diff (meanAbs>=0.6)', num(pc.get('atmoOffDiff'), 'meanAbs') >= 0.6, pc.get('atmoOffDiff'))
    want('combined: detach 6(2재질×3) · 재부착 3종×2재질', pc.get('detachCounts') == [1, 1, 1, 1, 1, 1] and pc.get('reAttach') == [True, True, True], (pc.get('detachCounts'), pc.get('reAttach')))
    want('combined: 분위기 해제 ok · 원본 복원 true', pc.get('cbReleaseOk') is True and pc.get('restoredCombined') is True)
    cst = pc.get('states') or {}
    want('combined: 소유 boss_combined · phase2 50% 블렌드', (cst.get('atmoOwners') or {}).get('fog') == 'boss_combined' and (cst.get('atmo') or {}).get('phase') == 'phase2' and abs(num(cst.get('atmo') or {}, 'progress') - 0.5) < 1e-6, cst)
    cbd = pc.get('budget') or {}
    want('combined: 프레임 작업 prewarm 1 완료 · bg 2 완료 · 전부 safeBudget 내',
         cbd.get('prewarmDone') == 1 and cbd.get('prewarmErrors') == 0 and cbd.get('bgCount') == 2
         and len(cbd.get('frames') or []) == 3 and all(f.get('withinSafeBudget') is True and num(f, 'overrunMs') == 0 for f in (cbd.get('frames') or [])), cbd)
    want('combined: programDiagnostics empty', pc.get('programDiagnostics') == [], pc.get('programDiagnostics'))

    # ── disposeAll ──
    rep = disp.get('reports') or []
    by = {}
    for r in rep:
        by[r.get('kind')] = r.get('report') or {}
    want('dispose: 어댑터 3종 + 매니저 3종 보고서 6건', len(rep) == 6 and all(k in by for k in ('shader_adapter', 'scene_adapter', 'frame_adapter', 'mgrA', 'mgrB', 'cbMgr')), len(rep))
    sa = by.get('shader_adapter') or {}
    want('dispose shader_adapter: disposed · remaining 0 · errors 0 · kind', sa.get('disposed') is True and sa.get('kind') == 'astra_shader_adapter' and sa.get('remainingPatches') == 0 and sa.get('remainingMaterials') == 0 and sa.get('errors') == 0, sa)
    sca = by.get('scene_adapter') or {}
    want('dispose scene_adapter: disposed · complete · released 2 · failed 0', sca.get('disposed') is True and sca.get('kind') == 'astra_scene_state_adapter' and sca.get('complete') is True and sca.get('released') == 2 and sca.get('failed') == 0, sca)
    fa = by.get('frame_adapter') or {}
    want('dispose frame_adapter: disposed · errors 0 · cancelled 0', fa.get('disposed') is True and fa.get('kind') == 'astra_frame_budget_adapter' and fa.get('errors') == 0 and fa.get('cancelled') == 0, fa)
    want('dispose managers: 전부 disposed · restored true',
         all((by.get(k) or {}).get('disposed') is True and (by.get(k) or {}).get('restored') is True for k in ('mgrA', 'mgrB', 'cbMgr')), (by.get('mgrA'), by.get('mgrB'), by.get('cbMgr')))
    want('dispose: 훅 원복 · 안개/하늘/키라이트 원본 원복(둘 다)', disp.get('hooksRestored') is True and disp.get('stateRestored') is True and disp.get('combinedRestored') is True,
         (disp.get('hooksRestored'), disp.get('stateRestored'), disp.get('combinedRestored')))
    want('dispose: 레지스트리 0 · 소유권 close · 스케줄러 close/terminal · scene complete',
         disp.get('shaderRemaining') == 0 and disp.get('registryPatches') == 0 and disp.get('registryMaterials') == 0
         and disp.get('ownershipClosed') is True and disp.get('ownershipActive') == 0
         and disp.get('schedulerClosed') is True and disp.get('schedulerJobsTerminal') is True and disp.get('sceneComplete') is True, disp)
    want('dispose: 멱등(secondIdentical) · 전부 disposed', disp.get('secondIdentical') is True and disp.get('allDisposed') is True)
    want('dispose 후 glError 0', disp.get('glErrorAfter') in (0, None), disp.get('glErrorAfter'))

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
