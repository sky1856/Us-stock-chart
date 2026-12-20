// KK1 — 마을 중세 생활 소품 v4.3 확장 팩 (데이터 정의 모듈)
// 순수 ES module: DOM 없음, Math.random 없음. 모든 수치는 테스트 가설이며
// 실제 로드/렌더/충돌 판정 검증이 아니다 (VERIFICATION_LEVELS 참조).

export const VERIFICATION_LEVELS = Object.freeze({
  DATA_DEFINITION: 'data_definition',
  LOAD: 'load',
  RENDER: 'render',
  JUDGMENT: 'judgment',
});

export const MODULE_VERIFICATION = Object.freeze({
  level: VERIFICATION_LEVELS.DATA_DEFINITION,
  loadVerified: false,
  renderVerified: false,
  judgmentVerified: false,
  numbersAreTestHypotheses: true,
});

// KK1 배정에서 허용된 v4.3 STD 재질 코드 부분집합.
export const STD_CODES = Object.freeze([
  'PINE_WOOD', 'DARK_IRON', 'ANCIENT_STONE', 'GOLD_TRIM',
]);

// 기존 v4.3 스무딩 태그 중 생활 소품에 재사용하는 표기.
export const EXISTING_SMOOTH_TAGS = Object.freeze([
  'helmetDome', 'pauldron', 'hood', 'robe', 'kitRock',
]);
// 엔진 등록 전에는 데이터 표기일 뿐인 KK1 제안 태그.
export const NEW_SMOOTH_TAGS = Object.freeze([
  'townCartWheel', 'townLampShade', 'townCanopyCloth', 'townWellRope',
  'townBarrelStave', 'townSignBoard',
]);

const DISPOSE = Object.freeze({
  sharedCache: 'preserve',
  instanceOwned: 'dispose_exactly_once',
  unknownOwnership: 'fail_closed_preserve',
});

function freezePart(part) {
  return Object.freeze({
    ...part,
    stdCodes: Object.freeze([...part.stdCodes]),
    smoothTags: Object.freeze([...part.smoothTags]),
    newSmoothTags: Object.freeze([...(part.newSmoothTags || [])]),
  });
}

function item(def) {
  return Object.freeze({
    originY: 0,
    dispose: DISPOSE,
    verification: MODULE_VERIFICATION,
    ...def,
    parts: Object.freeze(def.parts.map(freezePart)),
    budget: Object.freeze({
      desktop: Object.freeze(def.budget.desktop),
      mobile: Object.freeze(def.budget.mobile),
    }),
    collision: Object.freeze({ ...def.collision }),
    placement: Object.freeze({ ...def.placement }),
    motion: Object.freeze({ deterministic: true, ...def.motion }),
    ...(def.light ? { light: Object.freeze({ ...def.light }) } : {}),
  });
}

