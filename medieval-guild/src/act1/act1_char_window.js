/* ══════════════════════════════════════════════════════════════════════════════
 * act1_char_window.js — 《다크 솔트: 꺼져가는 등불의 순례》 1막 #74 캐릭터 창 v3
 * ──────────────────────────────────────────────────────────────────────────────
 * · 열기: 우상단 2번째 투구 메달리온(hud-helm.png) → act1.html onRank → Act1CharWindow.toggle()
 * · 구조(시안 downloads/character-window-v3-mockup.png 그대로 · 100% 한글):
 *     상단  캐릭터 이름 · 직업 · 레벨 + (우측 패널) 직위 · 칭호: [없음 ▾] 선택 팝업(해금 칭호 자유 선택 · 효과 미리보기 + [착용/해제])
 *     좌측  5칸  투구 · 갑옷 · 장갑 · 허리띠 · 장화   (실사 아이콘 PNG 우선)
 *     중앙  실제 게임 3D 캐릭터 360° 회전 프리뷰(장착 장비/무기 반영 · 드래그 회전 · 자동 회전) + 발밑 등불 슬롯 = 총 11칸
 *     우측  5칸  무기 · 보조/방패 · 목걸이 · 반지 1 · 반지 2
 *     스탯  추천 (직업별): 예) 전사 힘 · 체력 + 4대 기본 스탯(힘·민첩·체력·지능) [-]/[+] → 하단 7대 수치 실시간 초록색 미리보기
 *           → [확정] 영구 반영 / [취소] 원복
 *     하단  7대 전투 능력치 2열: 공격력 · 방어력 / 생명력 · 마나 / 치명타 확률·피해 / 공격 속도 / 회피
 * · 계산은 전부 단일 전투 공식(act1_combat_formula.js · Act1Wired.combatFormula)과 A1.charWindowData()/charWindowPreview()/
 *   charWindowApply() — 화면은 다시 계산하지 않는다. · act1_combat.js 는 bagOpen 과 같은 방식으로 charWinOpen 일 때 루프·입력을 잠근다.
 * · QA: window.Act1CharWindow (open · close · toggle · refresh · state · info · setYaw · setAutoRotate · pending)
 * ══════════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var THREE = window.THREE;
  var FOV = 26;
  var OVERLAY_ID = 'a1CharWin';
  var HERO_BOX_ID = 'cwHero';
  var STAT_KEYS = ['str', 'dex', 'int', 'vit'];
  var STAT_KO = { str: '힘', dex: '민첩', int: '지능', vit: '체력' };

  /* ── 골드 라인 아이콘 (OS 이모지 0 · currentColor) ── */
  var ICON = {
    str: '<path d="M7.4 8v8M4 9.6v4.8M16.6 8v8M20 9.6v4.8M7.4 12h9.2" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>',
    dex: '<circle cx="15.6" cy="4.4" r="2.1" fill="currentColor"/><path d="M13.6 8.4 9.6 10.8l-2.2 4.4M13 8.4l3.8 2.8 3.4.8M12.4 10.4l-1 4.6 3.2 3.4-1.2 3.4M11.6 15l-4.4 1.4-2.4 3.2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
    vit: '<path d="M12 20.6C6.4 16.7 3.2 13.7 3.2 9.8 3.2 6.8 5.4 4.7 8 4.7c1.6 0 3.1.8 4 2.1.9-1.3 2.4-2.1 4-2.1 2.6 0 4.8 2.1 4.8 5.1 0 3.9-3.2 6.9-8.8 10.8z" fill="currentColor"/>',
    int: '<circle cx="12" cy="12" r="7.6" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 6.2l1.6 4.2 4.2 1.6-4.2 1.6-1.6 4.2-1.6-4.2L6.2 12l4.2-1.6z" fill="currentColor"/>',
    atk: '<path d="M19.6 4.4 20.2 8l-9.7 9.7-2.7.7.7-2.7L18.2 6z" fill="currentColor"/><path d="M6.4 15.2l2.4 2.4M4 20l3.2-3.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    def: '<path d="M12 2.6 19 5v5.6c0 4.6-2.8 8-7 9.8-4.2-1.8-7-5.2-7-9.8V5z" fill="currentColor" stroke="#3a2410" stroke-width="1"/>',
    mp: '<path d="M12 3.1C12 3.1 6.5 9.4 6.5 13.6a5.5 5.5 0 0 0 11 0C17.5 9.4 12 3.1 12 3.1z" fill="currentColor"/>',
    crit: '<path d="M12 2.3l2.3 6.1 6.3.5-4.9 4 1.6 6.2L12 15.7 6.7 19.1 8.3 12.9l-4.9-4 6.3-.5z" fill="currentColor"/>',
    aspd: '<path d="M13.6 2.1 5.4 13.6h5.2l-1.2 8.3 8.5-11.8h-5.3z" fill="currentColor"/>',
    dodge: '<path d="M3.4 9.4h10.7a2.8 2.8 0 1 0-2.7-3.7M3.4 13h15.1a2.8 2.8 0 1 1-2.7 3.7M3.4 16.6h6.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'
  };

  function ico(name) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (ICON[name] || '') + '</svg>';
  }
  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function $(id) { return document.getElementById(id); }

  /* ── UI 상태 ── */
  var UI = {
    open: false, pending: { str: 0, dex: 0, int: 0, vit: 0 }, titlePopOpen: false,
    data: null, notice: '', noticeWarn: false, noticeAt: 0, equipSig: '', titleSeq: 0
  };
  var overlay = null;
  var els = {};

  /* ══════════════════════════════════════════════════════════════════════════
   * DOM 생성 (1회)
   * ══════════════════════════════════════════════════════════════════════════ */
  function buildDom() {
    if (overlay) return;
    overlay = document.createElement('div');
    overlay.id = OVERLAY_ID;
    overlay.className = 'a1-hidden';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', '캐릭터');
    overlay.innerHTML =
      '<div class="cw-frame">' +
        '<div class="cw-sheet">' +
          '<span class="cw-corner tl" aria-hidden="true"></span><span class="cw-corner tr" aria-hidden="true"></span>' +
          '<span class="cw-corner bl" aria-hidden="true"></span><span class="cw-corner br" aria-hidden="true"></span>' +
          '<header class="cw-head">' +
            '<span class="cw-orn cw-orn-l" aria-hidden="true"></span>' +
            '<h2 class="cw-title">캐릭터</h2>' +
            '<span class="cw-orn cw-orn-r" aria-hidden="true"></span>' +
            '<button type="button" class="cw-x" id="cwClose" aria-label="캐릭터 창 닫기">✕</button>' +
          '</header>' +
          '<div class="cw-body">' +
            '<section class="cw-left" aria-label="장비와 3D 미리보기">' +
              '<div class="cw-id">' +
                '<span class="cw-id-name" id="cwName">아셀</span>' +
                '<span class="cw-id-sep" aria-hidden="true"></span>' +
                '<span class="cw-id-cls" id="cwClass">전사</span>' +
                '<span class="cw-id-lv" id="cwLevel">Lv.1</span>' +
              '</div>' +
              '<div class="cw-stage">' +
                '<div class="cw-slotcol cw-col-l" id="cwColL" aria-label="방어구 슬롯"></div>' +
                '<div class="cw-herowrap">' +
                  '<div class="cw-aura" aria-hidden="true"><span class="cw-beam"></span><span class="cw-pedestal"></span></div>' +
                  '<div class="cw-hero" id="cwHero"><div class="cw-hero-msg">3D 주인공 불러오는 중…</div></div>' +
                  '<div class="cw-360" aria-hidden="true"><span>360°</span><em>드래그 회전</em></div>' +
                  '<div class="cw-slot cw-slot--relic" id="cwSlotRelic" data-slot="relic" role="img"></div>' +
                '</div>' +
                '<div class="cw-slotcol cw-col-r" id="cwColR" aria-label="무기와 장신구 슬롯"></div>' +
              '</div>' +
            '</section>' +
            '<section class="cw-right" aria-label="능력치와 칭호">' +
              '<div class="cw-rankrow">' +
                '<div class="cw-rank"><span>직위:</span><b id="cwRank">고향의 청년</b></div>' +
                '<button type="button" class="cw-titlebtn" id="cwTitleBtn" aria-haspopup="dialog" aria-expanded="false"><span>칭호:</span><b id="cwTitleName">없음</b><i aria-hidden="true">▾</i></button>' +
              '</div>' +
              '<div class="cw-titlepop a1-hidden" id="cwTitlePop" role="dialog" aria-label="칭호 선택">' +
                '<div class="cw-tp-head"><b>칭호 선택</b><span id="cwTitleCount">해금 0 / 8</span><button type="button" id="cwTitlePopClose" aria-label="칭호 선택 닫기">✕</button></div>' +
                '<div class="cw-tp-list" id="cwTitleList"></div>' +
              '</div>' +
              '<div class="cw-sec">기본 능력치</div>' +
              '<div class="cw-statlist" id="cwStatList"></div>' +
              '<div class="cw-points" id="cwPoints">잔여 포인트: <b id="cwUnspent">0</b><em class="cw-pend" id="cwPend"></em></div>' +
              '<div class="cw-reco" id="cwReco">추천 (전사): 힘 · 체력</div>' +
              '<div class="cw-actions">' +
                '<button type="button" class="cw-btn cw-btn--ok" id="cwConfirm" disabled>확정</button>' +
                '<button type="button" class="cw-btn cw-btn--no" id="cwCancel" disabled>취소</button>' +
              '</div>' +
              '<div class="cw-notice" id="cwNotice" role="status" aria-live="polite"></div>' +
              '<div class="cw-sec">전투 능력치</div>' +
              '<div class="cw-derived" id="cwDerived"></div>' +
              '<div class="cw-foot" id="cwFoot">확정 전까지 실제 능력치에 반영되지 않습니다 · 레벨업마다 +3점</div>' +
            '</section>' +
          '</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(overlay);

    els = {
      close: $('cwClose'), name: $('cwName'), cls: $('cwClass'), lv: $('cwLevel'),
      colL: $('cwColL'), colR: $('cwColR'), relic: $('cwSlotRelic'), hero: $('cwHero'),
      rank: $('cwRank'), titleBtn: $('cwTitleBtn'), titleName: $('cwTitleName'), titlePop: $('cwTitlePop'), titleCount: $('cwTitleCount'), titleList: $('cwTitleList'), titlePopClose: $('cwTitlePopClose'),
      statList: $('cwStatList'), points: $('cwPoints'), unspent: $('cwUnspent'), pend: $('cwPend'), reco: $('cwReco'),
      confirm: $('cwConfirm'), cancel: $('cwCancel'), notice: $('cwNotice'), derived: $('cwDerived'), foot: $('cwFoot')
    };

    els.close.addEventListener('click', function (e) { if (e) e.stopPropagation(); close(); });
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) close();
    });
    els.titleBtn.addEventListener('click', function (e) {
      if (e) e.stopPropagation();
      setTitlePop(!UI.titlePopOpen);
    });
    els.titlePopClose.addEventListener('click', function (e) { if (e) e.stopPropagation(); setTitlePop(false); });
    els.titleList.addEventListener('click', function (e) {
      var btn = (e.target && e.target.closest) ? e.target.closest('.cw-tp-btn') : null;
      if (!btn || btn.disabled) return;
      e.stopPropagation();
      onTitleAction(btn.getAttribute('data-title') || '', btn.getAttribute('data-act') || 'equip');
    });
    els.statList.addEventListener('click', function (e) {
      var btn = (e.target && e.target.closest) ? e.target.closest('.cw-pm') : null;
      if (!btn || btn.disabled) return;
      onStatStep(btn.getAttribute('data-cw-stat'), btn.getAttribute('data-cw-dir'));
    });
    els.confirm.addEventListener('click', function () { confirmPending(); });
    els.cancel.addEventListener('click', function () { cancelPending(); });
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 렌더
   * ══════════════════════════════════════════════════════════════════════════ */
  function pendingTotal() {
    return Math.max(0, UI.pending.str) + Math.max(0, UI.pending.dex) + Math.max(0, UI.pending.int) + Math.max(0, UI.pending.vit);
  }
  function hasPending() {
    return UI.pending.str !== 0 || UI.pending.dex !== 0 || UI.pending.int !== 0 || UI.pending.vit !== 0;
  }
  function resetPending() { UI.pending = { str: 0, dex: 0, int: 0, vit: 0 }; }

  var LOCK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7a5 5 0 0 1 10 0v3h1.1a.9.9 0 0 1 .9.9v8.2a.9.9 0 0 1-.9.9H5.9a.9.9 0 0 1-.9-.9v-8.2a.9.9 0 0 1 .9-.9H7zm2 0h6V7a3 3 0 0 0-6 0v3z"/></svg>';
  function slotHtml(info) {
    if (!info) return '';
    var filled = !!info.filled;
    var locked = !filled && !!info.locked;
    var cls = 'cw-slot ' + (filled ? ('filled r-' + info.rarity) : (locked ? 'empty locked' : 'empty'));
    var aria = info.label + (filled ? (' · ' + info.name + ' · ' + info.rarityName) : (locked ? ' · 잠김 — ' + (info.lockReason || '') : ' · 빈 슬롯'));
    var icon = filled ? (info.iconHtml || '') : ('<span class="gico-svg">' + (info.emptyHtml || '') + '</span>' + (locked ? '<span class="cw-lock" aria-hidden="true">' + LOCK_SVG + '</span>' : ''));
    return '<div class="' + cls + '" data-slot="' + esc(info.id) + '" role="img" aria-label="' + esc(aria) + '" title="' + esc(aria) + '">' +
      '<span class="cw-plate"><span class="cw-plate-in">' + icon + '</span></span>' +
      '<span class="cw-lbl">' + esc(info.label) + (locked ? ' <b>· 잠김</b>' : '') + '</span>' +
    '</div>';
  }

  function renderSlots(data) {
    var l = '', r = '';
    (data.slotOrderL || []).forEach(function (k) { l += slotHtml(data.slots[k]); });
    (data.slotOrderR || []).forEach(function (k) { r += slotHtml(data.slots[k]); });
    els.colL.innerHTML = l;
    els.colR.innerHTML = r;
    var rl = data.relic || { filled: false, label: '등불', emptyHtml: '' };
    els.relic.className = 'cw-slot cw-slot--relic ' + (rl.filled ? ('filled r-' + (rl.rarity || 'mythic')) : 'empty');
    els.relic.setAttribute('aria-label', rl.filled ? ('등불 · ' + rl.name + ' · ' + (rl.stageName || '')) : '등불 · 빈 슬롯');
    els.relic.title = rl.filled ? (rl.name + (rl.stageName ? ' · ' + rl.stageName : '')) : '등불 — 아직 받지 못한 성물';
    els.relic.innerHTML = '<span class="cw-plate"><span class="cw-plate-in">' +
      (rl.filled ? (rl.iconHtml || '') : ('<span class="gico-svg">' + (rl.emptyHtml || '') + '</span>')) +
      '</span></span><span class="cw-lbl">등불</span>';
  }

  function renderIdentity(data) {
    els.name.textContent = data.name || '';
    els.cls.textContent = data.className || '';
    els.lv.textContent = 'Lv.' + (data.level || 1);
    els.rank.textContent = (data.rank && data.rank.rankNameKo) || '고향의 청년';
    els.titleName.textContent = data.equippedTitleName || '없음';
    els.titleBtn.setAttribute('aria-label', '칭호 선택 — 현재 ' + (data.equippedTitleName || '없음'));
    els.reco.innerHTML = '추천 (' + esc(data.className || '') + '): ' + esc((data.recommendation && data.recommendation.keys || []).map(function (k) { return STAT_KO[k] || k; }).join(' · '));
    els.reco.setAttribute('data-reco', (data.recommendation && data.recommendation.keys || []).join(','));
  }

  function renderStatRows(data) {
    var un = data.unspent || 0;
    var pTotal = pendingTotal();
    var reco = (data.recommendation && data.recommendation.keys) || [];
    var html = '';
    STAT_KEYS.forEach(function (k) {
      var cur = data.stats[k];
      var pend = UI.pending[k];
      var next = cur + pend;
      var canPlus = (pTotal < un) && (next < (data.statCap || 99));
      var canMinus = pend > 0;
      var desc = (data.statDescriptions && data.statDescriptions[k]) || '';
      html += '<div class="cw-statrow' + (reco.indexOf(k) !== -1 ? ' reco' : '') + '" data-stat="' + k + '" title="' + esc(desc) + '">' +
        '<span class="cw-sico" aria-hidden="true">' + ico(k) + '</span>' +
        '<span class="cw-sname">' + STAT_KO[k] + '</span>' +
        '<span class="cw-svalwrap"><b class="cw-sval" id="cwVal' + k.charAt(0).toUpperCase() + k.slice(1) + '">' + cur + '</b>' +
          (pend !== 0 ? '<span class="cw-snext' + (pend < 0 ? ' is-down' : '') + '">→ ' + next + '</span>' : '') + '</span>' +
        '<button type="button" class="cw-pm cw-pm--minus" data-cw-stat="' + k + '" data-cw-dir="minus" aria-label="' + STAT_KO[k] + ' 1점 되돌리기"' + (canMinus ? '' : ' disabled') + '>−</button>' +
        '<button type="button" class="cw-pm cw-pm--plus" data-cw-stat="' + k + '" data-cw-dir="plus" aria-label="' + STAT_KO[k] + '에 1점 분배"' + (canPlus ? '' : ' disabled') + '>+</button>' +
      '</div>';
    });
    els.statList.innerHTML = html;
    els.unspent.textContent = String(un - pTotal);
    els.pend.textContent = pTotal > 0 ? ('(−' + pTotal + '점 확정 대기)') : '';
    els.points.classList.toggle('has', un > 0);
    var pg = $('cwPend');
    if (pg) pg.style.color = pTotal > 0 ? '#7dffa0' : '';
    els.confirm.disabled = pTotal <= 0;
    els.cancel.disabled = !hasPending();
  }

  function fmtNum(v) { return String(Math.round(v * 100) / 100); }
  function rowHtml(key, iconName, label, curHtml, changed) {
    return '<div class="cw-drow' + (changed ? ' has-pv' : '') + '" data-derived="' + key + '"><span class="cw-sico" aria-hidden="true">' + ico(iconName) + '</span>' +
      '<span class="cw-dl">' + label + '</span><span class="cw-dvwrap">' + curHtml + '</span></div>';
  }
  function valueHtml(curText, nextText, deltaText, changed) {
    if (!changed) return '<b class="cw-dv">' + curText + '</b>';
    return '<span class="cw-dold">' + curText + '</span><span class="cw-darr" aria-hidden="true">→</span><b class="cw-dnew">' + nextText + '</b>' +
      (deltaText ? '<em class="cw-ddelta">' + deltaText + '</em>' : '');
  }
  function signedDelta(d) {
    var r = Math.round(d * 100) / 100;
    return (r > 0 ? '+' : '') + r;
  }
  function renderDerived(data) {
    var cur = data.sheet;
    if (!cur) { els.derived.innerHTML = ''; return; }
    var next = cur;
    if (hasPending()) {
      try { var pv = window.A1 && window.A1.charWindowPreview ? window.A1.charWindowPreview(UI.pending) : null; if (pv) next = pv; } catch (e) { next = cur; }
    }
    var da = next.attackPower - cur.attackPower, dd2 = next.defense - cur.defense, dh = next.maxHp - cur.maxHp, dm = next.maxMp - cur.maxMp;
    var dh2 = next.attackSpeedPct - cur.attackSpeedPct, dg = next.dodgePct - cur.dodgePct;
    var dc = next.critChancePct - cur.critChancePct, dd = next.critDamagePct - cur.critDamagePct;
    var cA = Math.abs(da) > 1e-9, cD = Math.abs(dd2) > 1e-9, cH = dh !== 0, cM = dm !== 0, cS = Math.abs(dh2) > 1e-9, cG = Math.abs(dg) > 1e-9, cC = Math.abs(dc) > 1e-9 || Math.abs(dd) > 1e-9;
    var cCur = fmtNum(cur.critChancePct) + '% / ' + fmtNum(cur.critDamagePct) + '%';
    var cNext = fmtNum(next.critChancePct) + '% / ' + fmtNum(next.critDamagePct) + '%';
    var critDelta = '(' + signedDelta(dc) + '% / ' + signedDelta(dd) + '%)';
    var h = '';
    h += rowHtml('atk', 'atk', '공격력', valueHtml(fmtNum(cur.attackPower), fmtNum(next.attackPower), '(' + signedDelta(da) + ')', cA), cA);
    h += rowHtml('def', 'def', '방어력', valueHtml(fmtNum(cur.defense), fmtNum(next.defense), '(' + signedDelta(dd2) + ')', cD), cD);
    h += rowHtml('hp', 'vit', '생명력', valueHtml(String(cur.maxHp), String(next.maxHp), '(' + signedDelta(dh) + ')', cH), cH);
    h += rowHtml('mp', 'mp', '마나', valueHtml(String(cur.maxMp), String(next.maxMp), '(' + signedDelta(dm) + ')', cM), cM);
    h += rowHtml('crit', 'crit', '치명타', valueHtml(cCur, cNext, critDelta, cC), cC)
      .replace('<div class="cw-drow', '<div aria-label="치명타 확률 ' + fmtNum(cur.critChancePct) + '% · 치명타 피해 ' + fmtNum(cur.critDamagePct) + '%" class="cw-drow');
    h += rowHtml('aspd', 'aspd', '공격 속도', valueHtml(fmtNum(cur.attackSpeedPct) + '%', fmtNum(next.attackSpeedPct) + '%', '(' + signedDelta(dh2) + '%)', cS), cS);
    h += rowHtml('dodge', 'dodge', '회피', valueHtml(fmtNum(cur.dodgePct) + '%', fmtNum(next.dodgePct) + '%', '(' + signedDelta(dg) + '%)', cG), cG);
    els.derived.innerHTML = h;
  }

  function renderNotice() {
    els.notice.textContent = UI.notice || '';
    els.notice.classList.toggle('is-warn', !!UI.noticeWarn);
  }
  function setNotice(text, warn) {
    UI.notice = String(text || ''); UI.noticeWarn = !!warn; UI.noticeAt = Date.now();
    renderNotice();
  }

  function titleRowHtml(t, state) {
    var unlocked = !!t.unlocked, equipped = !!t.equipped;
    var rowCls = 'cw-tp-row' + (unlocked ? ' unlocked' : '') + (equipped ? ' equipped' : '');
    var btn;
    if (unlocked) {
      btn = equipped
        ? '<button type="button" class="cw-tp-btn unequip" data-title="' + esc(t.id) + '" data-act="unequip">해제</button>'
        : '<button type="button" class="cw-tp-btn equip" data-title="' + esc(t.id) + '" data-act="equip">착용</button>';
    } else {
      btn = '<button type="button" class="cw-tp-btn" data-title="' + esc(t.id) + '" data-act="locked" disabled>잠김</button>';
    }
    var tag = equipped ? '장착 중' : (unlocked ? '해금' : '잠김');
    return '<div class="' + rowCls + '" data-title="' + esc(t.id) + '" data-unlocked="' + (unlocked ? '1' : '0') + '">' +
      '<div class="cw-tp-info">' +
        '<div class="cw-tp-name">' + esc(t.nameKo) + '<i>' + tag + '</i></div>' +
        '<span class="cw-tp-passive">효과 · ' + esc(t.passiveKo || '') + '</span>' +
        '<span class="cw-tp-cond">' + esc(unlocked ? ('조건 달성 — ' + (t.conditionKo || '')) : ('조건 · ' + (t.conditionKo || ''))) + '</span>' +
      '</div>' + btn +
    '</div>';
  }
  function renderTitlePop() {
    var data = UI.data; if (!data) return;
    var titles = data.titles || [];
    if (els.titleCount) els.titleCount.textContent = '해금 ' + (data.unlockedTitles || 0) + ' / ' + titles.length;
    var noneEquipped = !data.equippedTitleId;
    var html = '<div class="cw-tp-row' + (noneEquipped ? ' unlocked equipped' : ' unlocked') + '" data-title="__none__" data-unlocked="1">' +
      '<div class="cw-tp-info"><div class="cw-tp-name">없음<i>' + (noneEquipped ? '장착 중' : '기본') + '</i></div>' +
      '<span class="cw-tp-passive">칭호를 장착하지 않습니다.</span><span class="cw-tp-cond">표시 없음 — 담백한 이름</span></div>' +
      (noneEquipped ? '<button type="button" class="cw-tp-btn unequip" data-title="__none__" data-act="unequip">해제</button>' : '<button type="button" class="cw-tp-btn equip" data-title="__none__" data-act="unequip">착용</button>') +
    '</div>';
    titles.forEach(function (t) { html += titleRowHtml(t, null); });
    els.titleList.innerHTML = html;
    els.titlePop.classList.toggle('a1-hidden', !UI.titlePopOpen);
    els.titleBtn.setAttribute('aria-expanded', UI.titlePopOpen ? 'true' : 'false');
  }
  function setTitlePop(on) {
    UI.titlePopOpen = !!on;
    if (UI.titlePopOpen) { UI.titleSeq++; renderTitlePop(); }
    if (els.titlePop) els.titlePop.classList.toggle('a1-hidden', !UI.titlePopOpen);
    if (els.titleBtn) els.titleBtn.setAttribute('aria-expanded', UI.titlePopOpen ? 'true' : 'false');
  }
  function onTitleAction(titleId, act) {
    var B = (typeof window !== 'undefined') ? window.Act1HudBridge : null;
    if (!B || typeof B.equipTitle !== 'function') { setNotice('칭호 모듈을 불러오지 못했습니다', true); return { ok: false, reason: 'no_bridge' }; }
    var res = null;
    try {
      if (!titleId || titleId === '__none__' || act === 'unequip') res = B.equipTitle('');
      else res = B.equipTitle(titleId);
    } catch (e) { res = { ok: false, reason: String((e && e.message) || e) }; }
    if (res && res.ok) {
      var nm = res.title ? res.title.nameKo : '없음';
      setNotice(titleId && titleId !== '__none__' && act !== 'unequip' ? ('칭호 장착 — ' + nm) : '칭호 해제 — 없음', false);
      refresh();
      try { if (window.A1 && window.A1.updateHud) window.A1.updateHud(); } catch (e2) { /* noop */ }
      if (window.A1 && window.A1.saveNow) { try { window.A1.saveNow(); } catch (e3) { /* noop */ } }
    } else {
      setNotice('칭호를 바꾸지 못했습니다 — ' + ((res && res.reason) || '잠김'), true);
    }
    return res;
  }

  function renderAll() {
    var A1 = window.A1;
    if (!A1 || typeof A1.charWindowData !== 'function') return;
    var data = null;
    try { data = A1.charWindowData(); } catch (e) { data = null; }
    if (!data) return;
    UI.data = data;
    renderIdentity(data);
    renderSlots(data);
    renderStatRows(data);
    renderDerived(data);
    renderNotice();
    renderTitlePop();
    try { UI.equipSig = equipSignature(A1.S && A1.S.equipped); } catch (e) { /* noop */ }
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 스탯 [-]/[+] · [확정] · [취소]
   * ══════════════════════════════════════════════════════════════════════════ */
  function onStatStep(key, dir) {
    if (STAT_KEYS.indexOf(key) === -1) return null;
    var data = UI.data || (window.A1 && window.A1.charWindowData ? window.A1.charWindowData() : null);
    if (!data) return null;
    var un = data.unspent || 0, cap = data.statCap || 99;
    var cur = data.stats[key], pend = UI.pending[key];
    if (dir === 'plus') {
      if (pendingTotal() >= un) return null;
      if (cur + pend >= cap) return null;
      UI.pending[key] = pend + 1;
    } else {
      if (pend <= 0) return null;
      UI.pending[key] = pend - 1;
    }
    UI.notice = ''; UI.noticeWarn = false;
    renderStatRows(data);
    renderDerived(data);
    renderNotice();
    return { key: key, pending: { str: UI.pending.str, dex: UI.pending.dex, int: UI.pending.int, vit: UI.pending.vit } };
  }

  function confirmPending() {
    var A1 = window.A1;
    if (!A1 || typeof A1.charWindowApply !== 'function') return { ok: false, reason: 'no_apply' };
    if (pendingTotal() <= 0) return { ok: false, reason: 'nothing_pending' };
    var map = {}, parts = [];
    STAT_KEYS.forEach(function (k) { if (UI.pending[k] > 0) { map[k] = UI.pending[k]; parts.push(STAT_KO[k] + ' +' + UI.pending[k]); } });
    var r = A1.charWindowApply(map);
    if (r && r.ok) {
      resetPending();
      setNotice('스탯 확정 — ' + parts.join(' · '), false);
      refresh();
    } else {
      setNotice('스탯을 확정하지 못했습니다 — ' + ((r && r.reason) || '알 수 없음'), true);
    }
    return r;
  }
  function cancelPending() {
    if (!hasPending()) return false;
    resetPending();
    setNotice('분배 취소 — 원래 능력치로 돌아왔습니다', false);
    refresh();
    return true;
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 3D 주인공 360° 회전 프리뷰 (가방 프리뷰와 동일 규격 — 별도 캔버스·지연 생성)
   * ══════════════════════════════════════════════════════════════════════════ */
  var P = {
    version: '1.1.0', state: 'idle', error: null, running: false, frames: 0,
    yaw: 0.34, autoRotate: true, dragging: false, lastDragAt: 0,
    w: 0, h: 0, camDist: 0, equipSig: '', equipAt: 0, readyAt: 0, rigReadyAt: 0, headReady: false, sleepCount: 0,
    rig: null, renderer: null, scene: null, camera: null, canvas: null, rafId: 0, lastT: 0
  };
  /* 2026-12-28 (#74) — 분리형 머리(head GLB)는 리그보다 늦게 도착한다. 머리가 붙기 전에는 '3D 주인공 불러오는 중…'
   *  문구를 유지해 머리 없는 순간이 보이지 않게 하고, 머리가 붙으면(또는 8초 안전 한도) 페이드 인한다. */
  var HEAD_WAIT_MS = 8000;
  function rigHeadInfo() {
    try { if (P.rig && P.rig.headInfo) return P.rig.headInfo(); } catch (e) { /* noop */ }
    return null;
  }
  function headOn() {
    var h = rigHeadInfo();
    if (h) return !!(h.attached && h.visible && h.visibleMeshes > 0);
    try { var g = (P.rig && P.rig.gripInfo) ? P.rig.gripInfo() : null; return !!(g && g.head); } catch (e2) { return false; }
  }
  function isLive() {
    if (P.state !== 'ready') return false;
    if (P.headReady) return true;
    return !!(P.rigReadyAt && (Date.now() - P.rigReadyAt > HEAD_WAIT_MS));
  }

  function prefersReduced() { try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } }

  function ensureScene() {
    if (P.renderer) return true;
    if (!THREE || !THREE.WebGLRenderer) { P.state = 'error'; P.error = 'three-r147-missing'; return false; }
    try {
      var scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xffe2c0, 0x6b5238, 0.78));
      var key = new THREE.DirectionalLight(0xffd2a4, 1.0); key.position.set(1.8, 2.6, 3.4); scene.add(key);
      var fill = new THREE.DirectionalLight(0x9db8e0, 0.36); fill.position.set(-2.4, 1.6, 1.8); scene.add(fill);
      var rim = new THREE.DirectionalLight(0xffb46a, 0.5); rim.position.set(-1.2, 2.2, -3.2); scene.add(rim);
      scene.add(new THREE.AmbientLight(0x6a5648, 0.28));
      try {
        var sc = document.createElement('canvas'); sc.width = sc.height = 128;
        var g2 = sc.getContext('2d');
        var grd = g2.createRadialGradient(64, 64, 4, 64, 64, 62);
        grd.addColorStop(0, 'rgba(0,0,0,0.6)'); grd.addColorStop(0.55, 'rgba(0,0,0,0.32)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
        g2.fillStyle = grd; g2.fillRect(0, 0, 128, 128);
        var st = new THREE.CanvasTexture(sc);
        var sm = new THREE.MeshBasicMaterial({ map: st, transparent: true, depthWrite: false });
        var disc = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), sm);
        disc.rotation.x = -Math.PI / 2; disc.position.y = 0.012; disc.renderOrder = 1;
        scene.add(disc);
      } catch (e) { /* 그림자 디스크는 장식 */ }
      var camera = new THREE.PerspectiveCamera(FOV, 0.5, 0.1, 24);
      var renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'default' });
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputEncoding = THREE.sRGBEncoding;
      var canvas = renderer.domElement;
      canvas.className = 'a1-hero3d-canvas';
      canvas.setAttribute('aria-label', '3D 주인공 미리보기 — 드래그해 돌려 보세요');
      bindDrag(canvas);
      P.scene = scene; P.camera = camera; P.renderer = renderer; P.canvas = canvas;
      return true;
    } catch (e) { P.state = 'error'; P.error = String((e && e.message) || e); return false; }
  }

  function fitCamera() {
    if (!P.camera || !P.w || !P.h) return;
    var aspect = P.w / P.h;
    var tf = Math.tan((FOV * Math.PI / 180) / 2);
    var dist = Math.max(1.12 / tf, 0.52 / (tf * aspect));
    P.camDist = dist;
    P.camera.aspect = aspect;
    P.camera.position.set(0, 1.02, dist);
    P.camera.lookAt(0, 0.92, 0);
    P.camera.updateProjectionMatrix();
  }

  function bindDrag(cv) {
    var dragId = null, lastX = 0;
    cv.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      dragId = e.pointerId; lastX = e.clientX; P.dragging = true; P.lastDragAt = performance.now();
      try { cv.setPointerCapture(e.pointerId); } catch (_) {}
      e.preventDefault(); e.stopPropagation();
    });
    cv.addEventListener('pointermove', function (e) {
      if (!P.dragging || e.pointerId !== dragId) return;
      var dx = e.clientX - lastX; lastX = e.clientX;
      P.yaw -= dx * 0.032; P.lastDragAt = performance.now();
      if (P.rig && P.rig.group) P.rig.group.rotation.y = P.yaw;
      e.preventDefault();
    });
    function end(e) {
      if (dragId === null) return;
      if (e && e.pointerId !== undefined && e.pointerId !== dragId) return;
      dragId = null; P.dragging = false; P.lastDragAt = performance.now();
    }
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('lostpointercapture', end);
  }

  function attachCanvas() {
    var box = $(HERO_BOX_ID); if (!box || !P.canvas) return;
    if (box.querySelector('canvas.a1-hero3d-canvas') === P.canvas) return;
    box.innerHTML = '';
    box.appendChild(P.canvas);
    var msg = document.createElement('div'); msg.className = 'cw-hero-msg'; msg.textContent = '3D 주인공 불러오는 중…';
    box.appendChild(msg);
    box.classList.toggle('is-live', isLive());
  }

  function ensureRig() {
    if (P.rig) return;
    if (!window.Act1HeroMixamo || typeof window.Act1HeroMixamo.create !== 'function') { P.state = 'error'; P.error = 'hero-mixamo-missing'; return; }
    try {
      P.state = 'loading';
      P.rig = window.Act1HeroMixamo.create({
        maxAnisotropy: 2,
        onReady: function (r) {
          try {
            var s = window.A1 && window.A1.S;
            if (s) { r.group.userData.gender = s.gender; r.group.userData.hair = (s.gender === 'f') ? true : null; }
            r.group.position.set(0, 0, 0);
            r.group.rotation.y = P.yaw;
            P.scene.add(r.group);
            r.setScene(P.scene);
            r.setBase('Mx_Idle', 1);
            if (r.setStandIdle) r.setStandIdle(true);
            syncEquip(true);
            r.update(0.016);
            P.readyAt = Date.now(); P.rigReadyAt = Date.now(); P.headReady = headOn(); P.state = 'ready';
            var box = $(HERO_BOX_ID); if (box) { box.classList.toggle('is-live', isLive()); box.classList.remove('is-err'); }
          } catch (e) { P.error = String((e && e.message) || e); P.state = 'error'; }
        }
      });
    } catch (e) { P.state = 'error'; P.error = String((e && e.message) || e); }
  }

  function equipSignature(eq) {
    eq = eq || {};
    return [eq.weapon ? ((eq.weapon.kind || 'w') + ':' + (eq.weapon.id || eq.weapon.name || '')) : '-',
      eq.armor ? ('a:' + (eq.armor.id || eq.armor.name || 'armor')) : '-',
      eq.pants ? ('p:' + (eq.pants.id || '')) : '-',
      eq.boots ? ('b:' + (eq.boots.id || '')) : '-',
      eq.helm ? 'h' : '-', eq.cape ? 'c' : '-', eq.offhand ? 'o' : '-', eq.belt ? 'belt' : '-', eq.amulet ? 'am' : '-', eq.ring1 ? 'r1' : '-', eq.ring2 ? 'r2' : '-'
    ].join('|');
  }
  function syncEquip(force) {
    var A = window.A1, s = A && A.S; if (!s) return;
    var eq = s.equipped || {};
    var sig = [s.classId, s.gender, equipSignature(eq)].join('|');
    if (!force && sig === P.equipSig) return;
    P.equipSig = sig; P.equipAt = Date.now();
    if (P.rig && P.rig.ready) {
      P.rig.setEquipment({
        weapon: !!eq.weapon, offhand: !!eq.offhand, cape: !!eq.cape, helm: !!eq.helm,
        armor: eq.armor ? (eq.armor.armorMode || 'cloth') : null,
        pants: !!eq.pants, boots: !!eq.boots
      });
    }
  }

  function step(dt) {
    var box = $(HERO_BOX_ID); if (!box) return;
    if (!UI.open) return;
    var w = box.clientWidth, h = box.clientHeight;
    if (w > 0 && h > 0 && (w !== P.w || h !== P.h)) { P.w = w; P.h = h; P.renderer.setSize(w, h, false); fitCamera(); }
    attachCanvas();
    ensureRig();
    if (!P.rig || !P.rig.ready) {
      var li = (P.rig && P.rig.loadInfo) ? P.rig.loadInfo() : null;
      var failed = li ? (!!li.lastError && !li.loading && li.attempts >= li.maxAttempts) : !!(P.rig && P.rig.error);
      if (P.state !== 'error' && failed) { P.state = 'error'; P.error = P.rig.error || li.lastError; }
      if (P.state !== 'error') P.state = 'loading';
      var msg = box.querySelector('.cw-hero-msg');
      if (msg) msg.textContent = (P.state === 'error') ? '3D 주인공을 불러오지 못했습니다' : '3D 주인공 불러오는 중…';
      box.classList.toggle('is-err', P.state === 'error');
      return;
    }
    if (!P.headReady && headOn()) P.headReady = true;
    var hbox = $(HERO_BOX_ID);
    if (hbox) { var live = isLive(); if (hbox.classList.contains('is-live') !== live) hbox.classList.toggle('is-live', live); }
    syncEquip(false);
    var reduced = prefersReduced();
    if (!P.dragging && P.autoRotate && !reduced && (performance.now() - P.lastDragAt > 2400)) P.yaw += dt * 0.42;
    P.rig.group.rotation.y = P.yaw;
    P.rig.setBase('Mx_Idle', 1);
    if (P.rig.setStandIdle) P.rig.setStandIdle(true);
    P.rig.update(dt);
    P.renderer.render(P.scene, P.camera);
    P.frames++;
    P.state = 'ready';
  }

  function loop(now) {
    P.rafId = 0;
    if (!P.running) return;
    if (!UI.open) { P.running = false; return; }
    var dt = Math.min(0.05, Math.max(0.001, (now - P.lastT) / 1000)); P.lastT = now;
    if (!document.hidden) {
      try { step(dt); } catch (e) { P.error = String((e && e.message) || e); P.state = 'error'; P.running = false; return; }
    }
    if (P.running) P.rafId = requestAnimationFrame(loop);
  }

  function openPreview() {
    if (!ensureScene()) return false;
    var box = $(HERO_BOX_ID); if (!box) return false;
    attachCanvas();
    P.w = box.clientWidth; P.h = box.clientHeight;
    if (P.w > 0 && P.h > 0) { P.renderer.setSize(P.w, P.h, false); fitCamera(); }
    P.lastDragAt = 0;
    P.running = true;
    if (!P.rafId) { P.lastT = performance.now(); P.rafId = requestAnimationFrame(loop); }
    return true;
  }
  function closePreview() {
    P.running = false;
    if (P.rafId) { cancelAnimationFrame(P.rafId); P.rafId = 0; }
    P.dragging = false;
    P.sleepCount++;
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 열기 / 닫기 / 새로고침
   * ══════════════════════════════════════════════════════════════════════════ */
  function open() {
    buildDom();
    var A1 = window.A1;
    if (A1) {
      if (A1.bagOpen && A1.closeBag) { try { A1.closeBag(); } catch (e) { /* noop */ } }
      if (A1.closeMenu) { try { A1.closeMenu(); } catch (e2) { /* noop */ } }
      if (A1.questOpen && A1.toggleQuests) { try { A1.toggleQuests(false); } catch (e3) { /* noop */ } }
      if (A1.cancelMoveInput) { try { A1.cancelMoveInput('charwin'); } catch (e5) { /* noop */ } }   /* #88⑤ 창 오픈 순간 이동 즉시 취소 */
      A1.charWinOpen = true;
    }
    UI.open = true;
    resetPending();
    UI.titlePopOpen = false;
    UI.notice = ''; UI.noticeWarn = false;
    overlay.classList.remove('a1-hidden');
    if (P.rig && P.rig.ready) { P.rigReadyAt = P.rigReadyAt || Date.now(); P.headReady = headOn(); }
    renderAll();
    try { openPreview(); } catch (e4) { P.error = String((e4 && e4.message) || e4); }
    return state();
  }
  function close() {
    if (!UI.open) return false;
    resetPending();
    UI.titlePopOpen = false;
    if (els.titlePop) els.titlePop.classList.add('a1-hidden');
    if (els.titleBtn) els.titleBtn.setAttribute('aria-expanded', 'false');
    UI.open = false;
    if (overlay) overlay.classList.add('a1-hidden');
    var A1 = window.A1; if (A1) A1.charWinOpen = false;
    try { closePreview(); } catch (e) { /* noop */ }
    return true;
  }
  function toggle() { return UI.open ? close() : open(); }
  function refresh() {
    if (!UI.open) return false;
    var keepNotice = UI.notice, keepWarn = UI.noticeWarn;
    renderAll();
    UI.notice = keepNotice; UI.noticeWarn = keepWarn;
    renderNotice();
    return true;
  }

  function state() {
    var A1 = window.A1;
    return {
      open: !!UI.open, titlePopOpen: !!UI.titlePopOpen, pending: { str: UI.pending.str, dex: UI.pending.dex, int: UI.pending.int, vit: UI.pending.vit },
      pendingTotal: pendingTotal(), hasPending: hasPending(), notice: UI.notice, equipSig: UI.equipSig,
      charWinOpenFlag: !!(A1 && A1.charWinOpen),
      data: UI.data ? {
        name: UI.data.name, className: UI.data.className, level: UI.data.level, rankNameKo: UI.data.rank && UI.data.rank.rankNameKo,
        equippedTitleName: UI.data.equippedTitleName, unlockedTitles: UI.data.unlockedTitles, titles: (UI.data.titles || []).length,
        stats: UI.data.stats, unspent: UI.data.unspent, statCap: UI.data.statCap, sheet: UI.data.sheet, recommendation: UI.data.recommendation,
        relic: { filled: !!(UI.data.relic && UI.data.relic.filled), name: UI.data.relic && UI.data.relic.name },
        slots: Object.keys(UI.data.slots || {}).map(function (k) { var s = UI.data.slots[k]; return { id: k, label: s.label, filled: !!s.filled, locked: !!s.locked, lockReason: s.lockReason || null, name: s.name || null, rarity: s.rarity || null }; })
      } : null
    };
  }
  function info() {
    var rs = null;
    try { rs = (P.rig && P.rig.state) ? P.rig.state() : null; } catch (e) { rs = null; }
    var box = $(HERO_BOX_ID);
    return {
      state: P.state, error: P.error, running: P.running, frames: P.frames, yaw: Math.round(P.yaw * 1000) / 1000, autoRotate: P.autoRotate, dragging: P.dragging,
      size: [P.w, P.h], camDist: Math.round(P.camDist * 100) / 100, equipSig: P.equipSig, sleepCount: P.sleepCount,
      canvasInWin: !!(box && P.canvas && box.contains(P.canvas)), canvasSize: (P.canvas && P.canvas.width) ? [P.canvas.width, P.canvas.height] : null,
      headReady: !!P.headReady, rigReadyAt: P.rigReadyAt || 0,
      head: rigHeadInfo(),
      rig: rs ? { ready: !!rs.ready, clip: rs.clip, swordVisible: rs.swordVisible, shieldVisible: rs.shieldVisible, helm: rs.helm, armor: rs.armor, stand: rs.stand, mixamoClips: rs.mixamoClips, grip: rs.grip || null } : null
    };
  }

  /* ── 공개 API ── */
  var API = {
    version: P.version, open: open, close: close, toggle: toggle, refresh: refresh, state: state, info: info,
    /* #88④ 미리 데우기 — 숨김 상태에서 렌더러·장면·리그만 미리 생성(첫 열림 로딩 0) */
    warm: function () { if (P.renderer && P.rig) return true; try { ensureScene(); ensureRig(); return true; } catch (e) { P.error = String((e && e.message) || e); return false; } },
    pending: function () { return { str: UI.pending.str, dex: UI.pending.dex, int: UI.pending.int, vit: UI.pending.vit }; },
    step: onStatStep, confirm: confirmPending, cancel: cancelPending, setTitlePop: setTitlePop,
    /* QA·절전 — 3D 루프 잠시 멈춤/재개 (실제 화면에서는 열림 동안 계속 돈다) */
    pause3D: function () { P.running = false; if (P.rafId) { cancelAnimationFrame(P.rafId); P.rafId = 0; } return true; },
    resume3D: function () { if (!UI.open) return false; if (!P.renderer) return openPreview(); P.running = true; if (!P.rafId) { P.lastT = performance.now(); P.rafId = requestAnimationFrame(loop); } return true; },
    stepOnce: function (dt) { try { step(Math.max(0.001, Math.min(0.05, Number(dt) || 0.016))); return { ok: true, yaw: P.yaw, frames: P.frames, state: P.state }; } catch (e) { return { ok: false, error: String((e && e.message) || e) }; } },
    setYaw: function (v) { P.yaw = +v || 0; if (P.rig && P.rig.group) P.rig.group.rotation.y = P.yaw; return P.yaw; },
    setAutoRotate: function (on) { P.autoRotate = !!on; return P.autoRotate; }
  };
  window.Act1CharWindow = API;

  /* ── act1_combat.js 연결 (클래식 스크립트가 먼저 로드된 뒤 실행) ── */
  function hook() {
    var A1 = window.A1;
    if (!A1) return;
    if (A1.__charWinHooked) return;
    A1.__charWinHooked = true;
    A1.openCharWin = function () { return open(); };
    A1.closeCharWin = function () { return close(); };
    A1.charWinRefresh = function () { return refresh(); };
    if (typeof A1.charWinOpen === 'undefined') A1.charWinOpen = false;
  }
  hook();
  if (!window.A1 || !window.A1.booted) {
    try { window.addEventListener('a1-hud-mounted', hook, { once: true }); } catch (e) { /* noop */ }
  }
  try { buildDom(); } catch (e) { /* DOM 준비 전이면 open() 에서 다시 만든다 */ }
})();
