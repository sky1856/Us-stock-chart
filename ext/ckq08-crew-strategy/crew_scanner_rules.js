/* ============================================================
   CKQ-08 — AI 팀원 전략 ↔ 검색기(scripts/engine.js) 규칙 대응표
   ------------------------------------------------------------
   목적: 게임에서 채용하는 AI 팀원(hq/js/hq_crew.js 의 CREW)이 이미 가진
   '전문 전략'에 맞는 검색기 규칙만 골라, 팀원 전략을 그 규칙으로 보완한다.
   · 유형·직급을 늘리지 않는다 — CREW 배열에 있는 직종 그대로만 다룬다.
   · 비전략 보조 역할(리서치·공시/뉴스 모니터)은 대상에서 제외한다.
   · 게임 지갑·정산·상점·게시판·전략기 테스트는 건드리지 않는다.
     이 파일은 독립 확장 모듈이며 본편(hq/index.html·index.html)이 로드하지 않는다.

   대표 유형 1종(추세 애널리스트)만 구현했다. 나머지는 Dot 검수 기준
   (DOT SPEC CKQ-08)의 규칙 문장을 그대로 옮겨 'spec' 으로 적어 두고,
   원인 데이터·확정 시점이 없는 유형은 'hold' 로 보류 사유만 적는다.
   ============================================================ */
