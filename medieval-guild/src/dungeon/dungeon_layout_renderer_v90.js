// dungeon_layout_renderer_v90.js — 《다크 솔트》 v9.0 멀티룸 던전 레이아웃 렌더러(독립 모듈)
// ════════════════════════════════════════════════════════════════════════════
// dungeon_layout_v90.js 의 컴파일된 레이아웃(rooms/walkRects/polygon/colliders/
// pillars/arches/props/exit)을 받아
//   ① 순수 지오메트리 플랜(planDungeonGeometry) — THREE 없이 결정론적으로 생성·검증 가능
//   ② 선택적 THREE 씬 생성(createDungeonRenderer) — THREE 는 deps 로 주입, import 0
//   ③ 컷어웨이/X-ray 제한 적용 — 알려진 id 만, 개수 상한, 값 클램프, tall_back 은
//      실제 occluder 증거가 있을 때만, 적용 해제 시 standing 상태로 복원.
//      실루엣은 호스트 재질을 절대 변형하지 않는다: 메시별 owned clone 으로 교체하고
//      exact mesh+material identity 를 확인한 뒤에만 복원/재바인딩한다(공유 재질·재질
//      배열·그룹·스킨 메시 포함). update 는 near/active/engaged/LOS allowlist 를
//      리포트 전·후 모두 강제한다(dormant/vault/far/미자격 액터 노출 금지).
//   ④ swept CCD 원형 이동(moveCircle/sweptMoveCircle) — 벽 캡슐·기둥 원에 대한
//      연속 충돌(TOI) + bounded substeps + 슬라이드. 최종 위치뿐 아니라 전체 궤적과
//      resolve 점프 구간까지 검증하며, 장벽을 건너는 점프는 거부하고 마지막 유효
//      위치에서 정지한다(fail-closed).
//   ⑤ dispose 멱등 — 이 렌더러가 만든 geometry/material/실루엣 clone 만 해제하고,
//      호스트 자원(액터 재질·지오메트리·그룹에 호스트가 넣은 자식)은 해제하지 않는다.
//   ※ #624 통합본: 후보 필터(filterSilhouetteCandidates)와 owned 실루엣 교체를 흡수하고
//     #622 의 분석적 CCD·플랜·API 를 단일 유지본으로 삼는다(#624 API 는 채택하지 않음).
// 를 제공한다.
//
//  ■ 계약
//    · import 0 · DOM/전역 접근 0 · 레이아웃 원본 무수정(읽기만) · 본편 파일 무수정.
//    · 모든 공개 함수는 잘못된 입력에 예외를 던지지 않고 { ok:false, ... } 로 fail-closed.
//      (THREE 생성 도중 실패하면 이미 만든 리소스를 전부 해제하고 부분 그룹을 반환하지 않는다.)
//    · 스폰 마커는 기본 비표시(위치 노출 방지) — opts.includeSpawnMarkers === true 일 때만.
//    · hidden 아치는 기본 비표시 — opts.revealHidden === true 일 때만 표시.
//    · 좌표계는 레이아웃과 동일: XZ 미터, +z = 남쪽, Y = 위. 벽 박스는 안쪽 면이
//      콜라이더 세그먼트에 정확히 닿도록 바깥쪽(-법선)으로 두께/2 만큼 오프셋한다.
//
//  ■ 사용 예 (호스트 배선)
//    import { getFloorLayout, isWalkable, resolveCircleCollision, getOccludedActors }
//      from './dungeon_layout_v90.js';
//    import { createDungeonRenderer } from './dungeon_layout_renderer_v90.js';
//    const r = createDungeonRenderer({ THREE, layout: getFloorLayout(1),
//      deps: { isWalkable, resolveCircleCollision, getOccludedActors } });
//    if (r.ok) { scene.add(r.group); r.update(camPos, playerPos, activeMonsters, actorMeshes); }
//    const mv = r.moveCircle(playerPos, deltaXZ, 0.5); // mv.ok 일 때만 위치 반영
//    r.dispose(); // 멱등
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'dungeon_layout_renderer_v90';
export const MODULE_VERSION = '90.1.0';

/** 하드 상한 — opts 로 낮출 수는 있어도 이 값을 넘길 수 없다(자원/프레임 예산 보호). */
export const HARD_LIMITS = Object.freeze({
  maxWalls: 256,
  maxPillars: 128,
  maxArches: 128,
  maxFloorRects: 512,
  maxProps: 128,
  maxMeshes: 1024,
  maxActors: 64,
  maxCutaway: 64,
  maxSilhouettes: 32,
  maxSubsteps: 128,
  maxSlides: 4,
  maxPolygonPoints: 64,
  maxSpawnPoints: 256,
  maxActorScan: 512,
  maxOccluders: 256,
  maxSilhouetteMeshes: 64,
  maxPathSamples: 4096,
});
export const DEFAULT_LIMITS = Object.freeze({
  maxWalls: 256,
  maxPillars: 128,
  maxArches: 128,
  maxFloorRects: 512,
  maxProps: 128,
  maxMeshes: 1024,
  maxActors: 64,
  maxCutaway: 48,
  maxSilhouettes: 24,
  maxSubsteps: 64,
  maxSlides: 3,
  maxPolygonPoints: 64,
  maxSpawnPoints: 256,
  maxActorScan: 512,
  maxOccluders: 256,
  maxSilhouetteMeshes: 64,
  maxPathSamples: 4096,
});

/** 컷어웨이/X-ray 값 허용 범위 — 가이드가 무엇이든 이 밖으로는 나가지 않는다. */
export const CUTAWAY_CLAMP = Object.freeze({
  minOpacity: 0.12, maxOpacity: 1,
  minHeightScale: 0.2, maxHeightScale: 1,
});
export const XRAY_CLAMP = Object.freeze({
  minOpacity: 0.15, maxOpacity: 0.75,
  minRenderOrder: 0, maxRenderOrder: 50,
  outlineColor: 0xff7a3c, // SILHOUETTE_GUIDE 와 동일
});

/**
 * 실루엣 allowlist 하드 상한 — opts 로 낮출 수는 있어도 넘길 수 없다.
 * 자격(전부 충족): 명시적 engaged/aggro/inCombat 중 하나가 true 이거나
 * active===true && visible===true. alive/active/visible 미지정만으로는 자격이 없다.
 * dormant/hidden/vault/dead 계열 플래그는 자격을 무효화한다.
 */
export const SILHOUETTE_LIMITS = Object.freeze({
  maxPlayerDistance: 18,   // m — 플레이어로부터 이보다 먼 액터는 실루엣 금지
  maxCameraDistance: 60,   // m — 카메라 거리 상한
  maxFovDeg: 110,          // 카메라→플레이어 축 기준 전체 시야각 상한
  maxMeshesPerActor: 64,   // 액터 루트 순회 메시 상한(초과 시 전체 거부)
  maxDepth: 32,            // 액터 루트 순회 깊이 상한
});

const EPS = 1e-9;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round4 = (v) => Math.round(v * 1e4) / 1e4;
const fail = (errors, extra) => Object.assign({ ok: false, errors: Array.isArray(errors) ? errors : [String(errors)] }, extra || {});

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const k of Object.keys(o)) deepFreeze(o[k]);
  }
  return o;
}

/* ════════════════════════════════════════════════════════════════════════
   1. 옵션·한계 정규화 (fail-closed: 숫자가 아닌 값이 오면 거부)
   ════════════════════════════════════════════════════════════════════════ */
function normalizeLimits(raw) {
  const limits = {};
  for (const k of Object.keys(DEFAULT_LIMITS)) {
    let v = DEFAULT_LIMITS[k];
    if (raw !== undefined) {
      if (!isObj(raw)) return { error: 'limits must be an object' };
      if (raw[k] !== undefined) {
        if (!isNum(raw[k]) || raw[k] < 0) return { error: `limits.${k} must be a finite number >= 0` };
        v = Math.floor(raw[k]);
      }
    }
    limits[k] = clamp(v, 0, HARD_LIMITS[k]);
  }
  return { limits: Object.freeze(limits) };
}

const OPTION_SPEC = Object.freeze({
  wallHeight: { def: 3.2, lo: 0.5, hi: 8 },
  wallThickness: { def: 0.36, lo: 0.1, hi: 0.8 },
  pillarHeight: { def: 3.2, lo: 0.5, hi: 8 },
  archHeight: { def: 2.7, lo: 1.2, hi: 6 },
  archPostWidth: { def: 0.36, lo: 0.12, hi: 0.8 },
  floorThickness: { def: 0.24, lo: 0.02, hi: 1 },
  floorY: { def: 0, lo: -4, hi: 4 },
});
function normalizeOptions(raw) {
  if (raw !== undefined && !isObj(raw)) return { error: 'options must be an object' };
  const o = raw || {};
  const out = {};
  for (const k of Object.keys(OPTION_SPEC)) {
    const spec = OPTION_SPEC[k];
    if (o[k] === undefined) { out[k] = spec.def; continue; }
    if (!isNum(o[k])) return { error: `options.${k} must be a finite number` };
    out[k] = clamp(o[k], spec.lo, spec.hi);
  }
  out.includeProps = o.includeProps !== false;
  out.includeExitMarker = o.includeExitMarker !== false;
  out.includeSpawnMarkers = o.includeSpawnMarkers === true; // 기본 비표시
  out.revealHidden = o.revealHidden === true;               // 기본 비표시
  const lim = normalizeLimits(o.limits);
  if (lim.error) return lim;
  out.limits = lim.limits;
  return { options: Object.freeze(out) };
}

/* ════════════════════════════════════════════════════════════════════════
   2. 레이아웃 검증 — 플랜을 만들기 전에 전부 검사, 하나라도 어긋나면 전체 거부
   ════════════════════════════════════════════════════════════════════════ */
const MAX_COORD = 1000; // 좌표/크기 하드 상한 — 유한하지만 거대한 값의 지오메트리 폭발 방지
const boundedCoord = (v) => isNum(v) && Math.abs(v) <= MAX_COORD;

