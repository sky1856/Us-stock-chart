// test_darkchoco_v85_wiring.js — 《다크 솔트》 다크초코 v4.9 ?v=85 실배선 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_v85_wiring.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) + 스텁 렌더러/씬/카메라로 브리지 실배선을 구동한다.
//  · 검증 항목(v85 배선):
//      1) 초기화: 시각 모듈 6종 생성 ok · features 전부 ok
//      2) 마을 층(onFloorBuilt 'village'):
//           #511 shaderAdapter 'caustics' 슬롯으로 #497 WaterCausticsGroundV49 를 분수대 물 재질 2개에 attach(셰이더 주입·uniform 참조 확인)
//           #497 AmbientLeafAshDriftV49 attach(preset town) · #504 shafts/ripples/barrier 미부착(마을) · #504 phaseAtmosphere 미부착
//           #531 간접광 프로브 생성 → 영웅 재질 fill 등록(emissive>0) · #531 GPU 텍스처 footprint admit · #549 cap 교차(applied)
//           매 프레임: #543 importance planner 실행 · #531 visibility evaluate · #518 broadphase snapshot · #527 CSM plan update · profiler recordFrame
//      3) #543: 400프레임 구동 → indirect 갱신(probeSets 증가) · footprint deadline 이 budget(5) 초과(overBudget>0) 상태에서도 실행(누락 0)
//      4) 전투 이벤트: #518 broadphase traceProjectile 히트·commitHits · #530 melee sweep 히트 · #518 replay record→verify(결정적 해시 일치)
//      5) 보스 층(onFloorBuilt 'abyss' · shadowMap on):
//           #527 CSM attach · cascadeLightMode 'active'(한 번에 1개 라이트만 intensity/castShadow) · 총 intensity == 원래 단일 태양(0.35)
//           기존 V48.sunShadow 라이트 intensity 0 · castShadow false 로 대체(중첩 0) · focusDepth 로 캐스케이드 선택(activeCascade 1)
//           #504 BossPhaseAtmosphereV49 가 #506 sceneAdapter 소유권으로 attach(안개 색 변함) · 보스 페이즈 전환(enrage) → transitions++
//           #497 BossArenaBarrierV49 attach·raise · #504 LightShafts/StepRipples attach
//      6) 마을 복귀: CSM detach·태양 intensity/castShadow 원복 · phase lease release 로 안개 색 복원 · barrier/shafts/ripples detach
//      7) #549/#550 fallback: 누락 lease → fallback=true · applied:[] 규약(cap 미적용·직전 cap 유지) · 진단 기록
//      8) dispose: 부착 패치 전량 원복 · 씬 소유권 0 · 라이트 스왑 원복 · features ok · 멱등 · 씬 왕복(새 브리지) 정상
import { createRequire } from 'node:module';
import { createV49Bridge, V49_BRIDGE_VERSION } from '../src/dungeon/darkchoco_v49_bridge.js';
import { CAUSTICS_PATCH_KEY, CAUSTICS_PROGRAM_KEY } from '../src/dungeon/darkchoco_caustics_embers_barrier_v49.js';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');
if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name); }
}

/* ── 장면/카메라/라이트 스텁 (실제 THREE r147) ── */
let clock = 0;
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xa6cfe6, 0.0024);
scene.background = new THREE.Color(0x8fc2e8);
const camera = new THREE.PerspectiveCamera(40, 16 / 9, 1.0, 220);
camera.position.set(0, 15.5, 12.5);
camera.lookAt(0, 2.5, 0);
camera.updateMatrixWorld(true);

const ambient = new THREE.AmbientLight(0x6f79a4, 1.26);
const hemi = new THREE.HemisphereLight(0xa6b2d6, 0x4f4242, 1.22);
const moon = new THREE.DirectionalLight(0xb6c0f2, 2.28);
const floorFill = new THREE.DirectionalLight(0xffd9b6, 1.28);
floorFill.position.set(7, 15, 15);
const sun = new THREE.DirectionalLight(0xffe9c8, 0.95);
sun.castShadow = true;
scene.add(ambient, hemi, moon, floorFill, sun);

