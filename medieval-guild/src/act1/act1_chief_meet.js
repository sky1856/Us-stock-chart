/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — act1_chief_meet.js   (#86 act1_combat.js 안전 분리 3차)
 *  · #80 촌장 만남 — 3D 촌장 .glb 클로즈업 컷신 + 대사창(확정 4문장) + 편지 수령·퀘스트 연동
 *      CHIEF_MEET · CHIEF_DLG · chiefDlgRoot · chiefDlgTextEl · chiefDlgLineText · setChiefDlgLine · updateChiefDlgText
 *      chiefDlgAdvance · chiefDlgSkip · chiefDlgFinish · finishChiefMeet · chiefPrereqMet · grantChiefLetter
 *      chiefMeetFinalize · startChiefMeet · _sm01 · chiefMeetCamOverride · advanceChiefMeet
 *  · A1 API — A1.qaSeekChiefMeet · A1.chiefMeetState · A1.chiefDlgAdvance · A1.chiefDlgSkip · A1.chiefDlgLines · A1.chiefDlgSetLine
 *
 *  · classic script — act1_combat.js 보다 먼저 로드. window.Act1ChiefMeet 로 노출.
 *  · act1_combat.js 가 create(D) 로 의존성 주입(후초기화 DOOR_AUTO·autosave 및 쓰기 있는 lastInteractKey 는 getter/setter).
 *  · 기능·수치·UI·문구·타이밍 변경 0 (원문 코드 순수 이동 · #86 3차).
 * ========================================================================== */
(function () {
  'use strict';
  if (window.Act1ChiefMeet) return;

  var MODULE_ID = 'act1_chief_meet', MODULE_VERSION = '1.0.0';

  /* D — act1_combat.js 가 create(D) 로 주입하는 의존성 묶음.
   *   · 값/함수: 해당 시점에 이미 준비된 객체·함수 선언(호이스팅) 참조
   *   · getter: act1_combat.js 실행 후반에 초기화되는 기준표(EXT·WPS 등) — 항상 최신 값 조회
   *   · setter: 원본 클로저 변수에 대한 쓰기(TOUCH_UI · zoneTimer)를 원본 스코프로 되돌림 */
  function create(D) {
    /* ── 의존성 로컬 바인딩 (원본 act1_combat.js IIFE 클로저 변수와 1:1 동일 참조) ── */
    var A1 = D.A1, CHIEF_STATE = D.CHIEF_STATE, S = D.S, WORLD = D.WORLD, _lerp3 = D._lerp3, clamp = D.clamp, el = D.el, nowMs = D.nowMs,
        openLetterPopup = D.openLetterPopup, player = D.player, questProgress = D.questProgress, setInteract = D.setInteract, sfx = D.sfx;

    /* ────────── 이하: act1_combat.js 에서 이동한 원문 (기능·수치·문구·타이밍 변경 0) ────────── */
    var CHIEF_MEET = { active: false, t: 0, dur: 1.15, opened: false, done: false, ran: 0, startedAt: 0, finishedAt: 0, glow: 0, phase: 'idle', line: 0, lineT: 0, lineDone: false, skipped: false, outcome: null, completes: 0, skips: 0, advances: 0, source: null,
      /* 2026-12-31 — 실기기 "촌장집 들어갔는데 클로즈 하다가 끊김 → 건너뜀" 대응 3종 */
      guardUntil: 0, guardBlocks: 0, dtClamps: 0, dtMax: 0, touchBlocked: 0, talkStartedAt: 0 };

    /* ═══════════════════════════════════════════════════════════════════════
     * #80 촌장 만남 — 3D 촌장 .glb 클로즈업 컷신 + 대사창(확정 4문장) + 퀘스트 연동
     *  · 촌장집 첫 진입(또는 첫 대화) 시 실제 3D 촌장 본인으로 부드럽게 줌인(1.15s) → 대사창
     *  · 4문장 완주 또는 우상단 [건너뛰기] → 부드럽게 원래 시점 복귀(0.75s) → 즉시 편지 수령·퀘스트 갱신
     *  · 좌측 초상화 메달 없음 — 3D 촌장이 화면에 크게 보임
     * ═══════════════════════════════════════════════════════════════════════ */
    var CHIEF_DLG = {
      lines: [
        '…결국 그 상자를 열었구나. 밤새 창밖 등불이 유난히 흔들리길래, 네가 올 때가 됐다고 여겼다.',
        '네 아비가 떠나기 전 내게 남긴 말이 있다. \'어둠이 마을 우물까지 스미는 밤, 아이 손에 그 유품이 쥐어지거든… 그때 비로소 진실을 꺼내 달라\'고.',
        '그때는 그저 늙은이의 기우인 줄 알았지. 그런데 간밤부터 광장 성소 아래서… 오래 잠들어 있던 빛이 다시 숨을 쉬기 시작했다.',
        '가서 네 눈으로 직접 보아라. 아비가 왜 너에게 편지 한 장과 낡은 상자만 남기고 갔는지, 그 답이 성소 앞에 있을 게다.'
      ],
      T_IN: 1.15, T_OUT: 0.75, CPS: 24,
      /* 클로즈업 포즈 — 책상 남쪽에서 3D 촌장(0.62, -2.60) 상반신을 정면으로, 벽난로·사선 햇빛·먼지가 배경에 함께 잡히게 */
      camClose: { pos: [1.25, 1.52, -0.55], aim: [0.15, 1.40, -2.55], fov: 38 }
    };
    function chiefDlgRoot() { return el('a1ChiefDlg'); }
    function chiefDlgTextEl() { return el('a1ChiefDlgText'); }
    function chiefDlgLineText() { return CHIEF_DLG.lines[CHIEF_MEET.line] || ''; }
    function setChiefDlgLine(i, instant) {
      CHIEF_MEET.line = clamp(i | 0, 0, CHIEF_DLG.lines.length - 1);
      CHIEF_MEET.lineT = 0; CHIEF_MEET.lineDone = false;
      var root = chiefDlgRoot(), tx = chiefDlgTextEl();
      if (root) root.classList.remove('is-ready');
      if (tx) tx.textContent = instant ? chiefDlgLineText() : '';
      if (instant) { CHIEF_MEET.lineDone = true; if (root) root.classList.add('is-ready'); }
      return CHIEF_MEET.line;
    }
    function updateChiefDlgText() {
      var root = chiefDlgRoot(), tx = chiefDlgTextEl(); if (!tx) return;
      var full = chiefDlgLineText();
      if (CHIEF_MEET.lineDone) {
        if (tx.textContent !== full) tx.textContent = full;
        if (root) root.classList.add('is-ready');
        return;
      }
      var n = Math.floor(CHIEF_MEET.lineT * CHIEF_DLG.CPS);
      if (n >= full.length) {
        CHIEF_MEET.lineDone = true; tx.textContent = full;
        if (root) root.classList.add('is-ready');
      } else if (tx.textContent.length !== n) tx.textContent = full.slice(0, n);
    }
    /* 2026-12-31 — 진입/대화 시작 직후 0.4s 터치 관통 가드.
     *  · 손가락이 대사창·건너뛰기 자리에 닿은 채 줌인이 끝나면 그 터치가 그대로 대사 진행/건너뛰기로 관통해
     *    "클로즈업이 끊기고 곧바로 건너뜀"이 된다 → 줌인('in') 중에는 건너뛰기·진행을 막고,
     *    대화가 막 시작된 뒤 0.4s 동안도 터치 유래 호출을 무시한다. (QA 명시 호출 src==='qa' 는 예외) */
    function chiefDlgGuardActive() {
      if (CHIEF_MEET.phase === 'in') return true;
      return nowMs() < (CHIEF_MEET.guardUntil || 0);
    }
    function chiefDlgGuardBlock(src) {
      if (src === 'qa') return false;
      if (!chiefDlgGuardActive()) return false;
      CHIEF_MEET.guardBlocks = (CHIEF_MEET.guardBlocks || 0) + 1;
      if (src !== 'key') CHIEF_MEET.touchBlocked = (CHIEF_MEET.touchBlocked || 0) + 1;
      return true;
    }
    function chiefDlgAdvance(src) {
      if (!CHIEF_MEET.active) return false;
      if (CHIEF_MEET.phase !== 'talk') { if (CHIEF_MEET.phase === 'in') chiefDlgGuardBlock(src); return false; }
      if (chiefDlgGuardBlock(src)) return false;
      if (!CHIEF_MEET.lineDone) { CHIEF_MEET.lineDone = true; CHIEF_MEET.lineT = 99; updateChiefDlgText(); return true; }
      if (CHIEF_MEET.line < CHIEF_DLG.lines.length - 1) {
        setChiefDlgLine(CHIEF_MEET.line + 1, false);
        sfx('ui');
        CHIEF_MEET.advances = (CHIEF_MEET.advances || 0) + 1;
        return true;
      }
      chiefDlgFinish('complete');
      return true;
    }
    function chiefDlgSkip(src) {
      if (!CHIEF_MEET.active) return false;
      if (chiefDlgGuardBlock(src)) return false;
      CHIEF_MEET.skipped = true;
      chiefDlgFinish('skip');
      return true;
    }
    function chiefDlgFinish(reason) {
      if (!CHIEF_MEET.active || CHIEF_MEET.phase === 'out') return false;
      CHIEF_MEET.phase = 'out'; CHIEF_MEET.t = 0; CHIEF_MEET.opened = true;
      var root = chiefDlgRoot(); if (root) { root.classList.add('a1-hidden'); root.classList.remove('is-ready'); }
      CHIEF_MEET.outcome = reason || 'complete';
      if (CHIEF_MEET.outcome === 'skip') CHIEF_MEET.skips = (CHIEF_MEET.skips || 0) + 1;
      else CHIEF_MEET.completes = (CHIEF_MEET.completes || 0) + 1;
      return true;
    }
    function finishChiefMeet() { return chiefDlgFinish(CHIEF_MEET.phase === 'talk' ? 'complete' : (CHIEF_MEET.outcome || 'complete')); }
    /* P1 진행·문(#940) — 촌장 만남·편지 부여·기술서는 모두 「아버지의 유품 수령(퀘스트 1단계 q0)」 선행.
     *  유품을 열지 않았는데 편지/2단계가 완료되는 역행을 막는다. */
    function chiefPrereqMet() {
      return !!(S.heirloom && S.heirloom.stage >= 1 && S.quest && S.quest[0] && S.quest[0].done);
    }
    function grantChiefLetter(fromDialogue) {
      if (CHIEF_STATE.letterDone) return false;
      if (!chiefPrereqMet()) { D.DOOR_AUTO.letterGateBlocks = (D.DOOR_AUTO.letterGateBlocks | 0) + 1; return false; }   /* 유품/q0 미완료 — 편지·2단계 완료 금지 */
      /* DOT 04:30 P0 — autosave 실패·throw 반례: 저장 성공을 확인한 뒤에만 편지·q1 완료를 확정한다.
       *  · 실패 시 CHIEF_STATE/letter/q1/경험치 롤백 + 재시도 가능(letterDone=false) */
      var q1 = S.quest && S.quest[1];
      var prev = { letterDone: CHIEF_STATE.letterDone, letter: !!S.letter, q1Count: q1 ? q1.count : 0, q1Done: q1 ? !!q1.done : false,
        exp: S.exp, level: S.level, hp: S.hp, mp: S.mp, maxHp: S.maxHp, maxMp: S.maxMp, atk: S.atk, def: S.def };
      CHIEF_STATE.letterDone = true; S.letter = true;
      if (WORLD.setChiefLetterHighlight) WORLD.setChiefLetterHighlight(1, 9);
      questProgress(1, 1, true);   /* 2단계 「촌장님께 온 편지」 완료 → 우상단 2/10 「광장 중앙의 빛」 즉시 갱신(편지 팝업이 알린다 — 중복 토스트 없음, PR #929 규칙) */
      var sr = null;
      try { sr = D.autosave('quest'); } catch (eSave) { sr = null; }   /* 저장 보장 — 결과를 반드시 검사 */
      if (!(sr && sr.ok === true)) {
        CHIEF_STATE.letterDone = prev.letterDone; S.letter = prev.letter;
        if (q1) { q1.count = prev.q1Count; q1.done = prev.q1Done; }
        S.exp = prev.exp; S.level = prev.level; S.hp = prev.hp; S.mp = prev.mp; S.maxHp = prev.maxHp; S.maxMp = prev.maxMp; S.atk = prev.atk; S.def = prev.def;
        if (WORLD.setChiefLetterHighlight) { try { WORLD.setChiefLetterHighlight(1, 0); } catch (eH) {} }
        try { if (D.toast) D.toast((D.icoSvg ? D.icoSvg('scroll') + ' ' : '') + '저장에 실패해 편지를 받지 못했다 — 잠시 후 다시 말을 걸어 달라'); } catch (eT) {}
        A1.updateHud();
        return false;
      }
      sfx('quest');          /* #81 — 얇은 '띠릭' 대신 따뜻한 저역+하프+종 완료음 */
      A1.updateHud();
      void fromDialogue;
      return true;
    }
    function chiefMeetFinalize(reason) {
      if (!CHIEF_MEET.active) return false;
      CHIEF_MEET.active = false; CHIEF_MEET.done = true; CHIEF_MEET.opened = true; CHIEF_MEET.finishedAt = nowMs(); CHIEF_MEET.glow = 0; CHIEF_MEET.phase = 'idle';
      CHIEF_MEET.outcome = reason || CHIEF_MEET.outcome || 'complete';
      document.body.classList.remove('a1-chief-cine');
      if (player.group) player.group.visible = true;
      var g = el('a1ChiefGlow'); if (g) { g.classList.remove('is-on'); g.style.opacity = '0'; }
      var root = chiefDlgRoot(); if (root) { root.classList.add('a1-hidden'); root.classList.remove('is-ready'); }
      if (WORLD.setChiefMeet) WORLD.setChiefMeet(false);
      if (WORLD.setChiefCamOverride) WORLD.setChiefCamOverride(null);
      if (WORLD.cam) { WORLD.cam.fov = 46; WORLD.cam.updateProjectionMatrix(); }
      var icam = WORLD.INDOOR && WORLD.INDOOR.cam; if (icam) { icam.fov = 50; icam.updateProjectionMatrix(); }
      if (!CHIEF_STATE.letterDone) {
        if (chiefPrereqMet()) {
          var granted = grantChiefLetter(true);
          if (granted) { openLetterPopup(); }
          else { CHIEF_MEET.done = false; }   /* 저장 실패 → 편지·q1 완료 롤백 · 다시 만날 수 있게 */
        } else {
          /* 유품/q0 미완료면 편지·퀘스트 완료 금지 + 다시 만날 수 있도록 done 해제 */
          CHIEF_MEET.done = false;
          D.DOOR_AUTO.letterGateBlocks = (D.DOOR_AUTO.letterGateBlocks | 0) + 1;
        }
      }
      A1.updateHud();
      return true;
    }
    function startChiefMeet(source) {
      if (CHIEF_MEET.active || CHIEF_MEET.done) return false;
      if (CHIEF_STATE.letterDone) return false;
      if (!chiefPrereqMet()) { D.DOOR_AUTO.letterGateBlocks = (D.DOOR_AUTO.letterGateBlocks | 0) + 1; return false; }   /* 유품/q0 선행 */
      CHIEF_MEET.active = true; CHIEF_MEET.t = 0; CHIEF_MEET.opened = false; CHIEF_MEET.ran++; CHIEF_MEET.startedAt = nowMs();
      CHIEF_MEET.phase = 'in'; CHIEF_MEET.line = 0; CHIEF_MEET.lineT = 0; CHIEF_MEET.lineDone = false; CHIEF_MEET.skipped = false; CHIEF_MEET.source = source || 'enter';
      CHIEF_MEET.guardUntil = nowMs() + 400; CHIEF_MEET.talkStartedAt = 0;
      CHIEF_MEET.dtClamps = 0; CHIEF_MEET.dtMax = 0;
      if (WORLD.setChiefMeet) WORLD.setChiefMeet(true);
      if (WORLD.setChiefCamOverride) WORLD.setChiefCamOverride(chiefMeetCamOverride);
      document.body.classList.add('a1-chief-cine');
      if (player.group) player.group.visible = false;
      D.lastInteractKey = '@'; setInteract(null);
      var g = el('a1ChiefGlow'); if (g) g.classList.add('is-on');
      var root = chiefDlgRoot(); if (root) { root.classList.add('a1-hidden'); root.classList.remove('is-ready'); }
      if (WORLD.setChiefEntryFlare) WORLD.setChiefEntryFlare(1);
      sfx('ui');
      return true;
    }
    function _sm01(u) { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); }
    function chiefMeetCamOverride(dt, px, pz) {
      if (!CHIEF_MEET.active) return null;
      /* 기본 팔로우 포즈 (updateChiefCamera 와 같은 식) */
      var tx = clamp(px, -2.4, 2.6), tz = clamp(pz, -1.6, 2.2);
      var gx = tx * 0.40 + 0.85, gz = tz + 3.15 + 1.75;
      var basePos = [clamp(gx, -1.6, 3.0), 3.45, clamp(gz, 5.2, 6.55)];
      var baseAim = [tx * 0.46 + 0.22, 0.86, tz * 0.46 - 0.32];
      var C = CHIEF_DLG.camClose;
      var u;
      if (CHIEF_MEET.phase === 'in') u = _sm01(CHIEF_MEET.t / CHIEF_DLG.T_IN);
      else if (CHIEF_MEET.phase === 'talk') u = 1;
      else if (CHIEF_MEET.phase === 'out') u = 1 - _sm01(CHIEF_MEET.t / CHIEF_DLG.T_OUT);
      else u = 0;
      var cpos = [C.pos[0], C.pos[1], C.pos[2]], caim = [C.aim[0], C.aim[1], C.aim[2]];
      if (u > 0.98) {
        /* 대화 중 미세한 숨쉬기 드리프트 — 생동감(0.015m 수준) */
        var dr = (WORLD._rafTime || 0);
        cpos[0] += Math.sin(dr * 0.55) * 0.014; cpos[1] += Math.sin(dr * 0.8 + 0.6) * 0.008;
        caim[0] += Math.sin(dr * 0.42 + 0.3) * 0.008;
      }
      var pos = _lerp3(basePos, cpos, u), aim = _lerp3(baseAim, caim, u);
      var fovI = 50 + (C.fov - 50) * u, fovW = 46 + (C.fov - 46) * u;
      var cam = WORLD.INDOOR && WORLD.INDOOR.cam;
      if (cam && Math.abs(cam.fov - fovI) > 0.01) { cam.fov = fovI; cam.updateProjectionMatrix(); }
      if (WORLD.cam && Math.abs(WORLD.cam.fov - fovW) > 0.01) { WORLD.cam.fov = fovW; WORLD.cam.updateProjectionMatrix(); }
      return { pos: pos, aim: aim, snap: true };
    }
    function advanceChiefMeet(dt) {
      if (!CHIEF_MEET.active) return;
      /* 2026-12-31 — dt 클램프: iOS 첫 프레임 셰이더/텍스처 컴파일 스파이크처럼 큰 dt가 들어와도
       * 1.15s 줌인이 1~2프레임에 날아가지 않게 프레임당 최대 0.05s 만 진행한다. */
      var rawDt = Number(dt);
      if (!isFinite(rawDt) || rawDt < 0) rawDt = 0;
      if (rawDt > 0.05) { CHIEF_MEET.dtClamps = (CHIEF_MEET.dtClamps || 0) + 1; if (rawDt > (CHIEF_MEET.dtMax || 0)) CHIEF_MEET.dtMax = Math.round(rawDt * 1000) / 1000; }
      dt = Math.min(0.05, rawDt);
      CHIEF_MEET.t += dt;
      var env = Math.sin(Math.min(1, CHIEF_MEET.t / CHIEF_DLG.T_IN) * Math.PI);
      CHIEF_MEET.glow = Math.round(env * 1000) / 1000;
      var g = el('a1ChiefGlow'); if (g) g.style.opacity = String((0.62 * env).toFixed(3));
      if (CHIEF_MEET.phase === 'in') {
        if (CHIEF_MEET.t >= CHIEF_DLG.T_IN) {
          CHIEF_MEET.phase = 'talk'; CHIEF_MEET.t = 0;
          CHIEF_MEET.talkStartedAt = nowMs();
          CHIEF_MEET.guardUntil = nowMs() + 400;   /* 대화 시작 직후 0.4s 터치 관통 차단 */
          var root = chiefDlgRoot(); if (root) root.classList.remove('a1-hidden');
          setChiefDlgLine(0, false);
          if (WORLD.setChiefEntryFlare) WORLD.setChiefEntryFlare(1);
          sfx('ui');
        }
      } else if (CHIEF_MEET.phase === 'talk') {
        CHIEF_MEET.lineT += dt;
        updateChiefDlgText();
      } else if (CHIEF_MEET.phase === 'out') {
        if (CHIEF_MEET.t >= CHIEF_DLG.T_OUT) chiefMeetFinalize(CHIEF_MEET.outcome || (CHIEF_MEET.skipped ? 'skip' : 'complete'));
      }
    }
    /* QA — #50/#80 촌장 첫 만남·대사창을 원하는 시점(t초)에 멈춰 캡처(시간 0 배율과 함께 사용) */
    A1.qaSeekChiefMeet = function (t) {
      if (!CHIEF_MEET.active) return null;
      t = Math.max(0, Number(t) || 0);
      if (t < CHIEF_DLG.T_IN) {
        CHIEF_MEET.phase = 'in'; CHIEF_MEET.t = t;
        var root0 = chiefDlgRoot(); if (root0) root0.classList.add('a1-hidden');
      } else {
        CHIEF_MEET.phase = 'talk'; CHIEF_MEET.t = 0;
        var idx = clamp(Math.floor((t - CHIEF_DLG.T_IN) / 1.6), 0, CHIEF_DLG.lines.length - 1);
        var root1 = chiefDlgRoot(); if (root1) root1.classList.remove('a1-hidden');
        setChiefDlgLine(idx, true);
      }
      var env = Math.sin(Math.min(1, CHIEF_MEET.t / CHIEF_DLG.T_IN) * Math.PI);
      CHIEF_MEET.glow = Math.round(env * 1000) / 1000;
      var g = el('a1ChiefGlow'); if (g) g.style.opacity = String((0.62 * env).toFixed(3));
      return A1.chiefMeetState();
    };
    A1.chiefMeetState = function () {
      var g = el('a1ChiefGlow'), root = chiefDlgRoot(), tx = chiefDlgTextEl(), cam = WORLD.INDOOR && WORLD.INDOOR.cam;
      return {
        active: CHIEF_MEET.active, phase: CHIEF_MEET.phase, t: Math.round(CHIEF_MEET.t * 100) / 100, dur: CHIEF_DLG.T_IN,
        opened: CHIEF_MEET.opened, done: CHIEF_MEET.done, ran: CHIEF_MEET.ran, glow: CHIEF_MEET.glow,
        glowEl: !!g, glowOn: !!(g && g.classList.contains('is-on')),
        camFov: cam ? Math.round(cam.fov * 10) / 10 : null, worldCamFov: WORLD.cam ? Math.round(WORLD.cam.fov * 10) / 10 : null,
        line: CHIEF_MEET.line, lines: CHIEF_DLG.lines.length, lineDone: !!CHIEF_MEET.lineDone,
        text: tx ? tx.textContent : '', outcome: CHIEF_MEET.outcome || null,
        completes: CHIEF_MEET.completes || 0, skips: CHIEF_MEET.skips || 0, advances: CHIEF_MEET.advances || 0,
        skipped: !!CHIEF_MEET.skipped, source: CHIEF_MEET.source || null,
        dlgVisible: !!(root && !root.classList.contains('a1-hidden')), ready: !!(root && root.classList.contains('is-ready')),
        cine: document.body.classList.contains('a1-chief-cine'),
        heroHidden: !!(player.group && player.group.visible === false),
        guardActive: chiefDlgGuardActive(), guardRemainMs: Math.max(0, Math.round((CHIEF_MEET.guardUntil || 0) - nowMs())),
        guardBlocks: CHIEF_MEET.guardBlocks || 0, touchBlocked: CHIEF_MEET.touchBlocked || 0,
        dtClamps: CHIEF_MEET.dtClamps || 0, dtMax: CHIEF_MEET.dtMax || 0, talkStartedAt: CHIEF_MEET.talkStartedAt || 0
      };
    };
    A1.chiefDlgAdvance = chiefDlgAdvance;
    A1.chiefDlgSkip = function (src) { return chiefDlgSkip(src); };
    A1.chiefDlgLines = CHIEF_DLG.lines.slice();
    A1.chiefDlgSetLine = function (i, instant) { if (!CHIEF_MEET.active) return null; return setChiefDlgLine(i, instant !== false); };
    /* QA — 루프 밖에서 advanceChiefMeet(dt) 를 직접 몰아 dt 스파이크 클램프를 결정적으로 검증 */
    A1.qaChiefMeetTick = function (dt) { advanceChiefMeet(dt); return A1.chiefMeetState(); };

    /* ── 반환 API — act1_combat.js 가 같은 이름의 별칭으로 받아 원래 호출부를 그대로 유지 ── */
    return {
      CHIEF_MEET: CHIEF_MEET, chiefDlgAdvance: chiefDlgAdvance, chiefDlgSkip: chiefDlgSkip, finishChiefMeet: finishChiefMeet,
      chiefPrereqMet: chiefPrereqMet, grantChiefLetter: grantChiefLetter, startChiefMeet: startChiefMeet,
      chiefMeetCamOverride: chiefMeetCamOverride, advanceChiefMeet: advanceChiefMeet
    };
  }

  window.Act1ChiefMeet = { MODULE_ID: MODULE_ID, MODULE_VERSION: MODULE_VERSION, create: create };
})();
