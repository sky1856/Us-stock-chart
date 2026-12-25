// QQQ3 shield_shapes_v49.js — 방패 3D 모양 6종 프리셋 순수 로직/데이터 (신규, 본편 미연결)
// 원형 나무방패·철테 버클러·보병 타워실드·성소 카이트 실드·가시 룬 방패·불멸의 아이기스.
// 소켓은 offhand 고정. 크기/두께/문양/재질/그립을 카탈로그 검증으로 fail-closed 강제한다.
// 숫자는 전부 테스트 가설. DOM/Math.random 없음. 오염 입력은 descriptor 스냅샷으로 거부(getter 미실행).
export const VERIFICATION_LEVELS = Object.freeze(['module-qa', 'main-integration', 'real-device']);
export const SHIELD_SOCKET = 'offhand';
export const SHIELD_COUNT = 6;
export const GRADES = Object.freeze(['common', 'rare', 'epic', 'legendary']);
export const GRADE_LABELS_KO = Object.freeze({ common: '일반', rare: '고급', epic: '희귀', legendary: '전설' });
export const SHIELD_MATERIALS = Object.freeze({
  oak_wood: '참나무', leather: '가죽', iron: '철', steel: '강철',
  brass: '황동', dark_iron: '흑철', mythril: '미스릴', gold: '황금',
});
export const SHIELD_EMBLEMS = Object.freeze({
  iron_boss: '철 보스', central_boss: '중앙 보스', tower_crest: '탑 문장',
  sanctuary_cross: '성소 십자', rune_circle: '룬 원진', aegis_sun: '아이기스 태양',
});
export const SHIELD_GRIPS = Object.freeze({ center_grip: '중앙 손잡이', forearm_strap: '팔뚝 스트랩' });
export const QUALITIES = Object.freeze(['desktop', 'mobile']);
// 수치 가설 상한: 거대수치/변조 입력을 여기서 끊는다.
export const LIMITS = Object.freeze({
  widthM: Object.freeze([0.25, 0.9]), heightM: Object.freeze([0.25, 1.4]),
  thicknessM: Object.freeze([0.01, 0.08]), curvature: Object.freeze([0, 0.3]),
  emblemScale: Object.freeze([0.1, 0.9]), spikeCount: Object.freeze([0, 16]),
  desktopVerts: Object.freeze([200, 20000]), mobileVerts: Object.freeze([100, 20000]),
  scale: Object.freeze([0.8, 1.25]),
});
const GRADE_RANK = { common: 1, rare: 2, epic: 3, legendary: 4 };
const ID = /^[a-z][a-z0-9_]{0,47}$/;
const PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function snap(v, d = 0, seen = new Set()) {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v !== 'object' || d > 9 || seen.has(v)) return undefined;
  seen.add(v);
  const bail = () => { seen.delete(v); return undefined; };
  let out;
  if (Array.isArray(v)) {
    // sparse·추가 프로퍼티·심볼 키 거부: ownKeys는 length + 인덱스만 허용.
    if (Reflect.ownKeys(v).length !== v.length + 1 || Object.keys(v).length !== v.length) return bail();
    out = [];
    for (let i = 0; i < v.length; i++) {
      const ds = Object.getOwnPropertyDescriptor(v, i);
      if (!ds || !('value' in ds)) return bail();
      const x = snap(ds.value, d + 1, seen);
      if (x === undefined) return bail();
      out.push(x);
    }
  } else {
    const p = Object.getPrototypeOf(v);
    if (p !== Object.prototype && p !== null) return bail();
    if (Reflect.ownKeys(v).length !== Object.keys(v).length) return bail();
    out = {};
    for (const k of Object.keys(v)) {
      if (PROTO_KEYS.has(k)) return bail();
      const ds = Object.getOwnPropertyDescriptor(v, k);
      if (!ds || !('value' in ds)) return bail();
      const x = snap(ds.value, d + 1, seen);
      if (x === undefined) return bail();
      out[k] = x;
    }
  }
  seen.delete(v);
  return out;
}
const input = v => { const s = snap(v); return s && typeof s === 'object' && !Array.isArray(s) ? s : null; };
const fail = (reason, extra = {}) => Object.freeze({ ok: false, reason, ...extra });
const inRange = (v, [a, b]) => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b;
const isIntIn = (v, [a, b]) => Number.isSafeInteger(v) && v >= a && v <= b;
const isKo = v => typeof v === 'string' && /[가-힣]/.test(v) && !/\d/.test(v) && v.length <= 40;
const exactKeys = (o, keys) => {
  const ks = Object.keys(o);
  return ks.length === keys.length && keys.every(k => Object.prototype.hasOwnProperty.call(o, k));
};
const deepFreeze = o => {
  if (o && typeof o === 'object') { for (const v of Object.values(o)) deepFreeze(v); Object.freeze(o); }
  return o;
};

