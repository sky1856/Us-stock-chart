import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FORMAT, CURRENT_VERSION, SUPPORTED_VERSIONS,
  canonicalize, fnv1a64Hex, computeChecksum,
  createEnvelope, updateEnvelope, migrateEnvelope, restoreEnvelope, verifyEnvelope,
} from '../modules/save_envelope_v1.js';

const payload = () => ({ player: { name: '순례자', level: 3, gold: 250 }, flags: ['met_smith'], hp: 42 });

function legacyV1(data, slot = 'slot_1') {
  const unsigned = { format: FORMAT, version: 1, slot, data };
  return { ...unsigned, checksum: computeChecksum(unsigned).checksum };
}

function legacyV2(data, slotId = 'slot_1', revision = 7) {
  const unsigned = { format: FORMAT, version: 2, slotId, revision, payload: data };
  return { ...unsigned, checksum: computeChecksum(unsigned).checksum };
}

test('fnv1a64 known vectors and canonical key ordering', () => {
  assert.equal(fnv1a64Hex('').checksum, 'cbf29ce484222325');
  assert.equal(fnv1a64Hex('a').checksum, 'af63dc4c8601ec8c');
  assert.equal(fnv1a64Hex('foobar').checksum, '85944171f73967e8');
  assert.equal(fnv1a64Hex(42).ok, false);
  assert.equal(canonicalize({ b: 1, a: [true, null, 'x'] }).canonical, '{"a":[true,null,"x"],"b":1}');
  assert.equal(
    computeChecksum({ a: 1, b: 2 }).checksum,
    computeChecksum({ b: 2, a: 1 }).checksum,
    'key insertion order must not affect checksum',
  );
  assert.notEqual(computeChecksum({ a: [1, 2] }).checksum, computeChecksum({ a: [2, 1] }).checksum);
  assert.equal(CURRENT_VERSION, 3);
  assert.deepEqual([...SUPPORTED_VERSIONS], [1, 2, 3]);
});

test('canonicalize rejects non-JSON values fail-closed', () => {
  const cyclic = {};
  cyclic.self = cyclic;
  const sparse = [1, , 3];
  for (const bad of [
    undefined, () => 1, Symbol('s'), 10n, NaN, Infinity, -0, cyclic, sparse,
    new Date(0), new Map(), { nested: undefined }, { ok: 1, [Symbol('s')]: 2 },
    { get trap() { return 1; } },
  ]) {
    assert.equal(canonicalize(bad).ok, false, String(typeof bad));
  }
});

test('create: v3 envelope, revision 1, origin create, frozen, deterministic', () => {
  const a = createEnvelope(payload(), { slotId: 'slot_1' });
  const b = createEnvelope(payload(), { slotId: 'slot_1' });
  assert.equal(a.ok, true);
  assert.deepEqual(a, b, 'identical inputs mint identical envelopes (no clock/randomness)');
  const env = a.envelope;
  assert.equal(env.format, FORMAT);
  assert.equal(env.version, 3);
  assert.equal(env.revision, 1);
  assert.equal(env.origin, 'create');
  assert.equal(env.previousChecksum, null);
  assert.match(env.checksum, /^[0-9a-f]{16}$/);
  assert.ok(Object.isFrozen(env) && Object.isFrozen(env.payload) && Object.isFrozen(env.payload.player));
  assert.deepEqual(verifyEnvelope(env), {
    ok: true, version: 3, slotId: 'slot_1', revision: 1, origin: 'create', checksum: env.checksum,
  });
});

test('create refuses bad slot, bad payload, and double-wrapping', () => {
  assert.equal(createEnvelope(payload(), { slotId: 'Bad Slot!' }).error.code, 'INVALID_SLOT');
  assert.equal(createEnvelope(payload(), {}).error.code, 'INVALID_OPTIONS');
  assert.equal(createEnvelope(payload(), { slotId: 'slot_1', extra: 1 }).error.code, 'INVALID_OPTIONS');
  assert.equal(createEnvelope(null, { slotId: 'slot_1' }).error.code, 'INVALID_PAYLOAD');
  assert.equal(createEnvelope([1, 2], { slotId: 'slot_1' }).error.code, 'INVALID_PAYLOAD');
  assert.equal(createEnvelope({ gold: NaN }, { slotId: 'slot_1' }).error.code, 'INVALID_PAYLOAD');
  const env = createEnvelope(payload(), { slotId: 'slot_1' }).envelope;
  assert.equal(createEnvelope(env, { slotId: 'slot_2' }).error.code, 'DOUBLE_WRAP');
  assert.equal(updateEnvelope(env, env).error.code, 'DOUBLE_WRAP');
});

