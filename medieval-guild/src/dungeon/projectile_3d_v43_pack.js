// LL1 — 원거리 투사체·마법 구체 3D VFX 팩 v4.3 (데이터 정의 모듈)
// 궁수 화살·마법사 아케인 볼트·보스 화염구/독탄 등 투사체 7종의
// 3D 메시·꼬리 궤적·피격 폭발 VFX·모바일 풀링 예산 규격.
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

// v4.3 STD 재질 코드 8종 중 투사체 팩이 쓰는 부분집합.
export const STD_CODES = Object.freeze([
  'STEEL_BLADE', 'DARK_IRON', 'GOLD_TRIM', 'PINE_WOOD', 'RUNE_GLOW', 'ANCIENT_STONE',
]);

// v4.3 43_slash_vfx.js VFX.CLASS_CFG 속성색 축과 맞춘 속성 분류.
// physical(화살·뼈)은 속성색 없음 — 꼬리는 옅은 궤적선만.
export const ELEMENTS = Object.freeze(['physical', 'arcane', 'fire', 'poison', 'frost', 'shadow']);
export const OWNER_CLASSES = Object.freeze(['archer', 'mage', 'boss', 'skeleton', 'assassin']);
export const TRAIL_TYPES = Object.freeze(['ribbon', 'points', 'none']);
export const IMPACT_TYPES = Object.freeze(['burst', 'ring', 'splash', 'shatter']);

// v4.3 20_geom.js 기존 스무딩 태그 중 투사체 관련분 + LL1 제안 신규 태그.
export const EXISTING_SMOOTH_TAGS = Object.freeze(['pauldron', 'helmetDome']);
export const NEW_SMOOTH_TAGS = Object.freeze(['projOrb', 'projShaft']);

const DISPOSE = Object.freeze({
  sharedCache: 'preserve',
  instanceOwned: 'dispose_exactly_once',
  unknownOwnership: 'fail_closed_preserve',
});

// 모바일 풀링 예산: 동시 활성 투사체 상한(종별). 초과 요청은 가장 오래된
// 활성 인스턴스를 재활용(drop_oldest)하되, 풀 자체는 상한을 넘지 않는다.
export const POOL_POLICY = Object.freeze({
  overflow: 'recycle_oldest',
  reuse: 'reset_state_before_reuse',
  mobileTotalCap: 112,
  desktopTotalCap: 256,
});

function deepFreezeParts(parts) {
  return Object.freeze(parts.map((p) => Object.freeze({ ...p })));
}

function item(def) {
  return Object.freeze({
    dispose: DISPOSE,
    verification: MODULE_VERIFICATION,
    ...def,
    parts: deepFreezeParts(def.parts),
    stdCodes: Object.freeze([...def.stdCodes]),
    smoothTags: Object.freeze([...def.smoothTags]),
    newSmoothTags: Object.freeze([...(def.newSmoothTags || [])]),
    budget: Object.freeze({
      desktop: Object.freeze({ ...def.budget.desktop }),
      mobile: Object.freeze({ ...def.budget.mobile }),
    }),
    trail: Object.freeze({ ...def.trail }),
    impact: Object.freeze({ ...def.impact }),
    flight: Object.freeze({ ...def.flight }),
    pool: Object.freeze({ ...def.pool }),
  });
}

