import assert from 'node:assert/strict';
import { MODULE_VERSION, BLOCK_META, ENVELOPE_VERSION_CURRENT,
  encodeEnvelope, decodeEnvelope, verifyIntegrity, assessCompatibility,
  planRecovery, planWrite, verifyReadback } from '../modules/persistent_storage_v1.js';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const payload = { player: { level: 7, name: '기사' }, gold: 1200, flags: [true, false], pos: { x: 1.5, y: -0 } };
const enc = (over = {}) => encodeEnvelope({ slotId: 'slot-a', revision: 5, savedTick: 100, payload, ...over });

t('version+meta unverified', () => { assert.equal(MODULE_VERSION, '1.0.0');
  assert.equal(BLOCK_META.verified, false); assert.equal(BLOCK_META.applied, false);
  assert.equal(ENVELOPE_VERSION_CURRENT, 3); });
t('encode/decode roundtrip exact', () => { const e = enc(); assert.equal(e.ok, true);
  const d = decodeEnvelope({ text: e.text }); assert.equal(d.ok, true);
  assert.equal(d.status, 'decoded'); assert.equal(d.envelope.revision, 5);
  assert.equal(d.envelope.payload.gold, 1200); assert.equal(d.text, e.text);
  assert.equal(d.verified, false); assert.equal(d.applied, false); });
t('canonical: key order irrelevant, -0 normalized', () => {
  const a = enc({ payload: { b: 1, a: -0 } }), b = enc({ payload: { a: 0, b: 1 } });
  assert.equal(a.text, b.text); assert.equal(a.checksum, b.checksum); });
t('checksum binds slot/revision/tick/payload', () => { const base = enc().checksum;
  assert.notEqual(enc({ slotId: 'slot-b' }).checksum, base);
  assert.notEqual(enc({ revision: 6 }).checksum, base);
  assert.notEqual(enc({ savedTick: 101 }).checksum, base);
  assert.notEqual(enc({ payload: { ...payload, gold: 1201 } }).checksum, base); });
t('tampered payload -> corrupt checksum_mismatch', () => { const e = enc();
  const obj = JSON.parse(e.text); obj.payload.gold = 999999;
  const d = decodeEnvelope({ envelope: obj });
  assert.equal(d.ok, false); assert.equal(d.status, 'corrupt');
  assert.equal(d.reason, 'checksum_mismatch'); });
t('truncated/garbage text -> corrupt, empty -> invalid', () => {
  assert.equal(decodeEnvelope({ text: enc().text.slice(0, 20) }).status, 'corrupt');
  assert.equal(decodeEnvelope({ text: 'not json' }).status, 'corrupt');
  assert.equal(decodeEnvelope({ text: '' }).ok, false); });
t('future version hold-preserve, not corrupt', () => {
  const d = decodeEnvelope({ envelope: { magic: 'DSAVE', envelopeVersion: 4, slotId: 's', revision: 9, savedTick: 1, payload: {}, checksum: '0'.repeat(16) } });
  assert.equal(d.ok, false); assert.equal(d.status, 'hold-future-version');
  assert.equal(d.preserve, true); });
t('v2 migrates to v3 with checksum added', () => {
  const d = decodeEnvelope({ envelope: { magic: 'DSAVE', envelopeVersion: 2, slotId: 'slot-a', revision: 3, payload } });
  assert.equal(d.ok, true); assert.equal(d.status, 'decoded-migrated');
  assert.equal(d.migratedFrom, 2); assert.deepEqual(d.migrationSteps, ['v2->v3']);
  assert.equal(d.envelope.envelopeVersion, 3); assert.match(d.envelope.checksum, /^[0-9a-f]{16}$/);
  assert.equal(decodeEnvelope({ text: d.text }).ok, true); });
t('v1 migrates via defaults, without defaults rejected', () => {
  const v1 = { version: 1, data: payload };
  assert.equal(decodeEnvelope({ envelope: v1 }).ok, false);
  const d = decodeEnvelope({ envelope: v1, defaults: { slotId: 'legacy', savedTick: 7 } });
  assert.equal(d.ok, true); assert.equal(d.migratedFrom, 1);
  assert.deepEqual(d.migrationSteps, ['v1->v2', 'v2->v3']);
  assert.equal(d.envelope.slotId, 'legacy'); assert.equal(d.envelope.revision, 0); });
t('unknown version / wrong magic / extra keys rejected', () => {
  assert.equal(decodeEnvelope({ envelope: { version: 0, data: {} } }).ok, false);
  const e = JSON.parse(enc().text); e.magic = 'XXXX';
  assert.equal(decodeEnvelope({ envelope: e }).ok, false);
  const e2 = JSON.parse(enc().text); e2.verified = true; // 자기 주장 권위 주입 거부
  assert.equal(decodeEnvelope({ envelope: e2 }).ok, false); });
