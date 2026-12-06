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
     같은 시세·기간(같은 봉 배열 + 같은 요청 from/to)뿐이다.
   · 기간은 봉 배열의 길이·첫날·끝날이 아니라 호출부가 넘긴 from/to 로
     판별한다. 같은 배열이라도 from/to 가 다르면 다른 기간이고,
     그 조합은 세션에서 period_mismatch 로 거부한다.
   · 재생(replay)은 실행마다 멱등 키를 남긴다. 같은 실행을 다시 부르면
     저장된 결과를 돌려주고 원장(체결 수·비용·순손익)은 다시 더하지 않는다.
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
    comparisonBasis: 'unsettled',            /* 닷 ACK: 슬리피지·투자금 기준은 비교 전 확정 */
    periodIdentity: 'explicit_from_to',      /* CKQ-09-FIX: 기간 키 = 요청 from/to 명시 */
    retryIdentity: 'per_execution_idempotency_key' /* CKQ-09-FIX: 재시도는 원장 불변 */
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

  function seriesHash(rows) {
    var s = '';
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i] || {};
      s += r.date + '|' + r.open + '|' + r.high + '|' + r.low + '|' + r.close + ';';
    }
    var h = 0x811c9dc5;
    for (var j = 0; j < s.length; j++) {
      h ^= s.charCodeAt(j);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return ('00000000' + h.toString(16)).slice(-8);
  }

  /* 시세 신원 = 봉 수 · 첫날 · 끝날 · 내용 해시(같은 모양에 값만 다른 배열도 구분) */
  function rowSignature(rows) {
    if (!Array.isArray(rows) || !rows.length) throw new Error('rows_required');
    var a = rows[0], b = rows[rows.length - 1];
    return [rows.length, a && a.date, b && b.date, 'h:' + seriesHash(rows)].join('|');
  }

  /* ── 7-b. 기간 키 — 요청된 from/to 를 실행 신원에 명시 ──────────────
     닷 검수: 같은 봉 배열의 다른 from/to 가 '같은 기간'으로 통과했다.
     배열 전체(길이·첫날·끝날)는 시세 신원일 뿐 기간 신원이 아니다.
     기간은 호출부가 넘긴 from/to 로만 판별하고, 요청 기간이 봉 배열
     범위 밖이면 period_out_of_range 로 거부한다(라벨만 바꿔 통과 방지). */
  var DATE_RE = /^(\d{4}-\d{2}-\d{2})/;

  function normDate(v, what) {
    if (typeof v !== 'string' || !v.trim()) throw new Error('period_invalid: ' + what + ' date required');
    var m = DATE_RE.exec(v.trim());
    if (!m) throw new Error('period_invalid: ' + what + ' must be YYYY-MM-DD, got ' + v);
    return m[1];
  }

  function makePeriodKey(period) {
    if (!period || typeof period !== 'object') throw new Error('period_required: {from, to}');
    if (period.from === undefined || period.from === null || period.to === undefined || period.to === null) {
      throw new Error('period_required: from and to are required');
    }
    var from = normDate(period.from, 'from');
    var to = normDate(period.to, 'to');
    if (from > to) throw new Error('period_invalid: from ' + from + ' > to ' + to);
    return { from: from, to: to, key: 'period:' + from + '..' + to };
  }

  /* 배열 전체를 기간으로 쓰려면 호출부가 이 함수로 **명시**한다(암묵 기본값 없음). */
  function periodOf(rows) {
    if (!Array.isArray(rows) || !rows.length) throw new Error('rows_required');
    return makePeriodKey({ from: String(rows[0].date || ''), to: String(rows[rows.length - 1].date || '') });
  }

  function assertPeriodCovered(rows, period) {
    var first = String((rows[0] && rows[0].date) || '').slice(0, 10);
    var last = String((rows[rows.length - 1] && rows[rows.length - 1].date) || '').slice(0, 10);
    if (!DATE_RE.test(first) || !DATE_RE.test(last)) throw new Error('rows_date_required');
    if (period.from < first || period.to > last) {
      throw new Error('period_out_of_range: ' + period.key + ' not covered by ' + first + '..' + last);
    }
  }

  /* 기간(날짜) → 원본 모듈의 봉 창(정수 인덱스).
     원본 `replay(rows, key, {from, to, ...})` 의 from/to 는 날짜가 아니라
     봉 인덱스다(닷 `hq_crew_short_paper.mjs` `invalid replay bounds` 가드).
     호출부는 from/to 를 날짜로만 주고, 이 함수로 [from, to) 창을 만들어 넘긴다.
     원본이 배열 전체에서 지표 이력을 보고 창 안에서만 판단·체결하게 된다. */
  function periodBounds(rows, period) {
    assertPeriodCovered(rows, period);
    var from = -1, to = -1;
    for (var i = 0; i < rows.length; i++) {
      var d = String((rows[i] && rows[i].date) || '').slice(0, 10);
      if (from < 0 && d >= period.from) from = i;
      if (d <= period.to) to = i + 1;
    }
    if (from < 0 || to <= from) throw new Error('period_empty: ' + period.key + ' has no bars');
    return { from: from, to: to };
  }

  /* ── 7-c. 멱등 키 — 같은 실행의 재시도는 원장을 다시 더하지 않는다 ──
     실행 키 = 팀원 | 기간 키 | (호출부 idempotencyKey 또는 옵션 지문)
     같은 키·같은 지문이면 저장된 결과를 재사용하고, 같은 키에 다른
     시세/기간/옵션이 오면 idempotency_conflict 로 거부한다. */
  function stableKey(v) {
    if (v === undefined || v === null) return 'null';
    if (v instanceof Date) return JSON.stringify(v.toISOString());
    if (typeof v === 'function') return 'null';
    if (typeof v === 'object') {
      if (Array.isArray(v)) return '[' + v.map(stableKey).join(',') + ']';
      var ks = Object.keys(v).filter(function (k) { return v[k] !== undefined && typeof v[k] !== 'function'; }).sort();
      return '{' + ks.map(function (k) { return JSON.stringify(k) + ':' + stableKey(v[k]); }).join(',') + '}';
    }
    return JSON.stringify(v);
  }

  function optsWithoutIdempotency(opts) {
    var out = {}, o = opts || {};
    Object.keys(o).forEach(function (k) { if (k !== 'idempotencyKey') out[k] = o[k]; });
    return out;
  }

  function cloneJson(v) { return v === null || v === undefined ? v : JSON.parse(JSON.stringify(v)); }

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
    var ledger = { crewKey: crewKey, strategyKey: crew.strategyKey, ruleVersion: crew.ruleVersion, fills: 0, fees: 0, netPnl: 0, endingEquity: null, gameBuffApplied: false, executions: 0 };
    var sig = null, sessionPeriod = null;
    var executions = {};          /* idempotencyKey → {fingerprint, result, duplicateCalls} */
    var execLog = [];             /* 적용·중복 순서 기록 */
    var ledgerId = crewKey + ':' + (++SESSION_SEQ);

    function ledgerView() {
      return { fills: ledger.fills, fees: ledger.fees, netPnl: ledger.netPnl, ruleVersion: crew.ruleVersion, executions: ledger.executions };
    }

    function sameMarket(rows, period) {
      var s = rowSignature(rows);
      if (sig === null) { sig = s; } else if (s !== sig) { throw new Error('market_mismatch: ' + sig + ' vs ' + s); }
      if (sessionPeriod === null) { sessionPeriod = period; }
      else if (period.key !== sessionPeriod.key) { throw new Error('period_mismatch: ' + sessionPeriod.key + ' vs ' + period.key); }
      return { signature: sig, period: sessionPeriod };
    }

    function requirePeriod(args) {
      if (!args || typeof args !== 'object') throw new Error('period_required: {from, to}');
      return makePeriodKey(args);
    }

    return {
      crewKey: crewKey,
      strategyKey: crew.strategyKey,
      ruleVersion: crew.ruleVersion,
      marketSignature: function (rows, period) { sameMarket(rows, requirePeriod(period)); return sig; },
      judge: function (rows, i, period) {
        var p = requirePeriod(period);
        sameMarket(rows, p);
        var win = periodBounds(rows, p);
        if (!Number.isInteger(i) || i < win.from || i >= win.to) {
          throw new Error('judge_out_of_period: bar ' + i + ' not in ' + p.key + ' [' + win.from + ',' + win.to + ')');
        }
        var e = rules.entrySignal(rows, i, crew.strategyKey);
        return {
          crewKey: crewKey, strategyKey: crew.strategyKey, ruleVersion: crew.ruleVersion,
          bar: i, enter: !!(e && e.enter), reason: (e && e.reason) || 'no_signal',
          period: { from: p.from, to: p.to, key: p.key },
          bars: { from: win.from, toExclusive: win.to }, gameBuffApplied: false
        };
      },
      /* replay(rows, {from, to, idempotencyKey?, ...옵션})
         from/to 는 필수 날짜다. 원본에는 [from, to) 봉 창으로 바꿔 넘긴다.
         옵션 전체가 실행 지문에 들어가며, 같은 실행을 다시 부르면 저장된
         결과 + duplicate:true 를 돌려주고 원장은 그대로다. */
      replay: function (rows, opts) {
        var o = opts || {};
        var p = requirePeriod(o);
        sameMarket(rows, p);
        var win = periodBounds(rows, p);
        var explicit = (o.idempotencyKey === undefined || o.idempotencyKey === null) ? null : String(o.idempotencyKey);
        if (explicit !== null && !explicit.trim()) throw new Error('idempotency_key_invalid: empty');
        var optsFp = stableKey(optsWithoutIdempotency(o));
        var execKey = crewKey + '|' + p.key + '|' + (explicit !== null ? 'id:' + explicit : 'auto:' + optsFp);
        var fingerprint = sig + '|' + p.key + '|' + win.from + '-' + win.to + '|' + optsFp;

        var hit = executions[execKey];
        if (hit) {
          if (hit.fingerprint !== fingerprint) {
            throw new Error('idempotency_conflict: ' + execKey + ' reused with different series/period/options');
          }
          hit.duplicateCalls++;
          execLog.push({ idempotencyKey: execKey, duplicate: true });
          var again = cloneJson(hit.result);
          again.duplicate = true;
          again.ledgerApplied = false;
          again.duplicateCalls = hit.duplicateCalls;
          again.ledger = ledgerView();
          return again;
        }

        var sourceOpts = optsWithoutIdempotency(o);
        sourceOpts.from = win.from;          /* 원본 모듈은 봉 인덱스를 받는다 */
        sourceOpts.to = win.to;
        var before = JSON.stringify(rows);
        var r = rules.replay(rows, crew.strategyKey, sourceOpts);
        if (JSON.stringify(rows) !== before) throw new Error('market_mutated: shared series must stay read-only');
        var bad = checkFillContract(r, crew);
        if (bad.length) throw new Error('fill_contract_violation: ' + bad.join('; '));
        ledger.fills += r.fills.length;
        ledger.fees += r.fills.reduce(function (s, f) { return s + (Number(f.fee) || 0); }, 0);
        ledger.netPnl += r.fills.reduce(function (s, f) { return s + (f.side === 'sell' ? (Number(f.netPnl) || 0) : 0); }, 0);
        ledger.endingEquity = r.endingEquity;
        ledger.executions += 1;

        var out = {
          crewKey: crewKey, strategyKey: crew.strategyKey, ruleVersion: crew.ruleVersion,
          period: { from: p.from, to: p.to, key: p.key },
          bars: { from: win.from, toExclusive: win.to },
          idempotencyKey: execKey,
          duplicate: false, ledgerApplied: true, duplicateCalls: 0,
          decisions: r.decisions, fills: r.fills, endingEquity: r.endingEquity,
          openPosition: r.openPosition, unfilled: r.unfilled || null,
          ledger: ledgerView(),
          gameBuffApplied: false
        };
        executions[execKey] = { fingerprint: fingerprint, result: cloneJson(out), duplicateCalls: 0 };
        execLog.push({ idempotencyKey: execKey, duplicate: false });
        return out;
      },
      executions: function () { return execLog.slice(); },
      period: function () { return sessionPeriod ? { from: sessionPeriod.from, to: sessionPeriod.to, key: sessionPeriod.key } : null; },
      idempotencyKeys: function () { return Object.keys(executions); },
      /* 다른 전략 key 를 끼워 넣는 시도는 구조적으로 막는다. */
      assertSameStrategy: function (other) {
        if (other !== crew.strategyKey) throw new Error('cross_strategy_forbidden: ' + crew.strategyKey + ' vs ' + other);
        return true;
      },
      ledger: function () { return ledgerView(); },
      snapshot: function () {
        return {
          crewKey: crewKey, strategyKey: crew.strategyKey, ruleVersion: crew.ruleVersion,
          signature: sig, periodKey: sessionPeriod ? sessionPeriod.key : null, ledgerId: ledgerId,
          ledger: ledgerView()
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
    var keys = {}, ledgers = {}, sig = null, per = null;
    sessions.forEach(function (s) {
      if (keys[s.crewKey]) bad.push('duplicate_session:' + s.crewKey);
      keys[s.crewKey] = 1;
      if (ledgers[s.ledgerId]) bad.push('shared_ledger:' + s.crewKey);
      ledgers[s.ledgerId] = 1;
      if (sig === null) sig = s.signature; else if (s.signature !== sig) bad.push('signature_differs:' + s.crewKey);
      if (s.signature == null) bad.push('no_market:' + s.crewKey);
      if (per === null) per = s.periodKey; else if (s.periodKey !== per) bad.push('period_differs:' + s.crewKey);
      if (s.periodKey == null) bad.push('no_period:' + s.crewKey);
    });
    if (Object.keys(keys).length !== CREWS.length) bad.push('missing_crew_session');
    return { ok: bad.length === 0, problems: bad, signature: sig, periodKey: per };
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
    makePeriodKey: makePeriodKey,
    periodOf: periodOf,
    periodBounds: periodBounds,
    stableKey: stableKey,
    sharedMarketCheck: sharedMarketCheck
  });

  root.CKQ09 = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
