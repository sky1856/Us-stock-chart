/* ChoKo QUANT 가상사옥 — hq_data
   hq/index.html 단일 파일(연계모듈 분리·경량화 2026-12-01)에서 기능별로 분리한 모듈.
   자산 은행 · 대회의실 테마 6종
   · 이 파일은 '선언'만 담는다(FunctionDeclaration·VariableDeclaration·ClassDeclaration).
   · 원본에서 이 구간에 있던 실행문은 파일 끝 __HQ_BOOT 큐로 옮겼고, hq_boot.js 가 마지막에
     모든 모듈의 선언이 준비된 뒤 원래 순서대로 실행한다(원본 IIFE 와 같은 실행 시점). */
'use strict';

  /* ── 자산 ─────────────────────────────────────────────────────────── */
    var ASSETS;
  
  
  
  /* ══ 🏛️ 대회의실 테마 6종 (2026-11-30 회장님 확정 · 🚀 통합배포) ═══════════════
     · 배경은 hq/assets/boardrooms/*.webp **외부 파일** — 인라인 base64 비대화 방지(260~330KB).
     · 7석 명패가 구워진 headblank 판: 상석 명패 글자 영역만 비어 있어 앱이 이름을 쓴다.
     · tv = 오른쪽 벽 액자/전광판 클릭 히트영역 [left%, top%, width%, height%]
     · 회장님(관리자 ON)만 전환 · 고른 테마는 서버(hq_messages room='theme')에 남아
       모든 게스트 화면이 같은 대회의실 배경을 본다. */
    var ROOM_THEMES;
    var ROOM_THEME_KEY;
    var ROOM_THEME;
    var ROOM_IMG_OK;          /* 외부 WebP 로드 성공 여부 — 실패하면 인라인 원본으로 폴백 */
  function roomTheme(k) {
    for (var i = 0; i < ROOM_THEMES.length; i++) if (ROOM_THEMES[i].k === k) return ROOM_THEMES[i];
    return ROOM_THEMES[0];
  }
  function roomThemeSrc() {
    var t = roomTheme(ROOM_THEME);
    if (ROOM_IMG_OK[t.k] === false) return '';
    return t.src || '';
  }
  /* 🧪 외부 WebP 가 실제로 있는지 미리 확인 — 없으면 기존 인라인 room 사진으로 그린다 */
  function roomThemeProbe() {
    ROOM_THEMES.forEach(function (t) {
      try {
        var im = new Image();
        im.onload = function () {
          ROOM_IMG_OK[t.k] = true;
          if (t.k === ROOM_THEME) { try { hqRoomBg(); } catch (e) {} }
        };
        im.onerror = function () { ROOM_IMG_OK[t.k] = false; };
        im.src = t.src;
      } catch (e) {}
    });
  }
  /* 오른쪽 벽 액자·전광판 히트영역 + 안내 칩 — 테마마다 좌표가 다르다 */
  function paintRoomWall() {
    var t = roomTheme(ROOM_THEME);
    var tv = document.getElementById('wallTv');
    if (tv && t.tv && t.tv.length === 4) {
      tv.style.left = t.tv[0] + '%';
      tv.style.top = t.tv[1] + '%';
      tv.style.width = t.tv[2] + '%';
      tv.style.height = t.tv[3] + '%';
      tv.setAttribute('data-th', t.k);
      if (!tv.querySelector('.wt-chip')) {
        tv.innerHTML = '<span class="wt-chip"><svg class="ic"><use href="#ic-screen"/></svg>'
          + '<span class="wt-t">🖥️ 브리핑 스크린</span></span>';
      }
    }
    try { document.documentElement.setAttribute('data-roomtheme', t.k); } catch (e) {}
  }
  function paintRoomThemePick() {
    /* 🏛️ 2026-12-01 #34478·#34493·#34498 — 무대 좌상단을 덮던 1~6 테마 바를 걷어내고
       상단 메뉴(≡ 참여자 옆)의 🏛️ 테마 버튼 하나로 모았다.
       · 평소에는 버튼 1개로 접혀 있고, 누르면 1~8번 칩이 펼쳐진다.
       · 하나를 고르면 방이 바뀌면서 자동으로 다시 버튼 1개로 접힌다(바깥 클릭도 접힘).
       · 칩 목록은 모바일 메뉴(#roomThemePickM) · PC 헤더 메뉴(#roomThemePickD) 두 곳에 그린다. */
    var html = ROOM_THEMES.map(function (t, i) {
      var cur = t.k === ROOM_THEME;
      return '<button type="button" data-room-theme="' + t.k + '" class="' + (cur ? 'on' : '') + '"'
        + ' aria-pressed="' + (cur ? 'true' : 'false') + '" title="' + t.nm + '">'
        + '<b class="rt-n">' + (i + 1) + '</b>'
        + '<span class="rt-e">' + t.em + '</span>'
        + '<span class="rt-t">' + String(t.nm).replace(/^\s*\d+\.\s*/, '') + '</span></button>';
    }).join('');
    ['roomThemePick', 'roomThemePickM', 'roomThemePickD'].forEach(function (id) {
      var host = document.getElementById(id);
      if (host) host.innerHTML = html;
    });
  }
  /* 🏛️ 테마 드롭다운 접기 — 칩을 고르거나 바깥을 누르면 버튼 1개로 돌아간다 */
  function roomThemeCloseDd() {
    Array.prototype.forEach.call(document.querySelectorAll('.theme-dd.open'), function (dd) {
      dd.classList.remove('open');
      var b = dd.querySelector('[data-theme-dd]');
      if (b) b.setAttribute('aria-expanded', 'false');
    });
  }
  function applyRoomTheme(k, opt) {
    opt = opt || {};
    var t = roomTheme(k);
    var prev = ROOM_THEME;
    ROOM_THEME = t.k;
    try { localStorage.setItem(ROOM_THEME_KEY, t.k); } catch (e) {}
    paintRoomWall();
    try { hqRoomBg(); } catch (e) {}
    paintRoomThemePick();
    try { if (typeof layoutPlates === 'function') layoutPlates(); } catch (e) {}
    try { if (mode === '3d') render3D(); } catch (e) {}
    try { if (typeof paintGuestHolo === 'function') paintGuestHolo(); } catch (e) {}
    if (!opt.silent && prev !== t.k) {
      try { hqToast(t.em + ' 대회의실 테마 — ' + t.nm.slice(3) + (opt.remote ? ' (회장님이 바꿈)' : ''), 'ok'); } catch (e) {}
    }
    if (opt.push) { try { roomThemePush(t.k); } catch (e) {} }
    return t.k;
  }
  /* 대회의실 배경 — 데스크톱·모바일 모두 원본 회의실 사진(ROOM).
     (모바일도 중앙 대리석 벽의 CK ChoKo QUANT 로고를 그대로 쓴다 — ROOM_M 폐기) */
  function hqRoomBg() {
    var m = !!(window.matchMedia && window.matchMedia('(max-width: 760px)').matches);
    var of = 'default';
    try { of = (typeof SHOP !== 'undefined' && SHOP && SHOP.office) ? String(SHOP.office) : 'default'; } catch (e) {}
    var src;
    if (of && of !== 'default') src = ASSETS['office-' + of] || ASSETS.room || '';
    /* 2026-11-29 회장님 지시 — 모바일도 원래 중앙 대리석 벽 로고(ROOM)를 그대로 쓴다.
       왼쪽 창문 로고(ROOM_M)는 노을에 묻혀 흐려지므로 쓰지 않는다. */
    else src = roomThemeSrc() || ASSETS.room || '';
    var fallback = ASSETS.room || '';
    Array.prototype.forEach.call(document.querySelectorAll('.roomshot, .scene-bg'), function (img) {
      img.onerror = function () {
        if (fallback && img.getAttribute('src') !== fallback) img.src = fallback;
      };
      if (src && img.getAttribute('src') !== src && img.getAttribute('data-office-requested-src') !== src) {
        img.setAttribute('data-office-requested-src', src);
        img.setAttribute('src', src);
      } else if (src && img.getAttribute('src') === src) {
        img.setAttribute('data-office-requested-src', src);
      }
    });
    try { paintMyOfficeAvatar(); } catch (e) {}
    try { document.documentElement.setAttribute('data-roombg', m ? 'mobile' : 'desktop'); } catch (e) {}
  }
  
  
  
  
  
  
  



