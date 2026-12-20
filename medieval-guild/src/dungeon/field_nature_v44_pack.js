// NN3 — 야외 사냥터 흙길·덤불·바위·숲 그림자 소품 키트 v4.4 (데이터 정의)
// 쿼터뷰 사냥터 레퍼런스(젖은 흙길·가장자리 풀덤불·바위·숲 그림자 대비) 기준.
// 순수 ES module: DOM 없음, Math.random 없음. 수치는 테스트 가설이며
// 로드/렌더/판정 검증이 아니다 (VERIFICATION_LEVELS 참조).

export const VERIFICATION_LEVELS = Object.freeze({
  DATA_DEFINITION: 'data_definition', LOAD: 'load', RENDER: 'render', JUDGMENT: 'judgment',
});
export const MODULE_VERIFICATION = Object.freeze({
  level: VERIFICATION_LEVELS.DATA_DEFINITION,
  loadVerified: false, renderVerified: false, judgmentVerified: false,
  numbersAreTestHypotheses: true,
});

// v4.3 STD 재질 코드 중 야외 필드가 쓰는 부분집합 + 그림자 데칼 표기.
export const STD_CODES = Object.freeze(['WET_COBBLE', 'ANCIENT_STONE', 'MOSS', 'PINE_WOOD']);
export const EXISTING_SMOOTH_TAGS = Object.freeze(['kitRock', 'kitMoss', 'kitPine']);
export const NEW_SMOOTH_TAGS = Object.freeze(['kitBushLeaf', 'kitTrailEdge']);
// LOD 거리 경계(m): 이하 near, 이하 mid, 초과 far. 히스테리시스는 엔진 몫.
export const LOD_BANDS = Object.freeze({ nearMaxM: 18, midMaxM: 42 });

const DISPOSE = Object.freeze({
  sharedCache: 'preserve', instanceOwned: 'dispose_exactly_once',
  unknownOwnership: 'fail_closed_preserve',
});

function item(def) {
  return Object.freeze({
    originY: 0, dispose: DISPOSE, verification: MODULE_VERIFICATION, ...def,
    budget: Object.freeze({
      near: Object.freeze(def.budget.near), mid: Object.freeze(def.budget.mid),
      far: Object.freeze(def.budget.far), mobile: Object.freeze(def.budget.mobile),
    }),
    stdCodes: Object.freeze([...def.stdCodes]),
    smoothTags: Object.freeze([...def.smoothTags]),
    newSmoothTags: Object.freeze([...(def.newSmoothTags || [])]),
    motion: Object.freeze({ deterministic: true, ...def.motion }),
    ...(def.shadow ? { shadow: Object.freeze({ ...def.shadow }) } : {}),
    ...(def.trail ? { trail: Object.freeze({ ...def.trail }) } : {}),
  });
}
const B = (near, mid, far, mobile) => ({ near, mid, far, mobile });
const T = (tris, verts, meshes) => ({ tris, verts, meshes });

