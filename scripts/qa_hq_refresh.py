#!/usr/bin/env python3
"""🔄 검색기 `🏢 회의실 가상투자` — 새로고침 · 대표 배지 · 총순자산 일치 QA (Supabase 모킹 · 쓰기 없음)

    python3 scripts/qa_hq_refresh.py

검사 항목
  ① `↻ 새로고침` 이 `↻ 확인 중…` → `✓ 최신 반영됨 (HH:MM:SS)` 로 끝난다(연타해도 한 번만)
  ② 회의실 탭에서 바뀐 localStorage 지갑(상점·은행)이 현금·총 자산에 즉시 반영된다
  ③ 순위 미니 전광판의 회사를 세운 사람(row.company)이 `대표` 로 보인다(예전엔 pnl만 봐서 `사원`)
  ④ 순위 정렬·금액이 회의실과 같은 총순자산 식(현금+예금−대출+주식평가+자산가치)
  ⑤ 총 자산이 회의실 `hqTotalNet()` 실측값과 같다(같은 오리진 `/hq/` 를 열어 대조)
  ⑥ 390×844 · 1440×900 — 콘솔 에러 0 · 가로 넘침 0

모든 Supabase 요청은 route 로 가로챈다(실서버 쓰기 0). hq_wallets 외의 supabase 요청은 503.
"""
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
PORT = 8142
BASE = 'http://127.0.0.1:%d/' % PORT
ME = '박지훈 회장'
FAIL = []


def ok(cond, label, extra=''):
    print(('  PASS  ' if cond else '  FAIL  ') + label + (('  — ' + str(extra)) if extra != '' else ''))
    if not cond:
        FAIL.append(label)


def wallet(**kw):
    w = {'v': 1, 'name': ME, 'granted': True, 'spent': 150, 'bonus': 100, 'prize': 200, 'pnlCut': 0,
         'earn': 300, 'cashAdj': 0, 'bank': {'cash': 500, 'dep': 1200, 'loan': 300},
         'owned': {'gm-black': 1, 'gm-navy': 1, 'ac-glasses': 1}, 'crew': ['analyst'],
         'office': 'sky', 'company': '초코퀀트', 'furn': {'desk6': 1}, 'booksOwn': {'ma': 1},
         'motors': {'cars': [{'id': 'car-1', 'price': 5000, 'ins': 'liab', 'color': 'black',
                              'trim': 'std', 'pkg': 0}]}}
    w.update(kw)
    return json.dumps(w, ensure_ascii=False)


def my_row(**kw):
    r = {'name': ME, 'balance': 10950, 'pnl': 200, 'outfits_count': 3, 'staff_count': 1,
         'company': '초코퀀트', 'office': 'sky', 'look': 'gm-black', 'deposit': 1200, 'loan': 300,
         'invest_val': 0, 'crew_names': '추세 애널리스트', 'furniture': '6모니터 트레이딩 데스크'}
    r.update(kw)
    return r


# 개발팀장 — 창업(회사) + 사무실 + 팀원 + 가구 (총순자산 계산 대상)
DEV = {'name': '개발팀장', 'balance': 18000, 'pnl': 400, 'outfits_count': 5, 'staff_count': 2,
       'company': '코드 알파 테크', 'office': 'wall', 'look': 'gm-black', 'deposit': 0, 'loan': 0,
       'invest_val': 5000, 'crew_names': '추세 애널리스트|스윙 스카우터',
       'furniture': '6모니터 트레이딩 데스크'}
# 수석 고문 — 창업했지만 pnl 이 낮다(예전엔 '사원'으로 보이던 행)
ADV = {'name': '수석 고문', 'balance': 9000, 'pnl': 120, 'outfits_count': 4, 'staff_count': 0,
       'company': '월가 오션 캐피털', 'office': 'garage', 'look': 'gm-tux', 'deposit': 0, 'loan': 0,
       'invest_val': 0, 'crew_names': '', 'furniture': ''}
# 창업 안 한 사원 — pnl 사다리 그대로 '사원'
QA = {'name': 'QA 팀장', 'balance': 12000, 'pnl': -80, 'outfits_count': 3, 'staff_count': 0,
      'company': '', 'office': 'default', 'look': 'gf-black', 'deposit': 0, 'loan': 0,
      'invest_val': 0, 'crew_names': '', 'furniture': ''}


