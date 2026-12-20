// JJ2 — 자연물 스탠다드 키트 v4.3 (데이터 정의 모듈)
// v4.3 42_standard_kit.js 6종(wall/gate/brazier/rock/pine/grass)의 자매 모듈.
// 순수 ES module: DOM 없음, Math.random 없음. 모든 수치는 테스트 가설이며
// 실제 로드/렌더/판정 검증이 아니다 (VERIFICATION_LEVELS 참조).

export const VERIFICATION_LEVELS = Object.freeze({
  DATA_DEFINITION: 'data_definition',
  LOAD: 'load',
  RENDER: 'render',
  JUDGMENT: 'judgment',
});

// 이 모듈이 보장하는 수준은 데이터 정의뿐이다. 로드/렌더/판정은 미검증.
export const MODULE_VERIFICATION = Object.freeze({
  level: VERIFICATION_LEVELS.DATA_DEFINITION,
  loadVerified: false,
  renderVerified: false,
  judgmentVerified: false,
  numbersAreTestHypotheses: true,
});

// v4.3 STD 재질 코드 8종 중 자연물 키트가 쓰는 부분집합.
export const STD_CODES = Object.freeze([
  'PINE_WOOD', 'ANCIENT_STONE', 'MOSS', 'WET_COBBLE', 'RUNE_GLOW',
]);

// v4.3 20_geom.js 기존 스무딩 태그 중 자연물 관련분.
export const EXISTING_SMOOTH_TAGS = Object.freeze(['kitRock', 'kitMoss', 'kitPine']);
// JJ2가 제안하는 신규 스무딩 태그 (엔진 등록 전에는 데이터 표기일 뿐).
export const NEW_SMOOTH_TAGS = Object.freeze(['kitOakBark', 'kitFungiCap', 'kitReedStem']);

const GRADIENT = Object.freeze({ yMin: 0, yMax: 0.9, moss: 'worldY', moisture: 'worldY' });
const DISPOSE = Object.freeze({
  sharedCache: 'preserve',
  instanceOwned: 'dispose_exactly_once',
  unknownOwnership: 'fail_closed_preserve',
});

function item(def) {
  return Object.freeze({
    originY: 0,
    gradient: GRADIENT,
    dispose: DISPOSE,
    verification: MODULE_VERIFICATION,
    ...def,
    budget: Object.freeze({
      desktop: Object.freeze(def.budget.desktop),
      mobile: Object.freeze(def.budget.mobile),
    }),
    stdCodes: Object.freeze([...def.stdCodes]),
    smoothTags: Object.freeze([...def.smoothTags]),
    newSmoothTags: Object.freeze([...(def.newSmoothTags || [])]),
    motion: Object.freeze({ deterministic: true, ...def.motion }),
    ...(def.water ? { water: Object.freeze({ ...def.water }) } : {}),
  });
}