test('create does not alias the caller payload', () => {
  const source = payload();
  const env = createEnvelope(source, { slotId: 'slot_1' }).envelope;
  source.player.gold = 999999;
  source.flags.push('cheat');
  assert.equal(env.payload.player.gold, 250);
  assert.deepEqual(env.payload.flags, ['met_smith']);
  assert.equal(verifyEnvelope(env).ok, true);
});

test('restore: returns frozen payload copy, mints nothing, mutates nothing', () => {
  const env = createEnvelope(payload(), { slotId: 'slot_1' }).envelope;
  const before = JSON.stringify(env);
  const restored = restoreEnvelope(env, { minRevision: 1 });
  assert.equal(restored.ok, true);
  assert.deepEqual(restored.payload, payload());
  assert.equal(restored.revision, 1);
  assert.equal(restored.sourceVersion, 3);
  assert.equal(restored.migrated, false);
  assert.deepEqual(restored.envelope, env);
  assert.notEqual(restored.payload, env.payload, 'payload is a copy');
  assert.ok(Object.isFrozen(restored.payload) && Object.isFrozen(restored.payload.flags));
  assert.equal(JSON.stringify(env), before, 'input envelope untouched');
  // A raw payload is not a save: restore must refuse it.
  assert.equal(restoreEnvelope(payload(), { minRevision: 1 }).ok, false);
  assert.equal(restoreEnvelope(null, { minRevision: 1 }).error.code, 'INVALID_ENVELOPE');
});

test('update: revision chain via previousChecksum, slot immutable', () => {
  const v1 = createEnvelope(payload(), { slotId: 'slot_1' }).envelope;
  const nextPayload = { ...payload(), hp: 40 };
  const v2 = updateEnvelope(v1, nextPayload);
  assert.equal(v2.ok, true);
  assert.equal(v2.envelope.revision, 2);
  assert.equal(v2.envelope.origin, 'update');
  assert.equal(v2.envelope.slotId, 'slot_1');
  assert.equal(v2.envelope.previousChecksum, v1.checksum);
  const v3 = updateEnvelope(v2.envelope, { ...nextPayload, hp: 39 }).envelope;
  assert.equal(v3.revision, 3);
  assert.equal(v3.previousChecksum, v2.envelope.checksum);
  assert.equal(restoreEnvelope(v3, { minRevision: 1 }).payload.hp, 39);
  assert.equal(updateEnvelope(v1, { bad: undefined }).error.code, 'INVALID_PAYLOAD');
});

test('tamper rejection: every field flip breaks restore, payload never leaks', () => {
  const env = createEnvelope(payload(), { slotId: 'slot_1' }).envelope;
  const tampered = [
    { ...env, payload: { ...env.payload, hp: 9999 } },
    { ...env, payload: { ...env.payload, player: { ...env.payload.player, gold: 999999 } } },
    { ...env, slotId: 'slot_2' },
    { ...env, revision: 99 },
    { ...env, origin: 'migration', previousChecksum: '0123456789abcdef' },
    { ...env, checksum: '0000000000000000' },
    { ...env, extraField: true },
    (() => { const copy = { ...env }; delete copy.origin; return copy; })(),
    { ...env, version: 4 },
    { ...env, version: 2 },
    { ...env, format: 'other-format' },
    { ...env, checksum: 'ZZZZ' },
  ];
  for (const bad of tampered) {
    const restored = restoreEnvelope(bad, { minRevision: 1 });
    assert.equal(restored.ok, false, JSON.stringify(Object.keys(bad)));
    assert.equal('payload' in restored, false, 'tampered restore must not leak payload');
    assert.equal(verifyEnvelope(bad).ok, false);
    assert.equal(migrateEnvelope(bad).ok, false);
    assert.equal(updateEnvelope(bad, payload()).ok, false);
  }
  assert.equal(restoreEnvelope({ ...env, payload: { ...env.payload, hp: 1 } }, { minRevision: 1 }).error.code, 'CHECKSUM_MISMATCH');
  assert.equal(restoreEnvelope({ ...env, version: 4 }, { minRevision: 1 }).error.code, 'UNSUPPORTED_VERSION');
  assert.equal(restoreEnvelope({ ...env, extraField: 1 }, { minRevision: 1 }).error.code, 'SCHEMA_MISMATCH');
});

