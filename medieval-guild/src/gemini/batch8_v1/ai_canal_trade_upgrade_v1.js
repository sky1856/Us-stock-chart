/**
 * ai_canal_trade_upgrade_v1.js
 * Dark Salt Batch 8 — Act 2 canal auto-upgrade (0 -> 3 stages) with idempotent
 * anti-double-deduction & refund boundary, plus ship cargo dispatch pure calculations
 * (rowboat / barge 9.2m / ocean carrack 22m).
 *
 * Pure ES module: 0 imports, 0 external deps, 0 external URLs, 0 Math.random.
 */

export const MODULE_VERSION = '1.0.0';
export const SPEC_ID = 'dark_salt_canal_trade_upgrade_v1';

const FORBIDDEN_KEYS = Object.freeze(new Set(['__proto__', 'constructor', 'prototype']));

const isPlainObject = (value) => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

const safeOwn = (obj, key) => {
  if (!isPlainObject(obj) || typeof key !== 'string' || FORBIDDEN_KEYS.has(key)) return undefined;
  const desc = Object.getOwnPropertyDescriptor(obj, key);
  if (!desc || 'get' in desc || 'set' in desc) return undefined;
  return desc.value;
};

const freezeDeep = (value) => {
  if (value === null || typeof value !== 'object') return value;
  Object.freeze(value);
  for (const key of Object.keys(value)) freezeDeep(value[key]);
  return value;
};

export const CANAL_STAGES = freezeDeep([
  { stage: 0, id: 'blocked', labelKo: '미개통 운하', costGold: 0, costMaterials: {}, unlockedVesselId: null },
  { stage: 1, id: 'shallow_channel', labelKo: '1단계: 수로 준설', costGold: 500, costMaterials: { timber: 20, stone: 10 }, unlockedVesselId: 'rowboat' },
  { stage: 2, id: 'barge_lock', labelKo: '2단계: 바지선 갑문', costGold: 1800, costMaterials: { timber: 60, stone: 45, iron: 20 }, unlockedVesselId: 'barge_9_2m' },
  { stage: 3, id: 'deep_port', labelKo: '3단계: 외해 항만 개통', costGold: 5200, costMaterials: { timber: 140, stone: 120, iron: 65 }, unlockedVesselId: 'carrack_22m' },
]);

export const VESSEL_SPECS = freezeDeep({
  rowboat: { id: 'rowboat', labelKo: '나룻배', lengthM: 4.5, maxCargoUnits: 12, speedMps: 2.8, baseFeeGold: 25, requiredStage: 1 },
  barge_9_2m: { id: 'barge_9_2m', labelKo: '바지선', lengthM: 9.2, maxCargoUnits: 48, speedMps: 3.6, baseFeeGold: 70, requiredStage: 2 },
  carrack_22m: { id: 'carrack_22m', labelKo: '외해 캐랙', lengthM: 22.0, maxCargoUnits: 160, speedMps: 5.2, baseFeeGold: 210, requiredStage: 3 },
});

export const TRADE_GOODS = freezeDeep({
  salt: { id: 'salt', labelKo: '소금', unitWeight: 1, unitPriceGold: 18 },
  ore: { id: 'ore', labelKo: '철광석', unitWeight: 2, unitPriceGold: 42 },
  timber: { id: 'timber', labelKo: '목재', unitWeight: 2, unitPriceGold: 30 },
  spice: { id: 'spice', labelKo: '향신료', unitWeight: 1, unitPriceGold: 95 },
});

export function createCanalState({ gold = 0, materials = {} } = {}) {
  if (!Number.isInteger(gold) || gold < 0) return { ok: false, reason: 'INVALID_GOLD' };
  if (!isPlainObject(materials)) return { ok: false, reason: 'INVALID_MATERIALS' };
  const matCopy = {};
  for (const k of Object.keys(materials)) {
    if (FORBIDDEN_KEYS.has(k)) return { ok: false, reason: 'FORBIDDEN_MATERIAL_KEY' };
    const v = safeOwn(materials, k);
    if (!Number.isInteger(v) || v < 0) return { ok: false, reason: 'INVALID_MATERIAL_QTY', key: k };
    matCopy[k] = v;
  }
  return {
    ok: true,
    state: freezeDeep({
      specId: SPEC_ID,
      moduleVersion: MODULE_VERSION,
      stage: 0,
      gold,
      materials: matCopy,
      consumedTxIds: [],
      refundedTxIds: [],
      lastUpgradeTx: null,
    }),
  };
}

