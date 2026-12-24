// darkchoco_world_lod_v47.js — 《다크 솔트》 다크초코 3D 엔진 v4.7 「청크 스트리밍 · 3단계 LOD · 인스턴싱 + 토지 입체감(풀·돌·바람)」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 박지훈 님 지시: "거대 상용급 2단계 — 🌍 청크 스트리밍 · 3단계 LOD · 인스턴싱 배처 모듈"
//   + 추가 지시: "평지보다 풀을 추가하면 입체적이잖아" · "돌도 추가하고" · "물 불 바람 흙 · 토지 느낌들 · 개발해"
//   참고: work/dark-engine-research-v2.md §3-2 코드 H (r147용 청크 InstancedMesh + 거리 LOD + 드로우콜 예산 < 80).
//
//  ■ Three.js **r147 완벽 호환** — 상위 버전(r166+) 전용 배처·r151+ 전용 자동 바운딩 계산 같은
//    없는 API를 쓰지 않는다. THREE는 인자로 주입받고(모듈 import 0개), r147의 순수 API만 사용한다:
//      InstancedMesh · Matrix4 · Group · BufferGeometry(boundingSphere) + 직접 만든 프러스텀 평면.
//    (r147 InstancedMesh는 개별 컬링이 없고 기본 frustumCulled=false 이므로, 청크 거리 필터 +
//     카메라 프러스텀 평면으로 **직접** 컬링하고 mesh.count/instanceMatrix 만 갱신한다.)
//
//  ■ 1. createChunkWorld({ chunkSize: 24, activeRadius: 2, unloadRadius: 3, bounds?, onLoad?, onUnload? })
//       거대한 필드/던전(120×120m 이상)을 chunkSize×chunkSize 격자로 나눠, 플레이어가 속한 청크 기준
//       체비쇼프 링(r = max(|dcx|,|dcz|))으로 스트리밍한다.
//       · 로드 요청/준비 완료 분리: r ≤ activeRadius 인 청크에 onLoad 로 로드를 요청(pending)하고,
//         onLoad 가 정상 완료돼야만 준비 완료(active)로 등록한다(표시·isActive·getActiveKeys 는 준비 완료만).
//         onLoad 가 thenable 을 반환하면 pending 으로 두고 resolve 시 active 로 승격, reject 시 롤백·재시도 가능.
//         · 유지(히스테리시스): activeRadius < r ≤ unloadRadius 인 이미 활성인 청크는 **유지**.
//           (activeRadius=2, unloadRadius=3 → 한 청크 이동 시 새 열만 5개 로드, 옛 열은 r=3 이라 유지 → 깜박임 0)
//         · 언로드: r > unloadRadius 인 활성 청크를 해제(onUnload) — activeRadius 로 되돌아와도 다시 로드는
//           r ≤ activeRadius 일 때만 일어난다.
//       · onLoad 실패(예외·reject)는 등록 전 롤백: active 에 남기지 않고 failedLoads·hookErrors 로 세며,
//         다음 update(같은 청크 위치 포함)에서 재요청한다(재시도 가능 상태).
//       · update(x, z) — 같은 청크 안 이동은 무상태 no-op(재시도 대기 중이면 재요청). 비유한 좌표·dispose 뒤 호출은 무시(fail-closed).
//       · reset()/dispose() 는 세대 토큰(generation)을 증가시켜 진행 중 로드 루프를 즉시 중단하고 onLoad 안에서 불려도
//         남은 로드를 등록하지 않으며, 늦은 비동기 응답도 무효화한다(pending 은 onUnload 대상 아님 · invalidatedLoads).
//       · onUnload 예외는 상태 갱신 뒤 삼켜 hookErrors 로 센다.
//       · getActiveKeys()(문자열 Set) · getActiveNumericKeys()(숫자 Set) — 풀의 청크 필터가 매 프레임 할당 없이 조회.
//       · bounds { minCx, maxCx, minCz, maxCz } — 유한 던전(예: 5×5)을 벗어난 청크는 로드하지 않는다(선택).
//       · dispose() — 활성 청크 전부 onUnload 후 해제 · 멱등(true→false).
//
//  ■ 2. createInstancedLodPool(THREE, { lod0Geo, lod1Geo, lod2Geo, material, maxInstances,
//                                       lodDistances?, cullDistance?, hysteresis?, castShadow?, receiveShadow? })
//       전체 소품 1,000개 이상을 **단 3개 드로우콜**(LOD0/1/2 각 InstancedMesh 1개 = 1콜)로 압축한다.
//         · addInstance({ x, y?, z, rotY?, scale? | sx, sy, sz }) → 인덱스, 상한 초과/비정상 입력은 -1(fail-closed).
//           maxInstances(기본 2048, 상한 8192) 를 넘으면 배열을 키우지 않고 거부한다. addInstances(list) 일괄 등록.
//         · update(camera, chunkWorld?) — 매 프레임 zero-allocation 스크래치만으로:
//             ① chunkWorld 가 주어지면 비활성 청크 인스턴스를 먼저 컬링(culledInactive) — pool 은 chunkWorld.chunkSize 로
//                인스턴스 위치의 청크 키를 셈하므로 청크 월드와 chunkSize 가 자동 일치한다.
//             ② 카메라→인스턴스 바운딩 스피어 중심 3D 거리로 3단계 LOD + 거리 컬링(cullDistance, 히스테리시스).
//                LOD0(근거리 하이폴리) → LOD1(중거리 미드폴리) → LOD2(원거리 로우폴리/빌보드).
//             ③ 카메라 projectionMatrix × matrixWorldInverse 에서 프러스텀 평면 6개를 뽑아 바운딩 스피어 테스트(culledFrustum).
//             ④ 살아남은 인스턴스 행렬을 LOD별 InstancedMesh.instanceMatrix.array 에 직접 복사하고 mesh.count/visible 갱신.
//           · 반환값은 매번 **같은 stats 객체**(할당 0). update 후에도 instanceMatrix.array 참조 불변.
//           · 카메라가 null/비정상 → 전부 숨김(fail-closed). projection 행렬이 없는 카메라 → 거리 컬링만(프러스텀 비활성).
//           · chunkWorld 를 줬는데 형식이 틀리면 전부 비활성 처리(fail-closed).
//         · LOD 경계(기본 [24, 60]m, 컬링 140m, 히스테리시스 0.1):
//             새로 보일 때   dist ≤ t0 → LOD0 · dist ≤ t1 → LOD1 · dist ≤ cullDistance → LOD2 · 그 외 컬링
//             LOD0 유지      dist ≤ t0·(1+h) 까지 LOD0 (넘으면 LOD1)
//             LOD1 유지      dist ≤ t0·(1−h) 면 LOD0 로 복귀, dist ≤ t1·(1+h) 까지 LOD1
//             LOD2 유지      dist ≤ t0·(1−h) → LOD0, dist ≤ t1·(1−h) → LOD1
//             컬링 경계      보이던 것은 dist > cullDistance·(1+h) 에서 컬링, 새 진입은 dist ≤ cullDistance·(1−h)
//           → 경계에서 거리가 ±h 흔들려도 레벨이 깜박이지 않는다(selectLodLevel 순수 함수로 export).
//         · dispose(opts?) — 멱등(true→false). 3개 InstancedMesh 를 부모에서 제거 + mesh.dispose().
//           opts.disposeGeometries(기본 true) · opts.disposeMaterial(기본 true) 로 전달 자원 해제 여부 선택(중복 지오메트리는 1회만).
//           dispose 뒤 addInstance → -1, update → 전부 숨김(no-op). clear() 는 인스턴스만 비운다.
//
//  ■ 3. createFoliageAndRockLayer(THREE, { area, grass, rock, dust }) — 1드로우콜 토지 입체감 레이어(3콜 총합)
//       "평지보다 풀을 추가하면 입체적이잖아 · 돌도 추가하고 · 물 불 바람 흙 · 토지 느낌들"
//      ① 풀포기(InstancedMesh 1콜): 3장 교차 블레이드(60° 간격) + 절차 알파컷아웃 텍스처(DataTexture, DOM 불필요)
//         + onBeforeCompile 버텍스 셰이더 바람 sway — 높이 비례(position.y/uGrassHeight)² ·
//         sin(uTime*uWindSpeed + worldXZ) + 2차 조화파, 인스턴스 월드 XZ 위상으로 포기마다 다르게 흔들린다.
//      ② 이끼 낀 조약돌·바위(InstancedMesh 1콜): 저폴리 다면체(Dodecahedron 0) + 윗면 법선 기준 이끼 정점색
//         + 인스턴스별 aRoughVar(InstancedBufferAttribute) 러프니스 변조 + instanceColor 색조 변이.
//      ③ 바람 먼지/불씨(Points 1콜): createWindDustParticles — 절차 방사형 스프라이트 DataTexture · 가산 혼합
//         · 바람 벡터 + 위상 흔들림으로 결정론 드리프트(매 프레임 분석식, 할당 0, 경계 wrap).
//      · 배치: 명시 인스턴스 배열 또는 area 안 결정론(시드) 흩뿌림 — 길가·벽 밑에 clusters/instances 로 배치 가능.
//      · update(timeSeconds) — 바람 uTime + 먼지 드리프트 갱신(할당 0) · dispose() 멱등(자원 소유권 옵션).
//      · 머티리얼은 r147 onBeforeCompile 로만 셰이더를 주입 — r147에 없는 API/확장 미사용.
//
//  · 외부 import 0 · 시드 결정론 난수(mulberry32)만 사용 · 실시간 시계 조회 없음 · DOM 접근 없음 · 입력 객체 수정 없음.
//  · 비유한 값·잘못된 인자는 전부 안전 기본값 또는 거부(-1/null/false)로 fail-closed.
//  · 검증: qa/test_darkchoco_world_lod_v47.js (Node 단위) · qa/world_lod_v47_preview.html + qa/smoke_darkchoco_world_lod_v47.py (실제 r147 WebGL)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_world_lod_v47';
export const MODULE_VERSION = '47.0.0';

export const CHUNK_DEFAULTS = Object.freeze({
  chunkSize: 24,
  activeRadius: 2,
  unloadRadius: 3,
  minChunkSize: 1,
  maxChunkSize: 256,
  maxActiveRadius: 8,
  maxUnloadRadius: 12,
  coordLimit: 32767,
});

export const LOD_DEFAULTS = Object.freeze({
  levelCount: 3,
  maxInstances: 2048,
  minInstances: 1,
  maxInstancesCap: 8192,
  lodDistances: Object.freeze([24, 60]),
  cullDistance: 140,
  hysteresis: 0.1,
  maxHysteresis: 0.45,
  minScale: 0.01,
  maxScale: 1000,
});

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/* ════════════════════════════════════════════════════════════════════════════
   0. 순수 유틸 — 청크 좌표/키 · LOD 선택 · 프러스텀 평면
   ════════════════════════════════════════════════════════════════════════════ */