t('exactly one of text/envelope', () => {
  assert.equal(decodeEnvelope({}).ok, false);
  assert.equal(decodeEnvelope({ text: enc().text, envelope: enc().envelope }).ok, false); });
t('payload hostile: dangerous keys/cycle/NaN/getter/class rejected', () => {
  assert.equal(enc({ payload: JSON.parse('{"__proto__":{"x":1}}') }).ok, false);
  const cyc = {}; cyc.self = cyc; assert.equal(enc({ payload: cyc }).ok, false);
  assert.equal(enc({ payload: { v: NaN } }).ok, false);
  assert.equal(enc({ payload: { v: Infinity } }).ok, false);
  assert.equal(enc({ payload: { get v() { throw new Error('boom'); } } }).ok, false);
  assert.equal(enc({ payload: { d: new Date(0) } }).ok, false);
  assert.equal(enc({ payload: { u: undefined } }).ok, false);
  assert.equal(enc({ payload: [1, 2] }).ok, false); });
t('payload depth bound', () => { let deep = {}; let cur = deep;
  for (let i = 0; i < 40; i++) { cur.next = {}; cur = cur.next; }
  assert.equal(enc({ payload: deep }).ok, false); });
t('encode field bounds', () => {
  assert.equal(enc({ slotId: '__proto__ x' }).ok, false);
  assert.equal(enc({ revision: -1 }).ok, false);
  assert.equal(enc({ revision: 1.5 }).ok, false);
  assert.equal(enc({ savedTick: Number.MAX_SAFE_INTEGER }).ok, false); });
t('encoded envelope deep-frozen, source mutation isolated', () => {
  const src = { gold: 1, nested: { a: 1 } };
  const e = encodeEnvelope({ slotId: 's', revision: 0, savedTick: 0, payload: src });
  src.gold = 2; src.nested.a = 2;
  assert.equal(e.envelope.payload.gold, 1); assert.equal(e.envelope.payload.nested.a, 1);
  assert.throws(() => { e.envelope.payload.gold = 3; }); });
t('verifyIntegrity intact/corrupt/future classification', () => {
  assert.equal(verifyIntegrity({ text: enc().text }).status, 'intact');
  assert.equal(verifyIntegrity({ text: 'garbage' }).status, 'corrupt');
  const f = verifyIntegrity({ envelope: { envelopeVersion: 99 } });
  assert.equal(f.status, 'hold-future-version'); assert.equal(f.preserve, true); });
t('assessCompatibility table', () => {
  assert.equal(assessCompatibility({ envelopeVersion: 3 }).status, 'current');
  assert.equal(assessCompatibility({ envelopeVersion: 1 }).status, 'migratable');
  assert.equal(assessCompatibility({ envelopeVersion: 4 }).status, 'future-preserve');
  assert.equal(assessCompatibility({ envelopeVersion: 0 }).status, 'too-old');
  assert.equal(assessCompatibility({ envelopeVersion: '3' }).ok, false); });
t('recovery: primary intact used', () => {
  const r = planRecovery({ primary: enc().text, backup: enc({ revision: 4 }).text });
  assert.equal(r.ok, true); assert.equal(r.status, 'use-primary');
  assert.equal(r.chosen.revision, 5); assert.equal(r.requiresHostApply, false); });
t('recovery: primary corrupt -> backup', () => {
  const r = planRecovery({ primary: 'garbage', backup: enc({ revision: 4 }).text });
  assert.equal(r.status, 'recover-from-backup'); assert.equal(r.chosen.revision, 4);
  assert.equal(r.requiresHostApply, true);
  assert.equal(r.candidates[0].state, 'corrupt'); });
t('recovery: highest revision wins over role', () => {
  const r = planRecovery({ primary: enc({ revision: 3 }).text,
    journal: enc({ revision: 8 }).text });
  assert.equal(r.chosen.role, 'journal'); assert.equal(r.chosen.revision, 8); });
t('recovery: all missing -> hold-no-evidence', () => {
  const r = planRecovery({ primary: null, backup: null });
  assert.equal(r.ok, false); assert.equal(r.status, 'hold-no-evidence'); });
t('recovery: all corrupt -> hold, no fabricated empty save', () => {
  const r = planRecovery({ primary: 'x', backup: 'y', journal: 'z' });
  assert.equal(r.ok, false); assert.equal(r.status, 'hold-no-valid-copy');
  assert.equal(r.fabricateEmptySave, false); assert.equal(r.chosen, null); });
t('recovery: future candidate blocks downgrade recovery', () => {
  const future = JSON.stringify({ magic: 'DSAVE', envelopeVersion: 4, slotId: 'slot-a', revision: 9, savedTick: 1, payload: {}, checksum: '0'.repeat(16) });
  const r = planRecovery({ primary: future, backup: enc({ revision: 4 }).text });
  assert.equal(r.ok, false); assert.equal(r.status, 'hold-future-version');
  assert.equal(r.preserve, true); });
