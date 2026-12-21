// test_darkchoco_camera_picking_v48.js — 《다크 솔트》 다크초코 3D 엔진 v4.8 「카메라 오클루전 · 벽 충돌 보정 · 모바일 터치 피킹」 Node 단위·계약 QA
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_darkchoco_camera_picking_v48.js
//
//  · 실제 Three.js r147(tools/darkchoco-v4/vendor/three.min.js)을 주입해 Box3·Raycaster·PerspectiveCamera·Mesh 실물로 검증.
//  · A. 정적 규율(결정론 · DOM 없음 · 재질 clone 없음 · r147) · 상수
//  · B. 순수 기하/보간(approachOpacity · segmentAabbHit · rayAabbEntry/Exit · pointInAabb)
//  · C. createOcclusionFader: 종류 제한(roof/wall/pillar/tree) · 재질 비복제 · AABB 자동 계산 · 진입/이탈 opacity 보간·복원
//        재질 격리(전용 페이드 재질 스왑 · 미등록/다른 등록/자식 계층 경계) · 공유 재질 refCount(통계) · 시야 이탈 복원
//        원본 opacity·transparent·depthWrite 불변 · unregister · enable · dispose 멱등 · zero-alloc
//  · D. createCameraClamp: 외곽 벽 클램프 · 즉시 당김 · 복귀 스프링(단조·오버슈트 없음) · 바닥 · 차단체 AABB · dispose 멱등
//  · E. createTouchPicker: 390px 28px 확대 히트박스 · 종류 배율 · 5단계 우선순위 · 동순위 타이브레이크 · 레이캐스트 폴백
//        지면 교차 · 락온 브리지(타임아웃/무효화) · bindPointerPicking 탭/드래그 · zero-alloc · dispose 멱등
//  · F. 파사드 createCameraPickingSystem
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import {
  MODULE_ID, MODULE_VERSION, OCCLUDER_KINDS, OCCLUSION_DEFAULTS, OCCLUDER_KIND_OPACITY,
  CAMERA_CLAMP_DEFAULTS, PICK_KINDS, PICK_PRIORITY, PICK_KIND_RADIUS_SCALE, PICK_DEFAULTS,
  isOccluderKind, clampFadeOpacity, approachOpacity,
  pointInAabb, segmentAabbHit, rayAabbEntry, rayAabbExit,
  createOcclusionFader, createCameraClamp, createTouchPicker, bindPointerPicking,
  createCameraPickingSystem,
} from '../src/dungeon/darkchoco_camera_picking_v48.js';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');

let pass = 0;
let fail = 0;
function check(name, cond, detail) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name + (detail !== undefined ? '  [' + detail + ']' : '')); }
}
const near = (a, b, eps = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;

/* zero-alloc 추적용 THREE 프록시(생성/호출 카운트) */
const allocCount = { n: 0 };
const TrackedTHREE = new Proxy(THREE, {
  get(target, prop) {
    const v = target[prop];
    if (typeof v === 'function' && /^[A-Z]/.test(String(prop))) {
      return new Proxy(v, {
        construct(t, args) { allocCount.n += 1; return Reflect.construct(t, args, t); },
        apply(t, thisArg, args) { allocCount.n += 1; return Reflect.apply(t, thisArg, args); },
      });
    }
    return v;
  },
});

const SOURCE = readFileSync(new URL('../src/dungeon/darkchoco_camera_picking_v48.js', import.meta.url), 'utf8');

function makeMesh(x, y, z, sx = 2, sy = 2, sz = 2, mat) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat || new THREE.MeshStandardMaterial({ color: 0x886644 }));
  m.position.set(x, y, z);
  m.updateMatrixWorld(true);
  return m;
}
function makeCam(px, py, pz, lx = 0, ly = 0, lz = 0, fov = 40, aspect = 390 / 844) {
  const cam = new THREE.PerspectiveCamera(fov, aspect, 0.1, 200);
  cam.position.set(px, py, pz);
  cam.lookAt(lx, ly, lz);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  return cam;
}

/* ════════════════ A. 정적 규율 · 상수 ════════════════ */
check('모듈 ID/버전', MODULE_ID === 'darkchoco_camera_picking_v48' && MODULE_VERSION === '48.0.0');
check('소스: Math.random 없음', !SOURCE.includes('Math.random('));
check('소스: Date.now/performance.now 없음', !SOURCE.includes('Date.now') && !SOURCE.includes('performance.now'));
check('소스: window./document. 직접 접근 없음', !SOURCE.includes('window.') && !SOURCE.includes('document.'));
check('소스: .clone( 호출 없음(재질 clone 폭주 차단)', !SOURCE.includes('.clone('));
check('소스: import 문 없음(THREE 주입식)', !/\bimport\s/.test(SOURCE));
check('소스: require(/eval( 없음', !SOURCE.includes('require(') && !SOURCE.includes('eval('));
check('THREE r147 확인', String(THREE.REVISION) === '147');
check('OCCLUDER_KINDS = roof/wall/pillar/tree', OCCLUDER_KINDS.join(',') === 'roof,wall,pillar,tree');
check('종류별 페이드 opacity 0.25~0.35', OCCLUDER_KINDS.every((k) => OCCLUDER_KIND_OPACITY[k] >= 0.25 && OCCLUDER_KIND_OPACITY[k] <= 0.35));
check('OCCLUSION_DEFAULTS 기본값', OCCLUSION_DEFAULTS.fadeMin === 0.25 && OCCLUSION_DEFAULTS.fadeMax === 0.35 && OCCLUSION_DEFAULTS.fadeSpeed === 9 && OCCLUSION_DEFAULTS.capsuleRadius === 0.65);
check('CAMERA_CLAMP_DEFAULTS 기본값', CAMERA_CLAMP_DEFAULTS.margin === 0.45 && CAMERA_CLAMP_DEFAULTS.floorY === 0.9 && CAMERA_CLAMP_DEFAULTS.springStiffness === 26);
check('PICK_PRIORITY 보스>정예>일반적>NPC>드롭', PICK_PRIORITY.boss > PICK_PRIORITY.elite && PICK_PRIORITY.elite > PICK_PRIORITY.enemy
  && PICK_PRIORITY.enemy > PICK_PRIORITY.npc && PICK_PRIORITY.npc > PICK_PRIORITY.drop);
check('PICK_DEFAULTS 28px · 390px 모바일 기준', PICK_DEFAULTS.pixelRadius === 28 && PICK_DEFAULTS.autoLockOnPick === true && PICK_DEFAULTS.lockDuration === 3);
check('PICK_KINDS 5종', PICK_KINDS.join(',') === 'boss,elite,enemy,npc,drop');

/* ════════════════ B. 순수 함수 ════════════════ */
check('isOccluderKind 허용 4종', ['roof', 'wall', 'pillar', 'tree'].every(isOccluderKind));
check('isOccluderKind 거부(바닥/소품/대문자/빈값)', !isOccluderKind('floor') && !isOccluderKind('prop') && !isOccluderKind('Roof') && !isOccluderKind('') && !isOccluderKind(null));
check('clampFadeOpacity 기본 0.25~0.35', clampFadeOpacity(0.1) === 0.25 && clampFadeOpacity(0.9) === 0.35 && clampFadeOpacity(0.30) === 0.30);
check('clampFadeOpacity 비유한 → 0.30', clampFadeOpacity(NaN) === 0.30 && clampFadeOpacity(undefined) === 0.30);
check('clampFadeOpacity 사용자 범위 반전 안전', clampFadeOpacity(0.5, 0.4, 0.2) === 0.4 || clampFadeOpacity(0.5, 0.4, 0.2) === 0.4);
check('clampFadeOpacity 커스텀 범위', near(clampFadeOpacity(0.5, 0.1, 0.2), 0.2) && near(clampFadeOpacity(0.05, 0.1, 0.2), 0.1));

check('approachOpacity dt=0 유지', approachOpacity(1, 0.3, 9, 0) === 1 && approachOpacity(1, 0.3, 9, -1) === 1);
check('approachOpacity 지수 보간 정확', near(approachOpacity(1, 0.3, 9, 1 / 60), 1 + (0.3 - 1) * (1 - Math.exp(-9 / 60)), 1e-12));
check('approachOpacity 큰 dt → 목표 수렴', near(approachOpacity(1, 0.3, 9, 5), 0.3, 1e-6));
check('approachOpacity 비유한 입력 안전', approachOpacity(NaN, 0.3, 9, 1) === 0.3 && approachOpacity(1, NaN, 9, 1) === 1);
check('approachOpacity fadeSpeed 0 유지', approachOpacity(1, 0.3, 0, 1) === 1);

check('pointInAabb 내부/경계/외부', pointInAabb(0.5, 0.5, 0.5, 0, 0, 0, 1, 1, 1) && pointInAabb(1, 1, 1, 0, 0, 0, 1, 1, 1)
  && !pointInAabb(1.01, 0.5, 0.5, 0, 0, 0, 1, 1, 1));

