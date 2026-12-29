/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — act1_goddess_story.js   (#86 act1_combat.js 안전 분리 2차)
 *  · 여신 초코 (광장 성소) — #54 스토리 게이팅 · 13.5초 강림 · 《등불의 가호》
 *      GODDESS_FX · goddessAwakened · goddessBuffRemainMs · goddessBuffActive · pillarActive · syncGoddessWorld
 *      goddessBuffHud · tickGoddessBuff
 *  · 강림 시네마 — playGoddessDescentCinema(13.5초 · window.ACT1_HOOKS.playGoddessDescent) · pinShrineStandAfterDescent
 *      finishGoddessDescent · startPillarDescent · maybeAutoPillarDescent
 *  · 《등불의 가호》 — applyGoddessBlessing(HP/MP 완전 회복 + 15분 공/방 +10% · 경험치 +15%) · interactGoddess
 *  · A1 API — A1.interactGoddessNow · A1.replayGoddessDescent · A1.goddessShrine · A1.qaGoddessBuff
 *             A1.qaStartPillarDescent · A1.goddessDescentStand · A1.qaPinShrineStand
 *
 *  · classic script — act1_combat.js 보다 먼저 로드. window.Act1GoddessStory 로 노출.
 *  · act1_combat.js 가 create(D) 로 의존성 주입(후초기화 변수 SKILLBOOK_POP·RELIC_POP·autosave·zoneMetaForRestore 는 getter).
 *  · 기능·수치·UI·문구·타이밍 변경 0 (원문 코드 순수 이동 · #86 2차).
 * ========================================================================== */
(function () {
  'use strict';
  if (window.Act1GoddessStory) return;

  var MODULE_ID = 'act1_goddess_story', MODULE_VERSION = '1.0.0';

  /* D — act1_combat.js 가 create(D) 로 주입하는 의존성 묶음.
   *   · 값/함수: 해당 시점에 이미 준비된 객체·함수 선언(호이스팅) 참조
   *   · getter: act1_combat.js 실행 후반에 초기화되는 기준표(EXT·WPS 등) — 항상 최신 값 조회
   *   · setter: 원본 클로저 변수에 대한 쓰기(TOUCH_UI · zoneTimer)를 원본 스코프로 되돌림 */
  function create(D) {
    /* ── 의존성 로컬 바인딩 (원본 act1_combat.js IIFE 클로저 변수와 1:1 동일 참조) ── */
    var A1 = D.A1, CFG = D.CFG, CHEST_CINE = D.CHEST_CINE, CHIEF_MEET = D.CHIEF_MEET, FLASH = D.FLASH, LETTER_POP = D.LETTER_POP, NPC_TALK = D.NPC_TALK,
        ORDER_POP = D.ORDER_POP, S = D.S, WAKE = D.WAKE, WORLD = D.WORLD, dist = D.dist, dmgNumber = D.dmgNumber, el = D.el, enterZoneDirect = D.enterZoneDirect,
        finishWake = D.finishWake, grantGoddessLantern = D.grantGoddessLantern, icoSvg = D.icoSvg, isNewZoneMode = D.isNewZoneMode, nowMs = D.nowMs, player = D.player,
        questProgress = D.questProgress, recalcStats = D.recalcStats, setZone = D.setZone, sfx = D.sfx, subQuestProgress = D.subQuestProgress, toast = D.toast;

    /* ────────── 이하: act1_combat.js 에서 이동한 원문 (기능·수치·문구·타이밍 변경 0) ────────── */
    var GODDESS_FX = {
      active: false, source: null, hookError: null, blessings: 0, lastBlessingAt: 0,
      autoPlayed: false, autoSeen: false, autoSkipped: false, descents: 0, lastDescentSrc: null,
      /* 2026-12-28 — 강림 영상 시작 직전 플레이어 자리(광장 성소 앞). 영상 종료 후 이 자리에 그대로 선다 */
      startPos: null, pinned: null
    };
    function goddessAwakened() { return !!(S.goddess && S.goddess.awakened); }
    function goddessBuffRemainMs() {
      if (!S.goddess || !S.goddess.buffUntil) return 0;
      return Math.max(0, S.goddess.buffUntil - Date.now());
    }
    function goddessBuffActive() { return goddessBuffRemainMs() > 0; }
    function pillarActive() { return !!(S.quest[1] && S.quest[1].done && !goddessAwakened()); }
    function syncGoddessWorld() {
      var outdoor = A1.mode === 'outdoor';
      if (WORLD.setGoddessPresence) WORLD.setGoddessPresence({ awakened: goddessAwakened(), outdoor: outdoor });
      if (WORLD.setLightPillar) WORLD.setLightPillar(pillarActive() && outdoor);
    }
    function goddessBuffHud() {
      var rem = goddessBuffRemainMs();
      if (!(rem > 0)) return { active: false, remainMs: 0, totalMs: 0 };
      return { active: true, remainMs: rem, totalMs: (CFG.GODDESS_BUFF || {}).durationMs || 900000, label: (CFG.GODDESS_BUFF || {}).name || '등불의 가호' };
    }
    function tickGoddessBuff() {
      if (S.goddess && S.goddess.buffUntil && Date.now() >= S.goddess.buffUntil) {
        S.goddess.buffUntil = 0; recalcStats();
        toast(icoSvg('lantern') + ' 《등불의 가호》가 잦아들었다 — 여신에게 다시 기도하면 다시 받을 수 있다');
        D.autosave('quest');
        A1.updateHud();
      }
    }
    function playGoddessDescentCinema(source, onDone) {
      /* QA 전용 — 헤드리스 저속 환경에서 영상 디코딩 부하 없이 강림 완료 경로를 검증(실기기·일반 브라우저 미설정) */
      if (window.ACT1_QA_NO_VIDEO && typeof onDone === 'function') {
        GODDESS_FX.active = true; GODDESS_FX.source = source; GODDESS_FX.descents++; GODDESS_FX.lastDescentSrc = 'qa-no-video';
        setTimeout(function () { GODDESS_FX.active = false; onDone(true, { skipped: true, qa: true }); }, 80);
        return true;
      }
      var hooks = window.ACT1_HOOKS || {};
      var hook = hooks.playGoddessDescent;
      if (typeof hook !== 'function' || GODDESS_FX.active) { if (typeof onDone === 'function') onDone(false); return false; }
      GODDESS_FX.active = true; GODDESS_FX.source = source; GODDESS_FX.hookError = null;
      GODDESS_FX.descents++; GODDESS_FX.lastDescentSrc = hooks.goddessDescentVideoSrc || null;
      var settled = false;
      var finish = function (info) {
        if (settled) return; settled = true;
        GODDESS_FX.active = false;
        if (source === 'auto') GODDESS_FX.autoSkipped = !!(info && info.skipped);
        if (typeof onDone === 'function') onDone(true, info);
      };
      var fallback = function (err) {
        if (settled) return; settled = true;
        GODDESS_FX.hookError = String((err && err.message) || err);
        GODDESS_FX.active = false;
        if (typeof onDone === 'function') onDone(false);
      };
      try {
        var ret = hook.call(hooks, function (info) { finish(info); }, { kind: source, classId: S.classId, gender: S.gender, heroName: S.heroName });
        if (ret && typeof ret.then === 'function') ret.then(finish, fallback);
        return true;
      } catch (err) { fallback(err); return false; }
    }
    /* 2026-12-28 — 초코여신 강림 영상 종료 직후 자리 고정.
     *  버그: 영상이 끝나면 오두막 침대(기상 시퀀스)로 되돌아갔다 — 원인은 영상 종료 직후 페이지가 다시 로드(실기기 재로드)됐을 때
     *        부트가 저장된 위치를 무시하고 오두막 침대 기상(mode=new 는 저장까지 삭제)으로 떨어지던 것.
     *  이 함수는 강림 완료 시점에 한 번 더 자리를 보장한다:
     *    · 이미 마을(outdoor)에 서 있으면 위치를 건드리지 않는다 — "영상 시작 직전 위치 그대로".
     *    · 어떤 이유로든 실내·다른 존·기상 상태로 떨어져 있으면 광장 성소 앞 안전 좌표로 되돌린다(오두막 침대로는 절대 귀환 0). */
    function pinShrineStandAfterDescent() {
      var fromMode = A1.mode;
      var P = CFG.PILLAR || { x: 0, z: 0.5 };
      var sp = GODDESS_FX.startPos;
      var hasSp = !!(sp && isFinite(sp.x) && isFinite(sp.z));
      var tx = hasSp ? sp.x : (P.x + 1.2), tz = hasSp ? sp.z : (P.z + 1.7);
      var ty = (sp && isFinite(sp.yaw)) ? sp.yaw : Math.PI;
      if (A1.mode === 'outdoor' && !WAKE.active) return { pinned: false, x: player.x, z: player.z, yaw: player.yaw };
      if (WAKE.active) { try { finishWake('goddess'); } catch (e0) {} }
      if (isNewZoneMode(A1.mode)) {
        try { enterZoneDirect('village', { x: tx, z: tz, yaw: ty, spawnTag: 'goddess_descent_end' }, { zoneName: '작은 고향 마을', zoneSub: '여관 · 대장간 · 우물 · 모닥불 — 언젠가 성채가 될 내 터전' }); } catch (e1) {}
      } else {
        try { WORLD.exitToOutdoor(player.group); } catch (e2) {}
        if (player.heroRig && player.heroRig.setScene) { try { player.heroRig.setScene(WORLD.scene); } catch (e3) {} }
        A1.mode = 'outdoor'; A1.doorOpening = false;
        var zm = D.zoneMetaForRestore('village');
        setZone('village', zm.name, zm.sub);
      }
      player.x = tx; player.z = tz; player.yaw = ty;
      try {
        player.group.rotation.order = 'YXZ';
        player.group.rotation.set(0, ty, 0);
        player.group.position.set(tx, (A1.mode === 'outdoor' && WORLD.groundY) ? WORLD.groundY(tx, tz) : 0, tz);
        player.group.rotation.order = 'XYZ';
      } catch (e4) {}
      GODDESS_FX.pinned = { at: nowMs(), x: Math.round(tx * 100) / 100, z: Math.round(tz * 100) / 100, fromMode: fromMode };
      return { pinned: true, x: tx, z: tz, yaw: ty, fromMode: fromMode };
    }
    function finishGoddessDescent(ok) {
      if (goddessAwakened()) return;
      S.goddess.awakened = true;
      pinShrineStandAfterDescent();   /* 2026-12-28 — 영상이 끝나도 광장 성소 앞 그 자리 (오두막 침대 귀환 0) */
      syncGoddessWorld();
      if (ok) toast(icoSvg('lantern') + ' 여신 초코가 광장 성소에 내려섰다 — 이제 여신에게 말을 걸 수 있다');
      else toast(icoSvg('lantern') + ' 광장에 빛이 내려앉았다 — 여신 초코가 성소에 모습을 드러냈다');
      sfx('level');
      grantGoddessLantern();     /* 《여신의 등불》 1단계 하사 → 12시 필살기 점화·해금 */
      questProgress(2, 1);       /* 3단계 「광장 중앙의 빛」 완료 */
      D.autosave('quest');
      A1.updateHud();
    }
    function startPillarDescent(source) {
      if (GODDESS_FX.active || goddessAwakened() || !pillarActive()) return false;
      GODDESS_FX.autoPlayed = true; GODDESS_FX.autoSeen = true; GODDESS_FX.autoSkipped = false;
      /* 2026-12-28 — 영상 시작 직전 위치를 기억하고 지금 자리를 저장한다.
       *  영상 재생 중/직후 페이지가 다시 로드돼도 저장된 위치(광장 성소 앞)로 되살아나고, 빛기둥이 남아 있으면 강림이 다시 이어진다 */
      GODDESS_FX.startPos = (A1.mode === 'outdoor') ? { x: player.x, z: player.z, yaw: player.yaw } : null;
      D.autosave('zone');
      syncGoddessWorld();   /* 강림 동안 빛기둥은 잦아든다 */
      var played = playGoddessDescentCinema(source || 'pillar', function (ok) { finishGoddessDescent(!!ok); });
      return played || goddessAwakened();
    }
    function maybeAutoPillarDescent() {
      if (A1.mode !== 'outdoor' || GODDESS_FX.active || FLASH.active || S.dead || A1.bagOpen) return false;
      if (D.SKILLBOOK_POP.open || D.RELIC_POP.open || LETTER_POP.open || ORDER_POP.open || CHIEF_MEET.active || WAKE.active || CHEST_CINE.active || NPC_TALK.open) return false;
      var pop = el('a1ItemPop'); if (pop && !pop.classList.contains('a1-hidden')) return false;
      if (!pillarActive()) return false;
      var P = CFG.PILLAR; if (!P) return false;
      if (dist(player.x, player.z, P.x, P.z) > (P.r || 4.0)) return false;
      return startPillarDescent('pillar');
    }
    function applyGoddessBlessing() {
      S.hp = S.maxHp; S.mp = S.maxMp;
      var B = CFG.GODDESS_BUFF || { durationMs: 900000, name: '등불의 가호' };
      S.goddess.buffUntil = Date.now() + (B.durationMs || 900000);
      recalcStats();
      GODDESS_FX.blessings++; GODDESS_FX.lastBlessingAt = nowMs();
      dmgNumber(player.x, 1.95, player.z, '축복', 'heal');
      var G = CFG.GODDESS || {};
      toast(icoSvg('lantern') + ' 여신 초코 — ' + (G.blessing || '그 등불은 아직 꺼지지 않았어. 내가 네 길을 비춰 줄게.'));
      toast(icoSvg('lantern') + ' 《' + (B.name || '등불의 가호') + '》 — 15분 · 공격력 +10% · 방어력 +10% · 경험치 +15%');
      sfx('level');
      subQuestProgress('goddess', 1);
      D.autosave('quest');
      A1.updateHud();
    }
    function interactGoddess() {
      if (S.dead) return;
      if (!goddessAwakened()) {
        toast(icoSvg('lantern') + ' 광장 성소는 고요하다 — 아직 빛은 잠들어 있다');
        return;
      }
      GODDESS_FX.source = 'direct';
      applyGoddessBlessing();
    }
    A1.interactGoddessNow = function () { interactGoddess(); return A1.goddessShrine(); };
    /* 여신 강림 시네마 다시 보기(원할 때 언제든) — 영상 종료/Skip 후 cb(ok) */
    A1.replayGoddessDescent = function (cb) {
      GODDESS_FX.autoSeen = true; GODDESS_FX.autoSkipped = false;
      var played = playGoddessDescentCinema('replay', function (ok) { if (typeof cb === 'function') cb(ok); });
      return played ? A1.goddessShrine() : null;
    };
    A1.goddessShrine = function () {
      var G = CFG.GODDESS || {}, P = CFG.PILLAR || {};
      var info = WORLD.goddessInfo ? WORLD.goddessInfo() : {};
      var br = goddessBuffRemainMs();
      var pi = (WORLD.pillarInfo ? WORLD.pillarInfo() : {});
      return Object.assign({}, info, {
        active: GODDESS_FX.active, source: GODDESS_FX.source, hookError: GODDESS_FX.hookError,
        blessings: GODDESS_FX.blessings, lastBlessingAt: GODDESS_FX.lastBlessingAt,
        autoPlayed: GODDESS_FX.autoPlayed, autoSeen: GODDESS_FX.autoSeen, autoSkipped: GODDESS_FX.autoSkipped,
        descents: GODDESS_FX.descents, lastDescentSrc: GODDESS_FX.lastDescentSrc,
        subDone: S.subQuest[0] ? S.subQuest[0].done : false,
        inRange: !!(goddessAwakened() && G.id && dist(player.x, player.z, G.x, G.z) < (G.r || 0)),
        awakened: goddessAwakened(), presence: goddessAwakened() ? 'indwelt' : (pillarActive() ? 'pillar' : 'locked'),
        pillar: { active: pillarActive(), visible: !!pi.visible, x: P.x, z: P.z, r: P.r, height: pi.height },
        buff: { active: br > 0, remainMs: Math.round(br), remainMin: Math.ceil(br / 60000), until: (S.goddess && S.goddess.buffUntil) || 0, name: (CFG.GODDESS_BUFF || {}).name },
        worldVisible: !!(info.visible)
      });
    };
    /* QA — 버프 남은 시간 직접 설정 (0 = 해제) */
    A1.qaGoddessBuff = function (remainMs) {
      S.goddess.buffUntil = (Number(remainMs) > 0) ? (Date.now() + Number(remainMs)) : 0;
      recalcStats(); A1.updateHud();
      return Math.round(goddessBuffRemainMs());
    };
    A1.qaStartPillarDescent = function () { return startPillarDescent('qa'); };
    /* QA — 강림 종료 후 자리 고정 상태(어디서 왔든 마을 광장 성소 앞인지) */
    A1.goddessDescentStand = function () {
      return { mode: A1.mode, x: Math.round(player.x * 100) / 100, z: Math.round(player.z * 100) / 100, yaw: Math.round(player.yaw * 100) / 100,
        wakeActive: !!WAKE.active, startPos: GODDESS_FX.startPos ? { x: Math.round(GODDESS_FX.startPos.x * 100) / 100, z: Math.round(GODDESS_FX.startPos.z * 100) / 100 } : null,
        pinned: GODDESS_FX.pinned };
    };
    A1.qaPinShrineStand = function () { return pinShrineStandAfterDescent(); };

    /* ── 반환 API — act1_combat.js 가 같은 이름의 별칭으로 받아 원래 호출부를 그대로 유지 ── */
    return {
      GODDESS_FX: GODDESS_FX, syncGoddessWorld: syncGoddessWorld, goddessAwakened: goddessAwakened,
      goddessBuffActive: goddessBuffActive, goddessBuffHud: goddessBuffHud, pillarActive: pillarActive,
      tickGoddessBuff: tickGoddessBuff, startPillarDescent: startPillarDescent,
      maybeAutoPillarDescent: maybeAutoPillarDescent, interactGoddess: interactGoddess
    };
  }

  window.Act1GoddessStory = { MODULE_ID: MODULE_ID, MODULE_VERSION: MODULE_VERSION, create: create };
})();
