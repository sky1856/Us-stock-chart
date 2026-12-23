// dungeon_layout_renderer_v90.js — 《다크 솔트》 v9.0 멀티룸 던전 렌더러 (독립 모듈)
// ════════════════════════════════════════════════════════════════════════════
// dungeon_layout_v90(단일 기준 데이터: rooms/corridors/colliders/pillars/arches/bossArena)을
// THREE 씬 그래프로 변환한다. **import 0** — THREE 와 layoutApi(getOccludedActors/isWalkable/
// resolveCircleCollision)는 전부 주입받는다. 본편 배선은 통합 단계에서:
//   import * as THREE from 'three';  import * as layoutApi from './dungeon_layout_v90.js';
//   const r = createDungeonLayoutRenderer({ THREE, layout: layoutApi.getFloorLayout(1), layoutApi });
//   scene.add(r.group);  // 매 프레임: r.updateOcclusion({ camPos, playerPos, actors, actorObjects })
//
// 구조: ① 순수 계획 함수(buildRenderPlan/planCutaway/planSilhouettes/moveWithSweptCollision)
//       — THREE 없이 Node 테스트 가능. ② 얇은 THREE 빌더 — 계획 디스크립터를 메시로 실현.
// 좌표: XZ 미터, +z=남, y=위. 바닥 상면 y≈0, 벽은 y=0 에서 위로 자란다(컷어웨이 시 바닥 고정 축소).
'use strict';

export const BLOCK_META = Object.freeze({
  id: 'dungeon_layout_renderer_v90',
  version: '90.0.0',
  kind: 'renderer',
  title: '멀티룸 던전 레이아웃 렌더러 (3층)',
  imports: Object.freeze([]), // THREE·layoutApi 주입 — 정적 import 없음
  injected: Object.freeze(['THREE', 'layout (dungeon_layout_v90 getFloorLayout 결과)', 'layoutApi {getOccludedActors,isWalkable,resolveCircleCollision}']),
  pureExports: Object.freeze(['buildRenderPlan', 'planCutaway', 'filterSilhouetteCandidates', 'planSilhouettes', 'planSilhouettesFromReport', 'moveWithSweptCollision']),
  exports: Object.freeze(['BLOCK_META', 'RENDER_DEFAULTS', 'buildRenderPlan', 'planCutaway', 'filterSilhouetteCandidates', 'planSilhouettes', 'planSilhouettesFromReport', 'moveWithSweptCollision', 'createDungeonLayoutRenderer']),
  features: Object.freeze([
    '방/복도 바닥, 벽 세그먼트(cutawayRole 상시 반투명·저높이), 기둥, 아치(기둥2+인방+키스톤)',
    '3층 팔각 보스 아레나(CylinderGeometry 8분할 + 림 세그먼트 + 중앙 메달리온)',
    'getOccludedActors 연동: 근접·시야 내 활성 몹만 실루엣(X-ray) + 가림 벽/기둥 동적 컷어웨이',
    'swept CCD 이동 헬퍼: bounded substeps, 실패 시 마지막 유효 위치 반환',
    'dispose 멱등(공유 지오메트리/재질 1회만 해제, 부모에서 분리)',
  ]),
  sideEffects: 'createDungeonLayoutRenderer 호출 시에만 THREE 객체 생성. 순수 계획 함수는 입력 불변.',
});

export const RENDER_DEFAULTS = Object.freeze({
  wallHeight: 3.2, wallThickness: 0.45,
  floorThickness: 0.18,
  pillarHeight: 3.2,
  archPostWidth: 0.55, archPostDepth: 0.7, archLintelHeight: 0.7, archClearHeight: 2.6,
  arenaRimHeight: 0.22, arenaRimThickness: 0.35, arenaMedallionRadius: 2.2,
  silhouetteMaxPlayerDistance: 18, // m — 이보다 먼 몹은 실루엣 후보 제외(화면 밖 정보 누출 방지)
  silhouetteViewRange: 60,         // m — 카메라 거리 상한
  silhouetteFovDeg: 110,           // 카메라→플레이어 축 기준 시야각(전체)
  ccdMaxSubsteps: 32, ccdMaxStepFactor: 0.5, // 서브스텝 길이 ≤ radius*0.5
  colors: Object.freeze({
    floorRoom: 0x4a4238, floorCorridor: 0x3d362e, arena: 0x55483a, arenaRim: 0x8a6f4d,
    wallLowSouth: 0x6b5d4f, wallSide: 0x5d5145, wallTallBack: 0x52463b,
    pillar: 0x776653, arch: 0x8a755a, silhouette: 0xff7a3c,
  }),
});

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round4 = (v) => Math.round(v * 1e4) / 1e4;
const toXZ = (p) => {
  if (Array.isArray(p) && p.length >= 2) return { x: Number(p[0]), z: Number(p[1]) };
  if (p && typeof p === 'object') return { x: Number(p.x), z: Number(p.z) };
  return null;
};
const isActive = (a) => !!a && typeof a === 'object' && a.active !== false && a.alive !== false
  && a.dead !== true && !(isNum(a.hp) && a.hp <= 0);