/** 청크 옵션 정규화 — 비정상 값은 안전 기본값/클램프(fail-closed). */
export function normalizeChunkOptions(options) {
  const o = options && typeof options === 'object' ? options : {};
  let chunkSize = isNum(o.chunkSize) ? o.chunkSize : CHUNK_DEFAULTS.chunkSize;
  if (!(chunkSize >= CHUNK_DEFAULTS.minChunkSize)) chunkSize = CHUNK_DEFAULTS.chunkSize;
  if (chunkSize > CHUNK_DEFAULTS.maxChunkSize) chunkSize = CHUNK_DEFAULTS.maxChunkSize;

  let activeRadius = isNum(o.activeRadius) ? Math.floor(o.activeRadius) : CHUNK_DEFAULTS.activeRadius;
  if (!(activeRadius >= 0)) activeRadius = CHUNK_DEFAULTS.activeRadius;
  if (activeRadius > CHUNK_DEFAULTS.maxActiveRadius) activeRadius = CHUNK_DEFAULTS.maxActiveRadius;

  let unloadRadius = isNum(o.unloadRadius) ? Math.floor(o.unloadRadius) : Math.max(CHUNK_DEFAULTS.unloadRadius, activeRadius);
  if (!(unloadRadius >= 0)) unloadRadius = activeRadius;
  if (unloadRadius < activeRadius) unloadRadius = activeRadius; // 히스테리시스 역전 금지
  if (unloadRadius > CHUNK_DEFAULTS.maxUnloadRadius) unloadRadius = CHUNK_DEFAULTS.maxUnloadRadius;
  if (unloadRadius < activeRadius) unloadRadius = activeRadius;

  let bounds = null;
  const b = o.bounds;
  if (b && typeof b === 'object'
    && isNum(b.minCx) && isNum(b.maxCx) && isNum(b.minCz) && isNum(b.maxCz)
    && b.minCx <= b.maxCx && b.minCz <= b.maxCz) {
    bounds = {
      minCx: Math.floor(b.minCx), maxCx: Math.floor(b.maxCx),
      minCz: Math.floor(b.minCz), maxCz: Math.floor(b.maxCz),
    };
  }
  return { chunkSize, activeRadius, unloadRadius, bounds };
}

/** 월드 좌표 → 청크 좌표(내림). 비유한 값은 NaN. */
export function chunkCoordOf(worldCoord, chunkSize) {
  if (!isNum(worldCoord) || !isNum(chunkSize) || chunkSize <= 0) return NaN;
  return Math.floor(worldCoord / chunkSize);
}

/** 청크 키 문자열 "cx,cz". 비유한 값은 ''. */
export function chunkKeyOf(cx, cz) {
  if (!isNum(cx) || !isNum(cz)) return '';
  return Math.floor(cx) + ',' + Math.floor(cz);
}

/**
 * 청크 키 숫자 — Set<number> 조회용(문자열 할당 0). 좌표 한계 ±32767 밖이거나 비유한 값은 NaN.
 * (NaN 은 어떤 active Set 에도 들어있지 않아 자동 컬링된다.)
 */
export function chunkKeyNumOf(cx, cz) {
  if (!isNum(cx) || !isNum(cz)) return NaN;
  const x = Math.floor(cx), z = Math.floor(cz);
  if (x < -32768 || x > 32767 || z < -32768 || z > 32767) return NaN;
  return (x + 32768) * 65536 + (z + 32768);
}

/** 체비쇼프 링 거리(청크 격자) — max(|dcx|, |dcz|). */
export function chunkRing(dcx, dcz) {
  if (!isNum(dcx) || !isNum(dcz)) return Infinity;
  return Math.max(Math.abs(dcx), Math.abs(dcz));
}

/** LOD 옵션 정규화 — 잘못된 거리/상한/히스테리시스는 안전 기본값으로(fail-closed). */
export function normalizeLodOptions(options) {
  const o = options && typeof options === 'object' ? options : {};
  let maxInstances = isNum(o.maxInstances) ? Math.floor(o.maxInstances) : LOD_DEFAULTS.maxInstances;
  if (!(maxInstances >= LOD_DEFAULTS.minInstances)) maxInstances = LOD_DEFAULTS.maxInstances;
  if (maxInstances > LOD_DEFAULTS.maxInstancesCap) maxInstances = LOD_DEFAULTS.maxInstancesCap;

  let t0 = NaN, t1 = NaN;
  const ld = o.lodDistances !== undefined ? o.lodDistances : (o.thresholds !== undefined ? o.thresholds : o.lodThresholds);
  if (Array.isArray(ld) && ld.length >= 2) { t0 = ld[0]; t1 = ld[1]; }
  if (!isNum(t0) || !isNum(t1) || t0 <= 0 || t1 <= t0) {
    t0 = LOD_DEFAULTS.lodDistances[0];
    t1 = LOD_DEFAULTS.lodDistances[1];
  }

  let cullDistance = isNum(o.cullDistance) ? o.cullDistance : LOD_DEFAULTS.cullDistance;
  if (!isNum(cullDistance) || cullDistance <= t1) cullDistance = Math.max(LOD_DEFAULTS.cullDistance, t1 * 1.5);
  if (cullDistance <= t1) cullDistance = t1 * 1.5; // t1 이 비정상적으로 크더라도 항상 t1 보다 크게

  let hysteresis = isNum(o.hysteresis) ? clamp(o.hysteresis, 0, LOD_DEFAULTS.maxHysteresis) : LOD_DEFAULTS.hysteresis;

  return { maxInstances, lodDistances: [t0, t1], cullDistance, hysteresis };
}

/** 사전 검증된 경계값으로 LOD 레벨을 고르는 고속 내부 함수(할당 0). */
function selectLodFast(dist, t0, t1, cullDistance, prevLevel, h) {
  if (!(dist >= 0)) return -1; // NaN/음수 → 컬링(fail-closed)
  const prev = (prevLevel === 0 || prevLevel === 1 || prevLevel === 2) ? prevLevel : -1;
  const e0up = t0 * (1 + h), e0dn = t0 * (1 - h);
  const e1up = t1 * (1 + h), e1dn = t1 * (1 - h);
  if (prev < 0) {
    if (dist > cullDistance * (1 - h)) return -1;   // 새 진입은 좁은 컬링 경계
    if (dist <= t0) return 0;
    if (dist <= t1) return 1;
    return 2;
  }
  if (dist > cullDistance * (1 + h)) return -1;     // 보이던 것은 넓은 컬링 경계까지 유지
  if (prev === 0) {
    if (dist <= e0up) return 0;
    if (dist <= e1up) return 1;
    return 2;
  }
  if (prev === 1) {
    if (dist <= e0dn) return 0;
    if (dist <= e1up) return 1;
    return 2;
  }
  // prev === 2
  if (dist <= e0dn) return 0;
  if (dist <= e1dn) return 1;
  return 2;
}

/**
 * 순수 LOD 선택 함수 — 거리(dist)와 이전 레벨(prevLevel: -1 컬링/신규, 0·1·2)로 다음 레벨을 고른다.
 *  · 반환: 0(LOD0 근거리) · 1(LOD1 중거리) · 2(LOD2 원거리) · -1(컬링)
 *  · thresholds [t0, t1] (0 < t0 < t1), cullDistance > t1, hysteresis 0..0.45.
 *  · 비유한 dist(<0)·잘못된 경계값 → -1 (fail-closed).
 */
export function selectLodLevel(dist, thresholds, cullDistance, prevLevel, hysteresis) {
  if (!isNum(dist) || dist < 0) return -1;
  if (!thresholds || typeof thresholds !== 'object' || !isNum(thresholds[0]) || !isNum(thresholds[1])) return -1;
  const t0 = thresholds[0], t1 = thresholds[1];
  if (!(t0 > 0) || !(t1 > t0)) return -1;
  if (!isNum(cullDistance) || cullDistance <= t1) return -1;
  const h = isNum(hysteresis) ? clamp(hysteresis, 0, LOD_DEFAULTS.maxHysteresis) : 0;
  return selectLodFast(dist, t0, t1, cullDistance, prevLevel, h);
}

/** 정규화된 프러스텀 평면 1개 기록(평면 법선 길이 0 이면 무제한 평면으로 안전 처리). */
function setFrustumPlane(out, o, a, b, c, d) {
  const len = Math.sqrt(a * a + b * b + c * c);
  if (!(len > 1e-12) || !isNum(len)) {
    out[o] = 0; out[o + 1] = 0; out[o + 2] = 0; out[o + 3] = 1e9;
    return;
  }
  const inv = 1 / len;
  out[o] = a * inv; out[o + 1] = b * inv; out[o + 2] = c * inv; out[o + 3] = d * inv;
}

/**
 * projectionMatrix × matrixWorldInverse(열우선 16원소) → 프러스텀 평면 6개(out Float32Array(24), 할당 0).
 * 평면 순서·정규화는 r147 THREE.Frustum.setFromProjectionMatrix 와 동일(right, left, bottom, top, far, near).
 */
export function extractFrustumPlanes(m, out) {
  if (!m || typeof m.length !== 'number' || m.length < 16 || !out || typeof out.length !== 'number' || out.length < 24) return false;
  const me0 = m[0], me1 = m[1], me2 = m[2], me3 = m[3];
  const me4 = m[4], me5 = m[5], me6 = m[6], me7 = m[7];
  const me8 = m[8], me9 = m[9], me10 = m[10], me11 = m[11];
  const me12 = m[12], me13 = m[13], me14 = m[14], me15 = m[15];
  if (!isNum(me0) || !isNum(me15)) return false;
  setFrustumPlane(out, 0, me3 - me0, me7 - me4, me11 - me8, me15 - me12);
  setFrustumPlane(out, 4, me3 + me0, me7 + me4, me11 + me8, me15 + me12);
  setFrustumPlane(out, 8, me3 + me1, me7 + me5, me11 + me9, me15 + me13);
  setFrustumPlane(out, 12, me3 - me1, me7 - me5, me11 - me9, me15 - me13);
  setFrustumPlane(out, 16, me3 - me2, me7 - me6, me11 - me10, me15 - me14);
  setFrustumPlane(out, 20, me3 + me2, me7 + me6, me11 + me10, me15 + me14);
  return true;
}

/** 바운딩 스피어가 프러스텀 평면 6개 안에 있는가(할당 0). 비정상 입력은 false(컬링, fail-closed). */
export function sphereInFrustumPlanes(planes, x, y, z, radius) {
  if (!planes || typeof planes.length !== 'number' || planes.length < 24) return false;
  if (!isNum(x) || !isNum(y) || !isNum(z)) return false;
  const r = isNum(radius) && radius > 0 ? radius : 0;
  for (let p = 0; p < 24; p += 4) {
    const d = planes[p] * x + planes[p + 1] * y + planes[p + 2] * z + planes[p + 3];
    if (d < -r) return false;
  }
  return true;
}

/* ════════════════════════════════════════════════════════════════════════════
   1. createChunkWorld — 청크 스트리밍(로드/유지 히스테리시스/언로드)
   ════════════════════════════════════════════════════════════════════════════ */
