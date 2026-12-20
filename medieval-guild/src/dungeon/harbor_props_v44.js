// PP1 — 2막 항구 요새 해안·선착장 3D 환경 소품 키트 v4.4 (데이터 정의)
// OO3(2막 항구 요새)에 어울리는 목재 부두·계류 말뚝·통·밧줄·등대/화톳불 등
// 항구 소품 데이터 및 표준 생성 규격. 순수 ES module: DOM 없음,
// Math.random 없음. 수치는 테스트 가설이며 로드/렌더/판정 검증이 아니다
// (VERIFICATION_LEVELS 참조). 모바일 예산은 소품별로 명시하고, 모바일
// tris/verts/meshes가 데스크톱보다 커지지 않도록 검증한다.

export const VERIFICATION_LEVELS = Object.freeze({
  DATA_DEFINITION: 'data_definition', LOAD: 'load', RENDER: 'render', JUDGMENT: 'judgment',
});
export const MODULE_VERIFICATION = Object.freeze({
  level: VERIFICATION_LEVELS.DATA_DEFINITION,
  loadVerified: false, renderVerified: false, judgmentVerified: false,
  numbersAreTestHypotheses: true,
});

// v4.3 STD 재질 코드 8종 중 항구 소품이 쓰는 부분집합.
export const STD_CODES = Object.freeze([
  'DARK_IRON', 'GOLD_TRIM', 'WET_COBBLE', 'ANCIENT_STONE', 'PINE_WOOD', 'RUNE_GLOW', 'MOSS',
]);
export const EXISTING_SMOOTH_TAGS = Object.freeze(['kitRock', 'kitMoss', 'kitPine']);
export const NEW_SMOOTH_TAGS = Object.freeze(['kitWoodPlank', 'kitRopeCoil', 'kitBarrelStave']);
// 공통 상한: 모바일은 소품당 이 값을 넘을 수 없고 데스크톱도 넘지 않는다.
export const HARBOR_LIMITS = Object.freeze({
  desktopTris: 24000, desktopVerts: 18000, desktopMeshes: 32,
  mobileTris: 12000, mobileVerts: 9000, mobileMeshes: 24,
  maxParts: 24, maxFootprintM: 12, maxHeightM: 14,
  // footprintM은 전체 폭이다. 충돌 반경은 원칙적으로 폭의 절반을 넘지 않는다.
  // 별도 여유가 필요하면 collisionMarginException에 사유 코드를 명시해야 하며,
  // 그 경우에도 여유는 아래 상한과 footprint 절반 중 작은 쪽을 넘을 수 없다.
  maxCollisionMarginM: 0.5,
});
export const COLLISION_MARGIN_REASONS = Object.freeze([
  'gameplay_clearance', 'hazard_clearance',
]);

const DISPOSE = Object.freeze({
  sharedCache: 'preserve', instanceOwned: 'dispose_exactly_once',
  unknownOwnership: 'fail_closed_preserve',
});

function item(def) {
  return Object.freeze({
    originY: 0, dispose: DISPOSE, verification: MODULE_VERIFICATION, ...def,
    budget: Object.freeze({
      desktop: Object.freeze(def.budget.desktop),
      mobile: Object.freeze(def.budget.mobile),
    }),
    parts: Object.freeze([...def.parts]),
    stdCodes: Object.freeze([...def.stdCodes]),
    smoothTags: Object.freeze([...def.smoothTags]),
    newSmoothTags: Object.freeze([...(def.newSmoothTags || [])]),
    motion: Object.freeze({ deterministic: true, ...def.motion }),
    ...(def.light ? { light: Object.freeze({ ...def.light }) } : {}),
  });
}
const B = (desktop, mobile) => ({ desktop, mobile });
const T = (tris, verts, meshes) => ({ tris, verts, meshes });

