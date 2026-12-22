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
import { createV49Bridge, V49_BRIDGE_VERSION, classifyIndirectUpdateAllResult } from '../src/dungeon/darkchoco_v49_bridge.js';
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
  // ── DOT REVIEW #7956323595 ② — hostFrame(호스트 프레임 간격/p95) ↔ bridgeCpu(브리지 내부 CPU) 분리 계측 ──
  check('DOT② 프레임 계측 분리: hostFrame(label·p95 16ms·overBudget 0·count 240) vs bridgeCpu 별도 라벨(count 240 · 400표본 창)',
    w.stream.hostFrame && w.stream.hostFrame.label === 'hostFrame' && w.stream.hostFrame.count === 240 && w.stream.hostFrame.p95 === 16
    && w.stream.hostFrame.overBudget === 0 && w.stream.bridgeCpu && w.stream.bridgeCpu.count === 240 && w.stream.bridgeCpuMs === 0
    && w.stream.hostFrameMs === 16 && w.stream.hostFrameSource === 'updateGap' && w.stream.labels === 2);
  // ── DOT REVIEW #7956323595 ① — arbitrateCap 주기 실행(층 진입 외 update 에서 24프레임 주기) ──
  check('DOT① 주기 실행: 400프레임 동안 periodicCalls 16회 · cap 100 유지(hostFrame 16ms ≤ 16.667 → frame-budget 100, hostFrame.p95 기준)',
    w.cap.periodicCalls === 16 && w.cap.calls === 1 + w.cap.periodicCalls && w.cap.effectiveCap === 100 && w.cap.optionalEnabled === true
    && w.cap.lastBasis && w.cap.lastBasis.basis === 'hostFrame.p95' && w.cap.lastBasis.frameBudgetCap === 100 && w.cap.lastBasis.hostFrameP95 === 16);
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
  check('DOT① 유효→fallback 유지: 직전 유효 정책(100 · 선택 연출 on) 그대로 — effectiveCap 100 · optionalEnabled true · holds >= 1 · last.hold true',
    w.cap.everValid === true && w.cap.lastValidCap === 100 && w.cap.effectiveCap === 100 && w.cap.optionalEnabled === true
    && w.cap.holds >= 1 && w.cap.last.hold === true && w.cap.last.effectiveCap === 100 && w.cap.last.optionalEnabled === true);
  hooksState.capLeases = null;
  bridge.onFloorBuilt('village');
  w = bridge.debug().wiring;
  check('#549 정상: fallback 해제 · applied 2개(device-guard:100 · frame-budget:100)', w.cap.fallback === false && w.cap.applied === true && w.cap.last.applied.length === 2);
  check('DOT① 복구 전환: fallback 해제 → cap 100 적용 · 선택 연출 on · recoveries >= 1',
    w.cap.recoveries >= 1 && w.cap.effectiveCap === 100 && w.cap.optionalEnabled === true && w.drift.enabled === true && w.shafts.enabled === true);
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

/* ════════════════════ 8. DOT REVIEW #7956323595 회귀 ════════════════════
   · ① cap 최초 실패(최소 품질) / 유효→fallback 유지 / 복구 전환 / 주기 실행 + 히스테리시스(단발 스파이크 무시 · 2회 연속 유지 적용 · 25~35 대역)
   · ② hostFrame ↔ bridgeCpu 분리(브리지 내부 CPU 가 높아도 cap 오판 없음 · hostFrame p95 초과 시에만 frame-budget 70)
   · ③ #543 refreshIndirect/rescanFootprint 실패 시 lastRefresh 미연장 → 다음 프레임 재시도 · 성공 시에만 갱신 · 64개 표본 partialSample:true */
