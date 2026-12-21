// darkchoco_camera_picking_v48.js — 《다크 솔트》 다크초코 3D 엔진 v4.8 「쿼터뷰 카메라 장애물 오클루전 · 벽 충돌 보정 · 모바일 터치 피킹」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 박지훈 님 지시: v4.8 엔진 후속 — "쿼터뷰 카메라-플레이어 사이 지붕·벽·기둥·큰 나무 반투명 오클루전(Fade-Through),
//   외곽 벽에 카메라가 파고들지 않는 거리 클램프·복귀 스프링, 390px 모바일 손가락 터치 28px 확대 히트박스
//   레이캐스트 피킹 + 우선순위(보스 > 정예 > 일반 적 > NPC > 드롭 아이템)". 독립 worktree
//   (choco/v48-camera-occlusion-picking) · 본편(index.html · dungeon3d.js) 무수정 · THREE 주입식(r147) · 정적 자료 없음.
//
//  ■ 1. createOcclusionFader(THREE, opts) — 카메라↔초점(플레이어·파티원) 시선 캡슐 장애물 페이드스루
//    · registerObstacle(meshOrSource, { kind, fadeOpacity?, capsuleRadius?, box?, materials?, halfSize? })
//        - kind 는 OCCLUDER_KINDS = 'roof' | 'wall' | 'pillar' | 'tree' 만 허용. 그 외(바닥·소품·드롭·작은 기둥 등)는 null 반환(무시).
//        - 지붕·벽·기둥·큰 나무의 메시/재질/월드 AABB만 등록. **원본 재질은 절대 수정하지 않는다**(opacity · transparent ·
//          depthWrite 불변). 대신 등록 시 장애물 전용 페이드 재질(같은 클래스에 속성만 copy · 재질 복제 없음 · 등록 시 1회 생성)을
//          만들어, 시야를 가릴 때만 등록 장애물의 메시 계층(자신+자식) material 을 그 페이드 재질로 스왑한다.
//          복귀 완료 · unregisterObstacle · dispose 시 원본 mesh.material 로 정확히 되돌리고 페이드 재질만 dispose 한다.
//        - 따라서 같은 재질을 쓰는 미등록 메시나 서로 떨어진 다른 등록 장애물은 opacity · transparent · depthWrite 가
//          절대 변하지 않고 각자 독립적으로 페이드된다(원본 재질 공유 refCount 는 통계용으로만 추적).
//        - unregisterObstacle(handle) 로 해제.
//    · update(dt, camera, targets, { enabled? }) — 매 프레임 제로 할당(스크래치만 사용)
//        - camera 는 THREE 카메라(.position) 또는 plain { x, y, z }. targets 는 [{ x, y|height?, z, active? }, ...] 재사용 배열.
//        - 카메라→각 초점 세그먼트(slab)와 장애물 AABB(+capsuleRadius 0.65m 여유) 교차 검사.
//          세그먼트 시작점 t∈[0, 1) 에서 상자가 걸리면 그 장애물이 시선을 가린 것(occluding).
//        - 걸린 장애물의 전용 페이드 재질은 targetOpacity(종류별 0.25~0.35, 기본 0.30)로 지수 보간(fadeSpeed 9/s) 페이드.
//          페이드 재질은 등록 시 transparent=true · depthWrite=false 로 준비해 두고 opacity 만 바꾼다.
//        - 시야에서 벗어나면 원래 opacity 로 부드럽게 복원(완전히 복원되면 원본 mesh.material 스왑 해제).
//        - 반환값은 매번 같은 stats 객체(할당 0). dispose()/reset() 멱등 · 비유한 입력 무시(fail-closed).
//
//  ■ 2. createCameraClamp(opts) — 외곽 벽·차단체 카메라 거리 자동 클램프 & 복귀 스프링 (THREE 불필요 · 순수 산술)
//    · setBounds({ minX, maxX, minZ, maxZ, minY?, maxY? }) — 플레이 가능 영역. 카메라는 margin(0.45m) 안쪽까지만 진입.
//        카메라가 벽 밖으로 나가는 거리(exit)를 슬랩으로 계산해 자동 클램프. floorY(0.9m) 아래로도 내려가지 않는다.
//    · addBlocker(box) / clearBlockers() — 벽·지붕·기둥 AABB 차단체. 시선(초점→카메라 방향)이 차단체에 닿는 입구 거리에서 정지.
//    · update(dt, look, desired) — desired(카메라가 가고 싶은 위치)까지의 거리 중 막히는 최대 거리를 구해
//        · 막히면(targetDist < currentDist) 즉시 클램프(벽 관통 0) · 막힘이 풀리면 스프링(stiffness 26 · damping 9.5)으로 부드럽게 복귀.
//        · 반환값은 매번 같은 result 객체(할당 0): { ok, x, y, z, position{x,y,z}, dirX, dirY, dirZ, dist, targetDist, desiredDist,
//          velocity, clamped, recovering, boundaryHit, blockerHits, floorHit, boundaryExit }
//    · reset()/dispose() 멱등 · 비유한 입력은 ok:false fail-closed.
//
//  ■ 3. createTouchPicker(THREE, opts) — 모바일 손가락 터치 친화 3D 레이캐스트 피킹 & 타겟 락온 브리지
//    · beginFrame(camera) → addCandidate({ id, kind, ref, mesh?, x, y, z, radius? }) × N → pick(px, py, { lock? })
//        - kind: 'boss' | 'elite' | 'enemy' | 'npc' | 'drop' → 우선순위 boss(4) > elite(3) > enemy(2) > npc(1) > drop(0).
//        - 화면 공간 픽셀 반경(기본 28px · 390px 모바일 손가락 기준) × 종류 배율(보스 1.5 · 정예 1.3 · 일반 1.0 · NPC 1.2 · 드롭 1.15)
//          + 후보의 3D radius 를 원근 투영한 픽셀 반경을 더한 확대 히트박스.
//        - 우선순위가 높은 후보가 반경 안에 있으면 거리와 무관하게 우선 선택. 같은 우선순위면 손가락 픽셀 거리 최소 → 카메라 깊이 최소 → 먼저 등록된 순.
//        - 화면 공간에서 아무도 안 잡히면: 후보 mesh 가 있으면 THREE.Raycaster.intersectObjects(재사용 meshBuffer · 재사용 hitList)로
//          정밀 레이캐스트 판정(역시 우선순위 우선) → 그래도 없으면 지면 평면(groundY) 교차점을 result.ground 로 반환.
//        - THREE.Raycaster · Vector2 · Vector3 · Plane · hitList · meshBuffer · 후보 슬롯을 생성 시 1회만 만들어 전부 재사용(탭당 할당 0).
//        - pick() 반환은 매번 같은 result 객체: { hit, id, kind, priority, ref, slotIndex, sx, sy, distancePx, radiusPx, from('screen'|'raycast'|'none'),
//          hasGround, ground{x,y,z} }.
//    · 락온 브리지: autoLockOnPick(기본 true) — pick 이 명중하면 그 후보를 lock(참조 유지). lockOn(id) · lockTarget(ref, kind, id) ·
//        updateLock(dt, isValid?) (lockDuration 3.0s 경과 또는 isValid(ref) 거짓이면 해제) · getLockInfo() · isLockedOn(ref) · releaseLock().
//    · bindPointerPicking(picker, target, opts) — target(캔버스 등)의 pointerdown/up 을 받아 탭(이동 slop 12px · 400ms 이내)만 피킹.
//        DOM 전역 접근 없음(호스트가 넘긴 target 만 사용) · disconnect() 로 리스너 해제.
//    · setViewport(w, h) · clearCandidates() · getStats() · reset() · dispose() 멱등.
//
//  ■ 4. createCameraPickingSystem(THREE, opts) — 위 셋을 묶은 파사드(단일 dispose).
//
//  · 시간은 인자(dt · 이벤트 timeStamp)로만 흐른다 — 시스템 시계 조회 없음(결정론 · Node 테스트 100%).
//  · 난수 없음 · THREE r147 호환 API만 사용 · 입력 객체 불변 · 전 API fail-closed.
//  · 검증: qa/test_darkchoco_camera_picking_v48.js (Node) · qa/camera_picking_v48_preview.html + qa/smoke_darkchoco_camera_picking_v48.py (Playwright WebGL2)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_camera_picking_v48';
export const MODULE_VERSION = '48.0.0';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isObj = (v) => !!v && (typeof v === 'object' || typeof v === 'function');