export const HARBOR_PROPS = Object.freeze([
  item({
    id: 'wooden_pier_deck', nameKo: '목재 부두 상판', nameEn: 'Wooden Pier Deck',
    description: '4m 타일 목재 상판 + 말뚝 다리, 젖은 가장자리 그라데이션, seamless.',
    category: 'pier', footprintM: 4, heightM: 1.2, collisionRadiusM: 0,
    parts: ['deck_planks', 'support_piles', 'edge_beams'],
    budget: B(T(5200, 3800, 3), T(2600, 1900, 2)),
    stdCodes: ['PINE_WOOD', 'WET_COBBLE'], smoothTags: ['kitPine'], newSmoothTags: ['kitWoodPlank'],
    motion: { type: 'none', ampM: 0, freqHz: 0 },
  }),
  item({
    id: 'mooring_bollard', nameKo: '계류 말뚝', nameEn: 'Mooring Bollard',
    description: '주철 계류 말뚝 + 감긴 밧줄, 배 묶는 지점 표식.',
    category: 'mooring', footprintM: 0.7, heightM: 0.9, collisionRadiusM: 0.35,
    parts: ['bollard_body', 'rope_wrap', 'base_plate'],
    budget: B(T(1800, 1300, 3), T(950, 700, 2)),
    stdCodes: ['DARK_IRON'], smoothTags: [], newSmoothTags: ['kitRopeCoil'],
    motion: { type: 'none', ampM: 0, freqHz: 0 },
  }),
  item({
    id: 'salt_barrel', nameKo: '소금 통', nameEn: 'Salt Barrel',
    description: '쇠테 두른 소금 통, 뚜껑 위 소금 가루 힌트.',
    category: 'cargo', footprintM: 0.8, heightM: 1.0, collisionRadiusM: 0.4,
    parts: ['barrel_staves', 'iron_hoops', 'lid'],
    budget: B(T(2200, 1600, 3), T(1150, 850, 2)),
    stdCodes: ['PINE_WOOD', 'DARK_IRON'], smoothTags: ['kitPine'], newSmoothTags: ['kitBarrelStave'],
    motion: { type: 'none', ampM: 0, freqHz: 0 },
  }),
  item({
    id: 'crate_stack', nameKo: '상자 더미', nameEn: 'Crate Stack',
    description: '크기 다른 목재 상자 4개 + 소금 자루, 길목 차단용.',
    category: 'cargo', footprintM: 2.2, heightM: 1.8, collisionRadiusM: 1.0,
    parts: ['crate_large', 'crate_small', 'salt_sack', 'rope_lashing'],
    budget: B(T(4600, 3300, 4), T(2350, 1700, 3)),
    stdCodes: ['PINE_WOOD'], smoothTags: ['kitPine'], newSmoothTags: ['kitWoodPlank', 'kitRopeCoil'],
    motion: { type: 'none', ampM: 0, freqHz: 0 },
  }),
  item({
    id: 'rope_coil', nameKo: '밧줄 사리', nameEn: 'Rope Coil',
    description: '바닥에 감긴 밧줄 사리 + 풀린 끝자락, 충돌 없음.',
    category: 'mooring', footprintM: 1.0, heightM: 0.25, collisionRadiusM: 0,
    parts: ['coil_rings', 'loose_end'],
    budget: B(T(1500, 1100, 2), T(780, 580, 1)),
    stdCodes: [], smoothTags: [], newSmoothTags: ['kitRopeCoil'],
    motion: { type: 'none', ampM: 0, freqHz: 0 },
  }),
  item({
    id: 'gangplank', nameKo: '승선 발판', nameEn: 'Gangplank',
    description: '부두와 배를 잇는 경사 발판 + 가로 미끄럼 방지 턱.',
    category: 'pier', footprintM: 3.6, heightM: 0.9, collisionRadiusM: 0,
    parts: ['plank', 'anti_slip_ribs', 'side_rails'],
    budget: B(T(2800, 2000, 3), T(1450, 1050, 2)),
    stdCodes: ['PINE_WOOD'], smoothTags: ['kitPine'], newSmoothTags: ['kitWoodPlank'],
    motion: { type: 'creak_sway', ampM: 0.01, freqHz: 0.3 },
  }),
  item({
    id: 'harbor_lantern_post', nameKo: '항구 등불 기둥', nameEn: 'Harbor Lantern Post',
    description: '쇠 기둥 + 유리 등불, 따뜻한 점광 힌트(블룸은 엔진 담당).',
    category: 'light', footprintM: 0.6, heightM: 3.2, collisionRadiusM: 0.3,
    parts: ['post', 'lantern_cage', 'glass_core'],
    budget: B(T(2400, 1750, 3), T(1250, 920, 2)),
    stdCodes: ['DARK_IRON', 'GOLD_TRIM'], smoothTags: [],
    motion: { type: 'lantern_sway', ampM: 0.02, freqHz: 0.5 },
    light: { kind: 'point_hint', color: 'warm', intensity: 0.8, radiusM: 6, flickerAmp: 0.06 },
  }),
  item({
    id: 'beacon_brazier', nameKo: '신호 화톳불', nameEn: 'Beacon Brazier',
    description: '돌 받침 + 쇠 화로, 항로 신호 불꽃 파티클 힌트.',
    category: 'light', footprintM: 1.4, heightM: 1.6, collisionRadiusM: 0.7,
    parts: ['stone_base', 'iron_bowl', 'log_pile'],
    budget: B(T(3600, 2600, 3), T(1850, 1350, 2)),
    stdCodes: ['ANCIENT_STONE', 'DARK_IRON', 'RUNE_GLOW'], smoothTags: ['kitRock'],
    motion: { type: 'flame_flicker', ampM: 0.05, freqHz: 1.4 },
    light: { kind: 'point_hint', color: 'flame', intensity: 1.2, radiusM: 9, flickerAmp: 0.18 },
  }),
  item({
    id: 'fishing_net_rack', nameKo: '그물 건조대', nameEn: 'Fishing Net Rack',
    description: '목재 틀에 걸린 그물 + 부표, 바람에 결정론 흔들림.',
    category: 'cargo', footprintM: 2.6, heightM: 2.0, collisionRadiusM: 0.9,
    parts: ['frame_posts', 'net_mesh', 'floats'],
    budget: B(T(4100, 3000, 3), T(2100, 1550, 2)),
    stdCodes: ['PINE_WOOD', 'MOSS'], smoothTags: ['kitPine', 'kitMoss'], newSmoothTags: ['kitRopeCoil'],
    motion: { type: 'wind_sway', ampM: 0.04, freqHz: 0.6 },
  }),
  item({
    id: 'ship_anchor', nameKo: '닻', nameEn: 'Ship Anchor',
    description: '부두에 세워 둔 대형 닻 + 사슬, 금속 이방성 반사 대상.',
    category: 'mooring', footprintM: 1.8, heightM: 2.4, collisionRadiusM: 0.8,
    parts: ['shank', 'arms_flukes', 'chain'],
    budget: B(T(4800, 3500, 3), T(2450, 1800, 2)),
    stdCodes: ['DARK_IRON', 'MOSS'], smoothTags: ['kitMoss'],
    motion: { type: 'none', ampM: 0, freqHz: 0 },
  }),
]);
export const HARBOR_PROP_IDS = Object.freeze(HARBOR_PROPS.map((x) => x.id));
const EXPECTED_CATEGORY = Object.freeze(Object.fromEntries(HARBOR_PROPS.map((x) => [x.id, x.category])));
const BY_ID = new Map(HARBOR_PROPS.map((x) => [x.id, x]));

