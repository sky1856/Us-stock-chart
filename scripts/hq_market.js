#!/usr/bin/env node
/* ============================================================
   hq/ckq_market.js 생성기 — 회의실(🏢 hq/) 시세 스냅샷을 검색기 데이터에서 매일 다시 만든다
   ------------------------------------------------------------
   왜: hq/index.html 이 쓰는 window.CKQ_WALL · window.CKQ_SCAN 은 2026-11-27 값으로
       한 번 손으로 넣어 둔 것이라, 날이 바뀌어도 회의실 화면·AI 자문·총순자산 평가가
       그대로 11/27 에 머물렀다(전 부서 검토 P0-1). 이제 scripts/data.js(=검색기와 같은
       데이터·같은 엔진)를 읽어 hq/ckq_market.js 를 생성하고, 일일 갱신 러너
       (work/stock_daily_update.sh)가 data.js 갱신 직후에 이 생성기를 돌려 함께 커밋한다.

   쓰는 법:
       node scripts/hq_market.js            # hq/ckq_market.js 갱신
       node scripts/hq_market.js --check    # 파일을 쓰지 않고 검사만(0=갱신 필요 없음, 3=다름)
       node scripts/hq_market.js --json     # 계산 결과를 표준출력으로(파일 안 씀)

   계산 규칙은 검색기(scripts/ui.js · scripts/engine.js)와 **같은 함수**를 쓴다:
     · 종합점수        QE.analyze(...).score          (= 스캐너 '종합' 열)
     · 전략 상태 칩    sigOf/sigChip 포팅             (= ui.js:1221 sigOf · 1302 sigChip 과 같은 판정)
     · 스윙 적합도     swingRankOf 포팅               (= ui.js:1470, RSI(2) 깊이 + W 단계 + 종합점수×0.3)
     · 추천 1위        trendRankOf/swingRankOf 정렬    (= ui.js:1467 recCmp: 단계 → 적합도 → 점수)
     · 공포탐욕        MARKET.fearGreed + ui.js 구간표(0~25 극단적 공포 … 75~100 극단적 탐욕)
                        (공포탐욕은 자기 관측 시각(fg.observedAt ← fearGreed.timestamp)을 따로 싣는다 —
                         CNN 수집 실패 시 update_data.py 가 직전 값을 이어 쓰므로, 전체 asOf 로 날짜를 빌리면
                         옛 점수가 최신처럼 보인다)
     · QQQ 레짐        QE.marketRegimeMap() 의 tw → QE.marketStageText()
   ui.js 쪽 규칙이 바뀌면 이 파일의 sigOf/sigChip/스윙적합도/정렬도 같이 고쳐야 한다.
   ============================================================ */
'use strict';

var fs = require('fs');
var path = require('path');

var ROOT = path.resolve(__dirname, '..');
var DATA_JS = path.join(ROOT, 'scripts', 'data.js');
var ENGINE_JS = path.join(ROOT, 'scripts', 'engine.js');
var OUT_JS = path.join(ROOT, 'hq', 'ckq_market.js');
var UNIV_MAX_RANK = { trend: 100, swing: 150 };   /* ui.js UNIV_MAX_RANK — CKQ_SCAN 은 스윙 유니버스(Top 150) 전체,
                                                     추세 점수·칩(ts/tst)은 추세 유니버스(Top 100)에만 붙인다(검색기 추세 탭과 같은 집합) */

function fail(msg, code) {
  console.error('[hq_market] ' + msg);
  process.exit(code == null ? 1 : code);
}

/* ── data.js · engine.js 읽기 ─────────────────────────────────────────── */
global.window = global.window || {};
var QE = require(ENGINE_JS);
if (!global.window.MARKET) {
  try { (0, eval)(fs.readFileSync(DATA_JS, 'utf8')); } catch (e) { fail('data.js 를 읽지 못했습니다: ' + e.message, 2); }
}
var M = global.window.MARKET;
if (!M || !M.dates || !M.series || !M.tickers) fail('data.js 형식이 아닙니다(MARKET 없음)', 2);

var OPTS = QE.riskOpts('safe');     /* ui.js 기본 성향(안정형) — 화면 첫 접속과 같은 파라미터 */