export function validateLayoutForRender(layout, limits) {
  // 직접 호출 시에도 limits 가 하드 상한을 넘지 못하게 클램프한다.
  const lim = {};
  for (const k of Object.keys(DEFAULT_LIMITS)) {
    const raw = limits && isObj(limits) && isNum(limits[k]) ? Math.floor(limits[k]) : DEFAULT_LIMITS[k];
    lim[k] = clamp(raw, 0, HARD_LIMITS[k]);
  }
  const errors = [];
  const pushErr = (e) => { if (errors.length < 64) errors.push(e); };
  if (!isObj(layout)) return { ok: false, errors: ['layout must be an object'] };
  for (const key of ['colliders', 'pillars', 'arches', 'walkRects']) {
    if (!Array.isArray(layout[key])) pushErr(`layout.${key} must be an array`);
  }
  if (errors.length) return { ok: false, errors };
  // ── 1단계: 길이만으로 하드 상한 선검증 — 항목 순회/할당 전에 거부한다(DoS 방지).
  const lengthChecks = [
    ['walls', layout.colliders.length, lim.maxWalls],
    ['pillars', layout.pillars.length, lim.maxPillars],
    ['arches', layout.arches.length, lim.maxArches],
    ['floorRects', layout.walkRects.length, lim.maxFloorRects],
  ];
  if (layout.props !== undefined) {
    if (!Array.isArray(layout.props)) pushErr('layout.props must be an array');
    else lengthChecks.push(['props', layout.props.length, lim.maxProps]);
  }
  if (layout.spawnPoints !== undefined) {
    if (!Array.isArray(layout.spawnPoints)) pushErr('layout.spawnPoints must be an array');
    else lengthChecks.push(['spawnPoints', layout.spawnPoints.length, lim.maxSpawnPoints]);
  }
  if (layout.polygon !== null && layout.polygon !== undefined) {
    if (!Array.isArray(layout.polygon)) pushErr('layout.polygon must be an array or null');
    else lengthChecks.push(['polygonPoints', layout.polygon.length, lim.maxPolygonPoints]);
  }
  for (const [name, len, cap] of lengthChecks) {
    if (len > cap) pushErr(`${name} ${len} > limit ${cap}`);
  }
  if (errors.length) return { ok: false, errors };
  // ── 2단계: 항목 검증(이미 상한 이내임이 보장됨)
  if (layout.colliders.length === 0) pushErr('layout.colliders must not be empty');
  if (layout.walkRects.length === 0 && !layout.polygon) pushErr('layout has no floor geometry');
  if (!isObj(layout.playerStart) || !boundedCoord(layout.playerStart.x) || !boundedCoord(layout.playerStart.z)) {
    pushErr('layout.playerStart must have finite bounded x/z');
  }
  const seen = new Set();
  const claimId = (kind, id) => {
    if (typeof id !== 'string' || id.length === 0 || id.length > 128) { pushErr(`${kind} id must be a non-empty string`); return; }
    const key = kind + ':' + id;
    if (seen.has(key)) pushErr(`duplicate ${kind} id ${id}`);
    seen.add(key);
  };
  for (const w of layout.colliders) {
    if (!isObj(w)) { pushErr('wall must be an object'); continue; }
    claimId('wall', w.id);
    if (![w.x1, w.z1, w.x2, w.z2].every(boundedCoord) || ![w.nx, w.nz].every(isNum)) { pushErr(`wall ${w.id} has non-finite geometry`); continue; }
    if (Math.hypot(w.x2 - w.x1, w.z2 - w.z1) <= 1e-6) pushErr(`wall ${w.id} has zero length`);
    const nl = Math.hypot(w.nx, w.nz);
    if (Math.abs(nl - 1) > 0.01) pushErr(`wall ${w.id} normal is not unit (${round4(nl)})`);
    if (!['low_south', 'side', 'tall_back'].includes(w.cutawayRole)) pushErr(`wall ${w.id} cutawayRole invalid`);
  }
  for (const p of layout.pillars) {
    if (!isObj(p)) { pushErr('pillar must be an object'); continue; }
    claimId('pillar', p.id);
    if (!boundedCoord(p.x) || !boundedCoord(p.z) || !isNum(p.r) || p.r <= 0 || p.r > 10) pushErr(`pillar ${p.id} has invalid x/z/r`);
  }
  for (const a of layout.arches) {
    if (!isObj(a)) { pushErr('arch must be an object'); continue; }
    claimId('arch', a.id);
    if (!boundedCoord(a.x) || !boundedCoord(a.z) || !isNum(a.width) || a.width <= 0 || a.width > 50) pushErr(`arch ${a.id} has invalid x/z/width`);
    if (a.orientation !== 'x' && a.orientation !== 'z') pushErr(`arch ${a.id} orientation must be x|z`);
  }
  for (const r of layout.walkRects) {
    if (!isObj(r) || ![r.x1, r.z1, r.x2, r.z2].every(boundedCoord) || r.x2 <= r.x1 || r.z2 <= r.z1) {
      pushErr('walkRect has invalid bounds');
    }
  }
  if (Array.isArray(layout.polygon)) {
    if (layout.polygon.length < 3
      || !layout.polygon.every((pt) => Array.isArray(pt) && boundedCoord(pt[0]) && boundedCoord(pt[1]))) {
      pushErr('layout.polygon must be >= 3 finite bounded [x,z] points or null');
    }
  }
  if (Array.isArray(layout.props)) {
    for (const p of layout.props) {
      if (!isObj(p)) { pushErr('prop must be an object'); continue; }
      claimId('prop', p.id);
      if (!boundedCoord(p.x) || !boundedCoord(p.z)) pushErr(`prop ${p.id} has invalid x/z`);
    }
  }
  if (Array.isArray(layout.spawnPoints)) {
    for (const sp of layout.spawnPoints) {
      if (!isObj(sp) || !boundedCoord(sp.x) || !boundedCoord(sp.z)) pushErr('spawnPoint has invalid x/z');
    }
  }
  if (layout.exit !== undefined && layout.exit !== null
    && (!isObj(layout.exit) || !boundedCoord(layout.exit.x) || !boundedCoord(layout.exit.z))) {
    pushErr('layout.exit must have finite bounded x/z or be null');
  }
  return errors.length ? { ok: false, errors } : { ok: true, errors: [] };
}

/* ════════════════════════════════════════════════════════════════════════
   3. 지오메트리 플랜 — 순수·결정론·동결. THREE 없이도 개수/변환/예산 검증 가능.
   entry: { kind, id, shape:'box'|'cylinder'|'polygon', position{x,y,z},
            rotationY, scale{x,y,z}, materialKey, visible,
            cutawayRole?, standing{opacity,heightScale}, baseHeight? }
   ════════════════════════════════════════════════════════════════════════ */
const MATERIAL_SPECS = Object.freeze({
  floor: Object.freeze({ color: 0x3a3f4a, roughness: 0.95, metalness: 0.0 }),
  floor_arena: Object.freeze({ color: 0x4a3a3f, roughness: 0.95, metalness: 0.0 }),
  wall_low_south: Object.freeze({ color: 0x5a5348, roughness: 0.9, metalness: 0.0 }),
  wall_side: Object.freeze({ color: 0x655c4e, roughness: 0.9, metalness: 0.0 }),
  wall_tall_back: Object.freeze({ color: 0x706552, roughness: 0.9, metalness: 0.0 }),
  pillar: Object.freeze({ color: 0x7a6f5c, roughness: 0.85, metalness: 0.0 }),
  arch: Object.freeze({ color: 0x8a7a5a, roughness: 0.8, metalness: 0.05 }),
  prop: Object.freeze({ color: 0x6e5a3e, roughness: 0.85, metalness: 0.0 }),
  exit: Object.freeze({ color: 0x3f7a5a, roughness: 0.6, metalness: 0.1, emissive: 0x123626 }),
  spawn: Object.freeze({ color: 0xa03a2e, roughness: 0.6, metalness: 0.0, emissive: 0x360f0a }),
});

function clampGuide(g, fallback) {
  const src = isObj(g) ? g : fallback;
  return Object.freeze({
    opacity: clamp(isNum(src.opacity) ? src.opacity : fallback.opacity, CUTAWAY_CLAMP.minOpacity, CUTAWAY_CLAMP.maxOpacity),
    heightScale: clamp(isNum(src.heightScale) ? src.heightScale : fallback.heightScale, CUTAWAY_CLAMP.minHeightScale, CUTAWAY_CLAMP.maxHeightScale),
  });
}
// 상시(standing) 가이드: low_south 만 상시 컷어웨이, side/pillar/tall_back 은 가려질 때만.
function standingGuideFor(kind, role, guide) {
  if (kind === 'wall' && role === 'low_south') return clampGuide(guide, { opacity: 0.22, heightScale: 0.35 });
  return Object.freeze({ opacity: 1, heightScale: 1 });
}

