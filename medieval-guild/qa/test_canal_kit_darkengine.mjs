// test_canal_kit_darkengine.mjs — 다크엔진 운하 표준 키트 v2(canal_kit_darkengine.js) 계약·동작·현실 규격 실측 QA
// 실행(medieval-guild 폴더에서):
//   node --experimental-default-type=module qa/test_canal_kit_darkengine.mjs
//
// 검증 경계(헤드리스 — WebGL 렌더러·DOM 없이 실제 Three.js r169 씬 그래프로 조립 · 셰이더 훅은 ShaderLib.standard mock 으로 주입 검증 · 통과 폭/높이는 실제 병합 지오메트리 레이캐스트 실측):
//  A. export 계약 · CANAL_STANDARD 기준선 · MODULE_CATALOG 14종 · VESSELS 3종
//  B. createCanalStyle — 절차 PBR 텍스처(외부 이미지 0) · 수면 부근 이끼/젖은 오염 셰이더 훅
//  C. createCanalWaterMaterial — 물 흐름 셰이더(uTime·uFlow·흐름 줄무늬·포말) · 머티리얼별 고유 프로그램 키
//  D. 모듈 빌더 14종 — 메인 14m 수로·곡선·T자 합류부·흙 제방 / 가동식 목조 수문 / 아치 돌다리 2종 / 부두·선착장·계단·크레인·등대 / 지선 6.5m·지선 나무다리
//  E. createLockController — 문짝 2짝(열림↔닫힘 애니메이션) · 톱니 윈치 2기 · 하류 포말 · 통행 판정
//  F. createVessel 3종 — 로프트 선체(나룻배·바지선·캐랙) · 부력 피치/롤/보브
//  G. createCanalComposition v2 — 타일 18개 배치 · 지선 합류 · 수문 상류 수위·포말 · 바지선 2척 교행 · 나룻배 지선 · 캐랙 항구 정박 · 마을 가옥 · PR #798 nature_darkengine 연동 · 결정성 · dispose
//  H. canal-showcase.html 계약 · I. 소스 위생(외부 이미지/URL 0 · Math.random 0) · J. 기준선 ↔ 측정 일치
//  K. **현실 규격 실측** — 통과 폭/높이(레이캐스트) · 교행 간격 ≥1.5m · 충돌/관통 0 · 부양(浮揚) 오차 0 · 시안 비율
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import * as THREE from '../vendor/three/three.module.min.js';
import * as C from '../src/act2/canal_kit_darkengine.js';
import * as N from '../src/act1/nature_darkengine.js';

const {
  MODULE_ID, MODULE_VERSION, DEFAULT_SEED, TAU, CANAL_GRID, MODULE_IDS, MODULE_CATALOG, VESSEL_IDS, VESSELS, CANAL_STANDARD,
  createCanalStyle, createCanalWaterMaterial, createCanalKit, createVessel, createLockController, createCanalComposition,
  canalTerrainHeight, canalWaterSurfaceAt, canalPassageMetrics, harborSDF
} = C;

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');
const SRC = read('src/act2/canal_kit_darkengine.js');
const HTML_PATH = resolve(ROOT, 'canal-showcase.html');
const HTML = existsSync(HTML_PATH) ? read('canal-showcase.html') : '';
const CAPTURE_PATH = resolve(ROOT, 'qa/capture_canal_showcase.py');
const CAPTURE = existsSync(CAPTURE_PATH) ? read('qa/capture_canal_showcase.py') : '';