function calDates(t) {                          /* 종목별 캘린더 — 가상화폐는 주말 포함 연속 달력일 */
  var s = M.series[t], c = (s && s.cal && M.cals) ? M.cals[s.cal] : null;
  return (c && c.dates && c.dates.length) ? c.dates : M.dates;
}
function seriesOf(t) {
  var s = M.series[t];
  if (!s) return null;
  return { d: calDates(t).slice(s.off), o: s.o, h: s.h, l: s.l, c: s.c, v: s.v };
}

/* ── 검색기와 같은 판정 (ui.js 사본) ──────────────────────────────────── */
function sigOf(a, key) {                       /* ui.js:1221 sigOf */
  var swing = key === 'swing';
  var st = swing ? a.swing : a.trendPlan;
  var b = a.strategy && (swing ? a.strategy.swing : a.strategy.trend);
  var live = b && b.live;
  var held = !!live, buy = false, sell = false, waitbuy = false;
  if (st && st.signal) buy = true;
  if (held) buy = true;
  if (held) {
    if (swing) {
      if (live.exitConfirm) sell = true;
    } else if (live.trailStop != null && live.last != null && live.last <= live.trailStop) {
      sell = true;
    } else if (live.marketExitPending) {
      sell = true;
    }
  }
  if (!sell && !held && st && st.state === 'blocked') waitbuy = true;
  if (!sell && !held && swing && st && st.state === 'cool') waitbuy = true;
  return { buy: buy && !sell, sell: sell, waitbuy: waitbuy, held: held };
}
function sigChip(a, key) {                     /* ui.js:1302 sigChip — 칩 글자만 */
  var g = sigOf(a, key);
  if (g.sell) return '매도';
  if (g.waitbuy) return '매수대기';
  if (g.buy) return g.held ? '보유시홀드' : '매수';
  return '관망';
}
function swingFit(a) {                         /* ui.js:1470 swingRankOf 의 fit */
  var st = a.swing, sc = a.score;
  var thr = (QE.swingParams && QE.swingParams.rsiEntry) || 10;
  var r2 = st ? st.rsi2 : null, w = st ? st.wStage : null;
  var rsiComp = 0;
  if (r2 != null) rsiComp = r2 <= thr ? 45 - Math.max(0, r2) * 0.6 : Math.max(0, 45 - (r2 - thr) * 1.6);
  var wComp = w === '돌파' ? 25 : w === '임박' ? 20 : w === '진행' ? 12 : 0;
  return Math.max(0, Math.min(100, Math.round(rsiComp + wComp + sc * 0.3)));
}
function trendRank(a) {                        /* ui.js:1467 trendRankOf */
  var st = a.trendPlan, g = sigOf(a, 'trend'), sc = a.score;
  var tier = g.sell ? 1.4 : (g.held ? 2 : (g.buy ? 3 : ((st && st.state === 'blocked') ? 1.8 : ((st && st.scoreOk) ? 1.2 : 0))));
  return { tier: tier, fit: Math.round(sc), score: sc };
}
function swingRank(a) {                        /* ui.js:1470 swingRankOf */
  var st = a.swing, g = sigOf(a, 'swing'), sc = a.score;
  var tier = g.sell ? 1.4 : (g.held ? 2 : (g.buy ? 3 : ((st && (st.state === 'blocked' || st.state === 'cool')) ? 1.8 : 0)));
  return { tier: tier, fit: swingFit(a), score: sc };
}
function recCmp(rankFn) {                      /* ui.js:1530 recCmp — 단계 → 적합도 → 종합점수 */
  return function (a, b) {
    var ar = rankFn(a), br = rankFn(b);
    if (br.tier !== ar.tier) return br.tier - ar.tier;
    if (br.fit !== ar.fit) return br.fit - ar.fit;
    return br.score - ar.score;
  };
}

/* ── 표기 ─────────────────────────────────────────────────────────────── */
function pxText(v) {                           /* 검색기 px()/usd() 와 같은 자릿수 규칙 — $ 없이 */
  if (v == null || !isFinite(v)) return '';
  var a = Math.abs(v);
  return Number(v).toFixed(v >= 1000 ? 0 : (a < 1 ? 3 : 2));
}
function chgText(chg) {                        /* "+0.25%" / "-0.31%" */
  if (chg == null || !isFinite(chg)) return '';
  var v = chg * 100;
  return (v >= 0 ? '+' : '-') + Math.abs(v).toFixed(2) + '%';
}
function fgRating(score) {                     /* ui.js:3579 FG 구간표(한글) */
  var s = Number(score);
  if (!isFinite(s)) return '';
  if (s < 25) return '극단적 공포';
  if (s < 45) return '공포';
  if (s < 55) return '중립';
  if (s < 75) return '탐욕';
  return '극단적 탐욕';
}