/**
 * Upgrades canal strictly one stage at a time (0->1->2->3).
 * Prevents double deduction by tracking `txId`, and never mutates state on shortfall.
 */
export function upgradeCanalStage(state, targetStage, txId) {
  if (!isPlainObject(state)) return { ok: false, reason: 'INVALID_STATE' };
  if (typeof txId !== 'string' || txId.trim() === '' || FORBIDDEN_KEYS.has(txId)) {
    return { ok: false, reason: 'INVALID_TX_ID' };
  }
  if (state.consumedTxIds.includes(txId)) {
    return freezeDeep({ ok: true, idempotent: true, changed: false, reason: 'DUPLICATE_TX_ID', state });
  }
  if (!Number.isInteger(targetStage) || targetStage < 1 || targetStage > 3) {
    return { ok: false, reason: 'INVALID_TARGET_STAGE' };
  }
  if (targetStage <= state.stage) {
    return freezeDeep({ ok: true, idempotent: true, changed: false, reason: 'STAGE_ALREADY_UNLOCKED', state });
  }
  if (targetStage !== state.stage + 1) {
    return { ok: false, reason: 'STAGE_ORDER_VIOLATION', currentStage: state.stage, requiredStage: state.stage + 1 };
  }

  const spec = CANAL_STAGES[targetStage];
  if (state.gold < spec.costGold) {
    return { ok: false, reason: 'INSUFFICIENT_GOLD', required: spec.costGold, available: state.gold };
  }
  for (const [matKey, reqQty] of Object.entries(spec.costMaterials)) {
    const have = state.materials[matKey] || 0;
    if (have < reqQty) {
      return { ok: false, reason: 'INSUFFICIENT_MATERIAL', material: matKey, required: reqQty, available: have };
    }
  }

  const nextMats = { ...state.materials };
  for (const [matKey, reqQty] of Object.entries(spec.costMaterials)) {
    nextMats[matKey] = (nextMats[matKey] || 0) - reqQty;
  }

  const txRecord = { txId, fromStage: state.stage, toStage: targetStage, costGold: spec.costGold, costMaterials: { ...spec.costMaterials } };
  const nextState = freezeDeep({
    specId: SPEC_ID,
    moduleVersion: MODULE_VERSION,
    stage: targetStage,
    gold: state.gold - spec.costGold,
    materials: nextMats,
    consumedTxIds: [...state.consumedTxIds, txId],
    refundedTxIds: [...state.refundedTxIds],
    lastUpgradeTx: txRecord,
  });

  return freezeDeep({
    ok: true,
    idempotent: false,
    changed: true,
    stage: targetStage,
    unlockedVesselId: spec.unlockedVesselId,
    state: nextState,
  });
}

/**
 * Refunds only the most recent unrefunded upgrade tx exactly once (rollback boundary).
 */
export function refundLastCanalUpgrade(state, refundTxId) {
  if (!isPlainObject(state)) return { ok: false, reason: 'INVALID_STATE' };
  if (typeof refundTxId !== 'string' || refundTxId.trim() === '' || FORBIDDEN_KEYS.has(refundTxId)) {
    return { ok: false, reason: 'INVALID_REFUND_TX_ID' };
  }
  if (!state.lastUpgradeTx) {
    return { ok: false, reason: 'NO_UPGRADE_TO_REFUND' };
  }
  if (state.refundedTxIds.includes(state.lastUpgradeTx.txId) || state.refundedTxIds.includes(refundTxId)) {
    return freezeDeep({ ok: true, idempotent: true, changed: false, reason: 'ALREADY_REFUNDED', state });
  }

  const last = state.lastUpgradeTx;
  const nextMats = { ...state.materials };
  for (const [matKey, qty] of Object.entries(last.costMaterials)) {
    nextMats[matKey] = (nextMats[matKey] || 0) + qty;
  }

  const nextState = freezeDeep({
    specId: SPEC_ID,
    moduleVersion: MODULE_VERSION,
    stage: last.fromStage,
    gold: state.gold + last.costGold,
    materials: nextMats,
    consumedTxIds: [...state.consumedTxIds],
    refundedTxIds: [...state.refundedTxIds, last.txId, refundTxId],
    lastUpgradeTx: null,
  });

  return freezeDeep({
    ok: true,
    idempotent: false,
    changed: true,
    refundedGold: last.costGold,
    refundedMaterials: last.costMaterials,
    state: nextState,
  });
}