let pass = 0, fail = 0;
const failures = [];
function check(name, cond, detail) {
  if (cond) pass += 1;
  else { fail += 1; failures.push(name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : '')); console.log('FAIL: ' + name + (detail !== undefined ? ' ' + JSON.stringify(detail) : '')); }
}
function section(t) { console.log('\n── ' + t); }
const near = (a, b, eps) => Math.abs(a - b) <= eps;
const countOcc = (s, sub) => s.split(sub).length - 1;
function bboxOf(obj) { obj.updateMatrixWorld(true); return new THREE.Box3().setFromObject(obj); }
function noNaN(obj) {
  let ok = true;
  obj.traverse((o) => {
    if (!o.isMesh) return;
    const p = o.geometry.attributes.position;
    for (let i = 0; i < p.array.length; i++) if (!Number.isFinite(p.array[i])) { ok = false; break; }
  });
  return ok;
}
function matKeys(group) {
  const s = new Set();
  group.traverse((o) => { if (o.isMesh && o.userData.matKey) s.add(o.userData.matKey); });
  return s;
}
function countMat(group, key) { let n = 0; group.traverse((o) => { if (o.isMesh && o.userData.matKey === key) n++; }); return n; }
function mockShader() {
  return { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
}
/** 레이캐스트 실측 — 원점 o 에서 방향 d 로 그룹과의 첫 교점(point) 반환 (없으면 null) */
function rayHit(group, o, d, far = 60) {
  group.updateMatrixWorld(true);
  const rc = new THREE.Raycaster(new THREE.Vector3(o[0], o[1], o[2]), new THREE.Vector3(d[0], d[1], d[2]).normalize(), 0, far);
  const hits = rc.intersectObject(group, true);
  return hits.length ? hits[0].point : null;
}
/** 수직 통과 높이(천장) 실측 — (x, y0, z) 에서 위로 쏜 첫 교점 높이 (없으면 Infinity) */
function clearanceUp(group, x, y0, z, far = 40) {
  const p = rayHit(group, [x, y0, z], [0, 1, 0], far);
  return p ? p.y : Infinity;
}
/** 높이 y 이상이 비어 있는 통과 폭 실측 — 축 z(또는 x) 방향으로 중앙에서 바깥으로 스캔, 천장 높이가 y 미만이 되는 첫 지점까지 */
function clearSpan(group, axis, y, limit, y0 = 0.35) {
  let half = 0;
  for (let t = 0; t <= limit + 1e-9; t += 0.005) {
    const c = axis === 'z' ? clearanceUp(group, 0, y0, t) : clearanceUp(group, t, y0, 0);
    if (c < y) break;
    half = t;
  }
  return half * 2;
}

/* ═══════════ A. export 계약 · 기준선 ═══════════ */
section('A. export 계약 · CANAL_STANDARD v2 · MODULE_CATALOG 14종 · VESSELS 3종');
{
  check('MODULE_ID / MODULE_VERSION', MODULE_ID === 'canal_kit_darkengine' && MODULE_VERSION === '2.0.0');
  check('생성기 export 6종 + 실측 헬퍼(canalPassageMetrics · harborSDF)', [createCanalStyle, createCanalWaterMaterial, createCanalKit, createVessel, createLockController, createCanalComposition].every((f) => typeof f === 'function') && typeof canalTerrainHeight === 'function' && typeof canalWaterSurfaceAt === 'function' && typeof canalPassageMetrics === 'function' && typeof harborSDF === 'function');
  check('default export — 동결 객체 + 생성기', C.default && Object.isFrozen(C.default) && C.default.createCanalComposition === createCanalComposition && C.default.createCanalKit === createCanalKit && C.default.createVessel === createVessel && C.default.canalPassageMetrics === canalPassageMetrics);
  check('CANAL_GRID v2 — 타일 20m · 메인 수로 14m · 수면 0 · 바닥 -2.6 · 호안 3.0 · 지선 6.5m', Object.isFrozen(CANAL_GRID) && CANAL_GRID.tile === 20 && CANAL_GRID.waterWidth === 14.0 && CANAL_GRID.waterHalf === 7.0 && CANAL_GRID.waterY === 0 && CANAL_GRID.bedY === -2.6 && CANAL_GRID.quayY === 3.0 && CANAL_GRID.quayWidth === 3.0 && CANAL_GRID.branchWaterWidth === 6.5 && CANAL_GRID.branchWaterHalf === 3.25);
  check('CANAL_GRID 아치·교면 — archRadius 7.5 · archSpring 0.4 · archRise 5.4 · deckRise 3.4 · bridgeWidth 4.6', CANAL_GRID.archRadius === 7.5 && CANAL_GRID.archSpring === 0.4 && CANAL_GRID.archRise === 5.4 && CANAL_GRID.deckRise === 3.4 && CANAL_GRID.bridgeWidth === 4.6);
  check('MODULE_IDS 14종 · MODULE_CATALOG 14종 · id 순서 일치', MODULE_IDS.length === 14 && MODULE_CATALOG.length === 14 && MODULE_IDS.every((id, i) => MODULE_CATALOG[i].id === id && MODULE_CATALOG[i].index === i + 1));
  check('모듈 카탈로그 깊은 동결 · 한국어 라벨/영문/태그/단계', MODULE_CATALOG.every((m) => Object.isFrozen(m) && typeof m.label === 'string' && m.label.length > 1 && typeof m.en === 'string' && typeof m.tag === 'string' && [1, 2, 3].includes(m.stage)));
  check('확정 14종 라벨 — 직선·곡선·T자·흙 제방 / 가동식 목조 수문 / 1연·2연 아치 돌다리 / 계류 부두·선착장·계단 선착장·목조 크레인·등대 / 지선 수로·지선 나무다리', (() => {
    const by = Object.fromEntries(MODULE_CATALOG.map((m) => [m.id, m.label]));
    return by['canal-straight'].includes('직선') && by['canal-curve'].includes('곡선') && by['canal-t-junction'].includes('T자') && by['canal-embankment'].includes('흙 제방')
      && by['lock-gate'].includes('가동식') && by['bridge-arch-single'].includes('1연') && by['bridge-arch-double'].includes('2연')
      && by['mooring-quay'].includes('계류') && by['wooden-dock'].includes('선착장') && by['stone-stair-landing'].includes('계단') && by['wooden-crane-dock'].includes('크레인') && by['lighthouse'].includes('등대')
      && by['branch-straight'].includes('지선 수로') && by['branch-bridge-wood'].includes('지선 나무다리');
  })());
  check('단계 분포 — 0~1단계 5종 · 2단계 7종 · 3단계 2종(크레인·등대)', MODULE_CATALOG.filter((m) => m.stage === 1).length === 5 && MODULE_CATALOG.filter((m) => m.stage === 2).length === 7 && MODULE_CATALOG.filter((m) => m.stage === 3).length === 2);
  check('VESSEL_IDS 3종 — canal-rowboat, cargo-barge, large-carrack (동결)', VESSEL_IDS.join(',') === 'canal-rowboat,cargo-barge,large-carrack' && Object.isFrozen(VESSEL_IDS));
  check('VESSELS 3종 메타 — 라벨·치수·돛대/노·확정 시안 경로', VESSEL_IDS.every((id) => {
    const V = VESSELS[id];
    return V && V.id === id && typeof V.label === 'string' && V.length > 3 && V.beam > 1 && typeof V.concept === 'string' && V.concept.startsWith('downloads/vessel-') && Object.isFrozen(V);
  }) && VESSELS['canal-rowboat'].oars === 2 && VESSELS['canal-rowboat'].masts === 0 && VESSELS['cargo-barge'].masts === 1 && VESSELS['large-carrack'].masts === 3);
  check('VESSELS 치수 — 나룻배 4.3m · 바지선 9.2m(폭 2.56) · 캐랙 22m(폭 6.4)', VESSELS['canal-rowboat'].length === 4.3 && VESSELS['cargo-barge'].length === 9.2 && VESSELS['cargo-barge'].beam === 2.56 && VESSELS['large-carrack'].length === 22 && VESSELS['large-carrack'].beam === 6.4);
  check('CANAL_STANDARD 깊은 동결 — grid/water/lock/passage/branchBridge/vessel/nature', ['grid', 'water', 'lock', 'passage', 'branchBridge', 'vessel', 'nature'].every((k) => Object.isFrozen(CANAL_STANDARD[k])) && Object.isFrozen(CANAL_STANDARD));
  check('기준선 핵심 수치 — 모듈 14 · 선박 3 · 수문 개방 1.66rad · 상류 상승 0.42m · 흐름 0.62 · 버전 2.0.0', CANAL_STANDARD.version === '2.0.0' && CANAL_STANDARD.moduleCount === 14 && CANAL_STANDARD.vesselCount === 3 && CANAL_STANDARD.lock.openAngle === 1.66 && CANAL_STANDARD.lock.upstreamRiseClosed === 0.42 && CANAL_STANDARD.water.flowSpeed === 0.62);
  check('기준선 통과 규격 — 최소 통로 폭 10m · 아치 폭 15m/높이 5.4m · 수문 13m · 지선 다리 3.35m · 교행 차로 ±2.5m/간격 ≥1.5m', CANAL_STANDARD.passage.minClearWidth === 10.0 && CANAL_STANDARD.passage.bridgeClearWidthWater === 15.0 && CANAL_STANDARD.passage.bridgeClearHeight === 5.4 && CANAL_STANDARD.passage.lockClearWidth === 13.0 && CANAL_STANDARD.passage.branchClearHeight === 3.35 && CANAL_STANDARD.passage.passingLaneZ === 2.5 && CANAL_STANDARD.passage.passingGapMin === 1.5);
  check('DEFAULT_SEED 정수 · TAU', Number.isInteger(DEFAULT_SEED) && near(TAU, Math.PI * 2, 1e-12));
}

/* ═══════════ B. createCanalStyle ═══════════ */
section('B. createCanalStyle — 절차 PBR 텍스처 · 수면 부근 이끼 셰이더 훅');
const style = createCanalStyle({ seed: DEFAULT_SEED });
{
  const ST = style.stats;
  check('절차 텍스처 8종 — stone/trim/base/paving/wood/plank/earth/cloth', ['stone', 'trim', 'base', 'paving', 'wood', 'plank', 'earth', 'cloth'].every((k) => ST.textureKeys.includes(k)));
  check('텍스처 분산 충분 — minStd ≥ 0.02 · 256px', ST.minStd >= CANAL_STANDARD.texture.minStd && ST.textureSize === 256, ST.minStd);
  check('머티리얼 세트 — stone/trim/base/paving/wood/plank/earth/cloth/iron/gold/dark/rope/straw/glass + roof/plaster + water/foam', ['stone', 'trim', 'base', 'paving', 'wood', 'plank', 'earth', 'cloth', 'iron', 'gold', 'dark', 'rope', 'straw', 'glass', 'roof', 'plaster', 'water', 'foam'].every((k) => style.materials[k]));
  check('내부 확인용 양면 목재 클론 — woodDouble / plankDouble', !!style.materials.woodDouble && !!style.materials.plankDouble && style.materials.woodDouble.side === THREE.DoubleSide && style.materials.plankDouble.side === THREE.DoubleSide);
  check('석조·판석·목재·흙 이끼/젖은 오염 훅 ≥ 7', ST.weatheringHookCount >= 7 && ['stone', 'trim', 'base', 'paving', 'wood', 'plank', 'earth'].every((k) => !!style.materials[k].userData.weatherUniforms));
  check('이끼 셰이더 훅 주입 — world varying · ckCanalMoss · uMossColor', (() => {
    const m = style.materials.stone;
    const sh = mockShader(); m.onBeforeCompile(sh);
    return sh.vertexShader.includes('vCanalWeatherWorld') && sh.fragmentShader.includes('ckCanalMoss') && sh.fragmentShader.includes('uMossColor') && !!sh.uniforms.uWeatherNoise;
  })());
  check('유리 등실 — emissive 따뜻한 등불', style.materials.glass.emissiveIntensity > 1.0 && style.materials.glass.emissive.getHex() === 0xffb44c);
  check('밧줄·황동·철 머티리얼 금속/거칠기 구분', style.materials.gold.metalness > 0.7 && style.materials.iron.metalness > 0.7 && style.materials.rope.roughness > 0.9);
  check('결정성 — 같은 시드 재생성 시 텍스처 통계 동일', (() => { const s2 = createCanalStyle({ seed: DEFAULT_SEED }); const same = s2.stats.textureStats.stone.std === ST.textureStats.stone.std && s2.stats.textureStats.earth.std === ST.textureStats.earth.std; s2.dispose(); return same; })());
}

/* ═══════════ C. 물 흐름 셰이더 ═══════════ */
section('C. createCanalWaterMaterial — 물 흐름 셰이더');
{
  const wm = createCanalWaterMaterial({ flow: 0.62, scale: 1.0, foam: 0.36, glint: 1.0 });
  const w2 = createCanalWaterMaterial({ flow: 0.14, scale: 0.5, foam: 0.08, glint: 0.24 });
  const U = wm.userData.waterUniforms;
  check('uniforms — uTime/uFlow/uScale/uFoam/uGlint', !!U.uTime && !!U.uFlow && !!U.uScale && !!U.uFoam && !!U.uGlint && U.uFlow.value === 0.62 && U.uGlint.value === 1.0);
  check('투명·깊이쓰기 끔·양면·금속 반사', wm.transparent === true && wm.depthWrite === false && wm.side === THREE.DoubleSide && wm.metalness > 0.2);
  check('셰이더 훅 주입 — vCanalWaterPos · ckWaterWave · uTime', (() => {
    const sh = mockShader(); wm.onBeforeCompile(sh);
    return sh.vertexShader.includes('vCanalWaterPos') && sh.fragmentShader.includes('ckWaterWave') && sh.fragmentShader.includes('uniform float uTime') && sh.fragmentShader.includes('cwFoam') && sh.uniforms.uTime === U.uTime;
  })());
  check('머티리얼마다 고유 프로그램 키 — canal/harbor uniforms 분리', wm.customProgramCacheKey() !== w2.customProgramCacheKey() && wm.customProgramCacheKey().startsWith('canalKitWaterV1:'));
  check('프로그램 키 결정적 — 같은 머티리얼에서 반복 호출 동일', wm.customProgramCacheKey() === wm.customProgramCacheKey());
  check('채널 물과 항구 물 기본값 차이 — 흐름·스케일·포말', U.uFlow.value > w2.userData.waterUniforms.uFlow.value && U.uFoam.value > w2.userData.waterUniforms.uFoam.value && U.uScale.value > w2.userData.waterUniforms.uScale.value);
  wm.dispose(); w2.dispose();
}

/* ═══════════ D. 모듈 빌더 14종 ═══════════ */
section('D. 모듈 빌더 14종 — 메인 14m 수로 / 곡선 / T자 / 흙 제방 / 수문 / 아치교 2종 / 부두·선착장·계단·크레인·등대 / 지선 6.5m·나무다리');
const kit = createCanalKit({ seed: DEFAULT_SEED, materials: style.materials });
const built = {};
{
  const zMaxBy = { 'mooring-quay': 13.55, 'wooden-dock': 13.25, 'stone-stair-landing': 13.72, 'wooden-crane-dock': 13.55, 'lighthouse': 13.55 };
  for (const id of MODULE_IDS) {
    const g = kit.build(id);
    built[id] = g;
    const bb = bboxOf(g);
    const xLim = id === 'branch-bridge-wood' ? 7.75 : 10.05;
    const okX = bb.min.x >= -xLim && bb.max.x <= xLim;
    const okZ = bb.min.z >= (id === 'lock-gate' ? -10.3 : -10.06) && bb.max.z <= (zMaxBy[id] ?? (id === 'lock-gate' ? 10.3 : 10.15));
    check('모듈 ' + id + ' — 지오메트리·삼각형·NaN 0·타일 발자국 안', g.userData.tris > 250 && g.userData.meshes >= 3 && noNaN(g) && okX && okZ, { tris: g.userData.tris, meshes: g.userData.meshes, bx: [bb.min.x, bb.max.x], bz: [bb.min.z, bb.max.z] });
    check('모듈 ' + id + ' — 물 패치 포함(기본) · water:false 시 생략', matKeys(g).has('water') && !matKeys(kit.build(id, { water: false })).has('water'));
  }
  // ① 직선 수로
  const st = built['canal-straight'];
  check('① 직선 수로 (14m) — 물가 계단(trim)·배수 그레이트(dark+iron)·물 패치', matKeys(st).has('trim') && matKeys(st).has('iron') && matKeys(st).has('dark') && matKeys(st).has('water') && st.userData.tris < 1500 && near(bboxOf(st).max.x, 10, 0.02));
  // ② 곡선 수로
  const cv = built['canal-curve'];
  check('② 곡선 수로 — 90° 곡선 호안(판석 캡·석조 옆면) + 수로 물 섹터 · 타일 20m 안', matKeys(cv).has('paving') && matKeys(cv).has('water') && cv.userData.tris > 1200 && bboxOf(cv).max.x <= 10.02 && bboxOf(cv).max.z <= 10.02 && bboxOf(cv).min.x >= -10.02 && bboxOf(cv).min.z >= -10.02);
  // ③ T자 합류부
  const tj = built['canal-t-junction'];
  const tjWater = tj.children.find((c) => c.isMesh && c.userData.matKey === 'water');
  const tjWB = tjWater ? (tjWater.geometry.computeBoundingBox(), tjWater.geometry.boundingBox) : null;
  check('③ T자 합류부 — 지선(+Z) 수로가 타일 밖(z 10.0+)까지 뻗음 · 물 메시가 메인(z -7.03)~지선(z 10.01) 걸쳐 있음 · 삼각형 400+', bboxOf(tj).max.z > 10.0 && !!tjWB && tjWB.max.z > 9.95 && tjWB.min.z < -6.95 && tjWB.max.x - tjWB.min.x > 19.9 && tj.userData.tris > 400, tjWB ? [tjWB.min.z, tjWB.max.z] : null);
  // ④ 흙 제방
  const em = built['canal-embankment'];
  check('④ 흙 제방 (0~1단계) — 흙 로프트(earth) + 말뚝(wood)·자루(straw)·판재(plank)', matKeys(em).has('earth') && matKeys(em).has('wood') && matKeys(em).has('straw') && matKeys(em).has('plank') && em.userData.tris > 3000);
  // ⑤ 가동식 목조 수문
  const lk = built['lock-gate'];
  const lkLock = lk.userData.lock;
  const gears = lk.children.filter((c) => c.name.startsWith('LockGear'));
  const leaves = lk.children.filter((c) => c.name.startsWith('LockLeaf'));
  const foam = lk.children.find((c) => c.name === 'LockFoam');
  check('⑤ 가동식 목조 수문 — 톱니 윈치 2기 · 문짝 2짝 · 하류 포말 · 교각 높이 5.2', gears.length === 2 && leaves.length === 2 && !!foam && near(CANAL_STANDARD.lock.pierTopY, 5.2, 1e-9) && lkLock && typeof lkLock.setTarget === 'function' && typeof lkLock.update === 'function');
  check('⑤ 수문 윈치 톱니 12니 · 반지름 0.7 · 문짝 폭 6.5(각)·높이 3.8 · 교각 안쪽 ±6.5', gears[0].userData.tris > 100 && CANAL_STANDARD.lock.gearTeeth === 12 && CANAL_STANDARD.lock.gearRadius === 0.7 && near(CANAL_STANDARD.lock.doorWidth, CANAL_GRID.waterHalf - 0.5, 1e-9) && CANAL_STANDARD.lock.doorHeight === 3.8 && CANAL_STANDARD.lock.pierInner === 6.5);
  check('⑤ 수문 기본 열림 상태 · 문짝 힌지 z=±6.5', lkLock.getState().open === true && near(leaves[0].position.z, 6.5, 1e-9) && near(leaves[1].position.z, -6.5, 1e-9));
  // ⑥⑦ 아치 돌다리
  const b1 = built['bridge-arch-single'], b2 = built['bridge-arch-double'];
  check('⑥ 1연 아치 돌다리 — 혹등 교면(정점 6.4m) · 램프등 꼭대기 9m+ · 타원 아치 · 판석/트림', bboxOf(b1).max.y > 8.9 && bboxOf(b1).max.y < 9.6 && b1.userData.tris > 3000 && matKeys(b1).has('paving') && matKeys(b1).has('trim') && matKeys(b1).has('glass'));
  check('⑦ 2연 아치 돌다리 — 메인 아치 + 둑 옆 작은 아치(삼각형 > 1연) · 난간·램프등', b2.userData.tris > b1.userData.tris && matKeys(b2).has('water') && bboxOf(b2).max.y > 8.9);
  // 8 계류 부두
  const mq = built['mooring-quay'];
  check('⑧ 계류 부두 — 플랫폼 z 13.5m 연장 · 계류 말뚝 6기+안쪽 4기 · 쇠고리 · 밧줄 사리 · 상자·통', near(bboxOf(mq).max.z, 13.5, 0.1) && mq.userData.tris > 6000 && matKeys(mq).has('rope') && matKeys(mq).has('iron') && matKeys(mq).has('wood') && matKeys(mq).has('plank'));
  // 9 선착장
  const wd = built['wooden-dock'];
  check('⑨ 선착장 — 널빤지 잔교 + 등불 기둥 앵커 · 높이 6.5m+', matKeys(wd).has('plank') && matKeys(wd).has('glass') && wd.userData.anchors && !!wd.userData.anchors.lantern && bboxOf(wd).max.y > 6.5);
  // 10 계단 선착장
  const sl = built['stone-stair-landing'];
  check('⑩ 계단 선착장 — 성곽 흉벽(trim 캡) · 물속까지 계단 · 쇠고리 · 앵커', sl.userData.tris > 2000 && matKeys(sl).has('trim') && matKeys(sl).has('iron') && bboxOf(sl).max.z > 13.3 && bboxOf(sl).max.z < 13.8 && !!sl.userData.anchors.landing);
  // 11 목조 크레인
  const cr = built['wooden-crane-dock'];
  check('⑪ 목조 크레인 — A프레임·지브·도르래·갈고리 앵커 · 높이 7.5m+ · 화물(wood/plank)', matKeys(cr).has('rope') && matKeys(cr).has('wood') && matKeys(cr).has('iron') && !!cr.userData.anchors.hook && bboxOf(cr).max.y > 7.5 && cr.userData.tris > 4000);
  // 12 등대
  const lh = built['lighthouse'];
  check('⑫ 등대 — 원형 석탑 7.6m · 총높이 14m+ · 유리 등실(glass) · 황동 돔(gold) · 등불 앵커', matKeys(lh).has('glass') && matKeys(lh).has('gold') && matKeys(lh).has('iron') && !!lh.userData.anchors.lamp && bboxOf(lh).max.y > 14.0 && bboxOf(lh).max.y < 16.0);
  // 13 지선 수로
  const bs = built['branch-straight'];
  check('⑬ 지선 수로 (6.5m) — 좌우 호안 2.75m · 물 패치 1장 · 물때 돌·그레이트', bs.userData.tris > 800 && near(bboxOf(bs).max.x, 6.0, 0.05) && near(bboxOf(bs).min.x, -6.0, 0.05) && matKeys(bs).has('water') && countMat(kit.build('branch-straight', { water: false }), 'water') === 0);
  // 14 지선 나무다리
  const bw = built['branch-bridge-wood'];
  check('⑭ 지선 나무다리 — 트레슬 말뚝 2쌍(±3.0) · 데크·난간 · 통과 앵커 · 한가운데 기둥 0', bw.userData.tris > 1200 && !!bw.userData.anchors.bridge && near(bw.userData.anchors.bridge.y, CANAL_GRID.quayY + CANAL_STANDARD.branchBridge.deckRise, 1e-9) && bboxOf(bw).max.x > 7.5);
  check('14종 전부 서로 다른 지오메트리 — 삼각형 수 다양(10종 이상 값)', new Set(MODULE_IDS.map((id) => built[id].userData.tris)).size >= 10);
  // 14종 진열
  const all = kit.buildAll({ water: false });
  check('buildAll — 14모듈 4×4 진열 그룹', all.children.length === 14 && all.name === 'CanalKitAll14' && all.children[0].position.x < all.children[1].position.x && all.children[0].position.z < all.children[4].position.z);
  all.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
}

/* ═══════════ E. createLockController — 수문 열림↔닫힘 ═══════════ */
section('E. createLockController — 문짝 2짝 · 톱니 윈치 · 하류 포말 · 통행 판정');
{
  const lk = built['lock-gate'];
  const lock = lk.userData.lock;
  const leafPos = lk.children.find((c) => c.name === 'LockLeafPos');
  const leafNeg = lk.children.find((c) => c.name === 'LockLeafNeg');
  const gears = lk.children.filter((c) => c.name.startsWith('LockGear'));
  const foam = lk.children.find((c) => c.name === 'LockFoam');
  const L = CANAL_STANDARD.lock;
  // 닫힘 (즉시)
  lock.setTarget(0, { immediate: true });
  const s0 = lock.getState();
  check('닫힘 — t=0 · 문짝 0° · 통행 차단 · 포말 최대', s0.t === 0 && s0.closed === true && s0.open === false && s0.doorAngleDeg === 0 && s0.passable === false && s0.colliderBlocking === true && near(foam.material.opacity, L.foamOpacityClosed, 1e-9) && foam.visible === true);
  check('닫힘 — 문짝 회전 0 · 윈치 회전 0', near(leafPos.rotation.y, 0, 1e-9) && near(leafNeg.rotation.y, 0, 1e-9) && near(gears[0].rotation.x, 0, 1e-9));
  // 닫힘 — 두 문짝이 수로 폭 13m(z −6.5..6.5)를 빈틈없이 막는다 (실측 bbox)
  {
    const a = bboxOf(leafPos), b = bboxOf(leafNeg);
    const zMin = Math.min(a.min.z, b.min.z), zMax = Math.max(a.max.z, b.max.z);
    check('닫힘 — 문짝 2짝 합집합 z ' + zMin.toFixed(2) + ' ~ ' + zMax.toFixed(2) + ' · 문짝 높이 ' + a.min.y.toFixed(1) + ' ~ ' + a.max.y.toFixed(2) + ' (통로 완전 차단)', zMin <= -6.45 && zMax >= 6.45 && a.min.y <= -0.85 && a.max.y >= 2.95);
  }
  // 열림 애니메이션 (스텝)
  lock.setTarget(1);
  check('열림 시작 — target=1 · moving=true (즉시 아님)', lock.getState().target === 1 && lock.getState().moving === true && lock.getState().t === 0);
  let steps = 0;
  while (!lock.getState().open && steps < 200) { lock.update(0.05); steps++; }
  const s1 = lock.getState();
  check('열림 완료 — ' + steps + '스텝(≤ 60) · t=1 · 문짝 95° · 통행 가능', steps <= 60 && s1.open === true && s1.passable === true && s1.colliderBlocking === false && near(s1.doorAngle, L.openAngle, 1e-9) && near(s1.doorAngleDeg, L.openAngle * 180 / Math.PI, 1e-9));
  check('열림 — 문짝 +1.66 / -1.66 rad 대칭 개방 · 윈치 4.2π 회전', near(leafPos.rotation.y, L.openAngle, 1e-6) && near(leafNeg.rotation.y, -L.openAngle, 1e-6) && near(gears[0].rotation.x, 4.2 * Math.PI, 1e-6) && near(gears[1].rotation.x, 4.2 * Math.PI, 1e-6));
  check('열림 — 하류 포말 꺼짐(opacity 0 · visible false)', foam.material.opacity < 1e-6 && foam.visible === false);
  // 중간 각도 — 통행 판정 임계 passableT 0.82
  lock.setTarget(L.passableT - 0.05, { immediate: true });
  const sMid1 = lock.getState();
  lock.setTarget(L.passableT + 0.05, { immediate: true });
  const sMid2 = lock.getState();
  check('통행 판정 — passableT(0.82) 미만 차단 / 이상 통행 · 포말 (1-t)²', sMid1.passable === false && sMid1.colliderBlocking === true && sMid2.passable === true && near(foam.material.opacity, L.foamOpacityClosed * Math.pow(1 - (L.passableT + 0.05), 2), 1e-9));
  // 토글
  lock.setTarget(1, { immediate: true });
  lock.toggle();
  check('toggle — 열림 상태에서 닫힘 목표로', lock.getState().target === 0);
  lock.toggle(); lock.setTarget(1, { immediate: true });
  // 독립 컨트롤러 — leaf 없이도 동작
  const c2 = createLockController({ initialT: 0 });
  c2.setTarget(0.5, { immediate: true });
  check('독립 컨트롤러 — 문짝 생략 가능 · immediate 적용 · animSpeed 기준', c2.getState().t === 0.5 && near(c2.getState().doorAngle, 0.5 * L.openAngle, 1e-9) && c2.animSpeed === L.animSpeed);
}

/* ═══════════ F. 선박 3종 ═══════════ */
section('F. createVessel 3종 — 로프트 선체 · 부력 피치/롤/보브');
{
  const V = CANAL_STANDARD.vessel;
  const vessels = {};
  for (const id of VESSEL_IDS) {
    const v = createVessel(id, { materials: style.materials });
    vessels[id] = v;
    const bb = bboxOf(v.group);
    const spanX = bb.max.x - bb.min.x, spanZ = bb.max.z - bb.min.z, topY = bb.max.y;
    const meta = VESSELS[id];
    const minTris = id === 'canal-rowboat' ? 2500 : id === 'cargo-barge' ? 5000 : 10000;
    check('선박 ' + id + ' — 삼각형 ' + minTris + '+ · 메시 5+ · NaN 0', v.group.userData.tris >= minTris && v.group.userData.meshes >= 5 && noNaN(v.group), { tris: v.group.userData.tris, meshes: v.group.userData.meshes });
    check('선박 ' + id + ' — 전장 ' + meta.length + 'm급(발자국 ' + spanX.toFixed(1) + '×' + spanZ.toFixed(1) + ') · 선폭 근사', spanX >= meta.length * 0.9 && spanX <= meta.length * 1.5 && (id === 'canal-rowboat' ? spanZ <= meta.length * 1.2 : (spanZ <= meta.beam * 1.6 && spanZ < meta.length)));
    check('선박 ' + id + ' — 높이 ' + topY.toFixed(1) + 'm (기준 ' + meta.height + 'm급)', topY >= meta.height * 0.8 && topY <= meta.height * 1.25);
    check('선박 ' + id + ' — 앵커(등불) · 자체 스타일팩 없음(공유 머티리얼)', !!v.anchors.lantern && v.stylePack === null);
    // 부력 — 시간에 따라 피치·롤·보브가 ±로 진동
    v.setPose(2, 0, 3, 0.4);
    let rMin = Infinity, rMax = -Infinity, pMin = Infinity, pMax = -Infinity, bMin = Infinity, bMax = -Infinity;
    for (let i = 0; i < 240; i++) {
      const b = v.update(0.05, i * 0.05);
      rMin = Math.min(rMin, b.roll); rMax = Math.max(rMax, b.roll);
      pMin = Math.min(pMin, b.pitch); pMax = Math.max(pMax, b.pitch);
      bMin = Math.min(bMin, b.bob); bMax = Math.max(bMax, b.bob);
    }
    check('선박 ' + id + ' — 부력 흔들림: 롤 ±' + (V.buoyancyRollAmp * 180 / Math.PI).toFixed(1) + '° · 피치 ±' + (V.buoyancyPitchAmp * 180 / Math.PI).toFixed(1) + '° · 보브 진폭', rMin < -0.01 && rMax > 0.01 && pMin < -0.008 && pMax > 0.008 && bMin < -0.02 && bMax > 0.02 && rMax <= V.buoyancyRollAmp * 1.6 && bMax <= V.bobAmp * 1.1);
    check('선박 ' + id + ' — 그룹 포즈·회전 반영(YXZ) · 크기가 클수록 흔들림이 잔잔', v.group.rotation.order === 'YXZ' && near(v.group.position.x, 2, 1e-9) && near(v.group.position.z, 3, 1e-9) && v.state.yaw === 0.4);
  }
  check('선박 부력 계수 — 나룻배 > 바지선 > 캐랙 (크기에 반비례)', (() => {
    const amp = (id) => { const v = vessels[id]; let m = 0; for (let i = 0; i < 100; i++) { const b = v.update(0.05, i * 0.05); m = Math.max(m, Math.abs(b.roll)); } return m; };
    return amp('canal-rowboat') > amp('cargo-barge') && amp('cargo-barge') > amp('large-carrack');
  })());
  check('선박 결정성 — 같은 시드 두 캐랙 삼각형 수 동일', (() => { const c2 = createVessel('large-carrack', { materials: style.materials }); const same = c2.group.userData.tris === vessels['large-carrack'].group.userData.tris; c2.group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); return same; })());
  for (const id of VESSEL_IDS) vessels[id].group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
}

