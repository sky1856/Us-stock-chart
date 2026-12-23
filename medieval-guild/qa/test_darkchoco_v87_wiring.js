// test_darkchoco_v87_wiring.js — 《다크 솔트》 ?v=87 ASTRA #561~#564 순수 CPU 계획/참조 배선 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_darkchoco_v87_wiring.js
//
// · 검증 항목
//   1) 모듈 메타: astra_cpu_planners_v87 · ASTRA_V87_ADAPTERS 4종 모두 active:false(강제 활성화 없음)
//   2) 부팅 자가검사: #561 SSR depth trace · #562 AO depth-normal · #563 terrain LOD · #564 postFX budget 합성 표본 계산 ok
//   3) #564 planPostFxBudget: 권고안(advisory:true · applied:false) · 예산 초과 시 ok:false·selection:[] · 잘못된 입력은 null+lastErr
//   4) #563 planTerrainLodPreview: 모바일 3×3 / 데스크톱 5×5 미리보기(previewOnly:true · applied:false) ·
//      인접 레벨 차이 ≤ 1 균형 · triangles ≤ uniformTriangles · 히스테리시스 previousLevel
//   5) #561/#562 cpuReferences: prepared:true · gpuPassRequired:true · active:false (GPU 패스 미부착 명시)
//   6) 본편 브리지 실배선: features['astra.v87.planners'] ok · onFloorBuilt 마다 postFX 권고안 + 지형 미리보기 갱신 ·
//      120프레임 주기 postFX 재계획 · debug().v87 노출 · dispose 정리 · features 전부 ok 유지
//   7) 소스 계약: dungeon3d.js getViewport 훅 · bridge import/사용 · index.html ?v=87
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createAstraCpuPlannersV87, MODULE_ID, MODULE_VERSION, ASTRA_V87_ADAPTERS } from '../src/dungeon/astra_cpu_planners_v87.js';
import { createV49Bridge } from '../src/dungeon/darkchoco_v49_bridge.js';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');
if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;

let pass = 0;
let fail = 0;
function check(name, cond) { if (cond) pass += 1; else { fail += 1; console.log('FAIL: ' + name); } }

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MG = path.resolve(HERE, '..');

/* ── 1. 모듈 메타 ── */
check('모듈 id/version', MODULE_ID === 'astra_cpu_planners_v87' && MODULE_VERSION === '87.1.0');
check('어댑터 4종(#561~#564) · 모두 active:false', ASTRA_V87_ADAPTERS.length === 4
  && ASTRA_V87_ADAPTERS.every((a) => a.active === false && [561, 562, 563, 564].includes(a.pr)));

/* ── 2. 부팅 자가검사(합성 표본) ── */
const mobile = createAstraCpuPlannersV87({ isMobile: true });
const desktop = createAstraCpuPlannersV87({ isMobile: false });
const st = mobile.selfTest;
check('자가검사 4종 ok', st.allOk === true && st.ssrDepthTrace.ok === true && st.aoDepthNormal.ok === true
  && st.terrainLodEdgePlan.ok === true && st.postfxBudgetPlan.ok === true);
check('sources 4종 API 존재', mobile.debug().sources.ssrDepthTrace.api && mobile.debug().sources.aoDepthNormal.api
  && mobile.debug().sources.terrainLodEdgePlan.api && mobile.debug().sources.postfxBudgetPlan.api);
check('sources 버전 노출', mobile.debug().sources.ssrDepthTrace.id === 'astra_ssr_depth_trace_v1'
  && mobile.debug().sources.aoDepthNormal.id === 'astra_ao_depth_normal_v1'
  && mobile.debug().sources.terrainLodEdgePlan.id === 'astra_terrain_lod_edge_plan_v1'
  && mobile.debug().sources.postfxBudgetPlan.id === 'astra_postfx_budget_plan_v1');

