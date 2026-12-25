// act1_quest_chain_v1.mjs
// 1막 오프닝 퀘스트 체인 순수 로직. DOM/I/O/난수/시계 읽기 없음.
// 체인: 오두막 상자 열기 → 직업별 유품 수령 → 마을 진출 → 소탕 0/5
//       → 대장간 연마 준비(prepareForgePolish) → 완료
//
// v1.3.0 (닷 8063350493 항목1, state version 3): 상태/영수증에 ownerId+slotId
//   결합(타 소유자/슬롯 재사용 차단), 요구표는 #739 단일 export 를 실제
//   import 해 파생(복사표 제거, 이 PR은 #739 브랜치 스택), 레벨 상한 50,
//   forgeUpgradeReady 는 보유 유품/소유자/슬롯 일치까지 확인.
// #741 보완 계약 (v1.2.0, state version 2):
// - prepareForgePolish ≠ forgeUpgradeReady:
//   prepareForgePolish는 퀘스트 단계 "연마 준비" 완료일 뿐이다. 레벨/재료를
//   요구하지도 소비하지도 않으며, 업그레이드 가능을 뜻하지 않는다.
//   실제 업그레이드 가능 여부는 별도 순수 판정 forgeUpgradeReady()가
//   (연마 준비 완료 AND 레벨>=12 AND 골드>=150 AND iron>=8 AND
//   leather>=4)일 때만 true다. 요구치는 #739 act1_economy_balance_v1
//   단일 5단계표 RELIC_STAGES stage2 를 그대로 참조한 고정값이며
//   (FORGE_UPGRADE_REQUIREMENT), 호출자가 requiredMaterials 로 임의
//   요구치(예: {dirt:1})를 주입할 수 없다 — 그런 컨텍스트는 거부된다.
// - 공통 eventId: 모든 이벤트가 eventId를 필수로 가진다. 수락된 eventId는
//   종류를 가리지 않고 재전송 시 duplicate로 중복 제거된다.
//   거부(prerequisite/invalid)된 이벤트는 eventId를 소비하지 않으므로
//   같은 eventId로 나중에 재시도할 수 있다. 이미 완료한 단계의 재전송
//   (의미상 중복)도 eventId를 소비하지 않는다.
// - mutable input 비변이 + descriptor snapshot: 입력 state/event/context
//   (재료 맵 포함)를 mutate하지 않고 own data descriptor 만 읽는다.
//   accessor(getter) descriptor 가 있으면 getter를 단 한 번도 호출하지
//   않고 거부한다(event.type getter 호출 0회). 비열거/심볼/미지 키도
//   거부다. 반환 state는 거부/중복 시에도 입력과 별개의 deep-frozen
//   복사본이다.
// - 공통 eventKey 규격: eventId 는 #740 killId 와 같은 규격이다.
//   영숫자 시작, 영숫자·_·:·- 허용, 최대 80자 (예: 'battle:1').
// - 직업별 유품: 상태 생성 시 jobId를 확정하고 유품ID는 heirloom_<jobId>로
//   직업마다 다르다. 수령 시 수령영수증(heirloomReceipt)이 상태에 기록되어
//   중복 재전송 시에도 원래 영수증이 그대로 유지된다(재지급 없음).
//   직업 로스터는 본편 확정 전이라 allowlist를 발명하지 않고 jobId 패턴만
//   검증한다.
// - fail-closed: 공개 함수는 throw하지 않는다. 잘못된 입력/순서 위반은
//   { ok:false, code, state } 로 반환한다. 상태 자체가 무효면 state:null.
// - 역행금지: 선행 단계 미완료 상태의 후행 이벤트는 거부하고 상태를 바꾸지
//   않는다. 완료된 단계는 어떤 이벤트로도 되돌아가지 않는다.
// - JSON 라운드트립: serializeState/deserializeState. 역직렬화는 단계 간
//   모순, 영수증/직업 불일치, eventId 수 불일치를 거부한다.
//   state version 1(영수증/jobId 없음)은 본편 미배선 상태라 마이그레이션 없이
//   거부한다(없는 영수증을 지어내지 않는다).
// - 본편 배선·실기기 검증은 이 모듈 범위 밖(module-qa-only).