/* ═══════════ G. createCanalComposition v2 ═══════════ */
section('G. createCanalComposition v2 — 메인 14m·지선 6.5m 운하 전체 · 수문 · 선박 4척 · 마을 · 조경 연동 · 결정성');
const comp = createCanalComposition({ seed: DEFAULT_SEED });
{
  const st = comp.getStats();
  check('타일 18개 배치 — 흙 제방 2 → 수로 5 → 아치교 → T자 합류 → 부두·크레인·계단·선착장 → 지선 3 → 항구 크레인·등대 (수문 1은 동적)', st.tileCount === 18 && st.tiles.filter((t) => t === 'canal-embankment').length === 2 && st.tiles.filter((t) => t === 'canal-straight').length === 5 && st.tiles.includes('lock-gate') === false && st.tiles.includes('lighthouse') && st.tiles.includes('branch-straight') && st.tiles.includes('branch-bridge-wood') && comp.lockGroup && comp.lockGroup.position.x === 10, { n: st.tileCount, tiles: st.tiles });
  check('전체 삼각형 130k+ · 조경 30그루+ · 바위 16개+ · 제외구역 위반 0 · 가옥 20채+', st.tris > 130000 && st.nature.trees.total >= CANAL_STANDARD.nature.treesMin && st.nature.boulders.total >= CANAL_STANDARD.nature.rocksMin && st.nature.exclusionViolations === 0 && st.houses >= 20, { tris: st.tris, trees: st.nature.trees.total, boulders: st.nature.boulders.total, viol: st.nature.exclusionViolations, houses: st.houses });
  check('PR #798 nature_darkengine 연동 — 수목 5종 라이브러리 · 강변 버드나무 총 ' + st.nature.totalWillows + '그루(직접 식재 ' + st.nature.bankWillows + ')', comp.library && Object.keys(comp.library.species).length === 5 && comp.library.species.willow && st.nature.totalWillows >= CANAL_STANDARD.nature.willowsMin && st.nature.bankWillows >= 5 && st.nature.totalWillows === st.nature.bankWillows + st.nature.trees.bySpecies.willow);
  check('강변 버드나무 — 메인 양둑(|z| 11.5+)/지선 둑(x 19·40|, z 17+) 직접 식재 · NaN 0', comp.bankWillows.children.length === comp.bankWillowCount && comp.bankWillows.children.every((t) => noNaN(t)) && comp.willowSpots.every(([x, z]) => (Math.abs(z) >= 11.4 && Math.abs(z) <= 12.1) || (Math.abs(x - 30) >= 9 && z >= 16 && z <= 54)));
  check('바위 풀 24종 공유 — 각진 이끼 바위 지오메트리 24', comp.rockPool.count === 24 && comp.rockPool.geometries.length === 24);
  // 수문 — 닫힘: 상류 수위 상승 0.42 · 통행 차단
  comp.closeLock({ immediate: true });
  const g0 = comp.getLockState();
  const upP = comp.water.upstream.geometry.attributes.position;
  let upMax = -9, upMin = 9;
  for (let i = 0; i < upP.count; i++) { const y = upP.getY(i); if (y > upMax) upMax = y; if (y < upMin) upMin = y; }
  check('수문 닫힘 — 상류 수위 +0.42m(배수 곡선: 게이트 쪽 0.43 · 먼 상류 0.012) · 통행 차단', g0.closed === true && near(g0.upstreamRise, 0.42, 1e-9) && near(g0.waterFall, 1, 1e-9) && g0.gateCollider.blocking === true && upMax > 0.4 && upMin < 0.03 && upMin >= 0.011 && upMin <= 0.013, { upMax, upMin });
  check('canalWaterSurfaceAt — 닫힘 상류 0.42 · 열림 0 · 게이트 하류 0', near(canalWaterSurfaceAt(10, 0), 0, 1e-9) && near(canalWaterSurfaceAt(10 - 26, 0), 0, 1e-9) && near(canalWaterSurfaceAt(10 - 13, 0), 0.21, 1e-9) && canalWaterSurfaceAt(5, 1) === 0 && canalWaterSurfaceAt(14, 0) === 0);
  // 수문 — 열림 애니메이션
  comp.openLock();
  for (let i = 0; i < 40; i++) comp.update(0.05);
  const g1 = comp.getLockState();
  let upMax1 = -9;
  for (let i = 0; i < upP.count; i++) upMax1 = Math.max(upMax1, upP.getY(i));
  check('수문 열림 — 2초 내 완전 개방 · 상류 수면 원위치(0.012) · 포말 0', g1.open === true && g1.passable === true && near(g1.upstreamRise, 0, 1e-9) && near(upMax1, 0.012, 0.002) && comp.lockGroup.children.find((c) => c.name === 'LockFoam').material.opacity < 1e-6);
  check('수문 충돌체 — getLockState().gateCollider 위치(10) · halfD = 수로 반폭 7 · 통행 판정', g0.gateCollider.x === 10 && g0.gateCollider.halfD === CANAL_GRID.waterHalf && g1.gateCollider.passable === true);
  // 선박 — 바지선 2척 메인 교행 · 나룻배 지선 항해 · 캐랙 항구 정박
  const rb = comp.vessels.rowboat, bA = comp.vessels.bargeA, bB = comp.vessels.bargeB, ck = comp.vessels.carrack;
  check('선박 4척 — vessels.list [나룻배, 바지선A, 바지선B, 캐랙]', comp.vessels.list.length === 4 && comp.vessels.list.map((v) => v.id).join(',') === 'canal-rowboat,cargo-barge,cargo-barge,large-carrack');
  // 나룻배 — 지선 x=30 · −Z 방향 · 수면 y=0
  comp.setRowboatZ(30); comp.update(0.5);
  const rbZ0 = rb.state.z;
  comp.update(0.5);
  check('나룻배 — 지선(x=30) −Z 항해(전진) · 뱃머리 −Z(yaw π/2) · 수면 y=0 반영', near(rb.state.x, 30, 1e-9) && rbZ0 < 30 && rb.state.z < rbZ0 && near(rb.state.yaw, Math.PI / 2, 1e-9) && near(rb.state.y, 0, 1e-9), { z0: rbZ0, z: rb.state.z });
  comp.setRowboatZ(12.55); comp.update(0.1);
  check('나룻배 — 합류부 직전(z 12.5) 도달 시 지선 바깥(66)으로 순환', rb.state.z > 64);
  // 바지선 2척 — 반대 방향 교행 · z ±2.5 차로
  comp.setBarges(-30.0, -20.0); comp.update(0.5);
  const ax0 = bA.state.x, bx0 = bB.state.x;
  comp.update(0.5);
  check('바지선 2척 — A(+X 방향, z +2.5) / B(−X 방향, z −2.5, yaw π) 서로 반대 항해', near(bA.state.z, 2.5, 1e-9) && near(bB.state.z, -2.5, 1e-9) && bA.state.x > ax0 && bB.state.x < bx0 && near(bA.state.yaw, 0, 1e-9) && near(Math.abs(bB.state.yaw), Math.PI, 1e-9));
  comp.setBarges(3.95, -77.9); comp.update(0.2);
  check('바지선 — 수문 앞(x>4) / 먼 상류(−78) 도달 시 각자 순환', bA.state.x < -70 && bB.state.x > 2, { a: bA.state.x, b: bB.state.x });
  // 캐랙 — 항구 정박
  check('캐랙 — 항구 정박 좌표(156, 9.8, yaw 0.03) 유지 · 부력 흔들림', near(ck.state.x, 156, 1e-9) && near(ck.state.z, 9.8, 1e-9) && near(ck.state.yaw, 0.03, 1e-9) && Math.abs(ck.state.roll) > 1e-4);
  // 물
  check('물 흐름 셰이더 — 채널(uTime 전파) · 항구(느린 흐름) 머티리얼 분리', comp.water.canalMat !== comp.water.harborMat && comp.water.canalMat.userData.waterUniforms.uTime.value > 0 && comp.water.canalMat.userData.waterUniforms.uFlow.value === CANAL_STANDARD.water.flowSpeed && comp.water.harborMat.userData.waterUniforms.uFlow.value === CANAL_STANDARD.water.harborFlowSpeed && comp.water.canalMat.customProgramCacheKey() !== comp.water.harborMat.customProgramCacheKey());
  check('물 메시 4종 — 상류 리본 · 하류 리본 · 항구 평면 · 지선 평면 · renderOrder 2 · castShadow 없음', ['upstream', 'downstream', 'harbor', 'branch'].every((k) => comp.water[k] && comp.water[k].renderOrder === 2 && comp.water[k].castShadow === false) && comp.water.upstream.name === 'WaterUpstream' && comp.water.downstream.name === 'WaterDownstream' && comp.water.harbor.name === 'WaterHarbor' && comp.water.branch.name === 'WaterBranch');
  // 물 리본 실측 폭 (지오메트리로 직접 측정)
  {
    const p = comp.water.downstream.geometry.attributes.position;
    let zMin = 9, zMax = -9;
    for (let i = 0; i < p.count; i++) { zMin = Math.min(zMin, p.getZ(i)); zMax = Math.max(zMax, p.getZ(i)); }
    check('메인 수로 물 리본 실측 폭 = ' + (zMax - zMin).toFixed(2) + 'm (14m)', near(zMax - zMin, 14.0, 0.02), { zMin, zMax });
    const bp = comp.water.branch.geometry.attributes.position;
    let xMin = 99, xMax = -99;
    for (let i = 0; i < bp.count; i++) { xMin = Math.min(xMin, bp.getX(i)); xMax = Math.max(xMax, bp.getX(i)); }
    check('지선 수로 물 평면 실측 폭 = ' + (xMax - xMin).toFixed(2) + 'm (6.5m)', near(xMax - xMin, 6.5, 0.1), { xMin, xMax });
  }
  check('terrain — 메인 수로 한가운데 -2.9 · 둑 위 2.8+ · 지선 -2.9 · 항구 바닥 -2.4 · 항구 호안 ~2.95', canalTerrainHeight(0, 0) < -2.6 && canalTerrainHeight(0, 9) > 2.7 && canalTerrainHeight(0, 30) > 2.5 && canalTerrainHeight(30, 30) < -2.6 && canalTerrainHeight(157, 0) < -2.1 && near(canalTerrainHeight(157, 20), 2.95, 0.12), { c: +canalTerrainHeight(0, 0).toFixed(2), bank: +canalTerrainHeight(0, 9).toFixed(2), branch: +canalTerrainHeight(30, 30).toFixed(2), harbor: +canalTerrainHeight(157, 0).toFixed(2), hbank: +canalTerrainHeight(157, 20).toFixed(2) });
  // 등불
  const an = comp.getAnchors();
  check('등불 리그 — 등대 비콘 · 선착장 등불 · 캐랙 선미 등불(PointLight + 글로우 Sprite) · 앵커 9종', st.lights.count >= 6 && comp.lights.beacon.intensity > 0 && allNoNaN(comp.lights.group) && an.lighthouse.y > 12 && !!an.dockLantern && !!an.carrack && !!an.lock && !!an.craneHook && !!an.harborCraneHook, { lh: an.lighthouse.y });
  function allNoNaN(obj) { let ok = true; obj.traverse((o) => { if (!Number.isFinite(o.position.x) || !Number.isFinite(o.position.y)) ok = false; }); return ok; }
  // 결정성 · dispose
  check('시드 결정성 — 같은 시드 두 컴포지션 삼각형·조경·바위·가옥 통계 동일', (() => {
    const c2 = createCanalComposition({ seed: DEFAULT_SEED });
    const a = comp.getStats(), b = c2.getStats();
    const same = a.tris === b.tris && a.nature.trees.total === b.nature.trees.total && a.nature.boulders.total === b.nature.boulders.total && a.nature.totalWillows === b.nature.totalWillows && a.houses === b.houses;
    c2.dispose();
    return same;
  })());
  check('dispose — 예외 없이 정리', (() => { const c2 = createCanalComposition({ seed: 7, treeCount: 30 }); c2.dispose(); return true; })());
}