const rendererStub = { shadowMap: { enabled: false }, compile() {}, getContext() { return { fake: true }; } };

/* 마을 분수대 물 재질 2개(캐노니컬 텍스처 포함) + 영웅/적 루트 */
const waterMatA = new THREE.MeshStandardMaterial({ color: 0x4f86aa, emissive: 0x0f3044 });
waterMatA.map = new THREE.DataTexture(new Uint8Array(16), 2, 2);
waterMatA.map.needsUpdate = true;
const waterMatB = new THREE.MeshStandardMaterial({ color: 0x4f86aa, emissive: 0x0f3044 });
waterMatB.map = new THREE.DataTexture(new Uint8Array(64), 4, 4);
waterMatB.map.needsUpdate = true;
const fountainA = new THREE.Mesh(new THREE.CircleGeometry(0.91, 12), waterMatA); fountainA.name = 'TownV48_FountainWater';
const fountainB = new THREE.Mesh(new THREE.CircleGeometry(0.43, 10), waterMatB); fountainB.name = 'TownV48_FountainWaterTop';
scene.add(fountainA, fountainB);

const heroMat = new THREE.MeshStandardMaterial({ color: 0x888888 });
const heroRoot = new THREE.Group();
heroRoot.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), heroMat));
heroRoot.position.set(0, 0, 0);
scene.add(heroRoot);

const enemyMat = new THREE.MeshStandardMaterial({ color: 0x554433 });
const enemyRoot = new THREE.Group();
enemyRoot.add(new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), enemyMat));
enemyRoot.position.set(6, 0, 2.4);
scene.add(enemyRoot);

const hooksState = {
  theme: 'village', bossFloor: false, bossActive: false, bossPhase: null, bossPhaseCb: null,
  enemies: [], player: { x: 0, z: 0, facing: { x: 1, z: 0 } }, capLeases: null,
};
const hooks = {
  now: () => clock,
  isMobile: false,
  getTheme: () => hooksState.theme,
  getFloorMaterial: () => heroMat,
  getHeroRoot: () => heroRoot,
  getVillageLights: () => [],
  getPlayer: () => ({ x: hooksState.player.x, z: hooksState.player.z }),
  getActiveEnemyRoots: () => hooksState.enemies.map((e) => e.root),
  getHpRatio: () => 1,
  getBossActive: () => hooksState.bossActive,
  getScene: () => scene,
  getCamera: () => camera,
  getSunLight: () => sun,
  getSunDirection: () => [0.45, 0.72, 0.52],
  getWorldScale: () => 1.5,
  getArenaBounds: () => ({ x: 16, z: 12 }),
  isBossFloor: () => hooksState.bossFloor,
  getBossPhase: () => hooksState.bossPhase,
  getEnemies: () => hooksState.enemies,
  getPlayerState: () => hooksState.player,
  getSceneLights: () => ({ ambient, hemi, sun: moon, fill: floorFill }),
  isLowEnd: () => false,
  getUalLoader: () => async () => ({ kit: true }),
  getCapLeases: (leases) => (hooksState.capLeases ? hooksState.capLeases(leases) : null),
};
const waterOrigKey = waterMatA.onBeforeCompile;
const waterOrigProgKey = waterMatA.customProgramCacheKey;

const bridge = createV49Bridge(THREE, rendererStub, hooks);