/**
 * Pure cargo dispatch calculation: freight fee, cargo value, weight check, and ETA timer.
 */
export function calculateCargoDispatch({ canalStage, vesselId, cargo, distanceM, departAtMs = 0 }) {
  if (!Number.isInteger(canalStage) || canalStage < 0 || canalStage > 3) {
    return { ok: false, reason: 'INVALID_CANAL_STAGE' };
  }
  if (typeof vesselId !== 'string' || !Object.prototype.hasOwnProperty.call(VESSEL_SPECS, vesselId)) {
    return { ok: false, reason: 'UNKNOWN_VESSEL' };
  }
  const vessel = VESSEL_SPECS[vesselId];
  if (canalStage < vessel.requiredStage) {
    return { ok: false, reason: 'VESSEL_LOCKED_BY_STAGE', requiredStage: vessel.requiredStage, canalStage };
  }
  if (!isPlainObject(cargo) || Object.keys(cargo).length === 0) {
    return { ok: false, reason: 'EMPTY_OR_INVALID_CARGO' };
  }
  if (typeof distanceM !== 'number' || !Number.isFinite(distanceM) || distanceM <= 0) {
    return { ok: false, reason: 'INVALID_DISTANCE' };
  }
  if (typeof departAtMs !== 'number' || !Number.isFinite(departAtMs) || departAtMs < 0) {
    return { ok: false, reason: 'INVALID_DEPART_TIME' };
  }

  let totalUnits = 0;
  let cargoValueGold = 0;
  const manifest = [];

  for (const goodId of Object.keys(cargo)) {
    if (FORBIDDEN_KEYS.has(goodId) || !Object.prototype.hasOwnProperty.call(TRADE_GOODS, goodId)) {
      return { ok: false, reason: 'UNKNOWN_TRADE_GOOD', goodId };
    }
    const qty = safeOwn(cargo, goodId);
    if (!Number.isInteger(qty) || qty <= 0) {
      return { ok: false, reason: 'INVALID_CARGO_QTY', goodId };
    }
    const good = TRADE_GOODS[goodId];
    totalUnits += qty * good.unitWeight;
    cargoValueGold += qty * good.unitPriceGold;
    manifest.push({ goodId, labelKo: good.labelKo, qty, weightUnits: qty * good.unitWeight, valueGold: qty * good.unitPriceGold });
  }

  if (totalUnits > vessel.maxCargoUnits) {
    return { ok: false, reason: 'CARGO_OVER_CAPACITY', totalUnits, maxCargoUnits: vessel.maxCargoUnits };
  }

  const travelTimeMs = Math.round((distanceM / vessel.speedMps) * 1000);
  const freightFeeGold = Math.round(vessel.baseFeeGold + (distanceM / 100) * 12 + totalUnits * 1.5);
  const netProfitEstimateGold = cargoValueGold - freightFeeGold;

  return freezeDeep({
    ok: true,
    vesselId: vessel.id,
    vesselLabelKo: vessel.labelKo,
    vesselLengthM: vessel.lengthM,
    totalUnits,
    maxCargoUnits: vessel.maxCargoUnits,
    cargoValueGold,
    freightFeeGold,
    netProfitEstimateGold,
    travelTimeMs,
    departAtMs,
    arrivalAtMs: departAtMs + travelTimeMs,
    manifest,
  });
}
