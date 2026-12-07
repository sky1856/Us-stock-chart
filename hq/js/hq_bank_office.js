/* ChoKo QUANT 가상사옥 — hq_bank_office
   hq/index.html 단일 파일(연계모듈 분리·경량화 2026-12-01)에서 기능별로 분리한 모듈.
   은행(예금·대출·파산) · PB 김서연 · 배틀 · 퀴즈 · 전용 사무실 · 매각 · 창업 · 순위
   · 이 파일은 '선언'만 담는다(FunctionDeclaration·VariableDeclaration·ClassDeclaration).
   · 원본에서 이 구간에 있던 실행문은 파일 끝 __HQ_BOOT 큐로 옮겼고, hq_boot.js 가 마지막에
     모든 모듈의 선언이 준비된 뒤 원래 순서대로 실행한다(원본 IIFE 와 같은 실행 시점). */
'use strict';

  /* ══ 🏦 초코퀀트 은행 ══════════════════════════════════════════════════════
     · 실제 좌표: 부산 남구 문현금융로 30 · BNK부산은행 본점 (네이버 지도 연결)
     · 직급별 대출 한도 — 사원 0 G(대출 불가) · 선임 2,000 G · 책임 5,000 G · 수석 10,000 G
       · 팀장/부서장/실장/부사장 20,000 G · 창업 대표 35,000 G
     · 예금 +0.15%/일(한도 50,000 G) · 대출 +0.4%/일 → 일일 정산(bankSettle)에서 자동 반영
     · 파산: 일일 정산 후 순자산(현금+예금−대출원리금) ≤ −5,000 G → 전액 청산 후 사원 · 회생 지원금 3,000 G
     · 현금 = HQ_BASE + 총수익 − 구매 + 보너스 + cashAdj + bank.cash  (bank.cash = 은행과 오간 현금 누계) */
    var BANK_LOC;
    var BANK_LAT, BANK_LNG;   /* BNK부산은행 본점 좌표(지도 팝업용) */
    var BANK_RUIN, BANK_RESCUE;
  /* 파산 안전망 보험(insRuinShield) 회생 지원금 — 계산·토스트·이력·보장 문구가 모두 이 상수 하나를 쓴다 */
    var INS_RUIN_PAY;
  /* 2026-11-29 밸런스 — 예금 하루 +0.15% (예치 한도 50,000 G) · 대출 하루 +0.4% */
  /* 2026-11-29 8차 금리 밸런스 — 보통예금 0.02%/일 · 7일 정기 0.035% · 30일 정기 0.05% + 이자소득세 15.4%
     → 모든 안내 문구는 아래 상수에서 동적 생성한다(하드코딩 금지). */
    var BANK_DEP_RATE, BANK_LOAN_RATE, BANK_DEP_CAP;
    var BANK_TAX;                                   /* 이자소득세 15.4% 원천징수 */
    var BANK_TD;
    var BANK_TD_BREAK;                             /* 중도해지 0.01%/일 재계산 */
  function bankPct(r) { var v = hqNum(r) * 100; return (v === Math.round(v) ? v.toFixed(0) : v.toFixed(2)) + '%'; }
  function bankRateText() {
    return '보통예금 +' + bankPct(BANK_DEP_RATE) + '/일 · 7일 정기 +' + bankPct(BANK_TD[0].r)
      + '/일 · 30일 정기 +' + bankPct(BANK_TD[1].r) + '/일 · 대출 +' + bankPct(BANK_LOAN_RATE) + '/일';
  }
  function bankTaxText() { return '이자소득세 ' + (BANK_TAX * 100).toFixed(1) + '%'; }
  function bankCapText() { return '보호 한도 ' + hqGold(BANK_DEP_CAP); }
  function tdInfo(days) { for (var i = 0; i < BANK_TD.length; i++) if (BANK_TD[i].d === Number(days)) return BANK_TD[i]; return null; }
  function bankDateAdd(days) {
    var d = new Date(quizToday() + 'T00:00:00');
    d.setDate(d.getDate() + Number(days));
    return d.toISOString().slice(0, 10);
  }

  function bank() {
    if (!SHOP.bank || typeof SHOP.bank !== 'object') SHOP.bank = {};
    var b = SHOP.bank;
    b.dep = Math.max(0, hqNum(b.dep));
    b.loan = Math.max(0, hqNum(b.loan));
    b.cash = hqNum(b.cash);
    return b;
  }
  function bankDep() { return bank().dep; }
  function bankLoan() { return bank().loan; }
  /* 📜 정기예금 평가액 — 원금 + 경과일 이자(세후). bankNetWorth·총순자산·서버 deposit 이 모두 이 값을 쓴다.
     🛠️ P0-8 (2026-11-30) — 정기예금을 총순자산에서 빼먹는 바람에 만기가 긴 예금을 든 사람이
     하루 만에 파산하던 버그. (전에는 예치한 돈이 자산에서 사라져 보였다) */
  function bankTdValue() {
    var b = bank(), v = 0;
    (Array.isArray(b.td) ? b.td : []).forEach(function (t) {
      var amt = hqNum(t.amt), r = hqNum(t.r), d = hqNum(t.d);
      if (!(amt > 0)) return;
      var start = String(t.s || '');
      var held = 0;
      if (/^\d{4}-\d{2}-\d{2}$/.test(start)) {
        held = Math.round((Date.parse(quizToday()) - Date.parse(start)) / 86400000);
        if (!isFinite(held) || held < 0) held = 0;
        if (d > 0 && held > d) held = d;
      }
      var gross = amt * r * held;
      v += amt + gross * (1 - BANK_TAX);
    });
    return bankRound(v);
  }
  /* 서버 순위표·화면에 올리는 '예금' = 보통예금 + 정기예금 평가액 */
  function bankDepAll() { return bankRound(bankDep() + bankTdValue()); }
  function bankRound(v) { return Math.round(hqNum(v) * 100) / 100; }
  /* 직급별 대출 한도 — 사원은 0 G (빌려서 1초 만에 창업하는 꼼수 원천 차단) */
  function bankLimit() {
    /* 4차 ③ — 김서연 PB 친분도 단계별 한도 확대 (지인 ×1.0 → 패밀리 ×1.3). 사원 0 G 은 유지. */
    var base;
    if (SHOP.company) base = 35000;                       /* 창업 대표 */
    else {
      var t = myRank();
      if (/회장|대표/.test(t)) base = 35000;
      else {
        var L = { '선임': 2000, '책임': 5000, '수석': 10000,
                  '팀장': 20000, '부서장': 20000, '실장': 20000, '부사장': 20000 };
        base = hqNum(L[t]);
      }
    }
    if (base <= 0) return 0;
    var mul = 1;
    try { mul = pbLoanMul(); } catch (e) { mul = 1; }
    try { mul *= (1 + charismaBonus().loan); } catch (e) {}     /* ✨ 매력 — 대출 한도 추가 우대 */
    return Math.round(base * mul);
  }
  /* 순자산 = 현금(floor 없음) + 예금(보통+정기) − 대출원리금 */
  function bankNetWorth() { return bankRound(shopCashRaw() + bankDep() + bankTdValue() - bankLoan()); }
  /* 창업 가능 금액 = 현금 − 미상환 대출원리금 */
  function freeCash() { return bankRound(shopBalance() - bankLoan()); }

  /* ── 일일 정산 — 예금 +0.15%(한도 50,000 G) · 대출 +0.4% ───────────────── */
  function bankSettle() {
    var today = quizToday(), b = bank();
    if (SHOP.bankDay === today) return null;
    /* 🩹 C1 수리 (4차) — 미접속으로 이자를 피하지 못하게 경과일수만큼 정산한다(최대 30일).
       · 예전에는 문자열 비교 후 '1일치'만 정산 → 10일 미접속 = 10일 이자 회피 = 대출 무료화 꼼수. */
    var prevDay = SHOP.bankDay || today;
    var gap = Math.round((Date.parse(today) - Date.parse(String(prevDay))) / 86400000);
    if (!isFinite(gap) || gap < 1) gap = 1;
    gap = Math.min(30, gap);
    SHOP.bankDay = today;
    var loanRate = BANK_LOAN_RATE;
    try { loanRate = bankLoanRateNow(); } catch (e) { loanRate = BANK_LOAN_RATE; }
    /* ① 보통예금 이자 → ② 이자소득세 원천징수 → ③ 대출 이자 (경과일 반복) */
    var dGross = 0, dTax = 0, dInt = 0, lInt = 0;
    for (var gi = 0; gi < gap; gi++) {
      var g1 = bankRound(b.dep * BANK_DEP_RATE);
      var t1 = bankRound(g1 * BANK_TAX);
      dGross = bankRound(dGross + g1);
      dTax = bankRound(dTax + t1);
      dInt = bankRound(dInt + g1 - t1);
      b.dep = bankRound(b.dep + g1 - t1);
      var li = bankRound(b.loan * loanRate);
      lInt = bankRound(lInt + li);
      b.loan = bankRound(b.loan + li);
      b.tax = bankRound(hqNum(b.tax) + t1);
    }
    b.days = gap;
    try { insSettle(); } catch (e) {}
    /* ④ 정기예금 만기 — 원리금 자동 입금 + 영수증(b.done) */
    var done = [], keep = [];
    (Array.isArray(b.td) ? b.td : []).forEach(function (t) {
      if (String(today) >= String(t.e)) {
        var g = bankRound(hqNum(t.amt) * hqNum(t.r) * hqNum(t.d));
        var tx = bankRound(g * BANK_TAX), net = bankRound(g - tx);
        b.dep = bankRound(b.dep + hqNum(t.amt) + net);
        b.tax = bankRound(hqNum(b.tax) + tx);
        done.push({ id: t.id, day: today, amt: hqNum(t.amt), d: hqNum(t.d), gross: g, tax: tx, net: net });
      } else keep.push(t);
    });
    b.td = keep;
    if (done.length) {
      b.done = (Array.isArray(b.done) ? b.done : []).concat(done).slice(-12);
      var d0 = done[0];
      setTimeout(function () {
        hqToast('🏦 정기예금 만기 — 원금 ' + hqGold(d0.amt) + ' + 세후 이자 ' + hqGold(d0.net)
          + ' 입금 (' + bankTaxText() + ' ' + hqGold(d0.tax) + ')', 'ok');
      }, 2600);
    }
    b.last = { day: today, dInt: dInt, dTax: dTax, dGross: dGross, lInt: lInt, tdDone: done.length,
               tdNet: done.reduce(function (s, x) { return s + x.net; }, 0), dep: b.dep, loan: b.loan };
    b.hist = (Array.isArray(b.hist) ? b.hist : []).concat([b.last]).slice(-12);
    shopSave();
    return b.last;
  }
  /* 🔴 P0 (2026-11-29) — 파산은 '현금+예금−대출'이 아니라 **총순자산**으로 판정한다.
     · 대출로 주식·사무실·팀원을 사면 자산이 사라진 것처럼 보여 즉시 파산하던 버그 수정.
     · 기준은 순위표·게스트룸과 같은 hqTotalNet() 하나. */
  function bankRuinCheck() {
    if (adminMode()) return false;                        /* 👑 관리자 모드 — 파산 면제 */
    if (bank().exempt) return false;
    if (hqTotalNet() <= BANK_RUIN) {
      /* 🚑 4차 — 파산 긴급 안전망이 있으면 청산 대신 1회 회생 (대출 30% 탕감 + 지원금 1,500) */
      try { if (insRuinShield()) return false; } catch (e) {}
      return true;
    }
    return false;
  }

  /* ── 💀 파산 선고 · 전액 청산 · 사원 회생 ─────────────────────────────── */
  function bankDeclare(mode) {
    var b = bank();
    var lost = {
      company: SHOP.company || '',
      office: (SHOP.office && SHOP.office !== 'default') ? officeOf(SHOP.office).nm : '',
      crew: (SHOP.crew || []).length,
      furn: Object.keys(SHOP.furn || {}).length,
      books: Object.keys(SHOP.booksOwn || {}).length,
      offices: Object.keys(SHOP.offices || {}).length,
      dep: bankDepAll(), loan: b.loan, net: hqTotalNet(),
      earn: hqNum(SHOP.earn), items: Object.keys(SHOP.items || {}).length,
      sec: (SHOP.sec && SHOP.sec.emp) ? 1 : 0, adv: (SHOP.adv && Array.isArray(SHOP.adv.list)) ? SHOP.adv.list.length : 0,
      cars: (SHOP.motors && Array.isArray(SHOP.motors.cars)) ? SHOP.motors.cars.length : 0,
      equity: Object.keys(SHOP.equity || {}).length
    };
    /* 🛠️ 1조 P0-3 (2026-11-30) — 파산은 '전액 청산'이어야 한다.
       전에는 회사·사무실·팀원·예금만 지우고 SHOP.earn(일급·퀴즈·이자로 모은 현금성 수입)·
       아이템·보조템·부서·사람·비서·고문·차량·지분·보험이 그대로 남아 지갑이 줄지 않았다.
       이제 모든 보유 항을 지우고 회생 지원금 3,000 G 만 남긴다. */
    var keepHall = {};
    try { keepHall = JSON.parse(JSON.stringify((SHOP.ck6 && SHOP.ck6.hall) || {})); } catch (e) { keepHall = {}; }
    SHOP.company = '';
    SHOP.offices = {}; SHOP.office = 'default';
    SHOP.furn = {}; SHOP.books = {}; SHOP.booksOwn = {}; SHOP.items = {};
    SHOP.crew = []; SHOP.people = []; SHOP.depts = [];
    SHOP.crewPnl = {}; SHOP.crewXp = {}; SHOP.crewNames = {}; SHOP.crewDay = '';
    try { SHOP.sec = {}; } catch (e) {}
    try { SHOP.adv = {}; } catch (e) {}
    try { SHOP.motors = {}; } catch (e) {}
    try { SHOP.equity = {}; } catch (e) {}
    SHOP.ck6 = { hall: keepHall };            /* 명예의 전당만 누적 기록으로 남긴다 */
    try { SHOP.myXpBonus = 0; SHOP.myLvPnl = 0; } catch (e) {}
    try { insOnBankrupt(); } catch (e) {}    /* 4차 — 보험은 가입만 소멸 */
    SHOP.bank = { dep: 0, loan: 0, cash: 0, exempt: 0, hist: [] };
    SHOP.spent = 0; SHOP.bonus = 0; SHOP.prize = 0; SHOP.pnlCut = 0;
    SHOP.earn = 0; SHOP.salarySum = 0;        /* 현금성 수입도 전액 청산 */
    SHOP.cashAdj = BANK_RESCUE - HQ_BASE;                 /* 사원 · 회생 지원금 3,000 G */
    SHOP.bankrupts = hqNum(SHOP.bankrupts) + 1;
    SHOP.at = new Date().toISOString();
    /* P1 (2026-11-29) — 파산 청산 시각 기록 (검색기 P0-2 와 연동) */
    SHOP.resetAt = Date.now();
    try { applyOffice('default'); } catch (e) {}
    shopSave();
    try { paintShop(); } catch (e) {}
    try { if (typeof lbPush === 'function') lbPush(true); } catch (e) {}
    showBankrupt(lost, mode);
  }
  function showBankrupt(lost, mode) {
    var m = document.getElementById('bankruptModal');
    var body = document.getElementById('bkBody');
    if (body) {
      var rows = [
        ['🏢 회사', lost.company || '없음'],
        ['🏛️ 사무실', lost.office || '본사'],
        ['👥 AI 팀원', lost.crew + '명'],
        ['🛋️ 가구', lost.furn + '개'],
        ['📘 교본 · 🎒 아이템', lost.books + '권 · ' + hqNum(lost.items) + '개'],
        ['💼 비서 · 🎯 고문', hqNum(lost.sec) + '명 · ' + hqNum(lost.adv) + '명'],
        ['🏎️ 차량 · 📈 지분', hqNum(lost.cars) + '대 · ' + hqNum(lost.equity) + '곳'],
        ['💰 현금성 수입', hqGold(hqNum(lost.earn))],
        ['🏦 예금(보통+정기)', hqGold(lost.dep)],
        ['💳 대출원리금', hqGold(lost.loan)],
        ['📊 최종 순자산', hqSigned(lost.net)]
      ];
      body.innerHTML = '<div class="bk-list">' + rows.map(function (r) {
        return '<span>' + r[0] + ' <b>' + esc(String(r[1])) + '</b></span>';
      }).join('') + '</div>'
        + '<div class="bk-res">' + (mode === 'test' ? '👑 관리자 모드 파산 테스트 — ' : '')
        + '전액 청산 · 🏛️ 본사 복귀 완료<br>이제 <b>사원</b>으로 다시 시작합니다 · 회생 지원금 <b>'
        + hqGold(BANK_RESCUE) + '</b></div>';
    }
    if (m) { m.classList.add('open'); m.setAttribute('aria-hidden', 'false'); }
    hqToast('💀 파산 선고 — 순자산 ' + hqSigned(lost.net) + ' · 전액 청산 후 사원으로 회생했습니다 (지원금 '
      + hqGold(BANK_RESCUE) + ')', 'warn');
  }
  function closeBankrupt() {
    var m = document.getElementById('bankruptModal');
    if (!m) return;
    m.classList.remove('open');
    m.setAttribute('aria-hidden', 'true');
  }

  /* ── 🏦 은행 섹션 마크업 · 페인트 (상점·라운지 두 모달 공용) ──────────── */
  function bankMarkup() {
    return '<div class="pb-card">'
      + '<span class="pb-av"><img alt="" src="assets/bank/pb-kimseoyeon.webp"></span>'
      + '<span class="pb-body"><b>김서연</b><em>수석 PB · 전담 상담</em>'
      + '<span class="pb-say" data-pb-say>—</span>'
      + '<span class="pb-acts"><button type="button" class="alt" data-bank-jump-loan="1">대출 한도</button>'
      + '<button type="button" data-pb-open="1">💎 VIP 상담실 입장</button></span></span></div>'
      + '<div data-pb-rel></div>'
      + '<div class="bank-h">🏦 초코퀀트 은행 <em>' + esc(bankRateText()) + '</em></div>'
      + '<div class="bank-loc"><span>📍 초코퀀트 중앙은행 <b>부산 남구 문현금융로 30 · BNK부산은행 본점</b></span>'
      + '<a class="bank-map" href="' + naverMap(BANK_LOC) + '" data-map-office="bank" target="_blank" rel="noopener noreferrer"'
      + ' title="회의실 안 지도 팝업으로 보기">🗺️ 지도 보기</a></div>'
      + '<div class="ins-wrap" data-insure></div>'
      + '<div class="bank-grid">'
      + '<div class="bank-c"><span>🪙 현금(지갑)</span><b data-bk="cash">—</b><i>바로 쓸 수 있는 돈</i></div>'
      + '<div class="bank-c mid"><span>🏦 예금</span><b data-bk="dep">—</b><i>보통 +' + bankPct(BANK_DEP_RATE) + '/일 · ' + bankCapText() + '</i></div>'
      + '<div class="bank-c debt"><span>💳 대출 원리금</span><b data-bk="loan">—</b><i>+'
      + bankPct(BANK_LOAN_RATE) + '/일</i></div>'
      + '<div class="bank-c net"><span>📊 총순자산</span><b data-bk="net">—</b><i data-bk="netsub">현금+예금−대출+주식+자산</i></div>'
      + '</div>'
      + '<div class="bank-op"><div class="bo-h">🏦 보통예금 <em>입금·출금 자유 · +' + bankPct(BANK_DEP_RATE)
      + '/일 · ' + bankCapText() + ' · ' + bankTaxText() + '</em></div>'
      + '<div class="bo-row"><input data-bank-in="dep" type="number" min="0" step="100" inputmode="numeric"'
      + ' placeholder="금액 (예: 1000)" aria-label="예금 금액">'
      + '<button type="button" data-bank-act="dep">입금</button>'
      + '<button type="button" class="alt" data-bank-act="wd">출금</button></div>'
      + '<div class="bo-quick"><button type="button" data-bank-act="depAll">현금 전액 입금</button>'
      + '<button type="button" data-bank-act="wdAll">예금 전액 출금</button></div></div>'
      + '<div class="bank-td"><div class="td-h">📜 정기예금 <em>기간을 묶으면 금리가 더 높습니다 · ' + bankTaxText() + ' 원천징수</em></div>'
      + '<div class="bo-row"><input data-bank-in="td" type="number" min="0" step="100" inputmode="numeric"'
      + ' placeholder="가입 금액 (예: 5000)" aria-label="정기예금 금액"></div>'
      + '<div class="td-cards">'
      + BANK_TD.map(function (t) {
          return '<div class="td-c"><b>' + t.d + '일 정기</b><i>+' + bankPct(t.r) + '/일 · 최소 ' + hqGold(t.min)
            + ' · 100 G당 세후 ' + hqGold(bankRound(100 * t.r * t.d * (1 - BANK_TAX))) + '</i>'
            + '<button type="button" data-bank-td="' + t.d + '">' + t.d + '일 가입</button></div>';
        }).join('') + '</div>'
      + '<div class="td-list" data-bk="tdlist">—</div></div>'
      + '<div class="bank-op"><div class="bo-h">💳 대출 <em>한도 내 · +' + bankPct(BANK_LOAN_RATE) + '/일 이자</em></div>'
      + '<div class="bo-row"><input data-bank-in="loan" type="number" min="0" step="100" inputmode="numeric"'
      + ' placeholder="금액 (예: 2000)" aria-label="대출 금액">'
      + '<button type="button" data-bank-act="loan">대출</button>'
      + '<button type="button" class="alt" data-bank-act="repay">상환</button></div>'
      + '<div class="bo-quick"><button type="button" data-bank-act="loanMax">한도까지 대출</button>'
      + '<button type="button" data-bank-act="repayAll">전액 상환</button></div>'
      + '<div class="bank-last" data-bk="last">—</div></div>'
      + '<div class="bank-lim" data-bk="lim"></div>'
      + '<div class="bank-note">💀 일일 정산 후 <b>총순자산(현금 + 예금 − 대출원리금 + 주식평가 + 자산가치)</b>이 <u>'
      + hqGold(BANK_RUIN) + ' 이하</u>면 파산 선고 — 회사·사무실·가구·AI 팀원·교본·대출/예금 전액 청산 후 <b>사원 · 회생 지원금 '
      + hqGold(BANK_RESCUE) + '</b>으로 재시작합니다.</div>';
  }
  function paintBank() {
    var roots = document.querySelectorAll('[data-bank]');
    if (!roots.length) return;
    var b = bank(), cash = shopBalance(), net = bankNetWorth(), lim = bankLimit(), rank = myRank();
    var limLeft = Math.max(0, bankRound(lim - b.loan));
    Array.prototype.forEach.call(roots, function (el) {
      if (el.getAttribute('data-built') !== '1') {
        el.innerHTML = bankMarkup();
        el.setAttribute('data-built', '1');
      }
      var set = function (k, v) { var t = el.querySelector('[data-bk="' + k + '"]'); if (t) t.innerHTML = v; };
      set('cash', shopCashRaw() < 0
        ? '<span class="on-debt">' + hqSigned(shopCashRaw()) + ' · 부채</span>'
        : hqGold(cash));
      set('dep', hqGold(b.dep));
      set('loan', hqGold(b.loan));
      var totNet = hqTotalNet();
      var netEl = el.querySelector('[data-bk="net"]');
      if (netEl) {
        netEl.innerHTML = hqSigned(totNet);
        netEl.className = (totNet >= 0 ? 'up' : 'down');
      }
      set('netsub', totNet > BANK_RUIN ? '은행 순자산 ' + hqSigned(net) + ' · 파산 기준 ' + hqGold(BANK_RUIN) : '💀 파산 기준 초과');
      var pbSay = el.querySelector('[data-pb-say]');
      if (pbSay) pbSay.textContent = pbLine();
      var tdHost = el.querySelector('[data-bk="tdlist"]');
      if (tdHost) {
        var tds = Array.isArray(b.td) ? b.td : [];
        tdHost.innerHTML = tds.length ? tds.map(function (t) {
          var left = Math.max(0, Math.round((Date.parse(t.e) - Date.parse(quizToday())) / 86400000));
          return '<div class="td-row"><b>' + t.d + '일</b> ' + hqGold(t.amt) + ' · +' + bankPct(t.r) + '/일'
            + '<em>' + (left > 0 ? '만기 D-' + left : '만기 도래') + ' · ' + esc(t.e) + '</em>'
            + '<button type="button" data-bank-tdx="' + t.id + '">중도해지</button></div>';
        }).join('') : '<span class="rs-none" style="font-size:10px">가입한 정기예금이 없습니다 — 묶어 둘 돈이 있다면 위에서 가입하세요.</span>';
      }
      set('last', (hqNum(SHOP.bankrupts) ? '💀 회생 ' + hqNum(SHOP.bankrupts) + '회 · ' : '')
        + (b.last && b.last.day
          ? '최근 정산 ' + esc(String(b.last.day)) + ' · 보통예금 세전 +' + hqGold(b.last.dGross || 0)
            + ' · 세금 −' + hqGold(b.last.dTax || 0) + ' · 세후 +' + hqGold(b.last.dInt)
            + ' · 대출 이자 −' + hqGold(b.last.lInt)
            + (b.last.tdDone ? ' · 정기 만기 ' + b.last.tdDone + '건 세후 +' + hqGold(b.last.tdNet) : '')
          : '아직 정산 전 — 다음 접속일 정산에서 이자가 붙습니다'));
      var limEl = el.querySelector('[data-bk="lim"]');
      if (limEl) {
        var rows = [['사원', 0], ['선임', 2000], ['책임', 5000], ['수석', 10000],
                    ['팀장~부사장', 20000], ['창업 대표', 35000]];
        limEl.innerHTML = '<i class="me">' + esc(SHOP.company ? '창업 대표' : rank) + ' · 한도 ' + hqGold(lim)
          + ' · 남은 한도 ' + hqGold(limLeft) + '</i>'
          + rows.map(function (r) {
              return '<i' + (hqNum(r[1]) <= 0 ? ' class="zero"' : '') + '>' + r[0] + ' ' + hqGold(r[1]) + '</i>';
            }).join('');
      }
      var off = function (act, v) {
        var x = el.querySelector('[data-bank-act="' + act + '"]');
        if (x) x.setAttribute('aria-disabled', v ? 'true' : 'false');
      };
      off('dep', cash <= 0); off('depAll', cash <= 0);
      off('wd', b.dep <= 0); off('wdAll', b.dep <= 0);
      off('loan', limLeft <= 0); off('loanMax', limLeft <= 0);
      off('repay', b.loan <= 0 || cash <= 0); off('repayAll', b.loan <= 0 || cash <= 0);
      try { paintInsure(el); } catch (e) {}
      try {
        var relH = el.querySelector('[data-pb-rel]');
        if (relH) relH.innerHTML = pbGaugeHTML() + '<div class="pb-rel"><span>💼 <b>' + pbRelName() + '</b> · ' + esc(pbNextHint())
          + '</span></div>';
      } catch (e) {}
      try { bumpTinyFonts(document.getElementById('bankModal')); } catch (e) {}
    });
  }
  /* ── 🏦 정기예금 가입 · 중도해지 ──────────────────────────────────── */
  function tdOpen(days, root) {
    var t = tdInfo(days);
    if (!t) return;
    var b = bank(), amt = bankAmt(root, 'td');
    if (!(amt > 0)) { hqToast('🏦 정기예금 금액을 적어 주세요 — 예금 잔액 ' + hqGold(b.dep), 'warn'); return; }
    if (amt < t.min) { hqToast('🏦 ' + t.d + '일 정기 최소 가입 ' + hqGold(t.min) + ' — 입력 ' + hqGold(amt), 'warn'); return; }
    if (amt > b.dep + 1e-9) { hqToast('예금이 부족합니다 — 예금 잔액 ' + hqGold(b.dep), 'warn'); return; }
    b.dep = bankRound(b.dep - amt);
    b.td = (Array.isArray(b.td) ? b.td : []).concat([{
      id: 'td' + Date.now().toString(36), d: t.d, r: t.r, amt: amt,
      s: quizToday(), e: bankDateAdd(t.d)
    }]);
    shopSave(); paintBank(); paintShop();
    hqToast('🏦 ' + t.d + '일 정기예금 ' + hqGold(amt) + ' 가입 — 만기 ' + bankDateAdd(t.d)
      + ' · 세전 이자 약 ' + hqGold(bankRound(amt * t.r * t.d)) + ' (세후 약 '
      + hqGold(bankRound(amt * t.r * t.d * (1 - BANK_TAX))) + ')', 'ok');
  }
  function tdCancel(id) {
    var b = bank(), t = null;
    (Array.isArray(b.td) ? b.td : []).forEach(function (x) { if (x.id === id) t = x; });
    if (!t) return;
    var days = Math.max(1, Math.round((Date.parse(quizToday()) - Date.parse(t.s)) / 86400000));
    var g = bankRound(hqNum(t.amt) * BANK_TD_BREAK * days);
    var tx = bankRound(g * BANK_TAX), net = bankRound(g - tx);
    b.td = (b.td || []).filter(function (x) { return x.id !== id; });
    b.dep = bankRound(b.dep + hqNum(t.amt) + net);
    b.tax = bankRound(hqNum(b.tax) + tx);
    shopSave(); paintBank(); paintShop();
    hqToast('🏦 정기예금 중도해지 — 원금 ' + hqGold(t.amt) + ' + 이자 ' + hqGold(net)
      + ' (중도해지 ' + bankPct(BANK_TD_BREAK) + '/일 · ' + days + '일)', 'warn');
  }

  function bankAmt(root, which) {
    var inp = root ? root.querySelector('[data-bank-in="' + which + '"]') : null;
    var v = inp ? Number(inp.value) : NaN;
    return (isFinite(v) && v > 0) ? bankRound(v) : 0;
  }
  /* ── 은행 거래 — 입금·출금·대출·상환·(관리자) 파산 테스트 ─────────────── */
  function bankAct(act, root) {
    var b = bank(), cash = shopBalance();
    var limLeft = Math.max(0, bankRound(bankLimit() - b.loan));
    function done(msg, kind, which) {
      var inp = root ? root.querySelector('[data-bank-in="' + which + '"]') : null;
      if (inp) inp.value = '';
      shopSave();
      try { paintShop(); } catch (e) {}
      try { if (typeof lbPush === 'function') lbPush(true); } catch (e) {}
      hqToast(msg, kind || 'ok');
    }
    if (act === 'dep' || act === 'depAll') {
      var a = (act === 'depAll') ? cash : bankAmt(root, 'dep');
      if (!(a > 0)) { hqToast('입금할 금액을 적어주세요 — 현금 ' + hqGold(cash), 'warn'); return; }
      if (a > cash + 1e-9) { hqToast('현금이 부족합니다 — 보유 ' + hqGold(cash), 'warn'); return; }
      var room = Math.max(0, bankRound(BANK_DEP_CAP - b.dep));
      if (room <= 0) { hqToast('🏦 예금 한도(' + hqGold(BANK_DEP_CAP) + ')가 가득 찼습니다 — 한도까지만 이자가 붙습니다', 'warn'); return; }
      if (a > room + 1e-9) { a = room; }
      b.dep = bankRound(b.dep + a); b.cash = bankRound(b.cash - a);
      done('🏦 예금 ' + hqGold(a) + ' 입금 — 예금 잔액 ' + hqGold(b.dep)
        + (b.dep >= BANK_DEP_CAP - 1e-6 ? ' · 한도 도달' : ''), 'ok', 'dep');
      return;
    }
    if (act === 'wd' || act === 'wdAll') {
      var w = (act === 'wdAll') ? b.dep : bankAmt(root, 'dep');
      if (!(w > 0)) { hqToast('출금할 금액을 적어주세요 — 예금 ' + hqGold(b.dep), 'warn'); return; }
      if (w > b.dep + 1e-9) { hqToast('예금이 부족합니다 — 예금 잔액 ' + hqGold(b.dep), 'warn'); return; }
      b.dep = bankRound(b.dep - w); b.cash = bankRound(b.cash + w);
      done('🏦 예금 ' + hqGold(w) + ' 출금 — 현금 ' + hqGold(shopBalance()), 'ok', 'dep');
      return;
    }
    if (act === 'loan' || act === 'loanMax') {
      var L = (act === 'loanMax') ? limLeft : bankAmt(root, 'loan');
      if (!(L > 0)) {
        hqToast(bankLimit() <= 0
          ? '🏦 사원은 대출 한도가 0 G입니다 — 승진하면 한도가 열립니다 (선임 2,000 G~)'
          : '대출할 금액을 적어주세요 — 남은 한도 ' + hqGold(limLeft), 'warn');
        return;
      }
      if (L > limLeft + 1e-9) {
        hqToast('대출 한도를 넘었습니다 — ' + myRank() + ' 한도 ' + hqGold(bankLimit())
          + ' · 남은 한도 ' + hqGold(limLeft), 'warn');
        return;
      }
      b.loan = bankRound(b.loan + L); b.cash = bankRound(b.cash + L);
      done('💳 대출 ' + hqGold(L) + ' 실행 — 대출원리금 ' + hqGold(b.loan)
        + ' (+' + bankPct(BANK_LOAN_RATE) + '/일 이자)', 'ok', 'loan');
      return;
    }
    if (act === 'repay' || act === 'repayAll') {
      var R = (act === 'repayAll') ? Math.min(b.loan, cash) : bankAmt(root, 'loan');
      if (!(R > 0)) { hqToast(b.loan <= 0 ? '상환할 대출이 없습니다' : '상환할 금액을 적어주세요 — 현금 ' + hqGold(cash), 'warn'); return; }
      if (R > b.loan + 1e-9) { hqToast('대출원리금보다 많이 상환할 수 없습니다 — 대출 ' + hqGold(b.loan), 'warn'); return; }
      if (R > cash + 1e-9) { hqToast('현금이 부족합니다 — 보유 ' + hqGold(cash), 'warn'); return; }
      b.loan = bankRound(b.loan - R); b.cash = bankRound(b.cash - R);
      done('💳 대출 ' + hqGold(R) + ' 상환 — 남은 원리금 ' + hqGold(b.loan) + ' · 현금 ' + hqGold(shopBalance()), 'ok', 'loan');
      return;
    }
    /* 👑 관리자 전용 */
    if (act === 'ruintest') {
      if (!shopIsAdmin()) return;
      b.loan = bankRound(Math.max(b.loan, shopCashRaw() + b.dep - BANK_RUIN + 1));
      shopSave();
      try { paintShop(); } catch (e) {}
      hqToast('👑 파산 테스트 — 순자산 ' + hqSigned(bankNetWorth()) + ' 로 떨어뜨렸습니다', 'warn');
      setTimeout(function () { try { bankDeclare('test'); } catch (e) {} }, 320);
      return;
    }
    if (act === 'exempt') {
      if (!shopIsAdmin()) return;
      b.exempt = b.exempt ? 0 : 1;
      shopSave();
      try { paintShop(); } catch (e) {}
      hqToast(b.exempt ? '🛡️ 파산 면제 ON — 순자산이 떨어져도 파산 선고하지 않습니다'
        : '🛡️ 파산 면제 OFF — 일반 규칙(순자산 −5,000 G 이하 파산)이 적용됩니다', b.exempt ? 'ok' : 'warn');
      return;
    }
    if (act === 'clear') {
      if (!shopIsAdmin()) return;
      b.dep = 0; b.loan = 0; b.cash = 0; b.last = null; b.hist = [];
      shopSave();
      try { paintShop(); } catch (e) {}
      hqToast('🧹 대출·예금을 초기화했습니다 (현금 영향 없음)', 'ok');
      return;
    }
  }
  
  
  /* ── 💼 전담 PB 김서연 — 상태 기반 맞춤 대사 + 7문항 빠른 상담 ────────── */
    var PB_NAME;
  function pbLineBase() {
    var b = bank(), lim = bankLimit(), tot = hqTotalNet();
    var use = lim > 0 ? b.loan / lim : 0;
    var tds = Array.isArray(b.td) ? b.td : [];
    var soon = null;
    tds.forEach(function (t) {
      var left = Math.round((Date.parse(t.e) - Date.parse(quizToday())) / 86400000);
      if (left <= 1 && (!soon || left < soon.left)) soon = { left: left, t: t };
    });
    if (tot <= BANK_RUIN * 2) return '회장님, 총순자산 ' + hqSigned(tot) + '입니다. 파산 기준 ' + hqGold(BANK_RUIN)
      + '까지 여유가 얼마 없어요. 대출 일부를 상환하시는 게 안전합니다.';
    if (soon) return '회장님, ' + soon.t.d + '일 정기 ' + hqGold(soon.t.amt) + '이 ' + (soon.left <= 0 ? '오늘 만기' : '내일 만기')
      + '예요. 세후 이자 약 ' + hqGold(bankRound(soon.t.amt * soon.t.r * soon.t.d * (1 - BANK_TAX))) + '을 받으시고 다시 묶으실까요?';
    if (use >= 0.7) return '회장님, 한도 ' + hqGold(lim) + ' 중 ' + hqGold(b.loan) + '을 쓰셨어요. 하루 이자는 '
      + hqGold(bankRound(b.loan * BANK_LOAN_RATE)) + '입니다. 일부 상환을 권해요.';
    if (lim <= 0) return '회장님, 지금은 대출 한도가 ' + hqGold(0) + '이에요. 승진하시면 한도가 열립니다 — 오늘 퀴즈부터 어떠세요?';
    if (b.dep > 0) return '회장님, 예금 ' + hqGold(b.dep) + '은 보통예금 +' + bankPct(BANK_DEP_RATE)
      + '/일입니다. 30일 정기(+' + bankPct(BANK_TD[1].r) + '/일)로 옮기면 이자가 더 커져요.';
    return '회장님, 오늘 총순자산 ' + hqSigned(tot) + ' · 대출 ' + hqGold(b.loan) + '입니다. 무엇을 도와드릴까요?';
  }

  /* 4차 ①③ — PB 대사에 보험 진행·맞춤 견적·친분도 줄을 덧붙인다 */
  function pbLine() {
    var s = '';
    try { s = pbLineBase(); } catch (e) { s = ''; }
    var extra = '';
    try { extra = insPbLine(); } catch (e) {}
    try { if (mySec()) extra = (extra ? extra + ' · ' : '') + '💼 ' + mySec().nm + ' 대기 중'; } catch (e) {}
    return extra ? (extra + (s ? ' ' + s : '')) : s;
  }

  function pbAnswers(q) {
    if (q === 'ins') { try { return insAnswersHTML(); } catch (e) {} }
    if (q === 'insq') { try { return insQuoteCardHTML(insQuote('down', 30), true); } catch (e) {} }
    var b = bank(), lim = bankLimit(), left = Math.max(0, bankRound(lim - b.loan)), tot = hqTotalNet();
    var dayInt = bankRound(b.loan * BANK_LOAN_RATE);
    if (q === 'limit') return '한도 ' + hqGold(lim) + ' 중 남은 한도는 <b>' + hqGold(left) + '</b>입니다. '
      + '지금 대출 ' + hqGold(b.loan) + '의 하루 이자는 ' + hqGold(dayInt) + '이고, 30일이면 약 '
      + hqGold(bankRound(dayInt * 30)) + '입니다.';
    if (q === 'rate') return '보통예금 <b>+' + bankPct(BANK_DEP_RATE) + '/일</b>, 7일 정기 <b>+'
      + bankPct(BANK_TD[0].r) + '/일</b>, 30일 정기 <b>+' + bankPct(BANK_TD[1].r) + '/일</b>입니다. '
      + bankTaxText() + '를 뺀 세후로 입금됩니다.';
    if (q === 'td') return '예금 ' + hqGold(b.dep) + '을 30일 정기에 넣으면 세전 약 <b>'
      + hqGold(bankRound(b.dep * BANK_TD[1].r * 30)) + '</b>, 세후 약 <b>'
      + hqGold(bankRound(b.dep * BANK_TD[1].r * 30 * (1 - BANK_TAX))) + '</b>입니다. '
      + '7일 정기는 세후 약 ' + hqGold(bankRound(b.dep * BANK_TD[0].r * 7 * (1 - BANK_TAX))) + '입니다.';
    if (q === 'ruin') return '일일 정산 후 <b>총순자산이 ' + hqGold(BANK_RUIN) + ' 이하</b>면 파산입니다. '
      + '회사·사무실·가구·팀원·교본이 전액 청산되고 <b>사원 · 회생 지원금 ' + hqGold(BANK_RESCUE)
      + '</b>으로 다시 시작합니다. 지금 총순자산은 <b>' + hqSigned(tot) + '</b>입니다.';
    if (q === 'start') {
      var need = Math.max(0, coPriceNow() - freeCash());
      return '창업 가능 금액은 <b>' + hqGold(freeCash()) + '</b> (현금 ' + hqGold(shopBalance())
        + ' − 대출원리금 ' + hqGold(b.loan) + ')이고, 창업비는 <b>' + hqGold(coPriceNow())
        + '</b>입니다. ' + (need > 0 ? '약 <b>' + hqGold(need) + '</b> 남았습니다.' : '<b>지금 창업 가능</b>합니다.');
    }
    return '총순자산 <b>' + hqSigned(tot) + '</b> = 현금 ' + hqGold(shopBalance()) + ' + 예금 ' + hqGold(b.dep)
      + ' − 대출 ' + hqGold(b.loan) + ' + 주식평가 ' + hqGold(hqInvestVal()) + ' + 자산 ' + hqGold(assetValueMine()) + '입니다.';
  }
    var PB_QS;
  /* ── 💼 김서연 수석 PB 상담 — 2026-11-29 3차 ⑨⑪ ─────────────────────
     · 질문 버튼이든 자유 질문이든 #pbLog 안의 '한 장 카드'만 통째로 교체한다(아래로 쌓이지 않음).
     · 자유 질문은 hq-ai v40(mode:'negotiate')에 crewName/crewSkill + 내 은행 수치(context)를 함께 보내
       제미나이가 수석 PB 말투로 실시간 답한다. 429·오프라인이면 로컬 PB 규칙 답변으로 폴백한다. */
    var PB_RATE;
    var PB_SKILL;
  function pbContextText() {
    var b = bank(), lim = bankLimit(), left = Math.max(0, bankRound(lim - b.loan)), tot = hqTotalNet();
    return '회장님 현재 수치 — 현금(지갑) ' + hqGold(shopBalance()) + ' · 예금 ' + hqGold(b.dep)
      + ' · 대출 원리금 ' + hqGold(b.loan) + ' · 총순자산 ' + hqSigned(tot)
      + ' · 대출 한도 ' + hqGold(lim) + ' (남은 한도 ' + hqGold(left) + ')'
      + ' · 금리 보통예금 +' + bankPct(BANK_DEP_RATE) + '/일 · 7일 정기 +' + bankPct(BANK_TD[0].r)
      + '/일 · 30일 정기 +' + bankPct(BANK_TD[1].r) + '/일 · 대출 +' + bankPct(BANK_LOAN_RATE) + '/일'
      + ' · 이자소득세 ' + (BANK_TAX * 100).toFixed(1) + '% · 예금 보호 한도 ' + hqGold(BANK_DEP_CAP)
      + ' · 파산 기준 총순자산 ' + hqGold(BANK_RUIN) + ' · 회생 지원금 ' + hqGold(BANK_RESCUE)
      + ' · 창업비 ' + hqGold(coPriceNow()) + ' · 창업 가능 금액 ' + hqGold(freeCash())
      + ' · 내 직급 ' + myRank() + ' · 회사 ' + (SHOP.company || '미창업') + insContextText();
  }
  function paintPb(qLabel, ansHTML, typing) {
    try { var vlog0 = document.getElementById('vipLog'); if (vlog0) paintPbLogInto(vlog0, qLabel, ansHTML, typing); } catch (e) {}
    var log = document.getElementById('pbLog');
    if (!log) return;
    log.innerHTML = '<div class="pb-qa" data-pb-qa>'
      + (qLabel ? '<div class="pb-q-line"><b>🙋 내 질문</b><span>' + esc(qLabel) + '</span></div>' : '')
      + '<div class="pb-a-line' + (typing ? ' typing' : '') + '">'
      + '<b class="pb-a-who">💼 ' + PB_RATE + (typing ? ' · 답변 준비 중' : '') + '</b>'
      + '<div class="pb-a-body">' + (ansHTML || '') + '</div></div></div>';
    log.scrollTop = 0;
  }
  /* 자유 질문 → hq-ai 실시간 응답 (실패하면 null) */
  function pbAskAI(q) {
    return new Promise(function (resolve) {
      if (!HQ_AI_OK || typeof fetch !== 'function') { resolve(null); return; }
      var ctl = (typeof AbortController === 'function') ? new AbortController() : null;
      var timer = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e) {} }, 12000) : null;
      var done = function (v) { if (timer) clearTimeout(timer); resolve(v || null); };
      try {
        fetch(hqAIUrl(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'apikey': SB_KEY, 'Authorization': 'Bearer ' + SB_KEY },
          body: JSON.stringify({
            mode: 'negotiate', kind: 'consult', actionType: 'chat',
            crewName: '김서연 수석 PB', crewSkill: PB_SKILL,
            rank: '수석', lv: 10, loyal: 100, pnl: 0, curSalary: 0, newSalary: 0,
            companyName: SHOP.company || '', decision: null,
            context: pbContextText() + ' ' + ((window.CKQ_CREW && window.CKQ_CREW.context) || ''),
            message: q
          }),
          signal: ctl ? ctl.signal : undefined
        }).then(function (r) {
          if (!r.ok) throw new Error('hq-ai ' + r.status);
          return r.json();
        }).then(function (d) {
          var t = d && typeof d.reply === 'string' ? d.reply.replace(/\s+/g, ' ').trim() : '';
          done(t ? { text: t.slice(0, 700), ai: true } : null);
        }).catch(function () { done(null); });
      } catch (e) { done(null); }
    });
  }
  /* 오프라인·429 폴백 — 규칙 기반 PB 답변 (지금 수치 그대로) */
  function pbFreeLocal(q) {
    var t = String(q || '');
    if (/대출|한도|신용|상환|원리금|이자.*대출/.test(t)) return pbAnswers('limit');
    if (/정기|만기|묶/.test(t)) return pbAnswers('td');
    if (/예금|금리|이자|적금|예치/.test(t)) return pbAnswers('rate');
    if (/파산|워크아웃|회생|빚|채무/.test(t)) return pbAnswers('ruin');
    if (/창업|자금|회사|사업/.test(t)) return pbAnswers('start');
    if (/세금|원천|이자소득|15\.4/.test(t)) return '이자·예금 이익에는 <b>이자소득세 ' + (BANK_TAX * 100).toFixed(1)
      + '%</b>가 원천징수됩니다. 지금 예금 ' + hqGold(bank().dep) + '의 하루 이자는 세전 '
      + hqGold(bankRound(bank().dep * BANK_DEP_RATE)) + ', 세후 '
      + hqGold(bankRound(bank().dep * BANK_DEP_RATE * (1 - BANK_TAX))) + '입니다.';
    if (/순자산|자산|재산|얼마/.test(t)) return pbAnswers('net');
    return '질문을 정확히 못 알아들었습니다. ' + esc(pbContextText()) + '<br>대출 한도·예금 금리·정기예금·세금·파산·창업 자금 중 무엇이든 다시 여쭐해 주세요.';
  }
  function pbFreeAsk() {
    var inp = document.getElementById('pbQIn');
    var q = String((inp && inp.value) || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!q) {
      hqToast('💼 PB에게 물어볼 내용을 먼저 적어 주세요', 'warn');
      if (inp) { try { inp.focus(); } catch (e) {} }
      return;
    }
    if (inp) inp.value = '';
    paintPb(q, '<span class="tk-dots"><i></i><i></i><i></i></span><em>김서연 PB가 답변을 준비하고 있습니다…</em>', true);
    pbAskAI(q).then(function (r) {
      if (r && r.text) {
        paintPb(q, esc(r.text).replace(/\n/g, '<br>'), false);
        var who = document.querySelector('[data-pb-qa] .pb-a-who');
        if (who) who.innerHTML = '💼 ' + PB_RATE + ' <em>🤖 실시간 답변</em>';
      } else {
        paintPb(q, pbFreeLocal(q), false);
        var w2 = document.querySelector('[data-pb-qa] .pb-a-who');
        if (w2) w2.innerHTML = '💼 ' + PB_RATE + ' <em>기본 안내</em>';
      }
    });
  }
  function openPbModal() {
    var m = document.getElementById('pbModal');
    if (!m) return;
    var qs = document.getElementById('pbQs');
    var inp = document.getElementById('pbQIn');
    if (inp) inp.value = '';
    if (qs) qs.innerHTML = PB_QS.map(function (q) {
      return '<button type="button" data-pb-ask="' + q[0] + '">' + q[1] + '</button>';
    }).join('');
    paintPb('', '<b>' + PB_NAME + ' 수석 PB</b>입니다. ' + esc(pbLine())
      + '<br><em style="font-style:normal;color:#8FA6C0;font-size:10px">아래에 직접 물어보시면 제미나이가 실시간으로 답합니다 — 대출·예금·세금·창업·파산 무엇이든.</em>');
    m.classList.add('open'); m.setAttribute('aria-hidden', 'false');
    var body = m.querySelector('.hq-body'); if (body) body.scrollTop = 0;
  }
  function closePbModal() {
    var m = document.getElementById('pbModal');
    if (m) { m.classList.remove('open'); m.setAttribute('aria-hidden', 'true'); }
  }
  function pbAsk(q) {
    var label = '';
    PB_QS.forEach(function (x) { if (x[0] === q) label = x[1]; });
    /* ⑨ 한 장 카드에서 질문·답변만 교체 — 아래로 쌓이지 않는다
       · 6차 — 버튼 질문도 hq-ai 실시간, 실패 시에만 로컬 PB 규칙 답변 */
    var qq = label || '빠른 상담';
    paintPb(qq, '<span class="tk-dots"><i></i><i></i><i></i></span><em>김서연 PB가 답변을 준비하고 있습니다…</em>', true);
    ck6AskAI({ who: PB_RATE + ' · 초코퀀트은행 수석 PB', skill: PB_SKILL,
              rank: 'PB', ctx: pbContextText(), q: qq }).then(function (t) {
      if (t) {
        paintPb(qq, esc(t), false);
        var who = document.querySelector('#pbLog .pb-a-who');
        if (who) who.innerHTML = '💼 ' + esc(PB_RATE) + ' <em>🤖 실시간 답변</em>';
        return;
      }
      paintPb(qq, pbAnswers(q), false);
    });
  }
  /* 🤖 6차 — '빠른 질문' 버튼도 hq-ai(제미나이) 실시간으로 보낸다.
     · 네트워크 실패·429·오프라인일 때만 각 창의 로컬 규칙 답변으로 폴백한다. */
  function ck6AskAI(o) {
    o = o || {};
    return new Promise(function (resolve) {
      try {
        if (typeof HQ_AI_OK !== 'undefined' && !HQ_AI_OK) { resolve(null); return; }
        if (typeof fetch !== 'function' || typeof SB_URL === 'undefined') { resolve(null); return; }
        var ctl = (typeof AbortController === 'function') ? new AbortController() : null;
        var timer = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e) {} }, (o.timeout || 11000)) : null;
        var end = function (v) { if (timer) clearTimeout(timer); resolve(v || null); };
        fetch(hqAIUrl(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'apikey': SB_KEY, 'Authorization': 'Bearer ' + SB_KEY },
          body: JSON.stringify({ mode: 'negotiate', kind: 'consult', actionType: 'chat',
            crewName: o.who || '초코퀀트 스태프', crewSkill: o.skill || '전문 자문', rank: o.rank || '고문',
            lv: 10, loyal: 90, pnl: 0, curSalary: 0, newSalary: 0,
            companyName: (typeof SHOP !== 'undefined' && SHOP.company) || '', decision: null,
            context: o.ctx || '', message: o.q || '' }),
          signal: ctl ? ctl.signal : undefined
        }).then(function (r) { if (!r.ok) throw new Error('hq-ai ' + r.status); return r.json(); })
          .then(function (d) {
            if (d && Array.isArray(o.sources) && Array.isArray(d.sources)) o.sources.push.apply(o.sources, d.sources);
            var t = d && typeof d.reply === 'string' ? d.reply.replace(/\s+/g, ' ').trim() : '';
            end(t ? t.slice(0, 900) : null);
          }).catch(function () { end(null); });
      } catch (e) { resolve(null); }
    });
  }
  /* ⑪ 자유 질문 입력 — 질문 버튼/Enter 로 전송 (hq-ai 실시간) */
  
  
  function paintBankSub() {
    var e = document.getElementById('bankSub');
    if (e) e.textContent = 'BNK부산은행 본점 · VIP 라운지';   /* 금리 전문은 본문 첫 줄에 동적으로 */
    Array.prototype.forEach.call(document.querySelectorAll('[data-bank-rate]'), function (el) {
      el.textContent = '은행 — ' + bankRateText();
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-bank-tax]'), function (el) {
      el.textContent = bankTaxText() + ' 원천징수';
    });
  }

  /* 모닝 리포트용 — 그날 은행 정산 한 줄 */
  function bankMorningHTML() {
    var b = bank(), last = b.last;
    if (!b.dep && !b.loan && !last) return (typeof extraMorningHTML === 'function' ? extraMorningHTML() : '');
    var d = last ? hqNum(last.dInt) : 0, l = last ? hqNum(last.lInt) : 0;
    return '<div class="mr-bank">🏦 <b>은행 정산</b> — 예금 이자 +' + hqGold(d) + ' · 대출 이자 −' + hqGold(l)
      + ' · 예금 ' + hqGold(b.dep) + ' · 대출 ' + hqGold(b.loan)
      + ' · 순자산 ' + hqSigned(bankNetWorth()) + '</div>' + (typeof extraMorningHTML === 'function' ? extraMorningHTML() : '');
  }

  /* ── ⚔️ 친구 1:1 수익률 배틀 (500 G · 7일 총수익률 승자) ─────────────── */
  function battleList() {
    if (!Array.isArray(SHOP.battles)) SHOP.battles = [];
    return SHOP.battles;
  }
    var BATTLE_STAKE, BATTLE_DAYS;
  /* 🤖 AI 임직원 상대의 7일 가상 손익 — 서버 pnl 이 시드값으로 고정돼 있어 늘 0 이 되던 문제(P0-1)를
     '이름·날짜 해시로 정해지는 성향 × 그날 시장 등락' 으로 해결한다. 같은 날 계산하면 항상 같은 값. */
  function aiBattlePnl(nm, from0, days) {
    var W = window.CKQ_MARKET || window.CKQ_WALL || {};
    var chg = (W.qqq && W.qqq.chg != null) ? Number(W.qqq.chg) : 0;
    if (!isFinite(chg)) chg = 0;
    if (!marketFresh()) chg = 0;
    var st = hqStaffOf(nm) || {};
    var play = String(st.play || '');
    var styleMul = /공격/.test(play) ? 1.7 : (/보수/.test(play) ? 0.6 : 1.1);
    var out = hqNum(from0);
    for (var i = 1; i <= days; i++) {
      var h = (crewHash(String(nm) + '|' + i + '|battle') % 1000) / 1000;   /* 0~1 */
      out += 2500 * chg * styleMul * (0.4 + h * 1.2);                      /* 하루 운용 2,500 G 기준 */
    }
    return Math.round((out - hqNum(from0)) * 100) / 100;
  }
  /* 상대 지갑에 결과를 남긴다 — 상대가 접속하면 hq_messages(role='battle')를 읽어 한 번만 정산한다 */
  function battleNotifyOpponent(nm, stake, result) {
    if (!nm || hqStaffOf(nm)) return;
    var line = 'BATTLE|' + nm + '|' + lbName() + '|' + hqNum(stake) + '|' + result;
    try { if (typeof liveInsertRow === 'function') liveInsertRow(line, 'battle', lbName()); } catch (e) {}
  }
  function battleSend(nm, conf) {
    nm = String(nm || '').slice(0, 14);
    if (!nm || nm === lbName()) return;
    var stake = BATTLE_STAKE, bal = shopBalance();
    if (!conf) {
      ckConfirm('⚔️ <b>' + esc(nm) + '</b> 님에게 <b>' + hqGold(stake) + '</b> 수익률 배틀을 신청하시겠습니까?<br>'
        + '참가비 <b>' + hqGold(stake) + '</b> 즉시 차감 · ' + BATTLE_DAYS + '일 뒤 총수익률이 높은 쪽이 상대 지갑에서 '
        + hqGold(stake) + '을 받습니다.',
        function () { battleSend(nm, true); }, { ok: '신청', warn: true });
      return;
    }
    if (stake > bal + 1e-9) { hqToast('배틀 참가비 ' + hqGold(stake) + '이(가) 모자랍니다 · 보유 ' + hqGold(bal), 'warn'); return; }
    var open = battleList().filter(function (b) { return b.vs === nm && b.st === 'open'; }).length;
    if (open) { hqToast('이미 ' + nm + ' 님에게 신청한 배틀이 있습니다 — 정산을 기다려 주세요', 'warn'); return; }
    var me = lbName(), hit = rankOf(nm);
    /* 🛠️ P0-1 — 참가비 즉시 차감. 예전에는 '즉시 차감'이라고 안내만 하고 지갑에서 빠지지 않아
       이기면 +500 G 이 새로 찍혀 나오고(돈 복사) 지면 아무 일도 없었다. 이제 지출로 실제 차감한다. */
    SHOP.spent = Math.round((hqNum(SHOP.spent) + stake) * 100) / 100;
    var b = {
      id: 'b' + Date.now().toString(36), vs: nm, stake: stake, st: 'open',
      day: quizToday(), days: BATTLE_DAYS, paid: stake,
      my0: shopPnl(), vs0: hit ? hqNum(hit.r.pnl) : 0,
      ai: !!hqStaffOf(nm)
    };
    battleList().push(b);
    shopSave();
    var line = '[⚔️ 배틀 신청 · ' + me + ' → ' + nm + '] ' + stake + ' G 수익률 배틀 — 7일 뒤 총수익률(PnL)이 높은 쪽이 상대 지갑에서 ' + stake + ' G 획득! 수락은 회의실 채팅에 「배틀 수락」.';
    extra.push({ a: 'me', t: nowLabel(), tag: 'general', kind: 'chat', x: line });
    if (typeof liveInsertRow === 'function') liveInsertRow(line, 'question', me);
    try { render(); updateCounts(); } catch (e) {}
    paintBattles();
    hqToast('⚔️ ' + nm + ' 님에게 ' + stake + ' G 수익률 배틀을 신청했습니다 — 7일 뒤 정산', 'ok');
  }
  function battleSettle() {
    var rows = LB.rows || [];
    if (!battleList().length) return;
    var today = quizToday(), changed = false;
    battleList().forEach(function (b) {
      if (b.st === 'done' || !b.day) return;
      var need = hqNum(b.days) || BATTLE_DAYS;
      var days = Math.floor((Date.parse(today) - Date.parse(b.day)) / 86400000);
      if (!(days >= need)) return;
      var stake = hqNum(b.stake) || BATTLE_STAKE;
      var hit = null;
      rows.forEach(function (r) { if (String(r.name) === b.vs) hit = r; });
      var myD = Math.round((shopPnl() - hqNum(b.my0)) * 100) / 100;
      var vsD = null;
      if (b.ai || hqStaffOf(b.vs)) vsD = aiBattlePnl(b.vs, hqNum(b.vs0), need);
      else if (hit) vsD = Math.round((hqNum(hit.pnl) - hqNum(b.vs0)) * 100) / 100;
      b.st = 'done'; changed = true;
      b.myRet = myD;
      b.vsRet = vsD;
      if (vsD == null) {
        /* 상대 순위 정보가 없다 → 무승부 · 참가비는 돌려준다(돈이 사라지면 안 된다) */
        b.result = 'draw';
        SHOP.bonus = Math.round((hqNum(SHOP.bonus) + stake) * 100) / 100;
        hqToast('⚔️ ' + b.vs + ' 님과의 배틀 — 상대 순위 정보가 없어 무승부 · 참가비 ' + hqGold(stake) + ' 반환', 'warn');
        return;
      }
      if (myD > vsD) {
        b.result = 'win';
        /* 내 참가비 + 상대가 건 500 G 을 함께 돌려받는다 → 순증 +500 G (실제 정산) */
        SHOP.bonus = Math.round((hqNum(SHOP.bonus) + stake * 2) * 100) / 100;
        battleNotifyOpponent(b.vs, stake, 'win');
        hqToast('⚔️ ' + b.vs + ' 님과의 배틀 승리! +' + hqGold(stake) + ' (내 ' + hqSigned(myD) + ' vs 상대 ' + hqSigned(vsD) + ')', 'ok');
      } else if (myD === vsD) {
        b.result = 'draw';
        SHOP.bonus = Math.round((hqNum(SHOP.bonus) + stake) * 100) / 100;
        hqToast('⚔️ ' + b.vs + ' 님과의 배틀 무승부 — 참가비 ' + hqGold(stake) + ' 반환 (둘 다 ' + hqSigned(myD) + ')', 'ok');
      } else {
        b.result = 'lose';
        battleNotifyOpponent(b.vs, stake, 'lose');
        hqToast('⚔️ ' + b.vs + ' 님과의 배틀 패배 −' + hqGold(stake) + ' (내 ' + hqSigned(myD) + ' vs 상대 ' + hqSigned(vsD) + ')', 'warn');
      }
    });
    if (changed) { shopSave(); try { paintShop(); paintBattles(); lbPush(true); } catch (e) {} }
  }
  /* ⚔️ 상대가 남긴 배틀 결과를 내 지갑에 반영 — 한 번만(중복 방지: SHOP.battleIn) */
  function battleIncoming(rows) {
    var me = lbName(), seen = (SHOP.battleIn && typeof SHOP.battleIn === 'object') ? SHOP.battleIn : {};
    var got = 0, changed = false;
    (rows || []).forEach(function (r) {
      if (!r || r.role !== 'battle' || r.id == null || seen[r.id]) return;
      var p = String(r.text || '').split('|');
      if (p.length < 5 || p[0] !== 'BATTLE') return;
      if (String(p[1]) !== me) return;
      seen[r.id] = 1; changed = true;
      var stake = hqNum(p[3]), res = String(p[4]);
      if (res === 'win') {                       /* 상대가 이겼다 → 내가 500 G 잃는다 */
        SHOP.spent = Math.round((hqNum(SHOP.spent) + stake) * 100) / 100;
        got--;
        hqToast('⚔️ ' + String(p[2]) + ' 님과의 배틀 — 패배 −' + hqGold(stake) + ' 정산', 'warn');
      } else if (res === 'lose') {               /* 상대가 졌다 → 내가 500 G 받는다 */
        SHOP.bonus = Math.round((hqNum(SHOP.bonus) + stake) * 100) / 100;
        got++;
        hqToast('⚔️ ' + String(p[2]) + ' 님과의 배틀 — 승리 +' + hqGold(stake) + ' 정산', 'ok');
      }
    });
    SHOP.battleIn = seen;
    if (changed) { shopSave(); try { paintShop(); lbPush(true); } catch (e) {} }
    return got;
  }
  function paintBattles() {
    var rows = battleList().slice(-6).reverse();
    var html = rows.length ? rows.map(function (b) {
      var st = b.st === 'done'
        ? (b.result === 'win' ? '🏆 승리 +' + hqGold(b.stake) : (b.result === 'lose' ? '💧 패배 −' + hqGold(b.stake) : '🤝 무승부'))
        : '⏳ 정산 대기 (7일)';
      return '<li class="bt-r ' + (b.st === 'done' ? (b.result || '') : 'wait') + '">'
        + '<b>⚔️</b><span class="bt-vs">' + esc(b.vs) + '</span>'
        + '<span class="bt-stake">' + hqGold(b.stake) + '</span>'
        + '<span class="bt-st">' + st + '</span></li>';
    }).join('') : '<li class="empty">아직 신청한 배틀이 없습니다 — 순위표에서 다른 대표를 방문해 ⚔️ 500 G 배틀을 신청해 보세요.</li>';
    Array.prototype.forEach.call(document.querySelectorAll('[data-battle-box]'), function (el) {
      el.innerHTML = '<div class="bt-h">⚔️ 내 수익률 배틀 <em>500 G · 7일 총수익률</em></div><ul class="bt-list">' + html + '</ul>';
    });
  }

  /* 회의실 질문에 팀원이 한마디 — 내 팀원 이름으로 코멘트 */
  function crewSpeak(text) {
    if (!crewCount()) return;
    if (!/[?？]|어때|어떻|확인|점검/.test(String(text || ''))) return;
    var k = SHOP.crew[Math.floor(Math.random() * SHOP.crew.length)];
    var c = crewInfo(k);
    if (!c) return;
    setTimeout(function () {
      try {
        var key = livePerson(c.nm, 'AI 팀원');
        extra.push({ a: key, t: nowLabel(), tag: 'general', kind: 'chat', x: c.say });
        render(); updateCounts();
      } catch (e) {}
    }, 1400);
  }

  /* ── 🎓 1일 1주식 퀴즈 (정답 +300 G) — 2026-11-29 2차 안건 ①: 66문제 문제은행 ── */
    var QUIZ;
  function quizToday() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function quizDone() { return SHOP.quizLast === quizToday(); }
  /* 날짜 기반 출제 — 문제은행을 사이클마다 섞어 같은 문제가 연속으로 나오지 않게 한다.
     · 하루 = UTC 날짜 번호 1개 · 사이클(L일)마다 순서를 새로 섞고, 이웃한 두 날은 절대 같은 문제가 아니다. */
  function quizCycleOrder(cycle) {
    var L = QUIZ.length, a = [], i, j, t;
    for (i = 0; i < L; i++) a.push(i);
    var seed = (hqNum(cycle) * 2654435761 + 12345) % 2147483647;
    for (i = L - 1; i > 0; i--) {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      j = Math.abs(seed) % (i + 1);
      t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function quizDayNo(offset) {
    var d = new Date();
    return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000) - hqNum(offset || 0);
  }
  function quizPickAt(dayNo) {
    var L = QUIZ.length, order = quizCycleOrder(Math.floor(dayNo / L));
    return order[((dayNo % L) + L) % L];
  }
  function quizPick() {
    var n = quizDayNo(0), idx = quizPickAt(n);
    if (n > 0 && idx === quizPickAt(n - 1)) idx = (idx + 1) % QUIZ.length;   /* 연속 중복 방지 */
    return idx;
  }
    var qzSel;
  function openQuiz() {
    var m = document.getElementById('qzModal');
    if (!m) return;
    var q = QUIZ[quizPick()], done = quizDone();
    document.getElementById('qzQ').textContent = q.q;
    document.getElementById('qzR').textContent = done
      ? '오늘 퀴즈는 이미 완료했습니다 — 내일 또 만나요 (정답 수입 +300 G은 하루 1회)'
      : '4지선다 · 정답이면 공용 지갑에 +300 G (1일 1회)';
    var box = document.getElementById('qzA');
    box.innerHTML = q.a.map(function (t, i) {
      return '<button type="button" data-qz="' + i + '"' + (done ? ' disabled' : '') + '>' + t + '</button>';
    }).join('');
    qzSel = quizPick();
    m.classList.add('open');
    m.setAttribute('aria-hidden', 'false');
  }
  function closeQuiz() {
    var m = document.getElementById('qzModal');
    if (!m) return;
    m.classList.remove('open');
    m.setAttribute('aria-hidden', 'true');
  }
  function quizAnswer(i) {
    var m = document.getElementById('qzModal');
    if (!m || !m.classList.contains('open')) return;
    if (quizDone()) return;
    var q = QUIZ[quizPick()];
    var btns = document.querySelectorAll('#qzA button');
    Array.prototype.forEach.call(btns, function (b) { b.disabled = true; });
    if (btns[q.k]) btns[q.k].classList.add('ok');
    if (i === q.k) {
      var bonus = scoutQuizBonus();
      SHOP.earn = Math.round((hqNum(SHOP.earn) + 300 + bonus) * 100) / 100;   /* 퀴즈 상금은 현금만 */
      SHOP.quizLast = quizToday();
      shopSave(); paintShop(); lbPush(true);
      document.getElementById('qzR').textContent = '정답입니다! 지갑에 +300 G'
        + (bonus ? ' · 스윙 스카우터 퀴즈 보너스 +' + hqGold(bonus) : '') + ' · ' + q.why;
      hqToast('🎓 정답! 공용 지갑 +300 G' + (bonus ? ' · 스카우터 보너스 +' + hqGold(bonus) : ''), 'ok');
    } else {
      if (btns[i]) btns[i].classList.add('no');
      SHOP.quizLast = quizToday();
      shopSave();
      document.getElementById('qzR').textContent = '아쉽습니다 — 오늘은 여기까지, 내일 다시 도전! · ' + q.why;
      hqToast('🎓 오늘의 퀴즈 종료 — 내일 다시 도전해 주세요', 'warn');
    }
  }

  /* ── 🏛️ 전용 사무실 (내 회의실 배경) ─────────────────────────────── */
    var OFFICES;
  /* 가상 랜드마크 위치 — 네이버 지도 검색 링크 (개인 실제 주소는 절대 쓰지 않는다) */
  function naverMap(loc) { return 'https://map.naver.com/p/search/' + encodeURIComponent(loc); }

  /* ── 🗺️ 지도 보기 팝업 — 회의실을 떠나지 않고 보는 부산 미니맵 ──────────────
     · 인앱 브라우저에서 map.naver.com 으로 페이지가 이탈하지 않도록, 먼저 회의실 위에
       팝업을 띄우고 안에는 실제 부산 좌표 기반 Google 지도 embed + 주소를 보여 준다.
     · map.naver.com 은 X-Frame-Options 로 iframe 이 막히므로 embed 는 Google 지도만 쓰고,
       외부 네이버 지도는 '🧭 외부 네이버 지도로 열기'(새 창)로 연결한다.
     · ✕ 닫기·바깥 클릭·Esc → 팝업만 닫히고 회의실 화면 그대로 돌아온다. */
  function mapTarget(key) {
    if (key === 'bank') return { nm: '초코퀀트 중앙은행', loc: BANK_LOC, lat: BANK_LAT, lng: BANK_LNG };
    var o = officeOf(key);
    return { nm: o.nm, loc: o.loc, lat: o.lat, lng: o.lng };
  }
  function openMapPopup(key) {
    var m = document.getElementById('mapModal');
    if (!m) return;
    var t = mapTarget(key);
    var lat = hqNum(t.lat), lng = hqNum(t.lng);
    var q = (lat && lng) ? (lat.toFixed(5) + ',' + lng.toFixed(5)) : t.loc;
    var set = function (id, v) { var el = document.getElementById(id); if (el) el.textContent = v; };
    set('mapTitle', t.nm);
    set('mapSub', '회의실 안 미니맵 · 닫으면 회의실로');
    set('mapAddr', t.loc);
    var nv = document.getElementById('mapNaver');
    if (nv) { nv.href = naverMap(t.loc); nv.setAttribute('aria-label', t.loc + ' — 외부 네이버 지도로 열기'); }
    m.classList.add('open');
    m.setAttribute('aria-hidden', 'false');
    /* 지도는 팝업이 화면에 붙은 뒤에 넣는다 — display:none 상태에서 먼저 넣으면
       Google embed 가 작은 기본 크기로 그려진 채 굳는다. */
    var fr = document.getElementById('mapFrame');
    var src = 'https://maps.google.com/maps?q=' + encodeURIComponent(q) + '&z=16&hl=ko&output=embed';
    if (fr) {
      fr.removeAttribute('src');
      setTimeout(function () { try { fr.src = src; } catch (e) {} }, 30);
    }
    var x = m.querySelector('[data-mapclose]');
    if (x) { try { x.focus(); } catch (e) {} }
  }
  function closeMapPopup() {
    var m = document.getElementById('mapModal');
    if (!m) return;
    m.classList.remove('open');
    m.setAttribute('aria-hidden', 'true');
    var fr = document.getElementById('mapFrame');
    if (fr) fr.removeAttribute('src');            /* 닫으면 지도 로딩을 멈춘다 */
  }
  
  
  function officeOf(k) {
    for (var i = 0; i < OFFICES.length; i++) if (OFFICES[i].k === k) return OFFICES[i];
    return OFFICES[0];
  }
  function officeHave(k) {
    if (k === 'default') return true;
    if (k === 'garage') return !!SHOP.company;          /* 창업 축하 선물 */
    return !!(SHOP.offices && SHOP.offices[k]);
  }
  /* 🗺️ 사무실 카드 이름과 100% 같은 말로 가이드를 만든다 (A3-3: 5/5 불일치 수정) */
  function paintGuides() {
    var go = document.querySelector('[data-guide-office]');
    if (go) {
      go.innerHTML = OFFICES.map(function (o) {
        var cap = CREW_CAP[o.k];
        var mine = (SHOP.office || 'default') === o.k;
        return '<span' + (mine ? ' style="color:#FFE9BE;border-color:rgba(246,205,122,.55)"' : '') + '>'
          + (mine ? '✓ ' : '') + esc(o.nm) + ' ' + (cap === Infinity ? '∞' : cap + '명') + '</span>';
      }).join('');
    }
    var gf = document.querySelector('[data-guide-furn]');
    if (gf) {
      gf.innerHTML = FURN.map(function (f) {
        var need = furnNeedNm(f.k), ok = furnTierOk(f.k);
        return '<span' + (ok ? '' : ' style="opacity:.62"') + '>' + f.em + ' ' + esc(f.nm) + ' · ' + esc(f.note)
          + (ok ? '' : ' <b style="color:#FFD3C6">🔒 ' + esc(need) + ' 이상</b>') + '</span>';
      }).join('');
    }
  }
  function paintOffice() {
    var cur = SHOP.office || 'default', bal = shopBalance(), admin = adminMode();
    var canBuy = hqCan('office');
    var html = OFFICES.map(function (o) {
      var cost = admin ? 0 : o.price;
      var have = officeHave(o.k), on = cur === o.k && have, lack = !admin && cost > bal + 1e-9;                 
      var lock = !have && !on && !canBuy && !o.gift && o.price > 0;   /* 미창업 게스트 — 구매 잠금 */
      var a = ASSETS[o.asset] || '';
      return '<div class="office-c' + (on ? ' cur' : '') + '">'
        + '<img alt="" src="' + a + '">'
        + '<span class="office-nm">' + o.em + ' ' + o.nm + '</span>'
        + (lock ? '<span class="lock-badge office-lockb">🔒 회사 설립 후 해금</span>' : '')
        + '<span class="office-loc">📍 ' + o.loc
        +   '<a href="' + naverMap(o.loc) + '" data-map-office="' + o.k + '" target="_blank" rel="noopener noreferrer" title="회의실 안 지도 팝업으로 보기">🗺️ 지도 보기</a></span>'
        + '<button type="button" class="office-b' + (on ? ' on' : (have ? ' owned' : (lock ? ' locked' : ''))) + '" data-office="' + o.k + '"'
        + ((lock || (!have && lack)) ? ' aria-disabled="true" disabled' : '') + ' title="'
        + (lock ? '🏢 회사 설립 후 구매 가능' : ((!have && lack) ? '잔액 부족 · ' + hqGold(o.price) + ' 필요' : o.nm)) + '">'
        + (on ? '사용 중' : (have ? (o.gift ? '창업 선물' : '이 사무실로')
            : (lock ? '🏢 회사 설립 후 구매 가능' : (o.gift ? '회사 설립 시' : hqGold(cost))))) + '</button>'
        + (officeOwned(o.k) ? '<button type="button" class="office-sell" data-officesell="' + o.k + '" title="구매가 70% 현금 회수 · 전용 회의실도 함께 정리">💸 매각 '
            + hqGold(officeSellValue(o.k)) + (meetRoomOfOffice(o.k) ? ' + 회의실' : '') + '</button>' : '')
        + '</div>';
    }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('[data-office-grid]'), function (el) { el.innerHTML = html; });
    try { paintGuides(); } catch (e) {}
  }
  function syncOfficeScene() {
    var alt = (SHOP.office || 'default') !== 'default';
    try { document.body.classList.toggle('office-alt', alt); } catch (e) {}
  }
  function officeAdoptLegacyActive() {
    var k = SHOP.office;
    if (!SHOP.company || !adminMode() || !k || k === 'default' || k === 'garage' || officeOf(k).k !== k || officeOwned(k)) return;
    SHOP.offices = SHOP.offices || {};
    SHOP.officePaid = SHOP.officePaid || {};
    SHOP.offices[k] = 1;
    SHOP.officePaid[k] = 0;  /* Previously active admin office was acquired without charge. */
  }
  function officeReturnKey() {
    officeAdoptLegacyActive();
    var keys = [SHOP.office, SHOP.lastPersonalOffice];
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      if (key && key !== 'default' && officeOf(key).k === key && officeHave(key)) return key;
    }
    return 'garage';
  }
  function applyOffice(k) {
    var o = null;
    for (var i = 0; i < OFFICES.length; i++) if (OFFICES[i].k === k) o = OFFICES[i];
    if (!o) return;
    officeAdoptLegacyActive();
    if (k !== 'default' && (!SHOP.company || !officeHave(k))) k = officeReturnKey();
    if (k !== 'default' && (!SHOP.company || !officeHave(k))) k = 'default';
    o = officeOf(k);
    if (k === 'default') {
      var previous = SHOP.office;
      if (previous && previous !== 'default' && officeOf(previous).k === previous && officeHave(previous)) SHOP.lastPersonalOffice = previous;
    } else { SHOP.lastPersonalOffice = k; }
    SHOP.office = k;
    /* 본사(대회의실)는 모바일에서 ROOM_M(왼쪽 창문 CK 로고), 개인 사무실은 그 사무실 배경 */
    try { hqRoomBg(); } catch (e) {
      var src = ASSETS[o.asset] || '';
      if (src) Array.prototype.forEach.call(document.querySelectorAll('[data-asset="room"]'), function (img) { img.src = src; });
    }
    syncOfficeScene();
    shopSave();
    try { paintMeetStage(); } catch (e) {}
  }
  function officeBuy(k, conf) {
    var o = null;
    for (var i = 0; i < OFFICES.length; i++) if (OFFICES[i].k === k) o = OFFICES[i];
    if (!o) return;
    officeAdoptLegacyActive();
    if (officeHave(k)) { applyOffice(k); return; }
    if (!hqCan('office')) { hqToast(hqNeedCompanyText(), 'warn'); return; }
    var admin = adminMode(), cost = admin ? 0 : o.price;
    if (!conf) {
      var bp = cost, bb = shopBalance();
      ckConfirm('🏛️ <b>' + esc(o.nm) + '</b>' + (josa(o.nm) === '을' ? '으로' : '로') + ' 이사하시겠습니까?<br>비용 <b>' + hqGold(bp) + '</b> · 이사 후 잔액 <b>'
        + hqGold(Math.max(0, bb - bp)) + '</b><br>정원 ' + (CREW_CAP[k] === Infinity ? '무제한' : CREW_CAP[k] + '명')
        + ' · ' + esc(o.loc || ''), function () { officeBuy(k, true); }, { ok: '이사' });
      return;
    }
    var bal = shopBalance();
    if (!admin && cost > bal + 1e-9) {
      hqToast('잔액이 부족합니다 — ' + o.nm + ' ' + hqGold(o.price) + ' · 보유 ' + hqGold(bal), 'warn');
      return;
    }
    SHOP.spent = Math.round((hqNum(SHOP.spent) + cost) * 100) / 100;
    SHOP.offices = SHOP.offices || {};
    SHOP.officePaid = SHOP.officePaid || {};
    SHOP.offices[k] = 1;
    SHOP.officePaid[k] = cost;
    SHOP.at = new Date().toISOString();
    shopSave(); applyOffice(k); paintShop(); lbPush(true);
    hqToast('🏛️ ' + o.nm + ' 구매 완료 — ' + hqGold(cost) + ' 차감 · 내 사무실 배경을 바꿨습니다', 'ok');
  }

  /* ══ 💸 사무실·전용 회의실 매각 — 구매가의 70% 현금 회수 (2026-12-01 회장님 확정 #32220·#32228·#32240)
     · 🏚️ garage(문현동 골목 소호실)는 0 G 창업 선물 → 매각 불가(회수 0 G). 무료 사무실로 돈을 만드는 길을 막는다.
     · 유료 사무실 wall(3,000 G)·sky(7,000 G)·cyber(14,000 G)·salon(28,000 G) = 구매가 70%.
     · 전용 회의실 C/B/A/S/SS = 구매가 70% (C 2,500 G → 1,750 G) · 개별 매각도 가능.
     · 사무실을 팔면 그 사무실에 짝지어진 회의실도 함께 70% 회수·정리한다.
     · 중복 회수를 막기 위해 **보유 플래그를 먼저 지우고** 회수액을 계산한다(두 번 팔면 두 번째는 0원).
     · 현재 사무실을 팔면 보유 중인 다른 최고 등급 사무실, 없으면 garage 로 자동 전환한다. */
    var SELL_RATE;
  function sell70(price) { return Math.round(hqNum(price) * SELL_RATE * 100) / 100; }
  function officeOwned(k) {
    if (!k || k === 'default' || k === 'garage') return false;   /* garage = 창업 선물 · 매각 불가 */
    return !!(SHOP.offices && SHOP.offices[k]);
  }
  function officeSellValue(k) {
    if (!officeOwned(k)) return 0;
    var o = officeOf(k);
    var basis = SHOP.officePaid && SHOP.officePaid[k];
    return o ? sell70(basis == null ? o.price : basis) : 0;
  }
  function meetOwnedMap() {
    var s = meetState();
    if (!s.owned || typeof s.owned !== 'object') s.owned = {};
    return s.owned;
  }
  function meetRoomOwned(k) {
    if (!k || typeof MEET_ROOMS === 'undefined' || !MEET_ROOMS) return false;
    try { return !!meetOwnedMap()[k]; } catch (e) { return false; }
  }
  function meetRoomSellValue(k) {
    if (!meetRoomOwned(k)) return 0;
    var r = meetRoomBy(k);
    var paid = meetState().paid;
    return r ? sell70(paid && paid[k] != null ? paid[k] : r.price) : 0;
  }
  /* 회수금은 cashAdj 로 넣는다 — spent(지출)를 되돌리면 다른 회계(수익률·파산)가 흔들린다 */
  function hqRefund(amount) {
    var a = Math.round(hqNum(amount) * 100) / 100;
    if (!(a > 0)) return 0;
    SHOP.cashAdj = Math.round((hqNum(SHOP.cashAdj) + a) * 100) / 100;
    return a;
  }
  /* 이 사무실에 짝지어진 전용 회의실 (보유 중일 때만) */
  function meetRoomOfOffice(k) {
    if (typeof MEET_ROOMS === 'undefined' || !MEET_ROOMS) return null;
    for (var i = 0; i < MEET_ROOMS.length; i++) {
      if (meetRoomOffice(MEET_ROOMS[i]) === k && meetRoomOwned(MEET_ROOMS[i].k)) return MEET_ROOMS[i];
    }
    return null;
  }
  function bestOwnedOfficeKey() {
    var best = null;
    OFFICES.forEach(function (o) {
      if (o.k === 'default' || o.k === 'garage') return;
      if (officeOwned(o.k) && (!best || hqNum(o.price) > hqNum(best.price))) best = o;
    });
    if (best) return best.k;
    return SHOP.company ? 'garage' : 'default';
  }
  function meetSellRoom(k, conf) {
    var r = meetRoomBy(k);
    if (!r) return 0;
    if (!meetRoomOwned(k)) { hqToast('🏢 ' + r.nm + '을(를) 보유하고 있지 않습니다', 'warn'); return 0; }
    var pay = meetRoomSellValue(k);
    if (!conf) {
      ckConfirm('💸 <b>' + esc(r.nm) + '</b> 매각<br>회수 <b>' + hqGold(pay) + '</b> (실제 구매액의 70%)<br>'
        + '매각 후 같은 사무실에서 다시 사려면 정가 ' + hqGold(r.price) + '를 냅니다.',
        function () { meetSellRoom(k, true); }, { ok: '매각', warn: true });
      return 0;
    }
    var s = meetState();
    delete meetOwnedMap()[k];                 /* 먼저 지운다 — 두 번 회수 금지 */
    if (s.paid) delete s.paid[k];
    if (s.grade === k) s.grade = '';
    var got = hqRefund(pay);
    SHOP.at = new Date().toISOString();
    try { shopSave(); } catch (e) {}
    try { paintShop(); } catch (e) {}
    try { paintMeetAll(); } catch (e) {}
    try { lbPush(true); } catch (e) {}
    hqToast('💸 ' + r.nm + ' 매각 완료 — ' + hqGold(got) + ' 회수 (구매가의 70%)', 'ok');
    return got;
  }
  function officeSell(k, conf) {
    var o = officeOf(k);
    if (!o || !officeOwned(k)) { hqToast('🏛️ 매각할 사무실이 없습니다', 'warn'); return 0; }
    var payO = officeSellValue(k), room = meetRoomOfOffice(k), payR = room ? meetRoomSellValue(room.k) : 0;
    if (!conf) {
      ckConfirm('💸 <b>' + esc(o.nm) + '</b> 매각<br>사무실 회수 <b>' + hqGold(payO) + '</b> (실제 구매액의 70%)'
        + (room ? '<br>전용 회의실 <b>' + esc(room.nm) + '</b>도 함께 정리 — 회수 <b>' + hqGold(payR) + '</b>' : '')
        + '<br>합계 <b>' + hqGold(payO + payR) + '</b> 현금 회수'
        + '<br>' + (SHOP.office === k ? '지금 사용 중인 사무실이라, 팔면 보유 중 가장 높은 사무실(없으면 🏚️ 문현동 골목 소호실)로 옮깁니다.' : '보관 중인 사무실을 정리합니다.'),
        function () { officeSell(k, true); }, { ok: '매각', warn: true });
      return 0;
    }
    delete SHOP.offices[k];                   /* 먼저 지운다 — 두 번 회수 금지 */
    if (SHOP.officePaid) delete SHOP.officePaid[k];
    if (room) { delete meetOwnedMap()[room.k]; if (meetState().paid) delete meetState().paid[room.k]; if (meetState().grade === room.k) meetState().grade = ''; }
    var got = hqRefund(payO) + hqRefund(payR);
    if (SHOP.office === k) {
      var nk = bestOwnedOfficeKey();
      try { applyOffice(nk); } catch (e) { SHOP.office = nk; }
    }
    SHOP.at = new Date().toISOString();
    try { shopSave(); } catch (e) {}
    try { paintShop(); } catch (e) {}
    try { paintMeetAll(); } catch (e) {}
    try { lbPush(true); } catch (e) {}
    hqToast('💸 ' + o.nm + ' 매각 완료 — ' + hqGold(got) + ' 회수'
      + (room ? ' (전용 회의실 ' + room.nm + ' 포함)' : ''), 'ok');
    return got;
  }

  /* 🏛️ 개인 사무실 배경에서도 한 번에 본사 대회의실로 복귀 */
  
  /* ── 🏢 창업 — 9차 3,000 G · 총수익 5,000 G 이상은 2,000 G 할인가 ──────────────
     · 운용액이 지갑에 연동되면서 창업비 6,000 G(= 시작 지갑의 60%)이 너무 무거워
       하락 분기에 창업자가 미창업 사원보다 4배 불리해지던 문제를 절반으로 줄였다. */
  /* 🚪 2026-12-02 회장님 지시 — 창업 조건 게이트(게스트·관리자 공통)
     · 단일 기준표: hq_crew.js 의 TIERS 사다리와 같은 값 하나만 본다.
       **팀장(총수익 5,000 G) 이상 또는 총순자산 13,000 G 이상** + **자유현금(현금 − 대출원리금) ≥ 창업비**.
     · CO_GATE_TIER 는 TIERS 에서 계산한다(tierOf(5000) = '팀장') — 직급 이름을 두 곳에 적지 않는다.
     · 관리자 모드(회장님 개발자 계정)도 총수익 또는 총순자산 조건을 충족해야 하며, 창업비만 면제된다. */
    var CO_PRICE, CO_PRICE_DISCOUNT, CO_TIER_PNL;
    var CO_GATE_PNL, CO_GATE_NET, CO_GATE_TIER;
  function coPriceNow() { return shopPnl() >= CO_TIER_PNL ? CO_PRICE_DISCOUNT : CO_PRICE; }
  /* ══ 🔒 본사 공식 사명 중복 창업 방지 — 2026-12-06 회장님 승인(#43063) ═════════════
     · 2026-12-06 13:12 실제 게스트 '하늘'이 회사명을 '초코퀀트'로 적고 창업해 본사와 헷갈렸다.
       (그 지갑 행은 회장님 지시 전까지 그대로 두고 **앞으로의 입력만** 막는다 — DB 수정·삭제 없음.)
     · 창업(companyFound)과 회사명 변경(companyRename)이 같은 함수 하나를 본다(조건을 두 곳에 적지 않는다).
     · 비교 키 = NFKC 정규화 → 소문자 → 문자·숫자만 남김:
         '초코 퀀트' · '초코-퀀트' · 'ＣＨＯＫＯＱＵＡＮＴ' · 'Choko Quant' → 모두 '초코퀀트' / 'chokoquant'.
     · 공식 사명 조각을 '포함'하면 막는다 → '초코퀀트2' · '초코퀀트 본사' · '초코퀀트 리그' · '가짜 초코퀀트' 모두 차단.
     · 예외 = 회장 본인 기기(hqChair) · 초코 본사(AI 대표, 이름 '초코'). 게스트는 이름 규칙상 두 이름을 쓸 수 없다. */
    var CO_OFFICIAL_KEYS;                 /* 부트에서 채운다 — 정규화된 키의 '부분 문자열'로 비교 */
  function coNameKey(v) {
    var s = String(v == null ? '' : v);
    try { if (typeof s.normalize === 'function') s = s.normalize('NFKC'); } catch (e) {}
    s = s.toLowerCase();
    try { return s.replace(/[^\p{L}\p{N}]+/gu, ''); } catch (e) {}
    return s.replace(/[\s\-_.,·'"`~!@#$%^&*()\[\]{}<>\/\\|:;+=?…]+/g, '');
  }
  function coNameOwner() {
    try { if (typeof hqChair === 'function' && hqChair()) return true; } catch (e) {}
    var nm = '';
    try { nm = String(typeof lbName === 'function' ? lbName() : '').trim(); } catch (e2) { nm = ''; }
    return nm === '초코';                 /* 초코 본사(AI 대표)만 — 게스트가 이 이름을 쓰려 하면 이름 규칙이 먼저 막는다 */
  }
  function coNameReserved(v) {
    if (coNameOwner()) return false;
    var key = coNameKey(v);
    if (!key) return false;
    var keys = CO_OFFICIAL_KEYS || ['초코퀀트', 'chokoquant'];
    for (var i = 0; i < keys.length; i++) if (key.indexOf(keys[i]) !== -1) return true;
    return false;
  }
  function coNameNotice(nm, what) {
    hqToast('🔒 «' + String(nm == null ? '' : nm).slice(0, 16) + '» 은(는) 초코퀀트 본사 공식 사명과 같거나 비슷해 '
      + (what || '창업') + '할 수 없어요 — 다른 회사명을 적어 주세요 (예: 정우 퀀트)', 'warn');
  }
  /* 🚪 창업 조건 한 번에 계산 — 화면(paintCompany)과 실행(companyFound)이 같은 함수를 본다 */
  function coGateOf() {
    var admin = false;
    try { admin = adminMode(); } catch (e) { admin = false; }
    var price = admin ? 0 : coPriceNow();
    var pnl = 0, net = 0, free = 0;
    try { pnl = shopPnl(); } catch (e) { pnl = 0; }
    try { net = (typeof hqTotalNet === 'function') ? hqTotalNet() : shopBalance(); } catch (e) { net = 0; }
    try { free = freeCash(); } catch (e) { free = 0; }
    var needPnl = hqNum(CO_GATE_PNL) || 5000, needNet = hqNum(CO_GATE_NET) || 13000;
    var tierOk = pnl >= needPnl || net >= needNet;
    var cashOk = admin || free + 1e-9 >= price;
    var miss = [];
    if (!tierOk) miss.push(CO_GATE_TIER + ' 직급 필요 (총수익 ' + hqGold(needPnl) + ' 또는 총순자산 ' + hqGold(needNet) + ')');
    if (!cashOk) miss.push('자유현금 부족 (' + hqGold(free) + ' / ' + hqGold(price) + ')');
    return { admin: admin, price: price, pnl: pnl, net: net, free: free,
             tierOk: tierOk, cashOk: cashOk, ok: tierOk && cashOk, miss: miss };
  }
  function paintCompany() {
    var nm = SHOP.company || '';
    var g = coGateOf(), cut = shopPnl() >= CO_TIER_PNL, price = g.price;
    var guide = document.querySelector('[data-co-guide]');
    if (guide) {
      var guideText = g.admin ? '관리자는 창업비가 면제됩니다(0 G). 창업 자격은 일반과 동일하며, 창업하면 기본 사무실이 생깁니다.' : '총수익 ' + hqGold(CO_GATE_PNL) + ' 또는 총순자산 ' + hqGold(CO_GATE_NET)
        + ' 이상이고, 자유현금(현금에서 대출원리금을 뺀 금액)이 창업비 이상이어야 합니다. 창업비는 '
        + hqGold(CO_PRICE) + ', 총수익 ' + hqGold(CO_TIER_PNL) + ' 이상이면 '
        + hqGold(CO_PRICE_DISCOUNT) + '입니다. 창업하면 기본 사무실이 생기며, 전용 회의실은 따로 구매합니다.';
      if (guide.textContent !== guideText) guide.textContent = guideText;
    }
    var sig = (nm || '_') + '|' + (g.admin ? 'A' : (g.ok ? 'Y' : 'N')) + '|' + (cut ? 1 : 0) + '|' + price + '|'
      + Math.round(g.free) + '|' + Math.round(g.pnl) + '|' + Math.round(g.net) + '|' + esc(g.miss.join('·'));
    Array.prototype.forEach.call(document.querySelectorAll('[data-company-box]'), function (el) {
      if (el.getAttribute('data-co') === sig) return;
      el.setAttribute('data-co', sig);
      if (nm) {
        el.innerHTML = '<span class="co-cur">🏢 <b>' + esc(nm) + '</b><em>내 회사</em></span>'
          + '<button type="button" class="co-b" data-coclear="1">이름 변경</button>';
      } else {
        el.innerHTML = '<div class="co-h">🏢 내 회사 설립 <em>대표가 되어 AI 팀원을 채용·관리합니다</em></div>'
          + '<div class="co-row"><input class="co-i" maxlength="16" placeholder="회사명 (예: 정우 퀀트)" data-co-in aria-label="회사명">'
          + '<button type="button" class="co-b" data-cofound="1"' + (g.ok ? '' : ' disabled aria-disabled="true"') + '>'
          + (g.ok ? '' : '🔒 ') + '창업 ' + (g.admin ? '0 G' : hqGold(price)) + (!g.admin && cut ? ' · 팀장 할인' : '') + '</button></div>'
          + '<span class="co-note">' + (g.admin
              ? '👑 관리자 모드 — 창업 자격은 동일하며 창업비는 면제됩니다(0 G) · 창업하면 🏚️ 단칸방을 드립니다'
              : '정가 ' + hqGold(CO_PRICE) + ' · ' + CO_GATE_TIER + '(총수익 ' + hqGold(CO_TIER_PNL) + ') 이상이면 ' + hqGold(CO_PRICE_DISCOUNT) + '로 창업'
                + ' · 창업하면 🏚️ 단칸방을 선물로 드립니다')
          + (g.admin ? '' : '<br>🏦 창업 가능 금액 <b>' + hqGold(g.free) + '</b> (현금 ' + hqGold(shopBalance())
          + ' − 대출 ' + hqGold(bank().loan) + ') · 빌린 돈으로는 창업할 수 없습니다')
          + '<br>' + (g.ok ? '✅ 창업 조건 충족 — 바로 창업할 수 있습니다'
              : '🔒 창업 조건 미달 — ' + esc(g.admin ? '창업에 필요한 직급 또는 순자산 기준을 아직 충족하지 않았습니다' : g.miss.join(' · ')))
          + '</span>'
          + '<span class="co-warn" data-co-warn hidden>🔒 초코퀀트 본사 공식 사명은 쓸 수 없어요 — 다른 회사명을 적어 주세요</span>';
      }
    });
  }
  function companyFound() {
    if (SHOP.company) return;
    /* 상점·라운지 두 모달에 같은 박스가 있으므로 '지금 보이는' 박스의 입력칸을 쓴다 */
    var boxes = document.querySelectorAll('[data-company-box]'), box = null;
    Array.prototype.forEach.call(boxes, function (b) { if (!box && b.offsetParent !== null) box = b; });
    if (!box) box = boxes[0];
    var inp = box ? box.querySelector('[data-co-in]') : null;
    var raw = String((inp && inp.value) || '').replace(/\s+/g, ' ').trim();
    var nm = raw.slice(0, 16);
    if (nm.length < 2) { hqToast('회사명을 2자 이상 적어주세요 (예: 정우 퀀트)', 'warn'); if (inp) inp.focus(); return; }
    if (!hqAcceptPlayerText(raw, inp)) return;
    /* 🔒 본사 공식 사명(초코퀀트·ChoKo QUANT 등)은 창업 이름으로 쓸 수 없다 — 검증 통과 뒤 돈이 나가기 전에 막는다 */
    if (coNameReserved(nm)) { coNameNotice(nm, '창업'); if (inp && inp.focus) inp.focus(); return; }
    var g = coGateOf();
    var price = g.price, bal = shopBalance(), free = g.free;
    if (!g.tierOk) {
      if (g.admin) { hqToast('🔒 창업에 필요한 직급 또는 순자산 기준을 아직 충족하지 않았습니다', 'warn'); return; }
      hqToast('🔒 창업은 ' + CO_GATE_TIER + ' 직급부터 가능합니다 — 총수익 ' + hqGold(g.pnl) + ' / ' + hqGold(CO_GATE_PNL)
        + ' 또는 총순자산 ' + hqGold(g.net) + ' / ' + hqGold(CO_GATE_NET) + ' 이상 (상점에서 창업 조건을 확인하세요)', 'warn');
      return;
    }
    if (!g.admin && price > bal + 1e-9) { hqToast('창업비가 부족합니다 — ' + hqGold(price) + ' 필요 · 보유 ' + hqGold(bal), 'warn'); return; }
    /* 🏦 창업 가능 금액 = (현금 − 미상환 대출원리금) — 대출로 창업하는 꼼수를 막는다 */
    if (!g.admin && price > free + 1e-9) {
      hqToast('🏦 대출 원리금을 빼면 창업 가능 금액이 ' + hqGold(free) + '입니다 — 필요 ' + hqGold(price)
        + ' (현금 ' + hqGold(bal) + ' − 대출 ' + hqGold(bank().loan) + ') · 먼저 대출을 상환해 주세요', 'warn');
      return;
    }
    SHOP.spent = Math.round((hqNum(SHOP.spent) + price) * 100) / 100;
    SHOP.company = nm;
    SHOP.at = new Date().toISOString();
    shopSave(); applyOffice('garage'); paintShop(); lbPush(true);
    hqToast('🏢 «' + nm + '» 설립 완료 — ' + (g.admin ? '창업비 면제(0 G)' : hqGold(price) + ' 납부')
      + (!g.admin && price === CO_PRICE_DISCOUNT ? ' (팀장 할인 ' + hqGold(CO_PRICE - CO_PRICE_DISCOUNT) + ')' : '')
      + ' · 🏚️ 낡은 스타트업 단칸방을 선물로 드렸습니다 · 이제 AI 팀원을 채용하세요', 'ok');
  }

  /* 이름만 변경한다. 창업·결제·사무실 이동은 하지 않는다. */
  function companyRename() {
    var old = String(SHOP.company || '');
    if (!old) return;
    var requested = window.prompt('새 회사명 (최대 16자)', old);
    if (requested == null) return;
    var raw = String(requested).replace(/\s+/g, ' ').trim(), nm = raw.slice(0, 16);
    if (nm.length < 2) { hqToast('회사명을 2자 이상 적어 주세요', 'warn'); return; }
    if (nm === old || !hqAcceptPlayerText(raw)) return;
    /* 🔒 본사 공식 사명으로의 사명 변경도 같은 기준표로 막는다(창업 가드와 한 함수) */
    if (coNameReserved(nm)) { coNameNotice(nm, '회사명을 변경'); return; }
    SHOP.company = nm;
    SHOP.at = new Date().toISOString();
    shopSave();
    try { paintShop(); } catch (e) {}
    try { lbPush(true); } catch (e) {}
    hqToast('🏢 회사명을 ' + nm + '(으)로 변경했습니다', 'ok');
  }

  /* ── 🏆 순위·전광판 (직급·왕관 포함) ───────────────────────────────── */
    var _lbPaint0;
  

  /* ── 🏆 순위표(서버 지갑) 초기화 · 복구 — 관리자 창에서 원클릭(두 번 눌러 실행) ──
     · guests  : 박지훈 + 임직원 6명만 남기고 나머지 테스트 지갑 삭제(옛 '박지훈 회장' 포함)
     · restore : 임직원 6명 시뮬 결과 행을 UPSERT로 복구
     · all     : 전부 삭제 후 박지훈(10,000 G·수익 0) + 임직원 6명으로 재구성
     · RLS DELETE 정책 + grant delete 가 있어야 동작한다(SQL 적용 완료). */
    var LB_KEEP;
  function lbDelQuery(q) {
    return fetch(SB_URL + '/rest/v1/' + LB_TABLE + q, {
      method: 'DELETE',
      headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, Prefer: 'return=minimal' }
    });
  }
  function lbWipeRun(kind) {
    if (!shopIsAdmin()) { hqToast('👑 관리자 모드에서만 순위표를 정리할 수 있습니다', 'warn'); return; }
    if (typeof SB_URL === 'undefined') { hqToast('서버 주소가 없습니다', 'warn'); return; }
    var chain;
    if (kind === 'restore') {
      chain = hqStaffSeedPost().then(function (r) { return !!(r && r.ok); });
    } else if (kind === 'all') {
      chain = lbDelQuery('?name=not.is.null')
        .then(function (r) {
          if (!r || !r.ok) return false;
          return fetch(SB_URL + '/rest/v1/' + LB_TABLE + '?on_conflict=name', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY,
                       Prefer: 'resolution=merge-duplicates,return=minimal' },
            body: JSON.stringify([{ name: '박지훈', balance: 10000, pnl: 0, outfits_count: 3,
              staff_count: 0, company: '', office: 'default', look: 'gm-black', updated_at: new Date().toISOString() }]
              .concat(HQ_STAFF.map(hqStaffRow)))
          }).then(function (r2) { return !!(r2 && r2.ok); });
        });
    } else {
      chain = lbDelQuery('?name=not.in.(' + LB_KEEP.map(encodeURIComponent).join(',') + ')')
        .then(function (r) { return !!(r && r.ok); });
    }
    chain.then(function (ok) {
      if (ok) {
        hqToast(kind === 'restore' ? '♻️ 임직원 6명 시뮬 결과를 순위표에 복구했습니다'
          : (kind === 'all' ? '💣 순위표 전체 리셋 — 박지훈 + 임직원 6명으로 재구성했습니다'
                            : '🏆 순위표 초기화 — 박지훈 + 임직원 6명만 남겼습니다'), 'ok');
        try { lbLoad(); } catch (e) {}
      } else {
        hqToast('순위표 정리에 실패했습니다 — 서버 삭제 권한(RLS DELETE)을 확인해 주세요', 'warn');
      }
    }).catch(function () { hqToast('순위표 정리 중 네트워크 오류가 났습니다', 'warn'); });
  }
  



