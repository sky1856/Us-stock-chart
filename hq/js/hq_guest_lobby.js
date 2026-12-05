/* ChoKo QUANT 가상사옥 — hq_guest_lobby
   hq/index.html 단일 파일(연계모듈 분리·경량화 2026-12-01)에서 기능별로 분리한 모듈.
   실루엣 · 게스트 모달/라운지/홀로그램 · 말풍선 · 시점 패럴랙스 · 모드 전환
   · 이 파일은 '선언'만 담는다(FunctionDeclaration·VariableDeclaration·ClassDeclaration).
   · 원본에서 이 구간에 있던 실행문은 파일 끝 __HQ_BOOT 큐로 옮겼고, hq_boot.js 가 마지막에
     모든 모듈의 선언이 준비된 뒤 원래 순서대로 실행한다(원본 IIFE 와 같은 실행 시점). */
'use strict';

  /* ── 상반신 실루엣 (동그라미·링 없음) ─────────────────────────────── */
  /* ── 상반신 실루엣 — 실제 인체 윤곽을 따라 딴 패스 (동그라미 없음) ── */
    var SIL_PATH;
    var silSeq;
  function silhouetteSVG(tone) {
    var gold = tone === 'gold';
    var id = 'sil' + (++silSeq);
    var fill = gold
      ? '<linearGradient id="' + id + 'f" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="998">'
        + '<stop offset="0" stop-color="#2a3245" stop-opacity=".95"/>'
        + '<stop offset=".38" stop-color="#191f2c" stop-opacity=".95"/>'
        + '<stop offset=".8" stop-color="#0d1118" stop-opacity=".9"/>'
        + '<stop offset="1" stop-color="#080b11" stop-opacity=".68"/></linearGradient>'
      : '<linearGradient id="' + id + 'f" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="998">'
        + '<stop offset="0" stop-color="#2c2b46" stop-opacity=".9"/>'
        + '<stop offset=".42" stop-color="#1a1a2c" stop-opacity=".9"/>'
        + '<stop offset=".82" stop-color="#0e0e18" stop-opacity=".82"/>'
        + '<stop offset="1" stop-color="#08080e" stop-opacity=".58"/></linearGradient>';
    var rim = '<linearGradient id="' + id + 'r" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="760">'
      + (gold
        ? '<stop offset="0" stop-color="#FFF1D2" stop-opacity=".62"/><stop offset=".18" stop-color="#FFD79A" stop-opacity=".34"/>'
          + '<stop offset=".45" stop-color="#E7B673" stop-opacity=".14"/><stop offset="1" stop-color="#C9974A" stop-opacity="0"/>'
        : '<stop offset="0" stop-color="#F8F0E2" stop-opacity=".6"/><stop offset=".3" stop-color="#E8D7BF" stop-opacity=".44"/>'
          + '<stop offset=".64" stop-color="#C3AE8C" stop-opacity=".22"/><stop offset="1" stop-color="#8C7A5C" stop-opacity="0"/>') + '</linearGradient>'
      + '<filter id="' + id + 's" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3.2"/></filter>';
    return '<svg viewBox="0 0 1000 998" preserveAspectRatio="xMidYMax meet" aria-hidden="true">'
      + '<defs>' + fill + rim + '</defs>'
      + '<path d="' + SIL_PATH + '" fill="url(#' + id + 'f)"/>'
      + '<path d="' + SIL_PATH + '" fill="none" stroke="url(#' + id + 'r)" stroke-width="7" filter="url(#' + id + 's)" opacity=".5"/>'
      + '<path d="' + SIL_PATH + '" fill="none" stroke="url(#' + id + 'r)" stroke-width="1.5" vector-effect="non-scaling-stroke"/>'
      + '</svg>';
  }

  function chairFigure(s) {
    /* 👑 2026-12-01 회장님 확정(#32725·#32730) — 상석에는 작은 둥근 .bsil SVG 대신,
       1번 마린시티 방 의자에 앉아 있는 **큰 정장 실루엣**(양팔을 팔걸이에 올린 포즈)을
       금빛 림라이트를 입힌 투명 WebP 로 올린다. 6개 대회의실 상석 의자 공통.
       2026-12-02 회장님 지시(모바일 라이브 스크린샷) — 저장된 착석 캐릭터가 있는 계정(meSeated=true)에서
       .bust.cut + .gav 가 반환되면 hq_room_head.css 의 `.seat.boss .pod-chair .cfig .gav{display:none}`
       때문에 상석 의자가 **텅 비어** 보였다. 상석 실루엣은 meSeated 여부와 무관하게 항상 이 사진을 쓴다.
       (게스트 좌석은 별도 .seat.guest 구조라 이 함수와 무관 — 기존대로 게스트 캐릭터가 앉는다) */
    return '<img class="boss-seat-photo" src="assets/boardrooms/boss-seated.webp?v=20261202a" alt="">';
  }
  /* 게스트 자리 — 접속/초대된 게스트는 게스트 라운지에서 고른 실제 캐릭터(실사)가
     배경 사진의 빈 가죽의자 위에 앉는다. 미접속 친구는 자리 자체가 없어(초대 전)
     사진 속 빈 의자가 그대로 보인다. 테두리·원형 링 없이 마스크로만 녹인다. */
  /* 3D keeps separate outfit-specific seated art; 2D keeps the saved face. */
  function guestFigure(s) {
    return '<div class="bust cut">'
      + gavHTML({ img: (s.img === 'guestF' ? 'guestF' : 'guestM'), fit: s.fit || 'black',
                  acc: s.acc, face: '1' }, true)
      + '</div>';
  }
  function figureHTML(s) { return s.boss ? chairFigure(s) : guestFigure(s); }

  function modelAvatar(m) {
    return { img: m.sex === 'f' ? 'guestF' : 'guestM', fit: m.fit, acc: m.acc, face: m.face };
  }
  function curModel() { return customTarget === 'me' ? meModel : guestModel; }
  function updateGuestPreview() {
    var host = document.getElementById('gpreview');
    if (host) host.innerHTML = gavHTML(modelAvatar(curModel()));
    var lhost = document.getElementById('lpreview');
    if (lhost) lhost.innerHTML = holoBodyHTML(modelAvatar(guestModel));
    var ghost = document.getElementById('grPreview');
    if (ghost) ghost.innerHTML = holoBodyHTML(modelAvatar(meModel));
  }

  function syncCustomizer() {
    var m = curModel();
    Array.prototype.forEach.call(document.querySelectorAll('[data-sex]:not(.shop-grid)'), function (b) {
      var on = b.getAttribute('data-sex') === m.sex;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    var sexKey = m.sex === 'f' ? 'f' : 'm';
    Array.prototype.forEach.call(document.querySelectorAll('[data-fit]'), function (b) {
      var fk = b.getAttribute('data-fit');
      var on = fk === m.fit;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
      var th = b.querySelector('[data-thumb]');
      var tk = GUEST_PHOTOS[sexKey][fk];
      if (th && tk && ASSETS[tk]) th.src = ASSETS[tk];
    });
    paintShop();
    Array.prototype.forEach.call(document.querySelectorAll('[data-acc]'), function (b) {
      var on = b.getAttribute('data-acc') === m.acc;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-face]'), function (b) {
      var on = b.getAttribute('data-face') === m.face;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    updateGuestPreview();
  }

  function inviteGuest(name, role) {
    if (!hqAcceptPlayerText(name) || !hqAcceptPlayerText(role)) return false;
    name = String(name || '').trim().slice(0, 14);
    role = String(role || '').trim().slice(0, 20) || '외부 손님';
    if (!name || guests.length >= GUEST_MAX) return false;
    for (var i = 0; i < guests.length; i++) if (guests[i].name === name) return false;
    guestSeq += 1;
    var g = { key: 'g' + guestSeq, name: name, role: role, mono: name.charAt(0), guest: true,
              img: guestModel.sex === 'f' ? 'guestF' : 'guestM', sex: guestModel.sex,
              fit: guestModel.fit, acc: guestModel.acc, face: guestModel.face,
              accent: GUEST_TONE, seated: false };
    guests.push(g);
    PEOPLE[g.key] = g;
    addGuestRow(g);
    addGuestSeat(g);
    extra.push({ type: 'sys', a: 'sys', t: nowLabel(), tag: 'general', x: '🎉 ' + g.name + ' 님이 게스트로 회의실에 입장했습니다' });
    updateCrew();
    render();
    setTimeout(function () {
      var s = seatOf(g.key);
      g.seated = true;
      if (s) { s.seated = true; swapFigure(s); }
      extra.push({ a: g.key, t: nowLabel(), tag: 'general', x: GUEST_GREET });
      render();
    }, 1900);
    return true;
  }

  /* 실루엣 → 실제 선택한 캐릭터로 교체 */
  function swapFigure(s) {
    var el = seatEls[s.k];
    if (!el) return;
    var c = el.querySelector('.cfig');
    if (!c) return;
    c.innerHTML = figureHTML(s);
    c.classList.remove('swap');
    void c.offsetWidth;
    c.classList.add('swap');
  }
  function seatChairman() {
    if (meSeated) return;
    meSeated = true;
    var s = seatOf('me');
    if (s) swapFigure(s);
  }
  /* 회장님 캐릭터 저장 / ↺ 실루엣으로 되돌리기 */
  function saveChairman() {
    try {
      localStorage.setItem(ME_KEY_LS, JSON.stringify({ sex: meModel.sex, fit: meModel.fit, acc: meModel.acc, face: meModel.face }));
    } catch (e) {}
  }
  function resetChairman() {
    meModel = { sex: 'm', fit: 'black', acc: 'none', face: '1' };
    meSeated = false;
    try { localStorage.removeItem(ME_KEY_LS); } catch (e) {}
    syncCustomizer();
    var s = seatOf('me');
    if (s) swapFigure(s);
    var note = document.getElementById('gnote');
    if (note) note.textContent = '상석은 다시 실루엣으로 돌아갑니다 · 캐릭터를 다시 만들면 바로 앉습니다.';
    if (mode === '3d') render3D();
  }

  /* x,y = 테이블 위 자리 · hx,hy = 머리 위(말풍선 기준점) — 광각 대회의실 1672×941 좌표(%).
     hx,hy 는 새 배경(choko-quant-hq-wide)에서 8명 머리 꼭대기 픽셀을 직접 재서 넣은 값이다. */
    var SEATS;

  /* ── 게스트 모달 · 원터치 초대 ─────────────────────────────────────── */
    var gmodal;
  function setCustomMode(mode) {
    customTarget = mode;
    var me = mode === 'me';
    var sheet = gmodal.querySelector('.gsheet');
    if (sheet) sheet.classList.toggle('me-mode', me);
    document.getElementById('gtitle').textContent = me ? '🎨 내 캐릭터 꾸미기' : '게스트 초대';
    document.getElementById('gsub').textContent = me
      ? '회장님 상석(정면 가죽의자)에 앉을 캐릭터입니다. 고르는 즉시 상석 실루엣이 캐릭터로 바뀝니다.'
      : '이름을 적으면 대회의실 참석자로 바로 들어옵니다 · 직급은 수익금에 따라 자동입니다.';
    document.getElementById('ggo').textContent = me ? '회장님 캐릭터 적용' : '회의실로 초대';
    document.getElementById('gnote').textContent = me
      ? '언제든 다시 바꿀 수 있습니다 · 바꾸지 않으면 상석에는 실루엣이 앉아 있습니다.'
      : '인원 제한 없이 초대할 수 있습니다 · 자리는 자동으로 넓혀 배치됩니다.';
    syncCustomizer();
  }
  function openGuestModal(mode) {
    if (!gmodal) return;
    var me = mode === 'me';
    var full = guests.length >= GUEST_MAX;
    setCustomMode(me ? 'me' : 'guest');
    document.getElementById('ggo').disabled = me ? false : full;
    if (!me && full) document.getElementById('gnote').textContent = '지금은 초대 인원이 너무 많습니다.';
    gmodal.classList.add('open');
    gmodal.setAttribute('aria-hidden', 'false');
    setTimeout(function () { var f = document.getElementById('gname'); if (f && !me) f.focus(); }, 40);
  }
  function closeGuestModal() {
    if (!gmodal) return;
    gmodal.classList.remove('open');
    gmodal.setAttribute('aria-hidden', 'true');
    customTarget = 'guest';
  }
  
  
  
  
  

  function afterCustomize() {
    syncCustomizer();
    if (customTarget === 'me') {
      if (!meSeated) seatChairman();
      else { var s = seatOf('me'); if (s) swapFigure(s); }
      saveChairman();
    }
  }

  /* ── 게스트 라운지 (대기실 · 드레스룸) ────────────────────────────── */
    var lounge;
  function openLounge(silent) {
    if (!lounge) return;
    customTarget = 'guest';
    (function () { var o = shopLoad(); if (o) { SHOP.spent = hqNum(o.spent); SHOP.bonus = hqNum(o.bonus); SHOP.owned = o.owned || SHOP.owned; } })();
    lbLoad(); lbPush(false);
    syncCustomizer();
    lounge.classList.add('open');
    lounge.setAttribute('aria-hidden', 'false');
    var lc = document.getElementById('lcard');
    var ln = document.getElementById('lname');
    if (lc) lc.textContent = (ln && ln.value.trim()) || '게스트';
    setTimeout(function () { if (ln) ln.focus(); }, 90);
  }
  function closeLounge() {
    if (!lounge) return;
    lounge.classList.remove('open');
    lounge.setAttribute('aria-hidden', 'true');
  }
  
  
  
  
  
  
  
  
  
  /* ↺ 실루엣으로 되돌리기 — 내 캐릭터 모달 전용 */
    var mresetBtn;
  
  
  

  function seatOf(k) {
    for (var i = 0; i < SEATS.length; i++) if (SEATS[i].k === k) return SEATS[i];
    for (var j = 0; j < guestSeats.length; j++) if (guestSeats[j].k === k) return guestSeats[j];
    return null;
  }
  function seatList() { return SEATS.concat(guestSeats); }

  /* ── 🧊 게스트 홀로그램 (3안) ────────────────────────────────────────────
     · 대회의실에 게스트가 들어오면 테이블 앞 황금 황소상 좌우에 서는 반투명 홀로그램.
     · 인물은 기존 투명 전신 누끼(hq/assets/crew/*-full-transparent.webp)만 쓴다.
     · 발언 중인 게스트는 홀로그램이 한 단계 더 환해진다. */
    var GHOLO_SLOTS;
  function gholoSrc(s) {
    var sex = (s && (s.sex === 'f' || s.img === 'guestF')) ? 'f' : 'm';
    var fit = String((s && s.fit) || 'black');
    if (sex === 'f') {
      if (/f2|beige|white|trench/.test(fit)) return './assets/crew/holo-f2-full.webp';
      if (/f3|hood|navy|tux/.test(fit)) return './assets/crew/holo-f3-full.webp';
      return './assets/crew/holo-f-full.webp';
    }
    return './assets/crew/holo-m-full.webp';
  }
  function paintGuestHolo(speakerKey) {
    var host = document.getElementById('gholoLayer');
    if (!host) return;
    try { fitPlane(); } catch (e) {}
    var PH = planeH || 0;
    var skip = false;
    try {
      skip = (mode !== '3d') || document.body.classList.contains('office-alt')
        || document.body.classList.contains('meet-alt') || document.body.classList.contains('screen-open');
    } catch (e) { skip = true; }
    var list = (typeof guestSeats !== 'undefined' && guestSeats) ? guestSeats.slice(0, 6) : [];
    if (skip || !list.length) { host.innerHTML = ''; return; }
    var phone = window.innerWidth <= 760;
    host.innerHTML = list.map(function (s, i) {
      var p = GHOLO_SLOTS[i] || GHOLO_SLOTS[GHOLO_SLOTS.length - 1];
      /* 크기는 plane 실측 px — % 로 주면 0 크기 부모(.gholo) 기준이라 사라진다 */
      var fhPx = Math.round(PH * (0.255 - i * 0.013));
      var fwPx = Math.round(fhPx * 0.40);
      var nm = String(s.name || s.short || '게스트').slice(0, 10);
      var src = gholoSrc(s);
      return '<div class="gholo on' + (speakerKey && speakerKey === s.k ? ' speaking' : '') + '"'
        + ' style="left:' + p.x + '%;top:' + p.feet + '%;--fw:' + fwPx + 'px;--fh:' + fhPx + 'px;--rw:' + Math.round(fwPx * 2.5) + 'px">'
        + '<span class="ring"></span>'
        + '<span class="fig" style="background-image:url(' + src + ')"></span>'
        + '<span class="scan" style="background-image:repeating-linear-gradient(180deg,rgba(214,250,255,.75) 0 1px,rgba(214,250,255,0) 1px 4px);'
        + '-webkit-mask-image:url(' + src + ');mask-image:url(' + src + ')"></span>'
        + '<span class="pl"><b><i></i>' + esc(nm) + '</b><em>GUEST · 외부 참석</em></span>'
        + '</div>';
    }).join('');
    if (phone) host.setAttribute('data-phone', '1'); else host.removeAttribute('data-phone');
  }
  function addGuestSeat(g) {
    var i = guestSeats.length;
    var slot = GUEST_SLOTS[i % GUEST_SLOTS.length];
    var wave = Math.floor(i / GUEST_SLOTS.length);
    var spread = 1 + wave * 0.17;          // 바깥 고리로 벌리고
    var push = wave * 2.4;                  // 한 줄씩 뒤(위)로 물러나게
    var s = {
      k: g.key,
      x: +(GUEST_HOME_X + (slot.x - GUEST_HOME_X) * spread).toFixed(1),
      y: +(slot.y - push).toFixed(1),
      hx: +(GUEST_HOME_X + (slot.hx - GUEST_HOME_X) * spread).toFixed(1),
      hy: +(slot.hy - push).toFixed(1),
      tone: 'guest', name: g.name, short: g.name.slice(0, 4), mono: g.mono, img: g.img,
      guest: true, acc: g.acc, fit: g.fit, face: g.face, seated: !!g.seated
    };
    guestSeats.push(s);
    planeW = 0;
    seatsEl.insertAdjacentHTML('beforeend', seatMarkup(s));
    planeEl.insertAdjacentHTML('beforeend', anchorMarkup(s));
    holoLayer.insertAdjacentHTML('beforeend', holoMarkup(s));
    var platesEl2 = document.getElementById('plates');
    if (platesEl2) { platesEl2.insertAdjacentHTML('beforeend', plateMarkup(s)); layoutPlates(); }
    var el = seatsEl.querySelector('[data-seat="' + g.key + '"]');
    seatEls[g.key] = el;
    if (el) el.classList.add('g' + (i % 4));
    if (el && wave > 0) el.classList.add(wave > 1 ? 'w2' : 'w1');
    bindSeatMedia(s);
    if (mode === '3d') { fitPlane(); render3D(); }
  }

  function buildDust() {
    var host = document.getElementById('dust');
    if (!host) return;
    var html = '';
    for (var i = 0; i < 16; i++) {
      var left = 6 + Math.random() * 88;
      var top = 30 + Math.random() * 60;
      var dur = 9 + Math.random() * 9;
      var delay = -Math.random() * 14;
      var sc = (0.6 + Math.random() * 1.1).toFixed(2);
      html += '<i style="left:' + left.toFixed(1) + '%;top:' + top.toFixed(1) + '%;transform:scale(' + sc + ');animation-duration:' + dur.toFixed(1) + 's;animation-delay:' + delay.toFixed(1) + 's"></i>';
    }
    host.innerHTML = html;
  }

  function guestPodHTML(s) {
    return '<div class="pod pod-bust">'
      + '<div class="cfig">' + guestFigure(s) + '</div>'
      + '<div class="pnm" data-npname="' + escAttr(s.name || s.short || '') + '">' + s.short + '</div>'
      + '</div>';
  }

  function seatMarkup(s) {
    if (s.boss) {
      return '<div class="seat boss" data-seat="' + s.k + '" style="left:' + s.x + '%;top:' + s.y + '%">'
        + '<div class="pod pod-bust pod-chair"><div class="cfig boss-fig">' + chairFigure(s) + '</div>'
        + '<button class="pnm" type="button" data-me-custom="1" data-npname="' + escAttr(MY_NAME) + '" title="' + s.short + ' · 내 캐릭터 꾸미기">' + s.short + '</button></div></div>';
    }
    var showSeat = (s.tone === 'gold' || s.guest === true);
    if (!showSeat) {
      return '<div class="seat staff" data-seat="' + s.k + '" style="left:' + s.x + '%;top:' + s.y + '%"></div>';
    }
    if (s.guest) {
      return '<div class="seat guest" data-seat="' + s.k + '" style="left:' + s.x + '%;top:' + s.y + '%">'
        + guestPodHTML(s) + '</div>';
    }
    var inner = s.img ? '<img alt="">' : s.mono;
    var cls = s.img ? '' : ' mono';
    return '<div class="seat ' + s.tone + '" data-seat="' + s.k + '" style="left:' + s.x + '%;top:' + s.y + '%">'
      + '<span class="ring"></span><span class="beam"></span>'
      + '<div class="pod">'
      +   '<div class="pav' + cls + '">' + inner + '</div>'
      +   '<div class="dots"><i></i><i></i><i></i></div>'
      +   '<div class="pnm">' + s.short + '</div>'
      + '</div></div>';
  }

  function anchorMarkup(s) {
    return '<span class="ha" data-ha="' + s.k + '" style="left:' + s.hx + '%;top:' + s.hy + '%"></span>';
  }

  function holoMarkup(s) {
    /* 🗣️ 2026-12-01 회장님 지시(#32685) — 무대 위 말풍선(발언 카드)을 **완전히 삭제**한다.
       무대 사진·인물을 가리던 좌·우 말풍선을 없애고, 대화는 무대 아래 `지금 발언`·`최근 대화`에서
       그대로 확인한다. (render3D 는 카드가 없으면 배치·지시선을 건너뛴다) */
    return '';
  }

  function holoEl(k) { return holoLayer.querySelector('[data-holo="' + k + '"]'); }

  /* ── 말풍선 지시선 (얇은 네온 곡선 + 화자 머리 위 작은 빛나는 점) ──── */
    var tailSvg;
  /* 지시선 끝점을 지금 화면의 사람 머리 위 점(.ha)으로 다시 맞춘다 —
     스테이지가 기울거나(패럴랙스·등장 전환) 시점이 움직여도 점이 머리를 놓치지 않게. */
    var _tailItems;
    var _phoneCards;
  function retargetTails() {
    if (mode !== '3d' || !_tailItems.length) return;
    var hr = holoLayer.getBoundingClientRect();
    _tailItems.forEach(function (it) {
      var a = planeEl.querySelector('[data-ha="' + it.k + '"]');
      if (!a) return;
      var r = a.getBoundingClientRect();
      it.ax = r.left + r.width / 2 - hr.left;
      /* 2026-12-01 — 점이 사람 얼굴을 덮지 않게 머리 위로 띄운다(초기 배치와 같은 보정) */
      it.ay = r.top - hr.top - Math.max(16, Math.round(hr.width * 0.013));
    });
  }
  
  /* 사진 속 임직원 머리 꼭대기 — SEATS 의 hx/hy 를 새 배경 픽셀에서 직접 쟀으므로
     말풍선 기준점(.ha)이 곧 머리 꼭대기다. 별도 픽셀 보정 없음(전 해상도 동일).
     (값을 넣으면 그만큼 화면 픽셀 단위로 더 밀어서 찍는다 — 미세 조정용) */
    var HEAD_OFF;
    var TAIL_TONE;
  function tailDefs() {
    var d = '<defs>';
    Object.keys(TAIL_TONE).forEach(function (k) {
      var c = TAIL_TONE[k].line;
      d += '<radialGradient id="tg-' + k + '">'
        + '<stop offset="0" stop-color="' + c + '" stop-opacity=".7"/>'
        + '<stop offset=".42" stop-color="' + c + '" stop-opacity=".26"/>'
        + '<stop offset="1" stop-color="' + c + '" stop-opacity="0"/>'
        + '</radialGradient>';
    });
    return d + '</defs>';
  }
  function ensureTailLayer() {
    /* 🧵 2026-12-01 회장님 지시(#32688) — 말풍선을 지우면서 그 연결선(SVG 곡선)과 머리 위 점·핀도
       함께 삭제한다. 레이어를 만들지 않으므로 무대 위에는 어떤 선·점도 그려지지 않는다. */
    if (tailSvg && tailSvg.parentNode) tailSvg.parentNode.removeChild(tailSvg);
    tailSvg = null;
    return null;
  }
  function bezPoint(x0, y0, x1, y1, x2, y2, x3, y3, t) {
    var mt = 1 - t;
    var a = mt * mt * mt, b = 3 * mt * mt * t, c = 3 * mt * t * t, d = t * t * t;
    return { x: a * x0 + b * x1 + c * x2 + d * x3, y: a * y0 + b * y1 + c * y2 + d * y3 };
  }
  function curveHitsFace(pts, selfKey) {
    for (var i = 0; i < faceBoxes.length; i++) {
      var f = faceBoxes[i];
      if (!f || f.k === selfKey) continue;
      for (var j = 2; j < pts.length - 1; j++) {
        if (pts[j].x > f.x + 2 && pts[j].x < f.x + f.w - 2 && pts[j].y > f.y + 2 && pts[j].y < f.y + f.h - 2) return true;
      }
    }
    return false;
  }

  function drawTails(items) {
    try { window.__ckqTails = items; } catch (e) {}
    var svg = ensureTailLayer();
    if (!svg) return;
    var hr = holoLayer.getBoundingClientRect();
    var W = Math.max(1, Math.round(hr.width)), H = Math.max(1, Math.round(hr.height));
    svg.setAttribute('width', W);
    svg.setAttribute('height', H);
    var out = tailDefs();
    items.forEach(function (it, idx) {
      var hEl = holoEl(it.k);
      var card = hEl ? hEl.querySelector('.card') : null;
      if (!card) return;
      var r = card.getBoundingClientRect();
      if (r.width < 10) return;
      var x0 = r.left - hr.left, y0 = r.top - hr.top, w = r.width, hh = r.height;
      var ax = it.ax, ay = it.ay + 1;
      /* 화자 머리가 말풍선 뒤에 묻혀 있으면 지시선을 그리지 않음 */
      if (ax > x0 + 2 && ax < x0 + w - 2 && ay > y0 + 2 && ay < y0 + hh - 2) return;
      var cx = x0 + w / 2, cy = y0 + hh / 2;
      var dx = ax - cx, dy = ay - cy;
      var horiz = Math.abs(dx) / (w / 2) > Math.abs(dy) / (hh / 2);
      var ex, ey;
      if (horiz) {
        ex = dx >= 0 ? x0 + w : x0;
        ey = Math.max(y0 + hh * 0.28, Math.min(y0 + hh * 0.72, ay));
      } else {
        ey = dy >= 0 ? y0 + hh : y0;
        ex = Math.max(x0 + w * 0.20, Math.min(x0 + w * 0.80, ax));
      }
      var toneKey = TAIL_TONE[it.tone] ? it.tone : 'cyan';
      var tone = TAIL_TONE[toneKey];
      var cands = [0, -Math.max(26, w * 0.5), Math.max(26, w * 0.5), -Math.max(48, w * 0.95), Math.max(48, w * 0.95)];
      var chosen = null, fallback = null;
      for (var ci = 0; ci < cands.length; ci++) {
        var off = cands[ci];
        var t1x, t1y, t2x, t2y;
        if (horiz) {
          t1x = ex + (ax - ex) * 0.42; t1y = ey + (ay - ey) * 0.16 + off * 0.4;
          t2x = ax - (ax - ex) * 0.20; t2y = ay - (ay - ey) * 0.22 + off * 0.2;
        } else {
          t1x = ex + (ax - ex) * 0.10 + off; t1y = ey + (ay - ey) * 0.46;
          t2x = ax - (ax - ex) * 0.06 + off * 0.45; t2y = ay - (ay - ey) * 0.26;
        }
        var pts = [];
        for (var ti = 0; ti <= 10; ti++) pts.push(bezPoint(ex, ey, t1x, t1y, t2x, t2y, ax, ay, ti / 10));
        if (!fallback) fallback = { t1x: t1x, t1y: t1y, t2x: t2x, t2y: t2y };
        if (!curveHitsFace(pts, it.k)) { chosen = { t1x: t1x, t1y: t1y, t2x: t2x, t2y: t2y }; break; }
      }
      var c = chosen || fallback;
      var gid = 'tlg' + idx;
      out += '<linearGradient id="' + gid + '" gradientUnits="userSpaceOnUse" x1="' + ex.toFixed(1) + '" y1="' + ey.toFixed(1)
        + '" x2="' + ax.toFixed(1) + '" y2="' + ay.toFixed(1) + '">'
        + '<stop offset="0" stop-color="' + tone.line + '" stop-opacity=".52"/>'
        + '<stop offset=".7" stop-color="' + tone.line + '" stop-opacity=".3"/>'
        + '<stop offset="1" stop-color="' + tone.line + '" stop-opacity=".1"/></linearGradient>';
      var dPath = 'M' + ex.toFixed(1) + ' ' + ey.toFixed(1)
        + ' C' + c.t1x.toFixed(1) + ' ' + c.t1y.toFixed(1)
        + ' ' + c.t2x.toFixed(1) + ' ' + c.t2y.toFixed(1)
        + ' ' + ax.toFixed(1) + ' ' + ay.toFixed(1);
      out += '<path d="' + dPath + '" fill="none" stroke="' + tone.line
        + '" stroke-width="3.2" stroke-opacity=".07" stroke-linecap="round"/>'
        + '<path d="' + dPath + '" fill="none" stroke="url(#' + gid + ')" stroke-width="1.2" stroke-linecap="round"/>'
        + '<circle cx="' + ax.toFixed(1) + '" cy="' + ay.toFixed(1) + '" r="5" fill="url(#tg-'
        + toneKey + ')" opacity=".22"/>'
        + '<circle cx="' + ax.toFixed(1) + '" cy="' + ay.toFixed(1) + '" r="2.2" fill="' + tone.line
        + '" fill-opacity=".8"/>';
    });
    svg.innerHTML = out;
  }

  function headOfFig(fig) {
    /* 실루엣은 svg path 의 실제 그림 영역에서 머리 꼭대기를 잰다(박스 여백 제외) */
    var p = fig.querySelector('svg path');
    var r = p ? p.getBoundingClientRect() : null;
    if (!r || r.width < 2) r = fig.getBoundingClientRect();
    /* path bbox 상단은 글로우(블러)까지 포함해 실제 머리선보다 ~11px 위 → 보정 */
    return { x: r.left + r.width / 2, y: r.top + 11 };
  }

  function bindSeatMedia(s) {
    var el = seatEls[s.k];
    var h = holoEl(s.k);
    if (!s.img) return;
    var src = ASSETS[s.img] || '';
    if (el) { var pi = el.querySelector('.pav img'); if (pi) pi.src = src; }
    if (h) { var ci = h.querySelector('.cav img'); if (ci) ci.src = src; }
  }

  function buildSeats() {
    var seatHtml = '', anchorHtml = '', holoHtml = '', plateHtml = '';
    SEATS.forEach(function (s) {
      seatHtml += seatMarkup(s);
      anchorHtml += anchorMarkup(s);
      holoHtml += holoMarkup(s);
      plateHtml += plateMarkup(s);
    });
    var platesEl = document.getElementById('plates');
    if (platesEl) platesEl.innerHTML = plateHtml;
    seatsEl.innerHTML = seatHtml;
    if (platesEl) { layoutPlates(); setTimeout(layoutPlates, 60); }
    planeEl.insertAdjacentHTML('beforeend', anchorHtml);
    holoLayer.innerHTML = holoHtml;
    Array.prototype.forEach.call(seatsEl.querySelectorAll('.seat'), function (el) {
      var s = seatOf(el.getAttribute('data-seat'));
      if (!s) return;
      seatEls[s.k] = el;
      bindSeatMedia(s);
    });
  }

  function measureCards() {
    var h = holoLayer.querySelector('.holo');
    if (!h) return;
    h.classList.add('show');
    h.style.left = '-9999px';
    h.style.top = '10px';
    var c = h.querySelector('.card');
    if (c) { cardBox.w = c.offsetWidth || cardBox.w; cardBox.h = c.offsetHeight || cardBox.h; }
    h.classList.remove('show');
    h.style.left = '';
    h.style.top = '';
  }

  /* 사진(plane)의 '화면에 그려진' 위쪽 모서리를 스테이지 맨 위에 맞춘다.
     원근 회전(rotateX) 때문에 --poff 값과 실제 픽셀이 1:1이 아니므로 두세 번 보정한다. */
  function zeroPlaneTop() {
    planeEl.style.setProperty('--poff', '0px');
    var sr = sceneEl.getBoundingClientRect();
    for (var i = 0; i < 3; i++) {
      var pr = planeEl.getBoundingClientRect();
      var d = pr.top - sr.top;
      if (Math.abs(d) < 0.8) break;
      var cur = parseFloat(planeEl.style.getPropertyValue('--poff')) || 0;
      planeEl.style.setProperty('--poff', (cur - d) + 'px');
    }
  }

  function fitPlane() {
    var r = sceneEl.getBoundingClientRect();
    if (!r.width) return;
    var A = 1672 / 941, w, h;
    if (window.innerWidth <= 900) {
      /* 세로 화면 — 16:9 회의실 사진을 화면 폭에 꽉 채워 **4:3 스테이지(100vw × 75vw)** 의
         맨 위에 붙인다. 좌우를 자르지 않아 10명 전원이 그대로 보이고, 사진 아래 25%는
         테이블 앞면으로 이어지는 어두운 띠(.stage43)가 채운다 → 위아래 빈 공간 없음. */
      var wrap = document.getElementById('stagewrap');
      if (wrap) wrap.style.height = '';
      var wrapW = ((wrap && wrap.getBoundingClientRect().width) || r.width || window.innerWidth);
      w = wrapW; h = Math.round(w / A);
      planeEl.style.removeProperty('--poff');
    } else {
      var wrap2 = document.getElementById('stagewrap');
      if (wrap2) wrap2.style.height = '';
      h = r.height + 10; w = h * A;
      if (w < r.width + 10) { w = r.width + 10; h = w / A; }
      planeEl.style.removeProperty('--poff');
    }
    planeW = w; planeH = h;
    planeEl.style.setProperty('--pw', w + 'px');
    planeEl.style.setProperty('--ph', h + 'px');
  }

  function overlaps(rect, list, pad) {
    for (var i = 0; i < list.length; i++) {
      var o = list[i];
      if (rect.x < o.x + o.w + pad && rect.x + rect.w + pad > o.x &&
          rect.y < o.y + o.h + pad && rect.y + rect.h + pad > o.y) return true;
    }
    return false;
  }

  function findSpot(ax, ay, CW, CH, taken, W, H, topPad, botPad) {
    var up = CH + 12;
    var steps = [
      [0, 0], [0, -up], [-CW * 0.9, 0], [CW * 0.9, 0], [0, -up * 2],
      [CW * 0.9, -up], [-CW * 0.9, -up], [0, -up * 3],
      [CW * 1.8, 0], [-CW * 1.8, 0], [0, -up * 4], [CW * 1.8, -up], [-CW * 1.8, -up],
      [CW * 0.9, -up * 2], [-CW * 0.9, -up * 2], [0, -up * 5]
    ];
    for (var i = 0; i < steps.length; i++) {
      var cx = ax + steps[i][0], cy = ay + steps[i][1];
      cx = Math.max(CW / 2 + 8, Math.min(W - CW / 2 - 8, cx));
      cy = Math.max(CH + topPad, Math.min(H - botPad, cy));
      var rect = { x: cx - CW / 2, y: cy - CH, w: CW, h: CH };
      if (!overlaps(rect, taken, 12)) return { cx: cx, cy: cy, rect: rect };
    }
    return null;
  }

    var TAGLBL;

  function render3D() {
    if (mode !== '3d') return;
    try { paintMyOfficeAvatar(); } catch (e) {}
    if (!seatEls.choko) return;
    ensureTailLayer();
    if (tailSvg) tailSvg.innerHTML = '';
    var tails = [];
    var all = MSGS.concat(extra);
    var latest = {}, order = [];
    all.forEach(function (m, i) {
      if (m.type === 'divider' || m.type === 'sys') return;
      if (!latest[m.a]) order.push(m.a);
      latest[m.a] = { m: m, i: i };
    });
    order.sort(function (a, b) { return latest[b].i - latest[a].i; });
    var narrow = window.innerWidth <= 900;
    var phone = window.innerWidth <= 760;
    /* 모바일(≤760px) 3D — 최근 발언자 2명(앞사람 + 지금 발언)의 말풍선을 겹치지 않게 나란히 */
    var shown = order.slice(0, phone ? 2 : (narrow ? 3 : 4));
    if (!phone && order.indexOf('me') >= 0 && shown.indexOf('me') < 0) shown.unshift('me');
    var shownSet = {};
    shown.forEach(function (k) { shownSet[k] = !latest[k].m.photo; });
    var speakerKey = order.length ? order[0] : null;

    try { paintGuestHolo(speakerKey); } catch (e) {}
    seatList().forEach(function (s) {
      var el = seatEls[s.k];
      var h = holoEl(s.k);
      if (h) h.classList.remove('show');
      if (!el) return;
      el.classList.remove('flash');
      el.classList.toggle('speaking', s.k === speakerKey);
      el.classList.toggle('typing', typing.some(function (t) { return t.a === s.k; }));
      var plEl = document.querySelector('.tplate[data-tp="' + s.k + '"]');
      if (plEl) plEl.classList.toggle('speaking', s.k === speakerKey);   /* 명패 발광 = 실제 발언자 */
    });

    fitPlane();                       /* 바텀 스테이지 높이가 바뀌어도 사진과 정확히 붙도록 매 렌더마다 재계산 */
    var hr = holoLayer.getBoundingClientRect();
    var W = hr.width, H = hr.height;
    var taken = [];
    faceBoxes = [];
    screenHidden = [];
    /* 중앙 CK 로고 금지 구역 — 어떤 말풍선도 회사 마크를 가리지 않는다
       (회장님 지시: x 40~63% · y 16~45% 는 말풍선 금지 — 로고 양옆 오션뷰·창가·우측 여백에만 배치) */
    var LOGO_ZONE = { x0: 0.40, y0: 0.16, x1: 0.63, y1: 0.45 };
    if (!phone) taken.push({ x: W * LOGO_ZONE.x0, y: H * LOGO_ZONE.y0, w: W * (LOGO_ZONE.x1 - LOGO_ZONE.x0), h: H * (LOGO_ZONE.y1 - LOGO_ZONE.y0) });
    var screenRect = null;
    if (pmodal && pmodal.classList.contains('open')) {
      var pmSheetEl = pmodal.querySelector('.pm-sheet');
      if (pmSheetEl) {
        var sr = pmSheetEl.getBoundingClientRect();
        if (sr.width > 40) {
          screenRect = { x: sr.left - hr.left, y: sr.top - hr.top, w: sr.width, h: sr.height };
          taken.push(screenRect);
        }
      }
    }
    var CW = cardBox.w, CH = cardBox.h;
    /* 회장님 상석(얼굴)은 다른 말풍선이 덮지 않게 미리 자리 확보 */
    /* 화자 머리 좌표 — 실루엣/인물 그림에서 직접 재서 말풍선 꼬리가 정확히 향하게 */
    var headOf = {};
    var bossFig = seatEls.me ? seatEls.me.querySelector('.cfig') : null;
    if (bossFig) {
      var bf = bossFig.getBoundingClientRect();
      if (bf.width > 4) {
        var bh = headOfFig(bossFig);
        headOf.me = { x: bh.x - hr.left, y: bh.y - hr.top - 2 };
      }
      taken.push({ x: bf.left - hr.left + 3, y: bf.top - hr.top + 3, w: bf.width - 6, h: bf.height - 6 });
      faceBoxes.push({ k: 'me', x: bf.left - hr.left, y: bf.top - hr.top, w: bf.width, h: bf.height * 0.72 });
    }
    /* 초대·접속한 게스트의 착석 인물도 말풍선이 덮지 않게 자리 확보 */
    guestSeats.forEach(function (gs) {
      var gEl = seatEls[gs.k];
      var gf = gEl ? gEl.querySelector('.cfig') : null;
      if (!gf) return;
      var gr = gf.getBoundingClientRect();
      if (gr.width < 4) return;
      var gh = headOfFig(gf);
      headOf[gs.k] = { x: gh.x - hr.left, y: gh.y - hr.top - 2 };
      taken.push({ x: gr.left - hr.left + 3, y: gr.top - hr.top + 3, w: gr.width - 6, h: gr.height - 6 });
      faceBoxes.push({ k: gs.k, x: gr.left - hr.left, y: gr.top - hr.top, w: gr.width, h: gr.height * 0.72 });
    });

    /* 사진 속 임직원 얼굴·상반신 — 말풍선이 어느 사람 얼굴도 덮지 않게 전원 자리를 미리 확보.
       SEATS 의 hx/hy 는 사진에서 직접 잰 머리 꼭대기 → 그 아래로 얼굴+어깨 상자를 잡는다.
       (상석·게스트석은 바로 위에서 .cfig 박스로 이미 확보) */
    var faceW = Math.round(Math.max(46, Math.min(80, W * 0.036)));
    var faceH = Math.round(Math.max(52, Math.min(92, W * 0.043)));
    SEATS.forEach(function (s) {
      if (s.boss) return;
      var a2 = planeEl.querySelector('[data-ha="' + s.k + '"]');
      if (!a2) return;
      var r2 = a2.getBoundingClientRect();
      var cx2 = (r2.width > 1 ? r2.left + r2.width / 2 : r2.left) - hr.left;
      var ty2 = r2.top - hr.top;
      taken.push({ x: cx2 - faceW / 2, y: ty2 - Math.round(faceH * 0.16), w: faceW, h: faceH });
      faceBoxes.push({ k: s.k, x: cx2 - faceW / 2, y: ty2 - Math.round(faceH * 0.10), w: faceW, h: faceH * 0.92 });
    });

    /* 모바일 — 말풍선 2개를 회의실 사진 '하단 좌·우 끝'에 고정한다(사진 밖 빈 공간 없이).
       지금 발언은 우하단, 앞사람 발언은 좌하단이고 지시선이 실제 사람 머리 점으로 향한다. */
    var phoneBand = null;
    if (phone) {
      var pr = planeEl.getBoundingClientRect();
      phoneBand = { top: pr.top - hr.top, bottom: pr.bottom - hr.top, left: pr.left - hr.left, right: pr.right - hr.left, inside: true };
    }
    var phoneSlot = shown.length - 1;
    _phoneCards = [];

    shown.forEach(function (k) {
      if (!shownSet[k]) return;
      var s = seatOf(k), item = latest[k];
      var h = holoEl(k), anchor = planeEl.querySelector('[data-ha="' + k + '"]'), el = seatEls[k];
      if (!s || !h || !anchor) return;
      var m = item.m;
      var cardEl = h.querySelector('.card');
      /* 내용을 먼저 채워 카드 높이를 잰 뒤 자리를 잡는다(모바일 2단 쌓기) */
      h.classList.add('show');
      h.querySelector('.cmsg').textContent = m.x;
      h.querySelector('.cwho em').textContent = m.t + ' · ' + (TAGLBL[m.tag] || '일반');
      var cImg = h.querySelector('.cimg');
      if (cImg) {
        cImg.classList.toggle('show', !!m.img);
        var cImgEl = cImg.querySelector('img');
        if (m.img && cImgEl) cImgEl.src = m.img;
      }
      var ar = anchor.getBoundingClientRect();
      var ax = ar.left + ar.width / 2 - hr.left;
      /* 2026-12-01 회장님 지시 — 사람 얼굴 위로 점이 겹치지 않게 머리 위로 충분히 띄운다(화면 폭 보정) */
      var ay = ar.top - hr.top - Math.max(16, Math.round(W * 0.013));
      var tipX = ax, tipY = ay;
      if (headOf[k]) { ax = headOf[k].x; ay = headOf[k].y; tipX = ax; tipY = ay; }
      else if (HEAD_OFF[k]) {
        var sc = W / 1420;
        tipX = ax + HEAD_OFF[k][0] * sc;
        tipY = ay + HEAD_OFF[k][1] * sc;
      }
      /* 회장님 지시 — 지시선 끝은 테이블 명패가 아니라 실제 사람 머리/어깨에 그대로 둔다.
         (명패를 키운 만큼 예전처럼 명패 rect 로 끝점을 내리면 선이 테이블 위로 떨어진다) */
      /* 2026-12-01 회장님 지시 — 지시선 끝 점이 사람 얼굴(눈·이마)을 덮지 않게,
         얼굴 상자(faceBoxes)를 알고 있으면 그 위 2px 로 올려 잡는다. */
      try {
        for (var fbi = 0; fbi < faceBoxes.length; fbi++) {
          var fb = faceBoxes[fbi];
          if (!fb || fb.k !== k) continue;
          if (ax > fb.x - 4 && ax < fb.x + fb.w + 4) ay = Math.min(ay, fb.y - 2);
          break;
        }
      } catch (e2) {}
      tipX = ax; tipY = ay + 3;
      var pos = null;
      if (phoneBand) {
        var cardH = (cardEl ? cardEl.offsetHeight : 0) || CH || 70;
        var cwReal0 = cardEl ? (cardEl.offsetWidth || cardBox.w) : cardBox.w;
        var idx = (shown.length - 1) - phoneSlot;              /* 0 = 지금 발언 · 1 = 앞사람 */
        if (idx < 0) idx = 0;
        phoneSlot--;
        /* 회장님 지시 — 사진 하단 좌·우 끝(6px)에 컴팩트하게 고정한다.
           위쪽 오션뷰·CK 로고·직원 얼굴은 건드리지 않고, 얇은 네온 곡선만 발언자 머리로 잇는다. */
        var cy = phoneBand.bottom - 6;                         /* 카드의 '아래' 기준선(위로 자란다) */
        var cx0 = (idx === 0)
          ? phoneBand.right - 6 - cwReal0 / 2                  /* 지금 발언 → 하단 우측 끝 */
          : phoneBand.left + 6 + cwReal0 / 2;                  /* 앞 발언  → 하단 좌측 끝 */
        cx0 = Math.max(cwReal0 / 2 + 2, Math.min(W - cwReal0 / 2 - 2, cx0));
        pos = { cx: cx0, cy: cy, rect: { x: cx0 - cwReal0 / 2, y: cy - cardH, w: cwReal0, h: cardH } };
        _phoneCards.push({ el: h, cy: cy, top: cy - cardH });
      } else {
        /* 회장님 말풍선 — 중앙 로고를 피해 왼쪽 위 오션뷰 여백(x 32% · y 23%)에 두고
           얇은 골드 곡선만 머리(hx,hy)로 잇는다 */
        if (k === 'me') {
          /* 왼쪽 위 오션뷰 여백 후보들 — 다른 말풍선과 12px 이상 떨어진 첫 자리를 쓴다 */
          var cands = [[0.325, 0.235], [0.325, 0.235 + (CH + 14) / H], [0.52, 0.155], [0.72, 0.235]];
          for (var ci2 = 0; ci2 < cands.length; ci2++) {
            var pcx = Math.max(CW / 2 + 10, Math.min(W - CW / 2 - 10, W * cands[ci2][0]));
            var pcy = Math.max(CH + 16, Math.min(H - 24, H * cands[ci2][1]));
            var prefR = { x: pcx - CW / 2, y: pcy - CH, w: CW, h: CH };
            if (!overlaps(prefR, taken, 12)) { pos = { cx: pcx, cy: pcy, rect: prefR }; break; }
          }
        }
        if (!pos) pos = findSpot(ax, ay, CW, CH, taken, W, H, 50, 30);
      }
      if (!pos) { h.classList.remove('show'); if (screenRect) screenHidden.push(item.m); return; }
      if (!phoneBand) {
        if (screenRect && overlaps(pos.rect, [screenRect], 2)) { h.classList.remove('show'); screenHidden.push(item.m); return; }
        taken.push(pos.rect);
        tails.push({ k: k, tone: s.tone, ax: tipX, ay: tipY });
        if (cardEl) cardEl.classList.toggle('tl', Math.abs(pos.cx - ax) < CW * 0.32);
      } else if (cardEl) {
        /* 모바일도 사람 머리로 지시선을 그린다(사진 안에 떠 있는 느낌) */
        cardEl.classList.remove('tl');
        tails.push({ k: k, tone: s.tone, ax: tipX, ay: tipY });
      }
      h.style.left = pos.cx.toFixed(1) + 'px';
      h.style.top = pos.cy.toFixed(1) + 'px';
      var sig = item.i + '|' + m.x.length;
      if (lastSig[k] !== sig) {
        lastSig[k] = sig;
        var card = h.querySelector('.card');
        card.classList.remove('fresh');
        void card.offsetWidth;
        card.classList.add('fresh');
        if (el) {
          el.classList.add('flash');
          (function (node) { setTimeout(function () { node.classList.remove('flash'); }, 1900); })(el);
        }
      }
    });

    drawTails(tails);
    _phoneCards = [];
    /* 카드 상승 애니메이션이 끝난 뒤 한 번 더 맞춘다 */
    clearTimeout(drawTails._t);
    drawTails._t = setTimeout(function () { if (mode === '3d') { retargetTails(); drawTails(_tailItems); } }, 480);
    _tailItems = tails;

    var cnt = document.getElementById('holoCount');
    if (cnt) cnt.innerHTML = '톡 <b>' + (all.length - 1) + '</b>건 · 홀로그램 <b>' + crewCount() + '</b>석 · 라이브 동기화';
    updateBStage();
    if (pmodal && pmodal.classList.contains('open')) updateScreenLive();
  }

  /* ── 시점 패럴랙스 ─────────────────────────────────────────────────── */
      var pT, pC, rafId, lastT, reduced;
  
  function baseRx() { return window.innerWidth <= 900 ? 7 : 11; }
  function tick(ts) {
    pC.rx += (pT.rx - pC.rx) * 0.10;
    pC.ry += (pT.ry - pC.ry) * 0.10;
    var swayY = reduced ? 0 : Math.sin((ts || 0) / 5400) * 1.4;
    var swayX = reduced ? 0 : Math.sin((ts || 0) / 7700) * 0.8;
    stageEl.style.setProperty('--rx', (pC.rx + swayX).toFixed(2) + 'deg');
    stageEl.style.setProperty('--ry', (pC.ry + swayY).toFixed(2) + 'deg');
    holoLayer.style.setProperty('--px', (-(pC.ry + swayY) * 1.9).toFixed(1) + 'px');
    holoLayer.style.setProperty('--py', ((pC.rx + swayX - baseRx()) * 2.4).toFixed(1) + 'px');
    rafId = requestAnimationFrame(tick);
  }
  function startMotion() { if (!rafId) { pT.rx = baseRx(); pC.rx = baseRx(); rafId = requestAnimationFrame(tick); } }
  function stopMotion() { if (rafId) { cancelAnimationFrame(rafId); rafId = 0; } }

  
  

  /* ── 사이드바 접기 (3D 모드 넓은 캔버스 · 모바일 좌측 서랍) ────────────── */
    var sideToggle;
    var sideCloseBtn;
    var sideScrimEl;
  function sideIsOpen() { return document.body.classList.contains('side-open'); }
  function setSide(open) {
    document.body.classList.toggle('side-open', !!open);
    if (sideScrimEl) sideScrimEl.setAttribute('aria-hidden', open ? 'false' : 'true');
    if (!sideToggle) return;
    sideToggle.setAttribute('aria-expanded', String(!!open));
    sideToggle.setAttribute('aria-label', open ? '참여자 패널 닫기' : '참여자 패널 열기');
    sideToggle.textContent = open ? '✕' : '☰';
  }
  
  
  
  /* 바깥 영역 클릭·ESC 로도 확실하게 닫는다(PC·모바일 공통) */
  
  

  function paintMyOfficeAvatar() {
    var box = document.getElementById('officeOwner');
    if (!box) return;
    var mine = typeof SHOP !== 'undefined' && SHOP && SHOP.office && SHOP.office !== 'default';
    var src = mine ? (ASSETS[fullBodyKey(meFitLook())] || '') : '';
    box.hidden = !src;
    var img = box.querySelector('img');
    if (img && src && img.getAttribute('src') !== src) img.src = src;
    var plate = document.getElementById('hqOfficeOwnerPlate');
    if (plate && src) {
      var nm = plate.querySelector('b'), rank = plate.querySelector('i');
      if (nm) nm.textContent = lbName() || '나';
      if (rank) rank.textContent = meTitle() || '';
    }
  }

  /* ── 모드 전환 ────────────────────────────────────────────────────── */
  function setMode(m, silent) {
    mode = (m === '2d') ? '2d' : '3d';
    var room = document.querySelector('.room');
    room.classList.toggle('is3d', mode === '3d');
    document.body.classList.toggle('mode3d', mode === '3d');
    Array.prototype.forEach.call(document.querySelectorAll('.seg [data-mode]'), function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-mode') === mode));
    });
    if (!silent) { try { localStorage.setItem('choko-hq-mode', mode); } catch (e) {} }
    if (mode === '3d') {
      startMotion();
      fitPlane();
      measureCards();
      render3D();
      /* 💬 2026-12-02 회장님 지시 — 화면을 열 때마다 '지금 발언'·'최근 대화'의 최신 글자가 보이게 */
      try { bsLatestScroll(); } catch (e) {}
      setTimeout(function () { try { bsLatestScroll(); } catch (e) {} }, 120);
    } else {
      stopMotion();
      setSide(false);
      renderChat();
      try { bsLatestScroll(); } catch (e) {}
    }
  }

  
  
  
  

  /* 브리핑 스크린이 채팅 입력창(.composer)을 덮지 않도록
     입력창 높이만큼 모달 바닥을 띄운다 — 입력창이 모달 안으로 들어오면 0 */
  function syncCompH() {
    var c = document.querySelector('.composer'), h = 0;
    var inModal = !!(c && c.closest && c.closest('#pmChatSlot'));
    if (c && !inModal) {
      var r = c.getBoundingClientRect();
      if (r.height > 2 && r.top > 0) h = Math.max(0, Math.round(window.innerHeight - r.top));
    }
    document.documentElement.style.setProperty('--comp-h', h + 'px');
  }
  
  

  /* ── 스크린이 내려오면 기존 2D 채팅방·입력창을 모달 안으로 옮긴다 ────────────
     같은 DOM 노드를 그대로 옮기므로 renderChat·전송·첨부 등 2D 기능이 100% 그대로 산다. */
    var _chatHome, _compHome;
  function dockChatToScreen(on) {
    var chatEl = document.getElementById('chat');
    var compEl = document.querySelector('.composer');
    var slot = document.getElementById('pmChatSlot');
    if (!chatEl || !compEl || !slot) return;
    if (on) {
      if (!_chatHome) _chatHome = { p: chatEl.parentNode, n: chatEl.nextSibling };
      if (!_compHome) _compHome = { p: compEl.parentNode, n: compEl.nextSibling };
      slot.appendChild(chatEl);
      slot.appendChild(compEl);
      try { renderChat(); } catch (e) {}
      chatEl.classList.add('in-screen');
      compEl.classList.add('in-screen');
      syncCompH();
      setTimeout(function () { chatEl.scrollTop = chatEl.scrollHeight; fitScreenChat(); }, 60);
      setTimeout(fitScreenChat, 340);
    } else {
      if (_chatHome && chatEl.parentNode === slot) _chatHome.p.insertBefore(chatEl, _chatHome.n);
      if (_compHome && compEl.parentNode === slot) _compHome.p.insertBefore(compEl, _compHome.n);
      chatEl.classList.remove('in-screen');
      compEl.classList.remove('in-screen');
      _chatHome = null; _compHome = null;
      syncCompH();
    }
  }



/* ── 이 구간의 실행문 — hq_boot.js 가 원본 순서대로 실행한다 ──────────────── */
(window.__HQ_BOOT = window.__HQ_BOOT || []).push(function () {
  SIL_PATH = 'M986 893C958 742 945 690 939 668C933 646 933 653 929 648C924 643 923 642 914 638C905 634 911 639 873 625C835 610 722 568 687 553C652 538 673 543 664 536C656 528 645 514 637 509C630 504 621 508 618 506C616 504 622 506 623 497C623 487 619 461 622 447C624 433 633 426 637 414C641 401 642 379 646 372C650 365 657 372 661 370C665 369 667 366 669 363C671 360 671 366 674 354C677 341 686 303 689 288C691 274 689 273 689 268C688 264 688 263 686 261C685 259 682 258 680 257C678 256 671 272 671 258C672 243 683 189 684 170C686 150 683 148 682 140C681 133 678 128 677 125C677 123 678 124 679 125C680 125 683 133 683 131C682 128 680 116 678 111C676 105 670 98 670 96C669 94 676 99 677 98C678 98 678 98 676 95C673 92 666 83 662 79C658 76 653 74 651 73C650 72 657 73 654 71C651 70 638 70 634 66C630 63 630 55 628 51C626 46 621 41 620 41C619 41 623 50 621 49C619 48 612 39 607 35C602 31 604 30 593 25C582 20 549 8 539 4C529 1 535 4 535 4C535 5 540 6 540 7C540 8 541 9 537 8C534 7 528 4 518 3C508 1 483 -1 477 0C472 1 489 5 485 6C481 7 465 6 455 7C445 8 434 11 426 13C419 15 411 19 410 20C408 21 418 20 419 20C421 20 422 20 419 22C416 23 409 25 401 28C393 31 380 37 373 42C366 46 359 52 357 54C356 56 364 53 365 53C367 53 371 51 366 55C362 59 345 73 338 79C332 86 330 89 327 95C324 101 319 113 318 116C318 118 325 107 325 110C325 112 318 127 317 131C316 135 320 127 319 133C319 140 315 164 315 170C314 176 313 153 316 168C318 183 327 243 328 258C328 273 322 256 319 257C317 258 315 257 313 261C311 265 308 269 310 281C311 294 317 323 320 335C323 348 324 352 327 358C330 364 334 367 337 369C339 372 340 372 343 372C345 372 350 365 353 372C356 379 358 401 362 414C366 426 375 433 377 447C380 461 376 486 377 496C377 506 383 504 381 506C379 508 370 503 363 508C355 513 342 529 334 537C326 544 342 540 312 553C282 566 193 600 155 614C117 628 100 631 85 638C71 644 73 643 68 652C63 660 61 662 55 687C48 713 35 771 28 806C21 841 17 866 12 898C8 930 -162 1000 0 999C162 998 825 929 986 893L986 893Z';
  silSeq = 0;
  SEATS = [
    { k:'me',       x:53.4, y:52.2, hx:53.7, hy:47.16, tone:'gold', name: MY_NAME, short: MY_NAME, mono: myInitial(), boss:true },
    /* ── 2026-11-30 🚀 테마 통합배포 — 4개 방 모두 '7석 명패가 구운' 같은 배치 ──
       좌 3:3 = 운영팀장(앞) · 개발팀장 · 초코 / 수석 고문 · QA 팀장 · 디자이너(앞).
       hx·hy 는 구운 사진에서 인물 머리 위치를 잰 값(말풍선 지시선이 그 사람 머리에 꽂힌다). */
    { k:'choko',    x:41.2, y:62.0, hx:35.3, hy:45.7, tone:'cyan', name:'초코', short:'초코', img:'choko-pink-thumb' },
    { k:'advisor',  x:70.9, y:70.0, hx:73.9, hy:47.6, tone:'ruby', name:'수석 고문', short:'고문', img:'face-advisor' },
    { k:'qa',       x:73.0, y:72.6, hx:80.7, hy:50.0, tone:'ruby', name:'QA 팀장', short:'QA', img:'face-qa' },
    { k:'designer', x:84.3, y:81.2, hx:87.6, hy:53.7, tone:'ruby', name:'디자이너', short:'디자인', img:'face-designer' },
    { k:'dev',      x:39.5, y:70.5, hx:27.0, hy:47.6, tone:'cyan', name:'개발팀장', short:'개발', img:'face-dev' },
    { k:'ops',      x:60.0, y:66.0, hx:14.4, hy:53.7, tone:'cyan', name:'운영팀장', short:'운영팀장', img:'face-ops' },
    /* 알바 3인 — 구운 방에는 자리가 없다(발언은 팀장이 대리 발표). 말풍선은 대리 팀장 머리로 간다. */
    { k:'alba3',    x:34.3, y:72.9, hx:73.9, hy:47.6, tone:'cyan', name:'알바 3호', short:'알바3', img:'alba3' },
    { k:'alba2',    x:28.2, y:77.8, hx:80.7, hy:50.0, tone:'cyan', name:'알바 2호', short:'알바2', img:'alba2' },
    { k:'alba1',    x:21.8, y:78.0, hx:87.6, hy:53.7, tone:'cyan', name:'알바 1호', short:'알바1', img:'alba1' }
  ];
  gmodal = document.getElementById('gmodal');
document.addEventListener('click', function (e) {
    if (e.target.closest('[data-invite]')) { e.preventDefault(); openGuestModal('guest'); }
    if (e.target.closest('[data-me-custom]')) { e.preventDefault(); openRoom('guest'); }
  });
document.getElementById('gclose').addEventListener('click', closeGuestModal);
gmodal.addEventListener('click', function (e) { if (e.target === gmodal) closeGuestModal(); });
document.getElementById('gquick').addEventListener('click', function (e) {
    var b = e.target.closest('[data-friend]');
    if (!b) return;
    var parts = b.getAttribute('data-friend').split('|');
    if (inviteGuest(parts[0], nameTier(parts[0], shopPnl()))) {
      b.classList.add('added');
      closeGuestModal();
    } else {
      document.getElementById('gnote').textContent = '이미 초대한 이름입니다.';
    }
  });
document.addEventListener('click', function (e) {
    var s = e.target.closest('[data-sex]:not(.shop-grid)');
    if (s) { curModel().sex = s.getAttribute('data-sex'); afterCustomize(); return; }
    var f = e.target.closest('[data-fit]');
    if (f) {
      curModel().fit = f.getAttribute('data-fit');   /* 의상만 — 액세서리 유지 */
      afterCustomize(); return;
    }
    var a = e.target.closest('[data-acc], [data-accwear]');
    if (a) {
      curModel().acc = a.getAttribute('data-acc') || a.getAttribute('data-accwear');
      afterCustomize();
      if (customTarget === 'me') { var sm = seatOf('me'); if (sm) swapFigure(sm); }
      return;
    }
    var fc = e.target.closest('[data-face]');
    if (fc) { curModel().face = fc.getAttribute('data-face'); afterCustomize(); return; }
    var rnd = e.target.closest('[data-random]');
    if (rnd) {
      var m = curModel();
      m.sex = Math.random() < 0.5 ? 'm' : 'f';
      m.face = String(1 + Math.floor(Math.random() * 3));
      var pool = OUTFITS.filter(function (l) { return shopOwned(l.k); });
      if (!pool.length) pool = OUTFITS;
      m.fit = pool[Math.floor(Math.random() * pool.length)].k;
      var apool = ACCS.filter(function (x) { return accOwned(x.k); });
      m.acc = apool.length ? apool[Math.floor(Math.random() * apool.length)].k : 'none';
      afterCustomize();
      return;
    }
  });
  lounge = document.getElementById('lounge');
document.addEventListener('click', function (e) {
    if (e.target.closest('[data-lounge]')) openLounge();
  });
document.getElementById('lclose').addEventListener('click', closeLounge);
lounge.addEventListener('click', function (e) { if (e.target === lounge) closeLounge(); });
document.getElementById('glounge').addEventListener('click', function () {
    closeGuestModal();
    openLounge();
  });
document.getElementById('lname').addEventListener('input', function () {
    var lc = document.getElementById('lcard');
    if (lc) lc.textContent = this.value.trim() || '게스트';
  });
document.getElementById('lgo').addEventListener('click', function () {
    var raw = (typeof hqNameTrim === 'function') ? hqNameTrim(document.getElementById('lname').value)
      : String(document.getElementById('lname').value || '').trim();
    var name = (typeof hqNameClean === 'function') ? hqNameClean(raw) : raw.slice(0, 5);
    var role = nameTier(name, shopPnl(), SHOP.company);   /* 창업자는 대표 · 미창업자는 수익금 사다리 */
    var note = document.getElementById('lnote');
    if (typeof hqNameLong === 'function' && hqNameLong(raw)) {
      document.getElementById('lname').value = name;
      note.textContent = hqNameRuleText();
      document.getElementById('lname').focus();
      return;
    }
    if (!name) {
      note.textContent = '이름을 먼저 적어주세요.';
      document.getElementById('lname').focus();
      return;
    }
    if (inviteGuest(name, role)) {
      note.textContent = '이름과 캐릭터만 사용합니다 · 직급은 수익금에 따라 자동 · 개인 정보는 저장되지 않습니다.';
      closeLounge();
    } else {
      note.textContent = '이미 초대한 이름입니다. 다른 이름으로 시도해 주세요.';
    }
  });
document.getElementById('lname').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); document.getElementById('lgo').click(); }
  });
