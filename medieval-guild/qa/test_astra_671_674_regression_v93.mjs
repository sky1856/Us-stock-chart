// QA — DOT RED 확인 직결 버그 2건 회귀 단언 (?v=93)
//   #671 (PR #671 · #8015225441): buildV87PostFxInput 의 num(...) || 100 이 effectiveCap=0 을 100 으로 덮어쓰던 버그
//        → 실제 브리지(ControlCapArbiter 연동)에서 effectiveCap 0/10/50/100 별 postFX 권고안이 cap 을 그대로 존중하는지.
//   #674 (PR #674 · #8015428115): V48 잔상·발자국 InstancedMesh setMatrixAt 뒤 instanceMatrix.needsUpdate 누락
//        → 실제 three r147 InstancedMesh 로 push/stamp 후 instanceMatrix.version 이 증가(=GPU 재업로드 조건)하는지.
// 실행: node --experimental-default-type=module medieval-guild/qa/test_astra_671_674_regression_v93.mjs
import { createRequire } from 'node:module';
import { createV49Bridge } from '../src/dungeon/darkchoco_v49_bridge.js';
import { createAfterimageTrail, createFootprintPool } from '../src/dungeon/darkchoco_gpu_particles_v48.js';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');

let pass = 0; const fails = [];
function check(label, cond) { if (cond) pass += 1; else { fails.push(label); console.log('FAIL: ' + label); } }

/* ── #671 — 격리 브리지(실제 THREE r147 · 스텁 렌더러) ─────────────────── */
function makeIsolatedBridge(init = {}) {
  const sc = new THREE.Scene();
  sc.fog = new THREE.FogExp2(0xa6cfe6, 0.0024);
  sc.background = new THREE.Color(0x8fc2e8);
  const cam = new THREE.PerspectiveCamera(40, 16 / 9, 1.0, 220);
  cam.position.set(0, 15.5, 12.5); cam.lookAt(0, 2.5, 0); cam.updateMatrixWorld(true);
  const amb = new THREE.AmbientLight(0x6f79a4, 1.26);
  const hemiL = new THREE.HemisphereLight(0xa6b2d6, 0x4f4242, 1.22);
  const sunL = new THREE.DirectionalLight(0xffe9c8, 0.95);
  sunL.castShadow = true; sunL.position.set(7, 15, 15);
  sc.add(amb, hemiL, sunL);
  const heroM = new THREE.MeshStandardMaterial({ color: 0x888888 });
  const heroR = new THREE.Group();
  heroR.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), heroM));
  sc.add(heroR);
  const rendererS = { shadowMap: { enabled: false }, compile() {}, getContext() { return { fake: true }; } };
  const state = { theme: 'village', capCap: init.capCap != null ? init.capCap : null, capBroken: !!init.capBroken, isMobile: !!init.isMobile };
  const clockState = { t: 0 };
  const hk = {
    now: () => clockState.t,
    isMobile: state.isMobile,
    getTheme: () => state.theme,
    getFloorMaterial: () => heroM,
    getHeroRoot: () => heroR,
    getVillageLights: () => [],
    getPlayer: () => ({ x: 0, z: 0 }),
    getActiveEnemyRoots: () => [],
    getHpRatio: () => 1,
    getBossActive: () => false,
    getScene: () => sc,
    getCamera: () => cam,
    getSunLight: () => sunL,
    getSunDirection: () => [0.45, 0.72, 0.52],
    getWorldScale: () => 1.5,
    getArenaBounds: () => ({ x: 16, z: 12 }),
    isBossFloor: () => false,
    getBossPhase: () => null,
    getEnemies: () => [],
    getPlayerState: () => ({ x: 0, z: 0, facing: { x: 1, z: 0 } }),
    getSceneLights: () => ({ ambient: amb, hemi: hemiL, sun: sunL, fill: sunL }),
    isLowEnd: () => false,
    getViewport: () => ({ width: 1280, height: 720, fovY: Math.PI / 3 }),
    getCapLeases: (leases) => {
      if (state.capBroken) return leases.map((l) => (l.id === 'device-guard' ? Object.assign({}, l, { epoch: 999 }) : l));
      if (state.capCap != null) return leases.map((l) => (l.id === 'device-guard' ? Object.assign({}, l, { cap: state.capCap }) : l));
      return null;
    },
  };
  return { bridge: createV49Bridge(THREE, rendererS, hk), state, clockState };
}
const lastPostfx = (B) => { const d = B.bridge.debug(); return { cap: d.wiring.cap, last: d.v87 && d.v87.postfxBudgetPlan ? d.v87.postfxBudgetPlan.last : null }; };
const allOff = (sel) => Array.isArray(sel) && sel.length === 3 && sel.every((s) => s.off === true);

