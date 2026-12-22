#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.9.19 (차기 21탄) — Playwright + 실제 three.js r147 WebGL2 실렌더 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v49_part21.py \\
      [--shot /workspace/downloads/darkchoco-v49-part21.png]

qa/v49_part21_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js) WebGL2 로
  · ① Swept CCD    — #508 동적 스냅샷 + #502 traceProjectile: 고속 화살 명중(점 샘플 미검출=뚫림 대조) · 벽 OBB 차단 · 이동 표적 delta 스윕
  · ② 관통·세대번호 — pierce 1/0/3 · excludeSlots · 스냅샷 후 슬롯 재사용(gen 2) stale skip → gen 2 커밋 · 원장 중복 skip
  · ③ 고정 스텝 리플레이 — #509 astra_replay_core_v1 120틱 1막 전투/보스전: 재기록 동일 · verify ok 120/120 · 발산 tick 37 · 오류 tick 50/64 격리 · -0→+0
  · ④ 통합 전투 장면  — 8프레임 스커미시(화살/파이어볼·pierce 2·사망 슬롯 해제·벽 OBB) + 30틱 통합 리플레이 테이프 검증
을 1920×1080 한 장으로 렌더·저장하고 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 진단 0 · three REVISION "147" · WebGL2
  · 모듈 id/version 49.19.0 · BLOCK_META kind combat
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
    ap.add_argument('--shot', default='/workspace/downloads/darkchoco-v49-part21.png')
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
        page.goto(f'{base}/qa/v49_part21_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__V49 && (window.__V49.ready || window.__V49.error)', timeout=args.timeout * 1000, polling=120)
        err = page.evaluate('window.__V49.error')
        if err:
            print('BOOT ERROR:', err[:6000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__V49.info')
        print('INFO', json.dumps(info, ensure_ascii=False))

        pc = page.evaluate('window.__V49.probeCcd()')
        pp = page.evaluate('window.__V49.probePierce()')
        pr = page.evaluate('window.__V49.probeReplay()')
        pm = page.evaluate('window.__V49.probeCombined()')
        print('PROBE_CCD', json.dumps(pc, ensure_ascii=False))
        print('PROBE_PIERCE', json.dumps(pp, ensure_ascii=False))
        print('PROBE_REPLAY', json.dumps(pr, ensure_ascii=False))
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
    want('module id/version 49.19.0 · kind combat', mod.get('id') == 'darkchoco_astra_combat_adapter_v49' and mod.get('version') == '49.19.0' and mod.get('blockKind') == 'combat', mod)
    cids = mod.get('coreIds') or {}
    want('coreIds #502/#508/#509', cids.get('physicsCcd') == 'astra_physics_ccd_v49' and cids.get('dynamicCcdBroadphase') == 'astra_dynamic_ccd_broadphase_v49' and cids.get('replayCore') == 'astra_replay_core_v1', cids)

    cells = info.get('cells') or {}
    for key in ('ccd', 'pierce'):
        sts = (cells.get(key) or {}).get('stats') or {}
        for s in ('a', 'b', 'c'):
            v = sts.get(s) or {}
            want('%s strip %s not blank (mean>=5 std>=10)' % (key, s), num(v, 'mean') >= 5 and num(v, 'std') >= 10, v)
    rs = (cells.get('replay') or {}).get('sceneStats') or {}
    want('replay 3D scene not blank (mean>=5 std>=10)', num(rs, 'mean') >= 5 and num(rs, 'std') >= 10, rs)
    rc = (cells.get('replay') or {}).get('chartStats') or {}
    want('replay chart not blank (mean>=4 std>=8)', num(rc, 'mean') >= 4 and num(rc, 'std') >= 8, rc)
    cs = (cells.get('combined') or {}).get('stats') or {}
    want('combined not blank (mean>=5 std>=10)', num(cs, 'mean') >= 5 and num(cs, 'std') >= 10, cs)
    want('combined not blown out (mean<=170)', num(cs, 'mean') <= 170, cs)

    # ── ① CCD ──
    ar = pc.get('arrow') or {}
    want('ccd A: 고속 화살 명중 stopKind actor · hits 1 · slot 0 gen 1 live', ar.get('stopKind') == 'actor' and ar.get('hitCount') == 1 and ar.get('slot') == 0 and ar.get('generation') == 1 and ar.get('live') is True, ar)
    want('ccd A: t 0.47 · travel 7.52 · point (-0.48,0.9,0) · normal (-1,0,0)', abs(num(ar, 't') - 0.47) < 1e-6 and abs(num(ar, 'travel') - 7.52) < 1e-4
        and abs(ar['point'][0] + 0.48) < 1e-6 and abs(ar['point'][1] - 0.9) < 1e-6 and abs(ar['normal'][0] + 1) < 1e-6, ar)
    want('ccd A: radius 0.06 · pierce 0 · naive 샘플 미검출 · candidates 1/1', ar.get('radius') == 0.06 and ar.get('pierce') == 0 and ar.get('naiveHit') is False
        and (ar.get('candidates') or {}).get('candidates') == 1 and (ar.get('candidates') or {}).get('total') == 1, ar.get('candidates'))
    wl = pc.get('wall') or {}
    want('ccd B: 벽 OBB 차단 stopKind wall · id stone_wall · hits 0', wl.get('stopKind') == 'wall' and wl.get('id') == 'stone_wall' and wl.get('hitCount') == 0, wl)
    want('ccd B: t 0.49 · point (-0.16,0.9,0) · normal (-1,0,0)', abs(num(wl, 't') - 0.49) < 1e-6 and abs(wl['point'][0] + 0.16) < 1e-6 and abs(wl['normal'][0] + 1) < 1e-6, wl)
    mv = pc.get('moving') or {}
    want('ccd C: 이동 표적 스윕 stopKind actor · t 0.4241 · point x -0.4554 z 0 · 축 z@hit -0.1518', mv.get('stopKind') == 'actor' and abs(num(mv, 't') - 0.4241) < 1e-4
        and abs(mv['point'][0] + 0.4554) < 1e-4 and abs(mv['point'][2]) < 1e-6 and abs(num(mv, 'actorZAtHit') + 0.1518) < 1e-4 and mv.get('deltaZ') == 2, mv)
    want('ccd C: normal 단위벡터 · x<0', abs(sum(x * x for x in mv['normal']) - 1.0) < 1e-3 and mv['normal'][0] < 0, mv.get('normal'))
    md = pc.get('markerDiffs') or {}
    for s in ('a', 'b', 'c'):
        want('ccd %s overlay diff (meanAbs>=0.15)' % s, num(md.get(s), 'meanAbs') >= 0.15, md.get(s))

    # ── ② 관통·세대번호·원장 ──
    ppd = pp.get('pierce') or {}
    p1 = ppd.get('p1') or {}
    want('pierce 1: hits 2 [0,1] stopSlot 1 remPierce 0 · points (-0.48, 3.52)', p1.get('hitCount') == 2 and p1.get('slots') == [0, 1] and p1.get('stopSlot') == 1 and p1.get('remainingPierce') == 0
        and abs(p1['points'][0][0] + 0.48) < 1e-6 and abs(p1['points'][1][0] - 3.52) < 1e-6, p1)
    p3 = ppd.get('p3') or {}
    want('pierce 3: hits 3 · stopped false · rem 0', p3.get('hitCount') == 3 and p3.get('stopped') is False and p3.get('remainingPierce') == 0, p3)
    p0 = ppd.get('p0') or {}
    want('pierce 0: hits 1 · stopSlot 0', p0.get('hitCount') == 1 and p0.get('stopSlot') == 0, p0)
    ex = ppd.get('exclude') or {}
    want('excludeSlots [0]: hits 2 [1,2] stopSlot 2 · candidates 2', ex.get('hitCount') == 2 and ex.get('slots') == [1, 2] and ex.get('stopSlot') == 2 and ex.get('candidateCount') == 2, ex)
    gn = pp.get('generation') or {}
    want('generation: old hit slot 3 gen 1 → oldCommit committed 1 · skipped 1 stale-generation (slot 4 커밋)', (gn.get('oldHit') or {}).get('slot') == 3 and (gn.get('oldHit') or {}).get('generation') == 1
        and (gn.get('oldCommit') or {}).get('committed') == 1 and (gn.get('oldCommit') or {}).get('skipped') == 1 and (gn.get('oldCommit') or {}).get('skippedReason') == 'stale-generation'
        and (gn.get('oldCommit') or {}).get('committedSlot') == 4, gn.get('oldCommit'))
    want('generation: new hit slot 3 gen 2 metaGen 2 · point x 0.32 → newCommit committed 1 gen 2 · skipped ledger', (gn.get('newHit') or {}).get('slot') == 3 and (gn.get('newHit') or {}).get('generation') == 2
        and (gn.get('newHit') or {}).get('metaGen') == 2 and abs(gn['newHit']['point'][0] - 0.32) < 1e-6
        and (gn.get('newCommit') or {}).get('committed') == 1 and (gn.get('newCommit') or {}).get('committedGen') == 2 and (gn.get('newCommit') or {}).get('skippedReason') == 'ledger', gn.get('newCommit'))
    lg = gn.get('ledger') or {}
    want('generation ledger: has(3,1) old 커밋 후 false → 새 gen 2 기록 후 true(구 세대=처리됨) · has(3,2) true · has(4,1) true',
         lg.get('hasOldAfterOldCommit') is False and lg.get('hasOldAfterNewCommit') is True and lg.get('hasNew') is True and lg.get('hasSlot4') is True, lg)
    ld = pp.get('ledger') or {}
    want('ledger: 첫 커밋 1/0 → 재커밋 0 커밋 · 1 skip(ledger) · 원장 재추적 hits 0 stopped false', (ld.get('first') or {}).get('committed') == 1 and (ld.get('first') or {}).get('skipped') == 0
        and (ld.get('second') or {}).get('committed') == 0 and (ld.get('second') or {}).get('skipped') == 1 and (ld.get('second') or {}).get('reason') == 'ledger'
        and (ld.get('retraceWithLedger') or {}).get('hitCount') == 0 and (ld.get('retraceWithLedger') or {}).get('stopped') is False, ld)
    md2 = pp.get('markerDiffs') or {}
    for s in ('a', 'b', 'c'):
        want('pierce %s overlay diff (meanAbs>=0.15)' % s, num(md2.get(s), 'meanAbs') >= 0.15, md2.get(s))

    # ── ③ 리플레이 ──
    rp = pr.get('replay') or {}
    want('replay: 120틱 · seed 0xC0FFEE · stepMs 16.6667 · 결정론(재기록 동일)', rp.get('tapeTicks') == 120 and rp.get('seed') == 0xC0FFEE and abs(num(rp, 'stepMs') - 16.6667) < 1e-9 and rp.get('deterministic') is True, (rp.get('tapeTicks'), rp.get('seed'), rp.get('deterministic')))
    want('replay: verify ok · ticks 120 · lastHash 8hex', rp.get('verifyOk') is True and rp.get('ticks') == 120 and isinstance(rp.get('lastHash'), str) and len(rp.get('lastHash')) == 8, (rp.get('verifyOk'), rp.get('ticks')))
    fs = rp.get('finalState') or {}
    want('replay 최종 상태: tick 120 · boss phase 2 · hits 17 · rolls 40', fs.get('tick') == 120 and fs.get('bossPhase') == 2 and fs.get('hits') == 17 and fs.get('rolls') == 40, fs)
    dv = rp.get('divergence') or {}
    want('replay 발산: hash-divergence · divergenceTick 37 · tick 37 · errorTick null', dv.get('ok') is False and dv.get('kind') == 'hash-divergence' and dv.get('divergenceTick') == 37 and dv.get('tick') == 37 and dv.get('errorTick') is None, dv)
    er = rp.get('error') or {}
    want('replay 오류 격리: step-or-state-error · errorTick 50 · tick 50 · reason boom', er.get('ok') is False and er.get('kind') == 'step-or-state-error' and er.get('errorTick') == 50 and er.get('tick') == 50 and er.get('reason') == 'boom', er)
    want('replay NaN tick 64 격리 · tryRecord tick 50 (던지지 않음)', rp.get('nanErrorTick') == 64 and (rp.get('tryRecord') or {}).get('ok') is False and (rp.get('tryRecord') or {}).get('tick') == 50 and (rp.get('tryRecord') or {}).get('kind') == 'step-or-state-error', (rp.get('nanErrorTick'), rp.get('tryRecord')))
    mz = rp.get('minusZero') or {}
    want('-0→+0 정규화: 테이프 동일 · verify ok · normalizeZero', mz.get('tapesIdentical') is True and mz.get('verifyOk') is True and mz.get('normalized') is True, mz)
    cmp = rp.get('compareTapes') or {}
    want('compareTapes: equal · firstMismatchTick null', cmp.get('equal') is True and cmp.get('firstMismatchTick') is None, cmp)
    cst = pr.get('chartStats') or {}
    want('replay chart: green(일치) > 0.05 · red(발산)>0.0005 · amber(오류)>0.0005', num(cst, 'green') >= 0.05 and num(cst, 'red') >= 0.0005 and num(cst, 'amber') >= 0.0005, cst)

    # ── ④ 통합 ──
    cb = pm.get('combined') or {}
    want('combined: 8프레임 · traces 9(주 8 + 장벽 빗나간 화살 1) · committed >= 6 · wallBlocks 1 · stats.frames 9 · commits 9', cb.get('frames') == 8 and cb.get('traces') == 9 and num(cb, 'committed') >= 6 and cb.get('wallBlocks') == 1
        and (cb.get('stats') or {}).get('frames') == 9 and (cb.get('stats') or {}).get('commits') == 9 and (cb.get('stats') or {}).get('wallBlocks') == 1, (cb.get('frames'), cb.get('traces'), cb.get('committed'), cb.get('wallBlocks'), cb.get('stats')))
    want('combined: 적 hp 감소(해골 하나라도 <26) · events 에 hit·wall 포함 · 처치 >= 1', any(v < 26 for k, v in (cb.get('hp') or {}).items() if int(k) in (1, 2, 3))
        and any(ev.get('kind') == 'hit' for ev in (cb.get('events') or [])) and any(ev.get('kind') == 'wall' for ev in (cb.get('events') or [])) and num(cb, 'kills') >= 1, cb.get('hp'))
    crp = cb.get('replay') or {}
    want('combined 통합 리플레이: 30틱 ok · hits>=1 · hp<40 · 발산 tick 17 · 결정론', crp.get('ok') is True and crp.get('ticks') == 30 and num(crp, 'hits') >= 1 and num(crp, 'hp') < 40 and crp.get('divergenceTick') == 17 and crp.get('deterministic') is True, crp)
    want('combined effects diff (meanAbs>=0.15)', num(pm.get('fxDiff'), 'meanAbs') >= 0.15, pm.get('fxDiff'))

    # ── dispose ──
    want('dispose: glErrorAfter 0 · remainingActors/Walls 0', disp.get('glErrorAfter') in (0, None) and disp.get('remainingActors') == 0 and disp.get('remainingWalls') == 0, disp)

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
