// rom_motion_guard_v1 — 관절 가동범위(ROM) 가드. 순수 로직/메타데이터 전용.
// 렌더 실행 없음, 입력 변형 없음, 난수/시계 사용 없음, 결정론적.
// 단위: 도(degree). 오일러 순서: XYZ (q = qx * qy * qz). 한계표는 게임용 가드값이며 의학 기준이 아님.
// 정책 분리(v1.1.0, 닷 HOLD 보완):
//  1) 경계 판정: 오일러 입력은 정확 판정(변환 오차 허용 0), 쿼터니언 입력만 변환 오차
//     허용(quaternionToleranceDeg, 기본 0.01도)을 limitToleranceDeg와 별도로 적용한다.
//     단 클램프 제안 목표는 변환 허용을 빼고 엄격 한계+limitToleranceDeg로 당긴다
//     (제안은 오일러로 재적용되므로 오일러 기준 깨끗해야 한다).
//  2) 순환/깊이/proxy 예외: 래퍼 깊이 1 제한 + 순환 탐지 + 모든 공개 진입점 예외를
//     fail-closed 리포트/null로 변환한다(예외 전파 없음).
//  3) clampPose: ok/policyOk는 원본 정책 통과, suggestion*는 제안 존재/제안 재검증 결과로
//     분리한다. 제안이 있다고 정책 통과가 아니다.
// 짐벌락 주의: 쿼터니언 y=±90도에서는 오일러 표현이 유일하지 않아 z=0으로 접는다.
// 이때 x에는 x±z가 합쳐지므로, 원래 오일러 각 축이 한계 안이어도 추출 x가 한계를
// 넘을 수 있다(어깨 y=±90 코너). 이는 변환 오차가 아니라 표현 모호성이며
// quaternionToleranceDeg로 덮지 않는다. 해당 자세는 오일러 입력으로 판정할 것.

export const MODULE_ID = 'rom_motion_guard_v1';
export const VERSION = '1.1.1';

// 경계 오차 정책 상수(오일러/쿼터니언 분리).
export const EULER_CONVERSION_TOLERANCE_DEG = 0;
export const DEFAULT_QUATERNION_TOLERANCE_DEG = 0.01;
export const MAX_QUATERNION_TOLERANCE_DEG = 1;
export const QUATERNION_NORM_TOLERANCE = 1e-3;
export const QUATERNION_OUTPUT_DECIMALS = 9;
// 손상 입력 상한.
export const MAX_ROTATION_WRAPPER_DEPTH = 1;
export const MAX_OBJECT_KEYS = 64;

const AXES = Object.freeze(['x', 'y', 'z']);

// 축 의미(양수 방향): x=굴곡(flexion, 발목은 배측굴곡), y=축회전, z=외전/측굴.
// 좌우 관절은 한계 크기가 동일하고, 대칭 판정에서 y/z 부호가 거울 반전된다(기본 mirror 모드).
const BASE_LIMITS = Object.freeze({
  neck:     Object.freeze({ x: Object.freeze([-50, 60]),   y: Object.freeze([-80, 80]),  z: Object.freeze([-45, 45]) }),
  spine:    Object.freeze({ x: Object.freeze([-30, 60]),   y: Object.freeze([-45, 45]),  z: Object.freeze([-35, 35]) }),
  shoulder: Object.freeze({ x: Object.freeze([-60, 180]),  y: Object.freeze([-90, 90]),  z: Object.freeze([-50, 180]) }),
  elbow:    Object.freeze({ x: Object.freeze([-5, 150]),   y: Object.freeze([-10, 10]),  z: Object.freeze([-10, 10]) }),
  wrist:    Object.freeze({ x: Object.freeze([-70, 80]),   y: Object.freeze([-20, 20]),  z: Object.freeze([-20, 35]) }),
  hip:      Object.freeze({ x: Object.freeze([-30, 120]),  y: Object.freeze([-45, 45]),  z: Object.freeze([-45, 45]) }),
  knee:     Object.freeze({ x: Object.freeze([-5, 135]),    y: Object.freeze([-10, 10]),  z: Object.freeze([-10, 10]) }),
  ankle:    Object.freeze({ x: Object.freeze([-50, 20]),   y: Object.freeze([-15, 15]),  z: Object.freeze([-25, 25]) }),
});

