#!/usr/bin/env python3
"""inn-interior-preview.html 헤드리스 Chromium 실화면 캡처·검증 (2026-12-25).

  python3 qa/capture_inn_preview.py        (medieval-guild 폴더에서)

산출(기본):
  /workspace/downloads/inn-darkengine-overview.png  (1440×900 · 전체 홀)
  /workspace/downloads/inn-darkengine-bar.png       (1440×900 · 바 카운터)
  /workspace/downloads/inn-darkengine-hearth.png    (1440×900 · 벽난로)
  /workspace/downloads/inn-darkengine-loft.png      (1440×900 · 2층 다락 침대)
  /workspace/downloads/inn-darkengine-rest.png      (1440×900 · 푹 쉬기 후 상태 · 보너스)
  /workspace/downloads/inn-darkengine-mobile-hud.png (812×375 · HUD 겹침 확인)
  /workspace/work/inn_interior_probe.json
"""
import argparse, functools, http.server, json, os, socketserver, threading, time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1024']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
DOWNLOADS = '/workspace/downloads'


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


class QuietTCPServer(socketserver.TCPServer):
    allow_reuse_address = True
    request_queue_size = 64


def start_server(root):
    srv = QuietTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def attach_console(pg, bucket):
    pg.on('console', lambda m: bucket['console'].append({'type': m.type, 'text': m.text[:500]}) if m.type in ('error', 'warning') else None)
    pg.on('pageerror', lambda e: bucket['pageerrors'].append(str(e)[:800]))
    pg.on('requestfailed', lambda r: bucket['requestfailed'].append(r.url[:300] + ' ' + str(r.failure or '')))
    def on_resp(r):
        if r.status >= 400:
            bucket['http_errors'].append(str(r.status) + ' ' + r.url[:300])
    pg.on('response', on_resp)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    ap.add_argument('--width', type=int, default=1440)
    ap.add_argument('--height', type=int, default=900)
    ap.add_argument('--quality', default='high')
    ap.add_argument('--out-prefix', default='inn-darkengine')
    ap.add_argument('--probe', default='/workspace/work/inn_interior_probe.json')
    ap.add_argument('--wait', type=float, default=90.0)
    ap.add_argument('--shots', default='overview,bar,hearth,loft')
    args = ap.parse_args()

    srv, port = start_server(args.root)
    base = f'http://127.0.0.1:{port}'
    out = {'base': base, 'shots': [], 'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': [],
           'info': None, 'mobile_hud': None, 'rest': None, 'walk': None, 'fallback': None}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport={'width': args.width, 'height': args.height}, device_scale_factor=1, user_agent=DESKTOP_UA)
        pg = ctx.new_page()
        attach_console(pg, out)
        url = f'{base}/inn-interior-preview.html?manual=1&quality={args.quality}'
        pg.goto(url, wait_until='domcontentloaded', timeout=60000)
        t0 = time.time()
        try:
            pg.wait_for_function("() => window.__INN && window.__INN.ready === true", timeout=int(args.wait * 1000))
        except Exception as e:
            out['ready_timeout'] = str(e)[:400]
        out['ready_seconds'] = round(time.time() - t0, 2)
        for preset in args.shots.split(','):
            pg.evaluate("(id) => { window.__INNsetPreset(id, true); window.__INNstep(12, 1/30); }", preset)
            pg.wait_for_timeout(260)
            path = f'{DOWNLOADS}/{args.out_prefix}-{preset}.png'
            pg.screenshot(path=path, timeout=120000)
            hh = pg.evaluate("() => ({ preset: window.__INN.preset, camera: window.__INN.camera, frames: window.__INN.frames, errors: window.__INN.errors.slice(0,8) })")
            out['shots'].append({'preset': preset, 'path': path, 'info': hh})
            print('shot', preset, path, hh, flush=True)
        out['info'] = pg.evaluate("() => window.__INNinfo()")

        # 푹 쉬기(restZone.rest() → onRest 콜백) 확인 + 보너스 컷
        out['rest'] = pg.evaluate("() => { const r = window.__INNsetRest(); window.__INNsetPreset('loft', true); window.__INNstep(8, 1/30); return { res: r, probe: { hp: window.__INN.hp, mp: window.__INN.mp, buff: window.__INN.buff, restCount: window.__INN.restCount, morning: window.__INN.morning } }; }")
        pg.wait_for_timeout(240)
        pg.screenshot(path=f'{DOWNLOADS}/{args.out_prefix}-rest.png', timeout=120000)
        print('rest', json.dumps(out['rest'], ensure_ascii=False)[:600], flush=True)

        # (휴식 · 계단 시뮬레이터는 GPU 부담이 큰 SwiftShader 재랜더가 많아 모바일 크기 페이지에서 수행한다)
        pg.close()

        # 모바일 가로 HUD 겹침 확인(812×375) — 새 페이지에서 깨끗하게 로드
        pg3 = ctx.new_page()
        pg3.set_viewport_size({'width': 812, 'height': 375})
        attach_console(pg3, out)
        pg3.goto(f'{base}/inn-interior-preview.html?manual=1&quality={args.quality}', wait_until='domcontentloaded', timeout=60000)
        try:
            pg3.wait_for_function("() => window.__INN && window.__INN.ready === true", timeout=int(args.wait * 1000))
        except Exception as e:
            out['mobile_timeout'] = str(e)[:300]
        pg3.evaluate("() => { window.__INNsetPreset('overview', true); window.__INNstep(4, 1/30); }")
        pg3.wait_for_timeout(250)
        out['mobile_hud'] = pg3.evaluate("""() => {
          const r = (id) => { const e = document.getElementById(id); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; };
          const tabs = [...document.querySelectorAll('#presetTabs button')].map(b => { const r = b.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; });
          const overlap = (a, b) => a && b && !(a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1]);
          const title = r('titlePanel'), actions = r('actions'), hint = r('hint'), chip = r('stateChip');
          const boxes = { title, actions, tab0: tabs[0], tab1: tabs[1], tab2: tabs[2], tab3: tabs[3], hint, chip };
          const names = Object.keys(boxes);
          const overlaps = [];
          for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
            const A = boxes[names[i]], B = boxes[names[j]];
            if (Array.isArray(A) && Array.isArray(B) && overlap(A, B)) overlaps.push(names[i] + 'x' + names[j]);
          }
          return { title, actions, tabs, hint, chip, overlaps, scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth };
        }""")
        pg3.screenshot(path=f'{DOWNLOADS}/{args.out_prefix}-mobile-hud.png', timeout=120000)

        # 계단 오르기 시뮬 (getHeight 경사 · 2층 도달) 확인 — 모바일 크기라 가볍다
        out['walk'] = pg3.evaluate("""() => {
          window.__INNsetPreset('overview', true); window.__INNwalk();
          const samples = [];
          for (let i = 0; i < 34; i++) { window.__INNstep(3, 1/30); samples.push([window.__INN.walkZ, window.__INN.walkY]); }
          return { preset: window.__INN.preset, walkZ: window.__INN.walkZ, walkY: window.__INN.walkY, mid: samples[10], samples: samples.filter((_, i) => i % 5 === 0) };
        }""")
        print('walk', json.dumps(out['walk'], ensure_ascii=False)[:500], flush=True)

        # 푹 쉬기(restZone.rest() → onRest 콜백) 확인
        out['rest'] = pg3.evaluate("() => { const r = window.__INNsetRest(); window.__INNsetPreset('loft', true); window.__INNstep(3, 1/30); return { res: r, probe: { hp: window.__INN.hp, mp: window.__INN.mp, buff: window.__INN.buff, restCount: window.__INN.restCount, morning: window.__INN.morning } }; }")
        print('rest', json.dumps(out['rest'], ensure_ascii=False)[:600], flush=True)
        pg3.close()

        # WebGL 미지원 폴백 확인 (?nogl=1) — 새 페이지
        pg2 = ctx.new_page()
        fb = {'console': [], 'pageerrors': []}
        attach_console(pg2, fb)
        pg2.goto(f'{base}/inn-interior-preview.html?manual=1&nogl=1', wait_until='domcontentloaded', timeout=60000)
        try:
            pg2.wait_for_function("() => window.__INN && window.__INN.ready === true", timeout=20000)
        except Exception as e:
            fb['timeout'] = str(e)[:200]
        fb['state'] = pg2.evaluate("() => ({ ready: window.__INN.ready, fallback: window.__INN.fallback, err: document.getElementById('bootErr').textContent, fallbackText: document.getElementById('bootFallback').textContent.slice(0, 80) })")
        fb['pageerrors'] = fb['pageerrors'][:5]
        out['fallback'] = fb
        pg2.close()
        br.close()
    srv.shutdown()
    with open(args.probe, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(json.dumps({k: out[k] for k in ('ready_seconds', 'console', 'pageerrors', 'requestfailed', 'http_errors', 'mobile_hud', 'fallback') if k in out}, ensure_ascii=False)[:2400])
    print('INFO', json.dumps(out.get('info'), ensure_ascii=False)[:1600])


if __name__ == '__main__':
    main()
