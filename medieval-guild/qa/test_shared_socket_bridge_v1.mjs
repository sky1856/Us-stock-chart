// QA for shared_socket_bridge_v1 — run: node qa/test_shared_socket_bridge_v1.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MODULE_ID, VERSION, BLOCK_META, KNOWN_CONSTRAINTS,
  SLOT_TABLE, SLOT_IDS, SHIELD_CONTACT_BAND,
  getSocketTransform, validateSlotTable,
  mirrorQuaternion, quaternionConjugate, evaluateShieldContact,
} from '../src/rpg/shared_socket_bridge_v1.mjs';

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`ok - ${name}`);
  } catch (err) {
    failed += 1;
    console.log(`FAIL - ${name}: ${err.message}`);
  }
}
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const vecNear = (v, expected, eps = 1e-9) => {
  assert.equal(v.length, expected.length);
  v.forEach((n, i) => assert.ok(near(n, expected[i], eps), `${v} != ${expected}`));
};
const IDENTITY_RIG = () => {
  const rig = {};
  for (const s of SLOT_TABLE) rig[s.bone] = { position: [0, 0, 0], quaternion: [0, 0, 0, 1] };
  return rig;
};
const S = Math.SQRT1_2;

// --- meta / table ---
test('MODULE_ID/VERSION/BLOCK_META', () => {
  assert.equal(MODULE_ID, 'shared_socket_bridge_v1');
  assert.equal(VERSION, '1.0.0');
  assert.equal(BLOCK_META.slotCount, 15);
  assert.ok(Object.isFrozen(BLOCK_META));
  assert.equal(KNOWN_CONSTRAINTS.length, 12);
});
test('15 slots, unique ids, table valid and frozen', () => {
  assert.equal(SLOT_TABLE.length, 15);
  assert.equal(new Set(SLOT_IDS).size, 15);
  assert.deepEqual(validateSlotTable(SLOT_TABLE), { ok: true, errors: [] });
  assert.ok(Object.isFrozen(SLOT_TABLE));
  assert.ok(SLOT_TABLE.every((s) => Object.isFrozen(s) && Object.isFrozen(s.offset)));
});
test('module source has no Math.random / Date / DOM', () => {
  const src = readFileSync(new URL('../src/rpg/shared_socket_bridge_v1.mjs', import.meta.url), 'utf8');
  assert.ok(!src.includes('Math.random'));
  assert.ok(!/\bDate\b/.test(src.replace(/no clock|Date\/DOM/g, '')) || !src.includes('new Date'));
  assert.ok(!src.includes('document.') && !src.includes('window.'));
});

// --- axis contract, identity rig ---
test('hand_right: tip up (+Y), front forward (-Z), scale 1, det 1', () => {
  const r = getSocketTransform('hand_right', IDENTITY_RIG());
  assert.equal(r.ok, true);
  vecNear(r.equipmentTip, [0, 1, 0]);
  vecNear(r.equipmentFront, [0, 0, -1]);
  vecNear(r.position, [0, 0.02, 0]);
  assert.deepEqual(r.scale, [1, 1, 1]);
  assert.equal(r.determinant, 1);
});
test('chest front faces -Z, back front faces +Z (outward)', () => {
  const rig = IDENTITY_RIG();
  vecNear(getSocketTransform('chest', rig).equipmentFront, [0, 0, -1]);
  vecNear(getSocketTransform('back', rig).equipmentFront, [0, 0, 1]);
  vecNear(getSocketTransform('back', rig).position, [0, 0.05, 0.16]);
});
test('foot tip points forward (-Z), hip tip points down (-Y)', () => {
  const rig = IDENTITY_RIG();
  vecNear(getSocketTransform('foot_left', rig).equipmentTip, [0, 0, -1]);
  vecNear(getSocketTransform('hip_right', rig).equipmentTip, [0, -1, 0]);
});
test('all 15 slots resolve on identity rig with unit quaternion', () => {
  const rig = IDENTITY_RIG();
  for (const id of SLOT_IDS) {
    const r = getSocketTransform(id, rig);
    assert.equal(r.ok, true, id);
    assert.ok(near(Math.hypot(...r.quaternion), 1, 1e-12), id);
  }
});
test('bone rotation composes: Y+90 bone turns tip/front and offset', () => {
  const rig = IDENTITY_RIG();
  rig.hand_r = { position: [1, 2, 3], quaternion: [0, S, 0, S] }; // Y +90
  const r = getSocketTransform('hand_right', rig);
  assert.equal(r.ok, true);
  vecNear(r.position, [1, 2.02, 3]);
  vecNear(r.equipmentTip, [0, 1, 0]);
  vecNear(r.equipmentFront, [-1, 0, 0]); // -Z rotated by Y+90 -> -X
});
test('bone offset rotates with bone (forearm Z offset under Y+90)', () => {
  const rig = IDENTITY_RIG();
  rig.forearm_l = { position: [0, 0, 0], quaternion: [0, S, 0, S] };
  vecNear(getSocketTransform('forearm_left', rig).position, [-0.06, 0, 0]);
});

