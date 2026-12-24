#!/usr/bin/env python3
"""?v=93 인게임 3D 영웅(UAL) 마을 근접 캡처 — 4직업(전사·마법사·암살자·궁수).

  python3 medieval-guild/qa/hero3d_pbr_v93_capture.py --out-dir /workspace/tmp/cap-after [--classes warrior,mage,rogue,ranger]

한 번 부팅 → 마을 → UAL 영웅 ready → 카메라 근접(setCameraZoom(1)·zoomCamera(0.42) → 최소거리 9m)
→ 직업 전환(REST dispatch: SET_HERO_CLASS) → 각 직업 스크린샷 + hero 디버그(스타일·스케일·림) JSON.
"""
import argparse, functools, http.server, json, os, socketserver, sys, threading, time, traceback

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
        '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--disable-gpu-watchdog']
ARGS += [x for x in os.environ.get('CAP_EXTRA_ARGS', '').split() if x]
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'

ENG = {'warrior': 'warrior', 'mage': 'mage', 'rogue': 'assassin', 'ranger': 'archer'}


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


class RobustThreadingServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    def process_request(self, request, client_address):
        # 호스트 스레드 한도로 Thread.start() 가 실패해도 요청을 인라인 처리(에셋 fetch 실패 방지)
        try:
            t = threading.Thread(target=self.process_request_thread, args=(request, client_address))
            t.daemon = True
            t.start()
        except RuntimeError:
            self.process_request_thread(request, client_address)


def start_server():
    srv = RobustThreadingServer(('127.0.0.1', 0), functools.partial(Quiet, directory=REPO))
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def log(*a):
    print(('[%s] ' % time.strftime('%H:%M:%S')) + ' '.join(str(x) for x in a), flush=True)


SKIP_JS = """() => {
  const cut=document.getElementById('dgCutscene'); if(cut && !cut.hidden){ const s=document.getElementById('dgCutSkip'); if(s){ s.click(); return 'cut'; } }
  const a1=document.getElementById('a1v48Modal'); if(a1 && !a1.hidden && getComputedStyle(a1).display!=='none'){ const b=a1.querySelector('[data-a1="ending-close"]')||a1.querySelector('[data-a1="ending-next"]')||a1.querySelector('[data-a1="modal-close"]'); if(b){b.click();return 'a1-close';} const any=a1.querySelector('button.a1v48-btn'); if(any){any.click();return 'a1-any';} }
  const m=document.getElementById('dgModal'); if(m && !m.hidden && getComputedStyle(m).display!=='none'){ const nx=m.querySelector('[data-dg-act=beat-next]'); if(nx){nx.click();return 'beat';} const ch=m.querySelector('[data-dg-act=beat-choice]'); if(ch){ch.click();return 'choice';} const b=Array.from(m.querySelectorAll('button')).find(x=>x.offsetParent!==null); if(b){b.click();return 'btn';} }
  return 'none'; }"""