/* ── 계산 ─────────────────────────────────────────────────────────────── */
function inUniv(x, mode) {                     /* ui.js inUniv — 가상화폐 제외 · 시총 순위 상한 */
  if (!x || !M.series[x.t]) return false;
  if (x.kind === 'crypto') return false;
  return x.r == null || x.r <= UNIV_MAX_RANK[mode || 'swing'];
}
var uni = M.tickers.filter(function (x) { return inUniv(x, 'swing'); });

var tickers = {}, analyzed = [];
uni.forEach(function (x) {
  var s = seriesOf(x.t);
  if (!s || !s.c || s.c.length < 2) return;
  var a;
  try {
    a = QE.analyze(x.t, x.n, s, OPTS);
  } catch (e) {
    console.error('[hq_market] ' + x.t + ' 분석 실패: ' + (e && e.message));
    return;
  }
  a.sym = x.t;
  a.meta = x;
  analyzed.push(a);
  var score = (a.score == null) ? null : Math.round(a.score);
  var row = {
    n: x.nk || x.n || x.t,
    p: pxText(a.price),
    c: chgText(a.change)
  };
  if (inUniv(x, 'trend') && score != null) {   /* 추세 탭(Top 100)에 없는 종목에는 추세 점수를 붙이지 않는다 */
    row.ts = String(score);
    row.tst = sigChip(a, 'trend');
  }
  row.ws = String(swingFit(a));
  row.wst = sigChip(a, 'swing');
  tickers[x.t] = row;
});

if (!analyzed.length) fail('분석된 종목이 없습니다', 2);

/* QQQ — 시장 기준(100/200일선 · 레짐) */
var qa = analyzed.filter(function (a) { return a.sym === 'QQQ'; })[0];
var qqq = null, spark = [];
if (qa) {
  var qs = qa.series, n = qs.c.length, i = n - 1;
  var last = qs.c[i], prev = qs.c[i - 1];
  var ma100s = QE.sma(qs.c, 100), ma200s = QE.sma(qs.c, 200);   /* marketRegimeMap 과 같은 계산 */
  var ma100 = ma100s[i], ma200 = ma200s[i];
  var rg = null, regMap = QE.marketRegimeMap();
  if (regMap && M.asOf && regMap[M.asOf]) rg = regMap[M.asOf];
  var tw = rg ? rg.tw : 1;
  qqq = {
    last: Math.round(last * 100) / 100,
    chg: prev ? (last / prev - 1) : 0,
    ma100: ma100 == null ? null : Math.round(ma100 * 100) / 100,
    ma200: ma200 == null ? null : Math.round(ma200 * 100) / 100,
    above100: ma100 == null ? false : last > ma100,
    above200: ma200 == null ? false : last > ma200,
    regime: QE.marketStageText(tw).ko           /* '정상 100%' · '주의 50%' · '진입 제한 · 비중 0%' */
  };
  var k = Math.min(60, n);
  spark = qs.c.slice(n - k, n).map(function (v) { return Math.round(v * 100) / 100; });
}

/* 추천 1위 — 추세형/스윙형 */
function pickOf(rankFn) {
  var mode = rankFn === swingRank ? 'swing' : 'trend';   /* 각 전략의 유니버스에서만 1위(검색기 스캐너와 같은 집합) */
  var list = analyzed.filter(function (a) { return inUniv(a.meta, mode); });
  list.sort(recCmp(rankFn));
  var a = list[0];
  if (!a) return null;
  var d = tickers[a.sym] || {};
  var rankFn2 = rankFn === swingRank ? swingRank : trendRank;
  return {
    sym: a.sym, name: (a.meta && (a.meta.nk || a.meta.n)) || a.sym,
    price: d.p || pxText(a.price), change: d.c || chgText(a.change),
    state: rankFn2 === swingRank ? sigChip(a, 'swing') : sigChip(a, 'trend'),
    score: String(rankFn2 === swingRank ? swingFit(a) : Math.round(a.score))
  };
}
var fg = (M.fearGreed && typeof M.fearGreed === 'object') ? M.fearGreed : {};
var WALL = {
  asOf: M.asOf || '',
  /* observedAt = 공포탐욕 자체 관측 시각(CNN 원천 timestamp). 값이 없으면 null 로 두고,
     쓰는 쪽(ai_quant_rules_state.py)이 '관측일 없음 → 집계 제외'로 처리한다. asOf 로 대신 채우지 않는다. */
  fg: {
    score: (fg.score == null ? null : Number(fg.score)),
    rating: fgRating(fg.score),
    observedAt: fg.timestamp || null
  },
  qqq: qqq,
  spark: spark,
  picks: { trend: pickOf(trendRank), swing: pickOf(swingRank) }
};
var SCAN = { asOf: M.asOf || '', count: Object.keys(tickers).length, tickers: tickers };

