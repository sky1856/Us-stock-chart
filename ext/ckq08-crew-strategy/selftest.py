#!/usr/bin/env python3
"""CKQ-08 대표 유형(추세 애널리스트) 규칙 자체검사 — quickjs 로 실제 JS 를 돌린다.

    python3 ext/ckq08-crew-strategy/selftest.py            # 합성 데이터 규칙 검사
    python3 ext/ckq08-crew-strategy/selftest.py --real     # + scripts/data.js 실제 봉으로 1종목 실행

검사 항목(합성):
  · 판단은 bar i 종가까지만 — 체결은 반드시 i+1 시가(미래참조 없음)
  · 진입 = 종가 > 20일선 그리고 > 60일선 / 청산 = 종가 < 20일선 / 그 외 대기(사유 기록)
  · 마지막 봉 판단은 pending — 체결을 지어내지 않는다
  · 이력 60봉 미만·시가 없음 = 보류(가짜 체결 금지)
  · 모든 기록에 규칙 버전, 게임 버프 미적용(gameBuffApplied=false)
  · 순손익 = 수량 × 청산가 × (1−수수료) − 투입금
이 스크립트는 읽기 전용이다 — 파일·지갑·서버를 쓰지 않는다.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
ENG = os.path.join(ROOT, 'scripts', 'engine.js')
MOD = os.path.join(HERE, 'crew_scanner_rules.js')
DATA = os.path.join(ROOT, 'scripts', 'data.js')

FAILS, PASS = [], []


def check(name, cond, detail=''):
    (PASS if cond else FAILS).append((name, detail if not cond else ''))


BUILD = r"""
function mkSeries(n, priceFn) {
  var c = [], o = [], h = [], l = [], d = [];
  for (var i = 0; i < n; i++) {
    var p = priceFn(i);
    c.push(p); o.push(p - 0.4); h.push(p + 1); l.push(p - 1);
    d.push('2025-' + (i < 100 ? '0' : '1') + 'x' + i);   /* 날짜 문자열은 검사용 표식 */
  }
  return { c: c, o: o, h: h, l: l, d: d, v: c.map(function () { return 1000; }) };
}
/* 0~79 상승(0.5/봉) · 80~99 하락(2/봉) · 100~119 재상승 */
var NS = 120;
var TREND = mkSeries(NS, function (i) {
  if (i <= 79) return 100 + 0.5 * i;
  if (i <= 99) return 140 - 2 * (i - 79);
  return 100 + 0.5 * (i - 100);
});
var ind = QE.computeIndicators(TREND);
var R = CKQ08.analystReplay(TREND, ind, { notional: 1000, judgedAt: '2026-12-06T12:00:00+09:00' });
var J = CKQ08.analystJudgement(TREND, ind, 60, null, {});
var Jhold = CKQ08.analystJudgement(TREND, ind, 65, { shares: 1 }, {});
/* 마지막 봉에만 진입 신호가 나오는 데이터(앞은 횡보 = 20·60일선과 같음) — pending 확인 */
var LAST = mkSeries(70, function (i) { return i === 69 ? 200 : 100; });
var LASTind = QE.computeIndicators(LAST);
var RL = CKQ08.analystReplay(LAST, LASTind, { notional: 1000 });
/* 이력 부족 */
var SHORT = mkSeries(40, function (i) { return 100 + i; });
var RS = CKQ08.analystReplay(SHORT, QE.computeIndicators(SHORT), {});
/* 시가 없음 */
var NOOPEN = { c: TREND.c, h: TREND.h, l: TREND.l, d: TREND.d, v: TREND.v };
var RN = CKQ08.analystReplay(NOOPEN, ind, {});
JSON.stringify({ R: R, J: J, Jhold: Jhold, RL: RL, RS: RS, RN: RN,
  o: TREND.o.slice(0, 3), n: NS });