test('forged origin/revision combos rejected even with recomputed checksum', () => {
  const forge = (unsigned) => ({ ...unsigned, checksum: computeChecksum(unsigned).checksum });
  const base = {
    format: FORMAT, version: 3, slotId: 'slot_1', revision: 1,
    origin: 'create', previousChecksum: null, payload: payload(),
  };
  assert.equal(restoreEnvelope(forge({ ...base, revision: 5 }), { minRevision: 1 }).error.code, 'SCHEMA_MISMATCH');
  assert.equal(
    restoreEnvelope(forge({ ...base, previousChecksum: '0123456789abcdef' }), { minRevision: 1 }).error.code,
    'SCHEMA_MISMATCH',
  );
  assert.equal(
    restoreEnvelope(forge({ ...base, origin: 'update', revision: 2, previousChecksum: null }), { minRevision: 1 }).error.code,
    'SCHEMA_MISMATCH',
  );
  assert.equal(restoreEnvelope(forge({ ...base, origin: 'admin' }), { minRevision: 1 }).error.code, 'SCHEMA_MISMATCH');
});

test('migration v1 -> v3: slot/data renamed, payload preserved, origin migration', () => {
  const data = payload();
  const v1 = legacyV1(data);
  assert.equal(verifyEnvelope(v1).version, 1);
  const migrated = migrateEnvelope(v1);
  assert.equal(migrated.ok, true);
  assert.equal(migrated.migrated, true);
  assert.equal(migrated.sourceVersion, 1);
  const env = migrated.envelope;
  assert.equal(env.version, 3);
  assert.equal(env.slotId, 'slot_1');
  assert.equal(env.revision, 1);
  assert.equal(env.origin, 'migration');
  assert.equal(env.previousChecksum, v1.checksum);
  assert.deepEqual(env.payload, data);
  assert.equal(verifyEnvelope(env).ok, true);
  // Restoring the legacy envelope directly migrates in memory only.
  const restored = restoreEnvelope(v1, { minRevision: 1 });
  assert.equal(restored.migrated, true);
  assert.equal(restored.sourceVersion, 1);
  assert.deepEqual(restored.payload, data);
  assert.deepEqual(v1.data, data, 'legacy input untouched');
  // Updates require explicit migration first.
  assert.equal(updateEnvelope(v1, payload()).error.code, 'MIGRATION_REQUIRED');
  assert.equal(updateEnvelope(env, payload()).ok, true);
});

test('migration v2 -> v3 keeps revision; v3 migration is a no-op copy', () => {
  const v2 = legacyV2(payload(), 'slot_9', 7);
  const migrated = migrateEnvelope(v2);
  assert.equal(migrated.envelope.revision, 7);
  assert.equal(migrated.envelope.slotId, 'slot_9');
  assert.equal(migrated.envelope.origin, 'migration');
  assert.equal(migrated.envelope.previousChecksum, v2.checksum);
  const updated = updateEnvelope(migrated.envelope, payload());
  assert.equal(updated.envelope.revision, 8);

  const current = createEnvelope(payload(), { slotId: 'slot_1' }).envelope;
  const noop = migrateEnvelope(current);
  assert.equal(noop.migrated, false);
  assert.deepEqual(noop.envelope, current);
  assert.notEqual(noop.envelope, current);
});

test('tampered legacy envelopes are refused, not migrated', () => {
  const v1 = legacyV1(payload());
  const badV1 = { ...v1, data: { ...v1.data, hp: 9999 } };
  assert.equal(migrateEnvelope(badV1).error.code, 'CHECKSUM_MISMATCH');
  assert.equal(restoreEnvelope(badV1, { minRevision: 1 }).ok, false);
  const v2 = legacyV2(payload());
  assert.equal(restoreEnvelope({ ...v2, revision: 100 }, { minRevision: 1 }).error.code, 'CHECKSUM_MISMATCH');
  assert.equal(restoreEnvelope({ ...v2, slotId: 'slot_2' }, { minRevision: 1 }).error.code, 'CHECKSUM_MISMATCH');
});

