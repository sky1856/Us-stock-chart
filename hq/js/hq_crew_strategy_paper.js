/* ============================================================
   ChoKo QUANT — 전략 체결 팀원 6인 본편 연결 엔진
   ------------------------------------------------------------
   단기 4인(sh_rebound · sh_breakout · sh_engulfing · sh_pullback)
   전설 2인(lg_turtle · lg_vcp)
   고레벨 즉시전력 6인(hl_sh_* 4 · hl_lg_turtle · hl_lg_vcp)

   원칙 (회장님 지시 2026-12-06 — "팀원으로 만들어 넣어" · "#42774 12개월 돌리기 삭제" ·
          "#42791 레벨1 6명 고레벨 6명" · "#42808 전설은 7레벨")
   · 규칙은 새로 만들지 않는다 — 닷이 검증한 두 모듈을 **단일 소스**로 그대로 쓴다.
       hq/js/hq_crew_short_paper.mjs   (dot/ckq-08-short-rules `fd707e2`, 규칙 버전 crew-short-daily-v1)
       hq/js/hq_crew_chart_legend.mjs  (dot/crew-chart-legend `8ced09e`)
     이 파일은 규칙을 복사하지 않고 주입(install)받아 쓰며, 규칙 버전·사유가 다르면 세션을 열지 않는다.
   · 팀원당 전략 하나로 잠근다(cross_strategy_forbidden). 다른 전략으로 대신 거래할 수 없다.
   · 판단은 그날 일봉 종가까지, 체결은 **다음 실제 관측 일봉 시가**. 게임 버프(아이템·레벨)는 손익에 넣지 않는다.
   · **QQQ 공통 등락 대체 지급은 금지.** 이 6인의 하루 손익은 오직
     `settleDay()` 가 계산한 **실제 체결(매도 실현손익)** 이다. 체결이 없는 관망일은 0 G.
     엔진은 '오늘 시장 등락' 값을 읽는 코드·토큰을 두지 않는다(시장 스냅샷을 참조하지 않는다).
   · 정산 멱등 키는 **거래일(barDate)** 이다 — 같은 봉은 몇 번을 다시 계산해도 한 번만 지급한다.
   · 상점 카드(레벨1 6인 + 고레벨 6인)는 hq_crew.js 의 CREW 에 `roster()` 로 붙는다.
   ============================================================ */