check('segmentAabbHit 관통 t=0.4', near(segmentAabbHit(0, 0, 0, 0, 0, 10, -1, -1, 4, 1, 1, 6), 0.4));
check('segmentAabbHit 빗나감 -1', segmentAabbHit(0, 0, 0, 0, 0, 10, 5, 5, 4, 6, 6, 6) === -1);
check('segmentAabbHit 시작점 내부 0', segmentAabbHit(0, 0, 0, 0, 0, 10, -1, -1, -1, 1, 1, 1) === 0);
check('segmentAabbHit 뒤쪽 장애물 -1', segmentAabbHit(0, 0, 0, 0, 0, 10, -1, -1, 20, 1, 1, 30) === -1);
check('segmentAabbHit 대상 뒤 상자 -1', segmentAabbHit(0, 0, 0, 0, 0, 5, -1, -1, 5.5, 1, 1, 7) === -1);
check('segmentAabbHit 평행 축 외부 -1', segmentAabbHit(2, 0, 0, 2, 0, 10, -1, -1, 4, 1, 1, 6) === -1);
check('segmentAabbHit 비유한 -1', segmentAabbHit(NaN, 0, 0, 0, 0, 10, -1, -1, 4, 1, 1, 6) === -1);
check('캡슐 여유 반경 0.65 로 근접 통과 감지', segmentAabbHit(0, 0, 0, 0, 0, 10, 0.5, -1, 4, 1.5, 1, 6) === -1
  && segmentAabbHit(0, 0, 0, 0, 0, 10, 0.5 - 0.65, -1, 4, 1.5 + 0.65, 1, 6) > 0);

check('rayAabbEntry 정면 진입 t=3', near(rayAabbEntry(0, 0, 0, 0, 0, 1, -1, -1, 3, 1, 1, 5, 10), 3));
check('rayAabbEntry maxT 밖 -1', rayAabbEntry(0, 0, 0, 0, 0, 1, -1, -1, 3, 1, 1, 5, 2) === -1);
check('rayAabbEntry 시작점 내부 0', rayAabbEntry(0, 0, 0, 0, 0, 1, -1, -1, -1, 1, 1, 1, 10) === 0);
check('rayAabbEntry 평행 외부 -1', rayAabbEntry(0, 5, 0, 0, 0, 1, -1, -1, 3, 1, 1, 5, 10) === -1);
check('rayAabbExit 내부에서 출구 4', near(rayAabbExit(0, 0, 0, 0, 0, 1, -1, -1, -1, 1, 1, 4), 4));
check('rayAabbExit 방향0 -1 / 외부 -1', rayAabbExit(0, 0, 0, 0, 0, 0, -1, -1, -1, 1, 1, 1) === -1 && rayAabbExit(5, 0, 0, 0, 0, 1, -1, -1, -1, 1, 1, 1) === -1);
check('rayAabbExit y 경계가 멀면 x 출구가 먼저', near(rayAabbExit(0, 0, 0, 1, 0.5, 0, -2, -100, -2, 2, 100, 2), 2));

