import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MODULE_VERSION,
  MAX_CALM_STEPS,
  WARHORSE_BASE_PCT,
  MOUNT_SPRINT_MULT,
  MOUNT_SPRINT_CAP_PCT,
  MOUNT_SYSTEM_MAPPING,
  WILD_HORSE_ARCHETYPES,
  createWildHorseState,
  stepWildHorseTaming,
  computeMountSpeed,
} from '../wild_horse_taming_v1.js';

function revoked(target) {
  const r = Proxy.revocable(target, {});
  r.revoke();
  return r.proxy;
}
function created(archetypeId = 'plains_bay', seed = 1) {
  const r = createWildHorseState({ horseUid: 'h-1', archetypeId, seed, timeMs: 0 });
  assert.equal(r.ok, true, JSON.stringify(r));
  return r.state;
}
function approached(archetypeId = 'plains_bay', seed = 1) {
  const r = stepWildHorseTaming(created(archetypeId, seed), { action: 'approach', txId: 'tx-approach', timeMs: 10, crouched: true });
  assert.equal(r.ok, true, JSON.stringify(r));
  return r.state;
}
function tamedState(archetypeId = 'ash_warhorse') {
  // plains_bay/seed 1 is the original QA's deterministic tame path; for other
  // archetypes forge only the status on a module-created state (speed probe).
  if (archetypeId === 'plains_bay') {
    let s = approached('plains_bay', 1);
    for (let i = 0; i < 3; i++) s = stepWildHorseTaming(s, { action: 'calm', txId: `c${i}`, timeMs: 20 + i * 10 }).state;
    const t = stepWildHorseTaming(s, { action: 'attempt_tame', txId: 't1', timeMs: 60 });
    assert.equal(t.state.status, 'tamed');
    return t.state;
  }
  return { ...created(archetypeId, 1), status: 'tamed', attempts: 1 };
}

test('version 1.1.0 and creation result passes own validate on every public path', () => {
  assert.equal(MODULE_VERSION, '1.1.0');
  for (const archetypeId of Object.keys(WILD_HORSE_ARCHETYPES)) {
    const r = createWildHorseState({ horseUid: 'h-1', archetypeId, seed: 7, timeMs: 5 });
    assert.equal(r.ok, true);
    assert.equal(r.state.version, '1.1.0');
    assert.equal(typeof r.state.archetypeId, 'string');
    assert.equal(r.verified, false);
    assert.equal(r.applied, false);
    assert.equal(r.candidateOnly, true);
    assert.equal(r.requiresHostVerification, true);
    assert.equal(computeMountSpeed(r.state).ok, true, archetypeId);
    assert.equal(stepWildHorseTaming(r.state, { action: 'approach', txId: 'a', timeMs: 6 }).ok, true, archetypeId);
  }
  // stale 1.0.0 state is not silently accepted under the new version
  assert.equal(computeMountSpeed({ ...created(), version: '1.0.0' }).ok, false);
});

test('revoked Proxy fail-closed (no TypeError) at every public boundary', () => {
  const state = created();
  const cases = [
    () => createWildHorseState(revoked({})),
    () => createWildHorseState(revoked([])),
    () => computeMountSpeed(revoked({})),
    () => computeMountSpeed(revoked([])),
    () => computeMountSpeed(state, revoked({})),
    () => computeMountSpeed(state, revoked([])),
    () => stepWildHorseTaming(revoked({}), { action: 'approach', txId: 'x', timeMs: 1 }),
    () => stepWildHorseTaming(state, revoked({})),
    () => stepWildHorseTaming(state, revoked([])),
    () => createWildHorseState(),
    () => computeMountSpeed(),
    () => computeMountSpeed(null, null),
    () => stepWildHorseTaming(),
    () => stepWildHorseTaming(null, null),
  ];
  for (const fn of cases) {
    let r;
    assert.doesNotThrow(() => { r = fn(); });
    assert.equal(r.ok, false);
    assert.equal(r.applied, false);
    assert.equal(r.verified, false);
    assert.equal(typeof r.error, 'string');
  }
});

