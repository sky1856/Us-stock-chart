/* ============================================================
   CKQ-10 — 차트 기반 전설 기법 팀원 2인 식별자 · 전략 연결 스캐폴드
   ------------------------------------------------------------
   목적: 승인된 전설 기법 팀원 2명의
     ① 상점 식별자(key)  ② 담당 전략(key)  ③ 규칙 버전  ④ 채용·지급 가드
     ⑤ 실행 멱등 키 · 기간 키
   를 한 곳에 고정한다. 실제 팀원별 신호→체결→지급 경로가 검증되기 전에는
   아무것도 상점에 등록하지 않고, 채용도 지급도 열지 않는다.

   원칙
   · 규칙은 새로 만들지 않는다 — `dot/crew-chart-legend` 커밋 `8ced09e` 의
     `hq/js/hq_crew_chart_legend.mjs`(legendRules)를 주입받아 그대로 쓴다.
     이 파일은 그 모듈을 복사·수정하지 않는다.
   · 팀원당 전략 하나로 고정 — 세션은 생성 시 전략 key 가 잠기고,
     다른 전략 key 로 진입·청산을 바꾸거나 미충족 신호를 대체할 수 없다.
   · 기존 `vcp`(VCP·쌍바닥헌터)·`candle`(캔들 패턴 스캐너)·`momentum` 팀원과
     합치지 않는다. VCP 압축 돌파가는 장악형·쌍바닥 규칙을 쓰지 않는다.
   · 판단·체결·비용·손익·규칙 버전은 팀원별로 분리한다. 공유하는 것은
     같은 시세·기간(같은 봉 배열 + 같은 기간 키)뿐이다.
   · CKQ-09 지적 반영 — 실행마다 **멱등 키(executionKey)** 와 **기간 키(periodKey)** 를
     계산하고, 같은 기간의 다른 창(from/to)은 거부하며, 같은 실행 재시도는
     원장을 다시 쌓지 않고 캐시 결과를 돌려준다(체결 합계 2→4 중복 방지).
     영속 지급 경로는 이 executionKey 를 지갑 원장에 저장해 재기동 뒤에도
     같은 실행을 두 번 지급하지 않아야 한다.
   · 기존 QQQ 일일 등락으로 대신 지급하는 경로를 두지 않는다.
     지급 함수는 '지급 불가'만 돌려주고, 대체 지급 등록은 예외로 막는다.
   · 전략 아이템 효과는 게임머니 계산에만 쓴다(연구용 주문·손익·비교 미적용).
   · 이 파일은 독립 확장 모듈이다 — hq/index.html·index.html 이 로드하지 않는다.
   ============================================================ */