export function planDungeonGeometry(layout, rawOptions) {
  const norm = normalizeOptions(rawOptions);
  if (norm.error) return fail([norm.error], { plan: null });
  const opts = norm.options;
  const v = validateLayoutForRender(layout, opts.limits);
  if (!v.ok) return fail(v.errors, { plan: null });

  // 총 메시 수를 entries 할당 전에 선계산해 상한 초과를 먼저 거부한다.
  const plannedMeshes = layout.walkRects.length
    + (layout.polygon ? 1 : 0)
    + layout.colliders.length
    + layout.pillars.length
    + layout.arches.length * 3
    + (opts.includeProps && Array.isArray(layout.props) ? layout.props.length : 0)
    + (opts.includeExitMarker && isObj(layout.exit) ? 1 : 0)
    + (opts.includeSpawnMarkers && Array.isArray(layout.spawnPoints) ? layout.spawnPoints.length : 0);
  if (plannedMeshes > opts.limits.maxMeshes) {
    return fail([`planned meshes ${plannedMeshes} > limit ${opts.limits.maxMeshes}`], { plan: null });
  }

  const entries = [];
  const push = (e) => entries.push(Object.freeze(e));

  // 바닥 — walkRects 합집합(겹침 허용: 같은 재질·같은 높이, z-fighting 은 호스트 재질 polygonOffset 몫)
  layout.walkRects.forEach((r, i) => {
    push({
      kind: 'floor', id: `floor_rect_${i}`, shape: 'box', materialKey: 'floor', visible: true,
      position: { x: round4((r.x1 + r.x2) / 2), y: round4(opts.floorY - opts.floorThickness / 2), z: round4((r.z1 + r.z2) / 2) },
      rotationY: 0,
      scale: { x: round4(r.x2 - r.x1), y: opts.floorThickness, z: round4(r.z2 - r.z1) },
    });
  });
  if (layout.polygon) {
    push({
      kind: 'floor', id: 'floor_polygon', shape: 'polygon', materialKey: 'floor_arena', visible: true,
      position: { x: 0, y: round4(opts.floorY), z: 0 }, rotationY: 0, scale: { x: 1, y: 1, z: 1 },
      points: layout.polygon.map((p) => [round4(p[0]), round4(p[1])]),
    });
  }

  // 벽 — 안쪽 면이 콜라이더에 닿도록 바깥쪽 오프셋, rotationY 로 세그먼트 방향 정렬
  for (const w of layout.colliders) {
    const dx = w.x2 - w.x1, dz = w.z2 - w.z1;
    const len = Math.hypot(dx, dz);
    const standing = standingGuideFor('wall', w.cutawayRole, w.cutaway);
    push({
      kind: 'wall', id: w.id, shape: 'box', materialKey: `wall_${w.cutawayRole}`, visible: true,
      cutawayRole: w.cutawayRole, facing: typeof w.facing === 'string' ? w.facing : null,
      polygonEdge: w.polygonEdge === true,
      position: {
        x: round4((w.x1 + w.x2) / 2 - w.nx * (opts.wallThickness / 2)),
        y: round4(opts.floorY + (opts.wallHeight * standing.heightScale) / 2),
        z: round4((w.z1 + w.z2) / 2 - w.nz * (opts.wallThickness / 2)),
      },
      rotationY: round4(-Math.atan2(dz, dx)),
      scale: { x: round4(len), y: round4(opts.wallHeight * standing.heightScale), z: opts.wallThickness },
      baseHeight: opts.wallHeight, floorY: opts.floorY, standing,
      segment: { x1: w.x1, z1: w.z1, x2: w.x2, z2: w.z2, nx: w.nx, nz: w.nz },
    });
  }

  // 기둥 — 단위 실린더 스케일
  for (const p of layout.pillars) {
    const standing = standingGuideFor('pillar', 'pillar', p.cutaway);
    push({
      kind: 'pillar', id: p.id, shape: 'cylinder', materialKey: 'pillar', visible: true,
      cutawayRole: 'pillar', roomId: typeof p.roomId === 'string' ? p.roomId : null,
      position: { x: p.x, y: round4(opts.floorY + opts.pillarHeight / 2), z: p.z },
      rotationY: 0, scale: { x: p.r, y: opts.pillarHeight, z: p.r },
      baseHeight: opts.pillarHeight, floorY: opts.floorY, standing,
      circle: { x: p.x, z: p.z, r: p.r },
    });
  }

  // 아치 — 기둥 2 + 상인방 1. hidden 은 기본 비표시(플랜에는 남겨 예산/검증 가능).
  for (const a of layout.arches) {
    const visible = a.hidden !== true || opts.revealHidden;
    const alongX = a.orientation === 'x';
    const half = a.width / 2;
    const postH = opts.archHeight;
    for (const side of [-1, 1]) {
      push({
        kind: 'arch_post', id: `${a.id}#post${side < 0 ? 'L' : 'R'}`, archId: a.id, shape: 'box',
        materialKey: 'arch', visible, hidden: a.hidden === true,
        position: {
          x: round4(a.x + (alongX ? side * half : 0)),
          y: round4(opts.floorY + postH / 2),
          z: round4(a.z + (alongX ? 0 : side * half)),
        },
        rotationY: 0,
        scale: { x: opts.archPostWidth, y: postH, z: opts.archPostWidth },
      });
    }
    push({
      kind: 'arch_lintel', id: `${a.id}#lintel`, archId: a.id, shape: 'box',
      materialKey: 'arch', visible, hidden: a.hidden === true,
      position: { x: a.x, y: round4(opts.floorY + postH + opts.archPostWidth / 2), z: a.z },
      rotationY: alongX ? 0 : round4(Math.PI / 2),
      scale: { x: round4(a.width + opts.archPostWidth * 2), y: opts.archPostWidth, z: opts.archPostWidth * 1.4 },
    });
  }

  // 소품/출구/스폰 마커
  if (opts.includeProps && Array.isArray(layout.props)) {
    for (const p of layout.props) {
      const r = isNum(p.r) && p.r > 0 ? clamp(p.r, 0.1, 4) : 0.6;
      push({
        kind: 'prop', id: p.id, propKind: typeof p.kind === 'string' ? p.kind : 'prop',
        shape: 'cylinder', materialKey: 'prop', visible: true,
        position: { x: p.x, y: round4(opts.floorY + 0.45), z: p.z },
        rotationY: 0, scale: { x: r, y: 0.9, z: r },
      });
    }
  }
  if (opts.includeExitMarker && isObj(layout.exit) && isNum(layout.exit.x) && isNum(layout.exit.z)) {
    const r = isNum(layout.exit.radius) && layout.exit.radius > 0 ? clamp(layout.exit.radius, 0.2, 4) : 1;
    push({
      kind: 'exit', id: 'exit_marker', shape: 'cylinder', materialKey: 'exit', visible: true,
      position: { x: layout.exit.x, y: round4(opts.floorY + 0.06), z: layout.exit.z },
      rotationY: 0, scale: { x: r, y: 0.12, z: r },
    });
  }
  let spawnMarkers = 0;
  if (opts.includeSpawnMarkers && Array.isArray(layout.spawnPoints)) {
    for (const s of layout.spawnPoints) {
      spawnMarkers += 1;
      push({
        kind: 'spawn', id: `spawn_${String(s.id || spawnMarkers)}`, shape: 'cylinder',
        materialKey: 'spawn', visible: true,
        position: { x: s.x, y: round4(opts.floorY + 0.05), z: s.z },
        rotationY: 0, scale: { x: 0.4, y: 0.1, z: 0.4 },
      });
    }
  }

  if (entries.length > opts.limits.maxMeshes) {
    return fail([`planned meshes ${entries.length} > limit ${opts.limits.maxMeshes}`], { plan: null });
  }
  const counts = {};
  for (const e of entries) counts[e.kind] = (counts[e.kind] || 0) + 1;
  const plan = deepFreeze({
    moduleId: MODULE_ID, version: MODULE_VERSION,
    floor: isNum(layout.floor) ? layout.floor : null,
    layoutId: typeof layout.id === 'string' ? layout.id : null,
    options: opts, limits: opts.limits,
    materials: MATERIAL_SPECS,
    entries,
    counts: Object.freeze(counts),
    totalMeshes: entries.length,
    visibleMeshes: entries.filter((e) => e.visible).length,
    cutawayIds: entries.filter((e) => e.kind === 'wall' || e.kind === 'pillar').map((e) => e.id),
    playerStart: { x: layout.playerStart.x, z: layout.playerStart.z },
    bounds: isObj(layout.bounds) ? { ...layout.bounds } : null,
  });
  return { ok: true, errors: [], plan };
}

/* ════════════════════════════════════════════════════════════════════════
   4. swept CCD — 원형 몸체의 연속 충돌 이동
   · 벽: 세그먼트 캡슐(반경 r) 진입 TOI 를 (a) 무한직선 거리 (b) 양 끝점 원 으로 해석.
   · 기둥: 원-원 TOI 이차방정식.
   · bounded substeps: 스텝 길이 상한 + 개수 상한. 상한을 넘으면 이동을 잘라내고
     (터널링 방지) truncated 로 표시 — requireComplete 면 시작 위치로 복원하고 실패.
   · 접촉 후 남은 이동은 접선으로 투영해 슬라이드(횟수 상한). 코너에서 막히면 정지.
   · 최종 위치가 보행 불가(내부 검사 + 주입된 isWalkable)면 resolve 1회 시도 후에도
     불가하면 시작 위치로 복원(fail-closed). 시작 위치 자체가 무효면 이동하지 않는다.
   ════════════════════════════════════════════════════════════════════════ */
function distPointSeg(x, z, x1, z1, x2, z2) {
  const dx = x2 - x1, dz = z2 - z1;
  const len2 = dx * dx + dz * dz;
  let t = len2 > 0 ? ((x - x1) * dx + (z - z1) * dz) / len2 : 0;
  t = clamp(t, 0, 1);
  const qx = x1 + dx * t, qz = z1 + dz * t;
  return { dist: Math.hypot(x - qx, z - qz), t, qx, qz };
}
function pointInPolygon(poly, x, z) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if (((zi > z) !== (zj > z)) && (x < ((xj - xi) * (z - zi)) / (zj - zi) + xi)) inside = !inside;
  }
  return inside;
}
function insideUnion(layout, x, z) {
  for (const r of layout.walkRects) {
    if (x >= r.x1 - 1e-6 && x <= r.x2 + 1e-6 && z >= r.z1 - 1e-6 && z <= r.z2 + 1e-6) return true;
  }
  if (layout.polygon) {
    if (pointInPolygon(layout.polygon, x, z)) return true;
    for (let i = 0; i < layout.polygon.length; i++) {
      const a = layout.polygon[i], b = layout.polygon[(i + 1) % layout.polygon.length];
      if (distPointSeg(x, z, a[0], a[1], b[0], b[1]).dist <= 1e-6) return true;
    }
  }
  return false;
}
/** 내부 보행 검사 — 레이아웃 isWalkable 과 같은 의미(합집합 내부 + 벽/기둥 비겹침). */
function internalWalkable(layout, x, z, r) {
  if (!insideUnion(layout, x, z)) return false;
  for (const w of layout.colliders) {
    if (distPointSeg(x, z, w.x1, w.z1, w.x2, w.z2).dist < r - 1e-7) return false;
  }
  for (const p of layout.pillars) {
    if (Math.hypot(x - p.x, z - p.z) < r + p.r - 1e-7) return false;
  }
  return true;
}

/** 점 p + t·d (t∈[0,1]) 가 중심 c 반경 R 원에 진입하는 가장 이른 t. 이미 안이면 0, 없으면 null. */
function sweptPointCircle(px, pz, dx, dz, cx, cz, R) {
  const ox = px - cx, oz = pz - cz;
  const c = ox * ox + oz * oz - R * R;
  if (c <= 0) return 0;
  const a = dx * dx + dz * dz;
  if (a <= EPS) return null;
  const b = 2 * (ox * dx + oz * dz);
  if (b >= 0) return null; // 멀어지는 중
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 && t <= 1 ? t : null;
}
/** 원(반경 r) 중심 궤적이 벽 세그먼트 캡슐에 진입하는 가장 이른 t + 접촉 법선/접선. */
function sweptCircleWall(px, pz, dx, dz, w, r) {
  let best = null;
  const consider = (t, nx, nz) => {
    if (t === null || t < 0 || t > 1) return;
    if (!best || t < best.t) best = { t, nx, nz };
  };
  // (a) 끝점 원
  for (const [ex, ez] of [[w.x1, w.z1], [w.x2, w.z2]]) {
    const t = sweptPointCircle(px, pz, dx, dz, ex, ez, r);
    if (t !== null) {
      const hx = px + dx * t - ex, hz = pz + dz * t - ez;
      const hl = Math.hypot(hx, hz) || 1;
      consider(t, hx / hl, hz / hl);
    }
  }
  // (b) 무한직선 거리 = r, 투영이 세그먼트 안에 있을 때만
  const sx = w.x2 - w.x1, sz = w.z2 - w.z1;
  const slen = Math.hypot(sx, sz);
  if (slen > EPS) {
    const ux = sx / slen, uz = sz / slen;
    // 직선 법선 후보 2개 중 시작점 쪽
    let lnx = -uz, lnz = ux;
    const side0 = (px - w.x1) * lnx + (pz - w.z1) * lnz;
    if (side0 < 0) { lnx = -lnx; lnz = -lnz; }
    const d0 = Math.abs(side0);
    const vn = dx * lnx + dz * lnz; // 법선 방향 속도(음수 = 접근)
    if (d0 <= r + EPS) {
      // 이미 캡슐 안/경계 — 투영 안쪽이고 더 파고들면 t=0 접촉
      const proj = (px - w.x1) * ux + (pz - w.z1) * uz;
      if (proj >= -EPS && proj <= slen + EPS && vn < -EPS) consider(0, lnx, lnz);
    } else if (vn < -EPS) {
      const t = (r - d0) / vn;
      if (t >= 0 && t <= 1) {
        const hx = px + dx * t, hz = pz + dz * t;
        const proj = (hx - w.x1) * ux + (hz - w.z1) * uz;
        if (proj >= -1e-9 && proj <= slen + 1e-9) consider(t, lnx, lnz);
      }
    }
  }
  if (!best) return null;
  // 접선 = 법선 직교
  return { t: best.t, nx: best.nx, nz: best.nz, tx: -best.nz, tz: best.nx, kind: 'wall', id: w.id };
}
function sweptCirclePillar(px, pz, dx, dz, p, r) {
  const t = sweptPointCircle(px, pz, dx, dz, p.x, p.z, r + p.r);
  if (t === null) return null;
  const hx = px + dx * t - p.x, hz = pz + dz * t - p.z;
  const hl = Math.hypot(hx, hz) || 1;
  const nx = hx / hl, nz = hz / hl;
  return { t, nx, nz, tx: -nz, tz: nx, kind: 'pillar', id: p.id };
}