test('revoked Proxy / hostile nested values fail-closed without coercion', () => {
  const state = created();
  let hits = 0;
  const evilId = { toString() { hits++; return 'plains_bay'; }, [Symbol.toPrimitive]() { hits++; return 'plains_bay'; } };

  const nested = [
    // nested ledger array itself revoked, and revoked/hostile elements
    () => computeMountSpeed({ ...state, consumedTxIds: revoked([]) }),
    () => computeMountSpeed({ ...state, consumedTxIds: [revoked({})] }),
    () => computeMountSpeed({ ...state, consumedTxIds: [evilId] }),
    // nested state id fields revoked / coercible objects
    () => computeMountSpeed({ ...state, archetypeId: revoked({}) }),
    () => computeMountSpeed({ ...state, archetypeId: evilId }),
    () => computeMountSpeed({ ...state, horseUid: revoked({}) }),
    () => computeMountSpeed({ ...state, status: revoked({}) }),
    () => computeMountSpeed({ ...tamedState(), saddleId: revoked({}) }),
    () => computeMountSpeed({ ...tamedState(), saddleId: { toString() { hits++; return 'saddle_leather'; } } }),
    () => computeMountSpeed({ ...tamedState(), bardingId: { toString() { hits++; return 'barding_iron'; } } }),
    () => computeMountSpeed({ ...state, stableId: revoked({}) }),
    // nested input fields revoked / coercible
    () => createWildHorseState({ horseUid: revoked({}), archetypeId: 'plains_bay', seed: 1, timeMs: 0 }),
    () => createWildHorseState({ horseUid: 'h', archetypeId: revoked({}), seed: 1, timeMs: 0 }),
    () => stepWildHorseTaming(state, { action: revoked({}), txId: 'x', timeMs: 1 }),
    () => stepWildHorseTaming(state, { action: 'approach', txId: revoked({}), timeMs: 1 }),
    () => stepWildHorseTaming(state, { action: 'approach', txId: 'x', timeMs: 1, crouched: revoked({}) }),
    () => computeMountSpeed(state, { sprinting: revoked({}) }),
    () => stepWildHorseTaming(tamedState('plains_bay'), { action: 'equip_tack', txId: 'e', timeMs: 100, tackId: revoked({}) }),
    () => stepWildHorseTaming(tamedState('plains_bay'), { action: 'equip_tack', txId: 'e', timeMs: 100, tackId: { toString() { hits++; return 'saddle_leather'; } } }),
    () => stepWildHorseTaming(tamedState('plains_bay'), { action: 'register_stable', txId: 'e', timeMs: 100, stableId: revoked({}) }),
    () => stepWildHorseTaming(tamedState('plains_bay'), { action: 'unequip_tack', txId: 'e', timeMs: 100, slot: revoked({}) }),
    // throwing traps on state / input / opts
    () => computeMountSpeed(new Proxy({}, { getPrototypeOf() { throw new Error('boom'); } })),
    () => createWildHorseState(new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('boom'); } })),
    () => stepWildHorseTaming(state, new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('boom'); } })),
    () => computeMountSpeed(state, new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('boom'); } })),
    () => computeMountSpeed(new Proxy({ ...state }, { ownKeys() { throw new Error('boom'); } })),
  ];
  for (const fn of nested) {
    let r;
    assert.doesNotThrow(() => { r = fn(); });
    assert.equal(r.ok, false, JSON.stringify(r));
    assert.equal(r.verified, false);
    assert.equal(r.applied, false);
  }
  assert.equal(hits, 0);
});

test('createWildHorseState: archetypeId object toString/Symbol.toPrimitive never runs, never stored', () => {
  let hits = 0;
  for (const bad of [
    { toString() { hits++; return 'plains_bay'; } },
    { [Symbol.toPrimitive]() { hits++; return 'plains_bay'; } },
    ['plains_bay'],
    Symbol('plains_bay'),
    123n,
    null,
    undefined,
    ' plains_bay ',
    '__proto__',
    'constructor',
  ]) {
    const r = createWildHorseState({ horseUid: 'h', archetypeId: bad, seed: 1, timeMs: 0 });
    assert.equal(r.ok, false, String(typeof bad));
    assert.equal(r.state, undefined);
  }
  assert.equal(hits, 0);
});

