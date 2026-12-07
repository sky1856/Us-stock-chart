/* ChoKo QUANT 가상사옥 — hq_staff_shop
   hq/index.html 단일 파일(연계모듈 분리·경량화 2026-12-01)에서 기능별로 분리한 모듈.
   보험 4종 · PB 친분 · VIP 라운지 · 선물 · 비서 30 · 고문 16 · 소품 · 이적 통보 · 스카우트
   · 이 파일은 '선언'만 담는다(FunctionDeclaration·VariableDeclaration·ClassDeclaration).
   · 원본에서 이 구간에 있던 실행문은 파일 끝 __HQ_BOOT 큐로 옮겼고, hq_boot.js 가 마지막에
     모든 모듈의 선언이 준비된 뒤 원래 순서대로 실행한다(원본 IIFE 와 같은 실행 시점). */
'use strict';

  /* ══════════════════════════════════════════════════════════════════════
     🧩 4차 안건 (2026-11-29) — 6대 업데이트 엔진
       ① 은행 보험 4종 + PB 맞춤 견적 + C1(미접속 이자 회피)·C2(이적 통보) 수리
       ② 은행 VIP 라운지 1:1 상담실 화면 전환 (김서연 PB · hq-ai 실시간)
       ③ 김서연 PB 친분도 → 대출 한도 확대 · 금리·보험료 우대
       ④ 상점 선물 코너(12종) + 이력서 취향 표시 + 취향 선물 보너스
       ⑤ 전담 AI 비서 16명 + 💼 비서실 + 4대 업그레이드 + 스카우트
       ⑥ 최고경력 전략 고문 16명 + 🎯 전략실 + 인사 제의/해고
       ⑦ 비서실·전략실 인테리어 & 상점 3구역
     · 모든 신규 상태는 SHOP.bank 밖(보험=SHOP.insure …) — bankDeclare 가 bank 만 교체한다.
     · 새 현금 항 0개 — 보험료는 bank.cash/예금 차감, 보험금은 SHOP.earn(현금성).
     ══════════════════════════════════════════════════════════════════════ */
  function ck4Today() { try { return quizToday(); } catch (e) { return new Date().toISOString().slice(0, 10); } }
  function ck4Round(v) { return Math.round(hqNum(v) * 100) / 100; }
  function ck4Add(days) { try { return bankDateAdd(days); } catch (e) { return ck4Today(); } }
  function ck4DaysFrom(day) {
    var d = (Date.parse(ck4Today()) - Date.parse(String(day || ck4Today()))) / 86400000;
    return isFinite(d) ? Math.round(d) : 0;
  }
  function ck4Left(day) {
    var d = (Date.parse(String(day || ck4Today())) - Date.parse(ck4Today())) / 86400000;
    return isFinite(d) ? Math.ceil(d) : 0;
  }
  function ck4Obj(k) {
    if (!SHOP[k] || typeof SHOP[k] !== 'object' || Array.isArray(SHOP[k])) SHOP[k] = {};
    return SHOP[k];
  }
  function ck4Arr(o, k) { if (!Array.isArray(o[k])) o[k] = []; return o[k]; }

  /* ── 0. 시장 심리 (CKQ_WALL: CNN 공포탐욕 · QQQ 100일선) ───────────────── */
  function ck4Market() {
    var W = window.CKQ_WALL || {};
    var fg = (W.fg && W.fg.score != null) ? Number(W.fg.score) : null;
    var q = W.qqq || {};
    return { fg: isFinite(fg) ? fg : null, rating: (W.fg && W.fg.rating) || '',
             qqq: Number(q.last) || 0, ma100: Number(q.ma100) || 0, above100: !!q.above100,
             asOf: W.asOf || '' };
  }
  /* 시장계수 F — 공포 ≤30 →1.25 · 30~70 →1.00 · ≥70 →0.85, QQQ<100일선 ×1.10 (상한 1.40) */
  function ck4MarketF() {
    var m = ck4Market(), F = 1;
    if (m.fg != null) F = (m.fg <= 30) ? 1.25 : (m.fg >= 70 ? 0.85 : 1.00);
    if (!m.above100) F = F * 1.10;
    if (m.ma100 > 0 && m.qqq > 0 && m.qqq < m.ma100 && F < 1.10) F = F * 1.10;
    return Math.min(1.40, Math.round(F * 1000) / 1000);
  }

  /* ══ ① 🛡️ 보험 4종 ═══════════════════════════════════════════════════════ */
    var INS;
    var INS_ORDER;
  function insState() {
    var o = ck4Obj('insure');
    ck4Arr(o, 'act'); ck4Arr(o, 'hist'); if (!o.cd || typeof o.cd !== 'object') o.cd = {};
    o.paid = hqNum(o.paid); o.got = hqNum(o.got);
    return o;
  }
  function insAct() { return insState().act; }
  function insActiveOf(kind) { return insAct().filter(function (a) { return a.k === kind; })[0] || null; }
  function insName(a) { var c = INS[a && a.k]; return c ? c.em + ' ' + c.nm : '보험'; }
  /* 보유 종목 스냅샷 — 검색기 회의실 가상투자(같은 오리진)의 수량·평단 */
  function ck4Positions() {
    var o = null;
    try { o = JSON.parse(localStorage.getItem(investKeyOf(curSlot())) || 'null'); } catch (e) { o = null; }
    if (!o || !o.positions || typeof o.positions !== 'object') return {};
    if (o.name && String(o.name) !== String(lbName())) return {};
    return o.positions;
  }
  function ck4Snap() {
    var pos = ck4Positions(), out = {};
    Object.keys(pos).forEach(function (t) {
      var p = pos[t] || {}, q = hqNum(p.q), avg = hqNum(p.avg);
      if (q > 0) out[t] = { q: q, avg: avg };
    });
    return out;
  }
  function crewTeamValue() {
    var v = 0;
    crewPeople().forEach(function (p) { v += hqNum(crewValue(p.role)); });
    return ck4Round(v);
  }
  function ruinPremium() {
    if (SHOP.company) return 600;
    var t = myRank();
    if (/회장|대표|부사장|실장/.test(t)) return 600;
    if (/팀장|부서장/.test(t)) return 450;
    if (/책임|수석/.test(t)) return 300;
    return 150;
  }
  function insQuote(kind, days) {
    var cfg = INS[kind];
    if (!cfg) return null;
    days = Number(days) || cfg.days[0];
    if (cfg.days.indexOf(days) < 0) days = cfg.days[0];
    var q = { kind: kind, days: days, F: 1, base: 0, rate: 0, premium: 0, ded: 0, cover: 0,
              cap: 0, maxPay: 0, breakEven: 0, eligible: true, why: [], warn: [], disc: pbInsDisc() };
    if (kind === 'down') {
      q.base = Math.min(50000, ck4Round(hqInvestVal()));
      q.F = ck4MarketF();
      q.rate = cfg.rate[days];
      q.ded = 0.05; q.cover = 0.5;
      q.premium = ck4Round(q.base * q.rate * q.F * (1 - q.disc));
      q.cap = Math.min(ck4Round(q.premium * 8), ck4Round(q.base * 0.12), 6000);
      q.maxPay = q.cap;
      q.breakEven = q.ded + 2 * (q.premium / Math.max(1, q.base));
      if (q.base < 1000) { q.eligible = false; q.warn.push('보유 주식 평가액이 ' + hqGold(q.base) + '입니다 — 검색기 🏢 회의실 가상투자에서 종목을 보유해야 기준액이 생깁니다.'); }
    } else if (kind === 'rate') {
      q.base = ck4Round(bank().loan);
      q.rate = cfg.rate[days];
      q.premium = ck4Round(q.base * q.rate * (1 - q.disc));
      q.cap = ck4Round(q.base * 0.04);
      q.maxPay = q.cap;
      q.breakEven = q.premium / Math.max(1, q.base);
      if (!(q.base > 0)) { q.eligible = false; q.warn.push('대출이 없습니다 — 이자 방패는 대출 잔액이 있을 때만 의미가 있습니다.'); }
    } else if (kind === 'team') {
      q.base = crewTeamValue();
      q.rate = cfg.rate[30];
      q.premium = Math.max(150, Math.min(900, ck4Round(q.base * q.rate * (1 - q.disc))));
      q.cap = 300; q.maxPay = 1500;
      if (!crewPeople().length) { q.eligible = false; q.warn.push('팀원이 없습니다 — 팀원을 채용한 뒤 가입할 수 있습니다.'); }
    } else if (kind === 'ruin') {
      q.premium = ck4Round(ruinPremium() * (1 - q.disc));
      q.maxPay = 5000; q.cap = 5000; q.rate = 0;
      var tot = hqTotalNet();
      if (tot < 0) { q.eligible = false; q.warn.push('총순자산이 ' + hqSigned(tot) + ' — 건강할 때만 가입할 수 있습니다.'); }
    }
    q.why = insWhy(kind, q);
    var st = insState();
    if (insAct().length >= 2) { q.eligible = false; q.warn.push('보험은 동시 2건까지입니다 — 하나가 만기된 뒤 가입하세요.'); }
    var cd = st.cd[kind];
    if (cd && ck4Today() < cd) { q.eligible = false; q.warn.push('쿨다운 중입니다 — ' + cd + ' 이후 다시 가입할 수 있습니다.'); }
    /* 총 보험료 상한 — 총순자산 × 2.5%/30일 */
    var capTotal = ck4Round(Math.max(0, hqTotalNet()) * 0.025);
    var paidNow = insAct().reduce(function (s, a) { return s + hqNum(a.pay); }, 0);
    if (capTotal > 0 && paidNow + q.premium > capTotal + 1e-9) {
      q.eligible = false;
      q.warn.push('보험료 상한(' + hqGold(capTotal) + ' = 총순자산 2.5%)을 넘습니다 — 지금 가입분 ' + hqGold(paidNow) + '.');
    }
    q.premium = Math.max(0, q.premium);
    return q;
  }
  function insWhy(kind, q) {
    var m = ck4Market(), out = [];
    if (kind === 'down') {
      out.push('QQQ ' + (m.qqq ? m.qqq.toFixed(2) : '—') + ' vs 100일선 ' + (m.ma100 ? m.ma100.toFixed(2) : '—')
        + (m.ma100 ? (m.qqq < m.ma100 ? ' (아래)' : ' (위)') : ''));
      out.push('공포탐욕 ' + (m.fg == null ? '—' : m.fg) + (m.rating ? ' (' + m.rating + ')' : '') + ' → 시장계수 ×' + q.F);
      out.push('보유 평가 ' + hqGold(q.base) + ' · 자기부담 5% ' + hqGold(ck4Round(q.base * 0.05)) + ' · 최대 ' + hqGold(q.cap));
    } else if (kind === 'rate') {
      out.push('대출 ' + hqGold(q.base) + ' · 하루 이자 ' + hqGold(ck4Round(q.base * bankLoanRateNow())) + (bankLoanRateNow() < BANK_LOAN_RATE ? ' (PB 우대 적용)' : ''));
      out.push('위기일 = 정산 후 총순자산 ' + hqGold(-1000) + ' 이하 → 그날 이자를 은행이 냅니다');
      out.push('보장 한도 이자 10일치 ' + hqGold(q.cap));
    } else if (kind === 'team') {
      out.push('팀 몸값 ' + hqGold(q.base) + ' · 팀원 ' + crewPeople().length + '명');
      out.push('충성도 40% 미만 첫 진입 시 성과금 50%(최대 300 G) 대납 + 충성 +10');
      out.push('이적 통보(C2) — 내 팀원이 스카우트되면 비서·아침 보고에 즉시 표시됩니다');
    } else {
      out.push('파산 기준 총순자산 ' + hqGold(BANK_RUIN) + ' · 지금 ' + hqSigned(hqTotalNet()));
      out.push('가입 후 7일 유예 · 1회 발동 · 90일 쿨다운');
      out.push('보장 — 대출 30% 탕감(최대 5,000 G) + 회생 지원금 ' + hqGold(INS_RUIN_PAY) + ' + 청산 없음');
    }
    return out;
  }
  function insDeduct(amount) {              /* 현금 → 보통예금 순 차감 (정기예금은 건드리지 않음) */
    var b = bank(), left = ck4Round(amount), cash = shopBalance();
    var fromCash = Math.min(left, cash);
    if (fromCash > 0) { b.cash = ck4Round(b.cash - fromCash); left = ck4Round(left - fromCash); }
    if (left > 0) {
      if (b.dep + 1e-9 < left) return false;
      b.dep = ck4Round(b.dep - left); left = 0;
    }
    return true;
  }
  function insBuy(kind, days, conf) {
    var q = insQuote(kind, days);
    if (!q) return;
    if (q.warn.length && !q.eligible) { hqToast('🛡️ ' + q.warn[0], 'warn'); return; }
    if (!q.eligible) { hqToast('🛡️ 지금은 가입할 수 없습니다', 'warn'); return; }
    var cash = shopBalance(), avail = ck4Round(cash + bank().dep);
    if (q.premium > avail + 1e-9) {
      hqToast('보험료가 부족합니다 — ' + hqGold(q.premium) + ' 필요 · 현금+예금 ' + hqGold(avail), 'warn');
      return;
    }
    if (!conf) {
      ckConfirm('🛡️ <b>' + INS[kind].em + ' ' + INS[kind].nm + ' · ' + q.days + '일</b>에 가입하시겠습니까?<br>'
        + '보험료 <b>' + hqGold(q.premium) + '</b> (현금→예금 순 차감 · 환불 없음)<br>'
        + '최대 보장 <b>' + hqGold(q.maxPay) + '</b> · 무사고면 보험료는 소멸합니다'
        + (q.rate ? '<br>본전 조건 — ' + (kind === 'down' ? '포트폴리오 ' + (q.breakEven * 100).toFixed(1) + '% 이상 하락' : '위기일 누적') : ''),
        function () { insBuy(kind, days, true); }, { ok: '가입' });
      return;
    }
    if (!insDeduct(q.premium)) { hqToast('보험료 차감에 실패했습니다 — 잔액을 확인해 주세요', 'warn'); return; }
    var st = insState();
    var act = {
      id: 'i' + Date.now().toString(36) + Math.floor(Math.random() * 900 + 100).toString(36),
      k: kind, d: q.days, base: q.base, rate: q.rate, F: q.F, pay: q.premium,
      s: ck4Today(), e: ck4Add(q.days), cap: q.cap, ded: q.ded, cover: q.cover,
      snap: (kind === 'down') ? ck4Snap() : null, out: 0, fired: 0
    };
    st.act.push(act);
    st.paid = ck4Round(st.paid + q.premium);
    delete st.cd[kind];
    shopSave();
    pbAddRel(5, '보험 가입');
    try { paintBank(); } catch (e) {}
    try { paintVip(); } catch (e) {}
    try { paintShop(); } catch (e) {}
    try { if (typeof lbPush === 'function') lbPush(true); } catch (e) {}
    if (typeof hqToast === 'function') {
      hqToast('🛡️ ' + INS[kind].nm + ' ' + q.days + '일 가입 — 보험료 ' + hqGold(q.premium)
        + ' · 만기 ' + act.e + ' · 최대 ' + hqGold(q.maxPay), 'ok');
    }
  }
  /* 하락 방어 — 가입 스냅샷 수량 × 만기 스캔가 (매도분 자동 축소 · 매수분 미보장) */
  function insDownMV(act) {
    var pos = ck4Positions(), mv = 0;
    Object.keys(act.snap || {}).forEach(function (t) {
      var sn = act.snap[t] || {}, cur = pos[t] || {};
      var q = Math.min(hqNum(sn.q), hqNum(cur.q));
      if (!(q > 0)) return;
      var px = hqScanPrice(t);
      if (px == null) px = hqNum(sn.avg);
      mv += q * px;
    });
    return ck4Round(mv);
  }
  function insClose(act, pay, note) {
    var st = insState();
    st.hist = ck4Arr(st, 'hist').concat([{ day: ck4Today(), k: act.k, base: act.base, pay: ck4Round(pay), note: note || '' }]).slice(-12);
    st.act = st.act.filter(function (a) { return a.id !== act.id; });
    st.cd[act.k] = ck4Add(act.k === 'ruin' ? 90 : 3);
    if (pay > 0) { st.got = ck4Round(st.got + pay); SHOP.earn = ck4Round(hqNum(SHOP.earn) + pay); }
    shopSave();
  }
  function insSettle() {
    var st = insState(), today = ck4Today(), msgs = [];
    if (st.day === today) return [];          /* 하루 1회 — 은행 정산·접속 정산이 겹쳐도 중복 지급 없음 */
    st.day = today;
    var loanRate = bankLoanRateNow();
    st.act.slice().forEach(function (a) {
      /* ── 위기일 이자 대납 (이자 방패) ── */
      if (a.k === 'rate') {
        var left = ck4Round(hqNum(a.cap) - hqNum(a.out));
        if (left > 0 && hqTotalNet() <= -1000) {
          var dayInt = Math.min(left, ck4Round(bank().loan * loanRate));
          if (dayInt > 0) {
            bank().loan = ck4Round(Math.max(0, bank().loan - dayInt));
            a.out = ck4Round(hqNum(a.out) + dayInt);
            msgs.push('💳 이자 방패 — 위기일 이자 ' + hqGold(dayInt) + '을 은행이 대신 냈습니다 (대출 ' + hqGold(bank().loan) + ')');
          }
        }
      }
      /* ── 충성 위기 성과금 대납 (팀원 락) ── */
      if (a.k === 'team' && !a.fired) {
        var low = crewPeople().filter(function (p) { return Math.round(personLoyal(p)) < 40; })[0];
        if (low) {
          a.fired = 1;
          setPersonLoyal(low, 10);
          var gift = Math.min(300, ck4Round(hqNum(a.cap)));
          a.out = ck4Round(hqNum(a.out) + gift);
          msgs.push('🧡 팀원 락 — ' + personName(low) + ' 충성 위기 → 성과금 ' + hqGold(gift) + ' 대납 + 충성 +10');
        }
      }
      /* ── 만기 정산 ── */
      if (String(today) >= String(a.e)) {
        var pay = 0, note = '무사고';
        if (a.k === 'down') {
          var mv = insDownMV(a), loss = ck4Round(hqNum(a.base) - mv), ded = ck4Round(hqNum(a.base) * hqNum(a.ded));
          if (loss > ded) {
            pay = Math.max(0, Math.min(ck4Round(hqNum(a.cap)), ck4Round((loss - ded) * hqNum(a.cover))));
            note = '기준 ' + hqGold(a.base) + ' → 만기 ' + hqGold(mv) + ' (하락 ' + (loss / Math.max(1, a.base) * 100).toFixed(1) + '% · 보전 50%)';
          } else if (loss > 0) note = '자기부담 5% 이내 하락 (' + hqGold(loss) + ') — 지급 없음';
        } else if (a.k === 'rate') {
          pay = 0; note = hqNum(a.out) > 0 ? ('위기일 이자 대납 누계 ' + hqGold(a.out)) : '위기일 없음';
        } else if (a.k === 'team') {
          pay = 0; note = hqNum(a.out) > 0 ? ('충성 위기 성과금 대납 ' + hqGold(a.out)) : '충성 위기 없음';
        } else if (a.k === 'ruin') {
          pay = 0; note = '만기 — 파산 없이 통과';
        }
        insClose(a, pay, note);
        if (pay > 0) msgs.push('📉 보험금 ' + hqGold(pay) + ' 입금 — ' + note);
        else msgs.push('🛡️ ' + INS[a.k].nm + ' 만기 — 오늘은 지급 없음. 보험료 ' + hqGold(a.pay) + '는 안전을 산 값입니다.');
      }
    });
    if (msgs.length) {
      shopSave();
      msgs.slice(0, 3).forEach(function (m, i) {
        setTimeout(function () { try { hqToast(m, /보험금|대납/.test(m) ? 'ok' : 'warn'); } catch (e) {} }, 2400 + i * 1400);
      });
      try { paintBank(); } catch (e) {}
    }
    return msgs;
  }
  /* 파산 안전망 — 파산 판정 직전 1회 개입
     · 🛠️ P1 (2026-11-30) 지원금은 위 INS_RUIN_PAY 상수 하나로만 쓴다. */
  function insRuinShield() {
    var a = insActiveOf('ruin');
    if (!a) return false;
    if (ck4DaysFrom(a.s) < 7) return false;                  /* 가입 후 7일 유예 */
    var b = bank(), cut = ck4Round(Math.min(5000, b.loan * 0.3));
    b.loan = ck4Round(Math.max(0, b.loan - cut));
    SHOP.cashAdj = ck4Round(hqNum(SHOP.cashAdj) + INS_RUIN_PAY);   /* 회생 지원금 — 실제 지급액과 같은 상수 */
    var st = insState();
    st.hist = ck4Arr(st, 'hist').concat([{ day: ck4Today(), k: 'ruin', base: 0,
      pay: ck4Round(cut + INS_RUIN_PAY), note: '파산 안전망 발동 — 대출 30% 탕감 ' + hqGold(cut) + ' · 지원금 +' + hqGold(INS_RUIN_PAY) }]).slice(-12);
    st.act = st.act.filter(function (x) { return x.id !== a.id; });
    st.cd.ruin = ck4Add(90);
    shopSave();
    try { paintBank(); } catch (e) {}
    try { if (typeof lbPush === 'function') lbPush(true); } catch (e) {}
    setTimeout(function () {
      try { hqToast('🚑 파산 안전망 발동 — 청산 없이 회사를 지켰습니다. 대출 ' + hqGold(cut) + ' 탕감 · 지원금 ' + hqGold(INS_RUIN_PAY), 'ok'); } catch (e) {}
    }, 400);
    return true;
  }
  function insOnBankrupt() {
    var st = insState();
    if (!st.act.length) return;
    st.act.forEach(function (a) { st.hist = st.hist.concat([{ day: ck4Today(), k: a.k, base: a.base, pay: 0, note: '파산으로 보험 소멸' }]); });
    st.cd = {}; st.act = [];
    st.hist = st.hist.slice(-12);
  }
  function insPbLine() {
    var act = insAct();
    if (!act.length) {
      var r = insRecommend();
      return r ? ('🛡️ ' + r.head + ' — ' + r.line) : '';
    }
    var a = act[0], left = ck4Left(a.e);
    return '🛡️ ' + INS[a.k].nm + ' D-' + Math.max(0, left) + (act[1] ? ' · ' + INS[act[1].k].nm + ' D-' + Math.max(0, ck4Left(act[1].e)) : '') + ' 진행 중';
  }
  function insContextText() {
    var act = insAct();
    var s = act.length
      ? act.map(function (a) { return INS[a.k].nm + ' D-' + Math.max(0, ck4Left(a.e)) + '(' + hqGold(a.pay) + ')'; }).join(' · ')
      : '없음';
    return ' · 보험: ' + s + ' (누계 보험료 ' + hqGold(insState().paid) + ')';
  }
  function insMorningHTML() {
    var act = insAct(), out = [];
    act.forEach(function (a) {
      var left = ck4Left(a.e);
      if (left <= 1) out.push('<div class="mr-bank">🛡️ <b>' + INS[a.k].nm + '</b> — ' + (left <= 0 ? '오늘 만기' : '내일 만기') + ' · 최대 보장 ' + hqGold(a.cap) + '</div>');
    });
    return out.join('');
  }
  /* PB 맞춤 추천 (위에서부터 첫 매칭 → 최대 2건) */
  function insRecommend() {
    var b = bank(), tot = hqTotalNet(), inv = hqInvestVal(), m = ck4Market();
    var debt = b.loan, cash = shopBalance(), dayInt = ck4Round(debt * bankLoanRateNow());
    var loy = crewPeople().map(function (p) { return Math.round(personLoyal(p)); });
    var avgLoy = loy.length ? Math.round(loy.reduce(function (s, x) { return s + x; }, 0) / loy.length) : 0;
    if (tot <= -2000 || (debt > cash * 3 && cash < dayInt * 3)) {
      var q = insQuote('ruin', 30);
      return { kind: 'ruin', q: q, head: '파산 안전망',
        line: '이번 주 이자 ' + hqGold(dayInt * 7) + '입니다. 30일 안전망이면 청산 없이 한 번은 버팁니다 — 보험료 ' + hqGold(q.premium) };
    }
    if (inv >= 3000 && (m.fg == null || m.fg <= 35 || !m.above100)) {
      var q2 = insQuote('down', 30);
      return { kind: 'down', q: q2, head: '하락 방어 30일',
        line: '보유 ' + hqGold(q2.base) + '을 30일 커버로 묶으면 ' + hqGold(q2.premium) + ', 최대 ' + hqGold(q2.cap) + '입니다' };
    }
    if (debt > 0 && tot > 0 && debt / Math.max(1, tot) > 0.6) {
      var q3 = insQuote('rate', 30);
      return { kind: 'rate', q: q3, head: '이자 방패 30일',
        line: '대출 ' + hqGold(debt) + '의 하루 이자 ' + hqGold(dayInt) + ' — 위기 10일치를 은행이 대신 내는 상품이 ' + hqGold(q3.premium) + '입니다' };
    }
    if (crewPeople().length >= 2 && avgLoy < 60) {
      var q4 = insQuote('team', 30);
      return { kind: 'team', q: q4, head: '팀원 락',
        line: '팀 ' + crewPeople().length + '명 평균 충성 ' + avgLoy + '% — 보험료 ' + hqGold(q4.premium) + '로 성과금을 지킵니다' };
    }
    return null;
  }
  function insQuoteCardHTML(q, rec) {
    if (!q) return '';
    var cfg = INS[q.kind];
    var be = q.kind === 'down' ? ('포트폴리오 −' + (q.breakEven * 100).toFixed(1) + '% 이상 하락') : (q.kind === 'rate' ? '위기일 누적 대납' : '조건 발생 시 1회');
    return '<div class="quote-c' + (rec ? ' rec' : '') + '" data-ins-quote="' + q.kind + q.days + '">'
      + '<h4>' + cfg.em + ' ' + cfg.nm + ' · ' + q.days + '일' + (rec ? '<span class="rec-tag">추천 1순위</span>' : '') + '</h4>'
      + '<div class="quote-l"><span>보장 기준액</span><b>' + hqGold(q.base) + '</b></div>'
      + '<div class="quote-l"><span>보험료</span><b>' + hqGold(q.premium) + (q.disc ? ' <span class="ins-tag">PB 우대 −' + Math.round(q.disc * 100) + '%</span>' : '') + '</b></div>'
      + (q.kind === 'down' ? '<div class="quote-l"><span>자기부담 5%</span><b>−' + hqGold(ck4Round(q.base * 0.05)) + ' 까지는 PB가 안 받습니다</b></div>' +
          '<div class="quote-l"><span>보전율 50%</span><b>최대 ' + hqGold(q.cap) + ' 회수</b></div>' : '')
      + (q.kind === 'rate' ? '<div class="quote-l"><span>보장 한도</span><b>이자 10일치 ' + hqGold(q.cap) + '</b></div>' : '')
      + (q.kind === 'team' ? '<div class="quote-l"><span>보장</span><b>성과금 50% 대납 · 최대 300 G</b></div>' : '')
      + (q.kind === 'ruin' ? '<div class="quote-l"><span>보장</span><b>대출 30% 탕감 + 지원금 ' + hqGold(INS_RUIN_PAY) + '</b></div>' : '')
      + '<div class="quote-l"><span>본전 조건</span><b>' + be + '</b></div>'
      + '<ul class="quote-why">' + q.why.map(function (w) { return '<li>· ' + esc(w) + '</li>'; }).join('') + '</ul>'
      + (q.warn.length ? '<ul class="quote-why">' + q.warn.map(function (w) { return '<li style="color:#FFB4B4">⚠ ' + esc(w) + '</li>'; }).join('') + '</ul>' : '')
      + '<div class="quote-b">'
      + '<button type="button" data-ins-buy="' + q.kind + ':' + q.days + '"' + (q.eligible ? '' : ' disabled style="opacity:.45"') + '>'
      + q.days + '일 가입 ' + hqGold(q.premium) + '</button>'
      + (q.kind === 'down' || q.kind === 'rate'
        ? '<button type="button" class="alt" data-ins-quote-view="' + q.kind + ':' + (q.days === 7 ? 30 : 7) + '">' + (q.days === 7 ? '30일로 보기' : '7일로 보기') + '</button>' : '')
      + '<button type="button" class="ghost" data-ins-close="1">그만두기</button>'
      + '</div></div>';
  }
  /* 은행 안 보험 섹션 */
  function insAnswersHTML() {
    var rec = insRecommend(), out = '';
    if (rec && rec.q) {
      out += '<div class="rs-note" style="font-size:11px;color:#FFD98A">💼 김서연 PB — <b>' + rec.head + '</b>를 권합니다. ' + esc(rec.line) + '</div>';
      out += insQuoteCardHTML(rec.q, true);
    } else {
      out += '<div class="rs-note" style="font-size:11px">지금은 보험보다 예금·정기·자동저축이 이득입니다 — 보유 주식·대출·팀원 조건이 바뀌면 다시 설계해 드립니다.</div>';
    }
    var rest = INS_ORDER.filter(function (k) { return !rec || k !== rec.kind; });
    out += '<div class="quote-b">' + rest.map(function (k) {
      var q = insQuote(k, INS[k].days[0]);
      return '<button type="button" class="ghost" data-ins-open="' + k + '">' + INS[k].em + ' ' + INS[k].nm + ' ' + hqGold(q.premium) + '</button>';
    }).join('') + '</div>';
    return out;
  }
  function insSectionHTML() {
    var act = insAct();
    var cards = INS_ORDER.map(function (k) {
      var q = insQuote(k, INS[k].days[0]);
      var on = insActiveOf(k);
      return '<div class="ins-c' + (on ? ' on' : '') + '">'
        + '<b>' + INS[k].em + ' ' + INS[k].nm + '</b>'
        + '<i>' + INS[k].sub + '</i>'
        + (on ? '<u>가입 중 · D-' + Math.max(0, ck4Left(on.e)) + '</u><i>보험료 ' + hqGold(on.pay) + ' · 최대 ' + hqGold(on.cap) + '</i>'
              : '<u>' + (k === 'ruin' ? hqGold(q.premium) : INS[k].days.map(function (d) {
                  var qq = insQuote(k, d); return '<b>' + d + '일 ' + hqGold(qq.premium) + '</b>';
                }).join('')) + '</u>')
        + '<button type="button" class="ins-b" data-ins-open="' + k + '"' + (on ? ' disabled' : '') + '>'
        + (on ? '가입 중' : (q.eligible ? '견적 · 가입' : '조건 확인')) + '</button></div>';
    }).join('');
    var hist = (insState().hist || []).slice(-3).reverse().map(function (h) {
      return '<div class="ins-act"><b>' + INS[h.k].em + ' ' + INS[h.k].nm + '</b> <em>' + esc(String(h.day)) + ' · ' + esc(h.note || '') +
        (hqNum(h.pay) > 0 ? ' · 지급 ' + hqGold(h.pay) : '') + '</em></div>';
    }).join('');
    return '<div class="ins-h">🛡️ 초코퀀트 보험 <em>내 리스크에 맞춰 4종 · PB 맞춤 견적</em>'
      + '<span class="ins-tag" style="margin-left:auto">누계 보험료 ' + hqGold(insState().paid) + ' · 보험금 ' + hqGold(insState().got) + '</span></div>'
      + '<div class="ins-grid">' + cards + '</div>'
      + (act.length ? '<div class="ins-row">' + act.map(function (a) {
          return '<div class="ins-act"><b>' + INS[a.k].em + ' ' + INS[a.k].nm + '</b> <em>' + a.s + ' ~ ' + a.e
            + ' · 보험료 ' + hqGold(a.pay) + ' · 최대 ' + hqGold(a.cap) + (a.k === 'down' ? ' · 기준 ' + hqGold(a.base) : '') + '</em></div>';
        }).join('') + '</div>' : '')
      + (hist ? '<div class="ins-row">' + hist + '</div>' : '')
      + '<div class="ins-quote-host" data-ins-quote-host></div>';
  }
  function paintInsure(root) {
    var host = (root || document).querySelector ? (root || document).querySelector('[data-insure]') : null;
    if (!host) return;
    var old = host.querySelector('[data-ins-quote-host]');
    var hadQuote = old && old.firstElementChild && host.contains(document.activeElement);
    host.innerHTML = insSectionHTML();
    if (hadQuote) {
      var replacement = host.querySelector('[data-ins-quote-host]');
      if (replacement) replacement.replaceWith(old);
    }
  }
  function insQuoteHost() {
    var sheet = document.querySelector('#bankModal .hqsheet');
    if (!sheet) return null;
    return sheet.querySelector(sheet.classList.contains('vip-on') ? '[data-vip-quote-host]' : '[data-ins-quote-host]');
  }
  function insShowQuote(box, markup) {
    if (!box || !markup) { hqToast('🛡️ 보험 견적을 표시할 수 없어요. 은행을 다시 열어 주세요.', 'warn'); return; }
    box.innerHTML = markup;
    var body = box.closest('.hq-body');
    if (body) body.scrollTop += box.getBoundingClientRect().top - body.getBoundingClientRect().top - 8;
  }
  function openInsQuote(kind, days) {
    if (!INS || !Object.prototype.hasOwnProperty.call(INS,kind)) return;
    var q = insQuote(kind, days || INS[kind].days[0]);
    insShowQuote(insQuoteHost(), insQuoteCardHTML(q, false));
  }

  /* ══ ③ 💼 김서연 PB 친분도 ═══════════════════════════════════════════════ */
    var PB_LV;
  function pbState() {
    var o = ck4Obj('pb');
    o.rel = Math.max(0, Math.min(100, hqNum(o.rel)));
    if (!o.day || typeof o.day !== 'object') o.day = {};
    return o;
  }
  function pbRel() { return pbState().rel; }
  function pbRelLv() { var r = pbRel(); return r >= 85 ? 3 : (r >= 60 ? 2 : (r >= 30 ? 1 : 0)); }
  function pbRelName() { return PB_LV[pbRelLv()]; }
  function pbInsDisc() { return 0.05 * pbRelLv(); }
  function pbLoanMul() { return 1 + 0.1 * pbRelLv(); }
  function bankLoanRateNow() {
    var d = 0;
    try { d = ck5Def(); } catch (e) { d = 0; }      /* 5차 — 레전드 고문 방어 버프 = 대출금리 감면 */
    var chaR = 0;
    try { chaR = charismaBonus().rate; } catch (e) { chaR = 0; }   /* ✨ 매력 — 금리 우대 */
    return Math.max(0.003, Math.round((BANK_LOAN_RATE - 0.0002 * pbRelLv() - chaR) * (1 - d / 100) * 1e6) / 1e6);
  }
  function pbAddRel(n, why) {
    var st = pbState(), today = ck4Today();
    var cap = 6;                                   /* 하루 최대 +6 (대화·거래 어뷰징 방지) */
    var got = hqNum(st.day[today]) || 0;
    var add = Math.max(0, Math.min(n, cap - got));
    if (!add) { return 0; }
    st.day[today] = got + add;
    st.rel = Math.min(100, ck4Round(st.rel + add));
    st.why = why || '';
    shopSave();
    return add;
  }
  function pbGaugeHTML() {
    var r = pbRel(), lv = pbRelLv();
    return '<div class="pb-rel"><b>' + pbRelName() + '</b>'
      + '<span class="pb-rel-g"><i style="width:' + Math.max(2, r) + '%"></i></span>'
      + '<span>친분도 ' + Math.round(r) + '/100 · 대출 한도 ×' + pbLoanMul().toFixed(1)
      + ' · 금리 −' + (0.0002 * lv * 100).toFixed(2) + '%p/일 · 보험료 −' + Math.round(pbInsDisc() * 100) + '%</span></div>';
  }
  function pbNextHint() {
    var r = pbRel();
    if (r >= 85) return '패밀리 등급 — 김서연 PB가 모든 상품에서 최고 우대를 적용합니다.';
    var need = r < 30 ? 30 - r : (r < 60 ? 60 - r : 85 - r);
    return '다음 등급까지 ' + Math.ceil(need) + '점 — 상담·거래·선물(취향 일치 +15)로 올립니다.';
  }

  /* ══ ② 은행 VIP 라운지 1:1 상담실 ════════════════════════════════════════ */
  function vipSkeleton() {
    return '<div class="vip-bar">'
      + '<button type="button" class="vip-back" data-vip-back="1">← 은행으로</button>'
      + '<span class="vip-bar-t">💼 VIP 라운지 · 김서연 수석 PB 1:1 전담 상담</span></div>'
      + '<div class="vip-hero" style="background-image:url(&quot;./assets/bank/bank-vip-lounge.webp&quot;)">'
      + '<img class="vip-pb" alt="김서연 수석 PB 전신" data-ck5zoom="pb:김서연" src="./assets/bank/pb-seoyeon-full-transparent.webp">'
      + '</div>'
      + '<div class="stage-below vip-below">'
      + '<div class="vip-hero-tag"><b>💼 초코퀀트은행 VIP 라운지</b><i>김서연 수석 PB · 1:1 전담 상담</i></div>'
      + '<span class="vip-hero-chip"><span class="vip-av"><img alt="김서연 수석 PB" data-vip-av src=""></span>'
      + '<span class="vip-chip-nm"><b>김서연 <em>수석 PB</em></b><u>취향 ☕ 커피 · 📚 책 · 🌿 식물</u></span>'
      + '<i>VIP 라운지 전담 · 1:1 상담</i>'
      + '<button type="button" class="vip-gift" data-gift-open="pb:김서연:☕ 커피,📚 책,🌿 식물" title="PB에게 선물 전달 — 취향 ☕ 커피 · 📚 책 · 🌿 식물">🎁 선물</button></span>'
      + '</div>'
      + '<div data-vip-rel></div>'
      + '<div class="ins-h">💼 맞춤 견적 <em>내 자산·대출·팀원·시장을 보고 PB가 설계</em></div>'
      + '<div data-vip-quote-host></div>'
      + '<div data-vip-quotes></div>'
      + '<div data-vip-pol></div>'
      + '<div class="hq-sec" style="margin-top:10px">💬 1:1 상담 <em>제미나이(hq-ai) 실시간 · 한 장 카드 교체</em></div>'
      + '<div class="pb-log" id="vipLog"></div>'
      + '<div class="pb-q" id="vipQs" data-vip-qs></div>'
      + '<div class="pb-ask"><input type="text" id="vipQIn" maxlength="120" autocomplete="off" placeholder="대출·예금·보험·세금·파산… 김서연 PB에게 물어보세요" aria-label="김서연 PB에게 질문">'
      + '<button type="button" data-vip-send="1" title="질문 (Enter)">질문</button></div>';
  }
  function paintVip() {
    var host = document.querySelector('#bankModal [data-vip-view]');
    if (!host) return;
    if (host.getAttribute('data-built') !== '1') {
      host.innerHTML = vipSkeleton();
      host.setAttribute('data-built', '1');
      var src = document.querySelector('#bankModal .pb-card .pb-av img');
      var av = host.querySelector('[data-vip-av]');
      if (av && src) av.src = src.getAttribute('src') || '';
    }
    var relHost = host.querySelector('[data-vip-rel]');
    if (relHost) relHost.innerHTML = pbGaugeHTML() + '<div class="pb-rel"><span>' + esc(pbNextHint()) + '</span></div>';
    var qHost = host.querySelector('[data-vip-quotes]');
    if (qHost) {
      var rec = insRecommend(), out = '';
      if (rec && rec.q) {
        out += insQuoteCardHTML(rec.q, true);
        if (rec.kind === 'down') out += insQuoteCardHTML(insQuote('down', 7), false);
        else if (rec.kind === 'rate') out += insQuoteCardHTML(insQuote('rate', 7), false);
      } else {
        out += '<div class="ins-act"><b>지금은 보험보다 예금·자동저축이 이득입니다</b> <em>보유 주식·대출·팀원 조건이 바뀌면 PB가 다시 설계합니다.</em></div>';
      }
      var other = INS_ORDER.filter(function (k) { return !rec || k !== rec.kind; }).slice(0, 2);
      qHost.innerHTML = out + (other.length ? '<div class="quote-b">' + other.map(function (k) {
        var q = insQuote(k, INS[k].days[0]);
        return '<button type="button" class="ghost" data-ins-open="' + k + '">' + INS[k].em + ' ' + INS[k].nm + ' 견적</button>';
      }).join('') + '</div>' : '');
    }
    var pHost = host.querySelector('[data-vip-pol]');
    if (pHost) {
      var act = insAct();
      pHost.innerHTML = act.length ? ('<div class="ins-row">' + act.map(function (a) {
        return '<div class="ins-act"><b>' + INS[a.k].em + ' ' + INS[a.k].nm + '</b> <em>D-' + Math.max(0, ck4Left(a.e))
          + ' · 보험료 ' + hqGold(a.pay) + ' · 최대 ' + hqGold(a.cap) + '</em></div>';
      }).join('') + '</div>') : '';
    }
    var qs = host.querySelector('[data-vip-qs]');
    if (qs) qs.innerHTML = PB_QS.map(function (q) {
      return '<button type="button" data-pb-ask="' + q[0] + '">' + q[1] + '</button>';
    }).join('');
    if (!host.querySelector('#vipLog').innerHTML) {
      paintPbLogInto(host.querySelector('#vipLog'), '', '<b>김서연 수석 PB</b>입니다. ' + esc(pbLine())
        + '<br><em style="font-style:normal;color:#8FA6C0;font-size:10px">VIP 라운지 1:1 상담실입니다 — 견적은 위 카드에서 바로 가입, 질문은 아래에서 제미나이가 실시간으로 답합니다.</em>');
    }
  }
  var VIP_PARENT_NAV = null;
  function openVip(opener) {
    var sheet = document.querySelector('#bankModal .hqsheet');
    if (!sheet) return;
    var fresh = !sheet.classList.contains('vip-on');
    var body = sheet.querySelector('.hq-body'), back = sheet.querySelector('.hq-h [data-room-close]');
    if (fresh) {
      var target = opener || document.activeElement;
      var trigger = target && sheet.contains(target) && target.closest ? target.closest('[data-pb-open]') : null;
      VIP_PARENT_NAV = { top:body?body.scrollTop:0, trigger:trigger };
      sheet.classList.add('vip-on');
    }
    if (back) back.setAttribute('aria-label','은행으로 돌아가기');
    try { paintVip(); } catch (e) {}
    if (fresh) {
      pbAddRel(1, '상담');
      if (body) body.scrollTop = 0;
    }
  }
  function closeVip(restoreParent) {
    var sheet = document.querySelector('#bankModal .hqsheet');
    if (!sheet) return;
    var state=VIP_PARENT_NAV, wasVip=sheet.classList.contains('vip-on');
    sheet.classList.remove('vip-on');
    VIP_PARENT_NAV=null;
    var back=sheet.querySelector('.hq-h [data-room-close]');
    if(back)back.setAttribute('aria-label','닫기');
    if(restoreParent!==true || !wasVip || !state) return;
    var trigger=state.trigger && state.trigger.isConnected ? state.trigger : sheet.querySelector('[data-bank] [data-pb-open]');
    if (trigger && typeof trigger.focus==='function') {
      try { trigger.focus({preventScroll:true}); } catch (e) {}
    }
    var body=sheet.querySelector('.hq-body');
    if (body) body.scrollTop=state.top;
  }
  // A recommendation is scoped to this answer and wallet. Approval only unlocks navigation.
  var HQ_STAFF_NEXT_APPROVAL = new WeakMap();
  function staffCanApproveNext(kind) {
    return !!SHOP.company && (/^(sec|adv)$/.test(kind)) && hqCan(kind);
  }
  function staffHandleNextClick(btn) {
    var item=HQ_STAFF_NEXT_APPROVAL.get(btn);
    if (!item || !btn.isConnected || item.wallet!==SHOP || item.company!==SHOP.company || !staffCanApproveNext(item.kind)) return;
    if (!item.approved) {
      item.approved=true;
      btn.textContent=secNextScreen(item.key).label;
      return;
    }
    secOpenNextScreen(item.key,btn);
  }
  // Navigation only: neither questions nor AI text can invoke game transactions.
  function secNextScreen(key) {
    return ({
      insurance:{room:'bank',target:'[data-insure]',label:'보험 견적 보기'},
      savings:{room:'bank',target:'[data-bank-in="dep"]',box:'.bank-op',label:'예금 화면 열기'},
      term:{room:'bank',target:'.bank-td',label:'정기예금 보기'},
      loan:{room:'bank',target:'[data-bank-in="loan"]',box:'.bank-op',label:'대출·상환 화면 열기'},
      team:{room:'company',label:'내 회사 · 팀 관리 열기'},
      advisor:{room:'adv',label:'전략실 열기'},
      scout:{room:'visit',label:'회사 방문 · 스카우트 보기'},
      quest:{room:'quest',label:'퀘스트 열기'}
    })[key] || null;
  }
  function secNextScreenKey(answer) {
    function matches(value) {
      var t=String(value || '').replace(/<[^>]*>/g,' ');
      if (/자동차\s*보험|차량\s*보험|모터스\s*보험|실제\s*보험|실계좌|실제\s*대출/.test(t)) return [];
      var keys=[];
      if (/보험|보장\s*견적|이자\s*방패|하락장\s*손실\s*방어/.test(t)) keys.push('insurance');
      if (/정기\s*예금/.test(t)) keys.push('term');
      if (/예금|입금|출금/.test(t.replace(/정기\s*예금/g,''))) keys.push('savings');
      if (/대출|상환/.test(t.replace(/대출\s*이자\s*방패/g,''))) keys.push('loan');
      if (/팀원\s*(관리|고용|배치|채용|영입|역할|투자금\s*배분)|내\s*회사/.test(t)) keys.push('team');
      if (/전략실|고문\s*(고용|채용|영입|상담)/.test(t)) keys.push('advisor');
      if (/퀘스트|임무\s*목록/.test(t)) keys.push('quest');
      if (/스카(?:웃|우트)|인재\s*발굴/.test(t)) keys.push('scout');
      return keys;
    }
    var raw=String(answer || '').replace(/<br\s*\/?\s*>/gi,'\n').replace(/<[^>]*>/g,' ');
    // A question, echoed instruction or informational answer never creates a shortcut.
    if (/오프라인|접수했습니다/.test(raw)) return '';
    var routes=[];
    raw.split(/[.!?。！？\n]+/).forEach(function (sentence) {
      if (!/추천|권장|검토해|검토하|확인해\s*(?:보|주세요|볼)|살펴\s*(?:보|볼)|해\s*보(?:세요|시는|실)|좋겠|이용해\s*(?:보|주세요)|열어\s*(?:보|볼)/.test(sentence)) return;
      if (/추천\s*(?:하지|못|할\s*수\s*없)|권하지|필요\s*없|가입하지|하지\s*마|않는\s*(?:편|게|것)|할\s*수\s*없|권장하지/.test(sentence)) return;
      matches(sentence).forEach(function (key) { if (routes.indexOf(key)<0) routes.push(key); });
    });
    return routes.length===1 ? routes[0] : '';
  }
  function secOpenNextScreen(key, trigger) {
    var next=typeof key==='string' && /^(insurance|savings|term|loan|team|advisor|quest|scout)$/.test(key) ? secNextScreen(key) : null;
    if (!next || typeof openRoom !== 'function') return;
    openRoom(next.room,{trigger:trigger});
    if (!next.target) return;
    if(next.room==='bank')window.ckqBankDesk?.select('legacy');
    var modal=document.getElementById('bankModal');
    if (!modal || !modal.classList.contains('open')) return;
    var body=modal.querySelector('.hq-body'), item=body && body.querySelector(next.target);
    if (!item) return;
    if (next.box) item=item.closest(next.box) || item;
    var pos=body.scrollTop+item.getBoundingClientRect().top-body.getBoundingClientRect().top-8;
    body.scrollTop=Math.max(0,pos);
  }
  var HQ_STAFF_REPLY_VERSION = new WeakMap();
  function paintPbLogInto(el, qLabel, ansHTML, typing, who, allowNext) {
    if (!el) return;
    HQ_STAFF_REPLY_VERSION.set(el, (HQ_STAFF_REPLY_VERSION.get(el) || 0) + 1);
    var lbl = who;
    if (!lbl) {
      try {
        if (el.id === 'secLog') { var s4 = mySec(); lbl = '💼 ' + (s4 ? s4.nm + ' · ' + s4.role : '전담 비서'); }
        else if (el.id === 'advLog') { var l4 = advHired(), a4 = l4[advSel] || l4[0]; lbl = '🎯 ' + (a4 ? a4.nm + ' · ' + a4.role : '전략 고문'); }
        else lbl = '💼 김서연 수석 PB';
      } catch (e) { lbl = '💼 수석 PB'; }
    }
    var kind=el.id==='secLog'?'sec':el.id==='advLog'?'adv':'';
    var action=allowNext!==false && kind && !typing && staffCanApproveNext(kind) ? secNextScreenKey(ansHTML) : '';
    var screen=action ? secNextScreen(action) : null;
    el.innerHTML = '<div class="pb-qa" data-pb-qa>'
      + (qLabel ? '<div class="pb-q-line"><b>🙋 내 질문</b><span>' + esc(qLabel) + '</span></div>' : '')
      + '<div class="pb-a-line' + (typing ? ' typing' : '') + '">'
      + '<b class="pb-a-who">' + lbl + (typing ? ' · 답변 준비 중' : '') + '</b>'
      + '<div class="pb-a-body">' + (ansHTML || '') + '</div></div>'
      + (screen ? '<div class="quote-b pb-next-screen"><button type="button" class="alt" data-staff-next-recommendation>추천 승인</button></div>' : '')
      + '</div>';
    if (screen) {
      var nextButton=el.querySelector('[data-staff-next-recommendation]');
      if (nextButton) HQ_STAFF_NEXT_APPROVAL.set(nextButton,{approved:false,key:action,kind:kind,wallet:SHOP,company:SHOP.company});
    }
    el.scrollTop = 0;
  }
  function vipAskLocal(q) {
    if (/보험|방어|이자 방패|안전망|팀원 락/.test(String(q))) return pbAnswers('ins');
    if (/하락|다운사이드|커버/.test(String(q))) return pbAnswers('insq');
    return null;
  }
  function vipFreeAsk() {
    var inp = document.getElementById('vipQIn');
    var q = String((inp && inp.value) || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!q) { hqToast('💼 PB에게 물어볼 내용을 먼저 적어 주세요', 'warn'); return; }
    if (!hqAcceptPlayerText(inp ? inp.value : q, inp)) return;
    if (inp) inp.value = '';
    var log = document.getElementById('vipLog');
    paintPbLogInto(log, q, '<span class="tk-dots"><i></i><i></i><i></i></span><em>김서연 PB가 답변을 준비하고 있습니다…</em>', true);
    pbAddRel(1, '상담');
    pbAskAI(q).then(function (r) {
      if (r && r.text) {
        paintPbLogInto(log, q, esc(r.text).replace(/\n/g, '<br>'), false);
        var who = log.querySelector('.pb-a-who');
        if (who) who.innerHTML = '💼 김서연 수석 PB <em>🤖 실시간 답변</em>';
      } else {
        paintPbLogInto(log, q, vipAskLocal(q) || pbFreeLocal(q), false);
        var w2 = log.querySelector('.pb-a-who');
        if (w2) w2.innerHTML = '💼 김서연 수석 PB <em>기본 안내</em>';
      }
    });
  }

  /* ══ ④ 🎁 선물 12종 + 취향 ═══════════════════════════════════════════════ */
    var GIFTS;
  function giftInfo(k) { for (var i = 0; i < GIFTS.length; i++) if (GIFTS[i].k === k) return GIFTS[i]; return null; }
  function giftOwn(k) { var o = ck4Obj('gift'); o.own = o.own || {}; return hqNum(o.own[k]); }
  function giftAddOwn(k, n) { var o = ck4Obj('gift'); o.own = o.own || {}; o.own[k] = hqNum(o.own[k]) + n; shopSave(); }
  function giftUseOwn(k) {
    var o = ck4Obj('gift'); o.own = o.own || {};
    if (hqNum(o.own[k]) <= 0) return false;
    o.own[k] = hqNum(o.own[k]) - 1; shopSave(); return true;
  }
  function giftBuy(k, conf) {
    var g = giftInfo(k);
    if (!g) return;
    var bal = shopBalance(), free = adminMode();
    if (!conf) {
      ckConfirm('🎁 <b>' + g.nm + '</b>을(를) ' + hqGold(free ? 0 : g.price) + '에 구매하시겠습니까?<br>'
        + '구매 후 잔액 <b>' + hqGold(Math.max(0, bal - (free ? 0 : g.price))) + '</b> · 구매한 선물은 상대를 골라 전달합니다',
        function () { giftBuy(k, true); }, { ok: '구매' });
      return;
    }
    if (!free && g.price > bal + 1e-9) { hqToast('잔액이 부족합니다 — ' + g.nm + ' ' + hqGold(g.price), 'warn'); return; }
    if (!free) SHOP.spent = ck4Round(hqNum(SHOP.spent) + g.price);
    giftAddOwn(k, 1);
    try { paintShop(); } catch (e) {}
    try { paintGiftModal(); } catch (e) {}
    hqToast('🎁 ' + g.nm + ' 구매 — ' + (free ? '무료' : hqGold(g.price)) + ' · 전달할 상대를 골라 주세요', 'ok');
  }
    var GIFT_TARGET;
  function giftOpen(type, name, tastes) {
    GIFT_TARGET = { type: type, name: name || '', tastes: String(tastes || '') };
    var m = document.getElementById('giftModal');
    if (!m) return;
    var t = document.getElementById('giftTitle'), sub = document.getElementById('giftSub');
    if (t) t.textContent = '🎁 ' + (GIFT_TARGET.name || '선물') + '에게 선물';
    if (sub) sub.textContent = '취향에 맞으면 친분도·충성도 보너스';
    paintGiftModal();
    m.classList.add('open'); m.setAttribute('aria-hidden', 'false');
  }
  function paintGiftModal() {
    var body = document.getElementById('giftBody');
    if (!body) return;
    if (!GIFT_TARGET) { body.innerHTML = ''; return; }
    var tastes = GIFT_TARGET.tastes.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    var bal = shopBalance();
    body.innerHTML = '<div class="rs-note" style="font-size:11px">🎀 <b>' + esc(GIFT_TARGET.name) + '</b> 님이 좋아하는 것 — '
      + (tastes.length ? tastes.map(function (t) { return '<span class="taste-line">' + esc(t) + '</span>'; }).join(' ') : '아직 취향이 알려지지 않았습니다')
      + '</div><p class="rs-note" style="font-size:10px">취향에 맞는 선물 = <b>친분도 +15 · 충성도 +12</b> + 특별 감사 인사 / 그 외 = 친분도 +4</p>'
      + '<div class="gift-grid">' + GIFTS.map(function (g) {
          var match = tastes.some(function (t) { return t.indexOf(g.tag) >= 0; });
          var own = giftOwn(g.k);
          return '<div class="gift-c">'
            + '<em>' + g.em + (match ? ' 💖' : '') + '</em><b>' + g.nm + '</b>'
            + '<i>' + (match ? '취향 일치 · ' : '') + (own ? '보유 ' + own + '개' : hqGold(g.price)) + '</i>'
            + '<button type="button" data-giftsend="' + g.k + '"' + ((own > 0 || g.price <= bal) ? '' : ' disabled') + '>'
            + (own > 0 ? '전달' : '구매 후 전달') + '</button></div>';
        }).join('') + '</div>';
  }
  function giftSend(k, conf, buy) {
    var g = giftInfo(k);
    if (!g || !GIFT_TARGET) return;
    if (GIFT_TARGET.type === 'sec' && (!mySec() || mySec().nm !== GIFT_TARGET.name)) {
      hqToast('전담 비서가 바뀌었습니다. 받을 비서를 다시 선택해 주세요.', 'warn');
      return;
    }
    if (buy || giftOwn(k) <= 0) { giftBuy(k, true); }
    if (giftOwn(k) <= 0) return;
    var tastes = GIFT_TARGET.tastes.split(',').map(function (s) { return s.trim(); });
    var match = tastes.some(function (t) { return t.indexOf(g.tag) >= 0; });
    if (!conf) {
      ckConfirm('🎁 <b>' + g.nm + '</b>을(를) <b>' + esc(GIFT_TARGET.name) + '</b> 님에게 전달하시겠습니까?<br>'
        + (match ? '취향 일치 → <b>친분도 +15 · 충성도 +12</b> 보너스' : '취향과 다름 → 친분도 +4'),
        function () { giftSend(k, true, false); }, { ok: '전달' });
      return;
    }
    if (!giftUseOwn(k)) return;
    try { var _p6 = ck6P(); _p6.gifts = hqNum(_p6.gifts) + 1; } catch (e) {}   /* ✨ 매력 — 선물 */
    var type = GIFT_TARGET.type, nm = GIFT_TARGET.name;
    var note = '';
    if (type === 'pb') {
      var add = pbAddRelOnly(match ? 15 : 4);
      note = '김서연 PB 친분도 +' + add + ' → ' + pbRelName() + ' (' + Math.round(pbRel()) + '/100)';
    } else if (type === 'sec') {
      var o = secState(); o.rel = Math.min(100, hqNum(o.rel) + (match ? 15 : 4)); o.gifts = hqNum(o.gifts) + 1;
      var lgS = setSecLoyal(match ? 15 : 6);        /* ❤️ 12차 — 선물 = 충성심 일반 +6 · 취향 +15 */
      shopSave(); note = '비서 친분도 +' + (match ? 15 : 4) + ' → ' + Math.round(o.rel) + '/100 · 충성심 → ' + lgS + '%';
      try { paintSecRoom(); } catch (e) {}
    } else if (type === 'dealer') {
      var mo = motorsState();
      mo.rel = Math.min(100, hqNum(mo.rel) + (match ? 15 : 4));
      mo.gifts = hqNum(mo.gifts) + 1;
      shopSave();
      note = '김도현 점장 친분도 +' + (match ? 15 : 4) + ' → ' + Math.round(mo.rel) + '/100 · ' + dealerTier().nm + ' (' + dealerTier().note + ')';
      try { paintMotors(); } catch (e) {}
    } else if (type === 'adv') {
      var a = advState(); a.rel = a.rel || {};
      a.rel[nm] = Math.min(100, hqNum(a.rel[nm]) + (match ? 15 : 4));
      var aid = (ADV.filter(function (x) { return x.nm === nm; })[0] || {}).id;
      var lgA = aid ? setAdvLoyal(aid, match ? 15 : 6) : null;   /* ❤️ 12차 — 고문도 선물로 충성심 */
      shopSave(); note = nm + ' 고문 친분도 +' + (match ? 15 : 4) + ' → ' + Math.round(a.rel[nm]) + '/100'
        + (lgA != null ? ' · 충성심 → ' + lgA + '%' : '');
      try { paintAdvRoom(); } catch (e) {}
    } else if (type === 'crew') {
      var p = personById(nm);
      if (p) { setPersonLoyal(p, match ? 12 : 4); note = personName(p) + ' 충성도 +' + (match ? 12 : 4) + ' → ' + Math.round(personLoyal(p)) + '%'; }
    }
    shopSave();
    closeGift();
    hqToast((match ? '💖 ' + g.nm + ' — 취향 저격! ' + ((type === 'crew' || type === 'sec' || type === 'adv') ? '충성도' : '친분도') + '가 크게 올랐습니다'
      : '🎁 ' + g.nm + ' 전달 완료') + ' · ' + note, 'ok');
    try { paintBank(); } catch (e) {}
    try { paintVip(); } catch (e) {}
    try { paintShop(); } catch (e) {}
  }
  function pbAddRelOnly(n) {
    var st = pbState();
    var before = st.rel;
    st.rel = Math.min(100, ck4Round(st.rel + n));
    shopSave();
    return Math.round(st.rel - before);
  }
  function closeGift() {
    var m = document.getElementById('giftModal');
    if (m) { m.classList.remove('open'); m.setAttribute('aria-hidden', 'true'); }
  }
  function giftShopHTML() {
    var bal = shopBalance(), own = ck4Obj('gift').own || {};
    var n = Object.keys(own).reduce(function (s, k) { return s + hqNum(own[k]); }, 0);
    return '<div class="ins-h">🎁 선물 코너 12종 <em>취향 일치 = 친분도 +15 · 충성도 +12 + 특별 감사 인사</em>'
      + '<span class="ins-tag" style="margin-left:auto">보유 ' + n + '개</span>'
      + '<span class="gift-h-tag">🎀 PB 김서연 — ☕ 커피 · 📚 책 · 🌿 식물 / 비서·고문·팀원은 이력서의 🎀 취향을 보세요</span></div>'
      + '<div class="gift-grid">' + GIFTS.map(function (g) {
        var cnt = hqNum(own[g.k]);
        return '<div class="gift-c"><em>' + g.em + '</em><b>' + g.nm + '</b><i>' + esc(g.tag) + ' 취향</i>'
          + '<u>' + hqGold(g.price) + (cnt ? ' · 보유 ' + cnt : '') + '</u>'
          + '<button type="button" data-giftbuy="' + g.k + '"' + ((adminMode() || g.price <= bal) ? '' : ' disabled') + '>구매</button></div>';
      }).join('') + '</div>';
  }

  /* ══ ⑤ 💼 전담 AI 비서 30명 ══════════════════════════════════════════════ */
    var SEC;
  function secInfo(id) { for (var i = 0; i < SEC.length; i++) if (SEC[i].id === id) return SEC[i]; return null; }
  /* 🏢 그 사람이 회사를 세웠는지 — 비서·고문·지분은 '회사 설립 = 대표'만 가질 수 있다.
     (9차-f: 회사가 없는데 이름 해시로 비서·고문을 만들어 붙이던 폴백을 차단) */
  function companyOfName(nm) {
    var n = String(nm == null ? '' : nm);
    if (n === lbName()) return String(SHOP.company || '');
    var hit = rankOf(n), r = hit && hit.r;
    if (r) return String(r.company || '');
    var s = hqStaffOf(n);
    return s ? String(s.company || '') : '';
  }
  function hasCompanyRow(nm) { return !!companyOfName(nm); }
  /* ══ 🏢 그 회사의 전담 비서 — '실제로 고용한' 비서만 돌려준다 ═══════════════
     2026-12-01 회장님 지시 #35719 "아직 안 뽑은 회사에 비서가 있으면 안 되는데"
     · 내 회사        → 내 고용 상태(mySec)만
     · 서버 공개값     → crew_stats._sec (실제 고용한 비서만 공개된다)
     · AI 시드/시뮬    → 시뮬 원장(HQ_SIM)의 sec — 실제로 산 비서만 (없으면 미고용)
     · 그 밖의 실제 유저·게스트 회사 → **미고용(null)**. 이름 해시로 만들지 않는다.
     (예전에는 이름 해시로 여성 비서 1명을 무조건 배정해, 창업만 하고 비서를 안 뽑은 회사에도
      비서실·스카우트·회사 상세에 가짜 비서가 떠 있었다) */
  function simRecOfName(nm) {
    try {
      var hit = rankOf(nm);
      if (hit && hit.r && typeof simRecOf === 'function') {
        var rec = simRecOf(nm, String((hit.r || {}).note || ''));
        if (rec) return rec;
      }
    } catch (e) {}
    try { if (typeof hqStaffOf === 'function' && hqStaffOf(nm) && typeof simRecOf === 'function') return simRecOf(nm, ''); } catch (e) {}
    return null;
  }
  function csPubOf(nm) {
    var r = null;
    try { var hit = rankOf(nm); if (hit && hit.r) r = hit.r; } catch (e) {}
    if (!r) { try { var s = hqStaffOf(nm); if (s) r = hqStaffRow(s); } catch (e) {} }
    var cs = (r && r.crew_stats && typeof r.crew_stats === 'object') ? r.crew_stats : {};
    return cs || {};
  }
  /* 시뮬 표기 '윤세라 S' → SEC 항목 (이름 + 등급 우선, 이름만으로도 찾는다) */
  function secByLabel(txt) {
    var t = String(txt || '').replace(/\s+/g, ' ').trim();
    if (!t) return null;
    var m = /^(.*?)\s+(B|A|S|SS|US)$/.exec(t), nm0 = m ? m[1] : t, g0 = m ? m[2] : '';
    var out = null;
    (SEC || []).forEach(function (x) {
      if (out || !x || x.nm !== nm0) return;
      if (g0 && String(x.grade || '') !== g0) return;
      out = x;
    });
    return out;
  }
  function advByLabel(txt) {
    var t = String(txt || '').replace(/\s+/g, ' ').trim();
    if (!t) return null;
    var m = /^(.*?)\s+(B|A|S|SS|US)$/.exec(t), nm0 = m ? m[1] : t, g0 = m ? m[2] : '';
    var out = null;
    (ADV || []).forEach(function (x) {
      if (out || !x || x.nm !== nm0) return;
      if (g0 && String(x.grade || '') !== g0) return;
      out = x;
    });
    return out;
  }
  function secOfCompany(nm) {
    var n = String(nm == null ? '' : nm);
    if (!n) return null;
    /* ① 내 회사 — 내가 고용한 비서만 */
    try { if (n === lbName()) return mySec(); } catch (e) {}
    /* ② 서버에 공개된 실제 고용 정보 */
    var pub = csPubOf(n)._sec;
    if (pub && (pub.id || pub.nm)) {
      var s = null;
      try { if (pub.id) s = secInfo(pub.id); } catch (e) {}
      if (!s) s = secByLabel(pub.nm ? (String(pub.nm) + (pub.grade ? ' ' + pub.grade : '')) : '');
      if (s) return s;
    }
    /* ③ AI 시드/시뮬 — 시뮬 원장에 실제로 산 비서만 */
    var rec = simRecOfName(n);
    if (rec) return rec.sec ? secByLabel(rec.sec) : null;
    /* ④ 그 밖의 실제 유저·게스트 회사 — 미고용 */
    return null;
  }
  /* 전담 비서 자동 배정용 여성 비서 풀 — SEC 의 성별 단일 기준(sex === 'f')
     · 자동 배정은 이제 쓰지 않는다(위 secOfCompany). '비서는 여자' 기준표를 검증·보고용으로 남긴다. */
  function secFemalePool() {
    var out = (SEC || []).filter(function (x) { return x && x.sex === 'f'; });
    return out.length ? out : (SEC || []);
  }
  function secState() {
    var o = ck4Obj('sec');
    o.rel = Math.max(0, Math.min(100, hqNum(o.rel)));
    o.gifts = hqNum(o.gifts);
    if (!o.up || typeof o.up !== 'object') o.up = {};
    return o;
  }
  function mySec() { var s = secState(); return s.emp ? secInfo(s.emp) : null; }
  /* SHOP.sec remains the active record for existing payroll, meetings and perk readers. */
  function hqSecReserve() {
    var st = SHOP.secReserve;
    return st && !Array.isArray(st) && typeof st === 'object' && st.emp !== secState().emp && secInfo(st.emp) ? st : null;
  }
  function hqSecRoster() {
    var active = mySec(), reserve = hqSecReserve();
    if (!reserve) return active ? [active] : [];
    return active ? [active, secInfo(reserve.emp)] : [secInfo(reserve.emp)];
  }
  function hqSecHireLimit(officeKey) {
    var key = officeKey == null ? String(SHOP.office || 'default') : String(officeKey);
    if (officeKey == null && key === 'default' && SHOP.company && typeof officeReturnKey === 'function') key = officeReturnKey();
    return (OFFICE_GRADE[key] || 0) >= OFFICE_GRADE.sky ? 2 : 1;
  }
  function hqSecPlacement(id) {
    var roster = hqSecRoster(), limit = hqSecHireLimit();
    if (roster.some(function (s) { return s.id === id; })) return 'owned';
    if (!roster.length) return 'active';
    if (roster.length < limit) return 'reserve';
    return limit === 1 && roster.length === 1 && !!mySec() ? 'replace' : 'full';
  }
  function hqSecPlacementKey(mode) {
    return [mode, hqSecHireLimit(), secState().emp || '', (hqSecReserve() || {}).emp || ''].join('|');
  }
  function hqSecClearPreview() {
    try { if (typeof CK5_TRY !== 'undefined') CK5_TRY = null; } catch (e) {}
    try { if (GIFT_TARGET && GIFT_TARGET.type === 'sec') closeGift(); } catch (e) {}
    try { if (FIT && FIT.kind === 'mall') fitClose(); } catch (e) {}
    try { if (typeof ck5ItemClose === 'function') ck5ItemClose(); } catch (e) {}
  }
  function hqSecSetActive(record, wear) {
    SHOP.sec = record;
    ck5Set('mall').wear = Object.assign({}, wear || {});
    hqSecClearPreview();
  }
  /* Detached DOM is private to this wallet and never serialized into public room state. */
  var HQ_SEC_CHATS = new WeakMap();
  function hqSecChatCache() {
    var cache = HQ_SEC_CHATS.get(SHOP);
    if (!cache) { cache = Object.create(null); HQ_SEC_CHATS.set(SHOP, cache); }
    return cache;
  }
  function hqSecRefresh() {
    shopSave();
    try { if (typeof paintMeetHireSummary === 'function') paintMeetHireSummary(); } catch (e) {}
    try { if (typeof paintMeetRoster === 'function') paintMeetRoster(); } catch (e) {}
    try { if (typeof paintMeetStage === 'function') paintMeetStage(); } catch (e) {}
    try { paintShop(); } catch (e) {}
    try { paintSecRoom(); } catch (e) {}
    try { if (typeof lbPush === 'function') lbPush(true); } catch (e) {}
  }
  function hqSecSelect(id) {
    var current = mySec(), reserve = hqSecReserve();
    if (!hqCan('sec')) return false;
    if (current && current.id === id) return true;
    if (!reserve || reserve.emp !== id) return false;
    if (typeof MEET_RUN !== 'undefined' && MEET_RUN && MEET_RUN.busy) {
      hqToast('회의 진행 중에는 전담 비서를 바꿀 수 없습니다', 'warn');
      return false;
    }
    var old = secState(), next = Object.assign({}, reserve), wear = next.wear;
    delete next.wear;
    if (old.lDay && !SHOP.staffLoyalDay) SHOP.staffLoyalDay = old.lDay;
    SHOP.secReserve = current ? Object.assign({}, old, { wear: Object.assign({}, ck5Set('mall').wear) }) : null;
    hqSecSetActive(next, wear);
    hqSecRefresh();
    hqToast('💼 ' + secInfo(id).nm + ' 님을 전담 비서로 지정했습니다', 'ok');
    return true;
  }
  function hqSecAssignHire(s, mode, rel) {
    var record = { emp: s.id, hired: ck4Today(), rel: rel, loyal: STAFF_LOY0,
      up: {}, care: {}, orders: [], gifts: 0 };
    if (mode === 'reserve') { SHOP.secReserve = record; }
    else {
      var old = secState();
      if (old.emp) delete hqSecChatCache()[old.emp];
      if (old.lDay && !SHOP.staffLoyalDay) SHOP.staffLoyalDay = old.lDay;
      hqSecSetActive(record, {});
    }
  }
  function hqSecBusy() {
    if (typeof MEET_RUN !== 'undefined' && MEET_RUN && MEET_RUN.busy) {
      hqToast('회의 진행이 끝난 뒤 비서 계약을 변경해 주세요', 'warn');
      return true;
    }
    return false;
  }
  function hqSecWarnPlacement(mode) {
    if (mode === 'owned') hqToast('💼 이미 고용한 비서입니다', 'warn');
    if (mode === 'full') hqToast('🔒 비서 정원 ' + hqSecHireLimit() + '명 — 기존 계약을 종료하거나 사무실을 올려 주세요', 'warn');
    return mode === 'owned' || mode === 'full';
  }
    var SEC_IMG;
    var SEC_STYLE_IMG;           /* 🖤 6차 — 시크 스타일 3인 전용 실사 */
    var SEC_STYLE2_IMG;         /* 🌟 7차 — 셀럽 스타일 5인 전용 실사 */
  function isStyId(id) { return /^st[0-9]+$/.test(String(id || '')); }
  function isSty2Id(id) { return /^s2[a-z0-9]+$/.test(String(id || '')); }
  /* 비서 1명의 실사 베이스 경로 — 전용 폴더(s.img) → 시크 → 스페셜 → 일반 순 */
  function isUsSecId(id) { return /^us-sec-/.test(String(id || '')); }
  function secImgBase(id) {
    var s = secInfo(id);
    if (s && s.img) return './assets/' + s.img + '-';
    if (isUsSecId(id)) return './assets/us-sec/' + String(id) + '-';   /* 🔴 US 비서 전용 실사 */
    if (isStyId(id)) return SEC_STYLE_IMG + 'sec-style-s' + String(id).slice(2) + '-';
    if (isSpId(id)) return CK5_IMG.sec + 'sp-sec-' + String(id).slice(2) + '-';
    return SEC_IMG + 'sec-' + id + '-';
  }
  function secFace(id) { return secImgBase(id) + ((isStyId(id) || isSty2Id(id)) ? '256' : '512') + '.webp'; }  /* 상점 카드 — 경량 256 */
  function secFull(id) { return secImgBase(id) + 'full-transparent.webp'; }                                     /* 비서실 배치 — 누끼 전신 */
    var SEC_UP;
  function secUpOn(k) { return !!secState().up[k]; }
  function secBuyUp(k, conf, prior) {
    var u = null;
    SEC_UP.forEach(function (x) { if (x.k === k) u = x; });
    if (!u || !mySec()) { hqToast('💼 전담 비서를 먼저 고용해 주세요', 'warn'); return; }
    var emp = mySec().id, wallet = SHOP;
    if (prior && (prior.emp !== emp || prior.wallet !== wallet)) { hqToast('전담 비서가 바뀌었습니다. 다시 확인해 주세요.', 'warn'); return; }
    if (secUpOn(k)) return;
    var bal = shopBalance(), cost = adminMode() ? 0 : u.price;
    if (!conf) {
      ckConfirm('💼 <b>' + u.nm + '</b> 업그레이드에 ' + hqGold(cost) + '을(를) 쓰시겠습니까?<br>' + u.note, function () { secBuyUp(k, true, { emp: emp, wallet: wallet }); }, { ok: '업그레이드' });
      return;
    }
    if (!adminMode() && cost > bal + 1e-9) { hqToast('잔액이 부족합니다 — ' + hqGold(cost) + ' 필요', 'warn'); return; }
    if (!adminMode()) SHOP.spent = ck4Round(hqNum(SHOP.spent) + cost);
    secState().up[k] = 1;
    shopSave();
    try { paintSecRoom(); } catch (e) {}
    try { paintShop(); } catch (e) {}
    try { if (typeof lbPush === 'function') lbPush(true); } catch (e) {}
    hqToast('💼 ' + u.nm + ' 완료 — ' + u.note, 'ok');
  }
  function secHire(id, conf, prior) {
    var s = secInfo(id);
    if (!s) return;
    if (!hqCan('sec')) { hqToast('💼 회사를 설립한 대표만 비서를 고용할 수 있습니다', 'warn'); return; }
    if (isUSgrade(s) && !usUnlock()) { hqToast('🔴 US급 전담 비서는 ' + spUnlockText() + ' (회사 설립 후)', 'warn'); return; }
    var mode = hqSecPlacement(id), key = hqSecPlacementKey(mode);
    if (hqSecWarnPlacement(mode) || (mode !== 'reserve' && hqSecBusy())) return;
    if (prior && (prior.wallet !== SHOP || prior.key !== key)) { hqToast('비서 정원이 바뀌었습니다. 다시 확인해 주세요.', 'warn'); return; }
    var cost = adminMode() ? 0 : s.price, bal = shopBalance();
    if (prior && prior.cost !== cost) { hqToast('고용 비용이 바뀌었습니다. 다시 확인해 주세요.', 'warn'); return; }
    if (!conf) {
      var wallet = SHOP;
      var replacing = mode === 'replace', old = replacing ? mySec() : null;
      var summary = replacing
        ? '<b>계약 종료: ' + esc(old.nm) + '</b><br><b>새 비서: ' + esc(s.nm) + ' · 고용비 ' + hqGold(cost) + '</b><br>'
          + '기존 비서의 친분도·개인 업그레이드·착용 설정은 이어지지 않습니다.<br>'
          + '구매한 옷·액세서리는 회사에 남습니다. 기존 고용비는 환불되지 않습니다.<br>'
        : '💼 <b>' + esc(s.nm) + '</b> (' + esc(s.role) + ') 님을 고용하시겠습니까?<br>';
      ckConfirm(summary
        + gradeBadge(secGrade(s)) + (replacing ? '' : ' 고용가 <b>' + hqGold(cost) + '</b>')
        + ' · 급여/일 <b>' + hqGold(s.pay) + '</b><br>'
        + '성격 ' + esc(s.pers) + ' · 능력 ' + esc(s.abil) + ' · 취향 ' + esc(s.taste)
        + (s.buff ? '<br>고유 버프 ' + esc(secBuffText(s)) : '')
        + (mode === 'reserve' ? '<br>대기 비서로 고용합니다. 전담은 비서실에서 변경할 수 있습니다.' : ''),
        function () { secHire(id, true, { wallet: wallet, key: key, cost: cost }); },
        { ok: replacing ? '계약 종료 후 고용' : '고용', warn: replacing });
      return;
    }
    if (!adminMode() && cost > bal + 1e-9) { hqToast('잔액이 부족합니다 — ' + hqGold(cost), 'warn'); return; }
    if (cost > 0) SHOP.spent = ck4Round(hqNum(SHOP.spent) + cost);
    hqSecAssignHire(s, mode, 10);
    hqSecRefresh();
    hqToast('💼 ' + s.nm + ' 님 ' + (mode === 'reserve' ? '대기 비서 고용' : '전담 비서 취임') + ' — ' + hqGold(cost), 'ok');
  }
  function secFire(id) {
    var current = mySec(), reserve = hqSecReserve();
    var s = id ? hqSecRoster().find(function (x) { return x.id === id; }) : current;
    if (!s || (current && current.id === s.id && hqSecBusy())) return;
    var wallet = SHOP;
    ckConfirm('💼 <b>' + esc(s.nm) + '</b> 님의 계약을 종료할까요?<br>이 비서의 업그레이드·친분도·착용 설정이 초기화됩니다.', function () {
      if (wallet !== SHOP) return;
      var active = mySec(), latestReserve = hqSecReserve();
      if (active && active.id === s.id) {
        if (hqSecBusy()) return;
        var old = secState();
        if (old.lDay && !SHOP.staffLoyalDay) SHOP.staffLoyalDay = old.lDay;
        var next = latestReserve ? Object.assign({}, latestReserve) : {}, wear = next.wear;
        delete next.wear;
        SHOP.secReserve = null;
        hqSecSetActive(next, wear);
      } else if (latestReserve && latestReserve.emp === s.id) SHOP.secReserve = null;
      else return;
      delete hqSecChatCache()[s.id];
      hqSecRefresh();
      hqToast('💼 ' + s.nm + ' 님 계약 종료', 'warn');
    }, { ok: '계약 종료', warn: true });
  }
  function secQs() {
    var s = mySec();
    return [
      ['morning', '🌅 오늘 브리핑 정리해줘'],
      ['risk', '⚠️ 지금 위험한 거 있어?'],
      ['order', '✅ 내 지시 처리 상황은?'],
      ['market', '📊 시장·계좌 한눈에 보여줘']
    ];
  }
    var SEC_SAY;
  function secLine() {
    var s = mySec();
    if (!s) return '전담 비서를 고용하면 하루 일과·위험·지시까지 1:1로 관리합니다.';
    var st = secState(), tot = hqTotalNet();
    if (st.up.risk && tot < 0) return s.nm + ': 회장님, 총순자산 ' + hqSigned(tot) + '입니다 — 대출 상환부터 보시죠.';
    if (st.up.brief) return s.nm + ': 아침 보고 준비했습니다 — 시장 ' + (ck4Market().rating || '—') + ', 총순자산 ' + hqSigned(tot) + '.';
    return SEC_SAY[s.id] || (s.nm + ': 무엇을 도와드릴까요?');
  }
  function secAnswer(q) {
    var s = mySec(), st = secState(), b = bank(), tot = hqTotalNet();
    if (q === 'morning') {
      return '🌅 <b>오늘 브리핑</b><br>· 시장 — ' + (ck4Market().rating || '—') + ' (공포탐욕 ' + (ck4Market().fg == null ? '—' : ck4Market().fg) + ', QQQ ' + (ck4Market().qqq ? ck4Market().qqq.toFixed(2) : '—') + ')<br>'
        + '· 은행 — 예금 ' + hqGold(b.dep) + ' · 대출 ' + hqGold(b.loan) + ' · 총순자산 ' + hqSigned(tot) + '<br>'
        + '· 팀 — ' + crewPeople().length + '명 · 하루 손익 ' + hqSigned(crewDaily()) + '<br>· 보험 — ' + (insAct().length ? insAct().map(function (a) { return INS[a.k].nm + ' D-' + Math.max(0, ck4Left(a.e)); }).join(' · ') : '가입 없음');
    }
    if (q === 'risk') {
      var risks = [];
      if (tot < 0) risks.push('총순자산 ' + hqSigned(tot) + ' — 파산 기준 ' + hqGold(BANK_RUIN) + '까지 여유가 없습니다');
      var low = crewPeople().filter(function (p) { return Math.round(personLoyal(p)) < 40; });
      if (low.length) risks.push('충성도 40% 미만 ' + low.length + '명 (' + low.map(personName).join(', ') + ') — 이적 위험');
      if (b.loan > 0) risks.push('하루 이자 ' + hqGold(ck4Round(b.loan * bankLoanRateNow())) + ' — 이자 방패 검토');
      if (!risks.length) risks.push('지금은 큰 위험이 없습니다 — 보험은 PB 상담실에서 조건을 보고 결정하세요');
      return '⚠️ <b>위험 점검</b><br>' + risks.map(function (r) { return '· ' + esc(r); }).join('<br>');
    }
    if (q === 'order') {
      var ord = (st.orders || []);
      return '✅ <b>지시 수행</b> — ' + (st.up.order ? '지시 기록 사용 중' : '업그레이드 전(기본 알림만)') + '<br>'
        + (ord.length ? ord.map(function (o) { return (o.done ? '☑ ' : '☐ ') + esc(o.txt); }).join('<br>') : '등록된 지시가 없습니다 — 입력창에 ‘지시: 내용’으로 적으면 목록에 남습니다.');
    }
    var m = ck4Market();
    return '📊 <b>시장·계좌 요약</b><br>· 시장 — ' + esc(m.rating || '—')
      + ' · QQQ ' + (Number(m.qqq) > 0 ? hqGold(m.qqq) : '—') + '<br>· 계좌 — 현금 ' + hqGold(shopBalance()) + ' · 예금 ' + hqGold(b.dep) + ' · 대출 ' + hqGold(b.loan)
      + ' · 주식 ' + hqGold(hqInvestVal()) + ' · 총순자산 ' + hqSigned(tot);
  }
  /* ══ 💼 비서실·전략실 입장 안내 (2026-12-02 회장님 지시 — 잠금 해제) ═════════
     · 미고용이어도 방은 **열린다**(빈 방 + 고용 목록). 메뉴 버튼에는 🔒 대신 `＋` 안내만 붙이고
       눌림을 막지 않는다(aria-disabled 없음). */
  function paintStaffRoomLocks() {
    var secOn = false, advOn = false;
    try { secOn = !!mySec(); } catch (e) {}
    try { advOn = advHired().length > 0; } catch (e) {}
    markRoomLock('sec', secOn, '💼 비서실 — 아직 전담 비서가 없습니다. 이 방에서 바로 고용할 수 있습니다');
    markRoomLock('adv', advOn, '🎯 전략실 — 아직 전략 고문이 없습니다. 이 방에서 바로 영입할 수 있습니다');
  }
  function markRoomLock(k, on, txt) {
    Array.prototype.forEach.call(document.querySelectorAll('[data-room-open="' + k + '"]'), function (b) {
      if (!b || b.tagName !== 'BUTTON') return;
      var badge = b.querySelector('.rm-lock');
      b.classList.remove('room-lock');
      b.removeAttribute('aria-disabled');
      if (on) {
        if (badge && badge.parentNode) badge.parentNode.removeChild(badge);
      } else {
        b.classList.add('room-need');
        b.setAttribute('title', txt);
        if (!badge) {
          badge = document.createElement('i');
          badge.className = 'rm-lock';
          badge.textContent = '＋';
          badge.setAttribute('aria-hidden', 'true');
          b.appendChild(badge);
        }
      }
    });
  }
  /* 잠긴 방을 눌렀을 때 — 상점 [회사 → 비서·고문]의 해당 고용 섹션으로 바로 스크롤 */
  function hqStartFirstHire(k) {
    var id = (k === 'sec') ? 'sh-sec' : 'sh-adv';
    setTimeout(function () {
      var el = document.getElementById(id);
      if (!el) return;
      try { el.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) {}
      el.classList.add('hire-flash');
      setTimeout(function () { try { el.classList.remove('hire-flash'); } catch (e) {} }, 2400);
    }, 90);
  }
  function hqSecRosterHTML() {
    var roster = hqSecRoster(), active = mySec(), limit = hqSecHireLimit();
    return '<div class="hq-sec">👥 비서 ' + roster.length + '/' + limit + '명 <em>전담 1명만 대화·회의·효과 적용</em></div>'
      + (roster.length > limit ? '<p class="m5-note">현재 정원을 넘지만 기존 계약은 유지됩니다. 새 고용은 정원 이하로 조정한 뒤 가능합니다.</p>' : '')
      + '<div class="quote-b">' + roster.map(function (m) {
        var on = active && active.id === m.id;
        return (on ? '<span class="ins-tag">전담 · ' + esc(m.nm) + '</span>'
          : '<button type="button" class="alt" data-sec-select="' + escAttr(m.id) + '">' + esc(m.nm) + ' · 전담 변경</button>'
            + '<button type="button" class="ghost" data-sec-fire="' + escAttr(m.id) + '">' + esc(m.nm) + ' 계약 종료</button>');
      }).join('') + '</div>';
  }
  function paintSecRoom() {
    var host = document.querySelector('[data-sec-room]');
    if (!host) return;
    /* 🔒 2026-12-01 #35752 — 미고용이면 방이 열리지 않으므로(openRoom 잠금) 이 화면은 고용 뒤에만 그려진다. */    var s = mySec(), st = secState();
    var lastLog = host.querySelector('#secLog'), lastInput = host.querySelector('#secQIn');
    var roster = hqSecRoster(), chat = hqSecChatCache();
    var lastFor = lastLog && lastLog.getAttribute('data-sec-log-for');
    if (host._hqSecWallet === SHOP && lastFor && roster.some(function (m) { return String(m.id) === lastFor; })) {
      chat[lastFor] = { log: lastLog, input: lastInput };
    }
    host._hqSecWallet = SHOP;
    if (!s) {
      /* 🧍 비서가 없어도 '내 방'은 보인다 — 빈 비서실에 서 있는 내 캐릭터(대표/사원/회장)와 **이 방 안 고용 목록**
         (2026-12-02 회장님 지시 — 비서 고용은 💼 비서실에서, 상점은 카탈로그) */
      host.innerHTML =
        '<div class="secroom-bg" style="background-image:url(\'' + SEC_IMG + 'sec-office-bg.webp\')">'
        + '<div class="secroom-stage ct-stage solo">' + ctMeSlot({ mezoom: 'sec' }) + '</div></div>'
        + '<div class="ct-empty-note">'
        + '<b>💼 아직 전담 비서가 없습니다</b>'
        + '<span>비서를 고용하면 이 방에서 1:1로 지시·보고를 받습니다.</span></div>'
        + hqSecRosterHTML()
        + '<div class="hq-sec" id="secHireIn">👥 비서 고용 <em>오션뷰 스카이 라운지 이상에서 최대 2명</em></div>'
        + '<div data-sec-shop-room></div>';
      var t0 = document.getElementById('secSub'); if (t0) t0.textContent = '전담 AI 비서 · 미고용';
      var tt0 = document.getElementById('secTitle'); if (tt0) tt0.textContent = '비서실';
      try { paintSecShop(); } catch (e0) {}
      return;
    }
    var fur = secRoomList().map(function (f) { return '<span>' + f.em + ' ' + f.nm + '</span>'; }).join('');
    var ups = SEC_UP.map(function (u) {
      var on = secUpOn(u.k);
      return '<div class="sec-upc' + (on ? ' on' : '') + '"><b>' + u.em + ' ' + u.nm + (on ? ' · ON' : '') + '</b>'
        + '<i>' + esc(u.note) + '</i>'
        + (on ? '<u style="color:#7BE7B0;font-size:9.5px">적용 중</u>'
              : '<button type="button" data-secup="' + u.k + '"' + ((adminMode() || u.price <= shopBalance()) ? '' : ' disabled') + '>' + hqGold(u.price) + ' 업그레이드</button>')
        + '</div>';
    }).join('');
    var savedChat = chat[String(s.id)] || {};
    var oldLog = savedChat.log, oldInput = savedChat.input, keepChat = !!oldLog;
    var hadFocus = oldInput && document.activeElement === oldInput;
    var orders = (st.orders || []);
    var baseSecPhoto = secFull(s.id);
    var wornSecPhoto = secEquippedFitSrc(s, 'full-transparent');
    var wornOutfit = ck5Worn('mall', 'fit');
    host.innerHTML =
      '<div class="secroom-bg" style="background-image:url(\'' + SEC_IMG + 'sec-office-bg.webp\')">'
      /* 🧍🧍 2026-11-30 회장님 지시 "같이 세우자" — 왼쪽 대표(내 캐릭터) · 오른쪽 전담 비서 */
      + '<div class="secroom-stage ct-stage">'
      + ctMeSlot({ mezoom: 'sec' })
      + ctSlotHTML({ nm: s.nm, role: '비서', src: wornSecPhoto || baseSecPhoto, zoom: 'sec:' + s.id, alt: s.nm + ' 전신', extra: 'ct-you' })
      + '</div></div>'
      + '<div class="secroom-plate"><b>' + esc(s.nm) + ' ' + gradeBadge(secGrade(s)) + '</b><span>' + esc(s.role) + ' · 성격 ' + esc(s.pers) + '</span>'
      + '<span style="color:#FFB0C0">❤️ 충성심 ' + secLoyal() + '% ' + loyalWord(secLoyal()) + (staffLoyFire(secLoyal()) ? ' · 🔥 이직 유력' : '') + '</span>'
      + (s.buff ? '<span style="color:#FFD98A">🌟 고유 버프 ' + esc(secBuffText(s)) + '</span>' : '')
      + '<p>' + esc(secLine()) + '</p></div>'
      + hqSecRosterHTML()
      + '<div class="hq-sec">💬 ' + esc(s.nm) + ' 비서와 대화</div>'
      + '<div class="pb-ask"><input type="text" id="secQIn" maxlength="120" autocomplete="off" placeholder="비서에게 질문하기 · 기록할 때는 지시: 내용" aria-label="전담 비서에게 지시">'
      + '<button type="button" data-sec-send="1">보내기</button></div>'
      + '<div class="pb-q" data-sec-qs></div>'
      + '<div class="pb-log" id="secLog" data-sec-log-for="' + escAttr(s.id) + '"></div>'
      + (orders.length ? '<div class="rs-note" style="font-size:10px">✅ 지시 목록 — ' + orders.map(function (o, i) {
          return '<button type="button" class="ins-tag" data-sec-order="' + i + '" style="margin:2px">' + (o.done ? '☑ ' : '☐ ') + esc(o.txt) + '</button>';
        }).join('') + '</div>' : '')
      + '<div class="pb-rel" style="margin-top:8px"><b>💼 친분도 ' + Math.round(st.rel) + '/100</b>'
      + '<span class="pb-rel-g"><i style="width:' + Math.max(2, st.rel) + '%"></i></span>'
      + '<span>' + esc(s.abil) + ' · 취향 ' + esc(s.taste) + '</span></div>'
      + loyBarHTML(secLoyal(), { label: '❤️ 충성심', note: '선물·격려·성과금으로 관리' })
      + loyalManageHTML('sec', s.id, s.taste)
      + '<div class="m5-style" style="margin-top:6px">' + ck5StyleChips('mall') + '</div>'
      + '<p class="m5-note" data-sec-fit-missing' + (wornOutfit && !wornSecPhoto ? '' : ' hidden') + '>장착은 적용됐지만 이 조합의 착용샷은 아직 없어요.</p>'
      + ck5OwnStripHTML(['mall'], '👗 보유 의상·소품')
      + '<p class="m5-note" data-ck5-buff>📈 비서 · 아이템 버프 — 수익 +' + ck5Profit() + '% · 충성 +' + ck5Loyal() + '%</p>'
      /* 🛍️ 2026-12-01 회장님 지시 #35763·#35774 — 비서몰·비서실 소품은 일반 상점에서 빼고 **이 방 안에서만** 산다 */
      + '<div class="hq-sec" id="secShopIn">🛍️ 비서실 상점 <em>비서몰 19종 · 비서실 인테리어 — 이 방에서 바로 구매·착용</em></div>'
      + '<div class="sec-in-shop" data-ck5-shop="mall"></div>'
      + '<div class="furn-zone-h">🪴 비서실 인테리어 <em>보유 소품이 친분·충성 보너스를 줍니다</em></div>'
      + (fur ? '<div class="roomfurn-strip">' + fur + '</div>' : '')
      + '<div data-furn-zone="sec" class="furn-grid"></div>'
      + '<div class="quote-b"><button type="button" class="alt" data-gift-open="sec:' + esc(s.nm) + ':' + esc(s.taste) + '">🎁 선물 주기</button>'
      + '<button type="button" class="alt" data-fit-open="mall:' + (SEC_MALL[0] ? SEC_MALL[0].k : '') + '">✨ 미리 입어보기</button>'
      + '<button type="button" class="ghost" data-room-scroll="secShopIn">🛍️ 비서몰 · 인테리어 (아래)</button>'
      + '<button type="button" class="ghost" data-sec-replace="1">👥 비서 고용 목록</button>'
      + '<button type="button" class="ghost" data-sec-fire="' + escAttr(s.id) + '">전담 계약 종료</button></div>'
      /* 👥 2026-12-02 — 비서 교체도 **이 방 안**에서 (상점은 카탈로그만) */
      + '<div class="hq-sec" id="secHireIn">👥 비서 고용 <em>' + (hqSecHireLimit() === 1 && roster.length === 1 ? '정원 1명 · 새로 고용하려면 기존 계약 종료' : '정원 ' + hqSecHireLimit() + '명') + '</em></div>'
      + '<div data-sec-shop-room></div>'
      + '<div class="hq-sec">🚀 비서 4대 업그레이드 <em>모닝 브리핑 · 위험 알림 · 회의실 요약 참석 · 지시 기록·체크</em></div>'
      + '<div class="sec-up">' + ups + '</div>';
    if (wornSecPhoto) {
      var secPhoto = host.querySelector('.ct-you img.ct-body');
      if (secPhoto) secPhoto.onerror = function () {
        secPhoto.onerror = null;
        secPhoto.src = baseSecPhoto;
        var note = host.querySelector('[data-sec-fit-missing]');
        if (note) { note.textContent = '착용샷을 불러오지 못해 기본 이미지를 표시합니다.'; note.hidden = false; }
      };
    }
    var qs = host.querySelector('[data-sec-qs]');
    if (qs) qs.innerHTML = secQs().map(function (q) { return '<button type="button" data-sec-ask="' + q[0] + '">' + q[1] + '</button>'; }).join('');
    /* 🛍️ 방 안 상품(비서몰·비서실 소품)을 지금 그린 뒤 바로 칠한다 */
    try { paintCk5Shop(); } catch (e5) {}
    try { paintRoomFurn(); } catch (e6) {}
    try { paintSecShop(); } catch (e7) {}      /* 👥 방 안 고용 그리드 */
    var newLog = host.querySelector('#secLog');
    if (keepChat && newLog) {
      /* 기존 노드를 다시 붙여 대기 중인 응답도 새 화면에 그대로 표시한다. */
      newLog.parentNode.replaceChild(oldLog, newLog);
      var newInput = host.querySelector('#secQIn');
      if (oldInput && newInput) {
        newInput.parentNode.replaceChild(oldInput, newInput);
        if (hadFocus) {
          try { oldInput.focus({ preventScroll: true }); } catch (e8) {}
        }
      }
    } else {
      paintPbLogInto(newLog, '', '<b>' + esc(s.nm) + ' ' + esc(s.role) + '</b>입니다. ' + esc(secLine()));
    }
    var t = document.getElementById('secSub'); if (t) t.textContent = s.nm + ' · ' + s.role;
    var tt = document.getElementById('secTitle'); if (tt) tt.textContent = '비서실 · ' + s.nm;
  }
  function secAsk(q) {
    var log = document.getElementById('secLog'), s = mySec();
    if (!log || !s) return;
    var choice = secQs().filter(function (x) { return x[0] === q; })[0];
    if (!choice) return;
    paintPbLogInto(log, choice[1], secAnswer(q), false, null, q === 'risk');
    pbAddRel(0);
    var st = secState();
    st.rel = Math.min(100, hqNum(st.rel) + 1);
    shopSave();
    try { paintSecRoom(); } catch (e) {}
  }
  function secScoutRecommendation(q) {
    if(!/스카(?:웃|우트)|인재\s*발굴/.test(q)||/하지\s*마|하지\s*않|취소|그만/.test(q))return false;
    var log=document.getElementById('secLog');
    if(!log || !staffCanApproveNext('sec'))return false;
    if(typeof crewRoom==='function'&&crewRoom()<=0) {
      paintPbLogInto(log,q,'팀원 고용 정원이 가득 찼어요. 먼저 정원을 확인해 주세요.',false);
      return true;
    }
    var plan=typeof hqTeamAutoPlan==='function'?hqTeamAutoPlan():null;
    var need=plan&&plan.shortages[0];
    var desired=/공격/.test(q)?'hot':/방어|리스크/.test(q)?'safe':/균형/.test(q)?'bal':
      need?({'공격형':'hot','방어형':'safe','균형형':'bal'})[need.role]:null;
    var rows=typeof LB!=='undefined'&&Array.isArray(LB.rows)?LB.rows:[], best=null;
    if(desired&&typeof crewRowsOf==='function'&&typeof crewStatOf==='function'){
      rows.slice(0,100).forEach(function(r){
        if(!r||!r.name||r.name===lbName()||!r.company)return;
        crewRowsOf(r.name,r).forEach(function(k){
          if(deptTendOf({role:k})!==desired)return;
          var stat=crewStatOf(r,k);
          if(!stat||Number(stat.n)!==1||!Array.isArray(stat.names)||stat.names.length!==1||!stat.names[0])return;
          var c=crewInfo(k), cost=Number(stat.sal);
          if(!c||!Number.isFinite(cost)||cost<=0)return;
          if(!best||cost<best.cost)best={nm:stat.names[0],company:r.company,role:c.nm,cost:cost};
        });
      });
    }
    var info=best ? '<b>'+esc(best.nm)+'</b> ('+esc(best.company)+') · '+esc(best.role)+' · 공개 일급 '+hqGold(best.cost)+'<br>'
      : (need?esc(need.team)+' 보강에 '+esc(need.role)+' 팀원이 어울려요. ' : '')+'공개 명단에서 조건이 확인되는 후보는 아직 없어요.<br>';
    paintPbLogInto(log,q,info+'회사 방문에서 스카우트 후보를 확인해 보세요. 제의는 직접 검토해 주세요.',false);
    return true;
  }
  function secFreeAsk() {
    var inp = document.getElementById('secQIn');
    var q = String((inp && inp.value) || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!q) { hqToast('💼 비서에게 지시할 내용을 적어 주세요', 'warn'); return; }
    if (!hqAcceptPlayerText(inp ? inp.value : q, inp)) return;
    if (inp) inp.value = '';
    var s = mySec(), st = secState(), log = document.getElementById('secLog');
    if (!s || !log) return;
    if (/^지시\s*[:：]/.test(q)) {
      var instruction = q.replace(/^지시\s*[:：]\s*/, '').trim();
      if (!instruction) { hqToast('지시: 뒤에 남길 내용을 적어 주세요.', 'warn'); return; }
      if (!st.up.order) {
        paintPbLogInto(log, q, '지시를 목록에 남기려면 지시 수행 기능을 먼저 열어 주세요.', false, null, false);
        return;
      }
      st.orders = (st.orders || []).concat([{ txt: instruction, done: 0, d: ck4Today() }]).slice(-6);
      shopSave();
      paintPbLogInto(log, q, '✅ 지시 목록에 추가했어요: ' + esc(instruction), false, null, false);
      try { paintSecRoom(); } catch (e) {}
      return;
    }
    if (secScoutRecommendation(q)) return;
    paintPbLogInto(log, q, '<span class="tk-dots"><i></i><i></i><i></i></span><em>' + esc(s ? s.nm : '비서') + '가 처리 중입니다…</em>', true);
    var replyVersion = HQ_STAFF_REPLY_VERSION.get(log);
    var ctx = '비서 성격: ' + (s ? s.pers : '') + ' · 능력: ' + (s ? s.abil : '') + ' · 취향: ' + (s ? s.taste : '')
      + ' · 회사 ' + (SHOP.company || '미창업') + ' · 팀 ' + crewPeople().length + '명 · 총순자산 ' + hqSigned(hqTotalNet())
      + ' · 은행 예금 ' + hqGold(bank().dep) + ' 대출 ' + hqGold(bank().loan) + ' · 보험 ' + (insAct().length ? insAct().length + '건' : '없음');
    var p = new Promise(function (resolve) {
      if (!HQ_AI_OK || typeof fetch !== 'function') { resolve(null); return; }
      var ctl = (typeof AbortController === 'function') ? new AbortController() : null;
      var timer = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e) {} }, 11000) : null;
      var done = function (v) { if (timer) clearTimeout(timer); resolve(v || null); };
      try {
        fetch(hqAIUrl(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'apikey': SB_KEY, 'Authorization': 'Bearer ' + SB_KEY },
          body: JSON.stringify({ mode: 'negotiate', kind: 'consult', actionType: 'chat',
            crewName: (s ? s.nm + ' · ' + s.role : '전담 비서'), crewSkill: (s ? s.abil : '비서'),
            rank: '비서', lv: 10, loyal: Math.round(pbRel()), pnl: 0, curSalary: 0, newSalary: 0,
            companyName: SHOP.company || '', decision: null, context: ctx, message: q }),
          signal: ctl ? ctl.signal : undefined
        }).then(function (r) { if (!r.ok) throw new Error('x'); return r.json(); })
          .then(function (d) {
            var t = d && typeof d.reply === 'string' ? d.reply.replace(/\s+/g, ' ').trim() : '';
            done(t ? t.slice(0, 600) : null);
          }).catch(function () { done(null); });
      } catch (e) { done(null); }
    });
    p.then(function (txt) {
      if (document.getElementById('secLog') !== log || HQ_STAFF_REPLY_VERSION.get(log) !== replyVersion) return;
      var ans = txt ? esc(txt) : '지금은 답변 연결이 원활하지 않아요. 이 대화는 저장하지 않았어요.';
      paintPbLogInto(log, q, ans, false);
      try { paintSecRoom(); } catch (e) {}
    });
  }
  function secRoomList() {                        /* 비서실 인테리어 소품 */
    var o = ck4Obj('room'); o.sec = o.sec || {};
    return ROOM_SEC.filter(function (f) { return o.sec[f.k]; });
  }

  /* ══ ⑥ 🎯 최고경력 전략 고문 16명 ════════════════════════════════════════ */
    var ADV;
  function advInfo(id) { for (var i = 0; i < ADV.length; i++) if (ADV[i].id === id) return ADV[i]; return null; }
  function advState() {
    var o = ck4Obj('adv');
    ck4Arr(o, 'list');
    if (!o.rel || typeof o.rel !== 'object') o.rel = {};
    if (!o.loyals || typeof o.loyals !== 'object') o.loyals = {};   /* ❤️ 12차 — 고문별 충성심 */
    o.list = o.list.filter(function (id) { return !!advInfo(id); }).slice(0, 6);
    return o;
  }

  /* ══ ❤️ 12차 (2026-11-29) — 💼 전담 비서 · 🎯 전략 고문에게도 AI 팀원과 **같은 충성심 %** ══
     · 고용/영입 시 75% 에서 시작 · 0~100% · **40% 이하 = 🔥 이직 유력**
     · 저장: 비서 secState().loyal / 고문 advState().loyals[id] (각자 따로)
     · 상승: 🎁 선물(일반 +6 · 취향 일치 +15) · 격려(비서·고문 각각 하루 1회 +5%p) · 성과금(금액에 비례) · 높은 대우
     · 하락: 회사 실적 연속 부진(-2%/일) · 일일 급여 미지급·부채 구간(-2%/일) · 낮은 대우(단칸방 -1%/일)
     · 스카우트 창은 hq_wallets.crew_stats 의 _sec / _adv 를 그대로 읽는다 — 공개 전 구데이터는 65~75% 로 보인다 */
    var STAFF_LOY0, STAFF_LOY_FIRE;
  function staffLoyClamp(v) { return Math.max(0, Math.min(100, Math.round(hqNum(v)))); }
  function secLoyal() {
    var st = secState();
    if (!st.emp) return 0;
    return staffLoyClamp(st.loyal == null ? STAFF_LOY0 : st.loyal);
  }
  function setSecLoyal(d) {
    var st = secState();
    if (!st.emp) return 0;
    st.loyal = staffLoyClamp((st.loyal == null ? STAFF_LOY0 : st.loyal) + hqNum(d));
    shopSave();
    try { if (typeof lbPush === 'function') lbPush(false); } catch (e) {}
    return st.loyal;
  }
  function advLoyal(id) {
    var o = advState();
    var v = (o.loyals || {})[id];
    return staffLoyClamp(v == null ? STAFF_LOY0 : v);
  }
  function setAdvLoyal(id, d) {
    var o = advState();
    if (!advInfo(id)) return 0;
    o.loyals = o.loyals || {};
    o.loyals[id] = staffLoyClamp(advLoyal(id) + hqNum(d));
    shopSave();
    try { if (typeof lbPush === 'function') lbPush(false); } catch (e) {}
    return o.loyals[id];
  }
  function staffLoyFire(v) { return hqNum(v) <= STAFF_LOY_FIRE; }
  /* 스카우트 연동 — 충성심이 낮을수록 이적료 배율은 내려가고 성사 확률은 올라간다
     · 배율: 75% 기준값(비서 1.5 · 고문 1.3)에서 10%p 낮아질 때마다 −0.08, 높아지면 +0.08 (0.9~1.8)
     · 확률: 기본 40% + 배율 프리미엄 + (75 − 충성)/200 · 충성 85% 이상은 −25%p (잔류) */
  function staffScoutFeeMul(base, loy) {
    var d = (STAFF_LOY0 - hqNum(loy)) / 10;
    return Math.max(0.9, Math.min(1.8, Math.round((hqNum(base) + d * 0.08) * 100) / 100));
  }
  function staffScoutChance(mul, loy, bonus) {
    var c = 0.40 + 0.35 * Math.max(0, hqNum(mul) - 1) + (STAFF_LOY0 - hqNum(loy)) / 200 + hqNum(bonus);
    if (hqNum(loy) >= 85) c -= 0.25;
    return Math.max(0.05, Math.min(0.98, c));
  }
  function staffLoyClass(v) { return staffLoyFire(v) ? 'hot' : (hqNum(v) < 60 ? 'mid' : 'cool'); }
  /* 이름 해시로 만드는 공개 전 기본값 — 같은 회사·같은 사람은 항상 같은 값(65~75%) */
  function staffLoySeed(s, lo, hi) {
    var h = 0, str = String(s || '');
    lo = (lo == null) ? 65 : lo; hi = (hi == null) ? 75 : hi;
    for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 100000;
    return lo + (h % (hi - lo + 1));
  }
  /* 남의 회사 행(r)에서 비서·고문 충성심 — 서버 공개값(_sec/_adv) 우선, 없으면 65~75% */
  function pubSecLoyal(r, sec) {
    var cs = (r && r.crew_stats) || null;
    if (cs && cs._sec && cs._sec.loyal != null) return staffLoyClamp(cs._sec.loyal);
    return staffLoySeed(((r && r.name) || '') + '|sec|' + (sec ? sec.id : ''));
  }
  function pubAdvLoyal(r, a) {
    var cs = (r && r.crew_stats) || null;
    var x = cs && cs._adv && a ? cs._adv[a.id] : null;
    if (x && x.loyal != null) return staffLoyClamp(x.loyal);
    return staffLoySeed(((r && r.name) || '') + '|adv|' + (a ? a.id : ''));
  }
  /* ❤️ 게이지 한 벌 — 비서실·전략실·스카우트·상세 팝업이 모두 이 함수를 쓴다 */
  function loyBarHTML(v, o) {
    o = o || {};
    var loy = staffLoyClamp(v);
    var fire = staffLoyFire(loy) ? '<span class="loy-fire">🔥 이직 유력</span>' : '';
    return '<div class="loy-bar ' + staffLoyClass(loy) + (o.cls ? ' ' + o.cls : '') + '">'
      + '<b>' + (o.label || '❤️ 충성심') + ' <em>' + loy + '%</em>' + fire + '</b>'
      + '<span class="loy-g"><i style="width:' + Math.max(2, Math.min(100, loy)) + '%"></i></span>'
      + (o.note ? '<span>' + o.note + '</span>' : '')
      + '</div>';
  }
  /* 🧡 즉시 관리 — 선물 · 격려 · 성과금 (비서실·전략실 카드 아래) */
  function staffCareDone(log, key, today) {
    var rec = (log.care || {})[key];
    return !!(rec && rec.d === today && (rec.done === true || hqNum(rec.n) >= hqEncouragePoints()));
  }
  function loyalManageHTML(kind, id, tastes) {
    var sec = (kind === 'sec');
    var nm = sec ? (mySec() ? mySec().nm : '') : (advInfo(id) ? advInfo(id).nm : '');
    if (!nm) return '';
    var today = quizToday(), log = sec ? secState() : advState();
    var done = staffCareDone(log, kind + ':' + (sec ? 'me' : id), today);
    var careLabel = done ? '💐 격려 · 오늘 완료' : '💐 격려 +' + hqEncouragePoints() + '%p';
    return '<div class="loy-mg">'
      + '<button type="button" data-gift-open="' + kind + ':' + esc(nm) + ':' + esc(tastes || '') + '">🎁 선물 (충성 +6 · 취향 +15)</button>'
      + '<button type="button" data-loyal-care="' + kind + '" data-loyal-id="' + (sec ? '' : esc(id)) + '"' + (done ? ' disabled' : '') + '>' + careLabel + '</button>'
      + '<input type="number" min="10" step="10" inputmode="numeric" placeholder="성과금 G" data-loyal-pay-in="' + kind + '" aria-label="' + esc(nm) + ' 성과금 금액">'
      + '<button type="button" data-loyal-pay="' + kind + '" data-loyal-id="' + (sec ? '' : esc(id)) + '">💰 성과금</button>'
      + '</div>';
  }
  /* 💐 격려 — 대화와 별개로 사람당 하루 1회. */
  function staffCare(kind, id) {
    var today = quizToday(), sec = (kind === 'sec');
    if (sec ? !mySec() : (kind !== 'adv' || advState().list.indexOf(id) < 0)) return null;
    var log = sec ? secState() : advState();
    var key = kind + ':' + (sec ? 'me' : id);
    if (staffCareDone(log, key, today)) return null;
    log.care = (log.care && typeof log.care === 'object') ? log.care : {};
    var before = sec ? secLoyal() : advLoyal(id);
    log.care[key] = { d: today, n: hqEncouragePoints(), done: true };
    var after = sec ? setSecLoyal(hqEncouragePoints()) : setAdvLoyal(id, hqEncouragePoints());
    return after - before;
  }
  /* 💰 성과금 — 금액에 비례해 충성심 상승 (팀원과 같은 루트 곡선) */
  function staffPayBonus(kind, id, amount) {
    var sec = (kind === 'sec');
    var nm = sec ? (mySec() ? mySec().nm : '') : (advInfo(id) ? advInfo(id).nm : '');
    if (!nm) return 0;
    var a = Math.round(hqNum(amount));
    if (!(a > 0)) { hqToast('💰 성과금 금액을 입력해 주세요', 'warn'); return 0; }
    var cost = adminMode() ? 0 : a;
    if (cost > shopBalance() + 1e-9) {
      hqToast('💰 잔액이 부족합니다 — 필요 ' + hqGold(cost) + ' · 보유 ' + hqGold(shopBalance()), 'warn');
      return 0;
    }
    SHOP.spent = ck4Round(hqNum(SHOP.spent) + cost);
    var gain = bonusLoyalty(a);
    var now = sec ? setSecLoyal(gain) : setAdvLoyal(id, gain);
    shopSave();
    try { if (typeof lbPush === 'function') lbPush(false); } catch (e) {}
    try { if (sec) paintSecRoom(); else paintAdvRoom(); } catch (e) {}
    hqToast('💰 ' + nm + '에게 성과금 ' + hqGold(cost) + ' — 충성심 +' + gain + '% → ' + now + '%', 'ok');
    return cost;
  }
  /* 하루 1회 — 회사 실적·급여·대우로 비서·고문 충성심이 오르내린다 */
  function staffLoyalTick() {
    var st = secState(), a = advState(), today = quizToday();
    if (!st.emp && !(a.list || []).length) return 0;
    if ((SHOP.staffLoyalDay || st.lDay) === today) return 0;
    st.lDay = SHOP.staffLoyalDay = today;
    var day = hqNum(crewDaily());                       /* 오늘 팀 운용 손익 */
    SHOP.staffLoyalBadDays = (day < 0) ? hqNum(SHOP.staffLoyalBadDays == null ? st.badDays : SHOP.staffLoyalBadDays) + 1 : 0;
    st.badDays = SHOP.staffLoyalBadDays;
    var b = bank(), pay = crewPayToday();
    var d = 0, why = [];
    if (st.badDays >= 2) { d -= 2; why.push('실적 연속 부진'); }
    if (b.loan > 0 && shopBalance() < pay) { d -= 2; why.push('급여 미지급·부채'); }
    var g = myOfficeGrade();
    if (g >= 5) { d += 2; why.push('높은 대우'); }
    else if (g >= 3) { d += 1; }
    else if (g <= 1) { d -= 1; why.push('단칸방'); }
    if (st.emp) setSecLoyal(d);
    (a.list || []).forEach(function (id) { setAdvLoyal(id, d); });
    shopSave();
    return d;
  }
  // One pool per office: keep the former combined headcount, not separate category slots.
  var ADVISOR_TOTAL_CAP = Object.freeze({ default: 2, garage: 2, wall: 2, sky: 3, cyber: 4, salon: 6 });
  function advHireLimit(office) {
    var key = office == null ? String(SHOP.office || 'default') : String(office);
    return Object.prototype.hasOwnProperty.call(ADVISOR_TOTAL_CAP, key) ? ADVISOR_TOTAL_CAP[key] : ADVISOR_TOTAL_CAP.default;
  }
  function advCap() { return advHireLimit(); }
  function advHired() { return advState().list.map(advInfo).filter(Boolean); }
  /* 🎯 그 회사의 전략 고문 — '실제로 영입한' 고문만 (2026-12-01 회장님 지시 #35719)
     · 내 회사 → advHired() · 서버 공개값(_adv) · AI 시드/시뮬 원장(adv) · 실제 유저 미영입 → [] */
  function advOfCompany(nm) {
    var n = String(nm == null ? '' : nm);
    if (!n) return [];
    try { if (n === lbName()) return advHired(); } catch (e) {}
    var out = [], seen = {};
    var pub = csPubOf(n)._adv;
    if (pub && typeof pub === 'object') {
      Object.keys(pub).forEach(function (id) {
        var a = null; try { a = advInfo(id); } catch (e) {}
        if (a && !seen[a.id]) { seen[a.id] = 1; out.push(a); }
      });
    }
    if (out.length) return out;
    var rec = simRecOfName(n);
    if (rec) {
      (rec.adv || []).forEach(function (t) {
        var a = advByLabel(t);
        if (a && !seen[a.id]) { seen[a.id] = 1; out.push(a); }
      });
    }
    return out;
  }
    var ADV_IMG;
  /* 🌟 5차 — 스페셜(SS)은 sp-adv/sp-sec 실사 누끼를 쓴다 (id 'sp1' → sp-adv-1-…webp) */
  function isSpId(id) { return /^sp/.test(String(id || '')); }
  function isUsAdvId(id) { return /^us-adv-/.test(String(id || '')); }
  function advFace(id) {
    if (isUsAdvId(id)) return './assets/us-adv/' + String(id) + '-512.webp';      /* 🔴 US 고문 전용 실사 */
    if (isSpId(id)) return CK5_IMG.adv + 'sp-adv-' + String(id).slice(2) + '-512.webp';
    return ADV_IMG + 'adv-' + id + '-512.webp';
  }
  function advFull(id) {
    if (isUsAdvId(id)) return './assets/us-adv/' + String(id) + '-full-transparent.webp';
    if (isSpId(id)) return CK5_IMG.adv + 'sp-adv-' + String(id).slice(2) + '-full-transparent.webp';
    return ADV_IMG + 'adv-' + id + '-full-transparent.webp';
  }
  function advQuotaText() { return advHired().length + '/' + advHireLimit() + '명'; }
  function advGradeLocked(a) { return isUSgrade(a) && !usUnlock(); }
  function advHireSpace(a) { return !!a && advHired().length < advHireLimit(); }
  function advHire(id, conf) {
    var a = advInfo(id);
    if (!a) return;
    if (advGradeLocked(a)) { hqToast('🔴 US급 전략 고문은 ' + spUnlockText() + ' (회사 설립 후)', 'warn'); return; }
    if (!hqCan('adv')) { hqToast('🎯 회사를 설립한 대표만 전략 고문을 영입할 수 있습니다', 'warn'); return; }
    if (advState().list.indexOf(id) >= 0) { hqToast('🎯 이미 모신 고문입니다', 'warn'); return; }
    if (!advHireSpace(a)) {
      hqToast('🔒 정원 가득 · ' + advQuotaText(), 'warn');
      return;
    }
    var cost = adminMode() ? 0 : a.price, bal = shopBalance();
    if (!conf) {
      ckConfirm('🎯 <b>' + a.nm + '</b> (' + a.role + ') 님을 전략 고문으로 영입하시겠습니까?<br>'
        + gradeBadge(advGrade(a)) + ' 영입가 <b>' + hqGold(cost) + '</b> · 주력 ' + a.field + ' · 고유 버프 ' + advBuffText(a)
        + '<br>성격 ' + a.pers + ' · 취향 ' + a.taste + '<br><em>고문 정원 ' + advQuotaText() + '</em>',
        function () { advHire(id, true); }, { ok: '영입' });
      return;
    }
    if (!adminMode() && cost > bal + 1e-9) { hqToast('잔액이 부족합니다 — ' + hqGold(cost), 'warn'); return; }
    if (!adminMode()) SHOP.spent = ck4Round(hqNum(SHOP.spent) + cost);
    advState().list.push(id);
    advState().loyals[id] = STAFF_LOY0;           /* ❤️ 12차 — 새 고문은 충성심 75% 에서 출발 */
    shopSave();
    try { if (typeof paintMeetHireSummary === "function") paintMeetHireSummary(); } catch (e) {}
    try { paintShop(); } catch (e) {}
    try { paintAdvRoom(); } catch (e) {}
    try { paintOfficeTeam(); } catch (e) {}
    try { if (typeof lbPush === 'function') lbPush(true); } catch (e) {}
    hqToast('🎯 ' + a.nm + ' 고문 영입 — ' + hqGold(cost) + ' · 🎯 전략실에서 자문을 받으세요', 'ok');
  }
  function secBuffText(s) {                     /* 비서 고유 버프 — SS도 '복리'가 아닌 '수익'으로 표시 */
    if (!s || !s.buff) return '';
    var out = [];
    if (s.buff.profit) out.push('수익 +' + s.buff.profit + '%');
    if (s.buff.loyal) out.push('충성 +' + s.buff.loyal + '%');
    return out.join(' · ');
  }
  function advBuffText(a) {
    var out = [];
    if (a.buff.profit) out.push(((a.grade === 'SS' || a.grade === 'US') ? '복리 ' : '수익 ') + '+' + a.buff.profit + '%');
    if (a.buff.def) out.push('방어 +' + a.buff.def + '%');
    if (a.buff.loyal) out.push('충성 +' + a.buff.loyal + '%');
    return out.join(' · ');
  }
  function advFire(id) {
    var a = advInfo(id);
    if (!a) return;
    ckConfirm('🎯 <b>' + a.nm + '</b> 고문과의 계약을 종료할까요?<br>고유 버프가 사라집니다.', function () {
      var o = advState();
      o.list = o.list.filter(function (x) { return x !== id; });
      shopSave();
      try { if (typeof paintMeetHireSummary === "function") paintMeetHireSummary(); } catch (e) {}
      try { paintAdvRoom(); } catch (e) {}
      try { paintShop(); } catch (e) {}
      /* 🎯 2026-12-02 — 고문이 없어도 전략실은 **빈 방 + 영입 목록**으로 남는다 */
      try { paintAdvRoom(); } catch (e2) {}
      hqToast('🎯 ' + a.nm + ' 고문 계약 종료 — 전략실에서 바로 새 고문을 영입할 수 있습니다', 'warn');
    }, { ok: '계약 종료', warn: true });
  }
  function advBuffProfit() {
    var v = 0;
    advHired().forEach(function (a) { if (a.buff.profit) v += a.buff.profit; });
    ROOM_ADV.forEach(function (f) { if (advRoomHave(f.k) && f.profit) v += f.profit; });
    SEC_UP.forEach(function () {});
    return Math.round(v * 10) / 10;
  }
  function advBuffLoyal() {
    var v = 0;
    advHired().forEach(function (a) { if (a.buff.loyal) v += a.buff.loyal; });
    return v;
  }
  function advRoomHave(k) { var o = ck4Obj('room'); o.adv = o.adv || {}; return !!o.adv[k]; }
  function advSeat(idx) {                        /* 1명=중앙 / 2명=좌·우 / 3명=좌·중·우 */
    var n = advHired().length;
    var xs = n <= 1 ? [50] : (n === 2 ? [31, 69] : [22, 50, 78]);
    return xs[idx] == null ? 50 : xs[idx];
  }
    var advSel;
    /* 👥 2026-12-02 회장님 지시 — 전략실에 AI 팀원을 합석시킬지 (기본 OFF = 대표+고문) */
    var ADV_JOIN;
    var ADV_JOIN_PERSON = null;
  function advJoinOn() { return !!ADV_JOIN; }
  function advJoinToggle() {
    ADV_JOIN = !ADV_JOIN;
    ADV_JOIN_PERSON = null;
    try { paintAdvRoom(); } catch (e) {}
    try { hqToast(ADV_JOIN ? '👥 팀원 한 명이 무작위로 합석합니다' : '👤 대표와 고문만 남았습니다', 'ok'); } catch (e2) {}
  }
  function advJoinFigsHTML() {
    if (!advJoinOn()) return '';
    var crew = [];
    try {
      crew = crewPeople().map(function (p) {
        var nm = personName(p), src = typeof vrCrewFigure === 'function' ? vrCrewFigure(nm) : '';
        return { key: p.id || nm, name: nm, src: src };
      }).filter(function (p) { return !!p.src; });
    } catch (e) { crew = []; }
    if (!crew.length) { ADV_JOIN_PERSON = null; return ''; }
    var pick = crew.find(function (p) { return p.key === ADV_JOIN_PERSON; });
    if (!pick) {
      pick = crew[Math.floor(Math.random() * crew.length)];
      ADV_JOIN_PERSON = pick.key;
    }
    return '<span class="adv-fig crew" title="' + escAttr(pick.name + ' · AI 팀원') + '"><img alt="'
      + escAttr(pick.name + ' · AI 팀원') + '" src="' + escAttr(pick.src) + '">'
      + '<span class="ct-plate adv-nameplate" aria-hidden="true"><i>AI팀원</i></span></span>';
  }
  function paintAdvRoom() {
    var host = document.querySelector('[data-adv-room]');
    if (!host) return;
    var list = advHired();
    if (!list.length) {
      /* 🎯 고문이 없어도 방은 열린다 — **이 방 안 영입 목록** (2026-12-02 상점은 카탈로그만) */
      host.innerHTML =
        '<div class="advroom-bg" style="background-image:url(\'' + ADV_IMG + 'adv-room-bg.webp\')">'
        + '<div class="adv-stage">' + ctMeSlot({ mezoom: 'adv' }) + '</div></div>'
        + '<div class="ct-empty-note">'
        + '<b>🎯 아직 전략 고문이 없습니다</b>'
        + '<span>아래 최고경력 전략 고문 중에서 영입하면 이 방에서 자문·인사 제의를 받습니다.</span></div>'
        + '<div class="hq-sec" id="advHireIn">👥 전략 고문 영입 <em>🎯 전략실에서 바로 영입 — 사무실 정원별</em></div>'
        + '<div data-adv-shop-room></div>';
      var t0 = document.getElementById('advSub'); if (t0) t0.textContent = '전략 고문 · 미영입';
      try { paintAdvShop(); } catch (e0) {}
      return;
    }
    if (advSel >= list.length) advSel = 0;
    var figs = list.map(function (a, i) {
      /* 🧍 2026-11-30 회장님 지시 "캐릭터 끼리는 안겹치게" — 좌표(left%)로 겹쳐 세우지 않고
         무대 오른쪽을 고문 수만큼 **균등한 flex 칸**으로 나눠 한 칸에 한 명씩 세운다(칸이 겹치지 않으니 인물도 안 겹친다). */
      return '<button type="button" class="adv-fig' + (i === advSel ? ' on' : '') + '" data-adv-fig="' + i + '"'
        + ' title="' + esc(a.nm + ' · ' + a.role) + '" aria-label="' + esc(a.nm + ' · ' + a.role + ' 선택') + '">'
        + '<img alt="" src="' + advFull(a.id) + '">'
        + '<span class="ct-plate adv-nameplate" aria-hidden="true"><b>' + esc(a.nm) + '</b><i>고문</i></span></button>';
    }).join('');
    var joinedFigs = advJoinFigsHTML();
    var advCols = 1 + list.length + ((joinedFigs.match(/class="adv-fig crew"/g) || []).length);
    figs += joinedFigs;
    /* 🖼️ 15차 — 이름·등급은 배경 위가 아니라 배경 아래 카드에서 보여 준다(인물끼리 겹치지 않게) */
    var picks = list.map(function (a, i) {
      return '<button type="button" class="adv-card' + (i === advSel ? ' on' : '') + '" data-adv-fig="' + i + '"'
        + ' aria-pressed="' + (i === advSel ? 'true' : 'false') + '">'
        + '<b>' + esc(a.nm) + ' ' + gradeBadge(advGrade(a)) + '</b>'
        + '<i>' + esc(a.role) + '</i></button>';
    }).join('');
    var a = list[advSel];
    var oldLog = host.querySelector('#advLog');
    var keepChat = oldLog && oldLog.getAttribute('data-adv-log-for') === String(a.id);
    var oldInput = keepChat ? host.querySelector('#advQIn') : null;
    var hadFocus = oldInput && document.activeElement === oldInput;
    var rel = hqNum(advState().rel[a.nm]);
    var fur = ROOM_ADV.filter(function (f) { return advRoomHave(f.k); }).map(function (f) { return '<span>' + f.em + ' ' + f.nm + '</span>'; }).join('');
    host.innerHTML =
      /* 🧍🧍 2026-11-30 회장님 지시 "같이 세우자" — 왼쪽 대표(내 캐릭터) · 오른쪽 선택된 전략 고문 */
      '<div class="advroom-bg" style="background-image:url(\'' + ADV_IMG + 'adv-room-bg.webp\')"><div class="adv-stage'
      + (advCols >= 4 ? ' adv-stage-group' : '') + '" style="--adv-cols:' + advCols + '">'
      + ctMeSlot({ mezoom: 'adv', extra: 'ct-adv-me' })
      + '<div class="adv-stage-side" data-dense="' + ((advCols >= 4) ? '1' : '0') + '">' + figs + '</div></div></div>'
      + '<div class="adv-pick">' + picks + '</div>'
      + '<div class="secroom-plate"><b>' + esc(a.nm) + ' ' + gradeBadge(advGrade(a)) + '</b><span>' + esc(a.role) + ' · ' + esc(a.field) + ' · ' + esc(a.pers) + '</span>'
      + '<p>고유 버프 ' + esc(advBuffText(a)) + ' · 친분도 ' + Math.round(rel) + '/100 · ❤️ 충성심 ' + advLoyal(a.id) + '% ' + loyalWord(advLoyal(a.id)) + (staffLoyFire(advLoyal(a.id)) ? ' · 🔥 이직 유력' : '') + ' · 취향 ' + esc(a.taste) + '</p></div>'
      + '<div class="hq-sec">💬 ' + esc(a.nm) + ' 고문과 대화</div>'
      + '<div class="pb-ask"><input type="text" id="advQIn" maxlength="120" autocomplete="off" placeholder="전략·인사·리스크 무엇이든 자문을 구하세요" aria-label="전략 고문 자문">'
      + '<button type="button" data-adv-send="1">보내기</button></div>'
      + '<div class="pb-q" data-adv-qs></div>'
      + '<div class="pb-log" id="advLog" data-adv-log-for="' + escAttr(a.id) + '"></div>'
      + loyBarHTML(advLoyal(a.id), { label: '❤️ 충성심', note: '선물·격려·성과금으로 관리' })
      + loyalManageHTML('adv', a.id, a.taste)
      + '<div class="quote-b"><button type="button" class="alt" data-ck5zoom="adv:' + a.id + '">🔍 전신 · 상세</button>'
      + '<button type="button" class="alt" data-gift-open="adv:' + esc(a.nm) + ':' + esc(a.taste) + '">🎁 선물</button>'
      + '<button type="button" class="alt" data-fit-open="advroom:' + (ROOM_ADV[0] ? ROOM_ADV[0].k : '') + '">🪴 소품 미리보기</button>'
      + '<button type="button" class="ghost" data-adv-fire="' + a.id + '">계약 종료</button>'
      + (list.length >= advHireLimit() ? '<button type="button" class="ghost" disabled>🔒 고문 정원 (' + list.length + '/' + advHireLimit() + ')</button>'
        : '<button type="button" class="ghost" data-room-scroll="advHireIn">＋ 고문 더 영입 (' + list.length + '/' + advHireLimit() + ')</button>')
      /* 👥 팀원 합석 토글 — 기본 OFF(대표+고문), 켜면 AI 팀원이 무대에 함께 선다 */
      + '<button type="button" class="ghost adv-join-b' + (advJoinOn() ? ' on' : '') + '" data-adv-join="1" aria-pressed="' + (advJoinOn() ? 'true' : 'false') + '">👥 팀원 합석 ' + (advJoinOn() ? 'ON' : 'OFF') + '</button></div>'
      /* 👥 전략 고문 영입도 **이 방 안**에서 (상점은 카탈로그만) */
      + '<div class="hq-sec" id="advHireIn">👥 전략 고문 영입 <em>이 방에서 바로 영입 — 사무실 정원별</em></div>'
      + '<div data-adv-shop-room></div>'
      /* 🪴 2026-12-01 회장님 지시 #35763·#35774 — 전략실 소품은 일반 상점이 아니라 **이 방 안에서만** 산다 */
      + '<div class="hq-sec" id="advShopIn">🛍️ 전략실 상점 <em>전략실 인테리어 4종 — 이 방에서 바로 구매·배치</em></div>'
      + (fur ? '<div class="roomfurn-strip">' + fur + '</div>' : '')
      + '<div class="furn-zone-h">🪴 전략실 인테리어 <em>고문 수익·충성 버프 · 계약 종료 후에도 남습니다</em></div>'
      + '<div data-furn-zone="adv" class="furn-grid"></div>'
      + '<div class="hq-sec">🧑‍💼 인사 제의 <em>승진 조건·충성도·영입 정원 확인</em></div>'
      + hrProposalHTML();
    var qs = host.querySelector('[data-adv-qs]');
    if (qs) qs.innerHTML = [['team', '👥 팀 구성·자동배치'], ['risk', '🛡️ 리스크 점검'], ['hire', '🎯 고문 추가 영입 의견'], ['hr', '🧑‍💼 인사 제안']]
      .map(function (q) { return '<button type="button" data-adv-ask="' + q[0] + '">' + q[1] + '</button>'; }).join('');
    try { paintRoomFurn(); } catch (e6) {}          /* 🪴 전략실 소품 구매 카드 */
    try { paintAdvShop(); } catch (e7) {}           /* 👥 방 안 고문 영입 그리드 */
    var newLog = host.querySelector('#advLog');
    if (keepChat && newLog) {
      /* 대기 중인 답변과 초안은 같은 고문 화면을 다시 그릴 때만 보존한다. */
      newLog.parentNode.replaceChild(oldLog, newLog);
      var newInput = host.querySelector('#advQIn');
      if (oldInput && newInput) {
        newInput.parentNode.replaceChild(oldInput, newInput);
        if (hadFocus) {
          try { oldInput.focus({ preventScroll: true }); } catch (e8) {}
        }
      }
    } else {
      paintPbLogInto(newLog, '', '<b>' + esc(a.nm) + ' ' + esc(a.role) + '</b>입니다. ' + esc(advLine(a)));
    }
    var t = document.getElementById('advSub'); if (t) t.textContent = list.length + '명 재임 · ' + a.nm + ' · 정원 ' + advHireLimit() + '명';
    var tt = document.getElementById('advTitle'); if (tt) tt.textContent = '전략실';
  }
  function advLine(a) {
    var ppl = crewPeople();
    if (!ppl.length) return '아직 팀이 없습니다 — 한 명부터 채용하고 부서를 나눠 보시죠.';
    var low = ppl.filter(function (p) { return Math.round(personLoyal(p)) < 50; });
    if (low.length) return '충성도 50% 미만이 ' + low.length + '명입니다. 방치하면 이적당합니다 — 성과금·격려·부서 배치를 권합니다.';
    return '팀 ' + ppl.length + '명 · 하루 손익 ' + hqSigned(crewDaily()) + '. 제 자문은 아래 카드에서 바로 실행할 수 있습니다.';
  }
  function advAnswer(q) {
    var ppl = crewPeople();
    var rows = ppl.map(function (p) {
      return '· ' + personName(p) + ' (' + personRank(p) + ' · Lv.' + personLv(p) + ' · 충성 ' + Math.round(personLoyal(p)) + '% · 누적 ' + hqSigned(hqNum(p.pnl)) + ')';
    });
    if (q === 'team') return '👥 <b>팀 진단</b><br>' + (rows.length ? rows.join('<br>') : '팀원 없음')
      + '<br><b>요약</b> — 팀 ' + ppl.length + '명 · 하루 손익 ' + hqSigned(crewDaily()) + ' · 평균 충성 '
      + (ppl.length ? Math.round(ppl.reduce(function (s, p) { return s + personLoyal(p); }, 0) / ppl.length) : 0) + '%';
    if (q === 'risk') return '🛡️ <b>리스크 점검</b><br>· 총순자산 ' + hqSigned(hqTotalNet()) + ' (파산 기준 ' + hqGold(BANK_RUIN) + ')'
      + '<br>· 대출 ' + hqGold(bank().loan) + ' · 하루 이자 ' + hqGold(ck4Round(bank().loan * bankLoanRateNow()))
      + '<br>· 보험 ' + (insAct().length ? insAct().length + '건 진행' : '없음 — 은행 VIP 상담실의 PB 견적을 권합니다')
      + '<br>· 고문 버프 수익 +' + advBuffProfit() + '%';
    if (q === 'hire') {
      var hired = advHired().length, limit = advHireLimit();
      var open = '🎯 <b>고문 영입 의견</b><br>현재 ' + hired + '/' + limit + '명 · ';
      if (hired >= limit) return open + '정원이 찼습니다. 지금은 추가 영입할 수 없습니다.';
      var available = ADV.filter(function (a) {
        return advState().list.indexOf(a.id) < 0 && advHireSpace(a) && !advGradeLocked(a);
      });
      return open + (available.length
        ? '현재 영입 가능한 고문: ' + available.slice(0, 3).map(function(a){ return esc(a.nm) + ' (' + esc(a.field) + ')'; }).join(' · ')
        : '정원은 남았지만 현재 조건을 충족한 후보가 없습니다.');
    }
    return '🧑‍💼 <b>인사 제안</b><br>' + hrProposalText();
  }
  function hrProposalText() {
    var ppl = crewPeople();
    if (!ppl.length) return '팀원이 없습니다 — 채용부터 시작하세요.';
    var low = ppl.slice().sort(function (a, b) { return personLoyal(a) - personLoyal(b); })[0];
    var promotions = ppl.map(advTeamPromotionCandidate).filter(Boolean);
    var out = [];
    if (low && Math.round(personLoyal(low)) < 55) out.push('충성 ' + Math.round(personLoyal(low)) + '% — ' + personName(low) + ' 님은 격려·성과금으로 붙잡거나, 정원을 비우려면 해고를 권합니다.');
    promotions.forEach(function (r) {
      out.push(personName(r.p) + ' · Lv.' + r.lv + ' — ' + r.from + ' → ' + r.to + ' 승진 가능');
    });
    if (advHired().length < advHireLimit()) out.push('전략 고문 정원 여유 ' + (advHireLimit() - advHired().length) + '명 — 리스크·테크 고문 영입을 권합니다.');
    if (!out.length) out.push('팀 상태가 안정적입니다 — 부서 배치를 다듬고 고문 자문을 받아 보세요.');
    return out.map(function (s) { return '· ' + esc(s); }).join('<br>');
  }
  function hrProposalHTML() {
    var ppl = crewPeople();
    if (!ppl.length) return '<div class="hr-c"><h4>🧑‍💼 인사 제의</h4><ul><li>팀원이 없습니다 — 상점에서 채용하면 여기에 제안이 뜹니다.</li></ul></div>';
    var low = ppl.slice().sort(function (a, b) { return personLoyal(a) - personLoyal(b); })[0];
    var promotion = ppl.map(advTeamPromotionCandidate).filter(Boolean)[0];
    var items = [], acts = [];
    if (low && Math.round(personLoyal(low)) < 60) {
      items.push('충성 ' + Math.round(personLoyal(low)) + '% — ' + esc(personName(low)) + ' 님: 성과금 200 G 또는 해고(정원 비우기)');
      acts.push('<button type="button" data-hr-pay="' + low.id + '">💰 성과금 200 G 지급</button>');
      acts.push('<button type="button" class="rs-fire" data-hr-fire="' + low.id + '">🗑️ 해고 (정원 비우기)</button>');
    }
    if (promotion) {
      items.push('승진 추천 — ' + esc(personName(promotion.p)) + ' · Lv.' + promotion.lv + ' · ' + esc(promotion.from) + ' → ' + esc(promotion.to));
      acts.push('<button type="button" data-hr-promote="' + escAttr(promotion.p.id) + '">⬆️ 승진 승인</button>');
    }
    if (advHired().length < advHireLimit()) {
      var pick = ADV.filter(function (a) {
        return advState().list.indexOf(a.id) < 0 && advHireSpace(a) && !advGradeLocked(a);
      })[0];
      if (pick) {
        items.push('전략 고문 정원 여유 — ' + esc(pick.nm) + ' (' + esc(pick.field) + ' · ' + esc(advBuffText(pick)) + ') 영입 권고');
        acts.push('<button type="button" data-hr-hire="' + pick.id + '">🎯 ' + esc(pick.nm) + ' 영입 ' + hqGold(pick.price) + '</button>');
      }
    }
    if (!items.length) items.push('팀 상태 안정 — 부서 배치를 다듬어 보세요.');
    return '<div class="hr-c"><h4>🧑‍💼 인사 제의 — ' + crewPeople().length + '명 분석</h4><ul>'
      + items.map(function (s) { return '<li>' + s + '</li>'; }).join('') + '</ul>'
      + (acts.length ? '<div class="quote-b">' + acts.join('') + '</div>' : '') + '</div>';
  }
  function hrPay(pid) {
    var p = personById(pid);
    if (!p) return;
    var cost = 200, bal = shopBalance();
    if (cost > bal + 1e-9) { hqToast('성과금이 부족합니다 — ' + hqGold(cost) + ' 필요', 'warn'); return; }
    SHOP.spent = ck4Round(hqNum(SHOP.spent) + cost);
    setPersonLoyal(p, 12);
    shopSave();
    try { paintOfficeTeam(); } catch (e) {}
    try { paintAdvRoom(); } catch (e) {}
    hqToast('💰 ' + personName(p) + ' 성과금 ' + hqGold(cost) + ' — 충성도 ' + Math.round(personLoyal(p)) + '%', 'ok');
  }
  function hrPromote(pid) {
    var p = personById(pid);
    if (!p) return;
    var lv = personLv(p), cur = personRank(p);
    var next = null;
    for (var i = 0; i < CREW_RANKS.length; i++) {
      if (CREW_RANKS[i] === cur) { next = CREW_RANKS[i + 1] || null; break; }
    }
    if (!next) { hqToast('이미 최고 직급(' + cur + ')입니다', 'warn'); return; }
    if (!rankUnlocked(next, lv)) {
      hqToast('🔒 ' + next + ' 은 Lv.' + rankNeedLv(next) + ' 필요 — 지금 Lv.' + lv, 'warn'); return;
    }
    p.rank = next;
    shopSave();
    try { paintOfficeTeam(); } catch (e) {}
    try { paintAdvRoom(); } catch (e) {}
    hqToast('⬆️ ' + personName(p) + ' ' + cur + ' → ' + next + ' 승진', 'ok');
  }
  function fireCrew(pid, conf, name) {
    var p = personById(pid);
    if (!p) return;
    var nm = name || personName(p);
    if (!conf) {
      ckConfirm('🗑️ <b>' + esc(nm) + '</b> 님을 해고할까요?<br>정원 1자리가 비워지고, 급여·충성도 기록이 사라집니다 (되돌릴 수 없음).', function () {
        fireCrew(pid, true, nm);
      }, { ok: '해고', warn: true });
      return;
    }
    SHOP.people = crewPeople().filter(function (x) { return x.id !== pid; });
    SHOP.crew = SHOP.people.map(function (x) { return x.role; });
    shopSave();
    try { paintOfficeTeam(); } catch (e) {}
    try { paintShop(); } catch (e) {}
    try { paintAdvRoom(); } catch (e) {}
    try { closeResume(); } catch (e) {}
    try { if (typeof lbPush === 'function') lbPush(true); } catch (e) {}
    hqToast('🗑️ ' + nm + ' 님 해고 — 정원 ' + (crewCap() === Infinity ? '∞' : crewCap() + '명') + ' 중 ' + crewPeople().length + '명', 'warn');
  }
  /* 🧠 v15 — 고문 자문 컨텍스트: 이름·직책·주력·성격·고유 버프 + 전략실 아이템 능력 + 검색기 최신 요약
     서버(hq-ai)가 [검색기 실측]·[웹 자료]를 붙여 이 능력 위주로 해석한다. */
  function advBuffList(a) {
    if (!a) return '없음';
    var out = [];
    if (a.buff.profit) out.push(((a.grade === 'SS' || a.grade === 'US') ? '복리 +' : '수익 +') + a.buff.profit + '%');
    if (a.buff.def) out.push('방어 +' + a.buff.def + '%');
    if (a.buff.loyal) out.push('충성 +' + a.buff.loyal + '%');
    return out.join(', ') || '없음';
  }
  function advItemsText() {
    var got = ROOM_ADV.filter(function (f) { return advRoomHave(f.k); });
    var sum = 0;
    var body = got.map(function (f) { sum += (f.profit || 0); return f.em + ' ' + f.nm + '(' + f.note + ')'; }).join(', ');
    return (body || '없음') + ' → 아이템 합산 수익 버프 +' + (Math.round(sum * 10) / 10).toFixed(1) + '%';
  }
  function advSrcHTML(list) {
    if (!list || !list.length) return '';
    var links = list.slice(0, 3).map(function (x) {
      var t = esc(String(x.title || '자료')).slice(0, 54);
      return x.uri ? '<a href="' + esc(x.uri) + '" target="_blank" rel="noopener noreferrer" style="color:#8FDEFB;text-decoration:underline">' + t + '</a>' : t;
    });
    return '<div class="adv-src" style="margin-top:7px;font-size:10px;line-height:1.55;opacity:.7">📚 근거 · ' + links.join(' · ') + '</div>';
  }
  function advCtx(a) {
    var W = window.CKQ_WALL || {}, q = W.qqq || {}, fg = W.fg || {}, pk = W.picks || {};
    var team = crewPeople().map(function (p) {
      return personName(p) + '(' + personRank(p) + '/Lv.' + personLv(p) + '/충성' + Math.round(personLoyal(p)) + '%/누적 ' + hqSigned(hqNum(p.pnl)) + ')';
    }).join(', ');
    return '고문 ' + (a ? a.nm + ' · ' + a.role + ' · 주력 ' + a.field : '')
      + ' · 성격 ' + (a ? a.pers : '-')
      + ' · 고유 버프 ' + (a ? advBuffList(a) : '없음')
      + ' · 충성심 ' + (a ? advLoyal(a.id) + '%' : '-') + ' · 친분도 ' + (a ? Math.round(hqNum(advState().rel[a.nm])) : 0) + '/100'
      + ' · 전략실 아이템 ' + advItemsText()
      + ' · 검색기 기준일 ' + (W.asOf || '-')
      + ' · 공포탐욕 ' + (fg.score != null ? fg.score + '(' + (fg.rating || '') + ')' : '-')
      + ' · QQQ ' + (q.last != null ? '$' + q.last + ' ' + (q.chg >= 0 ? '+' : '') + ((q.chg || 0) * 100).toFixed(2) + '% 100일선 ' + (q.above100 ? '위' : '아래') + ' 200일선 ' + (q.above200 ? '위' : '아래') + ' 레짐 ' + (q.regime || '-') : '-')
      + (pk.trend ? ' · 추세1위 ' + pk.trend.sym + ' ' + pk.trend.price : '')
      + (pk.swing ? ' · 스윙1위 ' + pk.swing.sym + ' ' + pk.swing.price : '')
      + ' · 팀 ' + (team || '없음')
      + ' · 부서 ' + depts().map(function (d) { return d.nm + (DEPT_TENDS[d.tend] || ''); }).join('/')
      + ' · 총순자산 ' + hqSigned(hqTotalNet()) + ' · 대출 ' + hqGold(bank().loan) + ' · 보험 ' + insAct().length + '건';
  }
  var HQ_ADV_TEAM_CHOICES = new WeakMap();
  function advTeamContext() {
    var log = document.getElementById('advLog'), staff = advHired(), a = staff[advSel] || staff[0];
    return log && a && staffCanApproveNext('adv') ? { log: log, a: a, wallet: SHOP, company: SHOP.company } : null;
  }
  function advTeamDecisionValid(ctx) {
    var current = advTeamContext();
    return !!current && current.log === ctx.log && current.a.id === ctx.a.id &&
      current.wallet === ctx.wallet && current.company === ctx.company &&
      !(typeof MEET_RUN !== 'undefined' && MEET_RUN && MEET_RUN.busy);
  }
  function advTeamPromotionCandidate(p) {
    var from = personRank(p), i = CREW_RANKS.indexOf(from), lv = personLv(p);
    var to = i < 0 ? null : CREW_RANKS[i + 1];
    return to && rankUnlocked(to, lv) ? { p: p, from: from, to: to, lv: lv } : null;
  }
  function advTeamAutoProposal(question) {
    var ctx = advTeamContext();
    if (!ctx || typeof hqTeamAutoPlan !== 'function') return;
    var proposals = crewPeople().map(advTeamPromotionCandidate).filter(Boolean);
    if (!proposals.length) return advTeamShowPlacement(ctx, question);
    var log = ctx.log;
    var html = '<b>1단계 · 승진 추천</b><ul>' + proposals.map(function (r) {
      return '<li><b>' + esc(personName(r.p)) + '</b> · Lv.' + r.lv
        + ' · ' + esc(r.from) + ' → <b>' + esc(r.to) + '</b></li>';
    }).join('') + '</ul><small>승진 여부를 먼저 정하면 확정된 직급으로 팀 배치안을 다시 만듭니다.</small>';
    paintPbLogInto(log, question || '팀 구성·자동배치', html, false, '🎯 ' + esc(ctx.a.nm) + ' 고문', false);
    log.insertAdjacentHTML('beforeend', '<div class="quote-b">'
      + '<button type="button" class="alt" data-adv-team-approval="promote">승진 ' + proposals.length + '명 승인</button>'
      + '<button type="button" class="ghost" data-adv-team-approval="skip">승진 없이 배치</button></div>');
    var choice = { ctx: ctx, proposals: proposals, question: question, used: false };
    Array.prototype.forEach.call(log.lastElementChild.querySelectorAll('[data-adv-team-approval]'), function (btn) {
      HQ_ADV_TEAM_CHOICES.set(btn, choice);
    });
  }
  function advTeamProfileKey(a) {
    var field=a && a.field;
    if(/^(리스크|채권|안전마진|자산배분|금리·통화|정책·금리)$/.test(field))return 'safe';
    if(/^(차트·파동|롱숏|테크|성장주|AI·혁신|추세·스윙|추세·모멘텀|집중 투자)$/.test(field))return 'hot';
    return 'bal';
  }
  function advTeamShowPlacement(ctx, question, message) {
    var log = ctx.log, a = ctx.a, plan = hqTeamAutoPlan(advTeamProfileKey(a));
    if (!plan) return;
    var lines=plan.teams.filter(function(t){return plan.moves.some(function(m){return m.team===t.id;});}).map(function(t){
      var names=plan.moves.filter(function(m){return m.team===t.id;}).map(function(m){
        var p=plan.byId.get(m.person), from=deptById(p.dept);
        return esc(personName(p))+' ('+esc(from?from.nm:'미배치')+' → '+esc(t.nm)+')';
      });
      var after=deptChemForMembers(t.members), newTeam=plan.newTeams.indexOf(t)>=0;
      var items=t.members.map(function(p){return plan.state.items(p);}).reduce(function(a,b){return a.map(function(v,i){return v+b[i];});},[0,0,0]);
      return '<li><b>'+esc(t.nm)+'</b>'+(newTeam?' (신설)':'')+' · 편성 후 '+t.members.length+'명<br>'+names.join('<br>')
        +(after.tags.length?'<br><small>'+after.tags.map(esc).join(' · ')+'</small>':'')
        +(items.some(function(v){return v>0;})?'<br><small>장착 아이템의 개인 보너스 합계 · 수익 +'+items[0].toFixed(1)+'% · 방어 +'+items[1].toFixed(1)+'% · 충성 +'+items[2].toFixed(1)+'%</small>':'')+'</li>';
    });
    var shortage=plan.shortages.map(function(t){return '<li>'+esc(t.team)+': '+esc(t.role)+' '+t.count+'명 필요</li>';});
    var answer=(message ? '<b>'+esc(message)+'</b><br>' : '') + '<b>팀 배치안 · '+esc(plan.profile.label)+'</b><br><small>'+esc(plan.profile.note)+'</small><br>' + (lines.length?'<b>미배치·기존 팀원 이동 내역</b><ul>'+lines.join('')+'</ul>':'현재 배치보다 나은 이동을 찾지 못했어요.')
      + (shortage.length?'<br><b>기존 팀 보강 후보 역할</b><ul>'+shortage.join('')+'</ul>':'')
      + '<small>잠근 팀과 장착 아이템은 그대로 유지합니다. 채용·해고·지출 없이 대표 승인 후 반영합니다.</small>';
    paintPbLogInto(log,question||'팀 구성·자동배치',answer,false,'🎯 '+esc(a.nm)+' 고문',false);
    if (!plan.moves.length)return;
    log.insertAdjacentHTML('beforeend','<div class="quote-b"><button type="button" class="alt" data-adv-team-approval="team">추천 승인</button></div>');
    var b=log.lastElementChild.querySelector('[data-adv-team-approval]');
    if(b)HQ_ADV_TEAM_CHOICES.set(b,{ctx:ctx,plan:plan,approved:false});
  }
  function advTeamApplyClick(btn) {
    var x=HQ_ADV_TEAM_CHOICES.get(btn);
    if(!x||!btn.isConnected||x.used||!advTeamDecisionValid(x.ctx))return;
    if(x.proposals) {
      x.used = true;
      var approve = btn.getAttribute('data-adv-team-approval') === 'promote';
      if (approve) {
        var roster = crewPeople();
        if (x.proposals.some(function (r) {
          var now = roster.indexOf(r.p) >= 0 && advTeamPromotionCandidate(r.p);
          return !now || now.from !== r.from || now.to !== r.to || now.lv !== r.lv;
        })) {
          hqToast('팀원 상태가 바뀌어 승진을 적용하지 않았어요. 새 추천을 확인해 주세요.', 'warn');
          advTeamAutoProposal(x.question);
          return;
        }
        x.proposals.forEach(function (r) { r.p.rank = r.to; });
        shopSave();
        try { paintOfficeTeam(); } catch (e) {}
        try { paintAdvRoom(); } catch (e) {}
        try { if (typeof lbPush === 'function') lbPush(true); } catch (e) {}
      }
      advTeamShowPlacement(x.ctx, x.question, approve ? x.proposals.length + '명 승진 완료' : '현재 직급으로 진행');
      return;
    }
    if(!x.approved){x.approved=true;btn.textContent='팀 배치 적용';return;}
    HQ_ADV_TEAM_CHOICES.delete(btn);
    var applied=hqTeamAutoApply(x.plan);
    btn.disabled=true;btn.textContent=applied?'배치 적용 완료':'새 배치안 필요';
    hqToast(applied?'팀 신설과 배치를 반영했어요.':'팀 상태가 바뀌었거나 회의 중입니다. 새 배치안을 확인해 주세요.',applied?'ok':'warn');
  }
  function advAsk(q) {
    if (q === 'team') { advTeamAutoProposal(); return; }
    var ctx = advTeamContext();
    var label = { risk: '🛡️ 리스크 점검', hire: '🎯 고문 추가 영입 의견', hr: '🧑‍💼 인사 제안' }[q];
    if (!ctx || !label) return;
    paintPbLogInto(ctx.log, label, advAnswer(q), false, '🎯 ' + esc(ctx.a.nm) + ' 고문', false);
  }
  function advFreeAsk() {
    var inp = document.getElementById('advQIn');
    var q = String((inp && inp.value) || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!q) { hqToast('🎯 자문할 내용을 적어 주세요', 'warn'); return; }
    if (inp) inp.value = '';
    /* 🛡️ 욕설·비방이 담긴 자문은 고문에게 올리지 않는다 */
    if (hqBadWordCheck(q).blocked) {
      hqGuardGuide(true);
      var log0 = document.getElementById('advLog');
      if (log0) paintPbLogInto(log0, '🛡️ 자문 차단',
        '욕설·비방이 담긴 말은 자문으로 올리지 않았습니다. 이 방은 <b>초코퀀트 리그</b> 게임장이에요 — '
        + '10,000 G로 시작해 검색기 가상투자 → 은행·회사 설립 → 비서·고문 AI 자문으로 회사를 키우는 게임입니다. '
        + '방법은 회의실 채팅에 초코가 방금 정리해 드렸어요.', false);
      return;
    }
    if (/^(?:인사\s*제안|인사\s*제의|인사\s*추천)[.!?]?$/i.test(q)) { advAsk('hr'); return; }
    if (/팀\s*(?:자동\s*배치|자동\s*구성|구성안|배치안)|자동\s*(?:팀\s*)?배치/.test(q)) {advTeamAutoProposal(q);return;}
    var list = advHired(), a = list[advSel] || list[0];
    var log = document.getElementById('advLog');
    if (!log) return;
    paintPbLogInto(log, q, '<span class="tk-dots"><i></i><i></i><i></i></span><em>' + esc(a ? a.nm : '고문') + '가 검색기 수치와 웹 자료를 확인 중입니다…</em>', true);
    var replyVersion = HQ_STAFF_REPLY_VERSION.get(log);
    var ctx = advCtx(a);
    var p = new Promise(function (resolve) {
      if (!HQ_AI_OK || typeof fetch !== 'function') { resolve(null); return; }
      var ctl = (typeof AbortController === 'function') ? new AbortController() : null;
      var timer = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e) {} }, 22000) : null;
      var done = function (v) { if (timer) clearTimeout(timer); resolve(v || null); };
      try {
        fetch(hqAIUrl(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'apikey': SB_KEY, 'Authorization': 'Bearer ' + SB_KEY },
          body: JSON.stringify({ mode: 'negotiate', kind: 'consult', actionType: 'chat',
            crewName: (a ? a.nm + ' · ' + a.role : '전략 고문'), crewSkill: (a ? a.field : '전략'),
            rank: '고문', lv: 10, loyal: 90, pnl: 0, curSalary: 0, newSalary: 0,
            companyName: SHOP.company || '', decision: null, context: ctx, message: q }),
          signal: ctl ? ctl.signal : undefined
        }).then(function (r) { if (!r.ok) throw new Error('x'); return r.json(); })
          .then(function (d) {
            var t = d && typeof d.reply === 'string' ? d.reply.replace(/\s+/g, ' ').trim() : '';
            done(t ? { t: t.slice(0, 900), s: (d && Array.isArray(d.sources)) ? d.sources : [] } : null);
          }).catch(function () { done(null); });
      } catch (e) { done(null); }
    });
    p.then(function (out) {
      if (document.getElementById('advLog') !== log || HQ_STAFF_REPLY_VERSION.get(log) !== replyVersion) return;
      paintPbLogInto(log, q, (out && out.t ? esc(out.t) : advAnswer(q === 'hr' ? 'hr' : 'team')) + advSrcHTML(out && out.s), false);
    });
  }

  /* ══ ⑦ 🪴 비서실·전략실 인테리어 소품 ═══════════════════════════════════ */
    var ROOM_SEC;
    var ROOM_ADV;
  function roomItemInfo(k) {
    var all = ROOM_SEC.concat(ROOM_ADV);
    for (var i = 0; i < all.length; i++) if (all[i].k === k) return all[i];
    return null;
  }
  function roomHave(k) {
    var o = ck4Obj('room');
    if (ROOM_SEC.some(function (f) { return f.k === k; })) { o.sec = o.sec || {}; return !!o.sec[k]; }
    o.adv = o.adv || {}; return !!o.adv[k];
  }
  function roomBuy(k, conf) {
    var f = roomItemInfo(k);
    if (!f || roomHave(k)) return;
    if (!hqCan('room')) { hqToast('🪴 비서실·전략실 소품은 회사 설립 후 해금', 'warn'); return; }
    var bal = shopBalance(), cost = adminMode() ? 0 : f.price;
    if (!conf) {
      ckConfirm('🪴 <b>' + f.nm + '</b> — ' + hqGold(cost) + '에 구매하시겠습니까?<br>' + esc(f.note), function () { roomBuy(k, true); }, { ok: '구매' });
      return;
    }
    if (!adminMode() && cost > bal + 1e-9) { hqToast('잔액이 부족합니다 — ' + hqGold(cost), 'warn'); return; }
    if (!adminMode()) SHOP.spent = ck4Round(hqNum(SHOP.spent) + cost);
    var o = ck4Obj('room');
    if (ROOM_SEC.some(function (x) { return x.k === k; })) { o.sec = o.sec || {}; o.sec[k] = 1; }
    else { o.adv = o.adv || {}; o.adv[k] = 1; }
    var bonus = hqNum(f.rel);
    if (bonus && mySec()) { var st = secState(); st.rel = Math.min(100, st.rel + bonus); }
    shopSave();
    try { paintShop(); } catch (e) {}
    try { paintSecRoom(); } catch (e) {}
    try { paintAdvRoom(); } catch (e) {}
    if (typeof FIT !== 'undefined' && FIT && FIT.kind !== 'mall' && FIT.id === k) { try { fitRender(); } catch (e) {} }
    hqToast('🪴 ' + f.nm + ' 배치 완료 — ' + f.note, 'ok');
  }
  function paintRoomFurn() {
    var bal = shopBalance(), adm = adminMode();
    Array.prototype.forEach.call(document.querySelectorAll('[data-furn-zone="sec"],[data-furn-zone="adv"]'), function (el) {
      var list = el.getAttribute('data-furn-zone') === 'sec' ? ROOM_SEC : ROOM_ADV;
      el.innerHTML = list.map(function (f) {
        var have = roomHave(f.k), lack = !adm && f.price > bal + 1e-9;
        return '<button type="button" class="furn-b' + (have ? ' owned' : '') + '"'
          + (have ? ' disabled' : ' data-roombuy="' + f.k + '"' + (lack ? ' aria-disabled="true" disabled' : ''))
          + ' title="' + esc(f.note) + '">'
          + '<em>' + f.em + '</em><b>' + f.nm + '</b><i>' + esc(f.note) + '</i><u>' + (have ? '보유 중' : hqGold(f.price)) + '</u></button>';
      }).join('');
    });
  }
  function secRoomBonusRel() { return secRoomList().reduce(function (s, f) { return s + hqNum(f.rel); }, 0); }
  function secRoomLoyal() { return secRoomList().reduce(function (s, f) { return s + (f.note.indexOf('충성') >= 0 ? 1 : 0); }, 0); }
  function advRoomLoyal() { return ROOM_ADV.filter(function (f) { return advRoomHave(f.k) && f.loyal; }).reduce(function (s, f) { return s + f.loyal; }, 0); }

  /* ══ 상점 섹션 (선물 · 비서 · 고문) ══════════════════════════════════════
     · 2026-12-02 회장님 지시 — 상점의 AI 팀원·비서·고문 탭은 **프로필·스펙 카탈로그**다.
       비서·고문 **고용/영입 버튼은 상점에 두지 않고**, 각 방(💼 비서실 · 🎯 전략실) 안에서 고용한다.
       (opt.hire === true 로 방 안 그리드만 버튼을 그린다) */
  function secShopHTML(opt) {
    opt = opt || {};
    var hire = !!opt.hire;
    var cur = mySec(), roster = hqSecRoster();
    return (opt.gridOnly ? '' : '<div class="ins-act" style="margin-bottom:6px"><b>💼 전담 AI 비서 ' + SEC.length + '명</b> <em>' + gradeCountText(SEC, secGrade) + ' — B→A→S→SS→US 등급순 · 고용 ' + roster.length + '/' + hqSecHireLimit() + '명 · 오션뷰 스카이 라운지 이상 2명</em>'
      + (cur ? '<span class="ins-tag">전담 ' + esc(cur.nm) + '</span>' : '') + '</div>'
      + gradeLegendHTML())
      + '<div class="hstaff-grid">' + staffSort(SEC, secGrade).map(function (s) {
        var active = !!cur && cur.id === s.id, mode = hqSecPlacement(s.id), own = mode === 'owned';
        var lock = !own && isUSgrade(s) && !usUnlock();
        var allowed = hqCan('sec'), blocked = own || lock || !allowed || mode === 'full';
        var label = active ? '전담 중' : own ? '대기 중' : !allowed ? '🔒 설립 필요'
          : lock ? '해금 필요' : mode === 'full' ? '정원 가득' : mode === 'replace' ? '계약 종료 후 고용' : '고용';
        return '<div class="hstaff-c' + (own ? ' own' : '') + (s.sp ? ' sp' : '') + (secGrade(s) === 'S' ? ' gS' : (secGrade(s) === 'A' ? ' gA' : (secGrade(s) === 'US' ? ' gUS' : ''))) + '">'
          + '<div class="hs-top"><span class="hs-ph" data-ck5zoom="sec:' + s.id + '" role="button" tabindex="0" title="' + escAttr(s.nm) + ' 전신 사진 · 등급 · 상세 보기"><img alt="' + esc(s.nm) + '" loading="lazy" src="' + secFace(s.id) + '"></span>'
          + '<span class="hs-nm"><b>' + esc(s.nm) + ' ' + gradeBadge(secGrade(s)) + '</b><span>' + esc(s.role) + '</span></span></div>'
          + '<i>🎀 ' + esc(s.taste) + '</i><i>' + esc(s.pers) + ' · ' + esc(s.abil) + '</i>'
          + (s.buff ? '<span class="hs-buff">고유 버프 ' + esc(secBuffText(s)) + '</span>' : '')
          + '<span class="hs-buff">고용가 ' + hqGold(s.price) + ' · 급여/일 ' + hqGold(s.pay) + '</span>'
          + (lock ? '<span class="m5-lock">🔒 ' + esc(spUnlockText()) + '</span>' : '')
          + (hire
              ? '<button type="button" data-sechire="' + escAttr(s.id) + '"' + (blocked ? ' disabled' : '') + '>' + label + '</button>'
              : '<span class="hstaff-src">' + (own || blocked ? label : '💼 비서실에서 고용') + '</span>')
          + '</div>';
      }).join('') + '</div>';
  }
  function advShopHTML(opt) {
    opt = opt || {};
    var hire = !!opt.hire;
    var o = advState();
    return (opt.gridOnly ? '' : '<div class="ins-act" style="margin-bottom:6px"><b>🎯 최고경력 전략 고문 ' + ADV.length + '명</b> <em>' + gradeCountText(ADV, advGrade) + ' — B→A→S→SS→US 등급순 · 🔴 US는 오션뷰 스카이 라운지 이상</em></div>'
      )
      + '<div class="hq-sec">고문 정원 <em>' + advQuotaText() + '</em></div>'
      + '<div class="hstaff-grid">' + staffSort(ADV, advGrade).map(function (a) {
        var own = o.list.indexOf(a.id) >= 0;
        var full = !advHireSpace(a);
        var lock = advGradeLocked(a);   /* US만 잠금 */
        return '<div class="hstaff-c' + (own ? ' own' : '') + (advGrade(a) === 'SS' ? ' sp' : '') + (advGrade(a) === 'S' ? ' gS' : (advGrade(a) === 'A' ? ' gA' : (advGrade(a) === 'US' ? ' gUS' : ''))) + '">'
          + '<div class="hs-top"><span class="hs-ph" data-ck5zoom="adv:' + a.id + '" role="button" tabindex="0" title="' + escAttr(a.nm) + ' 전신 사진 · 등급 · 상세 보기"><img alt="' + esc(a.nm) + '" loading="lazy" src="' + advFace(a.id) + '"></span>'
          + '<span class="hs-nm"><b>' + esc(a.nm) + ' ' + gradeBadge(advGrade(a)) + '</b><span>' + esc(a.role) + '</span></span></div>'
          + '<i>🎀 ' + esc(a.taste) + '</i><i>' + esc(a.field) + ' · ' + esc(a.pers) + '</i>'
          + '<span class="hs-buff">' + esc(advBuffText(a)) + ' · ' + hqGold(a.price) + '</span>'
          + (lock ? '<span class="m5-lock">🔒 ' + esc(spUnlockText()) + '</span>' : '')
          + (hire
              ? '<button type="button" data-advhire="' + a.id + '"' + ((own || lock || full || !hqCan('adv')) ? ' disabled' : '')
                + (!hqCan('adv') ? ' title="🔒 회사 설립 필요"' : '') + '>'
                + (own ? '재임 중' : (lock ? '해금 필요' : (!hqCan('adv') ? '🔒 설립 필요' : (full ? '🔒 정원 가득' : '영입')))) + '</button>'
              : '<span class="hstaff-src">' + (own ? '🎯 재임 중' : (lock ? '🔒 해금 필요' : (!hqCan('adv') ? '🔒 설립 필요' : (full ? '🔒 정원 가득' : '🎯 전략실에서 영입')))) + '</span>')
          + '</div>';
      }).join('') + '</div>';
  }
  function paintGiftShop() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-gift-shop]'), function (el) { el.innerHTML = giftShopHTML(); });
  }
  function paintSecShop() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-sec-shop]'), function (el) { el.innerHTML = secShopHTML({ hire: false }); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-sec-shop-room]'), function (el) { el.innerHTML = secShopHTML({ hire: true, gridOnly: true }); });
  }
  function paintAdvShop() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-adv-shop]'), function (el) { el.innerHTML = advShopHTML({ hire: false }); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-adv-shop-room]'), function (el) { el.innerHTML = advShopHTML({ hire: true, gridOnly: true }); });
  }

  /* ══ 취향 표시 (이력서·프로필) ════════════════════════════════════════════ */
  function crewTaste(role) {
    var map = {
      analyst: '📊 차트,☕ 커피', value: '📚 책,🍵 차', momentum: '🏃 러닝,🎧 음악', guard: '🛡️ 원칙,📚 책',
      macro: '🌐 세계정세,🍵 차', quant: '⌨️ 키보드,☕ 커피', ai: '🤖 자동화,🎧 음악', dividend: '🪴 식물,📚 책',
      yield: '🍰 디저트,☕ 커피', crypto: '🎮 게임,🎧 음악', esg: '🪴 식물,✈️ 여행', scout: '🏃 러닝,⌚ 시계',
      risk: '📚 책,🍵 차', reits: '🏢 건물,🕯️ 향초', fx: '✈️ 여행,⌚ 시계', intern: '🍰 디저트,☕ 커피'
    };
    return map[role] || '☕ 커피,📚 책';
  }
  function tasteLineHTML(role) {
    return '<p class="rs-skill"><span class="taste-line">🎀 좋아하는 것 — ' + esc(crewTaste(role)) + '</span></p>';
  }

  /* ══ C2 — 스카우트 이적 통보 (poach log) ═══════════════════════════════════ */
  function poachEmit(victim, crewKey, crewNm) {
    try {
      var hit = rankOf(victim);
      if (!hit) return;
      var row = hit.r, cs = {};
      if (row.crew_stats && typeof row.crew_stats === 'object') { for (var k in row.crew_stats) cs[k] = row.crew_stats[k]; }
      var log = Array.isArray(cs._poach) ? cs._poach : [];
      log = log.concat([{ d: ck4Today(), by: lbName(), k: crewKey, nm: crewNm, at: new Date().toISOString() }]).slice(-8);
      cs._poach = log;
      if (typeof SB_URL !== 'undefined') {
        fetch(SB_URL + '/rest/v1/' + LB_TABLE + '?name=eq.' + encodeURIComponent(victim), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, Prefer: 'return=minimal' },
          body: JSON.stringify({ crew_stats: cs, updated_at: new Date().toISOString() })
        }).then(function () { try { lbLoad(); } catch (e) {} }).catch(function () {});
      }
    } catch (e) {}
    var o = ck4Obj('poachOut');
    o.log = ck4Arr(o, 'log').concat([{ d: ck4Today(), to: victim, nm: crewNm }]).slice(-10);
    shopSave();
    /* ✉️ 2026-12-01 — 스카우트 당한 대표의 메일함에도 통보(그 사람이 접속하면 즉시 도착) */
    try {
      if (typeof mailSendTo === 'function') {
        mailSendTo(victim, '🤝 내 팀원 스카우트 제의',
          lbName() + ' 님이 ' + crewNm + ' 님을 스카우트 제의했습니다.\n'
          + '받아들이면 이적료가 정산되고 팀에서 빠집니다. 충성도·핵심 팀원 락을 확인해 대응하세요.',
          { kind: 'none' });
      }
    } catch (e) {}
  }
  function poachConsume(rows) {
    if (!Array.isArray(rows)) return;
    var me = lbName(), mine = null;
    rows.forEach(function (r) { if (String(r.name) === me) mine = r; });
    if (!mine) return;
    var cs = mine.crew_stats || {}, list = Array.isArray(cs._poach) ? cs._poach : [];
    if (!list.length) return;
    var o = ck4Obj('poachIn');
    o.log = ck4Arr(o, 'log');
    var fresh = 0;
    list.forEach(function (e) {
      if (!e || !e.at) return;
      if (o.log.some(function (x) { return x.at === e.at; })) return;
      o.log.push(e); fresh++;
    });
    o.log = o.log.slice(-10);
      if (fresh) {
      shopSave();
      var last = o.log[o.log.length - 1];
      setTimeout(function () {
        try {
          hqToast('🤝 이적 통보 — ' + last.by + ' 님이 ' + (last.nm || '내 팀원') + ' 님을 스카우트했습니다' + (mySec() ? ' · 비서가 확인했습니다' : ''), 'warn');
        } catch (e) {}
      }, 3200);
      /* ✉️ 2026-12-01 — 대표가 알아야 할 이적 통보는 메일함에도 남긴다 */
      try {
        if (typeof mailNotify === 'function') {
          mailNotify('🤝 ' + (last.nm || '내 팀원') + ' 스카우트 통보',
            (last.by || '다른 회사') + ' 님이 ' + (last.d || '') + ' 에 내 팀원 ' + (last.nm || '') + ' 님을 스카우트했습니다.\n'
            + '지금은 1단계(명예 손실 · 팀 유지)이고, 보상은 🧡 핵심 팀원 락 보험으로 지급됩니다.\n'
            + '비서실에서 충성도와 이적료를 확인해 대응하세요.', { from: '경영지원실 · 인사' });
        }
      } catch (e) {}
      try { paintOfficeTeam(); } catch (e) {}
    }
  }
  function poachBoxHTML() {
    var o = ck4Obj('poachIn');
    var list = (o.log || []).slice(-3).reverse();
    if (!list.length) return '';
    return '<div class="poach-box"><b>🤝 이적 통보 (C2)</b> — 내 팀원을 스카우트한 회사가 있습니다<br>'
      + list.map(function (e) {
        return '· ' + esc(String(e.d || '')) + ' <b>' + esc(String(e.by || '?')) + '</b> → ' + esc(String(e.nm || '팀원')) + ' (1단계: 명예 손실 · 팀 유지)';
      }).join('<br>')
      + '<br><em style="font-style:normal;color:#FFC9C9">보상은 🧡 핵심 팀원 락 보험으로 지급됩니다.</em></div>';
  }
  /* 내 crew_stats 에 지난 이적 통보를 보존 (다음 lbPush 가 지워 버리지 않게) */
  function ck4CrewStats() {
    var out = {};
    try { out = hqCrewStats(); } catch (e) { out = {}; }
    var o = ck4Obj('poachIn');
    if ((o.log || []).length) out._poach = o.log.slice(-8);
    /* 📈 지분 총합 상한(100%)을 모두가 함께 지키도록 내 지분율을 공개한다 */
    try { out._eq = ck6EqPub(); } catch (e) {}
    try { out._garage = garagePub(); } catch (e) {}   /* 5차 — 회사 방문 게스트가 대표 차고를 구경 */
    /* ❤️ 12차 — 전담 비서·전략 고문의 충성심도 공개한다.
       스카우트 창은 이 값을 그대로 읽어 게이지·이직 유력 배지·이적료·성사율을 계산한다. */
    try {
      var ms = mySec();
      if (ms) out._sec = { id: ms.id, nm: ms.nm, grade: secGrade(ms), loyal: secLoyal(), word: loyalWord(secLoyal()) };
      var ad = {}, any = 0;
      advHired().forEach(function (a) {
        var lv = advLoyal(a.id);
        ad[a.id] = { nm: a.nm, grade: advGrade(a), loyal: lv, word: loyalWord(lv) };
        any = 1;
      });
      if (any) out._adv = ad;
    } catch (e) {}
    /* 🧥 2026-11-29 — 지금 입은 옷(성별·의상·액세서리·얼굴)을 함께 공개 →
       다른 사람이 내 회사를 방문했을 때 히어로 전신이 최신 착장으로 서 있다 */
    try { out._outfit = modelAvatar(meModel); } catch (e) {}
    /* 🏛️ 2026-12-01 — 기업가치 기준표를 다른 사람 화면과 맞춘다:
       _off = 보유 유료 사무실 70% 잔존가 · _meet = 보유 전용 회의실(70% 잔존 + 이름) · _car = 보유 차량 잔존가 */
    try { out._off = officeAssetValueMine(); } catch (e) {}
    try { out._meet = meetPublish(); } catch (e) {}
    try { out._car = (typeof motorsValue === 'function') ? motorsValue() : 0; } catch (e) {}
    return out;
  }

  /* ══ 아침 보고 추가 줄 (비서 브리핑·위험 알림·보험 D-1·이적 통보) ══════════ */
  function extraMorningHTML() {
    var out = [], s = mySec(), st = secState();
    try { out.push(insMorningHTML()); } catch (e) {}
    if (s && st.up.brief) {
      out.push('<div class="mr-bank">💼 <b>' + esc(s.nm) + ' 브리핑</b> — 시장 ' + esc(ck4Market().rating || '—')
        + ' · 총순자산 ' + hqSigned(hqTotalNet()) + ' · 팀 ' + crewPeople().length + '명 · 보험 ' + (insAct().length || 0) + '건</div>');
    }
    if (s && st.up.risk) {
      var risk = [];
      if (hqTotalNet() < 0) risk.push('총순자산 ' + hqSigned(hqTotalNet()));
      var low = crewPeople().filter(function (p) { return Math.round(personLoyal(p)) < 40; });
      if (low.length) risk.push('충성 40% 미만 ' + low.length + '명');
      if (bank().loan > 0 && shopBalance() < ck4Round(bank().loan * bankLoanRateNow()) * 3) risk.push('대출 이자 여유 부족');
      if (risk.length) out.push('<div class="mr-bank">🚨 <b>위험 알림</b> — ' + esc(risk.join(' · ')) + '</div>');
    }
    try {
      var eqN = Object.keys(ck4Obj('equity')).filter(function (n) { return hqNum(ck4Obj('equity')[n].pct) > 0; });
      if (eqN.length) {
        var eqDay = eqN.reduce(function (sum, n) { return sum + ck6Dividend(n); }, 0);
        out.push('<div class="mr-bank">📈 <b>지분 배당</b> — ' + eqN.length + '개 회사 · 하루 ' + hqGold(eqDay)
          + ' (누적 ' + hqGold(hqNum(SHOP.eqEarn)) + ') · 🏢 회사방문에서 지분 확대</div>');
      }
    } catch (e) {}
    try {
      var mt = SHOP.maint;
      if (mt && mt.day === ck4Today() && hqNum(mt.total) > 0) {
        out.push('<div class="mr-bank">🏎️ <b>차량 유지비</b> — 오늘 ' + hqGold(mt.total)
          + (mt.acc && mt.acc.length ? ' · 🔧 돌발 수리 ' + mt.acc.length + '건(보험 보장 '
            + Math.round(mt.acc[0].cov * 100) + '%)' : '') + ' · 모터스에서 보험을 올리면 줄어듭니다</div>');
      }
    } catch (e) {}
    if (s && st.up.memo) {
      out.push('<div class="mr-bank">📝 <b>회의실 요약 참석</b> — ' + esc(s.nm) + ': 오늘 회의 안건 요약을 준비했습니다 (회의록 창 참조)</div>');
    }
    if (s && st.up.order && (st.orders || []).length) {
      var done = st.orders.filter(function (o) { return o.done; }).length;
      out.push('<div class="mr-bank">✅ <b>지시 수행</b> — ' + done + '/' + st.orders.length + ' 완료 · ' + esc(st.orders[st.orders.length - 1].txt) + '</div>');
    }
    return out.join('');
  }

  /* ══ 방문 화면 — 상대 회사 비서·고문 스카우트 제의 ════════════════════════ */
  /* 🔒 9차-b — 회사 방문의 스카우트 3종(👥 팀원 · 💼 비서 · 🎯 고문)은 모두 '회사 설립'이 조건.
     미창업 상태에서는 버튼을 잠금으로 그리고, 눌러도 같은 안내로 막는다(규칙 통일). */
  function canScoutNow() { return hqCan('scout'); }
  function scoutBlocked() {
    if (canScoutNow()) return false;
    hqToast('🔒 회사 설립 후 스카우트할 수 있습니다 — 🛍️ 상점에서 창업해 대표가 되어 주세요', 'warn');
    return true;
  }
  function scoutLockTag() { return '<span class="scout-lock">🔒 회사 설립 후 스카우트 가능</span>'; }
  function visitSecAdvHTML(nm, r) {
    if (!nm || nm === lbName()) return '';
    if (!hasCompanyRow(nm)) {          /* 미창업 — 비서·고문은 존재하지 않는다 */
      return '<div class="vst-cell vst-crew"><span>💼 전담 비서</span><b><span class="furn-none">없음 · 회사 미설립</span></b></div>'
        + '<div class="vst-cell vst-crew"><span>🎯 전략 고문</span><b><span class="furn-none">없음 · 회사 미설립</span></b></div>';
    }
    var sec = secOfCompany(nm), adv = advOfCompany(nm);
    /* 9차-c — 카드마다 붙던 💌 버튼은 없앤다. 스카우트는 위의 '💌 스카우트 창' 하나로 통합하고,
       창 안에서 👥 AI 팀원 · 💼 전담 비서 · 🎯 전략 고문을 구분해 전원 제의할 수 있다. */
    /* 9차-d (회장님 지시) — 이름 칩을 누르면 전신 실사 + 등급·능력·취향·성격 확대 팝업(🔍).
       · 팝업은 비서실·전략실 카드와 같은 data-ck5zoom 위임 핸들러를 그대로 쓴다. */
    return '<div class="vst-cell vst-crew"><span>💼 전담 비서 <i class="vst-go-i">🔍 칩을 누르면 전신</i></span><b>'
      + (sec
          ? '<span class="furn-chip chip-zoom" data-ck5zoom="sec:' + escAttr(sec.id) + '" role="button" tabindex="0"'
            + ' title="' + escAttr(sec.nm) + ' 전신 사진 · 등급 · 능력 · 취향 보기">'
            + esc(sec.nm) + ' · ' + esc(sec.role) + ' · ' + esc(sec.grade) + '급 <i class="chip-z">🔍</i></span>'
          : '<span class="furn-none">미고용 · 전담 비서 없음</span>')
      + '</b></div>'
      + '<div class="vst-cell vst-crew"><span>🎯 전략 고문 <i class="vst-go-i">' + adv.length + '명 · 🔍 칩을 누르면 전신</i></span><b>'
      + (adv.length ? adv.map(function (a) {
          return '<span class="furn-chip chip-zoom" data-ck5zoom="adv:' + escAttr(a.id) + '" role="button" tabindex="0"'
            + ' title="' + escAttr(a.nm) + ' 전신 사진 · 등급 · 능력 · 취향 보기">'
            + esc(a.nm) + ' · ' + esc(a.field) + ' · ' + esc(a.grade) + '급 <i class="chip-z">🔍</i></span>';
        }).join(' ') : '<span class="furn-none">미고용 · 모신 고문 없음</span>')
      + '</b></div>';
  }
  function scoutSec(victim, conf, prior) {
    var sec = secOfCompany(victim);
    if (!sec) { hqToast('💼 ' + victim + ' 님의 회사에는 채용된 전담 비서가 없습니다', 'warn'); return; }
    var hitS = rankOf(victim), rrowS = hitS ? hitS.r : (hqStaffOf(victim) ? hqStaffRow(hqStaffOf(victim)) : null);
    var loy = pubSecLoyal(rrowS, sec);                 /* ❤️ 12차 — 상대 비서의 공개 충성심 */
    var mul = staffScoutFeeMul(1.5, loy);              /* 충성심 낮을수록 이적료↓ */
    var chaD = (typeof charismaBonus === 'function') ? charismaBonus().disc : 0;   /* ✨ 매력 — 이적료 협상 */
    var fee = Math.round(sec.price * mul * (1 - chaD)), sal = sec.pay;
    var bal = shopBalance(), mode = hqSecPlacement(sec.id), key = hqSecPlacementKey(mode);
    if (scoutBlocked() || hqSecWarnPlacement(mode) || (mode !== 'reserve' && hqSecBusy())) return;
    if (isUSgrade(sec) && !usUnlock()) { hqToast('🔴 US급 전담 비서는 ' + spUnlockText() + ' (회사 설립 후)', 'warn'); return; }
    if (prior && (prior.wallet !== SHOP || prior.id !== sec.id || prior.key !== key || prior.fee !== fee)) { hqToast('스카우트 조건이 바뀌었습니다. 다시 확인해 주세요.', 'warn'); return; }
    if (!conf) {
      var wallet = SHOP;
      ckConfirm('💌 <b>' + esc(victim) + '</b> 님의 전담 비서 <b>' + sec.nm + '</b> 님을 스카우트하시겠습니까?<br>'
        + '이적료 <b>' + hqGold(fee) + '</b> (몸값 × ' + mul.toFixed(2) + ') · 급여/일 <b>' + hqGold(sal) + '</b><br>'
        + '❤️ 현재 충성심 <b>' + loy + '%</b> ' + loyalWord(loy) + (staffLoyFire(loy) ? ' · 🔥 이직 유력' : '')
        + '<br>성격 ' + sec.pers + ' · 능력 ' + sec.abil
        + (mode === 'replace' ? '<br>⚠ 기존 비서 ' + esc(mySec().nm) + ' 님은 계약 종료' : '')
        + (mode === 'reserve' ? '<br>대기 비서로 고용합니다.' : ''),
        function () { scoutSec(victim, true, { wallet: wallet, id: sec.id, key: key, fee: fee }); }, { ok: '스카우트' });
      return;
    }
    if (fee > bal + 1e-9) { hqToast('이적료가 부족합니다 — ' + hqGold(fee) + ' 필요 · 보유 ' + hqGold(bal), 'warn'); return; }
    /* 친분도·연봉 협상 — 이적료 배율이 높을수록 수락 (충성심이 낮으면 확률↑ · 이적료↓) */
    var chance = staffScoutChance(mul, loy,
      pbRel() / 400 + ((typeof charismaBonus === 'function') ? charismaBonus().sec / 100 : 0));   /* ✨ 매력 — 성공률 */
    var ok = Math.random() < chance;
    if (!ok) {
      hqToast('🙅 ' + sec.nm + ' 님이 정중히 거절했습니다 (충성심 ' + loy + '% · 성사율 ' + Math.round(chance * 100)
        + '%) — 이적료를 더 얹으면 다시 생각한다고 합니다', 'warn');
      return;
    }
    SHOP.spent = ck4Round(hqNum(SHOP.spent) + fee);
    hqSecAssignHire(sec, mode, 30);
    hqSecRefresh();
    hqToast('💼 ' + sec.nm + ' 스카우트 성공 — ' + victim + ' 회사에서 옮겨왔습니다 (이적료 ' + hqGold(fee) + ')', 'ok');
    try { openScout(victim); } catch (e) {}
  }
  function scoutAdv(who, conf) {
    /* '회사' 또는 '회사:고문id' — 고문이 2~3명이면 각자 스카우트할 수 있다 (9차 수정) */
    var spec = String(who || ''), victim = spec, want = '';
    var p = spec.lastIndexOf(':');
    if (p > 0) { victim = spec.slice(0, p); want = spec.slice(p + 1); }
    var list = advOfCompany(victim);
    var a = null;
    if (want) { for (var i = 0; i < list.length; i++) if (list[i].id === want) a = list[i]; }
    if (!a) a = list[0];
    if (!a) return;
    if (scoutBlocked()) return;
    if (advState().list.indexOf(a.id) >= 0) { hqToast('🎯 이미 모신 고문입니다', 'warn'); return; }
    if (advGradeLocked(a)) { hqToast('🔴 US급 전략 고문은 ' + spUnlockText(), 'warn'); return; }
    if (!advHireSpace(a)) { hqToast('🔒 정원 가득 · ' + advQuotaText(), 'warn'); return; }
    var fee = Math.round(a.price * 1.3 * (1 - ((typeof charismaBonus === 'function') ? charismaBonus().disc : 0))), bal = shopBalance();
    /* ❤️ 12차 — 고문도 충성심이 낮으면 이적료가 싸고 성사 확률이 높다 */
    var hitA = rankOf(victim), rrowA = hitA ? hitA.r : (hqStaffOf(victim) ? hqStaffRow(hqStaffOf(victim)) : null);
    var loyA = pubAdvLoyal(rrowA, a);
    var mulA = staffScoutFeeMul(1.3, loyA);
    fee = Math.round(a.price * mulA * (1 - ((typeof charismaBonus === 'function') ? charismaBonus().disc : 0)));
    if (!conf) {
      ckConfirm('💌 <b>' + esc(victim) + '</b> 님의 전략 고문 <b>' + a.nm + '</b> 님을 스카우트하시겠습니까?<br>'
        + '이적료 <b>' + hqGold(fee) + '</b> (영입가 × ' + mulA.toFixed(2) + ') · ' + esc(a.field) + ' · ' + esc(advBuffText(a))
        + '<br>❤️ 현재 충성심 <b>' + loyA + '%</b> ' + loyalWord(loyA) + (staffLoyFire(loyA) ? ' · 🔥 이직 유력' : ''),
        function () { scoutAdv(spec, true); }, { ok: '스카우트' });
      return;
    }
    if (fee > bal + 1e-9) { hqToast('이적료가 부족합니다 — ' + hqGold(fee) + ' 필요', 'warn'); return; }
    var chA = staffScoutChance(mulA, loyA,
      0.12 + ((typeof charismaBonus === 'function') ? charismaBonus().adv / 200 : 0));
    if (Math.random() >= chA) {
      hqToast('🙅 ' + a.nm + ' 고문이 재임을 택했습니다 (충성심 ' + loyA + '% · 성사율 '
        + Math.round(chA * 100) + '%) — 이적료를 더 얹으면 다시 생각한다고 합니다', 'warn');
      return;
    }
    SHOP.spent = ck4Round(hqNum(SHOP.spent) + fee);
    advState().list.push(a.id);
    advState().loyals[a.id] = STAFF_LOY0;          /* 스카우트해 온 고문도 75% 에서 출발 */
    shopSave();
    try { if (typeof paintMeetHireSummary === "function") paintMeetHireSummary(); } catch (e) {}
    try { paintShop(); } catch (e) {}
    try { paintAdvRoom(); } catch (e) {}
    try { if (typeof lbPush === 'function') lbPush(true); } catch (e) {}
    hqToast('🎯 ' + a.nm + ' 고문 스카우트 성공 — ' + hqGold(fee) + ' · 🎯 전략실에서 자문을 받으세요', 'ok');
    try { openScout(victim); } catch (e) {}
  }

  /* ══ 공통 클릭 위임 ══════════════════════════════════════════════════════ */
  
  

  /* ── 🚨 비서 '위험 알림' 업그레이드 — 하루 1회 접속 시 경고 ───────────────── */
  function secRiskAlert() {
    var s = mySec(), st = secState();
    if (!s || !st.up.risk) return;
    var today = ck4Today();
    if (st.alertDay === today) return;
    var risk = [];
    if (hqTotalNet() < 0) risk.push('총순자산 ' + hqSigned(hqTotalNet()));
    var low = crewPeople().filter(function (p) { return Math.round(personLoyal(p)) < 40; });
    if (low.length) risk.push('충성 40% 미만 ' + low.length + '명');
    if (staffLoyFire(secLoyal())) risk.push('비서 ' + s.nm + ' 충성 ' + secLoyal() + '% · 🔥 이직 유력');
    var lowA = advHired().filter(function (a) { return staffLoyFire(advLoyal(a.id)); });
    if (lowA.length) risk.push('고문 충성 40% 이하 ' + lowA.length + '명');
    if (bank().loan > 0 && shopBalance() < ck4Round(bank().loan * bankLoanRateNow()) * 3) risk.push('대출 이자 여유 부족');
    if (insAct().some(function (a) { return ck4Left(a.e) <= 1; })) risk.push('보험 만기 임박');
    if (!risk.length) return;
    st.alertDay = today; shopSave();
    setTimeout(function () {
      try { hqToast('🚨 ' + s.nm + ' 위험 알림 — ' + risk.join(' · '), 'warn'); } catch (e) {}
    }, 5600);
  }
  
  /* 보험 만기·위기 판정은 '오늘 은행 정산을 이미 마친 상태'로 접속해도 하루 1회 돌아야 한다 */
  