export const NATURE_KIT = Object.freeze([
  item({
    id: 'oak', nameKo: '고목·참나무', nameEn: 'Ancient Oak',
    description: '뒤틀린 수간·가지·이끼. pine의 대형 자매.',
    footprintM: 3.2, heightM: 7.5,
    budget: { desktop: { tris: 9200, verts: 6100, meshes: 5 }, mobile: { tris: 3800, verts: 2600, meshes: 3 } },
    stdCodes: ['PINE_WOOD', 'MOSS'],
    smoothTags: ['kitPine', 'kitMoss'], newSmoothTags: ['kitOakBark'],
    motion: { type: 'wind_sway', hook: 'sampleMotion', ampM: 0.06, freqHz: 0.35 },
  }),
  item({
    id: 'boulder', nameKo: '대형 이끼 바위', nameEn: 'Moss Boulder',
    description: 'rock의 대형 변형. 월드 Y 이끼 그라데이션 강조.',
    footprintM: 2.6, heightM: 1.9,
    budget: { desktop: { tris: 5400, verts: 3600, meshes: 2 }, mobile: { tris: 2200, verts: 1500, meshes: 1 } },
    stdCodes: ['ANCIENT_STONE', 'MOSS'],
    smoothTags: ['kitRock', 'kitMoss'],
    motion: { type: 'none', hook: 'sampleMotion', ampM: 0, freqHz: 0 },
  }),
  item({
    id: 'pool', nameKo: '물 웅덩이', nameEn: 'Reflective Pool',
    description: '평면 y=0.02, 프레넬 반사 + 결정론 물결. WET_COBBLE 연계.',
    footprintM: 3.0, heightM: 0.02,
    budget: { desktop: { tris: 320, verts: 200, meshes: 1 }, mobile: { tris: 128, verts: 90, meshes: 1 } },
    stdCodes: ['WET_COBBLE'],
    smoothTags: [], // 수면은 스무딩 대상 아님
    motion: { type: 'ripple', hook: 'sampleMotion', ampM: 0.012, freqHz: 0.8 },
    water: {
      planeY: 0.02,
      reflectStrength: 0.72,
      rippleAmp: 0.012,
      rippleSpeed: 0.8,
      fresnel: Object.freeze({ model: 'schlick', f0: 0.02, power: 5 }),
      linkedStdCode: 'WET_COBBLE',
    },
  }),
  item({
    id: 'reeds', nameKo: '갈대·연못 풀', nameEn: 'Reeds',
    description: '인스턴싱 + 결정론 바람 흔들림.',
    footprintM: 1.8, heightM: 1.4,
    budget: { desktop: { tris: 2600, verts: 1800, meshes: 1 }, mobile: { tris: 1100, verts: 800, meshes: 1 } },
    stdCodes: ['MOSS', 'PINE_WOOD'],
    smoothTags: ['kitMoss'], newSmoothTags: ['kitReedStem'],
    motion: { type: 'wind_sway', hook: 'sampleMotion', ampM: 0.09, freqHz: 0.6 },
    instancing: Object.freeze({ enabled: true, maxInstances: 160 }),
  }),
  item({
    id: 'fungi', nameKo: '버섯·이끼 군락', nameEn: 'Fungi Cluster',
    description: '발광 갓(RUNE_GLOW 소량) + 이끼 군락.',
    footprintM: 1.2, heightM: 0.55,
    budget: { desktop: { tris: 3100, verts: 2100, meshes: 3 }, mobile: { tris: 1300, verts: 900, meshes: 2 } },
    stdCodes: ['MOSS', 'RUNE_GLOW'],
    smoothTags: ['kitMoss'], newSmoothTags: ['kitFungiCap'],
    motion: { type: 'glow_pulse', hook: 'sampleMotion', ampM: 0, freqHz: 0.25 },
  }),
  item({
    id: 'trail', nameKo: '자갈·흙길 타일', nameEn: 'Gravel Trail Tile',
    description: '4m 타일. WET_COBBLE/ANCIENT_STONE 혼합, 원점 y=0.',
    footprintM: 4.0, heightM: 0.04,
    budget: { desktop: { tris: 900, verts: 620, meshes: 1 }, mobile: { tris: 420, verts: 300, meshes: 1 } },
    stdCodes: ['WET_COBBLE', 'ANCIENT_STONE'],
    smoothTags: ['kitRock'],
    motion: { type: 'none', hook: 'sampleMotion', ampM: 0, freqHz: 0 },
    tile: Object.freeze({ sizeM: 4, seamless: true }),
  }),
]);

export const NATURE_KIT_IDS = Object.freeze(NATURE_KIT.map((x) => x.id));

const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isPosInt = (v) => Number.isInteger(v) && v > 0;

export function listNatureKit() { return NATURE_KIT; }

export function getNatureKitItem(id) {
  if (typeof id !== 'string') return null;
  return NATURE_KIT.find((x) => x.id === id) || null;
}