/* ════════════════════════════════════════════════════════════════════════
   1. 순수 계획 — 레이아웃 → 렌더 디스크립터 (THREE 불필요)
   각 항목: { kind, sourceId, geometry:{type,...}, position:{x,y,z}, rotationY, scale?, material:{...} }
   ════════════════════════════════════════════════════════════════════════ */
function boxItem(kind, sourceId, cx, cy, cz, sx, sy, sz, rotationY, material, extra = {}) {
  return {
    kind, sourceId, geometry: { type: 'box', width: round4(sx), height: round4(sy), depth: round4(sz) },
    position: { x: round4(cx), y: round4(cy), z: round4(cz) }, rotationY: round4(rotationY || 0),
    material, ...extra,
  };
}
/** 세그먼트 (x1,z1)-(x2,z2) 를 길이 방향 박스로: 중심/길이/rotationY(THREE Y회전: +X→(cos,0,-sin)). */
function segmentBox(kind, sourceId, x1, z1, x2, z2, height, thickness, material, extra = {}) {
  const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz);
  return boxItem(kind, sourceId, (x1 + x2) / 2, height / 2, (z1 + z2) / 2,
    len, height, thickness, -Math.atan2(dz, dx), material, { length: round4(len), ...extra });
}

export function buildRenderPlan(layout, opts = {}) {
  if (!layout || !Array.isArray(layout.rooms) || !Array.isArray(layout.colliders)) {
    throw new TypeError('buildRenderPlan: layout(getFloorLayout 결과)이 필요합니다');
  }
  const o = { ...RENDER_DEFAULTS, ...opts, colors: { ...RENDER_DEFAULTS.colors, ...(opts.colors || {}) } };
  const floors = [], walls = [], pillars = [], arches = [], arena = [];

  // ── 바닥: 방 rect + 복도 rect (겹침 z-fighting 방지용 미세 y 오프셋: 방 0 < 복도 .006 < 아레나 .012)
  for (const r of layout.rooms) {
    if (r.shape !== 'rect') continue; // 팔각 아레나는 아래 arena 로
    floors.push(boxItem('floor', r.id, r.x, -o.floorThickness / 2, r.z, r.w, o.floorThickness, r.d, 0,
      { color: o.colors.floorRoom, roughness: 0.95 }, { source: 'room', roomKind: r.kind, topY: 0 }));
  }
  for (const c of layout.corridors || []) {
    c.rects.forEach((rc, i) => {
      floors.push(boxItem('floor', `${c.id}#${i}`, (rc.x1 + rc.x2) / 2, -o.floorThickness / 2 + 0.006,
        (rc.z1 + rc.z2) / 2, rc.x2 - rc.x1, o.floorThickness, rc.z2 - rc.z1, 0,
        { color: o.colors.floorCorridor, roughness: 0.95 }, { source: 'corridor', corridorId: c.id, topY: 0.006 }));
    });
  }

  // ── 벽 세그먼트: cutawayRole 상시 가이드(저남쪽 반투명·저높이 / 측면 부분 / 북쪽 배경 온전)
  const wallColor = { low_south: o.colors.wallLowSouth, side: o.colors.wallSide, tall_back: o.colors.wallTallBack };
  for (const w of layout.colliders) {
    const g = w.cutaway || { opacity: 1, heightScale: 1 };
    const h = o.wallHeight * g.heightScale;
    walls.push(segmentBox('wall', w.id, w.x1, w.z1, w.x2, w.z2, h, o.wallThickness,
      { color: wallColor[w.cutawayRole] ?? o.colors.wallSide, opacity: g.opacity, transparent: g.opacity < 1, depthWrite: g.opacity >= 1, roughness: 0.9 },
      {
        cutawayRole: w.cutawayRole, facing: w.facing, polygonEdge: !!w.polygonEdge,
        baseHeight: o.wallHeight, heightScale: g.heightScale, opacity: g.opacity,
        segment: { x1: w.x1, z1: w.z1, x2: w.x2, z2: w.z2, nx: w.nx, nz: w.nz },
      }));
  }

  // ── 기둥: 몸통(원기둥) + 받침/머리(박스)
  for (const p of layout.pillars || []) {
    const g = p.cutaway || { opacity: 1, heightScale: 1 };
    const mat = { color: o.colors.pillar, opacity: 1, transparent: false, depthWrite: true, roughness: 0.85 };
    pillars.push({
      kind: 'pillar', sourceId: p.id, cutawayRole: 'pillar', roomId: p.roomId,
      geometry: { type: 'cylinder', radiusTop: round4(p.r * 0.88), radiusBottom: round4(p.r), height: o.pillarHeight, radialSegments: 20 },
      position: { x: p.x, y: o.pillarHeight / 2, z: p.z }, rotationY: 0, material: mat,
      baseHeight: o.pillarHeight, heightScale: 1, opacity: 1, occludedGuide: { opacity: g.opacity, heightScale: g.heightScale },
      parts: [
        boxItem('pillarBase', p.id, p.x, 0.18, p.z, p.r * 2.5, 0.36, p.r * 2.5, 0, mat),
        boxItem('pillarCapital', p.id, p.x, o.pillarHeight - 0.18, p.z, p.r * 2.5, 0.36, p.r * 2.5, 0, mat),
      ],
    });
  }

  // ── 아치: orientation 'x'=개구부 폭이 X축(남북 통과), 'z'=Z축(동서 통과). 기둥2+인방+키스톤.
  for (const a of layout.arches || []) {
    const alongX = a.orientation !== 'z';
    const half = a.width / 2 + o.archPostWidth / 2;
    const postH = o.archClearHeight, lintelY = postH + o.archLintelHeight / 2;
    const span = a.width + o.archPostWidth * 2;
    const mat = { color: o.colors.arch, opacity: a.hidden ? 0.85 : 1, transparent: !!a.hidden, depthWrite: true, roughness: 0.8 };
    const at = (off) => alongX ? { x: a.x + off, z: a.z } : { x: a.x, z: a.z + off };
    const postSize = alongX ? [o.archPostWidth, postH, o.archPostDepth] : [o.archPostDepth, postH, o.archPostWidth];
    const lintelSize = alongX ? [span, o.archLintelHeight, o.archPostDepth] : [o.archPostDepth, o.archLintelHeight, span];
    const pL = at(-half), pR = at(half);
    arches.push({
      kind: 'arch', sourceId: a.id, orientation: a.orientation, hidden: !!a.hidden, width: a.width,
      clearHeight: o.archClearHeight, position: { x: a.x, y: 0, z: a.z },
      parts: [
        boxItem('archPost', a.id, pL.x, postH / 2, pL.z, ...postSize, 0, mat),
        boxItem('archPost', a.id, pR.x, postH / 2, pR.z, ...postSize, 0, mat),
        boxItem('archLintel', a.id, a.x, lintelY, a.z, ...lintelSize, 0, mat),
        boxItem('archKeystone', a.id, a.x, lintelY, a.z,
          alongX ? 0.6 : o.archPostDepth + 0.16, o.archLintelHeight + 0.22, alongX ? o.archPostDepth + 0.16 : 0.6, 0, mat),
      ],
    });
  }

  // ── 3층 팔각 아레나: 8분할 원기둥 바닥 + 꼭짓점 림 세그먼트 + 중앙 메달리온
  //    THREE CylinderGeometry 꼭짓점각(atan2(z,x)) = 90°-k·45°-rotationY → rotationY=rotationDeg 면
  //    레이아웃 꼭짓점(rotationDeg+k·45°) 집합과 일치(45° 모듈러). 벽은 colliders(polygonEdge)가 담당.
  const ba = layout.bossArena;
  if (ba) {
    const rotY = (baRoomRotationDeg(layout) * Math.PI) / 180;
    arena.push({
      kind: 'arenaFloor', sourceId: ba.roomId, sides: ba.sides,
      geometry: { type: 'cylinder', radiusTop: ba.circumradius, radiusBottom: ba.circumradius, height: o.floorThickness, radialSegments: ba.sides },
      position: { x: ba.center.x, y: -o.floorThickness / 2 + 0.012, z: ba.center.z }, rotationY: round4(rotY),
      material: { color: o.colors.arena, roughness: 0.92 }, topY: 0.012,
      vertices: ba.vertices.map((v) => [v[0], v[1]]), inradius: ba.inradius,
    });
    const rimMat = { color: o.colors.arenaRim, roughness: 0.7 };
    for (let i = 0; i < ba.vertices.length; i++) {
      const [x1, z1] = ba.vertices[i], [x2, z2] = ba.vertices[(i + 1) % ba.vertices.length];
      arena.push(segmentBox('arenaRim', `${ba.roomId}#rim${i}`, x1, z1, x2, z2,
        o.arenaRimHeight, o.arenaRimThickness, rimMat));
    }
    arena.push({
      kind: 'arenaMedallion', sourceId: ba.roomId,
      geometry: { type: 'cylinder', radiusTop: o.arenaMedallionRadius, radiusBottom: o.arenaMedallionRadius, height: 0.06, radialSegments: 32 },
      position: { x: ba.center.x, y: 0.045, z: ba.center.z }, rotationY: 0,
      material: { color: o.colors.arenaRim, roughness: 0.6 },
    });
  }

  const counts = {
    floors: floors.length, walls: walls.length, pillars: pillars.length, arches: arches.length,
    archParts: arches.reduce((n, a) => n + a.parts.length, 0), arena: arena.length,
    wallsByRole: walls.reduce((m, w) => ((m[w.cutawayRole] = (m[w.cutawayRole] || 0) + 1), m), {}),
  };
  counts.total = counts.floors + counts.walls + counts.pillars * 3 + counts.archParts + counts.arena;
  return { floor: layout.floor, layoutId: layout.id, opts: o, floors, walls, pillars, arches, arena, counts };
}
function baRoomRotationDeg(layout) {
  const room = layout.rooms.find((r) => r.shape === 'polygon');
  return room && isNum(room.rotationDeg) ? room.rotationDeg : 22.5;
}

