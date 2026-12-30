/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — act1_save_boot.js   (#86 act1_combat.js 안전 분리 1차)
 *  ① 저장·불러오기·마이그레이션 (#4 자동 저장 · #5 가벼운 사망/부활)
 *     saveSnapshot · saveLocationSnapshot · autosave · applySavePayload(구 4단계→10단계 이관 포함) · initSave · finishRespawn
 *     A1.saveNow · A1.saveState · A1.respawnState · A1.simulateDeath
 *  ② 첫 화면 [이어하기]/[새로 시작하기] (#67 ?mode=continue / ?mode=new 분기 · 새 시작 저장 초기화 · 저장 위치 복원)
 *     BOOT_MODE · BOOT_SAVE_META · ZONE_RESTORE_META · clearSaveForNewStart · resolveContinueTarget · finishContinueUi · restoreContinueJourney
 *  ③ 부팅 대기(실제 Mixamo 주인공 ready 순간까지 #a1Boot 유지) — BOOTWAIT · hideBootScreen · finishBoot · beginBootWait · start
 *     boot() — 원문 순서 그대로 (저장본이 남은 ?mode=new 재로드는 초기화하지 않고 저장 위치 복원)
 *
 *  · classic script — act1_combat.js 보다 먼저 로드. window.Act1SaveBoot 로 노출.
 *  · act1_combat.js 가 create(D) 로 의존성(값·함수 레퍼런스 + 후초기화 기준표 getter + TOUCH_UI·zoneTimer setter)을 주입.
 *  · 기능·수치·UI·문구·타이밍·저장 키 변경 0 (원문 코드 순수 이동 · #86 1차).
 * ========================================================================== */
(function () {
  'use strict';
  if (window.Act1SaveBoot) return;

  var MODULE_ID = 'act1_save_boot', MODULE_VERSION = '1.0.0';

  // Keep catalog templates and frozen drops immutable. Both the stash and
  // character serializer must use the same identity before the first save.
  var gearIds = new WeakMap();
  function gearUid(item) {
    if (!item || typeof item !== 'object') return null;
    if (typeof item.uid === 'string' && item.uid) return item.uid;
    if (typeof item.itemUid === 'string' && item.itemUid) return item.itemUid;
    var id = gearIds.get(item);
    if (!id) {
      var words = globalThis.crypto.getRandomValues(new Uint32Array(4));
      id = 'cg_' + Array.from(words, function (x) { return x.toString(16).padStart(8, '0'); }).join('');
      gearIds.set(item, id);
    }
    return id;
  }

  /* D — act1_combat.js 가 create(D) 로 주입하는 의존성 묶음.
   *   · 값/함수: 해당 시점에 이미 준비된 객체·함수 선언(호이스팅) 참조
   *   · getter: act1_combat.js 실행 후반에 초기화되는 기준표(EXT·WPS 등) — 항상 최신 값 조회
   *   · setter: 원본 클로저 변수에 대한 쓰기(TOUCH_UI · zoneTimer)를 원본 스코프로 되돌림 */
  function create(D) {
    /* ── 의존성 로컬 바인딩 (원본 act1_combat.js IIFE 클로저 변수와 1:1 동일 참조) ── */
    var A1 = D.A1, CFG = D.CFG, CHEST_CINE = D.CHEST_CINE, CHIEF_MEET = D.CHIEF_MEET, CHIEF_STATE = D.CHIEF_STATE, CLASS_SKILL_ICONS = D.CLASS_SKILL_ICONS,
        EQUIP_SLOT_IDS = D.EQUIP_SLOT_IDS, FLASH = D.FLASH, GEAR_ITEMS = D.GEAR_ITEMS, INDOOR_STATE = D.INDOOR_STATE, LETTER_POP = D.LETTER_POP, NPC_TALK = D.NPC_TALK,
        RELIC_POP = D.RELIC_POP, S = D.S, SKILLBOOK_POP = D.SKILLBOOK_POP, T = D.T, WAKE = D.WAKE, WAKE_CH = D.WAKE_CH, WORLD = D.WORLD,
        applyZoneScene = D.applyZoneScene, attachWeapon = D.attachWeapon, bindFlashback = D.bindFlashback, bindInput = D.bindInput,
        bindOpeningReplay = D.bindOpeningReplay, checkLayout = D.checkLayout, chiefDlgAdvance = D.chiefDlgAdvance, chiefDlgSkip = D.chiefDlgSkip,
        chiefMeetCamOverride = D.chiefMeetCamOverride, clamp = D.clamp, cleanGender = D.cleanGender, cleanHeroName = D.cleanHeroName, cloneCatalog = D.cloneCatalog,
        closeLetterPopup = D.closeLetterPopup, closeOrderPopup = D.closeOrderPopup, closeRelicPopup = D.closeRelicPopup, closeSkillBookPopup = D.closeSkillBookPopup,
        dmgNumber = D.dmgNumber, dogKit = D.dogKit, doorSpawnBump = D.doorSpawnBump, drawMinimap = D.drawMinimap, el = D.el, ensureChiefNpc = D.ensureChiefNpc,
        ensureRouter = D.ensureRouter, ensureWaypointUI = D.ensureWaypointUI, enterZoneDirect = D.enterZoneDirect, gainExp = D.gainExp, glbPath = D.glbPath,
        grantGear = D.grantGear, heirloomItem = D.heirloomItem, hudApi = D.hudApi, hydrateHdUi = D.hydrateHdUi, icoSvg = D.icoSvg,
        indoorCameraOverride = D.indoorCameraOverride, initHeroRig = D.initHeroRig, isNewZoneMode = D.isNewZoneMode, isRoadZone = D.isRoadZone, layoutHud = D.layoutHud,
        loadWaypointMod = D.loadWaypointMod, loop = D.loop, makeEmptyEquipped = D.makeEmptyEquipped, nowMs = D.nowMs, paintMinimap = D.paintMinimap,
        pickGearForRarity = D.pickGearForRarity, player = D.player, preloadKick = D.preloadKick, pushSkillInfo = D.pushSkillInfo, rarityKey = D.rarityKey,
        recalcStats = D.recalcStats, refreshHeirloomItem = D.refreshHeirloomItem, renderBag = D.renderBag, renderQuests = D.renderQuests, resizeZone3D = D.resizeZone3D,
        setHeroPortrait = D.setHeroPortrait, setWakeHudHidden = D.setWakeHudHidden, setZone = D.setZone, sfx = D.sfx, spawnDrop = D.spawnDrop,
        startWakeOpening = D.startWakeOpening, syncGoddessWorld = D.syncGoddessWorld, syncHeroEquipment = D.syncHeroEquipment, toast = D.toast, wakeSpot = D.wakeSpot,
        wired = D.wired, zoneBoundsNow = D.zoneBoundsNow, zoneTravel = D.zoneTravel;

    /* ────────── 이하: act1_combat.js 에서 이동한 원문 (기능·수치·문구·타이밍 변경 0) ────────── */
    /* ══════════════════════════════════════════════════════════════════════════
     * PR #844 — #4 자동 저장 · 이어하기 / #5 가벼운 사망 · 부활 (save_and_respawn.js)
     *  · autosave 이벤트: quest · upgrade · levelup · checkpoint · zone
     *  · 재접속 시 저장본이 있으면 「이어하기」 복원(직업이 같을 때) — 없으면 새로 시작
     *  · 사망 → 최근 모닥불/오두막 체크포인트 좌표로 HP/MP 풀 회복 복귀 · 장비/유품/골드 손실 0
     * ══════════════════════════════════════════════════════════════════════════ */
    var SAVE_UI = { last: null, count: 0, resumed: false, resumedAt: null, error: null, saveCount: 0, location: null };
    function itemByIdForSave(id) {
      if (!id) return null;
      if (id === 'heirloom') return heirloomItem();
      // Legacy ID-only saves may contain more than one copy of starter gear.
      if (Object.prototype.hasOwnProperty.call(GEAR_ITEMS, id)) return JSON.parse(JSON.stringify(GEAR_ITEMS[id]));
      if (typeof D.CATALOG_BY_ID !== 'undefined' && D.CATALOG_BY_ID[id] && typeof cloneCatalog === 'function') return cloneCatalog(id);
      return null;
    }
    function copyGear(item) {
      if (!item) return null;
      var record = JSON.parse(JSON.stringify(item));
      record.uid = gearUid(item);
      return record;
    }

    // Keep the ID-only fields for older clients. Reject inconsistent instance
    // records before changing any live stats, quest progress or inventory.
    function validateGear(records, equipped, backpack) {
      if (!records || records.v !== 1 || !records.equipped || !equipped ||
          !Array.isArray(records.backpack) || !Array.isArray(backpack) ||
          records.backpack.length !== backpack.length ||
          Object.keys(records.equipped).some(function (slot) { return EQUIP_SLOT_IDS.indexOf(slot) < 0; })) return false;
      var seen = new Set();
      function valid(item, id, slot) {
        if (slot && item === null && id === null) return true;
        if (!item || typeof id !== 'string' || !id || item.id !== id ||
            typeof item.uid !== 'string' || !item.uid.trim() || seen.has(item.uid) ||
            (item.itemUid && item.itemUid !== item.uid) ||
            EQUIP_SLOT_IDS.indexOf(item.slot) < 0 || (slot && item.slot !== slot)) return false;
        var template = GEAR_ITEMS && GEAR_ITEMS[id] || D.CATALOG_BY_ID && D.CATALOG_BY_ID[id];
        if (template && template.slot !== item.slot) return false;
        if (item.stats != null && (typeof item.stats !== 'object' || Array.isArray(item.stats) ||
            Object.values(item.stats).some(function (n) { return !Number.isFinite(n); }))) return false;
        seen.add(item.uid);
        return true;
      }
      return EQUIP_SLOT_IDS.every(function (slot) {
        return valid(records.equipped[slot], equipped[slot], slot);
      }) && records.backpack.every(function (item, i) { return valid(item, backpack[i], null); });
    }

    function saveSnapshot() {
      var W = wired();
      var eq = {}, gear = { v: 1, equipped: {}, backpack: S.backpack.map(copyGear) };
      EQUIP_SLOT_IDS.forEach(function (slot) {
        var item = copyGear(S.equipped[slot]);
        gear.equipped[slot] = item;
        eq[slot] = item ? item.id : null;
      });
      var pack = gear.backpack.map(function (item) { return item && item.id; });
      if (!validateGear(gear, eq, pack)) throw Error('invalid_gear_instances');
      return {
        v: 1, savedAt: Date.now(), classId: S.classId, gender: S.gender, heroName: S.heroName,
        level: S.level, exp: S.exp, gold: S.gold, hp: Math.ceil(S.hp), mp: Math.floor(S.mp),
        /* #60 요리 재료(rawMeat·herb·mushroom)까지 S.mats 전체를 저장 — 구버전 키(rustIron·roughLeather)는 향상 유지 */
        mats: (function () { var m = { rustIron: S.mats.rustIron || 0, roughLeather: S.mats.roughLeather || 0 }; for (var mk in S.mats) { if (mk !== 'rustIron' && mk !== 'roughLeather' && (S.mats[mk] | 0) > 0) m[mk] = S.mats[mk] | 0; } return m; })(),
        potions: { hp: S.potions.hp || 0, mp: S.potions.mp || 0 },
        heirloom: S.heirloom ? { stage: S.heirloom.stage } : null, upgraded: !!S.upgraded, letter: !!S.letter, kills: S.kills || 0,
        quest: S.quest.map(function (q) { return { count: q.count, done: !!q.done }; }),
        subQuest: S.subQuest.map(function (q) { return { id: q.id, count: q.count, done: !!q.done }; }),
        tracked: S.tracked || null,
        unlocked: { attack: !!S.unlocked.attack, skillBook: !!S.unlocked.skillBook, skill2: !!S.unlocked.skill2, ult: !!S.unlocked.ult },
        relic: S.relic || null, ultGauge: S.ultGauge || 0,
        /* 2026-12-28 #54·#55·#56 — 여신 각성/가호 버프 · 10단계 퀘스트 플래그 · 단서 · 정찰대장 보상 */
        goddess: { awakened: !!(S.goddess && S.goddess.awakened), buffUntil: (S.goddess && S.goddess.buffUntil) || 0 },
        q4Accepted: !!S.q4Accepted, q6Accepted: !!S.q6Accepted, pillarNotice: !!S.pillarNotice, act1Done: !!S.act1Done,
        storyClue: S.storyClue || null, skillBooks: (S.skillBooks || []).slice(), bossReward: S.bossReward || null,
        waypoints: { village: !!D.WPS.discovered.village, watchtower: !!D.WPS.discovered.watchtower, ardenOuter: !!D.WPS.ardenOuter },
        equipped: eq, backpack: pack, gearInstances: gear,
        stats: (W && W.stats && W.stats.serialize) ? W.stats.serialize() : null,
        respawn: (W && W.respawn && W.respawn.serialize) ? W.respawn.serialize() : null,
        /* #67 이어하기 — 마지막 저장 위치(존·좌표·방향) + 오두막/촌장집 진행 상태 */
        location: saveLocationSnapshot(),
        cabinState: { cinemaDone: !!INDOOR_STATE.cinemaDone, chestDone: !!INDOOR_STATE.chestDone, doorOpen: !!WORLD.INDOOR.doorOpen },
        chiefLetter: !!CHIEF_STATE.letterDone,
        /* #18·#58·#60 동행 강아지 · 요리 · 비밀상자 진행 */
        dogKitchen: (function () { var dkd = dogKit(); return dkd ? dkd.serialize() : null; })()
      };
    }
    /** 현재 진행 위치 스냅샷 — 타이틀 요약(지역) · ?mode=continue 복귀 좌표 단일 기준. */
    function saveLocationSnapshot() {
      try {
        var zid = null;
        if (A1.mode === 'indoor') zid = 'cabin';
        else if (A1.mode === 'chief') zid = 'chief_house';
        else if (A1.mode === 'outdoor') zid = 'village';
        else if (A1.mode === 'east') zid = 'east_field';
        else if (A1.mode === 'road') zid = D.EXT.zoneId || null;
        else if (A1.mode === 'inn') zid = 'inn';
        else if (A1.mode === 'well') zid = 'well_secret';
        else if (A1.mode === 'dungeon') zid = D.EXT.zoneId || null;
        return {
          zoneId: zid, mode: A1.mode || null,
          x: Math.round(player.x * 1000) / 1000, z: Math.round(player.z * 1000) / 1000, yaw: Math.round(player.yaw * 1000) / 1000,
          label: S.zoneName || null, zone: S.zone || null
        };
      } catch (e) { return null; }
    }
    function autosave(event) {
      var W = wired(); if (!W || !W.save) return null;
      try {
        var r = W.save.autosave(event, saveSnapshot());
        if (r && r.ok) { SAVE_UI.error = null; SAVE_UI.count = r.autoSaveCount || (SAVE_UI.count + 1); SAVE_UI.last = { event: event, savedAt: r.savedAt, labelKo: r.labelKo, autoSaveCount: r.autoSaveCount, bytes: r.bytes }; SAVE_UI.saveCount = SAVE_UI.count; }
        else if (r) {
          var firstFailure = !SAVE_UI.error;
          SAVE_UI.error = r.reason || 'save_failed';
          if (firstFailure && typeof toast === 'function') toast('저장하지 못했습니다. 브라우저 저장 공간과 권한을 확인하세요.');
        }
        return r;
      } catch (e) { SAVE_UI.error = String(e && e.message || e); return null; }
    }
    function applySavePayload(p) {
      if (!p || p.v !== 1) return false;
      if (p.classId && p.classId !== S.classId) return false;
      var gear = null;
      if (p.gearInstances !== undefined) {
        if (!validateGear(p.gearInstances, p.equipped, p.backpack)) return false;
        gear = JSON.parse(JSON.stringify(p.gearInstances));
      }
      var W = wired();
      if (p.level && p.level >= 1 && p.level <= CFG.MAX_LEVEL) S.level = p.level;
      if (Number.isFinite(p.exp)) S.exp = p.exp;
      if (Number.isFinite(p.gold)) S.gold = p.gold;
      if (p.mats) {
        S.mats.rustIron = Math.max(0, p.mats.rustIron || 0); S.mats.roughLeather = Math.max(0, p.mats.roughLeather || 0);
        for (var mk2 in p.mats) { if (mk2 !== 'rustIron' && mk2 !== 'roughLeather' && Number.isFinite(p.mats[mk2])) S.mats[mk2] = Math.max(0, p.mats[mk2] | 0); }
      }
      if (p.potions) { S.potions.hp = Math.max(0, p.potions.hp || 0); S.potions.mp = Math.max(0, p.potions.mp || 0); }
      S.heirloom = p.heirloom && p.heirloom.stage ? { stage: p.heirloom.stage } : null;
      S.upgraded = !!p.upgraded; S.letter = !!p.letter; S.kills = Number.isFinite(p.kills) ? p.kills : 0;
      if (Array.isArray(p.quest)) {
        if (p.quest.length === 4 && CFG.QUESTS.length === 10) {
          /* 구 4단계 저장 → #55 10단계 순차 퀘스트 이관 (0→0 · 3→1 · 1→3 · 2→6) */
          var oldMap = { 0: 0, 3: 1, 1: 3, 2: 6 };
          var oldQ = p.quest.slice();
          S.quest = CFG.QUESTS.map(function () { return { count: 0, done: false }; });
          Object.keys(oldMap).forEach(function (k) { var oi = +k, ni = oldMap[k], oq = oldQ[oi]; if (oq && oq.done) { S.quest[ni].done = true; S.quest[ni].count = CFG.QUESTS[ni].target; } });
          if (S.quest[0].done) { S.quest[1].done = true; S.quest[1].count = 1; CHIEF_STATE.letterDone = true; CHIEF_MEET.done = true; }
          if (S.quest[3].done) S.q4Accepted = true;
        } else {
          p.quest.forEach(function (q, i) { if (S.quest[i] && q) S.quest[i] = { count: q.count || 0, done: !!q.done }; });
        }
      }
      if (Array.isArray(p.subQuest)) p.subQuest.forEach(function (q, i) { if (S.subQuest[i] && q) S.subQuest[i] = { id: S.subQuest[i].id, count: q.count || 0, done: !!q.done }; });
      S.tracked = p.tracked || null;
      if (p.unlocked) S.unlocked = { attack: !!p.unlocked.attack, skillBook: !!p.unlocked.skillBook, skill2: !!p.unlocked.skill2, ult: !!p.unlocked.ult };
      S.relic = p.relic || null; S.ultGauge = Number.isFinite(p.ultGauge) ? p.ultGauge : 0;
      /* #54·#55·#56 복원 */
      if (p.goddess && typeof p.goddess === 'object') S.goddess = { awakened: !!p.goddess.awakened, buffUntil: Number(p.goddess.buffUntil) || 0 };
      if (S.quest[1] && S.quest[1].done) { CHIEF_STATE.letterDone = true; if (!CHIEF_MEET.done) { CHIEF_MEET.done = true; } }
      if (S.quest[2] && S.quest[2].done && !S.goddess.awakened) S.goddess.awakened = true;
      S.q4Accepted = !!p.q4Accepted || !!(S.quest[3] && S.quest[3].done);
      S.q6Accepted = !!p.q6Accepted || !!(S.quest[5] && (S.quest[5].done || S.quest[5].count > 0));
      S.pillarNotice = !!p.pillarNotice || !!(S.quest[1] && S.quest[1].done);
      S.act1Done = !!p.act1Done || !!(S.quest[9] && S.quest[9].done);
      S.storyClue = p.storyClue || null;
      S.skillBooks = Array.isArray(p.skillBooks) ? p.skillBooks.slice() : [];
      S.bossReward = p.bossReward || null;
      if (S.bossReward && S.bossReward.claimed) { D.EXT.east.bossIntroDone = true; D.EXT.east.bossDefeated = true; }
      if (p.waypoints) {
        D.WPS.discovered.village = !!p.waypoints.village; D.WPS.discovered.watchtower = !!p.waypoints.watchtower; D.WPS.ardenOuter = !!p.waypoints.ardenOuter;
        if (D.WPS.portals.village) { try { D.WPS.portals.village.setAwake(!!D.WPS.discovered.village, true); } catch (e) {} }
        if (D.WPS.portals.watchtower) { try { D.WPS.portals.watchtower.setAwake(!!D.WPS.discovered.watchtower, true); } catch (e2) {} }
      }
      if (gear) {
        S.equipped = gear.equipped;
        S.backpack = gear.backpack;
      } else if (p.equipped) {
        S.equipped = makeEmptyEquipped();
        EQUIP_SLOT_IDS.forEach(function (k) { var it = itemByIdForSave(p.equipped[k]); if (it && it.slot === k) S.equipped[k] = it; });
      }
      if (!gear && Array.isArray(p.backpack)) {
        S.backpack = [];
        p.backpack.forEach(function (id) { var it = itemByIdForSave(id); if (it) S.backpack.push(it); });
      }
      if (W && p.stats && W.playerStats && typeof W.playerStats.restorePlayerStats === 'function') {
        try { W.stats = W.playerStats.restorePlayerStats(p.stats, { maxLevel: CFG.MAX_LEVEL }); } catch (e) { /* noop */ }
      }
      if (W && W.respawn && p.respawn && typeof W.respawn.restore === 'function') { try { W.respawn.restore(p.respawn); } catch (e2) {} }
      /* 오두막·촌장집 진행 상태 복원(구버전 저장본에 없으면 기존 값 유지) */
      if (p.cabinState && typeof p.cabinState === 'object') {
        INDOOR_STATE.cinemaDone = !!p.cabinState.cinemaDone;
        INDOOR_STATE.chestDone = !!p.cabinState.chestDone;
        INDOOR_STATE.doorOpen = !!p.cabinState.doorOpen;
        try { if (WORLD.INDOOR) WORLD.INDOOR.doorOpen = INDOOR_STATE.doorOpen; } catch (e3) {}
        try { if (WORLD.setCabinChestOpen) WORLD.setCabinChestOpen(INDOOR_STATE.chestDone ? 1 : 0); } catch (e4) {}
      } else if (p.heirloom) { INDOOR_STATE.chestDone = true; INDOOR_STATE.cinemaDone = true; }
      if (p.chiefLetter !== undefined) CHIEF_STATE.letterDone = CHIEF_STATE.letterDone || !!p.chiefLetter;
      else if (p.letter) CHIEF_STATE.letterDone = true;
      if (CHIEF_STATE.letterDone && !CHIEF_MEET.done) CHIEF_MEET.done = true;
      /* #54 복원 직후 10단계 퀘스트 기준으로 여신 각성·빛기둥 상태 보정 */
      if (S.quest[2] && S.quest[2].done) S.goddess.awakened = true;
      recalcStats();
      S.hp = Math.min(S.maxHp, Math.max(1, Number.isFinite(p.hp) ? p.hp : S.maxHp));
      S.mp = Math.min(S.maxMp, Math.max(0, Number.isFinite(p.mp) ? p.mp : S.maxMp));
      if (!gear) refreshHeirloomItem();
      /* #18·#58·#60 동행 강아지 · 요리 · 비밀상자 복원 (없는 구버전 저장본이면 기존 상태 유지) */
      if (p.dogKitchen) { var dkr = dogKit(); if (dkr && dkr.restore) { try { dkr.restore(p.dogKitchen); } catch (e6) {} } }
      return true;
    }
    function initSave() {
      var W = wired(); if (!W || !W.save) return false;
      try {
        var r = W.save.resume();
        if (r && r.canResume && r.payload) {
          var ok = applySavePayload(r.payload);
          if (ok) {
            SAVE_UI.resumed = true; SAVE_UI.resumedAt = r.savedAt || null;
            SAVE_UI.location = (r.payload && r.payload.location && typeof r.payload.location === 'object') ? r.payload.location : null;
            attachWeapon(); syncHeroEquipment();
            if (typeof syncGoddessWorld === 'function') syncGoddessWorld();
            if (typeof recalcStats === 'function') recalcStats();
            toast(icoSvg('lantern') + ' 이어하기 — 저장된 여정을 이어갑니다 (Lv ' + S.level + ')' + (r.recovered ? ' · 백업 복구' : ''));
            return true;
          }
        }
      } catch (e) { SAVE_UI.error = String(e && e.message || e); }
      return false;
    }
    function finishRespawn() {
      var W = wired();
      /* 2026-12-28 — 연결 가도(노을 가도 · 성문 언덕길) 사망: 라우터 파이프라인으로 가도 입구에서 가벼운 부활 */
      if (A1.mode === 'road') {
        var rfid = D.EXT.zoneId || 'sunset_road';
        S.hp = S.maxHp; S.mp = S.maxMp; S.dead = false;
        try { if (W && W.respawn && W.respawn.respawn) { W.respawn.respawn({ hp: 0, maxHp: Math.ceil(S.maxHp), mp: 0, maxMp: Math.ceil(S.maxMp), x: player.x, z: player.z, yaw: player.yaw, gold: S.gold, dead: true, equipment: A1.equipmentSnapshot(), relics: S.relic ? [S.relic.id] : [], heirlooms: S.heirloom ? ['heirloom' + S.heirloom.stage] : [] }); } } catch (eR) {}
        if (rfid === 'gate_hill_road') zoneTravel('sunset_road', 'fromGateHill', { via: 'respawn' });
        else zoneTravel('east_field', 'fromSunsetRoad', { via: 'respawn' });
        player.group.position.set(player.x, WORLD.groundY(player.x, player.z), player.z);
        toast(icoSvg('lantern') + ' 가벼운 부활 — 연결 가도 입구에서 다시 일어났다 · 장비 · 유품 · 골드 손실 0');
        autosave('checkpoint');
        A1.updateHud();
        return;
      }
      var rx = 2, rz = 2.5, ry = 0, cp = null, rb = null;
      if (W && W.respawn && W.respawn.respawn) {
        try {
          var pObj = { hp: 0, maxHp: Math.ceil(S.maxHp), mp: 0, maxMp: Math.ceil(S.maxMp), x: player.x, z: player.z, yaw: player.yaw, gold: S.gold, dead: true,
            equipment: A1.equipmentSnapshot(), relics: S.relic ? [S.relic.id] : [], heirlooms: S.heirloom ? ['heirloom' + S.heirloom.stage] : [] };
          rb = W.respawn.respawn(pObj);
          if (rb && rb.ok) {
            cp = rb.checkpoint; rx = pObj.x; rz = pObj.z;
            S.hp = S.maxHp; S.mp = S.maxMp;
            if (typeof pObj.yaw === 'number') player.yaw = pObj.yaw;
            if (cp.zone === 'east_field' && A1.mode !== 'east') enterZoneDirect('east_field', { x: rx, z: rz, yaw: player.yaw, spawnTag: 'safe_camp_respawn' }, { zoneName: '모닥불 야영지', zoneSub: '등불 안전지대 — 숨을 고르고 다시 일어섰다' });
            else if (cp.zone === 'village' && A1.mode !== 'outdoor') enterZoneDirect('village', { x: rx, z: rz, yaw: player.yaw, spawnTag: 'town_portal_return' }, { zoneName: '작은 고향 마을', zoneSub: '모닥불이 덥혀 주는 광장' });
          }
        } catch (e) { SAVE_UI.error = String(e && e.message || e); rb = null; }
      }
      if (!rb || !rb.ok) { rx = 2; rz = 2.5; cp = null; if (A1.mode === 'east') { rx = 68.6; rz = -1.4; } }
      ry = (A1.mode === 'outdoor' || A1.mode === 'east') ? WORLD.groundY(rx, rz) : 0;
      player.x = rx; player.z = rz;
      player.group.position.set(rx, ry, rz);
      player.group.rotation.z = 0;
      doorSpawnBump();   /* 부활 스폰 세대 — 문 재무장 재판정 */
      if (cp && cp.zone === 'east_field') setZone('east', '모닥불 야영지', '등불 안전지대 — 숨을 고르고 다시 일어섰다');
      else if (A1.mode === 'east') setZone('east', '모닥불 야영지', '등불 안전지대 — 숨을 고르고 다시 일어섰다');
      else setZone('village', '작은 고향 마을', '모닥불이 덥혀 주는 광장');
      toast(icoSvg('lantern') + ' 가벼운 부활 — ' + (cp ? cp.nameKo : '모닥불') + ' · 장비 · 유품 · 골드 손실 0');
      autosave('checkpoint');
      A1.updateHud();
    }
    A1.saveNow = function () { return autosave('manual'); };
    A1.economySnapshot = saveSnapshot;
    A1.saveState = function () {
      var W = wired();
      var st = null; try { st = W && W.save ? W.save.getState() : null; } catch (e) {}
      return { last: SAVE_UI.last, count: SAVE_UI.count, resumed: SAVE_UI.resumed, resumedAt: SAVE_UI.resumedAt, error: SAVE_UI.error, save: st,
        bootMode: BOOT_MODE, location: SAVE_UI.location, restored: BOOT_SAVE_META.restored === true,
        restoredZone: BOOT_SAVE_META.zoneId || null, restoredPos: BOOT_SAVE_META.restored ? { x: BOOT_SAVE_META.x, z: BOOT_SAVE_META.z } : null, restoreReason: BOOT_SAVE_META.reason || null, keptSave: BOOT_SAVE_META.keptSave || null };
    };
    A1.respawnState = function () {
      var W = wired(); var st = null; try { st = W && W.respawn ? W.respawn.getState() : null; } catch (e) {}
      return st;
    };
    A1.simulateDeath = function () { if (S.dead) return false; S.hp = 0; S.dead = true; S.deadT = 0.25; var W = wired(); if (W && W.respawn) { try { W.respawn.die({ hp: 0, maxHp: S.maxHp, mp: S.mp, maxMp: S.maxMp, x: player.x, z: player.z, yaw: player.yaw, gold: S.gold, equipment: A1.equipmentSnapshot(), relics: S.relic ? [S.relic.id] : [], heirlooms: S.heirloom ? ['heirloom' + S.heirloom.stage] : [] }); } catch (e) {} } return true; };

    /* ══════════════════════════════════════════════════════════════════════════
     * #67 첫 화면 [이어하기] / [새로 시작하기] — ?mode=continue / ?mode=new 분기
     *  · mode=continue : 저장본을 실제 위치·레벨·장비·퀘스트 그대로 복원(기상 컷신 Skip → 마지막 저장 위치 복귀)
     *  · mode=new      : 기존 저장 초기화 후 새 여정 — 오두막 침대 기상부터 (저장본이 남은 재로드면 초기화하지 않고 위치 복원)
     *  · mode 없음(기존 링크·QA) : 저장본의 location 이 있으면 그 자리로 복원, 없을 때만 침대 기상
     *  (2026-12-28 — 페이지 재로드·링크 재열기 때 오두막 침대로 되돌아가던 문제 수정) */
    var BOOT_MODE = null;
    var BOOT_SAVE_META = { mode: null, active: false, restored: false, zoneId: null, x: null, z: null, yaw: null, reason: null, keptSave: null };
    var ZONE_RESTORE_META = {
      cabin: { name: '외진 오두막', sub: '아버지가 남긴 집 — 등불 하나가 켜져 있다' },
      village: { name: '작은 고향 마을', sub: '여관 · 대장간 · 우물 · 모닥불 — 언젠가 성채가 될 내 터전' },
      chief_house: { name: '촌장집', sub: '촌장의 서재 — 벽난로와 아덴 지도가 놓인 방' },
      east_field: { name: '동쪽 초보 사냥터', sub: '초원 입구 → 소나무 숲 언덕 → 낡은 망루 폐허' },
      inn: { name: '여관 「잿빛 멧돼지」', sub: '강돌 벽난로 · 긴 참나무 바 · 2층 다락 침대에서 푹 쉬기' },
      well_secret: { name: '우물 지하 비밀 수로', sub: '젖은 돌벽과 얕은 물결 — 우물 사다리 · 여관 비밀 계단 · 깊숙한 철문' },
      dungeon_wolf: { name: '버려진 늑대 굴', sub: '천장 채광 구멍 · 지하 개울 · 뿌리 아치' },
      dungeon_ore: { name: '숨겨진 광맥 굴', sub: '목재 지지대 · 곡선 광차 레일 · 푸른 마석 광맥' },
      dungeon_crypt: { name: '잊혀진 지하 묘지', sub: '고딕 아치 열주 회랑 · 깨진 석관 · 푸른 달빛 제단' },
      sunset_road: { name: '① 노을 가도', sub: '망루 너머 황혼의 완만한 흙길 — 부서진 교역 마차 · 전령의 흔적 · 강줄기 합류' },
      gate_hill_road: { name: '② 성문 언덕길', sub: '완만한 돌길 언덕 — 왕실 화로와 깃발 · 남쪽 아래 강줄기 · 원경 아덴 내성과 대성당' }
    };
    var CONTINUE_ZONE_ORDER = ['cabin', 'village', 'chief_house', 'east_field', 'sunset_road', 'gate_hill_road', 'inn', 'well_secret', 'dungeon_wolf', 'dungeon_ore', 'dungeon_crypt'];

    /** [새로 시작하기] — 기존 저장(메인 + .bak + 구 라우터 상태) 초기화 */
    function clearSaveForNewStart() {
      var W2 = wired();
      var cleared = W2 && W2.resetAct1Journey ? W2.resetAct1Journey() : null;
      if (!cleared || !cleared.ok) return false;
      try { localStorage.removeItem('act1_world_router_state_v1'); } catch (e) {}
      window.dispatchEvent(new Event('act1-journey-reset'));
      SAVE_UI.resumed = false; SAVE_UI.resumedAt = null; SAVE_UI.location = null;
      return true;
    }
    function zoneMetaForRestore(zoneId) {
      var z = null;
      try { if (D.EXT.router && D.EXT.router.getZone) z = D.EXT.router.getZone(zoneId); } catch (e) {}
      if (!z) { try { if (D.EXT.routerMod && D.EXT.routerMod.getZone) z = D.EXT.routerMod.getZone(zoneId); } catch (e2) {} }
      if (z && z.name) return { name: z.name, sub: z.sub || '' };
      return ZONE_RESTORE_META[zoneId] || ZONE_RESTORE_META.village;
    }
    function continueBounds(zoneId) {
      if (zoneId === 'cabin') return { minX: -2.80, maxX: 2.80, minZ: -2.32, maxZ: 2.32 };
      if (zoneId === 'chief_house') return { minX: -3.54, maxX: 3.54, minZ: -2.94, maxZ: 2.94 };
      if (zoneId === 'village') return { minX: -53, maxX: 45, minZ: -41, maxZ: 39 };
      if (zoneId === 'east_field') return D.ZONE_BOUNDS.east || { minX: 2.6, maxX: 133, minZ: -30, maxZ: 28 };
      if (isRoadZone(zoneId)) return D.ZONE_BOUNDS[zoneId] || D.ZONE_BOUNDS.sunset_road;
      return D.ZONE_BOUNDS[zoneId] || null;
    }
    function continueDefaultSpawn(zoneId) {
      if (zoneId === 'cabin') { var wk = wakeSpot(); return { x: wk.x, z: wk.z, yaw: wk.yaw }; }
      if (zoneId === 'chief_house') {
        try { var an = WORLD.getChiefAnchors ? WORLD.getChiefAnchors() : null; if (an && an.spawn) return an.spawn; } catch (e) {}
        return { x: 2.82, z: 1.52, yaw: -2.59 };
      }
      if (zoneId === 'village') return { x: 0.0, z: 4.2, yaw: Math.PI };
      if (zoneId === 'east_field') return { x: 68.6, z: -1.4, yaw: 2.0707963267948966 };
      if (zoneId === 'sunset_road') return { x: 5.2, z: 2.19, yaw: Math.PI / 2 };
      if (zoneId === 'gate_hill_road') return { x: 5.2, z: 2.71, yaw: Math.PI / 2 };
      try {
        if (D.EXT.routerMod && typeof D.EXT.routerMod.resolveSpawn === 'function') {
          var sp = D.EXT.routerMod.resolveSpawn(zoneId, 'default');
          if (sp && sp.ok) return { x: sp.x, z: sp.z, yaw: sp.yaw || 0 };
        }
      } catch (e2) {}
      return { x: 0, z: 0, yaw: Math.PI };
    }
    /** 저장 payload.location(＋구버전 폴백: respawn 체크포인트)으로 복귀 대상 결정 */
    function resolveContinueTarget() {
      var loc = SAVE_UI.location;
      var zoneId = (loc && typeof loc.zoneId === 'string' && CONTINUE_ZONE_ORDER.indexOf(loc.zoneId) !== -1) ? loc.zoneId : null;
      if (!zoneId) {
        var cp = null, W2 = wired();
        try { var rs = W2 && W2.respawn ? W2.respawn.getState() : null; cp = rs && rs.activeCheckpoint ? rs.activeCheckpoint.id : null; } catch (e) {}
        zoneId = cp === 'village_bonfire' ? 'village' : (cp === 'safe_camp_bonfire' ? 'east_field' : 'cabin');
      }
      var x = null, z = null, yaw = null;
      if (loc && loc.zoneId === zoneId && Number.isFinite(Number(loc.x)) && Number.isFinite(Number(loc.z))) {
        x = Number(loc.x); z = Number(loc.z);
        yaw = Number.isFinite(Number(loc.yaw)) ? Number(loc.yaw) : null;
        var b = continueBounds(zoneId);
        if (b) { x = clamp(x, b.minX, b.maxX); z = clamp(z, b.minZ, b.maxZ); }
      }
      if (x == null || z == null) {
        var def = continueDefaultSpawn(zoneId); x = def.x; z = def.z;
        if (yaw == null) yaw = def.yaw;
      }
      return { zoneId: zoneId, x: x, z: z, yaw: yaw == null ? Math.PI : yaw };
    }
    function finishContinueUi(zoneId, x, z, yaw) {
      WAKE.active = false; WAKE.done = true; WAKE.skipped = true; WAKE.skipSource = 'continue'; WAKE.phase = 'done';
      A1.openingState = 'free';
      setWakeHudHidden(false);
      var eye = document.getElementById('a1WakeEye'); if (eye) eye.style.opacity = '0';
      try { if (player.heroRig && player.heroRig.setWakePose) player.heroRig.setWakePose(null); } catch (e) {}
      var gy = (A1.mode === 'indoor' || A1.mode === 'chief') ? 0 : (WORLD.groundY ? WORLD.groundY(x, z) : 0);
      player.x = x; player.z = z; player.yaw = yaw;
      if (player.group) {
        player.group.rotation.order = 'YXZ';
        player.group.rotation.set(0, yaw, 0);
        player.group.position.set(x, gy, z);
        player.group.rotation.order = 'XYZ';
      }
      doorSpawnBump();   /* 이어하기 스폰 세대 — 문 재무장 재판정 */
      BOOT_SAVE_META.restored = true; BOOT_SAVE_META.zoneId = zoneId;
      BOOT_SAVE_META.x = Math.round(x * 100) / 100; BOOT_SAVE_META.z = Math.round(z * 100) / 100; BOOT_SAVE_META.yaw = Math.round(yaw * 100) / 100;
      D.zoneTimer = 2.6; var zb = el('a1Zone'); if (zb) zb.style.opacity = '1';
      A1.updateHud(); if (A1.drawMinimap) A1.drawMinimap();
      toast(icoSvg('lantern') + ' 이어하기 — 저장된 여정을 이어갑니다 (Lv ' + S.level + ')');
      A1.continueRestore = { done: true, zoneId: zoneId, x: BOOT_SAVE_META.x, z: BOOT_SAVE_META.z, yaw: BOOT_SAVE_META.yaw };
    }
    /** 저장 payload.location 으로 실제 위치 복원이 가능한가 (마을·사냥터·가도·여관·던전·오두막·촌장집) */
    function saveLocationRestorable() {
      var loc = SAVE_UI.location;
      return !!(loc && typeof loc === 'object' && typeof loc.zoneId === 'string' && CONTINUE_ZONE_ORDER.indexOf(loc.zoneId) !== -1);
    }
    /** ?mode=continue — 기상 컷신 없이 마지막 저장 위치(존·좌표)로 복귀. 완료 후 done() 호출 */
    function restoreContinueJourney(done) {
      var tgt = resolveContinueTarget();
      var zoneId = tgt.zoneId, meta = zoneMetaForRestore(zoneId);
      function fallbackVillage(reason) {
        BOOT_SAVE_META.reason = reason || 'fallback_village';
        try { WORLD.exitToOutdoor(player.group); } catch (e0) {}
        if (player.heroRig && player.heroRig.setScene) { try { player.heroRig.setScene(WORLD.scene); } catch (e1) {} }
        A1.mode = 'outdoor'; A1.doorOpening = false;
        var vm = zoneMetaForRestore('village');
        setZone('village', vm.name, vm.sub);
        try { syncGoddessWorld(); } catch (e9) {}
        finishContinueUi('village', 0.0, 4.2, Math.PI);
        done();
      }
      if (zoneId === 'cabin') {
        A1.mode = 'indoor';
        if (player.group && player.group.parent !== WORLD.INDOOR.scene) { try { WORLD.enterIndoor(player.group); } catch (e) {} }
        if (player.heroRig && player.heroRig.setScene) { try { player.heroRig.setScene(WORLD.INDOOR.scene); } catch (e2) {} }
        setZone('cabin', meta.name, meta.sub);
        finishContinueUi('cabin', tgt.x, tgt.z, tgt.yaw);
        done();
        return;
      }
      if (zoneId === 'chief_house') {
        try { if (WORLD.enterChiefHouse) WORLD.enterChiefHouse(player.group); } catch (e3) {}
        if (player.heroRig && player.heroRig.setScene) { try { player.heroRig.setScene(WORLD.INDOOR.scene); } catch (e4) {} }
        A1.mode = 'chief'; CHIEF_STATE.visits = Math.max(1, CHIEF_STATE.visits);
        setZone('chiefHouse', meta.name, meta.sub);
        finishContinueUi('chief_house', tgt.x, tgt.z, tgt.yaw);
        done();
        return;
      }
      if (zoneId === 'village') {
        try { WORLD.exitToOutdoor(player.group); } catch (e5) {}
        if (player.heroRig && player.heroRig.setScene) { try { player.heroRig.setScene(WORLD.scene); } catch (e6) {} }
        A1.mode = 'outdoor'; A1.doorOpening = false;
        setZone('village', meta.name, meta.sub);
        /* 2026-12-28 — 복원 직후 여신(각성)·빛기둥(강림 전) 존재 상태를 outdoor 기준으로 다시 맞춘다 */
        try { syncGoddessWorld(); } catch (e7) {}
        finishContinueUi('village', tgt.x, tgt.z, tgt.yaw);
        done();
        return;
      }
      /* 동쪽 사냥터 · 여관 · 우물 비밀 수로 · 던전 — 씬 로드 후 단일 파이프라인(enterZoneDirect)으로 복귀 */
      applyZoneScene(zoneId).then(function (ok) {
        if (!ok) { fallbackVillage('scene_unavailable'); return; }
        enterZoneDirect(zoneId, { x: tgt.x, z: tgt.z, yaw: tgt.yaw, spawnTag: 'continue' }, { zoneName: meta.name, zoneSub: meta.sub });
        finishContinueUi(zoneId, tgt.x, tgt.z, tgt.yaw);
        done();
      }, function () { fallbackVillage('scene_error'); });
    }

    /* ------------------------------------------------------ 부트 */
    function retrySaveBoot(reason) {
      SAVE_UI.error = reason;
      var sub = document.querySelector('#a1Boot .boot-card span');
      if (sub) sub.textContent = '저장 기록을 확인할 수 없습니다. 기존 여정은 유지됩니다.';
      var retry = el('a1BootRetry');
      if (retry) {
        retry.classList.remove('a1-hidden');
        retry.onclick = function () { location.reload(); };
      }
    }
    function boot() {
      try {
        var params = new URLSearchParams(location.search);
        var modeParam = (params.get('mode') || '').toLowerCase();
        BOOT_MODE = (modeParam === 'continue' || modeParam === 'new') ? modeParam : null;
        BOOT_SAVE_META.mode = BOOT_MODE;
        /* 2026-12-28 — [새로 시작하기] 초기화는 '저장본이 없을 때'만.
         *  여정을 시작한 뒤 실기기에서 페이지가 다시 로드되면(메모리 부족·크래시·탭 재열기) URL 은 여전히 ?mode=new —
         *  예전에는 이때 저장본을 지우고 오두막 침대 기상으로 되돌렸다(“초코여신 영상 끝나니 오두막 침대로 돌아가던” 원인).
         *  정상 [새로 시작하기]는 index.html startNewJourney() 가 먼저 clearAct1Save() 로 저장본을 지운 뒤 넘어온다 —
         *  그래서 여기서 저장본이 남아 있다는 건 '이미 시작한 여정의 재로드'다. 지우지 않고 그 자리를 복원한다. */
        var resume = null;
        try { resume = wired().save.resume(); } catch (eN) {}
        if (!resume || resume.reason === 'read_failed') return retrySaveBoot('save_unconfirmed');
        var savedHint = resume.canResume ? resume.payload : null;
        if (savedHint && savedHint.gearInstances !== undefined &&
            !validateGear(savedHint.gearInstances, savedHint.equipped, savedHint.backpack)) {
          return retrySaveBoot('invalid_gear_instances');
        }
        if (BOOT_MODE === 'new') {
          if (savedHint) BOOT_SAVE_META.keptSave = 'existing-save';
          else if (!resume.shouldReset || !clearSaveForNewStart()) return retrySaveBoot('reset_failed');
        }
        var cls = (params.get('class') || (savedHint && savedHint.classId) || 'warrior').toLowerCase();
        if (!CFG.CLASSES[cls]) cls = 'warrior';
        S.classId = cls;
        /* 노을 절벽에서 고른 성별(m|f) · 이름 — URL 쿼리 그대로 오두막 실내 모험자로 시작 */
        S.gender = cleanGender(params.get('gender') || (savedHint && savedHint.gender));
        S.heroName = cleanHeroName(params.get('name') || (savedHint && savedHint.heroName));
        if (params.get('act1qa') === '1') S.qaFast = true;

        var c = CFG.CLASSES[cls];
        recalcStats();
        S.hp = S.maxHp; S.mp = S.maxMp;

        var canvas = el('a1Canvas');
        if (window.Act1Audio && window.Act1Audio.init) window.Act1Audio.init();
        WORLD.build(canvas);
        bindInput(canvas);

        /* 플레이어 캐릭터(절차적 슬림 메쉬는 폴백으로만 보관) — 2026-12-26 1탄 IMG_3625:
         *  "오두막에서 더미가 나오네" → 회색 절차 더미를 화면에 절대 보이지 않는다.
         *  실제 Mixamo 주인공이 준비될 때까지 부트 로딩 화면을 유지하고, 준비된 순간에만 침대 기상 오프닝을 연다. */
        var fig = WORLD.buildFigure({ cloth: c.cloth, cloak: c.cloth, skin: '#caa27e', trim: c.trim, gender: S.gender });
        fig.visible = false;   // 회색 절차 더미 — 오두막·오프닝에서 노출 금지
        player.group = new T.Group();
        player.group.add(fig);
        player.fig = fig; player.dummy = fig;
        WORLD.INDOOR.scene.add(player.group);
        attachWeapon();
        if (WORLD.setIndoorCamOverride) WORLD.setIndoorCamOverride(indoorCameraOverride);
        if (WORLD.setChiefMeetCam) WORLD.setChiefMeetCam(chiefMeetCamOverride);
        initHeroRig();   // 실제 3D 기사(Mixamo 17종 · viewer-apose ?v=12) 비동기 장착 — 준비되면 onHeroReady → finishBoot

        WORLD.enterIndoor(player.group);
        /* ① 침대 기상 클로즈업 시작 위치(침대 위 누운 자세) — 2026-12-27 부터는 root 강체 회전 없이
         *    rig.setWakePose(관절 델타 + 골반 위치)로 누운 자세를 만든다. 부트 로딩 동안은 그룹=누운 앵커(2.325, −0.52)·yaw 0 */
        player.x = WAKE_CH.gx[0][1]; player.z = WAKE_CH.gz[0][1]; player.yaw = 0;
        player.group.position.set(WAKE_CH.gx[0][1], 0, WAKE_CH.gz[0][1]);
        player.group.rotation.order = 'YXZ';
        player.group.rotation.set(0, 0, 0);
        A1.mode = 'indoor';

        /* 몬스터 스폰 — 2026-12-26: 마을 안전지대(지붕·하늘 위 공중부양 회색 임시 몹) 스폰 폐지.
         * 사냥터 전투 몹은 동쪽 사냥터 존 진입 시 spawnEastMobs() 가 EF SPAWNS.monsters 로 스폰한다. */

        /* HUD 표시 — 2탄 투명 UI: 좌상단 주인공 얼굴 초상화 · 우상단 상단 메뉴 5버튼(#773 컬러 아이콘) + 소리 + 미니맵 · 하단 조이스틱/썸 팬 */
        el('a1ClassName').textContent = c.name;
        el('a1WeapName').textContent = CFG.HEIRLOOM[cls][0].name;
        if (el('a1HeroName')) el('a1HeroName').textContent = S.heroName;
        if (el('a1Gender')) el('a1Gender').textContent = S.gender === 'f' ? '여성' : '남성';
        if (el('a1Emblem')) el('a1Emblem').setAttribute('aria-label', S.heroName + ' · ' + c.name);
        document.body.dataset.heroName = S.heroName;
        document.body.dataset.gender = S.gender;
        bindFlashback();
        /* 2026-12-27 — 유품 팝업 실사 아이콘 선로딩(팝업이 열리는 순간 빈 스테이지 0) */
        try { var preHeirIcon = new Image(); preHeirIcon.src = glbPath(D.HEIRLOOM_GLB[cls] || 'wpn-longsword') + '?v=1'; } catch (e) { /* noop */ }
        /* #80 촌장 3D 클로즈업 대사창 — 다음 대사·건너뛰기 */
        if (el('a1ChiefDlgNext')) el('a1ChiefDlgNext').addEventListener('click', function (e) { if (e) e.stopPropagation(); chiefDlgAdvance('next'); });
        if (el('a1ChiefDlgBox')) el('a1ChiefDlgBox').addEventListener('click', function (e) { if (e && e.target && e.target.closest && e.target.closest('#a1ChiefDlgSkip')) return; chiefDlgAdvance('tap'); });
        if (el('a1ChiefDlgSkip')) el('a1ChiefDlgSkip').addEventListener('click', function (e) { if (e) e.stopPropagation(); chiefDlgSkip(); });
        /* 촌장님 「아버지의 편지」 팝업 버튼(수령) — 열기 전에 바인딩 */
        if (el('letterOk')) el('letterOk').addEventListener('click', function () { closeLetterPopup(true); });
        if (el('a1LetterPop')) el('a1LetterPop').addEventListener('click', function (e) { if (e.target === el('a1LetterPop')) closeLetterPopup(true); });
        /* 2026-12-26 — 「아버지의 기본 기술서」(9시 주력 스킬 해금) · 《여신의 등불》(12시 필살기 점화) 팝업 버튼 */
        if (el('skillBookOk')) el('skillBookOk').addEventListener('click', function () { closeSkillBookPopup(true); });
        if (el('a1SkillBookPop')) el('a1SkillBookPop').addEventListener('click', function (e) { if (e.target === el('a1SkillBookPop')) closeSkillBookPopup(true); });
        if (el('orderOk')) el('orderOk').addEventListener('click', function () { closeOrderPopup(); });
        if (el('a1OrderPop')) el('a1OrderPop').addEventListener('click', function (e) { if (e.target === el('a1OrderPop')) closeOrderPopup(); });
        if (el('relicOk')) el('relicOk').addEventListener('click', function () { closeRelicPopup(); });
        if (el('a1RelicPop')) el('a1RelicPop').addEventListener('click', function (e) { if (e.target === el('a1RelicPop')) closeRelicPopup(); });
        bindOpeningReplay();   /* #73 — 오프닝 다시 보기 오버레이 버튼 */
        /* 직업별 강공격 스킬 아이콘 */
        var heavyIco = { warrior: 'flame', mage: 'flame', rogue: 'daggers', ranger: 'bow' }[cls] || 'flame';
        var hv = el('tHeavy');
        if (hv) {
          var hi = hv.querySelector('[data-ico]');
          if (hi) hi.setAttribute('data-ico', heavyIco);
        }
        /* 정적 HTML 의 data-ico 자리들(동전·회피·공격·상호작용·강화·소리)에 SVG 실루엣 주입 */
        Array.prototype.forEach.call(document.querySelectorAll('[data-ico]'), function (node) {
          node.innerHTML = icoSvg(node.getAttribute('data-ico'));
        });
        var isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
        D.TOUCH_UI = !!isTouch;
        document.body.classList.toggle('a1-touch', isTouch);
        /* 2탄 — 초상화 + PR #773 컬러 상단 메뉴 아이콘 + PR #770 직위 레벨 뱃지 */
        hydrateHdUi();
        setHeroPortrait();
        el('a1Zone').classList.remove('a1-hidden');
        /* HUD v3(PR #806) — 초상화·미니맵 페인터·레이아웃·상태를 mountHudV3 인스턴스(A1Hud)로 일원화 */
        var h0 = hudApi();
        if (h0) { h0.setMinimapPainter(paintMinimap); h0.setPortrait('./assets/portraits/act1-hero-' + S.classId + '-' + (S.gender === 'f' ? 'f' : 'm') + '.jpg'); if (h0.setSkillIcons) h0.setSkillIcons(CLASS_SKILL_ICONS[S.classId] || CLASS_SKILL_ICONS.warrior); pushSkillInfo(true); }
        /* 탐험 퀵슬롯(4번칸) = 주인공 개인 귀환 포탈(PR #821) — 푸른 차원 균열 문양 */
        if (h0 && h0.setSlots) {
          /* 탐험 퀵슬롯 4·5번 — 2026-12-28:
           *  4번 = 주인공 개인 귀환 포탈 → #59 전용 푸른 소용돌이 포탈 아이콘(assets/skills/portal_return.png)
           *  5번 = 군마 호루라기(소환·탑승·하차) → 야생 군마(b20-wild-dappled-horse.png) */
          var portalIco = '<img class="hv3-slot__img" src="./assets/skills/portal_return.png" alt="" aria-hidden="true" draggable="false">';
          var whistleIco = '<img class="hv3-slot__img" src="./assets/icons/glb/b20-wild-dappled-horse.png" alt="" aria-hidden="true" draggable="false">';
          var sl = []; for (var si = 0; si < 8; si++) sl.push(null);
          sl[4] = { icon: portalIco, count: '' };
          sl[5] = { icon: whistleIco, count: '' };   /* 탐험 슬롯 5번 — 군마 호루라기(소환·탑승·하차) PR #843-3 */
          h0.setSlots(sl);
        }

        /* #18·#58·#60 동행 강아지 · 숨은 비밀상자 · 심플 요리 모듈 초기화 (act1_dog_kitchen.js — initSave 보다 먼저) */
        (function initDogKitchen() {
          var dk = dogKit(); if (!dk || !dk.init) return;
          try {
            dk.init({
              THREE: T,
              getScene: function () { return WORLD.scene; },
              groundY: function (x, z) { return (A1.mode === 'outdoor' || isNewZoneMode(A1.mode)) ? WORLD.groundY(x, z) : 0; },
              getBounds: function () { return zoneBoundsNow(); },
              getPlayer: function () { return player; },
              getS: function () { return S; },
              getMode: function () { return A1.mode; },
              getZoneId: function () { return D.EXT.zoneId; },
              getCampfire: function () { return WORLD.campfirePos || { x: 1.45, z: 0.75 }; },
              isBusy: function () {
                try {
                  if (WAKE.active || CHEST_CINE.active || FLASH.active || A1.bagOpen || LETTER_POP.open || NPC_TALK.open || SKILLBOOK_POP.open || RELIC_POP.open || D.NOTE_POP.open || S.dead) return true;
                  var c0 = (window.ACT1_HOOKS && window.ACT1_HOOKS.cinemaState) ? window.ACT1_HOOKS.cinemaState() : null;
                  if (c0 && c0.active) return true;
                  var pop = el('a1ItemPop'); if (pop && !pop.classList.contains('a1-hidden')) return true;
                } catch (e) {}
                return false;
              },
              toast: toast, sfx: sfx, floatText: dmgNumber, autosave: autosave, recalc: recalcStats,
              grantGear: function (id) { var it = cloneCatalog(id); return it ? grantGear(it) : null; },
              /* #57 (2026-12-28) — 숨은 비밀상자 보상 = 상자 등급 = 장비 등급 (DROP_BALANCE.secretChest 단일 표 조회) */
              pickGearForRarity: function (rk, rng) { return pickGearForRarity(rk, rng); },
              gearInfo: function (id) { var it = D.CATALOG_BY_ID[id]; return it ? { id: it.id, name: it.name, rarity: rarityKey(it.rarity), glb: it.glb || null } : null; },
              gainExp: gainExp, spawnDrop: spawnDrop,
              updateHud: function () { A1.updateHud(); },
              refreshBag: function () { if (A1.bagOpen) renderBag(); },
              hud: hudApi
            });
          } catch (e) { A1._dogKitError = String(e && e.stack || e); }
        })();

        layoutHud();
        A1.updateHud();
        renderQuests();
        drawMinimap();
        checkLayout();
        setZone('cabin', '외진 오두막', '아버지가 남긴 집 — 등불 하나가 켜져 있다');
        /* 2026-12-26 1막 본편 개통 — 단일 월드 라우터(act1_world_router.js) 부트 + 마을 촌장님.glb 준비 */
        ensureRouter();
        /* #65 이동 포탈(웨이포인트) 모듈·UI 미리 준비 — 첫 발걸음에 깨어나는 연출이 바로 뜨게 */
        ensureWaypointUI();
        loadWaypointMod();
        try { window.addEventListener('resize', function () { resizeZone3D(); }); } catch (e) {}
        if (WORLD.village && WORLD.village.town) ensureChiefNpc();

        /* PR #844 #4 자동 저장 · 이어하기 — 저장본이 있으면(직업 동일) 부트 직후 복원 */
        initSave();
        /* #54 — 부트 직후 여신/빛기둥 존재 상태를 스토리 기준(잠김 → 비노출 · 잠든 성소)으로 맞춘다 */
        syncGoddessWorld();
        /* 2026-12-26 1탄 — 실제 Mixamo 주인공이 준비될 때까지 부트 화면을 유지하고, 준비되면 부드럽게 페이드아웃하며 침대 기상 오프닝 */
        beginBootWait();
        requestAnimationFrame(loop);
      } catch (e) {
        A1._bootError = String(e && (e.stack || e.message) || e);
        var bc = document.querySelector('#a1Boot .boot-card b');
        if (bc) bc.textContent = '시작 실패: ' + A1._bootError;
      }
    }

    /* ── 2026-12-26 1탄(IMG_3625) — 부트 로딩 보호: 회색 더미 대신 부트 화면 → 실제 Mixamo 주인공이 ready 인 순간만 오프닝 시작 ── */
    var BOOTWAIT = { active: false, timer: 0, t0: 0, done: false, reason: null, errShown: false };
    function hideBootScreen() {
      var boot = el('a1Boot');
      if (boot) {
        boot.classList.add('is-leaving');
        setTimeout(function () { boot.classList.add('a1-hidden'); boot.classList.remove('is-leaving'); }, 480);
      }
    }
    function finishBoot(reason) {
      if (BOOTWAIT.done) return;
      BOOTWAIT.done = true; BOOTWAIT.active = false; BOOTWAIT.reason = reason || 'hero-ready';
      clearInterval(BOOTWAIT.timer); BOOTWAIT.timer = 0;
      A1.booted = true;
      A1.bootReadyAt = nowMs();
      /* 2026-12-28 — 이어하기 복원 조건: mode=continue 뿐 아니라, 저장본에 마지막 위치(location)가 남아 있으면
       *  어떤 URL 로 다시 부팅됐든(?mode=new 재로드 · 링크 직접 열기 포함) 오두막 침대 기상 대신 그 자리로 복원한다.
       *  저장본이 없는 첫 여정(여정 시작하기 → 오프닝 트레일러 → 오두막)만 기존처럼 침대 기상으로 시작한다. */
      if (SAVE_UI.resumed && saveLocationRestorable()) {
        /* #67 이어하기 — 저장 위치 복귀가 끝날 때까지 부트 화면을 유지한 뒤 HUD 표시 */
        if (!BOOT_SAVE_META.reason) BOOT_SAVE_META.reason = (BOOT_MODE === 'continue') ? 'continue' : 'saved-location';
        var subEl = document.querySelector('#a1Boot .boot-card span');
        if (subEl) subEl.textContent = '저장된 여정을 불러오는 중…';
        BOOT_SAVE_META.active = true;
        restoreContinueJourney(function () {
          BOOT_SAVE_META.active = false;
          hideBootScreen();
        });
        return;
      }
      hideBootScreen();
      startWakeOpening();
      try { preloadKick(); } catch (e) { /* #49 — 오두막 단계에서 마을 준비 시작 */ }
    }
    A1.bootWait = function () { return { done: BOOTWAIT.done, reason: BOOTWAIT.reason, errShown: BOOTWAIT.errShown, heroReady: !!(player.heroRig && player.heroRig.ready) }; };
    function beginBootWait() {
      BOOTWAIT.active = true; BOOTWAIT.t0 = nowMs(); BOOTWAIT.errShown = false;
      var sub = document.querySelector('#a1Boot .boot-card span');
      var retry = el('a1BootRetry');
      if (retry) retry.addEventListener('click', function () {
        if (player.heroRig && player.heroRig.retryLoad) {
          BOOTWAIT.errShown = false; A1._heroLoadError = null;
          if (sub) sub.textContent = '주인공을 불러오는 중…';
          retry.classList.add('a1-hidden');
          player.heroRig.retryLoad();
        }
      });
      if (sub) sub.textContent = '주인공을 불러오는 중…';
      clearInterval(BOOTWAIT.timer);
      BOOTWAIT.timer = setInterval(function () {
        if (BOOTWAIT.done) return;
        var rig = player.heroRig;
        if (rig && rig.ready) { finishBoot('hero-ready'); return; }
        if (!rig) { if (nowMs() - BOOTWAIT.t0 > 1500) finishBoot('no-rig'); return; }
        var st = rig.state ? rig.state() : null;
        var elapsed = nowMs() - BOOTWAIT.t0;
        if (st && !st.loading && rig.error) {
          BOOTWAIT.errShown = true; A1._heroLoadError = rig.error;
          if (sub) sub.textContent = '주인공을 불러오지 못했습니다 — 다시 시도해 주세요';
          if (retry) retry.classList.remove('a1-hidden');
          return;
        }
        if (elapsed > 35000) {
          BOOTWAIT.errShown = true;
          if (sub) sub.textContent = '로딩이 오래 걸립니다 — 다시 시도해 주세요';
          if (retry) retry.classList.remove('a1-hidden');
          return;
        }
        if (sub && elapsed > 4000) sub.textContent = '주인공을 불러오는 중… (' + Math.round(elapsed / 1000) + '초)';
      }, 120);
    }

    // DOMContentLoaded can precede the asynchronous Web Lock acquisition.
    // Do not build a blank character while the save bridge is still loading.
    var bootStarted = false, waitStarted = null;
    function start() {
      if (bootStarted) return;
      var bridge = wired();
      if (window.Act1World && window.Act1Config && window.THREE && bridge && bridge.save) {
        bootStarted = true;
        boot();
        return;
      }
      if (waitStarted === null) waitStarted = Date.now();
      if (Date.now() - waitStarted >= 35000) return retrySaveBoot('bridge_timeout');
      setTimeout(start, 60);
    }

    /* ── 반환 API — act1_combat.js 가 같은 이름의 별칭으로 받아 원래 호출부를 그대로 유지 ── */
    return {
      BOOTWAIT: BOOTWAIT, SAVE_UI: SAVE_UI,
      saveSnapshot: saveSnapshot, saveLocationSnapshot: saveLocationSnapshot, autosave: autosave,
      applySavePayload: applySavePayload, initSave: initSave, finishRespawn: finishRespawn,
      itemByIdForSave: itemByIdForSave, zoneMetaForRestore: zoneMetaForRestore,
      clearSaveForNewStart: clearSaveForNewStart, continueBounds: continueBounds, continueDefaultSpawn: continueDefaultSpawn,
      resolveContinueTarget: resolveContinueTarget, finishContinueUi: finishContinueUi,
      saveLocationRestorable: saveLocationRestorable, restoreContinueJourney: restoreContinueJourney,
      boot: boot, finishBoot: finishBoot, beginBootWait: beginBootWait, hideBootScreen: hideBootScreen, start: start
    };
  }

  window.Act1SaveBoot = { MODULE_ID: MODULE_ID, MODULE_VERSION: MODULE_VERSION, gearUid: gearUid, create: create };
})();