const CENTER_JOINTS = Object.freeze(['neck', 'spine']);
const PAIRED_JOINTS = Object.freeze(['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle']);

export const JOINT_KEYS = Object.freeze([
  'neck', 'spine',
  ...PAIRED_JOINTS.flatMap((j) => [`${j}_left`, `${j}_right`]),
]);

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

export const JOINT_LIMITS = deepFreeze(Object.fromEntries(JOINT_KEYS.map((key) => {
  const base = CENTER_JOINTS.includes(key) ? key : key.replace(/_(left|right)$/, '');
  const side = key.endsWith('_left') ? 'left' : key.endsWith('_right') ? 'right' : 'center';
  const lim = BASE_LIMITS[base];
  return [key, {
    joint: base, side,
    x: { minDeg: lim.x[0], maxDeg: lim.x[1] },
    y: { minDeg: lim.y[0], maxDeg: lim.y[1] },
    z: { minDeg: lim.z[0], maxDeg: lim.z[1] },
  }];
})));

export const BLOCK_META = deepFreeze({
  id: MODULE_ID,
  version: VERSION,
  kind: 'pure-logic',
  deterministic: true,
  random: false,
  mutatesInput: false,
  units: 'degrees',
  eulerOrder: 'XYZ',
  joints: [...JOINT_KEYS],
  pairedJoints: [...PAIRED_JOINTS],
  centerJoints: [...CENTER_JOINTS],
  failClosed: true,
  boundaryPolicy: {
    eulerConversionToleranceDeg: EULER_CONVERSION_TOLERANCE_DEG,
    defaultQuaternionToleranceDeg: DEFAULT_QUATERNION_TOLERANCE_DEG,
    quaternionNormTolerance: QUATERNION_NORM_TOLERANCE,
    clampTarget: 'strict-limits-plus-limit-tolerance',
    suggestionSeparateFromPolicy: true,
  },
  inputLimits: {
    maxRotationWrapperDepth: MAX_ROTATION_WRAPPER_DEPTH,
    maxObjectKeys: MAX_OBJECT_KEYS,
  },
});

export function getManifest() {
  return deepFreeze({
    id: MODULE_ID,
    version: VERSION,
    schemaVersion: 2,
    kind: 'pure-logic',
    files: [
      'medieval-guild/src/rpg/rom_motion_guard_v1.mjs',
      'medieval-guild/qa/test_rom_motion_guard_v1.mjs',
    ],
    exports: [
      'MODULE_ID', 'VERSION', 'BLOCK_META', 'JOINT_KEYS', 'JOINT_LIMITS',
      'getManifest', 'getJointLimits', 'severityForExcess',
      'eulerToQuaternion', 'quaternionToEuler',
      'validatePose', 'clampPose', 'checkSymmetry', 'isRomReport', 'isClampSuggestion',
      'EULER_CONVERSION_TOLERANCE_DEG', 'DEFAULT_QUATERNION_TOLERANCE_DEG',
      'MAX_QUATERNION_TOLERANCE_DEG', 'QUATERNION_NORM_TOLERANCE',
      'QUATERNION_OUTPUT_DECIMALS', 'MAX_ROTATION_WRAPPER_DEPTH', 'MAX_OBJECT_KEYS',
    ],
    joints: [...JOINT_KEYS],
    eulerOrder: 'XYZ',
    units: 'degrees',
    boundaryPolicy: { ...BLOCK_META.boundaryPolicy },
    inputLimits: { ...BLOCK_META.inputLimits },
  });
}

export function getJointLimits(jointKey) {
  try {
    if (typeof jointKey !== 'string') return null;
    return Object.prototype.hasOwnProperty.call(JOINT_LIMITS, jointKey) ? JOINT_LIMITS[jointKey] : null;
  } catch { return null; }
}

// ---------- 손상 입력 검사: descriptor만 읽고 getter는 절대 호출하지 않는다 ----------

function err(errors, code, path) { errors.push({ code, path }); }