/* ── 3. #564 postFX 예산 권고안 ── */
const OFF = { id: 'off', quality: 0, us: 0, bytes: 0, utility: 0, supported: true, off: true };
const lvl = (id, q, us, bytes, ut, sup = true) => ({ id, quality: q, us, bytes, utility: ut, supported: sup, off: false });
const pfInput = {
  cap: 50, budgetUs: 2000, budgetBytes: 8 * 1024 * 1024, switchPenalty: 2,
  passes: [
    { id: 'grade', required: true, levels: [lvl('safe', 0, 120, 512 * 1024, 10)] },
    { id: 'bloom', required: false, levels: [OFF, lvl('low', 25, 400, 2 * 1024 * 1024, 18), lvl('high', 100, 900, 6 * 1024 * 1024, 30)] },
    { id: 'fxaa', required: false, levels: [OFF, lvl('on', 50, 260, 1024 * 1024, 22)] },
  ],
};
{
  const r = mobile.planPostFxBudget(pfInput);
  check('postFX 권고안 ok · selection 3 · advisory:true · applied:false', !!r && r.ok === true && r.selection.length === 3 && r.advisory === true && r.applied === false);
  check('postFX 권고안 예산 준수', r.us <= pfInput.budgetUs && r.bytes <= pfInput.budgetBytes && r.us > 0);
  check('postFX 품질 cap 50 → bloom high(100) 미선택', r.selection.find((s) => s.id === 'bloom').level !== 'high');
  const tight = mobile.planPostFxBudget({ ...pfInput, budgetUs: 0 });
  check('postFX 예산 0 → ok:false · selection [] (부분 계획 미배출)', !!tight && tight.ok === false && tight.selection.length === 0 && tight.applied === false);
  const bad = mobile.planPostFxBudget({ cap: -1 });
  check('postFX 잘못된 입력 → null · lastErr 기록', bad === null && !!mobile.debug().lastErr && mobile.debug().lastErr.indexOf('postfx:') === 0);
  const prevPasses = pfInput.passes.map((p) => { const s = r.selection.find((x) => x.id === p.id); return s ? { ...p, previous: s.level } : p; });
  const prev = mobile.planPostFxBudget({ ...pfInput, passes: prevPasses });
  check('postFX previousLevel = 직전 선택 → 전환 0(히스테리시스)', !!prev && prev.ok === true && prev.switches === 0);
}

/* ── 4. #563 지형 LOD 미리보기 ── */
{
  const m = mobile.planTerrainLodPreview({ playerX: 0, playerZ: 0, viewportHeight: 390, fovY: Math.PI / 3 });
  check('모바일 지형 미리보기 3×3 · previewOnly · applied:false', !!m && m.ok === true && m.grid === '3x3' && m.tileCount === 9 && m.previewOnly === true && m.applied === false);
  const maxLv = Math.max.apply(null, m.levels), minLv = Math.min.apply(null, m.levels);
  const adjOk = (levels, n) => { for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) { const i = y * n + x; if (x + 1 < n && Math.abs(levels[i] - levels[i + 1]) > 1) return false; if (y + 1 < n && Math.abs(levels[i] - levels[i + n]) > 1) return false; } return true; };
  check('모바일 지형 레벨 균형(인접 차 ≤ 1)', adjOk(m.levels, 3) && maxLv <= 6 && minLv >= 0);
  check('모바일 지형 triangles ≤ uniformTriangles · stitchEdges ≥ 0', m.triangles <= m.uniformTriangles && m.triangles > 0 && m.stitchEdges >= 0);
  const d = desktop.planTerrainLodPreview({ playerX: 4, playerZ: -3, viewportHeight: 900, fovY: Math.PI / 3 });
  check('데스크톱 지형 미리보기 5×5 · 25타일', !!d && d.grid === '5x5' && d.tileCount === 25 && d.previewOnly === true && d.applied === false);
  check('데스크톱 레벨 균형(인접 차 ≤ 1)', adjOk(d.levels, 5));
  const d2 = desktop.planTerrainLodPreview({ playerX: 4, playerZ: -3, viewportHeight: 900, fovY: Math.PI / 3 });
  check('같은 입력 재계획 → 레벨 안정(히스테리시스)', JSON.stringify(d.levels) === JSON.stringify(d2.levels) && d2.seq === d.seq + 1);
  const noVp = desktop.planTerrainLodPreview({});
  check('뷰포트 미지정 → 기본값으로 계산(예외 없음)', !!noVp && noVp.ok === true && noVp.tileCount === 25);
}

