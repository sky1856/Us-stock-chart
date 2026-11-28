#!/usr/bin/env python3
"""🏢 회의실 가상투자 — P0-1 · P0-2 · P1-7 QA (Supabase 모킹 · 쓰기 없음)

  python3 scripts/qa_hq_money.py

· P0-1  현금식에 earn(일급·퀴즈·예금이자) 포함 → 회의실 shopCashRaw 와 같은 잔액
· P0-2  초기화(spent=0)·파산(bankrupts↑) 뒤 보유 포지션 정산 → 매도로 원금 복제 불가
        + 매도 원금 하한(Math.max(0, spent−basis)) 실측
· P1-7  보유 평가액 invest_val → ckq.hq.wallet.v1 · hq_wallets(컬럼 있을 때만 전송)
· 1440×900 · 390×844 콘솔 에러 0 · 가로 넘침 0
"""
import asyncio
import json
import os
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8131
BASE = 'http://127.0.0.1:%d/index.html' % PORT

NAME = '박지훈 회장'


def wallet(**kw):
    w = {'v': 1, 'name': NAME, 'granted': True, 'spent': 0, 'bonus': 0, 'prize': 0, 'pnlCut': 0,
         'earn': 0, 'cashAdj': 0, 'bank': {'dep': 0, 'loan': 0, 'cash': 0},
         'owned': {'gm-black': 1, 'gm-navy': 1, 'ac-glasses': 1}, 'crew': []}
    w.update(kw)
    return json.dumps(w, ensure_ascii=False)


def serve():
    h = partial(SimpleHTTPRequestHandler, directory=ROOT)
    srv = ThreadingHTTPServer(('127.0.0.1', PORT), h)
    srv.log_message = lambda *a, **k: None
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


class Sb:
    """hq_wallets 모킹 — GET 은 한 행, POST/PATCH 본문은 전부 기록.

    col      : GET 행에 invest_val 컬럼이 있는지(회의실 팀이 컬럼을 추가한 상태)
    col_post : POST 가 invest_val 을 받는지 — col 과 다르면 '컬럼이 막 사라진 경합'을 흔내 본다
    """

    def __init__(self, row, col=True, col_post=None):
        self.row = dict(row)
        if col:
            self.row.setdefault('invest_val', 0)
        self.col = col
        self.col_post = col if col_post is None else col_post
        self.posts = []
        self.rejected = 0

    async def handle(self, route):
        req = route.request
        if req.method in ('POST', 'PATCH'):
            try:
                body = json.loads(req.post_data or '{}')
            except Exception:
                body = {}
            self.posts.append(body)
            if 'invest_val' in body and not self.col_post:
                self.rejected += 1
                return await route.fulfill(
                    status=400, content_type='application/json',
                    body=json.dumps({'code': '42703', 'message': 'column hq_wallets.invest_val does not exist'}))
            return await route.fulfill(status=201, body='', content_type='application/json',
                                       headers={'Content-Range': '*/0'})
        return await route.fulfill(status=200, content_type='application/json',
                                   body=json.dumps([self.row], ensure_ascii=False))


async def boot(b, w, h, wlt, sb):
    ctx = await b.new_context(viewport={'width': w, 'height': h},
                              is_mobile=(w < 500), has_touch=(w < 500))
    pg = await ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
    pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
    await pg.route('**/rest/v1/hq_wallets*', sb.handle)
    await pg.goto(BASE, wait_until='load')
    await pg.wait_for_function("() => !document.getElementById('bootLoad')", timeout=180000)
    await pg.evaluate("""(a) => {
        localStorage.removeItem('ckq.hq.invest.v1');
        localStorage.setItem('ckq.hq.wallet.v1', a.w);
        if (a.inv) localStorage.setItem('ckq.hq.invest.v1', a.inv);
        else localStorage.removeItem('ckq.hq.invest.v1');
    }""", {'w': wlt, 'inv': getattr(sb, 'inv', None)})
    await pg.reload(wait_until='load')
    await pg.wait_for_function("() => !document.getElementById('bootLoad')", timeout=180000)
    await pg.click('#mhTabs button[data-mtab="room"]')
    await pg.wait_for_timeout(2600)
    return ctx, pg, errs