// plain object(프로토타입 Object.prototype 또는 null)의 own enumerable data property만 Map으로 반환.
// accessor/비열거/심볼/미지 키/위조 상태 키(ok, pass 등)는 전부 오류. 실패 시 null.
function inspectObject(value, allowedKeys, path, errors) {
  // proxy trap/revoked 등 어떤 예외도 여기서 fail-closed로 흡수한다.
  // descriptor를 한 번만 읽어 Map 스냅샷으로 고정한다(읽을 때마다 바뀌는 proxy 차단).
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      err(errors, 'NOT_PLAIN_OBJECT', path); return null;
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      err(errors, 'NOT_PLAIN_OBJECT', path); return null;
    }
    const keys = Reflect.ownKeys(value);
    if (keys.length > MAX_OBJECT_KEYS) { err(errors, 'TOO_MANY_KEYS', path); return null; }
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const out = new Map();
    let bad = false;
    for (const key of keys.slice().sort((a, b) => String(a).localeCompare(String(b)))) {
      if (typeof key === 'symbol') { err(errors, 'SYMBOL_KEY', path); bad = true; continue; }
      const desc = descriptors[key];
      if (!desc || !('value' in desc)) { err(errors, 'GETTER_NOT_ALLOWED', `${path}.${key}`); bad = true; continue; }
      if (!desc.enumerable) { err(errors, 'NON_ENUMERABLE_KEY', `${path}.${key}`); bad = true; continue; }
      if (allowedKeys !== null && !allowedKeys.has(key)) { err(errors, 'UNKNOWN_KEY', `${path}.${key}`); bad = true; continue; }
      out.set(key, desc.value);
    }
    return bad ? null : out;
  } catch { err(errors, 'UNREADABLE_INPUT', path); return null; }
}

// 고정 길이 배열: sparse/ accessor / 추가 프로퍼티 거부. 값 배열 또는 null.
function inspectArray(value, length, path, errors) {
  try {
    if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) {
      err(errors, 'NOT_ARRAY', path); return null;
    }
    // 키 수 상한을 descriptor 일괄 조회보다 먼저 검사한다(추가 프로퍼티 폭탄의
    // descriptor 객체 대량 생성/RangeError 방지).
    const keys = Reflect.ownKeys(value);
    if (keys.length > MAX_OBJECT_KEYS) { err(errors, 'TOO_MANY_KEYS', path); return null; }
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const lenDesc = descriptors.length;
    if (!lenDesc || !('value' in lenDesc) || lenDesc.value !== length) {
      err(errors, 'BAD_ARRAY_LENGTH', path); return null;
    }
    let bad = false;
    for (const key of keys) {
      if (key === 'length') continue;
      if (typeof key === 'symbol' || !/^(0|[1-9]\d*)$/.test(key) || Number(key) >= length) {
        err(errors, 'UNKNOWN_KEY', `${path}.${String(key)}`); bad = true;
      }
    }
    const out = [];
    for (let i = 0; i < length; i += 1) {
      const desc = descriptors[String(i)];
      if (!desc) { err(errors, 'SPARSE_ARRAY', `${path}[${i}]`); bad = true; out.push(undefined); continue; }
      if (!('value' in desc)) { err(errors, 'GETTER_NOT_ALLOWED', `${path}[${i}]`); bad = true; out.push(undefined); continue; }
      if (!desc.enumerable) { err(errors, 'NON_ENUMERABLE_KEY', `${path}[${i}]`); bad = true; out.push(undefined); continue; }
      out.push(desc.value);
    }
    return bad ? null : out;
  } catch { err(errors, 'UNREADABLE_INPUT', path); return null; }
}

function finiteNumber(value, path, errors, maxAbs) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    err(errors, 'NOT_FINITE_NUMBER', path); return null;
  }
  if (Math.abs(value) > maxAbs) { err(errors, 'VALUE_OUT_OF_RANGE', path); return null; }
  return value === 0 ? 0 : value; // -0 정규화
}

function round6(n) {
  const r = Math.round(n * 1e6) / 1e6;
  return r === 0 ? 0 : r;
}

// ---------- 회전 파싱/변환 ----------

