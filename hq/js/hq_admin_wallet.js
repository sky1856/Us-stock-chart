/* ChoKo QUANT 가상사옥 — hq_admin_wallet
   hq/index.html 단일 파일(연계모듈 분리·경량화 2026-12-01)에서 기능별로 분리한 모듈.
   보조 캐릭터 슬롯 · 관리자 모드/PIN · 실시간 자산순위(hq_wallets) · 임직원 시뮬
   · 이 파일은 '선언'만 담는다(FunctionDeclaration·VariableDeclaration·ClassDeclaration).
   · 원본에서 이 구간에 있던 실행문은 파일 끝 __HQ_BOOT 큐로 옮겼고, hq_boot.js 가 마지막에
     모든 모듈의 선언이 준비된 뒤 원래 순서대로 실행한다(원본 IIFE 와 같은 실행 시점). */
'use strict';

  /* ── 🎭 보조 캐릭터 슬롯 이벤트 ─────────────────────────────────────── */
  
  /* ── 👑 관리자 모드 — PIN 을 한 번 통과한 브라우저에서는 클릭 한 번으로 ON ↔ OFF.
     · 창(지갑·PIN·접속 로그·파산·초기화)은 옆의 🔐 관리자 창 버튼이 따로 연다 — 헷갈리지 않게. */
  
  /* 🕹️ 비상 진입 — CK ChoKo QUANT 로고를 1.8초 안에 5번 누르면 관리자 PIN 창이 열린다.
     (버튼이 보이지 않는 예외 상황에서도 회장님이 들어올 수 있는 보조 단축키) */
  
  /* 관리자 여부 — 새 규칙: 관리자 모드 ON 일 때만 (OFF 면 일반 사용자와 동일) */
  function shopIsAdmin() { return adminMode(); }
  /* shopLook = 의상, accLook = 액세서리 (옛 이름 호환용) */
  function shopLook(k) { return outfitOf(k); }
  function fashionGold(k) { return k==='tux' ? window.ckqGShop : null; }
  function fashionPrice(l) { return l.k==='tux' ? '540 G' : hqUSD(l.price); }
  function shopOwned(k) { return !!fashionGold(k)?.has('fashion','fashion_tux') || !!(SHOP.owned && SHOP.owned[k]) || !!(outfitOf(k) && !outfitOf(k).price); }
  function accOwned(k) { return k === 'none' || !!(SHOP.accs && SHOP.accs[k]) || !!(accOf(k) && !accOf(k).price); }
  function shopVer() {
    return [Object.keys(SHOP.owned || {}).length, Object.keys(SHOP.accs || {}).length,
      Math.round(hqNum(SHOP.spent)), Math.round(hqNum(SHOP.bonus)), Math.round(shopPnl()),!!fashionGold('tux')?.has('fashion','fashion_tux')].join('|');
  }

  /* 👀 입어보기 — 구매 전 미리 착용 상태(상점에서만) */
    var TRY, meTrying, meAccTrying;
  function paintShopPrev() {
    var host = document.getElementById('shopPrev');
    if (!host) return;
    var look = shopPreviewLook();
    var sig = [look.sex, look.fit, look.acc, look.face, TRY ? 1 : 0].join('|');
    if (host.getAttribute('data-sig') !== sig) {
      var html = holoBodyHTML(look, { mini: true, tag: 'HOLO FIT-ON' });
      host.innerHTML = html;
      host.setAttribute('data-sig', sig);
      /* 🔒 위에 따라오는 컴팩트 바도 같은 전신 컷으로 즉시 바뀐다 — 미리 입어보기/입기 한 번에 반영 */
      var mini = document.getElementById('shopPrevMini');
      if (mini) { mini.innerHTML = html; mini.setAttribute('data-sig', sig); }
    }
    host.setAttribute('data-mezoom', 'shop');
    host.setAttribute('role', 'button');
    host.setAttribute('tabindex', '0');
    host.setAttribute('title', '내 캐릭터 전신 크게 보기');
    var lk = shopLook(look.fit);
    var labTxt = lookLabel(lk, look.sex) + (TRY ? ' · 착용 전 미리보기' : '');
    Array.prototype.forEach.call(document.querySelectorAll('#shopModal [data-shop-me="look"]'), function (lab) {
      lab.textContent = labTxt;
    });
    Array.prototype.forEach.call(document.querySelectorAll('#shopModal [data-shop-me="note"]'), function (note) {
      note.textContent = TRY
        ? '착용 전 미리보기 중입니다 — 구매하면 내 것이 됩니다'
        : '✨ 미리 입어보기로 구매 전에 착용 모습을 확인할 수 있습니다';
    });
    Array.prototype.forEach.call(document.querySelectorAll('#shopModal [data-shop-me="note-mini"]'), function (note) {
      note.textContent = TRY
        ? '착용 전 미리보기 중 — 구매하면 내 것이 됩니다'
        : '👀 아래 카드에서 미리 입어보기 → 여기 바로 반영됩니다';
    });
    Array.prototype.forEach.call(document.querySelectorAll('#shopModal [data-try-reset]'), function (rb) {
      rb.hidden = !TRY;
    });
  }
  /* 🔒 상점 컴팩트 HOLO FIT-ON 바 — 큰 단상(#shopMe)이 위로 지나가면 내려와 의상·액세서리·세트 구역 끝까지 따라온다.
     · .shop-pin 은 높이 0 인 sticky 띠(top:0 · z-index:8)라 레이아웃을 한 픽셀도 밀지 않는다
       → 바가 나타나고 사라질 때 아래 의상 카드가 튀지 않는다. */
    var _shopPinOn;
  function shopPinSync() {
    var m = document.getElementById('shopModal');
    if (!m) return;
    var pin = document.getElementById('shopPin'), me = document.getElementById('shopMe');
    var body = m.querySelector('.hq-body');
    if (!pin || !me || !body) return;
    var show = false;
    if (m.classList.contains('open') && body.clientHeight) {
      var pr = body.getBoundingClientRect(), mr = me.getBoundingClientRect();
      /* ① 큰 단상이 완전히 위로 지나갔고
         ② 아직 피팅 울타리(.shop-fitwrap = 의상·액세서리·세트) 안일 때만 내려온다.
         바는 높이 0 인 띠에 매달린 130px 짜리라, 울타리 끝을 지나면 그 아래 구역
         (🏛️ 사무실 첫 줄 카드 · 🤝 지분 등)을 그대로 덮었다 — 울타리 끝이 바 높이보다
         위로 오면 미리 내려서 첫 줄을 절대 가리지 않게 한다 (2026-11-30 회장님 지시). */
      var wrap = pin.parentElement, wr = wrap ? wrap.getBoundingClientRect() : null;
      var bar = pin.querySelector('.shop-pin-bar');
      var barH = (bar && bar.offsetHeight) || 130;
      var pinTop = pin.getBoundingClientRect().top;
      show = mr.bottom <= pr.top + 2 && (!wr || wr.bottom > pinTop + barH + 4);
    }
    if (show === _shopPinOn && pin.classList.contains('on') === show) return;
    _shopPinOn = show;
    pin.classList.toggle('on', show);
    pin.setAttribute('aria-hidden', show ? 'false' : 'true');
    var pv = document.getElementById('shopPrevMini');
    if (pv) pv.setAttribute('tabindex', show ? '0' : '-1');
    Array.prototype.forEach.call(pin.querySelectorAll('button'), function (bt) { bt.tabIndex = show ? 0 : -1; });
  }
  /* ══ 🗂️ 상점 = 큰 탭 3개 + 안쪽 소탭 (2026-12-01 #35248·#35257·#35269) ═══════════════
     👔 패션  → 👔 대표몰(의상·액세서리·세트 · 대표 아이템 · 👨/👩/🤝) · 👗 비서몰
     🏢 회사  → 🏢 사무실(창업·5단계 구매/매각 · 내 회의실) · 💼 비서·고문(AI 팀원 포함) · 🛋️ 가구·인터리어
     🎁 아이템 → 🎁 선물 · 📚 서적·기타(교본·보조 아이템·경험치 책·게스트 아이템)
     · 구역은 HTML 의 [data-shop-pane] 로만 나눈다 — 탭을 눌러도 DOM 을 만들지 않고 hidden 만 바꾼다. */
  var SHOP_TABS = [
    { k: 'fashion', em: '👔', nm: '패션', subs: [
      { k: 'ceo', em: '👔', nm: '대표몰' } ] },
    { k: 'company', em: '🏢', nm: '회사', subs: [
      { k: 'office', em: '🏢', nm: '사무실' },
      { k: 'meet', em: '🏛️', nm: '회의실' },
      { k: 'staff', em: '👥', nm: 'AI 팀원·비서·고문' },
      { k: 'furn', em: '🛋️', nm: '가구·인테리어' } ] },
    { k: 'items', em: '🎁', nm: '아이템', subs: [
      { k: 'gift', em: '🎁', nm: '선물' },
      { k: 'lib', em: '📚', nm: '서적·기타' } ] }
  ];
  var SHOP_VIEW;
  function shopTabOf(k) {
    for (var i = 0; i < SHOP_TABS.length; i++) if (SHOP_TABS[i].k === k) return SHOP_TABS[i];
    return SHOP_TABS[0];
  }
  function shopSubOf(k) {
    var out = null;
    SHOP_TABS.forEach(function (t) { t.subs.forEach(function (x) { if (x.k === k && !out) out = x; }); });
    return out;
  }
  function paintShopViews() {
    if (!SHOP_VIEW || !SHOP_VIEW.pane) SHOP_VIEW = { big: 'fashion', pane: 'ceo' };
    var big = shopTabOf(SHOP_VIEW.big), sub = shopSubOf(SHOP_VIEW.pane);
    if (!sub || big.subs.indexOf(sub) < 0) { sub = big.subs[0]; SHOP_VIEW.pane = sub.k; }
    var nav = document.getElementById('shopCat');
    if (nav) {
      nav.innerHTML = SHOP_TABS.map(function (t) {
        var on = t.k === big.k;
        return '<button type="button" class="shop-big' + (on ? ' on' : '') + '" data-shop-tab="' + t.k + '"'
          + ' aria-pressed="' + (on ? 'true' : 'false') + '">' + t.em + ' ' + t.nm + '</button>';
      }).join('');
    }
    var snav = document.getElementById('shopSub');
    if (snav) {
      snav.style.gridTemplateColumns = 'repeat(' + big.subs.length + ', minmax(0, 1fr))';
      snav.innerHTML = big.subs.map(function (x) {
        var on = x.k === SHOP_VIEW.pane;
        /* 2026-12-02 — 긴 라벨(👥 AI 팀원·비서·고문)은 390px 에서 `…` 로 잘리지 않게 첫 · 뒤에서 줄을 바꿔
           두 줄로 보여 준다(글자는 그대로, wbr 만 삽입). */
        var nmHTML = esc(x.nm);
        var wrap = String(x.nm).length > 7;
        if (wrap) nmHTML = nmHTML.replace('·', '·<br>');   /* 예: 👥 AI 팀원· / 비서·고문 */
        return '<button type="button" class="shop-sb' + (on ? ' on' : '') + (wrap ? ' sb-wrap' : '') + '" data-shop-pane="' + x.k + '"'
          + ' aria-pressed="' + (on ? 'true' : 'false') + '">' + x.em + ' ' + nmHTML + '</button>';
      }).join('');
    }
    Array.prototype.forEach.call(document.querySelectorAll('#shopModal [data-shop-pane]:not(button)'), function (el) {
      var on = el.getAttribute('data-shop-pane') === SHOP_VIEW.pane;
      el.hidden = !on;
      if (on) el.removeAttribute('hidden'); else el.setAttribute('hidden', 'hidden');
    });
    /* 👔 2026-12-01 전수 점검 — 내 캐릭터 착용 미리보기(.shop-fitwrap, 약 350px)는 **대표몰 전용**이다.
       다른 탭(회의실·비서·고문·서적·선물)에서도 남아 있어 정작 그 탭의 카드가 화면 밑으로 밀렸다. */
    var fitwrap = document.querySelector('#shopModal .shop-fitwrap');
    if (fitwrap) {
      var fitOn = SHOP_VIEW.pane === 'ceo';
      if (fitwrap.hidden !== !fitOn) fitwrap.hidden = !fitOn;
    }
    try { shopPinSync(); } catch (e) {}
  }
  /* ══ 📱 2026-12-01 회장님 지시 — 상점 상단 요약(지갑·직급·회사명·착용 미리보기 약 660px)을
     모바일에서만 한 줄 요약 + 접기(기본 접힘)로 줄인다. 데스크톱 레이아웃은 그대로다.
     · 접힌 상태: 지갑·직급 + 회사명(한 줄 말줄임) + ▾ 상세 토글 · 착용 미리보기는 84px 썸네일
     · 펼친 상태: 지갑 구성 설명 · 회사명 변경 카드 · 큰 HOLO 단상(347px) — 기존과 동일
     · 미창업(회사 없음)이면 창업 카드가 먼저 보여야 하므로 펼친 채로 시작한다(P0-10). */
  var SHOP_SUM = { open: false };
  function shopSumMobile() {
    try { return window.matchMedia('(max-width:600px)').matches; } catch (e) { return (window.innerWidth || 0) <= 600; }
  }
  function shopSumApply(open) {
    var m = document.getElementById('shopModal');
    if (!m) return;
    var mobile = shopSumMobile();
    var expanded = !mobile || !!open;      /* 데스크톱은 항상 펼침 */
    SHOP_SUM.open = expanded;
    var fold = document.getElementById('shopFold');
    if (fold) fold.hidden = !expanded;
    m.classList.toggle('shop-open', expanded);
    var btn = m.querySelector('[data-shop-sum]');
    if (btn) {
      btn.hidden = !mobile;
      btn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      btn.textContent = expanded ? '▴ 요약 접기' : '▾ 지갑·회사 상세';
      btn.setAttribute('title', expanded ? '지갑 구성·회사명 상세를 접습니다' : '지갑 구성·회사명 변경을 펼칩니다');
    }
    try { shopPinSync(); } catch (e) {}
  }
  function shopSumInit() {
    var hasCo = false;
    try { hasCo = !!String((SHOP && SHOP.company) || ''); } catch (e) {}
    shopSumApply(!shopSumMobile() ? true : !hasCo);
  }
  function shopSumToggle() { shopSumApply(!SHOP_SUM.open); }
  function shopSumOpenForTry() { try { if (shopSumMobile() && !SHOP_SUM.open) shopSumApply(true); } catch (e) {} }
  function shopViewGo(bigK, paneK) {    var t = shopTabOf(bigK || (SHOP_VIEW && SHOP_VIEW.big) || 'fashion');
    var pane = paneK || t.subs[0].k;
    if (t.subs.every(function (x) { return x.k !== pane; })) pane = t.subs[0].k;
    SHOP_VIEW = { big: t.k, pane: pane };
    paintShopViews();
    var body = document.querySelector('#shopModal .hq-body');
    if (body) body.scrollTop = 0;
  }
  /* 옛 호출 호환 — 스크롤 감시(shopCatScout)가 새 탭을 마음대로 바꾸지 않도록 표식만 한다 */
  function shopCatMark(id) { /* 새 구조 = 탭은 누를 때만 바뀐다 */ }
  function shopCatGo(id) { try { shopViewGo(null, id); } catch (e) {} }
  
  
  function shopPinQueue() {
    if (window.__shopPinRAF) return;
    window.__shopPinRAF = requestAnimationFrame(function () {
      window.__shopPinRAF = 0;
      try { shopPinSync(); } catch (e) {}
    });
  }
  
  /* 🖼️ 2026-11-30 — 전신 확대 팝업(상점 의상 카드 · 내 캐릭터 단상 · 옷장 구경 공용)
     · 상점에서 카드 사진을 누르면 그 옷의 전신 컷을 전체 화면급으로 크게 보여 준다.
     · holoBodyHTML 을 그대로 쓰므로 배경·글로우·태그·액세서리 좌표가 단상과 100% 같다. */
  function holoZoom(g, nm, sub) {
    var m = document.getElementById('holoZoomM');
    if (!m) return;
    var stage = document.getElementById('hzStage');
    if (stage) stage.innerHTML = g ? holoBodyHTML(g, { mini: true, tag: 'FULL BODY · 전신' }) : '';
    var nEl = document.getElementById('hzNm'); if (nEl) nEl.textContent = nm || '';
    var sEl = document.getElementById('hzSub'); if (sEl) sEl.textContent = sub || '';
    m.classList.add('open');
    m.setAttribute('aria-hidden', 'false');
    try {
      var sc = m.querySelector('.hz-s'); if (sc) sc.scrollTop = 0;
    } catch (e) {}
  }
  function holoZoomClose() {
    var m = document.getElementById('holoZoomM');
    if (!m) return;
    m.classList.remove('open');
    m.setAttribute('aria-hidden', 'true');
  }
  
  
  function shopTry(k) {
    var l = shopLook(k);
    if (!l || shopOwned(k)) return;
    if (!TRY) TRY = {};
    TRY.fit = k; meTrying = k;
    try { shopSumOpenForTry(); } catch (e) {}
    paintShop();
    hqToast('✨ ' + outfitLabel(l, meModel.sex === 'f' ? 'f' : 'm') + ' 착용 전 미리보기 — 실제 착장은 바뀌지 않아요', 'ok');
  }
  function shopTryAcc(k) {
    var a = accOf(k);
    if (!a || a.k !== k || accOwned(k)) return;
    if (!TRY) TRY = {};
    TRY.acc = k; meAccTrying = k;
    try { shopSumOpenForTry(); } catch (e) {}
    paintShop();
    hqToast('✨ ' + a.label + ' 착용 전 미리보기 — 실제 착장은 바뀌지 않아요', 'ok');
  }
  function shopTrySet(k) {
    var st = setOf(k);
    if (!st || (shopOwned(st.fit) && st.accs.every(accOwned))) return;
    TRY = { fit: st.fit, acc: st.accs[0] || 'none' };
    meTrying = st.fit; meAccTrying = st.accs[0] || '';
    try { shopSumOpenForTry(); } catch (e) {}
    paintShop();
    hqToast('✨ ' + st.label + ' 착용 전 미리보기 — 실제 착장은 바뀌지 않아요', 'ok');
  }
  function shopTryClear() {
    TRY = null; meTrying = ''; meAccTrying = '';
  }
  function shopTryReset() {
    if (!TRY) return;
    shopTryClear();
    paintShop();
  }
  function shopCardHTML(sexKey, l, mode) {
    /* 🖼️ 2026-11-30 — 얼굴 초상화(320²) 대신 전신 컷을 그대로 — 176px 패널에 옷 전체가 보인다 */
    var sx = sexKey === 'f' ? 'f' : 'm';
    var ph = ASSETS[fullBodyKey({ sex: sx, fit: l.k })] || '';
    var own = shopOwned(l.k);
    var act;
    if (mode === 'wear') {                       /* 🛏️ 게스트룸 — 보유 의상 갈아입기 */
      act = '<button type="button" class="shop-b owned" data-fit="' + l.k + '" aria-pressed="false">입기</button>';
    } else if (own) {                            /* 🛍️ 상점 — 보유 중이면 눌러서 바로 갈아입기 (#35298) */
      var onFit = (String(meModel.fit || '') === l.k);
      act = '<button type="button" class="shop-b wear' + (onFit ? ' on' : '') + '" data-shopwear="fit:' + l.k + '"'
          + ' aria-pressed="' + (onFit ? 'true' : 'false') + '" title="' + (onFit ? '지금 착용 중' : '눌러서 바로 착용') + '">'
          + (onFit ? '착용 중' : '착용') + '</button>';
    } else {                                     /* ✨ 미리 입어보기 + 구매 */
      act = '<button type="button" class="shop-b try' + (TRY && meTrying === l.k ? ' on' : '') + '" data-try="' + l.k
          + '">✨ 미리 입어보기</button>'
        + '<button type="button" class="shop-b buy" data-buy="' + l.k + '">' + fashionPrice(l) + ' 구매</button>';
    }
    return '<div class="shop-c' + (own ? ' owned' : ' locked') + (TRY && meTrying === l.k ? ' trying' : '') + '" data-look="' + l.k + '">'
      + (typeof sexBadgeHTML === 'function' ? sexBadgeHTML(l) : '')
      + '<span class="shop-ph" data-fitzoom="' + l.k + ':' + sx + '" role="button" tabindex="0"'
      + ' aria-label="' + escAttr(outfitLabel(l, sx)) + ' 전신 크게 보기" title="전신 사진 크게 보기">'
      + (ph ? '<img alt="" loading="lazy" src="' + ph + '">' : '')
      + '<span class="shop-ph-z">🔍 전신</span></span>'
      + '<span class="shop-nm">' + outfitLabel(l, sexKey) + '</span>'
      + '<span class="shop-tag' + (l.price ? '' : ' free') + '">' + (l.price ? fashionPrice(l) : '무료') + '</span>'
      + '<span class="ck6-cha-b">✨ 매력 +' + hqNum(l.cha) + '</span>'
      + act + '</div>';
  }
  /* 🕶️ 액세서리 카드 — 의상과 별도 슬롯 */
  function accCardHTML(a, mode) {
    var own = accOwned(a.k), on = (String(meModel.acc || 'none') === a.k);
    var act;
    if (mode === 'wear') {
      act = '<button type="button" class="acc-b' + (on ? ' on' : '') + '" data-accwear="' + a.k + '" aria-pressed="' + on + '">'
        + (on ? '착용 중' : '착용') + '</button>';
    } else if (own) {
      var onAcc = (String(meModel.acc || 'none') === a.k);
      act = '<button type="button" class="acc-b wear' + (onAcc ? ' on' : '') + '" data-shopwear="acc:' + a.k + '"'
        + ' aria-pressed="' + (onAcc ? 'true' : 'false') + '" title="' + (onAcc ? '지금 착용 중' : '눌러서 바로 착용') + '">'
        + (onAcc ? '착용 중' : '착용') + '</button>';
    } else {
      act = '<button type="button" class="acc-b try" data-acctry="' + a.k + '">✨ 착용</button>'
        + '<button type="button" class="acc-b buy" data-accbuy="' + a.k + '">' + hqUSD(a.price) + '</button>';
    }
    return '<div class="acc-c' + (own ? ' owned' : ' locked') + (on ? ' on' : '') + '">'
      + (typeof sexBadgeHTML === 'function' ? sexBadgeHTML(a) : '')
      + (accPhotoSrc(a.k)
          ? '<span class="acc-ph" aria-hidden="true"><img src="' + accPhotoSrc(a.k) + '" alt="" loading="lazy" decoding="async"></span>'
          : '<span class="acc-ph acc-ph-none" aria-hidden="true">—</span>')
      + '<b>' + a.label + '</b>'
      + '<span class="acc-p' + (a.price ? '' : ' free') + '">' + (a.price ? hqUSD(a.price) : '무료') + '</span>'
      + '<span class="ck6-cha-b">✨ 매력 +' + hqNum(a.cha) + '</span>'
      + act + '</div>';
  }
  /* ✨ 세트 상품 카드 */
  function setCardHTML(sexKey, st) {
    var sx = sexKey === 'f' ? 'f' : 'm';
    var ph = ASSETS[fullBodyKey({ sex: sx, fit: st.fit })] || '';
    var own = shopOwned(st.fit) && st.accs.every(function (k) { return accOwned(k); });
    var full = hqNum((outfitOf(st.fit) || {}).price);
    st.accs.forEach(function (k) { full += hqNum(accOf(k).price); });
    var trying = TRY && meTrying === st.fit && (st.accs[0] || 'none') === shopPreviewLook().acc;
    return '<div class="set-c' + (own ? ' owned' : '') + (trying ? ' trying' : '') + '">'
      + (typeof sexBadgeHTML === 'function' ? sexBadgeHTML(st) : '')
      + '<span class="set-ph" data-setzoom="' + st.k + ':' + sx + '" role="button" tabindex="0"'
      + ' aria-label="' + escAttr(st.label) + ' 전신 크게 보기" title="전신 사진 크게 보기">'
      + (ph ? '<img alt="" loading="lazy" src="' + ph + '">' : '')
      + '<span class="shop-ph-z">🔍 전신</span></span>'
      + '<b class="set-nm">' + st.label + ' <i class="ck6-cha-b">✨ 매력 +' + hqNum(st.cha) + '</i></b>'
      + '<i class="set-note">' + st.note + '</i>'
      + '<span class="set-p">' + (st.fit==='tux' ? (own?'보유 중':'세트 판매 준비 중')+'<em>턱시도 단품 540 G</em>' : hqUSD(st.price)+'<em>단품 '+hqUSD(full)+'</em>') + '</span>'
      + (own ? '<button type="button" class="set-b wear" data-shopwear="set:' + st.k + '"'
          + ' title="세트를 바로 착용합니다">' + (String(meModel.fit || '') === st.fit ? '착용 중' : '착용') + '</button>'
        : '<button type="button" class="set-b try" data-settry="' + st.k + '">✨ 세트 미리 입어보기</button>'
          + '<button type="button" class="set-b buy" data-setbuy="' + st.k + '"' + (st.fit==='tux'?' disabled aria-disabled="true">세트 준비 중':'>세트 구매') + '</button>')
      + '</div>';
  }

  function hqNextState(hasCompany, hasRoom, gate, pnl, rank, tiers) {
    if (hasCompany) return hasRoom
      ? { key: 'room', label: '내 회의실 열기', status: '전용 회의실 준비 완료' }
      : { key: 'meet', label: '내 회의실 준비하기', status: '사무실은 준비됐어요. 전용 회의실은 따로 구매해요.' };
    if (gate.ok) return { key: 'found', label: '내 회사 만들기', status: rank + ' · 창업 조건 충족' };
    if (gate.tierOk) return { key: 'found', label: '창업 조건 확인', status: rank + ' · 창업비까지 자유현금 ' + hqUSD(Math.max(0, gate.price - gate.free)) + ' 필요' };
    var next = (tiers || []).slice().reverse().find(function (r) { return r[0] > pnl; });
    return { key: 'trade', label: '가상투자 시작', status: rank + (next
      ? ' · ' + next[1] + '까지 수익 ' + hqUSD(Math.ceil((next[0] - pnl) * 100) / 100) + ' 남음'
      : ' · 확정 손익은 지갑과 직급에 반영돼요.') };
  }
  function hqFirstTradeNote(data, name) {
    if (!data || !name || String(data.name || '').trim() !== name.trim() || !Array.isArray(data.fills)) return '';
    var sold = data.fills.filter(function (f) { return f && f.side === 'sell' && typeof f.rz === 'number' && isFinite(f.rz); });
    if (sold.length !== 1 || data.fills.length >= 300) return '';
    var f = sold[0], pnl = f.rz;
    if (!/^[A-Z0-9.-]{1,18}$/.test(String(f.t || ''))) return '';
    if (pnl === 0) return '초코 한마디: ' + f.t + ' 첫 가상 매도는 본전이에요. 다음에는 매수 전에 목표가를 정해 보세요.';
    return '초코 한마디: ' + f.t + '을(를) 평균 매수가보다 ' + (pnl > 0 ? '높게 팔아 수익 ' : '낮게 팔아 손실 ')
      + hqUSD(Math.abs(pnl)) + '이 확정됐어요.';
  }
  function paintHqNext() {
    var panel = document.getElementById('hqNext'), quick = document.getElementById('quick');
    if (!panel || !SHOP || typeof TIERS === 'undefined' || !TIERS || !CO_GATE_PNL || !MEET_ROOMS) return;
    var admin = adminMode();
    if (quick) quick.hidden = !admin;
    panel.hidden = admin;
    if (admin) return;
    var st = hqNextState(!!SHOP.company, !!meetRoom(), coGateOf(), shopPnl(), myRank(), TIERS);
    var button = document.getElementById('hqNextGo'), status = document.getElementById('hqNextStatus');
    if (button.textContent !== st.label) button.textContent = st.label;
    button.onclick = function () {
      if (st.key === 'trade') window.open('../?mtab=room', '_blank', 'noopener');
      else if (st.key === 'room') meetView('meet');
      else hqOpenLockShop(st.key === 'meet', true, button);
    };
    if (status.textContent !== st.status) status.textContent = st.status;
    var note = document.getElementById('hqNextTrade'), detail = '';
    if (!SHOP.company) {
      try { detail = hqFirstTradeNote(JSON.parse(localStorage.getItem('ckq.hq.invest.v1') || 'null'), String(lbName())); } catch (e) {}
    }
    if (note.textContent !== detail) note.textContent = detail;
    note.hidden = !detail;
  }
  function paintShop() {
    window.ckqGShop?.load();
    try { paintHqNext(); } catch (e) {}
    try { paintShopViews(); } catch (e0) {}
    var sexKey = (curModel() && curModel().sex === 'f') ? 'f' : 'm';
    var fit = (curModel() && curModel().fit) || 'black';
    var bal = shopBalance(), pnl = shopPnl(), spent = hqNum(SHOP.spent), bonus = hqNum(SHOP.bonus);
    var adm = shopIsAdmin();
    /* 9차 ③ — 현금이 음수면 0으로 감추지 않고 '부채'로 보여 준다(클램프 오해 방지) */
    var cashRaw = shopCashRaw();
    Array.prototype.forEach.call(document.querySelectorAll('[data-wallet]'), function (el) {
      if (cashRaw < 0) {
        el.textContent = hqSigned(cashRaw) + ' · 부채';
        el.classList.add('on-debt');
        el.setAttribute('title', '기존 운영 지갑의 잔액이 음수입니다. 새 서버 G·실전투자금 잔액과 별개입니다.');
      } else {
        el.textContent = hqUSD(bal);
        el.classList.remove('on-debt');
        el.removeAttribute('title');
      }
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-wbreak]'), function (el) {
      var bk = bank();
      el.innerHTML = '기존 운영 지갑 산정(참고) · 기본 <b>' + hqUSD(HQ_BASE) + '</b> + 운용손익 <i>' + hqSigned(pnl) + '</i>'
        + (hqNum(SHOP.earn) ? ' <em>(기존 보상·수입 ' + hqSigned(SHOP.earn) + ')</em>' : '')
        + ' \u2212 구매 <u>' + hqUSD(spent) + '</u>'
        + (bonus ? ' + 보너스 <b>' + hqUSD(bonus) + '</b>' : '')
        + (hqNum(SHOP.cashAdj) ? ' + 회생지원 <b>' + hqUSD(hqNum(SHOP.cashAdj)) + '</b>' : '')
        + ' · 🏦 예금 <u>' + hqUSD(bk.dep) + '</u> 대출 <u>' + hqUSD(bk.loan) + '</u>'
        + ' = <b>' + hqUSD(bal) + '</b>';
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-admin]'), function (el) {
      el.hidden = !adm;
    });
    /* 👕 의상 · 🕶️ 액세서리 · ✨ 세트 — 그리드마다 다른 섹션을 그린다 */
    Array.prototype.forEach.call(document.querySelectorAll('.shop-grid'), function (grid) {
      var mode = grid.getAttribute('data-shop-mode') === 'wear' ? 'wear' : 'buy';
      var sec = grid.getAttribute('data-shop-sec') || 'fit';
      if (sec === 'fit') {
        var allFit = (mode === 'wear') ? OUTFITS.filter(function (l) { return shopOwned(l.k); }) : OUTFITS;
        var fkey = 'shop-' + mode + '-fit';
        var list = (typeof sexFilterList === 'function') ? sexFilterList(allFit, fkey, sexKey) : allFit;
        var fsx = (typeof SEX_FILTER === 'object') ? String(SEX_FILTER[fkey] || 'all') : 'all';
        var sig = 'fit|' + mode + '|' + sexKey + '|' + fsx + '|' + String(meModel.fit || '') + '|' + shopVer() + '|' + (TRY ? 't' + meTrying + meAccTrying : '');
        if (grid.getAttribute('data-sig') !== sig) {
          grid.innerHTML = list.length
            ? list.map(function (l) { return shopCardHTML(sexKey, l, mode); }).join('')
            : '<div class="shop-empty">' + (allFit.length ? '이 성별 필터에 맞는 의상이 없습니다 — 🧾 전체를 눌러 주세요' : '아직 보유한 의상이 없습니다 — 🛍️ 상점에서 구매해 보세요') + '</div>';
          grid.setAttribute('data-sig', sig);
        }
        if (typeof paintSexBar === 'function') paintSexBar(grid, fkey, sexKey, allFit);
        Array.prototype.forEach.call(grid.querySelectorAll('[data-fit]'), function (b) {
          var on = b.getAttribute('data-fit') === fit;
          b.classList.toggle('on', on);
          b.setAttribute('aria-pressed', String(on));
          var card = b.parentNode;
          if (card && card.classList) card.classList.toggle('on', on);
        });
        Array.prototype.forEach.call(grid.querySelectorAll('[data-buy]'), function (b) {
          if(b.getAttribute('data-buy')==='tux'){
            var gold=fashionGold('tux');
            var note=!gold?.active()?'캐릭터 게임머니 지갑 연결 필요':!gold.ready()?'게임머니 잔액 확인 중':gold.balance()<54000?'잔액 부족 · 540 G 필요':'';
            b.classList.toggle('lack',!!note);b.setAttribute('aria-disabled',String(!!note));b.disabled=!!note;b.title=note||'540 G 구매';return;
          }
          var p = hqNum((shopLook(b.getAttribute('data-buy')) || {}).price);
          var lack = !adminMode() && p > bal + 1e-9;   /* 관리자 모드는 무료라 항상 활성 */
          b.classList.toggle('lack', lack);
          b.setAttribute('aria-disabled', lack ? 'true' : 'false');
          b.disabled = !!lack;
          b.title = lack ? ('잔액 부족 · ' + hqUSD(p) + ' 필요') : (hqUSD(p) + ' 구매');
        });
        return;
      }
      if (sec === 'acc') {
        var allAcc = (mode === 'wear') ? ACCS.filter(function (a) { return accOwned(a.k); }) : ACCS;
        var akey = 'shop-' + mode + '-acc';
        var accList = (typeof sexFilterList === 'function') ? sexFilterList(allAcc, akey, sexKey) : allAcc;
        var asx = (typeof SEX_FILTER === 'object') ? String(SEX_FILTER[akey] || 'all') : 'all';
        var asig = 'acc|' + mode + '|' + sexKey + '|' + asx + '|' + shopVer() + '|' + String(meModel.acc || 'none') + '|' + (TRY ? 't' + meAccTrying : '');
        if (grid.getAttribute('data-sig') !== asig) {
          grid.innerHTML = accList.map(function (a) { return accCardHTML(a, mode); }).join('');
          grid.setAttribute('data-sig', asig);
        }
        if (typeof paintSexBar === 'function') paintSexBar(grid, akey, sexKey, allAcc);
        Array.prototype.forEach.call(grid.querySelectorAll('[data-accbuy]'), function (b) {
          var p = hqNum(accOf(b.getAttribute('data-accbuy')).price);
          var lack = !adminMode() && p > bal + 1e-9;
          b.classList.toggle('lack', lack);
          b.setAttribute('aria-disabled', lack ? 'true' : 'false');
          b.disabled = !!lack;
        });
        return;
      }
      /* ✨ 세트 상품 */
      var skey = 'shop-buy-set';
      var setList = (typeof sexFilterList === 'function') ? sexFilterList(SETS, skey, sexKey) : SETS;
      var ssx = (typeof SEX_FILTER === 'object') ? String(SEX_FILTER[skey] || 'all') : 'all';
      var ssig = 'set|' + sexKey + '|' + ssx + '|' + String(meModel.fit || '') + '|' + shopVer() + '|' + (TRY ? 't' + meTrying + meAccTrying : '');
      if (grid.getAttribute('data-sig') !== ssig) {
        grid.innerHTML = setList.map(function (st) { return setCardHTML(sexKey, st); }).join('');
        grid.setAttribute('data-sig', ssig);
      }
      if (typeof paintSexBar === 'function') paintSexBar(grid, skey, sexKey, SETS);
      Array.prototype.forEach.call(grid.querySelectorAll('[data-setbuy]'), function (b) {
        var set=setOf(b.getAttribute('data-setbuy'));
        var p=hqNum(set.price);
        var lack=set.fit==='tux'||(!adminMode()&&p>bal+1e-9);
        b.classList.toggle('lack', lack);
        b.setAttribute('aria-disabled', lack ? 'true' : 'false');
        b.disabled = !!lack;
      });
    });
    try { paintItems(); } catch (e) {}
    try { paintGiftShop(); paintSecShop(); paintAdvShop(); paintCk5Shop(); } catch (e) {}
  }

  /* 🛍️ 2026-12-01 #35298 — 상점에서 **보유 중**인 의상·액세서리·세트를 눌러 바로 갈아입는다.
     · 상점 안의 착용은 언제나 **내 캐릭터**(meModel)다 — 게스트 모델(customTarget='guest')은 건드리지 않는다.
     · 입어보기(TRY) 상태가 남아 있으면 지운다(구매 미리보기 → 실제 착용). */
  function shopWearMe(kind, k) {
    var label = '';
    if (kind === 'set') {
      var st = setOf(k);
      if (!st || !shopOwned(st.fit) || !st.accs.every(accOwned)) return;
      meModel.fit = st.fit;
      meModel.acc = st.accs[0] || 'none';
      label = st.label;
    } else if (kind === 'acc') {
      var a = accOf(k);
      if (!a || a.k !== k || !accOwned(k)) return;
      meModel.acc = k;
      label = a.label;
    } else {
      var l = outfitOf(k);
      if (!l || !shopOwned(k)) return;
      meModel.fit = k;
      label = outfitLabel(l, meModel.sex === 'f' ? 'f' : 'm');
    }
    shopTryClear();
    customTarget = 'me';
    afterCustomize();
    try { paintShop(); } catch (e) {}
    try { if (typeof paintShopPrev === 'function') paintShopPrev(); } catch (e) {}
    try { if (typeof lbPush === 'function') lbPush(true); } catch (e) {}
    hqToast('👕 ' + label + ' 착용 — 상점에서 바로 갈아입었습니다', 'ok');
  }

  function shopBuy(k, conf) {
    var l = shopLook(k);
    if (!l) return false;
    if (shopOwned(k)) return true;
    if(k==='tux'){var gold=fashionGold(k);if(!gold?.active()){hqToast('캐릭터 게임머니 지갑을 연결해야 구매할 수 있습니다.','warn');return false;}gold.buy('fashion',{k:'fashion_tux',nm:l.label},conf);return false;}
    var price = adminMode() ? 0 : hqNum(l.price), bal = shopBalance();
    if (!conf) {
      ckConfirm('👕 <b>' + esc(l.label) + '</b>' + josa(l.label) + ' <b>' + hqUSD(price) + '</b>에 구매하시겠습니까?<br>'
        + '구매 후 잔액 <b>' + hqUSD(Math.max(0, bal - price)) + '</b>', function () { shopBuy(k, true); }, { ok: '구매' });
      return false;
    }
    if (price > bal + 1e-9) {
      hqToast('잔액이 부족합니다 — ' + l.label + ' ' + hqUSD(price) + ' · 보유 ' + hqUSD(bal), 'warn');
      return false;
    }
    SHOP.spent = Math.round((hqNum(SHOP.spent) + price) * 100) / 100;
    SHOP.owned[k] = 1;
    SHOP.at = new Date().toISOString();
    shopSave();
    shopTryClear();
    paintShop();
    hqToast('🛍️ ' + l.label + ' 구매 완료 — ' + hqUSD(price) + ' 차감 · 지갑 ' + hqUSD(shopBalance()), 'ok');
    if (typeof lbPush === 'function') lbPush(true);
    return true;
  }

  function shopWear(k) {
    var g = curModel();
    if (!g) return;
    g.fit = k;                         /* 의상만 교체 — 액세서리는 별도 슬롯 */
    afterCustomize();
    var s = seatOf('me');
    if (customTarget === 'me' && s) swapFigure(s);
  }
  /* 🕶️ 액세서리 구매 · 착용 */
  function shopAccBuy(k, conf) {
    var a = accOf(k);
    if (!a) return false;
    if (accOwned(k)) return true;
    var price = adminMode() ? 0 : hqNum(a.price), bal = shopBalance();
    if (!conf) {
      ckConfirm('🕶️ <b>' + esc(a.label) + '</b>' + josa(a.label) + ' <b>' + hqUSD(price) + '</b>에 구매하시겠습니까?<br>'
        + '구매 후 잔액 <b>' + hqUSD(Math.max(0, bal - price)) + '</b>', function () { shopAccBuy(k, true); }, { ok: '구매' });
      return false;
    }
    if (price > bal + 1e-9) { hqToast('잔액이 부족합니다 — ' + a.label + ' ' + hqUSD(price) + ' · 보유 ' + hqUSD(bal), 'warn'); return false; }
    SHOP.spent = Math.round((hqNum(SHOP.spent) + price) * 100) / 100;
    SHOP.accs = SHOP.accs || {}; SHOP.accs[k] = 1;
    SHOP.at = new Date().toISOString();
    shopSave();
    shopTryClear();
    paintShop();
    hqToast('🕶️ ' + a.label + ' 구매 완료 — ' + hqUSD(price) + ' 차감 · 지갑 ' + hqUSD(shopBalance()), 'ok');
    if (typeof lbPush === 'function') lbPush(true);
    return true;
  }
  /* ✨ 세트 구매 — 포함된 의상·액세서리 전부 해금 */
  function shopSetBuy(k, conf) {
    var st = setOf(k);
    if (!st) return false;
    if(st.fit==='tux'){hqToast('이 세트는 G 결제 연결 전까지 구매할 수 없습니다.','warn');return false;}
    if (!conf) {
      var p0 = adminMode() ? 0 : hqNum(st.price), b0 = shopBalance();
      ckConfirm('✨ <b>' + esc(st.label) + '</b> 세트를 <b>' + hqUSD(p0) + '</b>에 구매하시겠습니까?<br>'
        + esc(st.note) + ' · 구매 후 잔액 <b>' + hqUSD(Math.max(0, b0 - p0)) + '</b>',
        function () { shopSetBuy(k, true); }, { ok: '구매' });
      return false;
    }
    var miss = !shopOwned(st.fit);
    st.accs.forEach(function (a) { if (!accOwned(a)) miss = true; });
    if (!miss) { hqToast('이미 ' + st.label + '의 모든 구성품을 보유하고 있습니다', 'ok'); return true; }
    var price = adminMode() ? 0 : hqNum(st.price), bal = shopBalance();
    if (price > bal + 1e-9) { hqToast('잔액이 부족합니다 — ' + st.label + ' ' + hqUSD(price) + ' · 보유 ' + hqUSD(bal), 'warn'); return false; }
    SHOP.spent = Math.round((hqNum(SHOP.spent) + price) * 100) / 100;
    SHOP.owned[st.fit] = 1;
    SHOP.accs = SHOP.accs || {};
    st.accs.forEach(function (a) { if (a !== 'none') SHOP.accs[a] = 1; });
    SHOP.at = new Date().toISOString();
    shopSave();
    shopTryClear();
    paintShop();
    hqToast('✨ ' + st.label + ' 구매 완료 — ' + hqUSD(price) + ' 차감 · ' + st.note + ' 해금', 'ok');
    if (typeof lbPush === 'function') lbPush(true);
    return true;
  }

  /* ✨ 상점 요청 — 회의록 + hq_messages '[옷장 요청 · 작성자] …' */
  function shopRequest(inputId) {
    var el = document.getElementById(inputId);
    if (!el) return;
    var txt = String(el.value || '').replace(/\s+/g, ' ').trim();
    if (!txt) { hqToast('요청하실 의상·스타일을 먼저 적어주세요', 'warn'); try { el.focus(); } catch (e) {} return; }
    if (!hqAcceptPlayerText(txt, el)) return;
    var name = String((typeof LIVE !== 'undefined' && LIVE.myName) || '게스트');
    var ln = document.getElementById('lname');
    var override = inputId === 'lreq' && ln ? String(ln.value || '').trim() : '';
    if (override) name = override;
    if (!hqAcceptPlayerText(name, override ? ln : null)) return;
    var line = '[옷장 요청 · ' + name.slice(0, 14) + '] ' + txt.slice(0, 160);
    var key = (typeof livePerson === 'function') ? livePerson(name.slice(0, 14), '', (typeof liveLook === 'function' ? liveLook() : null)) : 'me';
    extra.push({ a: key, t: nowLabel(), tag: detect(line), kind: 'chat', x: line });
    if (typeof liveInsertRow === 'function') liveInsertRow(line, 'question', name.slice(0, 14));
    if (typeof render === 'function') render();
    if (typeof updateCounts === 'function') updateCounts();
    el.value = '';
    hqToast((typeof LIVE !== 'undefined' && LIVE.state === 'live')
      ? '디자이너에게 전달했습니다 ✓'
      : '로컬에 기록했습니다 · 연결되면 디자이너에게 전달돼요', 'ok');
  }

  

  /* 다른 탭(회의실 상점)에서 바뀌면 즉시 반영 — 검색기 모의투자 키는 이제 듣지 않는다 */
  

  /* ══ 🏆 실시간 자산 순위 — Supabase hq_wallets (name PK · balance · pnl · outfits_count)
     · 내 지갑을 UPSERT(merge-duplicates)하고, TOP 10을 읽어 전광판·랭킹 목록에 그린다.
     · 잔액 수정 권한은 관리자 UI 에만 있고, 여기서는 읽기/내 행 쓰기만 한다. */
    var LB_TABLE;
    var RACE_MARK;      /* ② 대회 초기화 표식 — 이 표식이 있으면 3개월 시드 행을 되살리지 않는다 */
    var RACE_ROW;       /* 🏁 표식 전용 행 이름 — 순위·참가자·방문 목록에서는 통째로 숨긴다(2026-12-01 #33769) */
    var LB;
  /* ══ 🛡️ 회장(name '박지훈' · '박지훈 회장') 행은 hq_wallets 에 **절대** 올리지 않는다 ══
     2026-11-30 회장님 지시 — lbPush·시뮬 반영·관리자 잔액 수정·대회 결과 등 서버 업로드 경로가
     여러 개라 한 곳씩 막으면 또 새는 길이 생긴다. fetch 한 곳에서 POST 본문·이름 조건을 걸러
     회장 행이 서버에 만들어지지도, 덮어써지지도 않게 원천 차단한다(관리자 ON/OFF 무관). */
  

  /* ══ 🧪 임직원 6명 3개월(63거래일) 실제 게임 시뮬레이션 결과 ═══════════════
     2026-08-31 ~ 2026-11-27 실제 시세 + 회의실 게임 규칙(일급·은행·창업·AI 팀원·가구).
     · balance = 마지막 날 예금 전액 인출·대출 상환 후 현금 (hq_wallets.balance)
     · pnl     = 총수익금(매매 실현 + 승진 일급 + AI 팀원 손익)
     · note    = 수익 구성 — 일급·예금 이자가 트레이딩보다 큰지 그대로 보여 준다.
     서버(hq_wallets)에 같은 행이 있으면 서버 값이 우선이고, 없거나 오프라인이면 이 시드로 채운다. */
    var HQ_STAFF;
  /* ══ 🧪 임직원 시뮬레이션 — 3·6·9·12개월 결과 (2026-11-29 9차 밸런스 재시뮬) ═════
     · 팀원 운용액 = 내 총순자산 연동(회사 전체 2.6~6.0배) · 교본/레벨 대칭 캡처 · 창업비 $3,000
     work/simfull/sim_full.py 엔진 — 8차 최신 가격·버프·등급표(hq/index.html)를 그대로 옮겨
     일급·은행(예금·정기예금·대출·하락장 보험)·창업·사무실 5단계·AI 팀원(교본·보조템·가구)·
     전담 비서(B~SS)+비서몰·전략 고문(B~SS)+전략실·모터스(차량·오토론·보험·유지비)·매력·
     타사 지분(5~49% 배당)·51% M&A·명예의 전당까지 6명이 전부 사용한 결과.
     63 / 126 / 189 / 252거래일(2026-11-27 역산) 실제 일봉 · 매매는 다음 날 시가 체결 기준.
       bal = 마지막 날 예금 인출·대출 상환 후 현금 · pnl = 총수익금 · net = 총순자산
       real = 매매 실현 · sal = 일급 누적 · cnet = AI 팀원 손익 · dint = 예금 이자 · cs = 팀원별 실적 */
    var HQ_SIM;
    var HQ_SIM_ORDER;
    var ADM_SIM;     /* pick = null 이면 전원 선택 */

  function hqStaffOf(nm) {
    for (var i = 0; i < HQ_STAFF.length; i++) if (HQ_STAFF[i].name === nm) return HQ_STAFF[i];
    return null;
  }
  function hqStaffRow(s) {
    /* 📈 #34589 — 스카우트 창의 '최고 · 평균 · 최하' 를 채우기 위해 시드 팀원 실적에도 ret 를 붙인다 */
    var cs = s.crew_stats || {};
    try { if (typeof simCrewStatsRet === 'function') cs = simCrewStatsRet(cs); } catch (e) {}
    return { name: s.name, balance: s.balance, pnl: s.pnl, outfits_count: s.outfits,
      staff_count: (s.staff || []).length, company: s.company || '', office: s.office || 'default',
      look: s.look || '', furniture: (s.furn || []).join('|'), crew_names: (s.staff || []).join('|'),
      note: s.note || '', crew_stats: cs };
  }
  /* 🏁 2026-12-01 #33769 — 대회 초기화/대회 시작 표식을 서버에 한 행으로 남긴다.
     이 행이 없으면 순위표를 비운 직후 lbMergeStaff 가 AI 시드 6명을 다시 채워
     '등록된 참가자 전체'에 수석 고문·초코가 그대로 남는다(회장님 제보 IMG_3361).
     행 이름은 RACE_ROW('__race__') 이고 lbNormalizeRows 가 목록에서 숨긴다. */
  function raceMarkRow(note) {
    return { name: RACE_ROW, balance: 0, pnl: 0, outfits_count: 0, staff_count: 0,
      company: '', office: 'default', look: '', furniture: '', crew_names: '', crew_stats: {},
      deposit: 0, loan: 0, invest_val: 0, note: String(note || RACE_MARK), updated_at: new Date().toISOString() };
  }
  function lgRaceMarkPost(note) {
    if (typeof SB_URL === 'undefined' || typeof fetch !== 'function') return Promise.resolve(false);
    return fetch(SB_URL + '/rest/v1/' + LB_TABLE + '?on_conflict=name', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY,
                 Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify([{ name: RACE_ROW, balance: 0, pnl: 0, outfits_count: 0, staff_count: 0,
        company: '', office: 'default', look: '', note: String(note || RACE_MARK), updated_at: new Date().toISOString() }])
    }).then(function (r) { return !!r && r.ok; }).catch(function () { return false; });
  }
  function lbHasRaceMark(rows) {
    /* 🏁 2026-11-30 — 대회 시작도 표식이다. 새 시즌을 열었는데 고르지 않은 AI 임직원을
       3개월 시뮬 값으로 순위표에 되살리면 '선택한 참가자만' 규칙이 깨지므로 둘 다 본다. */
    for (var i = 0; i < (rows || []).length; i++) {
      var nt = String((rows[i] || {}).note || '');
      if (nt.indexOf(RACE_MARK) === 0) return true;
      if (typeof START_MARK === 'string' && nt.indexOf(START_MARK) === 0) return true;
    }
    return false;
  }
  function lbMergeStaff(rows) {
    var have = {}, out = (rows || []).slice();
    if (LB.raceMark || lbHasRaceMark(out)) return out;     /* ② 대회 초기화·대회 시작 뒤에는 시드 6행을 자동으로 되살리지 않는다 */
    out.forEach(function (r) { have[String(r.name)] = 1; });
    HQ_STAFF.forEach(function (s) { if (!have[s.name]) out.push(hqStaffRow(s)); });
    out.sort(function (a, b) { return hqNum(b.balance) - hqNum(a.balance); });
    return out;
  }
  /* 🧪 6명 시드 행을 서버에 되돌려 놓는다 — 순위표 전체 리셋/복구 버튼용 */
  function hqStaffSeedPost() {
    if (typeof SB_URL === 'undefined') return Promise.resolve(null);
    return fetch(SB_URL + '/rest/v1/' + LB_TABLE + '?on_conflict=name', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY,
                 Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(HQ_STAFF.map(hqStaffRow))
    });
  }


  function lbName() { return String(normName((typeof LIVE !== 'undefined' && LIVE.myName) || MY_NAME)).slice(0, 14); }
  /* 🛡️ P0-2 — '박지훈' 행 쓰기 금지 판정 (회장 본인 브라우저만 통과) */
  function ownerRowGuard() {
    if (!isMeName(lbName())) return false;
    /* 🛡️ '박지훈' 이름으로 서버 행을 쓰는 것은 **회장 본인 브라우저에서만** 허용한다.
       · 관리자 PIN 인증 통과 여부는 보지 않는다(기본 PIN 을 아는 게스트가 덮어쓸 수 있었다).
       · 서버 순위표(LB.rows) 유무에도 기대지 않는다(첫 push 시점엔 비어 있어 가드가 뚫렸다). */
    return !looksLikeOwner();
  }
  function lbPush(force) {
    if (typeof SB_URL === 'undefined' || typeof SB_KEY === 'undefined') return;
    /* 🧪 2026-11-30 회장님 지시 — 회장 본인 계정(chairPass)은 hq_wallets 서버 자동 UPSERT 를
       보내지 않는다. 로컬 브라우저 지갑으로만 도는 테스트 계정으로 두고, 서버 순위표는
       AI 임직원·게스트·지인들로만 채운다(보조 캐릭터 슬롯·게스트는 그대로 서버 동기화). */
    try { if (isChairUser()) { LB.pushedAt = Date.now(); return; } } catch (e) {}
    /* 임직원 6명 행은 3개월 시뮬 결과 전용 — 같은 이름으로 입장한 게스트 지갑이 덮어쓰지 않는다 */
    try { if (typeof hqStaffOf === 'function' && hqStaffOf(lbName())) return; } catch (e) {}
    /* 🛡️ P0-2 — 회장('박지훈') 행 보호: 회장 본인 브라우저(관리자 인증·회장 지갑·PIN 변경 기록)가
       아니면 '박지훈' 이름으로 서버 행을 쓰지 않는다. 이름을 '박지훈'으로 적은 게스트가
       회장의 잔액·수익·회사·팀원을 통째로 덮어쓰던 버그의 마지막 방어선. */
    try { if (ownerRowGuard()) return; } catch (e) {}
    /* 🛡️ 이름이 정해지지 않은 '게스트'(번호 없음) 상태로는 서버 행을 만들지 않는다 */
    if (lbName() === '게스트') { setTimeout(function () { try { lbPush(true); } catch (e) {} }, 2500); return; }
    /* 🪪 임시 게스트 번호는 서버 목록을 받은 뒤 확정한다(겹치면 다음 빈 번호로) */
    try {
      var _gs = guestSelf();
      if (_gs && _gs.provisional && !(LB.rows || []).length) {
        setTimeout(function () { try { lbPush(true); } catch (e) {} }, 2500);
        return;
      }
    } catch (e) {}
    /* 이름 마이그레이션 확인 전에는 새 행을 만들지 않는다 — 옛 '박지훈 회장' 행과 겹치지 않게 */
    if (!LB.ready) { lbReady(function () { lbPush(force); }); return; }
    if (!force && Date.now() - LB.pushedAt < 20000) return;   // 20초 스로틀
    LB.pushedAt = Date.now();
    try {
      fetch(SB_URL + '/rest/v1/' + LB_TABLE + '?on_conflict=name', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY,
          Prefer: 'resolution=merge-duplicates,return=minimal'
        },
        body: JSON.stringify({
          name: lbName(), balance: shopBalance(), pnl: Math.round(shopPnl() * 100) / 100,
          outfits_count: Object.keys(SHOP.owned || {}).length,
          staff_count: (SHOP.crew || []).length, company: SHOP.company || '',
          office: SHOP.office || 'default', look: myLookKey(),
          crew_names: crewNamesStr(), crew_stats: ck4CrewStats(),
          furniture: furnNamesStr(),
          /* P0-3 (2026-11-29) — 총순자산(현금 + 예금 − 대출 + 주식평가액 + 자산가치)을
             모든 화면이 같은 값으로 계산하도록 은행·투자 칸도 함께 올린다. */
          deposit: bankDepAll(), loan: bankLoan(), invest_val: hqInvestVal(),
          updated_at: new Date().toISOString()
        })
      }).then(function (r) {
        if (r && r.ok) { LB.fails = 0; lbLoad(); return; }
        LB.fails = 1;
        /* staff_count 컬럼이 없을 수도 있는 초기 스키마 대비 — 컬럼 없이 한 번 더 */
        if (r && r.status === 400) {
          fetch(SB_URL + '/rest/v1/' + LB_TABLE + '?on_conflict=name', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY,
                       Prefer: 'resolution=merge-duplicates,return=minimal' },
            body: JSON.stringify({ name: lbName(), balance: shopBalance(),
              pnl: Math.round(shopPnl() * 100) / 100,
              outfits_count: Object.keys(SHOP.owned || {}).length, updated_at: new Date().toISOString() })
          }).then(function (r2) { if (r2 && r2.ok) { LB.fails = 0; lbLoad(); } }).catch(function () {});
        }
      })
        .catch(function () { LB.fails = 1; });
    } catch (e) { /* 오프라인 */ }
  }
  /* ── 예전 표기 '박지훈 회장' → '박지훈' 마이그레이션 (hq_wallets name PK) ──
     · 잔액(balance)·수익(pnl)·보유 옷·회사·사무실 정보는 그대로 두고 이름만 바꾼다 — 순위·잔액이 끊기지 않는다.
     · 이미 '박지훈' 행이 있으면 잔액·수익이 큰 값을 '박지훈' 행으로 옮겨 한 줄로 합친다.
     · 접속할 때 한 번만 확인한다. 서버가 막아도 화면 표기는 normName 이 '박지훈'으로 맞춘다. */
  function lbNormalizeRows(rows) {
    var out = [], at = {};
    LB.raceMark = false;
    (rows || []).forEach(function (r) {
      if (!r) return;
      var nm = normName(r.name);
      /* 🏁 2026-12-01 #33769 — 표식 전용 행은 목록에서 숨기고 '표식이 있다'만 기억한다.
         서버에 한 행을 남겨야 새 브라우저·새로고침에서도 AI 시드 6명을 되살리지 않는다. */
      if (nm === RACE_ROW) { LB.raceMark = true; return; }
      var c = {}; for (var k in r) c[k] = r[k];
      c.name = nm;
      var hit = at[nm];
      if (hit == null) { at[nm] = out.length; out.push(c); return; }
      var h = out[hit];
      if (hqNum(c.balance) > hqNum(h.balance)) h.balance = c.balance;
      if (Math.abs(hqNum(c.pnl)) > Math.abs(hqNum(h.pnl))) h.pnl = c.pnl;
      h.outfits_count = Math.max(hqNum(h.outfits_count), hqNum(c.outfits_count));
      h.staff_count = Math.max(hqNum(h.staff_count), hqNum(c.staff_count));
      if (!h.company && c.company) h.company = c.company;
      if (!h.look && c.look) h.look = c.look;
    });
    return out;
  }
  function lbReady(cb) {
    cb = cb || function () {};
    if (typeof SB_URL === 'undefined' || LB.readyDone) { cb(); return; }
    LB.waiters.push(cb);
    if (LB.ready) return;                             /* 이미 확인 중 — 끝나면 같이 호출 */
    LB.ready = true;                                  /* 접속 1회만 확인 */
    var H = { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY };
    var fired = false;
    var done = function (changed) {
      if (fired) return; fired = true;
      LB.readyDone = true;
      if (changed) { try { lbLoad(); } catch (e) {} }
      var q = LB.waiters.slice(); LB.waiters = [];
      q.forEach(function (f) { try { f(); } catch (e) {} });
    };
    var guard = setTimeout(function () { done(false); }, 4000);
    try {
      fetch(SB_URL + '/rest/v1/' + LB_TABLE + '?select=name,balance,pnl&or=(name.eq.'
        + encodeURIComponent('박지훈 회장') + ',name.eq.' + encodeURIComponent('박지훈') + ')', { headers: H })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (rows) {
          rows = Array.isArray(rows) ? rows : [];
          var old = null, cur = null;
          rows.forEach(function (r) {
            var n = String(r.name == null ? '' : r.name);
            if (LEGACY_ME_RE.test(n.trim())) old = r; else if (n === '박지훈') cur = r;
          });
          if (!old) { clearTimeout(guard); done(false); return null; }
          if (!cur) {
            /* 한 행만 있으면 이름만 바꿔 끝 — 다른 컬럼은 건드리지 않는다 */
            return fetch(SB_URL + '/rest/v1/' + LB_TABLE + '?name=eq.' + encodeURIComponent('박지훈 회장'), {
              method: 'PATCH', headers: Object.assign({ Prefer: 'return=minimal' }, H),
              body: JSON.stringify({ name: '박지훈', updated_at: new Date().toISOString() })
            }).then(function (r2) { clearTimeout(guard); done(!!(r2 && r2.ok)); });
          }
          /* 둘 다 있으면 — 잔액·수익이 큰 값을 '박지훈' 행으로 옮겨 합친다(옛 행은 지우지 않는다) */
          var keep = {};
          if (hqNum(old.balance) > hqNum(cur.balance)) keep.balance = old.balance;
          if (Math.abs(hqNum(old.pnl)) > Math.abs(hqNum(cur.pnl))) keep.pnl = old.pnl;
          if (!Object.keys(keep).length) { clearTimeout(guard); done(false); return null; }
          keep.updated_at = new Date().toISOString();
          return fetch(SB_URL + '/rest/v1/' + LB_TABLE + '?name=eq.' + encodeURIComponent('박지훈'), {
            method: 'PATCH', headers: Object.assign({ Prefer: 'return=minimal' }, H), body: JSON.stringify(keep)
          }).then(function (r3) { clearTimeout(guard); done(!!(r3 && r3.ok)); });
        })
        .catch(function () { clearTimeout(guard); done(false); });
    } catch (e) { clearTimeout(guard); done(false); }
  }
  /* 서버 행을 받아 정렬하고, 순위용 LB.rows 에서는 회장(개발자) 행을 뺀다.
     · LB.allRows = 서버 원본(시즌 표식·게스트 번호·관리자 목록이 쓴다)
     · LB.rows    = 공유 순위·방문·챔피언 집계용 — 회장 행 없음 → 다음 참가자가 1위 */
  function lbSetRows(all) {
    all = all || [];
    all.sort(function (a, b) { return rowNet(b) - rowNet(a); });
    LB.allRows = all;
    LB.rows = lbRankRows(all);
    return LB.rows;
  }
  function lbLoad() {
    if (typeof SB_URL === 'undefined' || typeof SB_KEY === 'undefined') return;
    if (LB.busy) return;
    LB.busy = true;
    var revision = LB.raceRefresh || 0;
    var marker = raceReadMark().then(function (row) { return { known: true, row: row }; })
      .catch(function () { return { known: false }; });
    try {
      fetch(SB_URL + '/rest/v1/' + LB_TABLE +
        '?select=name,balance,pnl,outfits_count,staff_count,company,office,look,furniture,crew_names,note,crew_stats,deposit,loan,invest_val,updated_at&order=balance.desc&limit=100', {
        headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY }
      }).then(function (r) {
        if (r && r.ok) return r.json();
        /* furniture·crew_names·note 컬럼이 아직 없을 수도 있는 초기 스키마 대비 */
        return fetch(SB_URL + '/rest/v1/' + LB_TABLE +
          '?select=name,balance,pnl,outfits_count,staff_count,company,office,look,updated_at&order=balance.desc&limit=100', {
          headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY }
        }).then(function (r2) { return r2.ok ? r2.json() : null; });
      })
        .then(function (rows) { return marker.then(function (result) { return [rows, result]; }); })
        .then(function (snapshot) {
          LB.busy = false;
          if (revision !== (LB.raceRefresh || 0)) { lbLoad(); return; }
          var rows = snapshot[0], mark = snapshot[1];
          if (mark.known) LB.racePaused = raceRanksPaused(mark.row && mark.row.note);
          if (Array.isArray(rows)) {
            var normalized = lbNormalizeRows(rows);
            if (mark.known && mark.row) LB.raceMark = true;
            lbSetRows(lbMergeStaff(normalized));
            LB.at = Date.now();
            try { resolveGuestName(); } catch (e) {}
            lbPaint();
            /* 🏁 2026-12-01 #33769 — 관리자 창의 '등록된 참가자 전체'도 같은 목록으로 다시 그린다.
               (대회 초기화 직후 예전 6명이 남아 보이던 원인) */
            try { paintAdmWallets(); } catch (e) {}
            try { paintAdmChars(); } catch (e) {}
            try { poachConsume(rows); } catch (e) {}
          } else { lbSetRows(lbMergeStaff([])); lbPaint(); try { paintAdmWallets(); } catch (e) {} }
        }).catch(function () { LB.busy = false; lbSetRows(lbMergeStaff([])); lbPaint(); try { paintAdmWallets(); } catch (e) {} });
    } catch (e) { LB.busy = false; }
  }
  function lbPaint() {
    var me = lbName();
    var rows = lbCompetitionRows().slice(0, 12);
    var list = rows.map(function (r, i) {
      var mine = String(r.name) === me;
      return '<li' + (mine ? ' class="me"' : '') + '><b>' + (i + 1) + '</b>'
        + '<span class="lb-n">' + esc(String(r.name == null ? '—' : r.name)) + '</span>'
        + '<span class="lb-b">' + hqUSD(r.balance) + '</span>'
        + '<span class="lb-p">' + hqSigned(r.pnl) + '</span>'
        + '<span class="lb-o">' + hqNum(r.outfits_count) + '벌</span></li>';
    }).join('');
    if (!list) {
      list = '<li class="empty">' + (LB.fails ? '순위 서버에 연결하지 못했습니다' : rankEmptyText()) + '</li>';
    }
    Array.prototype.forEach.call(document.querySelectorAll('[data-lb]'), function (el) { el.innerHTML = list; });
    var tick = rows.length ? rows.map(function (r, i) {
      return (i + 1) + '위 ' + String(r.name == null ? '—' : r.name) + ' ' + hqUSD(r.balance)
        + ' (' + hqSigned(r.pnl) + ')';
    }).join('   ·   ') : '순위를 불러오는 중…';
    Array.prototype.forEach.call(document.querySelectorAll('[data-lbtick]'), function (el) {
      el.textContent = tick + '   ·   ' + tick;
      var d = Math.max(16, Math.min(58, Math.round(tick.length / 3.2)));
      el.style.setProperty('--dur', d + 's');
    });
  }

  


  /* ══ 🎭 캐릭터 만든 사람들 (2026-12-02 회장님 지시) ══════════════════════════
     · 관리자 창(👑)에서 hq_wallets 의 캐릭터를 한눈에 — 이름 · 성별/캐릭터 · 회사/직급 · 생성일.
     · 회장(개발자) 기기 행과 🏁 표식 행(RACE_ROW)은 빼고 센다 — '게스트 데이터 분리' 원칙 그대로.
     · '생성일'은 hq_wallets 에 created_at 칸이 없어서, 서버 hq_messages 에 그 이름이 **처음** 남긴
       기록(입장 로그·발언)의 날짜를 쓴다. 남긴 기록이 없으면 — 로 둔다(없는 날짜를 만들지 않는다). */
  var ADM_CHAR = { seen: null, at: 0 };
  function admCharFirstSeen(cb) {
    if (ADM_CHAR.seen && Date.now() - ADM_CHAR.at < 60000) { cb(ADM_CHAR.seen); return; }
    cb(ADM_CHAR.seen || {});
    if (typeof SB_URL === 'undefined' || typeof fetch !== 'function') return;
    fetch(SB_URL + '/rest/v1/hq_messages?select=sender,created_at&order=created_at.asc&limit=600',
      { headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY } })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (rows) {
        var m = {};
        (rows || []).forEach(function (x) {
          var n = String((x && x.sender) || '');
          if (!n) return;
          var d = String(x.created_at || '').slice(0, 10);
          if (!d) return;
          if (!m[n] || d < m[n]) m[n] = d;
        });
        ADM_CHAR.seen = m; ADM_CHAR.at = Date.now();
        try { paintAdmChars(); } catch (e) {}
      })
      .catch(function () { ADM_CHAR.at = Date.now(); });
  }
  function admCharSex(r) {
    try { return lookSexOf({ look: String((r && r.look) || '') }) === 'f' ? 'f' : 'm'; } catch (e) { return 'm'; }
  }
  /* 상점 의상 8종 밖의 사진 키(안경·왕관)도 읽히는 이름으로 — gm-crown → '왕관 수트' */
  var ADM_LOOK_EXTRA = { glasses: { m: '안경 수트', f: '안경 수트' }, crown: { m: '왕관 수트', f: '왕관 드레스' } };
  function admCharLookName(r) {
    var key = String((r && r.look) || '');
    var fit = key.replace(/^g[mf]-/, '');
    var o = null;
    try { o = outfitOf(fit); } catch (e) { o = null; }
    if (o) { try { return outfitLabel(o, admCharSex(r)); } catch (e2) { return o.label || fit; } }
    var x = ADM_LOOK_EXTRA[fit];
    if (x) return x[admCharSex(r)] || x.m;
    return fit || '—';
  }
  /* 캐릭터 목록 — 관리자 모드 ON 일 때만 그린다 */
  function paintAdmChars() {
    var card = document.querySelector('[data-adm-chars]');
    if (card) { try { card.hidden = !adminMode(); } catch (e) {} }
    var host = document.querySelector('[data-adm-char-list]');
    if (!host) return;
    var rows = (LB.allRows || LB.rows || []).filter(function (r) {
      if (!r || !r.name) return false;
      var nm = String(r.name);
      if (nm === RACE_ROW) return false;                 /* 🏁 표식 전용 행 */
      try { if (isChairRow(r) || isMeName(nm)) return false; } catch (e) {}   /* 회장·내 행 제외 */
      return true;
    }).map(function (r) {
      var nm = String(r.name);
      var staff = null;
      try { staff = hqStaffOf(nm); } catch (e) { staff = null; }
      return { r: r, nm: nm, staff: !!staff,
        co: String(r.company || ''), tier: (function () {
          try { return nameTier(nm, r.pnl, r.company); } catch (e) { return ''; }
        })() };
    });
    if (!rows.length) { host.innerHTML = '<p class="adm-note">아직 캐릭터를 만든 사람이 없습니다.</p>'; return; }
    var guests = rows.filter(function (x) { return !x.staff; }).length;
    admCharFirstSeen(function (seen) {
      rows.forEach(function (x) { x.at = seen[x.nm] || ''; });
      rows.sort(function (a, b) {
        if (a.at && b.at && a.at !== b.at) return a.at < b.at ? 1 : -1;
        if (a.at && !b.at) return -1;
        if (!a.at && b.at) return 1;
        return a.nm < b.nm ? -1 : 1;
      });
      host.innerHTML = '<div class="cm-top"><span>캐릭터 <b>' + rows.length + '명</b> — 게스트 <b>'
        + guests + '</b> · 임직원 <b>' + (rows.length - guests) + '</b></span>'
        + '<i>최근 생성 순 · 생성일을 모르는 캐릭터는 맨 뒤</i></div>'
        + '<div class="cm-hd"><span></span><span>이름</span><span>성별/캐릭터</span><span>회사/직급</span><span>생성일</span></div>'
        + '<ul class="cm-list">' + rows.map(function (x) {
          var r = x.r, sex = admCharSex(r), av = '';
          /* 🎭 2026-12-05 — 임직원 6명은 게스트 룩 사진(r.look)이 아니라 **공식 초상화 한 장**(hqFaceSrc) */
          try { av = (typeof hqFaceSrc === 'function') ? hqFaceSrc(x.nm) : ''; } catch (e0) { av = ''; }
          if (!av) { try { av = (typeof ASSETS !== 'undefined' && ASSETS && ASSETS[String(r.look || '')]) || ''; } catch (e) { av = ''; } }
          return '<li>' + '<span class="cm-av">' + (av
              ? '<img src="' + alEsc(av) + '" alt="">'
              : alEsc(x.nm.slice(0, 1)) ) + '</span>'
            + '<span class="cm-nm"><b>' + alEsc(x.nm) + '</b>'
              + (x.staff ? '<i class="cm-star">임직원</i>' : '') + '</span>'
            + '<span class="cm-look"><i class="' + (sex === 'f' ? 'f' : '') + '">'
              + (sex === 'f' ? '👩 여' : '👨 남') + '</i><span>' + alEsc(admCharLookName(r)) + '</span></span>'
            + '<span class="cm-co"><b>' + alEsc(x.co || '미창업') + '</b>'
              + (x.tier ? '<em>' + alEsc(x.tier) + '</em>' : '') + '</span>'
            + '<span class="cm-at">' + (x.at || '—') + '</span>'
            + '</li>';
        }).join('') + '</ul>';
    });
  }

