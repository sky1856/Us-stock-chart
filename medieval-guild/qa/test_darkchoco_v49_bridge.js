// test_darkchoco_v49_bridge.js — 《다크 솔트》 다크초코 v4.9 ?v=84 본편 브리지 계약 테스트 (DOT REVIEW #534 반례 2건)
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_v49_bridge.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) + compile stub 렌더러로 브리지 전체를 구동한다.
//  · DOT 반례① — 재질 수명 누수:
//      - 실제 glint/hitFeel 어댑터에 재질 100개 순차 attach→material.dispose() → 자동 해제(attachedMaterials 0 · autoDetached 100)
//      - 같은 재질에 glint→hitFeel 두 패치: 비역순(glint 먼저) detach 도 안전(체인 유지·캐시 키 갱신) + 역순 detach 원복 + material.dispose 자동 원복
//      - 브리지 영웅 재질 150회 교체 → glint/hitFeel attachedMaterials 1/1 유지(누적 0) · 이전 재질 훅 원복
//      - 적 100회 순차 등장→퇴장(활성 목록/onEnemyRemoved) → hitFeel 부착 수 유지 · 퇴장 시 해제
//      - 부착 중 material.dispose() → 브리지 추적 해제(강한 참조 0) · bridge.dispose() 전량 역순 해제 · 씬 왕복(브리지 재생성)
//  · DOT 반례② — 프리워밍 128개 상한 중단:
//      - createShaderPrewarm 128 완료 후 129~200번째 enqueue 가 full 로 막히지 않고 완료 · 완료 이력 유한(FIFO) · isWarm 최근 유효
//      - 브리지 층 전환 200회(onFloorBuilt→update) → enqueue ok 200 · reject 0 · prewarmDone 200 · 스케줄러 잡 누적 없음 · 참조 해제
import { createRequire } from 'node:module';
import { createV49Bridge, V49_BRIDGE_ID, V49_BRIDGE_VERSION, V49_BRIDGE_MODULES } from '../src/dungeon/darkchoco_v49_bridge.js';
import { createGemArmorGlint, GLINT_PATCH_KEY } from '../src/dungeon/darkchoco_flicker_glint_cast_v49.js';
import { createCombatHitFeel, RIM_PATCH_KEY } from '../src/dungeon/darkchoco_dust_hitstop_bridge_v49.js';
import { createShaderPrewarm } from '../src/dungeon/darkchoco_weather_aura_prewarm_v49.js';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');
if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name); }
}
const hasMarker = (m, key) => String((m.customProgramCacheKey ? m.customProgramCacheKey() : '') || '').indexOf(key) >= 0;
const stdShader = () => ({ vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} });