export function createChunkWorld(options) {
  const o = options && typeof options === 'object' ? options : {};
  const cfg = normalizeChunkOptions(o);
  const chunkSize = cfg.chunkSize;
  const activeRadius = cfg.activeRadius;
  const unloadRadius = cfg.unloadRadius;
  const bounds = cfg.bounds;

  const onLoad = typeof o.onLoad === 'function' ? o.onLoad
    : (typeof o.loadChunk === 'function' ? o.loadChunk : null);
  const onUnload = typeof o.onUnload === 'function' ? o.onUnload
    : (typeof o.unloadChunk === 'function' ? o.unloadChunk : null);

  const active = new Map();          // key -> 준비 완료(ready) 레코드 — 표시 가능한 청크
  const pending = new Map();         // key -> 로드 요청(pending) 레코드 — onLoad 완료 대기
  const activeKeysStr = new Set();   // 준비 완료 key 문자열 Set (풀 필터용 · 같은 참조 재사용)
  const activeKeysNum = new Set();   // 준비 완료 숫자 키 Set (할당 0 조회)
  let playerX = 0, playerZ = 0, playerCx = NaN, playerCz = NaN, hasPlayer = false;
  let loadedTotal = 0, unloadedTotal = 0, updates = 0, noopUpdates = 0, ignoredUpdates = 0;
  let hookErrors = 0, lastHookError = '';
  let failedLoads = 0, invalidatedLoads = 0, asyncLoads = 0;
  let attemptSeq = 0;                // rec.loadIndex — 로드 시도 순번
  let generation = 0;                // reset()/dispose() 마다 증가 — 진행 중·늦은 응답 무효화 토큰
  let retryNeeded = false;           // 실패한 청크 있음 → 같은 청크 위치에서도 다음 update 재시도
  let disposed = false;

  const emptyArr = Object.freeze([]);
  const noopResult = {
    changed: false, ignored: false, loaded: emptyArr, unloaded: emptyArr, failed: emptyArr, requested: emptyArr,
    loadedCount: 0, unloadedCount: 0, failedCount: 0, requestedCount: 0, pendingCount: 0,
    active: 0, playerCx: null, playerCz: null,
  };

  function callHook(fn, rec) {
    if (!fn) return;
    try { fn(rec); } catch (e) {
      hookErrors += 1;
      lastHookError = String(e && e.message ? e.message : e);
    }
  }

  function isThenable(v) {
    return !!v && (typeof v === 'object' || typeof v === 'function') && typeof v.then === 'function';
  }

  function inBounds(cx, cz) {
    if (!bounds) return true;
    return cx >= bounds.minCx && cx <= bounds.maxCx && cz >= bounds.minCz && cz <= bounds.maxCz;
  }

  function makeRecord(cx, cz, loadIndex) {
    const minX = cx * chunkSize, minZ = cz * chunkSize;
    return {
      key: chunkKeyOf(cx, cz),
      numKey: chunkKeyNumOf(cx, cz),
      cx, cz,
      minX, maxX: minX + chunkSize,
      minZ, maxZ: minZ + chunkSize,
      centerX: minX + chunkSize * 0.5,
      centerZ: minZ + chunkSize * 0.5,
      loadIndex,
      data: null,
      state: 'pending',
    };
  }

  // 로드 요청(pending) → 준비 완료(active) 승격. 표시·충돌 판정(isActive/getActiveKeys)은 준비 완료만 본다.
  function commitReady(rec) {
    const key = rec.key;
    if (pending.get(key) === rec) pending.delete(key);
    rec.state = 'ready';
    active.set(key, rec);
    activeKeysStr.add(key);
    activeKeysNum.add(rec.numKey);
    loadedTotal += 1;
  }

  // 진행 중(pending) 요청 전부 폐기 — 아직 준비 전이므로 onUnload 대상은 아니다.
  function dropPending() {
    if (pending.size > 0) {
      invalidatedLoads += pending.size;
      pending.clear();
    }
  }

  // 비동기 onLoad(thenable) 완료/거부 처리 — 세대 토큰이 바뀌었거나 pending 에서 빠졌으면 늦은 응답으로 무시.
  function settleAsync(rec, gen, ok, err) {
    if (disposed || gen !== generation || pending.get(rec.key) !== rec) {
      invalidatedLoads += 1;
      return false;
    }
    if (ok) {
      commitReady(rec);
      return true;
    }
    pending.delete(rec.key);
    hookErrors += 1;
    lastHookError = String(err && err.message ? err.message : err);
    failedLoads += 1;
    retryNeeded = true;
    return false;
  }

  function unloadAll() {
    const keys = [];
    for (const [key, rec] of active) {
      // 콜백 전에 활성 목록에서 먼저 제거 — onUnload 안에서 dispose/reset 이 재진입해도 같은 청크를 두 번 언로드하지 않는다
      active.delete(key);
      activeKeysStr.delete(key);
      activeKeysNum.delete(rec.numKey);
      unloadedTotal += 1;
      keys.push(key);
      callHook(onUnload, rec);
    }
    active.clear();
    return keys;
  }

  /**
   * 플레이어 위치 갱신 — update(x, z) 또는 update({ x, z }).
   * 반환: { changed, ignored, loaded:[키], unloaded:[키], failed:[키], requested:[키],
   *         loadedCount, unloadedCount, failedCount, requestedCount, pendingCount, active, playerCx, playerCz }
   *  · 같은 청크 안 이동은 changed=false(재사용 객체). 단 로드 실패로 재시도가 남아 있으면 같은 위치에서도 재요청.
   *  · onLoad 실패(예외)는 등록 전 롤백 → loadedCount/active 제외, failed 에 기록하고 다음 update 에서 재시도.
   *  · onLoad 가 thenable 을 반환하면 requested(pending)로 두고 완료 시 active 로 승격(늦은 응답은 세대 토큰으로 무효화).
   *  · onLoad 안에서 reset()/dispose() 하면 남은 로드 루프를 즉시 중단하고 그 로드는 등록하지 않는다.
   *  · 비유한 좌표/dispose 뒤는 ignored=true.
   */
  function update(x, z) {
    if (x && typeof x === 'object') { z = x.z; x = x.x; }
    if (disposed || !isNum(x) || !isNum(z)) {
      if (!disposed) ignoredUpdates += 1;
      return { changed: false, ignored: true, loaded: emptyArr, unloaded: emptyArr, failed: emptyArr, requested: emptyArr, loadedCount: 0, unloadedCount: 0, failedCount: 0, requestedCount: 0, pendingCount: pending.size, active: active.size, playerCx: hasPlayer ? playerCx : null, playerCz: hasPlayer ? playerCz : null };
    }
    const cx = Math.floor(x / chunkSize), cz = Math.floor(z / chunkSize);
    if (!isNum(cx) || !isNum(cz)) {
      ignoredUpdates += 1;
      return { changed: false, ignored: true, loaded: emptyArr, unloaded: emptyArr, failed: emptyArr, requested: emptyArr, loadedCount: 0, unloadedCount: 0, failedCount: 0, requestedCount: 0, pendingCount: pending.size, active: active.size, playerCx: hasPlayer ? playerCx : null, playerCz: hasPlayer ? playerCz : null };
    }
    updates += 1;
    if (hasPlayer && cx === playerCx && cz === playerCz && !retryNeeded) {
      playerX = x; playerZ = z;
      noopUpdates += 1;
      noopResult.active = active.size;
      noopResult.pendingCount = pending.size;
      noopResult.playerCx = cx;
      noopResult.playerCz = cz;
      return noopResult;
    }
    playerX = x; playerZ = z; playerCx = cx; playerCz = cz; hasPlayer = true;
    retryNeeded = false;             // 이전 실패 재시도 플래그 소비 — 이번 작업 중 새로 난 실패만 다시 세운다

    const gen = generation;          // 이번 update 로드의 세대 토큰
    const unloadedKeys = [];
    const loadedKeys = [];
    const failedKeys = [];
    const requestedKeys = [];

    // ① 먼저 언로드: 링 > unloadRadius 인 활성 청크 해제 (히스테리시스 밴드는 유지)
    for (const [key, rec] of active) {
      const ring = chunkRing(rec.cx - cx, rec.cz - cz);
      if (ring > unloadRadius) {
        active.delete(key);
        activeKeysStr.delete(key);
        activeKeysNum.delete(rec.numKey);
        unloadedTotal += 1;
        unloadedKeys.push(key);
        callHook(onUnload, rec);
      }
    }
    // 반경 밖으로 나간 진행 중 요청은 폐기(늦은 응답 무효화)
    for (const [key, rec] of pending) {
      const ring = chunkRing(rec.cx - cx, rec.cz - cz);
      if (ring > unloadRadius) {
        pending.delete(key);
        invalidatedLoads += 1;
      }
    }

    // ② 로드: 링 ≤ activeRadius 인 청크 요청 → onLoad 정상 완료 시에만 준비 완료 등록
    let aborted = false;
    outer:
    for (let dz = -activeRadius; dz <= activeRadius; dz += 1) {
      for (let dx = -activeRadius; dx <= activeRadius; dx += 1) {
        if (disposed || gen !== generation) { aborted = true; break outer; }
        const ncx = cx + dx, ncz = cz + dz;
        if (!inBounds(ncx, ncz)) continue;
        const key = chunkKeyOf(ncx, ncz);
        if (active.has(key) || pending.has(key)) continue;
        const rec = makeRecord(ncx, ncz, attemptSeq);
        attemptSeq += 1;
        pending.set(key, rec);       // 등록 전(pending) 상태 — onLoad 완료 후 commitReady 로 승격

        let result;
        let threw = false;
        let thrownErr = null;
        if (onLoad) {
          try { result = onLoad(rec); } catch (e) { threw = true; thrownErr = e; }
        }

        if (threw) {
          // 등록 전 실패 → 롤백: active/pending 어디에도 남기지 않고 재시도 가능 상태로 둔다
          if (pending.get(key) === rec) pending.delete(key);
          hookErrors += 1;
          lastHookError = String(thrownErr && thrownErr.message ? thrownErr.message : thrownErr);
          failedLoads += 1;
          failedKeys.push(key);
          retryNeeded = true;          // 등록 전 실패 → 같은 위치에서도 다음 update 재시도
          continue;
        }
        if (disposed || gen !== generation) {
          // onLoad 안에서 reset()/dispose() — 이 로드를 등록하지 않고 남은 로드 루프도 중단
          // (reset/dispose 의 dropPending 이 이미 폐기·집계했으면 중복 집계하지 않는다)
          if (pending.get(key) === rec) { pending.delete(key); invalidatedLoads += 1; }
          aborted = true;
          break outer;
        }
        if (isThenable(result)) {
          // 비동기 로더 — 요청(requested)으로 남겨 두고 완료 시 세대 토큰 확인 후 승격
          asyncLoads += 1;
          requestedKeys.push(key);
          try {
            result.then(
              () => { settleAsync(rec, gen, true, null); },
              (e) => { settleAsync(rec, gen, false, e); },
            );
          } catch (e) {
            if (pending.get(key) === rec) pending.delete(key);
            hookErrors += 1;
            lastHookError = String(e && e.message ? e.message : e);
            failedLoads += 1;
            failedKeys.push(key);
            retryNeeded = true;
          }
          continue;
        }
        // 동기 정상 완료 → 준비 완료 등록
        commitReady(rec);
        loadedKeys.push(key);
      }
    }
    // retryNeeded 는 실패 지점(동기 예외 · .then 예외 · settleAsync 거부)에서 직접 세운다 —
    // 동기 reject thenable 처럼 같은 호출 안에서 settleAsync 가 올린 플래그를 끝에서 덮어쓰지 않는다.

    return {
      changed: true, ignored: false,
      loaded: loadedKeys, unloaded: unloadedKeys, failed: failedKeys, requested: requestedKeys,
      loadedCount: loadedKeys.length, unloadedCount: unloadedKeys.length,
      failedCount: failedKeys.length, requestedCount: requestedKeys.length,
      pendingCount: pending.size,
      active: active.size, playerCx: cx, playerCz: cz,
    };
  }

  /** 청크 좌표(cx, cz)가 준비 완료(active)인가. 비정상 입력은 false. */
  function isActive(cx, cz) {
    if (!isNum(cx) || !isNum(cz)) return false;
    return active.has(chunkKeyOf(cx, cz));
  }

  /** 월드 좌표(x, z)가 준비 완료 청크 안인가. */
  function isActiveAt(x, z) {
    if (!isNum(x) || !isNum(z)) return false;
    return active.has(chunkKeyOf(Math.floor(x / chunkSize), Math.floor(z / chunkSize)));
  }

  /** 월드 좌표가 속한 청크 정보(활성이어도 아니어도) — 비정상 입력은 null. */
  function getChunkAt(x, z) {
    if (!isNum(x) || !isNum(z)) return null;
    const cx = Math.floor(x / chunkSize), cz = Math.floor(z / chunkSize);
    const key = chunkKeyOf(cx, cz);
    const rec = active.get(key) || pending.get(key) || null;
    return { cx, cz, key, active: active.has(key), pending: pending.has(key), record: rec };
  }

  /** 준비 완료 청크 레코드 배열(로드 완료 순서). */
  function getActiveChunks() {
    return Array.from(active.values());
  }

  /** 진행 중(로드 요청 후 완료 대기) 청크 레코드 배열. */
  function getPendingChunks() {
    return Array.from(pending.values());
  }

  function getStats() {
    return {
      chunkSize, activeRadius, unloadRadius,
      active: active.size,
      pending: pending.size,
      loadedTotal, unloadedTotal, updates, noopUpdates, ignoredUpdates,
      hookErrors, lastHookError,
      failedLoads, invalidatedLoads, asyncLoads, retryNeeded,
      playerX: hasPlayer ? playerX : null,
      playerZ: hasPlayer ? playerZ : null,
      playerCx: hasPlayer ? playerCx : null,
      playerCz: hasPlayer ? playerCz : null,
      disposed,
      bounds: bounds ? { minCx: bounds.minCx, maxCx: bounds.maxCx, minCz: bounds.minCz, maxCz: bounds.maxCz } : null,
    };
  }

  /** 플레이어 기준 상태만 초기화(활성 청크 전부 언로드 · 진행 중 요청 폐기 · 세대 토큰 증가). 카운터는 유지. */
  function reset() {
    if (disposed) return 0;
    generation += 1;
    dropPending();
    retryNeeded = false;
    hasPlayer = false; playerCx = NaN; playerCz = NaN;
    const keys = unloadAll();         // 레코드 제거 → onUnload 순서 — 콜백 재진입에도 중복 언로드 없음
    return keys.length;
  }

  /** 멱등 해제 — 활성 청크 전부 onUnload 후 잠금 · 진행 중 요청 폐기 · 세대 토큰 증가. 첫 호출 true, 이후 false. */
  function dispose() {
    if (disposed) return false;
    disposed = true;                 // 외부 콜백 전에 잠금 — onUnload 재진입 dispose 는 즉시 false
    generation += 1;
    dropPending();
    retryNeeded = false;
    hasPlayer = false; playerCx = NaN; playerCz = NaN;
    unloadAll();                     // 레코드 제거 → onUnload 순서 — 한 청크는 한 번만 언로드
    return true;
  }

  return {
    chunkSize, activeRadius, unloadRadius,
    update,
    setPlayerPosition: update,
    moveTo: update,
    isActive,
    isActiveAt,
    getChunkAt,
    getActiveChunks,
    getPendingChunks,
    getActiveKeys() { return activeKeysStr; },
    getActiveNumericKeys() { return activeKeysNum; },
    getStats,
    reset,
    dispose,
    get disposed() { return disposed; },
    get activeCount() { return active.size; },
    get pendingCount() { return pending.size; },
    get playerChunk() { return hasPlayer ? { cx: playerCx, cz: playerCz } : null; },
    get playerX() { return hasPlayer ? playerX : null; },
    get playerZ() { return hasPlayer ? playerZ : null; },
  };
}