// 오일러 {x,y,z}|[x,y,z] 또는 쿼터니언 {x,y,z,w}|[x,y,z,w] 또는 {euler:..}|{quaternion:..}
// 반환: { eulerDeg:{x,y,z}, source } 또는 null(오류 누적).
function parseRotation(value, path, errors, depth = 0, seen = new Set()) {
  // 순환 참조와 래퍼 중첩 깊이를 재귀 전에 차단한다(스택 오버플로 없음).
  if (value !== null && typeof value === 'object') {
    if (seen.has(value)) { err(errors, 'CIRCULAR_INPUT', path); return null; }
    seen.add(value);
  }
  let isArr;
  try { isArr = Array.isArray(value); } catch { err(errors, 'UNREADABLE_INPUT', path); return null; }
  if (isArr) {
    // 길이는 descriptor로만 확인한다(value.length 직접 접근은 getter성 프록시를 탈 수 있어 회피).
    let len = null;
    try {
      const d = Object.getOwnPropertyDescriptor(value, 'length');
      if (d && 'value' in d) len = d.value;
    } catch { err(errors, 'UNREADABLE_INPUT', path); return null; }
    if (len === 3) {
      const a = inspectArray(value, 3, path, errors);
      if (!a) return null;
      return eulerFromParts(a[0], a[1], a[2], path, errors);
    }
    if (len === 4) {
      const a = inspectArray(value, 4, path, errors);
      if (!a) return null;
      return quatFromParts(a[0], a[1], a[2], a[3], path, errors);
    }
    err(errors, 'BAD_ARRAY_LENGTH', path); return null;
  }
  const map = inspectObject(value, new Set(['x', 'y', 'z', 'w', 'euler', 'quaternion']), path, errors);
  if (!map) return null;
  if (map.has('euler') || map.has('quaternion')) {
    if (map.size !== 1) { err(errors, 'AMBIGUOUS_ROTATION', path); return null; }
    if (depth >= MAX_ROTATION_WRAPPER_DEPTH) { err(errors, 'MAX_DEPTH_EXCEEDED', path); return null; }
    const kind = map.has('euler') ? 'euler' : 'quaternion';
    const parsed = parseRotation(map.get(kind), `${path}.${kind}`, errors, depth + 1, seen);
    if (!parsed) return null;
    if (parsed.source !== kind) { err(errors, 'AMBIGUOUS_ROTATION', path); return null; }
    return parsed;
  }
  if (map.has('w')) {
    if (map.size !== 4) { err(errors, 'MISSING_COMPONENT', path); return null; }
    return quatFromParts(map.get('x'), map.get('y'), map.get('z'), map.get('w'), path, errors);
  }
  if (map.size !== 3) { err(errors, 'MISSING_COMPONENT', path); return null; }
  return eulerFromParts(map.get('x'), map.get('y'), map.get('z'), path, errors);
}

function eulerFromParts(x, y, z, path, errors) {
  const ex = finiteNumber(x, `${path}.x`, errors, 720);
  const ey = finiteNumber(y, `${path}.y`, errors, 720);
  const ez = finiteNumber(z, `${path}.z`, errors, 720);
  if (ex === null || ey === null || ez === null) return null;
  return { eulerDeg: { x: ex, y: ey, z: ez }, source: 'euler' };
}

function quatFromParts(x, y, z, w, path, errors) {
  const qx = finiteNumber(x, `${path}.x`, errors, 1.001);
  const qy = finiteNumber(y, `${path}.y`, errors, 1.001);
  const qz = finiteNumber(z, `${path}.z`, errors, 1.001);
  const qw = finiteNumber(w, `${path}.w`, errors, 1.001);
  if (qx === null || qy === null || qz === null || qw === null) return null;
  const norm = Math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw);
  if (!Number.isFinite(norm) || Math.abs(norm - 1) > QUATERNION_NORM_TOLERANCE) {
    err(errors, 'NON_UNIT_QUATERNION', path); return null;
  }
  const eulerDeg = quatToEulerDeg(qx / norm, qy / norm, qz / norm, qw / norm);
  return { eulerDeg, source: 'quaternion' };
}

const DEG = 180 / Math.PI;
const RAD = Math.PI / 180;

