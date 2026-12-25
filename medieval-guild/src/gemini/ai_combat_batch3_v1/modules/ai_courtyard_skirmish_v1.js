export const MODULE_ID = 'ai_courtyard_skirmish_v1';
export const VERSION = '1.1.0';

export const TOTAL_WAVES = 3;
export const ENCIRCLE_SLOTS = 6;
// Bounded snapshot cap for every externally supplied array (receipts,
// restored processedReceiptIds / encircleAssignments / rosters).
export const MAX_SNAPSHOT_ITEMS = 64;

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

// Descriptor-only own-value read. Any Proxy trap throw / accessor is a
// fail-closed { ok:false }, never an exception to the caller.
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

// Bounded snapshot of an externally supplied array. Array.isArray, the
// length descriptor and every element descriptor are isolated in try/catch
// so a hostile Proxy (throwing getOwnPropertyDescriptor / length) yields
// { ok:false } instead of throwing out of the public step/create.
// Returns plain copied element values (references to element objects are
// kept; callers must snapshot those through readOwnValue before trusting).
function snapshotArray(value, maxItems = MAX_SNAPSHOT_ITEMS) {
  let isArr;
  try {
    isArr = Array.isArray(value);
  } catch {
    return { ok: false, reason: 'PROXY_TRAP_ERROR' };
  }
  if (!isArr) return { ok: false, reason: 'NOT_AN_ARRAY' };
  const lenR = readOwnValue(value, 'length');
  if (!lenR.ok || !lenR.exists) return { ok: false, reason: 'PROXY_TRAP_ERROR' };
  const len = lenR.value;
  if (!Number.isInteger(len) || len < 0 || len > maxItems) {
    return { ok: false, reason: 'ARRAY_TOO_LARGE_OR_INVALID_LENGTH' };
  }
  const out = [];
  for (let i = 0; i < len; i += 1) {
    const r = readOwnValue(value, String(i));
    if (!r.ok) return { ok: false, reason: r.reason };
    if (!r.exists) return { ok: false, reason: 'SPARSE_ARRAY' };
    out.push(r.value);
  }
  return { ok: true, items: out };
}

function isNonEmptyString(v, maxLen = 128) {
  return typeof v === 'string' && v.length > 0 && v.length <= maxLen;
}

