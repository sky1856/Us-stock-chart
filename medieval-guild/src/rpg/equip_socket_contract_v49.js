// equip_socket_contract_v49.js
// 《다크 솔트》 장비 부착 순수 계약 (Draft). 렌더/본 배선 없음, 데이터+검증만.
//
// 참고한 타 게임 관례 (개념만 차용, 수치 하드코딩 금지):
//  - Unreal: SkeletalMesh socket (본에 붙는 이름 있는 transform, offset/quaternion으로 조정)
//  - Unity 무기 팩: grip pivot 중심, 길이축/날 방향을 로컬축으로 고정하는 관례
//
// ── 공통 좌표 규약 (제안, 오른손 좌표계, determinant +1) ──────────────
// 캐릭터 공간:  +X = right(캐릭터 오른쪽), +Y = up, +Z = back(등쪽)
//               forward = -Z  (Three.js/glTF 오른손계와 정합: X×Y=Z)
// 장비 로컬축:  +Y = 길이축(tip/위 방향), +Z = 전면·날 방향, +X = right(측면)
//               무기: tip=+Y, 날(edge)=+Z, 날면 법선=±X
//               방패: 바깥 법선=+Z, 전완→손=+Y
// 주의: 실제 Three.js 본 공간(리그마다 축이 다름)과 위 규약은 다를 수 있다.
//       변환은 반드시 socketQuaternion/socketOffset 으로만 표현하고,
//       본 이름·축 보정을 장비 데이터에 하드코딩하지 않는다.
//       boneCandidates 는 논리 본 id 이며, 실제 리그 본 이름 매핑은 어댑터 몫이다.
//
// ── 좌우 미러 규칙 ────────────────────────────────────────────────────
// scale -1 금지 (법선/winding 뒤집힘, determinant -1 행렬 거부).
// 미러는 YZ 평면(x→-x) 반사를 회전에 켤레(conjugation)한 quaternion 으로:
//   q=(x,y,z,w) → q'=(x,-y,-z,w),  offset/grip 의 x 만 부호 반전.
// Euler 로 풀면 (본 문서 축 기준) X축 pitch(길이축이 전면으로 기우는 회전)는
// 부호 유지, Y축 roll(길이축 둘레)·Z축 yaw 는 부호 반전. 단 Euler 순서에
// 따라 달라지므로 정본은 quaternion 식이며 Euler 규칙은 보조 설명이다.
// 로컬축 행렬 미러: x'=-M·x, y'=M·y, z'=M·z (M=diag(-1,1,1)) 로 determinant
// +1 과 날 방향(+Z 전면성)을 유지한다.
//
// ── spec 스키마 ───────────────────────────────────────────────────────
// {
//   slot: 'weapon_r',                 // EQUIP_SOCKET_STANDARD 키 (unknown 거부)
//   bone: 'hand_r',                   // 슬롯별 허용표 안의 논리 본 id
//   pivotKind: 'grip_center',         // 슬롯 표준 pivot 과 일치해야 함
//   grip: [x,y,z],                    // 장비 로컬 grip/pivot 위치, bbox 안
//   bbox: { min:[x,y,z], max:[x,y,z] },
//   axes: { x:[..], y:[..], z:[..] }, // 소켓 공간에서 본 장비 로컬축(열벡터)
//   forward?, up?, normal?, right?,   // 주면 directionMap 과 일치해야 함
//   socketOffset?: [x,y,z],           // 본→소켓 오프셋
//   socketQuaternion?: [x,y,z,w],     // 본→소켓 회전 (단위 quaternion)
//   scale?: [s,s,s],                  // 양의 균일 스케일만 (음수/비균일 거부)
//   secondaryPoints?: { 이름:[x,y,z] }, // strap/clavicle 등 슬롯 허용 이름만
//   mirrorPair?: { ...spec }          // 주면 미러 쌍 대칭까지 검사
// }
// 모든 실패는 { ok:false, reason } (fail-closed). getter/Proxy 안전:
// 입력은 descriptor 기반으로 스냅샷 뜨며, getter/setter·함수·심볼 키·
// NaN/Infinity·순환 참조·비plain 객체는 거부한다.