function quatToEulerDeg(x, y, z, w) {
  const r02 = 2 * (x * z + w * y);
  const sy = Math.max(-1, Math.min(1, r02));
  const ey = Math.asin(sy);
  let ex; let ez;
  if (Math.abs(sy) < 1 - 1e-9) {
    ex = Math.atan2(-2 * (y * z - w * x), 1 - 2 * (x * x + y * y));
    ez = Math.atan2(-2 * (x * y - w * z), 1 - 2 * (y * y + z * z));
  } else {
    // 짐벌락: z=0으로 고정해 결정론 유지.
    ez = 0;
    const r10 = 2 * (x * y + w * z);
    const r11 = 1 - 2 * (x * x + z * z);
    ex = sy > 0 ? Math.atan2(r10, r11) : -Math.atan2(r10, r11);
  }
  // 쿼터니언 추출 경계 정책: -180도는 +180도로 정규화한다(같은 회전의 부호 모호성 제거).
  // 오일러 직접 입력의 -180도는 정규화하지 않고 입력 그대로 판정한다(소스별 정책 분리).
  const canon = (deg) => (deg === -180 ? 180 : deg);
  return { x: canon(round6(ex * DEG)), y: round6(ey * DEG), z: canon(round6(ez * DEG)) };
}

function round9(n) {
  const r = Math.round(n * 1e9) / 1e9;
  return r === 0 ? 0 : r;
}

export function eulerToQuaternion(euler) {
  try {
    const errors = [];
    const parsed = parseRotation(euler, 'euler', errors);
    if (!parsed || parsed.source !== 'euler') return null;
    const hx = (parsed.eulerDeg.x * RAD) / 2;
    const hy = (parsed.eulerDeg.y * RAD) / 2;
    const hz = (parsed.eulerDeg.z * RAD) / 2;
    const sx = Math.sin(hx); const cx = Math.cos(hx);
    const sy = Math.sin(hy); const cy = Math.cos(hy);
    const sz = Math.sin(hz); const cz = Math.cos(hz);
    // q = qx * qy * qz. 출력 9자리: 경계각 왕복 오차를 변환 허용(기본 0.01도)보다
    // 훨씬 작게 유지한다(6자리에서는 135도 경계가 0.000066도 초과로 오판됐음).
    return deepFreeze({
      x: round9(sx * cy * cz + cx * sy * sz),
      y: round9(cx * sy * cz - sx * cy * sz),
      z: round9(cx * cy * sz + sx * sy * cz),
      w: round9(cx * cy * cz - sx * sy * sz),
    });
  } catch { return null; }
}

export function quaternionToEuler(quaternion) {
  try {
    const errors = [];
    const parsed = parseRotation(quaternion, 'quaternion', errors);
    if (!parsed || parsed.source !== 'quaternion') return null;
    return deepFreeze({ ...parsed.eulerDeg });
  } catch { return null; }
}

// ---------- 심각도 ----------

export function severityForExcess(excessDeg) {
  if (typeof excessDeg !== 'number' || !Number.isFinite(excessDeg) || excessDeg < 0) return null;
  if (excessDeg === 0) return deepFreeze({ label: 'none', level: 0 });
  if (excessDeg <= 5) return deepFreeze({ label: 'minor', level: 1 });
  if (excessDeg <= 15) return deepFreeze({ label: 'moderate', level: 2 });
  if (excessDeg <= 30) return deepFreeze({ label: 'major', level: 3 });
  return deepFreeze({ label: 'critical', level: 4 });
}

// ---------- 옵션 ----------

const OPTION_KEYS = new Set([
  'limitToleranceDeg', 'quaternionToleranceDeg', 'symmetryToleranceDeg', 'symmetryMode',
  'requireComplete', 'requireSymmetry', 'maxViolations',
]);