/* ════════════════════ 1. 초기화 ════════════════════ */
{
  const d = bridge.debug();
  check('v85 브리지: 버전 85.0.0 · 모듈 12개', d.version === '85.0.0' && V49_BRIDGE_VERSION === '85.0.0' && bridge.modules.length === 12 && d.disposed === false);
  check('v85 초기 features 전부 ok · 시각 모듈 6종 생성 ok',
    Object.values(d.features).every((f) => f.ok === true)
    && ['caustics', 'drift', 'barrier', 'shafts', 'ripples', 'phaseAtm'].every((k) => d.features[k] && d.features[k].ok === true));
  const created = d.astra.created;
  check('ASTRA 어댑터 11개 생성', Object.values(created).filter(Boolean).length === 11);
}

/* ════════════════════ 2. 마을 층 — 실배선 ════════════════════ */
hooksState.theme = 'village'; hooksState.bossFloor = false; hooksState.bossActive = false; hooksState.bossPhase = null;
bridge.onFloorBuilt('village');
{
  const w = bridge.debug().wiring;
  check('village: caustics define·attach 2물재질(#511 shaderAdapter 경유)', w.caustics.defined === true && w.caustics.attached === 2
    && bridge.debug().astra.stats.shader.attachedPatches === 2);
  check('village: caustics 재질 programKey 에 programKey 포함(새 프로그램 키)', String(waterMatA.customProgramCacheKey()).indexOf(CAUSTICS_PROGRAM_KEY) >= 0 && waterMatA.customProgramCacheKey !== waterOrigProgKey);
  const sh = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
  waterMatA.onBeforeCompile(sh, rendererStub);
  check('village: caustics 셰이더 주입 + uniform 참조 연결', sh.fragmentShader.indexOf('uCaustA') >= 0 && sh.uniforms.uCaustTime !== undefined && sh.uniforms.uCaustA !== undefined);
  check('village: drift 미부착(v84 빛 톤 보존) · shafts/barrier/ripples/phase 미부착',
    w.drift.attached === false && w.drift.preset === null
    && w.shafts.attached === false && w.barrier.attached === false && w.ripples.attached === false && w.phase.attached === false);
  check('village: CSM 은 그림자 패스 off 라 미부착(계획만)', w.csm.attached === false && bridge.debug().astra.created.csmShadow !== null);
  check('village: 간접광 프로브 생성 · footprint admit · cap applied(true)',
    w.indirect.probeSets >= 1 && w.footprint.scanned >= 2 && w.footprint.admitted >= 2 && w.cap.calls === 1 && w.cap.applied === true && w.cap.fallback === false && w.cap.cap === 100);
}

/* ════════════════════ 3. 프레임 루프 (400프레임) ════════════════════ */
let overBudgetSeen = 0;
let deadlineExecutedUnderOverBudget = false;
let scansBefore = bridge.debug().wiring.footprint.scans;
for (let i = 0; i < 400; i += 1) {
  clock += 16;
  bridge.update(0.016);
  const w = bridge.debug().wiring;
  if (w.importance.overBudget > 0) {
    overBudgetSeen += 1;
    if (w.footprint.scans > scansBefore) deadlineExecutedUnderOverBudget = true;
  }
  scansBefore = w.footprint.scans;
}
{
  const d = bridge.debug();
  const w = d.wiring;
  check('프레임 루프: updates 400 · caustics/drift/csm/profiler 카운트 > 0',
    d.updates === 400 && w.caustics.updates === 400 && w.drift.updates === 400 && w.csm.updates === 400 && w.stream.profilerFrames === 400);
  check('프레임 루프: visibility evaluate(격프레임) · broadphase snapshot 카운트 > 0',
    w.visibility.evaluated >= 190 && w.combat.snapshots >= 400);
  check('#543 importance: 400프레임 실행 · indirect 갱신 · footprint deadline overBudget 에서도 실행',
    w.importance.runs === 400 && w.indirect.probeSets >= 4 && w.importance.overBudgetFrames >= 1 && overBudgetSeen >= 1
    && deadlineExecutedUnderOverBudget === true && w.footprint.scans >= 2);
  check('간접광: 영웅 재질 fill 등록(emissive > 0) · 프로브 샘플 존재',
    w.indirect.materials === 1 && w.indirect.materialRegs === 1 && heroMat.emissive.r > 0 && w.indirect.lastSample && w.indirect.lastSample.length === 3);
  check('프레임 루프 후 features 전부 ok · lastErr null', Object.values(d.features).every((f) => f.ok === true) && d.lastErr === null);
}