/* ════════════════════════════════════════════════════════════════════════
   2. 컷어웨이 계획 — 상시 가이드 위에 동적 가림(getOccludedActors 결과)을 겹친다
   반환: { wallStates: Map<id,{opacity,heightScale}>, pillarStates: Map, cutawayWalls[], cutawayPillars[] }
   ════════════════════════════════════════════════════════════════════════ */
export function planCutaway(plan, occlusionReport = null) {
  const wallStates = new Map(), pillarStates = new Map();
  for (const w of plan.walls) wallStates.set(w.sourceId, { opacity: w.opacity, heightScale: w.heightScale });
  for (const p of plan.pillars) pillarStates.set(p.sourceId, { opacity: 1, heightScale: 1 });
  const cutawayWalls = [], cutawayPillars = [];
  const cut = occlusionReport && occlusionReport.cutaway ? occlusionReport.cutaway : {};
  for (const [id, g] of Object.entries(cut)) {
    // 동적 가림은 상시보다 더 투명/낮게만 (min) — tall_back 도 실제로 가릴 때만 낮아진다.
    if (wallStates.has(id)) {
      const s = wallStates.get(id);
      wallStates.set(id, { opacity: Math.min(s.opacity, g.opacity), heightScale: Math.min(s.heightScale, g.heightScale) });
      cutawayWalls.push(id);
    } else if (pillarStates.has(id)) {
      const s = pillarStates.get(id);
      pillarStates.set(id, { opacity: Math.min(s.opacity, g.opacity), heightScale: Math.min(s.heightScale, g.heightScale) });
      cutawayPillars.push(id);
    }
  }
  return { wallStates, pillarStates, cutawayWalls, cutawayPillars };
}