export const TOWN_PROPS = Object.freeze([
  item({
    id: 'market_cart', nameKo: '중세 마차', nameEn: 'Medieval Market Cart',
    description: '목재 적재함·큰 바퀴·철제 축을 가진 시장 운반 마차.',
    footprintM: 3.4, heightM: 1.9,
    parts: [
      { id: 'bed', stdCodes: ['PINE_WOOD'], smoothTags: [], newSmoothTags: [] },
      { id: 'wheels', stdCodes: ['PINE_WOOD', 'DARK_IRON'], smoothTags: [], newSmoothTags: ['townCartWheel'] },
      { id: 'axle_handles', stdCodes: ['DARK_IRON'], smoothTags: [], newSmoothTags: [] },
    ],
    budget: { desktop: { tris: 6800, verts: 4600, meshes: 5 }, mobile: { tris: 2800, verts: 2000, meshes: 3 } },
    collision: { shape: 'capsule', radiusM: 1.05, heightM: 1.35, blocksMovement: true },
    placement: { surface: 'ground', minClearanceM: 0.7, rotatable: true },
    motion: { type: 'none', ampM: 0, freqHz: 0 },
  }),
  item({
    id: 'iron_street_lamp', nameKo: '철제 가로등', nameEn: 'Iron Street Lamp',
    description: '돌 받침과 철제 기둥, 금속 장식 테두리의 등갓.',
    footprintM: 0.8, heightM: 3.6,
    parts: [
      { id: 'stone_base', stdCodes: ['ANCIENT_STONE'], smoothTags: ['kitRock'], newSmoothTags: [] },
      { id: 'post', stdCodes: ['DARK_IRON'], smoothTags: [], newSmoothTags: [] },
      { id: 'lantern', stdCodes: ['DARK_IRON', 'GOLD_TRIM'], smoothTags: ['helmetDome'], newSmoothTags: ['townLampShade'] },
    ],
    budget: { desktop: { tris: 3600, verts: 2500, meshes: 4 }, mobile: { tris: 1500, verts: 1100, meshes: 3 } },
    collision: { shape: 'cylinder', radiusM: 0.34, heightM: 3.6, blocksMovement: true },
    placement: { surface: 'ground', minClearanceM: 0.45, rotatable: true },
    motion: { type: 'lamp_flicker', ampM: 0, freqHz: 1.7 },
    light: { colorRole: 'warm_lantern', radiusM: 7.5, intensity: 1.15, flickerAmp: 0.08 },
  }),
  item({
    id: 'canopy_stall', nameKo: '천막 노점', nameEn: 'Canopy Market Stall',
    description: '목재 기둥·판매대와 바람에 흔들리는 천막 지붕.',
    footprintM: 3.2, heightM: 2.8,
    parts: [
      { id: 'frame_counter', stdCodes: ['PINE_WOOD'], smoothTags: [], newSmoothTags: [] },
      { id: 'canopy', stdCodes: ['PINE_WOOD'], smoothTags: ['robe'], newSmoothTags: ['townCanopyCloth'] },
      { id: 'trim_hooks', stdCodes: ['GOLD_TRIM', 'DARK_IRON'], smoothTags: [], newSmoothTags: [] },
    ],
    budget: { desktop: { tris: 7600, verts: 5200, meshes: 6 }, mobile: { tris: 3200, verts: 2300, meshes: 4 } },
    collision: { shape: 'box', radiusM: 1.35, heightM: 1.15, blocksMovement: true },
    placement: { surface: 'ground', minClearanceM: 0.8, rotatable: true },
    motion: { type: 'canopy_sway', ampM: 0.035, freqHz: 0.45 },
  }),
  item({
    id: 'weapon_armor_rack', nameKo: '무기·방패 거치대', nameEn: 'Weapon and Shield Rack',
    description: '대장간 앞 목재 거치대와 철제 무기·방패 장식.',
    footprintM: 2.2, heightM: 1.8,
    parts: [
      { id: 'rack', stdCodes: ['PINE_WOOD'], smoothTags: [], newSmoothTags: [] },
      { id: 'weapons', stdCodes: ['DARK_IRON', 'GOLD_TRIM'], smoothTags: ['pauldron'], newSmoothTags: [] },
      { id: 'shield_faces', stdCodes: ['DARK_IRON', 'GOLD_TRIM'], smoothTags: ['pauldron'], newSmoothTags: [] },
    ],
    budget: { desktop: { tris: 6200, verts: 4300, meshes: 7 }, mobile: { tris: 2600, verts: 1900, meshes: 4 } },
    collision: { shape: 'box', radiusM: 0.9, heightM: 1.5, blocksMovement: true },
    placement: { surface: 'ground', minClearanceM: 0.55, rotatable: true },
    motion: { type: 'none', ampM: 0, freqHz: 0 },
  }),
  item({
    id: 'well_bucket', nameKo: '우물·물통', nameEn: 'Well and Bucket',
    description: '돌 우물 테두리, 목재 지붕틀, 밧줄에 매달린 물통.',
    footprintM: 2.4, heightM: 2.6,
    parts: [
      { id: 'stone_rim', stdCodes: ['ANCIENT_STONE'], smoothTags: ['kitRock'], newSmoothTags: [] },
      { id: 'frame_roof', stdCodes: ['PINE_WOOD'], smoothTags: ['hood'], newSmoothTags: [] },
      { id: 'rope_bucket', stdCodes: ['PINE_WOOD', 'DARK_IRON'], smoothTags: [], newSmoothTags: ['townWellRope'] },
    ],
    budget: { desktop: { tris: 7200, verts: 4900, meshes: 6 }, mobile: { tris: 3000, verts: 2100, meshes: 4 } },
    collision: { shape: 'cylinder', radiusM: 1.05, heightM: 1.05, blocksMovement: true },
    placement: { surface: 'ground', minClearanceM: 0.75, rotatable: true },
    motion: { type: 'bucket_sway', ampM: 0.025, freqHz: 0.55 },
  }),
  item({
    id: 'barrel_crate_cluster', nameKo: '통·상자 묶음', nameEn: 'Barrel and Crate Cluster',
    description: '철테 두른 목재 통 두 개와 운반 상자 묶음.',
    footprintM: 1.8, heightM: 1.25,
    parts: [
      { id: 'barrels', stdCodes: ['PINE_WOOD'], smoothTags: [], newSmoothTags: ['townBarrelStave'] },
      { id: 'iron_bands', stdCodes: ['DARK_IRON'], smoothTags: [], newSmoothTags: [] },
      { id: 'crates', stdCodes: ['PINE_WOOD'], smoothTags: [], newSmoothTags: [] },
    ],
    budget: { desktop: { tris: 4400, verts: 3100, meshes: 5 }, mobile: { tris: 1900, verts: 1400, meshes: 3 } },
    collision: { shape: 'capsule', radiusM: 0.78, heightM: 1.1, blocksMovement: true },
    placement: { surface: 'ground', minClearanceM: 0.4, rotatable: true },
    motion: { type: 'none', ampM: 0, freqHz: 0 },
  }),
  item({
    id: 'signpost', nameKo: '마을 표지판', nameEn: 'Town Signpost',
    description: '돌 받침, 목재 기둥, 방향판과 금속 장식 못.',
    footprintM: 1.1, heightM: 2.7,
    parts: [
      { id: 'stone_base', stdCodes: ['ANCIENT_STONE'], smoothTags: ['kitRock'], newSmoothTags: [] },
      { id: 'post_boards', stdCodes: ['PINE_WOOD'], smoothTags: [], newSmoothTags: ['townSignBoard'] },
      { id: 'fasteners', stdCodes: ['DARK_IRON', 'GOLD_TRIM'], smoothTags: [], newSmoothTags: [] },
    ],
    budget: { desktop: { tris: 2800, verts: 2000, meshes: 4 }, mobile: { tris: 1200, verts: 900, meshes: 3 } },
    collision: { shape: 'cylinder', radiusM: 0.38, heightM: 2.7, blocksMovement: true },
    placement: { surface: 'ground', minClearanceM: 0.45, rotatable: true },
    motion: { type: 'sign_creak', ampM: 0.008, freqHz: 0.3 },
  }),
  item({
    id: 'tavern_table_bench', nameKo: '선술집 탁자·벤치', nameEn: 'Tavern Table and Benches',
    description: '야외 선술집용 목재 탁자와 양쪽 벤치, 철제 보강재.',
    footprintM: 2.6, heightM: 1.05,
    parts: [
      { id: 'tabletop', stdCodes: ['PINE_WOOD'], smoothTags: [], newSmoothTags: [] },
      { id: 'benches', stdCodes: ['PINE_WOOD'], smoothTags: [], newSmoothTags: [] },
      { id: 'braces', stdCodes: ['DARK_IRON'], smoothTags: [], newSmoothTags: [] },
    ],
    budget: { desktop: { tris: 3900, verts: 2700, meshes: 5 }, mobile: { tris: 1700, verts: 1200, meshes: 3 } },
    collision: { shape: 'box', radiusM: 1.1, heightM: 0.95, blocksMovement: true },
    placement: { surface: 'ground', minClearanceM: 0.6, rotatable: true },
    motion: { type: 'none', ampM: 0, freqHz: 0 },
  }),
]);