(function (root) {
  'use strict';

  /* 검색기 실행 규약 — engine.js TREND_P.fee(L472-475) 와 같은 값.
     판단은 해당 일봉 종가까지만, 체결은 다음 실제 관측 시가. */
  var FEE = 0.0003;

  var RULE_MAP = [
    /* ── 구현 1종 ─────────────────────────────────────────── */
    {
      key: 'analyst', nm: '추세 애널리스트', status: 'implemented',
      ruleVersion: 'ckq08.analyst.ma20-60.close.v1',
      crewSrc: 'hq/js/hq_crew.js:1597-1600 (skill: 이평선 정배열 · 일목균형표 · 추세 6ATR/10ATR)',
      rule: '종가가 20일선·60일선 모두 위면 진입 판단, 20일선 아래면 청산 판단, 확인 전에는 대기',
      engineSrc: [
        'scripts/engine.js:206-207 computeIndicators — ma20 = sma(c,20), ma60 = sma(c,60)',
        'scripts/engine.js:933-937 swingSim — 직전 종가 판단을 다음 봉 시가로 집행(①시가 집행)',
        'scripts/engine.js:472-475 TREND_P.fee = 0.0003 (매수·매도 양쪽 비용)'
      ],
      notUsed: 'engine 추세형 진입의 종합점수(score≥50)·시장단계(tw)·6ATR 손절·10ATR 트레일은 섞지 않는다 — 스펙에 없다'
    },
    /* ── 검수 기준만 (향후) ───────────────────────────────── */
    {
      key: 'scout', nm: '스윙 스카우터', status: 'spec',
      ruleVersion: 'ckq08.scout.rsi2-10.ma60.v1 (미구현)',
      crewSrc: 'hq/js/hq_crew.js:1609-1612 (RSI(2) · VCP · W쌍바닥 · 다이버전스 단기 반등)',
      rule: '60일선 위에서 RSI(2) 10 상향 돌파에 단기 진입, RSI(2) 70 이상 또는 60일선 이탈에 청산. 급락 중·반등 확인 전 대기',
      engineSrc: [
        'scripts/engine.js:34-52 rsi(c,p) — RSI(2) 시계열',
        'scripts/engine.js:814-831 swingEntryAt — RSI(2) < rsiEntry 진입 판정(단일 소스)',
        'scripts/engine.js:783-793 swingExitAt — 20일선 이탈 청산(ma20Confirm 2일)'
      ],
      notUsed: 'swingExitAt 의 +5% 게이트(ma20Gate)·쿨다운 10일은 스펙에 없어 그대로 쓰지 않는다. 스펙은 "60일선 이탈"이라 MA60 기준으로 새로 판정'
    },
    {
      key: 'momentum', nm: '모멘텀 트레이더', status: 'spec',
      ruleVersion: 'ckq08.momentum.252high.ma60.v1 (미구현)',
      crewSrc: 'hq/js/hq_crew.js:1621-1624 (상대강도 · 52주 신고가 · 거래량 폭발)',
      rule: '종가가 당일을 제외한 직전 252봉 최고가를 넘을 때 진입, 60일선 이탈로 청산. 신고가·이력 없으면 대기',
      engineSrc: [
        'scripts/engine.js:172-180 rollMax(arr,p) — 직전 구간 최고가',
        'scripts/engine.js:2724-2739 trendTemplate — 52주 신고가 대비 -25% 이내 조건'
      ],
      notUsed: 'trendTemplate 은 50/150/200일선 정배열까지 요구한다 — 스펙의 "직전 252봉 최고가" 단일 조건과 다르므로 그대로 쓰지 않는다'
    },
    {
      key: 'candle', nm: '캔들 패턴 스캐너', status: 'spec',
      ruleVersion: 'ckq08.candle.engulfing.ma20.v1 (미구현)',
      crewSrc: 'hq/js/hq_crew.js:1605-1608 (망치형 · 장악형 · 적삼병 · 갭 패턴)',
      rule: '전일 음봉 몸통을 오늘 양봉 몸통이 감싸는 장악형에 진입, 20일선 아래 청산. 패턴이 불완전하면 대기',
      engineSrc: ['scripts/engine.js:197-239 computeIndicators (o·h·l·c 원본 봉)', 'scripts/engine.js:206 ma20'],
      notUsed: 'engine 에 캔들 패턴 판정 함수가 없다 — 새 판정 함수가 필요하므로 이번 패치에서 만들지 않는다'
    },
    {
      key: 'ichimoku', nm: '일목균형표 마스터', status: 'spec',
      ruleVersion: 'ckq08.ichimoku.cloud.tenkan-kijun.v1 (미구현)',
      crewSrc: 'hq/js/hq_crew.js:1617-1620 (구름대 돌파 · 기준선/전환선 교차 · 삼역신호)',
      rule: '판단일에 이미 보이는 구름대 위이고 전환선이 기준선 위일 때 진입, 구름대 하단 이탈 또는 전환선 역전에 청산',
      engineSrc: [
        'scripts/engine.js:213-222 tenkan(9)·kijun(26)·spanA/spanB — 선행스팬 26봉 이동',
        'scripts/engine.js:220-221 구름대는 26봉 앞으로 밀어 그리므로 판단일 i 에는 i-26 값만 보인다(미래 봉 금지)'
      ],
      notUsed: 'engine 은 구름대를 그리기만 하고 매매 판정에 쓰지 않는다 — 판정 함수를 새로 둬야 해서 향후로 미룬다'
    },
    {
      key: 'vcp', nm: 'VCP·쌍바닥헌터', status: 'spec',
      ruleVersion: 'ckq08.vcp.contraction-break.v1 (미구현)',
      crewSrc: 'hq/js/hq_crew.js:1625-1628 (VCP 변동성 수축 · W쌍바닥 · 넥라인 돌파)',
      rule: '최근 10봉 고저폭이 앞 10봉보다 25% 이상 줄고 직전 20봉 고점을 넘을 때만 진입, 20일선 이탈로 청산',
      engineSrc: [
        'scripts/engine.js:2740-2775 vcpSetup — 베이스 고저폭 수축(r2 ≤ r1×0.60)·타이트니스',
        'scripts/engine.js:615-732 wSignals·wScan — W쌍바닥 넥라인 돌파'
      ],
      notUsed: 'vcpSetup 의 수축 기준은 60%·베이스 12~60봉이고 스펙은 25%·10봉 대 10봉이다 — 스펙 쪽 상수를 따로 둬야 한다. 쌍바닥으로 표기하지 않는다'
    },
    {
      key: 'guard', nm: '리스크 가드', status: 'spec',
      ruleVersion: 'ckq08.guard.qqq-stage.v1 (미구현)',
      crewSrc: 'hq/js/hq_crew.js:1629-1632 (QQQ 100/200일선 · 패닉 70% 비중 · MDD 방어 · 헷지)',
      rule: '종목 신호가 아니라 시장 노출 단계로만 참여 — QQQ 100일선 위 100% / 주의 50% / 아래 0%',
      engineSrc: [
        'scripts/engine.js:428-462 marketRegimeMap — QQQ 20·50·100일선과 기울기로 tw 1/0.5/0',
        'scripts/engine.js:497-513 trendEntryAt — tw 를 진입 비중으로 쓰는 방식'
      ],
      notUsed: '이미 게임 쪽 crewShield()·crewDefense() 가 방어 배율을 갖고 있다 — 연구 규칙과 게임 배율을 섞으면 게임 버프가 연구 손익에 들어간다'
    },
    {
      key: 'pm', nm: '수석 AI 포트폴리오 매니저', status: 'spec',
      ruleVersion: 'ckq08.pm.allocation.v1 (미구현)',
      crewSrc: 'hq/js/hq_crew.js:1641-1644 (자산배분 · 리밸런싱 · 팀 총괄 리스크)',
      rule: '단일 종목 진입 규칙이 아니라 종목 간 비중·리밸런싱 규칙 — 여러 종목 비교가 전제',
      engineSrc: ['scripts/engine.js:2804-2809 strategyOf — 다종목 창 비교의 기존 입구'],
      notUsed: '한 종목 규칙으로 표현하면 다른 유형과 같은 것이 된다 — 다종목 비교는 Dot 담당 범위라 이번 패치에서 제외'
    },
    /* ── 보류 (원인 데이터 없음) ──────────────────────────── */
    {
      key: 'elliott', nm: '엘리어트 파동가', status: 'hold',
      ruleVersion: null,
      crewSrc: 'hq/js/hq_crew.js:1613-1616 (엘리어트 1·3·5파 · ABC 조정 · 피보나치)',
      why: '파동 확정 시점 검증이 안 됐다 — engine 에는 ewRules·ewPostOk(1457-1473) 가 있지만 "그 시점에 확정된 파동"만 쓰는 규칙이 화면 판정과 백테스트에서 같은지 확인되지 않았다. 확정 전 파동으로 과거를 맞히면 미래참조가 된다'
    },
    {
      key: 'value', nm: '실적·밸류 리서처', status: 'hold',
      ruleVersion: null,
      crewSrc: 'hq/js/hq_crew.js:1601-1604 (실적 서프라이즈 · PER/PBR 밸류 · 현금흐름)',
      why: 'engine.js 는 가격·거래량만 쓴다 — PER·PBR·실적 서프라이즈 시계열이 data.js 에 없다. 없는 값을 지어내지 않는다'
    },
    {
      key: 'macro', nm: '거시·공포탐욕 매니저', status: 'hold',
      ruleVersion: null,
      crewSrc: 'hq/js/hq_crew.js:1633-1636 (CNN 공포탐욕 · 금리/연준 · 달러·원자재)',
      why: '공포탐욕 점수는 MARKER 스냅샷에 있으나 과거 시계열이 없고, 금리·연준·달러·원자재 이력도 없다 — 과거 판단을 재현할 수 없다'
    },
    {
      key: 'factor', nm: '퀀트 팩터 엔지니어', status: 'hold',
      ruleVersion: null,
      crewSrc: 'hq/js/hq_crew.js:1637-1640 (모멘텀·밸류·퀄리티 팩터 · 워크포워드 검증)',
      why: '밸류·퀄리티 팩터 원천 데이터가 없고, 워크포워드 검증은 별도 데이터 파이프라인이 필요하다'
    },
    /* ── 대상 제외 (비전략 보조) ──────────────────────────── */
    {
      key: 'intern1', nm: '리서치 인턴', status: 'excluded',
      why: '비전략 보조 — 뉴스·공시 요약과 체크리스트 담당(매매 판단 없음)'
    },
    {
      key: 'intern3', nm: '공시·뉴스 막내', status: 'excluded',
      why: '비전략 보조 — DART 공시·실적 일정·뉴스 모니터 담당(매매 판단 없음)'
    },
    {
      key: 'intern2', nm: '차트 루키', status: 'spec',
      ruleVersion: 'ckq08.intern2.ma20.v1 (미구현)',
      crewSrc: 'hq/js/hq_crew.js:1650-1653 (이평선·거래량 기초 · 지지/저항 표시 · 패턴 스캔)',
      rule: '차트 기초 보조 — 20일선 위/아래와 거래량 평균 대비만 확인하고, 판단은 추세 애널리스트 규칙을 그대로 참조',
      engineSrc: ['scripts/engine.js:206 ma20', 'scripts/engine.js:230 ind.volSma = sma(v,20)'],
      notUsed: '새 규칙을 만들지 않는다 — analyst 규칙의 축소판으로만 두어 유형을 늘리지 않는다'
    }
  ];

  /* 고레벨 즉시전력(hl_*)은 직종의 등급일 뿐 별도 유형이 아니다.
     base 직종의 규칙을 그대로 상속한다 — 유형·직급을 늘리지 않는 원칙. */
  var GRADE_INHERIT = {
    hl_analyst3: 'analyst', hl_analyst5: 'analyst', hl_analyst7: 'analyst',
    hl_scout3: 'scout', hl_scout5: 'scout', hl_scout7: 'scout',
    hl_guard3: 'guard', hl_guard5: 'guard', hl_guard7: 'guard'
  };

  function ruleFor(key) {
    var k = String(key || '');
    if (GRADE_INHERIT[k]) k = GRADE_INHERIT[k];
    for (var i = 0; i < RULE_MAP.length; i++) if (RULE_MAP[i].key === k) return RULE_MAP[i];
    return null;
  }

  /* ── 대표 유형: 추세 애널리스트 ─────────────────────────────
     판단 함수는 bar i 까지의 값만 읽는다(미래 봉 금지).
     pos = 보유 중이면 {shares, entry, ...} 아니면 null.
     반환: {action:'enter'|'exit'|'wait', reason, close, ma20, ma60} */
  function analystJudgement(series, ind, i, pos, opts) {
    var R = ruleFor('analyst');
    var c = series.c[i], d = series.d ? series.d[i] : null;
    var m20 = ind.ma20[i], m60 = ind.ma60[i];
    var out = { ruleVersion: R.ruleVersion, crew: 'analyst', crewNm: '추세 애널리스트',
      judgeIdx: i, judgeDate: d, judgeClose: c, ma20: (m20 == null ? null : m20), ma60: (m60 == null ? null : m60),
      gameBuffApplied: false };
    if (m20 == null || m60 == null) {
      out.action = 'wait';
      out.reason = '이력 부족 — 60일선을 계산할 수 없어 판단 보류(' + (ind.n || series.c.length) + '봉)';
      return out;
    }
    if (pos) {
      if (c < m20) { out.action = 'exit'; out.reason = '종가 ' + fmt(c) + ' < 20일선 ' + fmt(m20) + ' — 청산 판단'; return out; }
      out.action = 'wait';
      out.reason = '포지션 보유 중 · 종가 ' + fmt(c) + ' ≥ 20일선 ' + fmt(m20) + ' — 청산 신호 없음';
      return out;
    }
    if (c > m20 && c > m60) {
      out.action = 'enter';
      out.reason = '종가 ' + fmt(c) + ' > 20일선 ' + fmt(m20) + ' · > 60일선 ' + fmt(m60) + ' — 진입 판단';
      return out;
    }
    out.action = 'wait';
    out.reason = '신호 미충족 — 종가 ' + fmt(c) + (c <= m20 ? ' ≤ 20일선 ' + fmt(m20) : ' ≤ 60일선 ' + fmt(m60)) + ' — 확인 전 대기';
    return out;
  }
  function fmt(v) { return (v == null || !isFinite(v)) ? '—' : (Math.abs(v) >= 1000 ? v.toFixed(0) : v.toFixed(2)); }

  /* 백테스트·재생용 실행기 — 판단(종가)과 체결(다음 관측 시가)을 분리해 기록한다.
     opts: {notional:1000, fee:0.0003, judgedAt:'ISO 문자열', from:인덱스}
     반환: 판단·체결·청산 기록. 마지막 봉 판단은 체결 없이 pending 으로 남긴다. */
  function analystReplay(series, ind, opts) {
    var o = opts || {};
    var fee = (o.fee == null) ? FEE : Number(o.fee);
    var notional = (o.notional == null) ? 1000 : Number(o.notional);
    var c = series.c, O = series.o, D = series.d, n = c.length;
    var R = ruleFor('analyst');
    var out = { ruleVersion: R.ruleVersion, crew: 'analyst', crewNm: '추세 애널리스트',
      asOf: D ? D[n - 1] : null, bars: n, fee: fee, notional: notional,
      judgedAt: o.judgedAt || null, gameBuffApplied: false,
      judgements: [], fills: [], trades: [], waits: 0, pending: null, openPosition: null, status: 'ok' };
    if (!O || O.length !== n) {
      out.status = '보류';
      out.why = '시가(o) 이력이 없어 다음 시가 체결을 만들 수 없다 — 가짜 체결 금지';
      return out;
    }
    if (n < 61) {
      out.status = '보류';
      out.why = '이력 부족 — 60일선 계산에 60봉 이상 필요(현재 ' + n + '봉)';
      return out;
    }
    var pos = null, first = (o.from == null) ? 60 : o.from;
    for (var i = first; i < n; i++) {
      var j = analystJudgement(series, ind, i, pos, o);
      out.judgements.push(j);
      if (j.action === 'wait') { out.waits++; continue; }
      var lastBar = (i === n - 1);
      if (lastBar) {
        /* 판단만 있고 다음 봉이 아직 없다 — 체결로 바꾸지 않는다 */
        out.pending = { action: j.action, judgeDate: j.judgeDate, reason: j.reason, ruleVersion: R.ruleVersion };
        continue;
      }
      var px = Number(O[i + 1]);
      if (!(px > 0)) {
        out.pending = { action: j.action, judgeDate: j.judgeDate, reason: '다음 봉 시가가 없어 체결 대기 — ' + j.reason, ruleVersion: R.ruleVersion };
        continue;
      }
      if (j.action === 'enter') {
        var qty = notional / (px * (1 + fee));
        var f = { side: 'buy', judgeDate: j.judgeDate, judgeIdx: i, fillDate: D[i + 1], fillIdx: i + 1,
          fillPrice: px, notional: notional, qty: round(qty, 6), fee: round(notional * fee / (1 + fee), 6),
          ruleVersion: R.ruleVersion };
        out.fills.push(f);
        pos = { entry: px, qty: qty, entryDate: D[i + 1], entryIdx: i + 1,
          entryJudgeDate: j.judgeDate, cost: notional };
      } else if (j.action === 'exit' && pos) {
        var gross = pos.qty * px;
        var exitFee = gross * fee;
        var net = gross - exitFee - pos.cost;
        var t = { ruleVersion: R.ruleVersion, entryJudgeDate: pos.entryJudgeDate, entryDate: pos.entryDate,
          entry: round(pos.entry, 6), exitJudgeDate: j.judgeDate, exitDate: D[i + 1], exit: round(px, 6),
          qty: round(pos.qty, 6), entryCost: round(pos.cost, 6), exitProceeds: round(gross, 6),
          cost: round(pos.cost * fee / (1 + fee) + exitFee, 6), netPnl: round(net, 6),
          netRet: round(net / pos.cost, 6), holdBars: i + 1 - pos.entryIdx, exitReason: j.reason };
        out.trades.push(t);
        out.fills.push({ side: 'sell', judgeDate: j.judgeDate, judgeIdx: i, fillDate: D[i + 1], fillIdx: i + 1,
          fillPrice: px, notional: round(gross, 6), qty: round(pos.qty, 6), fee: round(exitFee, 6),
          ruleVersion: R.ruleVersion, netPnl: round(net, 6) });
        pos = null;
      }
    }
    if (pos) out.openPosition = { entryDate: pos.entryDate, entry: round(pos.entry, 6), qty: round(pos.qty, 6),
      cost: round(pos.cost, 6), open: true };
    return out;
  }
  function round(v, d) { var p = Math.pow(10, d || 2); return Math.round(v * p) / p; }

  var api = {
    FEE: FEE, RULE_MAP: RULE_MAP, GRADE_INHERIT: GRADE_INHERIT,
    ruleFor: ruleFor, analystJudgement: analystJudgement, analystReplay: analystReplay
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CKQ08 = api;
})(typeof window !== 'undefined' ? window : globalThis);