/* ════════════════════════════════════════════════════════════════════════════
   2. createInstancedLodPool — 3단계 LOD + 프러스텀/거리/청크 컬링 + 3 드로우콜
   ════════════════════════════════════════════════════════════════════════════ */
function isGeometry(g) {
  return !!(g && typeof g === 'object' && g.isBufferGeometry === true && g.attributes && g.attributes.position);
}

function readBoundingSphere(g) {
  if (!g.boundingSphere) {
    if (typeof g.computeBoundingSphere !== 'function') return null;
    try { g.computeBoundingSphere(); } catch (e) { return null; }
  }
  const bs = g.boundingSphere;
  if (!bs || !bs.center || !isNum(bs.center.x) || !isNum(bs.center.y) || !isNum(bs.center.z) || !isNum(bs.radius) || bs.radius < 0) return null;
  return { cx: bs.center.x, cy: bs.center.y, cz: bs.center.z, r: bs.radius };
}

export function createInstancedLodPool(THREE, options) {
  if (!THREE || typeof THREE !== 'object') return null;
  if (typeof THREE.InstancedMesh !== 'function' || typeof THREE.Matrix4 !== 'function' || typeof THREE.Group !== 'function') return null;

  const o = options && typeof options === 'object' ? options : {};
  const lod0Geo = o.lod0Geo, lod1Geo = o.lod1Geo, lod2Geo = o.lod2Geo, material = o.material;
  if (!isGeometry(lod0Geo) || !isGeometry(lod1Geo) || !isGeometry(lod2Geo)) return null;
  if (!material || typeof material !== 'object') return null;

  const geos = [lod0Geo, lod1Geo, lod2Geo];
  // 3개 LOD 지오메트리를 모두 덮는 바운딩 스피어(중심은 lod0 기준, 반지름은 LOD별 구를 감싸도록 확장)
  const spheres = [readBoundingSphere(lod0Geo), readBoundingSphere(lod1Geo), readBoundingSphere(lod2Geo)];
  if (!spheres[0] || !spheres[1] || !spheres[2]) return null;
  const sphCx = spheres[0].cx, sphCy = spheres[0].cy, sphCz = spheres[0].cz;
  let sphR = spheres[0].r;
  for (let l = 1; l < 3; l += 1) {
    const s = spheres[l];
    const ddx = s.cx - sphCx, ddy = s.cy - sphCy, ddz = s.cz - sphCz;
    const cover = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz) + s.r;
    if (cover > sphR) sphR = cover;
  }
  if (!isNum(sphR) || sphR < 0) return null;

  const cfg = normalizeLodOptions(o);
  const cap = cfg.maxInstances;
  const t0 = cfg.lodDistances[0], t1 = cfg.lodDistances[1];
  const cullDistance = cfg.cullDistance, hysteresis = cfg.hysteresis;

  let group = null;
  const levels = [];
  const arrays = [null, null, null];
  try {
    group = new THREE.Group();
    if (typeof group.name === 'string') group.name = 'darkchoco-lod-pool';
    for (let l = 0; l < 3; l += 1) {
      const mesh = new THREE.InstancedMesh(geos[l], material, cap);
      mesh.name = 'lod' + l;
      mesh.count = 0;
      mesh.visible = false;
      mesh.frustumCulled = false;     // r147: InstancedMesh 자동 컬링 없음 → 아래 프러스텀 평면으로 직접 컬링
      mesh.matrixAutoUpdate = false;
      mesh.castShadow = !!o.castShadow;
      mesh.receiveShadow = !!o.receiveShadow;
      if (mesh.instanceMatrix) {
        if (typeof mesh.instanceMatrix.setUsage === 'function' && typeof THREE.DynamicDrawUsage === 'number') {
          mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        }
        if (!mesh.instanceMatrix.array || typeof mesh.instanceMatrix.array.length !== 'number') throw new Error('instanceMatrix array missing');
      } else {
        throw new Error('instanceMatrix missing');
      }
      group.add(mesh);
      levels.push(mesh);
      arrays[l] = mesh.instanceMatrix.array;
    }
  } catch (e) {
    // 부분 생성 실패 → 만든 것만 정리하고 fail-closed(null)
    try {
      for (let l = 0; l < levels.length; l += 1) {
        const m = levels[l];
        if (group && m.parent === group) group.remove(m);
        if (typeof m.dispose === 'function') m.dispose();
      }
    } catch (e2) { /* noop */ }
    return null;
  }

  /* ── 인스턴스 저장소(할당 0 스크래치) ── */
  const px = new Float32Array(cap);
  const py = new Float32Array(cap);
  const pz = new Float32Array(cap);
  const mx = new Float32Array(cap * 16);   // 인스턴스 월드 행렬(열우선 16)
  const bcx = new Float32Array(cap);       // 월드 바운딩 스피어 중심
  const bcy = new Float32Array(cap);
  const bcz = new Float32Array(cap);
  const brad = new Float32Array(cap);      // 월드 바운딩 반지름
  const prevLod = new Int8Array(cap);
  prevLod.fill(-1);

  const scratchMat = new THREE.Matrix4();
  const planes = new Float32Array(24);
  const levelCounts = new Int32Array(3);
  const prevCounts = new Int32Array(3);

  let instCount = 0;
  let rejected = 0;
  let addedTotal = 0;
  let removedTotal = 0;
  let frame = 0;
  let disposed = false;

  const stats = {
    total: 0, considered: 0, visible: 0,
    lod0: 0, lod1: 0, lod2: 0,
    culled: 0, culledInactive: 0, culledDistance: 0, culledFrustum: 0,
    drawn: 0, meshes: 3, frame: 0, frustumEnabled: false, reason: 'init',
  };

  function hideAll(reason, inactiveAll) {
    for (let l = 0; l < 3; l += 1) {
      const m = levels[l];
      if (m.count !== 0) m.count = 0;
      m.visible = false;
      prevCounts[l] = 0;
    }
    stats.total = instCount;
    stats.considered = 0;
    stats.visible = 0;
    stats.lod0 = 0; stats.lod1 = 0; stats.lod2 = 0;
    stats.culledInactive = inactiveAll ? instCount : 0;
    stats.culledDistance = 0;
    stats.culledFrustum = 0;
    stats.culled = instCount;
    stats.drawn = 0;
    stats.frame = ++frame;
    stats.frustumEnabled = false;
    stats.reason = reason;
    return stats;
  }

  /**
   * 인스턴스 추가 — { x, y?, z, rotY? | rotationY? | ry?, scale? | sx, sy, sz? } 또는 [x, y, z].
   * 반환: 0..capacity-1 인덱스, 실패(상한 초과·비정상 위치/스케일·dispose 뒤)는 -1 (fail-closed).
   */
  function addInstance(spec) {
    if (disposed || instCount >= cap) { rejected += 1; return -1; }
    let x, y = 0, z, rotY = 0, sx = 1, sy = 1, sz = 1;
    if (Array.isArray(spec)) {
      x = spec[0]; z = spec[2];
      if (spec.length > 1 && spec[1] !== undefined) y = spec[1];
      if (spec.length > 3 && spec[3] !== undefined) rotY = spec[3];
      if (spec.length > 4 && spec[4] !== undefined) {
        if (!(isNum(spec[4]) && spec[4] > 0)) { rejected += 1; return -1; }
        sx = sy = sz = spec[4];
      }
    } else if (spec && typeof spec === 'object') {
      x = spec.x; z = spec.z;
      if (spec.y !== undefined) y = spec.y;
      if (spec.rotY !== undefined) rotY = spec.rotY;
      else if (spec.rotationY !== undefined) rotY = spec.rotationY;
      else if (spec.ry !== undefined) rotY = spec.ry;
      if (spec.scale !== undefined) {
        if (!(isNum(spec.scale) && spec.scale > 0)) { rejected += 1; return -1; }
        sx = sy = sz = spec.scale;
      }
      if (spec.sx !== undefined) { if (!(isNum(spec.sx) && spec.sx > 0)) { rejected += 1; return -1; } sx = spec.sx; }
      if (spec.sy !== undefined) { if (!(isNum(spec.sy) && spec.sy > 0)) { rejected += 1; return -1; } sy = spec.sy; }
      if (spec.sz !== undefined) { if (!(isNum(spec.sz) && spec.sz > 0)) { rejected += 1; return -1; } sz = spec.sz; }
    } else {
      rejected += 1; return -1;
    }
    if (!isNum(x) || !isNum(y) || !isNum(z)) { rejected += 1; return -1; }
    if (!isNum(rotY)) { rejected += 1; return -1; }
    sx = clamp(sx, LOD_DEFAULTS.minScale, LOD_DEFAULTS.maxScale);
    sy = clamp(sy, LOD_DEFAULTS.minScale, LOD_DEFAULTS.maxScale);
    sz = clamp(sz, LOD_DEFAULTS.minScale, LOD_DEFAULTS.maxScale);

    const c = Math.cos(rotY), s = Math.sin(rotY);
    const idx = instCount;
    const o16 = idx * 16;
    // 열우선 = Translation(x,y,z) · RotY(rotY) · Scale(sx,sy,sz)
    mx[o16] = c * sx;      mx[o16 + 1] = 0;  mx[o16 + 2] = -s * sx; mx[o16 + 3] = 0;
    mx[o16 + 4] = 0;       mx[o16 + 5] = sy; mx[o16 + 6] = 0;      mx[o16 + 7] = 0;
    mx[o16 + 8] = s * sz;  mx[o16 + 9] = 0;  mx[o16 + 10] = c * sz; mx[o16 + 11] = 0;
    mx[o16 + 12] = x;      mx[o16 + 13] = y; mx[o16 + 14] = z;      mx[o16 + 15] = 1;

    px[idx] = x; py[idx] = y; pz[idx] = z;
    bcx[idx] = c * sx * sphCx + s * sz * sphCz + x;
    bcy[idx] = sy * sphCy + y;
    bcz[idx] = -s * sx * sphCx + c * sz * sphCz + z;
    const maxS = Math.max(sx, sy, sz);
    brad[idx] = sphR * maxS;
    prevLod[idx] = -1;
    instCount += 1;
    addedTotal += 1;
    return idx;
  }

  /** 여러 인스턴스 일괄 추가 — 반환: 추가된 개수. */
  function addInstances(list) {
    if (!list || typeof list !== 'object' || typeof list.length !== 'number') return 0;
    let ok = 0;
    for (let i = 0; i < list.length; i += 1) {
      if (addInstance(list[i]) >= 0) ok += 1;
    }
    return ok;
  }

  /** 등록 인스턴스만 비움(메시·자원 유지). dispose 뒤엔 false. */
  function clear() {
    if (disposed) return false;
    instCount = 0;
    prevLod.fill(-1);
    for (let l = 0; l < 3; l += 1) {
      levels[l].count = 0;
      levels[l].visible = false;
      prevCounts[l] = 0;
    }
    return true;
  }

  /**
   * 매 프레임 갱신 — camera(필수), chunkWorld(선택). 반환: 내부 stats 객체(같은 참조 · 할당 0).
   *  · 이전 레벨(prevLod)을 기준으로 히스테리시스 적용. 컬링된 인스턴스는 prevLod = -1(다음 등장은 신규 기준).
   */
  function update(camera, chunkWorld) {
    if (disposed) return hideAll('disposed', false);
    if (!camera || typeof camera !== 'object' || !camera.position) return hideAll('invalid-camera', false);
    const camX = camera.position.x, camY = camera.position.y, camZ = camera.position.z;
    if (!isNum(camX) || !isNum(camY) || !isNum(camZ)) return hideAll('invalid-camera', false);

    // ① 청크 필터(선택) — 잘못된 world 객체면 전부 비활성(fail-closed)
    let filterSet = null;
    let cs = 0;
    if (chunkWorld !== undefined && chunkWorld !== null) {
      const keys = typeof chunkWorld.getActiveNumericKeys === 'function' ? chunkWorld.getActiveNumericKeys() : null;
      const wcs = chunkWorld.chunkSize;
      if (!keys || typeof keys.has !== 'function' || !isNum(wcs) || !(wcs > 0)) {
        const r = hideAll('invalid-chunk-world', true);
        return r;
      }
      filterSet = keys;
      cs = wcs;
    }

    // ② 프러스텀 평면(카메라에 투영 행렬이 있으면) — 없으면 거리 컬링만(frustumEnabled=false)
    let frustumOk = false;
    if (camera.projectionMatrix && camera.projectionMatrix.elements
      && camera.matrixWorldInverse && camera.matrixWorldInverse.elements) {
      if (typeof camera.updateMatrixWorld === 'function') camera.updateMatrixWorld();
      if (camera.matrixWorld && camera.matrixWorld.elements
        && typeof camera.matrixWorldInverse.copy === 'function'
        && typeof camera.matrixWorldInverse.invert === 'function') {
        camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
      }
      scratchMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustumOk = extractFrustumPlanes(scratchMat.elements, planes);
    }

    // ③ 메인 루프 — 할당 0
    const total = instCount;
    const a0 = arrays[0], a1 = arrays[1], a2 = arrays[2];
    let c0 = 0, c1 = 0, c2 = 0;
    let culledInactive = 0, culledDistance = 0, culledFrustum = 0, visible = 0;
    for (let i = 0; i < total; i += 1) {
      const ix = px[i], iz = pz[i];
      if (filterSet !== null) {
        const ck = chunkKeyNumOf(Math.floor(ix / cs), Math.floor(iz / cs));
        if (!filterSet.has(ck)) { prevLod[i] = -1; culledInactive += 1; continue; }
      }
      const dx = bcx[i] - camX, dy = bcy[i] - camY, dz = bcz[i] - camZ;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const level = selectLodFast(dist, t0, t1, cullDistance, prevLod[i], hysteresis);
      if (level < 0) { prevLod[i] = -1; culledDistance += 1; continue; }
      if (frustumOk && !sphereInFrustumPlanes(planes, bcx[i], bcy[i], bcz[i], brad[i])) {
        prevLod[i] = -1; culledFrustum += 1; continue;
      }
      prevLod[i] = level;
      visible += 1;
      const src = i * 16;
      let arr, dst;
      if (level === 0) { dst = c0 * 16; c0 += 1; arr = a0; }
      else if (level === 1) { dst = c1 * 16; c1 += 1; arr = a1; }
      else { dst = c2 * 16; c2 += 1; arr = a2; }
      for (let k = 0; k < 16; k += 1) arr[dst + k] = mx[src + k];
    }

    // ④ InstancedMesh.count / visible / 업로드 범위 갱신
    levelCounts[0] = c0; levelCounts[1] = c1; levelCounts[2] = c2;
    let drawn = 0;
    for (let l = 0; l < 3; l += 1) {
      const m = levels[l];
      const n = levelCounts[l];
      m.count = n;
      m.visible = n > 0;
      if (n > 0) {
        const attr = m.instanceMatrix;
        attr.needsUpdate = true;
        if (attr.updateRange) { attr.updateRange.offset = 0; attr.updateRange.count = n * 16; }
        drawn += 1;
      }
      prevCounts[l] = n;
    }

    stats.total = total;
    stats.considered = total - culledInactive;
    stats.visible = visible;
    stats.lod0 = c0; stats.lod1 = c1; stats.lod2 = c2;
    stats.culledInactive = culledInactive;
    stats.culledDistance = culledDistance;
    stats.culledFrustum = culledFrustum;
    stats.culled = culledInactive + culledDistance + culledFrustum;
    stats.drawn = drawn;
    stats.frame = ++frame;
    stats.frustumEnabled = frustumOk;
    stats.reason = 'ok';
    return stats;
  }

  /**
   * 인스턴스 i 의 월드 바운딩 스피어 + 마지막 LOD 를 out 으로 복사(진단/테스트용, 할당 0).
   * 반환: true 성공 · false(범위 밖).
   */
  function getInstanceBounds(i, out) {
    if (!isNum(i) || i < 0 || i >= instCount || !out || typeof out !== 'object') return false;
    out.cx = bcx[i]; out.cy = bcy[i]; out.cz = bcz[i]; out.radius = brad[i];
    out.x = px[i]; out.y = py[i]; out.z = pz[i];
    out.lod = prevLod[i];
    return true;
  }

  /** 최근 update 통계(내부 객체 — 읽기 전용). */
  function getStats() { return stats; }

  /**
   * 멱등 해제 — 3개 InstancedMesh 제거·해제 + (기본) 전달 지오메트리/재질 dispose.
   * opts: { disposeGeometries?: boolean(기본 true), disposeMaterial?: boolean(기본 true) }
   * 반환: 첫 호출 true, 이후 false (예외 없음).
   */
  function dispose(dopts) {
    if (disposed) return false;
    disposed = true;
    const dp = dopts && typeof dopts === 'object' ? dopts : {};
    const disposeGeos = dp.disposeGeometries !== false;
    const disposeMat = dp.disposeMaterial !== false;
    for (let l = 0; l < 3; l += 1) {
      const m = levels[l];
      try { if (m.parent) m.parent.remove(m); } catch (e) { /* noop */ }
      try { if (typeof m.dispose === 'function') m.dispose(); } catch (e) { /* noop */ }
      m.count = 0;
      m.visible = false;
      prevCounts[l] = 0;
    }
    try { if (group && group.parent) group.parent.remove(group); } catch (e) { /* noop */ }
    if (disposeGeos) {
      const seen = new Set();
      for (let l = 0; l < 3; l += 1) {
        const g = geos[l];
        if (seen.has(g)) continue;
        seen.add(g);
        try { if (typeof g.dispose === 'function') g.dispose(); } catch (e) { /* noop */ }
      }
    }
    if (disposeMat) {
      try { if (typeof material.dispose === 'function') material.dispose(); } catch (e) { /* noop */ }
    }
    instCount = 0;
    return true;
  }

  return {
    group,
    meshes: levels,
    addInstance,
    addInstances,
    clear,
    update,
    getStats,
    getInstanceBounds,
    dispose,
    get capacity() { return cap; },
    get count() { return instCount; },
    get rejected() { return rejected; },
    get addedTotal() { return addedTotal; },
    get disposed() { return disposed; },
    get lodDistances() { return [t0, t1]; },
    get cullDistance() { return cullDistance; },
    get hysteresis() { return hysteresis; },
  };
}

