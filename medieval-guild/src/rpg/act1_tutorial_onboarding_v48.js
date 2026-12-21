// EEE4: 1막 튜토리얼 온보딩 5단계 가이드 데이터 (첫 접속→무기 장착→마을 준비→성문 출정→첫 전투)
// 신규 모듈. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 미검증.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});

export const MAX_LEDGER_ENTRIES = 1000;
export const TUTORIAL_RECORD = 'tutorial:act1_complete';

// 단계는 선형 체인이다. 완료 증거(evidence)는 본편이 실제 행동으로 발급한
// 이벤트 유형/대상이 정확히 일치할 때만 인정하고, 보상 영수증 키는 단계당
// 하나로 고정해 재접속·재전송으로 다시 지급되지 않는다.
export const TUTORIAL_STEPS = Object.freeze([
  Object.freeze({
    id: 'first_login', order: 1, labelKo: '첫 접속', zone: 'arden_castle',
    guideKo: '초코 여신의 강림을 확인하고 캐릭터를 살펴보세요.',
    dialogueKo: '잿빛 성에 온 것을 환영하네, 모험가여.',
    highlight: 'character_panel', evidenceType: 'confirm', evidenceTarget: 'goddess_descent',
    silver: 0, xp: 10, skippable: true,
  }),
  Object.freeze({
    id: 'equip_weapon', order: 2, labelKo: '무기 장착', zone: 'arden_castle',
    guideKo: '가방을 열어 지급된 무기를 오른손에 장착하세요.',
    dialogueKo: '빈손으로 성문을 나설 수는 없지. 무기를 들어라.',
    highlight: 'bag_weapon_slot', evidenceType: 'equip', evidenceTarget: 'weaponR',
    silver: 0, xp: 20, skippable: false,
  }),
  Object.freeze({
    id: 'town_preparation', order: 3, labelKo: '마을 준비', zone: 'arden_castle',
    guideKo: '여관 주인에게서 회복 물약을 받아 퀵슬롯에 등록하세요.',
    dialogueKo: '물약 하나면 첫 전투에서 목숨을 건질 수 있어요.',
    highlight: 'quickslot_potion', evidenceType: 'register_quickslot', evidenceTarget: 'healing_potion',
    silver: 50, xp: 20, skippable: true,
  }),
  Object.freeze({
    id: 'gate_departure', order: 4, labelKo: '성문 출정', zone: 'ash_gate',
    guideKo: '잿빛 성문을 지나 피의 황무지로 출정하세요.',
    dialogueKo: '성문 밖은 피의 황무지다. 단단히 준비하게.',
    highlight: 'ash_gate_marker', evidenceType: 'reach', evidenceTarget: 'ash_gate',
    silver: 0, xp: 30, skippable: false,
  }),
  Object.freeze({
    id: 'first_combat', order: 5, labelKo: '첫 전투', zone: 'blood_wasteland',
    guideKo: '황무지의 첫 적을 처치해 전투를 익히세요.',
    dialogueKo: '좋아, 그 기세다! 황무지의 첫 승리를 거둬라.',
    highlight: 'target_outline', evidenceType: 'defeat', evidenceTarget: 'wasteland_bandit',
    silver: 100, xp: 50, skippable: false,
  }),
]);

const STEP_BY_ID = new Map(TUTORIAL_STEPS.map((s) => [s.id, s]));
const ZONES = new Set(['arden_castle', 'ash_gate', 'blood_wasteland']);
const EVIDENCE_TYPES = new Set(['confirm', 'equip', 'register_quickslot', 'reach', 'defeat']);
const HANGUL_RE = /[가-힣]/;

function fail(reason) {
  return { ok: false, reason, silver: 0, xp: 0, duplicate: false };
}

// descriptor 전용 스냅샷: getter를 실행하지 않고 sparse/accessor/과대 깊이를 거부한다.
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

export function receiptIdFor(stepId) {
  return STEP_BY_ID.has(stepId) ? `tutorial:${stepId}` : null;
}

