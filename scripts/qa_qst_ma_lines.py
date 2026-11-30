#!/usr/bin/env python3
"""📈 데일리 차트 퀴즈 — 5·20·60·120·240일선 + 모바일 상점 🏛️ 사무실 HOLO 바 겹침 QA

    python3 scripts/qa_qst_ma_lines.py [--url URL] [--no-shots]

검사
 ① QST_CHARTS[i].ma 가 data.js 실제 종가 재계산과 같다(10문제 · 5·20·60·120·240 전 구간)
 ② 퀘스트 → 데일리 차트 퀴즈 차트에 이평선 5개(검색기 색·굵기) + 범례, 240일선이 가장 굵다
 ③ 캔들 45개 · 클립 · 차트 높이/폭 적정
 ④ 정답 확인 후에도 5선 + 저항/지지선이 함께 그려진다
 ⑤ 390×844 상점 🏛️ 사무실 탭 점프 → HOLO FIT-ON 바가 사무실 첫 카드 첫 줄을 덮지 않는다
 ⑥ pageerror 0건 · supabase 쓰기(POST/PATCH/DELETE) 0건
"""
import argparse
import asyncio
import json
import os
import re
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8191
BASE = 'http://127.0.0.1:%d/' % PORT
WSHOT = '/workspace/downloads'
FAIL = []
WROTE = []
SEEN = []
MA_WANT = ['#38BDF8', '#FBBF24', '#34D399', '#A78BFA', '#F97316']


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
    def watch(req):
        if 'supabase.co' in req.url and req.method in ('POST', 'PATCH', 'PUT', 'DELETE'):
            SEEN.append(req.method + ' ' + req.url[:90])

    async def deny(route):
        req = route.request
        if req.method in ('POST', 'PATCH', 'PUT', 'DELETE'):
            WROTE.append(req.method + ' ' + req.url[:90])
        return await route.fulfill(status=503, body='{}', content_type='application/json')
    pg.on('request', watch)
    await pg.route(re.compile(r'https://[a-z0-9]+\.supabase\.co/.*'), deny)


def check_ma_data():
    """서버가 내려주는 hq/index.html 의 QST_CHARTS[i].ma = data.js 실제 종가 재계산."""
    src = open(os.path.join(ROOT, 'hq', 'index.html'), encoding='utf-8').read()
    charts = json.loads(re.search(r'var QST_CHARTS = (\[.*?\]);\n', src, re.S).group(1))
    ds = open(os.path.join(ROOT, 'scripts', 'data.js'), encoding='utf-8').read()
    market = json.loads(ds[ds.index('{'):ds.rindex('}') + 1])
    series, dates = market['series'], market['dates']
    worst, rows = 0.0, []
    for c in charts:
        arr = series[c['t']]['c']
        off = series[c['t']].get('off', 0)
        n = len(c['c'])
        end = None
        for i in range(len(arr) - 1, n - 2, -1):
            if abs(arr[i] - c['c'][-1]) < 1e-9 and all(abs(arr[i - n + 1 + j] - c['c'][j]) < 1e-9 for j in range(n)):
                end = i
                break
        ok(end is not None and dates[off + end] == c['d'],
           '%s 창 = data.js 실제 일봉(%s)' % (c['t'], c['d']), c['d'])
        ma = c.get('ma') or {}
        for k in (5, 20, 60, 120, 240):
            vals = ma.get(str(k)) or []
            ok(len(vals) == n, '%s MA%d 45봉 전 구간 값' % (c['t'], k), len(vals))
            if len(vals) != n:
                continue
            for i in range(n):
                g = end - n + 1 + i
                want = sum(arr[g - k + 1:g + 1]) / k
                worst = max(worst, abs(want - vals[i]))
        rows.append((c['t'], c['d']) + tuple((ma.get(str(k)) or [0])[-1] for k in (5, 20, 60, 120, 240)))
    ok(worst < 0.011, 'QST_CHARTS.ma = 실제 종가 재계산(소수 2자리 일치)', round(worst, 5))
    print('     %-6s %-11s %8s %8s %8s %8s %8s' % ('종목', '기준일', 'MA5', 'MA20', 'MA60', 'MA120', 'MA240'))
    for r in rows:
        print('     %-6s %-11s %8.2f %8.2f %8.2f %8.2f %8.2f' % r)


