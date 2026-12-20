// test_darkchoco_world_lod_v47.js — 《다크 솔트》 다크초코 3D 엔진 v4.7 「청크 스트리밍 · 3단계 LOD · 인스턴싱 + 토지 입체감(풀·돌·바람)」 Node 단위 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_darkchoco_world_lod_v47.js
//
//  · 실제 Three.js r147(tools/darkchoco-v4/vendor/three.min.js)을 주입해 InstancedMesh·Matrix4·Camera 를 실물로 검증.
//  · 청크 월드: 로드/유지(히스테리시스)/언로드 경계 · activeRadius/unloadRadius · 대각 이동 · 텔레포트 · bounds
//               같은 청크 no-op · 비유한 좌표 무시(fail-closed) · 콜백 예외 격리 · reset/dispose 멱등
//  · LOD 순수 함수: LOD0/1/2 경계 · 히스테리시스(양방향) · 컬링 경계 · 경계 흔들림 무깜박 · 잘못된 입력 fail-closed
//  · 프러스텀: r147 THREE.Frustum 과 평면·구 판정 완전 일치(무작위 300구) · 퇴화 행렬 안전
//  · 인스턴싱 풀: 1,000개 인스턴스 상한·초과 거부(fail-closed) · 3개 InstancedMesh(LOD0/1/2 = 3드로우콜)
//                 거리 LOD 전환/히스테리시스 · 프러스텀/거리/비활성 청크 컬링 카운트 · zero-allocation(같은 stats/배열 참조)
//                 행렬·바운딩 스피어 계산 · clear · dispose 멱등/자원 소유권 · dispose 뒤 no-op · 잘못된 THREE/지오메트리 fail-closed
//  · 토지 입체감 레이어(추가 지시 "풀·돌·바람·흙"): 풀포기 3장 교차 블레이드 지오메트리 · 절차 알파컷아웃 DataTexture
//       onBeforeCompile 바람 sway 주입(r147 ShaderLib 청크 실물 대조: uTime/uWindSpeed/instanceMatrix/worldXZ)
//       이끼 바위 정점색·aRoughVar 러프니스 변조 주입 · 바람 먼지 Points 드리프트(wrap·할당 0) · 1콜씩 3콜 · dispose 멱등
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import {
  MODULE_ID, MODULE_VERSION, CHUNK_DEFAULTS, LOD_DEFAULTS,
  normalizeChunkOptions, chunkCoordOf, chunkKeyOf, chunkKeyNumOf, chunkRing,
  normalizeLodOptions, selectLodLevel, extractFrustumPlanes, sphereInFrustumPlanes,
  createChunkWorld, createInstancedLodPool,
  FOLIAGE_DEFAULTS, FOLIAGE_SHADER_KEYS,
  makeGrassBladeTexture, makeDustSpriteTexture, makeGrassTuftGeometry, makeMossyRockGeometry,
  createWindDustParticles, createFoliageAndRockLayer,
} from '../src/dungeon/darkchoco_world_lod_v47.js';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name); }
}
const near = (a, b, eps = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;

function makeCamera(fov, aspect, nearV, farV, x, y, z) {
  const cam = new THREE.PerspectiveCamera(fov, aspect, nearV, farV);
  cam.position.set(x, y, z);
  cam.updateMatrixWorld();
  cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
  return cam;
}
function refreshCamera(cam) {
  cam.updateMatrixWorld();
  cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
  return cam;
}
function countDispose(target) {
  const counter = { n: 0 };
  target.addEventListener('dispose', () => { counter.n += 1; });
  return counter;
}

/* ════════════════ A. 정적 규율 ════════════════ */
const SOURCE = readFileSync(new URL('../src/dungeon/darkchoco_world_lod_v47.js', import.meta.url), 'utf8');
check('소스: Math.random 없음', !SOURCE.includes('Math.random('));
check('소스: Date.now/performance.now 없음', !SOURCE.includes('Date.now') && !SOURCE.includes('performance.now'));
check('소스: window./document. 직접 접근 없음', !SOURCE.includes('window.') && !SOURCE.includes('document.'));
check('소스: import 문 0개(완전 독립)', !/^\s*import\s/m.test(SOURCE) && !/\brequire\s*\(/.test(SOURCE));
check('소스: BatchedMesh 사용 없음(r147 호환)', !SOURCE.includes('BatchedMesh'));
check('소스: r151+ 전용 InstancedMesh.computeBoundingSphere 없음', !/InstancedMesh[^\n]*computeBoundingSphere/.test(SOURCE));
check('소스: eval/Function 생성자 없음', !/\beval\s*\(/.test(SOURCE) && !/new\s+Function\s*\(/.test(SOURCE));
check('MODULE_ID', MODULE_ID === 'darkchoco_world_lod_v47');
check('MODULE_VERSION', MODULE_VERSION === '47.0.0');
check('상수 동결', Object.isFrozen(CHUNK_DEFAULTS) && Object.isFrozen(LOD_DEFAULTS) && Object.isFrozen(LOD_DEFAULTS.lodDistances));
check('CHUNK 기본값 24/2/3', CHUNK_DEFAULTS.chunkSize === 24 && CHUNK_DEFAULTS.activeRadius === 2 && CHUNK_DEFAULTS.unloadRadius === 3);
check('LOD 기본값 [24,60]/140/0.1/2048', LOD_DEFAULTS.lodDistances[0] === 24 && LOD_DEFAULTS.lodDistances[1] === 60
  && LOD_DEFAULTS.cullDistance === 140 && LOD_DEFAULTS.hysteresis === 0.1 && LOD_DEFAULTS.maxInstances === 2048);
check('THREE r147 로드', THREE.REVISION === '147');
check('내보낸 함수 존재', typeof createChunkWorld === 'function' && typeof createInstancedLodPool === 'function'
  && typeof selectLodLevel === 'function' && typeof normalizeChunkOptions === 'function'
  && typeof normalizeLodOptions === 'function' && typeof extractFrustumPlanes === 'function'
  && typeof sphereInFrustumPlanes === 'function' && typeof chunkKeyNumOf === 'function'
  && typeof createFoliageAndRockLayer === 'function' && typeof createWindDustParticles === 'function'
  && typeof makeGrassBladeTexture === 'function' && typeof makeMossyRockGeometry === 'function');
check('FOLIAGE_DEFAULTS/KEYS 동결', Object.isFrozen(FOLIAGE_DEFAULTS) && Object.isFrozen(FOLIAGE_SHADER_KEYS)
  && FOLIAGE_DEFAULTS.grassAlphaTest > 0 && FOLIAGE_DEFAULTS.windSpeed > 0 && FOLIAGE_DEFAULTS.windAmp > 0);

/* ════════════════ B. 순수 유틸 ════════════════ */
check('chunkCoordOf 양수/경계', chunkCoordOf(0, 24) === 0 && chunkCoordOf(23.99, 24) === 0 && chunkCoordOf(24, 24) === 1);
check('chunkCoordOf 음수', chunkCoordOf(-0.01, 24) === -1 && chunkCoordOf(-24, 24) === -1 && chunkCoordOf(-24.01, 24) === -2);
check('chunkCoordOf 잘못된 입력 → NaN', Number.isNaN(chunkCoordOf(NaN, 24)) && Number.isNaN(chunkCoordOf(1, 0))
  && Number.isNaN(chunkCoordOf(1, -24)) && Number.isNaN(chunkCoordOf(Infinity, 24)));

check('chunkKeyOf', chunkKeyOf(0, 0) === '0,0' && chunkKeyOf(-1, 2) === '-1,2' && chunkKeyOf(3, -4) === '3,-4');
check('chunkKeyOf 비유한 → 빈 문자열', chunkKeyOf(NaN, 0) === '' && chunkKeyOf(0, Infinity) === '');
check('chunkKeyNumOf 공식', chunkKeyNumOf(0, 0) === 32768 * 65536 + 32768 && chunkKeyNumOf(-1, 0) === 32767 * 65536 + 32768);
const kn00 = chunkKeyNumOf(0, 0), kn10 = chunkKeyNumOf(-1, 0), kn01 = chunkKeyNumOf(0, -1), kn11 = chunkKeyNumOf(-1, -1);
check('chunkKeyNumOf 음수 좌표 충돌 없음', new Set([kn00, kn10, kn01, kn11]).size === 4);
check('chunkKeyNumOf 한계 밖/비유한 → NaN', Number.isNaN(chunkKeyNumOf(40000, 0)) && Number.isNaN(chunkKeyNumOf(0, -40000))
  && Number.isNaN(chunkKeyNumOf(NaN, 0)) && !Number.isNaN(chunkKeyNumOf(32767, -32768)));

check('chunkRing 체비쇼프', chunkRing(0, 0) === 0 && chunkRing(-2, 1) === 2 && chunkRing(3, -3) === 3 && chunkRing(-1, 0) === 1);
check('chunkRing 비유한 → Infinity', chunkRing(NaN, 0) === Infinity && chunkRing(0, Infinity) === Infinity);

{
  const d = normalizeChunkOptions();
  check('normalizeChunkOptions 기본값', d.chunkSize === 24 && d.activeRadius === 2 && d.unloadRadius === 3 && d.bounds === null);
  check('chunkSize 0/음수/문자열 → 기본 24', normalizeChunkOptions({ chunkSize: 0 }).chunkSize === 24
    && normalizeChunkOptions({ chunkSize: -5 }).chunkSize === 24 && normalizeChunkOptions({ chunkSize: '24' }).chunkSize === 24);
  check('chunkSize 상한 256', normalizeChunkOptions({ chunkSize: 10000 }).chunkSize === 256);
  check('chunkSize 소수 허용', normalizeChunkOptions({ chunkSize: 12.5 }).chunkSize === 12.5);
  check('activeRadius 음수 → 기본 2 · 소수 내림 · 상한 8', normalizeChunkOptions({ activeRadius: -1 }).activeRadius === 2
    && normalizeChunkOptions({ activeRadius: 2.9 }).activeRadius === 2 && normalizeChunkOptions({ activeRadius: 100 }).activeRadius === 8);
  check('activeRadius 0 허용', normalizeChunkOptions({ activeRadius: 0, unloadRadius: 0 }).activeRadius === 0);
  check('unloadRadius < activeRadius → 끌어올림', normalizeChunkOptions({ activeRadius: 2, unloadRadius: 1 }).unloadRadius === 2);
  check('unloadRadius 상한 12', normalizeChunkOptions({ unloadRadius: 99 }).unloadRadius === 12);
  check('activeRadius 8 + unload 기본 → 8 이상', normalizeChunkOptions({ activeRadius: 8 }).unloadRadius === 8);
  const b = normalizeChunkOptions({ bounds: { minCx: 0.9, maxCx: 4.2, minCz: -1, maxCz: 3 } }).bounds;
  check('bounds 정규화', b && b.minCx === 0 && b.maxCx === 4 && b.minCz === -1 && b.maxCz === 3);
  check('bounds 잘못된 값 → null', normalizeChunkOptions({ bounds: { minCx: 5, maxCx: 1, minCz: 0, maxCz: 2 } }).bounds === null
    && normalizeChunkOptions({ bounds: { minCx: 0, maxCx: NaN, minCz: 0, maxCz: 2 } }).bounds === null);
}

{
  const d = normalizeLodOptions();
  check('normalizeLodOptions 기본값', d.maxInstances === 2048 && d.lodDistances[0] === 24 && d.lodDistances[1] === 60
    && d.cullDistance === 140 && d.hysteresis === 0.1);
  check('maxInstances 0/음수 → 기본 2048', normalizeLodOptions({ maxInstances: 0 }).maxInstances === 2048
    && normalizeLodOptions({ maxInstances: -5 }).maxInstances === 2048);
  check('maxInstances 소수 내림 · 상한 8192', normalizeLodOptions({ maxInstances: 100.9 }).maxInstances === 100
    && normalizeLodOptions({ maxInstances: 999999 }).maxInstances === 8192);
  check('maxInstances 1000 유지', normalizeLodOptions({ maxInstances: 1000 }).maxInstances === 1000);
  check('lodDistances 정상', normalizeLodOptions({ lodDistances: [10, 30], cullDistance: 80 }).lodDistances[0] === 10
    && normalizeLodOptions({ lodDistances: [10, 30], cullDistance: 80 }).cullDistance === 80);
  check('lodDistances 역전/0/비유한 → 기본', normalizeLodOptions({ lodDistances: [20, 10] }).lodDistances[0] === 24
    && normalizeLodOptions({ lodDistances: [0, 10] }).lodDistances[0] === 24
    && normalizeLodOptions({ lodDistances: [10, NaN] }).lodDistances[1] === 60
    && normalizeLodOptions({ lodDistances: 'x' }).lodDistances[0] === 24);
  check('cullDistance ≤ t1 → 보정', normalizeLodOptions({ cullDistance: 50 }).cullDistance === 140
    && normalizeLodOptions({ lodDistances: [10, 200], cullDistance: 100 }).cullDistance === 300
    && normalizeLodOptions({ lodDistances: [10, 200] }).cullDistance === 300);
  check('hysteresis 클램프 0..0.45', normalizeLodOptions({ hysteresis: -1 }).hysteresis === 0
    && normalizeLodOptions({ hysteresis: 0.9 }).hysteresis === 0.45 && normalizeLodOptions({ hysteresis: 0.2 }).hysteresis === 0.2);
  check('normalizeLodOptions(null) 안전', normalizeLodOptions(null).maxInstances === 2048);
}

/* ════════════════ C. selectLodLevel 순수 함수 ════════════════ */
{
  const T = [24, 60], CULL = 140;
  // 히스테리시스 0 — 신규 진입
  check('LOD h=0 신규: 0→0 · 23.99→0 · 24→0', selectLodLevel(0, T, CULL, -1, 0) === 0
    && selectLodLevel(23.99, T, CULL, -1, 0) === 0 && selectLodLevel(24, T, CULL, -1, 0) === 0);
  check('LOD h=0 신규: 24.01→1 · 60→1 · 60.01→2', selectLodLevel(24.01, T, CULL, -1, 0) === 1
    && selectLodLevel(60, T, CULL, -1, 0) === 1 && selectLodLevel(60.01, T, CULL, -1, 0) === 2);
  check('LOD h=0 신규: 140→2 · 140.01→컬링', selectLodLevel(140, T, CULL, -1, 0) === 2 && selectLodLevel(140.01, T, CULL, -1, 0) === -1);

  // 히스테리시스 0.1 — 경계 24: 아래 21.6 / 위 26.4 · 경계 60: 아래 54 / 위 66 · 컬링 140: 아래 126 / 위 154
  check('h=0.1: 신규 진입 범위', selectLodLevel(23.99, T, CULL, -1, 0.1) === 0 && selectLodLevel(24.01, T, CULL, -1, 0.1) === 1
    && selectLodLevel(60.01, T, CULL, -1, 0.1) === 2 && selectLodLevel(126, T, CULL, -1, 0.1) === 2
    && selectLodLevel(126.01, T, CULL, -1, 0.1) === -1);
  check('h=0.1: LOD0 유지 ≤ 26.4 · 초과 시 LOD1', selectLodLevel(24.5, T, CULL, 0, 0.1) === 0
    && selectLodLevel(26.4, T, CULL, 0, 0.1) === 0 && selectLodLevel(26.41, T, CULL, 0, 0.1) === 1);
  check('h=0.1: LOD0 → LOD2 직행(갑자기 멀어짐)', selectLodLevel(66.1, T, CULL, 0, 0.1) === 2);
  check('h=0.1: LOD1 유지 ≤ 21.6 까지 LOD1 유지(아래쪽) · 21.6 미만 복귀', selectLodLevel(21.7, T, CULL, 1, 0.1) === 1
    && selectLodLevel(21.6, T, CULL, 1, 0.1) === 0 && selectLodLevel(21.5, T, CULL, 1, 0.1) === 0);
  check('h=0.1: LOD1 유지 ≤ 66 · 초과 시 LOD2', selectLodLevel(65, T, CULL, 1, 0.1) === 1
    && selectLodLevel(66, T, CULL, 1, 0.1) === 1 && selectLodLevel(66.01, T, CULL, 1, 0.1) === 2);
  check('h=0.1: LOD2 → LOD1 복귀 ≤ 54 · 유지', selectLodLevel(54, T, CULL, 2, 0.1) === 1
    && selectLodLevel(54.01, T, CULL, 2, 0.1) === 2);
  check('h=0.1: LOD2 → LOD0 직행(21.6 이하)', selectLodLevel(21.6, T, CULL, 2, 0.1) === 0 && selectLodLevel(21.7, T, CULL, 2, 0.1) === 1);
  check('h=0.1: 보이던 것은 154까지 유지 · 154.01 컬링', selectLodLevel(140, T, CULL, 2, 0.1) === 2
    && selectLodLevel(154, T, CULL, 2, 0.1) === 2 && selectLodLevel(154.01, T, CULL, 2, 0.1) === -1
    && selectLodLevel(154, T, CULL, 0, 0.1) === 2);
  check('h=0.1: 컬링된 뒤 126.01 은 신규 진입 불가 · 126 은 가능', selectLodLevel(130, T, CULL, -1, 0.1) === -1
    && selectLodLevel(126, T, CULL, -1, 0.1) === 2);
  check('h=0.1: 잘못된 prevLevel → 신규 취급', selectLodLevel(120, T, CULL, 9, 0.1) === 2 && selectLodLevel(130, T, CULL, 9, 0.1) === -1
    && selectLodLevel(24.01, T, CULL, -5, 0.1) === 1);

  // 경계 흔들림 무깜박(히스테리시스 효과)
  {
    let prev = -1, flips = 0;
    for (let i = 0; i < 400; i += 1) {
      const d = (i % 2 === 0) ? 24 * 0.95 : 24 * 1.05; // 22.8 ↔ 25.2 (±5%)
      const lv = selectLodLevel(d, T, CULL, prev, 0.1);
      if (prev >= 0 && lv !== prev) flips += 1;
      prev = lv;
    }
    check('h=0.1 경계 ±5% 흔들림 → 레벨 전환 0', flips === 0 && prev === 0);
    let prev0 = -1, flips0 = 0;
    for (let i = 0; i < 400; i += 1) {
      const d = (i % 2 === 0) ? 24 * 0.95 : 24 * 1.05;
      const lv = selectLodLevel(d, T, CULL, prev0, 0);
      if (prev0 >= 0 && lv !== prev0) flips0 += 1;
      prev0 = lv;
    }
    check('h=0 경계 ±5% 흔들림 → 매번 전환(대조군)', flips0 > 350);
    let prevC = -1, flipsC = 0;
    for (let i = 0; i < 400; i += 1) {
      const d = i === 0 ? 120 : ((i % 2 === 0) ? 135 : 145); // 먼저 보이게 한 뒤 컬링 경계 140 ±5%
      const lv = selectLodLevel(d, T, CULL, prevC, 0.1);
      if (i > 0 && (lv === -1) !== (prevC === -1)) flipsC += 1;
      prevC = lv;
    }
    check('h=0.1 컬링 경계 흔들림 → 등장/컬링 전환 0', flipsC === 0 && prevC === 2);
  }

  check('selectLodLevel 잘못된 dist → -1', selectLodLevel(NaN, T, CULL, -1, 0.1) === -1
    && selectLodLevel(Infinity, T, CULL, -1, 0.1) === -1 && selectLodLevel(-1, T, CULL, -1, 0.1) === -1
    && selectLodLevel(undefined, T, CULL, -1, 0.1) === -1);
  check('selectLodLevel 잘못된 경계 → -1', selectLodLevel(10, null, CULL) === -1 && selectLodLevel(10, [0, 60], CULL) === -1
    && selectLodLevel(10, [30, 20], CULL) === -1 && selectLodLevel(10, [10, NaN], CULL) === -1
    && selectLodLevel(10, T, 50) === -1 && selectLodLevel(10, T, NaN) === -1);
  check('hysteresis 범위 밖 클램프(0.45)', selectLodLevel(24 * 1.5, T, CULL, 0, 0.99) === 1
    && selectLodLevel(24 * 1.4, T, CULL, 0, 0.99) === 0);
}

/* ════════════════ D. 프러스텀 평면 + r147 THREE.Frustum 대조 ════════════════ */
{
  const cam = new THREE.PerspectiveCamera(55, 16 / 9, 0.5, 300);
  cam.position.set(10, 8, 30);
  cam.lookAt(15, 2, 0);
  refreshCamera(cam);
  const m = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  const planes = new Float32Array(24);
  check('extractFrustumPlanes 성공', extractFrustumPlanes(m.elements, planes) === true);
  const fr = new THREE.Frustum().setFromProjectionMatrix(m);
  let planeMaxDiff = 0;
  for (let i = 0; i < 6; i += 1) {
    const p = fr.planes[i];
    const o = i * 4;
    planeMaxDiff = Math.max(planeMaxDiff, Math.abs(p.normal.x - planes[o]), Math.abs(p.normal.y - planes[o + 1]),
      Math.abs(p.normal.z - planes[o + 2]), Math.abs(p.constant - planes[o + 3]));
  }
  check('r147 Frustum 과 평면 6개 완전 일치', planeMaxDiff < 1e-5);

  // 무작위 300구 대조(결정론 LCG)
  let seed = 123456789 >>> 0;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  let matched = 0, inside = 0, outside = 0, skipped = 0;
  for (let i = 0; i < 300; i += 1) {
    const x = 15 + (rnd() * 2 - 1) * 90, y = 2 + (rnd() * 2 - 1) * 60, z = 10 + (rnd() * 2 - 1) * 110;
    const r = 0.2 + rnd() * 6;
    // 경계선(±1e-4) 근처는 부동소수 차이로 갈릴 수 있어 제외
    let boundary = false;
    for (let p = 0; p < 24; p += 4) {
      const d = planes[p] * x + planes[p + 1] * y + planes[p + 2] * z + planes[p + 3] + r;
      if (Math.abs(d) < 1e-3) boundary = true;
    }
    if (boundary) { skipped += 1; continue; }
    const a = sphereInFrustumPlanes(planes, x, y, z, r);
    const b = fr.intersectsSphere(new THREE.Sphere(new THREE.Vector3(x, y, z), r));
    if (a === b) matched += 1; else console.log('  frustum mismatch', x.toFixed(2), y.toFixed(2), z.toFixed(2), r.toFixed(2), a, b);
    if (a) inside += 1; else outside += 1;
  }
  check('무작위 300구 판정 일치(경계 제외)', matched + skipped === 300 && matched >= 250);
  check('대조군 안/밖 모두 존재', inside > 20 && outside > 20);

  // 직교 카메라도 대조
  const ocam = new THREE.OrthographicCamera(-30, 30, 20, -20, 1, 200);
  ocam.position.set(0, 5, 40); ocam.lookAt(0, 0, 0); refreshCamera(ocam);
  const om = new THREE.Matrix4().multiplyMatrices(ocam.projectionMatrix, ocam.matrixWorldInverse);
  const oplanes = new Float32Array(24);
  extractFrustumPlanes(om.elements, oplanes);
  const ofr = new THREE.Frustum().setFromProjectionMatrix(om);
  let oMismatch = 0;
  for (let i = 0; i < 120; i += 1) {
    const x = (rnd() * 2 - 1) * 40, y = (rnd() * 2 - 1) * 30, z = 25 + (rnd() * 2 - 1) * 50;
    const r = 0.5 + rnd() * 4;
    const a = sphereInFrustumPlanes(oplanes, x, y, z, r);
    const b = ofr.intersectsSphere(new THREE.Sphere(new THREE.Vector3(x, y, z), r));
    if (a !== b) oMismatch += 1;
  }
  check('직교 카메라 120구 일치', oMismatch === 0);

  check('extractFrustumPlanes 잘못된 입력 → false', extractFrustumPlanes(null, planes) === false
    && extractFrustumPlanes([], planes) === false && extractFrustumPlanes(m.elements, null) === false
    && extractFrustumPlanes(m.elements, new Float32Array(10)) === false);
  const zeroArr = new Array(16).fill(0);
  const zplanes = new Float32Array(24);
  check('영행렬 → 퇴화 평면(항상 통과 안전)', extractFrustumPlanes(zeroArr, zplanes) === true
    && sphereInFrustumPlanes(zplanes, 1e6, -1e6, 500, 0) === true);
  check('sphereInFrustumPlanes 잘못된 입력 → false(fail-closed)', sphereInFrustumPlanes(null, 0, 0, 0, 1) === false
    && sphereInFrustumPlanes(new Float32Array(10), 0, 0, 0, 1) === false
    && sphereInFrustumPlanes(planes, NaN, 0, 0, 1) === false);
  check('반지름 0/음수 안전', sphereInFrustumPlanes(planes, 0, 0, 0, -5) === false || sphereInFrustumPlanes(planes, 0, 0, 0, -5) === true);
}

/* ════════════════ E. createChunkWorld ════════════════ */
{
  const loads = [], unloads = [];
  const w = createChunkWorld({ chunkSize: 24, activeRadius: 2, unloadRadius: 3, onLoad: (r) => loads.push(r), onUnload: (r) => unloads.push(r) });
  check('월드 기본 속성', w.chunkSize === 24 && w.activeRadius === 2 && w.unloadRadius === 3 && w.disposed === false && w.activeCount === 0);
  check('초기 update 전 playerChunk null', w.playerChunk === null && w.playerX === null);

  // (0,0) 청크로 이동 → 5×5 = 25개 로드
  const r1 = w.update(12, 12);
  check('첫 update(12,12) → 25개 로드', r1.changed === true && r1.loadedCount === 25 && r1.unloadedCount === 0 && r1.active === 25
    && r1.playerCx === 0 && r1.playerCz === 0);
  check('onLoad 25회 · onUnload 0회', loads.length === 25 && unloads.length === 0);
  check('활성 키 집합 정확', w.isActive(-2, -2) && w.isActive(2, 2) && w.isActive(-2, 2) && w.isActive(2, -2)
    && !w.isActive(3, 0) && !w.isActive(0, 3) && w.isActiveAt(12, 12) && !w.isActiveAt(72, 12));
  check('활성 키 Set 25개', w.getActiveKeys().size === 25 && w.getActiveNumericKeys().size === 25
    && w.getActiveKeys().has('0,0') && w.getActiveNumericKeys().has(chunkKeyNumOf(0, 0)));
  check('Set 참조 재사용(할당 0)', w.getActiveKeys() === w.getActiveKeys() && w.getActiveNumericKeys() === w.getActiveNumericKeys());
  const rec = loads.find((r) => r.key === '1,-2');
  check('레코드 형상(key/좌표/경계/중심)', rec && rec.cx === 1 && rec.cz === -2 && rec.minX === 24 && rec.maxX === 48
    && rec.minZ === -48 && rec.maxZ === -24 && rec.centerX === 36 && rec.centerZ === -36 && rec.data === null && rec.numKey === chunkKeyNumOf(1, -2));
  check('레코드 loadIndex 0..24 순서', loads.every((r, i) => r.loadIndex === i));
  check('첫 로드 순서(행 우선)', loads[0].key === '-2,-2' && loads[4].key === '2,-2' && loads[24].key === '2,2');

  // 같은 청크 no-op
  const rNoop = w.update(20, 20);
  check('같은 청크 이동 → changed false · 재사용 객체', rNoop.changed === false && rNoop === w.update(22, 20) && rNoop.loadedCount === 0 && rNoop.active === 25);
  check('no-op 시 콜백 0 · playerX 갱신', loads.length === 25 && unloads.length === 0 && w.playerX === 22 && w.playerZ === 20);

  // 오른쪽으로 한 청크 (1,0) → 새 열 cx=3 5개 로드 · 옛 열 cx=-2 는 ring 3 유지(언로드 0)
  const r2 = w.update(36, 12);
  check('(1,0) 이동 → +5 로드 · 언로드 0(히스테리시스 밴드 유지) → 30 활성', r2.changed && r2.loadedCount === 5 && r2.unloadedCount === 0 && r2.active === 30);
  check('(1,0) 로드 키 = cx=3 열', r2.loaded.join('|') === '3,-2|3,-1|3,0|3,1|3,2');
  check('밴드(-2,0) 여전히 활성 · 콜백 카운트', w.isActive(-2, 0) && loads.length === 30 && unloads.length === 0);

  // (2,0) → cx=4 열 5개 로드 · cx=-2 열 5개 언로드(ring 4 > 3)
  const r3 = w.update(60, 12);
  check('(2,0) 이동 → +5 로드 · -5 언로드 → 30 활성', r3.changed && r3.loadedCount === 5 && r3.unloadedCount === 5 && r3.active === 30);
  check('(2,0) 언로드 키 = cx=-2 열', r3.unloaded.join('|') === '-2,-2|-2,-1|-2,0|-2,1|-2,2' && unloads.length === 5 && unloads[0].cx === -2);
  check('(2,0) 로드 키 = cx=4 열 · (-2,0) 비활성', r3.loaded.join('|') === '4,-2|4,-1|4,0|4,1|4,2' && !w.isActive(-2, 0));

  // 되돌아가기 (1,0) → cx=4 는 ring 3 유지, cx=-2 는 ring 3 이지만 로드 밖(반경 2) → 로드 0·언로드 0
  const r4 = w.update(36, 12);
  check('(1,0) 복귀 → 로드 0 · 언로드 0 · 30 유지(밴드 재로드 없음)', r4.changed && r4.loadedCount === 0 && r4.unloadedCount === 0 && r4.active === 30
    && w.isActive(4, 0) && !w.isActive(-2, 0) && loads.length === 35 && unloads.length === 5);

  // (3,0) → cx=5 열 로드 5, cx=-1 열 ring 4 언로드 5
  const r5 = w.update(84, 12);
  check('(3,0) → +5/-5 → 30 활성', r5.loadedCount === 5 && r5.unloadedCount === 5 && r5.active === 30
    && r5.loaded[0] === '5,-2' && r5.unloaded[0] === '-1,-2');

  // 텔레포트 (600,600) → 청크 (25,25): 이전 30 전부 언로드 + 새 25 로드
  const r6 = w.update(600, 600);
  check('텔레포트 → 30 언로드 + 25 로드', r6.loadedCount === 25 && r6.unloadedCount === 30 && r6.active === 25
    && r6.playerCx === 25 && r6.playerCz === 25 && w.isActive(25, 25) && !w.isActive(3, 0));
  check('getChunkAt / isActiveAt', w.getChunkAt(600, 600).cx === 25 && w.getChunkAt(600, 600).active === true
    && w.getChunkAt(0, 0).active === false && w.getChunkAt(0, 0).record === null && w.getChunkAt(NaN, 0) === null
    && w.isActiveAt(610, 590) && !w.isActiveAt(-5, -5));

  // 잘못된 입력 fail-closed
  const beforeBad = w.getStats();
  check('비유한 좌표 update → ignored(상태 불변)', w.update(NaN, 0).ignored === true && w.update(0, Infinity).ignored === true
    && w.update(undefined, undefined).ignored === true && w.update('a', 'b').ignored === true && w.update(null, null).ignored === true);
  const afterBad = w.getStats();
  check('ignored 카운트 5 · 활성/로드 카운트 불변', afterBad.ignoredUpdates === beforeBad.ignoredUpdates + 5
    && afterBad.active === beforeBad.active && afterBad.loadedTotal === beforeBad.loadedTotal);
  check('객체형 update({x,z})', w.update({ x: 601, z: 600 }).changed === false && w.playerX === 601);
  check('isActive 비정상 입력 → false', w.isActive(NaN, 0) === false && w.isActiveAt(Infinity, 0) === false);

  const st = w.getStats();
  check('getStats 필드', st.chunkSize === 24 && st.activeRadius === 2 && st.unloadRadius === 3 && st.active === 25
    && st.playerCx === 25 && st.playerCz === 25 && st.disposed === false && st.hookErrors === 0 && st.bounds === null);
  check('updates/noop 카운트', st.updates >= 7 && st.noopUpdates >= 2);

  // reset → 전부 언로드 후 재사용 가능
  const unloadsBeforeReset = unloads.length;
  check('reset → 25 언로드', w.reset() === 25 && unloads.length === unloadsBeforeReset + 25 && w.activeCount === 0 && w.playerChunk === null);
  check('reset 뒤 다시 update', w.update(12, 12).loadedCount === 25 && w.activeCount === 25);

  // dispose 멱등
  const unloadsBeforeDispose = unloads.length;
  check('dispose 첫 호출 true · 25 언로드', w.dispose() === true && unloads.length === unloadsBeforeDispose + 25 && w.disposed === true);
  check('dispose 두 번째 false(멱등)', w.dispose() === false && unloads.length === unloadsBeforeDispose + 25);
  check('dispose 뒤 update 무시 · 활성 0', w.update(100, 100).ignored === true && w.activeCount === 0 && w.getActiveKeys().size === 0
    && w.getActiveNumericKeys().size === 0 && w.reset() === 0);
}

{
  // 히스테리시스 경계 정밀: activeRadius 1 / unloadRadius 2
  const w = createChunkWorld({ chunkSize: 24, activeRadius: 1, unloadRadius: 2 });
  check('r=1/2 초기 3×3=9', w.update(12, 12).loadedCount === 9 && w.activeCount === 9);
  let r = w.update(36, 12); // (1,0)
  check('r=1/2 한 칸: +3 로드 · 0 언로드 · 밴드(-1,*) 유지', r.loadedCount === 3 && r.unloadedCount === 0 && r.active === 12 && w.isActive(-1, 0));
  r = w.update(60, 12); // (2,0)
  check('r=1/2 두 칸: +3 로드 · -3 언로드(-1,*) · 12 유지', r.loadedCount === 3 && r.unloadedCount === 3 && r.active === 12
    && r.unloaded.join('|') === '-1,-1|-1,0|-1,1' && !w.isActive(-1, 0) && w.isActive(0, 0));

  // 대각 이동 (1,1),(2,2)
  const wd = createChunkWorld({ chunkSize: 24, activeRadius: 1, unloadRadius: 2 });
  wd.update(12, 12);
  r = wd.update(36, 36); // (1,1)
  check('대각 (1,1): +5 로드 · 0 언로드 → 14 활성', r.loadedCount === 5 && r.unloadedCount === 0 && r.active === 14
    && r.loaded.join('|') === '2,0|2,1|0,2|1,2|2,2');
  check('대각 (1,1) 활성 집합 14', wd.activeCount === 14 && wd.isActive(-1, -1) && wd.isActive(2, 2) && wd.isActive(0, 2) && wd.isActive(2, 0));
  r = wd.update(60, 60); // (2,2)
  check('대각 (2,2): +5 로드 · -5 언로드 → 14 활성', r.loadedCount === 5 && r.unloadedCount === 5 && r.active === 14
    && !wd.isActive(-1, -1) && !wd.isActive(1, -1) && wd.isActive(0, 2) && wd.isActive(1, 1) && wd.isActive(3, 3));
}

{
  // unloadRadius === activeRadius → 히스테리시스 없음(즉시 언로드)
  const w = createChunkWorld({ chunkSize: 24, activeRadius: 1, unloadRadius: 1 });
  w.update(12, 12);
  const r = w.update(36, 12);
  check('언로드=로드 반경: +3/-3 즉시 → 9 유지', r.loadedCount === 3 && r.unloadedCount === 3 && r.active === 9 && !w.isActive(-1, 0));

  // activeRadius 0 → 현재 청크 1개만
  const w0 = createChunkWorld({ chunkSize: 24, activeRadius: 0, unloadRadius: 0 });
  check('activeRadius 0 → 1개', w0.update(12, 12).loadedCount === 1 && w0.isActive(0, 0) && w0.activeCount === 1);
  const r0 = w0.update(36, 12);
  check('activeRadius 0 이동 → 1 언로드 + 1 로드', r0.loadedCount === 1 && r0.unloadedCount === 1 && r0.loaded[0] === '1,0' && r0.unloaded[0] === '0,0');

  // bounds — 5×5 유한 던전
  const wb = createChunkWorld({ chunkSize: 24, activeRadius: 2, unloadRadius: 3, bounds: { minCx: 0, maxCx: 4, minCz: 0, maxCz: 4 } });
  check('bounds 모서리 (0,0) → 3×3=9만 로드', wb.update(12, 12).loadedCount === 9 && wb.activeCount === 9
    && wb.isActive(0, 0) && wb.isActive(2, 2) && !wb.isActive(-1, 0) && !wb.isActive(0, -1) && !wb.isActive(3, 0));
  check('bounds 중앙 (2,2) → 25 전부', wb.update(60, 60).active === 25 && wb.getStats().bounds.maxCx === 4);
  const rb = wb.update(108, 108); // (4,4)
  check('bounds (4,4) → ring>3 9개 언로드 · 밴드 7개 유지 → 16', rb.unloadedCount === 9 && rb.loadedCount === 0 && rb.active === 16
    && wb.isActive(1, 1) && wb.isActive(2, 2) && wb.isActive(4, 4) && !wb.isActive(0, 2) && !wb.isActive(2, 0));

  // 콜백 예외 격리 — onLoad 실패는 등록 전 롤백(재시도 가능) · onUnload 예외는 언로드 완료 후 삼킴
  let nLoad = 0;
  const we = createChunkWorld({
    chunkSize: 24, activeRadius: 0, unloadRadius: 0,
    onLoad() { nLoad += 1; throw new Error('load boom'); },
    onUnload() { throw new Error('unload boom'); },
  });
  const re = we.update(12, 12);
  check('onLoad 예외 → 등록 전 롤백 · hookErrors 1', re.loadedCount === 0 && re.failedCount === 1 && we.activeCount === 0 && we.getStats().hookErrors === 1 && we.getStats().lastHookError === 'load boom');
  const re2 = we.update(12, 12);
  check('onLoad 예외 뒤 같은 위치 update → 재시도(2회째) · 활성 0 유지', re2.loadedCount === 0 && re2.failedCount === 1 && nLoad === 2 && we.activeCount === 0 && we.getStats().hookErrors === 2);
  let nUnloadErr = 0;
  const wu = createChunkWorld({
    chunkSize: 24, activeRadius: 0, unloadRadius: 0,
    onLoad() {},
    onUnload() { nUnloadErr += 1; throw new Error('unload boom'); },
  });
  wu.update(12, 12);
  const ru = wu.update(36, 12);
  check('onUnload 예외에도 언로드 완료 · hookErrors 1', ru.unloadedCount === 1 && ru.loadedCount === 1 && wu.activeCount === 1 && nUnloadErr === 1 && wu.getStats().hookErrors === 1);

  // 옵션 없이 생성 + 기본값
  const wd2 = createChunkWorld();
  check('인자 없이 생성 → 기본 24/2/3', wd2.chunkSize === 24 && wd2.activeRadius === 2 && wd2.unloadRadius === 3);
  check('update({x,z}) 초기 호출', wd2.update({ x: 12, z: 12 }).active === 25);
  const wbad = createChunkWorld({ chunkSize: -1, activeRadius: 'x', unloadRadius: null });
  check('잘못된 옵션 → 기본값 보정', wbad.chunkSize === 24 && wbad.activeRadius === 2 && wbad.unloadRadius === 3);
}

/* ════════════════ E2. createChunkWorld — 로드 수명주기 회귀(등록 전 실패 · 같은 위치 재시도 · 로드 중 dispose/reset · 늦은 응답) ════════════════ */
{
  // 회귀① 등록 전 실패 — onLoad 9건 전부 실패해도 loadedCount/activeCount 0, 표식·집합에 남지 않고 재시도 가능
  let attempts = 0;
  const failWorld = createChunkWorld({
    chunkSize: 24, activeRadius: 1, unloadRadius: 2,
    onLoad() { attempts += 1; throw new Error('chunk load failed'); },
  });
  const rf = failWorld.update(12, 12);
  check('회귀① onLoad 9건 실패 → 등록 전 롤백(loadedCount 0 · activeCount 0 · failedCount 9)',
    rf.loadedCount === 0 && rf.failedCount === 9 && rf.failed.length === 9 && rf.active === 0
    && failWorld.activeCount === 0 && failWorld.pendingCount === 0 && !failWorld.isActive(0, 0)
    && failWorld.getActiveKeys().size === 0 && failWorld.getActiveNumericKeys().size === 0
    && failWorld.getStats().loadedTotal === 0 && failWorld.getChunkAt(12, 12).active === false);
  check('회귀① 실패 카운터(hookErrors 9 · failedLoads 9 · retryNeeded true)',
    attempts === 9 && failWorld.getStats().hookErrors === 9 && failWorld.getStats().failedLoads === 9
    && failWorld.getStats().lastHookError === 'chunk load failed' && failWorld.getStats().retryNeeded === true);
}
{
  // 회귀② 같은 위치 재시도 — 실패한 뒤 같은 청크 위치 update 에서 다시 요청, 성공하면 등록
  let fail = true;
  const retryWorld = createChunkWorld({
    chunkSize: 24, activeRadius: 1, unloadRadius: 2,
    onLoad() { if (fail) throw new Error('load boom'); },
  });
  const a = retryWorld.update(12, 12);
  const b = retryWorld.update(12, 12);          // 같은 위치 · 아직 실패 중 → 재시도
  check('회귀② 실패 뒤 같은 위치 update → 재요청(성공 전까지 loaded 0 · active 0)',
    a.loadedCount === 0 && a.failedCount === 9 && a.changed === true
    && b.loadedCount === 0 && b.failedCount === 9 && b.ignored === false && b.changed === true
    && retryWorld.activeCount === 0 && retryWorld.getStats().hookErrors === 18);
  fail = false;
  const c = retryWorld.update(12, 12);          // 같은 위치 · 이번엔 성공
  const d = retryWorld.update(12, 12);          // 이제 no-op
  check('회귀② 같은 위치 재시도 성공 → 9개 등록 · 이후 같은 위치는 no-op',
    c.loadedCount === 9 && c.failedCount === 0 && c.active === 9 && c.changed === true
    && retryWorld.activeCount === 9 && retryWorld.isActive(0, 0) && retryWorld.getStats().loadedTotal === 9
    && d.changed === false && d === retryWorld.update(12, 12) && d.active === 9 && retryWorld.getStats().retryNeeded === false);
}
{
  // 회귀③ 로드 중 dispose — 첫 onLoad 안 dispose() → 남은 8건 로드 루프 중단 · activeCount 0 유지
  let loadCalls = 0, unloadCalls = 0;
  const w = createChunkWorld({
    chunkSize: 24, activeRadius: 1, unloadRadius: 2,
    onLoad() { loadCalls += 1; if (loadCalls === 1) w.dispose(); },
    onUnload() { unloadCalls += 1; },
  });
  const r = w.update(12, 12);
  check('회귀③ 첫 onLoad 안 dispose() → 루프 즉시 중단(onLoad 1회) · 등록 0 · disposed',
    loadCalls === 1 && r.loadedCount === 0 && r.active === 0 && w.disposed === true
    && w.activeCount === 0 && w.getActiveKeys().size === 0 && w.pendingCount === 0
    && unloadCalls === 0 && w.getStats().invalidatedLoads === 1 && w.getStats().loadedTotal === 0);
  check('회귀③ dispose 뒤 같은 위치 update → ignored(부활 없음)',
    w.update(12, 12).ignored === true && loadCalls === 1 && w.activeCount === 0);
}
{
  // 회귀③-b 중간 onLoad 안 dispose() — 앞서 등록된 2개는 onUnload 후 중단
  let calls = 0, unloadCalls = 0;
  const w2 = createChunkWorld({
    chunkSize: 24, activeRadius: 1, unloadRadius: 2,
    onLoad() { calls += 1; if (calls === 3) w2.dispose(); },
    onUnload() { unloadCalls += 1; },
  });
  const r2 = w2.update(12, 12);
  check('회귀③ 3번째 onLoad 안 dispose() → 앞 2개 onUnload · 이후 중단(총 3회) · activeCount 0',
    calls === 3 && r2.loadedCount === 2 && w2.disposed === true && w2.activeCount === 0
    && unloadCalls === 2 && w2.getStats().loadedTotal === 2 && w2.getStats().invalidatedLoads === 1);
}
{
  // 회귀③-c 로드 중 reset() — 루프 중단 · 활성 0 · playerChunk null, 다음 update 는 새 세대로 정상 로드
  let loadCalls = 0;
  const w3 = createChunkWorld({
    chunkSize: 24, activeRadius: 1, unloadRadius: 2,
    onLoad() { loadCalls += 1; if (loadCalls === 1) w3.reset(); },
  });
  const r3 = w3.update(12, 12);
  check('회귀③ 첫 onLoad 안 reset() → 루프 즉시 중단(onLoad 1회) · 활성 0 · playerChunk null',
    loadCalls === 1 && r3.loadedCount === 0 && w3.activeCount === 0 && w3.pendingCount === 0
    && w3.playerChunk === null && w3.disposed === false && w3.getStats().invalidatedLoads === 1);
  const r3b = w3.update(12, 12);
  check('reset 뒤 같은 위치 update → 새 세대로 정상 로드(9개)',
    loadCalls === 10 && r3b.loadedCount === 9 && w3.activeCount === 9 && w3.isActive(0, 0));
}
{
  // 비동기 로더(thenable) — 요청(pending)/준비 완료(active) 분리 · 늦은 응답은 세대 토큰으로 무효화
  let resolveFn = null;
  const wa = createChunkWorld({
    chunkSize: 24, activeRadius: 0, unloadRadius: 0,
    onLoad() { return { then(onOk) { resolveFn = onOk; } }; },
  });
  const ra = wa.update(12, 12);
  check('비동기 onLoad → requested/pending 분리(active 0 · requestedCount 1)',
    ra.requestedCount === 1 && ra.loadedCount === 0 && ra.pendingCount === 1
    && wa.pendingCount === 1 && wa.activeCount === 0 && wa.isActive(0, 0) === false
    && wa.getStats().asyncLoads === 1 && wa.getChunkAt(12, 12).pending === true);
  wa.reset();
  resolveFn();                                // reset 이전 로드의 늦은 응답 → 무효
  check('reset 이전 로드의 늦은 응답 → 무효(활성 0 · invalidatedLoads 증가)',
    wa.activeCount === 0 && wa.isActive(0, 0) === false && wa.getStats().invalidatedLoads === 2);
  const ra2 = wa.update(12, 12);              // 새 세대 로드 요청
  resolveFn();                                // 현재 세대 응답 → 준비 완료 승격
  check('새 세대 비동기 응답 → 준비 완료 승격(activeCount 1 · loadedTotal 1)',
    ra2.requestedCount === 1 && wa.activeCount === 1 && wa.isActive(0, 0) === true
    && wa.pendingCount === 0 && wa.getActiveKeys().has('0,0') && wa.getStats().loadedTotal === 1);
}

/* ════════════════ E3. createChunkWorld — 수명주기 경계 2차 회귀(onUnload 재진입 · 동기 reject thenable) ════════════════ */
{
  // ① onUnload 에서 dispose() 재호출 — disposed 선잠금 + 콜백 전 레코드 제거로 한 청크가 두 번 언로드되지 않는다
  let unloadCalls = 0, reentrantReturn = 'unset';
  const w = createChunkWorld({
    chunkSize: 24, activeRadius: 1, unloadRadius: 2,
    onUnload() { unloadCalls += 1; if (unloadCalls === 1) reentrantReturn = w.dispose(); },
  });
  w.update(12, 12);
  const d1 = w.dispose();
  check('2차① onUnload 재진입 dispose → 즉시 false · 9개 각 1회만 언로드', d1 === true && reentrantReturn === false
    && unloadCalls === 9 && w.disposed === true && w.activeCount === 0 && w.getStats().unloadedTotal === 9);
}
{
  // ①-b onUnload 에서 reset() 재호출 — 레코드 선제거로 중복 언로드 0
  let unloadCalls = 0;
  const w = createChunkWorld({
    chunkSize: 24, activeRadius: 1, unloadRadius: 2,
    onUnload() { unloadCalls += 1; if (unloadCalls === 1) w.reset(); },
  });
  w.update(12, 12);
  const n = w.reset();
  check('2차① onUnload 재진입 reset → 9개 각 1회만 언로드 · 활성 0', unloadCalls === 9 && n === 1
    && w.activeCount === 0 && w.playerChunk === null && w.getStats().unloadedTotal === 9);
}
{
  // ② 동기 reject thenable — settleAsync 가 세운 retryNeeded 를 update 끝에서 덮어쓰지 않고 같은 위치에서 재시도
  let calls = 0, rejectMode = true;
  const w = createChunkWorld({
    chunkSize: 24, activeRadius: 1, unloadRadius: 2,
    onLoad() {
      calls += 1;
      if (rejectMode) return { then(ok, fail) { fail(new Error('sync reject')); } };
      return undefined;
    },
  });
  const r1 = w.update(12, 12);
  check('2차② 동기 reject thenable 9건 → active 0 · hookErrors 9 · retryNeeded true',
    r1.requestedCount === 9 && r1.loadedCount === 0 && w.activeCount === 0 && w.pendingCount === 0
    && calls === 9 && w.getStats().hookErrors === 9 && w.getStats().failedLoads === 9 && w.getStats().retryNeeded === true);
  rejectMode = false;
  const r2 = w.update(12, 12);
  const r3 = w.update(12, 12);
  check('2차② 같은 위치 update 재시도 성공 → 9개 등록 · 이후 no-op',
    r2.loadedCount === 9 && r2.failedCount === 0 && r2.changed === true && w.activeCount === 9 && w.isActive(0, 0)
    && w.getStats().retryNeeded === false && calls === 18 && r3.changed === false && r3 === w.update(12, 12));
}

/* ════════════════ F. createInstancedLodPool — 생성/옵션/fail-closed ════════════════ */
const GEO0 = new THREE.BoxGeometry(1, 2, 1);
const GEO1 = new THREE.BoxGeometry(1, 2, 1);
const GEO2 = new THREE.BoxGeometry(1, 2, 1);
const MAT = new THREE.MeshStandardMaterial({ color: 0x778899 });
const BS_R = Math.sqrt(1.5); // BoxGeometry(1,2,1) 반지름 = sqrt(0.5²+1²+0.5²)

check('THREE null/누락 → null(fail-closed)', createInstancedLodPool(null, { lod0Geo: GEO0, lod1Geo: GEO1, lod2Geo: GEO2, material: MAT }) === null
  && createInstancedLodPool(undefined, { lod0Geo: GEO0, lod1Geo: GEO1, lod2Geo: GEO2, material: MAT }) === null
  && createInstancedLodPool({}, { lod0Geo: GEO0, lod1Geo: GEO1, lod2Geo: GEO2, material: MAT }) === null);
check('지오메트리/재질 누락 → null', createInstancedLodPool(THREE, { lod0Geo: GEO0, lod1Geo: GEO1, material: MAT }) === null
  && createInstancedLodPool(THREE, { lod0Geo: GEO0, lod1Geo: GEO1, lod2Geo: GEO2 }) === null
  && createInstancedLodPool(THREE, { lod0Geo: {}, lod1Geo: GEO1, lod2Geo: GEO2, material: MAT }) === null
  && createInstancedLodPool(THREE, null) === null);
check('InstancedMesh 생성 실패 → null(예외 없음)', (() => {
  try {
    const broken = createInstancedLodPool({ InstancedMesh: function () { throw new Error('boom'); }, Matrix4: function () {}, Group: function () { this.add = function () {}; } },
      { lod0Geo: GEO0, lod1Geo: GEO1, lod2Geo: GEO2, material: MAT });
    const broken2 = createInstancedLodPool({ InstancedMesh: function () { return {}; }, Matrix4: function () {}, Group: function () { this.add = function () {}; this.remove = function () {}; } },
      { lod0Geo: GEO0, lod1Geo: GEO1, lod2Geo: GEO2, material: MAT });
    return broken === null && broken2 === null;
  } catch (e) { return false; }
})());
check('바운딩 스피어 NaN 지오메트리 → null', (() => {
  const badGeo = {
    isBufferGeometry: true, attributes: { position: {} }, boundingSphere: null,
    computeBoundingSphere() { this.boundingSphere = { center: { x: NaN, y: 0, z: 0 }, radius: 1 }; },
  };
  return createInstancedLodPool(THREE, { lod0Geo: badGeo, lod1Geo: GEO1, lod2Geo: GEO2, material: MAT }) === null;
})());

{
  const pool = createInstancedLodPool(THREE, { lod0Geo: GEO0, lod1Geo: GEO1, lod2Geo: GEO2, material: MAT, maxInstances: 1000 });
  check('풀 생성 · capacity 1000', pool && pool.capacity === 1000 && pool.count === 0 && pool.rejected === 0 && pool.disposed === false);
  check('그룹 → InstancedMesh 3개(드로우콜 3)', pool.group && pool.group.children.length === 3 && pool.meshes.length === 3);
  check('3개 모두 InstancedMesh · 이름 lod0/1/2', pool.meshes.every((m, i) => m.isInstancedMesh === true && m.name === 'lod' + i));
  check('지오메트리/재질 동일 참조', pool.meshes[0].geometry === GEO0 && pool.meshes[1].geometry === GEO1 && pool.meshes[2].geometry === GEO2
    && pool.meshes.every((m) => m.material === MAT));
  check('초기 count 0 · visible false · frustumCulled false · matrixAutoUpdate false', pool.meshes.every((m) => m.count === 0 && m.visible === false
    && m.frustumCulled === false && m.matrixAutoUpdate === false));
  check('instanceMatrix 용량 1000개 · DynamicDrawUsage', pool.meshes.every((m) => m.instanceMatrix.count === 1000
    && m.instanceMatrix.array.length === 1000 * 16 && m.instanceMatrix.usage === THREE.DynamicDrawUsage));
  check('기본 LOD 설정', pool.lodDistances[0] === 24 && pool.lodDistances[1] === 60 && pool.cullDistance === 140 && pool.hysteresis === 0.1);
  check('옵션 정규화(잘못된 값 → 기본)', (() => {
    const p = createInstancedLodPool(THREE, { lod0Geo: GEO0, lod1Geo: GEO1, lod2Geo: GEO2, material: MAT, maxInstances: 999999, lodDistances: [80, 20], cullDistance: 5, hysteresis: 9 });
    const ok = p && p.capacity === 8192 && p.lodDistances[0] === 24 && p.lodDistances[1] === 60 && p.cullDistance === 140 && p.hysteresis === 0.45;
    p && p.dispose({ disposeGeometries: false, disposeMaterial: false });
    return ok;
  })());

  // ── addInstance 검증 / 좌표·스케일·회전
  const i0 = pool.addInstance({ x: 0, y: 0, z: 5, rotY: 0, scale: 1 });
  const i1 = pool.addInstance([2, 0, 3]);
  const i2 = pool.addInstance({ x: 3, z: 4, rotationY: Math.PI / 2, sx: 2, sy: 3, sz: 4 });
  check('addInstance 순차 인덱스 0/1/2', i0 === 0 && i1 === 1 && i2 === 2 && pool.count === 3);
  check('잘못된 인스턴스 입력 전부 거부(-1)', pool.addInstance(null) === -1 && pool.addInstance('x') === -1
    && pool.addInstance({ x: NaN, z: 0 }) === -1 && pool.addInstance({ x: 0, z: Infinity }) === -1
    && pool.addInstance({ x: 0, z: 0, y: NaN }) === -1 && pool.addInstance({ x: 0, z: 0, scale: 0 }) === -1
    && pool.addInstance({ x: 0, z: 0, scale: -2 }) === -1 && pool.addInstance({ x: 0, z: 0, sx: Infinity }) === -1
    && pool.addInstance({ x: 0, z: 0, rotY: NaN }) === -1 && pool.addInstance([0, 0, 0, 0, -1]) === -1);
  check('거부 카운트 10 · count 유지', pool.rejected === 10 && pool.count === 3);
  const out = {};
  check('getInstanceBounds 범위 밖 → false', pool.getInstanceBounds(-1, out) === false && pool.getInstanceBounds(3, out) === false && pool.getInstanceBounds(0, null) === false);
  check('i2 바운딩 구(회전 무관 중심 3,0,4 · 반지름 √1.25×4)', pool.getInstanceBounds(2, out) && near(out.cx, 3) && near(out.cy, 0)
    && near(out.cz, 4) && near(out.radius, BS_R * 4, 1e-5) && out.x === 3 && out.z === 4);
  check('i0 바운딩 구', pool.getInstanceBounds(0, out) && near(out.cx, 0) && near(out.cz, 5) && near(out.radius, BS_R, 1e-5));

  // 이동한 지오메트리(국소 중심 y=5) → 월드 중심 변환
  const GEOS = GEO0.clone(); GEOS.translate(0, 5, 0); GEOS.computeBoundingSphere();
  const poolS = createInstancedLodPool(THREE, { lod0Geo: GEOS, lod1Geo: GEOS, lod2Geo: GEOS, material: new THREE.MeshBasicMaterial(), maxInstances: 4 });
  poolS.addInstance({ x: 1, y: 0, z: 2, scale: 2 });
  check('국소 중심 이동 지오메트리 → 월드 중심 (1,10,2) · 반지름 ×2', poolS.getInstanceBounds(0, out) && near(out.cx, 1)
    && near(out.cy, 10) && near(out.cz, 2) && near(out.radius, BS_R * 2, 1e-5));
  check('같은 지오메트리 3회 넘겨도 dispose 1회', (() => {
    const c = countDispose(GEOS);
    const p2 = createInstancedLodPool(THREE, { lod0Geo: GEOS, lod1Geo: GEOS, lod2Geo: GEOS, material: new THREE.MeshBasicMaterial(), maxInstances: 2 });
    p2.dispose();
    return c.n === 1;
  })());

  // ── 1,000개 인스턴스 · 3단계 LOD · 3개 메시(3 드로우콜) · 상한 fail-closed
  const g0 = new THREE.BoxGeometry(1, 2, 1), g1 = new THREE.BoxGeometry(1, 2, 1), g2 = new THREE.BoxGeometry(1, 2, 1);
  const matB = new THREE.MeshBasicMaterial();
  const big = createInstancedLodPool(THREE, { lod0Geo: g0, lod1Geo: g1, lod2Geo: g2, material: matB, maxInstances: 1000 });
  // 카메라: 원점에서 -Z 응시, FOV 90 정방 → 원뿔 반각 45°(거리 d 에서 반폭 d)
  const camBig = makeCamera(90, 1, 0.1, 500, 0, 0, 0);
  let addedBig = 0;
  for (let i = 0; i < 350; i += 1) addedBig += big.addInstance({ x: (i % 15) * 0.3 - 2.1, y: 0, z: -10, rotY: (i % 7) * 0.3, scale: 1 }) >= 0 ? 1 : 0;
  for (let i = 0; i < 300; i += 1) addedBig += big.addInstance({ x: (i % 15) * 0.5 - 3.5, y: 0, z: -40, rotY: 0, scale: 1 }) >= 0 ? 1 : 0;
  for (let i = 0; i < 350; i += 1) addedBig += big.addInstance({ x: (i % 15) * 1.5 - 10.5, y: 0, z: -90, rotY: 0, scale: 1 }) >= 0 ? 1 : 0;
  check('1,000개 추가 성공', addedBig === 1000 && big.count === 1000 && big.rejected === 0);
  check('1,001번째 추가 → -1 (상한 fail-closed)', big.addInstance({ x: 0, z: -10 }) === -1 && big.rejected === 1
    && big.count === 1000 && big.capacity === 1000 && big.meshes[0].instanceMatrix.array.length === 16000);
  const s1 = big.update(camBig);
  check('1,000개 → LOD0 350 · LOD1 300 · LOD2 350', s1.lod0 === 350 && s1.lod1 === 300 && s1.lod2 === 350
    && s1.visible === 1000 && s1.total === 1000 && s1.considered === 1000 && s1.drawn === 3 && s1.reason === 'ok' && s1.frustumEnabled === true);
  check('컬링 0 (전부 시야 안)', s1.culledInactive === 0 && s1.culledDistance === 0 && s1.culledFrustum === 0 && s1.culled === 0);
  check('mesh.count = LOD별 개수 · visible true', big.meshes[0].count === 350 && big.meshes[1].count === 300 && big.meshes[2].count === 350
    && big.meshes.every((m) => m.visible === true));
  check('전체 count 합 = 1,000 · 단 3개 InstancedMesh', big.meshes.reduce((a, m) => a + m.count, 0) === 1000 && big.meshes.length === 3 && big.group.children.length === 3);
  // LOD1 첫 인스턴스(40m 그룹 첫 번째: x=-3.5, z=-40) 행렬 검증
  const arr1 = big.meshes[1].instanceMatrix.array;
  check('LOD1 인스턴스 행렬 기록 정확', near(arr1[0], 1) && near(arr1[5], 1) && near(arr1[10], 1) && near(arr1[12], -3.5)
    && near(arr1[13], 0) && near(arr1[14], -40) && near(arr1[15], 1));
  // LOD0 첫 인스턴스(x=-2.1, z=-10, rotY 0, scale 1)
  const arr0 = big.meshes[0].instanceMatrix.array;
  check('LOD0 인스턴스 행렬 기록 정확', near(arr0[0], 1) && near(arr0[12], -2.1) && near(arr0[14], -10));
  // LOD2 첫 인스턴스(x=-10.5, z=-90)
  const arr2 = big.meshes[2].instanceMatrix.array;
  check('LOD2 인스턴스 행렬 기록 정확', near(arr2[0], 1) && near(arr2[12], -10.5) && near(arr2[14], -90));
  check('instanceMatrix.needsUpdate/version 증가 · updateRange 사용 범위', big.meshes[0].instanceMatrix.version >= 1
    && big.meshes[0].instanceMatrix.updateRange.offset === 0 && big.meshes[0].instanceMatrix.updateRange.count === 350 * 16);

  // zero-allocation — 같은 stats 객체·같은 배열 참조
  const s2 = big.update(camBig);
  const arr0Ref = big.meshes[0].instanceMatrix.array, arr1Ref = big.meshes[1].instanceMatrix.array, arr2Ref = big.meshes[2].instanceMatrix.array;
  for (let i = 0; i < 50; i += 1) big.update(camBig);
  check('update 반환 stats 매번 같은 참조(할당 0)', s2 === s1 && big.update(camBig) === s1);
  check('instanceMatrix.array 참조 불변 · 길이 불변', big.meshes[0].instanceMatrix.array === arr0Ref && big.meshes[1].instanceMatrix.array === arr1Ref
    && big.meshes[2].instanceMatrix.array === arr2Ref && arr0Ref.length === 16000);
  check('meshes/group.children 길이 불변', big.meshes.length === 3 && big.group.children.length === 3);
  check('같은 입력 → 같은 카운트(결정론)', s1.lod0 === 350 && s1.lod1 === 300 && s1.lod2 === 350 && s1.visible === 1000 && s1.frame >= 52);

  // clear() 후 재등록
  check('clear → 0개 · 메시 숨김', big.clear() === true && big.count === 0 && big.meshes.every((m) => m.count === 0 && m.visible === false));
  const sc = big.update(camBig);
  check('clear 뒤 update → total 0', sc.total === 0 && sc.visible === 0 && sc.drawn === 0 && sc.lod0 === 0 && sc.lod1 === 0 && sc.lod2 === 0);
  check('clear 뒤 재등록 인덱스 0', big.addInstance({ x: 0, z: -10 }) === 0);
}

/* ════════════════ G. 거리 컬링 · LOD 전환 히스테리시스(실제 update 경유) ════════════════ */
{
  const g = new THREE.BoxGeometry(1, 2, 1);
  const mat = new THREE.MeshBasicMaterial();
  const pool = createInstancedLodPool(THREE, { lod0Geo: g, lod1Geo: g, lod2Geo: g, material: mat, maxInstances: 16 });
  const cam = makeCamera(90, 1, 0.1, 500, 0, 0, 0);
  const setCamZ = (z) => { cam.position.set(0, 0, z); refreshCamera(cam); };
  // 인스턴스: z=-10(10m), -40(40m), -90(90m), -120(120m), -150(150m · 신규 컬링 경계 126 밖)
  pool.addInstance({ x: 0, z: -10 });
  pool.addInstance({ x: 0, z: -40 });
  pool.addInstance({ x: 0, z: -90 });
  pool.addInstance({ x: 0, z: -120 });
  pool.addInstance({ x: 0, z: -150 });
  let s = pool.update(cam);
  check('거리 LOD 5개: LOD0 1 · LOD1 1 · LOD2 2 · 거리컬링 1', s.lod0 === 1 && s.lod1 === 1 && s.lod2 === 2 && s.culledDistance === 1
    && s.visible === 4 && s.culledFrustum === 0 && s.drawn === 3);
  check('거리컬링 메시 count 반영', pool.meshes[0].count === 1 && pool.meshes[1].count === 1 && pool.meshes[2].count === 2);

  // LOD0 경계 24m 히스테리시스: 인스턴스 z=-24
  const poolA = createInstancedLodPool(THREE, { lod0Geo: g, lod1Geo: g, lod2Geo: g, material: mat, maxInstances: 4 });
  poolA.addInstance({ x: 0, z: -24 });
  const seq = [
    [0, 0],     // 신규 dist 24 → LOD0
    [0.5, 0],   // 24.5 ≤ 26.4 → LOD0 유지
    [2.6, 1],   // 26.6 > 26.4 → LOD1
    [0.5, 1],   // 24.5 > 21.6 → LOD1 유지
    [-2.6, 0],  // 21.4 ≤ 21.6 → LOD0 복귀
  ];
  let seqOk = true;
  for (const [cz, expect] of seq) {
    setCamZ(cz);
    s = poolA.update(cam);
    const got = s.lod0 === 1 ? 0 : (s.lod1 === 1 ? 1 : (s.lod2 === 1 ? 2 : -1));
    if (got !== expect) { seqOk = false; console.log('  LOD0 seq fail', cz, 'got', got, 'expect', expect); }
  }
  check('LOD0↔LOD1 경계 히스테리시스 시퀀스', seqOk);

  // LOD1 경계 60m 히스테리시스: 인스턴스 z=-60
  const poolB = createInstancedLodPool(THREE, { lod0Geo: g, lod1Geo: g, lod2Geo: g, material: mat, maxInstances: 4 });
  poolB.addInstance({ x: 0, z: -60 });
  const seqB = [
    [0, 1],     // 신규 dist 60 → LOD1
    [5.9, 1],   // 65.9 ≤ 66 → LOD1 유지
    [6.1, 2],   // 66.1 > 66 → LOD2
    [6.0, 2],   // 66 > 54 → LOD2 유지
    [-6.1, 1],  // 53.9 ≤ 54 → LOD1 복귀
  ];
  seqOk = true;
  for (const [cz, expect] of seqB) {
    setCamZ(cz);
    s = poolB.update(cam);
    const got = s.lod0 === 1 ? 0 : (s.lod1 === 1 ? 1 : (s.lod2 === 1 ? 2 : -1));
    if (got !== expect) { seqOk = false; console.log('  LOD1 seq fail', cz, 'got', got, 'expect', expect); }
  }
  check('LOD1↔LOD2 경계 히스테리시스 시퀀스', seqOk);

  // 컬링 경계 140m 히스테리시스: 인스턴스 z=-126
  const poolC = createInstancedLodPool(THREE, { lod0Geo: g, lod1Geo: g, lod2Geo: g, material: mat, maxInstances: 4 });
  poolC.addInstance({ x: 0, z: -126 });
  const seqC = [
    [0, 2],     // 126 ≤ 126 신규 → LOD2
    [5, 2],     // 131 보이던 것 → 유지
    [28, 2],    // 154 ≤ 154 → 유지
    [29, -1],   // 155 > 154 → 컬링
    [10, -1],   // 136 > 126 신규 진입 불가 → 컬링 유지
    [0.5, -1],  // 126.5 > 126 → 컬링 유지
    [0, 2],     // 126 ≤ 126 → 재등장 LOD2
  ];
  seqOk = true;
  for (const [cz, expect] of seqC) {
    setCamZ(cz);
    s = poolC.update(cam);
    const got = s.lod2 === 1 ? 2 : (s.visible === 1 ? (s.lod0 === 1 ? 0 : 1) : -1);
    if (got !== expect) { seqOk = false; console.log('  cull seq fail', cz, 'got', got, 'expect', expect); }
  }
  check('컬링 경계 140m 히스테리시스 시퀀스', seqOk);

  // 경계 흔들림(실제 update): 24m 경계 ±5% 왕복 → LOD 전환 0
  setCamZ(0);
  refreshCamera(cam);
  const poolD = createInstancedLodPool(THREE, { lod0Geo: g, lod1Geo: g, lod2Geo: g, material: mat, maxInstances: 4 });
  poolD.addInstance({ x: 0, z: -24 });
  let flips = 0, prev = -1;
  for (let i = 0; i < 120; i += 1) {
    setCamZ(i % 2 === 0 ? 0 : 1.2); // dist 24 ↔ 25.2
    s = poolD.update(cam);
    const cur = s.lod0 === 1 ? 0 : (s.lod1 === 1 ? 1 : (s.lod2 === 1 ? 2 : -1));
    if (prev >= 0 && cur !== prev) flips += 1;
    prev = cur;
  }
  check('실제 update 경계 흔들림 → LOD 전환 0', flips === 0 && prev === 0);
  setCamZ(0);
}

/* ════════════════ H. 프러스텀 컬링 · 잘못된 카메라 · 청크 필터 ════════════════ */
{
  const g = new THREE.BoxGeometry(1, 2, 1);
  const mat = new THREE.MeshBasicMaterial();
  const pool = createInstancedLodPool(THREE, { lod0Geo: g, lod1Geo: g, lod2Geo: g, material: mat, maxInstances: 16 });
  const cam = makeCamera(60, 1, 0.1, 500, 0, 0, 0); // 반각 30°: 10m 에서 반폭 5.77, 30m 에서 반폭 17.3
  pool.addInstance({ x: 0, z: -10 });   // 안
  pool.addInstance({ x: 0, z: 10 });    // 뒤
  pool.addInstance({ x: 20, z: -10 });  // 오른쪽 밖
  pool.addInstance({ x: 0, y: 8, z: -30 }); // 위 8 < 17.3 → 안
  pool.addInstance({ x: 0, y: 30, z: -30 }); // 위 30 > 17.3 → 밖
  pool.addInstance({ x: 6.27, z: -10 }); // 구 반지름 1.118 로 경계를 살짝 걸침 → 안
  let s = pool.update(cam);
  check('프러스텀 컬링 카운트(안 3 · 밖 3)', s.visible === 3 && s.culledFrustum === 3 && s.lod0 === 2 && s.lod1 === 1 && s.drawn === 2
    && s.total === 6 && s.culled === 3 && s.visible + s.culled === s.total);
  check('프러스텀 컬링 mesh.count 2/1', pool.meshes[0].count === 2 && pool.meshes[1].count === 1 && pool.meshes[2].visible === false);

  // 카메라 회전(뒤돌기) → 앞/뒤 반전
  cam.lookAt(0, 0, 100); refreshCamera(cam);
  s = pool.update(cam);
  check('뒤돌면 보이는 집합 변화', s.culledFrustum >= 4 && s.visible <= 2 && s.visible + s.culled === 6);

  // 투영 행렬 없는 카메라 → 거리 컬링만(frustumEnabled false)
  const bare = { position: { x: 0, y: 0, z: 0 } };
  s = pool.update(bare);
  check('행렬 없는 카메라 → 거리 컬링만(6개 전부 보임)', s.frustumEnabled === false && s.visible === 6 && s.culledFrustum === 0 && s.reason === 'ok');

  // 잘못된 카메라 → 전부 숨김(fail-closed)
  s = pool.update(null);
  check('update(null) → 전부 숨김', s.reason === 'invalid-camera' && s.visible === 0 && s.drawn === 0 && s.culled === 6 && s.total === 6
    && pool.meshes.every((m) => m.visible === false && m.count === 0));
  s = pool.update({ position: { x: NaN, y: 0, z: 0 } });
  check('카메라 비유한 좌표 → 전부 숨김', s.reason === 'invalid-camera' && s.visible === 0 && pool.meshes[0].visible === false);
  s = pool.update({});
  check('카메라 position 없음 → 전부 숨김', s.reason === 'invalid-camera' && s.visible === 0);
}

{
  // 청크 필터: 활성 청크 인스턴스만 렌더 · 월드 이동 시 자동 전환 · 잘못된 월드 fail-closed
  const g = new THREE.BoxGeometry(1, 2, 1);
  const mat = new THREE.MeshBasicMaterial();
  const pool = createInstancedLodPool(THREE, { lod0Geo: g, lod1Geo: g, lod2Geo: g, material: mat, maxInstances: 8 });
  const cam = new THREE.OrthographicCamera(-400, 400, 400, -400, 0.1, 2000);
  cam.position.set(12, 0, 30); cam.lookAt(12, 0, 0);
  refreshCamera(cam);
  const world = createChunkWorld({ chunkSize: 24, activeRadius: 1, unloadRadius: 2 });
  world.update(12, 12); // 활성: cx -1..1, cz -1..1
  pool.addInstance({ x: 12, z: 6 });   // 청크 (0,0) 활성
  pool.addInstance({ x: -5, z: 6 });   // 청크 (-1,0) 활성
  pool.addInstance({ x: 80, z: 6 });   // 청크 (3,0) 비활성
  let s = pool.update(cam, world);
  check('청크 필터: 활성 2(24m→LOD0 · 29.4m→LOD1) · 비활성 1', s.visible === 2 && s.culledInactive === 1 && s.lod0 === 1 && s.lod1 === 1 && s.considered === 2 && s.culled === 1);

  world.update(84, 12); // 청크 (3,0) 활성 (2..4, -1..1)
  s = pool.update(cam, world);
  check('월드 이동 → (3,0) 인스턴스만 표시(거리 72m → LOD2)', s.visible === 1 && s.lod2 === 1 && s.culledInactive === 2 && s.drawn === 1);
  world.update(12, 12);
  s = pool.update(cam, world);
  check('월드 복귀 → 원래 2개 표시', s.visible === 2 && s.culledInactive === 1 && s.lod0 === 1 && s.lod1 === 1);

  // 잘못된 chunkWorld → 전부 비활성(fail-closed)
  s = pool.update(cam, {});
  check('잘못된 chunkWorld → 전부 비활성', s.reason === 'invalid-chunk-world' && s.visible === 0 && s.drawn === 0
    && s.culledInactive === 3 && s.culled === 3 && pool.meshes.every((m) => m.visible === false));
  s = pool.update(cam, { getActiveNumericKeys() { return new Set(); }, chunkSize: 0 });
  check('chunkSize 0 월드 → fail-closed', s.reason === 'invalid-chunk-world' && s.visible === 0);
  // 활성 0인 정상 월드 → 전부 비활성(오류 아님)
  s = pool.update(cam, { getActiveNumericKeys() { return new Set(); }, chunkSize: 24 });
  check('활성 0 정상 월드 → culledInactive=total · reason ok', s.reason === 'ok' && s.visible === 0 && s.culledInactive === 3 && s.drawn === 0);
  check('청크 필터는 프러스텀보다 먼저(considered = total - inactive)', s.total === 3 && s.considered === 0);
  world.dispose();
}

/* ════════════════ I. dispose 멱등 · 자원 소유권 · dispose 뒤 no-op ════════════════ */
{
  const g0 = new THREE.BoxGeometry(1, 2, 1), g1 = new THREE.BoxGeometry(1, 2, 1), g2 = new THREE.BoxGeometry(1, 2, 1);
  const mat = new THREE.MeshStandardMaterial();
  const cg0 = countDispose(g0), cg1 = countDispose(g1), cg2 = countDispose(g2), cm = countDispose(mat);
  const pool = createInstancedLodPool(THREE, { lod0Geo: g0, lod1Geo: g1, lod2Geo: g2, material: mat, maxInstances: 8 });
  const meshDispose = pool.meshes.map((m) => countDispose(m));
  const scene = new THREE.Scene();
  scene.add(pool.group);
  pool.addInstance({ x: 1, z: -5 });
  const cam = makeCamera(90, 1, 0.1, 500, 0, 0, 0);
  pool.update(cam);
  check('dispose 전 장면에 부착 · 렌더 1개', scene.children.length === 1 && pool.group.children.length === 3 && pool.meshes[0].count === 1);

  check('dispose 첫 호출 true', pool.dispose() === true && pool.disposed === true);
  check('지오메트리 3개·재질 1회 dispose', cg0.n === 1 && cg1.n === 1 && cg2.n === 1 && cm.n === 1);
  check('InstancedMesh dispose 3회', meshDispose.every((c) => c.n === 1));
  check('그룹/메시 부모에서 제거', pool.group.children.length === 0 && scene.children.length === 0 && pool.group.parent === null);
  check('메시 count 0 · visible false', pool.meshes.every((m) => m.count === 0 && m.visible === false) && pool.count === 0);

  check('dispose 두 번째 false(멱등 · 예외 없음)', pool.dispose() === false && cg0.n === 1 && cg1.n === 1 && cg2.n === 1 && cm.n === 1
    && meshDispose.every((c) => c.n === 1));
  check('dispose 뒤 addInstance → -1', pool.addInstance({ x: 0, z: 0 }) === -1 && pool.count === 0);
  check('dispose 뒤 addInstances → 0', pool.addInstances([{ x: 0, z: 0 }]) === 0);
  check('dispose 뒤 clear → false', pool.clear() === false);
  const sd = pool.update(cam);
  check('dispose 뒤 update → 전부 숨김(no-op)', sd.reason === 'disposed' && sd.visible === 0 && sd.drawn === 0 && sd.total === 0
    && pool.meshes.every((m) => m.visible === false));

  // 자원 보존 옵션
  const h0 = new THREE.BoxGeometry(1, 1, 1), h1 = new THREE.BoxGeometry(1, 1, 1), h2 = new THREE.BoxGeometry(1, 1, 1);
  const hm = new THREE.MeshBasicMaterial();
  const ch = [countDispose(h0), countDispose(h1), countDispose(h2), countDispose(hm)];
  const pool2 = createInstancedLodPool(THREE, { lod0Geo: h0, lod1Geo: h1, lod2Geo: h2, material: hm, maxInstances: 4 });
  check('dispose({keep}) → 메시만 해제 · 자원 보존', pool2.dispose({ disposeGeometries: false, disposeMaterial: false }) === true
    && ch.every((c) => c.n === 0) && pool2.group.children.length === 0);

  // 기본 maxInstances 2048 동작
  const p3 = createInstancedLodPool(THREE, { lod0Geo: h0, lod1Geo: h1, lod2Geo: h2, material: hm });
  check('기본 maxInstances 2048', p3.capacity === 2048 && p3.meshes[0].instanceMatrix.array.length === 2048 * 16);
  p3.dispose({ disposeGeometries: false, disposeMaterial: false });
}

/* ════════════════ J. addInstances 일괄 · 회전/스케일 행렬 정확성 ════════════════ */
{
  const g = new THREE.BoxGeometry(2, 2, 2);
  const mat = new THREE.MeshBasicMaterial();
  const pool = createInstancedLodPool(THREE, { lod0Geo: g, lod1Geo: g, lod2Geo: g, material: mat, maxInstances: 50 });
  check('addInstances 잘못된 입력 → 0', pool.addInstances(null) === 0 && pool.addInstances('abc') === 0);
  const list = [];
  for (let i = 0; i < 12; i += 1) list.push({ x: (i - 6) * 0.5, y: 0, z: -10, rotY: i * 0.5, scale: 1 + (i % 3) * 0.25 });
  check('addInstances 12개 일괄', pool.addInstances(list) === 12 && pool.count === 12);
  pool.addInstances([{ x: NaN, z: 0 }, { x: 1, z: 1 }]);
  check('일괄 추가 중 비정상 1건은 건너뜀', pool.count === 13 && pool.rejected === 1);

  // 회전+스케일 행렬이 THREE.Matrix4.compose 와 일치하는지 (update 후 LOD0 버퍼 비교)
  const poolM = createInstancedLodPool(THREE, { lod0Geo: g, lod1Geo: g, lod2Geo: g, material: mat, maxInstances: 4 });
  const spec = { x: 3, y: 1, z: -10, rotY: Math.PI / 2, sx: 2, sy: 3, sz: 4 };
  poolM.addInstance(spec);
  const cam = makeCamera(90, 1, 0.1, 500, 3, 1, 0);
  const s = poolM.update(cam);
  check('회전 인스턴스 LOD0 표시', s.lod0 === 1 && s.visible === 1);
  const expected = new THREE.Matrix4().compose(
    new THREE.Vector3(3, 1, -10),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2),
    new THREE.Vector3(2, 3, 4),
  );
  const got = poolM.meshes[0].instanceMatrix.array;
  let maxDiff = 0;
  for (let k = 0; k < 16; k += 1) maxDiff = Math.max(maxDiff, Math.abs(expected.elements[k] - got[k]));
  check('행렬 = Translation·RotY·Scale (Matrix4.compose 일치)', maxDiff < 1e-5);

  // 프러스텀 밖이면 같은 인스턴스가 안 보임(음수 x 반대편)
  cam.position.set(-50, 0, 0); cam.lookAt(-100, 0, 0); refreshCamera(cam);
  const sOut = poolM.update(cam);
  check('카메라 반대 방면 → 프러스텀 컬링', sOut.visible === 0 && sOut.culledFrustum === 1 && poolM.meshes[0].visible === false);
}

/* ════════════════ K. 토지 입체감 — 절차 텍스처 · 풀포기 · 이끼 바위 지오메트리 ════════════════ */
{
  check('makeGrassBladeTexture null THREE → null', makeGrassBladeTexture(null) === null);
  const gt = makeGrassBladeTexture(THREE);
  check('풀잎 텍스처 = DataTexture 128² RGBA', gt && gt.isDataTexture === true && gt.image.width === 128 && gt.image.height === 128
    && gt.image.data.length === 128 * 128 * 4);
  let opaque = 0, transparent = 0;
  const gd = gt.image.data;
  for (let i = 0; i < 128 * 128; i += 1) { if (gd[i * 4 + 3] > 200) opaque += 1; else if (gd[i * 4 + 3] === 0) transparent += 1; }
  check('풀잎 알파: 블레이드 불투명 픽셀 + 배경 투명 픽셀', opaque > 300 && opaque < 9000 && transparent > 10000, opaque + ' opaque / ' + transparent + ' transparent');
  check('풀잎 가장자리(모서리) 투명 · 밑동 가운데 불투명', gd[(127 * 128 + 0) * 4 + 3] === 0 && gd[(127 * 128 + 127) * 4 + 3] === 0
    && gd[(2 * 128 + 64) * 4 + 3] > 200);
  check('풀잎 텍스처 설정: sRGB · 밉맵 · clamp', gt.encoding === THREE.sRGBEncoding && gt.generateMipmaps === true
    && gt.minFilter === THREE.LinearMipmapLinearFilter && gt.wrapS === THREE.ClampToEdgeWrapping);
  const gt2 = makeGrassBladeTexture(THREE, 64);
  check('풀잎 텍스처 크기 지정 64 · 최소 16 클램프', gt2.image.width === 64 && makeGrassBladeTexture(THREE, 4).image.width === 16);
  let sameHash = true;
  for (let i = 0; i < 64 * 64 * 4; i += 97) if (gd[i] !== makeGrassBladeTexture(THREE).image.data[i]) { sameHash = false; break; }
  check('풀잎 텍스처 결정론(호출마다 동일)', sameHash);

  const dt = makeDustSpriteTexture(THREE);
  check('먼지 스프라이트 DataTexture 32²', dt && dt.isDataTexture === true && dt.image.width === 32 && dt.image.height === 32);
  const dd = dt.image.data;
  const centerA = dd[((15 * 32) + 15) * 4 + 3];
  check('먼지 스프라이트 방사형: 중심 불투명 · 모서리 투명', centerA >= 220 && dd[3] === 0 && dd[(31 * 32 + 31) * 4 + 3] === 0
    && dd[((15 * 32) + 20) * 4 + 3] < centerA && dd[((15 * 32) + 20) * 4 + 3] > 0);
  check('먼지 스프라이트 따뜻한 색 · sRGB · 밉맵 없음', dd[0] === 255 && dd[1] === 244 && dd[2] === 224
    && dt.encoding === THREE.sRGBEncoding && dt.generateMipmaps === false);
  check('먼지 스프라이트 null THREE → null', makeDustSpriteTexture(null) === null);

  check('makeGrassTuftGeometry null THREE → null', makeGrassTuftGeometry(null) === null);
  const gg = makeGrassTuftGeometry(THREE, 1.2, 1.0);
  check('풀포기 지오메트리: 정점 18(삼각형 6 = 3장×2) · 비인덱스', gg && gg.isBufferGeometry === true && gg.attributes.position.count === 18
    && gg.attributes.position.array.length === 54 && gg.attributes.normal.count === 18 && gg.attributes.uv.count === 18);
  const gbb = gg.boundingBox;
  check('풀포기 밑동 y=0 · 높이 1.2', gbb && Math.abs(gbb.min.y) < 1e-4 && Math.abs(gbb.max.y - 1.2) < 1e-4);
  check('풀포기 카드 UV 0..1', (() => { const u = gg.attributes.uv.array; let ok = true; for (let i = 0; i < u.length; i += 1) if (u[i] < -1e-6 || u[i] > 1.0001) ok = false; return ok; })());
  // 3장 카드의 첫 정점 법선 = rotY(0°/60°/120°) 후 (sin a, 0, cos a)
  const gn = gg.attributes.normal.array;
  const expN = [[0, 0, 1], [Math.sin(Math.PI / 3), 0, Math.cos(Math.PI / 3)], [Math.sin(2 * Math.PI / 3), 0, Math.cos(2 * Math.PI / 3)]];
  let cardOk = true;
  for (let c = 0; c < 3; c += 1) {
    const o = c * 6 * 3;
    if (Math.abs(gn[o] - expN[c][0]) > 1e-5 || Math.abs(gn[o + 1] - expN[c][1]) > 1e-5 || Math.abs(gn[o + 2] - expN[c][2]) > 1e-5) cardOk = false;
  }
  check('풀포기 3장 교차 블레이드(60° 간격 법선)', cardOk);
  check('풀포기 법선 단위 길이', (() => { let ok = true; for (let i = 0; i < 18; i += 1) { const l = Math.hypot(gn[i * 3], gn[i * 3 + 1], gn[i * 3 + 2]); if (Math.abs(l - 1) > 1e-4) ok = false; } return ok; })());

  check('makeMossyRockGeometry null THREE → null', makeMossyRockGeometry(null) === null);
  const rg = makeMossyRockGeometry(THREE);
  const rp = rg && rg.attributes.position;
  check('이끼 바위: 비인덱스 저폴리 다면체(삼각형 36)', rg && rg.isBufferGeometry === true && rp.count === 108 && rp.count % 3 === 0);
  check('이끼 바위 밑면 y=0 · 납작 높이(<1.5)', rg.boundingBox && Math.abs(rg.boundingBox.min.y) < 1e-4
    && rg.boundingBox.max.y > 0.7 && rg.boundingBox.max.y < 1.5);
  const rc = rg.attributes.color.array;
  let mossV = 0, stoneV = 0;
  for (let i = 0; i < rp.count; i += 1) { const r = rc[i * 3], g = rc[i * 3 + 1], b = rc[i * 3 + 2]; if (g > r * 1.5) mossV += 1; else if (g <= r * 1.3 && g >= b * 0.9) stoneV += 1; }
  check('이끼 바위 정점색: 윗면 이끼(g>1.5r) + 옆면 돌 회색 공존', mossV === 36 && stoneV === 72, mossV + ' moss / ' + stoneV + ' stone');
  const rg2 = makeMossyRockGeometry(THREE, { mossThreshold: 0.95 });
  let mossV2 = 0; const rc2 = rg2.attributes.color.array;
  for (let i = 0; i < rg2.attributes.position.count; i += 1) if (rc2[i * 3 + 1] > rc2[i * 3] * 1.5) mossV2 += 1;
  check('mossThreshold 0.95 → 이끼 정점 0', mossV2 === 0 && mossV2 < mossV, mossV2);
}

/* ════════════════ L. 바람 먼지 Particles ════════════════ */
{
  check('createWindDustParticles null/부실 THREE → null', createWindDustParticles(null) === null
    && createWindDustParticles({}) === null && createWindDustParticles({ Points: function () {} }) === null);
  const d = createWindDustParticles(THREE, { count: 40, area: { minX: 0, maxX: 60, minZ: 10, maxZ: 70 }, minY: 0.5, maxY: 5, seed: 123, windX: 1, windZ: 0.5 });
  check('먼지 Points 생성 · count 40 · 이름 wind-dust', d && d.points.isPoints === true && d.count === 40 && d.points.name === 'wind-dust');
  check('먼지 Points 설정: frustumCulled false · matrixAutoUpdate false', d.points.frustumCulled === false && d.points.matrixAutoUpdate === false);
  const dm = d.material;
  check('먼지 PointsMaterial: 투명 · depthWrite false · 가산 합성 · 스프라이트 맵 · sizeAttenuation', dm.isPointsMaterial === true && dm.transparent === true
    && dm.depthWrite === false && dm.blending === THREE.AdditiveBlending && dm.map === d.texture && dm.sizeAttenuation === true && dm.size > 0 && dm.opacity > 0);
  const pa = d.positions;
  const inBox = () => { let ok = true; for (let i = 0; i < d.count; i += 1) { const x = pa[i * 3], y = pa[i * 3 + 1], z = pa[i * 3 + 2]; if (!(x >= 0 && x <= 60 && z >= 10 && z <= 70 && y >= 0.5 && y <= 5)) ok = false; } return ok; };
  check('먼지 초기 위치 범위', inBox());
  check('update(0) true · 배열 참조 불변', d.update(0) === true && d.positions === pa && inBox() && d.lastTime === 0);
  d.update(0);
  const snap0 = pa.slice();
  d.update(10);
  let moved = 0; for (let i = 0; i < pa.length; i += 1) if (Math.abs(pa[i] - snap0[i]) > 1e-6) moved += 1;
  check('update(10) 위치 이동 + 범위 유지', inBox() && d.lastTime === 10 && moved > 30, moved + ' axis moved');
  const snap10 = pa.slice();
  d.update(0); d.update(10);
  let same10 = true; for (let i = 0; i < pa.length; i += 1) if (Math.abs(pa[i] - snap10[i]) > 1e-9) { same10 = false; break; }
  check('먼지 드리프트 결정론(update(0)→update(10) 동일)', same10);
  d.update(1000);
  check('update(1000) wrap 후에도 범위 유지', inBox() && d.positions === pa);
  check('update(NaN) 안전(t=0)', d.update(NaN) === true && d.lastTime === 0 && inBox());
  // dispose + 자원 해제 카운트
  const sc = new THREE.Scene(); sc.add(d.points);
  const cdg = countDispose(d.geometry), cdm = countDispose(d.material), cdt = countDispose(d.texture);
  check('먼지 dispose 첫 호출 true', d.dispose() === true && d.disposed === true && sc.children.length === 0);
  check('먼지 dispose: geometry/material/texture 1회씩 해제', cdg.n === 1 && cdm.n === 1 && cdt.n === 1);
  const posAfter = Array.from(pa);
  check('먼지 dispose 두 번째 false(멱등) · 이후 update false', d.dispose() === false && d.update(50) === false
    && cdg.n === 1 && Array.from(d.positions).every((v, i) => v === posAfter[i]));
  // 자원 보존 옵션
  const d2 = createWindDustParticles(THREE, { count: 10, area: { minX: 0, maxX: 10, minZ: 0, maxZ: 10 } });
  const c2g = countDispose(d2.geometry), c2m = countDispose(d2.material), c2t = countDispose(d2.texture);
  d2.dispose({ disposeResources: false });
  check('먼지 dispose({keep}) → 자원 보존', c2g.n === 0 && c2m.n === 0 && c2t.n === 0 && d2.disposed === true);
  // 기본/클램프
  const d3 = createWindDustParticles(THREE, { count: 0, area: { minX: 5, maxX: 1 } });
  check('먼지 count 0 → 기본 420 · 잘못된 area → 기본 0..120', d3.count === 420 && d3.area.minX === 0 && d3.area.maxX === 120);
  d3.dispose();
  const d4 = createWindDustParticles(THREE, { count: 999999, minY: 2, maxY: 1 });
  check('먼지 count 상한 20000 · maxY<=minY 보정', d4.count === 20000 && d4.area.maxY === 3);
  d4.dispose();
}

/* ════════════════ M. createFoliageAndRockLayer — 1콜씩 3콜 · r147 셰이더 주입 실물 대조 ════════════════ */
{
  check('레이어 null/부실 THREE → null', createFoliageAndRockLayer(null) === null && createFoliageAndRockLayer({}) === null);
  check('레이어 인스턴스 0 → null(fail-closed)', createFoliageAndRockLayer(THREE, { grass: { instances: [] }, rock: { count: 2 }, dust: false }) === null
    && createFoliageAndRockLayer(THREE, { grass: { count: 2 }, rock: { instances: [{ x: NaN, z: 0 }] }, dust: false }) === null);
  check('레이어 InstancedMesh 생성 실패 → null(예외 없음, 정리)', (() => {
    const broken = Object.assign({}, THREE, { InstancedMesh: function () { throw new Error('boom'); } });
    try { return createFoliageAndRockLayer(broken, { grass: { count: 2 }, rock: { count: 2 }, dust: false }) === null; } catch (e) { return false; }
  })());

  const grassInst = [{ x: 1, z: 2, scale: 1.2, rotY: 0.5 }, { x: 3, z: 4, scale: 0.8, rotY: 1.1 }, { x: 5, z: 6, scale: 1.0 }, { x: NaN, z: 0 }, null];
  const rockInst = [{ x: 2, z: 3, scale: 0.6 }, { x: 4, z: 5, scale: 1.1, rotY: 2 }, null];
  const layer = createFoliageAndRockLayer(THREE, {
    grass: { instances: grassInst, height: 1.2 }, rock: { instances: rockInst },
    dust: { count: 30, area: { minX: 0, maxX: 20, minZ: 0, maxZ: 20 }, seed: 5 },
  });
  check('레이어 생성: 풀 3 · 바위 2 · 먼지 30 (비정상 인스턴스 건너뜀)', layer && layer.grassCount === 3 && layer.rockCount === 2
    && layer.dustCount === 30 && layer.disposed === false);
  check('레이어 그룹 = 3자식(풀·바위·먼지) → 3 드로우콜', layer.group.children.length === 3 && layer.group.name === 'darkchoco-foliage-rock-layer'
    && layer.getStats().drawCalls === 3);
  check('풀 = InstancedMesh 1개 · count 3 · frustumCulled false · alphaTest', layer.grass.isInstancedMesh === true && layer.grass.count === 3
    && layer.grass.frustumCulled === false && layer.grass.name === 'foliage-grass' && layer.grassMaterial.alphaTest === 0.42
    && layer.grassMaterial.transparent === false && layer.grassMaterial.side === THREE.DoubleSide && layer.grassMaterial.map === layer.grass.material.map
    && layer.grassMaterial.map.isDataTexture === true);
  check('풀 지오메트리 정점 18(삼각형 6) · instanceMatrix 3×16', layer.grass.geometry.attributes.position.count === 18
    && layer.grass.instanceMatrix.count === 3 && layer.grass.instanceMatrix.array.length === 48);
  const gm = layer.grass.instanceMatrix.array;
  const g1x = Math.cos(0.5) * 1.2, g1z = Math.sin(0.5) * 1.2;
  check('풀 인스턴스 행렬(rotY 0.5 · scale 1.2 · 위치 1,0,2)', near(gm[0], g1x, 1e-5) && near(gm[2], -g1z, 1e-5)
    && near(gm[5], 1.2, 1e-5) && near(gm[8], g1z, 1e-5) && near(gm[10], g1x, 1e-5) && near(gm[12], 1, 1e-5) && near(gm[13], 0) && near(gm[14], 2, 1e-5));
  check('바위 = InstancedMesh 1개 · count 2 · vertexColors + flatShading', layer.rock.isInstancedMesh === true && layer.rock.count === 2
    && layer.rock.frustumCulled === false && layer.rock.name === 'mossy-rocks' && layer.rockMaterial.vertexColors === true && layer.rockMaterial.flatShading === true);
  const ra = layer.rock.geometry.attributes.aRoughVar;
  check('바위 aRoughVar InstancedBufferAttribute(2) · 범위 ±0.22 · 0 아님', ra && ra.isInstancedBufferAttribute === true && ra.count === 2
    && Math.abs(ra.array[0]) <= 0.2200001 && Math.abs(ra.array[1]) <= 0.2200001 && (ra.array[0] !== 0 || ra.array[1] !== 0));
  check('바위 정점색 + instanceColor 색조 변이', !!layer.rock.geometry.attributes.color && !!layer.rock.instanceColor
    && layer.rock.instanceColor.count === 2 && layer.rock.instanceColor.array[0] >= 0.82 && layer.rock.instanceColor.array[0] <= 1.08);
  check('바위 인스턴스 비균등 스케일(높이 변주)', (() => {
    const arr = layer.rock.instanceMatrix.array; const sy0 = Math.hypot(arr[1], arr[5], arr[9]); const sx0 = Math.hypot(arr[0], arr[4], arr[8]);
    return Math.abs(sy0 - sx0) > 1e-6 && sy0 > 0 && sx0 > 0;
  })());
  check('먼지 = Points · 그룹 3번째 자식', layer.dust && layer.dust.isPoints === true && layer.group.children[2] === layer.dust && layer.dustCount === 30);

  // ── r147 실제 ShaderLib 청크로 onBeforeCompile 주입 대조
  check('r147 ShaderLib.standard 에 project_vertex/common/begin_vertex/roughnessmap_fragment 존재(전제)',
    THREE.ShaderLib.standard.vertexShader.includes('#include <common>')
    && THREE.ShaderLib.standard.vertexShader.includes('#include <project_vertex>')
    && THREE.ShaderLib.standard.vertexShader.includes('#include <begin_vertex>')
    && THREE.ShaderLib.standard.fragmentShader.includes('#include <common>')
    && THREE.ShaderLib.standard.fragmentShader.includes('#include <roughnessmap_fragment>'));
  const gShader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  layer.grassMaterial.onBeforeCompile(gShader);
  check('풀 onBeforeCompile: 유니폼 4개 공유 연결', gShader.uniforms.uTime === layer.uniforms.uTime && gShader.uniforms.uWindSpeed === layer.uniforms.uWindSpeed
    && gShader.uniforms.uWindAmp === layer.uniforms.uWindAmp && gShader.uniforms.uGrassHeight === layer.uniforms.uGrassHeight);
  check('풀 버텍스 주입: 높이 비례(position.y/uGrassHeight)² · sin(time*speed + worldXZ) · instanceMatrix', (() => {
    const vs = gShader.vertexShader;
    return vs.includes('uniform float uTime;') && vs.includes('uniform float uWindSpeed;') && vs.includes('uniform float uWindAmp;')
      && vs.includes('uniform float uGrassHeight;') && vs.includes('position.y / max( uGrassHeight, 0.0001 )') && vs.includes('dcH *= dcH;')
      && vs.includes('dcBase = modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );')
      && vs.includes('dcPhase = dcBase.x * 0.37 + dcBase.z * 0.29;')
      && vs.includes('sin( uTime * uWindSpeed + dcPhase )') && vs.includes('length( instanceMatrix[ 1 ].xyz )')
      && vs.includes('vec2( dcWave, dcWave * 0.55 ) * dcAmp') && !vs.includes('#include <project_vertex>')
      && vs.includes('gl_Position = projectionMatrix * mvPosition;');
  })());
  check('풀 프래그먼트는 원본 유지 · cacheKey 분리', gShader.fragmentShader === THREE.ShaderLib.standard.fragmentShader
    && layer.grassMaterial.customProgramCacheKey() === FOLIAGE_SHADER_KEYS.grass);
  const gShaderNoChunk = { uniforms: {}, vertexShader: 'void main(){}', fragmentShader: '' };
  layer.grassMaterial.onBeforeCompile(gShaderNoChunk);
  check('풀 청크 누락 시 원본 유지(fail-closed) · null 안전', gShaderNoChunk.vertexShader === 'void main(){}'
    && (() => { try { layer.grassMaterial.onBeforeCompile(null); return true; } catch (e) { return false; } })());

  const rShader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  layer.rockMaterial.onBeforeCompile(rShader);
  check('바위 셰이더 주입: aRoughVar → varying → roughnessFactor 가감', (() => {
    const vs = rShader.vertexShader, fs = rShader.fragmentShader;
    return vs.includes('attribute float aRoughVar;') && vs.includes('varying float vDcRoughVar;')
      && vs.includes('#include <begin_vertex>\nvDcRoughVar = aRoughVar;')
      && fs.includes('varying float vDcRoughVar;')
      && fs.includes('#include <roughnessmap_fragment>\nroughnessFactor = clamp( roughnessFactor + vDcRoughVar, 0.05, 1.0 );')
      && layer.rockMaterial.customProgramCacheKey() === FOLIAGE_SHADER_KEYS.rock;
  })());

  // ── update / setWind / stats
  check('update(2.5): uTime 2.5 · dustLayer 시간 2.5 · return true', layer.update(2.5) === true && layer.uniforms.uTime.value === 2.5
    && layer.lastTime === 2.5 && layer.dustLayer.lastTime === 2.5);
  check('update(NaN) 안전(t=0)', layer.update(NaN) === true && layer.uniforms.uTime.value === 0);
  check('setWind(3, 0.3) 반영 · 비정상 값 무시', layer.setWind(3, 0.3) === true && layer.uniforms.uWindSpeed.value === 3
    && layer.uniforms.uWindAmp.value === 0.3 && layer.setWind(NaN, -5) === true && layer.uniforms.uWindSpeed.value === 3 && layer.uniforms.uWindAmp.value === 0);
  const st = layer.getStats();
  check('getStats: grass 3 · rock 2 · dust 30 · drawCalls 3 · tris 18/40', st.grass === 3 && st.rock === 2 && st.dust === 30
    && st.drawCalls === 3 && st.grassTris === 18 && st.rockTris === 40 && st.disposed === false);
  const dustArrRef = layer.dustLayer.positions; const uTimeRef = layer.uniforms.uTime;
  for (let i = 0; i < 20; i += 1) layer.update(i * 0.1);
  check('update 반복 할당 0(배열·유니폼 참조 불변)', layer.dustLayer.positions === dustArrRef && layer.uniforms.uTime === uTimeRef);

  // ── dispose 멱등 + 자원 해제
  const sc2 = new THREE.Scene(); sc2.add(layer.group);
  const dGrassGeo = countDispose(layer.grass.geometry), dRockGeo = countDispose(layer.rock.geometry);
  const dGrassMat = countDispose(layer.grassMaterial), dRockMat = countDispose(layer.rockMaterial);
  const dBlade = countDispose(layer.grassMaterial.map);
  const dDustGeo = countDispose(layer.dustLayer.geometry), dDustMat = countDispose(layer.dustLayer.material), dDustTex = countDispose(layer.dustLayer.texture);
  const dGrassMesh = countDispose(layer.grass), dRockMesh = countDispose(layer.rock);
  check('레이어 dispose 첫 호출 true', layer.dispose() === true && layer.disposed === true);
  check('레이어 dispose: 풀/바위/먼지 자원 각 1회 해제', dGrassGeo.n === 1 && dRockGeo.n === 1 && dGrassMat.n === 1 && dRockMat.n === 1 && dBlade.n === 1
    && dDustGeo.n === 1 && dDustMat.n === 1 && dDustTex.n === 1 && dGrassMesh.n === 1 && dRockMesh.n === 1);
  check('레이어 dispose: 그룹·메시·포인트 장면에서 제거 · count 0', sc2.children.length === 0 && layer.group.children.length === 0
    && layer.group.parent === null && layer.grass.count === 0 && layer.rock.count === 0 && layer.grass.visible === false && layer.rock.visible === false);
  check('레이어 dispose 두 번째 false(멱등) · update/setWind false · stats drawCalls 0', layer.dispose() === false
    && layer.update(1) === false && layer.setWind(1, 0.1) === false && layer.getStats().drawCalls === 0 && layer.dustLayer.disposed === true
    && dGrassGeo.n === 1 && dBlade.n === 1);

  // 자원 보존 옵션 · dust:false
  const layerKeep = createFoliageAndRockLayer(THREE, { grass: { count: 4 }, rock: { count: 3 }, dust: false, area: { minX: 0, maxX: 10, minZ: 0, maxZ: 10 } });
  check('dust:false → 그룹 자식 2 · drawCalls 2', layerKeep.group.children.length === 2 && layerKeep.dustCount === 0 && layerKeep.getStats().drawCalls === 2 && layerKeep.dust === null);
  const kGrassGeo = countDispose(layerKeep.grass.geometry), kBlade = countDispose(layerKeep.grassMaterial.map), kRockGeo = countDispose(layerKeep.rock.geometry), kRockMat = countDispose(layerKeep.rockMaterial);
  const sc3 = new THREE.Scene(); sc3.add(layerKeep.group);
  check('dispose({disposeResources:false}) → 메시 제거 · 자원 보존', layerKeep.dispose({ disposeResources: false }) === true && sc3.children.length === 0
    && layerKeep.group.children.length === 0 && kGrassGeo.n === 0 && kBlade.n === 0 && kRockGeo.n === 0 && kRockMat.n === 0);

  // ── 결정론 흩뿌림(area) · 기본값
  const scatterOpts = { area: { minX: 0, maxX: 50, minZ: 10, maxZ: 60 }, seed: 9, grass: { count: 60 }, rock: { count: 25 }, dust: { count: 10 } };
  const lsA = createFoliageAndRockLayer(THREE, scatterOpts);
  const lsB = createFoliageAndRockLayer(THREE, scatterOpts);
  check('흩뿌림 count 정확(풀 60 · 바위 25 · 먼지 10)', lsA.grassCount === 60 && lsA.rockCount === 25 && lsA.dustCount === 10);
  const ga = lsA.grass.instanceMatrix.array, gb = lsB.grass.instanceMatrix.array;
  let sameMat = true, inArea = true;
  for (let i = 0; i < ga.length; i += 1) if (Math.abs(ga[i] - gb[i]) > 1e-7) { sameMat = false; break; }
  for (let i = 0; i < lsA.grassCount; i += 1) { const x = ga[i * 16 + 12], z = ga[i * 16 + 14]; if (x < 0 || x > 50 || z < 10 || z > 60) inArea = false; }
  check('같은 시드 → 동일 행렬(결정론) · 인스턴스가 area 안', sameMat && inArea);
  check('바위 aRoughVar 도 같은 시드로 동일', lsA.rock.geometry.attributes.aRoughVar.array.every((v, i) => Math.abs(v - lsB.rock.geometry.attributes.aRoughVar.array[i]) < 1e-9));
  lsA.dispose(); lsB.dispose();
  const ldef = createFoliageAndRockLayer(THREE, {});
  check('기본값: 풀 900 · 바위 220 · 먼지 420 · 3콜', ldef && ldef.grassCount === 900 && ldef.rockCount === 220 && ldef.dustCount === 420 && ldef.getStats().drawCalls === 3);
  ldef.dispose();
}

console.log('\nPASS ' + pass + ' / ' + (pass + fail) + (fail ? ('  FAIL ' + fail) : '  ALL PASS'));
process.exit(fail ? 1 : 0);