/* ════════════════════════════════════════════════════════════════════════
   3. 실루엣 계획 — 근접·시야 내 활성 몹만 후보 → getOccludedActors 연동
   ════════════════════════════════════════════════════════════════════════ */
/** 후보 필터(순수): 활성 + 플레이어 근접 + 카메라 시야(거리·각도). 제외 사유도 함께 반환. */
export function filterSilhouetteCandidates(actors, camPos, playerPos, opts = {}) {
  const cam = toXZ(camPos), pl = toXZ(playerPos);
  const maxPlayer = isNum(opts.maxPlayerDistance) ? opts.maxPlayerDistance : RENDER_DEFAULTS.silhouetteMaxPlayerDistance;
  const viewRange = isNum(opts.viewRange) ? opts.viewRange : RENDER_DEFAULTS.silhouetteViewRange;
  const fovDeg = isNum(opts.fovDeg) ? opts.fovDeg : RENDER_DEFAULTS.silhouetteFovDeg;
  const candidates = [], excluded = [];
  if (!cam || !pl || !isNum(cam.x) || !isNum(pl.x)) return { candidates, excluded, valid: false };
  // 시야 축: opts.viewForward{x,z} 우선, 없으면 카메라→플레이어 방향.
  let fx = pl.x - cam.x, fz = pl.z - cam.z;
  const vf = toXZ(opts.viewForward);
  if (vf && isNum(vf.x) && (vf.x || vf.z)) { fx = vf.x; fz = vf.z; }
  const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
  const cosHalf = Math.cos((clamp(fovDeg, 1, 360) / 2) * Math.PI / 180);
  for (const a of Array.isArray(actors) ? actors : []) {
    const id = a && a.id != null ? String(a.id) : null;
    if (!isActive(a)) { excluded.push({ id, reason: 'inactive' }); continue; }
    const ax = Number(a.x), az = Number(a.z);
    if (!isNum(ax) || !isNum(az)) { excluded.push({ id, reason: 'bad_position' }); continue; }
    const dPlayer = Math.hypot(ax - pl.x, az - pl.z);
    if (dPlayer > maxPlayer) { excluded.push({ id, reason: 'far_from_player', distance: round4(dPlayer) }); continue; }
    const vx = ax - cam.x, vz = az - cam.z, dCam = Math.hypot(vx, vz);
    if (dCam > viewRange) { excluded.push({ id, reason: 'out_of_view_range', distance: round4(dCam) }); continue; }
    if (dCam > 1e-9 && (vx * fx + vz * fz) / dCam < cosHalf) { excluded.push({ id, reason: 'out_of_view_angle' }); continue; }
    candidates.push(a);
  }
  return { candidates, excluded, valid: true };
}

