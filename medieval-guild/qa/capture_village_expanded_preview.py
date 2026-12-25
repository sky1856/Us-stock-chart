#!/usr/bin/env python3
"""hometown-preview.html 헤드리스 Chromium 실화면 캡처·검증 (2026-12-26 고향 마을 확장 3D 폴리시).

  python3 qa/capture_village_expanded_preview.py            (medieval-guild 폴더에서)

산출(기본 → /workspace/downloads):
  village-expanded-overview.png           전체 조감 (확장 마을 한눈)
  village-expanded-wheat-windmill.png     서쪽 황금 밀밭 · 4날개 천 돛 풍차 · 허수아비 · 건초
  village-expanded-brook-waterwheel.png   남쪽 시냇물 · 아치형 나무 다리 · 물레방아
  village-expanded-north-pines.png        북쪽 구릉 소나무 숲 (60그루 이상) · 덤불 · 이끼 바위
  village-expanded-inn-sign.png           여관 조각 나무 간판(멧돼지+맥주잔) + 5m 근접 1줄 라벨
  village-expanded-mobile-hud.png         모바일 가로(812×375) HUD 겹침 확인
  /workspace/work/village_expanded_probe.json

· SwiftShader 소프트웨어 렌더는 한 세션에서 스크린샷을 여러 장 뜨면 WebGL 컨텍스트를 잃어버려
  (black frame) 사진마다 새 브라우저를 열어 한 장씩 찍고, glLost 면 한 번 더 시도한다.
"""
import argparse, functools, http.server, json, os, socketserver, threading, time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1536']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
DOWNLOADS = '/workspace/downloads'

SHOT_TO_PRESET = {
    'overview': 'overview',
    'wheat-windmill': 'wheatWindmill',
    'brook-waterwheel': 'brookWaterwheel',
    'north-pines': 'northPines',
    'inn-sign': 'innSign',
}

INFO_JS = """() => ({
    preset: window.__H3D.preset,
    label: window.__H3Dlabel(),
    stats: window.__HOMETOWN3D__.getStats(),
    errors: window.__H3D.errors.slice(0, 8),
    glLost: !!(window.__HOMETOWN3D__.getRenderer() && window.__HOMETOWN3D__.getRenderer().getContext() && window.__HOMETOWN3D__.getRenderer().getContext().isContextLost && window.__HOMETOWN3D__.getRenderer().getContext().isContextLost())
})"""

MOBILE_JS = """() => {
  const r = (id) => { const e = document.getElementById(id); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; };
  const tabs = [...document.querySelectorAll('#presetTabs button')].map(b => { const rr = b.getBoundingClientRect(); return [Math.round(rr.left), Math.round(rr.top), Math.round(rr.right), Math.round(rr.bottom)]; });
  return { title: r('placeTitle'), tabsBox: r('presetTabs'), tabs, hint: r('hint'), signLabel: r('signLabel'), scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth };
}"""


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
    ap.add_argument('--out-prefix', default='village-expanded')
    ap.add_argument('--probe', default='/workspace/work/village_expanded_probe.json')
    ap.add_argument('--wait', type=float, default=120.0)
    ap.add_argument('--shots', default='overview,wheat-windmill,brook-waterwheel,north-pines,inn-sign')
    ap.add_argument('--no-mobile', action='store_true')
    args = ap.parse_args()

    srv, port = start_server(args.root)
    base = f'http://127.0.0.1:{port}'
    out = {'base': base, 'shots': [], 'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': [], 'stats': None}
    shots = [s for s in args.shots.split(',') if s]
    with sync_playwright() as pw:
        for shot in shots:
            preset = SHOT_TO_PRESET.get(shot, shot)
            attempt = 0
            while True:
                attempt += 1
                br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
                ctx = br.new_context(viewport={'width': args.width, 'height': args.height}, device_scale_factor=1, user_agent=DESKTOP_UA)
                pg = ctx.new_page()
                attach_console(pg, out)
                url = f'{base}/hometown-preview.html?manual=1&quality={args.quality}&preset={preset}'
                pg.goto(url, wait_until='domcontentloaded', timeout=60000)
                t0 = time.time()
                try:
                    pg.wait_for_function("() => window.__H3D && window.__H3D.ready === true", timeout=int(args.wait * 1000))
                except Exception as e:
                    out['ready_timeout'] = str(e)[:400]
                out['ready_seconds'] = round(time.time() - t0, 2)
                pg.evaluate("() => { window.__H3Dstep(8); }")
                info_extra = {}
                if shot == 'inn-sign':
                    # 5m 근접 라벨 시연 — 여관 간판 닻(문 앞 지면)에 프로브를 옮긴다
                    info_extra['probe'] = pg.evaluate("() => { const a = window.__H3Dsigns.tavern.anchor; window.__H3DprobeAt(a.x, a.z); window.__H3Dstep(3); return window.__H3Dlabel(); }")
                    pg.wait_for_timeout(420)   # 라벨 페이드인(240ms) 대기
                else:
                    pg.evaluate("() => { window.__H3DclearProbe(); window.__H3Dstep(2); }")
                pg.wait_for_timeout(200)
                info = pg.evaluate(INFO_JS)
                if info.get('glLost') and attempt < 3:
                    print('glLost retry', shot, attempt, flush=True)
                    ctx.close(); br.close()
                    time.sleep(1.2)
                    continue
                path = f'{DOWNLOADS}/{args.out_prefix}-{shot}.png'
                pg.screenshot(path=path, timeout=180000)
                out['shots'].append({'shot': shot, 'preset': preset, 'path': path, 'attempts': attempt, 'info': info, 'extra': info_extra})
                print('shot', shot, path, {'preset': info['preset'], 'attempts': attempt, 'errors': info['errors'], 'glLost': info['glLost'],
                                            'meshes': info['stats']['meshes'], 'wheat': info['stats']['wheat'], 'hill': info['stats']['hill']}, flush=True)
                if shot == 'inn-sign':
                    out['inn_sign_label'] = info['label']
                if out.get('stats') is None:
                    out['stats'] = info['stats']
                # 마지막 샷 페이지에서 모바일 가로 HUD 겹침 확인(812×375) 후 닫는다
                if not args.no_mobile and shot == shots[-1]:
                    pg.set_viewport_size({'width': 812, 'height': 375})
                    pg.wait_for_timeout(320)
                    pg.evaluate("() => { window.__H3Dchoose('overview', true); window.__H3Dstep(4); }")
                    pg.wait_for_timeout(240)
                    out['mobile_hud'] = pg.evaluate(MOBILE_JS)
                    pg.screenshot(path=f'{DOWNLOADS}/{args.out_prefix}-mobile-hud.png', timeout=180000)
                ctx.close(); br.close()
                break
    srv.shutdown()
    with open(args.probe, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(json.dumps({k: out[k] for k in ('ready_seconds', 'pageerrors', 'requestfailed', 'http_errors') if k in out}, ensure_ascii=False)[:1200])
    print('console warns', len(out.get('console', [])))
    print('STATS', json.dumps(out.get('stats'), ensure_ascii=False)[:1200])


if __name__ == '__main__':
    main()