/* ── 이 구간의 실행문 — hq_boot.js 가 원본 순서대로 실행한다 ──────────────── */
(window.__HQ_BOOT = window.__HQ_BOOT || []).push(function () {
  INS = {
    down: { em: '📉', nm: '하락장 손실 방어', sub: '보유 주식 낙폭의 50% 보전', days: [7, 30], rate: { 7: 0.0055, 30: 0.0145 } },
    rate: { em: '💳', nm: '대출 이자 방패', sub: '위기일 이자 100% 대납', days: [7, 30], rate: { 7: 0.010, 30: 0.022 } },
    team: { em: '🧡', nm: '핵심 팀원 락', sub: '충성 위기 성과금 50% 대납', days: [30], rate: { 30: 0.015 } },
    ruin: { em: '🚑', nm: '파산 긴급 안전망', sub: '파산 1회 — 청산 없이 회생', days: [30], rate: { 30: 0 } }
  };
  INS_ORDER = ['down', 'rate', 'team', 'ruin'];
  PB_LV = ['🙂 지인', '🤝 단골', '💎 VIP', '👑 패밀리'];
  GIFTS = [
    { k: 'coffee', em: '☕', nm: '핸드드립 커피 세트', price: 30, tag: '커피' },
    { k: 'books', em: '📚', nm: '월가 명저 3권 세트', price: 40, tag: '책' },
    { k: 'plant', em: '🪴', nm: '몬스테라 화분', price: 25, tag: '식물' },
    { k: 'pen', em: '🖋️', nm: '커스텀 만년필', price: 55, tag: '만년필' },
    { k: 'tea', em: '🍵', nm: '프리미엄 티 세트', price: 32, tag: '차' },
    { k: 'run', em: '🏃', nm: '러닝화', price: 63, tag: '러닝' },
    { k: 'buds', em: '🎧', nm: '노이즈캔슬링 이어폰', price: 81, tag: '음악' },
    { k: 'candle', em: '🕯️', nm: '시그니처 향초', price: 20, tag: '향초' },
    { k: 'champ', em: '🥂', nm: '빈티지 샴페인', price: 68, tag: '샴페인' },
    { k: 'cake', em: '🍰', nm: '수제 디저트 박스', price: 23, tag: '디저트' },
    { k: 'trip', em: '✈️', nm: '주말 오션뷰 호캉스', price: 135, tag: '여행' },
    { k: 'watch', em: '⌚', nm: '클래식 손목시계', price: 190, tag: '시계' }
  ];
  GIFT_TARGET = null;
  SEC = [
    { id: 'f1', grade: 'A', nm: '서지안', role: '도회적 시크 수석 비서', sex: 'f', pers: '시크 · 완벽주의', taste: '☕ 커피,🖋️ 만년필,📚 책', abil: '문서·일정 +12%', price: 2900, pay: 15, buff: { profit: 0.6, loyal: 2 } },
    { id: 'f2', grade: 'B', nm: '한유리', role: '따뜻한 스마트 안경 비서', sex: 'f', pers: '다정 · 꼼꼼', taste: '🍵 차,🪴 식물,📚 책', abil: '리서치 +9%', price: 2200, pay: 11, buff: { profit: 0.3, loyal: 1 } },
    { id: 'f3', grade: 'A', nm: '강나윤', role: '당찬 숏컷 퀀트 참모', sex: 'f', pers: '당찬 · 직설', taste: '🏃 러닝,🎧 음악,☕ 커피', abil: '데이터 +11%', price: 2800, pay: 14, buff: { profit: 0.6, loyal: 2 } },
    { id: 'f4', grade: 'S', nm: '윤세라', role: '엘레강스 VIP 컨시어지', sex: 'f', pers: '우아 · 눈치 빠름', taste: '🕯️ 향초,🥂 샴페인,✈️ 여행', abil: '접대 +14%', price: 3900, pay: 20, buff: { profit: 1.0, loyal: 3 } },
    { id: 'f5', grade: 'B', nm: '김하늘', role: '밝은 PR·CS 매니저', sex: 'f', pers: '밝음 · 친화', taste: '🍰 디저트,🎧 음악,✈️ 여행', abil: '고객 응대 +9%', price: 1900, pay: 9, buff: { profit: 0.2, loyal: 1 } },
    { id: 'f6', grade: 'A', nm: '오지현', role: '냉철한 리스크 분석관', sex: 'f', pers: '냉철 · 논리', taste: '📚 책,🍵 차,⌚ 시계', abil: '리스크 +11%', price: 2600, pay: 13, buff: { profit: 0.5, loyal: 2 } },
    { id: 'f7', grade: 'A', nm: '배수민', role: '야심찬 세일즈 디렉터', sex: 'f', pers: '야심 · 추진력', taste: '⌚ 시계,🥂 샴페인,🏃 러닝', abil: '영업 +10%', price: 2400, pay: 12, buff: { profit: 0.5, loyal: 2 } },
    { id: 'f8', grade: 'B', nm: '정미래', role: '든든한 총무 실무 매니저', sex: 'f', pers: '든든 · 살림꾼', taste: '🍰 디저트,🪴 식물,☕ 커피', abil: '운영 +8%', price: 1800, pay: 9, buff: { profit: 0.2, loyal: 1 } },
    { id: 'm1', grade: 'S', nm: '이재훈', role: '클래식 월가 젠틀맨', sex: 'm', pers: '신사 · 격식', taste: '⌚ 시계,🥂 샴페인,📚 책', abil: '시장 코멘트 +13%', price: 3500, pay: 18, buff: { profit: 0.9, loyal: 3 } },
    { id: 'm2', grade: 'A', nm: '박도현', role: '모던 테크 전략 비서', sex: 'm', pers: '논리 · 실용', taste: '🎧 음악,🏃 러닝,☕ 커피', abil: '자동화 +10%', price: 2500, pay: 12, buff: { profit: 0.5, loyal: 2 } },
    { id: 'm3', grade: 'B', nm: '최시우', role: '다정한 훈남 아나운서풍', sex: 'm', pers: '다정 · 유머', taste: '🎧 음악,☕ 커피,🍰 디저트', abil: '브리핑 +9%', price: 2000, pay: 10, buff: { profit: 0.3, loyal: 1 } },
    { id: 'm4', grade: 'S', nm: '강태오', role: '카리스마 베테랑 실장', sex: 'm', pers: '카리스마 · 결단', taste: '⌚ 시계,🥂 샴페인,🏃 러닝', abil: '협상 +13%', price: 3300, pay: 17, buff: { profit: 0.9, loyal: 3 } },
    { id: 'm5', grade: 'B', nm: '윤서준', role: '풋풋한 주니어 어시스턴트', sex: 'm', pers: '성실 · 배움', taste: '🍰 디저트,🎧 음악,🪴 식물', abil: '잡무 +8%', price: 1600, pay: 8, buff: { profit: 0.2, loyal: 1 } },
    { id: 'm6', grade: 'B', nm: '문하람', role: '댄디 크리에이티브 디렉터', sex: 'm', pers: '감각 · 즉흥', taste: '🖋️ 만년필,🕯️ 향초,📚 책', abil: '브랜딩 +9%', price: 2100, pay: 10, buff: { profit: 0.3, loyal: 1 } },
    { id: 'm7', grade: 'A', nm: '조태강', role: '강골 세일즈 총괄', sex: 'm', pers: '강골 · 밀어붙임', taste: '🏃 러닝,⌚ 시계,☕ 커피', abil: '영업 +11%', price: 2700, pay: 13, buff: { profit: 0.6, loyal: 2 } },
    { id: 'm8', grade: 'S', nm: '백현로', role: '원로 자문 고문', sex: 'm', pers: '원로 · 신중', taste: '🍵 차,📚 책,🕯️ 향초', abil: '조언 +14%', price: 3700, pay: 19, buff: { profit: 1.0, loyal: 3 } },
    /* ── 🌟 전설 스페셜 비서 8인 ① — 🖤 시크 스타일 3인 (SS · 2026-11-29 7차 승격) ──
       · 크롭 블레이저 + 실크 블라우스 + 하이웨이스트 미니스커트 · 단정한 오피스 룩
       · 전용 실사(assets/sec-style/) — 얼굴 256/512 · 전신 누끼(-full-transparent) · 확대용(-full)
       · 스페셜 규격(8차): 고용가 28,700~43,200 · 급여/일 95~114 · 수익 +2.6~4.0% · 충성 +6~12
       · 등급 피라미드 — 최정예 SS 6명(3.2~4.0) · 준정예 S 8명(2.6~3.1) */
    { id: 'st1', nm: '윤하린', role: '🌟 전설 · 시크 도회형 수석 비서', sex: 'f', pers: '시크 · 결단', taste: '☕ 커피,🕯️ 향초,📚 책',
      abil: '문서·보고 +16%', price: 28700, pay: 95, grade: 'S', style: 1, sp: 1, legend: 1, buff: { profit: 2.6, loyal: 6 },
      say: '회장님, 결정만 내려 주세요. 나머지는 제가 정리해 두겠습니다.' },
    { id: 'st2', nm: '서아린', role: '🌟 전설 · 엘레강스 우아형 총괄 비서', sex: 'f', pers: '우아 · 정밀', taste: '🥂 샴페인,🪴 식물,✈️ 여행',
      abil: '접대·의전 +17%', price: 30700, pay: 100, grade: 'S', style: 2, sp: 1, legend: 1, buff: { profit: 3.0, loyal: 7 },
      say: '오늘 손님은 제가 직접 모시겠습니다. 회장님은 자리에만 계세요.' },
    { id: 'st3', nm: '한시온', role: '🌟 전설 · 모던 시크 지능형 전략 비서', sex: 'f', pers: '논리 · 데이터', taste: '⌚ 시계,☕ 커피,🎧 음악',
      abil: '전략·데이터 +18%', price: 39600, pay: 105, grade: 'SS', style: 3, sp: 1, legend: 1, buff: { profit: 3.4, loyal: 10 },
      say: '숫자로 정리해 왔습니다. 오늘 결정에 필요한 건 이 세 줄입니다.' },
    /* ── 🌟 스페셜 비서 6인 (SS · 비서실장급 · 여 3 + 남 3 · 전용 실사 전신 누끼) ──
       · 2026-11-30 — 해금 개편: 회사 설립만으로 고용 가능(SS 사무실 잠금 해제) · 고용가·급여가 일반의 6~8배
       · 고유 버프: 팀 수익 + 친분도 충성 보너스 (furnProfit/furnLoyal 에 합산) */
    { id: 'spf1', nm: '레이나', role: '로열 수석 비서실장', sex: 'f', pers: '품위 · 완벽', taste: '🕯️ 향초,🥂 샴페인,📚 책', abil: '전방위 보좌 +18%', price: 30700, pay: 100, grade: 'S', sp: 1, buff: { profit: 3.0, loyal: 7 } },
    { id: 'spf2', nm: '이서아', role: '럭셔리 패밀리오피스 총괄 비서', sex: 'f', pers: '온화 · 정밀', taste: '🪴 식물,🍵 차,✈️ 여행', abil: '자산배분 보좌 +17%', price: 28700, pay: 95, grade: 'S', sp: 1, buff: { profit: 2.6, loyal: 7 } },
    { id: 'spf3', nm: '엘린 박', role: '글로벌 M&A 전담 비서', sex: 'f', pers: '냉철 · 협상', taste: '🥂 샴페인,⌚ 시계,📚 책', abil: '딜 협상 +18%', price: 38400, pay: 104, grade: 'SS', sp: 1, buff: { profit: 3.4, loyal: 9 } },
    { id: 'spm1', nm: '세바스찬', role: '황실 집사 스타일 수석 실장', sex: 'm', pers: '격식 · 헌신', taste: '🍵 차,🖋️ 만년필,📚 책', abil: '집무·의전 +18%', price: 30200, pay: 99, grade: 'S', sp: 1, buff: { profit: 2.8, loyal: 8 } },
    { id: 'spm2', nm: '한도경', role: '하이엔드 퀀트 비서실장', sex: 'm', pers: '논리 · 데이터', taste: '⌨️ 키보드,☕ 커피,🎧 음악', abil: '퀀트 리서치 +19%', price: 43200, pay: 114, grade: 'SS', sp: 1, buff: { profit: 4.0, loyal: 12 } },
    { id: 'spm3', nm: '노아 김', role: '시크 VIP 컨시어지', sex: 'm', pers: '시크 · 눈치', taste: '✈️ 여행,⌚ 시계,🥂 샴페인', abil: 'VIP 응대 +17%', price: 40800, pay: 107, grade: 'SS', sp: 1, buff: { profit: 3.2, loyal: 9 } },
    /* ── 🌟 전설 스페셜 비서 8인 ② — 💗 셀럽 스타일 5인 (SS · 2026-11-29 7차 신규) ──
       · f4 카멜 테일러드 / f5 버건디 시크 / m1 네이비 쓰리피스 / m2 차콜 터틀넥 / m3 베이지 금테 안경
       · 전용 실사(assets/sec-style2/) — 상점 카드 256 · 확대 512/full · 비서실 누끼(full-transparent)
       · 전설 규격(8차): 고용가 28,700~43,200 · 급여/일 95~114 · 수익 +2.6~4.0% · 충성 +6~12 · 해금 = 회사 설립(2026-11-30 월가 잠금 해제) */
    { id: 's2f4', nm: '류가은', role: '🌟 전설 · 카멜 테일러드 의전 비서', sex: 'f', pers: '우아 · 세심', taste: '🕯️ 향초,☕ 커피,✈️ 여행',
      abil: '의전·스케줄 +18%', price: 29200, pay: 96, grade: 'S', sp: 1, legend: 1, img: 'sec-style2/sec-style2-f4', buff: { profit: 2.7, loyal: 6 },
      say: '카멜 한 벌이면 충분합니다. 오늘 일정은 제가 이미 정리해 두었습니다.' },
    { id: 's2f5', nm: '차예린', role: '🌟 전설 · 버건디 시크 총괄 비서', sex: 'f', pers: '단호 · 눈치', taste: '🥂 샴페인,🍰 디저트,⌚ 시계',
      abil: '총괄·조율 +19%', price: 31300, pay: 101, grade: 'S', sp: 1, legend: 1, img: 'sec-style2/sec-style2-f5', buff: { profit: 3.1, loyal: 8 },
      say: '버건디는 결론의 색입니다. 회장님 답은 제가 먼저 준비해 두겠습니다.' },
    { id: 's2m1', nm: '차도윤', role: '🌟 전설 · 네이비 쓰리피스 댄디 비서', sex: 'm', pers: '정통 · 예의', taste: '⌚ 시계,🖋️ 만년필,🍵 차',
      abil: '의전·비서실 통솔 +19%', price: 29700, pay: 97, grade: 'S', sp: 1, legend: 1, img: 'sec-style2/sec-style2-m1', buff: { profit: 2.8, loyal: 8 },
      say: '쓰리피스는 예의입니다. 회장님 자리를 흐트러뜨리지 않겠습니다.' },
    { id: 's2m2', nm: '유건우', role: '🌟 전설 · 차콜 터틀넥 시크 비서', sex: 'm', pers: '시크 · 직감', taste: '🎧 음악,☕ 커피,🏃 러닝',
      abil: '야간 리스크 모니터링 +18%', price: 39000, pay: 103, grade: 'SS', sp: 1, legend: 1, img: 'sec-style2/sec-style2-m2', buff: { profit: 3.3, loyal: 10 },
      say: '조용한 밤에 큰 손실이 옵니다. 제가 밤을 지키겠습니다.' },
    { id: 's2m3', nm: '노윤재', role: '🌟 전설 · 금테 안경 지적 비서', sex: 'm', pers: '지적 · 온기', taste: '📚 책,🍵 차,🪴 식물',
      abil: '리서치·보고서 +20%', price: 43200, pay: 114, grade: 'SS', sp: 1, legend: 1, img: 'sec-style2/sec-style2-m3', buff: { profit: 4.0, loyal: 11 },
      say: '한 장으로 정리했습니다. 근거는 뒤에 붙여 두었습니다.' },
    /* ── 🔴 US 최고등급 비서 3인 (2026-11-30 · B→A→S→SS→US 5단계의 정점) ──
       · 전용 실사(assets/us-sec/) — 얼굴 256/512 · 전신 누끼(-full-transparent, 높이 768 고정·폭 가변) · 확대(-full)
       · 규격: SS 정점(43,200 · 114 · 4.0 · 12) 대비 +15~25% — 49,700~54,000 · 120~142 · 4.6~5.0 · 12~16
       · 해금 = 🏢 회사 설립 + 🌇 오션뷰 스카이 라운지(7,000 G) 이상 사무실 · 회사당 1명 */
    { id: 'us-sec-1', nm: '서유진', role: '시티 시크 수석 비서', sex: 'f', pers: '도회 · 냉정', taste: '☕ 커피,⌚ 시계,📚 책',
      abil: '문서·일정 +21%', price: 49700, pay: 120, grade: 'US', sp: 1, buff: { profit: 4.6, loyal: 12 },
      say: '회장님, 오늘 결정하실 것은 셋입니다. 나머지는 제가 이미 정리해 두었습니다.' },
    { id: 'us-sec-2', nm: '하윤설', role: '럭셔리 패밀리오피스 비서', sex: 'f', pers: '정밀 · 온기', taste: '🥂 샴페인,🪴 식물,✈️ 여행',
      abil: '자산배분·총괄 +22%', price: 51800, pay: 128, grade: 'US', sp: 1, buff: { profit: 4.8, loyal: 14 },
      say: '패밀리오피스 3대에 걸친 배분표를 준비했습니다. 오늘은 순서만 정해 주십시오.' },
    { id: 'us-sec-3', nm: '고은채', role: '하이엔드 글램 VIP 비서', sex: 'f', pers: '우아 · 결단', taste: '🕯️ 향초,💎 주얼리,📚 책',
      abil: '의전·협상 +23%', price: 54000, pay: 142, grade: 'US', sp: 1, buff: { profit: 5.0, loyal: 16 },
      say: '오늘 오시는 손님은 제가 직접 모십니다. 회장님은 마지막 한마디만 하시면 됩니다.' }
  ];
  SEC_IMG = './assets/sec/';
  SEC_STYLE_IMG = './assets/sec-style/';
  SEC_STYLE2_IMG = './assets/sec-style2/';
  SEC_UP = [
    { k: 'brief', em: '🌅', nm: '모닝 브리핑', price: 1500, note: '아침 보고에 오늘의 시장·은행·일정 한 줄을 올립니다' },
    { k: 'risk', em: '🚨', nm: '위험 알림', price: 2000, note: '총순자산 위험·충성도 40% 미만을 접속 즉시 알려 줍니다' },
    { k: 'memo', em: '📝', nm: '회의실 요약 참석', price: 2500, note: '회의록을 요약해 아침 보고에 참석 메모로 남깁니다' },
    { k: 'order', em: '✅', nm: '지시 기록·체크', price: 3000, note: '비서실에서 ‘지시: 내용’으로 남기고, 완료 여부는 직접 체크합니다' }
  ];
  SEC_SAY = {
    f1: '회장님, 오늘 일정은 제가 정리했습니다. 결정만 해 주세요.', f2: '회장님, 자료 준비해 두었어요. 천천히 보셔도 됩니다.',
    f3: '수치부터 보시죠. 숫자는 거짓말 안 합니다.', f4: 'VIP 라운지 준비 완료입니다, 회장님.',
    f5: '회장님! 오늘도 좋은 하루 되세요 — 소식 있으면 바로 알려드릴게요.', f6: '리스크 3건 점검했습니다. 순서대로 말씀드릴게요.',
    f7: '목표까지 12% 남았습니다. 밀어붙이죠.', f8: '회장님, 회사 살림은 제가 챙겼습니다. 드실 것부터 챙기세요.',
    m1: '회장님, 시장은 늘 같은 이야기를 합니다. 차분히 갑시다.', m2: '자동화로 30분 아꼈습니다. 그 시간에 결정하시죠.',
    m3: '회장님, 오늘 브리핑 3줄로 정리했습니다.', m4: '결단은 제가 보좌합니다. 지시만 주십시오.',
    m5: '회장님, 뭐든 시키십시오! 열심히 하겠습니다!', m6: '브랜드는 결국 태도입니다. 오늘 톤은 이렇게 가시죠.',
    m7: '영업은 발로 뛰는 겁니다. 오늘 3건 잡겠습니다.', m8: '원로의 말씀 한마디 — 서두르지 마시게.'
  };
  ADV = [
    { id: 'f1', grade: 'S', nm: '샤론 리', role: '전직 헤지펀드 CIO', field: '멀티전략', buff: { profit: 2.5, loyal: 3, def: 2 }, pers: '냉정 · 승부사', taste: '🥂 샴페인,⌚ 시계,📚 책', price: 5300},
    { id: 'f2', grade: 'A', nm: '에밀리 박', role: '매크로 석학', field: '매크로', buff: { profit: 2.0, loyal: 2, def: 1 }, pers: '학구 · 신중', taste: '📚 책,🍵 차,🕯️ 향초', price: 4000},
    { id: 'f3', grade: 'B', nm: '정하린', role: '리스크 총괄', field: '리스크', buff: { profit: 1.5, loyal: 1 }, pers: '엄격 · 원칙', taste: '📚 책,⌚ 시계,🏃 러닝', price: 3200},
    { id: 'f4', grade: 'A', nm: '한서윤', role: '중앙은행 출신 총재', field: '금리·통화', buff: { profit: 2.0, loyal: 2, def: 1 }, pers: '중후 · 느긋', taste: '🍵 차,🖋️ 만년필,📚 책', price: 4200},
    { id: 'f5', grade: 'S', nm: '최유진', role: '차트 거장', field: '차트·파동', buff: { profit: 2.8, loyal: 3, def: 2 }, pers: '직관 · 과묵', taste: '☕ 커피,🕯️ 향초,🎧 음악', price: 5900},
    { id: 'f6', grade: 'A', nm: '윤미소', role: '아시아 시장 총괄', field: '아시아', buff: { profit: 2.2, loyal: 2, def: 1 }, pers: '유연 · 네트워크', taste: '✈️ 여행,🍰 디저트,🥂 샴페인', price: 4600},
    { id: 'f7', grade: 'S', nm: '김나영', role: '퀀트 리서치 총괄', field: '퀀트', buff: { profit: 2.6, loyal: 3, def: 2 }, pers: '정밀 · 데이터', taste: '🎧 음악,⌨️ 키보드,☕ 커피', price: 5600},
    { id: 'f8', grade: 'B', nm: '이수경', role: '패밀리오피스 대표', field: '자산배분', buff: { profit: 1.8, loyal: 1 }, pers: '온화 · 장기', taste: '🪴 식물,🍵 차,📚 책', price: 3600},
    { id: 'm1', grade: 'S', nm: '박정혁', role: 'IB 부회장 출신', field: '딜·M&A', buff: { profit: 2.4, loyal: 3, def: 2 }, pers: '협상가', taste: '🥂 샴페인,⌚ 시계,✈️ 여행', price: 5000},
    { id: 'm2', grade: 'S', nm: '조성민', role: '헤지펀드 창업자', field: '롱숏', buff: { profit: 2.9, loyal: 3, def: 2 }, pers: '공격 · 카리스마', taste: '🏃 러닝,⌚ 시계,🥂 샴페인', price: 6200},
    { id: 'm3', grade: 'A', nm: '문재현', role: '글로벌 매크로 전략가', field: '환율·원자재', buff: { profit: 2.1, loyal: 2, def: 1 }, pers: '논리 · 냉철', taste: '📚 책,☕ 커피,🎧 음악', price: 4400},
    { id: 'm4', grade: 'B', nm: '서동하', role: '채권 거장', field: '채권', buff: { profit: 1.7, loyal: 1 }, pers: '보수 · 안정', taste: '🍵 차,🖋️ 만년필,🕯️ 향초', price: 3400},
    { id: 'm5', grade: 'A', nm: '강태준', role: '아시아 퀀트 고문', field: '퀀트·통계', buff: { profit: 2.3, loyal: 2, def: 1 }, pers: '꼼꼼 · 조용', taste: '⌨️ 키보드,☕ 커피,🎧 음악', price: 4800},
    { id: 'm6', grade: 'B', nm: '임재원', role: '리스크 위원장', field: '리스크', buff: { profit: 1.4, loyal: 1 }, pers: '무뚝뚝 · 신중', taste: '📚 책,🏃 러닝,🍵 차', price: 3000},
    { id: 'm7', grade: 'S', nm: '하준호', role: '테크 섹터 거장', field: '테크', buff: { profit: 3.0, loyal: 3, def: 2 }, pers: '열정 · 낙관', taste: '🎧 음악,⌨️ 키보드,✈️ 여행', price: 6500},
    { id: 'm8', grade: 'B', nm: '윤재혁', role: '연준 출신 정책 고문', field: '정책·금리', buff: { profit: 1.9, loyal: 1 }, pers: '원로 · 신중', taste: '🍵 차,🖋️ 만년필,📚 책', price: 3800},
    /* ── 🌟 스페셜 레전드 고문 10인 (SS) — 워런 버핏 ~ 벤저민 그레이엄 스타일 오마주
       · 실존 인물의 이름·상표는 쓰지 않은 오마주 캐릭터(clean) · 정원과 별도 SS 자리
       · 고유 버프 profit(복리) / def(방어 — 은행 대출금리 감면) / loyal(충성) */
    { id: 'sp1', nm: '워런 오크하트', role: '오마하의 가치 현인', field: '가치·복리', buff: { profit: 11.0, loyal: 6, def: 4 }, pers: '느긋 · 통찰', taste: '🍵 차,📚 책,🍰 디저트', price: 84000, grade: 'US', sp: 1, say: '가격은 당신이 지불하는 것이고, 가치는 당신이 얻는 것입니다.' },
    { id: 'sp2', nm: '피터 린치우드', role: '텐배거 성장주 마스터', field: '성장주', buff: { profit: 9.0, loyal: 5, def: 5 }, pers: '유쾌 · 탐구', taste: '☕ 커피,📚 책,🏃 러닝', price: 80000, grade: 'SS', sp: 1, say: '아는 것에 투자하십시오. 주방에서 보는 브랜드가 답일 때가 많습니다.' },
    { id: 'sp3', nm: '레이 몬테로', role: '올웨더 매크로 거장', field: '매크로', buff: { profit: 6.0, loyal: 3, def: 3 }, pers: '원칙 · 냉정', taste: '🍵 차,🕯️ 향초,📚 책', price: 62000, grade: 'S', sp: 1, say: '어떤 계절이 와도 무너지지 않는 배분이 복리의 시작입니다.' },
    { id: 'sp4', nm: '사이먼 메드록', role: '수리 퀀트의 제왕', field: '퀀트', buff: { profit: 9.0, loyal: 5, def: 5 }, pers: '과묵 · 정밀', taste: '⌨️ 키보드,☕ 커피,🎧 음악', price: 84000, grade: 'SS', sp: 1, say: '감정은 노이즈입니다. 신호만 남기면 됩니다.' },
    { id: 'sp5', nm: '캐서린 우드리', role: 'AI 혁신 성장 여왕', field: 'AI·혁신', buff: { profit: 10.0, loyal: 6, def: 8 }, pers: '열정 · 낙관', taste: '🎧 음악,✈️ 여행,⌨️ 키보드', price: 92000, grade: 'SS', sp: 1, say: '혁신은 짧게 틀리고 길게 맞히는 게임입니다.' },
    { id: 'sp6', nm: '찰리 멍크턴', role: '다학제 역발상 현인', field: '역발상', buff: { profit: 7.0, loyal: 4, def: 3 }, pers: '위트 · 박학', taste: '📚 책,🖋️ 만년필,🍵 차', price: 66000, grade: 'S', sp: 1, say: '거꾸로 뒤집어 보면 대부분의 답이 보입니다.' },
    { id: 'sp7', nm: '폴 튜더슨', role: '추세 피라미딩 전설', field: '추세·스윙', buff: { profit: 9.0, loyal: 5, def: 6 }, pers: '과감 · 규율', taste: '🏃 러닝,⌚ 시계,☕ 커피', price: 86000, grade: 'SS', sp: 1, say: '추세는 친구입니다. 다만 손절은 더 좋은 친구입니다.' },
    { id: 'sp8', nm: '조지 소렐', role: '글로벌 매크로 승부사', field: '글로벌 매크로', buff: { profit: 8.0, loyal: 3, def: 2 }, pers: '냉철 · 승부', taste: '🥂 샴페인,✈️ 여행,📚 책', price: 75000, grade: 'S', sp: 1, say: '틀렸을 때 빨리 아는 것이 맞았을 때보다 큰 자산입니다.' },
    { id: 'sp9', nm: '윌 애크랜드', role: '유동성 집중 베팅 천재', field: '집중 투자', buff: { profit: 9.0, loyal: 6, def: 6 }, pers: '직관 · 밀어붙임', taste: '☕ 커피,⌚ 시계,🏃 러닝', price: 88000, grade: 'SS', sp: 1, say: '확신이 설 때만, 그러나 확신이 서면 크게.' },
    { id: 'sp10', nm: '벤자민 그레이브스', role: '안전마진 가치투자의 아버지', field: '안전마진', buff: { profit: 5.0, loyal: 4, def: 4 }, pers: '신중 · 원칙', taste: '📚 책,🍵 차,🖋️ 만년필', price: 60000, grade: 'S', sp: 1, say: '안전마진은 겁쟁이의 방패가 아니라 현인의 계산입니다.' },
    /* ── 🔴 US 최고등급 레전드 고문 2인 신규 (2026-11-30) — 실존 인물 이름·상표는 쓰지 않은 오마주(clean)
       · 전용 실사(assets/us-adv/) — 256/512 · 전신 누끼(높이 768 고정) · 확대(-full)
       · 규격: SS 정점(92,000 · 10.0 · 6) 대비 +15~25% — 104,000~110,000 · 11.5~12.0 · 7~8
       · 해금 = 🌇 오션뷰 스카이 라운지 이상 · 레전드 자리(정원과 별도) 사용 */
    { id: 'us-adv-1', nm: '스탠리 밀러드', role: '매크로 황제', field: '글로벌 매크로', buff: { profit: 12.0, loyal: 7, def: 6 }, pers: '냉철 · 승부', taste: '🥂 샴페인,⌚ 시계,📈 차트', price: 110000, grade: 'US', sp: 1, say: '금리가 방향을 정하면, 나머지는 전부 결과일 뿐입니다.' },
    { id: 'us-adv-2', nm: '제시 리버턴', role: '추세매매의 전설', field: '추세·모멘텀', buff: { profit: 11.5, loyal: 8, def: 5 }, pers: '과감 · 규율', taste: '🏃 러닝,☕ 커피,⌚ 시계', price: 104000, grade: 'US', sp: 1, say: '추세가 끝날 때까지는 추세 편에 서십시오. 손절은 그 전에 하시고요.' }
  ];
  STAFF_LOY0 = 75; STAFF_LOY_FIRE = 40;
  ADV_IMG = './assets/adv/';
  advSel = 0;
  ROOM_SEC = [
    { k: 'sec_coffee', em: '☕', nm: '시그니처 커피 머신', price: 220, rel: 12, note: '비서 친분도 +12' },
    { k: 'sec_flower', em: '🌸', nm: '계절 꽃 장식', price: 145, rel: 8, note: '비서 친분도 +8' },
    { k: 'sec_photo', em: '🖼️', nm: '함께 찍은 액자', price: 320, rel: 16, note: '비서 친분도 +16 · 충성 +2%' },
    { k: 'sec_lamp', em: '💡', nm: '따뜻한 스탠드 램프', price: 120, rel: 6, note: '비서 친분도 +6' }
  ];
  ROOM_ADV = [
    { k: 'adv_map', em: '🗺️', nm: '세계시장 지도', price: 410, profit: 2.0, note: '고문 수익 버프 +2.0%' },
    { k: 'adv_ticker', em: '📊', nm: '홀로그램 티커 월', price: 720, profit: 3.0, note: '고문 수익 버프 +3.0%' },
    { k: 'adv_chess', em: '♟️', nm: '핸드메이드 체스 세트', price: 540, profit: 2.0, loyal: 4, note: '수익 +2.0% · 충성 +4%' },
    { k: 'adv_globe', em: '🌐', nm: '글로벌 스크린 월', price: 990, profit: 3.6, note: '고문 수익 버프 +3.6%' }
  ];
document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var el;
    if ((el = t.closest('[data-pb-open]'))) { e.preventDefault(); openVip(); return; }
    if ((el = t.closest('[data-vip-back]'))) { e.preventDefault(); closeVip(true); return; }
    if ((el = t.closest('[data-vip-send]'))) { e.preventDefault(); vipFreeAsk(); return; }
    if ((el = t.closest('[data-ins-open]'))) { e.preventDefault(); openInsQuote(el.getAttribute('data-ins-open')); return; }
    if ((el = t.closest('[data-ins-buy]'))) {
      e.preventDefault();
      var kv = String(el.getAttribute('data-ins-buy')).split(':');
      insBuy(kv[0], Number(kv[1]) || 0);
      return;
    }
    if ((el = t.closest('[data-ins-quote-view]'))) {
      e.preventDefault();
      var kv2 = String(el.getAttribute('data-ins-quote-view')).split(':');
      openInsQuote(kv2[0], Number(kv2[1]));
      return;
    }
    if ((el = t.closest('[data-ins-close]'))) {
      e.preventDefault();
      var h2 = document.querySelectorAll('#bankModal [data-ins-quote-host], #bankModal [data-vip-quote-host]');
      Array.prototype.forEach.call(h2, function (x) { x.innerHTML = ''; });
      return;
    }
    if ((el = t.closest('[data-gift-open]'))) {
      e.preventDefault();
      var d = String(el.getAttribute('data-gift-open')).split(':');
      giftOpen(d[0], d[1], d.slice(2).join(':'));
      return;
    }
    if ((el = t.closest('[data-gift-close]'))) { e.preventDefault(); closeGift(); return; }
    if ((el = t.closest('[data-giftbuy]'))) { e.preventDefault(); giftBuy(el.getAttribute('data-giftbuy')); return; }
    if ((el = t.closest('[data-giftsend]'))) { e.preventDefault(); giftSend(el.getAttribute('data-giftsend')); return; }
    if ((el = t.closest('[data-sechire]'))) { e.preventDefault(); secHire(el.getAttribute('data-sechire')); return; }
    if ((el = t.closest('[data-secup]'))) { e.preventDefault(); secBuyUp(el.getAttribute('data-secup')); return; }
    if ((el = t.closest('[data-sec-select]'))) { e.preventDefault(); hqSecSelect(el.getAttribute('data-sec-select')); return; }
    if ((el = t.closest('[data-sec-fire]'))) { e.preventDefault(); secFire(el.getAttribute('data-sec-fire')); return; }
    if ((el = t.closest('[data-sec-replace]'))) {      /* 🔁 비서 교체 — 상점이 아니라 이 방의 고용 목록으로 (2026-12-02) */
      e.preventDefault();
      var secH = document.getElementById('secHireIn');
      if (secH && secH.scrollIntoView) { try { secH.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (eS2) {} }
      return;
    }
    if ((el = t.closest('[data-sec-ask]'))) { e.preventDefault(); secAsk(el.getAttribute('data-sec-ask')); return; }
    if ((el = t.closest('[data-staff-next-recommendation]'))) { e.preventDefault(); staffHandleNextClick(el); return; }
    if ((el = t.closest('[data-sec-send]'))) { e.preventDefault(); secFreeAsk(); return; }
    if ((el = t.closest('[data-sec-order]'))) {
      e.preventDefault();
      var i = Number(el.getAttribute('data-sec-order')), st = secState();
      if (st.orders && st.orders[i]) { st.orders[i].done = st.orders[i].done ? 0 : 1; shopSave(); paintSecRoom(); }
      return;
    }
    if ((el = t.closest('[data-advhire]'))) { e.preventDefault(); advHire(el.getAttribute('data-advhire')); return; }
    /* ❤️ 12차 — 비서·고문 충성심 즉시 관리 (격려 · 성과금) */
    if ((el = t.closest('[data-loyal-care]'))) {
      e.preventDefault();
      var lk = el.getAttribute('data-loyal-care'), lid = el.getAttribute('data-loyal-id') || '';
      var add = staffCare(lk, lid);
      if (lk === 'sec') { try { paintSecRoom(); } catch (e1) {} } else { try { paintAdvRoom(); } catch (e2) {} }
      hqToast(add !== null
        ? '💐 격려 완료 — 충성심 +' + add + '%p → ' + (lk === 'sec' ? secLoyal() : advLoyal(lid)) + '% (무료 · 하루 1회)'
        : '💐 오늘 이미 격려했거나 현재 고용된 사람이 아닙니다', add !== null ? 'ok' : 'warn');
      return;
    }
    if ((el = t.closest('[data-loyal-pay]'))) {
      e.preventDefault();
      var pk2 = el.getAttribute('data-loyal-pay'), pid2 = el.getAttribute('data-loyal-id') || '';
      var pin2 = document.querySelector('[data-loyal-pay-in="' + pk2 + '"]');
      staffPayBonus(pk2, pid2, pin2 ? pin2.value : 0);
      if (pin2) pin2.value = '';
      return;
    }
    if ((el = t.closest('[data-adv-fire]'))) { e.preventDefault(); advFire(el.getAttribute('data-adv-fire')); return; }
    if ((el = t.closest('[data-adv-fig]'))) {
      e.preventDefault();
      advSel = Number(el.getAttribute('data-adv-fig')) || 0;
      paintAdvRoom();
      return;
    }
    if ((el = t.closest('[data-adv-team-approval]'))) { e.preventDefault(); advTeamApplyClick(el); return; }
    if ((el = t.closest('[data-adv-ask]'))) { e.preventDefault(); advAsk(el.getAttribute('data-adv-ask')); return; }
    if ((el = t.closest('[data-adv-send]'))) { e.preventDefault(); advFreeAsk(); return; }
    if ((el = t.closest('[data-adv-join]'))) { e.preventDefault(); advJoinToggle(); return; }
    if ((el = t.closest('[data-roombuy]'))) { e.preventDefault(); roomBuy(el.getAttribute('data-roombuy')); return; }
    if ((el = t.closest('[data-room-scroll]'))) {     /* 🛍️ 방 안 상점 섹션으로 스크롤 (2026-12-01) */
      e.preventDefault();
      var tgt = document.getElementById(el.getAttribute('data-room-scroll'));
      if (tgt && tgt.scrollIntoView) { try { tgt.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (eR) {} }
      return;
    }
    if ((el = t.closest('[data-hr-pay]'))) { e.preventDefault(); hrPay(el.getAttribute('data-hr-pay')); return; }
    if ((el = t.closest('[data-hr-promote]'))) { e.preventDefault(); hrPromote(el.getAttribute('data-hr-promote')); return; }
    if ((el = t.closest('[data-hr-fire]'))) { e.preventDefault(); fireCrew(el.getAttribute('data-hr-fire')); return; }
    if ((el = t.closest('[data-hr-hire]'))) { e.preventDefault(); advHire(el.getAttribute('data-hr-hire')); return; }
    if ((el = t.closest('[data-fire]'))) { e.preventDefault(); fireCrew(el.getAttribute('data-fire')); return; }
    if ((el = t.closest('[data-scout-sec]'))) { e.preventDefault(); scoutSec(el.getAttribute('data-scout-sec')); return; }
    if ((el = t.closest('[data-scout-adv]'))) { e.preventDefault(); scoutAdv(el.getAttribute('data-scout-adv')); return; }
    /* 9차-fix — 은행 상단 [대출 한도]는 VIP 상담실이 아니라 은행 창 안 대출 섹션으로 이동·포커스 */
    if ((el = t.closest('[data-bank-jump-loan]'))) {
      e.preventDefault(); e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
      try {
        var broot = el.closest('[data-bank]') || document;
        var lb = broot.querySelector('[data-bk="loan"]');
        var card = lb ? (lb.closest('.bank-card,.bk-card,.bank-c') || lb.parentElement) : null;
        var lin = broot.querySelector('[data-bank-in="loan"]');
        var opb = lin ? (lin.closest('.bank-op') || lin.parentElement) : null;
        var jump = opb || card;
        if (jump) {
          try { jump.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
          catch (e3) { jump.scrollIntoView(); }
        }
        var fl = [];
        if (card) fl.push(card);
        if (opb && opb !== card) fl.push(opb);
        fl.forEach(function (n) { n.classList.add('bank-flash'); });
        if (fl.length) setTimeout(function () { fl.forEach(function (n) { n.classList.remove('bank-flash'); }); }, 2400);
        if (lin) { try { lin.focus({ preventScroll: true }); } catch (e4) { try { lin.focus(); } catch (e5) {} } }
      } catch (err) {}
      return;
    }
    if ((el = t.closest('[data-pb-ask]'))) {
      e.preventDefault();
      try { pbAddRel(1, '상담'); } catch (err) {}
      var quick = el.getAttribute('data-pb-ask');
      if (quick === 'ins') insShowQuote(insQuoteHost(), insAnswersHTML());
      else if (quick === 'insq') openInsQuote('down');
      return;
    }
  });
document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
    var a = document.activeElement;
    if (!a) return;
    if (a.id === 'vipQIn') { e.preventDefault(); vipFreeAsk(); }
    else if (a.id === 'secQIn') { e.preventDefault(); secFreeAsk(); }
    else if (a.id === 'advQIn') { e.preventDefault(); advFreeAsk(); }
  });
setTimeout(function () { try { secRiskAlert(); } catch (e) {} }, 5200);
setTimeout(function () {
    try { if (insState().act.length) { insSettle(); shopSave(); } } catch (e) {}
  }, 1500);
});
