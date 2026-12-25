// CCC5: 1막 엔드투엔드 순수 로직 계약 (튜토리얼→필드→카타콤→아즈고라스 격파→2막 해금)
// 신규 모듈. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 미검증.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});

export const ACT1_BOSS_ID = 'blood_lord';
export const ACT1_BOSS_ALIASES = Object.freeze({ azgorath: ACT1_BOSS_ID, blood_lord: ACT1_BOSS_ID });
export const BOSS_DEFEAT_RECORD = 'boss_defeat:blood_lord';
export const ACT2_UNLOCK_RECORD = 'act2_unlock';
export const MAX_LEDGER_ENTRIES = 1000;
export const XP_LEVEL_THRESHOLDS = Object.freeze([0, 100, 300, 600, 1000, 1500]);

export const ACT1_STAGES = Object.freeze([
  Object.freeze({ id: 'tutorial', labelKo: '튜토리얼', zone: 'arden_castle', minLevel: 1, xp: 100, silver: 50 }),
  Object.freeze({ id: 'field', labelKo: '피의 황무지·저주받은 숲', zone: 'blood_wasteland', minLevel: 2, xp: 200, silver: 100 }),
  Object.freeze({ id: 'catacombs', labelKo: '카타콤·피의 회랑·심연 제단', zone: 'catacombs', minLevel: 3, xp: 300, silver: 200 }),
  Object.freeze({ id: 'boss', labelKo: '아즈고라스 격파', zone: 'abyss_altar', minLevel: 4, xp: 400, silver: 1000 }),
  Object.freeze({ id: 'act2_unlock', labelKo: '2막 항구 요새 해금', zone: 'harbor_fortress', minLevel: 5, xp: 0, silver: 0 }),
]);

const STAGE_BY_ID = new Map(ACT1_STAGES.map((s) => [s.id, s]));
const EVENT_TYPES = new Set(['complete_stage', 'boss_defeat', 'unlock_act2']);
const ID_RE = /^[a-z][a-z0-9_:-]{0,63}$/;
const HANGUL_RE = /[가-힣]/;

function fail(reason) { return { ok: false, reason, silver: 0, xp: 0, duplicate: false }; }

// descriptor 전용 스냅샷: getter를 실행하지 않고, sparse/accessor/과대 깊이를 거부한다.
function snapshot(value, depth = 0) {
  if (depth > 8) return { ok: false };
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return { ok: true, value };
  if (typeof value === 'number') return Number.isFinite(value) ? { ok: true, value } : { ok: false };
  if (Array.isArray(value)) {
    const out = [];
    for (let i = 0; i < value.length; i += 1) {
      const d = Object.getOwnPropertyDescriptor(value, String(i));
      if (!d || !('value' in d)) return { ok: false };
      const s = snapshot(d.value, depth + 1);
      if (!s.ok) return { ok: false };
      out.push(s.value);
    }
    return { ok: true, value: out };
  }
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return { ok: false };
    const out = {};
    for (const key of Object.getOwnPropertyNames(value)) {
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !('value' in d)) return { ok: false };
      const s = snapshot(d.value, depth + 1);
      if (!s.ok) return { ok: false };
      out[key] = s.value;
    }
    return { ok: true, value: out };
  }
  return { ok: false };
}

export function levelForXp(xp) {
  if (!Number.isSafeInteger(xp) || xp < 0) return null;
  let level = 1;
  for (let i = 0; i < XP_LEVEL_THRESHOLDS.length; i += 1) {
    if (xp >= XP_LEVEL_THRESHOLDS[i]) level = i + 1;
  }
  return level;
}

export function validateStage(raw) {
  const s = snapshot(raw);
  if (!s.ok) return fail('stage-snapshot');
  const st = s.value;
  const known = STAGE_BY_ID.get(st.id);
  if (!known) return fail('stage-unregistered');
  if (st.labelKo !== known.labelKo || !HANGUL_RE.test(st.labelKo)) return fail('stage-label');
  if (st.zone !== known.zone || st.minLevel !== known.minLevel) return fail('stage-spec');
  if (st.xp !== known.xp || st.silver !== known.silver) return fail('stage-reward');
  return { ok: true, stage: known };
}