/* ════════════════════ 1. 재질 패치 수명 — 같은 재질 2패치 · 비역순/역순 detach · dispose 자동 해제 ════════════════════ */
const glintA = createGemArmorGlint(THREE, { preset: 'armor' });
const feelA = createCombatHitFeel(THREE, { preset: 'heavy' });
{
  const m2 = new THREE.MeshStandardMaterial({ color: 0x556070 });
  const origOB = m2.onBeforeCompile; const origKey = m2.customProgramCacheKey;
  check('2패치: glint → hitFeel 순서 부착 각 1', glintA.attach(m2) === 1 && feelA.attach(m2) === 1 && glintA.getStats().attachedMaterials === 1 && feelA.getStats().attachedMaterials === 1);
  const bothKey = m2.customProgramCacheKey();
  check('2패치: 캐시 키에 두 패치 키 모두 포함', bothKey.indexOf(GLINT_PATCH_KEY) >= 0 && bothKey.indexOf(RIM_PATCH_KEY) >= 0);
  const shBoth = stdShader(); m2.onBeforeCompile(shBoth);
  check('2패치: 셰이더에 glint·rim 둘 다 주입', shBoth.fragmentShader.indexOf('uGlintA') >= 0 && shBoth.fragmentShader.indexOf('uRimFlashA') >= 0);

  // 비역순(glint 먼저) detach — 공유 스택이 hitFeel 체인을 보존해야 한다
  check('비역순 detach(glint 먼저): glint 1 제거 · hitFeel 유지', glintA.detach(m2) === 1 && glintA.getStats().attachedMaterials === 0 && feelA.getStats().attachedMaterials === 1);
  const afterNonLifo = m2.customProgramCacheKey();
  check('비역순 detach 후: 캐시 키는 hitFeel 마커만 · glint 마커 제거', afterNonLifo.indexOf(GLINT_PATCH_KEY) < 0 && afterNonLifo.indexOf(RIM_PATCH_KEY) >= 0);
  const shRimOnly = stdShader(); m2.onBeforeCompile(shRimOnly);
  check('비역순 detach 후: rim 주입은 계속 동작 · glint 는 제거', shRimOnly.fragmentShader.indexOf('uRimFlashA') >= 0 && shRimOnly.fragmentShader.indexOf('uGlintA') < 0);
  check('비역순 detach 후 hitFeel detach: 원본 훅 정확 원복', feelA.detach(m2) === 1 && m2.onBeforeCompile === origOB && m2.customProgramCacheKey === origKey);

  // 역순(hitFeel → glint) detach
  glintA.attach(m2); feelA.attach(m2);
  check('역순 detach(hitFeel 먼저): hitFeel 제거 후 glint 유지 · glint 제거 시 원복', feelA.detach(m2) === 1
    && hasMarker(m2, GLINT_PATCH_KEY) && !hasMarker(m2, RIM_PATCH_KEY)
    && glintA.detach(m2) === 1 && m2.onBeforeCompile === origOB && m2.customProgramCacheKey === origKey);

  // material.dispose() — 두 패치 자동 해제 + 원본 훅 원복
  glintA.attach(m2); feelA.attach(m2);
  m2.dispose();
  check('material.dispose(): 두 어댑터 자동 해제 · 카운트 0 · 훅 원복', glintA.getStats().attachedMaterials === 0 && feelA.getStats().attachedMaterials === 0
    && glintA.getStats().autoDetached >= 1 && feelA.getStats().autoDetached >= 1
    && m2.onBeforeCompile === origOB && m2.customProgramCacheKey === origKey && !hasMarker(m2, GLINT_PATCH_KEY) && !hasMarker(m2, RIM_PATCH_KEY));
}
glintA.dispose(); feelA.dispose();

/* ════════════════════ 2. 어댑터 단독 순차 100재질 attach→dispose (DOT 반례① 원형) ════════════════════ */
{
  const glint = createGemArmorGlint(THREE, { preset: 'armor' });
  const feel = createCombatHitFeel(THREE, { preset: 'heavy' });
  const mats = [];
  for (let i = 0; i < 100; i += 1) mats.push(new THREE.MeshStandardMaterial({ color: 0x101010 + i }));
  for (const m of mats) { glint.attach(m); feel.attach(m); }
  check('100재질 부착 직후: glint 100 · hitFeel 100', glint.getStats().attachedMaterials === 100 && feel.getStats().attachedMaterials === 100);
  for (const m of mats) m.dispose();
  check('100재질 material.dispose 후: glint 0 · hitFeel 0 (누적 없음)', glint.getStats().attachedMaterials === 0 && feel.getStats().attachedMaterials === 0
    && glint.getStats().autoDetached === 100 && feel.getStats().autoDetached === 100);
  check('100재질 dispose 후: 원본 훅 복원', mats.every((m) => m.onBeforeCompile === THREE.MeshStandardMaterial.prototype.onBeforeCompile && m.customProgramCacheKey === THREE.MeshStandardMaterial.prototype.customProgramCacheKey));
  glint.dispose(); feel.dispose();
}