/* ── 이 구간의 실행문 — hq_boot.js 가 원본 순서대로 실행한다 ──────────────── */
(window.__HQ_BOOT = window.__HQ_BOOT || []).push(function () {
  ASSETS = {};
document.querySelectorAll('#assetbank img').forEach(function (img) {
    ASSETS[img.getAttribute('data-key')] = img.src;
  });
document.querySelectorAll('[data-asset]').forEach(function (img) {
    img.src = ASSETS[img.getAttribute('data-asset')] || '';
  });
document.querySelectorAll('[data-av]').forEach(function (img) {
    img.src = ASSETS[img.getAttribute('data-av')] || '';
  });
  ROOM_THEMES = [
    /* 2026-12-02 — 1번 마린시티를 2~6번과 같은 카메라·인물 구도로 다시 만든 배경(노을 오션뷰 + 네온 CK + 오른쪽 차트 액자).
       인물·의자·명패 좌표는 공통 기준본 그대로라 SEATS 좌표를 방마다 따로 두지 않는다. 차트 액자 히트영역만 새 위치. */
    { k: 'marine',     nm: '1. 마린시티 오션뷰',   em: '🌅', src: 'assets/boardrooms/boardroom-marine.webp?v=20261202choko',
      tv: [80.3, 9.8, 15.8, 35.4] },
    { k: 'wallstreet', nm: '2. 월가 클래식 마호가니', em: '📈', src: 'assets/boardrooms/boardroom-wallstreet.webp?v=20261202choko',
      tv: [83.13, 12.41, 10.83, 38.54] },
    { k: 'swiss',      nm: '3. 스위스 화이트 마블',  em: '💎', src: 'assets/boardrooms/boardroom-swiss.webp?v=20261202choko',
      tv: [78.11, 7.84, 14.35, 41.25] },
    { k: 'penthouse',  nm: '4. 펜트하우스',        em: '🌃', src: 'assets/boardrooms/boardroom-penthouse.webp?v=20261202choko',
      tv: [77.75, 20.13, 19.26, 30.77] },
    { k: 'viplounge',  nm: '5. VIP 라운지',        em: '🥂', src: 'assets/boardrooms/boardroom-viplounge.webp?v=20261202choko',
      tv: [78.47, 12.69, 18.30, 38.62] },
    { k: 'gallery',    nm: '6. 모던 갤러리',       em: '🖼️', src: 'assets/boardrooms/boardroom-gallery.webp?v=20261202choko',
      tv: [84.45, 13.58, 14.00, 36.37] },
    /* 2026-12-03 — 7·8번 신규 방. 1~6번과 같은 16:9(1672×941) 기준본에 7석 의자·임원 6명·명패 좌표가
       그대로 구워져 있어 tv(우측 차트 액자 히트영역)만 실측해 넣는다. */
    { k: 'cyberfuture', nm: '7. 사이버 미래형',    em: '⚡', src: 'assets/boardrooms/boardroom-cyberfuture.webp?v=20261205rooms',
      tv: [80.44, 8.50, 17.05, 43.04] },
    { k: 'appleminimal', nm: '8. 애플 미니멀',     em: '🍏', src: 'assets/boardrooms/boardroom-appleminimal.webp?v=20261205rooms',
      tv: [81.94, 12.86, 15.37, 38.36] }
  ];
  ROOM_THEME_KEY = 'ckq.room.theme';
  ROOM_THEME = 'marine';
  ROOM_IMG_OK = {};
try { var _rt = localStorage.getItem(ROOM_THEME_KEY) || 'marine'; ROOM_THEME = roomTheme(_rt).k; } catch (e) {}
hqRoomBg();
try { paintRoomWall(); } catch (e) {}
try { paintRoomThemePick(); } catch (e) {}
try { roomThemeProbe(); } catch (e) {}
window.addEventListener('resize', function () { try { hqRoomBg(); } catch (e) {} });
window.addEventListener('orientationchange', function () { setTimeout(function () { try { hqRoomBg(); } catch (e) {} }, 240); });
/* 🏛️ 테마 버튼 1개 ↔ 1~8 칩 펼치기 — 바깥 클릭이면 접힌다 */
document.addEventListener('click', function (e) {
  var tg = e.target.closest ? e.target.closest('[data-theme-dd]') : null;
  if (tg) {
    e.preventDefault();
    var dd = tg.closest('.theme-dd');
    var open = !dd.classList.contains('open');
    try { roomThemeCloseDd(); } catch (err) {}
    if (open) { dd.classList.add('open'); tg.setAttribute('aria-expanded', 'true'); }
    return;
  }
  if (!e.target.closest || !e.target.closest('.theme-dd')) { try { roomThemeCloseDd(); } catch (err2) {} }
});
});