// Snapshot an array of unique non-empty strings.
function snapshotStringArray(value, maxItems = MAX_SNAPSHOT_ITEMS) {
  const snap = snapshotArray(value, maxItems);
  if (!snap.ok) return snap;
  const seen = Object.create(null);
  for (const item of snap.items) {
    if (!isNonEmptyString(item)) return { ok: false, reason: 'INVALID_STRING_ITEM' };
    if (seen[item]) return { ok: false, reason: 'DUPLICATE_STRING_ITEM' };
    seen[item] = true;
  }
  return snap;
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

// Validate a host-supplied roster: exactly TOTAL_WAVES waves, each with
// exactly the spec enemy count of unique enemy UIDs, unique across waves.
// Accepts waves: [{ enemyUids: [...] }, ...] or waves: [[...], ...].
function snapshotRoster(wavesValue) {
  const wavesSnap = snapshotArray(wavesValue, TOTAL_WAVES);
  if (!wavesSnap.ok || wavesSnap.items.length !== TOTAL_WAVES) return null;
  const roster = [];
  const seen = Object.create(null);
  for (let w = 0; w < TOTAL_WAVES; w += 1) {
    const entry = wavesSnap.items[w];
    let uidsValue = entry;
    if (entry !== null && typeof entry === 'object') {
      let entryIsArray = false;
      try { entryIsArray = Array.isArray(entry); } catch { return null; }
      if (!entryIsArray) {
        const r = readOwnValue(entry, 'enemyUids');
        if (!r.ok || !r.exists) return null;
        uidsValue = r.value;
      }
    }
    const uidsSnap = snapshotStringArray(uidsValue, WAVE_SPECS[w].enemyCount);
    if (!uidsSnap.ok || uidsSnap.items.length !== WAVE_SPECS[w].enemyCount) return null;
    for (const uid of uidsSnap.items) {
      if (seen[uid]) return null; // UID reused across waves
      seen[uid] = true;
    }
    roster.push(uidsSnap.items.slice());
  }
  return roster;
}

function authorityFields(verified) {
  return {
    hostAuthority: verified ? 'verified' : 'unverified',
    verified,
    // Without host authority the defeat wiring is explicitly held:
    // no receipt can be applied and COURTYARD_CLEARED is unreachable.
    applied: verified,
    wiringHeld: !verified,
  };
}

// createCourtyardSkirmishState(seed, { sessionId, waves: [{ enemyUids }] })
// Host authority requires BOTH a sessionId and the full enemy roster.
// Without them the state is hostAuthority:'unverified' (verified/applied
// false, wiringHeld true) and every defeat receipt is rejected: arbitrary
// fake strings can never clear the courtyard.
export function createCourtyardSkirmishState(seed = 5201, options = undefined) {
  try {
    return createInner(seed, options);
  } catch {
    return deepFreeze({ ok: false, reason: 'PROXY_TRAP_ERROR' });
  }
}

function createInner(seed, options) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    return deepFreeze({ ok: false, reason: 'INVALID_SEED' });
  }
  let sessionId = null;
  let roster = [[], [], []];
  let verified = false;
  if (options !== undefined && options !== null) {
    if (typeof options !== 'object') return deepFreeze({ ok: false, reason: 'INVALID_OPTIONS' });
    const rSession = readOwnValue(options, 'sessionId');
    const rWaves = readOwnValue(options, 'waves');
    const rWaveUids = readOwnValue(options, 'waveEnemyUids');
    if (!rSession.ok || !rWaves.ok || !rWaveUids.ok) {
      return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
    }
    const hasSession = rSession.exists && rSession.value !== null && rSession.value !== undefined;
    const hasWaves = (rWaves.exists && rWaves.value !== null && rWaves.value !== undefined)
      || (rWaveUids.exists && rWaveUids.value !== null && rWaveUids.value !== undefined);
    if (hasSession !== hasWaves) {
      // Half a host binding is not authority; fail closed instead of
      // silently downgrading or half-trusting it.
      return deepFreeze({ ok: false, reason: 'HOST_ROSTER_INCOMPLETE' });
    }
    if (hasSession) {
      if (!isNonEmptyString(rSession.value)) {
        return deepFreeze({ ok: false, reason: 'INVALID_SESSION_ID' });
      }
      const wavesValue = rWaves.exists && rWaves.value != null ? rWaves.value : rWaveUids.value;
      const parsed = snapshotRoster(wavesValue);
      if (!parsed) return deepFreeze({ ok: false, reason: 'INVALID_ENEMY_ROSTER' });
      sessionId = rSession.value;
      roster = parsed;
      verified = true;
    }
  }
  const auth = authorityFields(verified);
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    ...auth,
    state: {
      waveIndex: 0,
      remainingEnemies: WAVE_SPECS[0].enemyCount,
      status: 'in_progress',
      encircleAssignments: [],
      processedReceiptIds: [],
      slotAngleOffset: null,
      seed,
      tickCount: 0,
      sessionId,
      waveEnemyUids: roster,
      currentWaveEnemyUids: roster[0].slice(),
      defeatedEnemyUids: [],
      ...auth,
    },
  });
}