function makeIsolatedBridge() {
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
  const state = { theme: 'village', capCap: null, capBroken: false, lightsOk: true, sceneObj: sc, hostFrameMs: null, hostP95: null };
  const clockState = { t: 0, stepPerNow: 0 };
  const hk = {
    now: () => { const v = clockState.t; clockState.t += clockState.stepPerNow; return v; },
    isMobile: false,
    getTheme: () => state.theme,
    getFloorMaterial: () => heroM,
    getHeroRoot: () => heroR,
    getVillageLights: () => [],
    getPlayer: () => ({ x: 0, z: 0 }),
    getActiveEnemyRoots: () => [],
    getHpRatio: () => 1,
    getBossActive: () => false,
    getScene: () => state.sceneObj,
    getCamera: () => cam,
    getSunLight: () => sunL,
    getSunDirection: () => [0.45, 0.72, 0.52],
    getWorldScale: () => 1.5,
    getArenaBounds: () => ({ x: 16, z: 12 }),
    isBossFloor: () => false,
    getBossPhase: () => null,
    getEnemies: () => [],
    getPlayerState: () => ({ x: 0, z: 0, facing: { x: 1, z: 0 } }),
    getSceneLights: () => (state.lightsOk ? { ambient: amb, hemi: hemiL, sun: sunL, fill: sunL } : null),
    isLowEnd: () => false,
    getHostFrameStats: () => (state.hostFrameMs != null ? { frameMs: state.hostFrameMs, p95Ms: state.hostP95, tier: null } : null),
    getCapLeases: (leases) => {
      if (state.capBroken) return leases.map((l) => (l.id === 'device-guard' ? Object.assign({}, l, { epoch: 999 }) : l));
      if (state.capCap != null) return leases.map((l) => (l.id === 'device-guard' ? Object.assign({}, l, { cap: state.capCap }) : l));
      return null;
    },
  };
  return { bridge: createV49Bridge(THREE, rendererS, hk), state, clockState, scene: sc, heroMat: heroM };
}
function stepIso(B, n, dtMs = 16) {
  for (let i = 0; i < n; i += 1) { B.clockState.t += dtMs; B.bridge.update(dtMs / 1000); }
}
function runPolls(B, n, dtMs = 16) {
  const start = B.bridge.debug().wiring.cap.periodicCalls;
  let guard = 0;
  while (B.bridge.debug().wiring.cap.periodicCalls < start + n && guard < 4000) { B.clockState.t += dtMs; B.bridge.update(dtMs / 1000); guard += 1; }
  return guard;
}

/* 8-1. ①① 최초 실패 → 최소 품질 폴백 → 복구 */
{
  const A = makeIsolatedBridge();
  A.state.capBroken = true;
  A.bridge.onFloorBuilt('village');
  let w = A.bridge.debug().wiring;
  check('회귀①-a 최초 실패(직전 유효 없음): fallback · applied:[] · 최소 품질 폴백(effectiveCap 0 · 선택 연출 off · 실제 모듈 enabled=false)',
    w.cap.fallback === true && w.cap.applied === false && w.cap.everValid === false && w.cap.initialFallbacks === 1
    && w.cap.effectiveCap === 0 && w.cap.optionalEnabled === false && w.cap.lastValidCap === null
    && w.drift.enabled === false && w.shafts.enabled === false);
  A.state.capBroken = false;
  A.bridge.onFloorBuilt('village');
  w = A.bridge.debug().wiring;
  check('회귀①-b 초기 실패 후 복구: cap 100 적용 · fallback 해제 · 선택 연출 on · recoveries 1',
    w.cap.fallback === false && w.cap.applied === true && w.cap.everValid === true && w.cap.effectiveCap === 100
    && w.cap.optionalEnabled === true && w.cap.recoveries === 1 && w.drift.enabled === true && w.shafts.enabled === true);
  A.bridge.dispose();
}