const shield = (s) => deepFreeze(s);
export const SHIELD_SHAPES = Object.freeze([
  shield({ id: 'round_wooden', labelKo: '원형 나무방패', order: 1, shape: 'round', grade: 'common', socket: SHIELD_SOCKET,
    widthM: 0.62, heightM: 0.62, thicknessM: 0.035, curvature: 0.08,
    primaryMaterial: 'oak_wood', rimMaterial: 'leather', emblem: 'iron_boss', emblemScale: 0.22,
    grip: 'center_grip', spikeCount: 0, desktopVerts: 2400, mobileVerts: 1200,
    attachOffsetM: { x: 0.04, y: 0.02, z: 0.06 }, attachRotationDeg: { x: 0, y: -8, z: 0 } }),
  shield({ id: 'iron_rim_buckler', labelKo: '철테 버클러', order: 2, shape: 'buckler', grade: 'rare', socket: SHIELD_SOCKET,
    widthM: 0.34, heightM: 0.34, thicknessM: 0.02, curvature: 0.12,
    primaryMaterial: 'iron', rimMaterial: 'iron', emblem: 'central_boss', emblemScale: 0.3,
    grip: 'center_grip', spikeCount: 0, desktopVerts: 1800, mobileVerts: 900,
    attachOffsetM: { x: 0.03, y: 0.01, z: 0.05 }, attachRotationDeg: { x: 0, y: -6, z: 0 } }),
  shield({ id: 'infantry_tower', labelKo: '보병 타워실드', order: 3, shape: 'tower', grade: 'rare', socket: SHIELD_SOCKET,
    widthM: 0.58, heightM: 1.18, thicknessM: 0.045, curvature: 0.05,
    primaryMaterial: 'steel', rimMaterial: 'iron', emblem: 'tower_crest', emblemScale: 0.45,
    grip: 'forearm_strap', spikeCount: 0, desktopVerts: 3600, mobileVerts: 1800,
    attachOffsetM: { x: 0.05, y: -0.08, z: 0.07 }, attachRotationDeg: { x: 2, y: -10, z: 0 } }),
  shield({ id: 'sanctuary_kite', labelKo: '성소 카이트 실드', order: 4, shape: 'kite', grade: 'epic', socket: SHIELD_SOCKET,
    widthM: 0.56, heightM: 0.92, thicknessM: 0.04, curvature: 0.1,
    primaryMaterial: 'steel', rimMaterial: 'brass', emblem: 'sanctuary_cross', emblemScale: 0.5,
    grip: 'forearm_strap', spikeCount: 0, desktopVerts: 4200, mobileVerts: 2100,
    attachOffsetM: { x: 0.05, y: -0.04, z: 0.07 }, attachRotationDeg: { x: 0, y: -10, z: 0 } }),
  shield({ id: 'spiked_rune', labelKo: '가시 룬 방패', order: 5, shape: 'spiked_round', grade: 'epic', socket: SHIELD_SOCKET,
    widthM: 0.66, heightM: 0.78, thicknessM: 0.05, curvature: 0.09,
    primaryMaterial: 'dark_iron', rimMaterial: 'dark_iron', emblem: 'rune_circle', emblemScale: 0.55,
    grip: 'forearm_strap', spikeCount: 8, desktopVerts: 5600, mobileVerts: 2800,
    attachOffsetM: { x: 0.05, y: -0.02, z: 0.08 }, attachRotationDeg: { x: 0, y: -12, z: 0 } }),
  shield({ id: 'immortal_aegis', labelKo: '불멸의 아이기스', order: 6, shape: 'aegis', grade: 'legendary', socket: SHIELD_SOCKET,
    widthM: 0.72, heightM: 1.02, thicknessM: 0.055, curvature: 0.14,
    primaryMaterial: 'mythril', rimMaterial: 'gold', emblem: 'aegis_sun', emblemScale: 0.6,
    grip: 'forearm_strap', spikeCount: 0, desktopVerts: 8400, mobileVerts: 4200,
    attachOffsetM: { x: 0.06, y: -0.05, z: 0.08 }, attachRotationDeg: { x: 0, y: -12, z: 0 } }),
]);
const BY_ID = new Map(SHIELD_SHAPES.map(s => [s.id, s]));
const ENTRY_KEYS = Object.keys(SHIELD_SHAPES[0]);
// 정체성 필드는 정본과 일치해야 한다(라벨/모양/문양/재질/소켓 변조 거부). 수치 튜닝은 범위 안에서만 허용.
const IDENTITY_KEYS = ['id', 'labelKo', 'order', 'shape', 'grade', 'socket',
  'primaryMaterial', 'rimMaterial', 'emblem', 'grip', 'spikeCount'];

