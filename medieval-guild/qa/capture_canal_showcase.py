#!/usr/bin/env python3
"""canal-showcase.html 헤드리스 Chromium 실화면 캡처·검증 — 운하 표준 v2 (2026-12-26).

  python3 qa/capture_canal_showcase.py                (medieval-guild 폴더에서)
  python3 qa/capture_canal_showcase.py --shots overview,passing,harbor

  · 샷마다 새 페이지(컨텍스트·브라우저)를 열어 SwiftShader 누적 메모리(검은 화면)를 피한다.
산출(기본 → /workspace/downloads):
  canal-wide-v2-overview.png      🚢 조감 (메인 14m · 바지선 2척 교행 · 아치교 · 수문 · 지선 6.5m · 외해 항구)
  canal-wide-v2-passing.png       ⛵ 바지선 2척 아치교·수문 교행 근접
  canal-wide-v2-harbor.png        ⚓ 외해 항구 · 캐랙 22m 정박 · 등대 · 크레인
  canal-wide-v2-branch.png        🌿 지선 6.5m · 나무다리 · 나룻배 통과
  canal-wide-v2-canal.png         🌉 아치교 근경
  canal-wide-v2-lock-closed.png   🚪 가동식 수문 닫힘 (통로 폭 13m · 하류 포말 · 상류 +0.42m)
  canal-wide-v2-lock-open.png     🔓 가동식 수문 열림 (문짝 95° 개방)
  canal-wide-v2-vessels.png       선박 비교 (나룻배 · 바지선 ×2 · 캐랙)
  canal-wide-v2-14modules.png     🧱 운하 키트 14종 4×4 진열
  canal-wide-v2-mobile.png        📱 812×375 가로 모바일 HUD 확인
  /workspace/work/canal_kit_probe.json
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

# shot id, tab, cam, lock level(0..1, 1=open), filename
SHOTS = [
    ('overview', 'overview', 'overview', 1, 'canal-wide-v2-overview'),
    ('passing', 'overview', 'passing', 1, 'canal-wide-v2-passing'),
    ('harbor', 'overview', 'harbor', 1, 'canal-wide-v2-harbor'),
    ('branch', 'overview', 'branch', 1, 'canal-wide-v2-branch'),
    ('canal', 'overview', 'canal', 1, 'canal-wide-v2-canal'),
    ('lock-closed', 'lock', 'lock', 0, 'canal-wide-v2-lock-closed'),
    ('lock-open', 'lock', 'lock', 1, 'canal-wide-v2-lock-open'),
    ('vessels', 'vessels', 'vessels', 1, 'canal-wide-v2-vessels'),
    ('kit', 'kit', 'kit', 1, 'canal-wide-v2-14modules'),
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


def open_shot(br, base, bucket, tab, cam, width=1440, height=900):
    ctx = br.new_context(viewport={'width': width, 'height': height}, device_scale_factor=1, user_agent=DESKTOP_UA)
    pg = ctx.new_page()
    attach_console(pg, bucket)
    url = f'{base}/canal-showcase.html?manual=1&tab={tab}&cam={cam}'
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


def run_shot(pw, base, sid, tab, cam, lock, fname, out_prefix, wait_s, attempts=4):
    """한 샷을 새 브라우저에서 캡처. 공유 GPU 호스트의 간헐 ERR_ABORTED·Target crash 대비 재시도."""
    last = None
    for attempt in range(attempts):
        bucket = {'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': []}
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)  # 샷마다 새 브라우저 = GPU 프로세스 초기화
        try:
            ctx, pg = open_shot(br, base, bucket, tab, cam)
            t0 = time.time()
            try:
                pg.wait_for_function("() => window.__CANAL__ && window.__CANAL__.ready === true", timeout=int(wait_s * 1000))
            except Exception as e:
                bucket['ready_timeout'] = str(e)[:300]
            ready_s = round(time.time() - t0, 2)
            pg.evaluate("""([tab, cam, lock, sid]) => {
                window.__CANAL_SET_TAB__(tab);
                window.__CANAL_SET_CAM__(cam);
                window.__CANAL_SET_LOCK__(lock, true);
                if (sid === 'branch') window.__CANAL_SET_ROWBOAT__(39.9);   // 나무다리 밑 통과 직전
                window.__CANAL_STEP__(16, 0.05);
            }""", [tab, cam, lock, sid])
            pg.wait_for_timeout(300)
            path = f"{DOWNLOADS}/{out_prefix}{fname}.png"
            pg.screenshot(path=path, timeout=180000)
            info = pg.evaluate("() => { const i = window.__CANAL_INFO__(); return { tab: i.tab, cam: i.cam, frames: i.frames, errors: i.errors.slice(0, 8), lock: { t: i.lock.t, closed: i.lock.closed, open: i.lock.open, doorAngleDeg: i.lock.doorAngleDeg, upstreamRise: i.lock.upstreamRise }, tris: i.stats.tris, kitTris: i.kitTris, adapted: i.adapted }; }")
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
    ap.add_argument('--probe', default='/workspace/work/canal_kit_probe.json')
    ap.add_argument('--wait', type=float, default=240.0)
    ap.add_argument('--shots', default='')
    args = ap.parse_args()
    wanted = [s for s in args.shots.split(',') if s]

    srv, port = start_server(args.root)
    base = f'http://127.0.0.1:{port}'
    out = {'base': base, 'shots': [], 'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': [], 'mobile': None}
    with sync_playwright() as pw:
        for sid, tab, cam, lock, fname in SHOTS:
            if wanted and sid not in wanted:
                continue
            r = run_shot(pw, base, sid, tab, cam, lock, fname, args.out_prefix, args.wait)
            info, bucket = r['info'], r['bucket']
            out['shots'].append({'id': sid, 'path': r['path'], 'ready_s': r['ready_s'], 'info': info})
            for k in ('console', 'pageerrors', 'requestfailed', 'http_errors'):
                out[k].extend([dict(e, shot=sid) if isinstance(e, dict) else f'{sid}: {e}' for e in bucket[k]])
            print('shot', sid, r['path'], {k: info[k] for k in ('tab', 'cam', 'frames', 'errors')}, flush=True)
        # 모바일 가로 확인
        if not wanted or 'mobile' in wanted:
            bucket = {'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': []}
            br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
            ctx, pg = open_shot(br, base, bucket, 'overview', 'overview', width=812, height=375)
            pg.wait_for_function("() => window.__CANAL__ && window.__CANAL__.ready === true", timeout=int(args.wait * 1000))
            pg.evaluate("() => { window.__CANAL_SET_TAB__('overview'); window.__CANAL_SET_CAM__('overview'); window.__CANAL_STEP__(3, 0.05); }")
            pg.wait_for_timeout(240)
            pg.screenshot(path=f"{DOWNLOADS}/{args.out_prefix}canal-wide-v2-mobile.png", timeout=180000)
            out['mobile'] = pg.evaluate("() => ({ innerW: window.innerWidth, innerH: window.innerHeight, scrollW: document.documentElement.scrollWidth, errors: window.__CANAL__.errors.slice(0, 6) })")
            for k in ('console', 'pageerrors', 'requestfailed', 'http_errors'):
                out[k].extend([dict(e, shot='mobile') if isinstance(e, dict) else f'mobile: {e}' for e in bucket[k]])
            ctx.close(); br.close()
    srv.shutdown()
    with open(args.probe, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(json.dumps({k: out.get(k) for k in ('console', 'pageerrors', 'requestfailed', 'http_errors', 'mobile')}, ensure_ascii=False)[:2000])
    print('total shots', len(out['shots']))


if __name__ == '__main__':
    main()
