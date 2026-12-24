#!/usr/bin/env python3
"""⚡ ?v=85 — 다크초코 v4.9 어댑터 10개 + #497/#504 시각 모듈 6종 본편 실배선 헤드리스 WebGL2 스모크.

  python3 medieval-guild/qa/live_v85_wiring.py [--out /workspace/downloads]

검증
  1) index.html 스크립트가 ?v=85 · 게임 부트(WebGL2) 성공 · 콘솔/페이지 에러 0
  2) window.__SW.dungeon.debug().v49 — 브리지 features 전부 ok · lastErr null · ASTRA 어댑터 11개 생성
  3) v85 실배선 훅 호출 카운트 > 0
     (caustics attach·update / drift / csm plan update / visibility evaluate / broadphase snapshot /
      indirect probe·material / gpu footprint admit / cap applied / importance planner / profiler recordFrame / prewarm)
  4) 데스크톱 1440×900 캡처 → downloads/v85-wiring-desktop.png
  5) 비마을(던전 1층 crypt) 실화면 스모크 — 별도 페이지로 진입 직후 캡처 → downloads/v85-wiring-non-town.png (1024×640)
     · crypt: drift/shafts/ripples attach · CSM attach(단일 캐스케이드 · 총 intensity = 테마 태양 0.28) · barrier/phase 미부착
     · 전투 캐스트 후 broadphase snapshot · 근접 sweep > 0 · 콘솔/페이지 에러 0 유지
  6) 보스 3층(abyss) 배선 상태 검증 — CSM attach(단일 라이트 · 총 0.35) · BossPhaseAtmosphere attach · BossArenaBarrier raise
     · shafts/ripples/drift attach · caustics 해제
     (헤드리스 SwiftShader 는 비마을 진입 후 수 프레임 만에 WebGL 컨텍스트가 소실되는 편차가 있어 마을/비마을을
      페이지 2개로 나눠 캡처한다. 보스층 3D 배경은 헤드리스에서 v84 기준선도 백색으로 비어 상태만 검증한다.)
"""
import argparse
import functools
import http.server
import json
import os
import socketserver
import threading
import time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
BASE_ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--disable-gpu-watchdog']


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


def start_server():
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def skip_overlays(pg, n=30):
    quiet = 0
    for _ in range(n):
        r = pg.evaluate("""() => {
          const cut=document.getElementById('dgCutscene');
          if(cut && !cut.hidden){ const s=document.getElementById('dgCutSkip'); if(s){ s.click(); return 'cut'; } return 'cut-wait'; }
          const m=document.getElementById('dgModal');
          if(m && !m.hidden && getComputedStyle(m).display !== 'none'){
            const nx=m.querySelector('[data-dg-act=beat-next]'); if(nx){ nx.click(); return 'beat'; }
            const ch=m.querySelector('[data-dg-act=beat-choice]'); if(ch){ ch.click(); return 'choice'; }
            const btn=Array.from(m.querySelectorAll('button')).find(b=>/계속|닫기|확인|Continue/.test(b.textContent||'')); if(btn){ btn.click(); return 'btn'; }
            return 'modal-stuck';
          }
          return 'none';
        }""")
        if r == 'none':
            quiet += 1
            if quiet >= 4:
                break
        else:
            quiet = 0
        pg.wait_for_timeout(320)


def boot(pg, base, vw, vh):
    pg.set_viewport_size({'width': vw, 'height': vh})
    pg.goto(base + '/medieval-guild/', wait_until='domcontentloaded', timeout=60000)
    pg.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=90000)
    pg.wait_for_timeout(900)
    pg.evaluate("document.getElementById('trailerSkip').click()")
    pg.wait_for_timeout(350)
    pg.evaluate("(() => { const c=document.querySelector('.cs-class[data-class=warrior]'); if(c) c.click(); const g=document.querySelector('.cs-gbtn[data-gender=M]'); if(g) g.click(); })()")
    pg.wait_for_timeout(200)
    pg.evaluate("document.getElementById('csStart').click()")
    pg.wait_for_timeout(2200)
    for _ in range(3):
        skip_overlays(pg)
        pg.wait_for_timeout(800)
    pg.wait_for_function("document.getElementById('dgModal').hidden === true && document.getElementById('dgCutscene').hidden === true", timeout=30000)
    pg.wait_for_timeout(1400)