// parts[].tris 합계 == budget.desktop.tris (검증기가 강제).
// budget.mobile은 LOD 축소본, trailPoints/particles도 모바일에서 감축.
export const PROJECTILES = Object.freeze([
  item({
    id: 'archer_arrow', nameKo: '궁수 화살', nameEn: 'Archer Arrow',
    description: '나무 샤프트 + 강철 촉 + 깃. 꼬리는 옅은 궤적 리본.',
    ownerClass: 'archer', element: 'physical',
    parts: [
      { name: 'shaft', shape: 'cylinder', stdCode: 'PINE_WOOD', tris: 96 },
      { name: 'head', shape: 'cone', stdCode: 'STEEL_BLADE', tris: 64 },
      { name: 'fletching', shape: 'cross_planes', stdCode: 'PINE_WOOD', tris: 32 },
    ],
    stdCodes: ['PINE_WOOD', 'STEEL_BLADE'],
    smoothTags: [], newSmoothTags: ['projShaft'],
    budget: {
      desktop: { tris: 192, verts: 140, meshes: 3, trailPoints: 24, particles: 0 },
      mobile: { tris: 96, verts: 72, meshes: 2, trailPoints: 12, particles: 0 },
    },
    trail: { type: 'ribbon', lengthM: 1.2, widthM: 0.03, fadePow: 2.15, colorHex: 0xd8e4ee },
    impact: { type: 'burst', radiusM: 0.25, durationSec: 0.18, particles: 8, lightHint: false },
    flight: { speedMps: 28, gravityScale: 0.35, lifetimeSec: 2.5, hitRadiusM: 0.08, spinRadPerSec: 6 },
    pool: { desktop: 48, mobile: 24 },
  }),
  item({
    id: 'arcane_bolt', nameKo: '마법사 아케인 볼트', nameEn: 'Arcane Bolt',
    description: 'RUNE_GLOW 코어 구체 + 회전 링. 아케인 꼬리 포인트.',
    ownerClass: 'mage', element: 'arcane',
    parts: [
      { name: 'core', shape: 'sphere', stdCode: 'RUNE_GLOW', tris: 320 },
      { name: 'ring', shape: 'torus', stdCode: 'GOLD_TRIM', tris: 192 },
      { name: 'shards', shape: 'tetra_cluster', stdCode: 'RUNE_GLOW', tris: 128 },
    ],
    stdCodes: ['RUNE_GLOW', 'GOLD_TRIM'],
    smoothTags: ['helmetDome'], newSmoothTags: ['projOrb'],
    budget: {
      desktop: { tris: 640, verts: 460, meshes: 3, trailPoints: 40, particles: 24 },
      mobile: { tris: 288, verts: 210, meshes: 2, trailPoints: 20, particles: 10 },
    },
    trail: { type: 'points', lengthM: 2.0, widthM: 0.12, fadePow: 1.8, colorHex: 0x8a6cff },
    impact: { type: 'ring', radiusM: 0.9, durationSec: 0.35, particles: 32, lightHint: true },
    flight: { speedMps: 18, gravityScale: 0, lifetimeSec: 3.0, hitRadiusM: 0.22, spinRadPerSec: 9 },
    pool: { desktop: 32, mobile: 16 },
  }),
  item({
    id: 'boss_fireball', nameKo: '보스 화염구', nameEn: 'Boss Fireball',
    description: '아즈고라스 화염 구체. 큰 코어 + 불꽃 껍질, 폭발 피격.',
    ownerClass: 'boss', element: 'fire',
    parts: [
      { name: 'core', shape: 'sphere', stdCode: 'RUNE_GLOW', tris: 512 },
      { name: 'flame_shell', shape: 'icosphere_displaced', stdCode: 'RUNE_GLOW', tris: 640 },
      { name: 'ember_rocks', shape: 'tetra_cluster', stdCode: 'ANCIENT_STONE', tris: 160 },
    ],
    stdCodes: ['RUNE_GLOW', 'ANCIENT_STONE'],
    smoothTags: ['helmetDome'], newSmoothTags: ['projOrb'],
    budget: {
      desktop: { tris: 1312, verts: 920, meshes: 3, trailPoints: 56, particles: 48 },
      mobile: { tris: 576, verts: 420, meshes: 2, trailPoints: 28, particles: 20 },
    },
    trail: { type: 'points', lengthM: 3.2, widthM: 0.35, fadePow: 1.6, colorHex: 0xff7a2a },
    impact: { type: 'burst', radiusM: 2.2, durationSec: 0.55, particles: 72, lightHint: true },
    flight: { speedMps: 11, gravityScale: 0.08, lifetimeSec: 4.0, hitRadiusM: 0.55, spinRadPerSec: 3 },
    pool: { desktop: 12, mobile: 6 },
  }),
  item({
    id: 'boss_poison_spit', nameKo: '보스 독탄', nameEn: 'Boss Poison Spit',
    description: '점성 독 구체 + 방울. 착탄 시 독 웅덩이 스플래시.',
    ownerClass: 'boss', element: 'poison',
    parts: [
      { name: 'glob', shape: 'sphere_squashed', stdCode: 'RUNE_GLOW', tris: 384 },
      { name: 'droplets', shape: 'sphere_cluster', stdCode: 'RUNE_GLOW', tris: 192 },
    ],
    stdCodes: ['RUNE_GLOW'],
    smoothTags: [], newSmoothTags: ['projOrb'],
    budget: {
      desktop: { tris: 576, verts: 410, meshes: 2, trailPoints: 32, particles: 28 },
      mobile: { tris: 256, verts: 190, meshes: 1, trailPoints: 16, particles: 12 },
    },
    trail: { type: 'points', lengthM: 1.6, widthM: 0.18, fadePow: 2.0, colorHex: 0x7ee06a },
    impact: { type: 'splash', radiusM: 1.4, durationSec: 0.6, particles: 40, lightHint: false },
    flight: { speedMps: 13, gravityScale: 0.55, lifetimeSec: 3.0, hitRadiusM: 0.34, spinRadPerSec: 1.5 },
    pool: { desktop: 16, mobile: 8 },
  }),
  item({
    id: 'skeleton_bone_shard', nameKo: '해골 뼈 파편', nameEn: 'Bone Shard',
    description: '해골 궁수·챔피언의 뼈 조각 투척. 회전하며 날아간다.',
    ownerClass: 'skeleton', element: 'physical',
    parts: [
      { name: 'shard', shape: 'elongated_tetra', stdCode: 'ANCIENT_STONE', tris: 80 },
      { name: 'tip', shape: 'cone', stdCode: 'ANCIENT_STONE', tris: 48 },
    ],
    stdCodes: ['ANCIENT_STONE'],
    smoothTags: [], newSmoothTags: [],
    budget: {
      desktop: { tris: 128, verts: 96, meshes: 2, trailPoints: 16, particles: 0 },
      mobile: { tris: 64, verts: 48, meshes: 1, trailPoints: 8, particles: 0 },
    },
    trail: { type: 'ribbon', lengthM: 0.8, widthM: 0.04, fadePow: 2.15, colorHex: 0xe8e0cc },
    impact: { type: 'shatter', radiusM: 0.35, durationSec: 0.22, particles: 10, lightHint: false },
    flight: { speedMps: 20, gravityScale: 0.25, lifetimeSec: 2.0, hitRadiusM: 0.1, spinRadPerSec: 14 },
    pool: { desktop: 40, mobile: 20 },
  }),
  item({
    id: 'frost_shard', nameKo: '냉기 파편', nameEn: 'Frost Shard',
    description: '얼음 결정 창. 냉기 꼬리와 깨지는 피격.',
    ownerClass: 'mage', element: 'frost',
    parts: [
      { name: 'crystal', shape: 'hex_prism_tapered', stdCode: 'RUNE_GLOW', tris: 144 },
      { name: 'side_spikes', shape: 'cone_cluster', stdCode: 'RUNE_GLOW', tris: 96 },
    ],
    stdCodes: ['RUNE_GLOW'],
    smoothTags: [], newSmoothTags: [],
    budget: {
      desktop: { tris: 240, verts: 180, meshes: 2, trailPoints: 28, particles: 16 },
      mobile: { tris: 120, verts: 92, meshes: 1, trailPoints: 14, particles: 8 },
    },
    trail: { type: 'points', lengthM: 1.8, widthM: 0.1, fadePow: 1.9, colorHex: 0x7fd4ff },
    impact: { type: 'shatter', radiusM: 0.8, durationSec: 0.3, particles: 28, lightHint: true },
    flight: { speedMps: 24, gravityScale: 0.05, lifetimeSec: 2.5, hitRadiusM: 0.14, spinRadPerSec: 4 },
    pool: { desktop: 32, mobile: 16 },
  }),
  item({
    id: 'shadow_dagger', nameKo: '암흑 단검 투척', nameEn: 'Shadow Dagger',
    description: '어쌔신 암흑 단검. 검은 꼬리 리본, 짧은 피격 섬광.',
    ownerClass: 'assassin', element: 'shadow',
    parts: [
      { name: 'blade', shape: 'flattened_diamond', stdCode: 'DARK_IRON', tris: 96 },
      { name: 'guard', shape: 'box', stdCode: 'GOLD_TRIM', tris: 48 },
      { name: 'grip', shape: 'cylinder', stdCode: 'DARK_IRON', tris: 48 },
    ],
    stdCodes: ['DARK_IRON', 'GOLD_TRIM'],
    smoothTags: [], newSmoothTags: ['projShaft'],
    budget: {
      desktop: { tris: 192, verts: 150, meshes: 3, trailPoints: 20, particles: 8 },
      mobile: { tris: 96, verts: 76, meshes: 2, trailPoints: 10, particles: 4 },
    },
    trail: { type: 'ribbon', lengthM: 1.4, widthM: 0.06, fadePow: 2.3, colorHex: 0x3a2a5e },
    impact: { type: 'burst', radiusM: 0.4, durationSec: 0.2, particles: 14, lightHint: false },
    flight: { speedMps: 26, gravityScale: 0.12, lifetimeSec: 1.8, hitRadiusM: 0.09, spinRadPerSec: 18 },
    pool: { desktop: 24, mobile: 12 },
  }),
]);