function parseOptions(options, errors) {
  const out = {
    limitToleranceDeg: 0, quaternionToleranceDeg: DEFAULT_QUATERNION_TOLERANCE_DEG,
    symmetryToleranceDeg: 5, symmetryMode: 'mirror',
    requireComplete: false, requireSymmetry: false, maxViolations: 42,
  };
  if (options === undefined) return out;
  const map = inspectObject(options, OPTION_KEYS, 'options', errors);
  if (!map) return null;
  for (const key of ['limitToleranceDeg', 'quaternionToleranceDeg', 'symmetryToleranceDeg']) {
    if (!map.has(key)) continue;
    // 변환 오차 허용은 상한 1도로 캡한다(한계 자체를 넓히는 용도 금지).
    const cap = key === 'quaternionToleranceDeg' ? MAX_QUATERNION_TOLERANCE_DEG : 45;
    const v = finiteNumber(map.get(key), `options.${key}`, errors, cap);
    if (v === null || v < 0) { if (v !== null) err(errors, 'VALUE_OUT_OF_RANGE', `options.${key}`); return null; }
    out[key] = v;
  }
  if (map.has('symmetryMode')) {
    const v = map.get('symmetryMode');
    if (v !== 'mirror' && v !== 'same') { err(errors, 'BAD_OPTION_VALUE', 'options.symmetryMode'); return null; }
    out.symmetryMode = v;
  }
  for (const key of ['requireComplete', 'requireSymmetry']) {
    if (!map.has(key)) continue;
    const v = map.get(key);
    if (typeof v !== 'boolean') { err(errors, 'BAD_OPTION_VALUE', `options.${key}`); return null; }
    out[key] = v;
  }
  if (map.has('maxViolations')) {
    const v = map.get('maxViolations');
    // 닷 반례: 정수 필드는 safe integer만. 1.5 / MAX_SAFE_INTEGER+1 / NaN 전부 거부.
    if (!Number.isSafeInteger(v) || v < 1 || v > 42) {
      err(errors, 'NOT_SAFE_INTEGER', 'options.maxViolations'); return null;
    }
    out.maxViolations = v;
  }
  return out;
}

// ---------- 본체 ----------

const REPORTS = new WeakSet();
const CLAMPS = new WeakSet();
export function isRomReport(value) {
  try { return value !== null && typeof value === 'object' && REPORTS.has(value); } catch { return false; }
}
export function isClampSuggestion(value) {
  try { return value !== null && typeof value === 'object' && CLAMPS.has(value); } catch { return false; }
}

function failReport(errors) {
  const report = deepFreeze({
    moduleId: MODULE_ID, version: VERSION,
    ok: false, policyOk: false, valid: false, inputValid: false,
    suggestionAvailable: false,
    withinLimits: false, complete: false, symmetric: false,
    errors, joints: {}, violations: [], violationsTruncated: false,
    clampedPose: null, symmetry: [], missingJoints: [...JOINT_KEYS],
    summary: {
      jointCount: 0, missingCount: JOINT_KEYS.length, violationCount: 0,
      maxExcessDeg: 0, worstSeverity: 'none', worstSeverityLevel: 0,
    },
  });
  REPORTS.add(report);
  return report;
}

export function validatePose(pose, options) {
  try {
    const errors = [];
    const opts = parseOptions(options, errors);
    if (!opts) return failReport(errors);
    return validatePoseWithOptions(pose, opts);
  } catch {
    return failReport([{ code: 'UNREADABLE_INPUT', path: 'input' }]);
  }
}