/* ════════════════════════════════════════════════════════════════════════════
   3. createFoliageAndRockLayer — 1드로우콜 토지 입체감(풀포기 · 이끼 바위 · 바람 먼지)
   ════════════════════════════════════════════════════════════════════════════ */
export const FOLIAGE_DEFAULTS = Object.freeze({
  grassCount: 900,
  rockCount: 220,
  dustCount: 420,
  maxCount: 20000,
  grassHeight: 1.15,
  grassWidth: 1.2,
  windSpeed: 1.6,
  windAmp: 0.16,
  grassAlphaTest: 0.42,
  rockRoughnessVar: 0.22,
  rockMossThreshold: 0.32,
  rockScaleMin: 0.35,
  rockScaleMax: 1.15,
  grassScaleMin: 0.72,
  grassScaleMax: 1.45,
  dustSize: 0.42,
  dustOpacity: 0.5,
  dustColor: 0xffd9a0,
  dustBoxHeight: 7.5,
  dustBobAmp: 0.45,
  dustWindX: 0.65,
  dustWindZ: 0.36,
  textureSize: 128,
  dustTextureSize: 32,
});

export const FOLIAGE_SHADER_KEYS = Object.freeze({
  grass: 'dc47-grass-sway-v1',
  rock: 'dc47-rock-rough-v1',
});