/* ── 이 구간의 실행문 — hq_boot.js 가 원본 순서대로 실행한다 ──────────────── */
(window.__HQ_BOOT = window.__HQ_BOOT || []).push(function () {
document.addEventListener('click', function (e) {
    var sw = e.target.closest('[data-slot-sw]');
    if (sw) { e.preventDefault(); e.stopPropagation(); slotSwitch(sw.getAttribute('data-slot-sw')); return; }
    var dl = e.target.closest('[data-slot-del]');
    if (dl) { e.preventDefault(); e.stopPropagation(); slotDelete(dl.getAttribute('data-slot-del')); return; }
    if (e.target.closest('[data-slot-new]')) {
      e.preventDefault(); e.stopPropagation();
      var inp = document.getElementById('slotNameIn');
      slotCreate(inp ? inp.value : '');
      return;
    }
  });
document.addEventListener('click', function (e) {
    /* 🔐 게스트룸 안의 '관리자 인증' — 새 기기·시크릿창·캐시 초기화에서도 회장님이 PIN 으로 들어오는 고정 경로.
       동작은 헤더 👑 버튼과 같다: OFF 면 PIN 4자리 → adm-on + adm-known, ON 이면 바로 OFF(즉시 잠금). */
    var aa = e.target.closest('[data-adm-auth]');
    if (aa) {
      e.preventDefault(); e.stopPropagation();
      if (adminMode()) { setAdminMode(false); return; }
      if (typeof curSlot === 'function' && curSlot() !== 'main') {
        hqToast('🎭 보조 캐릭터는 관리자 모드가 열리지 않습니다 — 👑 메인 캐릭터로 복귀하세요', 'warn');
        return;
      }
      if (typeof openPinModal === 'function') {
        openPinModal(function () { setAdminMode(true); }, '👑 관리자 인증 (PIN 4자리)');
      }
      return;
    }
    var w = e.target.closest('[data-adm-win]');
    if (w) {
      e.preventDefault(); e.stopPropagation();
      if (!adminMode()) { hqToast('👑 관리자 모드를 먼저 ON 해 주세요', 'warn'); return; }
      if (typeof openRoom === 'function') openRoom('admin');
      return;
    }
    var t = e.target.closest('[data-adm-mode]');
    if (!t) return;
    e.preventDefault(); e.stopPropagation();
    if (typeof curSlot === 'function' && curSlot() !== 'main') {
      hqToast('🎭 보조 캐릭터는 관리자 모드가 열리지 않습니다 — 👑 메인 캐릭터로 복귀하세요', 'warn');
      return;
    }
    /* 👑 2026-12-01 회장님 확정(#33534 · #33559) — 상단 👑 은 **관리자 창을 여는 버튼 하나**.
       · 이미 인증된 회장 기기(adm-known, PIN 통과 이력)는 **PIN 을 다시 묻지 않고** 즉시 관리자 모드 ON + 창 열기.
       · PIN(7301)은 아직 인증되지 않은 새 기기에서 로고 2연속 클릭으로 1회만 요구한다. */
    var known = false;
    try { known = !!admKnownDevice(); } catch (e2) { known = false; }
    if (adminMode() || known) {
      if (!adminMode()) setAdminMode(true);
      if (typeof openRoom === 'function') openRoom('admin');
      return;
    }
    if (typeof openPinModal === 'function') {
      openPinModal(function () { setAdminMode(true); if (typeof openRoom === 'function') openRoom('admin'); },
        '👑 관리자 인증 (PIN 4자리)');
    }
  });
(function logoSecret() {
    /* 👑 2026-12-01 회장님 지시(#7301) — 회장 진입은 **로고 2연속 클릭 → PIN 4자리** 하나뿐이다.
       · 셀렉터를 .brand(사이드바 브랜드 상자)·.mark(로고 그림)·.mbar-id(모바일 상호)·[data-asset="logo"] 로 넓혔다.
         예전엔 .mark 만 잡혀 'ChoKo QUANT' 글자를 누르면 아무 반응이 없었다.
       · 1.5초 안에 두 번이면 열린다 — 예전 taps<5 는 다섯 번을 요구해 '2회 클릭'이 통하지 않았다.
       · 이미 ON 이면 PIN 없이 토스트만, OFF 면 곧바로 PIN 창. (다른 관리자 진입로와 같은 규칙) */
    var taps = 0, last = 0;
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var lg = t.closest('.brand, .mark, .mbar-id, [data-asset="logo"]');
      if (!lg) return;
      var now = Date.now();
      if (now - last > 1500) taps = 0;      /* 1.5초 넘게 벌어지면 1회째로 다시 센다 */
      last = now; taps++;
      if (taps < 2) return;
      taps = 0;
      if (typeof curSlot === 'function' && curSlot() !== 'main') {
        hqToast('🎭 보조 캐릭터는 관리자 모드가 열리지 않습니다 — 👑 메인 캐릭터로 복귀하세요', 'warn');
        return;
      }
      /* 이미 인증된 회장 기기는 PIN 을 다시 묻지 않는다(#33534) — 곧바로 관리자 창 */
      var known = false;
      try { known = !!admKnownDevice(); } catch (e3) { known = false; }
      if (adminMode() || known) {
        if (!adminMode()) setAdminMode(true);
        else hqToast('👑 관리자 모드가 이미 ON 입니다', 'ok');
        if (typeof openRoom === 'function') openRoom('admin');
        return;
      }
      if (typeof openPinModal === 'function') {
        openPinModal(function () { setAdminMode(true); }, '👑 관리자 인증 (PIN 4자리)');
      }
    });
  })();
  TRY = null; meTrying = ''; meAccTrying = '';
  _shopPinOn = false;
  try { paintShopViews(); } catch (e) {}
