// rom_motion_guard_v1 — 관절 가동범위(ROM) 가드. 순수 로직/메타데이터 전용.
// 렌더 실행 없음, 입력 변형 없음, 난수/시계 사용 없음, 결정론적.
// 단위: 도(degree). 오일러 순서: XYZ (q = qx * qy * qz). 한계표는 게임용 가드값이며 의학 기준이 아님.

export const MODULE_ID = 'rom_motion_guard_v1';
export const VERSION = '1.0.0';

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
});

export function getManifest() {
  return deepFreeze({
    id: MODULE_ID,
    version: VERSION,
    schemaVersion: 1,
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
    ],
    joints: [...JOINT_KEYS],
    eulerOrder: 'XYZ',
    units: 'degrees',
  });
}

export function getJointLimits(jointKey) {
  if (typeof jointKey !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(JOINT_LIMITS, jointKey) ? JOINT_LIMITS[jointKey] : null;
}

// ---------- 손상 입력 검사: descriptor만 읽고 getter는 절대 호출하지 않는다 ----------

function err(errors, code, path) { errors.push({ code, path }); }

// plain object(프로토타입 Object.prototype 또는 null)의 own enumerable data property만 Map으로 반환.
// accessor/비열거/심볼/미지 키/위조 상태 키(ok, pass 등)는 전부 오류. 실패 시 null.
function inspectObject(value, allowedKeys, path, errors) {
  let proto;
  try { proto = Object.getPrototypeOf(value); } catch { err(errors, 'UNREADABLE_INPUT', path); return null; }
  if (value === null || typeof value !== 'object' || Array.isArray(value) ||
      (proto !== Object.prototype && proto !== null)) {
    err(errors, 'NOT_PLAIN_OBJECT', path); return null;
  }
  let keys, descriptors;
  try {
    keys = Reflect.ownKeys(value);
    descriptors = Object.getOwnPropertyDescriptors(value);
  } catch { err(errors, 'UNREADABLE_INPUT', path); return null; }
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
}

// 고정 길이 배열: sparse/ accessor / 추가 프로퍼티 거부. 값 배열 또는 null.
function inspectArray(value, length, path, errors) {
  let proto, descriptors;
  try {
    proto = Object.getPrototypeOf(value);
    descriptors = Object.getOwnPropertyDescriptors(value);
  } catch { err(errors, 'UNREADABLE_INPUT', path); return null; }
  if (!Array.isArray(value) || proto !== Array.prototype) {
    err(errors, 'NOT_ARRAY', path); return null;
  }
  const lenDesc = descriptors.length;
  if (!lenDesc || !('value' in lenDesc) || lenDesc.value !== length) {
    err(errors, 'BAD_ARRAY_LENGTH', path); return null;
  }
  let bad = false;
  for (const key of Reflect.ownKeys(value)) {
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
function parseRotation(value, path, errors) {
  if (Array.isArray(value)) {
    // 길이는 descriptor로만 확인한다(value.length 직접 접근은 getter성 프록시를 탈 수 있어 회피).
    let len = null;
    try {
      const d = Object.getOwnPropertyDescriptor(value, 'length');
      if (d && 'value' in d) len = d.value;
    } catch { /* 아래에서 오류 처리 */ }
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
    const kind = map.has('euler') ? 'euler' : 'quaternion';
    const inner = map.get(kind);
    const parsed = parseRotation(inner, `${path}.${kind}`, errors);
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
  if (!Number.isFinite(norm) || Math.abs(norm - 1) > 1e-3) {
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
  return { x: round6(ex * DEG), y: round6(ey * DEG), z: round6(ez * DEG) };
}

export function eulerToQuaternion(euler) {
  const errors = [];
  const parsed = parseRotation(euler, 'euler', errors);
  if (!parsed || parsed.source !== 'euler') return null;
  const hx = (parsed.eulerDeg.x * RAD) / 2;
  const hy = (parsed.eulerDeg.y * RAD) / 2;
  const hz = (parsed.eulerDeg.z * RAD) / 2;
  const sx = Math.sin(hx); const cx = Math.cos(hx);
  const sy = Math.sin(hy); const cy = Math.cos(hy);
  const sz = Math.sin(hz); const cz = Math.cos(hz);
  // q = qx * qy * qz
  return deepFreeze({
    x: round6(sx * cy * cz + cx * sy * sz),
    y: round6(cx * sy * cz - sx * cy * sz),
    z: round6(cx * cy * sz + sx * sy * cz),
    w: round6(cx * cy * cz - sx * sy * sz),
  });
}

export function quaternionToEuler(quaternion) {
  const errors = [];
  const parsed = parseRotation(quaternion, 'quaternion', errors);
  if (!parsed || parsed.source !== 'quaternion') return null;
  return deepFreeze({ ...parsed.eulerDeg });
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
  'limitToleranceDeg', 'symmetryToleranceDeg', 'symmetryMode',
  'requireComplete', 'requireSymmetry', 'maxViolations',
]);

function parseOptions(options, errors) {
  const out = {
    limitToleranceDeg: 0, symmetryToleranceDeg: 5, symmetryMode: 'mirror',
    requireComplete: false, requireSymmetry: false, maxViolations: 42,
  };
  if (options === undefined) return out;
  const map = inspectObject(options, OPTION_KEYS, 'options', errors);
  if (!map) return null;
  for (const key of ['limitToleranceDeg', 'symmetryToleranceDeg']) {
    if (!map.has(key)) continue;
    const v = finiteNumber(map.get(key), `options.${key}`, errors, 45);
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
  return value !== null && typeof value === 'object' && REPORTS.has(value);
}
export function isClampSuggestion(value) {
  return value !== null && typeof value === 'object' && CLAMPS.has(value);
}

function failReport(errors) {
  const report = deepFreeze({
    moduleId: MODULE_ID, version: VERSION,
    ok: false, valid: false, withinLimits: false, complete: false, symmetric: false,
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
  const errors = [];
  const opts = parseOptions(options, errors);
  if (!opts) return failReport(errors);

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
    for (const axis of AXES) {
      const value = eulerDeg[axis];
      const { minDeg, maxDeg } = limits[axis];
      const lo = minDeg - opts.limitToleranceDeg;
      const hi = maxDeg + opts.limitToleranceDeg;
      const clampedDeg = Math.max(lo, Math.min(hi, value));
      clamped[axis] = round6(clampedDeg);
      const excess = round6(Math.abs(value - clampedDeg));
      if (excess > 0) {
        const sev = severityForExcess(excess);
        violations.push({
          joint: key, axis, valueDeg: round6(value), minDeg, maxDeg,
          excessDeg: excess, clampedDeg: round6(clampedDeg),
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
      maxExcessDeg: jointMaxExcess, severity: sev.label, severityLevel: sev.level,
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

  const report = deepFreeze({
    moduleId: MODULE_ID, version: VERSION,
    ok: withinLimits && (!opts.requireComplete || complete) && (!opts.requireSymmetry || symmetric),
    valid: true, withinLimits, complete, symmetric,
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

// 클램프 제안만 분리 반환. 손상 입력이면 ok=false, clampedPose=null (fail-closed).
export function clampPose(pose, options) {
  const report = validatePose(pose, options);
  const out = deepFreeze({
    moduleId: MODULE_ID, version: VERSION,
    ok: report.valid,
    withinLimits: report.withinLimits,
    clampedPose: report.clampedPose,
    violations: report.violations,
    violationsTruncated: report.violationsTruncated,
    errors: report.errors,
  });
  CLAMPS.add(out);
  return out;
}

export function checkSymmetry(pose, options) {
  const report = validatePose(pose, options);
  return deepFreeze({
    moduleId: MODULE_ID, version: VERSION,
    ok: report.valid && report.symmetric,
    valid: report.valid,
    symmetric: report.symmetric,
    symmetry: report.symmetry,
    errors: report.errors,
  });
}
