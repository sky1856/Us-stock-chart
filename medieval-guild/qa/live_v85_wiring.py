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
"""
import argparse
import functools
import http.server
import json
import os
import socketserver
import threading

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
    pg.evaluate("document.querySelector('.cs-sprite[data-class=warrior][data-gender=M]').click()")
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
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='/workspace/downloads')
    ap.add_argument('--width', type=int, default=1440)
    ap.add_argument('--height', type=int, default=900)
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    shot = os.path.join(args.out, 'v85-wiring-desktop.png')
    fails = []
    with sync_playwright() as p:
        bp = p.chromium.launch(executable_path=CHROME, args=BASE_ARGS)
        try:
            errs = []
            pg = bp.new_page()
            pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)[:400]))
            pg.on('console', lambda m: errs.append('CONSOLE ' + m.text[:400]) if m.type == 'error' else None)
            boot(pg, base, args.width, args.height)
            pg.wait_for_timeout(900)
            info = probe(pg)
            pg.wait_for_timeout(900)  # cast 이후 프레임 반영
            info2 = pg.evaluate("() => window.__SW.dungeon.debug().v49")
            if info2:
                info['v49'] = info2
            print('INFO', json.dumps({k: v for k, v in info.items() if k != 'v49'}, ensure_ascii=False), flush=True)
            v49 = info.get('v49') or {}
            w = v49.get('wiring') or {}
            print('WIRING', json.dumps(w, ensure_ascii=False)[:4000], flush=True)
            print('ASTRA_USED', json.dumps((v49.get('astra') or {}).get('used'), ensure_ascii=False), flush=True)
            shot_ok = False
            for attempt in range(4):
                try:
                    pg.wait_for_timeout(500)
                    pg.screenshot(path=shot, timeout=120000)
                    shot_ok = True
                    break
                except Exception as se:
                    print('SHOT-RETRY', attempt, str(se)[:200], flush=True)
            print('SHOT', shot, os.path.getsize(shot) if (shot_ok and os.path.exists(shot)) else 0, flush=True)
            print('ERRS', json.dumps(errs[:8], ensure_ascii=False), flush=True)
            feats = v49.get('features') or {}
            bad = [k for k, v in feats.items() if not v.get('ok')]
            used = (v49.get('astra') or {}).get('used') or {}
            created = (v49.get('astra') or {}).get('created') or {}
            astra_created = sum(1 for v in created.values() if v)
            v48_err = info.get('v48Err')
            v48_err_ok = (v48_err is None) or ("reading 'trim'" in str(v48_err))
            checks = {
                'script_v85': info.get('script', '').endswith('main.js?v=85'),
                'no_errors': len(errs) == 0,
                'shot': shot_ok and os.path.exists(shot) and os.path.getsize(shot) > 50000,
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
                'cap': (w.get('cap') or {}).get('calls', 0) >= 1 and (w.get('cap') or {}).get('applied') is True and (w.get('cap') or {}).get('cap') == 100,
                'importance': (w.get('importance') or {}).get('runs', 0) > 0,
                'profiler': (w.get('stream') or {}).get('profilerFrames', 0) > 0,
                'melee_sweep_after_cast': (w.get('melee') or {}).get('sweeps', 0) >= 1,
                'astra_used_frame': bool(used.get('frameBudget')) and bool(used.get('shader')) and bool(used.get('csmShadow')) and bool(used.get('visibility')) and bool(used.get('indirectLight')) and bool(used.get('gpuFootprint')) and bool(used.get('importanceRefresh')) and bool(used.get('controlCap')),
            }
            ok = all(checks.values())
            print('CHECKS', json.dumps(checks, ensure_ascii=False), flush=True)
            print('RESULT', json.dumps({'ok': bool(ok), 'badFeatures': bad, 'features': len(feats), 'astraOk': astra_created, 'updates': v49.get('updates'), 'v48Err': info.get('v48Err'), 'cast': info.get('cast')}, ensure_ascii=False), flush=True)
            if not ok:
                fails.append('desktop')
        finally:
            bp.close()
    srv.shutdown()
    print('FINAL', 'PASS' if not fails else ('FAIL ' + ','.join(fails)), flush=True)
    return 0 if not fails else 1


if __name__ == '__main__':
    raise SystemExit(main())
