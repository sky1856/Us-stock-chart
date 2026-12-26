#!/usr/bin/env python3
"""nature-showcase.html 헤드리스 Chromium 실화면 캡처·검증 (2026-12-26).

  python3 qa/capture_nature_showcase.py            (medieval-guild 폴더에서)

산출(기본 → /workspace/downloads):
  nature-std-rocks.png        🪨 바위 풀 20종 턴테이블 (1440×900)
  nature-std-trees.png        🌳 수목 5종 비교 (소나무·참나무·자작나무·버드나무·고사목)
  nature-std-forest-demo.png  🏞️ 조경 군락 데모 (시냇가·흙길·S자 유도선)
  /workspace/work/nature_std_probe.json
"""
import argparse, functools, http.server, json, os, socketserver, threading, time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1024']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
DOWNLOADS = '/workspace/downloads'

TAB_SHOTS = [
    ('rocks', 'nature-std-rocks'),
    ('trees', 'nature-std-trees'),
    ('landscape', 'nature-std-forest-demo'),
]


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
    pg.on('console', lambda m: bucket['console'].append({'type': m.type, 'text': m.text[:600]}) if m.type in ('error', 'warning') else None)
    pg.on('pageerror', lambda e: bucket['pageerrors'].append(str(e)[:800]))
    pg.on('requestfailed', lambda r: bucket['requestfailed'].append(r.url[:300] + ' ' + str(r.failure or '')))
    pg.on('response', lambda r: bucket['http_errors'].append(str(r.status) + ' ' + r.url[:300]) if r.status >= 400 else None)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    ap.add_argument('--width', type=int, default=1440)
    ap.add_argument('--height', type=int, default=900)
    ap.add_argument('--out-prefix', default='nature-std')
    ap.add_argument('--probe', default='/workspace/work/nature_std_probe.json')
    ap.add_argument('--wait', type=float, default=120.0)
    ap.add_argument('--tabs', default='rocks,trees,landscape')
    args = ap.parse_args()

    srv, port = start_server(args.root)
    base = f'http://127.0.0.1:{port}'
    out = {'base': base, 'shots': [], 'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': [], 'info': None}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport={'width': args.width, 'height': args.height}, device_scale_factor=1, user_agent=DESKTOP_UA)
        pg = ctx.new_page()
        attach_console(pg, out)
        url = f'{base}/nature-showcase.html?manual=1&tab=rocks'
        last_err = None
        for attempt in range(4):
            try:
                pg.goto(url, wait_until='domcontentloaded', timeout=60000)
                last_err = None
                break
            except Exception as e:  # 공유 GPU 호스트의 간헐 ERR_ABORTED 대비 재시도
                last_err = e
                time.sleep(2.5)
        if last_err is not None:
            raise last_err
        t0 = time.time()
        try:
            pg.wait_for_function("() => window.__NATURE__ && window.__NATURE__.ready === true", timeout=int(args.wait * 1000))
        except Exception as e:
            out['ready_timeout'] = str(e)[:400]
        out['ready_seconds'] = round(time.time() - t0, 2)
        wanted = [t for t in args.tabs.split(',') if t]
        for tab, prefix in TAB_SHOTS:
            if tab not in wanted:
                continue
            pg.evaluate("([id]) => { window.__NATURE_TAB__(id); window.__NATURE_STEP__(28, 0.05); }", [tab])
            pg.wait_for_timeout(220)
            path = f'{DOWNLOADS}/{args.out_prefix}-{tab if tab != "landscape" else "forest-demo"}.png'
            pg.screenshot(path=path, timeout=180000)
            info = pg.evaluate("() => ({ tab: window.__NATURE__.tab, frames: window.__NATURE__.frames, errors: window.__NATURE__.errors.slice(0, 8), cam: window.__NATURE_INFO__().camera })")
            out['shots'].append({'tab': tab, 'path': path, 'info': info})
            print('shot', tab, path, {k: info[k] for k in ('tab', 'frames', 'errors')}, flush=True)
        out['info'] = pg.evaluate("() => window.__NATURE_INFO__()")
        out['probe_errors'] = pg.evaluate("() => window.__NATURE__.errors.slice(0, 12)")
        # 모바일 가로 확인
        pg.set_viewport_size({'width': 812, 'height': 375})
        pg.wait_for_timeout(260)
        pg.evaluate("() => { window.__NATURE_TAB__('landscape'); window.__NATURE_STEP__(3, 0.05); }")
        pg.wait_for_timeout(200)
        pg.screenshot(path=f'{DOWNLOADS}/{args.out_prefix}-mobile.png', timeout=180000)
        out['mobile'] = pg.evaluate("() => ({ innerW: window.innerWidth, scrollW: document.documentElement.scrollWidth, errors: window.__NATURE__.errors.slice(0, 6) })")
        br.close()
    srv.shutdown()
    with open(args.probe, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(json.dumps({k: out.get(k) for k in ('ready_seconds', 'console', 'pageerrors', 'requestfailed', 'http_errors', 'probe_errors', 'mobile')}, ensure_ascii=False)[:2200])
    if out.get('info'):
        ls = out['info'].get('landscape', {})
        print('LANDSCAPE', json.dumps({k: ls.get(k) for k in ('trees', 'understory', 'boulders', 'cluster', 'shadow', 'exclusionViolations', 'rejects')}, ensure_ascii=False)[:1400])


if __name__ == '__main__':
    main()