/* ════════════════════ 3. 프리워밍 128 상한 — 129~200 연속 enqueue (DOT 반례② 원형) ════════════════════ */
{
  let compileCalls = 0;
  const renderer = { compile() { compileCalls += 1; } };
  const pre = createShaderPrewarm(THREE, renderer, { budgetMs: 4, defaultCostMs: 1, maxJobs: 128, now: () => 0 });
  let enqueued = 0; let rejected = 0;
  for (let i = 0; i < 128; i += 1) {
    const m = new THREE.MeshStandardMaterial();
    const r = pre.enqueueMaterial('floor_' + i, m, { costMs: 1 });
    if (r.ok) enqueued += 1;
    const rep = pre.tickFrame();
    if (!rep.complete) { fail += 1; console.log('FAIL: prewarm 128 구간 미완료 ' + i); }
  }
  check('prewarm 128개 enqueue→tick 완료 · jobs 128 · done 128', enqueued === 128 && pre.getStats().jobs === 128 && pre.getStats().done === 128 && pre.pending() === 0);
  check('prewarm 128번째 직후 isWarm(최근) true', pre.isWarm('floor_127') === true && pre.isWarm('floor_0') === true);
  for (let i = 128; i < 200; i += 1) {
    const m = new THREE.MeshStandardMaterial();
    const r = pre.enqueueMaterial('floor_' + i, m, { costMs: 1 });
    if (r.ok) enqueued += 1;
    else { rejected += 1; if (rejected === 1) console.log('  → first reject at ' + i + ': ' + r.reason); }
    const rep = pre.tickFrame();
    if (!rep.complete) { fail += 1; console.log('FAIL: prewarm 200 구간 미완료 ' + i); }
  }
  check('prewarm 129~200번째 enqueue: full 중단 없음(72/72 ok · reject 0)', enqueued === 200 && rejected === 0 && pre.getStats().rejects === 0);
  check('prewarm 200 완료 후: done 200 · pending 0 · jobs ≤ maxJobs(128) 유한', pre.getStats().done === 200 && pre.pending() === 0 && pre.getStats().jobs <= 128 && pre.getStats().jobs === 128);
  check('prewarm FIFO 완료 이력: 최근 isWarm true · 오래된 항목은 정리되어 false', pre.isWarm('floor_199') === true && pre.isWarm('floor_0') === false);
  check('prewarm compile 호출 200회 · errors 0', compileCalls === 200 && pre.getStats().errors === 0);
  // 대기 중 잡 취소 + 완료 이력 prune
  const waitMat = new THREE.MeshStandardMaterial();
  const pend = pre.enqueueMaterial('pending_x', waitMat, { costMs: 1 });
  check('pruneCompleted: 최근 1개만 남김 · 반환 제거 수', pre.pruneCompleted(1) === 126 && pre.getStats().jobs === 2);
  check('cancel(대기 잡): 큐에서 제거 · 이후 tick 0', pre.cancel('pending_x') === true && pre.pending() === 0 && pre.tickFrame().ran === 0 && pre.cancel('pending_x') === false);
  pre.dispose();
  check('prewarm dispose 멱등 · 재등록 거부', pre.enqueueMaterial('after', waitMat).reason === 'disposed');
  waitMat.dispose();
}

/* ════════════════════ 4. 브리지 — 영웅 재질 교체 · 적 퇴장 · 재질 dispose · 씬 왕복 ════════════════════ */
let clock = 0;
const hooksState = {
  theme: 'dungeon',
  floorMat: new THREE.MeshStandardMaterial({ color: 0x333333 }),
  heroRoot: null,
  enemyRoots: [],
  player: { x: 0, z: 0 },
};
let compileStubCalls = 0;
const rendererStub = { compile() { compileStubCalls += 1; } };
const hooks = {
  now: () => clock,
  isMobile: false,
  getTheme: () => hooksState.theme,
  getFloorMaterial: () => hooksState.floorMat,
  getHeroRoot: () => hooksState.heroRoot,
  getVillageLights: () => [],
  getPlayer: () => hooksState.player,
  getActiveEnemyRoots: () => hooksState.enemyRoots,
  getHpRatio: () => 1,
  getBossActive: () => false,
};
const sharedGeo = new THREE.BoxGeometry(1, 1, 1);
function makeRoot(mat) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(sharedGeo, mat));
  return g;
}

const bridge = createV49Bridge(THREE, rendererStub, hooks);
{
  const d0 = bridge.debug();
  check('브리지 생성: id/version/본편 모듈 12개', d0.id === V49_BRIDGE_ID && d0.version === V49_BRIDGE_VERSION && V49_BRIDGE_MODULES.length === 12 && d0.disposed === false);
  check('브리지 초기 기능 모두 ok', Object.values(d0.features).every((f) => f.ok === true));
}

