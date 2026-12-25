export const MODULE_ID = 'ai_courtyard_skirmish_v1';
export const VERSION = '1.0.0';

export const TOTAL_WAVES = 3;
export const ENCIRCLE_SLOTS = 6;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function readOwnValue(obj, key) {
  if (obj === null || typeof obj !== 'object') return { ok: false, reason: 'INVALID_OBJECT' };
  let desc;
  try {
    desc = Object.getOwnPropertyDescriptor(obj, key);
  } catch {
    return { ok: false, reason: 'PROXY_TRAP_ERROR' };
  }
  if (!desc) return { ok: true, exists: false, value: undefined };
  if (typeof desc.get === 'function' || typeof desc.set === 'function') {
    return { ok: false, reason: 'ACCESSOR_FORBIDDEN' };
  }
  return { ok: true, exists: true, value: desc.value };
}

function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) deepFreeze(value[keys[i]]);
  return value;
}

const WAVE_SPECS = Object.freeze([
  Object.freeze({ wave: 1, nameKo: '1차 안뜰 수비대', enemyCount: 6, radius: 5.5 }),
  Object.freeze({ wave: 2, nameKo: '2차 중장갑 돌격조', enemyCount: 8, radius: 6.2 }),
  Object.freeze({ wave: 3, nameKo: '3차 근위 포위조', enemyCount: 10, radius: 6.8 }),
]);

export function createCourtyardSkirmishState(seed = 5201) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    return deepFreeze({ ok: false, reason: 'INVALID_SEED' });
  }
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: {
      waveIndex: 0,
      remainingEnemies: WAVE_SPECS[0].enemyCount,
      status: 'in_progress',
      encircleAssignments: [],
      processedReceiptIds: [],
      slotAngleOffset: null,
      seed,
      tickCount: 0,
    },
  });
}