test('calm cap: 20 ok, 21st rejected, tx not consumed, state not stuck', () => {
  assert.equal(MAX_CALM_STEPS, 20);
  let s = approached('plains_bay', 1);
  for (let i = 0; i < 20; i++) {
    const r = stepWildHorseTaming(s, { action: 'calm', txId: `calm-${i}`, timeMs: 100 + i });
    assert.equal(r.ok, true, `calm ${i + 1}`);
    s = r.state;
  }
  assert.equal(s.calmSteps, 20);
  assert.equal(s.status, 'calmed');
  const over = stepWildHorseTaming(s, { action: 'calm', txId: 'calm-21', timeMs: 200 });
  assert.equal(over.ok, false);
  assert.equal(over.error, 'CALM_LIMIT_EXCEEDED');
  // failed tx is not consumed and the capped state still validates / can tame
  assert.equal(computeMountSpeed(s).ok, true);
  const tame = stepWildHorseTaming(s, { action: 'attempt_tame', txId: 'calm-21', timeMs: 201 });
  assert.equal(tame.ok, true, JSON.stringify(tame));
  assert.notEqual(tame.error, 'DUPLICATE_TX_ID');
  // forged 21 remains invalid on read
  assert.equal(computeMountSpeed({ ...s, calmSteps: 21 }).error, 'INVALID_CALM_COUNT');
});

test('HR-01: stabled flag/status/stableId are bidirectionally consistent', () => {
  const base = created();
  for (const forged of [
    { ...base, status: 'stabled', stabled: false, stableId: null },
    { ...base, status: 'stabled', stabled: false, stableId: 'stable_oak' },
    { ...base, status: 'stabled', stabled: true, stableId: null },
    { ...base, status: 'tamed', stabled: true, stableId: 'stable_oak' },
    { ...base, status: 'tamed', stabled: false, stableId: 'stable_oak' },
  ]) {
    const r = computeMountSpeed(forged);
    assert.equal(r.ok, false, JSON.stringify(forged));
    assert.equal(r.error, 'STATE_INCONSISTENT_STABLED');
  }
  assert.equal(computeMountSpeed({ ...base, status: 'stabled', stabled: true, stableId: 'stable_oak', attempts: 1 }).ok, true);
  // attempts cannot exceed maxAttempts in a restored/forged state
  assert.equal(computeMountSpeed({ ...base, attempts: 4, maxAttempts: 3 }).ok, false);
});

