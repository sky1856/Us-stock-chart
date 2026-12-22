#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.9.22 (차기 24탄) — Playwright + 실제 three.js r147 WebGL2 실렌더 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v49_part24.py \\
      [--shot /workspace/downloads/darkchoco-v49-part24.png]

qa/v49_part24_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js) WebGL2 로
  · ① 가시성 — 절두체 AABB 컬링 + 인증 불투명 오클루전 (#522): 컬링 없음(x-ray) vs 어댑터 cull 실측
  · ② 간접광 — RGB 6로브 프로브 → 헤미스피어 틴트·머티리얼 fill·셰이더 림(#524) 중립 vs 프로브 실측
  · ③ GPU 텍스처 논리 메모리 원장 + 모바일 150MB 예산 게이트 (#525): 8개 수용 145.33MiB → 9번째 거부 실측
  · ④ 통합 — 12프레임 카메라 이동 가시성 + 간접광 갱신 + 예산 원장 + #526 WebGPU/WebGL2 협상
을 1920×1080 한 장으로 렌더·저장하고 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 진단 0 · three REVISION "147" · WebGL2
  · 모듈 id/version 49.22.0 · BLOCK_META kind adaptive-graphics · 코어 id 4종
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
    ap.add_argument('--shot', default='/workspace/downloads/darkchoco-v49-part24.png')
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
        page.goto(f'{base}/qa/v49_part24_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__V49 && (window.__V49.ready || window.__V49.error)', timeout=args.timeout * 1000, polling=120)
        err = page.evaluate('window.__V49.error')
        if err:
            print('BOOT ERROR:', err[:6000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__V49.info')
        print('INFO', json.dumps(info, ensure_ascii=False))

        pv = page.evaluate('window.__V49.probeVisibility()')
        pi = page.evaluate('window.__V49.probeIndirect()')
        pf = page.evaluate('window.__V49.probeFootprint()')
        pc = page.evaluate('window.__V49.probeCombined()')
        print('PROBE_VISIBILITY', json.dumps(pv, ensure_ascii=False))
        print('PROBE_INDIRECT', json.dumps(pi, ensure_ascii=False))
        print('PROBE_FOOTPRINT', json.dumps(pf, ensure_ascii=False))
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

    def near(a, b, eps=1e-4):
        return isinstance(a, (int, float)) and isinstance(b, (int, float)) and abs(a - b) <= eps

    def near_list(xs, ys, eps=1e-4):
        return isinstance(xs, list) and isinstance(ys, list) and len(xs) == len(ys) and all(near(a, b, eps) for a, b in zip(xs, ys))

    if errors:
        fails.append('PAGE ERRORS: %s' % errors[:3])
    if console_errors:
        fails.append('CONSOLE ERRORS: %s' % console_errors[:3])
    want('three r147', info.get('revision') == '147', info.get('revision'))
    want('webgl2', info.get('webgl2') is True)
    want('glError 0', info.get('glError') in (0, None), info.get('glError'))
    want('glError after dispose 0', gl_after in (0, None), gl_after)
    want('programDiagnostics empty', info.get('programDiagnostics') == [], info.get('programDiagnostics'))
    want('programs >= 20', (info.get('programs') or 0) >= 20, info.get('programs'))
    mod = info.get('module') or {}
    want('module id/version 49.22.0 · kind adaptive-graphics', mod.get('id') == 'darkchoco_astra_adaptive_gfx_adapter_v49' and mod.get('version') == '49.22.0' and mod.get('blockKind') == 'adaptive-graphics', mod)
    cids = mod.get('coreIds') or {}
    want('coreIds #522/#524/#525/#526', cids.get('visibility') == 'astra_visibility_reference_v1' and cids.get('indirectLight') == 'astra_indirect_light_reference_v1'
         and cids.get('gpuTextureFootprint') == 'astra_gpu_texture_footprint_v1' and cids.get('webgpuNegotiation') == 'astra_webgpu_negotiation_v1', cids)

    cells = info.get('cells') or {}
    svl = (cells.get('visibility') or {}).get('statsL') or {}
    svr = (cells.get('visibility') or {}).get('statsR') or {}
    for key, stats in (('visibility L', svl), ('visibility R', svr)):
        want('%s not blank (mean>=5 std>=10)' % key, num(stats, 'mean') >= 5 and num(stats, 'std') >= 10, stats)
    want('visibility R: 벽(청색) 흔적 blue>=0.03 · cyan>=0.005', num(svr, 'blue') >= 0.03 and num(svr, 'cyan') >= 0.005, svr)
    want('visibility L: x-ray 벽 뒤 호박 표적 흔적 gold/amber>=0.0015', num(svl, 'gold') + num(svl, 'amber') >= 0.0015, svl)
    want('visibility L≠R (컬링 유무 시각 차이 mean 차≥2)', abs(num(svl, 'mean') - num(svr, 'mean')) >= 2.0, (svl.get('mean'), svr.get('mean')))

    sia = (cells.get('indirect') or {}).get('statsA') or {}
    sib = (cells.get('indirect') or {}).get('statsB') or {}
    for key, stats in (('indirect A', sia), ('indirect B', sib)):
        want('%s not blank (mean>=5 std>=10)' % key, num(stats, 'mean') >= 5 and num(stats, 'std') >= 10, stats)
    want('indirect B: 프로브 틴트로 청색 지배 (blue>=0.4, A 대비 +0.25)', num(sib, 'blue') >= 0.4 and num(sib, 'blue') - num(sia, 'blue') >= 0.25, (sia.get('blue'), sib.get('blue')))
    want('indirect B: 수정 fill/림 밝은 청록 흔적 (cyan>=0.01)', num(sib, 'cyan') >= 0.01, sib)

    sft = (cells.get('footprint') or {}).get('stats') or {}
    sfc = (cells.get('footprint') or {}).get('chartStats') or {}
    want('footprint not blank (mean>=5 std>=10)', num(sft, 'mean') >= 5 and num(sft, 'std') >= 10, sft)
    want('footprint: 다색 세그먼트(cyan·green·red·purple·gold 흔적)', num(sft, 'cyan') >= 0.008 and num(sft, 'green') >= 0.003 and num(sft, 'red') >= 0.008
         and num(sft, 'purple') >= 0.002 and num(sft, 'gold') >= 0.003, sft)
    want('footprint chart not blank (mean>=5 std>=10) · red 거부 블록>=0.03', num(sfc, 'mean') >= 5 and num(sfc, 'std') >= 10 and num(sfc, 'red') >= 0.03, sfc)

    scb = (cells.get('combined') or {}).get('stats') or {}
    want('combined not blank (mean>=5 std>=10) · not blown out (mean<=170)', num(scb, 'mean') >= 5 and num(scb, 'std') >= 10 and num(scb, 'mean') <= 170, scb)
    want('combined: 청색 조명 + 청록/주황 표적 흔적 (blue>=0.05 · cyan+amber>=0.002)', num(scb, 'blue') >= 0.05 and num(scb, 'cyan') + num(scb, 'amber') >= 0.002, scb)

    # ── ① 가시성 — 절두체 컬링 + 인증 오클루전 ──
    counts = pv.get('counts') or {}
    want('vis: counts visible 3 · frustum 3 · occluded 2 · occluderTests 5 · coreCalls 13', counts.get('visible') == 3 and counts.get('frustumCulled') == 3
         and counts.get('occluded') == 2 and counts.get('occluderTests') == 5 and counts.get('coreCalls') == 13, counts)
    want('vis: visibleIds front·beside·above', pv.get('visibleIds') == ['front', 'beside', 'above'], pv.get('visibleIds'))
    want('vis: occludedIds behind1·behind2 ← wall (같은 프레임 #522 certifiedOccluded)', pv.get('occludedIds') == ['behind1', 'behind2']
         and pv.get('occludedBy') == ['wall', 'wall'], (pv.get('occludedIds'), pv.get('occludedBy')))
    want('vis: frustumIds offRight·offLeft·behindCam', pv.get('frustumIds') == ['offRight', 'offLeft', 'behindCam'], pv.get('frustumIds'))
    want('vis: cull 반영 hiddenCount 5 · shownCount 3 · totalTargets 8 · frame 1', pv.get('hiddenCount') == 5 and pv.get('shownCount') == 3
         and pv.get('totalTargets') == 8 and pv.get('frame') == 1, (pv.get('hiddenCount'), pv.get('shownCount')))
    occ = pv.get('occluder') or {}
    want('vis: occluder wall 화면사각형 ≈[0.348,0.417]~[0.652,0.788] · far≈13.02 · source mesh',
         near_list(occ.get('min'), [0.348432, 0.416547], 2e-3) and near_list(occ.get('max'), [0.651568, 0.787509], 2e-3)
         and near(num(occ, 'far'), 13.018388, 2e-3) and occ.get('source') == 'mesh', occ)
    want('vis: activeOccluders 1 (호스트 인증 오클루더)', pv.get('activeOccluders') == 1, pv.get('activeOccluders'))

    # ── ② 간접광 — 6로브 프로브 → 존 틴트 + fill + 셰이더 림 ──
    tint = pi.get('tint') or {}
    want('indirect: sky ≈ [0.151, 0.287, 0.575] · ground ≈ [0.363, 0.197, 0.091] · ambient ≈ [0.386, 0.265, 0.370] (scale 0.95)',
         near_list(tint.get('sky'), [0.151197, 0.287275, 0.574549], 2e-4) and near_list(tint.get('ground'), [0.362873, 0.196556, 0.090718], 2e-4)
         and near_list(tint.get('ambient'), [0.385553, 0.264595, 0.370433], 2e-4) and near(num(pi, 'zoneScale'), 0.95, 1e-9), tint)
    sb = pi.get('skyHexB') or {}
    want('indirect: HemisphereLight.color 가 sky 틴트와 일치 (실제 라이트 색 갱신)', near_list([sb.get('r'), sb.get('g'), sb.get('b')], tint.get('sky') or [], 1e-6), sb)
    mats = pi.get('materials') or {}
    want('indirect: 머티리얼 4종 모두 셰이더 림 주입(rimInjected true) · rimPower 2.2/1.9/2.1/1.8',
         set(mats.keys()) == {'stone', 'bronze', 'cloth', 'crystal'} and all((m or {}).get('rimInjected') is True for m in mats.values())
         and near(num(mats.get('stone') or {}, 'rimPower'), 2.2) and near(num(mats.get('bronze') or {}, 'rimPower'), 1.9)
         and near(num(mats.get('cloth') or {}, 'rimPower'), 2.1) and near(num(mats.get('crystal') or {}, 'rimPower'), 1.8), {k: v.get('rimInjected') for k, v in mats.items()})
    crystal_m = mats.get('crystal') or {}
    stone_m = mats.get('stone') or {}
    want('indirect: crystal fill ≈ [0.0239, 0.1922, 0.5715] · stone fill ≈ [0.0346, 0.0744, 0.1878] (원래 emissive + 간접광 가산)',
         near_list(crystal_m.get('fill'), [0.023908, 0.192159, 0.571525], 2e-4) and near_list(stone_m.get('fill'), [0.034561, 0.074426, 0.187796], 2e-4), (crystal_m.get('fill'), stone_m.get('fill')))
    ist = pi.get('stats') or {}
    want('indirect: stats probes 1 · materials 4 · zones 1 · zoneUpdates 1 · materialUpdates 8 · coreCalls 62',
         ist.get('probes') == 1 and ist.get('materials') == 4 and ist.get('zones') == 1 and ist.get('zoneUpdates') == 1
         and ist.get('materialUpdates') == 8 and ist.get('coreCalls') == 62, ist)

    # ── ③ GPU 텍스처 원장 + 150MB 예산 게이트 ──
    fb = pf.get('budget') or {}
    want('footprint: 8개 수용 152,393,048B = 145.333 MiB / 150 MiB (157,286,400B) · 96.9% · 남은 4,893,352B',
         fb.get('budgetMB') == 150 and fb.get('budgetBytes') == 157286400 and fb.get('usedBytes') == 152393048 and near(num(fb, 'usedMB'), 145.333336, 1e-4)
         and fb.get('remainingBytes') == 4893352 and near(num(fb, 'utilization'), 0.968889, 1e-5) and fb.get('count') == 8 and fb.get('withinBudget') is True, fb)
    admitted = pf.get('admitted') or []
    want('footprint: admitted 8개 (hero_albedo·hero_normal·hero_armor·hero_orm·boss_albedo·boss_normal·town_atlas·env_probe)',
         [a.get('id') for a in admitted] == ['hero_albedo', 'hero_normal', 'hero_armor', 'hero_orm', 'boss_albedo', 'boss_normal', 'town_atlas', 'env_probe']
         and all(a.get('bytes') is not None and a.get('levels', 0) >= 10 for a in admitted[:1]), [a.get('id') for a in admitted])
    rej = pf.get('rejected') or {}
    want('footprint: 9번째 lair_detail 2048² rgba8 mips12 = 21.33 MiB → projected 166.67 MiB · over 17,476,268B (16.67 MiB) · budget-exceeded',
         rej.get('id') == 'lair_detail' and rej.get('reason') == 'budget-exceeded' and rej.get('bytes') == 22369620 and near(num(rej, 'mib'), 21.333332, 1e-4)
         and rej.get('projectedBytes') == 174762668 and near(num(rej, 'projectedMB'), 166.666668, 1e-4) and rej.get('overByBytes') == 17476268
         and near(num(rej, 'overByMB'), 16.666668, 1e-4), rej)
    ast = pf.get('adapterStats') or {}
    want('footprint: 원장 미등록(거부 후에도 textures 8개) · stats measured 9 admitted 8 rejectedBudget 1 coreCalls 9',
         len(pf.get('textures') or []) == 8 and ast.get('measured') == 9 and ast.get('admitted') == 8
         and ast.get('rejectedBudget') == 1 and ast.get('coreCalls') == 9, ast)

    # ── ④ 통합 — 12프레임 + 간접광 + 예산 + #526 협상 ──
    want('combined: 12프레임 누적 visible 38 · occluded 17 · frustum 5 · visCoreCalls 112', pc.get('frames') == 12 and pc.get('visible') == 38
         and pc.get('occluded') == 17 and pc.get('frustum') == 5 and pc.get('visCoreCalls') == 112, (pc.get('visible'), pc.get('occluded'), pc.get('frustum'), pc.get('visCoreCalls')))
    flog = pc.get('framesLog') or []
    want('combined: 프레임 로그 12개 · 합 visible 38/occluded 17/frustum 5 (5표적×12=60) · 마지막 프레임 4/0/1',
         len(flog) == 12 and sum(x.get('visible', 0) for x in flog) == 38 and sum(x.get('occluded', 0) for x in flog) == 17
         and sum(x.get('frustum', 0) for x in flog) == 5 and flog[-1].get('visible') == 4 and flog[-1].get('occluded') == 0 and flog[-1].get('frustum') == 1, flog)
    vs = pc.get('visStats') or {}
    want('combined: visStats frames 12 · evaluated 60 · cullCalls 12 · occluderTests 52 · coreCalls 112',
         vs.get('frames') == 12 and vs.get('evaluated') == 60 and vs.get('cullCalls') == 12 and vs.get('occluderTests') == 52 and vs.get('coreCalls') == 112, vs)
    ins_s = pc.get('indStats') or {}
    want('combined: 간접광 갱신 zone 13 · material 26 · coreCalls 260 · indCoreCalls 240 (12프레임 6+7+7)',
         ins_s.get('zoneUpdates') == 13 and ins_s.get('materialUpdates') == 26 and ins_s.get('coreCalls') == 260 and pc.get('indCoreCalls') == 240, ins_s)
    fbud = pc.get('footBudget') or {}
    frej = pc.get('footRejected') or {}
    want('combined: 예산 7개 수용 124.0 MiB → 8번째 vista_bake(4096² 64 MiB) 거부 · projected 188.0 MiB · over 38.0 MiB',
         fbud.get('count') == 7 and near(num(fbud, 'usedMB'), 124.000004, 1e-4) and (pc.get('footAdmitted') or []) == ['hero_albedo', 'env_probe', 'town_atlas', 'hero_orm', 'boss_albedo', 'boss_normal', 'env_city']
         and frej.get('id') == 'vista_bake' and frej.get('reason') == 'budget-exceeded' and near(num(frej, 'mib'), 64, 1e-6)
         and near(num(frej, 'projectedMB'), 188.000004, 1e-4) and near(num(frej, 'overByMB'), 38.000004, 1e-4), (fbud.get('usedMB'), frej))
    be = pc.get('backend') or {}
    inj = be.get('injectedWebgpu') or {}
    rbr = be.get('realBrowser') or {}
    want('combined #526: (a) 주입 WebGPU 능력 → kind webgpu · decision use-webgpu · device 연결', inj.get('kind') == 'webgpu'
         and inj.get('decision') == 'use-webgpu' and inj.get('hasDevice') is True, inj)
    want('combined #526: (b) 실제 브라우저 → WebGL2 폴백 판단 kind webgl · reason no-adapter/unavailable · decision fallback-webgl2 · context 연결',
         rbr.get('kind') == 'webgl' and rbr.get('reason') in ('no-adapter', 'unavailable') and rbr.get('decision') == 'fallback-webgl2'
         and rbr.get('fallbackUsed') is True and rbr.get('hasContext') is True, rbr)
    bd = pc.get('backendDecision') or {}
    want('combined #526: backendDecision 최종 = (b) webgl 폴백 · negotiationIndex 2', bd.get('negotiated') is True and bd.get('kind') == 'webgl'
         and bd.get('webgl2Fallback') is True and bd.get('decision') == 'fallback-webgl2' and bd.get('negotiationIndex') == 2, bd)

    # ── dispose ──
    want('dispose: 어댑터 7개 전부 disposed · kinds 일치 · 멱등 보고 · glErrorAfter 0', disp.get('disposed') is True and disp.get('adapterCount') == 7
         and disp.get('kinds') == ['astra_visibility_adapter', 'astra_indirect_light_adapter', 'astra_gpu_footprint_backend_adapter',
                                   'astra_visibility_adapter', 'astra_indirect_light_adapter', 'astra_gpu_footprint_backend_adapter', 'astra_gpu_footprint_backend_adapter']
         and all((r or {}).get('disposed') is True for r in (disp.get('reports') or []))
         and disp.get('secondCallSameReports') is True and disp.get('glErrorAfter') in (0, None), disp.get('kinds'))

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
