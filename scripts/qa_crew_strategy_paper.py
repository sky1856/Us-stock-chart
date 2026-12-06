#!/usr/bin/env python3
"""🧭 전략 체결 팀원 12장(레벨1 6 + 고레벨 6) 본편 회귀 검사 (quickjs · 실제 일봉 data.js)

    python3 scripts/qa_crew_strategy_paper.py [--quiet]

검사 범위
  A. 룰 단일 소스 — hq/js/hq_crew_short_paper.mjs · hq_crew_chart_legend.mjs 가 닷 커밋 그대로인지(SHA-256)
  B. 상점 카드 12장 — 레벨1 6인(단기 4 · 전설 2) + 고레벨 6인(단기 Lv.5 · 전설 Lv.7, base = 원 직종)
     · 정가·운용·일급 밸런스 · RECRUIT.enabled(정식 채용)
  C. 기간 키 — from/to 필수 · 배열 밖 기간 거부 · 같은 배열의 다른 기간은 다른 실행
  D. 실제 일봉 신호→다음 시가 체결 — 6인 × NVDA·AAPL·MSFT·QQQ, 계약 위반 0
  E. 실행 멱등 키 — 같은 실행 재시도는 원장 불변(duplicate:true) · 다른 옵션 재사용은 idempotency_conflict
  F. 단일 멱등 원장(localStorage) — 페이지를 새로 열어도 같은 실행은 다시 쌓이지 않는다
  G. QQQ 공통 등락 대체 지급 금지 — 엔진 소스에 시장 등락 토큰 0 · registerFallback 예외
  H. 본편 정산 가드 — personDayNet 0 · crewSettle = settleDay() 실체결만 · 채용 열림
  I. 하루 정산 — 실제 체결 매도 netPnl 합 · 관망일 $0 · 같은 거래일 중복 지급 없음 · 자본 그대로
  J. 일봉 스냅샷 — hq/ckq_market.js 의 CKQ_CREW_BARS(4종목 · 날짜 정렬 · asOf 일치)
"""
import json
import os
import re
import sys

import quickjs

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
HQ = os.path.join(ROOT, 'hq')
ENGINE = os.path.join(HQ, 'js', 'hq_crew_strategy_paper.js')
SHORT = os.path.join(HQ, 'js', 'hq_crew_short_paper.mjs')
LEGEND = os.path.join(HQ, 'js', 'hq_crew_chart_legend.mjs')
CREW_JS = os.path.join(HQ, 'js', 'hq_crew.js')
INDEX = os.path.join(HQ, 'index.html')
DATA = os.path.join(HERE, 'data.js')
MARKET_JS = os.path.join(HQ, 'ckq_market.js')
PANEL = os.path.join(HQ, 'js', 'hq_crew_paper_replay.mjs')

SHORT_SHA = '741ba3d6e6ff71448c9ea41952c72e60fa6e44bea9ba266ee4f370b200cf7e6b'
LEGEND_SHA = 'fb1cbf41fcbbd9e91362148fed4ed3970bca88da93268e4dbcb77b8c0f407683'

BASE_KEYS = ['sh_rebound', 'sh_breakout', 'sh_engulfing', 'sh_pullback', 'lg_turtle', 'lg_vcp']
HIGH_KEYS = ['hl_' + k for k in BASE_KEYS]

PASS, FAIL = [], []


def check(name, cond, detail=''):
    (PASS if cond else FAIL).append((name, detail))
    return cond


def read(p):
    with open(p, encoding='utf-8') as f:
        return f.read()


def mjs_to_classic(src):
    """ESM → quickjs 실행용. 원본 파일은 손대지 않는다(테스트 사본만)."""
    src = re.sub(r'^\s*export\s+(const|function|let|var)\s', r'\1 ', src, flags=re.M)
    return src


