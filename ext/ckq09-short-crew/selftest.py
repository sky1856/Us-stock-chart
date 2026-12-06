#!/usr/bin/env python3
"""CKQ-09 자체검사 — 신규 단기매매 팀원 4인 식별자·전략 연결·가드.

    python3 ext/ckq09-short-crew/selftest.py

검사 항목
  · 식별자 4개가 기존 CREW(hq/js/hq_crew.js)와 겹치지 않는다
  · 팀원당 전략 1개로 잠긴다 — 다른 전략 key 로 바꾸거나 대체 거래할 수 없다
  · 규칙 버전이 원본(`crew-short-daily-v1`)과 다르면 세션을 만들지 않는다
  · 체결은 판단 다음 날, 청산 보유는 진입일 포함 3거래일 이내만 통과한다
  · 판단·체결·비용·손익 원장은 팀원별로 분리되고, 공유하는 것은 같은 봉 배열뿐이다
  · QQQ 공통 등락으로 대신 지급하는 경로가 없다(지급 함수가 시장값을 읽지 않는다)
  · 상점 등록 계획은 반환만 하고 채용은 꺼져 있다
이 스크립트는 읽기 전용이다 — 파일·지갑·서버를 쓰지 않는다.
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
MOD = os.path.join(HERE, 'short_crew_registry.js')
CREW_SRC = os.path.join(ROOT, 'hq', 'js', 'hq_crew.js')

FAILS, PASS = [], []

NEW_KEYS = ['sh_rebound', 'sh_breakout', 'sh_engulfing', 'sh_pullback']
NEW_STRATEGIES = ['rebound', 'breakout', 'engulfing', 'pullback']


def check(name, cond, detail=''):
    (PASS if cond else FAILS).append((name, detail if not cond else ''))


def read(p):
    with open(p, encoding='utf-8') as f:
        return f.read()


HARNESS = r"""
(function () {
  var out = {};
  function err(fn) { try { fn(); return ''; } catch (e) { return String((e && e.message) || e); } }
  function rows(n) {
    var a = [];
    for (var i = 0; i < n; i++) a.push({ date: '2025-01-' + (10 + i), open: 100 + i, high: 101 + i, low: 99 + i, close: 100 + i });
    return a;
  }
  var R30 = rows(30), R31 = rows(31);
  function reply() {
    return {
      decisions: [], endingEquity: 10030, openPosition: false, unfilled: null,
      fills: [
        { side: 'buy', decisionDate: '2025-01-10', fillDate: '2025-01-11', observedOpen: 101, price: 101, units: 9.9, fee: 1.5, reason: 'range_breakout', ruleVersion: 'crew-short-daily-v1' },
        { side: 'sell', decisionDate: '2025-01-13', fillDate: '2025-01-14', observedOpen: 104, price: 104, units: 9.9, fee: 1.5, netPnl: 25, holdingSessions: 3, reason: 'time_exit', ruleVersion: 'crew-short-daily-v1' }
      ]
    };
  }
  function mkRules(cfg) {
    cfg = cfg || {};
    var calls = [];
    var strat = cfg.strategies || {
      rebound: { label: '급락 반등형', reason: 'two_down_then_rebound' },
      breakout: { label: '단기 박스 돌파형', reason: 'range_breakout' },
      engulfing: { label: '캔들 반전형', reason: 'bullish_engulfing' },
      pullback: { label: '상승 추세 눌림목형', reason: 'trend_pullback_resumes' }
    };
    return {
      ruleVersion: cfg.ruleVersion || 'crew-short-daily-v1',
      strategies: strat,
      calls: calls,
      entrySignal: function (rs, i, key) {
        calls.push('entry:' + key + ':' + i);
        return { enter: key === 'breakout' && i === 12, reason: key === 'breakout' ? 'range_breakout' : 'entry_condition_not_met' };
      },
      replay: function (rs, key, opts) {
        calls.push('replay:' + key);
        return (cfg.reply ? cfg.reply(rs, key) : reply());
      }
    };
  }

  out.crewCount = CKQ09.CREWS.length;
  out.keys = CKQ09.CREWS.map(function (c) { return c.key; });
  out.strategies = CKQ09.CREWS.map(function (c) { return c.strategyKey; });
  out.ruleVersions = CKQ09.CREWS.map(function (c) { return c.ruleVersion; });
  out.recruitEnabled = CKQ09.RECRUIT.enabled;
  out.sourceCommit = CKQ09.SOURCE.commit;
  out.sourceVersion = CKQ09.SOURCE.ruleVersion;
  out.itemEffect = CKQ09.ITEM_EFFECT;

  out.unknownCrewThrows = err(function () { CKQ09.createSession('sh_nope', mkRules()); });
  out.badVersionThrows = err(function () { CKQ09.createSession('sh_rebound', mkRules({ ruleVersion: 'crew-short-daily-v2' })); });
  out.reasonMismatchThrows = err(function () {
    CKQ09.createSession('sh_rebound', mkRules({ strategies: {
      rebound: { label: 'x', reason: 'other_reason' },
      breakout: { label: 'y', reason: 'range_breakout' },
      engulfing: { label: 'z', reason: 'bullish_engulfing' },
      pullback: { label: 'w', reason: 'trend_pullback_resumes' }
    } }));
  });

  /* 판단은 세션에 잠긴 전략 key 로만 나간다 */
  var rules1 = mkRules();
  var S = CKQ09.createSession('sh_pullback', rules1);
  var judgment = S.judge(R30, 30);
  out.judgeCall = rules1.calls.filter(function (x) { return x.indexOf('entry:') === 0; })[0] || '';
  out.judgeStrategy = judgment.strategyKey;
  out.judgeRuleVersion = judgment.ruleVersion;
  out.sameStrategyOk = (function () { try { return S.assertSameStrategy('pullback') === true; } catch (e) { return false; } })();
  out.crossStrategyThrows = err(function () { S.assertSameStrategy('breakout'); });

  /* 정상 체결은 통과하고 원장이 쌓인다 */
  var rules2 = mkRules();
  var S2 = CKQ09.createSession('sh_pullback', rules2);
  var before = JSON.stringify(R30);
  var ok = S2.replay(R30, {});
  out.okReplayStrategy = ok.strategyKey;
  out.okReplayCalls = rules2.calls.join(',');
  out.okFillCount = ok.fills.length;
  out.okLedgerFees = ok.ledger.fees;
  out.okLedgerPnl = ok.ledger.netPnl;
  out.okGameBuff = ok.gameBuffApplied;
  out.rowsUnchanged = (JSON.stringify(R30) === before);

  /* 체결 계약 위반 검출 */
  function replayErr(mut) {
    var rr = mkRules({ reply: function () { return mut(reply()); } });
    var ss = CKQ09.createSession('sh_breakout', rr);
    return err(function () { ss.replay(R30, {}); });
  }
  out.sameDayFill = replayErr(function (x) { x.fills[0].fillDate = x.fills[0].decisionDate; return x; });
  out.hold4 = replayErr(function (x) { x.fills[1].holdingSessions = 4; return x; });
  out.zeroHold = replayErr(function (x) { x.fills[1].holdingSessions = 0; return x; });
  out.noVersion = replayErr(function (x) { delete x.fills[0].ruleVersion; return x; });
  out.buffApplied = replayErr(function (x) { x.fills[1].gameBuffApplied = true; return x; });
  out.badEquity = replayErr(function (x) { x.endingEquity = NaN; return x; });

  /* 시세 공유: 같은 봉 배열만, 읽기 전용 */
  out.marketMutated = (function () {
    var rr = mkRules({ reply: function (rs) { rs[0].close = 999; return reply(); } });
    var ss = CKQ09.createSession('sh_breakout', rr);
    return err(function () { ss.replay(R30, {}); });
  })();
  out.marketMismatch = (function () {
    var ss = CKQ09.createSession('sh_engulfing', mkRules());
    ss.judge(R30, 5);
    return err(function () { ss.judge(R31, 5); });
  })();

  /* 네 세션 — 같은 봉 배열, 분리된 원장 */
  var snaps = CKQ09.CREWS.map(function (c) {
    var ss = CKQ09.createSession(c.key, mkRules());
    ss.replay(R30, {});
    return ss.snapshot();
  });
  var share = CKQ09.sharedMarketCheck(snaps);
  out.sharedOk = share.ok;
  out.sharedProblems = share.problems.join(',');
  out.ledgerIds = snaps.map(function (s) { return s.ledgerId; });
  out.distinctLedgers = (new Set(out.ledgerIds)).size === snaps.length;
  out.ledgerVersions = snaps.map(function (s) { return s.ledger.ruleVersion; });

  /* 지급 가드 — 시장값 접근 자체가 없어야 한다 */
  var reads = 0;
  var ctx = {};
  Object.defineProperty(ctx, 'marketChg', { get: function () { reads++; return 0.05; }, configurable: true });
  Object.defineProperty(ctx, 'qqq', { get: function () { reads++; return { chg: 0.05 }; }, configurable: true });
  var dps = CKQ09.CREWS.map(function (c) { return CKQ09.dailyPnl(c.key, ctx); });
  out.marketReads = reads;
  out.allNotPayable = dps.every(function (x) { return x.payable === false && x.pnl === 0 && x.qqqFallbackUsed === false; });
  out.fallbackThrows = err(function () { CKQ09.registerFallback(); });
  out.unknownPnl = CKQ09.dailyPnl('sh_nope', {}).status;

  /* 상점 등록 계획 — 반환만, 채용 꺼짐 */
  var plan = CKQ09.shopCardPlan();
  out.planCount = plan.length;
  out.planFields = plan.every(function (p) {
    return p.k && p.em && p.nm && p.price > 0 && p.alloc > 0 && p.beta > 0 && p.pay > 0 && p.cap && p.skill && p.say
      && p.strategyKey && p.ruleVersion && p.recruitEnabled === false && p.base === null && p.grade === 0;
  });
  out.caps = plan.map(function (p) { return p.cap; });
  out.expectedCaps = plan.map(function (p) { return '운용 ' + CKQ09.usd(p.alloc) + ' · 1~3거래일 · 일급 ' + CKQ09.usd(p.pay * 0.25); });
  out.planStrategies = plan.map(function (p) { return p.strategyKey; });
  out.recruitBlockedOk = CKQ09.CREWS.every(function (c) {
    var b = CKQ09.recruitBlocked(c.key);
    return b.canRecruit === false && b.listedInShop === false && b.reason === 'payout_path_not_ready';
  });

  /* 실제 게임 직종 조회로 미등록 확인 */
  var liveLookup = function (k) { return LIVE_CREW_KEYS.indexOf(k) >= 0 ? { k: k } : null; };
  var live = CKQ09.liveRegistrationCheck(liveLookup);
  out.liveOk = live.ok;
  out.liveRows = live.crews.map(function (r) { return r.crewKey + ':' + (r.registered ? 'on' : 'off'); });
  var fakeLookup = function (k) { return (k === 'sh_rebound') ? { k: k } : null; };
  out.fakeLiveOk = CKQ09.liveRegistrationCheck(fakeLookup).ok;

  return JSON.stringify(out);
})();
"""


def dynamic():
    import quickjs
    ctx = quickjs.Context()
    ctx.eval('globalThis.window = globalThis;')
    crew_src = read(CREW_SRC)
    keys = sorted(set(re.findall(r"\{ k: '([a-z0-9_]+)'", crew_src)))
    ctx.eval('var LIVE_CREW_KEYS = ' + json.dumps(keys) + ';')
    ctx.eval(read(MOD))
    r = json.loads(ctx.eval(HARNESS))
    return r, keys


def main():
    mod_src = read(MOD)
    crew_src = read(CREW_SRC)
    r, live_keys = dynamic()

    # ── 식별자 ────────────────────────────────────────────────
    check('팀원 4명', r['crewCount'] == 4, str(r['crewCount']))
    check('식별자 4개가 정의와 같음', r['keys'] == NEW_KEYS, str(r['keys']))
    check('식별자 4개 모두 기존 CREW 에 없음', all(k not in live_keys for k in NEW_KEYS),
          '겹침: %s' % [k for k in NEW_KEYS if k in live_keys])
    check('담당 전략 = ①반등 ②박스돌파 ③캔들반전 ④눌림목 (중복 없음)',
          r['strategies'] == NEW_STRATEGIES, str(r['strategies']))
    check('규칙 버전 4개가 서로 다르고 원본 버전을 포함',
          len(set(r['ruleVersions'])) == 4 and all('crew-short-daily-v1' in v for v in r['ruleVersions']),
          str(r['ruleVersions']))
    check('규칙 원본 = dot/ckq-08-short-rules fd707e2 · crew-short-daily-v1',
          r['sourceCommit'] == 'fd707e2f7be48d96ac22a3cf056976545d6c0192' and r['sourceVersion'] == 'crew-short-daily-v1',
          r['sourceCommit'] + ' / ' + r['sourceVersion'])

    # ── 팀원당 전략 하나로 잠금 ───────────────────────────────
    check('없는 팀원 key 는 세션 생성 거부', 'unknown short crew' in r['unknownCrewThrows'], r['unknownCrewThrows'])
    check('규칙 버전이 다르면 세션 생성 거부', 'rules_version_mismatch' in r['badVersionThrows'], r['badVersionThrows'])
    check('전략 사유가 원본과 다르면 세션 생성 거부', 'strategy_reason_mismatch' in r['reasonMismatchThrows'], r['reasonMismatchThrows'])
    check('판단 함수는 잠긴 전략 key 로만 호출', r['judgeCall'] == 'entry:pullback:30', r['judgeCall'])
    check('판단 기록에 팀원·전략·규칙 버전', r['judgeStrategy'] == 'pullback' and 'ckq09.sh_pullback@' in r['judgeRuleVersion'],
          r['judgeStrategy'] + ' / ' + r['judgeRuleVersion'])
    check('같은 전략 key 는 통과', r['sameStrategyOk'] is True)
    check('다른 전략 key 는 결합 금지로 거부', 'cross_strategy_forbidden' in r['crossStrategyThrows'], r['crossStrategyThrows'])
    check('체결 재생도 잠긴 전략 key 로만 호출', r['okReplayStrategy'] == 'pullback' and 'replay:pullback' in r['okReplayCalls'],
          r['okReplayCalls'])

    # ── 체결 계약 ─────────────────────────────────────────────
    check('정상 체결 2건 통과 · 비용 3.0 · 순손익 25', r['okFillCount'] == 2 and abs(r['okLedgerFees'] - 3) < 1e-9
          and abs(r['okLedgerPnl'] - 25) < 1e-9, '%s / %s / %s' % (r['okFillCount'], r['okLedgerFees'], r['okLedgerPnl']))
    check('연구 원장에 게임 버프 미적용', r['okGameBuff'] is False)
    check('체결이 판단일과 같은 날이면 거부', 'fill not after decision' in r['sameDayFill'], r['sameDayFill'])
    check('보유 4거래일은 거부(진입일 포함 3거래일 상한)', 'holdingSessions=4' in r['hold4'], r['hold4'])
    check('보유 0거래일은 거부', 'holdingSessions=0' in r['zeroHold'], r['zeroHold'])
    check('체결에 규칙 버전이 없으면 거부', 'ruleVersion=' in r['noVersion'], r['noVersion'])
    check('연구 손익에 게임 버프가 붙으면 거부', 'game buff applied' in r['buffApplied'], r['buffApplied'])
    check('최종 자산이 수치가 아니면 거부', 'endingEquity missing' in r['badEquity'], r['badEquity'])

    # ── 시세 공유 / 원장 분리 ─────────────────────────────────
    check('공유 봉 배열을 고치면 거부(읽기 전용)', 'market_mutated' in r['marketMutated'], r['marketMutated'])
    check('다른 기간 봉을 넣으면 거부', 'market_mismatch' in r['marketMismatch'], r['marketMismatch'])
    check('체결 후에도 봉 배열 불변', r['rowsUnchanged'] is True)
    check('네 세션이 같은 시세·기간을 공유', r['sharedOk'] is True, r['sharedProblems'])
    check('네 세션의 원장은 서로 다른 객체', r['distinctLedgers'] is True, str(r['ledgerIds']))
    check('원장마다 자기 규칙 버전을 가짐', len(set(r['ledgerVersions'])) == 4, str(r['ledgerVersions']))

    # ── QQQ 대체 지급 금지 ────────────────────────────────────
    check('지급 함수가 시장값을 읽지 않음', r['marketReads'] == 0, str(r['marketReads']))
    check('네 팀원 모두 지급 불가 · pnl 0 · 대체 지급 없음', r['allNotPayable'] is True)
    check('대체 지급 등록은 예외', 'qqq_fallback_forbidden' in r['fallbackThrows'], r['fallbackThrows'])
    check('없는 팀원 지급 조회 = unknown_crew', r['unknownPnl'] == 'unknown_crew', r['unknownPnl'])

    # ── 상점 등록 스캐폴드 / 채용 비활성 ───────────────────────
    check('상점 카드 계획 4장 · 필수 필드 충족', r['planCount'] == 4 and r['planFields'] is True)
    check('카드 cap 문구 = 게임 표시값(운용=alloc · 일급=pay×0.25)',
          all(re.match(r'^운용 \$[\d,]+ · 1~3거래일 · 일급 \$[\d,]+$', c) for c in r['caps'])
          and r['caps'] == r['expectedCaps'], '%s vs %s' % (r['caps'], r['expectedCaps']))
    check('카드 전략 순서 = ①반등 ②박스 ③캔들 ④눌림목', r['planStrategies'] == NEW_STRATEGIES, str(r['planStrategies']))
    check('채용 플래그 꺼짐(RECRUIT.enabled=false)', r['recruitEnabled'] is False)
    check('팀원별 채용 차단 사유 = payout_path_not_ready', r['recruitBlockedOk'] is True)
    check('실제 CREW 조회로 미등록 확인(4/4 off)', r['liveOk'] is True and r['liveRows'] == [k + ':off' for k in NEW_KEYS],
          str(r['liveRows']))
    check('등록된 것처럼 보이면 검사 실패', r['fakeLiveOk'] is False)

    # ── 아이템 효과 범위 ──────────────────────────────────────
    ie = r['itemEffect']
    check('전략 아이템 효과는 게임머니에만 (연구 주문·손익·비교 미적용)',
          ie['appliesToGameMoneyOnly'] is True and ie['appliesToResearchOrder'] is False
          and ie['appliesToResearchPnl'] is False and ie['appliesToStrategyComparison'] is False, json.dumps(ie))

    # ── 모듈·게임 소스 정적 확인 ──────────────────────────────
    check('모듈에 QQQ 시장값 접근 토큰 없음',
          not re.search(r'marketChg|CKQ_MARKET|CKQ_WALL|qqq\.chg', mod_src),
          str(re.findall(r'marketChg|CKQ_MARKET|CKQ_WALL|qqq\.chg', mod_src)))
    body = re.search(r'function crewBuy\(k, qty, conf\) \{(.{0,400})', crew_src, re.S)
    check('게임 crewBuy 는 미등록 직종이면 즉시 반환',
          bool(body) and 'var c = crewInfo(k);' in body.group(1) and 'if (!c) return;' in body.group(1))
    check('게임은 미등록 직종 인원을 정산 대상에서 제외',
          'return p && p.role && crewInfo(p.role);' in crew_src)
    check('게임 일일 손익은 QQQ 공통 등락 식(그래서 대체 지급 위험)',
          'return personAlloc(p) * c.beta * marketChg() * personBookMul(p)' in crew_src)
    check('카드 일급 기저 = CREW_PAY_BASE 0.25 · 문구 재작성 함수 존재',
          'CREW_PAY_BASE = 0.25;' in crew_src and 'function crewCapDesc(c)' in crew_src
          and "replace(/일급 \\$[\\d,]+/g" in crew_src)
    face = crew_src[crew_src.index('CREW_FACE = {'):]
    face = face[:face.index('\n  };')]
    tend = crew_src[crew_src.index('CREW_TEND = {'):]
    tend = tend[:tend.index('\n  };')]
    check('초상화·성향 표에도 신규 key 없음(등록 표면 미변경)',
          all(k not in face for k in NEW_KEYS) and all(k not in tend for k in NEW_KEYS))

    for n, _ in PASS:
        print('  pass  ' + n)
    for n, d in FAILS:
        print('  FAIL  ' + n + (' — ' + str(d) if d else ''))
    print('\n%d pass · %d fail' % (len(PASS), len(FAILS)))
    return 1 if FAILS else 0


if __name__ == '__main__':
    sys.exit(main())
