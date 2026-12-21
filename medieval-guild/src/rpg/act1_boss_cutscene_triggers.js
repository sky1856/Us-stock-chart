// CCC3: 1막 보스 컷신 트리거 팩 — 아레나 입장/페이즈/격노/격파 컷신이
// 정확히 한 번씩, 순서대로만 발동하도록 하는 순수 로직.
// 정본 보스 ID는 blood_lord 하나로 고정하고 azgorath는 표시 별칭으로만 받는다
// (단일 매핑은 이 파일 한 곳에서만 정의). 격파 컷신은 정본 처치 기록
// boss_defeat:blood_lord 가 실제로 있을 때만 열린다 — 컷신이 기록을 만들지 않는다.
// 순수 함수, DOM/Math.random 없음. 숫자는 테스트 가설.
export const VERIFICATION_LEVELS = Object.freeze(['module', 'integration-contract', 'main-game', 'real-device']);
export const ACT1_BOSS_CANONICAL_ID = 'blood_lord';
export const ACT1_BOSS_DISPLAY_NAME = '아즈고라스';
export const ACT1_BOSS_DEFEAT_RECORD = 'boss_defeat:blood_lord';
const BOSS_ALIASES = Object.freeze({ azgorath: 'blood_lord', blood_lord: 'blood_lord' });
export const TRIGGER_KINDS = Object.freeze(['arena_enter', 'hp_threshold', 'enrage', 'defeat']);
export const MAX_ELAPSED_SEC = 3600;

// 순서(order)가 곧 발동 순서다. hpThreshold는 단조 감소, 격노는 시간 또는 HP 조건.
// 단 격노는 선택 트리거다: 격노 전에 처치하면 격노 컷신 없이 격파(엔딩) 컷신이 발동해야 한다.
export const ACT1_BOSS_CUTSCENE_TRIGGERS = Object.freeze([
  Object.freeze({ id: 'boss_intro', order: 1, kind: 'arena_enter', hpThreshold: 100, cutsceneId: 'act1_boss_intro', label: '아즈고라스 등장', skippableFirstView: false, priority: 90 }),
  Object.freeze({ id: 'boss_phase2', order: 2, kind: 'hp_threshold', hpThreshold: 70, cutsceneId: 'act1_boss_phase2', label: '피의 각성', skippableFirstView: false, priority: 80 }),
  Object.freeze({ id: 'boss_phase3', order: 3, kind: 'hp_threshold', hpThreshold: 40, cutsceneId: 'act1_boss_phase3', label: '심연 개방', skippableFirstView: false, priority: 80 }),
  Object.freeze({ id: 'boss_enrage', order: 4, kind: 'enrage', hpThreshold: 15, enrageAfterSec: 300, cutsceneId: 'act1_boss_enrage', label: '격노', skippableFirstView: true, priority: 70 }),
  Object.freeze({ id: 'boss_defeat', order: 5, kind: 'defeat', hpThreshold: 0, cutsceneId: 'act1_boss_defeat', label: '아즈고라스 격파', skippableFirstView: false, priority: 100 }),
]);
const BY_ID = new Map(ACT1_BOSS_CUTSCENE_TRIGGERS.map((t) => [t.id, t]));

function snap(obj, keys) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const out = {};
  for (const k of keys) {
    const d = Object.getOwnPropertyDescriptor(obj, k);
    if (d && ('get' in d || 'set' in d)) return null; // getter 미실행
    out[k] = d ? d.value : undefined;
  }
  return out;
}
function snapStrArray(v, max = 1000) {
  if (!Array.isArray(v) || v.length > max) return null;
  const out = [];
  for (let i = 0; i < v.length; i++) {
    const d = Object.getOwnPropertyDescriptor(v, String(i));
    if (!d || 'get' in d || 'set' in d || typeof d.value !== 'string' || !d.value) return null; // sparse/getter 거부
    out.push(d.value);
  }
  return out;
}
const isInt = (n, lo, hi) => Number.isSafeInteger(n) && n >= lo && n <= hi;
const KOREAN = /[가-힣]/;