const isFin = (v) => typeof v === 'number' && Number.isFinite(v);
const isPosInt = (v) => Number.isInteger(v) && v > 0;
const isNonEmptyStr = (v) => typeof v === 'string' && v.trim().length > 0;

// 접근자 속성은 읽지 않는다: 정상 데이터 속성만 복사한 스냅샷으로 검증한다.
function dataSnapshot(v, seen = new WeakMap()) {
  if (!v || typeof v !== 'object') return v;
  if (seen.has(v)) return seen.get(v);
  let out;
  try {
    if (Array.isArray(v)) {
      out = new Array(v.length);
      seen.set(v, out);
      for (let i = 0; i < v.length; i++) {
        const d = Object.getOwnPropertyDescriptor(v, i);
        out[i] = d && 'value' in d ? dataSnapshot(d.value, seen) : undefined;
      }
      return out;
    }
    out = {};
    seen.set(v, out);
    for (const k of Object.keys(v)) {
      const d = Object.getOwnPropertyDescriptor(v, k);
      out[k] = d && 'value' in d ? dataSnapshot(d.value, seen) : undefined;
    }
    return out;
  } catch { return undefined; }
}
function isDenseArray(v) {
  if (!Array.isArray(v)) return false;
  for (let i = 0; i < v.length; i++) {
    const d = Object.getOwnPropertyDescriptor(v, i);
    if (!d || !('value' in d)) return false;
  }
  return true;
}
function isPlainData(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  try {
    const p = Object.getPrototypeOf(v);
    return p === Object.prototype || p === null;
  } catch { return false; }
}