// 오염 입력 fail-closed: 하나라도 어긋나면 ok:false, 부분 통과 없음.
export function validateNatureKit(items = NATURE_KIT) {
  const errors = [];
  const fail = (m) => errors.push(m);
  if (!Array.isArray(items)) return { ok: false, errors: ['not_array'], verification: MODULE_VERIFICATION };
  const expected = ['oak', 'boulder', 'pool', 'reeds', 'fungi', 'trail'];
  if (items.length !== expected.length) fail('count');
  for (let i = 0; i < items.length; i++) {
    const x = items[i]; // 빈 슬롯(sparse)도 명시적으로 거부 — forEach는 건너뜀
    if (!x || typeof x !== 'object') { fail(`item_${i}`); continue; }
    if (x.id !== expected[i]) fail(`id_${i}`);
    if (!x.nameKo || !x.nameEn || !x.description) fail(`name_${x.id}`);
    if (x.originY !== 0) fail(`originY_${x.id}`);
    if (!isFiniteNum(x.footprintM) || x.footprintM <= 0) fail(`footprint_${x.id}`);
    if (!isFiniteNum(x.heightM) || x.heightM < 0) fail(`height_${x.id}`);
    for (const tier of ['desktop', 'mobile']) {
      const b = x.budget && x.budget[tier];
      if (!b || !isPosInt(b.tris) || !isPosInt(b.verts) || !isPosInt(b.meshes)) fail(`budget_${x.id}_${tier}`);
    }
    if (x.budget && x.budget.mobile && x.budget.desktop
      && x.budget.mobile.tris > x.budget.desktop.tris) fail(`mobile_gt_desktop_${x.id}`);
    if (!Array.isArray(x.stdCodes) || x.stdCodes.length === 0
      || x.stdCodes.some((c) => !STD_CODES.includes(c))) fail(`std_${x.id}`);
    const tagsOk = Array.isArray(x.smoothTags)
      && (x.newSmoothTags === undefined || Array.isArray(x.newSmoothTags));
    const tags = tagsOk ? [...x.smoothTags, ...(x.newSmoothTags || [])] : [];
    if (!tagsOk || tags.some((t) => ![...EXISTING_SMOOTH_TAGS, ...NEW_SMOOTH_TAGS].includes(t))) fail(`tags_${x.id}`);
    const g = x.gradient;
    if (!g || g.yMin !== 0 || g.yMax !== 0.9) fail(`gradient_${x.id}`);
    if (!x.motion || x.motion.deterministic !== true || !isFiniteNum(x.motion.ampM) || !isFiniteNum(x.motion.freqHz)) fail(`motion_${x.id}`);
    if (!x.dispose || x.dispose.sharedCache !== 'preserve'
      || x.dispose.instanceOwned !== 'dispose_exactly_once') fail(`dispose_${x.id}`);
  }
  const pool = items.find((x) => x && x.id === 'pool');
  if (!pool || !pool.water || pool.water.planeY !== 0.02
    || pool.water.linkedStdCode !== 'WET_COBBLE'
    || !isFiniteNum(pool.water.reflectStrength) || pool.water.reflectStrength < 0 || pool.water.reflectStrength > 1
    || !isFiniteNum(pool.water.rippleAmp) || pool.water.rippleAmp < 0
    || !isFiniteNum(pool.water.rippleSpeed) || pool.water.rippleSpeed < 0
    || !pool.water.fresnel || pool.water.fresnel.model !== 'schlick') fail('pool_water');
  const trail = items.find((x) => x && x.id === 'trail');
  if (!trail || !trail.tile || trail.tile.sizeM !== 4) fail('trail_tile');
  return { ok: errors.length === 0, errors, verification: MODULE_VERIFICATION };
}

// 월드 Y 0~0.9m 이끼/습기 그라데이션: 아래일수록 1, 위일수록 0.
export function sampleGradient(id, worldY) {
  const x = getNatureKitItem(id);
  if (!x || !isFiniteNum(worldY)) return null;
  const t = Math.min(1, Math.max(0, (worldY - x.gradient.yMin) / (x.gradient.yMax - x.gradient.yMin)));
  const v = 1 - t;
  return { moss: v, moisture: v, t };
}

// 결정론 물결/바람 훅: 같은 (id,t,phase) → 같은 값. t 오염 시 null.
export function sampleMotion(id, t, phase = 0) {
  const x = getNatureKitItem(id);
  if (!x || !isFiniteNum(t) || t < 0 || !isFiniteNum(phase)) return null;
  const { type, ampM, freqHz } = x.motion;
  if (type === 'none') return { type, offsetM: 0, glow: 0 };
  const angle = 2 * Math.PI * freqHz * t + phase;
  if (!Number.isFinite(angle)) return null; // t=Number.MAX_VALUE 등 오버플로 → NaN 방지
  const s = Math.sin(angle);
  if (!Number.isFinite(s)) return null;
  if (type === 'glow_pulse') return { type, offsetM: 0, glow: 0.5 + 0.5 * s };
  const offsetM = ampM * s;
  if (!Number.isFinite(offsetM)) return null;
  return { type, offsetM, glow: 0 };
}

// Schlick 프레넬: cosTheta 오염/범위 밖이면 null (fail-closed).
export function poolFresnel(cosTheta) {
  const pool = getNatureKitItem('pool');
  if (!pool || !isFiniteNum(cosTheta) || cosTheta < 0 || cosTheta > 1) return null;
  const { f0, power } = pool.water.fresnel;
  return pool.water.reflectStrength * (f0 + (1 - f0) * Math.pow(1 - cosTheta, power));
}

// dispose 계획: 공유 캐시 보존, 인스턴스 소유분만 정확히 1회, 미상 소유권은 보존.
export function planDispose(resources) {
  if (!Array.isArray(resources)) return null;
  const order = [];
  const allInstance = new Map(); // id → 모든 항목이 instance인가
  for (let i = 0; i < resources.length; i++) {
    const r = resources[i];
    if (!r || typeof r.id !== 'string' || !r.id) return null;
    if (!allInstance.has(r.id)) { allInstance.set(r.id, true); order.push(r.id); }
    // 동일 ID에 shared/unknown이 하나라도 섞이면 순서 무관 보존 (fail-closed)
    if (r.ownership !== 'instance') allInstance.set(r.id, false);
  }
  const dispose = [];
  const preserve = [];
  for (const id of order) {
    if (allInstance.get(id)) dispose.push(id);
    else preserve.push(id);
  }
  return { dispose, preserve };
}