export function resolveAct1BossId(id) {
  if (typeof id !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(BOSS_ALIASES, id) ? BOSS_ALIASES[id] : null;
}

export function validateTrigger(t) {
  const s = snap(t, ['id', 'order', 'kind', 'hpThreshold', 'enrageAfterSec', 'cutsceneId', 'label', 'skippableFirstView', 'priority']);
  if (!s) return { ok: false, reason: 'invalid-trigger' };
  if (typeof s.id !== 'string' || !/^[a-z][a-z0-9_]*$/.test(s.id)) return { ok: false, reason: 'invalid-id' };
  if (!isInt(s.order, 1, 99)) return { ok: false, reason: 'invalid-order' };
  if (!TRIGGER_KINDS.includes(s.kind)) return { ok: false, reason: 'unknown-kind' };
  if (!isInt(s.hpThreshold, 0, 100)) return { ok: false, reason: 'invalid-hp-threshold' };
  if (s.kind === 'enrage' && !isInt(s.enrageAfterSec, 1, MAX_ELAPSED_SEC)) return { ok: false, reason: 'invalid-enrage-time' };
  if (s.kind !== 'enrage' && s.enrageAfterSec !== undefined) return { ok: false, reason: 'unexpected-enrage-time' };
  if (s.kind === 'defeat' && s.hpThreshold !== 0) return { ok: false, reason: 'defeat-threshold-must-be-0' };
  if (s.kind === 'arena_enter' && s.hpThreshold !== 100) return { ok: false, reason: 'intro-threshold-must-be-100' };
  if (typeof s.cutsceneId !== 'string' || !/^[a-z][a-z0-9_]*$/.test(s.cutsceneId)) return { ok: false, reason: 'invalid-cutscene' };
  if (typeof s.label !== 'string' || !KOREAN.test(s.label) || s.label.length > 30) return { ok: false, reason: 'invalid-label' };
  if (typeof s.skippableFirstView !== 'boolean') return { ok: false, reason: 'invalid-skip-flag' };
  if (!isInt(s.priority, 0, 100)) return { ok: false, reason: 'invalid-priority' };
  return { ok: true, trigger: s };
}

export function validateCatalog(list = ACT1_BOSS_CUTSCENE_TRIGGERS) {
  if (!Array.isArray(list) || list.length !== ACT1_BOSS_CUTSCENE_TRIGGERS.length) return { ok: false, reason: 'invalid-catalog-size' };
  const ids = new Set(), orders = new Set(), cutscenes = new Set();
  let prevThreshold = 101;
  for (let i = 0; i < list.length; i++) {
    const d = Object.getOwnPropertyDescriptor(list, String(i));
    if (!d || 'get' in d || 'set' in d) return { ok: false, reason: 'sparse-catalog' };
    const v = validateTrigger(d.value);
    if (!v.ok) return v;
    const t = v.trigger;
    if (ids.has(t.id) || orders.has(t.order) || cutscenes.has(t.cutsceneId)) return { ok: false, reason: 'duplicate-trigger' };
    if (t.order !== i + 1) return { ok: false, reason: 'order-not-sequential' };
    if (t.hpThreshold >= prevThreshold) return { ok: false, reason: 'threshold-not-decreasing' };
    prevThreshold = t.hpThreshold;
    ids.add(t.id); orders.add(t.order); cutscenes.add(t.cutsceneId);
  }
  for (const t of ACT1_BOSS_CUTSCENE_TRIGGERS) if (!ids.has(t.id)) return { ok: false, reason: 'missing-trigger' };
  return { ok: true, count: list.length };
}

export function getTrigger(id) {
  return typeof id === 'string' && BY_ID.has(id) ? BY_ID.get(id) : null;
}
export function listTriggers() {
  return [...ACT1_BOSS_CUTSCENE_TRIGGERS];
}
export function receiptIdFor(triggerId) {
  return getTrigger(triggerId) ? `act1_boss_cutscene:${triggerId}` : null;
}

// 발동 판정: 한 프레임에 여러 경계를 넘어도 순서대로 각각 한 번씩만 반환한다.
// seenTriggerIds(저장→재접속 복원 포함)에 있는 트리거는 다시 발동하지 않는다.
// 격파 컷신은 정본 처치 기록이 입력 records에 있을 때만 발동하며,
// 이 함수는 기록을 생성하지 않는다(grantsRecord 항상 null).
export function planTriggerCheck(input) {
  const s = snap(input, ['bossId', 'hpPct', 'elapsedSec', 'inArena', 'seenTriggerIds', 'records']);
  if (!s) return { ok: false, reason: 'invalid-input', fired: [] };
  if (!resolveAct1BossId(s.bossId)) return { ok: false, reason: 'unknown-boss', fired: [] };
  if (!isInt(s.hpPct, 0, 100)) return { ok: false, reason: 'invalid-hp', fired: [] };
  const elapsed = s.elapsedSec ?? 0;
  if (!isInt(elapsed, 0, MAX_ELAPSED_SEC)) return { ok: false, reason: 'invalid-elapsed', fired: [] };
  if (typeof s.inArena !== 'boolean') return { ok: false, reason: 'invalid-arena-flag', fired: [] };
  const seen = snapStrArray(s.seenTriggerIds ?? []);
  const records = snapStrArray(s.records ?? []);
  if (!seen || !records) return { ok: false, reason: 'invalid-ledger', fired: [] };
  if (new Set(seen).size !== seen.length) return { ok: false, reason: 'duplicate-seen', fired: [] };
  for (const id of seen) if (!getTrigger(id)) return { ok: false, reason: 'unknown-seen-trigger', fired: [] };
  // 접두사 강제: 뒤 트리거를 봤는데 앞 트리거 기록이 없으면 위조 상태로 거부.
  // 예외: 격노 없이 처치한 경우 boss_defeat만 있고 boss_enrage가 없는 상태는 정상이다.
  const seenSet = new Set(seen);
  for (const t of ACT1_BOSS_CUTSCENE_TRIGGERS)
    if (seenSet.has(t.id))
      for (const u of ACT1_BOSS_CUTSCENE_TRIGGERS)
        if (u.order < t.order && !seenSet.has(u.id) && !(t.id === 'boss_defeat' && u.id === 'boss_enrage'))
          return { ok: false, reason: 'seen-not-prefix', fired: [] };

  const fired = [];
  const defeatDue = s.hpPct === 0 && records.includes(ACT1_BOSS_DEFEAT_RECORD);
  for (const t of ACT1_BOSS_CUTSCENE_TRIGGERS) {
    if (seenSet.has(t.id)) continue;
    let due = false;
    if (t.kind === 'arena_enter') due = s.inArena;
    else if (t.kind === 'hp_threshold') due = s.inArena && s.hpPct <= t.hpThreshold;
    else if (t.kind === 'enrage') due = !seenSet.has('boss_defeat') && s.inArena && s.hpPct > 0 && (s.hpPct <= t.hpThreshold || elapsed >= t.enrageAfterSec);
    else if (t.kind === 'defeat') due = defeatDue;
    // 격노 전에 처치: 격노는 건너뛰고 격파(엔딩) 컷신으로 진행한다 (격노 미발동이 엔딩을 막으면 안 됨)
    if (!due && t.kind === 'enrage' && defeatDue) continue;
    if (!due) break; // 순서 보장: 앞 트리거가 아직이면 뒤도 발동하지 않는다
    fired.push({ triggerId: t.id, cutsceneId: t.cutsceneId, order: t.order, priority: t.priority, receiptId: receiptIdFor(t.id) });
  }
  return {
    ok: true, bossId: ACT1_BOSS_CANONICAL_ID, fired,
    nextSeenTriggerIds: [...seen, ...fired.map((f) => f.triggerId)],
    grantsRecord: null,
    requiresRecordForDefeat: ACT1_BOSS_DEFEAT_RECORD,
    atomicSave: ['seenTriggerIds'],
  };
}

// 시청 완료 기록: 영수증 키는 트리거당 하나로 고정 — 재전송/재접속 중복 기록 0.
export function planMarkSeen(input) {
  const s = snap(input, ['triggerId', 'seenTriggerIds']);
  if (!s || !getTrigger(s.triggerId)) return { ok: false, reason: 'unknown-trigger' };
  const seen = snapStrArray(s.seenTriggerIds ?? []);
  if (!seen) return { ok: false, reason: 'invalid-ledger' };
  if (new Set(seen).size !== seen.length) return { ok: false, reason: 'duplicate-seen' };
  for (const id of seen) if (!getTrigger(id)) return { ok: false, reason: 'unknown-seen-trigger' };
  const receiptId = receiptIdFor(s.triggerId);
  if (seen.includes(s.triggerId))
    return { ok: true, duplicate: true, triggerId: s.triggerId, receiptId, nextSeenTriggerIds: seen, atomicSave: ['seenTriggerIds'] };
  // 격파를 이미 본 뒤 격노를 기록하는 것은 거부 (처치 후 격노 없음)
  if (s.triggerId === 'boss_enrage' && seen.includes('boss_defeat')) return { ok: false, reason: 'defeat-already-seen' };
  // 앞 트리거를 건너뛴 기록은 거부 (순서 위조 방지).
  // 예외: 격노 없이 처치하면 boss_enrage 없이 boss_defeat 기록이 가능하다.
  const t = getTrigger(s.triggerId);
  for (const u of ACT1_BOSS_CUTSCENE_TRIGGERS)
    if (u.order < t.order && !seen.includes(u.id) && !(t.id === 'boss_defeat' && u.id === 'boss_enrage'))
      return { ok: false, reason: 'seen-not-prefix' };
  return { ok: true, duplicate: false, triggerId: s.triggerId, receiptId, nextSeenTriggerIds: [...seen, s.triggerId], atomicSave: ['seenTriggerIds'] };
}

// 스킵 정책: 첫 시청은 트리거별 플래그를 따르고, 재시청은 항상 스킵 가능.
export function planSkip(input) {
  const s = snap(input, ['triggerId', 'viewCount']);
  if (!s || !getTrigger(s.triggerId)) return { ok: false, reason: 'unknown-trigger', canSkip: false };
  if (!isInt(s.viewCount, 0, 100000)) return { ok: false, reason: 'invalid-view-count', canSkip: false };
  const t = getTrigger(s.triggerId);
  const canSkip = s.viewCount > 0 || t.skippableFirstView;
  return { ok: true, triggerId: s.triggerId, canSkip, reason: canSkip ? 'allowed' : 'first-view-locked' };
}
