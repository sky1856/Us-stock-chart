#!/usr/bin/env python3
"""portal-preview.html 헤드리스 Chromium 실화면 캡처·검증 (2026-12-26).

  python3 qa/capture_portal_preview.py                 (medieval-guild 폴더에서)
  python3 qa/capture_portal_preview.py --shots front,angle,opening

  · 샷마다 새 브라우저를 열어 SwiftShader 누적 메모리(검은 화면)를 피한다.
  · manual=1 로 페이지를 열고 __PORTAL_* 프로브로 결정론적 스텝(시간 고정) 후 캡처.
산출(기본 → /workspace/downloads):
  portal-diablo-front.png     🌀 정면 풀샷 — 어두운 마을 코블스톤 + 따뜻한 횃불 대비 · 완전 개방
  portal-diablo-angle.png     🌀 45° 측면 입체샷 — 지면 반사광 · 십자 아우라 · 상승 스파크
  portal-diablo-opening.png   🌀 열리는 중간 탄력 확장 프레임 (개방 0.55s 중 p=0.24 · 백청 섬광)
  (선택) portal-diablo-close.png · portal-diablo-ground.png · portal-diablo-mobile.png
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

# shot id, cam preset, mode ('open' 완전개방 / 'opening' 확장 중간 프레임 p), filename
SHOTS = [
    ('front', 'front', ('open', 1.0), 'portal-diablo-front'),
    ('angle', 'angle', ('open', 1.0), 'portal-diablo-angle'),
    ('opening', 'front', ('opening', 0.19), 'portal-diablo-opening'),
    ('close', 'close', ('open', 1.0), 'portal-diablo-close'),
    ('ground', 'ground', ('open', 1.0), 'portal-diablo-ground'),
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
    pg.on('console', lambda m: bucket['console'].append({'type': m.type, 'text': m.text[:600]}) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: bucket['pageerrors'].append(str(e)[:800]))
    pg.on('requestfailed', lambda r: bucket['requestfailed'].append(r.url[:300] + ' ' + str(r.failure or '')))
    pg.on('response', lambda r: bucket['http_errors'].append(str(r.status) + ' ' + r.url[:300]) if r.status >= 400 else None)


def open_shot(br, base, bucket, cam, width=1440, height=900):
    ctx = br.new_context(viewport={'width': width, 'height': height}, device_scale_factor=1, user_agent=DESKTOP_UA)
    pg = ctx.new_page()
    attach_console(pg, bucket)
    url = f'{base}/portal-preview.html?manual=1&cam={cam}'
    last_err = None
    for attempt in range(4):
        try:
            pg.goto(url, wait_until='domcontentloaded', timeout=60000)
            last_err = None
            break
        except Exception as e:  # 공유 GPU 호스트의 간헐 ERR_ABORTED 대비 재시도
            last_err = e
            time.sleep(2.0)
    if last_err is not None:
        raise last_err
    return ctx, pg


def run_shot(pw, base, sid, cam, mode, fname, out_prefix, wait_s, attempts=4, width=1440, height=900):
    last = None
    for attempt in range(attempts):
        bucket = {'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': []}
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        try:
            ctx, pg = open_shot(br, base, bucket, cam, width, height)
            t0 = time.time()
            try:
                pg.wait_for_function("() => window.__PORTAL__ && window.__PORTAL__.ready === true", timeout=int(wait_s * 1000))
            except Exception as e:
                bucket['ready_timeout'] = str(e)[:300]
            ready_s = round(time.time() - t0, 2)
            kind, val = mode
            info = pg.evaluate("""([cam, kind, val]) => {
                window.__PORTAL_SET_CAM__(cam);
                if (kind === 'opening') {
                    window.__PORTAL_CLOSE__(true);
                    window.__PORTAL_STEP__(4, 1 / 30);
                    window.__PORTAL_SEEK_OPENING__(val);
                } else {
                    window.__PORTAL_SET_OPEN__(1);
                    window.__PORTAL_STEP__(36, 1 / 30);   // 1.2s 정착 — 소용돌이·스파크·불꽃 위상 고정
                }
                return window.__PORTAL_INFO__();
            }""", [cam, kind, val])
            pg.wait_for_timeout(320)
            path = f"{DOWNLOADS}/{out_prefix}{fname}.png"
            pg.screenshot(path=path, timeout=180000)
            try:
                ctx.close(); br.close()
            except Exception:
                pass
            return {'id': sid, 'path': path, 'ready_s': ready_s, 'info': info, 'bucket': bucket}
        except Exception as e:
            last = e
            try:
                br.close()
            except Exception:
                pass
            time.sleep(3.0 + attempt * 2.0)
    raise last


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    ap.add_argument('--out-prefix', default='')
    ap.add_argument('--probe', default='/workspace/work/portal_diablo_probe.json')
    ap.add_argument('--wait', type=float, default=240.0)
    ap.add_argument('--shots', default='')
    args = ap.parse_args()
    wanted = [s for s in args.shots.split(',') if s]

    srv, port = start_server(args.root)
    base = f'http://127.0.0.1:{port}'
    out = {'base': base, 'shots': [], 'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': [], 'mobile': None}
    with sync_playwright() as pw:
        for sid, cam, mode, fname in SHOTS:
            if wanted and sid not in wanted:
                continue
            r = run_shot(pw, base, sid, cam, mode, fname, args.out_prefix, args.wait)
            info, bucket = r['info'], r['bucket']
            out['shots'].append({'id': sid, 'path': r['path'], 'ready_s': r['ready_s'], 'info': info})
            for k in ('console', 'pageerrors', 'requestfailed', 'http_errors'):
                out[k].extend([dict(e, shot=sid) if isinstance(e, dict) else f'{sid}: {e}' for e in bucket[k]])
            pp = info.get('portal', {})
            print('shot', sid, r['path'], 'ready', r['ready_s'], 's',
                  {k: pp.get(k) for k in ('phase', 'openness', 'triangles')},
                  'errors', info.get('errors'), 'inside', info.get('inside'), flush=True)
        # 모바일 가로 확인
        if (not wanted) or ('mobile' in wanted):
            r = run_shot(pw, base, 'mobile', 'front', ('open', 1.0), 'portal-diablo-mobile', args.out_prefix, args.wait, width=812, height=375)
            out['mobile'] = {'path': r['path'], 'viewport': r['info'].get('viewport'), 'errors': r['info'].get('errors')}
            for k in ('console', 'pageerrors', 'requestfailed', 'http_errors'):
                out[k].extend([dict(e, shot='mobile') if isinstance(e, dict) else f'mobile: {e}' for e in r['bucket'][k]])
            print('shot mobile', r['path'], out['mobile'], flush=True)
    srv.shutdown()
    with open(args.probe, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(json.dumps({k: out.get(k) for k in ('console', 'pageerrors', 'requestfailed', 'http_errors', 'mobile')}, ensure_ascii=False)[:2000])
    print('total shots', len(out['shots']))


if __name__ == '__main__':
    main()