test('unicode payload round-trips through checksum and restore', () => {
  const data = { 이름: '잿빛 길드', emoji: '🕯️', nested: { 깊은: ['값', 1.5, true] } };
  const env = createEnvelope(data, { slotId: 'slot_kr' }).envelope;
  assert.deepEqual(restoreEnvelope(env, { minRevision: 1 }).payload, data);
  assert.equal(createEnvelope({ bad: '\ud800' }, { slotId: 'slot_1' }).error.code, 'INVALID_PAYLOAD');
});

test('dangerous keys (__proto__/constructor/prototype) refused at any depth', () => {
  const protoPayload = JSON.parse('{"__proto__":{"polluted":true},"gold":10}');
  assert.equal(canonicalize(protoPayload).ok, false);
  assert.equal(createEnvelope(protoPayload, { slotId: 'slot_1' }).error.code, 'INVALID_PAYLOAD');
  for (const bad of [
    { nested: { constructor: 1 } },
    { list: [{ prototype: 1 }] },
    { deep: { deeper: JSON.parse('{"__proto__":1}') } },
  ]) {
    assert.equal(createEnvelope(bad, { slotId: 'slot_1' }).error.code, 'INVALID_PAYLOAD', JSON.stringify(bad));
    assert.equal(canonicalize(bad).ok, false);
  }
  assert.equal({}.polluted, undefined, 'no prototype pollution');

  // Forged envelope carrying a dangerous key, checksum recomputed by hand
  // over the canonical string: still refused, payload never leaks.
  const canonical = '{"format":"darksalt-save-envelope","origin":"create",'
    + '"payload":{"__proto__":{"polluted":true}},"previousChecksum":null,'
    + '"revision":1,"slotId":"slot_1","version":3}';
  const forged = {
    format: FORMAT, version: 3, slotId: 'slot_1', revision: 1, origin: 'create',
    previousChecksum: null,
    payload: JSON.parse('{"__proto__":{"polluted":true}}'),
    checksum: fnv1a64Hex(canonical).checksum,
  };
  const restored = restoreEnvelope(forged, { minRevision: 1 });
  assert.equal(restored.ok, false);
  assert.equal(restored.error.code, 'INVALID_PAYLOAD');
  assert.equal('payload' in restored, false);
  assert.equal(verifyEnvelope(forged).ok, false);
  assert.equal(migrateEnvelope(forged).ok, false);
  assert.equal({}.polluted, undefined);
});

test('negative numbers refused at any depth, incl. forged envelopes', () => {
  assert.equal(canonicalize({ gold: -1 }).ok, false);
  assert.equal(canonicalize(-1).ok, false);
  for (const bad of [{ gold: -1 }, { player: { hp: -5 } }, { list: [1, -2] }, { ratio: -0.5 }]) {
    assert.equal(createEnvelope(bad, { slotId: 'slot_1' }).error.code, 'INVALID_PAYLOAD', JSON.stringify(bad));
  }
  const env = createEnvelope(payload(), { slotId: 'slot_1' }).envelope;
  assert.equal(updateEnvelope(env, { gold: -100 }).error.code, 'INVALID_PAYLOAD');

  const canonical = '{"format":"darksalt-save-envelope","origin":"create",'
    + '"payload":{"gold":-1},"previousChecksum":null,'
    + '"revision":1,"slotId":"slot_1","version":3}';
  const forged = {
    format: FORMAT, version: 3, slotId: 'slot_1', revision: 1, origin: 'create',
    previousChecksum: null, payload: { gold: -1 },
    checksum: fnv1a64Hex(canonical).checksum,
  };
  const restored = restoreEnvelope(forged, { minRevision: 1 });
  assert.equal(restored.error.code, 'INVALID_PAYLOAD');
  assert.equal('payload' in restored, false);

  // Negative / zero revision and update-origin revision 1 are schema errors.
  const v2 = legacyV2(payload(), 'slot_1', 7);
  assert.equal(restoreEnvelope({ ...v2, revision: -1 }, { minRevision: 1 }).ok, false);
  assert.equal(restoreEnvelope({ ...v2, revision: 0 }, { minRevision: 1 }).ok, false);
  const forge = (unsigned) => ({ ...unsigned, checksum: computeChecksum(unsigned).checksum });
  assert.equal(restoreEnvelope(forge({
    format: FORMAT, version: 3, slotId: 'slot_1', revision: 1, origin: 'update',
    previousChecksum: '0123456789abcdef', payload: payload(),
  }), { minRevision: 1 }).error.code, 'SCHEMA_MISMATCH');
});