export const BLOCK_META = Object.freeze({
  id: 'equip_socket_contract_v49',
  version: '0.1.0-draft',
  deps: Object.freeze([]),
});

const EPS = 1e-6;
const AXIS_TOL = 1e-4;

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

// 슬롯 표준표. directionMap: 의미 방향이 어느 로컬축의 몇 부호인지.
// forward/up/normal 은 슬롯에 따라 같은 축일 수 있다(예: 방패 normal=forward=+Z).
const MIRROR_RULE = {
  scale: 'forbidden_negative', // scale -1 금지
  quaternion: 'q=(x,y,z,w) -> (x,-y,-z,w)',
  offset: 'x component sign flip only',
  euler: 'pitch_about_x keep sign; roll_about_y and yaw_about_z flip sign (quaternion formula is canonical)',
  blade: 'local +Z front/edge direction preserved',
};

function slotDef(def) {
  return {
    axes: { x: 'right/side', y: 'length/up (tip)', z: 'front/edge/normal' },
    mirror: { pairSlot: null, ...MIRROR_RULE },
    ...def,
  };
}

export const EQUIP_SOCKET_STANDARD = deepFreeze({
  coordinateConvention: {
    handedness: 'right-handed, determinant +1',
    character: { right: '+X', up: '+Y', back: '+Z', forward: '-Z' },
    equipmentLocal: { x: 'right/side', y: 'length axis toward tip/up', z: 'front/blade-edge/outward normal' },
    conversion: 'socketQuaternion + socketOffset only; never hardcode rig bone axes into item data',
    references: ['Unreal skeletal socket (named bone transform)', 'Unity weapon-pack grip pivot convention'],
  },
  slots: {
    weapon_r: slotDef({
      labelKo: '오른손 무기',
      boneCandidates: ['hand_r'],
      pivotKind: 'grip_center',
      sockets: ['tip', 'guard', 'pommel'],
      secondaryPoints: ['guard', 'tip'],
      directionMap: { forward: { axis: 'z', sign: 1 }, up: { axis: 'y', sign: 1 }, normal: { axis: 'x', sign: 1 }, right: { axis: 'x', sign: 1 } },
      mirror: { pairSlot: 'weapon_l', ...MIRROR_RULE },
      captureCheckpoints: ['grip close-up front/side', 'idle pose blade direction', 'swing extremes tip trail', 'guard vs fingers clearance'],
      notes: 'pivot 은 grip 중심. tip/guard socket 은 이펙트·충돌 기준점.',
    }),
    weapon_l: slotDef({
      labelKo: '왼손 무기',
      boneCandidates: ['hand_l'],
      pivotKind: 'grip_center',
      sockets: ['tip', 'guard', 'pommel'],
      secondaryPoints: ['guard', 'tip'],
      directionMap: { forward: { axis: 'z', sign: 1 }, up: { axis: 'y', sign: 1 }, normal: { axis: 'x', sign: 1 }, right: { axis: 'x', sign: 1 } },
      mirror: { pairSlot: 'weapon_r', ...MIRROR_RULE },
      captureCheckpoints: ['grip close-up front/side', 'idle pose blade direction', 'swing extremes tip trail', 'guard vs fingers clearance'],
      notes: 'weapon_r 의 미러 쌍. 날 방향(+Z 전면성) 유지, scale -1 금지.',
    }),
    shield_l: slotDef({
      labelKo: '왼팔 방패',
      boneCandidates: ['forearm_l', 'hand_l'],
      pivotKind: 'forearm_strap_center',
      sockets: ['boss', 'rim_top', 'rim_bottom'],
      secondaryPoints: ['strap', 'grip'],
      directionMap: { forward: { axis: 'z', sign: 1 }, up: { axis: 'y', sign: 1 }, normal: { axis: 'z', sign: 1 }, right: { axis: 'x', sign: 1 } },
      mirror: { pairSlot: 'shield_r', ...MIRROR_RULE },
      captureCheckpoints: ['front normal check', 'forearm strap/grip two-point fit', 'guard pose rim vs shoulder', 'side profile clearance'],
      notes: 'forearm 우선. normal=+Z 바깥, up=+Y 전완→손 방향. strap/grip 2점으로 고정 방향 결정.',
    }),
    shield_r: slotDef({
      labelKo: '오른팔 방패',
      boneCandidates: ['forearm_r', 'hand_r'],
      pivotKind: 'forearm_strap_center',
      sockets: ['boss', 'rim_top', 'rim_bottom'],
      secondaryPoints: ['strap', 'grip'],
      directionMap: { forward: { axis: 'z', sign: 1 }, up: { axis: 'y', sign: 1 }, normal: { axis: 'z', sign: 1 }, right: { axis: 'x', sign: 1 } },
      mirror: { pairSlot: 'shield_l', ...MIRROR_RULE },
      captureCheckpoints: ['front normal check', 'forearm strap/grip two-point fit', 'guard pose rim vs shoulder', 'side profile clearance'],
      notes: 'shield_l 의 미러 쌍. forearm 우선.',
    }),
    helmet: slotDef({
      labelKo: '투구',
      boneCandidates: ['head'],
      pivotKind: 'eye_brow_center',
      sockets: ['visor', 'crest_top', 'chin'],
      secondaryPoints: ['eye_line', 'brow'],
      directionMap: { forward: { axis: 'z', sign: 1 }, up: { axis: 'y', sign: 1 }, normal: { axis: 'z', sign: 1 }, right: { axis: 'x', sign: 1 } },
      captureCheckpoints: ['front eye-line alignment', 'side brow/visor depth', 'head turn extremes', 'neck gap back view'],
      notes: '눈/이마 기준 pivot. forward=+Z 얼굴 전면, up=+Y 정수리 방향.',
    }),
    cloak: slotDef({
      labelKo: '망토',
      boneCandidates: ['chest', 'spine2'],
      pivotKind: 'shoulder_line_center',
      sockets: ['hem_left', 'hem_right', 'hem_center'],
      secondaryPoints: ['clavicle_l', 'clavicle_r'],
      directionMap: { forward: { axis: 'z', sign: -1 }, up: { axis: 'y', sign: 1 }, normal: { axis: 'z', sign: 1 }, right: { axis: 'x', sign: 1 } },
      captureCheckpoints: ['back drape silhouette', 'clavicle two-point attach', 'run/wind drape swing', 'shoulder clipping side view'],
      notes: 'chest/spine2 + clavicle 2점. normal=+Z 등쪽 바깥, forward=-Z, drape 는 -Y 방향.',
    }),
    pauldron_l: slotDef({
      labelKo: '왼쪽 견갑',
      boneCandidates: ['clavicle_l', 'upperarm_l'],
      pivotKind: 'shoulder_joint_center',
      sockets: ['rim_outer', 'rim_front'],
      secondaryPoints: ['clavicle', 'upperarm'],
      directionMap: { forward: { axis: 'z', sign: 1 }, up: { axis: 'y', sign: 1 }, normal: { axis: 'x', sign: 1 }, right: { axis: 'x', sign: 1 } },
      mirror: { pairSlot: 'pauldron_r', ...MIRROR_RULE },
      captureCheckpoints: ['arm raise extremes', 'front shoulder silhouette', 'neck clearance', 'torso clipping side view'],
      notes: 'clavicle/upperarm 중 리그 가중치 큰 쪽. local +X 가 바깥 법선(미러 후에도 유지).',
    }),
    pauldron_r: slotDef({
      labelKo: '오른쪽 견갑',
      boneCandidates: ['clavicle_r', 'upperarm_r'],
      pivotKind: 'shoulder_joint_center',
      sockets: ['rim_outer', 'rim_front'],
      secondaryPoints: ['clavicle', 'upperarm'],
      directionMap: { forward: { axis: 'z', sign: 1 }, up: { axis: 'y', sign: 1 }, normal: { axis: 'x', sign: 1 }, right: { axis: 'x', sign: 1 } },
      mirror: { pairSlot: 'pauldron_l', ...MIRROR_RULE },
      captureCheckpoints: ['arm raise extremes', 'front shoulder silhouette', 'neck clearance', 'torso clipping side view'],
      notes: 'pauldron_l 의 미러 쌍.',
    }),
    gloves_l: slotDef({
      labelKo: '왼손 장갑',
      boneCandidates: ['hand_l', 'forearm_l'],
      pivotKind: 'wrist_center',
      sockets: ['fingertip', 'cuff'],
      secondaryPoints: ['cuff', 'knuckle'],
      directionMap: { forward: { axis: 'z', sign: 1 }, up: { axis: 'y', sign: 1 }, normal: { axis: 'z', sign: 1 }, right: { axis: 'x', sign: 1 } },
      mirror: { pairSlot: 'gloves_r', ...MIRROR_RULE },
      captureCheckpoints: ['grip pose finger fit', 'cuff vs forearm seam', 'palm/back orientation'],
      notes: 'hand+forearm 스킨 가중 전제. +Y 손가락 방향, +Z 손등 법선, palm=-Z.',
    }),
    gloves_r: slotDef({
      labelKo: '오른손 장갑',
      boneCandidates: ['hand_r', 'forearm_r'],
      pivotKind: 'wrist_center',
      sockets: ['fingertip', 'cuff'],
      secondaryPoints: ['cuff', 'knuckle'],
      directionMap: { forward: { axis: 'z', sign: 1 }, up: { axis: 'y', sign: 1 }, normal: { axis: 'z', sign: 1 }, right: { axis: 'x', sign: 1 } },
      mirror: { pairSlot: 'gloves_l', ...MIRROR_RULE },
      captureCheckpoints: ['grip pose finger fit', 'cuff vs forearm seam', 'palm/back orientation'],
      notes: 'gloves_l 의 미러 쌍. hand+forearm 스킨.',
    }),
    boots_l: slotDef({
      labelKo: '왼발 부츠',
      boneCandidates: ['foot_l', 'shin_l'],
      pivotKind: 'ankle_center',
      sockets: ['toe', 'heel', 'cuff_top'],
      secondaryPoints: ['toe', 'heel'],
      directionMap: { forward: { axis: 'z', sign: 1 }, up: { axis: 'y', sign: 1 }, normal: { axis: 'z', sign: 1 }, right: { axis: 'x', sign: 1 } },
      mirror: { pairSlot: 'boots_r', ...MIRROR_RULE },
      captureCheckpoints: ['ground contact sole flat', 'toe direction front/side', 'shin cuff seam', 'walk cycle extremes'],
      notes: 'foot+shin 스킨. 예외: +Y 는 길이축이 아니라 정강이 위 방향, toe=+Z.',
    }),
    boots_r: slotDef({
      labelKo: '오른발 부츠',
      boneCandidates: ['foot_r', 'shin_r'],
      pivotKind: 'ankle_center',
      sockets: ['toe', 'heel', 'cuff_top'],
      secondaryPoints: ['toe', 'heel'],
      directionMap: { forward: { axis: 'z', sign: 1 }, up: { axis: 'y', sign: 1 }, normal: { axis: 'z', sign: 1 }, right: { axis: 'x', sign: 1 } },
      mirror: { pairSlot: 'boots_l', ...MIRROR_RULE },
      captureCheckpoints: ['ground contact sole flat', 'toe direction front/side', 'shin cuff seam', 'walk cycle extremes'],
      notes: 'boots_l 의 미러 쌍. foot+shin 스킨.',
    }),
    belt: slotDef({
      labelKo: '벨트/힙',
      boneCandidates: ['pelvis'],
      pivotKind: 'pelvis_center',
      sockets: ['buckle', 'hip_l', 'hip_r'],
      secondaryPoints: ['hip_l', 'hip_r'],
      directionMap: { forward: { axis: 'z', sign: 1 }, up: { axis: 'y', sign: 1 }, normal: { axis: 'z', sign: 1 }, right: { axis: 'x', sign: 1 } },
      captureCheckpoints: ['front buckle alignment', 'hip pouch clearance', 'bend/twist extremes'],
      notes: 'pelvis 기준. buckle=+Z 전면, hip socket 은 파우치/단검 부착점.',
    }),
    back_sheath: slotDef({
      labelKo: '등 검집',
      boneCandidates: ['spine2', 'spine1', 'chest'],
      pivotKind: 'sheath_mouth_center',
      sockets: ['mouth', 'tip'],
      secondaryPoints: ['mouth', 'tip'],
      directionMap: { forward: { axis: 'z', sign: -1 }, up: { axis: 'y', sign: 1 }, normal: { axis: 'z', sign: 1 }, right: { axis: 'x', sign: 1 } },
      captureCheckpoints: ['back view angle vs spine', 'draw motion hand reach', 'cloak layering order', 'tip vs hip clearance'],
      notes: 'spine 계열. +Y 검집 입구(손잡이) 방향, normal=+Z 등쪽 바깥, forward=-Z.',
    }),
    quiver: slotDef({
      labelKo: '화살통',
      boneCandidates: ['spine2', 'spine1', 'pelvis'],
      pivotKind: 'quiver_mouth_center',
      sockets: ['mouth', 'bottom'],
      secondaryPoints: ['mouth', 'bottom'],
      directionMap: { forward: { axis: 'z', sign: -1 }, up: { axis: 'y', sign: 1 }, normal: { axis: 'z', sign: 1 }, right: { axis: 'x', sign: 1 } },
      captureCheckpoints: ['back view arrow fletching height', 'draw motion hand reach', 'cloak/sheath layering', 'run bounce'],
      notes: '+Y 입구/화살촉 반대 방향(깃 쪽), normal=+Z 등쪽 바깥. pelvis 장착형도 허용.',
    }),
  },
});

