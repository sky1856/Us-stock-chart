/* ChoKo QUANT 가상사옥 — hq_gameroom_motors
   hq/index.html 단일 파일(연계모듈 분리·경량화 2026-12-01)에서 기능별로 분리한 모듈.
   게스트룸 페인트/스탯 · 파산 신청 · 관리자 창 · 모터스(차량 8종) · 등급제 · 피팅룸
   · 이 파일은 '선언'만 담는다(FunctionDeclaration·VariableDeclaration·ClassDeclaration).
   · 원본에서 이 구간에 있던 실행문은 파일 끝 __HQ_BOOT 큐로 옮겼고, hq_boot.js 가 마지막에
     모든 모듈의 선언이 준비된 뒤 원래 순서대로 실행한다(원본 IIFE 와 같은 실행 시점). */
'use strict';

  /* ── 🛏️ 게스트룸 페인트 ─────────────────────────────────────────────── */
  /* 📱 모바일 가독성 — 11px 미만 글자를 11px 로 올린다 (리프 텍스트 노드만) */
  function bumpTinyFonts(root) {
    if (window.innerWidth > 760) return;
    var host = root || document.body;
    if (!host || !host.querySelectorAll) return;
    var els = host.querySelectorAll('*');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.children && el.children.length) continue;
      var t = el.textContent;
      if (!t || !t.trim()) continue;
      var fs = parseFloat((window.getComputedStyle ? getComputedStyle(el) : {}).fontSize) || 0;
      if (fs > 0 && fs < 11) el.style.fontSize = '11px';
    }
  }
  /* ── 🧬 내 캐릭터 종합 스탯 카드 (2026-11-30 회장님 지시 "넣어줘") ─────
     게스트룸 🎨 내 프로필 바로 아래 한 장 — 직급 · 레벨 · XP 진행률 · 매력과 실제 보정 ·
     착용 의상/액세서리/대표 아이템 · 버프 합계 · Lv.1~10 레벨표를 한 화면에. */
  function meStatHTML() {
    var g = meFitLook(), src = ASSETS[fullBodyKey(g)] || '';
    var lv = myLvInfo(), ch = charisma(), cb = charismaBonus();
    var lk = outfitOf(g.fit), ac = accOf(g.acc);
    var ceo = [], mall = [], secRoom = [], advRoom = [], advN = 0, sec = null, booksN = 0, gifts = 0;
    /* 🗂️ 종류별로 나눠 보여 준다 — ✨ 내 캐릭터 / 👔 대표 품격 / 💼 비서 / 🧠 고문 / 🎁 선물 / 📘 교본·서적 */
    try { ceo = ck5WornList('ceo'); } catch (e) {}
    try { mall = ck5WornList('mall'); } catch (e) {}
    try { secRoom = ROOM_SEC.filter(function (f) { return roomHave(f.k); }); } catch (e) {}
    try { advRoom = ROOM_ADV.filter(function (f) { return roomHave(f.k); }); } catch (e) {}
    try { advN = advHired().length; } catch (e) {}
    try { sec = mySec(); } catch (e) {}
    try { BOOKS.forEach(function (b) { if (bookHave(b.k)) booksN++; }); } catch (e) {}
    try { gifts = Math.max(0, hqNum(ck6P().gifts)); } catch (e) {}
    var prof = ck5Profit(), loy = ck5Loyal(), def = ck5Def();
    var founded = false;
    try { founded = !!(SHOP && SHOP.company); } catch (e) {}
    /* ✨ 6개 스탯 — 옆에 짧은 1줄 설명을 붙여 '무슨 효과인지' 바로 보이게 */
    var fx = [
      ['🧠 고문 스카우트', '+' + cb.adv, '매력·차량 옵션이 고문 영입 성사율을 높입니다'],
      ['💼 비서 스카우트', '+' + cb.sec + '%p', '비서 면접 합격 확률을 이만큼 올립니다 (차량 옵션 포함)'],
      ['🤝 이적료', '−' + Math.round(cb.disc * 1000) / 10 + '%', '다른 회사 인재를 데려올 때 내는 이적료를 깎습니다'],
      ['🏦 대출 한도', '+' + Math.round(cb.loan * 100) + '%', '은행에서 빌릴 수 있는 금액이 늘어납니다'],
      ['💳 대출 금리', '−' + (cb.rate * 100).toFixed(2) + '%p', '대출 이자율(%/일)이 이만큼 내려갑니다'],
      ['❤️ 충성 방어', '+' + cb.loyal + '/일', '팀원 충성도가 하루에 이만큼 덜 떨어집니다']
    ].map(function (x) {
      return '<span><b>' + x[0] + '</b><i>' + x[1] + '</i><em>' + x[2] + '</em></span>';
    }).join('');
    var grp = function (em, t, note, body) {
      return '<div class="mestat-grp"><h5>' + em + ' ' + esc(t) + (note ? '<em>' + esc(note) + '</em>' : '') + '</h5>'
        + '<div class="mg-b">' + body + '</div></div>';
    };
    var none = function (t) { return '<span class="mg-empty">' + esc(t) + '</span>'; };
    var items = function (arr) {
      return arr.map(function (it) {
        return '<span>' + (it.em ? it.em + ' ' : '') + '<b>' + esc(it.nm || '') + '</b></span>';
      }).join('');
    };
    /* ① ✨ 내 캐릭터 — 레벨·매력·의상 */
    var g1 = '<span>⭐ <b>Lv.' + lv.lv + (lv.max ? ' MAX' : '') + '</b> · 수익 보너스 +' + Math.round(lv.bonus * 100) + '%</span>'
      + '<span>👕 <b>' + esc(outfitLabel(lk, g.sex)) + '</b>' + (lk && lk.cha ? ' ✨+' + lk.cha : '') + '</span>'
      + '<span>🕶️ <b>' + esc(ac.label) + '</b></span>'
      + '<span>✨ 매력 <b>' + ch + '</b>/100 · ' + esc(charismaTier()) + '</span>';
    /* ② 👔 대표 품격 */
    var g2 = ceo.length ? items(ceo) : none('대표 아이템 없음 — 🛍️ 상점(대표 품격)에서 구매');
    /* ③ 💼 비서 아이템 */
    var g3 = (sec ? '<span>💼 <b>' + esc(sec.nm) + '</b></span>' : none('전담 비서 없음'))
      + (mall.length ? items(mall) : '')
      + (secRoom.length ? items(secRoom) : '')
      + (!sec && !mall.length && !secRoom.length ? none('상점 → 비서몰에서 비서 의상·소품을 구매합니다') : '');
    /* ④ 🧠 고문 아이템 */
    var g4 = (advN ? '<span>🧠 모신 고문 <b>' + advN + '명</b></span>' : none('전략 고문 없음'))
      + (advRoom.length ? items(advRoom) : '')
      + (!advN && !advRoom.length ? none('상점 → 비서·고문에서 전략 고문을 모시고 전략실 소품을 삽니다') : '');
    /* ⑤ 🎁 선물 아이템 */
    var g5 = gifts ? '<span>🎁 선물 <b>' + gifts + '회</b> · ✨ 매력 +' + ck6GiftCha() + '</span>'
      : none('선물 아이템 없음 — 🛍️ 상점(선물·가구)에서 구매');
    /* ⑥ 📘 교본·서적 */
    var g6 = '<span>📘 보유 교본 <b>' + booksN + '권</b></span>'
      + '<span>📗 보너스 XP (서적·퀘스트) <b>+' + hqNum(SHOP && SHOP.myXpBonus).toLocaleString('en-US') + '</b></span>';
    /* ⑦ 🏢 회사·팀 버프 — 미창업 사원은 아직 열리지 않는다 */
    var g7 = founded
      ? '<span class="up">📈 수익 +' + prof + '%</span><span class="up">❤️ 충성 +' + loy + '%</span><span class="def">🛡️ 방어 +' + def + '%</span>'
      : '<span class="mg-lock">🏢 창업 후 활성화</span>' + none('회사를 세우면 팀 버프(수익 · 충성 · 방어)가 열립니다');
    var lvtbl = LV_TBL.me.map(function (need, i) {
      var n = i + 1, on = n === lv.lv, mx = n === 10;
      return '<span class="' + (on ? 'on' : '') + (mx ? ' max' : '') + '"><b>Lv.' + n + (mx ? ' MAX' : '') + '</b>'
        + '<i>' + hqGold(need) + '</i><i>+' + Math.round((LV_BONUS.me[i] || 0) * 100) + '%</i></span>';
    }).join('');
    return '<div class="mestat-top">'
      + '<div class="mestat-fig"' + (src ? ' data-mezoom="mestat" role="button" tabindex="0" title="내 캐릭터 전신 크게 보기"' : '') + '>'
      + (src ? '<span class="wear-box"><img src="' + src + '" alt="' + escAttr(meTitle() + ' 전신') + '">' + accWearHTML(g) + '</span>' : '')
      + '</div>'
      + '<div class="mestat-b">'
      + '<div class="mestat-h"><b>' + esc(lbName()) + '</b><span class="tier">' + esc(myRank()) + '</span>'
      + '<span class="lv">Lv.' + lv.lv + (lv.max ? ' MAX' : '') + '</span>'
      + '<span class="lvt">' + esc(meLvTitle(lv.lv)) + '</span></div>'
      + lvBarHTML(myXp(), 'me', 'lvg-lg')
      + '<div class="mestat-xp">⭐ 누적수익 <b>' + hqGold(Math.max(0, shopPnl())) + '</b> = XP'
      + ' · 다음 레벨 <b>' + (lv.max ? 'MAX' : hqGold(lv.next)) + '</b>'
      + ' · 수익 보너스 <b>+' + Math.round(lv.bonus * 100) + '%</b></div>'
      + '<div class="mestat-cha">✨ 매력 <b>' + ch + '</b><span style="color:#8FA6C0">/ 100</span>'
      + '<span class="ctier">' + charismaTier() + '</span></div>'
      + '</div></div>'
      + grp('✨', '내 캐릭터', '레벨 · 매력 · 의상', g1)
      + grp('👔', '대표 품격', '', g2)
      + grp('💼', '비서 아이템', '', g3)
      + grp('🧠', '고문 아이템', '', g4)
      + grp('🎁', '선물 아이템', '', g5)
      + grp('📘', '교본 · 서적', '', g6)
      + grp('🏢', '회사 · 팀 버프', founded ? '창업 완료' : '창업 후 활성화', g7)
      + '<div class="mestat-fx">' + fx + '</div>'
      + '<div class="mestat-lvtbl">' + lvtbl + '</div>';
  }
  function paintMeStat() {
    var host = document.querySelector('[data-mestat]');
    if (!host) return;
    /* 부팅 초기(비서·상점 상수가 아직 없는 시점)에는 건너뛰고 다음 페인트에서 그린다 */
    if (typeof SEC === 'undefined' || typeof BOOKS === 'undefined') return;
    try { host.innerHTML = meStatHTML(); } catch (e) { try { console.warn('mestat', e); } catch (_) {} }
  }

  function paintGrRoom() {
    var el = document.getElementById('grModal');
    if (!el) return;
    try { paintMeStat(); } catch (e) {}
    try { if (typeof paintItems === 'function') paintItems(); } catch (e) {}   /* 📦 서적 보관함 갱신 */
    var b = bank(), tk = hqNextTier(shopPnl()), pnl = shopPnl();
    /* 📖 게임 설명서의 레벨별 직급표 — 이력서·내 회사와 같은 표 */
    Array.prototype.forEach.call(document.querySelectorAll('[data-rank-tbl]'), function (h) {
      h.innerHTML = rankTableHTML();
    });
    var set = function (k, v, cls) {
      var t = el.querySelector('[data-gr="' + k + '"]');
      if (!t) return;
      t.innerHTML = v;
      if (cls !== undefined) t.className = cls;
    };
    set('name', esc(lbName()));
    /* 🆔 피클 ID 표시는 2026-12-01 제거 — 프로필에는 이름·직급·캐릭터만 보인다 */
    /* 👑 2026-12-01 회장님 정정(#32961) — 회장 기기라도 게스트룸의 지갑·예금·대출·총순자산·총수익은
       게스트와 똑같이 보여 준다(테스트하려면 화면이 같아야 한다). 서버 hq_wallets 순위표에서만 회장을 뺀다. */
    try {
      Array.prototype.forEach.call(el.querySelectorAll('[data-gr-wallet],[data-gr-assets]'), function (n) { n.style.display = ''; });
      Array.prototype.forEach.call(el.querySelectorAll('[data-gr-devnote]'), function (n) { n.hidden = true; });
    } catch (e0) {}
    set('dep', hqGold(bankDep()));
    set('loan', hqGold(bankLoan()));
    var net = hqTotalNet();                    /* 총순자산 = 현금+예금−대출+주식평가액+자산가치 */
    set('net', hqSigned(net), net >= 0 ? 'up' : 'down');
    set('pnl', hqSigned(pnl), pnl >= 0 ? 'up' : 'down');
    /* P1 (2026-11-29) — 창업(company)이 있는 대표는 게스트룸 직급 카드에서도
       사다리 직급이 아니라 '대표'로 표시한다(순위표·명패와 같은 직급). */
    var fixed = tierFixed(lbName());
    var ceo = !fixed && !!SHOP.company;
    if (ceo) fixed = '대표';
    set('tier', esc(fixed || tk.name));
    set('pay', fixed ? (ceo ? '🏢 ' + esc(String(SHOP.company)) + ' 대표 · 일급 지급 제외'
                            : '관리자 · 일급 지급 제외')
                     : hqGold(myDailyPay()) + ' /일');
    /* 🏢 소속 — 처음 입장한 사람은 초코퀀트(회장 박지훈) 소속 사원으로 시작하고, 창업하면 그 회사의 대표가 된다. */
    set('belong', fixed
      ? (ceo ? '🏢 <b>' + esc(String(SHOP.company)) + '</b> 대표 — 창업 완료 · 직원은 초코퀀트 소속으로 시작합니다'
              : '👑 <b>초코퀀트</b> 회장 — 직원은 모두 이 회사 소속 사원으로 시작합니다')
      : '🏢 <b>초코퀀트</b> 소속 ' + esc(tk.name) + ' — 회사를 세우면 대표가 됩니다');
    var bar = el.querySelector('[data-gr="bar"]');
    if (fixed) {
      if (bar) bar.style.width = '100%';
      set('next', ceo ? '창업 대표는 사다리 밖 <b>고정 직급</b>입니다 — 일급 대신 회사 수익·가상투자로 법니다'
                      : '회장·대표는 사다리 밖 <b>고정 직급</b>입니다 — 일급 대신 회사 수익·가상투자로 법니다');
    } else if (tk.next) {
      var span = Math.max(1, tk.to - tk.base);
      var pct = Math.max(0, Math.min(100, ((pnl - tk.base) / span) * 100));
      if (bar) bar.style.width = pct.toFixed(1) + '%';
      set('next', '<b>' + esc(tk.next) + '</b> 승진까지 총수익 <b>' + hqGold(tk.need) + '</b> 남았습니다'
        + ' · 다음 일급 ' + hqGold(hqNum(RANK_PAY[tk.next])) + '/일');
    } else {
      if (bar) bar.style.width = '100%';
      set('next', '최고 직급 <b>부사장</b>입니다 — 더 오를 자리가 없습니다');
    }
    var lvHost = el.querySelector('[data-gr="lv"]');
    if (lvHost) lvHost.innerHTML = lvBarHTML(myXp(), 'me', 'lvg-lg')
      + '<span class="gr-promo" style="display:block;margin-top:4px"><span>⭐ 누적수익 <b>' + hqGold(Math.max(0, shopPnl()))
      + '</b> = XP · 다음 레벨 <b>' + (myLvInfo().max ? 'MAX' : hqGold(myLvInfo().next)) + '</b> · 수익 보너스 <b>+'
      + Math.round(myLvInfo().bonus * 100) + '%</b></span></span>';
    set('owned', Object.keys(SHOP.owned || {}).length + '벌');
    var ownHost = el.querySelector('[data-ck5-own]');
    if (ownHost) ownHost.innerHTML = ck5OwnStripHTML(['ceo', 'mall', 'guest'], '🛍️ 보유 아이템',
      '아직 보유한 아이템이 없습니다 — 🛍️ 상점의 비서몰 · 대표 · 게스트 아이템을 둘러보세요.');
    Array.prototype.forEach.call(el.querySelectorAll('[data-gr-lookcha]'), function (t) {
      t.textContent = '✨ 매력 +' + ck6LookCha();
    });
    try { paintCharisma(); } catch (e) {}
    var qb = el.querySelector('[data-gr="quiz"]');
    if (qb) {
      var done = quizDone();
      qb.textContent = done ? '🎓 오늘 퀴즈 완료 ✓ (내일 또 +300 G)' : '🎓 오늘의 퀴즈 +300 G';
      qb.classList.toggle('done', done);
      qb.setAttribute('aria-disabled', done ? 'true' : 'false');
    }
  }
  /* ── 🏳️ 파산 신청 (워크아웃 재기) — 1차 확인 후 전액 청산 ──────────────── */
  function openRuinAsk() {
    var m = document.getElementById('ruinAsk');
    if (!m) return;
    var b = bank();
    var body = document.getElementById('ruinAskBody');
    if (body) {
      body.innerHTML = '회사·사무실·가구·AI 팀원·교본·대출/예금이 <b>전액 청산</b>된 뒤 '
        + '<b>사원 · 회생 지원금 ' + hqGold(BANK_RESCUE) + '</b>으로 다시 시작합니다.<br><br>'
        + '지금 정리되는 것<br>'
        + '· 🏢 회사 <b>' + esc(SHOP.company || '없음') + '</b> · 🏛️ 사무실 <b>'
        + esc((SHOP.office && SHOP.office !== 'default') ? officeOf(SHOP.office).nm : '본사 대회의실') + '</b><br>'
        + '· 👥 AI 팀원 <b>' + (SHOP.crew || []).length + '명</b> · 🛋️ 가구 <b>' + Object.keys(SHOP.furn || {}).length + '개</b> · 📘 교본 <b>'
        + Object.keys(SHOP.booksOwn || {}).length + '권</b><br>'
        + '· 🏦 예금 <b>' + hqGold(b.dep) + '</b> · 💳 대출원리금 <b>' + hqGold(b.loan) + '</b> · 📊 순자산 <b>'
        + hqSigned(bankNetWorth()) + '</b><br><br><b>되돌릴 수 없습니다.</b> 파산을 신청할까요?';
    }
    var err = document.getElementById('ruinAskErr');
    if (err) err.textContent = '';
    m.classList.add('open');
    m.setAttribute('aria-hidden', 'false');
  }
  function closeRuinAsk() {
    var m = document.getElementById('ruinAsk');
    if (!m) return;
    m.classList.remove('open');
    m.setAttribute('aria-hidden', 'true');
  }
  

  /* ── 🔐 관리자 창 페인트 ────────────────────────────────────────────── */
  function paintAdminDash() {
    var el = document.getElementById('admModal');
    if (!el) return;
    var on = adminMode(), b = bank(), pnl = shopPnl();
    var set = function (k, v) {
      var t = el.querySelector('[data-adm="' + k + '"]');
      if (t) t.innerHTML = v;
    };
    set('state', on ? 'ON — PIN 인증 완료' : 'OFF');
    set('wallet', hqGold(shopBalance()));
    /* 💰 테스트 도구 — 현재 잔액·올오픈 상태를 누를 때마다 바로 갱신(2026-12-01 #33686) */
    var tb = el.querySelector('[data-test-balance]');
    if (tb) tb.textContent = hqGold(shopBalance());
    var ao = el.querySelector('[data-allopen]');
    if (ao) {
      ao.setAttribute('aria-pressed', on ? 'true' : 'false');
      ao.classList.toggle('on', on);
      var tx = ao.querySelector('[data-allopen-tx]');
      if (tx) tx.textContent = on ? '🔓 올오픈 무료 테스트 ON' : '🔓 올오픈 무료 테스트 OFF';
    }
    try { if (typeof mailPaintAdmin === 'function') mailPaintAdmin(); } catch (e) {}
    set('tier', esc(tierFixed(lbName()) || hqNextTier(pnl).name));
    set('pnl', hqSigned(pnl));
    set('dep', hqGold(b.dep));
    set('loan', hqGold(b.loan));
    set('net', hqSigned(hqTotalNet()));
    var ex = el.querySelector('[data-adm-bank="exempt"]');
    if (ex) {
      ex.classList.toggle('on', !!b.exempt);
      ex.textContent = b.exempt ? '🛡️ 파산 면제 ON' : '🛡️ 파산 면제';
    }
    var log = el.querySelector('[data-access-log]');
    if (log) log.hidden = !on;
    var wl = el.querySelector('[data-adm-wallets]');
    if (wl) wl.hidden = !on;
    try { paintAdmSim(); } catch (e) {}
    try { paintAdmRace(); } catch (e) {}
    try { if (on) paintAdmWallets(); } catch (e) {}
    try { if (on) paintAdmChars(); } catch (e) {}
  }

  /* ══════════════════════════════════════════════════════════════════════════
     🏎️ 5차 안건 10건 — 모터스 · 스페셜 고문/비서 · 등급제 · 비서 전용 몰 · 대표/게스트 아이템
     · 모든 상태는 SHOP.ck5 / SHOP.motors 에 저장한다(shopSave → 서버 동기화).
     · 이미지: ./assets/{cars,sp-adv,sp-sec}/ (경량 webp · 상대경로)
     ══════════════════════════════════════════════════════════════════════════ */
    var CK5_IMG;

  /* ══ ① 🏎️ 초코퀀트 모터스 — 전시장 · 차량 8종 · 옵션 · 오토론 · 보험 ═══════ */
    var MOTOR_DEALER;
    var CARS;
  /* 🎨 6차 — 옵션마다 **실제 게임 혜택**을 붙인다.
       · cha    = ✨ 매력 (차량 최고 옵션 기준 1회 합산)
       · resale = 차량 잔존가(자산가치) 보너스 (보험 잔존가에 더해진다)
       · scout  = 스카우트·연봉 협상 점수 보너스 */
    var CAR_COLORS;
    var CAR_TRIMS;
    var CAR_PKG;
  /* 🛡️ 2026-11-29 6차 — 보험료를 현실적인 비율로 낮추고(0.6 / 1.3 / 2.2%),
     가격만큼 **실제 게임 효과**를 붙였다:
       · resale  = 차고 차량 잔존가치(자산가치) 보전율 78 / 85 / 92%
       · aprCut  = 오토론 금리 감면 −0 / −0.30 / −0.60%p (신용·매력 우대)
       · repair  = 돌발 수리비 보장율 0 / 70 / 100%
       · cover   = 보장 범위 문구 */
    var CAR_INS;
  function carInsOf(k) { for (var i = 0; i < CAR_INS.length; i++) if (CAR_INS[i].k === k) return CAR_INS[i]; return CAR_INS[0]; }
  /* 차량 1대의 잔존가치 — 가입 보험에 따라 78~92% (미가입·구데이터는 책임보험 78%) */
  function carResaleOf(c) { return carInsOf((c && c.ins) || 'liab').resale; }
  /* 🎨 옵션이 주는 추가 잔존가 (컬러 + 트림 + 패키지, 최대 +6%p) */
  function carOptResale(c) {
    if (!c) return 0;
    var col = carColor(c.color) || {}, tr = carTrim(c.trim) || {};
    var v = hqNum(col.resale) + hqNum(tr.resale) + (c.pkg ? hqNum(CAR_PKG.resale) : 0);
    return Math.min(0.06, Math.round(v * 1000) / 1000);
  }
  /* 📉 2026-11-29 — 차량 감가상각 (시간이 갈수록 잔존가치가 내려간다)
     · 구매일(c.boughtDay || c.at)부터 **하루 −0.5%p** — 10일 −5%p · 30일 −15%p
     · 최저 하한선 **35%** (그 아래로는 내려가지 않는다)
     · 잔존율 계산은 이 함수 하나 — motorsValue(총순자산 차량 평가)와 [🚗 매각] 회수금이 같은 값을 쓴다 */
    var CAR_DEP_PER_DAY;      /* 기본 −0.5%p / 일 (💡 VIP LED 쇼룸 조명 장착 시 −0.35%p) */
    var CAR_DEP_FLOOR;         /* 기본 최저 잔존율 35% (🛡️ 항온·항습 보존 시스템 장착 시 50%) */
    var CAR_TURN_PREMIUM;      /* 🔄 360° 턴테이블 VIP 전시관 — 매각·평가 잔존가 +4%p */
  /* 🏗️ 2026-11-29 — 내 차고 업그레이드 3종 (대표 전용 · 1회 구매로 영구 장착)
     · SHOP.motors.upgs 에 저장(motorsState().upgs) — 감가·매각가·유지비 계산이 모두 이 값을 본다 */
    var GARAGE_UPGS;
  function garageUpgOf(k) { for (var i = 0; i < GARAGE_UPGS.length; i++) if (GARAGE_UPGS[i].k === k) return GARAGE_UPGS[i]; return null; }
  function garageHas(k) {
    var o = null;
    try { o = motorsState().upgs || {}; } catch (e) { o = {}; }
    return !!(o && o[k]);
  }
  function carDepPerDay() { return garageHas('led') ? 0.0035 : CAR_DEP_PER_DAY; }
  function carDepFloor() { return garageHas('climate') ? 0.50 : CAR_DEP_FLOOR; }
  function carBoughtDay(c) {
    var d = String((c && (c.boughtDay || c.at)) || '');
    return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '';      /* 구매일 없으면(옛 차량) 경과 0일 */
  }
  function carDaysHeld(c) {
    var d = carBoughtDay(c);
    if (!d) return 0;
    var n = ck4DaysFrom(d);
    return n > 0 ? n : 0;
  }
  /* 적용 잔존율 = (보험 잔존 78/85/92% + 옵션 최대 +6%p) − 보유일 × 0.5%p, 최저 35% */
  function carResaleRate(c) {
    var base = hqNum(carResaleOf(c)) + hqNum(carOptResale(c)) + (garageHas('turn') ? CAR_TURN_PREMIUM : 0);
    var r = base - carDaysHeld(c) * carDepPerDay();
    return Math.max(carDepFloor(), Math.min(1, Math.round(r * 10000) / 10000));
  }
  /* 잔존율 % (소수 1자리) — 카드·확인 창 표시용 */
  function carResalePct(c) { return Math.round(carResaleRate(c) * 1000) / 10; }
  function carPctText(v) { var n = hqNum(v); return (Math.abs(n - Math.round(n)) < 0.05) ? String(Math.round(n)) : n.toFixed(1); }
  /* %p 표기 — 0.35 같은 두 자리 소수도 그대로(하루 감가율 등) */
  function carPpText(v) { var n = hqNum(v); var t = n.toFixed(2); return t.replace(/0+$/, '').replace(/\.$/, ''); }
  /* 🚗 매각 회수금 — 차량가 × 적용 잔존율 (motorsValue 와 같은 식) */
  function carResaleVal(c) { return Math.round(hqNum(c && c.price) * carResaleRate(c) * 100) / 100; }

  /* 🎨 옵션이 주는 ✨ 매력 (컬러 + 트림 + 패키지) */
  function carOptCha(c) {
    if (!c) return 0;
    var col = carColor(c.color) || {}, tr = carTrim(c.trim) || {};
    return hqNum(col.cha) + hqNum(tr.cha) + (c.pkg ? hqNum(CAR_PKG.cha) : 0);
  }
  /* 🎨 옵션이 주는 스카우트·연봉 협상 보너스 */
  function carOptScout(c) {
    if (!c) return 0;
    var tr = carTrim(c.trim) || {};
    return hqNum(tr.scout) + (c.pkg ? hqNum(CAR_PKG.scout) : 0);
  }
  function carOptBenefitText(c) {
    var a = carOptCha(c), b = carOptResale(c), s = carOptScout(c), out = [];
    if (a) out.push('✨ 매력 +' + a);
    if (b) out.push('🏎️ 잔존가 +' + Math.round(b * 100) + '%');
    if (s) out.push('🤝 스카우트 +' + s);
    return out.length ? out.join(' · ') : '기본 구성 — 컬러·트림·패키지를 올리면 매력·잔존가·스카우트 혜택이 붙습니다';
  }
    var DEALER_TIERS;
    var CAR_APR;      /* PB 친분도 0~3단계 오토론 연 6~7% */
  /* 🛠️ P1 (2026-11-30) — 은행 금리는 전부 %/일인데 오토론만 '연 %'여서 비교가 어려웠다 → 두 단위 병기 */
  function carAprText() {
    var a = carApr();
    return '연 ' + (a * 100).toFixed(1) + '% (일 ' + (a / 365 * 100).toFixed(4) + '%)';
  }
  function carInfo(id) { for (var i = 0; i < CARS.length; i++) if (CARS[i].id === id) return CARS[i]; return null; }
  function carColor(k) { for (var i = 0; i < CAR_COLORS.length; i++) if (CAR_COLORS[i].k === k) return CAR_COLORS[i]; return null; }
  function carTrim(k) { for (var i = 0; i < CAR_TRIMS.length; i++) if (CAR_TRIMS[i].k === k) return CAR_TRIMS[i]; return null; }
  function carIns(k) { for (var i = 0; i < CAR_INS.length; i++) if (CAR_INS[i].k === k) return CAR_INS[i]; return null; }
  function motorsState() {
    var o = ck4Obj('motors');
    o.rel = Math.max(0, Math.min(100, hqNum(o.rel)));
    o.gifts = hqNum(o.gifts);
    if (!o.cfg || typeof o.cfg !== 'object') o.cfg = {};
    var c = o.cfg;
    if (!carInfo(c.car)) c.car = CARS[0].id;
    if (!carColor(c.color)) c.color = 'black';
    if (!carTrim(c.trim)) c.trim = 'std';
    c.pkg = c.pkg ? 1 : 0;
    if (!carIns(c.ins)) c.ins = 'full';
    if (c.pay !== 'loan') c.pay = 'cash';
    c.months = [12, 24, 36, 48].indexOf(hqNum(c.months)) >= 0 ? hqNum(c.months) : 36;
    if (!Array.isArray(o.cars)) o.cars = [];
    o.cars = o.cars.filter(function (x) { return x && carInfo(x.id); });
    if (!o.upgs || typeof o.upgs !== 'object' || Array.isArray(o.upgs)) o.upgs = {};
    if (!Array.isArray(o.log)) o.log = [];
    return o;
  }
  function dealerRel() { return motorsState().rel; }
  function dealerTierIdx() { var r = dealerRel(); return r >= 85 ? 3 : (r >= 60 ? 2 : (r >= 30 ? 1 : 0)); }
  function dealerTier() { return DEALER_TIERS[dealerTierIdx()]; }
  function carCeoOk() { return hqCan('car'); }   /* 대표(회사 설립)만 — 회장도 미창업이면 잠금(기준표 통일) */
  function carApr() {
    /* 6차 — PB 친분도 금리에서 가입 보험 우대(종합 −0.30%p · VIP −0.60%p)를 뺀다 */
    var cut = carInsOf(motorsState().cfg.ins).aprCut;
    return Math.max(0.02, Math.round((CAR_APR[Math.min(3, pbRelLv())] - cut) * 1e6) / 1e6);
  }
  function carMonthly(amt, months) {
    var a = hqNum(amt), n = hqNum(months);
    if (!(a > 0) || !(n > 0)) return 0;
    var r = carApr() / 12;
    return Math.round(a * r / (1 - Math.pow(1 + r, -n)));
  }
  function carLoanRoom() { return Math.max(0, bankRound(bankLimit() - bank().loan)); }
  function carQuote() {
    var o = motorsState(), c = carInfo(o.cfg.car), col = carColor(o.cfg.color), tr = carTrim(o.cfg.trim), t = dealerTierIdx();
    var base = c.price;
    var optColor = col.add, optTrim = Math.round(base * tr.pct), optPkg = o.cfg.pkg ? Math.round(base * CAR_PKG.pct) : 0;
    var freeColor = 0, freePkg = 0;
    if (t >= 2) { freeColor = optColor; optColor = 0; }              /* VIP — 컬러 1종 무료 */
    if (t >= 3 && o.cfg.pkg) { freePkg = optPkg; optPkg = 0; }       /* 패밀리 — 풀옵션 무료 */
    var opt = optColor + optTrim + optPkg;
    var chaD = (typeof charismaBonus === 'function') ? charismaBonus().car : 0;   /* ✨ 매력 — 차량 우대 */
    var disc = Math.round((base + opt) * (DEALER_TIERS[t].disc + chaD));
    var carTotal = Math.max(0, base + opt - disc);
    var it = carIns(o.cfg.ins), pct = it.pct;
    var insBase = Math.round(carTotal * pct);
    var insDiscPct = 0.05 * pbRelLv() + (t >= 3 ? 0.20 : 0);
    var insPrem = Math.round(insBase * (1 - insDiscPct));
    return { c: c, col: col, tr: tr, base: base, optColor: optColor, optTrim: optTrim, optPkg: optPkg,
      freeColor: freeColor, freePkg: freePkg, opt: opt, disc: disc, carTotal: carTotal,
      ins: it, insBase: insBase, insDisc: Math.round(insBase * insDiscPct), insPrem: insPrem,
      total: carTotal + insPrem };
  }
  function motorPlateNo(i) {
    var head = ['12', '23', '34', '45', '56', '67', '78'][i % 7];
    return head + '가 ' + (1000 + (i * 137) % 8999);
  }
  function motorsValue() {
    var v = 0;
    /* 🛡️ 6차 — 잔존가 = 차량가 × 잔존율(보험 78/85/92% + 옵션 +6%p)
       📉 2026-11-29 — 보유일 감가(−0.5%p/일 · 최저 35%)까지 반영한 carResaleVal 하나로 통일.
       [🚗 매각]이 돌려주는 현금과 정확히 같은 금액 → 총순자산이 매각으로 보존된다. */
    motorsState().cars.forEach(function (c) { v += carResaleVal(c); });
    return Math.round(v * 100) / 100;
  }
  function garagePub() {
    var o = motorsState();
    var ups = [];
    GARAGE_UPGS.forEach(function (u) { if (o.upgs && o.upgs[u.k]) ups.push(u.k); });
    return { n: o.cars.length, val: Math.round(motorsValue()), upgs: ups, cars: o.cars.slice(-6).map(function (c) {
      return { id: c.id, color: c.color, trim: c.trim };
    }) };
  }


  /* ── 🖼️ 얼굴 클릭 → 전신 실사 확대 + 등급·상세 (상점 · 비서실 · 전략실 · 전시장) ── */
  function secFullDark(id) { return secImgBase(id) + 'full.webp'; }   /* 클릭 확대 — 어두운 배경 전신 */
  function advFullDark(id) {
    if (isUsAdvId(id)) return './assets/us-adv/' + String(id) + '-full.webp';
    if (isSpId(id)) return CK5_IMG.adv + 'sp-adv-' + String(id).slice(2) + '-full.webp';
    return ADV_IMG + 'adv-' + id + '-full.webp';
  }
  function ck5Zoom(kind, id) {
    var m = document.getElementById('crewZoom');
    if (!m) return;
    var img = document.getElementById('czImg'), nm = document.getElementById('czName');
    var cap = document.getElementById('czCap'), info = document.getElementById('czInfo');
    var sheet = m.querySelector('.cz-s');
    var src = '', fallbackSrc = '', name = '', role = '', pers = '', taste = '', grade = '', body = '';
    var tagHTML = '', capText = '';      /* 9차-e — AI 팀원 상세(레벨·기법·성향·일급·몸값) */
    if (kind === 'pb') {
      src = './assets/bank/pb-seoyeon-full-transparent.webp';
      name = '김서연'; role = '초코퀀트은행 수석 PB'; pers = '정중 · 분석 · 신뢰'; taste = '☕ 커피,📚 책,🌿 식물'; grade = 'S';
      body = '🤝 PB 친분도 <span class="czv">' + Math.round(pbRel()) + '/100 · ' + esc(pbRelName()) + '</span>'
        + '<br>대출 한도 <span class="czv">×' + pbLoanMul().toFixed(1) + '</span> · 금리 <span class="czv">−'
        + (0.0002 * pbRelLv() * 100).toFixed(2) + '%p/일</span> · 보험료 <span class="czv">−' + Math.round(pbInsDisc() * 100) + '%</span>'
        + '<br>🎀 취향 ' + esc('☕ 커피,📚 책,🌿 식물') + ' — 같은 취향 선물은 친분도 +15'
        + '<br><em style="color:#A8C2D8">VIP 라운지에서 예금·대출·보험·세금·파산 상담을 1:1로 도와드립니다.</em>';
    } else if (kind === 'dealer') {
      src = CK5_IMG.cars + 'dealer-full.webp';
      /* 2026-11-29 — 점장은 등급(S급) 배지를 쓰지 않는다 */
      name = MOTOR_DEALER.nm; role = MOTOR_DEALER.role; pers = MOTOR_DEALER.pers; taste = MOTOR_DEALER.taste; grade = '';
      body = '<ul style="margin:6px 0 0;padding-left:15px;line-height:1.6">'
        + MOTOR_DEALER.career.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'
        + '<p style="margin-top:6px">🤝 친분도 <b>' + Math.round(dealerRel()) + '/100 · ' + esc(dealerTier().nm) + '</b> — ' + esc(dealerTier().note) + '</p>';
    } else if (kind === 'crew') {
      /* 👥 AI 팀원 — 회사 방문 카드의 이름 칩에서 열린다.
         · 사진(초상화) · 전문 기법 · 성향 · 레벨 · 일급 · 몸값을 한 창에 보여 준다.
         · 방문한 회사(6인 시드)면 서버에 공개된 그 팀원의 누적 손익·레벨도 함께. */
      var cw = null, idParts = String(id || '').split('|'), idKey = idParts[0], idName = idParts[1] || '';
      CREW.forEach(function (x) { if (x.nm === idKey || x.k === idKey) cw = x; });
      if (!cw) return;
      var tend = CREW_TEND[cw.k] || 'bal';
      var tendTxt = String(TEND_LABEL[tend] || '').replace(/^[^\s]+\s/, '');
      var ctx = (window.__vstCtx || null), st = null;
      try { st = (ctx && ctx.row) ? crewStatOf(ctx.row, cw.k) : null; } catch (e) { st = null; }
      /* 🖼️ 같은 사람 = 같은 사진 — 이름으로 사람을 먼저 찾고, 없으면 내 회사 첫 사람 */
      var selfCtx = !ctx || !ctx.nm || String(ctx.nm) === lbName();   /* 방문 문맥이 없거나 내 회사 */
      var namedP = (selfCtx && idName) ? (crewPeople().filter(function (p) { return personName(p) === idName; })[0] || null) : null;
      var mineP = namedP || personById(cw.k) || (selfCtx ? ((peopleOfRole(cw.k) || [])[0] || null) : null);
      var lvC = (st && st.lv) ? hqNum(st.lv) : (mineP ? personLv(mineP) : 1);
      var salC = (st && st.sal) ? hqNum(st.sal) : (mineP ? personSal(mineP) : Math.round(cw.pay * CREW_PAY_BASE));
      var valC = mineP ? crewValue(cw.k) : Math.round(cw.price * (1 + 0.2 * (lvC - 1)));
      /* 🖼️ 카드와 100% 같은 사진 — 내 팀원은 그 사람 컷, 남의 회사는 이름 고정 컷 */
      src = mineP
        ? (crewFaceOf(mineP.id) || crewFaceByName(cw.k, idName) || crewFaceOf(cw.k))
        : (crewFaceByName(cw.k, idName) || crewFaceOf(cw.k) || crewFace(cw.k));
      name = cw.nm; role = cw.skill;
      tagHTML = '<span class="cz-vs">Lv.' + lvC + '</span>';
      capText = cw.skill + ' · ' + tendTxt + ' · Lv.' + lvC;
      body = '몸값 <span class="czv">' + hqGold(valC) + '</span> · 일급 <span class="czv">' + hqGold(salC) + '</span>/일<br>'
        + '🎯 전문 기법 <span class="czv">' + esc(cw.skill) + '</span><br>'
        + '🧭 성향 <span class="czv">' + esc(TEND_LABEL[tend] || '') + '</span><br>'
        + '📊 베타 <span class="czv">' + hqNum(cw.beta).toFixed(2) + '</span> · 설계 운용 <span class="czv">' + hqGold(cw.alloc) + '</span>'
        + (st && st.pnl != null ? '<br>💰 ' + esc(ctx && ctx.nm ? ctx.nm : '') + ' 님 회사 누적 손익 <span class="czv">' + hqSigned(st.pnl) + '</span>' : '')
        + (mineP ? '<br>⭐ 오늘 실적 <span class="czv">' + hqSigned(crewOneDay(cw)) + '</span> · 현재 운용 <span class="czv">' + hqGold(crewAllocOf(cw)) + '</span>' : '')
        + '<br><em style="color:#A8C2D8">💌 이 팀원을 내 회사로 스카우트하려면 위의 💌 스카우트 창을 쓰세요.</em>';
    } else if (kind === 'sec') {
      var s = secInfo(id);
      if (!s) return;
      fallbackSrc = secFullDark(s.id);
      var currentSec = mySec();
      var visit = window.__vstCtx;
      var ownView = !visit || !visit.nm || String(visit.nm) === lbName();
      src = (ownView && currentSec && currentSec.id === s.id && secEquippedFitSrc(s, '512')) || fallbackSrc;
      name = s.nm; role = s.role; pers = s.pers; taste = s.taste; grade = secGrade(s);
      body = '고용가 <span class="czv">' + hqGold(s.price) + '</span> · 급여/일 <span class="czv">' + hqGold(s.pay) + '</span>/일<br>'
        + '🎯 능력 <span class="czv">' + esc(s.abil) + '</span>' + (s.buff ? '<br>🌟 고유 버프 <span class="czv">' + esc(secBuffText(s)) + '</span>' : '')
        + '<br>🎀 취향 ' + esc(s.taste) + ' — 같은 취향 선물은 친분도 +15'
        + (function () {                          /* ❤️ 12차 — 상세 팝업에 현재 충성심 */
            var lv = null, who = '';
            if (mySec() && mySec().id === s.id) { lv = secLoyal(); who = '내 전담 비서'; }
            else { var cs = window.__vstCtx; if (cs && cs.row) { lv = pubSecLoyal(cs.row, s); who = (cs.nm || '') + ' 회사'; } }
            if (lv == null) return '';
            return '<br>❤️ 충성심 <span class="czv">' + lv + '% · ' + loyalWord(lv) + '</span>'
              + (who ? ' · ' + esc(who) : '') + (staffLoyFire(lv) ? ' <span class="loy-fire">🔥 이직 유력</span>' : '');
          })()
        + (mySec() && mySec().id === s.id ? '<br>💼 현재 <span class="czv">내 전담 비서</span> · 친분도 ' + Math.round(secState().rel) + '/100' : '');
    } else {
      var a = advInfo(id);
      if (!a) return;
      src = advFullDark(a.id); name = a.nm; role = a.role; pers = a.pers; taste = a.taste; grade = advGrade(a);
      body = '영입가 <span class="czv">' + hqGold(a.price) + '</span> · 주력 <span class="czv">' + esc(a.field) + '</span><br>'
        + '🌟 고유 버프 <span class="czv">' + esc(advBuffText(a)) + '</span><br>🎀 취향 ' + esc(a.taste)
        + (a.say ? '<br><em style="color:#A8C2D8">“' + esc(a.say) + '”</em>' : '')
        + ((advState().list || []).indexOf(a.id) >= 0 ? '<br>🎯 현재 <span class="czv">모신 고문</span>' : '')
        + (function () {                          /* ❤️ 12차 — 상세 팝업에 현재 충성심 */
            var lv = null, who = '';
            if ((advState().list || []).indexOf(a.id) >= 0) { lv = advLoyal(a.id); who = '내 회사'; }
            else { var cs2 = window.__vstCtx; if (cs2 && cs2.row) { lv = pubAdvLoyal(cs2.row, a); who = (cs2.nm || '') + ' 회사'; } }
            if (lv == null) return '';
            return '<br>❤️ 충성심 <span class="czv">' + lv + '% · ' + loyalWord(lv) + '</span>'
              + (who ? ' · ' + esc(who) : '') + (staffLoyFire(lv) ? ' <span class="loy-fire">🔥 이직 유력</span>' : '');
          })();
    }
    if (!src) return;
    if (sheet) sheet.classList.add('full');
    if (img) {
      img.onerror = fallbackSrc && src !== fallbackSrc ? function () {
        img.onerror = null;
        img.src = fallbackSrc;
      } : null;
      img.src = src;
      img.alt = name + ' 전신';
    }
    /* 등급 배지가 없는 인물(모터스 점장)은 이름만 — 빈 배지·기본 'B급' 폴백을 붙이지 않는다 */
    var badgeHTML = tagHTML || (grade ? gradeBadge(grade) : '');
    if (nm) nm.innerHTML = esc(name) + (badgeHTML ? ' <span class="cz-g5">' + badgeHTML + '</span>' : '');
    if (cap) cap.textContent = capText || (role + ' · ' + pers + ' · 🎀 ' + taste);
    if (info) info.innerHTML = body;
    m.classList.add('open');
    m.setAttribute('aria-hidden', 'false');
    var bodyEl = m.querySelector('.cz-s');
    if (bodyEl) { try { bodyEl.scrollTop = 0; } catch (e) {} }
  }

  /* ── 전시장 페인트 ─────────────────────────────────────────────────────── */
    var motorResumeShow;
  function motorDealerPlateHTML(below) {
    var t = dealerTierIdx();
    return '<div class="m5-plate' + (below ? ' m5-plate-below' : '') + '"><b>' + esc(MOTOR_DEALER.nm) + '<em>★ ' + esc(MOTOR_DEALER.role) + '</em></b>'
      + '<span>🎀 취향 ' + esc(MOTOR_DEALER.taste) + ' · ' + esc(MOTOR_DEALER.pers) + '</span>'
      + '<p>“' + esc(MOTOR_DEALER.line) + '”</p>'
      + '<div class="m5-rel"><b>🤝 친분도 ' + Math.round(dealerRel()) + '/100 · ' + esc(DEALER_TIERS[t].nm) + '</b>'
      + '<span class="m5-rel-g"><i style="width:' + Math.max(2, dealerRel()) + '%"></i></span>'
      + '<span>' + esc(DEALER_TIERS[t].note) + '</span></div>'
      + '<div class="m5-plate-act">'
      + '<button type="button" data-gift-open="dealer:' + escAttr(MOTOR_DEALER.nm) + ':' + escAttr(MOTOR_DEALER.taste) + '">🎁 선물</button>'
      + '<button type="button" class="cy" data-ck5zoom="dealer:' + escAttr(MOTOR_DEALER.nm) + '">🔍 전신</button>'
      + '<button type="button" class="cy" data-motor-resume="1">📄 프로필</button>'
      + '<button type="button" class="cy" data-motor-focus="1">💬 상담</button></div></div>';
  }
  function motorResumeHTML() {
    return '<div class="m5-resume"><h4>🏎️ 김도현 수석 점장 — 프로필 · 취향 &amp; 친분 혜택</h4>'
      + '<div class="m5-rv-row"><span>🎀 ' + esc(MOTOR_DEALER.taste) + '</span><span>' + esc(MOTOR_DEALER.pers) + '</span><span>경력 12년 · 출고 3,400대</span></div>'
      + '<ul>' + MOTOR_DEALER.career.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'
      + '<p class="m5-note">친분도가 오르면 <b>차량 할인 · 무료 옵션 · VIP 혜택</b>이 열립니다 — 🎁 선물(취향 일치 +15)이나 상담으로 올릴 수 있습니다.</p></div>';
  }
  function motorChatHTML() {
    var o = motorsState();
    /* 🗨️ 2026-11-29 6차 — 은행 PB·면담과 같이 **한 창에서 최신 질문·답변만 교체**한다
       (예전에는 slice(-6) 이라 상담이 아래로 계속 쌓였다) */
    var log = o.log.length
      ? (function (x) {
          return '<div class="pb-qa"><div class="pb-q-line"><b>🙋 내 질문</b><span>' + esc(x.q) + '</span></div>'
            + '<div class="pb-a-line"><b class="pb-a-who">🏎️ 김도현 점장</b><div class="pb-a-body">'
            + esc(x.a).replace(/\n/g, '<br>') + '</div></div></div>';
        })(o.log[o.log.length - 1])
      : '<div class="pb-qa"><div class="pb-a-line"><b class="pb-a-who">🏎️ 김도현 점장</b><div class="pb-a-body">'
        + esc(MOTOR_DEALER.line) + '</div></div></div>';
    return '<div class="m5-chat"><div class="pb-log" id="motorLog">' + log + '</div>'
      + '<div class="m5-q">'
      + ['💰 예산에 맞는 차 추천', '🏁 가장 빠른 차는?', '💳 오토론 조건 알려줘', '🛡️ 어떤 보험을 들어야 해?', '🔑 내 차고 구경'].map(function (q) {
          return '<button type="button" data-motor-ask="' + escAttr(q) + '">' + esc(q) + '</button>';
        }).join('') + '</div>'
      + '<div class="m5-ask"><input type="text" id="motorQIn" maxlength="120" autocomplete="off" placeholder="차 · 예산 · 오토론 · 보험 무엇이든 물어보세요" aria-label="전시장 점장 김도현에게 질문">'
      + '<button type="button" data-motor-send="1">상담</button></div></div>';
  }
  function motorSpecText(c, q) {
    var hpB = 1 + q.tr.pct * 0.55;
    return { hp: Math.round(c.hp * hpB), zero: Math.max(1.8, Math.round((c.zero - q.tr.pct * 1.1) * 10) / 10) };
  }
  function paintMotors() {
    var host = document.querySelector('[data-motors-room]');
    if (!host) return;
    var o = motorsState(), q = carQuote(), t = dealerTierIdx(), sp = motorSpecText(q.c, q);
    var bal = shopBalance();
    var carsHTML = CARS.map(function (c) {
      var own = o.cars.some(function (x) { return x.id === c.id; });
      return '<button type="button" class="m5-car' + (o.cfg.car === c.id ? ' on' : '') + '" data-motor-sel="' + c.id + '"'
        + ' aria-pressed="' + String(o.cfg.car === c.id) + '">'
        + '<img alt="' + escAttr(c.nm) + '" loading="lazy" src="' + CK5_IMG.cars + c.id + '.webp">'
        + '<b>' + esc(c.nm) + (own ? ' ✓' : '') + '</b><i>' + esc(c.tone) + '</i>'
        + '<span class="m5-car-sp"><span>' + c.hp + '마력</span><span>0-100 ' + c.zero + 's</span><span>' + c.top + 'km/h</span><span>' + esc(c.seat) + '</span></span>'
        + '<u>' + hqGold(c.price) + (own ? ' · 보유' : '') + '</u></button>';
    }).join('');
    var swatches = CAR_COLORS.map(function (x) {
      var free = (t >= 2 && x.add > 0);
      return '<button type="button" class="m5-sw' + (o.cfg.color === x.k ? ' on' : '') + '" data-motor-color="' + x.k + '"'
        + ' title="' + escAttr(x.nm + ' — ' + carOptBenefitText({ color: x.k, trim: 'std', pkg: 0 })) + '">'
        + '<i style="background:' + x.hex + '"></i><b>' + esc(x.nm) + '</b>'
        + '<u>' + (x.add ? (free ? '무료(VIP)' : '+' + hqGold(x.add)) : '기본') + '</u>'
        + '<span class="m5-swb">' + (x.cha ? '✨+' + x.cha + ' ' : '') + (x.resale ? '잔존+' + Math.round(x.resale * 100) + '%' : '') + '</span>'
        + '</button>';
    }).join('');
    var trims = CAR_TRIMS.map(function (x) {
      return '<button type="button" class="m5-chip' + (o.cfg.trim === x.k ? ' on' : '') + '" data-motor-trim="' + x.k + '"'
        + ' title="' + escAttr(x.nm + ' — ' + carOptBenefitText({ color: 'black', trim: x.k, pkg: 0 })) + '">'
        + esc(x.nm) + ' <u>' + (x.pct ? '+' + hqGold(Math.round(q.base * x.pct)) : '기본') + '</u></button>';
    }).join('');
    /* 🎨 지금 고른 옵션의 실제 혜택 한 줄 */
    var curOpt = '<div class="ck6-opt"><b>🎨 지금 옵션 혜택</b>'
      + '<span>' + esc(carOptBenefitText({ color: o.cfg.color, trim: o.cfg.trim, pkg: o.cfg.pkg })) + '</span>'
      + '<em>컬러 ' + esc((carColor(o.cfg.color) || {}).nm || '') + ' · 트림 ' + esc((carTrim(o.cfg.trim) || {}).nm || '')
      + (o.cfg.pkg ? ' · ' + esc(CAR_PKG.nm) : '') + '</em></div>'
      + '<div class="ck6-opt-g">'
      + CAR_COLORS.map(function (x) {
          return '<span class="ck6-opt-c' + (o.cfg.color === x.k ? ' on' : '') + '">🎨 ' + esc(x.nm)
            + ' <b>✨+' + x.cha + ' · 잔존+' + Math.round(x.resale * 100) + '%</b></span>';
        }).join('')
      + CAR_TRIMS.map(function (x) {
          return '<span class="ck6-opt-c' + (o.cfg.trim === x.k ? ' on' : '') + '">⚙️ ' + esc(x.nm)
            + ' <b>✨+' + x.cha + ' · 잔존+' + Math.round(x.resale * 100) + '% · 🤝+' + x.scout + '</b></span>';
        }).join('')
      + '<span class="ck6-opt-c' + (o.cfg.pkg ? ' on' : '') + '">🧾 ' + esc(CAR_PKG.nm)
      + ' <b>✨+' + CAR_PKG.cha + ' · 잔존+' + Math.round(CAR_PKG.resale * 100) + '% · 🤝+' + CAR_PKG.scout + '</b></span>'
      + '</div>';
    var pkgFree = (t >= 3 && o.cfg.pkg);
    var pkgBtn = '<button type="button" class="m5-chip' + (o.cfg.pkg ? ' on' : '') + '" data-motor-pkg="1" title="' + escAttr(CAR_PKG.note) + '">'
      + '🧾 ' + esc(CAR_PKG.nm) + ' <u>' + (o.cfg.pkg ? (pkgFree ? '무료(VIP)' : '+' + hqGold(Math.round(q.base * CAR_PKG.pct))) : '+' + hqGold(Math.round(q.base * CAR_PKG.pct))) + '</u></button>';
    var insHTML = CAR_INS.map(function (x) {
      var prem = Math.round(q.carTotal * x.pct * (1 - (0.05 * pbRelLv() + (t >= 3 ? 0.20 : 0))));
      return '<button type="button" class="m5-chip' + (o.cfg.ins === x.k ? ' on' : '') + '" data-motor-ins="' + x.k + '" title="' + escAttr(x.note) + '">'
        + (x.k === 'vip' ? '🛡️ ' : (x.k === 'full' ? '🚗 ' : '📄 ')) + esc(x.nm) + ' <u>' + hqGold(prem) + '</u></button>';
    }).join('');
    /* 🛡️ 보험 3종 혜택 비교 박스 — 보험료·보장 범위·잔존가·오토론 금리·수리비 보장을 한눈에 */
    var insCmp = CAR_INS.map(function (x) {
      var prem = Math.round(q.carTotal * x.pct * (1 - (0.05 * pbRelLv() + (t >= 3 ? 0.20 : 0))));
      var on = (o.cfg.ins === x.k);
      return '<div class="ck6-ins-c' + (on ? ' on' : '') + '" data-motor-ins="' + x.k + '" role="button" tabindex="0">'
        + '<div class="ck6-ins-t">' + (x.k === 'vip' ? '🛡️ ' : (x.k === 'full' ? '🚗 ' : '📄 ')) + esc(x.nm)
        + (on ? ' <b class="ck6-ins-on">가입</b>' : '') + '</div>'
        + '<div class="ck6-ins-p">보험료 <b>' + hqGold(prem) + '</b><em>/년 1회</em></div>'
        + '<div class="ck6-ins-r"><span>🛡️ 보장</span><b>' + esc(x.cover) + '</b></div>'
        + '<div class="ck6-ins-r"><span>🏎️ 보험 기준 잔존율</span><b>' + Math.round(x.resale * 100) + '%</b></div>'
        + '<div class="ck6-ins-r"><span>💳 오토론 금리</span><b>' + (x.aprCut ? '−' + (x.aprCut * 100).toFixed(2) + '%p' : '우대 없음') + '</b></div>'
        + '<div class="ck6-ins-r"><span>🔧 돌발 수리비</span><b>' + (x.repair >= 1 ? '100% 보장(자기부담 0)' : (x.repair > 0 ? Math.round(x.repair * 100) + '% 보장' : '자기부담 100%')) + '</b></div>'
        + '</div>';
    }).join('');
    var myCarVal = Math.round(q.carTotal * carInsOf(o.cfg.ins).resale);
    var insCmpBox = '<div class="ck6-ins"><div class="ck6-ins-h">🛡️ 보험 3종 — 실제 혜택 비교'
      + '<em>보험 효과는 차량 매각가에 반영됩니다. 보험료와 보장 한도는 자산에 따로 더하지 않습니다.</em></div>'
      + '<div class="ck6-ins-grid">' + insCmp + '</div>'
      + '<p class="ck6-ins-note">예상 차량 매각가 <b>' + hqGold(myCarVal) + '</b> ('
      + Math.round(carInsOf(o.cfg.ins).resale * 100) + '%) · 일일 유지비는 차량가의 <b>0.01%</b>(연료·세금), '
      + '하루 <b>8% 확률</b>의 돌발 수리비(차량가 0.8%)는 보험 보장률만큼 회사가 대신 냅니다 · PB 친분도·점장 할인은 보험료에 별도 적용</p></div>';
    var need = Math.max(0, carQuote().total - bal);
    var room = carLoanRoom();
    var mon = carMonthly(need, o.cfg.months);
    var monthsHTML = [12, 24, 36, 48].map(function (m) {
      return '<button type="button" class="m5-chip' + (o.cfg.months === m ? ' on' : '') + '" data-motor-months="' + m + '">' + m + '개월</button>';
    }).join('');
    var own = o.cars;
    var ownHTML = own.length
      ? '<div class="m5-strip">' + own.slice(-6).map(function (x) {
          var c = carInfo(x.id), col = carColor(x.color), tr = carTrim(x.trim);
          return '<span>🏎️ ' + esc(c.nm) + ' · ' + esc(col.nm) + ' · ' + esc(tr.nm) + '</span>';
        }).join('') + '</div>'
      : '<p class="m5-note">아직 차고가 비어 있습니다 — 첫 차를 출고해 보세요.</p>';
    var gear = (function () {
      try { return '<div class="m5-style">' + ck5StyleChips('ceo') + '</div>'; } catch (e) { return ''; }
    })();
    host.innerHTML =
      '<div class="m5-wrap">'
      + '<div class="m5-hero" style="background-image:url(\'' + CK5_IMG.cars + 'showroom-bg.webp\')">'
      + '<div class="m5-hero-scene">'
      + '<img class="m5-hero-car" data-ck6car="hero" alt="' + escAttr(q.c.nm) + ' 전시 차량" src="' + CK5_IMG.cars + q.c.id + '-cut.webp" style="filter:' + q.col.fx + '">'
      + '<img class="m5-dealer" alt="전시장 수석 점장 김도현" data-ck5zoom="dealer:' + escAttr(MOTOR_DEALER.nm) + '" src="' + CK5_IMG.cars + 'dealer-full-transparent.webp">'
      + '</div>'
      + '</div>'
      + '<div class="stage-below m5-hero-cap">'
      + '<div class="m5-hero-tag"><b>🏎️ 초코퀀트 모터스 전시장</b><i>오션뷰 전시장 · 점장과 함께 차량을 고릅니다</i></div>'
      + '<span class="m5-hero-chip">🏎️ ' + esc(q.c.nm) + ' · ' + esc(q.col.nm) + ' · ' + esc(q.tr.nm) + '</span>'
      + '</div>'
      + motorDealerPlateHTML(true)
      + (motorResumeShow ? motorResumeHTML() : '')
      + '<div class="m5-sec">🪙 내 지갑 <b style="color:#FFD98A">' + hqGold(bal) + '</b><em>대표 직급만 출고할 수 있습니다</em>'
      + '<span class="m5-sec-tag">🏦 오토론 한도 ' + hqGold(room) + '</span></div>'
      + '<div class="m5-sec">🏎️ 차량 8종<em>카드를 눌러 견적을 바꿉니다</em><span class="m5-sec-tag">보유 ' + own.length + '대</span></div>'
      + '<div class="m5-cars">' + carsHTML + '</div>'
      + '<div class="m5-sec">🎨 외장 컬러 · ⚙️ 휠/트림 · 🧾 패키지<em>선택에 따라 가격·스펙이 바뀝니다</em></div>'
      + '<div class="m5-stage" style="background-image:url(\'' + CK5_IMG.cars + 'showroom-bg.webp\')">'
      + '<img data-ck6car="stage" alt="' + escAttr(q.c.nm) + ' 견적 미리보기" src="' + CK5_IMG.cars + q.c.id + '-cut.webp" style="filter:' + q.col.fx + '">'
      + '</div>'
      + '<div class="stage-below m5-stage-cap"><b>' + esc(q.c.nm) + '</b><span>' + sp.hp + '마력 · 0-100 ' + sp.zero + 's · ' + q.c.top + 'km/h</span></div>'
      + '<div class="m5-swatches">' + swatches + '</div>'
      + '<div class="m5-opts">' + trims + pkgBtn + '</div>'
      + curOpt
      + '<div class="m5-sec" style="margin-top:10px">🛡️ 자동차 보험<em>출고 시 가입 · 보장 범위와 차량 잔존가에 반영</em></div>'
      + '<div class="m5-opts">' + insHTML + '</div>'
      + insCmpBox
      + '<p class="m5-note">' + esc(q.ins.note) + ' · 보험료 ' + hqGold(q.insBase) + ' → <b>' + hqGold(q.insPrem) + '</b>'
      + (q.insBase > q.insPrem ? ' (PB·VIP 할인 −' + hqGold(q.insDisc) + ')' : '') + '</p>'
      + '<div class="m5-sec" style="margin-top:10px">💳 결제 — 현금 / 🏦 VIP룸 오토론<em>현금 부족 시 은행 한도·PB 우대 금리 연동</em></div>'
      + '<div class="m5-opts">'
      + '<button type="button" class="m5-chip' + (o.cfg.pay === 'cash' ? ' on' : '') + '" data-motor-pay="cash">💵 현금 결제</button>'
      + '<button type="button" class="m5-chip' + (o.cfg.pay === 'loan' ? ' on' : '') + '" data-motor-pay="loan">🏦 오토론 (' + carAprText() + ')</button>'
      + '</div>'
      + (o.cfg.pay === 'loan' ? '<div class="m5-opts" style="margin-top:5px">' + monthsHTML + '</div>' : '')
      + '<div class="m5-lines">'
      + '<div class="m5-line"><span>차량가 · ' + esc(q.c.cls) + '</span><b>' + hqGold(q.base) + '</b></div>'
      + '<div class="m5-line"><span>외장 컬러 — ' + esc(q.col.nm) + '</span><b>' + (q.optColor ? '+' + hqGold(q.optColor) : (q.freeColor ? '무료(VIP)' : '기본')) + '</b></div>'
      + '<div class="m5-line"><span>휠/트림 — ' + esc(q.tr.nm) + '</span><b>' + (q.optTrim ? '+' + hqGold(q.optTrim) : '기본') + '</b></div>'
      + '<div class="m5-line"><span>' + esc(CAR_PKG.nm) + '</span><b>' + (q.optPkg ? '+' + hqGold(q.optPkg) : (q.freePkg ? '무료(VIP)' : '미선택')) + '</b></div>'
      + (q.disc ? '<div class="m5-line good"><span>🤝 점장 친분도 ' + esc(DEALER_TIERS[t].nm) + ' 할인 ' + Math.round(DEALER_TIERS[t].disc * 100) + '%</span><b>−' + hqGold(q.disc) + '</b></div>' : '')
      + '<div class="m5-line good"><span>✨ 매력 우대 — 내 매력 ' + charisma() + ' (' + charismaTier() + ')</span><b>차량가 −'
      + Math.round(charismaBonus().car * 100) + '%</b></div>'
      + '<div class="m5-line"><span>🛡️ ' + esc(q.ins.nm) + '</span><b>' + hqGold(q.insPrem) + '</b></div>'
      + '<div class="m5-total"><span>출고 총액 (보험 포함)</span><b>' + hqGold(q.total) + '</b></div>'
      + (o.cfg.pay === 'loan' && need > 0
          ? '<div class="m5-line' + (need > room ? '' : ' vip') + '"><span>🏦 오토론 ' + o.cfg.months + '개월 · 월 예상 ' + hqGold(mon) + ' (연 ' + (carApr() * 100).toFixed(1) + '%)</span><b>필요 ' + hqGold(need) + '</b></div>'
          : '')
      + '</div>'
      + (need > 0 && o.cfg.pay === 'cash' ? '<div class="m5-warn">현금이 ' + hqGold(need) + ' 부족합니다 — 🏦 VIP룸 오토론(한도 ' + hqGold(room) + ')으로 출고할 수 있습니다.</div>' : '')
      + (o.cfg.pay === 'loan' && need > room ? '<div class="m5-warn">오토론이 은행 한도를 넘습니다 — 한도 ' + hqGold(room) + ' (PB 친분도가 오르면 한도가 늘어납니다) · 현금을 더 넣거나 차량을 낮춰 주세요.</div>' : '')
      + (o.cfg.pay === 'loan' && need <= room && need > 0 ? '<div class="m5-ok">🏦 초코퀀트 은행 오토론 ' + hqGold(need) + ' 승인 예정 — 대출원리금에 합산되고, 은행에서 언제든 상환할 수 있습니다.</div>' : '')
      + (!carCeoOk() ? '<div class="m5-warn">👑 차량 출고는 <b>대표 직급 이상</b>만 가능합니다 — 🏢 상점에서 회사를 설립하면 대표가 됩니다.</div>' : '')
      + '<button type="button" class="m5-buy" data-motor-buy="1"'
      + ((!carCeoOk() || (o.cfg.pay === 'cash' && need > 0) || (o.cfg.pay === 'loan' && need > room)) ? ' aria-disabled="true" disabled' : '') + '>'
      + (carCeoOk() ? '🏁 ' + esc(q.c.nm) + ' 출고하기 · ' + hqGold(q.total) : '👑 대표 직급 전용 — 회사 설립 후 출고')
      + '</button>'
      + '<div class="m5-sec" style="margin-top:12px">🔑 내 차고<em>출고한 차량은 차고에 전시됩니다 · 회사 방문 게스트도 구경 가능</em></div>'
      + ownHTML + gear
      + '<div class="m5-opts" style="margin-top:6px"><button type="button" class="m5-buy2" data-room-open="garage">🔑 내 차고 열기</button>'
      + '<button type="button" class="m5-buy2" data-gift-open="dealer:' + escAttr(MOTOR_DEALER.nm) + ':' + escAttr(MOTOR_DEALER.taste) + '">🎁 점장에게 선물 (친분도 ↑ → 할인·무료 옵션)</button></div>'
      + '<div class="m5-sec" style="margin-top:12px">💬 김도현 점장 상담<em>제미나이 실시간 · 최신 1건이 한 창에서 교체됩니다</em></div>'
      + motorChatHTML()
      + '</div>';
    try { ck6PlaceCars(host); } catch (e) {}
    var log = document.getElementById('motorLog');
    if (log) log.scrollTop = log.scrollHeight;
    var sub = document.getElementById('motorsSub');
    if (sub) sub.textContent = '전시장 · 수석 점장 김도현 · 친분도 ' + Math.round(dealerRel()) + '/100';
  }

  /* ── 차량 출고 ─────────────────────────────────────────────────────────── */
  function motorBuy(conf) {
    var o = motorsState(), q = carQuote(), bal = shopBalance();
    if (!carCeoOk()) { hqToast('👑 차량 출고는 회사를 설립한 대표 직급 이상만 가능합니다', 'warn'); return; }
    var need = Math.max(0, q.total - bal), room = carLoanRoom();
    if (o.cfg.pay === 'cash' && need > 0) { hqToast('현금이 부족합니다 — ' + hqGold(need) + ' 부족 · 🏦 오토론을 선택해 주세요', 'warn'); return; }
    if (o.cfg.pay === 'loan' && need > room) { hqToast('오토론이 은행 한도를 넘습니다 — 한도 ' + hqGold(room), 'warn'); return; }
    if (!conf) {
      ckConfirm('🏁 <b>' + esc(q.c.nm) + '</b>을(를) 출고하시겠습니까?<br>'
        + '· 차량가 ' + hqGold(q.base) + ' + 옵션 ' + hqGold(q.opt) + (q.disc ? ' − 친분도 할인 ' + hqGold(q.disc) : '') + '<br>'
        + '· 🛡️ ' + esc(q.ins.nm) + ' ' + hqGold(q.insPrem) + '<br>'
        + '· 총액 <b>' + hqGold(q.total) + '</b> — ' + (o.cfg.pay === 'loan' && need > 0
            ? '현금 ' + hqGold(bal) + ' + 오토론 ' + hqGold(need) + ' (' + o.cfg.months + '개월 월 ' + hqGold(carMonthly(need, o.cfg.months)) + ')'
            : '현금 결제') + '<br><em>출고 후 잔액 ' + hqGold(Math.max(0, bal - q.total)) + ' · 오토론은 은행 대출원리금에 합산</em>',
        function () { motorBuy(true); }, { ok: '출고' });
      return;
    }
    if (o.cfg.pay === 'loan' && need > 0) {
      var b = bank();
      b.loan = bankRound(b.loan + need);
      b.cash = bankRound(b.cash + need);          /* 대출금이 현금으로 들어와 차값에 쓰인다 */
    }
    SHOP.spent = ck4Round(hqNum(SHOP.spent) + q.total);
    o.cars.push({
      id: q.c.id, color: o.cfg.color, trim: o.cfg.trim, pkg: o.cfg.pkg, ins: o.cfg.ins,
      price: q.carTotal, paid: q.total, insPrem: q.insPrem,
      months: (o.cfg.pay === 'loan' && need > 0) ? o.cfg.months : 0,
      loan: (o.cfg.pay === 'loan' && need > 0) ? need : 0,
      at: ck4Today(), boughtDay: ck4Today(), plate: motorPlateNo(o.cars.length)
    });
    o.rel = Math.min(100, hqNum(o.rel) + 2);
    o.log = o.log.concat([{ q: '출고 ' + q.c.nm, a: '축하드립니다, 회장님. ' + q.c.nm + ' 출고 완료입니다. 차키는 제가 직접 전달드렸습니다. 안전 운전하십시오.' }]).slice(-12);
    shopSave();
    try { paintMotors(); } catch (e) {}
    try { paintGarage(); } catch (e) {}
    try { if (typeof lbPush === 'function') lbPush(true); } catch (e) {}
    hqToast('🏁 ' + q.c.nm + ' 출고 완료 — ' + hqGold(q.total) + ' · 🛡️ ' + q.ins.nm + ' 가입 · 🔑 내 차고에 전시', 'ok');
  }

  /* ── 🚗 차량 매각 (잔존가치 현금 회수) ─────────────────────────────────
     · 1차 확인 창(차종 · 매입가 · 적용 잔존율 · 수령 현금) → 확인 시 실행
     · 잔존가치 = carResaleVal(c) (motorsValue 와 같은 함수)
     · 회수금은 **SHOP.earn**(현금성 수입)에만 더한다 — SHOP.prize(운용손익)는 절대 건드리지 않는다
       (승진·트레이딩 손익 오염 방지). 차량 자산 −회수금 · 현금 +회수금 → 총순자산 보존. */
  function motorSellAt(i, conf) {
    var o = motorsState(), c = o.cars[i];
    if (!c) { hqToast('차량을 찾을 수 없습니다 — 차고를 새로 열어 주세요', 'warn'); return; }
    var info = carInfo(c.id);
    if (!info) { hqToast('차량 정보를 읽을 수 없습니다', 'warn'); return; }
    if (!carCeoOk()) { hqToast('👑 차량 매각은 회사를 설립한 대표 직급만 가능합니다', 'warn'); return; }
    var ins = carInsOf(c.ins), days = carDaysHeld(c);
    var baseRate = hqNum(carResaleOf(c)) + hqNum(carOptResale(c));
    var rate = carResaleRate(c), pct = carResalePct(c), val = carResaleVal(c);
    var keep = c.at || c.plate || '';            /* 확인 후 같은 차인지 대조할 지문 */
    if (!conf) {
      ckConfirm('🚗 <b>' + esc(info.nm) + '</b>을(를) 매각하시겠습니까?<br>'
        + '· 차량 <b>' + esc(info.nm) + '</b> · ' + esc((carColor(c.color) || {}).nm || '') + ' · ' + esc((carTrim(c.trim) || {}).nm || '') + (c.pkg ? ' · 풀옵션' : '') + '<br>'
        + '· 매입가 <b>' + hqGold(c.price) + '</b><br>'
        + '· 적용 잔존율 <b>' + carPctText(pct) + '%</b> — 🛡️ ' + esc(ins.nm) + ' ' + carPctText(hqNum(carResaleOf(c)) * 100) + '%'
        + ((hqNum(carOptResale(c)) > 0) ? ' + 옵션 ' + carPctText(hqNum(carOptResale(c)) * 100) + '%p' : '')
        + (garageHas('turn') ? ' + 🔄 전시관 ' + carPctText(CAR_TURN_PREMIUM * 100) + '%p' : '')
        + ' − 📉 감가 ' + carPpText(days * carDepPerDay() * 100) + '%p (' + days + '일 보유 · 하루 '
        + carPpText(carDepPerDay() * 100) + '%p)'
        + (rate <= carDepFloor() + 1e-9 ? ' · 최저 하한 ' + carPctText(carDepFloor() * 100) + '% 적용' : '') + '<br>'
        + '· 수령 현금 <b>' + hqGold(val) + '</b> (🪙 내 지갑으로 입금)<br>'
        + '<em>차량은 차고에서 사라지고, 총순자산은 차량 자산 ' + hqGold(val) + ' → 현금 ' + hqGold(val) + '로 그대로 보존됩니다.</em>',
        function () { motorSellAt(i, true); }, { ok: '매각', warn: true });
      return;
    }
    /* 실행 — 확인 사이에 상태가 바뀌었으면 중단(엉뚱한 차를 팔지 않는다) */
    var o2 = motorsState(), cur = o2.cars[i];
    if (!cur || cur.id !== c.id || String(cur.at || '') !== String(keep)) {
      hqToast('차고 상태가 바뀌어 매각을 취소했습니다 — 다시 시도해 주세요', 'warn');
      try { paintGarage(''); } catch (e) {}
      return;
    }
    var pay = carResaleVal(cur), paidPct = carResalePct(cur);
    o2.cars.splice(i, 1);
    SHOP.earn = Math.round((hqNum(SHOP.earn) + pay) * 100) / 100;      /* ⚠️ prize 는 건드리지 않는다 */
    shopSave();
    garageView = '';
    try { garagePub(); } catch (e) {}
    try { paintGarage(''); } catch (e) {}
    try { paintMotors(); } catch (e) {}
    try { paintShop(); } catch (e) {}          /* 🪙 지갑 HUD */
    try { paintBank(); } catch (e) {}          /* 🏦 총순자산 */
    try { paintAdminDash(); } catch (e) {}
    try { if (typeof lbPush === 'function') lbPush(true); } catch (e) {}
    hqToast('🚗 ' + info.nm + ' 매각 완료 — 잔존율 ' + carPctText(paidPct) + '% · 현금 ' + hqGold(pay) + ' 회수', 'ok');
  }

  /* ── 🏗️ 내 차고 업그레이드 구매 (대표 전용 · 1회 영구 장착) ─────────────── */
  function garageUpgBuy(k, conf) {
    var u = garageUpgOf(k);
    if (!u) return;
    if (!carCeoOk()) { hqToast('👑 차고 시설은 회사를 설립한 대표 직급만 구매할 수 있습니다', 'warn'); return; }
    if (garageHas(k)) { hqToast('이미 장착된 시설입니다 — ' + u.nm, 'warn'); return; }
    var bal = shopBalance();
    if (bal < u.price) { hqToast('🪙 현금이 부족합니다 — ' + hqGold(u.price - bal) + ' 부족 (가격 ' + hqGold(u.price) + ')', 'warn'); return; }
    if (!conf) {
      ckConfirm(u.em + ' <b>' + esc(u.nm) + '</b>을(를) 장착하시겠습니까?<br>'
        + '· 가격 <b>' + hqGold(u.price) + '</b> · 1회 구매로 <b>영구</b> 장착<br>'
        + '· 효과 — ' + esc(u.note) + '<br>'
        + '<em>장착 후 🪙 내 지갑 ' + hqGold(bal - u.price) + ' · 감가·매각가·유지비 계산에 즉시 반영됩니다</em>',
        function () { garageUpgBuy(k, true); }, { ok: '장착' });
      return;
    }
    var o = motorsState();
    if (!o.upgs || typeof o.upgs !== 'object') o.upgs = {};
    o.upgs[k] = 1;
    SHOP.spent = ck4Round(hqNum(SHOP.spent) + u.price);
    shopSave();
    try { garagePub(); } catch (e) {}
    try { paintGarage(); } catch (e) {}
    try { paintMotors(); } catch (e) {}
    try { paintShop(); } catch (e) {}
    try { paintBank(); } catch (e) {}
    try { paintAdminDash(); } catch (e) {}
    try { if (typeof lbPush === 'function') lbPush(true); } catch (e) {}
    hqToast(u.em + ' ' + u.nm + ' 장착 완료 — ' + hqGold(u.price) + ' · ' + u.short, 'ok');
  }

  /* ── 제미나이 상담 (hq-ai · 오프라인 대체 답변) ────────────────────────── */
  function motorLocalAnswer(q) {
    var s = String(q || ''), bal = shopBalance(), t = dealerTierIdx();
    var aff = CARS.filter(function (c) { return c.price <= bal + carLoanRoom(); }).slice(-2);
    if (/추천|골라|어떤 ?차|예산/.test(s)) {
      if (!aff.length) {
        /* 🛠️ P1 (2026-11-30) — car-1 가격은 차량표에서 읽는다(하드코딩 18,000 G = 실제의 3.6배였음) */
        var c1 = null;
        for (var i = 0; i < CARS.length; i++) if (CARS[i].id === 'car-1') { c1 = CARS[i]; break; }
        return '지금 예산에서는 car-1 (' + ((c1 && c1.nm) || '국산 프리미엄 세단') + ', '
          + hqGold(c1 ? c1.price : 5000) + ')부터 시작하시죠. 오토론을 쓰면 한도 ' + hqGold(carLoanRoom()) + '까지 더 열립니다.';
      }
      return '예산 ' + hqGold(bal) + ' + 오토론 한도 ' + hqGold(carLoanRoom()) + ' 기준으로는 ' + aff.map(function (c) { return c.nm + '(' + hqGold(c.price) + ')'; }).join(', ') + '를 권합니다. 용도가 도심이면 전기 GT, 접대면 럭셔리 세단입니다.';
    }
    if (/빠른|속도|스펙|퍼포먼스/.test(s)) return '0-100 기준 1위는 한정판 하이퍼 로드스터 2.2초, 2위 V12 하이퍼카 2.6초입니다. 시그니처 트림을 고르면 0.15초 더 당겨집니다.';
    if (/오토론|할부|대출|금리/.test(s)) {
      var need = Math.max(0, carQuote().total - bal);
      return 'PB 친분도 ' + pbRelLv() + '단계 → 오토론 ' + carAprText() + ' · 은행 남은 한도 ' + hqGold(carLoanRoom()) + '. 지금 견적 기준 필요 금액은 ' + hqGold(need) + ', ' + motorsState().cfg.months + '개월이면 월 ' + hqGold(carMonthly(need, motorsState().cfg.months)) + '입니다.';
    }
    if (/보험/.test(s)) {
      var qq = carQuote();
      return '보험료는 차량가의 책임 0.6% · 종합 1.3% · VIP 자차 2.2%입니다. 고가 차량은 VIP 자차보험을 권합니다 — '
        + '차고 자산가치 보전이 78% → 92%로 오르고, 오토론 금리 −0.60%p, 돌발 수리비 100% 보장(자기부담 0)입니다. '
        + '지금 견적(' + qq.c.nm + ') 기준 보험료는 ' + hqGold(qq.insPrem) + '입니다. PB 친분도 1단계당 5%, 패밀리면 20% 더 할인됩니다.';
    }
    if (/차고|구경|보유/.test(s)) {
      var n = motorsState().cars.length;
      return n ? '차고에 ' + n + '대가 있습니다. 출고가 ' + hqGold(motorsValue()) + ' 상당으로 잡혀 있고, 회사 방문 게스트도 차고를 구경할 수 있습니다.' : '차고가 비어 있습니다. 첫 차를 출고하시면 🔑 내 차고에 전시되고 게스트도 구경할 수 있습니다.';
    }
    if (/친분|할인|VIP/.test(s)) return '친분도 ' + Math.round(dealerRel()) + '/100 (' + DEALER_TIERS[t].nm + ') — ' + DEALER_TIERS[t].note + '. 선물은 취향(⌚ 시계 · ☕ 커피 · 📚 책)에 맞추면 +15씩 오릅니다.';
    return '말씀하신 내용으로 견적을 잡아 두었습니다. 차량 · 예산 · 오토론 · 보험 중 어떤 것부터 정리해 드릴까요?';
  }
  function motorAskAI(q) {
    var o = motorsState(), log = document.getElementById('motorLog');
    var s = mySec();
    var ctx = '전시장 점장 김도현 · 취향 ' + MOTOR_DEALER.taste + ' · 친분도 ' + Math.round(dealerRel()) + '/100'
      + ' · 회사 ' + (SHOP.company || '미창업') + ' · 지갑 ' + hqGold(shopBalance()) + ' · 오토론 한도 ' + hqGold(carLoanRoom())
      + ' · 보유 차량 ' + o.cars.length + '대 · 현재 견적 ' + carQuote().c.nm + ' ' + hqGold(carQuote().total);
    o.log = o.log.slice(-11);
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
            crewName: '김도현 · 전시장 수석 점장', crewSkill: '차량 상담·오토론·보험', rank: '점장', lv: 10,
            loyal: Math.round(dealerRel()), pnl: 0, curSalary: 0, newSalary: 0,
            companyName: SHOP.company || '', decision: null, context: ctx, message: q }),
          signal: ctl ? ctl.signal : undefined
        }).then(function (r) { if (!r.ok) throw new Error('x'); return r.json(); })
          .then(function (d) {
            var txt = d && typeof d.reply === 'string' ? d.reply.replace(/\s+/g, ' ').trim() : '';
            done(txt ? txt.slice(0, 600) : null);
          }).catch(function () { done(null); });
      } catch (e) { done(null); }
    });
    p.then(function (txt) {
      o.log = o.log.concat([{ q: q, a: txt || motorLocalAnswer(q) }]).slice(-12);
      o.rel = Math.min(100, hqNum(o.rel) + 1);          /* 상담도 친분도 +1 */
      shopSave();
      try { paintMotors(); } catch (e) {}
    });
  }
  function motorAskSend() {
    var inp = document.getElementById('motorQIn');
    if (inp && !hqAcceptPlayerText(inp.value, inp)) return;
    var q = String((inp && inp.value) || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!q) { hqToast('점장에게 물어볼 내용을 먼저 적어 주세요', 'warn'); return; }
    if (inp) inp.value = '';
    motorAskAI(q);
  }

  /* ── 🔑 내 차고 ────────────────────────────────────────────────────────── */
    var garageView;                                  /* '' = 내 차고 · 이름 = 게스트 구경 */
  function garageCarsOf(nm) {
    if (!nm || nm === lbName()) {
      return motorsState().cars.map(function (c, i) {
        return { id: c.id, color: c.color, trim: c.trim, pkg: c.pkg, ins: c.ins, price: c.price,
                 at: c.at, boughtDay: c.boughtDay, plate: c.plate, paid: c.paid, idx: i, mine: 1 };
      });
    }
    var hit = rankOf(nm), cs = (hit && hit.r && hit.r.crew_stats) || {};
    var g = cs._garage;
    return (g && Array.isArray(g.cars)) ? g.cars.map(function (c, i) { return { id: c.id, color: c.color, trim: c.trim, plate: '', paid: 0 }; }) : [];
  }
    var garageMode;          /* grid = 📋 한눈에 보기(격자) · show = 🖼️ 쇼룸 크게 보기(스포트라이트) */
    var garageIdx;                /* 쇼룸에서 지금 보고 있는 차량 번호 */
  function garagePublishedValue(who) {
    var found = rankOf(who), row = found && found.r;
    var stats = row && row.crew_stats;
    var v = stats && stats._car;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) v = stats && stats._garage && stats._garage.val;
    return { value: typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null,
      updated: String(row && row.updated_at || '') };
  }
  var garageRefreshKey = '', garageRefreshInstalled = false;
  function garageValueKey(who, valuation) {
    return who ? JSON.stringify([who, valuation.value, valuation.updated]) : 'mine:' + ck4Today();
  }
  function garageRefreshIfChanged() {
    if (document.visibilityState === 'hidden') return;
    var modal = document.getElementById('garageModal');
    if (!modal || modal.getAttribute('aria-hidden') !== 'false') return;
    var who = garageView && garageView !== lbName() ? garageView : '';
    if (garageValueKey(who, who ? garagePublishedValue(who) : null) !== garageRefreshKey) paintGarage();
  }
  function paintGarage(nm) {
    var host = document.querySelector('[data-garage-room]');
    if (!host) return;
    if (nm != null) garageView = String(nm || '');
    var who = garageView && garageView !== lbName() ? garageView : '';
    var valuation = who ? garagePublishedValue(who) : { value: motorsValue(), updated: ck4Today() };
    garageRefreshKey = garageValueKey(who, valuation);
    if (!garageRefreshInstalled) {
      garageRefreshInstalled = true;
      setInterval(garageRefreshIfChanged, 30000);
      document.addEventListener('visibilitychange', garageRefreshIfChanged);
    }
    var list = garageCarsOf(who || '');
    var n = list.length;
    garageIdx = n ? (((Math.round(garageIdx) % n) + n) % n) : 0;
    var title = document.getElementById('garageTitle'), sub = document.getElementById('garageSub');
    if (title) title.textContent = who ? (who + ' 님의 차고') : '내 차고';
    if (sub) sub.textContent = who ? '게스트 구경 모드 · ' + n + '대'
      : ('보유 ' + n + '대 · 회사 방문 게스트도 구경할 수 있습니다');

    /* ── 📋 격자 카드 한 장 ─────────────────────────────────────────────── */
    function cardOf(x) {
      var c = carInfo(x.id), col = carColor(x.color), tr = carTrim(x.trim);
      if (!c) return '';
      var mine = !!x.mine && !who;
      var hold = '';
      if (mine) {
        var hd = carDaysHeld(x), hr = carResalePct(x), hv = carResaleVal(x);
        hold = '<span class="m5-dep">📉 보유 ' + hd + '일 · 잔존율 ' + carPctText(hr) + '%</span>'
          + '<span class="m5-resale">💰 매각 회수 ' + hqGold(hv) + '</span>'
          + (carCeoOk()
              ? '<button type="button" class="m5-sell" data-motor-sell="' + hqNum(x.idx) + '">🚗 매각 (' + hqGold(hv) + ')</button>'
              : '<span class="m5-dep-warn">👑 매각은 대표 직급만</span>');
      }
      return '<div class="m5-gcard"><img alt="' + escAttr(c.nm) + '" loading="lazy" src="' + CK5_IMG.cars + c.id + '-cut.webp" style="filter:' + (col ? col.fx : 'none') + '">'
        + '<b>' + esc(c.nm) + '</b>'
        + '<span>' + esc(col ? col.nm : '') + ' · ' + esc(tr ? tr.nm : '') + ' · ' + c.hp + '마력</span>'
        + '<span>' + c.top + 'km/h · 0-100 ' + c.zero + 's · ' + esc(c.fuel) + '</span>'
        + (x.plate ? '<span class="m5-plate-no">' + esc(x.plate) + '</span>' : '')
        + hold
        + '</div>';
    }
    var gridHTML = '<div class="m5-garage-grid">' + list.map(cardOf).join('') + '</div>';

    /* ── 🖼️ 쇼룸 — 한 대를 스포트라이트로 크게 + ◀ 1/N ▶ + 썸네일 스트립 ── */
    function showHTML() {
      var x = list[garageIdx], c = carInfo(x.id), col = carColor(x.color), tr = carTrim(x.trim);
      if (!c) { return gridHTML; }
      var mine = !!x.mine && !who;
      var meta = '';
      if (mine) {
        var hd = carDaysHeld(x), hr = carResalePct(x), hv = carResaleVal(x);
        meta = '<div class="m5-show-badges">'
          + '<span class="m5-dep">📉 보유 ' + hd + '일</span>'
          + '<span class="m5-dep">잔존율 ' + carPctText(hr) + '%</span>'
          + '<span class="m5-resale">💰 매각 회수 ' + hqGold(hv) + '</span></div>'
          + (carCeoOk()
              ? '<button type="button" class="m5-sell" data-motor-sell="' + hqNum(x.idx) + '">🚗 매각 (' + hqGold(hv) + ')</button>'
              : '<span class="m5-dep-warn">👑 매각은 대표 직급만</span>');
      }
      var thumbs = list.map(function (y, k) {
        var cc = carInfo(y.id), co = carColor(y.color);
        if (!cc) return '';
        return '<button type="button" class="m5-thumb' + (k === garageIdx ? ' on' : '') + '" data-garage-pick="' + k + '"'
          + ' aria-label="' + escAttr((k + 1) + '번째 차량 · ' + cc.nm) + '" aria-pressed="' + (k === garageIdx) + '">'
          + '<img alt="" loading="lazy" src="' + CK5_IMG.cars + cc.id + '-cut.webp" style="filter:' + (co ? co.fx : 'none') + '">'
          + '<u>' + (k + 1) + '</u></button>';
      }).join('');
      return '<div class="m5-show">'
        + '<div class="m5-show-stage">'
        + '<img alt="' + escAttr(c.nm) + ' 전시 차량" src="' + CK5_IMG.cars + c.id + '-cut.webp" style="filter:' + (col ? col.fx : 'none') + '">'
        + (n > 1 ? '<button type="button" class="m5-arrow l" data-garage-prev="1" aria-label="이전 차량">◀</button>'
            + '<button type="button" class="m5-arrow r" data-garage-next="1" aria-label="다음 차량">▶</button>' : '')
        + '<span class="m5-show-cnt">' + (garageIdx + 1) + ' / ' + n + '</span>'
        + '</div>'
        + '<div class="m5-show-t"><b>' + esc(c.nm) + '</b>'
        + '<i>' + esc(col ? col.nm : '') + ' · ' + esc(tr ? tr.nm : '') + ' · ' + c.hp + '마력</i>'
        + '<em>' + c.top + 'km/h · 0-100 ' + c.zero + 's · ' + esc(c.fuel) + ' · ' + esc(c.seat) + '</em>'
        + (x.plate ? '<span class="m5-plate-no">' + esc(x.plate) + '</span>' : '') + '</div>'
        + meta
        + (n > 1 ? '<div class="m5-show-thumbs">' + thumbs + '</div>' : '')
        + '</div>';
    }

    var emptyHTML = '<div class="m5-empty"><b>' + (who ? '아직 공개된 차고가 없습니다' : '차고가 비어 있습니다') + '</b>'
      + (who ? who + ' 님이 차량을 출고하면 여기에 전시됩니다.' : '🏎️ 모터스 전시장에서 첫 차를 출고하면 이 차고에 전시됩니다 — 회사 방문 게스트도 구경할 수 있습니다.')
      + '</div>';
    var tabs = n ? '<div class="m5-gtabs">'
      + '<button type="button" class="m5-gtab' + (garageMode === 'grid' ? ' on' : '') + '" data-garage-mode="grid" aria-pressed="' + (garageMode === 'grid') + '">📋 한눈에 보기 <u>' + n + '대</u></button>'
      + '<button type="button" class="m5-gtab' + (garageMode === 'show' ? ' on' : '') + '" data-garage-mode="show" aria-pressed="' + (garageMode === 'show') + '">🖼️ 쇼룸 크게 보기</button>'
      + '</div>' : '';
    var body = !n ? emptyHTML : (garageMode === 'show' ? showHTML() : gridHTML);

    var val = valuation.value;
    var publishedDay = /^\d{4}-\d{2}-\d{2}/.test(valuation.updated) ? valuation.updated.slice(0, 10) : '';
    /* 🏗️ 시설 — 본인이면 구매 카드 3종 · 게스트면 장착된 시설 배지 */
    var facs = garageFacilitiesOf(who);
    var facBox = '';
    if (!who) {
      facBox = '<div class="m5-sec" style="margin-bottom:6px">🏗️ 내 차고 시설<em>1회 구매로 영구 장착 · 감가·매각가·유지비에 바로 반영</em>'
        + '<span class="m5-sec-tag">' + facs.length + ' / ' + GARAGE_UPGS.length + ' 장착</span></div>'
        + '<div class="m5-faclist">' + GARAGE_UPGS.map(function (u) {
            var own = garageHas(u.k);
            return '<div class="m5-facrow' + (own ? ' on' : '') + '">'
              + '<span class="m5-facem">' + u.em + '</span>'
              + '<span class="m5-factxt"><b>' + esc(u.nm) + '</b><i>' + esc(u.note) + '</i></span>'
              + (own || carCeoOk()
                 ? '<button type="button" class="m5-facbuy"' + (own ? ' disabled>장착 완료' : ' data-garage-upg="' + u.k + '">' + hqGold(u.price) + ' 구매') + '</button>'
                 : '<span class="m5-faclock">👑 대표 전용</span>')
              + '</div>';
          }).join('') + '</div>';
    } else if (facs.length) {
      facBox = '<div class="m5-sec" style="margin-bottom:6px">🏗️ ' + esc(who) + ' 님의 차고 시설'
        + '<em>프리미엄 전시관에서 구경 중입니다</em></div>' + garageFacBadgesHTML(facs);
    }
    host.innerHTML = '<div class="m5-wrap">'
      + facBox
      + tabs
      + '<div class="m5-garage" style="background-image:url(\'' + CK5_IMG.cars + 'garage-bg.webp\')">'
      + body + '</div>'
      + '<div class="m5-sec">📊 차고 매각가 <b style="color:#FFD98A">' + (val === null ? '미공개' : hqGold(val)) + '</b><em>'
      + (who ? (val === null ? '공개된 매각가가 없습니다' : '최근 공개 매각가' + (publishedDay ? ' · ' + publishedDay : ''))
             : '오늘 기준 · 보험·옵션·보유일 감가 반영') + '</em></div>'
      + (who ? '' : ck5OwnStripHTML(['ceo', 'mall'], '🛍️ 보유 아이템'))
      + (n ? '<div class="m5-strip">' + list.map(function (x) { var c = carInfo(x.id); return c ? '<span>🏎️ ' + esc(c.nm) + '</span>' : ''; }).join('') + '</div>' : '')
      + '<div class="m5-opts" style="margin-top:8px">'
      + '<button type="button" class="m5-buy2" data-room-open="motors">🏎️ 모터스 전시장 가기</button>'
      + (who ? '<button type="button" class="m5-buy2" data-garage-mine="1">🔑 내 차고로</button>' : '')
      + '</div>'
      + (who ? '' : '<p class="m5-note">📉 차량 매각가는 보유 기간에 따라 내려가며, 가입 보험·옵션·차고 효과가 이미 반영된 값입니다. 보험은 별도 자산이 아닙니다. '
          + '오래 두면 [🚗 매각] 회수금이 줄어듭니다. 매각 대금은 🪙 내 지갑 <b>현금</b>으로 들어오고, '
          + '총순자산은 차량 자산 → 현금으로 그대로 보존됩니다(운용손익에는 잡히지 않습니다).</p>')
      + '<p class="m5-note">🔑 차고는 회사 방문 화면에서도 볼 수 있습니다 — 게스트가 대표의 차량을 구경하고 방명록을 남깁니다.</p></div>';
  }
  /* 🏗️ 차고 시설 — 내 차고는 SHOP.motors.upgs, 게스트 차고는 서버에 공개된 _garage.upgs */
  function garageFacilitiesOf(nm) {
    if (!nm || nm === lbName()) {
      var out = [];
      GARAGE_UPGS.forEach(function (u) { if (garageHas(u.k)) out.push(u.k); });
      return out;
    }
    var hit = rankOf(nm), cs = (hit && hit.r && hit.r.crew_stats) || {};
    var g = cs._garage;
    return (g && Array.isArray(g.upgs)) ? g.upgs.filter(function (k) { return !!garageUpgOf(k); }) : [];
  }
  function garageFacBadgesHTML(keys) {
    if (!keys || !keys.length) return '';
    return '<div class="m5-facs">' + keys.map(function (k) {
      var u = garageUpgOf(k);
      return u ? '<span class="m5-fac">' + u.em + ' ' + esc(u.nm) + '</span>' : '';
    }).join('') + '</div>';
  }
  function visitGarageHTML(nm, r) {
    var who = String(nm || '');
    var mine = who === lbName();
    var cars = garageCarsOf(who);
    var g = (r && r.crew_stats && r.crew_stats._garage) || null;
    var n = mine ? cars.length : (g ? hqNum(g.n) : cars.length);
    /* 🏗️ 차고 시설 — 내 차고는 지갑, 남의 차고는 서버에 공개된 _garage.upgs */
    var ups = mine
      ? garageFacilitiesOf('')
      : ((g && Array.isArray(g.upgs)) ? g.upgs.filter(function (k) { return !!garageUpgOf(k); }) : []);
    var facHTML = ups.length
      ? ups.map(function (k) { var u = garageUpgOf(k); return u ? '<span class="furn-chip">' + u.em + ' ' + esc(u.nm) + '</span>' : ''; }).join(' ')
      : '<span class="furn-none">미장착 — 💡 LED 쇼룸 · 🛡️ 항온보존 · 🔄 턴테이블</span>';
    if (!n) {
      var hasCo = !!(r && String(r.company || ''));
      return '<div class="vst-cell vst-garage-none"><span>🔑 차고 <i class="vst-go-i">0대</i></span><b>'
        + (hasCo ? '🚗 보유 차량 0대 — 아직 출고한 차량이 없습니다'
                 : '🚗 차고 없음 — 미창업 사원은 차고를 가질 수 없습니다')
        + '<i class="vst-garage-hint">🏎️ 모터스 전시장에서 첫 차를 출고하면 차고가 열립니다</i></b></div>';
    }
    return '<div class="vst-cell main vst-crew vst-garage">'
      + '<span>🔑 차고 <i class="vst-go-i">🚗 보유 ' + n + '대</i></span><b>'
      + cars.slice(0, 4).map(function (x) { var c = carInfo(x.id); return c ? '<span class="furn-chip">🏎️ ' + esc(c.nm) + '</span>' : ''; }).join(' ')
      + (n > 4 ? '<span class="furn-chip">외 ' + (n - 4) + '대</span>' : '')
      + '</b>'
      + '<div class="vst-garage-facs">🏗️ 차고 시설 ' + facHTML + '</div>'
      + '<button type="button" class="vst-garage-go" data-garage-visit="' + escAttr(who) + '">🔑 차고 구경 ›</button>'
      + '</div>';
  }

  /* ══ ④ 🏅 등급제 — B → A → S → SS → US(빨강 최고등급, 2026-11-30 신설) ═════════ */
  function secGrade(s) { return s && s.grade ? s.grade : (hqNum(s && s.price) >= 9000 ? 'S' : (hqNum(s && s.price) >= 7000 ? 'A' : 'B')); }
  function advGrade(a) { return a && a.grade ? a.grade : (hqNum(a && a.price) >= 23000 ? 'S' : (hqNum(a && a.price) >= 20000 ? 'A' : 'B')); }
  function gradeBadge(g) { var k = String(g || 'B'); return '<span class="g5 g5-' + k + '">' + k + '급</span>'; }
  /* 🔴 2026-11-30 — 등급 5단계 B → A → S → SS → US (US = 빨강 최고등급) */
    var GRADE_ORDER;
  function gradeRank(g) { var r = GRADE_ORDER[String(g || 'B')]; return r == null ? 0 : r; }
  /* 상점 정렬 — 등급 오름차순(B→A→S→SS→US), 같은 등급 안에서는 가격 오름차순 */
  function staffSort(arr, gf) {
    return arr.map(function (x, i) { return { x: x, i: i }; }).sort(function (a, b) {
      var d = gradeRank(gf(a.x)) - gradeRank(gf(b.x));
      if (d) return d;
      var p = hqNum(a.x.price) - hqNum(b.x.price);
      if (p) return p;
      return a.i - b.i;
    }).map(function (o) { return o.x; });
  }
  function gradeCountText(arr, gf) {
    var m = {}, order = ['B', 'A', 'S', 'SS', 'US'];
    arr.forEach(function (x) { var g = String(gf(x) || 'B'); m[g] = (m[g] || 0) + 1; });
    return order.filter(function (g) { return m[g]; }).map(function (g) { return g + ' ' + m[g]; }).join(' · ');
  }
  function gradeLegendHTML() {
    return '<div class="g5-legend"><span>' + gradeBadge('B') + '기본</span><span>' + gradeBadge('A') + '중급</span>'
      + '<span>' + gradeBadge('S') + '최상급</span><span>' + gradeBadge('SS') + '스페셜(전설)</span>'
      + '<span>' + gradeBadge('US') + '최고(빨강)</span>'
      + '<span>· 고용가·급여·능력치가 등급대로 차등됩니다</span></div>';
  }
  /* 🔓 2026-11-30 — SS 이하는 회사 설립만으로 해금, **US만 오션뷰 스카이 라운지(7,000 G) 이상** */
  function spSecUnlock() { return !!SHOP.company; }
  function spAdvHired() { return advHired().filter(function (x) { return x.sp; }); }
  function spAdvSlots() {
    /* 레전드 고문 별도 정원: 기본 1명, 사이버 2명, 스위스 살롱 3명. */
    var g = myOfficeGrade();
    return g >= OFFICE_GRADE.salon ? 3 : (g >= OFFICE_GRADE.cyber ? 2 : 1);
  }
  function spAdvUnlock() { return !!SHOP.company; }
  /* 🔓 2026-11-30 — 해금 규칙 개편 (#27913 · #27929)
     · B · A · S · SS = 회사 설립(단칸방) 후 바로 고용 가능 (기존 SS의 사무실 잠금 해제)
     · 🔴 US(비서 3 + 고문 3)만 🌇 오션뷰 스카이 라운지(7,000 G) 이상 사무실에서 해금 */
  function isSSgrade(x) { return String((x && x.grade) || '') === 'SS'; }
  function isUSgrade(x) { return String((x && x.grade) || '') === 'US'; }
  function usUnlock() { return !!SHOP.company && myOfficeGrade() >= OFFICE_GRADE.sky; }
  function spUnlockText() { return '🌇 오션뷰 스카이 라운지 이상에서 해금'; }

  /* ══ ⑤ 🛍️ 비서 전용 몰 · ⑥ 👑 대표 / 🧳 게스트 아이템 ════════════════════ */
    var SEC_MALL;
    var CEO_ITEMS;
    var GUEST_ITEMS;
    var CK5_CAT;
  function ck5Set(k) {
    var o = ck4Obj('ck5');
    if (!o[k] || typeof o[k] !== 'object') o[k] = {};
    var s = o[k];
    if (!s.own || typeof s.own !== 'object') s.own = {};
    if (!s.wear || typeof s.wear !== 'object') s.wear = {};
    return s;
  }
  function ck5Info(k, id) {
    var l = CK5_CAT[k] || [];
    for (var i = 0; i < l.length; i++) if (l[i].k === id) return l[i];
    return null;
  }
  function ck5Own(k, id) {
    var g=window.ckqGShop;
    if (g && g.active() && g.supports(k,id)) return g.has(k,id);
    return !!ck5Set(k).own[id];
  }
  function ck5Worn(k, slot) { return String(ck5Set(k).wear[slot] || ''); }
  function ck5WornList(k) {
    var s = ck5Set(k), out = [];
    Object.keys(s.wear).forEach(function (slot) { var it = ck5Info(k, s.wear[slot]); if (it && ck5Own(k,it.k)) out.push(it); });
    return out;
  }
  function ck5Profit() {
    var v = 0;
    ['mall', 'ceo', 'guest'].forEach(function (k) {
      ck5WornList(k).forEach(function (it) { if (it.profit && !(window.ckqGShop?.active() && window.ckqGShop.supports(k,it.k))) v += it.profit; });
    });
    var s = mySec();
    if (s && s.buff && s.buff.profit) v += s.buff.profit;   /* 6차 — S급 시크 비서 등 고유 버프도 반영 */
    return Math.round(v * 10) / 10;
  }
  function ck5Loyal() {
    var v = 0;
    ['mall', 'ceo', 'guest'].forEach(function (k) {
      ck5WornList(k).forEach(function (it) { if (it.loyal) v += it.loyal; });
    });
    var s = mySec();
    if (s && s.buff && s.buff.loyal) v += s.buff.loyal;     /* 6차 — 충성 버프도 동일 */
    return Math.round(v * 10) / 10;
  }
  function ck5Def() {
    var v = 0;
    advHired().forEach(function (a) { if (a.buff && a.buff.def) v += a.buff.def; });
    return Math.round(v * 10) / 10;
  }
  /* 👗 비서 몰 입어보기 — 구매 전에 내 비서에게 입혀 보고 예상 버프를 미리 본다.
     · 실제 구매·착용은 하지 않는다(지갑·보유 상태 그대로) — 화면 미리보기만.
     · 성별 제한(여성/남성 전용)이면 안내하고 입혀 보지 않는다. */
    var CK5_TRY;                       /* { k: 'mall', id: 'm_f1', slot: 'fit' } */
  function ck5SecSex() { var s = mySec(); return s ? (s.sex === 'm' ? 'm' : 'f') : ''; }
  function ck5Pct(v) { v = Math.round(hqNum(v) * 10) / 10; return (v > 0 ? '+' : (v < 0 ? '−' : '')) + Math.abs(v) + '%'; }
  function ck5TryBlock(it) {
    if (!it) return '상품을 찾을 수 없습니다';
    if (!mySec()) return '비서 고용 후 착용해 볼 수 있습니다';
    var sex = it.sex || 'u';
    if (sex !== 'u' && sex !== ck5SecSex()) return (sex === 'f' ? '여성 비서 전용' : '남성 비서 전용');
    return '';
  }
  function ck5TryPreview(k) {
    if (!CK5_TRY) return null;
    var it = ck5Info(k || 'mall', CK5_TRY.id);
    return it ? ck5TryPreviewCreate(it) : null;
  }
  function ck5TryText(k) {
    var pv = ck5TryPreview(k);
    if (!pv) return '';
    return '✨ 착용 전 미리보기 · ' + (pv.dProfit ? '수익 ' + ck5Pct(pv.dProfit) : '수익 변동 없음')
      + ' · 친분 ' + (pv.dRel > 0 ? '+' : '') + pv.dRel + (pv.dLoyal ? ' · 충성 ' + ck5Pct(pv.dLoyal) : '');
  }
  function ck5TryItem(k, id) {
    if (k !== 'mall') return;
    var it = ck5Info(k, id);
    if (!it) return;
    var block = ck5TryBlock(it);
    if (block) {
      hqToast('✨ ' + it.nm + ' — ' + block + (mySec() ? ' (' + mySec().nm + ' 님은 ' + (ck5SecSex() === 'f' ? '여성' : '남성') + ' 비서입니다)' : ''), 'warn');
      return;
    }
    var same = CK5_TRY && CK5_TRY.id === id;
    CK5_TRY = same ? null : { k: k, id: id, slot: it.slot || 'acc' };
    try { paintShop(); } catch (e) {}
    try { paintSecRoom(); } catch (e) {}
    try { ck5ItemRefresh(); } catch (e) {}
    if (same) { hqToast('✨ 미리보기를 껐습니다 — 실제 착용 상태는 그대로입니다', 'ok'); return; }
    var pv = ck5TryPreview(k);
    hqToast('✨ ' + mySec().nm + ' 님께 ' + it.nm + ' 을(를) 착용해 봤습니다 — 수익 ' + ck5Pct(pv.dProfit)
      + ' · 친분 ' + (pv.dRel > 0 ? '+' : '') + pv.dRel
      + (pv.dLoyal ? ' · 충성 ' + ck5Pct(pv.dLoyal) : '')
      + (pv.replaced ? ' (' + pv.replaced.nm + ' 대체)' : '') + ' · 착용 효과는 구매 후 직접 착용해야 적용됩니다', 'ok', 'mall');
  }
  /* ══ 👗 피팅룸 ════════════════════════════════════════════════════════════
     · 비서몰(mall) · 비서실 소품(secroom) · 전략실 소품(advroom)을
       '인물 전신 실사 + 아이템 실사'로 나란히 보여 주고, 착용하면 달라지는 버프를 계산한다.
     · 구매·착용은 하지 않는다 — 실제 반영은 구매/착용 버튼으로만. */
    var FIT;                         /* { kind: 'mall'|'secroom'|'advroom', id: '...' } */
  /* 🪞 P0-12 (2026-11-30 → 2026-12-01) — 전설(SS) 비서 20조합 실제 착용 전신샷(assets/sec-fit).
     SS 6명 × 몰 의상 전 조합(여 4벌 · 남 3벌)을 다 만들어 두었으므로, 피팅룸에서는 나란히 보기 대신
     그 사진을 그대로 보여 준다. 사진이 없거나 경로가 틀리면 onerror 로 기존 나란히 보기로 폴백. */
    var SEC_FIT_SET;
  function secFitAsset(sec, itemId, variant) {
    if (!sec || !itemId || !SEC_FIT_SET) return '';
    var set = SEC_FIT_SET[sec.id];
    if (!set || !Object.prototype.hasOwnProperty.call(set, itemId)) return '';
    return 'assets/sec-fit/sec-fit-' + sec.id + '-' + itemId + '-' + variant + '.webp';
  }
  function registerSecFitCombos(combos) {
    if (!Array.isArray(combos)) return false;
    var added = false;
    combos.forEach(function (row) {
      if (!row || !/^[a-z][a-z0-9-]*$/.test(row.sec) || !/^m_[a-z][0-9]+$/.test(row.item)) return;
      var prefix = 'assets/sec-fit/sec-fit-' + row.sec + '-' + row.item + '-';
      if (row.path_512 !== prefix + '512.webp' || row.path_transparent !== prefix + 'full-transparent.webp') return;
      var set = Object.prototype.hasOwnProperty.call(SEC_FIT_SET, row.sec) ? SEC_FIT_SET[row.sec] : null;
      if (!set) set = SEC_FIT_SET[row.sec] = Object.create(null);
      if (!set[row.item]) { set[row.item] = 1; added = true; }
    });
    return added;
  }
  function hqRefreshSecOutfitViews() {
    // A modal may cover the current meeting stage without leaving it.
    // Repaint from the committed wardrobe rather than waiting for a room transition.
    try {
      var meeting = document.getElementById('meetModal');
      if (!MEET_GUEST && SHOP.company && (document.body.classList.contains('meet-alt') ||
          (meeting && meeting.classList.contains('open'))) &&
          typeof meetRoom === 'function' && meetRoom() && typeof paintMeetFigure === 'function') {
        paintMeetFigure();
      }
    } catch (e) {}
    try { if (typeof hqOfficePaint === 'function') hqOfficePaint(); } catch (e) {}
  }
  function loadSecFitManifest() {
    if (typeof fetch !== 'function') return;
    /* New pre-rendered pairs are registered in the manifest; no per-outfit JS changes. */
    fetch('assets/sec-fit/sec-fit-manifest.json', { cache: 'no-cache' })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (manifest) {
        if (!manifest || !registerSecFitCombos(manifest.combos)) return;
        if (FIT && FIT.kind === 'mall') fitRender();
        var host = document.querySelector('[data-sec-room]');
        if (host && host.closest('.open')) paintSecRoom();
        hqRefreshSecOutfitViews();
      }).catch(function () {}); /* Keep the shipped legacy registry available offline. */
  }
  function secFitSrc(kind, id) {
    if (kind !== 'mall') return '';
    return secFitAsset(mySec(), id, '512');
  }
  function secEquippedFitSrc(sec, variant) {
    if (!sec) return '';
    var equipped = ck5WornList('mall').filter(function (it) {
      return ck5Own('mall', it.k) && (!it.sex || it.sex === 'u' || it.sex === sec.sex);
    });
    /* An outfit has priority; never show a preview as an equipped photo. */
    var primary = equipped.filter(function (it) { return it.slot === 'fit'; })[0];
    if (primary) return secFitAsset(sec, primary.k, variant);
    for (var i = 0; i < equipped.length; i++) {
      var shot = secFitAsset(sec, equipped[i].k, variant);
      if (shot) return shot;
    }
    return '';
  }
  function fitList(kind) {
    if (kind === 'mall') return SEC_MALL;
    if (kind === 'secroom') return ROOM_SEC;
    if (kind === 'advroom') return ROOM_ADV;
    return [];
  }
  function fitPerson(kind) {
    if (kind === 'advroom') {
      var list = advHired();
      var a = list[advSel] || list[0];
      return a ? { nm: a.nm + ' · ' + a.role, img: advFullDark(a.id), sex: 'u', adv: a } : null;
    }
    var s = mySec();
    return s ? { nm: s.nm + ' · ' + s.role, img: secFullDark(s.id), sex: ck5SecSex(), sec: s } : null;
  }
  function fitStats(kind, id) {
    var it = fitList(kind).filter(function (x) { return x.k === id; })[0];
    if (!it) return null;
    if (kind === 'mall') {
      var pv = ck5TryPreviewCreate(it);
      return { it: it, rows: [['📈 팀 수익', ck5Pct(pv.dProfit), pv.profit], ['💼 비서 친분도', (pv.dRel > 0 ? '+' : '') + pv.dRel, pv.rel],
        ['❤️ 충성', pv.dLoyal ? ck5Pct(pv.dLoyal) : '—', pv.loyal]], pv: pv };
    }
    if (kind === 'secroom') {
      var relNow = ROOM_SEC.filter(function (f) { return roomHave(f.k); }).reduce(function (a, f) { return a + hqNum(f.rel); }, 0);
      var has = roomHave(id);
      var relNext = relNow + (has ? 0 : hqNum(it.rel));
      return { it: it, rows: [['💼 비서 친분도', (relNext - relNow > 0 ? '+' : '') + (relNext - relNow), relNext],
        ['❤️ 충성', /충성/.test(it.note || '') ? '+1' : '—', '']] };
    }
    var pNow = ROOM_ADV.filter(function (f) { return advRoomHave(f.k); }).reduce(function (a, f) { return a + hqNum(f.profit); }, 0);
    var has2 = advRoomHave(id);
    var pNext = pNow + (has2 ? 0 : hqNum(it.profit));
    var lNow = ROOM_ADV.filter(function (f) { return advRoomHave(f.k); }).reduce(function (a, f) { return a + hqNum(f.loyal); }, 0);
    var lNext = lNow + (has2 ? 0 : hqNum(it.loyal));
    return { it: it, rows: [['📈 고문 수익 버프', ck5Pct(pNext - pNow), pNext],
      ['❤️ 충성', (lNext - lNow) ? ck5Pct(lNext - lNow) : '—', lNext]] };
  }
  /* 창고(현재 착용) 상태에서 이 아이템으로 바꿨을 때의 예상값 — 상태를 건드리지 않고 계산만 */
  function ck5TryPreviewCreate(it) {
    var slot = it.slot || 'acc';
    var cur = { profit: 0, rel: 0, loyal: 0 };
    ck5WornList('mall').forEach(function (x) { cur.profit += hqNum(x.profit); cur.rel += hqNum(x.rel); cur.loyal += hqNum(x.loyal); });
    var rep = null;
    ck5WornList('mall').forEach(function (x) { if ((x.slot || 'acc') === slot) rep = x; });
    var nxt = { profit: cur.profit, rel: cur.rel, loyal: cur.loyal };
    if (rep) { nxt.profit -= hqNum(rep.profit); nxt.rel -= hqNum(rep.rel); nxt.loyal -= hqNum(rep.loyal); }
    nxt.profit += hqNum(it.profit); nxt.rel += hqNum(it.rel); nxt.loyal += hqNum(it.loyal);
    return { it: it, replaced: rep, profit: Math.round(nxt.profit * 10) / 10, rel: Math.round(nxt.rel), loyal: Math.round(nxt.loyal * 10) / 10,
      dProfit: Math.round((nxt.profit - cur.profit) * 10) / 10, dRel: Math.round(nxt.rel - cur.rel), dLoyal: Math.round((nxt.loyal - cur.loyal) * 10) / 10 };
  }
  function fitRender() {
    var m = document.getElementById('fitModal');
    if (!m || !FIT) return;
    var list = fitList(FIT.kind);
    var idx = list.map(function (x) { return x.k; }).indexOf(FIT.id);
    if (idx < 0) { idx = 0; FIT.id = list.length ? list[0].k : ''; }
    var st = fitStats(FIT.kind, FIT.id);
    if (!st) return;
    var who = fitPerson(FIT.kind);
    var w = document.getElementById('fitWho'), wn = document.getElementById('fitWhoNm');
    var ii = document.getElementById('fitItemImg'), ie = document.getElementById('fitItemEm'), inn = document.getElementById('fitItemNm');
    var title = document.getElementById('fitTitle'), sub = document.getElementById('fitSub');
    if (title) title.textContent = FIT.kind === 'mall' ? '✨ 피팅룸' : '🪴 소품 미리보기';
    if (sub) sub.textContent = (FIT.kind === 'mall' ? '🛍️ 비서 전용 몰' : (FIT.kind === 'secroom' ? '🪴 비서실 소품' : '🪴 전략실 소품'))
      + ' · ' + (idx + 1) + '/' + list.length;
    if (w) { w.src = who ? who.img : ''; w.alt = who ? who.nm : ''; }
    if (wn) wn.textContent = who ? who.nm : '인물 없음';
    var imgSrc = '';
    try { if (FIT.kind === 'mall') imgSrc = ck5Img(FIT.id, 512); } catch (e) {}
    if (ii) { ii.src = imgSrc; ii.style.display = imgSrc ? '' : 'none'; }
    if (ie) { ie.textContent = st.it.em || '🎁'; ie.style.display = imgSrc ? 'none' : ''; }
    if (inn) inn.textContent = st.it.nm;
    /* 🪞 실제 착용 전신샷이 있으면 그것 하나를 크게 (없으면 나란히 보기) */
    var worn = '';
    try { worn = secFitSrc(FIT.kind, FIT.id); } catch (e) { worn = ''; }
    var stage = document.querySelector('#fitModal .fit-stage');
    var wornBox = document.getElementById('fitWorn');
    var wimg = document.getElementById('fitWornImg');
    var hint = document.getElementById('fitHint');
    var noShot = '이 조합의 착용샷은 아직 없어요. 비서 기본 이미지와 상품 사진을 나란히 표시합니다.';
    if (wornBox) wornBox.hidden = !worn;
    if (stage) stage.style.display = worn ? 'none' : '';
    if (wimg) {
      wimg.onerror = null;
      if (worn) {
        var shotKind = FIT.kind, shotId = FIT.id;
        wimg.alt = (who ? who.nm : '비서') + ' · ' + st.it.nm + ' 착용 전신';
        wimg.style.display = '';
        wimg.onerror = function () {
          if (!FIT || FIT.kind !== shotKind || FIT.id !== shotId) return;
          wimg.onerror = null;
          wimg.style.display = 'none';
          if (wornBox) wornBox.hidden = true;
          if (stage) stage.style.display = '';
          if (hint) hint.textContent = '착용샷을 불러오지 못했어요. 비서 기본 이미지와 상품 사진을 표시합니다.';
        };
        wimg.src = worn;
      } else {
        wimg.removeAttribute('src');
        wimg.alt = '';
      }
    }
    var box = document.getElementById('fitStats');
    if (box) {
      var nowP = Math.round(furnProfit() * 10) / 10, nowL = Math.round(furnLoyal() * 10) / 10;
      box.innerHTML = (st.pv && st.pv.replaced && st.pv.replaced.k !== st.it.k ? '<div class="fit-rep">↔ 기존 ' + esc(st.pv.replaced.nm) + ' 자리를 대체합니다</div>' : '')
        + st.rows.map(function (r) {
            return '<div class="fit-row"><span>' + r[0] + '</span><b class="' + (String(r[1]).charAt(0) === '−' ? 'dn' : 'up') + '">' + esc(String(r[1])) + '</b>'
              + (r[2] !== '' && r[1] !== '—' ? '<em>합계 ' + esc(typeof r[2] === 'number' ? String(Math.round(r[2] * 10) / 10) : String(r[2])) + '</em>' : '') + '</div>';
          }).join('')
        + (FIT.kind === 'mall' ? '<div class="fit-row fit-now"><span>현재 팀 전체</span><b>수익 +' + nowP + '% · 충성 +' + nowL + '%</b></div>' : '');
    }
    var mallFit = FIT.kind === 'mall';
    var unavailable = mallFit ? ck5TryBlock(st.it) : '';
    var own = mallFit ? ck5Own('mall', FIT.id) : roomHave(FIT.id);
    var wornNow = mallFit && ck5Worn('mall', st.it.slot || 'acc') === FIT.id;
    var acts = document.getElementById('fitActs');
    if (acts) {
      var disabled = !!unavailable || (!mallFit && own);
      var action = unavailable ? '🚫 ' + esc(unavailable) : (own
        ? (mallFit ? (wornNow ? '착용 해제' : '착용하기') : '보유 중')
        : '구매 · ' + (adminMode() ? '무료' : hqGold(st.it.price)));
      acts.innerHTML = '<button type="button" class="fit-nav" data-fit-nav="-1" aria-label="이전 아이템">‹</button>'
        + '<button type="button" class="fit-buy' + (wornNow ? ' fit-unwear' : '') + '"'
        + (disabled ? ' disabled' : ' data-fit-apply="1"') + '>' + action + '</button>'
        + '<button type="button" class="fit-nav" data-fit-nav="1" aria-label="다음 아이템">›</button>';
    }
    if (hint) {
      if (unavailable) hint.textContent = '🚫 ' + unavailable + ' — 지금 전담 비서에게는 착용해 볼 수 없습니다.';
      else if (mallFit) {
        var status = wornNow ? '현재 착용 중입니다.' : (own ? '보유 중입니다. 착용하면 외형과 착용 효과가 바뀝니다.' : '구매와 착용은 별도입니다. 구매 후 착용해야 외형과 착용 효과가 바뀝니다.');
        hint.textContent = (worn ? (wornNow ? '' : '🪞 착용 미리보기입니다. ') : noShot + ' ') + status;
      } else {
        hint.textContent = own ? '🪴 이미 배치되어 효과가 적용 중입니다.' : '🪴 구매하면 바로 배치되어 효과가 적용됩니다. ‹ › 로 다른 소품을 미리 볼 수 있습니다.';
      }
    }
    m.classList.add('open');
    m.setAttribute('aria-hidden', 'false');
  }
  function fitOpen(kind, id) {
    var list = fitList(kind);
    if (!list.length) return;
    if (!fitPerson(kind)) { hqToast('👗 ' + (kind === 'advroom' ? '전략 고문을 먼저 영입해 주세요' : '전담 비서를 먼저 고용해 주세요'), 'warn'); return; }
    FIT = { kind: kind, id: id || list[0].k };
    fitRender();
  }
  function fitNav(dir) {
    if (!FIT) return;
    var list = fitList(FIT.kind);
    var idx = list.map(function (x) { return x.k; }).indexOf(FIT.id);
    idx = (idx + dir + list.length) % list.length;
    FIT.id = list[idx].k;
    fitRender();
  }
  function fitClose() {
    var m = document.getElementById('fitModal');
    if (m) { m.classList.remove('open'); m.setAttribute('aria-hidden', 'true'); }
    FIT = null;
  }
  function fitApply() {
    if (!FIT) return;
    var kind = FIT.kind, id = FIT.id;
    if (kind === 'mall') {
      if (!ck5Own('mall', id)) ck5Buy('mall', id, false);
      else ck5Wear('mall', id);
    } else if (!roomHave(id)) roomBuy(id);
    /* 버튼 이름(착용하기 ↔ 착용 해제)과 상단 미리보기를 바로 다시 그린다 */
    try { fitRender(); } catch (e) {}
  }
  function ck5StyleChips(k) {
    var out = ck5WornList(k).map(function (it) {
      return '<span><img class="ck5-mini" alt="" width="256" height="256" src="' + ck5Img(it.k) + '"'
        + ' onerror="this.style.display=\'none\'">' + esc(it.nm) + '</span>';
    });
    var s = mySec();
    if (k === 'mall') {
      var tryChip = '';
      if (CK5_TRY) {
        var pv = ck5TryPreview('mall');
        if (pv) tryChip = '<span class="ck5-trychip">✨ 착용 전 미리보기 ' + esc(pv.it.nm) + ' · 수익 ' + ck5Pct(pv.dProfit)
          + ' · 친분 ' + (pv.dRel > 0 ? '+' : '') + pv.dRel
          + ' <button type="button" data-ck5try="mall:' + esc(pv.it.k) + '" aria-label="미리보기 끄기">✕</button></span>';
      }
      if (!s) return '<span>👗 비서 고용 후 착용시킬 수 있습니다</span>';
      if (!out.length) return '<span>👗 아직 착용한 아이템이 없습니다 — 아래 몰에서 골라 주세요</span>' + tryChip;
      out.push('<span title="실제 착용은 내 사무실과 내 회의실에도 적용됩니다">💼 ' + esc(s.nm) + ' 스타일 적용 중</span>');
      if (tryChip) out.push(tryChip);
    }
    if (k === 'ceo' && !out.length) return '<span>👑 아직 착용한 대표 아이템이 없습니다</span>';
    if (k === 'guest' && !out.length) return '<span>🧳 아직 소지한 개인 아이템이 없습니다</span>';
    return out.join('');
  }
  function ck5ItemGate(k, it) {
    if (k === 'ceo' && !carCeoOk()) return '👑 대표 전용';
    if (k === 'guest') {
      var need = rankNeedLv(it.rank);
      var have = myRank() === '대표' || myRank() === '회장' ? 10 : rankNeedLv(myRank());
      if (have < need) return '🔒 ' + it.rank + ' 이상';
    }
    return '';
  }
  function ck5Buy(k, id, conf) {
    var it = ck5Info(k, id);
    if (it && window.ckqGShop?.active()) return window.ckqGShop.buy(k,it,conf);
    if (!it || ck5Own(k, id)) return;
    var gate = ck5ItemGate(k, it);
    if (gate) { hqToast(gate + ' — 지금은 구매할 수 없습니다', 'warn'); return; }
    var bal = shopBalance(), price = adminMode() ? 0 : hqNum(it.price);
    if (!conf) {
      ckConfirm('🛍️ <b>' + esc(it.nm) + '</b>' + (it.kind ? ' (' + esc(it.kind) + ')' : '') + '을(를) ' + hqGold(price) + '에 구매하시겠습니까?<br>'
        + esc(it.note || '') + (it.rel ? '<br>비서 친분도 +' + it.rel : '') + (it.profit ? ' · 수익 +' + it.profit + '%' : '') + (it.loyal ? ' · 충성 +' + it.loyal + '%' : '')
        + '<br>구매 후 잔액 <b>' + hqGold(Math.max(0, bal - price)) + '</b>',
        function () { ck5Buy(k, id, true); }, { ok: '구매' });
      return;
    }
    if (!adminMode() && price > bal + 1e-9) { hqToast('잔액이 부족합니다 — ' + it.nm + ' ' + hqGold(price) + ' · 보유 ' + hqGold(bal), 'warn'); return; }
    if (!adminMode()) SHOP.spent = ck4Round(hqNum(SHOP.spent) + price);
    ck5Set(k).own[id] = 1;
    if (k === 'mall' && mySec() && it.rel) {
      var st = secState();
      st.rel = Math.min(100, hqNum(st.rel) + hqNum(it.rel));
    }
    shopSave();
    try { paintShop(); } catch (e) {}
    try { paintSecRoom(); } catch (e) {}
    try { paintMotors(); } catch (e) {}
    try { if (typeof lbPush === 'function') lbPush(true); } catch (e) {}
    try { ck5ItemRefresh(); } catch (e) {}
    if (FIT && FIT.kind === k && FIT.id === id) { try { fitRender(); } catch (e) {} }
    hqToast('🛍️ ' + it.nm + ' 구매 완료 — ' + hqGold(price) + (k === 'mall' ? ' · 비서가 착용하면 스타일 배지가 붙습니다' : ' · 착용할 수 있습니다'), 'ok');
  }
  function ck5Wear(k, id) {
    var it = ck5Info(k, id), s = ck5Set(k);
    if (!it || !ck5Own(k,id)) return;
    var gate = ck5ItemGate(k, it);
    if (gate) { hqToast(gate + ' — 착용할 수 없습니다', 'warn'); return; }
    if (k === 'mall') {
      var sec = mySec();
      if (!sec) { hqToast('👗 전담 비서를 먼저 고용해 주세요 — 상점의 💼 전담 비서', 'warn'); return; }
      if (it.sex && it.sex !== 'u' && it.sex !== sec.sex) {
        hqToast('👗 ' + sec.nm + ' 님(' + (sec.sex === 'f' ? '여성' : '남성') + ')에게는 이 아이템을 착용시킬 수 없습니다', 'warn'); return;
      }
    }
    var slot = it.slot || 'acc';
    if (s.wear[slot] === id) { s.wear[slot] = ''; hqToast('👗 ' + it.nm + ' 착용을 해제했습니다', 'warn'); }
    else { s.wear[slot] = id; hqToast('✨ ' + it.nm + ' 착용했습니다 — ' + (it.profit && !(window.ckqGShop?.active() && window.ckqGShop.supports(k,id)) ? '수익 +' + it.profit + '% ' : '') + (it.loyal ? '충성 +' + it.loyal + '%' : ''), 'ok'); }
    shopSave();
    if (k === 'mall') hqRefreshSecOutfitViews();
    try { paintShop(); } catch (e) {}
    try { paintSecRoom(); } catch (e) {}
    try { paintGarage(); } catch (e) {}
    try { ck5ItemRefresh(); } catch (e) {}
    try { if (typeof lbPush === 'function') lbPush(true); } catch (e) {}
  }