import { MAX_LEVEL, RELIC_STAGES } from '../../modules/act1_economy_balance_v1.mjs';
export { MAX_LEVEL };

function deepFreeze(value) {
  if (value !== null && typeof value === 'object') {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

export const BLOCK_META = deepFreeze({
  id: 'act1_quest_chain_v1',
  version: '1.3.0',
  name: '1막 오프닝 퀘스트 체인',
  deterministic: true,
  eventKey: 'alnum_start_[A-Za-z0-9_:-]_max80',
  forgeUpgradeRequirement: {
    targetStage: RELIC_STAGES[1].stage, requiredLevel: RELIC_STAGES[1].requiredLevel,
    gold: RELIC_STAGES[1].gold, materials: { ...RELIC_STAGES[1].materials },
  },
  maxLevel: MAX_LEVEL,
  binding: 'ownerId+slotId_on_state_and_receipt',
  verification: { module: 'module-qa-only', integration: 'not-verified', device: 'not-verified' },
});

export const SWEEP_TARGET = 5;
// #739 단일 export 실제 공유: 복사표 없이 RELIC_STAGES stage2 에서 파생.
export const FORGE_UPGRADE_REQUIREMENT = deepFreeze({
  targetStage: RELIC_STAGES[1].stage,
  requiredLevel: RELIC_STAGES[1].requiredLevel,
  gold: RELIC_STAGES[1].gold,
  materials: { ...RELIC_STAGES[1].materials },
  source: 'act1_economy_balance_v1 RELIC_STAGES[stage=2]',
});
export const FORGE_UPGRADE_MIN_LEVEL = FORGE_UPGRADE_REQUIREMENT.requiredLevel;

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
export const EVENT_KEY_MAX_LENGTH = 80;
const EVENT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_:\-]{0,79}$/;
export function isValidEventKey(value) {
  return typeof value === 'string' && EVENT_ID_PATTERN.test(value)
    && value !== '__proto__' && value !== 'constructor' && value !== 'prototype';
}
const JOB_ID_PATTERN = /^[a-z][a-z0-9_]{1,31}$/;
const MATERIAL_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const STATE_KEYS = [
  'version', 'ownerId', 'slotId', 'jobId', 'stage', 'heirloomObtained', 'heirloomReceipt',
  'villageEntered', 'sweepCount', 'forgePolishPrepared', 'processedEventIds',
];
const RECEIPT_KEYS = ['receiptId', 'itemId', 'jobId', 'eventId', 'ownerId', 'slotId'];
const MAX_PROCESSED_EVENT_IDS = 1 + 1 + SWEEP_TARGET + 1; // 상자+마을+소탕+연마준비

export function isValidJobId(jobId) {
  return typeof jobId === 'string' && JOB_ID_PATTERN.test(jobId);
}
export function heirloomItemIdForJob(jobId) {
  return isValidJobId(jobId) ? `heirloom_${jobId}` : null;
}
function receiptIdForEvent(eventId) {
  return `heirloom_receipt_${eventId}`;
}

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}
function exactKeys(obj, allowed) {
  const keys = Object.keys(obj);
  return keys.length === allowed.length && keys.every((k) => allowed.includes(k));
}