(function (root) {
  'use strict';

  /* ── 1. 규칙 원본(닷 검증 모듈) 고정 ─────────────────────────── */
  var SOURCE = Object.freeze({
    path: 'hq/js/hq_crew_chart_legend.mjs',
    branch: 'dot/crew-chart-legend',
    commit: '8ced09ef73224f83839eade1c0f3a604ea2380a2',
    shortCommit: '8ced09e',
    interface: Object.freeze({ rules: 'legendRules', judge: 'judge', replay: 'replayLegend' }),
    strategies: Object.freeze(['turtle55', 'vcp3'])
  });

  /* ── 2. 체결 계약 — 종가 판단 → 다음 일봉 시가, 청산은 각 규칙의 신호 ──
     단기 팀원(CKQ-09)과 달리 보유기간 상한이 없다. 터틀은 20일 저점 이탈,
     VCP 압축 돌파가는 20일선 이탈로 청산하므로 '신호 청산'이 계약이다. */
  var CONTRACT = Object.freeze({
    decision: 'daily_close',                 /* 판단은 그날 종가까지만 */
    fill: 'next_daily_open',                 /* 체결은 다음 실제 관측 일봉 시가 */
    exit: 'signal_exit_only',
    holdingCap: null,
    timeframe: 'daily',                      /* 분봉·초단타 제외 */
    direction: 'long_only',
    maxOpenPositions: 1,
    pinnedModuleDefaults: Object.freeze({ capital: 10000, fee: 0.0003, slippage: 0.0005 }),
    comparisonBasis: 'unsettled'             /* 슬리피지·투자금 기준은 비교 전 닷과 확정 */
  });

  /* ── 3. 전략 아이템 효과 범위 — 게임머니 계산에만 ─────────────── */
  var ITEM_EFFECT = Object.freeze({
    appliesToGameMoneyOnly: true,
    appliesToResearchOrder: false,
    appliesToResearchPnl: false,
    appliesToStrategyComparison: false
  });

  /* ── 4. 신규 상점 팀원 2인 — 식별자 · 전략 · 규칙 버전 ─────────
     key 는 hq/js/hq_crew.js 의 CREW 에 없는 새 값이다.
     진입·청산 문장은 `hq_crew_chart_legend.mjs` `judge()` 조건을 그대로 옮겼다.
     price·alloc·beta·pay 는 **제안값**이며 상점 반영 전에 대표/닷이 정한다. */
  var CREWS = Object.freeze([
    Object.freeze({
      key: 'lg_turtle',
      nm: '터틀 추세추종가',
      em: '🐢',
      strategyKey: 'turtle55',
      strategyLabel: '터틀 55/20 돌파형',
      ruleVersion: 'ckq10.lg_turtle@turtle-style-long-55-20-v1',
      moduleVersion: 'turtle-style-long-55-20-v1',
      minBars: 55,
      usesVolume: false,
      longOnly: true,
      entryReason: 'prior_55_high_broken',
      exitReason: 'prior_20_low_broken',
      entryRule: '당일 종가가 직전 55일봉(당일 제외) 최고가를 넘으면 진입 판단',
      exitRule: '보유 중 당일 종가가 직전 20일봉(당일 제외) 최저가를 밑돌면 다음 시가에 청산(보유기간 상한 없음)',
      separateFrom: Object.freeze(['momentum', 'vcp', 'candle']),
      skill: '직전 55봉 고점 돌파 · 20봉 저점 이탈 청산 · 롱 전용',
      say: '55일 고점을 종가로 넘으면 다음 시가에 들어가고, 20일 저점을 깨면 나옵니다.',
      proposed: Object.freeze({ price: 2400, alloc: 96000, beta: 1.6, pay: 64 })
    }),
    Object.freeze({
      key: 'lg_vcp',
      nm: 'VCP 압축 돌파가',
      em: '🌀',
      strategyKey: 'vcp3',
      strategyLabel: 'VCP 3단 압축 돌파형',
      ruleVersion: 'ckq10.lg_vcp@vcp-inspired-long-3-stage-v1',
      moduleVersion: 'vcp-inspired-long-3-stage-v1',
      minBars: 24,
      usesVolume: true,
      longOnly: true,
      entryReason: 'three_stage_contraction_breakout',
      exitReason: 'close_below_ma20',
      entryRule: '직전 24봉을 8봉씩 3구간으로 나눠 고저폭이 앞 구간의 85% 이하로 두 번 줄고(3단 수축), 최근 8봉 평균 거래량이 첫 구간의 80% 이하이며, 당일 종가가 최근 8봉 고점과 20일선 위이고 당일 거래량이 최근 8봉 평균의 1.3배 이상일 때 진입 판단',
      exitRule: '보유 중 당일 종가가 20일선 아래로 내려가면 다음 시가에 청산(보유기간 상한 없음)',
      separateFrom: Object.freeze(['candle', 'vcp']),
      skill: '3단 수축(85%씩) + 거래량 80% 이하 감소 + 돌파 거래량 1.3배',
      say: '세 번 조여든 폭과 줄어든 거래량을 확인하고, 돌파 거래량까지 붙을 때만 봅니다.',
      proposed: Object.freeze({ price: 2600, alloc: 104000, beta: 1.8, pay: 72 })
    })
  ]);

  /* ── 5. 채용 가드 — 실제 팀원별 신호·체결·지급 경로 전에는 활성화 금지 ── */
  var RECRUIT = Object.freeze({
    enabled: false,
    listedInShop: false,
    reason: 'payout_path_not_ready',
    requires: 'DOT handover: legend signal → next-open fill → per-crew payout ledger with persisted executionKey'
  });

  function crewByKey(key) {
    for (var i = 0; i < CREWS.length; i++) if (CREWS[i].key === key) return CREWS[i];
    return null;
  }

  function listCrews() {
    return CREWS.map(function (c) {
      return { key: c.key, nm: c.nm, strategyKey: c.strategyKey, ruleVersion: c.ruleVersion, minBars: c.minBars };
    });
  }

  /* ── 6. 기간 키 · 실행 멱등 키 ────────────────────────────────
     periodKey = 실제 봉 날짜로 만든 창 지문 `첫날..끝날#봉수`.
       같은 배열이라도 from/to 가 다르면 다른 기간 키가 나온다(CKQ-09 지적).
     executionKey = 팀원 · 전략 · 규칙 버전 · 시세 지문 · 기간 키 · 자본 · 수수료 · 슬리피지.
       같은 실행을 다시 돌리면 같은 키가 나오고, 원장을 다시 쌓지 않는다. */
  /* 시세 지문 = 봉 수 · 첫날 · 끝날 · **내용 해시**.
     날짜 범위만 같고 값이 다른 종목(같은 거래일 4종목)을 같은 시세로 보지 않는다. */
  function contentHash(rows) {
    var h = 0x811c9dc5;
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var s = r.date + '|' + r.open + '|' + r.high + '|' + r.low + '|' + r.close + '|' + r.volume;
      for (var j = 0; j < s.length; j++) {
        h ^= s.charCodeAt(j);
        h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
      }
    }
    return ('0000000' + h.toString(16)).slice(-8);
  }

  function rowSignature(rows) {
    if (!Array.isArray(rows) || !rows.length) throw new Error('rows_required');
    var a = rows[0], b = rows[rows.length - 1];
    if (!a || !b || typeof a.date !== 'string' || typeof b.date !== 'string') throw new Error('row_dates_required');
    return [rows.length, a.date, b.date, contentHash(rows)].join('|');
  }

  function periodKey(rows, from, to) {
    if (!Array.isArray(rows) || !rows.length) throw new Error('rows_required');
    if (!Number.isInteger(from) || !Number.isInteger(to)) throw new Error('period_bounds_required');
    if (from < 0 || to > rows.length || from >= to) throw new Error('period_out_of_range');
    var a = rows[from], b = rows[to - 1];
    if (!a || !b || typeof a.date !== 'string' || typeof b.date !== 'string') throw new Error('period_dates_missing');
    return a.date + '..' + b.date + '#' + (to - from);
  }

  function terms(opts) {
    opts = opts || {};
    var d = CONTRACT.pinnedModuleDefaults;
    var capital = opts.capital === undefined ? d.capital : opts.capital;
    var fee = opts.fee === undefined ? d.fee : opts.fee;
    var slippage = opts.slippage === undefined ? d.slippage : opts.slippage;
    if (![capital, fee, slippage].every(function (v) { return Number.isFinite(v); }) ||
        capital <= 0 || fee < 0 || fee >= 1 || slippage < 0 || slippage >= 1) {
      throw new Error('invalid_execution_terms');
    }
    return { capital: capital, fee: fee, slippage: slippage };
  }

  function hash32(s) {
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return ('0000000' + h.toString(16)).slice(-8);
  }

  function executionKey(crewKey, rows, from, to, opts) {
    var crew = crewByKey(crewKey);
    if (!crew) throw new Error('unknown legend crew: ' + crewKey);
    var t = terms(opts);
    var pk = periodKey(rows, from, to);
    var base = [crew.key, crew.strategyKey, crew.ruleVersion, rowSignature(rows), pk,
      t.capital, t.fee, t.slippage].join('|');
    return 'exec:' + crew.key + '@' + pk + '@c' + t.capital + '@f' + t.fee + '@s' + t.slippage + '#' + hash32(base);
  }

  /* 실행 멱등 원장 — 프로세스 안에서 같은 실행 키를 다시 계산하지 않는다.
     영속 지급 경로는 이 키를 지갑 원장에 저장해야 재기동 뒤에도 중복 지급이 없다. */
  var RUNS = Object.create(null);

  function runRegistry() {
    var keys = Object.keys(RUNS);
    return {
      count: keys.length,
      entries: keys.map(function (k) {
        return { executionKey: k, crewKey: RUNS[k].crewKey, periodKey: RUNS[k].periodKey, fills: RUNS[k].result.fills.length };
      })
    };
  }

  /* ── 7. 카드 문구 · 상점 등록 계획 · 채용 차단 ───────────────── */
  function usd(v) {
    var n = Math.round(Number(v) || 0);
    return (n < 0 ? '-$' : '$') + String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function shopCardPlan() {
    return CREWS.map(function (c) {
      var p = c.proposed;
      return {
        k: c.key, em: c.em, nm: c.nm,
        price: p.price, alloc: p.alloc, beta: p.beta, pay: p.pay,
        cap: '운용 ' + usd(p.alloc) + ' · 신호 청산 · 일급 ' + usd(p.pay * 0.25),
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
      reason: crewByKey(key) ? RECRUIT.reason : 'unknown_crew'
    };
  }

  function liveRegistrationCheck(lookup) {
    var rows = CREWS.map(function (c) {
      var hit = (typeof lookup === 'function') ? lookup(c.key) : null;
      return { crewKey: c.key, registered: !!hit, hireable: !!hit, listedInShop: !!hit };
    });
    var clean = rows.every(function (r) { return !r.registered; });
    return { ok: clean && RECRUIT.enabled === false, crews: rows, recruitEnabled: RECRUIT.enabled };
  }

  /* ── 8. 지급 가드 — QQQ 공통 등락 대체 지급 금지 ──────────────── */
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
    throw new Error('qqq_fallback_forbidden: 실제 팀원별 체결 원장 없이 공통 등락으로 지급할 수 없다');
  }

  /* ── 9. 규칙 모듈 연결 검사 ─────────────────────────────────── */
  function assertRules(rules, crew) {
    if (!rules || typeof rules !== 'object') throw new Error('rules_module_required');
    if (!rules.legendRules || typeof rules.legendRules !== 'object') throw new Error('legend_rules_missing');
    var mod = rules.legendRules[crew.strategyKey];
    if (!mod) throw new Error('strategy_not_in_source: ' + crew.strategyKey);
    if (mod.version !== crew.moduleVersion) throw new Error('rules_version_mismatch: ' + mod.version);
    if (mod.label !== crew.nm) throw new Error('rules_label_mismatch: ' + mod.label);
    if (mod.minBars !== crew.minBars) throw new Error('rules_minbars_mismatch: ' + mod.minBars);
    if (mod.usesVolume !== crew.usesVolume) throw new Error('rules_volume_flag_mismatch: ' + mod.usesVolume);
    if (typeof rules.judge !== 'function' || typeof rules.replayLegend !== 'function') throw new Error('rules_module_incomplete');
  }

  function checkDecision(d, crew, rows, i) {
    var bad = [];
    var tag = 'decision#' + i;
    if (!d || typeof d !== 'object') return [tag + ' missing'];
    if (d.side !== 'buy' && d.side !== 'sell' && d.side !== 'hold') bad.push(tag + ' side=' + d.side);
    if (d.version !== crew.moduleVersion) bad.push(tag + ' version=' + d.version);
    if (d.decisionDate !== rows[i].date) bad.push(tag + ' decisionDate=' + d.decisionDate);
    if (typeof d.reason !== 'string' || !d.reason) bad.push(tag + ' reason missing');
    if (d.side === 'buy' && d.reason !== crew.entryReason) bad.push(tag + ' entry reason=' + d.reason);
    if (d.side === 'sell' && d.reason !== crew.exitReason) bad.push(tag + ' exit reason=' + d.reason);
    return bad;
  }

  /* 체결 배열을 원장 표준 필드로 옮긴다(원본 fill 은 version·fillPrice 를 쓴다). */
  function normalizeFills(result, crew, rows, from, to) {
    var idx = Object.create(null);
    for (var j = 0; j < rows.length; j++) idx[rows[j].date] = j;
    var opened = null;
    return (result.fills || []).map(function (f) {
      var price = Number.isFinite(f.fillPrice) ? f.fillPrice : f.price;
      var fill = {
        side: f.side,
        reason: f.reason,
        ruleVersion: f.version || f.ruleVersion,
        decisionDate: f.decisionDate,
        fillDate: f.fillDate,
        observedOpen: f.observedOpen,
        price: price,
        units: f.units,
        fee: f.fee,
        netPnl: f.netPnl,
        holdingSessions: f.holdingSessions,
        gameBuffApplied: f.gameBuffApplied
      };
      var di = idx[f.decisionDate], fi = idx[f.fillDate];
      if (Number.isInteger(fi)) fill.fillIndex = fi;
      if (f.side === 'buy' && Number.isInteger(fi)) opened = fi;
      if (f.side === 'sell' && Number.isInteger(fi) && Number.isInteger(opened)) {
        fill.holdingSessions = fi - opened + 1;   /* 진입 체결일 포함 */
        opened = null;
      }
      return fill;
    });
  }

  function checkFillContract(fills, crew, rows, from, to) {
    var bad = [];
    if (!Array.isArray(fills)) return ['fills_missing'];
    var idx = Object.create(null);
    for (var j = 0; j < rows.length; j++) idx[rows[j].date] = j;
    var holding = false;
    fills.forEach(function (f, n) {
      var tag = '#' + n + '(' + f.side + ')';
      if (f.side !== 'buy' && f.side !== 'sell') bad.push(tag + ' unknown side');
      if (f.ruleVersion !== crew.moduleVersion) bad.push(tag + ' ruleVersion=' + f.ruleVersion);
      if (!f.decisionDate || !f.fillDate || !(f.fillDate > f.decisionDate)) bad.push(tag + ' fill not after decision');
      var di = idx[f.decisionDate], fi = idx[f.fillDate];
      if (!Number.isInteger(di)) bad.push(tag + ' decisionDate not in series');
      if (!Number.isInteger(fi)) bad.push(tag + ' fillDate not in series');
      if (Number.isInteger(di) && Number.isInteger(fi) && fi !== di + 1) bad.push(tag + ' fill not next observed bar');
      if (Number.isInteger(di) && (di < from || di >= to)) bad.push(tag + ' decision outside replay window');
      if (!(f.price > 0) || !(f.units > 0) || !(f.fee >= 0)) bad.push(tag + ' bad price/units/fee');
      if (f.side === 'buy' && holding) bad.push(tag + ' buy while position open (long only, single position)');
      if (f.side === 'sell' && !holding) bad.push(tag + ' sell without position');
      if (f.side === 'buy') { holding = true; }
      if (f.side === 'sell') {
        holding = false;
        if (!Number.isFinite(f.netPnl)) bad.push(tag + ' netPnl missing');
        if (!Number.isInteger(f.holdingSessions) || f.holdingSessions < 1) bad.push(tag + ' holdingSessions=' + f.holdingSessions);
      }
      if (f.gameBuffApplied === true) bad.push(tag + ' game buff applied to research pnl');
    });
    return bad;
  }

  var SESSION_SEQ = 0;

  function createSession(crewKey, rules) {
    var crew = crewByKey(crewKey);
    if (!crew) throw new Error('unknown legend crew: ' + crewKey);
    assertRules(rules, crew);

    var sig = null;
    var bound = null;                  /* { period, execution } — 첫 실행에 잠근다 */
    var ledger = { crewKey: crewKey, strategyKey: crew.strategyKey, ruleVersion: crew.ruleVersion,
      runs: 0, deduplicatedRuns: 0, fills: 0, fees: 0, netPnl: 0, endingEquity: null, gameBuffApplied: false };
    var ledgerId = crewKey + ':' + (++SESSION_SEQ);

    function snap() {
      return { fills: ledger.fills, fees: ledger.fees, netPnl: ledger.netPnl, runs: ledger.runs,
        deduplicatedRuns: ledger.deduplicatedRuns, ruleVersion: ledger.ruleVersion, endingEquity: ledger.endingEquity };
    }

    function sameMarket(rows) {
      var s = rowSignature(rows);
      if (sig === null) { sig = s; return s; }
      if (s !== sig) throw new Error('market_mismatch: ' + sig + ' vs ' + s);
      return s;
    }

    return {
      crewKey: crewKey,
      strategyKey: crew.strategyKey,
      ruleVersion: crew.ruleVersion,
      marketSignature: function (rows) { return sameMarket(rows); },
      periodKeyOf: function (rows, from, to) { return periodKey(rows, from, to); },
      executionKeyOf: function (rows, from, to, opts) { return executionKey(crewKey, rows, from, to, opts); },
      /* 판단은 잠긴 전략 key 로만. position 은 청산 판단용 불리언. */
      judge: function (rows, i, position) {
        sameMarket(rows);
        if (!Number.isInteger(i) || i < 0 || i >= rows.length) throw new Error('judge_out_of_range');
        var d = rules.judge(rows, i, crew.strategyKey, !!position);
        var bad = checkDecision(d, crew, rows, i);
        if (bad.length) throw new Error('decision_contract_violation: ' + bad.join('; '));
        return {
          crewKey: crewKey, strategyKey: crew.strategyKey, ruleVersion: crew.ruleVersion,
          bar: i, side: d.side, reason: d.reason, decisionDate: d.decisionDate, gameBuffApplied: false
        };
      },
      replay: function (rows, opts) {
        sameMarket(rows);
        var o = opts || {};
        var from = o.from === undefined ? 0 : o.from;
        var to = o.to === undefined ? rows.length : o.to;
        var pk = periodKey(rows, from, to);
        var t = terms(o);
        var ek = executionKey(crewKey, rows, from, to, t);

        if (bound === null) bound = { period: pk, execution: ek };
        else if (pk !== bound.period) throw new Error('period_mismatch: ' + pk + ' vs ' + bound.period);
        if (ek !== bound.execution) throw new Error('run_key_conflict: same period, different execution terms');

        var seen = RUNS[ek];
        if (seen) {
          ledger.deduplicatedRuns += 1;
          return {
            crewKey: crewKey, strategyKey: crew.strategyKey, ruleVersion: crew.ruleVersion,
            periodKey: pk, executionKey: ek, deduplicated: true, duplicateOf: ek,
            decisions: seen.result.decisions, fills: seen.result.fills,
            endingEquity: seen.result.endingEquity, openPosition: seen.result.openPosition,
            unfilled: seen.result.unfilled, ledger: snap(), gameBuffApplied: false
          };
        }

        var before = JSON.stringify(rows);
        var r = rules.replayLegend(rows, crew.strategyKey, { from: from, to: to, capital: t.capital, fee: t.fee, slippage: t.slippage });
        if (JSON.stringify(rows) !== before) throw new Error('market_mutated: shared series must stay read-only');
        if (!r || typeof r !== 'object') throw new Error('replay_result_missing');
        if (!Array.isArray(r.decisions) || r.decisions.length !== (to - from)) {
          throw new Error('decision_contract_violation: decisions length=' + (r.decisions && r.decisions.length));
        }
        var dbad = [];
        for (var i = from; i < to; i++) dbad = dbad.concat(checkDecision(r.decisions[i - from], crew, rows, i));
        if (dbad.length) throw new Error('decision_contract_violation: ' + dbad.join('; '));

        var fills = normalizeFills(r, crew, rows, from, to);
        var bad = checkFillContract(fills, crew, rows, from, to);
        if (bad.length) throw new Error('fill_contract_violation: ' + bad.join('; '));
        if (!Number.isFinite(r.endingEquity)) throw new Error('fill_contract_violation: endingEquity missing');
        if (typeof r.openPosition !== 'boolean') throw new Error('fill_contract_violation: openPosition missing');
        var holdingAfter = fills.length ? fills[fills.length - 1].side === 'buy' : false;
        if (holdingAfter !== r.openPosition) throw new Error('fill_contract_violation: openPosition inconsistent with fills');

        var result = {
          crewKey: crewKey, strategyKey: crew.strategyKey, ruleVersion: crew.ruleVersion,
          periodKey: pk, executionKey: ek, deduplicated: false,
          decisions: r.decisions, fills: fills,
          endingEquity: r.endingEquity, openPosition: r.openPosition,
          unfilled: r.unfilled || null, gameBuffApplied: false
        };
        RUNS[ek] = { crewKey: crewKey, periodKey: pk, result: result };

        ledger.runs += 1;
        ledger.fills += fills.length;
        ledger.fees += fills.reduce(function (s, f) { return s + (Number(f.fee) || 0); }, 0);
        ledger.netPnl += fills.reduce(function (s, f) { return s + (f.side === 'sell' ? (Number(f.netPnl) || 0) : 0); }, 0);
        ledger.endingEquity = r.endingEquity;
        result.ledger = snap();
        return result;
      },
      assertSameStrategy: function (other) {
        if (other !== crew.strategyKey) throw new Error('cross_strategy_forbidden: ' + crew.strategyKey + ' vs ' + other);
        return true;
      },
      ledger: snap,
      snapshot: function () {
        return {
          crewKey: crewKey, strategyKey: crew.strategyKey, ruleVersion: crew.ruleVersion,
          signature: sig, periodKey: bound ? bound.period : null,
          executionKey: bound ? bound.execution : null, ledgerId: ledgerId, ledger: snap()
        };
      }
    };
  }

  /* 두 세션이 같은 시세·기간 키만 공유하고 원장은 분리됐는지 확인.
     sessions 에는 session.snapshot() 결과를 넣는다. */
  function sharedMarketCheck(sessions) {
    var bad = [];
    if (!Array.isArray(sessions) || sessions.length !== CREWS.length) {
      return { ok: false, problems: ['need_' + CREWS.length + '_sessions'], signature: null, periodKey: null };
    }
    var keys = {}, ledgers = {}, sig = null, pk = null;
    sessions.forEach(function (s) {
      if (keys[s.crewKey]) bad.push('duplicate_session:' + s.crewKey);
      keys[s.crewKey] = 1;
      if (ledgers[s.ledgerId]) bad.push('shared_ledger:' + s.crewKey);
      ledgers[s.ledgerId] = 1;
      if (sig === null) sig = s.signature; else if (s.signature !== sig) bad.push('signature_differs:' + s.crewKey);
      if (pk === null) pk = s.periodKey; else if (s.periodKey !== pk) bad.push('period_differs:' + s.crewKey);
      if (s.signature == null) bad.push('no_market:' + s.crewKey);
      if (s.periodKey == null) bad.push('no_period:' + s.crewKey);
    });
    if (Object.keys(keys).length !== CREWS.length) bad.push('missing_crew_session');
    return { ok: bad.length === 0, problems: bad, signature: sig, periodKey: pk };
  }

  var API = Object.freeze({
    SOURCE: SOURCE,
    CONTRACT: CONTRACT,
    ITEM_EFFECT: ITEM_EFFECT,
    CREWS: CREWS,
    RECRUIT: RECRUIT,
    listCrews: listCrews,
    crewByKey: crewByKey,
    rowSignature: rowSignature,
    periodKey: periodKey,
    executionKey: executionKey,
    runRegistry: runRegistry,
    shopCardPlan: shopCardPlan,
    usd: usd,
    recruitBlocked: recruitBlocked,
    liveRegistrationCheck: liveRegistrationCheck,
    dailyPnl: dailyPnl,
    registerFallback: registerFallback,
    createSession: createSession,
    checkFillContract: checkFillContract,
    normalizeFills: normalizeFills,
    sharedMarketCheck: sharedMarketCheck
  });

  root.CKQ10 = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
