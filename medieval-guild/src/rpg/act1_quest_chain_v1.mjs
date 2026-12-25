// act1_quest_chain_v1.mjs
// 1막 오프닝 퀘스트 체인 순수 로직. DOM/I/O/난수/시계 읽기 없음.
// 체인: 오두막 상자 열기 → 유품 획득 → 마을 진출 → 소탕 0/5 → 대장간 연마 준비 → 완료
//
// 계약:
// - fail-closed: 공개 함수는 throw하지 않는다. 잘못된 입력/순서 위반은
//   { ok:false, code, state } 로 반환하고 state는 입력과 동일한(변경 없는) 상태다.
//   단, 상태 자체가 무효면 state:null.
// - 멱등: 이미 완료한 단계의 이벤트 재전송은 ok:true, changed:false,
//   duplicate:true, effects:[] 이며 유품 등 보상을 다시 지급하지 않는다.
//   소탕 처치는 eventId로 중복 제거한다(같은 eventId 재전송은 카운트 안 함).
// - 역행금지: 선행 단계 미완료 상태의 후행 이벤트는 거부하고 상태를 바꾸지
//   않는다. 완료된 단계는 어떤 이벤트로도 되돌아가지 않는다.
// - 입력 불변: 입력 state/event를 mutate하지 않고, 반환 state는 deep-frozen.
// - JSON 라운드트립: serializeState/deserializeState. 역직렬화는 단계 간
//   모순(예: 유품 없이 마을 진출, 소탕 미완인데 연마 준비)을 거부한다.
// - 본편 배선·실기기 검증은 이 모듈 범위 밖(module-qa-only).