export function getHarborProp(id) {
  return typeof id === 'string' && BY_ID.has(id) ? BY_ID.get(id) : null;
}

export function validateHarborProps(items = HARBOR_PROPS) {
  const errors = [];
  const fail = (e) => errors.push(e);
  if (!isDenseArray(items)) {
    return { ok: false, errors: ['not_dense_array'], verification: MODULE_VERIFICATION };
  }
  const snap = dataSnapshot(items);
  if (!Array.isArray(snap)) {
    return { ok: false, errors: ['snapshot_failed'], verification: MODULE_VERIFICATION };
  }
  const seen = new Set();
  snap.forEach((x, idx) => {
    if (!isPlainData(x)) { fail(`item_not_plain_${idx}`); return; }
    const tag = isNonEmptyStr(x.id) ? x.id : `idx${idx}`;
    if (!isNonEmptyStr(x.id) || !HARBOR_PROP_IDS.includes(x.id)) fail(`bad_id_${tag}`);
    else if (seen.has(x.id)) fail(`duplicate_id_${x.id}`);
    else seen.add(x.id);
    if (EXPECTED_CATEGORY[x.id] && x.category !== EXPECTED_CATEGORY[x.id]) fail(`category_${tag}`);
    for (const f of ['nameKo', 'nameEn', 'description']) {
      if (!isNonEmptyStr(x[f])) fail(`${f}_${tag}`);
    }
    if (!isFin(x.footprintM) || x.footprintM <= 0 || x.footprintM > HARBOR_LIMITS.maxFootprintM) fail(`footprint_${tag}`);
    if (!isFin(x.heightM) || x.heightM <= 0 || x.heightM > HARBOR_LIMITS.maxHeightM) fail(`height_${tag}`);
    // footprintM=전체 폭이므로 반경 상한은 절반이다(예: 폭 0.7m 말뚝 반경 0.7m=지름 1.4m 거부).
    // 예외는 collisionMarginException { marginM, reasonCode } 명시 시에만 허용한다.
    {
      const half = isFin(x.footprintM) ? x.footprintM / 2 : NaN;
      let marginM = 0;
      let marginOk = true;
      if (x.collisionMarginException !== undefined) {
        const ex = x.collisionMarginException;
        if (!isPlainData(ex) || !isFin(ex.marginM) || ex.marginM <= 0
          || ex.marginM > HARBOR_LIMITS.maxCollisionMarginM
          || !isFin(half) || ex.marginM > half
          || !COLLISION_MARGIN_REASONS.includes(ex.reasonCode)) {
          marginOk = false;
        } else {
          marginM = ex.marginM;
        }
      }
      if (!marginOk || !isFin(x.collisionRadiusM) || x.collisionRadiusM < 0
        || !isFin(half) || x.collisionRadiusM > half + marginM
        // 예외를 선언했으면 실제로 절반을 넘는 반경이어야 한다(불필요한 예외 거부).
        || (marginM > 0 && x.collisionRadiusM <= half)) {
        fail(`collision_${tag}`);
      }
    }
    if (x.originY !== 0) fail(`originY_${tag}`);
    if (!isDenseArray(x.parts) || x.parts.length === 0 || x.parts.length > HARBOR_LIMITS.maxParts
      || x.parts.some((p) => !isNonEmptyStr(p)) || new Set(x.parts).size !== x.parts.length) fail(`parts_${tag}`);
    if (!isDenseArray(x.stdCodes) || x.stdCodes.some((c) => !STD_CODES.includes(c))
      || new Set(x.stdCodes).size !== x.stdCodes.length) fail(`std_${tag}`);
    if (!isDenseArray(x.smoothTags) || x.smoothTags.some((t) => !EXISTING_SMOOTH_TAGS.includes(t))) fail(`smooth_${tag}`);
    if (!isDenseArray(x.newSmoothTags) || x.newSmoothTags.some((t) => !NEW_SMOOTH_TAGS.includes(t))) fail(`new_smooth_${tag}`);
    // 예산: desktop/mobile 모두 양의 정수, 공통 상한 이내, mobile <= desktop (축별).
    const b = x.budget;
    if (!isPlainData(b) || !isPlainData(b.desktop) || !isPlainData(b.mobile)) { fail(`budget_${tag}`); }
    else {
      for (const axis of ['tris', 'verts', 'meshes']) {
        const d = b.desktop[axis]; const m = b.mobile[axis];
        if (!isPosInt(d) || !isPosInt(m)) { fail(`budget_${axis}_${tag}`); continue; }
        const capD = HARBOR_LIMITS[`desktop${axis[0].toUpperCase()}${axis.slice(1)}`];
        const capM = HARBOR_LIMITS[`mobile${axis[0].toUpperCase()}${axis.slice(1)}`];
        if (d > capD) fail(`desktop_over_cap_${axis}_${tag}`);
        if (m > capM) fail(`mobile_over_cap_${axis}_${tag}`);
        if (m > d) fail(`mobile_gt_desktop_${axis}_${tag}`);
      }
    }
    const mo = x.motion;
    if (!isPlainData(mo) || mo.deterministic !== true || !isNonEmptyStr(mo.type)
      || !isFin(mo.ampM) || mo.ampM < 0 || mo.ampM > 1
      || !isFin(mo.freqHz) || mo.freqHz < 0 || mo.freqHz > 10) fail(`motion_${tag}`);
    if (x.light !== undefined) {
      const l = x.light;
      if (!isPlainData(l) || l.kind !== 'point_hint' || !isNonEmptyStr(l.color)
        || !isFin(l.intensity) || l.intensity <= 0 || l.intensity > 4
        || !isFin(l.radiusM) || l.radiusM <= 0 || l.radiusM > 30
        || !isFin(l.flickerAmp) || l.flickerAmp < 0 || l.flickerAmp > 1) fail(`light_${tag}`);
    }
    const dp = x.dispose;
    if (!isPlainData(dp) || dp.sharedCache !== 'preserve'
      || dp.instanceOwned !== 'dispose_exactly_once'
      || dp.unknownOwnership !== 'fail_closed_preserve') fail(`dispose_${tag}`);
  });
  for (const id of HARBOR_PROP_IDS) if (!seen.has(id)) fail(`missing_${id}`);
  return { ok: errors.length === 0, errors, verification: MODULE_VERIFICATION };
}

