#!/usr/bin/env python3
"""cabin-interior-preview.html 헤드리스 Chromium 실화면 캡처·검증 (2026-12-25).

  python3 qa/capture_cabin_interior_preview.py        (medieval-guild 폴더에서)

산출(기본):
  /workspace/downloads/cabin-interior-darkengine-overview.png  (1440×900 · 전체 실내)
  /workspace/downloads/cabin-interior-darkengine-chest.png     (1440×900 · 유품 상자 · 뚜껑 열림)
  /workspace/downloads/cabin-interior-darkengine-hearth.png    (1440×900 · 벽난로 & 창가)
  /workspace/work/cabin_interior_probe.json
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
    ap.add_argument('--out-prefix', default='cabin-interior-darkengine')
    ap.add_argument('--probe', default='/workspace/work/cabin_interior_probe.json')
    ap.add_argument('--wait', type=float, default=60.0)
    ap.add_argument('--shots', default='overview,chest,hearth,door')
    args = ap.parse_args()

    srv, port = start_server(args.root)
    base = f'http://127.0.0.1:{port}'
    out = {'base': base, 'shots': [], 'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': [], 'info': None, 'mobile_hud': None}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport={'width': args.width, 'height': args.height}, device_scale_factor=1, user_agent=DESKTOP_UA)
        pg = ctx.new_page()
        attach_console(pg, out)
        url = f'{base}/cabin-interior-preview.html?manual=1&quality={args.quality}'
        pg.goto(url, wait_until='domcontentloaded', timeout=60000)
        t0 = time.time()
        try:
            pg.wait_for_function("() => window.__CABIN && window.__CABIN.ready === true", timeout=int(args.wait * 1000))
        except Exception as e:
            out['ready_timeout'] = str(e)[:400]
        out['ready_seconds'] = round(time.time() - t0, 2)
        for preset in args.shots.split(','):
            chest = 0.62 if preset == 'chest' else 0.0
            if preset == 'door':
                # 문 확인용 내부 시점 — 동벽 문 쪽을 마주본다(기본 프리셋 아님)
                pg.evaluate("""() => { window.__CABINsetView(2.35, 1.05, 1.45, -0.92, 0.20, 3.3, 54); window.__CABINsetChest(0); window.__CABINstep(14, 1/30); }""")
            else:
                pg.evaluate("([id, c]) => { window.__CABINsetPreset(id, true); window.__CABINsetChest(c); window.__CABINstep(14, 1/30); }", [preset, chest])
            pg.wait_for_timeout(280)
            path = f'{DOWNLOADS}/{args.out_prefix}-{preset}.png'
            pg.screenshot(path=path, timeout=120000)
            hh = pg.evaluate("() => ({ preset: window.__CABIN.preset, chestOpen: window.__CABIN.chestOpen, camera: window.__CABIN.camera, frames: window.__CABIN.frames, errors: window.__CABIN.errors.slice(0,8) })")
            out['shots'].append({'preset': preset, 'path': path, 'info': hh})
            print('shot', preset, path, hh, flush=True)
        out['info'] = pg.evaluate("() => window.__CABINinfo()")
        # 모바일 가로 HUD 겹침 확인(375×812 세로 → 가로 812×375)
        pg.set_viewport_size({'width': 812, 'height': 375})
        pg.wait_for_timeout(300)  # resize 이벤트(renderer.setSize 가 캔버스를 비움)가 끝난 뒤 다시 렌더
        pg.evaluate("() => { window.__CABINsetPreset('overview', true); window.__CABINsetChest(0); window.__CABINstep(4, 1/30); }")
        pg.wait_for_timeout(250)
        out['mobile_hud'] = pg.evaluate("""() => {
          const r = (id) => { const e = document.getElementById(id); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; };
          const tabs = [...document.querySelectorAll('#presetTabs button')].map(b => { const r = b.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; });
          return { title: r('titlePanel'), tabs, chestBtn: r('chestBtn'), hint: r('hint'), chip: r('stateChip'), scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth };
        }""")
        pg.screenshot(path=f'{DOWNLOADS}/{args.out_prefix}-mobile-hud.png', timeout=120000)
        br.close()
    srv.shutdown()
    with open(args.probe, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(json.dumps({k: out[k] for k in ('ready_seconds', 'console', 'pageerrors', 'requestfailed', 'http_errors', 'mobile_hud') if k in out}, ensure_ascii=False)[:1800])
    print('INFO', json.dumps(out.get('info'), ensure_ascii=False)[:1500])


if __name__ == '__main__':
    main()