// Snapshot + fully validate a (possibly restored / hostile) state.
// Returns a plain internal copy or null. Never throws.
function snapshotState(state) {
  const baseKeys = ['waveIndex', 'remainingEnemies', 'status', 'encircleAssignments',
    'processedReceiptIds', 'slotAngleOffset', 'seed', 'tickCount'];
  const sv = {};
  for (const k of baseKeys) {
    const r = readOwnValue(state, k);
    if (!r.ok || !r.exists) return null;
    sv[k] = r.value;
  }
  if (!Number.isInteger(sv.waveIndex) || sv.waveIndex < 0 || sv.waveIndex >= TOTAL_WAVES) return null;
  const spec = WAVE_SPECS[sv.waveIndex];
  if (!Number.isInteger(sv.remainingEnemies) || sv.remainingEnemies < 0 || sv.remainingEnemies > spec.enemyCount) return null;
  if (sv.status !== 'in_progress' && sv.status !== 'cleared') return null;
  if (sv.slotAngleOffset !== null
    && (typeof sv.slotAngleOffset !== 'number' || !Number.isFinite(sv.slotAngleOffset))) return null;
  if (!Number.isInteger(sv.seed) || sv.seed < 0 || sv.seed > 0xffffffff) return null;
  if (!Number.isInteger(sv.tickCount) || sv.tickCount < 0) return null;

  const processedSnap = snapshotStringArray(sv.processedReceiptIds);
  if (!processedSnap.ok) return null;
  const processedReceiptIds = processedSnap.items;

  // Authority binding fields. Absent entirely = legacy pre-authority state,
  // accepted only as unverified wave-1 start (no progress can be forged:
  // receipts stay rejected until a host roster is bound at create time).
  const rSession = readOwnValue(state, 'sessionId');
  const rRoster = readOwnValue(state, 'waveEnemyUids');
  const rDefeated = readOwnValue(state, 'defeatedEnemyUids');
  const rAuthority = readOwnValue(state, 'hostAuthority');
  if (!rSession.ok || !rRoster.ok || !rDefeated.ok || !rAuthority.ok) return null;

  let sessionId = null;
  let roster = [[], [], []];
  let defeatedEnemyUids = [];
  let verified = false;
  const hasBinding = rSession.exists || rRoster.exists || rDefeated.exists || rAuthority.exists;
  if (!hasBinding) {
    if (sv.waveIndex !== 0 || sv.status !== 'in_progress'
      || sv.remainingEnemies !== WAVE_SPECS[0].enemyCount || processedReceiptIds.length !== 0) return null;
  } else {
    if (!rSession.exists || !rRoster.exists || !rDefeated.exists || !rAuthority.exists) return null;
    const defeatedSnap = snapshotStringArray(rDefeated.value);
    if (!defeatedSnap.ok) return null;
    defeatedEnemyUids = defeatedSnap.items;
    if (rAuthority.value === 'verified') {
      if (!isNonEmptyString(rSession.value)) return null;
      const parsed = snapshotRoster(rRoster.value);
      if (!parsed) return null;
      sessionId = rSession.value;
      roster = parsed;
      verified = true;
    } else if (rAuthority.value === 'unverified') {
      if (rSession.value !== null) return null;
      const parsed = snapshotRosterShapeOnly(rRoster.value);
      if (!parsed || parsed.some((w) => w.length !== 0)) return null;
      if (defeatedEnemyUids.length !== 0 || processedReceiptIds.length !== 0) return null;
      if (sv.waveIndex !== 0 || sv.status !== 'in_progress'
        || sv.remainingEnemies !== WAVE_SPECS[0].enemyCount) return null;
    } else {
      return null;
    }
  }

  if (verified) {
    // Cross-check progress against the roster: defeated UIDs must belong
    // to waves up to the current one, every earlier wave fully defeated,
    // remaining exactly the alive count of the current wave, and one
    // processed receipt per defeated enemy. A restored state cannot
    // invent progress the host never confirmed.
    const waveOf = Object.create(null);
    roster.forEach((uids, w) => uids.forEach((uid) => { waveOf[uid] = w; }));
    const defeatedSet = Object.create(null);
    for (const uid of defeatedEnemyUids) {
      if (!(uid in waveOf) || waveOf[uid] > sv.waveIndex) return null;
      defeatedSet[uid] = true;
    }
    for (let w = 0; w < sv.waveIndex; w += 1) {
      if (!roster[w].every((uid) => defeatedSet[uid])) return null;
    }
    const aliveCurrent = roster[sv.waveIndex].filter((uid) => !defeatedSet[uid]).length;
    if (sv.remainingEnemies !== aliveCurrent) return null;
    if (processedReceiptIds.length !== defeatedEnemyUids.length) return null;
    if (sv.status === 'cleared') {
      if (sv.waveIndex !== TOTAL_WAVES - 1 || sv.remainingEnemies !== 0) return null;
    } else if (sv.remainingEnemies === 0) {
      return null; // wave advance / clear happens in the same step
    }
  }

  // Encircle assignments: bounded snapshot, shape-checked. They are
  // recomputed every step; a restored copy only needs to be well-formed
  // and (when verified) consistent with fixed slot mapping.
  const assignSnap = snapshotArray(sv.encircleAssignments);
  if (!assignSnap.ok) return null;
  const defeatedSet = Object.create(null);
  defeatedEnemyUids.forEach((uid) => { defeatedSet[uid] = true; });
  const seenAssignUid = Object.create(null);
  for (const entry of assignSnap.items) {
    if (entry === null || typeof entry !== 'object') return null;
    const rSlot = readOwnValue(entry, 'slotIndex');
    const rX = readOwnValue(entry, 'targetX');
    const rZ = readOwnValue(entry, 'targetZ');
    const rRole = readOwnValue(entry, 'role');
    const rUid = readOwnValue(entry, 'enemyUid');
    if (!rSlot.ok || !rX.ok || !rZ.ok || !rRole.ok || !rUid.ok) return null;
    if (!rSlot.exists || !Number.isInteger(rSlot.value) || rSlot.value < 0 || rSlot.value >= ENCIRCLE_SLOTS) return null;
    if (!rX.exists || typeof rX.value !== 'number' || !Number.isFinite(rX.value)) return null;
    if (!rZ.exists || typeof rZ.value !== 'number' || !Number.isFinite(rZ.value)) return null;
    if (!rRole.exists || (rRole.value !== 'PIN_FRONT' && rRole.value !== 'FLANK_REAR')) return null;
    if (verified && rUid.exists && rUid.value !== null) {
      const idx = roster[sv.waveIndex].indexOf(rUid.value);
      if (idx < 0 || defeatedSet[rUid.value]) return null;
      if (rSlot.value !== idx % ENCIRCLE_SLOTS) return null;
      if (seenAssignUid[rUid.value]) return null;
      seenAssignUid[rUid.value] = true;
    }
  }

  return {
    waveIndex: sv.waveIndex,
    remainingEnemies: sv.remainingEnemies,
    status: sv.status,
    processedReceiptIds: processedReceiptIds.slice(),
    slotAngleOffset: sv.slotAngleOffset,
    seed: sv.seed,
    tickCount: sv.tickCount,
    sessionId,
    roster,
    defeatedEnemyUids: defeatedEnemyUids.slice(),
    verified,
  };
}