// --- mirror ---
test('mirrorQuaternion is conjugate-based (x,-y,-z,w), not bare conjugate', () => {
  const q = [0.1, 0.2, 0.3, Math.sqrt(1 - 0.01 - 0.04 - 0.09)];
  assert.deepEqual(mirrorQuaternion(q), [0.1, -0.2, -0.3, q[3]]);
  assert.deepEqual(quaternionConjugate(q), [-0.1, -0.2, -0.3, q[3]]);
});
test('paired slots: offset X negated, quaternion mirrored', () => {
  const byId = new Map(SLOT_TABLE.map((s) => [s.id, s]));
  for (const s of SLOT_TABLE) {
    if (s.side !== 'left') continue;
    const m = byId.get(s.mirrorOf);
    assert.equal(m.offset[0] + s.offset[0], 0, s.id); // X negated (avoids -0)
    assert.equal(m.offset[1], s.offset[1], s.id);
    assert.equal(m.offset[2], s.offset[2], s.id);
    assert.deepEqual(m.quaternion, mirrorQuaternion(s.quaternion), s.id);
  }
});
test('left/right hand axes match (no scale -1 flip)', () => {
  const rig = IDENTITY_RIG();
  const l = getSocketTransform('hand_left', rig);
  const r = getSocketTransform('hand_right', rig);
  vecNear(l.equipmentTip, r.equipmentTip);
  vecNear(l.equipmentFront, r.equipmentFront);
  assert.equal(r.mirrored, true);
  assert.equal(l.mirrored, false);
});

// --- shield / forearm contact ---
test('shield on forearm_left: gap in band, penetration 0', () => {
  const rig = IDENTITY_RIG();
  const shield = getSocketTransform('forearm_left', rig);
  const c = evaluateShieldContact({
    forearmPosition: rig.forearm_l.position,
    forearmQuaternion: rig.forearm_l.quaternion,
    shieldPosition: shield.position,
    shieldQuaternion: shield.quaternion,
  });
  assert.equal(c.ok, true);
  assert.ok(near(c.gap, SHIELD_CONTACT_BAND.targetGap, 1e-12), `gap=${c.gap}`);
  assert.ok(c.gap >= SHIELD_CONTACT_BAND.minGap && c.gap <= SHIELD_CONTACT_BAND.maxGap);
  assert.equal(c.penetration, 0);
  assert.ok(c.alignment > 0.99);
});
test('shield contact is rotation-invariant (bone Y+90)', () => {
  const rig = IDENTITY_RIG();
  rig.forearm_l = { position: [0.5, 1, -0.2], quaternion: [0, S, 0, S] };
  const shield = getSocketTransform('forearm_left', rig);
  const c = evaluateShieldContact({
    forearmPosition: rig.forearm_l.position,
    forearmQuaternion: rig.forearm_l.quaternion,
    shieldPosition: shield.position,
    shieldQuaternion: shield.quaternion,
  });
  assert.equal(c.ok, true);
  assert.ok(near(c.gap, 0.005, 1e-12));
  assert.equal(c.penetration, 0);
});
test('shield too close penetrates and fails; too far floats and fails', () => {
  const base = {
    forearmPosition: [0, 0, 0], forearmQuaternion: [0, 0, 0, 1],
    shieldQuaternion: [0, 1, 0, 0],
  };
  const close = evaluateShieldContact({ ...base, shieldPosition: [0, 0, -0.04] });
  assert.equal(close.ok, false);
  assert.ok(close.penetration > 0);
  assert.equal(close.error.code, 'SHIELD_PENETRATION');
  const far = evaluateShieldContact({ ...base, shieldPosition: [0, 0, -0.12] });
  assert.equal(far.ok, false);
  assert.equal(far.penetration, 0);
  assert.equal(far.error.code, 'SHIELD_OUT_OF_BAND');
});