PROBE = """() => {
  const d = window.__SW.dungeon; const dbg = d.debug(); const v = dbg.v48 || {}; const ual = v.ual || {};
  const h = d._qaHero ? d._qaHero() : null;
  let heroInfo = null;
  if (h && h.debug) { try { heroInfo = h.debug(); } catch (e) { heroInfo = { err: String(e) }; } }
  const pp = d.playerPos(); let proj = null;
  try { proj = d.project ? d.project(pp.x, 1.0, pp.z) : null; } catch (e) {}
  return { frames: dbg.frames, phase: window.__SW.state.phase, floor: dbg.floor, cam: dbg.camera, view: d.getCameraView(), playerPos: pp, proj,
    ual: { status: ual.status, err: ual.err, heroType: ual.heroType, hero: ual.hero }, heroInfo };
}"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out-dir', default='/workspace/tmp/cap')
    ap.add_argument('--classes', default='warrior,mage,rogue,ranger')
    ap.add_argument('--url-base', default=None, help='override base url (not used)')
    ap.add_argument('--width', type=int, default=1152)
    ap.add_argument('--height', type=int, default=648)
    a = ap.parse_args()
    out_dir = a.out_dir
    os.makedirs(out_dir, exist_ok=True)
    classes = [c.strip() for c in a.classes.split(',') if c.strip()]
    srv, port = start_server()
    url = 'http://127.0.0.1:%d/medieval-guild/?v=93cap' % port
    results = {'classes': {}, 'errors': []}
    with sync_playwright() as p:
        bp = p.chromium.launch(executable_path=CHROME, args=ARGS)
        try:
            pg = bp.new_context(viewport={'width': a.width, 'height': a.height}, device_scale_factor=1.0, user_agent=UA).new_page()
            errs = results['errors']
            pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)[:240]))
            pg.on('console', lambda m: errs.append('CONSOLE ' + m.text[:240]) if m.type == 'error' else None)
            log('goto')
            pg.goto(url, wait_until='domcontentloaded', timeout=60000)
            pg.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=150000, polling=250)
            log('booted')
            pg.wait_for_timeout(800)
            pg.evaluate("() => { const b=document.getElementById('trailerSkip'); if(b) b.click(); }")
            pg.wait_for_timeout(400)
            pg.evaluate("() => { const c=document.querySelector('.cs-class[data-class=warrior]'); if(c) c.click(); const g=document.querySelector('.cs-gbtn[data-gender=M]'); if(g) g.click(); }")
            pg.wait_for_timeout(300)
            pg.evaluate("() => { const b=document.getElementById('csStart'); if(b) b.click(); }")
            log('start clicked')
            pg.wait_for_timeout(1200)
            try: pg.evaluate("() => { try { window.__SW.dungeon.simulate(1.2); } catch(e) {} }")
            except Exception: pass
            pg.wait_for_timeout(600)
            for _ in range(5):
                r = pg.evaluate(SKIP_JS)
                if r == 'none':
                    break
                pg.wait_for_timeout(500)
            log('wait ual ready')
            poll_js = """() => { try { const d=window.__SW.dungeon; const dbg=d.debug(); const v=dbg.v48||{}; const u=v.ual||{}; const m=document.getElementById('dgModal'); const cut=document.getElementById('dgCutscene'); return {phase: window.__SW.state && window.__SW.state.phase, floor: dbg.floor, ual: u.status||null, err: u.err||null, heroType: u.heroType||null, modal: m ? (!m.hidden && getComputedStyle(m).display!=='none') : false, cut: cut ? !cut.hidden : false, frames: dbg.frames}; } catch(e) { return {e:String(e).slice(0,120)}; } }"""
            tw = time.time(); ual_state = None
            while time.time() - tw < 170:
                try:
                    ual_state = pg.evaluate(poll_js)
                except Exception as e:
                    log('poll err', str(e)[:100]); break
                log('poll', json.dumps(ual_state, ensure_ascii=False)[:210])
                if ual_state.get('ual') in ('ready', 'error'):
                    break
                try:
                    sk = pg.evaluate(SKIP_JS)
                except Exception:
                    sk = 'err'
                if sk != 'none':
                    log('skip ->', sk)
                pg.wait_for_timeout(3500)
            if not ual_state or ual_state.get('ual') != 'ready':
                raise RuntimeError('ual not ready: ' + json.dumps(ual_state, ensure_ascii=False)[:200])
            log('ual state', json.dumps(ual_state, ensure_ascii=False)[:200])
            pg.wait_for_timeout(600)
            try: pg.evaluate("() => { try { window.__SW.dungeon.simulate(0.8); } catch(e) {} }")
            except Exception: pass
            for _ in range(4):
                r = pg.evaluate(SKIP_JS)
                if r == 'none':
                    break
                pg.wait_for_timeout(400)
            # 근접 카메라 — 최소 거리(9m) · 기본 쿼터뷰
            pg.evaluate("() => { const d = window.__SW.dungeon; try { d.setCameraZoom(1); d.zoomCamera(0.42); } catch(e) {} return d.getCameraView(); }")
            pg.wait_for_timeout(800)
            # 움직이지 않는 안정 상태(모달 닫기)
            for _ in range(3):
                if pg.evaluate(SKIP_JS) == 'none':
                    break
                pg.wait_for_timeout(300)
            for cls in classes:
                eng = ENG.get(cls, cls)
                t0 = time.time()
                try:
                    pg.evaluate("(c) => { window.__SW.dispatch({ type:'SET_HERO_CLASS', value: c }); }", cls)
                    pg.wait_for_timeout(400)
                    try:
                        pg.wait_for_function("(eng) => { try { const d = window.__SW.dungeon; const dbg = d.debug(); const u = dbg.v48 && dbg.v48.ual; if (u && u.hero && u.hero.cls === eng) return true; const h = d._qaHero && d._qaHero(); if (h && h.__hero3d && h.debug && h.debug().cls === eng) return true; return false; } catch(e) { return false; } }", arg=eng, timeout=20000, polling=400)
                    except Exception as e:
                        log(cls, 'switch-wait timeout', str(e)[:80])
                    pg.wait_for_timeout(1200)
                    for _ in range(2):
                        if pg.evaluate(SKIP_JS) == 'none':
                            break
                        pg.wait_for_timeout(250)
                    pg.wait_for_timeout(500)
                    probe = pg.evaluate(PROBE)
                    shot = os.path.join(out_dir, 'village-%s.png' % cls)
                    pg.screenshot(path=shot, timeout=90000)
                    results['classes'][cls] = probe
                    log(cls, 'ok', round(time.time() - t0, 1), 's', json.dumps(probe.get('heroInfo'), ensure_ascii=False)[:260])
                    try:
                        with open(os.path.join(out_dir, 'capture.json'), 'w') as _f:
                            json.dump(results, _f, ensure_ascii=False, indent=1)
                    except Exception:
                        pass
                except Exception as e:
                    results['classes'][cls] = {'error': str(e)[:300]}
                    log(cls, 'ERROR', str(e)[:200])
            log('errors:', len(errs), errs[:5])
        except Exception as e:
            results['fatal'] = str(e)[:400]
            log('FATAL', traceback.format_exc()[-500:])
        finally:
            try: bp.close()
            except Exception: pass
    with open(os.path.join(out_dir, 'capture.json'), 'w') as f:
        json.dump(results, f, ensure_ascii=False, indent=1)
    srv.shutdown()


if __name__ == '__main__':
    main()