// descriptor snapshot: own 열거 가능 data descriptor 만 읽는다.
// accessor/비열거/심볼 키가 있으면 getter를 호출하지 않고 null.
// allowedKeys 가 있으면 정확히 그 키 집합이어야 한다.
function snapshotDescriptorObject(raw, allowedKeys = null) {
  try {
    if (!isPlainObject(raw)) return null;
    if (Object.getOwnPropertySymbols(raw).length > 0) return null;
    const descriptors = Object.getOwnPropertyDescriptors(raw);
    const out = {};
    for (const key of Object.keys(descriptors)) {
      if (allowedKeys && !allowedKeys.includes(key)) return null;
      const desc = descriptors[key];
      if (!desc.enumerable || !('value' in desc)) return null;
      out[key] = desc.value;
    }
    if (allowedKeys && Object.keys(out).length !== allowedKeys.length) return null;
    return out;
  } catch { return null; }
}
function snapshotDescriptorArray(raw, maxLen) {
  try {
    if (!Array.isArray(raw) || Object.getPrototypeOf(raw) !== Array.prototype) return null;
    if (Object.getOwnPropertySymbols(raw).length > 0) return null;
    const descriptors = Object.getOwnPropertyDescriptors(raw);
    const lenDesc = descriptors.length;
    if (!lenDesc || !('value' in lenDesc)) return null;
    const len = lenDesc.value;
    if (!Number.isInteger(len) || len < 0 || len > maxLen) return null;
    const out = [];
    for (const key of Object.keys(descriptors)) {
      if (key === 'length') continue;
      if (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= len) return null;
      const desc = descriptors[key];
      if (!desc.enumerable || !('value' in desc)) return null;
      out[Number(key)] = desc.value;
    }
    if (out.length !== len) return null;
    for (let i = 0; i < len; i += 1) {
      if (!Object.prototype.hasOwnProperty.call(out, i)) return null;
    }
    return out;
  } catch { return null; }
}

function snapshotState(raw) {
  const snap = snapshotDescriptorObject(raw, STATE_KEYS);
  if (snap === null) return null;
  const ids = snapshotDescriptorArray(snap.processedEventIds, MAX_PROCESSED_EVENT_IDS);
  if (ids === null) return null;
  snap.processedEventIds = ids;
  if (snap.heirloomReceipt !== null) {
    const receipt = snapshotDescriptorObject(snap.heirloomReceipt, RECEIPT_KEYS);
    if (receipt === null) return null;
    snap.heirloomReceipt = receipt;
  }
  return snap;
}
function snapshotEvent(raw) {
  // event.type/eventId getter 호출 0회: accessor면 여기서 거부된다.
  return snapshotDescriptorObject(raw, ['type', 'eventId']);
}
function snapshotMaterials(raw) {
  const snap = snapshotDescriptorObject(raw);
  if (snap === null) return null;
  const entries = Object.entries(snap);
  if (entries.length > 32) return null;
  const out = {};
  for (const [k, v] of entries) {
    if (!MATERIAL_ID_PATTERN.test(k)) return null;
    if (!Number.isInteger(v) || v < 0 || v > 1000000) return null;
    out[k] = v;
  }
  return out;
}

// 플래그로부터 현재 단계를 파생한다. 모순이면 null.
function deriveStage(s) {
  const { heirloomObtained: h, villageEntered: v, sweepCount: n, forgePolishPrepared: f } = s;
  if (typeof h !== 'boolean' || typeof v !== 'boolean' || typeof f !== 'boolean') return null;
  if (!Number.isInteger(n) || n < 0 || n > SWEEP_TARGET) return null;
  if (v && !h) return null;               // 유품 없이 마을 진출 불가
  if (n > 0 && !v) return null;           // 마을 진출 전 소탕 불가
  if (f && n < SWEEP_TARGET) return null; // 소탕 완료 전 연마 준비 불가
  if (f) return 'complete';
  if (n >= SWEEP_TARGET) return 'forge_polish';
  if (v) return 'sweep';
  if (h) return 'village_advance';
  return 'cabin_chest';
}