/* 8-2. ① DOT 반례 — 유효 cap=10 → drift off → 다음 필수 lease 누락(fallback) → 저장 cap=10 · 선택 연출 유지 */
{
  const B = makeIsolatedBridge();
  B.state.capCap = 10;
  B.bridge.onFloorBuilt('village');
  let w = B.bridge.debug().wiring;
  check('회귀①-c 유효 cap=10 적용: cap 10 · effectiveCap 10 · 선택 연출 off(실제 drift/shafts enabled=false)',
    w.cap.fallback === false && w.cap.applied === true && w.cap.cap === 10 && w.cap.effectiveCap === 10 && w.cap.optionalEnabled === false
    && w.drift.enabled === false && w.shafts.enabled === false);
  B.state.capBroken = true;
  B.bridge.onFloorBuilt('village');
  w = B.bridge.debug().wiring;
  check('회귀①-d DOT 반례: 유효 10 → fallback — applied:[] · cap 미적용 · 실제 효과는 직전 유효 정책 그대로(effectiveCap 10 · 선택 연출 off 유지, 켜지지 않음)',
    w.cap.fallback === true && w.cap.applied === false && w.cap.last.applied.length === 0 && w.cap.cap === 10
    && w.cap.effectiveCap === 10 && w.cap.optionalEnabled === false && w.cap.holds >= 1
    && w.drift.enabled === false && w.shafts.enabled === false);
  B.state.capBroken = false; B.state.capCap = null;
  B.bridge.onFloorBuilt('village');
  w = B.bridge.debug().wiring;
  check('회귀①-e 복구 전환: fallback 해제 · cap 100 적용 · 선택 연출 on · recoveries 1 · fallbackCount 1',
    w.cap.fallback === false && w.cap.applied === true && w.cap.cap === 100 && w.cap.effectiveCap === 100 && w.cap.optionalEnabled === true
    && w.cap.recoveries === 1 && w.cap.fallbackCount === 1 && w.drift.enabled === true && w.shafts.enabled === true);
  B.bridge.dispose();
}

/* 8-3. ① 주기 실행 + 히스테리시스 — 단발 스파이크 무시 · 2회 연속 유지 적용 · 25~35 대역 */
{
  const C = makeIsolatedBridge();
  C.bridge.onFloorBuilt('village');
  let w = C.bridge.debug().wiring;
  check('회귀①-f 초기 정상(force): cap 100 · 선택 연출 on · periodicCalls 0',
    w.cap.calls === 1 && w.cap.periodicCalls === 0 && w.cap.effectiveCap === 100 && w.cap.optionalEnabled === true && w.drift.enabled === true);
  // 단발 스파이크 cap 20 → 한 번의 poll 뒤 100 복귀: 적용 안 됨(pending 1 → 리셋)
  C.state.capCap = 20;
  runPolls(C, 1);
  w = C.bridge.debug().wiring;
  const spikePending = w.cap.pending && w.cap.pending.cap === 20 && w.cap.pendingCount === 1 && w.cap.effectiveCap === 100 && w.cap.optionalEnabled === true && w.cap.capChanges === 0;
  C.state.capCap = 100;
  runPolls(C, 1);
  w = C.bridge.debug().wiring;
  check('회귀①-g 히스테리시스(단발 스파이크): cap 20 1회 poll → pending 1 미적용 · 다음 poll 100 복귀 → 리셋(변경 0 · 선택 연출 유지)',
    spikePending && w.cap.pending === null && w.cap.pendingCount === 0 && w.cap.effectiveCap === 100 && w.cap.optionalEnabled === true
    && w.cap.capChanges === 0 && w.cap.optionalToggles === 0 && w.cap.periodicCalls === 2);
  // 2회 연속 cap 20 → 적용(선택 연출 off)
  C.state.capCap = 20;
  runPolls(C, 1);
  const after1 = C.bridge.debug().wiring.cap;
  runPolls(C, 1);
  w = C.bridge.debug().wiring;
  check('회귀①-h 히스테리시스(2회 연속): cap 20 2회 연속 poll → 적용(effectiveCap 20 · 선택 연출 off · drift/shafts 실제 enabled=false)',
    after1.pendingCount === 1 && after1.effectiveCap === 100 && w.cap.effectiveCap === 20 && w.cap.optionalEnabled === false
    && w.cap.capChanges === 1 && w.cap.optionalToggles === 1 && w.drift.enabled === false && w.shafts.enabled === false);
  // 대역(25~35): 꺼진 상태에서 cap 30 → cap 은 적용되지만 선택 연출은 여전히 off(>=35 이어야 켜짐)
  C.state.capCap = 30;
  runPolls(C, 2);
  w = C.bridge.debug().wiring;
  const bandOk = w.cap.effectiveCap === 30 && w.cap.optionalEnabled === false && w.cap.optionalToggles === 1 && w.drift.enabled === false;
  // cap 40 → >=35 이므로 선택 연출 on 으로 전환
  C.state.capCap = 40;
  runPolls(C, 2);
  w = C.bridge.debug().wiring;
  check('회귀①-i 히스테리시스 대역(25~35): 꺼진 상태 cap 30 유지(off) → cap 40(>=35) 2회 연속 → 선택 연출 on',
    bandOk && w.cap.effectiveCap === 40 && w.cap.optionalEnabled === true && w.cap.optionalToggles === 2 && w.drift.enabled === true && w.shafts.enabled === true);
  // 주기 fallback — 직전 유효 정책(20 · off) 유지
  C.state.capCap = 20;
  runPolls(C, 2);
  C.state.capBroken = true;
  const holdsBefore = C.bridge.debug().wiring.cap.holds;
  runPolls(C, 2);
  w = C.bridge.debug().wiring;
  check('회귀①-j 주기 fallback(누락 lease): applied:[] · 직전 유효 정책(20 · 선택 연출 off) 유지 · holds 증가 · last.hold true',
    w.cap.fallback === true && w.cap.applied === false && w.cap.effectiveCap === 20 && w.cap.optionalEnabled === false
    && w.drift.enabled === false && w.shafts.enabled === false && w.cap.holds >= holdsBefore + 2
    && w.cap.last.source === 'periodic' && w.cap.last.fallback === true && w.cap.last.hold === true && w.cap.last.applied.length === 0);
  // 주기 복구 — 2회 연속 유효 → fallback 해제
  C.state.capBroken = false;
  runPolls(C, 1);
  const recPending = C.bridge.debug().wiring.cap;
  runPolls(C, 1);
  w = C.bridge.debug().wiring;
  check('회귀①-k 주기 복구(히스테리시스 2회): 1회 poll 대기(pending) → 2회째 fallback 해제 · recoveries 증가 · cap 20 유지',
    recPending.fallback === true && recPending.pending && recPending.pendingCount === 1
    && w.cap.fallback === false && w.cap.applied === true && w.cap.effectiveCap === 20 && w.cap.optionalEnabled === false && w.cap.recoveries === 1);
  C.bridge.dispose();
}

