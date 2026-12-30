/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — act1_toast_popups.js   (#86 act1_combat.js 안전 분리 1차)
 *  · 상단 1줄 토스트 배너(#a1Toast) — 단일 큐(동시 최대 1개 · 최대 5개 보관) · 골드 칩 바로 아래 배치 · 수령 팝업 중 중복 가로줄 차단
 *      RECEIVE_POP_IDS · receivePopupOpen · clearToasts · toastNext · placeToastHost · toast · A1.toast
 *  · 모던 수령(유품) 팝업 표시(#a1ItemPop) — 실사 GLB 아이콘 · 스탯 칩 · 확인 콜백(cb)
 *      showHeirloomPopup
 *  · 편지·기술서·성물·명령서·쪽지 팝업의 열기/닫기는 각 수령 로직(퀘스트·해금·저장)과 한 몸이라
 *    #86 1차에서는 act1_combat.js 에 유지 (2차 후보).
 *
 *  · classic script — act1_combat.js 보다 먼저 로드. window.Act1ToastPopups 로 노출.
 *  · act1_combat.js 가 create(D) 로 의존성을 주입(HEIRLOOM_GLB 는 후초기화 getter).
 *  · 기능·문구·타이밍(2200ms · 240ms) · CSS 클래스 변경 0 (원문 코드 순수 이동 · #86 1차).
 * ========================================================================== */
(function () {
  'use strict';
  if (window.Act1ToastPopups) return;

  var MODULE_ID = 'act1_toast_popups', MODULE_VERSION = '1.0.0';

  /* D — act1_combat.js 가 create(D) 로 주입하는 의존성 묶음.
   *   · 값/함수: 해당 시점에 이미 준비된 객체·함수 선언(호이스팅) 참조
   *   · getter: act1_combat.js 실행 후반에 초기화되는 기준표(EXT·WPS 등) — 항상 최신 값 조회
   *   · setter: 원본 클로저 변수에 대한 쓰기(TOUCH_UI · zoneTimer)를 원본 스코프로 되돌림 */
  function create(D) {
    /* ── 의존성 로컬 바인딩 (원본 act1_combat.js IIFE 클로저 변수와 1:1 동일 참조) ── */
    var A1 = D.A1, CFG = D.CFG, S = D.S, el = D.el, glbPath = D.glbPath;

    /* ────────── 이하: act1_combat.js 에서 이동한 원문 (기능·수치·문구·타이밍 변경 0) ────────── */
    /* ------------------------------------------------------ 토스트 — 2026-12-28 수령 팝업 단일 고지
     *  박지훈 님: "유물 얻고나서 뒤에 유물얻었습니다 하면서 가로줄 여러게 뜨던데" · "그거 촌스러워" · "유품 팝업하면 끝이지"
     *  · 1회 획득 = 모던 수령 팝업(#a1ItemPop · #a1RelicPop · #a1SkillBookPop · #a1LetterPop) 1회만.
     *  · 수령 팝업이 열리는 순간 이미 떠 있던 획득 잡음 토스트(촌장 대사·여신 강림 안내)는 회수하고,
     *    팝업이 떠 있는 동안 발생하는 레거시 토스트(유품 받음·퀘스트 완료·점화 해금·기본 공격 활성화 등)는
     *    팝업이 이미 같은 내용을 알리므로 띄우지 않는다 → 가로줄 중복 0건. */
    var RECEIVE_POP_IDS = ['a1ItemPop', 'a1RelicPop', 'a1SkillBookPop', 'a1LetterPop'];
    function receivePopupOpen() {
      for (var i = 0; i < RECEIVE_POP_IDS.length; i++) {
        var p = el(RECEIVE_POP_IDS[i]);
        if (p && !p.classList.contains('a1-hidden')) return true;
      }
      return false;
    }
    /* #88① 2026-12-29 — 화면 한가운데 2줄 대형 가로줄 제거 → 상단(골드 0 G 바로 아래) 얇은 1줄 소형 알림 배너.
     *  · 동시 최대 1개만 표시(새 토스트는 큐에 넣고 앞의 것이 사라진 뒤 순차 표시) · 캐릭터·여신 시야 가림 0 */
    var TOAST_Q = [], TOAST_CUR = null, toastLifeTimer = 0, toastOutTimer = 0, toastShowCount = 0;
    function clearToasts() {
      TOAST_Q.length = 0;
      clearTimeout(toastLifeTimer); clearTimeout(toastOutTimer);
      TOAST_CUR = null;
      var host = el('a1Toast');
      if (host) while (host.firstChild) host.removeChild(host.firstChild);
    }
    function toastNext() {
      var host = el('a1Toast'); if (!host) return;
      clearTimeout(toastLifeTimer); clearTimeout(toastOutTimer);
      TOAST_CUR = null;
      while (host.firstChild) host.removeChild(host.firstChild);
      if (!TOAST_Q.length) return;
      var html = TOAST_Q.shift();
      var d = document.createElement('div');
      d.className = 'a1-toast';
      d.innerHTML = html;   /* 미니멀 SVG 아이콘 + 한글 — OS 이모지 0 */
      host.appendChild(d);
      placeToastHost(host, d);
      TOAST_CUR = d; toastShowCount++;
      toastLifeTimer = setTimeout(function () {
        d.classList.add('is-out');
        toastOutTimer = setTimeout(function () {
          if (d.parentNode) d.parentNode.removeChild(d);
          if (TOAST_CUR === d) TOAST_CUR = null;
          toastNext();
        }, 240);
      }, 2200);
    }
    /* 토스트 기둥 높이 — 기본은 골드(0 G) 칩 바로 아래 · 지역 안내 배너(#a1Zone)가 떠 있는 동안에는 배너 아래로 내려 글자 겹침 0 */
    function placeToastHost(host, d) {
      if (!host) return;
      var gEl = document.querySelector('#a1HudV3 [data-hv3id="gold"]');
      var gb = gEl ? gEl.getBoundingClientRect() : null;
      var top = (gb && gb.height > 0) ? gb.bottom + 3 : 33;
      var zone = el('a1Zone');
      if (zone) {
        var op = 0; try { op = parseFloat(getComputedStyle(zone).opacity || '0') || 0; } catch (e) { op = 0; }
        if (op > 0.05) { var zr = zone.getBoundingClientRect(); if (zr.height > 0) top = Math.max(top, zr.bottom + 2); }
      }
      host.style.top = Math.round(top) + 'px';
      /* 2026-12-31 — 실기기 IMG_3649 "상단 글자 겹침": 토스트가 좌상단 가호 링·강아지 배지, [📷 2/3] 알약,
       *  퀘스트 스트립과 겹치거나 바짝 붙던 문제. 토스트의 실제 폭으로 가로 겹침을 판정해,
       *  겹치는 상단 HUD 요소의 바로 아래(최소 6px 여백)로 내려 앉힌다. */
      if (!d || !d.getBoundingClientRect || !document.querySelectorAll) return;
      var gap = 6;
      var obs = ['#a1HudV3 [data-hv3id="status"]', '#dkBadge', '#hv3Buff', '#a1CamToggle', '#a1HudV3 [data-hv3id="gold"]', '#a1MiniWrap', '#a1QuestToggle', '#a1Minimap'];
      for (var pass = 0; pass < 4; pass++) {
        var tr = d.getBoundingClientRect();
        if (!(tr.width > 1)) return;
        var moved = false;
        for (var i = 0; i < obs.length; i++) {
          var o = document.querySelector(obs[i]);
          if (!o) continue;
          if (o.classList && o.classList.contains('dk-hidden')) continue;
          var cs = null; try { cs = getComputedStyle(o); } catch (e1) { cs = null; }
          if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || (parseFloat(cs.opacity || '1') || 0) < 0.05)) continue;
          var r = o.getBoundingClientRect();
          if (!(r.width > 1 && r.height > 1)) continue;
          if (r.right <= tr.left - gap || r.left >= tr.right + gap) continue;   /* 가로로 비켜 있으면 무관 */
          if (r.bottom <= tr.top + 0.5 || r.top >= tr.bottom - 0.5) continue;   /* 이미 위/아래로 떨어져 있으면 무관 */
          top = Math.max(top, r.bottom + gap);
          host.style.top = Math.round(top) + 'px';
          moved = true;
        }
        if (!moved) break;
      }
    }
    function toast(html) {
      if (receivePopupOpen()) return;   /* 수령 팝업이 획득을 알리는 중 — 중복 가로줄 금지 */
      TOAST_Q.push(html);
      if (TOAST_Q.length > 5) TOAST_Q.splice(0, TOAST_Q.length - 5);
      if (!TOAST_CUR) toastNext();
    }
    A1.toast = toast;   /* #88① 다른 모듈(여관 소문·전직·공유 창고·마을 성장)도 같은 1줄 토스트 큐를 쓰게 단일 배출구 제공 */

    /* ------------------------------------------------------ 아이템 팝업(유품 수령) — 2026-12-27 모던 리뉴얼
     *  · 실사 GLB 아이콘 PNG(가방과 동일한 HEIRLOOM_GLB 매핑: 전사 장검 · 마법사 지팡이 · 도적 단검 · 궁수 활)를 중앙 스테이지에 크게 표시
     *  · 등급 배지(Lv 1 · 아버지의 유품) · 이름 · 핵심 스탯 칩(1단계 유품 · 공격력 +18)만 시선 흐름에 맞춰 정리
     *  · 수령/닫기/진행 콜백(cb) 흐름은 기존과 동일 */
    function showHeirloomPopup(cb) {
      var h = CFG.HEIRLOOM[S.classId][0];
      var g = D.HEIRLOOM_GLB[S.classId] || 'wpn-longsword';
      var iconSrc = glbPath(g) + '?v=1';
      var img = el('popIcon');
      if (img) { img.src = iconSrc; img.alt = ''; }
      var sheen = el('popSheen');
      if (sheen) { try { sheen.style.setProperty('--heir-mask', 'url("' + iconSrc + '")'); } catch (e) { /* noop */ } }
      el('popName').textContent = h.name;
      el('popTier').innerHTML = '<span class="a1-heir-chip a1-heir-chip--stage">1단계 유품</span><span class="a1-heir-sep" aria-hidden="true">·</span><span class="a1-heir-chip a1-heir-chip--stat">공격력 <b>+' + CFG.TIER_ATK[0] + '</b></span>';
      el('popDesc').textContent = h.desc;
      var pop = el('a1ItemPop');
      pop.classList.remove('a1-hidden');
      clearToasts();   /* 팝업이 열리면 남아 있던 토스트 가로줄은 즉시 회수 — 모던 팝업 1회만 */
      var ok = el('popOk');
      var handler = function () {
        ok.removeEventListener('click', handler);
        pop.classList.add('a1-hidden');
        cb();
      };
      ok.addEventListener('click', handler);
    }

    /* ── 반환 API — act1_combat.js 가 같은 이름의 별칭으로 받아 원래 호출부를 그대로 유지 ── */
    return { toast: toast, clearToasts: clearToasts, receivePopupOpen: receivePopupOpen, showHeirloomPopup: showHeirloomPopup };
  }

  window.Act1ToastPopups = { MODULE_ID: MODULE_ID, MODULE_VERSION: MODULE_VERSION, create: create };
})();
