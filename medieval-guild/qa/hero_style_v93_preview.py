#!/usr/bin/env python3
"""?v=93 hero style preview capture (qa/hero_style_v93_preview.html) — 4직업 팔레트/PBR/림 빠른 미리보기."""
import functools, http.server, json, os, socketserver, sys, threading, time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--disable-gpu-watchdog']


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


def start_server():
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=REPO))
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else '/workspace/tmp/hero3d-pbr-preview.png'
    srv, port = start_server()
    url = 'http://127.0.0.1:%d/medieval-guild/qa/hero_style_v93_preview.html' % port
    with sync_playwright() as p:
        bp = p.chromium.launch(executable_path=CHROME, args=ARGS)
        try:
            pg = bp.new_context(viewport={'width': 1400, 'height': 760}, device_scale_factor=1.0).new_page()
            errs = []
            pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)[:300]))
            pg.on('console', lambda m: errs.append('CONSOLE ' + m.text[:300]) if m.type == 'error' else None)
            pg.goto(url, wait_until='domcontentloaded', timeout=60000)
            pg.wait_for_function("() => window.__PREVIEW && (window.__PREVIEW.ready || window.__PREVIEW.error)", timeout=120000, polling=300)
            st = pg.evaluate("() => ({ ready: window.__PREVIEW.ready, error: window.__PREVIEW.error, frames: window.__PREVIEW.frames })")
            print('STATE', json.dumps(st, ensure_ascii=False)[:600], flush=True)
            if st.get('ready'):
                pg.wait_for_timeout(1500)
                pg.screenshot(path=out, timeout=90000)
                sample = pg.evaluate("() => window.__PREVIEW.sample ? window.__PREVIEW.sample() : null")
                if sample:
                    with open(os.path.splitext(out)[0] + '.mats.json', 'w') as f:
                        json.dump(sample, f, ensure_ascii=False, indent=1)
                styles = pg.evaluate("() => window.__PREVIEW.styles")
                print('STYLES', json.dumps(styles, ensure_ascii=False)[:1500], flush=True)
                print('SHOT', out, os.path.getsize(out) if os.path.exists(out) else 0, flush=True)
            print('ERRS', json.dumps(errs[:8], ensure_ascii=False)[:800], flush=True)
        finally:
            bp.close()
    srv.shutdown()


if __name__ == '__main__':
    main()