export function validateStep(raw) {
  const s = snapshot(raw);
  if (!s.ok) return fail('step-snapshot');
  const st = s.value;
  const known = STEP_BY_ID.get(st.id);
  if (!known) return fail('step-unregistered');
  if (!ZONES.has(st.zone) || st.zone !== known.zone) return fail('step-zone');
  if (!EVIDENCE_TYPES.has(st.evidenceType) || st.evidenceType !== known.evidenceType) return fail('step-evidence');
  if (st.evidenceTarget !== known.evidenceTarget) return fail('step-evidence-target');
  if (st.order !== known.order || st.highlight !== known.highlight) return fail('step-spec');
  if (st.silver !== known.silver || st.xp !== known.xp || st.skippable !== known.skippable) return fail('step-reward');
  for (const key of ['labelKo', 'guideKo', 'dialogueKo']) {
    if (st[key] !== known[key] || !HANGUL_RE.test(st[key])) return fail('step-label');
  }
  return { ok: true, step: known };
}

export function validateCatalog(steps = TUTORIAL_STEPS) {
  const s = snapshot(steps);
  if (!s.ok || !Array.isArray(s.value) || s.value.length !== TUTORIAL_STEPS.length) return fail('catalog-shape');
  for (let i = 0; i < TUTORIAL_STEPS.length; i += 1) {
    if (s.value[i].id !== TUTORIAL_STEPS[i].id) return fail('catalog-order');
    const v = validateStep(s.value[i]);
    if (!v.ok) return v;
  }
  return { ok: true, count: TUTORIAL_STEPS.length };
}

export function getStep(stepId) {
  return STEP_BY_ID.get(stepId) || null;
}

export function listSteps() {
  return TUTORIAL_STEPS.slice();
}

// 상태 검증: 완료는 선형 접두사만, 영수증은 완료 단계와 1:1 대응해야 한다.
// 공통 장부의 타 시스템 영수증은 위조로 오판하지 않고 무시한다.
function validateState(raw) {
  const s = snapshot(raw);
  if (!s.ok) return fail('state-snapshot');
  const st = s.value;
  if (st === null || typeof st !== 'object' || Array.isArray(st)) return fail('state-shape');
  if (!Array.isArray(st.completedStepIds) || !Array.isArray(st.claimedReceiptIds)) return fail('state-shape');
  if (st.claimedReceiptIds.length > MAX_LEDGER_ENTRIES) return fail('state-ledger-cap');
  if (st.completedStepIds.length > TUTORIAL_STEPS.length) return fail('state-prefix');
  for (let i = 0; i < st.completedStepIds.length; i += 1) {
    if (st.completedStepIds[i] !== TUTORIAL_STEPS[i].id) return fail('state-prefix');
  }
  const own = st.claimedReceiptIds.filter(
    (r) => typeof r === 'string' && r.startsWith('tutorial:'),
  );
  if (own.length !== st.completedStepIds.length) return fail('state-receipt-mismatch');
  for (let i = 0; i < own.length; i += 1) {
    if (own[i] !== receiptIdFor(st.completedStepIds[i])) return fail('state-receipt-mismatch');
  }
  for (const r of st.claimedReceiptIds) {
    if (typeof r !== 'string' || r.length === 0) return fail('state-receipt-shape');
  }
  if (new Set(st.claimedReceiptIds).size !== st.claimedReceiptIds.length) return fail('state-receipt-duplicate');
  return { ok: true, state: st };
}

export function createInitialState() {
  return { completedStepIds: [], claimedReceiptIds: [] };
}