export function stepCourtyardSkirmish(state, input) {
  if (!state || typeof state !== 'object' || !input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  // state 검증 (own descriptor)
  const sKeys = ['waveIndex','remainingEnemies','status','encircleAssignments','processedReceiptIds','slotAngleOffset','seed','tickCount'];
  const sv = {};
  for (const k of sKeys) { const r = readOwnValue(state, k); if (!r.ok || !r.exists) return deepFreeze({ ok: false, reason: 'INVALID_STATE' }); sv[k] = r.value; }
  if (!Number.isInteger(sv.waveIndex) || sv.waveIndex < 0 || sv.waveIndex >= TOTAL_WAVES) return deepFreeze({ ok: false, reason: 'INVALID_STATE' });
  if (!Number.isInteger(sv.remainingEnemies) || sv.remainingEnemies < 0 || sv.remainingEnemies > WAVE_SPECS[sv.waveIndex].enemyCount) return deepFreeze({ ok: false, reason: 'INVALID_STATE' });
  if (!['in_progress','cleared'].includes(sv.status) || !Array.isArray(sv.encircleAssignments) || !Array.isArray(sv.processedReceiptIds)) return deepFreeze({ ok: false, reason: 'INVALID_STATE' });
  if (sv.slotAngleOffset !== null && (typeof sv.slotAngleOffset !== 'number' || !Number.isFinite(sv.slotAngleOffset))) return deepFreeze({ ok: false, reason: 'INVALID_STATE' });
  if (!Number.isInteger(sv.seed) || !Number.isInteger(sv.tickCount) || sv.tickCount < 0) return deepFreeze({ ok: false, reason: 'INVALID_STATE' });
  state = sv;
  const rReceipt = readOwnValue(input, 'defeatReceiptIds');
  if (!rReceipt.ok) return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  const rDefeated = readOwnValue(input, 'enemiesDefeatedThisTick');
  const rAnchorX = readOwnValue(input, 'anchorX');
  const rAnchorZ = readOwnValue(input, 'anchorZ');
  if (!rDefeated.ok || !rAnchorX.ok || !rAnchorZ.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  // 처치 영수증: 실제 UID 목록이 정본. 개수만으로는 cleared 불가.
  let receiptIds = [];
  if (rReceipt.exists) {
    if (!Array.isArray(rReceipt.value)) return deepFreeze({ ok: false, reason: 'INVALID_DEFEAT_RECEIPTS' });
    const seenR = Object.create(null);
    for (let i = 0; i < rReceipt.value.length; i += 1) {
      const d = Object.getOwnPropertyDescriptor(rReceipt.value, String(i));
      if (!d || typeof d.get === 'function' || typeof d.set === 'function' || typeof d.value !== 'string' || !d.value) return deepFreeze({ ok: false, reason: 'INVALID_DEFEAT_RECEIPTS' });
      if (seenR[d.value]) return deepFreeze({ ok: false, reason: 'DUPLICATE_DEFEAT_RECEIPT' });
      seenR[d.value] = true; receiptIds.push(d.value);
    }
  }
  const defeated = receiptIds.length;
  if (rDefeated.exists && rDefeated.value !== defeated) return deepFreeze({ ok: false, reason: 'DEFEATED_COUNT_RECEIPT_MISMATCH' });
  const ax = rAnchorX.exists ? rAnchorX.value : 0;
  const az = rAnchorZ.exists ? rAnchorZ.value : 0;
  if (typeof ax !== 'number' || !Number.isFinite(ax) || typeof az !== 'number' || !Number.isFinite(az)) {
    return deepFreeze({ ok: false, reason: 'INVALID_ANCHOR_COORDS' });
  }

  if (state.status === 'cleared') {
    return deepFreeze({ ok: true, events: [], state: { ...state, tickCount: state.tickCount + 1 } });
  }

  const events = [];
  let waveIndex = state.waveIndex;
  const fresh = receiptIds.filter((id) => !state.processedReceiptIds.includes(id));
  const processedReceiptIds = state.processedReceiptIds.concat(fresh);
  let remaining = Math.max(0, state.remainingEnemies - fresh.length);
  let status = state.status;

  if (remaining === 0) {
    if (waveIndex + 1 >= TOTAL_WAVES) {
      status = 'cleared';
      events.push('COURTYARD_CLEARED');
    } else {
      waveIndex += 1;
      remaining = WAVE_SPECS[waveIndex].enemyCount;
      events.push(`WAVE_START:${WAVE_SPECS[waveIndex].wave}`);
    }
  }

  const spec = WAVE_SPECS[waveIndex];
  let slotAngleOffset = state.slotAngleOffset;
  if (slotAngleOffset === null || waveIndex !== state.waveIndex) {
    slotAngleOffset = mulberry32((state.seed + waveIndex * 97) >>> 0)() * Math.PI * 2;
  }
  const angleOffset = slotAngleOffset;
  const activeCount = Math.min(remaining, ENCIRCLE_SLOTS);
  const encircleAssignments = [];
  for (let i = 0; i < activeCount; i += 1) {
    const angle = angleOffset + (i / activeCount) * Math.PI * 2;
    encircleAssignments.push({
      slotIndex: i,
      targetX: Number((ax + Math.cos(angle) * spec.radius).toFixed(3)),
      targetZ: Number((az + Math.sin(angle) * spec.radius).toFixed(3)),
      role: i % 2 === 0 ? 'PIN_FRONT' : 'FLANK_REAR',
    });
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    events,
    state: {
      waveIndex,
      remainingEnemies: remaining,
      status,
      encircleAssignments,
      processedReceiptIds,
      slotAngleOffset,
      seed: state.seed,
      tickCount: state.tickCount + 1,
    },
  });
}

export const CANONICAL = deepFreeze({ siegePhase: 'courtyard_skirmish', siegeRef: '#763', roleMap: { PIN_FRONT:'infantry', FLANK_REAR:'cavalry' } });
