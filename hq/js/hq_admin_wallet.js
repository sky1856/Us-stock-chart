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
  function fashionGold() { return window.ckqGShop; }
  function fashionPrice(l) { return hqNum(l.price).toLocaleString('ko-KR')+' G'; }
  function shopOwned(k) { return !!fashionGold()?.has('fashion','fashion_'+k) || !!(SHOP.owned && SHOP.owned[k]) || !!(outfitOf(k) && !outfitOf(k).price); }
  function accOwned(k) { return !!fashionGold()?.has('acc','acc_'+k) || k === 'none' || !!(SHOP.accs && SHOP.accs[k]) || !!(accOf(k) && !accOf(k).price); }
  function shopVer() {
    return [Object.keys(SHOP.owned || {}).length, Object.keys(SHOP.accs || {}).length,
      Math.round(hqNum(SHOP.spent)), Math.round(hqNum(SHOP.bonus)), Math.round(shopPnl()),OUTFITS.map(function(l){return shopOwned(l.k)?l.k:'';}).join(','), ACCS.map(function(l){return accOwned(l.k)?l.k:'';}).join(',')].join('|');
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
        + '<button type="button" class="acc-b buy" data-accbuy="' + a.k + '">' + fashionPrice(a) + '</button>';
    }
    return '<div class="acc-c' + (own ? ' owned' : ' locked') + (on ? ' on' : '') + '">'
      + (typeof sexBadgeHTML === 'function' ? sexBadgeHTML(a) : '')
      + (accPhotoSrc(a.k)
          ? '<span class="acc-ph" aria-hidden="true"><img src="' + accPhotoSrc(a.k) + '" alt="" loading="lazy" decoding="async"></span>'
          : '<span class="acc-ph acc-ph-none" aria-hidden="true">—</span>')
      + '<b>' + a.label + '</b>'
      + '<span class="acc-p' + (a.price ? '' : ' free') + '">' + (a.price ? fashionPrice(a) : '무료') + '</span>'
      + '<span class="ck6-cha-b">✨ 매력 +' + hqNum(a.cha) + '</span>'
      + act + '</div>';
  }
  /* ✨ 세트 상품 카드 */
  function shopSetLegacy(st){
    var g=fashionGold();
    return (!!outfitOf(st.fit)?.price&&!!SHOP.owned?.[st.fit]&&!g?.has('fashion','fashion_'+st.fit))||st.accs.some(function(k){return !!accOf(k)?.price&&!!SHOP.accs?.[k]&&!g?.has('acc','acc_'+k);});
  }
  function shopSetPurchasable(st){
    var g=fashionGold();
    if(!g?.ready()||shopSetLegacy(st))return false;
    return !(!!outfitOf(st.fit)?.price&&shopOwned(st.fit))&&!st.accs.some(function(k){return !!accOf(k)?.price&&accOwned(k);});
  }
  function setCardHTML(sexKey, st) {
    var sx = sexKey === 'f' ? 'f' : 'm';
    var ph = ASSETS[fullBodyKey({ sex: sx, fit: st.fit })] || '';
    var own = shopOwned(st.fit) && st.accs.every(function (k) { return accOwned(k); });
    var can=shopSetPurchasable(st),gold=fashionGold();
    var trying = TRY && meTrying === st.fit && (st.accs[0] || 'none') === shopPreviewLook().acc;
    return '<div class="set-c' + (own ? ' owned' : '') + (trying ? ' trying' : '') + '">'
      + (typeof sexBadgeHTML === 'function' ? sexBadgeHTML(st) : '')
      + '<span class="set-ph" data-setzoom="' + st.k + ':' + sx + '" role="button" tabindex="0"'
      + ' aria-label="' + escAttr(st.label) + ' 전신 크게 보기" title="전신 사진 크게 보기">'
      + (ph ? '<img alt="" loading="lazy" src="' + ph + '">' : '')
      + '<span class="shop-ph-z">🔍 전신</span></span>'
      + '<b class="set-nm">' + st.label + ' <i class="ck6-cha-b">✨ 매력 +' + hqNum(st.cha) + '</i></b>'
      + '<i class="set-note">' + st.note + '</i>'
      + '<span class="set-p">' + (own?'구성품 보유':can?fashionPrice(st):gold?.ready()?'일부 구성품 보유 · 필요한 단품 구매':'게임머니 지갑 확인 필요') + '</span>'
      + (own ? '<button type="button" class="set-b wear" data-shopwear="set:' + st.k + '"'
          + ' title="세트를 바로 착용합니다">' + (String(meModel.fit || '') === st.fit ? '착용 중' : '착용') + '</button>'
        : '<button type="button" class="set-b try" data-settry="' + st.k + '">✨ 세트 미리 입어보기</button>'
          + (can?'<button type="button" class="set-b buy" data-setbuy="'+st.k+'">'+fashionPrice(st)+' 구매</button>':''))
      + '</div>';
  }

  function hqNextState(hasCompany, hasRoom, gate, pnl, rank, tiers) {
    if (hasCompany) return hasRoom
      ? { key: 'room', label: '내 회의실 열기', status: '전용 회의실 준비 완료' }
      : { key: 'meet', label: '내 회의실 준비하기', status: '사무실은 준비됐어요. 전용 회의실은 따로 구매해요.' };
    if (gate.ok) return { key: 'found', label: '내 회사 만들기', status: rank + ' · 창업 조건 충족' };
    if (gate.tierOk) return { key: 'found', label: '창업 조건 확인', status: rank + ' · 창업비까지 자유현금 ' + hqGold(Math.max(0, gate.price - gate.free)) + ' 필요' };
    var next = (tiers || []).slice().reverse().find(function (r) { return r[0] > pnl; });
    return { key: 'trade', label: '가상투자 시작', status: rank + (next
      ? ' · ' + next[1] + '까지 수익 ' + hqGold(Math.ceil((next[0] - pnl) * 100) / 100) + ' 남음'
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
      + hqGold(Math.abs(pnl)) + '이 확정됐어요.';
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
        el.textContent = hqGold(bal);
        el.classList.remove('on-debt');
        el.removeAttribute('title');
      }
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-wbreak]'), function (el) {
      var bk = bank();
      el.innerHTML = '기존 운영 지갑 산정(참고) · 기본 <b>' + hqGold(HQ_BASE) + '</b> + 운용손익 <i>' + hqSigned(pnl) + '</i>'
        + (hqNum(SHOP.earn) ? ' <em>(기존 보상·수입 ' + hqSigned(SHOP.earn) + ')</em>' : '')
        + ' \u2212 구매 <u>' + hqGold(spent) + '</u>'
        + (bonus ? ' + 보너스 <b>' + hqGold(bonus) + '</b>' : '')
        + (hqNum(SHOP.cashAdj) ? ' + 회생지원 <b>' + hqGold(hqNum(SHOP.cashAdj)) + '</b>' : '')
        + ' · 🏦 예금 <u>' + hqGold(bk.dep) + '</u> 대출 <u>' + hqGold(bk.loan) + '</u>'
        + ' = <b>' + hqGold(bal) + '</b>';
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
          fashionGoldButton(b,'fashion',shopLook(b.getAttribute('data-buy')));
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
          fashionGoldButton(b,'acc',accOf(b.getAttribute('data-accbuy')));
        });
        return;
      }
      /* ✨ 세트 상품 */
      var skey = 'shop-buy-set';
      var setList = (typeof sexFilterList === 'function') ? sexFilterList(SETS, skey, sexKey) : SETS;
      var ssx = (typeof SEX_FILTER === 'object') ? String(SEX_FILTER[skey] || 'all') : 'all';
      var ssig = 'set|'+String(!!fashionGold()?.ready())+'|' + sexKey + '|' + ssx + '|' + String(meModel.fit || '') + '|' + shopVer() + '|' + (TRY ? 't' + meTrying + meAccTrying : '');
      if (grid.getAttribute('data-sig') !== ssig) {
        grid.innerHTML = setList.map(function (st) { return setCardHTML(sexKey, st); }).join('');
        grid.setAttribute('data-sig', ssig);
      }
      if (typeof paintSexBar === 'function') paintSexBar(grid, skey, sexKey, SETS);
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

  function fashionGoldButton(b,kind,item){
    var gold=fashionGold(),p=item&&gold?.price(kind,kind+'_'+item.k);
    var note=!gold?.active()?'캐릭터 게임머니 지갑 연결 필요':!gold.ready()?'게임머니 잔액 확인 중':!p?'현재 구매할 수 없습니다':gold.balance()<p?'잔액 부족 · '+gold.fmt(p)+' 필요':'';
    b.classList.toggle('lack',!!note);b.setAttribute('aria-disabled',String(!!note));b.disabled=!!note;b.title=note||gold.fmt(p)+' 구매';
  }
  function fashionBuy(kind,item,conf){
    var gold=fashionGold();
    if(!gold?.active()){hqToast('캐릭터 게임머니 지갑을 연결해야 구매할 수 있습니다.','warn');return false;}
    gold.buy(kind,{k:kind+'_'+item.k,nm:item.label},conf);return false;
  }
  function shopBuy(k,conf){var item=shopLook(k);if(!item)return false;if(shopOwned(k))return true;return fashionBuy('fashion',item,conf);}

  function shopWear(k) {
    var g = curModel();
    if (!g) return;
    g.fit = k;                         /* 의상만 교체 — 액세서리는 별도 슬롯 */
    afterCustomize();
    var s = seatOf('me');
    if (customTarget === 'me' && s) swapFigure(s);
  }
  /* 🕶️ 액세서리 구매 · 착용 */
  function shopAccBuy(k,conf){var item=accOf(k);if(!item)return false;if(accOwned(k))return true;return fashionBuy('acc',item,conf);}
  function shopSetBuy(k){var st=setOf(k);if(!st)return false;if(shopOwned(st.fit)&&st.accs.every(accOwned))return true;if(!shopSetPurchasable(st)){hqToast('세트 구매 조건을 다시 확인해 주세요. 보유 구성품은 다시 결제하지 않습니다.','warn');return false;}fashionGold().bundlePurchase(st,function(){return shopSetLegacy(st);});return false;}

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
  /* ══ 🧪 임직원 시뮬레이션 — 3·6·9·12개월 결과 (2026-12-11 최신 시세로 재생성 · 시세 기준일 2026-12-11) ═════
     · 🧪 #913 3안 — 팀원 운용액 = 내 총순자산 연동(회사 전체 2.6~6.0배 · β 정규화로 합계가 밴드 안) ·
       일일 상한은 총순자산의 6%를 이익·손실에 똑같이(대칭) · 교본/레벨 대칭 캡처 · 창업비 5,000 G(재생성 기준값)
     work/simfull/sim_full_p9.py 엔진(CO_PRICE9=5000 · ALLOC_MODE=pool_norm · DAYCAP=0.06 · SYMCAP=1) —
     8차 최신 가격·버프·등급표(hq/index.html)를 그대로 옮겨
     일급·은행(예금·정기예금·대출·하락장 보험)·창업·사무실 5단계·AI 팀원(교본·보조템·가구)·
     전담 비서(B~SS)+비서몰·전략 고문(B~SS)+전략실·모터스(차량·오토론·보험·유지비)·매력·
     타사 지분(5~49% 배당)·51% M&A·명예의 전당까지 6명이 전부 사용한 결과.
     63 / 126 / 189 / 252거래일(2026-12-11 역산) 실제 일봉 · 매매는 다음 날 시가 체결 기준.
     · 네 구간 종료일 = 시세 기준일(2026-12-11) 일치 · 시작일 2026-09-15 / 2026-06-15 / 2026-03-16 / 2025-12-11
       (hq_meetroom.js simDateTable 의 미국 휴장일 역산과 같은 값 — 2026-12-11 재생성)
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
        + '<span class="lb-b">' + hqGold(r.balance) + '</span>'
        + '<span class="lb-p">' + hqSigned(r.pnl) + '</span>'
        + '<span class="lb-o">' + hqNum(r.outfits_count) + '벌</span></li>';
    }).join('');
    if (!list) {
      list = '<li class="empty">' + (LB.fails ? '순위 서버에 연결하지 못했습니다' : rankEmptyText()) + '</li>';
    }
    Array.prototype.forEach.call(document.querySelectorAll('[data-lb]'), function (el) { el.innerHTML = list; });
    var tick = rows.length ? rows.map(function (r, i) {
      return (i + 1) + '위 ' + String(r.name == null ? '—' : r.name) + ' ' + hqGold(r.balance)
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
    /* 🧪 테스트 도구 — 💰 테스트 자금 +1,000,000 G · 🔓 올오픈 무료 테스트 ON/OFF (#33559 · #33686) */
    var tmoney = e.target.closest('[data-test-money]');
    if (tmoney) {
      e.preventDefault();
      if (!shopIsAdmin()) { hqToast('👑 관리자 모드에서만 테스트 자금을 넣을 수 있습니다', 'warn'); return; }
      SHOP.bonus = Math.round((hqNum(SHOP.bonus) + 1000000) * 100) / 100;
      shopSave();
      try { paintShop(); } catch (e1) {}
      try { paintAdminDash(); } catch (e2) {}
      hqToast('💰 테스트 자금 +1,000,000 G — 현재 잔액 ' + hqGold(shopBalance()) + ' (이 기기 로컬)', 'ok');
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
      hqToast('관리자 보너스 ' + hqGold(add) + ' 지급 · 지갑 ' + hqGold(shopBalance()), 'ok');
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
      hqToast('잔액을 ' + hqGold(shopBalance()) + ' (으)로 조정했습니다', 'ok');
      return;
    }
    var wres = e.target.closest('[data-wreset]');
    if (wres) {
      if (!shopIsAdmin()) return;
      SHOP.bonus = 0; SHOP.spent = 0; SHOP.at = new Date().toISOString();
      SHOP.cashAdj = 0; SHOP.bank = { dep: 0, loan: 0, cash: 0, hist: [] };
      shopSave(); paintShop();
      hqToast('잔액을 기본 ' + hqGold(HQ_BASE) + ' ± 회의실 활동 수익 기준으로 리셋했습니다', 'ok');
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
      note: '매매 +268 G · 일급 없음(대표 고정) · AI 팀원 −6,285 G (하락장 방어 35%·성과급 구조)',
      /* 63일(2026-08-31~27) 실제 계산값 — 팀원별 누적손익·충성도 (work/sim63/sim_result.json) */
      crew_stats: { analyst:{nm:'추세 애널리스트',pnl:-712.7,loyal:41,lv:1,sal:10,days:63,word:'불만'}, value:{nm:'실적·밸류 리서처',pnl:-857,loyal:42,lv:1,sal:12.5,days:63,word:'불만'}, scout:{nm:'스윙 스카우터',pnl:-1503.7,loyal:38,lv:2,sal:17.5,days:63,word:'이직 희망'}, guard:{nm:'리스크 가드',pnl:-1674.2,loyal:42,lv:1,sal:25,days:63,word:'불만'}, ichimoku:{nm:'일목균형표 마스터',pnl:-1537.2,loyal:41,lv:1,sal:21.25,days:63,word:'불만'} } },
    { name: '수석 고문', balance: 8195, pnl: -1806, outfits: 3, look: 'gm-tux',
      company: '월가 오션 캐피털', office: 'sky', play: '공격·추세 (MA60 눌림 · 20일 돌파)',
      staff: ['모멘텀 트레이더'], furn: ['6모니터 트레이딩 데스크', '황금 황소 트로피'],
      note: '매매 +70 G · AI 팀원 −1,875 G · 스카이 라운지·모멘텀 유지',
      /* 63일(2026-08-31~27) 실제 계산값 — 팀원별 누적손익·충성도 (work/sim63/sim_result.json) */
      crew_stats: { momentum:{nm:'모멘텀 트레이더',pnl:-1875.1,loyal:39,lv:2,sal:22.5,days:63,word:'이직 희망'} } },
    { name: '운영팀장', balance: 6841, pnl: -3406, outfits: 3, look: 'gm-beige',
      company: '그린 오퍼레이션 파트너스', office: 'garage', play: '균형 (MA50 추세 · 3종목 분산)',
      staff: ['실적·밸류 리서처', '리스크 가드'], furn: ['6모니터 트레이딩 데스크', '에스프레소 머신'],
      note: '매매 −879 G · AI 팀원 −2,526 G · 예금 이자 +246 G',
      /* 63일(2026-08-31~27) 실제 계산값 — 팀원별 누적손익·충성도 (work/sim63/sim_result.json) */
      crew_stats: { value:{nm:'실적·밸류 리서처',pnl:-855,loyal:40,lv:1,sal:12.5,days:63,word:'불만'}, guard:{nm:'리스크 가드',pnl:-1671.4,loyal:40,lv:1,sal:25,days:63,word:'불만'} } },
    { name: '개발팀장', balance: 8411, pnl: -1961, outfits: 3, look: 'gm-black',
      company: '코드 알파 테크', office: 'garage', play: '균형 (MA50 추세 · 60% 예금)',
      staff: ['추세 애널리스트', '실적·밸류 리서처'], furn: ['6모니터 트레이딩 데스크', '에스프레소 머신'],
      note: '매매 −395 G · AI 팀원 −1,565 G · 예금 이자 +372 G',
      /* 63일(2026-08-31~27) 실제 계산값 — 팀원별 누적손익·충성도 (work/sim63/sim_result.json) */
      crew_stats: { analyst:{nm:'추세 애널리스트',pnl:-710.4,loyal:39,lv:1,sal:10,days:63,word:'이직 희망'}, value:{nm:'실적·밸류 리서처',pnl:-855,loyal:40,lv:1,sal:12.5,days:63,word:'불만'} } },
    { name: '디자이너', balance: 13923, pnl: 3923, outfits: 3, look: 'gf-beige',
      company: '', office: 'default', play: '보수 (RSI2 저점 · 6% 익절)',
      staff: [], furn: [],
      note: '매매 +59 G · 일급 +3,150 G · 예금 이자 +714 G (미창업 직원)',
      /* 63일(2026-08-31~27) 실제 계산값 — 팀원별 누적손익·충성도 (work/sim63/sim_result.json) */
      crew_stats: {} },
    { name: 'QA 팀장', balance: 13921, pnl: 3921, outfits: 3, look: 'gf-black',
      company: '', office: 'default', play: '보수·초보 (RSI2 저점 · 4일 만기)',
      staff: [], furn: [],
      note: '매매 −92 G · 일급 +3,150 G · 예금 이자 +863 G (미창업 직원)',
      /* 63일(2026-08-31~27) 실제 계산값 — 팀원별 누적손익·충성도 (work/sim63/sim_result.json) */
      crew_stats: {} }
  ];
  HQ_SIM = {"3":{"qqq":-9.08,"start":"2026-09-15","asOf":"2026-12-11","days":63,"staff":{"수석 고문":{"nm":"수석 고문","tier":"대표","bal":702.34,"pnl":-452.66,"net":3592.34,"assets":2890.0,"dep":0.0,"loan":0.0,"comp":"월가 오션 캐피털","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"","meetNm":"","meetVal":0.0,"crew":["추세 애널리스트"],"furn":["황금 황소 트로피"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":-297.78,"gross":71.1,"pay":80.89,"bonus":287.99,"days":62,"lv":4,"sal":8.0,"loyal":26,"word":"이직 희망","books":["ma"],"items":[]}},"real":-155.05,"sal":25.0,"cnet":-297.61,"dint":0.0,"tr":4,"win":25.0,"mdd":-36.16,"play":"공격·추세 (MA60 눌림 · 20일 돌파)","look":"gm-tux","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"ma":1},"items":{"kb":1,"watch":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":["pnl1"],"trCount":1,"furnProfit":6.0,"crewLoyalSum":26,"events":3,"bankrupts":0,"curve":[5043.76,4800.23,4798.47,4887.27,4822.57,4980.64,4853.15,4881.22,4963.69,4778.72,4808.91,4859.3,4919.67,5360.19,5506.02,5012.81,4970.22,4739.42,4785.67,4628.77,4578.96,4344.87,4328.75,4157.16,4248.09,4247.58,4326.46,4128.39,4127.29,4214.2,4314.53,4395.39,4300.46,4065.32,3969.16,4010.48,4093.6,3840.87,3881.03,3978.35,3943.43,4118.16,4095.54,4031.22,3889.28,3849.97,3850.57,3739.43,3515.06,3905.61,3798.82,3764.41,3837.43,3867.36,3917.32,3886.89,3911.14,3769.07,3687.72,3710.13,3725.77,3560.48,3592.34],"buys":8,"lastBuys":[{"d":"2026-09-15","what":"교본 📘 이평선 정배열 교본","amt":450,"cash":1969.37},{"d":"2026-09-15","what":"가구 황금 황소 트로피","amt":680,"cash":1289.37},{"d":"2026-09-16","what":"보조템 기계식 키보드","amt":200,"cash":1089.45},{"d":"2026-09-17","what":"보조템 스마트워치","amt":290,"cash":1087.48},{"d":"2026-09-21","what":"의상 블랙 턱시도","amt":540,"cash":970.02},{"d":"2026-10-06","what":"세트 블랙타이 갈라 세트","amt":610,"cash":866.18}]},"초코":{"nm":"초코","tier":"대표","bal":1573.14,"pnl":468.14,"net":4423.14,"assets":2850.0,"dep":0.0,"loan":0.0,"comp":"초코퀀트","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"C","meetNm":"문현 소호 회의실","meetVal":1750.0,"crew":["추세 애널리스트"],"furn":[],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":0.0,"gross":0.0,"pay":0.0,"bonus":0.0,"days":0,"lv":1,"sal":8.0,"loyal":56,"word":"불만","books":[],"items":["cool"]}},"real":468.14,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":23,"win":65.2,"mdd":-15.78,"play":"공격·스윙 (RSI2 반등 · MA20 익절)","look":"gf-crown","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"cool":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":1,"chaB":{"car":0.001,"loan":0.0,"rate":2.5e-05,"loyal":0},"trophies":[],"trCount":0,"furnProfit":0.0,"crewLoyalSum":56,"events":3,"bankrupts":0,"curve":[4704.68,4692.39,4707.27,4693.89,4705.31,4669.52,4670.41,4676.79,4621.29,4622.28,4627.74,4613.64,4621.78,4625.35,4649.15,4654.45,4616.4,4677.85,4638.63,4644.71,4707.58,4728.66,4861.79,4913.58,4883.68,4890.1,4966.03,5059.06,4970.37,4969.42,5057.12,5039.23,5181.84,5056.09,5105.1,5125.26,5158.49,5022.83,5079.17,5171.4,5170.41,5213.23,5240.24,5243.43,5192.22,5190.41,5175.03,5121.85,5022.14,5086.5,5128.85,5138.87,5187.83,5242.27,5217.3,5251.69,5225.29,5228.81,5199.5,5231.04,5216.56,5177.5,4423.14],"buys":4,"lastBuys":[{"d":"2026-09-15","what":"창업 초코퀀트","amt":5000.0,"cash":5025.0},{"d":"2026-09-15","what":"보조템 쿨링 패드","amt":320,"cash":1005.58},{"d":"2026-12-11","what":"회의실 문현 소호 회의실","amt":2500,"cash":2673.14},{"d":"2026-12-11","what":"팀원 추세 애널리스트","amt":1100,"cash":1573.14}]},"개발팀장":{"nm":"개발팀장","tier":"대표","bal":381.81,"pnl":-668.19,"net":4031.81,"assets":3650.0,"dep":0.0,"loan":0.0,"comp":"코드 알파 테크","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"","meetNm":"","meetVal":0.0,"crew":["추세 애널리스트"],"furn":["6모니터 트레이딩 데스크","에스프레소 머신"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":-515.75,"gross":-90.46,"pay":81.94,"bonus":343.35,"days":62,"lv":4,"sal":8.0,"loyal":25,"word":"이직 희망","books":["ichimoku"],"items":["glass"]}},"real":-152.64,"sal":25.0,"cnet":-515.55,"dint":0.0,"tr":3,"win":0.0,"mdd":-30.47,"play":"균형 (MA50 추세 · 분산)","look":"gm-black","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"ichimoku":1,"ma":1},"items":{"glass":1,"wrist":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":["pnl1"],"trCount":1,"furnProfit":8.0,"crewLoyalSum":25,"events":4,"bankrupts":0,"curve":[4865.72,4853.05,5129.37,5109.57,5504.44,5510.58,5407.63,5445.98,5494.01,5263.16,5326.31,5359.25,5061.03,5482.13,5659.11,5744.4,5681.24,5461.6,5544.4,5460.59,5434.53,5099.67,5072.09,4827.61,4938.18,4915.62,5021.97,4713.11,4711.36,4814.41,4935.67,5033.78,4913.39,4626.32,4519.79,4573.59,4661.17,4381.5,4425.47,4539.3,4496.75,4924.75,4896.14,4810.96,4625.77,4577.11,4589.91,4444.54,4177.87,4400.72,4274.51,4233.94,4320.28,4355.79,4415.0,4379.07,4407.9,4239.93,4143.95,4170.52,4189.13,3994.15,4031.81],"buys":10,"lastBuys":[{"d":"2026-09-16","what":"가구 6모니터 트레이딩 데스크","amt":540,"cash":1079.32},{"d":"2026-09-17","what":"가구 에스프레소 머신","amt":360,"cash":1009.55},{"d":"2026-09-18","what":"세트 탑건 파일럿 세트","amt":320,"cash":805.02},{"d":"2026-09-22","what":"보조템 발열 손목 팜레스트","amt":145,"cash":1137.23},{"d":"2026-09-28","what":"교본 📘 이평선 정배열 교본","amt":450,"cash":1068.92},{"d":"2026-10-01","what":"의상 베이지 트렌치코트","amt":360,"cash":852.81}]},"운영팀장":{"nm":"운영팀장","tier":"대표","bal":722.44,"pnl":-285.07,"net":4932.44,"assets":4210.0,"dep":0.0,"loan":0.0,"comp":"그린 오퍼레이션","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"","meetNm":"","meetVal":0.0,"crew":["실적·밸류 리서처"],"furn":["에스프레소 머신"],"cs":{"value":{"nm":"실적·밸류 리서처","pnl":-103.94,"gross":119.64,"pay":100.41,"bonus":123.17,"days":62,"lv":3,"sal":10.0,"loyal":41,"word":"불만","books":["fg"],"items":["cushion"]}},"real":-181.13,"sal":25.0,"cnet":-103.94,"dint":0.0,"tr":3,"win":0.0,"mdd":-12.61,"play":"균형 (MA50 추세 · 분산)","look":"gm-beige","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"atr":1,"fg":1},"items":{"cushion":1},"equity":{},"eqEarn":0.0,"insPaid":28.93,"insGot":231.44,"maint":0.0,"cha":4,"chaB":{"car":0.003,"loan":0.02,"rate":0.0001,"loyal":0},"trophies":[],"trCount":0,"furnProfit":0.0,"crewLoyalSum":41,"events":5,"bankrupts":0,"curve":[4821.63,4397.95,4542.09,4521.27,5179.0,5260.28,5220.81,5243.88,5278.58,5093.32,5120.85,5128.81,5150.32,5263.83,5351.93,5395.16,5344.62,5236.71,5282.56,5261.01,5258.47,5105.23,5095.01,4972.28,5036.43,5019.95,5083.25,4914.94,4913.38,4974.99,5562.0,5617.74,5555.71,5406.86,5349.35,5380.85,5432.75,5206.54,5233.65,5304.31,5280.94,5406.09,5391.65,5349.68,5257.84,5232.99,5239.83,5165.78,4974.86,5108.42,5043.02,5021.49,5072.69,5093.21,5127.65,5108.85,5125.29,5038.18,4987.22,5002.85,5013.59,4909.57,4932.44],"buys":7,"lastBuys":[{"d":"2026-09-15","what":"팀원 실적·밸류 리서처","amt":1400,"cash":1520.21},{"d":"2026-09-15","what":"보조템 인체공학 메모리폼 방석","amt":170,"cash":1350.21},{"d":"2026-09-16","what":"세트 월가 트렌치 세트","amt":400,"cash":919.68},{"d":"2026-09-22","what":"가구 에스프레소 머신","amt":360,"cash":1075.15},{"d":"2026-10-06","what":"교본 🛡️ ATR 트레일링 스탑 교본","amt":900,"cash":1022.49},{"d":"2026-10-26","what":"교본 😨 공포·탐욕 역발상 투자","amt":990,"cash":1044.99}]},"디자이너":{"nm":"디자이너","tier":"대표","bal":1029.67,"pnl":-5.33,"net":3139.67,"assets":2110.0,"dep":0.0,"loan":0.0,"comp":"픽셀 하버 스튜디오","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"C","meetNm":"문현 소호 회의실","meetVal":1750.0,"crew":[],"furn":["에스프레소 머신"],"cs":{},"real":-5.33,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":2,"win":50.0,"mdd":-19.81,"play":"보수 (RSI2 저점 · 6% 익절)","look":"gf-beige","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"glass":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":[],"trCount":0,"furnProfit":0.0,"crewLoyalSum":0,"events":3,"bankrupts":0,"curve":[3914.94,3913.84,3915.09,3910.61,3915.05,3907.22,3907.05,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67,3139.67],"buys":6,"lastBuys":[{"d":"2026-09-15","what":"창업 픽셀 하버 스튜디오","amt":5000.0,"cash":5025.0},{"d":"2026-09-15","what":"회의실 문현 소호 회의실","amt":2500,"cash":1722.75},{"d":"2026-09-15","what":"의상 베이지 트렌치코트","amt":360,"cash":1362.75},{"d":"2026-09-15","what":"가구 에스프레소 머신","amt":360,"cash":1002.75},{"d":"2026-09-24","what":"세트 블랙타이 갈라 세트","amt":610,"cash":1189.67},{"d":"2026-09-24","what":"보조템 블루라이트 퀀트 안경","amt":160,"cash":1029.67}]},"QA 팀장":{"nm":"QA 팀장","tier":"사원","bal":11220.55,"pnl":42.32,"net":11220.55,"assets":0.0,"dep":0.0,"loan":0.0,"comp":"","off":"default","offNm":"오션뷰 대회의실","meet":"","meetNm":"","meetVal":0.0,"crew":[],"furn":[],"cs":{},"real":42.32,"sal":1575.0,"cnet":0.0,"dint":83.23,"tr":18,"win":55.6,"mdd":-4.48,"play":"보수·초보 (3일 하락 반등 · 4일 만기)","look":"gf-black","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"glass":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":4,"chaB":{"car":0.003,"loan":0.02,"rate":0.0001,"loyal":0},"trophies":["rank1"],"trCount":1,"furnProfit":0.0,"crewLoyalSum":0,"events":0,"bankrupts":0,"curve":[10025.0,9576.22,9595.65,9611.63,9649.52,9668.56,9699.84,9738.66,9772.64,9814.0,9838.65,9872.04,9911.1,9939.7,9955.12,9986.31,9998.35,10021.25,10055.07,10078.59,10100.07,10138.45,10191.5,10163.43,10217.55,10248.14,10287.66,10329.6,10347.64,10382.72,10428.74,10452.74,10505.28,10484.95,10516.87,10547.67,10581.13,10582.19,10611.14,10632.4,10657.63,10694.1,10732.11,10755.36,10770.76,10794.75,10824.31,10828.44,10840.72,10856.42,10892.78,10916.33,10962.87,10991.83,11012.09,11040.56,11067.98,11097.32,11125.86,11158.89,11187.23,11210.5,11220.55],"buys":2,"lastBuys":[{"d":"2026-09-16","what":"보조템 블루라이트 퀀트 안경","amt":160,"cash":3321.1},{"d":"2026-09-16","what":"세트 탑건 파일럿 세트","amt":320,"cash":3001.1}]}}},"6":{"qqq":-13.9,"start":"2026-06-15","asOf":"2026-12-11","days":126,"staff":{"수석 고문":{"nm":"수석 고문","tier":"대표","bal":1481.62,"pnl":216.62,"net":3061.62,"assets":1580.0,"dep":0.0,"loan":0.0,"comp":"월가 오션 캐피털","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"","meetNm":"","meetVal":0.0,"crew":[],"furn":["6모니터 트레이딩 데스크"],"cs":{},"real":216.62,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":9,"win":33.3,"mdd":-38.86,"play":"공격·추세 (MA60 눌림 · 20일 돌파)","look":"gm-tux","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"ma":1,"volume":1},"items":{"term":1,"watch":1,"kb":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":[],"trCount":0,"furnProfit":8.0,"crewLoyalSum":0,"events":2,"bankrupts":0,"curve":[5007.25,4994.34,4921.21,4329.84,4314.79,4354.59,4342.61,4360.6,4364.91,4360.45,4361.71,4398.51,4455.15,4488.93,4484.75,4418.67,4436.42,4448.33,4448.62,4446.95,4479.97,4467.97,4458.56,4450.72,4458.82,4473.64,4564.53,4601.86,4641.25,4669.81,4637.5,4649.53,4656.98,4669.05,4684.36,4693.5,4701.09,4698.19,4725.2,4700.93,4204.09,3686.45,3664.23,3657.11,3657.21,3690.75,3699.71,3719.69,3706.73,3696.46,3716.22,3739.44,3732.8,3728.45,3084.47,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62,3061.62],"buys":9,"lastBuys":[{"d":"2026-06-18","what":"보조템 블룸버그 단말기","amt":540,"cash":1042.61},{"d":"2026-07-28","what":"교본 📈 거래량 돌파 매수법","amt":590,"cash":1003.83},{"d":"2026-08-12","what":"보조템 스마트워치","amt":290,"cash":1256.89},{"d":"2026-08-12","what":"보조템 기계식 키보드","amt":200,"cash":1056.89},{"d":"2026-08-13","what":"의상 블랙 턱시도","amt":540,"cash":1012.84},{"d":"2026-09-01","what":"세트 블랙타이 갈라 세트","amt":610,"cash":950.32}]},"초코":{"nm":"초코","tier":"대표","bal":1449.66,"pnl":344.66,"net":4299.66,"assets":2850.0,"dep":0.0,"loan":0.0,"comp":"초코퀀트","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"C","meetNm":"문현 소호 회의실","meetVal":1750.0,"crew":["추세 애널리스트"],"furn":[],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":0.0,"gross":0.0,"pay":0.0,"bonus":0.0,"days":0,"lv":1,"sal":8.0,"loyal":56,"word":"불만","books":[],"items":["cool"]}},"real":344.66,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":52,"win":65.4,"mdd":-19.46,"play":"공격·스윙 (RSI2 반등 · MA20 익절)","look":"gf-crown","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"cool":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":1,"chaB":{"car":0.001,"loan":0.0,"rate":2.5e-05,"loyal":0},"trophies":[],"trCount":0,"furnProfit":0.0,"crewLoyalSum":56,"events":3,"bankrupts":0,"curve":[4684.47,4704.93,4680.05,4632.13,4649.28,4828.37,4770.83,4822.14,4876.83,4846.36,4784.21,4694.11,4733.93,4735.42,4885.14,4798.49,4871.06,4863.24,4939.3,4973.69,4928.24,4963.17,4921.99,4931.07,4911.39,4919.15,4965.62,4974.96,5033.03,4984.16,5036.73,5013.79,5028.45,5005.23,5015.16,5011.93,5056.86,5016.84,5042.07,5050.72,5031.47,5031.72,5085.51,5085.09,5124.74,4957.76,4920.47,4895.09,4838.9,4813.28,4805.01,4784.15,4831.1,4868.76,4954.56,4932.33,4915.41,5098.27,5109.34,5178.66,5147.09,5141.52,5139.15,5119.81,5081.66,5078.84,5057.36,4966.83,4977.37,5015.76,5031.38,5038.5,4998.32,4979.04,4971.6,5004.69,5039.33,5071.68,5114.32,5113.97,5043.14,5085.65,5021.85,4799.02,4874.04,4932.88,4961.88,4943.7,4978.19,5016.71,5086.38,5064.86,5084.19,5248.6,5237.34,5338.45,5100.17,5133.92,5116.31,5112.62,4940.08,4992.7,5076.26,5075.02,5117.26,5145.88,5149.81,5097.93,5096.65,5024.53,4958.19,4926.22,4995.75,4989.73,4995.25,5047.99,5165.81,5193.82,5195.65,5186.06,5213.53,5180.06,5176.72,5174.7,5086.73,4299.66],"buys":4,"lastBuys":[{"d":"2026-06-15","what":"창업 초코퀀트","amt":5000.0,"cash":5025.0},{"d":"2026-06-15","what":"보조템 쿨링 패드","amt":320,"cash":1005.52},{"d":"2026-12-11","what":"회의실 문현 소호 회의실","amt":2500,"cash":2549.66},{"d":"2026-12-11","what":"팀원 추세 애널리스트","amt":1100,"cash":1449.66}]},"개발팀장":{"nm":"개발팀장","tier":"대표","bal":312.36,"pnl":-739.05,"net":4182.36,"assets":3870.0,"dep":0.0,"loan":0.0,"comp":"코드 알파 테크","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"","meetNm":"","meetVal":0.0,"crew":["추세 애널리스트"],"furn":["에스프레소 머신","6모니터 트레이딩 데스크"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":-526.91,"gross":722.31,"pay":179.8,"bonus":1069.42,"days":125,"lv":5,"sal":8.0,"loyal":25,"word":"이직 희망","books":["ichimoku"],"items":["glass"]}},"real":-212.68,"sal":25.0,"cnet":-526.37,"dint":1.41,"tr":6,"win":16.7,"mdd":-30.49,"play":"균형 (MA50 추세 · 분산)","look":"gm-black","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"ichimoku":1,"ma":1},"items":{"glass":1,"wrist":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":4,"chaB":{"car":0.003,"loan":0.02,"rate":0.0001,"loyal":0},"trophies":["pnl1","lv3"],"trCount":2,"furnProfit":8.0,"crewLoyalSum":25,"events":4,"bankrupts":0,"curve":[4883.23,4573.42,4519.43,4684.47,4653.53,4318.26,3899.19,3635.11,3495.63,3955.78,4225.88,4052.81,3819.44,4046.24,3943.59,3993.55,4483.5,4494.34,4346.18,4556.3,4449.51,4294.75,4157.61,4157.86,4296.08,4257.32,4125.78,4052.28,4029.45,3967.7,3841.29,4071.72,4118.82,4251.77,4505.1,4397.59,4374.0,4531.62,4496.9,4456.42,4773.15,4966.3,4945.2,4917.37,4673.25,4645.63,4585.41,4617.69,4536.75,4595.05,4602.52,4824.15,4733.42,4737.39,4629.42,4648.27,4843.52,4869.61,4855.56,4813.62,4723.01,4866.71,4799.72,4741.96,4740.68,5026.76,5135.46,5446.76,5601.76,5462.64,5465.65,5549.1,5363.36,5396.69,5448.8,5504.72,5699.77,5871.79,5959.56,5915.35,5671.46,5778.74,5653.46,5597.08,5264.89,5239.31,5006.57,5132.85,5122.42,5454.56,5160.87,5159.7,5282.86,5425.66,5541.65,5394.46,5069.19,4937.1,5000.53,5103.61,4797.42,4849.2,4983.08,4931.28,5176.24,5144.45,5049.48,4843.13,4789.1,4802.92,4641.45,4362.99,4601.49,4461.42,4416.52,4508.87,4546.93,4610.34,4570.57,4601.49,4415.35,4309.28,4337.68,4357.59,4142.27,4182.36],"buys":10,"lastBuys":[{"d":"2026-06-16","what":"가구 에스프레소 머신","amt":360,"cash":1042.67},{"d":"2026-06-18","what":"보조템 발열 손목 팜레스트","amt":145,"cash":1057.69},{"d":"2026-06-24","what":"의상 베이지 트렌치코트","amt":360,"cash":1057.11},{"d":"2026-06-25","what":"세트 탑건 파일럿 세트","amt":320,"cash":840.78},{"d":"2026-07-17","what":"교본 📘 이평선 정배열 교본","amt":450,"cash":1070.34},{"d":"2026-08-12","what":"가구 6모니터 트레이딩 데스크","amt":540,"cash":1019.74}]},"운영팀장":{"nm":"운영팀장","tier":"대표","bal":1058.97,"pnl":253.97,"net":5548.97,"assets":4490.0,"dep":0.0,"loan":0.0,"comp":"그린 오퍼레이션","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"","meetNm":"","meetVal":0.0,"crew":["실적·밸류 리서처"],"furn":["에스프레소 머신"],"cs":{"value":{"nm":"실적·밸류 리서처","pnl":438.12,"gross":1260.3,"pay":224.61,"bonus":597.57,"days":125,"lv":4,"sal":10.0,"loyal":81,"word":"보통","books":["fg"],"items":["cushion"]}},"real":-184.15,"sal":25.0,"cnet":438.12,"dint":0.0,"tr":4,"win":25.0,"mdd":-16.76,"play":"균형 (MA50 추세 · 분산)","look":"gm-beige","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"atr":1,"fg":1},"items":{"cushion":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":4,"chaB":{"car":0.003,"loan":0.02,"rate":0.0001,"loyal":0},"trophies":["pnl1","lv3"],"trCount":2,"furnProfit":0.0,"crewLoyalSum":81,"events":3,"bankrupts":0,"curve":[4863.61,4234.18,4247.44,4541.31,4578.55,4252.44,4192.37,4211.56,4125.27,4624.33,4806.67,4705.11,4552.31,4709.1,4652.83,4690.54,4874.09,4874.76,4792.23,4948.05,4860.87,4765.03,4684.76,4687.6,4787.85,4768.64,4700.75,4660.86,4649.07,4614.58,4544.13,4999.08,5030.12,5119.7,5419.23,5353.55,5341.8,5448.29,5428.57,5403.31,5465.03,5574.15,5562.69,5544.29,5423.83,5409.83,5377.71,5395.39,5354.49,5388.1,5392.0,5521.27,5477.49,5476.58,5419.77,5428.05,5542.79,5553.33,5544.09,5521.87,5476.02,5557.78,5526.28,5494.36,5490.31,5936.21,6000.29,6304.71,6393.45,6321.88,6318.44,6375.24,6280.46,6299.19,6326.36,6358.66,6475.71,6580.13,6633.7,6610.19,6488.27,6548.46,6488.67,6459.66,6285.5,6275.49,6144.95,6224.9,6218.03,6287.37,6138.02,6137.6,6212.17,6295.27,6361.71,6288.12,6109.11,6036.62,6074.35,6136.2,5868.95,5901.11,5984.66,5957.14,6105.39,6088.55,6039.04,5930.64,5901.39,5909.65,5822.34,5597.27,5754.69,5677.68,5652.4,5712.89,5737.26,5778.04,5755.95,5775.52,5672.89,5612.92,5631.5,5644.34,5521.88,5548.97],"buys":7,"lastBuys":[{"d":"2026-06-15","what":"팀원 실적·밸류 리서처","amt":1400,"cash":1526.89},{"d":"2026-06-15","what":"보조템 인체공학 메모리폼 방석","amt":170,"cash":1356.89},{"d":"2026-06-16","what":"세트 월가 트렌치 세트","amt":400,"cash":849.29},{"d":"2026-06-24","what":"가구 에스프레소 머신","amt":360,"cash":1694.47},{"d":"2026-06-30","what":"교본 🛡️ ATR 트레일링 스탑 교본","amt":900,"cash":1133.19},{"d":"2026-08-04","what":"교본 😨 공포·탐욕 역발상 투자","amt":990,"cash":1026.89}]},"디자이너":{"nm":"디자이너","tier":"대표","bal":1057.01,"pnl":22.01,"net":3167.01,"assets":2110.0,"dep":0.0,"loan":0.0,"comp":"픽셀 하버 스튜디오","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"C","meetNm":"문현 소호 회의실","meetVal":1750.0,"crew":[],"furn":["에스프레소 머신"],"cs":{},"real":22.01,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":2,"win":100.0,"mdd":-19.3,"play":"보수 (RSI2 저점 · 6% 익절)","look":"gf-beige","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"glass":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":[],"trCount":0,"furnProfit":0.0,"crewLoyalSum":0,"events":3,"bankrupts":0,"curve":[3911.22,3916.4,3908.91,3898.64,3900.23,3924.61,3326.22,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01,3167.01],"buys":6,"lastBuys":[{"d":"2026-06-15","what":"창업 픽셀 하버 스튜디오","amt":5000.0,"cash":5025.0},{"d":"2026-06-15","what":"회의실 문현 소호 회의실","amt":2500,"cash":1722.07},{"d":"2026-06-15","what":"의상 베이지 트렌치코트","amt":360,"cash":1362.07},{"d":"2026-06-15","what":"가구 에스프레소 머신","amt":360,"cash":1002.07},{"d":"2026-06-24","what":"세트 블랙타이 갈라 세트","amt":610,"cash":813.06},{"d":"2026-06-25","what":"보조템 블루라이트 퀀트 안경","amt":160,"cash":1057.01}]},"QA 팀장":{"nm":"QA 팀장","tier":"사원","bal":12836.51,"pnl":-16.66,"net":12836.51,"assets":0.0,"dep":0.0,"loan":0.0,"comp":"","off":"default","offNm":"오션뷰 대회의실","meet":"","meetNm":"","meetVal":0.0,"crew":[],"furn":[],"cs":{},"real":-16.66,"sal":3150.0,"cnet":0.0,"dint":183.17,"tr":33,"win":39.4,"mdd":-4.46,"play":"보수·초보 (3일 하락 반등 · 4일 만기)","look":"gf-black","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"glass":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":4,"chaB":{"car":0.003,"loan":0.02,"rate":0.0001,"loyal":0},"trophies":["rank1"],"trCount":1,"furnProfit":0.0,"crewLoyalSum":0,"events":0,"bankrupts":0,"curve":[10024.32,9577.71,9589.2,9606.95,9623.33,9669.7,9680.4,9712.4,9745.58,9746.07,9755.39,9788.22,9827.49,9857.55,9895.86,9936.99,10028.73,10039.43,10065.24,10105.49,10159.78,10155.89,10155.38,10181.82,10225.93,10259.36,10240.35,10275.03,10315.07,10337.61,10363.62,10397.87,10430.6,10445.63,10452.86,10468.18,10509.65,10527.48,10585.66,10625.39,10636.67,10668.85,10687.03,10707.34,10733.73,10730.51,10737.26,10764.88,10798.98,10825.99,10856.24,10883.42,10911.12,10958.12,11006.93,11030.73,11032.67,11060.39,11083.72,11100.23,11129.48,11152.24,11183.74,11205.35,11237.64,11256.59,11271.69,11311.19,11322.49,11350.15,11390.21,11412.59,11432.25,11446.86,11477.65,11498.56,11527.19,11550.34,11577.14,11587.97,11622.35,11657.64,11681.0,11701.99,11742.58,11800.0,11763.85,11822.46,11853.93,11895.73,11940.38,11957.4,11994.13,12043.53,12067.45,12124.36,12097.16,12130.2,12162.0,12196.87,12194.08,12223.64,12244.32,12269.57,12307.79,12347.79,12370.84,12384.8,12408.72,12439.05,12439.99,12450.36,12464.7,12502.77,12526.18,12575.95,12605.13,12625.79,12654.51,12682.19,12711.76,12740.54,12773.74,12802.33,12825.92,12836.51],"buys":2,"lastBuys":[{"d":"2026-06-16","what":"보조템 블루라이트 퀀트 안경","amt":160,"cash":3320.96},{"d":"2026-06-16","what":"세트 탑건 파일럿 세트","amt":320,"cash":3000.96}]}}},"9":{"qqq":6.69,"start":"2026-03-16","asOf":"2026-12-11","days":189,"staff":{"수석 고문":{"nm":"수석 고문","tier":"대표","bal":1297.84,"pnl":32.84,"net":2877.84,"assets":1580.0,"dep":0.0,"loan":0.0,"comp":"월가 오션 캐피털","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"","meetNm":"","meetVal":0.0,"crew":[],"furn":["6모니터 트레이딩 데스크"],"cs":{},"real":32.84,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":11,"win":36.4,"mdd":-43.94,"play":"공격·추세 (MA60 눌림 · 20일 돌파)","look":"gm-tux","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"ma":1,"volume":1},"items":{"term":1,"watch":1,"kb":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":[],"trCount":0,"furnProfit":8.0,"crewLoyalSum":0,"events":2,"bankrupts":0,"curve":[5012.36,4995.13,4974.57,5050.38,4613.12,4547.34,4219.07,3987.12,3465.78,3462.32,2832.12,2831.05,2841.66,2851.74,2849.33,2858.44,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84,2877.84],"buys":9,"lastBuys":[{"d":"2026-03-20","what":"보조템 블룸버그 단말기","amt":540,"cash":1042.29},{"d":"2026-03-24","what":"교본 📈 거래량 돌파 매수법","amt":590,"cash":1461.31},{"d":"2026-03-24","what":"보조템 스마트워치","amt":290,"cash":1171.31},{"d":"2026-03-25","what":"보조템 기계식 키보드","amt":200,"cash":1090.31},{"d":"2026-03-26","what":"의상 블랙 턱시도","amt":540,"cash":1036.02},{"d":"2026-03-30","what":"세트 블랙타이 갈라 세트","amt":610,"cash":919.51}]},"초코":{"nm":"초코","tier":"대표","bal":1260.03,"pnl":835.03,"net":4790.03,"assets":3530.0,"dep":0.0,"loan":0.0,"comp":"초코퀀트","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"C","meetNm":"문현 소호 회의실","meetVal":1750.0,"crew":["추세 애널리스트"],"furn":["황금 황소 트로피"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":0.0,"gross":0.0,"pay":0.0,"bonus":0.0,"days":0,"lv":1,"sal":8.0,"loyal":58,"word":"불만","books":[],"items":["cool"]}},"real":835.03,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":78,"win":66.7,"mdd":-18.38,"play":"공격·스윙 (RSI2 반등 · MA20 익절)","look":"gf-crown","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"cool":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":1,"chaB":{"car":0.001,"loan":0.0,"rate":2.5e-05,"loyal":0},"trophies":["pnl1"],"trCount":1,"furnProfit":6.0,"crewLoyalSum":58,"events":4,"bankrupts":0,"curve":[4682.03,4662.33,4607.46,4627.67,4590.71,4547.11,4514.54,4539.47,4411.06,4355.84,4280.7,4327.79,4275.09,4279.01,4324.83,4329.54,4340.67,4347.63,4333.31,4368.59,4377.34,4355.86,4401.73,4403.76,4394.66,4377.71,4401.0,4414.57,4426.48,4382.56,4402.32,4350.44,4471.99,4420.89,4368.77,4643.26,4649.51,4635.65,4569.2,4551.47,4593.41,4583.89,4609.89,4603.28,4691.2,4662.11,4658.34,4701.8,4699.53,4674.41,4650.29,4643.11,4582.57,4619.4,4602.37,4655.51,4711.73,4745.86,4734.89,4779.01,4720.67,4763.37,4823.81,4829.36,4832.28,4828.63,4846.86,4876.15,4988.0,4883.71,4873.23,4856.69,4835.75,4829.08,4740.94,4760.13,4747.81,4861.1,4822.54,4896.35,4921.39,5008.98,5060.53,5053.72,5169.26,5187.55,5251.57,5443.33,5444.81,5449.34,5457.31,5520.95,5466.43,5522.76,5500.41,5517.99,5489.82,5503.63,5501.04,5549.13,5502.2,5534.52,5544.61,5522.12,5525.38,5586.84,5584.81,5630.0,5446.54,5407.26,5377.05,5308.9,5278.64,5268.05,5244.05,5295.8,5340.66,5436.77,5411.25,5393.93,5595.86,5607.58,5683.2,5647.58,5642.06,5635.8,5613.84,5571.72,5568.91,5545.49,5442.84,5454.67,5498.41,5516.14,5523.08,5479.95,5458.03,5450.08,5488.15,5528.01,5564.0,5613.33,5613.7,5534.98,5583.16,5512.1,5262.01,5347.23,5414.04,5444.5,5424.8,5464.87,5507.44,5585.29,5561.99,5583.82,5769.51,5756.82,5868.36,5598.42,5636.58,5615.51,5612.64,5417.67,5476.32,5568.79,5567.32,5615.01,5647.85,5652.48,5593.53,5592.22,5509.82,5434.96,5400.05,5478.48,5471.09,5477.0,5536.65,5669.35,5702.06,5703.85,5692.94,5723.86,5686.15,5682.61,5680.33,5581.56,4790.03],"buys":5,"lastBuys":[{"d":"2026-03-16","what":"창업 초코퀀트","amt":5000.0,"cash":5025.0},{"d":"2026-03-16","what":"보조템 쿨링 패드","amt":320,"cash":1007.09},{"d":"2026-12-11","what":"회의실 문현 소호 회의실","amt":2500,"cash":3040.03},{"d":"2026-12-11","what":"팀원 추세 애널리스트","amt":1100,"cash":1940.03},{"d":"2026-12-11","what":"가구 황금 황소 트로피","amt":680,"cash":1260.03}]},"개발팀장":{"nm":"개발팀장","tier":"대표","bal":2799.67,"pnl":3097.77,"net":9289.67,"assets":6490.0,"dep":0.0,"loan":0.0,"comp":"코드 알파 테크","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"","meetNm":"","meetVal":0.0,"crew":["추세 애널리스트","실적·밸류 리서처"],"furn":["6모니터 트레이딩 데스크","에스프레소 머신"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":3736.8,"gross":9290.9,"pay":366.65,"bonus":5187.45,"days":188,"lv":8,"sal":8.0,"loyal":81,"word":"보통","books":["ichimoku"],"items":["glass"]},"value":{"nm":"실적·밸류 리서처","pnl":-420.99,"gross":-219.23,"pay":88.43,"bonus":113.33,"days":58,"lv":3,"sal":10.0,"loyal":25,"word":"이직 희망","books":["ma"],"items":["wrist"]}},"real":-220.71,"sal":25.0,"cnet":3318.48,"dint":51.9,"tr":28,"win":39.3,"mdd":-32.56,"play":"균형 (MA50 추세 · 분산)","look":"gm-black","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"ichimoku":1,"ma":1},"items":{"glass":1,"wrist":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":["pnl1","lv3","pnl5","rank1","tlv7","lv5"],"trCount":6,"furnProfit":8.0,"crewLoyalSum":106,"events":5,"bankrupts":0,"curve":[4873.45,4573.77,4457.36,4448.7,4348.85,4432.83,4436.69,4507.65,4337.48,4209.76,4127.82,4263.0,4326.51,4381.78,4398.02,4420.2,4822.8,4963.26,4632.16,4827.99,5138.92,5635.14,5742.96,5905.49,5839.99,5767.24,6098.4,5973.81,6330.91,6334.28,6138.53,6611.08,6826.16,7120.9,7038.45,7511.39,8045.97,7946.92,8620.13,8761.99,8321.16,8683.78,8861.93,8314.01,8212.2,8004.67,8813.38,8934.3,9245.67,9872.68,9886.54,10237.89,10498.13,10694.08,10989.94,10980.46,10632.99,9636.69,10338.14,9819.63,9129.77,9896.56,10105.37,11141.04,10295.41,10052.14,10816.39,10692.51,9877.38,9749.42,10210.93,9641.67,10267.21,10929.42,10234.0,9569.78,10148.43,9726.75,9755.76,10476.27,10456.61,10094.01,10788.76,10702.87,10338.99,10049.23,9996.95,10322.53,10174.1,9729.34,9511.74,9406.02,9209.03,8828.03,9612.3,9709.64,10184.2,10873.34,10525.91,10456.14,10929.92,10903.25,10773.25,11058.97,11576.41,11480.08,11363.6,10721.98,10604.7,10412.27,10524.59,10297.44,10407.32,10442.92,10966.16,10655.49,10661.79,10323.53,10211.81,10727.65,10753.2,10660.98,10530.09,10301.84,10667.51,10572.63,10401.84,10367.43,10959.68,11184.12,11858.97,12218.91,11883.43,11923.66,12113.09,11615.9,11915.42,12082.48,12222.13,12994.71,13430.93,13639.94,13518.88,12898.85,13243.35,12879.3,12730.62,11886.61,11815.25,11189.1,11522.13,11505.59,11788.47,11104.44,11099.35,11401.29,11730.94,12008.47,11682.02,10976.41,10665.63,10818.18,11362.73,10672.34,10785.07,11112.9,11001.65,11592.59,11513.84,11302.12,10811.02,10670.69,10699.61,10304.24,9691.41,10257.36,9945.38,9842.96,10065.85,10154.9,10290.53,10202.76,10276.87,9845.58,9594.85,9664.0,9707.54,9198.36,9289.67],"buys":11,"lastBuys":[{"d":"2026-03-17","what":"세트 탑건 파일럿 세트","amt":320,"cash":804.19},{"d":"2026-04-08","what":"가구 에스프레소 머신","amt":360,"cash":1160.36},{"d":"2026-04-08","what":"보조템 발열 손목 팜레스트","amt":145,"cash":1015.36},{"d":"2026-04-10","what":"의상 베이지 트렌치코트","amt":360,"cash":802.87},{"d":"2026-04-15","what":"교본 📘 이평선 정배열 교본","amt":450,"cash":1096.82},{"d":"2026-09-21","what":"팀원 실적·밸류 리서처","amt":1400,"cash":1369.81}]},"운영팀장":{"nm":"운영팀장","tier":"대표","bal":3856.83,"pnl":3229.67,"net":8906.83,"assets":5050.0,"dep":0.0,"loan":0.0,"comp":"그린 오퍼레이션","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"","meetNm":"","meetVal":0.0,"crew":["실적·밸류 리서처"],"furn":["에스프레소 머신"],"cs":{"value":{"nm":"실적·밸류 리서처","pnl":3382.92,"gross":6114.71,"pay":358.88,"bonus":2372.91,"days":188,"lv":6,"sal":10.0,"loyal":81,"word":"보통","books":["fg"],"items":["cushion"]}},"real":-153.33,"sal":25.0,"cnet":3383.0,"dint":24.67,"tr":38,"win":28.9,"mdd":-18.92,"play":"균형 (MA50 추세 · 분산)","look":"gm-beige","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"atr":1,"fg":1},"items":{"cushion":1},"equity":{"초코":{"pct":10,"cost":500.0}},"eqEarn":0.0,"insPaid":78.11,"insGot":375.6,"maint":0.0,"cha":4,"chaB":{"car":0.003,"loan":0.02,"rate":0.0001,"loyal":0},"trophies":["pnl1","lv3","pnl5"],"trCount":3,"furnProfit":0.0,"crewLoyalSum":81,"events":12,"bankrupts":0,"curve":[4827.82,4423.32,4339.93,4355.94,4300.24,4378.0,4414.15,4514.25,4459.91,4387.53,4310.21,4481.3,4557.79,4584.95,4626.66,4624.95,5174.21,5266.72,5295.64,5404.03,5619.1,5782.64,5835.36,5904.14,5861.7,5816.59,6291.24,5739.94,5928.76,5931.22,6083.62,6145.6,6242.74,6344.99,6323.8,6476.19,6721.75,6695.57,7000.78,7061.43,6933.96,7347.63,7416.67,7245.32,7192.43,7115.44,7357.58,7391.18,7469.66,7687.27,7676.03,7801.44,7910.29,8047.41,8051.27,8089.65,7948.89,7358.03,7550.72,7404.61,7205.7,7691.53,7765.17,8218.49,7996.17,7898.6,8248.25,8210.74,7859.93,7809.45,7905.97,7762.34,8452.35,8751.23,8563.86,8327.84,8598.89,8441.93,8427.04,8694.56,8666.63,8525.66,8855.81,8830.61,8679.28,8553.3,8531.62,8664.18,8595.62,8408.73,8328.06,8279.86,8202.6,8036.57,8327.14,8315.99,8524.24,9061.03,8932.37,8921.31,9115.67,9098.29,9049.96,9154.77,9366.23,9334.43,9286.39,9062.78,9033.83,8967.73,9012.03,8938.14,8998.05,9019.32,9537.83,9452.54,9443.23,9310.35,9308.68,9542.98,9551.17,9525.81,9481.67,9393.72,9557.81,9493.41,9430.96,9401.44,9723.63,9828.27,10357.62,10507.9,10374.56,10397.25,10488.65,10268.77,10302.6,10383.18,10440.03,10647.17,10818.02,10907.45,10821.04,10581.27,10736.62,10592.35,10531.83,10191.22,10179.16,9907.53,10068.66,10052.7,10194.73,9907.28,9912.28,10037.01,10179.95,10289.39,10161.13,9815.18,9682.57,9745.63,9851.44,9353.73,9403.04,9572.28,9534.25,9792.98,9751.78,9677.17,9477.96,9416.26,9416.51,9241.35,8843.98,9119.47,9005.98,8957.03,9059.71,9102.71,9163.94,9142.97,9166.37,9004.76,8904.37,9078.88,9093.55,8857.75,8906.83],"buys":8,"lastBuys":[{"d":"2026-03-16","what":"보조템 인체공학 메모리폼 방석","amt":170,"cash":1345.79},{"d":"2026-03-17","what":"세트 월가 트렌치 세트","amt":400,"cash":940.46},{"d":"2026-03-26","what":"가구 에스프레소 머신","amt":360,"cash":1266.89},{"d":"2026-04-06","what":"교본 🛡️ ATR 트레일링 스탑 교본","amt":900,"cash":1111.72},{"d":"2026-04-15","what":"교본 😨 공포·탐욕 역발상 투자","amt":990,"cash":1057.74},{"d":"2026-04-23","what":"지분 초코 10%","amt":500,"cash":1529.94}]},"디자이너":{"nm":"디자이너","tier":"대표","bal":1154.32,"pnl":-40.68,"net":3264.32,"assets":2110.0,"dep":0.0,"loan":0.0,"comp":"픽셀 하버 스튜디오","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"C","meetNm":"문현 소호 회의실","meetVal":1750.0,"crew":[],"furn":["에스프레소 머신"],"cs":{},"real":-40.68,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":2,"win":0.0,"mdd":-16.52,"play":"보수 (RSI2 저점 · 6% 익절)","look":"gf-beige","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":[],"trCount":0,"furnProfit":0.0,"crewLoyalSum":0,"events":3,"bankrupts":0,"curve":[3910.22,3905.62,3892.56,3898.12,3890.32,3881.74,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32,3264.32],"buys":5,"lastBuys":[{"d":"2026-03-16","what":"창업 픽셀 하버 스튜디오","amt":5000.0,"cash":5025.0},{"d":"2026-03-16","what":"회의실 문현 소호 회의실","amt":2500,"cash":1725.94},{"d":"2026-03-16","what":"의상 베이지 트렌치코트","amt":360,"cash":1365.94},{"d":"2026-03-16","what":"가구 에스프레소 머신","amt":360,"cash":1005.94},{"d":"2026-03-24","what":"세트 블랙타이 갈라 세트","amt":610,"cash":1154.32}]},"QA 팀장":{"nm":"QA 팀장","tier":"사원","bal":14411.52,"pnl":-119.24,"net":14411.52,"assets":0.0,"dep":0.0,"loan":0.0,"comp":"","off":"default","offNm":"오션뷰 대회의실","meet":"","meetNm":"","meetVal":0.0,"crew":[],"furn":[],"cs":{},"real":-119.24,"sal":4725.0,"cnet":0.0,"dint":299.57,"tr":50,"win":42.0,"mdd":-4.58,"play":"보수·초보 (3일 하락 반등 · 4일 만기)","look":"gf-black","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"glass":1},"equity":{},"eqEarn":0.0,"insPaid":13.81,"insGot":0.0,"maint":0.0,"cha":4,"chaB":{"car":0.003,"loan":0.02,"rate":0.0001,"loyal":0},"trophies":["rank1"],"trCount":1,"furnProfit":0.0,"crewLoyalSum":0,"events":1,"bankrupts":0,"curve":[10021.57,9562.18,9573.93,9595.24,9598.8,9621.8,9641.36,9667.27,9698.44,9720.34,9761.29,9787.03,9815.52,9841.91,9864.71,9883.65,9898.64,9929.87,9945.24,9976.11,9990.71,10010.4,10037.64,10066.77,10090.64,10112.14,10145.08,10181.11,10201.48,10229.82,10254.88,10276.11,10305.49,10329.49,10343.93,10374.31,10432.16,10450.05,10471.46,10507.92,10537.13,10560.87,10617.83,10596.24,10623.06,10668.32,10704.06,10728.84,10766.97,10770.61,10811.01,10834.5,10839.23,10886.88,10914.2,10955.3,10983.85,11017.39,11032.96,11071.57,11051.67,11088.59,11113.24,11141.31,11169.75,11193.96,11219.49,11247.96,11277.21,11256.95,11300.88,11312.39,11335.81,11352.37,11382.84,11417.13,11445.97,11480.23,11518.75,11597.52,11609.33,11635.58,11675.89,11731.74,11726.05,11723.66,11750.39,11796.5,11830.89,11807.52,11843.75,11886.16,11908.4,11934.63,11970.37,12004.34,12017.92,12022.52,12036.46,12080.48,12097.3,12160.54,12202.46,12211.68,12244.93,12262.08,12281.68,12308.34,12300.98,12305.13,12333.19,12368.7,12396.06,12427.14,12454.73,12482.9,12533.14,12585.41,12609.04,12607.83,12635.94,12659.02,12674.3,12704.16,12726.6,12759.1,12780.29,12813.67,12831.84,12845.62,12887.21,12896.68,12924.76,12966.99,12989.07,13008.05,13021.22,13052.8,13073.15,13102.27,13125.18,13152.23,13161.12,13196.85,13233.63,13256.83,13277.34,13320.13,13382.13,13337.44,13400.73,13433.13,13477.21,13524.47,13540.42,13578.69,13631.3,13655.07,13716.23,13682.16,13716.34,13749.07,13785.28,13778.97,13809.18,13829.37,13854.71,13894.72,13936.73,13959.52,13972.05,13995.81,14026.83,14024.65,14033.16,14046.13,14072.07,14095.28,14148.27,14177.67,14198.72,14227.66,14255.58,14285.35,14314.35,14347.69,14376.52,14400.42,14411.52],"buys":2,"lastBuys":[{"d":"2026-03-17","what":"보조템 블루라이트 퀀트 안경","amt":160,"cash":3321.77},{"d":"2026-03-17","what":"세트 탑건 파일럿 세트","amt":320,"cash":3001.77}]}}},"12":{"qqq":2.4,"start":"2025-12-11","asOf":"2026-12-11","days":252,"staff":{"수석 고문":{"nm":"수석 고문","tier":"대표","bal":1235.49,"pnl":-29.51,"net":2815.49,"assets":1580.0,"dep":0.0,"loan":0.0,"comp":"월가 오션 캐피털","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"","meetNm":"","meetVal":0.0,"crew":[],"furn":["6모니터 트레이딩 데스크"],"cs":{},"real":-29.51,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":8,"win":25.0,"mdd":-44.27,"play":"공격·추세 (MA60 눌림 · 20일 돌파)","look":"gm-tux","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"ma":1,"volume":1},"items":{"watch":1,"kb":1,"term":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":[],"trCount":0,"furnProfit":8.0,"crewLoyalSum":0,"events":2,"bankrupts":0,"curve":[5011.9,4989.39,4997.26,4970.92,4926.49,4963.19,4978.29,5007.09,5007.48,5017.38,4998.42,4479.9,4471.27,3905.5,3877.84,3909.53,3925.81,3918.54,3902.74,3283.46,3250.65,3333.37,3377.49,3370.09,3332.19,3380.09,2887.16,2879.35,2796.16,2800.82,2808.11,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49,2815.49],"buys":9,"lastBuys":[{"d":"2025-12-29","what":"보조템 스마트워치","amt":290,"cash":1247.3},{"d":"2025-12-29","what":"보조템 기계식 키보드","amt":200,"cash":1047.3},{"d":"2025-12-31","what":"의상 블랙 턱시도","amt":540,"cash":923.1},{"d":"2026-01-09","what":"세트 블랙타이 갈라 세트","amt":610,"cash":907.59},{"d":"2026-01-21","what":"보조템 블룸버그 단말기","amt":540,"cash":1018.45},{"d":"2026-01-23","what":"교본 📈 거래량 돌파 매수법","amt":590,"cash":1007.17}]},"초코":{"nm":"초코","tier":"대표","bal":2797.23,"pnl":4672.23,"net":11355.23,"assets":8558.0,"dep":0.0,"loan":0.0,"comp":"초코퀀트","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"","meetNm":"","meetVal":0.0,"crew":["추세 애널리스트","공시·뉴스 막내","실적·밸류 리서처"],"furn":["황금 황소 트로피","VIP 가죽 소파"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":3438.07,"gross":9906.2,"pay":447.11,"bonus":6021.02,"days":241,"lv":8,"sal":8.0,"loyal":84,"word":"보통","books":["vcp"],"items":["cool"]},"intern3":{"nm":"공시·뉴스 막내","pnl":136.82,"gross":787.33,"pay":169.27,"bonus":481.24,"days":150,"lv":4,"sal":6.0,"loyal":72,"word":"보통","books":[],"items":[]},"value":{"nm":"실적·밸류 리서처","pnl":-322.13,"gross":228.79,"pay":158.01,"bonus":392.91,"days":91,"lv":4,"sal":10.0,"loyal":29,"word":"이직 희망","books":[],"items":[]}},"real":1414.71,"sal":25.0,"cnet":3257.52,"dint":0.0,"tr":105,"win":68.6,"mdd":-35.22,"play":"공격·스윙 (RSI2 반등 · MA20 익절)","look":"gf-crown","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"vcp":1},"items":{"cool":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":["pnl1","lv3","pnl5","lv5","tlv7","rank1"],"trCount":6,"furnProfit":6.0,"crewLoyalSum":185,"events":6,"bankrupts":0,"curve":[4685.65,4717.03,4718.68,4726.94,4684.41,4682.51,4672.07,4696.82,4691.72,4695.14,4703.35,4669.3,4632.35,4549.65,4572.7,4915.83,5062.8,5061.01,5016.21,5549.52,5651.3,5676.64,5534.55,5598.9,5575.78,5344.53,5604.06,5796.45,5841.21,5954.9,6376.55,6424.89,6399.85,6183.07,6364.45,6213.95,6060.26,5861.28,6178.69,6049.76,6029.26,6114.5,5840.91,5892.67,5893.45,6008.42,5941.0,6071.97,5856.31,5954.81,6311.29,6076.94,6114.01,6245.08,6103.11,6515.22,6450.0,6213.09,6370.3,6360.79,6368.75,6150.08,6066.93,6233.77,6283.02,6106.28,6075.46,5888.0,5893.94,5809.27,5844.53,5519.49,5365.47,5218.74,5362.47,5385.86,5392.95,5436.63,5438.1,5761.47,5899.2,5923.1,6164.25,6541.95,6848.87,6992.12,6418.88,6350.31,6264.0,6874.82,6765.03,7190.8,7146.97,6932.53,7029.85,7386.42,7602.53,7510.67,8158.56,8628.6,8591.06,9023.57,9100.04,8898.38,9239.89,9747.11,9257.63,9207.43,8987.88,9517.68,9634.98,9788.06,10341.52,10272.6,10767.33,10830.7,11121.4,11290.6,11274.23,11158.93,10531.37,11156.23,10761.35,10131.55,10716.58,10996.22,11620.1,10924.83,10551.6,11239.07,11133.57,10552.26,10316.47,10648.88,10141.86,11115.83,11789.54,11126.03,10489.26,11059.04,10741.04,10778.94,11488.61,11648.92,11288.01,11826.0,11778.29,11541.59,11229.27,11329.43,12110.97,11966.85,11488.9,11250.95,11256.59,10979.82,10592.25,11179.73,11352.49,11803.47,12499.31,12090.09,12059.98,12615.62,12478.63,12335.35,12692.11,13266.13,13248.16,13206.13,12457.19,12048.49,11784.49,12161.76,11916.69,12100.6,12138.16,12823.32,12590.51,12596.99,12348.27,12395.42,13195.15,13509.91,13488.68,13456.84,13112.28,13582.96,13390.48,13180.02,13128.44,14075.04,14700.21,15462.88,15996.24,15551.04,15561.96,15883.87,15167.85,15253.84,15387.72,15617.94,16323.43,16984.03,17344.33,17178.59,16206.83,16622.21,16077.06,15451.13,14647.7,14681.19,13867.78,14275.65,14312.69,14718.61,13916.37,13887.17,14291.67,14949.6,15587.48,15250.41,14045.55,13662.99,13854.87,14178.25,13106.83,13345.28,13921.16,13749.55,14593.84,14488.37,14163.95,13435.48,13251.0,13267.88,12684.65,11848.78,12611.42,12177.23,12050.39,12380.59,12599.4,12777.37,12685.71,12774.79,12175.84,11805.22,11910.47,11973.63,11235.48,11355.23],"buys":9,"lastBuys":[{"d":"2026-01-28","what":"가구 황금 황소 트로피","amt":680,"cash":1009.87},{"d":"2026-04-14","what":"교본 ⚡ VCP 변동성 축소 비급","amt":680,"cash":1038.28},{"d":"2026-04-17","what":"의상 실버 쓰리피스","amt":900,"cash":888.22},{"d":"2026-05-08","what":"팀원 공시·뉴스 막내","amt":830,"cash":1559.5},{"d":"2026-06-01","what":"가구 VIP 가죽 소파","amt":990,"cash":1112.97},{"d":"2026-08-04","what":"팀원 실적·밸류 리서처","amt":1400,"cash":1412.95}]},"개발팀장":{"nm":"개발팀장","tier":"대표","bal":3642.65,"pnl":3930.27,"net":10692.65,"assets":7050.0,"dep":0.0,"loan":0.0,"comp":"코드 알파 테크","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"","meetNm":"","meetVal":0.0,"crew":["추세 애널리스트","실적·밸류 리서처"],"furn":["에스프레소 머신","6모니터 트레이딩 데스크"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":3553.24,"gross":9813.65,"pay":448.77,"bonus":5811.64,"days":251,"lv":8,"sal":8.0,"loyal":81,"word":"보통","books":["ichimoku"],"items":["glass"]},"value":{"nm":"실적·밸류 리서처","pnl":397.93,"gross":1627.74,"pay":255.81,"bonus":974.0,"days":139,"lv":5,"sal":10.0,"loyal":80,"word":"보통","books":["ma"],"items":["wrist"]}},"real":-24.68,"sal":25.0,"cnet":3954.95,"dint":62.37,"tr":25,"win":40.0,"mdd":-33.0,"play":"균형 (MA50 추세 · 분산)","look":"gm-black","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"ichimoku":1,"ma":1},"items":{"glass":1,"wrist":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":["pnl1","lv3","pnl5","lv5","tlv7"],"trCount":5,"furnProfit":8.0,"crewLoyalSum":161,"events":5,"bankrupts":0,"curve":[4869.04,4606.35,4562.14,4584.83,4426.55,4600.43,4627.73,4555.75,4615.88,4667.37,4662.94,4605.76,4575.29,4505.09,4509.04,4642.36,4480.0,4492.7,4445.62,4604.9,4595.86,4584.58,4466.54,4532.77,4517.13,4360.13,4813.69,4930.76,4968.54,5029.76,5169.06,5259.65,5180.25,4996.82,5118.78,4980.31,4869.6,4764.5,4945.66,5021.41,4990.47,5046.92,4871.13,4904.52,4896.89,5006.51,4967.44,5054.94,4945.29,5041.95,5503.71,5374.13,5362.1,5378.66,5268.7,5437.64,5396.58,5248.87,5405.03,5409.98,5398.27,5231.97,5175.81,5297.04,5346.27,5203.35,5170.36,5032.41,5070.86,5020.59,5045.0,4871.25,4733.86,4681.41,4801.82,4846.36,4849.77,4871.26,4870.99,5162.23,5279.26,5312.13,5506.3,5834.51,6124.62,6236.58,6528.21,6465.68,6390.9,6999.96,6904.29,7355.04,7375.29,7125.53,7401.46,7670.18,7989.43,7897.3,8318.82,8889.69,8780.76,9532.51,9685.95,9308.84,9696.26,10202.62,9549.99,9344.16,9145.16,9822.09,9884.72,10066.61,10743.47,10677.16,11015.2,11113.21,11330.64,11523.99,11492.57,11271.18,10397.2,11356.14,10832.37,10115.71,10864.39,11106.91,11921.55,11076.26,10777.52,11560.86,11464.76,10805.38,10686.44,11206.77,10681.06,11383.46,12361.72,11725.7,10950.76,11618.12,11214.18,11338.09,12095.37,12171.23,11690.63,12307.54,12069.14,11601.16,11205.08,11192.31,11645.22,11504.83,11048.17,10797.95,10703.79,10508.06,10086.86,10678.73,10738.83,11504.27,12190.09,11810.3,11745.19,12277.11,12172.66,12023.26,12327.23,12878.46,12812.09,12711.2,12005.59,11941.21,11755.5,11847.8,11627.36,11796.76,11823.74,12454.89,12221.38,12214.56,11888.57,11937.71,12514.45,12575.66,12526.07,12387.47,12124.82,12551.93,12410.86,12221.75,12193.3,13131.8,13429.96,14243.65,14675.56,14282.42,14270.65,14544.44,13987.59,14080.07,14235.46,14426.23,15003.79,15520.25,15786.93,15650.52,14912.18,15248.78,14877.33,14711.22,13787.3,13708.61,12997.65,13355.56,13354.57,13684.24,12895.81,12879.67,13520.69,13931.05,14269.24,13873.98,13038.62,12653.17,12822.11,13131.52,12296.67,12438.27,12835.7,12688.77,13392.61,13299.07,13028.52,12439.26,12272.74,12279.97,11817.65,11103.66,11806.94,11473.35,11342.12,11616.2,11703.4,11884.4,11808.43,11885.23,11378.2,11068.02,11146.36,11206.76,10576.9,10692.65],"buys":11,"lastBuys":[{"d":"2025-12-19","what":"보조템 발열 손목 팜레스트","amt":145,"cash":1082.08},{"d":"2025-12-22","what":"세트 탑건 파일럿 세트","amt":320,"cash":814.43},{"d":"2025-12-23","what":"교본 📘 이평선 정배열 교본","amt":450,"cash":1060.51},{"d":"2026-01-06","what":"의상 베이지 트렌치코트","amt":360,"cash":978.05},{"d":"2026-02-18","what":"가구 6모니터 트레이딩 데스크","amt":540,"cash":1009.84},{"d":"2026-05-26","what":"팀원 실적·밸류 리서처","amt":1400,"cash":1307.82}]},"운영팀장":{"nm":"운영팀장","tier":"대표","bal":4400.29,"pnl":3982.76,"net":9730.29,"assets":5330.0,"dep":0.0,"loan":0.0,"comp":"그린 오퍼레이션","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"","meetNm":"","meetVal":0.0,"crew":["실적·밸류 리서처"],"furn":["에스프레소 머신"],"cs":{"value":{"nm":"실적·밸류 리서처","pnl":4125.89,"gross":7837.95,"pay":495.89,"bonus":3216.17,"days":251,"lv":7,"sal":10.0,"loyal":81,"word":"보통","books":["fg"],"items":["cushion"]}},"real":-143.28,"sal":25.0,"cnet":4126.04,"dint":12.48,"tr":45,"win":37.8,"mdd":-19.17,"play":"균형 (MA50 추세 · 분산)","look":"gm-beige","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"atr":1,"fg":1},"items":{"cushion":1},"equity":{"초코":{"pct":10,"cost":1162.0}},"eqEarn":489.68,"insPaid":102.11,"insGot":374.48,"maint":0.0,"cha":4,"chaB":{"car":0.003,"loan":0.02,"rate":0.0001,"loyal":0},"trophies":["pnl1","lv3","pnl5","tlv7","lv5"],"trCount":5,"furnProfit":0.0,"crewLoyalSum":81,"events":11,"bankrupts":0,"curve":[4866.03,4292.24,4272.38,4278.45,4162.39,4281.6,4367.7,4379.24,4414.76,4439.88,4439.49,4412.93,4389.55,4345.9,4376.26,4489.63,4912.59,4908.78,4861.22,5010.96,5014.52,5003.81,4933.62,5034.56,5040.55,4950.67,5120.01,5205.23,5228.8,5260.41,5365.34,5440.97,5402.43,5302.38,5386.54,5310.66,5263.61,5210.72,5334.26,5666.12,5650.24,5692.69,5616.75,5624.27,5608.2,5667.88,5646.91,5705.9,5645.36,5703.3,5854.63,5787.67,5769.5,5774.72,5697.43,5804.33,5786.48,5694.04,5770.76,5767.86,5766.08,5689.17,5662.17,5725.75,5752.04,5689.5,5674.54,5606.95,5628.03,5602.97,5616.17,5529.89,5460.27,5433.12,5503.19,5528.42,5529.82,5541.64,5540.92,5825.75,5891.6,5903.44,6007.12,6474.68,6639.75,6693.95,6857.8,6827.41,6796.77,7005.57,6955.64,7257.66,7268.01,7156.25,7300.55,7428.48,7603.32,7557.5,7845.43,8203.84,8138.93,8605.13,8733.81,8481.48,8681.04,8708.57,8482.46,8397.67,8286.28,8607.7,8664.12,9066.23,9315.36,9273.11,9470.38,9727.44,9987.35,9988.47,9993.63,9840.13,8897.84,9263.45,8950.89,8643.56,9202.74,9304.78,8707.1,8486.5,8364.65,8746.23,8735.01,8280.78,8269.58,8393.31,8201.84,8630.96,9286.47,9043.62,8720.53,8996.9,8780.25,8813.91,9152.93,9149.56,8970.06,9254.37,9179.31,8994.81,8851.15,8843.63,9079.38,9030.7,8866.63,8744.72,8644.33,8572.97,8393.33,8690.37,8643.69,8861.87,9413.46,9249.61,9230.3,9542.64,9536.53,9485.46,9572.29,9853.92,9803.36,9745.99,9502.96,9507.85,9436.51,9519.75,9423.17,9481.6,9532.37,9858.05,9787.82,9780.17,9612.95,9563.19,9906.7,9862.37,9803.71,9749.89,9639.16,9825.11,9797.4,9716.13,9709.34,10055.98,10174.78,10776.21,10951.26,10860.89,10904.71,10985.97,10786.75,10841.55,11220.89,11293.93,11543.62,11753.43,11897.5,11798.6,11499.44,11669.61,11494.47,11427.06,10968.25,10907.22,10612.95,10773.51,10783.74,10910.34,10606.99,10603.94,10874.93,11019.16,11147.46,11023.63,10672.52,10521.78,10591.53,10719.2,10182.9,10228.48,10388.65,10351.97,10626.37,10588.36,10507.87,10298.29,10240.19,10247.21,10055.48,9617.06,9908.9,9802.92,9762.54,9880.09,9916.2,9960.39,9936.0,9969.63,9790.77,9674.87,9918.36,9938.35,9684.11,9730.29],"buys":8,"lastBuys":[{"d":"2025-12-11","what":"보조템 인체공학 메모리폼 방석","amt":170,"cash":1345.6},{"d":"2025-12-12","what":"세트 월가 트렌치 세트","amt":400,"cash":836.02},{"d":"2025-12-23","what":"가구 에스프레소 머신","amt":360,"cash":1281.3},{"d":"2026-01-15","what":"교본 🛡️ ATR 트레일링 스탑 교본","amt":900,"cash":1123.52},{"d":"2026-02-12","what":"교본 😨 공포·탐욕 역발상 투자","amt":990,"cash":1042.46},{"d":"2026-06-15","what":"지분 초코 10%","amt":1162,"cash":1792.89}]},"디자이너":{"nm":"디자이너","tier":"대표","bal":1015.08,"pnl":-19.92,"net":3125.08,"assets":2110.0,"dep":0.0,"loan":0.0,"comp":"픽셀 하버 스튜디오","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"C","meetNm":"문현 소호 회의실","meetVal":1750.0,"crew":[],"furn":["에스프레소 머신"],"cs":{},"real":-19.92,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":2,"win":50.0,"mdd":-20.21,"play":"보수 (RSI2 저점 · 6% 익절)","look":"gf-beige","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"glass":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":[],"trCount":0,"furnProfit":0.0,"crewLoyalSum":0,"events":3,"bankrupts":0,"curve":[3912.11,3902.83,3913.68,3916.69,3741.5,3737.91,3734.73,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08,3125.08],"buys":6,"lastBuys":[{"d":"2025-12-11","what":"창업 픽셀 하버 스튜디오","amt":5000.0,"cash":5025.0},{"d":"2025-12-11","what":"회의실 문현 소호 회의실","amt":2500,"cash":1724.57},{"d":"2025-12-11","what":"의상 베이지 트렌치코트","amt":360,"cash":1364.57},{"d":"2025-12-11","what":"가구 에스프레소 머신","amt":360,"cash":1004.57},{"d":"2025-12-17","what":"보조템 블루라이트 퀀트 안경","amt":160,"cash":1224.81},{"d":"2025-12-22","what":"세트 블랙타이 갈라 세트","amt":610,"cash":1015.08}]},"QA 팀장":{"nm":"QA 팀장","tier":"사원","bal":16213.11,"pnl":-131.85,"net":16213.11,"assets":0.0,"dep":0.0,"loan":0.0,"comp":"","off":"default","offNm":"오션뷰 대회의실","meet":"","meetNm":"","meetVal":0.0,"crew":[],"furn":[],"cs":{},"real":-131.85,"sal":6300.0,"cnet":0.0,"dint":434.22,"tr":68,"win":45.6,"mdd":-4.46,"play":"보수·초보 (3일 하락 반등 · 4일 만기)","look":"gf-black","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"glass":1},"equity":{},"eqEarn":0.0,"insPaid":28.93,"insGot":119.68,"maint":0.0,"cha":4,"chaB":{"car":0.003,"loan":0.02,"rate":0.0001,"loyal":0},"trophies":["rank1"],"trCount":1,"furnProfit":0.0,"crewLoyalSum":0,"events":4,"bankrupts":0,"curve":[10020.63,9573.25,9613.54,9644.81,9686.99,9708.13,9735.25,9770.06,9802.7,9833.34,9860.39,9891.53,9914.01,9937.1,9977.18,9998.27,10049.96,10071.44,10090.58,10116.14,10133.53,10150.72,10163.6,10187.61,10209.31,10217.86,10264.78,10299.48,10332.61,10358.73,10384.5,10412.6,10445.85,10487.61,10531.03,10564.57,10565.68,10590.4,10617.43,10649.16,10666.09,10673.77,10706.24,10746.31,10778.89,10812.9,10828.06,10864.39,10862.91,10890.47,10926.34,10959.65,10966.5,11014.75,10982.53,11051.59,11032.84,11049.5,11064.85,11098.22,11130.55,11147.79,11172.36,11209.03,11229.46,11239.62,11260.37,11260.29,11283.03,11301.74,11327.88,11360.19,11381.54,11425.25,11451.11,11480.28,11506.97,11529.45,11547.42,11560.77,11593.12,11606.9,11638.83,11651.71,11670.57,11698.25,11728.13,11751.89,11772.88,11807.14,11844.99,11864.6,11893.54,11918.66,11939.32,11969.48,11993.36,12006.19,12037.48,12100.59,12117.41,12138.31,12176.68,12206.62,12230.24,12292.23,12263.29,12290.41,12338.83,12376.33,12401.14,12441.41,12441.72,12484.62,12507.93,12509.54,12560.76,12588.51,12632.17,12661.33,12696.32,12710.45,12751.17,12724.56,12763.31,12788.09,12816.56,12845.42,12869.73,12895.47,12924.35,12954.08,12931.54,12976.71,12987.64,13011.22,13027.69,13058.6,13093.47,13122.68,13157.52,13196.67,13277.27,13289.03,13315.57,13356.51,13413.38,13407.16,13404.36,13431.36,13478.19,13513.03,13488.75,13525.68,13569.05,13590.19,13616.66,13653.96,13689.25,13701.28,13703.08,13715.55,13762.26,13778.02,13846.61,13890.95,13898.05,13932.51,13948.65,13967.56,13994.44,13982.56,13983.86,14012.34,14049.27,14076.95,14108.93,14136.92,14165.57,14219.27,14275.3,14298.8,14294.01,14322.6,14345.48,14359.52,14390.08,14412.23,14431.76,14452.43,14486.91,14504.17,14516.44,14560.29,14567.74,14596.28,14640.79,14662.55,14680.81,14692.5,14724.98,14744.8,14774.5,14797.2,14824.57,14831.45,14868.54,14906.79,14929.77,14949.7,14994.73,15061.38,15008.17,15076.27,15109.64,15156.16,15206.27,15221.14,15246.18,15302.23,15325.92,15391.46,15350.23,15385.52,15419.19,15456.81,15446.76,15477.66,15497.31,15522.76,15564.66,15608.83,15631.41,15642.52,15666.18,15697.95,15692.74,15699.41,15711.03,15752.57,15775.62,15831.92,15862.32,15881.74,15911.53,15939.98,15970.87,16000.74,16156.56,16186.47,16209.16,16213.11],"buys":2,"lastBuys":[{"d":"2025-12-12","what":"보조템 블루라이트 퀀트 안경","amt":160,"cash":3320.82},{"d":"2025-12-12","what":"세트 탑건 파일럿 세트","amt":320,"cash":3000.82}]}}}};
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
