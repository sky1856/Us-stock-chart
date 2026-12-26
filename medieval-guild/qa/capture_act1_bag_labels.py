#!/usr/bin/env python3
"""act1.html 가방(장비 12슬롯 + 물약 2칸) 라벨 간격 실화면 캡처·검증.

  python3 qa/capture_act1_bag_labels.py          (medieval-guild 폴더에서)

산출(기본 → /workspace/downloads):
  village-nature-v1-bag-labels.png        데스크톱 1280×720 가방 — 12슬롯 한글 라벨 프레임 간격 확인
  village-nature-v1-bag-labels-mobile.png 모바일 가로 844×390(노치 safe-area 시뮬레이션)
  /workspace/work/village_nature_bag_probe.json

검증: 각 슬롯(em 라벨)의 사각형이 슬롯 프레임(테두리)과 겹치지 않고, 라벨 윗변~프레임 아래변·라벨 아랫변~다음 슬롯 윗변 여유(px)를 실측한다.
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
MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
DOWNLOADS = '/workspace/downloads'

MEASURE_JS = """() => {
  const round = (v) => Math.round(v * 100) / 100;
  const out = { groups: {}, bad: 0, total: 0, minLabelTopGap: 99, minLabelBottomGap: 99, overflowY: null };
  for (const id of ['slotsL', 'slotsR', 'potRow']) {
    const box = document.getElementById(id);
    const slots = Array.from(box.querySelectorAll('.a1-slot'));
    const rows = [];
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      const sr = s.getBoundingClientRect();
      const em = s.querySelector('em');
      const er = em.getBoundingClientRect();
      const cs = getComputedStyle(em);
      // 라벨(글자 상자)이 슬롯 프레임 안쪽으로 들어오는 양(px)
      const overlapFrame = Math.min(sr.bottom, er.bottom) - Math.max(sr.top, er.top);
      // 같은 열의 다음 슬롯 윗변까지 여유
      let nextGap = null;
      if (id === 'slotsL' || id === 'slotsR') {
        const nx = slots[i + 1];
        if (nx) nextGap = round(nx.getBoundingClientRect().top - er.bottom);
      }
      const topGap = round(er.top - sr.bottom);
      rows.push({ text: em.textContent, slot: [round(sr.left), round(sr.top), round(sr.right), round(sr.bottom)], label: [round(er.left), round(er.top), round(er.right), round(er.bottom)],
        fontPx: round(parseFloat(cs.fontSize)), lineH: round(parseFloat(cs.lineHeight)), overlapFrame: round(overlapFrame), topGap, nextGap });
      out.total++;
      if (overlapFrame > 0.01 || (nextGap != null && nextGap < 0.5)) out.bad++;
      if (topGap < out.minLabelTopGap) out.minLabelTopGap = topGap;
      if (nextGap != null && nextGap < out.minLabelBottomGap) out.minLabelBottomGap = nextGap;
    }
    out.groups[id] = rows;
  }
  const card = document.querySelector('#a1Bag .a1-bag-card').getBoundingClientRect();
  const body = document.querySelector('#a1Bag .a1-bag-body');
  const br = body.getBoundingClientRect();
  out.card = [round(card.left), round(card.top), round(card.right), round(card.bottom)];
  out.cardInViewport = card.left >= 0 && card.top >= 0 && card.right <= innerWidth + 0.5 && card.bottom <= innerHeight + 0.5;
  out.bodyScroll = [body.scrollHeight, body.clientHeight, body.scrollWidth, body.clientWidth];
  out.viewport = [innerWidth, innerHeight];
  return out;
}"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 5.0
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


class ThreadedServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 64