{
  // 최초 실패(직전 유효 없음) → effectiveCap 0 → postFX 권고안도 cap 0(전부 off · us 0)
  const A = makeIsolatedBridge({ capBroken: true });
  A.bridge.onFloorBuilt('village');
  const { cap, last } = lastPostfx(A);
  check('#671 전제: 초기 cap fallback → effectiveCap === 0', cap.fallback === true && cap.everValid === false && cap.effectiveCap === 0);
  check('#671 수정: effectiveCap 0 → postFX 권고안 selection 전부 off · us 0 (100 으로 덮어쓰지 않음)', !!last && last.ok === true && allOff(last.selection) && last.us === 0 && last.score === 0);
  check('#671 반례(버그였다면): high/low 등 비-off 레벨이 섞이지 않는다', last.selection.every((s) => s.level === 'off' && s.off === true));
  // 복구 → cap 100 → 정상 권고안(비-off 선택 존재)
  A.state.capBroken = false;
  A.bridge.onFloorBuilt('village');
  const r = lastPostfx(A);
  check('#671 복구: effectiveCap 100 → postFX 권고안 비-off 선택(us > 0)', r.cap.effectiveCap === 100 && r.last.ok === true && r.last.us > 0 && r.last.selection.some((s) => s.off === false));
  A.bridge.dispose();
}
{
  // cap 50 (유효 cap) → bloom low(25)·fxaa(50)·grade(50) 허용 · bloom high(100) 제외
  const B = makeIsolatedBridge({ capCap: 50 });
  B.bridge.onFloorBuilt('village');
  const { cap, last } = lastPostfx(B);
  check('#671 cap 50: effectiveCap 50 유지', cap.effectiveCap === 50 && cap.applied === true);
  const bloom = last.selection.find((s) => s.id === 'bloom');
  check('#671 cap 50: bloom high(100) 제외 · cap 초과 레벨 미선택', !!bloom && bloom.level !== 'high' && last.selection.every((s) => s.level !== 'high'));
  B.bridge.dispose();
}
{
  // cap 10 (유효 cap) → 어떤 비-off 레벨(품질 ≥25)도 선택 불가 → 전부 off
  const C = makeIsolatedBridge({ capCap: 10 });
  C.bridge.onFloorBuilt('village');
  const { cap, last } = lastPostfx(C);
  check('#671 cap 10: effectiveCap 10 · 전부 off · us 0', cap.effectiveCap === 10 && allOff(last.selection) && last.us === 0);
  C.bridge.dispose();
}
{
  // cap 0 직접(가장 낮은 유효 정책)에서도 동일 — 하한 보존
  const D = makeIsolatedBridge({ capCap: 0 });
  D.bridge.onFloorBuilt('village');
  const { cap, last } = lastPostfx(D);
  check('#671 cap 0: effectiveCap 0 · 전부 off · us 0', cap.effectiveCap === 0 && allOff(last.selection) && last.us === 0);
  D.bridge.dispose();
}

