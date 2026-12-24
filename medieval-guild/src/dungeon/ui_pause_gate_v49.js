// ui_pause_gate_v49.js — 《다크 솔트》 오버레이 일시정지 게이트 (순수 로직 · DOM/THREE 없음)
// ?v=89 — 실기기 피드백("이벤트창이 열리는데 몹들이 공격해") 대응.
//  플레이어 조작을 막는 오버레이(모달·컷신·드로어·설정 시트·1막 모달/컷신)가 열려 있는 동안
//  엔진은 frozen=true → update(dt) 자체를 호출하지 않아 몹 AI·공격 쿨타임·피격·스킬 쿨이 모두 멈춘다.
//  닫히는 즉시 frozen=false 로 돌아가 자연스럽게 재개한다.
//  비차단 HUD(1줄 토스트, 접힌 퀘스트 칩, 튜토리얼 말풍선)는 여기에 넣지 않는다 → 일시정지 대상 아님.

/** 일시정지 대상 오버레이(문서 선택자) — 정적 계약 테스트도 같은 표를 본다. */
export const PAUSE_BLOCKING_SELECTORS = Object.freeze([
  '#dgModal',     // 이벤트·스토리·보상/승리·패배·대화·상점 모달
  '#dgCutscene',  // MP4 컷신
  '#dgDrawer',    // 가방·동료·길드·제작·모험·연대기 드로어 패널
  '#sheet',       // 설정·조작법 시트
  '#a1v48Modal',  // 1막 스토리/챕터/엔딩/피날레/성소/주민 모달
  '#a1v48Cut',    // 1막 3D 스토리 시네마틱 컷신
  '#vi95Root',    // v95 마을 실내 3곳(여관·대장간·보급소) DOM 오버레이 — 열림 + 240ms 페이드아웃 중까지
]);

/** 비차단 HUD — 일시정지 대상에서 명시적으로 제외한다(문서화·테스트용). */
export const PAUSE_NONBLOCKING_SELECTORS = Object.freeze([
  '#toast',        // 1줄 획득/알림 토스트
  '#a1v48Toast',   // 1막 1줄 토스트
  '#a1v48Chip',    // 접힌 퀘스트 미니 칩
  '#dgQuest',      // 접힌 층 안내 칩
  '#dgTut',        // 초코 여신 안내 말풍선
]);

/** 오버레이 플래그 → 일시정지 여부. */
export function isBlockingOverlayOpen(flags) {
  const f = flags || {};
  return !!(f.modal || f.cutscene || f.drawer || f.sheet || f.act1Modal || f.act1Cut || f.interior);
}

/**
 * v95 (DOT P0 보완) — 활성 오버레이 중 "최상단" 하나를 z-index 순으로 판정한다(순수).
 *  #dungeon 내부 스택: dgDrawer 20 < dgModal 30 < #vi95Root 34 < a1v48Cut 42 < a1v48Modal 44 < dgCutscene 50.
 *  (#sheet 는 body.dg-on #app(z70) 레이어라 ui.js 가 단일 ESC 경로에서 먼저 처리한다.)
 *  ESC 는 이 최상단 하나만 닫아야 한다 — 아래 오버레이까지 연쇄로 닫지 않는다.
 */
export const PAUSE_OVERLAY_Z_ORDER = Object.freeze([
  Object.freeze({ key: 'cutscene', z: 50 }),
  Object.freeze({ key: 'act1Modal', z: 44 }),
  Object.freeze({ key: 'act1Cut', z: 42 }),
  Object.freeze({ key: 'interior', z: 34 }),
  Object.freeze({ key: 'modal', z: 30 }),
  Object.freeze({ key: 'drawer', z: 20 }),
]);

/** 활성 차단 오버레이 중 최상단 1개 키를 반환한다(없으면 null). */
export function topmostBlockingOverlay(flags) {
  const f = flags || {};
  for (let i = 0; i < PAUSE_OVERLAY_Z_ORDER.length; i += 1) {
    const o = PAUSE_OVERLAY_Z_ORDER[i];
    if (f[o.key]) return o.key;
  }
  return null;
}

/**
 * 엔진 frozen 최종값(순수).
 *  - uiPaused(오버레이), forced(컷신 강제), died, victory, defeated 중 하나라도 참이면 frozen.
 *  - 모두 거짓이면 재개(false) — 승리/사망 상태는 닫혀도 계속 정지.
 */
export function resolveEngineFrozen(state) {
  const s = state || {};
  return !!(s.uiPaused || s.forced || s.died || s.victory || s.defeated);
}

/** 프레임 게이트 — 일시정지 중에는 시뮬레이션 dt를 0으로 잘라 AI·쿨다운이 진행하지 않는다. */
export function gateSimDt(dt, paused) {
  if (paused) return 0;
  const n = Number(dt);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * ?v=89 (DOT HOLD #2) — 전투 시계 진행량(순수).
 * frozen(UI 일시정지·컷신 강제 정지·사망·승리/패배) 중에는 항상 0이다.
 * dodgeReadyAt · 무적(playerObj.invuln) · 스킬 쿨다운/틱 데드라인은 모두 전투 시계(time) 기준이므로
 * 모달·시트·드로어·1막 오버레이가 열려 있는 동안 조금도 흐르지 않는다(v48SubActors·legacyFrameStep 양 경로 동일).
 */
export function combatClockDt(dt, frozen) {
  if (frozen) return 0;
  const n = Number(dt);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * ?v=89 (DOT HOLD #2) — 연출(presentation) 시계 진행량(순수).
 * frozen 중에도 파티클·임팩트 같은 VFX 표현만 느리게(×0.4) 흐르게 한다.
 * 전투 시계(time)와 완전히 분리되어 쿨타임·무적·데드라인 판정에는 아무 영향이 없다.
 */
export function presentationClockDt(dt, frozen) {
  const n = Number(dt);
  const d = Number.isFinite(n) && n > 0 ? n : 0;
  return frozen ? d * 0.4 : d;
}

/** 상태 변경을 감지해 onPause(paused) 콜백을 한 번만 호출하는 게이트. */
export function createPauseGate(onPause) {
  let paused = false;
  let changes = 0;
  let lastFlags = null;
  return {
    sync(flags) {
      lastFlags = flags || {};
      const next = isBlockingOverlayOpen(lastFlags);
      if (next !== paused) {
        paused = next;
        changes += 1;
        if (typeof onPause === 'function') onPause(paused);
      }
      return paused;
    },
    simDt(dt) { return gateSimDt(dt, paused); },
    get paused() { return paused; },
    get changes() { return changes; },
    get lastFlags() { return lastFlags; },
    reset() { paused = false; changes = 0; lastFlags = null; },
  };
}