// --- 9 general counterexamples (fail-closed) ---
test('C1 getter on rig/bone rejected and never invoked', () => {
  let invoked = false;
  const rig = IDENTITY_RIG();
  Object.defineProperty(rig, 'hand_r', { get() { invoked = true; return {}; } });
  const r = getSocketTransform('hand_right', rig);
  assert.equal(r.ok, false);
  assert.equal(invoked, false);
  const rig2 = IDENTITY_RIG();
  Object.defineProperty(rig2.hand_r, 'position', { get() { invoked = true; return [0, 0, 0]; } });
  assert.equal(getSocketTransform('hand_right', rig2).ok, false);
  assert.equal(invoked, false);
});
test('C2 non-finite numbers rejected', () => {
  const rig = IDENTITY_RIG();
  rig.hand_r = { position: [NaN, 0, 0], quaternion: [0, 0, 0, 1] };
  assert.equal(getSocketTransform('hand_right', rig).error.code, 'POSITION_INVALID');
  rig.hand_r = { position: [0, 0, 0], quaternion: [0, 0, 0, Infinity] };
  assert.equal(getSocketTransform('hand_right', rig).error.code, 'QUATERNION_INVALID');
});
test('C3 non-normalized quaternion rejected (not silently fixed)', () => {
  const rig = IDENTITY_RIG();
  rig.hand_r = { position: [0, 0, 0], quaternion: [0, 0, 0, 2] };
  assert.equal(getSocketTransform('hand_right', rig).error.code, 'QUATERNION_INVALID');
  rig.hand_r = { position: [0, 0, 0], quaternion: [0, 0, 0, 0] };
  assert.equal(getSocketTransform('hand_right', rig).ok, false);
});
test('C4 determinant -1 / scale / matrix rejected', () => {
  const rig = IDENTITY_RIG();
  rig.hand_r = { position: [0, 0, 0], quaternion: [0, 0, 0, 1], scale: [-1, 1, 1] };
  assert.equal(getSocketTransform('hand_right', rig).error.code, 'SCALE_FORBIDDEN');
  rig.hand_r = { position: [0, 0, 0], quaternion: [0, 0, 0, 1], scale: [2, 2, 2] };
  assert.equal(getSocketTransform('hand_right', rig).error.code, 'SCALE_FORBIDDEN');
  rig.hand_r = { position: [0, 0, 0], quaternion: [0, 0, 0, 1], matrix: new Array(16).fill(0) };
  assert.equal(getSocketTransform('hand_right', rig).error.code, 'MATRIX_FORBIDDEN');
  rig.hand_r = { position: [0, 0, 0], quaternion: [0, 0, 0, 1], scale: [1, 1, 1] };
  assert.equal(getSocketTransform('hand_right', rig).ok, true);
});
test('C5 duplicate slot ids rejected by validateSlotTable', () => {
  const dup = [...SLOT_TABLE, SLOT_TABLE[0]];
  const v = validateSlotTable(dup);
  assert.equal(v.ok, false);
  assert.ok(v.errors.some((e) => e.startsWith('duplicate-slot:')));
});
test('C6 missing rig / bone / unknown slot: no partial transform', () => {
  for (const r of [
    getSocketTransform('hand_right', null),
    getSocketTransform('hand_right', {}),
    getSocketTransform('nope', IDENTITY_RIG()),
    getSocketTransform(42, IDENTITY_RIG()),
  ]) {
    assert.equal(r.ok, false);
    assert.ok(!('position' in r) && !('quaternion' in r));
    assert.ok(Object.isFrozen(r) && Object.isFrozen(r.error));
  }
});
test('C7 mirror never uses scale -1 (output scale/determinant fixed)', () => {
  const rig = IDENTITY_RIG();
  for (const id of SLOT_IDS) {
    const r = getSocketTransform(id, rig);
    assert.deepEqual(r.scale, [1, 1, 1], id);
    assert.equal(r.determinant, 1, id);
  }
});
test('C8 position/offset out of range rejected', () => {
  const rig = IDENTITY_RIG();
  rig.hand_r = { position: [11, 0, 0], quaternion: [0, 0, 0, 1] };
  assert.equal(getSocketTransform('hand_right', rig).error.code, 'POSITION_INVALID');
  const badTable = SLOT_TABLE.map((s) => (s.id === 'head' ? { ...s, offset: [0, 2, 0] } : s));
  assert.equal(validateSlotTable(badTable).ok, false);
});
test('C9 frozen rig accepted, input unmutated, output deep-frozen', () => {
  const rig = IDENTITY_RIG();
  const snapshot = JSON.stringify(rig);
  for (const bone of Object.values(rig)) {
    Object.freeze(bone.position);
    Object.freeze(bone.quaternion);
    Object.freeze(bone);
  }
  Object.freeze(rig);
  const r = getSocketTransform('forearm_right', rig);
  assert.equal(r.ok, true);
  assert.equal(JSON.stringify(rig), snapshot);
  assert.ok(Object.isFrozen(r) && Object.isFrozen(r.position) && Object.isFrozen(r.quaternion));
  assert.throws(() => { r.position[0] = 9; }, TypeError);
});
test('deterministic: same input, identical output', () => {
  const rig = IDENTITY_RIG();
  assert.deepEqual(
    getSocketTransform('shoulder_left', rig),
    getSocketTransform('shoulder_left', rig),
  );
});

