/* 📱 모바일 화면 높이 고정 + 가상 키보드 감지 (2026-11-29)
   iOS Safari는 주소창이 접히고 펴질 때, 키보드가 올라올 때 innerHeight/100dvh가 흔들린다.
   처음 잰 높이를 --app-h로 못 박고, 키보드가 올라오면 그 높이만큼 --kb-h를 잡아
   "무대는 그대로, 입력창은 키보드 위"로 만든다. 높이는 화면 폭이 바뀌는 회전에서만 다시 잰다. */
(function () {
  var root = document.documentElement, H = 0, W = 0, kb = 0, vvTop = -1, vvH = -1, vvTick = 0;
  function vv() { return window.visualViewport || null; }
  function vpW() { return document.documentElement.clientWidth || window.innerWidth; }
  function mobile() { return vpW() <= 900; }
  function lock(h) { H = Math.max(200, Math.round(h)); root.style.setProperty('--app-h', H + 'px'); }
  /* ①-2 2026-12-05 회장님 지적 — 3D·2D 채팅에서 전송하거나 키보드가 닫힌 뒤 화면이 맨 위로 튕기며
     대화창이 아래로 내려가 보였다. 원인은 키보드가 닫힐 때(_kb-open 해제) .app.scrollTop 을 **무조건 0**
     으로 되돌리던 것. 이제는 강제로 0 으로 돌리지 않고, 브라우저가 잘라 내는 범위만 정리해
     보던 위치(대화창·입력창)를 그대로 둔다. */
  function settleScroll() {
    try {
      var a = document.querySelector('.app');
      if (!a) return;
      var max = Math.max(0, a.scrollHeight - a.clientHeight);
      if (a.scrollTop > max) a.scrollTop = max;
      if (a.scrollTop < 0) a.scrollTop = 0;
    } catch (e) {}
  }
  var lastMainChat=false, preChatTop=null;
  function isPrivate3D() {
    return document.body && document.body.hasAttribute('data-ckq-private-chat') &&
      document.body.classList.contains('mode3d') && !document.body.classList.contains('screen-open');
  }
  function setKb(px) {
    px = Math.max(0, Math.round(px));
    if (document.body) document.body.classList.toggle('kb-chat-focus', px>110 && lastMainChat);
    if (Math.abs(px - kb) < 2) return;
    kb = px;
    root.style.setProperty('--kb-h', px + 'px');
    if (document.body) document.body.classList.toggle('kb-open', px > 110);
    if (!(px > 110)) {
      if (preChatTop!==null && isPrivate3D()) {
        var app=document.querySelector('.app');
        if(app) app.scrollTop=preChatTop;
      }
      preChatTop=null;
      settleScroll();
    }
  }
  /* iOS/Safari 는 키보드가 올라오면 window.innerHeight 는 그대로 두고 visualViewport.height 만 줄이며
     offsetTop 으로 페이지를 위로 민다. .app 을 그 보이는 영역에 그대로 붙여(⓪ CSS) 밀림·빈 공백을 없앤다. */
  function applyVV() {
    var v = vv();
    if (!mobile() || !v || (v.scale && v.scale > 1.02)) {
      root.style.removeProperty('--ckq-visible-h');
      if (vvTop === 0 && vvH === H) return;
      vvTop = 0; vvH = H;
      root.style.setProperty('--vv-top', '0px');
      root.style.setProperty('--vv-h', H + 'px');
      return;
    }
    var t = Math.max(0, Math.round(v.offsetTop || 0));
    var vh = Math.round(v.height || H);
    var visibleCss = vh + 'px';
    if (root.style.getPropertyValue('--ckq-visible-h') !== visibleCss) root.style.setProperty('--ckq-visible-h', visibleCss);
    var kbNow = (H - vh) > 110;          /* 키보드로 줄었을 때만 v.height 사용 — 툴바 접힘은 무시 */
    var h = (kbNow || t > 0) ? vh : H;
    if (Math.abs(t - vvTop) < 1 && Math.abs(h - vvH) < 1) return;
    vvTop = t; vvH = h;
    root.style.setProperty('--vv-top', t + 'px');
    root.style.setProperty('--vv-h', h + 'px');
  }
  function measure() {
    var v = vv();
    if (!mobile() || !v || (v.scale && v.scale > 1.02)) { setKb(0); applyVV(); return; }
    var gap = H - Math.round(v.height);
    /* 가상 키보드(보통 300px 안팎)만 반응 — 주소창 툴바(60~90px) 접힘/펴짐은 무시해 화면이 들썩이지 않게 */
    setKb(gap > 110 ? gap : 0);
    applyVV();
    try { fitComposer(); } catch (e) {}
    try { fitModal(); } catch (e) {}
  }
  /* ② 키보드가 열리면 .app 이 스크롤된다 — 화면 전체가 같이 움직이며 입력창을 키보드 바로 위로.
     · 무대 크기는 CSS 로 16:9 고정이라 여기서는 스크롤 위치만 맞춘다. */
  function fitComposer() {
    if (!document.body || !document.body.classList.contains('kb-open')) return;
    var app = document.querySelector('.app');
    var comp = document.querySelector('.room .composer') || document.querySelector('.composer');
    if (!app || !comp) return;
    if (app.scrollHeight <= app.clientHeight + 1) return;      /* 스크롤할 것이 없으면 그대로 */
    if (document.activeElement!==document.getElementById('input')) return;
    var r=comp.getBoundingClientRect(), a=app.getBoundingClientRect();
    var top=a.top+app.clientTop+6, bottom=top+app.clientHeight-12;
    if(r.bottom>bottom)app.scrollTop+=r.bottom-bottom;
    else if(r.top<top && r.height<app.clientHeight)app.scrollTop-=top-r.top;
  }
  /* ③ 2026-11-29 (회장님 실기기 피드백) — 모달 안 입력창도 키보드 위로.
     iOS Safari 는 PB 상담·1:1 면담·방명록·비서실·전략실 입력창에 포커스하면
     모달의 .hq-body 가 키보드에 가려진다. visualViewport 의 보이는 영역에 모달을 맞추고
     스크롤 컨테이너의 max-height·하단 패딩을 잡은 뒤 포커스된 입력창을 nearest 로 올린다. */
  function modalOf(el) {
    var n = el;
    while (n && n !== document.body) {
      if (n.classList && (n.classList.contains('hqm') || n.classList.contains('mrm') || n.classList.contains('minm') ||
          n.classList.contains('vst') || n.classList.contains('gmodal') || n.classList.contains('pinm') ||
          n.classList.contains('pmodal'))) return n;   /* 📺 브리핑 스크린 — 모바일 키보드 대응(9차) */
      n = n.parentElement;
    }
    return null;
  }
  function fitModalReset() {
    Array.prototype.forEach.call(document.querySelectorAll('.kb-fit'), function (b) {
      b.classList.remove('kb-fit');
      var sc = b.querySelector('[data-kb-scroll]');
      if (sc) {
        sc.style.maxHeight = ''; sc.style.paddingBottom = ''; sc.removeAttribute('data-kb-scroll');
      }
      b.style.removeProperty('--kbv-h'); b.style.removeProperty('--kbv-top');
    });
    if (document.body) document.body.classList.remove('kb-modal');
  }
  function fitModal() {
    var a = document.activeElement;
    var tag = a && a.tagName;
    if (!a || !(tag === 'INPUT' || tag === 'TEXTAREA' || a.isContentEditable)) { fitModalReset(); return; }
    var box = modalOf(a);
    if (!box) { fitModalReset(); return; }
    var v = vv();
    var vh = (v && v.height) ? Math.round(v.height) : window.innerHeight;
    var top = (v && v.offsetTop) ? Math.round(v.offsetTop) : 0;
    var kbNow = (window.innerHeight - vh) > 110;
    var sc = box.querySelector('.hq-body') || box.querySelector('.min-body') || box.querySelector('.gs-body') ||
             box.querySelector('.pin-s') || box.querySelector('.vst-s') || box.querySelector('.gs-s') ||
             box.querySelector('.pm-chat');   /* 📺 브리핑 스크린 — 대화/입력창 영역 */
    box.style.setProperty('--kbv-h', vh + 'px');
    box.style.setProperty('--kbv-top', top + 'px');
    box.classList.add('kb-fit');
    if (document.body) document.body.classList.add('kb-modal');
    if (sc) {
      sc.setAttribute('data-kb-scroll', '1');
      sc.style.maxHeight = Math.max(160, vh - (mobile() ? 92 : 120)) + 'px';
      sc.style.overflowY = 'auto';
      sc.style.webkitOverflowScrolling = 'touch';
      sc.style.paddingBottom = kbNow ? '86px' : '';
    }
    if (!kbNow) return;                        /* 키보드가 없으면 스크롤만 잡아 두고 멈춘다 */
    // Keep keyboard corrections inside the active modal, not the outer page.
    if (!sc || !sc.contains(a) || !a.isConnected || document.activeElement!==a) return;
    var r=a.getBoundingClientRect(), sr=sc.getBoundingClientRect();
    if(r.bottom>sr.bottom-8)sc.scrollTop+=r.bottom-sr.bottom+8;
    else if(r.top<sr.top+8)sc.scrollTop-=sr.top+8-r.top;
  }
  try { window.__ckqFitModal = fitModal; } catch (e) {}
  document.addEventListener('focusin', function (e) {
    var t = e.target;
    if (!t || !(t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (!modalOf(t)) return;
    [50, 160, 340, 700].forEach(function (ms) { setTimeout(function () { try { fitModal(); } catch (err) {} }, ms); });
  }, true);
  document.addEventListener('focusout', function (e) {
    var t = e.target;
    if (!t || !(t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    setTimeout(function () {
      var a = document.activeElement;
      if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable) && modalOf(a)) return;
      try { fitModalReset(); } catch (err) {}
    }, 140);
  }, true);
  try { window.__ckqFitComposer = fitComposer; } catch (e) {}
  try { window.__ckqSettleScroll = settleScroll; } catch (e) {}
  /* visualViewport scroll/resize 는 1프레임에 여러 번 온다 — rAF 로 한 번만 반영 */
  function onVV() {
    if (vvTick) return;
    var raf = window.requestAnimationFrame || function (f) { return setTimeout(f, 16); };
    vvTick = raf(function () {
      vvTick = 0;
      measure();
      /* 키보드가 올라온 상태에서 브라우저가 페이지를 밀어 올렸으면 원위치 — 빈 공백이 남지 않게 */
      try { if (document.body && document.body.classList.contains('kb-open') && window.scrollY) window.scrollTo(0, 0); } catch (e) {}
    });
  }
  function resetScrollAndFit() {
    try { window.scrollTo(0, 0); } catch (e) {}
    measure();
    setTimeout(function () { try { window.scrollTo(0, 0); } catch (e) {} measure(); }, 80);
    setTimeout(function () { try { window.scrollTo(0, 0); } catch (e) {} measure(); }, 260);
  }
  lock(window.innerHeight || root.clientHeight || 800);
  function syncW() { W = vpW(); }
  window.addEventListener('resize', function () {
    var vw = vpW(), vh = window.innerHeight;
    if (!W) { syncW(); }
    else if (Math.abs(vw - W) > 2) { W = vw; lock(vh); }   /* 회전·창 폭 변경만 높이를 다시 잼 */
    else if (vw > 900) { lock(vh); }                       /* PC 창 세로 리사이즈는 따라감 */
    measure();
  }, { passive: true });
  window.addEventListener('orientationchange', function () {
    /* 키보드로 높이만 줄어 폭·높이 비율이 뒤집혀도 orientationchange가 올 수 있다 → 폭이 바뀔 때만 다시 잰다 */
    setTimeout(function () {
      var vw = vpW();
      if (Math.abs(vw - W) > 2) { syncW(); lock(window.innerHeight); }
      measure();
    }, 320);
  });
  if (vv()) {
    vv().addEventListener('resize', onVV, { passive: true });
    vv().addEventListener('scroll', onVV, { passive: true });
  }
  /* 입력창 포커스 — iOS 가 페이지를 밀어 올리므로 즉시 원위치하고 화면에 다시 밀착 */
  document.addEventListener('focusin', function (e) {
    var t = e.target;
    if (!t) return;
    var textField=t.tagName==='INPUT'||t.tagName==='TEXTAREA'||t.tagName==='SELECT'||t.isContentEditable;
    if(textField)lastMainChat=t.id==='input'&&!modalOf(t);
    if (t.id==='input' && lastMainChat && mobile()) {
      if(preChatTop===null && isPrivate3D() && !document.body.classList.contains('kb-open')) {
        var app=document.querySelector('.app');
        if(app)preChatTop=app.scrollTop;
      }
      onVV();
      return;
    }
    if(mobile() && modalOf(t)) { onVV(); return; }
    if(t.id==='input' || t.tagName==='TEXTAREA' || t.tagName==='SELECT') {
      resetScrollAndFit();
      /* 키보드가 올라오는 동안(약 300ms) 몇 번 더 맞춰 준다 — 입력창이 키보드 뒤로 숨지 않게 */
      setTimeout(function () { try { fitComposer(); } catch (e) {} }, 120);
      setTimeout(function () { try { fitComposer(); } catch (e) {} }, 360);
      setTimeout(function () { try { fitComposer(); } catch (e) {} }, 760);
    }
  }, true);
  document.addEventListener('focusout', function () {
    /* 2026-12-05 — 전송 직후 포커스가 빠질 때도 화면을 맨 위로 되돌리지 않는다.
       iOS 가 주소창·페이지 오프셋을 스스로 되돌리므로 여기서는 높이만 다시 재고 스크롤만 정리한다. */
    setTimeout(function () { try { measure(); settleScroll(); } catch (e) {} }, 120);
  }, true);
  document.addEventListener('DOMContentLoaded', function () { syncW(); measure(); try { fitComposer(); } catch (e) {} });
  window.addEventListener('load', function () { syncW(); measure(); });
  window.addEventListener('pageshow', function () { syncW(); measure(); });
  window.addEventListener('resize', onVV, { passive: true });
  setTimeout(measure, 700); setTimeout(measure, 1800);
})();