/* ════════════════════ 4. 전투 이벤트 — broadphase · melee · replay ════════════════════ */
{
  // 영웅 앞(월드 1.8, 0, 0)에 적 배치 → 액터/가시성/근접 표적 등록
  enemyRoot.position.set(1.8, 0, 0);
  hooksState.enemies = [{ id: 'e1', root: enemyRoot, radius: 0.6, height: 1.8, boss: false }];
  clock += 16; bridge.update(0.016);
  clock += 16; bridge.update(0.016); // even frame → visibility evaluate
  let w = bridge.debug().wiring;
  check('적 등장: 전투 액터(영웅+적) · 근접 표적 · 가시성 표적 등록',
    w.combat.actors === 2 && w.melee.targets === 1 && w.visibility.targets === 1 && w.visibility.evaluated >= 191);

  // 투사체 1틱(월드 3→9.75, z=2.4 = 적 위치 6,2.4 통과) → traceProjectile 히트·commit
  enemyRoot.position.set(6, 0, 2.4);
  clock += 16; bridge.update(0.016);
  const pres = bridge.onProjectileStep({ x0: 2.0, z0: 1.6, x1: 6.5, z1: 1.6, radius: 0.12 });
  w = bridge.debug().wiring;
  check('broadphase: 프로젝트 이동 선분 trace 히트·commitHits', pres !== null && pres.hitCount >= 1 && w.combat.traces === 1 && w.combat.traceHits >= 1 && w.combat.commits >= 1 && w.combat.committedHits >= 1);

  // 근접 스윙: 적을 영웅 앞(월드 1.8,0,0) → tip 1.98 안에 들어옴
  enemyRoot.position.set(1.8, 0, 0);
  clock += 16; bridge.update(0.016);
  const mres = bridge.onMeleeSwing({ skillId: 'attack', reach: 2.4, cone: 0.6, facing: { x: 1, z: 0 } });
  w = bridge.debug().wiring;
  check('melee CCD: 휘두르기 캡슐 sweep 히트·best 기록', mres !== null && mres.hitCount >= 1 && w.melee.swings === 1 && w.melee.sweeps === 1 && w.melee.hits >= 1 && w.melee.lastBest && w.melee.lastBest.targetId === 'en:e1');
  const miss = bridge.onMeleeSwing({ skillId: 'attack', reach: 2.4, cone: 0.6, facing: { x: -1, z: 0 } });
  check('melee CCD: 반대 방향은 미적중(거짓 양성 없음)', miss === null && bridge.debug().wiring.melee.hits === w.melee.hits);

  // 리플레이: 실제 피격 16건 → record→verify
  for (let i = 0; i < 16; i += 1) bridge.onCombatHit({ dir: { x: 1, z: 0 }, power: 0.6, targetRoot: enemyRoot, targetId: 'en:e1', dmg: 10 + i, crit: i % 2 === 0 });
  w = bridge.debug().wiring;
  check('replay(#518): 피격 16건 → record 1 · verify ok · 해시 일치',
    w.replay.events === 16 && w.replay.records === 1 && w.replay.okVerifies === 1 && w.replay.last && w.replay.last.ok === true && w.replay.last.ticks === 16 && /^[0-9a-f]{8}$/.test(w.replay.last.lastHash));

  // 적 퇴장 → 액터·표적 해제 + 처치 입력
  bridge.onEnemyRemoved(enemyRoot, 'e1');
  hooksState.enemies = [];
  check('적 퇴장: 액터 해제 · 처치 리플레이 입력 추가', bridge.debug().wiring.combat.actors === 1 && bridge.debug().wiring.melee.targets === 0 && bridge.debug().wiring.replay.pending === 1);
}