// Roster shape check without count requirements (unverified empty roster).
function snapshotRosterShapeOnly(value) {
  const snap = snapshotArray(value, TOTAL_WAVES);
  if (!snap.ok || snap.items.length !== TOTAL_WAVES) return null;
  const out = [];
  for (const entry of snap.items) {
    const inner = snapshotStringArray(entry);
    if (!inner.ok) return null;
    out.push(inner.items);
  }
  return out;
}

// Fixed-slot assignments: each enemy keeps slotIndex = rosterIndex % 6 for
// the whole wave (8/10-enemy waves share slots), angle depends only on the
// slot, never on how many enemies are still alive. A survivor's target
// therefore does not move when a neighbour dies (same anchor assumed).
function buildAssignments(st, waveIndex, defeatedSet, angleOffset, ax, az) {
  const spec = WAVE_SPECS[waveIndex];
  const assignments = [];
  const pushSlot = (slotIndex, enemyUid, rosterIndex) => {
    const angle = angleOffset + (slotIndex / ENCIRCLE_SLOTS) * Math.PI * 2;
    assignments.push({
      slotIndex,
      enemyUid,
      rosterIndex,
      ring: rosterIndex === null ? 0 : Math.floor(rosterIndex / ENCIRCLE_SLOTS),
      targetX: Number((ax + Math.cos(angle) * spec.radius).toFixed(3)),
      targetZ: Number((az + Math.sin(angle) * spec.radius).toFixed(3)),
      role: slotIndex % 2 === 0 ? 'PIN_FRONT' : 'FLANK_REAR',
    });
  };
  if (st.verified) {
    const uids = st.roster[waveIndex];
    for (let i = 0; i < uids.length; i += 1) {
      if (defeatedSet[uids[i]]) continue;
      pushSlot(i % ENCIRCLE_SLOTS, uids[i], i);
    }
  } else {
    const count = Math.min(st.remainingEnemies, ENCIRCLE_SLOTS);
    for (let i = 0; i < count; i += 1) pushSlot(i, null, null);
  }
  return assignments;
}

function publicState(st, patch) {
  const auth = authorityFields(st.verified);
  return {
    waveIndex: patch.waveIndex,
    remainingEnemies: patch.remainingEnemies,
    status: patch.status,
    encircleAssignments: patch.encircleAssignments,
    processedReceiptIds: patch.processedReceiptIds,
    slotAngleOffset: patch.slotAngleOffset,
    seed: st.seed,
    tickCount: st.tickCount + 1,
    sessionId: st.sessionId,
    waveEnemyUids: st.roster.map((uids) => uids.slice()),
    currentWaveEnemyUids: st.roster[patch.waveIndex].slice(),
    defeatedEnemyUids: patch.defeatedEnemyUids,
    ...auth,
  };
}