if (/[?&]guest=1/.test(location.search)) setTimeout(function () { openLounge(); }, 160);
document.getElementById('ggo').addEventListener('click', function () {
    if (customTarget === 'me') {
      if (!meSeated) seatChairman();
      saveChairman();
      closeGuestModal();
      return;
    }
    var raw = (typeof hqNameTrim === 'function') ? hqNameTrim(document.getElementById('gname').value)
      : String(document.getElementById('gname').value || '').trim();
    var name = (typeof hqNameClean === 'function') ? hqNameClean(raw) : raw.slice(0, 5);
    var role = nameTier(name, shopPnl(), SHOP.company);   /* 창업자는 대표 · 미창업자는 수익금 사다리 */
    if (typeof hqNameLong === 'function' && hqNameLong(raw)) {
      document.getElementById('gname').value = name;
      document.getElementById('gnote').textContent = hqNameRuleText();
      document.getElementById('gname').focus();
      return;
    }
    if (inviteGuest(name, role)) {
      document.getElementById('gname').value = '';
      closeGuestModal();
    } else {
      document.getElementById('gnote').textContent = '이름을 적어주세요 (이미 초대한 이름은 다시 못 넣습니다).';
    }
  });
  mresetBtn = document.getElementById('mreset');
if (mresetBtn) mresetBtn.addEventListener('click', resetChairman);
Array.prototype.forEach.call(gmodal.querySelectorAll('input'), function (inp) {
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); document.getElementById('ggo').click(); }
    });
  });
