// dungeon_layout_renderer_v90.js — 《다크 솔트》 v9.0 멀티룸 던전 레이아웃 렌더러(독립 모듈)
// ════════════════════════════════════════════════════════════════════════════
// dungeon_layout_v90.js 의 컴파일된 레이아웃(rooms/walkRects/polygon/colliders/
// pillars/arches/props/exit)을 받아
//   ① 순수 지오메트리 플랜(planDungeonGeometry) — THREE 없이 결정론적으로 생성·검증 가능
//   ② 선택적 THREE 씬 생성(createDungeonRenderer) — THREE 는 deps 로 주입, import 0
//   ③ 컷어웨이/X-ray 제한 적용 — 알려진 id 만, 개수 상한, 값 클램프, tall_back 은
//      실제 occluder 증거가 있을 때만, 적용 해제 시 standing 상태로 복원
//   ④ swept CCD 원형 이동(moveCircle/sweptMoveCircle) — 벽 캡슐·기둥 원에 대한
//      연속 충돌(TOI) + bounded substeps + 슬라이드, 실패 시 시작 위치로 복원(fail-closed)
//   ⑤ dispose 멱등 — geometry/material 중복 해제 방지, X-ray 로 건드린 호스트 재질 복원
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
export const MODULE_VERSION = '90.0.0';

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
export function validateLayoutForRender(layout, limits) {
  const lim = limits && isObj(limits) ? limits : DEFAULT_LIMITS;
  const errors = [];
  if (!isObj(layout)) return { ok: false, errors: ['layout must be an object'] };
  for (const key of ['colliders', 'pillars', 'arches', 'walkRects']) {
    if (!Array.isArray(layout[key])) errors.push(`layout.${key} must be an array`);
  }
  if (errors.length) return { ok: false, errors };
  if (layout.colliders.length === 0) errors.push('layout.colliders must not be empty');
  if (layout.walkRects.length === 0 && !layout.polygon) errors.push('layout has no floor geometry');
  if (layout.colliders.length > lim.maxWalls) errors.push(`walls ${layout.colliders.length} > limit ${lim.maxWalls}`);
  if (layout.pillars.length > lim.maxPillars) errors.push(`pillars ${layout.pillars.length} > limit ${lim.maxPillars}`);
  if (layout.arches.length > lim.maxArches) errors.push(`arches ${layout.arches.length} > limit ${lim.maxArches}`);
  if (layout.walkRects.length > lim.maxFloorRects) errors.push(`floorRects ${layout.walkRects.length} > limit ${lim.maxFloorRects}`);
  if (Array.isArray(layout.props) && layout.props.length > lim.maxProps) errors.push(`props ${layout.props.length} > limit ${lim.maxProps}`);
  if (!isObj(layout.playerStart) || !isNum(layout.playerStart.x) || !isNum(layout.playerStart.z)) {
    errors.push('layout.playerStart must have finite x/z');
  }
  const seen = new Set();
  const claimId = (kind, id) => {
    if (typeof id !== 'string' || id.length === 0) { errors.push(`${kind} id must be a non-empty string`); return; }
    const key = kind + ':' + id;
    if (seen.has(key)) errors.push(`duplicate ${kind} id ${id}`);
    seen.add(key);
  };
  for (const w of layout.colliders) {
    if (!isObj(w)) { errors.push('wall must be an object'); continue; }
    claimId('wall', w.id);
    if (![w.x1, w.z1, w.x2, w.z2, w.nx, w.nz].every(isNum)) { errors.push(`wall ${w.id} has non-finite geometry`); continue; }
    if (Math.hypot(w.x2 - w.x1, w.z2 - w.z1) <= 1e-6) errors.push(`wall ${w.id} has zero length`);
    const nl = Math.hypot(w.nx, w.nz);
    if (Math.abs(nl - 1) > 0.01) errors.push(`wall ${w.id} normal is not unit (${round4(nl)})`);
    if (!['low_south', 'side', 'tall_back'].includes(w.cutawayRole)) errors.push(`wall ${w.id} cutawayRole invalid`);
  }
  for (const p of layout.pillars) {
    if (!isObj(p)) { errors.push('pillar must be an object'); continue; }
    claimId('pillar', p.id);
    if (![p.x, p.z, p.r].every(isNum) || p.r <= 0) errors.push(`pillar ${p.id} has invalid x/z/r`);
  }
  for (const a of layout.arches) {
    if (!isObj(a)) { errors.push('arch must be an object'); continue; }
    claimId('arch', a.id);
    if (![a.x, a.z, a.width].every(isNum) || a.width <= 0) errors.push(`arch ${a.id} has invalid x/z/width`);
    if (a.orientation !== 'x' && a.orientation !== 'z') errors.push(`arch ${a.id} orientation must be x|z`);
  }
  for (const r of layout.walkRects) {
    if (!isObj(r) || ![r.x1, r.z1, r.x2, r.z2].every(isNum) || r.x2 <= r.x1 || r.z2 <= r.z1) {
      errors.push('walkRect has invalid bounds');
    }
  }
  if (layout.polygon !== null && layout.polygon !== undefined) {
    if (!Array.isArray(layout.polygon) || layout.polygon.length < 3
      || !layout.polygon.every((p) => Array.isArray(p) && isNum(p[0]) && isNum(p[1]))) {
      errors.push('layout.polygon must be >= 3 finite [x,z] points or null');
    }
  }
  if (layout.props !== undefined && !Array.isArray(layout.props)) errors.push('layout.props must be an array');
  if (Array.isArray(layout.props)) {
    for (const p of layout.props) {
      if (!isObj(p)) { errors.push('prop must be an object'); continue; }
      claimId('prop', p.id);
      if (![p.x, p.z].every(isNum)) errors.push(`prop ${p.id} has invalid x/z`);
    }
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
      if (!isObj(s) || !isNum(s.x) || !isNum(s.z)) continue;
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
 *  반환: { ok, x, z, hit, hits[{kind,id,t}], substeps, slides, truncated, restored, errors }
 *  ok:false 면 (x,z) 는 항상 시작 위치(복원)다.
 */
export function sweptMoveCircle(layout, from, delta, radius, rawOpts, deps) {
  const restored = (errors, extra) => Object.assign({
    ok: false, x: isObj(from) || Array.isArray(from) ? Number(from.x !== undefined ? from.x : from[0]) : NaN,
    z: isObj(from) || Array.isArray(from) ? Number(from.z !== undefined ? from.z : from[1]) : NaN,
    hit: false, hits: [], substeps: 0, slides: 0, truncated: false, restored: true, errors,
  }, extra || {});
  const toXZ = (p) => {
    if (Array.isArray(p) && p.length >= 2) return { x: Number(p[0]), z: Number(p[1]) };
    if (isObj(p)) return { x: Number(p.x), z: Number(p.z) };
    return null;
  };
  const start = toXZ(from);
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
  const maxSubsteps = clamp(
    isNum(opts.maxSubsteps) ? Math.floor(opts.maxSubsteps) : lim.limits.maxSubsteps,
    1, HARD_LIMITS.maxSubsteps);
  const maxSlides = clamp(
    isNum(opts.maxSlides) ? Math.floor(opts.maxSlides) : lim.limits.maxSlides,
    0, HARD_LIMITS.maxSlides);
  const maxStep = clamp(isNum(opts.maxStep) ? opts.maxStep : Math.min(0.25, radius * 0.5), 0.01, 0.5);

  const walkable = (x, z) => {
    if (!internalWalkable(layout, x, z, radius)) return false;
    if (deps && typeof deps.isWalkable === 'function') {
      try { return deps.isWalkable(layout, x, z, radius) === true; } catch { return false; }
    }
    return true;
  };
  if (!walkable(start.x, start.z)) return restored(['start position is not walkable']);

  const dist = Math.hypot(d.x, d.z);
  if (dist <= EPS) {
    return { ok: true, x: start.x, z: start.z, hit: false, hits: [], substeps: 0, slides: 0, truncated: false, restored: false, errors: [] };
  }
  let needed = Math.ceil(dist / maxStep);
  let truncated = false;
  let moveX = d.x, moveZ = d.z;
  if (needed > maxSubsteps) {
    if (opts.requireComplete === true) {
      return restored([`move needs ${needed} substeps > bound ${maxSubsteps}`], { truncated: true, substeps: 0 });
    }
    const scale = (maxSubsteps * maxStep) / dist;
    moveX *= scale; moveZ *= scale;
    needed = maxSubsteps;
    truncated = true;
  }

  let px = start.x, pz = start.z;
  const hits = [];
  let slides = 0;
  const stepX = moveX / needed, stepZ = moveZ / needed;
  for (let s = 0; s < needed; s++) {
    let rx = stepX, rz = stepZ; // 이 서브스텝의 남은 이동
    for (let iter = 0; iter <= maxSlides; iter++) {
      if (Math.hypot(rx, rz) <= EPS) break;
      let best = null;
      for (const w of layout.colliders) {
        const h = sweptCircleWall(px, pz, rx, rz, w, radius);
        if (h && (!best || h.t < best.t)) best = h;
      }
      for (const p of layout.pillars) {
        const h = sweptCirclePillar(px, pz, rx, rz, p, radius);
        if (h && (!best || h.t < best.t)) best = h;
      }
      if (!best) { px += rx; pz += rz; rx = 0; rz = 0; break; }
      // 접촉 지점까지 이동(법선 방향으로 미세 후퇴해 경계 겹침 방지)
      const adv = Math.max(0, best.t - 1e-9);
      px += rx * adv + best.nx * 1e-7;
      pz += rz * adv + best.nz * 1e-7;
      // 같은 벽에 계속 눌리는 경우 hit 기록이 서브스텝 수만큼 불어나지 않게 연속 중복 제거
      const lastHit = hits[hits.length - 1];
      if (!lastHit || lastHit.id !== best.id || lastHit.kind !== best.kind) {
        hits.push(Object.freeze({ kind: best.kind, id: best.id, t: round4(best.t), substep: s }));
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

  if (!walkable(px, pz)) {
    // 주입된 resolve 로 1회 복구 시도 → 그래도 불가하면 시작 위치 복원
    let recovered = null;
    if (deps && typeof deps.resolveCircleCollision === 'function') {
      try {
        const res = deps.resolveCircleCollision(layout, px, pz, radius);
        if (res && isNum(res.x) && isNum(res.z) && walkable(res.x, res.z)) recovered = res;
      } catch { recovered = null; }
    }
    if (!recovered) {
      return restored(['final position not walkable; restored to start'],
        { hit: hits.length > 0, hits, substeps: needed, slides, truncated });
    }
    px = recovered.x; pz = recovered.z;
  }
  // 최종 좌표는 반올림하지 않는다 — 경계 접촉 위치를 반올림하면 벽 거리 < r 로
  // 밀려 들어가 호스트 isWalkable 이 거짓이 될 수 있다.
  return {
    ok: true, x: px, z: pz,
    hit: hits.length > 0, hits, substeps: needed, slides, truncated,
    restored: false, errors: [],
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
  const registry = new Map(); // cutaway id -> { entry, mesh, material }
  const xrayState = new Map(); // actorId -> { material, saved }
  const xrayMaterialOwner = new Map(); // material -> actorId (공유 재질 보호)

  const handle = {
    ok: true, errors: [], plan, group: null,
    get disposed() { return disposed; },
    applyOcclusion, applySilhouettes, clearSilhouettes, update, moveCircle, dispose,
    registrySize: () => registry.size,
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

  // ── 생성: 도중 예외 시 만든 리소스 전부 해제, 부분 그룹 반환 금지
  const created = [];
  try {
    group = new THREE.Group();
    created.push(group);
    if (group.userData && typeof group.userData === 'object') {
      group.userData.moduleId = MODULE_ID;
      group.userData.layoutId = plan.layoutId;
      group.userData.floor = plan.floor;
    }
    const unitBox = new THREE.BoxGeometry(1, 1, 1); created.push(unitBox);
    const unitCylinder = new THREE.CylinderGeometry(1, 1, 1, 16); created.push(unitCylinder);
    const sharedMaterials = new Map();
    const materialFor = (key, unique) => {
      const spec = MATERIAL_SPECS[key] || MATERIAL_SPECS.prop;
      if (!unique && sharedMaterials.has(key)) return sharedMaterials.get(key);
      const m = new MaterialCtor({ ...spec });
      created.push(m);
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
        created.push(geometry);
        if (typeof geometry.rotateX === 'function') geometry.rotateX(-Math.PI / 2);
      }
      const cutawayable = entry.kind === 'wall' || entry.kind === 'pillar';
      const material = materialFor(entry.materialKey, cutawayable); // 컷어웨이는 개별 재질 필수
      const mesh = new THREE.Mesh(geometry, material);
      created.push(mesh);
      setXYZ(mesh.position, entry.position.x, entry.position.y, entry.position.z);
      setXYZ(mesh.scale, entry.scale.x, entry.scale.y, entry.scale.z);
      if (mesh.rotation) mesh.rotation.y = entry.rotationY;
      mesh.visible = entry.visible;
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
    for (const obj of collectMeshes(group, [])) {
      n += disposeResource(obj.geometry, seen);
      n += disposeResource(obj.material, seen);
    }
    for (const obj of created) n += disposeResource(obj, seen);
    registry.clear();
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
   */
  function applyOcclusion(report) {
    if (disposed) return fail(['renderer disposed'], { applied: [], rejected: [], restored: 0 });
    if (!isObj(report)) return fail(['occlusion report must be an object'], { applied: [], rejected: [], restored: 0 });
    const evidence = new Map(); // id -> guide (occluder 증거 있음)
    const mapOnly = new Map();
    if (Array.isArray(report.occluders)) {
      for (const o of report.occluders) {
        if (!isObj(o) || typeof o.id !== 'string' || o.occluding === false) continue;
        if (o.kind !== undefined && o.kind !== 'wall' && o.kind !== 'pillar') continue;
        if (!evidence.has(o.id)) evidence.set(o.id, o);
      }
    }
    if (isObj(report.cutaway)) {
      for (const [id, g] of Object.entries(report.cutaway)) {
        if (!evidence.has(id) && isObj(g)) mapOnly.set(id, g);
      }
    }
    const applied = [];
    const rejected = [];
    const keep = new Set();
    const tryApply = (id, guide, hasEvidence) => {
      const rec = registry.get(id);
      if (!rec) { rejected.push({ id, reason: 'unknown-id' }); return; }
      if (applied.length >= limits.maxCutaway) { rejected.push({ id, reason: 'cutaway-limit' }); return; }
      if (rec.entry.cutawayRole === 'tall_back' && !hasEvidence) {
        rejected.push({ id, reason: 'tall-back-needs-occluder-evidence' }); return;
      }
      if (applyCutawayTo(id, guide)) { applied.push(id); keep.add(id); }
      else rejected.push({ id, reason: 'apply-failed' });
    };
    for (const [id, g] of evidence) tryApply(id, g, true);
    for (const [id, g] of mapOnly) tryApply(id, g, false);
    const restored = restoreStanding(keep);
    return { ok: true, errors: [], applied, rejected, restored };
  }

  /* ── X-ray 실루엣 ─────────────────────────────────────────────────── */
  function actorObject(actorObjects, id) {
    if (!actorObjects) return null;
    if (typeof actorObjects.get === 'function') return actorObjects.get(id) || null;
    if (isObj(actorObjects)) return actorObjects[id] || null;
    return null;
  }
  /**
   * applySilhouettes(silhouettes, actorObjects) — 가려진 몹만, maxSilhouettes 상한.
   * 호스트 재질을 건드리기 전 원본을 저장하고 clear/dispose 에서 정확히 복원한다.
   * 다른 액터와 공유 중인 재질은 거부(공유 재질 오염 방지). 목록 밖 액터는 복원.
   */
  function applySilhouettes(silhouettes, actorObjects) {
    if (disposed) return fail(['renderer disposed'], { applied: [], rejected: [], restored: 0 });
    if (!Array.isArray(silhouettes)) return fail(['silhouettes must be an array'], { applied: [], rejected: [], restored: 0 });
    const applied = [];
    const rejected = [];
    const keep = new Set();
    const seenIds = new Set();
    for (const s of silhouettes) {
      const id = isObj(s) && typeof s.id === 'string' ? s.id : null;
      if (!id) { rejected.push({ id: null, reason: 'invalid-silhouette' }); continue; }
      if (seenIds.has(id)) { rejected.push({ id, reason: 'duplicate' }); continue; }
      seenIds.add(id);
      if (applied.length >= limits.maxSilhouettes) { rejected.push({ id, reason: 'silhouette-limit' }); continue; }
      const obj = actorObject(actorObjects, id);
      const material = obj && isObj(obj.material) ? obj.material : null;
      if (!obj || !material || Array.isArray(material)) { rejected.push({ id, reason: 'unknown-actor-or-material' }); continue; }
      const owner = xrayMaterialOwner.get(material);
      if (owner !== undefined && owner !== id) { rejected.push({ id, reason: 'shared-material' }); continue; }
      if (!xrayState.has(id)) {
        xrayState.set(id, {
          material,
          saved: {
            transparent: material.transparent, opacity: material.opacity,
            depthTest: material.depthTest, depthWrite: material.depthWrite,
            renderOrder: obj.renderOrder,
          },
          obj,
        });
        xrayMaterialOwner.set(material, id);
      }
      const style = isObj(s.style) ? s.style : {};
      material.transparent = true;
      material.opacity = clamp(isNum(style.fillOpacity) ? style.fillOpacity : 0.5, XRAY_CLAMP.minOpacity, XRAY_CLAMP.maxOpacity);
      material.depthTest = false;
      material.depthWrite = false;
      obj.renderOrder = clamp(isNum(style.renderOrder) ? Math.floor(style.renderOrder) : 40,
        XRAY_CLAMP.minRenderOrder, XRAY_CLAMP.maxRenderOrder);
      applied.push(id);
      keep.add(id);
    }
    let restored = 0;
    for (const id of [...xrayState.keys()]) {
      if (!keep.has(id) && restoreSilhouette(id)) restored += 1;
    }
    return { ok: true, errors: [], applied, rejected, restored };
  }
  function restoreSilhouette(id) {
    const st = xrayState.get(id);
    if (!st) return false;
    st.material.transparent = st.saved.transparent;
    st.material.opacity = st.saved.opacity;
    st.material.depthTest = st.saved.depthTest;
    st.material.depthWrite = st.saved.depthWrite;
    st.obj.renderOrder = st.saved.renderOrder;
    xrayMaterialOwner.delete(st.material);
    xrayState.delete(id);
    return true;
  }
  function clearSilhouettes() {
    let restored = 0;
    for (const id of [...xrayState.keys()]) if (restoreSilhouette(id)) restored += 1;
    return { ok: true, errors: [], restored };
  }

  /* ── 프레임 업데이트: 주입된 getOccludedActors → 컷어웨이 + X-ray ── */
  function update(camPos, playerPos, actors, actorObjects, rawOpts) {
    if (disposed) return fail(['renderer disposed']);
    if (typeof deps.getOccludedActors !== 'function') {
      return fail(['deps.getOccludedActors not injected']);
    }
    const list = Array.isArray(actors) ? actors.slice(0, limits.maxActors) : [];
    let report;
    try {
      report = deps.getOccludedActors(camPos, playerPos, list, layout, isObj(rawOpts) ? rawOpts : {});
    } catch (err) {
      // fail-closed: 컷어웨이/X-ray 를 standing/해제 상태로 되돌리고 실패 보고
      restoreStanding(null);
      clearSilhouettes();
      return fail([`getOccludedActors threw: ${err && err.message ? err.message : String(err)}`]);
    }
    if (!isObj(report)) {
      restoreStanding(null);
      clearSilhouettes();
      return fail(['getOccludedActors returned invalid report']);
    }
    const cut = applyOcclusion(report);
    const sil = actorObjects !== undefined
      ? applySilhouettes(Array.isArray(report.silhouettes) ? report.silhouettes : [], actorObjects)
      : { ok: true, applied: [], rejected: [], restored: 0 };
    return {
      ok: cut.ok && sil.ok, errors: [...(cut.errors || []), ...(sil.errors || [])],
      report, cutaway: cut, silhouettes: sil,
      actorsConsidered: list.length,
      actorsTruncated: Array.isArray(actors) && actors.length > limits.maxActors,
    };
  }

  function moveCircle(from, delta, radius, rawOpts) {
    if (disposed) {
      const x = isObj(from) ? Number(from.x) : (Array.isArray(from) ? Number(from[0]) : NaN);
      const z = isObj(from) ? Number(from.z) : (Array.isArray(from) ? Number(from[1]) : NaN);
      return { ok: false, x, z, hit: false, hits: [], substeps: 0, slides: 0, truncated: false, restored: true, errors: ['renderer disposed'] };
    }
    return sweptMoveCircle(layout, from, delta, radius, rawOpts, deps);
  }

  /** dispose 멱등: 두 번째부터는 아무것도 하지 않는다. 호스트 재질(X-ray)은 복원만 하고 해제하지 않는다. */
  function dispose() {
    if (disposed) return { ok: true, errors: [], disposed: true, alreadyDisposed: true, resourcesDisposed: 0 };
    disposed = true;
    clearSilhouettes();
    const seen = new Set();
    let n = 0;
    if (group) {
      for (const obj of collectMeshes(group, [])) {
        n += disposeResource(obj.geometry, seen);
        n += disposeResource(obj.material, seen);
      }
      if (group.parent && typeof group.parent.remove === 'function') {
        try { group.parent.remove(group); } catch { /* 호스트 소유 — 무시 */ }
      }
      if (Array.isArray(group.children)) group.children.length = 0;
    }
    registry.clear();
    handle.group = null;
    group = null;
    return { ok: true, errors: [], disposed: true, alreadyDisposed: false, resourcesDisposed: n };
  }
}

export default {
  MODULE_ID, MODULE_VERSION, HARD_LIMITS, DEFAULT_LIMITS, CUTAWAY_CLAMP, XRAY_CLAMP,
  validateLayoutForRender, planDungeonGeometry, sweptMoveCircle, createDungeonRenderer,
};