// 4-1. 영웅 재질 150회 교체
{
  const origOB = THREE.MeshStandardMaterial.prototype.onBeforeCompile;
  const origKey = THREE.MeshStandardMaterial.prototype.customProgramCacheKey;
  let maxGlint = 0; let maxHit = 0; let hooksOk = true;
  hooksState.heroRoot = makeRoot(new THREE.MeshStandardMaterial({ color: 0x111111 }));
  clock += 16; bridge.update(0.016);
  const firstMat = hooksState.heroRoot.children[0].material;
  check('영웅 첫 부착: glint 1 · hitFeel 1 · tracked 1', bridge.debug().attachedMaterials.glint === 1 && bridge.debug().attachedMaterials.hitFeel === 1
    && hasMarker(firstMat, GLINT_PATCH_KEY) && hasMarker(firstMat, RIM_PATCH_KEY));
  let prevMat = firstMat;
  for (let i = 0; i < 150; i += 1) {
    hooksState.heroRoot = makeRoot(new THREE.MeshStandardMaterial({ color: 0x202020 + i }));
    clock += 16; bridge.update(0.016);
    const d = bridge.debug();
    maxGlint = Math.max(maxGlint, d.attachedMaterials.glint);
    maxHit = Math.max(maxHit, d.attachedMaterials.hitFeel);
    if (prevMat.onBeforeCompile !== origOB || prevMat.customProgramCacheKey !== origKey || hasMarker(prevMat, GLINT_PATCH_KEY)) hooksOk = false;
    prevMat = hooksState.heroRoot.children[0].material;
  }
  const dEnd = bridge.debug();
  check('영웅 재질 150회 교체: attached 최대 glint 1 · hitFeel 1 · tracked 1 (누적 0)', maxGlint === 1 && maxHit === 1 && dEnd.mats.tracked === 1 && dEnd.mats.hero === 1
    && dEnd.mats.attachOps >= 302 && dEnd.mats.detachOps >= 150);
  check('영웅 재질 150회 교체: 이전 재질 훅 모두 원복', hooksOk === true);
}

// 4-2. 적 100회 순차 등장→퇴장 (활성 목록 + onEnemyRemoved)
{
  let maxHit = 0; let maxRoots = 0;
  for (let i = 0; i < 100; i += 1) {
    const root = makeRoot(new THREE.MeshStandardMaterial({ color: 0x303030 + i }));
    hooksState.enemyRoots = [root];
    clock += 16;
    bridge.onCombatHit({ dir: { x: 1, z: 0 }, power: 0.5, targetRoot: root, targetId: 'en' + i });
    bridge.update(0.016);
    const d = bridge.debug();
    maxHit = Math.max(maxHit, d.attachedMaterials.hitFeel);
    maxRoots = Math.max(maxRoots, d.mats.enemyRoots);
    if (i % 2 === 0) { // 명시적 퇴장 알림 경로
      bridge.onEnemyRemoved(root);
      hooksState.enemyRoots = [];
      bridge.update(0.016);
    }
  }
  hooksState.enemyRoots = [];
  clock += 16; bridge.update(0.016);
  const d = bridge.debug();
  check('적 100회 순차 등장→퇴장: hitFeel 최대 2(영웅+적 1) · enemyRoots 최대 1 · 종료 후 부착 1(영웅만)', maxHit <= 2 && maxRoots <= 1
    && d.attachedMaterials.hitFeel === 1 && d.mats.enemyRoots === 0 && d.mats.enemyReleases >= 100);
}

// 4-3. 부착 중 material.dispose() → 브리지 추적 해제
{
  const heroMat = hooksState.heroRoot.children[0].material;
  heroMat.dispose();
  clock += 16; bridge.update(0.016);
  const d = bridge.debug();
  check('부착 중 material.dispose(): 어댑터 자동 해제 · 브리지 추적 해제 · 재부착 없음', d.attachedMaterials.glint === 0 && d.attachedMaterials.hitFeel === 0 && d.mats.tracked === 0 && d.mats.hero === 0);
  // 새 heroes 로 회복
  hooksState.heroRoot = makeRoot(new THREE.MeshStandardMaterial({ color: 0x444444 }));
  clock += 16; bridge.update(0.016);
  check('새 영웅 재질 정상 재부착', bridge.debug().attachedMaterials.glint === 1 && bridge.debug().attachedMaterials.hitFeel === 1);
}