export function selectBudget(id, mobile = false) {
  const p = getHarborProp(id);
  if (!p || typeof mobile !== 'boolean') return null;
  return mobile ? p.budget.mobile : p.budget.desktop;
}

// 결정론 모션 샘플: 같은 (id,t,phase)는 항상 같은 값. 비유한 입력은 null.
export function sampleMotion(id, t, phase = 0) {
  const p = getHarborProp(id);
  if (!p || !isFin(t) || !isFin(phase)) return null;
  const { type, ampM, freqHz } = p.motion;
  if (type === 'none' || ampM === 0) return Object.freeze({ offsetM: 0, flicker: 0 });
  const angle = 2 * Math.PI * freqHz * t + phase;
  if (!Number.isFinite(angle)) return null;
  const s = Math.sin(angle);
  const offsetM = ampM * s;
  const flicker = p.light ? p.light.flickerAmp * (0.5 + 0.5 * s) : 0;
  if (!Number.isFinite(offsetM) || !Number.isFinite(flicker)) return null;
  return Object.freeze({ offsetM, flicker });
}

// dispose 계획: 공유 캐시는 보존, 인스턴스 소유분만 정확히 1회 해제.
// 동일 id에 shared/unknown이 섞이면 순서와 무관하게 보존(fail-closed).
export function planDispose(resources) {
  if (!isDenseArray(resources)) return null;
  const snap = dataSnapshot(resources);
  if (!Array.isArray(snap)) return null;
  const byId = new Map();
  for (const r of snap) {
    if (!isPlainData(r) || !isNonEmptyStr(r.id)
      || !['instance', 'shared', 'unknown'].includes(r.ownership)) return null;
    const prev = byId.get(r.id);
    if (!prev || prev === 'instance') byId.set(r.id, r.ownership);
  }
  const dispose = []; const preserve = [];
  for (const [id, ownership] of byId) {
    (ownership === 'instance' ? dispose : preserve).push(id);
  }
  return Object.freeze({
    dispose: Object.freeze(dispose.sort()),
    preserve: Object.freeze(preserve.sort()),
  });
}