/* 8-4. ② hostFrame ↔ bridgeCpu 분리 — 브리지 내부 CPU 로 cap 오판 금지, hostFrame p95 로만 frame-budget 70 */
{
  const D = makeIsolatedBridge();
  D.state.hostFrameMs = 8;
  D.bridge.onFloorBuilt('village');
  // 브리지 내부 CPU 스파이크: now() 호출마다 20ms 진행 → update 내부 CPU > 16.667ms. hostFrame 은 8ms 고정.
  D.clockState.stepPerNow = 20;
  for (let i = 0; i < 80; i += 1) { D.clockState.t += 16; D.bridge.update(0.016); }
  let w = D.bridge.debug().wiring;
  check('회귀②-a 분리: hostFrame 8ms(p95=8 · overBudget 0) vs bridgeCpu p95>16.667ms — 브리지 내부 CPU 가 높아도 cap 100 유지(frame-budget 100)',
    w.stream.hostFrame && w.stream.hostFrame.label === 'hostFrame' && w.stream.hostFrame.p95 === 8 && w.stream.hostFrame.overBudget === 0
    && w.stream.hostFrameSource === 'getHostFrameStats' && w.stream.hostFrameMs === 8
    && w.stream.bridgeCpu && w.stream.bridgeCpu.p95 > 16.667 && w.stream.bridgeCpu.count >= 80
    && w.cap.effectiveCap === 100 && w.cap.optionalEnabled === true && w.cap.lastBasis.frameBudgetCap === 100
    && w.cap.periodicCalls >= 3);
  // hostFrame 이 30ms 로 상승 → p95 30 > 16.667 → frame-budget lease 70 → 2회 연속 poll 후 적용
  D.clockState.stepPerNow = 0;
  D.state.hostFrameMs = 30;
  for (let i = 0; i < 80; i += 1) { D.clockState.t += 30; D.bridge.update(0.03); }
  w = D.bridge.debug().wiring;
  check('회귀②-b hostFrame p95 30ms > 16.667 → frame-budget 70 lease → 주기·히스테리시스 적용(cap 70 · 선택 연출 유지 · hostFrame overBudget > 0)',
    w.stream.hostFrame.p95 === 30 && w.stream.hostFrame.overBudget > 0 && w.cap.lastBasis.frameBudgetCap === 70
    && w.cap.effectiveCap === 70 && w.cap.optionalEnabled === true && w.cap.capChanges >= 1 && w.stream.bridgeCpuMs === 0);
  // hostFrame 정상 복귀(8ms) → 240창이 8ms 로 갈린 뒤 frame-budget 100 → cap 100 복귀
  D.state.hostFrameMs = 8;
  for (let i = 0; i < 320; i += 1) { D.clockState.t += 16; D.bridge.update(0.016); }
  w = D.bridge.debug().wiring;
  check('회귀②-c hostFrame 8ms 복귀 → p95 8 · frame-budget 100 → cap 100 복귀(capChanges >= 2)',
    w.stream.hostFrame.p95 === 8 && w.cap.lastBasis.frameBudgetCap === 100 && w.cap.effectiveCap === 100 && w.cap.capChanges >= 2);
  D.bridge.dispose();
}