/* ── 이 구간의 실행문 — hq_boot.js 가 원본 순서대로 실행한다 ──────────────── */
(window.__HQ_BOOT = window.__HQ_BOOT || []).push(function () {
  BANK_LOC = '부산 남구 문현금융로 30 BNK부산은행 본점';
  BANK_LAT = 35.14567; BANK_LNG = 129.06562;
  BANK_RUIN = -5000; BANK_RESCUE = 3000;
  INS_RUIN_PAY = 1500;
  BANK_DEP_RATE = 0.0002; BANK_LOAN_RATE = 0.004; BANK_DEP_CAP = 50000;
  BANK_TAX = 0.154;
  BANK_TD = [ { d: 7, r: 0.00035, min: 500 }, { d: 30, r: 0.0005, min: 2000 } ];
  BANK_TD_BREAK = 0.0001;
  /* 🔒 본사 공식 사명 키 — 정규화(소문자·공백/특수문자 제거) 뒤 부분 일치로 비교한다 */
  CO_OFFICIAL_KEYS = ['초코퀀트', 'chokoquant'];
  /* 🔒 입력하는 동안 바로 빨간 테두리 + 안내 — 창업 버튼을 누르기 전에 알 수 있게 */
  document.addEventListener('input', function (e) {
    var inp = e.target && e.target.closest ? e.target.closest('[data-co-in]') : null;
    if (!inp) return;
    var bad = coNameReserved(inp.value);
    var box = inp.closest('[data-company-box]'), warn = box ? box.querySelector('[data-co-warn]') : null;
    if (bad) inp.setAttribute('data-co-bad', '1'); else inp.removeAttribute('data-co-bad');
    if (warn) warn.hidden = !bad;
  }, true);
document.addEventListener('click', function (e) {
    var tdo = e.target.closest('[data-bank-td]');
    if (tdo) { e.preventDefault(); tdOpen(tdo.getAttribute('data-bank-td'), tdo.closest('[data-bank]')); return; }
    var tdx = e.target.closest('[data-bank-tdx]');
    if (tdx) {
      e.preventDefault();
      var tid = tdx.getAttribute('data-bank-tdx');
      ckConfirm('🏦 정기예금을 중도해지할까요?<br>중도해지는 <b>' + bankPct(BANK_TD_BREAK)
        + '/일</b>로 이자를 다시 계산합니다.', function () { tdCancel(tid); }, { ok: '중도해지', warn: true });
      return;
    }
    var btn = e.target.closest('[data-bank-act]');
    if (btn) {
      e.preventDefault();
      bankAct(btn.getAttribute('data-bank-act'), btn.closest('[data-bank]'));
      return;
    }
    if (e.target.closest('#bkOk') || e.target.id === 'bankruptModal') { closeBankrupt(); return; }
  });
document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeBankrupt();
  });
  PB_NAME = '김서연';
  PB_QS = [
    ['limit', '💳 대출 한도 얼마 남았어?'],
    ['rate', '🏦 예금 금리 알려줘'],
    ['td', '📜 정기예금 얼마나 받아?'],
    ['ruin', '💀 파산하면 어떻게 돼?'],
    ['start', '🏢 창업 자금은 얼마나 남았어?'],
    ['net', '📊 내 총순자산은?'],
    ['ins', '🛡️ 내게 맞는 보험은?'],
    ['insq', '📉 지금 하락 보험 얼마야?']
  ];
  PB_RATE = '김서연 수석 PB';
  PB_SKILL = '초코퀀트 은행(BNK부산은행 본점) 전담 PB — 보통/정기예금·대출·신용한도·이자소득세 15.4%·파산/워크아웃·창업 자금 자문';