function validatePoseWithOptions(pose, opts) {
  const errors = [];

  const poseMap = inspectObject(pose, new Set(JOINT_KEYS), 'pose', errors);
  if (!poseMap) return failReport(errors);
  if (poseMap.size === 0) { err(errors, 'EMPTY_POSE', 'pose'); return failReport(errors); }

  // 정규 순서로 파싱(입력 키 순서와 무관한 결정론).
  const parsed = new Map();
  for (const key of JOINT_KEYS) {
    if (!poseMap.has(key)) continue;
    const rot = parseRotation(poseMap.get(key), `pose.${key}`, errors);
    if (rot) parsed.set(key, rot);
  }
  if (errors.length > 0) return failReport(errors);

  const joints = {};
  const clampedPose = {};
  const violations = [];
  let maxExcess = 0;
  for (const key of JOINT_KEYS) {
    if (!parsed.has(key)) continue;
    const { eulerDeg, source } = parsed.get(key);
    const limits = JOINT_LIMITS[key];
    const clamped = {};
    let jointMaxExcess = 0;
    let jointMaxStrictExcess = 0;
    // 판정 허용: 오일러=limitTolerance만, 쿼터니언=limitTolerance+변환 오차 허용.
    const conversionToleranceDeg = source === 'quaternion'
      ? opts.quaternionToleranceDeg : EULER_CONVERSION_TOLERANCE_DEG;
    const appliedToleranceDeg = round6(opts.limitToleranceDeg + conversionToleranceDeg);
    for (const axis of AXES) {
      const value = eulerDeg[axis];
      const { minDeg, maxDeg } = limits[axis];
      // 제안 목표 경계: 변환 허용 제외(엄격 한계+limitTolerance). 제안은 오일러로
      // 재적용되므로 변환 허용 안에 있던 값도 이 경계까지 당겨 깨끗하게 만든다.
      const targetLo = minDeg - opts.limitToleranceDeg;
      const targetHi = maxDeg + opts.limitToleranceDeg;
      const clampedDeg = Math.max(targetLo, Math.min(targetHi, value));
      clamped[axis] = round6(clampedDeg);
      const strictExcess = round6(Math.max(0, value - maxDeg, minDeg - value));
      jointMaxStrictExcess = Math.max(jointMaxStrictExcess, strictExcess);
      // 정책 초과량: 판정 경계(엄격+적용 허용) 밖으로 나간 양만 위반이다.
      const excess = round6(Math.max(
        0, value - (maxDeg + appliedToleranceDeg), (minDeg - appliedToleranceDeg) - value,
      ));
      if (excess > 0) {
        const sev = severityForExcess(excess);
        violations.push({
          joint: key, axis, source, valueDeg: round6(value), minDeg, maxDeg,
          excessDeg: excess, strictExcessDeg: strictExcess,
          appliedToleranceDeg, clampedDeg: round6(clampedDeg),
          severity: sev.label, severityLevel: sev.level,
        });
        jointMaxExcess = Math.max(jointMaxExcess, excess);
      }
    }
    maxExcess = Math.max(maxExcess, jointMaxExcess);
    const sev = severityForExcess(jointMaxExcess);
    joints[key] = {
      eulerDeg: { x: round6(eulerDeg.x), y: round6(eulerDeg.y), z: round6(eulerDeg.z) },
      source, withinLimits: jointMaxExcess === 0,
      strictWithinLimits: jointMaxStrictExcess === 0,
      appliedToleranceDeg, conversionToleranceDeg: round6(conversionToleranceDeg),
      maxExcessDeg: jointMaxExcess, maxStrictExcessDeg: jointMaxStrictExcess,
      severity: sev.label, severityLevel: sev.level,
    };
    clampedPose[key] = clamped;
  }

  // 좌우 대칭: mirror면 x 동일, y/z 부호 반전이 기대값. same이면 전 축 동일.
  const symmetry = [];
  let allSymmetric = true;
  let anyPair = false;
  for (const base of PAIRED_JOINTS) {
    const left = parsed.get(`${base}_left`);
    const right = parsed.get(`${base}_right`);
    if (!left && !right) continue;
    if (!left || !right) {
      symmetry.push({ pair: base, present: left ? 'left' : 'right', symmetric: false, maxDeltaDeg: null, axisDeltasDeg: null });
      allSymmetric = false;
      continue;
    }
    anyPair = true;
    const mirror = opts.symmetryMode === 'mirror';
    const deltas = {
      x: round6(Math.abs(left.eulerDeg.x - right.eulerDeg.x)),
      y: round6(Math.abs(left.eulerDeg.y - (mirror ? -right.eulerDeg.y : right.eulerDeg.y))),
      z: round6(Math.abs(left.eulerDeg.z - (mirror ? -right.eulerDeg.z : right.eulerDeg.z))),
    };
    const maxDelta = Math.max(deltas.x, deltas.y, deltas.z);
    const symmetric = maxDelta <= opts.symmetryToleranceDeg;
    if (!symmetric) allSymmetric = false;
    symmetry.push({ pair: base, present: 'both', symmetric, maxDeltaDeg: maxDelta, axisDeltasDeg: deltas });
  }
  const symmetric = anyPair && allSymmetric;

  const missingJoints = JOINT_KEYS.filter((k) => !parsed.has(k));
  const complete = missingJoints.length === 0;
  const withinLimits = violations.length === 0;
  const worst = severityForExcess(maxExcess);
  const truncated = violations.length > opts.maxViolations;

  const policyOk = withinLimits && (!opts.requireComplete || complete) && (!opts.requireSymmetry || symmetric);
  const report = deepFreeze({
    moduleId: MODULE_ID, version: VERSION,
    // ok/policyOk = 원본 정책 통과. clampedPose는 제안일 뿐 통과 증거가 아니다.
    ok: policyOk, policyOk,
    valid: true, inputValid: true, suggestionAvailable: true,
    withinLimits, complete, symmetric,
    errors: [],
    joints,
    violations: truncated ? violations.slice(0, opts.maxViolations) : violations,
    violationsTruncated: truncated,
    clampedPose, symmetry, missingJoints,
    summary: {
      jointCount: parsed.size,
      missingCount: missingJoints.length,
      violationCount: violations.length,
      maxExcessDeg: maxExcess,
      worstSeverity: worst.label,
      worstSeverityLevel: worst.level,
    },
  });
  REPORTS.add(report);
  return report;
}