export function stepCourtyardSkirmish(state, input) {
  try {
    return stepInner(state, input);
  } catch {
    // Last-resort isolation: a hostile Proxy anywhere in state/input must
    // fail closed, never throw out of the public step.
    return deepFreeze({ ok: false, reason: 'PROXY_TRAP_ERROR' });
  }
}

function stepInner(state, input) {
  if (!state || typeof state !== 'object' || !input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const st = snapshotState(state);
  if (!st) return deepFreeze({ ok: false, reason: 'INVALID_STATE' });

  const rReceiptIds = readOwnValue(input, 'defeatReceiptIds');
  const rReceipts = readOwnValue(input, 'defeatReceipts');
  const rDefeated = readOwnValue(input, 'enemiesDefeatedThisTick');
  const rAnchorX = readOwnValue(input, 'anchorX');
  const rAnchorZ = readOwnValue(input, 'anchorZ');
  if (!rReceiptIds.ok || !rReceipts.ok || !rDefeated.ok || !rAnchorX.ok || !rAnchorZ.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  const ax = rAnchorX.exists ? rAnchorX.value : 0;
  const az = rAnchorZ.exists ? rAnchorZ.value : 0;
  if (typeof ax !== 'number' || !Number.isFinite(ax) || typeof az !== 'number' || !Number.isFinite(az)) {
    return deepFreeze({ ok: false, reason: 'INVALID_ANCHOR_COORDS' });
  }

  // Defeat receipts: structured host-confirmed objects only.
  // { receiptId, sessionId, wave, enemyUid, hostConfirmed: true }
  // Legacy bare strings are rejected outright.
  const rawReceipts = [];
  for (const field of [rReceiptIds, rReceipts]) {
    if (!field.exists || field.value === undefined || field.value === null) continue;
    const snap = snapshotArray(field.value);
    if (!snap.ok) return deepFreeze({ ok: false, reason: 'INVALID_DEFEAT_RECEIPTS' });
    rawReceipts.push(...snap.items);
  }
  if (rawReceipts.length > MAX_SNAPSHOT_ITEMS) {
    return deepFreeze({ ok: false, reason: 'INVALID_DEFEAT_RECEIPTS' });
  }
  if (rDefeated.exists && rDefeated.value !== rawReceipts.length) {
    return deepFreeze({ ok: false, reason: 'DEFEATED_COUNT_RECEIPT_MISMATCH' });
  }

  const receipts = [];
  for (const raw of rawReceipts) {
    if (typeof raw === 'string') {
      return deepFreeze({ ok: false, reason: 'STRING_RECEIPT_FORBIDDEN' });
    }
    if (raw === null || typeof raw !== 'object') {
      return deepFreeze({ ok: false, reason: 'INVALID_DEFEAT_RECEIPT' });
    }
    const rId = readOwnValue(raw, 'receiptId');
    const rSession = readOwnValue(raw, 'sessionId');
    const rWave = readOwnValue(raw, 'wave');
    const rWaveIndex = readOwnValue(raw, 'waveIndex');
    const rEnemy = readOwnValue(raw, 'enemyUid');
    const rHost = readOwnValue(raw, 'hostConfirmed');
    if (!rId.ok || !rSession.ok || !rWave.ok || !rWaveIndex.ok || !rEnemy.ok || !rHost.ok) {
      return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
    }
    let wave = null;
    if (rWave.exists && rWave.value !== undefined) wave = rWave.value;
    if (rWaveIndex.exists && rWaveIndex.value !== undefined) {
      if (!Number.isInteger(rWaveIndex.value)) {
        return deepFreeze({ ok: false, reason: 'INVALID_DEFEAT_RECEIPT' });
      }
      if (wave !== null && wave !== rWaveIndex.value + 1) {
        return deepFreeze({ ok: false, reason: 'INVALID_DEFEAT_RECEIPT' });
      }
      wave = rWaveIndex.value + 1;
    }
    if (!rId.exists || !isNonEmptyString(rId.value)
      || !rSession.exists || !isNonEmptyString(rSession.value)
      || !Number.isInteger(wave)
      || !rEnemy.exists || !isNonEmptyString(rEnemy.value)
      || !rHost.exists || rHost.value !== true) {
      return deepFreeze({ ok: false, reason: 'INVALID_DEFEAT_RECEIPT' });
    }
    receipts.push({
      receiptId: rId.value, sessionId: rSession.value, wave, enemyUid: rEnemy.value,
    });
  }

  if (receipts.length > 0) {
    if (!st.verified) {
      // No host authority bound at create: wiring held, nothing applies.
      return deepFreeze({
        ok: false, reason: 'HOST_AUTHORITY_UNVERIFIED', ...authorityFields(false),
      });
    }
    if (st.status === 'cleared') {
      return deepFreeze({ ok: false, reason: 'ALREADY_CLEARED' });
    }
    const currentWave = WAVE_SPECS[st.waveIndex].wave;
    for (const rc of receipts) {
      if (rc.sessionId !== st.sessionId) {
        return deepFreeze({ ok: false, reason: 'RECEIPT_SESSION_MISMATCH' });
      }
      if (rc.wave !== currentWave) {
        // Previous- and next-wave receipts are both rejected.
        return deepFreeze({ ok: false, reason: 'RECEIPT_WAVE_MISMATCH' });
      }
    }
    if (receipts.length > st.remainingEnemies) {
      return deepFreeze({ ok: false, reason: 'DEFEAT_RECEIPTS_EXCEED_REMAINING' });
    }
    const processedSet = Object.create(null);
    st.processedReceiptIds.forEach((id) => { processedSet[id] = true; });
    const defeatedSet = Object.create(null);
    st.defeatedEnemyUids.forEach((uid) => { defeatedSet[uid] = true; });
    const rosterSet = Object.create(null);
    st.roster[st.waveIndex].forEach((uid) => { rosterSet[uid] = true; });
    const seenReceipt = Object.create(null);
    const seenEnemy = Object.create(null);
    for (const rc of receipts) {
      if (seenReceipt[rc.receiptId] || processedSet[rc.receiptId]) {
        return deepFreeze({ ok: false, reason: 'DUPLICATE_DEFEAT_RECEIPT' });
      }
      seenReceipt[rc.receiptId] = true;
      if (!rosterSet[rc.enemyUid]) {
        return deepFreeze({ ok: false, reason: 'RECEIPT_ENEMY_NOT_IN_WAVE' });
      }
      if (seenEnemy[rc.enemyUid]) {
        return deepFreeze({ ok: false, reason: 'DUPLICATE_ENEMY_UID' });
      }
      seenEnemy[rc.enemyUid] = true;
      if (defeatedSet[rc.enemyUid]) {
        return deepFreeze({ ok: false, reason: 'ENEMY_ALREADY_DEFEATED' });
      }
    }
  }

  const auth = authorityFields(st.verified);
  if (st.status === 'cleared') {
    return deepFreeze({
      ok: true,
      moduleId: MODULE_ID,
      version: VERSION,
      ...auth,
      events: [],
      state: publicState(st, {
        waveIndex: st.waveIndex,
        remainingEnemies: st.remainingEnemies,
        status: st.status,
        encircleAssignments: [],
        processedReceiptIds: st.processedReceiptIds.slice(),
        slotAngleOffset: st.slotAngleOffset,
        defeatedEnemyUids: st.defeatedEnemyUids.slice(),
      }),
    });
  }

  const events = [];
  let waveIndex = st.waveIndex;
  const defeatedEnemyUids = st.defeatedEnemyUids.concat(receipts.map((rc) => rc.enemyUid));
  const processedReceiptIds = st.processedReceiptIds.concat(receipts.map((rc) => rc.receiptId));
  let remaining = st.remainingEnemies - receipts.length;
  let status = st.status;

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

  let slotAngleOffset = st.slotAngleOffset;
  if (slotAngleOffset === null || waveIndex !== st.waveIndex) {
    slotAngleOffset = mulberry32((st.seed + waveIndex * 97) >>> 0)() * Math.PI * 2;
  }
  const defeatedSet = Object.create(null);
  defeatedEnemyUids.forEach((uid) => { defeatedSet[uid] = true; });
  const encircleAssignments = status === 'cleared'
    ? []
    : buildAssignments(st, waveIndex, defeatedSet, slotAngleOffset, ax, az);

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    ...auth,
    events,
    state: publicState(st, {
      waveIndex,
      remainingEnemies: remaining,
      status,
      encircleAssignments,
      processedReceiptIds,
      slotAngleOffset,
      defeatedEnemyUids,
    }),
  });
}

export const CANONICAL = deepFreeze({
  siegePhase: 'courtyard_skirmish',
  siegeRef: '#763',
  roleMap: { PIN_FRONT: 'infantry', FLANK_REAR: 'cavalry' },
  defeatReceipt: 'host_confirmed_structured_only',
  unverifiedWiring: 'held',
});