/**
 * sweptMoveCircle(layout, from, delta, radius, opts, deps)
 *  from/delta: {x,z} | [x,z]. opts: { maxStep, maxSubsteps, maxSlides, requireComplete, limits }
 *  deps: { isWalkable?, resolveCircleCollision? } — 주입 시 최종 검증/복원에 사용.
 *  반환: { ok, x, z, hit, hits[{kind,id,t}], substeps, slides, truncated, restored,
 *          blocked, lastValid{x,z}, maxStep(실효값), recovered, errors }
 *  · maxStep 오버라이드는 min(0.5, radius*0.5) 하드 상한으로 클램프된다(얇은 벽 터널링 방지).
 *  · 최종 위치만이 아니라 전체 궤적을 샘플링 검증한다. 주입된 isWalkable 이 만드는
 *    추가 장벽을 건너 착지한 경우에도 장벽 앞 마지막 유효 지점에서 정지한다.
 *  · resolve 점프는 마지막 유효 지점→후보 구간(샘플링+벽/기둥 분석)과 점프 거리 상한을
 *    모두 통과할 때만 채택한다. 실패하면 마지막 유효 지점에서 정지(blocked)한다.
 *  · ok:false 는 입력 무효/시작 무효/requireComplete 초과뿐이며 (x,z)=시작 위치다.
 */
export function sweptMoveCircle(layout, from, delta, radius, rawOpts, deps) {
  const toXZ = (pt) => {
    if (Array.isArray(pt) && pt.length >= 2) return { x: Number(pt[0]), z: Number(pt[1]) };
    if (isObj(pt)) return { x: Number(pt.x), z: Number(pt.z) };
    return null;
  };
  const startPt = toXZ(from);
  const restored = (errors, extra) => Object.assign({
    ok: false,
    x: startPt ? startPt.x : NaN, z: startPt ? startPt.z : NaN,
    hit: false, hits: [], substeps: 0, slides: 0, truncated: false, restored: true,
    blocked: true,
    lastValid: startPt ? { x: startPt.x, z: startPt.z } : { x: NaN, z: NaN },
    maxStep: null, recovered: false, errors,
  }, extra || {});
  const start = startPt;
  const d = toXZ(delta);
  if (!start || !isNum(start.x) || !isNum(start.z)) return restored(['from must have finite x/z']);
  if (!d || !isNum(d.x) || !isNum(d.z)) return restored(['delta must have finite x/z']);
  if (!isNum(radius) || radius <= 0 || radius > 5) return restored(['radius must be in (0, 5]']);
  const opts = rawOpts === undefined ? {} : rawOpts;
  if (!isObj(opts)) return restored(['options must be an object']);
  const lim = normalizeLimits(opts.limits);
  if (lim.error) return restored([lim.error]);
  const v = validateLayoutForRender(layout, lim.limits);
  if (!v.ok) return restored(v.errors);
  const substepCap = Math.min(HARD_LIMITS.maxSubsteps, lim.limits.maxSubsteps);
  if (substepCap < 1) return restored(['limits.maxSubsteps must be >= 1']);
  const maxSubsteps = clamp(
    isNum(opts.maxSubsteps) ? Math.floor(opts.maxSubsteps) : lim.limits.maxSubsteps,
    1, substepCap);
  const maxSlides = clamp(
    isNum(opts.maxSlides) ? Math.floor(opts.maxSlides) : lim.limits.maxSlides,
    0, Math.min(HARD_LIMITS.maxSlides, lim.limits.maxSlides));
  // maxStep 하드 상한: 반경의 절반과 0.5m 중 작은 값. 오버라이드로 키울 수 없다.
  const safeMaxStep = Math.min(0.5, Math.max(0.01, radius * 0.5));
  const maxStep = clamp(isNum(opts.maxStep) ? opts.maxStep : Math.min(0.25, radius * 0.5), 0.01, safeMaxStep);
  const dep = isObj(deps) ? deps : {};

  const walkable = (x, z) => {
    if (!internalWalkable(layout, x, z, radius)) return false;
    if (typeof dep.isWalkable === 'function') {
      try { return dep.isWalkable(layout, x, z, radius) === true; } catch { return false; }
    }
    return true;
  };
  if (!walkable(start.x, start.z)) return restored(['start position is not walkable'], { maxStep });

  // 궤적/점프 구간 샘플링 검증 — 시작점은 유효하다고 가정, 내부점+끝점을 검사한다.
  const checkStep = clamp(radius * 0.1, 0.01, 0.05);
  let pathSamples = 0;
  const validateSegment = (ax, az, bx, bz) => {
    const len = Math.hypot(bx - ax, bz - az);
    if (len <= EPS) return { ok: true, lastValid: { x: ax, z: az } };
    const n = Math.max(1, Math.ceil(len / checkStep));
    let lastValid = { x: ax, z: az };
    for (let i = 1; i <= n; i++) {
      pathSamples += 1;
      if (pathSamples > lim.limits.maxPathSamples) return { ok: false, lastValid, reason: 'path-sample-limit' };
      const t = i / n;
      const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      if (!walkable(x, z)) return { ok: false, lastValid, reason: 'path-not-walkable' };
      lastValid = { x, z };
    }
    return { ok: true, lastValid: { x: bx, z: bz } };
  };
  const validateTrajectory = (points) => {
    let lastValid = { x: points[0].x, z: points[0].z };
    for (let i = 1; i < points.length; i++) {
      const seg = validateSegment(points[i - 1].x, points[i - 1].z, points[i].x, points[i].z);
      lastValid = seg.lastValid;
      if (!seg.ok) return { ok: false, lastValid, reason: seg.reason };
    }
    return { ok: true, lastValid };
  };
  // 분석적 장벽 교차 검사(resolve 점프 전용): 구간이 벽 캡슐/기둥 원에 진입하면 교차.
  const segmentCrossesBarrier = (ax, az, bx, bz) => {
    const dx = bx - ax, dz = bz - az;
    for (const w of layout.colliders) {
      const h = sweptCircleWall(ax, az, dx, dz, w, radius);
      if (h && h.t < 1 - 1e-9) return true;
    }
    for (const pl of layout.pillars) {
      const h = sweptCirclePillar(ax, az, dx, dz, pl, radius);
      if (h && h.t < 1 - 1e-9) return true;
    }
    return false;
  };

  const scale = Math.max(Math.abs(d.x), Math.abs(d.z));
  if (scale <= EPS) {
    return {
      ok: true, x: start.x, z: start.z, hit: false, hits: [], substeps: 0, slides: 0,
      truncated: false, restored: false, blocked: false,
      lastValid: { x: start.x, z: start.z }, maxStep, recovered: false, errors: [],
    };
  }
  const unitLen = Math.hypot(d.x / scale, d.z / scale);
  const ux = (d.x / scale) / unitLen, uz = (d.z / scale) / unitLen;
  const dist = scale * unitLen; // 거대 델타에서 Infinity 가 될 수 있음 — 아래에서 절단 처리
  const maxTravel = maxSubsteps * maxStep;
  let needed = Number.isFinite(dist) ? Math.ceil(dist / maxStep) : Infinity;
  let truncated = false;
  let moveX = d.x, moveZ = d.z;
  if (needed > maxSubsteps) {
    if (opts.requireComplete === true) {
      return restored([`move needs ${needed} substeps > bound ${maxSubsteps}`],
        { truncated: true, substeps: 0, maxStep });
    }
    moveX = ux * maxTravel; moveZ = uz * maxTravel;
    needed = maxSubsteps;
    truncated = true;
  }

  let px = start.x, pz = start.z;
  const hits = [];
  let slides = 0;
  const trajectory = [{ x: px, z: pz }];
  const stepX = moveX / needed, stepZ = moveZ / needed;
  for (let sIdx = 0; sIdx < needed; sIdx++) {
    let rx = stepX, rz = stepZ; // 이 서브스텝의 남은 이동
    for (let iter = 0; iter <= maxSlides; iter++) {
      if (Math.hypot(rx, rz) <= EPS) break;
      let best = null;
      for (const w of layout.colliders) {
        const h = sweptCircleWall(px, pz, rx, rz, w, radius);
        if (h && (!best || h.t < best.t)) best = h;
      }
      for (const pl of layout.pillars) {
        const h = sweptCirclePillar(px, pz, rx, rz, pl, radius);
        if (h && (!best || h.t < best.t)) best = h;
      }
      if (!best) {
        px += rx; pz += rz; rx = 0; rz = 0;
        trajectory.push({ x: px, z: pz });
        break;
      }
      // 접촉 지점까지 이동(법선 방향으로 미세 후퇴해 경계 겹침 방지)
      const adv = Math.max(0, best.t - 1e-9);
      px += rx * adv + best.nx * 1e-7;
      pz += rz * adv + best.nz * 1e-7;
      trajectory.push({ x: px, z: pz });
      // 같은 벽에 계속 눌리는 경우 hit 기록이 서브스텝 수만큼 불어나지 않게 연속 중복 제거
      const lastHit = hits[hits.length - 1];
      if (!lastHit || lastHit.id !== best.id || lastHit.kind !== best.kind) {
        hits.push(Object.freeze({ kind: best.kind, id: best.id, t: round4(best.t), substep: sIdx }));
      }
      const remain = 1 - best.t;
      let lx = rx * remain, lz = rz * remain;
      // 접선 투영 슬라이드 — 법선 성분(파고드는 방향) 제거
      const dot = lx * best.tx + lz * best.tz;
      lx = best.tx * dot; lz = best.tz * dot;
      if (Math.hypot(lx, lz) <= EPS || iter === maxSlides) { rx = 0; rz = 0; break; }
      slides += 1;
      rx = lx; rz = lz;
    }
  }

  const finish = (x, z, extra) => Object.assign({
    ok: true, x, z,
    hit: hits.length > 0, hits, substeps: needed, slides, truncated,
    restored: false, blocked: false, lastValid: { x, z }, maxStep, recovered: false, errors: [],
  }, extra || {});

  // 최종 좌표는 반올림하지 않는다 — 경계 접촉 위치를 반올림하면 벽 거리 < r 로
  // 밀려 들어가 호스트 isWalkable 이 거짓이 될 수 있다. 검증도 정확한 좌표로 한다.
  const traj = validateTrajectory(trajectory);
  if (walkable(px, pz)) {
    if (traj.ok) return finish(px, pz);
    // 장벽을 건너 착지 — 장벽 앞 마지막 유효 지점에서 정지(터널링 무효화).
    return finish(traj.lastValid.x, traj.lastValid.z,
      { hit: true, blocked: true, pathBlocked: true });
  }
  // 최종 위치 무효: resolve 점프를 마지막 유효 지점 기준으로 검증한 경우에만 채택.
  const baseValid = traj.lastValid;
  if (typeof dep.resolveCircleCollision === 'function') {
    let cand = null;
    try {
      const res = dep.resolveCircleCollision(layout, px, pz, radius);
      if (res && isNum(res.x) && isNum(res.z)) cand = { x: res.x, z: res.z };
    } catch { cand = null; }
    const jumpCap = 2 * radius + 0.5;
    if (cand
      && Math.hypot(cand.x - px, cand.z - pz) <= jumpCap
      && walkable(cand.x, cand.z)
      && !segmentCrossesBarrier(baseValid.x, baseValid.z, cand.x, cand.z)
      && validateSegment(baseValid.x, baseValid.z, cand.x, cand.z).ok) {
      return finish(cand.x, cand.z, { recovered: true });
    }
  }
  return finish(baseValid.x, baseValid.z,
    { hit: true, blocked: true, pathBlocked: !traj.ok });
}

/* ════════════════════════════════════════════════════════════════════════
   4b. 실루엣 allowlist — near/active/engaged/LOS (#624 후보 필터 흡수·강화)
   · 자격: engaged/aggro/inCombat 중 하나가 명시적으로 true 이거나
     active===true && visible===true. alive/active/visible 미지정은 자격이 아니다.
   · 무효화: dead/alive:false/hp<=0, dormant/sleeping, hidden/vault/미발견 계열,
     engaged·aggro 가 명시적으로 false 인 경우(전투 중이 아님).
   · 거리/시야: 플레이어 거리·카메라 거리·시야각 하드 상한(SILHOUETTE_LIMITS).
   ════════════════════════════════════════════════════════════════════════ */