// 다음 가이드 단계 안내. 전부 완료면 완료 기록과 함께 done을 반환한다.
export function planGuide(rawState) {
  const v = validateState(rawState);
  if (!v.ok) return v;
  const done = v.state.completedStepIds.length;
  if (done >= TUTORIAL_STEPS.length) {
    return { ok: true, done: true, record: TUTORIAL_RECORD, nextStep: null, progress: done, total: TUTORIAL_STEPS.length };
  }
  const step = TUTORIAL_STEPS[done];
  return {
    ok: true, done: false, record: null, progress: done, total: TUTORIAL_STEPS.length,
    nextStep: {
      id: step.id, order: step.order, labelKo: step.labelKo, zone: step.zone,
      guideKo: step.guideKo, dialogueKo: step.dialogueKo, highlight: step.highlight,
      skippable: step.skippable,
    },
  };
}

// 단계 완료 계획. 증거 이벤트 유형/대상이 단계 규격과 정확히 일치해야 하고,
// 외부 receiptId 주입은 받지 않는다(고정 키 내부 생성). 보상+영수증은
// 원자 저장 규격으로 함께 반환한다.
export function planCompleteStep(rawInput) {
  const s = snapshot(rawInput);
  if (!s.ok) return fail('input-snapshot');
  const input = s.value;
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return fail('input-shape');
  if ('receiptId' in input) return fail('external-receipt-rejected');
  const v = validateState(input.state);
  if (!v.ok) return v;
  const step = STEP_BY_ID.get(input.stepId);
  if (!step) return fail('step-unregistered');
  const done = v.state.completedStepIds.length;
  if (done >= step.order) {
    return { ok: true, duplicate: true, silver: 0, xp: 0, receiptId: receiptIdFor(step.id), nextState: v.state };
  }
  if (done !== step.order - 1) return fail('step-locked');
  const ev = input.evidence;
  if (ev === null || typeof ev !== 'object' || Array.isArray(ev)) return fail('evidence-shape');
  if (ev.type !== step.evidenceType || ev.target !== step.evidenceTarget) return fail('evidence-mismatch');
  if (v.state.claimedReceiptIds.length >= MAX_LEDGER_ENTRIES) return fail('state-ledger-cap');
  const receiptId = receiptIdFor(step.id);
  const nextState = {
    completedStepIds: [...v.state.completedStepIds, step.id],
    claimedReceiptIds: [...v.state.claimedReceiptIds, receiptId],
  };
  const finished = nextState.completedStepIds.length >= TUTORIAL_STEPS.length;
  return {
    ok: true, duplicate: false, silver: step.silver, xp: step.xp, receiptId,
    record: finished ? TUTORIAL_RECORD : null,
    atomicSave: { rewardAndReceiptTogether: true },
    nextState,
  };
}

// 건너뛰기: skippable 단계만, 보상 없이 완료 처리한다. 무기 장착·성문
// 출정·첫 전투는 건너뛸 수 없다.
export function planSkipStep(rawInput) {
  const s = snapshot(rawInput);
  if (!s.ok) return fail('input-snapshot');
  const input = s.value;
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return fail('input-shape');
  if ('receiptId' in input) return fail('external-receipt-rejected');
  const v = validateState(input.state);
  if (!v.ok) return v;
  const step = STEP_BY_ID.get(input.stepId);
  if (!step) return fail('step-unregistered');
  const done = v.state.completedStepIds.length;
  if (done >= step.order) {
    return { ok: true, duplicate: true, silver: 0, xp: 0, receiptId: receiptIdFor(step.id), nextState: v.state };
  }
  if (done !== step.order - 1) return fail('step-locked');
  if (!step.skippable) return fail('step-not-skippable');
  if (v.state.claimedReceiptIds.length >= MAX_LEDGER_ENTRIES) return fail('state-ledger-cap');
  const receiptId = receiptIdFor(step.id);
  return {
    ok: true, duplicate: false, skipped: true, silver: 0, xp: 0, receiptId,
    record: null, atomicSave: { rewardAndReceiptTogether: true },
    nextState: {
      completedStepIds: [...v.state.completedStepIds, step.id],
      claimedReceiptIds: [...v.state.claimedReceiptIds, receiptId],
    },
  };
}