/* ════════════════ C. createOcclusionFader ════════════════ */
{
  let threw = false;
  try { createOcclusionFader(null); } catch (e) { threw = e instanceof TypeError; }
  check('occlusion: THREE 없으면 TypeError(fail-closed)', threw);

  const f = createOcclusionFader(THREE, {});
  check('occlusion: 공개 메서드', typeof f.registerObstacle === 'function' && typeof f.update === 'function' && typeof f.dispose === 'function');

  // 종류 제한 + 재질 비복제(원본 불변 · 페이드 전용 재질 스왑)
  const matWall = new THREE.MeshStandardMaterial({ color: 0x664422 });
  const wall = makeMesh(0, 3, 5, 4, 6, 1, matWall);
  const floor = makeMesh(0, 0, 0, 20, 0.2, 20, new THREE.MeshStandardMaterial());
  check('occlusion: 바닥(floor) 등록 거부', f.registerObstacle(floor, { kind: 'floor' }) === null);
  check('occlusion: kind 누락 거부', f.registerObstacle(wall, {}) === null);
  check('occlusion: 재질 없는 소스 거부', f.registerObstacle({ x: 0, y: 0, z: 0 }, { kind: 'wall', halfSize: 1 }) === null);
  const hWall = f.registerObstacle(wall, { kind: 'wall' });
  check('occlusion: wall 등록 성공 · handle', !!hWall && hWall.kind === 'wall' && hWall.targetOpacity === 0.32);
  check('occlusion: 메시 재질 인스턴스 그대로(복제 없음 · 등록만으로 스왑 없음)', wall.material === matWall && f.materialCount === 1 && f.obstacleCount === 1);
  check('occlusion: 월드 AABB 자동 계산', near(hWall.minX, -2) && near(hWall.maxX, 2) && near(hWall.minY, 0) && near(hWall.maxY, 6) && near(hWall.minZ, 4.5) && near(hWall.maxZ, 5.5));

  // 등록 직후 원본 상태
  check('occlusion: 등록 직후 원본 opacity/transparent/depthWrite', matWall.opacity === 1 && matWall.transparent === false && matWall.depthWrite === true);

  const targets = [{ x: 0, y: 1.15, z: 0 }];
  const cam = { x: 0, y: 12, z: 15 };
  const verBeforeFade = matWall.version;
  const st1 = f.update(1 / 60, cam, targets);
  const fadeWallMat = wall.material;
  check('occlusion: 페이드 시작 → 장애물 전용 페이드 재질로 스왑 · 원본 재질 완전 불변', fadeWallMat !== matWall && matWall.version === verBeforeFade
    && matWall.opacity === 1 && matWall.transparent === false && matWall.depthWrite === true);
  check('occlusion: 페이드 재질은 등록 시 transparent=true · depthWrite=false · needsUpdate 1회 반영(version>=1)', fadeWallMat.transparent === true && fadeWallMat.depthWrite === false && fadeWallMat.version >= 1);
  const exp1 = approachOpacity(1, 0.32, 9, 1 / 60);
  check('occlusion: 시선 차단 → occluding 1 · faded 1', st1.occluding === 1 && st1.fadedMaterials === 1);
  check('occlusion: 첫 프레임 opacity 지수 보간 정확', near(fadeWallMat.opacity, exp1, 1e-9), fadeWallMat.opacity);
  check('occlusion: 페이드 중 transparent=true · depthWrite=false', fadeWallMat.transparent === true && fadeWallMat.depthWrite === false);
  check('occlusion: stats 객체 참조 동일(할당 0 계약)', f.update(1 / 60, cam, targets) === st1);
  for (let i = 0; i < 120; i += 1) f.update(1 / 60, cam, targets);
  check('occlusion: 충분히 지나면 targetOpacity 0.32 로 스냅(0.25~0.35)', fadeWallMat.opacity === 0.32);
  check('occlusion: stats updated 누적', st1.updates === 122 && st1.occluding === 1);

  // 시야 이탈 → 복원
  const away = { x: 20, y: 12, z: 15 };
  const stLeave = f.update(1 / 60, away, targets);
  check('occlusion: 시야 이탈 → occluding 0 · 복원 보간 시작', stLeave.occluding === 0 && fadeWallMat.opacity > 0.32 && fadeWallMat.opacity < 1);
  for (let i = 0; i < 180; i += 1) f.update(1 / 60, away, targets);
  check('occlusion: 복원 완료 → 원본 mesh.material 스왑 해제 · 원본 opacity/transparent/depthWrite 불변', wall.material === matWall && matWall.opacity === 1 && matWall.transparent === false && matWall.depthWrite === true && stLeave.modifiedMaterials === 0 && stLeave.fadedMaterials === 0);
  const fadeVersionBefore = fadeWallMat.version;
  f.update(1 / 60, cam, targets);
  const versionAfterFadeStart = fadeWallMat.version;
  f.update(1 / 60, cam, targets);
  check('occlusion: needsUpdate 는 등록 시 1회뿐(재페이드·매 프레임 폭주 없음)', versionAfterFadeStart === fadeVersionBefore && fadeWallMat.version === fadeVersionBefore && matWall.version === verBeforeFade, fadeWallMat.version + ' vs ' + fadeVersionBefore);

  // 빈 targets · enabled:false → 복원
  f.update(1 / 60, cam, targets); for (let i = 0; i < 80; i += 1) f.update(1 / 60, cam, targets);
  check('occlusion: 다시 차단 → 0.32', wall.material.opacity === 0.32);
  const stEmpty = f.update(1 / 60, cam, []);
  check('occlusion: targets 빈 배열 → 복원 시작', stEmpty.occluding === 0 && wall.material.opacity > 0.32);
  f.update(1 / 60, cam, targets); for (let i = 0; i < 80; i += 1) f.update(1 / 60, cam, targets);
  f.setEnabled(false);
  const stDis = f.update(1 / 60, cam, targets);
  check('occlusion: setEnabled(false) → 복원 시작', stDis.occluding === 0 && wall.material.opacity > 0.32 && f.enabled === false);
  for (let i = 0; i < 180; i += 1) f.update(1 / 60, cam, targets);
  check('occlusion: disabled 복원 완료', wall.material === matWall && matWall.opacity === 1 && matWall.transparent === false);
  f.setEnabled(true);
  f.update(1 / 60, cam, targets); f.update(1 / 60, cam, targets);
  check('occlusion: enabled 복귀 → 다시 페이드', stDis.occluding === 1 && wall.material.opacity < 1);

  // 비유한 입력 무시 · dt 클램프
  f.update(1 / 60, away, targets); for (let i = 0; i < 200; i += 1) f.update(1 / 60, away, targets);
  const stClampA = f.update(5, cam, targets);
  const opAfter5 = wall.material.opacity;
  f.update(1 / 60, away, targets); for (let i = 0; i < 200; i += 1) f.update(1 / 60, away, targets);
  f.update(0.1, cam, targets);
  check('occlusion: dt=5 는 dt=0.1 로 클램프', near(opAfter5, wall.material.opacity, 1e-3) && stClampA.occluding === 1);
  const opBeforeNaN = wall.material.opacity;
  f.update(NaN, cam, targets);
  check('occlusion: dt NaN → 진행 없음', wall.material.opacity === opBeforeNaN);
  const stBadCam = f.update(1 / 60, { x: NaN, y: 0, z: 0 }, targets);
  check('occlusion: 비유한 카메라 → occluding 0 (fail-closed)', stBadCam.occluding === 0);

  // 초점이 장애물 내부면 가리지 않음 · 보이지 않는 메시 제외
  const matIn = new THREE.MeshStandardMaterial();
  const boxIn = makeMesh(0, 1, 0, 2, 2, 2, matIn);
  const hIn = f.registerObstacle(boxIn, { kind: 'pillar' });
  const insideTargets = [{ x: 0, y: 0.5, z: 0 }];
  f.update(1 / 60, { x: 0, y: 12, z: 15 }, insideTargets);
  check('occlusion: 초점이 상자 내부면 그 장애물 제외', hIn.occluding === false && matIn.opacity === 1 && boxIn.material === matIn);
  wall.visible = false;
  f.update(1 / 60, cam, targets);
  check('occlusion: 보이지 않는 메시(visible=false) 제외', hWall.occluding === false);
  wall.visible = true;

  // 파티원 다중 초점: 한 명이라도 가려지면 페이드
  const matRoof = new THREE.MeshStandardMaterial({ opacity: 0.9 });
  const roof = makeMesh(4, 3.5, 4, 3, 1, 3, matRoof);
  const hRoof = f.registerObstacle(roof, { kind: 'roof' });
  check('occlusion: roof 기본 opacity 0.25 · 원본 opacity 0.9 보관', hRoof.targetOpacity === 0.25 && matRoof.opacity === 0.9);
  const partyTargets = [{ x: 0, y: 1.15, z: 0 }, { x: 4, y: 1.15, z: 2 }];
  f.update(1 / 60, { x: 4, y: 12, z: 14 }, partyTargets);
  check('occlusion: 파티원 2번째만 가려도 roof 페이드(원본 0.9 불변 · 페이드 재질만 반투명)', hRoof.occluding === true && roof.material !== matRoof && roof.material.opacity < 0.9 && roof.material.transparent === true && matRoof.opacity === 0.9 && matRoof.transparent === false);
  for (let i = 0; i < 300; i += 1) f.update(1 / 60, { x: 4, y: 12, z: 14 }, partyTargets);
  check('occlusion: roof 원본 0.9 → 0.25 페이드', roof.material.opacity === 0.25);
  for (let i = 0; i < 400; i += 1) f.update(1 / 60, { x: 4, y: 12, z: 14 }, [{ x: 9, y: 1.15, z: 2 }]);
  check('occlusion: roof 이탈 시 원본 0.9 복원 · transparent 원복', roof.material === matRoof && matRoof.opacity === 0.9 && matRoof.transparent === false);

  // 공유 재질 격리(회귀): 같은 재질을 쓰는 등록 장애물 2개 + 미등록 메시 1개(시선 뒤)
  const f2 = createOcclusionFader(THREE, {});
  const sharedMat = new THREE.MeshStandardMaterial({ color: 0x445566 });
  const wallA = makeMesh(0, 3, 5, 4, 6, 1, sharedMat);
  const wallB = makeMesh(6, 3, 8, 4, 6, 1, sharedMat);
  const bystander = makeMesh(0, 3, 30, 4, 6, 1, sharedMat); // 미등록 · 같은 재질
  const hA = f2.registerObstacle(wallA, { kind: 'wall' });
  const hB = f2.registerObstacle(wallB, { kind: 'wall' });
  check('occlusion: 공유 재질 refCount → materialCount 1', f2.materialCount === 1 && f2.obstacleCount === 2);
  check('occlusion: 등록 직후 원본 재질·미등록 메시·두 등록 메시 모두 원본 인스턴스', sharedMat.opacity === 1 && sharedMat.transparent === false && sharedMat.depthWrite === true
    && wallA.material === sharedMat && wallB.material === sharedMat && bystander.material === sharedMat);

  // ① 하나만 시선 차단(카메라 (0,12,20) → 초점 (0,1.15,0) 시선에는 벽 A(x=0)만 걸리고, 벽 B(x=6)는 떨어져 있어 안 걸림)
  const sharedCam = { x: 0, y: 12, z: 20 };
  const sharedTargets = [{ x: 0, y: 1.15, z: 0 }];
  f2.update(1 / 60, sharedCam, sharedTargets);
  check('occlusion: 같은 재질 공유 장애물 중 하나만 차단 → 그 메시만 페이드(다른 등록 장애물·원본 불변)',
    hA.occluding === true && hB.occluding === false
    && wallA.material !== sharedMat && wallA.material.opacity < 1 && wallA.material.transparent === true && wallA.material.depthWrite === false
    && wallB.material === sharedMat && sharedMat.opacity === 1 && sharedMat.transparent === false && sharedMat.depthWrite === true
    && bystander.material === sharedMat);
  for (let i = 0; i < 59; i += 1) f2.update(1 / 60, sharedCam, sharedTargets);
  check('occlusion: 60프레임 뒤 하나만 0.32 · 나머지 등록/미등록 메시 원본 그대로',
    wallA.material.opacity === 0.32 && wallA.material.transparent === true && wallA.material.depthWrite === false
    && wallB.material === sharedMat && bystander.material === sharedMat
    && sharedMat.opacity === 1 && sharedMat.transparent === false && sharedMat.depthWrite === true);
  check('occlusion: 회귀 — 미등록 공유 메시 opacity·transparent·depthWrite 그대로',
    bystander.material.opacity === 1 && bystander.material.transparent === false && bystander.material.depthWrite === true);

  // ② 두 장애물 모두 시선 차단(초점 2명: (0,1.15,0)은 A, (6,1.15,0)은 B) → 각자 전용 페이드 재질로 독립 페이드(서로 다른 인스턴스)
  const bothCam = { x: 0, y: 12, z: 20 };
  const sharedTargetsBoth = [{ x: 0, y: 1.15, z: 0 }, { x: 6, y: 1.15, z: 0 }];
  f2.update(1 / 60, bothCam, sharedTargetsBoth);
  check('occlusion: 두 장애물 모두 차단 → 각자 전용 페이드 재질(서로 다른 인스턴스) · 원본 공유 재질 불변',
    hA.occluding === true && hB.occluding === true
    && wallA.material !== sharedMat && wallB.material !== sharedMat && wallA.material !== wallB.material
    && wallA.material.opacity < 1 && wallB.material.opacity < 1
    && sharedMat.opacity === 1 && sharedMat.transparent === false && sharedMat.depthWrite === true
    && f2.getStats().fadedMaterials === 1);
  for (let i = 0; i < 120; i += 1) f2.update(1 / 60, bothCam, sharedTargetsBoth);
  check('occlusion: 두 장애물 모두 0.32 로 독립 스냅 · 원본 공유 재질은 1 유지', wallA.material.opacity === 0.32 && wallB.material.opacity === 0.32 && sharedMat.opacity === 1);

  // ③ 하나만 unregister → 그 메시는 원본 복원, 남은 장애물은 계속 페이드
  const unregA = f2.unregisterObstacle(hA);
  check('occlusion: 하나만 unregister → 그 메시 원본 복원 · 남은 장애물 페이드 유지 · materialCount 1',
    unregA === true && wallA.material === sharedMat && wallB.material !== sharedMat && wallB.material.opacity === 0.32
    && f2.obstacleCount === 1 && f2.materialCount === 1 && sharedMat.opacity === 1 && sharedMat.transparent === false);
  check('occlusion: 같은 handle 재 unregister → false', f2.unregisterObstacle(hA) === false);
  const statsAfterUnreg = f2.update(1 / 60, bothCam, sharedTargetsBoth);
  check('occlusion: 남은 장애물이 계속 차단', statsAfterUnreg.occluding === 1 && hB.occluding === true && wallB.material.opacity === 0.32);
  check('occlusion: 마지막 unregister → 원본 복원 · materialCount 0', f2.unregisterObstacle(hB) === true && f2.materialCount === 0 && f2.obstacleCount === 0
    && wallB.material === sharedMat && bystander.material === sharedMat
    && sharedMat.opacity === 1 && sharedMat.transparent === false && sharedMat.depthWrite === true);

  // ④ 등록 장애물 계층(자식 메시)은 함께 페이드 · 계층 밖 미등록 메시는 불변
  const f6 = createOcclusionFader(THREE, {});
  const gMat = new THREE.MeshStandardMaterial({ color: 0x778899 });
  const parentMesh = makeMesh(0, 3, 5, 4, 6, 1, gMat);
  const childMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), gMat);
  childMesh.position.set(0, 1, 0); parentMesh.add(childMesh); parentMesh.updateMatrixWorld(true);
  const outsider = makeMesh(0, 3, 30, 2, 2, 2, gMat);
  const hParent = f6.registerObstacle(parentMesh, { kind: 'wall' });
  check('occlusion: 계층 등록 직후 부모·자식·외부 미등록 모두 원본 재질', parentMesh.material === gMat && childMesh.material === gMat && outsider.material === gMat);
  for (let i = 0; i < 60; i += 1) f6.update(1 / 60, cam, targets);
  check('occlusion: 60프레임 뒤 부모·자식만 페이드 재질 · 원본 재질·외부 미등록 메시 불변',
    !!hParent && parentMesh.material !== gMat && parentMesh.material.opacity === 0.32 && childMesh.material === parentMesh.material
    && gMat.opacity === 1 && gMat.transparent === false && gMat.depthWrite === true
    && outsider.material === gMat && outsider.material.opacity === 1 && outsider.material.transparent === false && outsider.material.depthWrite === true);
  f6.unregisterObstacle(hParent);
  check('occlusion: 계층 unregister → 부모·자식 원본 mesh.material 복원', parentMesh.material === gMat && childMesh.material === gMat && gMat.opacity === 1 && gMat.transparent === false && gMat.depthWrite === true);
  f6.dispose();

  // 다중 재질 배열 · 중복 재질 dedupe · 상한
  const mA = new THREE.MeshBasicMaterial({ color: 0x111111 });
  const mB = new THREE.MeshBasicMaterial({ color: 0x222222 });
  const multi = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), [mA, mB]);
  multi.position.set(0, 3, 5); multi.updateMatrixWorld(true);
  const hMulti = f2.registerObstacle(multi, { kind: 'tree' });
  check('occlusion: 재질 배열 2종 등록', !!hMulti && f2.materialCount === 2 && hMulti.materials.length === 2 && hMulti.targetOpacity === 0.33);
  const mC = new THREE.MeshBasicMaterial();
  const hDup = f2.registerObstacle(multi, { kind: 'tree', materials: [mA, mA] });
  check('occlusion: 중복 재질 dedupe', !!hDup && hDup.materials.length === 1 && f2.materialCount === 2);
  f2.dispose();
  check('occlusion: dispose → 재질 전부 복원 · 멱등', mA.opacity === 1 && mB.opacity === 1 && multi.material[0] === mA && multi.material[1] === mB && f2.dispose() === false && f2.disposed === true);
  check('occlusion: dispose 뒤 등록/update 무해', f2.registerObstacle(multi, { kind: 'tree' }) === null && f2.update(0.016, cam, targets).occluding === 0 && f2.setEnabled(true) === false);

  // 상한 · box 등록 · halfSize 등록
  const f3 = createOcclusionFader(THREE, { maxObstacles: 2 });
  const m1 = new THREE.MeshBasicMaterial(), m2 = new THREE.MeshBasicMaterial(), m3 = new THREE.MeshBasicMaterial();
  check('occlusion: maxObstacles 상한 거부', !!f3.registerObstacle({ x: 0, y: 0, z: 5 }, { kind: 'pillar', halfSize: 1, materials: m1 })
    && !!f3.registerObstacle({ x: 0, y: 0, z: 5 }, { kind: 'pillar', materials: m2, box: { minX: -1, minY: -1, minZ: 4, maxX: 1, maxY: 1, maxZ: 6 } })
    && f3.registerObstacle({ x: 0, y: 0, z: 5 }, { kind: 'pillar', halfSize: 1, materials: m3 }) === null);
  check('occlusion: 잘못된 box 거부', f3.registerObstacle({}, { kind: 'wall', materials: new THREE.MeshBasicMaterial(), box: { minX: 1, maxX: 0, minY: 0, maxY: 1, minZ: 0, maxZ: 1 } }) === null);
  f3.dispose();
  check('occlusion: 비메시 box 등록도 원본 재질 불변', m1.opacity === 1 && m1.transparent === false && m2.opacity === 1 && m2.transparent === false);

  // zero-alloc (TrackedTHREE)
  const alloc0 = allocCount.n;
  const ft = createOcclusionFader(TrackedTHREE, {});
  const mT = new THREE.MeshStandardMaterial();
  const wallT = makeMesh(0, 3, 5, 4, 6, 1, mT);
  const hT = ft.registerObstacle(wallT, { kind: 'wall' });
  check('occlusion zero-alloc: 생성·등록에서 THREE 호출 발생(양성 대조)', allocCount.n > alloc0 && !!hT);
  const baseline = allocCount.n;
  const tgT = [{ x: 0, y: 1.15, z: 0 }, { x: 2, y: 1.15, z: 1 }];
  const camA = { x: 0, y: 12, z: 15 }, camB = { x: 20, y: 12, z: 15 };
  for (let i = 0; i < 60; i += 1) {
    ft.update(1 / 60, i % 2 ? camA : camB, tgT);
    if (i % 10 === 0) ft.reset();
  }
  check('occlusion zero-alloc: update 60프레임 THREE 할당 0', allocCount.n === baseline, 'delta=' + (allocCount.n - baseline));
  ft.dispose();

  // 한 장애물씩 순서대로(나무·기둥·지붕·벽 4종 모두)
  const f4 = createOcclusionFader(THREE, {});
  const kindMats = {};
  const kindMeshes = {};
  const kinds = ['tree', 'pillar', 'roof', 'wall'];
  for (let i = 0; i < kinds.length; i += 1) {
    kindMats[kinds[i]] = new THREE.MeshStandardMaterial();
    const msh = makeMesh((i - 1.5) * 4, 3, 5, 3, 3, 1, kindMats[kinds[i]]);
    kindMeshes[kinds[i]] = msh;
    const hh = f4.registerObstacle(msh, { kind: kinds[i] });
    check('occlusion: 4종 등록 ' + kinds[i], !!hh && hh.targetOpacity >= 0.25 && hh.targetOpacity <= 0.35);
  }
  const fourTargets = [{ x: -6, y: 1.15, z: 0 }, { x: -2, y: 1.15, z: 0 }, { x: 2, y: 1.15, z: 0 }, { x: 6, y: 1.15, z: 0 }];
  for (let i = 0; i < 300; i += 1) f4.update(1 / 60, { x: 0, y: 12, z: 15 }, fourTargets);
  check('occlusion: 4종 모두 차단 시 4재질 페이드', f4.getStats().occluding === 4 && f4.getStats().fadedMaterials === 4
    && kinds.every((k) => kindMeshes[k].material !== kindMats[k] && kindMeshes[k].material.opacity >= 0.25 && kindMeshes[k].material.opacity <= 0.35 && kindMats[k].opacity === 1));
  f4.dispose();
  check('occlusion: 4종 dispose 복원', kinds.every((k) => kindMeshes[k].material === kindMats[k] && kindMats[k].opacity === 1 && kindMats[k].transparent === false));
}