function validateSnapshot(s) {
  if (s === null || s.version !== 3 || !isValidJobId(s.jobId)) return false;
  if (!ID_PATTERN.test(s.ownerId ?? '') || !ID_PATTERN.test(s.slotId ?? '')) return false;
  const ids = s.processedEventIds;
  if (!Array.isArray(ids) || ids.length > MAX_PROCESSED_EVENT_IDS) return false;
  if (!ids.every((id) => isValidEventKey(id))) return false;
  if (new Set(ids).size !== ids.length) return false;
  const stage = deriveStage(s);
  if (stage === null || stage !== s.stage) return false;
  // 수락된 이벤트 수와 단계 진행이 항상 일치해야 한다(중복/유실 방지).
  const accepted = (s.heirloomObtained ? 1 : 0) + (s.villageEntered ? 1 : 0)
    + s.sweepCount + (s.forgePolishPrepared ? 1 : 0);
  if (ids.length !== accepted) return false;
  // 수령영수증: 유품 수령과 동치이며 직업/아이템/최초 eventId와 일치해야 한다.
  if (!s.heirloomObtained) return s.heirloomReceipt === null;
  const r = s.heirloomReceipt;
  if (!isPlainObject(r) || !exactKeys(r, RECEIPT_KEYS)) return false;
  return r.ownerId === s.ownerId && r.slotId === s.slotId && r.jobId === s.jobId
    && r.itemId === heirloomItemIdForJob(s.jobId)
    && isValidEventKey(r.eventId)
    && r.receiptId === receiptIdForEvent(r.eventId)
    && ids[0] === r.eventId; // 상자 열기가 항상 첫 수락 이벤트
}

function buildState(fields) {
  const s = { version: 3, ...fields };
  s.stage = deriveStage(s);
  // 키 순서를 STATE_KEYS로 고정해 직렬화를 결정적으로 만든다.
  // 중첩 배열/영수증도 복사해 입력과 참조를 공유하지 않는다.
  const ordered = {};
  for (const k of STATE_KEYS) {
    if (k === 'processedEventIds') ordered[k] = [...s[k]];
    else if (k === 'heirloomReceipt') ordered[k] = s[k] === null ? null : { ...s[k] };
    else ordered[k] = s[k];
  }
  return deepFreeze(ordered);
}

export function createAct1QuestChainState(jobId, ownerId, slotId) {
  try {
    if (!isValidJobId(jobId)) return null;
    if (typeof ownerId !== 'string' || !ID_PATTERN.test(ownerId)) return null;
    if (typeof slotId !== 'string' || !ID_PATTERN.test(slotId)) return null;
    return buildState({
      ownerId, slotId, jobId, heirloomObtained: false, heirloomReceipt: null,
      villageEntered: false, sweepCount: 0,
      forgePolishPrepared: false, processedEventIds: [],
    });
  } catch { return null; }
}

export function isValidAct1QuestChainState(state) {
  try { return validateSnapshot(snapshotState(state)); } catch { return false; }
}

export function getHeirloomReceipt(state) {
  try {
    const snap = snapshotState(state);
    if (!validateSnapshot(snap) || snap.heirloomReceipt === null) return null;
    return deepFreeze({ ...snap.heirloomReceipt });
  } catch { return null; }
}