function requireTHREE(THREE, ctors, label) {
  if (!isObj(THREE)) throw new TypeError(label + ': THREE(r147) 객체를 주입해야 합니다');
  for (let i = 0; i < ctors.length; i += 1) {
    if (typeof THREE[ctors[i]] !== 'function') throw new TypeError(label + ': THREE.' + ctors[i] + ' 생성자가 필요합니다');
  }
  return THREE;
}

/* ════════════════════════════════════════════════════════════════════════════
   0. 공통 상수 · 순수 기하/보간 함수
   ════════════════════════════════════════════════════════════════════════════ */

export const OCCLUDER_KINDS = Object.freeze(['roof', 'wall', 'pillar', 'tree']);

export const OCCLUSION_DEFAULTS = Object.freeze({
  fadeSpeed: 9.0,          // 1/s 지수 보간 속도
  fadeMin: 0.25,           // 페이드 최소 opacity (0.25~0.35 계약)
  fadeMax: 0.35,           // 페이드 최대 opacity
  capsuleRadius: 0.65,     // 카메라↔초점 시선 캡슐 여유 반경(m)
  targetHeight: 1.15,      // 초점 y 가 없을 때 기본 높이(m) — 캐릭터 가슴 높이
  snapEpsilon: 0.002,      // 목표 opacity 에 이만큼 가까우면 스냅
  maxObstacles: 64,
  maxMaterialsPerObstacle: 8,
  maxStepDt: 0.1,          // dt 상한(s) — 탭 전환·프레임 급정지 폭주 방지
});

export const OCCLUDER_KIND_OPACITY = Object.freeze({ roof: 0.25, wall: 0.32, pillar: 0.34, tree: 0.33 });

export const CAMERA_CLAMP_DEFAULTS = Object.freeze({
  margin: 0.45,            // 외곽 벽·차단체 안쪽 여유(m)
  floorY: 0.9,             // 카메라 최저 높이(m)
  springStiffness: 26,     // 복귀 스프링 강성(1/s²)
  springDamping: 9.5,      // 복귀 스프링 감쇠(1/s)
  snapEpsilon: 0.005,      // 목표 거리에 이만큼 가까우면 스냅
  maxStepDt: 0.1,
  maxBlockers: 64,
});

export const PICK_KINDS = Object.freeze(['boss', 'elite', 'enemy', 'npc', 'drop']);
export const PICK_PRIORITY = Object.freeze({ boss: 4, elite: 3, enemy: 2, npc: 1, drop: 0 });
export const PICK_KIND_RADIUS_SCALE = Object.freeze({ boss: 1.5, elite: 1.3, enemy: 1.0, npc: 1.2, drop: 1.15 });

export const PICK_DEFAULTS = Object.freeze({
  pixelRadius: 28,         // 390px 모바일 손가락 기준 화면 공간 픽셀 반경
  maxCandidates: 128,
  maxPixelRadius: 96,      // 옵션 상한
  groundY: 0.0,
  lockDuration: 3.0,       // 락온 유지 시간(s)
  autoLockOnPick: true,
});

export function isOccluderKind(kind) {
  return typeof kind === 'string' && OCCLUDER_KINDS.indexOf(kind) >= 0;
}

/** 페이드 목표 opacity 를 [fadeMin, fadeMax] 로 클램프(기본 0.25~0.35). 비유한 값은 0.30. */
export function clampFadeOpacity(v, fadeMin, fadeMax) {
  let lo = isNum(fadeMin) ? fadeMin : OCCLUSION_DEFAULTS.fadeMin;
  let hi = isNum(fadeMax) ? fadeMax : OCCLUSION_DEFAULTS.fadeMax;
  if (lo > hi) { const t = lo; lo = hi; hi = t; }
  return clamp(isNum(v) ? v : 0.30, lo, hi);
}

/** 결정론 지수 보간: current → target, fadeSpeed(1/s), dt(s). dt≤0 · 비유한 값이면 current 유지. */
export function approachOpacity(current, target, fadeSpeed, dt) {
  if (!isNum(current)) return isNum(target) ? target : 0;
  if (!isNum(target)) return current;
  if (!isNum(fadeSpeed) || fadeSpeed <= 0 || !isNum(dt) || dt <= 0) return current;
  const k = 1 - Math.exp(-fadeSpeed * dt);
  return current + (target - current) * k;
}

/** 점(px,py,pz)이 AABB 안(경계 포함)인가. */
export function pointInAabb(px, py, pz, minX, minY, minZ, maxX, maxY, maxZ) {
  if (!isNum(px) || !isNum(py) || !isNum(pz)) return false;
  if (!(maxX >= minX) || !(maxY >= minY) || !(maxZ >= minZ)) return false;
  return px >= minX && px <= maxX && py >= minY && py <= maxY && pz >= minZ && pz <= maxZ;
}

/**
 * 선분 A→B 와 AABB 의 교차 진입 파라미터 t∈[0,1] (slab method). 교차 없으면 -1.
 * 시작점이 상자 안이면 t=0. (카메라↔초점 시선 오클루전 판정용)
 */