export const TOWN_PROP_IDS = Object.freeze(TOWN_PROPS.map((x) => x.id));
const EXPECTED_IDS = Object.freeze([
  'market_cart', 'iron_street_lamp', 'canopy_stall', 'weapon_armor_rack',
  'well_bucket', 'barrel_crate_cluster', 'signpost', 'tavern_table_bench',
]);

const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isPosInt = (v) => Number.isInteger(v) && v > 0;
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

export function listTownProps() { return TOWN_PROPS; }

export function getTownProp(id) {
  if (typeof id !== 'string') return null;
  return TOWN_PROPS.find((x) => x.id === id) || null;
}

// 오염 입력 fail-closed: 하나라도 어긋나면 ok:false, 부분 통과 없음.
export function validateTownProps(items = TOWN_PROPS) {
  const errors = [];
  const fail = (m) => errors.push(m);
  if (!Array.isArray(items)) {
    return { ok: false, errors: ['not_array'], verification: MODULE_VERIFICATION };
  }
  if (items.length !== EXPECTED_IDS.length) fail('count');
  const hasHole = (arr) => {
    for (let i = 0; i < arr.length; i++) if (!(i in arr)) return true;
    return false;
  };
  for (let i = 0; i < items.length; i++) {
    const x = items[i]; // sparse slot도 명시 거부
    if (!isPlainObject(x)) { fail(`item_${i}`); continue; }
    if (x.id !== EXPECTED_IDS[i]) fail(`id_${i}`);
    if (typeof x.nameKo !== 'string' || !x.nameKo
      || typeof x.nameEn !== 'string' || !x.nameEn
      || typeof x.description !== 'string' || !x.description) fail(`name_${x.id}`);
    if (x.originY !== 0) fail(`originY_${x.id}`);
    if (!isFiniteNum(x.footprintM) || x.footprintM <= 0) fail(`footprint_${x.id}`);
    if (!isFiniteNum(x.heightM) || x.heightM <= 0) fail(`height_${x.id}`);

    if (!Array.isArray(x.parts) || x.parts.length === 0) {
      fail(`parts_${x.id}`);
    } else {
      const partIds = new Set();
      for (let p = 0; p < x.parts.length; p++) {
        const part = x.parts[p];
        if (!isPlainObject(part) || typeof part.id !== 'string' || !part.id
          || partIds.has(part.id)) { fail(`part_${x.id}_${p}`); continue; }
        partIds.add(part.id);
        if (!Array.isArray(part.stdCodes) || part.stdCodes.length === 0
          || hasHole(part.stdCodes)
          || part.stdCodes.some((c) => !STD_CODES.includes(c))
          || new Set(part.stdCodes).size !== part.stdCodes.length) fail(`std_${x.id}_${part.id}`);
        // 기존/신규 태그 허용 목록을 따로 검증: 신규 태그를 smoothTags에,
        // 기존 태그를 newSmoothTags에 넣으면 거부한다.
        const tagsOk = Array.isArray(part.smoothTags) && Array.isArray(part.newSmoothTags)
          && !hasHole(part.smoothTags) && !hasHole(part.newSmoothTags);
        const tags = tagsOk ? [...part.smoothTags, ...part.newSmoothTags] : [];
        if (!tagsOk
          || part.smoothTags.some((t) => !EXISTING_SMOOTH_TAGS.includes(t))
          || part.newSmoothTags.some((t) => !NEW_SMOOTH_TAGS.includes(t))
          || new Set(tags).size !== tags.length) fail(`tags_${x.id}_${part.id}`);
      }
    }

    for (const tier of ['desktop', 'mobile']) {
      const b = x.budget && x.budget[tier];
      if (!isPlainObject(b) || !isPosInt(b.tris) || !isPosInt(b.verts) || !isPosInt(b.meshes)) {
        fail(`budget_${x.id}_${tier}`);
      }
    }
    // 모바일 경량화 계약: tris뿐 아니라 verts/meshes도 데스크톱 상한 이하.
    if (x.budget && isPlainObject(x.budget.mobile) && isPlainObject(x.budget.desktop)) {
      for (const field of ['tris', 'verts', 'meshes']) {
        if (isFiniteNum(x.budget.mobile[field]) && isFiniteNum(x.budget.desktop[field])
          && x.budget.mobile[field] > x.budget.desktop[field]) {
          fail(`mobile_gt_desktop_${x.id}_${field}`);
        }
      }
    }

    const c = x.collision;
    if (!isPlainObject(c) || !['box', 'cylinder', 'capsule'].includes(c.shape)
      || !isFiniteNum(c.radiusM) || c.radiusM <= 0
      || !isFiniteNum(c.heightM) || c.heightM <= 0
      || (isFiniteNum(x.heightM) && c.heightM > x.heightM)
      || (isFiniteNum(x.footprintM) && c.radiusM * 2 > x.footprintM)
      || c.blocksMovement !== true) fail(`collision_${x.id}`);

    const p = x.placement;
    if (!isPlainObject(p) || p.surface !== 'ground'
      || !isFiniteNum(p.minClearanceM) || p.minClearanceM < 0
      || p.rotatable !== true) fail(`placement_${x.id}`);

    const m = x.motion;
    if (!isPlainObject(m) || m.deterministic !== true
      || !['none', 'lamp_flicker', 'canopy_sway', 'bucket_sway', 'sign_creak'].includes(m.type)
      || !isFiniteNum(m.ampM) || m.ampM < 0
      || !isFiniteNum(m.freqHz) || m.freqHz < 0
      || (m.type === 'none' && (m.ampM !== 0 || m.freqHz !== 0))) fail(`motion_${x.id}`);

    if (!x.dispose || x.dispose.sharedCache !== 'preserve'
      || x.dispose.instanceOwned !== 'dispose_exactly_once'
      || x.dispose.unknownOwnership !== 'fail_closed_preserve') fail(`dispose_${x.id}`);
    if (!x.verification || x.verification.level !== VERIFICATION_LEVELS.DATA_DEFINITION
      || x.verification.loadVerified !== false
      || x.verification.renderVerified !== false
      || x.verification.judgmentVerified !== false
      || x.verification.numbersAreTestHypotheses !== true) fail(`verification_${x.id}`);
  }

  const lamp = items.find((x) => x && x.id === 'iron_street_lamp');
  if (!lamp || !isPlainObject(lamp.light)
    || lamp.light.colorRole !== 'warm_lantern'
    || !isFiniteNum(lamp.light.radiusM) || lamp.light.radiusM <= 0
    || !isFiniteNum(lamp.light.intensity) || lamp.light.intensity <= 0
    || !isFiniteNum(lamp.light.flickerAmp)
    || lamp.light.flickerAmp < 0 || lamp.light.flickerAmp >= 1) fail('lamp_light');

  const usedStd = new Set();
  for (const x of items) {
    if (x && Array.isArray(x.parts)) {
      for (const part of x.parts) {
        if (part && Array.isArray(part.stdCodes)) part.stdCodes.forEach((c) => usedStd.add(c));
      }
    }
  }
  if (STD_CODES.some((c) => !usedStd.has(c))) fail('std_coverage');

  return { ok: errors.length === 0, errors, verification: MODULE_VERIFICATION };
}