export function getCurrentObjective(state) {
  try {
    const snap = snapshotState(state);
    if (!validateSnapshot(snap)) return null;
    const heirloomItemId = heirloomItemIdForJob(snap.jobId);
    if (snap.stage === 'complete') {
      return deepFreeze({
        stepId: 'complete', titleKo: '1막 오프닝 완료', objectiveKo: '연마 준비를 마쳤다.',
        progress: { current: SWEEP_TARGET, target: SWEEP_TARGET }, complete: true, heirloomItemId,
      });
    }
    const step = STEPS.find((s) => s.id === snap.stage);
    const progress = snap.stage === 'sweep'
      ? { current: snap.sweepCount, target: SWEEP_TARGET }
      : { current: 0, target: 1 };
    return deepFreeze({
      stepId: step.id, titleKo: step.titleKo, objectiveKo: step.objectiveKo,
      progress, complete: false, heirloomItemId,
    });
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
    const snap = snapshotState(state);
    if (!validateSnapshot(snap)) return reject('invalid_state', null);
    // 거부/중복 시에도 입력과 별개의 동결 복사본을 돌려준다.
    const unchanged = () => buildState(snap);

    const ev = snapshotEvent(event);
    if (ev === null || typeof ev.type !== 'string' || !EVENT_TYPES.includes(ev.type)
      || !isValidEventKey(ev.eventId)) {
      return reject('invalid_event', unchanged());
    }
    // 공통 eventId 중복 제거: 종류가 달라도 수락된 eventId 재전송은 중복이다.
    if (snap.processedEventIds.includes(ev.eventId)) return duplicate(unchanged());

    const processedEventIds = [...snap.processedEventIds, ev.eventId];
    switch (ev.type) {
      case 'open_cabin_chest': {
        if (snap.heirloomObtained) return duplicate(unchanged()); // 영수증 유지, 재지급 없음
        const receipt = {
          receiptId: receiptIdForEvent(ev.eventId),
          itemId: heirloomItemIdForJob(snap.jobId),
          jobId: snap.jobId,
          eventId: ev.eventId,
          ownerId: snap.ownerId,
          slotId: snap.slotId,
        };
        const next = buildState({
          ...snap, heirloomObtained: true, heirloomReceipt: receipt, processedEventIds,
        });
        return accept(next, [{
          type: 'grant_item', itemId: receipt.itemId, quantity: 1, receipt: { ...receipt },
        }]);
      }
      case 'enter_village': {
        if (snap.villageEntered) return duplicate(unchanged());
        if (!snap.heirloomObtained) return reject('prerequisite_not_met', unchanged());
        const next = buildState({ ...snap, villageEntered: true, processedEventIds });
        return accept(next, [{ type: 'unlock_zone', zoneId: 'village' }]);
      }
      case 'sweep_defeat': {
        if (!snap.villageEntered) return reject('prerequisite_not_met', unchanged());
        if (snap.sweepCount >= SWEEP_TARGET) return duplicate(unchanged()); // 초과 처치는 무효
        const sweepCount = snap.sweepCount + 1;
        const next = buildState({ ...snap, sweepCount, processedEventIds });
        const effects = [{ type: 'sweep_progress', current: sweepCount, target: SWEEP_TARGET }];
        if (sweepCount >= SWEEP_TARGET) effects.push({ type: 'unlock_step', stepId: 'forge_polish' });
        return accept(next, effects);
      }
      case 'prepare_forge_polish': {
        // 퀘스트 "연마 준비" 완료일 뿐이다. 레벨/재료 요구·소비 없음.
        // 업그레이드 가능 여부는 forgeUpgradeReady()가 따로 판정한다.
        if (snap.forgePolishPrepared) return duplicate(unchanged());
        if (snap.sweepCount < SWEEP_TARGET) return reject('prerequisite_not_met', unchanged());
        const next = buildState({ ...snap, forgePolishPrepared: true, processedEventIds });
        return accept(next, [{
          type: 'forge_polish_prepared',
          itemId: heirloomItemIdForJob(snap.jobId),
          upgradeReady: false, // 준비 완료 ≠ 업그레이드 가능 (Lv12+재료 별도)
        }]);
      }
      default:
        return reject('invalid_event', unchanged());
    }
  } catch {
    return reject('invalid_input', null);
  }
}

// 편의 래퍼(호출자 가독성용, 전부 applyAct1QuestEvent 경유). eventId 필수.
export const openCabinChest = (state, eventId) => applyAct1QuestEvent(state, { type: 'open_cabin_chest', eventId });
export const enterVillage = (state, eventId) => applyAct1QuestEvent(state, { type: 'enter_village', eventId });
export const recordSweepDefeat = (state, eventId) => applyAct1QuestEvent(state, { type: 'sweep_defeat', eventId });
export const prepareForgePolish = (state, eventId) => applyAct1QuestEvent(state, { type: 'prepare_forge_polish', eventId });