CHART = r"""() => {
  var card = document.querySelector('#questModal .qst-qcard');
  if (!card) return { err: '퀴즈 카드 없음' };
  var svg = card.querySelector('svg.qst-svg');
  if (!svg) return { err: '차트 svg 없음' };
  var polys = Array.prototype.map.call(svg.querySelectorAll('polyline'), function (p) {
    var pts = p.getAttribute('points').trim().split(/\s+/);
    var ys = pts.map(function (q) { return parseFloat(q.split(',')[1]); });
    return {
      color: p.getAttribute('stroke').toUpperCase(), w: parseFloat(p.getAttribute('stroke-width')),
      n: pts.length, y0: Math.min.apply(null, ys), y1: Math.max.apply(null, ys)
    };
  });
  var texts = Array.prototype.map.call(svg.querySelectorAll('text'), function (t) { return t.textContent; });
  return {
    vb: svg.getAttribute('viewBox'), polys: polys,
    candles: svg.querySelectorAll('g[clip-path] rect').length,
    gclip: !!svg.querySelector('g[clip-path]'),
    dashes: svg.querySelectorAll('line[stroke-dasharray]').length,
    legend: texts,
    cardW: Math.round(card.getBoundingClientRect().width),
    svgH: Math.round(svg.getBoundingClientRect().height),
    blind: (function () { var b = card.querySelector('.qst-blind'); return b ? b.textContent.trim().replace(/\s+/g, ' ') : ''; })()
  };
}"""

SHOP = r"""() => {
  var m = document.getElementById('shopModal');
  var body = m.querySelector('.hq-body').getBoundingClientRect();
  var pin = document.getElementById('shopPin');
  var bar = m.querySelector('.shop-pin-bar').getBoundingClientRect();
  var barOp = parseFloat(getComputedStyle(m.querySelector('.shop-pin-bar')).opacity);
  var sec = document.getElementById('sh-office').getBoundingClientRect();
  var card = document.querySelector('#shopModal .office-grid > *');
  var cr = card ? card.getBoundingClientRect() : null;
  var cat = document.querySelector('#shopCat [data-shop-jump="sh-office"]');
  return {
    on: pin.classList.contains('on'), aria: pin.getAttribute('aria-hidden'), op: barOp,
    barTop: Math.round(bar.top), barBottom: Math.round(bar.bottom), barH: Math.round(bar.height),
    bodyTop: Math.round(body.top), secTop: Math.round(sec.top),
    cardTop: cr ? Math.round(cr.top) : null,
    catOn: cat ? cat.classList.contains('on') : null,
    overlap: cr ? Math.max(0, Math.min(bar.bottom, cr.bottom) - Math.max(bar.top, cr.top)) : null,
    visibleBar: pin.classList.contains('on') && barOp > 0.05
  };
}"""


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


async def open_room(pg, key, settle=1100):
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


def judge_chart(ch, tag):
    if ch.get('err'):
        ok(False, '%s 퀴즈 차트 렌더' % tag, ch['err'])
        return
    cols = [p['color'] for p in ch['polys']]
    ok(len(ch['polys']) == 5, '%s 이평선 5개' % tag, len(ch['polys']))
    ok(sorted(cols) == sorted(MA_WANT), '%s 색 = 검색기(#38BDF8·#FBBF24·#34D399·#A78BFA·#F97316)' % tag, cols)
    t240 = [p for p in ch['polys'] if p['color'] == '#F97316']
    thick = max(ch['polys'], key=lambda p: p['w'])
    ok(bool(t240) and thick['color'] == '#F97316' and thick['w'] >= 2.4,
       '%s 240일선이 가장 굵다(≥2.4px)' % tag, (thick['color'], thick['w']))
    ok(all(p['w'] <= 2.4 for p in ch['polys'] if p['color'] != '#F97316'),
       '%s 나머지 이평선은 240일선보다 가늘다' % tag, [(p['color'], p['w']) for p in ch['polys']])
    ok(all(p['n'] >= 40 for p in ch['polys']), '%s 모든 이평선이 45봉 폭 전체' % tag,
       [(p['color'], p['n']) for p in ch['polys']])
    ys = set((round(p['y0']), round(p['y1'])) for p in ch['polys'])
    ok(len(ys) == 5, '%s 다섯 선이 서로 다른 높이에 그려짐' % tag, ys)
    lg = ch['legend']
    ok(all(x in lg for x in ('5', '20', '60', '120', '240', '240')) and any('이동평균' in x for x in lg),
       '%s 범례 = 이동평균 5·20·60·120·240' % tag, lg)
    ok(ch['gclip'] and ch['candles'] >= 45, '%s 캔들 45개(클립)' % tag, (ch['gclip'], ch['candles']))
    ok(any('45봉' in x for x in lg), '%s 하단 "실제 일봉 45봉"' % tag, [x for x in lg if '봉' in x])
    print('     카드 %dpx · 차트 %dpx · 캔들 %d개 · viewBox %s' % (ch['cardW'], ch['svgH'], ch['candles'], ch['vb']))
    ok(60 <= ch['svgH'] <= 240, '%s 차트 높이 적정' % tag, ch['svgH'])