function deepFreeze(value) {
  if (value !== null && typeof value === 'object') {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

export const BLOCK_META = deepFreeze({
  id: 'act1_quest_chain_v1',
  version: '1.0.0',
  name: '1막 오프닝 퀘스트 체인',
  deterministic: true,
  verification: { module: 'module-qa-only', integration: 'not-verified', device: 'not-verified' },
});

export const SWEEP_TARGET = 5;
export const HEIRLOOM_ITEM_ID = 'heirloom';

export const STEPS = deepFreeze([
  { id: 'cabin_chest', titleKo: '오두막 상자 열기', objectiveKo: '오두막의 상자를 열어 유품을 챙겨라.' },
  { id: 'village_advance', titleKo: '마을 진출', objectiveKo: '유품을 들고 마을로 나아가라.' },
  { id: 'sweep', titleKo: '주변 소탕', objectiveKo: '마을 주변의 위협을 소탕하라.' },
  { id: 'forge_polish', titleKo: '대장간 연마 준비', objectiveKo: '대장간에서 유품 연마를 준비하라.' },
]);
const STEP_IDS = STEPS.map((s) => s.id);
export const STAGE_IDS = deepFreeze([...STEP_IDS, 'complete']);

const EVENT_TYPES = deepFreeze([
  'open_cabin_chest', 'enter_village', 'sweep_defeat', 'prepare_forge_polish',
]);
const EVENT_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const STATE_KEYS = [
  'version', 'stage', 'heirloomObtained', 'villageEntered',
  'sweepCount', 'forgePolishReady', 'processedSweepEventIds',
];

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}
function exactKeys(obj, allowed) {
  const keys = Object.keys(obj);
  return keys.length === allowed.length && keys.every((k) => allowed.includes(k));
}

// 플래그로부터 현재 단계를 파생한다. 모순이면 null.
function deriveStage(s) {
  const { heirloomObtained: h, villageEntered: v, sweepCount: n, forgePolishReady: f } = s;
  if (typeof h !== 'boolean' || typeof v !== 'boolean' || typeof f !== 'boolean') return null;
  if (!Number.isInteger(n) || n < 0 || n > SWEEP_TARGET) return null;
  if (v && !h) return null;              // 유품 없이 마을 진출 불가
  if (n > 0 && !v) return null;          // 마을 진출 전 소탕 불가
  if (f && n < SWEEP_TARGET) return null; // 소탕 완료 전 연마 준비 불가
  if (f) return 'complete';
  if (n >= SWEEP_TARGET) return 'forge_polish';
  if (v) return 'sweep';
  if (h) return 'village_advance';
  return 'cabin_chest';
}

function validateState(state) {
  if (!isPlainObject(state) || !exactKeys(state, STATE_KEYS)) return false;
  if (state.version !== 1) return false;
  const ids = state.processedSweepEventIds;
  if (!Array.isArray(ids) || ids.length > SWEEP_TARGET) return false;
  if (!ids.every((id) => typeof id === 'string' && EVENT_ID_PATTERN.test(id))) return false;
  if (new Set(ids).size !== ids.length) return false;
  // 소탕 카운트와 처리된 eventId 수는 항상 일치해야 한다(중복/유실 방지).
  if (ids.length !== state.sweepCount) return false;
  const stage = deriveStage(state);
  return stage !== null && stage === state.stage;
}

function buildState(fields) {
  const s = { version: 1, ...fields };
  s.stage = deriveStage(s);
  // 키 순서를 STATE_KEYS로 고정해 직렬화를 결정적으로 만든다.
  const ordered = {};
  for (const k of STATE_KEYS) ordered[k] = k === 'processedSweepEventIds' ? [...s[k]] : s[k];
  return deepFreeze(ordered);
}

export function createAct1QuestChainState() {
  return buildState({
    heirloomObtained: false, villageEntered: false,
    sweepCount: 0, forgePolishReady: false, processedSweepEventIds: [],
  });
}

export function isValidAct1QuestChainState(state) {
  try { return validateState(state); } catch { return false; }
}

export function getCurrentObjective(state) {
  try {
    if (!validateState(state)) return null;
    if (state.stage === 'complete') {
      return deepFreeze({
        stepId: 'complete', titleKo: '1막 오프닝 완료', objectiveKo: '연마 준비를 마쳤다.',
        progress: { current: SWEEP_TARGET, target: SWEEP_TARGET }, complete: true,
      });
    }
    const step = STEPS.find((s) => s.id === state.stage);
    const progress = state.stage === 'sweep'
      ? { current: state.sweepCount, target: SWEEP_TARGET }
      : { current: 0, target: 1 };
    return deepFreeze({ stepId: step.id, titleKo: step.titleKo, objectiveKo: step.objectiveKo, progress, complete: false });
  } catch { return null; }
}

function reject(code, state) {
  return deepFreeze({ ok: false, code, changed: false, duplicate: false, effects: [], state });
}
function accept(state, effects) {
  return deepFreeze({ ok: true, code: 'ok', changed: true, duplicate: false, effects, state });
}
function duplicate(state) {
  return deepFreeze({ ok: true, code: 'duplicate', changed: false, duplicate: true, effects: [], state });
}

export function applyAct1QuestEvent(state, event) {
  try {
    if (!validateState(state)) return reject('invalid_state', null);
    if (!isPlainObject(event) || typeof event.type !== 'string' || !EVENT_TYPES.includes(event.type)) {
      return reject('invalid_event', state);
    }
    // 이벤트별 허용 키만 받는다(여분 키 = 거부).
    const allowed = event.type === 'sweep_defeat' ? ['type', 'eventId'] : ['type'];
    if (!exactKeys(event, allowed)) return reject('invalid_event', state);

    switch (event.type) {
      case 'open_cabin_chest': {
        if (state.heirloomObtained) return duplicate(state);
        const next = buildState({ ...state, heirloomObtained: true });
        return accept(next, [{ type: 'grant_item', itemId: HEIRLOOM_ITEM_ID, quantity: 1 }]);
      }
      case 'enter_village': {
        if (state.villageEntered) return duplicate(state);
        if (!state.heirloomObtained) return reject('prerequisite_not_met', state);
        const next = buildState({ ...state, villageEntered: true });
        return accept(next, [{ type: 'unlock_zone', zoneId: 'village' }]);
      }
      case 'sweep_defeat': {
        if (typeof event.eventId !== 'string' || !EVENT_ID_PATTERN.test(event.eventId)) {
          return reject('invalid_event', state);
        }
        if (state.processedSweepEventIds.includes(event.eventId)) return duplicate(state);
        if (!state.villageEntered) return reject('prerequisite_not_met', state);
        if (state.sweepCount >= SWEEP_TARGET) return duplicate(state); // 초과 처치는 무효(역행/초과 없음)
        const sweepCount = state.sweepCount + 1;
        const next = buildState({
          ...state, sweepCount,
          processedSweepEventIds: [...state.processedSweepEventIds, event.eventId],
        });
        const effects = [{ type: 'sweep_progress', current: sweepCount, target: SWEEP_TARGET }];
        if (sweepCount >= SWEEP_TARGET) effects.push({ type: 'unlock_step', stepId: 'forge_polish' });
        return accept(next, effects);
      }
      case 'prepare_forge_polish': {
        if (state.forgePolishReady) return duplicate(state);
        if (state.sweepCount < SWEEP_TARGET) return reject('prerequisite_not_met', state);
        const next = buildState({ ...state, forgePolishReady: true });
        return accept(next, [{ type: 'forge_polish_ready', itemId: HEIRLOOM_ITEM_ID }]);
      }
      default:
        return reject('invalid_event', state);
    }
  } catch {
    return reject('invalid_input', null);
  }
}

// 편의 래퍼(호출자 가독성용, 전부 applyAct1QuestEvent 경유).
export const openCabinChest = (state) => applyAct1QuestEvent(state, { type: 'open_cabin_chest' });
export const enterVillage = (state) => applyAct1QuestEvent(state, { type: 'enter_village' });
export const recordSweepDefeat = (state, eventId) => applyAct1QuestEvent(state, { type: 'sweep_defeat', eventId });
export const prepareForgePolish = (state) => applyAct1QuestEvent(state, { type: 'prepare_forge_polish' });

export function serializeState(state) {
  try {
    if (!validateState(state)) return null;
    const ordered = {};
    for (const k of STATE_KEYS) ordered[k] = state[k];
    return JSON.stringify(ordered);
  } catch { return null; }
}

export function deserializeState(json) {
  try {
    if (typeof json !== 'string' || json.length === 0 || json.length > 4096) return null;
    const parsed = JSON.parse(json);
    if (!validateState(parsed)) return null;
    return buildState(parsed);
  } catch { return null; }
}
