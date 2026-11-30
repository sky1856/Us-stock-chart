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
  function shopOwned(k) { return !!(SHOP.owned && SHOP.owned[k]) || !!(outfitOf(k) && !outfitOf(k).price); }
  function accOwned(k) { return k === 'none' || !!(SHOP.accs && SHOP.accs[k]) || !!(accOf(k) && !accOf(k).price); }
  function shopVer() {
    return [Object.keys(SHOP.owned || {}).length, Object.keys(SHOP.accs || {}).length,
      Math.round(hqNum(SHOP.spent)), Math.round(hqNum(SHOP.bonus)), Math.round(shopPnl())].join('|');
  }

  /* 👀 입어보기 — 구매 전 미리 착용 상태(상점에서만) */
    var TRY, meTrying, meAccTrying;
  function paintShopPrev() {
    var host = document.getElementById('shopPrev');
    if (!host) return;
    var sig = [meModel.sex, meModel.fit, meModel.acc, meModel.face, TRY ? 1 : 0].join('|');
    if (host.getAttribute('data-sig') !== sig) {
      var html = holoBodyHTML(modelAvatar(meModel), { mini: true, tag: 'HOLO FIT-ON' });
      host.innerHTML = html;
      host.setAttribute('data-sig', sig);
      /* 🔒 위에 따라오는 컴팩트 바도 같은 전신 컷으로 즉시 바뀐다 — 착용해보기/입기 한 번에 반영 */
      var mini = document.getElementById('shopPrevMini');
      if (mini) { mini.innerHTML = html; mini.setAttribute('data-sig', sig); }
    }
    host.setAttribute('data-mezoom', 'shop');
    host.setAttribute('role', 'button');
    host.setAttribute('tabindex', '0');
    host.setAttribute('title', '내 캐릭터 전신 크게 보기');
    var lk = shopLook(meModel.fit);
    var labTxt = lookLabel(lk, meModel.sex === 'f' ? 'f' : 'm') + (TRY ? ' · 미리 착용 중' : '');
    Array.prototype.forEach.call(document.querySelectorAll('#shopModal [data-shop-me="look"]'), function (lab) {
      lab.textContent = labTxt;
    });
    Array.prototype.forEach.call(document.querySelectorAll('#shopModal [data-shop-me="note"]'), function (note) {
      note.textContent = TRY
        ? '착용 전 미리보기 중입니다 — 구매하면 내 것이 됩니다'
        : '✨ 착용해보기로 구매 전에 미리 착용해 볼 수 있습니다';
    });
    Array.prototype.forEach.call(document.querySelectorAll('#shopModal [data-shop-me="note-mini"]'), function (note) {
      note.textContent = TRY
        ? '착용 전 미리보기 중 — 구매하면 내 것이 됩니다'
        : '👀 아래 카드에서 착용해보기 → 여기 바로 반영됩니다';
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
      { k: 'ceo', em: '👔', nm: '대표몰' },
      { k: 'mall', em: '👗', nm: '비서몰' } ] },
    { k: 'company', em: '🏢', nm: '회사', subs: [
      { k: 'office', em: '🏢', nm: '사무실' },
      { k: 'meet', em: '🏛️', nm: '회의실' },
      { k: 'staff', em: '💼', nm: '비서·고문' },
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
        return '<button type="button" class="shop-sb' + (on ? ' on' : '') + '" data-shop-pane="' + x.k + '"'
          + ' aria-pressed="' + (on ? 'true' : 'false') + '">' + x.em + ' ' + x.nm + '</button>';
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
  function shopViewGo(bigK, paneK) {
    var t = shopTabOf(bigK || (SHOP_VIEW && SHOP_VIEW.big) || 'fashion');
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
    if (!TRY) TRY = { fit: meModel.fit, acc: meModel.acc };
    customTarget = 'me';
    meModel.fit = k;                     /* 의상만 — 액세서리는 그대로 유지 */
    meTrying = k;
    afterCustomize();
    paintShop();
    hqToast('✨ ' + outfitLabel(l, meModel.sex === 'f' ? 'f' : 'm') + ' 착용 전 미리보기 — 구매하면 내 옷이 됩니다 (' + hqUSD(l.price) + ')', 'ok');
  }
  /* 🕶️ 액세서리 입어보기 — 의상은 그대로 */
  function shopTryAcc(k) {
    var a = accOf(k);
    if (!a || accOwned(k)) return;
    if (!TRY) TRY = { fit: meModel.fit, acc: meModel.acc };
    customTarget = 'me';
    meModel.acc = k;
    meAccTrying = k;
    afterCustomize();
    paintShop();
    hqToast('✨ ' + a.label + ' 착용 전 미리보기 — 구매하면 내 아이템이 됩니다 (' + hqUSD(a.price) + ')', 'ok');
  }
  /* ✨ 세트 입어보기 — 포함된 의상 + 대표 액세서리를 한 번에 */
  function shopTrySet(k) {
    var st = setOf(k);
    if (!st) return;
    if (!TRY) TRY = { fit: meModel.fit, acc: meModel.acc };
    customTarget = 'me';
    meModel.fit = st.fit;
    meModel.acc = st.accs[0] || 'none';
    meTrying = st.fit; meAccTrying = st.accs[0] || '';
    afterCustomize();
    paintShop();
    hqToast('✨ ' + st.label + ' 착용 전 미리보기 — ' + st.note + ' (' + hqUSD(st.price) + ')', 'ok');
  }
  function shopTryReset() {
    if (!TRY) return;
    meModel.fit = TRY.fit;
    meModel.acc = TRY.acc;
    TRY = null;
    meTrying = ''; meAccTrying = '';
    afterCustomize();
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
    } else {                                     /* ✨ 착용해보기 + 구매 */
      act = '<button type="button" class="shop-b try' + (TRY && meTrying === l.k ? ' on' : '') + '" data-try="' + l.k
          + '">✨ 착용해보기</button>'
        + '<button type="button" class="shop-b buy" data-buy="' + l.k + '">' + hqUSD(l.price) + ' 구매</button>';
    }
    return '<div class="shop-c' + (own ? ' owned' : ' locked') + (TRY && meTrying === l.k ? ' trying' : '') + '" data-look="' + l.k + '">'
      + (typeof sexBadgeHTML === 'function' ? sexBadgeHTML(l) : '')
      + '<span class="shop-ph" data-fitzoom="' + l.k + ':' + sx + '" role="button" tabindex="0"'
      + ' aria-label="' + escAttr(outfitLabel(l, sx)) + ' 전신 크게 보기" title="전신 사진 크게 보기">'
      + (ph ? '<img alt="" loading="lazy" src="' + ph + '">' : '')
      + '<span class="shop-ph-z">🔍 전신</span></span>'
      + '<span class="shop-nm">' + outfitLabel(l, sexKey) + '</span>'
      + '<span class="shop-tag' + (l.price ? '' : ' free') + '">' + (l.price ? hqUSD(l.price) : '무료') + '</span>'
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
    var trying = TRY && meTrying === st.fit && st.accs.indexOf(meModel.acc) >= 0;
    return '<div class="set-c' + (own ? ' owned' : '') + (trying ? ' trying' : '') + '">'
      + (typeof sexBadgeHTML === 'function' ? sexBadgeHTML(st) : '')
      + '<span class="set-ph" data-setzoom="' + st.k + ':' + sx + '" role="button" tabindex="0"'
      + ' aria-label="' + escAttr(st.label) + ' 전신 크게 보기" title="전신 사진 크게 보기">'
      + (ph ? '<img alt="" loading="lazy" src="' + ph + '">' : '')
      + '<span class="shop-ph-z">🔍 전신</span></span>'
      + '<b class="set-nm">' + st.label + ' <i class="ck6-cha-b">✨ 매력 +' + hqNum(st.cha) + '</i></b>'
      + '<i class="set-note">' + st.note + '</i>'
      + '<span class="set-p">' + hqUSD(st.price) + '<em>단품 ' + hqUSD(full) + '</em></span>'
      + (own ? '<button type="button" class="set-b wear" data-shopwear="set:' + st.k + '"'
          + ' title="세트를 바로 착용합니다">' + (String(meModel.fit || '') === st.fit ? '착용 중' : '착용') + '</button>'
        : '<button type="button" class="set-b try" data-settry="' + st.k + '">✨ 세트 착용해보기</button>'
          + '<button type="button" class="set-b buy" data-setbuy="' + st.k + '">세트 구매</button>')
      + '</div>';
  }

  function paintShop() {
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
        el.setAttribute('title', '현금이 마이너스입니다 — 총순자산(현금+예금−대출+자산)으로 판정합니다');
      } else {
        el.textContent = hqUSD(bal);
        el.classList.remove('on-debt');
        el.removeAttribute('title');
      }
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-wbreak]'), function (el) {
      var bk = bank();
      el.innerHTML = '기본 <b>' + hqUSD(HQ_BASE) + '</b> + 운용손익 <i>' + hqSigned(pnl) + '</i>'
        + (hqNum(SHOP.earn) ? ' <em>(일급·퀴즈 ' + hqSigned(SHOP.earn) + ')</em>' : '')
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
        var p = hqNum(setOf(b.getAttribute('data-setbuy')).price);
        var lack = !adminMode() && p > bal + 1e-9;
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
      if (!st) return;
      meModel.fit = st.fit;
      meModel.acc = st.accs[0] || 'none';
      label = st.label;
    } else if (kind === 'acc') {
      var a = accOf(k);
      if (!a) return;
      meModel.acc = k;
      label = a.label;
    } else {
      var l = outfitOf(k);
      if (!l) return;
      meModel.fit = k;
      label = outfitLabel(l, meModel.sex === 'f' ? 'f' : 'm');
    }
    TRY = null; meTrying = ''; meAccTrying = '';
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
    hqToast('🕶️ ' + a.label + ' 구매 완료 — ' + hqUSD(price) + ' 차감 · 지갑 ' + hqUSD(shopBalance()), 'ok');
    if (typeof lbPush === 'function') lbPush(true);
    return true;
  }
  /* ✨ 세트 구매 — 포함된 의상·액세서리 전부 해금 */
  function shopSetBuy(k, conf) {
    var st = setOf(k);
    if (!st) return false;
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
    var name = String((typeof LIVE !== 'undefined' && LIVE.myName) || '게스트').slice(0, 14);
    var ln = document.getElementById('lname');
    if (inputId === 'lreq' && ln && String(ln.value || '').trim()) name = String(ln.value).trim().slice(0, 14);
    var line = '[옷장 요청 · ' + name + '] ' + txt.slice(0, 160);
    var key = (typeof livePerson === 'function') ? livePerson(name, '', (typeof liveLook === 'function' ? liveLook() : null)) : 'me';
    extra.push({ a: key, t: nowLabel(), tag: detect(line), kind: 'chat', x: line });
    if (typeof liveInsertRow === 'function') liveInsertRow(line, 'question', name);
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
        .then(function (rows) {
          LB.busy = false;
          if (Array.isArray(rows)) {
            lbSetRows(lbMergeStaff(lbNormalizeRows(rows)));
            LB.at = Date.now();
            try { resolveGuestName(); } catch (e) {}
            lbPaint();
            /* 🏁 2026-12-01 #33769 — 관리자 창의 '등록된 참가자 전체'도 같은 목록으로 다시 그린다.
               (대회 초기화 직후 예전 6명이 남아 보이던 원인) */
            try { paintAdmWallets(); } catch (e) {}
            try { poachConsume(rows); } catch (e) {}
          } else { lbSetRows(lbMergeStaff([])); lbPaint(); try { paintAdmWallets(); } catch (e) {} }
        }).catch(function () { LB.busy = false; lbSetRows(lbMergeStaff([])); lbPaint(); try { paintAdmWallets(); } catch (e) {} });
    } catch (e) { LB.busy = false; }
  }
  function lbPaint() {
    var me = lbName();
    var rows = (LB.rows || []).slice(0, 12);
    var list = rows.map(function (r, i) {
      var mine = String(r.name) === me;
      return '<li' + (mine ? ' class="me"' : '') + '><b>' + (i + 1) + '</b>'
        + '<span class="lb-n">' + esc(String(r.name == null ? '—' : r.name)) + '</span>'
        + '<span class="lb-b">' + hqUSD(r.balance) + '</span>'
        + '<span class="lb-p">' + hqSigned(r.pnl) + '</span>'
        + '<span class="lb-o">' + hqNum(r.outfits_count) + '벌</span></li>';
    }).join('');
    if (!list) {
      list = '<li class="empty">' + (LB.fails ? '순위 서버에 연결하지 못했습니다' : '아직 기록이 없습니다 — 지갑을 열면 순위에 올라갑니다') + '</li>';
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
    window.addEventListener('resize', shopPinQueue);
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
      holoZoom(modelAvatar(meModel),
        '내 캐릭터 · ' + lookLabel(shopLook(meModel.fit), meModel.sex === 'f' ? 'f' : 'm'),
        '🛏️ 지금 착용한 의상과 액세서리 · 탭해서 크게 봤습니다');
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
  HQ_SIM = {"3":{"qqq":-9.18,"start":"2026-08-31","asOf":"2026-11-27","days":63,"staff":{"수석 고문":{"bal":1292.51,"pnl":-192.49,"net":4652.51,"assets":3360.0,"dep":0.0,"loan":0.0,"comp":"월가 오션 캐피털","off":"garage","offNm":"낡은 스타트업 단칸방","crew":["추세 애널리스트"],"furn":["6모니터 트레이딩 데스크","황금 황소 트로피"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":0.0,"gross":0.0,"pay":0.0,"bonus":0.0,"days":0,"lv":1,"sal":8.0,"loyal":58,"word":"불만","books":["ma"],"items":["term"]}},"real":-192.49,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":18,"win":38.9,"mdd":-35.5,"play":"공격·추세 (MA60 눌림 · 20일 돌파)","look":"gm-tux","tier":"대표","nm":"수석 고문","sec":"","adv":[],"cars":[],"cha":5,"trophies":[],"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0},"초코":{"bal":3103.32,"pnl":128.32,"net":6833.32,"assets":3730.0,"dep":0.0,"loan":0.0,"comp":"초코 알파 캐피탈","off":"garage","offNm":"낡은 스타트업 단칸방","crew":["추세 애널리스트","스윙 스카우터"],"furn":["황금 황소 트로피"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":0.0,"gross":0.0,"pay":0.0,"bonus":0.0,"days":0,"lv":1,"sal":8.0,"loyal":58,"word":"불만","books":[],"items":["cool"]},"scout":{"nm":"스윙 스카우터","pnl":0.0,"gross":0.0,"pay":0.0,"bonus":0.0,"days":0,"lv":1,"sal":14.0,"loyal":58,"word":"불만","books":[],"items":[]}},"real":128.32,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":23,"win":60.9,"mdd":-8.76,"play":"공격·스윙 (RSI2 반등 · MA20 익절)","look":"gf-crown","tier":"대표","nm":"초코","sec":"","adv":[],"cars":[],"cha":1,"trophies":[],"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0},"개발팀장":{"bal":358.47,"pnl":-1298.35,"net":6248.47,"assets":5890.0,"dep":0.0,"loan":0.0,"comp":"코드 알파 테크","off":"garage","offNm":"낡은 스타트업 단칸방","crew":["추세 애널리스트","실적·밸류 리서처"],"furn":["에스프레소 머신","6모니터 트레이딩 데스크"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":-674.54,"gross":95.29,"pay":297.68,"bonus":472.15,"days":62,"lv":4,"sal":8.0,"loyal":25,"word":"이직 희망","books":["ichimoku"],"items":["glass"]},"value":{"nm":"실적·밸류 리서처","pnl":-254.7,"gross":394.88,"pay":372.1,"bonus":277.48,"days":62,"lv":4,"sal":10.0,"loyal":47,"word":"불만","books":["ma"],"items":["wrist"]}},"real":-369.06,"sal":25.0,"cnet":-929.29,"dint":6.82,"tr":5,"win":0.0,"mdd":-36.08,"play":"균형 (MA50 추세 · 분산)","look":"gm-black","tier":"대표","nm":"개발팀장","sec":"","adv":[],"cars":[],"cha":4,"trophies":["lv3","pnl1"],"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0},"운영팀장":{"bal":1612.22,"pnl":-509.78,"net":6102.22,"assets":4490.0,"dep":0.0,"loan":0.0,"comp":"그린 오퍼레이션","off":"garage","offNm":"낡은 스타트업 단칸방","crew":["실적·밸류 리서처"],"furn":["에스프레소 머신"],"cs":{"value":{"nm":"실적·밸류 리서처","pnl":-69.23,"gross":820.62,"pay":372.1,"bonus":517.75,"days":62,"lv":4,"sal":10.0,"loyal":54,"word":"불만","books":["fg"],"items":["cushion"]}},"real":-440.55,"sal":25.0,"cnet":-69.23,"dint":0.0,"tr":11,"win":18.2,"mdd":-28.05,"play":"균형 (MA50 추세 · 분산)","look":"gm-beige","tier":"대표","nm":"운영팀장","sec":"","adv":[],"cars":[],"cha":4,"trophies":["pnl1","lv3"],"equity":{"초코":{"pct":10,"cost":683.0}},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0},"디자이너":{"bal":1434.76,"pnl":-775.82,"net":4904.76,"assets":3470.0,"dep":0.0,"loan":0.0,"comp":"픽셀 하버 스튜디오","off":"garage","offNm":"낡은 스타트업 단칸방","crew":["캔들 패턴 스캐너"],"furn":["에스프레소 머신"],"cs":{"candle":{"nm":"캔들 패턴 스캐너","pnl":-744.51,"gross":111.94,"pay":409.31,"bonus":447.14,"days":62,"lv":4,"sal":11.0,"loyal":30,"word":"이직 희망","books":["rsi"],"items":["glass"]}},"real":-31.31,"sal":25.0,"cnet":-744.51,"dint":5.58,"tr":10,"win":40.0,"mdd":-28.1,"play":"보수 (RSI2 저점 · 6% 익절)","look":"gf-beige","tier":"대표","nm":"디자이너","sec":"","adv":[],"cars":[],"cha":6,"trophies":["pnl1","lv3"],"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0},"QA 팀장":{"bal":11097.78,"pnl":-78.68,"net":11097.78,"assets":0.0,"dep":0.0,"loan":0.0,"comp":"","off":"default","offNm":"오션뷰 대회의실","crew":[],"furn":[],"cs":{},"real":-78.68,"sal":1575.0,"cnet":0.0,"dint":81.45,"tr":17,"win":41.2,"mdd":-4.41,"play":"보수·초보 (3일 하락 반등 · 4일 만기)","look":"gf-black","tier":"사원","nm":"QA 팀장","sec":"","adv":[],"cars":[],"cha":4,"trophies":["rank1"],"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0}}},"6":{"qqq":-12.35,"start":"2026-06-01","asOf":"2026-11-27","days":126,"staff":{"수석 고문":{"bal":1101.21,"pnl":-383.79,"net":4461.21,"assets":3360.0,"dep":0.0,"loan":0.0,"comp":"월가 오션 캐피털","off":"garage","offNm":"낡은 스타트업 단칸방","crew":["추세 애널리스트"],"furn":["6모니터 트레이딩 데스크","황금 황소 트로피"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":0.0,"gross":0.0,"pay":0.0,"bonus":0.0,"days":0,"lv":1,"sal":8.0,"loyal":58,"word":"불만","books":["ma"],"items":["term"]}},"real":-383.79,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":32,"win":31.2,"mdd":-39.12,"play":"공격·추세 (MA60 눌림 · 20일 돌파)","look":"gm-tux","tier":"대표","nm":"수석 고문","sec":"","adv":[],"cars":[],"cha":5,"trophies":[],"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0},"초코":{"bal":3679.68,"pnl":704.68,"net":7409.68,"assets":3730.0,"dep":0.0,"loan":0.0,"comp":"초코 알파 캐피탈","off":"garage","offNm":"낡은 스타트업 단칸방","crew":["추세 애널리스트","스윙 스카우터"],"furn":["황금 황소 트로피"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":0.0,"gross":0.0,"pay":0.0,"bonus":0.0,"days":0,"lv":1,"sal":8.0,"loyal":58,"word":"불만","books":[],"items":["cool"]},"scout":{"nm":"스윙 스카우터","pnl":0.0,"gross":0.0,"pay":0.0,"bonus":0.0,"days":0,"lv":1,"sal":14.0,"loyal":58,"word":"불만","books":[],"items":[]}},"real":704.68,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":50,"win":68.0,"mdd":-8.65,"play":"공격·스윙 (RSI2 반등 · MA20 익절)","look":"gf-crown","tier":"대표","nm":"초코","sec":"","adv":[],"cars":[],"cha":1,"trophies":[],"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0},"개발팀장":{"bal":897.03,"pnl":-772.74,"net":7507.03,"assets":6610.0,"dep":0.0,"loan":0.0,"comp":"코드 알파 테크","off":"garage","offNm":"낡은 스타트업 단칸방","crew":["추세 애널리스트","실적·밸류 리서처"],"furn":["에스프레소 머신","6모니터 트레이딩 데스크"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":-607.87,"gross":2076.44,"pay":633.68,"bonus":2050.63,"days":125,"lv":6,"sal":8.0,"loyal":43,"word":"불만","books":["ichimoku"],"items":["glass"]},"value":{"nm":"실적·밸류 리서처","pnl":125.0,"gross":2188.13,"pay":792.1,"bonus":1271.03,"days":125,"lv":5,"sal":10.0,"loyal":59,"word":"불만","books":["ma"],"items":["wrist"]}},"real":-289.83,"sal":25.0,"cnet":-482.91,"dint":19.78,"tr":8,"win":25.0,"mdd":-42.36,"play":"균형 (MA50 추세 · 분산)","look":"gm-black","tier":"대표","nm":"개발팀장","sec":"","adv":[],"cars":[],"cha":4,"trophies":["pnl1","lv3","rank1"],"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0},"운영팀장":{"bal":2730.88,"pnl":494.47,"net":7780.88,"assets":5050.0,"dep":0.0,"loan":0.0,"comp":"그린 오퍼레이션","off":"garage","offNm":"낡은 스타트업 단칸방","crew":["실적·밸류 리서처"],"furn":["에스프레소 머신"],"cs":{"value":{"nm":"실적·밸류 리서처","pnl":1036.06,"gross":4125.11,"pay":792.1,"bonus":2296.95,"days":125,"lv":6,"sal":10.0,"loyal":77,"word":"보통","books":["fg"],"items":["cushion"]}},"real":-541.59,"sal":25.0,"cnet":1036.06,"dint":12.72,"tr":21,"win":23.8,"mdd":-27.53,"play":"균형 (MA50 추세 · 분산)","look":"gm-beige","tier":"대표","nm":"운영팀장","sec":"","adv":[],"cars":[],"cha":4,"trophies":["pnl1","lv3"],"equity":{"초코":{"pct":10,"cost":705.0}},"eqEarn":0.0,"insPaid":17.67,"insGot":141.36},"디자이너":{"bal":1689.09,"pnl":-534.24,"net":5779.09,"assets":4090.0,"dep":0.0,"loan":0.0,"comp":"픽셀 하버 스튜디오","off":"garage","offNm":"낡은 스타트업 단칸방","crew":["캔들 패턴 스캐너"],"furn":["에스프레소 머신"],"cs":{"candle":{"nm":"캔들 패턴 스캐너","pnl":-626.49,"gross":2202.65,"pay":871.31,"bonus":1957.83,"days":125,"lv":6,"sal":11.0,"loyal":46,"word":"불만","books":["rsi"],"items":["glass"]}},"real":92.25,"sal":25.0,"cnet":-626.49,"dint":18.33,"tr":15,"win":66.7,"mdd":-35.26,"play":"보수 (RSI2 저점 · 6% 익절)","look":"gf-beige","tier":"대표","nm":"디자이너","sec":"","adv":[],"cars":[],"cha":6,"trophies":["pnl1","lv3"],"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0},"QA 팀장":{"bal":12800.5,"pnl":-52.83,"net":12800.5,"assets":0.0,"dep":0.0,"loan":0.0,"comp":"","off":"default","offNm":"오션뷰 대회의실","crew":[],"furn":[],"cs":{},"real":-52.83,"sal":3150.0,"cnet":0.0,"dint":183.33,"tr":33,"win":42.4,"mdd":-4.4,"play":"보수·초보 (3일 하락 반등 · 4일 만기)","look":"gf-black","tier":"사원","nm":"QA 팀장","sec":"","adv":[],"cars":[],"cha":4,"trophies":["rank1"],"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0}}},"9":{"qqq":7.05,"start":"2026-03-02","asOf":"2026-11-27","days":189,"staff":{"수석 고문":{"bal":1767.78,"pnl":282.78,"net":5127.78,"assets":3360.0,"dep":0.0,"loan":0.0,"comp":"월가 오션 캐피털","off":"garage","offNm":"낡은 스타트업 단칸방","crew":["추세 애널리스트"],"furn":["6모니터 트레이딩 데스크","황금 황소 트로피"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":0.0,"gross":0.0,"pay":0.0,"bonus":0.0,"days":0,"lv":1,"sal":8.0,"loyal":58,"word":"불만","books":["ma"],"items":["term"]}},"real":282.78,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":52,"win":38.5,"mdd":-32.83,"play":"공격·추세 (MA60 눌림 · 20일 돌파)","look":"gm-tux","tier":"대표","nm":"수석 고문","sec":"","adv":[],"cars":[],"cha":5,"trophies":[],"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0},"초코":{"bal":4579.19,"pnl":1734.19,"net":8439.19,"assets":3860.0,"dep":0.0,"loan":0.0,"comp":"초코 알파 캐피탈","off":"garage","offNm":"낡은 스타트업 단칸방","crew":["추세 애널리스트","실적·밸류 리서처"],"furn":["황금 황소 트로피"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":0.0,"gross":0.0,"pay":0.0,"bonus":0.0,"days":0,"lv":1,"sal":8.0,"loyal":58,"word":"불만","books":["vcp"],"items":["cool"]},"value":{"nm":"실적·밸류 리서처","pnl":0.0,"gross":0.0,"pay":0.0,"bonus":0.0,"days":0,"lv":1,"sal":10.0,"loyal":58,"word":"불만","books":[],"items":[]}},"real":1734.19,"sal":25.0,"cnet":0.0,"dint":0.0,"tr":76,"win":67.1,"mdd":-9.03,"play":"공격·스윙 (RSI2 반등 · MA20 익절)","look":"gf-crown","tier":"대표","nm":"초코","sec":"","adv":[],"cars":[],"cha":1,"trophies":["pnl1","lv3"],"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0},"개발팀장":{"bal":3534.54,"pnl":6938.49,"net":20624.54,"assets":17090.0,"dep":0.0,"loan":0.0,"comp":"코드 알파 테크","off":"sky","offNm":"오션뷰 스카이 라운지","crew":["추세 애널리스트","실적·밸류 리서처","일목균형표 마스터"],"furn":["에스프레소 머신","6모니터 트레이딩 데스크"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":4767.21,"gross":13252.94,"pay":975.68,"bonus":7510.05,"days":188,"lv":9,"sal":8.0,"loyal":83,"word":"보통","books":["ichimoku"],"items":["glass"]},"value":{"nm":"실적·밸류 리서처","pnl":4807.54,"gross":10792.97,"pay":1219.6,"bonus":4765.83,"days":188,"lv":8,"sal":10.0,"loyal":83,"word":"보통","books":["ma"],"items":["wrist"]},"ichimoku":{"nm":"일목균형표 마스터","pnl":-2889.29,"gross":4844.22,"pay":1227.57,"bonus":6505.94,"days":115,"lv":9,"sal":17.0,"loyal":27,"word":"이직 희망","books":[],"items":[]}},"real":253.02,"sal":25.0,"cnet":6685.47,"dint":246.05,"tr":21,"win":38.1,"mdd":-51.63,"play":"균형 (MA50 추세 · 분산)","look":"gm-black","tier":"대표","nm":"개발팀장","sec":"","adv":[],"cars":[],"cha":4,"trophies":["lv3","pnl1","rank1","pnl5","lv5","tlv7","net3","pnl20"],"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0},"운영팀장":{"bal":9521.02,"pnl":11235.85,"net":20911.02,"assets":11390.0,"dep":0.0,"loan":0.0,"comp":"그린 오퍼레이션","off":"garage","offNm":"낡은 스타트업 단칸방","crew":["실적·밸류 리서처","리스크 가드"],"furn":["에스프레소 머신"],"cs":{"value":{"nm":"실적·밸류 리서처","pnl":13962.2,"gross":23349.35,"pay":1219.6,"bonus":8167.55,"days":188,"lv":9,"sal":10.0,"loyal":81,"word":"보통","books":["fg"],"items":["cushion"]},"guard":{"nm":"리스크 가드","pnl":-2244.32,"gross":312.93,"pay":992.2,"bonus":1565.05,"days":81,"lv":6,"sal":20.0,"loyal":25,"word":"이직 희망","books":["atr"],"items":[]}},"real":-482.04,"sal":25.0,"cnet":11717.89,"dint":165.62,"tr":31,"win":32.3,"mdd":-23.99,"play":"균형 (MA50 추세 · 분산)","look":"gm-beige","tier":"대표","nm":"운영팀장","sec":"정미래 B","adv":[],"cars":[],"cha":4,"trophies":["pnl1","lv3","pnl5","lv5","tlv7","rank1"],"equity":{"초코":{"pct":10,"cost":654.0}},"eqEarn":0.0,"insPaid":80.54,"insGot":599.09},"디자이너":{"bal":6184.9,"pnl":3716.65,"net":11204.9,"assets":5020.0,"dep":0.0,"loan":0.0,"comp":"픽셀 하버 스튜디오","off":"garage","offNm":"낡은 스타트업 단칸방","crew":["캔들 패턴 스캐너"],"furn":["에스프레소 머신"],"cs":{"candle":{"nm":"캔들 패턴 스캐너","pnl":3610.75,"gross":12037.0,"pay":1341.56,"bonus":7084.69,"days":188,"lv":9,"sal":11.0,"loyal":81,"word":"보통","books":["rsi"],"items":["glass"]}},"real":105.9,"sal":25.0,"cnet":3610.75,"dint":150.33,"tr":37,"win":54.1,"mdd":-35.55,"play":"보수 (RSI2 저점 · 6% 익절)","look":"gf-beige","tier":"대표","nm":"디자이너","sec":"","adv":[],"cars":[],"cha":6,"trophies":["pnl1","lv3","pnl5","tlv7","lv5"],"equity":{},"eqEarn":0.0,"insPaid":16.13,"insGot":129.04},"QA 팀장":{"bal":14398.05,"pnl":-131.13,"net":14398.05,"assets":0.0,"dep":0.0,"loan":0.0,"comp":"","off":"default","offNm":"오션뷰 대회의실","crew":[],"furn":[],"cs":{},"real":-131.13,"sal":4725.0,"cnet":0.0,"dint":297.99,"tr":51,"win":43.1,"mdd":-5.04,"play":"보수·초보 (3일 하락 반등 · 4일 만기)","look":"gf-black","tier":"사원","nm":"QA 팀장","sec":"","adv":[],"cars":[],"cha":4,"trophies":["rank1"],"equity":{},"eqEarn":0.0,"insPaid":13.82,"insGot":0.0}}},"12":{"qqq":5.98,"start":"2025-11-26","asOf":"2026-11-27","days":252,"staff":{"수석 고문":{"bal":-9423.88,"pnl":13534.44,"net":27566.12,"assets":36990.0,"dep":0.0,"loan":0.0,"comp":"월가 오션 캐피털","off":"wall","offNm":"월가 트레이딩 플로어","crew":["추세 애널리스트","모멘텀 트레이더","스윙 스카우터","수석 AI 포트폴리오 매니저"],"furn":["6모니터 트레이딩 데스크","황금 황소 트로피"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":1801.98,"gross":7601.49,"pay":1340.48,"bonus":4459.03,"days":251,"lv":8,"sal":8.0,"loyal":81,"word":"보통","books":["ma"],"items":["term"]},"momentum":{"nm":"모멘텀 트레이더","pnl":17574.05,"gross":36521.9,"pay":3016.08,"bonus":15931.77,"days":251,"lv":10,"sal":18.0,"loyal":85,"word":"충성","books":["volume"],"items":["watch"]},"scout":{"nm":"스윙 스카우터","pnl":-1427.32,"gross":10085.38,"pay":1276.94,"bonus":10235.76,"days":140,"lv":10,"sal":14.0,"loyal":44,"word":"불만","books":["elliott"],"items":["kb"]},"pm":{"nm":"수석 AI 포트폴리오 매니저","pnl":-5286.2,"gross":452.58,"pay":1587.52,"bonus":4151.26,"days":81,"lv":8,"sal":32.0,"loyal":29,"word":"이직 희망","books":["kelly"],"items":[]}},"real":871.97,"sal":25.0,"cnet":12662.47,"dint":126.68,"tr":50,"win":58.0,"mdd":-60.21,"play":"공격·추세 (MA60 눌림 · 20일 돌파)","look":"gm-tux","tier":"대표","nm":"수석 고문","sec":"윤세라 S","adv":[],"cars":[],"cha":25,"trophies":["pnl1","lv3","rank1","pnl5","lv5","tlv7","pnl20","net3","tlv10","net6"],"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0},"초코":{"bal":17823.14,"pnl":114635.95,"net":83662.04,"assets":65838.9,"dep":0.0,"loan":0.0,"comp":"초코 알파 캐피탈","off":"salon","offNm":"프라이빗 스위스 살롱","crew":["추세 애널리스트","스윙 스카우터","공시·뉴스 막내","실적·밸류 리서처","리스크 가드","일목균형표 마스터"],"furn":["황금 황소 트로피","VIP 가죽 소파"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":20478.22,"gross":34242.0,"pay":1340.48,"bonus":12423.3,"days":251,"lv":10,"sal":8.0,"loyal":91,"word":"충성","books":["vcp"],"items":["cool"]},"scout":{"nm":"스윙 스카우터","pnl":55939.71,"gross":95738.11,"pay":2345.84,"bonus":37452.56,"days":251,"lv":10,"sal":14.0,"loyal":91,"word":"충성","books":[],"items":[]},"intern3":{"nm":"공시·뉴스 막내","pnl":7561.15,"gross":11905.2,"pay":615.66,"bonus":3728.39,"days":155,"lv":7,"sal":6.0,"loyal":91,"word":"충성","books":[],"items":[]},"value":{"nm":"실적·밸류 리서처","pnl":11015.14,"gross":18670.96,"pay":926.1,"bonus":6729.72,"days":142,"lv":9,"sal":10.0,"loyal":91,"word":"충성","books":[],"items":[]},"guard":{"nm":"리스크 가드","pnl":-3395.7,"gross":4202.35,"pay":1824.2,"bonus":5773.85,"days":140,"lv":8,"sal":20.0,"loyal":39,"word":"이직 희망","books":[],"items":[]},"ichimoku":{"nm":"일목균형표 마스터","pnl":18825.51,"gross":34540.75,"pay":1118.77,"bonus":14596.47,"days":105,"lv":10,"sal":17.0,"loyal":91,"word":"충성","books":[],"items":[]}},"real":4211.95,"sal":25.0,"cnet":110424.0,"dint":0.0,"tr":100,"win":72.0,"mdd":-38.13,"play":"공격·스윙 (RSI2 반등 · MA20 익절)","look":"gf-crown","tier":"대표","nm":"초코","sec":"","adv":["최유진 S"],"cars":["전기 퍼포먼스 GT"],"cha":26.0,"trophies":["pnl1","lv3","pnl5","lv5","rank1","tlv7","net3","pnl20","tlv10","net6","car1","ma1","net12","office"],"equity":{"운영팀장":{"pct":25,"cost":4694.0},"개발팀장":{"pct":51,"cost":20562.0}},"eqEarn":8259.24,"insPaid":0.0,"insGot":0.0},"개발팀장":{"bal":3105.11,"pnl":12261.46,"net":20875.11,"assets":17770.0,"dep":0.0,"loan":0.0,"comp":"코드 알파 테크","off":"sky","offNm":"오션뷰 스카이 라운지","crew":["추세 애널리스트","실적·밸류 리서처","일목균형표 마스터"],"furn":["에스프레소 머신","6모니터 트레이딩 데스크"],"cs":{"analyst":{"nm":"추세 애널리스트","pnl":6394.85,"gross":17235.24,"pay":1340.48,"bonus":9499.91,"days":251,"lv":10,"sal":8.0,"loyal":83,"word":"보통","books":["ichimoku"],"items":["glass"]},"value":{"nm":"실적·밸류 리서처","pnl":5994.38,"gross":13791.02,"pay":1675.6,"bonus":6121.04,"days":251,"lv":8,"sal":10.0,"loyal":83,"word":"보통","books":["ma"],"items":["wrist"]},"ichimoku":{"nm":"일목균형표 마스터","pnl":57.33,"gross":12222.32,"pay":1550.57,"bonus":10614.42,"days":140,"lv":10,"sal":17.0,"loyal":60,"word":"보통","books":[],"items":[]}},"real":-185.16,"sal":25.0,"cnet":12446.62,"dint":293.68,"tr":23,"win":43.5,"mdd":-53.12,"play":"균형 (MA50 추세 · 분산)","look":"gm-black","tier":"대표","nm":"개발팀장","sec":"오지현 A","adv":["정하린 B"],"cars":[],"cha":4,"trophies":["pnl1","lv3","pnl5","lv5","tlv7","net3","pnl20","tlv10"],"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0},"운영팀장":{"bal":25253.98,"pnl":21182.48,"net":41023.98,"assets":15770.0,"dep":0.0,"loan":0.0,"comp":"그린 오퍼레이션","off":"sky","offNm":"오션뷰 스카이 라운지","crew":["실적·밸류 리서처","리스크 가드"],"furn":["에스프레소 머신"],"cs":{"value":{"nm":"실적·밸류 리서처","pnl":24290.9,"gross":38546.28,"pay":1675.6,"bonus":12579.78,"days":251,"lv":10,"sal":10.0,"loyal":83,"word":"보통","books":["fg"],"items":["cushion"]},"guard":{"nm":"리스크 가드","pnl":-3503.83,"gross":3393.33,"pay":1444.2,"bonus":5452.96,"days":115,"lv":8,"sal":20.0,"loyal":27,"word":"이직 희망","books":["atr"],"items":[]}},"real":395.44,"sal":25.0,"cnet":20787.04,"dint":370.36,"tr":45,"win":37.8,"mdd":-18.77,"play":"균형 (MA50 추세 · 분산)","look":"gm-beige","tier":"대표","nm":"운영팀장","sec":"정미래 B","adv":[],"cars":[],"cha":4,"trophies":["pnl1","lv3","pnl5","lv5","tlv7","net3","pnl20","tlv10"],"equity":{"초코":{"pct":10,"cost":898.0}},"eqEarn":8951.53,"insPaid":98.02,"insGot":490.64},"디자이너":{"bal":2202.5,"pnl":-18.7,"net":2562.5,"assets":360.0,"dep":0.0,"loan":0.0,"comp":"픽셀 하버 스튜디오","off":"garage","offNm":"낡은 스타트업 단칸방","crew":[],"furn":["에스프레소 머신"],"cs":{},"real":-18.7,"sal":25.0,"cnet":0.0,"dint":36.2,"tr":2,"win":0.0,"mdd":-23.76,"play":"보수 (RSI2 저점 · 6% 익절)","look":"gf-beige","tier":"대표","nm":"디자이너","sec":"한유리 B","adv":[],"cars":[],"cha":6,"trophies":[],"equity":{},"eqEarn":0.0,"insPaid":0.0,"insGot":0.0},"QA 팀장":{"bal":16140.7,"pnl":-86.25,"net":16140.7,"assets":0.0,"dep":0.0,"loan":0.0,"comp":"","off":"default","offNm":"오션뷰 대회의실","crew":[],"furn":[],"cs":{},"real":-86.25,"sal":6300.0,"cnet":0.0,"dint":436.49,"tr":66,"win":45.5,"mdd":-4.53,"play":"보수·초보 (3일 하락 반등 · 4일 만기)","look":"gf-black","tier":"사원","nm":"QA 팀장","sec":"","adv":[],"cars":[],"cha":4,"trophies":["rank1"],"equity":{},"eqEarn":0.0,"insPaid":29.53,"insGot":0.0}}}};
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