export const PROJECTILE_IDS = Object.freeze(PROJECTILES.map((x) => x.id));
const EXPECTED_IDS = Object.freeze([
  'archer_arrow', 'arcane_bolt', 'boss_fireball', 'boss_poison_spit',
  'skeleton_bone_shard', 'frost_shard', 'shadow_dagger',
]);

const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isPosInt = (v) => Number.isInteger(v) && v > 0;
const isNonNegInt = (v) => Number.isInteger(v) && v >= 0;
// sparse/빈 슬롯·null 원소를 명시적으로 거부하는 배열 검사 (forEach 금지).
const isDenseArray = (v) => {
  if (!Array.isArray(v)) return false;
  for (let i = 0; i < v.length; i++) if (!(i in v) || v[i] === null || v[i] === undefined) return false;
  return true;
};

export function listProjectiles() { return PROJECTILES; }

export function getProjectile(id) {
  if (typeof id !== 'string') return null;
  return PROJECTILES.find((x) => x.id === id) || null;
}

// 오염 입력 fail-closed: 하나라도 어긋나면 ok:false, 부분 통과·예외 없음.
export function validateProjectilePack(items = PROJECTILES) {
  const errors = [];
  const fail = (m) => errors.push(m);
  if (!Array.isArray(items)) return { ok: false, errors: ['not_array'], verification: MODULE_VERIFICATION };
  if (items.length !== EXPECTED_IDS.length) fail('count');
  let mobilePoolTotal = 0;
  let desktopPoolTotal = 0;
  for (let i = 0; i < items.length; i++) {
    const x = items[i]; // 빈 슬롯(sparse)도 명시적으로 거부
    if (!isPlainObject(x)) { fail(`item_${i}`); continue; }
    const tag = typeof x.id === 'string' ? x.id : `item_${i}`;
    if (x.id !== EXPECTED_IDS[i]) fail(`id_${i}`);
    const isNonEmptyStr = (v) => typeof v === 'string' && v.trim().length > 0;
    if (!isNonEmptyStr(x.nameKo) || !isNonEmptyStr(x.nameEn) || !isNonEmptyStr(x.description)) fail(`name_${tag}`);
    if (!OWNER_CLASSES.includes(x.ownerClass)) fail(`owner_${tag}`);
    if (!ELEMENTS.includes(x.element)) fail(`element_${tag}`);

    // parts: dense 배열, 각 원소 plain object, tris 양의 정수, 합계=desktop.tris
    let partsTris = null;
    if (!isDenseArray(x.parts) || x.parts.length === 0) {
      fail(`parts_${tag}`);
    } else {
      partsTris = 0;
      for (let j = 0; j < x.parts.length; j++) {
        const p = x.parts[j];
        if (!isPlainObject(p) || typeof p.name !== 'string' || !p.name
          || typeof p.shape !== 'string' || !p.shape
          || !STD_CODES.includes(p.stdCode) || !isPosInt(p.tris)) {
          fail(`part_${tag}_${j}`); partsTris = null; break;
        }
        partsTris += p.tris;
      }
    }

    for (const tier of ['desktop', 'mobile']) {
      const b = isPlainObject(x.budget) ? x.budget[tier] : null;
      if (!isPlainObject(b) || !isPosInt(b.tris) || !isPosInt(b.verts) || !isPosInt(b.meshes)
        || !isNonNegInt(b.trailPoints) || !isNonNegInt(b.particles)) fail(`budget_${tag}_${tier}`);
    }
    if (isPlainObject(x.budget) && isPlainObject(x.budget.mobile) && isPlainObject(x.budget.desktop)) {
      const m = x.budget.mobile; const d = x.budget.desktop;
      if (isPosInt(m.tris) && isPosInt(d.tris) && m.tris > d.tris) fail(`mobile_gt_desktop_${tag}`);
      if (isPosInt(m.verts) && isPosInt(d.verts) && m.verts > d.verts) fail(`mobile_verts_gt_${tag}`);
      if (isPosInt(m.meshes) && isPosInt(d.meshes) && m.meshes > d.meshes) fail(`mobile_meshes_gt_${tag}`);
      if (isNonNegInt(m.trailPoints) && isNonNegInt(d.trailPoints) && m.trailPoints > d.trailPoints) fail(`mobile_trail_gt_${tag}`);
      if (isNonNegInt(m.particles) && isNonNegInt(d.particles) && m.particles > d.particles) fail(`mobile_particles_gt_${tag}`);
      if (partsTris !== null && isPosInt(d.tris) && partsTris !== d.tris) fail(`parts_tris_sum_${tag}`);
    }

    if (!isDenseArray(x.stdCodes) || x.stdCodes.length === 0
      || x.stdCodes.some((c) => !STD_CODES.includes(c))) fail(`std_${tag}`);
    const tagsOk = isDenseArray(x.smoothTags)
      && (x.newSmoothTags === undefined || isDenseArray(x.newSmoothTags));
    const tags = tagsOk ? [...x.smoothTags, ...(x.newSmoothTags || [])] : [];
    if (!tagsOk || tags.some((t) => ![...EXISTING_SMOOTH_TAGS, ...NEW_SMOOTH_TAGS].includes(t))) fail(`tags_${tag}`);

    const tr = x.trail;
    if (!isPlainObject(tr) || !TRAIL_TYPES.includes(tr.type)
      || !isFiniteNum(tr.lengthM) || tr.lengthM < 0
      || !isFiniteNum(tr.widthM) || tr.widthM < 0
      || !isFiniteNum(tr.fadePow) || tr.fadePow <= 0
      || !Number.isInteger(tr.colorHex) || tr.colorHex < 0 || tr.colorHex > 0xffffff) fail(`trail_${tag}`);

    const im = x.impact;
    if (!isPlainObject(im) || !IMPACT_TYPES.includes(im.type)
      || !isFiniteNum(im.radiusM) || im.radiusM <= 0
      || !isFiniteNum(im.durationSec) || im.durationSec <= 0
      || !isNonNegInt(im.particles) || typeof im.lightHint !== 'boolean') fail(`impact_${tag}`);

    const fl = x.flight;
    if (!isPlainObject(fl) || !isFiniteNum(fl.speedMps) || fl.speedMps <= 0
      || !isFiniteNum(fl.gravityScale) || fl.gravityScale < 0 || fl.gravityScale > 2
      || !isFiniteNum(fl.lifetimeSec) || fl.lifetimeSec <= 0
      || !isFiniteNum(fl.hitRadiusM) || fl.hitRadiusM <= 0
      || !isFiniteNum(fl.spinRadPerSec) || fl.spinRadPerSec < 0) fail(`flight_${tag}`);

    const pool = x.pool;
    if (!isPlainObject(pool) || !isPosInt(pool.desktop) || !isPosInt(pool.mobile)
      || pool.mobile > pool.desktop) {
      fail(`pool_${tag}`);
    } else {
      mobilePoolTotal += pool.mobile;
      desktopPoolTotal += pool.desktop;
    }

    if (!isPlainObject(x.dispose) || x.dispose.sharedCache !== 'preserve'
      || x.dispose.instanceOwned !== 'dispose_exactly_once') fail(`dispose_${tag}`);
  }
  if (mobilePoolTotal > POOL_POLICY.mobileTotalCap) fail('mobile_pool_total_cap');
  if (desktopPoolTotal > POOL_POLICY.desktopTotalCap) fail('desktop_pool_total_cap');
  return { ok: errors.length === 0, errors, verification: MODULE_VERIFICATION };
}