async def quest_case(b, url, w, h, shot):
    ctx, pg, errs = await new_page(b, url, w, h)
    print('\n[%d×%d] 퀘스트 → 🧩 차트 퀴즈' % (w, h))
    await open_room(pg, 'quest')
    tab = pg.locator('#questModal [data-qst-tab="quiz"]')
    if await tab.count():
        await tab.first.click()
        await pg.wait_for_timeout(600)
    ch = await pg.evaluate(CHART)
    judge_chart(ch, '블라인드')
    ok('5·20·60·120·240' in ch.get('blind', ''), '블라인드 안내에 이평선 주기 표기', ch.get('blind'))
    if shot:
        await pg.locator('#questModal .qst-qcard').first.screenshot(path=os.path.join(WSHOT, shot))
        print('     저장 ' + os.path.join(WSHOT, shot))
    # 정답 확인 상태도 같은 5선 + 저항/지지
    btn = pg.locator('#questModal [data-qst-quiz="0"]')
    if await btn.count():
        await btn.first.click()
        await pg.wait_for_timeout(900)
        ch2 = await pg.evaluate(CHART)
        judge_chart(ch2, '정답후')
        ok(ch2.get('dashes', 0) >= 2, '정답후 저항·지지 점선 유지', ch2.get('dashes'))
        lbl = ch2.get('blind', '')
        ok(re.search(r'\d{4}-\d{2}-\d{2}', lbl) is not None, '정답후 기준일 공개', lbl)
        print('     ' + lbl)
        if shot:
            p = os.path.join(WSHOT, shot.replace('.png', '-정답후.png'))
            await pg.locator('#questModal .qst-qcard').first.screenshot(path=p)
            print('     저장 ' + p)
    if w == 390:
        await pg.screenshot(path=os.path.join(WSHOT, '초코퀀트-차트퀴즈-퀘스트창-390.png'))
    real = [e for e in errs if 'Failed to load resource' not in e]
    for e in real:
        print('     ! ' + e)
    ok(not real, '%d×%d pageerror 0건' % (w, h), real[:3])
    await ctx.close()


async def shop_case(b, url, w, h, shot):
    ctx, pg, errs = await new_page(b, url, w, h)
    print('\n[%d×%d] 상점 → 🏛️ 사무실 탭' % (w, h))
    await open_room(pg, 'shop', 900)
    tab = pg.locator('#shopCat [data-shop-jump="sh-office"]')
    ok(await tab.count() > 0, '🏛️ 사무실 바로가기 탭 존재')
    await tab.first.click()
    await pg.wait_for_timeout(1200)
    s = await pg.evaluate(SHOP)
    print('     본문 top %s · 사무실 섹션 %s · 첫 카드 %s · 바 %s~%s (h %s · on %s · op %s)' %
          (s['bodyTop'], s['secTop'], s['cardTop'], s['barTop'], s['barBottom'], s['barH'], s['on'], s['op']))
    ok(s['catOn'] is True, '탭이 🏛️ 사무실로 켜짐', s['catOn'])
    ok(s['secTop'] <= s['bodyTop'] + 80, '사무실 섹션이 화면 맨 위로 점프', (s['secTop'], s['bodyTop']))
    ok(not s['visibleBar'], '사무실 탭에서는 HOLO FIT-ON 바가 보이지 않는다', (s['on'], s['op']))
    ok((not s['visibleBar']) or (s['cardTop'] is not None and s['cardTop'] >= s['barBottom'] - 1),
       '사무실 첫 카드가 바에 가리지 않는다',
       ('바 보임 %s' % s['visibleBar'], '카드 top %s vs 바 아래 %s' % (s['cardTop'], s['barBottom'])))
    if shot:
        await pg.screenshot(path=os.path.join(WSHOT, shot))
        print('     저장 ' + os.path.join(WSHOT, shot))
    real = [e for e in errs if 'Failed to load resource' not in e]
    ok(not real, '%d×%d 사무실 pageerror 0건' % (w, h), real[:3])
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
    print('[1] QST_CHARTS 이평선 값 — 실제 일봉 재계산 대조')
    check_ma_data()
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        await quest_case(b, url, 390, 844, '초코퀀트-차트퀴즈-이평선-390.png' if shots else None)
        await quest_case(b, url, 1440, 900, '초코퀀트-차트퀴즈-이평선-1440.png' if shots else None)
        await shop_case(b, url, 390, 844, '초코퀀트-상점-사무실-홀로바-390.png' if shots else None)
        await b.close()
    print('\nsupabase 쓰기 요청 %d건 — 라우트에서 %d건 503 차단(DB 반영 0)' % (len(SEEN), len(WROTE)))
    ok(len(SEEN) == len(WROTE), 'supabase 쓰기 요청 전부 라우트 차단', (len(SEEN), len(WROTE), SEEN[:3]))
    print('\nqa_qst_ma_lines: %s' % ('ALL PASS' if not FAIL else '%d FAIL — %s' % (len(FAIL), FAIL)))
    return 1 if FAIL else 0


if __name__ == '__main__':
    raise SystemExit(asyncio.run(main()))