const toXZPoint = (pt) => {
  if (Array.isArray(pt) && pt.length >= 2) return { x: Number(pt[0]), z: Number(pt[1]) };
  if (isObj(pt)) return { x: Number(pt.x), z: Number(pt.z) };
  return null;
};
const DORMANT_STATES = new Set(['dormant', 'sleeping', 'idle_dormant', 'hidden', 'vault', 'dead', 'inactive']);

/** 액터 자격 판정(순수). 반환: { eligible, reason|null } */
export function silhouetteEligibility(actor) {
  if (!isObj(actor)) return { eligible: false, reason: 'invalid-actor' };
  const a = actor;
  if (a.dead === true || a.alive === false || (isNum(a.hp) && a.hp <= 0)) {
    return { eligible: false, reason: 'dead' };
  }
  const state = typeof a.state === 'string' ? a.state : (typeof a.status === 'string' ? a.status : null);
  if (a.dormant === true || a.sleeping === true || (state && DORMANT_STATES.has(state))) {
    return { eligible: false, reason: 'dormant' };
  }
  if (a.hidden === true || a.inVault === true || a.vault === true || a.inHiddenRoom === true
    || a.discovered === false || a.revealed === false || a.visible === false) {
    return { eligible: false, reason: 'hidden' };
  }
  const engaged = a.engaged === true || a.aggro === true || a.aggroed === true || a.inCombat === true;
  if (!engaged && (a.engaged === false || a.aggro === false || a.inCombat === false)) {
    return { eligible: false, reason: 'not-engaged' };
  }
  if (engaged) return { eligible: true, reason: null };
  if (a.active === true && a.visible === true) return { eligible: true, reason: null };
  return { eligible: false, reason: 'not-engaged' };
}
export function isSilhouetteEligible(actor) {
  return silhouetteEligibility(actor).eligible;
}

function normalizeSilhouetteOpts(rawOpts, limits) {
  const o = isObj(rawOpts) ? rawOpts : {};
  const nested = isObj(o.silhouette) ? o.silhouette : {};
  const pick = (k) => (o[k] !== undefined ? o[k] : nested[k]);
  const lim = limits && isObj(limits) ? limits : DEFAULT_LIMITS;
  return {
    maxPlayerDistance: clamp(
      isNum(pick('maxPlayerDistance')) ? pick('maxPlayerDistance') : SILHOUETTE_LIMITS.maxPlayerDistance,
      0, SILHOUETTE_LIMITS.maxPlayerDistance),
    maxCameraDistance: clamp(
      isNum(pick('maxCameraDistance')) ? pick('maxCameraDistance')
        : (isNum(pick('viewRange')) ? pick('viewRange') : SILHOUETTE_LIMITS.maxCameraDistance),
      0, SILHOUETTE_LIMITS.maxCameraDistance),
    fovDeg: clamp(
      isNum(pick('fovDeg')) ? pick('fovDeg') : SILHOUETTE_LIMITS.maxFovDeg,
      1, SILHOUETTE_LIMITS.maxFovDeg),
    maxActors: clamp(
      isNum(pick('maxActors')) ? Math.floor(pick('maxActors')) : lim.maxActors,
      0, Math.min(HARD_LIMITS.maxActors, isNum(lim.maxActors) ? lim.maxActors : HARD_LIMITS.maxActors)),
    maxActorScan: clamp(isNum(lim.maxActorScan) ? lim.maxActorScan : HARD_LIMITS.maxActorScan,
      0, HARD_LIMITS.maxActorScan),
    viewForward: pick('viewForward'),
  };
}

/**
 * filterSilhouetteCandidates(actors, camPos, playerPos, opts?)
 * 반환: { candidates(거리순), excluded[{id,reason,distance?}], valid, scanned, scanTruncated }
 * 스캔 자체가 maxActorScan 으로 bounded — 거대한 액터 배열로 프레임을 막지 않는다.
 */
export function filterSilhouetteCandidates(actors, camPos, playerPos, rawOpts) {
  const opts = normalizeSilhouetteOpts(rawOpts, isObj(rawOpts) ? rawOpts.limits : undefined);
  const cam = toXZPoint(camPos);
  const pl = toXZPoint(playerPos);
  if (!cam || !pl || !isNum(cam.x) || !isNum(cam.z) || !isNum(pl.x) || !isNum(pl.z)) {
    return { candidates: [], excluded: [], valid: false, scanned: 0, scanTruncated: false, options: opts };
  }
  if (!Array.isArray(actors)) {
    return { candidates: [], excluded: [], valid: false, scanned: 0, scanTruncated: false, options: opts };
  }
  let fx = pl.x - cam.x, fz = pl.z - cam.z;
  const vf = toXZPoint(opts.viewForward);
  if (vf && isNum(vf.x) && isNum(vf.z) && (vf.x !== 0 || vf.z !== 0)) { fx = vf.x; fz = vf.z; }
  const fl = Math.hypot(fx, fz);
  if (fl <= EPS) { fx = 0; fz = -1; } else { fx /= fl; fz /= fl; }
  const cosHalf = Math.cos((opts.fovDeg / 2) * Math.PI / 180);
  const scored = [];
  const excluded = [];
  const seenIds = new Set();
  const scanCount = Math.min(actors.length, opts.maxActorScan);
  for (let i = 0; i < scanCount; i++) {
    const a = actors[i];
    const id = isObj(a) && (typeof a.id === 'string' || typeof a.id === 'number') ? String(a.id) : null;
    if (!id) { excluded.push({ id: null, reason: 'missing-id' }); continue; }
    if (seenIds.has(id)) { excluded.push({ id, reason: 'duplicate' }); continue; }
    seenIds.add(id);
    const elig = silhouetteEligibility(a);
    if (!elig.eligible) { excluded.push({ id, reason: elig.reason }); continue; }
    const ax = Number(a.x), az = Number(a.z);
    if (!isNum(ax) || !isNum(az)) { excluded.push({ id, reason: 'bad-position' }); continue; }
    const dPlayer = Math.hypot(ax - pl.x, az - pl.z);
    if (dPlayer > opts.maxPlayerDistance) {
      excluded.push({ id, reason: 'far_from_player', distance: round4(dPlayer) }); continue;
    }
    const vx = ax - cam.x, vz = az - cam.z;
    const dCam = Math.hypot(vx, vz);
    if (dCam > opts.maxCameraDistance) {
      excluded.push({ id, reason: 'out_of_view_range', distance: round4(dCam) }); continue;
    }
    if (dCam > 1e-9 && (vx * fx + vz * fz) / dCam < cosHalf) {
      excluded.push({ id, reason: 'out_of_view_angle' }); continue;
    }
    scored.push({ actor: a, id, distance: dPlayer });
  }
  scored.sort((p1, p2) => (p1.distance - p2.distance) || (p1.id < p2.id ? -1 : p1.id > p2.id ? 1 : 0));
  const kept = scored.slice(0, opts.maxActors);
  for (const extra of scored.slice(opts.maxActors)) {
    excluded.push({ id: extra.id, reason: 'actor-limit', distance: round4(extra.distance) });
  }
  return {
    candidates: kept.map((k) => k.actor),
    candidateIds: kept.map((k) => k.id),
    excluded, valid: true,
    scanned: scanCount, scanTruncated: actors.length > scanCount,
    options: opts,
  };
}

/**
 * planSilhouettesFromReport(report, actors, camPos, playerPos, opts?)
 * 리포트가 임의로 지목한 실루엣을 allowlist + 가림(LOS 차단) 증거로 재검증한다.
 * 증거: report.occludedActors 포함, report.actors[] 의 occluded===true,
 *       또는 silhouette 항목 자체의 occluded===true 중 하나. 플레이어 가림은
 *       playerOccluded 로 분리 보고하며 액터 실루엣 근거가 되지 않는다.
 */