export const FIELD_NATURE = Object.freeze([
  item({
    id: 'dirt_trail_straight', nameKo: '젖은 흙길 직선', nameEn: 'Wet Dirt Trail Straight',
    description: '4m 타일, 중앙 젖은 흙·가장자리 마른 흙 그라데이션, seamless.',
    category: 'trail', footprintM: 4, heightM: 0.03, collisionRadiusM: 0,
    budget: B(T(720, 520, 1), T(420, 320, 1), T(120, 90, 1), T(300, 220, 1)),
    stdCodes: ['WET_COBBLE'], smoothTags: [], newSmoothTags: ['kitTrailEdge'],
    motion: { type: 'none', ampM: 0, freqHz: 0 },
    trail: { sizeM: 4, widthM: 2.4, wetCenter: 0.75, edgeFadeM: 0.8, seamless: true },
  }),
  item({
    id: 'dirt_trail_curve', nameKo: '젖은 흙길 곡선', nameEn: 'Wet Dirt Trail Curve',
    description: '90도 곡선 타일, 직선 타일과 폭·젖음 일치.',
    category: 'trail', footprintM: 4, heightM: 0.03, collisionRadiusM: 0,
    budget: B(T(860, 610, 1), T(500, 370, 1), T(140, 105, 1), T(360, 260, 1)),
    stdCodes: ['WET_COBBLE'], smoothTags: [], newSmoothTags: ['kitTrailEdge'],
    motion: { type: 'none', ampM: 0, freqHz: 0 },
    trail: { sizeM: 4, widthM: 2.4, wetCenter: 0.75, edgeFadeM: 0.8, seamless: true, turnDeg: 90 },
  }),
  item({
    id: 'grass_edge_tuft', nameKo: '가장자리 풀덤불', nameEn: 'Grass Edge Tuft',
    description: '길 가장자리 풀 무더기, 인스턴싱 + 결정론 바람.',
    category: 'vegetation', footprintM: 1.1, heightM: 0.5, collisionRadiusM: 0,
    budget: B(T(1400, 980, 1), T(760, 540, 1), T(220, 160, 1), T(620, 440, 1)),
    stdCodes: ['MOSS'], smoothTags: ['kitMoss'], newSmoothTags: ['kitBushLeaf'],
    motion: { type: 'wind_sway', ampM: 0.05, freqHz: 0.7 },
    instancing: Object.freeze({ enabled: true, maxInstances: 240 }),
  }),
  item({
    id: 'bush_cluster', nameKo: '덤불 군락', nameEn: 'Bush Cluster',
    description: '어두운 잎 덤불 3덩이, 숲 그림자 쪽 명도 낮춤 힌트.',
    category: 'vegetation', footprintM: 2.2, heightM: 1.3, collisionRadiusM: 0.8,
    budget: B(T(4200, 2900, 3), T(2300, 1600, 2), T(640, 450, 1), T(1800, 1250, 2)),
    stdCodes: ['MOSS', 'PINE_WOOD'], smoothTags: ['kitMoss', 'kitPine'], newSmoothTags: ['kitBushLeaf'],
    motion: { type: 'wind_sway', ampM: 0.03, freqHz: 0.45 },
  }),
  item({
    id: 'field_rock', nameKo: '들판 바위', nameEn: 'Field Rock',
    description: '이끼 낀 단일 바위, 월드 Y 이끼 그라데이션.',
    category: 'rock', footprintM: 1.6, heightM: 1.1, collisionRadiusM: 0.7,
    budget: B(T(2800, 1900, 1), T(1500, 1050, 1), T(420, 300, 1), T(1150, 800, 1)),
    stdCodes: ['ANCIENT_STONE', 'MOSS'], smoothTags: ['kitRock', 'kitMoss'],
    motion: { type: 'none', ampM: 0, freqHz: 0 },
  }),
  item({
    id: 'rock_cluster', nameKo: '바위 무더기', nameEn: 'Rock Cluster',
    description: '크기 다른 바위 5개 + 잔돌, 길목 차단용.',
    category: 'rock', footprintM: 3.0, heightM: 1.7, collisionRadiusM: 1.3,
    budget: B(T(5600, 3800, 5), T(3000, 2100, 3), T(820, 580, 1), T(2350, 1650, 3)),
    stdCodes: ['ANCIENT_STONE', 'MOSS'], smoothTags: ['kitRock', 'kitMoss'],
    motion: { type: 'none', ampM: 0, freqHz: 0 },
  }),
  item({
    id: 'forest_shadow_patch', nameKo: '숲 그림자 패치', nameEn: 'Forest Shadow Patch',
    description: '지면 데칼 그림자, 충돌 없음, 가장자리 알파 페이드.',
    category: 'shadow', footprintM: 6, heightM: 0.01, collisionRadiusM: 0,
    budget: B(T(180, 130, 1), T(120, 90, 1), T(48, 36, 1), T(90, 68, 1)),
    stdCodes: [], smoothTags: [],
    motion: { type: 'none', ampM: 0, freqHz: 0 },
    shadow: { decal: true, planeY: 0.01, alpha: 0.42, edgeFadeM: 1.6, castsShadow: false, receivesShadow: false },
  }),
  item({
    id: 'canopy_dapple', nameKo: '수관 얼룩 그림자', nameEn: 'Canopy Dapple',
    description: '잎 사이 빛 얼룩 데칼, 결정론 느린 이동 힌트.',
    category: 'shadow', footprintM: 5, heightM: 0.012, collisionRadiusM: 0,
    budget: B(T(240, 175, 1), T(160, 118, 1), T(64, 48, 1), T(120, 90, 1)),
    stdCodes: [], smoothTags: [],
    motion: { type: 'dapple_drift', ampM: 0.08, freqHz: 0.08 },
    shadow: { decal: true, planeY: 0.012, alpha: 0.3, edgeFadeM: 1.2, castsShadow: false, receivesShadow: false },
  }),
]);
export const FIELD_NATURE_IDS = Object.freeze(FIELD_NATURE.map((x) => x.id));
const EXPECTED = FIELD_NATURE_IDS;
// ID별 고정 분류: 그림자 항목을 rock 등으로 바꿔 분류 검사를 우회할 수 없다.
const EXPECTED_CATEGORY = Object.freeze(Object.fromEntries(FIELD_NATURE.map((x) => [x.id, x.category])));
// 실제 규모 상한: 카탈로그 모바일 메시 최대 3(바위 무더기), near 최대 5.
// 단일 소품에 500메시는 규모 밖이라 상한을 실제 최대치로 둔다.
export const MOBILE_MESH_CAP = 3;
const isFin = (v) => typeof v === 'number' && Number.isFinite(v);
const isPosInt = (v) => Number.isInteger(v) && v > 0;
const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

