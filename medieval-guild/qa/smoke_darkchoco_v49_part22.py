#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.9.20 (차기 22탄) — Playwright + 실제 three.js r147 WebGL2 실렌더 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v49_part22.py \\
      [--shot /workspace/downloads/darkchoco-v49-part22.png]

qa/v49_part22_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js) WebGL2 로
  · ① 텍셀 스냅 그림자 안정화 — 비스냅 vs 텍셀 스냅(#517): 카메라 0.42 texel 평행 이동 A→B,
       고정 시점 B 에서 A-fit/B-fit 라이트 그림자 프레임 차이 실측(비스냅 changed>0 · 스냅 diff 0 · texelUnits 고정)
  · ② 3단 CSM 캐스케이드 분할 — #517 분할점 · DirectionalLight 3단(1024/512/256) · half/texel 스냅 불변식 ·
       지면 피복 사각형·절두체 절편 오버레이 diff
  · ③ 리소스 스트리밍 — #515 동시성·우선순위·취소·해제 · #513 서킷 브레이커 격리·반열림 복구 · #512 프레임 예산 + 타임라인 차트
  · ④ 통합 장면 — 24프레임 CSM 그림자 카메라 추적 + 스트림 자산 로드/취소/격리/복구 + measureFrame 예산
을 1920×1080 한 장으로 렌더·저장하고 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 진단 0 · three REVISION "147" · WebGL2
  · 모듈 id/version 49.20.0 · BLOCK_META kind lighting · 코어 id 4종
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
    extensions_map = dict(http.server.SimpleHTTPRequestHandler.extensions_map)
    extensions_map['.mjs'] = 'text/javascript'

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
    ap.add_argument('--shot', default='/workspace/downloads/darkchoco-v49-part22.png')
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
        page.goto(f'{base}/qa/v49_part22_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__V49 && (window.__V49.ready || window.__V49.error)', timeout=args.timeout * 1000, polling=120)
        err = page.evaluate('window.__V49.error')
        if err:
            print('BOOT ERROR:', err[:6000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__V49.info')
        print('INFO', json.dumps(info, ensure_ascii=False))

        ps = page.evaluate('window.__V49.probeSnap()')
        pc = page.evaluate('window.__V49.probeCascade()')
        pst = page.evaluate('window.__V49.probeStream()')
        pm = page.evaluate('window.__V49.probeCombined()')
        print('PROBE_SNAP', json.dumps(ps, ensure_ascii=False))
        print('PROBE_CASCADE', json.dumps(pc, ensure_ascii=False))
        print('PROBE_STREAM', json.dumps(pst, ensure_ascii=False))
        print('PROBE_COMBINED', json.dumps(pm, ensure_ascii=False))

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
    mod = info.get('module') or {}
    want('module id/version 49.20.0 · kind lighting', mod.get('id') == 'darkchoco_astra_csm_stream_adapter_v49' and mod.get('version') == '49.20.0' and mod.get('blockKind') == 'lighting', mod)
    cids = mod.get('coreIds') or {}
    want('coreIds #517/#515/#513/#512',
         cids.get('shadowPlanner') == 'astra_adaptive_shadow_planner_v1'
         and cids.get('streamCoordination') == 'astra_stream_coordination_v1'
         and cids.get('runtimeRecovery') == 'astra_runtime_recovery_core_v1'
         and cids.get('profilingCore') == 'astra_profiling_core_v1', cids)

    cells = info.get('cells') or {}
    for key, stats in (('snap L', (cells.get('snap') or {}).get('statsL')), ('snap R', (cells.get('snap') or {}).get('statsR'))):
        want('%s not blank (mean>=5 std>=10)' % key, num(stats, 'mean') >= 5 and num(stats, 'std') >= 10, stats)
    cs = (cells.get('cascade') or {}).get('stats') or {}
    want('cascade not blank (mean>=5 std>=10) · not blown out (mean<=170)', num(cs, 'mean') >= 5 and num(cs, 'std') >= 10 and num(cs, 'mean') <= 170, cs)
    st3 = (cells.get('stream') or {}).get('stats') or {}
    for s in ('a', 'b', 'c'):
        v = st3.get(s) or {}
        want('stream strip %s not blank (mean>=5 std>=10)' % s, num(v, 'mean') >= 5 and num(v, 'std') >= 10, v)
    cb = (cells.get('combined') or {}).get('stats') or {}
    want('combined not blank (mean>=5 std>=10) · not blown out (mean<=170)', num(cb, 'mean') >= 5 and num(cb, 'std') >= 10 and num(cb, 'mean') <= 170, cb)

    # ── ① 비스냅 vs 텍셀 스냅 ──
    want('snap: resolution 1024 · half >= 10 · texel 0.02~0.08', ps.get('resolution') == 1024 and num(ps, 'half') >= 10 and 0.02 <= num(ps, 'texel') <= 0.08, (ps.get('resolution'), ps.get('half'), ps.get('texel')))
    want('snap: 비스냅 A→B 라이트 이동 0.42 texel', abs(num(ps, 'naiveShiftTexel') - 0.42) < 0.05, ps.get('naiveShiftTexel'))
    sa = ps.get('snappedA') or {}
    sb = ps.get('snappedB') or {}
    want('snap: 텍셀 스냅 좌표 이동 0(≤1e-9) · texelUnits 동일', abs(num(sa, 'x') - num(sb, 'x')) < 1e-9 and abs(num(sa, 'y') - num(sb, 'y')) < 1e-9
         and abs(num(ps, 'snappedShiftTexel')) < 1e-9 and ps.get('texelUnitsA') == ps.get('texelUnitsB'), (ps.get('snappedShiftTexel'), ps.get('texelUnitsA'), ps.get('texelUnitsB'), sa, sb))
    want('snap: 요청 중심은 실제로 이동(requested A≠B)', ps.get('requestedA') != ps.get('requestedB') and num(ps, 'naiveLightShiftWorld') > 0, (ps.get('requestedA'), ps.get('requestedB')))
    dn = ps.get('diffNaive') or {}
    dsnap = ps.get('diffSnap') or {}
    want('snap: 비스냅 A→B 그림자 프레임 차이 > 0 (meanAbs>=0.03 · changedFrac>=0.002)', num(dn, 'meanAbs') >= 0.03 and num(dn, 'changedFrac') >= 0.002, dn)
    want('snap: 텍셀 스냅 A→B 그림자 프레임 차이 0 (meanAbs 0 · changed 0)', num(dsnap, 'meanAbs') == 0 and num(dsnap, 'changedFrac') == 0, dsnap)
    want('snap: 오버레이(마커 링) diff >= 0.15 (양쪽 패널)', num((ps.get('markerDiffs') or {}).get('l'), 'meanAbs') >= 0.15 and num((ps.get('markerDiffs') or {}).get('r'), 'meanAbs') >= 0.15, ps.get('markerDiffs'))

    # ── ② 3단 CSM 캐스케이드 ──
    sp = pc.get('splitPoints') or []
    want('cascade: 분할점 4점(0.5 → ~8.72 → ~21.97 → 60) 단조 증가', len(sp) == 4 and sp[0] == 0.5 and abs(sp[3] - 60) < 1e-9 and sp[1] > 0.5 and sp[2] > sp[1] and sp[3] > sp[2]
         and abs(sp[1] - 8.7197) < 0.01 and abs(sp[2] - 21.9652) < 0.01, sp)
    casc = pc.get('cascades') or []
    want('cascade: 3단 해상도 [1024,512,256] · mapSize 반영', [c.get('resolution') for c in casc] == [1024, 512, 256] and pc.get('mapSizes') == [[1024, 1024], [512, 512], [256, 256]], (pc.get('mapSizes'),))
    want('cascade: 깊이 구간 연속 · half·texel 증가', len(casc) == 3 and abs(casc[0]['near'] - 0.5) < 1e-9 and abs(casc[0]['far'] - casc[1]['near']) < 1e-9 and abs(casc[1]['far'] - casc[2]['near']) < 1e-9
         and abs(casc[2]['far'] - 60) < 1e-9 and casc[0]['half'] < casc[1]['half'] < casc[2]['half'] and casc[0]['texel'] < casc[1]['texel'] < casc[2]['texel'], [(c['half'], c['texel']) for c in casc])
    snap_inv2 = all(abs(c['x'] - c['requested']['x']) + c['requested']['radius'] <= c['half'] + 0.002 and abs(c['y'] - c['requested']['y']) + c['requested']['radius'] <= c['half'] + 0.002 for c in casc)
    want('cascade: 스냅 후에도 원래 경계 피복(|Δx|+radius <= half) · snapDelta 0 아님', snap_inv2 and all(abs(c['snapDelta']['x']) + abs(c['snapDelta']['y']) > 1e-4 for c in casc), [(c['snapDelta'], c['requested']['radius'], c['half']) for c in casc])
    want('cascade: x·y 텍셀 정수배(texelUnits) · texel = 2*half/res', all(abs(c['x'] / c['texel'] - round(c['x'] / c['texel'])) < 1e-6
         and abs(c['y'] / c['texel'] - round(c['y'] / c['texel'])) < 1e-6
         and c['texelUnits']['x'] == round(c['x'] / c['texel']) and c['texelUnits']['y'] == round(c['y'] / c['texel'])
         and abs(c['texel'] - 2 * c['half'] / c['resolution']) < 1e-12 for c in casc), [(c['x'], c['y'], c['texel'], c['texelUnits']) for c in casc])
    want('cascade: DirectionalLight 3개 · 그림자 카메라 좌우/상하 ±half', pc.get('lightNames') == ['preview_cascade:cascade0', 'preview_cascade:cascade1', 'preview_cascade:cascade2']
         and all(abs(c['shadowCamera']['left'] + c['half']) < 1e-3 and abs(c['shadowCamera']['right'] - c['half']) < 1e-3 and abs(c['shadowCamera']['top'] - c['half']) < 1e-3 and abs(c['shadowCamera']['bottom'] + c['half']) < 1e-3 for c in casc))
    bd = pc.get('boxDiff') or {}
    want('cascade: 피복 사각형·절편 오버레이 diff changed>=0.2 (meanAbs>=3)', num(bd, 'meanAbs') >= 3 and num(bd, 'changedFrac') >= 0.02, bd)
    want('cascade 3D stats: cyan/amber/green 색 흔적', num((pc.get('stats') or {}), 'cyan') + num((pc.get('stats') or {}), 'green') + num((pc.get('stats') or {}), 'amber') >= 0.001, pc.get('stats'))

    # ── ③ 스트리밍 · 서킷 · 프로파일러 ──
    want('stream: 시작 순서 knight→skel(동시성 2) · 전체 순서 knight,skel,moss,broken,broken,stone,golem', pst.get('orderStart') == ['glb:knight', 'glb:skel']
         and pst.get('order') == ['glb:knight', 'glb:skel', 'tex:moss', 'glb:broken', 'glb:broken', 'tex:stone', 'glb:golem'], pst.get('order'))
    want('stream: 로더 호출 knight1 skel1 broken2 golem1(서킷 거절 시 미호출)', pst.get('loaderCalls') == {'knight': 1, 'skel': 1, 'broken': 2, 'golem': 1}, pst.get('loaderCalls'))
    want('stream: 우선순위 5 moss 가 broken 보다 먼저 · knight/moss/stone/golem 완료', (pst.get('knight') or {}).get('tag') == 'knight' and (pst.get('moss') or {}).get('tex') == 'moss'
         and (pst.get('stone') or {}).get('tex') == 'stone' and (pst.get('golem') or {}).get('tag') == 'golem', (pst.get('knight'), pst.get('moss'), pst.get('stone'), pst.get('golem')))
    want('stream: skel 취소(cancelled) → 도착 값 disposer 해제 [glb:skel]', pst.get('skelCancelMsg') == 'cancelled' and pst.get('disposed') == ['glb:skel'], (pst.get('skelCancelMsg'), pst.get('disposed')))
    want('stream: broken 실패 2회 → glb.open true(failures 2) · texture open false', pst.get('broken1') == 'corrupt glb' and pst.get('broken2') == 'corrupt glb'
         and ((pst.get('circuitsAtOpen') or {}).get('glb') or {}).get('open') is True and ((pst.get('circuitsAtOpen') or {}).get('glb') or {}).get('failures') == 2
         and ((pst.get('circuitsAtOpen') or {}).get('texture') or {}).get('open') is False, pst.get('circuitsAtOpen'))
    want('stream: golem fast-fail AstraCircuitOpenError circuit-open · 복구 후 glb.open false', (pst.get('golemFastFail') or {}).get('name') == 'AstraCircuitOpenError'
         and (pst.get('golemFastFail') or {}).get('kind') == 'circuit-open' and ((pst.get('circuitsFinal') or {}).get('glb') or {}).get('open') is False
         and ((pst.get('circuitsFinal') or {}).get('glb') or {}).get('failures') == 0, (pst.get('golemFastFail'), pst.get('circuitsFinal')))
    stt = pst.get('stats') or {}
    want('stream stats: requests 8 · started 7 · resolved 4 · rejected 2 · cancelled 1 · circuitRejected 1 · disposedValues 1 · cancelCalls 1',
         stt.get('requests') == 8 and stt.get('started') == 7 and stt.get('resolved') == 4 and stt.get('rejected') == 2 and stt.get('cancelled') == 1
         and stt.get('circuitRejected') == 1 and stt.get('disposedValues') == 1 and stt.get('cancelCalls') == 1 and stt.get('profilerErrors') == 0, stt)
    fr = pst.get('frameReport') or {}
    fs = fr.get('sample') or {}
    want('profile: frame 14 샘플(capacity 24) · p95 18.2 · overBudget 1 · budget 16.667', fs.get('count') == 14 and abs(num(fs, 'p95') - 18.2) < 0.01 and fs.get('overBudget') == 1
         and fr.get('budgetMs') == 16.667 and pst.get('retsMatch') is True, fr)
    labels = [x.get('label') for x in (pst.get('frameLabels') or [])]
    want('profile: 라벨 stream.dispatch.glb/texture · stream.wait.glb/texture · frame', 'stream.dispatch.glb' in labels and 'stream.dispatch.texture' in labels
         and 'stream.wait.glb' in labels and 'stream.wait.texture' in labels and 'frame' in labels, labels)
    want('stream: 타임라인 12단계 · chart green/red/cyan/amber 충분', pst.get('stageCount') == 12 and num(pst.get('chartStats'), 'green') >= 0.1 and num(pst.get('chartStats'), 'red') >= 0.05
         and num(pst.get('chartStats'), 'cyan') >= 0.1 and num(pst.get('chartStats'), 'amber') >= 0.02, pst.get('chartStats'))

    # ── ④ 통합 ──
    want('combined: 24프레임 · csmFrames 24 · 라이트 3 · 해상도 [1024,512,256]', pm.get('frames') == 24 and pm.get('csmFrames') == 24 and pm.get('lightCount') == 3
         and [c.get('resolution') for c in (pm.get('cascades') or [])] == [1024, 512, 256], (pm.get('frames'), pm.get('csmFrames'), pm.get('lightCount')))
    want('combined: 분할점 4점 · cascade half 증가 · 스냅 x 텍셀 정수배', len(pm.get('splits') or []) == 4 and all(abs(c['x'] / c['texel'] - round(c['x'] / c['texel'])) < 1e-6
         and abs(c['y'] / c['texel'] - round(c['y'] / c['texel'])) < 1e-6 for c in pm.get('cascades', []))
         and pm['cascades'][0]['half'] < pm['cascades'][2]['half'], pm.get('splits'))
    ld = pm.get('loaded') or {}
    want('combined: hero/ground 로드 · skel 취소 해제 · broken 2회 실패 → fast-fail → cooldown 후 로드 복구', ld.get('hero') is True and ld.get('ground') is True
         and ld.get('skelDisposed') is True and ld.get('skelCancelMessage') == 'cancelled' and ld.get('broken') == ['corrupt glb', 'corrupt glb']
         and ld.get('heroFastFailKind') == 'circuit-open' and ld.get('heroStartedAfterCooldown') is True and ld.get('stoneStillOk') is True, ld)
    css = pm.get('streamStats') or {}
    want('combined streamStats: resolved 3 · rejected 2 · cancelled 1 · circuitRejected 1 · disposedValues 1', css.get('resolved') == 3 and css.get('rejected') == 2
         and css.get('cancelled') == 1 and css.get('circuitRejected') == 1 and css.get('disposedValues') == 1, css)
    cfr = pm.get('frameReport') or {}
    cfs = cfr.get('sample') or {}
    want('combined profile: 24 샘플 · max <= 16.667 · overBudget 0', cfs.get('count') == 24 and num(cfs, 'max') <= 16.667 and cfs.get('overBudget') == 0 and cfr.get('budgetMs') == 16.667, cfr)
    want('combined: 비콘 오버레이 diff meanAbs>=0.2', num(pm.get('beaconDiff'), 'meanAbs') >= 0.2, pm.get('beaconDiff'))

    # ── dispose ──
    want('dispose: 어댑터 5개 · 전부 disposed · 멱등 보고 · glErrorAfter 0', disp.get('disposed') is True and disp.get('adapterCount') == 5
         and disp.get('kinds') == ['astra_csm_shadow_adapter', 'astra_csm_shadow_adapter', 'astra_csm_shadow_adapter', 'astra_resource_stream_adapter', 'astra_resource_stream_adapter']
         and all((r or {}).get('disposed') is True for r in (disp.get('reports') or [])) and disp.get('secondCallSameReports') is True and disp.get('glErrorAfter') in (0, None), disp)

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