test('restoreEnvelope requires minRevision: omitted options fail closed, no payload', () => {
  const env = createEnvelope(payload(), { slotId: 'slot_1' }).envelope;
  for (const missing of [undefined, null, {}, { minRevision: 0 }, { minRevision: -1 },
    { minRevision: 1.5 }, { minRevision: '1' }, { minRevision: 1, extra: 1 }]) {
    const restored = restoreEnvelope(env, missing);
    assert.equal(restored.ok, false, JSON.stringify(missing));
    assert.equal(restored.error.code, 'INVALID_OPTIONS', JSON.stringify(missing));
    assert.equal('payload' in restored, false, 'missing minRevision must not leak payload');
  }
  // The one-argument call is refused even for a perfectly valid envelope,
  // and for legacy envelopes too; stating the floor explicitly works.
  assert.equal(restoreEnvelope(env).error.code, 'INVALID_OPTIONS');
  assert.equal(restoreEnvelope(legacyV1(payload())).error.code, 'INVALID_OPTIONS');
  assert.equal(restoreEnvelope(legacyV2(payload())).error.code, 'INVALID_OPTIONS');
  assert.equal(restoreEnvelope(env, { minRevision: 1 }).ok, true);
  assert.equal(restoreEnvelope(legacyV1(payload()), { minRevision: 1 }).ok, true);
});

test('stale (old) revisions refused when host passes minRevision', () => {
  const rev1 = createEnvelope(payload(), { slotId: 'slot_1' }).envelope;
  const rev2 = updateEnvelope(rev1, { ...payload(), hp: 40 }).envelope;
  const rev3 = updateEnvelope(rev2, { ...payload(), hp: 39 }).envelope;

  // minRevision 1 states "no newer revision known" and restores rev1.
  assert.equal(restoreEnvelope(rev1, { minRevision: 1 }).ok, true);
  // With it, old revisions cannot roll back or fork the chain.
  const stale = restoreEnvelope(rev1, { minRevision: 3 });
  assert.equal(stale.ok, false);
  assert.equal(stale.error.code, 'STALE_REVISION');
  assert.equal('payload' in stale, false, 'stale restore must not leak payload');
  assert.equal(restoreEnvelope(rev2, { minRevision: 3 }).error.code, 'STALE_REVISION');
  assert.equal(restoreEnvelope(rev3, { minRevision: 3 }).ok, true);
  assert.equal(verifyEnvelope(rev1, { minRevision: 2 }).error.code, 'STALE_REVISION');
  assert.equal(migrateEnvelope(rev1, { minRevision: 2 }).error.code, 'STALE_REVISION');
  assert.equal(updateEnvelope(rev1, payload(), { minRevision: 3 }).error.code, 'STALE_REVISION');
  assert.equal(updateEnvelope(rev3, payload(), { minRevision: 3 }).envelope.revision, 4);

  // Legacy envelopes obey the same floor (v1 counts as revision 1).
  assert.equal(restoreEnvelope(legacyV1(payload()), { minRevision: 2 }).error.code, 'STALE_REVISION');
  assert.equal(migrateEnvelope(legacyV2(payload(), 'slot_9', 7), { minRevision: 8 }).error.code, 'STALE_REVISION');
  assert.equal(migrateEnvelope(legacyV2(payload(), 'slot_9', 7), { minRevision: 7 }).ok, true);

  // Malformed options fail closed instead of silently disabling the check.
  for (const bad of [{}, { minRevision: 0 }, { minRevision: -1 }, { minRevision: 1.5 },
    { minRevision: '3' }, { minRevision: 3, extra: 1 }, null, 3]) {
    assert.equal(restoreEnvelope(rev3, bad).error.code, 'INVALID_OPTIONS', JSON.stringify(bad));
    assert.equal(updateEnvelope(rev3, payload(), bad).error.code, 'INVALID_OPTIONS');
  }
});