def snap():
    return """() => {
      const q = (s) => document.querySelector(s);
      const num = (s) => Number(String((q(s) || {}).textContent || '').replace(/[^0-9.\\-]/g, '')) || 0;
      const w = JSON.parse(localStorage.getItem('ckq.hq.wallet.v1') || '{}');
      const inv = JSON.parse(localStorage.getItem('ckq.hq.invest.v1') || '{}');
      return {
        cash: num('#hqSum .c:nth-child(2) .v'), total: num('#hqSum .c:nth-child(1) .v'),
        holds: (q('#hqHoldN') || {}).textContent,
        msg: ((q('#hqMsg') || {}).textContent || '').slice(0, 170),
        state: ((q('#hqNameState') || {}).innerText || '').replace(/\\s+/g, ' ').slice(0, 260),
        px: ((q('#hqPx') || {}).textContent || ''),
        spent: w.spent, prize: w.prize, earn: w.earn, invest_val: w.invest_val,
        positions: Object.keys(inv.positions || {}), pos: inv.positions || {},
        realized: inv.realized, wiped: inv.wiped, resets: (inv.resets || []).length,
        fill: (inv.fills || []).slice(-1)[0] || null,
        sw: document.documentElement.scrollWidth, iw: innerWidth
      };
    }"""


async def order(pg, sym, qty, side):
    await pg.evaluate("""(a) => {
      const os = document.querySelector('#hqOrderSym'); os.value = a.sym;
      if (os.oninput) os.oninput();
      const q = document.querySelector('#hqQty'); q.value = String(a.qty);
      if (q.oninput) q.oninput();
      document.querySelectorAll('#hqSide button').forEach(b => {
        if (b.getAttribute('data-side') === a.side) b.click();
      });
    }""", {'sym': sym, 'qty': qty, 'side': side})
    await pg.wait_for_timeout(150)
    await pg.evaluate("() => document.querySelector('#hqSubmit').click()")
    await pg.wait_for_timeout(600)


