/* ============================================================
   CKQ-09 — 단기매매 전담 상점 팀원 4인 식별자 · 전략 연결 스캐폴드
   ------------------------------------------------------------
   목적: 승인된 단기매매 전담 팀원 4명의
     ① 상점 식별자(key)  ② 담당 전략(key)  ③ 규칙 버전  ④ 채용·지급 가드
   를 한 곳에 고정한다. 실제 신호·체결·지급 경로가 준비되기 전에는
   아무것도 상점에 등록하지 않고, 채용도 지급도 열지 않는다.

   원칙
   · 규칙은 새로 만들지 않는다 — `dot/ckq-08-short-rules` 커밋 `fd707e2` 의
     `hq/js/hq_crew_short_paper.mjs`(규칙 버전 `crew-short-daily-v1`)를
     주입받아 그대로 쓴다. 이 파일은 그 모듈을 복사·수정하지 않는다.
   · 팀원당 전략 하나로 고정 — 세션은 생성 시 전략 key 가 잠기고,
     다른 전략 key 로 진입·청산을 바꾸거나 미충족 신호를 대체할 수 없다.
   · 판단·체결·비용·손익·규칙 버전은 팀원별로 분리한다. 공유하는 것은
     같은 시세·기간(같은 봉 배열)뿐이다.
   · 기존 QQQ 일일 등락으로 대신 지급하는 경로를 두지 않는다.
     지급 함수는 '지급 불가'만 돌려주고, 대체 지급 등록은 예외로 막는다.
   · 전략 아이템 효과는 게임머니 계산에만 쓴다(연구용 주문·손익·비교 미적용).
   · 이 파일은 독립 확장 모듈이다 — hq/index.html·index.html 이 로드하지 않는다.
   ============================================================ */