// 클램프 제안과 정책 통과를 분리 반환한다.
//  - ok/policyOk: 원본 포즈의 정책 통과(withinLimits + requireComplete/requireSymmetry).
//  - suggestionAvailable/suggestion*: 제안 존재 여부와, 제안을 같은 옵션으로 재검증한 결과.
// 제안이 생성됐다고 ok가 되지 않으며, 원본이 통과해도 제안 재검증 결과는 별도로 본다.
// 손상 입력이면 전부 false, clampedPose/suggestion=null (fail-closed).
export function clampPose(pose, options) {
  let report;
  let suggestionReport = null;
  let strictSuggestionReport = null;
  try {
    const errors = [];
    const opts = parseOptions(options, errors);
    if (!opts) {
      report = failReport(errors);
    } else {
      report = validatePoseWithOptions(pose, opts);
      if (report.valid && report.clampedPose !== null) {
        // 옵션 객체를 다시 읽지 않고 파싱된 스냅샷으로 재검증한다(proxy 변동 차단).
        suggestionReport = validatePoseWithOptions(report.clampedPose, opts);
        strictSuggestionReport = validatePoseWithOptions(report.clampedPose, {
          ...opts, limitToleranceDeg: 0, quaternionToleranceDeg: 0,
        });
      }
    }
  } catch {
    report = failReport([{ code: 'UNREADABLE_INPUT', path: 'input' }]);
    suggestionReport = null;
    strictSuggestionReport = null;
  }
  const suggestionAvailable = suggestionReport !== null;
  const out = deepFreeze({
    moduleId: MODULE_ID, version: VERSION,
    ok: report.policyOk,
    policyOk: report.policyOk,
    valid: report.valid,
    inputValid: report.valid,
    withinLimits: report.withinLimits,
    complete: report.complete,
    symmetric: report.symmetric,
    suggestionAvailable,
    suggestionWithinLimits: suggestionAvailable ? suggestionReport.withinLimits : false,
    suggestionStrictWithinLimits: suggestionAvailable ? strictSuggestionReport.withinLimits : false,
    suggestionComplete: suggestionAvailable ? suggestionReport.complete : false,
    suggestionSymmetric: suggestionAvailable ? suggestionReport.symmetric : false,
    suggestionPolicyOk: suggestionAvailable ? suggestionReport.policyOk : false,
    suggestion: suggestionAvailable ? {
      pose: report.clampedPose,
      withinLimits: suggestionReport.withinLimits,
      strictWithinLimits: strictSuggestionReport.withinLimits,
      complete: suggestionReport.complete,
      symmetric: suggestionReport.symmetric,
      policyOk: suggestionReport.policyOk,
    } : null,
    clampedPose: report.clampedPose,
    violations: report.violations,
    violationsTruncated: report.violationsTruncated,
    errors: report.errors,
  });
  CLAMPS.add(out);
  return out;
}

export function checkSymmetry(pose, options) {
  try {
    const report = validatePose(pose, options);
    const policyOk = report.valid && report.symmetric;
    return deepFreeze({
      moduleId: MODULE_ID, version: VERSION,
      ok: policyOk, policyOk,
      valid: report.valid, inputValid: report.valid,
      symmetric: report.symmetric,
      symmetry: report.symmetry,
      errors: report.errors,
    });
  } catch {
    return deepFreeze({
      moduleId: MODULE_ID, version: VERSION,
      ok: false, policyOk: false, valid: false, inputValid: false,
      symmetric: false, symmetry: [],
      errors: [{ code: 'UNREADABLE_INPUT', path: 'input' }],
    });
  }
}
