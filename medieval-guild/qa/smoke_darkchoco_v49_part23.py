#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.9.21 (차기 23탄) — Playwright + 실제 three.js r147 WebGL2 실렌더 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v49_part23.py \\
      [--shot /workspace/downloads/darkchoco-v49-part23.png]

qa/v49_part23_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js) WebGL2 로
  · ① 고속 대검 휘두르기 — 정적 점 샘플(뚫림) vs 이동 캡슐 스윕(#514 + 어댑터) 명중 실측
  · ② 이동 보스 철퇴 vs 회피 구르기 캡슐 — 캡슐-캡슐 스윕(#514 보수 피복 + 선분-선분 정밀 정련)
  · ③ 다중 적 스윕 우선순위 — 최초 접촉 t → priority → 거리 → id + 2D 타임라인 차트
  · ④ 통합 전투 장면 — Object3D 본 프레임 캡처 24프레임 스윙 + 보스 철퇴 vs 구르기 + 어댑터 통계
을 1920×1080 한 장으로 렌더·저장하고 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 진단 0 · three REVISION "147" · WebGL2
  · 모듈 id/version 49.21.0 · BLOCK_META kind combat · 코어 id 2종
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
    ap.add_argument('--shot', default='/workspace/downloads/darkchoco-v49-part23.png')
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
        page.goto(f'{base}/qa/v49_part23_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__V49 && (window.__V49.ready || window.__V49.error)', timeout=args.timeout * 1000, polling=120)
        err = page.evaluate('window.__V49.error')
        if err:
            print('BOOT ERROR:', err[:6000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__V49.info')
        print('INFO', json.dumps(info, ensure_ascii=False))

        ps = page.evaluate('window.__V49.probeSweep()')
        pm = page.evaluate('window.__V49.probeMace()')
        pp = page.evaluate('window.__V49.probePriority()')
        pc = page.evaluate('window.__V49.probeCombined()')
        print('PROBE_SWEEP', json.dumps(ps, ensure_ascii=False))
        print('PROBE_MACE', json.dumps(pm, ensure_ascii=False))
        print('PROBE_PRIORITY', json.dumps(pp, ensure_ascii=False))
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
    want('module id/version 49.21.0 · kind combat', mod.get('id') == 'darkchoco_astra_melee_ccd_adapter_v49' and mod.get('version') == '49.21.0' and mod.get('blockKind') == 'combat', mod)
    cids = mod.get('coreIds') or {}
    want('coreIds #514/#516', cids.get('advancedCcd') == 'astra_advanced_ccd_v1' and cids.get('engineIntegrationQa') == 'astra_engine_integration_rehearsal_v1', cids)

    cells = info.get('cells') or {}
    for key, stats in (('sweep L', (cells.get('sweep') or {}).get('statsL')), ('sweep R', (cells.get('sweep') or {}).get('statsR'))):
        want('%s not blank (mean>=5 std>=10)' % key, num(stats, 'mean') >= 5 and num(stats, 'std') >= 10, stats)
    sr = (cells.get('sweep') or {}).get('statsR') or {}
    want('sweep R: 금색 궤적/마커 흔적 (gold>=0.002 amber>=0.004 cyan>=0.003)', num(sr, 'gold') >= 0.002 and num(sr, 'amber') >= 0.004 and num(sr, 'cyan') >= 0.003, sr)
    for key, stats in (('mace A', (cells.get('mace') or {}).get('statsA')), ('mace B', (cells.get('mace') or {}).get('statsB'))):
        want('%s not blank (mean>=5 std>=10)' % key, num(stats, 'mean') >= 5 and num(stats, 'std') >= 10, stats)
    sb = (cells.get('mace') or {}).get('statsB') or {}
    want('mace B: 회피 초록/보스 주황 흔적 (green>=0.01 red>=0.01)', num(sb, 'green') >= 0.01 and num(sb, 'red') >= 0.01, sb)
    prs = (cells.get('priority') or {}).get('stats') or {}
    want('priority not blank (mean>=5 std>=10)', num(prs, 'mean') >= 5 and num(prs, 'std') >= 10, prs)
    want('priority: 청록/보라/호박 적 색 흔적', num(prs, 'cyan') + num(prs, 'purple') + num(prs, 'gold') >= 0.005, prs)
    pcs = (cells.get('priority') or {}).get('chartStats') or {}
    want('priority chart not blank (mean>=5 std>=10)', num(pcs, 'mean') >= 5 and num(pcs, 'std') >= 10, pcs)
    cbs = (cells.get('combined') or {}).get('stats') or {}
    want('combined not blank (mean>=5 std>=10) · not blown out (mean<=170)', num(cbs, 'mean') >= 5 and num(cbs, 'std') >= 10 and num(cbs, 'mean') <= 170, cbs)
    want('combined: 초록/주황/금색 흔적', num(cbs, 'green') >= 0.005 and num(cbs, 'red') >= 0.005 and num(cbs, 'gold') >= 0.003, cbs)

    # ── ① 고속 대검 스윕 vs 정적 점 샘플 ──
    want('sweep: hit · core possible · coreCalls 1 · refined', ps.get('hit') is True and ps.get('status') == 'hit' and ps.get('coreKind') == 'possible'
         and ps.get('coreCalls') == 1 and ps.get('refined') is True, (ps.get('status'), ps.get('coreKind')))
    want('sweep: t≈0.431818 · tExit≈0.613636 · span≈0.181818', abs(num(ps, 't') - 0.431818) < 0.002 and abs(num(ps, 'tExit') - 0.613636) < 0.002
         and abs(num(ps, 'contactSpan') - 0.181818) < 0.003, (ps.get('t'), ps.get('tExit'), ps.get('contactSpan')))
    hp = ps.get('hitPoint') or []
    nm = ps.get('normal') or []
    want('sweep: hitPoint [-0.24, 0.9, 0] · normal [-1,0,0] · distance = eff 0.4', len(hp) == 3 and abs(hp[0] + 0.24) < 0.002 and abs(hp[1] - 0.9) < 0.002 and abs(hp[2]) < 0.002
         and nm == [-1, 0, 0] and abs(num(ps, 'distance') - 0.4) < 1e-6 and abs(num(ps, 'effectiveRadius') - 0.4) < 1e-6
         and ps.get('bladeRadius') == 0.06 and ps.get('targetRadius') == 0.34, (hp, nm, ps.get('distance')))
    want('sweep: 정적 점 샘플은 뚫림 (staticDist 2.1 > eff 0.4 · core clear · miss)', ps.get('staticStatus') == 'miss' and ps.get('staticCoreKind') == 'clear'
         and abs(num(ps, 'staticDist') - 2.1) < 1e-6 and ps.get('staticMiss') is True, (ps.get('staticStatus'), ps.get('staticDist')))
    want('sweep: 1프레임 팁 이동 4.4m (고속)', abs(num(ps, 'weaponMaxSpeed') - 4.4) < 1e-6, ps.get('weaponMaxSpeed'))

    # ── ② 보스 철퇴 vs 회피 구르기 캡슐 ──
    want('mace: 정면 구르기 hit · t≈0.414609 · tExit≈0.585391 · span≈0.170783', pm.get('hitStatus') == 'hit' and abs(num(pm, 'hitT') - 0.414609) < 0.002
         and abs(num(pm, 'hitTExit') - 0.585391) < 0.003 and abs(num(pm, 'hitContactSpan') - 0.170783) < 0.004, (pm.get('hitT'), pm.get('hitTExit')))
    want('mace: 진입 거리 0.55 (=0.25+0.30) · 피격점·법선', abs(num(pm, 'hitDistance') - 0.55) < 1e-6 and abs(num(pm, 'capsuleRadius') - 0.25) < 1e-9 and abs(num(pm, 'rollRadius') - 0.3) < 1e-9
         and all(abs(a - b) < 0.003 for a, b in zip(pm.get('hitPoint') or [], [-0.279462, 0.5, 0.090909]))
         and all(abs(a - b) < 0.002 for a, b in zip(pm.get('hitNormal') or [], [-0.931541, 0, -0.363636])), (pm.get('hitPoint'), pm.get('hitNormal')))
    want('mace: #514 보수 피복 samples 5 · pad 0.15 · coreRadius 0.7 · coreCalls 5 · exactNodes>0', pm.get('samples') == 5 and abs(num(pm, 'coveragePad') - 0.15) < 1e-6
         and abs(num(pm, 'coreRadius') - 0.7) < 1e-6 and pm.get('coreCalls') == 5 and num(pm, 'exactNodes') > 0, (pm.get('samples'), pm.get('coveragePad'), pm.get('coreCalls')))
    want('mace: 측면 회피 구르기 → core clear · miss · contact false · t null', pm.get('dodgeStatus') == 'miss' and pm.get('dodgeCoreKind') == 'clear'
         and pm.get('dodgeContact') is False and pm.get('dodgeT') is None, (pm.get('dodgeStatus'), pm.get('dodgeCoreKind')))

    # ── ③ 다중 적 우선순위 ──
    order = pp.get('order') or []
    want('priority: 순서 C → B → A (rank 1,2,3)', [o.get('id') for o in order] == ['C', 'B', 'A'] and [o.get('rank') for o in order] == [1, 2, 3], [(o.get('id'), o.get('rank')) for o in order])
    want('priority: 동시 접촉 C/B t≈0.340909 동률 · priority 9 > 2 → C 먼저', pp.get('tieCB') is True and len(order) >= 2
         and abs(num(order[0], 't') - 0.340909) < 0.002 and abs(num(order[1], 't') - 0.340909) < 0.002
         and order[0].get('priority') == 9 and order[1].get('priority') == 2, [(o.get('id'), o.get('t'), o.get('priority')) for o in order])
    want('priority: A 는 늦은 t≈0.613636 (priority 10 이어도 3순위)', abs(num(order[2], 't') - 0.613636) < 0.002 and order[2].get('priority') == 10, order[2] if len(order) > 2 else None)
    want('priority: 구간 C[0.3409,0.4318] · B[0.3409,0.4773] · A[0.6136,0.75]', abs(num(order[0], 'tExit') - 0.431818) < 0.002 and abs(num(order[1], 'tExit') - 0.477273) < 0.002
         and abs(num(order[2], 'tExit') - 0.75) < 0.002, [(o.get('tExit')) for o in order])
    want('priority: best C · evaluated 3 · hitCount 3 · miss 0 · blocked false · coreCalls 3', pp.get('best') == 'C' and pp.get('evaluated') == 3 and pp.get('hitCount') == 3
         and pp.get('missCount') == 0 and pp.get('blocked') is False and pp.get('coreCalls') == 3, (pp.get('best'), pp.get('hitCount'), pp.get('coreCalls')))

    # ── ④ 통합 24프레임 ──
    want('combined: 24프레임 · 스윙 3회 · heroHits 21 (>=12) · hitFrames >= 8', pc.get('frames') == 24 and pc.get('swings') == 3 and num(pc, 'heroHits') >= 12
         and num(pc, 'heroHitFrames') >= 8 and pc.get('heroHits') == 21, (pc.get('frames'), pc.get('heroHits'), pc.get('heroHitFrames')))
    want('combined: 적 3종 E1·E2·E3 모두 명중 · maxTipSpeed ≈ 0.7017', sorted(pc.get('distinctTargets') or []) == ['E1', 'E2', 'E3'] and pc.get('distinctCount') == 3
         and abs(num(pc, 'maxTipSpeed') - 0.7017) < 0.002, (pc.get('distinctTargets'), pc.get('maxTipSpeed')))
    want('combined: 보스 철퇴 4회 검사 → hit 2 · miss(회피) 2 (clear, clear) · hit t≈0.4146', pc.get('rollTrials') == 4 and pc.get('rollHits') == 2 and pc.get('rollMisses') == 2
         and pc.get('rollDodgeKinds') == ['clear', 'clear'] and len(pc.get('rollHitTimes') or []) == 2
         and all(abs(t - 0.4146) < 0.002 for t in (pc.get('rollHitTimes') or [])), (pc.get('rollHits'), pc.get('rollDodgeKinds'), pc.get('rollHitTimes')))
    ast = pc.get('adapterStats') or {}
    want('combined: blockedFrames 0 · coreCalls 92 · adapter stats frames24/sweeps24/capsuleSweeps4/unresolved0/hits23', pc.get('blockedFrames') == 0 and pc.get('coreCalls') == 92
         and ast.get('frames') == 24 and ast.get('sweeps') == 24 and ast.get('capsuleSweeps') == 4 and ast.get('unresolved') == 0 and ast.get('hits') == 23
         and ast.get('coreCalls') == 92, (pc.get('coreCalls'), ast))

    # ── dispose ──
    want('dispose: 어댑터 3개 · 전부 disposed · 멱등 보고 · glErrorAfter 0', disp.get('disposed') is True and disp.get('adapterCount') == 3
         and disp.get('kinds') == ['astra_melee_sweep_adapter', 'astra_melee_sweep_adapter', 'astra_melee_sweep_adapter']
         and all((r or {}).get('disposed') is True for r in (disp.get('reports') or [])) and disp.get('secondCallSameReports') is True
         and disp.get('glErrorAfter') in (0, None), disp)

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
