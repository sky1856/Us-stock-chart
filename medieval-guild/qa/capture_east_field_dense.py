#!/usr/bin/env python3
"""east-field-preview.html 3구역 폐허 리디자인·입체 산맥·환경 밀도 실화면 캡처 (2026-12-26).

  python3 qa/capture_east_field_dense.py            (medieval-guild 폴더에서)

산출(기본 → /workspace/downloads):
  east-field-dense-zone3.png        3구역 기본 프리셋(낡은 망루 폐허 · 정찰대장 · 군마 · 산맥)
  east-field-dense-zone3-wide.png   넓은 구도 — 4겹 입체 산맥·발치 박무·소나무 언덕 확인
  east-field-dense-horse.png        망루 옆 말뚝에 묶인 낡은 군마 클로즈업
  east-field-dense-zone1.png       1구역 초원 입구(다층 잔디 블렌딩·연결감)
  east-field-dense-zone1-2.png     2구역 소나무 숲 언덕(야영지·숲 언덕)
  /workspace/work/east_field_dense_probe.json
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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    ap.add_argument('--width', type=int, default=1440)
    ap.add_argument('--height', type=int, default=900)
    ap.add_argument('--quality', default='high')
    ap.add_argument('--out-prefix', default='east-field-dense')
    ap.add_argument('--probe', default='/workspace/work/east_field_dense_probe.json')
    ap.add_argument('--wait', type=float, default=120.0)
    ap.add_argument('--shots', default='zone3,zone3-wide,horse,zone1,zone1-2')
    args = ap.parse_args()

    srv, port = start_server(args.root)
    base = f'http://127.0.0.1:{port}'
    out = {'base': base, 'shots': [], 'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': [], 'info': None}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport={'width': args.width, 'height': args.height}, device_scale_factor=1, user_agent=DESKTOP_UA)
        pg = ctx.new_page()
        pg.on('console', lambda m: out['console'].append({'type': m.type, 'text': m.text[:400]}) if m.type in ('error', 'warning') else None)
        pg.on('pageerror', lambda e: out['pageerrors'].append(str(e)[:600]))
        pg.on('requestfailed', lambda r: out['requestfailed'].append(r.url[:240] + ' ' + str(r.failure or '')))
        pg.on('response', lambda r: out['http_errors'].append(str(r.status) + ' ' + r.url[:240]) if r.status >= 400 else None)
        url = f'{base}/east-field-preview.html?manual=1&quality={args.quality}&video=0&preset=watchtower'
        pg.goto(url, wait_until='domcontentloaded', timeout=60000)
        t0 = time.time()
        try:
            pg.wait_for_function("() => window.__EF3D && window.__EF3D.ready === true", timeout=int(args.wait * 1000))
        except Exception as e:
            out['ready_timeout'] = str(e)[:400]
        out['ready_seconds'] = round(time.time() - t0, 2)
        shots = [s for s in args.shots.split(',') if s]
        for shot in shots:
            if shot == 'zone3':
                pg.evaluate("() => { window.__EFchoose('watchtower', true); window.__EFstep(10, 0.05); }")
                info = pg.evaluate("() => ({ state: window.__EASTFIELD__.getState(), stats: window.__EASTFIELD__.getStats() })")
            elif shot == 'zone3-wide':
                pg.evaluate("() => { window.__EFchoose('watchtower', true); window.__EFview({ target:[113.2, 9.4, 0.8], theta:-1.24, phi:0.30, dist:46, fov:46 }); window.__EFstep(6, 0.05); }")
                info = pg.evaluate("() => window.__EASTFIELD__.getState()")
            elif shot == 'horse':
                pg.evaluate("() => { window.__EFchoose('watchtower', true); window.__EFview({ target:[113.3, 10.75, 4.7], theta:0.36, phi:0.24, dist:8.2, fov:40 }); window.__EFstep(6, 0.05); }")
                info = pg.evaluate("() => window.__EASTFIELD__.getState()")
            elif shot == 'zone1':
                pg.evaluate("() => { window.__EFchoose('meadow', true); window.__EFstep(10, 0.05); }")
                info = pg.evaluate("() => ({ state: window.__EASTFIELD__.getState(), stats: window.__EASTFIELD__.getStats() })")
            elif shot == 'zone1-2':
                pg.evaluate("() => { window.__EFchoose('pinehill', true); window.__EFstep(10, 0.05); }")
                info = pg.evaluate("() => ({ state: window.__EASTFIELD__.getState(), stats: window.__EASTFIELD__.getStats() })")
            elif shot == 'zone3-close':
                pg.evaluate("() => { window.__EFchoose('watchtower', true); window.__EFview({ target:[118.6, 15.2, 0.2], theta:-1.15, phi:0.10, dist:23, fov:42 }); window.__EFstep(6, 0.05); }")
                info = pg.evaluate("() => window.__EASTFIELD__.getState()")
            elif shot == 'zone3-space':
                pg.evaluate("() => { window.__EFchoose('watchtower', true); window.__EFview({ target:[112.0, 10.2, 1.0], theta:-2.1, phi:0.30, dist:30, fov:44 }); window.__EFstep(6, 0.05); }")
                info = pg.evaluate("() => window.__EASTFIELD__.getState()")
            elif shot == 'zone2-wide':
                pg.evaluate("() => { window.__EFchoose('pinehill', true); window.__EFview({ target:[70, 6.5, -1.0], theta:-1.05, phi:0.26, dist:48, fov:46 }); window.__EFstep(6, 0.05); }")
                info = pg.evaluate("() => window.__EASTFIELD__.getState()")
            else:
                pg.evaluate("([id]) => { window.__EFchoose(id, true); window.__EFstep(8, 0.05); }", [shot])
                info = pg.evaluate("() => window.__EASTFIELD__.getState()")
            pg.wait_for_timeout(180)
            path = f'{DOWNLOADS}/{args.out_prefix}-{shot}.png'
            pg.screenshot(path=path, timeout=180000)
            out['shots'].append({'shot': shot, 'path': path, 'state': info})
            print('shot', shot, path, flush=True)
        out['info'] = pg.evaluate("() => ({ errors: window.__EF3D.errors.slice(0, 6), stats: window.__EASTFIELD__.getStats(), tower: window.__EASTFIELD__.context.towerStats, ruin: window.__EASTFIELD__.context.towerRuinStats, arch: window.__EASTFIELD__.context.archStats, env: window.__EASTFIELD__.context.zone3EnvStats, hill: window.__EASTFIELD__.context.hillVegStats, mountain: window.__EASTFIELD__.context.mountainStats, glb: window.__EASTFIELD__.context.glbStatus })")
        br.close()
    srv.shutdown()
    with open(args.probe, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(json.dumps({k: out[k] for k in ('ready_seconds', 'console', 'pageerrors', 'requestfailed', 'http_errors') if k in out}, ensure_ascii=False)[:1500])
    print('INFO', json.dumps(out.get('info'), ensure_ascii=False)[:1800])


if __name__ == '__main__':
    main()