/* ── 5. #561/#562 CPU 참조 준비 상태 ── */
{
  const dbg = mobile.debug();
  const ssr = dbg.cpuReferences.ssrDepthTrace, ao = dbg.cpuReferences.aoDepthNormal;
  check('SSR depth trace: prepared · gpuPassRequired · active:false', ssr.prepared === true && ssr.gpuPassRequired === true && ssr.active === false && ssr.module === 'astra_ssr_depth_trace_v1');
  check('AO depth-normal: prepared · gpuPassRequired · active:false', ao.prepared === true && ao.gpuPassRequired === true && ao.active === false && ao.module === 'astra_ao_depth_normal_v1');
  check('debug postfx/terrain applied:false 명시', dbg.postfxBudgetPlan.applied === false && dbg.postfxBudgetPlan.advisory === true
    && dbg.terrainLodPreview.applied === false && dbg.terrainLodPreview.previewOnly === true);
}

/* ── 6. 본편 브리지 실배선 ── */
let clock = 0;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 16 / 9, 1, 220);
camera.position.set(0, 15, 12); camera.lookAt(0, 2, 0); camera.updateMatrixWorld(true);
const ambient = new THREE.AmbientLight(0x6f79a4, 1.2), hemi = new THREE.HemisphereLight(0xa6b2d6, 0x4f4242, 1.2);
const moon = new THREE.DirectionalLight(0xb6c0f2, 2.2), fill = new THREE.DirectionalLight(0xffd9b6, 1.2), sun = new THREE.DirectionalLight(0xffe9c8, 1);
scene.add(ambient, hemi, moon, fill, sun);
const floorMat = new THREE.MeshStandardMaterial({ color: 0x333333 });
const heroMat = new THREE.MeshStandardMaterial({ color: 0x888888 });
const heroRoot = new THREE.Group(); heroRoot.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), heroMat)); scene.add(heroRoot);
const rendererStub = { shadowMap: { enabled: false }, compile() {}, getContext() { return { fake: true }; } };
const hooks = {
  now: () => clock, isMobile: false,
  getTheme: () => 'village', getFloorMaterial: () => floorMat, getHeroRoot: () => heroRoot,
  getVillageLights: () => [], getPlayer: () => ({ x: 2, z: 3 }), getActiveEnemyRoots: () => [],
  getHpRatio: () => 1, getBossActive: () => false,
  getScene: () => scene, getCamera: () => camera, getSunLight: () => sun, getSunDirection: () => [0.45, 0.72, 0.52],
  getWorldScale: () => 1.5, getArenaBounds: () => ({ x: 16, z: 12 }),
  isBossFloor: () => false, getBossPhase: () => null, getEnemies: () => [],
  getPlayerState: () => ({ x: 2, z: 3 }), getSceneLights: () => ({ ambient, hemi, sun: moon, fill }),
  isLowEnd: () => false, getUalLoader: () => async () => ({ kit: true }),
  getViewport: () => ({ width: 1440, height: 900, fovY: 40 * Math.PI / 180 }),
};
clock += 16;
const bridge = createV49Bridge(THREE, rendererStub, hooks);
{
  const d0 = bridge.debug();
  check('브리지 생성: features[astra.v87.planners] ok · v87 노출', d0.features['astra.v87.planners'] && d0.features['astra.v87.planners'].ok === true && !!d0.v87);
  check('브리지 초기: 자가검사 ok · runs 0', d0.v87.selfTest.allOk === true && d0.v87.postfxBudgetPlan.runs === 0 && d0.v87.terrainLodPreview.runs === 0);
  check('브리지 초기 features 전부 ok', Object.values(d0.features).every((f) => f.ok === true));
}
{
  clock += 16; bridge.onFloorBuilt('village');
  const d1 = bridge.debug();
  check('onFloorBuilt: postFX 권고안 1회 실행 · ok · applied:false', d1.v87.postfxBudgetPlan.runs === 1 && d1.v87.postfxBudgetPlan.last && d1.v87.postfxBudgetPlan.last.ok === true && d1.v87.postfxBudgetPlan.last.applied === false);
  check('onFloorBuilt: postFX selection 3패스(bloom·fxaa·grade)', Array.isArray(d1.v87.postfxBudgetPlan.last.selection) && d1.v87.postfxBudgetPlan.last.selection.length === 3);
  check('onFloorBuilt: 지형 미리보기 5×5 · previewOnly · applied:false', d1.v87.terrainLodPreview.runs === 1 && d1.v87.terrainLodPreview.last.grid === '5x5'
    && d1.v87.terrainLodPreview.last.previewOnly === true && d1.v87.terrainLodPreview.last.applied === false && d1.v87.terrainLodPreview.theme === 'village');
  check('onFloorBuilt 후 v49 기능·lastErr 이상 없음', d1.lastErr === null && d1.errs.length === 0 && Object.values(d1.features).every((f) => f.ok === true));
}
{
  for (let i = 0; i < 125; i += 1) { clock += 16; bridge.update(0.016); }
  const d = bridge.debug();
  check('120프레임 주기 postFX 재계획(runs ≥ 2)', d.v87.postfxBudgetPlan.runs >= 2 && d.v87.terrainLodPreview.runs === 1);
  check('주기 실행 후 features·lastErr 이상 없음', d.lastErr === null && d.errs.length === 0 && Object.values(d.features).every((f) => f.ok === true));
  check('update 후에도 cpuReferences active:false 유지(GPU 패스 강제 활성화 없음)', d.v87.cpuReferences.ssrDepthTrace.active === false && d.v87.cpuReferences.aoDepthNormal.active === false);
}
{
  clock += 16; bridge.onFloorBuilt('dungeon');
  const d = bridge.debug();
  check('층 전환: 지형 미리보기 재계획(runs 2) · theme dungeon', d.v87.terrainLodPreview.runs === 2 && d.v87.terrainLodPreview.theme === 'dungeon');
  const rep = bridge.dispose();
  const dd = bridge.debug();
  check('dispose: v87 정리 · features 전부 ok · 멱등', rep.disposed === true && dd.v87.disposed === true
    && Object.values(dd.features).every((f) => f.ok === true) && bridge.dispose().already === true);
}

/* ── 7. 소스 계약 ── */
{
  const bridgeSrc = readFileSync(path.join(MG, 'src/dungeon/darkchoco_v49_bridge.js'), 'utf8');
  const d3Src = readFileSync(path.join(MG, 'src/dungeon3d.js'), 'utf8');
  const idx = readFileSync(path.join(MG, 'index.html'), 'utf8');
  check('bridge: astra_cpu_planners_v87 import · astra.v87 배선', bridgeSrc.indexOf("from './astra_cpu_planners_v87.js'") >= 0
    && bridgeSrc.indexOf('astra.v87 = attempt(') >= 0 && bridgeSrc.indexOf('runV87FloorPlans') >= 0);
  check('dungeon3d: getViewport 훅 전달', d3Src.indexOf('getViewport: () =>') >= 0);
  // v88 — 캐시 버전은 이후 버전(?v=88…)으로 범프될 수 있으므로 "87 이상"을 확인한다.
  const vM = idx.match(/src="\.\/src\/main\.js\?v=(\d+)"/);
  check('index.html: main.js?v=87 or later', !!vM && Number(vM[1]) >= 87);
}

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — PASS ' + pass + ' / FAIL ' + fail);
process.exit(fail === 0 ? 0 : 1);
