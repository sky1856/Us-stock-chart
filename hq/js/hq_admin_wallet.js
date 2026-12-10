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
  /* ══ 🧪 임직원 시뮬레이션 — 3·6·9·12개월 결과 (2026-12-10 최신 시세로 재생성 · 시세 기준일 2026-12-09) ═════
     · 팀원 운용액 = 내 총순자산 연동(회사 전체 2.6~6.0배) · 교본/레벨 대칭 캡처 · 창업비 5,000 G(재생성 기준값)
     work/simfull/sim_full_p9.py 엔진(CO_PRICE9=5000) — 8차 최신 가격·버프·등급표(hq/index.html)를 그대로 옮겨
     일급·은행(예금·정기예금·대출·하락장 보험)·창업·사무실 5단계·AI 팀원(교본·보조템·가구)·
     전담 비서(B~SS)+비서몰·전략 고문(B~SS)+전략실·모터스(차량·오토론·보험·유지비)·매력·
     타사 지분(5~49% 배당)·51% M&A·명예의 전당까지 6명이 전부 사용한 결과.
     63 / 126 / 189 / 252거래일(2026-12-09 역산) 실제 일봉 · 매매는 다음 날 시가 체결 기준.
     · 네 구간 종료일 = 시세 기준일(2026-12-09) 일치 · 시작일 2026-09-11 / 2026-06-11 / 2026-03-12 / 2025-12-09
       (hq_meetroom.js simDateTable 의 미국 휴장일 역산과 같은 값 — 2026-12-09 재생성)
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
  HQ_SIM = {"3":{"qqq":-8.56,"start":"2026-09-11","asOf":"2026-12-09","days":63,"staff":{"수석 고문":{"nm":"수석 고문","tier":"대표","bal":1106.01,"pnl":-158.99,"net":2686.01,"assets":1580.0,"dep":0.0,"loan":0.0,"comp":"월가 오션 캐피털","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"","meetNm":"","meetVal":0.0,"crew":[],"furn":["6모니터 트레이딩 데스크"],"cs":{},"real":-158.99,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":8,"win":50.0,"mdd":-48.49,"play":"공격·추세 (MA60 눌림 · 20일 돌파)","look":"gm-tux","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"ma":1,"volume":1},"items":{"term":1,"watch":1,"kb":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":[],"trCount":0,"furnProfit":8.0,"crewLoyalSum":0,"events":2,"bankrupts":0,"curve":[5077.74,5003.93,5037.86,5054.05,5124.29,5054.65,4499.68,4437.68,4427.31,4409.43,4486.33,4399.95,4388.81,3903.25,3915.56,3977.97,3956.82,4020.16,4023.92,3980.61,3983.25,3380.73,3364.07,2639.57,2640.68,2648.43,2641.07,2653.27,2642.03,2661.97,2652.43,2651.46,2649.46,2646.77,2658.38,2666.05,2662.36,2655.22,2678.73,2669.41,2669.75,2678.9,2680.45,2679.71,2679.8,2684.51,2691.01,2685.81,2672.15,2666.74,2670.11,2670.62,2676.99,2678.68,2677.86,2678.08,2675.99,2681.1,2682.94,2684.56,2686.54,2687.23,2686.01],"buys":9,"lastBuys":[{"d":"2026-09-21","what":"보조템 블룸버그 단말기","amt":540,"cash":1036.68},{"d":"2026-09-30","what":"보조템 스마트워치","amt":290,"cash":1298.5},{"d":"2026-09-30","what":"보조템 기계식 키보드","amt":200,"cash":1098.5},{"d":"2026-10-12","what":"의상 블랙 턱시도","amt":540,"cash":993.16},{"d":"2026-10-14","what":"세트 블랙타이 갈라 세트","amt":610,"cash":922.21},{"d":"2026-12-09","what":"교본 📈 거래량 돌파 매수법","amt":590,"cash":1106.01}]},"초코":{"nm":"초코","tier":"대표","bal":1229.9,"pnl":124.9,"net":4079.9,"assets":2850.0,"dep":0.0,"loan":0.0,"comp":"초코퀀트","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"C","meetNm":"문현 소호 회의실","meetVal":1750.0,"crew":["추세 애널리스트"],"furn":[],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":0.0,"gross":0.0,"pay":0.0,"bonus":0.0,"days":0,"lv":1,"sal":8.0,"loyal":56,"word":"불만","books":[],"items":["cool"]}},"real":124.9,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":25,"win":64.0,"mdd":-18.76,"play":"공격·스윙 (RSI2 반등 · MA20 익절)","look":"gf-crown","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"cool":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":1,"chaB":{"car":0.001,"loan":0.0,"rate":2.5e-05,"loyal":0},"trophies":[],"trCount":0,"furnProfit":0.0,"crewLoyalSum":56,"events":3,"bankrupts":0,"curve":[4656.5,4696.34,4678.82,4655.38,4634.88,4591.16,4572.23,4564.62,4563.57,4586.96,4588.14,4531.46,4505.87,4492.79,4527.56,4614.71,4665.36,4707.98,4712.99,4705.77,4747.36,4700.81,4549.22,4607.39,4685.78,4684.86,4678.01,4724.28,4749.12,4804.35,4796.25,4814.56,4969.95,4959.59,5022.2,4787.98,4820.32,4789.14,4801.74,4638.39,4678.4,4733.23,4731.24,4770.96,4804.16,4810.31,4756.98,4757.39,4677.43,4615.65,4600.72,4665.08,4652.01,4653.07,4703.78,4809.99,4849.53,4848.06,4838.1,4862.56,4832.09,4831.85,4079.9],"buys":4,"lastBuys":[{"d":"2026-09-11","what":"창업 초코퀀트","amt":5000.0,"cash":5025.0},{"d":"2026-09-11","what":"보조템 쿨링 패드","amt":320,"cash":1007.19},{"d":"2026-12-09","what":"회의실 문현 소호 회의실","amt":2500,"cash":2329.9},{"d":"2026-12-09","what":"팀원 추세 애널리스트","amt":1100,"cash":1229.9}]},"개발팀장":{"nm":"개발팀장","tier":"대표","bal":-4354.49,"pnl":-5415.91,"net":-44.49,"assets":4310.0,"dep":0.0,"loan":0.0,"comp":"코드 알파 테크","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"","meetNm":"","meetVal":0.0,"crew":["추세 애널리스트"],"furn":["에스프레소 머신","6모니터 트레이딩 데스크"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":-4965.44,"gross":-1804.39,"pay":270.24,"bonus":2890.81,"days":62,"lv":7,"sal":8.0,"loyal":25,"word":"이직 희망","books":["ichimoku"],"items":["glass"]}},"real":-450.47,"sal":25.0,"cnet":-4965.44,"dint":11.42,"tr":4,"win":0.0,"mdd":-103.57,"play":"균형 (MA50 추세 · 분산)","look":"gm-black","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"ichimoku":1,"ma":1},"items":{"glass":1,"wrist":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":["lv3","pnl1","tlv7"],"trCount":3,"furnProfit":8.0,"crewLoyalSum":25,"events":4,"bankrupts":0,"curve":[4882.57,4690.67,4544.69,4558.13,5223.36,5437.68,7381.59,7884.09,7380.61,7396.96,7707.77,6978.81,7098.1,7307.24,7517.94,8251.38,9038.85,9381.66,9210.33,8292.0,8750.61,8203.03,7962.54,6429.39,6313.68,5273.01,5828.02,5784.29,6268.78,5119.11,5112.16,5621.13,6426.34,6939.11,6307.54,4761.7,4154.11,4464.18,4959.29,2592.0,2850.85,3510.6,3263.32,4451.54,4306.41,3866.74,2892.85,2627.45,2697.72,1896.7,-172.86,1352.54,554.16,290.87,828.62,1046.88,1406.12,1180.5,1355.73,294.47,-335.35,-164.3,-44.49],"buys":10,"lastBuys":[{"d":"2026-09-14","what":"가구 에스프레소 머신","amt":360,"cash":1079.98},{"d":"2026-09-17","what":"가구 6모니터 트레이딩 데스크","amt":540,"cash":1289.1},{"d":"2026-09-17","what":"보조템 발열 손목 팜레스트","amt":145,"cash":1144.1},{"d":"2026-09-17","what":"세트 탑건 파일럿 세트","amt":320,"cash":824.1},{"d":"2026-09-18","what":"의상 베이지 트렌치코트","amt":360,"cash":864.2},{"d":"2026-09-21","what":"교본 📘 이평선 정배열 교본","amt":450,"cash":2132.02}]},"운영팀장":{"nm":"운영팀장","tier":"대표","bal":-1282.34,"pnl":-1587.34,"net":3767.66,"assets":5050.0,"dep":0.0,"loan":0.0,"comp":"그린 오퍼레이션","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"","meetNm":"","meetVal":0.0,"crew":["실적·밸류 리서처"],"furn":["에스프레소 머신"],"cs":{"value":{"nm":"실적·밸류 리서처","pnl":-1405.03,"gross":580.69,"pay":337.8,"bonus":1647.92,"days":62,"lv":6,"sal":10.0,"loyal":25,"word":"이직 희망","books":["fg"],"items":["cushion"]}},"real":-182.31,"sal":25.0,"cnet":-1405.03,"dint":0.0,"tr":9,"win":33.3,"mdd":-60.33,"play":"균형 (MA50 추세 · 분산)","look":"gm-beige","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"atr":1,"fg":1},"items":{"cushion":1},"equity":{"초코":{"pct":10,"cost":500.0}},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":4,"chaB":{"car":0.003,"loan":0.02,"rate":0.0001,"loyal":0},"trophies":["lv3","pnl1"],"trCount":2,"furnProfit":0.0,"crewLoyalSum":25,"events":4,"bankrupts":0,"curve":[4916.24,4372.4,4301.63,4297.4,5304.46,5505.6,7150.07,7476.97,7187.54,7174.36,7706.6,7239.7,7321.46,7460.22,7610.27,7645.78,8056.67,8302.87,8173.29,7646.65,7931.23,7617.56,7471.37,6576.47,6523.79,5959.47,6319.83,6293.05,6606.0,5961.01,5953.63,6562.91,6981.96,7312.06,6951.69,6065.87,5699.34,5892.1,6194.71,4797.89,4966.53,5409.34,5267.81,6043.05,5955.71,5697.32,5121.75,4964.23,5006.65,4531.11,3293.82,4443.87,3976.12,3821.52,4191.35,4340.93,4581.64,4449.59,4570.55,3945.15,3570.74,3688.13,3767.66],"buys":8,"lastBuys":[{"d":"2026-09-11","what":"보조템 인체공학 메모리폼 방석","amt":170,"cash":1349.64},{"d":"2026-09-14","what":"세트 월가 트렌치 세트","amt":400,"cash":823.99},{"d":"2026-09-17","what":"가구 에스프레소 머신","amt":360,"cash":1056.1},{"d":"2026-09-21","what":"교본 🛡️ ATR 트레일링 스탑 교본","amt":900,"cash":1733.73},{"d":"2026-09-22","what":"교본 😨 공포·탐욕 역발상 투자","amt":990,"cash":1068.4},{"d":"2026-10-02","what":"지분 초코 10%","amt":500,"cash":1525.36}]},"디자이너":{"nm":"디자이너","tier":"대표","bal":1038.92,"pnl":3.92,"net":3148.92,"assets":2110.0,"dep":0.0,"loan":0.0,"comp":"픽셀 하버 스튜디오","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"C","meetNm":"문현 소호 회의실","meetVal":1750.0,"crew":[],"furn":["에스프레소 머신"],"cs":{},"real":3.92,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":2,"win":50.0,"mdd":-20.05,"play":"보수 (RSI2 저점 · 6% 익절)","look":"gf-beige","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"glass":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":[],"trCount":0,"furnProfit":0.0,"crewLoyalSum":0,"events":3,"bankrupts":0,"curve":[3938.67,3916.88,3900.06,3907.79,3910.65,3308.7,3315.24,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92,3148.92],"buys":6,"lastBuys":[{"d":"2026-09-11","what":"창업 픽셀 하버 스튜디오","amt":5000.0,"cash":5025.0},{"d":"2026-09-11","what":"회의실 문현 소호 회의실","amt":2500,"cash":1723.54},{"d":"2026-09-11","what":"의상 베이지 트렌치코트","amt":360,"cash":1363.54},{"d":"2026-09-11","what":"가구 에스프레소 머신","amt":360,"cash":1003.54},{"d":"2026-09-18","what":"세트 블랙타이 갈라 세트","amt":610,"cash":814.2},{"d":"2026-09-22","what":"보조템 블루라이트 퀀트 안경","amt":160,"cash":1038.92}]},"QA 팀장":{"nm":"QA 팀장","tier":"사원","bal":11173.38,"pnl":-4.27,"net":11173.38,"assets":0.0,"dep":0.0,"loan":0.0,"comp":"","off":"default","offNm":"오션뷰 대회의실","meet":"","meetNm":"","meetVal":0.0,"crew":[],"furn":[],"cs":{},"real":-4.27,"sal":1575.0,"cnet":0.0,"dint":82.65,"tr":19,"win":47.4,"mdd":-4.57,"play":"보수·초보 (3일 하락 반등 · 4일 만기)","look":"gf-black","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"glass":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":4,"chaB":{"car":0.003,"loan":0.02,"rate":0.0001,"loyal":0},"trophies":["rank1"],"trCount":1,"furnProfit":0.0,"crewLoyalSum":0,"events":0,"bankrupts":0,"curve":[10016.27,9558.12,9561.04,9595.18,9632.33,9672.59,9702.11,9708.12,9735.39,9773.31,9796.06,9816.47,9832.52,9862.43,9883.87,9911.93,9935.29,9961.78,9974.56,10007.54,10041.36,10064.88,10086.36,10124.73,10177.78,10149.71,10203.8,10234.38,10273.84,10315.74,10333.8,10368.86,10414.86,10438.86,10491.38,10471.17,10503.07,10533.87,10567.33,10568.39,10597.34,10618.6,10643.83,10680.3,10718.31,10741.56,10756.96,10780.95,10810.51,10814.64,10826.91,10842.6,10878.95,10902.49,10949.02,10977.98,10998.24,11026.71,11054.13,11083.47,11112.01,11145.04,11173.38],"buys":2,"lastBuys":[{"d":"2026-09-14","what":"보조템 블루라이트 퀀트 안경","amt":160,"cash":3320.89},{"d":"2026-09-14","what":"세트 탑건 파일럿 세트","amt":320,"cash":3000.89}]}}},"6":{"qqq":-8.85,"start":"2026-06-11","asOf":"2026-12-09","days":126,"staff":{"수석 고문":{"nm":"수석 고문","tier":"대표","bal":1291.77,"pnl":26.77,"net":2871.77,"assets":1580.0,"dep":0.0,"loan":0.0,"comp":"월가 오션 캐피털","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"","meetNm":"","meetVal":0.0,"crew":[],"furn":["6모니터 트레이딩 데스크"],"cs":{},"real":26.77,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":8,"win":37.5,"mdd":-42.99,"play":"공격·추세 (MA60 눌림 · 20일 돌파)","look":"gm-tux","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"ma":1,"volume":1},"items":{"term":1,"watch":1,"kb":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":[],"trCount":0,"furnProfit":8.0,"crewLoyalSum":0,"events":2,"bankrupts":0,"curve":[5017.3,5037.32,5022.74,5007.45,4423.79,4122.38,4133.63,4154.94,4138.79,4178.57,4227.7,4196.29,4187.11,4232.59,4247.66,4226.06,4262.24,4237.26,4260.39,4236.31,4253.96,4231.8,4213.76,4227.66,4235.43,4221.14,4273.6,4258.2,4264.45,4267.51,3556.27,3514.66,2881.23,2872.67,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77,2871.77],"buys":9,"lastBuys":[{"d":"2026-06-17","what":"보조템 블룸버그 단말기","amt":540,"cash":1004.87},{"d":"2026-06-18","what":"보조템 스마트워치","amt":290,"cash":1174.29},{"d":"2026-07-23","what":"교본 📈 거래량 돌파 매수법","amt":590,"cash":1010.7},{"d":"2026-07-27","what":"보조템 기계식 키보드","amt":200,"cash":1350.7},{"d":"2026-07-27","what":"의상 블랙 턱시도","amt":540,"cash":810.7},{"d":"2026-07-29","what":"세트 블랙타이 갈라 세트","amt":610,"cash":922.73}]},"초코":{"nm":"초코","tier":"대표","bal":1265.45,"pnl":840.45,"net":4795.45,"assets":3530.0,"dep":0.0,"loan":0.0,"comp":"초코퀀트","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"C","meetNm":"문현 소호 회의실","meetVal":1750.0,"crew":["추세 애널리스트"],"furn":["황금 황소 트로피"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":0.0,"gross":0.0,"pay":0.0,"bonus":0.0,"days":0,"lv":1,"sal":8.0,"loyal":58,"word":"불만","books":[],"items":["cool"]}},"real":840.45,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":52,"win":67.3,"mdd":-16.27,"play":"공격·스윙 (RSI2 반등 · MA20 익절)","look":"gf-crown","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"cool":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":1,"chaB":{"car":0.001,"loan":0.0,"rate":2.5e-05,"loyal":0},"trophies":[],"trCount":0,"furnProfit":6.0,"crewLoyalSum":58,"events":4,"bankrupts":0,"curve":[4692.38,4680.87,4701.27,4803.72,4771.52,4795.68,4805.56,4863.81,4790.45,4811.53,4772.69,4752.56,4747.07,4688.44,4736.19,4715.83,4776.0,4781.92,4804.33,4833.44,4864.52,4912.27,4911.68,5030.58,5055.11,5118.61,5320.58,5318.7,5320.25,5328.93,5391.31,5338.24,5393.95,5371.0,5387.67,5361.07,5373.5,5370.61,5418.2,5373.35,5403.26,5412.92,5391.41,5393.5,5452.93,5451.28,5494.99,5315.94,5277.16,5248.29,5183.55,5154.51,5144.52,5121.35,5171.81,5214.77,5308.18,5283.52,5266.29,5463.27,5474.81,5548.76,5514.21,5508.68,5503.43,5482.17,5441.11,5438.29,5415.39,5315.97,5327.45,5369.77,5386.94,5393.92,5351.58,5330.36,5322.56,5359.29,5397.76,5432.77,5480.33,5480.53,5403.85,5450.51,5381.33,5138.41,5220.88,5285.53,5315.68,5296.36,5334.89,5376.42,5452.12,5429.24,5450.41,5630.5,5618.19,5726.99,5465.56,5502.53,5482.39,5479.3,5290.37,5347.41,5437.49,5436.08,5482.32,5514.03,5518.47,5461.41,5460.11,5380.44,5307.85,5273.72,5349.77,5342.75,5348.55,5406.36,5535.07,5566.52,5568.32,5557.77,5587.74,5551.16,5547.67,4795.45],"buys":5,"lastBuys":[{"d":"2026-06-11","what":"창업 초코퀀트","amt":5000.0,"cash":5025.0},{"d":"2026-06-11","what":"보조템 쿨링 패드","amt":320,"cash":1007.06},{"d":"2026-12-09","what":"회의실 문현 소호 회의실","amt":2500,"cash":3045.45},{"d":"2026-12-09","what":"팀원 추세 애널리스트","amt":1100,"cash":1945.45},{"d":"2026-12-09","what":"가구 황금 황소 트로피","amt":680,"cash":1265.45}]},"개발팀장":{"nm":"개발팀장","tier":"사원","bal":3432.66,"pnl":107.63,"net":4422.66,"assets":990.0,"dep":0.0,"loan":0.0,"comp":"","off":"default","offNm":"오션뷰 대회의실","meet":"","meetNm":"","meetVal":0.0,"crew":[],"furn":[],"cs":{},"real":-240.84,"sal":325.0,"cnet":-15240.81,"dint":44.68,"tr":10,"win":50.0,"mdd":-104.67,"play":"균형 (MA50 추세 · 분산)","look":"gm-black","sec":"오지현 A","secItem":[],"secUp":[],"adv":["정하린 B"],"advItem":[],"cars":[],"carVal":0.0,"books":{"ichimoku":1,"ma":1},"items":{"glass":1,"wrist":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":124.24,"cha":4,"chaB":{"car":0.003,"loan":0.02,"rate":0.0001,"loyal":0},"trophies":["lv3","pnl1","rank1","tlv7","lv5","pnl5","net3","pnl20","car1","tlv10"],"trCount":10,"furnProfit":2.0,"crewLoyalSum":0,"events":14,"bankrupts":1,"curve":[4910.01,5215.2,7030.46,5409.12,4663.65,7906.82,7582.14,4510.53,4126.29,5335.45,3981.83,7507.98,9605.34,7780.77,5717.2,7675.51,6459.64,6702.15,9473.03,9870.1,8449.8,10191.36,9892.08,8626.33,7524.84,7559.48,9244.44,8930.59,7505.14,6666.98,6402.6,5607.1,4074.86,7248.65,8125.46,9846.34,14633.14,13387.2,13088.2,14983.61,14601.49,14134.8,15298.11,17677.36,17323.18,16893.09,12843.53,12341.17,11284.26,11903.77,10459.42,12010.21,12178.22,17474.33,15651.49,15764.59,13606.01,14021.13,17978.74,18538.61,18278.71,17460.1,15658.64,19014.0,17587.97,16389.86,16398.66,22903.8,21998.17,32369.6,33009.06,30057.69,29989.44,31842.05,28047.3,28787.64,29774.03,31427.13,35754.01,39495.2,38526.89,37552.9,32431.04,34448.24,31767.02,30596.92,23080.33,22590.2,17018.65,20085.62,19844.32,22979.67,16293.4,16259.66,19216.68,22604.32,25283.71,21971.11,13854.92,10655.77,12278.34,15347.79,2321.02,3739.9,7353.82,5992.93,12897.3,12072.21,9536.29,3919.01,2370.06,2775.29,-1844.89,4015.0,4043.99,4065.21,4121.38,4170.17,4204.49,4248.28,4269.84,4283.99,4333.65,4353.5,4398.94,4422.66],"buys":18,"lastBuys":[{"d":"2026-08-04","what":"사무실 오션뷰 스카이 라운지","amt":3000,"cash":1553.96},{"d":"2026-08-13","what":"팀원 일목균형표 마스터","amt":2300,"cash":1754.89},{"d":"2026-09-18","what":"고문 정하린","amt":3200,"cash":2682.83},{"d":"2026-09-21","what":"차량 플래그십 럭셔리 SUV","amt":7659,"cash":4917.47},{"d":"2026-09-22","what":"비서 오지현","amt":2600,"cash":4194.79},{"d":"2026-10-06","what":"사무실 월가 트레이딩 플로어","amt":7000,"cash":5000.0}]},"운영팀장":{"nm":"운영팀장","tier":"대표","bal":-2045.36,"pnl":2747.85,"net":11094.64,"assets":13140.0,"dep":0.0,"loan":0.0,"comp":"그린 오퍼레이션","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"C","meetNm":"문현 소호 회의실","meetVal":1750.0,"crew":["실적·밸류 리서처","리스크 가드"],"furn":["에스프레소 머신"],"cs":{"value":{"nm":"실적·밸류 리서처","pnl":9812.7,"gross":17712.99,"pay":763.8,"bonus":7136.49,"days":125,"lv":9,"sal":10.0,"loyal":81,"word":"보통","books":["fg"],"items":["cushion"]},"guard":{"nm":"리스크 가드","pnl":-7229.02,"gross":-4732.99,"pay":579.6,"bonus":1916.43,"days":56,"lv":6,"sal":20.0,"loyal":25,"word":"이직 희망","books":["atr"],"items":[]}},"real":164.17,"sal":25.0,"cnet":2583.68,"dint":34.68,"tr":14,"win":42.9,"mdd":-51.95,"play":"균형 (MA50 추세 · 분산)","look":"gm-beige","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"atr":1,"fg":1},"items":{"cushion":1},"equity":{"초코":{"pct":10,"cost":500.0}},"eqEarn":0.0,"insPaid":16.73,"insGot":133.84,"maint":0.0,"cha":4,"chaB":{"car":0.003,"loan":0.02,"rate":0.0001,"loyal":0},"trophies":["lv3","pnl1","pnl5","tlv7","lv5","rank1"],"trCount":6,"furnProfit":0.0,"crewLoyalSum":106,"events":8,"bankrupts":0,"curve":[4904.94,4780.64,6724.35,5949.88,5674.16,7208.04,7115.7,5808.58,5645.54,6059.86,5493.53,6871.25,7320.41,6685.71,5948.48,6984.39,6515.54,6628.28,7591.29,7728.01,7225.24,7912.86,7823.02,7384.75,6994.76,6996.13,7587.1,7445.79,6955.71,6676.88,6581.68,6317.59,5783.11,7162.24,7395.8,8051.58,9422.95,9000.58,8893.41,9620.86,9483.72,9295.75,10011.98,10803.19,10707.02,10585.83,9677.39,9549.23,9315.59,9465.17,9140.36,9374.98,9417.15,10356.97,10027.67,10048.65,9627.44,9675.77,10520.42,10593.8,10513.4,10348.17,9999.99,10590.85,10364.54,10142.77,10134.85,11281.89,11688.85,13838.63,15395.43,14754.11,14732.72,15322.7,14442.66,14670.94,14986.66,15931.73,17265.29,18420.86,19558.01,19321.87,18088.01,18789.98,18121.9,17805.99,15975.99,15848.65,14463.57,15466.33,15398.58,16270.61,14688.52,14673.49,15727.66,16782.84,18163.72,17307.64,15219.85,14389.98,14912.21,15755.52,12443.36,12903.56,14084.58,13736.57,16062.63,15854.38,15218.57,13812.92,13428.22,13555.14,12398.6,9398.07,12393.53,11274.38,10903.78,11888.1,12284.59,12940.47,12622.57,12939.89,11453.0,10569.66,10879.28,11094.64],"buys":10,"lastBuys":[{"d":"2026-06-12","what":"세트 월가 트렌치 세트","amt":400,"cash":820.04},{"d":"2026-06-15","what":"교본 🛡️ ATR 트레일링 스탑 교본","amt":900,"cash":1197.75},{"d":"2026-06-18","what":"교본 😨 공포·탐욕 역발상 투자","amt":990,"cash":1027.42},{"d":"2026-06-30","what":"지분 초코 10%","amt":500,"cash":1546.28},{"d":"2026-08-04","what":"회의실 문현 소호 회의실","amt":2500,"cash":1638.37},{"d":"2026-09-21","what":"팀원 리스크 가드","amt":2750,"cash":1495.63}]},"디자이너":{"nm":"디자이너","tier":"대표","bal":1039.19,"pnl":4.19,"net":3149.19,"assets":2110.0,"dep":0.0,"loan":0.0,"comp":"픽셀 하버 스튜디오","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"C","meetNm":"문현 소호 회의실","meetVal":1750.0,"crew":[],"furn":["에스프레소 머신"],"cs":{},"real":4.19,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":2,"win":100.0,"mdd":-19.55,"play":"보수 (RSI2 저점 · 6% 익절)","look":"gf-beige","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"glass":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":[],"trCount":0,"furnProfit":0.0,"crewLoyalSum":0,"events":3,"bankrupts":0,"curve":[3911.52,3909.76,3914.7,3914.47,3902.58,3902.25,3910.97,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19,3149.19],"buys":6,"lastBuys":[{"d":"2026-06-11","what":"창업 픽셀 하버 스튜디오","amt":5000.0,"cash":5025.0},{"d":"2026-06-11","what":"회의실 문현 소호 회의실","amt":2500,"cash":1724.77},{"d":"2026-06-11","what":"의상 베이지 트렌치코트","amt":360,"cash":1364.77},{"d":"2026-06-11","what":"가구 에스프레소 머신","amt":360,"cash":1004.77},{"d":"2026-06-23","what":"세트 블랙타이 갈라 세트","amt":610,"cash":1199.19},{"d":"2026-06-23","what":"보조템 블루라이트 퀀트 안경","amt":160,"cash":1039.19}]},"QA 팀장":{"nm":"QA 팀장","tier":"사원","bal":12833.45,"pnl":-20.76,"net":12833.45,"assets":0.0,"dep":0.0,"loan":0.0,"comp":"","off":"default","offNm":"오션뷰 대회의실","meet":"","meetNm":"","meetVal":0.0,"crew":[],"furn":[],"cs":{},"real":-20.76,"sal":3150.0,"cnet":0.0,"dint":184.21,"tr":33,"win":45.5,"mdd":-4.58,"play":"보수·초보 (3일 하락 반등 · 4일 만기)","look":"gf-black","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"glass":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":4,"chaB":{"car":0.003,"loan":0.02,"rate":0.0001,"loyal":0},"trophies":["rank1"],"trCount":1,"furnProfit":0.0,"crewLoyalSum":0,"events":0,"bankrupts":0,"curve":[10025.0,9565.42,9596.0,9627.66,9646.93,9670.08,9701.8,9735.82,9730.66,9768.68,9785.03,9809.1,9828.23,9857.39,9889.29,9917.26,9949.23,9984.99,10052.43,10067.0,10093.14,10130.69,10181.2,10180.79,10183.05,10209.51,10252.2,10285.08,10269.46,10304.21,10344.35,10366.92,10392.97,10427.27,10460.05,10475.08,10482.27,10497.6,10539.13,10556.97,10615.25,10654.97,10666.17,10698.33,10716.45,10736.7,10763.05,10759.8,10766.53,10794.18,10828.34,10855.37,10885.66,10912.89,10940.63,10987.7,11036.55,11060.31,11062.22,11089.91,11113.18,11129.62,11158.84,11181.56,11213.07,11234.62,11266.96,11285.92,11301.02,11340.59,11351.89,11379.59,11419.73,11442.13,11461.81,11476.38,11507.16,11528.04,11556.65,11579.78,11606.56,11617.34,11651.71,11687.02,11710.42,11731.42,11772.13,11829.8,11793.17,11851.99,11883.5,11925.35,11970.02,11986.99,12023.71,12073.1,12096.99,12153.89,12126.6,12159.69,12191.52,12226.42,12223.67,12253.26,12273.97,12299.24,12337.52,12377.58,12400.6,12414.53,12438.42,12468.72,12469.63,12479.97,12494.28,12532.36,12555.73,12605.54,12635.1,12654.77,12683.78,12711.58,12741.58,12770.66,12804.67,12833.44],"buys":2,"lastBuys":[{"d":"2026-06-12","what":"보조템 블루라이트 퀀트 안경","amt":160,"cash":2793.75},{"d":"2026-06-12","what":"세트 탑건 파일럿 세트","amt":320,"cash":2473.75}]}}},"9":{"qqq":9.45,"start":"2026-03-12","asOf":"2026-12-09","days":189,"staff":{"수석 고문":{"nm":"수석 고문","tier":"대표","bal":1273.39,"pnl":8.39,"net":2853.39,"assets":1580.0,"dep":0.0,"loan":0.0,"comp":"월가 오션 캐피털","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"","meetNm":"","meetVal":0.0,"crew":[],"furn":["6모니터 트레이딩 데스크"],"cs":{},"real":8.39,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":29,"win":37.9,"mdd":-44.03,"play":"공격·추세 (MA60 눌림 · 20일 돌파)","look":"gm-tux","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"ma":1,"volume":1},"items":{"term":1,"watch":1,"kb":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":[],"trCount":0,"furnProfit":8.0,"crewLoyalSum":0,"events":2,"bankrupts":0,"curve":[5006.12,5043.22,5033.3,5006.61,4460.73,3963.69,3484.73,3475.64,2862.04,2854.61,2866.57,2881.79,2879.8,2862.54,2835.44,2840.72,2843.49,2843.81,2822.8,2837.18,2840.6,2855.13,2848.02,2853.89,2859.06,2859.22,2855.06,2866.6,2889.56,2891.82,2935.18,2927.8,2900.32,2908.53,2929.64,2929.15,2925.97,2938.49,2954.8,2939.57,2950.34,2953.2,2943.46,2952.33,2957.63,2937.0,2929.3,2939.11,2969.55,2967.83,2978.93,2969.06,2970.97,2969.69,2965.39,2952.36,2954.13,2980.23,2981.26,2951.67,2958.49,2932.24,2936.45,2961.9,2962.04,2969.71,2962.47,2965.95,2974.77,2983.31,2984.89,2991.46,2996.29,3007.12,3015.18,3012.35,3013.59,3042.72,3044.22,3037.1,3014.0,3012.12,3001.35,2981.84,3013.79,2966.57,2945.05,2934.36,2925.13,2910.38,2905.45,2894.54,2902.92,2893.81,2872.38,2870.2,2870.55,2871.82,2872.91,2875.68,2876.79,2880.7,2878.79,2883.98,2875.11,2870.77,2871.09,2866.68,2865.07,2867.11,2881.32,2889.45,2890.45,2890.14,2889.8,2893.02,2891.28,2886.33,2883.39,2873.39,2884.98,2882.92,2882.47,2875.81,2873.98,2874.36,2873.21,2876.19,2877.53,2869.95,2878.36,2877.5,2877.89,2887.45,2890.76,2883.2,2880.87,2880.42,2871.56,2873.95,2876.22,2886.58,2885.35,2895.42,2893.39,2879.04,2871.87,2851.86,2843.88,2854.65,2854.55,2856.94,2853.7,2861.25,2856.2,2856.66,2857.2,2858.49,2858.08,2857.61,2863.27,2868.11,2860.97,2857.62,2868.04,2860.26,2863.89,2866.23,2866.93,2868.22,2867.59,2868.28,2867.71,2865.67,2858.5,2851.6,2853.85,2847.34,2856.54,2856.3,2855.78,2856.09,2847.89,2848.82,2845.3,2845.51,2852.81,2853.14,2853.39],"buys":9,"lastBuys":[{"d":"2026-03-18","what":"보조템 블룸버그 단말기","amt":540,"cash":1039.5},{"d":"2026-03-19","what":"보조템 스마트워치","amt":290,"cash":1290.82},{"d":"2026-03-19","what":"보조템 기계식 키보드","amt":200,"cash":1090.82},{"d":"2026-03-20","what":"의상 블랙 턱시도","amt":540,"cash":1014.21},{"d":"2026-03-24","what":"세트 블랙타이 갈라 세트","amt":610,"cash":935.28},{"d":"2026-12-09","what":"교본 📈 거래량 돌파 매수법","amt":590,"cash":1273.39}]},"초코":{"nm":"초코","tier":"대표","bal":1429.63,"pnl":1004.63,"net":4959.63,"assets":3530.0,"dep":0.0,"loan":0.0,"comp":"초코퀀트","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"C","meetNm":"문현 소호 회의실","meetVal":1750.0,"crew":["추세 애널리스트"],"furn":["황금 황소 트로피"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":0.0,"gross":0.0,"pay":0.0,"bonus":0.0,"days":0,"lv":1,"sal":8.0,"loyal":58,"word":"불만","books":[],"items":["cool"]}},"real":1004.63,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":79,"win":67.1,"mdd":-15.93,"play":"공격·스윙 (RSI2 반등 · MA20 익절)","look":"gf-crown","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"cool":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":1,"chaB":{"car":0.001,"loan":0.0,"rate":2.5e-05,"loyal":0},"trophies":["pnl1"],"trCount":1,"furnProfit":6.0,"crewLoyalSum":58,"events":4,"bankrupts":0,"curve":[4679.9,4686.99,4660.29,4642.22,4591.59,4611.16,4578.3,4540.28,4488.49,4526.91,4404.03,4399.97,4326.19,4364.94,4318.86,4321.81,4374.56,4380.45,4401.86,4405.36,4376.18,4401.01,4409.22,4386.17,4442.98,4442.55,4433.55,4417.13,4439.57,4451.06,4456.14,4422.61,4444.74,4398.65,4512.35,4455.87,4403.64,4649.92,4667.12,4648.5,4585.33,4567.58,4608.19,4599.98,4624.08,4614.32,4708.67,4680.32,4679.9,4719.47,4717.82,4701.88,4679.44,4673.56,4610.59,4642.25,4623.12,4680.43,4734.92,4769.26,4760.89,4802.47,4743.4,4786.66,4847.66,4853.38,4856.33,4852.68,4870.92,4900.44,5013.22,4908.19,4897.55,4880.93,4859.83,4853.05,4764.08,4783.39,4770.99,4885.07,4846.24,4920.57,4945.78,5033.96,5085.86,5078.98,5195.27,5213.66,5278.11,5471.09,5472.61,5477.19,5485.19,5549.21,5494.35,5551.01,5528.55,5546.26,5517.89,5531.81,5529.22,5577.58,5530.34,5562.9,5573.06,5550.4,5553.76,5615.72,5613.53,5659.04,5474.57,5435.18,5404.7,5335.91,5305.36,5294.6,5270.42,5322.43,5367.75,5464.46,5438.74,5421.38,5624.46,5636.21,5712.2,5676.34,5670.82,5664.34,5642.24,5599.89,5597.1,5573.57,5470.2,5482.1,5526.15,5544.01,5550.93,5507.65,5485.57,5477.6,5515.96,5556.14,5592.32,5642.06,5642.46,5563.31,5611.81,5540.35,5288.72,5374.56,5441.86,5472.4,5452.62,5493.01,5535.81,5614.16,5590.73,5612.71,5799.69,5786.91,5899.14,5627.44,5665.85,5644.57,5641.76,5445.56,5504.55,5597.47,5595.99,5644.0,5677.1,5681.77,5622.41,5621.09,5538.05,5462.69,5427.64,5506.58,5499.11,5505.04,5565.07,5698.59,5731.54,5733.34,5722.35,5753.46,5715.5,5711.94,4959.63],"buys":5,"lastBuys":[{"d":"2026-03-12","what":"창업 초코퀀트","amt":5000.0,"cash":5025.0},{"d":"2026-03-12","what":"보조템 쿨링 패드","amt":320,"cash":1008.11},{"d":"2026-12-09","what":"회의실 문현 소호 회의실","amt":2500,"cash":3209.63},{"d":"2026-12-09","what":"팀원 추세 애널리스트","amt":1100,"cash":2109.63},{"d":"2026-12-09","what":"가구 황금 황소 트로피","amt":680,"cash":1429.63}]},"개발팀장":{"nm":"개발팀장","tier":"대표","bal":22203.51,"pnl":54600.21,"net":55422.34,"assets":33218.83,"dep":0.0,"loan":0.0,"comp":"코드 알파 테크","off":"wall","offNm":"월가 트레이딩 플로어","meet":"B","meetNm":"BIFC 오피스 회의실","meetVal":4200.0,"crew":["추세 애널리스트","실적·밸류 리서처","일목균형표 마스터"],"furn":["에스프레소 머신","6모니터 트레이딩 데스크"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":19166.2,"gross":42766.34,"pay":953.04,"bonus":22647.1,"days":188,"lv":10,"sal":8.0,"loyal":83,"word":"보통","books":["ichimoku"],"items":["glass"]},"value":{"nm":"실적·밸류 리서처","pnl":15015.13,"gross":31681.51,"pay":1077.8,"bonus":15588.58,"days":166,"lv":10,"sal":10.0,"loyal":83,"word":"보통","books":["ma"],"items":["wrist"]},"ichimoku":{"nm":"일목균형표 마스터","pnl":23082.4,"gross":70435.19,"pay":1726.86,"bonus":45625.93,"days":158,"lv":10,"sal":17.0,"loyal":83,"word":"보통","books":[],"items":[]}},"real":-2663.5,"sal":25.0,"cnet":57263.71,"dint":802.62,"tr":22,"win":45.5,"mdd":-52.39,"play":"균형 (MA50 추세 · 분산)","look":"gm-black","sec":"오지현 A","secItem":[],"secUp":[],"adv":["정하린 B"],"advItem":[],"cars":["플래그십 럭셔리 SUV"],"carVal":6688.83,"books":{"ichimoku":1,"ma":1},"items":{"glass":1,"wrist":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":348.3,"cha":12.0,"chaB":{"car":0.01,"loan":0.05,"rate":0.0003,"loyal":0},"trophies":["pnl1","lv3","pnl5","rank1","lv5","tlv7","net3","pnl20","car1","tlv10","net6","dep3"],"trCount":12,"furnProfit":10.0,"crewLoyalSum":249,"events":14,"bankrupts":0,"curve":[4856.4,4419.75,4643.82,4982.98,4609.87,4541.78,4162.34,4342.06,4243.61,4016.6,3528.61,3122.67,2958.91,3422.54,3795.0,3832.93,3907.64,3905.81,5828.67,6303.77,6390.66,7161.94,8658.86,10636.86,11312.46,12456.64,12127.55,11736.35,14103.34,13423.94,16311.91,16409.35,14274.42,16516.23,19639.41,22878.34,22262.34,27575.55,32546.14,31878.84,40303.68,41603.32,37927.48,38995.21,41760.92,36119.0,34643.41,32452.53,39750.79,40566.41,42587.78,49812.2,49663.26,50769.33,53220.4,55659.25,58213.57,57629.13,54877.99,34988.52,42478.84,37255.49,29728.34,45172.21,47939.86,61278.73,53346.66,49543.69,61151.0,59779.15,45850.91,44225.33,47548.25,41739.56,53914.03,62980.17,55705.48,47353.07,54520.81,49969.07,51017.19,59642.15,60598.24,55645.34,62105.03,60485.09,55847.16,52106.12,52015.34,57682.66,57025.43,52055.1,49175.32,48118.3,44926.79,39618.89,49231.48,51142.55,56267.5,72808.07,68929.16,68034.32,73687.53,72505.81,71090.66,74605.29,80522.8,79947.2,79229.68,71995.34,71139.06,69275.61,70297.77,67712.24,69518.1,69774.04,76554.38,73801.87,74028.06,70780.8,71405.17,77298.48,78115.42,77749.14,76550.42,73799.35,78123.93,76068.68,74412.91,74389.01,82967.74,86048.2,99754.99,103718.21,100162.43,100088.37,102364.42,97774.01,98671.33,99888.1,101385.2,106395.56,110765.17,113027.39,111911.04,106208.52,108660.49,105693.0,104690.83,94863.69,93347.5,86944.19,90399.09,90335.49,93451.05,86216.47,86134.74,89467.45,93234.96,96269.93,92767.08,83938.39,80353.11,82077.52,85090.08,70943.03,72463.5,76383.69,74944.33,81849.97,81006.27,78421.81,72683.65,71059.97,71287.61,66537.74,54388.76,62188.23,58292.58,56836.17,59828.45,60918.15,62859.33,61883.4,62776.42,57231.55,53816.96,54752.17,55422.34],"buys":19,"lastBuys":[{"d":"2026-05-05","what":"사무실 오션뷰 스카이 라운지","amt":3000,"cash":2813.91},{"d":"2026-05-06","what":"비서 오지현","amt":2600,"cash":2879.48},{"d":"2026-05-08","what":"차량 플래그십 럭셔리 SUV","amt":7651,"cash":4349.0},{"d":"2026-05-13","what":"고문 정하린","amt":3200,"cash":2520.2},{"d":"2026-05-28","what":"사무실 월가 트레이딩 플로어","amt":7000,"cash":5000.0},{"d":"2026-06-15","what":"회의실 BIFC 오피스 회의실","amt":6000,"cash":13263.05}]},"운영팀장":{"nm":"운영팀장","tier":"대표","bal":5167.69,"pnl":28917.88,"net":31172.46,"assets":26004.77,"dep":0.0,"loan":0.0,"comp":"그린 오퍼레이션","off":"wall","offNm":"월가 트레이딩 플로어","meet":"","meetNm":"","meetVal":0.0,"crew":["실적·밸류 리서처","리스크 가드"],"furn":["에스프레소 머신"],"cs":{"value":{"nm":"실적·밸류 리서처","pnl":32768.98,"gross":49018.91,"pay":1191.3,"bonus":15058.63,"days":188,"lv":10,"sal":10.0,"loyal":83,"word":"보통","books":["fg"],"items":["cushion"]},"guard":{"nm":"리스크 가드","pnl":-3461.77,"gross":7964.48,"pay":1487.6,"bonus":9938.65,"days":123,"lv":10,"sal":20.0,"loyal":27,"word":"이직 희망","books":["atr"],"items":[]}},"real":-389.35,"sal":25.0,"cnet":29307.23,"dint":158.45,"tr":29,"win":31.0,"mdd":-37.54,"play":"균형 (MA50 추세 · 분산)","look":"gm-beige","sec":"정미래 B","secItem":[],"secUp":[],"adv":["정하린 B"],"advItem":[],"cars":["국산 프리미엄 세단"],"carVal":5134.77,"books":{"atr":1,"fg":1},"items":{"cushion":1},"equity":{"초코":{"pct":10,"cost":500.0}},"eqEarn":0.0,"insPaid":190.93,"insGot":524.23,"maint":172.93,"cha":10.0,"chaB":{"car":0.008,"loan":0.04,"rate":0.00025,"loyal":0},"trophies":["pnl1","lv3","pnl5","lv5","tlv7","pnl20","net3","tlv10","car1"],"trCount":9,"furnProfit":1.7,"crewLoyalSum":110,"events":20,"bankrupts":0,"curve":[4821.9,4352.42,4637.03,4733.5,4506.25,4481.06,4253.7,4668.13,4618.52,4710.85,4393.77,4110.92,3989.07,4355.32,4454.33,4498.4,4565.93,4563.96,6191.07,6768.14,6826.47,7376.86,8280.65,8484.35,8768.17,9537.82,9469.16,9333.57,10332.53,10137.07,11189.08,11131.33,10619.89,10997.38,11912.98,12503.87,12401.94,13259.35,14656.38,14411.28,16219.46,16505.88,15881.53,16987.64,17287.84,16212.38,15993.74,15685.16,17104.99,17204.89,17627.38,18882.14,18858.18,19369.86,19591.88,20023.41,20414.41,20410.82,19901.52,16753.15,17858.0,17049.66,15921.56,17797.54,18248.86,20600.2,19196.15,18463.76,22799.28,22558.79,19609.86,19302.72,20364.02,19059.35,22981.81,24041.01,22465.58,20637.52,23366.41,22119.39,22382.86,25047.9,25378.47,24158.12,26061.22,25773.76,24652.79,23677.29,23698.62,26026.86,25644.99,24351.31,23551.1,23207.16,22548.57,21142.99,24401.42,25068.38,26886.44,29881.26,28784.92,28525.85,30830.41,30547.85,30091.1,31353.51,32743.43,32500.16,32212.69,30127.37,29833.96,29243.99,29652.69,28880.65,29483.83,29652.65,32149.89,31390.51,31437.47,30461.77,30614.18,33394.54,33624.99,33421.74,33003.88,32148.14,33810.16,33241.83,32676.56,32635.85,35863.27,36996.33,39245.75,40724.15,39678.85,39647.71,40499.57,39001.64,39328.95,39791.9,40895.42,42923.47,44662.11,45603.33,45241.18,43317.63,44283.46,43237.93,42800.38,39735.3,39305.79,37083.73,38488.1,38525.11,39821.12,37483.42,37384.24,38651.51,40157.34,41345.99,40255.79,37342.42,36205.2,36862.61,38136.46,33341.18,33953.29,35573.57,35099.07,37860.77,37548.54,36699.69,34760.73,34183.68,34210.18,32564.2,28482.49,32275.08,31037.49,30495.22,31793.25,32222.96,33033.04,32769.62,33125.24,31207.6,29973.97,30893.01,31172.46],"buys":15,"lastBuys":[{"d":"2026-06-15","what":"팀원 리스크 가드","amt":2750,"cash":1812.13},{"d":"2026-06-30","what":"비서 정미래","amt":1800,"cash":2640.38},{"d":"2026-08-04","what":"사무실 오션뷰 스카이 라운지","amt":3000,"cash":5470.8},{"d":"2026-08-04","what":"고문 정하린","amt":3200,"cash":4020.8},{"d":"2026-08-13","what":"차량 국산 프리미엄 세단","amt":5874,"cash":6126.0},{"d":"2026-09-21","what":"사무실 월가 트레이딩 플로어","amt":7000,"cash":5000.0}]},"디자이너":{"nm":"디자이너","tier":"대표","bal":1011.84,"pnl":-23.16,"net":3121.84,"assets":2110.0,"dep":0.0,"loan":0.0,"comp":"픽셀 하버 스튜디오","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"C","meetNm":"문현 소호 회의실","meetVal":1750.0,"crew":[],"furn":["에스프레소 머신"],"cs":{},"real":-23.16,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":2,"win":0.0,"mdd":-20.15,"play":"보수 (RSI2 저점 · 6% 익절)","look":"gf-beige","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"glass":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":[],"trCount":0,"furnProfit":0.0,"crewLoyalSum":0,"events":3,"bankrupts":0,"curve":[3909.43,3908.05,3902.13,3895.58,3724.27,3723.4,3727.34,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84,3121.84],"buys":6,"lastBuys":[{"d":"2026-03-12","what":"창업 픽셀 하버 스튜디오","amt":5000.0,"cash":5025.0},{"d":"2026-03-12","what":"회의실 문현 소호 회의실","amt":2500,"cash":1723.11},{"d":"2026-03-12","what":"의상 베이지 트렌치코트","amt":360,"cash":1363.11},{"d":"2026-03-12","what":"가구 에스프레소 머신","amt":360,"cash":1003.11},{"d":"2026-03-18","what":"보조템 블루라이트 퀀트 안경","amt":160,"cash":1223.0},{"d":"2026-03-23","what":"세트 블랙타이 갈라 세트","amt":610,"cash":1011.84}]},"QA 팀장":{"nm":"QA 팀장","tier":"사원","bal":14496.27,"pnl":-36.28,"net":14496.27,"assets":0.0,"dep":0.0,"loan":0.0,"comp":"","off":"default","offNm":"오션뷰 대회의실","meet":"","meetNm":"","meetVal":0.0,"crew":[],"furn":[],"cs":{},"real":-36.28,"sal":4725.0,"cnet":0.0,"dint":301.51,"tr":49,"win":46.9,"mdd":-4.56,"play":"보수·초보 (3일 하락 반등 · 4일 만기)","look":"gf-black","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"glass":1},"equity":{},"eqEarn":0.0,"insPaid":13.94,"insGot":0.0,"maint":0.0,"cha":4,"chaB":{"car":0.003,"loan":0.02,"rate":0.0001,"loyal":0},"trophies":["rank1"],"trCount":1,"furnProfit":0.0,"crewLoyalSum":0,"events":1,"bankrupts":0,"curve":[10018.16,9561.37,9596.84,9627.46,9651.31,9682.71,9672.65,9708.46,9742.18,9774.11,9795.41,9825.65,9854.83,9902.01,9932.8,9959.19,9981.95,10000.81,10015.66,10046.95,10062.18,10093.11,10107.55,10127.25,10154.57,10183.79,10207.71,10229.22,10262.25,10298.41,10318.7,10347.07,10372.11,10393.27,10422.7,10446.67,10460.97,10491.39,10549.63,10567.42,10588.84,10625.49,10654.8,10678.58,10735.88,10713.78,10740.62,10786.09,10821.93,10846.7,10884.95,10888.35,10928.9,10952.37,10956.88,11004.78,11032.12,11073.46,11102.1,11135.83,11151.28,11190.0,11169.69,11206.68,11231.12,11259.39,11288.08,11312.02,11337.45,11366.16,11395.75,11372.1,11417.32,11427.73,11450.97,11466.93,11497.67,11532.45,11561.44,11596.18,11635.28,11716.52,11727.79,11754.04,11794.92,11851.94,11845.01,11841.58,11868.33,11915.11,11949.78,11924.86,11961.24,12003.87,12026.11,12052.37,12088.21,12122.27,12135.75,12140.16,12154.0,12198.2,12214.95,12278.55,12320.63,12329.72,12363.05,12380.15,12399.77,12426.45,12418.79,12422.74,12450.84,12486.45,12513.84,12544.98,12572.59,12600.79,12651.3,12703.84,12727.45,12725.98,12754.11,12777.16,12792.34,12822.25,12844.71,12877.28,12898.42,12931.88,12949.97,12963.63,13005.38,13014.68,13042.79,13085.18,13107.23,13126.16,13139.23,13170.86,13191.19,13220.35,13243.24,13270.31,13279.12,13314.94,13351.83,13375.03,13395.49,13438.45,13500.75,13455.56,13519.16,13551.62,13595.88,13643.33,13659.21,13697.59,13750.42,13774.25,13835.73,13801.19,13835.45,13868.24,13904.54,13898.04,13928.3,13948.44,13973.79,14013.94,14056.12,14078.88,14091.29,14115.02,14146.07,14143.75,14152.21,14165.15,14191.16,14214.39,14267.64,14297.11,14318.05,14347.05,14375.01,14404.86,14433.92,14467.4,14496.27],"buys":2,"lastBuys":[{"d":"2026-03-13","what":"보조템 블루라이트 퀀트 안경","amt":160,"cash":3321.04},{"d":"2026-03-13","what":"세트 탑건 파일럿 세트","amt":320,"cash":3001.04}]}}},"12":{"qqq":4.58,"start":"2025-12-09","asOf":"2026-12-09","days":252,"staff":{"수석 고문":{"nm":"수석 고문","tier":"대표","bal":1360.57,"pnl":95.57,"net":2940.57,"assets":1580.0,"dep":0.0,"loan":0.0,"comp":"월가 오션 캐피털","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"","meetNm":"","meetVal":0.0,"crew":[],"furn":["6모니터 트레이딩 데스크"],"cs":{},"real":95.57,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":36,"win":44.4,"mdd":-45.7,"play":"공격·추세 (MA60 눌림 · 20일 돌파)","look":"gm-tux","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{"ma":1,"volume":1},"items":{"term":1,"watch":1,"kb":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":[],"trCount":0,"furnProfit":8.0,"crewLoyalSum":0,"events":2,"bankrupts":0,"curve":[5012.43,5099.58,5142.38,5050.58,5036.29,5023.07,4365.14,4379.79,4387.08,4410.28,4420.7,4426.24,4428.56,3939.1,3926.16,3344.12,3376.9,3405.59,2847.06,2843.43,2850.28,2850.92,2855.19,2851.28,2856.07,2856.8,2858.34,2815.18,2816.46,2818.07,2818.96,2814.5,2809.85,2806.29,2792.49,2804.43,2805.43,2811.29,2815.6,2816.6,2814.61,2814.39,2817.7,2829.43,2835.66,2831.38,2831.42,2831.68,2830.93,2832.95,2838.01,2836.58,2836.54,2837.98,2844.19,2838.26,2835.74,2835.33,2827.03,2834.91,2831.33,2821.15,2828.81,2837.4,2841.74,2840.22,2844.34,2846.42,2852.72,2855.12,2855.84,2867.15,2857.17,2862.26,2860.86,2853.18,2852.11,2862.72,2872.8,2870.39,2879.5,2902.44,2920.28,2924.53,2942.56,2933.74,2941.01,2947.41,2947.61,2942.41,2956.82,2985.46,2988.29,3042.38,3033.21,2999.08,3009.27,3035.44,3034.83,3030.89,3046.42,3066.64,3047.69,3061.09,3064.65,3052.53,3063.56,3070.17,3044.48,3034.89,3047.06,3084.84,3082.71,3096.49,3084.25,3086.61,3085.02,3079.7,3063.54,3065.73,3098.15,3099.44,3062.65,3071.13,3038.48,3043.69,3075.17,3075.35,3084.84,3075.89,3080.19,3091.1,3101.66,3103.61,3111.75,3117.73,3131.12,3141.09,3137.59,3139.12,3175.16,3177.02,3168.21,3139.63,3137.31,3123.98,3099.83,3139.39,3080.92,3054.32,3041.09,3029.66,3011.38,3005.26,2991.66,3002.1,2990.77,2964.12,2961.4,2961.84,2963.42,2964.78,2968.25,2969.63,2974.53,2972.14,2978.62,2967.53,2962.11,2962.48,2957.01,2955.01,2957.55,2975.19,2985.28,2986.51,2986.13,2985.71,2989.71,2987.54,2981.41,2977.75,2965.34,2979.61,2977.07,2976.51,2968.32,2966.06,2966.53,2965.12,2968.78,2970.44,2961.11,2971.45,2970.4,2970.88,2982.65,2986.72,2977.41,2974.54,2973.99,2963.07,2966.05,2968.87,2981.78,2980.24,2992.79,2990.26,2972.38,2963.45,2938.56,2928.69,2942.0,2941.88,2944.83,2940.83,2950.18,2943.93,2944.5,2945.15,2946.76,2946.25,2945.67,2952.67,2958.66,2949.83,2945.68,2958.57,2948.95,2953.43,2956.34,2957.2,2958.79,2958.02,2958.86,2958.16,2955.64,2946.75,2938.29,2941.05,2933.07,2944.34,2944.05,2943.42,2943.79,2933.76,2934.91,2930.55,2930.8,2939.85,2940.26,2940.57],"buys":9,"lastBuys":[{"d":"2025-12-17","what":"보조템 블룸버그 단말기","amt":540,"cash":1035.41},{"d":"2025-12-29","what":"보조템 스마트워치","amt":290,"cash":1293.93},{"d":"2025-12-29","what":"보조템 기계식 키보드","amt":200,"cash":1093.93},{"d":"2025-12-31","what":"의상 블랙 턱시도","amt":540,"cash":1003.14},{"d":"2026-01-06","what":"세트 블랙타이 갈라 세트","amt":610,"cash":948.28},{"d":"2026-12-09","what":"교본 📈 거래량 돌파 매수법","amt":590,"cash":1360.57}]},"초코":{"nm":"초코","tier":"대표","bal":2294.63,"pnl":1869.63,"net":5824.63,"assets":3530.0,"dep":0.0,"loan":0.0,"comp":"초코퀀트","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"C","meetNm":"문현 소호 회의실","meetVal":1750.0,"crew":["추세 애널리스트"],"furn":["황금 황소 트로피"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":0.0,"gross":0.0,"pay":0.0,"bonus":0.0,"days":0,"lv":1,"sal":8.0,"loyal":58,"word":"불만","books":[],"items":["cool"]}},"real":1869.63,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":110,"win":69.1,"mdd":-14.41,"play":"공격·스윙 (RSI2 반등 · MA20 익절)","look":"gf-crown","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"cool":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":1,"chaB":{"car":0.001,"loan":0.0,"rate":2.5e-05,"loyal":0},"trophies":["pnl1","lv3"],"trCount":2,"furnProfit":6.0,"crewLoyalSum":58,"events":4,"bankrupts":0,"curve":[4707.86,4671.5,4658.28,4702.38,4712.23,4660.81,4689.2,4672.82,4670.81,4705.23,4703.6,4720.97,4728.93,4734.08,4720.61,4692.77,4726.09,4734.59,4759.38,4733.1,4776.65,4886.38,4962.53,5024.1,5050.38,5056.91,5055.79,4986.59,5047.52,5095.61,5097.5,5115.79,5125.55,5119.16,5195.14,5203.61,5250.01,5275.78,5298.14,5187.0,5391.48,5168.44,5212.36,5280.84,5222.78,5327.07,5312.95,5386.3,5336.73,5341.97,5301.89,5257.54,5295.21,5217.26,5444.95,5484.66,5313.36,5341.01,5261.98,5182.43,5187.26,5313.48,5366.56,5356.0,5362.9,5376.56,5354.73,5293.8,5316.68,5276.22,5228.85,5193.37,5231.92,5070.25,5008.72,4910.81,4970.76,4906.08,4910.49,4967.69,4973.7,4990.33,4997.58,4975.66,5014.69,5025.02,4998.74,5057.28,5058.93,5048.05,5027.86,5055.56,5071.18,5083.32,5033.9,5058.38,4997.94,5141.42,5078.15,5015.43,5335.98,5347.33,5329.02,5250.42,5229.13,5279.01,5268.04,5298.64,5289.55,5397.51,5362.84,5359.55,5410.29,5407.79,5381.1,5352.79,5344.66,5271.08,5313.33,5292.1,5357.45,5424.29,5465.34,5453.15,5506.72,5429.25,5486.53,5562.27,5571.71,5575.49,5571.7,5590.22,5626.49,5767.03,5639.49,5625.12,5605.84,5580.11,5570.56,5459.57,5482.53,5467.48,5605.68,5558.37,5648.31,5678.72,5786.03,5848.69,5838.58,5975.18,5994.97,6071.42,6296.2,6299.55,6306.49,6314.83,6390.35,6325.18,6391.39,6366.29,6387.92,6353.11,6370.98,6368.39,6424.89,6367.63,6408.34,6420.63,6393.22,6399.1,6474.21,6469.21,6524.17,6311.49,6268.57,6229.97,6141.23,6102.7,6087.93,6058.35,6118.58,6176.31,6290.55,6259.17,6241.54,6476.33,6489.15,6576.01,6533.09,6527.75,6514.04,6487.35,6438.2,6435.43,6408.6,6284.5,6298.6,6351.79,6373.28,6379.86,6331.57,6304.96,6296.12,6342.99,6392.1,6434.5,6495.71,6497.39,6404.65,6462.87,6378.91,6080.43,6183.7,6264.61,6297.72,6275.31,6325.24,6375.01,6467.36,6440.83,6467.11,6690.64,6675.4,6805.56,6479.67,6525.63,6498.44,6497.03,6262.45,6331.79,6439.97,6438.1,6495.46,6535.74,6541.62,6470.16,6468.78,6368.13,6278.16,6238.12,6332.33,6322.49,6329.06,6400.95,6559.96,6600.98,6602.74,6589.5,6626.51,6581.27,6577.39,5824.63],"buys":5,"lastBuys":[{"d":"2025-12-09","what":"창업 초코퀀트","amt":5000.0,"cash":5025.0},{"d":"2025-12-09","what":"보조템 쿨링 패드","amt":320,"cash":1005.68},{"d":"2026-12-09","what":"회의실 문현 소호 회의실","amt":2500,"cash":4074.63},{"d":"2026-12-09","what":"팀원 추세 애널리스트","amt":1100,"cash":2974.63},{"d":"2026-12-09","what":"가구 황금 황소 트로피","amt":680,"cash":2294.63}]},"개발팀장":{"nm":"개발팀장","tier":"대표","bal":38893.68,"pnl":71066.66,"net":72112.51,"assets":33218.83,"dep":0.0,"loan":0.0,"comp":"코드 알파 테크","off":"wall","offNm":"월가 트레이딩 플로어","meet":"B","meetNm":"BIFC 오피스 회의실","meetVal":4200.0,"crew":["추세 애널리스트","실적·밸류 리서처","일목균형표 마스터"],"furn":["6모니터 트레이딩 데스크","에스프레소 머신"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":25342.03,"gross":55190.86,"pay":1308.24,"bonus":28540.59,"days":251,"lv":10,"sal":8.0,"loyal":83,"word":"보통","books":["ichimoku"],"items":["glass"]},"value":{"nm":"실적·밸류 리서처","pnl":20200.36,"gross":39784.73,"pay":1259.3,"bonus":18325.07,"days":199,"lv":10,"sal":10.0,"loyal":83,"word":"보통","books":["ma"],"items":["wrist"]},"ichimoku":{"nm":"일목균형표 마스터","pnl":28517.47,"gross":78267.42,"pay":1781.26,"bonus":47968.69,"days":163,"lv":10,"sal":17.0,"loyal":83,"word":"보통","books":[],"items":[]}},"real":-2993.26,"sal":25.0,"cnet":74059.92,"dint":1030.15,"tr":24,"win":37.5,"mdd":-62.85,"play":"균형 (MA50 추세 · 분산)","look":"gm-black","sec":"오지현 A","secItem":[],"secUp":[],"adv":["정하린 B"],"advItem":[],"cars":["플래그십 럭셔리 SUV"],"carVal":6688.83,"books":{"ichimoku":1,"ma":1},"items":{"glass":1,"wrist":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":352.1,"cha":12.0,"chaB":{"car":0.01,"loan":0.05,"rate":0.0003,"loyal":0},"trophies":["pnl1","lv3","tlv7","pnl5","rank1","lv5","pnl20","car1","net3","tlv10","net6","dep3","net12"],"trCount":13,"furnProfit":10.0,"crewLoyalSum":249,"events":14,"bankrupts":0,"curve":[4870.7,4647.31,4529.71,3723.64,3590.04,3656.16,3173.07,3921.71,4946.7,5131.05,5063.6,5247.39,5233.3,4968.25,4835.99,4553.1,4473.78,5190.1,5849.2,5905.83,5578.39,6291.95,6322.49,6233.32,5606.99,5867.27,5830.43,5070.39,6281.47,6855.86,7086.57,7407.84,8087.99,8454.65,8056.04,7162.93,7776.81,7084.77,6287.02,5711.31,6904.92,7300.48,7089.37,7269.64,6364.26,6464.54,6414.82,6772.64,6606.67,7067.06,6528.64,7074.71,8302.83,7536.25,7362.3,7448.07,6789.21,8266.39,8058.96,7078.79,8386.35,8377.99,8356.48,7163.54,6760.37,7992.79,8384.89,7357.45,7120.48,6039.92,6361.38,5962.64,6151.44,4751.89,3593.1,3141.02,4185.46,4549.17,4578.77,4755.26,4744.58,9245.33,10198.24,10450.7,12269.41,14666.52,16935.57,17759.05,19959.77,19315.81,18487.78,21340.64,19846.17,23934.56,24075.98,21125.83,23663.41,27022.3,29961.97,29342.54,34267.75,43049.44,42401.61,50172.5,51637.54,47985.45,50588.39,53711.5,47389.67,45530.96,43278.68,51338.43,52185.47,54241.19,62906.3,61725.76,65896.24,67473.89,68993.75,71914.46,71472.71,69097.1,47520.66,54942.71,50033.64,41689.58,57958.92,60980.2,76363.9,68008.48,63774.22,76329.85,74961.54,60638.87,58771.78,62999.71,57006.53,69616.16,78842.75,71401.89,63387.01,70336.24,65535.63,66275.57,74427.9,75588.62,70789.53,77134.9,76307.26,71982.03,68091.44,68243.16,73539.51,72152.84,67123.95,64238.5,63346.1,60732.46,55486.11,65257.47,67161.98,72393.37,89239.8,85329.62,84423.5,90198.95,88939.41,87481.84,91031.39,96761.34,96162.14,95389.52,88130.48,87284.91,85413.06,86444.9,83891.43,85736.8,86000.65,92802.37,90055.81,90227.5,86920.98,87531.56,93460.64,94282.22,93893.69,92625.49,89862.4,94284.58,92519.9,90716.01,90627.0,99057.53,102044.11,115789.46,119689.38,116202.87,116135.77,118370.67,113603.38,114476.39,115794.37,117417.59,122398.68,126681.09,128838.73,127736.44,121552.71,124903.68,121044.19,119497.44,110156.21,108838.97,102300.56,105582.37,105865.52,108960.09,101911.06,101574.1,105091.59,108975.33,112101.51,108806.95,100045.04,96462.96,98100.84,101639.61,87066.83,88590.99,92636.91,91197.59,98178.52,97307.43,94686.69,88861.03,87122.68,86983.5,82101.18,69869.15,78018.8,74773.83,73194.65,76313.44,77205.64,79149.74,78585.91,79351.46,74011.23,70489.8,71421.4,72112.51],"buys":19,"lastBuys":[{"d":"2026-04-17","what":"팀원 일목균형표 마스터","amt":2300,"cash":2491.89},{"d":"2026-04-22","what":"고문 정하린","amt":3200,"cash":3152.56},{"d":"2026-04-24","what":"비서 오지현","amt":2600,"cash":4391.93},{"d":"2026-05-01","what":"차량 플래그십 럭셔리 SUV","amt":7651,"cash":4349.0},{"d":"2026-05-08","what":"사무실 월가 트레이딩 플로어","amt":7000,"cash":5453.68},{"d":"2026-05-13","what":"회의실 BIFC 오피스 회의실","amt":6000,"cash":2608.01}]},"운영팀장":{"nm":"운영팀장","tier":"대표","bal":15181.74,"pnl":44579.6,"net":45386.51,"assets":30204.77,"dep":0.0,"loan":0.0,"comp":"그린 오퍼레이션","off":"wall","offNm":"월가 트레이딩 플로어","meet":"B","meetNm":"BIFC 오피스 회의실","meetVal":4200.0,"crew":["실적·밸류 리서처","리스크 가드"],"furn":["에스프레소 머신"],"cs":{"value":{"nm":"실적·밸류 리서처","pnl":41506.0,"gross":62607.46,"pay":1635.3,"bonus":19466.16,"days":251,"lv":10,"sal":10.0,"loyal":83,"word":"보통","books":["fg"],"items":["cushion"]},"guard":{"nm":"리스크 가드","pnl":1276.16,"gross":17966.63,"pay":1867.6,"bonus":14822.87,"days":148,"lv":10,"sal":20.0,"loyal":69,"word":"보통","books":["atr"],"items":[]}},"real":1797.38,"sal":25.0,"cnet":42782.22,"dint":339.47,"tr":39,"win":48.7,"mdd":-27.81,"play":"균형 (MA50 추세 · 분산)","look":"gm-beige","sec":"정미래 B","secItem":[],"secUp":[],"adv":["정하린 B"],"advItem":[],"cars":["국산 프리미엄 세단"],"carVal":5134.77,"books":{"atr":1,"fg":1},"items":{"cushion":1},"equity":{"초코":{"pct":10,"cost":512.0}},"eqEarn":0.0,"insPaid":117.98,"insGot":700.16,"maint":238.5,"cha":10.0,"chaB":{"car":0.008,"loan":0.04,"rate":0.00025,"loyal":0},"trophies":["pnl1","lv3","tlv7","pnl5","lv5","pnl20","net3","car1","tlv10","net6"],"trCount":10,"furnProfit":1.7,"crewLoyalSum":152,"events":21,"bankrupts":0,"curve":[4860.95,5070.99,4984.02,4428.43,4344.05,4382.5,4035.26,4715.48,5299.13,5317.95,5530.77,5662.95,5653.15,5481.98,5385.2,5189.0,5170.85,5569.21,6027.94,6049.39,5840.11,6624.46,6655.21,6591.87,6183.22,6438.4,6410.98,5920.17,6637.39,7012.58,7162.16,6861.33,7314.88,7507.81,7283.17,6801.58,7448.14,7028.23,6591.37,6222.68,6924.62,7180.59,7063.27,7164.0,6629.41,6698.97,6669.25,6906.38,6800.46,7090.93,6771.74,7120.59,7927.37,7586.32,7531.35,7566.04,7296.09,8088.51,7991.57,7556.95,8044.0,8043.05,8028.91,7535.26,7373.98,7779.03,7943.36,7518.49,7423.14,6990.26,7137.1,6978.3,7057.56,6494.74,6022.62,5839.48,6302.88,6457.96,6470.49,6546.44,6536.98,8365.45,8748.16,8834.06,9841.39,11022.55,11912.88,12330.38,13246.03,13091.75,12969.32,14107.24,13865.94,15442.7,15781.18,15104.32,15824.26,16557.12,17424.99,17222.72,18526.75,20262.35,19960.18,22098.13,22572.84,21456.92,23539.43,24258.79,22807.23,22495.92,21809.11,24169.63,24857.44,25884.57,29021.49,28732.18,30150.36,31152.57,31948.86,32720.52,32787.97,31981.79,26103.85,27335.12,25799.42,23718.91,29713.19,30663.04,31904.15,29745.83,28654.23,33677.26,33230.86,29177.97,28630.09,30156.82,28560.14,33217.22,36451.55,34288.59,32037.29,34595.71,33022.23,33778.02,36948.78,37296.34,35803.26,38273.36,37966.5,36626.09,35423.64,35441.79,37473.11,37013.41,35452.3,34547.21,34167.73,33361.68,31737.36,35418.45,36173.49,38213.23,42164.18,40886.11,40631.0,42904.94,42540.91,42037.78,43362.89,45746.06,45493.31,45187.23,42849.86,42618.49,41984.35,42452.18,41574.61,42252.85,42410.13,45231.05,44376.07,44433.47,43290.72,43379.17,45916.35,46089.86,45897.88,45494.23,44558.61,46298.31,45660.44,45091.15,45054.37,49063.84,50338.33,54347.49,55999.5,54873.14,54840.48,55804.48,54183.03,54533.8,55041.52,55683.73,57760.13,59607.79,60586.15,60220.08,58307.35,59473.07,58460.96,57985.34,54945.25,54658.12,52483.0,53957.12,53865.6,55159.43,52641.86,52655.86,54565.35,56110.14,57343.26,56122.22,53105.55,51850.98,52568.9,53643.92,48751.49,49391.94,51061.58,50564.95,53430.57,53136.04,52224.36,50209.64,49653.79,49819.15,48164.28,43877.85,47153.43,45672.09,45190.21,46448.82,46960.57,47774.16,47358.58,47775.48,45783.31,44584.19,45109.3,45386.51],"buys":16,"lastBuys":[{"d":"2026-06-08","what":"비서 정미래","amt":1800,"cash":2515.25},{"d":"2026-06-11","what":"사무실 오션뷰 스카이 라운지","amt":3000,"cash":2306.01},{"d":"2026-06-15","what":"차량 국산 프리미엄 세단","amt":5874,"cash":6126.0},{"d":"2026-06-15","what":"고문 정하린","amt":3200,"cash":2926.0},{"d":"2026-08-04","what":"사무실 월가 트레이딩 플로어","amt":7000,"cash":5000.0},{"d":"2026-09-21","what":"회의실 BIFC 오피스 회의실","amt":6000,"cash":3537.03}]},"디자이너":{"nm":"디자이너","tier":"대표","bal":994.85,"pnl":-40.15,"net":3104.85,"assets":2110.0,"dep":0.0,"loan":0.0,"comp":"픽셀 하버 스튜디오","off":"garage","offNm":"낡은 스타트업 단칸방","meet":"C","meetNm":"문현 소호 회의실","meetVal":1750.0,"crew":[],"furn":["에스프레소 머신"],"cs":{},"real":-40.15,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":2,"win":0.0,"mdd":-20.65,"play":"보수 (RSI2 저점 · 6% 익절)","look":"gf-beige","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"glass":1},"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0,"maint":0.0,"cha":5,"chaB":{"car":0.004,"loan":0.02,"rate":0.000125,"loyal":0},"trophies":[],"trCount":0,"furnProfit":0.0,"crewLoyalSum":0,"events":3,"bankrupts":0,"curve":[3912.83,3896.33,3730.38,3722.68,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85,3104.85],"buys":6,"lastBuys":[{"d":"2025-12-09","what":"창업 픽셀 하버 스튜디오","amt":5000.0,"cash":5025.0},{"d":"2025-12-09","what":"회의실 문현 소호 회의실","amt":2500,"cash":1722.09},{"d":"2025-12-09","what":"의상 베이지 트렌치코트","amt":360,"cash":1362.09},{"d":"2025-12-09","what":"가구 에스프레소 머신","amt":360,"cash":1002.09},{"d":"2025-12-11","what":"보조템 블루라이트 퀀트 안경","amt":160,"cash":1223.18},{"d":"2025-12-15","what":"세트 블랙타이 갈라 세트","amt":610,"cash":994.85}]},"QA 팀장":{"nm":"QA 팀장","tier":"사원","bal":16263.96,"pnl":-81.4,"net":16263.96,"assets":0.0,"dep":0.0,"loan":0.0,"comp":"","off":"default","offNm":"오션뷰 대회의실","meet":"","meetNm":"","meetVal":0.0,"crew":[],"furn":[],"cs":{},"real":-81.4,"sal":6300.0,"cnet":0.0,"dint":434.12,"tr":67,"win":47.8,"mdd":-4.65,"play":"보수·초보 (3일 하락 반등 · 4일 만기)","look":"gf-black","sec":"","secItem":[],"secUp":[],"adv":[],"advItem":[],"cars":[],"carVal":0.0,"books":{},"items":{"glass":1},"equity":{},"eqEarn":0.0,"insPaid":29.07,"insGot":120.32,"maint":0.0,"cha":4,"chaB":{"car":0.003,"loan":0.02,"rate":0.0001,"loyal":0},"trophies":["rank1"],"trCount":1,"furnProfit":0.0,"crewLoyalSum":0,"events":4,"bankrupts":0,"curve":[10024.2,9558.25,9589.2,9591.3,9622.26,9653.83,9659.25,9688.55,9721.12,9752.91,9781.67,9811.35,9847.32,9850.86,9868.86,9886.99,9927.86,9962.74,9989.06,9999.96,10037.33,10055.47,10093.71,10114.97,10146.42,10178.56,10228.79,10241.03,10262.92,10304.97,10322.44,10357.69,10390.55,10414.56,10446.11,10483.21,10509.76,10584.64,10611.97,10628.56,10698.33,10728.13,10741.14,10749.34,10781.85,10822.01,10854.64,10888.7,10903.78,10940.18,10938.5,10966.07,11002.03,11035.47,11042.22,11090.62,11058.09,11127.43,11108.37,11124.95,11140.22,11173.65,11206.02,11223.19,11247.75,11284.5,11304.89,11314.95,11335.65,11335.38,11358.09,11376.73,11402.87,11435.21,11456.59,11500.46,11526.38,11555.56,11582.25,11604.71,11622.62,11635.89,11668.27,11681.98,11713.94,11726.74,11745.55,11773.24,11803.14,11826.88,11847.84,11882.15,11920.14,11939.77,11968.74,11993.87,12014.5,12044.69,12068.56,12081.4,12112.7,12175.82,12192.58,12213.44,12251.88,12281.85,12305.45,12367.74,12338.5,12365.7,12414.36,12451.92,12476.72,12517.05,12517.25,12560.22,12583.52,12585.01,12636.36,12664.1,12707.85,12737.02,12772.05,12786.16,12826.98,12799.97,12838.81,12863.52,12892.06,12921.03,12945.25,12970.96,12999.95,13029.82,13006.45,13051.95,13062.63,13086.16,13102.44,13133.44,13168.47,13197.74,13232.73,13272.11,13353.63,13365.18,13391.71,13432.87,13490.12,13483.54,13480.44,13507.46,13554.51,13589.45,13564.61,13601.67,13645.26,13666.44,13692.93,13730.31,13765.67,13777.63,13779.3,13791.7,13838.55,13854.25,13923.12,13967.56,13974.57,14009.08,14025.18,14044.07,14070.96,14058.92,14060.07,14088.57,14125.57,14153.27,14185.27,14213.27,14241.94,14295.81,14351.99,14375.47,14370.56,14399.16,14422.01,14435.98,14466.57,14488.69,14508.19,14528.85,14563.37,14580.59,14592.8,14636.75,14644.11,14672.67,14717.3,14739.05,14757.28,14768.91,14801.43,14821.23,14850.97,14873.67,14901.06,14907.86,14945.01,14983.31,15006.28,15026.19,15071.3,15138.17,15084.47,15152.82,15186.25,15232.9,15283.15,15297.97,15323.02,15379.28,15402.95,15468.75,15427.16,15462.49,15496.21,15533.84,15523.57,15554.51,15574.15,15599.6,15641.57,15685.83,15708.4,15719.45,15743.1,15774.91,15769.55,15776.1,15787.64,15829.24,15852.28,15908.71,15939.1,15958.59,15988.37,16016.83,16047.7,16077.58,16234.03,16263.96],"buys":2,"lastBuys":[{"d":"2025-12-10","what":"보조템 블루라이트 퀀트 안경","amt":160,"cash":3320.94},{"d":"2025-12-10","what":"세트 탑건 파일럿 세트","amt":320,"cash":3000.94}]}}}};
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