/* ════════════════ D. createCameraClamp ════════════════ */
{
  const c = createCameraClamp({});
  const look = { x: 0, y: 2, z: 0 };
  // 외곽 벽: x/z ±10, 원하는 카메라 위치는 (12, 12, 12) → 벽 안쪽 margin 0.45 에서 잘려야 한다.
  check('clamp: setBounds 유효', c.setBounds({ minX: -10, maxX: 10, minZ: -10, maxZ: 10 }) === true);
  check('clamp: setBounds 무효 false', c.setBounds({ minX: 1, maxX: 0, minZ: -1, maxZ: 1 }) === false && c.setBounds(null) === true);
  c.setBounds({ minX: -10, maxX: 10, minZ: -10, maxZ: 10 });
  const desired = { x: 12, y: 12, z: 12 };
  const rr = c.update(0.016, look, desired);
  const base = {
    ok: rr.ok, clamped: rr.clamped, boundaryHit: rr.boundaryHit, floorHit: rr.floorHit,
    x: rr.x, y: rr.y, z: rr.z, dist: rr.dist, targetDist: rr.targetDist,
    dirX: rr.dirX, dirY: rr.dirY, dirZ: rr.dirZ, px: rr.position.x, py: rr.position.y, pz: rr.position.z,
  };
  check('clamp: 첫 프레임 ok · clamped · boundaryHit', base.ok === true && base.clamped === true && base.boundaryHit === true && base.floorHit === false);
  check('clamp: 외곽 벽 margin 안쪽에서 정지', base.x <= 10 - 0.45 + 1e-6 && base.z <= 10 - 0.45 + 1e-6 && base.x >= 9.54 && base.z >= 9.54, base.x + ',' + base.z);
  check('clamp: 방향 단위벡터 · 거리 일관', near(Math.hypot(base.dirX, base.dirY, base.dirZ), 1) && near(base.dist, base.targetDist) && near(base.x, look.x + base.dirX * base.dist) && near(base.z, look.z + base.dirZ * base.dist));
  check('clamp: result.position 동기화', base.px === base.x && base.py === base.y && base.pz === base.z);
  check('clamp: result 객체 재사용', c.update(0.016, look, desired) === rr);

  // 복귀 스프링: 벽에 가려 당겨졌다가 벽 안쪽의 더 먼 desired 로 돌아가면 부드럽게 거리 회복
  const nearDesired = { x: 9, y: 15, z: 9 };
  const rec1 = c.update(0.016, look, nearDesired);
  const rec1Dist = rec1.dist, rec1Desired = rec1.desiredDist, rec1Clamped = rec1.clamped, rec1Recovering = rec1.recovering;
  check('clamp: 막힘 해제 첫 프레임 → 부분 복귀(recovering)', rec1Clamped === true && rec1Recovering === true && rec1Dist > base.dist && rec1Dist < rec1Desired, rec1Dist + ' / ' + rec1Desired);
  let prev = rec1Dist, monotonic = true, overshoot = false;
  for (let i = 0; i < 240; i += 1) {
    const d = c.update(1 / 60, look, nearDesired).dist;
    if (d < prev - 1e-9) monotonic = false;
    if (d > rec1Desired + 1e-9) overshoot = true;
    prev = d;
  }
  const fin = c.update(1 / 60, look, nearDesired);
  const finDist = fin.dist, finDesired = fin.desiredDist, finVel = fin.velocity, finClamped = fin.clamped, finRec = fin.recovering;
  const finX = fin.x, finY = fin.y, finZ = fin.z;
  check('clamp: 스프링 단조 증가 · 오버슈트 없음', monotonic && !overshoot);
  check('clamp: 스프링 복귀 완료(목표 거리 스냅 · velocity 0)', near(finDist, finDesired, 1e-6) && finVel === 0 && finClamped === false && finRec === false);
  check('clamp: 복귀 완료 위치 = desired', near(finX, nearDesired.x) && near(finY, nearDesired.y) && near(finZ, nearDesired.z));

  // 즉시 당김: 멀리 있다가 갑자기 더 가까운 벽면으로 → 같은 프레임에 클램프(관통 0)
  c.reset();
  const far1 = c.update(0.016, look, { x: -5, y: 9, z: 5 });
  const farClamped = far1.clamped, farBH = far1.boundaryHit, farX = far1.x, farZ = far1.z;
  check('clamp: 벽 안쪽 desired 는 클램프 없음', farClamped === false && farBH === false && near(farX, -5) && near(farZ, 5));
  c.reset();
  c.update(0.016, look, desired);
  const beforeDist = c.getState().currentDist;
  const snapToWall = c.update(0.016, look, { x: 20, y: 14, z: 20 });
  const snapDist = snapToWall.dist, snapClamped = snapToWall.clamped, snapVel = snapToWall.velocity, snapX = snapToWall.x, snapZ = snapToWall.z;
  check('clamp: 벽이 더 가까워지면 같은 프레임 즉시 당김', snapClamped === true && snapDist < beforeDist && snapDist <= 15.1 && snapX <= 9.5501 && snapZ <= 9.5501 && snapVel === 0, snapDist + ' x=' + snapX + ' before=' + beforeDist);

  // 바닥 클램프
  c.reset();
  const rFloor = c.update(0.016, { x: 0, y: 5, z: 0 }, { x: 0, y: -10, z: 0 });
  const floorHit = rFloor.floorHit, floorYVal = rFloor.y, floorClamped = rFloor.clamped;
  check('clamp: 바닥(floorY=0.9) 정지', floorHit === true && near(floorYVal, 0.9, 1e-6) && floorClamped === true);

  // 차단체 AABB
  c.reset(); c.setBounds(null); c.clearBlockers();
  const bIdx = c.addBlocker({ minX: -2, minY: 0, minZ: 4, maxX: 2, maxY: 8, maxZ: 6 });
  check('clamp: addBlocker 인덱스 반환 · 잘못된 입력 -1', bIdx === 0 && c.blockerCount === 1 && c.addBlocker({ minX: 1, maxX: 0, minY: 0, maxY: 1, minZ: 0, maxZ: 1 }) === -1 && c.addBlocker(null) === -1);
  const rBlock = c.update(0.016, { x: 0, y: 2, z: 0 }, { x: 0, y: 2, z: 10 });
  const blockDist = rBlock.dist, blockHits = rBlock.blockerHits, blockClamped = rBlock.clamped, blockZ = rBlock.z;
  check('clamp: 차단체 진입 거리에서 정지(margin 포함)', rBlock.ok === true && blockHits === 1 && blockClamped === true && blockZ <= 4 - 0.45 - 0.009 && blockZ >= 3.4, blockZ);
  // 초점이 차단체 팽창 상자 내부면 무시(그 차단체 때문에 더 당기지 않고 스프링 복귀)
  const rInside = c.update(0.016, { x: 0, y: 2, z: 4.5 }, { x: 0, y: 2, z: 10 });
  const insideHits = rInside.blockerHits, insideClamped = rInside.clamped, insideRec = rInside.recovering, insideDist = rInside.dist;
  check('clamp: 초점이 차단체 내부면 그 차단체 무시(복귀 스프링)', insideHits === 0 && insideClamped === true && insideRec === true && insideDist > blockDist);
  // clearBlockers → 복귀
  check('clamp: clearBlockers', c.clearBlockers() === true && c.blockerCount === 0);
  const rClear = c.update(0.016, { x: 0, y: 2, z: 0 }, { x: 0, y: 2, z: 10 });
  const clearClamped = rClear.clamped, clearRec = rClear.recovering, clearDist = rClear.dist;
  check('clamp: 차단체 해제 후 스프링 복귀', clearClamped === true && clearRec === true && clearDist > insideDist);

  // dt=0 복귀 정지
  c.addBlocker({ minX: -2, minY: 0, minZ: 4, maxX: 2, maxY: 8, maxZ: 6 });
  c.reset();
  c.update(0.016, { x: 0, y: 2, z: 0 }, { x: 0, y: 2, z: 10 });
  c.clearBlockers();
  const prev2 = c.update(0.016, { x: 0, y: 2, z: 0 }, { x: 0, y: 2, z: 10 }).dist;
  const rDt0 = c.update(0, { x: 0, y: 2, z: 0 }, { x: 0, y: 2, z: 10 });
  const dt0Dist = rDt0.dist, dt0Clamped = rDt0.clamped, dt0Rec = rDt0.recovering, dt0Target = rDt0.targetDist;
  check('clamp: dt=0 복귀 정지', dt0Rec === false && near(dt0Dist, prev2, 1e-9) && dt0Clamped === true && dt0Target > prev2);

  // dt 클램프(5s → 0.1s)
  const cA = createCameraClamp({}); const cB = createCameraClamp({});
  cA.setBounds({ minX: -10, maxX: 10, minZ: -10, maxZ: 10 }); cB.setBounds({ minX: -10, maxX: 10, minZ: -10, maxZ: 10 });
  cA.update(0.016, look, desired); cB.update(0.016, look, desired);
  const grow = { x: 9, y: 15, z: 9 };
  const da = cA.update(5, look, grow).dist;
  const db = cB.update(0.1, look, grow).dist;
  check('clamp: dt=5 는 dt=0.1 로 클램프', near(da, db, 1e-9), da + ' vs ' + db);
  const rBad = c.update(1 / 60, { x: NaN, y: 0, z: 0 }, desired);
  check('clamp: 비유한 입력 → ok:false fail-closed', rBad.ok === false);
  const rZeroLen = c.update(1 / 60, { x: 1, y: 1, z: 1 }, { x: 1, y: 1, z: 1 });
  check('clamp: 길이 0 → ok:false', rZeroLen.ok === false);

  // addBlocker 상한
  const cMax = createCameraClamp({ maxBlockers: 1 });
  check('clamp: maxBlockers 상한', cMax.addBlocker({ minX: 0, maxX: 1, minY: 0, maxY: 1, minZ: 0, maxZ: 1 }) === 0
    && cMax.addBlocker({ minX: 0, maxX: 1, minY: 0, maxY: 1, minZ: 0, maxZ: 1 }) === -1);

  // zero-alloc: update 반복에도 THREE 호출 없음(순수 산술) · dispose 멱등
  const clampAlloc0 = allocCount.n;
  const cZ = createCameraClamp({});
  cZ.setBounds({ minX: -10, maxX: 10, minZ: -10, maxZ: 10 });
  cZ.addBlocker({ minX: -2, minY: 0, minZ: 4, maxX: 2, maxY: 8, maxZ: 6 });
  for (let i = 0; i < 120; i += 1) cZ.update(1 / 60, look, i % 3 ? desired : { x: 4, y: 9, z: 4 });
  check('clamp zero-alloc: update 120프레임 THREE 할당 0', allocCount.n === clampAlloc0);
  check('clamp: dispose 멱등', cZ.dispose() === true && cZ.dispose() === false && cZ.update(0.016, look, desired).ok === false && cZ.setBounds({ minX: -1, maxX: 1, minZ: -1, maxZ: 1 }) === false);
  c.dispose(); cA.dispose(); cB.dispose(); cMax.dispose();
}