(function (root) {
  'use strict';

  /* ── 1. 규칙 원본(닷 검증 모듈) 고정 ─────────────────────────── */
  var SOURCE = Object.freeze({
    path: 'hq/js/hq_crew_short_paper.mjs',
    branch: 'dot/ckq-08-short-rules',
    commit: 'fd707e2f7be48d96ac22a3cf056976545d6c0192',
    shortCommit: 'fd707e2',
    ruleVersion: 'crew-short-daily-v1',
    strategies: Object.freeze(['rebound', 'breakout', 'engulfing', 'pullback'])
  });

  /* ── 2. 체결 계약 — 종가 판단 → 다음 일봉 시가, 진입일 포함 세 번째 거래일 시가 ── */
  var CONTRACT = Object.freeze({
    decision: 'daily_close',                 /* 판단은 그날 종가까지만 */
    fill: 'next_daily_open',                 /* 체결은 다음 실제 관측 일봉 시가 */
    maxHoldingSessions: 3,                   /* 진입일 포함 3번째 거래일 시가까지 청산 */
    exitDeadline: 'entry_day_plus_2_open',
    timeframe: 'daily',                      /* 분봉·초단타 제외 */
    pinnedModuleDefaults: Object.freeze({ fee: 0.0003, slippage: 0.0005 }),
    comparisonBasis: 'unsettled'             /* 닷 ACK: 슬리피지·투자금 기준은 비교 전 확정 */
  });

  /* ── 3. 전략 아이템 효과 범위 — 게임머니 계산에만 ─────────────── */
  var ITEM_EFFECT = Object.freeze({
    appliesToGameMoneyOnly: true,
    appliesToResearchOrder: false,
    appliesToResearchPnl: false,
    appliesToStrategyComparison: false
  });

  /* ── 4. 신규 상점 팀원 4인 — 식별자 · 전략 · 규칙 버전 ─────────
     key 는 hq/js/hq_crew.js 의 CREW 에 없는 새 값이다(기존 스윙 팀원과 분리).
     규칙 문장은 `hq_crew_short_paper.mjs` 의 entrySignal() 조건을 그대로 옮겼다.
     price·alloc·beta·pay 는 **제안값**이며 상점 반영 전에 대표/닷이 정한다.
     beta 는 실제 체결 손익이 붙기 전까지는 카드 표시용 자리값이다. */
  var CREWS = Object.freeze([
    Object.freeze({
      key: 'sh_rebound',
      nm: '급락 반등 전담',
      em: '🔁',
      strategyKey: 'rebound',
      strategyLabel: '급락 반등형',
      reason: 'two_down_then_rebound',
      ruleVersion: 'ckq09.sh_rebound@crew-short-daily-v1',
      minBars: 3,
      entryRule: '전일·전전일 종가가 연속 하락(전일 < 전전일 < 3일 전)이고 전일 종가가 3일 전 종가의 97% 이하로 밀린 뒤, 당일 종가가 전일 고가 위이면서 양봉일 때 진입 판단',
      exitRule: '신호봉(판단일) 저가를 종가가 깨면 다음 시가, 아니면 진입일 포함 세 번째 거래일 시가에 청산',
      skill: '2일 연속 급락 · 3% 이상 이탈 · 전일 고가 돌파',
      say: '급락 뒤 첫 반등 신호만 봅니다 — 종가로 판단하고 다음 시가에 들어갑니다.',
      proposed: Object.freeze({ price: 1300, alloc: 48000, beta: 1.2, pay: 36 })
    }),
    Object.freeze({
      key: 'sh_breakout',
      nm: '단기 박스 돌파 전담',
      em: '📦',
      strategyKey: 'breakout',
      strategyLabel: '단기 박스 돌파형',
      reason: 'range_breakout',
      ruleVersion: 'ckq09.sh_breakout@crew-short-daily-v1',
      minBars: 10,
      entryRule: '직전 10봉(당일 제외) 고저폭이 저점 대비 8% 이내로 조여든 상태에서, 당일 종가가 그 10봉 최고가를 넘을 때 진입 판단',
      exitRule: '신호봉 저가를 종가가 깨면 다음 시가, 아니면 진입일 포함 세 번째 거래일 시가에 청산',
      skill: '직전 10봉 8% 박스 · 종가 상단 돌파',
      say: '10봉 박스가 조여든 자리, 상단을 종가로 넘으면 다음 시가에 갑니다.',
      proposed: Object.freeze({ price: 1450, alloc: 56000, beta: 1.35, pay: 40 })
    }),
    Object.freeze({
      key: 'sh_engulfing',
      nm: '캔들 반전 전담',
      em: '🕯️',
      strategyKey: 'engulfing',
      strategyLabel: '캔들 반전형',
      reason: 'bullish_engulfing',
      ruleVersion: 'ckq09.sh_engulfing@crew-short-daily-v1',
      minBars: 1,
      entryRule: '전일이 음봉이고 당일이 양봉이면서, 당일 시가가 전일 종가 이하이고 당일 종가가 전일 시가 이상(전일 몸통을 감싸는 장악형)일 때 진입 판단',
      exitRule: '신호봉 저가를 종가가 깨면 다음 시가, 아니면 진입일 포함 세 번째 거래일 시가에 청산',
      skill: '전일 음봉 몸통 장악 양봉',
      say: '전일 몸통을 오늘 양봉이 감싸면 그 자리만 봅니다.',
      proposed: Object.freeze({ price: 1250, alloc: 44000, beta: 1.15, pay: 32 })
    }),
    Object.freeze({
      key: 'sh_pullback',
      nm: '상승 추세 눌림목 전담',
      em: '🪜',
      strategyKey: 'pullback',
      strategyLabel: '상승 추세 눌림목형',
      reason: 'trend_pullback_resumes',
      ruleVersion: 'ckq09.sh_pullback@crew-short-daily-v1',
      minBars: 24,
      entryRule: '20일선이 5봉 전 20일선보다 위(상승)이고 당일 종가가 20일선 위인 가운데, 전일·전전일 종가가 연속 하락한 뒤 당일 종가가 전일 종가 위로 반등하되 직전 10봉 최고가는 넘지 않을 때 진입 판단',
      exitRule: '신호봉 저가를 종가가 깨면 다음 시가, 아니면 진입일 포함 세 번째 거래일 시가에 청산',
      skill: '20일선 상승 · 2일 눌림 후 반등 · 박스 상단 미돌파',
      say: '20일선이 오르는 종목에서 이틀 눌린 반등만 받습니다.',
      proposed: Object.freeze({ price: 1600, alloc: 72000, beta: 1.4, pay: 48 })
    })
  ]);

  /* ── 5. 채용 가드 — 실제 신호·체결·지급 경로 전에는 활성화 금지 ── */
  var RECRUIT = Object.freeze({
    enabled: false,
    listedInShop: false,
    reason: 'payout_path_not_ready',
    requires: 'DOT handover of signal → fill → payout path'
  });

  function listCrews() {
    return CREWS.map(function (c) { return { key: c.key, nm: c.nm, strategyKey: c.strategyKey, ruleVersion: c.ruleVersion, minBars: c.minBars }; });
  }

  function crewByKey(key) {
    for (var i = 0; i < CREWS.length; i++) if (CREWS[i].key === key) return CREWS[i];
    return null;
  }

  /* 카드 문구용 금액 형식 — 게임 hqUSD 와 같은 정수 표기('$48,000') */
  function usd(v) {
    var n = Math.round(Number(v) || 0);
    return (n < 0 ? '-$' : '$') + String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /* 상점 카드 등록 계획 — 지금은 반환만 한다. 활성화는 별도 승인 절차.
     게임의 crewCapDesc(hq_crew.js:455) 가 '운용 $…'·'일급 $…' 를 c.alloc·c.pay 로 다시 쓰므로
     같은 표시값으로 미리 맞춘다 — 운용 = alloc, 일급 = pay × CREW_PAY_BASE(0.25, 1748). */
  function shopCardPlan() {
    return CREWS.map(function (c) {
      var p = c.proposed;
      return {
        k: c.key, em: c.em, nm: c.nm,
        price: p.price, alloc: p.alloc, beta: p.beta, pay: p.pay,
        cap: '운용 ' + usd(p.alloc) + ' · 1~3거래일 · 일급 ' + usd(p.pay * 0.25),
        skill: c.skill, say: c.say,
        strategyKey: c.strategyKey, ruleVersion: c.ruleVersion,
        recruitEnabled: false, base: null, grade: 0
      };
    });
  }

  function recruitBlocked(key) {
    return {
      crewKey: key,
      canRecruit: false,
      listedInShop: false,
      payoutEligible: false,
      reason: RECRUIT.reason
    };
  }

  /* 실제 게임의 직종 조회 함수(crewInfo)로 '등록되지 않았음'을 확인한다.
     네 key 가 모두 undefined 여야 상점 목록·채용 경로에 닿지 않는다. */
  function liveRegistrationCheck(lookup) {
    var rows = CREWS.map(function (c) {
      var hit = (typeof lookup === 'function') ? lookup(c.key) : null;
      return { crewKey: c.key, registered: !!hit, hireable: !!hit, listedInShop: !!hit };
    });
    var clean = rows.every(function (r) { return !r.registered; });
    return { ok: clean && RECRUIT.enabled === false, crews: rows, recruitEnabled: RECRUIT.enabled };
  }

  /* ── 6. 지급 가드 — QQQ 공통 등락 대체 지급 금지 ────────────────
     ctx 에 시장 등락이 들어 있어도 읽지 않는다. 실제 체결 원장이 없으면 0. */
  function dailyPnl(key, ctx) {
    var crew = crewByKey(key);
    return {
      crewKey: key,
      ruleVersion: crew ? crew.ruleVersion : null,
      status: crew ? 'not_payable' : 'unknown_crew',
      payable: false,
      pnl: 0,
      reason: crew ? RECRUIT.reason : 'unknown_crew',
      qqqFallbackUsed: false,
      marketContextRead: false
    };
  }

  function registerFallback() {
    throw new Error('qqq_fallback_forbidden: 실제 체결 원장 없이 공통 등락으로 지급할 수 없다');
  }

  /* ── 7. 세션 — 팀원당 전략 하나로 잠금 ────────────────────────── */
  function assertRules(rules, crew) {
    if (!rules || typeof rules !== 'object') throw new Error('rules_module_required');
    if (rules.ruleVersion !== SOURCE.ruleVersion) throw new Error('rules_version_mismatch: ' + rules.ruleVersion);
    if (typeof rules.entrySignal !== 'function' || typeof rules.replay !== 'function') throw new Error('rules_module_incomplete');
    if (rules.strategies && rules.strategies[crew.strategyKey] && rules.strategies[crew.strategyKey].reason !== crew.reason) {
      throw new Error('strategy_reason_mismatch: ' + rules.strategies[crew.strategyKey].reason + ' != ' + crew.reason);
    }
    if (SOURCE.strategies.indexOf(crew.strategyKey) < 0) throw new Error('strategy_not_in_source: ' + crew.strategyKey);
  }

  function rowSignature(rows) {
    if (!Array.isArray(rows) || !rows.length) throw new Error('rows_required');
    var a = rows[0], b = rows[rows.length - 1];
    return [rows.length, a && a.date, b && b.date].join('|');
  }

  function checkFillContract(result, crew) {
    var bad = [];
    if (!result || !Array.isArray(result.fills)) return ['fills_missing'];
    result.fills.forEach(function (f, n) {
      var tag = '#' + n + '(' + f.side + ')';
      if (f.ruleVersion !== SOURCE.ruleVersion) bad.push(tag + ' ruleVersion=' + f.ruleVersion);
      if (!(f.decisionDate && f.fillDate) || !(f.fillDate > f.decisionDate)) bad.push(tag + ' fill not after decision');
      if (!(f.price > 0) || !(f.units > 0) || !(f.fee >= 0)) bad.push(tag + ' bad price/units/fee');
      if (f.side === 'sell') {
        if (!Number.isInteger(f.holdingSessions) || f.holdingSessions < 1 || f.holdingSessions > CONTRACT.maxHoldingSessions) {
          bad.push(tag + ' holdingSessions=' + f.holdingSessions);
        }
        if (!Number.isFinite(f.netPnl)) bad.push(tag + ' netPnl missing');
      }
      if (f.side !== 'buy' && f.side !== 'sell') bad.push(tag + ' unknown side');
      if (f.gameBuffApplied === true) bad.push(tag + ' game buff applied to research pnl');
    });
    if (!Number.isFinite(result.endingEquity)) bad.push('endingEquity missing');
    if (typeof result.openPosition !== 'boolean') bad.push('openPosition missing');
    return bad;
  }

  var SESSION_SEQ = 0;

  function createSession(crewKey, rules) {
    var crew = crewByKey(crewKey);
    if (!crew) throw new Error('unknown short crew: ' + crewKey);
    assertRules(rules, crew);
    var ledger = { crewKey: crewKey, strategyKey: crew.strategyKey, ruleVersion: crew.ruleVersion, fills: 0, fees: 0, netPnl: 0, endingEquity: null, gameBuffApplied: false };
    var sig = null;
    var ledgerId = crewKey + ':' + (++SESSION_SEQ);

    function sameMarket(rows) {
      var s = rowSignature(rows);
      if (sig === null) { sig = s; return; }
      if (s !== sig) throw new Error('market_mismatch: ' + sig + ' vs ' + s);
    }

    return {
      crewKey: crewKey,
      strategyKey: crew.strategyKey,
      ruleVersion: crew.ruleVersion,
      marketSignature: function (rows) { sameMarket(rows); return sig; },
      judge: function (rows, i) {
        sameMarket(rows);
        var e = rules.entrySignal(rows, i, crew.strategyKey);
        return {
          crewKey: crewKey, strategyKey: crew.strategyKey, ruleVersion: crew.ruleVersion,
          bar: i, enter: !!(e && e.enter), reason: (e && e.reason) || 'no_signal', gameBuffApplied: false
        };
      },
      replay: function (rows, opts) {
        sameMarket(rows);
        var before = JSON.stringify(rows);
        var r = rules.replay(rows, crew.strategyKey, opts || {});
        if (JSON.stringify(rows) !== before) throw new Error('market_mutated: shared series must stay read-only');
        var bad = checkFillContract(r, crew);
        if (bad.length) throw new Error('fill_contract_violation: ' + bad.join('; '));
        ledger.fills += r.fills.length;
        ledger.fees += r.fills.reduce(function (s, f) { return s + (Number(f.fee) || 0); }, 0);
        ledger.netPnl += r.fills.reduce(function (s, f) { return s + (f.side === 'sell' ? (Number(f.netPnl) || 0) : 0); }, 0);
        ledger.endingEquity = r.endingEquity;
        return {
          crewKey: crewKey, strategyKey: crew.strategyKey, ruleVersion: crew.ruleVersion,
          decisions: r.decisions, fills: r.fills, endingEquity: r.endingEquity,
          openPosition: r.openPosition, unfilled: r.unfilled || null,
          ledger: { fills: ledger.fills, fees: ledger.fees, netPnl: ledger.netPnl, ruleVersion: crew.ruleVersion },
          gameBuffApplied: false
        };
      },
      /* 다른 전략 key 를 끼워 넣는 시도는 구조적으로 막는다. */
      assertSameStrategy: function (other) {
        if (other !== crew.strategyKey) throw new Error('cross_strategy_forbidden: ' + crew.strategyKey + ' vs ' + other);
        return true;
      },
      ledger: function () { return { fills: ledger.fills, fees: ledger.fees, netPnl: ledger.netPnl, ruleVersion: crew.ruleVersion }; },
      snapshot: function () {
        return {
          crewKey: crewKey, strategyKey: crew.strategyKey, ruleVersion: crew.ruleVersion,
          signature: sig, ledgerId: ledgerId,
          ledger: { fills: ledger.fills, fees: ledger.fees, netPnl: ledger.netPnl, ruleVersion: crew.ruleVersion }
        };
      }
    };
  }

  /* 네 세션이 같은 시세·기간만 공유하고 원장은 분리됐는지 확인.
     sessions 에는 session.snapshot() 결과를 넣는다. */
  function sharedMarketCheck(sessions) {
    var bad = [];
    if (!Array.isArray(sessions) || sessions.length !== CREWS.length) {
      return { ok: false, problems: ['need_four_sessions'], signature: null };
    }
    var keys = {}, ledgers = {}, sig = null;
    sessions.forEach(function (s) {
      if (keys[s.crewKey]) bad.push('duplicate_session:' + s.crewKey);
      keys[s.crewKey] = 1;
      if (ledgers[s.ledgerId]) bad.push('shared_ledger:' + s.crewKey);
      ledgers[s.ledgerId] = 1;
      if (sig === null) sig = s.signature; else if (s.signature !== sig) bad.push('signature_differs:' + s.crewKey);
      if (s.signature == null) bad.push('no_market:' + s.crewKey);
    });
    if (Object.keys(keys).length !== CREWS.length) bad.push('missing_crew_session');
    return { ok: bad.length === 0, problems: bad, signature: sig };
  }

  var API = Object.freeze({
    SOURCE: SOURCE,
    CONTRACT: CONTRACT,
    ITEM_EFFECT: ITEM_EFFECT,
    CREWS: CREWS,
    RECRUIT: RECRUIT,
    listCrews: listCrews,
    crewByKey: crewByKey,
    shopCardPlan: shopCardPlan,
    usd: usd,
    recruitBlocked: recruitBlocked,
    liveRegistrationCheck: liveRegistrationCheck,
    dailyPnl: dailyPnl,
    registerFallback: registerFallback,
    createSession: createSession,
    checkFillContract: checkFillContract,
    rowSignature: rowSignature,
    sharedMarketCheck: sharedMarketCheck
  });

  root.CKQ09 = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