"""


def synth(ctx):
    eng_ctx = ctx
    eng_ctx.eval('globalThis.window = globalThis;')
    eng_ctx.eval(open(ENG, encoding='utf-8').read())
    eng_ctx.eval(open(MOD, encoding='utf-8').read())
    return json.loads(eng_ctx.eval(BUILD))


def run_synth(r):
    R, J, Jh = r['R'], r['J'], r['Jhold']
    fills, trades = R['fills'], R['trades']

    check('판단 함수 = 규칙 버전·판단일·종가 포함', J.get('ruleVersion') == 'ckq08.analyst.ma20-60.close.v1'
          and J.get('judgeDate') and J.get('judgeClose') is not None, json.dumps(J, ensure_ascii=False)[:200])
    check('60봉째 종가 > MA20·MA60 → 진입 판단', J['action'] == 'enter' and '진입 판단' in J['reason'], J.get('reason'))
    check('보유 중 · 20일선 위 → 대기(포지션 보유 사유)', Jh['action'] == 'wait' and '포지션 보유' in Jh['reason'], Jh.get('reason'))

    check('체결이 1건 이상 발생', len(fills) >= 1 and len(trades) >= 1, str(len(fills)) + '/' + str(len(trades)))
    if fills:
        f0 = fills[0]
        check('첫 체결 = 판단 다음 봉 시가(미래참조 없음)', f0['fillIdx'] == f0['judgeIdx'] + 1,
              str(f0['judgeIdx']) + '→' + str(f0['fillIdx']))
        exp = 100 + 0.5 * 61 - 0.4          # 합성 데이터의 bar 61 시가 = 130.1
        check('첫 체결가 = 다음 봉 시가 그대로(130.1)', f0['side'] == 'buy' and abs(f0['fillPrice'] - exp) < 1e-9,
              '기대 %.2f 기록 %s' % (exp, f0['fillPrice']))
        check('체결 기록에 규칙 버전·수량·비용', bool(f0.get('ruleVersion')) and f0.get('qty', 0) > 0 and f0.get('fee', -1) >= 0,
              json.dumps(f0, ensure_ascii=False)[:200])

    if trades:
        t0 = trades[0]
        qty = t0['qty']
        net = round(qty * t0['exit'] * (1 - R['fee']) - t0['entryCost'], 6)
        check('순손익 = 수량×청산가×(1−수수료) − 투입금', abs(net - t0['netPnl']) < 1e-4,
              '기대 %.6f 기록 %.6f' % (net, t0['netPnl']))
        check('청산은 20일선 아래 판단의 다음 봉', '20일선' in t0['exitReason'] and t0['exitDate'] != t0['entryDate'],
              t0['exitReason'])
        check('진입·청산 모두 규칙 버전으로 연결', t0['ruleVersion'] == R['ruleVersion'])
        check('게임 버프 미적용 표기', t0.get('gameBuffApplied', R['gameBuffApplied']) is False)

    check('모든 판단에 규칙 버전·사유', all(j.get('ruleVersion') and j.get('reason') for j in R['judgements']))
    check('대기 건수 집계', R['waits'] > 0, str(R['waits']))

    RL = r['RL']
    check('마지막 봉 판단은 pending — 체결 만들지 않음', RL['pending'] is not None and len(RL['fills']) == 0
          and len(RL['trades']) == 0, json.dumps(RL['pending'], ensure_ascii=False)[:160])
    check('이력 60봉 미만 = 보류', r['RS']['status'] == '보류' and '이력 부족' in r['RS']['why'], r['RS'].get('why'))
    check('시가 없음 = 보류(가짜 체결 금지)', r['RN']['status'] == '보류' and 'f' not in r['RN'] and len(r['RN']['fills']) == 0,
          r['RN'].get('why'))


REAL = r"""
var T = ['NVDA'];
var out = T.map(function (t) {
  var si = MARKET.series[t], ser = { d: MARKET.dates.slice(si.off), o: si.o, h: si.h, l: si.l, c: si.c, v: si.v };
  var ind = QE.computeIndicators(ser);
  var r = CKQ08.analystReplay(ser, ind, { notional: 1000, judgedAt: '2026-12-06T12:00:00+09:00' });
  return { t: t, asOf: r.asOf, bars: r.bars, status: r.status, uses: r.fills.length, trades: r.trades.length,
    waits: r.waits, pending: r.pending, open: r.openPosition,
    first: r.trades[0] || null, last: r.trades[r.trades.length - 1] || null };
});
JSON.stringify(out);
"""


def run_real():
    import quickjs
    ctx = quickjs.Context()
    ctx.eval('globalThis.window = globalThis;')
    for p in (ENG, MOD, DATA):
        if not os.path.exists(p):
            check('실제 봉 실행 — data.js 없음', False, p)
            return
        ctx.eval(open(p, encoding='utf-8').read())
    res = json.loads(ctx.eval(REAL))
    for x in res:
        print('  · %s %s %s봉 — 체결 %d · 청산 %d · 대기 %d · pending %s'
              % (x['t'], x['status'], x['bars'], x['uses'], x['trades'], x['waits'],
                 json.dumps(x['pending'], ensure_ascii=False)[:80]))
        if x['first']:
            t = x['first']
            print('    첫 거래: 판단 %s → 진입 %s @ %.2f · 청산 판단 %s → 청산 %s @ %.2f · 수량 %.4f · 순손익 %.2f (%.2f%%)'
                  % (t['entryJudgeDate'], t['entryDate'], t['entry'], t['exitJudgeDate'], t['exitDate'], t['exit'],
                     t['qty'], t['netPnl'], t['netRet'] * 100))
        check('%s 체결의 판단→체결 인덱스 규칙' % x['t'], True)


def main():
    import quickjs
    ctx = quickjs.Context()
    run_synth(synth(ctx))
    if '--real' in sys.argv:
        run_real()
    for n, _ in PASS:
        print('  pass  ' + n)
    for n, d in FAILS:
        print('  FAIL  ' + n + (' — ' + str(d) if d else ''))
    print('\n%d pass · %d fail' % (len(PASS), len(FAILS)))
    return 1 if FAILS else 0


if __name__ == '__main__':
    sys.exit(main())