document.addEventListener('click', function (e) {
    if (e.target.closest('[data-pb-send]')) { e.preventDefault(); pbFreeAsk(); }
  });
document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    var a = document.activeElement;
    if (a && a.id === 'pbQIn') { e.preventDefault(); pbFreeAsk(); }
  });
  BATTLE_STAKE = 500; BATTLE_DAYS = 7;
  QUIZ = [
    { q: '스윙형 전략의 기본 청산 규칙은?', a: ['20일선(MA20) 이탈 시 청산', '60일선 돌파 시 청산', '5일선 위에서만 보유', '분기 실적 발표일에 청산'], k: 0,
      why: '스윙형은 20일선 이탈을 기준으로 짧게 끊습니다.' },
    { q: '손절이 난 종목은 며칠 동안 다시 사지 않나요?', a: ['3일', '5일', '10일', '제한 없음'], k: 2,
      why: '손절 후 10일 재진입 금지로 연속 손실을 막습니다.' },
    { q: 'CNN 공포·탐욕 지수가 24.9라면 심리 구간은?', a: ['극단적 탐욕', '탐욕', '중립', '극단적 공포'], k: 3,
      why: '0~25 구간은 극단적 공포입니다.' },
    { q: '미국장 장중 매수를 피할 때 쓰는 현실적 체결 기준은?', a: ['전날 종가', '다음 날 시가', '장 마감 직전', '주간 평균가'], k: 1,
      why: '장중에 살 수 없으니 다음 날 시가 체결을 기준으로 검증합니다.' },
    { q: '저점 매수 신호로 쓰는 RSI(10) 값은?', a: ['70 이상', '50 근처', '30 이하', '90 이상'], k: 2,
      why: 'RSI(10) 30 이하를 과매도 저점 신호로 봅니다.' },
    { q: '엘리어트 파동에서 조정파가 아닌 것은?', a: ['A파', 'B파', 'C파', '3파'], k: 3,
      why: '1·3·5파가 추진파, A·B·C가 조정파입니다.' },
    { q: '일목균형표의 기준선은 보통 무엇인가요?', a: ['26일 이동평균', '5일 이동평균', '75일 이동평균', '240일 이동평균'], k: 0,
      why: '기준선은 과거 26일과 현재의 중간값(26일 이동평균)입니다.' },
    { q: 'QQQ가 100일선·200일선 모두 아래에 있을 때 국면은?', a: ['강세장', '약세장', '횡보', '판단 보류'], k: 1,
      why: '두 장기선 아래면 약세장으로 봅니다.' },
    { q: 'VCP(변동성 수축 패턴)의 매수 타이밍은?', a: ['수축이 시작될 때', '수축 후 거래량과 함께 돌파할 때', '고점에서', '거래량이 줄 때'], k: 1,
      why: '수축 뒤 거래량 동반 돌파가 진입 신호입니다.' },
    { q: '이 앱이 검증하는 진입·청산 방식은?', a: ['3분할 매수 · 3분할 익절', '단일 진입 · 단일 청산', '마틴게일', '무한 물타기'], k: 1,
      why: '분할 없이 단일 진입·단일 청산으로 검증합니다.' },
    { q: '5일선이 20일선 위, 20일선이 60일선 위로 차례로 놓인 배열을 무엇이라 하나요?', a: ['역배열', '정배열', '데드크로스', '이격과열'], k: 1,
      why: '단기선부터 장기선이 위에서 아래로 가지런하면 정배열(상승 추세)입니다.' },
    { q: '데드크로스는 무엇인가요?', a: ['단기선이 장기선을 아래로 뚫는 것', '단기선이 장기선을 위로 뚫는 것', '거래량이 급증하는 것', '신고가를 경신하는 것'], k: 0,
      why: '단기선이 장기선 아래로 내려가면 데드크로스 — 추세 약화 신호입니다.' },
    { q: '골든크로스가 뜻하는 것은?', a: ['단기선이 장기선 아래로 이탈', '단기선이 장기선 위로 상향 돌파', '거래량이 절반으로 감소', '배당이 늘어남'], k: 1,
      why: '단기선의 상향 돌파는 골든크로스 — 추세 전환 후보 신호입니다.' },
    { q: '이동평균선의 성질로 맞는 것은?', a: ['과거 가격의 평균이라 후행 지표다', '미래 가격을 미리 안다', '거래량을 평균한다', '기업 이익을 평균한다'], k: 0,
      why: '이동평균은 지나간 가격의 평균이라 항상 뒤늦게 움직이는 후행 지표입니다.' },
    { q: '일목균형표 전환선을 구하는 식은?', a: ['(9일 최고+9일 최저)÷2', '(26일 최고+26일 최저)÷2', '(52일 최고+52일 최저)÷2', '9일 종가의 합÷9'], k: 0,
      why: '전환선은 최근 9일 고가와 저가의 중간값입니다.' },
    { q: '일목균형표에서 가격이 구름대(운명선) 위에 있으면?', a: ['지지받는 상승 구간으로 본다', '무조건 하락한다', '거래 정지다', '배당이 커진다'], k: 0,
      why: '구름대 위는 지지·상승, 아래는 저항·하락으로 해석합니다.' },
    { q: '일목균형표 선행스팬은 얼마나 앞에 그리나요?', a: ['9일', '13일', '26일', '52일'], k: 2,
      why: '선행스팬 1·2를 26일 앞에 그려 구름대를 만듭니다.' },
    { q: '엘리어트 추진 5파 중 보통 가장 길고 힘센 파동은?', a: ['1파', '2파', '3파', '4파'], k: 2,
      why: '3파가 가장 길고 거래량도 큰 경우가 많습니다.' },
    { q: '엘리어트 2파는 1파를 어떻게 되돌리나요?', a: ['1파 시작점을 완전히 깨도 된다', '1파 시작점은 깨지 않는다', '1파의 2배까지 간다', '되돌림이 없다'], k: 1,
      why: '2파는 1파 시작점(100%)을 넘어 되돌리지 않습니다.' },
    { q: '충격파(추진파)에서 4파와 1파의 관계는?', a: ['겹쳐도 무방하다', '가격 구간이 겹치면 파동 계산을 다시 본다', '항상 같다', '4파가 1파의 2배다'], k: 1,
      why: '충격파에서는 4파가 1파 구간과 겹치지 않아야 합니다.' },
    { q: 'VCP에서 수축이 진행될 때 함께 줄어드는 것은?', a: ['변동폭과 거래량', '주가와 배당', '시가총액과 이익', '금리와 환율'], k: 0,
      why: '파동 폭과 거래량이 함께 줄어든 뒤 돌파가 나옵니다.' },
    { q: 'VCP 돌파를 확인하는 가장 중요한 신호는?', a: ['거래량 급증', '거래량 감소', '배당 발표', '신용등급 하락'], k: 0,
      why: '돌파일 거래량이 평소보다 크게 늘어야 유효한 돌파로 봅니다.' },
    { q: 'RSI 70 이상 구간은 일반적으로?', a: ['과매수', '과매도', '중립', '거래정지'], k: 0,
      why: '70 이상은 과열(과매수), 30 이하는 과매도 구간입니다.' },
    { q: 'RSI 기본 계산 기간은 보통 며칠인가요?', a: ['5일', '9일', '14일', '26일'], k: 2,
      why: '와일더 RSI의 기본값은 14일입니다. 이 앱은 단기용 RSI(2)·RSI(10)도 씁니다.' },
    { q: '주가는 신고가인데 RSI는 오히려 낮아지는 현상은?', a: ['상승 다이버전스', '하락 다이버전스', '골든크로스', '데드크로스'], k: 1,
      why: '가격은 올라가는데 모멘텀이 약해지는 하락 다이버전스 — 상승 약화 신호입니다.' },
    { q: 'MACD 골든크로스는 무엇인가요?', a: ['MACD선이 시그널선을 위로 뚫는 것', 'MACD선이 0 아래로 가는 것', '거래량이 늘어나는 것', '주가가 5일선을 깨는 것'], k: 0,
      why: 'MACD선의 시그널선 상향 돌파를 골든크로스라 합니다.' },
    { q: '볼린저밴드 상단을 크게 이탈하면?', a: ['단기 과열로 조정 가능성이 커진다', '반드시 폭락한다', '거래가 정지된다', '배당이 두 배가 된다'], k: 0,
      why: '상단 이탈은 강세이지만 단기 과열·평균 회귀 위험도 함께 커집니다.' },
    { q: 'ATR은 무엇을 재는 지표인가요?', a: ['변동성', '배당수익률', '부채비율', '거래량'], k: 0,
      why: 'ATR(평균 진폭)은 가격 변동성의 크기를 잽니다.' },
    { q: '변동성이 큰 종목의 손절 폭을 정할 때 맞는 방법은?', a: ['ATR 배수로 넓게 잡는다', '무조건 1%로 좁게 잡는다', '손절을 두지 않는다', '전날 종가에 무조건 판다'], k: 0,
      why: '변동성에 맞춰 ATR 배수로 손절 폭을 잡아야 휩쏘를 줄입니다.' },
    { q: '트레일링 스탑의 목적은?', a: ['이미 난 수익을 지키며 추세를 따라간다', '손실을 무한히 키운다', '배당을 받는다', '거래 횟수를 늘린다'], k: 0,
      why: '가격이 오르면 손절선도 따라 올려 수익을 보호합니다.' },
    { q: '손익비(RRR)는 무엇을 비교하나요?', a: ['평균 이익과 평균 손실', '매수와 매도 수량', '시가총액과 매출', '배당과 세금'], k: 0,
      why: '평균 이익 ÷ 평균 손실이 손익비입니다.' },
    { q: '승률 50%, 손익비 2:1 전략의 기대값은?', a: ['플러스', '마이너스', '정확히 0', '계산 불가'], k: 0,
      why: '0.5×2 − 0.5×1 = +0.5 — 승률이 반이어도 손익비가 좋으면 이깁니다.' },
    { q: 'MDD는 무엇의 약자·개념인가요?', a: ['최대 낙폭(Maximum Drawdown)', '평균 배당', '최대 거래량', '시장 점유율'], k: 0,
      why: '고점 대비 가장 크게 빠진 폭 — 전략의 아픔을 보여 줍니다.' },
    { q: '켈리 공식으로 비중을 정할 때 주의할 점은?', a: ['풀켈리는 변동성이 매우 커서 일부만 쓰는 게 안전하다', '항상 100% 투입한다', '손실은 무시한다', '승률을 높게 가정한다'], k: 0,
      why: '풀켈리는 이론값일 뿐, 실제로는 절반 이하로 줄여 쓰는 경우가 많습니다.' },
    { q: '분산투자 효과가 커지는 조건은?', a: ['종목 간 상관관계가 낮을 때', '모두 같은 업종일 때', '모두 같은 종목일 때', '상관계수가 1일 때'], k: 0,
      why: '서로 다르게 움직이는 자산을 섞을수록 위험이 줄어듭니다.' },
    { q: '상관계수가 1인 두 종목을 섞으면?', a: ['분산 효과가 거의 없다', '위험이 0이 된다', '수익이 두 배가 된다', '배당이 늘어난다'], k: 0,
      why: '완전히 같이 움직이면 나눠 담아도 위험이 줄지 않습니다.' },
    { q: '백테스트 과최적화(커브피팅)의 대표 증상은?', a: ['과거 성과는 좋은데 실전에서 무너진다', '과거 성과가 나쁘다', '거래가 없다', '배당이 많다'], k: 0,
      why: '과거 데이터에 규칙을 맞춰 넣으면 표본 밖에서 성과가 급락합니다.' },
    { q: '표본 외(out-of-sample) 검증이 필요한 이유는?', a: ['처음 보는 데이터에서도 통하는지 확인하려고', '계산을 빠르게 하려고', '거래 비용을 줄이려고', '배당을 예측하려고'], k: 0,
      why: '검증에 쓰지 않은 기간에서 성과가 유지되는지 봐야 합니다.' },
    { q: '생존편향이 백테스트에 끼치는 영향은?', a: ['망한 종목이 빠져 성과가 실제보다 좋아 보인다', '성과가 나빠 보인다', '거래량이 늘어난다', '영향이 없다'], k: 0,
      why: '상장폐지·합병으로 사라진 종목을 빼고 돌리면 성과가 부풀려집니다.' },
    { q: '미래참조(look-ahead) 오류란?', a: ['그날 알 수 없던 정보로 매매하는 것', '과거 데이터를 쓰는 것', '수수료를 빼는 것', '분할 매수하는 것'], k: 0,
      why: '종가 확정 전에 그 종가로 사는 식의 오류가 대표적입니다.' },
    { q: 'FOMC는 무엇을 결정하나요?', a: ['미국 기준금리', '배당금', '주가', '환율'], k: 0,
      why: '미 연방공개시장위원회가 기준금리와 통화정책을 정합니다.' },
    { q: '미국이 기준금리를 올리면 성장주에 어떤 영향이 큰가요?', a: ['밸류에이션 부담이 커져 하락 압력', '항상 급등', '아무 영향 없음', '배당이 두 배'], k: 0,
      why: '금리가 오르면 미래 이익의 현재가치가 낮아져 성장주가 흔들립니다.' },
    { q: 'CPI는 무엇을 보여 주나요?', a: ['소비자물가 상승률', '실업률', 'GDP', '무역수지'], k: 0,
      why: '소비자물가지수 — 인플레이션과 금리 기대에 직접 영향을 줍니다.' },
    { q: '미국 고용보고서(NFP) 발표일의 특징은?', a: ['시장 변동성이 커진다', '거래가 정지된다', '배당이 지급된다', '주가가 고정된다'], k: 0,
      why: '비농업 고용·실업률 발표는 금리 기대를 흔들어 변동성이 커집니다.' },
    { q: '실적 발표 직전 매수의 가장 큰 위험은?', a: ['발표 후 갭 하락', '배당 감소', '거래량 감소', '환율 고정'], k: 0,
      why: '발표 내용에 따라 시가가 크게 벌어지는 갭 리스크가 있습니다.' },
    { q: 'PER은 무엇을 뜻하나요?', a: ['주가 ÷ 주당순이익', '주가 ÷ 매출', '배당 ÷ 주가', '부채 ÷ 자본'], k: 0,
      why: 'PER(주가수익비율)은 이익 대비 주가가 비싼지 보는 지표입니다.' },
    { q: '배당락일이 지나면?', a: ['그 배당을 받을 권리가 사라진다', '배당이 두 배가 된다', '거래가 정지된다', '주가가 고정된다'], k: 0,
      why: '배당락일 이후 매수하면 이번 배당은 받지 못합니다.' },
    { q: '미국 정규장 개장 시각은 한국 시간으로(서머타임 아닐 때)?', a: ['밤 11시 30분', '아침 9시', '오후 3시 30분', '자정'], k: 0,
      why: '미 동부 9시 30분은 한국 밤 11시 30분입니다. 서머타임엔 10시 30분.' },
    { q: '프리마켓·애프터마켓의 특징은?', a: ['정규장보다 유동성이 낮고 호가 차이가 크다', '유동성이 가장 높다', '가격이 고정된다', '거래 수수료가 없다'], k: 0,
      why: '거래량이 적어 같은 수량에도 가격이 크게 흔들릴 수 있습니다.' },
    { q: '시가총액은 어떻게 구하나요?', a: ['주가 × 발행주식수', '주가 + 발행주식수', '매출 × 이익', '배당 × 주식수'], k: 0,
      why: '시가총액은 주가에 발행주식수를 곱한 값입니다.' },
    { q: '하락장에서 현금 비중을 늘리는 이유로 맞는 것은?', a: ['기회가 왔을 때 살 여력을 남기려고', '이자가 무조건 크다고 믿어서', '세금이 없어서', '주식을 못 사서'], k: 0,
      why: '현금은 손실을 막고, 바닥에서 다시 살 수 있는 선택권을 줍니다.' },
    { q: '50% 손실을 원금으로 되돌리려면 얼마만큼 올라야 하나요?', a: ['50%', '75%', '100%', '150%'], k: 2,
      why: '−50% 뒤 +100%가 되어야 원금입니다. 손실을 키우지 않는 게 1순위인 이유입니다.' },
    { q: '한 번의 매매에서 감당할 리스크로 흔히 권하는 수준은?', a: ['계좌의 1~2%', '계좌의 30%', '계좌의 50%', '전액'], k: 0,
      why: '1회 리스크 1~2%면 연속 손실에도 계좌가 버팁니다.' },
    { q: '물타기(손실 종목 추가 매수)의 위험은?', a: ['손실이 커지고 판단이 흐려진다', '수익이 두 배가 된다', '세금이 줄어든다', '배당이 늘어난다'], k: 0,
      why: '근거 없는 물타기는 손실을 키우고 손절 판단을 미루게 합니다.' },
    { q: '주가가 오르는데 거래량이 계속 줄어들면?', a: ['상승 신뢰도가 낮아진다', '반드시 더 오른다', '거래 정지 신호다', '배당이 늘어난다'], k: 0,
      why: '거래량 없는 상승은 매수세가 약하다는 신호로 봅니다.' },
    { q: '신고가 돌파 매매에서 함께 봐야 하는 것은?', a: ['거래량 증가와 저항선 돌파', '거래량 감소', '배당 발표', '신용등급'], k: 0,
      why: '저항선을 거래량과 함께 넘을 때 돌파가 유효해집니다.' },
    { q: '52주 신고가 근처 종목이 주목받는 이유는?', a: ['위에 매물 부담이 적어 모멘텀이 이어지기 쉽다', '배당이 많아서', '부채가 많아서', '거래가 정지돼서'], k: 0,
      why: '신고가 근처는 팔 사람이 적어 상승이 이어지기 쉽습니다.' },
    { q: '스윙과 장기 추세 매매의 가장 큰 차이는?', a: ['보유 기간과 청산 기준', '종목 수', '거래소', '세율'], k: 0,
      why: '스윙은 며칠~몇 주, 추세는 몇 달 이상 보유하며 청산 기준이 다릅니다.' },
    { q: '이 앱의 공포·탐욕 지수는 어디서 오나요?', a: ['CNN 공포·탐욕 지수', '네이버 검색량', '거래소 공지', '배당 공시'], k: 0,
      why: 'CNN이 발표하는 공포·탐욕 수치를 그대로 받아 옵니다.' },
    { q: '이 앱 순위표의 순위 기준은 무엇인가요?', a: ['총순자산(현금+예금−대출+자산)', '현금만', '매매 횟수', '레벨'], k: 0,
      why: '지갑 현금만이 아니라 예금·주식평가·보유자산까지 합친 총순자산으로 겨룹니다.' },
    { q: 'VIX 지수는 무엇으로 불리나요?', a: ['공포 지수', '탐욕 지수', '환율 지수', '배당 지수'], k: 0,
      why: 'VIX는 S&P500 옵션 기반 변동성 지수로 공포 지수라 불립니다.' },
    { q: '미국 10년물 국채금리가 급등하면 주식에는?', a: ['밸류에이션 부담이 커진다', '항상 좋다', '아무 영향이 없다', '배당이 두 배'], k: 0,
      why: '금리는 모든 자산의 할인율이라 주식 밸류에이션에 부담을 줍니다.' },
    { q: 'QQQ는 무엇을 추종하나요?', a: ['나스닥 100 지수', 'S&P 500', '다우 30', '러셀 2000'], k: 0,
      why: 'QQQ는 나스닥 100 상장지수펀드(ETF)입니다.' },
    { q: 'S&P 500 지수에 들어가는 종목 수는 대략?', a: ['30개', '100개', '500개', '3000개'], k: 2,
      why: '미국 대표 500개 기업으로 구성됩니다.' },
    { q: '매수 전에 반드시 정해야 할 두 가지는?', a: ['손절가와 목표가(청산 규칙)', '배당과 세금', '환율과 금리', '종목 이름과 로고'], k: 0,
      why: '들어갈 때 나갈 곳을 정하지 않은 매매는 리스크 관리가 안 됩니다.' },
    { q: '이 앱이 강조하는 투자 1순위 원칙은?', a: ['원금 방어', '최대 수익', '최다 거래', '최단 보유'], k: 0,
      why: '원금 방어가 1순위 — 손실을 키우지 않는 것이 복리의 시작입니다.' }
  ];
  qzSel = -1;
  OFFICES = [
    { k: 'default', em: '🏛️', nm: '오션뷰 대회의실', price: 0, asset: 'room', loc: '부산 해운대 마린시티 오션뷰', lat: 35.15724, lng: 129.14827 },
    { k: 'garage', em: '🏚️', nm: '낡은 스타트업 단칸방', price: 0, asset: 'office-garage', gift: true, loc: '부산 문현동 골목 소호실', lat: 35.14333, lng: 129.07212 },
    /* 2026-11-30 — 3·4단계 통째 교체: 3,000 G = 월가(📈 BIFC) → 7,000 G = 오션뷰 스카이라운지(🌇 센텀시티)
       (해금·정원·가구·회의실 조건은 HQ_RULES · FURN_MIN · OFFICE_GRADE · MEET_ROOMS 가 같이 본다) */
    { k: 'wall', em: '📈', nm: '월가 트레이딩 플로어', price: 3000, asset: 'office-wall', loc: '부산 문현금융단지 BIFC', lat: 35.14720, lng: 129.06565 },
    { k: 'sky', em: '🌇', nm: '오션뷰 스카이 라운지', price: 7000, asset: 'office-sky', loc: '부산 센텀시티 스카이타워', lat: 35.16892, lng: 129.13168 },
    { k: 'cyber', em: '⚡', nm: '사이버 퀀트 커맨드', price: 14000, asset: 'office-cyber', loc: '부산 해운대 엘시티(LCT) 타워', lat: 35.16101, lng: 129.16839 },
    { k: 'salon', em: '🏛️', nm: '프라이빗 스위스 살롱', price: 28000, asset: 'office-salon', loc: '부산 광안리 오션 펜트하우스', lat: 35.15317, lng: 129.11867 }
  ];