// ── descriptor 기반 스냅샷 (getter 미호출, Proxy trap 예외는 거부) ─────
function snapshot(value, stack, path) {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') {
    return { ok: true, value };
  }
  if (typeof value === 'number') {
    return Number.isFinite(value)
      ? { ok: true, value }
      : { ok: false, reason: `non-finite number at ${path}` };
  }
  if (typeof value !== 'object') {
    return { ok: false, reason: `unsupported type ${typeof value} at ${path}` };
  }
  if (stack.has(value)) return { ok: false, reason: `cyclic reference at ${path}` };
  let proto;
  let descriptors;
  let symbols;
  try {
    proto = Object.getPrototypeOf(value);
    descriptors = Object.getOwnPropertyDescriptors(value);
    symbols = Object.getOwnPropertySymbols(value);
  } catch {
    return { ok: false, reason: `unreadable object (proxy trap?) at ${path}` };
  }
  if (symbols.length > 0) return { ok: false, reason: `symbol keys forbidden at ${path}` };
  const isArray = Array.isArray(value);
  if (isArray) {
    if (proto !== Array.prototype) return { ok: false, reason: `non-plain array at ${path}` };
  } else if (proto !== Object.prototype && proto !== null) {
    return { ok: false, reason: `non-plain object at ${path}` };
  }
  stack.add(value);
  try {
    if (isArray) {
      const lenDesc = descriptors.length;
      if (!lenDesc || typeof lenDesc.value !== 'number') {
        return { ok: false, reason: `bad array length at ${path}` };
      }
      const out = [];
      for (let i = 0; i < lenDesc.value; i += 1) {
        const d = descriptors[String(i)];
        if (!d || !('value' in d) || !d.enumerable) {
          return { ok: false, reason: `array hole or accessor at ${path}[${i}]` };
        }
        const s = snapshot(d.value, stack, `${path}[${i}]`);
        if (!s.ok) return s;
        out.push(s.value);
      }
      for (const key of Object.keys(descriptors)) {
        if (key !== 'length' && !/^(0|[1-9]\d*)$/.test(key)) {
          return { ok: false, reason: `extra array key ${key} at ${path}` };
        }
      }
      return { ok: true, value: out };
    }
    const out = {};
    for (const key of Object.keys(descriptors)) {
      const d = descriptors[key];
      if (!('value' in d)) return { ok: false, reason: `getter/setter forbidden at ${path}.${key}` };
      if (!d.enumerable) return { ok: false, reason: `non-enumerable key at ${path}.${key}` };
      const s = snapshot(d.value, stack, `${path}.${key}`);
      if (!s.ok) return s;
      out[key] = s.value;
    }
    return { ok: true, value: out };
  } finally {
    stack.delete(value);
  }
}