export function getFieldNatureItem(id) {
  if (typeof id !== 'string') return null;
  return FIELD_NATURE.find((x) => x.id === id) || null;
}

// 오염 입력 fail-closed: 반례 선제 — sparse/null/비배열/중복/범위 밖 전부 거부.
export function validateFieldNature(items = FIELD_NATURE) {
  const errors = []; const fail = (m) => errors.push(m);
  if (!Array.isArray(items)) return { ok: false, errors: ['not_array'], verification: MODULE_VERIFICATION };
  if (items.length !== EXPECTED.length) fail('count');
  const seen = new Set();
  for (let i = 0; i < items.length; i++) {
    const x = items[i];
    if (!isPlain(x)) { fail(`item_${i}`); continue; }
    if (x.id !== EXPECTED[i]) fail(`id_${i}`);
    if (seen.has(x.id)) fail(`dup_${x.id}`); seen.add(x.id);
    const isName = (v) => typeof v === 'string' && v.trim().length > 0;
    if (!isName(x.nameKo) || !isName(x.nameEn) || !isName(x.description) || !isName(x.category)) fail(`name_${x.id}`);
    if (EXPECTED_CATEGORY[x.id] !== undefined && x.category !== EXPECTED_CATEGORY[x.id]) fail(`category_${x.id}`);
    if (x.originY !== 0) fail(`originY_${x.id}`);
    if (!isFin(x.footprintM) || x.footprintM <= 0) fail(`footprint_${x.id}`);
    if (!isFin(x.heightM) || x.heightM < 0) fail(`height_${x.id}`);
    if (!isFin(x.collisionRadiusM) || x.collisionRadiusM < 0
      || x.collisionRadiusM > x.footprintM) fail(`collision_${x.id}`);
    let prev = null;
    for (const tier of ['near', 'mid', 'far']) {
      const b = isPlain(x.budget) ? x.budget[tier] : null;
      if (!isPlain(b) || !isPosInt(b.tris) || !isPosInt(b.verts) || !isPosInt(b.meshes)) fail(`budget_${x.id}_${tier}`);
      else {
        // LOD 단조: tris/verts/meshes 모두 near≥mid≥far.
        if (prev && (b.tris > prev.tris || b.verts > prev.verts || b.meshes > prev.meshes)) fail(`lod_order_${x.id}_${tier}`);
        prev = b;
      }
    }
    const mob = isPlain(x.budget) ? x.budget.mobile : null;
    const near = isPlain(x.budget) ? x.budget.near : null;
    if (!isPlain(mob) || !isPosInt(mob.tris) || !isPosInt(mob.verts) || !isPosInt(mob.meshes)) fail(`budget_${x.id}_mobile`);
    else {
      // mobile≤desktop(near) 전 축: 상한 이하라도 near보다 크면 거부.
      if (isPlain(near) && isPosInt(near.tris) && isPosInt(near.verts) && isPosInt(near.meshes)
        && (mob.tris > near.tris || mob.verts > near.verts || mob.meshes > near.meshes)) fail(`mobile_gt_near_${x.id}`);
      if (mob.meshes > MOBILE_MESH_CAP) fail(`mobile_meshes_${x.id}`);
    }
    // 밀집 검사: 빈 칸(hole)은 some()이 건너뛰므로 인덱스 루프로 거부한다.
    let stdOk = Array.isArray(x.stdCodes);
    if (stdOk) for (let j = 0; j < x.stdCodes.length; j++) {
      if (!(j in x.stdCodes) || !STD_CODES.includes(x.stdCodes[j])) { stdOk = false; break; }
    }
    if (!stdOk) fail(`std_${x.id}`);
    const tagsOk = Array.isArray(x.smoothTags)
      && (x.newSmoothTags === undefined || Array.isArray(x.newSmoothTags));
    const tags = tagsOk ? [...x.smoothTags, ...(x.newSmoothTags || [])] : [];
    if (!tagsOk || tags.some((t) => ![...EXISTING_SMOOTH_TAGS, ...NEW_SMOOTH_TAGS].includes(t))) fail(`tags_${x.id}`);
    if (!isPlain(x.motion) || x.motion.deterministic !== true
      || !isFin(x.motion.ampM) || x.motion.ampM < 0
      || !isFin(x.motion.freqHz) || x.motion.freqHz < 0) fail(`motion_${x.id}`);
    if (!isPlain(x.dispose) || x.dispose.sharedCache !== 'preserve'
      || x.dispose.instanceOwned !== 'dispose_exactly_once'
      || x.dispose.unknownOwnership !== 'fail_closed_preserve') fail(`dispose_${x.id}`);
    if (x.category === 'shadow') {
      const s = x.shadow;
      if (!isPlain(s) || s.decal !== true || !isFin(s.planeY) || s.planeY <= 0 || s.planeY > 0.05
        || !isFin(s.alpha) || s.alpha <= 0 || s.alpha >= 1
        || !isFin(s.edgeFadeM) || s.edgeFadeM < 0
        || s.castsShadow !== false || x.collisionRadiusM !== 0) fail(`shadow_${x.id}`);
      if (Array.isArray(x.stdCodes) && x.stdCodes.length !== 0) fail(`shadow_std_${x.id}`);
    } else if (Array.isArray(x.stdCodes) && x.stdCodes.length === 0) fail(`std_empty_${x.id}`);
    if (x.category === 'trail') {
      const t = x.trail;
      if (!isPlain(t) || t.sizeM !== 4 || !isFin(t.widthM) || t.widthM <= 0 || t.widthM > t.sizeM
        || !isFin(t.wetCenter) || t.wetCenter < 0 || t.wetCenter > 1
        || !isFin(t.edgeFadeM) || t.edgeFadeM < 0 || t.seamless !== true
        || x.collisionRadiusM !== 0) fail(`trail_${x.id}`);
    }
  }
  // 직선/곡선 흙길 폭·젖음 일치 (이음새 반례)
  const a = items.find((x) => isPlain(x) && x.id === 'dirt_trail_straight');
  const b = items.find((x) => isPlain(x) && x.id === 'dirt_trail_curve');
  if (!a || !b || !isPlain(a.trail) || !isPlain(b.trail)
    || a.trail.widthM !== b.trail.widthM || a.trail.wetCenter !== b.trail.wetCenter) fail('trail_match');
  return { ok: errors.length === 0, errors, verification: MODULE_VERIFICATION };
}