document.addEventListener('click', function (e) {
    var go = e.target.closest('[data-map-office]');
    if (go) { e.preventDefault(); openMapPopup(go.getAttribute('data-map-office')); return; }
    if (e.target.closest('[data-mapclose]')) { e.preventDefault(); closeMapPopup(); return; }
    var m = document.getElementById('mapModal');
    if (m && m.classList.contains('open') && e.target === m) closeMapPopup();
  });
document.addEventListener('keydown', function (e) {
    var m = document.getElementById('mapModal');
    if (e.key === 'Escape' && m && m.classList.contains('open')) closeMapPopup();
  });
  SELL_RATE = 0.7;
document.addEventListener('click', function (e) {
    if (!e.target.closest('#hqReturn')) return;
    e.preventDefault(); e.stopPropagation();
    applyOffice('default');
    try { paintShop(); } catch (err) {}
    hqToast('🏛️ 본사 대회의실로 돌아왔습니다 — 명패·직원 실루엣·벽 스크린이 모두 돌아옵니다', 'ok');
  });
  CO_PRICE = 3000; CO_PRICE_DISCOUNT = 2000; CO_TIER_PNL = 5000;
  /* 🚪 창업 조건 단일 기준표 — TIERS 사다리와 같은 값(팀장 = 총수익 5,000 G) · 총순자산 대체 경로 13,000 G
     · 2026-12-08 회장님 승인(#907 실측 · 표준안): 대체 게이트 15,000 → 13,000 G. 팀장(총수익 5,000) 요건과
       창업비(3,000 G / 팀장 2,000 G)는 그대로 — 트레이더 경로는 바꾸지 않고 퀘스트 경로만 16일 → 10일로 당긴다. */
  CO_GATE_PNL = CO_TIER_PNL; CO_GATE_NET = 13000;
  CO_GATE_TIER = (function () { try { return tierOf(CO_GATE_PNL); } catch (e) { return '팀장'; } })();
  _lbPaint0 = lbPaint;