const fail = (reason) => ({ ok: false, reason });

function isVec(v, n) {
  return Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Number.isFinite(x));
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (a) => Math.sqrt(dot(a, a));
const approxVec = (a, b, tol = AXIS_TOL) =>
  isVec(a, 3) && isVec(b, 3) && a.every((x, i) => Math.abs(x - b[i]) <= tol);

const ALLOWED_KEYS = new Set([
  'slot', 'bone', 'pivotKind', 'grip', 'bbox', 'axes',
  'forward', 'up', 'normal', 'right',
  'socketOffset', 'socketQuaternion', 'scale', 'secondaryPoints', 'mirrorPair',
]);

function validateSpecObject(spec, path) {
  for (const key of Object.keys(spec)) {
    if (!ALLOWED_KEYS.has(key)) return fail(`unknown key ${key} at ${path}`);
  }
  const std = typeof spec.slot === 'string'
    ? EQUIP_SOCKET_STANDARD.slots[spec.slot]
    : undefined;
  if (!std) return fail(`unknown slot: ${String(spec.slot)}`);
  if (typeof spec.bone !== 'string' || !std.boneCandidates.includes(spec.bone)) {
    return fail(`bone ${String(spec.bone)} not allowed for slot ${spec.slot} (allowed: ${std.boneCandidates.join(', ')})`);
  }
  if (spec.pivotKind !== std.pivotKind) {
    return fail(`pivotKind must be ${std.pivotKind} for slot ${spec.slot}`);
  }
  if (!isVec(spec.grip, 3)) return fail('grip must be a finite [x,y,z]');
  const bbox = spec.bbox;
  if (!bbox || typeof bbox !== 'object' || Array.isArray(bbox)
      || !isVec(bbox.min, 3) || !isVec(bbox.max, 3)
      || Object.keys(bbox).some((k) => k !== 'min' && k !== 'max')) {
    return fail('bbox must be {min:[x,y,z], max:[x,y,z]}');
  }
  for (let i = 0; i < 3; i += 1) {
    if (bbox.min[i] > bbox.max[i] + EPS) return fail('bbox min exceeds max');
    if (spec.grip[i] < bbox.min[i] - EPS || spec.grip[i] > bbox.max[i] + EPS) {
      return fail('grip outside bbox');
    }
  }
  const axes = spec.axes;
  if (!axes || typeof axes !== 'object' || Array.isArray(axes)
      || Object.keys(axes).some((k) => k !== 'x' && k !== 'y' && k !== 'z')) {
    return fail('axes must be {x,y,z}');
  }
  for (const k of ['x', 'y', 'z']) {
    if (!isVec(axes[k], 3)) return fail(`axes.${k} must be a finite [x,y,z]`);
    if (Math.abs(norm(axes[k]) - 1) > AXIS_TOL) return fail(`axes.${k} is not unit length`);
  }
  for (const [a, b] of [['x', 'y'], ['y', 'z'], ['z', 'x']]) {
    if (Math.abs(dot(axes[a], axes[b])) > AXIS_TOL) {
      return fail(`axes.${a} and axes.${b} are not orthogonal`);
    }
  }
  const det = dot(axes.x, cross(axes.y, axes.z));
  if (Math.abs(det - 1) > AXIS_TOL) {
    return fail(`axes determinant must be +1 (got ${det.toFixed(4)}); mirror matrices / scale -1 forbidden`);
  }
  // forward/up/normal/right 일관성: directionMap 이 가리키는 축과 일치해야 함
  for (const name of ['forward', 'up', 'normal', 'right']) {
    if (spec[name] === undefined) continue;
    if (!isVec(spec[name], 3)) return fail(`${name} must be a finite [x,y,z]`);
    if (Math.abs(norm(spec[name]) - 1) > AXIS_TOL) return fail(`${name} is not unit length`);
    const map = std.directionMap[name];
    const expected = axes[map.axis].map((v) => v * map.sign);
    if (!approxVec(spec[name], expected)) {
      return fail(`${name} inconsistent with slot standard (${map.sign > 0 ? '+' : '-'}${map.axis.toUpperCase()} axis)`);
    }
  }
  if (spec.socketOffset !== undefined && !isVec(spec.socketOffset, 3)) {
    return fail('socketOffset must be a finite [x,y,z]');
  }
  if (spec.socketQuaternion !== undefined) {
    const q = spec.socketQuaternion;
    if (!isVec(q, 4)) return fail('socketQuaternion must be a finite [x,y,z,w]');
    const n = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]);
    if (Math.abs(n - 1) > AXIS_TOL) return fail('socketQuaternion is not unit length');
  }
  if (spec.scale !== undefined) {
    const s = spec.scale;
    if (!isVec(s, 3)) return fail('scale must be a finite [x,y,z]');
    if (s.some((v) => v <= 0)) return fail('scale must be positive; negative scale (mirror) forbidden');
    if (Math.max(...s) - Math.min(...s) > AXIS_TOL) return fail('scale must be uniform');
  }
  if (spec.secondaryPoints !== undefined) {
    const pts = spec.secondaryPoints;
    if (!pts || typeof pts !== 'object' || Array.isArray(pts)) {
      return fail('secondaryPoints must be an object map');
    }
    for (const [name, p] of Object.entries(pts)) {
      if (!std.secondaryPoints.includes(name)) {
        return fail(`secondary point ${name} not allowed for slot ${spec.slot}`);
      }
      if (!isVec(p, 3)) return fail(`secondaryPoints.${name} must be a finite [x,y,z]`);
    }
  }
  return { ok: true, slot: spec.slot, bone: spec.bone };
}