export function validateCatalog(stages = ACT1_STAGES) {
  const s = snapshot(stages);
  if (!s.ok || !Array.isArray(s.value) || s.value.length !== ACT1_STAGES.length) return fail('catalog-shape');
  for (let i = 0; i < ACT1_STAGES.length; i += 1) {
    if (s.value[i].id !== ACT1_STAGES[i].id) return fail('catalog-order');
    const v = validateStage(s.value[i]);
    if (!v.ok) return v;
    if (i > 0 && s.value[i].minLevel < s.value[i - 1].minLevel) return fail('catalog-level-order');
  }
  return { ok: true, count: ACT1_STAGES.length };
}

export function createInitialState() {
  return { version: 1, completedStageIds: [], records: [], receipts: [], silver: 0, xp: 0, level: 1, act2Unlocked: false };
}

function ownRecordFor(stageId) {
  if (stageId === 'boss') return BOSS_DEFEAT_RECORD;
  if (stageId === 'act2_unlock') return ACT2_UNLOCK_RECORD;
  return `act1_stage:${stageId}`;
}
function ownReceiptFor(stageId) { return `act1_receipt:${stageId}`; }

export function validateState(raw) {
  const s = snapshot(raw);
  if (!s.ok) return fail('state-snapshot');
  const st = s.value;
  if (st.version !== 1) return fail('state-version');
  if (!Array.isArray(st.completedStageIds) || !Array.isArray(st.records) || !Array.isArray(st.receipts)) return fail('state-shape');
  if (st.records.length > MAX_LEDGER_ENTRIES || st.receipts.length > MAX_LEDGER_ENTRIES) return fail('state-ledger-cap');
  if (!Number.isSafeInteger(st.silver) || st.silver < 0) return fail('state-silver');
  if (!Number.isSafeInteger(st.xp) || st.xp < 0) return fail('state-xp');
  if (st.level !== levelForXp(st.xp)) return fail('state-level-mismatch');
  if (typeof st.act2Unlocked !== 'boolean') return fail('state-unlock-type');
  // 완료는 선형 접두사만 허용 (위조 완료 거부)
  if (st.completedStageIds.length > ACT1_STAGES.length) return fail('state-prefix');
  for (let i = 0; i < st.completedStageIds.length; i += 1) {
    if (st.completedStageIds[i] !== ACT1_STAGES[i].id) return fail('state-prefix');
  }
  for (const list of [st.records, st.receipts]) {
    const seen = new Set();
    for (const entry of list) {
      if (typeof entry !== 'string' || !ID_RE.test(entry) || seen.has(entry)) return fail('state-ledger-entry');
      seen.add(entry);
    }
  }
  // 자체 기록/영수증은 완료 단계와 정확히 대응해야 한다. 타 시스템 장부 항목은 허용(무시).
  const done = new Set(st.completedStageIds);
  for (const stage of ACT1_STAGES) {
    const hasRecord = st.records.includes(ownRecordFor(stage.id));
    const hasReceipt = st.receipts.includes(ownReceiptFor(stage.id));
    if (done.has(stage.id) !== hasRecord || done.has(stage.id) !== hasReceipt) return fail('state-record-mismatch');
  }
  if (st.act2Unlocked !== done.has('act2_unlock')) return fail('state-unlock-mismatch');
  // 보상 합계보다 적으면 부분 저장/누락으로 본다 (타 수입으로 더 많은 것은 허용)
  let earnedSilver = 0; let earnedXp = 0;
  for (const id of st.completedStageIds) { earnedSilver += STAGE_BY_ID.get(id).silver; earnedXp += STAGE_BY_ID.get(id).xp; }
  if (st.silver < earnedSilver || st.xp < earnedXp) return fail('state-reward-shortfall');
  return { ok: true, state: st };
}

function resolveStageId(event) {
  if (event.type === 'boss_defeat') {
    if (typeof event.bossId !== 'string' || !Object.prototype.hasOwnProperty.call(ACT1_BOSS_ALIASES, event.bossId)) return null;
    return 'boss';
  }
  if (event.type === 'unlock_act2') return 'act2_unlock';
  return typeof event.stageId === 'string' && STAGE_BY_ID.has(event.stageId) ? event.stageId : null;
}