export function budgetSummary(tier) {
  if (tier !== 'desktop' && tier !== 'mobile') return null;
  return TOWN_PROPS.reduce((sum, x) => ({
    tris: sum.tris + x.budget[tier].tris,
    verts: sum.verts + x.budget[tier].verts,
    meshes: sum.meshes + x.budget[tier].meshes,
  }), { tris: 0, verts: 0, meshes: 0 });
}

// 배치 간격 데이터 검사만 수행한다. 실제 충돌 판정 검증이 아니다.
export function checkPlacementClearance(id, clearanceM) {
  const x = getTownProp(id);
  if (!x || !isFiniteNum(clearanceM) || clearanceM < 0) return null;
  return {
    ok: clearanceM >= x.placement.minClearanceM,
    requiredM: x.placement.minClearanceM,
    clearanceM,
    verification: MODULE_VERIFICATION,
  };
}

// 결정론 모션: 같은 (id,t,phase) → 같은 값. 오염/오버플로 시 null.
export function sampleMotion(id, t, phase = 0) {
  const x = getTownProp(id);
  if (!x || !isFiniteNum(t) || t < 0 || !isFiniteNum(phase)) return null;
  const { type, ampM, freqHz } = x.motion;
  if (type === 'none') return { type, offsetM: 0, lightScale: 1 };
  const angle = 2 * Math.PI * freqHz * t + phase;
  if (!Number.isFinite(angle)) return null;
  const s = Math.sin(angle);
  if (!Number.isFinite(s)) return null;
  if (type === 'lamp_flicker') {
    return { type, offsetM: 0, lightScale: 1 + x.light.flickerAmp * s };
  }
  const offsetM = ampM * s;
  if (!Number.isFinite(offsetM)) return null;
  return { type, offsetM, lightScale: 1 };
}

// dispose 계획: 공유 캐시 보존, 인스턴스 소유분만 정확히 1회, 미상/혼합 소유권은 보존.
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