// 거리→LOD. 오염 거리/미상 id는 null (임의 near 폴백 금지).
export function selectLod(id, distanceM, mobile = false) {
  const x = getFieldNatureItem(id);
  if (!x || !isFin(distanceM) || distanceM < 0 || typeof mobile !== 'boolean') return null;
  if (mobile && distanceM > LOD_BANDS.nearMaxM) return { tier: 'far', budget: x.budget.far };
  if (mobile) return { tier: 'mobile', budget: x.budget.mobile };
  if (distanceM <= LOD_BANDS.nearMaxM) return { tier: 'near', budget: x.budget.near };
  if (distanceM <= LOD_BANDS.midMaxM) return { tier: 'mid', budget: x.budget.mid };
  return { tier: 'far', budget: x.budget.far };
}

// 결정론 바람/얼룩 훅. t 오염·오버플로는 null.
export function sampleMotion(id, t, phase = 0) {
  const x = getFieldNatureItem(id);
  if (!x || !isFin(t) || t < 0 || !isFin(phase)) return null;
  const { type, ampM, freqHz } = x.motion;
  if (type === 'none') return { type, offsetM: 0 };
  const angle = 2 * Math.PI * freqHz * t + phase;
  if (!Number.isFinite(angle)) return null;
  const offsetM = ampM * Math.sin(angle);
  if (!Number.isFinite(offsetM)) return null;
  return { type, offsetM };
}

// 그림자 데칼 알파: 중심 alpha, 가장자리 거리에서 선형 페이드. 오염 시 null.
export function sampleShadowAlpha(id, distFromCenterM) {
  const x = getFieldNatureItem(id);
  if (!x || !x.shadow || !isFin(distFromCenterM) || distFromCenterM < 0) return null;
  const r = x.footprintM / 2;
  if (distFromCenterM >= r) return 0;
  const fadeStart = Math.max(0, r - x.shadow.edgeFadeM);
  if (distFromCenterM <= fadeStart) return x.shadow.alpha;
  const v = x.shadow.alpha * (1 - (distFromCenterM - fadeStart) / (r - fadeStart));
  return Number.isFinite(v) ? v : null;
}

// dispose 계획: 공유 보존, 인스턴스 소유만 1회, 동일 ID 충돌은 순서 무관 보존.
export function planDispose(resources) {
  if (!Array.isArray(resources)) return null;
  const order = []; const allInstance = new Map();
  for (let i = 0; i < resources.length; i++) {
    const r = resources[i];
    if (!isPlain(r) || typeof r.id !== 'string' || !r.id) return null;
    if (!allInstance.has(r.id)) { allInstance.set(r.id, true); order.push(r.id); }
    if (r.ownership !== 'instance') allInstance.set(r.id, false);
  }
  const dispose = []; const preserve = [];
  for (const id of order) (allInstance.get(id) ? dispose : preserve).push(id);
  return { dispose, preserve };
}