// --- DOT counterexamples ---
test('DOT1 shield far along forearm axis fails (finite segment, not infinite cylinder)', () => {
  const base = {
    forearmPosition: [0, 0, 0], forearmQuaternion: [0, 0, 0, 1],
    shieldQuaternion: [0, 1, 0, 0],
  };
  const far = evaluateShieldContact({ ...base, shieldPosition: [0, 9, 0.06] });
  assert.equal(far.ok, false);
  assert.equal(far.inBand, false);
  assert.equal(far.error.code, 'SHIELD_AXIAL_OUT_OF_SEGMENT');
  assert.ok(far.axialOverlap < 0);
  assert.ok(far.gap > SHIELD_CONTACT_BAND.maxGap);
  // Just beyond segment end + shield half-height: still no overlap.
  const beyond = evaluateShieldContact({ ...base, shieldPosition: [0, 0.30, -0.06] });
  assert.equal(beyond.ok, false);
  assert.equal(beyond.error.code, 'SHIELD_AXIAL_OUT_OF_SEGMENT');
  // Edge barely overlapping (< minAxialOverlap) fails; proper overlap passes.
  const barely = evaluateShieldContact({ ...base, shieldPosition: [0, 0.28, -0.06] });
  assert.equal(barely.ok, false);
  const proper = evaluateShieldContact({ ...base, shieldPosition: [0, 0.10, -0.06] });
  assert.equal(proper.ok, true);
  assert.ok(proper.axialOverlap >= SHIELD_CONTACT_BAND.minAxialOverlap);
  assert.deepEqual(proper.forearmSegment,
    [-SHIELD_CONTACT_BAND.forearmLength / 2, SHIELD_CONTACT_BAND.forearmLength / 2]);
  // Explicit longer forearm segment can legitimately contain the shield.
  const longArm = evaluateShieldContact({
    ...base, shieldPosition: [0, 0.30, -0.06], forearmLength: 0.8,
  });
  assert.equal(longArm.ok, true);
  // Invalid shape inputs fail closed.
  for (const badShape of [{ forearmLength: 0 }, { forearmLength: NaN },
    { shieldHalfHeight: -0.1 }, { shieldHalfWidth: Infinity }]) {
    assert.equal(evaluateShieldContact(
      { ...base, shieldPosition: [0, 0, -0.06], ...badShape }).ok, false);
  }
});
test('DOT1b shield tip not parallel to forearm axis fails shape check', () => {
  // Rotate shield 90 deg around its front axis: front still faces -Z,
  // but tip points sideways (+X) instead of along forearm +Y.
  const c = evaluateShieldContact({
    forearmPosition: [0, 0, 0], forearmQuaternion: [0, 0, 0, 1],
    shieldPosition: [0, 0, -0.06],
    // rotZ(90) * rotY(180): front still -Z, tip sideways instead of +Y.
    shieldQuaternion: [-S, S, 0, 0],
  });
  assert.equal(c.ok, false);
  assert.ok(c.alignment > 0.99);
  assert.ok(c.tipAlignment < 0.01);
  assert.equal(c.error.code, 'SHIELD_SHAPE_MISALIGNED');
});
test('DOT1c zero penetration is never certified', () => {
  const rig = IDENTITY_RIG();
  const shield = getSocketTransform('forearm_left', rig);
  const c = evaluateShieldContact({
    forearmPosition: rig.forearm_l.position,
    forearmQuaternion: rig.forearm_l.quaternion,
    shieldPosition: shield.position,
    shieldQuaternion: shield.quaternion,
  });
  assert.equal(c.ok, true);
  assert.equal(c.penetration, 0);
  assert.equal(c.zeroPenetrationCertified, false);
  assert.ok(KNOWN_CONSTRAINTS.some((k) => k.includes('zero-penetration-not-certified')));
  assert.ok(BLOCK_META.shieldContact.includes('NOT certified'));
});
test('DOT2 scale array element getter rejected and never invoked (descriptor first)', () => {
  let invoked = false;
  const rig = IDENTITY_RIG();
  const scale = [1, 1, 1];
  Object.defineProperty(scale, '0', { get() { invoked = true; return 1; } });
  rig.hand_r = { position: [0, 0, 0], quaternion: [0, 0, 0, 1], scale };
  const r = getSocketTransform('hand_right', rig);
  assert.equal(r.ok, false);
  assert.equal(r.error.code, 'SCALE_FORBIDDEN');
  assert.equal(invoked, false);
  // Getter on scale property itself also never invoked.
  const rig2 = IDENTITY_RIG();
  rig2.hand_r = { position: [0, 0, 0], quaternion: [0, 0, 0, 1] };
  Object.defineProperty(rig2.hand_r, 'scale', { get() { invoked = true; return [1, 1, 1]; } });
  assert.equal(getSocketTransform('hand_right', rig2).ok, false);
  assert.equal(invoked, false);
  // Getter inside slot table mirrorOf never invoked by validateSlotTable.
  const table = SLOT_TABLE.map((entry) => ({ ...entry }));
  Object.defineProperty(table[2], 'mirrorOf', { get() { invoked = true; return 'shoulder_right'; } });
  assert.equal(validateSlotTable(table).ok, false);
  assert.equal(invoked, false);
});
test('DOT3 SHIELD_MOUNT #684/#730 difference and fixture requirement are explicit', () => {
  assert.ok(KNOWN_CONSTRAINTS.some(
    (k) => k.includes('shield-mount-differs-between-684-and-730')
      && k.includes('fixture-required')));
  assert.ok(BLOCK_META.shieldMount.includes('#684'));
  assert.ok(BLOCK_META.shieldMount.includes('#730'));
  assert.ok(BLOCK_META.shieldMount.includes('fixture required'));
  assert.ok(BLOCK_META.shieldMount.includes('not certified'));
});

console.log(`\n${passed} passed, ${failed} failed, ${passed + failed} total`);
if (failed > 0) process.exit(1);