async def main():
    srv = serve()
    out = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])

        # ── A. P0-1 — earn 포함 현금식 (회의실 shopCashRaw 와 동일) ──────────────
        #  컬럼 없는 현재 운영 DB 그대로(col=False) — 400 요청 자체가 나오면 안 된다
        sb = Sb({'name': NAME, 'balance': 10300, 'pnl': 0, 'outfits_count': 3,
                 'company': '', 'staff_count': 0, 'office': 'default', 'look': 'm-black'}, col=False)
        ctx, pg, errs = await boot(b, 1440, 900, wallet(earn=300, prize=200, pnlCut=50, spent=150,
                                                       bonus=100, cashAdj=0, bank={'cash': 500}), sb)
        a0 = await pg.evaluate(snap())
        a0['expect_cash'] = round(10000 + 200 - 50 + 300 - 150 + 100 + 0 + 500, 2)
        a0['errs'] = errs[:3]
        out['A_earn'] = a0
        # 매수 → spent 증가·현금 감소가 원금만큼인지
        await order(pg, 'NVDA', 1, 'buy')
        a1 = await pg.evaluate(snap())
        a1['post_has_invest_val'] = any('invest_val' in x for x in sb.posts)
        a1['rejected400'] = sb.rejected
        a1['errs'] = errs[:4]
        out['A_매수'] = a1
        await ctx.close()

        # ── B. P1-7 — 컬럼이 있을 때 invest_val 전송 ────────────────────────────
        sb = Sb({'name': NAME, 'balance': 10000, 'pnl': 0, 'outfits_count': 3,
                 'company': '', 'staff_count': 0, 'office': 'default', 'look': 'm-black'}, col=True)
        ctx, pg, errs = await boot(b, 1440, 900, wallet(), sb)
        await order(pg, 'NVDA', 2, 'buy')
        b1 = await pg.evaluate(snap())
        b1['posts'] = sb.posts[-2:]
        b1['rejected400'] = sb.rejected
        b1['errs'] = errs[:3]
        out['B_invest_val_전송'] = b1
        await ctx.close()

        # ── C. P0-2 — 초기화(spent=0) 뒤 보유 포지션 정산 · 매도 차단 ───────────
        inv = json.dumps({'v': 1, 'name': NAME, 'realized': 0,
                          'positions': {'NVDA': {'q': 3, 'avg': 40}}, 'fills': []})
        sb = Sb({'name': NAME, 'balance': 10000, 'pnl': 0, 'outfits_count': 3,
                 'company': '', 'staff_count': 0, 'office': 'default', 'look': 'm-black'})
        sb.inv = inv
        ctx, pg, errs = await boot(b, 1440, 900, wallet(spent=0), sb)
        c0 = await pg.evaluate(snap())
        c0['expect_cleared'] = True
        c0['errs'] = errs[:3]
        out['C_초기화_정산'] = c0
        # 정산된 포지션을 매도하려 하면? — 보유 0 → 매도 거부, 현금 불변
        await order(pg, 'NVDA', 3, 'sell')
        c1 = await pg.evaluate(snap())
        c1['errs'] = errs[:4]
        out['C_매도시도'] = c1
        await ctx.close()

        # ── D. P0-2 — 매도 원금 하한: spent 가 원금보다 살짝 작은 상태 ─────────
        #   원금 120(3주×40), spent 119 (허용오차 1% 안 → 가드 오탐 없음)
        sb = Sb({'name': NAME, 'balance': 9881, 'pnl': 0, 'outfits_count': 3,
                 'company': '', 'staff_count': 0, 'office': 'default', 'look': 'm-black'})
        sb.inv = inv
        ctx, pg, errs = await boot(b, 1440, 900, wallet(spent=119), sb)
        d0 = await pg.evaluate(snap())
        await order(pg, 'NVDA', 3, 'sell')
        d1 = await pg.evaluate(snap())
        d1['cash_before'] = d0['cash']
        d1['cash_delta'] = round(d1['cash'] - d0['cash'], 2)
        d1['basis'] = 120          # 3주 × 평단 40
        d1['refund'] = 119         # 지갑에 남아 있던 spent
        d1['amt'] = (d1['fill'] or {}).get('amt')
        d1['rz'] = (d1['fill'] or {}).get('rz')
        d1['expect_delta'] = round((d1['amt'] or 0) - (d1['basis'] - d1['refund']), 2)
        d1['errs'] = errs[:4]
        out['D_매도하한'] = d1
        await ctx.close()

        # ── E. P0-2 — 파산(bankrupts 증가) 감지 ────────────────────────────────
        sb = Sb({'name': NAME, 'balance': 10000, 'pnl': 0, 'outfits_count': 3,
                 'company': '', 'staff_count': 0, 'office': 'default', 'look': 'm-black'})
        sb.inv = json.dumps({'v': 1, 'name': NAME, 'realized': 0,
                             'positions': {'NVDA': {'q': 1, 'avg': 100}}, 'fills': [], 'bankrupts': 0})
        ctx, pg, errs = await boot(b, 1440, 900, wallet(spent=100, bankrupts=2,
                                                       cashAdj=-7000, prize=0), sb)
        e0 = await pg.evaluate(snap())
        e0['errs'] = errs[:3]
        out['E_파산감지'] = e0
        await ctx.close()

        # ── H. P1-7 — 컬럼이 막 사라진 경합: 400 → invest_val 빼고 1회 재전송 ──
        sb = Sb({'name': NAME, 'balance': 10000, 'pnl': 0, 'outfits_count': 3,
                 'company': '', 'staff_count': 0, 'office': 'default', 'look': 'm-black'},
                col=True, col_post=False)
        ctx, pg, errs = await boot(b, 1440, 900, wallet(), sb)
        await order(pg, 'NVDA', 1, 'buy')
        h0 = await pg.evaluate(snap())
        h0['posts'] = sb.posts
        h0['rejected400'] = sb.rejected
        h0['errs'] = errs[:3]
        out['H_컬럼경합_폴백'] = h0
        await ctx.close()

        # ── F. 390×844 레이아웃 ────────────────────────────────────────────────
        sb = Sb({'name': NAME, 'balance': 10000, 'pnl': 0, 'outfits_count': 3,
                 'company': '', 'staff_count': 0, 'office': 'default', 'look': 'm-black'})
        ctx, pg, errs = await boot(b, 390, 844, wallet(earn=120), sb)
        f0 = await pg.evaluate(snap())
        f0['errs'] = errs[:3]
        el = await pg.query_selector('#hqPane')
        await el.scroll_into_view_if_needed()
        await pg.screenshot(path=os.path.join(ROOT, '_qa_money_m390.png'))
        out['F_390'] = f0
        await ctx.close()

        # ── G. 1440×900 스크린샷 ───────────────────────────────────────────────
        sb = Sb({'name': NAME, 'balance': 10000, 'pnl': 0, 'outfits_count': 3,
                 'company': '', 'staff_count': 0, 'office': 'default', 'look': 'm-black'})
        ctx, pg, errs = await boot(b, 1440, 900, wallet(earn=120, spent=0), sb)
        await order(pg, 'NVDA', 2, 'buy')
        el = await pg.query_selector('#hqPane')
        await el.scroll_into_view_if_needed()
        await pg.wait_for_timeout(200)
        await pg.screenshot(path=os.path.join(ROOT, '_qa_money_1440.png'))
        g0 = await pg.evaluate(snap())
        g0['errs'] = errs[:3]
        out['G_1440'] = g0
        await ctx.close()
        await b.close()
    srv.shutdown()
    txt = json.dumps(out, ensure_ascii=False, indent=1)
    with open(os.path.join(ROOT, '_qa_money.json'), 'w', encoding='utf-8') as f:
        f.write(txt)
    print(txt)


asyncio.run(main())