document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    var sum = e.target.closest('[data-shop-sum]');
    if (sum) { e.preventDefault(); shopSumToggle(); return; }
    var bg = e.target.closest('[data-shop-tab]');
    if (bg) { e.preventDefault(); shopViewGo(bg.getAttribute('data-shop-tab'), ''); return; }
    var sb = e.target.closest('[data-shop-pane]');
    if (sb && sb.tagName === 'BUTTON') { e.preventDefault(); shopViewGo(null, sb.getAttribute('data-shop-pane')); return; }
    var sw = e.target.closest('[data-shopwear]');
    if (sw) { e.preventDefault(); var pw = String(sw.getAttribute('data-shopwear')).split(':'); shopWearMe(pw[0], pw[1]); return; }
    var j = e.target.closest('[data-shop-jump]');
    if (j) { e.preventDefault(); shopCatGo(j.getAttribute('data-shop-jump')); }
  });
(function shopCatScout() {
    var body = document.querySelector('#shopModal .hq-body');
    if (!body) return;
    var raf = 0;
    body.addEventListener('scroll', function () {
      if (raf) return;
      raf = requestAnimationFrame(function () {
        raf = 0;
        var top = body.getBoundingClientRect().top + 58, cur = null;
        Array.prototype.forEach.call(document.querySelectorAll('[data-shop-jump]'), function (b) {
          var t = document.getElementById(b.getAttribute('data-shop-jump'));
          if (t && t.getBoundingClientRect().top <= top) cur = b.getAttribute('data-shop-jump');
        });
        if (cur) shopCatMark(cur);
      });
    }, { passive: true });
  })();