// 실제 대장간 업그레이드 가능 판정. prepareForgePolish(퀘스트 준비)와 분리된
// 순수 판정으로, 상태를 바꾸지 않고 eventId도 소비하지 않는다.
// ready = 연마 준비 완료 AND level>=12 AND gold>=150 AND iron>=8 AND leather>=4
// 요구치는 #739 단일표 stage2 고정값이다. requiredMaterials 같은 임의
// 요구치 주입은 미지 키로 거부된다(fail-closed).
export function forgeUpgradeReady(state, context) {
  const requirement = {
    targetStage: FORGE_UPGRADE_REQUIREMENT.targetStage,
    requiredLevel: FORGE_UPGRADE_REQUIREMENT.requiredLevel,
    requiredGold: FORGE_UPGRADE_REQUIREMENT.gold,
    requiredMaterials: { ...FORGE_UPGRADE_REQUIREMENT.materials },
  };
  const closed = (code) => deepFreeze({
    ready: false, code, minLevel: FORGE_UPGRADE_MIN_LEVEL, ...requirement,
    reasons: [code], missingGold: 0, missingMaterials: [],
  });
  try {
    const snap = snapshotState(state);
    if (!validateSnapshot(snap)) return closed('invalid_state');
    const ctx = snapshotDescriptorObject(context, ['ownerId', 'slotId', 'heirloomItemId', 'level', 'gold', 'ownedMaterials']);
    if (ctx === null) return closed('invalid_context');
    const owned = snapshotMaterials(ctx.ownedMaterials);
    if (!Number.isInteger(ctx.level) || ctx.level < 1 || ctx.level > MAX_LEVEL
      || !Number.isInteger(ctx.gold) || ctx.gold < 0 || ctx.gold > 1000000000
      || owned === null) {
      return closed('invalid_context');
    }
    const reasons = [];
    if (ctx.ownerId !== snap.ownerId) reasons.push('owner_mismatch');
    if (ctx.slotId !== snap.slotId) reasons.push('slot_mismatch');
    // 보유 유품 확인: 수령영수증과 같은 아이템을 실제로 보유해야 한다.
    if (!snap.heirloomObtained || snap.heirloomReceipt === null
      || ctx.heirloomItemId !== snap.heirloomReceipt.itemId) reasons.push('heirloom_not_owned');
    if (!snap.forgePolishPrepared) reasons.push('forge_polish_not_prepared');
    if (ctx.level < FORGE_UPGRADE_REQUIREMENT.requiredLevel) reasons.push('level_below_minimum');
    const missingGold = Math.max(0, FORGE_UPGRADE_REQUIREMENT.gold - ctx.gold);
    if (missingGold > 0) reasons.push('gold_missing');
    const missingMaterials = Object.entries(FORGE_UPGRADE_REQUIREMENT.materials)
      .map(([itemId, req]) => {
        const have = owned[itemId] ?? 0;
        return { itemId, required: req, owned: have, missing: Math.max(0, req - have) };
      })
      .filter((m) => m.missing > 0)
      .sort((a, b) => (a.itemId < b.itemId ? -1 : 1));
    if (missingMaterials.length > 0) reasons.push('materials_missing');
    const ready = reasons.length === 0;
    return deepFreeze({
      ready, code: ready ? 'ready' : 'not_ready',
      minLevel: FORGE_UPGRADE_MIN_LEVEL, ...requirement,
      reasons, missingGold, missingMaterials,
    });
  } catch {
    return closed('invalid_input');
  }
}

export function serializeState(state) {
  try {
    const snap = snapshotState(state);
    if (!validateSnapshot(snap)) return null;
    return JSON.stringify(buildState(snap));
  } catch { return null; }
}

export function deserializeState(json) {
  try {
    if (typeof json !== 'string' || json.length === 0 || json.length > 4096) return null;
    const parsed = JSON.parse(json);
    const snap = snapshotState(parsed);
    if (!validateSnapshot(snap)) return null;
    return buildState(snap);
  } catch { return null; }
}