/** 이미 계산된 getOccludedActors 리포트 → 표시 계획(후보 재필터로 방어). */
export function planSilhouettesFromReport(report, actors, camPos, playerPos, opts = {}) {
  const { candidates, excluded } = filterSilhouetteCandidates(actors, camPos, playerPos, opts);
  const candIds = new Set(candidates.map((a) => String(a.id)));
  const guide = (report && report.silhouetteGuide) || {};
  const show = ((report && report.silhouettes) || [])
    .filter((s) => candIds.has(String(s.id)))
    .map((s) => ({
      id: String(s.id), kind: s.kind, type: s.type ?? null, x: s.x, z: s.z,
      style: {
        color: guide.outlineColor ?? RENDER_DEFAULTS.colors.silhouette,
        opacity: guide.fillOpacity ?? 0.5, depthTest: false, depthWrite: false,
        transparent: true, renderOrder: guide.renderOrder ?? 40, outlineWidth: guide.outlineWidth ?? 2.2,
      },
    }));
  const showIds = new Set(show.map((s) => s.id));
  return {
    show, showIds: [...showIds],
    hideIds: [...candIds].filter((id) => !showIds.has(id)), // 후보지만 안 가려짐 → 실루엣 해제 대상
    candidateIds: [...candIds], excluded,
    playerOccluded: !!(report && report.playerOccluded),
    cutawayWalls: (report && report.cutawayWalls) || [],
    cutawayPillars: (report && report.cutawayPillars) || [],
    report: report || null,
  };
}

/** 후보 필터 후 주입된 getOccludedActors 호출까지 한 번에. layoutApi 없으면 report:null 계획. */
export function planSilhouettes({ camPos, playerPos, actors = [], layout = null, layoutApi = null, getOccludedActors = null, ...opts } = {}) {
  const fn = getOccludedActors || (layoutApi && layoutApi.getOccludedActors);
  const { candidates, excluded } = filterSilhouetteCandidates(actors, camPos, playerPos, opts);
  if (typeof fn !== 'function' || !layout) {
    return { show: [], showIds: [], hideIds: candidates.map((a) => String(a.id)), candidateIds: candidates.map((a) => String(a.id)), excluded, playerOccluded: false, cutawayWalls: [], cutawayPillars: [], report: null, error: 'getOccludedActors/layout 미주입' };
  }
  const report = fn(camPos, playerPos, candidates, layout, opts.occlusionOpts || {});
  const plan = planSilhouettesFromReport(report, actors, camPos, playerPos, opts);
  plan.excluded = excluded;
  return plan;
}

/* ════════════════════════════════════════════════════════════════════════
   4. swept CCD 이동 헬퍼 — bounded substeps, 실패 시 마지막 유효 위치
   ════════════════════════════════════════════════════════════════════════ */
/**
 * moveWithSweptCollision({ layout, layoutApi|isWalkable+resolveCircleCollision,
 *   from:{x,z}, delta:{x,z} | to:{x,z}, radius=0.5, maxSubsteps=32, maxStep })
 * · 서브스텝 길이 ≤ maxStep(기본 radius*0.5) — 얇은 벽 터널링 방지. 필요 스텝이 상한을 넘으면
 *   스텝을 키우지 않고 이동 거리를 잘라낸다(truncated:true) — 상한이 곧 안전 보장.
 * · 각 스텝: 후보 walkable → 채택 / 아니면 resolveCircleCollision 슬라이드 → walkable 이면 채택 /
 *   아니면 축 분리(x만, z만) / 전부 실패 → 그 자리에서 정지(blocked), lastValid 유지.
 * · 시작점이 무효면 resolve 시도, 그래도 무효면 from 그대로 valid:false.
 * 반환 { x,z,lastValid:{x,z},hit,blocked,truncated,valid,substeps,requestedSubsteps,traveled }
 */