(function () {
    var m = document.getElementById('shopModal');
    if (!m) return;
    var body = m.querySelector('.hq-body'), pin = document.getElementById('shopPin');
    /* .hq-body 의 위쪽 안쪽여백만큼 sticky 를 위로 올려, 바가 스크롤창 맨 위에 딱 붙게 한다 */
    if (body && pin) {
      var padT = parseFloat(getComputedStyle(body).paddingTop) || 0;
      pin.style.top = (-padT) + 'px';
    }
    if (body) body.addEventListener('scroll', shopPinQueue, { passive: true });
    window.addEventListener('resize', function () {
      shopPinQueue();
      /* 📱 화면 폭이 바뀌면 상점 상단 요약도 다시 맞춘다(데스크톱=펼침 · 모바일=기본 접힘) */
      try { if (m.classList.contains('open')) shopSumApply(shopSumMobile() ? SHOP_SUM.open : true); } catch (e2) {}
    });
  })();
document.addEventListener('click', function (e) {
    if (e.target.closest('[data-hz-close]') || e.target.id === 'holoZoomM') {
      e.preventDefault(); e.stopPropagation(); holoZoomClose(); return;
    }
    var fz = e.target.closest('[data-fitzoom]');
    if (fz) {
      e.preventDefault(); e.stopPropagation();
      var p = String(fz.getAttribute('data-fitzoom')).split(':');
      var k = p[0], sx = p[1] === 'f' ? 'f' : 'm', o = outfitOf(k);
      holoZoom({ sex: sx, fit: k },
        (o ? (o.em || '') + ' ' + outfitLabel(o, sx) : k) + ' · 전신',
        '상점 👕 의상 8종 — 이 옷을 입은 전신 모습입니다');
      return;
    }
    var sz = e.target.closest('[data-setzoom]');
    if (sz) {
      e.preventDefault(); e.stopPropagation();
      var p2 = String(sz.getAttribute('data-setzoom')).split(':');
      var st = setOf(p2[0]), sx2 = p2[1] === 'f' ? 'f' : 'm';
      if (!st) return;
      holoZoom({ sex: sx2, fit: st.fit, acc: st.accs[0] },
        st.em + ' ' + st.label + ' · 전신',
        '✨ 세트 — ' + st.note);
      return;
    }
    var mz = e.target.closest('[data-mezoom]');
    if (mz) {
      e.preventDefault(); e.stopPropagation();
      var shop = mz.getAttribute('data-mezoom') === 'shop';
      var look = shop ? shopPreviewLook() : meFitLook();
      holoZoom(look, '내 캐릭터 · ' + lookLabel(shopLook(look.fit), look.sex),
        shop && TRY ? '착용 전 미리보기 · 실제로 입은 옷은 바뀌지 않아요' : '🛏️ 지금 착용한 의상과 액세서리');
      return;
    }
  });
document.addEventListener('keydown', function (e) {
    var m = document.getElementById('holoZoomM');
    if (!m || !m.classList.contains('open')) return;
    if (e.key === 'Escape') { e.preventDefault(); holoZoomClose(); return; }
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.getAttribute && e.target.getAttribute('data-mezoom')) {
      e.preventDefault();
      holoZoom(modelAvatar(meModel),
        '내 캐릭터 · ' + lookLabel(shopLook(meModel.fit), meModel.sex === 'f' ? 'f' : 'm'),
        '🛏️ 지금 착용한 의상과 액세서리');
    }
  });
document.addEventListener('click', function (e) {
    var buy = e.target.closest('[data-buy]');
    if (buy) {
      e.preventDefault();
      var k = buy.getAttribute('data-buy');
      if (shopBuy(k)) { TRY = null; meTrying = ''; shopWear(k); afterCustomize(); paintShop(); }
      return;
    }
    var accb = e.target.closest('[data-accbuy]');
    if (accb) {
      e.preventDefault();
      var ak = accb.getAttribute('data-accbuy');
      if (shopAccBuy(ak)) { TRY = null; meAccTrying = ''; meModel.acc = ak; afterCustomize(); paintShop(); }
      return;
    }
    var setb = e.target.closest('[data-setbuy]');
    if (setb) {
      e.preventDefault();
      var sk = setb.getAttribute('data-setbuy'), st = setOf(sk);
      if (shopSetBuy(sk)) {
        TRY = null; meTrying = ''; meAccTrying = '';
        meModel.fit = st.fit; meModel.acc = st.accs[0] || 'none';
        afterCustomize(); paintShop();
        var s2 = seatOf('me'); if (s2) swapFigure(s2);
      }
      return;
    }
    /* 🧪 테스트 도구 — 💰 테스트 자금 +$1,000,000 · 🔓 올오픈 무료 테스트 ON/OFF (#33559 · #33686) */
    var tmoney = e.target.closest('[data-test-money]');
    if (tmoney) {
      e.preventDefault();
      if (!shopIsAdmin()) { hqToast('👑 관리자 모드에서만 테스트 자금을 넣을 수 있습니다', 'warn'); return; }
      SHOP.bonus = Math.round((hqNum(SHOP.bonus) + 1000000) * 100) / 100;
      shopSave();
      try { paintShop(); } catch (e1) {}
      try { paintAdminDash(); } catch (e2) {}
      hqToast('💰 테스트 자금 +$1,000,000 — 현재 잔액 ' + hqUSD(shopBalance()) + ' (이 기기 로컬)', 'ok');
      return;
    }
    var allopen = e.target.closest('[data-allopen]');
    if (allopen) {
      e.preventDefault();
      var canTgl = false;
      try { canTgl = adminMode() || admKnownDevice(); } catch (e3) { canTgl = false; }
      if (!canTgl) { hqToast('👑 회장(개발자) 기기에서만 쓸 수 있습니다', 'warn'); return; }
      setAdminMode(!adminMode());
      try { paintAdminDash(); } catch (e4) {}
      return;
    }
    var bon = e.target.closest('[data-wbonus]');
    if (bon) {
      if (!shopIsAdmin()) return;
      var add = hqNum(bon.getAttribute('data-wbonus'));
      SHOP.bonus = Math.round((hqNum(SHOP.bonus) + add) * 100) / 100;
      shopSave(); paintShop();
      hqToast('관리자 보너스 ' + hqUSD(add) + ' 지급 · 지갑 ' + hqUSD(shopBalance()), 'ok');
      return;
    }
    var wset = e.target.closest('[data-wset]');
    if (wset) {
      if (!shopIsAdmin()) return;
      var box = wset.closest('[data-adm-panel]') || wset.closest('.shop-top') || document;
      var inp = box ? box.querySelector('[data-wset-in]') : null;
      var want = inp ? Number(inp.value) : NaN;
      if (!isFinite(want) || want < 0) { hqToast('조정할 잔액을 숫자로 적어주세요', 'warn'); return; }
      SHOP.bonus = Math.round((want - HQ_BASE - shopPnl() + hqNum(SHOP.spent)
        - hqNum(SHOP.cashAdj) - bank().cash) * 100) / 100;
      shopSave(); if (inp) inp.value = ''; paintShop();
      hqToast('잔액을 ' + hqUSD(shopBalance()) + ' (으)로 조정했습니다', 'ok');
      return;
    }
    var wres = e.target.closest('[data-wreset]');
    if (wres) {
      if (!shopIsAdmin()) return;
      SHOP.bonus = 0; SHOP.spent = 0; SHOP.at = new Date().toISOString();
      SHOP.cashAdj = 0; SHOP.bank = { dep: 0, loan: 0, cash: 0, hist: [] };
      shopSave(); paintShop();
      hqToast('잔액을 기본 ' + hqUSD(HQ_BASE) + ' ± 회의실 활동 수익 기준으로 리셋했습니다', 'ok');
      return;
    }
    var req = e.target.closest('[data-req]');
    if (req) { e.preventDefault(); shopRequest(req.getAttribute('data-req')); return; }
  });
window.addEventListener('storage', function (e) {
    if (!e || e.key !== HQB_KEY) return;
    var o = shopLoad();
    if (o && e && e.key === HQB_KEY) {
      SHOP.spent = hqNum(o.spent); SHOP.bonus = hqNum(o.bonus);
      SHOP.prize = hqNum(o.prize); SHOP.pnlCut = hqNum(o.pnlCut);
      SHOP.cashAdj = hqNum(o.cashAdj);
      if (o.bank && typeof o.bank === 'object') SHOP.bank = o.bank;
      SHOP.owned = (o.owned && typeof o.owned === 'object') ? o.owned : SHOP.owned;
      var f = shopFree();
      Object.keys(f).forEach(function (k) { SHOP.owned[k] = 1; });
    }
    try { paintShop(); } catch (err) {}
  });
  LB_TABLE = 'hq_wallets';
  RACE_MARK = '[대회 초기화]';
  RACE_ROW = '__race__';
  LB = { rows: [], allRows: [], busy: false, at: 0, pushedAt: 0, fails: 0, ready: false, readyDone: false, waiters: [] };
