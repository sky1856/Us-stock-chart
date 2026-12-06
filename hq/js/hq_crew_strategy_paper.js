/* ============================================================
   ChoKo QUANT — 전략 체결 팀원 6인 본편 연결 엔진
   ------------------------------------------------------------
   단기 4인(sh_rebound · sh_breakout · sh_engulfing · sh_pullback)
   전설 2인(lg_turtle · lg_vcp)

   원칙 (닷 검수 기준)
   · 규칙은 새로 만들지 않는다 — 닷이 검증한 두 모듈을 **단일 소스**로 그대로 쓴다.
       hq/js/hq_crew_short_paper.mjs   (dot/ckq-08-short-rules `fd707e2`, 규칙 버전 crew-short-daily-v1)
       hq/js/hq_crew_chart_legend.mjs  (dot/crew-chart-legend `8ced09e`)
     이 파일은 규칙을 복사하지 않고 주입(install)받아 쓰며, 규칙 버전·사유가 다르면 세션을 열지 않는다.
   · 팀원당 전략 하나로 잠근다(cross_strategy_forbidden). 다른 전략으로 대신 거래할 수 없다.
   · 판단은 그날 일봉 종가까지, 체결은 **다음 실제 관측 일봉 시가**. 게임 버프는 손익에 넣지 않는다.
   · 기간 키(period) + 실행 멱등 키(idempotency)를 실행마다 남기고,
     같은 실행은 다시 원장에 더하지 않는다 — 원장은 localStorage 단일 장부(ckq.crew.paper.ledger.v1).
   · **QQQ 공통 등락 대체 지급은 금지.** 지급 함수는 항상 payable:false 를 돌려주고
     대체 지급 등록은 예외로 막는다(payout_path_not_ready — 닷 검수·영속 원장 확정 전).
   · 이 파일은 게임에 로드되지만, 위 지급 가드 때문에 게임머니를 만들지 않는다.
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
    comparisonBasis: 'unsettled',        /* 슬리피지·자본 기준 = 닷 확정 대기(기록만) */
    gameBuff: 'forbidden'                /* 아이템·레벨 버프는 게임머니 계산에만 */
  });

  var LEDGER_KEY = 'ckq.crew.paper.ledger.v1';
  var LEDGER_VERSION = 1;

  /* ── 3. 신규 팀원 6인 — 식별자 · 담당 전략 하나 · 규칙 버전 ────────────
     price·alloc·beta·pay 는 상점 반영 전 **제안값**(닷 검수 항목).
     beta 는 실제 체결 손익 지급식이 정해지기 전까지 표시용 자리값이며 어떤 계산에도 쓰지 않는다. */
  var CREWS = Object.freeze([
    Object.freeze({
      k: 'sh_rebound', em: '🔁', nm: '급락 반등 전담', module: 'short',
      strategyKey: 'rebound', reason: 'two_down_then_rebound',
      ruleVersion: 'ckq09.sh_rebound@crew-short-daily-v1', minBars: 3,
      price: 1300, alloc: 48000, beta: 1.2, pay: 36,
      cap: '운용 $48,000 · 1~3거래일 · 일급 $9',
      skill: '2일 연속 급락 · 3% 이탈 · 전일 고가 돌파',
      say: '급락 뒤 첫 반등 신호만 봅니다 — 종가로 판단하고 다음 시가에 들어갑니다.'
    }),
    Object.freeze({
      k: 'sh_breakout', em: '📦', nm: '단기 박스 돌파 전담', module: 'short',
      strategyKey: 'breakout', reason: 'range_breakout',
      ruleVersion: 'ckq09.sh_breakout@crew-short-daily-v1', minBars: 10,
      price: 1450, alloc: 56000, beta: 1.35, pay: 40,
      cap: '운용 $56,000 · 1~3거래일 · 일급 $10',
      skill: '직전 10봉 8% 박스 · 종가 상단 돌파',
      say: '10봉 박스가 조여든 자리, 상단을 종가로 넘으면 다음 시가에 갑니다.'
    }),
    Object.freeze({
      k: 'sh_engulfing', em: '🕯️', nm: '캔들 반전 전담', module: 'short',
      strategyKey: 'engulfing', reason: 'bullish_engulfing',
      ruleVersion: 'ckq09.sh_engulfing@crew-short-daily-v1', minBars: 1,
      price: 1250, alloc: 44000, beta: 1.15, pay: 32,
      cap: '운용 $44,000 · 1~3거래일 · 일급 $8',
      skill: '전일 음봉 몸통 장악 양봉',
      say: '전일 몸통을 오늘 양봉이 감싸면 그 자리만 봅니다.'
    }),
    Object.freeze({
      k: 'sh_pullback', em: '🪜', nm: '상승 추세 눌림목 전담', module: 'short',
      strategyKey: 'pullback', reason: 'trend_pullback_resumes',
      ruleVersion: 'ckq09.sh_pullback@crew-short-daily-v1', minBars: 24,
      price: 1600, alloc: 72000, beta: 1.4, pay: 48,
      cap: '운용 $72,000 · 1~3거래일 · 일급 $12',
      skill: '20일선 상승 · 2일 눌림 후 반등 · 박스 상단 미돌파',
      say: '20일선이 오르는 종목에서 이틀 눌린 반등만 받습니다.'
    }),
    Object.freeze({
      k: 'lg_turtle', em: '🐢', nm: '터틀 추세추종가', module: 'legend',
      strategyKey: 'turtle55', ruleVersionSuffix: 'turtle-style-long-55-20-v1',
      ruleVersion: 'ckq10.lg_turtle@turtle-style-long-55-20-v1', minBars: 55, usesVolume: false,
      price: 2400, alloc: 96000, beta: 1.5, pay: 64,
      cap: '운용 $96,000 · 신호 청산 · 일급 $16',
      skill: '직전 55봉 고점 돌파 · 직전 20봉 저점 이탈 청산',
      say: '55봉 고점을 넘으면 사고, 20봉 저점을 깨면 팝니다 — 추세는 길게 태웁니다.'
    }),
    Object.freeze({
      k: 'lg_vcp', em: '💠', nm: 'VCP 압축 돌파가', module: 'legend',
      strategyKey: 'vcp3', ruleVersionSuffix: 'vcp-inspired-long-3-stage-v1',
      ruleVersion: 'ckq10.lg_vcp@vcp-inspired-long-3-stage-v1', minBars: 24, usesVolume: true,
      price: 2600, alloc: 104000, beta: 1.55, pay: 72,
      cap: '운용 $104,000 · 신호 청산 · 일급 $18',
      skill: '3단 변동성 수축 85% · 거래량 감소 · 돌파 거래량 1.3배',
      say: '변동성이 세 번 조여든 뒤 거래량과 함께 넘는 자리만 봅니다.'
    })
  ]);

  /* ── 4. 채용·지급 가드 — 실제 체결 원장 검수 전에는 열지 않는다 ──────── */
  var RECRUIT = Object.freeze({
    enabled: false,
    listedInShop: false,
    reason: 'payout_path_not_ready',
    requires: 'verified fill → payout path (Dot review + server ledger)'
  });

  function crewByKey(k) {
    for (var i = 0; i < CREWS.length; i++) if (CREWS[i].k === k) return CREWS[i];
    return null;
  }

  /* hq_crew.js 의 CREW 에 그대로 push 할 카드 — paper:true = 정산 경로 없음(하드 가드) */
  function roster() {
    return CREWS.map(function (c) {
      return {
        k: c.k, em: c.em, nm: c.nm,
        price: c.price, alloc: c.alloc, beta: c.beta, pay: c.pay,
        cap: c.cap, skill: c.skill, say: c.say,
        paper: true, locked: RECRUIT.reason,
        strategyKey: c.strategyKey, ruleVersion: c.ruleVersion, minBars: c.minBars,
        base: null, grade: 0
      };
    });
  }

  /* ── 5. 규칙 주입 — 단일 소스 검증 ─────────────────────────────────── */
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
    var R = RULES[crew.module];
    if (!R) throw new Error('rules_module_missing: ' + crew.module);
    return R;
  }

  /* ── 6. 시세·기간 키 ─────────────────────────────────────────────── */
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

  /* ── 7. 체결 계약 검사 — 판단 다음 **실제 관측 봉** 시가 체결인지까지 본다 ── */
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

  /* ── 8. 실행 — 한 번의 재생 = 한 원장 기록 ──────────────────────────
     run(crewKey, ticker, rows, {from,to,idempotencyKey?, fee?, slippage?, capital?})
     · 같은 실행을 다시 부르면 저장된 결과를 돌려주고 원장은 그대로(duplicate:true)
     · 같은 키에 다른 시세·기간·옵션이 오면 idempotency_conflict
     · 지급은 하지 않는다 — 결과는 '검수 대기 원장'으로만 쌓인다. */
  function run(crewKey, ticker, rows, opts) {
    var crew = crewByKey(crewKey);
    if (!crew) throw new Error('unknown_crew: ' + crewKey);
    var rules = rulesFor(crew);
    var o = opts || {};
    var p = makePeriodKey(o);
    var win = periodBounds(rows, p);
    var sig = rowSignature(rows);
    var sym = String(ticker || '').trim().toUpperCase();
    if (!sym) throw new Error('ticker_required');
    var explicit = (o.idempotencyKey == null) ? null : String(o.idempotencyKey);
    if (explicit !== null && !explicit.trim()) throw new Error('idempotency_key_invalid: empty');
    var optsFp = stableKey(optsWithoutIdempotency(o));
    var base = crewKey + '|' + sym + '|' + p.key;
    var execKey = base + '|' + (explicit !== null ? 'id:' + explicit : 'auto:' + optsFp);
    var fingerprint = sig + '|' + p.key + '|' + win.from + '-' + win.to + '|' + optsFp + '|' + crew.ruleVersion;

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

    var src = optsWithoutIdempotency(o);
    src.from = win.from;
    src.to = win.to;
    var before = JSON.stringify(rows);
    var r;
    if (crew.module === 'short') r = rules.replay(rows, crew.strategyKey, src);
    else r = rules.replayLegend(rows, crew.strategyKey, src);
    if (JSON.stringify(rows) !== before) throw new Error('market_mutated: shared series must stay read-only');

    var bad = checkFills(rows, crew, r);
    if (bad.length) throw new Error('fill_contract_violation: ' + bad.join('; '));

    var fills = normalizeFills(r, rows, crew);
    var out = {
      crewKey: crewKey, ticker: sym, strategyKey: crew.strategyKey, ruleVersion: crew.ruleVersion,
      period: { from: p.from, to: p.to, key: p.key },
      bars: { from: win.from, toExclusive: win.to },
      executionKey: execKey, fingerprint: fingerprint,
      marketSignature: sig, sourceHash: SOURCE[crew.module].sha256,
      decidedBars: (r.decisions || []).length,
      fills: fills, totals: totalsOf(fills),
      endingEquity: Number(r.endingEquity),
      openPosition: !!r.openPosition,
      maxDrawdown: (r.maxDrawdown == null) ? null : Number(r.maxDrawdown),
      gameBuffApplied: false, payable: false, payoutReason: RECRUIT.reason,
      recordedAt: new Date().toISOString(),
      duplicate: false, ledgerApplied: true
    };
    store.executions[execKey] = out;
    store.order.push(execKey);
    store.updatedAt = out.recordedAt;
    writeLedger(store);
    return clone(out);
  }

  /* ── 9. localStorage 단일 멱등 원장 ──────────────────────────────── */
  function storage() {
    try {
      var s = root.localStorage;
      if (s && typeof s.getItem === 'function') return s;
    } catch (e) {}
    return null;
  }

  var MEM = null;         /* localStorage 가 없는 환경(파일 직접 열기·테스트)의 단일 메모리 장부 */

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

  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }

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
    tot.netPnl = Math.round(tot.netPnl * 1e6) / 1e6;
    tot.fees = Math.round(tot.fees * 1e6) / 1e6;
    return { storage: storage() ? 'localStorage' : 'memory', key: LEDGER_KEY, updatedAt: L.updatedAt,
      totals: tot, crews: CREWS.map(function (c) { return per[c.k] || { crewKey: c.k, executions: 0, fills: 0, netPnl: 0, fees: 0, last: null, period: null, ticker: null }; }),
      executions: L.order.slice() };
  }

  /* ── 10. 지급 가드 — QQQ 공통 등락 대체 지급 금지 ────────────────────
     ctx 에 시장 등락이 들어와도 읽지 않는다. 실제 체결 원장 검수 전에는 0. */
  function dailyPnl(key) {
    var crew = crewByKey(key);
    return {
      crewKey: key,
      ruleVersion: crew ? crew.ruleVersion : null,
      status: crew ? 'not_payable' : 'unknown_crew',
      payable: false, pnl: 0,
      reason: crew ? RECRUIT.reason : 'unknown_crew',
      qqqFallbackUsed: false, marketContextRead: false
    };
  }

  function registerFallback() {
    throw new Error('qqq_fallback_forbidden: 실제 체결 원장 없이 QQQ 공통 등락으로 지급할 수 없다');
  }

  function recruitBlocked(key) {
    return { crewKey: key, canRecruit: false, listedInShop: false, payoutEligible: false, reason: RECRUIT.reason };
  }

  /* ── 11. 분석기(MARKET) 봉 → rows ────────────────────────────────── */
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
    SOURCE: SOURCE, CONTRACT: CONTRACT, CREWS: CREWS, RECRUIT: RECRUIT,
    LEDGER_KEY: LEDGER_KEY,
    crewByKey: crewByKey, roster: roster,
    install: install, rulesReady: rulesReady, rulesState: rulesState,
    makePeriodKey: makePeriodKey, periodOf: periodOf, periodBounds: periodBounds,
    rowSignature: rowSignature, stableKey: stableKey,
    checkFills: checkFills, normalizeFills: normalizeFills,
    run: run, ledgerSummary: ledgerSummary, readLedger: readLedger,
    dailyPnl: dailyPnl, registerFallback: registerFallback, recruitBlocked: recruitBlocked,
    rowsOf: rowsOf
  });

  root.CKQ_CREW_PAPER = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