t('recovery: regressed vs expectedRevision flagged', () => {
  const r = planRecovery({ primary: enc({ revision: 2 }).text, expectedRevision: 5 });
  assert.equal(r.ok, true); assert.equal(r.status, 'recover-regressed');
  assert.equal(r.regressed, true); assert.equal(r.requiresHostApply, true); });
t('recovery: legacy v2 candidate migratable', () => {
  const v2 = JSON.stringify({ magic: 'DSAVE', envelopeVersion: 2, slotId: 'slot-a', revision: 6, payload });
  const r = planRecovery({ primary: 'garbage', backup: v2 });
  assert.equal(r.ok, true); assert.equal(r.chosen.migratedFrom, 2);
  assert.equal(r.chosen.revision, 6); });
t('planWrite: two-slot atomic steps + revision+1', () => {
  const p = planWrite({ slotId: 'slot-a', activeRole: 'primary',
    currentRevision: 5, expectedRevision: 5, savedTick: 200, payload });
  assert.equal(p.ok, true); assert.equal(p.toRevision, 6);
  assert.equal(p.targetRole, 'backup');
  assert.deepEqual(p.steps.map((s) => s.action),
    ['write-inactive-slot', 'readback-verify', 'flip-pointer', 'retain-previous-as-backup']);
  assert.equal(decodeEnvelope({ text: p.text }).envelope.revision, 6);
  assert.equal(p.applied, false); });
t('planWrite: CAS mismatch conflict, no plan', () => {
  const p = planWrite({ slotId: 'slot-a', activeRole: 'backup',
    currentRevision: 7, expectedRevision: 5, savedTick: 200, payload });
  assert.equal(p.ok, false); assert.equal(p.status, 'conflict-revision'); });
t('planWrite: idempotency key ignores savedTick, binds payload', () => {
  const a = planWrite({ slotId: 's', activeRole: 'primary', currentRevision: 0, expectedRevision: 0, savedTick: 1, payload });
  const b = planWrite({ slotId: 's', activeRole: 'primary', currentRevision: 0, expectedRevision: 0, savedTick: 999, payload });
  assert.equal(a.idempotencyKey, b.idempotencyKey);
  const c = planWrite({ slotId: 's', activeRole: 'primary', currentRevision: 0, expectedRevision: 0, savedTick: 1, payload: { gold: 1 } });
  assert.notEqual(a.idempotencyKey, c.idempotencyKey); });
t('planWrite: revision exhaustion + bad role rejected', () => {
  assert.equal(planWrite({ slotId: 's', activeRole: 'primary',
    currentRevision: Number.MAX_SAFE_INTEGER - 1,
    expectedRevision: Number.MAX_SAFE_INTEGER - 1, savedTick: 0, payload }).ok, false);
  assert.equal(planWrite({ slotId: 's', activeRole: 'journal',
    currentRevision: 0, expectedRevision: 0, savedTick: 0, payload }).ok, false); });
t('verifyReadback: exact / stale / conflict / missing / corrupt', () => {
  const p = planWrite({ slotId: 'slot-a', activeRole: 'primary',
    currentRevision: 5, expectedRevision: 5, savedTick: 200, payload });
  assert.equal(verifyReadback({ plan: p, readbackText: p.text }).status, 'readback-exact');
  assert.equal(verifyReadback({ plan: p, readbackText: enc().text }).status, 'readback-stale');
  const other = planWrite({ slotId: 'slot-a', activeRole: 'primary',
    currentRevision: 5, expectedRevision: 5, savedTick: 201, payload: { gold: 1 } });
  assert.equal(verifyReadback({ plan: p, readbackText: other.text }).status, 'readback-conflict');
  assert.equal(verifyReadback({ plan: p, readbackText: '' }).status, 'hold-no-readback');
  assert.equal(verifyReadback({ plan: p, readbackText: 'garbage' }).status, 'readback-corrupt');
  assert.equal(verifyReadback({ plan: { ok: true }, readbackText: p.text }).ok, false); });
t('hostile fuzz: no throw, verified/applied always false', () => {
  const revoked = Proxy.revocable({}, {}); revoked.revoke();
  const evil = [null, undefined, 0, 'x', [], {}, revoked.proxy,
    { get text() { throw 0; } }, { [Symbol('s')]: 1 },
    { slotId: 's', revision: 0, savedTick: 0, payload: { f: () => 1 } }];
  const fns = [encodeEnvelope, decodeEnvelope, verifyIntegrity,
    assessCompatibility, planRecovery, planWrite, verifyReadback];
  let calls = 0;
  for (const fn of fns) for (const arg of evil) {
    const r = fn(arg); calls++;
    assert.equal(r.verified, false); assert.equal(r.applied, false);
  }
  console.log('  fuzz calls:', calls); });
console.log(`PASS ${n}/${n}`);