// 4-4. bridge.dispose() 전량 역순 해제
{
  const matHero = hooksState.heroRoot.children[0].material;
  const enemyRoot = makeRoot(new THREE.MeshStandardMaterial({ color: 0x555555 }));
  hooksState.enemyRoots = [enemyRoot];
  clock += 16; bridge.onCombatHit({ dir: { x: -1, z: 0 }, power: 0.7, targetRoot: enemyRoot, targetId: 'boss' }); bridge.update(0.016);
  const matEnemy = enemyRoot.children[0].material;
  const rep = bridge.dispose();
  check('bridge.dispose(): 전량 해제 · 훅 원복 · 추적 0', rep.disposed === true && rep.already !== true
    && matHero.onBeforeCompile === THREE.MeshStandardMaterial.prototype.onBeforeCompile
    && matEnemy.onBeforeCompile === THREE.MeshStandardMaterial.prototype.onBeforeCompile
    && bridge.debug().attachedMaterials.glint === 0 && bridge.debug().attachedMaterials.hitFeel === 0 && bridge.debug().mats.tracked === 0);
  check('bridge.dispose(): 오류 기능 0 · 이후 update/onCombatHit 무동작', Object.values(bridge.debug().features).every((f) => f.ok === true) && bridge.update(0.016) === undefined && bridge.onCombatHit({ dir: { x: 1, z: 0 } }) === null);
  check('bridge.dispose(): 멱등', bridge.dispose().already === true);
}

// 4-5. 씬 왕복 — 새 브리지 + 층 전환 200회 프리워밍(129~200 포함)
{
  hooksState.heroRoot = makeRoot(new THREE.MeshStandardMaterial({ color: 0x666666 }));
  hooksState.enemyRoots = [];
  hooksState.floorMat = new THREE.MeshStandardMaterial({ color: 0x777777 });
  hooksState.theme = 'village';
  const bridge2 = createV49Bridge(THREE, rendererStub, hooks);
  clock += 16; bridge2.update(0.016);
  let allOk = true; let allSettled = true; let maxJobs = 0;
  for (let i = 0; i < 200; i += 1) {
    hooksState.theme = (i % 2 === 0) ? 'village' : 'dungeon';
    hooksState.floorMat = new THREE.MeshStandardMaterial({ color: 0x080808 + i });
    clock += 16;
    bridge2.onFloorBuilt(hooksState.theme);
    const dAfterBuild = bridge2.debug();
    if (!dAfterBuild.prewarmLastEnqueue || dAfterBuild.prewarmLastEnqueue.ok !== true) allOk = false;
    clock += 16;
    bridge2.update(0.016);
    const d = bridge2.debug();
    if (!d.prewarm || d.prewarm.pending !== 0) allSettled = false;
    maxJobs = Math.max(maxJobs, d.prewarm ? d.prewarm.jobs : 0);
  }
  const dFinal = bridge2.debug();
  check('씬 왕복·층 전환 200회: enqueue 200 ok · reject 0 · prewarmDone 200 · 매 층 완료', allOk && allSettled
    && dFinal.prewarmEnqueued === 200 && dFinal.prewarmEnqueueRejects === 0 && dFinal.prewarmDone === 200 && dFinal.prewarm.rejects === 0 && dFinal.prewarm.errors === 0);
  check('층 전환 200회: 프리워밍 잡/스케줄러 누적 없음(최대 jobs ≤ 2) · features ok · lastErr null', maxJobs <= 2
    && dFinal.features['prewarm.enqueue'].ok === true && dFinal.features['prewarm.submit'].ok === true && dFinal.lastErr === null && dFinal.errs.length === 0);
  check('층 전환 200회: 바닥 재질 물웅덩이 패치 잔존 0(빈 이전 층 정리)', dFinal.puddleCount === 3);
  const heroMat2 = hooksState.heroRoot.children[0].material;
  const rep2 = bridge2.dispose();
  check('씬 왕복 브리지 dispose: 영웅 재질 원복 · 오류 0', rep2.disposed === true
    && heroMat2.onBeforeCompile === THREE.MeshStandardMaterial.prototype.onBeforeCompile
    && heroMat2.customProgramCacheKey === THREE.MeshStandardMaterial.prototype.customProgramCacheKey
    && Object.values(bridge2.debug().features).every((f) => f.ok === true));
}

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — PASS ' + pass + ' / FAIL ' + fail);
process.exit(fail === 0 ? 0 : 1);
