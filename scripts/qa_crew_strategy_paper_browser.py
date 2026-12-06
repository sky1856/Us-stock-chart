#!/usr/bin/env python3
"""🔬 전략 체결 팀원 6인 — 브라우저 부팅 회귀 (Playwright · 쓰기 0)

    python3 scripts/qa_crew_strategy_paper_browser.py [--url URL]

검사 항목
  ① hq/index.html 부팅 pageerror·콘솔에러 0건
  ② 룰 ESM 단일 소스 2개가 실제로 import 되어 install ok (CKQ_CREW_PAPER_STATE.ok)
  ③ 신규 6인 roster + 지급 가드(dailyPnl payable:false)
  ④ 상점 = 6인 카드가 '검수 대기'로만 보이고 채용 버튼(data-crewbuy) 0개
  ⑤ 브라우저에서 실제 재생 → 같은 실행 재시도 duplicate · 새로고침 뒤에도 원장 유지
  ⑥ 390px 가로 넘침 0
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
PORT = 8167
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


BARS = r"""
() => {
  // 장악형(engulfing) 신호가 3봉마다 확실히 나오는 결정적 일봉
  //   bar0 음봉(base → base-4) · bar1 전일 몸통을 감싸는 양봉(base-4.5 → base+1) · bar2 휴식
  const rows = [];
  let d = new Date(Date.UTC(2024, 0, 2));
  for (let g = 0; g < 20; g++) {
    const base = 100 + g * 0.5;
    const trio = [[base, base - 4], [base - 4.5, base + 1], [base + 1, base + 0.5]];
    for (let j = 0; j < 3; j++) {
      const o = trio[j][0], c = trio[j][1];
      rows.push({
        date: d.toISOString().slice(0, 10),
        open: o, close: c,
        high: Math.max(o, c) + 0.6, low: Math.min(o, c) - 0.6,
        volume: 1000000 + g * 3000 + j * 1000
      });
      d = new Date(d.getTime() + 86400000);
      while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d = new Date(d.getTime() + 86400000);
    }
  }
  return rows;
}
"""
PROBE = r"""
() => {
  const P = window.CKQ_CREW_PAPER;
  const out = { engine: !!P, rules: P ? P.rulesReady() : false, state: window.CKQ_CREW_PAPER_STATE || null };
  if (!P) return out;
  out.roster = P.roster().map(r => r.k);
  out.payable = P.dailyPnl('sh_rebound');
  const lists = Array.prototype.map.call(document.querySelectorAll('[data-crew-list]'), el => el.innerHTML);
  const html = lists.join('');
  out.paperCard = html.indexOf('전략 체결 팀원 6인') >= 0;
  out.paperWord = (html.match(/검수 대기/g) || []).length;
  out.buyButtons = (html.match(/data-crewbuy="(sh_|lg_)/g) || []).length;
  out.sw = document.documentElement.scrollWidth; out.iw = innerWidth;
  return out;
}
"""

RUN = r"""
() => {
  const P = window.CKQ_CREW_PAPER;
  const rows = window.__qaBars;
  const a = P.run('sh_engulfing', 'QA', rows, { from: rows[3].date, to: rows[rows.length - 1].date, idempotencyKey: 'qa-browser-1' });
  const b = P.run('sh_engulfing', 'QA', rows, { from: rows[3].date, to: rows[rows.length - 1].date, idempotencyKey: 'qa-browser-1' });
  return {
    fills: a.fills.length, duplicate: b.duplicate, ledgerApplied: b.ledgerApplied,
    sameFills: a.fills.length === b.fills.length,
    totals: P.ledgerSummary().totals, storage: P.ledgerSummary().storage,
    period: a.period.key, exec: a.executionKey,
    contract: a.fills.map(f => ({ d: f.decisionDate, f: f.fillDate, next: f.fillBar === f.decisionBar + 1 }))
  };
}
"""


async def block_supabase(pg):
    async def deny(route):
        return await route.fulfill(status=503, body='{}', content_type='application/json')
    await pg.route(re.compile(r'https://[a-z0-9]+\.supabase\.co/.*'), deny)


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', default=None)
    a = ap.parse_args()
    url = a.url or (BASE + 'hq/index.html')
    if not a.url:
        serve()

    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
        await block_supabase(pg)
        await pg.goto(url, wait_until='load', timeout=240000)
        await pg.wait_for_timeout(3500)

        real = [e for e in errs if 'Failed to load resource' not in e]
        for e in real[:6]:
            print('     ! ' + e)
        ok(not real, '① 부팅 pageerror·콘솔에러 0건', real[:3])

        s = await pg.evaluate(PROBE)
        ok(s.get('engine') is True, '② 엔진 스크립트 로드', s.get('engine'))
        ok(s.get('rules') is True, '② 룰 ESM 모듈 import + install ok',
           (s.get('state') or {}).get('problems') or (s.get('state') or {}).get('error'))
        ok(s.get('roster') == ['sh_rebound', 'sh_breakout', 'sh_engulfing', 'sh_pullback', 'lg_turtle', 'lg_vcp'],
           '③ 신규 6인 roster', s.get('roster'))
        pv = s.get('payable') or {}
        ok(pv.get('payable') is False and pv.get('pnl') == 0 and pv.get('qqqFallbackUsed') is False,
           '③ 지급 가드 = payable:false · pnl 0 · QQQ 대체 없음', pv)
        ok(s.get('paperCard') and s.get('paperWord', 0) >= 6, '④ 상점에 6인 "검수 대기" 카드',
           (s.get('paperCard'), s.get('paperWord')))
        ok(s.get('buyButtons') == 0, '④ 6인 채용 버튼 0개(누를 수 있는 곳 없음)', s.get('buyButtons'))
        ok(s.get('sw', 0) <= s.get('iw', 0) + 1, '⑥ 390px 가로 넘침 0', (s.get('sw'), s.get('iw')))

        # ④-b 닷 12개월 모의 패널 — 같은 단일 소스 룰로 실제 계산되는지(정산·게시판 미반영)
        await pg.evaluate("() => { var b=document.querySelector('[data-crew-paper-replay] button'); if(b) b.click(); }")
        await pg.wait_for_timeout(6000)
        panel = await pg.evaluate("() => { var r=document.querySelector('[data-crew-paper-replay]'); return r?r.innerText:''; }")
        keys = ['급락 반등', '단기 박스 돌파', '캔들 반전', '상승 추세 눌림목', '터틀 추세추종가', 'VCP 압축 돌파가']
        ok(all(k in panel for k in keys) and panel.count('체결') >= 6 and '게시판에는 반영하지 않습니다' in panel,
           '④-b 12개월 모의 패널 = 6전략 실제 체결 계산 · 지갑/게시판 미반영', panel[:90])

        # ⑤ 브라우저 실제 재생 + 멱등 + 새로고침 뒤 원장 유지
        await pg.evaluate('() => { localStorage.removeItem("ckq.crew.paper.ledger.v1"); }')
        await pg.evaluate('() => { window.__qaBars = ' + 'null; }')
        bars = await pg.evaluate(BARS)
        await pg.evaluate('(rows) => { window.__qaBars = rows; }', bars)
        r = await pg.evaluate(RUN)
        ok(r.get('duplicate') is True and r.get('ledgerApplied') is False and r.get('sameFills') is True,
           '⑤ 같은 실행 재시도 = duplicate · 체결 수 불변', (r.get('duplicate'), r.get('fills')))
        ok(all(x['next'] for x in r.get('contract', [])) and r.get('contract'),
           '⑤ 체결 = 판단 다음 실제 관측 봉', r.get('contract')[:3])
        ok(r.get('storage') == 'localStorage' and r.get('totals', {}).get('executions') == 1,
           '⑤ localStorage 단일 원장 1회 기록', r.get('totals'))
        before = r.get('totals')

        await pg.reload(wait_until='load', timeout=240000)
        await pg.wait_for_timeout(3000)
        s2 = await pg.evaluate("""() => {
          const P = window.CKQ_CREW_PAPER;
          return { totals: P.ledgerSummary().totals, folders: !!P };
        }""")
        ok(s2.get('totals') == before, '⑤ 새로고침 뒤에도 원장 합계 유지', (s2.get('totals'), before))
        await pg.evaluate('(rows) => { window.__qaBars = rows; }', bars)
        r2 = await pg.evaluate(RUN)
        ok(r2.get('duplicate') is True and r2.get('totals', {}).get('executions') == 1,
           '⑤ 새로고침 뒤 같은 실행 = duplicate (재지급 없음)', r2.get('totals'))

        real2 = [e for e in errs if 'Failed to load resource' not in e]
        ok(not real2, '재로딩 뒤 에러 0건', real2[:3])

        await ctx.close()
        await b.close()

    print('\n' + ('ALL PASS' if not FAIL else 'FAILED: ' + ' | '.join(FAIL)))
    return 0 if not FAIL else 1


if __name__ == '__main__':
    raise SystemExit(asyncio.run(main()))