// 모양별 종횡비(height/width) 가설: 원형·버클러는 정원에 가깝고, 타워는 길쭉해야 한다.
const ASPECT = {
  round: [0.9, 1.1], buckler: [0.9, 1.1], tower: [1.6, 2.4],
  kite: [1.3, 1.9], spiked_round: [1.0, 1.4], aegis: [1.2, 1.7],
};

function validVec3(v, bound) {
  return v && typeof v === 'object' && !Array.isArray(v) && exactKeys(v, ['x', 'y', 'z'])
    && ['x', 'y', 'z'].every(k => inRange(v[k], [-bound, bound]));
}

export function validateShieldCatalog(raw = SHIELD_SHAPES) {
  const c = snap(raw);
  if (!Array.isArray(c) || c.length !== SHIELD_COUNT) return fail('catalog-shape');
  const ids = new Set(), labels = new Set(), emblems = new Set();
  let prevGradeRank = 0;
  for (let i = 0; i < c.length; i++) {
    const x = c[i], e = SHIELD_SHAPES[i];
    if (!x || typeof x !== 'object' || Array.isArray(x) || !exactKeys(x, ENTRY_KEYS)) return fail('catalog-entry', { index: i });
    for (const k of IDENTITY_KEYS) if (x[k] !== e[k]) return fail('catalog-identity', { index: i, field: k });
    if (!ID.test(x.id) || !isKo(x.labelKo) || x.order !== i + 1) return fail('catalog-entry', { index: i });
    if (ids.has(x.id) || labels.has(x.labelKo) || emblems.has(x.emblem)) return fail('catalog-duplicate', { index: i });
    ids.add(x.id); labels.add(x.labelKo); emblems.add(x.emblem);
    if (x.socket !== SHIELD_SOCKET) return fail('invalid-socket', { index: i });
    if (!GRADES.includes(x.grade) || GRADE_RANK[x.grade] < prevGradeRank) return fail('catalog-grade-order', { index: i });
    prevGradeRank = GRADE_RANK[x.grade];
    if (!Object.prototype.hasOwnProperty.call(SHIELD_MATERIALS, x.primaryMaterial)
      || !Object.prototype.hasOwnProperty.call(SHIELD_MATERIALS, x.rimMaterial)) return fail('invalid-material', { index: i });
    if (!Object.prototype.hasOwnProperty.call(SHIELD_EMBLEMS, x.emblem)) return fail('invalid-emblem', { index: i });
    if (!Object.prototype.hasOwnProperty.call(SHIELD_GRIPS, x.grip)) return fail('invalid-grip', { index: i });
    if (!inRange(x.widthM, LIMITS.widthM) || !inRange(x.heightM, LIMITS.heightM)
      || !inRange(x.thicknessM, LIMITS.thicknessM) || !inRange(x.curvature, LIMITS.curvature)
      || !inRange(x.emblemScale, LIMITS.emblemScale)) return fail('catalog-dimensions', { index: i });
    if (!inRange(x.heightM / x.widthM, ASPECT[x.shape])) return fail('catalog-aspect', { index: i });
    if (!isIntIn(x.spikeCount, LIMITS.spikeCount)) return fail('catalog-spikes', { index: i });
    if (x.shape === 'spiked_round' ? x.spikeCount < 4 : x.spikeCount !== 0) return fail('catalog-spikes', { index: i });
    if (!isIntIn(x.desktopVerts, LIMITS.desktopVerts) || !isIntIn(x.mobileVerts, LIMITS.mobileVerts)) {
      return fail('catalog-verts', { index: i });
    }
    if (x.mobileVerts > x.desktopVerts) return fail('mobile-exceeds-desktop', { index: i });
    if (!validVec3(x.attachOffsetM, 0.5) || !validVec3(x.attachRotationDeg, 180)) return fail('catalog-attach', { index: i });
  }
  // 실루엣 서열 가설: 버클러가 가장 작고 타워실드가 가장 크다.
  const area = s => s.widthM * s.heightM;
  if (area(c[1]) !== Math.min(...c.map(area)) || c[2].heightM !== Math.max(...c.map(s => s.heightM))) {
    return fail('catalog-silhouette-order');
  }
  return Object.freeze({ ok: true, count: SHIELD_COUNT, socket: SHIELD_SOCKET });
}

