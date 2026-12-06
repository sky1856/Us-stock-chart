#!/usr/bin/env python3
"""🏛️ 사무실 3·4단계 통째 교체 — 라이브 검증 (2026-11-30)

    python3 scripts/qa_office_ladder.py [--url URL] [--shot-dir DIR] [--no-shots]

검사
  ① 상점 🏛️ 사무실 탭 카드 순서 = 대회의실 → 단칸방 → **월가 트레이딩 플로어($3,000)** → **오션뷰 스카이 라운지($7,000)** → 사이버 → 살롱
  ② 가격 표기 = 월가 $3,000 · 오션뷰 $7,000 (4단계가 더 비싸다)
  ③ 사진 = 카드 이미지가 이름에 맞는 원본(office-wall ↔ 월가 · office-sky ↔ 오션뷰)과 같은 data URI
  ④ 해금 안내 = 정원 안내에서 월가 15명 → 오션뷰 30명 · 가구 안내에서 황소상/소파 '월가 플로어 이상' · 아쿠아리움/바 '스카이 라운지 이상'
  ⑤ 비서실·전략실 안내 = '🔴 US는 오션뷰 스카이 라운지 이상'
  ⑥ pageerror 0건 · supabase 쓰기(POST/PATCH/DELETE) 0건(라우트 503 차단)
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
PORT = 8197
BASE = 'http://127.0.0.1:%d/' % PORT
WSHOT = '/workspace/downloads'
LIVE = 'https://sky1856.github.io/Us-stock-chart/hq/'
FAIL = []
WROTE = []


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
    """쓰기(POST/PATCH/PUT/DELETE)만 503 — 읽기는 통과시킨다."""
    async def deny(route):
        req = route.request
        if req.method in ('POST', 'PATCH', 'PUT', 'DELETE'):
            WROTE.append(req.method + ' ' + req.url[:90])
            return await route.fulfill(status=503, body='{}', content_type='application/json')
        return await route.continue_()
    await pg.route(re.compile(r'https://[a-z0-9]+\.supabase\.co/.*'), deny)


SEED = """try{
  localStorage.setItem('ckq.my.name', '김테스트');
  localStorage.setItem('ckq.hq.wallet.v1', JSON.stringify({
    granted: true, company: '테스트 퀀트', office: 'default', offices: {}, furn: {},
    spent: 0, bonus: 0, prize: 0, pnlCut: 0, earn: 0, crew: [], crewDay: '',
    owned: {}, accs: {}, name: '김테스트'
  }));
}catch(e){}"""

CARDS = r"""() => {
  var grid = document.querySelector('.office-grid[data-office-grid]');
  if (!grid) return { err: 'no grid' };
  var bank = {};
  document.querySelectorAll('#assetbank img[data-key]').forEach(function (i) { bank[i.getAttribute('data-key')] = i.src; });
  var cards = Array.prototype.map.call(grid.querySelectorAll('.office-c'), function (c) {
    var img = c.querySelector('img'), b = c.querySelector('button.office-b'), nm = c.querySelector('.office-nm');
    var key = b ? b.getAttribute('data-office') : '';
    var want = key === 'default' ? '' : bank['office-' + key];
    return {
      key: key,
      nm: nm ? nm.textContent.trim() : '',
      btn: b ? b.textContent.trim() : '',
      disabled: b ? b.disabled : null,
      imgOk: !!(img && img.src && img.src === want),
      imgLen: img && img.src ? img.src.length : 0,
      bankLen: want ? want.length : 0,
      w: img ? Math.round(img.getBoundingClientRect().width) : 0,
      h: img ? Math.round(img.getBoundingClientRect().height) : 0
    };
  });
  var g = document.querySelector('[data-guide-office]'), f = document.querySelector('[data-guide-furn]');
  var sm = document.getElementById('shopModal');
  return { cards: cards, guideOffice: g ? g.textContent : '', guideFurn: f ? f.textContent : '',
           shopText: sm ? sm.innerText.replace(/\s+/g, ' ') : '' };
}"""

SECNOTE = r"""(sel) => {
  var el = document.querySelector(sel);
  return el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
}"""


async def open_room(pg, key, settle=1200):
    for sel in ['#mrClose', '#nameBannerX']:
        try:
            l = pg.locator(sel)
            if await l.count() and await l.first.is_visible():
                await l.first.click(timeout=1200)
                await pg.wait_for_timeout(250)
        except Exception:
            pass
    await pg.evaluate("(k) => window.__CK4.openRoom(k)", key)
    await pg.wait_for_timeout(settle)


async def case(b, url, w, h, shot):
    mob = w < 600
    ctx = await b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2,
                              is_mobile=mob, has_touch=mob)
    pg = await ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)[:200]))
    pg.on('console', lambda m: errs.append('console: ' + m.text[:160]) if m.type == 'error' else None)
    await block_supabase(pg)
    await ctx.add_init_script(SEED)
    print('\n[%d×%d] %s' % (w, h, url))
    await pg.goto(url, wait_until='load', timeout=240000)
    await pg.wait_for_timeout(4500)

    await open_room(pg, 'shop', 900)
    tab = pg.locator('#shopCat [data-shop-jump="sh-office"]')
    ok(await tab.count() > 0, '%d×%d 🏛️ 사무실 탭 존재' % (w, h))
    await tab.first.click()
    await pg.wait_for_timeout(1300)

    s = await pg.evaluate(CARDS)
    if s.get('err'):
        ok(False, '%d×%d 사무실 카드 그리드' % (w, h), s['err'])
        await ctx.close()
        return
    cards = s['cards']
    names = [c['nm'] for c in cards]
    keys = [c['key'] for c in cards]
    for c in cards:
        print('     %-8s %-22s %-26s img=%s(%d/%d) %dx%d' %
              (c['key'], c['nm'], c['btn'], 'OK' if c['imgOk'] else 'X', c['imgLen'], c['bankLen'], c['w'], c['h']))
    print('     정원 안내: ' + s['guideOffice'])
    print('     가구 안내: ' + s['guideFurn'])

    want_keys = ['default', 'garage', 'wall', 'sky', 'cyber', 'salon']
    ok(keys == want_keys, '%d×%d 카드 순서 = 대회의실 → 단칸방 → 월가 → 오션뷰 → 사이버 → 살롱' % (w, h), keys)
    ok(any('월가 트레이딩 플로어' in n for n in names) and any('오션뷰 스카이 라운지' in n for n in names),
       '%d×%d 두 사무실 이름' % (w, h), names)
    by = {c['key']: c for c in cards}
    ok('3,000 G' in by['wall']['btn'], '%d×%d 3단계 월가 = 3,000 G' % (w, h), by['wall']['btn'])
    ok('7,000 G' in by['sky']['btn'], '%d×%d 4단계 오션뷰 = 7,000 G' % (w, h), by['sky']['btn'])
    ok(by['wall']['imgOk'] and by['sky']['imgOk'], '%d×%d 사진 = 이름에 맞는 원본(월가=BIFC · 오션뷰=스카이)' % (w, h),
       (by['wall']['imgOk'], by['sky']['imgOk']))
    ok(by['cyber']['btn'] == '14,000 G' and by['salon']['btn'] == '28,000 G', '%d×%d 5·6단계 가격 그대로' % (w, h),
       (by['cyber']['btn'], by['salon']['btn']))
    # 정원 안내 — 월가 15명 → 오션뷰 30명 순서
    go = s['guideOffice'].replace(' ', '')
    ok('월가트레이딩플로어15명' in go and '오션뷰스카이라운지30명' in go, '%d×%d 정원 안내 = 월가 15명 · 오션뷰 30명' % (w, h), s['guideOffice'][:160])
    ok(('월가트레이딩플로어' in go and '오션뷰스카이라운지' in go)
       and go.find('월가트레이딩플로어') < go.find('오션뷰스카이라운지'),
       '%d×%d 정원 안내 순서 = 월가 → 오션뷰' % (w, h))
    gf = s['guideFurn']
    ok(('황금 황소 트로피' in gf and 'VIP 가죽 소파' in gf) and gf.count('월가 플로어 이상') == 2,
       '%d×%d 가구 = 황소상·소파 "월가 플로어 이상"' % (w, h), gf[-200:])
    ok(gf.count('스카이 라운지 이상') == 2, '%d×%d 가구 = 아쿠아리움·바 "스카이 라운지 이상"' % (w, h), gf[-160:])

    if shot:
        path = os.path.join(WSHOT, shot)
        el = pg.locator('.office-wrap')
        if await el.count():
            await el.screenshot(path=path)
        else:
            await pg.screenshot(path=path)
        print('     저장 ' + path)
        full = path.replace('.png', '-전체.png')
        await pg.screenshot(path=full)
        print('     저장 ' + full)

    # 🔴 US 해금 안내 — 상점 비서·고문 섹션 두 곳
    st = s['shopText']
    ok(st.count('🔴 US는 오션뷰 스카이 라운지 이상') == 2,
       '%d×%d 상점 = 비서·고문 둘 다 "🔴 US는 오션뷰 스카이 라운지 이상"' % (w, h),
       st.count('🔴 US는 오션뷰 스카이 라운지 이상'))
    ok('US는 월가 플로어 이상' not in st and 'US는 스카이 라운지 이상' not in st,
       '%d×%d 구 표기 없음' % (w, h))

    real = [e for e in errs if 'Failed to load resource' not in e]
    for e in real[:4]:
        print('     ! ' + e)
    ok(not real, '%d×%d pageerror·console error 0건' % (w, h), real[:3])
    await ctx.close()


async def main():
    global WSHOT
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', default=LIVE)
    ap.add_argument('--shot-dir', default=WSHOT)
    ap.add_argument('--no-shots', action='store_true')
    a = ap.parse_args()
    WSHOT = a.shot_dir
    if a.url.startswith(BASE):
        serve()
    shots = not a.no_shots
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        await case(b, a.url, 390, 844, '초코퀀트-월가오션뷰-교체-390.png' if shots else None)
        await case(b, a.url, 1440, 900, '초코퀀트-월가오션뷰-교체-1440.png' if shots else None)
        await b.close()
    print('\nsupabase 쓰기 요청 %d건 — 전부 라우트 503 차단(DB 반영 0)' % len(WROTE))
    for w in WROTE[:3]:
        print('     ' + w)
    print('\nqa_office_ladder: %s' % ('ALL PASS' if not FAIL else '%d FAIL — %s' % (len(FAIL), FAIL)))
    return 1 if FAIL else 0


if __name__ == '__main__':
    raise SystemExit(asyncio.run(main()))