const isVec3 = (v) => isDenseArray(v) && v.length === 3 && v.every(isFiniteNum);

// 결정론 비행 샘플: origin + dir*speed*t + 중력 낙하. 오염 입력은 null.
// t>lifetime이면 expired 표기(위치 없음), 비유한 결과도 null (fail-closed).
export function sampleFlight(id, tSec, origin = [0, 0, 0], direction = [1, 0, 0]) {
  const x = getProjectile(id);
  if (!x || !isFiniteNum(tSec) || tSec < 0) return null;
  if (!isVec3(origin) || !isVec3(direction)) return null;
  const len = Math.hypot(direction[0], direction[1], direction[2]);
  if (!Number.isFinite(len) || len === 0) return null;
  if (tSec > x.flight.lifetimeSec) return { id: x.id, state: 'expired', tSec };
  const dist = x.flight.speedMps * tSec;
  const drop = 0.5 * 9.8 * x.flight.gravityScale * tSec * tSec;
  const pos = [
    origin[0] + (direction[0] / len) * dist,
    origin[1] + (direction[1] / len) * dist - drop,
    origin[2] + (direction[2] / len) * dist,
  ];
  const spinRad = x.flight.spinRadPerSec * tSec;
  if (!pos.every(Number.isFinite) || !Number.isFinite(spinRad)) return null;
  return { id: x.id, state: 'flying', tSec, position: pos, spinRad, hitRadiusM: x.flight.hitRadiusM };
}