/* ════════════════ E. createTouchPicker ════════════════ */
{
  let threw = false;
  try { createTouchPicker(null); } catch (e) { threw = e instanceof TypeError; }
  check('picker: THREE 없으면 TypeError(fail-closed)', threw);

  const W = 390, H = 844;
  const cam = makeCam(0, 0, 10, 0, 0, 0, 40, W / H);
  const p = createTouchPicker(THREE, { pixelRadius: 28 });
  check('picker: 기본 뷰포트 390×844', p.setViewport(W, H) === true && p.viewport.width === 390 && p.viewport.height === 844);
  check('picker: 잘못된 뷰포트 false', p.setViewport(0, H) === false && p.setViewport(NaN, H) === false && p.viewport.width === 390);

  // 화면 중심 좌표 계산(원점이 정중앙)
  const CX = W / 2, CY = H / 2;
  const f = Math.abs(cam.projectionMatrix.elements[5]);
  const pxPerMeter = (H * 0.5) * f / 10; // depth 10m

  // 후보 등록 검증
  p.beginFrame(cam);
  check('picker: 알 수 없는 kind 거부', p.addCandidate({ id: 'x', kind: 'chest', x: 0, y: 0, z: 0 }) === false);
  check('picker: 비유한 좌표 거부', p.addCandidate({ id: 'x', kind: 'enemy', x: NaN, y: 0, z: 0 }) === false && p.addCandidate({ id: 'x', kind: 'enemy', x: 0, y: 0 }) === false);
  check('picker: 정상 후보 등록', p.addCandidate({ id: 'e1', kind: 'enemy', ref: { hp: 10 }, x: 0, y: 0, z: 0 }) === true && p.candidateCount === 1);
  check('picker: kind normal → enemy 별칭', p.addCandidate({ id: 'e2', kind: 'normal', x: 3, y: 0, z: 0 }) === true && p.getStats().candidates === 2);

  // 28px 확대 히트박스 (385px? 390px 뷰포트)
  p.beginFrame(cam);
  const enemyRef = { id: 'enemyRef' };
  p.addCandidate({ id: 'e1', kind: 'enemy', ref: enemyRef, x: 0, y: 0, z: 0 });
  const rHit = p.pick(CX, CY);
  check('picker: 정중앙 enemy 명중 · screen 경로', rHit.hit === true && rHit.id === 'e1' && rHit.kind === 'enemy' && rHit.ref === enemyRef && rHit.from === 'screen');
  check('picker: enemy 히트박스 = 28px (radius 0)', near(rHit.radiusPx, 28) && near(rHit.sx, CX, 1e-3) && near(rHit.sy, CY, 1e-3) && near(rHit.distancePx, 0, 1e-3));
  const edgeInHit = p.pick(CX + 27, CY).hit;
  const edgeOutHit = p.pick(CX + 29, CY).hit;
  check('picker: 28px 반경 — 27px 안쪽 명중 / 29px 바깥 미스', edgeInHit === true && edgeOutHit === false);
  const edgeExactHit = p.pick(CX + 28, CY).hit;
  check('picker: 정확히 28px 경계 명중(≤)', edgeExactHit === true);

  // 종류별 배율: boss 42 · elite 36.4 · enemy 28 · npc 33.6 · drop 32.2
  const scaleChecks = [['boss', 42], ['elite', 36.4], ['enemy', 28], ['npc', 33.6], ['drop', 32.2]];
  for (const [kind, exp] of scaleChecks) {
    p.beginFrame(cam);
    p.addCandidate({ id: kind, kind, x: 0, y: 0, z: 0 });
    const rr = p.pick(CX, CY);
    const rad = rr.radiusPx, rrHit = rr.hit;
    check('picker: ' + kind + ' 확대 반경 ' + exp + 'px', rrHit === true && near(rad, exp, 1e-6), rad);
    const inHit = p.pick(CX + exp - 0.5, CY).hit;
    const outHit = p.pick(CX + exp + 0.5, CY).hit;
    check('picker: ' + kind + ' 경계 안/밖', inHit === true && outHit === false);
  }

  // 3D radius 원근 투영 픽셀 확대
  p.beginFrame(cam);
  p.addCandidate({ id: 'big', kind: 'enemy', x: 0, y: 0, z: 0, radius: 1.0 });
  const rBig = p.pick(CX, CY);
  const expBig = 28 + 1.0 * pxPerMeter;
  const bigRad = rBig.radiusPx;
  check('picker: 3D radius 1m → 원근 투영 픽셀 가산', near(bigRad, expBig, 1e-6), bigRad + ' vs ' + expBig);
  const bigIn = p.pick(CX + expBig - 2, CY).hit;
  const bigOut = p.pick(CX + expBig + 2, CY).hit;
  check('picker: 확대된 히트박스 안쪽 명중 / 바깥 미스', bigIn === true && bigOut === false);

  // 5단계 우선순위: boss > elite > enemy > npc > drop (거리가 멀어도 우선순위 우선)
  const kinds5 = ['boss', 'elite', 'enemy', 'npc', 'drop'];
  const refs5 = {};
  function addAllFive() {
    p.beginFrame(cam);
    p.addCandidate({ id: 'drop1', kind: 'drop', x: 24 / pxPerMeter, y: 0, z: 0 });
    p.addCandidate({ id: 'npc1', kind: 'npc', x: 18 / pxPerMeter, y: 0, z: 0 });
    p.addCandidate({ id: 'enemy1', kind: 'enemy', x: 12 / pxPerMeter, y: 0, z: 0 });
    p.addCandidate({ id: 'elite1', kind: 'elite', x: 6 / pxPerMeter, y: 0, z: 0 });
    p.addCandidate({ id: 'boss1', kind: 'boss', ref: (refs5.boss = {}), x: 30 / pxPerMeter, y: 0, z: 0 });
  }
  addAllFive();
  check('picker: 최우선 보스 선택(거리 무관)', p.pick(CX, CY).id === 'boss1');
  addAllFive(); p.pick(CX + 30, CY);
  check('picker: 탭 위치 +30px 에서도 보스 우선', p.pick(CX + 30, CY).id === 'boss1');
  p.beginFrame(cam);
  p.addCandidate({ id: 'drop1', kind: 'drop', x: 24 / pxPerMeter, y: 0, z: 0 });
  p.addCandidate({ id: 'npc1', kind: 'npc', x: 18 / pxPerMeter, y: 0, z: 0 });
  p.addCandidate({ id: 'enemy1', kind: 'enemy', x: 12 / pxPerMeter, y: 0, z: 0 });
  p.addCandidate({ id: 'elite1', kind: 'elite', x: 6 / pxPerMeter, y: 0, z: 0 });
  check('picker: 보스 없으면 정예', p.pick(CX, CY).id === 'elite1');
  p.beginFrame(cam);
  p.addCandidate({ id: 'drop1', kind: 'drop', x: 24 / pxPerMeter, y: 0, z: 0 });
  p.addCandidate({ id: 'npc1', kind: 'npc', x: 18 / pxPerMeter, y: 0, z: 0 });
  p.addCandidate({ id: 'enemy1', kind: 'enemy', x: 12 / pxPerMeter, y: 0, z: 0 });
  check('picker: 정예 없으면 일반 적', p.pick(CX, CY).id === 'enemy1');
  p.beginFrame(cam);
  p.addCandidate({ id: 'drop1', kind: 'drop', x: 24 / pxPerMeter, y: 0, z: 0 });
  p.addCandidate({ id: 'npc1', kind: 'npc', x: 18 / pxPerMeter, y: 0, z: 0 });
  check('picker: 일반 적 없으면 NPC', p.pick(CX, CY).id === 'npc1');
  p.beginFrame(cam);
  p.addCandidate({ id: 'drop1', kind: 'drop', x: 24 / pxPerMeter, y: 0, z: 0 });
  check('picker: NPC 없으면 드롭', p.pick(CX, CY).id === 'drop1');

  // 동순위 타이브레이크: 픽셀 거리 최소 → 깊이 최소
  p.beginFrame(cam);
  p.addCandidate({ id: 'far', kind: 'enemy', x: 10 / pxPerMeter, y: 0, z: 0 });
  p.addCandidate({ id: 'nearTap', kind: 'enemy', x: 1 / pxPerMeter, y: 0, z: 0 });
  check('picker: 같은 우선순위 → 탭에 더 가까운 후보', p.pick(CX, CY).id === 'nearTap');
  p.beginFrame(cam);
  p.addCandidate({ id: 'back', kind: 'enemy', x: 0, y: 0, z: -3 }); // 카메라에서 13m
  p.addCandidate({ id: 'front', kind: 'enemy', x: 0, y: 0, z: 3 }); // 카메라에서 7m
  check('picker: 픽셀 거리 같으면 앞쪽(깊이 작은) 후보', p.pick(CX, CY).id === 'front');
  p.beginFrame(cam);
  p.addCandidate({ id: 'first', kind: 'enemy', x: 0, y: 0, z: 0 });
  p.addCandidate({ id: 'second', kind: 'enemy', x: 0, y: 0, z: 0 });
  check('picker: 동일 거리·깊이는 먼저 등록 순', p.pick(CX, CY).id === 'first');

  // 카메라 뒤 후보 미선택
  p.beginFrame(cam);
  p.addCandidate({ id: 'behind', kind: 'boss', x: 0, y: 0, z: 20 });
  const rBehind = p.pick(CX, CY);
  check('picker: 카메라 뒤 후보 무시', rBehind.hit === false);

  // viewport 1280×720 에서도 28px 동일 반경(반경 0 후보)
  p.setViewport(1280, 720);
  const camWide = makeCam(0, 0, 10, 0, 0, 0, 40, 1280 / 720);
  p.beginFrame(camWide);
  p.addCandidate({ id: 'w', kind: 'enemy', x: 0, y: 0, z: 0 });
  const rWide = p.pick(640, 360);
  const wideHit = rWide.hit, wideRad = rWide.radiusPx;
  const wideOut = p.pick(640 + 29, 360).hit;
  check('picker: 1280×720 에서도 28px 반경', wideHit === true && near(wideRad, 28) && wideOut === false);
  p.setViewport(W, H);

  // 레이캐스트 폴백: 화면 중심에서 멀리 떨어진 큰 메시를 탭
  const matMesh = new THREE.MeshBasicMaterial({ color: 0xff0000 });
  const boxMesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 0.5), matMesh);
  boxMesh.position.set(1.6, 0, 0); // 중심 화면 오프셋 1.6m ≈ 185px
  boxMesh.updateMatrixWorld(true);
  p.beginFrame(cam);
  p.addCandidate({ id: 'meshEnemy', kind: 'enemy', ref: boxMesh, mesh: boxMesh, radius: 0 });
  const tapX = Math.round(CX + 0.7 * pxPerMeter); // 박스 왼쪽 면(x=0.6m) 안쪽, 중심에서 ~81px → 화면 반경 28px 밖
  const rRay = p.pick(tapX, CY);
  check('picker: 화면 원 밖 → Raycaster mesh 폴백 명중', rRay.hit === true && rRay.id === 'meshEnemy' && rRay.from === 'raycast', JSON.stringify({ x: tapX, from: rRay.from, hit: rRay.hit }));
  check('picker: 메시 레이캐스트 stats.rayHits 1', p.getStats().rayHits === 1);
  // 화면 공간 히트가 있으면 레이캐스트 미실행
  p.beginFrame(cam);
  p.addCandidate({ id: 'meshEnemy', kind: 'enemy', mesh: boxMesh });
  p.addCandidate({ id: 'centerEnemy', kind: 'enemy', ref: { t: 1 }, x: 0, y: 0, z: 0 });
  const rScreenFirst = p.pick(CX, CY);
  check('picker: 화면 공간 히트 우선(레이캐스트 0)', rScreenFirst.id === 'centerEnemy' && rScreenFirst.from === 'screen' && p.getStats().rayHits === 0);
  // 메시 우선순위(정예 > 일반)
  const eliteMesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 0.5), new THREE.MeshBasicMaterial());
  eliteMesh.position.set(1.6, 0, 0.1); eliteMesh.updateMatrixWorld(true);
  p.beginFrame(cam);
  p.addCandidate({ id: 'meshEnemy', kind: 'enemy', mesh: boxMesh });
  p.addCandidate({ id: 'meshElite', kind: 'elite', mesh: eliteMesh });
  const rRayPri = p.pick(tapX, CY);
  check('picker: 레이캐스트도 우선순위 우선(정예)', rRayPri.id === 'meshElite' && rRayPri.from === 'raycast');
  // 레이캐스트도 빈 곳이면 지면
  p.beginFrame(cam);

  // 지면 교차점(빈 땅 탭) — 카메라가 내려다보는 각도
  const camDown = makeCam(0, 6, 8, 0, 0, 0, 40, W / H);
  p.beginFrame(camDown);
  const rGround = p.pick(CX, CY + 120);
  check('picker: 빈 땅 탭 → 지면 교차점 hit:false · hasGround', rGround.hit === false && rGround.from === 'none' && rGround.hasGround === true && near(rGround.ground.y, 0, 1e-4));
  const pGround = createTouchPicker(THREE, { groundY: 0.5 });
  pGround.setViewport(W, H); pGround.beginFrame(camDown);
  const rGround2 = pGround.pick(CX, CY + 120);
  check('picker: groundY 0.5 반영', rGround2.hasGround === true && near(rGround2.ground.y, 0.5, 1e-4));
  // 하늘(수평선 위) 탭 → 지면 없음
  p.beginFrame(cam);
  const rSky = p.pick(CX, 10);
  check('picker: 지면 교차점 없음 → hasGround false', rSky.hasGround === false);

  // 락온 브리지
  p.beginFrame(cam);
  const lockRef = { name: 'boss-azgorath' };
  p.addCandidate({ id: 'boss', kind: 'boss', ref: lockRef, x: 0, y: 0, z: 0 });
  const rLock = p.pick(CX, CY);
  check('picker: pick 명중 → autoLockOnPick 락온', rLock.hit === true && p.isLockedOn(lockRef) === true && p.getLockInfo().active === true && p.getLockInfo().id === 'boss' && p.getLockInfo().kind === 'boss');
  check('picker: updateLock 유효 유지', p.updateLock(0.5, (ref) => ref === lockRef) === true && near(p.getLockInfo().age, 0.5, 1e-9));
  check('picker: updateLock 1콜 최대 1s 스텝 클램프(1.9s→+1.0s)', p.updateLock(1.9) === true && near(p.getLockInfo().age, 1.5, 1e-9) && near(p.getLockInfo().remaining, 1.5, 1e-6));
  check('picker: updateLock 누적 2.5s 잔여 0.5', p.updateLock(1.0) === true && near(p.getLockInfo().age, 2.5, 1e-9) && near(p.getLockInfo().remaining, 0.5, 1e-6));
  check('picker: lockDuration 3.0s 경과 → 자동 해제(timeout)', p.updateLock(0.6) === false && p.getLockInfo().active === false && p.lastReleaseReason === 'timeout');
  // lockOn(id)
  p.beginFrame(cam); p.addCandidate({ id: 'e9', kind: 'enemy', ref: { n: 9 }, x: 0, y: 0, z: 0 });
  check('picker: lockOn(id) 현재 후보 락온', p.lockOn('e9') === true && p.getLockInfo().id === 'e9' && p.lockOn('없는ID') === false);
  check('picker: isValid 거짓 → 해제(invalid)', p.updateLock(0.1, () => false) === false && p.lastReleaseReason === 'invalid' && p.getLockInfo().active === false);
  p.lockTarget({ x: 1 }, 'npc', 'n1');
  check('picker: lockTarget 직접 락온 · isValid 예외 안전 해제', p.isLockedOn(p.getLockInfo().ref) && p.updateLock(0.1, () => { throw new Error('x'); }) === false && p.lastReleaseReason === 'invalid');
  p.lockTarget({}, 'enemy', 'e');
  check('picker: releaseLock true→false', p.releaseLock() === true && p.releaseLock() === false && p.getLockInfo().active === false);
  p.lockTarget({}, 'enemy', 'e');
  p.beginFrame(cam); p.addCandidate({ id: 'boss', kind: 'boss', ref: {}, x: 0, y: 0, z: 0 });
  p.pick(CX, CY, { lock: false });
  check('picker: pick lock:false 는 자동 락온 안 함(기존 유지)', p.getLockInfo().id === 'e');
  p.releaseLock();
  const pNoAuto = createTouchPicker(THREE, { autoLockOnPick: false });
  pNoAuto.setViewport(W, H); pNoAuto.beginFrame(cam);
  pNoAuto.addCandidate({ id: 'a', kind: 'enemy', ref: {}, x: 0, y: 0, z: 0 });
  pNoAuto.pick(CX, CY);
  check('picker: autoLockOnPick:false → 자동 락온 없음', pNoAuto.getLockInfo().active === false);
  pNoAuto.dispose(); pGround.dispose();

  // overflow
  const pSmall = createTouchPicker(THREE, { maxCandidates: 2 });
  pSmall.beginFrame(cam);
  check('picker: maxCandidates 상한 거부 · overflow 카운트', pSmall.addCandidate({ id: 1, kind: 'enemy', x: 0, y: 0, z: 0 }) === true
    && pSmall.addCandidate({ id: 2, kind: 'enemy', x: 1, y: 0, z: 0 }) === true
    && pSmall.addCandidate({ id: 3, kind: 'enemy', x: 2, y: 0, z: 0 }) === false && pSmall.getStats().overflow === 1);
  pSmall.dispose();

  // stats · result · lockInfo 객체 재사용 + zero-alloc
  p.beginFrame(cam);
  p.addCandidate({ id: 'z', kind: 'enemy', x: 0, y: 0, z: 0 });
  const rA = p.pick(CX, CY);
  const rB = p.pick(CX + 200, 10);
  check('picker: result/stats/lockInfo 재사용 참조 동일', rA === rB && p.getStats() === p.getStats() && p.getLockInfo() === p.getLockInfo());

  const allocBefore = allocCount.n;
  const pt = createTouchPicker(TrackedTHREE, { pixelRadius: 28 });
  pt.setViewport(W, H);
  check('picker zero-alloc: 생성에서 THREE 호출 발생(양성 대조)', allocCount.n > allocBefore);
  const baseP = allocCount.n;
  const refsP = { a: {} };
  for (let i = 0; i < 60; i += 1) {
    pt.beginFrame(cam);
    pt.addCandidate({ id: 'enemy', kind: 'enemy', ref: refsP.a, x: 0, y: 0, z: 0 });
    pt.addCandidate({ id: 'npc', kind: 'npc', x: 2, y: 0, z: 1, radius: 0.4 });
    pt.addCandidate({ id: 'drop', kind: 'drop', x: -2, y: 0, z: 1 });
    pt.pick(CX + (i % 7), CY);
    pt.pick(CX + 250, 30); // 지면 폴백 경로(raycaster.setFromCamera + ray.intersectPlane)
    pt.updateLock(1 / 60, () => true);
  }
  check('picker zero-alloc: 60프레임 피킹(화면+지면 폴백) THREE 할당 0', allocCount.n === baseP, 'delta=' + (allocCount.n - baseP));
  pt.dispose();

  // clear/reset/dispose 멱등
  p.beginFrame(cam); p.addCandidate({ id: 'q', kind: 'enemy', ref: {}, x: 0, y: 0, z: 0 }); p.pick(CX, CY);
  check('picker: clearCandidates', p.clearCandidates() === true && p.candidateCount === 0);
  p.beginFrame(cam); p.addCandidate({ id: 'q', kind: 'enemy', ref: {}, x: 0, y: 0, z: 0 }); p.pick(CX, CY);
  check('picker: reset → 후보/락 해제', p.reset() === true && p.candidateCount === 0 && p.getLockInfo().active === false);
  check('picker: dispose 멱등 · 이후 무해', p.dispose() === true && p.dispose() === false && p.addCandidate({ id: 'x', kind: 'enemy', x: 0, y: 0, z: 0 }) === false
    && p.pick(CX, CY).hit === false && p.updateLock(1) === false && p.setViewport(390, 844) === false && p.beginFrame(cam) === false);
}

