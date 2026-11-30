#!/usr/bin/env python3
"""🛍️ 상점 HOLO FIT-ON 스크롤 고정(sticky) + 창업 버튼 잘림 — QA (2026-11-30 회장님 지시)

    python3 scripts/qa_shop_holo_sticky.py [--url URL] [--shot-dir DIR] [--no-shots]

검사 항목
  ① 390×844 상점 상단 — `내 회사 설립` 카드 가로 넘침 0 · `창업 $3,000` 버튼이 카드 안에 완전히 노출
  ② 의상 구역으로 스크롤 — HOLO FIT-ON 컴팩트 바가 top:0 에 붙어 따라 내려온다(높이 110~135px ·
     두 지점에서 같은 top 유지 · sticky top:0 · z-index 8)
  ③ `✨ 착용해보기` 클릭 즉시 바 프리뷰가 바뀐다(라벨 '미리 착용 중' · ↩️ 원래대로 표시)
  ④ 세트 구역 끝을 지나면 바가 자연히 위로 풀린다
  ⑤ 1440×900 에서도 같은 동작 + 창업 카드 한 줄 유지
  ⑥ pageerror 0건

대상은 로컬 `hq/index.html`(기본) 또는 `--url` 로 라이브.
Supabase 는 503 으로 막아 서버 쓰기가 없게 한다.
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
PORT = 8183
BASE = 'http://127.0.0.1:%d/' % PORT
WSHOT = '/workspace/downloads'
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


TOP = r"""() => {
  var m = document.getElementById('shopModal');
  var body = m.querySelector('.hq-body');
  var co = m.querySelector('.shop-co');
  var btn = co.querySelector('.co-b'), inp = co.querySelector('.co-i');
  var sh = m.querySelector('.hqsheet').getBoundingClientRect();
  var cr = co.getBoundingClientRect();
  var br = btn ? btn.getBoundingClientRect() : null;
  var me = document.getElementById('shopMe');
  var prev = document.getElementById('shopPrev').getBoundingClientRect();
  var pin = document.getElementById('shopPin');
  var cs = getComputedStyle(pin);
  return {
    sheet: {l: sh.left, r: sh.right},
    bodyOverflowX: body.scrollWidth - body.clientWidth,
    coOverflowX: co.scrollWidth - co.clientWidth,
    card: {l: cr.left, r: cr.right},
    btn: br ? {l: br.left, r: br.right, sw: btn.scrollWidth, cw: btn.clientWidth,
               txt: btn.textContent.trim()} : null,
    inpW: inp ? inp.getBoundingClientRect().width : null,
    bigPrev: {w: prev.width, h: prev.height, figureH: (function () {
      var f = document.querySelector('#shopPrev .hs-figure'); return f ? f.getBoundingClientRect().height : 0; })()},
    pin: {pos: cs.position, top: cs.top, z: cs.zIndex, h: pin.getBoundingClientRect().height,
          on: pin.classList.contains('on')}
  };
}"""

STUCK = r"""() => {
  var m = document.getElementById('shopModal');
  var body = m.querySelector('.hq-body').getBoundingClientRect();
  var pin = document.getElementById('shopPin');
  var bar = document.querySelector('.shop-pin-bar').getBoundingClientRect();
  var me = document.getElementById('shopMe').getBoundingClientRect();
  var cards = m.querySelectorAll('[data-shop-sec="fit"] .shop-c');
  var c0 = cards[0] ? cards[0].getBoundingClientRect() : null;
  var c1 = cards[1] ? cards[1].getBoundingClientRect() : null;
  var pv = document.getElementById('shopPrevMini');
  var fig = pv ? pv.querySelector('.hs-figure') : null;
  return {
    st: m.querySelector('.hq-body').scrollTop,
    bodyTop: body.top, bodyBottom: body.bottom,
    on: pin.classList.contains('on'), aria: pin.getAttribute('aria-hidden'),
    barTop: bar.top, barH: bar.height, barOp: getComputedStyle(document.querySelector('.shop-pin-bar')).opacity,
    meBottom: me.bottom,
    twoCols: !!(c0 && c1) && Math.abs(c1.top - c0.top) < 6,
    miniFigH: fig ? Math.round(fig.getBoundingClientRect().height) : 0,
    label: (m.querySelector('#shopPin [data-shop-me="look"]') || {}).textContent || '',
    resetHidden: (m.querySelector('#shopPin [data-try-reset]') || {}).hidden
  };
}"""


async def open_shop(pg):
    for sel in ['#mrClose', '#nameBannerX']:
        try:
            l = pg.locator(sel)
            if await l.count() and await l.first.is_visible():
                await l.first.click(timeout=1200)
                await pg.wait_for_timeout(300)
        except Exception:
            pass
    await pg.evaluate("() => window.__CK4.openRoom('shop')")
    await pg.wait_for_timeout(900)


async def new_page(b, url, w, h):
    mob = w < 600
    ctx = await b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2,
                              is_mobile=mob, has_touch=mob)
    pg = await ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)[:200]))
    await block_supabase(pg)
    await ctx.add_init_script("try{localStorage.setItem('ckq.my.name','김테스트');}catch(e){}")
    await pg.goto(url, wait_until='load', timeout=240000)
    await pg.wait_for_timeout(4200)
    return ctx, pg, errs


async def run_mobile(b, url, shots):
    ctx, pg, errs = await new_page(b, url, 390, 844)
    print('\n[1] 390×844 — 상점 맨 위 `내 회사 설립` 카드')
    await open_shop(pg)
    t = await pg.evaluate(TOP)
    print('     카드 %.0f~%.0f · 버튼 %s' % (t['card']['l'], t['card']['r'],
          ('%.0f~%.0f "%s"' % (t['btn']['l'], t['btn']['r'], t['btn']['txt'])) if t['btn'] else '없음'))
    ok(t['coOverflowX'] <= 0, '창업 카드 가로 넘침 0px', t['coOverflowX'])
    ok(t['bodyOverflowX'] <= 0, '상점 본문 가로 넘침 0px', t['bodyOverflowX'])
    ok(bool(t['btn']) and t['btn']['r'] <= t['card']['r'] - 1,
       '`창업` 버튼이 카드 안에 완전히 노출', (t['btn'] or {}).get('r'))
    ok(bool(t['btn']) and t['btn']['sw'] <= t['btn']['cw'] + 1,
       '버튼 글자 잘림 없음', (t['btn'] or {}).get('sw'))
    ok(t['bigPrev']['figureH'] >= 200, '맨 위 큰 쇼케이스 인물 200px 이상', round(t['bigPrev']['figureH']))
    ok(t['pin']['pos'] == 'sticky' and t['pin']['top'] in ('0px', '-13px') and t['pin']['z'] == '8',
       'sticky 띠 = position:sticky · top:0 · z-index:8', t['pin'])
    ok(not t['pin']['on'], '맨 위에서는 컴팩트 바 숨김', t['pin']['on'])
    if shots:
        await pg.screenshot(path=os.path.join(WSHOT, '초코퀀트-상점-창업버튼-390.png'))

    print('\n[2] 390×844 — 의상 구역 스크롤 시 HOLO FIT-ON 따라 내려오기')
    body_sel = '#shopModal .hq-body'
    grid_top = await pg.evaluate("() => document.querySelector('#shopModal [data-shop-sec=\"fit\"]').offsetTop")
    seen = []
    for d in (140, 340):
        await pg.evaluate("(v) => { document.querySelector('#shopModal .hq-body').scrollTop = v; }", grid_top + d)
        await pg.wait_for_timeout(450)
        seen.append(await pg.evaluate(STUCK))
    for i, s in enumerate(seen):
        print('     +%d: top=%.1f (본문 %.1f) · 높이 %.1f · opacity %s · 카드2열 %s' %
              (i, s['barTop'], s['bodyTop'], s['barH'], s['barOp'], s['twoCols']))
    for s in seen:
        ok(s['on'] and s['aria'] == 'false', '스크롤하면 컴팩트 바 표시', (s['on'], s['aria']))
        ok(abs(s['barTop'] - s['bodyTop']) <= 2, '바가 화면 맨 위에 붙어 있음', (round(s['barTop'], 1), round(s['bodyTop'], 1)))
        ok(110 <= s['barH'] <= 135, '컴팩트 바 높이 110~135px', round(s['barH'], 1))
        ok(s['twoCols'], '아래 의상 카드 2열 유지', s['twoCols'])
        ok(s['miniFigH'] >= 90, '왼쪽 전신 캐릭터 보임', s['miniFigH'])
    ok(abs(seen[0]['barTop'] - seen[1]['barTop']) <= 1, '두 스크롤 지점에서 같은 높이로 따라옴',
       (round(seen[0]['barTop'], 1), round(seen[1]['barTop'], 1)))
    if shots:
        await pg.screenshot(path=os.path.join(WSHOT, '초코퀀트-상점-홀로고정-390.png'))

    print('\n[3] 390×844 — 착용해보기 → 바에 즉시 반영')
    tb = pg.locator('#shopModal [data-shop-sec="fit"] [data-try]')
    n = await tb.count()
    ok(n > 0, '의상 카드에 착용해보기 버튼 존재', n)
    if n:
        before = await pg.evaluate("() => document.getElementById('shopPrevMini').getAttribute('data-sig')")
        await tb.nth(min(1, n - 1)).click(timeout=3000)
        await pg.wait_for_timeout(800)
        s = await pg.evaluate(STUCK)
        after = await pg.evaluate("() => document.getElementById('shopPrevMini').getAttribute('data-sig')")
        print('     sig %s → %s · 라벨 "%s"' % (before, after, s['label']))
        ok(before != after, '바 프리뷰 전신 컷이 즉시 교체', (before, after))
        ok('미리 착용 중' in s['label'], '바 라벨에 미리 착용 중 표시', s['label'])
        ok(s['resetHidden'] is False, '바에 ↩️ 원래대로 버튼 노출', s['resetHidden'])
        if shots:
            await pg.screenshot(path=os.path.join(WSHOT, '초코퀀트-상점-홀로고정-착용해보기-390.png'))
        await pg.evaluate("() => { var b = document.querySelector('#shopPin [data-try-reset]'); if (b && !b.hidden) b.click(); }")
        await pg.wait_for_timeout(700)
        back = await pg.evaluate("() => document.getElementById('shopPrevMini').getAttribute('data-sig')")
        ok(back == before, '원래대로 → 원래 착장으로 복귀', (back, before))

    print('\n[4] 390×844 — 세트 구역을 지나면 바가 풀린다')
    w = await pg.evaluate("""() => { var m = document.getElementById('shopModal');
      var f = m.querySelector('.shop-fitwrap');
      return {top: f.offsetTop, h: f.offsetHeight}; }""")
    await pg.evaluate("(v) => { document.querySelector('#shopModal .hq-body').scrollTop = v; }", w['top'] + w['h'] + 260)
    await pg.wait_for_timeout(500)
    s = await pg.evaluate(STUCK)
    print('     구역 끝 +260px 스크롤 · top=%.1f 본문=%.1f on=%s' % (s['barTop'], s['bodyTop'], s['on']))
    ok(s['barTop'] < s['bodyTop'] - 20, '세트 구역을 벗어나면 바가 위로 사라짐', round(s['barTop'], 1))

    real = [e for e in errs if 'Failed to load resource' not in e]
    for e in real:
        print('     ! ' + e)
    ok(not real, '390 pageerror 0건', real[:3])
    await ctx.close()


async def run_desktop(b, url, shots):
    ctx, pg, errs = await new_page(b, url, 1440, 900)
    print('\n[5] 1440×900 — 같은 동작 + 창업 카드 한 줄')
    await open_shop(pg)
    t = await pg.evaluate(TOP)
    ok(t['coOverflowX'] <= 0, 'PC 창업 카드 가로 넘침 0px', t['coOverflowX'])
    ok(bool(t['btn']) and t['btn']['r'] <= t['card']['r'] - 1, 'PC 창업 버튼 완전 노출', (t['btn'] or {}).get('r'))
    onerow = await pg.evaluate("""() => { var co = document.querySelector('#shopModal .shop-co');
      var i = co.querySelector('.co-i').getBoundingClientRect(), b = co.querySelector('.co-b').getBoundingClientRect();
      return Math.abs(i.top - b.top) < 12; }""")
    ok(onerow, 'PC 에서 회사명 입력 + 창업 버튼 한 줄', onerow)
    grid_top = await pg.evaluate("() => document.querySelector('#shopModal [data-shop-sec=\"fit\"]').offsetTop")
    await pg.evaluate("(v) => { document.querySelector('#shopModal .hq-body').scrollTop = v; }", grid_top + 160)
    await pg.wait_for_timeout(500)
    s = await pg.evaluate(STUCK)
    ok(s['on'] and abs(s['barTop'] - s['bodyTop']) <= 2, 'PC 에서도 바가 맨 위에 붙음',
       (s['on'], round(s['barTop'], 1), round(s['bodyTop'], 1)))
    ok(110 <= s['barH'] <= 135, 'PC 컴팩트 바 높이 110~135px', round(s['barH'], 1))
    if shots:
        await pg.screenshot(path=os.path.join(WSHOT, '초코퀀트-상점-홀로고정-1440.png'))
    real = [e for e in errs if 'Failed to load resource' not in e]
    for e in real:
        print('     ! ' + e)
    ok(not real, '1440 pageerror 0건', real[:3])
    await ctx.close()


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', default=None)
    ap.add_argument('--no-shots', action='store_true')
    a = ap.parse_args()
    url = a.url or (BASE + 'hq/index.html')
    if not a.url:
        serve()
    shots = not a.no_shots
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        await run_mobile(b, url, shots)
        await run_desktop(b, url, shots)
        await b.close()
    print('\nqa_shop_holo_sticky: %s' % ('ALL PASS' if not FAIL else '%d FAIL — %s' % (len(FAIL), FAIL)))
    return 1 if FAIL else 0


if __name__ == '__main__':
    raise SystemExit(asyncio.run(main()))
