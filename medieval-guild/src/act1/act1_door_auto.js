/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — act1_door_auto.js   (#86 act1_combat.js 안전 분리 3차)
 *  · #75 문 자동 출입 — 문에 닿기만 하면 버튼 없이 0.3초 페이드로 자동 이동
 *      오두막(실내/외관) · 촌장집(실내/외관) · 여관(실내/외관) — 쿨타임 · 재무장(문 반경 밖으로 벗어나야 다시 무장)
 *      DOOR_AUTO · doorSpawnBump · doorKindFromMode · doorSpots · UI_TAP · hudModalBlockingNow · cancelMoveInput · noteUiTap
 *      doorAutoBlocked · doorSpotHit · doorSpotNear · doorFadeGo · doorAutoAbort · doorAutoTransition · doorAutoRearm · tickDoorAuto
 *  · #88⑤ HUD 버튼/메뉴·창이 열린 동안의 이동·자동 문 차단 (UI_TAP · hudModalBlockingNow · cancelMoveInput · noteUiTap)
 *  · #88⑥ 자동 문 진입 반경 문진 코앞(~0.6m) 축소 · #940 P1 진행·문 가드(재검증 · 세대별 재무장 · 롤백)
 *  · A1 API — A1.doorAutoState · A1.qaDoorFadeGo · A1.qaDoorTick · A1.qaDoorSpawnBump · A1.cancelMoveInput · A1.noteUiTap
 *
 *  · classic script — act1_combat.js 보다 먼저 로드. window.Act1DoorAuto 로 노출.
 *  · act1_combat.js 가 create(D) 로 의존성 주입(후초기화 기준표·쓰기 있는 keys·interactTarget·CHIEF_MEET 은 getter/setter).
 *  · 기능·수치·UI·문구·타이밍 변경 0 (원문 코드 순수 이동 · #86 3차).
 * ========================================================================== */
(function () {
  'use strict';
  if (window.Act1DoorAuto) return;

  var MODULE_ID = 'act1_door_auto', MODULE_VERSION = '1.0.0';

  /* D — act1_combat.js 가 create(D) 로 주입하는 의존성 묶음.
   *   · 값/함수: 해당 시점에 이미 준비된 객체·함수 선언(호이스팅) 참조
   *   · getter: act1_combat.js 실행 후반에 초기화되는 기준표(EXT·WPS 등) — 항상 최신 값 조회
   *   · setter: 원본 클로저 변수에 대한 쓰기(TOUCH_UI · zoneTimer)를 원본 스코프로 되돌림 */
  function create(D) {
    /* ── 의존성 로컬 바인딩 (원본 act1_combat.js IIFE 클로저 변수와 1:1 동일 참조) ── */
    var A1 = D.A1, CFG = D.CFG, CHEST_CINE = D.CHEST_CINE, FLASH = D.FLASH, NPC_TALK = D.NPC_TALK, ORDER_POP = D.ORDER_POP, S = D.S, W = D.W, WAKE = D.WAKE,
        dist = D.dist, el = D.el, enterChiefHouse = D.enterChiefHouse, exitCabin = D.exitCabin, exitChiefHouse = D.exitChiefHouse, hudApi = D.hudApi,
        moveVec = D.moveVec, nowMs = D.nowMs, player = D.player, reenterCabin = D.reenterCabin, setTravelFade = D.setTravelFade, sfx = D.sfx, zoneTravel = D.zoneTravel;

    /* ────────── 이하: act1_combat.js 에서 이동한 원문 (기능·수치·문구·타이밍 변경 0) ────────── */
    /* ═══════════════════════════════════════════════════════════════════════
     * #75 문 자동 출입 — 문에 걸어가 닿기만 하면 버튼 없이 0.3초 페이드로 자동 이동
     *  · 오두막(실내/외관) · 촌장집(실내/외관) · 여관(실내/외관)
     *  · 도착 직후 반대편 문으로 무한 왕복하지 않도록: 전환 직후 쿨타임 + 재장전(문 반경 밖으로 벗어나야 다시 무장)
     *  · 문에는 글자·버튼 없이 은은한 반투명 빛(act1_world 시그니파이어)만
     * ═══════════════════════════════════════════════════════════════════════ */
    var DOOR_AUTO = {
      fade: { active: false, t: 0, dur: 0.3, done: false, kind: null, gen: 0 },
      cd: 0, arm: true, rearmAt: null, triggers: 0, entries: 0, exits: 0, lastKind: null, lastAt: 0,
      /* P1 진행·문(#940) — commit 직전 재검증 · 모드/스폰/세대별 재무장 · 실패 복귀 · 활성 중 중복 차단 */
      reqGen: 0, pending: null, spawnGen: 0, modeGen: 0, seenMode: null, seenSpawnGen: -1,
      cancelled: 0, fails: 0, lastCancel: null, lastError: null, transitions: 0
    };
    /* 스폰 세대 — 문·계단·존 전환·이어하기로 플레이어를 새 자리에 내려놓을 때마다 +1.
     * tickDoorAuto 가 세대 변화를 감지해 그 자리 기준으로 재무장을 다시 판정한다(모드/스폰/세대별 재무장). */
    function doorSpawnBump() { DOOR_AUTO.spawnGen = (DOOR_AUTO.spawnGen | 0) + 1; return DOOR_AUTO.spawnGen; }
    /* 각 자동 문 방향이 시작되어야 하는 mode — 다른 mode 에서 불리면 페이드도 시작하지 않는다 */
    function doorKindFromMode(kind) {
      if (kind === 'cabin-out') return 'indoor';
      if (kind === 'chief-out') return 'chief';
      if (kind === 'inn-out') return 'inn';
      if (kind === 'cabin-in' || kind === 'chief-in' || kind === 'inn-in') return 'outdoor';
      return null;
    }
    function doorSpotForKind(kind) {
      var spots = doorSpots();
      for (var k in spots) { if (spots[k] && spots[k].kind === kind) return spots[k]; }
      return null;
    }
    function doorSpots() {
      var CH = CFG.CHIEF_HOUSE || {};
      var ex = CH.exit || { x: 1.86, z: -10.19 };
      var di = CH.doorIn || { x: 4.0, z: 1.515 };
      return {
        /* #88⑥ 2026-12-29 박지훈 님 "촌장집 입구문에 먼데도 촌장집으로 들어감" — 자동 문 진입 반경을 문진 앞 코앞(~0.6m)으로
         *  대폭 축소(기존 0.8~1.15m) · 재무장 반경은 진입 반경보다 충분히 큰 값으로 정합 유지(나가서 벗어나야 다시 무장). */
        cabinIn: { x: W.cabin.door.x, z: W.cabin.door.z, r: 0.62, mode: 'indoor', kind: 'cabin-out', rearm: { mode: 'indoor', x: W.cabin.door.x, z: W.cabin.door.z, r: 1.70 } },
        chiefIn: { x: di.x, z: di.z, r: 0.62, mode: 'chief', kind: 'chief-out', rearm: { mode: 'chief', x: di.x, z: di.z, r: 1.70 } },
        innOut: { x: D.INN_EXIT.x, z: D.INN_EXIT.z, r: 0.58, mode: 'inn', kind: 'inn-out', rearm: { mode: 'inn', x: D.INN_EXIT.x, z: D.INN_EXIT.z, r: 1.60 } },
        /* 마을 외관 — 건물 충돌체 밖 문진(촌장집은 충돌체 때문에 문 정면 닻 = 퇴장 스폰 자리) */
        cabinExt: { x: W.cabinExterior.doorX, z: W.cabinExterior.doorZ, r: 0.62, mode: 'outdoor', kind: 'cabin-in', rearm: { mode: 'outdoor', x: W.cabinExterior.doorX, z: W.cabinExterior.doorZ, r: 1.85 } },
        chiefExt: { x: ex.x, z: ex.z, r: 0.66, mode: 'outdoor', kind: 'chief-in', rearm: { mode: 'outdoor', x: ex.x, z: ex.z, r: 2.00 } },
        innExt: { x: D.INN_DOOR.x, z: D.INN_DOOR.z, r: 0.62, mode: 'outdoor', kind: 'inn-in', rearm: { mode: 'outdoor', x: D.INN_DOOR.x, z: D.INN_DOOR.z, r: 1.85 } }
      };
    }
    /* #88⑤ (2026-12-29) HUD 버튼/메뉴·창이 열린 동안의 이동·자동 문 차단 */
    var UI_TAP = { lastAt: -1e9, count: 0 };
    function hudModalBlockingNow() {
      if (typeof D.MENU_POP !== 'undefined' && D.MENU_POP && D.MENU_POP.open) return true;
      if (A1.questOpen) return true;
      var h = hudApi();
      return !!(h && h.isModalOpen && h.isModalOpen());   /* 스킬 선택창 · 전체 지도 모달 */
    }
    function cancelMoveInput(reason) {
      moveVec.x = 0; moveVec.y = 0;
      D.keys = {};
      var h = hudApi();
      if (h && h.releaseJoystick) { try { h.releaseJoystick(); } catch (e) {} }
      if (D.JOYSTAT) D.JOYSTAT.wasActive = false;
      A1.lastMoveCancel = { at: nowMs(), reason: reason || 'ui' };
      return true;
    }
    A1.cancelMoveInput = cancelMoveInput;
    function noteUiTap() {
      UI_TAP.lastAt = nowMs(); UI_TAP.count++;
      if (moveVec.x || moveVec.y) { moveVec.x = 0; moveVec.y = 0; var h = hudApi(); if (h && h.releaseJoystick) { try { h.releaseJoystick(); } catch (e) {} } }
    }
    A1.noteUiTap = noteUiTap;
    function doorAutoBlocked() {
      if (D.BOOTWAIT.active || S.dead) return true;
      if (A1.bagOpen || A1.charWinOpen || A1.letterOpen || NPC_TALK.open || D.WPS.open || A1.ardenGateOpen) return true;
      if (hudModalBlockingNow()) return true;   /* 메뉴·퀘스트·스킬·지도 열림 중 자동 문 미발동 (#88⑤) */
      if (nowMs() - UI_TAP.lastAt < 500) return true;   /* HUD 버튼 탭 직후 0.5초 — 터치 관통으로 문에 빨려 들어가지 않게 */
      if (D.LETTER_POP.open || D.SKILLBOOK_POP.open || D.RELIC_POP.open || D.NOTE_POP.open || ORDER_POP.open) return true;
      if (D.CHIEF_MEET.active || WAKE.active || CHEST_CINE.active || FLASH.active) return true;
      if (D.EXT.travel.busy) return true;
      if (A1.mode === 'east' && D.EXT.east && D.EXT.east.bossIntroActive) return true;
      if (D.GODDESS_FX.active) return true;
      var cin = (window.ACT1_HOOKS && window.ACT1_HOOKS.cinemaState) ? window.ACT1_HOOKS.cinemaState() : null;
      if (cin && cin.active) return true;
      return false;
    }
    function doorSpotHit(mode, x, z) {
      /* 지금 mode 의 문 반경(트리거 반경 r) 안이면 그 문 스팟 */
      var spots = doorSpots();
      for (var k in spots) { var s = spots[k]; if (s && s.mode === mode && dist(x, z, s.x, s.z) < s.r) return s; }
      return null;
    }
    function doorSpotNear(mode, x, z) {
      /* 지금 mode 의 문 재무장 반경(rearm.r) 안 — 스폰·전환 직후 무한 왕복을 막는 재장전 기준 */
      var spots = doorSpots();
      for (var k in spots) { var s = spots[k]; if (s && s.mode === mode && dist(x, z, s.x, s.z) < s.rearm.r) return s; }
      return null;
    }
    function doorFadeGo(kind) {
      if (!kind) return false;
      /* P1 — fade.done=true 이지만 아직 active(페이드 아웃 잔여)인 동안에도 재접수 차단 */
      if (DOOR_AUTO.fade.active) return false;
      if (D.EXT.travel.busy) return false;
      if (doorAutoBlocked()) return false;
      /* DOT 04:30 P0 — 여관 모드·팝업 가드: 출발 mode 가 맞지 않으면(inn-in=outdoor · inn-out=inn) 즉시 차단 */
      var innNeed = doorKindFromMode(kind);
      if (innNeed && A1.mode !== innNeed) return false;
      if (kind === 'inn-in') {
        if (zoneTravel('inn', 'fromVillage', { via: 'inn_door', source: 'auto_door' })) { DOOR_AUTO.triggers++; DOOR_AUTO.entries++; DOOR_AUTO.lastKind = kind; DOOR_AUTO.lastAt = nowMs(); DOOR_AUTO.arm = false; DOOR_AUTO.rearmAt = { mode: 'inn', x: D.INN_EXIT.x, z: D.INN_EXIT.z, r: 1.60, kind: 'inn-out' }; DOOR_AUTO.cd = 1.0; sfx('doorpass'); return true; }
        return false;
      }
      if (kind === 'inn-out') {
        if (zoneTravel('village', 'fromInn', { via: 'inn_door', source: 'auto_door' })) { DOOR_AUTO.triggers++; DOOR_AUTO.exits++; DOOR_AUTO.lastKind = kind; DOOR_AUTO.lastAt = nowMs(); DOOR_AUTO.arm = false; DOOR_AUTO.rearmAt = { mode: 'outdoor', x: D.INN_DOOR.x, z: D.INN_DOOR.z, r: 1.85, kind: 'inn-in' }; DOOR_AUTO.cd = 1.0; sfx('doorpass'); return true; }
        return false;
      }
      /* 모드 정합 — 각 방향의 출발 mode 가 아니면 페이드조차 시작하지 않는다 */
      var need = doorKindFromMode(kind);
      if (need && A1.mode !== need) return false;
      DOOR_AUTO.reqGen++;
      var dsp = doorSpotForKind(kind);
      DOOR_AUTO.fade.active = true; DOOR_AUTO.fade.t = 0; DOOR_AUTO.fade.done = false; DOOR_AUTO.fade.kind = kind; DOOR_AUTO.fade.gen = DOOR_AUTO.reqGen;
      /* DOT 04:30 P0 — 페이드 시작 시점의 위치·스폰 세대·모드 스냅샷(commit 시 변조 검증) */
      DOOR_AUTO.pending = { kind: kind, gen: DOOR_AUTO.reqGen, entry: (kind === 'cabin-in' || kind === 'chief-in'), prevLastKind: DOOR_AUTO.lastKind, prevLastAt: DOOR_AUTO.lastAt,
        x: player.x, z: player.z, spawnGen: DOOR_AUTO.spawnGen | 0, mode: A1.mode,
        spotX: dsp ? dsp.x : null, spotZ: dsp ? dsp.z : null, spotR: dsp ? dsp.r : null };
      DOOR_AUTO.triggers++; DOOR_AUTO.lastKind = kind; DOOR_AUTO.lastAt = nowMs();
      if (kind === 'cabin-in' || kind === 'chief-in') DOOR_AUTO.entries++; else DOOR_AUTO.exits++;
      setTravelFade(true, 300);
      sfx('doorpass');
      return true;
    }
    /* 전환 실패·차단 롤백 — 페이드 해제 + 시작 때 올린 카운터/마지막 기록 원복 + 같은 자리에서 다시 무장 */
    function doorAutoAbort(kind, reason) {
      var p = DOOR_AUTO.pending;
      if (p && p.kind === kind && p.gen === DOOR_AUTO.fade.gen) {
        DOOR_AUTO.triggers = Math.max(0, DOOR_AUTO.triggers - 1);
        if (p.entry) DOOR_AUTO.entries = Math.max(0, DOOR_AUTO.entries - 1); else DOOR_AUTO.exits = Math.max(0, DOOR_AUTO.exits - 1);
        DOOR_AUTO.lastKind = p.prevLastKind; DOOR_AUTO.lastAt = p.prevLastAt;
      }
      DOOR_AUTO.pending = null;
      DOOR_AUTO.fade.active = false; DOOR_AUTO.fade.t = 0; DOOR_AUTO.fade.done = false; DOOR_AUTO.fade.kind = null; DOOR_AUTO.fade.gen = 0;
      DOOR_AUTO.cancelled++; DOOR_AUTO.lastCancel = { kind: kind || null, reason: reason || 'cancelled', at: nowMs() };
      if (reason === 'transition_failed') DOOR_AUTO.fails++;
      DOOR_AUTO.arm = true; DOOR_AUTO.rearmAt = null;
      DOOR_AUTO.cd = Math.max(DOOR_AUTO.cd, 0.35);
      setTravelFade(false, 180);
      /* 2026-12-31 — 페이드 전환 중단(롤백) 시 뒤이어 시작하려던 후속 연출(촌장 첫 만남 등)도 취소 */
      if (typeof D.onDoorAutoAbort === 'function') { try { D.onDoorAutoAbort(kind, reason); } catch (eAb) {} }
      return true;
    }
    function doorAutoTransition(kind) {
      var spots = doorSpots(), sp = null, ok = false;
      if (kind === 'cabin-out') { ok = exitCabin(true) === true; sp = spots.cabinExt; }
      else if (kind === 'cabin-in') { ok = reenterCabin(true) === true; sp = spots.cabinIn; }
      else if (kind === 'chief-out') { ok = exitChiefHouse(true) === true; sp = spots.chiefExt; }
      else if (kind === 'chief-in') { ok = enterChiefHouse(true) === true; sp = spots.chiefIn; }
      if (!ok) { DOOR_AUTO.lastError = { kind: kind, reason: 'transition_failed', at: nowMs() }; return false; }
      DOOR_AUTO.pending = null;
      DOOR_AUTO.transitions++;
      if (sp) { DOOR_AUTO.arm = false; DOOR_AUTO.rearmAt = { mode: sp.rearm.mode, x: sp.rearm.x, z: sp.rearm.z, r: sp.rearm.r, kind: sp.kind }; DOOR_AUTO.cd = Math.max(DOOR_AUTO.cd, 0.9); }
      return true;
    }
    /* 재장전 — 모드/스폰 세대가 바뀐 순간 현재 자리 기준으로 다시 판정한다.
     *   · 지금 mode 의 문 재무장 반경 안에 있으면 그 문 기준으로 재장전(밖으로 걸어 나가야 무장 → 반대편 문 무한 왕복 0)
     *   · 아니면 즉시 무장 — 다른 mode 로 넘어갔다 오거나 다른 스폰으로 다시 태어나도 arm=false 에 영구히 묶이지 않는다 */
    function doorAutoRearm() {
      var m = A1.mode, sg = DOOR_AUTO.spawnGen | 0;
      var changed = (m !== DOOR_AUTO.seenMode) || (sg !== DOOR_AUTO.seenSpawnGen);
      if (changed) {
        if (m !== DOOR_AUTO.seenMode) DOOR_AUTO.modeGen++;
        DOOR_AUTO.seenMode = m; DOOR_AUTO.seenSpawnGen = sg;
        var near = doorSpotNear(m, player.x, player.z);
        if (near) { DOOR_AUTO.arm = false; DOOR_AUTO.rearmAt = { mode: m, x: near.rearm.x, z: near.rearm.z, r: near.rearm.r, kind: near.kind }; }
        else { DOOR_AUTO.arm = true; DOOR_AUTO.rearmAt = null; }
        return;
      }
      if (!DOOR_AUTO.arm && DOOR_AUTO.rearmAt) {
        var ra = DOOR_AUTO.rearmAt;
        if (m === ra.mode && dist(player.x, player.z, ra.x, ra.z) > ra.r) { DOOR_AUTO.arm = true; DOOR_AUTO.rearmAt = null; }
      }
    }
    function tickDoorAuto(dt) {
      if (DOOR_AUTO.cd > 0) DOOR_AUTO.cd = Math.max(0, DOOR_AUTO.cd - dt);
      doorAutoRearm();
      /* 0.3초 페이드 → 완전히 덮인 순간 이동 → 0.3초 페이드 아웃 */
      if (DOOR_AUTO.fade.active) {
        DOOR_AUTO.fade.t += dt;
        if (!DOOR_AUTO.fade.done && DOOR_AUTO.fade.t >= DOOR_AUTO.fade.dur) {
          DOOR_AUTO.fade.done = true;
          var kind = DOOR_AUTO.fade.kind, gen = DOOR_AUTO.fade.gen;
          var need = doorKindFromMode(kind);
          var pd = DOOR_AUTO.pending;
          var stale = !pd || pd.kind !== kind || pd.gen !== gen;
          /* DOT 04:30 P0 — commit 직전 재검증: 페이드 시작 뒤 위치·spawn 세대·mode 가 바뀌었거나 차단 모달이 열렸으면 롤백 */
          var moved = false, spawnChanged = false, modeChanged = false;
          if (!stale) {
            modeChanged = (pd.mode !== A1.mode) || !!(need && A1.mode !== need);
            spawnChanged = (pd.spawnGen | 0) !== (DOOR_AUTO.spawnGen | 0);
            moved = dist(player.x, player.z, pd.x, pd.z) > 0.75;   /* 페이드 시작 뒤 순간이동·넘어짐 등 위치 변경 */
          }
          /* P1 — commit 직전 재검증: 페이드 시작 뒤에 LETTER_POP 등 차단 모달이 열렸거나 mode 가 바뀌었으면 전환 대신 롤백 */
          if (stale || modeChanged || spawnChanged || moved || doorAutoBlocked()) {
            var why = stale ? 'stale' : (modeChanged ? 'mode_mismatch' : (spawnChanged ? 'spawn_changed' : (moved ? 'moved' : 'blocked')));
            DOOR_AUTO.lastReject = { kind: kind, reason: why, spawnGen: DOOR_AUTO.spawnGen | 0, pendingSpawnGen: pd ? pd.spawnGen : null, mode: A1.mode, pendingMode: pd ? pd.mode : null, x: player.x, z: player.z };
            doorAutoAbort(kind, why);
            return;
          }
          var ok = false;
          try { ok = doorAutoTransition(kind); } catch (e) { DOOR_AUTO.lastError = { kind: kind, reason: String((e && e.message) || e), at: nowMs() }; ok = false; }
          if (!ok) { doorAutoAbort(kind, 'transition_failed'); return; }
          setTravelFade(false, 300);
        }
        if (DOOR_AUTO.fade.t >= DOOR_AUTO.fade.dur + 0.36) {
          var endKind = DOOR_AUTO.fade.kind;
          DOOR_AUTO.fade.active = false; DOOR_AUTO.fade.kind = null; DOOR_AUTO.fade.done = false; DOOR_AUTO.fade.gen = 0;
          /* 2026-12-31 — 검은 페이드가 완전히 걷힌 순간 통보 → 촌장 첫 만남 클로즈업은 이 순간부터 시작한다 */
          if (typeof D.onDoorFadeEnd === 'function') { try { D.onDoorFadeEnd(endKind); } catch (eEnd) {} }
        }
        return;
      }
      if (DOOR_AUTO.cd > 0 || D.EXT.travel.busy || !DOOR_AUTO.arm) return;
      if (doorAutoBlocked()) return;
      var hit = doorSpotHit(A1.mode, player.x, player.z);
      if (hit) doorFadeGo(hit.kind);
    }
    A1.doorAutoState = function () {
      var sp = null; try { sp = doorSpots(); } catch (e) {}
      return {
        fade: { active: DOOR_AUTO.fade.active, t: Math.round(DOOR_AUTO.fade.t * 100) / 100, dur: DOOR_AUTO.fade.dur, done: DOOR_AUTO.fade.done, kind: DOOR_AUTO.fade.kind, gen: DOOR_AUTO.fade.gen },
        cd: Math.round(DOOR_AUTO.cd * 100) / 100, arm: DOOR_AUTO.arm, rearmAt: DOOR_AUTO.rearmAt ? { mode: DOOR_AUTO.rearmAt.mode, r: DOOR_AUTO.rearmAt.r, kind: DOOR_AUTO.rearmAt.kind || null } : null,
        triggers: DOOR_AUTO.triggers, entries: DOOR_AUTO.entries, exits: DOOR_AUTO.exits, lastKind: DOOR_AUTO.lastKind, lastAt: DOOR_AUTO.lastAt,
        spawnGen: DOOR_AUTO.spawnGen | 0, modeGen: DOOR_AUTO.modeGen | 0, reqGen: DOOR_AUTO.reqGen | 0, seenMode: DOOR_AUTO.seenMode,
        transitions: DOOR_AUTO.transitions | 0, cancelled: DOOR_AUTO.cancelled | 0, fails: DOOR_AUTO.fails | 0, lastCancel: DOOR_AUTO.lastCancel, lastError: DOOR_AUTO.lastError, lastReject: DOOR_AUTO.lastReject || null,
        pending: DOOR_AUTO.pending ? { kind: DOOR_AUTO.pending.kind, spawnGen: DOOR_AUTO.pending.spawnGen, mode: DOOR_AUTO.pending.mode, x: DOOR_AUTO.pending.x, z: DOOR_AUTO.pending.z } : null,
        fadeEl: !!(el('a1TravelFade') && el('a1TravelFade').classList.contains('is-on')),
        spots: sp ? Object.keys(sp).reduce(function (o, k) { o[k] = { x: Math.round(sp[k].x * 1000) / 1000, z: Math.round(sp[k].z * 1000) / 1000, r: sp[k].r, mode: sp[k].mode, kind: sp[k].kind, rearmR: sp[k].rearm.r }; return o; }, {}) : null,
        doorPromptHidden: !(D.interactTarget && D.DOOR_PROMPT_KEYS[D.interactTarget])
      };
    };
    A1.qaDoorFadeGo = function (kind) { return doorFadeGo(kind); };
    A1.qaDoorTick = function (dt) { tickDoorAuto(Number(dt) || 0); return A1.doorAutoState(); };   /* QA — 프레임 루프 없이 문 타이머를 결정적으로 진행 */
    A1.qaDoorSpawnBump = doorSpawnBump;

    /* ── 반환 API — act1_combat.js 가 같은 이름의 별칭으로 받아 원래 호출부를 그대로 유지 ── */
    return {
      DOOR_AUTO: DOOR_AUTO, doorSpawnBump: doorSpawnBump, hudModalBlockingNow: hudModalBlockingNow, cancelMoveInput: cancelMoveInput,
      doorFadeGo: doorFadeGo, tickDoorAuto: tickDoorAuto
    };
  }

  window.Act1DoorAuto = { MODULE_ID: MODULE_ID, MODULE_VERSION: MODULE_VERSION, create: create };
})();
