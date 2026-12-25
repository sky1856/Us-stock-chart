#!/usr/bin/env python3
"""chief-house-preview.html 헤드리스 Chromium 실화면 캡처·검증 (2026-12-25).

  python3 qa/capture_chief_house_preview.py        (medieval-guild 폴더에서)

산출(기본):
  /workspace/downloads/chief-house-darkengine-overview.png  (1440×900 · 전체 실내)
  /workspace/downloads/chief-house-darkengine-desk.png      (1440×900 · 촌장 책상 & 아덴 지도 · 아버지의 편지)
  /workspace/downloads/chief-house-darkengine-hearth.png    (1440×900 · 벽난로 & 창가)
  /workspace/downloads/chief-house-darkengine-door.png      (1440×900 · 동벽 출입문)
  /workspace/work/chief_house_probe.json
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
    ap.add_argument('--out-prefix', default='chief-house-darkengine')
    ap.add_argument('--probe', default='/workspace/work/chief_house_probe.json')
    ap.add_argument('--wait', type=float, default=75.0)
    ap.add_argument('--shots', default='overview,desk,hearth,door')
    args = ap.parse_args()

    srv, port = start_server(args.root)
    base = f'http://127.0.0.1:{port}'
    out = {'base': base, 'shots': [], 'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': [], 'info': None, 'mobile_hud': None}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport={'width': args.width, 'height': args.height}, device_scale_factor=1, user_agent=DESKTOP_UA)
        pg = ctx.new_page()
        attach_console(pg, out)
        url = f'{base}/chief-house-preview.html?manual=1&quality={args.quality}'
        pg.goto(url, wait_until='domcontentloaded', timeout=60000)
        t0 = time.time()
        try:
            pg.wait_for_function("() => window.__CHIEF && window.__CHIEF.ready === true", timeout=int(args.wait * 1000))
        except Exception as e:
            out['ready_timeout'] = str(e)[:400]
        out['ready_seconds'] = round(time.time() - t0, 2)
        for preset in args.shots.split(','):
            letter = 0.4 if preset == 'desk' else 0.0
            if preset == 'door':
                # 문 확인용 내부 시점 — 동벽 문 쪽을 마주본다(기본 프리셋 아님)
                pg.evaluate("""() => { window.__CHIEFsetView(2.55, 1.10, 1.50, -1.05, 0.20, 3.3, 56); window.__CHIEFsetLetter(0); window.__CHIEFstep(16, 1/30); }""")
            elif preset == 'chief':
                # 촌장 자리(책상 뒤) 확인용 — 책상 뒤에서 플레이어 쪽을 본다
                pg.evaluate("""() => { window.__CHIEFsetView(0.62, 1.15, -2.55, -0.30, 0.24, 3.5, 52); window.__CHIEFsetLetter(0.4); window.__CHIEFstep(16, 1/30); }""")
            else:
                pg.evaluate("([id, c]) => { window.__CHIEFsetPreset(id, true); window.__CHIEFsetLetter(c); window.__CHIEFstep(16, 1/30); }", [preset, letter])
            pg.wait_for_timeout(300)
            path = f'{DOWNLOADS}/{args.out_prefix}-{preset}.png'
            pg.screenshot(path=path, timeout=180000)
            hh = pg.evaluate("() => ({ preset: window.__CHIEF.preset, letterHL: window.__CHIEF.letterHL, camera: window.__CHIEF.camera, frames: window.__CHIEF.frames, errors: window.__CHIEF.errors.slice(0,8) })")
            out['shots'].append({'preset': preset, 'path': path, 'info': hh})
            print('shot', preset, path, hh, flush=True)
        out['info'] = pg.evaluate("() => window.__CHIEFinfo()")
        # 모바일 가로 HUD 겹침 확인(812×375)
        pg.set_viewport_size({'width': 812, 'height': 375})
        pg.wait_for_timeout(320)  # resize 이벤트(renderer.setSize 가 캔버스를 비움)가 끝난 뒤 다시 렌더
        pg.evaluate("() => { window.__CHIEFsetPreset('overview', true); window.__CHIEFsetLetter(0); window.__CHIEFstep(5, 1/30); }")
        pg.wait_for_timeout(260)
        out['mobile_hud'] = pg.evaluate("""() => {
          const r = (id) => { const e = document.getElementById(id); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; };
          const tabs = [...document.querySelectorAll('#presetTabs button')].map(b => { const r = b.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; });
          return { title: r('titlePanel'), tabs, letterBtn: r('letterBtn'), hint: r('hint'), chip: r('stateChip'), scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth };
        }""")
        pg.screenshot(path=f'{DOWNLOADS}/{args.out_prefix}-mobile-hud.png', timeout=180000)
        br.close()
    srv.shutdown()
    with open(args.probe, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(json.dumps({k: out[k] for k in ('ready_seconds', 'console', 'pageerrors', 'requestfailed', 'http_errors', 'mobile_hud') if k in out}, ensure_ascii=False)[:1800])
    print('INFO', json.dumps(out.get('info'), ensure_ascii=False)[:1500])


if __name__ == '__main__':
    main()