class Sb:
    def __init__(self, me):
        self.me = dict(me)
        self.rows = [DEV, self.me, QA, ADV]
        self.posts = []
        self.gets = 0

    def reorder(self):
        self.rows.sort(key=lambda r: -float(r.get('balance') or 0))

    async def handle(self, route):
        req = route.request
        if req.method in ('POST', 'PATCH', 'PUT', 'DELETE'):
            try:
                body = json.loads(req.post_data or '{}')
            except Exception:
                body = {}
            self.posts.append(body)
            return await route.fulfill(status=201, body='', content_type='application/json',
                                       headers={'Content-Range': '*/0'})
        self.gets += 1
        url = req.url
        m = re.search(r'name=eq\.([^&]+)', url)
        if m:
            from urllib.parse import unquote
            nm = unquote(m.group(1))
            hit = [r for r in self.rows if str(r.get('name')) == nm]
            return await route.fulfill(status=200, content_type='application/json',
                                       body=json.dumps(hit[:1], ensure_ascii=False))
        self.reorder()
        return await route.fulfill(status=200, content_type='application/json',
                                   body=json.dumps(self.rows, ensure_ascii=False))


def serve():
    h = partial(SimpleHTTPRequestHandler, directory=ROOT)
    srv = ThreadingHTTPServer(('127.0.0.1', PORT), h)
    srv.log_message = lambda *a, **k: None
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


async def block_other_supabase(page):
    async def deny(route):
        return await route.fulfill(status=503, body='{}', content_type='application/json')
    await page.route(re.compile(r'https://[a-z0-9]+\.supabase\.co/.*'), deny)


async def open_search(b, w, h, wlt, sb):
    ctx = await b.new_context(viewport={'width': w, 'height': h},
                              is_mobile=(w < 500), has_touch=(w < 500))
    pg = await ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
    pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
    await block_other_supabase(pg)
    await pg.route('**/rest/v1/hq_wallets*', sb.handle)
    await pg.goto(BASE + 'index.html', wait_until='load')
    await pg.wait_for_function("() => !document.getElementById('bootLoad')", timeout=240000)
    await pg.evaluate("""(a) => {
        localStorage.removeItem('ckq.hq.invest.v1');
        localStorage.setItem('ckq.hq.wallet.v1', a);
    }""", wlt)
    await pg.reload(wait_until='load')
    await pg.wait_for_function("() => !document.getElementById('bootLoad')", timeout=240000)
    await pg.click('#mhTabs button[data-mtab="room"]')
    await pg.wait_for_timeout(2600)
    return ctx, pg, errs


SNAP = r"""() => {
  const q = (s) => document.querySelector(s);
  const num = (s) => Number(String((q(s) || {}).textContent || '').replace(/[^0-9.\-]/g, '')) || 0;
  const rank = Array.from(document.querySelectorAll('#hqRank .hqr-i')).map(e => ({
    name: ((e.querySelectorAll('b')[1] || {}).textContent || '').trim(),
    tier: ((e.querySelector('.hqw-tier') || {}).textContent || '').trim(),
    amt: ((e.querySelector('em') || {}).textContent || '').trim()
  }));
  return {
    btn: (q('#hqPull') || {}).textContent || '',
    busy: !!(q('#hqPull') || {}).disabled,
    total: num('#hqSum .c:nth-child(1) .v'), totalSub: (q('#hqSum .c:nth-child(1) .s') || {}).textContent || '',
    cash: num('#hqSum .c:nth-child(2) .v'),
    unreal: (q('#hqSum .c:nth-child(3) .v') || {}).textContent || '',
    realized: (q('#hqSum .c:nth-child(4) .v') || {}).textContent || '',
    msg: ((q('#hqMsg') || {}).textContent || ''),
    state: ((q('#hqNameState') || {}).innerText || '').replace(/\s+/g, ' '),
    chip: ((q('#hqMe') || {}).textContent || '').replace(/\s+/g, ' '),
    rank: rank,
    sw: document.documentElement.scrollWidth, iw: innerWidth
  };
}"""


async def refresh(pg):
    await pg.click('#hqPull')
    seen = None
    for _ in range(40):
        s = await pg.evaluate(SNAP)
        if s['busy'] or '확인 중' in s['btn']:
            seen = s['btn']
        if '최신 반영됨' in s['msg'] or '⚠' in s['msg'] or '읽었습니다' in s['msg']:
            return s, seen
        await pg.wait_for_timeout(150)
    return await pg.evaluate(SNAP), seen