export function validateEquipSocket(spec) {
  const snap = snapshot(spec, new Set(), 'spec');
  if (!snap.ok) return snap;
  const s = snap.value;
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('spec must be a plain object');
  const base = validateSpecObject(s, 'spec');
  if (!base.ok) return base;
  if (s.mirrorPair !== undefined) {
    const pair = validateMirrorPairObjects(s, s.mirrorPair);
    if (!pair.ok) return pair;
  }
  return { ok: true, slot: s.slot, bone: s.bone };
}

const mirrorVec = (v) => [-v[0], v[1], v[2]];

function validateMirrorPairObjects(a, b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return fail('mirror pair spec must be a plain object');
  if (b.mirrorPair !== undefined) return fail('nested mirrorPair forbidden');
  const va = validateSpecObject(a, 'spec');
  if (!va.ok) return va;
  const vb = validateSpecObject(b, 'mirrorPair');
  if (!vb.ok) return vb;
  const stdA = EQUIP_SOCKET_STANDARD.slots[a.slot];
  if (stdA.mirror.pairSlot === null) return fail(`slot ${a.slot} has no mirror pair`);
  if (b.slot !== stdA.mirror.pairSlot) {
    return fail(`mirror pair slot must be ${stdA.mirror.pairSlot}, got ${String(b.slot)}`);
  }
  const boneOk = a.bone.endsWith('_r')
    ? b.bone === `${a.bone.slice(0, -2)}_l`
    : a.bone.endsWith('_l')
      ? b.bone === `${a.bone.slice(0, -2)}_r`
      : b.bone === a.bone;
  if (!boneOk) return fail(`mirror bone mismatch: ${a.bone} vs ${b.bone}`);
  if (!approxVec(b.grip, mirrorVec(a.grip))) return fail('mirror grip must flip x only');
  const mirroredMin = [-a.bbox.max[0], a.bbox.min[1], a.bbox.min[2]];
  const mirroredMax = [-a.bbox.min[0], a.bbox.max[1], a.bbox.max[2]];
  if (!approxVec(b.bbox.min, mirroredMin) || !approxVec(b.bbox.max, mirroredMax)) {
    return fail('mirror bbox must flip x with min/max swapped');
  }
  // 축 미러: x'=-M·x, y'=M·y, z'=M·z (determinant +1, 날 방향 유지)
  const expectedAxes = {
    x: mirrorVec(a.axes.x).map((v) => -v),
    y: mirrorVec(a.axes.y),
    z: mirrorVec(a.axes.z),
  };
  for (const k of ['x', 'y', 'z']) {
    if (!approxVec(b.axes[k], expectedAxes[k])) {
      return fail(`mirror axes.${k} mismatch (expected x'=-M·x, y'=M·y, z'=M·z)`);
    }
  }
  if (a.socketOffset !== undefined || b.socketOffset !== undefined) {
    if (!isVec(a.socketOffset, 3) || !isVec(b.socketOffset, 3)
        || !approxVec(b.socketOffset, mirrorVec(a.socketOffset))) {
      return fail('mirror socketOffset must flip x only');
    }
  }
  if (a.socketQuaternion !== undefined || b.socketQuaternion !== undefined) {
    if (!isVec(a.socketQuaternion, 4) || !isVec(b.socketQuaternion, 4)) {
      return fail('mirror socketQuaternion must be present on both sides');
    }
    const [qx, qy, qz, qw] = a.socketQuaternion;
    const expected = [qx, -qy, -qz, qw];
    const same = b.socketQuaternion.every((v, i) => Math.abs(v - expected[i]) <= AXIS_TOL);
    const negated = b.socketQuaternion.every((v, i) => Math.abs(v + expected[i]) <= AXIS_TOL);
    if (!same && !negated) return fail('mirror socketQuaternion must be (x,-y,-z,w) up to sign');
  }
  return { ok: true, slot: a.slot, pairSlot: b.slot };
}

export function validateMirrorPair(a, b) {
  const sa = snapshot(a, new Set(), 'a');
  if (!sa.ok) return sa;
  const sb = snapshot(b, new Set(), 'b');
  if (!sb.ok) return sb;
  return validateMirrorPairObjects(sa.value, sb.value);
}

// 미러 quaternion 유도 헬퍼 (순수). 잘못된 입력은 null (fail-closed).
export function mirrorQuaternion(q) {
  const snap = snapshot(q, new Set(), 'q');
  if (!snap.ok || !isVec(snap.value, 4)) return null;
  const [x, y, z, w] = snap.value;
  const n = Math.sqrt(x * x + y * y + z * z + w * w);
  if (Math.abs(n - 1) > AXIS_TOL) return null;
  return Object.freeze([x, -y, -z, w]);
}

export function mirrorOffset(offset) {
  const snap = snapshot(offset, new Set(), 'offset');
  if (!snap.ok || !isVec(snap.value, 3)) return null;
  const [x, y, z] = snap.value;
  return Object.freeze([-x, y, z]);
}
