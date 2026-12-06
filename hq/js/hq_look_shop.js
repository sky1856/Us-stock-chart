/* ChoKo QUANT 가상사옥 — hq_look_shop
   hq/index.html 단일 파일(연계모듈 분리·경량화 2026-12-01)에서 기능별로 분리한 모듈.
   게스트 초대 · 의상/액세서리/전신 · 상점 부티크 · 레벨 · 아이템 · 부서 · 확인창
   · 이 파일은 '선언'만 담는다(FunctionDeclaration·VariableDeclaration·ClassDeclaration).
   · 원본에서 이 구간에 있던 실행문은 파일 끝 __HQ_BOOT 큐로 옮겼고, hq_boot.js 가 마지막에
     모든 모듈의 선언이 준비된 뒤 원래 순서대로 실행한다(원본 IIFE 와 같은 실행 시점). */
'use strict';

  /* ── 3D 홀로그램 대회의실 ─────────────────────────────────────────── */
    var mode;
  /* 📅 요일표 — 부팅 시점에 선언한다(예전엔 6차 블록 안에 있어서, 2D 저장 상태로
     새로고침하면 setMode → renderChat → ck6TodayKr 가 선언 전에 불려 화면이 멈췄다). */
    var CK6_DOW;
    var sceneEl;
    var stageEl;
    var planeEl;
    var seatsEl;
    var holoLayer;
    var planeW, planeH;
    var seatEls;
    var guestSeats;
    var cardBox;
    var lastSig;
    var faceBoxes;
    var screenHidden;

  /* ── 게스트 초대 ───────────────────────────────────────────────────── */
    var guests;
    var guestSeq;
    var guestModel;
    var meModel;
    var customTarget;   // 'guest' | 'me' — 커스터마이저가 지금 누굴 꾸미는지
    var meSeated;         // 회장님 착석 여부 (false = 상석 실루엣)
    var ME_KEY_LS;
  /* 저장된 회장님 캐릭터 복원 — 있으면 상석은 처음부터 실사 캐릭터로 앉아 있다 */
  
    var GUEST_TONE;
  /* 게스트 자리 — 회장님 상석(53.9%) 양옆 빈 가죽의자 4석에 정확히 앉힌다.
     의자 중심: 왼쪽 46.6 · 40.7 / 오른쪽 60.8 · 66.0 (사진 픽셀 실측).
     2명만 초대해도 좌우 균형이 맞도록 안쪽 → 바깥쪽 순서로 번갈아 배치한다.
     5명 이상이면 바깥 고리로 순환 확장(addGuestSeat의 wave 처리). */
    var GUEST_HOME_X;
  /* 🧊 2026-11-30 테마 통합배포 — 게스트는 상석 옆 의자가 아니라 **테이블 앞 홀로그램 자리**에
     선다(3안). 좌석 x·y = 홀로그램 발 위치, hx·hy = 말풍선 지시선이 꽂히는 머리 위치. */
    var GUEST_SLOTS;
    var GUEST_MAX;
    var GUEST_GREET;
    var GUEST_LINES;

  function crewCount() { return HQ_STAFF_N + guests.length; }

  function updateCrew() {
    var n = HQ_STAFF_N + guests.length;      /* 2026-12-01 #33672 — 참석 인원 = 본사 7명(회장 1 + 임원 6) + 게스트 */
    Array.prototype.forEach.call(document.querySelectorAll('[data-crew]'), function (el) {
      var kind = el.getAttribute('data-crew');
      if (kind === 'hq') el.textContent = n + '명 · 제1회 전체 회의';
      else if (kind === 'room') el.textContent = n + '명 참여 중';
      else if (kind === 'mbar') el.textContent = livePrefix() + '대회의실 · ' + n + '명 참여 중';
      else if (kind === 'stage') el.textContent = '참석 ' + n + '명';
    });
  }

  function addGuestRow(g) {
    var host = document.getElementById('guestRows');
    if (!host) return;
    var b = document.createElement('button');
    b.className = 'member guest';
    b.setAttribute('data-author', g.key);
    b.setAttribute('aria-pressed', 'false');
    b.innerHTML = '<div class="mav">' + gavHTML(g) + '<span class="dot"></span></div>' +
      '<div><div class="nm">' + esc(g.name) + '<i class="gbadge' + (g.live ? ' on' : '') + '">'
      + (g.live ? '🟢 온라인 · 게스트' : '게스트') + '</i></div><div class="rl">' + esc(g.role) + '</div></div>' +
      '<div class="st">' + (g.live ? '🟢 온라인' : '방금 입장') + '</div>';
    host.appendChild(b);
  }

  function outfitSVG(fit) {
    var P = ({
      black: ['#1a2230', '#2b3648', '#eef3f9', '#6a7b8f'],
      navy:  ['#1b2c4c', '#27446e', '#eaf2ff', '#c0392b'],
      white: ['#e6ecf3', '#f7fafd', '#ffffff', '#2b3a4c'],
      hood:  ['#3a4a5e', '#4b607a', '#2b3648', '#9fd8ff'],
      gold:  ['#6d4b11', '#9d7320', '#f8e2b0', '#33240a']
    })[fit] || ['#1a2230', '#2b3648', '#eef3f9', '#6a7b8f'];
    var jacket = P[0], lapel = P[1], shirt = P[2], tie = P[3];
    if (fit === 'hood') {
      return '<svg class="gav-outfit" viewBox="0 0 100 100" aria-hidden="true">'
        + '<path d="M50 77 C 33 79 19 87 13 100 L 87 100 C 81 87 67 79 50 77 Z" fill="' + jacket + '"/>'
        + '<path d="M50 77 C 38 79 30 86 27 97 C 34 89 42 84 50 84 C 58 84 66 89 73 97 C 70 86 62 79 50 77 Z" fill="' + lapel + '"/>'
        + '<path d="M44 92 v7 M56 92 v7" stroke="' + tie + '" stroke-width="2" stroke-linecap="round" opacity=".95"/>'
        + '<circle cx="44" cy="99" r="1.3" fill="' + tie + '"/><circle cx="56" cy="99" r="1.3" fill="' + tie + '"/>'
        + '</svg>';
    }
    return '<svg class="gav-outfit" viewBox="0 0 100 100" aria-hidden="true">'
      + '<path d="M50 77 C 34 79 20 87 14 100 L 86 100 C 80 87 66 79 50 77 Z" fill="' + jacket + '"/>'
      + '<path d="M38 80 L50 94 L44 100 L30 100 Z" fill="' + lapel + '"/>'
      + '<path d="M62 80 L50 94 L56 100 L70 100 Z" fill="' + lapel + '"/>'
      + '<path d="M50 76 L44 84 L50 98 L56 84 Z" fill="' + shirt + '"/>'
      + '<path d="M50 84 l2.8 3.2 -2.8 9.5 -2.8 -9.5 z" fill="' + tie + '"/>'
      + '</svg>';
  }

  function gavSVG(acc) {
    var m = {
      glasses: '<g stroke="#9FB3C8" stroke-width="1.1" fill="rgba(170,215,255,.10)" stroke-linejoin="round">'
        + '<ellipse cx="40.5" cy="43.6" rx="7.2" ry="4.1"/><ellipse cx="59.5" cy="43.6" rx="7.2" ry="4.1"/>'
        + '<path d="M47.7 43h4.6" fill="none"/>'
        + '<path d="M33.3 42.6l-3-1M66.7 42.6l3-1" fill="none" stroke-width="0.9"/></g>',
      sun: '<g stroke="#26313F" stroke-width="1.2" stroke-linejoin="round">'
        + '<path d="M28.5 36.5h43c1.1 0 2 .9 2 2v2.4c0 5-4 9-9 9h-6.2c-4.6 0-8.3-3.7-8.3-8.3v-1.2h-2v1.2c0 4.6-3.7 8.3-8.3 8.3H34c-5 0-9-4-9-9v-2.4c0-1.1.9-2 2-2z" fill="rgba(8,14,22,.86)"/>'
        + '<path d="M32 39l7 9" stroke="rgba(255,255,255,.38)" stroke-width="1.5" fill="none"/>'
        + '<path d="M32.8 38h9" stroke="rgba(255,255,255,.5)" stroke-width="1.1" fill="none"/>'
        + '<path d="M56 38.6h8" stroke="rgba(255,255,255,.26)" stroke-width="1.1" fill="none"/>'
        + '<path d="M27 39.6l-3.4-1M73 39.6l3.4-1" stroke-width="1.1" fill="none"/></g>',
      headset: '<g fill="none" stroke="#7FE0FF" stroke-width="2.1" stroke-linecap="round">'
        + '<path d="M24 45c0-13 11.6-22 26-22s26 9 26 22"/></g>'
        + '<g fill="#16293a" stroke="#7FE0FF" stroke-width="1.3">'
        + '<rect x="17.5" y="43" width="8.5" height="15" rx="4.2"/><rect x="74" y="43" width="8.5" height="15" rx="4.2"/></g>'
        + '<path d="M25 57c5 5 12 8 21 8.5" fill="none" stroke="#7FE0FF" stroke-width="1.2" opacity=".65" stroke-linecap="round"/>',
      hat: '<g stroke="#8AA2BC" stroke-width="1.2" stroke-linejoin="round">'
        + '<path d="M31.5 33c0-10.5 8.2-17 18.5-17s18.5 6.5 18.5 17v2.5h-37z" fill="#1a2637"/>'
        + '<path d="M25 34.5h50c1.7 0 3 1.2 3 2.7s-1.3 2.7-3 2.7H25c-1.7 0-3-1.2-3-2.7s1.3-2.7 3-2.7z" fill="#0d151f"/>'
        + '<path d="M32 22c5-4 12-6 18.5-6" fill="none" stroke="rgba(160,210,255,.45)" stroke-width="1"/></g>',
      crown: '<g stroke="#B8862B" stroke-width="1.2" stroke-linejoin="round">'
        + '<path d="M34 31l3.2-12.5 7.4 7 5.4-10.5 5.4 10.5 7.4-7L66 31z" fill="#F6CD7A"/>'
        + '<rect x="34" y="29" width="32" height="4.6" rx="2.3" fill="#E2A23F"/>'
        + '<circle cx="50" cy="20" r="1.5" fill="#FFF4D6" stroke="none"/></g>'
    };
    return m[acc] || '';
  }

  /* ── 실사 완성 프리셋 — 의상·액세서리가 실제로 착용된 사진을 그대로 쓴다 ──
     (도형 얹기 없음. SVG 합성은 사진 자산이 없을 때만 쓰는 예비 경로로 남긴다) */
  /* 남여 각 10종(총 20종) — 무료 3종 + 프리미엄 7종(500~3,000 G) */
  /* ── 👕 의상 8종 · 🕶️ 액세서리 8종 · ✨ 세트 6종 (2026-11-29 분리) ────────
     · 의상 슬롯(fit)과 액세서리 슬롯(acc)을 완전히 분리 — 자유롭게 조합 착용
     · 전신 홀로그램은 의상 컷 + 액세서리 오버레이 + 얼굴 스타일 오버레이로 그린다 */
  /* ✨ 2026-11-29 6차 — 의상·액세서리·세트에도 등급·가격에 맞는 매력(cha) 포인트를 붙인다.
     · 지금 착용한 의상 + 액세서리의 cha 가 charisma() 에 그대로 합산된다. */
    var OUTFITS;
    var ACCS;
  /* ✨ 세트 — 포함된 의상·액세서리를 한 번에 해금(단품 합계보다 할인) */
    var SETS;
  /* 옛 20종(의상+액세서리 한 벌) → 새 슬롯 이관표 — 기존 구매분은 자동 보유 */
    var LEGACY_LOOK;
  function outfitOf(k) { for (var i = 0; i < OUTFITS.length; i++) if (OUTFITS[i].k === k) return OUTFITS[i]; return null; }
  function accOf(k) { for (var i = 0; i < ACCS.length; i++) if (ACCS[i].k === k) return ACCS[i]; return ACCS[0]; }
  function setOf(k) { for (var i = 0; i < SETS.length; i++) if (SETS[i].k === k) return SETS[i]; return null; }
  function outfitLabel(o, sexKey) {
    if (!o) return '내 캐릭터';
    return (sexKey === 'f' && o.labelF) ? o.labelF : o.label;
  }
  /* 성별에 맞는 의상 이름 — 전신 8종 컷과 같은 옷 이름으로 보여 준다 */
  function lookLabel(l, sexKey) {
    if (!l) return '내 캐릭터';
    return (sexKey === 'f' && l.labelF) ? l.labelF : l.label;
  }
  /* 성별 × 10종 실사 사진 (인라인 자산 키) */
    var GUEST_PHOTOS;
  /* ── 🎭 전신 풀착장 8종 — 상점 20종(남여 각 10)을 가장 어울리는 전신 컷에 매핑 ──
     남: 블랙 수트 · 베이지 트렌치 · 턱시도 · 왕관 / 여: 블랙 수트 · 트렌치 · 버건디 이브닝 가운 · 왕관
     (나머지 10종은 색·격식이 가장 가까운 컷으로 붙인다 — 상점 카드 사진은 그대로 20종) */
    var FULL_BODY;
  /* 👤 캐릭터 고유 성별의 **단일 기울** (#35064) — 착장에 성별이 있으면 그것, 없으면 착장 키·이미지로 판단.
     내 캐릭터 성별(meModel.sex)을 남의 대표·팀원·비서·고문·게스트에게 덮어쓰지 않는다.
     옷장 구경·입어보기·전신 컷·액세서리 착용이 모두 이 함수 하나를 본다. */
  function lookSexOf(g, fit) {
    if (g && (g.sex === 'f' || g.sex === 'm')) return g.sex;
    if (g && g.img === 'guestF') return 'f';
    var k = String(fit || (g && (g.fit || g.look)) || '');
    return /^g?f[0-9]?-|^cf-/.test(k) ? 'f' : 'm';
  }
  function fullBodyKey(g) {
    var sex = lookSexOf(g);
    var map = FULL_BODY[sex] || FULL_BODY.m;
    return map[(g && g.fit) || 'black'] || map.black;
  }
  /* ── 🕶️ 액세서리 아트 — 얼굴(눈·머리) 좌표에 얹는 SVG ───────────────── */
    var ACC_ART;
  /* 머리 위치는 전신 컷(남 981px · 여 1113px)에서 실측한 비율(%) — 얼굴·액세서리가 같이 움직인다 */
    var HEAD_POS;
  function faceStyleKey(g) {
    var f = String((g && g.face) || '1');
    var sexF = !!(g && (g.sex === 'f' || g.img === 'guestF'));
    var map = { '4': 'cf-fresh', '5': 'cf-quant', '6': 'cf-wave', '7': 'cf-swing',
                '8': 'cm-fresh', '9': 'cm-data', '10': 'cm-risk', '11': 'cm-macro' };
    var k = map[f] || '';
    if (!k) return '';
    /* 얼굴 스타일 컷과 성별이 다르면 같은 번호대의 반대 성별 컷으로 바꿔 준다 */
    if (sexF && k.indexOf('cm-') === 0) k = { 'cm-fresh': 'cf-fresh', 'cm-data': 'cf-quant', 'cm-risk': 'cf-swing', 'cm-macro': 'cf-wave' }[k] || 'cf-fresh';
    if (!sexF && k.indexOf('cf-') === 0) k = { 'cf-fresh': 'cm-fresh', 'cf-quant': 'cm-data', 'cf-wave': 'cm-macro', 'cf-swing': 'cm-risk' }[k] || 'cm-fresh';
    return 'HEAD_' + k.toUpperCase().replace(/-/g, '_');
  }
  function accArtHTML(g) {
    var a = String((g && g.acc) || 'none');
    if (!ACC_ART[a]) return '';
    var sexF = !!(g && (g.sex === 'f' || g.img === 'guestF'));
    var hp = HEAD_POS[sexF ? 'f' : 'm'];
    var top = hp.eyeTop, w = hp.accW;
    if (a === 'crown') { top = hp.crownTop; w = hp.crownW; }
    if (a === 'tiara') { top = hp.crownTop; w = hp.crownW; }
    if (a === 'headset') { top = hp.hsTop; w = hp.hsW; }
    return '<span class="hs-acc acc-' + a + '" style="top:' + top + ';width:' + w + '">' + ACC_ART[a] + '</span>';
  }
  /* ── 🕶️ 착용 액세서리 = 실사 제품 컷 썸네일 칩 (2026-11-30 회장님 지시) ──────────
     "2d성 이미지는 장난같아" — 실사 전신 사진 위에는 2D 도형·이모지 오버레이를 얹지 않는다.
     착용 중인 액세서리는 이름표 옆/아래 작은 **실사 상품 썸네일 칩**으로만 표시한다.
     사진은 hq/assets/items/a_*.webp(다크 스튜디오 실사 컷 · 256 목록 / 512 확대). */
    var ACC_PHOTO;
  function accPhotoSrc(k, size) {
    var id = ACC_PHOTO[String(k || 'none')];
    if (!id) return '';
    return 'assets/items/' + id + '-' + (size === 512 ? 512 : 256) + '.webp';
  }
  /* g = { acc:'crown', ... } — 칩 하나. 액세서리가 없으면 빈 문자열 */
  function accChipHTML(g, opt) {
    opt = opt || {};
    var k = String((g && g.acc) || 'none');
    var src = accPhotoSrc(k);
    if (!src) return '';
    var a = accOf(k);
    return '<span class="acc-chip' + (opt.cls ? ' ' + opt.cls : '') + '" title="착용 아이템 · ' + escAttr(a.label)
      + '"><img src="' + src + '" alt="" loading="lazy" decoding="async">'
      + (opt.noLabel ? '' : '<b>' + esc(a.label) + '</b>') + '</span>';
  }
  /* 액세서리 여러 개(세트)용 — 지금은 한 슬롯이라 첫 번째만 */
  function accChipsHTML(list, opt) {
    return (list || []).map(function (k) { return accChipHTML({ acc: k }, opt); }).join('');
  }
  /* ── 👑 실사 액세서리 **직접 착용** (2026-11-30 회장님 지시 "실사 왕관을 직접쓰고 있어야지") ─────────
     누끼(투명 배경) 실사 제품컷 hq/assets/items/a_*-wear.webp 7종을 전신 사진의 머리에 얹는다.
     좌표는 전신 실사(남 300×981 · 여 300×1113)의 알파 채널로 머리 픽셀을 재서 잡았고,
     [가로 %] = 제품 폭(사진 가로 대비), [cx %] = 머리 중심, [base %] = 제품 **아랫변이 닿는 높이**.
     착용 위치는 `transform: translate(-50%,-100%)` 로 잡아 액세서리마다 종횡비가 달라도
     아랫변만 머리에 고정된다(사진 비율이 달라도 안 틀어짐). */
    var WEAR_POS;
  /* 전신 사진 위에 얹는 실사 액세서리 한 장. g={acc,sex,...} — 없으면 빈 문자열
     🕶️ 2026-12-05 회장님 지적(IMG_3393·3395) — 선글라스가 얼굴 폭보다 작고 눈보다 위에 2D 스티커처럼 떴다.
     · 크기: 얼굴(눈높이 머리 폭)의 75~80% 까지 키웠다(남 26~27% · 여 30~31% → 실측 머리 폭 33%/41%).
     · 위치: [아랫변] = 눈 중심 + 렌즈높이/2 → 렌즈 중심이 정확히 눈 높이에 온다.
     · 질감: 시커먼 단색 → ** 반투명 틴트(opacity .92 · 밝기/채도 보정)** + 유리 반사광(글래스 오버레이) +
              얇은 그림자로 슬림 프레임처럼 보이게.
     반환 구조: .hs-wear-wrap(위치·크기) > img.hs-wear(제품컷) + i.hs-wear-gloss(반사광) */
  function accWearHTML(g) {
    var k = String((g && g.acc) || 'none');
    if (!ACC_PHOTO[k]) return '';
    var sx = lookSexOf(g);
    var p = (WEAR_POS[sx] || WEAR_POS.m)[k];
    if (!p) return '';
    var pos = 'width:' + p[0] + '%;left:' + p[1] + '%;top:' + p[2] + '%';
    return '<span class="hs-wear-wrap wear-' + k + '" aria-hidden="true" style="' + pos + '">'
      + '<img class="hs-wear" src="assets/items/' + ACC_PHOTO[k] + '-wear.webp" alt="" decoding="async">'
      + '<i class="hs-wear-gloss"></i></span>';
  }
  /* ── 🌊 2026-12-05 회장님 지적(IMG_3395) — 게스트룸 홀로그램에서 사람이 원통 중앙에 서지 않던 문제.
     무대 비율(aspect-ratio)마다 배경 사진이 object-fit:cover 로 **좌우 크롭**되는 양이 달라,
     고정 %(--hs-x:63.2%) 하나로는 어느 비율에서도 원통 중심과 맞을 수 없다.
     → 배경 사진(GUEST_STAGE.jpeg 900×736)의 **원통 중심 = 가로 63.0%** 를 기준으로,
       지금 무대의 실제 가로/세로 비율에서 보이는 구간을 계산해 원통 중심이 무대의 몇 %에 오는지 매번 구한다.
     (인물·후광이 모두 같은 --hs-x 를 쓰므로 발이 원통 바닥 중앙에 선다) */
  var HOLO_BG_CYL = 0.63, HOLO_BG_AR = 900 / 736;
  function holoStageFit(el) {
    try {
      if (!el || !el.classList || !el.classList.contains('holo-stage')) return;
      var w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      var r = w / h, x = HOLO_BG_CYL;
      if (r < HOLO_BG_AR) {
        /* 세로로 긴 무대 — 높이에 맞춰 그리므로 좌우가 잘린다. 보이는 구간 안에서의 상대 위치로 환산 */
        var vis = r / HOLO_BG_AR;                       /* 보이는 배경 가로 비율 */
        x = (HOLO_BG_CYL - (1 - vis) / 2) / vis;
      }
      el.style.setProperty('--hs-x', (Math.max(0.05, Math.min(0.95, x)) * 100).toFixed(2) + '%');
    } catch (e) {}
  }
  function holoFitAll() {
    try { Array.prototype.forEach.call(document.querySelectorAll('.holo-stage'), holoStageFit); } catch (e) {}
  }
  try { window.ckqHoloFit = holoFitAll; } catch (e) {}
  try {
    var _holoTick = 0;
    function holoFitSoon() {
      if (_holoTick) return;
      var raf = window.requestAnimationFrame || function (f) { return setTimeout(f, 16); };
      _holoTick = raf(function () { _holoTick = 0; holoFitAll(); });
    }
    /* 새로 그려지는 단상(게스트룸·상점·확대 팝업·방문 창)을 모두 잡는다 — DOM 변화만 감시 */
    if (window.MutationObserver) {
      new MutationObserver(function (ms) {
        for (var i = 0; i < ms.length; i++) {
          var n = ms[i];
          if (!n.addedNodes) continue;
          for (var j = 0; j < n.addedNodes.length; j++) {
            var a = n.addedNodes[j];
            if (!a || a.nodeType !== 1) continue;
            if ((a.classList && a.classList.contains('holo-stage')) || (a.querySelector && a.querySelector('.holo-stage'))) { holoFitSoon(); return; }
          }
        }
      }).observe(document.documentElement, { childList: true, subtree: true });
    }
    window.addEventListener('resize', holoFitSoon, { passive: true });
    window.addEventListener('orientationchange', function () { setTimeout(holoFitAll, 260); });
    setTimeout(holoFitAll, 600); setTimeout(holoFitAll, 2000);
  } catch (e) {}
  function holoBodyHTML(g, opt) {
    opt = opt || {};
    var key = fullBodyKey(g);
    var src = ASSETS[key] || '';
    var bg = ASSETS.GUEST_STAGE || '';
    /* 2026-11-29 — 전신 사진 위에 얼굴 누끼를 덧씌우면 목·턱이 2중으로 겹쳐 보여서 제거했다.
       '얼굴 스타일'은 프로필 원형 초상화(gavHTML)와 대회의실 좌석 아바타에만 반영한다.
       2026-11-30 회장님 지시("2d성 이미지는 장난같아") — 실사 사진 위 2D 액세서리 오버레이도 제거하고,
       착용 아이템은 오른쪽 아래 **실사 제품 컷 썸네일 칩**(.hs-accchip)으로만 알린다. */
    return '<div class="holo-stage' + (opt.mini ? ' mini' : '') + '">'
      + '<img class="hs-bg" src="' + bg + '" alt="" aria-hidden="true">'
      + '<span class="hs-glow" aria-hidden="true"></span>'
      + '<span class="hs-figure">'
      + (src ? '<span class="wear-box"><img class="hs-body" src="' + src + '" alt="' + escAttr(opt.alt || '전신 홀로그램 아바타') + '">' + accWearHTML(g) + '</span>' : '')
      + '</span>'
      + '<span class="hs-tag">' + esc(opt.tag || 'HOLO STAGE · GUEST LOUNGE') + '</span>'
      + '<span class="hs-plate">ChoKo QUANT</span>'
      + '</div>';
  }
  /* (2026-11-29) 의상·액세서리 분리로 LOOK_ACC/LOOK_OF_ACC 결합표는 폐기 —
     이제 의상을 골라도 액세서리는 그대로 유지된다. */
  /* 🧍 전신 피겨만 — 배경·태그 없이 '사람'만. 게스트룸 홀로그램과 같은
     fullBodyKey(현재 착장)를 그대로 써서 옷을 갈아입으면 어디서든 같은 옷.
     2026-11-30 회장님 지시 — 실사 사진 위 2D 액세서리 오버레이는 넣지 않는다(착용 표시는 이름표 옆 실사 칩). */
  function holoFigureHTML(g, opt) {
    opt = opt || {};
    var src = ASSETS[fullBodyKey(g)] || '';
    if (!src) return '';
    return '<span class="' + (opt.cls || 'holo-fig') + '">'
      + '<span class="wear-box"><img class="' + (opt.imgCls || 'hs-body') + '" src="' + src + '" alt="' + escAttr(opt.alt || '전신 아바타') + '">'
      + accWearHTML(g) + '</span></span>';
  }
  /* ── 🧍🧍 내 캐릭터 동반 배치 (2026-11-30 회장님 지시 "같이 세우자") ─────────────
     💼 비서실 · 🎯 전략실 · 🏢 내 회의실에서 **대표(내 캐릭터) 전신**을 상대(비서·고문·
     발언자)와 나란히 세운다. 의상은 회사 방문 히어로와 같은 규칙 — 지금 입은 옷
     (fullBodyKey / 액세서리)을 그대로 쓴다.
     · 호칭: 창업 대표 '대표' · 미창업 사원 '사원' · 회장(박지훈) '회장'.
     · 무대 구조: .ct-stage(무대) 안에 .ct-slot(왼쪽 나 · 오른쪽 상대) 두 칸.
       이름·호칭은 발밑 .ct-plate 칩으로 내리고, 하단 설명 칸(비서실·전략실)과는 분리한다. */
  function meFitLook() {
    var g = (typeof meModel !== 'undefined' && meModel) ? meModel : null;
    if (!g) return { sex: 'm', fit: 'black', acc: 'none', face: '1' };
    return { sex: g.sex === 'f' ? 'f' : 'm', fit: outfitOf(g.fit) ? g.fit : 'black',
             acc: ACC_ART[g.acc] ? g.acc : 'none', face: String(g.face || '1') };
  }
  /* 👤 내 호칭 — 창업 대표 '대표' · 미창업 사원 '사원' · 회장(박지훈) '회장' */
  function shopPreviewLook() {
    var g = meFitLook(), t = typeof TRY !== 'undefined' ? TRY : null;
    if (t && t.fit) g.fit = t.fit;
    if (t && t.acc) g.acc = t.acc;
    return g;
  }
  function meTitle() {
    var f = '';
    try { f = tierFixed(lbName()); } catch (e) {}
    if (f === '회장' || f === '대표') return f;
    return SHOP.company ? '대표' : '사원';
  }
  /* 전신 칸 하나 — 그림 + 발밑 이름표. src 가 없으면 빈 문자열(명패만 안 남는다) */
  function ctFigHTML(o) {
    o = o || {};
    if (!o.src) return '';
    return '<span class="ct-figwrap"><span class="ct-fig">'
      + '<span class="wear-box"><img class="ct-body" src="' + o.src + '" alt="' + escAttr(o.alt || '전신') + '"'
      + (o.zoom ? ' data-ck5zoom="' + escAttr(o.zoom) + '"' : '')
      + (o.mezoom ? ' data-mezoom="' + escAttr(o.mezoom) + '" role="button" tabindex="0" title="내 캐릭터 전신 크게 보기"' : '')
      + '>' + accWearHTML(o.acc) + '</span></span></span>';
  }
  /* 이름표 — 착용 액세서리는 2026-11-30부터 **머리에 직접 쓰고 있어** 이름표 아래 실사 칩은 뺐다(중복 제거) */
  function ctSlotHTML(o) {
    o = o || {};
    return '<div class="ct-slot' + (o.me ? ' me' : '') + (o.extra ? ' ' + o.extra : '') + '">'
      + ctFigHTML(o)
      + (o.nm ? '<span class="ct-plate"><b>' + esc(o.nm) + '</b><i>' + esc(o.role || '') + '</i></span>' : '')
      + '</div>';
  }
  /* 왼쪽 칸 = 나 — 지금 착장 그대로 */
  function ctMeSlot(opt) {
    opt = opt || {};
    var g = meFitLook();
    return ctSlotHTML({ me: true, nm: opt.nm || lbName(), role: opt.role || meTitle(),
                        src: ASSETS[fullBodyKey(g)] || '', acc: g, alt: '내 캐릭터 전신',
                        mezoom: opt.mezoom || 'ct' });
  }
  function photoKey(g) {
    var set = GUEST_PHOTOS[(g && g.img === 'guestF') ? 'f' : 'm'];
    return set[(g && g.fit) || 'black'] || set.black;
  }
  /* 얼굴 스타일 4~11 — fc8fedf 에서 추가된 실사 초상화 8컷(여 4 · 남 4) */
    var FACE_PORTRAIT;
  function gavHTML(g, cut) {
    var f = String(g.face || '1');
    var fp = FACE_PORTRAIT[f];
    if (fp && ASSETS[fp]) {
      return '<span class="gav photo face-' + f + '"><img class="gav-ph" src="' + ASSETS[fp] + '" alt=""></span>';
    }
    var key = photoKey(g);
    var ck = (cut && ASSETS[key + '-cut']) ? key + '-cut' : key;
    if (ck && ASSETS[ck]) {
      return '<span class="gav photo' + (ck === key ? '' : ' cut') + ' face-' + f + '">'
        + '<img class="gav-ph" src="' + ASSETS[ck] + '" alt="">'
        + '</span>';
    }
    var acc2 = (g.acc && g.acc !== 'none') ? '<svg class="gav-svg" viewBox="0 0 100 100" aria-hidden="true">' + gavSVG(g.acc) + '</svg>' : '';
    return '<span class="gav fit-' + (g.fit || 'black') + ' face-' + f + (g.img === 'guestF' ? ' sex-f' : '') + '">'
      + '<img class="gav-face" src="' + (ASSETS[g.img] || '') + '" alt="">'
      + outfitSVG(g.fit || 'black') + acc2 + '</span>';
  }

  /* ══ 🛍️ 초코퀀트 상점(부티크) — 지갑 · 20종 의상 · 요청 ══════════════════════
     지갑은 검색기 '🧪 모의투자'(apex.paper.v1)와 **완전히 분리**한다 — 검색기 손익은 읽지도 쓰지도 않는다.
       잔액 = 기본 10,000 G + 회의실 활동 수익(퀴즈·직급 일급·AI 팀원 운용·배틀) − 상점 구매 누적 + 관리자 보너스
     · 검색기 모의투자는 순수 전략 테스트용으로 그대로 독립 유지된다.
     · 잔액은 게스트에게 읽기 전용 — 오직 회의실 활동과 상점 구매로만 변한다.
     · 회장(박지훈)·초코 대표만 보너스 지급·잔액 조정·잔액 리셋 버튼을 본다. */
  /* ══════════════════════════════════════════════════════════════════════════
     📜 HQ_RULES — 이 게임의 단일 로직 기준표 (2026-11-29 9차)
     · 화면·버튼·정산이 서로 다른 조건을 쓰지 않도록 '여기 한 곳'만 본다.
     · 미창업(사원) = 회사 없음 : 대표 전용(사무실·팀원·교본·보조템·가구·비서·고문·
       대표템·차량 출고·스카우트·지분/M&A·회사 사무실 꾸미기) 전부 불가.
     · 창업(대표) = 회사 있음 : 위 전부 해금. 단 상위 조건은 그대로 —
       고문 정원 1~3명(사무실 등급) · B·A·S·SS는 회사 설립만으로 고용, 🔴 US 비서·US 고문만 오션뷰 스카이 라운지(7,000 G) 이상.
     · 2026-11-30 회장님 지시 — 3단계와 4단계를 통째로 맞바꿨다.
       3,000 G = 📈 월가 트레이딩 플로어(BIFC) · 7,000 G = 🌇 오션뷰 스카이 라운지(센텀시티).
       → 이 표의 정원·해금·등급과 OFFICES·FURN_MIN·OFFICE_GRADE·MEET_ROOMS 가 모두 같은 순서를 본다.
       (해금: 3,000 G 월가 = 황소상·소파 · 7,000 G 오션뷰 = 🔴 US 비서·고문 + 아쿠아리움·바)
     · 사원도 가능 : 모의투자(회의실 가상투자)·게스트룸·은행(예금·정기·대출·보험)·
       부티크 의상/액세서리/세트·선물·경험치 책·1일 일급.
     · 방문 대상도 같다 : 회사가 없는 사람에게는 팀원·비서·고문·지분이 '없음'.
     ══════════════════════════════════════════════════════════════════════════ */
    var HQ_RULES;
  /* 관리자도 창업·해금 조건은 일반 플레이어와 동일하다. */
  function hqCan(what) {
    var w = String(what || '');
    if (HQ_RULES.founderOnly.indexOf(w) >= 0) return !!SHOP.company;
    if (HQ_RULES.staffOk.indexOf(w) >= 0) return true;
    return false;
  }
  function hqNeedCompanyText() { return '🔒 회사 설립 후 가능 — 🛍️ 상점에서 창업해 대표가 되어 주세요'; }
  /* 검증 스크립트(_verify_logic.py)와 화면이 같은 기준표를 보게 노출한다 */
  
    var HQB_KEY;     // 회의실 상점 지갑(구매·보너스만 저장)
    var PAPER_KEY;      // 검색기 모의투자 — 회의실 지갑과 무관(합산하지 않음)
    var HQ_BASE;                  // 최초 지급 10,000 G (1회)
  /* prize = 운용 실현손익(주식·코인·AI 팀원) 만 · earn = 현금성 수입(일급·퀴즈·이자)
     → 직급 승진은 오직 prize(=pnl) 로만 오른다 (일급→승진→일급 무한루프 차단) */
    var SHOP;

  function hqNum(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  /* 화폐 표기 두 가지 — 게임 머니는 골드(G), 실전·모의투자 주식 시세는 달러($).
     2026-12-07 회장님 지시 — 게임 안 달러($) 표기를 골드(G)로 통일(숫자는 그대로, 단위만 바꾼다).
     · 골드 형식은 신형 G 지갑(골동품·블라인드 모의투자·기기 상점)과 같은 '1,234 G' 한 가지로 맞춘다. */
  function hqMoney(v) {
    var n = Math.round(hqNum(v) * 100) / 100;
    return (Math.abs(n - Math.round(n)) < 0.005)
      ? Math.round(n).toLocaleString('en-US')
      : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function hqGold(v) { return hqMoney(v) + ' G'; }            /* 게임 머니 — 지갑·창업비·일급·은행·차량·자산 */
  function hqUSD(v) { return '$' + hqMoney(v); }              /* 주식 시세·실전투자금 — 달러 그대로 */
  function hqSigned(v) { var n = hqNum(v); return (n >= 0 ? '+' : '\u2212') + hqGold(Math.abs(n)); }
  function hqSignedUsd(v) { var n = hqNum(v); return (n >= 0 ? '+' : '\u2212') + hqUSD(Math.abs(n)); }

  /* ══════════════════════════════════════════════════════════════════════
     ⭐ v5 (2026-11-29) — 레벨 · 수량 인벤토리 · 보조 아이템 · 부서/인연도
     ══════════════════════════════════════════════════════════════════════ */
  /* ── ⭐ 레벨 시스템 — 내 캐릭터 Lv.1~10 MAX · AI 팀원 Lv.1~10 MAX (누적수익 1XP) ──
     AI 팀원은 누적수익 50,000 G 에서 Lv.10 MAX — 레벨이 오를수록 수익 보너스 +40% 까지.
     (2026-11-29 회장님 지시: Lv.10 MAX 확장 + 레벨별 직급 해금)
     (2026-11-30 회장님 지시 "대표 레벨 10까지 확장": 내 캐릭터도 Lv.5→Lv.10 · 수익 보너스 +25% 까지.
      · 1~5 구간은 옛 값(0/1,500/4,500/10,000/25,000) 그대로 — 이미 오른 레벨이 내려가지 않는다.
      · 6~10 은 같은 간격(약 1.7~1.8배)으로 늘려 Lv.10 = 누적수익 250,000 G. */
    var LV_TBL;
    var LV_BONUS;
  /* 🏅 내 캐릭터 Lv.1~10 칭호 — 직급(사원~부사장)과 별개인 '성장 단계' 이름.
     Lv.10 만 MAX(월가 레전드) — 게스트룸 종합 스탯 카드·레벨표가 이 이름을 쓴다. */
    var ME_LV_TITLE;
  function meLvTitle(lv) {
    var i = Math.max(1, Math.min(10, hqNum(lv) || myLvInfo().lv));
    return ME_LV_TITLE[i - 1];
  }
  function lvKind(kind) { return kind === 'me' ? 'me' : 'ai'; }
  function lvOf(xp, kind) {
    var t = LV_TBL[lvKind(kind)], x = hqNum(xp), lv = 1;
    for (var i = t.length - 1; i >= 0; i--) if (x >= t[i]) { lv = i + 1; break; }
    return lv;
  }
  function lvInfo(xp, kind) {
    kind = lvKind(kind);
    var t = LV_TBL[kind], x = hqNum(xp), lv = lvOf(x, kind);
    var base = t[lv - 1], next = (lv < t.length) ? t[lv] : null;
    var pct = (next == null) ? 100 : Math.max(0, Math.min(100, (x - base) / Math.max(1, next - base) * 100));
    return { lv: lv, max: lv >= t.length, xp: x, base: base, next: next, pct: pct,
             bonus: (LV_BONUS[kind][lv - 1] || 0), kind: kind };
  }
  /* 게이지바 — 현재/다음 목표 XP (카드 · 이력서 · 게스트룸 공용) */
  function lvBarHTML(xp, kind, cls) {
    var i = lvInfo(xp, kind);
    var cur = i.max ? 'MAX' : (hqGold(i.xp) + ' / ' + hqGold(i.next));
    return '<div class="lvg' + (i.max ? ' max' : '') + (cls ? ' ' + cls : '') + '">'
      + '<span class="lvg-t">Lv.' + i.lv + (i.max ? ' MAX' : '') + (i.bonus ? '<i>+' + Math.round(i.bonus * 100) + '%</i>' : '') + '</span>'
      + '<span class="lvg-bar"><i style="width:' + i.pct.toFixed(1) + '%"></i></span>'
      + '<span class="lvg-x">' + cur + '</span></div>';
  }
  /* 한국어 조사 — 받침 유무에 따라 을/를 · 이/가 */
  function josa(word, kind) {
    var s = String(word == null ? '' : word).replace(/<[^>]*>/g, '').trim();
    var ch = s.charCodeAt(s.length - 1);
    var hasFinal = (ch >= 0xAC00 && ch <= 0xD7A3) ? ((ch - 0xAC00) % 28) !== 0 : false;
    if (kind === 'i') return hasFinal ? '이' : '가';
    return hasFinal ? '을' : '를';
  }
  function pXp(p) { return Math.max(0, hqNum(p && p.xp)); }
  function aiLvBonus(p) { return lvInfo(pXp(p), 'ai').bonus; }
  function myXp() { return Math.max(0, shopPnl()) + hqNum(SHOP.myXpBonus); }
  function myLvInfo() { return lvInfo(myXp(), 'me'); }
  /* 내 레벨 가산 보너스 — 수익(+)이 난 날에만 (하루 1회 정산) */
  function myLevelSettle() {
    var today = quizToday();
    if (SHOP.myLvDay === today) return 0;
    SHOP.myLvDay = today;
    var now = shopPnl(), mark = hqNum(SHOP.myLvPnl);
    if (SHOP.myLvPnl == null) { SHOP.myLvPnl = now; shopSave(); return 0; }   /* 첫 실행 — 기준점만 저장 */
    SHOP.myLvPnl = now;
    var d = now - mark;
    if (SHOP.myLvReset) { SHOP.myLvReset = 0; shopSave(); return 0; }
    if (d <= 0) { shopSave(); return 0; }
    var b = myLvInfo().bonus;
    if (!(b > 0)) { shopSave(); return 0; }
    var add = Math.round(d * b * 100) / 100;
    SHOP.bonus = Math.round((hqNum(SHOP.bonus) + add) * 100) / 100;
    shopSave();
    hqToast('⭐ 내 캐릭터 Lv.' + myLvInfo().lv + ' 보너스 +' + Math.round(b * 100) + '% — 오늘 수익 '
      + hqSigned(d) + '에 ' + hqSigned(add) + ' 가산', 'ok');
    return add;
  }

  /* ── 🎒 보조 아이템 10종 (공격형 수익 가산 · 방어형 손실 감면+충성) ───── */
    var ITEMS;
  function itemInfo(k) { for (var i = 0; i < ITEMS.length; i++) if (ITEMS[i].k === k) return ITEMS[i]; return null; }
  function itemName(k) { var i = itemInfo(k); return i ? i.nm : ''; }
  function itemsOwn() { if (!SHOP.items || typeof SHOP.items !== 'object') SHOP.items = {}; return SHOP.items; }
  function itemOwn(k) { return hqNum(itemsOwn()[k]); }
  function personItems(p) {
    if (!p || !Array.isArray(p.items)) return [];
    return p.items.filter(function (k) { return !!itemInfo(k); });
  }
  function itemInUse(k) {
    var n = 0;
    crewPeople().forEach(function (p) { personItems(p).forEach(function (x) { if (x === k) n++; }); });
    return n;
  }
  function itemFree(k) { return Math.max(0, itemOwn(k) - itemInUse(k)); }
  /* 교본도 '보유 수량' 기반 — 1권 = 1명 */
  function bookOwn(k) { return hqNum(SHOP.booksOwn && SHOP.booksOwn[k]); }
  function bookInUse(k) {
    var n = 0;
    crewPeople().forEach(function (p) { if (personBooks(p).indexOf(k) >= 0) n++; });
    return n;
  }
  function bookFree(k) { return Math.max(0, bookOwn(k) - bookInUse(k)); }
  /* 2026-11-29 — '교본+보조템 합산 3칸' → 교본 3칸 + 보조아이템 3칸 (각각 따로, 총 6칸) */
    var CREW_BOOK_SLOTS;
    var CREW_ITEM_SLOTS;
    var EQUIP_MAX;   /* 옛 코드 호환(표기용) */
  function equipCount(p) { return personBooks(p).length + personItems(p).length; }
  function bookSlotText(p) { return personBooks(p).length + '/' + CREW_BOOK_SLOTS; }
  function itemSlotText(p) { return personItems(p).length + '/' + CREW_ITEM_SLOTS; }
  function equipSlotText(p) { return '📘 ' + bookSlotText(p) + ' · 🎒 ' + itemSlotText(p); }
  function itemProfitOf(p) { var v = 0; personItems(p).forEach(function (k) { v += hqNum((itemInfo(k) || {}).profit); }); return v; }
  function itemGuardOf(p) { var v = 0; personItems(p).forEach(function (k) { v += hqNum((itemInfo(k) || {}).guard); }); return v; }
  function itemLoyalOf(p) { var v = 0; personItems(p).forEach(function (k) { v += hqNum((itemInfo(k) || {}).loyal); }); return v; }
  /* 장착 배지 — 교본·아이템을 같은 모양으로 (어두운 네이비 + 밝은 글자) */
  function equipBadges(p, cls) {
    if (!p) return '';
    var arr = personBooks(p).map(function (b) { return '<b class="crew-bk' + (cls ? ' ' + cls : '') + '">📘 ' + esc(bookName(b)) + '</b>'; })
      .concat(personItems(p).map(function (k) {
        var i = itemInfo(k) || {};
        return '<b class="crew-bk item-bk' + (cls ? ' ' + cls : '') + '">' + (i.em || '🎒') + ' ' + esc(i.nm || '') + '</b>';
      }));
    if (!arr.length) return '';
    return '<span class="crew-bks">' + arr.join('') + '</span>';
  }

  /* ── 💞 부서 · 인연도 · 💘 사내 연인 ─────────────────────────────── */
    var DEPT_TENDS;
    var DEPT_LEADER_MIN;                            /* CREW_RANKS[5] = 부서장 이상(Lv.7~) — 팀장은 부서장이 아니다 */
  function depts() { if (!Array.isArray(SHOP.depts)) SHOP.depts = []; return SHOP.depts; }
  function deptById(id) {
    if (!id) return null;
    var a = depts();
    for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i];
    return null;
  }
  function deptOfPerson(p) { return p ? deptById(p.dept) : null; }
  function deptMembers(id) { return crewPeople().filter(function (p) { return p.dept === id; }); }
  function deptTendOf(p) { return CREW_TEND[p.role] || 'bal'; }
  function deptLeaderOf(id) {
    var m = deptMembers(id);
    for (var i = 0; i < m.length; i++) if (CREW_RANKS.indexOf(personRank(m[i])) >= DEPT_LEADER_MIN) return m[i];
    return null;
  }
  function coupleOf(p) { return p && p.love ? personById(p.love) : null; }
  /* 💘 연인 표기 — 2026-11-29 2차 안건 ⑤: 소속 회사명 + 이름 (내 회사·이력서·방문 모두 같은 문구) */
  function coupleText(p) {
    var q = coupleOf(p);
    if (!q) return '';
    var co = String(SHOP.company || '').trim() || '미창업';
    return '💘 연인: ' + esc(co) + ' ' + esc(personName(q));
  }
  /* 💞 팀 케미 — 같은 부서 성향 조합으로 자동 계산 */
  function deptChem(id) { return deptChemForMembers(deptMembers(id)); }
  function deptChemForMembers(m) {
    var o = { n: m.length, profit: 0, guard: 0, loyal: 0, tags: [] };
    if (m.length < 2) return o;
    var hot = 0, safe = 0, bal = 0;
    m.forEach(function (p) { var t = p._teamPreviewTend || deptTendOf(p); if (t === 'hot') hot++; else if (t === 'safe') safe++; else bal++; });
    if (hot >= 2 || safe >= 2 || bal >= 2) { o.profit += 2; o.tags.push('🔥 동류 시너지 +2%'); }
    if (hot >= 1 && safe >= 1) { o.guard += 2; o.loyal += 1; o.tags.push('⚖️ 황금 콤비 +2% 방어·충성+1%'); }
    if (hot >= 1 && bal >= 1 && safe === 0) { o.profit += 1; o.tags.push('🌊 공격+균형 +1%'); }
    var lead=m.some(function(p){return p.id!=='hiring-preview' && CREW_RANKS.indexOf(personRank(p))>=DEPT_LEADER_MIN;});
    if (lead) { o.profit += 3; o.loyal += 2; o.tags.push('👑 부서장 리더십 +3%·충성+2%'); }
    var coup = null;
    for (var i = 0; i < m.length; i++) {
      var q = coupleOf(m[i]);
      if (q && m.indexOf(q) >= 0) { coup = m[i]; break; }
    }
    if (coup) { o.profit += 2; o.loyal += 5; o.tags.push('💘 커플 시너지 +2%·충성+5%'); }
    return o;
  }
  function deptProfitOf(p) { var d = deptOfPerson(p); return d ? deptChem(d.id).profit : 0; }
  function equipBuff(p) {
    var d = deptOfPerson(p), chem = d ? deptChem(d.id) : { profit: 0, guard: 0, loyal: 0, tags: [] };
    return {
      profit: itemProfitOf(p) + hqNum(chem.profit),
      guard: itemGuardOf(p) + hqNum(chem.guard),
      loyal: itemLoyalOf(p) + hqNum(chem.loyal),
      chem: chem
    };
  }
  /* 인사이동 발령 — 연인과 부서가 갈라지면 남은 쪽 충성도 −8% */
  function setPersonDept(pid, deptId) {
    var p = personById(pid);
    if (!p) return;
    var d = deptById(deptId);
    p.dept = d ? d.id : '';
    var q = coupleOf(p);
    if (q && q.dept !== p.dept) {
      setPersonLoyal(q, -8);
      hqToast('💔 ' + personName(p) + ' 님이 다른 부서로 옮겨 💘 연인 ' + personName(q)
        + ' 님의 충성도가 −8% (' + Math.round(personLoyal(q)) + '%)', 'warn');
    }
    shopSave();
    try { lbPush(true); } catch (e) {}
  }
  /* 💘 사내 연인 형성 — 같은 부서 남녀 조합, 날짜 시드로 하루 1회 판정(약 12%) */
  function loveTick() {
    var today = quizToday(), m = crewPeople();
    if (!m.length) return;
    if (SHOP.loveDay === today) return;
    SHOP.loveDay = today;
    var changed = false;
    depts().forEach(function (d) {
      var mem = deptMembers(d.id).filter(function (p) { return !p.love; });
      var male = mem.filter(function (p) { return crewSex(p) === 'm'; });
      var fem = mem.filter(function (p) { return crewSex(p) === 'f'; });
      if (!male.length || !fem.length) return;
      var seed = 0, s = String(d.id + today + male[0].name + fem[0].name);
      for (var i = 0; i < s.length; i++) seed = (seed * 31 + s.charCodeAt(i)) % 100000;
      if (seed % 100 >= 12) return;                    /* 하루 약 12% */
      var a = male[seed % male.length], b = fem[seed % fem.length];
      if (!a || !b || a.id === b.id) return;
      if (personLoyal(a) < 65 || personLoyal(b) < 65) return;
      a.love = b.id; b.love = a.id;
      setPersonLoyal(a, 3); setPersonLoyal(b, 3);
      changed = true;
      hqToast('💘 사내 연인 탄생 — ' + personName(a) + ' ♥ ' + personName(b) + ' (' + d.nm + ') · 커플 시너지 충성+5%·수익+2%', 'ok');
      if (typeof liveInsertRow === 'function') {
        liveInsertRow('[💘 사내 연인] ' + personName(a) + ' ♥ ' + personName(b) + ' — ' + d.nm + '에서 인연이 이어졌습니다.', 'general', lbName());
      }
    });
    if (changed) { shopSave(); try { paintOfficeTeam(); } catch (e) {} }
    else shopSave();
  }
  /* 성별 — 연인 조합 판정용 (직종별 고정) */
    var CREW_SEX;
  function crewSex(p) { return CREW_SEX[(p && p.role) || ''] || 'f'; }
  function coupleNames(p) { var q = coupleOf(p); return q ? personName(q) : ''; }

  /* ── ✅ 공통 확인 창 — 모든 구매·실행 전 1회 ─────────────────────── */
    var cfCb;
  function ckConfirm(msg, onOk, opt) {
    var m = document.getElementById('confirmModal');
    var body = document.getElementById('cfMsg');
    var ok = document.getElementById('cfOk');
    if (!m || !body || !ok) { if (window.confirm(String(msg).replace(/<[^>]+>/g, ''))) onOk(); return; }
    body.innerHTML = msg;
    ok.className = 'go' + (opt && opt.warn ? ' warn' : '');
    ok.textContent = (opt && opt.ok) || '확인';
    cfCb = onOk;
    m.classList.add('open');
    m.setAttribute('aria-hidden', 'false');
    try { ok.focus(); } catch (e) {}
  }
  function closeConfirm(run) {
    var m = document.getElementById('confirmModal');
    if (m) { m.classList.remove('open'); m.setAttribute('aria-hidden', 'true'); }
    var cb = cfCb; cfCb = null;
    if (run && cb) { try { cb(); } catch (e) { try { console.error(e); } catch (_) {} } }
  }

  /* ── 📗 경험치 책 3종 — 내 캐릭터 / AI 팀원 1명 선택 적립 ──────────── */
    var XPBOOKS;
  function xpBookInfo(k) { for (var i = 0; i < XPBOOKS.length; i++) if (XPBOOKS[i].k === k) return XPBOOKS[i]; return null; }
    var xpPick;
  /* ── 📦 서적 보관함 (2026-12-01 회장님 지시 #33137·#33149) ──────────────────
     · 구매한 경험치 책은 바로 적립하지 않고 **보관함(SHOP.bookBag)**에 쌓인다.
     · 상점·게스트룸의 📦 서적 보관함에서 [사용하기]를 누르면 내 캐릭터 / AI 팀원을 골라
       추가 비용 0원으로 꺼내 쓴다. */
  function bookBag() {
    if (!SHOP.bookBag || typeof SHOP.bookBag !== 'object') SHOP.bookBag = {};
    return SHOP.bookBag;
  }
  function bagCount(k) { return Math.max(0, hqNum(bookBag()[k]) || 0); }
  function bagAdd(k, n) {
    var bag = bookBag();
    bag[k] = Math.max(0, (hqNum(bag[k]) || 0) + (n == null ? 1 : n));
    try { shopSave(); } catch (e) {}
    return bag[k];
  }
  function bagTotal() {
    var bag = bookBag(), t = 0;
    Object.keys(bag).forEach(function (k) { t += Math.max(0, hqNum(bag[k]) || 0); });
    return t;
  }
  function openXpBook(k) {
    var b = xpBookInfo(k);
    if (!b) return;
    var bal = shopBalance(), price = adminMode() ? 0 : b.price;
    if (price > bal + 1e-9) { hqToast('잔액이 부족합니다 — ' + b.nm + ' ' + hqGold(price) + ' · 보유 ' + hqGold(bal), 'warn'); return; }
    ckConfirm(b.em + ' <b>' + b.nm + '</b>' + josa(b.nm) + ' <b>' + hqGold(price) + '</b>에 구매하시겠습니까?<br>'
      + '구매하면 <b>📦 서적 보관함</b>에 들어갑니다 — 원할 때 꺼내 <b>내 캐릭터 또는 AI 팀원 1명</b>에게 적립하세요.',
      function () {
        SHOP.spent = Math.round((hqNum(SHOP.spent) + price) * 100) / 100;
        var n = bagAdd(k, 1);
        try { paintShop(); paintItems(); paintGrRoom(); } catch (e) {}
        hqToast('📦 ' + b.em + ' ' + b.nm + josa(b.nm) + ' 서적 보관함에 넣었습니다 (보유 ' + n + '권) — 📦 보관함에서 사용하기', 'ok');
      }, { ok: '구매 · 보관함에 넣기' });
  }
  /* 보관함에서 꺼내 쓰기 — 추가 비용 0원 */
  function useBagBook(k) {
    var b = xpBookInfo(k);
    if (!b) return;
    if (bagCount(k) <= 0) { hqToast('📦 보관함에 ' + b.nm + '이(가) 없습니다', 'warn'); return; }
    xpPick = { k: b.k, em: b.em, nm: b.nm, xp: b.xp, price: 0, bag: true };
    paintXpTargets();
    openRoomEl2('xpModal');
  }
  function openRoomEl2(id) {
    var m = document.getElementById(id);
    if (!m) return;
    m.classList.add('open'); m.setAttribute('aria-hidden', 'false');
    var s = m.querySelector('.hq-body'); if (s) s.scrollTop = 0;
  }
  function closeXpModal() {
    var m = document.getElementById('xpModal');
    if (m) { m.classList.remove('open'); m.setAttribute('aria-hidden', 'true'); }
  }
  function paintXpTargets() {
    var host = document.getElementById('xpTargets');
    if (!host || !xpPick) return;
    var sub = document.getElementById('xpSub');
    if (sub) sub.textContent = (xpPick.bag ? '📦 보관함에서 꺼내 쓰기 · ' : '') + xpPick.em + ' ' + xpPick.nm
      + ' · +' + xpPick.xp.toLocaleString('en-US') + ' XP' + (xpPick.bag ? ' (추가 비용 0원)' : '');
    var me = myLvInfo();
    var html = '<button type="button" data-xp-to="me">👑 내 캐릭터 · Lv.' + me.lv + ' → '
      + 'Lv.' + lvOf(myXp() + xpPick.xp, 'me') + ' (+' + xpPick.xp + ' XP)</button>';
    html += crewPeople().map(function (p) {
      var li = lvInfo(pXp(p) + xpPick.xp, 'ai');
      return '<button type="button" data-xp-to="' + p.id + '">👤 ' + esc(personName(p)) + ' · ' + esc((crewInfo(p.role) || {}).nm || '')
        + ' Lv.' + personLv(p) + ' → Lv.' + li.lv + ' (+' + xpPick.xp + ' XP)</button>';
    }).join('');
    host.innerHTML = html;
  }
  function xpApplyTo(id) {
    var b = xpPick;
    if (!b) return;
    if (b.bag) {
      /* 📦 보관함에서 꺼내 쓰기 — 추가 비용 0원, 보유 권수만 차감 */
      if (bagCount(b.k) <= 0) { hqToast('📦 보관함에 ' + b.nm + '이(가) 없습니다', 'warn'); return; }
    }
    var price = b.bag ? 0 : (adminMode() ? 0 : b.price);
    if (!b.bag && price > shopBalance() + 1e-9) { hqToast('잔액이 부족합니다', 'warn'); return; }
    SHOP.spent = Math.round((hqNum(SHOP.spent) + price) * 100) / 100;
    if (b.bag) bagAdd(b.k, -1);
    if (id === 'me') {
      var before = lvOf(myXp(), 'me');
      SHOP.myXpBonus = hqNum(SHOP.myXpBonus) + b.xp;
      var after = lvOf(myXp(), 'me');
      shopSave();
      hqToast('📗 ' + b.nm + ' 적립 — 내 캐릭터 +' + b.xp + ' XP (Lv.' + before + ' → Lv.' + after + ')'
        + (after > before ? ' 🎉 레벨업! 보너스 +' + Math.round(myLvInfo().bonus * 100) + '%' : ''), 'ok');
    } else {
      var p = personById(id);
      if (!p) return;
      var b0 = personLv(p);
      p.xp = hqNum(p.xp) + b.xp;
      p.lv = lvOf(pXp(p), 'ai');
      shopSave();
      hqToast('📗 ' + b.nm + ' 적립 — ' + personName(p) + ' +' + b.xp + ' XP (Lv.' + b0 + ' → Lv.' + p.lv + ')'
        + (p.lv > b0 ? ' 🎉 레벨업! 보너스 +' + Math.round(aiLvBonus(p) * 100) + '%' : ''), 'ok');
    }
    xpPick = null;
    closeXpModal();
    try { paintShop(); paintOfficeTeam(); paintCrew(); lbPush(true); } catch (e) {}
  }

  /* ── 🎭 보조 캐릭터 슬롯 (2026-11-29 회장님 지시) ──────────────────────────
     · 메인(박지훈 회장)은 절대 건드리지 않는다 — 슬롯마다 지갑 키가 따로다.
       메인 'ckq.hq.wallet.v1' · 보조 'ckq.hq.wallet.v1.<id>'
     · 이름이 다르므로 hq_wallets 도 각자 자기 행으로 올라간다(순위표에 별개 인물).
     · 전환은 저장 후 새로고침 1회 — 화면·전역 상태가 깨끗하게 다시 계산된다. */
    var SLOT_KEY, SLOTS_KEY;
  function curSlot() { try { return localStorage.getItem(SLOT_KEY) || 'main'; } catch (e) { return 'main'; } }
  function walletKeyOf(slot) { return (!slot || slot === 'main') ? HQB_KEY : (HQB_KEY + '.' + slot); }
  function slotList() {
    try { var a = JSON.parse(localStorage.getItem(SLOTS_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function slotSaveList(a) { try { localStorage.setItem(SLOTS_KEY, JSON.stringify(a)); } catch (e) {} }
  function slotSwitch(id) {
    try { shopSave(); } catch (e) {}
    /* ⑧ 캐릭터가 바뀌면 관리자 인증·모드도 함께 초기화 — 보조는 항상 사원·10,000 G 일반 게스트로 시작 */
    try { ADM_ON_MEM = false; ADM_OK_MEM = false; } catch (e) {}
    try { localStorage.removeItem(ADMIN_MODE_KEY); localStorage.removeItem(ADM_OK_KEY); } catch (e) {}
    try { localStorage.setItem(SLOT_KEY, id || 'main'); } catch (e) {}
    /* 저장이 확실히 끝난 뒤 새로고침 — 즉시 reload 하면 저장이 유실되는 경우가 있었다(파일/모바일 웹뷰) */
    setTimeout(function () { try { location.reload(); } catch (e) {} }, 160);
  }
  function slotCreate(name) {
    if (!adminMode()) { hqToast('👑 관리자 모드 ON에서만 보조 캐릭터를 만들 수 있습니다', 'warn'); return; }
    /* 🪪 2026-12-02 회장님 지시 — 캐릭터 이름은 종류(메인·보조)를 가리지 않고 5자까지 */
    if (!hqAcceptPlayerText(name, document.getElementById('slotNameIn'))) return;
    var raw = (typeof hqNameTrim === 'function') ? hqNameTrim(name) : String(name || '').replace(/\s+/g, ' ').trim();
    if (typeof hqNameLong === 'function' && hqNameLong(raw)) {
      var el = document.getElementById('slotNameIn');
      if (el) { el.value = (typeof hqNameClean === 'function') ? hqNameClean(raw) : raw.slice(0, 5); try { el.focus(); } catch (e) {} }
      hqToast('🎭 ' + hqNameRuleText(), 'warn'); return;
    }
    var nm = (typeof hqNameClean === 'function') ? hqNameClean(raw) : raw.slice(0, 5);
    if (!nm) { hqToast('🎭 보조 캐릭터 이름을 적어 주세요', 'warn'); return; }
    if (nm === lbName()) { hqToast('메인 캐릭터와 같은 이름입니다 — 다른 이름을 써 주세요', 'warn'); return; }
    var id = 'c' + Date.now().toString(36);
    var a = slotList(); a.push({ id: id, name: nm, at: Date.now() }); slotSaveList(a);
    var w = { v: 1, granted: true, spent: 0, bonus: 0, prize: 0, pnlCut: 0, earn: 0,
      crew: [], crewNames: {}, people: [], owned: {}, accs: { none: 1 }, office: 'default',
      name: nm, at: new Date().toISOString() };
    try { localStorage.setItem(walletKeyOf(id), JSON.stringify(w)); } catch (e) {}
    slotSwitch(id);
  }
  function slotDelete(id) {
    if (!id || id === 'main') return;
    var gone = null;
    slotList().forEach(function (x) { if (x.id === id) gone = x; });
    if (!window.confirm('🎭 이 보조 캐릭터(지갑·회사·팀원)를 삭제할까요? 되돌릴 수 없습니다.')) return;
    slotSaveList(slotList().filter(function (x) { return x.id !== id; }));
    try { localStorage.removeItem(walletKeyOf(id)); } catch (e) {}
    /* 🧹 P1-6 (2026-11-29) — 지운 캐릭터가 순위표(hq_wallets)에 남지 않게 서버 행도 함께 삭제.
       · 실패하면 0으로 덮어써 최소한 순위·회사 방문에 뜨지 않게 한다. */
    try {
      var nm = gone && gone.name ? String(gone.name).slice(0, 14) : '';
      if (nm && typeof lbDelQuery === 'function') {
        lbDelQuery('?name=eq.' + encodeURIComponent(nm)).then(function (r) {
          if (r && r.ok) { try { lbLoad(); } catch (e) {} }
          else if (typeof lbPush !== 'function') { /* noop */ }
        }).catch(function () {});
      }
    } catch (e) {}
    if (curSlot() === id) slotSwitch('main');
    else { try { paintSlots(); } catch (e) {} hqToast('🎭 보조 캐릭터를 삭제했습니다', 'warn'); }
  }
  function paintSlots() {
    var host = document.querySelector('[data-slots]'), sec = document.querySelector('[data-slot-sec]');
    var on = adminMode(), subbed = curSlot() !== 'main';
    /* ⑧ 보조 캐릭터로 들어와 있으면 관리자 모드가 꺼져 있어도 이 영역은 보여 준다 — 메인 복귀 버튼이 필요하다 */
    if (sec) sec.hidden = !(on || subbed);
    if (!host) return;
    host.hidden = !(on || subbed);
    if (!(on || subbed)) { host.innerHTML = ''; return; }
    var cur = curSlot(), list = slotList();
    var rows = list.map(function (x) {
      var mine = x.id === cur;
      return '<span class="slot-r' + (mine ? ' on' : '') + '"><b>🎭 ' + esc(x.name) + '</b>'
        + (mine ? '<em>사용 중</em>' : '<button type="button" data-slot-sw="' + x.id + '">전환</button>')
        + '<button type="button" class="del" data-slot-del="' + x.id + '">삭제</button></span>';
    }).join('') || '<span class="slot-e">아직 보조 캐릭터가 없습니다 — 아래에서 추가하세요</span>';
    host.innerHTML = '<div class="slot-cur">현재 <b>' + (cur === 'main' ? '👑 메인 · ' : '🎭 보조 · ') + esc(lbName()) + '</b>'
      + (cur === 'main' ? ' <em>메인은 그대로 보존됩니다</em>' : '') + '</div>'
      + '<div class="slot-list">' + rows + '</div>'
      + (cur !== 'main' ? '<button type="button" class="slot-main" data-slot-sw="main">👑 메인 캐릭터로 복귀</button>' : '')
      + '<div class="slot-new"><input id="slotNameIn" maxlength="5" placeholder="보조 캐릭터 이름 (2~5자)" aria-label="보조 캐릭터 이름">'
      + '<button type="button" data-slot-new="1">🎭 추가</button></div>'
      + '<p class="slot-note">보조 캐릭터는 <b>항상 일반 게스트(사원 · 10,000 G)로 시작</b>하고, 관리자 모드와 완전히 분리됩니다. 지갑·회사·팀원은 따로 쌓이고, 👑 메인으로 돌아가면 회장 상태 그대로입니다.</p>';
  }
  function shopLoad() {
    try {
      var o = JSON.parse(localStorage.getItem(walletKeyOf(curSlot())) || 'null');
      if (o && typeof o === 'object') return o;
    } catch (e) { /* 저장소 차단 */ }
    return null;
  }
  function shopSave() {
    try {
      /* 2026-11-29 — 지갑에 내 이름을 함께 저장한다. 검색기(../)의 🏢 회의실 가상투자 탭이
         'ckq.hq.wallet.v1'.name 으로 이 사람을 바로 찾아 100% 자동 연결한다(이름 없으면 지문 대조). */
      try { SHOP.name = lbName(); } catch (e) {}
      /* 👥 저장 직전에 팀원 인물 모델을 보장 — 옛 지갑(crew 배열)이 남아 있으면 여기서 한 번 이관한다 */
      try {
        if (!Array.isArray(SHOP.people) && (SHOP.crew || []).length && typeof crewPeopleInit === 'function') crewPeopleInit();
      } catch (e2) { try { console.error('crewPeopleInit@save', e2 && (e2.stack || e2)); } catch (_) {} }
      localStorage.setItem(walletKeyOf(curSlot()), JSON.stringify(SHOP));
    } catch (e) { /* 무시 */ }
  }
  function shopFree() {
    var o = {};
    OUTFITS.forEach(function (l) { if (!l.price) o[l.k] = 1; });
    return o;
  }
  function shopFreeAcc() { return { none: 1 }; }
  function shopInit() {
    var o = shopLoad();
    if (o) {
      var free = shopFree();
      SHOP = o;                                  /* 저장된 상태를 그대로 복원(회사·사무실·팀원·배틀 포함) */
      /* 2026-11-29 — 의상·액세서리 분리 이관: 옛 한 벌(owned)을 의상+액세서리로 나눈다 */
      if (!SHOP.owned || typeof SHOP.owned !== 'object') SHOP.owned = {};
      if (!SHOP.accs || typeof SHOP.accs !== 'object') {
        SHOP.accs = shopFreeAcc();
        Object.keys(SHOP.owned).forEach(function (k) {
          var lg = LEGACY_LOOK[k];
          if (!lg) return;
          if (lg.fit) SHOP.owned[lg.fit] = 1;
          if (lg.acc && lg.acc !== 'none') SHOP.accs[lg.acc] = 1;
        });
        Object.keys(SHOP.owned).forEach(function (k) { if (!outfitOf(k)) delete SHOP.owned[k]; });
      }
      Object.keys(free).forEach(function (k) { SHOP.owned[k] = 1; });
      Object.keys(shopFreeAcc()).forEach(function (k) { SHOP.accs[k] = 1; });
      ['spent', 'bonus', 'prize', 'pnlCut', 'earn'].forEach(function (k) { SHOP[k] = hqNum(SHOP[k]); });
      /* 옛 지갑(일급·예금이자를 prize 에 섞어 쌓던 시절) → prize 는 운용손익만 남기고
         초과분은 현금성 수입(earn)으로 옮긴다. 이미 새 규칙이면 그대로 둔다. */
      if (!SHOP.earnMoved) {
        var legacy = 0;
        try { legacy = hqNum(SHOP.salarySum); } catch (e) { legacy = 0; }
        SHOP.earnMoved = 1;
        if (legacy > 0 && hqNum(SHOP.prize) >= legacy) {
          SHOP.prize = Math.round((hqNum(SHOP.prize) - legacy) * 100) / 100;
          SHOP.earn = Math.round((hqNum(SHOP.earn) + legacy) * 100) / 100;
        }
        if (SHOP.salarySum != null) delete SHOP.salarySum;
      }
      if (!Array.isArray(SHOP.crew)) SHOP.crew = [];
      ['quizLast', 'crewDay', 'at', 'company', 'office', 'cvDay', 'payDay', 'morningSeen'].forEach(function (k) {
        if (typeof SHOP[k] !== 'string') SHOP[k] = '';
      });
      if (!Array.isArray(SHOP.battles)) SHOP.battles = [];
      try { if (typeof crewPeopleInit === 'function') crewPeopleInit(); } catch (e) { try { console.error('crewPeopleInit', e && (e.stack || e)); } catch (_) {} }
      /* ── v5 이관: 교본 수량 · 보조템 · 부서 · XP ── */
      if (SHOP.booksOwn && typeof SHOP.booksOwn === 'object') {
        Object.keys(SHOP.booksOwn).forEach(function (k) {
          var v = SHOP.booksOwn[k];
          SHOP.booksOwn[k] = (v === true) ? 1 : Math.max(0, Math.round(hqNum(v)));
        });
      }
      if (!SHOP.items || typeof SHOP.items !== 'object') SHOP.items = {};
      if (!Array.isArray(SHOP.depts)) SHOP.depts = [];
      if (!Array.isArray(SHOP.people)) SHOP.people = [];
      SHOP.people.forEach(function (p) {
        p.xp = Math.max(hqNum(p.xp), Math.max(0, hqNum(p.pnl)));
        p.lv = lvOf(pXp(p), 'ai');
        if (!Array.isArray(p.items)) p.items = [];
        if (p.dept == null) p.dept = '';
        if (p.love == null) p.love = '';
      });
      /* 옛 1권=1명 규칙 위반(같은 교본을 여러 명이 장착)은 그대로 두고, 새 구매부터 수량을 센다 */
      return false;
    }
    SHOP = { v: 1, granted: true, spent: 0, bonus: 0, prize: 0, pnlCut: 0, crew: [], battles: [],
             owned: shopFree(), quizLast: '', crewDay: '', at: new Date().toISOString() };
    shopSave();
    return true;                     // 첫 입장 — 10,000 G 지급
  }

  /* (참고용 · 미사용) 검색기 모의투자 계좌의 누적 실현손익 — 회의실 지갑과는 완전히 분리되어 더 이상 합산하지 않는다 */
  function paperRealized() {
    var o = null;
    try { o = JSON.parse(localStorage.getItem(PAPER_KEY) || 'null'); } catch (e) { o = null; }
    if (!o || !o.fills || !o.fills.length) return 0;
    var hold = {}, realized = 0;
    var fs = o.fills.slice().sort(function (a, b) { return String(a && a.d) < String(b && b.d) ? -1 : 1; });
    for (var i = 0; i < fs.length; i++) {
      var f = fs[i] || {}, q = hqNum(f.qty), px = hqNum(f.px), fee = hqNum(f.fee);
      if (!(q > 0) || !(px > 0)) continue;
      var t = String(f.t || '');
      if (f.side === 'buy') {
        var h = hold[t] || { sh: 0, cost: 0 };
        var ns = h.sh + q;
        hold[t] = { sh: ns, cost: (h.sh * h.cost + q * px) / ns };
      } else {
        var h2 = hold[t];
        if (!h2 || !(h2.sh > 0)) continue;
        var use = Math.min(h2.sh, q);
        realized += (px - h2.cost) * use - fee;
        h2.sh -= use;
        if (h2.sh <= 1e-9) delete hold[t];
      }
    }
    return realized;
  }
  /* 총수익금(pnl) = 회의실 활동 수익(퀴즈 + 직급 일급 + AI 팀원 운용 + 배틀) − 초기화 차감 */
  function shopPnl() { return hqNum(SHOP.prize) - hqNum(SHOP.pnlCut); }
  /* 지갑 현금 — 🏦 은행(예금·대출)으로 옮긴 돈까지 반영한다.
     · floor(0) 는 '지금 쓸 수 있는 현금'에만 적용하고, 파산 판정에 쓰는 순자산은 floor 없이 계산한다. */
  function shopCashRaw() {
    var b = HQ_BASE + shopPnl() + hqNum(SHOP.earn) - hqNum(SHOP.spent) + hqNum(SHOP.bonus)
          + hqNum(SHOP.cashAdj) + bank().cash;
    return Math.round(b * 100) / 100;
  }
  function shopBalance() { return Math.max(0, shopCashRaw()); }
  /* ── 관리자 권한 — 회장 계정이거나 PIN 인증을 통과한 사람만 ──────────────
     · 외부 게스트가 이름/직함에 '회장'만 적어 관리자 기능(보너스·잔액 조정·서버 초기화)을
       쓰지 못하도록, 기본 회장 계정(박지훈)이 아니면 PIN 인증을 요구한다. */
  /* 🔒 2026-11-29 3차 ⑦ — 관리자 인증은 이 화면(탭) 메모리에만 남긴다.
     · localStorage 자동 유지 없음 → 새로고침·재진입 때마다 PIN 4자리를 다시 확인한다.
     · 관리자 모드를 OFF로 내리면 즉시 잠근다(ADM_OK_MEM=false). */
    var ADM_OK_KEY;      /* 옛 키 — 더 이상 읽지 않고 시작할 때 지운다 */
    var ADM_OK_MEM;
  /* 🏛️ 2026-11-30 회장님 지시 — "회장은 모든 거 다 열어줘"
     · 회장(개발자) 본인 브라우저는 관리자 모드처럼 모든 잠금·가격·등급 상한을 통과한다.
     · 관리자 버튼으로 OFF 를 누르면 이 탭에서만 프리패스를 끈다(다음 방문 때 다시 열린다).
     · 보조 캐릭터 슬롯은 adminMode 의 슬롯 검사에서 막히므로 일반 게스트와 똑같다. */
    var ADM_CHAIR_OFF;
  
  function adminVerified() { return !!ADM_OK_MEM; }
  function setAdminVerified() { ADM_OK_MEM = true; markAdmKnown(); }   /* PIN 통과 = 이 기기는 '관리자인 줄 아는 기기' */
  function clearAdminVerified() { ADM_OK_MEM = false; }
  /* ── 👑 관리자 모드 — 헤더·상점 토글로 ON/OFF · PIN(4자리) 1회 인증 유지 ─────
     · ON  : 지갑 수정(+1,000 G · 임의 잔액 · 리셋) · 창업/사무실/정원/팀원/교본 무제한 · 서버 초기화(🗑️)
     · OFF : 일반 사용자와 똑같은 모든 제한·규칙이 그대로 적용된다. */
    var ADMIN_MODE_KEY;   /* 옛 키 — 자동 유지 금지(시작할 때 지운다) */
  /* 🔑 관리자 인증 이력 — 이 기기에서 한 번이라도 PIN 을 통과했거나 회장 지갑으로 확인됐다면 '1'.
     관리자 모드를 꺼도 지우지 않는다: OFF 일 때도 상단 👑 버튼이 남아 다시 ON 할 수 있게(2026-11-30 #29958). */
    var ADM_KNOWN_KEY;
  function admKnownDevice() {
    try { return localStorage.getItem(ADM_KNOWN_KEY) === '1'; } catch (e) { return false; }
  }
  function markAdmKnown() { try { localStorage.setItem(ADM_KNOWN_KEY, '1'); } catch (e) {} }
    var ADM_ON_MEM;
  
  function adminMode() {
    /* ⑧ 보조 캐릭터는 관리자 모드와 완전히 분리 — 항상 일반 게스트(사원) 규칙으로 시작한다 */
    if (typeof curSlot === 'function' && curSlot() !== 'main') return false;
    if (ADM_ON_MEM) return true;
    return chairPass();
  }
  /* 🏛️ 회장(개발자) 본인 브라우저인가 — 메인 슬롯 + (PIN 인증 · 회장 지갑 · 이름 '박지훈') */
  function chairPass() {
    if (ADM_CHAIR_OFF) return false;
    try { if (typeof curSlot === 'function' && curSlot() !== 'main') return false; } catch (e) { return false; }
    try { if (adminVerified()) return true; } catch (e) {}
    try { if (looksLikeOwner()) return true; } catch (e) {}
    var saved = '';
    try { saved = localStorage.getItem('ckq.my.name') || ''; } catch (e) { saved = ''; }
    if (!isMeName(saved)) return false;
    try { return isMeName(lbName()); } catch (e) { return false; }
  }
  function paintAdminMode() {
    var on = adminMode();
    try { document.body.classList.toggle('adm-on', on); } catch (e) {}
    try { paintRoomThemePick(); } catch (e) {}
    /* 👑 관리자 인증 이력이 있는 기기 — OFF 여도 상단 👑 버튼을 숨기지 않는다(body.adm-known) */
    var known = false;
    try { known = !!on || admKnownDevice() || !!chairPass(); } catch (e2) { known = !!on; }
    if (known) markAdmKnown();
    try { document.body.classList.toggle('adm-known', known); } catch (e) {}
    /* 🔐 2026-12-01 회장님 확정(#32883) — 게스트룸의 '🔐 관리자 인증' 버튼은 없앴다.
       회장 진입은 상단 ChoKo QUANT 로고 **2연속 클릭(더블탭) → PIN** 하나로 통일한다.
       일반 지인 화면에는 👑·PIN 어떤 관리자 UI 도 보이지 않는다(CSS: body:not(.adm-known)). */
    Array.prototype.forEach.call(document.querySelectorAll('[data-adm-mode]'), function (b) {
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.classList.toggle('on', on);
      /* 2026-12-01 #33559 — 상단 👑 은 관리자 창을 여는 하나의 버튼이다(모드 토글은 창 안의 🔓 올오픈) */
      b.title = '👑 관리자 창 열기 — 인증된 회장 기기에서는 PIN 없이 바로 열립니다';
    });
    /* 헤더의 👑 관리자 버튼은 ON 이면 금빛 '👑 관리자 모드 ON' 배지가 된다 (PC·모바일 공통) */
    Array.prototype.forEach.call(document.querySelectorAll('[data-adm-lbl]'), function (el) {
      el.textContent = '관리자';   /* 왕관은 옆 아이콘이 그린다 — 겹치지 않게 */
    });
    /* ⑦ 왕관은 ON/OFF 어느 쪽이든 항상 선명히 보인다 (빈 노란 네모 금지) */
    Array.prototype.forEach.call(document.querySelectorAll('[data-adm-ico]'), function (el) {
      el.textContent = '👑';
      el.style.display = '';
    });
    try { document.body.setAttribute('data-adm', on ? 'on' : 'off'); } catch (e) {}
    Array.prototype.forEach.call(document.querySelectorAll('[data-adm-note]'), function (el) {
      el.textContent = on ? 'ON — 지갑·창업·사무실·팀원·교본·서버 초기화 전부 열림'
                          : 'OFF — 일반 사용자 규칙 적용 (PIN 인증 시 ON)';
    });
    /* 👑 PIN 인증으로 관리자 모드가 켜지면 '처음 3분' 모드도 즉시 해제된다(원래 화면 복귀) */
    try {
      document.body.classList.toggle('guest-first', !on);
      if (!document.body.classList.contains('guest-first')) {
        if (typeof window.__mroomUnbuild === 'function') window.__mroomUnbuild();
      } else if (typeof window.__mroomBuild === 'function') {
        window.__mroomBuild();
      }
    } catch (e) {}
    try { paintMyIdentity(); } catch (e) {}
    /* 👑 회장 기기 판정이 바뀌면 입력창 호칭도 곧바로 회장님 기준으로 다시 그린다(#32674) */
    try { paintComposerHint(); } catch (e) {}
    try { paintBsRecent(); } catch (e) {}
  }
  /* ── 🪪 내 정체성 표기 한 곳에서 맞추기 (D1 수정) ────────────────────────────
     이름·직함·이니셜을 사이드바·모바일 멤버·라이브 표시에 동시에 반영한다.
     '회장'은 회장 본인(chairPass)만, 게스트는 미창업 '사원' · 창업 후 '대표'. */
  function paintMyIdentity() {
    var role = (typeof hqRoleNow === 'function') ? hqRoleNow() : myRoleLabel();
    var nm = MY_NAME || '나';
    var mono = myInitial();
    var chair = false;
    try { chair = isChairUser(); } catch (e) {}
    MY_ROLE = role;
    try { if (PEOPLE && PEOPLE.me) { PEOPLE.me.name = nm; PEOPLE.me.mono = mono; PEOPLE.me.role = ''; } } catch (e) {}
    Array.prototype.forEach.call(document.querySelectorAll('[data-me-av]'), function (el) { el.textContent = mono; });
    Array.prototype.forEach.call(document.querySelectorAll('[data-me-nm]'), function (el) { el.textContent = nm; });
    Array.prototype.forEach.call(document.querySelectorAll('[data-me-rl]'), function (el) {
      el.textContent = chair ? (role + ' · 의장') : role;
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-me-st]'), function (el) {
      el.textContent = chair ? '의장 · 발언 대기' : '발언 대기';
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-me-mbar]'), function (el) {
      el.setAttribute('aria-label', nm + (role ? ' · ' + role : ''));
    });
    try { if (typeof LIVE !== 'undefined') LIVE.myRole = role; } catch (e) {}
  }
  function setAdminMode(on) {
    if (on && typeof curSlot === 'function' && curSlot() !== 'main') {
      hqToast('🎭 보조 캐릭터는 관리자 모드가 열리지 않습니다 — 👑 메인 캐릭터로 복귀하세요', 'warn');
      return;
    }
    /* 🪪 #31819 — 관리자 모드 ON(메인 캐릭터)이면 옛 테스트 이름을 회장 본인 이름으로 즉시 복구한다 */
    if (on) {
      try {
        var restored = (typeof restoreOwnerName === 'function') ? restoreOwnerName()
                      : (typeof window.restoreOwnerName === 'function' ? window.restoreOwnerName() : false);
        if (restored) { try { render(); } catch (e2) {} }
      } catch (e1) {}
    }
    ADM_ON_MEM = !!on;
    ADM_OK_MEM = !!on;                  /* OFF 면 즉시 잠금 */
    ADM_CHAIR_OFF = !on;                /* 🏛️ 회장 프리패스도 함께 ON/OFF (이 탭 한정) */
    try { localStorage.removeItem(ADMIN_MODE_KEY); localStorage.removeItem(ADM_OK_KEY); } catch (e) {}
    paintAdminMode();
    try { paintShop(); } catch (e) {}
    try { paintOfficeTeam(); } catch (e) {}
    try { render(); } catch (e) {}          /* 🛡️ 가린 글 원문 표시/숨김을 즉시 반영 */
    hqToast(on ? '👑 관리자 모드 ON — 지갑 수정·창업·사무실·정원·팀원·교본·서버 초기화가 전부 열렸습니다'
               : '👑 관리자 모드 OFF — 일반 사용자 규칙이 그대로 적용됩니다', on ? 'ok' : 'warn');
  }


  /* ══ 👨 남성용 · 👩 여성용 · 🤝 공용 — 아이템 성별 배지·필터 (2026-12-01 #35183·#35189·#35201) ══
     · **모든 의상·액세서리·세트를 전부 보여 주고** 성별 배지로 구분한다.
       배지는 그 아이템의 **대표 성별 컷**이다 — 의상 8종은 남녀 두 컷으로 렌더링되므로 구매·착용 제한은 없고,
       입어보기는 언제나 **그 캐릭터의 성별 컷**으로 보여 준다(성별 덮어쓰기 금지 #35064).
     · 정렬 = 보는 사람 성별 먼저(내 상점·내 옷장 = 내 캐릭터 · 남의 옷장 = 옷장 주인) → 🤝 공용 → 반대 성별.
     · 필터 = 🧾 전체(기본) · 👨 남성 · 👩 여성 · 🤝 공용 (탭·카드 그리드가 390px 에서도 한 줄로 정렬). */
  var SEX_FILTER = {};            /* { 'shop-buy-fit': 'all'|'m'|'f'|'u', 'ward-fit': … } */
  var SEX_BARS = {};              /* 키 → 탭 요소(다시 그릴 때 중복 생성 방지) */
  function itemSex(it) { var s = String((it && it.sex) || 'u'); return (s === 'm' || s === 'f') ? s : 'u'; }
  function sexWord(s) { return s === 'm' ? '남성 컷' : (s === 'f' ? '여성 컷' : '공용'); }
  function sexEm(s) { return s === 'm' ? '👨' : (s === 'f' ? '👩' : '🤝'); }
  function sexBaseKey(base) { return base === 'f' ? 'f' : 'm'; }
  function sexBadgeHTML(it, cls) {
    var s = itemSex(it);
    return '<span class="sex-badge ' + s + (cls ? ' ' + cls : '') + '" title="' + sexWord(s) + '" aria-label="' + sexWord(s) + '">'
      + sexEm(s) + '<i>' + sexWord(s) + '</i></span>';
  }
  function sexRank(it, base) {
    var s = itemSex(it), b = sexBaseKey(base);
    return s === b ? 0 : (s === 'u' ? 1 : 2);
  }
  function sexFilterList(list, key, base) {
    var k = String(SEX_FILTER[key] || 'all'), out = (list || []).slice();
    if (k === 'm' || k === 'f' || k === 'u') out = out.filter(function (it) { return itemSex(it) === k; });
    out.sort(function (a, b) {
      var ra = sexRank(a, base), rb = sexRank(b, base);
      if (ra !== rb) return ra - rb;
      var pa = hqNum(a && a.price), pb = hqNum(b && b.price);
      if (pa !== pb) return pa - pb;
      return String((a && (a.label || a.nm)) || '').localeCompare(String((b && (b.label || b.nm)) || ''));
    });
    return out;
  }
  /* 탭 한 줄 — 전체 · 👨 남성 · 👩 여성 · 🤝 공용 (칸 수는 전부 보여 준다) */
  function sexBarInnerHTML(key, base, list) {
    var k = String(SEX_FILTER[key] || 'all');
    var cnt = { all: (list || []).length, m: 0, f: 0, u: 0 };
    (list || []).forEach(function (it) { cnt[itemSex(it)]++; });
    var b = function (v, em, nm) {
      return '<button type="button" class="sex-tab' + (k === v ? ' on' : '') + '" data-sexfilter="' + key + ':' + v + '"'
        + (v !== 'all' && !cnt[v] ? ' disabled' : '') + ' aria-pressed="' + (k === v ? 'true' : 'false') + '">'
        + em + '<b>' + nm + '</b><i>' + cnt[v] + '</i></button>';
    };
    return '<span class="sex-bar-h">' + (sexBaseKey(base) === 'f' ? '👩 여성' : '👨 남성') + ' 기준 정렬</span>'
      + '<div class="sex-tabs" role="group" aria-label="성별 필터 — 전체 · 남성 · 여성 · 공용">'
      + b('all', '🧾', '전체') + b('m', '👨', '남성') + b('f', '👩', '여성') + b('u', '🤝', '공용') + '</div>';
  }
  function sexBarHTML(key, base, list) {
    return '<div class="sex-bar" data-sexbar="' + key + '">' + sexBarInnerHTML(key, base, list) + '</div>';
  }
  /* 그리드 바로 위에 탭을 붙인다(같은 탭을 다시 만들지 않는다) */
  function paintSexBar(grid, key, base, list) {
    if (!grid || !grid.parentNode) return;
    var bar = SEX_BARS[key];
    if (!bar || !bar.parentNode || bar.parentNode !== grid.parentNode || bar.nextElementSibling !== grid) {
      bar = document.createElement('div');
      bar.className = 'sex-bar';
      bar.setAttribute('data-sexbar', key);
      grid.parentNode.insertBefore(bar, grid);
      SEX_BARS[key] = bar;
    }
    /* 🗂️ 2026-12-01 전수 점검 — 성별 필터는 **그 그리드의 구역**에 산다.
       예전에는 bar 에 data-shop-pane 이 없어 탭을 바꿔도 필터 줄이 남아 있었다(회의실 탭에 패션 필터 3줄). */
    var pane = grid.getAttribute('data-shop-pane');
    if (pane) {
      if (bar.getAttribute('data-shop-pane') !== pane) bar.setAttribute('data-shop-pane', pane);
      if (bar.hidden !== !!grid.hidden) bar.hidden = !!grid.hidden;
    }
    var html = sexBarInnerHTML(key, base, list);
    if (bar.getAttribute('data-html') !== html) { bar.innerHTML = html; bar.setAttribute('data-html', html); }
  }

/* ── 이 구간의 실행문 — hq_boot.js 가 원본 순서대로 실행한다 ──────────────── */
(window.__HQ_BOOT = window.__HQ_BOOT || []).push(function () {
  mode = '3d';
  CK6_DOW = ['일', '월', '화', '수', '목', '금', '토'];
  sceneEl = document.getElementById('scene');
  stageEl = document.getElementById('stage3d');
  planeEl = document.getElementById('plane');
  seatsEl = document.getElementById('seats');
  holoLayer = document.getElementById('holoLayer');
  planeW = 0; planeH = 0;
  seatEls = {};
  guestSeats = [];
  cardBox = { w: 210, h: 86 };
  lastSig = {};
  faceBoxes = [];
  screenHidden = [];
  guests = [];
  guestSeq = 0;
  guestModel = { sex: 'm', fit: 'black', acc: 'none', face: '1' };
  meModel = { sex: 'm', fit: 'black', acc: 'none', face: '1' };
  customTarget = 'guest';
  meSeated = false;
  ME_KEY_LS = 'ckq-chairman-look';
(function loadChairman() {
    try {
      var j = JSON.parse(localStorage.getItem(ME_KEY_LS) || 'null');
      if (j && j.fit) {
        meModel = { sex: j.sex === 'f' ? 'f' : 'm', fit: j.fit, acc: j.acc || 'none', face: String(j.face || '1') };
        meSeated = true;
      }
    } catch (e) {}
  })();
  GUEST_TONE = '#B98CFF';
  GUEST_HOME_X = 53.9;
  GUEST_SLOTS = [
    { x:41.6, y:79.6, hx:41.6, hy:52.4 },
    { x:61.4, y:78.8, hx:61.4, hy:51.6 },
    { x:32.6, y:80.6, hx:32.6, hy:53.6 },
    { x:70.6, y:79.8, hx:70.6, hy:52.8 },
    { x:24.8, y:81.6, hx:24.8, hy:54.8 },
    { x:77.4, y:81.0, hx:77.4, hy:54.2 },
    { x:18.4, y:82.4, hx:18.4, hy:55.6 },
    { x:83.0, y:81.8, hx:83.0, hy:55.0 }
  ];
  GUEST_MAX = 50;
  GUEST_GREET = '반갑습니다! 초대해 주셔서 감사합니다 🙇 회의실 분위기 좋네요.';
  GUEST_LINES = [
    '잘 듣고 있습니다. 필요하시면 제 쪽 자료도 보내드릴게요.',
    '오, 그건 저도 궁금했던 부분입니다.',
    '화면 진짜 깔끔하네요. 우리 쪽에도 이런 게 있으면 좋겠습니다.',
    '다음엔 커피 한 잔 하면서 얘기하시죠 ☕',
    '확인했습니다. 제가 챙길 부분 있으면 말씀 주세요.',
    '와, 실시간으로 이렇게 돌아가는군요. 신기합니다.'
  ];
  OUTFITS = [
    { k: 'black',    em: '🕴️', label: '블랙 수트',        labelF: '블랙 수트',            price: 0,    cha: 1, sex: 'u' },
    { k: 'navy',     em: '👔', label: '네이비 수트',      labelF: '네이비 이브닝 수트',   price: 0,    cha: 1, sex: 'u' },
    { k: 'hood',     em: '🧢', label: '블랙 후드',        labelF: '블랙 후드',            price: 0,    cha: 0, sex: 'u' },
    { k: 'beige',    em: '🧥', label: '베이지 트렌치코트', labelF: '베이지 트렌치코트',   price: 360,  cha: 2, sex: 'u' },
    { k: 'tux',      em: '🎩', label: '블랙 턱시도',      labelF: '블랙 턱시도 수트',     price: 540, cha: 3, sex: 'm' },
    { k: 'burgundy', em: '🍷', label: '버건디 수트',      labelF: '버건디 이브닝 가운',   price: 680, cha: 3, sex: 'f' },
    { k: 'silver',   em: '🥈', label: '실버 쓰리피스',    labelF: '실버 이브닝 드레스',   price: 900, cha: 5, sex: 'f' },
    { k: 'gold',     em: '🥇', label: '골드 턱시도',      labelF: '골드 이브닝 가운',     price: 1100, cha: 6, sex: 'f' }
  ];
  ACCS = [
    { k: 'none',    em: '🚫', label: '액세서리 없음',      price: 0,    cha: 0, sex: 'u' },
    { k: 'glasses', em: '👓', label: '클래식 안경',        price: 140,  cha: 1, sex: 'u' },
    { k: 'sun',     em: '🕶️', label: '블랙 선글라스',      price: 140,  cha: 1, sex: 'u' },
    { k: 'goldrim', em: '👓', label: '금테 안경',          price: 230,  cha: 1, sex: 'u' },
    { k: 'headset', em: '🎧', label: '트레이더 헤드셋',    price: 360,  cha: 2, sex: 'u' },
    { k: 'aviator', em: '✈️', label: '에비에이터 선글라스', price: 400,  cha: 2, sex: 'u' },
    { k: 'tiara',   em: '💎', label: '실버 티아라',        price: 540, cha: 3, sex: 'f' },
    { k: 'crown',   em: '👑', label: '골드 황제 왕관',     price: 680, cha: 4, sex: 'u' }
  ];
  SETS = [
    { k: 'trench',  em: '🧥', label: '월가 트렌치 세트',    fit: 'beige', accs: ['sun'], sex: 'u',
      note: '베이지 트렌치코트 + 블랙 선글라스', price: 400, cha: 1 },
    { k: 'gala',    em: '🎩', label: '블랙타이 갈라 세트',  fit: 'tux',   accs: ['goldrim'], sex: 'm',
      note: '블랙 턱시도 + 금테 안경', price: 610, cha: 2 },
    { k: 'pilot',   em: '✈️', label: '탑건 파일럿 세트',    fit: 'navy',  accs: ['aviator'], sex: 'u',
      note: '네이비 수트 + 에비에이터 선글라스', price: 320, cha: 1 },
    { k: 'quant',   em: '📈', label: '퀀트 트레이더 세트',  fit: 'silver', accs: ['headset'], sex: 'f',
      note: '실버 쓰리피스 + 트레이더 헤드셋', price: 1000, cha: 2 },
    { k: 'noble',   em: '💎', label: '실버 노블 세트',      fit: 'silver', accs: ['tiara'], sex: 'f',
      note: '실버 이브닝 + 실버 티아라', price: 1150, cha: 3 },
    { k: 'emperor', em: '👑', label: '퀀트 황제 풀세트',    fit: 'gold',  accs: ['crown', 'headset'], sex: 'f',
      note: '골드 턱시도·이브닝 가운 + 골드 황제 왕관 + 헤드셋', price: 1700, cha: 4 }
  ];
  LEGACY_LOOK = {
    black:    { fit: 'black',    acc: 'none' },
    /* 2026-12-01 회장님 지시(#33049·#33067) — 기본 프리셋에는 액세서리를 기본 착용하지 않는다 */
    navy:     { fit: 'navy',     acc: 'none' },
    hood:     { fit: 'hood',     acc: 'none' },
    glasses:  { fit: 'black',    acc: 'none' },
    beige:    { fit: 'beige',    acc: 'none' },
    tux:      { fit: 'tux',      acc: 'none' },
    burgundy: { fit: 'burgundy', acc: 'none' },
    silver:   { fit: 'silver',   acc: 'none' },
    gold:     { fit: 'gold',     acc: 'none' },
    crown:    { fit: 'gold',     acc: 'none' }
  };
  GUEST_PHOTOS = {
    m: { black: 'gm-black', navy: 'gm-navy', hood: 'gm-hood', glasses: 'gm-glasses', beige: 'gm-beige',
         tux: 'gm-tux', burgundy: 'gm-burgundy', silver: 'gm-silver', gold: 'gm-gold', crown: 'gm-crown' },
    f: { black: 'gf-black', navy: 'gf-navy', hood: 'gf-hood', glasses: 'gf-glasses', beige: 'gf-beige',
         tux: 'gf-tux', burgundy: 'gf-burgundy', silver: 'gf-silver', gold: 'gf-gold', crown: 'gf-crown' }
  };
  FULL_BODY = {
    m: { black: 'FULL_M_BLACK', navy: 'FULL_M_NAVY', hood: 'FULL_M_HOOD', beige: 'FULL_M_TRENCH',
         tux: 'FULL_M_TUX', burgundy: 'FULL_M_BURGUNDY', silver: 'FULL_M_SILVER', gold: 'FULL_M_GOLD' },
    f: { black: 'FULL_F_BLACK', navy: 'FULL_F_NAVY', hood: 'FULL_F_HOOD', beige: 'FULL_F_TRENCH',
         tux: 'FULL_F_TUX', burgundy: 'FULL_F_GOWN', silver: 'FULL_F_SILVER', gold: 'FULL_F_GOLD' }
  };
  ACC_ART = {
    glasses: '<svg viewBox="0 0 100 26" aria-hidden="true"><g fill="rgba(180,220,255,.10)" stroke="#2A2E37" stroke-width="4">'
      + '<rect x="3" y="5" width="40" height="17" rx="8"/><rect x="57" y="5" width="40" height="17" rx="8"/>'
      + '<path d="M43 12h14" fill="none"/></g></svg>',
    goldrim: '<svg viewBox="0 0 100 26" aria-hidden="true"><g fill="rgba(200,230,255,.10)" stroke="#E8B44F" stroke-width="3.2">'
      + '<rect x="3" y="5" width="40" height="17" rx="8"/><rect x="57" y="5" width="40" height="17" rx="8"/>'
      + '<path d="M43 12h14" fill="none"/></g></svg>',
    sun: '<svg viewBox="0 0 100 26" aria-hidden="true"><g fill="#0B0E13" fill-opacity=".94" stroke="#05070a" stroke-width="3">'
      + '<rect x="3" y="5" width="41" height="17" rx="6"/><rect x="56" y="5" width="41" height="17" rx="6"/></g>'
      + '<path d="M44 12h12" stroke="#05070a" stroke-width="4"/></svg>',
    aviator: '<svg viewBox="0 0 100 30" aria-hidden="true"><g fill="#10151c" fill-opacity=".93" stroke="#C9A24A" stroke-width="2.6">'
      + '<path d="M4 8h40c2 10-4 18-20 18S2 18 4 8z"/><path d="M56 8h40c2 10-4 18-20 18S54 18 56 8z"/></g>'
      + '<path d="M44 12h12" stroke="#C9A24A" stroke-width="3"/></svg>',
    crown: '<svg viewBox="0 0 100 44" aria-hidden="true"><path d="M6 40 L10 8 L30 24 L50 4 L70 24 L90 8 L94 40 Z" '
      + 'fill="#E8B44F" stroke="#B8842F" stroke-width="2.2"/>'
      + '<circle cx="50" cy="15" r="4" fill="#FFF6DA"/><circle cx="24" cy="21" r="3" fill="#FFF6DA"/><circle cx="76" cy="21" r="3" fill="#FFF6DA"/></svg>',
    tiara: '<svg viewBox="0 0 100 34" aria-hidden="true"><path d="M8 30 L14 12 L30 22 L50 4 L70 22 L86 12 L92 30 Z" '
      + 'fill="none" stroke="#DCE8F6" stroke-width="3.4" stroke-linejoin="round"/>'
      + '<circle cx="50" cy="10" r="3.6" fill="#BEE6FF"/><circle cx="22" cy="19" r="2.4" fill="#BEE6FF"/><circle cx="78" cy="19" r="2.4" fill="#BEE6FF"/></svg>',
    headset: '<svg viewBox="0 0 100 60" aria-hidden="true"><path d="M16 42a34 34 0 0 1 68 0" fill="none" stroke="#8FDEFB" stroke-width="5"/>'
      + '<rect x="7" y="34" width="15" height="21" rx="7" fill="#12222F" stroke="#8FDEFB" stroke-width="3"/>'
      + '<rect x="78" y="34" width="15" height="21" rx="7" fill="#12222F" stroke="#8FDEFB" stroke-width="3"/>'
      + '<path d="M84 55c-8 6-18 6-26 2" fill="none" stroke="#8FDEFB" stroke-width="4" stroke-linecap="round"/>'
      + '<circle cx="56" cy="58" r="3.6" fill="#8FDEFB"/></svg>'
  };
  HEAD_POS = {
    /* 2026-12-01 회장님 지시(#33036) — 액세서리가 얼굴을 덮을 만큼 커서(선글라스가 VR 고글처럼)
       실제 눈·머리 크기에 맞춰 절반 이하로 줄였다. */
    m: { faceTop: '-0.1%', faceW: '53%', eyeTop: '8.6%', accW: '15%', crownTop: '2.2%', crownW: '14%', hsTop: '6.6%', hsW: '17%' },
    f: { faceTop: '-0.2%', faceW: '56%', eyeTop: '7.9%', accW: '14%', crownTop: '1.8%', crownW: '13%', hsTop: '6.0%', hsW: '16%' }
  };
  ACC_PHOTO = { crown: 'a_crown', tiara: 'a_tiara', glasses: 'a_glasses', goldrim: 'a_goldrim',
                    sun: 'a_sun', aviator: 'a_aviator', headset: 'a_headset' };
  WEAR_POS = {
    /* 2026-12-01 회장님 지시(#33036) — 얼굴 전체를 덮던 크기를 실제 눈·머리 크기로 축소
       2026-12-02 회장님 지적(#37528 계열) — 선글라스가 코 밑(콧수염 자리)으로 내려가 보였다.
       · 전신 실사(남 300×981 · 여 300×1113)의 눈 좌표를 픽셀로 다시 재서 [아랫변%]를 눈 높이로 올렸다.
         남 눈 중심 8.3~8.5% · 여 눈 중심 8.0~8.1% → [아랫변] = 눈중심 + 렌즈높이/2
         (제품컷 종횡비가 달라 렌즈 높이가 다르므로 안경마다 값을 따로 잡는다:
          glasses 1.7% · goldrim 1.95% · sun 2.0% · aviator 2.2%). */
    m: { crown: [15, 50.7, 3.0], tiara: [17, 50.7, 7.6], glasses: [26, 50.7, 9.62],
         goldrim: [27, 50.7, 9.81], sun: [27, 50.7, 9.77], aviator: [26, 50.7, 9.87],
         headset: [18, 52.0, 17.2] },
    f: { crown: [15, 48.0, 2.3], tiara: [16, 48.0, 7.4], glasses: [30, 48.0, 9.38],
         goldrim: [31, 48.0, 9.57], sun: [31, 48.0, 9.53], aviator: [30, 48.0, 9.64],
         headset: [17, 48.0, 17.2] }
  };                                                                                            /* 주: helmet 은 그대로 */
  FACE_PORTRAIT = { '4': 'CF_FRESH', '5': 'CF_QUANT', '6': 'CF_WAVE', '7': 'CF_SWING',
                        '8': 'CM_FRESH', '9': 'CM_DATA', '10': 'CM_RISK', '11': 'CM_MACRO' };
  HQ_RULES = {
    /* 대표(회사 설립)만 */
    founderOnly: ['office', 'crew', 'book', 'item', 'furn', 'sec', 'secItem', 'secUp',
                  'adv', 'advItem', 'ceo', 'car', 'equity', 'scout', 'company', 'room'],
    /* 사원도 가능 */
    staffOk: ['trade', 'guest', 'bank', 'insurance', 'outfit', 'acc', 'set', 'gift', 'xpbook', 'salary'],
    /* 사무실 등급별 상한 */
    crewCap: { default: 5, garage: 5, wall: 15, sky: 30, cyber: 50, salon: Infinity },
    advCap: { garage: 1, default: 1, wall: 1, sky: 2, cyber: 2, salon: 3 },
    specialMinOffice: 'sky',           /* 🔴 US 비서·US 고문 해금 사무실 = 7,000 G 오션뷰 스카이 라운지 (B·A·S·SS는 회사 설립만) */
    grade: { office: { garage: 0, default: 1, wall: 2, sky: 3, cyber: 4, salon: 5 } }
  };
try { window.HQ_RULES = HQ_RULES; window.hqCan = hqCan; } catch (e) {}
  HQB_KEY = 'ckq.hq.wallet.v1';
  PAPER_KEY = 'apex.paper.v1';
  HQ_BASE = 10000;
  SHOP = { granted: false, spent: 0, bonus: 0, prize: 0, pnlCut: 0, earn: 0,
               crew: [], crewDay: '', owned: {}, accs: {} };
  LV_TBL = {
    me: [0, 1500, 4500, 10000, 25000, 45000, 75000, 115000, 175000, 250000],
    ai: [0, 400, 1200, 2800, 6000, 10000, 16000, 24000, 35000, 50000]
  };
  LV_BONUS = {
    me: [0, 0.02, 0.04, 0.07, 0.10, 0.13, 0.16, 0.19, 0.22, 0.25],
    ai: [0, 0.04, 0.08, 0.13, 0.20, 0.24, 0.28, 0.32, 0.36, 0.40]
  };
  ME_LV_TITLE = ['새내기', '분석 사원', '주니어 트레이더', '트레이더', '시니어 트레이더',
                     '포트폴리오 매니저', '수석 PM', '펀드 매니저', 'CIO', '월가 레전드'];
  ITEMS = [
    { k: 'kb',      em: '⌨️', nm: '기계식 키보드',        price: 200,  kind: 'atk', profit: 4,   note: '수익 +4%' },
    { k: 'mouse',   em: '🖱️', nm: '초저지연 마우스',      price: 180,  kind: 'atk', profit: 4,   note: '수익 +4%' },
    { k: 'glass',   em: '👓', nm: '블루라이트 퀀트 안경',  price: 160,  kind: 'atk', profit: 3, note: '수익 +3%' },
    { k: 'cool',    em: '⚡', nm: '쿨링 패드',            price: 320,  kind: 'atk', profit: 6,   note: '수익 +6%' },
    { k: 'term',    em: '📡', nm: '블룸버그 단말기',       price: 540, kind: 'atk', profit: 9, note: '수익 +9%' },
    { k: 'dice',    em: '🍀', nm: '행운의 주사위',         price: 400,  kind: 'atk', profit: 7, note: '수익 +7%' },
    { k: 'cushion', em: '🪑', nm: '인체공학 메모리폼 방석', price: 170,  kind: 'def', guard: 12,  loyal: 8, note: '손실방어 12% · 충성 +8%' },
    { k: 'headset', em: '🎧', nm: '노이즈캔슬링 헤드셋',   price: 250,  kind: 'def', guard: 16,  loyal: 6, note: '손실방어 16% · 충성 +6%' },
    { k: 'watch',   em: '⌚', nm: '스마트워치',            price: 290,  kind: 'def', guard: 20, loyal: 4, note: '손실방어 20% · 충성 +4%' },
    { k: 'wrist',   em: '🌡️', nm: '발열 손목 팜레스트',    price: 145,  kind: 'def', guard: 10,  loyal: 6, note: '손실방어 10% · 충성 +6%' }
  ];
  CREW_BOOK_SLOTS = 3;
  CREW_ITEM_SLOTS = 3;
  EQUIP_MAX = CREW_BOOK_SLOTS + CREW_ITEM_SLOTS;
  DEPT_TENDS = { hot: '🔥 공격', bal: '⚖️ 균형', safe: '🛡️ 방어' };
  DEPT_LEADER_MIN = 5;
  CREW_SEX = {
    analyst: 'f', value: 'm', candle: 'm', scout: 'f', elliott: 'm', ichimoku: 'f',
    momentum: 'm', vcp: 'f', guard: 'm', macro: 'f', factor: 'f', pm: 'm',
    intern1: 'f', intern2: 'm', intern3: 'f'
  };
  cfCb = null;
  XPBOOKS = [
    { k: 'xp1', em: '📗', nm: '초급 퀀트 특강서',     xp: 200,  price: 160},
    { k: 'xp2', em: '📕', nm: '월가 실전 연수권',     xp: 600,  price: 430},
    { k: 'xp3', em: '📙', nm: '마스터클래스',         xp: 1500, price: 1000}
  ];
  xpPick = null;
  SLOT_KEY = 'ckq.hq.slot'; SLOTS_KEY = 'ckq.hq.slots';
  ADM_OK_KEY = 'ckq-admin-ok';
  ADM_OK_MEM = false;
  ADM_CHAIR_OFF = false;
try { localStorage.removeItem(ADM_OK_KEY); } catch (e) {}
  ADMIN_MODE_KEY = 'ckq-admin-mode';
  ADM_KNOWN_KEY = 'ckq.adm.known';
  ADM_ON_MEM = false;
try { localStorage.removeItem(ADMIN_MODE_KEY); } catch (e) {}
});

/* ══ 👑 2026-12-01 회장님 확정(#32845·#32883·#7301) — 회장 진입은 'ChoKo QUANT 로고 2연속 클릭' 하나 ══
   · 일반 지인 : 로고를 두 번 눌러도 PIN 창만 뜨고, 틀리면 아무 일도 없다(👑·관리자 UI 자체가 화면에 없다).
   · 새 PC/기기 : 로고 더블탭 → PIN 7301 → 이 기기를 회장 기기(ckq.adm.known=1)로 저장.
   · 다시 들어올 때도 PIN 을 한 번 더 묻는다(#7301 — '기기가 낯았든 아니든 PIN 창이 뜬다'가 회장님 확정). */
function devChairApply() {
  try { ADM_ON_MEM = true; } catch (e) {}
  try { markAdmKnown(); } catch (e) {}
  try { localStorage.setItem('ckq.my.name', '박지훈'); } catch (e) {}
  try { MY_NAME = '박지훈'; } catch (e) {}
  try { document.body.classList.remove('guest-first'); } catch (e) {}
  try { setAdminVerified(); } catch (e) {}
  try { if (typeof paintAdminMode === 'function') paintAdminMode(); } catch (e) {}
  /* PIN 통과 직후에는 아직 이름·권한 반영 전이라, 한 박자 뒤에 한 번 더 맞춘다(입력창 호칭 포함) */
  setTimeout(function () {
    try { if (typeof paintAdminMode === 'function') paintAdminMode(); } catch (e) {}
    try { if (typeof paintMyIdentity === 'function') paintMyIdentity(); } catch (e) {}
    try { if (typeof paintComposerHint === 'function') paintComposerHint(); } catch (e) {}
    try { if (typeof paintGrRoom === 'function') paintGrRoom(); } catch (e) {}
    try { if (typeof render === 'function') render(); } catch (e) {}
  }, 80);
  /* 입력창 호칭은 다른 재그리기(render·paintShop)가 늦게 덮을 수 있어 마지막에 한 번 더 못 박는다 */
  var pinHint = function () {
    try {
      /* 폭에 맞는 한 줄 안내 — 긴 문구를 다시 덮어써 두 줄로 잘리게 하지 않는다(#33706) */
      if (typeof paintComposerHint === 'function') { paintComposerHint(); }
      else {
        var el = document.getElementById('input');
        if (el) el.placeholder = (window.innerWidth <= 900) ? '회장님, 한마디 남겨보세요'
          : '회장님, 대회의실에 한마디 남겨보세요 (Enter 전송 · Shift+Enter 줄바꿈)';
      }
      var h = document.querySelector('.composer .hint span');
      if (h) h.textContent = '회장님 메시지에는 초코·고문·디자이너·QA가 실시간으로 답장합니다';
    } catch (e) {}
  };
  pinHint();
  setTimeout(pinHint, 80);
  setTimeout(pinHint, 600);
  try { if (typeof hqToast === 'function') hqToast('👑 회장님으로 입장했습니다', 'ok'); } catch (e) {}
}
function devChairEntry() {
  /* 👑 2026-12-01(#7301) — 로고 2연속 클릭의 정본 경로는 hq_admin_wallet.js `logoSecret()` 하나다.
     여기서는 '이미 인증한 기기'라도 PIN 을 건너뛰지 않는다(기기가 알려져 있어도 매번 PIN 확인 = 회장님 확정 규칙). */
  try {
    /* PIN 통과 시 pinSubmit() 이 이미 devChairApply() 를 부른다 — 여기서 또 부르면 토스트가 두 번 뜨다 */
    openPinModal(function () {}, '회장님 인증', '👑 회장으로 입장');
  } catch (e) {}
}
/* 🪄 2026-12-01(#7301) — 예전 devChairBind 는 [data-dev-logo] 더블탭(0.7초)을 캡처 단계에서 가로채
   관리자 ON 기기면 PIN 없이 바로 회장 모드로 들어갔다. 그래서 '로고 2번 눌러도 PIN 창이 안 뜨는' 증상이 났다.
   로고 진입로는 logoSecret() 하나로 통일했으므로 이 리스너는 없뱄다(중복 핸들러 = PIN 창 두 번·무단 통과). */

/* 🔄 2026-12-01 회장님 지시(#32973) — '내 테스트 초기화'
   회장 본인 브라우저의 **로컬 테스트 데이터만** 10,000 G · 사원 · 단칸방 첫 출발 상태로 되돌린다.
   · 유지: 회장 권한 adm-known(ckq.adm.known) · 내 이름(박지훈) · PIN 해시 → 다시 PIN 을 묻지 않는다.
   · 삭제: 이 브라우저의 게임 상태(지갑·사무실·회의실·차량·팀원·아이템·지분·의상·퀘스트·슬롯…)
   · 서버(hq_wallets·hq_messages)와 다른 사람 데이터는 절대 건드리지 않는다. */
function devTestReset() {
  var keep = {};
  var KEEP = ['ckq.adm.known', 'ckq.my.name', 'ckq-admin-pin-hash', 'ckq.my.name.skip'];
  KEEP.forEach(function (k) { try { keep[k] = localStorage.getItem(k); } catch (e) {} });
  try {
    var del = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (!k) continue;
      if (k.indexOf('ckq') !== 0 && k.indexOf('choko-hq') !== 0) continue;
      if (KEEP.indexOf(k) >= 0) continue;
      del.push(k);
    }
    del.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
  } catch (e) {}
  KEEP.forEach(function (k) { try { if (keep[k] != null) localStorage.setItem(k, keep[k]); } catch (e) {} });
  try { sessionStorage.clear(); } catch (e) {}
  try { location.reload(); } catch (e) {}
}
(function devResetBind() {
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-dev-reset]') : null;
    if (!b) return;
    e.preventDefault();
    var okDev = false;
    try { okDev = !!admKnownDevice(); } catch (e2) {}
    if (!okDev) return;                       /* 회장 기기에서만 동작 */
    /* 오조작 방지 — 4초 안에 한 번 더 눌러야 실행 */
    if (b.getAttribute('data-armed') !== '1') {
      b.setAttribute('data-armed', '1');
      b.textContent = '⚠️ 한 번 더 누르면 초기화';
      setTimeout(function () { b.removeAttribute('data-armed'); b.textContent = '🔄 내 테스트 초기화'; }, 4000);
      return;
    }
    b.removeAttribute('data-armed');
    b.textContent = '🔄 내 테스트 초기화';
    ckConfirm('🔄 <b>내 테스트 초기화</b><br>이 브라우저의 로컬 테스트 데이터만 10,000 G · 사원 · 단칸방 첫 출발 상태로 되돌립니다.<br>회장 권한은 그대로 유지되고, <b>서버 기록·다른 사람 데이터는 건드리지 않습니다.</b>',
      function () { devTestReset(); }, { ok: '🔄 초기화', warn: true });
  }, true);
})();