lbPaint = function () {
    var me = lbName();
    var rows = lbCompetitionRows().slice(0, 12);
    var list = rows.map(function (r, i) {
      var nm = String(r.name == null ? '—' : r.name);
      var mine = nm === me;
      return '<li' + (mine ? ' class="me"' : '') + ' data-visit="' + escAttr(nm) + '"><b>' + (i + 1) + '</b>'
        + (i === 0 ? '<span class="lb-crown">👑</span>' : '')
        + '<span class="lb-n">' + esc(hqDisplayPersonName(nm)) + '<i class="tier">' + nameTier(nm, r.pnl, r.company) + '</i>'
        + (r.company ? '<i class="lb-co">🏢' + esc(String(r.company)) + '</i>' : '') + '</span>'
        + '<span class="lb-b" title="총순자산 (현금+예금−대출+자산가치)">' + hqGold(rowNet(r)) + '</span>'
        + '<span class="lb-p">' + hqSigned(r.pnl) + '</span>'
        + '<span class="lb-o">' + hqNum(r.outfits_count) + '벌'
        + (hqNum(r.staff_count) ? ' · 👥' + hqNum(r.staff_count) : '') + '</span></li>';
    }).join('');
    if (!list) {
      list = '<li class="empty">' + (LB.fails ? '순위 서버에 연결하지 못했습니다' : rankEmptyText()) + '</li>';
    }
    Array.prototype.forEach.call(document.querySelectorAll('[data-lb]'), function (el) { el.innerHTML = list; });
    var tick = rows.length ? rows.map(function (r, i) {
      var nm = String(r.name == null ? '—' : r.name);
      return (i === 0 ? '👑 ' : '') + (i + 1) + '위 ' + hqDisplayPersonName(nm) + ' [' + nameTier(nm, r.pnl, r.company) + ']'
        + (r.company ? '·' + String(r.company) : '') + ' 순자산 ' + hqGold(rowNet(r))
        + ' (' + hqSigned(r.pnl) + ')';
    }).join('   ·   ') : '순위를 불러오는 중…';
    Array.prototype.forEach.call(document.querySelectorAll('[data-lbtick]'), function (el) {
      el.textContent = tick + '   ·   ' + tick;
      var d = Math.max(18, Math.min(64, Math.round(tick.length / 3.4)));
      el.style.setProperty('--dur', d + 's');
    });
    paintBadges();
    try { paintWallLive(); } catch (e) {}
    /* 1위로 입장하면 한 번 환영 */
    if (!window.__lbWelcomed && rows.length && String(rows[0].name) === me) {
      window.__lbWelcomed = 1;
      setTimeout(function () { hqToast('👑 현재 자산 1위로 입장하셨습니다 — 오늘도 1위 지켜봅시다!', 'ok'); }, 2200);
    }
  };
  LB_KEEP = ['박지훈', '수석 고문', '초코', '개발팀장', '운영팀장', '디자이너', 'QA 팀장'];
document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-lb-wipe]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    /* 🛡️ P1 (2026-11-30) — 순위표 삭제·복구도 관리자 재확인 */
    if (!shopIsAdmin()) { hqToast('👑 관리자 모드에서만 순위표를 정리할 수 있습니다', 'warn'); return; }
    var kind = b.getAttribute('data-lb-wipe');
    if (b.getAttribute('data-armed') === '1') {
      b.removeAttribute('data-armed');
      b.classList.remove('on');
      lbWipeRun(kind);
      return;
    }
    Array.prototype.forEach.call(document.querySelectorAll('[data-lb-wipe][data-armed]'), function (x) {
      x.removeAttribute('data-armed'); x.classList.remove('on');
    });
    b.setAttribute('data-armed', '1');
    b.classList.add('on');
    hqToast('한 번 더 누르면 실행됩니다 · ' + b.textContent.trim(), 'warn');
    setTimeout(function () { b.removeAttribute('data-armed'); b.classList.remove('on'); }, 4000);
  });
});