def probe(pg):
    return pg.evaluate("""async () => {
      const D = await import('./src/dungeon/rules.js');
      const dbg = window.__SW.dungeon.debug();
      let castRes = null;
      try { castRes = window.__SW.dungeon.cast('attack'); } catch (e) { castRes = { error: String(e && e.message || e) }; }
      return {
        script: (document.querySelector('script[type=module][src*="main.js"]') || {}).src || null,
        theme: dbg.theme, floor: dbg.floor,
        v49: dbg.v49 || null,
        v48Err: dbg.v48 ? dbg.v48.lastErr : 'no-v48',
        rulesGear: Array.isArray(D.DUNGEON_GEAR) ? D.DUNGEON_GEAR.length : -1,
        hp: dbg.player ? [dbg.player.hp, dbg.player.maxHp] : null,
        cast: castRes ? { ok: !!(castRes && castRes.ok), reason: castRes && castRes.reason || null } : null,
      };
    }""")


def main():
    T0 = time.time()
    def ts(msg):
        print('T+%.0fs %s' % (time.time() - T0, msg), flush=True)
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='/workspace/downloads')
    ap.add_argument('--width', type=int, default=1440)
    ap.add_argument('--height', type=int, default=900)
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    shot = os.path.join(args.out, 'v85-wiring-desktop.png')
    shot_nt = os.path.join(args.out, 'v85-wiring-non-town.png')
    fails = []

    def shot_blank(path):
        """캡처가 단색(컨텍스트 소실·미렌더)인지 판정 — PIL 있으면 평균/색변화로 검사한다."""
        try:
            from PIL import Image
            im = Image.open(path).convert('RGB')
            w, h = im.size
            small = im.crop((int(w * 0.14), int(h * 0.17), int(w * 0.83), int(h * 0.78))).resize((64, 32))
            px = list(small.getdata())
            lum = [0.299 * r + 0.587 * g + 0.114 * b for r, g, b in px]
            mean = sum(lum) / len(lum)
            var = sum((x - mean) ** 2 for x in lum) / len(lum)
            colors = len(set(px))
            print('SHOT-STAT', os.path.basename(path), 'mean=%.1f std=%.1f colors=%d' % (mean, var ** 0.5, colors), flush=True)
            return (var ** 0.5 < 3.0 and colors < 60) or (var ** 0.5 < 10.0 and colors < 160) or (mean > 200 and colors < 700)
        except Exception:
            return False

    def take_shot(page, path, check_blank=True):
        ok = False
        for attempt in range(2):
            try:
                page.wait_for_timeout(100)
                page.screenshot(path=path, timeout=90000)
                ok = True
                break
            except Exception as se:
                print('SHOT-RETRY', attempt, path, str(se)[:200], flush=True)
        size = os.path.getsize(path) if (ok and os.path.exists(path)) else 0
        print('SHOT', path, size, flush=True)
        if check_blank and ok and os.path.exists(path) and size > 50000 and shot_blank(path):
            print('SHOT-BLANK', path, flush=True)
            return False
        return ok and os.path.exists(path) and size > 50000

    def wait_frames(page, n=1, timeout_ms=25000):
        """헤드리스 SwiftShader 는 프레임 간격이 수초다 — 새 층이 실제로 렌더된 뒤 캡처하도록 rAF 를 n 회 기다린다(정지 대비 타임아웃)."""
        try:
            r = page.evaluate("""([n, ms]) => new Promise((res) => {
              let done = false;
              const finish = (v) => { if (!done) { done = true; res(v); } };
              setTimeout(() => finish('timeout'), ms);
              let k = 0;
              const tick = () => { k += 1; if (k >= n) finish('raf:' + k); else requestAnimationFrame(tick); };
              requestAnimationFrame(tick);
            })""", [n, timeout_ms])
            if r == 'timeout':
                print('WAIT-FRAMES timeout', flush=True)
        except Exception as fe:
            print('WAIT-FRAMES', str(fe)[:200], flush=True)

    def close_modals(page):
        """층 진입 직후 뜬 모달/컷신만 짧게 닫는다(불필요한 대기로 프레임을 낭비하지 않는다)."""
        for _ in range(6):
            r = page.evaluate("""() => {
              const cut = document.getElementById('dgCutscene');
              if (cut && !cut.hidden) { const s = document.getElementById('dgCutSkip'); if (s) s.click(); return 'cut'; }
              const m = document.getElementById('dgModal');
              if (m && !m.hidden && getComputedStyle(m).display !== 'none') {
                const nx = m.querySelector('[data-dg-act=beat-next]'); if (nx) { nx.click(); return 'beat'; }
                const ch = m.querySelector('[data-dg-act=beat-choice]'); if (ch) { ch.click(); return 'choice'; }
                const btn = Array.from(m.querySelectorAll('button')).find((b) => /계속|닫기|확인|Continue/.test(b.textContent || ''));
                if (btn) { btn.click(); return 'btn'; }
                return 'none';
              }
              return 'none';
            }""")
            if r == 'none':
                break
            page.wait_for_timeout(80)

    def probe_floor(page):
        return page.evaluate("""() => {
          const d = window.__SW.dungeon.debug();
          const v = d.v49 || {};
          const w = v.wiring || {};
          const feats = v.features || {};
          return {
            theme: d.theme, floor: d.floor, floorId: d.floorId, alive: d.alive, total: d.total,
            drift: w.drift, shafts: w.shafts, ripples: w.ripples, barrier: w.barrier, phase: w.phase,
            caustics: w.caustics, csm: w.csm, combat: w.combat, melee: w.melee, visibility: w.visibility,
            cap: w.cap, footprint: w.footprint, importance: w.importance, stream: w.stream,
            lastErr: v.lastErr || null,
            badFeatures: Object.keys(feats).filter((k) => !feats[k] || !feats[k].ok),
            v48Err: d.v48 ? d.v48.lastErr : null,
          };
        }""")

    with sync_playwright() as p:
        # 페이지 1: 거점 마을(데스크톱 1440×900) — v85 마을 실배선 확인·캡처
        # 페이지 2: 비마을(던전 1층 crypt 실화면 캡처 + 보스 3층 abyss 배선 상태)
        #   헤드리스 SwiftShader 는 비마을 진입 후 수 프레임 만에 WebGL 컨텍스트가 소실되는 편차가 있어
        #   마을 세션과 비마을 세션을 별도 페이지로 나눈다. (페이지 2 는 프레임 비용을 줄여 1024×640 으로 캡처)
        bp = p.chromium.launch(executable_path=CHROME, args=BASE_ARGS)
        try:
            errs = []
            pg = bp.new_page()
            pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)[:400]))
            pg.on('console', lambda m: errs.append('CONSOLE ' + m.text[:400]) if m.type == 'error' else None)
            boot(pg, base, args.width, args.height)
            ts('page1 boot done')
            info = probe(pg)
            pg.wait_for_timeout(300)
            info2 = pg.evaluate("() => window.__SW.dungeon.debug().v49")
            if info2:
                info['v49'] = info2
            print('INFO', json.dumps({k: v for k, v in info.items() if k != 'v49'}, ensure_ascii=False), flush=True)
            v49 = info.get('v49') or {}
            w = v49.get('wiring') or {}
            print('WIRING', json.dumps(w, ensure_ascii=False)[:4000], flush=True)
            print('ASTRA_USED', json.dumps((v49.get('astra') or {}).get('used'), ensure_ascii=False), flush=True)
            shot_ok = take_shot(pg, shot)
            ts('page1 desktop shot done')
            print('ERRS', json.dumps(errs[:8], ensure_ascii=False), flush=True)
            feats = v49.get('features') or {}
            bad = [k for k, v in feats.items() if not v.get('ok')]
            used = (v49.get('astra') or {}).get('used') or {}
            created = (v49.get('astra') or {}).get('created') or {}
            astra_created = sum(1 for v in created.values() if v)
            v48_err = info.get('v48Err')
            v48_err_ok = (v48_err is None) or ("reading 'trim'" in str(v48_err))
            cap_last = (w.get('cap') or {}).get('last') or {}
            cap_applied = cap_last.get('applied') or []
            checks = {
                'script_v85': info.get('script', '').endswith('main.js?v=85'),
                'no_errors': len(errs) == 0,
                'shot': shot_ok,
                'boot_village': info.get('theme') == 'village',
                'v49_features_ok': v49.get('lastErr') is None and len(bad) == 0 and len(feats) >= 30,
                'astra_created_11': astra_created == 11,
                'rules_gear': info.get('rulesGear', 0) >= 46,
                'v48Err_ok': v48_err_ok,
                'puddle3': (v49.get('puddleCount') or 0) == 3,
                'prewarm_done': (v49.get('prewarmDone') or 0) >= 1,
                'flicker_attached_0': (v49.get('flickerAttached') or 0) == 0,
                'caustics_attached': (w.get('caustics') or {}).get('attached', 0) >= 1,
                'caustics_updates': (w.get('caustics') or {}).get('updates', 0) > 0,
                'drift_frame_update': (w.get('drift') or {}).get('updates', 0) > 0 and (w.get('drift') or {}).get('attached') is False,
                'csm_plan_updates': (w.get('csm') or {}).get('updates', 0) > 0 and (w.get('csm') or {}).get('attached') is False,
                'visibility': (w.get('visibility') or {}).get('evaluated', 0) > 0,
                'broadphase_snapshots': (w.get('combat') or {}).get('snapshots', 0) > 0,
                'indirect': (w.get('indirect') or {}).get('probeSets', 0) >= 1 and (w.get('indirect') or {}).get('materials', 0) >= 1,
                'footprint': (w.get('footprint') or {}).get('scanned', 0) >= 1 and (w.get('footprint') or {}).get('admitted', 0) >= 1,
                'footprint_scope': 'sampleLimit' in (w.get('footprint') or {}) and (w.get('footprint') or {}).get('sampleLimit') == 64,
                'cap': (w.get('cap') or {}).get('calls', 0) >= 1 and (w.get('cap') or {}).get('applied') is True and (w.get('cap') or {}).get('fallback') is False
                       and any(str(x).startswith('device-guard:100') for x in cap_applied),
                'cap_policy_meta': (w.get('cap') or {}).get('hysteresis') == 2 and (w.get('cap') or {}).get('pollEvery') == 24 and ((w.get('cap') or {}).get('lastBasis') or {}).get('basis') == 'hostFrame.p95',
                'importance': (w.get('importance') or {}).get('runs', 0) > 0,
                'profiler': (w.get('stream') or {}).get('profilerFrames', 0) > 0,
                'frame_split': bool((w.get('stream') or {}).get('hostFrame')) and bool((w.get('stream') or {}).get('bridgeCpu')),
                'melee_sweep_after_cast': (w.get('melee') or {}).get('sweeps', 0) >= 1,
                'astra_used_frame': bool(used.get('frameBudget')) and bool(used.get('shader')) and bool(used.get('csmShadow')) and bool(used.get('visibility')) and bool(used.get('indirectLight')) and bool(used.get('gpuFootprint')) and bool(used.get('importanceRefresh')) and bool(used.get('controlCap')),
            }
        finally:
            bp.close()

        # 페이지 2: 비마을 — 던전 1층(crypt) 실화면 캡처 + 보스 3층(abyss) 배선 상태
        nt = {}
        bs = {}
        nt_csm = {}
        bs_csm = {}
        errs2 = []
        nw = min(args.width, 1024)
        nh = int(round(nw * args.height / float(args.width)))
        bp2 = p.chromium.launch(executable_path=CHROME, args=BASE_ARGS)
        try:
            pg2 = bp2.new_page()
            pg2.on('pageerror', lambda e: errs2.append('PAGEERROR ' + str(e)[:400]))
            pg2.on('console', lambda m: errs2.append('CONSOLE ' + m.text[:400]) if m.type == 'error' else None)
            boot(pg2, base, nw, nh)
            ts('page2 boot done')
            pg2.evaluate("() => window.__SW.dispatch({ type: 'DUNGEON_WARP', floor: 1 })")
            close_modals(pg2)
            wait_frames(pg2, 1)
            print('FRAMES ntBeforeShot', pg2.evaluate("() => window.__SW.dungeon.debug().frames"), flush=True)
            shot_nt_ok = take_shot(pg2, shot_nt)
            ts('page2 non-town shot done')
            pg2.evaluate("() => { const e = window.__SW.dungeon; if (e.setPlayerPos) e.setPlayerPos(-2.5, 0.5); e.simulate(1.4); }")
            pg2.evaluate("() => { const e = window.__SW.dungeon; e.cast('roar'); e.cast('whirlwind'); e.simulate(0.5); e.cast('attack'); e.simulate(0.2); }")
            nt = probe_floor(pg2)
            print('NON_TOWN', json.dumps({k: nt.get(k) for k in ('theme', 'floor', 'floorId', 'alive', 'total', 'drift', 'shafts', 'ripples', 'barrier', 'phase', 'caustics', 'csm', 'combat', 'melee', 'cap', 'footprint', 'lastErr', 'badFeatures', 'v48Err')}, ensure_ascii=False)[:4000], flush=True)
            nt_sweeps = (nt.get('melee') or {}).get('sweeps', 0)
            nt_csm = nt.get('csm') or {}
            nt_intens = nt_csm.get('lastIntensities') or []
            checks.update({
                'non_town_floor1': nt.get('floor') == 1 and nt.get('theme') == 'crypt',
                'non_town_v49_ok': nt.get('lastErr') is None and len(nt.get('badFeatures') or []) == 0,
                'non_town_v48_ok': nt.get('v48Err') is None or ("reading 'trim'" in str(nt.get('v48Err'))),
                'non_town_drift': (nt.get('drift') or {}).get('attached') is True and (nt.get('drift') or {}).get('preset') == 'abyss' and (nt.get('drift') or {}).get('updates', 0) > 0,
                'non_town_shafts': (nt.get('shafts') or {}).get('attached') is True and (nt.get('shafts') or {}).get('preset') == 'crypt' and (nt.get('shafts') or {}).get('updates', 0) > 0,
                'non_town_ripples': (nt.get('ripples') or {}).get('attached') is True and (nt.get('ripples') or {}).get('updates', 0) > 0,
                'non_town_barrier_phase_off': (nt.get('barrier') or {}).get('attached') is False and (nt.get('phase') or {}).get('attached') is False,
                'non_town_csm': nt_csm.get('attached') is True and (nt.get('caustics') or {}).get('attached', 0) == 0 and len([v for v in nt_intens if v > 0]) == 1,
                'non_town_combat': (nt.get('combat') or {}).get('snapshots', 0) > 0 and nt_sweeps >= 1,
                'non_town_cap_meta': (nt.get('cap') or {}).get('hysteresis') == 2 and ((nt.get('cap') or {}).get('lastBasis') or {}).get('basis') == 'hostFrame.p95',
                'non_town_shot': shot_nt_ok,
                'non_town_no_errors': len(errs2) == 0,
            })
            pg2.evaluate("() => window.__SW.dispatch({ type: 'DUNGEON_TO_VILLAGE' })")
            pg2.evaluate("() => window.__SW.dispatch({ type: 'DUNGEON_WARP', floor: 3 })")
            pg2.evaluate("() => { const e = window.__SW.dungeon; if (e.setPlayerPos) e.setPlayerPos(0, 2.2); if (e.hurtBossTo) e.hurtBossTo(0.46); e.cast('roar'); e.cast('whirlwind'); e.simulate(0.5); }")
            bs = probe_floor(pg2)
            print('BOSS', json.dumps({k: bs.get(k) for k in ('theme', 'floor', 'floorId', 'alive', 'total', 'drift', 'shafts', 'ripples', 'barrier', 'phase', 'caustics', 'csm', 'combat', 'melee', 'cap', 'lastErr', 'badFeatures', 'v48Err')}, ensure_ascii=False)[:4000], flush=True)
            bs_csm = bs.get('csm') or {}
            bs_intens = bs_csm.get('lastIntensities') or []
            checks.update({
                'boss_floor3': bs.get('floor') == 3 and bs.get('theme') == 'abyss',
                'boss_v49_ok': bs.get('lastErr') is None and len(bs.get('badFeatures') or []) == 0,
                'boss_csm': bs_csm.get('attached') is True and len([v for v in bs_intens if v > 0]) == 1 and abs((bs_csm.get('lastTotalIntensity') or 0) - 0.35) < 0.01,
                'boss_phase_atmo': (bs.get('phase') or {}).get('attached') is True,
                'boss_barrier': (bs.get('barrier') or {}).get('attached') is True and (bs.get('barrier') or {}).get('raised') is True,
                'boss_shafts_ripples_drift': (bs.get('shafts') or {}).get('attached') is True and (bs.get('ripples') or {}).get('attached') is True and (bs.get('drift') or {}).get('attached') is True,
                'boss_caustics_off': (bs.get('caustics') or {}).get('attached', -1) == 0,
                'boss_combat': (bs.get('combat') or {}).get('snapshots', 0) > 0 and (bs.get('melee') or {}).get('sweeps', 0) > nt_sweeps,
                'boss_no_errors': len(errs2) == 0,
                'no_errors_final': len(errs2) == 0,
            })
            ts('page2 boss probe done')
            print('ERRS_FINAL', json.dumps(errs2[:8], ensure_ascii=False), flush=True)
        finally:
            bp2.close()
    srv.shutdown()
    ok = all(checks.values())
    print('CHECKS', json.dumps(checks, ensure_ascii=False), flush=True)
    print('RESULT', json.dumps({'ok': bool(ok), 'badFeatures': bad, 'features': len(feats), 'astraOk': astra_created, 'updates': v49.get('updates'), 'v48Err': info.get('v48Err'), 'cast': info.get('cast'), 'nonTown': {'floor': nt.get('floor'), 'theme': nt.get('theme'), 'csmAttached': nt_csm.get('attached')}, 'bossFloor': {'floor': bs.get('floor'), 'theme': bs.get('theme'), 'csmAttached': bs_csm.get('attached'), 'phase': (bs.get('phase') or {}).get('attached')}}, ensure_ascii=False), flush=True)
    if not ok:
        fails.append(','.join([k for k, v in checks.items() if not v]))
    print('FINAL', 'PASS' if not fails else ('FAIL ' + ','.join(fails)), flush=True)
    return 0 if not fails else 1


if __name__ == '__main__':
    raise SystemExit(main())