/* 8-5. ③ #543 — 실제 성공 시에만 lastRefresh · 실패 시 재시도 · 64개 표본 partialSample */
{
  const E = makeIsolatedBridge();
  const texMat = new THREE.MeshStandardMaterial({ color: 0x4f86aa });
  texMat.map = new THREE.DataTexture(new Uint8Array(16), 2, 2); texMat.map.needsUpdate = true;
  E.scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), texMat));
  E.bridge.onFloorBuilt('village');
  // 90프레임 → 90번째에 간접광 due → 성공 → lastRefresh 90
  stepIso(E, 90);
  let w = E.bridge.debug().wiring;
  const dueOk = { last: w.importance.lastRefresh.indirect, succ: w.importance.successes.indirect, probes: w.indirect.probeSets };
  // lights 실패 주입 → 180(첫 due) 실패 · 181(다음 프레임) 재시도 실패 — lastRefresh 90 유지
  E.state.lightsOk = false;
  stepIso(E, 90);
  w = E.bridge.debug().wiring;
  const fail1 = w.importance.failures.indirect; const last1 = w.importance.lastRefresh.indirect; const att1 = w.importance.attempts.indirect;
  stepIso(E, 1);
  w = E.bridge.debug().wiring;
  const fail2 = w.importance.failures.indirect; const att2 = w.importance.attempts.indirect;
  E.state.lightsOk = true;
  stepIso(E, 1);
  w = E.bridge.debug().wiring;
  check('회귀③-a 간접광: 성공 시에만 lastRefresh 갱신 · 실패 시 deadline 미연장(90 유지) → 다음 프레임 재시도 · 복구 성공 시 갱신(182)',
    dueOk.last === 90 && dueOk.succ === 2 && dueOk.probes === 2
    && last1 === 90 && fail1 === 1 && fail2 === 2 && att2 === att1 + 1
    && w.importance.lastRefresh.indirect === 182 && w.importance.successes.indirect === 3 && w.importance.failures.indirect === 2
    && w.importance.lastFailure.indirect && w.importance.lastFailure.indirect.frame === 181);
  // footprint: 240프레임까지 → 240번째 due 성공(lastRefresh 240)
  stepIso(E, 58); // 182 + 58 = 240
  w = E.bridge.debug().wiring;
  const footDue = { last: w.importance.lastRefresh.footprint, scans: w.footprint.scans };
  // scene traverse 예외 주입 → 480(첫 due) 실패 · 481 재시도 실패 — lastRefresh 240 유지
  E.state.sceneObj = { traverse() { throw new Error('scan-boom'); } };
  stepIso(E, 240); // 241..480
  w = E.bridge.debug().wiring;
  const footFail1 = w.importance.failures.footprint; const footLast1 = w.importance.lastRefresh.footprint;
  stepIso(E, 1); // 481
  w = E.bridge.debug().wiring;
  const footFail2 = w.importance.failures.footprint;
  // scene 복구 — 70개 텍스처 씬 → 482 프레임 성공 · partialSample true · sampleLimit 64 · scanned 64
  const manyScene = new THREE.Scene();
  for (let i = 0; i < 70; i += 1) {
    const mm = new THREE.MeshStandardMaterial({ color: 0x102030 + i });
    const tx = new THREE.DataTexture(new Uint8Array(4), 1, 1); tx.needsUpdate = true; mm.map = tx;
    manyScene.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), mm));
  }
  E.state.sceneObj = manyScene;
  stepIso(E, 1); // 482
  w = E.bridge.debug().wiring;
  check('회귀③-b footprint: 실패 시 lastRefresh 미연장(240 유지) → 다음 프레임 재시도 · 복구 성공 시에만 갱신(482)',
    footDue.last === 240 && footDue.scans >= 2 && footLast1 === 240 && footFail1 === 1 && footFail2 === 2
    && w.importance.lastRefresh.footprint === 482 && w.importance.successes.footprint === 3 && w.importance.failures.footprint === 2
    && w.importance.lastFailure.footprint && w.importance.lastFailure.footprint.frame === 481 && w.footprint.scans === 3);
  check('회귀③-c 64개 텍스처 스캔 = 부분 표본: partialSample true · sampleLimit 64 · scanned 64 · candidates 70 · scope partial-sample',
    w.footprint.partialSample === true && w.footprint.sampleLimit === 64 && w.footprint.scanned === 64 && w.footprint.candidates === 70
    && w.footprint.admitted === 64 && w.footprint.scope === 'partial-sample');
  E.bridge.dispose();
}