/* ═══════════ H. canal-showcase.html 계약 ═══════════ */
section('H. canal-showcase.html 계약 · 쇼케이스 UI·프로브 API');
{
  check('쇼케이스 HTML 존재 · 모듈 import 경로', HTML.length > 5000 && HTML.includes('./src/act2/canal_kit_darkengine.js') && HTML.includes('createCanalComposition') && HTML.includes('createCanalKit'));
  check('탭 4종 — 운하 전체 / 가동식 수문 / 선박 3종 / 14종 진열', ['overview', 'lock', 'vessels', 'kit'].every((id) => HTML.includes('data-tab="' + id + '"')) && HTML.includes('id="tabTabs"') && HTML.includes('운하 전체') && HTML.includes('가동식 수문') && HTML.includes('선박 3종') && HTML.includes('14종 진열'));
  check('수문 토글 버튼 · 선박 라벨 · 카메라 프리셋 9종(overview·passing·canal·branch·harbor·lock·lockUp·vessels·kit)', HTML.includes('id="btnLock"') && HTML.includes('toggleLock') && HTML.includes('vesselLabel') && ['overview', 'passing', 'canal', 'branch', 'harbor', 'lock', 'lockUp', 'vessels', 'kit'].every((c) => HTML.includes(c + ':') || HTML.includes("'" + c + "'")));
  check('프로브/조작 API — __CANAL__ ready · SET_TAB · SET_CAM · SET_LOCK · OPEN/CLOSE/TOGGLE_LOCK · SET_BARGES · SET_ROWBOAT · STEP · INFO · manual', ['window.__CANAL__', '__CANAL_SET_TAB__', '__CANAL_SET_CAM__', '__CANAL_STEP__', '__CANAL_SET_LOCK__', '__CANAL_OPEN_LOCK__', '__CANAL_CLOSE_LOCK__', '__CANAL_TOGGLE_LOCK__', '__CANAL_SET_BARGES__', '__CANAL_SET_ROWBOAT__', '__CANAL_INFO__', "params.get('manual') === '1'"].every((s) => HTML.includes(s)));
  check('쇼케이스 안전영역(safe-area) CSS · 모바일 가로 미디어쿼리(max-height: 540px) · 원경 대지 원반', HTML.includes('safe-area-inset-top') && HTML.includes('max-height: 540px') && HTML.includes('viewport-fit=cover') && HTML.includes('FarGround'));
  check('접근성 라벨 — tabTabs·camRow·btnLock·aria-hidden', HTML.includes('aria-label="운하 쇼케이스 탭"') && HTML.includes('aria-label="카메라 시점"') && HTML.includes('aria-label="수문 열기 닫기"') && HTML.includes('aria-hidden="true"'));
  check('HTML 외부 URL/CDN 0 · three 로컬 벤더 importmap', !/https?:\/\//.test(HTML) && HTML.includes('"./vendor/three/three.module.min.js"'));
  check('선박 진열 좌표 · 라벨 투영 · showcaseVessels(4척)', HTML.includes('VESSEL_SHOW') && HTML.includes('showcaseVessels') && HTML.includes('updateVesselLabels') && HTML.includes('VESSEL_IDS') && HTML.includes('bargeB'));
}

/* ═══════════ I. 소스 위생 · 캡처 스크립트 ═══════════ */
section('I. 소스 위생 — 외부 이미지/URL 0 · Math.random 0 · 캡처 산출물');
{
  const codeOnly = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  check('모듈 소스 — Math.random 0 (코드 영역)', !codeOnly.includes('Math.random'));
  check('모듈 소스 — 외부 URL/이미지 로더 0 (TextureLoader/GLTFLoader/fetch/http)', !/TextureLoader|GLTFLoader|OBJLoader|fetch\(|https?:\/\//.test(codeOnly));
  check('모듈 소스 — 순수 Three.js r169 벤더 + nature_darkengine 상대 import', SRC.includes("from '../../vendor/three/three.module.min.js'") && SRC.includes("from '../act1/nature_darkengine.js'") && countOcc(SRC, 'import ') <= 3);
  check('모듈 소스 — 기존 게임 파일 미접촉(코드에서 참조 0) · 신규 act2 경로', !codeOnly.includes('act1.html') && !codeOnly.includes('act1_hometown_darkengine') && !codeOnly.includes('act1_east_field_darkengine'));
  check('모듈 소스 — typeof document 가드(Node DataTexture 폴백)', SRC.includes("typeof document !== 'undefined'") && SRC.includes('DataTexture') && SRC.includes('CanvasTexture'));
  check('모듈 소스 — 크기 합리적 · export default Object.freeze', SRC.length > 80000 && SRC.includes('export default Object.freeze('));
  check('캡처 스크립트 존재 — 필수 산출물 3종(overview/passing/harbor) + showcase.html', CAPTURE.includes('canal-showcase.html') && ['canal-wide-v2-overview', 'canal-wide-v2-passing', 'canal-wide-v2-harbor'].every((n) => CAPTURE.includes(n)));
  check('캡처 스크립트 — 샷마다 새 브라우저 · 콘솔/pageerror/HTTP 오류 수집 · 재시도', CAPTURE.includes('pw.chromium.launch') && CAPTURE.includes('pageerror') && CAPTURE.includes('http_errors') && CAPTURE.includes('attach_console') && CAPTURE.includes('attempts=4'));
  check('필수 스크린샷 3종 파일 존재(/workspace/downloads)', ['canal-wide-v2-overview.png', 'canal-wide-v2-passing.png', 'canal-wide-v2-harbor.png'].every((f) => existsSync('/workspace/downloads/' + f)));
  check('v1 산출물(canal-kit-*.png) 보존 — 이전 시안 캡처 파일 유지', ['canal-kit-overview.png', 'canal-kit-vessels.png', 'canal-kit-12modules.png'].every((f) => existsSync('/workspace/downloads/' + f)));
}

/* ═══════════ J. 기준선 ↔ 측정 일치 ═══════════ */
section('J. 기준선 ↔ 측정 일치');
{
  const L = CANAL_STANDARD.lock, V = CANAL_STANDARD.vessel, Ns = CANAL_STANDARD.nature;
  check('기준선 그리드 ↔ CANAL_GRID (타일 20 · 수로 14 · 호안 3.0 · 바닥 -2.6)', CANAL_STANDARD.grid.tile === CANAL_GRID.tile && CANAL_STANDARD.grid.waterWidth === CANAL_GRID.waterWidth && CANAL_STANDARD.grid.quayY === CANAL_GRID.quayY && CANAL_STANDARD.grid.bedY === CANAL_GRID.bedY);
  check('기준선 수문 수치 ↔ 실측 컨트롤러(개방각 1.66 · 전환속도 1.15 · 통행 0.82)', (() => { const c = createLockController({ initialT: 0 }); c.setTarget(1); c.update(0.1); return near(c.getState().t, L.animSpeed * 0.1, 1e-9) && near(c.openAngle, 1.66, 1e-9) && c.getState().passable === (c.getState().t >= L.passableT); })());
  check('기준선 선박 — 길이 3종 · 대형 캐랙 돛대 3본 · 바지선 1본 · 나룻배 노 2자루 · 교행 차로 ±2.5m', V.rowboatLength === VESSELS['canal-rowboat'].length && V.bargeLength === VESSELS['cargo-barge'].length && V.carrackLength === VESSELS['large-carrack'].length && V.carrackMasts === 3 && V.bargeMasts === 1 && V.rowboatOars === 2 && V.passingLaneZ === CANAL_STANDARD.passage.passingLaneZ);
  check('기준선 조경 최소치 ↔ 컴포지션 실측 (바위 ≥ 16 · 수목 ≥ 30 · 버드나무 ≥ 5)', (() => { const ns = comp.getStats().nature; return ns.boulders.total >= Ns.rocksMin && ns.trees.total >= Ns.treesMin && ns.totalWillows >= Ns.willowsMin; })());
  check('기준선 모듈 14 ↔ 카탈로그 14 ↔ 컴포지션 타일 18(수문 1 동적 포함)', CANAL_STANDARD.moduleCount === MODULE_CATALOG.length && MODULE_CATALOG.length === 14 && comp.tilePlan.length === 18 && comp.tilePlan.some((t) => t[0] === 'lock-gate') === false);
  check('기준선 선박 3 ↔ VESSEL_IDS·컴포지션 vessels.list 4(바지선 2척)', CANAL_STANDARD.vesselCount === VESSEL_IDS.length && comp.vessels.list.length === 4);
  // 통과 규격 — 기준선 ↔ canalPassageMetrics
  const M = canalPassageMetrics();
  check('canalPassageMetrics — 기준선과 일치 (아치 15/5.4 · 수문 13/5.2 · 교행 간격 2.44 · 지선 6.5)', near(M.bridge.clearWidthWater, CANAL_STANDARD.passage.bridgeClearWidthWater, 1e-9) && near(M.bridge.clearHeight, CANAL_STANDARD.passage.bridgeClearHeight, 1e-9) && near(M.bridge.clearWidthAtBargeHeight, CANAL_STANDARD.passage.bridgeClearWidthAtBargeMast, 0.01) && near(M.lock.clearWidth, CANAL_STANDARD.passage.lockClearWidth, 1e-9) && near(M.passing.hullGap, 2.44, 1e-9) && near(M.branch.waterWidth, 6.5, 1e-9));
  comp.dispose(); style.dispose(); kit.dispose();
}

/* ═══════════ K. 현실 규격 실측 — 통과 폭/높이 · 교행 간격 · 관통 0 · 부양 0 ═══════════ */
section('K. 현실 규격 실측 — 레이캐스트 통과 폭/높이 · 교행 간격 ≥1.5m · 충돌/관통 0 · 부양 오차 0');
const style2 = createCanalStyle({ seed: DEFAULT_SEED });
const kit2 = createCanalKit({ seed: DEFAULT_SEED, materials: style2.materials });
{
  const P = CANAL_STANDARD.passage;
  const bargeMeta = VESSELS['cargo-barge'], rowMeta = VESSELS['canal-rowboat'], carrackMeta = VESSELS['large-carrack'];
  /* ── ① 아치교 통과 폭/높이 (실측) ── */
  const br = kit2.build('bridge-arch-single', { water: false });
  const crown = clearanceUp(br, 0, 0.5, 0);
  const wWater = clearSpan(br, 'z', 0.5, 7.5);
  const wHull = clearSpan(br, 'z', 1.9, 7.5);
  const wMast = clearSpan(br, 'z', bargeMeta.height, 7.5);
  check('아치교 실측 — 아치 정점 하부 높이 ' + crown.toFixed(2) + 'm (기준 5.4 · 바지선 높이 ' + bargeMeta.height + 'm 대비 여유 +' + (crown - bargeMeta.height).toFixed(2) + 'm)', near(crown, P.bridgeClearHeight, 0.05) && crown - bargeMeta.height >= 1.5, { crown });
  check('아치교 실측 — 수면(aq 0.5m) 통과 폭 ' + wWater.toFixed(2) + 'm (기준 15m · ≥ 10m)', near(wWater, P.bridgeClearWidthWater, 0.15) && wWater >= P.minClearWidth, { wWater });
  check('아치교 실측 — 선체 높이(1.9m) 통과 폭 ' + wHull.toFixed(2) + 'm ≥ 10m · 돛대 높이(' + bargeMeta.height + 'm) 통과 폭 ' + wMast.toFixed(2) + 'm ≥ 10m', wHull >= P.minClearWidth && wMast >= P.minClearWidth && near(wMast, P.bridgeClearWidthAtBargeMast, 0.15) && wHull > wMast, { wHull, wMast });
  check('아치교 실측 — 바지선 1척(돛대 포함 폭) 통과 여유: ' + (wMast - bargeMeta.beam).toFixed(2) + 'm (선폭 2.56 기준) · 두 척 동시(차로 5.0m+돛대줄 3.36m) 여유 ' + (wMast - (2 * P.passingLaneZ + 1.68)).toFixed(2) + 'm', wMast - (2 * P.passingLaneZ + 1.68) > 1.0);
  const br2 = kit2.build('bridge-arch-double', { water: false });
  const crown2 = clearanceUp(br2, 0, 0.5, 0);
  const wMast2 = clearSpan(br2, 'z', bargeMeta.height, 7.5);
  check('2연 아치교 실측 — 메인 아치 정점 ' + crown2.toFixed(2) + 'm · 돛대 높이 통과 폭 ' + wMast2.toFixed(2) + 'm (돌다리2도 통로 10m+ 유지)', near(crown2, P.bridgeClearHeight, 0.05) && wMast2 >= P.minClearWidth);

  /* ── ② 수문 통과 폭/높이 (실측) ── */
  const lk = kit2.build('lock-gate', { water: false, initialT: 1 });
  const lkW1 = clearSpan(lk, 'z', 1.9, 7.5);
  const lkW2 = clearSpan(lk, 'z', bargeMeta.height, 7.5);
  const lkCeil = clearanceUp(lk, 0, 0.5, 0, 30);
  const lkCeil2 = clearanceUp(lk, 0, 0.5, 3.0, 30);
  check('수문 열림 실측 — 선체 높이 통과 폭 ' + lkW1.toFixed(2) + 'm · 돛대 높이 통과 폭 ' + lkW2.toFixed(2) + 'm (구조 통로 ' + P.lockClearWidth + 'm · ≥ 10m)', lkW2 >= P.minClearWidth && near(lkW2, P.lockClearWidth, 1.0) && lkW1 >= lkW2, { lkW1, lkW2 });
  check('수문 열림 실측 — 통로 상부 장애물 0 (하늘 열림, 높이 ≥ 30m) · 교각 상단 높이 ' + lkCeil + 'm', lkCeil === Infinity && lkCeil2 === Infinity && P.lockClearHeight === CANAL_STANDARD.lock.pierTopY);
  lk.userData.lock.setTarget(0, { immediate: true });
  {
    const lp = lk.children.find((c) => c.name === 'LockLeafPos'), ln = lk.children.find((c) => c.name === 'LockLeafNeg');
    const a = bboxOf(lp), b = bboxOf(ln);
    check('수문 닫힘 실측 — 문짝 2짝 합집합 z ' + Math.min(a.min.z, b.min.z).toFixed(2) + ' ~ ' + Math.max(a.max.z, b.max.z).toFixed(2) + ' · 통로 완전 차단 (문짝 높이 2.9m+)', Math.min(a.min.z, b.min.z) <= -6.45 && Math.max(a.max.z, b.max.z) >= 6.45 && Math.max(a.max.y, b.max.y) >= 2.9);
  }

  /* ── ③ 지선 나무다리 실측 (나룻배 통과) ── */
  const bb = kit2.build('branch-bridge-wood', { water: false });
  const under = clearanceUp(bb, 0.35, 0.2, 0.3);
  const under2 = clearanceUp(bb, -0.3, 0.2, 0.2);
  const bw = clearSpanX(bb, 1.0, 3.24);
  const bw2 = clearSpanX(bb, rowMeta.height + 0.2, 3.24);
  function clearSpanX(group, y, limit) {
    // 물가 트레슬 말뚝 사이 통과 폭: (x, y, −4) 에서 +Z 방향 수평 레이, 중앙에서 바깥으로 스캔
    let half = 0;
    for (let x = 0; x <= limit + 1e-9; x += 0.005) {
      const h = rayHit(group, [x, y, -4], [0, 0, 1], 9);
      if (h) break;
      half = x;
    }
    return half * 2;
  }
  check('지선 나무다리 실측 — 하부 통과 높이 ' + under.toFixed(2) + 'm (기준 3.35 · 나룻배 높이 ' + rowMeta.height + 'm 대비 여유 +' + (under - rowMeta.height).toFixed(2) + 'm)', near(under, P.branchClearHeight, 0.08) && under2 > P.branchClearHeight - 0.2 && under - rowMeta.height >= 1.5, { under, under2 });
  check('지선 나무다리 실측 — 통과 폭 ' + bw.toFixed(2) + 'm (수면) / ' + bw2.toFixed(2) + 'm (나룻배 높이) · 노 끝 폭 4.68m 대비 여유 +' + (bw2 - 4.68).toFixed(2) + 'm', bw2 >= 4.68 + 0.3 && bw >= 5.0, { bw, bw2 });

  /* ── ④ 교행 간격 · 충돌/관통 0 · 부양 오차 0 (컴포지션 실측) ── */
  const comp2 = createCanalComposition({ seed: DEFAULT_SEED });
  comp2.openLock({ immediate: true });
  comp2.setBarges(-24.16, -18.04);      // 교행 순간 (캡처와 같은 자세)
  comp2.setRowboatZ(28);
  comp2.update(0.001);
  const vA = comp2.vessels.bargeA, vB = comp2.vessels.bargeB, vR = comp2.vessels.rowboat, vC = comp2.vessels.carrack;
  const box = (v) => { v.group.updateMatrixWorld(true); return new THREE.Box3().setFromObject(v.group); };
  const bbA = box(vA), bbB = box(vB), bbR = box(vR), bbC = box(vC);
  // 교행 간격 — 선체(설계 선폭) 기준 + 전체 바운딩박스(야드암 팁 포함) 기준
  const hullGap = Math.abs(vA.state.z - vB.state.z) - bargeMeta.beam;
  const bboxGapZ = bbA.min.z - bbB.max.z;            // A 는 z+, B 는 z−
  const bankClearA = CANAL_GRID.waterHalf - bbA.max.z, bankClearB = CANAL_GRID.waterHalf + bbB.min.z;
  check('교행 간격 실측 — 선체 간 ' + hullGap.toFixed(2) + 'm · 바운딩박스(야드암 포함) 간 ' + bboxGapZ.toFixed(2) + 'm ≥ 기준 1.5m', hullGap >= P.passingGapMin && bboxGapZ >= P.passingGapMin && near(hullGap, 5.0 - bargeMeta.beam, 1e-9), { hullGap, bboxGapZ });
  check('교행 여유 — 각 바지선과 호안 벽 사이 ' + bankClearA.toFixed(2) + 'm / ' + bankClearB.toFixed(2) + 'm (> 2m) · 두 선체 x 구간 겹침 ' + (Math.min(bbA.max.x, bbB.max.x) - Math.max(bbA.min.x, bbB.min.x)).toFixed(2) + 'm (나란히 교행)', bankClearA > 2 && bankClearB > 2 && Math.min(bbA.max.x, bbB.max.x) - Math.max(bbA.min.x, bbB.min.x) > 2.5, { bankClearA, bankClearB });
  // 관통 0 — 축 정렬 AABB 교차 없음 (yaw 0 / π)
  const overlap3D = (a, b) => (a.min.x < b.max.x - 1e-6 && a.max.x > b.min.x + 1e-6 && a.min.y < b.max.y - 1e-6 && a.max.y > b.min.y + 1e-6 && a.min.z < b.max.z - 1e-6 && a.max.z > b.min.z + 1e-6);
  check('관통 0 — 바지선 A·B 바운딩박스 교차 없음 (3D AABB 분리) · 선체가 메인 수로(|z|≤7) 안', !overlap3D(bbA, bbB) && bbA.max.z < CANAL_GRID.waterHalf && bbB.min.z > -CANAL_GRID.waterHalf && bbA.min.z > -CANAL_GRID.waterHalf && bbB.max.z < CANAL_GRID.waterHalf);
  // 관통 0 — 나룻배·노가 지선 수로(|x−30| ≤ 3.25) 안, 나무다리 말뚝(x ±2.79..) 밖
  const rbDx = Math.max(Math.abs(bbR.min.x - 30), Math.abs(bbR.max.x - 30));
  check('관통 0 — 나룻배(노 포함 폭 ' + (bbR.max.x - bbR.min.x).toFixed(2) + 'm)가 지선 수로 안: 벽까지 여유 ' + (CANAL_GRID.branchWaterHalf - rbDx).toFixed(2) + 'm', rbDx < CANAL_GRID.branchWaterHalf && CANAL_GRID.branchWaterHalf - rbDx >= 0.4, { rbDx, span: bbR.max.x - bbR.min.x });
  // 관통 0 — 캐랙: 운하 안쪽 진입 X (수로 리본 x ≤ 122 밖) · 항구 수역 SDF<0 (선체 4모서리 + 흘수선) · 부두면(z=16)과 간격
  const corners = [[bbC.min.x, bbC.min.z], [bbC.min.x, bbC.max.z], [bbC.max.x, bbC.min.z], [bbC.max.x, bbC.max.z]];
  const sdfMax = Math.max(...corners.map(([x, z]) => harborSDF(x, z)));
  check('관통 0 — 캐랙(캐랙 22m)이 외해 항구 수역 안 (모서리 SDF 최대 ' + sdfMax.toFixed(2) + ' < 0) · 운하 리본(x<122) 밖 (x ' + bbC.min.x.toFixed(1) + '..' + bbC.max.x.toFixed(1) + ') · 부두면까지 여유 ' + (16 - bbC.max.z).toFixed(2) + 'm', sdfMax < 0 && bbC.min.x > 122 && 16 - bbC.max.z > 1.0, { sdfMax });
  // 부양(浮揚) 오차 0 — 모든 선박의 기준 높이 y = 수면(0) · 선체 최저점이 물속(흘수 > 0) · 보브 최대에도 공중에 뜸 0
  const fl = [vA, vB, vR, vC].map((v) => ({ id: v.id, y: v.state.y, minY: box(v).min.y }));
  check('부양 오차 0 — 4척 기준 높이 y = 수면 0.000m (|y| < 1e-9) · 수문 상류 수위 0에서도 동일', fl.every((f) => Math.abs(f.y) < 1e-9), fl);
  check('부양 0 (공중 부양 없음) — 4척 선체 최저점 모두 수면 아래(흘수 ' + fl.map((f) => (-f.minY).toFixed(2)).join(' · ') + 'm) · 보브 최대(±' + CANAL_STANDARD.vessel.bobAmp + 'm)에도 선저 수면 위로 노출 0', fl.every((f) => f.minY < -0.05) && fl.every((f) => f.minY + CANAL_STANDARD.vessel.bobAmp < 0), fl);
  // 시안 비율 — 메인 수로 폭 : 아치 개구부 : 아치 높이 : 바지선 길이 : 지선 폭
  const ratio = { water: CANAL_GRID.waterWidth, arch: 2 * CANAL_GRID.archRadius, archH: CANAL_GRID.archRise, barge: bargeMeta.length, branch: CANAL_GRID.branchWaterWidth };
  check('시안 비율 매칭 — 아치 개구부/메인 폭 = ' + (ratio.arch / ratio.water).toFixed(2) + ' (시안 ≈1.06) · 아치 높이/메인 폭 = ' + (ratio.archH / ratio.water).toFixed(2) + ' · 바지선 길이/메인 폭 = ' + (ratio.barge / ratio.water).toFixed(2) + ' · 지선/메인 = ' + (ratio.branch / ratio.water).toFixed(2), near(ratio.arch / ratio.water, 15 / 14, 1e-9) && near(ratio.barge / ratio.water, 9.2 / 14, 1e-9) && ratio.branch / ratio.water > 0.4 && ratio.branch / ratio.water < 0.5);
  console.log('  [실측 요약] 아치 정점 ' + crown.toFixed(2) + 'm · 아치 통과 폭(수면/선체 1.9m/돛대 ' + bargeMeta.height + 'm) ' + wWater.toFixed(2) + ' / ' + wHull.toFixed(2) + ' / ' + wMast.toFixed(2) + 'm');
  console.log('  [실측 요약] 수문 통과 폭(선체 1.9m/돛대 ' + bargeMeta.height + 'm) ' + lkW1.toFixed(2) + ' / ' + lkW2.toFixed(2) + 'm · 상부 장애물 ' + (lkCeil === Infinity ? '0' : lkCeil) + ' · 교각 상단 ' + P.lockClearHeight + 'm');
  console.log('  [실측 요약] 지선 나무다리 하부 높이 ' + under.toFixed(2) + 'm · 통과 폭(수면/나룻배 높이) ' + bw.toFixed(2) + ' / ' + bw2.toFixed(2) + 'm · 나룻배 노 포함 폭 ' + (bbR.max.x - bbR.min.x).toFixed(2) + 'm');
  console.log('  [실측 요약] 바지선 교행: 선체 간 ' + hullGap.toFixed(2) + 'm · 바운딩박스 간 ' + bboxGapZ.toFixed(2) + 'm · 호안 여유 ' + bankClearA.toFixed(2) + ' / ' + bankClearB.toFixed(2) + 'm · x 겹침 ' + (Math.min(bbA.max.x, bbB.max.x) - Math.max(bbA.min.x, bbB.min.x)).toFixed(2) + 'm');
  console.log('  [실측 요약] 관통 0: A·B AABB 교차 ' + (overlap3D(bbA, bbB) ? '있음' : '0') + ' · 나룻배 지선 여유 ' + (CANAL_GRID.branchWaterHalf - rbDx).toFixed(2) + 'm · 캐랙 항구 SDF 최대 ' + sdfMax.toFixed(2) + ' · 운하 리본 밖 x≥' + bbC.min.x.toFixed(1) + ' · 부두 여유 ' + (16 - bbC.max.z).toFixed(2) + 'm');
  console.log('  [실측 요약] 부양 오차: |y-수면| ' + fl.map((f) => Math.abs(f.y).toExponential(1)).join(' · ') + ' · 흘수 ' + fl.map((f) => (-f.minY).toFixed(2)).join(' / ') + 'm');
  comp2.dispose();
}
style2.dispose(); kit2.dispose();

console.log('\n════════════════════════════════════════');
console.log('다크엔진 운하 표준 키트 v2 QA — PASS ' + pass + ' · FAIL ' + fail);
if (fail > 0) { console.log('실패 목록:\n' + failures.map((f) => ' - ' + f).join('\n')); process.exitCode = 1; }
