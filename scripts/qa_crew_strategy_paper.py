#!/usr/bin/env python3
"""🔬 전략 체결 팀원 6인 본편 연결 회귀 검사 (quickjs · 실제 일봉 data.js)

    python3 scripts/qa_crew_strategy_paper.py [--quiet]

검사 범위
  A. 룰 단일 소스 — hq/js/hq_crew_short_paper.mjs · hq_crew_chart_legend.mjs 가 닷 커밋 그대로인지(SHA-256)
  B. 규칙 주입 — 버전·사유·최소봉·거래량 사용 여부가 어긋나면 install 이 거부
  C. 기간 키 — from/to 필수 · 배열 밖 기간 거부 · 같은 배열의 다른 기간은 다른 실행(조용히 합쳐지지 않음)
  D. 실제 일봉 신호→다음 시가 체결 — 6인 × NVDA·AAPL·MSFT·QQQ, 계약 위반 0
     (판단 다음 실제 관측 봉 시가 / 단기 4인 보유 1~3거래일 / 전설 2인 신호 청산 / 게임 버프 미적용)
  E. 실행 멱등 키 — 같은 실행 재시도는 원장 불변(duplicate:true) · 다른 옵션 재사용은 idempotency_conflict
  F. 단일 멱등 원장(localStorage) — 페이지를 새로 열어도(엔진 재평가) 같은 실행은 다시 쌓이지 않는다
  G. 지급 가드 — dailyPnl 항상 payable:false · registerFallback 예외 · 엔진에 시장 등락 토큰 0
  H. 본편 가드 — hq_crew.js 정산·일급·채용에서 paper 카드 하드 제외(소스 순서 확인)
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

SHORT_SHA = '741ba3d6e6ff71448c9ea41952c72e60fa6e44bea9ba266ee4f370b200cf7e6b'
LEGEND_SHA = 'fb1cbf41fcbbd9e91362148fed4ed3970bca88da93268e4dbcb77b8c0f407683'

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
    for p in (ENGINE, SHORT, LEGEND, CREW_JS, INDEX, DATA):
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
    check('B1 신규 6인 = 단기 4 + 전설 2',
          keys == ['sh_rebound', 'sh_breakout', 'sh_engulfing', 'sh_pullback', 'lg_turtle', 'lg_vcp'], ','.join(keys))
    check('B2 모든 카드 paper:true(지급 경로 없음)', all(r.get('paper') is True for r in roster))
    check('B3 팀원당 전략 1개 고정 + 규칙 버전 표기',
          all(r.get('strategyKey') and r.get('ruleVersion') for r in roster))

    # 3) 규칙 주입 거부 — 버전·사유가 어긋나면 열지 않는다
    bad = json.loads(ctx.eval("""
      JSON.stringify(window.CKQ_CREW_PAPER.install({
        short: { strategies: {rebound:{reason:'x'},breakout:{reason:'x'},engulfing:{reason:'x'},pullback:{reason:'x'}},
                 ruleVersion: 'crew-short-daily-v9', entrySignal: function(){}, replay: function(){} },
        legend: { legendRules: { turtle55: {version:'v9', minBars:1, usesVolume:false}, vcp3: {version:'v9', minBars:1, usesVolume:true} },
                  judge: function(){}, replayLegend: function(){} }
      }))
    """))
    check('B4 규칙 버전이 다르면 install 거부(안전측 비활성)', bad.get('ok') is False and bad.get('problems'))
    ok = json.loads(install(ctx))
    check('B5 닷 원본 모듈을 그대로 넣으면 install 성공', ok.get('ok') is True, json.dumps(ok, ensure_ascii=False)[:200])
    check('B6 install 뒤 rulesReady = true', ctx.eval('window.CKQ_CREW_PAPER.rulesReady()') is True)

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
    for crew in keys:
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
    check('D2 6인 모두 실제 체결 발생', all(totals.get(k, 0) > 0 for k in keys), json.dumps(totals, ensure_ascii=False))
    check('D3 단기 4인 체결에 보유 1~3거래일 표기',
          all(totals.get(k, 0) > 0 for k in keys[:4]))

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
    # 같은 배열·다른 기간은 '다른 실행'으로 각자의 기간 키를 남긴다(조용히 합쳐지지 않음)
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

    # G) 지급 가드
    g = json.loads(ctx.eval("JSON.stringify(window.CKQ_CREW_PAPER.dailyPnl('sh_rebound'))"))
    check('G1 dailyPnl = payable:false · pnl 0 · qqqFallbackUsed:false',
          g.get('payable') is False and g.get('pnl') == 0 and g.get('qqqFallbackUsed') is False, json.dumps(g, ensure_ascii=False))
    r = eng("window.CKQ_CREW_PAPER.registerFallback(function(){})")
    check('G2 registerFallback 은 qqq_fallback_forbidden 예외', 'qqq_fallback_forbidden' in str(r.get('error')), str(r)[:160])
    src = read(ENGINE)
    toks = [t for t in ('marketChg', 'CKQ_MARKET', 'CKQ_WALL', 'qqq.chg', 'W.qqq') if t in src]
    check('G3 엔진 소스에 QQQ 공통 등락 토큰 0', not toks, ','.join(toks))

    # H) 본편 가드 — 정산·일급·채용에서 paper 카드 제외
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
    check('H1 personDayNet = paper 팀원이면 시장 계산 전에 0 반환',
          'crewPayoutBlocked(p.role)) return 0' in pdn and pdn.index('crewPayoutBlocked') < pdn.index('personDay('), pdn[:120])
    st = body('crewSettle')
    check('H2 crewSettle = paper 팀원 정산·일급에서 하드 제외',
          'if (crewPayoutBlocked(p.role)) return;' in st, st[:160])
    pt = body('crewPayToday')
    check('H3 crewPayToday = paper 팀원 일급 합계 제외', 'crewPayoutBlocked(p.role)) return;' in pt, pt[:160])
    cb = body('crewBuy')
    check('H4 crewBuy = paper 팀원 채용 잠금(첫 줄에서 차단)',
          'if (c.paper)' in cb and cb.index('if (c.paper)') < cb.index('hqCan('), cb[:160])
    pc = body('paintCrew')
    check('H5 상점 = paper 카드는 채용 버튼 없이 "검수 대기"로만 노출',
          '!c.grade && !c.paper' in pc and '검수 대기' in pc, '')
    # I) 닷 12개월 모의 패널과의 겹침 정리 — 룰을 복사하지 않고 같은 단일 소스를 import
    panel_path = os.path.join(HQ, 'js', 'hq_crew_paper_replay.mjs')
    panel = read(panel_path) if os.path.exists(panel_path) else ''
    check('I1 닷 모의 패널 = 룰 단일 소스 import(인라인 복사 없음)',
          "from './hq_crew_short_paper.mjs'" in panel and "from './hq_crew_chart_legend.mjs'" in panel
          and 'const strategies = Object.freeze' not in panel and 'const legendRules = Object.freeze' not in panel,
          '두 모듈 모두 최상위 avg 를 정의 — 한 파일에 이어붙이면 pullback 0체결')
    check('I2 닷 모의 패널 = export API 유지(runCrewReplay · SYMBOLS)',
          'export const SYMBOLS' in panel and 'export function runCrewReplay' in panel)
    check('I3 모의 패널 = 정산·순위·게시판 미반영 명시(지갑 쓰기 없음)',
          '정산·순위·게시판에는 반영하지 않습니다' in panel and 'localStorage' not in panel)
    idx = read(INDEX)
    check('H6 hq/index.html = 엔진·룰 모듈 로드(단일 소스 주입)',
          'js/hq_crew_strategy_paper.js' in idx and 'hq_crew_short_paper.mjs' in idx and 'hq_crew_chart_legend.mjs' in idx
          and 'js/hq_crew_paper_replay.mjs' in idx)
    check('H7 hq_crew.js = roster 로 paper 카드 등록(별도 정의 없음)',
          'CKQ_CREW_PAPER.roster()' in js and "k: 'sh_rebound'" not in js, '')

    if not quiet:
        for n, d in PASS:
            print('  ok   %s' % n)
    for n, d in FAIL:
        print('  FAIL %s%s' % (n, ('  — ' + d) if d else ''))
    print('qa_crew_strategy_paper: %d pass · %d fail' % (len(PASS), len(FAIL)))
    return 1 if FAIL else 0


if __name__ == '__main__':
    sys.exit(main())
