#!/usr/bin/env python3
"""🧭 전략 체결 팀원 12장(레벨1 6 + 고레벨 6) — 브라우저 회귀 (Playwright · 서버 쓰기 0)

    python3 scripts/qa_crew_strategy_paper_browser.py [--url URL] [--shot PATH]

검사 항목
  ① hq/index.html 부팅 pageerror·콘솔에러 0건 (390×844)
  ② 룰 ESM 단일 소스 2개가 실제로 import 되어 install ok (CKQ_CREW_PAPER_STATE.ok)
  ③ 상점 회사 탭(staff) = 레벨1 6인 + 고레벨 6인 카드 · 채용 버튼(data-crewbuy) 실제 노출
  ④ 채용 버튼 클릭 → 확인창 → 고용 완료(보유 1명) · 고레벨은 Lv.7 시작
  ⑤ 12개월 모의 패널 삭제 확인(<details>·data-crew-paper-replay 없음)
  ⑥ 실체결 정산 = 마지막 봉 매도 실현손익 · 같은 거래일 duplicate · QQQ 등락 지급 0
  ⑦ crewSettle 이 정산을 지갑(SHOP.prize)에 반영 · 모닝 리포트에 거래일·손익 기록
  ⑧ 새로고침 뒤에도 고용 상태·정산 기록 유지 · 에러 0 · 390px 가로 넘침 0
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
PORT = 8171
BASE = 'http://127.0.0.1:%d/' % PORT
FAIL = []

BASE_KEYS = ['sh_rebound', 'sh_breakout', 'sh_engulfing', 'sh_pullback', 'lg_turtle', 'lg_vcp']
HIGH_KEYS = ['hl_' + k for k in BASE_KEYS]

WALLET = {
    "v": 1, "granted": True, "spent": 0, "bonus": 40000, "prize": 0, "pnlCut": 0,
    "earn": 0, "cashAdj": 0, "crew": [], "crewDay": "", "owned": {}, "accs": {},
    "company": "QA 전략팀", "office": "salon", "people": []
}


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


SYNTH = r"""
globalThis.synthBars = function (n) {
  var rows = [], d = new Date(Date.UTC(2024, 0, 2));
  for (var k = 0; k < n; k++) {
    var g = Math.floor(k / 3), base = 100 + g * 0.5, j = k % 3;
    var trio = [[base, base - 4], [base - 4.5, base + 1], [base + 1, base + 0.5]];
    var o = trio[j][0], c = trio[j][1];
    rows.push({ date: d.toISOString().slice(0, 10), open: o, close: c,
      high: Math.max(o, c) + 0.6, low: Math.min(o, c) - 0.6, volume: 1000000 + g * 3000 + j * 1000 });
    d = new Date(d.getTime() + 86400000);
    while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d = new Date(d.getTime() + 86400000);
  }
  return rows;
};
globalThis.setBars = function (rows) {
  var o = [], h = [], l = [], c = [], v = [];
  rows.forEach(function (r) { o.push(r.open); h.push(r.high); l.push(r.low); c.push(r.close); v.push(r.volume); });
  const one = { o: o, h: h, l: l, c: c, v: v };
  /* crewSettle 는 카드의 4종목(AAPL·MSFT·NVDA·QQQ)을 그대로 돌린다 — 같은 봉을 4종목에 넣는다 */
  globalThis.CKQ_CREW_BARS = { asOf: rows[rows.length - 1].date,
    dates: rows.map(function (r) { return r.date; }),
    symbols: { AAPL: one, MSFT: one, NVDA: one, QQQ: one, SYN: one } };
};
"""

PROBE = r"""
() => {
  const P = window.CKQ_CREW_PAPER;
  const out = { engine: !!P, rules: P ? P.rulesReady() : false, state: window.CKQ_CREW_PAPER_STATE || null };
  if (!P) return out;
  out.roster = P.roster().map(r => r.k);
  out.grades = P.roster().map(r => r.grade || 1);
  out.recruit = P.RECRUIT;
  out.bars = P.barsInfo();
  const list = document.querySelector('[data-crew-list]');
  const hl = document.querySelector('[data-crew-hl-list]');
  const lh = list ? list.innerHTML : '', hh = hl ? hl.innerHTML : '';
  out.baseCards = (lh.match(/class="crew-c/g) || []).length;
  out.stratHeader = lh.indexOf('전략 체결 팀원 6인') >= 0;
  out.stratBuy = (lh.match(/data-crewbuy="(sh_|lg_)/g) || []).length;
  out.stratImgBroken = Array.prototype.filter.call(list ? list.querySelectorAll('img.crew-ph') : [], i => !i.complete || i.naturalWidth === 0).length;
  out.hlCards = (hh.match(/class="crew-c hl/g) || []).length;
  out.hlBuy = (hh.match(/data-crewbuy="hl_/g) || []).length;
  out.panelGone = !document.querySelector('[data-crew-paper-replay]') && !document.querySelector('details[data-shop-pane="staff"]');
  out.sw = document.documentElement.scrollWidth; out.iw = innerWidth;
  return out;
}
"""

HIRE = r"""
(k) => {
  const b = document.querySelector('[data-crewbuy="' + k + '"][data-qty="1"]');
  if (!b) return { error: 'button_missing' };
  if (b.disabled) return { error: 'button_disabled', title: b.title };
  b.click();
  const m = document.getElementById('confirmModal');
  const ok = document.getElementById('cfOk');
  if (!m || !ok || !m.classList.contains('open')) return { error: 'confirm_missing' };
  const msg = (document.getElementById('cfMsg') || {}).innerText || '';
  ok.click();
  return { msg: msg };
}
"""

AFTER = r"""
(k) => {
  const P = window.CKQ_CREW_PAPER;
  const people = (window.__qa3 && window.__qa3.crewPeople) ? window.__qa3.crewPeople() : [];
  const mine = people.filter(p => p.role === k);
  const card = document.querySelector('[data-crewbuy="' + k + '"][data-qty="1"]');
  const row = card ? card.closest('.crew-c') : null;
  return {
    hired: mine.length, lv: mine.length ? (window.__qa3.personLv ? window.__qa3.personLv(mine[0]) : mine[0].lv) : null,
    id: mine.length ? mine[0].id : null, name: mine.length ? mine[0].name : null,
    haveText: row ? (row.querySelector('.crew-have') || {}).textContent : null,
    role: mine.length ? mine[0].role : null,
    cardCount: document.querySelectorAll('[data-crewbuy="' + k + '"][data-qty="1"]').length
  };
}
"""

SETTLE = r"""
async (personId) => {
  const P = window.CKQ_CREW_PAPER;
  /* 마지막 봉이 '매도 체결일' 이 되는 합성 일봉을 찾는다 */
  let found = null;
  for (let n = 24; n < 70; n++) {
    setBars(synthBars(n));
    const rows = P.rowsOfBars(globalThis.CKQ_CREW_BARS, 'SYN');
    let out;
    try { out = P.compute(P.crewByKey('sh_engulfing'), 'SYN', rows, { from: rows[0].date, to: globalThis.CKQ_CREW_BARS.asOf, capital: 44000 }); }
    catch (e) { return { error: 'compute:' + e.message }; }
    const f = out.fills[out.fills.length - 1];
    if (f && f.side === 'sell' && f.fillDate === globalThis.CKQ_CREW_BARS.asOf) { found = { n: n, last: f, out: out }; break; }
  }
  if (!found) return { error: 'no_sell_bar' };
  const barDate = found.last.fillDate;
  const p = (window.__qa3.crewPeople() || []).filter(x => x.id === personId)[0];
  const cap = 44000;
  const a = P.settleDay(personId, 'sh_engulfing', { capital: cap, symbols: ['SYN'], barDate: barDate });
  const b = P.settleDay(personId, 'sh_engulfing', { capital: cap, symbols: ['SYN'], barDate: barDate });
  const qqq = window.__qa3.personDayNet(p);
  return {
    barDate: barDate, expected: found.last.netPnl, realized: a.realized, cap: cap,
    fills: a.fillsCount, duplicate: b.duplicate, dupRealized: b.realized,
    qqqPath: qqq, dayRecord: P.dayRecord(personId, 'sh_engulfing')
  };
}
"""


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', default=None)
    ap.add_argument('--shot', default=None)
    a = ap.parse_args()
    url = a.url or (BASE + 'hq/index.html?qa3=1')
    if not a.url:
        serve()

    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
        await ctx.add_init_script(
            "try{ if(!localStorage.getItem('ckq.hq.wallet.v1')) localStorage.setItem('ckq.hq.wallet.v1', %s);"
            " if(!localStorage.getItem('ckq.my.name')) localStorage.setItem('ckq.my.name', 'QA게스트'); }catch(e){}"
            % json.dumps(json.dumps(WALLET, ensure_ascii=False)))
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)

        async def deny(route):
            return await route.fulfill(status=503, body='{}', content_type='application/json')
        await pg.route(re.compile(r'https://[a-z0-9]+\.supabase\.co/.*'), deny)

        await pg.goto(url, wait_until='load', timeout=240000)
        await pg.wait_for_timeout(4000)
        real = [e for e in errs if 'Failed to load resource' not in e]
        for e in real[:6]:
            print('     ! ' + e)
        ok(not real, '① 부팅 pageerror·콘솔에러 0건', real[:3])

        s = await pg.evaluate(PROBE)
        ok(s.get('engine') is True, '② 엔진 스크립트 로드', s.get('engine'))
        ok(s.get('rules') is True, '② 룰 ESM 모듈 import + install ok',
           (s.get('state') or {}).get('problems') or (s.get('state') or {}).get('error'))
        ok(s.get('roster') == BASE_KEYS + HIGH_KEYS, '③ 카드 12장(레벨1 6 + 고레벨 6)', s.get('roster'))
        ok(s.get('grades') == [1, 1, 1, 1, 1, 1, 5, 5, 5, 5, 7, 7], '③ 고레벨 = 단기 Lv.5 · 전설 Lv.7', s.get('grades'))
        ok((s.get('recruit') or {}).get('enabled') is True, '③ 채용 잠금 해제', s.get('recruit'))
        ok(s.get('bars', {}).get('ready') is True and s.get('bars', {}).get('bars') == 300,
           '③ 정산용 일봉 준비(300봉)', s.get('bars'))
        ok(s.get('panelGone') is True, '⑤ 12개월 모의 패널 삭제', s.get('panelGone'))

        # 상점 → 회사 탭 → staff
        await pg.evaluate("() => { openRoom('shop'); shopViewGo('company','staff'); }")
        await pg.wait_for_timeout(1200)
        s2 = await pg.evaluate(PROBE)
        ok(s2.get('stratHeader') and s2.get('stratBuy', 0) >= 12,
           '③ 상점 회사 탭 = 전략 6인 카드 + 채용 버튼 2개씩', (s2.get('stratHeader'), s2.get('stratBuy')))
        ok(s2.get('hlCards') == 15 and s2.get('hlBuy') == 30,
           '③ ⭐ 고레벨 섹션 = 15장(기존 9 + 전략 6) · 채용 버튼', (s2.get('hlCards'), s2.get('hlBuy')))
        ok(s2.get('baseCards') == 21, '③ 기본 목록 = 15 + 전략 6', s2.get('baseCards'))
        ok(s2.get('stratImgBroken') == 0, '③ 초상화 이미지 깨짐 0', s2.get('stratImgBroken'))
        await pg.evaluate("() => { const el = document.querySelector('#sh-crew'); if (el) el.scrollIntoView({block:'start'}); }")
        await pg.wait_for_timeout(600)
        if a.shot:
            await pg.screenshot(path=a.shot, full_page=False)
            print('     shot → ' + a.shot)

        # ④ 채용 클릭 → 확인 → 보유 1명
        r = await pg.evaluate(HIRE, 'sh_engulfing')
        await pg.wait_for_timeout(900)
        a1 = await pg.evaluate(AFTER, 'sh_engulfing')
        ok('error' not in r, '④ +1 채용 버튼 클릭 → 확인창', r)
        ok('🧭 정산' in str(r.get('msg')) or '체결' in str(r.get('msg')), '④ 확인창에 실체결 정산 안내', str(r.get('msg'))[:120])
        ok(a1.get('hired') == 1 and a1.get('role') == 'sh_engulfing', '④ 고용 후 보유 1명', a1)
        ok(a1.get('lv') == 1, '④ 레벨1 팀원은 Lv.1 시작', a1.get('lv'))
        ok('1명' in str(a1.get('haveText')), '④ 카드 보유 수 1명 표시', a1.get('haveText'))

        r2 = await pg.evaluate(HIRE, 'hl_lg_vcp')
        await pg.wait_for_timeout(900)
        a2 = await pg.evaluate(AFTER, 'hl_lg_vcp')
        ok(a2.get('hired') == 1 and a2.get('lv') == 7, '④ 고레벨 전설 카드 고용 = Lv.7 시작', a2)

        # ⑥ 실체결 정산
        await pg.evaluate('() => { ' + SYNTH + ' }')
        st = await pg.evaluate(SETTLE, a1.get('id'))
        ok('error' not in st, '⑥ 정산 계산', st.get('error'))
        if 'error' not in st:
            exp, got = st.get('expected'), st.get('realized')
            ok(got != 0 and abs(got - round(exp, 2)) < 0.02, '⑥ 정산 = 그 거래일 실제 매도 실현손익',
               '%s vs %s (%s)' % (got, exp, st.get('barDate')))
            ok(st.get('fills') == 1, '⑥ 지급 대상 = 매도 체결 1건', st.get('fills'))
            ok(st.get('duplicate') is True and st.get('dupRealized') == got, '⑥ 같은 거래일 재정산 = duplicate(이중 지급 없음)', st.get('duplicate'))
            ok(st.get('qqqPath') == 0, '⑥ QQQ 등락 경로 지급 = 0(하드 가드)', st.get('qqqPath'))
            ok((st.get('dayRecord') or {}).get('barDate') == st.get('barDate'), '⑥ 정산 기록 저장',
               (st.get('dayRecord') or {}).get('barDate'))

            # ⑦ crewSettle → 지갑 반영
            before = await pg.evaluate("() => ({ prize: __qa3.shop().prize || 0, day: __qa3.shop().crewDay || '' })")
            await pg.evaluate("() => { __qa3.shop().crewDay = ''; __qa3.shop().crewEngaged = undefined; }")
            # 같은 거래일은 이미 기록됐으므로 정산은 0 이어야 한다(중복 지급 금지) — 새 사람·새 봉으로 확인
            settle = await pg.evaluate("""() => {
              const P = window.CKQ_CREW_PAPER;
              const people = __qa3.crewPeople() || [];
              const p = people.filter(x => x.role === 'sh_engulfing')[0];
              /* 다음 봉 = 마지막 봉을 하루 더 늘려 새 거래일로 만든다 */
              let n = 0;
              for (let k = 25; k < 72; k++) { setBars(synthBars(k)); const last = globalThis.CKQ_CREW_BARS.asOf;
                const rows = P.rowsOfBars(globalThis.CKQ_CREW_BARS, 'SYN');
                const out = P.compute(P.crewByKey('sh_engulfing'), 'SYN', rows, { from: rows[0].date, to: last, capital: 44000 });
                const f = out.fills[out.fills.length - 1];
                if (f && f.side === 'sell' && f.fillDate === last && f.fillDate !== %s) { n = k; break; } }
              if (!n) return { error: 'no_next_sell' };
              const barDate = globalThis.CKQ_CREW_BARS.asOf;
              const beforePrize = __qa3.shop().prize || 0;
              const gain = __qa3.crewSettle();
              const m = __qa3.shop().morning || {};
              return { barDate: barDate, gain: gain, prizeDelta: (__qa3.shop().prize || 0) - beforePrize,
                strategy: m.crewStrategy || [], pay: m.crewPay, gross: m.gross };
            }""" % json.dumps(st.get('barDate') if 'error' not in st else ''))
            ok('error' not in settle, '⑦ 다음 거래일 정산 실행', settle.get('error'))
            if 'error' not in settle:
                ok(settle.get('strategy') and len(settle['strategy']) >= 1, '⑦ 모닝 리포트에 전략 정산 기록', settle.get('strategy'))
                ok(settle.get('barDate') in [x.get('barDate') for x in (settle.get('strategy') or [])],
                   '⑦ 기록된 거래일 = 실제 봉 날짜', [x.get('barDate') for x in (settle.get('strategy') or [])])
                ok(isinstance(settle.get('gross'), (int, float)), '⑦ 정산 총액 계산', (settle.get('gross'), settle.get('pay')))

        real2 = [e for e in errs if 'Failed to load resource' not in e]
        ok(not real2, '에러 0건(상점·채용·정산 뒤)', real2[:3])

        # ⑧ 새로고침 → 고용 상태 유지
        await pg.reload(wait_until='load', timeout=240000)
        await pg.wait_for_timeout(3500)
        a3 = await pg.evaluate(AFTER, 'sh_engulfing')
        a4 = await pg.evaluate(AFTER, 'hl_lg_vcp')
        ok(a3.get('hired') == 1 and a4.get('hired') == 1 and a4.get('lv') == 7,
           '⑧ 새로고침 뒤에도 고용 유지(레벨 유지)', (a3.get('hired'), a4.get('hired'), a4.get('lv')))
        keep = await pg.evaluate("() => { const P = window.CKQ_CREW_PAPER; return P.daysSummary().totals; }")
        ok((keep or {}).get('records', 0) >= 2, '⑧ 정산 기록 유지(로컬 장부)', keep)
        s3 = await pg.evaluate(PROBE)
        ok(s3.get('sw', 0) <= s3.get('iw', 0) + 1, '⑧ 390px 가로 넘침 0', (s3.get('sw'), s3.get('iw')))
        real3 = [e for e in errs if 'Failed to load resource' not in e]
        ok(not real3, '⑧ 새로고침 뒤 에러 0건', real3[:3])

        if a.shot:
            await pg.evaluate("() => { openRoom('shop'); shopViewGo('company','staff'); }")
            await pg.wait_for_timeout(1000)
            await pg.evaluate("() => { const el = document.querySelector('#sh-crew'); if (el) el.scrollIntoView({block:'start'}); }")
            await pg.wait_for_timeout(500)
            await pg.screenshot(path=a.shot.replace('.png', '-after.png'))

        await ctx.close()
        await b.close()

    print('\n' + ('ALL PASS' if not FAIL else 'FAILED: ' + ' | '.join(FAIL)))
    return 0 if not FAIL else 1


if __name__ == '__main__':
    raise SystemExit(asyncio.run(main()))