document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && gmodal.classList.contains('open')) closeGuestModal();
  });
  GHOLO_SLOTS = [
    /* 2026-12-01 #33736·#33742 — 실루엣 발밑(feet)이 곧 명패(.pl) 아랫변이다.
       새 6방 배경에서 디자이너 명패 아랫변을 실측하니 80.1% — 390·1440 실측에서
       pl 아랫변이 feet 보다 1.1%p 아래에 그려지므로 feet = 79.0 이면 두 아랫변이 나란해진다. */
    { x: 41.6, feet: 79.0 }, { x: 61.4, feet: 78.2 },
    { x: 32.6, feet: 80.0 }, { x: 70.6, feet: 79.2 },
    { x: 24.8, feet: 81.0 }, { x: 77.4, feet: 80.4 }
  ];
  tailSvg = null;
  _tailItems = [];
  _phoneCards = [];
setInterval(function () {
    if (mode !== '3d' || document.hidden || !_tailItems.length) return;
    retargetTails();
    drawTails(_tailItems);
  }, 650);
  HEAD_OFF = {};
  TAIL_TONE = {
    gold:  { line: '#F6CD7A' },
    ruby:  { line: '#FF7392' },
    guest: { line: '#B98CFF' },
    cyan:  { line: '#7FD8FF' }
  };
  TAGLBL = { strategy: '전략', qa: 'QA', design: '디자인', general: '일반' };
  pT = { rx: 9, ry: 0 }; pC = { rx: 9, ry: 0 }; rafId = 0; lastT = 0; reduced = false;
try { reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
sceneEl.addEventListener('pointermove', function (e) {
    if (mode !== '3d') return;
    var r = sceneEl.getBoundingClientRect();
    var nx = (e.clientX - r.left) / r.width - 0.5;
    var ny = (e.clientY - r.top) / r.height - 0.5;
    pT.ry = Math.max(-9, Math.min(9, nx * 14));
    pT.rx = baseRx() - Math.max(-6, Math.min(6, ny * 10));
    sceneEl.classList.add('live');
  });
sceneEl.addEventListener('pointerleave', function () {
    pT.ry = 0; pT.rx = baseRx();
    sceneEl.classList.remove('live');
  });
  sideToggle = document.getElementById('sideToggle');
  sideCloseBtn = document.getElementById('sideClose');
  sideScrimEl = document.getElementById('sideScrim');
if (sideToggle) {
    sideToggle.addEventListener('click', function () {
      setSide(!sideIsOpen());
    });
  }
if (sideCloseBtn) {
    sideCloseBtn.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); setSide(false); });
  }
if (sideScrimEl) {
    sideScrimEl.addEventListener('click', function () { setSide(false); });
  }
document.addEventListener('click', function (e) {
    if (!sideIsOpen()) return;
    if (e.target.closest && (e.target.closest('.sidebar') || e.target.closest('#sideToggle') ||
        e.target.closest('[data-bs-side]') || e.target.closest('#sideScrim'))) return;
    setSide(false);
  });
document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && sideIsOpen()) setSide(false);
  });
document.addEventListener('click', function (e) {
    var b = e.target.closest('.seg [data-mode]');
    if (b) { setMode(b.getAttribute('data-mode')); }
  });
holoLayer.addEventListener('click', function (e) {
    var card = e.target.closest('[data-goto]');
    if (!card) return;
    var k = card.getAttribute('data-goto');
    filterAuthor = (k.indexOf('alba') === 0) ? 'alba' : k;
    syncAuthors();
    setMode('2d');
  });
holoLayer.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var card = e.target.closest('[data-goto]');
    if (!card) return;
    e.preventDefault();
    card.click();
  });
window.addEventListener('resize', function () {
    layoutPlates();
    syncCompH();
    if (pmodal && pmodal.classList.contains('open')) { pmSize(); fitScreenChat(); }
    if (mode !== '3d') return;
    fitPlane(); measureCards(); render3D();
  });
syncCompH();
window.addEventListener('orientationchange', function () { setTimeout(syncCompH, 260); });
  _chatHome = null; _compHome = null;
});