export function segmentAabbHit(ax, ay, az, bx, by, bz, minX, minY, minZ, maxX, maxY, maxZ) {
  if (!isNum(ax) || !isNum(ay) || !isNum(az) || !isNum(bx) || !isNum(by) || !isNum(bz)) return -1;
  if (!isNum(minX) || !isNum(minY) || !isNum(minZ) || !isNum(maxX) || !isNum(maxY) || !isNum(maxZ)) return -1;
  if (maxX < minX || maxY < minY || maxZ < minZ) return -1;
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  let tmin = 0, tmax = 1;
  if (Math.abs(dx) < 1e-12) { if (ax < minX || ax > maxX) return -1; }
  else {
    let t1 = (minX - ax) / dx, t2 = (maxX - ax) / dx;
    if (t1 > t2) { const s = t1; t1 = t2; t2 = s; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  if (Math.abs(dy) < 1e-12) { if (ay < minY || ay > maxY) return -1; }
  else {
    let t1 = (minY - ay) / dy, t2 = (maxY - ay) / dy;
    if (t1 > t2) { const s = t1; t1 = t2; t2 = s; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  if (Math.abs(dz) < 1e-12) { if (az < minZ || az > maxZ) return -1; }
  else {
    let t1 = (minZ - az) / dz, t2 = (maxZ - az) / dz;
    if (t1 > t2) { const s = t1; t1 = t2; t2 = s; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  return tmin;
}

/**
 * 반직선 O + t·D (t ≥ 0) 와 AABB 의 진입 거리. maxT 안에서 만나지 않으면 -1. 시작점이 상자 안이면 0.
 * (카메라 클램프: 시선이 차단체에 닿는 거리)
 */
export function rayAabbEntry(ox, oy, oz, dx, dy, dz, minX, minY, minZ, maxX, maxY, maxZ, maxT) {
  if (!isNum(ox) || !isNum(oy) || !isNum(oz) || !isNum(dx) || !isNum(dy) || !isNum(dz)) return -1;
  if (!isNum(minX) || !isNum(minY) || !isNum(minZ) || !isNum(maxX) || !isNum(maxY) || !isNum(maxZ)) return -1;
  if (maxX < minX || maxY < minY || maxZ < minZ) return -1;
  const lim = isNum(maxT) ? maxT : Infinity;
  if (lim < 0) return -1;
  let tmin = 0, tmax = lim;
  const axes = [[ox, dx, minX, maxX], [oy, dy, minY, maxY], [oz, dz, minZ, maxZ]];
  for (let i = 0; i < 3; i += 1) {
    const o = axes[i][0], d = axes[i][1], lo = axes[i][2], hi = axes[i][3];
    if (Math.abs(d) < 1e-12) { if (o < lo || o > hi) return -1; }
    else {
      let t1 = (lo - o) / d, t2 = (hi - o) / d;
      if (t1 > t2) { const s = t1; t1 = t2; t2 = s; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }
  }
  if (tmax < 0 || tmin > lim) return -1;
  return tmin;
}

/**
 * AABB 안에서 출발한 반직선 O + t·D (t ≥ 0) 가 상자 밖으로 나가는 거리. 시작점이 밖이면 -1, 방향 0이면 -1.
 * (카메라 클램프: 외곽 벽 평면까지 남은 거리)
 */
export function rayAabbExit(ox, oy, oz, dx, dy, dz, minX, minY, minZ, maxX, maxY, maxZ) {
  if (!isNum(ox) || !isNum(oy) || !isNum(oz) || !isNum(dx) || !isNum(dy) || !isNum(dz)) return -1;
  if (!isNum(minX) || !isNum(minY) || !isNum(minZ) || !isNum(maxX) || !isNum(maxY) || !isNum(maxZ)) return -1;
  if (maxX < minX || maxY < minY || maxZ < minZ) return -1;
  if (ox < minX || ox > maxX || oy < minY || oy > maxY || oz < minZ || oz > maxZ) return -1;
  let exit = Infinity;
  if (Math.abs(dx) > 1e-12) { const t = dx > 0 ? (maxX - ox) / dx : (minX - ox) / dx; if (t < exit) exit = t; }
  if (Math.abs(dy) > 1e-12) { const t = dy > 0 ? (maxY - oy) / dy : (minY - oy) / dy; if (t < exit) exit = t; }
  if (Math.abs(dz) > 1e-12) { const t = dz > 0 ? (maxZ - oz) / dz : (minZ - oz) / dz; if (t < exit) exit = t; }
  if (!Number.isFinite(exit)) return -1;
  return exit < 0 ? 0 : exit;
}

/* ════════════════════════════════════════════════════════════════════════════
   1. createOcclusionFader — 카메라↔초점 시선 캡슐 장애물 반투명 오클루전
   ════════════════════════════════════════════════════════════════════════════ */

export function createOcclusionFader(THREE, options = {}) {
  requireTHREE(THREE, ['Box3'], 'createOcclusionFader');
  const o = isObj(options) ? options : {};
  const fadeSpeed = isNum(o.fadeSpeed) && o.fadeSpeed > 0 ? o.fadeSpeed : OCCLUSION_DEFAULTS.fadeSpeed;
  const fadeMinOpt = isNum(o.fadeMin) ? clamp(o.fadeMin, 0.05, 0.95) : OCCLUSION_DEFAULTS.fadeMin;
  const fadeMaxOpt = isNum(o.fadeMax) ? clamp(o.fadeMax, fadeMinOpt, 1.0) : OCCLUSION_DEFAULTS.fadeMax;
  const capsuleRadius = isNum(o.capsuleRadius) && o.capsuleRadius >= 0 ? o.capsuleRadius : OCCLUSION_DEFAULTS.capsuleRadius;
  const targetHeight = isNum(o.targetHeight) ? o.targetHeight : OCCLUSION_DEFAULTS.targetHeight;
  const snapEpsilon = isNum(o.snapEpsilon) && o.snapEpsilon >= 0 ? o.snapEpsilon : OCCLUSION_DEFAULTS.snapEpsilon;
  const maxObstacles = isNum(o.maxObstacles) ? clamp(Math.floor(o.maxObstacles), 1, 512) : OCCLUSION_DEFAULTS.maxObstacles;
  const maxMaterialsPerObstacle = isNum(o.maxMaterialsPerObstacle)
    ? clamp(Math.floor(o.maxMaterialsPerObstacle), 1, 32) : OCCLUSION_DEFAULTS.maxMaterialsPerObstacle;
  const maxStepDt = isNum(o.maxStepDt) && o.maxStepDt > 0 ? clamp(o.maxStepDt, 0.001, 0.25) : OCCLUSION_DEFAULTS.maxStepDt;

  let disposed = false;
  let enabled = true;
  let nextHandle = 1;

  const obstacles = [];        // entry: { handle, kind, mesh, materials[], states[], meshLinks[], targetOpacity, bounds..., occluding, wasModified }
  const materialRegistry = []; // { material, refCount, fadedEntries } — 원본 재질 추적(통계 전용, 원본은 절대 수정하지 않는다)
  const tmpBox = new THREE.Box3();
  const stats = {
    obstacles: 0, materials: 0, occluding: 0, fadedMaterials: 0, modifiedMaterials: 0, updates: 0,
  };

  function findRegistry(original) {
    for (let i = 0; i < materialRegistry.length; i += 1) if (materialRegistry[i].material === original) return materialRegistry[i];
    return null;
  }

  /**
   * 장애물 전용 페이드 재질을 등록 시 1회 생성한다. 원본 재질은 절대 건드리지 않는다.
   * 같은 클래스의 새 인스턴스에 시각 속성만 copy() 로 복사한 뒤, opacity·transparent·depthWrite 는
   * 이 페이드 재질에서만 바꾼다. (재질 복제 없음 · update 중 할당 0)
   */
  function createFadeMaterial(original) {
    if (!isObj(original)) return null;
    if (original.isMaterial !== true) {
      return { opacity: isNum(original.opacity) ? original.opacity : 1, transparent: !!original.transparent, depthWrite: !!original.depthWrite };
    }
    let fm = null;
    const ctor = original.constructor;
    if (typeof ctor === 'function') {
      try { fm = new ctor(); } catch { fm = null; }
    }
    if (!isObj(fm)) {
      try { fm = new THREE.MeshStandardMaterial(); } catch { fm = null; }
    }
    if (!isObj(fm)) return null;
    if (typeof original.copy === 'function') {
      try { fm.copy(original); } catch { /* copy 실패 → 새 재질 기본값 유지 */ }
    }
    fm.transparent = true;
    fm.depthWrite = false;
    fm.opacity = original.opacity;
    fm.needsUpdate = true; // three r147: transparent 셰이더 정의를 등록 시 1회 반영
    return fm;
  }

  /**
   * 등록 장애물의 계층(자신 + 자식 메시) 중 등록 재질을 쓰는 메시만 페이드 재질 스왑 대상으로 수집한다.
   * 등록 장애물 밖의 미등록 메시가 같은 재질을 쓰더라도 절대 바꾸지 않는다.
   */
  function collectMeshLinks(source, mats, fadeMats) {
    const links = [];
    if (!isObj(source)) return links;
    const stack = [source];
    const seen = [];
    while (stack.length > 0) {
      const node = stack.pop();
      if (!isObj(node) || seen.indexOf(node) >= 0) continue;
      seen.push(node);
      const nm = node.material;
      if (Array.isArray(nm)) {
        let mapped = null;
        for (let i = 0; i < nm.length; i += 1) {
          const fi = mats.indexOf(nm[i]);
          const fm = fi >= 0 ? fadeMats[fi] : null;
          if (fm) {
            if (!mapped) mapped = nm.slice();
            mapped[i] = fm;
          }
        }
        if (mapped) links.push({ mesh: node, originalMaterial: nm, fadeMaterial: mapped, isArray: true });
      } else if (nm !== undefined && nm !== null) {
        const fi = mats.indexOf(nm);
        if (fi >= 0 && fadeMats[fi]) links.push({ mesh: node, originalMaterial: nm, fadeMaterial: fadeMats[fi], isArray: false });
      }
      const kids = node.children;
      if (kids && typeof kids.length === 'number') {
        for (let i = 0; i < kids.length; i += 1) stack.push(kids[i]);
      }
    }
    return links;
  }

  function applyFadeLinks(entry) {
    const links = entry.meshLinks;
    for (let i = 0; i < links.length; i += 1) {
      const l = links[i];
      if (l.mesh.material !== l.fadeMaterial) l.mesh.material = l.fadeMaterial;
    }
  }

  function restoreFadeLinks(entry) {
    const links = entry.meshLinks;
    for (let i = 0; i < links.length; i += 1) {
      const l = links[i];
      if (l.mesh.material === l.fadeMaterial) l.mesh.material = l.originalMaterial;
    }
  }

  /** 장애물 하나를 원상 복귀(원본 mesh.material 스왑 해제 · 페이드 재질 opacity 초기화). release=true 면 전용 페이드 재질 dispose. */
  function restoreEntry(entry, release) {
    const states = entry.states;
    for (let i = 0; i < states.length; i += 1) {
      const st = states[i];
      if (st.modified) {
        st.modified = false;
        st.reg.fadedEntries -= 1;
      }
      st.current = st.originalOpacity;
      st.desired = st.originalOpacity;
      if (st.fadeMaterial) st.fadeMaterial.opacity = st.originalOpacity;
    }
    restoreFadeLinks(entry);
    entry.occluding = false;
    entry.wasModified = false;
    if (release) {
      for (let i = 0; i < states.length; i += 1) {
        const fm = states[i].fadeMaterial;
        if (fm && fm !== states[i].original && typeof fm.dispose === 'function') {
          try { fm.dispose(); } catch { /* noop */ }
        }
        states[i].fadeMaterial = null;
      }
      entry.meshLinks.length = 0;
    }
  }

  function resolveBounds(source, opts) {
    if (isObj(opts) && isObj(opts.box)) {
      const b = opts.box;
      if (isNum(b.minX) && isNum(b.minY) && isNum(b.minZ) && isNum(b.maxX) && isNum(b.maxY) && isNum(b.maxZ)
        && b.maxX >= b.minX && b.maxY >= b.minY && b.maxZ >= b.minZ) {
        return { minX: b.minX, minY: b.minY, minZ: b.minZ, maxX: b.maxX, maxY: b.maxY, maxZ: b.maxZ };
      }
      return null;
    }
    if (source && source.geometry && typeof tmpBox.setFromObject === 'function') {
      try {
        if (typeof source.updateWorldMatrix === 'function') source.updateWorldMatrix(true, false);
        else if (typeof source.updateMatrixWorld === 'function') source.updateMatrixWorld(true);
        tmpBox.setFromObject(source);
        const mn = tmpBox.min, mx = tmpBox.max;
        if (isNum(mn.x) && isNum(mn.y) && isNum(mn.z) && isNum(mx.x) && isNum(mx.y) && isNum(mx.z)
          && mx.x >= mn.x && mx.y >= mn.y && mx.z >= mn.z) {
          return { minX: mn.x, minY: mn.y, minZ: mn.z, maxX: mx.x, maxY: mx.y, maxZ: mx.z };
        }
      } catch { /* bounds 계산 실패 → 아래 fallback */ }
      return null;
    }
    if (source) {
      const pos = isObj(source.position) ? source.position : source;
      const px = isNum(pos.x) ? pos.x : NaN, py = isNum(pos.y) ? pos.y : NaN, pz = isNum(pos.z) ? pos.z : NaN;
      let hx = NaN, hy = NaN, hz = NaN;
      const he = isObj(opts) && isObj(opts.halfExtents) ? opts.halfExtents : null;
      if (he && isNum(he.x) && isNum(he.y) && isNum(he.z)) { hx = Math.abs(he.x); hy = Math.abs(he.y); hz = Math.abs(he.z); }
      else if (isObj(opts) && isNum(opts.halfSize)) { hx = hy = hz = Math.abs(opts.halfSize); }
      if (isNum(px) && isNum(py) && isNum(pz) && isNum(hx) && isNum(hy) && isNum(hz)) {
        return { minX: px - hx, minY: py - hy, minZ: pz - hz, maxX: px + hx, maxY: py + hy, maxZ: pz + hz };
      }
    }
    return null;
  }

  /**
   * 장애물 등록 — 지붕·벽·기둥·큰 나무만. 성공 시 handle(entry) 객체, 거부 시 null.
   * 원본 재질은 수정하지 않고 장애물별 페이드 전용 재질(등록 시 1회 생성)만 제어한다.
   * 같은 재질을 쓰는 미등록 메시·다른 장애물은 각자 독립적으로 페이드된다(원본 재질 불변).
   */
  function registerObstacle(source, opts = {}) {
    if (disposed) return null;
    const po = isObj(opts) ? opts : {};
    const kind = po.kind;
    if (!isOccluderKind(kind)) return null;
    if (obstacles.length >= maxObstacles) return null;

    const rawMats = po.materials !== undefined ? po.materials : (source ? source.material : undefined);
    const list = Array.isArray(rawMats) ? rawMats : (rawMats ? [rawMats] : []);
    const mats = [];
    for (let i = 0; i < list.length; i += 1) {
      const m = list[i];
      if (!isObj(m) || !isNum(m.opacity)) continue;
      if (mats.indexOf(m) >= 0) continue;
      mats.push(m);
      if (mats.length > maxMaterialsPerObstacle) return null;
    }
    if (mats.length === 0) return null;

    const bounds = resolveBounds(source, po);
    if (!bounds) return null;

    const fadeOpacity = clampFadeOpacity(
      isNum(po.fadeOpacity) ? po.fadeOpacity : OCCLUDER_KIND_OPACITY[kind], fadeMinOpt, fadeMaxOpt,
    );
    const cr = isNum(po.capsuleRadius) && po.capsuleRadius >= 0 ? po.capsuleRadius : capsuleRadius;

    const fadeMats = [];
    const states = [];
    for (let i = 0; i < mats.length; i += 1) {
      const m = mats[i];
      let reg = findRegistry(m);
      if (reg) reg.refCount += 1;
      else {
        reg = { material: m, refCount: 1, fadedEntries: 0 };
        materialRegistry.push(reg);
      }
      const fm = createFadeMaterial(m);
      fadeMats.push(fm);
      states.push({
        original: m,
        originalOpacity: m.opacity,
        originalTransparent: !!m.transparent,
        originalDepthWrite: !!m.depthWrite,
        fadeMaterial: fm,
        current: m.opacity,
        desired: m.opacity,
        modified: false,
        reg,
      });
    }
    const meshLinks = collectMeshLinks(source, mats, fadeMats);

    const entry = {
      handle: nextHandle++,
      kind,
      mesh: source || null,
      materials: mats,
      states,
      meshLinks,
      targetOpacity: fadeOpacity,
      capsuleRadius: cr,
      usesMeshBounds: !(isObj(po.box)),
      minX: bounds.minX, minY: bounds.minY, minZ: bounds.minZ,
      maxX: bounds.maxX, maxY: bounds.maxY, maxZ: bounds.maxZ,
      occluding: false,
      wasModified: false,
    };
    obstacles.push(entry);
    stats.obstacles = obstacles.length;
    stats.materials = materialRegistry.length;
    return entry;
  }

  function refreshBounds(entry) {
    if (disposed || !entry || entry.usesMeshBounds !== true || !entry.mesh) return false;
    const b = resolveBounds(entry.mesh, null);
    if (!b) return false;
    entry.minX = b.minX; entry.minY = b.minY; entry.minZ = b.minZ;
    entry.maxX = b.maxX; entry.maxY = b.maxY; entry.maxZ = b.maxZ;
    return true;
  }

  function countFadedUnique() {
    let n = 0;
    for (let i = 0; i < materialRegistry.length; i += 1) if (materialRegistry[i].fadedEntries > 0) n += 1;
    return n;
  }

  function unregisterObstacle(entry) {
    if (disposed || !entry) return false;
    const idx = obstacles.indexOf(entry);
    if (idx < 0) return false;
    obstacles.splice(idx, 1);
    restoreEntry(entry, true);
    const states = entry.states;
    for (let i = 0; i < states.length; i += 1) {
      const reg = states[i].reg;
      if (!reg) continue;
      reg.refCount -= 1;
      if (reg.refCount <= 0) {
        const ri = materialRegistry.indexOf(reg);
        if (ri >= 0) materialRegistry.splice(ri, 1);
      }
    }
    stats.obstacles = obstacles.length;
    stats.materials = materialRegistry.length;
    stats.fadedMaterials = countFadedUnique();
    stats.modifiedMaterials = stats.fadedMaterials;
    return true;
  }

  /**
   * 매 프레임 갱신. dt(s) · camera(.position 또는 {x,y,z}) · targets([{x,y?,z,height?,active?}]) · opts{enabled?}
   * 같은 stats 객체를 반환(할당 0).
   */
  function update(dt, camera, targets, opts) {
    if (disposed) {
      stats.obstacles = 0; stats.materials = 0; stats.occluding = 0; stats.fadedMaterials = 0; stats.modifiedMaterials = 0;
      return stats;
    }
    const step = isNum(dt) ? clamp(dt, 0, maxStepDt) : 0;
    const localEnabled = enabled && !(isObj(opts) && opts.enabled === false);
    const cam = camera && camera.position && isNum(camera.position.x) ? camera.position : camera;
    const camOk = isObj(cam) && isNum(cam.x) && isNum(cam.y) && isNum(cam.z);
    const tCount = targets && typeof targets.length === 'number' ? targets.length : 0;

    let occludingCount = 0;
    for (let i = 0; i < obstacles.length; i += 1) {
      const e = obstacles[i];
      let hitOccluder = false;
      if (localEnabled && camOk && tCount > 0 && !(e.mesh && e.mesh.visible === false)) {
        const cr = e.capsuleRadius;
        const bMinX = e.minX - cr, bMinY = e.minY - cr, bMinZ = e.minZ - cr;
        const bMaxX = e.maxX + cr, bMaxY = e.maxY + cr, bMaxZ = e.maxZ + cr;
        for (let k = 0; k < tCount; k += 1) {
          const t = targets[k];
          if (!t || t.active === false) continue;
          const tx = isNum(t.x) ? t.x : (t.position && isNum(t.position.x) ? t.position.x : NaN);
          const tyRaw = isNum(t.y) ? t.y : (isNum(t.height) ? t.height : targetHeight);
          const tz = isNum(t.z) ? t.z : (t.position && isNum(t.position.z) ? t.position.z : NaN);
          if (!isNum(tx) || !isNum(tyRaw) || !isNum(tz)) continue;
          const ddx = tx - cam.x, ddy = tyRaw - cam.y, ddz = tz - cam.z;
          if (ddx * ddx + ddy * ddy + ddz * ddz < 0.16) continue; // 카메라와 0.4m 미만 → 판정 제외
          // 초점이 장애물 안에 있으면 그 장애물은 시선을 가리지 않는다(플레이어가 건물 내부에 있는 경우).
          if (pointInAabb(tx, tyRaw, tz, e.minX, e.minY, e.minZ, e.maxX, e.maxY, e.maxZ)) continue;
          const hit = segmentAabbHit(cam.x, cam.y, cam.z, tx, tyRaw, tz, bMinX, bMinY, bMinZ, bMaxX, bMaxY, bMaxZ);
          if (hit >= 0 && hit < 1 - 1e-4) { hitOccluder = true; break; }
        }
      }
      e.occluding = hitOccluder;
      if (hitOccluder) occludingCount += 1;
    }

    // 장애물별 독립 페이드: 자기 페이드 재질 opacity 만 보간하고, 원본 재질·다른 장애물은 건드리지 않는다.
    for (let i = 0; i < obstacles.length; i += 1) {
      const e = obstacles[i];
      const states = e.states;
      let anyModified = false;
      for (let j = 0; j < states.length; j += 1) {
        const st = states[j];
        const desired = e.occluding && e.targetOpacity < st.originalOpacity ? e.targetOpacity : st.originalOpacity;
        st.desired = desired;
        let cur = approachOpacity(st.current, desired, fadeSpeed, step);
        if (Math.abs(cur - desired) <= snapEpsilon) cur = desired;
        st.current = cur;
        if (Math.abs(cur - st.originalOpacity) > 1e-4) {
          if (!st.modified) {
            st.modified = true;
            st.reg.fadedEntries += 1;
          }
          if (st.fadeMaterial) st.fadeMaterial.opacity = cur;
          anyModified = true;
        } else if (st.modified) {
          st.modified = false;
          st.reg.fadedEntries -= 1;
          if (st.fadeMaterial) st.fadeMaterial.opacity = st.originalOpacity;
        }
      }
      if (anyModified) applyFadeLinks(e);
      else if (e.wasModified) restoreFadeLinks(e);
      e.wasModified = anyModified;
    }

    const fadedUnique = countFadedUnique();
    stats.obstacles = obstacles.length;
    stats.materials = materialRegistry.length;
    stats.occluding = occludingCount;
    stats.fadedMaterials = fadedUnique;
    stats.modifiedMaterials = fadedUnique;
    stats.updates += 1;
    return stats;
  }

  function setEnabled(flag) {
    if (disposed) return false;
    enabled = !!flag;
    return enabled;
  }

  function reset() {
    if (disposed) return false;
    for (let i = 0; i < obstacles.length; i += 1) restoreEntry(obstacles[i], false);
    stats.occluding = 0; stats.fadedMaterials = 0; stats.modifiedMaterials = 0;
    return true;
  }

  function getStats() { return stats; }

  function dispose() {
    if (disposed) return false;
    const list = obstacles.slice();
    for (let i = 0; i < list.length; i += 1) restoreEntry(list[i], true);
    obstacles.length = 0;
    materialRegistry.length = 0;
    stats.obstacles = 0; stats.materials = 0; stats.occluding = 0; stats.fadedMaterials = 0; stats.modifiedMaterials = 0;
    disposed = true;
    return true;
  }

  return {
    registerObstacle,
    unregisterObstacle,
    refreshBounds,
    update,
    setEnabled,
    reset,
    getStats,
    dispose,
    get disposed() { return disposed; },
    get enabled() { return enabled; },
    get obstacleCount() { return obstacles.length; },
    get materialCount() { return materialRegistry.length; },
  };
}

/* ════════════════════════════════════════════════════════════════════════════
   2. createCameraClamp — 외곽 벽·차단체 카메라 거리 자동 클램프 & 복귀 스프링
   ════════════════════════════════════════════════════════════════════════════ */

export function createCameraClamp(options = {}) {
  const o = isObj(options) ? options : {};
  const cfg = {
    margin: isNum(o.margin) && o.margin >= 0 ? o.margin : CAMERA_CLAMP_DEFAULTS.margin,
    floorY: isNum(o.floorY) ? o.floorY : CAMERA_CLAMP_DEFAULTS.floorY,
    springStiffness: isNum(o.springStiffness) && o.springStiffness > 0 ? o.springStiffness : CAMERA_CLAMP_DEFAULTS.springStiffness,
    springDamping: isNum(o.springDamping) && o.springDamping >= 0 ? o.springDamping : CAMERA_CLAMP_DEFAULTS.springDamping,
    snapEpsilon: isNum(o.snapEpsilon) && o.snapEpsilon >= 0 ? o.snapEpsilon : CAMERA_CLAMP_DEFAULTS.snapEpsilon,
    maxStepDt: isNum(o.maxStepDt) && o.maxStepDt > 0 ? clamp(o.maxStepDt, 0.001, 0.25) : CAMERA_CLAMP_DEFAULTS.maxStepDt,
    maxBlockers: isNum(o.maxBlockers) ? clamp(Math.floor(o.maxBlockers), 0, 512) : CAMERA_CLAMP_DEFAULTS.maxBlockers,
  };

  let disposed = false;
  let bounds = null;      // { minX, maxX, minZ, maxZ, minY?, maxY? } — 원래 영역
  const blockers = [];    // { minX..maxZ }
  let currentDist = NaN;
  let velocity = 0;

  const result = {
    ok: false, x: 0, y: 0, z: 0,
    position: { x: 0, y: 0, z: 0 },
    dirX: 0, dirY: 0, dirZ: 1,
    dist: 0, targetDist: 0, desiredDist: 0, velocity: 0,
    clamped: false, recovering: false, boundaryHit: false, blockerHits: 0, floorHit: false, boundaryExit: -1,
  };
  const state = { currentDist: 0, velocity: 0, disposed: false };

  function syncState() {
    state.currentDist = Number.isFinite(currentDist) ? currentDist : 0;
    state.velocity = velocity;
    state.disposed = disposed;
    return state;
  }

  function setBounds(b) {
    if (disposed) return false;
    if (b === null || b === undefined) { bounds = null; return true; }
    if (!isObj(b)) return false;
    if (!isNum(b.minX) || !isNum(b.maxX) || !isNum(b.minZ) || !isNum(b.maxZ)) return false;
    if (b.maxX <= b.minX || b.maxZ <= b.minZ) return false;
    const hasY = isNum(b.minY) && isNum(b.maxY) && b.maxY > b.minY;
    bounds = {
      minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ,
      hasY, minY: hasY ? b.minY : -Infinity, maxY: hasY ? b.maxY : Infinity,
    };
    return true;
  }

  function addBlocker(box) {
    if (disposed || !isObj(box)) return -1;
    if (!isNum(box.minX) || !isNum(box.minY) || !isNum(box.minZ) || !isNum(box.maxX) || !isNum(box.maxY) || !isNum(box.maxZ)) return -1;
    if (box.maxX < box.minX || box.maxY < box.minY || box.maxZ < box.minZ) return -1;
    if (blockers.length >= cfg.maxBlockers) return -1;
    blockers.push({ minX: box.minX, minY: box.minY, minZ: box.minZ, maxX: box.maxX, maxY: box.maxY, maxZ: box.maxZ });
    return blockers.length - 1;
  }

  function clearBlockers() {
    if (disposed) return false;
    blockers.length = 0;
    return true;
  }

  function reset() {
    if (disposed) return false;
    currentDist = NaN;
    velocity = 0;
    return true;
  }

  /**
   * 매 프레임 갱신. look(초점 월드 좌표) → desired(가고 싶은 카메라 월드 좌표) 방향의 거리 중
   * 외곽 벽(안쪽 margin) · 바닥(floorY) · 차단체 AABB(+margin)에 막히지 않는 최대 거리로 클램프.
   * 막히면 즉시 당기고, 풀리면 스프링으로 복귀. 반환은 같은 result 객체(할당 0).
   */
  function update(dt, look, desired) {
    result.ok = false; result.clamped = false; result.recovering = false;
    result.boundaryHit = false; result.blockerHits = 0; result.floorHit = false; result.boundaryExit = -1;
    result.velocity = 0;
    if (disposed) return result;
    if (!isObj(look) || !isObj(desired)) return result;
    const lx = look.x, ly = look.y, lz = look.z, dxp = desired.x, dyp = desired.y, dzp = desired.z;
    if (!isNum(lx) || !isNum(ly) || !isNum(lz) || !isNum(dxp) || !isNum(dyp) || !isNum(dzp)) return result;
    const dx = dxp - lx, dy = dyp - ly, dz = dzp - lz;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (!(len > 1e-6) || !Number.isFinite(len)) return result;
    const ux = dx / len, uy = dy / len, uz = dz / len;

    let allowed = len;
    const m = cfg.margin;

    // ① 외곽 벽: 초점이 inset 영역 안이면 그 상자를 빠져나가는 거리로 클램프
    if (bounds) {
      let ix0 = bounds.minX + m, ix1 = bounds.maxX - m, iz0 = bounds.minZ + m, iz1 = bounds.maxZ - m;
      if (ix1 < ix0) { const c = (bounds.minX + bounds.maxX) * 0.5; ix0 = c; ix1 = c; }
      if (iz1 < iz0) { const c = (bounds.minZ + bounds.maxZ) * 0.5; iz0 = c; iz1 = c; }
      let iy0 = -1e6, iy1 = 1e6; // y 경계 미지정 시 사실상 무제한(유한값만 허용)
      if (bounds.hasY) {
        iy0 = bounds.minY + m; iy1 = bounds.maxY - m;
        if (iy1 < iy0) { const c = (bounds.minY + bounds.maxY) * 0.5; iy0 = c; iy1 = c; }
      }
      const inside = lx >= ix0 && lx <= ix1 && lz >= iz0 && lz <= iz1 && ly >= iy0 && ly <= iy1;
      if (inside) {
        const ex = rayAabbExit(lx, ly, lz, ux, uy, uz, ix0, iy0, iz0, ix1, iy1, iz1);
        result.boundaryExit = ex;
        if (ex >= 0 && ex < allowed) { allowed = ex; result.boundaryHit = true; }
      }
    }

    // ② 바닥: 카메라가 floorY 아래로 내려가려 하면 그 높이에서 정지
    if (uy < -1e-9) {
      const tFloor = (cfg.floorY - ly) / uy;
      if (tFloor >= 0 && tFloor < allowed) { allowed = tFloor; result.floorHit = true; }
    }

    // ③ 차단체(벽·지붕·기둥): 초점이 차단체 팽창 상자 안이면 무시, 아니면 진입 거리에서 정지
    for (let i = 0; i < blockers.length; i += 1) {
      const b = blockers[i];
      const bx0 = b.minX - m, by0 = b.minY - m, bz0 = b.minZ - m;
      const bx1 = b.maxX + m, by1 = b.maxY + m, bz1 = b.maxZ + m;
      if (pointInAabb(lx, ly, lz, bx0, by0, bz0, bx1, by1, bz1)) continue;
      const hit = rayAabbEntry(lx, ly, lz, ux, uy, uz, bx0, by0, bz0, bx1, by1, bz1, allowed);
      if (hit >= 0 && hit < allowed) {
        allowed = Math.max(0, hit - 0.01);
        result.blockerHits += 1;
      }
    }

    if (allowed < 0) allowed = 0;
    if (allowed > len) allowed = len;
    const targetDist = allowed;

    const step = isNum(dt) ? clamp(dt, 0, cfg.maxStepDt) : 0;
    if (!Number.isFinite(currentDist)) {
      currentDist = targetDist;
      velocity = 0;
    } else if (targetDist < currentDist - 1e-9) {
      // 벽이 가까워졌다 — 즉시 클램프(관통 방지)
      currentDist = targetDist;
      velocity = 0;
    } else if (targetDist > currentDist + 1e-9) {
      // 막힘이 풀렸다 — 스프링 복귀
      if (step > 0) {
        velocity += (targetDist - currentDist) * cfg.springStiffness * step;
        velocity *= Math.exp(-cfg.springDamping * step);
        currentDist += velocity * step;
        if (currentDist >= targetDist - cfg.snapEpsilon) { currentDist = targetDist; velocity = 0; }
        if (currentDist < 0) { currentDist = 0; velocity = 0; }
      }
    } else {
      currentDist = targetDist;
      if (velocity !== 0) velocity = 0;
    }

    result.ok = true;
    result.dirX = ux; result.dirY = uy; result.dirZ = uz;
    result.x = lx + ux * currentDist;
    result.y = ly + uy * currentDist;
    result.z = lz + uz * currentDist;
    result.position.x = result.x; result.position.y = result.y; result.position.z = result.z;
    result.dist = currentDist;
    result.targetDist = targetDist;
    result.desiredDist = len;
    result.velocity = velocity;
    result.clamped = currentDist < len - 1e-4;
    result.recovering = result.clamped && velocity > 1e-4 && step > 0;
    return result;
  }

  function getState() { return syncState(); }

  function dispose() {
    if (disposed) return false;
    disposed = true;
    blockers.length = 0;
    bounds = null;
    currentDist = NaN;
    velocity = 0;
    syncState();
    return true;
  }

  return {
    setBounds,
    addBlocker,
    clearBlockers,
    update,
    reset,
    getState,
    dispose,
    get disposed() { return disposed; },
    get blockerCount() { return blockers.length; },
  };
}

/* ════════════════════════════════════════════════════════════════════════════
   3. createTouchPicker — 모바일 터치 확대 히트박스 레이캐스트 피킹 & 락온 브리지
   ════════════════════════════════════════════════════════════════════════════ */

export function createTouchPicker(THREE, options = {}) {
  requireTHREE(THREE, ['Raycaster', 'Vector2', 'Vector3', 'Plane'], 'createTouchPicker');
  const o = isObj(options) ? options : {};
  const pixelRadius = isNum(o.pixelRadius) && o.pixelRadius > 0
    ? clamp(o.pixelRadius, 4, PICK_DEFAULTS.maxPixelRadius) : PICK_DEFAULTS.pixelRadius;
  const maxCandidates = isNum(o.maxCandidates) ? clamp(Math.floor(o.maxCandidates), 1, 512) : PICK_DEFAULTS.maxCandidates;
  const groundY = isNum(o.groundY) ? o.groundY : PICK_DEFAULTS.groundY;
  const lockDuration = isNum(o.lockDuration) && o.lockDuration > 0 ? o.lockDuration : PICK_DEFAULTS.lockDuration;
  const autoLockOnPick = o.autoLockOnPick === undefined ? PICK_DEFAULTS.autoLockOnPick : !!o.autoLockOnPick;

  let disposed = false;
  let camera = null;
  let count = 0;
  let dirty = true;
  const viewport = { width: 390, height: 844 };

  const slots = [];
  for (let i = 0; i < maxCandidates; i += 1) {
    slots.push({
      active: false, id: '', kind: 'enemy', ref: null, mesh: null,
      wx: 0, wy: 0, wz: 0, radius: 0,
      sx: 0, sy: 0, depth: 0, inFront: false, radiusPx: 0,
    });
  }

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const projVec = new THREE.Vector3();
  const hitPoint = new THREE.Vector3();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -groundY);
  const hitList = [];
  const meshBuffer = [];

  const result = {
    hit: false, id: '', kind: '', priority: 0, ref: null, slotIndex: -1,
    sx: 0, sy: 0, distancePx: Infinity, radiusPx: 0,
    from: 'none', hasGround: false, ground: { x: 0, y: groundY, z: 0 },
  };
  const lock = { active: false, id: '', kind: '', ref: null, age: 0 };
  const lockView = { active: false, id: '', kind: '', ref: null, age: 0, remaining: 0, duration: lockDuration };
  const stats = {
    candidates: 0, projected: 0, screenHits: 0, rayHits: 0, overflow: 0, locked: false, groundHit: false,
  };
  let lastReleaseReason = '';

  function resetResult() {
    result.hit = false; result.id = ''; result.kind = ''; result.priority = 0;
    result.ref = null; result.slotIndex = -1;
    result.sx = 0; result.sy = 0; result.distancePx = Infinity; result.radiusPx = 0;
    result.from = 'none'; result.hasGround = false;
    result.ground.x = 0; result.ground.y = groundY; result.ground.z = 0;
  }

  function setViewport(w, h) {
    if (disposed) return false;
    if (!isNum(w) || !isNum(h) || w <= 0 || h <= 0) return false;
    viewport.width = clamp(w, 1, 8192);
    viewport.height = clamp(h, 1, 8192);
    dirty = true;
    return true;
  }

  function beginFrame(cam) {
    if (disposed) return false;
    camera = cam || null;
    count = 0;
    dirty = true;
    stats.candidates = 0; stats.projected = 0; stats.screenHits = 0; stats.rayHits = 0;
    stats.overflow = 0; stats.groundHit = false; stats.locked = lock.active;
    return true;
  }

  function addCandidate(c) {
    if (disposed || !isObj(c)) return false;
    const rawKind = typeof c.kind === 'string' ? c.kind : '';
    const kind = rawKind === 'normal' ? 'enemy' : rawKind;
    if (PICK_KINDS.indexOf(kind) < 0) return false;
    if (count >= maxCandidates) { stats.overflow += 1; return false; }
    let wx = c.x, wy = c.y, wz = c.z;
    if (c.mesh && isObj(c.mesh.position)) {
      if (!isNum(wx)) wx = c.mesh.position.x;
      if (!isNum(wy)) wy = c.mesh.position.y;
      if (!isNum(wz)) wz = c.mesh.position.z;
    }
    if (!isNum(wx) || !isNum(wy) || !isNum(wz)) return false;
    const radius = isNum(c.radius) && c.radius > 0 ? c.radius : 0;
    const s = slots[count];
    s.active = true;
    s.id = c.id !== undefined && c.id !== null ? c.id : '';
    s.kind = kind;
    s.ref = c.ref !== undefined ? c.ref : null;
    s.mesh = c.mesh && isObj(c.mesh) ? c.mesh : null;
    s.wx = wx; s.wy = wy; s.wz = wz; s.radius = radius;
    s.sx = 0; s.sy = 0; s.depth = 0; s.inFront = false; s.radiusPx = 0;
    count += 1;
    stats.candidates = count;
    dirty = true;
    return true;
  }

  /**
   * 활성 후보 전부를 화면 좌표로 투영(제로 할당). pick() 이 자동 호출하지만 UI 표시용으로 직접 호출 가능.
   * 반환: 화면 안에 들어온 후보 수.
   */
  function projectAll() {
    stats.projected = 0;
    if (disposed || !camera) { dirty = false; return 0; }
    if (typeof camera.updateMatrixWorld !== 'function' || !camera.matrixWorldInverse || !camera.projectionMatrix) {
      dirty = false;
      return 0;
    }
    try { camera.updateMatrixWorld(); } catch { dirty = false; return 0; }
    const mwi = camera.matrixWorldInverse.elements;
    const pe = camera.projectionMatrix.elements;
    const p5 = isNum(pe[5]) ? Math.abs(pe[5]) : 1;
    const W = viewport.width, H = viewport.height;
    for (let i = 0; i < count; i += 1) {
      const s = slots[i];
      // view-space z (row 2 of matrixWorldInverse · p + m14). 카메라 앞이면 음수.
      const viewZ = mwi[2] * s.wx + mwi[6] * s.wy + mwi[10] * s.wz + mwi[14];
      if (!(viewZ < -1e-4)) { s.inFront = false; s.sx = 0; s.sy = 0; s.radiusPx = 0; s.depth = 0; continue; }
      projVec.set(s.wx, s.wy, s.wz).project(camera);
      if (!isNum(projVec.x) || !isNum(projVec.y) || !isNum(projVec.z) || projVec.z < -1 || projVec.z > 1) {
        s.inFront = false; s.sx = 0; s.sy = 0; s.radiusPx = 0; s.depth = 0;
        continue;
      }
      const depth = -viewZ;
      s.sx = (projVec.x * 0.5 + 0.5) * W;
      s.sy = (-projVec.y * 0.5 + 0.5) * H;
      s.depth = depth;
      const scale = PICK_KIND_RADIUS_SCALE[s.kind] || 1;
      s.radiusPx = pixelRadius * scale + s.radius * p5 * (H * 0.5) / Math.max(1e-4, depth);
      s.inFront = true;
      stats.projected += 1;
    }
    dirty = false;
    return stats.projected;
  }

  function fillResultFromSlot(slotIndex, from, d2) {
    const s = slots[slotIndex];
    result.hit = true;
    result.id = s.id;
    result.kind = s.kind;
    result.priority = PICK_PRIORITY[s.kind];
    result.ref = s.ref;
    result.slotIndex = slotIndex;
    result.sx = s.sx; result.sy = s.sy;
    result.distancePx = Number.isFinite(d2) ? Math.sqrt(d2) : Infinity;
    result.radiusPx = s.radiusPx;
    result.from = from;
    result.hasGround = false;
  }

  function setLockFromSlot(slotIndex) {
    const s = slots[slotIndex];
    lock.active = true;
    lock.id = s.id;
    lock.kind = s.kind;
    lock.ref = s.ref;
    lock.age = 0;
    stats.locked = true;
  }

  function releaseLock(reason) {
    const was = lock.active;
    lock.active = false; lock.id = ''; lock.kind = ''; lock.ref = null; lock.age = 0;
    stats.locked = false;
    if (was) lastReleaseReason = typeof reason === 'string' ? reason : 'manual';
    return was;
  }

  function lockOn(id) {
    if (disposed || id === undefined || id === null) return false;
    for (let i = 0; i < count; i += 1) {
      if (slots[i].active && slots[i].id === id) { setLockFromSlot(i); return true; }
    }
    return false;
  }

  function lockTarget(ref, kind = 'enemy', id = '') {
    if (disposed || ref === null || ref === undefined) return false;
    const k = typeof kind === 'string' && PICK_KINDS.indexOf(kind) >= 0 ? kind : 'enemy';
    lock.active = true; lock.id = id; lock.kind = k; lock.ref = ref; lock.age = 0;
    stats.locked = true;
    return true;
  }

  /**
   * 손가락 탭 좌표(px, py — 뷰포트 CSS px)로 피킹.
   * ① 화면 공간 확대 히트박스(우선순위 우선) → ② 후보 mesh 레이캐스트(우선순위) → ③ 지면 교차점.
   * 반환은 매번 같은 result 객체(할당 0).
   */
  function pick(px, py, opts) {
    resetResult();
    if (disposed || !isNum(px) || !isNum(py) || !camera) return result;
    if (dirty) projectAll();
    const W = viewport.width, H = viewport.height;

    // ① 화면 공간 확대 히트박스
    let bestIdx = -1, bestRank = -1, bestD2 = Infinity, bestDepth = Infinity;
    for (let i = 0; i < count; i += 1) {
      const s = slots[i];
      if (!s.inFront) continue;
      const ddx = s.sx - px, ddy = s.sy - py;
      const d2 = ddx * ddx + ddy * ddy;
      if (d2 > s.radiusPx * s.radiusPx) continue;
      const rank = PICK_PRIORITY[s.kind];
      if (rank > bestRank
        || (rank === bestRank && (d2 < bestD2 - 1e-9
          || (Math.abs(d2 - bestD2) <= 1e-9 && s.depth < bestDepth)))) {
        bestIdx = i; bestRank = rank; bestD2 = d2; bestDepth = s.depth;
      }
    }
    if (bestIdx >= 0) {
      stats.screenHits += 1;
      fillResultFromSlot(bestIdx, 'screen', bestD2);
      if (autoLockOnPick && !(isObj(opts) && opts.lock === false)) setLockFromSlot(bestIdx);
      return result;
    }

    ndc.x = (px / W) * 2 - 1;
    ndc.y = -(py / H) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);

    // ② 후보 mesh 정밀 레이캐스트 (재사용 meshBuffer · 재사용 hitList)
    meshBuffer.length = 0;
    for (let i = 0; i < count; i += 1) if (slots[i].mesh) meshBuffer.push(slots[i].mesh);
    if (meshBuffer.length > 0) {
      hitList.length = 0;
      try { raycaster.intersectObjects(meshBuffer, false, hitList); } catch { hitList.length = 0; }
      let bestRayIdx = -1, bestRayRank = -1, bestRayDist = Infinity;
      for (let k = 0; k < hitList.length; k += 1) {
        const h = hitList[k];
        if (!h || !h.object) continue;
        let si = -1;
        for (let i = 0; i < count; i += 1) if (slots[i].mesh === h.object) { si = i; break; }
        if (si < 0) continue;
        // 레이캐스트에 맞은 mesh 의 후보가 여러 슬롯과 공유되면 가장 가까운 우선순위 슬롯 선택
        const rank = PICK_PRIORITY[slots[si].kind];
        const dist = isNum(h.distance) ? h.distance : Infinity;
        if (rank > bestRayRank || (rank === bestRayRank && dist < bestRayDist)) {
          bestRayIdx = si; bestRayRank = rank; bestRayDist = dist;
        }
      }
      if (bestRayIdx >= 0) {
        stats.rayHits += 1;
        const s = slots[bestRayIdx];
        const ddx = s.sx - px, ddy = s.sy - py;
        fillResultFromSlot(bestRayIdx, 'raycast', s.inFront ? ddx * ddx + ddy * ddy : NaN);
        if (autoLockOnPick && !(isObj(opts) && opts.lock === false)) setLockFromSlot(bestRayIdx);
        return result;
      }
    }

    // ③ 지면 평면 교차점 (빈 땅 탭 = 이동 목표). 수평 광선(|dir.y|≈0)은 평면과 평행이므로 교차 없음.
    let gp = null;
    if (Math.abs(raycaster.ray.direction.y) > 1e-6) gp = raycaster.ray.intersectPlane(groundPlane, hitPoint);
    if (gp) {
      // t=0(카메라가 지면 평면 위에 있는 퇴화 교차)은 빈 땅 탭으로 보지 않는다.
      const cp = camera.position;
      const rdx = raycaster.ray.direction.x, rdy = raycaster.ray.direction.y, rdz = raycaster.ray.direction.z;
      const tHit = (isObj(cp) ? (hitPoint.x - cp.x) * rdx + (hitPoint.y - cp.y) * rdy + (hitPoint.z - cp.z) * rdz : 1);
      if (!(tHit > 1e-4)) gp = null;
    }
    if (gp) {
      result.ground.x = hitPoint.x; result.ground.y = hitPoint.y; result.ground.z = hitPoint.z;
      result.hasGround = true;
      stats.groundHit = true;
    }
    return result;
  }

  /** 락온 유지 갱신 — dt(s) 누적, lockDuration 경과 또는 isValid(ref) 거짓이면 해제. 잠겨 있으면 true. */
  function updateLock(dt, isValid) {
    if (disposed || !lock.active) return false;
    const step = isNum(dt) ? clamp(dt, 0, 1) : 0;
    lock.age += step;
    if (lock.age >= lockDuration) { releaseLock('timeout'); return false; }
    if (typeof isValid === 'function') {
      let ok = false;
      try { ok = !!isValid(lock.ref); } catch { ok = false; }
      if (!ok) { releaseLock('invalid'); return false; }
    }
    return true;
  }

  function getLockInfo() {
    lockView.active = lock.active;
    lockView.id = lock.id;
    lockView.kind = lock.kind;
    lockView.ref = lock.ref;
    lockView.age = lock.age;
    lockView.remaining = lock.active ? Math.max(0, lockDuration - lock.age) : 0;
    return lockView;
  }

  function isLockedOn(ref) {
    return !!(lock.active && ref !== null && ref !== undefined && lock.ref === ref);
  }

  function clearCandidates() {
    count = 0;
    stats.candidates = 0;
    dirty = true;
    return true;
  }

  function reset() {
    if (disposed) return false;
    clearCandidates();
    releaseLock('reset');
    return true;
  }

  function getStats() { return stats; }

  function dispose() {
    if (disposed) return false;
    releaseLock('dispose');
    count = 0;
    camera = null;
    meshBuffer.length = 0;
    hitList.length = 0;
    stats.candidates = 0; stats.projected = 0; stats.screenHits = 0; stats.rayHits = 0;
    stats.overflow = 0; stats.locked = false; stats.groundHit = false;
    disposed = true;
    return true;
  }

  return {
    setViewport,
    beginFrame,
    addCandidate,
    projectAll,
    pick,
    lockOn,
    lockTarget,
    releaseLock,
    updateLock,
    getLockInfo,
    isLockedOn,
    clearCandidates,
    reset,
    getStats,
    dispose,
    get disposed() { return disposed; },
    get candidateCount() { return count; },
    get viewport() { return viewport; },
    get lastReleaseReason() { return lastReleaseReason; },
  };
}

/* ════════════════════════════════════════════════════════════════════════════
   4. bindPointerPicking — 호스트 DOM 타깃의 탭(짧은 누름)만 골라 피킹
   ════════════════════════════════════════════════════════════════════════════ */

export function bindPointerPicking(picker, target, opts = {}) {
  if (!isObj(picker) || typeof picker.pick !== 'function' || typeof picker.setViewport !== 'function') return null;
  if (!isObj(target) || typeof target.addEventListener !== 'function' || typeof target.removeEventListener !== 'function') return null;
  if (typeof target.getBoundingClientRect !== 'function') return null;
  const o = isObj(opts) ? opts : {};
  const slopPx = isNum(o.slopPx) && o.slopPx >= 0 ? o.slopPx : 12;
  const maxTapMs = isNum(o.maxTapMs) && o.maxTapMs > 0 ? o.maxTapMs : 400;

  let active = true;
  const down = { on: false, x: 0, y: 0, t: 0, id: -1 };

  function onDown(ev) {
    if (!active || !ev) return;
    if (ev.isPrimary === false) return;
    if (!isNum(ev.clientX) || !isNum(ev.clientY)) return;
    down.on = true; down.x = ev.clientX; down.y = ev.clientY;
    down.t = isNum(ev.timeStamp) ? ev.timeStamp : NaN;
    down.id = ev.pointerId !== undefined ? ev.pointerId : -1;
  }

  function onUp(ev) {
    if (!active || !down.on || !ev) return;
    down.on = false;
    if (down.id !== -1 && ev.pointerId !== undefined && ev.pointerId !== down.id) return;
    if (!isNum(ev.clientX) || !isNum(ev.clientY)) return;
    const mvx = ev.clientX - down.x, mvy = ev.clientY - down.y;
    if (mvx * mvx + mvy * mvy > slopPx * slopPx) return; // 드래그(카메라·이동)는 피킹 아님
    if (Number.isFinite(down.t) && isNum(ev.timeStamp)) {
      const dur = ev.timeStamp - down.t;
      if (dur < 0 || dur > maxTapMs) return;
    }
    let rect;
    try { rect = target.getBoundingClientRect(); } catch { return; }
    if (!rect || !(rect.width > 0) || !(rect.height > 0)) return;
    picker.setViewport(rect.width, rect.height);
    const lx = ev.clientX - rect.left, ly = ev.clientY - rect.top;
    const res = picker.pick(lx, ly, { lock: o.lock });
    if (res && res.hit) { if (typeof o.onPick === 'function') { try { o.onPick(res); } catch { /* noop */ } } }
    else if (res && res.hasGround && typeof o.onGround === 'function') { try { o.onGround(res.ground, res); } catch { /* noop */ } }
  }

  function onCancel() { down.on = false; }

  function add(evName, fn) {
    try { target.addEventListener(evName, fn, { passive: true }); }
    catch { try { target.addEventListener(evName, fn); } catch { /* noop */ } }
  }
  function remove(evName, fn) {
    try { target.removeEventListener(evName, fn, { passive: true }); }
    catch { try { target.removeEventListener(evName, fn); } catch { /* noop */ } }
  }
  add('pointerdown', onDown);
  add('pointerup', onUp);
  add('pointercancel', onCancel);

  return {
    disconnect() {
      if (!active) return false;
      active = false;
      remove('pointerdown', onDown);
      remove('pointerup', onUp);
      remove('pointercancel', onCancel);
      return true;
    },
    triggerDown: onDown,
    triggerUp: onUp,
    get active() { return active; },
  };
}

/* ════════════════════════════════════════════════════════════════════════════
   5. 파사드 — 오클루전 + 카메라 클램프 + 터치 피킹
   ════════════════════════════════════════════════════════════════════════════ */

export function createCameraPickingSystem(THREE, options = {}) {
  const o = isObj(options) ? options : {};
  const occlusion = createOcclusionFader(THREE, o.occlusion || {});
  const cameraClamp = createCameraClamp(o.cameraClamp || {});
  const picker = createTouchPicker(THREE, o.pick || {});
  let disposed = false;
  return {
    occlusion,
    cameraClamp,
    picker,
    dispose() {
      if (disposed) return false;
      disposed = true;
      const a = occlusion.dispose();
      const b = cameraClamp.dispose();
      const c = picker.dispose();
      return a || b || c;
    },
    get disposed() { return disposed; },
  };
}

const API = Object.freeze({
  MODULE_ID, MODULE_VERSION,
  OCCLUDER_KINDS, OCCLUSION_DEFAULTS, OCCLUDER_KIND_OPACITY,
  CAMERA_CLAMP_DEFAULTS,
  PICK_KINDS, PICK_PRIORITY, PICK_KIND_RADIUS_SCALE, PICK_DEFAULTS,
  isOccluderKind, clampFadeOpacity, approachOpacity,
  pointInAabb, segmentAabbHit, rayAabbEntry, rayAabbExit,
  createOcclusionFader, createCameraClamp, createTouchPicker, bindPointerPicking,
  createCameraPickingSystem,
});
export default API;
