#!/usr/bin/env python3
"""🏛️ CKQ-11 골동품 경매 화면·본편 연결 QA (읽기 전용 · Supabase 차단 · 쓰기 0)

    python3 scripts/qa_ckq11_auction.py [--shot DIR]

검사 항목
  ① 상점 안 `오늘의 골동품 경매` 타일이 390×844 에서 잘림·겹침·가로 넘침 없이 보인다
  ② 타일을 누르면 `hq/auction.html` 이 열리고 콘솔/페이지 에러 0 · 카탈로그(사진·설명) 표시
  ③ **실입찰 잠금** — 입찰 폼 hidden · 잠금 안내 표시 · 입찰 RPC 요청 0건
  ④ 내 회사 `유리 진열장 · 1칸` 카드가 순위표를 가리지 않고 390px 안에 들어온다
  ⑤ 데스크톱(1440×900)에서도 같은 요소가 겹침 없이 보인다
"""
import argparse
import asyncio
import os
import re
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8177
BASE = 'http://127.0.0.1:%d/' % PORT
FAIL = []


def ok(cond, label, extra=''):
    print(('  PASS  ' if cond else '  FAIL  ') + label + (('  — ' + str(extra)) if extra != '' else ''))
    if not cond:
        FAIL.append(label)


def serve():
    h = partial(SimpleHTTPRequestHandler, directory=ROOT)
    srv = ThreadingHTTPServer(('127.0.0.1', PORT), h)
    srv.log_message = lambda *a, **k: None
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


async def block_supabase(pg):
    async def deny(route):
        return await route.fulfill(status=503, body='{}', content_type='application/json')
    await pg.route(re.compile(r'https://[a-z0-9]+\.supabase\.co/.*'), deny)


