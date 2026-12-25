#!/usr/bin/env python3
"""east-field-preview.html 헤드리스 Chromium 실화면 캡처·검증 (2026-12-25).

  python3 qa/capture_east_field_preview.py            (medieval-guild 폴더에서)

산출(기본 → /workspace/downloads):
  east-field-zone1-meadow.png       1구역 초원 입구 (1440×900)
  east-field-zone2-pinehill.png     2구역 소나무 숲 언덕 · 모닥불 야영지
  east-field-zone3-watchtower.png   3구역 낡은 망루 폐허 · 정찰대장 · 낡은 군마
  east-field-drops-portal.png       은은한 빛기둥 + 마을 복귀 포탈 + 획득 후 잔그림자 0 확인
  east-field-boss-intro.png         3D 폴백 등장씬 배너 「잿빛 깃발 · 정찰대장」 + 망루 역광 + 정찰대장
  east-field-boss-intro-video.png   (선택) 승인된 21:9 시네마 영상 재생 프레임
  /workspace/work/east_field_probe.json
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
    ap.add_argument('--out-prefix', default='east-field')
    ap.add_argument('--probe', default='/workspace/work/east_field_probe.json')
    ap.add_argument('--wait', type=float, default=95.0)
    ap.add_argument('--shots', default='meadow,pinehill,watchtower,drops,boss-intro')
    ap.add_argument('--preset', default='meadow')
    ap.add_argument('--video-shot', action='store_true', help='영상 등장씬 프레임도 별도 캡처')
    args = ap.parse_args()

    srv, port = start_server(args.root)
    base = f'http://127.0.0.1:{port}'
    out = {'base': base, 'shots': [], 'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': [], 'info': None, 'mobile_hud': None}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport={'width': args.width, 'height': args.height}, device_scale_factor=1, user_agent=DESKTOP_UA)
        pg = ctx.new_page()
        attach_console(pg, out)
        url = f'{base}/east-field-preview.html?manual=1&quality={args.quality}&video=0&preset={args.preset}'
        pg.goto(url, wait_until='domcontentloaded', timeout=60000)
        t0 = time.time()
        try:
            pg.wait_for_function("() => window.__EF3D && window.__EF3D.ready === true", timeout=int(args.wait * 1000))
        except Exception as e:
            out['ready_timeout'] = str(e)[:400]
        out['ready_seconds'] = round(time.time() - t0, 2)
        shots = [s for s in args.shots.split(',') if s]

        for shot in shots:
            if shot == 'boss-intro':
                # 3D 폴백 등장씬 — 배너 완전히 뜨고 대장이 안뜰로 걸어 나온 시점(t≈2.55s, 3.5s 중)
                pg.evaluate("() => { window.__EFchoose('watchtower', true); window.__EFstep(4, 0.05); }")
                pg.evaluate("() => { window.__EFintro({ duration: 3.5 }); }")
                pg.evaluate("() => { window.__EFstep(51, 0.05); }")   # 2.55s
                pg.wait_for_timeout(180)
                path = f'{DOWNLOADS}/{args.out_prefix}-boss-intro.png'
                pg.screenshot(path=path, timeout=180000)
                info = pg.evaluate("() => ({ state: window.__EASTFIELD__.getBossIntroState(), bannerAlpha: window.__EF3D.bannerAlpha, bannerText: window.__EF3D.bannerText, phase: window.__EF3D.introPhase })")
                out['shots'].append({'shot': shot, 'path': path, 'info': info})
                print('shot', shot, path, info, flush=True)
                # 인트로를 끝까지 진행해 복귀 확인
                pg.evaluate("() => { window.__EFstep(26, 0.05); }")
                out['intro_after'] = pg.evaluate("() => window.__EASTFIELD__.getBossIntroState()")
                continue
            if shot == 'drops':
                pg.evaluate("() => { window.__EFchoose('drops', true); window.__EFstep(4, 0.05); window.__EFdropTest(); window.__EFportal(); window.__EFstep(14, 0.05); }")
                pg.wait_for_timeout(180)
                path = f'{DOWNLOADS}/{args.out_prefix}-drops-portal.png'
                pg.screenshot(path=path, timeout=180000)
                info = pg.evaluate("() => ({ state: window.__EASTFIELD__.getState(), shadowCheck: window.__EF3D.shadowCheck, portal: window.__EASTFIELD__.getPortalState(), drops: window.__EASTFIELD__.listActiveDrops() })")
                out['shots'].append({'shot': shot, 'path': path, 'info': info})
                print('shot', shot, path, {k: info[k] for k in ('shadowCheck', 'portal')}, flush=True)
                # 획득 후 잔그림자 0 검증 캡처
                pg.evaluate("() => { window.__EFpickupAll(); window.__EFstep(4, 0.05); }")
                pg.wait_for_timeout(120)
                path2 = f'{DOWNLOADS}/{args.out_prefix}-drops-picked.png'
                pg.screenshot(path=path2, timeout=180000)
                info2 = pg.evaluate("() => ({ shadowCheck: window.__EF3D.shadowCheck, drops: window.__EASTFIELD__.listActiveDrops(), stats: window.__EASTFIELD__.getStats() })")
                out['shots'].append({'shot': 'drops-picked', 'path': path2, 'info': info2})
                print('shot drops-picked', path2, info2['shadowCheck'], flush=True)
                continue
            if shot == 'portal-enter':
                pg.evaluate("() => { window.__EFstep(4, 0.05); }")
                r = pg.evaluate("() => window.__EFportal()")
                out.setdefault('portal_enter', []).append(r)
                continue
            # 일반 구역 프리셋
            pg.evaluate("([id]) => { window.__EFchoose(id, true); window.__EFstep(8, 0.05); }", [shot])
            pg.wait_for_timeout(160)
            path = f'{DOWNLOADS}/{args.out_prefix}-{shot}.png'
            pg.screenshot(path=path, timeout=180000)
            info = pg.evaluate("() => ({ preset: window.__EF3D.preset, state: window.__EASTFIELD__.getState(), stats: window.__EASTFIELD__.getStats(), errors: window.__EF3D.errors.slice(0, 6) })")
            out['shots'].append({'shot': shot, 'path': path, 'info': info})
            print('shot', shot, path, {'preset': info['preset'], 'errors': info['errors'], 'meshes': info['stats']['meshes'], 'trees': info['stats']['treeSource']}, flush=True)

        out['info'] = pg.evaluate("() => window.__EFinfo()")
        # 모바일 가로 HUD 겹침 확인(812×375)
        pg.set_viewport_size({'width': 812, 'height': 375})
        pg.wait_for_timeout(320)
        pg.evaluate("() => { window.__EFchoose('meadow', true); window.__EFstep(5, 0.05); }")
        pg.wait_for_timeout(240)
        out['mobile_hud'] = pg.evaluate("""() => {
          const r = (id) => { const e = document.getElementById(id); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; };
          const tabs = [...document.querySelectorAll('#presetTabs button')].map(b => { const rr = b.getBoundingClientRect(); return [Math.round(rr.left), Math.round(rr.top), Math.round(rr.right), Math.round(rr.bottom)]; });
          const acts = [...document.querySelectorAll('#actionBar button')].map(b => { const rr = b.getBoundingClientRect(); return [Math.round(rr.left), Math.round(rr.right)]; });
          return { title: r('placeTitle'), tabs, actionBar: r('actionBar'), acts, hint: r('hint'), scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth };
        }""")
        pg.screenshot(path=f'{DOWNLOADS}/{args.out_prefix}-mobile-hud.png', timeout=180000)
        br.close()
    srv.shutdown()
    with open(args.probe, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(json.dumps({k: out[k] for k in ('ready_seconds', 'console', 'pageerrors', 'requestfailed', 'http_errors', 'mobile_hud') if k in out}, ensure_ascii=False)[:1800])
    print('INFO', json.dumps(out.get('info'), ensure_ascii=False)[:1600])


if __name__ == '__main__':
    main()