/* ── 🧭 전략 팀원 정산용 일봉 창 ─────────────────────────────────────────
   6인(단기 4 · 전설 2) 전략 엔진(hq/js/hq_crew_short_paper.mjs · hq_crew_chart_legend.mjs)이
   하루 정산을 계산할 때 쓰는 **실제 일봉**이다. 원천은 위와 같은 scripts/data.js — 검색기·모의투자와
   같은 봉을 쓴다(임의 시세로 대신하지 않는다).
     · 종목 = Dot 검증 패널·QA 와 같은 AAPL · MSFT · NVDA · QQQ 4종목
     · 봉 수 = 최근 300봉(터틀 55봉 워밍업 + 1년치 신호) — 통째 data.js(7MB)를 폰에서 받지 않게 한다.
     · 컬럼 배열(o/h/l/c/v)은 dates 와 끝에서 맞춘다(data.js 의 series[t].off 규칙과 같다).
   종목·봉 수를 바꾸면 hq/js/hq_crew_strategy_paper.js 의 SYMBOLS 와 QA 기대값도 함께 맞춘다. */
var CREW_SYMBOLS = ['AAPL', 'MSFT', 'NVDA', 'QQQ'];
var CREW_BARS_MAX = 300;
function crewBars(syms, max) {
  var dates = M.dates.slice(-max);
  var start = M.dates.length - dates.length;
  var out = { asOf: M.asOf || '', dates: dates, symbols: {} };
  function r2(v) { return Math.round(Number(v) * 100) / 100; }
  syms.forEach(function (t) {
    var s = M.series[t];
    if (!s || !Array.isArray(s.c)) return;
    var off = Number(s.off) || 0, o = [], h = [], l = [], c = [], v = [], k;
    for (k = 0; k < dates.length; k++) {
      var i = start + k - off;
      if (i < 0 || i >= s.c.length) continue;
      o.push(r2(s.o[i])); h.push(r2(s.h[i])); l.push(r2(s.l[i])); c.push(r2(s.c[i]));
      v.push(Math.round(Number(s.v ? s.v[i] : 0)) || 0);
    }
    /* 끝에서 맞춘다 — 앞쪽이 모자라면 날짜도 같은 수만큼 줄인다 */
    out.symbols[t] = { o: o, h: h, l: l, c: c, v: v };
  });
  var minLen = dates.length;
  Object.keys(out.symbols).forEach(function (t) { minLen = Math.min(minLen, out.symbols[t].c.length); });
  if (minLen < dates.length) {
    out.dates = dates.slice(dates.length - minLen);
    Object.keys(out.symbols).forEach(function (t) {
      var x = out.symbols[t];
      ['o', 'h', 'l', 'c', 'v'].forEach(function (f) { x[f] = x[f].slice(x[f].length - minLen); });
    });
  }
  return out;
}
var CREW_BARS = crewBars(CREW_SYMBOLS, CREW_BARS_MAX);

/* ── 파일 쓰기 ────────────────────────────────────────────────────────── */
var head = '/* 자동 생성 파일 — 손으로 고치지 마세요.\n'
  + '   생성: node scripts/hq_market.js   (일일 갱신: work/stock_daily_update.sh)\n'
  + '   원천: scripts/data.js (검색기와 같은 데이터·같은 엔진) · 기준일 ' + (M.asOf || '-')
  + ' · 종목 ' + SCAN.count + '개 · 생성 ' + new Date().toISOString() + '\n'
  + '   window.CKQ_MARKET = hq/index.html 이 읽는 이름 — 시장(공포탐욕·QQQ·추천 1위) + 종목 tickers(최신 종가·등락·점수)\n'
  + '   window.CKQ_WALL   = 같은 값(옛 이름 · hq 내장 스냅샷과 같은 모양)\n'
  + '   window.CKQ_SCAN   = 종목 스캔 스냅샷(Top 150) — hq/index.html 에 2026-11-27 내장 블록이 남아 있으면\n'
  + '                       그 블록이 나중에 실행되어 이 값을 덮어쓴다. 그래서 아래에서 한 번 더 제자리 갱신한다.\n'
  + '   window.CKQ_CREW_BARS = 전략 팀원 6인 정산용 실제 일봉(AAPL·MSFT·NVDA·QQQ 최근 ' + CREW_BARS.dates.length + '봉) */\n';