PRELUDE = r"""
globalThis.window = globalThis;
if (typeof Object.hasOwn !== 'function') {
  Object.hasOwn = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
}
globalThis.__store = globalThis.__store || {};
globalThis.localStorage = {
  getItem: function (k) { return Object.prototype.hasOwnProperty.call(globalThis.__store, k) ? globalThis.__store[k] : null; },
  setItem: function (k, v) { globalThis.__store[k] = String(v); },
  removeItem: function (k) { delete globalThis.__store[k]; }
};
"""


def new_ctx(seed=None):
    ctx = quickjs.Context()
    ctx.eval(PRELUDE)
    if seed:
        ctx.eval('globalThis.__store = %s;' % json.dumps(seed))
    return ctx


def load_rules(ctx):
    """두 룰 모듈을 **서로 다른 스코프**에 넣고 API 만 꺼낸다.
    두 모듈 모두 전역 `avg` 를 정의하지만 시그니처가 다르다(단기: avg(rows,i,p) · 전설: avg(rows,from,to,key)).
    브라우저에서는 각각 별도 ESM 모듈이라 충돌하지 않지만, 한 전역에 이어붙이면 단기 pullback 이
    조용히 0체결이 된다 — 이 검사가 그 사고를 재현·방지한다."""
    ctx.eval('var __short = (function(){\n' + mjs_to_classic(read(SHORT)) +
             '\nreturn { strategies: strategies, ruleVersion: ruleVersion, entrySignal: entrySignal, replay: replay }; })();')
    ctx.eval('var __legend = (function(){\n' + mjs_to_classic(read(LEGEND)) +
             '\nreturn { legendRules: legendRules, judge: judge, replayLegend: replayLegend }; })();')
    return {
        'shortVersion': ctx.eval('__short.ruleVersion'),
        'shortKeys': ctx.eval('Object.keys(__short.strategies).join(",")'),
        'legendKeys': ctx.eval('Object.keys(__legend.legendRules).join(",")'),
        'turtleVersion': ctx.eval('__legend.legendRules.turtle55.version'),
        'vcpVersion': ctx.eval('__legend.legendRules.vcp3.version'),
    }


def load_engine(ctx):
    ctx.eval(read(ENGINE))


def install(ctx):
    return ctx.eval("""
      JSON.stringify(window.CKQ_CREW_PAPER.install({ short: __short, legend: __legend }))
    """)


ROWS_JS = r"""
function rowsOfMarket(market, ticker) {
  var si = market.series[ticker];
  var out = [];
  for (var i = 0; i < si.c.length; i++) {
    var d = market.dates[si.off + i];
    out.push({ date: d, open: si.o[i], high: si.h[i], low: si.l[i], close: si.c[i], volume: si.v[i] });
  }
  return out;
}
"""


