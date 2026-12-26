#!/usr/bin/env python3
"""castle-showcase.html 헤드리스 Chromium 실화면 캡처·검증 (2026-12-26).

  python3 qa/capture_castle_showcase.py                (medieval-guild 폴더에서)
  python3 qa/capture_castle_showcase.py --shots royal,gate-closed

  · 샷마다 새 페이지(컨텍스트)를 열어 SwiftShader 누적 메모리(검은 화면)를 피한다.
산출(기본 → /workspace/downloads):
  castle-kit-royal.png          👑 왕실 고딕·백석 성채 조감도 (성문 열림 · 도개교 내림)
  castle-kit-ironclad.png       🛡️ 북부 철벽·화강암 요새 조감도 (화로 · 방어 말뚝)
  castle-kit-frontier.png       🧱 변경 적벽돌·목조 회랑 성채 조감도 (목조회랑 · 기와)
  castle-kit-gate-closed.png    🚪 성문 완전 닫힘 — 문짝 닫힘 · 쇠살문 내림 · 도개교 올림(밖)
  castle-kit-gate-sealed.png    🔒 도개교 내림 · 쇠살문 내림 · 문짝 닫힘 (아치 안쪽 확인)
  castle-kit-gate-open.png      🔓 성문 완전 열림 — 문짝 개방 · 쇠살문 상승 · 도개교 내림
  castle-kit-gate-inside.png    🚪 안뜰 쪽(성문 안쪽)에서 본 닫힌 성문
  castle-kit-cathedral.png      ⛪ 대성당·장미창 스테인드글라스 투사 (왕실)
  castle-kit-courtyard.png      🏘️ 안뜰 + 막사 4동 증설(병력 96명) · 변경 양식
  castle-kit-ironclad-gate.png  🛡️ 북부 철벽 성문 닫힘 + 화로
  castle-kit-mobile.png         📱 812×375 가로 모바일 HUD 확인
  /workspace/work/castle_kit_probe.json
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

# shot id, style, cam, gate level(0..1, 1=open), barracks, filename
SHOTS = [
    ('royal', 'royal', 'aerial', 1, 2, 'castle-kit-royal'),
    ('ironclad', 'ironclad', 'aerial', 1, 2, 'castle-kit-ironclad'),
    ('frontier', 'frontier', 'aerial', 1, 2, 'castle-kit-frontier'),
    ('gate-closed', 'royal', 'gate', 0, 2, 'castle-kit-gate-closed'),
    ('gate-open', 'royal', 'gate', 1, 2, 'castle-kit-gate-open'),
    ('gate-sealed', 'royal', 'gate', 0.32, 2, 'castle-kit-gate-sealed'),
    ('gate-inside', 'royal', 'gateInside', 0, 2, 'castle-kit-gate-inside'),
    ('cathedral', 'royal', 'cathedral', 1, 2, 'castle-kit-cathedral'),
    ('courtyard', 'frontier', 'courtyard', 1, 4, 'castle-kit-courtyard'),
    ('ironclad-gate', 'ironclad', 'gate', 0, 3, 'castle-kit-ironclad-gate'),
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


def open_shot(br, base, bucket, style, cam, gate, barracks, width=1440, height=900):
    ctx = br.new_context(viewport={'width': width, 'height': height}, device_scale_factor=1, user_agent=DESKTOP_UA)
    pg = ctx.new_page()
    attach_console(pg, bucket)
    url = f'{base}/castle-showcase.html?manual=1&style={style}&cam={cam}'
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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    ap.add_argument('--out-prefix', default='')
    ap.add_argument('--probe', default='/workspace/work/castle_kit_probe.json')
    ap.add_argument('--wait', type=float, default=180.0)
    ap.add_argument('--shots', default='')
    args = ap.parse_args()
    wanted = [s for s in args.shots.split(',') if s]

    srv, port = start_server(args.root)
    base = f'http://127.0.0.1:{port}'
    out = {'base': base, 'shots': [], 'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': [], 'mobile': None}
    with sync_playwright() as pw:
        for sid, style, cam, gate, barracks, fname in SHOTS:
            if wanted and sid not in wanted:
                continue
            bucket = {'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': []}
            br = pw.chromium.launch(executable_path=CHROME, args=ARGS)  # 샷마다 새 브라우저 = GPU 프로세스 초기화(SwiftShader 누적 메모리 방지)
            ctx, pg = open_shot(br, base, bucket, style, cam, gate, barracks)
            t0 = time.time()
            try:
                pg.wait_for_function("() => window.__CASTLE__ && window.__CASTLE__.ready === true", timeout=int(args.wait * 1000))
            except Exception as e:
                bucket['ready_timeout'] = str(e)[:300]
            ready_s = round(time.time() - t0, 2)
            pg.evaluate("""([style, cam, gate, barracks]) => {
                window.__CASTLE_SET_BARRACKS__(barracks);
                window.__CASTLE_SET_STYLE__(style);
                window.__CASTLE_SET_CAM__(cam);
                window.__CASTLE_SET_GATE__(gate, true);
                window.__CASTLE_STEP__(10, 0.05);
            }""", [style, cam, gate, barracks])
            pg.wait_for_timeout(260)
            path = f"{DOWNLOADS}/{args.out_prefix}{fname}.png"
            pg.screenshot(path=path, timeout=180000)
            info = pg.evaluate("() => { const i = window.__CASTLE_INFO__(); return { style: i.style, cam: i.cam, frames: i.frames, errors: i.errors.slice(0, 8), gate: i.stats.gate, garrison: i.stats.garrison, tris: i.stats.tris, meshes: i.stats.meshes, adapted: i.adapted }; }")
            out['shots'].append({'id': sid, 'path': path, 'ready_s': ready_s, 'info': info})
            for k in ('console', 'pageerrors', 'requestfailed', 'http_errors'):
                out[k].extend([dict(e, shot=sid) if isinstance(e, dict) else f'{sid}: {e}' for e in bucket[k]])
            print('shot', sid, path, {k: info[k] for k in ('style', 'cam', 'frames', 'errors')}, flush=True)
            ctx.close(); br.close()
        # 모바일 가로 확인
        if not wanted or 'mobile' in wanted:
            bucket = {'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': []}
            br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
            ctx, pg = open_shot(br, base, bucket, 'frontier', 'aerial', 1, 2, width=812, height=375)
            pg.wait_for_function("() => window.__CASTLE__ && window.__CASTLE__.ready === true", timeout=int(args.wait * 1000))
            pg.evaluate("() => { window.__CASTLE_SET_BARRACKS__(4); window.__CASTLE_SET_STYLE__('frontier'); window.__CASTLE_SET_GATE__(1, true); window.__CASTLE_STEP__(3, 0.05); }")
            pg.wait_for_timeout(240)
            pg.screenshot(path=f"{DOWNLOADS}/{args.out_prefix}castle-kit-mobile.png", timeout=180000)
            out['mobile'] = pg.evaluate("() => ({ innerW: window.innerWidth, innerH: window.innerHeight, scrollW: document.documentElement.scrollWidth, errors: window.__CASTLE__.errors.slice(0, 6) })")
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