// 한 단계 전진 계획. 성공 반환 전에 저장 가능 여부(장부 상한·안전 정수)를 먼저 검사한다.
export function planAdvance(rawState, rawEvent) {
  const v = validateState(rawState);
  if (!v.ok) return v;
  const e = snapshot(rawEvent);
  if (!e.ok) return fail('event-snapshot');
  const event = e.value;
  if (typeof event.eventId !== 'string' || !ID_RE.test(event.eventId)) return fail('event-id');
  if (!EVENT_TYPES.has(event.type)) return fail('event-type');
  if (event.runId !== undefined && (typeof event.runId !== 'string' || !ID_RE.test(event.runId))) return fail('event-run-id');
  const stageId = resolveStageId(event);
  if (!stageId) return fail('event-target');
  // complete_stage로 보스/해금을 우회할 수 없다
  if (event.type === 'complete_stage' && (stageId === 'boss' || stageId === 'act2_unlock')) return fail('event-bypass');
  const state = v.state;
  const stage = STAGE_BY_ID.get(stageId);
  if (state.completedStageIds.includes(stageId)) {
    return { ok: true, duplicate: true, silver: 0, xp: 0, stageId, state, atomicSave: null };
  }
  const expected = ACT1_STAGES[state.completedStageIds.length];
  if (!expected || expected.id !== stageId) return fail('stage-out-of-order');
  if (state.level < stage.minLevel) return fail('stage-level-gate');
  // 저장 가능성 선검사: 성공인데 저장이 누락되는 케이스 차단 (#310 교훈)
  if (state.records.length + 1 > MAX_LEDGER_ENTRIES || state.receipts.length + 1 > MAX_LEDGER_ENTRIES) return fail('ledger-full');
  if (state.silver + stage.silver > Number.MAX_SAFE_INTEGER) return fail('silver-overflow');
  if (state.xp + stage.xp > Number.MAX_SAFE_INTEGER) return fail('xp-overflow');
  const next = {
    version: 1,
    completedStageIds: [...state.completedStageIds, stageId],
    records: [...state.records, ownRecordFor(stageId)],
    receipts: [...state.receipts, ownReceiptFor(stageId)],
    silver: state.silver + stage.silver,
    xp: state.xp + stage.xp,
    level: levelForXp(state.xp + stage.xp),
    act2Unlocked: stageId === 'act2_unlock' ? true : state.act2Unlocked,
  };
  return {
    ok: true, duplicate: false, stageId, silver: stage.silver, xp: stage.xp,
    record: ownRecordFor(stageId), receiptId: ownReceiptFor(stageId), state: next,
    atomicSave: { keys: ['completedStageIds', 'records', 'receipts', 'silver', 'xp', 'level', 'act2Unlocked'], receiptId: ownReceiptFor(stageId) },
  };
}

// 전 구간 시뮬레이션: 중간 실패 시 원본 상태를 바꾸지 않는다(원자적).
export function simulateAct1Run(rawState, rawEvents) {
  const v = validateState(rawState);
  if (!v.ok) return v;
  const e = snapshot(rawEvents);
  if (!e.ok || !Array.isArray(e.value) || e.value.length > 100) return fail('events-shape');
  let state = v.state;
  const trace = [];
  let silver = 0; let xp = 0;
  for (const event of e.value) {
    const step = planAdvance(state, event);
    if (!step.ok) return { ...fail(step.reason), state: v.state, trace, applied: trace.length };
    trace.push({ stageId: step.stageId, duplicate: step.duplicate, silver: step.silver, xp: step.xp });
    silver += step.silver; xp += step.xp;
    state = step.state;
  }
  return { ok: true, state, trace, silver, xp, act2Unlocked: state.act2Unlocked };
}

// 저장→재접속 복원 계약: JSON 왕복 후에도 같은 상태로 검증되어야 한다.
export function planReconnect(rawState) {
  const v = validateState(rawState);
  if (!v.ok) return v;
  let restored;
  try { restored = JSON.parse(JSON.stringify(v.state)); } catch { return fail('reconnect-parse'); }
  const rv = validateState(restored);
  if (!rv.ok) return rv;
  return { ok: true, state: rv.state, act2Unlocked: rv.state.act2Unlocked, bossDefeated: rv.state.records.includes(BOSS_DEFEAT_RECORD) };
}

export function nextStage(rawState) {
  const v = validateState(rawState);
  if (!v.ok) return v;
  const stage = ACT1_STAGES[v.state.completedStageIds.length] || null;
  return { ok: true, stage, done: stage === null };
}
