#!/usr/bin/env python3
"""CKQ-10 자체검사 — 전설 기법 팀원 2인 식별자·전략 연결·가드·멱등 키.

    python3 ext/ckq10-legend-crew/selftest.py

검사 항목
  · 식별자 2개(lg_turtle·lg_vcp)가 기존 CREW(hq/js/hq_crew.js) 및 CKQ-09 과 겹치지 없다
  · 팀원당 전략 1개로 잠긴다 — 다른 전략 key 로 바꾸거나 대체 거래할 수 없다
  · 규칙 버전·라벨·최소 봉·거래량 사용 여부가 원본(`hq_crew_chart_legend.mjs`)과 다르면 세션을 만들지 않는다
  · 체결은 판단 다음 실제 일봉 시가, 롱 전용 단일 포지션, 청산은 각 규칙의 신호(보유기간 상한 없음)
  · VCP 압축 돌파가가 장악형·쌍바닥 규칙과 섞이지 않는다
  · 같은 기간의 다른 from/to 는 거부(기간 키), 같은 실행 재시도는 원장을 다시 쌓지 않는다(멱등 키)
  · QQQ 공통 등락으로 대신 지급하는 경로가 없다(지급 함수가 시장값을 읽지 않는다)
  · 상점 등록 계획은 반환만 하고 채용은 꺼져 있다
  · (원본 모듈을 읽을 수 있으면) 실제 `hq_crew_chart_legend.mjs` 로 두 규칙을 재생해 계약을 확인한다
이 스크립트는 읽기 전용이다 — 파일·지갑·서버를 쓰지 않는다.
"""
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
MOD = os.path.join(HERE, 'legend_crew_registry.js')
CREW_SRC = os.path.join(ROOT, 'hq', 'js', 'hq_crew.js')

SOURCE_COMMIT = '8ced09ef73224f83839eade1c0f3a604ea2380a2'
SOURCE_PATH = 'hq/js/hq_crew_chart_legend.mjs'

FAILS, PASS, SKIPS = [], [], []

NEW_KEYS = ['lg_turtle', 'lg_vcp']
NEW_STRATEGIES = ['turtle55', 'vcp3']
CKQ09_KEYS = ['sh_rebound', 'sh_breakout', 'sh_engulfing', 'sh_pullback']


def check(name, cond, detail=''):
    (PASS if cond else FAILS).append((name, detail if not cond else ''))


def skip(name, why):
    SKIPS.append((name, why))


def read(p):
    with open(p, encoding='utf-8') as f:
        return f.read()


def git(*args):
    return subprocess.run(['git'] + list(args), cwd=ROOT, capture_output=True, text=True)


def load_real_module():
    """닷 검증 모듈을 읽는다 — 파일이 있으면 그것을, 없으면 고정 커밋에서 꺼낸다."""
    p = os.path.join(ROOT, SOURCE_PATH)
    if os.path.exists(p):
        return read(p), 'worktree'
    for spec in (SOURCE_COMMIT + ':' + SOURCE_PATH, 'origin/dot/crew-chart-legend:' + SOURCE_PATH):
        r = git('show', spec)
        if r.returncode == 0 and r.stdout.strip():
            return r.stdout, 'git show ' + spec
    return None, None


def esm_to_script(src):
    """quickjs 실행용 — export 키워드만 떼고 Object.hasOwn 폴리필을 붙인다(원본 파일은 그대로)."""
    out = re.sub(r'^export\s+', '', src, flags=re.M)
    return out