(function () {
    if (typeof window === 'undefined' || typeof window.fetch !== 'function' || window.__ckqLbChairGuard) return;
    window.__ckqLbChairGuard = 1;
    var _f = window.fetch.bind(window);
    var NOOP = function () { return Promise.resolve(new Response(null, { status: 204 })); };
    window.fetch = function (url, opt) {
      try {
        var u = String(url || '');
        if (u.indexOf('/rest/v1/' + LB_TABLE) >= 0) {
          var mth = String((opt && opt.method) || 'GET').toUpperCase();
          if (mth !== 'GET' && mth !== 'HEAD') {
            /* 이름 조건(name=eq.박지훈)으로 지우거나 고치는 요청도 막는다 — 인코딩된 주소까지 확인 */
            var dec = u;
            try { dec = decodeURIComponent(u); } catch (e) {}
            if (/(^|[?&])name=eq\.\s*박지훈(\s*회장)?\s*($|&)/.test(dec)) return NOOP();
            if (opt && typeof opt.body === 'string' && opt.body) {
              var b = JSON.parse(opt.body), arr = Array.isArray(b) ? b : [b];
              var keep = arr.filter(function (r) { return !(r && isChairRow(r)); });
              if (!keep.length) return NOOP();
              var o = {}; for (var k in opt) o[k] = opt[k];
              o.body = JSON.stringify(Array.isArray(b) ? keep : keep[0]);
              opt = o;
            }
          }
        }
      } catch (e) {}
      return _f(url, opt);
    };
  })();
  HQ_STAFF = [
    { name: '초코', balance: 3983, pnl: -6017, outfits: 5, look: 'gf-crown',
      company: '초코 알파 캐피탈', office: 'default', play: '공격·스윙 (RSI2 반등 · MA20 익절)',
      staff: ['추세 애널리스트', '실적·밸류 리서처', '스윙 스카우터', '리스크 가드', '일목균형표 마스터'],
      furn: ['황금 황소 트로피', 'VIP 가죽 소파', '6모니터 트레이딩 데스크'],
      note: '매매 +$268 · 일급 없음(대표 고정) · AI 팀원 −$6,285 (하락장 방어 35%·성과급 구조)',
      /* 63일(2026-08-31~27) 실제 계산값 — 팀원별 누적손익·충성도 (work/sim63/sim_result.json) */
      crew_stats: { analyst:{nm:'추세 애널리스트',pnl:-712.7,loyal:41,lv:1,sal:10,days:63,word:'불만'}, value:{nm:'실적·밸류 리서처',pnl:-857,loyal:42,lv:1,sal:12.5,days:63,word:'불만'}, scout:{nm:'스윙 스카우터',pnl:-1503.7,loyal:38,lv:2,sal:17.5,days:63,word:'이직 희망'}, guard:{nm:'리스크 가드',pnl:-1674.2,loyal:42,lv:1,sal:25,days:63,word:'불만'}, ichimoku:{nm:'일목균형표 마스터',pnl:-1537.2,loyal:41,lv:1,sal:21.25,days:63,word:'불만'} } },
    { name: '수석 고문', balance: 8195, pnl: -1806, outfits: 3, look: 'gm-tux',
      company: '월가 오션 캐피털', office: 'sky', play: '공격·추세 (MA60 눌림 · 20일 돌파)',
      staff: ['모멘텀 트레이더'], furn: ['6모니터 트레이딩 데스크', '황금 황소 트로피'],
      note: '매매 +$70 · AI 팀원 −$1,875 · 스카이 라운지·모멘텀 유지',
      /* 63일(2026-08-31~27) 실제 계산값 — 팀원별 누적손익·충성도 (work/sim63/sim_result.json) */
      crew_stats: { momentum:{nm:'모멘텀 트레이더',pnl:-1875.1,loyal:39,lv:2,sal:22.5,days:63,word:'이직 희망'} } },
    { name: '운영팀장', balance: 6841, pnl: -3406, outfits: 3, look: 'gm-beige',
      company: '그린 오퍼레이션 파트너스', office: 'garage', play: '균형 (MA50 추세 · 3종목 분산)',
      staff: ['실적·밸류 리서처', '리스크 가드'], furn: ['6모니터 트레이딩 데스크', '에스프레소 머신'],
      note: '매매 −$879 · AI 팀원 −$2,526 · 예금 이자 +$246',
      /* 63일(2026-08-31~27) 실제 계산값 — 팀원별 누적손익·충성도 (work/sim63/sim_result.json) */
      crew_stats: { value:{nm:'실적·밸류 리서처',pnl:-855,loyal:40,lv:1,sal:12.5,days:63,word:'불만'}, guard:{nm:'리스크 가드',pnl:-1671.4,loyal:40,lv:1,sal:25,days:63,word:'불만'} } },
    { name: '개발팀장', balance: 8411, pnl: -1961, outfits: 3, look: 'gm-black',
      company: '코드 알파 테크', office: 'garage', play: '균형 (MA50 추세 · 60% 예금)',
      staff: ['추세 애널리스트', '실적·밸류 리서처'], furn: ['6모니터 트레이딩 데스크', '에스프레소 머신'],
      note: '매매 −$395 · AI 팀원 −$1,565 · 예금 이자 +$372',
      /* 63일(2026-08-31~27) 실제 계산값 — 팀원별 누적손익·충성도 (work/sim63/sim_result.json) */
      crew_stats: { analyst:{nm:'추세 애널리스트',pnl:-710.4,loyal:39,lv:1,sal:10,days:63,word:'이직 희망'}, value:{nm:'실적·밸류 리서처',pnl:-855,loyal:40,lv:1,sal:12.5,days:63,word:'불만'} } },
    { name: '디자이너', balance: 13923, pnl: 3923, outfits: 3, look: 'gf-beige',
      company: '', office: 'default', play: '보수 (RSI2 저점 · 6% 익절)',
      staff: [], furn: [],
      note: '매매 +$59 · 일급 +$3,150 · 예금 이자 +$714 (미창업 직원)',
      /* 63일(2026-08-31~27) 실제 계산값 — 팀원별 누적손익·충성도 (work/sim63/sim_result.json) */
      crew_stats: {} },
    { name: 'QA 팀장', balance: 13921, pnl: 3921, outfits: 3, look: 'gf-black',
      company: '', office: 'default', play: '보수·초보 (RSI2 저점 · 4일 만기)',
      staff: [], furn: [],
      note: '매매 −$92 · 일급 +$3,150 · 예금 이자 +$863 (미창업 직원)',
      /* 63일(2026-08-31~27) 실제 계산값 — 팀원별 누적손익·충성도 (work/sim63/sim_result.json) */
      crew_stats: {} }
  ];
  HQ_SIM = {"3":{"qqq":-6.99,"start":"2026-09-01","asOf":"2026-11-30","days":63,"staff":{"QA 팀장":{"nm":"QA 팀장","tier":"사원","bal":11140.31,"pnl":-36.39,"net":11140.31,"assets":0.0,"dep":0.0,"loan":0.0,"comp":"","off":"default","offNm":"오션뷰 대회의실","meet":"","meetNm":"","meetVal":0.0,"crew":[],"furn":[],"cs":{},"real":-36.39,"sal":1575.0,"cnet":0.0,"dint":81.7,"tr":17,"win":35.3,"mdd":-4.55,"play":"보수·초보 (3일 하락 반등 · 4일 만기)","look":"gf-black","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"glass":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":4,"chaB":{"car":0.003,"loan":0.02,"rate":0.0001,"loyal":0},"trophies":["rank1"],"trCount":1,"furnProfit":0.0,"crewLoyalSum":0,"events":0,"bankrupts":0,"curve":[10033.65,9577.22,9580.94,9608.21,9631.67,9649.2,9677.81,9700.84,9731.48,9753.51,9784.82,9804.56,9820.94,9858.51,9871.59,9898.88,9937.0,9959.69,9980.0,9995.87,10025.84,10047.2,10075.29,10098.6,10125.1,10137.72,10170.89,10204.87,10228.44,10249.92,10288.52,10341.86,10313.27,10367.68,10398.32,10437.99,10480.15,10498.07,10533.27,10579.59,10603.62,10656.62,10635.74,10667.79,10698.75,10732.41,10732.99,10761.99,10783.17,10808.37,10844.99,10883.18,10906.37,10921.56,10945.5,10975.1,10978.91,10991.06,11006.67,11043.24,11066.82,11113.72,11140.3],"buys":2,"lastBuys":[{"d":"2026-09-02","what":"보조템 블루라이트 퀀트 안경","amt":160,"cash":3321.61},{"d":"2026-09-02","what":"세트 탑건 파일럿 세트","amt":320,"cash":3001.61}]},"운영팀장":{"nm":"운영팀장","tier":"대표","bal":-467.16,"pnl":-973.41,"net":4582.84,"assets":5050.0,"dep":0.0,"loan":0.0,"comp":"그린 오퍼레이션","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"","meetNm":"","meetVal":0.0,"crew":["실적·밸류 리서처"],"furn":["에스프레소 머신"],"cs":{"value":{"nm":"실적·밸류 리서처","pnl":-489.47,"gross":1828.74,"pay":371.6,"bonus":1946.61,"days":62,"lv":6,"sal":10.0,"loyal":37,"word":"이직 희망","books":["fg"],"items":["cushion"]}},"real":-483.94,"sal":25.0,"cnet":-489.47,"dint":0.0,"tr":10,"win":10.0,"mdd":-59.0,"play":"균형 (MA50 추세 · 분산)","look":"gm-beige","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"atr":1,"fg":1},"items":{"cushion":1},"equity":{"초코":{"pct":10,"cost":500.0}},"eqEarn":0.0,"insPaid":28.75,"insGot":230.0,"maint":0.0,"cha":4,"chaB":{"car":0.003,"loan":0.02,"rate":0.0001,"loyal":0},"trophies":["lv3","pnl1"],"trCount":2,"furnProfit":0.0,"crewLoyalSum":37,"events":6,"bankrupts":0,"curve":[4850.36,4906.29,5279.38,5322.65,5262.36,5165.34,4962.1,5372.49,5233.03,5123.37,5066.69,6141.47,6395.05,7903.88,7805.87,7465.97,7495.63,7687.81,7225.79,7314.99,7449.8,7587.31,8094.82,8747.58,9001.89,8827.63,8204.14,8505.03,8137.05,7986.61,7082.31,7007.6,6362.04,6756.87,6733.82,7080.93,6348.71,6338.15,6936.02,7361.71,7696.78,7344.08,6457.59,6091.76,6280.45,6567.39,5154.23,5320.69,6053.87,5900.01,6763.57,6664.99,6372.69,5729.87,5556.72,5593.56,5064.93,3690.59,4665.43,4212.7,4060.5,4435.37,4582.84],"buys":8,"lastBuys":[{"d":"2026-09-01","what":"보조템 인체공학 메모리폼 방석","amt":170,"cash":1345.98},{"d":"2026-09-02","what":"가구 에스프레소 머신","amt":360,"cash":1031.59},{"d":"2026-09-03","what":"세트 월가 트렌치 세트","amt":400,"cash":1108.82},{"d":"2026-09-18","what":"교본 🛡️ ATR 트레일링 스탑 교본","amt":900,"cash":1161.98},{"d":"2026-09-21","what":"교본 😨 공포·탐욕 역발상 투자","amt":990,"cash":1415.07},{"d":"2026-09-22","what":"지분 초코 10%","amt":500,"cash":1590.09}]},"초코":{"nm":"초코","tier":"대표","bal":1333.02,"pnl":-41.98,"net":3913.02,"assets":2580.0,"dep":0.0,"loan":0.0,"comp":"초코 리서치","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"C","meetNm":"문현 소호 회의실","meetVal":1750.0,"crew":["공시·뉴스 막내"],"furn":[],"cs":{"intern3":{"nm":"공시·뉴스 막내","pnl":0.0,"gross":0.0,"pay":0.0,"bonus":0.0,"days":0,"lv":1,"sal":6.0,"loyal":56,"word":"불만","books":[],"items":[]}},"real":-41.98,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":26,"win":57.7,"mdd":-19.98,"play":"공격·스윙 (RSI2 반등 · MA20 익절)","look":"gf-crown","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"cool":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":1,"chaB":{"car":0.001,"loan":0.0,"rate":2.5e-05,"loyal":0},"trophies":[],"trCount":0,"furnProfit":0.0,"crewLoyalSum":56,"events":3,"bankrupts":0,"curve":[4727.85,4742.03,4699.8,4879.89,4812.08,4788.28,4736.65,4728.98,4734.59,4720.47,4679.63,4699.95,4692.0,4654.85,4640.84,4654.03,4630.87,4674.02,4619.47,4593.44,4573.97,4564.67,4572.87,4582.21,4584.05,4542.36,4517.46,4550.64,4531.8,4467.19,4413.32,4480.86,4479.82,4526.37,4591.4,4618.84,4675.11,4663.47,4681.02,4829.94,4819.92,4890.23,4668.55,4699.4,4674.12,4681.1,4524.57,4566.0,4626.24,4624.59,4662.7,4692.55,4697.66,4647.95,4647.83,4574.99,4515.51,4496.34,4558.41,4548.25,4550.6,4598.89,3913.02],"buys":4,"lastBuys":[{"d":"2026-09-01","what":"창업 초코퀀트","amt":5000.0,"cash":5025.0},{"d":"2026-09-01","what":"보조템 쿨링 패드","amt":320,"cash":1008.56},{"d":"2026-11-30","what":"회의실 문현 소호 회의실","amt":2500,"cash":2163.02},{"d":"2026-11-30","what":"팀원 공시·뉴스 막내","amt":830,"cash":1333.02}]},"디자이너":{"nm":"디자이너","tier":"대표","bal":1022.01,"pnl":-12.99,"net":3132.01,"assets":2110.0,"dep":0.0,"loan":0.0,"comp":"픽셀 하버 스튜디오","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"C","meetNm":"문현 소호 회의실","meetVal":1750.0,"crew":[],"furn":["에스프레소 머신"],"cs":{},"real":-12.99,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":2,"win":50.0,"mdd":-20.23,"play":"보수 (RSI2 저점 · 6% 익절)","look":"gf-beige","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"glass":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":[],"trCount":0,"furnProfit":0.0,"crewLoyalSum":0,"events":3,"bankrupts":0,"curve":[3921.23,3926.14,3743.89,3739.76,3733.35,3735.23,3732.09,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01,3132.01],"buys":6,"lastBuys":[{"d":"2026-09-01","what":"창업 픽셀 하버 스튜디오","amt":5000.0,"cash":5025.0},{"d":"2026-09-01","what":"회의실 문현 소호 회의실","amt":2500,"cash":1724.05},{"d":"2026-09-01","what":"의상 베이지 트렌치코트","amt":360,"cash":1364.05},{"d":"2026-09-01","what":"가구 에스프레소 머신","amt":360,"cash":1004.05},{"d":"2026-09-03","what":"보조템 블루라이트 퀀트 안경","amt":160,"cash":1224.47},{"d":"2026-09-11","what":"세트 블랙타이 갈라 세트","amt":610,"cash":1022.01}]},"수석 고문":{"nm":"수석 고문","tier":"대표","bal":1191.87,"pnl":-73.13,"net":2771.87,"assets":1580.0,"dep":0.0,"loan":0.0,"comp":"월가 오션 캐피털","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"","meetNm":"","meetVal":0.0,"crew":[],"furn":["6모니터 트레이딩 데스크"],"cs":{},"real":-73.13,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":8,"win":25.0,"mdd":-46.39,"play":"공격·추세 (MA60 눌림 · 20일 돌파)","look":"gm-tux","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"ma":1,"volume":1},"items":{"term":1,"watch":1,"kb":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":[],"trCount":0,"furnProfit":8.0,"crewLoyalSum":0,"events":2,"bankrupts":0,"curve":[5024.95,5057.9,5093.1,5044.36,4453.58,4427.61,4424.99,4437.38,4492.94,4484.83,4433.78,4441.51,3936.17,3945.88,3987.13,3997.58,3966.48,3962.03,3969.42,3391.09,3392.28,3393.29,3412.82,3423.52,3449.6,3453.47,3414.81,3403.35,2745.69,2730.34,2741.98,2749.25,2751.1,2753.35,2767.44,2751.56,2767.39,2773.08,2774.7,2774.18,2773.6,2780.65,2786.68,2777.78,2773.61,2786.59,2776.9,2781.42,2784.34,2785.21,2786.81,2786.03,2786.88,2786.18,2783.64,2773.74,2768.4,2770.14,2765.1,2772.22,2772.04,2771.64,2771.87],"buys":9,"lastBuys":[{"d":"2026-09-08","what":"보조템 블룸버그 단말기","amt":540,"cash":1040.58},{"d":"2026-09-18","what":"보조템 스마트워치","amt":290,"cash":1246.18},{"d":"2026-09-18","what":"보조템 기계식 키보드","amt":200,"cash":1046.18},{"d":"2026-09-29","what":"의상 블랙 턱시도","amt":540,"cash":1047.39},{"d":"2026-10-12","what":"세트 블랙타이 갈라 세트","amt":610,"cash":927.63},{"d":"2026-11-30","what":"교본 📈 거래량 돌파 매수법","amt":590,"cash":1191.87}]},"개발팀장":{"nm":"개발팀장","tier":"대표","bal":-6925.68,"pnl":-6584.78,"net":-95.68,"assets":6830.0,"dep":0.0,"loan":0.0,"comp":"코드 알파 테크","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"","meetNm":"","meetVal":0.0,"crew":["추세 애널리스트","실적·밸류 리서처"],"furn":["6모니터 트레이딩 데스크","에스프레소 머신"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":-2952.73,"gross":577.34,"pay":297.28,"bonus":3232.79,"days":62,"lv":7,"sal":8.0,"loyal":25,"word":"이직 희망","books":["ichimoku"],"items":["glass"]},"value":{"nm":"실적·밸류 리서처","pnl":-2961.1,"gross":-1453.49,"pay":271.6,"bonus":1236.01,"days":49,"lv":5,"sal":10.0,"loyal":25,"word":"이직 희망","books":["ma"],"items":["wrist"]}},"real":-670.95,"sal":25.0,"cnet":-5913.83,"dint":9.1,"tr":6,"win":0.0,"mdd":-116.15,"play":"균형 (MA50 추세 · 분산)","look":"gm-black","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"ichimoku":1,"ma":1},"items":{"glass":1,"wrist":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":["lv3","pnl1","pnl5","rank1","lv5","tlv7"],"trCount":6,"furnProfit":8.0,"crewLoyalSum":50,"events":5,"bankrupts":0,"curve":[4852.39,4601.1,5511.02,5447.39,5365.05,5211.67,4899.35,5325.92,5117.03,4894.07,4885.75,5942.53,6530.78,8488.29,9629.88,8788.75,8826.34,9606.08,8438.33,8670.2,9009.91,9379.64,10963.21,11970.79,12547.31,12255.91,10757.46,11407.18,10559.7,10145.92,8010.18,7839.07,6223.78,7635.77,7557.5,8448.58,6436.06,6422.11,7358.39,8435.44,9283.93,8286.45,5841.02,4880.05,5391.56,6204.49,2460.61,2889.19,4267.64,3855.6,6134.78,5877.02,5100.7,3381.99,2913.07,3038.89,1625.14,-2026.35,336.06,-943.9,-1366.6,-461.86,-95.68],"buys":11,"lastBuys":[{"d":"2026-09-02","what":"세트 탑건 파일럿 세트","amt":320,"cash":823.49},{"d":"2026-09-03","what":"가구 에스프레소 머신","amt":360,"cash":1126.53},{"d":"2026-09-04","what":"보조템 발열 손목 팜레스트","amt":145,"cash":1089.62},{"d":"2026-09-11","what":"의상 베이지 트렌치코트","amt":360,"cash":817.64},{"d":"2026-09-18","what":"교본 📘 이평선 정배열 교본","amt":450,"cash":1367.2},{"d":"2026-09-21","what":"팀원 실적·밸류 리서처","amt":1400,"cash":1915.4}]}}},"6":{"qqq":-11.8,"start":"2026-06-02","asOf":"2026-11-30","days":126,"staff":{"QA 팀장":{"nm":"QA 팀장","tier":"사원","bal":12825.36,"pnl":-28.22,"net":12825.36,"assets":0.0,"dep":0.0,"loan":0.0,"comp":"","off":"default","offNm":"오션뷰 대회의실","meet":"","meetNm":"","meetVal":0.0,"crew":[],"furn":[],"cs":{},"real":-28.22,"sal":3150.0,"cnet":0.0,"dint":183.58,"tr":34,"win":38.2,"mdd":-4.38,"play":"보수·초보 (3일 하락 반등 · 4일 만기)","look":"gf-black","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"glass":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":4,"chaB":{"car":0.003,"loan":0.02,"rate":0.0001,"loyal":0},"trophies":["rank1"],"trCount":1,"furnProfit":0.0,"crewLoyalSum":0,"events":0,"bankrupts":0,"curve":[10025.11,9586.32,9622.88,9631.71,9643.64,9684.11,9695.78,9710.53,9736.89,9763.01,9791.86,9813.25,9836.76,9859.08,9895.09,9914.03,9943.13,9972.8,9987.83,10003.54,10034.03,10068.56,10097.3,10131.48,10169.84,10248.69,10260.27,10286.3,10326.45,10381.19,10376.67,10375.58,10402.07,10446.65,10480.29,10460.22,10495.15,10535.57,10558.08,10584.13,10618.59,10651.5,10666.33,10673.19,10688.32,10730.15,10747.83,10806.73,10846.7,10857.7,10890.04,10908.09,10928.31,10954.74,10950.95,10957.34,10985.02,11019.32,11046.38,11076.75,11103.99,11131.76,11179.22,11228.49,11252.21,11253.72,11281.44,11304.73,11321.07,11350.42,11373.14,11404.79,11426.34,11458.77,11477.64,11492.58,11532.34,11543.42,11571.15,11611.53,11633.88,11653.45,11667.82,11698.67,11719.48,11748.18,11771.33,11798.18,11808.76,11843.33,11878.86,11902.2,11923.12,11964.05,12022.22,11984.56,12043.91,12075.5,12117.6,12162.57,12179.38,12216.34,12266.15,12290.07,12347.49,12319.35,12352.55,12384.47,12419.52,12416.3,12445.95,12466.57,12491.84,12530.31,12570.59,12593.54,12607.34,12631.25,12661.7,12662.2,12672.34,12686.53,12724.87,12748.26,12798.49,12825.36],"buys":2,"lastBuys":[{"d":"2026-06-03","what":"보조템 블루라이트 퀀트 안경","amt":160,"cash":3320.95},{"d":"2026-06-03","what":"세트 탑건 파일럿 세트","amt":320,"cash":3000.95}]},"운영팀장":{"nm":"운영팀장","tier":"대표","bal":-768.03,"pnl":4199.13,"net":12371.97,"assets":13140.0,"dep":0.0,"loan":0.0,"comp":"그린 오퍼레이션","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"C","meetNm":"문현 소호 회의실","meetVal":1750.0,"crew":["실적·밸류 리서처","리스크 가드"],"furn":["에스프레소 머신"],"cs":{"value":{"nm":"실적·밸류 리서처","pnl":10653.67,"gross":19348.76,"pay":785.6,"bonus":7909.49,"days":125,"lv":9,"sal":10.0,"loyal":81,"word":"보통","books":["fg"],"items":["cushion"]},"guard":{"nm":"리스크 가드","pnl":-6207.27,"gross":-3922.79,"pay":543.2,"bonus":1741.28,"days":49,"lv":6,"sal":20.0,"loyal":25,"word":"이직 희망","books":["atr"],"items":[]}},"real":-247.27,"sal":25.0,"cnet":4446.4,"dint":34.85,"tr":13,"win":30.8,"mdd":-51.75,"play":"균형 (MA50 추세 · 분산)","look":"gm-beige","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"atr":1,"fg":1},"items":{"cushion":1},"equity":{"초코":{"pct":10,"cost":557.0}},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":4,"chaB":{"car":0.003,"loan":0.02,"rate":0.0001,"loyal":0},"trophies":["lv3","pnl1","tlv7","pnl5","lv5","rank1"],"trCount":6,"furnProfit":0.0,"crewLoyalSum":106,"events":6,"bankrupts":0,"curve":[4788.45,4329.01,4098.75,2829.93,3740.05,3401.3,2816.18,4682.76,4937.3,6653.41,5908.94,5568.52,6839.64,6719.88,5501.79,5350.25,5991.81,5382.3,6802.44,7801.49,7110.58,6297.14,7407.8,6887.74,7009.88,8072.38,8227.55,7665.84,7869.42,7703.82,7186.17,6723.25,6746.42,7427.6,7273.63,6726.15,6407.05,6309.26,6027.56,5440.96,6671.74,6908.48,7847.84,9381.7,8906.04,8787.59,9568.44,9422.67,9236.57,9712.84,10496.95,10407.66,10306.52,9418.74,9307.7,9070.18,9216.14,8891.99,9123.45,9169.61,10093.97,9757.73,9778.03,9366.56,9432.0,10526.5,10631.5,10566.18,10394.4,10020.92,10659.67,10401.52,10167.6,10165.82,11429.42,11881.93,13922.73,15481.46,14824.9,14802.24,15397.92,14533.51,14762.68,15074.81,16003.08,17350.69,18508.35,19659.35,19416.81,18170.99,18851.97,18198.37,17874.86,16066.76,15938.32,14555.37,15837.29,15768.01,16682.22,15049.17,15033.32,15996.53,17103.01,18524.45,17642.16,15491.2,14638.54,15185.52,16067.95,12654.39,13135.36,14368.9,14010.38,16149.41,15941.21,15305.45,13899.85,13515.2,13642.17,12485.68,9485.2,12480.71,11361.61,10991.06,11975.43,12371.97],"buys":10,"lastBuys":[{"d":"2026-06-04","what":"가구 에스프레소 머신","amt":360,"cash":1655.03},{"d":"2026-06-11","what":"교본 🛡️ ATR 트레일링 스탑 교본","amt":900,"cash":1128.72},{"d":"2026-06-15","what":"교본 😨 공포·탐욕 역발상 투자","amt":990,"cash":1075.88},{"d":"2026-07-14","what":"지분 초코 10%","amt":557,"cash":1608.99},{"d":"2026-08-04","what":"회의실 문현 소호 회의실","amt":2500,"cash":1785.47},{"d":"2026-09-21","what":"팀원 리스크 가드","amt":2750,"cash":1707.79}]},"초코":{"nm":"초코","tier":"대표","bal":1827.87,"pnl":1402.87,"net":5357.87,"assets":3530.0,"dep":0.0,"loan":0.0,"comp":"초코 리서치","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"C","meetNm":"문현 소호 회의실","meetVal":1750.0,"crew":["추세 애널리스트"],"furn":["황금 황소 트로피"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":0.0,"gross":0.0,"pay":0.0,"bonus":0.0,"days":0,"lv":1,"sal":8.0,"loyal":58,"word":"불만","books":[],"items":["cool"]}},"real":1402.87,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":54,"win":72.2,"mdd":-16.22,"play":"공격·스윙 (RSI2 반등 · MA20 익절)","look":"gf-crown","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"cool":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":1,"chaB":{"car":0.001,"loan":0.0,"rate":2.5e-05,"loyal":0},"trophies":["lv3","pnl1"],"trCount":2,"furnProfit":6.0,"crewLoyalSum":58,"events":4,"bankrupts":0,"curve":[4704.42,4812.18,4838.45,4905.99,4873.97,4904.81,4962.39,5059.77,5284.54,5276.24,5318.69,5318.9,5315.15,5355.77,5525.56,5393.8,5369.02,5355.07,5327.55,5308.76,5173.38,5194.03,5178.32,5320.01,5269.69,5361.16,5391.46,5504.65,5567.4,5545.15,5656.84,5660.62,5728.32,5900.05,5912.64,5927.92,5929.14,5994.23,5935.42,5989.17,5974.89,5997.54,5960.33,5983.48,5983.76,6029.42,5971.93,6019.37,6031.58,6004.28,6015.87,6085.05,6081.27,6131.98,5932.15,5890.84,5855.9,5776.1,5741.22,5728.29,5701.17,5757.68,5809.73,5916.06,5887.25,5869.67,6090.32,6102.66,6184.58,6144.88,6139.45,6129.09,6104.48,6058.42,6055.63,6030.29,5915.61,5928.71,5977.74,5997.59,6004.34,5958.28,5933.72,5925.26,5968.25,6013.29,6052.88,6108.84,6109.87,6023.4,6077.2,5998.99,5721.92,5817.33,5892.11,5923.97,5902.78,5948.44,5995.03,6081.01,6055.93,6080.27,6287.26,6273.13,6395.01,6093.61,6136.15,6111.57,6109.6,5892.4,5957.01,6058.17,6056.47,6109.62,6146.71,6152.07,6086.02,6084.69,5991.89,5908.53,5870.88,5958.18,5949.32,5955.57,6022.14,5357.87],"buys":5,"lastBuys":[{"d":"2026-06-02","what":"창업 초코퀀트","amt":5000.0,"cash":5025.0},{"d":"2026-06-02","what":"보조템 쿨링 패드","amt":320,"cash":1006.57},{"d":"2026-11-30","what":"회의실 문현 소호 회의실","amt":2500,"cash":3607.87},{"d":"2026-11-30","what":"팀원 추세 애널리스트","amt":1100,"cash":2507.87},{"d":"2026-11-30","what":"가구 황금 황소 트로피","amt":680,"cash":1827.87}]},"개발팀장":{"nm":"개발팀장","tier":"사원","bal":3436.91,"pnl":11.76,"net":4426.91,"assets":990.0,"dep":0.0,"loan":0.0,"comp":"","off":"default","offNm":"오션뷰 대회의실","meet":"","meetNm":"","meetVal":0.0,"crew":[],"furn":[],"cs":{},"real":-223.42,"sal":425.0,"cnet":-10865.16,"dint":24.9,"tr":12,"win":41.7,"mdd":-91.67,"play":"균형 (MA50 추세 · 분산)","look":"gm-black","sec":"","secItem":[],"secUp":[],"adv":["정하린 B"],"advItem":[],"cars":[],"carVal":0.0,"books":{"ichimoku":1,"ma":1},"items":{"glass":1,"wrist":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":4,"chaB":{"car":0.003,"loan":0.02,"rate":0.0001,"loyal":0},"trophies":["lv3","pnl1","tlv7","pnl5","lv5","rank1","tlv10"],"trCount":7,"furnProfit":1.5,"crewLoyalSum":0,"events":11,"bankrupts":1,"curve":[4856.78,4597.4,4355.9,2487.19,3155.49,2667.2,1821.88,4277.79,4333.52,6377.0,5238.9,4688.74,6656.34,6432.66,4226.72,3955.16,4516.78,3568.75,5751.13,7294.06,6088.28,4685.62,5955.74,5143.32,5317.99,7008.08,7248.42,6302.13,7425.52,7180.17,6320.34,5538.63,5578.67,6591.98,6329.93,5391.77,4848.48,4681.87,4197.39,3189.06,5014.08,5370.93,6350.85,8971.96,8166.05,7959.64,9146.02,8894.65,8576.15,9308.78,10479.78,10307.83,10139.85,8615.34,8469.1,8068.22,8331.47,7756.96,8099.63,8193.25,9654.27,9077.39,9115.19,8368.14,8398.81,9941.48,10052.71,9928.99,9640.0,8981.01,9952.54,9542.97,9148.01,9171.69,11097.76,11800.44,16741.55,18043.53,16217.45,16177.22,17900.87,15324.6,15866.76,17057.0,17968.69,21722.19,21375.1,22879.17,22186.33,18529.74,20906.52,18787.25,17769.41,11729.52,11319.09,6627.01,9251.48,9038.76,11348.1,6087.91,6062.89,8880.92,11989.75,14245.04,11465.98,4578.96,1905.46,3280.24,5935.25,4015.0,4027.95,4071.18,4088.86,4103.65,4110.44,4130.85,4155.77,4178.33,4201.97,4215.25,4238.6,4288.75,4343.51,4399.91,4429.28,4426.91],"buys":15,"lastBuys":[{"d":"2026-06-15","what":"가구 6모니터 트레이딩 데스크","amt":540,"cash":1599.22},{"d":"2026-08-04","what":"회의실 문현 소호 회의실","amt":2500,"cash":1945.47},{"d":"2026-09-18","what":"팀원 실적·밸류 리서처","amt":1400,"cash":1247.39},{"d":"2026-09-21","what":"사무실 오션뷰 스카이 라운지","amt":3000,"cash":2575.18},{"d":"2026-09-22","what":"팀원 일목균형표 마스터","amt":2300,"cash":2180.05},{"d":"2026-10-05","what":"고문 정하린","amt":3200,"cash":2573.8}]},"디자이너":{"nm":"디자이너","tier":"대표","bal":1045.78,"pnl":10.78,"net":3155.78,"assets":2110.0,"dep":0.0,"loan":0.0,"comp":"픽셀 하버 스튜디오","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"C","meetNm":"문현 소호 회의실","meetVal":1750.0,"crew":[],"furn":["에스프레소 머신"],"cs":{},"real":10.78,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":2,"win":50.0,"mdd":-19.83,"play":"보수 (RSI2 저점 · 6% 익절)","look":"gf-beige","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"glass":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":[],"trCount":0,"furnProfit":0.0,"crewLoyalSum":0,"events":3,"bankrupts":0,"curve":[3919.02,3936.26,3935.24,3321.82,3319.62,3328.13,3319.45,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78,3155.78],"buys":6,"lastBuys":[{"d":"2026-06-02","what":"창업 픽셀 하버 스튜디오","amt":5000.0,"cash":5025.0},{"d":"2026-06-02","what":"회의실 문현 소호 회의실","amt":2500,"cash":1723.15},{"d":"2026-06-02","what":"의상 베이지 트렌치코트","amt":360,"cash":1363.15},{"d":"2026-06-02","what":"가구 에스프레소 머신","amt":360,"cash":1003.15},{"d":"2026-06-05","what":"세트 블랙타이 갈라 세트","amt":610,"cash":813.58},{"d":"2026-06-11","what":"보조템 블루라이트 퀀트 안경","amt":160,"cash":1045.78}]},"수석 고문":{"nm":"수석 고문","tier":"대표","bal":1415.57,"pnl":-439.43,"net":2405.57,"assets":990.0,"dep":0.0,"loan":0.0,"comp":"월가 오션 캐피털","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"","meetNm":"","meetVal":0.0,"crew":[],"furn":["6모니터 트레이딩 데스크"],"cs":{},"real":-439.43,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":9,"win":11.1,"mdd":-51.04,"play":"공격·추세 (MA60 눌림 · 20일 돌파)","look":"gm-tux","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"ma":1},"items":{"term":1,"watch":1,"kb":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":[],"trCount":0,"furnProfit":8.0,"crewLoyalSum":0,"events":2,"bankrupts":0,"curve":[4789.94,4913.56,4814.96,4110.99,4070.48,3560.95,3523.06,3471.46,3467.01,3473.47,3475.08,2891.23,2859.89,2842.97,2863.44,2857.47,2864.34,2870.63,2867.66,2878.44,2887.64,2921.18,2930.7,2928.37,2901.7,2903.0,2906.28,2908.34,2894.87,2906.1,2899.23,2895.41,2899.59,2896.13,2901.56,2965.68,2981.98,3007.26,2410.44,2407.39,2407.89,2409.65,2411.17,2415.05,2416.6,2422.07,2419.4,2426.64,2414.25,2408.19,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57,2405.57],"buys":8,"lastBuys":[{"d":"2026-06-04","what":"교본 📘 이평선 정배열 교본","amt":450,"cash":1116.23},{"d":"2026-06-05","what":"보조템 블룸버그 단말기","amt":540,"cash":1011.87},{"d":"2026-06-09","what":"보조템 스마트워치","amt":290,"cash":1236.87},{"d":"2026-06-09","what":"보조템 기계식 키보드","amt":200,"cash":1036.87},{"d":"2026-06-17","what":"의상 블랙 턱시도","amt":540,"cash":1036.55},{"d":"2026-07-28","what":"세트 블랙타이 갈라 세트","amt":610,"cash":933.69}]}}},"9":{"qqq":9.4,"start":"2026-03-03","asOf":"2026-11-30","days":189,"staff":{"개발팀장":{"nm":"개발팀장","tier":"대표","bal":35111.93,"pnl":67476.89,"net":68337.84,"assets":33225.91,"dep":0.0,"loan":0.0,"comp":"코드 알파 테크","off":"wall","offNm":"월가 트레이딩 플로어","meet":"B","meetNm":"BIFC 오피스 회의실","meetVal":4200.0,"crew":["추세 애널리스트","실적·밸류 리서처","일목균형표 마스터"],"furn":["6모니터 트레이딩 데스크","에스프레소 머신"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":20573.81,"gross":44608.85,"pay":975.28,"bonus":23059.76,"days":188,"lv":10,"sal":8.0,"loyal":83,"word":"보통","books":["ichimoku"],"items":["glass"]},"value":{"nm":"실적·밸류 리서처","pnl":16304.83,"gross":32814.68,"pay":1059.6,"bonus":15450.25,"days":159,"lv":10,"sal":10.0,"loyal":83,"word":"보통","books":["ma"],"items":["wrist"]},"ichimoku":{"nm":"일목균형표 마스터","pnl":35269.63,"gross":85358.84,"pay":1784.32,"bonus":48304.89,"days":158,"lv":10,"sal":17.0,"loyal":83,"word":"보통","books":[],"items":[]}},"real":-4671.39,"sal":25.0,"cnet":72148.28,"dint":891.78,"tr":20,"win":45.0,"mdd":-50.86,"play":"균형 (MA50 추세 · 분산)","look":"gm-black","sec":"오지현 A","secItem":[],"secUp":[],"adv":["정하린 B"],"advItem":[],"cars":["플래그십 럭셔리 SUV"],"carVal":6695.91,"books":{"ichimoku":1,"ma":1},"items":{"glass":1,"wrist":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":397.72,"cha":11.0,"chaB":{"car":0.009,"loan":0.04,"rate":0.000275,"loyal":0},"trophies":["lv3","pnl1","pnl5","rank1","lv5","tlv7","pnl20","net3","car1","tlv10","net6","dep3","net12"],"trCount":13,"furnProfit":10.0,"crewLoyalSum":249,"events":14,"bankrupts":0,"curve":[4864.06,5405.97,5278.91,4854.77,5383.03,5349.86,5367.23,4917.31,4758.81,5434.45,5588.05,5115.12,4673.88,4208.14,4381.17,3960.74,4046.71,3439.1,2941.54,2746.2,3200.4,3364.36,3377.04,3455.47,3454.74,5509.84,5962.64,6039.78,7032.49,8418.7,10386.09,12110.5,15907.56,15212.83,14370.97,19422.78,18193.24,21927.97,21941.17,19094.48,21536.76,25057.25,25130.86,24541.17,29897.19,37769.67,36953.71,46337.35,44998.65,41411.28,45912.18,49059.61,42983.98,41195.37,39197.43,46976.94,47907.62,49691.64,55917.91,55708.01,59638.58,61664.5,64695.04,67157.82,66505.99,63684.37,42456.81,50477.09,44971.63,36934.25,52629.66,55361.26,70325.63,62491.73,58509.36,70378.4,68878.83,54469.05,52748.93,56388.14,50558.37,62609.17,70945.4,64444.09,56908.79,63931.9,59346.44,60547.01,68808.9,70035.84,65183.77,71082.84,69985.4,65615.15,61883.94,61940.98,67492.01,66473.63,61548.05,58675.2,57730.73,54954.21,49675.51,59406.79,61332.61,66569.57,83282.32,79414.44,78457.41,84192.87,83097.18,81658.75,85493.13,91270.41,90574.52,89772.61,82478.64,81496.39,79548.38,80647.25,78019.21,79756.56,80169.54,86955.66,84162.99,84357.52,81022.43,81559.73,87455.03,88271.06,87829.69,86563.13,83814.52,88159.01,86196.11,84471.25,84476.21,92996.26,95750.33,109624.76,113166.4,109595.06,109293.73,112009.48,107085.72,107938.06,109125.96,109890.17,115423.49,119728.63,122468.08,121274.75,114801.99,116889.98,113522.77,111916.53,101879.43,100232.74,93738.79,97076.27,97236.71,100333.58,93237.87,92945.76,96390.62,100229.66,103321.42,99930.17,91144.27,87605.09,89262.98,92663.02,78256.04,79778.92,83781.0,82341.67,89296.36,88434.82,85826.75,80031.6,78333.21,78321.92,73485.78,61282.71,69310.29,65838.47,64302.09,67376.78,68337.84],"buys":19,"lastBuys":[{"d":"2026-04-24","what":"사무실 오션뷰 스카이 라운지","amt":3000,"cash":3371.53},{"d":"2026-04-24","what":"비서 오지현","amt":2600,"cash":2521.53},{"d":"2026-05-01","what":"고문 정하린","amt":3200,"cash":3236.5},{"d":"2026-05-08","what":"차량 플래그십 럭셔리 SUV","amt":7659,"cash":4341.0},{"d":"2026-05-11","what":"사무실 월가 트레이딩 플로어","amt":7000,"cash":5000.0},{"d":"2026-05-26","what":"회의실 BIFC 오피스 회의실","amt":6000,"cash":1674.83}]},"운영팀장":{"nm":"운영팀장","tier":"대표","bal":6479.08,"pnl":30537.55,"net":32483.85,"assets":26004.77,"dep":0.0,"loan":0.0,"comp":"그린 오퍼레이션","off":"wall","offNm":"월가 트레이딩 플로어","meet":"","meetNm":"","meetVal":0.0,"crew":["실적·밸류 리서처","리스크 가드"],"furn":["에스프레소 머신"],"cs":{"value":{"nm":"실적·밸류 리서처","pnl":33264.74,"gross":49913.61,"pay":1219.1,"bonus":15429.77,"days":188,"lv":10,"sal":10.0,"loyal":83,"word":"보통","books":["fg"],"items":["cushion"]},"guard":{"nm":"리스크 가드","pnl":-1963.93,"gross":9142.86,"pay":1451.2,"bonus":9655.59,"days":116,"lv":10,"sal":20.0,"loyal":39,"word":"이직 희망","books":["atr"],"items":[]}},"real":-763.28,"sal":25.0,"cnet":31300.83,"dint":140.47,"tr":44,"win":36.4,"mdd":-37.51,"play":"균형 (MA50 추세 · 분산)","look":"gm-beige","sec":"정미래 B","secItem":[],"secUp":[],"adv":["정하린 B"],"advItem":[],"cars":["국산 프리미엄 세단"],"carVal":5134.77,"books":{"atr":1,"fg":1},"items":{"cushion":1},"equity":{"초코":{"pct":10,"cost":500.0}},"eqEarn":0.0,"insPaid":207.64,"insGot":232.64,"maint":154.94,"cha":10.0,"chaB":{"car":0.008,"loan":0.04,"rate":0.00025,"loyal":0},"trophies":["lv3","pnl1","pnl5","lv5","tlv7","pnl20","net3","tlv10","car1"],"trCount":9,"furnProfit":1.7,"crewLoyalSum":122,"events":19,"bankrupts":0,"curve":[4837.92,4782.84,4704.01,4463.34,5077.76,5028.36,5060.54,4795.75,4703.95,5031.44,5150.18,4874.22,4852.9,4591.24,5008.57,4958.06,5017.74,4647.31,4325.81,4192.39,4521.84,4619.93,4640.81,4704.22,4703.03,6276.08,6601.76,6660.01,7185.85,7584.73,8809.41,9105.66,9833.21,9705.65,9610.97,10668.0,10425.85,12017.8,12012.12,11372.38,11999.38,12587.7,13357.15,13262.08,14290.07,15663.69,15411.14,17730.85,18225.09,17383.12,18202.31,18470.16,17407.12,17064.89,16626.32,18046.57,18228.06,18712.01,19856.66,19731.53,20430.4,21215.57,22026.38,22159.53,22109.24,21523.73,18066.3,19599.05,18559.99,17294.01,19104.12,19530.17,21840.0,20469.05,19695.87,23890.12,23671.67,20804.85,20534.33,21488.28,20211.24,24496.93,25466.93,23907.05,21931.1,24731.66,23471.56,23786.18,26532.87,26797.2,25535.67,27554.91,27100.43,25887.08,24850.84,24862.52,27210.5,26827.57,25522.5,24688.48,24319.08,23683.42,22278.29,25538.77,26141.45,27937.29,31194.56,30022.1,29781.89,31866.54,31649.04,31231.12,32503.48,33876.68,33666.69,33403.12,31329.62,31027.31,30442.11,30828.22,30053.79,30644.9,30799.83,33267.44,32489.68,32559.19,31587.95,31712.47,34416.22,34644.05,34448.56,34055.95,33202.2,34875.73,34271.22,33743.71,33644.71,36857.61,37863.05,40105.99,41426.09,40364.07,40251.28,40968.58,39226.81,39539.39,40018.92,41165.23,43287.28,45013.1,46031.24,45628.97,43613.22,44512.41,43581.29,43233.81,40115.8,39537.8,37461.43,38805.05,38847.16,40089.92,37787.02,37727.11,38974.77,40446.44,41655.93,40558.57,37728.49,36593.69,37237.48,38455.15,33654.91,34262.78,35902.86,35419.83,38180.3,37856.12,37000.95,35054.47,34471.79,34485.45,32848.77,28765.96,32556.9,31292.84,30753.98,32049.44,32483.85],"buys":15,"lastBuys":[{"d":"2026-06-15","what":"팀원 리스크 가드","amt":2750,"cash":1909.82},{"d":"2026-06-30","what":"비서 정미래","amt":1800,"cash":2624.17},{"d":"2026-08-04","what":"사무실 오션뷰 스카이 라운지","amt":3000,"cash":5383.44},{"d":"2026-08-04","what":"고문 정하린","amt":3200,"cash":3933.44},{"d":"2026-08-13","what":"차량 국산 프리미엄 세단","amt":5874,"cash":6126.0},{"d":"2026-09-21","what":"사무실 월가 트레이딩 플로어","amt":7000,"cash":5000.0}]},"QA 팀장":{"nm":"QA 팀장","tier":"사원","bal":14506.59,"pnl":-25.13,"net":14506.59,"assets":0.0,"dep":0.0,"loan":0.0,"comp":"","off":"default","offNm":"오션뷰 대회의실","meet":"","meetNm":"","meetVal":0.0,"crew":[],"furn":[],"cs":{},"real":-25.13,"sal":4725.0,"cnet":0.0,"dint":300.51,"tr":51,"win":47.1,"mdd":-4.25,"play":"보수·초보 (3일 하락 반등 · 4일 만기)","look":"gf-black","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"glass":1},"equity":{},"eqEarn":0.0,"insPaid":13.8,"insGot":0.0,"maint":0.0,"cha":4,"chaB":{"car":0.003,"loan":0.02,"rate":0.0001,"loyal":0},"trophies":["rank1"],"trCount":1,"furnProfit":0.0,"crewLoyalSum":0,"events":1,"bankrupts":0,"curve":[10007.56,9582.73,9618.68,9640.11,9655.78,9685.46,9711.3,9736.88,9773.2,9793.95,9814.98,9834.63,9860.99,9879.68,9902.49,9934.5,9961.18,9983.14,10010.25,10034.81,10071.67,10086.53,10112.93,10135.73,10097.14,10173.08,10202.7,10249.5,10276.43,10291.83,10311.27,10338.6,10367.86,10391.75,10413.21,10446.18,10503.58,10532.14,10560.57,10585.64,10606.71,10636.3,10663.07,10676.3,10706.89,10759.64,10777.33,10798.65,10835.51,10864.87,10888.61,10946.54,10923.42,10950.26,10996.11,11032.16,11056.95,11095.51,11098.52,11139.42,11162.89,11167.01,11215.39,11242.81,11284.43,11313.12,11346.98,11362.21,11401.16,11380.03,11417.22,11441.3,11469.88,11498.95,11522.45,11547.7,11576.79,11606.92,11578.18,11625.31,11634.09,11657.02,11671.98,11703.14,11738.73,11767.97,11803.49,11843.52,11928.79,11938.98,11965.22,12007.04,12065.92,12057.03,12051.99,12078.76,12126.51,12161.57,12134.4,12170.97,12213.89,12236.07,12262.34,12298.36,12332.57,12345.84,12349.89,12363.54,12408.05,12424.65,12488.88,12531.25,12540.05,12573.59,12590.6,12610.12,12636.82,12628.57,12632.15,12660.3,12696.08,12723.5,12754.74,12782.38,12810.62,12861.53,12914.55,12938.13,12936.06,12964.24,12987.26,13002.34,13032.39,13054.81,13087.5,13108.59,13142.18,13160.17,13173.65,13215.67,13224.72,13252.88,13295.54,13317.54,13336.37,13349.25,13381.0,13401.25,13430.48,13453.4,13480.57,13489.12,13525.11,13562.15,13585.32,13605.71,13648.92,13711.74,13665.54,13729.73,13762.31,13806.87,13854.69,13870.4,13909.06,13962.36,13986.16,14048.13,14012.63,14047.04,14079.94,14116.39,14109.44,14139.78,14159.84,14185.18,14211.76,14254.19,14276.91,14289.14,14312.92,14344.13,14341.42,14349.63,14362.42,14402.58,14425.8,14479.45,14506.59],"buys":2,"lastBuys":[{"d":"2026-03-04","what":"보조템 블루라이트 퀀트 안경","amt":160,"cash":3320.85},{"d":"2026-03-04","what":"세트 탑건 파일럿 세트","amt":320,"cash":3000.85}]},"초코":{"nm":"초코","tier":"대표","bal":1848.44,"pnl":1423.44,"net":5378.44,"assets":3530.0,"dep":0.0,"loan":0.0,"comp":"초코 리서치","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"C","meetNm":"문현 소호 회의실","meetVal":1750.0,"crew":["추세 애널리스트"],"furn":["황금 황소 트로피"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":0.0,"gross":0.0,"pay":0.0,"bonus":0.0,"days":0,"lv":1,"sal":8.0,"loyal":58,"word":"불만","books":[],"items":["cool"]}},"real":1423.44,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":78,"win":69.2,"mdd":-16.18,"play":"공격·스윙 (RSI2 반등 · MA20 익절)","look":"gf-crown","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"cool":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":1,"chaB":{"car":0.001,"loan":0.0,"rate":2.5e-05,"loyal":0},"trophies":["lv3","pnl1"],"trCount":2,"furnProfit":6.0,"crewLoyalSum":58,"events":4,"bankrupts":0,"curve":[4645.71,4750.64,4678.97,4545.33,4705.75,4855.61,4906.56,4853.82,4969.97,5085.46,5065.29,5009.08,5029.88,4992.14,4947.69,4914.47,4949.97,4797.49,4741.99,4648.94,4703.55,4643.83,4648.03,4700.51,4705.95,4720.35,4727.45,4708.59,4745.99,4755.65,4731.36,4784.69,4786.49,4776.35,4757.51,4783.37,4798.12,4810.15,4763.07,4785.59,4728.75,4863.06,4804.75,4746.41,5047.64,5057.02,5040.5,4966.99,4947.18,4993.75,4983.4,5012.05,5003.96,5103.6,5071.27,5067.79,5115.48,5113.08,5087.02,5060.44,5052.7,4984.57,5024.6,5005.13,5065.35,5127.79,5165.96,5154.25,5203.87,5134.58,5185.62,5254.87,5262.6,5266.03,5262.29,5280.7,5314.06,5442.54,5324.84,5312.1,5293.97,5270.24,5261.9,5160.48,5181.88,5167.98,5295.8,5252.12,5335.36,5363.51,5462.65,5520.66,5512.0,5640.04,5659.36,5730.73,5942.34,5944.78,5950.56,5958.95,6029.67,5968.85,6031.21,6006.96,6026.83,5994.92,6010.91,6008.25,6061.44,6008.61,6045.54,6056.89,6031.59,6036.17,6105.62,6101.81,6152.76,5952.25,5910.86,5875.74,5795.53,5760.44,5747.41,5720.16,5776.86,5829.22,5935.97,5907.03,5889.43,6110.84,6123.21,6205.42,6165.56,6160.14,6149.63,6124.93,6078.71,6075.93,6050.52,5935.31,5948.47,5997.74,6017.67,6024.38,5978.27,5953.6,5945.13,5988.36,6033.66,6073.39,6129.7,6130.84,6043.95,6098.01,6019.43,5741.05,5836.88,5911.97,5943.92,5922.66,5968.53,6015.3,6101.63,6076.46,6100.89,6308.68,6294.5,6416.83,6114.09,6156.83,6132.17,6130.16,5911.97,5976.88,6078.55,6076.85,6130.21,6167.42,6172.78,6106.49,6105.14,6012.04,5928.33,5890.44,5978.13,5969.29,5975.58,6042.41,5378.44],"buys":5,"lastBuys":[{"d":"2026-03-03","what":"창업 초코퀀트","amt":5000.0,"cash":5025.0},{"d":"2026-03-03","what":"보조템 쿨링 패드","amt":320,"cash":1005.81},{"d":"2026-11-30","what":"회의실 문현 소호 회의실","amt":2500,"cash":3628.44},{"d":"2026-11-30","what":"팀원 추세 애널리스트","amt":1100,"cash":2528.44},{"d":"2026-11-30","what":"가구 황금 황소 트로피","amt":680,"cash":1848.44}]},"디자이너":{"nm":"디자이너","tier":"대표","bal":987.26,"pnl":-47.74,"net":3097.26,"assets":2110.0,"dep":0.0,"loan":0.0,"comp":"픽셀 하버 스튜디오","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"C","meetNm":"문현 소호 회의실","meetVal":1750.0,"crew":[],"furn":["에스프레소 머신"],"cs":{},"real":-47.74,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":2,"win":0.0,"mdd":-21.07,"play":"보수 (RSI2 저점 · 6% 익절)","look":"gf-beige","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"glass":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":[],"trCount":0,"furnProfit":0.0,"crewLoyalSum":0,"events":3,"bankrupts":0,"curve":[3904.17,3923.89,3906.01,3716.71,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26,3097.26],"buys":6,"lastBuys":[{"d":"2026-03-03","what":"창업 픽셀 하버 스튜디오","amt":5000.0,"cash":5025.0},{"d":"2026-03-03","what":"회의실 문현 소호 회의실","amt":2500,"cash":1724.83},{"d":"2026-03-03","what":"의상 베이지 트렌치코트","amt":360,"cash":1364.83},{"d":"2026-03-03","what":"가구 에스프레소 머신","amt":360,"cash":1004.83},{"d":"2026-03-06","what":"보조템 블루라이트 퀀트 안경","amt":160,"cash":1224.12},{"d":"2026-03-09","what":"세트 블랙타이 갈라 세트","amt":610,"cash":987.26}]},"수석 고문":{"nm":"수석 고문","tier":"대표","bal":1203.43,"pnl":-61.57,"net":2783.43,"assets":1580.0,"dep":0.0,"loan":0.0,"comp":"월가 오션 캐피털","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"","meetNm":"","meetVal":0.0,"crew":[],"furn":["6모니터 트레이딩 데스크"],"cs":{},"real":-61.57,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":32,"win":37.5,"mdd":-45.67,"play":"공격·추세 (MA60 눌림 · 20일 돌파)","look":"gm-tux","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"ma":1,"volume":1},"items":{"term":1,"watch":1,"kb":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":[],"trCount":0,"furnProfit":8.0,"crewLoyalSum":0,"events":2,"bankrupts":0,"curve":[4966.06,5006.89,4770.2,4804.54,4265.31,3735.1,3755.96,3779.09,3803.22,3792.41,3796.67,3253.78,3289.38,3320.8,3322.8,2743.34,2720.42,2730.58,2729.68,2724.74,2724.05,2730.93,2737.46,2735.91,2741.81,2756.68,2768.21,2770.95,2782.6,2776.9,2781.6,2785.75,2785.88,2782.54,2791.8,2810.2,2812.01,2846.77,2840.86,2818.84,2825.42,2842.33,2841.93,2839.39,2849.42,2862.49,2850.24,2858.9,2861.2,2853.37,2860.5,2864.76,2848.17,2841.97,2849.83,2874.23,2872.85,2881.75,2873.84,2875.37,2874.34,2870.9,2860.46,2861.87,2882.83,2883.66,2859.88,2865.36,2844.26,2847.64,2868.02,2868.13,2874.29,2868.49,2871.27,2878.33,2885.19,2886.44,2891.66,2895.5,2904.09,2910.49,2908.24,2909.23,2932.35,2933.54,2927.89,2909.55,2908.07,2899.51,2883.92,2909.48,2871.68,2854.7,2846.25,2838.86,2827.04,2823.08,2814.3,2821.04,2813.73,2796.54,2794.78,2795.06,2796.09,2796.97,2799.21,2800.11,2803.28,2801.73,2805.92,2798.75,2795.24,2795.5,2791.93,2790.62,2792.28,2803.79,2810.38,2811.19,2810.94,2810.66,2813.27,2811.86,2807.85,2805.47,2797.39,2806.53,2804.91,2804.55,2799.3,2797.86,2798.16,2797.25,2799.6,2800.66,2794.68,2801.31,2800.64,2800.94,2808.48,2811.09,2805.13,2803.29,2802.93,2795.93,2797.86,2799.69,2808.05,2807.06,2815.18,2813.55,2801.96,2796.18,2780.06,2773.71,2782.28,2782.21,2784.1,2781.53,2787.55,2783.52,2783.89,2784.31,2785.35,2785.02,2784.64,2789.15,2793.01,2787.32,2784.65,2792.95,2786.76,2789.64,2791.51,2792.07,2793.09,2792.59,2793.14,2792.69,2791.06,2785.38,2779.81,2781.63,2776.38,2783.79,2783.6,2783.19,2783.43],"buys":9,"lastBuys":[{"d":"2026-03-09","what":"보조템 블룸버그 단말기","amt":540,"cash":1030.52},{"d":"2026-03-10","what":"보조템 스마트워치","amt":290,"cash":1284.85},{"d":"2026-03-10","what":"보조템 기계식 키보드","amt":200,"cash":1084.85},{"d":"2026-03-18","what":"의상 블랙 턱시도","amt":540,"cash":990.92},{"d":"2026-03-24","what":"세트 블랙타이 갈라 세트","amt":610,"cash":960.32},{"d":"2026-11-30","what":"교본 📈 거래량 돌파 매수법","amt":590,"cash":1203.43}]}}},"12":{"qqq":6.28,"start":"2025-11-28","asOf":"2026-11-30","days":252,"staff":{"초코":{"nm":"초코","tier":"대표","bal":188772.86,"pnl":369547.79,"net":291323.76,"assets":102550.9,"dep":0.0,"loan":0.0,"comp":"초코 리서치","off":"salon","offNm":"프라이빗 스위스 살롱","meet":"SS","meetNm":"광안리 오션 펜트하우스 이사회실","meetVal":35000.0,"crew":["추세 애널리스트","공시·뉴스 막내","실적·밸류 리서처","스윙 스카우터","리스크 가드","일목균형표 마스터"],"furn":["황금 황소 트로피","VIP 가죽 소파"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":56367.0,"gross":86904.26,"pay":1335.28,"bonus":29201.98,"days":251,"lv":10,"sal":8.0,"loyal":92,"word":"충성","books":["vcp"],"items":["cool"]},"intern3":{"nm":"공시·뉴스 막내","pnl":17481.62,"gross":26849.9,"pay":852.66,"bonus":8515.62,"days":216,"lv":9,"sal":6.0,"loyal":92,"word":"충성","books":[],"items":[]},"value":{"nm":"실적·밸류 리서처","pnl":29912.31,"gross":45570.43,"pay":1059.6,"bonus":14598.52,"days":159,"lv":10,"sal":10.0,"loyal":92,"word":"충성","books":[],"items":[]},"scout":{"nm":"스윙 스카우터","pnl":163601.3,"gross":249610.4,"pay":1335.04,"bonus":84674.06,"days":146,"lv":10,"sal":14.0,"loyal":92,"word":"충성","books":[],"items":[]},"guard":{"nm":"리스크 가드","pnl":3398.69,"gross":23068.65,"pay":1831.2,"bonus":17838.76,"days":141,"lv":10,"sal":20.0,"loyal":92,"word":"충성","books":[],"items":[]},"ichimoku":{"nm":"일목균형표 마스터","pnl":70943.16,"gross":112192.11,"pay":1556.52,"bonus":39692.43,"days":141,"lv":10,"sal":17.0,"loyal":92,"word":"충성","books":[],"items":[]}},"real":27843.75,"sal":25.0,"cnet":341704.04,"dint":0.0,"tr":102,"win":67.6,"mdd":-55.04,"play":"공격·스윙 (RSI2 반등 · MA20 익절)","look":"gf-crown","sec":"레이나 S","secItem":[],"secUp":[],"adv":["최유진 S"],"advItem":[],"cars":["전기 퍼포먼스 GT"],"carVal":8442.9,"books":{"vcp":1},"items":{"cool":1},"equity":{"운영팀장":{"pct":25,"cost":5361.0},"개발팀장":{"pct":51,"cost":48339.0}},"eqEarn":45973.17,"insPaid":0.0,"insGot":0.0,"maint":465.1,"cha":26.0,"chaB":{"car":0.021,"loan":0.1,"rate":0.00065,"loyal":1},"trophies":["pnl1","lv3","rank1","tlv7","pnl5","lv5","pnl20","net3","tlv10","net6","car1","net12","ma1","office"],"trCount":14,"furnProfit":13.4,"crewLoyalSum":552,"events":24,"bankrupts":0,"curve":[4708.75,4600.7,5221.84,5419.66,5394.06,5647.61,5548.88,5657.24,5824.82,5610.06,4836.11,4728.56,4795.07,4297.88,5014.23,5735.27,5942.57,6421.0,6614.07,6607.66,6373.48,6227.26,5933.61,5914.58,6528.7,7123.12,7137.26,6853.99,7576.6,7691.61,7672.17,7096.66,7348.6,7306.07,6518.07,7722.82,8454.81,8773.23,9213.77,10291.1,9728.12,9248.61,8250.44,9195.64,8353.99,7366.62,6553.81,7978.48,8647.01,8291.44,8480.07,7341.13,7474.64,7410.57,7907.11,7677.7,8267.05,7546.86,8256.16,9901.16,9190.15,9225.02,9224.93,8432.48,9677.79,9436.44,8481.61,9596.92,9685.81,9719.73,8647.89,8277.27,9079.26,9419.35,8509.39,8302.68,7313.91,7560.0,7184.59,7321.69,6062.68,5031.77,4627.25,5526.66,5851.74,5877.47,6033.3,6032.49,9658.09,10707.43,10842.39,12245.28,14634.19,17480.65,18360.34,20304.88,19770.13,19111.37,22208.26,21365.8,25412.66,25227.36,23564.55,24486.29,26892.89,28554.19,27666.18,35970.61,41760.39,41170.06,52485.43,54580.7,51410.25,55656.21,63347.44,55956.86,54365.51,51206.22,66242.31,69225.56,73220.41,91047.42,90249.67,97557.22,100634.55,98595.98,103278.25,102960.62,100859.3,73446.98,90294.59,83764.82,72166.88,101657.27,108327.37,142856.78,131329.57,125110.78,153157.11,151959.78,134812.79,129842.97,139039.05,129858.96,158287.14,169902.08,157711.47,146936.5,163254.27,158993.95,160026.02,181026.85,185366.51,180935.89,195663.75,194527.41,191707.45,186368.26,189029.71,208388.11,206370.6,198876.79,194821.44,195620.17,190257.24,183890.2,206300.24,211296.74,222994.24,214712.16,209091.95,209987.93,223036.76,222203.22,220882.36,229252.75,243758.65,245758.56,245438.84,236272.42,227406.15,223068.86,225218.98,219964.27,224047.53,225042.74,241264.14,239483.38,241472.35,240678.14,241720.77,255684.51,266245.81,266777.87,268891.84,263477.82,274024.04,271361.46,268220.15,266876.63,288079.8,295032.43,309653.62,289753.99,286697.49,288075.55,294548.24,285541.23,287265.12,290469.22,296811.12,312022.87,325252.17,334037.82,333192.43,320189.53,329774.76,321612.11,305435.13,297455.67,301204.05,291381.59,300155.1,303153.78,313025.77,305452.08,304970.89,314742.52,334943.22,342068.21,342614.2,312422.66,309371.7,312807.43,320412.01,286372.88,293769.27,309080.09,307045.9,326911.14,327377.79,323699.9,311693.88,309360.47,306807.81,295463.71,273350.12,296808.32,290114.13,288626.73,299290.37,291323.76],"buys":25,"lastBuys":[{"d":"2026-06-11","what":"사무실 사이버 퀀트 커맨드","amt":14000,"cash":11342.58},{"d":"2026-06-30","what":"회의실 LCT 오션 이사회실","amt":26000,"cash":17795.11},{"d":"2026-08-04","what":"지분 개발팀장 51%","amt":48339,"cash":17325.33},{"d":"2026-09-21","what":"사무실 프라이빗 스위스 살롱","amt":28000,"cash":22731.86},{"d":"2026-09-22","what":"비서 레이나","amt":30700,"cash":20453.92},{"d":"2026-11-30","what":"회의실 광안리 오션 펜트하우스 이사회실","amt":50000,"cash":188772.86}]},"운영팀장":{"nm":"운영팀장","tier":"대표","bal":53002.24,"pnl":37331.28,"net":83207.01,"assets":30204.77,"dep":0.0,"loan":0.0,"comp":"그린 오퍼레이션","off":"wall","offNm":"월가 트레이딩 플로어","meet":"B","meetNm":"BIFC 오피스 회의실","meetVal":4200.0,"crew":["실적·밸류 리서처","리스크 가드"],"furn":["에스프레소 머신"],"cs":{"value":{"nm":"실적·밸류 리서처","pnl":39391.45,"gross":60630.35,"pay":1669.1,"bonus":19569.8,"days":251,"lv":10,"sal":10.0,"loyal":83,"word":"보통","books":["fg"],"items":["cushion"]},"guard":{"nm":"리스크 가드","pnl":-185.92,"gross":11929.79,"pay":1491.2,"bonus":10624.51,"days":118,"lv":10,"sal":20.0,"loyal":57,"word":"불만","books":["atr"],"items":[]}},"real":-1874.28,"sal":25.0,"cnet":39205.56,"dint":458.68,"tr":43,"win":46.5,"mdd":-31.0,"play":"균형 (MA50 추세 · 분산)","look":"gm-beige","sec":"정미래 B","secItem":[],"secUp":[],"adv":["정하린 B"],"advItem":[],"cars":["국산 프리미엄 세단"],"carVal":5134.77,"books":{"atr":1,"fg":1},"items":{"cushion":1},"equity":{"초코":{"pct":10,"cost":990.0}},"eqEarn":44646.22,"insPaid":710.48,"insGot":2083.33,"maint":247.79,"cha":10.0,"chaB":{"car":0.008,"loan":0.04,"rate":0.00025,"loyal":0},"trophies":["pnl1","lv3","tlv7","pnl5","lv5","net3","pnl20","car1","tlv10","net6","dep3"],"trCount":11,"furnProfit":1.7,"crewLoyalSum":140,"events":22,"bankrupts":0,"curve":[4862.12,4342.57,4653.51,5048.06,5002.62,5174.97,5188.71,5212.87,5393.06,5311.29,4736.4,4633.82,4676.25,4342.52,5057.12,5617.1,5766.75,5962.86,6094.43,6090.53,5925.94,5841.75,5668.94,5634.63,6269.95,6719.29,6756.75,6556.27,7053.0,7076.47,7010.84,6626.25,6800.22,6750.62,6274.57,6967.64,7316.77,7464.04,7945.64,8470.4,8658.67,8420.04,7884.04,8298.53,7932.54,7435.66,7066.87,7806.48,8030.31,7889.43,8014.69,7481.1,7556.78,7509.3,7770.34,7669.14,7975.79,7673.56,8310.76,8218.5,7850.51,7793.29,7823.46,7476.57,8060.58,7929.97,7474.73,7987.0,7989.57,7976.85,7473.67,7302.36,7716.19,7896.95,7494.95,7547.18,7108.8,7254.8,7102.91,7191.72,6623.31,6157.8,5974.86,6439.83,6607.31,6619.73,6699.54,6698.21,8807.2,9218.18,9322.88,10102.73,11297.93,12262.39,12726.74,13705.02,13652.31,13561.04,14776.75,14564.49,16191.54,16278.83,15635.08,16360.23,17152.85,18042.9,17846.06,19351.74,21444.04,21378.9,23203.39,23964.86,23220.97,24599.33,25291.47,24445.67,24484.93,24114.55,26252.16,26874.41,27973.68,29869.13,29951.65,31213.11,32430.1,33234.57,34055.64,34639.36,34381.63,30054.76,31797.84,30809.9,29687.72,33070.79,34166.66,38238.5,32904.58,32397.71,37297.52,37319.18,34270.8,34126.16,35876.48,34954.59,40155.84,40803.01,38842.84,37078.73,39955.09,38639.38,38874.09,42708.88,43037.09,42048.94,45279.0,45283.82,44286.73,43530.23,43660.12,45760.99,45552.21,44279.46,43653.27,43343.31,42891.54,41473.36,45636.93,46058.23,48505.48,55166.73,54077.79,54139.86,57381.02,57769.0,57620.96,58940.02,62410.3,62195.0,61954.4,60003.6,60116.62,59651.2,60722.47,60024.43,60802.09,61473.39,64788.61,64057.13,64370.83,63281.07,63217.63,66706.97,66673.83,66358.02,66091.18,65346.44,67476.05,67525.88,67055.84,67214.25,70775.52,72147.19,76780.39,78625.07,78078.49,78741.12,79704.57,78274.26,79043.67,80190.39,81115.47,83583.72,85648.51,87113.35,86616.58,84560.44,86218.17,85079.35,84826.67,81331.0,80992.0,78831.57,80563.99,80946.24,82393.71,80187.78,80356.31,83760.18,85381.32,86831.33,86086.92,83479.13,82476.48,83388.28,85075.19,80539.97,81894.7,83840.86,83712.02,86841.62,86787.43,86272.45,84501.99,84072.54,84348.42,82774.83,78735.76,82228.34,81316.37,81018.35,82526.81,83207.01],"buys":16,"lastBuys":[{"d":"2026-06-15","what":"사무실 오션뷰 스카이 라운지","amt":3000,"cash":3822.15},{"d":"2026-06-15","what":"비서 정미래","amt":1800,"cash":3772.15},{"d":"2026-06-16","what":"차량 국산 프리미엄 세단","amt":5874,"cash":6126.0},{"d":"2026-06-16","what":"고문 정하린","amt":3200,"cash":2926.0},{"d":"2026-06-30","what":"사무실 월가 트레이딩 플로어","amt":7000,"cash":5000.0},{"d":"2026-09-21","what":"회의실 BIFC 오피스 회의실","amt":6000,"cash":3348.66}]},"개발팀장":{"nm":"개발팀장","tier":"대표","bal":46786.75,"pnl":79042.4,"net":80005.58,"assets":33218.83,"dep":0.0,"loan":0.0,"comp":"코드 알파 테크","off":"wall","offNm":"월가 트레이딩 플로어","meet":"B","meetNm":"BIFC 오피스 회의실","meetVal":4200.0,"crew":["추세 애널리스트","실적·밸류 리서처","일목균형표 마스터"],"furn":["에스프레소 머신","6모니터 트레이딩 데스크"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":27477.82,"gross":57483.84,"pay":1335.28,"bonus":28670.74,"days":251,"lv":10,"sal":8.0,"loyal":83,"word":"보통","books":["ichimoku"],"items":["glass"]},"value":{"nm":"실적·밸류 리서처","pnl":17620.15,"gross":34564.99,"pay":1069.6,"bonus":15875.24,"days":160,"lv":10,"sal":10.0,"loyal":83,"word":"보통","books":["ma"],"items":["wrist"]},"ichimoku":{"nm":"일목균형표 마스터","pnl":38373.08,"gross":89547.63,"pay":1801.32,"bonus":49373.23,"days":159,"lv":10,"sal":17.0,"loyal":83,"word":"보통","books":[],"items":[]}},"real":-4428.63,"sal":25.0,"cnet":83471.03,"dint":996.53,"tr":27,"win":44.4,"mdd":-48.42,"play":"균형 (MA50 추세 · 분산)","look":"gm-black","sec":"오지현 A","secItem":[],"secUp":[],"adv":["정하린 B"],"advItem":[],"cars":["플래그십 럭셔리 SUV"],"carVal":6688.83,"books":{"ichimoku":1,"ma":1},"items":{"glass":1,"wrist":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":401.2,"cha":12.0,"chaB":{"car":0.01,"loan":0.05,"rate":0.0003,"loyal":0},"trophies":["pnl1","lv3","tlv7","lv5","pnl5","rank1","pnl20","net3","car1","tlv10","net6","dep3","net12"],"trCount":13,"furnProfit":10.0,"crewLoyalSum":249,"events":14,"bankrupts":0,"curve":[4872.3,4413.94,4896.37,4692.91,4644.72,4879.42,4907.66,4969.76,5225.58,5102.39,4290.91,4179.21,4243.22,3753.64,4514.74,5253.8,5655.77,5953.34,6159.42,6150.17,5860.18,5718.45,5414.58,5324.86,5848.05,6480.06,6566.88,6195.98,6900.3,6964.84,6860.94,6223.41,6646.88,6639.17,5785.57,6878.66,7429.43,7663.29,7994.45,8728.07,9063.69,8683.36,7771.73,8604.02,7839.51,6880.39,6246.74,7374.58,7758.69,7535.04,7702.26,6779.31,6897.8,6849.72,7234.24,7051.6,7520.02,6967.84,7515.91,8768.02,8197.61,8049.17,8324.36,7760.16,8613.2,8425.16,7684.24,8422.76,8408.45,8408.96,7575.59,7289.38,7924.59,8171.93,7466.28,7337.93,6598.67,6829.15,6597.97,6727.48,5768.25,4982.93,4675.18,5352.37,5597.88,5618.39,5736.69,5737.25,8692.66,9330.75,9500.11,10612.77,13540.68,17853.32,19289.68,20979.89,20225.11,19280.54,25411.67,23956.99,27746.85,27748.89,24424.22,26722.66,30633.95,33685.98,33013.98,38169.65,46938.58,45962.8,54076.56,55568.95,51757.79,55315.91,58260.09,51801.66,49884.79,47862.67,56166.96,57128.38,59012.29,68059.99,67837.53,71679.35,73517.79,76706.78,79070.62,78487.78,75467.46,53441.48,61764.66,56005.62,47797.96,63874.79,66971.58,82305.98,74254.3,70295.72,82151.92,80710.42,66317.54,64640.33,68118.57,62224.52,74374.86,83120.78,76444.12,68587.02,75836.72,71221.43,72253.4,80637.08,81756.26,76856.79,82973.74,81582.45,77073.06,73379.28,73335.44,79030.41,78257.25,73310.22,70425.43,69408.06,66404.42,61076.27,70816.97,72748.5,78030.45,94783.14,90888.08,89990.87,96011.46,94942.61,93472.39,97032.78,102838.94,102128.15,101247.04,93958.24,92979.15,91008.69,92123.5,89510.53,91261.77,91593.59,98363.27,95448.75,95615.48,92060.71,92092.31,98157.62,98881.06,98330.46,97012.84,94258.78,98656.74,96835.6,95039.93,94970.57,103465.24,106475.88,120246.17,124195.25,120419.39,121101.78,122758.14,117004.03,117902.55,119826.6,121278.07,126221.96,130120.73,131797.47,130606.87,124606.95,128054.75,124152.72,122599.61,113167.47,112265.17,105404.16,109082.65,109112.66,112004.88,104527.35,104317.57,107513.61,110840.75,113710.9,110359.5,101585.28,98059.71,99865.66,103796.94,89973.06,91297.46,95184.67,94106.35,100926.86,100024.19,97863.18,92185.06,90379.64,90703.59,85648.4,73669.12,80996.18,77259.35,75889.36,78795.48,80005.58],"buys":19,"lastBuys":[{"d":"2026-04-17","what":"사무실 오션뷰 스카이 라운지","amt":3000,"cash":3671.24},{"d":"2026-04-17","what":"비서 오지현","amt":2600,"cash":2821.24},{"d":"2026-04-24","what":"고문 정하린","amt":3200,"cash":3733.96},{"d":"2026-05-01","what":"차량 플래그십 럭셔리 SUV","amt":7651,"cash":4349.0},{"d":"2026-05-08","what":"사무실 월가 트레이딩 플로어","amt":7000,"cash":5577.62},{"d":"2026-05-13","what":"회의실 BIFC 오피스 회의실","amt":6000,"cash":2551.94}]},"QA 팀장":{"nm":"QA 팀장","tier":"사원","bal":16112.0,"pnl":-111.18,"net":16112.0,"assets":0.0,"dep":0.0,"loan":0.0,"comp":"","off":"default","offNm":"오션뷰 대회의실","meet":"","meetNm":"","meetVal":0.0,"crew":[],"furn":[],"cs":{},"real":-111.18,"sal":6300.0,"cnet":0.0,"dint":432.6,"tr":66,"win":45.5,"mdd":-4.47,"play":"보수·초보 (3일 하락 반등 · 4일 만기)","look":"gf-black","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"glass":1},"equity":{},"eqEarn":0.0,"insPaid":29.41,"insGot":0.0,"maint":0.0,"cha":4,"chaB":{"car":0.003,"loan":0.02,"rate":0.0001,"loyal":0},"trophies":["rank1"],"trCount":1,"furnProfit":0.0,"crewLoyalSum":0,"events":3,"bankrupts":0,"curve":[10025.0,9576.89,9604.57,9629.0,9652.99,9676.42,9698.97,9714.6,9729.22,9760.07,9762.4,9793.48,9825.17,9830.29,9859.74,9892.46,9924.38,9953.22,9982.99,10019.18,10022.29,10040.15,10058.19,10099.33,10134.37,10160.73,10171.4,10208.97,10227.0,10265.47,10286.74,10318.3,10350.56,10401.22,10413.24,10435.09,10477.43,10494.79,10530.22,10563.22,10587.23,10618.9,10656.2,10682.78,10758.46,10785.81,10802.25,10872.77,10902.63,10915.43,10923.35,10955.99,10996.43,11029.19,11063.39,11078.31,11114.89,11112.84,11140.51,11176.67,11210.22,11216.71,11265.57,11232.07,11302.14,11282.38,11298.84,11313.96,11347.51,11380.0,11397.04,11421.59,11458.51,11478.82,11488.62,11509.25,11508.59,11531.26,11549.81,11575.97,11608.48,11629.83,11673.97,11699.91,11729.15,11755.87,11778.29,11796.1,11809.2,11841.7,11855.25,11887.32,11899.95,11918.68,11946.41,11976.38,12000.1,12020.99,12055.51,12093.69,12113.23,12142.26,12167.38,12187.95,12218.21,12242.06,12254.64,12286.05,12349.97,12366.61,12387.41,12426.04,12456.08,12479.71,12542.53,12512.51,12539.72,12588.66,12626.36,12651.16,12691.69,12691.56,12734.76,12758.03,12759.19,12810.93,12838.71,12882.74,12911.97,12947.17,12961.12,13002.1,12974.7,13013.67,13038.31,13066.95,13096.02,13120.16,13145.84,13174.94,13204.95,13179.9,13226.05,13236.18,13259.64,13275.63,13306.77,13342.06,13371.42,13406.66,13446.26,13528.72,13539.96,13566.5,13607.89,13665.67,13658.52,13654.95,13682.0,13729.37,13764.46,13738.91,13776.13,13819.95,13841.08,13867.58,13905.11,13940.6,13952.4,13953.77,13966.0,14013.13,14028.7,14098.14,14142.81,14149.59,14184.22,14200.2,14219.01,14245.92,14233.4,14234.26,14262.8,14299.95,14327.69,14359.78,14387.83,14416.55,14470.79,14527.37,14550.84,14545.54,14574.19,14597.04,14610.9,14641.57,14663.68,14683.12,14703.73,14738.38,14755.51,14767.59,14811.76,14818.94,14847.56,14892.42,14914.14,14932.3,14943.77,14976.38,14996.13,15025.93,15048.61,15076.03,15082.62,15119.93,15158.4,15181.36,15201.21,15246.57,15313.97,15259.25,15328.16,15361.69,15408.61,15459.14,15473.84,15498.88,15555.48,15579.13,15645.4,15602.97,15638.43,15672.26,15710.07,15699.32,15730.32,15749.91,15775.37,15817.53,15861.99,15884.53,15895.4,15919.05,15950.95,15945.15,15951.5,15962.93,16004.77,16027.78,16084.6,16112.0],"buys":2,"lastBuys":[{"d":"2025-12-01","what":"보조템 블루라이트 퀀트 안경","amt":160,"cash":2793.99},{"d":"2025-12-01","what":"세트 탑건 파일럿 세트","amt":320,"cash":2473.99}]},"디자이너":{"nm":"디자이너","tier":"대표","bal":1000.18,"pnl":-34.82,"net":3110.18,"assets":2110.0,"dep":0.0,"loan":0.0,"comp":"픽셀 하버 스튜디오","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"C","meetNm":"문현 소호 회의실","meetVal":1750.0,"crew":[],"furn":["에스프레소 머신"],"cs":{},"real":-34.82,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":2,"win":0.0,"mdd":-20.53,"play":"보수 (RSI2 저점 · 6% 익절)","look":"gf-beige","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"glass":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":[],"trCount":0,"furnProfit":0.0,"crewLoyalSum":0,"events":3,"bankrupts":0,"curve":[3913.43,3904.05,3901.67,3900.74,3729.22,3727.67,3725.63,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18,3110.18],"buys":6,"lastBuys":[{"d":"2025-11-28","what":"창업 픽셀 하버 스튜디오","amt":5000.0,"cash":5025.0},{"d":"2025-11-28","what":"회의실 문현 소호 회의실","amt":2500,"cash":1728.19},{"d":"2025-11-28","what":"의상 베이지 트렌치코트","amt":360,"cash":1368.19},{"d":"2025-11-28","what":"가구 에스프레소 머신","amt":360,"cash":1008.19},{"d":"2025-12-04","what":"보조템 블루라이트 퀀트 안경","amt":160,"cash":1226.81},{"d":"2025-12-09","what":"세트 블랙타이 갈라 세트","amt":610,"cash":1000.18}]},"수석 고문":{"nm":"수석 고문","tier":"대표","bal":1145.47,"pnl":-119.53,"net":2725.47,"assets":1580.0,"dep":0.0,"loan":0.0,"comp":"월가 오션 캐피털","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"","meetNm":"","meetVal":0.0,"crew":[],"furn":["6모니터 트레이딩 데스크"],"cs":{},"real":-119.53,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":38,"win":36.8,"mdd":-46.37,"play":"공격·추세 (MA60 눌림 · 20일 돌파)","look":"gm-tux","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"ma":1,"volume":1},"items":{"term":1,"watch":1,"kb":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":[],"trCount":0,"furnProfit":8.0,"crewLoyalSum":0,"events":2,"bankrupts":0,"curve":[5041.28,4987.45,4960.29,4947.96,4390.84,4411.88,4381.59,3852.52,3879.74,3885.69,3892.13,3927.16,3919.31,3883.27,3892.65,3905.34,3917.79,3914.53,3924.47,3920.89,3371.71,3368.94,2745.77,2737.79,2733.49,2725.82,2724.57,2717.31,2722.44,2715.43,2730.61,2737.33,2735.45,2729.06,2736.58,2745.56,2745.87,2713.63,2716.43,2721.24,2719.36,2719.1,2722.72,2724.14,2724.73,2729.19,2733.93,2738.66,2737.42,2730.7,2738.63,2744.23,2749.49,2749.6,2742.67,2744.91,2745.08,2749.98,2752.19,2748.57,2742.56,2746.86,2745.79,2748.43,2749.71,2750.62,2751.74,2747.31,2748.7,2741.52,2742.7,2737.79,2739.36,2732.89,2732.91,2715.31,2715.6,2719.15,2720.77,2719.09,2721.79,2725.21,2724.76,2720.88,2711.79,2715.17,2716.94,2717.15,2703.71,2712.94,2715.14,2724.46,2719.9,2723.66,2726.97,2727.07,2724.39,2731.83,2746.63,2748.09,2776.04,2771.28,2753.56,2758.84,2772.4,2772.08,2770.04,2778.08,2788.56,2778.76,2785.69,2787.53,2781.26,2786.96,2790.38,2777.1,2772.16,2778.47,2798.05,2796.95,2804.1,2797.78,2799.0,2798.18,2795.43,2787.09,2788.22,2805.03,2805.69,2786.61,2791.01,2774.07,2776.77,2793.08,2793.17,2798.09,2793.45,2795.68,2801.33,2806.8,2807.81,2812.01,2815.1,2822.02,2827.17,2825.36,2826.16,2844.77,2845.74,2841.19,2826.42,2825.22,2818.33,2805.88,2826.27,2796.13,2782.54,2775.79,2769.87,2760.4,2757.24,2750.2,2755.6,2749.77,2736.07,2734.66,2734.89,2735.71,2736.41,2738.21,2738.92,2741.46,2740.22,2743.57,2737.84,2735.03,2735.22,2732.41,2731.38,2732.68,2741.75,2746.93,2747.57,2747.37,2747.16,2749.21,2748.1,2744.95,2743.07,2736.69,2744.04,2742.74,2742.44,2738.22,2737.06,2737.3,2736.57,2738.46,2739.31,2734.51,2739.84,2739.3,2739.54,2745.61,2747.71,2742.91,2741.43,2741.14,2735.51,2737.06,2738.53,2745.26,2744.46,2751.0,2749.68,2740.36,2735.71,2722.74,2717.6,2724.53,2724.47,2726.01,2723.93,2728.79,2725.54,2725.83,2726.18,2727.01,2726.75,2726.44,2730.09,2733.21,2728.61,2726.45,2733.16,2728.15,2730.49,2732.0,2732.45,2733.27,2732.87,2733.31,2732.95,2731.63,2727.03,2722.57,2724.03,2719.82,2725.76,2725.6,2725.27,2725.47],"buys":9,"lastBuys":[{"d":"2025-12-04","what":"보조템 블룸버그 단말기","amt":540,"cash":1035.73},{"d":"2025-12-09","what":"보조템 스마트워치","amt":290,"cash":1292.04},{"d":"2025-12-09","what":"보조템 기계식 키보드","amt":200,"cash":1092.04},{"d":"2025-12-29","what":"의상 블랙 턱시도","amt":540,"cash":1002.35},{"d":"2025-12-31","what":"세트 블랙타이 갈라 세트","amt":610,"cash":858.75},{"d":"2026-11-30","what":"교본 📈 거래량 돌파 매수법","amt":590,"cash":1145.47}]}}}};
  HQ_SIM_ORDER = ['초코', '수석 고문', '운영팀장', '개발팀장', '디자이너', 'QA 팀장'];
  ADM_SIM = { months: 3, pick: null };
document.addEventListener('click', function (e) {
    if (e.target.closest('[data-lbtick-go]') || e.target.closest('.lbtick') || e.target.closest('#wallLive')) {
      e.preventDefault();
      lbLoad();
      try { paintBattles(); } catch (err) {}
      var fromTv = !!e.target.closest('#wallLive');
      /* 🏆 티커의 '🏆 전체 순위' = 게스트룸(#grModal)의 실시간 자산 순위표로 바로 이동.
         벽 TV(LIVE TOP 5)는 기존처럼 리그 순위표(게스트 창)를 연다. */
      if (!fromTv) {
        try {
          openRoom('guest');
          setTimeout(function () {
            var box = document.querySelector('#grModal .lb-box');
            if (box && box.scrollIntoView) box.scrollIntoView({ block: 'start' });
            if (box) { box.classList.add('lb-flash'); setTimeout(function () { box.classList.remove('lb-flash'); }, 1600); }
          }, 120);
        } catch (err) { if (typeof openGuestModal === 'function') openGuestModal('guest'); }
        return;
      }
      if (typeof openGuestModal === 'function') openGuestModal('guest');
      setTimeout(function () {
        var t1 = document.getElementById('gtitle'), s1 = document.getElementById('gsub');
        if (t1) t1.textContent = '🛍️ 초코퀀트 상점 · 실시간 리그';
        if (s1) s1.textContent = '의상 20종 · 사무실 5종 · AI 팀원 · 기법 교본을 지갑으로 구매하고, 순위표에서 다른 회사를 방문해 보세요.';
        /* 벽 TV(LIVE TOP 5)를 눌렀으면 순위표가 맨 위에 바로 보이게 */
        if (fromTv) {
          var sheet = document.querySelector('#gmodal .gsheet');
          var lb = sheet ? sheet.querySelector('.lb-box') : null;
          if (lb && lb.scrollIntoView) lb.scrollIntoView({ block: 'start' });
          else if (sheet) sheet.scrollTop = 0;
        }
      }, fromTv ? 140 : 30);
      return;
    }
  });
});

/* ── 🎭 캐릭터 목록 새로고침 — 서버(hq_wallets·hq_messages)에서 다시 읽는다 (2026-12-02) ── */
(window.__HQ_BOOT = window.__HQ_BOOT || []).push(function () {
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-cm-refresh]') : null;
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    ADM_CHAR.seen = null; ADM_CHAR.at = 0;
    try { lbLoad(); } catch (e2) {}
    try { paintAdmChars(); } catch (e3) {}
    try { hqToast('🎭 캐릭터 목록을 다시 불러옵니다', 'ok'); } catch (e4) {}
  });
});