(function (root) {
  'use strict';

  /* ── 1. 규칙 원본 고정 ─────────────────────────────────────────────── */
  var SOURCE = Object.freeze({
    short: Object.freeze({
      path: 'hq/js/hq_crew_short_paper.mjs',
      branch: 'dot/ckq-08-short-rules',
      commit: 'fd707e2f7be48d96ac22a3cf056976545d6c0192',
      sha256: '741ba3d6e6ff71448c9ea41952c72e60fa6e44bea9ba266ee4f370b200cf7e6b',
      ruleVersion: 'crew-short-daily-v1',
      strategies: Object.freeze(['rebound', 'breakout', 'engulfing', 'pullback'])
    }),
    analyst: Object.freeze({
      ruleVersion: 'ckq08.analyst.ma20-60.close.v1',
      sha256: '80c83cbf538cfd8609b90e5b859d5fa9fa31b0dab324d1f1f17e933dc8a38f77'
    }),
    legend: Object.freeze({
      path: 'hq/js/hq_crew_chart_legend.mjs',
      branch: 'dot/crew-chart-legend',
      commit: '8ced09ef73224f83839eade1c0f3a604ea2380a2',
      sha256: 'fb1cbf41fcbbd9e91362148fed4ed3970bca88da93268e4dbcb77b8c0f407683',
      strategies: Object.freeze(['turtle55', 'vcp3'])
    })
  });

  /* ── 2. 체결 계약 ────────────────────────────────────────────────── */
  var CONTRACT = Object.freeze({
    decision: 'daily_close',
    fill: 'next_daily_open',
    timeframe: 'daily',
    shortMaxHoldingSessions: 3,          /* CKQ-09: 진입일 포함 세 번째 거래일 시가 청산 */
    legendHoldingCap: null,              /* CKQ-10: 신호 청산 — 보유 상한 없음 */
    pinnedDefaults: Object.freeze({ capital: 10000, fee: 0.0003, slippage: 0.0005 }),
    gameBuff: 'forbidden',               /* 아이템·레벨 버프는 게임머니 계산에만 */
    settlement: 'realized_fills_of_bar', /* 정산 = 그 거래일에 실제 체결된 매도 실현손익 합 */
    idleDay: 0                           /* 관망일(체결 없음) = 0 G */
  });

  var LEDGER_KEY = 'ckq.crew.paper.ledger.v1';       /* 실행(재생) 멱등 원장 — 감사·QA용 */
  var LEDGER_VERSION = 1;
  var DAY_KEY = 'ckq.crew.strategy.days.v1';         /* 정산 기록 — 사람·전략·거래일 단위 */
  var DAY_VERSION = 1;

  /* 정산에 쓰는 종목 — scripts/hq_market.js 가 hq/ckq_market.js 에 같은 4종목·최근 300봉을 넣는다. */
  var SYMBOLS = Object.freeze(['AAPL', 'MSFT', 'NVDA', 'QQQ']);
  var BARS_GLOBAL = 'CKQ_CREW_BARS';

  /* ── 3. 팀원 6인 — 식별자 · 담당 전략 하나 · 규칙 버전 ────────────────
     price·alloc·pay 는 기존 팀원(hq_crew.js) 밸런스에 맞춘 상점 값.
       · 정가 1,250~2,600 = 중급(1,100~1,700)과 상급(1,950~2,750) 사이
       · 운용 44,000~104,000 · 일급(카드 표시) = pay × 25% = 8~18 G/일
     grade 는 두지 않는다 — 레벨1 기본 라인업(고레벨 hl_* 는 아래 highCards()). */
  var CREWS = Object.freeze([
    Object.freeze({
      k: 'sh_rebound', em: '🔁', nm: '급락 반등 전담', module: 'short',
      strategyKey: 'rebound', reason: 'two_down_then_rebound',
      ruleVersion: 'ckq09.sh_rebound@crew-short-daily-v1', minBars: 3,
      price: 1300, alloc: 48000, beta: 1.2, pay: 36,
      cap: '운용 48,000 G · 1~3거래일 · 일급 9 G',
      skill: '2일 연속 급락 · 3% 이탈 · 전일 고가 돌파',
      say: '급락 뒤 첫 반등 신호만 봅니다 — 종가로 판단하고 다음 시가에 들어갑니다.'
    }),
    Object.freeze({
      k: 'sh_breakout', em: '📦', nm: '단기 박스 돌파 전담', module: 'short',
      strategyKey: 'breakout', reason: 'range_breakout',
      ruleVersion: 'ckq09.sh_breakout@crew-short-daily-v1', minBars: 10,
      price: 1450, alloc: 56000, beta: 1.35, pay: 40,
      cap: '운용 56,000 G · 1~3거래일 · 일급 10 G',
      skill: '직전 10봉 8% 박스 · 종가 상단 돌파',
      say: '10봉 박스가 조여든 자리, 상단을 종가로 넘으면 다음 시가에 갑니다.'
    }),
    Object.freeze({
      k: 'sh_engulfing', em: '🕯️', nm: '캔들 반전 전담', module: 'short',
      strategyKey: 'engulfing', reason: 'bullish_engulfing',
      ruleVersion: 'ckq09.sh_engulfing@crew-short-daily-v1', minBars: 1,
      price: 1250, alloc: 44000, beta: 1.15, pay: 32,
      cap: '운용 44,000 G · 1~3거래일 · 일급 8 G',
      skill: '전일 음봉 몸통 장악 양봉',
      say: '전일 몸통을 오늘 양봉이 감싸면 그 자리만 봅니다.'
    }),
    Object.freeze({
      k: 'sh_pullback', em: '🪜', nm: '상승 추세 눌림목 전담', module: 'short',
      strategyKey: 'pullback', reason: 'trend_pullback_resumes',
      ruleVersion: 'ckq09.sh_pullback@crew-short-daily-v1', minBars: 24,
      price: 1600, alloc: 72000, beta: 1.4, pay: 48,
      cap: '운용 72,000 G · 1~3거래일 · 일급 12 G',
      skill: '20일선 상승 · 2일 눌림 후 반등 · 박스 상단 미돌파',
      say: '20일선이 오르는 종목에서 이틀 눌린 반등만 받습니다.'
    }),
    Object.freeze({
      k: 'lg_turtle', em: '🐢', nm: '터틀 추세추종가', module: 'legend',
      strategyKey: 'turtle55', ruleVersionSuffix: 'turtle-style-long-55-20-v1',
      ruleVersion: 'ckq10.lg_turtle@turtle-style-long-55-20-v1', minBars: 55, usesVolume: false,
      price: 2400, alloc: 96000, beta: 1.5, pay: 64,
      cap: '운용 96,000 G · 신호 청산 · 일급 16 G',
      skill: '직전 55봉 고점 돌파 · 직전 20봉 저점 이탈 청산',
      say: '55봉 고점을 넘으면 사고, 20봉 저점을 깨면 팝니다 — 추세는 길게 태웁니다.'
    }),
    Object.freeze({
      k: 'lg_vcp', em: '💠', nm: 'VCP 압축 돌파가', module: 'legend',
      strategyKey: 'vcp3', ruleVersionSuffix: 'vcp-inspired-long-3-stage-v1',
      ruleVersion: 'ckq10.lg_vcp@vcp-inspired-long-3-stage-v1', minBars: 24, usesVolume: true,
      price: 2600, alloc: 104000, beta: 1.55, pay: 72,
      cap: '운용 104,000 G · 신호 청산 · 일급 18 G',
      skill: '3단 변동성 수축 85% · 거래량 감소 · 돌파 거래량 1.3배',
      say: '변동성이 세 번 조여든 뒤 거래량과 함께 넘는 자리만 봅니다.'
    })
  ]);

  /* ── 4. 고레벨 즉시전력 6인 — 원 직종(base)의 사진·성향·전략 엔진 그대로, 시작 레벨만 높다 ──
     회장님 지시 #42808: 전설 2인은 **반드시 Lv.7**, 단기 4인은 기존 체계의 Lv.5(경력×3.2 배수).
     성과 보수는 기존 hl_* 와 같은 등급식(Lv.5 18% · Lv.7 20%)을 hq_crew.js 가 그대로 적용한다. */
  var HIGH_GRADE = Object.freeze({ short: 5, legend: 7 });
  var HIGH_MULT = Object.freeze({ 5: 3.2, 7: 5.0 });

  function highCards() {
    return CREWS.map(function (c) {
      var g = HIGH_GRADE[c.module];
      var nm = c.nm + (g >= 7 ? ' · 마스터' : ' · 시니어');
      return ({
        k: 'hl_' + c.k, base: c.k, grade: g, em: c.em, nm: nm,
        price: Math.round(c.price * HIGH_MULT[g] / 10) * 10,
        alloc: c.alloc, beta: c.beta, pay: c.pay,
        cap: (g >= 7 ? 'Lv.7 전설 영입' : 'Lv.5 경력 영입') + ' · ' + c.cap,
        skill: c.skill + (g >= 7 ? ' · 전설 등급 즉시전력' : ' · 고레벨 즉시전력'),
        say: c.say,
        strategy: true, module: c.module, strategyKey: c.strategyKey,
        ruleVersion: c.ruleVersion, minBars: c.minBars, usesVolume: c.usesVolume
      });
    });
  }

  var HIGHS = highCards();

  /* ── 5. 채용 — 이제 실제로 열려 있다(회장님 지시). QQQ 대체 지급 금지는 그대로 ── */
  var RECRUIT = Object.freeze({
    enabled: true,
    listedInShop: true,
    reason: 'strategy_fill_settlement',
    settlement: '그 거래일에 실제 체결된 매도 실현손익만 지급 · 체결 없는 관망일 0 G'
  });

  var EXISTING_ANALYST_KEYS = Object.freeze(['analyst', 'hl_analyst3', 'hl_analyst5', 'hl_analyst7']);
  function crewByKey(k) {
    if (EXISTING_ANALYST_KEYS.indexOf(k) >= 0) return {
      k: k, module: 'analyst', strategyKey: 'ma20_60',
      ruleVersion: SOURCE.analyst.ruleVersion,
      ruleVersionSuffix: SOURCE.analyst.ruleVersion,
      minBars: 59, usesVolume: false
    };
    for (var i = 0; i < CREWS.length; i++) if (CREWS[i].k === k) return CREWS[i];
    for (var j = 0; j < HIGHS.length; j++) if (HIGHS[j].k === k) return HIGHS[j];
    return null;
  }

  /* hq_crew.js 의 CREW 에 그대로 push 할 카드 — strategy:true = 실체결 정산(QQQ 등락 지급 금지) */
  function roster() {
    var base = CREWS.map(function (c) {
      return {
        k: c.k, em: c.em, nm: c.nm,
        price: c.price, alloc: c.alloc, beta: c.beta, pay: c.pay,
        cap: c.cap, skill: c.skill, say: c.say,
        strategy: true, locked: '',
        strategyKey: c.strategyKey, ruleVersion: c.ruleVersion, minBars: c.minBars,
        base: null
      };
    });
    var high = HIGHS.map(function (c) {
      return {
        k: c.k, em: c.em, nm: c.nm, base: c.base, grade: c.grade,
        price: c.price, alloc: c.alloc, beta: c.beta, pay: c.pay,
        cap: c.cap, skill: c.skill, say: c.say,
        strategy: true, locked: '',
        strategyKey: c.strategyKey, ruleVersion: c.ruleVersion, minBars: c.minBars
      };
    });
    return base.concat(high);
  }

  /* ── 6. 규칙 주입 — 단일 소스 검증 ─────────────────────────────────── */
  var RULES = { short: null, legend: null, problems: ['rules_not_installed'] };

  function installShort(R) {
    var p = [];
    if (!R || typeof R !== 'object') return ['short_rules_missing'];
    if (R.ruleVersion !== SOURCE.short.ruleVersion) p.push('short_version:' + R.ruleVersion);
    if (typeof R.entrySignal !== 'function') p.push('short_entrySignal_missing');
    if (typeof R.replay !== 'function') p.push('short_replay_missing');
    SOURCE.short.strategies.forEach(function (s) {
      if (!R.strategies || !R.strategies[s]) p.push('short_strategy_missing:' + s);
    });
    return p;
  }

  function installLegend(R) {
    var p = [];
    if (!R || typeof R !== 'object') return ['legend_rules_missing'];
    if (typeof R.judge !== 'function') p.push('legend_judge_missing');
    if (typeof R.replayLegend !== 'function') p.push('legend_replay_missing');
    CREWS.forEach(function (c) {
      if (c.module !== 'legend') return;
      var r = R.legendRules && R.legendRules[c.strategyKey];
      if (!r) { p.push('legend_rule_missing:' + c.strategyKey); return; }
      if (r.version !== c.ruleVersionSuffix) p.push('legend_version:' + c.strategyKey + '=' + r.version);
      if (r.minBars !== c.minBars) p.push('legend_minBars:' + c.strategyKey + '=' + r.minBars);
      if (!!r.usesVolume !== !!c.usesVolume) p.push('legend_usesVolume:' + c.strategyKey);
    });
    return p;
  }

  /* boot 가 두 ESM 모듈을 동적 import 해서 넘긴다. 하나라도 어긋나면 전부 비활성(안전측). */
  function install(bundle) {
    var b = bundle || {};
    var p = [];
    p = p.concat(installShort(b.short));
    p = p.concat(installLegend(b.legend));
    if (p.length) {
      RULES = { short: null, legend: null, problems: p };
      return { ok: false, problems: p };
    }
    RULES = { short: b.short, legend: b.legend, problems: [] };
    return { ok: true, problems: [] };
  }

  function rulesReady() { return !!(RULES.short && RULES.legend); }
  function rulesState() { return { ready: rulesReady(), problems: RULES.problems.slice(), source: SOURCE }; }

  function rulesFor(crew) {
    if (!rulesReady()) throw new Error('rules_not_installed: ' + RULES.problems.join(','));
    if (crew.module === 'analyst') return {replayLegend: replayAnalyst};
    var R = RULES[crew.module];
    if (!R) throw new Error('rules_module_missing: ' + crew.module);
    return R;
  }

  /* ── 7. 시세·기간 키 ─────────────────────────────────────────────── */
  var DATE_RE = /^(\d{4}-\d{2}-\d{2})/;

  function normDate(v, what) {
    if (typeof v !== 'string' || !v.trim()) throw new Error('period_invalid: ' + what + ' date required');
    var m = DATE_RE.exec(v.trim());
    if (!m) throw new Error('period_invalid: ' + what + ' must be YYYY-MM-DD, got ' + v);
    return m[1];
  }

  function makePeriodKey(period) {
    if (!period || typeof period !== 'object') throw new Error('period_required: {from, to}');
    if (period.from == null || period.to == null) throw new Error('period_required: from and to are required');
    var from = normDate(period.from, 'from'), to = normDate(period.to, 'to');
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

  /* 날짜 기간 → 봉 인덱스 창 [from, to). 원본 모듈은 인덱스를 받는다. */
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

  function seriesHash(rows) {
    var s = '';
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i] || {};
      s += r.date + '|' + r.open + '|' + r.high + '|' + r.low + '|' + r.close + '|' + r.volume + ';';
    }
    var h = 0x811c9dc5;
    for (var j = 0; j < s.length; j++) {
      h ^= s.charCodeAt(j);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return ('00000000' + h.toString(16)).slice(-8);
  }

  /* 시세 신원 = 봉 수 · 첫날 · 끝날 · 내용 해시 — 같은 날짜 범위의 다른 종목도 구분한다. */
  function rowSignature(rows) {
    if (!Array.isArray(rows) || !rows.length) throw new Error('rows_required');
    var a = rows[0], b = rows[rows.length - 1];
    return [rows.length, a && a.date, b && b.date, 'h:' + seriesHash(rows)].join('|');
  }

  function stableKey(v) {
    if (v === undefined || v === null) return 'null';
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

  /* ── 8. 체결 계약 검사 — 판단 다음 **실제 관측 봉** 시가 체결인지까지 본다 ── */
  function dateIndex(rows) {
    var m = {};
    for (var i = 0; i < rows.length; i++) m[String(rows[i].date).slice(0, 10)] = i;
    return m;
  }

  function normalizeFills(result, rows, crew) {
    var idx = dateIndex(rows), open = null, out = [];
    (result.fills || []).forEach(function (f) {
      var dd = String(f.decisionDate || '').slice(0, 10);
      var fd = String(f.fillDate || '').slice(0, 10);
      var price = (f.price != null) ? Number(f.price) : Number(f.fillPrice);
      var h = null;
      if (f.side === 'sell' && open != null && idx[fd] != null) h = idx[fd] - open + 1;
      if (f.side === 'buy') open = idx[fd];
      out.push({
        side: f.side,
        decisionDate: dd, fillDate: fd,
        decisionBar: idx[dd], fillBar: idx[fd],
        price: price, units: Number(f.units), fee: Number(f.fee),
        observedOpen: (f.observedOpen == null) ? null : Number(f.observedOpen),
        netPnl: (typeof f.netPnl === 'number' && isFinite(f.netPnl)) ? f.netPnl : null,
        holdingSessions: (f.holdingSessions != null) ? f.holdingSessions : h,
        reason: f.reason, ruleVersion: f.ruleVersion || f.version
      });
    });
    return out;
  }

  function checkFills(rows, crew, result) {
    var bad = [], idx = dateIndex(rows), pos = null;
    if (!result || !Array.isArray(result.fills)) return ['fills_missing'];
    if (result.gameBuffApplied === true) bad.push('game_buff_applied');
    result.fills.forEach(function (f, n) {
      var tag = '#' + n + '(' + f.side + ')';
      var dd = String(f.decisionDate || '').slice(0, 10), fd = String(f.fillDate || '').slice(0, 10);
      var price = (f.price != null) ? Number(f.price) : Number(f.fillPrice);
      if (f.side !== 'buy' && f.side !== 'sell') bad.push(tag + ' unknown side');
      if (!dd || !fd || !(fd > dd)) bad.push(tag + ' fill not after decision');
      if (idx[dd] == null || idx[fd] == null) bad.push(tag + ' date outside series');
      else if (idx[fd] !== idx[dd] + 1) bad.push(tag + ' fill is not the next observed session');
      if (!(price > 0) || !(Number(f.units) > 0) || !(Number(f.fee) >= 0)) bad.push(tag + ' bad price/units/fee');
      if (f.observedOpen != null) {
        var slip = (f.side === 'buy' ? 1 + CONTRACT.pinnedDefaults.slippage : 1 - CONTRACT.pinnedDefaults.slippage);
        if (Math.abs(Number(f.observedOpen) * slip - price) > 1e-6) bad.push(tag + ' price is not the observed open ± slippage');
      }
      var rv = f.ruleVersion || f.version;
      if (crew.module === 'short') {
        if (rv !== SOURCE.short.ruleVersion) bad.push(tag + ' ruleVersion=' + rv);
        if (f.side === 'sell') {
          if (!Number.isInteger(f.holdingSessions) || f.holdingSessions < 1 || f.holdingSessions > CONTRACT.shortMaxHoldingSessions) {
            bad.push(tag + ' holdingSessions=' + f.holdingSessions);
          }
          if (!isFinite(Number(f.netPnl))) bad.push(tag + ' netPnl missing');
        }
      } else {
        if (rv !== crew.ruleVersionSuffix) bad.push(tag + ' ruleVersion=' + rv);
        if (f.side === 'sell') {
          var held = f.holdingSessions;
          if (held != null && (!Number.isInteger(held) || held < 1)) bad.push(tag + ' holdingSessions=' + held);
          if (!isFinite(Number(f.netPnl))) bad.push(tag + ' netPnl missing');
        }
      }
      if (f.side === 'buy' && pos) bad.push(tag + ' second buy while holding');
      if (f.side === 'sell' && !pos) bad.push(tag + ' sell without position');
      pos = (f.side === 'buy');
    });
    if (typeof result.openPosition !== 'boolean') bad.push('openPosition missing');
    else if (!!pos !== result.openPosition) bad.push('openPosition does not match last fill');
    if (!isFinite(Number(result.endingEquity))) bad.push('endingEquity missing');
    return bad;
  }

  function totalsOf(fills) {
    var t = { fills: fills.length, buys: 0, sells: 0, fees: 0, netPnl: 0 };
    fills.forEach(function (f) {
      if (f.side === 'buy') t.buys++; else t.sells++;
      t.fees += Number(f.fee) || 0;
      if (f.side === 'sell') t.netPnl += Number(f.netPnl) || 0;
    });
    t.fees = Math.round(t.fees * 1e6) / 1e6;
    t.netPnl = Math.round(t.netPnl * 1e6) / 1e6;
    return t;
  }

  /* ── 9. 한 번의 재생 계산(원장 쓰기 없음) ────────────────────────────
     run() 과 settleDay() 가 **같은 함수**를 쓴다 — 화면·정산·감사가 같은 숫자를 본다. */
  // CKQ-08 thresholds, with the same cash and cost convention as the six game strategies.
  function replayAnalyst(rows, key, o) {
    var from = o.from, to = o.to, cap = Number(o.capital ?? CONTRACT.pinnedDefaults.capital),
        fee = Number(o.fee ?? CONTRACT.pinnedDefaults.fee), slip = Number(o.slippage ?? CONTRACT.pinnedDefaults.slippage);
    if (key !== 'ma20_60' || !Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from >= to || to > rows.length ||
        ![cap, fee, slip].every(Number.isFinite) || cap <= 0 || fee < 0 || fee >= 1 || slip < 0 || slip >= 1) throw Error('invalid_analyst_replay');
    var cash=cap, units=0, basis=0, order=null, sum20=0, sum60=0, fills=[], decisions=[];
    var start = Math.max(0, from-59);
    for (var i=start; i<to; i++) {
      var r=rows[i], nd=i-start+1;
      if (!r || ![r.open, r.close].every(function(v){return Number.isFinite(v) && v>0;}) ||
          (i>start && r.date<=rows[i-1].date)) throw Error('invalid_analyst_market');
      sum20+=r.close;sum60+=r.close;
      if(nd>20)sum20-=rows[i-20].close;
      if(nd>60)sum60-=rows[i-60].close;
      if (i<from) continue;
      if (order) {
        var buy=order.side==='buy', price=r.open*(1+(buy?slip:-slip));
        if(buy){basis=cash;units=cash/(price*(1+fee));cash=0;}
        var charge=units*price*fee, fill={
          side:order.side,decisionDate:order.decisionDate,fillDate:r.date,price:price,units:units,
          fee:charge,observedOpen:r.open,reason:order.reason,ruleVersion:SOURCE.analyst.ruleVersion
        };
        if(!buy){cash=units*price-charge;fill.netPnl=cash-basis;units=0;basis=0;}
        fills.push(fill);order=null;
      }
      var ma20=sum20/20,ma60=sum60/60;
      if(nd>=60){
        if(units>0 && r.close<ma20)order={side:'sell',reason:'below_ma20',decisionDate:r.date};
        else if(units===0 && r.close>ma20 && r.close>ma60)order={side:'buy',reason:'above_ma20_ma60',decisionDate:r.date};
      }
      decisions.push(order || {side:'hold',decisionDate:r.date});
    }
    return {fills:fills,decisions:decisions,endingEquity:cash+units*rows[to-1].close,openPosition:units>0,gameBuffApplied:false};
  }
  function compute(crew, ticker, rows, opts) {
    var rules = rulesFor(crew);
    var o = opts || {};
    var p = makePeriodKey(o);
    var win = periodBounds(rows, p);
    var sym = String(ticker || '').trim().toUpperCase();
    if (!sym) throw new Error('ticker_required');
    var src = optsWithoutIdempotency(o);
    src.from = win.from;
    src.to = win.to;
    var before = JSON.stringify(rows);
    var r = (crew.module === 'short')
      ? rules.replay(rows, crew.strategyKey, src)
      : rules.replayLegend(rows, crew.strategyKey, src);
    if (JSON.stringify(rows) !== before) throw new Error('market_mutated: shared series must stay read-only');
    var bad = checkFills(rows, crew, r);
    if (bad.length) throw new Error('fill_contract_violation: ' + bad.join('; '));
    var fills = normalizeFills(r, rows, crew);
    return {
      crewKey: crew.k, ticker: sym, strategyKey: crew.strategyKey, ruleVersion: crew.ruleVersion,
      period: { from: p.from, to: p.to, key: p.key },
      bars: { from: win.from, toExclusive: win.to },
      marketSignature: rowSignature(rows), sourceHash: SOURCE[crew.module].sha256,
      decidedBars: (r.decisions || []).length,
      fills: fills, totals: totalsOf(fills),
      endingEquity: Number(r.endingEquity),
      openPosition: !!r.openPosition,
      maxDrawdown: (r.maxDrawdown == null) ? null : Number(r.maxDrawdown),
      capital: Number((opts || {}).capital || CONTRACT.pinnedDefaults.capital),
      gameBuffApplied: false, settlement: CONTRACT.settlement
    };
  }

  /* ── 10. 실행 — 한 번의 재생 = 한 원장 기록 ─────────────────────────
     run(crewKey, ticker, rows, {from,to,idempotencyKey?, fee?, slippage?, capital?})
     · 같은 실행을 다시 부르면 저장된 결과를 돌려주고 원장은 그대로(duplicate:true)
     · 같은 키에 다른 시세·기간·옵션이 오면 idempotency_conflict
     · 이 함수 자체는 지급하지 않는다 — 지급은 settleDay() 의 거래일 기록으로만. */
  function run(crewKey, ticker, rows, opts) {
    var crew = crewByKey(crewKey);
    if (!crew) throw new Error('unknown_crew: ' + crewKey);
    var o = opts || {};
    var p = makePeriodKey(o);
    var explicit = (o.idempotencyKey == null) ? null : String(o.idempotencyKey);
    if (explicit !== null && !explicit.trim()) throw new Error('idempotency_key_invalid: empty');
    var optsFp = stableKey(optsWithoutIdempotency(o));
    var sym = String(ticker || '').trim().toUpperCase();
    if (!sym) throw new Error('ticker_required');
    var win = periodBounds(rows, p);
    var base = crewKey + '|' + sym + '|' + p.key;
    var execKey = base + '|' + (explicit !== null ? 'id:' + explicit : 'auto:' + optsFp);
    var fingerprint = rowSignature(rows) + '|' + p.key + '|' + win.from + '-' + win.to + '|' + optsFp + '|' + crew.ruleVersion;

    var store = readLedger();
    var hit = store.executions[execKey];
    if (hit) {
      if (hit.fingerprint !== fingerprint) {
        throw new Error('idempotency_conflict: ' + execKey + ' reused with different series/period/options');
      }
      var again = clone(hit);
      again.duplicate = true;
      again.ledgerApplied = false;
      return again;
    }

    var out = compute(crew, sym, rows, o);
    out.executionKey = execKey;
    out.fingerprint = fingerprint;
    out.recordedAt = new Date().toISOString();
    out.duplicate = false;
    out.ledgerApplied = true;
    store.executions[execKey] = out;
    store.order.push(execKey);
    store.updatedAt = out.recordedAt;
    writeLedger(store);
    return clone(out);
  }

  /* ── 11. localStorage 원장 — 실행 원장 + 정산 기록(거래일 키) ────────── */
  function storage() {
    try {
      var s = root.localStorage;
      if (s && typeof s.getItem === 'function') return s;
    } catch (e) {}
    return null;
  }

  var MEM = null;         /* localStorage 가 없는 환경(파일 직접 열기·테스트)의 단일 메모리 장부 */
  var MEM_DAY = null;

  function emptyLedger() { return { v: LEDGER_VERSION, updatedAt: null, executions: {}, order: [] }; }

  function readLedger() {
    var s = storage();
    if (!s) return MEM ? clone(MEM) : emptyLedger();
    try {
      var raw = s.getItem(LEDGER_KEY);
      if (!raw) return emptyLedger();
      var o = JSON.parse(raw);
      if (!o || o.v !== LEDGER_VERSION || typeof o.executions !== 'object') return emptyLedger();
      if (!Array.isArray(o.order)) o.order = Object.keys(o.executions);
      return o;
    } catch (e) { return emptyLedger(); }
  }

  function writeLedger(L) {
    var s = storage();
    if (!s) { MEM = clone(L); return true; }
    try { s.setItem(LEDGER_KEY, JSON.stringify(L)); return true; } catch (e) { MEM = clone(L); return false; }
  }

  function emptyDays() { return { v: DAY_VERSION, updatedAt: null, days: {}, order: [] }; }

  function readDays() {
    var s = storage();
    if (!s) return MEM_DAY ? clone(MEM_DAY) : emptyDays();
    try {
      var raw = s.getItem(DAY_KEY);
      if (!raw) return emptyDays();
      var o = JSON.parse(raw);
      if (!o || o.v !== DAY_VERSION || typeof o.days !== 'object') return emptyDays();
      if (!Array.isArray(o.order)) o.order = Object.keys(o.days);
      return o;
    } catch (e) { return emptyDays(); }
  }

  function writeDays(D) {
    var s = storage();
    if (!s) { MEM_DAY = clone(D); return true; }
    try { s.setItem(DAY_KEY, JSON.stringify(D)); return true; } catch (e) { MEM_DAY = clone(D); return false; }
  }

  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function r2(v) { return Math.round(Number(v) * 100) / 100; }

  /* ── 12. 정산용 일봉 — 검색기와 같은 data.js 봉(hq/ckq_market.js 의 CKQ_CREW_BARS) ──
     window.MARKET(series/dates)이 있는 검색기·QA 환경도 그대로 받는다. */
  function barsSource() {
    var b = root[BARS_GLOBAL];
    if (b && Array.isArray(b.dates) && b.dates.length && b.symbols && typeof b.symbols === 'object') return b;
    var M = root.MARKET;
    if (M && Array.isArray(M.dates) && M.series) return { fromMarket: true, dates: M.dates, series: M.series, asOf: M.asOf };
    return null;
  }

  function barsInfo() {
    var b = barsSource();
    if (!b) return { ready: false, reason: 'bars_unavailable' };
    var dates = b.dates || [];
    return {
      ready: dates.length > 0, asOf: String(b.asOf || (dates[dates.length - 1] || '')).slice(0, 10),
      bars: dates.length, symbols: b.fromMarket ? Object.keys(b.series).filter(function (t) { return SYMBOLS.indexOf(t) >= 0; }) : Object.keys(b.symbols),
      source: b.fromMarket ? 'MARKET' : ('window.' + BARS_GLOBAL)
    };
  }

  function rowsOfBars(b, sym) {
    if (b.fromMarket) {
      var s = b.series[sym];
      if (!s || !Array.isArray(s.c)) return null;
      var off = Number(s.off) || 0, out = [];
      for (var i = 0; i < s.c.length; i++) {
        out.push({
          date: b.dates[off + i], open: s.o[i], high: s.h[i], low: s.l[i],
          close: s.c[i], volume: (s.v ? s.v[i] : null)
        });
      }
      return out;
    }
    var x = b.symbols[sym];
    if (!x || !Array.isArray(x.c) || !x.c.length) return null;
    var rows = [];
    for (var k = 0; k < x.c.length; k++) {
      rows.push({
        date: String(b.dates[k] || '').slice(0, 10),
        open: x.o[k], high: x.h[k], low: x.l[k], close: x.c[k], volume: x.v ? x.v[k] : null
      });
    }
    return rows;
  }

  /* ── 13. 하루 정산 — 그 거래일에 실제로 체결된 매도 실현손익만 ──────────
     settleDay(personId, crewKey, {capital, symbols?, barDate?, fee?, slippage?, record=true})
       · 종목마다 capital/종목수 만큼 실제 자본을 넣고 엔진을 돌린다(임의 배율 없음).
       · realized = fillDate == barDate 인 **매도** 체결의 netPnl 합. 매수만 있었던 날 = 0.
       · 기록 키 = personId|crewKey|barDate — 같은 봉은 몇 번을 다시 계산해도 한 번만.
       · record:false 는 계산만(미리보기) — 기록을 남기지 않는다. */
  function settleDay(personId, crewKey, opts) {
    var crew = crewByKey(crewKey);
    if (!crew) return { ok: false, reason: 'unknown_crew', realized: 0, fills: [] };
    var o = opts || {};
    var pid = String(personId == null ? '' : personId);
    if (!pid) return { ok: false, reason: 'person_required', realized: 0, fills: [] };
    var b = barsSource();
    if (!b) return { ok: false, reason: 'bars_unavailable', realized: 0, fills: [], crewKey: crewKey };
    if (!rulesReady()) return { ok: false, reason: 'rules_not_installed', realized: 0, fills: [], crewKey: crewKey, problems: RULES.problems.slice() };

    var dates = b.dates || [];
    var barDate = String(o.barDate || dates[dates.length - 1] || '').slice(0, 10);
    var di = dates.map(function (d) { return String(d).slice(0, 10); }).indexOf(barDate);
    if (di < 0) return { ok: false, reason: 'bar_date_not_in_bars', barDate: barDate, realized: 0, fills: [] };

    var capital = Number(o.capital);
    if (!isFinite(capital) || capital <= 0) {
      return { ok: false, reason: 'capital_required', barDate: barDate, realized: 0, fills: [], crewKey: crewKey };
    }
    var syms = (Array.isArray(o.symbols) && o.symbols.length ? o.symbols : SYMBOLS)
      .map(function (t) { return String(t).toUpperCase(); });

    var key = pid + '|' + crew.k + '|' + barDate;
    var store = readDays();
    var hit = store.days[key];
    if (hit) {
      var dup = clone(hit);
      dup.duplicate = true;
      dup.recorded = true;
      return dup;
    }

    var per = capital / syms.length;
    var fills = [], realized = 0, used = [], skipped = [];
    syms.forEach(function (sym) {
      var rows = rowsOfBars(b, sym);
      if (!rows || !rows.length) { skipped.push(sym + ':no_bars'); return; }
      /* 창 = 최근 300봉(터틀 55봉 워밍업 포함) ~ 오늘 봉 */
      var win = rows.slice(Math.max(0, rows.length - 300));
      if (String(win[win.length - 1].date).slice(0, 10) !== barDate) { skipped.push(sym + ':bar_mismatch'); return; }
      var fromDay=win[0].date;
      if(crew.module==='analyst'){
        var activation=String(o.analystAfter||'2026-12-06').slice(0,10);
        if(!/^\d{4}-\d{2}-\d{2}$/.test(activation)) return;
        if(barDate<=activation){used.push(sym);return;} // No trades predating rollout or hiring.
        var first=win.findIndex(function(r){return r.date>activation;});
        if(first<59){skipped.push(sym+':analyst_start_history_unavailable');return;}
        fromDay=win[first].date;
      }
      var out;
      try {
        out = compute(crew, sym, win, {
          from: fromDay, to: barDate, capital: per,
          fee: o.fee, slippage: o.slippage
        });
      } catch (e) {
        skipped.push(sym + ':' + String((e && e.message) || e).slice(0, 60));
        return;
      }
      used.push(sym);
      out.fills.forEach(function (f) {
        if (f.side !== 'sell' || f.fillDate !== barDate) return;
        var v = Number(f.netPnl);
        if (!isFinite(v)) return;
        realized += v;
        fills.push({
          symbol: sym, side: 'sell', decisionDate: f.decisionDate, fillDate: f.fillDate,
          price: f.price, units: f.units, fee: r2(f.fee), netPnl: r2(v),
          holdingSessions: f.holdingSessions, reason: f.reason
        });
      });
    });

    if (!used.length) {
      return { ok: false, reason: 'no_symbol_available', barDate: barDate, realized: 0, fills: [], skipped: skipped, crewKey: crew.k };
    }

    var rec = {
      ok: true, personId: pid, crewKey: crew.k, strategyKey: crew.strategyKey, ruleVersion: crew.ruleVersion,
      barDate: barDate, capital: r2(capital), perSymbol: r2(per), symbols: used, skipped: skipped,
      realized: r2(realized), fills: fills, fillsCount: fills.length,
      idle: fills.length === 0, sourceHash: SOURCE[crew.module].sha256,
      settlement: CONTRACT.settlement, gameBuffApplied: false,
      qqqFallbackUsed: false, marketContextRead: false,
      recordedAt: new Date().toISOString(), duplicate: false, recorded: false
    };
    if (o.record !== false) {
      store.days[key] = rec;
      store.order.push(key);
      while (store.order.length > 600) {           /* 오래된 기록 정리 — 개인·전략·거래일당 1건 */
        var old = store.order.shift();
        delete store.days[old];
      }
      store.updatedAt = rec.recordedAt;
      writeDays(store);
      rec.recorded = true;
    }
    return clone(rec);
  }

  /* 그 사람·그 전략의 가장 최근 정산 기록(오늘 봉이 아니어도 '마지막 지급' 확인용) */
  function dayRecord(personId, crewKey) {
    var D = readDays(), pid = String(personId == null ? '' : personId), best = null;
    D.order.forEach(function (k) {
      var e = D.days[k];
      if (!e || e.personId !== pid || e.crewKey !== crewKey) return;
      if (!best || String(e.barDate) >= String(best.barDate)) best = e;
    });
    return best ? clone(best) : null;
  }

  function dayRecordForBar(personId, crewKey, barDate) {
    var D = readDays();
    var e = D.days[String(personId) + '|' + crewKey + '|' + String(barDate).slice(0, 10)];
    return e ? clone(e) : null;
  }

  // Read settled strategy sells only. The replay ledger and game-G log are separate.
  function settledSells(personId, crewKey) {
    var crew = crewByKey(crewKey), pid = String(personId || '');
    if (!pid || !crew || crew.k !== crewKey) return [];
    var D = readDays(), rows = [], seen = new Set();
    D.order.forEach(function (key) {
      if (seen.has(key)) return;
      seen.add(key);
      var e = D.days[key];
      if (!e || e.ok !== true || e.personId !== pid || e.crewKey !== crewKey ||
          e.settlement !== CONTRACT.settlement || e.gameBuffApplied !== false ||
          e.qqqFallbackUsed !== false || !Array.isArray(e.fills) ||
          key !== pid + '|' + crewKey + '|' + e.barDate) return;
      e.fills.forEach(function (f) {
        if (!f || f.side !== 'sell' || f.fillDate !== e.barDate ||
            !/^\d{4}-\d{2}-\d{2}$/.test(f.fillDate) ||
            !/^[A-Z][A-Z0-9.\-]{0,11}$/.test(f.symbol) ||
            !Number.isFinite(f.netPnl) || !Number.isFinite(f.price) || f.price <= 0 ||
            !Number.isFinite(f.units) || f.units <= 0) return;
        rows.push({ date: f.fillDate, symbol: f.symbol, price: f.price, units: f.units,
          netPnl: f.netPnl, fee: Number.isFinite(f.fee) && f.fee >= 0 ? f.fee : null, ruleVersion: e.ruleVersion });
      });
    });
    return rows.sort(function (a,b) { return b.date.localeCompare(a.date); });
  }

  function ledgerSummary() {
    var L = readLedger(), per = {}, tot = { executions: 0, fills: 0, netPnl: 0, fees: 0 };
    L.order.forEach(function (k) {
      var e = L.executions[k];
      if (!e) return;
      var a = per[e.crewKey] || (per[e.crewKey] = { crewKey: e.crewKey, executions: 0, fills: 0, netPnl: 0, fees: 0, last: null, period: null, ticker: null });
      a.executions++; a.fills += e.totals.fills; a.netPnl += e.totals.netPnl; a.fees += e.totals.fees;
      a.last = e.recordedAt; a.period = e.period.key; a.ticker = e.ticker;
      tot.executions++; tot.fills += e.totals.fills; tot.netPnl += e.totals.netPnl; tot.fees += e.totals.fees;
    });
    tot.netPnl = r2(tot.netPnl); tot.fees = r2(tot.fees);
    return { storage: storage() ? 'localStorage' : 'memory', key: LEDGER_KEY, updatedAt: L.updatedAt,
      totals: tot, crews: CREWS.concat(HIGHS).map(function (c) { return per[c.k] || { crewKey: c.k, executions: 0, fills: 0, netPnl: 0, fees: 0, last: null, period: null, ticker: null }; }),
      executions: L.order.slice() };
  }

  /* 정산 기록 요약 — 오늘 지급된(그 거래일) 실현손익 */
  function daysSummary() {
    var D = readDays(), tot = { records: 0, realized: 0, paidFills: 0 }, list = [];
    D.order.forEach(function (k) {
      var e = D.days[k];
      if (!e) return;
      tot.records++; tot.realized += Number(e.realized) || 0; tot.paidFills += Number(e.fillsCount) || 0;
      list.push({ key: k, personId: e.personId, crewKey: e.crewKey, barDate: e.barDate, realized: e.realized, fills: e.fillsCount });
    });
    tot.realized = r2(tot.realized);
    return { storage: storage() ? 'localStorage' : 'memory', key: DAY_KEY, updatedAt: D.updatedAt, totals: tot, days: list };
  }

  /* ── 14. 지급 가드 — QQQ 공통 등락 대체 지급 금지는 그대로 ────────────
     바깥에서 시장 등락을 넘겨도 이 파일은 시장 스냅샷을 참조하지 않는다.
     값은 settleDay() 기록에서만 온다. */
  function dailyPnl(crewKey) {
    var crew = crewByKey(crewKey);
    var rec = null;
    if (crew) {
      var D = readDays();
      D.order.forEach(function (k) {
        var e = D.days[k];
        if (!e || e.crewKey !== crew.k) return;
        if (!rec || String(e.barDate) >= String(rec.barDate)) rec = e;
      });
    }
    return {
      crewKey: crewKey,
      ruleVersion: crew ? crew.ruleVersion : null,
      status: crew ? 'strategy_fills' : 'unknown_crew',
      payable: !!crew,
      pnl: rec ? Number(rec.realized) : 0,
      barDate: rec ? rec.barDate : null,
      fills: rec ? rec.fillsCount : 0,
      reason: crew ? RECRUIT.reason : 'unknown_crew',
      qqqFallbackUsed: false, marketContextRead: false
    };
  }

  function registerFallback() {
    throw new Error('qqq_fallback_forbidden: 실제 체결 원장 없이 QQQ 공통 등락으로 지급할 수 없다');
  }

  function recruitBlocked(key) {
    var crew = crewByKey(key);
    return {
      crewKey: key, canRecruit: !!crew && RECRUIT.enabled, listedInShop: RECRUIT.listedInShop,
      payoutEligible: !!crew, reason: crew ? RECRUIT.reason : 'unknown_crew'
    };
  }

  /* ── 15. 분석기(MARKET) 봉 → rows ────────────────────────────────── */
  function rowsOf(market, ticker) {
    var M = market || root.MARKET || null;
    if (!M || !M.series || !Array.isArray(M.dates)) throw new Error('market_unavailable');
    var si = M.series[String(ticker || '').toUpperCase()];
    if (!si || !Array.isArray(si.c)) throw new Error('ticker_unavailable: ' + ticker);
    var dates = M.dates, off = Number(si.off) || 0, rows = [];
    for (var i = 0; i < si.c.length; i++) {
      rows.push({ date: dates[off + i], open: si.o[i], high: si.h[i], low: si.l[i], close: si.c[i], volume: si.v ? si.v[i] : null });
    }
    return rows;
  }

  var API = Object.freeze({
    SOURCE: SOURCE, CONTRACT: CONTRACT, CREWS: CREWS, HIGHS: HIGHS, RECRUIT: RECRUIT,
    SYMBOLS: SYMBOLS, LEDGER_KEY: LEDGER_KEY, DAY_KEY: DAY_KEY,
    crewByKey: crewByKey, roster: roster,
    install: install, rulesReady: rulesReady, rulesState: rulesState,
    makePeriodKey: makePeriodKey, periodOf: periodOf, periodBounds: periodBounds,
    rowSignature: rowSignature, stableKey: stableKey,
    checkFills: checkFills, normalizeFills: normalizeFills, compute: compute,
    run: run, settleDay: settleDay, dayRecord: dayRecord, dayRecordForBar: dayRecordForBar, settledSells: settledSells,
    ledgerSummary: ledgerSummary, readLedger: readLedger, daysSummary: daysSummary,
    barsInfo: barsInfo, rowsOfBars: rowsOfBars,
    dailyPnl: dailyPnl, registerFallback: registerFallback, recruitBlocked: recruitBlocked,
    rowsOf: rowsOf
  });

  root.CKQ_CREW_PAPER = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