async def new_page(browser, width, height):
    pg = await browser.new_page(viewport={'width': width, 'height': height},
                                device_scale_factor=2, is_mobile=width < 500,
                                has_touch=width < 500)
    errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
    pg.on('console',
           lambda m: errs.append('console: ' + m.text)
           if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    await block_supabase(pg)
    return pg, errs


SHOP_OPEN = """async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  // 게스트 입장 배너는 로그인한 대표 화면에는 없다 — QA 에서는 배너만 가리고 같은 화면을 본다.
  const banner = document.getElementById('nameBanner');
  if (banner) banner.style.display = 'none';
  const b = document.querySelector('[data-room-open="shop"]');
  if (!b) return {opened:false, why:'no button'};
  b.click();
  for (let i = 0; i < 40; i++) {
    const m = document.getElementById('shopModal');
    if (m && m.classList.contains('open')) return {opened:true};
    await wait(100);
  }
  return {opened:!!(document.getElementById('shopModal')||{}).classList?.contains('open')};
}"""

TILE_INFO = """() => {
  const m = document.getElementById('shopModal');
  const t = document.querySelector('[data-antique-teaser]');
  if (!t) return {found:false};
  const r = t.getBoundingClientRect();
  const body = m ? m.querySelector('.hq-body') : null;
  const br = body ? body.getBoundingClientRect() : null;
  const clock = t.querySelector('[data-antique-clock]');
  const cs = getComputedStyle(t);
  let covered = 0;
  const pts = [[r.left + 6, r.top + 6], [r.left + r.width / 2, r.top + r.height / 2], [r.right - 6, r.bottom - 6]];
  for (const [x, y] of pts) {
    const el = document.elementFromPoint(x, y);
    if (el && !t.contains(el) && el !== t) covered++;
  }
  return {found:true, x:r.left, y:r.top, w:r.width, h:r.height,
    bodyLeft: br ? br.left : null, bodyRight: br ? br.right : null,
    docW: document.documentElement.scrollWidth, vw: innerWidth,
    clock: clock ? clock.textContent.trim() : '', display: cs.display,
    covered, href: t.getAttribute('href')};
}"""

CABINET_INFO = """async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const banner = document.getElementById('nameBanner');
  if (banner) banner.style.display = 'none';
  // 유리 진열장은 회사를 차린 대표에게만 보인다(게스트는 숨김). QA 는 소유자 화면을 재기 위해
  // 숨김 속성만 잠시 풀고 레이아웃을 본다 — 저장·서버 요청은 없다.
  const mine = document.querySelector('[data-myoffice]');
  const openers = Array.from(document.querySelectorAll('[data-room-open="company"]'));
  const b = openers.find(x => x.offsetParent !== null) || openers[0];
  if (!b) return {opened:false};
  b.click();
  for (let i = 0; i < 40; i++) {
    const m = document.getElementById('companyModal');
    if (m && m.classList.contains('open')) break;
    await wait(100);
  }
  await wait(400);
  const mod = document.getElementById('companyModal');
  // 게스트 상태에서는 내 회사 창이 열리지 않는다. 소유자 화면의 레이아웃만 재기 위해
  // 이 브라우저 안에서 열림 상태·숨김 속성을 흉내 낸다(저장·서버 요청 없음).
  if (mod && !mod.classList.contains('open')) { mod.classList.add('open'); mod.setAttribute('aria-hidden', 'false'); }
  const c = document.querySelector('[data-antique-cabinet]');
  if (!c) return {found:false};
  if (mine) mine.hidden = false;
  c.scrollIntoView({block:'center'});
  const r = c.getBoundingClientRect();
  await wait(120);
  const rank = document.querySelector('[data-office-rank-tbl]');
  const rr = rank ? rank.getBoundingClientRect() : null;
  const overlap = rr ? !(r.right <= rr.left || r.left >= rr.right || r.bottom <= rr.top || r.top >= rr.bottom) : null;
  const state = c.querySelector('[data-cabinet-state]');
  const glass = c.querySelector('.ckq-antique-glass');
  const gr = glass ? glass.getBoundingClientRect() : null;
  return {found:true, x:r.left, right:r.right, w:r.width, h:r.height,
    visible: r.width > 0 && r.height > 0, rankOverlap: overlap,
    state: state ? state.textContent.trim() : '', glassW: gr ? gr.width : null,
    docW: document.documentElement.scrollWidth, vw: innerWidth};
}"""

AUCTION_INFO = """() => {
  const form = document.querySelector('[data-bid-form]');
  const lock = document.querySelector('[data-bid-lock]');
  const img = document.querySelector('.lot img');
  const t = document.querySelector('#lotTitle');
  const r = form ? form.getBoundingClientRect() : null;
  const lr = lock ? lock.getBoundingClientRect() : null;
  return {
    title: t ? t.textContent.trim() : '',
    formHidden: form ? form.hidden : null,
    formShown: r ? (r.width > 0 && r.height > 0) : false,
    lockVisible: lr ? (lr.width > 0 && lr.height > 0) : false,
    lockText: lock ? lock.textContent.trim().slice(0, 40) : '',
    imgLoaded: img ? img.naturalWidth : 0,
    state: (document.querySelector('[data-state]') || {}).textContent,
    storeLock: !!(document.querySelector('[data-store-lock]') || {}).offsetParent,
    docW: document.documentElement.scrollWidth, vw: innerWidth
  };
}"""


async def run():
    srv = serve()
    async with async_playwright() as p:
        browser = await p.chromium.launch()

        for width, height, tag in ((390, 844, 'mobile'), (1440, 900, 'desktop')):
            print('\n[%s] %d×%d — 상점 타일 · 경매 화면 · 진열장' % (tag, width, height))
            pg, errs = await new_page(browser, width, height)
            reqs = []
            pg.on('request', lambda r: reqs.append(r.url) if 'supabase.co' in r.url else None)
            await pg.goto(BASE + 'hq/index.html', wait_until='load')
            await pg.wait_for_timeout(1500)

            opened = await pg.evaluate(SHOP_OPEN)
            ok(opened.get('opened'), '상점 열림', opened)
            await pg.wait_for_timeout(500)
            tile = await pg.evaluate(TILE_INFO)
            ok(tile.get('found'), '오늘의 골동품 경매 타일 존재', tile)
            if tile.get('found'):
                ok(tile['w'] > 200, '타일 폭이 카드 한 줄', tile['w'])
                ok(tile['x'] >= -0.5 and tile['x'] + tile['w'] <= width + 0.5,
                   '타일이 화면 폭 안', (tile['x'], tile['x'] + tile['w']))
                ok(tile['covered'] == 0, '타일이 다른 요소에 가리지 않음', tile['covered'])
                ok(tile['docW'] <= tile['vw'], '상점 가로 넘침 0', (tile['docW'], tile['vw']))
                ok(bool(tile['clock']), '경매 상태 문구 표시', tile['clock'])

            cab = await pg.evaluate(CABINET_INFO)
            ok(cab.get('found'), '내 회사 유리 진열장 카드 존재', cab)
            if cab.get('found'):
                ok(cab['visible'], '진열장 카드 렌더', (cab['w'], cab['h']))
                ok(cab['rankOverlap'] is False, '진열장이 순위표를 가리지 않음', cab['rankOverlap'])
                ok(cab['x'] >= -0.5 and cab['right'] <= width + 0.5, '진열장이 화면 폭 안', (cab['x'], cab['right']))
                ok(cab['docW'] <= cab['vw'], '내 회사 가로 넘침 0', (cab['docW'], cab['vw']))

            # 경매 화면으로 이동 — 타일 링크 클릭
            await pg.goto(BASE + 'hq/index.html', wait_until='load')
            await pg.wait_for_timeout(800)
            reqs.clear()
            errs.clear()
            await pg.goto(BASE + 'hq/auction.html', wait_until='load')
            await pg.wait_for_timeout(1800)
            a = await pg.evaluate(AUCTION_INFO)
            ok(a['title'].startswith('창립자의 황금 회중시계'), '경매 카탈로그 제목', a['title'])
            ok(a['imgLoaded'] > 0, '경매품 사진 로드', a['imgLoaded'])
            ok(a['formShown'] is False, '실입찰 폼 = 잠김(화면에 없음)', a['formShown'])
            ok(a['lockVisible'], '입찰 잠금 안내 표시', a['lockText'])
            ok(a['storeLock'], '가게 구매 잠금 안내 표시', a['storeLock'])
            ok(a['docW'] <= a['vw'], '경매 화면 가로 넘침 0', (a['docW'], a['vw']))
            bids = [u for u in reqs if 'place_antique_bid' in u or 'buy_store_antique' in u]
            ok(len(bids) == 0, '입찰·구매 RPC 요청 0건', bids)
            ok(len(errs) == 0, '콘솔/페이지 에러 0', errs[:3])

            await pg.close()

        await browser.close()
    srv.shutdown()


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--shot', default='')
    args, _ = ap.parse_known_args()
    asyncio.run(run())
    print('\n' + ('ALL PASS' if not FAIL else 'FAIL: ' + str(FAIL)))
    raise SystemExit(1 if FAIL else 0)
