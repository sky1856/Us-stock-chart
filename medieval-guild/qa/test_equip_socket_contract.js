// test_equip_socket_contract.js — Node 실행: node qa/test_equip_socket_contract.js
import {
  BLOCK_META,
  EQUIP_SOCKET_STANDARD,
  validateEquipSocket,
  validateMirrorPair,
  mirrorQuaternion,
  mirrorOffset,
} from '../src/rpg/equip_socket_contract_v49.js';

let pass = 0;
let total = 0;
function check(name, cond) {
  total += 1;
  if (cond) {
    pass += 1;
    console.log(`PASS ${name}`);
  } else {
    console.log(`FAIL ${name}`);
  }
}
const ok = (r) => r && r.ok === true;
const ng = (r) => r && r.ok === false && typeof r.reason === 'string' && r.reason.length > 0;

const IDENTITY_AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const weaponR = {
  slot: 'weapon_r',
  bone: 'hand_r',
  pivotKind: 'grip_center',
  grip: [0.01, 0.05, 0],
  bbox: { min: [-0.03, -0.12, -0.02], max: [0.03, 0.85, 0.04] },
  axes: IDENTITY_AXES,
  forward: [0, 0, 1],
  up: [0, 1, 0],
  normal: [1, 0, 0],
  right: [1, 0, 0],
  socketOffset: [0.02, 0.01, 0],
  socketQuaternion: [0, 0, 0, 1],
  scale: [1, 1, 1],
  secondaryPoints: { guard: [0, 0.14, 0], tip: [0, 0.85, 0] },
};
// 미러 쌍: grip/offset x 반전, bbox x 반전+min/max 교환,
// axes x'=-M·x=[1,0,0], y'=M·y, z'=M·z (항등축이라 동일), q'=(x,-y,-z,w)
const weaponL = {
  ...weaponR,
  slot: 'weapon_l',
  bone: 'hand_l',
  grip: [-0.01, 0.05, 0],
  bbox: { min: [-0.03, -0.12, -0.02], max: [0.03, 0.85, 0.04] },
  socketOffset: [-0.02, 0.01, 0],
};
const clone = (v) => JSON.parse(JSON.stringify(v));

// 메타/표 동결
check('BLOCK_META frozen + deps empty', Object.isFrozen(BLOCK_META)
  && BLOCK_META.id === 'equip_socket_contract_v49'
  && Array.isArray(BLOCK_META.deps) && BLOCK_META.deps.length === 0
  && Object.isFrozen(BLOCK_META.deps));
check('standard frozen deep', Object.isFrozen(EQUIP_SOCKET_STANDARD)
  && Object.isFrozen(EQUIP_SOCKET_STANDARD.slots)
  && Object.isFrozen(EQUIP_SOCKET_STANDARD.slots.weapon_r)
  && Object.isFrozen(EQUIP_SOCKET_STANDARD.slots.weapon_r.boneCandidates));
check('all required slots present', [
  'weapon_r', 'weapon_l', 'shield_l', 'shield_r', 'helmet', 'cloak',
  'pauldron_l', 'pauldron_r', 'gloves_l', 'gloves_r', 'boots_l', 'boots_r',
  'belt', 'back_sheath', 'quiver',
].every((s) => EQUIP_SOCKET_STANDARD.slots[s]));
check('every slot has bones/pivot/checkpoints', Object.values(EQUIP_SOCKET_STANDARD.slots)
  .every((s) => s.boneCandidates.length > 0 && s.pivotKind && s.captureCheckpoints.length > 0));

// 정상 케이스
check('valid weapon_r', ok(validateEquipSocket(clone(weaponR))));
check('valid shield_l forearm + strap/grip', ok(validateEquipSocket({
  slot: 'shield_l', bone: 'forearm_l', pivotKind: 'forearm_strap_center',
  grip: [0, 0, -0.05],
  bbox: { min: [-0.3, -0.4, -0.08], max: [0.3, 0.4, 0.02] },
  axes: IDENTITY_AXES, forward: [0, 0, 1], up: [0, 1, 0], normal: [0, 0, 1],
  secondaryPoints: { strap: [0.1, -0.1, -0.05], grip: [-0.1, 0.1, -0.05] },
})));
check('valid cloak forward=-Z normal=+Z', ok(validateEquipSocket({
  slot: 'cloak', bone: 'spine2', pivotKind: 'shoulder_line_center',
  grip: [0, 0, 0.05],
  bbox: { min: [-0.35, -1.1, 0], max: [0.35, 0.05, 0.12] },
  axes: IDENTITY_AXES, forward: [0, 0, -1], up: [0, 1, 0], normal: [0, 0, 1],
  secondaryPoints: { clavicle_l: [-0.18, 0, 0], clavicle_r: [0.18, 0, 0] },
})));
check('valid helmet eye/brow pivot', ok(validateEquipSocket({
  slot: 'helmet', bone: 'head', pivotKind: 'eye_brow_center',
  grip: [0, 0.02, 0],
  bbox: { min: [-0.14, -0.16, -0.15], max: [0.14, 0.18, 0.16] },
  axes: IDENTITY_AXES, forward: [0, 0, 1], up: [0, 1, 0], normal: [0, 0, 1],
})));