/* 8-6. ③ DOT RECHECK #7960158592 — updateAllMaterials() throw → ok:false 전파 · lastRefresh 미연장 · 다음 프레임 재시도 · 복구 */
{
  const F = makeIsolatedBridge();
  F.bridge.onFloorBuilt('village');
  stepIso(F, 1); // frame 1 — syncIndirectMaterials 가 영웅 재질 등록(정상 등록 후에 실패 주입)
  let w = F.bridge.debug().wiring;
  const base = { last: w.importance.lastRefresh.indirect, succ: w.importance.successes.indirect, regs: w.indirect.materialRegs, mats: w.indirect.materials };
  // 영웅 재질 emissive.setRGB 를 throw → updateAllMaterials() 가 throw
  const origSetRGB = F.heroMat.emissive.setRGB;
  F.heroMat.emissive.setRGB = () => { throw new Error('emissive-boom'); };
  stepIso(F, 89); // frames 2..90 — 90번째 due 에서 실패
  w = F.bridge.debug().wiring;
  const fail1 = {
    last: w.importance.lastRefresh.indirect, failures: w.importance.failures.indirect, attempts: w.importance.attempts.indirect,
    success: w.importance.successes.indirect, frame: w.importance.lastFailure.indirect && w.importance.lastFailure.indirect.frame,
    reason: w.importance.lastFailure.indirect && w.importance.lastFailure.indirect.reason,
    matErr: F.bridge.debug().features['indirect.updateMats'] && F.bridge.debug().features['indirect.updateMats'].ok === false,
  };
  stepIso(F, 1); // frame 91 — lastRefresh 미연장 → 다음 프레임 재시도(또 실패)
  w = F.bridge.debug().wiring;
  const fail2 = { failures: w.importance.failures.indirect, attempts: w.importance.attempts.indirect, last: w.importance.lastRefresh.indirect };
  F.heroMat.emissive.setRGB = origSetRGB; // 재질 복구
  stepIso(F, 1); // frame 92 — 성공 → lastRefresh 92
  w = F.bridge.debug().wiring;
  check('회귀③-d updateAllMaterials throw: ok:false(reason update-mats-throw) 전파 · lastRefresh 미연장(0) → 다음 프레임 재시도 → 복구 성공 시에만 갱신(92)',
    base.last === 0 && base.succ === 1 && base.regs === 1 && base.mats === 1
    && fail1.last === 0 && fail1.failures === 1 && fail1.attempts === 2 && fail1.success === 1 && fail1.frame === 90
    && /^update-mats-throw:emissive-boom/.test(String(fail1.reason || '')) && fail1.matErr === true
    && fail2.failures === 2 && fail2.attempts === 3 && fail2.last === 0
    && w.importance.lastRefresh.indirect === 92 && w.importance.successes.indirect === 2 && w.importance.failures.indirect === 2
    && F.bridge.debug().features['indirect.updateMats'].ok === true);
  // 비정상 반환 계약(throw 외): 비배열/배열 원소 손상 → ok:false · 정상 배열(빈 배열 포함) → ok:true
  const ab1 = classifyIndirectUpdateAllResult(null);
  const ab2 = classifyIndirectUpdateAllResult({ ok: false, reason: 'disposed' });
  const ab3 = classifyIndirectUpdateAllResult([{ id: 'a', emissive: [0.1, 0.2, 0.3] }]);
  const ab4 = classifyIndirectUpdateAllResult([]);
  const ab5 = classifyIndirectUpdateAllResult([{ id: 'a', emissive: 'bad' }]);
  const ab6 = classifyIndirectUpdateAllResult([null]);
  check('회귀③-e updateAllMaterials 비정상 반환 분류: 비배열(null/DISPOSED_RESULT)·원소 손상 → ok:false(reason) · 정상 배열/빈 배열 → ok:true',
    ab1.ok === false && /^update-mats-abnormal:non-array/.test(ab1.reason)
    && ab2.ok === false && ab2.reason === 'update-mats-abnormal:disposed'
    && ab3.ok === true && ab3.count === 1 && ab4.ok === true && ab4.count === 0
    && ab5.ok === false && ab5.reason === 'update-mats-abnormal:entry-0'
    && ab6.ok === false && /^update-mats-abnormal:entry-0/.test(ab6.reason));
  F.bridge.dispose();
}