def main():
    quiet = '--quiet' in sys.argv
    for p in (ENGINE, SHORT, LEGEND, CREW_JS, INDEX, DATA, MARKET_JS):
        if not os.path.exists(p):
            print('FAIL 파일 없음: %s' % p)
            return 1
    import hashlib
    check('A1 룰 단일 소스 = 닷 단기 4룰 모듈 그대로(SHA-256)',
          hashlib.sha256(open(SHORT, 'rb').read()).hexdigest() == SHORT_SHA)
    check('A2 룰 단일 소스 = 닷 전설 2룰 모듈 그대로(SHA-256)',
          hashlib.sha256(open(LEGEND, 'rb').read()).hexdigest() == LEGEND_SHA)

    ctx = new_ctx()
    info = load_rules(ctx)
    check('A3 단기 룰 모듈 버전 = crew-short-daily-v1', info['shortVersion'] == 'crew-short-daily-v1', info['shortVersion'])
    check('A4 단기 4전략 = rebound·breakout·engulfing·pullback',
          info['shortKeys'] == 'rebound,breakout,engulfing,pullback', info['shortKeys'])
    check('A5 전설 2룰 = turtle55·vcp3', info['legendKeys'] == 'turtle55,vcp3', info['legendKeys'])
    check('A6 전설 룰 버전 = 터틀 55-20 / VCP 3단 수축',
          info['turtleVersion'] == 'turtle-style-long-55-20-v1' and info['vcpVersion'] == 'vcp-inspired-long-3-stage-v1')

    load_engine(ctx)
    roster = json.loads(ctx.eval('JSON.stringify(window.CKQ_CREW_PAPER.roster())'))
    keys = [r['k'] for r in roster]
    check('B1 상점 카드 = 레벨1 6인 + 고레벨 6인(12장)', keys == BASE_KEYS + HIGH_KEYS, ','.join(keys))
    check('B2 12장 모두 strategy:true (실체결 정산 대상)', all(r.get('strategy') is True for r in roster))
    check('B3 레벨1 6인 = grade 없음(Lv.1) · 팀원당 전략 1개 고정 + 규칙 버전', all(
        (not r.get('grade')) and r.get('strategyKey') and r.get('ruleVersion')
        for r in roster[:6]))
    highs = roster[6:]
    check('B4 고레벨 6인 = 단기 Lv.5 · 전설 Lv.7 (회장님 #42808)',
          [r.get('grade') for r in highs] == [5, 5, 5, 5, 7, 7],
          ','.join(str(r.get('grade')) for r in highs))
    check('B5 고레벨 6인 = base 가 각 원 직종(사진·성향·전략 엔진 그대로)',
          [r.get('base') for r in highs] == BASE_KEYS, ','.join(str(r.get('base')) for r in highs))
    check('B6 고레벨 고용가 = 원가 ×3.2(Lv.5) · ×5.0(Lv.7)',
          [r['price'] for r in highs] == [4160, 4640, 4000, 5120, 12000, 13000],
          ','.join(str(r['price']) for r in highs))
    check('B7 레벨1 고용가 = 1,200~2,700(기존 중급~상급 사이)',
          all(1200 <= r['price'] <= 2700 for r in roster[:6]),
          ','.join(str(r['price']) for r in roster[:6]))
    check('B8 운용·일급 = 기존 팀원 밸런스 범위(운용 44,000~104,000 · pay 32~72)',
          all(44000 <= r['alloc'] <= 104000 and 32 <= r['pay'] <= 72 for r in roster[:6]))
    rec = json.loads(ctx.eval('JSON.stringify(window.CKQ_CREW_PAPER.RECRUIT)'))
    check('B9 채용 잠금 해제 = RECRUIT.enabled · listedInShop', rec.get('enabled') is True and rec.get('listedInShop') is True,
          json.dumps(rec, ensure_ascii=False))
    rb = json.loads(ctx.eval("JSON.stringify(window.CKQ_CREW_PAPER.recruitBlocked('hl_lg_vcp'))"))
    check('B10 고레벨 카드도 채용 가능(canRecruit:true)', rb.get('canRecruit') is True, json.dumps(rb, ensure_ascii=False))

    # 3) 규칙 주입 거부 — 버전·사유가 어긋나면 열지 않는다
    bad = json.loads(ctx.eval("""
      JSON.stringify(window.CKQ_CREW_PAPER.install({
        short: { strategies: {rebound:{reason:'x'},breakout:{reason:'x'},engulfing:{reason:'x'},pullback:{reason:'x'}},
                 ruleVersion: 'crew-short-daily-v9', entrySignal: function(){}, replay: function(){} },
        legend: { legendRules: { turtle55: {version:'v9', minBars:1, usesVolume:false}, vcp3: {version:'v9', minBars:1, usesVolume:true} },
                  judge: function(){}, replayLegend: function(){} }
      }))
    """))
    check('B11 규칙 버전이 다르면 install 거부(안전측 비활성)', bad.get('ok') is False and bad.get('problems'))
    ok = json.loads(install(ctx))
    check('B12 닷 원본 모듈을 그대로 넣으면 install 성공', ok.get('ok') is True, json.dumps(ok, ensure_ascii=False)[:200])
    check('B13 install 뒤 rulesReady = true', ctx.eval('window.CKQ_CREW_PAPER.rulesReady()') is True)

    # C) 기간 키
    ctx.eval(ROWS_JS)
    ctx.eval('var M = ' + read(DATA).split('window.MARKET=', 1)[1].rstrip().rstrip(';') + ';')
    ctx.eval('var nvda = rowsOfMarket(M, "NVDA"); var aapl = rowsOfMarket(M, "AAPL"); var msft = rowsOfMarket(M, "MSFT"); var qqq = rowsOfMarket(M, "QQQ");')
    bars = ctx.eval('nvda.length')
    check('C1 실데이터 로드 = NVDA %d봉' % bars, bars > 1000, str(bars))

    def eng(js):
        return json.loads(ctx.eval('JSON.stringify((function(){try{return %s}catch(e){return {error:String(e&&e.message||e)}}})())' % js))

    r = eng("window.CKQ_CREW_PAPER.makePeriodKey({from:'2024-01-02',to:'2025-12-31'})")
    check('C2 기간 키 = period:from..to', r.get('key') == 'period:2024-01-02..2025-12-31', str(r))
    r = eng("window.CKQ_CREW_PAPER.makePeriodKey({from:'2024-01-02'})")
    check('C3 from/to 없으면 period_required', 'period_required' in str(r.get('error')), str(r))
    r = eng("window.CKQ_CREW_PAPER.makePeriodKey({from:'2025-01-05',to:'2020-01-01'})")
    check('C4 from>to 는 period_invalid', 'period_invalid' in str(r.get('error')), str(r))
    r = eng("window.CKQ_CREW_PAPER.periodBounds(nvda, {from:'2019-01-02', to:'2025-12-31'})")
    check('C5 배열 밖 기간은 period_out_of_range', 'period_out_of_range' in str(r.get('error')), str(r))

    # D) 실제 일봉 신호 → 다음 시가 체결
    universe = {'NVDA': 'nvda', 'AAPL': 'aapl', 'MSFT': 'msft', 'QQQ': 'qqq'}
    period = "{from:'2024-01-02',to:'2025-12-31'}"
    runs, totals, viol = 0, {}, []
    for crew in BASE_KEYS:
        for tk, var in universe.items():
            js = ("window.CKQ_CREW_PAPER.run('%s','%s',%s,{from:'2024-01-02',to:'2025-12-31',idempotencyKey:'qa-%s-%s'})"
                  % (crew, tk, var, crew, tk))
            res = eng(js)
            if 'error' in res:
                viol.append('%s/%s %s' % (crew, tk, res['error']))
                continue
            runs += 1
            t = res['totals']
            totals[crew] = totals.get(crew, 0) + t['fills']
            for f in res['fills']:
                if not (f['decisionDate'] < f['fillDate']):
                    viol.append('%s/%s fill not after decision' % (crew, tk))
                if f['fillBar'] != f['decisionBar'] + 1:
                    viol.append('%s/%s fill is not next bar' % (crew, tk))
                if res['crewKey'].startswith('sh_') and f['side'] == 'sell':
                    if not (1 <= (f['holdingSessions'] or 0) <= 3):
                        viol.append('%s/%s holding=%s' % (crew, tk, f['holdingSessions']))
    check('D1 6인 × 4종목 24회 재생 · 계약 위반 0', runs == 24 and not viol, '; '.join(viol)[:300])
    check('D2 6인 모두 실제 체결 발생', all(totals.get(k, 0) > 0 for k in BASE_KEYS), json.dumps(totals, ensure_ascii=False))
    check('D3 단기 4인 체결에 보유 1~3거래일 표기', all(totals.get(k, 0) > 0 for k in BASE_KEYS[:4]))
    # 고레벨(hl_*)도 base 의 전략 엔진으로 같은 체결이 나오는지
    hl_fill = 0
    for hk in ('hl_sh_engulfing', 'hl_lg_turtle'):
        res = eng("window.CKQ_CREW_PAPER.run('%s','NVDA',nvda,{from:'2024-01-02',to:'2025-12-31',idempotencyKey:'qa-%s'})" % (hk, hk))
        hl_fill += (res.get('totals') or {}).get('fills', 0)
    check('D4 고레벨 카드도 원 직종 전략 엔진으로 체결', hl_fill > 0, str(hl_fill))

    # E) 실행 멱등 키
    before = eng("window.CKQ_CREW_PAPER.ledgerSummary().totals")
    again = eng("window.CKQ_CREW_PAPER.run('sh_pullback','NVDA',nvda,{from:'2024-01-02',to:'2025-12-31',idempotencyKey:'qa-sh_pullback-NVDA'})")
    after = eng("window.CKQ_CREW_PAPER.ledgerSummary().totals")
    check('E1 같은 실행 재시도 = duplicate:true · ledgerApplied:false',
          again.get('duplicate') is True and again.get('ledgerApplied') is False, str(again.get('duplicate')))
    check('E2 재시도 뒤 원장 불변(체결 수·손익 합)', before == after, '%s → %s' % (before, after))
    r = eng("window.CKQ_CREW_PAPER.run('sh_pullback','NVDA',nvda,{from:'2024-01-02',to:'2025-12-31',idempotencyKey:'qa-sh_pullback-NVDA',fee:0.001})")
    check('E3 같은 키·다른 옵션 = idempotency_conflict', 'idempotency_conflict' in str(r.get('error')), str(r)[:160])
    r = eng("window.CKQ_CREW_PAPER.run('sh_pullback','NVDA',nvda,{from:'2024-01-03',to:'2025-12-31',idempotencyKey:'qa-sh_pullback-NVDA'})")
    check('E4 같은 키·다른 기간 = 별도 실행 기록(원장 분리 · 조용히 합치지 않음)',
          'error' not in r and r.get('period', {}).get('from') == '2024-01-03'
          and r.get('executionKey', '').find('period:2024-01-03..2025-12-31') > 0, str(r)[:160])
    p1 = eng("window.CKQ_CREW_PAPER.run('sh_rebound','AAPL',aapl,{from:'2024-01-02',to:'2025-12-31',idempotencyKey:'p1'})")
    p2 = eng("window.CKQ_CREW_PAPER.run('sh_rebound','AAPL',aapl,{from:'2024-06-03',to:'2025-12-31',idempotencyKey:'p2'})")
    check('E5 같은 배열·다른 기간 = 서로 다른 period 키로 분리 기록',
          p1.get('period', {}).get('key') != p2.get('period', {}).get('key')
          and p1.get('executionKey') != p2.get('executionKey'), str(p1.get('period')) + ' / ' + str(p2.get('period')))

    # F) localStorage 단일 멱등 원장 — 페이지를 다시 열어도 같은 실행은 다시 쌓이지 않는다
    before = eng("window.CKQ_CREW_PAPER.ledgerSummary().totals")
    store = json.loads(ctx.eval('JSON.stringify(globalThis.__store)'))
    check('F1 원장이 localStorage 단일 키에 저장', 'ckq.crew.paper.ledger.v1' in store)
    ctx2 = new_ctx(seed=store)
    load_rules(ctx2)
    load_engine(ctx2)
    install(ctx2)
    ctx2.eval(ROWS_JS)
    ctx2.eval('var M2 = ' + read(DATA).split('window.MARKET=', 1)[1].rstrip().rstrip(';') + ';')
    ctx2.eval('var nvda2 = rowsOfMarket(M2, "NVDA");')
    summary2 = json.loads(ctx2.eval('JSON.stringify(window.CKQ_CREW_PAPER.ledgerSummary().totals)'))
    replay2 = json.loads(ctx2.eval("""
      JSON.stringify((function(){try{return window.CKQ_CREW_PAPER.run('sh_pullback','NVDA',nvda2,{from:'2024-01-02',to:'2025-12-31',idempotencyKey:'qa-sh_pullback-NVDA'})}catch(e){return {error:String(e&&e.message||e)}}})())
    """))
    check('F2 새 페이지에서도 원장 합계 유지', summary2 == before, '%s vs %s' % (summary2, before))
    check('F3 새 페이지에서 같은 실행 = duplicate:true(재지급 없음)', replay2.get('duplicate') is True, str(replay2)[:160])

    # G) QQQ 공통 등락 대체 지급 금지
    r = eng("window.CKQ_CREW_PAPER.registerFallback(function(){})")
    check('G1 registerFallback 은 qqq_fallback_forbidden 예외', 'qqq_fallback_forbidden' in str(r.get('error')), str(r)[:160])
    src = read(ENGINE)
    toks = [t for t in ('marketChg', 'CKQ_MARKET', 'CKQ_WALL', 'qqq.chg', 'W.qqq') if t in src]
    check('G2 엔진 소스에 QQQ 공통 등락 토큰 0', not toks, ','.join(toks))
    check('G3 정산 계약 = realized_fills_of_bar · 관망일 0 · 게임버프 금지',
          "'realized_fills_of_bar'" in src and 'idleDay: 0' in src and "gameBuff: 'forbidden'" in src)

    # H) 본편 정산 가드
    js = read(CREW_JS)

    def body(name):
        m = re.search(r'function %s\(([^)]*)\)\s*\{' % name, js)
        if not m:
            return ''
        i = m.end()
        depth = 1
        while i < len(js) and depth:
            if js[i] == '{':
                depth += 1
            elif js[i] == '}':
                depth -= 1
            i += 1
        return js[m.end():i]

    pdn = body('personDayNet')
    check('H1 personDayNet = 전략 팀원이면 시장 계산 전에 0 반환',
          'crewPayoutBlocked(p.role)) return 0' in pdn and pdn.index('crewPayoutBlocked') < pdn.index('personDay('), pdn[:120])
    st = body('crewSettle')
    check('H2 crewSettle = 전략 팀원은 settleDay() 실체결만 정산(QQQ 경로 없음)',
          'crewStrategySettle(p)' in st and 'rec.duplicate' in st and 'hqNum(rec.realized)' in st, st[:200])
    pt = body('crewPayToday')
    check('H3 crewPayToday = 전략 팀원도 같은 급여식(시장 배율 없음)',
          'strategyPayMul' in pt and 'strategyPnlOf' in pt, pt[:160])
    cb = body('crewBuy')
    check('H4 crewBuy = 채용 잠금 없음(대표·회사 조건만)', 'if (c.paper)' not in cb and 'hqCan(\'crew\')' in cb, cb[:160])
    check('H5 상점 카드 = 기본·전략·고레벨이 같은 함수(crewCardHTML)로 data-crewbuy 렌더',
          'function crewCardHTML(c, owner, bal)' in js and 'data-crewbuy=' in js
          and '!c.grade && !c.strategy' in js and 'c.strategy && !c.grade' in js and '!!c.grade' in js)
    check('H6 옛 paper 잠금 흔적 없음', '.paper' not in re.sub(r'apex\.paper|paperRosterFree', '', js))
    idx = read(INDEX)
    check('H7 hq/index.html = 엔진·룰 모듈 로드 · 12개월 모의 패널 제거',
          'js/hq_crew_strategy_paper.js' in idx and 'hq_crew_short_paper.mjs' in idx
          and 'hq_crew_chart_legend.mjs' in idx and 'hq_crew_paper_replay.mjs' not in idx
          and 'data-crew-paper-replay' not in idx and '12개월' not in idx)
    check('H8 12개월 패널 파일 삭제', not os.path.exists(PANEL))

    # I) 하루 정산 — 실제 체결 매도 netPnl 합 · 관망일 0 · 중복 없음
    #   결정적 합성 일봉(3봉 = 음봉 → 장악형 양봉 → 음봉)으로 '마지막 봉에 매도 체결'을 만든다.
    ctx.eval("""
      function synthBars(n) {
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
      }
      function setBars(rows) {
        var o = [], h = [], l = [], c = [], v = [];
        rows.forEach(function (r) { o.push(r.open); h.push(r.high); l.push(r.low); c.push(r.close); v.push(r.volume); });
        globalThis.CKQ_CREW_BARS = { asOf: rows[rows.length - 1].date,
          dates: rows.map(function (r) { return r.date; }), symbols: { SYN: { o: o, h: h, l: l, c: c, v: v } } };
      }
    """)
    # 마지막 봉이 '매도 체결일'이 되는 봉 수를 찾는다
    pick = None
    for nb in range(24, 70):
        ctx.eval('setBars(synthBars(%d));' % nb)
        out = eng("window.CKQ_CREW_PAPER.compute(window.CKQ_CREW_PAPER.crewByKey('sh_engulfing'),'SYN',"
                  "window.CKQ_CREW_PAPER.rowsOfBars(globalThis.CKQ_CREW_BARS,'SYN'),"
                  "{from:globalThis.CKQ_CREW_BARS.dates[0],to:globalThis.CKQ_CREW_BARS.asOf,capital:44000})")
        fills = out.get('fills') or []
        lastday = ctx.eval("globalThis.CKQ_CREW_BARS.asOf")
        if fills and fills[-1]['side'] == 'sell' and fills[-1]['fillDate'] == lastday:
            pick = (nb, out, fills[-1])
            break
    check('I1 합성 일봉에서 마지막 봉 = 실제 매도 체결일', pick is not None)
    if pick:
        nb, out, last = pick
        s1 = eng("window.CKQ_CREW_PAPER.settleDay('p1','sh_engulfing',{capital:44000,symbols:['SYN'],barDate:%s})"
                 % json.dumps(last['fillDate']))
        check('I2 정산 = 그 거래일 매도 실현손익(netPnl) 그대로',
              abs((s1.get('realized') or 0) - round(last['netPnl'], 2)) < 0.011,
              '%s vs %s (%s)' % (s1.get('realized'), last['netPnl'], last['fillDate']))
        check('I3 정산 기록 = 거래일·체결 수·자본·룰 버전 명시',
              s1.get('barDate') == last['fillDate'] and s1.get('fillsCount') == 1
              and s1.get('capital') == 44000 and s1.get('sourceHash') == SHORT_SHA,
              json.dumps(s1, ensure_ascii=False)[:220])
        s2 = eng("window.CKQ_CREW_PAPER.settleDay('p1','sh_engulfing',{capital:44000,symbols:['SYN'],barDate:%s})"
                 % json.dumps(last['fillDate']))
        check('I4 같은 거래일 재정산 = duplicate:true(두 번 지급 없음)',
              s2.get('duplicate') is True and s2.get('realized') == s1.get('realized'), str(s2.get('duplicate')))
        prev = eng("window.CKQ_CREW_PAPER.dayRecord('p1','sh_engulfing')")
        check('I5 dayRecord = 그 사람·전략의 마지막 정산 기록',
              bool(prev) and prev.get('barDate') == last['fillDate'], str(prev and prev.get('barDate')))
        # 자본을 바꾸면 손익도 자본 비례 — 임의 배율 없음
        s4 = eng("window.CKQ_CREW_PAPER.settleDay('p2','sh_engulfing',{capital:88000,symbols:['SYN'],barDate:%s})"
                 % json.dumps(last['fillDate']))
        ratio = (s4.get('realized') or 0) / (s1.get('realized') or 1) if (s1.get('realized') or 0) else 0
        check('I6 자본 2배 = 손익도 2배(자본을 그대로 엔진에 넣는다)', 1.9 <= ratio <= 2.1, '%.3f' % ratio)
    # 관망일 = 0 — 마지막 봉에 매도 체결이 없는 구성
    idle_ok = None
    for nb in range(24, 70):
        ctx.eval('setBars(synthBars(%d));' % nb)
        out = eng("window.CKQ_CREW_PAPER.compute(window.CKQ_CREW_PAPER.crewByKey('sh_engulfing'),'SYN',"
                  "window.CKQ_CREW_PAPER.rowsOfBars(globalThis.CKQ_CREW_BARS,'SYN'),"
                  "{from:globalThis.CKQ_CREW_BARS.dates[0],to:globalThis.CKQ_CREW_BARS.asOf,capital:44000})")
        fills = out.get('fills') or []
        lastday = ctx.eval("globalThis.CKQ_CREW_BARS.asOf")
        if not [f for f in fills if f['side'] == 'sell' and f['fillDate'] == lastday]:
            idle_ok = lastday
            break
    check('I7 마지막 봉에 매도 체결이 없는 관망일 구성 확보', idle_ok is not None, str(idle_ok))
    if idle_ok:
        s3 = eng("window.CKQ_CREW_PAPER.settleDay('p3','sh_engulfing',{capital:44000,symbols:['SYN'],barDate:%s})"
                 % json.dumps(idle_ok))
        check('I8 관망일 정산 = $0 · 지급 체결 0', s3.get('realized') == 0 and s3.get('idle') is True
              and s3.get('fillsCount') == 0, '%s %s' % (idle_ok, s3.get('realized')))
    dp = eng("window.CKQ_CREW_PAPER.dailyPnl('sh_engulfing')")
    check('I9 dailyPnl = strategy_fills · payable · QQQ 대체 없음',
          dp.get('status') == 'strategy_fills' and dp.get('payable') is True and dp.get('qqqFallbackUsed') is False
          and dp.get('marketContextRead') is False, json.dumps(dp, ensure_ascii=False))
    ds = eng("window.CKQ_CREW_PAPER.daysSummary()")
    check('I10 정산 기록 = localStorage 단일 키(거래일 멱등)',
          ds.get('storage') == 'localStorage' and ds.get('totals', {}).get('records', 0) >= 3
          and 'ckq.crew.strategy.days.v1' in json.loads(ctx.eval('JSON.stringify(globalThis.__store)')),
          json.dumps(ds.get('totals')))

    # J) 일봉 스냅샷
    mkt = read(MARKET_JS)
    m = re.search(r'window\.CKQ_CREW_BARS = (\{.*?\});\n', mkt, re.S)
    check('J1 hq/ckq_market.js 에 CKQ_CREW_BARS 존재', bool(m))
    if m:
        barsd = json.loads(m.group(1))
        check('J2 일봉 스냅샷 = AAPL·MSFT·NVDA·QQQ 4종목 · 300봉 · asOf 일치',
              sorted(barsd['symbols'].keys()) == ['AAPL', 'MSFT', 'NVDA', 'QQQ']
              and len(barsd['dates']) == 300
              and all(len(v['c']) == 300 for v in barsd['symbols'].values())
              and barsd['asOf'] == barsd['dates'][-1],
              '%s · %s · %s' % (sorted(barsd['symbols'].keys()), len(barsd['dates']), barsd.get('asOf')))
        ok_bar = True
        for t, v in barsd['symbols'].items():
            for i in range(300):
                if not (v['h'][i] >= max(v['o'][i], v['c'][i]) and v['l'][i] <= min(v['o'][i], v['c'][i]) and v['c'][i] > 0):
                    ok_bar = False
                    break
        check('J3 일봉 = 고가/저가/종가 정합(임의 시세 아님)', ok_bar)
        check('J4 asOf = CKQ_MARKET.asOf(같은 기준일)',
              ('"asOf":"%s"' % barsd['asOf']) in mkt, barsd.get('asOf'))

    if not quiet:
        for n, d in PASS:
            print('  ok   %s' % n)
    for n, d in FAIL:
        print('  FAIL %s%s' % (n, ('  — ' + d) if d else ''))
    print('qa_crew_strategy_paper: %d pass · %d fail' % (len(PASS), len(FAIL)))
    return 1 if FAIL else 0


if __name__ == '__main__':
    sys.exit(main())