def start_server(root):
    srv = ThreadedServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def open_bag_in_village(pg, base):
    pg.goto(base + '/act1.html?class=warrior&a1time=day', wait_until='domcontentloaded', timeout=90000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=120000, polling=300)
    pg.wait_for_timeout(700)
    # 침대 기상 스킵 → 상자 → 회상 시네마 스킵 → 유품 수령 → 문 밖 마을 → 가방
    pg.evaluate("() => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); }")
    pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=12000)
    pg.wait_for_timeout(200)
    pg.evaluate("() => { const p = window.A1.player; p.x = -0.15; p.z = -0.3; }")
    pg.wait_for_timeout(300)
    pg.evaluate("() => window.A1.interactNow()")
    pg.wait_for_function("() => window.A1.opening().chestCinema.active === true", timeout=6000)
    pg.wait_for_function("() => { const o = document.getElementById('a1FlashVideo'); return !!o && !o.classList.contains('a1-hidden') && o.classList.contains('is-on'); }", timeout=20000)
    try:
        pg.wait_for_function("() => { const v = document.getElementById('a1FlashVideoEl'); return v && v.currentTime > 0.03; }", timeout=12000)
    except Exception:
        pass
    pg.evaluate("() => document.getElementById('a1FlashVideoSkip').click()")
    pg.wait_for_function("() => window.A1.opening().chestCinema.phase === 'return'", timeout=20000)
    pg.wait_for_function("() => window.A1.opening().chestCinema.active === false", timeout=20000)
    pg.wait_for_timeout(300)
    pg.evaluate("() => window.A1.interactNow()")
    pg.wait_for_function("() => !document.getElementById('a1ItemPop').classList.contains('a1-hidden')", timeout=6000)
    pg.wait_for_timeout(250)
    pg.evaluate("() => document.getElementById('popOk').click()")
    pg.wait_for_function("() => window.A1.debugState().cabin.chestOpen > 0.85", timeout=30000)
    pg.wait_for_timeout(300)
    pg.evaluate("() => { const p = window.A1.player; p.x = 2.6; p.z = 1.45; }")
    pg.wait_for_timeout(250)
    pg.evaluate("() => window.A1.interactNow()")
    pg.wait_for_timeout(600)
    pg.evaluate("() => window.A1.setMoveVector(1, 0)")
    pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor'", timeout=20000)
    pg.evaluate("() => window.A1.setMoveVector(0, 0)")
    pg.wait_for_timeout(500)
    pg.evaluate("() => window.A1.openBag()")
    pg.wait_for_timeout(450)


def shot(pw, base, w, h, mobile):
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2 if mobile else 1,
                         user_agent=MOBILE_UA if mobile else DESKTOP_UA, has_touch=mobile, is_mobile=mobile)
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
    pg.on('console', lambda m: errs.append('console:' + m.text[:200]) if m.type == 'error' else None)
    open_bag_in_village(pg, base)
    if mobile:
        # iPhone 15 가로 safe-area 시뮬레이션(좌우 59px · 하단 21px)
        pg.evaluate("() => { document.documentElement.style.setProperty('--safe-left', '59px'); document.documentElement.style.setProperty('--safe-right', '59px'); }")
        pg.wait_for_timeout(250)
    m = pg.evaluate(MEASURE_JS)
    return br, ctx, pg, m, errs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    ap.add_argument('--probe', default='/workspace/work/village_nature_bag_probe.json')
    args = ap.parse_args()
    srv, port = start_server(args.root)
    base = f'http://127.0.0.1:{port}'
    out = {}
    with sync_playwright() as pw:
        br, ctx, pg, m, errs = shot(pw, base, 1280, 720, False)
        path = os.path.join(DOWNLOADS, 'village-nature-v1-bag-labels.png')
        pg.screenshot(path=path, timeout=120000)
        out['desktop'] = {'path': path, 'measure': m, 'errors': errs[:6]}
        # 좌측 슬롯 영역 확대 크롭
        box = pg.evaluate("() => { const r = document.querySelector('#a1Bag .a1-bag-left').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }")
        pg.screenshot(path=os.path.join(DOWNLOADS, 'village-nature-v1-bag-labels-crop.png'),
                      clip={'x': max(0, box[0] - 8), 'y': max(0, box[1] - 8), 'width': box[2] - box[0] + 16, 'height': box[3] - box[1] + 16}, timeout=120000)
        print('desktop', json.dumps({k: m[k] for k in ('bad', 'total', 'minLabelTopGap', 'minLabelBottomGap', 'cardInViewport', 'card', 'bodyScroll')}, ensure_ascii=False), 'errors', errs[:3], flush=True)
        ctx.close(); br.close()

        br, ctx, pg, m2, errs2 = shot(pw, base, 844, 390, True)
        path2 = os.path.join(DOWNLOADS, 'village-nature-v1-bag-labels-mobile.png')
        pg.screenshot(path=path2, timeout=120000)
        out['mobile'] = {'path': path2, 'measure': m2, 'errors': errs2[:6]}
        print('mobile', json.dumps({k: m2[k] for k in ('bad', 'total', 'minLabelTopGap', 'minLabelBottomGap', 'cardInViewport', 'card', 'bodyScroll', 'viewport')}, ensure_ascii=False), 'errors', errs2[:3], flush=True)
        ctx.close(); br.close()
    srv.shutdown()
    with open(args.probe, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