export function moveWithSweptCollision(args = {}) {
  const { layout = null, layoutApi = null, radius = 0.5 } = args;
  const isWalkable = args.isWalkable || (layoutApi && layoutApi.isWalkable);
  const resolve = args.resolveCircleCollision || (layoutApi && layoutApi.resolveCircleCollision);
  const from = toXZ(args.from);
  const fail = (x, z, valid) => ({
    x, z, lastValid: { x, z }, hit: true, blocked: true, truncated: false, valid,
    substeps: 0, requestedSubsteps: 0, traveled: 0,
  });
  if (!from || !isNum(from.x) || !isNum(from.z) || typeof isWalkable !== 'function') {
    return fail(from && isNum(from.x) ? from.x : 0, from && isNum(from.z) ? from.z : 0, false);
  }
  const r = isNum(radius) && radius > 0 ? radius : 0.5;
  const walk = (x, z) => { try { return !!isWalkable(layout, x, z, r); } catch { return false; } };
  // 시작점 유효화
  let cur = { x: from.x, z: from.z };
  if (!walk(cur.x, cur.z)) {
    let fixed = null;
    if (typeof resolve === 'function') {
      try { const res = resolve(layout, cur.x, cur.z, r); if (res && walk(res.x, res.z)) fixed = { x: res.x, z: res.z }; } catch { /* noop */ }
    }
    if (!fixed) return fail(from.x, from.z, false);
    cur = fixed;
  }
  const to = toXZ(args.to);
  const delta = to && isNum(to.x) ? { x: to.x - cur.x, z: to.z - cur.z } : toXZ(args.delta);
  if (!delta || !isNum(delta.x) || !isNum(delta.z)) return fail(cur.x, cur.z, true);
  const dist = Math.hypot(delta.x, delta.z);
  if (dist <= 1e-12) {
    return { x: cur.x, z: cur.z, lastValid: { ...cur }, hit: false, blocked: false, truncated: false, valid: true, substeps: 0, requestedSubsteps: 0, traveled: 0 };
  }
  const maxSubsteps = clamp(Math.floor(isNum(args.maxSubsteps) ? args.maxSubsteps : RENDER_DEFAULTS.ccdMaxSubsteps), 1, 512);
  const maxStep = isNum(args.maxStep) && args.maxStep > 0 ? args.maxStep : r * RENDER_DEFAULTS.ccdMaxStepFactor;
  const requestedSubsteps = Math.max(1, Math.ceil(dist / maxStep));
  const substeps = Math.min(requestedSubsteps, maxSubsteps);
  const truncated = requestedSubsteps > maxSubsteps;
  const stepLen = truncated ? maxStep : dist / substeps; // 잘릴 때도 스텝 길이는 상한 유지
  const ux = delta.x / dist, uz = delta.z / dist;
  let hit = false, blocked = false, done = 0;
  for (let i = 0; i < substeps; i++) {
    const cand = { x: cur.x + ux * stepLen, z: cur.z + uz * stepLen };
    if (walk(cand.x, cand.z)) { cur = cand; done++; continue; }
    hit = true;
    let advanced = false;
    if (typeof resolve === 'function') {
      try {
        const res = resolve(layout, cand.x, cand.z, r);
        // 슬라이드 채택 조건: walkable + 실제로 전진(제자리 진동 방지)
        if (res && walk(res.x, res.z) && Math.hypot(res.x - cur.x, res.z - cur.z) > 1e-6) {
          cur = { x: res.x, z: res.z }; advanced = true;
        }
      } catch { /* noop */ }
    }
    if (!advanced) { // 축 분리 슬라이드
      if (walk(cand.x, cur.z) && Math.abs(cand.x - cur.x) > 1e-9) { cur = { x: cand.x, z: cur.z }; advanced = true; }
      else if (walk(cur.x, cand.z) && Math.abs(cand.z - cur.z) > 1e-9) { cur = { x: cur.x, z: cand.z }; advanced = true; }
    }
    if (!advanced) { blocked = true; break; } // lastValid = cur 유지
    done++;
  }
  return {
    x: round4(cur.x), z: round4(cur.z), lastValid: { x: round4(cur.x), z: round4(cur.z) },
    hit, blocked, truncated, valid: true,
    substeps: done, requestedSubsteps, traveled: round4(Math.hypot(cur.x - from.x, cur.z - from.z)),
  };
}

/* ════════════════════════════════════════════════════════════════════════
   5. THREE 빌더 (주입) — 계획 → 메시, 동적 컷어웨이/실루엣 적용, 멱등 dispose
   ════════════════════════════════════════════════════════════════════════ */