/* ── 이 구간의 실행문 — hq_boot.js 가 원본 순서대로 실행한다 ──────────────── */
(window.__HQ_BOOT = window.__HQ_BOOT || []).push(function () {
document.addEventListener('click', function (e) {
    if (e.target.closest('[data-bank-ruin]')) {
      e.preventDefault();
      openRuinAsk();
      return;
    }
    if (e.target.closest('#ruinAskGo')) {
      e.preventDefault();
      closeRuinAsk();
      closeRoomEl(hqRoomEl('bank'));
      try { bankDeclare('manual'); } catch (err) {}
      return;
    }
    if (e.target.closest('#ruinAskNo') || e.target.closest('#ruinAskX')) {
      e.preventDefault();
      closeRuinAsk();
      return;
    }
    if (e.target.id === 'ruinAsk') { closeRuinAsk(); return; }
  });
  CK5_IMG = { cars: './assets/cars/', adv: './assets/sp-adv/', sec: './assets/sp-sec/' };
  MOTOR_DEALER = {
    nm: '김도현', role: '전시장 수석 점장', pers: '정중 · 안목 · 승부사',
    taste: '⌚ 시계,☕ 커피,📚 책',
    career: ['초코퀀트 모터스 전시장 수석 점장 (2026 ~ )',
      '부산 프리미엄 브랜드 전시장 12년 — 누적 출고 3,400대',
      '수입차 딜러 전국 판매왕 3회 · VIP 리스·오토론 전문',
      '출고·보험·번호판·정비까지 원스톱 컨시어지 담당'],
    line: '회장님, 오늘은 어떤 길을 달리고 싶으십니까. 차만큼은 정직하게 골라 드리겠습니다.'
  };
  CARS = [
    { id: 'car-1', nm: '국산 프리미엄 세단', tone: 'G90풍 · 하이글로스 블랙 · 크롬 그릴', price: 5000, hp: 375, zero: 6.1, top: 250, fuel: '9.4km/L', seat: '4인승', cls: '세단' },
    { id: 'car-2', nm: '플래그십 럭셔리 SUV', tone: '에스컬레이드풍 · 박시 · 22인치', price: 6600, hp: 420, zero: 5.9, top: 210, fuel: '7.1km/L', seat: '7인승', cls: 'SUV' },
    { id: 'car-3', nm: '전기 퍼포먼스 GT', tone: '타이칸풍 · 아이스블루 실버 · 패스트백', price: 8400, hp: 598, zero: 3.2, top: 260, fuel: '전비 4.2km/kWh', seat: '4인승', cls: '전기' },
    { id: 'car-4', nm: '독일 하이엔드 스포츠 쿠페', tone: 'GT3풍 · GT 실버 · 스완넥 리어윙', price: 10500, hp: 510, zero: 3.4, top: 296, fuel: '7.8km/L', seat: '2인승', cls: '쿠페' },
    { id: 'car-5', nm: '이탈리안 미드십 슈퍼카', tone: '로쏘 레드 · 미드십 V8', price: 14000, hp: 710, zero: 2.9, top: 330, fuel: '6.4km/L', seat: '2인승', cls: '슈퍼카' },
    { id: 'car-6', nm: 'V12 플래그십 하이퍼카', tone: '매트 카본 + 골드 핀스트라이프', price: 18000, hp: 780, zero: 2.6, top: 350, fuel: '5.9km/L', seat: '2인승', cls: '하이퍼카' },
    { id: 'car-7', nm: '브리티시 울트라 럭셔리 세단', tone: '미드나이트 사파이어 / 샴페인골드', price: 24000, hp: 571, zero: 4.5, top: 250, fuel: '8.2km/L', seat: '4인승', cls: '럭셔리' },
    { id: 'car-8', nm: '한정판 하이퍼 로드스터', tone: '카본 블루 · 오픈 코크핏', price: 34000, hp: 1600, zero: 2.2, top: 420, fuel: '5.2km/L', seat: '2인승', cls: '한정판' }
  ];
  CAR_COLORS = [
    { k: 'black', nm: '하이글로스 블랙', add: 0, hex: '#14181E', fx: 'none', cha: 0, resale: 0 },
    { k: 'white', nm: '펄 화이트', add: 200, hex: '#EDF1F5', fx: 'brightness(2.5) saturate(.12) contrast(.94)', cha: 1, resale: 0.005 },
    { k: 'silver', nm: '메탈릭 실버', add: 300, hex: '#B7C0C8', fx: 'brightness(2.0) saturate(.2) contrast(.96)', cha: 1, resale: 0.010 },
    { k: 'blue', nm: '미드나이트 사파이어', add: 500, hex: '#1C3C70', fx: 'brightness(1.7) sepia(.95) hue-rotate(178deg) saturate(3.2)', cha: 2, resale: 0.015 },
    { k: 'red', nm: '로쏘 레드', add: 800, hex: '#8E1220', fx: 'brightness(1.55) sepia(.9) hue-rotate(-32deg) saturate(3.6)', cha: 2, resale: 0.020 },
    { k: 'gold', nm: '샴페인 골드', add: 1200, hex: '#B9A06A', fx: 'brightness(1.75) sepia(1) hue-rotate(-10deg) saturate(2.4)', cha: 3, resale: 0.030 }
  ];
  CAR_TRIMS = [
    { k: 'std', nm: '스탠다드', pct: 0, note: '기본 시트 · 18인치 휠', cha: 0, resale: 0, scout: 0 },
    { k: 'prem', nm: '프리미엄', pct: 0.06, note: '나파 가죽 · 21인치 휠 · 헤드업', cha: 1, resale: 0.010, scout: 1 },
    { k: 'sig', nm: '시그니처', pct: 0.14, note: '비스포크 인테리어 · 카본 트림 · 23인치', cha: 2, resale: 0.020, scout: 2 }
  ];
  CAR_PKG = { nm: '풀옵션 패키지', pct: 0.08, note: '어라운드뷰 · 통풍시트 · 프리미엄 사운드 · 파노라마 선루프',
    cha: 2, resale: 0.015, scout: 1 };
  CAR_INS = [
    { k: 'liab', nm: '책임보험', pct: 0.006, resale: 0.78, aprCut: 0, repair: 0,
      note: '대인·대물 기본 보상 (법정 최소)', cover: '대인·대물 기본 보상만' },
    { k: 'full', nm: '종합보험', pct: 0.013, resale: 0.85, aprCut: 0.003, repair: 0.70,
      note: '자차 · 자손 · 무보험차 상해 보상', cover: '자차·자손·무보험차 상해' },
    { k: 'vip', nm: 'VIP 자차보험', pct: 0.022, resale: 0.92, aprCut: 0.006, repair: 1.00,
      note: '자기부담 0원 · 대물 무한 · 24시간 긴급출동', cover: '자기부담 0원 · 대물 무한 · 24시간 출동' }
  ];
  CAR_DEP_PER_DAY = 0.005;
  CAR_DEP_FLOOR = 0.35;
  CAR_TURN_PREMIUM = 0.04;
  GARAGE_UPGS = [
    { k: 'led', em: '💡', nm: 'VIP LED 쇼룸 조명', price: 1200,
      note: '쇼룸 스포트라이트 연출 · 감가 속도 완화(−0.5%p/일 → −0.35%p/일)',
      short: '감가 −0.35%p/일' },
    { k: 'climate', em: '🛡️', nm: '항온·항습 보존 시스템', price: 2400,
      note: '차량 최소 잔존율 하한 상향(35% → 50%) · 일일 차량 유지비 30% 절감',
      short: '하한 50% · 유지비 −30%' },
    { k: 'turn', em: '🔄', nm: '360° 턴테이블 VIP 전시관', price: 3800,
      note: '차량 매각·평가 잔존가 +4%p 프리미엄 · 게스트 구경 시 프리미엄 전시관 배지',
      short: '잔존가 +4%p' }
  ];
  DEALER_TIERS = [
    { nm: '첫 방문', disc: 0, note: '기본 견적' },
    { nm: '단골', disc: 0.03, note: '차량가 3% 할인' },
    { nm: 'VIP', disc: 0.06, note: '차량가 6% 할인 + 컬러 1종 무료' },
    { nm: '패밀리', disc: 0.10, note: '차량가 10% 할인 + 컬러·풀옵션 무료 + 보험 20% 할인' }
  ];
  CAR_APR = [0.070, 0.064, 0.058, 0.052];
  motorResumeShow = false;
  garageView = '';
  garageMode = 'grid';
  garageIdx = 0;
  GRADE_ORDER = { B: 0, A: 1, S: 2, SS: 3, US: 4 };
  SEC_MALL = [
    { k: 'm_f1', em: '🧥', nm: '시크 네이비 수트', kind: '정장', slot: 'fit', sex: 'f', price: 540, rel: 12, profit: 1.2, note: '도회적 시크 — 문서·일정 보좌 +' },
    { k: 'm_f2', em: '👗', nm: '아이보리 H라인 원피스', kind: '원피스', slot: 'fit', sex: 'f', price: 680, rel: 16, profit: 1.6, note: '부드러운 인상 — 접대·리서치 +' },
    { k: 'm_f3', em: '🧥', nm: '샴페인 트위드 재킷', kind: '정장', slot: 'fit', sex: 'f', price: 810, rel: 18, profit: 2.0, note: 'VIP 라운지 톤 — 접대 +' },
    { k: 'm_f4', em: '🍷', nm: '버건디 실크 블라우스 셋업', kind: '정장', slot: 'fit', sex: 'f', price: 1150, rel: 12, profit: 2.0, note: '버건디 실크 — 접대·협상 +' },
    { k: 'm_f5', em: '🧥', nm: '카멜 벨티드 트렌치 원피스', kind: '원피스', slot: 'fit', sex: 'f', price: 1250, rel: 14, profit: 2.1, note: '카멜 트렌치 — 의전·스케줄 +' },
    { k: 'm_f6', em: '💚', nm: '에메랄드 크롭 수트', kind: '정장', slot: 'fit', sex: 'f', price: 1400, rel: 15, profit: 2.2, note: '에메랄드 크롭 — 데이터·전략 +' },
    { k: 'm_f7', em: '🤍', nm: '스노우 화이트 페플럼 수트', kind: '정장', slot: 'fit', sex: 'f', price: 1500, rel: 16, profit: 2.3, note: '화이트 페플럼 — 브랜딩·PR +' },
    { k: 'm_f8', em: '🖤', nm: '차콜 핀스트라이프 수트', kind: '정장', slot: 'fit', sex: 'f', price: 1600, rel: 18, profit: 2.4, note: '차콜 핀스트라이프 — 총괄·조율 +' },
    { k: 'm_m1', em: '🧥', nm: '차콜 3피스 수트', kind: '정장', slot: 'fit', sex: 'm', price: 590, rel: 12, profit: 1.2, note: '클래식 젠틀맨 — 시장 코멘트 +' },
    { k: 'm_m2', em: '🤵', nm: '미드나잇 턱시도', kind: '정장', slot: 'fit', sex: 'm', price: 950, rel: 20, profit: 2.2, note: '만찬·협상 톤 — 협상 +' },
    { k: 'm_m3', em: '🧶', nm: '캐시미어 니트 세트', kind: '정장', slot: 'fit', sex: 'm', price: 410, rel: 10, profit: 1.0, note: '편안한 실무 톤 — 잡무 +' },
    { k: 'm_w1', em: '⌚', nm: '클래식 드레스 워치', kind: '시계', slot: 'watch', sex: 'u', price: 720, rel: 14, profit: 1.4, note: '손목의 격 — 신뢰 +' },
    { k: 'm_w2', em: '⌚', nm: '로즈골드 스퀘어 워치', kind: '시계', slot: 'watch', sex: 'u', price: 1170, rel: 20, profit: 2.0, note: 'VIP 응대 시계 — 접대 +' },
    { k: 'm_w3', em: '⌚', nm: '문페이즈 크로노', kind: '시계', slot: 'watch', sex: 'u', price: 1530, rel: 24, profit: 2.6, note: '컬렉터 시계 — 데이터 +' },
    { k: 'm_b1', em: '👜', nm: '블랙 레더 브리프케이스', kind: '가방', slot: 'bag', sex: 'u', price: 630, rel: 12, profit: 1.0, note: '서류 완벽 정리 — 문서 +' },
    { k: 'm_b2', em: '👝', nm: '스몰 토트백', kind: '가방', slot: 'bag', sex: 'f', price: 860, rel: 16, profit: 1.4, note: '가벼운 외근 — 영업 +' },
    { k: 'm_b3', em: '🧳', nm: '기내용 캐리어', kind: '가방', slot: 'bag', sex: 'u', price: 990, rel: 18, profit: 1.6, note: '해외 출장 대응 — 여행 +' },
    { k: 'm_a1', em: '🖋️', nm: '이니셜 만년필', kind: '소품', slot: 'acc', sex: 'u', price: 360, rel: 10, profit: 0.8, note: '계약서 서명 — 문서 +' },
    { k: 'm_a2', em: '🧣', nm: '실크 스카프', kind: '소품', slot: 'acc', sex: 'u', price: 320, rel: 8, profit: 0.6, note: '포인트 스타일 — 친분 +' }
  ];
  CEO_ITEMS = [
    { k: 'c_w1', em: '⌚', nm: '플래티넘 투르비옹', kind: '시계', slot: 'watch', price: 19000, profit: 2.4, loyal: 6, note: '대표 전용 — 수익 +2.4% · 충성 +6%' },
    { k: 'c_w2', em: '⌚', nm: '로즈골드 퍼페추얼', kind: '시계', slot: 'watch', price: 29000, profit: 3.2, loyal: 8, note: '대표 전용 — 수익 +3.2% · 충성 +8%' },
    { k: 'c_w3', em: '⌚', nm: '사파이어 스켈레톤', kind: '시계', slot: 'watch', price: 40000, profit: 4.0, loyal: 10, note: '대표 전용 — 수익 +4.0% · 충성 +10%' },
    { k: 'c_s1', em: '🤵', nm: '비스포크 네이비 수트', kind: '수트', slot: 'fit', price: 8100, profit: 1.6, loyal: 6, note: '대표 전용 — 수익 +1.6% · 충성 +6%' },
    { k: 'c_s2', em: '🤵', nm: '실크 라펠 턱시도', kind: '수트', slot: 'fit', price: 11700, profit: 2.0, loyal: 8, note: '대표 전용 — 수익 +2.0% · 충성 +8%' },
    { k: 'c_r1', em: '🪑', nm: '이그제큐티브 체어', kind: '집무실', slot: 'room', price: 14400, profit: 2.8, loyal: 12, note: '대표 집무실 — 수익 +2.8% · 충성 +12%' },
    { k: 'c_r2', em: '🗄️', nm: '생체인식 금고', kind: '집무실', slot: 'room', price: 20300, profit: 2.4, loyal: 10, note: '대표 집무실 — 수익 +2.4% · 충성 +10%' },
    { k: 'c_r3', em: '🖼️', nm: '오마하 전망 집무 데스크', kind: '집무실', slot: 'room', price: 26100, profit: 3.6, loyal: 14, note: '대표 집무실 — 수익 +3.6% · 충성 +14%' }
  ];
  GUEST_ITEMS = [
    { k: 'g_1', em: '🪪', nm: '사원증 케이스', kind: '소지', slot: 'acc', rank: '사원', price: 55, loyal: 2, profit: 0.2, note: '사원 — 첫 출근의 상징' },
    { k: 'g_2', em: '☂️', nm: '폴더블 우산', kind: '소지', slot: 'bag', rank: '사원', price: 72, loyal: 2, profit: 0.2, note: '사원 — 비 오는 출근길' },
    { k: 'g_3', em: '📓', nm: '가죽 노트', kind: '소지', slot: 'room', rank: '선임', price: 100, loyal: 4, profit: 0.4, note: '선임 — 회의 필기' },
    { k: 'g_4', em: '🖋️', nm: '스틸 만년필', kind: '소지', slot: 'fit', rank: '책임', price: 170, loyal: 4, profit: 0.6, note: '책임 — 결재 서명' },
    { k: 'g_5', em: '🎧', nm: '무선 이어폰', kind: '소지', slot: 'watch', rank: '수석', price: 290, loyal: 6, profit: 0.8, note: '수석 — 집중 근무' },
    { k: 'g_6', em: '👛', nm: '명함 지갑', kind: '소지', slot: 'acc', rank: '팀장', price: 400, loyal: 6, profit: 1.0, note: '팀장 — 첫 명함' },
    { k: 'g_7', em: '🍵', nm: '시그니처 티 세트', kind: '소지', slot: 'room', rank: '부서장', price: 630, loyal: 8, profit: 1.2, note: '부서장 — 부서 응접' },
    { k: 'g_8', em: '📱', nm: '미니 태블릿', kind: '소지', slot: 'bag', rank: '실장', price: 990, loyal: 8, profit: 1.6, note: '실장 — 이동 결재' },
    { k: 'g_9', em: '🏅', nm: '골드 브로치', kind: '소지', slot: 'fit', rank: '부사장', price: 1440, loyal: 10, profit: 2.0, note: '부사장 — 최고 직급의 표식' }
  ];
  CK5_CAT = { mall: SEC_MALL, ceo: CEO_ITEMS, guest: GUEST_ITEMS };
  CK5_TRY = null;
  FIT = null;
  SEC_FIT_SET = {
    st3:  { m_f1: 1, m_f2: 1, m_f4: 1, m_f6: 1 },      /* 한시온 4벌 */
    spf3: { m_f1: 1, m_f2: 1, m_f4: 1, m_f6: 1 },      /* 엘린 박 4벌 */
    spm2: { m_m1: 1, m_m2: 1, m_m3: 1 },               /* 한도경 3벌 */
    spm3: { m_m1: 1, m_m2: 1, m_m3: 1 },               /* 노아 김 3벌 (2026-12-01 추가) */
    s2m2: { m_m1: 1, m_m2: 1, m_m3: 1 },               /* 유건우 3벌 (2026-12-01 추가) */
    s2m3: { m_m1: 1, m_m2: 1, m_m3: 1 }                /* 노윤재 3벌 (m_m1 2026-11-30 · 나머지 2026-12-01) */
  };
  loadSecFitManifest();
});