// fail-closed 케이스
check('unknown slot rejected', ng(validateEquipSocket({ ...clone(weaponR), slot: 'ring_r' })));
check('bone not allowed rejected', ng(validateEquipSocket({ ...clone(weaponR), bone: 'forearm_r' })));
check('wrong pivotKind rejected', ng(validateEquipSocket({ ...clone(weaponR), pivotKind: 'tip' })));
check('unknown key rejected', ng(validateEquipSocket({ ...clone(weaponR), damage: 10 })));
check('grip outside bbox rejected', ng(validateEquipSocket({ ...clone(weaponR), grip: [0, 2, 0] })));
check('non-unit axis rejected', ng(validateEquipSocket({
  ...clone(weaponR), axes: { x: [2, 0, 0], y: [0, 1, 0], z: [0, 0, 1] },
})));
check('non-orthogonal axes rejected', ng(validateEquipSocket({
  ...clone(weaponR),
  axes: { x: [1, 0, 0], y: [Math.SQRT1_2, Math.SQRT1_2, 0], z: [0, 0, 1] },
})));
check('determinant -1 (mirror matrix) rejected', ng(validateEquipSocket({
  ...clone(weaponR), axes: { x: [-1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] },
  normal: [-1, 0, 0], right: [-1, 0, 0],
})));
check('forward inconsistent rejected', ng(validateEquipSocket({ ...clone(weaponR), forward: [0, 0, -1] })));
check('up inconsistent rejected', ng(validateEquipSocket({ ...clone(weaponR), up: [0, -1, 0] })));
check('negative scale rejected', ng(validateEquipSocket({ ...clone(weaponR), scale: [-1, 1, 1] })));
check('non-uniform scale rejected', ng(validateEquipSocket({ ...clone(weaponR), scale: [1, 2, 1] })));
check('non-unit quaternion rejected', ng(validateEquipSocket({ ...clone(weaponR), socketQuaternion: [0, 0, 0, 2] })));
check('bad secondary point rejected', ng(validateEquipSocket({
  ...clone(weaponR), secondaryPoints: { strap: [0, 0, 0] },
})));
check('NaN rejected', ng(validateEquipSocket({ ...clone(weaponR), grip: [NaN, 0, 0] })));
check('Infinity rejected', ng(validateEquipSocket({ ...clone(weaponR), socketOffset: [Infinity, 0, 0] })));
check('null/array spec rejected', ng(validateEquipSocket(null)) && ng(validateEquipSocket([])));

// getter / Proxy 안전
let getterCalled = false;
const withGetter = clone(weaponR);
Object.defineProperty(withGetter, 'grip', {
  enumerable: true,
  get() { getterCalled = true; return [0, 0, 0]; },
});
check('getter rejected without invocation', ng(validateEquipSocket(withGetter)) && getterCalled === false);
const throwingProxy = new Proxy(clone(weaponR), {
  getOwnPropertyDescriptor() { throw new Error('trap'); },
});
check('throwing proxy rejected', ng(validateEquipSocket(throwingProxy)));
const cyclic = clone(weaponR);
cyclic.bbox.self = cyclic;
check('cyclic rejected', ng(validateEquipSocket(cyclic)));
class FakeSpec {}
check('non-plain object rejected', ng(validateEquipSocket(Object.assign(new FakeSpec(), clone(weaponR)))));

// 미러 쌍
check('valid mirror pair weapon', ok(validateMirrorPair(clone(weaponR), clone(weaponL))));
check('mirrorPair embedded in spec', ok(validateEquipSocket({ ...clone(weaponR), mirrorPair: clone(weaponL) })));
check('mirror asymmetric bbox min/max swap', (() => {
  const a = { ...clone(weaponR), bbox: { min: [-0.01, -0.12, -0.02], max: [0.05, 0.85, 0.04] } };
  const b = { ...clone(weaponL), bbox: { min: [-0.05, -0.12, -0.02], max: [0.01, 0.85, 0.04] } };
  const bad = { ...clone(weaponL), bbox: { min: [0.01, -0.12, -0.02], max: [-0.05, 0.85, 0.04] } };
  return ok(validateMirrorPair(a, b)) && ng(validateMirrorPair(a, bad));
})());
check('mirror grip x not flipped rejected', ng(validateMirrorPair(clone(weaponR), { ...clone(weaponL), grip: [0.01, 0.05, 0] })));
check('mirror wrong slot rejected', ng(validateMirrorPair(clone(weaponR), clone(weaponR))));
check('mirror quaternion rule', (() => {
  const s = Math.SQRT1_2;
  const a = { ...clone(weaponR), socketQuaternion: [0, s, 0, s] };
  const b = { ...clone(weaponL), socketQuaternion: [0, -s, 0, s] };
  const bad = { ...clone(weaponL), socketQuaternion: [0, s, 0, s] };
  return ok(validateMirrorPair(a, b)) && ng(validateMirrorPair(a, bad));
})());
check('mirror helpers', (() => {
  const q = mirrorQuaternion([0.5, 0.5, 0.5, 0.5]);
  const o = mirrorOffset([1, 2, 3]);
  return q && q[0] === 0.5 && q[1] === -0.5 && q[2] === -0.5 && q[3] === 0.5
    && o && o[0] === -1 && o[1] === 2 && o[2] === 3
    && mirrorQuaternion([0, 0, 0, 2]) === null
    && mirrorOffset([NaN, 0, 0]) === null;
})());
check('center slot has no mirror pair', ng(validateMirrorPair({
  slot: 'helmet', bone: 'head', pivotKind: 'eye_brow_center', grip: [0, 0, 0],
  bbox: { min: [-1, -1, -1], max: [1, 1, 1] }, axes: IDENTITY_AXES,
}, {
  slot: 'helmet', bone: 'head', pivotKind: 'eye_brow_center', grip: [0, 0, 0],
  bbox: { min: [-1, -1, -1], max: [1, 1, 1] }, axes: IDENTITY_AXES,
})));

console.log(`\n${pass}/${total} passed`);
if (pass !== total) process.exit(1);