/* ── #674 — 잔상·발자국 인스턴스 업로드 무효화(needsUpdate) ─────────── */
{
  const trail = createAfterimageTrail(THREE, { capacity: 16 });
  const attr = trail.mesh.instanceMatrix;
  const v0 = attr.version;
  const slot0 = trail.push({ x: 1, y: 0, z: 2, yaw: 0.3, scale: 1, tint: 'dash', life: 0.3, opacity: 0.6 });
  check('#674 잔상: 첫 push 성공(slot 0) · instanceMatrix.version 증가(needsUpdate)', slot0 === 0 && attr.version === v0 + 1);
  const v1 = attr.version;
  const slot1 = trail.push({ x: 3, y: 0, z: 4, yaw: 0.6, scale: 1, tint: 'dodge', life: 0.3, opacity: 0.6 });
  check('#674 잔상: 두 번째 push 도 version 증가(첫 업로드 후 갱신 누락 없음)', slot1 === 1 && attr.version === v1 + 1);
  // "첫 업로드 후" 상태를 모사: GPU 사본 version 이 현재 attribute.version 과 같아진 뒤 새 쓰기 → version 이 더 커져야 재업로드된다.
  let gpuVersion = attr.version; // 렌더 시 업로드 완료
  trail.push({ x: 5, y: 0, z: 6, yaw: 0.1, scale: 1, tint: 'dash', life: 0.3, opacity: 0.6 });
  check('#674 잔상: 업로드 완료 뒤 쓰기도 attribute.version > gpuVersion(재업로드 조건 성립)', attr.version > gpuVersion);
  // 거부된 push 는 version 을 올리지 않는다
  const vr = attr.version;
  const bad = trail.push({ x: NaN, y: 0, z: 0 });
  check('#674 잔상: 잘못된 pose 거부(-1) · version 불변', bad === -1 && attr.version === vr);
  // CPU 행렬은 실제로 쓰였다(회귀 아님 확인)
  check('#674 잔상: CPU instanceMatrix 에 행렬 기록됨(translation z = 2)', Math.abs(attr.array[0 * 16 + 14] - 2) < 1e-6);
  trail.dispose();
}
{
  const fp = createFootprintPool(THREE, { capacity: 64 });
  const attr = fp.mesh.instanceMatrix;
  const v0 = attr.version;
  const s0 = fp.stamp('mud', 1, 0.2, 3, { yaw: 0.1, size: 0.42, strength: 0.6, life: 4.5 });
  check('#674 발자국: stamp 성공(slot 0) · instanceMatrix.version 증가', s0 === 0 && attr.version === v0 + 1);
  const v1 = attr.version;
  const s1 = fp.footstep(2, 0, 4, { surface: 'stone', yaw: 0.4 });
  check('#674 발자국: footstep(stamp 경유) 도 version 증가', s1 === 1 && attr.version === v1 + 1);
  let gpuVersion = attr.version; // 첫 업로드 완료 모사
  fp.stamp('puddle', -1, 0, 2, { life: 1.2 });
  check('#674 발자국: 업로드 완료 뒤 쓰기도 version > gpuVersion', attr.version > gpuVersion);
  const vr = attr.version;
  const bad = fp.stamp('not-a-type', 0, 0, 0);
  check('#674 발자국: 잘못된 타입 거부(-1) · version 불변', bad === -1 && attr.version === vr);
  check('#674 발자국: CPU instanceMatrix 기록됨(translation z = 3)', Math.abs(attr.array[0 * 16 + 14] - 3) < 1e-6);
  fp.dispose();
}
{
  // 두 시스템 모두 인스턴스 업로드 계획(부분 범위)과 함께 쓸 수 있게 addUpdateRange 가 있으면 버전만 올라고 맡긴다(어댑터 테스트와 별개 확인).
  const trail = createAfterimageTrail(THREE, { capacity: 16 });
  check('#674: 대상 속성이 three BufferAttribute(needsUpdate setter 가 version++ 하는지)', typeof trail.mesh.instanceMatrix === 'object' && 'version' in trail.mesh.instanceMatrix);
  trail.dispose();
}

if (fails.length) {
  console.log('\nFAILED ' + fails.length + ' / PASS ' + pass);
  console.log(fails.map((f) => ' - ' + f).join('\n'));
  process.exit(1);
}
console.log('PASS ' + pass + ' checks · ASTRA #671/#674 regression (effectiveCap=0 · instanceMatrix.needsUpdate)');