test('mount_system canon mapping: warhorse 175 base, sprint x1.20, cap 210, candidate boundary', () => {
  assert.equal(WARHORSE_BASE_PCT, 175);
  assert.equal(MOUNT_SPRINT_MULT, 1.2);
  assert.equal(MOUNT_SPRINT_CAP_PCT, 210);
  assert.equal(Object.isFrozen(MOUNT_SYSTEM_MAPPING), true);
  assert.equal(MOUNT_SYSTEM_MAPPING.sourceModule, 'mount_system.js');
  assert.equal(MOUNT_SYSTEM_MAPPING.candidateOnly, true);
  assert.equal(MOUNT_SYSTEM_MAPPING.verified, false);
  assert.equal(MOUNT_SYSTEM_MAPPING.applied, false);
  assert.equal(MOUNT_SYSTEM_MAPPING.requiresHostVerification, true);
  assert.equal(MOUNT_SYSTEM_MAPPING.speed.warhorseBasePct, 175);
  assert.equal(MOUNT_SYSTEM_MAPPING.speed.sprintMult, 1.2);
  assert.equal(MOUNT_SYSTEM_MAPPING.speed.sprintCapPct, 210);
  assert.equal(MOUNT_SYSTEM_MAPPING.ownership.stateField, 'horseUid');
  assert.equal(MOUNT_SYSTEM_MAPPING.ownership.verified, false);
  assert.equal(MOUNT_SYSTEM_MAPPING.equipment.saddle.stateField, 'saddleId');
  assert.equal(MOUNT_SYSTEM_MAPPING.equipment.barding.stateField, 'bardingId');
  assert.equal(MOUNT_SYSTEM_MAPPING.equipment.barding.mountSystemField, 'barding');
  assert.equal(MOUNT_SYSTEM_MAPPING.equipment.saddle.instanceUidVerified, false);
  assert.equal(MOUNT_SYSTEM_MAPPING.equipment.barding.instanceUidVerified, false);

  // ash = canon warhorse: 175 base, sprint exactly 175 x 1.20 = 210 (8.82 m/s)
  const ash = tamedState('ash_warhorse');
  assert.equal(computeMountSpeed(ash).speedPct, 175);
  assert.equal(computeMountSpeed(ash).speedMps, 7.35);
  const ashSprint = computeMountSpeed(ash, { sprinting: true });
  assert.equal(ashSprint.speedPct, 210);
  assert.equal(ashSprint.speedMps, 8.82);
  assert.equal(ashSprint.sprintMult, 1.2);
  assert.equal(ashSprint.canonicalBasePct, 175);
  assert.equal(ashSprint.capPct, 210);
  assert.equal(ashSprint.verified, false);
  assert.equal(ashSprint.applied, false);
  assert.equal(ashSprint.candidateOnly, true);
  assert.equal(ashSprint.requiresHostVerification, true);
  assert.equal(ashSprint.horseUid, 'h-1');
  assert.equal(ashSprint.ownershipCandidate.verified, false);
  assert.equal(ashSprint.mountSystemMapping, MOUNT_SYSTEM_MAPPING);

  // ridge candidate variant 180 is capped to canon 175 before tack
  const ridge = computeMountSpeed(tamedState('ridge_stallion'));
  assert.equal(ridge.archetypeBaseSpeedPct, 180);
  assert.equal(ridge.cappedArchetypeBasePct, 175);
  assert.equal(ridge.speedPct, 175);
  assert.equal(computeMountSpeed(tamedState('ridge_stallion'), { sprinting: true }).speedPct, 210);

  // plains variant stays below canon; sprint is a multiplier, not +20%p
  const plains = tamedState('plains_bay');
  assert.equal(computeMountSpeed(plains).speedPct, 165);
  assert.equal(computeMountSpeed(plains, { sprinting: true }).speedPct, 198); // 165 x 1.20

  // HR-03: tack speed bonus is reflected (not eaten by the 175 base cap),
  // sprint bonus applies after the multiplier, absolute cap stays 210.
  const fullKit = { ...ash, saddleId: 'saddle_knight', bardingId: 'barding_knight' };
  assert.equal(computeMountSpeed(fullKit).speedPct, 185); // 175 + 8 + 2
  assert.equal(computeMountSpeed(fullKit, { sprinting: true }).speedPct, 210);
  const leather = { ...plains, saddleId: 'saddle_leather' };
  assert.equal(computeMountSpeed(leather, { sprinting: true }).speedPct, 208); // 165x1.2 + 10
  const iron = { ...plains, bardingId: 'barding_iron' };
  assert.equal(computeMountSpeed(iron).speedPct, 162); // 165 - 3
});

test('ownership/equipment results are unverified candidates, forged verified flag ignored', () => {
  const tamed = tamedState('plains_bay');
  const eq = stepWildHorseTaming({ ...tamed, verified: true, applied: true }, { action: 'equip_tack', txId: 'eq1', timeMs: 100, tackId: 'saddle_knight', verified: true });
  assert.equal(eq.ok, true);
  assert.equal(eq.verified, false);
  assert.equal(eq.applied, false);
  assert.equal(eq.candidateOnly, true);
  assert.equal(eq.requiresHostVerification, true);
  assert.equal(eq.equipmentCandidate.catalogId, 'saddle_knight');
  assert.equal(eq.equipmentCandidate.instanceUid, null);
  assert.equal(eq.equipmentCandidate.instanceUidVerified, false);
  assert.equal(eq.equipmentCandidate.verified, false);
  assert.equal(eq.ownershipCandidate.horseUid, 'h-1');
  assert.equal(eq.ownershipCandidate.verified, false);

  const un = stepWildHorseTaming(eq.state, { action: 'unequip_tack', txId: 'eq2', timeMs: 110, slot: 'saddle' });
  assert.equal(un.ok, true);
  assert.equal(un.equipmentCandidate.catalogId, 'saddle_knight');
  assert.equal(un.verified, false);
  assert.equal(un.applied, false);

  const reg = stepWildHorseTaming(tamed, { action: 'register_stable', txId: 'rg1', timeMs: 100, stableId: 'stable_oak' });
  assert.equal(reg.ok, true);
  assert.equal(reg.ownershipCandidate.horseUid, 'h-1');
  assert.equal(reg.ownershipCandidate.stableId, 'stable_oak');
  assert.equal(reg.ownershipCandidate.verified, false);
  assert.equal(reg.candidateOnly, true);
});