/* ════════════════════ 5. 보스 층 — CSM · 페이즈 대기 · 결계 · 빛줄기/물결 ════════════════════ */
{
  const fogBefore = scene.fog.color.clone();
  const skyBefore = scene.background.clone();
  hooksState.theme = 'abyss'; hooksState.bossFloor = true; hooksState.bossActive = true; hooksState.bossPhase = 'phase1';
  rendererStub.shadowMap.enabled = true;
  sun.intensity = 0.35; sun.castShadow = true;
  bridge.onFloorBuilt('abyss');
  let w = bridge.debug().wiring;
  check('abyss: caustics 해제 · shafts/ripples/barrier/phase/drift attach',
    w.caustics.attached === 0 && waterMatA.onBeforeCompile === waterOrigKey && w.shafts.attached === true && w.shafts.preset === 'catacomb'
    && w.ripples.attached === true && w.barrier.attached === true && w.barrier.raised === true && w.phase.attached === true
    && w.drift.attached === true && w.drift.preset === 'abyss');
  check('abyss: #506 sceneAdapter 소유권 클레임(활성 lease 1) · 안개 색 변경', bridge.debug().astra.stats.scene.granted === 1 && bridge.debug().astra.stats.scene.activeLeases === 1
    && scene.fog.color.getHex() !== fogBefore.getHex());
  check('abyss: #527 CSM attach · 기존 태양 라이트 끔(intensity 0 · castShadow false)',
    w.csm.attached === true && sun.intensity === 0 && sun.castShadow === false && bridge.debug().astra.stats.csm.attached === true);

  clock += 16; bridge.update(0.016);
  w = bridge.debug().wiring;
  const sumI = (w.csm.lastIntensities || []).reduce((a, b) => a + b, 0);
  const nonZero = (w.csm.lastIntensities || []).filter((v) => v > 0).length;
  const casting = (w.csm.lastShadowCasting || []).filter((v) => v === true).length;
  check('abyss CSM: active 모드 — 한 번에 라이트 1개만 intensity·castShadow · 총 intensity == 단일 태양(0.35)',
    w.csm.activeCascade === 1 && nonZero === 1 && casting === 1 && Math.abs(sumI - 0.35) < 1e-6 && Math.abs(w.csm.lastTotalIntensity - 0.35) < 1e-6
    && bridge.debug().astra.stats.csm.cascadeLightMode === 'active');

  // 보스 페이즈 전환 → phaseAtmosphere setPhase
  hooksState.bossPhase = 'enrage';
  clock += 16; bridge.update(0.016);
  check('abyss: 보스 페이즈 enrage → phaseAtmosphere 전환 1회', bridge.debug().wiring.phase.transitions === 1 && bridge.debug().wiring.phase.phase === 'enrage');

  // 보스 비활성 → barrier lower
  hooksState.bossActive = false;
  clock += 16; bridge.update(0.016);
  check('abyss: 보스 비활성 → barrier lower 트리거', bridge.debug().wiring.barrier.phase === 'lowering');

  // 마을 복귀 — CSM/페이즈/결계/빛줄기/물결 원복
  hooksState.theme = 'village'; hooksState.bossFloor = false; hooksState.bossActive = false; hooksState.bossPhase = null;
  rendererStub.shadowMap.enabled = false;
  sun.intensity = 0.95; // 호스트 applyThemeEnvV48 이 테마 밝기를 먼저 넣는 순서를 재현
  bridge.onFloorBuilt('village');
  w = bridge.debug().wiring;
  check('village 복귀: CSM detach · 태양 intensity(0.95)/castShadow 원복', w.csm.attached === false && sun.intensity === 0.95 && sun.castShadow === true);
  check('village 복귀: phase lease 반납 → 안개·하늘 원복 · 소유권 active 0',
    w.phase.attached === false && scene.fog.color.getHex() === fogBefore.getHex() && scene.background.getHex() === skyBefore.getHex()
    && bridge.debug().astra.stats.scene.activeLeases === 0);
  check('village 복귀: barrier/shafts/ripples/drift detach · caustics 재부착', w.barrier.attached === false && w.shafts.attached === false && w.ripples.attached === false && w.drift.attached === false && w.caustics.attached === 2);
}