// 풀 계획: 요청 수가 종별 상한을 넘으면 recycle_oldest로 상한까지만 활성.
// 오염 입력(비정수·음수·NaN·미상 플랫폼/id)은 null.
export function planPool(id, platform, requested) {
  const x = getProjectile(id);
  if (!x || (platform !== 'mobile' && platform !== 'desktop')) return null;
  if (!isNonNegInt(requested)) return null;
  const cap = x.pool[platform];
  const active = Math.min(requested, cap);
  return {
    id: x.id, platform, cap, requested, active,
    recycled: requested - active,
    overflow: POOL_POLICY.overflow,
    reuse: POOL_POLICY.reuse,
  };
}

// dispose 계획: 공유 캐시 보존, 인스턴스 소유분만 정확히 1회, 미상 소유권은 보존.
// 동일 ID에 shared/unknown이 섞이면 순서 무관 보존. 오염 항목은 null.
export function planDispose(resources) {
  if (!Array.isArray(resources)) return null;
  const order = [];
  const allInstance = new Map();
  for (let i = 0; i < resources.length; i++) {
    const r = resources[i];
    if (!isPlainObject(r) || typeof r.id !== 'string' || !r.id) return null;
    if (!allInstance.has(r.id)) { allInstance.set(r.id, true); order.push(r.id); }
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