function mulberry32(a) {
  let s = (isNum(a) ? a : 1) >>> 0;
  return function () {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizeArea(area, fallback) {
  const f = fallback || { minX: 0, maxX: 120, minZ: 0, maxZ: 120 };
  if (!area || typeof area !== 'object') return { minX: f.minX, maxX: f.maxX, minZ: f.minZ, maxZ: f.maxZ };
  const a = { minX: f.minX, maxX: f.maxX, minZ: f.minZ, maxZ: f.maxZ };
  if (isNum(area.minX)) a.minX = area.minX;
  if (isNum(area.maxX)) a.maxX = area.maxX;
  if (isNum(area.minZ)) a.minZ = area.minZ;
  if (isNum(area.maxZ)) a.maxZ = area.maxZ;
  if (!(a.maxX > a.minX) || !(a.maxZ > a.minZ)) return { minX: f.minX, maxX: f.maxX, minZ: f.minZ, maxZ: f.maxZ };
  return a;
}

function normalizeCount(count, fallback, max) {
  let n = isNum(count) ? Math.floor(count) : fallback;
  if (!(n >= 1)) n = fallback;
  if (n > max) n = max;
  return n;
}

/** 풀잎 알파컷아웃 DataTexture(RGBA · 128²) — 가운데 뿌리에서 부채꼴로 뻗은 블레이드 11장. DOM 불필요.
 *  palette(선택) = [{ base:[r,g,b], tip:[r,g,b] }, …] 또는 [[r,g,b],[r,g,b]][…] — 블레이드별 색을 바꿔
 *  마을 전용 '따뜻한 올리브·골든·마른 풀잎' 팔레트(village_meadow_v91.js)를 입힐 수 있다. 미지정 시 기존 기본 팔레트 그대로. */
export function makeGrassBladeTexture(THREE, size, palette) {
  if (!THREE || typeof THREE.DataTexture !== 'function') return null;
  const S = isNum(size) ? clamp(Math.floor(size), 16, 256) : FOLIAGE_DEFAULTS.textureSize;
  const data = new Uint8Array(S * S * 4);
  const blades = [
    // [x0, lean, height, width, baseColor(sRGB), tipColor(sRGB)]
    [0.500, 0.02, 0.98, 0.045, [22, 48, 28], [96, 140, 66]],
    [0.470, -0.13, 0.90, 0.042, [24, 52, 30], [104, 148, 70]],
    [0.530, 0.15, 0.88, 0.042, [20, 46, 26], [92, 134, 62]],
    [0.440, -0.25, 0.76, 0.040, [26, 54, 32], [112, 152, 74]],
    [0.560, 0.27, 0.74, 0.040, [24, 50, 30], [100, 144, 68]],
    [0.410, -0.36, 0.60, 0.038, [28, 58, 34], [116, 156, 80]],
    [0.590, 0.37, 0.58, 0.038, [26, 54, 32], [108, 150, 72]],
    [0.500, -0.05, 0.82, 0.036, [30, 62, 36], [120, 160, 84]],
    [0.480, 0.10, 0.70, 0.034, [28, 58, 34], [110, 150, 78]],
    [0.520, -0.18, 0.66, 0.034, [30, 60, 36], [114, 154, 78]],
    [0.455, 0.22, 0.52, 0.032, [32, 62, 38], [118, 158, 82]],
  ];
  if (Array.isArray(palette) && palette.length > 0) {
    const okRgb = (c) => Array.isArray(c) && c.length === 3 && isNum(c[0]) && isNum(c[1]) && isNum(c[2]);
    for (let i = 0; i < blades.length; i += 1) {
      const p = palette[i % palette.length];
      const base = Array.isArray(p) ? p[0] : (p && typeof p === 'object' ? p.base : null);
      const tip = Array.isArray(p) ? p[1] : (p && typeof p === 'object' ? p.tip : null);
      if (!okRgb(base) || !okRgb(tip)) continue; // 잘못된 항목은 기본 팔레트 유지(fail-safe)
      const bl = blades[i];
      blades[i] = [bl[0], bl[1], bl[2], bl[3], [clamp(base[0], 0, 255), clamp(base[1], 0, 255), clamp(base[2], 0, 255)], [clamp(tip[0], 0, 255), clamp(tip[1], 0, 255), clamp(tip[2], 0, 255)]];
    }
  }
  for (let py = 0; py < S; py += 1) {
    const v = py / (S - 1);
    for (let b = 0; b < blades.length; b += 1) {
      const bl = blades[b];
      const h = bl[2];
      if (v > h) continue;
      const t = v / h;
      const xc = bl[0] + bl[1] * Math.pow(t, 1.5);
      const halfW = bl[3] * Math.pow(1 - t, 0.72) * 0.5 + 0.004;
      const px0 = Math.max(0, Math.floor((xc - halfW) * (S - 1)));
      const px1 = Math.min(S - 1, Math.ceil((xc + halfW) * (S - 1)));
      const cr = bl[4][0] + (bl[5][0] - bl[4][0]) * t;
      const cg = bl[4][1] + (bl[5][1] - bl[4][1]) * t;
      const cb = bl[4][2] + (bl[5][2] - bl[4][2]) * t;
      for (let px = px0; px <= px1; px += 1) {
        const u = (px / (S - 1) - (xc - halfW)) / Math.max(1e-6, halfW * 2);
        const edge = Math.min(u, 1 - u);
        const alpha = Math.min(1, edge * 14) * Math.min(1, (1 - t) * 22 + 0.25);
        if (alpha <= 0.02) continue;
        const o = (py * S + px) * 4;
        const a = Math.round(alpha * 255);
        if (a > data[o + 3]) {
          data[o] = cr | 0; data[o + 1] = cg | 0; data[o + 2] = cb | 0; data[o + 3] = a;
        }
      }
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  if (THREE.sRGBEncoding !== undefined) tex.encoding = THREE.sRGBEncoding;
  tex.needsUpdate = true;
  return tex;
}

/** 먼지/꽃가루 방사형 스프라이트 DataTexture(RGBA) — 가운데 밝고 가장자리 투명. DOM 불필요. */
export function makeDustSpriteTexture(THREE, size) {
  if (!THREE || typeof THREE.DataTexture !== 'function') return null;
  const S = isNum(size) ? clamp(Math.floor(size), 8, 64) : FOLIAGE_DEFAULTS.dustTextureSize;
  const data = new Uint8Array(S * S * 4);
  const half = (S - 1) / 2;
  for (let y = 0; y < S; y += 1) {
    for (let x = 0; x < S; x += 1) {
      const dx = (x - half) / half, dy = (y - half) / half;
      const r = Math.sqrt(dx * dx + dy * dy);
      const a = r >= 1 ? 0 : Math.pow(1 - r, 2.2);
      const o = (y * S + x) * 4;
      data[o] = 255; data[o + 1] = 244; data[o + 2] = 224; data[o + 3] = Math.round(a * 255);
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  if (THREE.sRGBEncoding !== undefined) tex.encoding = THREE.sRGBEncoding;
  tex.needsUpdate = true;
  return tex;
}

/** 3장 교차 블레이드 카드(60° 간격) — 밑동 y=0, 높이 height. 정점 18개·삼각형 6개(1콜 인스턴싱용). */
export function makeGrassTuftGeometry(THREE, height, width) {
  if (!THREE || typeof THREE.BufferGeometry !== 'function' || typeof THREE.BufferAttribute !== 'function'
    || typeof THREE.PlaneGeometry !== 'function') return null;
  const h = isNum(height) && height > 0 ? height : FOLIAGE_DEFAULTS.grassHeight;
  const w = isNum(width) && width > 0 ? width : FOLIAGE_DEFAULTS.grassWidth;
  const angles = [0, Math.PI / 3, (Math.PI * 2) / 3];
  const pos = new Float32Array(18 * 3), nor = new Float32Array(18 * 3), uv = new Float32Array(18 * 2);
  let vo = 0;
  for (let a = 0; a < 3; a += 1) {
    const plane = new THREE.PlaneGeometry(w, h);
    const g = plane.index ? plane.toNonIndexed() : plane;
    if (g !== plane) plane.dispose();
    const c = Math.cos(angles[a]), s = Math.sin(angles[a]);
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
    for (let i = 0; i < P.count && vo < 18; i += 1) {
      const x = P.getX(i), y0 = P.getY(i) + h * 0.5, z = P.getZ(i);
      pos[vo * 3] = c * x + s * z; pos[vo * 3 + 1] = y0; pos[vo * 3 + 2] = -s * x + c * z;
      const nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i);
      nor[vo * 3] = c * nx + s * nz; nor[vo * 3 + 1] = ny; nor[vo * 3 + 2] = -s * nx + c * nz;
      uv[vo * 2] = U.getX(i); uv[vo * 2 + 1] = U.getY(i);
      vo += 1;
    }
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (typeof out.computeBoundingSphere === 'function') out.computeBoundingSphere();
  if (typeof out.computeBoundingBox === 'function') out.computeBoundingBox();
  return out;
}

/** 이끼 낀 저폴리 바위 조각 — Dodecahedron(detail 0) 납작 스케일 + 윗면 법선 기준 이끼 정점색. 밑면 y≈0. */
export function makeMossyRockGeometry(THREE, options) {
  if (!THREE || typeof THREE.BufferGeometry !== 'function' || typeof THREE.BufferAttribute !== 'function'
    || typeof THREE.DodecahedronGeometry !== 'function' || typeof THREE.Color !== 'function') return null;
  const o = options && typeof options === 'object' ? options : {};
  const mossThreshold = isNum(o.mossThreshold) ? o.mossThreshold : FOLIAGE_DEFAULTS.rockMossThreshold;
  const base = new THREE.DodecahedronGeometry(1, 0);
  const g = base.index ? base.toNonIndexed() : base.clone();
  base.dispose();
  g.scale(1.0, 0.72, 0.92);
  g.computeBoundingBox();
  const bb = g.boundingBox;
  if (bb && isNum(bb.min.y)) g.translate(0, -bb.min.y, 0);
  const P = g.attributes.position, N = g.attributes.normal;
  const n = P.count;
  const col = new Float32Array(n * 3);
  const stone = new THREE.Color(0x6c6f6a);
  const stoneD = new THREE.Color(0x565a56);
  const mossA = new THREE.Color(0x3a5a30);
  const mossB = new THREE.Color(0x4e6f3a);
  if (typeof stone.convertSRGBToLinear === 'function') {
    stone.convertSRGBToLinear(); stoneD.convertSRGBToLinear(); mossA.convertSRGBToLinear(); mossB.convertSRGBToLinear();
  }
  const c = new THREE.Color();
  for (let i = 0; i < n; i += 1) {
    const ny = N.getY(i);
    const px = P.getX(i), pz = P.getZ(i);
    const h1 = Math.abs(Math.sin(px * 12.9898 + pz * 78.233 + i * 0.37)) % 1;
    if (ny > mossThreshold) c.copy(mossA).lerp(mossB, h1);
    else c.copy(stone).lerp(stoneD, h1);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (typeof g.computeBoundingSphere === 'function') g.computeBoundingSphere();
  return g;
}

/**
 * 바람 먼지/불씨 — Points 1드로우콜. 절차 방사형 스프라이트 DataTexture · 가산 혼합 ·
 * 매 프레임 분석식 드리프트(바람 벡터 × 시간 + 위상 흔들림, 경계 wrap) — 할당 0 · 결정론.
 */
export function createWindDustParticles(THREE, options) {
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Points !== 'function'
    || typeof THREE.BufferGeometry !== 'function' || typeof THREE.PointsMaterial !== 'function'
    || typeof THREE.DataTexture !== 'function' || typeof THREE.BufferAttribute !== 'function') return null;
  const o = options && typeof options === 'object' ? options : {};
  const count = normalizeCount(o.count, FOLIAGE_DEFAULTS.dustCount, FOLIAGE_DEFAULTS.maxCount);
  const area = normalizeArea(o.area, { minX: 0, maxX: 120, minZ: 0, maxZ: 120 });
  const minY = isNum(o.minY) ? o.minY : 0.5;
  let maxY = isNum(o.maxY) ? o.maxY : FOLIAGE_DEFAULTS.dustBoxHeight;
  if (!(maxY > minY)) maxY = minY + 1;
  const windX = isNum(o.windX) ? o.windX : FOLIAGE_DEFAULTS.dustWindX;
  const windZ = isNum(o.windZ) ? o.windZ : FOLIAGE_DEFAULTS.dustWindZ;
  const bobAmp = isNum(o.bobAmp) ? clamp(o.bobAmp, 0, 4) : FOLIAGE_DEFAULTS.dustBobAmp;
  const size = isNum(o.size) && o.size > 0 ? o.size : FOLIAGE_DEFAULTS.dustSize;
  const opacity = isNum(o.opacity) ? clamp(o.opacity, 0, 1) : FOLIAGE_DEFAULTS.dustOpacity;
  const seed = isNum(o.seed) ? o.seed : 47;
  const rnd = mulberry32(seed);

  const spanX = area.maxX - area.minX, spanZ = area.maxZ - area.minZ, spanY = maxY - minY;
  const base = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  const speedVar = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    base[i * 3] = area.minX + rnd() * spanX;
    base[i * 3 + 1] = minY + rnd() * spanY;
    base[i * 3 + 2] = area.minZ + rnd() * spanZ;
    phase[i] = rnd() * Math.PI * 2;
    speedVar[i] = 0.6 + rnd() * 0.75;
  }
  const posArr = new Float32Array(base);
  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(posArr, 3);
  if (typeof posAttr.setUsage === 'function' && typeof THREE.DynamicDrawUsage === 'number') posAttr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', posAttr);
  const texture = makeDustSpriteTexture(THREE, o.textureSize);
  const material = new THREE.PointsMaterial({
    map: texture, color: isNum(o.color) ? o.color : FOLIAGE_DEFAULTS.dustColor,
    size, sizeAttenuation: o.sizeAttenuation !== false, transparent: true, opacity,
    depthWrite: false, blending: THREE.AdditiveBlending !== undefined ? THREE.AdditiveBlending : THREE.NormalBlending,
    alphaTest: 0.01, fog: o.fog !== false,
  });
  const points = new THREE.Points(geometry, material);
  if (typeof points.name === 'string') points.name = 'wind-dust';
  points.frustumCulled = false;
  points.matrixAutoUpdate = false;

  let disposed = false;
  let lastTime = 0;
  function update(time) {
    if (disposed) return false;
    const t = isNum(time) ? time : 0;
    lastTime = t;
    for (let i = 0; i < count; i += 1) {
      const sp = speedVar[i];
      let x = base[i * 3] + windX * t * sp;
      x = area.minX + (((x - area.minX) % spanX) + spanX) % spanX;
      let z = base[i * 3 + 2] + windZ * t * sp;
      z = area.minZ + (((z - area.minZ) % spanZ) + spanZ) % spanZ;
      const y = base[i * 3 + 1] + Math.sin(t * 0.8 * sp + phase[i]) * bobAmp;
      posArr[i * 3] = x;
      posArr[i * 3 + 1] = clamp(y, minY, maxY);
      posArr[i * 3 + 2] = z;
    }
    posAttr.needsUpdate = true;
    return true;
  }

  function dispose(dopts) {
    if (disposed) return false;
    disposed = true;
    const keep = !!(dopts && typeof dopts === 'object' && dopts.disposeResources === false);
    try { if (points.parent) points.parent.remove(points); } catch (e) { /* noop */ }
    try { if (typeof points.dispose === 'function') points.dispose(); } catch (e) { /* noop */ }
    if (!keep) {
      try { if (typeof geometry.dispose === 'function') geometry.dispose(); } catch (e) { /* noop */ }
      try { if (typeof material.dispose === 'function') material.dispose(); } catch (e) { /* noop */ }
      try { if (texture && typeof texture.dispose === 'function') texture.dispose(); } catch (e) { /* noop */ }
    }
    return true;
  }

  return {
    points, geometry, material, texture, count,
    area: { minX: area.minX, maxX: area.maxX, minZ: area.minZ, maxZ: area.maxZ, minY, maxY },
    update, dispose,
    get disposed() { return disposed; },
    get lastTime() { return lastTime; },
    get positions() { return posArr; },
  };
}

/**
 * 1드로우콜 토지 입체감 레이어 — 풀포기(InstancedMesh) + 이끼 바위(InstancedMesh) + 바람 먼지(Points).
 * opts = {
 *   area?: { minX, maxX, minZ, maxZ }, seed?,
 *   grass?: { instances?: [{x,z,scale?,rotY?,y?,color?}], count?, area?, seed?, scaleMin?, scaleMax?, height?, width?,
 *             windSpeed?, windAmp?, alphaTest?, color?, textureSize?, bladePalette?, colorPalette?, colorVariance? },
 *   rock?:  { instances?, count?, area?, seed?, scaleMin?, scaleMax?, roughnessVar?, mossThreshold? },
 *   dust?:  { count?, area?, seed?, size?, opacity?, color?, minY?, maxY?, windX?, windZ?, bobAmp? } | false,
 *   castShadow?, receiveShadow?
 * }
 */
export function createFoliageAndRockLayer(THREE, options) {
  if (!THREE || typeof THREE !== 'object') return null;
  const req = ['InstancedMesh', 'Group', 'BufferGeometry', 'BufferAttribute', 'InstancedBufferAttribute',
    'MeshStandardMaterial', 'Points', 'PointsMaterial', 'DataTexture', 'PlaneGeometry', 'DodecahedronGeometry', 'Color'];
  for (let i = 0; i < req.length; i += 1) if (typeof THREE[req[i]] !== 'function') return null;
  const o = options && typeof options === 'object' ? options : {};
  const gOpt = o.grass && typeof o.grass === 'object' ? o.grass : {};
  const rOpt = o.rock && typeof o.rock === 'object' ? o.rock : {};
  const dustOpt = o.dust === false ? false : (o.dust && typeof o.dust === 'object' ? o.dust : {});
  const area = normalizeArea(o.area);
  const seed = isNum(o.seed) ? o.seed : 47;
  const grassHeight = isNum(gOpt.height) && gOpt.height > 0 ? clamp(gOpt.height, 0.1, 8) : FOLIAGE_DEFAULTS.grassHeight;
  const grassWidth = isNum(gOpt.width) && gOpt.width > 0 ? clamp(gOpt.width, 0.1, 8) : FOLIAGE_DEFAULTS.grassWidth;
  const windSpeed = isNum(gOpt.windSpeed) && gOpt.windSpeed > 0 ? clamp(gOpt.windSpeed, 0.05, 20) : FOLIAGE_DEFAULTS.windSpeed;
  const windAmp = isNum(gOpt.windAmp) ? clamp(gOpt.windAmp, 0, 2) : FOLIAGE_DEFAULTS.windAmp;
  const alphaTest = isNum(gOpt.alphaTest) ? clamp(gOpt.alphaTest, 0, 1) : FOLIAGE_DEFAULTS.grassAlphaTest;
  const rockRoughVar = isNum(rOpt.roughnessVar) ? clamp(rOpt.roughnessVar, 0, 0.8) : FOLIAGE_DEFAULTS.rockRoughnessVar;
  const maxCount = FOLIAGE_DEFAULTS.maxCount;

  function collectInstances(spec, fallbackCount, fallbackSeed, sMin, sMax) {
    const out = [];
    const src = Array.isArray(spec.instances) ? spec.instances : null;
    if (src) {
      for (let i = 0; i < src.length && out.length < maxCount; i += 1) {
        const it = src[i];
        if (!it || typeof it !== 'object' || !isNum(it.x) || !isNum(it.z)) continue;
        const sc = isNum(it.scale) && it.scale > 0 ? clamp(it.scale, 0.02, 100) : 1;
        const ry = isNum(it.rotY) ? it.rotY : (isNum(it.rotationY) ? it.rotationY : 0);
        const y = isNum(it.y) ? it.y : 0;
        out.push({ x: it.x, y, z: it.z, scale: sc, rotY: ry, color: isNum(it.color) ? it.color : null });
      }
      return out;
    }
    const n = normalizeCount(spec.count, fallbackCount, maxCount);
    const a = normalizeArea(spec.area, area);
    const rnd = mulberry32(isNum(spec.seed) ? spec.seed : fallbackSeed);
    const lo = isNum(spec.scaleMin) && spec.scaleMin > 0 ? spec.scaleMin : sMin;
    const hi = isNum(spec.scaleMax) && spec.scaleMax >= lo ? spec.scaleMax : sMax;
    for (let i = 0; i < n; i += 1) {
      out.push({
        x: a.minX + rnd() * (a.maxX - a.minX), y: 0, z: a.minZ + rnd() * (a.maxZ - a.minZ),
        scale: lo + rnd() * (hi - lo), rotY: rnd() * Math.PI * 2,
      });
    }
    return out;
  }
  const grassList = collectInstances(gOpt, FOLIAGE_DEFAULTS.grassCount, seed + 11, FOLIAGE_DEFAULTS.grassScaleMin, FOLIAGE_DEFAULTS.grassScaleMax);
  const rockList = collectInstances(rOpt, FOLIAGE_DEFAULTS.rockCount, seed + 23, FOLIAGE_DEFAULTS.rockScaleMin, FOLIAGE_DEFAULTS.rockScaleMax);
  if (grassList.length < 1 || rockList.length < 1) return null; // fail-closed: 필수 레이어 비어 있음

  const created = { geos: [], mats: [], textures: [] };
  const uniforms = {
    uTime: { value: 0 },
    uWindSpeed: { value: windSpeed },
    uWindAmp: { value: windAmp },
    uGrassHeight: { value: grassHeight },
  };
  let group = null, grassMesh = null, rockMesh = null, grassMat = null, rockMat = null, bladeTex = null, dust = null;

  function writeMatrix(arr, idx, x, y, z, rotY, sx, sy, sz) {
    const c = Math.cos(rotY), s = Math.sin(rotY);
    const o16 = idx * 16;
    arr[o16] = c * sx; arr[o16 + 1] = 0; arr[o16 + 2] = -s * sx; arr[o16 + 3] = 0;
    arr[o16 + 4] = 0; arr[o16 + 5] = sy; arr[o16 + 6] = 0; arr[o16 + 7] = 0;
    arr[o16 + 8] = s * sz; arr[o16 + 9] = 0; arr[o16 + 10] = c * sz; arr[o16 + 11] = 0;
    arr[o16 + 12] = x; arr[o16 + 13] = y; arr[o16 + 14] = z; arr[o16 + 15] = 1;
  }

  try {
    group = new THREE.Group();
    if (typeof group.name === 'string') group.name = 'darkchoco-foliage-rock-layer';

    /* ① 바람에 흔들리는 풀포기 — InstancedMesh 1콜 + onBeforeCompile vertex sway + 알파컷아웃 */
    bladeTex = makeGrassBladeTexture(THREE, gOpt.textureSize, gOpt.bladePalette);
    if (!bladeTex) throw new Error('grass texture failed');
    created.textures.push(bladeTex);
    const grassGeo = makeGrassTuftGeometry(THREE, grassHeight, grassWidth);
    if (!grassGeo) throw new Error('grass geometry failed');
    created.geos.push(grassGeo);
    grassMat = new THREE.MeshStandardMaterial({
      map: bladeTex, alphaTest, transparent: false, side: THREE.DoubleSide,
      roughness: 0.92, metalness: 0.0, color: isNum(gOpt.color) ? gOpt.color : 0xffffff,
    });
    created.mats.push(grassMat);
    grassMat.onBeforeCompile = function (shader) {
      if (!shader || typeof shader !== 'object') return;
      if (!shader.uniforms) shader.uniforms = {};
      shader.uniforms.uTime = uniforms.uTime;
      shader.uniforms.uWindSpeed = uniforms.uWindSpeed;
      shader.uniforms.uWindAmp = uniforms.uWindAmp;
      shader.uniforms.uGrassHeight = uniforms.uGrassHeight;
      let vs = shader.vertexShader || '';
      if (vs.indexOf('#include <common>') >= 0) {
        vs = vs.replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uWindSpeed;\nuniform float uWindAmp;\nuniform float uGrassHeight;');
      }
      const DC_SWAY_PROJECT = [
        'vec4 mvPosition = vec4( transformed, 1.0 );',
        '#ifdef USE_INSTANCING',
        '  mvPosition = instanceMatrix * mvPosition;',
        '#endif',
        '{',
        '  float dcH = clamp( position.y / max( uGrassHeight, 0.0001 ), 0.0, 1.0 );',
        '  dcH *= dcH;',
        '  vec4 dcBase = modelMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );',
        '  #ifdef USE_INSTANCING',
        '    dcBase = modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );',
        '  #endif',
        '  float dcPhase = dcBase.x * 0.37 + dcBase.z * 0.29;',
        '  float dcWave = sin( uTime * uWindSpeed + dcPhase ) + 0.45 * sin( uTime * uWindSpeed * 2.13 + dcPhase * 1.7 + 1.3 );',
        '  float dcAmp = uWindAmp * dcH;',
        '  #ifdef USE_INSTANCING',
        '    dcAmp *= length( instanceMatrix[ 1 ].xyz );',
        '  #endif',
        '  mvPosition.xz += vec2( dcWave, dcWave * 0.55 ) * dcAmp;',
        '}',
        'mvPosition = modelViewMatrix * mvPosition;',
        'gl_Position = projectionMatrix * mvPosition;',
      ].join('\n');
      if (vs.indexOf('#include <project_vertex>') >= 0) vs = vs.replace('#include <project_vertex>', DC_SWAY_PROJECT);
      shader.vertexShader = vs;
    };
    grassMat.customProgramCacheKey = function () { return FOLIAGE_SHADER_KEYS.grass; };
    grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, grassList.length);
    if (!grassMesh || !grassMesh.instanceMatrix) throw new Error('grass InstancedMesh failed');
    if (typeof grassMesh.name === 'string') grassMesh.name = 'foliage-grass';
    grassMesh.count = grassList.length;
    grassMesh.frustumCulled = false;
    grassMesh.castShadow = false;
    grassMesh.receiveShadow = !!o.receiveShadow;
    grassMesh.matrixAutoUpdate = false;
    if (typeof grassMesh.instanceMatrix.setUsage === 'function' && typeof THREE.StaticDrawUsage === 'number') grassMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    const gArr = grassMesh.instanceMatrix.array;
    for (let i = 0; i < grassList.length; i += 1) {
      const it = grassList[i];
      writeMatrix(gArr, i, it.x, it.y, it.z, it.rotY, it.scale, it.scale, it.scale);
    }
    grassMesh.instanceMatrix.needsUpdate = true;
    // 인스턴스별 색조 변주(선택) — gOpt.colorPalette(hex 배열) 또는 인스턴스 it.color. 미지정 시 기존과 동일(무변화).
    const gPalette = Array.isArray(gOpt.colorPalette) ? gOpt.colorPalette.filter((c) => isNum(c)) : null;
    if ((gPalette && gPalette.length > 0 || grassList.some((it) => isNum(it.color))) && typeof grassMesh.setColorAt === 'function') {
      const tmpGC = new THREE.Color();
      const rndG = mulberry32(seed + 71);
      const gVar = isNum(gOpt.colorVariance) ? clamp(gOpt.colorVariance, 0, 0.5) : 0.06;
      for (let i = 0; i < grassList.length; i += 1) {
        const it = grassList[i];
        let hex = isNum(it.color) ? it.color : null;
        if (hex === null && gPalette && gPalette.length > 0) hex = gPalette[Math.floor(rndG() * gPalette.length) % gPalette.length];
        if (hex === null) hex = 0xffffff;
        tmpGC.setHex(hex);
        tmpGC.multiplyScalar(1 + (rndG() * 2 - 1) * gVar);
        grassMesh.setColorAt(i, tmpGC);
      }
      if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
    }
    group.add(grassMesh);

    /* ② 조약돌·이끼 낀 바위 조각 — InstancedMesh 1콜 + 정점 이끼색 + aRoughVar 러프니스 변조 + instanceColor */
    const rockGeo = makeMossyRockGeometry(THREE, { mossThreshold: rOpt.mossThreshold });
    if (!rockGeo) throw new Error('rock geometry failed');
    created.geos.push(rockGeo);
    const roughVar = new Float32Array(rockList.length);
    const rndR = mulberry32(seed + 37);
    for (let i = 0; i < rockList.length; i += 1) roughVar[i] = (rndR() * 2 - 1) * rockRoughVar;
    const roughAttr = new THREE.InstancedBufferAttribute(roughVar, 1);
    rockGeo.setAttribute('aRoughVar', roughAttr);
    rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.0, flatShading: true });
    created.mats.push(rockMat);
    rockMat.onBeforeCompile = function (shader) {
      if (!shader || typeof shader !== 'object') return;
      let vs = shader.vertexShader || '';
      let fs = shader.fragmentShader || '';
      if (vs.indexOf('#include <common>') >= 0) vs = vs.replace('#include <common>', '#include <common>\nattribute float aRoughVar;\nvarying float vDcRoughVar;');
      if (vs.indexOf('#include <begin_vertex>') >= 0) vs = vs.replace('#include <begin_vertex>', '#include <begin_vertex>\nvDcRoughVar = aRoughVar;');
      if (fs.indexOf('#include <common>') >= 0) fs = fs.replace('#include <common>', '#include <common>\nvarying float vDcRoughVar;');
      if (fs.indexOf('#include <roughnessmap_fragment>') >= 0) {
        fs = fs.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp( roughnessFactor + vDcRoughVar, 0.05, 1.0 );');
      }
      shader.vertexShader = vs;
      shader.fragmentShader = fs;
    };
    rockMat.customProgramCacheKey = function () { return FOLIAGE_SHADER_KEYS.rock; };
    rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, rockList.length);
    if (!rockMesh || !rockMesh.instanceMatrix) throw new Error('rock InstancedMesh failed');
    if (typeof rockMesh.name === 'string') rockMesh.name = 'mossy-rocks';
    rockMesh.count = rockList.length;
    rockMesh.frustumCulled = false;
    rockMesh.castShadow = !!o.castShadow;
    rockMesh.receiveShadow = !!o.receiveShadow;
    rockMesh.matrixAutoUpdate = false;
    if (typeof rockMesh.instanceMatrix.setUsage === 'function' && typeof THREE.StaticDrawUsage === 'number') rockMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    const rArr = rockMesh.instanceMatrix.array;
    const tmpColor = new THREE.Color();
    const rndC = mulberry32(seed + 53);
    for (let i = 0; i < rockList.length; i += 1) {
      const it = rockList[i];
      const sy = it.scale * (0.72 + rndC() * 0.36);
      const sx = it.scale * (0.85 + rndC() * 0.3);
      const sz = it.scale * (0.85 + rndC() * 0.3);
      writeMatrix(rArr, i, it.x, it.y, it.z, it.rotY, sx, sy, sz);
      const cr = 0.82 + rndC() * 0.26, cg = 0.82 + rndC() * 0.26, cb = 0.82 + rndC() * 0.26;
      tmpColor.setRGB(cr, cg, cb);
      if (typeof rockMesh.setColorAt === 'function') rockMesh.setColorAt(i, tmpColor);
    }
    rockMesh.instanceMatrix.needsUpdate = true;
    if (rockMesh.instanceColor) rockMesh.instanceColor.needsUpdate = true;
    group.add(rockMesh);

    /* ③ 바람 먼지/불씨 — Points 1콜 */
    if (dustOpt !== false) {
      const dOpts = Object.assign({}, dustOpt);
      if (!dOpts.area) dOpts.area = o.area;
      dust = createWindDustParticles(THREE, dOpts);
      if (dust) group.add(dust.points);
    }
  } catch (e) {
    try { if (grassMesh && typeof grassMesh.dispose === 'function') grassMesh.dispose(); } catch (e2) { /* noop */ }
    try { if (rockMesh && typeof rockMesh.dispose === 'function') rockMesh.dispose(); } catch (e2) { /* noop */ }
    try { for (let i = 0; i < created.geos.length; i += 1) if (created.geos[i] && typeof created.geos[i].dispose === 'function') created.geos[i].dispose(); } catch (e2) { /* noop */ }
    try { for (let i = 0; i < created.mats.length; i += 1) if (created.mats[i] && typeof created.mats[i].dispose === 'function') created.mats[i].dispose(); } catch (e2) { /* noop */ }
    try { for (let i = 0; i < created.textures.length; i += 1) if (created.textures[i] && typeof created.textures[i].dispose === 'function') created.textures[i].dispose(); } catch (e2) { /* noop */ }
    try { if (dust && !dust.disposed) dust.dispose(); } catch (e2) { /* noop */ }
    return null;
  }

  let disposed = false;
  let lastTime = 0;

  /** 시간(초) 갱신 — 바람 uTime + 먼지 드리프트. 할당 0. dispose 뒤 false. */
  function update(time) {
    if (disposed) return false;
    const t = isNum(time) ? time : 0;
    lastTime = t;
    uniforms.uTime.value = t;
    if (dust) dust.update(t);
    return true;
  }

  /** 바람 세기/진폭 조절(선택). */
  function setWind(speed, amp) {
    if (disposed) return false;
    if (isNum(speed)) uniforms.uWindSpeed.value = clamp(speed, 0.05, 20);
    if (isNum(amp)) uniforms.uWindAmp.value = clamp(amp, 0, 2);
    return true;
  }

  function getStats() {
    return {
      grass: grassList.length, rock: rockList.length, dust: dust ? dust.count : 0,
      drawCalls: disposed ? 0 : (2 + (dust ? 1 : 0)),
      grassTris: grassList.length * 6, rockTris: rockList.length * 20,
      windSpeed: uniforms.uWindSpeed.value, windAmp: uniforms.uWindAmp.value, grassHeight, disposed, lastTime,
    };
  }

  /** 멱등 해제 — 메시/포인트 제거·해제 + 자원(지오메트리·재질·텍스처) dispose. 첫 호출 true, 이후 false. */
  function dispose(dopts) {
    if (disposed) return false;
    disposed = true;
    const keep = !!(dopts && typeof dopts === 'object' && dopts.disposeResources === false);
    const meshes = [grassMesh, rockMesh];
    for (let i = 0; i < meshes.length; i += 1) {
      const m = meshes[i];
      if (!m) continue;
      try { if (m.parent) m.parent.remove(m); } catch (e) { /* noop */ }
      try { if (typeof m.dispose === 'function') m.dispose(); } catch (e) { /* noop */ }
      m.count = 0;
      m.visible = false;
    }
    try { if (group && group.parent) group.parent.remove(group); } catch (e) { /* noop */ }
    if (dust) dust.dispose({ disposeResources: !keep });
    if (!keep) {
      for (let i = 0; i < created.geos.length; i += 1) { try { if (created.geos[i] && typeof created.geos[i].dispose === 'function') created.geos[i].dispose(); } catch (e) { /* noop */ } }
      for (let i = 0; i < created.mats.length; i += 1) { try { if (created.mats[i] && typeof created.mats[i].dispose === 'function') created.mats[i].dispose(); } catch (e) { /* noop */ } }
      for (let i = 0; i < created.textures.length; i += 1) { try { if (created.textures[i] && typeof created.textures[i].dispose === 'function') created.textures[i].dispose(); } catch (e) { /* noop */ } }
    }
    return true;
  }

  return {
    group, grass: grassMesh, rock: rockMesh, dust: dust ? dust.points : null, dustLayer: dust,
    grassMaterial: grassMat, rockMaterial: rockMat, uniforms,
    update, setWind, getStats, dispose,
    get grassCount() { return grassList.length; },
    get rockCount() { return rockList.length; },
    get dustCount() { return dust ? dust.count : 0; },
    get disposed() { return disposed; },
    get lastTime() { return lastTime; },
  };
}