/* 8-7. ③ DOT RECHECK #7960158592 — footprint 예산 reject 와 admitted-only withinBudget 분리 */
{
  const G = makeIsolatedBridge();
  const okMat = new THREE.MeshStandardMaterial({ color: 0x4f86aa });
  okMat.map = new THREE.DataTexture(new Uint8Array(16), 2, 2); okMat.map.needsUpdate = true;
  G.scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), okMat));
  const hugeMat = new THREE.MeshStandardMaterial({ color: 0x335577 });
  const hugeTex = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  hugeTex.image = { width: 16384, height: 16384 }; // 16384² × 4B = 1024MiB > 데스크톱 예산 512MB → budget-exceeded reject
  hugeMat.map = hugeTex;
  G.scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), hugeMat));
  G.bridge.onFloorBuilt('village');
  const w = G.bridge.debug().wiring;
  check('회귀③-f footprint reject 진단 분리: rejected 1 · admitted 1 · sampleWithinBudget false · withinBudget(admitted-only) true · withinBudgetScope admitted-only',
    w.footprint.candidates === 2 && w.footprint.scanned === 2 && w.footprint.admitted === 1 && w.footprint.rejected === 1
    && w.footprint.withinBudget === true && w.footprint.withinBudgetScope === 'admitted-only'
    && w.footprint.sampleWithinBudget === false && w.footprint.partialSample === false
    && w.importance.failures.footprint === 0);
  G.bridge.dispose();
}

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — PASS ' + pass + ' / FAIL ' + fail);
process.exit(fail === 0 ? 0 : 1);