async def main():
    serve()
    sb = Sb(my_row())
    async with async_playwright() as p:
        b = await p.chromium.launch()

        print('\n[1] 390×844 — 최초 연결·새로고침 피드백')
        wlt = wallet()
        ctx, pg, errs = await open_search(b, 390, 844, wlt, sb)
        s0, seen = await refresh(pg)
        ok(seen is not None, '클릭 직후 버튼이 ↻ 확인 중… 으로 바뀐다', seen)
        ok(s0['btn'].strip() == '↻ 새로고침', '완료 후 버튼 문구가 원래대로 돌아온다', s0['btn'])
        ok(re.match(r'✓ 최신 반영됨 \(\d\d:\d\d:\d\d\)', s0['msg']) is not None, '✓ 최신 반영됨 (HH:MM:SS) 표시', s0['msg'])
        ok(re.search(r'↻ \d\d:\d\d:\d\d 최신', s0['state']) is not None, '상태줄에 동기화 시각', s0['state'])

        print('\n[2] 금액 — 회의실 현금식·총순자산식')
        # 현금 = 10000 + (200-0) + 300 - 150 + 100 + 500 = 10,950
        ok(abs(s0['cash'] - 10950) < 0.02, '현금 = 회의실 shopBalance() $10,950', s0['cash'])
        # 총 = 10,950 + 1,200 - 300 + 0 + (3000+1100+540+450+5000×0.78)
        exp_total = 10950 + 1200 - 300 + 0 + (3000 + 1100 + 540 + 450 + 3900)
        ok(abs(s0['total'] - exp_total) < 0.02, '총 자산 = 총순자산 $%s' % format(exp_total, ','), s0['total'])
        ok('예금' in s0['totalSub'] and '대출' in s0['totalSub'] and '자산' in s0['totalSub'],
           '총 자산 부제에 예금·대출·자산 내역', s0['totalSub'])
        ok(s0['chip'].startswith('박지훈') and '회장' in s0['chip'], '내 칩 = 박지훈 회장', s0['chip'])

        print('\n[3] 순위 — 총순자산 정렬 · 대표 배지')
        rank = s0['rank']
        ok(bool(rank) and rank[0]['name'] == '개발팀장', '1위는 총순자산이 가장 큰 개발팀장', rank)
        tiers = {r['name']: r['tier'] for r in rank}
        ok(tiers.get('개발팀장') == '대표', '개발팀장(창업) = 대표', tiers)
        ok(tiers.get('수석 고문') == '대표', '수석 고문(창업) = 대표', tiers)
        ok(tiers.get('QA 팀장') == '사원', 'QA 팀장(미창업) = 사원', tiers)
        ok(any('33,590' in r['amt'] for r in rank), '개발팀장 총순자산 $33,590 표시', rank)
        ok(s0['sw'] <= s0['iw'] + 1, '390px 가로 넘침 0', (s0['sw'], s0['iw']))

        print('\n[4] 회의실 탭에서 바뀐 지갑이 새로고침에 반영된다')
        await pg.evaluate("""() => {
            const w = JSON.parse(localStorage.getItem('ckq.hq.wallet.v1'));
            w.spent = (w.spent || 0) + 1000;        /* 회의실 상점에서 아이템 구매 */
            w.bank.dep = (w.bank.dep || 0) + 500;   /* 은행 예금 */
            w.earn = (w.earn || 0) + 70;            /* 일급 */
            localStorage.setItem('ckq.hq.wallet.v1', JSON.stringify(w));
        }""")
        s1, _ = await refresh(pg)
        # 10000 + 200 + (300+70) − (150+1000) + 100 + 500 = 10,020 / 총 = 10,020 + 1,700 − 300 + 8,990
        ok(abs(s1['cash'] - 10020) < 0.02, '구매·입금 후 현금 $10,020', s1['cash'])
        ok(abs(s1['total'] - 20410) < 0.02, '총 자산도 같이 갱신 $20,410', s1['total'])
        ok(s1['msg'] != s0['msg'] or '✓' in s1['msg'], '새 시각으로 다시 표시', s1['msg'])

        print('\n[5] 서버 장애 — 로컬 값으로 표시하고 경고')
        ok(len([e for e in errs if 'Failed to load resource' not in e]) == 0, '390px 콘솔 에러 0(장애 전)', errs[:3])
        pg2 = pg
        await pg2.unroute('**/rest/v1/hq_wallets*')
        await pg2.route('**/rest/v1/hq_wallets*', lambda route: route.abort())
        s2, _ = await refresh(pg2)
        ok('⚠' in s2['msg'] and '서버' in s2['msg'], '연결 실패 경고', s2['msg'])
        ok(abs(s2['cash'] - 10020) < 0.02, '로컬 지갑 금액은 그대로', s2['cash'])
        await ctx.close()

        print('\n[6] 1440×900 — 같은 화면·넘침·콘솔')
        sb2 = Sb(my_row())
        ctx2, pg3, errs2 = await open_search(b, 1440, 900, wallet(), sb2)
        s3, seen3 = await refresh(pg3)
        ok(re.match(r'✓ 최신 반영됨', s3['msg']) is not None, '데스크톱 새로고침 피드백', s3['msg'])
        ok(abs(s3['total'] - exp_total) < 0.02, '데스크톱 총 자산 일치', s3['total'])
        ok(s3['sw'] <= s3['iw'] + 1, '1440px 가로 넘침 0', (s3['sw'], s3['iw']))
        ok(len([e for e in errs2 if 'Failed to load resource' not in e]) == 0, '1440px 콘솔 에러 0', errs2[:3])
        await pg3.screenshot(path=os.path.join(ROOT, '_qa_refresh_1440.png'), full_page=False)

        print('\n[7] 회의실(/hq/) 총순자산 실측 대조 — 같은 지갑, 두 화면')
        ctx3 = await b.new_context(viewport={'width': 1440, 'height': 900})
        hp = await ctx3.new_page()
        await block_other_supabase(hp)
        await hp.route('**/rest/v1/hq_wallets*', sb2.handle)
        await hp.goto(BASE + 'hq/index.html', wait_until='load')
        await hp.evaluate("""() => { localStorage.setItem('ckq.my.name', '박지훈'); }""")
        await hp.evaluate("""(w) => { localStorage.setItem('ckq.hq.wallet.v1', w); }""", wallet())
        # 회의실은 첫 입장에 일급·이자·팀원 XP 정산을 돌린다 — 정산된 지갑이 두 화면의 공통 입력이다
        await hp.reload(wait_until='load')
        await hp.wait_for_timeout(3500)
        hq_dom = await hp.evaluate("""() => {
            const e = document.querySelector('[data-bk="net"]') || document.querySelector('[data-gr="net"]');
            return e ? e.textContent.replace(/[^-0-9.+]/g, '') : null;
        }""")
        post_wallet = await hp.evaluate("() => localStorage.getItem('ckq.hq.wallet.v1')")
        ok(hq_dom is not None, '회의실 화면의 총순자산 읽기', hq_dom)
        sp = await ctx3.new_page()
        await block_other_supabase(sp)
        await sp.route('**/rest/v1/hq_wallets*', sb2.handle)
        await sp.goto(BASE + 'index.html', wait_until='load')
        await sp.wait_for_function("() => !document.getElementById('bootLoad')", timeout=240000)
        await sp.evaluate("""(w) => {
            localStorage.removeItem('ckq.hq.invest.v1');
            localStorage.setItem('ckq.hq.wallet.v1', w);
        }""", post_wallet)
        await sp.reload(wait_until='load')
        await sp.wait_for_function("() => !document.getElementById('bootLoad')", timeout=240000)
        await sp.click('#mhTabs button[data-mtab="room"]')
        await sp.wait_for_timeout(2400)
        s7, _ = await refresh(sp)
        if hq_dom is not None:
            hq_num = float(hq_dom.replace('+', '').replace(',', ''))
            ok(abs(s7['total'] - hq_num) < 0.02,
               '검색기 총 자산 $%s == 회의실 총순자산 $%s (정산 후 같은 지갑)'
               % (format(s7['total'], ','), format(hq_num, ',')), (s7['total'], hq_dom))
        await ctx3.close()
        await b.close()

    print('\n' + ('ALL PASS' if not FAIL else 'FAILED: ' + ' | '.join(FAIL)))
    return 0 if not FAIL else 1


if __name__ == '__main__':
    raise SystemExit(asyncio.run(main()))