export function getShieldShape(id) {
  if (typeof id !== 'string' || !ID.test(id)) return null;
  return BY_ID.get(id) || null;
}

export function listShieldShapes() {
  return Object.freeze(SHIELD_SHAPES.map(s => Object.freeze({
    id: s.id, labelKo: s.labelKo, order: s.order, shape: s.shape,
    grade: s.grade, gradeLabelKo: GRADE_LABELS_KO[s.grade], socket: s.socket,
  })));
}

// 렌더러가 소비할 결정적 디스크립터. scale은 크기만 균일 조정하고 버텍스 예산은 바꾸지 않는다.
export function planShieldShape(raw) {
  const a = input(raw);
  if (!a || !exactKeys(a, Object.keys(a).filter(k => ['shieldId', 'quality', 'socket', 'scale'].includes(k)))) {
    return fail('invalid-input');
  }
  const s = getShieldShape(a.shieldId);
  if (!s) return fail('unknown-shield');
  const quality = a.quality === undefined ? 'desktop' : a.quality;
  if (!QUALITIES.includes(quality)) return fail('invalid-quality');
  if (a.socket !== undefined && a.socket !== SHIELD_SOCKET) return fail('invalid-socket');
  const scale = a.scale === undefined ? 1 : a.scale;
  if (!inRange(scale, LIMITS.scale)) return fail('invalid-scale');
  const round4 = v => Math.round(v * 10000) / 10000;
  return deepFreeze({
    ok: true, shieldId: s.id, labelKo: s.labelKo, shape: s.shape,
    grade: s.grade, gradeLabelKo: GRADE_LABELS_KO[s.grade],
    socket: SHIELD_SOCKET, quality, scale,
    verts: quality === 'mobile' ? s.mobileVerts : s.desktopVerts,
    desktopVerts: s.desktopVerts, mobileVerts: s.mobileVerts,
    dimensionsM: {
      width: round4(s.widthM * scale), height: round4(s.heightM * scale),
      thickness: round4(s.thicknessM * scale), curvature: s.curvature,
    },
    materials: {
      primary: s.primaryMaterial, primaryLabelKo: SHIELD_MATERIALS[s.primaryMaterial],
      rim: s.rimMaterial, rimLabelKo: SHIELD_MATERIALS[s.rimMaterial],
    },
    emblem: s.emblem, emblemLabelKo: SHIELD_EMBLEMS[s.emblem], emblemScale: s.emblemScale,
    grip: s.grip, gripLabelKo: SHIELD_GRIPS[s.grip], spikeCount: s.spikeCount,
    attachOffsetM: { ...s.attachOffsetM }, attachRotationDeg: { ...s.attachRotationDeg },
    verification: 'module-qa',
  });
}