HARNESS = r"""
(function () {
  var out = {};
  function err(fn) { try { fn(); return ''; } catch (e) { return String((e && e.message) || e); } }
  function mkBars(specs, startUTC) {
    var a = [], t = startUTC || Date.UTC(2020, 0, 2);
    for (var i = 0; i < specs.length; i++) {
      var s = specs[i], d = new Date(t + i * 86400000).toISOString().slice(0, 10);
      a.push({ date: d, open: s[0], high: s[1], low: s[2], close: s[3], volume: s[4] });
    }
    return a;
  }
  function push(arr, n, o, h, l, c, v) { for (var i = 0; i < n; i++) arr.push([o, h, l, c, v]); return arr; }

  /* ── 가짜 규칙 모듈: 인터페이스 계약 검사용 ── */
  function mkRules(cfg) {
    cfg = cfg || {};
    var calls = [];
    var rules = cfg.rules || {
      turtle55: { label: '터틀 추세추종가', version: 'turtle-style-long-55-20-v1', minBars: 55, usesVolume: false },
      vcp3: { label: 'VCP 압축 돌파가', version: 'vcp-inspired-long-3-stage-v1', minBars: 24, usesVolume: true }
    };
    return {
      legendRules: rules,
      calls: calls,
      judge: function (rs, i, key, position) {
        calls.push('judge:' + key + ':' + i + ':' + (position ? 'pos' : 'flat'));
        if (cfg.judge) return cfg.judge(rs, i, key, position, rules[key]);
        return { side: 'hold', reason: 'no_signal', version: rules[key].version, decisionDate: rs[i].date };
      },
      replayLegend: function (rs, key, opts) {
        calls.push('replay:' + key + ':' + opts.from + '-' + opts.to);
        return cfg.reply ? cfg.reply(rs, key, opts, rules[key]) : fixtureReply(rs, key, opts, rules[key]);
      }
    };
  }

  /* 정상 체결 1왕복 — 판단 buyIdx 종가 → 다음 봉 시가, 판단 sellIdx 종가 → 다음 봉 시가 */
  function fixtureReply(rows, key, opts, mod) {
    var crew = CKQ10.crewByKey(key === 'turtle55' ? 'lg_turtle' : 'lg_vcp');
    var from = opts.from, to = opts.to;
    var buyIdx = from + 10, sellIdx = from + 30;
    var decisions = [];
    for (var i = from; i < to; i++) {
      var side = 'hold', reason = 'no_signal';
      if (i === buyIdx) { side = 'buy'; reason = crew.entryReason; }
      if (i === sellIdx) { side = 'sell'; reason = crew.exitReason; }
      decisions.push({ side: side, reason: reason, version: mod.version, decisionDate: rows[i].date });
    }
    var bp = rows[buyIdx + 1].open, units = 10000 / (bp * 1.0003);
    var sp = rows[sellIdx + 1].open;
    return {
      decisions: decisions, endingEquity: 10030, openPosition: false, unfilled: null,
      fills: [
        { side: 'buy', reason: crew.entryReason, version: mod.version, decisionDate: rows[buyIdx].date,
          fillDate: rows[buyIdx + 1].date, observedOpen: bp, fillPrice: bp, units: units, fee: units * bp * 0.0003 },
        { side: 'sell', reason: crew.exitReason, version: mod.version, decisionDate: rows[sellIdx].date,
          fillDate: rows[sellIdx + 1].date, observedOpen: sp, fillPrice: sp, units: units,
          fee: units * sp * 0.0003, netPnl: 25 }
      ]
    };
  }

  /* ── 고정 시세 ── */
  var S = [];
  push(S, 40, 100, 101, 99, 100, 1000000);
  var S2 = mkBars(S);
  var VI = mkBars(S.slice(0, 41), Date.UTC(2023, 2, 6));   /* 계약 위반 검사용 별도 시세 */

  out.crewCount = CKQ10.CREWS.length;
  out.keys = CKQ10.CREWS.map(function (c) { return c.key; });
  out.names = CKQ10.CREWS.map(function (c) { return c.nm; });
  out.strategies = CKQ10.CREWS.map(function (c) { return c.strategyKey; });
  out.ruleVersions = CKQ10.CREWS.map(function (c) { return c.ruleVersion; });
  out.moduleVersions = CKQ10.CREWS.map(function (c) { return c.moduleVersion; });
  out.minBars = CKQ10.CREWS.map(function (c) { return c.minBars; });
  out.usesVolume = CKQ10.CREWS.map(function (c) { return c.usesVolume; });
  out.entryReasons = CKQ10.CREWS.map(function (c) { return c.entryReason; });
  out.exitReasons = CKQ10.CREWS.map(function (c) { return c.exitReason; });
  var de = CKQ10.CONTRACT;
  out.decision = de.decision; out.fill = de.fill; out.exitKind = de.exit;
  out.holdingCap = de.holdingCap; out.direction = de.direction; out.maxPos = de.maxOpenPositions;
  out.timeframe = de.timeframe;
  out.recruitEnabled = CKQ10.RECRUIT.enabled;
  out.listedInShop = CKQ10.RECRUIT.listedInShop;
  out.recruitReason = CKQ10.RECRUIT.reason;
  out.sourceCommit = CKQ10.SOURCE.commit;
  out.sourcePath = CKQ10.SOURCE.path;
  out.sourceBranch = CKQ10.SOURCE.branch;
  out.sourceStrategies = CKQ10.SOURCE.strategies;
  out.itemEffect = CKQ10.ITEM_EFFECT;
  out.rulesText = CKQ10.CREWS.map(function (c) {
    return [c.entryRule, c.exitRule, c.entryReason, c.exitReason].join('|');
  });
  out.separateFrom = CKQ10.CREWS.map(function (c) { return c.separateFrom; });

  /* ── 규칙 모듈 연결 검사 ── */
  out.unknownCrewThrows = err(function () { CKQ10.createSession('lg_nope', mkRules()); });
  out.noModuleThrows = err(function () { CKQ10.createSession('lg_turtle', null); });
  out.noLegendRulesThrows = err(function () {
    CKQ10.createSession('lg_turtle', { judge: function () {}, replayLegend: function () {} });
  });
  out.badVersionThrows = err(function () {
    var r = mkRules(); r.legendRules = { turtle55: { label: '터틀 추세추종가', version: 'turtle-style-long-55-20-v2', minBars: 55, usesVolume: false }, vcp3: r.legendRules.vcp3 };
    CKQ10.createSession('lg_turtle', r);
  });
  out.badLabelThrows = err(function () {
    var r = mkRules(); r.legendRules = { turtle55: { label: '모멘텀 트레이더', version: 'turtle-style-long-55-20-v1', minBars: 55, usesVolume: false }, vcp3: r.legendRules.vcp3 };
    CKQ10.createSession('lg_turtle', r);
  });
  out.badMinBarsThrows = err(function () {
    var r = mkRules(); r.legendRules = { turtle55: r.legendRules.turtle55, vcp3: { label: 'VCP 압축 돌파가', version: 'vcp-inspired-long-3-stage-v1', minBars: 20, usesVolume: true } };
    CKQ10.createSession('lg_vcp', r);
  });
  out.badVolumeFlagThrows = err(function () {
    var r = mkRules(); r.legendRules = { turtle55: r.legendRules.turtle55, vcp3: { label: 'VCP 압축 돌파가', version: 'vcp-inspired-long-3-stage-v1', minBars: 24, usesVolume: false } };
    CKQ10.createSession('lg_vcp', r);
  });
  out.missingReplayThrows = err(function () {
    var r = mkRules(); delete r.replayLegend;
    CKQ10.createSession('lg_vcp', r);
  });

  /* ── 전략 잠금 ── */
  var rules1 = mkRules();
  var A = CKQ10.createSession('lg_turtle', rules1);
  var j1 = A.judge(S2, 30);                      /* 세션엔 시세를 먼저 넣는다 */
  var j2 = A.judge(S2, 31, true);
  out.judgeCalls = rules1.calls.join(',');
  out.judgeSide = j1.side;
  out.judgeVersion = j1.ruleVersion;
  out.sameOk = (function () { try { return A.assertSameStrategy('turtle55') === true; } catch (e) { return false; } })();
  out.crossThrows = err(function () { A.assertSameStrategy('vcp3'); });
  out.badJudgeSide = err(function () {
    var r = mkRules({ judge: function (rs, i, key, pos, mod) { return { side: 'long', reason: 'x', version: mod.version, decisionDate: rs[i].date }; } });
    var ss = CKQ10.createSession('lg_turtle', r);
    ss.judge(S2, 30);
  });
  out.badJudgeReason = err(function () {
    var r = mkRules({ judge: function (rs, i, key, pos, mod) { return { side: 'buy', reason: 'bullish_engulfing', version: mod.version, decisionDate: rs[i].date }; } });
    var ss = CKQ10.createSession('lg_vcp', r);
    ss.judge(S2, 30);
  });
  out.badJudgeDate = err(function () {
    var r = mkRules({ judge: function (rs, i, key, pos, mod) { return { side: 'hold', reason: 'x', version: mod.version, decisionDate: rs[0].date }; } });
    var ss = CKQ10.createSession('lg_turtle', r);
    ss.judge(S2, 30);
  });

  /* ── 정상 재생 + 멱등/기간 키 ── */
  var rules2 = mkRules();
  var B = CKQ10.createSession('lg_turtle', rules2);
  var before = JSON.stringify(S2);
  var r1 = B.replay(S2, {});
  out.okFills = r1.fills.length;
  out.okHolding = r1.fills[1].holdingSessions;
  out.okRuleVersion = r1.fills[0].ruleVersion;
  out.okDedup = r1.deduplicated;
  out.okPeriodKey = r1.periodKey;
  out.okExecKey = r1.executionKey;
  out.okLedgerFills = r1.ledger.fills;
  out.okLedgerPnl = r1.ledger.netPnl;
  out.rowsUnchanged = (JSON.stringify(S2) === before);
  out.periodKeyShape = (function () {
    return r1.periodKey === (S2[0].date + '..' + S2[S2.length - 1].date + '#' + S2.length);
  })();

  var r2 = B.replay(S2, {});
  out.dupFlag = r2.deduplicated;
  out.dupSameKey = (r2.executionKey === r1.executionKey);
  out.dupLedgerFills = r2.ledger.fills;
  out.dupResultFills = r2.fills.length;

  /* 같은 기간, 다른 창 → 거부 */
  out.periodMismatch = err(function () { B.replay(S2, { from: 0, to: S2.length - 1 }); });
  out.periodKeyDiffers = (CKQ10.periodKey(S2, 0, S2.length) !== CKQ10.periodKey(S2, 1, S2.length));
  /* 같은 기간, 다른 비용 → 실행 키 충돌 */
  out.runKeyConflict = err(function () { B.replay(S2, { fee: 0.001 }); });
  /* 다른 비용은 다른 실행 키 */
  out.execKeyTermsDiffer = (A.executionKeyOf(S2, 0, S2.length, {}) !== A.executionKeyOf(S2, 0, S2.length, { fee: 0.001 }));

  /* 다른 세션의 같은 실행 → 재계산 없이 중복 표시, 원장 0 */
  var C = CKQ10.createSession('lg_turtle', mkRules());
  var r3 = C.replay(S2, {});
  out.crossSessionDedup = r3.deduplicated;
  out.crossSessionLedger = r3.ledger.fills;
  var reg = CKQ10.runRegistry();
  out.registryHasKey = reg.entries.some(function (e) { return e.executionKey === r1.executionKey; });
  out.registryFills = (function () {
    for (var i = 0; i < reg.entries.length; i++) if (reg.entries[i].executionKey === r1.executionKey) return reg.entries[i].fills;
    return -1;
  })();
  out.registryPeriod = (function () {
    for (var i = 0; i < reg.entries.length; i++) if (reg.entries[i].executionKey === r1.executionKey) return reg.entries[i].periodKey;
    return '';
  })();

  /* 같은 날짜 범위, 다른 값(다른 종목) → 다른 시세 지문 · 실행 키 */
  var SD = mkBars(S.slice(0, 40), Date.UTC(2022, 7, 1));
  var SD2 = mkBars(S.slice(0, 40), Date.UTC(2022, 7, 1));
  for (var q = 0; q < SD2.length; q++) SD2[q].close = SD2[q].close + 5;
  var D1 = CKQ10.createSession('lg_turtle', mkRules());
  var d1 = D1.replay(SD, {});
  var D2 = CKQ10.createSession('lg_turtle', mkRules());
  var d2 = D2.replay(SD2, {});
  out.sameDatesSigDiffers = (CKQ10.rowSignature(SD) !== CKQ10.rowSignature(SD2));
  out.sameDatesExecDiffers = (d1.executionKey !== d2.executionKey);
  out.sameDatesBothRan = (d1.deduplicated === false && d2.deduplicated === false && d2.ledger.fills === 2);
  var D3 = CKQ10.createSession('lg_turtle', mkRules());
  out.sameSeriesDedup = D3.replay(SD, {}).deduplicated;

  /* 판단 배열이 창 길이와 다르면 거부 */
  out.shortDecisions = err(function () {
    var r = mkRules({ reply: function (rs, key, opts) { var x = fixtureReply(rs, key, opts, r.legendRules[key]); x.decisions.pop(); return x; } });
    CKQ10.createSession('lg_vcp', r).replay(VI, {});
  });

  /* ── 체결 계약 위반 ── */
  function replayErr(mut) {
    var r = mkRules({ reply: function (rs, key, opts) {
      var x = fixtureReply(rs, key, opts, r.legendRules[key]); mut(x, rs); return x;
    } });
    var ss = CKQ10.createSession('lg_turtle', r);
    return err(function () { ss.replay(VI, {}); });
  }
  out.sameDayFill = replayErr(function (x) { x.fills[0].fillDate = x.fills[0].decisionDate; });
  out.notNextBar = replayErr(function (x, rs) { x.fills[1].fillDate = rs[24].date; });
  out.buyWhileHolding = replayErr(function (x, rs) {
    x.fills.splice(1, 0, { side: 'buy', reason: 'prior_55_high_broken', version: 'turtle-style-long-55-20-v1',
      decisionDate: rs[15].date, fillDate: rs[16].date, observedOpen: 100, fillPrice: 100, units: 10, fee: 0.3 });
  });
  out.sellWithoutPosition = replayErr(function (x) { x.fills.shift(); });
  out.noVersion = replayErr(function (x) { delete x.fills[0].version; });
  out.wrongVersion = replayErr(function (x) { x.fills[1].version = 'vcp-inspired-long-3-stage-v1'; });
  out.buffApplied = replayErr(function (x) { x.fills[1].gameBuffApplied = true; });
  out.noNetPnl = replayErr(function (x) { delete x.fills[1].netPnl; });
  out.badOpenPosition = replayErr(function (x) { x.openPosition = true; });
  out.badEquity = replayErr(function (x) { x.endingEquity = null; });
  out.mutatesMarket = err(function () {
    var r = mkRules({ reply: function (rs, key, opts) { rs[0].close = 999; return fixtureReply(rs, key, opts, r.legendRules[key]); } });
    CKQ10.createSession('lg_vcp', r).replay(VI, {});
  });
  var other = mkBars(S.slice(0, 39));
  out.marketMismatch = err(function () { B.replay(other, {}); });

  /* ── 두 세션 — 같은 시세·기간, 분리된 원장 ── */
  var T2 = mkBars(S.slice(0, 41), Date.UTC(2021, 5, 1));
  var snaps = CKQ10.CREWS.map(function (c) {
    var ss = CKQ10.createSession(c.key, mkRules());
    ss.replay(T2, {});
    return ss.snapshot();
  });
  var share = CKQ10.sharedMarketCheck(snaps);
  out.sharedOk = share.ok;
  out.sharedProblems = share.problems.join(',');
  out.sharedPeriod = share.periodKey;
  out.sharedSig = share.signature;
  out.ledgerIds = snaps.map(function (s) { return s.ledgerId; });
  out.distinctLedgers = (new Set(out.ledgerIds)).size === snaps.length;
  out.ledgerVersions = snaps.map(function (s) { return s.ledger.ruleVersion; });
  out.sharedOneOnly = CKQ10.sharedMarketCheck([snaps[0]]).ok;

  /* ── 지급 가드 ── */
  var reads = 0, ctx = {};
  Object.defineProperty(ctx, 'marketChg', { get: function () { reads++; return 0.05; }, configurable: true });
  Object.defineProperty(ctx, 'qqq', { get: function () { reads++; return { chg: 0.05 }; }, configurable: true });
  var dps = CKQ10.CREWS.map(function (c) { return CKQ10.dailyPnl(c.key, ctx); });
  out.marketReads = reads;
  out.allNotPayable = dps.every(function (x) { return x.payable === false && x.pnl === 0 && x.qqqFallbackUsed === false && x.marketContextRead === false; });
  out.fallbackThrows = err(function () { CKQ10.registerFallback(); });
  out.unknownPnl = CKQ10.dailyPnl('lg_nope', {}).status;

  /* ── 상점 계획 · 채용 차단 ── */
  var plan = CKQ10.shopCardPlan();
  out.planCount = plan.length;
  out.planFields = plan.every(function (p) {
    return p.k && p.em && p.nm && p.price > 0 && p.alloc > 0 && p.beta > 0 && p.pay > 0 && p.cap && p.skill && p.say
      && p.strategyKey && p.ruleVersion && p.recruitEnabled === false && p.base === null && p.grade === 0;
  });
  out.caps = plan.map(function (p) { return p.cap; });
  out.expectedCaps = plan.map(function (p) { return '운용 ' + CKQ10.usd(p.alloc) + ' · 신호 청산 · 일급 ' + CKQ10.usd(p.pay * 0.25); });
  out.planStrategies = plan.map(function (p) { return p.strategyKey; });
  out.blockedOk = CKQ10.CREWS.every(function (c) {
    var b = CKQ10.recruitBlocked(c.key);
    return b.canRecruit === false && b.listedInShop === false && b.reason === 'payout_path_not_ready';
  });
  var liveLookup = function (k) { return LIVE_CREW_KEYS.indexOf(k) >= 0 ? { k: k } : null; };
  var live = CKQ10.liveRegistrationCheck(liveLookup);
  out.liveOk = live.ok;
  out.liveRows = live.crews.map(function (r) { return r.crewKey + ':' + (r.registered ? 'on' : 'off'); });
  out.fakeLookupOk = CKQ10.liveRegistrationCheck(function (k) { return (k === 'lg_vcp') ? { k: k } : null; }).ok;

  /* ── (선택) 실제 원본 모듈로 두 규칙 재생 ── */
  if (typeof REAL_LEGEND !== 'undefined' && REAL_LEGEND) {
    var RT = [];
    push(RT, 60, 100, 101, 99, 100, 1000000);
    RT.push([100, 104, 100, 103, 1200000]);
    push(RT, 20, 103, 105, 102, 104, 1100000);
    RT.push([104, 104, 100, 101, 1300000]);
    RT.push([101, 102, 100, 101, 1200000]);
    var RTb = mkBars(RT, Date.UTC(2024, 5, 3));
    var rT = CKQ10.createSession('lg_turtle', REAL_LEGEND).replay(RTb, {});
    out.realTurtleFills = rT.fills.length;
    out.realTurtleBuy = rT.fills[0] ? [rT.fills[0].decisionDate, rT.fills[0].fillDate, rT.fills[0].reason] : null;
    out.realTurtleSell = rT.fills[1] ? [rT.fills[1].decisionDate, rT.fills[1].fillDate, rT.fills[1].reason] : null;
    out.realTurtleHold = rT.fills[1] ? rT.fills[1].holdingSessions : null;
    out.realTurtleOpen = rT.openPosition;

    var RV = [];
    push(RV, 16, 106, 118, 98, 106, 2500000);
    push(RV, 8, 108, 120, 100, 108, 2000000);
    push(RV, 8, 107, 116, 100, 107, 1600000);
    push(RV, 8, 106, 112, 100, 106, 1200000);
    RV.push([107, 116, 106, 115, 1800000]);
    push(RV, 9, 110, 112, 108, 110, 1300000);
    RV.push([110, 110, 99, 100, 1400000]);
    RV.push([100, 101, 98, 99, 1300000]);
    var RVb = mkBars(RV, Date.UTC(2024, 8, 2));
    var rV = CKQ10.createSession('lg_vcp', REAL_LEGEND).replay(RVb, {});
    out.realVcpFills = rV.fills.length;
    out.realVcpBuy = rV.fills[0] ? [rV.fills[0].decisionDate, rV.fills[0].fillDate, rV.fills[0].reason] : null;
    out.realVcpSell = rV.fills[1] ? [rV.fills[1].decisionDate, rV.fills[1].fillDate, rV.fills[1].reason] : null;
    out.realVcpOpen = rV.openPosition;
    /* 원본 judge 는 VCP 수축 미충족 구간에서는 매수하지 않는다 */
    var flatBars = mkBars(push([], 40, 100, 101, 99, 100, 1000000), Date.UTC(2024, 2, 4));
    out.realVcpNoSignal = REAL_LEGEND.judge(flatBars, 39, 'vcp3', false).side;
    out.realTurtleNoSignal = REAL_LEGEND.judge(flatBars, 39, 'turtle55', false).side;
  }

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

    real_src, where = load_real_module()
    used_real = False
    if real_src:
        try:
            ctx.eval('if (!Object.hasOwn) { Object.hasOwn = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); }; }')
            ctx.eval(esm_to_script(real_src))
            ctx.eval('var REAL_LEGEND = { legendRules: legendRules, judge: judge, replayLegend: replayLegend };')
            used_real = True
        except Exception as e:  # 원본을 읽지 못하면 실제 모듈 검사만 건너뛴다
            skip('실제 원본 모듈 재생', 'quickjs 로드 실패: %s' % e)
    r = json.loads(ctx.eval(HARNESS))
    return r, keys, where, used_real


def main():
    mod_src = read(MOD)
    crew_src = read(CREW_SRC)
    r, live_keys, real_where, used_real = dynamic()

    # ── 식별자 ────────────────────────────────────────────────
    check('팀원 2명', r['crewCount'] == 2, str(r['crewCount']))
    check('식별자 = lg_turtle · lg_vcp', r['keys'] == NEW_KEYS, str(r['keys']))
    check('상점 이름 = 터틀 추세추종가 · VCP 압축 돌파가', r['names'] == ['터틀 추세추종가', 'VCP 압축 돌파가'], str(r['names']))
    check('식별자 2개 모두 기존 CREW 에 없음', all(k not in live_keys for k in NEW_KEYS),
          '겹침: %s' % [k for k in NEW_KEYS if k in live_keys])
    check('식별자 2개 모두 CKQ-09 단기 4인과 다름', all(k not in CKQ09_KEYS for k in NEW_KEYS))
    check('담당 전략 = turtle55 · vcp3', r['strategies'] == NEW_STRATEGIES, str(r['strategies']))
    check('규칙 버전 2개가 서로 다르고 원본 버전 문자열을 포함',
          len(set(r['ruleVersions'])) == 2
          and r['ruleVersions'][0].endswith('@turtle-style-long-55-20-v1')
          and r['ruleVersions'][1].endswith('@vcp-inspired-long-3-stage-v1'),
          str(r['ruleVersions']))
    check('최소 봉 = 55 · 24', r['minBars'] == [55, 24], str(r['minBars']))
    check('거래량 사용 = 터틀 미사용 · VCP 사용', r['usesVolume'] == [False, True], str(r['usesVolume']))
    check('규칙 원본 = dot/crew-chart-legend 8ced09e · hq_crew_chart_legend.mjs',
          r['sourceCommit'] == SOURCE_COMMIT and r['sourcePath'] == SOURCE_PATH
          and r['sourceBranch'] == 'dot/crew-chart-legend', '%s / %s / %s' % (r['sourceCommit'], r['sourcePath'], r['sourceBranch']))
    check('원본 전략 key = turtle55 · vcp3', r['sourceStrategies'] == NEW_STRATEGIES, str(r['sourceStrategies']))

    # ── 규칙 모듈 연결 검사 ───────────────────────────────────
    check('없는 팀원 key 는 세션 생성 거부', 'unknown legend crew' in r['unknownCrewThrows'], r['unknownCrewThrows'])
    check('규칙 모듈이 없으면 거부', 'rules_module_required' in r['noModuleThrows'], r['noModuleThrows'])
    check('legendRules 가 없으면 거부', 'legend_rules_missing' in r['noLegendRulesThrows'], r['noLegendRulesThrows'])
    check('규칙 버전이 다르면 세션 생성 거부', 'rules_version_mismatch' in r['badVersionThrows'], r['badVersionThrows'])
    check('규칙 라벨이 팀원 이름과 다르면 거부', 'rules_label_mismatch' in r['badLabelThrows'], r['badLabelThrows'])
    check('최소 봉이 다르면 거부', 'rules_minbars_mismatch' in r['badMinBarsThrows'], r['badMinBarsThrows'])
    check('VCP 거래량 사용 플래그가 다르면 거부', 'rules_volume_flag_mismatch' in r['badVolumeFlagThrows'], r['badVolumeFlagThrows'])
    check('재생 함수가 없으면 거부', 'rules_module_incomplete' in r['missingReplayThrows'], r['missingReplayThrows'])

    # ── 전략 잠금 ─────────────────────────────────────────────
    check('판단은 잠긴 전략 key 로만 호출', 'judge:turtle55:30:flat' in r['judgeCalls'] and 'judge:turtle55:31:pos' in r['judgeCalls'],
          r['judgeCalls'])
    check('판단 기록에 팀원 전략·규칙 버전', r['judgeSide'] == 'hold' and 'ckq10.lg_turtle@' in r['judgeVersion'],
          '%s / %s' % (r['judgeSide'], r['judgeVersion']))
    check('같은 전략 key 는 통과', r['sameOk'] is True)
    check('다른 전략 key 는 결합 금지로 거부', 'cross_strategy_forbidden' in r['crossThrows'], r['crossThrows'])
    check('알 수 없는 판단 side 는 거부', 'side=long' in r['badJudgeSide'], r['badJudgeSide'])
    check('VCP 판단 사유가 장악형이면 거부', 'entry reason=bullish_engulfing' in r['badJudgeReason'], r['badJudgeReason'])
    check('판단 날짜가 그 봉이 아니면 거부', 'decisionDate=' in r['badJudgeDate'], r['badJudgeDate'])

    # ── 체결 계약 ─────────────────────────────────────────────
    check('정상 재생 2체결 · 판단 다음 봉 시가', r['okFills'] == 2 and r['okRuleVersion'] == 'turtle-style-long-55-20-v1',
          '%s / %s' % (r['okFills'], r['okRuleVersion']))
    check('보유 21거래일도 통과(전설 기법은 보유 상한 없음)', r['okHolding'] == 21, str(r['okHolding']))
    check('정상 재생은 중복 아님 · 원장 2체결', r['okDedup'] is False and r['okLedgerFills'] == 2,
          '%s / %s' % (r['okDedup'], r['okLedgerFills']))
    check('체결 후에도 봉 배열 불변', r['rowsUnchanged'] is True)
    check('체결이 판단일과 같은 날이면 거부', 'fill not after decision' in r['sameDayFill'], r['sameDayFill'])
    check('체결이 바로 다음 봉이 아니면 거부', 'fill not next observed bar' in r['notNextBar'], r['notNextBar'])
    check('보유 중 추가 매수는 거부(롱 단일 포지션)', 'buy while position open' in r['buyWhileHolding'], r['buyWhileHolding'])
    check('포지션 없는 매도는 거부', 'sell without position' in r['sellWithoutPosition'], r['sellWithoutPosition'])
    check('체결에 규칙 버전이 없으면 거부', 'ruleVersion=' in r['noVersion'], r['noVersion'])
    check('다른 규칙 버전이 섞이면 거부', 'ruleVersion=vcp-inspired' in r['wrongVersion'], r['wrongVersion'])
    check('연구 손익에 게임 버프가 붙으면 거부', 'game buff applied' in r['buffApplied'], r['buffApplied'])
    check('청산에 순손익이 없으면 거부', 'netPnl missing' in r['noNetPnl'], r['noNetPnl'])
    check('마지막 체결과 openPosition 이 어긋나면 거부', 'openPosition inconsistent' in r['badOpenPosition'], r['badOpenPosition'])
    check('최종 자산이 수치가 아니면 거부', 'endingEquity missing' in r['badEquity'], r['badEquity'])
    check('공유 봉 배열을 고치면 거부(읽기 전용)', 'market_mutated' in r['mutatesMarket'], r['mutatesMarket'])
    check('판단 배열 길이가 창과 다르면 거부', 'decisions length' in r['shortDecisions'], r['shortDecisions'])
    check('다른 기간 봉을 넣으면 거부', 'market_mismatch' in r['marketMismatch'], r['marketMismatch'])

    # ── 기간 키 · 실행 멱등 키 (CKQ-09 지적) ────────────────────
    check('기간 키 = 첫날..끝날#봉수', r['periodKeyShape'] is True, r['okPeriodKey'])
    check('같은 실행 재시도 1회차는 중복 아님', r['okDedup'] is False)
    check('같은 실행 재시도 2회차 = 중복 표시 · 실행 키 동일', r['dupFlag'] is True and r['dupSameKey'] is True,
          '%s / %s' % (r['dupFlag'], r['dupSameKey']))
    check('재시도 후 원장 체결 합계가 늘지 않음(2 유지)', r['dupLedgerFills'] == 2 and r['dupResultFills'] == 2,
          '%s / %s' % (r['dupLedgerFills'], r['dupResultFills']))
    check('같은 기간의 다른 from/to 는 기간 키로 거부', 'period_mismatch' in r['periodMismatch'], r['periodMismatch'])
    check('창이 다르면 기간 키도 다름', r['periodKeyDiffers'] is True)
    check('같은 기간의 다른 비용은 실행 키 충돌로 거부', 'run_key_conflict' in r['runKeyConflict'], r['runKeyConflict'])
    check('비용이 다르면 실행 키도 다름', r['execKeyTermsDiffer'] is True)
    check('다른 세션의 같은 실행도 중복 표시 · 원장 0', r['crossSessionDedup'] is True and r['crossSessionLedger'] == 0,
          '%s / %s' % (r['crossSessionDedup'], r['crossSessionLedger']))
    check('같은 날짜 범위·다른 값(다른 종목)은 다른 시세 지문·실행 키',
          r['sameDatesSigDiffers'] is True and r['sameDatesExecDiffers'] is True, '%s / %s' % (r['sameDatesSigDiffers'], r['sameDatesExecDiffers']))
    check('다른 종목은 서로 중복 처리하지 않고 각각 원장에 쌓임',
          r['sameDatesBothRan'] is True and r['sameSeriesDedup'] is True, '%s / %s' % (r['sameDatesBothRan'], r['sameSeriesDedup']))
    check('실행 원장에 실행 키 · 기간 키 · 체결 2건 기록',
          r['registryHasKey'] is True and r['registryFills'] == 2 and r['registryPeriod'] == r['okPeriodKey'],
          '%s / %s / %s' % (r['registryHasKey'], r['registryFills'], r['registryPeriod']))

    # ── 두 세션 — 같은 시세·기간, 분리된 원장 ───────────────────
    check('두 세션이 같은 시세·기간 키를 공유', r['sharedOk'] is True, r['sharedProblems'])
    check('두 세션의 원장은 서로 다른 객체', r['distinctLedgers'] is True, str(r['ledgerIds']))
    check('원장마다 자기 규칙 버전을 가짐', len(set(r['ledgerVersions'])) == 2, str(r['ledgerVersions']))
    check('세션 하나만으로는 공유 검사 실패', r['sharedOneOnly'] is False)

    # ── QQQ 대체 지급 금지 ────────────────────────────────────
    check('지급 함수가 시장값을 읽지 않음', r['marketReads'] == 0, str(r['marketReads']))
    check('두 팀원 모두 지급 불가 · pnl 0 · 대체 지급 없음', r['allNotPayable'] is True)
    check('대체 지급 등록은 예외', 'qqq_fallback_forbidden' in r['fallbackThrows'], r['fallbackThrows'])
    check('없는 팀원 지급 조회 = unknown_crew', r['unknownPnl'] == 'unknown_crew', r['unknownPnl'])

    # ── 상점 계획 · 채용 비활성 ────────────────────────────────
    check('상점 카드 계획 2장 · 필수 필드 충족', r['planCount'] == 2 and r['planFields'] is True)
    check('카드 cap 문구 = 게임 표시값(운용=alloc · 일급=pay×0.25)',
          all(re.match(r'^운용 \$[\d,]+ · 신호 청산 · 일급 \$[\d,]+$', c) for c in r['caps'])
          and r['caps'] == r['expectedCaps'], '%s vs %s' % (r['caps'], r['expectedCaps']))
    check('카드 전략 순서 = 터틀 · VCP', r['planStrategies'] == NEW_STRATEGIES, str(r['planStrategies']))
    check('채용 플래그 꺼짐 · 상점 미등록 · 사유 payout_path_not_ready',
          r['recruitEnabled'] is False and r['listedInShop'] is False and r['recruitReason'] == 'payout_path_not_ready')
    check('팀원별 채용 차단', r['blockedOk'] is True)
    check('실제 CREW 조회로 미등록 확인(2/2 off)',
          r['liveOk'] is True and r['liveRows'] == [k + ':off' for k in NEW_KEYS], str(r['liveRows']))
    check('등록된 것처럼 보이면 검사 실패', r['fakeLookupOk'] is False)

    # ── VCP 압축 돌파가 = 장악형·쌍바닥과 분리 ──────────────────
    vcp_rules = r['rulesText'][1]
    check('VCP 규칙 문장에 장악형·쌍바닥 규칙 없음',
          not re.search(r'engulf|장악|double[_ ]?bottom|쌍바닥', vcp_rules), vcp_rules)
    check('VCP 는 3단 수축·거래량 조건을 명시', '3구간' in vcp_rules and '85%' in vcp_rules and '1.3배' in vcp_rules)
    check('VCP 팀원은 기존 vcp·candle 과 분리 표시', set(r['separateFrom'][1]) == {'candle', 'vcp'}, str(r['separateFrom'][1]))
    check('터틀 규칙 문장에 55봉 고점·20봉 저점 명시', '55일봉' in r['rulesText'][0] and '20일봉' in r['rulesText'][0])

    # ── 아이템 효과 범위 ──────────────────────────────────────
    ie = r['itemEffect']
    check('전략 아이템 효과는 게임머니에만 (연구 주문·손익·비교 미적용)',
          ie['appliesToGameMoneyOnly'] is True and ie['appliesToResearchOrder'] is False
          and ie['appliesToResearchPnl'] is False and ie['appliesToStrategyComparison'] is False, json.dumps(ie))
    check('체결 계약 = 일봉 · 롱 전용 · 단일 포지션 · 신호 청산(상한 없음)',
          r['decision'] == 'daily_close' and r['fill'] == 'next_daily_open' and r['exitKind'] == 'signal_exit_only'
          and r['holdingCap'] is None and r['direction'] == 'long_only' and r['maxPos'] == 1 and r['timeframe'] == 'daily',
          json.dumps({k: r[k] for k in ['decision', 'fill', 'exitKind', 'holdingCap', 'direction', 'maxPos', 'timeframe']}))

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
          'CREW_PAY_BASE = 0.25;' in crew_src and 'function crewCapDesc(c)' in crew_src)
    face = crew_src[crew_src.index('CREW_FACE = {'):]
    face = face[:face.index('\n  };')]
    tend = crew_src[crew_src.index('CREW_TEND = {'):]
    tend = tend[:tend.index('\n  };')]
    check('초상화·성향 표에도 신규 key 없음(등록 표면 미변경)',
          all(k not in face for k in NEW_KEYS) and all(k not in tend for k in NEW_KEYS))
    check('게임 CREW 에 lg_* key 없음', 'lg_turtle' not in crew_src and 'lg_vcp' not in crew_src)

    # ── (선택) 실제 원본 모듈 재생 ────────────────────────────
    if used_real:
        check('실제 원본: 터틀 2체결 · 55봉 고점 돌파 진입', r.get('realTurtleFills') == 2
              and r.get('realTurtleBuy', [None, None, ''])[2] == 'prior_55_high_broken',
              json.dumps(r.get('realTurtleBuy')))
        check('실제 원본: 터틀 20봉 저점 이탈 청산 · 판단 다음 봉 시가',
              r.get('realTurtleSell', [None, None, ''])[2] == 'prior_20_low_broken'
              and bool(r.get('realTurtleSell')), json.dumps(r.get('realTurtleSell')))
        check('실제 원본: 터틀 보유 22거래일(상한 없음)', r.get('realTurtleHold') == 22, str(r.get('realTurtleHold')))
        check('실제 원본: VCP 2체결 · 3단 수축 돌파 진입', r.get('realVcpFills') == 2
              and r.get('realVcpBuy', [None, None, ''])[2] == 'three_stage_contraction_breakout',
              json.dumps(r.get('realVcpBuy')))
        check('실제 원본: VCP 20일선 이탈 청산', r.get('realVcpSell', [None, None, ''])[2] == 'close_below_ma20',
              json.dumps(r.get('realVcpSell')))
        check('실제 원본: 수축·거래량 미충족이면 VCP 매수 없음', r.get('realVcpNoSignal') == 'hold', str(r.get('realVcpNoSignal')))
        check('실제 원본: 55봉 이력 전에는 터틀 매수 없음', r.get('realTurtleNoSignal') == 'hold', str(r.get('realTurtleNoSignal')))
    else:
        skip('실제 원본 모듈 재생', 'hq_crew_chart_legend.mjs 를 읽을 수 없음')

    # ── 비대상 무수정 (분기 기준 커밋 대비) ───────────────────
    mb = git('merge-base', 'HEAD', 'origin/main')
    base = mb.stdout.strip() if mb.returncode == 0 and mb.stdout.strip() else '44fa1ff'
    diff = git('diff', '--name-only', base, '--')
    if diff.returncode == 0:
        touched = [p for p in diff.stdout.split('\n') if p.strip()]
        outside = [p for p in touched if not p.startswith('ext/ckq10-legend-crew/')]
        check('변경 파일이 ext/ckq10-legend-crew/ 밖으로 나가지 않음 (기준 %s)' % base[:7], not outside, str(outside))
        check('CKQ-09 경로(ext/ckq09-short-crew/) 미변경',
              not any(p.startswith('ext/ckq09-short-crew/') for p in touched), str(touched))
    else:
        skip('기준 커밋 대비 변경 파일 확인', diff.stderr.strip())

    for n, _ in PASS:
        print('  pass  ' + n)
    for n, d in SKIPS:
        print('  skip  ' + n + ' — ' + str(d))
    for n, d in FAILS:
        print('  FAIL  ' + n + (' — ' + str(d) if d else ''))
    print('\n%d pass · %d fail · %d skip' % (len(PASS), len(FAILS), len(SKIPS)))
    return 1 if FAILS else 0


if __name__ == '__main__':
    sys.exit(main())