/* ════════════════════ 6. #549/#550 ControlCap fallback 규약 ════════════════════ */
{
  // device-guard(required) lease 누락 + 잘못된 epoch → fallback=true · applied:[] · cap 미적용
  hooksState.capLeases = (leases) => leases.map((l) => (l.id === 'device-guard' ? Object.assign({}, l, { epoch: 999 }) : l));
  bridge.onFloorBuilt('village');
  let w = bridge.debug().wiring;
  check('#549 fallback: fallback=true · applied:[] · cap 미적용(직전 100 유지) · 진단 기록',
    w.cap.fallback === true && w.cap.applied === false && w.cap.cap === 100 && w.cap.last.fallback === true && w.cap.last.applied.length === 0
    && w.cap.last.issues.length === 0 && w.cap.last.missing.indexOf('device-guard') >= 0 && w.cap.fallbackCount >= 1);
  hooksState.capLeases = null;
  bridge.onFloorBuilt('village');
  w = bridge.debug().wiring;
  check('#549 정상: fallback 해제 · applied 2개(device-guard:100 · frame-budget:100)', w.cap.fallback === false && w.cap.applied === true && w.cap.last.applied.length === 2);
}

/* ════════════════════ 7. dispose 원복·누수 0 · 씬 왕복 ════════════════════ */
{
  const rep = bridge.dispose();
  const d = bridge.debug();
  check('dispose: 패치 전량 원복(물·영웅 재질 훅 · 간접광 emissive) · 셰이더 패치 잔존 0',
    rep.disposed === true && waterMatA.onBeforeCompile === waterOrigKey && waterMatA.customProgramCacheKey === waterOrigProgKey
    && heroMat.onBeforeCompile === THREE.MeshStandardMaterial.prototype.onBeforeCompile
    && bridge.debug().astra.stats.shader.attachedPatches === 0 && heroMat.emissive.r === 0 && heroMat.emissive.g === 0 && heroMat.emissive.b === 0);
  check('dispose: features 전부 ok · 마지막 히트 없음 · 멱등', Object.values(d.features).every((f) => f.ok === true) && d.lastErr === null && bridge.dispose().already === true);
  check('dispose: 씬 소유권·액터·표적 정리', bridge.debug().astra.stats.scene.activeLeases === 0 && bridge.debug().astra.stats.broadphase.activeActors === 0
    && bridge.debug().astra.stats.melee.hits >= 1 && d.wiring.combat.actors === 0);

  // 씬 왕복 — 새 브리지
  hooksState.theme = 'village';
  const bridge2 = createV49Bridge(THREE, rendererStub, hooks);
  bridge2.onFloorBuilt('village');
  clock += 16; bridge2.update(0.016);
  const d2 = bridge2.debug();
  check('씬 왕복(새 브리지): caustics 재부착 · features ok · 에러 0',
    d2.wiring.caustics.attached === 2 && d2.lastErr === null && Object.values(d2.features).every((f) => f.ok === true));
  const rep2 = bridge2.dispose();
  check('씬 왕복 dispose: 훅 원복 · 오류 0', rep2.disposed === true && waterMatA.onBeforeCompile === waterOrigKey
    && Object.values(bridge2.debug().features).every((f) => f.ok === true));
}

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — PASS ' + pass + ' / FAIL ' + fail);
process.exit(fail === 0 ? 0 : 1);
