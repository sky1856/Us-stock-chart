#!/usr/bin/env python3
"""east-field-preview.html 근경 앞산 침엽수 수관 숲 레이어 실화면 캡처 (2026-12-26 · PR #804 후속).

  python3 qa/capture_east_field_forest_ridge.py            (medieval-guild 폴더에서)

산출(기본 → /workspace/downloads):
  east-field-forest-ridge-zone3.png   3구역 기본 프리셋 — 망루 + 바로 앞산 침엽수 수관 숲 실루엣
  east-field-forest-ridge-wide.png    와이드 전경 — 근경 1~2겹 풍성한 숲 능선 + 원경 3~4겹 황금 박무
  추가 샷(선택 · --shots zone1,zone2,zone3-high,zone3-side): 구역별·높은 구도·측면 구도
  /workspace/work/east_field_forest_ridge_probe.json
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
    ap.add_argument('--out-prefix', default='east-field-forest-ridge')
    ap.add_argument('--probe', default='/workspace/work/east_field_forest_ridge_probe.json')
    ap.add_argument('--wait', type=float, default=120.0)
    ap.add_argument('--shots', default='zone3,wide')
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
                info = pg.evaluate("() => ({ state: window.__EASTFIELD__.getState(), near: window.__EASTFIELD__.getStats().nearForest })")
            elif shot == 'wide':
                pg.evaluate("() => { window.__EFchoose('watchtower', true); window.__EFview({ target:[113.2, 9.4, 0.8], theta:-1.24, phi:0.30, dist:46, fov:46 }); window.__EFstep(6, 0.05); }")
                info = pg.evaluate("() => window.__EASTFIELD__.getState()")
            elif shot == 'zone1':
                pg.evaluate("() => { window.__EFchoose('meadow', true); window.__EFstep(10, 0.05); }")
                info = pg.evaluate("() => window.__EASTFIELD__.getState()")
            elif shot == 'zone2':
                pg.evaluate("() => { window.__EFchoose('pinehill', true); window.__EFstep(10, 0.05); }")
                info = pg.evaluate("() => window.__EASTFIELD__.getState()")
            elif shot == 'zone3-high':
                pg.evaluate("() => { window.__EFchoose('watchtower', true); window.__EFview({ target:[113.2, 13.4, 0.8], theta:-1.24, phi:0.42, dist:58, fov:46 }); window.__EFstep(6, 0.05); }")
                info = pg.evaluate("() => window.__EASTFIELD__.getState()")
            elif shot == 'zone3-side':
                pg.evaluate("() => { window.__EFchoose('watchtower', true); window.__EFview({ target:[113.2, 9.4, 0.8], theta:-0.62, phi:0.22, dist:46, fov:46 }); window.__EFstep(6, 0.05); }")
                info = pg.evaluate("() => window.__EASTFIELD__.getState()")
            else:
                pg.evaluate("([id]) => { window.__EFchoose(id, true); window.__EFstep(8, 0.05); }", [shot])
                info = pg.evaluate("() => window.__EASTFIELD__.getState()")
            pg.wait_for_timeout(200)
            path = f'{DOWNLOADS}/{args.out_prefix}-{shot}.png'
            pg.screenshot(path=path, timeout=180000)
            out['shots'].append({'shot': shot, 'path': path, 'state': info})
            print('shot', shot, path, flush=True)
        out['info'] = pg.evaluate("() => ({ errors: window.__EF3D.errors.slice(0, 6), near: window.__EASTFIELD__.getStats().nearForest, mountain: window.__EASTFIELD__.context.mountainStats, flag: !!window.__EASTFIELD__.getScene().getObjectByName('TowerFlagPole'), horseRope: !!window.__EASTFIELD__.context.horse.root.getObjectByName('horseLeadRope'), tent: window.__EASTFIELD__.context.scene.getObjectByName('RuinedTent') && [window.__EASTFIELD__.context.scene.getObjectByName('RuinedTent').position.x, window.__EASTFIELD__.context.scene.getObjectByName('RuinedTent').position.z] })")
        br.close()
    srv.shutdown()
    with open(args.probe, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(json.dumps({k: out[k] for k in ('ready_seconds', 'console', 'pageerrors', 'requestfailed', 'http_errors') if k in out}, ensure_ascii=False)[:1500])
    print('INFO', json.dumps(out.get('info'), ensure_ascii=False)[:1800])


if __name__ == '__main__':
    main()