export function createDungeonLayoutRenderer({ THREE, layout, layoutApi = null, ...opts } = {}) {
  if (!THREE || !THREE.Group || !THREE.Mesh || !THREE.BoxGeometry || !THREE.CylinderGeometry || !THREE.MeshStandardMaterial) {
    throw new TypeError('createDungeonLayoutRenderer: THREE 주입 필요 {Group,Mesh,BoxGeometry,CylinderGeometry,MeshStandardMaterial}');
  }
  const plan = buildRenderPlan(layout, opts);
  const disposables = new Set();
  const track = (d) => { if (d && typeof d.dispose === 'function') disposables.add(d); return d; };

  // 공유 단위 지오메트리(박스/원기둥) + 아레나 전용 8분할. 메시 scale 로 크기 실현.
  const unitBox = track(new THREE.BoxGeometry(1, 1, 1));
  const unitCyl = track(new THREE.CylinderGeometry(1, 1, 1, 20));
  const arenaFloorItem = plan.arena.find((a) => a.kind === 'arenaFloor');
  const arenaGeo = arenaFloorItem
    ? track(new THREE.CylinderGeometry(1, 1, 1, arenaFloorItem.geometry.radialSegments)) : null;
  const medallionGeo = track(new THREE.CylinderGeometry(1, 1, 1, 32));

  const sharedMats = new Map();
  const materialFor = (m, unique = false) => {
    const params = {
      color: m.color, roughness: m.roughness ?? 0.9, metalness: 0,
      transparent: !!m.transparent, opacity: m.opacity ?? 1, depthWrite: m.depthWrite !== false,
    };
    if (unique) return track(new THREE.MeshStandardMaterial(params)); // 벽/기둥: 개별 컷어웨이
    const key = JSON.stringify(params);
    if (!sharedMats.has(key)) sharedMats.set(key, track(new THREE.MeshStandardMaterial(params)));
    return sharedMats.get(key);
  };

  const group = new THREE.Group();
  group.name = `dungeon_layout_v90:${plan.layoutId}`;
  const bySourceId = new Map(); // sourceId → Mesh[] (벽/기둥/아치 등)
  const register = (mesh, item) => {
    mesh.name = `${item.kind}:${item.sourceId}`;
    mesh.userData = { ...(mesh.userData || {}), kind: item.kind, sourceId: item.sourceId, cutawayRole: item.cutawayRole || null };
    if (!bySourceId.has(item.sourceId)) bySourceId.set(item.sourceId, []);
    bySourceId.get(item.sourceId).push(mesh);
    group.add(mesh);
    return mesh;
  };
  const addBox = (item, uniqueMat = false) => {
    const mesh = new THREE.Mesh(unitBox, materialFor(item.material, uniqueMat));
    mesh.scale.set(item.geometry.width, item.geometry.height, item.geometry.depth);
    mesh.position.set(item.position.x, item.position.y, item.position.z);
    mesh.rotation.y = item.rotationY || 0;
    return register(mesh, item);
  };
  const addCylinder = (item, geo, uniqueMat = false) => {
    const mesh = new THREE.Mesh(geo, materialFor(item.material, uniqueMat));
    // 단위 원기둥 r=1,h=1 → scale(radius, height, radius). 테이퍼는 계획값 비율로 근사(평균 반경).
    const rAvg = (item.geometry.radiusTop + item.geometry.radiusBottom) / 2;
    mesh.scale.set(rAvg, item.geometry.height, rAvg);
    mesh.position.set(item.position.x, item.position.y, item.position.z);
    mesh.rotation.y = item.rotationY || 0;
    return register(mesh, item);
  };

  for (const f of plan.floors) addBox(f);
  const wallMeshes = new Map();
  for (const w of plan.walls) wallMeshes.set(w.sourceId, addBox(w, true));
  const pillarMeshes = new Map();
  for (const p of plan.pillars) {
    pillarMeshes.set(p.sourceId, addCylinder(p, unitCyl, true));
    for (const part of p.parts) addBox(part);
  }
  for (const a of plan.arches) for (const part of a.parts) addBox(part);
  for (const a of plan.arena) {
    if (a.kind === 'arenaFloor') addCylinder(a, arenaGeo);
    else if (a.kind === 'arenaMedallion') addCylinder(a, medallionGeo);
    else addBox(a);
  }

  // 실루엣 공유 재질(X-ray) — 몹 메시 재질을 일시 교체하고 해제 시 원복.
  const silhouetteMat = track(new THREE.MeshStandardMaterial({
    color: plan.opts.colors.silhouette, transparent: true, opacity: 0.5,
    depthTest: false, depthWrite: false, roughness: 1, metalness: 0,
  }));
  const silhouetteApplied = new Map(); // actorId → [{mesh, material, renderOrder}]
  const applySilhouette = (actorId, root, show, style) => {
    const id = String(actorId);
    if (!show) {
      const prev = silhouetteApplied.get(id);
      if (prev) {
        for (const rec of prev) { rec.mesh.material = rec.material; rec.mesh.renderOrder = rec.renderOrder; }
        silhouetteApplied.delete(id);
      }
      return false;
    }
    if (!root || silhouetteApplied.has(id)) return silhouetteApplied.has(id); // 멱등
    if (style) { silhouetteMat.color?.set?.(style.color); silhouetteMat.opacity = style.opacity; }
    const recs = [];
    const visit = (node) => {
      if (node && node.isMesh !== false && 'material' in node && node.geometry) {
        recs.push({ mesh: node, material: node.material, renderOrder: node.renderOrder || 0 });
        node.material = silhouetteMat;
        node.renderOrder = style?.renderOrder ?? 40;
      }
      for (const ch of (node && node.children) || []) visit(ch);
    };
    visit(root);
    if (recs.length) silhouetteApplied.set(id, recs);
    return recs.length > 0;
  };

  let disposed = false;
  const api = {
    group, plan, layout, counts: plan.counts,
    get disposed() { return disposed; },
    getObjectBySourceId: (id) => bySourceId.get(id) || [],
    wallMeshes, pillarMeshes,

    /** 동적 컷어웨이 적용: planCutaway 결과 또는 getOccludedActors 리포트 직접. */
    applyCutaway(reportOrPlan) {
      if (disposed) return null;
      const cp = reportOrPlan && reportOrPlan.wallStates instanceof Map
        ? reportOrPlan : planCutaway(plan, reportOrPlan);
      for (const w of plan.walls) {
        const s = cp.wallStates.get(w.sourceId), mesh = wallMeshes.get(w.sourceId);
        if (!s || !mesh) continue;
        const h = w.baseHeight * s.heightScale;
        mesh.scale.y = h; mesh.position.y = h / 2; // 바닥 고정 축소
        mesh.material.opacity = s.opacity;
        mesh.material.transparent = s.opacity < 1;
        mesh.material.depthWrite = s.opacity >= 1;
        mesh.material.needsUpdate = true;
      }
      for (const p of plan.pillars) {
        const s = cp.pillarStates.get(p.sourceId), mesh = pillarMeshes.get(p.sourceId);
        if (!s || !mesh) continue;
        const h = p.baseHeight * s.heightScale;
        mesh.scale.y = h; mesh.position.y = h / 2;
        mesh.material.opacity = s.opacity;
        mesh.material.transparent = s.opacity < 1;
        mesh.material.depthWrite = s.opacity >= 1;
        mesh.material.needsUpdate = true;
      }
      return cp;
    },

    /** 실루엣 표시 계획 적용. actorObjects: Map|객체 id→Object3D. */
    applySilhouettes(silhouettePlan, actorObjects = {}) {
      if (disposed || !silhouettePlan) return { shown: [], hidden: [] };
      const get = (id) => (actorObjects instanceof Map ? actorObjects.get(id) : actorObjects[id]);
      const shown = [], hidden = [];
      for (const s of silhouettePlan.show) if (applySilhouette(s.id, get(s.id), true, s.style)) shown.push(s.id);
      for (const id of silhouettePlan.hideIds) { applySilhouette(id, null, false); hidden.push(id); }
      // 후보에서 빠진 기존 실루엣도 해제(멀어짐/사망 시 잔상 방지)
      for (const id of [...silhouetteApplied.keys()]) {
        if (!silhouettePlan.showIds.includes(id)) { applySilhouette(id, null, false); if (!hidden.includes(id)) hidden.push(id); }
      }
      return { shown, hidden };
    },

    /** 프레임 헬퍼: 후보 필터→getOccludedActors→컷어웨이+실루엣 일괄. */
    updateOcclusion({ camPos, playerPos, actors = [], actorObjects = {}, ...silOpts } = {}) {
      const sp = planSilhouettes({ camPos, playerPos, actors, layout, layoutApi, ...silOpts });
      const cp = api.applyCutaway(sp.report);
      const applied = api.applySilhouettes(sp, actorObjects);
      return { silhouettePlan: sp, cutawayPlan: cp, applied };
    },

    /** swept CCD 이동(주입된 layoutApi 사용). */
    move: (args) => moveWithSweptCollision({ layout, layoutApi, ...args }),

    /** 멱등 dispose: 부모 분리 + 공유/개별 지오메트리·재질 각 1회 해제 + 실루엣 원복. */
    dispose() {
      if (disposed) return false;
      disposed = true;
      for (const id of [...silhouetteApplied.keys()]) applySilhouette(id, null, false);
      if (group.parent && typeof group.parent.remove === 'function') group.parent.remove(group);
      for (const d of disposables) { try { d.dispose(); } catch { /* 이미 해제됨 */ } }
      disposables.clear(); bySourceId.clear(); wallMeshes.clear(); pillarMeshes.clear();
      return true;
    },
  };
  return api;
}

export default { BLOCK_META, RENDER_DEFAULTS, buildRenderPlan, planCutaway, filterSilhouetteCandidates, planSilhouettes, planSilhouettesFromReport, moveWithSweptCollision, createDungeonLayoutRenderer };