export function planSilhouettesFromReport(report, actors, camPos, playerPos, rawOpts) {
  const filtered = filterSilhouetteCandidates(actors, camPos, playerPos, rawOpts);
  const byId = new Map(filtered.candidates.map((a) => [String(a.id), a]));
  const show = [];
  const rejected = [];
  const rep = isObj(report) ? report : {};
  const occludedIds = new Set(
    (Array.isArray(rep.occludedActors) ? rep.occludedActors.slice(0, HARD_LIMITS.maxActors * 4) : [])
      .map((id) => String(id)));
  if (Array.isArray(rep.actors)) {
    for (const entry of rep.actors.slice(0, HARD_LIMITS.maxActors * 4)) {
      if (isObj(entry) && entry.occluded === true && entry.id !== undefined) occludedIds.add(String(entry.id));
    }
  }
  const silhouettes = Array.isArray(rep.silhouettes) ? rep.silhouettes : [];
  const seen = new Set();
  const cap = Math.min(silhouettes.length, HARD_LIMITS.maxOccluders);
  for (let i = 0; i < cap; i++) {
    const entry = silhouettes[i];
    const id = isObj(entry) && (typeof entry.id === 'string' || typeof entry.id === 'number')
      ? String(entry.id) : null;
    if (!id) { rejected.push({ id: null, reason: 'invalid-silhouette' }); continue; }
    if (seen.has(id)) { rejected.push({ id, reason: 'duplicate' }); continue; }
    seen.add(id);
    const actor = byId.get(id);
    if (!actor) { rejected.push({ id, reason: 'not-allowlisted' }); continue; }
    if (!occludedIds.has(id) && entry.occluded !== true) {
      rejected.push({ id, reason: 'no-occlusion-evidence' }); continue;
    }
    if ((isNum(entry.x) && Math.abs(entry.x - Number(actor.x)) > 0.01)
      || (isNum(entry.z) && Math.abs(entry.z - Number(actor.z)) > 0.01)) {
      rejected.push({ id, reason: 'position-mismatch' }); continue;
    }
    show.push({ id, kind: entry.kind, type: entry.type ?? null, x: actor.x, z: actor.z, style: entry.style });
  }
  if (silhouettes.length > cap) rejected.push({ id: null, reason: 'silhouette-scan-limit', count: silhouettes.length - cap });
  const showIds = show.map((entry) => entry.id);
  return {
    show, showIds,
    hideIds: filtered.candidateIds.filter((id) => !showIds.includes(id)),
    candidateIds: filtered.candidateIds,
    candidates: filtered.candidates,
    excluded: filtered.excluded,
    rejected,
    playerOccluded: rep.playerOccluded === true || (isObj(rep.player) && rep.player.occluded === true),
    valid: filtered.valid,
    scanTruncated: filtered.scanTruncated,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   5. THREE 생성(선택) + 컷어웨이/X-ray 제한 + dispose 멱등
   deps: { THREE?, layout, options?, deps?: { isWalkable, resolveCircleCollision, getOccludedActors } }
   THREE 가 없으면 플랜 전용 핸들(group:null). THREE 가 불완전하면 아무것도 만들지 않고 실패.
   ════════════════════════════════════════════════════════════════════════ */
function setXYZ(target, x, y, z) {
  if (target && typeof target.set === 'function') target.set(x, y, z);
  else if (target) { target.x = x; target.y = y; target.z = z; }
}
function disposeResource(res, seen) {
  if (!res || typeof res !== 'object' || seen.has(res)) return 0;
  seen.add(res);
  if (Array.isArray(res)) return res.reduce((n, r) => n + disposeResource(r, seen), 0);
  if (typeof res.dispose === 'function') { try { res.dispose(); return 1; } catch { return 0; } }
  return 0;
}
function collectMeshes(root, out) {
  if (!root || typeof root !== 'object') return out;
  out.push(root);
  if (Array.isArray(root.children)) for (const c of root.children) collectMeshes(c, out);
  return out;
}

export function createDungeonRenderer(input) {
  if (!isObj(input)) return fail(['input must be an object { THREE?, layout, options?, deps? }'], { plan: null, group: null });
  const layout = input.layout;
  const deps = isObj(input.deps) ? input.deps : {};
  const planned = planDungeonGeometry(layout, input.options);
  if (!planned.ok) return fail(planned.errors, { plan: null, group: null });
  const plan = planned.plan;
  const limits = plan.limits;
  const THREE = input.THREE;

  let disposed = false;
  let group = null;
  const registry = new Map(); // cutaway id -> { entry, mesh, material } (전부 owned)
  const ownedResources = new Set(); // 이 렌더러가 만든 geometry/material 만
  const ownedMeshes = new Set();
  // 실루엣 상태: actorId -> { root, entries:[{mesh, originalMaterial, ownedMaterial,
  //   originalRenderOrder, ownedRenderOrder}], styleKey }
  const xrayState = new Map();
  const xrayMeshOwner = new Map(); // mesh -> actorId (같은 메시 이중 소유 방지)

  const handle = {
    ok: true, errors: [], plan, group: null,
    get disposed() { return disposed; },
    applyOcclusion, applySilhouettes, clearSilhouettes, update, moveCircle, dispose,
    registrySize: () => registry.size,
    silhouetteCount: () => xrayState.size,
  };
  if (THREE === undefined || THREE === null) return handle; // 플랜 전용 모드

  // ── THREE 표면 사전 검증: 하나라도 없으면 생성 시작 자체를 하지 않는다(fail-closed)
  const needPolygon = plan.entries.some((e) => e.shape === 'polygon');
  const MaterialCtor = typeof THREE.MeshStandardMaterial === 'function' ? THREE.MeshStandardMaterial
    : (typeof THREE.MeshBasicMaterial === 'function' ? THREE.MeshBasicMaterial : null);
  const missing = [];
  for (const k of ['Group', 'Mesh', 'BoxGeometry', 'CylinderGeometry']) {
    if (typeof THREE[k] !== 'function') missing.push(k);
  }
  if (!MaterialCtor) missing.push('MeshStandardMaterial|MeshBasicMaterial');
  if (needPolygon) for (const k of ['Shape', 'ShapeGeometry']) if (typeof THREE[k] !== 'function') missing.push(k);
  if (missing.length) return fail([`THREE missing constructors: ${missing.join(', ')}`], { plan, group: null });

  // ── 생성: 도중 예외 시 owned 리소스만 전부 해제, 부분 그룹 반환 금지
  try {
    group = new THREE.Group();
    if (group.userData && typeof group.userData === 'object') {
      group.userData.moduleId = MODULE_ID;
      group.userData.layoutId = plan.layoutId;
      group.userData.floor = plan.floor;
    }
    const unitBox = new THREE.BoxGeometry(1, 1, 1); ownedResources.add(unitBox);
    const unitCylinder = new THREE.CylinderGeometry(1, 1, 1, 16); ownedResources.add(unitCylinder);
    const sharedMaterials = new Map();
    const materialFor = (key, unique) => {
      const spec = MATERIAL_SPECS[key] || MATERIAL_SPECS.prop;
      if (!unique && sharedMaterials.has(key)) return sharedMaterials.get(key);
      const m = new MaterialCtor({ ...spec });
      ownedResources.add(m);
      if (!unique) sharedMaterials.set(key, m);
      return m;
    };
    for (const entry of plan.entries) {
      let geometry;
      if (entry.shape === 'box') geometry = unitBox;
      else if (entry.shape === 'cylinder') geometry = unitCylinder;
      else { // polygon: XZ 평면 Shape → rotateX(-90°) 로 바닥에 눕힘 (shape y = -z)
        const shape = new THREE.Shape();
        entry.points.forEach(([x, z], i) => {
          if (i === 0) shape.moveTo(x, -z); else shape.lineTo(x, -z);
        });
        shape.closePath();
        geometry = new THREE.ShapeGeometry(shape);
        ownedResources.add(geometry);
        if (typeof geometry.rotateX === 'function') geometry.rotateX(-Math.PI / 2);
      }
      const cutawayable = entry.kind === 'wall' || entry.kind === 'pillar';
      const material = materialFor(entry.materialKey, cutawayable); // 컷어웨이는 개별 재질 필수
      const mesh = new THREE.Mesh(geometry, material);
      ownedMeshes.add(mesh);
      setXYZ(mesh.position, entry.position.x, entry.position.y, entry.position.z);
      setXYZ(mesh.scale, entry.scale.x, entry.scale.y, entry.scale.z);
      if (mesh.rotation) mesh.rotation.y = entry.rotationY;
      mesh.visible = entry.visible; // hidden 아치는 visible=false (투명 렌더링 아님)
      if (mesh.userData && typeof mesh.userData === 'object') {
        mesh.userData.kind = entry.kind;
        mesh.userData.id = entry.id;
        if (entry.cutawayRole) mesh.userData.cutawayRole = entry.cutawayRole;
      }
      if (typeof group.add === 'function') group.add(mesh);
      else if (Array.isArray(group.children)) group.children.push(mesh);
      if (cutawayable) {
        registry.set(entry.id, { entry, mesh, material });
        applyCutawayTo(entry.id, entry.standing); // low_south 상시 컷어웨이 반영
      }
    }
  } catch (err) {
    const seen = new Set();
    let n = 0;
    for (const res of ownedResources) n += disposeResource(res, seen);
    ownedResources.clear();
    ownedMeshes.clear();
    registry.clear();
    group = null;
    return fail([`THREE creation failed: ${err && err.message ? err.message : String(err)}`],
      { plan, group: null, disposedOnFailure: n });
  }
  handle.group = group;
  return handle;

  /* ── 컷어웨이 ─────────────────────────────────────────────────────── */
  function applyCutawayTo(id, guide) {
    const rec = registry.get(id);
    if (!rec) return false;
    const { entry, mesh, material } = rec;
    // exact identity: 호스트가 메시 재질을 교체했으면 owned 재질을 건드리지 않고 거부한다.
    if (mesh.material !== material) return false;
    const g = clampGuide(guide, entry.standing);
    const h = entry.baseHeight * g.heightScale;
    setXYZ(mesh.scale, entry.scale.x, h, entry.scale.z);
    setXYZ(mesh.position, entry.position.x, entry.floorY + h / 2, entry.position.z);
    material.transparent = g.opacity < 1;
    material.opacity = g.opacity;
    if ('depthWrite' in material) material.depthWrite = g.opacity >= 1;
    mesh.visible = entry.visible;
    return true;
  }
  function restoreStanding(exceptIds) {
    let restored = 0;
    for (const [id, rec] of registry) {
      if (exceptIds && exceptIds.has(id)) continue;
      if (applyCutawayTo(id, rec.entry.standing)) restored += 1;
    }
    return restored;
  }
  /**
   * applyOcclusion(report) — getOccludedActors/getOccludingWalls 결과 또는
   * { occluders:[{id,kind,occluding,opacity,heightScale}], cutaway:{id:{opacity,heightScale}} }.
   * 규칙: 알려진 벽/기둥 id 만 · maxCutaway 상한 · 값 클램프 · tall_back 은 occluders 에
   * occluding 증거가 있을 때만(맵 단독 지정 거부) · 목록에 없는 것은 standing 복원.
   * 스캔은 maxOccluders 로 bounded.
   */
  function applyOcclusion(report) {
    if (disposed) return fail(['renderer disposed'], { applied: [], rejected: [], restored: 0 });
    if (!isObj(report)) {
      const restored = restoreStanding(null);
      return fail(['occlusion report must be an object'], { applied: [], rejected: [], restored });
    }
    const evidence = new Map(); // id -> guide (occluder 증거 있음)
    const mapOnly = new Map();
    const rejected = [];
    if (Array.isArray(report.occluders)) {
      const cap = Math.min(report.occluders.length, limits.maxOccluders);
      for (let i = 0; i < cap; i++) {
        const o = report.occluders[i];
        if (!isObj(o) || typeof o.id !== 'string' || o.occluding === false) continue;
        if (o.kind !== undefined && o.kind !== 'wall' && o.kind !== 'pillar') continue;
        if (!evidence.has(o.id)) evidence.set(o.id, o);
      }
      if (report.occluders.length > cap) {
        rejected.push({ id: null, reason: 'occluder-scan-limit', count: report.occluders.length - cap });
      }
    }
    if (isObj(report.cutaway)) {
      let scanned = 0;
      for (const id of Object.keys(report.cutaway)) {
        scanned += 1;
        if (scanned > limits.maxOccluders) {
          rejected.push({ id: null, reason: 'occluder-scan-limit' });
          break;
        }
        const g = report.cutaway[id];
        if (!evidence.has(id) && isObj(g)) mapOnly.set(id, g);
      }
    }
    const applied = [];
    const keep = new Set();
    const tryApply = (id, guide, hasEvidence) => {
      const rec = registry.get(id);
      if (!rec) { rejected.push({ id, reason: 'unknown-id' }); return; }
      if (guide && guide.kind !== undefined && guide.kind !== rec.entry.kind) {
        rejected.push({ id, reason: 'kind-mismatch' }); return;
      }
      if (applied.length >= limits.maxCutaway) { rejected.push({ id, reason: 'cutaway-limit' }); return; }
      if (rec.entry.cutawayRole === 'tall_back' && !hasEvidence) {
        rejected.push({ id, reason: 'tall-back-needs-occluder-evidence' }); return;
      }
      if (rec.mesh.material !== rec.material) {
        rejected.push({ id, reason: 'material-identity-mismatch' }); return;
      }
      if (applyCutawayTo(id, guide)) { applied.push(id); keep.add(id); }
      else rejected.push({ id, reason: 'apply-failed' });
    };
    for (const [id, g] of evidence) tryApply(id, g, true);
    for (const [id, g] of mapOnly) tryApply(id, g, false);
    const restored = restoreStanding(keep);
    return { ok: true, errors: [], applied, rejected, restored };
  }

  /* ── X-ray 실루엣: per-mesh owned clone 교체 ─────────────────────────
     호스트 재질(공유 포함)은 절대 변형/해제하지 않는다. 복원은 exact
     mesh+material identity 가 일치할 때만 원래 재질을 되돌리고, 호스트가
     그 사이 교체한 재질은 덮어쓰지 않는다. owned clone 만 dispose 한다. */
  function normalizeXrayStyle(style) {
    const st = isObj(style) ? style : {};
    const color = st.color !== undefined ? st.color : st.outlineColor;
    return {
      opacity: clamp(isNum(st.fillOpacity) ? st.fillOpacity : (isNum(st.opacity) ? st.opacity : 0.5),
        XRAY_CLAMP.minOpacity, XRAY_CLAMP.maxOpacity),
      renderOrder: clamp(isNum(st.renderOrder) ? Math.floor(st.renderOrder) : 40,
        XRAY_CLAMP.minRenderOrder, XRAY_CLAMP.maxRenderOrder),
      color: (isNum(color) || typeof color === 'string') ? color : null,
    };
  }
  function styleOwnedMaterial(owned, style, viaCloneMethod) {
    owned.transparent = true;
    owned.opacity = style.opacity;
    owned.depthTest = false;
    owned.depthWrite = false;
    if (style.color !== null) {
      if (viaCloneMethod && owned.color && typeof owned.color.set === 'function') {
        try { owned.color.set(style.color); } catch { /* 색상 실패는 실루엣 자체를 막지 않음 */ }
      } else {
        owned.color = style.color; // 얕은 복사본 — 공유 중첩 객체를 변형하지 않는다
      }
    }
    owned.needsUpdate = true;
  }
  function cloneOneMaterial(mat, style) {
    if (!mat || typeof mat !== 'object' || Array.isArray(mat)) return null;
    let owned = null;
    let viaCloneMethod = false;
    try {
      if (typeof mat.clone === 'function') { owned = mat.clone(); viaCloneMethod = true; }
      else owned = { ...mat };
    } catch { return null; }
    if (!owned || typeof owned !== 'object' || owned === mat) return null;
    if (viaCloneMethod) {
      if ('onBeforeCompile' in mat) owned.onBeforeCompile = mat.onBeforeCompile;
      if ('customProgramCacheKey' in mat) owned.customProgramCacheKey = mat.customProgramCacheKey;
    }
    try { styleOwnedMaterial(owned, style, viaCloneMethod); } catch {
      disposeResource(owned, new Set());
      return null;
    }
    return owned;
  }
  function cloneMaterialValue(mat, style) {
    if (Array.isArray(mat)) {
      if (mat.length === 0) return null;
      const clones = [];
      for (const el of mat) {
        const c = cloneOneMaterial(el, style);
        if (!c) {
          const seen = new Set();
          for (const done of clones) disposeResource(done, seen);
          return null;
        }
        clones.push(c);
      }
      return clones; // 새 배열 — geometry group 의 materialIndex 는 그대로 유효
    }
    return cloneOneMaterial(mat, style);
  }
  function disposeOwnedMaterialValue(value, seen) {
    if (Array.isArray(value)) {
      for (const el of value) disposeResource(el, seen);
    } else {
      disposeResource(value, seen);
    }
  }
  function collectActorMeshes(root) {
    const meshes = [];
    const visited = new Set();
    const stack = [{ node: root, depth: 0 }];
    let nodeCount = 0;
    while (stack.length) {
      const { node, depth } = stack.pop();
      if (!node || typeof node !== 'object') continue;
      if (visited.has(node)) continue;
      visited.add(node);
      nodeCount += 1;
      if (nodeCount > 512 || depth > SILHOUETTE_LIMITS.maxDepth) return { error: 'actor-graph-too-large' };
      if (!Array.isArray(node) && 'material' in node && node.material !== null && node.material !== undefined) {
        meshes.push(node);
        if (meshes.length > Math.min(limits.maxSilhouetteMeshes, SILHOUETTE_LIMITS.maxMeshesPerActor)) {
          return { error: 'too-many-meshes' };
        }
      }
      const children = Array.isArray(node) ? node : node.children;
      if (Array.isArray(children)) {
        for (let i = children.length - 1; i >= 0; i--) stack.push({ node: children[i], depth: depth + 1 });
      }
    }
    return { meshes };
  }
  function restoreSilhouette(id) {
    const state = xrayState.get(id);
    if (!state) return false;
    xrayState.delete(id);
    const seen = new Set();
    for (const entry of state.entries) {
      // exact identity 일 때만 복원 — 호스트가 교체한 재질/renderOrder 는 건드리지 않는다.
      if (entry.mesh.material === entry.ownedMaterial) entry.mesh.material = entry.originalMaterial;
      if (entry.mesh.renderOrder === entry.ownedRenderOrder) entry.mesh.renderOrder = entry.originalRenderOrder;
      if (xrayMeshOwner.get(entry.mesh) === id) xrayMeshOwner.delete(entry.mesh);
      disposeOwnedMaterialValue(entry.ownedMaterial, seen);
    }
    return true;
  }
  function clearSilhouettes() {
    let restored = 0;
    for (const id of [...xrayState.keys()]) if (restoreSilhouette(id)) restored += 1;
    return { ok: true, errors: [], restored };
  }
  function actorObject(actorObjects, id) {
    if (typeof actorObjects.get === 'function') {
      const byString = actorObjects.get(id);
      if (byString !== undefined && byString !== null) return byString;
      const asNumber = Number(id);
      return Number.isFinite(asNumber) ? (actorObjects.get(asNumber) || null) : null;
    }
    return Object.prototype.hasOwnProperty.call(actorObjects, id) ? (actorObjects[id] || null) : null;
  }
  /**
   * applySilhouettes(silhouettes, actorObjects, context?)
   * context { actors, camPos, playerPos, ...silhouetteOpts } 를 주면 allowlist 를
   * 여기서도 강제한다(update 는 항상 내부 필터를 거친 목록만 넘긴다).
   * 무효 입력/actorObjects 부재 시 기존 실루엣을 전부 정리한다(fail-closed).
   */
  function applySilhouettes(silhouettes, actorObjects, context) {
    if (disposed) return fail(['renderer disposed'], { applied: [], rejected: [], restored: 0 });
    if (!Array.isArray(silhouettes)) {
      const { restored } = clearSilhouettes();
      return fail(['silhouettes must be an array'], { applied: [], rejected: [], restored });
    }
    let allowIds = null;
    if (context !== undefined) {
      if (!isObj(context) || !Array.isArray(context.actors)) {
        const { restored } = clearSilhouettes();
        return fail(['silhouette context must be { actors, camPos, playerPos }'],
          { applied: [], rejected: [], restored });
      }
      const filtered = filterSilhouetteCandidates(
        context.actors, context.camPos, context.playerPos, { ...context, limits });
      if (!filtered.valid) {
        const { restored } = clearSilhouettes();
        return fail(['silhouette context has invalid camPos/playerPos'],
          { applied: [], rejected: [], restored });
      }
      allowIds = new Set(filtered.candidateIds);
    }
    if (actorObjects === undefined || actorObjects === null) {
      const { restored } = clearSilhouettes();
      if (silhouettes.length === 0) return { ok: true, errors: [], applied: [], rejected: [], restored };
      const rejected = silhouettes.slice(0, limits.maxOccluders)
        .map((entry) => ({
          id: isObj(entry) && entry.id !== undefined ? String(entry.id) : null,
          reason: 'no-actor-objects',
        }));
      return fail(['actorObjects not provided; silhouettes cleared'], { applied: [], rejected, restored });
    }
    if (typeof actorObjects !== 'object') {
      const { restored } = clearSilhouettes();
      return fail(['actorObjects must be a Map or object'], { applied: [], rejected: [], restored });
    }

    const applied = [];
    const rejected = [];
    const keep = new Set();
    const seenIds = new Set();
    const cap = Math.min(silhouettes.length, limits.maxOccluders);
    // 요청 목록에 없는 기존 바인딩을 먼저 복원해, 같은 메시의 소유 이전이
    // 같은 호출에서 가능하게 한다(이전 소유자가 메시를 붙잡고 있지 않음).
    const requestedIds = new Set();
    for (let i = 0; i < cap; i++) {
      const entry = silhouettes[i];
      if (isObj(entry) && (typeof entry.id === 'string' || typeof entry.id === 'number')) {
        requestedIds.add(String(entry.id));
      }
    }
    let restored = 0;
    for (const id of [...xrayState.keys()]) {
      if (!requestedIds.has(id) && restoreSilhouette(id)) restored += 1;
    }
    for (let i = 0; i < cap; i++) {
      const entry = silhouettes[i];
      const id = isObj(entry) && (typeof entry.id === 'string' || typeof entry.id === 'number')
        ? String(entry.id) : null;
      if (!id) { rejected.push({ id: null, reason: 'invalid-silhouette' }); continue; }
      if (seenIds.has(id)) { rejected.push({ id, reason: 'duplicate' }); continue; }
      seenIds.add(id);
      if (allowIds && !allowIds.has(id)) { rejected.push({ id, reason: 'not-allowlisted' }); continue; }
      if (applied.length >= limits.maxSilhouettes) { rejected.push({ id, reason: 'silhouette-limit' }); continue; }
      let root = null;
      try { root = actorObject(actorObjects, id); } catch { root = null; }
      if (!root || typeof root !== 'object') { rejected.push({ id, reason: 'unknown-actor' }); continue; }
      const collected = collectActorMeshes(root);
      if (collected.error || collected.meshes.length === 0) {
        if (xrayState.has(id)) restoreSilhouette(id);
        rejected.push({ id, reason: collected.error || 'no-mesh-material' });
        continue;
      }
      const style = normalizeXrayStyle(entry.style);
      const styleKey = `${style.opacity}|${style.renderOrder}|${style.color}`;
      const existing = xrayState.get(id);
      if (existing) {
        const meshSet = new Set(collected.meshes);
        const identityIntact = existing.root === root
          && existing.entries.length === collected.meshes.length
          && existing.entries.every((en) => meshSet.has(en.mesh) && en.mesh.material === en.ownedMaterial);
        if (identityIntact) {
          if (existing.styleKey !== styleKey) {
            // owned clone 만 갱신 — 다른 액터의 실루엣 스타일에 영향 없음
            for (const en of existing.entries) {
              const values = Array.isArray(en.ownedMaterial) ? en.ownedMaterial : [en.ownedMaterial];
              for (const owned of values) styleOwnedMaterial(owned, style, true);
              if (en.mesh.renderOrder === en.ownedRenderOrder) en.mesh.renderOrder = style.renderOrder;
              en.ownedRenderOrder = style.renderOrder;
            }
            existing.styleKey = styleKey;
          }
          applied.push(id);
          keep.add(id);
          continue;
        }
        // 루트/메시/재질이 바뀜 — 이전 바인딩을 먼저 복원한 뒤 새로 바인딩한다.
        restoreSilhouette(id);
      }
      if (collected.meshes.some((mesh) => xrayMeshOwner.has(mesh))) {
        rejected.push({ id, reason: 'shared-mesh' });
        continue;
      }
      // 전부 clone 을 준비한 뒤에만 교체한다(부분 적용 금지).
      const prepared = [];
      let cloneFailed = false;
      for (const mesh of collected.meshes) {
        const ownedMaterial = cloneMaterialValue(mesh.material, style);
        if (!ownedMaterial) { cloneFailed = true; break; }
        prepared.push({
          mesh,
          originalMaterial: mesh.material,
          ownedMaterial,
          originalRenderOrder: mesh.renderOrder,
          ownedRenderOrder: style.renderOrder,
        });
      }
      if (cloneFailed) {
        const seen = new Set();
        for (const en of prepared) disposeOwnedMaterialValue(en.ownedMaterial, seen);
        rejected.push({ id, reason: 'invalid-material' });
        continue;
      }
      try {
        for (const en of prepared) {
          en.mesh.material = en.ownedMaterial;
          en.mesh.renderOrder = en.ownedRenderOrder;
        }
      } catch {
        const seen = new Set();
        for (const en of prepared) {
          if (en.mesh.material === en.ownedMaterial) en.mesh.material = en.originalMaterial;
          if (en.mesh.renderOrder === en.ownedRenderOrder) en.mesh.renderOrder = en.originalRenderOrder;
          disposeOwnedMaterialValue(en.ownedMaterial, seen);
        }
        rejected.push({ id, reason: 'apply-failed' });
        continue;
      }
      xrayState.set(id, { root, entries: prepared, styleKey });
      for (const en of prepared) xrayMeshOwner.set(en.mesh, id);
      applied.push(id);
      keep.add(id);
    }
    if (silhouettes.length > cap) {
      rejected.push({ id: null, reason: 'silhouette-scan-limit', count: silhouettes.length - cap });
    }
    for (const id of [...xrayState.keys()]) {
      if (!keep.has(id) && restoreSilhouette(id)) restored += 1;
    }
    return { ok: true, errors: [], applied, rejected, restored };
  }

  /* ── 프레임 업데이트: allowlist → 주입된 getOccludedActors → 재검증 → 적용 ── */
  function update(camPos, playerPos, actors, actorObjects, rawOpts) {
    const cleanup = () => {
      const restoredStanding = restoreStanding(null);
      const { restored } = clearSilhouettes();
      return { restoredStanding, restoredSilhouettes: restored };
    };
    if (disposed) return fail(['renderer disposed']);
    if (typeof deps.getOccludedActors !== 'function') {
      return fail(['deps.getOccludedActors not injected'], cleanup());
    }
    if (!Array.isArray(actors)) {
      return fail(['actors must be an array'], cleanup());
    }
    const opts = isObj(rawOpts) ? rawOpts : {};
    const filtered = filterSilhouetteCandidates(actors, camPos, playerPos, { ...opts, limits });
    if (!filtered.valid) {
      return fail(['camPos/playerPos must have finite x/z'], cleanup());
    }
    // activeOnly:false 등 자격 우회 옵션은 전달하지 않는다.
    const safeOpts = { activeOnly: true };
    if (isNum(opts.rayRadius)) safeOpts.rayRadius = clamp(opts.rayRadius, 0, 1);
    if (typeof opts.walls === 'boolean') safeOpts.walls = opts.walls;
    if (typeof opts.pillars === 'boolean') safeOpts.pillars = opts.pillars;
    let report;
    try {
      report = deps.getOccludedActors(camPos, playerPos, filtered.candidates, layout, safeOpts);
    } catch (err) {
      return fail([`getOccludedActors threw: ${err && err.message ? err.message : String(err)}`], cleanup());
    }
    if (!isObj(report)) {
      return fail(['getOccludedActors returned invalid report'], cleanup());
    }
    const silPlan = planSilhouettesFromReport(report, actors, camPos, playerPos, { ...opts, limits });
    // 기하 증거 재검증: 리포트가 지목한 가림이 실제 레이아웃 벽/기둥과 카메라→대상
    // 구간으로 성립하는지 확인한다(임의 리포트의 tall_back/실루엣 지목 차단).
    const cam = toXZPoint(camPos);
    const player = toXZPoint(playerPos);
    const rayR = isNum(safeOpts.rayRadius) ? safeOpts.rayRadius : 0.35;
    const wallById = new Map(layout.colliders.map((w) => [w.id, w]));
    const pillarById = new Map(layout.pillars.map((pl) => [pl.id, pl]));
    const segSegClosest = (ax, az, bx, bz, cx, cz, dx, dz) => {
      const d1x = bx - ax, d1z = bz - az, d2x = dx - cx, d2z = dz - cz;
      const rx = ax - cx, rz = az - cz;
      const a = d1x * d1x + d1z * d1z, e = d2x * d2x + d2z * d2z, f = d2x * rx + d2z * rz;
      let sParam = 0, tParam = 0;
      if (a <= EPS && e <= EPS) return { dist: Math.hypot(rx, rz), t: 0 };
      if (a <= EPS) {
        tParam = clamp(f / e, 0, 1);
      } else {
        const c = d1x * rx + d1z * rz;
        if (e <= EPS) {
          sParam = clamp(-c / a, 0, 1);
        } else {
          const b = d1x * d2x + d1z * d2z;
          const denom = a * e - b * b;
          sParam = denom > EPS ? clamp((b * f - c * e) / denom, 0, 1) : 0;
          tParam = (b * sParam + f) / e;
          if (tParam < 0) { tParam = 0; sParam = clamp(-c / a, 0, 1); }
          else if (tParam > 1) { tParam = 1; sParam = clamp((b - c) / a, 0, 1); }
        }
      }
      const px1 = ax + d1x * sParam, pz1 = az + d1z * sParam;
      const px2 = cx + d2x * tParam, pz2 = cz + d2z * tParam;
      return { dist: Math.hypot(px1 - px2, pz1 - pz2), t: sParam };
    };
    const wallBlocksTarget = (w, tx, tz) => {
      const res = segSegClosest(cam.x, cam.z, tx, tz, w.x1, w.z1, w.x2, w.z2);
      return res.dist <= rayR + 1e-6 && res.t > 0.005 && res.t <= 1;
    };
    const pillarBlocksTarget = (pl, tx, tz) => {
      const dx = tx - cam.x, dz = tz - cam.z;
      const len2 = dx * dx + dz * dz;
      if (len2 <= EPS) return false;
      const tCl = clamp(((pl.x - cam.x) * dx + (pl.z - cam.z) * dz) / len2, 0, 1);
      const gap = Math.hypot(pl.x - (cam.x + dx * tCl), pl.z - (cam.z + dz * tCl)) - pl.r;
      return gap <= rayR + 1e-6 && tCl > 0.005;
    };
    const targetOccluded = (tx, tz) => {
      if (safeOpts.walls !== false) {
        for (const w of layout.colliders) if (wallBlocksTarget(w, tx, tz)) return true;
      }
      if (safeOpts.pillars !== false) {
        for (const pl of layout.pillars) if (pillarBlocksTarget(pl, tx, tz)) return true;
      }
      return false;
    };
    const geometryRejected = [];
    silPlan.show = silPlan.show.filter((entry) => {
      const actor = silPlan.candidates.find((a) => String(a.id) === entry.id);
      if (actor && targetOccluded(Number(actor.x), Number(actor.z))) return true;
      geometryRejected.push({ id: entry.id, reason: 'occlusion-geometry-mismatch' });
      return false;
    });
    silPlan.showIds = silPlan.show.map((entry) => entry.id);
    silPlan.rejected.push(...geometryRejected);
    // occluder 는 player 또는 allowlist 액터를 실제로 가린다는 blocks 증거가 있을 때만 채택.
    const candidateIds = new Set(silPlan.candidateIds);
    const keptOccluders = [];
    const rejectedOccluders = [];
    const rawOccluders = Array.isArray(report.occluders) ? report.occluders : [];
    const occCap = Math.min(rawOccluders.length, limits.maxOccluders);
    for (let i = 0; i < occCap; i++) {
      const o = rawOccluders[i];
      if (!isObj(o) || typeof o.id !== 'string') continue;
      const blocks = Array.isArray(o.blocks) ? o.blocks.map((b) => String(b)) : null;
      if (!blocks || !blocks.some((b) => b === 'player' || candidateIds.has(b))) {
        rejectedOccluders.push({ id: o.id, reason: 'blocks-ineligible-only' });
        continue;
      }
      const targets = blocks
        .filter((b) => b === 'player' || candidateIds.has(b))
        .map((b) => (b === 'player'
          ? player
          : (() => {
            const actor = silPlan.candidates.find((a) => String(a.id) === b);
            return actor ? { x: Number(actor.x), z: Number(actor.z) } : null;
          })()))
        .filter(Boolean);
      const wall = wallById.get(o.id);
      const pillar = pillarById.get(o.id);
      const geometryOk = targets.some((t) => (wall && safeOpts.walls !== false && wallBlocksTarget(wall, t.x, t.z))
        || (pillar && safeOpts.pillars !== false && pillarBlocksTarget(pillar, t.x, t.z)));
      if (!geometryOk) {
        rejectedOccluders.push({ id: o.id, reason: 'occluder-geometry-mismatch' });
        continue;
      }
      keptOccluders.push(o);
    }
    const cut = applyOcclusion({ occluders: keptOccluders });
    let sil;
    if (actorObjects === undefined || actorObjects === null) {
      const { restored } = clearSilhouettes();
      sil = {
        ok: true, errors: [], applied: [],
        rejected: silPlan.show.map((entry) => ({ id: entry.id, reason: 'no-actor-objects' })),
        restored,
      };
    } else {
      sil = applySilhouettes(silPlan.show, actorObjects);
    }
    const sanitizedReport = {
      ...report,
      silhouettes: silPlan.show,
      occludedActors: silPlan.showIds,
      occluders: keptOccluders,
      cutaway: Object.fromEntries(keptOccluders.map((o) => [o.id, { opacity: o.opacity, heightScale: o.heightScale }])),
      playerOccluded: silPlan.playerOccluded,
    };
    return {
      ok: cut.ok && sil.ok, errors: [...(cut.errors || []), ...(sil.errors || [])],
      report: sanitizedReport, cutaway: cut, silhouettes: sil,
      candidates: silPlan.candidateIds,
      excluded: silPlan.excluded,
      rejectedSilhouettes: silPlan.rejected,
      rejectedOccluders,
      playerOccluded: silPlan.playerOccluded,
      actorsConsidered: filtered.candidates.length,
      actorsTruncated: filtered.scanTruncated
        || silPlan.excluded.some((e) => e.reason === 'actor-limit'),
    };
  }

  function moveCircle(from, delta, radius, rawOpts) {
    if (disposed) {
      const pt = toXZPoint(from);
      const x = pt ? pt.x : NaN;
      const z = pt ? pt.z : NaN;
      return {
        ok: false, x, z, hit: false, hits: [], substeps: 0, slides: 0, truncated: false,
        restored: true, blocked: true, lastValid: { x, z }, maxStep: null, recovered: false,
        errors: ['renderer disposed'],
      };
    }
    return sweptMoveCircle(layout, from, delta, radius, rawOpts, deps);
  }

  /** dispose 멱등: owned 자원과 실루엣 clone 만 해제. 호스트 자원은 복원만 하고 해제하지 않는다. */
  function dispose() {
    if (disposed) return { ok: true, errors: [], disposed: true, alreadyDisposed: true, resourcesDisposed: 0 };
    disposed = true;
    clearSilhouettes();
    const seen = new Set();
    let n = 0;
    for (const res of ownedResources) n += disposeResource(res, seen);
    ownedResources.clear();
    if (group) {
      // owned 메시만 그룹에서 제거 — 호스트가 넣은 자식은 건드리지 않는다.
      if (Array.isArray(group.children)) {
        for (const mesh of [...ownedMeshes]) {
          if (mesh.parent === group && typeof group.remove === 'function') {
            try { group.remove(mesh); } catch { /* 호스트 소유 — 무시 */ }
          }
        }
        group.children = group.children.filter((child) => !ownedMeshes.has(child));
      }
      if (group.parent && typeof group.parent.remove === 'function') {
        try { group.parent.remove(group); } catch { /* 호스트 소유 — 무시 */ }
      }
    }
    ownedMeshes.clear();
    registry.clear();
    handle.group = null;
    group = null;
    return { ok: true, errors: [], disposed: true, alreadyDisposed: false, resourcesDisposed: n };
  }
}

export default {
  MODULE_ID, MODULE_VERSION, HARD_LIMITS, DEFAULT_LIMITS, CUTAWAY_CLAMP, XRAY_CLAMP,
  SILHOUETTE_LIMITS, validateLayoutForRender, planDungeonGeometry, sweptMoveCircle,
  silhouetteEligibility, isSilhouetteEligible, filterSilhouetteCandidates,
  planSilhouettesFromReport, createDungeonRenderer,
};