/* ════════════════ E-2. bindPointerPicking ════════════════ */
{
  const W = 390, H = 844;
  const cam = makeCam(0, 6, 8, 0, 0, 0, 40, W / H);
  const picker = createTouchPicker(THREE, { pixelRadius: 28 });
  const listeners = {};
  const target = {
    addEventListener(name, fn) { (listeners[name] = listeners[name] || []).push(fn); },
    removeEventListener(name, fn) { const a = listeners[name] || []; const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); },
    getBoundingClientRect() { return { left: 100, top: 50, width: W, height: H }; },
  };
  const hits = [];
  const grounds = [];
  const bind = bindPointerPicking(picker, target, {
    onPick: (res) => hits.push({ id: res.id, from: res.from }),
    onGround: (g) => grounds.push({ x: g.x, y: g.y, z: g.z }),
  });
  check('pointer: 바인딩 성공 · 리스너 3종', !!bind && listeners.pointerdown.length === 1 && listeners.pointerup.length === 1 && listeners.pointercancel.length === 1);
  check('pointer: 잘못된 target/picker → null', bindPointerPicking(picker, {}, {}) === null && bindPointerPicking({}, target) === null);

  const refObj = {};
  picker.beginFrame(cam);
  // 화면 중앙 후보(원점) — target rect 기준 로컬 px = 195, 422 → client 295, 472
  picker.addCandidate({ id: 'goblin', kind: 'enemy', ref: refObj, x: 0, y: 0, z: 0 });
  const fire = (name, ev) => { for (const fn of (listeners[name] || []).slice()) fn(ev); };
  fire('pointerdown', { isPrimary: true, pointerId: 1, clientX: 295, clientY: 472, timeStamp: 1000 });
  fire('pointerup', { pointerId: 1, clientX: 297, clientY: 474, timeStamp: 1080 });
  check('pointer: 짧은 탭(이동 2.8px) → 피킹 콜백', hits.length === 1 && hits[0].id === 'goblin' && hits[0].from === 'screen');
  // 드래그(>12px)는 무시
  fire('pointerdown', { isPrimary: true, pointerId: 2, clientX: 295, clientY: 472, timeStamp: 2000 });
  fire('pointerup', { pointerId: 2, clientX: 320, clientY: 472, timeStamp: 2080 });
  check('pointer: 드래그 25px → 피킹 무시', hits.length === 1);
  // 너무 긴 누름(>400ms) 무시
  fire('pointerdown', { isPrimary: true, pointerId: 3, clientX: 295, clientY: 472, timeStamp: 3000 });
  fire('pointerup', { pointerId: 3, clientX: 295, clientY: 472, timeStamp: 3500 });
  check('pointer: 500ms 롱프레스 → 피킹 무시', hits.length === 1);
  // 빈 땅 → onGround
  fire('pointerdown', { isPrimary: true, pointerId: 4, clientX: 295, clientY: 50 + 600, timeStamp: 4000 });
  fire('pointerup', { pointerId: 4, clientX: 295, clientY: 50 + 600, timeStamp: 4060 });
  check('pointer: 빈 땅 탭 → onGround 콜백', grounds.length === 1 && near(grounds[0].y, 0, 1e-4) && Number.isFinite(grounds[0].x));
  // 비주요 포인터 무시
  fire('pointerdown', { isPrimary: false, pointerId: 5, clientX: 295, clientY: 472, timeStamp: 5000 });
  fire('pointerup', { pointerId: 5, clientX: 295, clientY: 472, timeStamp: 5060 });
  check('pointer: 보조 포인터 무시', hits.length === 1);
  // disconnect
  check('pointer: disconnect → 리스너 제거·멱등', bind.disconnect() === true && bind.disconnect() === false && listeners.pointerdown.length === 0 && listeners.pointerup.length === 0);
  picker.dispose();
}

/* ════════════════ F. 파사드 ════════════════ */
{
  const sys = createCameraPickingSystem(THREE, { occlusion: {}, cameraClamp: {}, pick: {} });
  check('system: 구성 요소 3종', !!sys.occlusion && !!sys.cameraClamp && !!sys.picker && sys.disposed === false);
  check('system: dispose → 전부 해제 · 멱등', sys.dispose() === true && sys.occlusion.disposed === true && sys.cameraClamp.disposed === true && sys.picker.disposed === true && sys.dispose() === false && sys.disposed === true);
}

console.log('\nPASS ' + pass + ' / ' + (pass + fail) + (fail ? ('  FAIL ' + fail) : '  ALL PASS'));
process.exit(fail ? 1 : 0);