var MARKET = {
  asOf: WALL.asOf, fg: WALL.fg, qqq: WALL.qqq, spark: WALL.spark, picks: WALL.picks,
  count: SCAN.count, tickers: SCAN.tickers        /* hqScanPrice 가 CKQ_MARKET.tickers 를 먼저 본다 */
};
var body = 'window.CKQ_MARKET = ' + JSON.stringify(MARKET) + ';\n'
  + 'window.CKQ_WALL = window.CKQ_MARKET;\n'
  + 'window.CKQ_SCAN = ' + JSON.stringify(SCAN) + ';\n'
  + 'window.CKQ_CREW_BARS = ' + JSON.stringify(CREW_BARS) + ';\n'
  /* hq/index.html 의 내장 CKQ_SCAN(2026-11-27) 블록이 이 파일 뒤에 실행되면 위 값을 덮어쓴다.
     그 블록은 그대로 두고(다른 작업 소관) — 파싱이 끝나는 시점(DOMContentLoaded·load)에 **같은 객체를
     제자리에서** 최신값으로 맞춘다. 객체를 새로 만들지 않으므로 hq 코드가 들고 있는 참조도 함께 갱신된다.
     내장 블록이 이미 걷혀 있으면 같은 값을 다시 쓰는 것뿐이라 아무 영향이 없다. */
  + 'function ckqScanSync() {\n'
  + '  var M = window.CKQ_MARKET; if (!M) return;\n'
  + '  var S = window.CKQ_SCAN;\n'
  + '  if (!S || typeof S !== "object") { window.CKQ_SCAN = S = { asOf: M.asOf, count: M.count, tickers: {} }; }\n'
  + '  S.asOf = M.asOf; S.count = M.count;\n'
  + '  if (!S.tickers || typeof S.tickers !== "object") S.tickers = {};\n'
  + '  var T = M.tickers || {}, k;\n'
  + '  for (k in T) if (Object.prototype.hasOwnProperty.call(T, k)) S.tickers[k] = T[k];\n'
  + '}\n'
  + 'try {\n'
  + '  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ckqScanSync);\n'
  + '  window.addEventListener("load", function () { ckqScanSync(); setTimeout(ckqScanSync, 250); });\n'
  + '  setTimeout(ckqScanSync, 0);\n'
  + '} catch (e) {}\n';
var text = head + body;

var arg = process.argv.slice(2);
if (arg.indexOf('--json') >= 0) {
  process.stdout.write(JSON.stringify(WALL) + '\n');
  process.stdout.write(JSON.stringify({ asOf: SCAN.asOf, count: SCAN.count }) + '\n');
  process.exit(0);
}
var old = null;
try { old = fs.readFileSync(OUT_JS, 'utf8'); } catch (e) { old = null; }
function payload(s) { return s == null ? '' : s.slice(s.indexOf('window.CKQ_MARKET')); }   /* 헤더(생성시각) 제외 비교 */
if (arg.indexOf('--check') >= 0) {
  if (payload(old) === payload(text)) { console.log('[hq_market] 변경 없음 (' + OUT_JS + ')'); process.exit(0); }
  console.log('[hq_market] 갱신 필요 (' + OUT_JS + ')');
  process.exit(3);
}
if (payload(old) === payload(text)) {
  console.log('[hq_market] 변경 없음 — 파일을 그대로 둡니다 (' + SCAN.count + '종목 · 기준일 ' + SCAN.asOf + ')');
  process.exit(0);
}
fs.mkdirSync(path.dirname(OUT_JS), { recursive: true });
fs.writeFileSync(OUT_JS, text, 'utf8');
console.log('[hq_market] wrote ' + path.relative(ROOT, OUT_JS) + ' · ' + SCAN.count + '종목 · 기준일 ' + SCAN.asOf
  + ' · 추세1위 ' + (WALL.picks.trend ? WALL.picks.trend.sym : '-') + ' · 스윙1위 ' + (WALL.picks.swing ? WALL.picks.swing.sym : '-'));
