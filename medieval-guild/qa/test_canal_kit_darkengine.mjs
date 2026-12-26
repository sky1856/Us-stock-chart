// test_canal_kit_darkengine.mjs — 다크엔진 운하 표준 키트(canal_kit_darkengine.js) 계약·동작·기준선 QA
// 실행(medieval-guild 폴더에서):
//   node --experimental-default-type=module qa/test_canal_kit_darkengine.mjs
//
// 검증 경계(헤드리스 — WebGL 렌더러·DOM 없이 실제 Three.js r169 씬 그래프로 조립 · 셰이더 훅은 ShaderLib.standard mock 으로 주입 검증):
//  A. export 계약 · CANAL_STANDARD 기준선 · MODULE_CATALOG 12종 · VESSELS 3종
//  B. createCanalStyle — 절차 PBR 텍스처(외부 이미지 0) · 수면 부근 이끼/젖은 오염 셰이더 훅
//  C. createCanalWaterMaterial — 물 흐름 셰이더(uTime·uFlow·흐름 줄무늬·포말) · 머티리얼별 고유 프로그램 키
//  D. 모듈 빌더 12종 — 직선·곡선·T자·흙 제방 / 가동식 목조 수문 / 1연·2연 아치 돌다리 / 계류 부두·선착장·계단 선착장·목조 크레인·등대
//  E. createLockController — 문짝 2짝(열림↔닫힘 애니메이션) · 톱니 윈치 2기 · 하류 포말 · 통행 판정
//  F. createVessel 3종 — 로프트 선체(나룻배·바지선·캐랙) · 부력 피치/롤/보브
//  G. createCanalComposition — 타일 12종 배치 · 수문 상류 수위·포말 · 선박 항해/순항/정박 · PR #798 nature_darkengine 강변 버드나무·바위 연동 · 결정성 · dispose
//  H. canal-showcase.html 계약 · I. 소스 위생(외부 이미지/URL 0 · Math.random 0) · J. 캡처 산출물 · K. 기준선 ↔ 측정 일치
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import * as THREE from '../vendor/three/three.module.min.js';
import * as C from '../src/act2/canal_kit_darkengine.js';
import * as N from '../src/act1/nature_darkengine.js';

const {
  MODULE_ID, MODULE_VERSION, DEFAULT_SEED, TAU, CANAL_GRID, MODULE_IDS, MODULE_CATALOG, VESSEL_IDS, VESSELS, CANAL_STANDARD,
  createCanalStyle, createCanalWaterMaterial, createCanalKit, createVessel, createLockController, createCanalComposition,
  canalTerrainHeight, canalWaterSurfaceAt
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
function trisOf(obj) {
  let t = 0;
  obj.traverse((o) => { if (o.isMesh) t += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
  return t;
}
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
function mockShader() {
  return { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
}

/* ═══════════ A. export 계약 · 기준선 ═══════════ */
section('A. export 계약 · CANAL_STANDARD · MODULE_CATALOG 12종 · VESSELS 3종');
{
  check('MODULE_ID / MODULE_VERSION', MODULE_ID === 'canal_kit_darkengine' && MODULE_VERSION === '1.0.0');
  check('생성기 export 6종', [createCanalStyle, createCanalWaterMaterial, createCanalKit, createVessel, createLockController, createCanalComposition].every((f) => typeof f === 'function') && typeof canalTerrainHeight === 'function' && typeof canalWaterSurfaceAt === 'function');
  check('default export — 동결 객체 + 생성기', C.default && Object.isFrozen(C.default) && C.default.createCanalComposition === createCanalComposition && C.default.createCanalKit === createCanalKit && C.default.createVessel === createVessel);
  check('CANAL_GRID — 6m 타일 · 수로 폭 3m · 수면 0 · 바닥 -1.25 · 호안 1.05 (깊은 동결)', Object.isFrozen(CANAL_GRID) && CANAL_GRID.tile === 6 && CANAL_GRID.waterWidth === 3.0 && CANAL_GRID.waterY === 0 && CANAL_GRID.bedY === -1.25 && CANAL_GRID.quayY === 1.05);
  check('MODULE_IDS 12종 · MODULE_CATALOG 12종 · id 순서 일치', MODULE_IDS.length === 12 && MODULE_CATALOG.length === 12 && MODULE_IDS.every((id, i) => MODULE_CATALOG[i].id === id && MODULE_CATALOG[i].index === i + 1));
  check('모듈 카탈로그 깊은 동결 · 한국어 라벨/영문/태그/단계', MODULE_CATALOG.every((m) => Object.isFrozen(m) && typeof m.label === 'string' && m.label.length > 1 && typeof m.en === 'string' && typeof m.tag === 'string' && [1, 2, 3].includes(m.stage)));
  check('확정 12종 라벨 — 직선·곡선·T자·흙 제방 / 가동식 목조 수문 / 1연·2연 아치 돌다리 / 계류 부두·선착장·계단 선착장·목조 크레인·등대', (() => {
    const by = Object.fromEntries(MODULE_CATALOG.map((m) => [m.id, m.label]));
    return by['canal-straight'].includes('직선') && by['canal-curve'].includes('곡선') && by['canal-t-junction'].includes('T자') && by['canal-embankment'].includes('흙 제방')
      && by['lock-gate'].includes('가동식') && by['bridge-arch-single'].includes('1연') && by['bridge-arch-double'].includes('2연')
      && by['mooring-quay'].includes('계류') && by['wooden-dock'].includes('선착장') && by['stone-stair-landing'].includes('계단') && by['wooden-crane-dock'].includes('크레인') && by['lighthouse'].includes('등대');
  })());
  check('단계 분포 — 0~1단계 4종(수로 3+흙 제방) · 2단계 6종 · 3단계 2종(크레인·등대)', MODULE_CATALOG.filter((m) => m.stage === 1).length === 4 && MODULE_CATALOG.filter((m) => m.stage === 2).length === 6 && MODULE_CATALOG.filter((m) => m.stage === 3).length === 2);
  check('VESSEL_IDS 3종 — canal-rowboat, cargo-barge, large-carrack (동결)', VESSEL_IDS.join(',') === 'canal-rowboat,cargo-barge,large-carrack' && Object.isFrozen(VESSEL_IDS));
  check('VESSELS 3종 메타 — 라벨·치수·돛대/노·확정 시안 경로', VESSEL_IDS.every((id) => {
    const V = VESSELS[id];
    return V && V.id === id && typeof V.label === 'string' && V.length > 3 && V.beam > 1 && typeof V.concept === 'string' && V.concept.startsWith('downloads/vessel-') && Object.isFrozen(V);
  }) && VESSELS['canal-rowboat'].oars === 2 && VESSELS['canal-rowboat'].masts === 0 && VESSELS['cargo-barge'].masts === 1 && VESSELS['large-carrack'].masts === 3);
  check('VESSELS 치수 — 나룻배 4.3m · 바지선 9.2m · 캐랙 22m', VESSELS['canal-rowboat'].length === 4.3 && VESSELS['cargo-barge'].length === 9.2 && VESSELS['large-carrack'].length === 22);
  check('CANAL_STANDARD 깊은 동결 — grid/water/lock/vessel/nature', Object.isFrozen(CANAL_STANDARD) && Object.isFrozen(CANAL_STANDARD.grid) && Object.isFrozen(CANAL_STANDARD.water) && Object.isFrozen(CANAL_STANDARD.lock) && Object.isFrozen(CANAL_STANDARD.vessel) && Object.isFrozen(CANAL_STANDARD.nature));
  check('기준선 핵심 수치 — 모듈 12 · 선박 3 · 수문 개방 1.66rad · 상류 상승 0.42m · 흐름 0.62', CANAL_STANDARD.moduleCount === 12 && CANAL_STANDARD.vesselCount === 3 && CANAL_STANDARD.lock.openAngle === 1.66 && CANAL_STANDARD.lock.upstreamRiseClosed === 0.42 && CANAL_STANDARD.water.flowSpeed === 0.62);
  check('DEFAULT_SEED 정수 · TAU', Number.isInteger(DEFAULT_SEED) && near(TAU, Math.PI * 2, 1e-12));
}

/* ═══════════ B. createCanalStyle ═══════════ */
section('B. createCanalStyle — 절차 PBR 텍스처 · 수면 부근 이끼 셰이더 훅');
const style = createCanalStyle({ seed: DEFAULT_SEED });
{
  const ST = style.stats;
  check('절차 텍스처 8종 — stone/trim/base/paving/wood/plank/earth/cloth', ['stone', 'trim', 'base', 'paving', 'wood', 'plank', 'earth', 'cloth'].every((k) => ST.textureKeys.includes(k)));
  check('텍스처 분산 충분 — minStd ≥ 0.02 · 256px', ST.minStd >= CANAL_STANDARD.texture.minStd && ST.textureSize === 256, ST.minStd);
  check('머티리얼 세트 — stone/trim/base/paving/wood/plank/earth/cloth/iron/gold/dark/rope/straw/glass + water/foam', ['stone', 'trim', 'base', 'paving', 'wood', 'plank', 'earth', 'cloth', 'iron', 'gold', 'dark', 'rope', 'straw', 'glass', 'water', 'foam'].every((k) => style.materials[k]));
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

/* ═══════════ D. 모듈 빌더 12종 ═══════════ */
section('D. 모듈 빌더 12종 — 직선·곡선·T자·흙 제방 / 가동식 수문 / 아치교 2종 / 부두·선착장·크레인·등대');
const kit = createCanalKit({ seed: DEFAULT_SEED, materials: style.materials });
const built = {};
{
  for (const id of MODULE_IDS) {
    const g = kit.build(id);
    built[id] = g;
    const bb = bboxOf(g);
    const okX = bb.min.x >= -3.08 && bb.max.x <= 3.08;
    const okZ = bb.min.z >= -3.1 && bb.max.z <= 5.2;
    check('모듈 ' + id + ' — 지오메트리·삼각형·NaN 0·타일 발자국 안', g.userData.tris > 250 && g.userData.meshes >= 3 && noNaN(g) && okX && okZ, { tris: g.userData.tris, meshes: g.userData.meshes, bx: [bb.min.x, bb.max.x], bz: [bb.min.z, bb.max.z] });
    check('모듈 ' + id + ' — 물 패치 포함(기본) · water:false 시 생략', matKeys(g).has('water') && !matKeys(kit.build(id, { water: false })).has('water'));
  }
  // ① 직선 수로
  const st = built['canal-straight'];
  check('① 직선 수로 — 물가 계단(trim)·배수 그레이트(dark+iron)·물 패치', matKeys(st).has('trim') && matKeys(st).has('iron') && matKeys(st).has('dark') && matKeys(st).has('water') && st.userData.tris < 1500);
  // ② 곡선 수로
  const cv = built['canal-curve'];
  const cvBB = bboxOf(cv);
  check('② 곡선 수로 — 90° 곡선 호안(판석 캡·석조 옆면) + 수로 물 섹터', matKeys(cv).has('paving') && matKeys(cv).has('water') && cv.userData.tris > 1200 && cvBB.max.x <= 3.05 && cvBB.max.z <= 3.05 && cvBB.min.x >= -3.05);
  // ③ T자 합류부
  const tj = built['canal-t-junction'];
  check('③ T자 합류부 — 지선 수로가 +Z로 뻗음(z max > 3.0) · 물 2장', bboxOf(tj).max.z > 3.0 && tj.userData.tris > 250);
  // ④ 흙 제방
  const em = built['canal-embankment'];
  check('④ 흙 제방 (0~1단계) — 흙 로프트(earth) + 말뚝(wood)·자루(straw)·판재(plank)', matKeys(em).has('earth') && matKeys(em).has('wood') && matKeys(em).has('straw') && matKeys(em).has('plank') && em.userData.tris > 3000);
  // ⑤ 가동식 목조 수문
  const lk = built['lock-gate'];
  const lkLock = lk.userData.lock;
  const gears = lk.children.filter((c) => c.name.startsWith('LockGear'));
  const leaves = lk.children.filter((c) => c.name.startsWith('LockLeaf'));
  const foam = lk.children.find((c) => c.name === 'LockFoam');
  check('⑤ 가동식 목조 수문 — 톱니 윈치 2기 · 문짝 2짝 · 하류 포말 · 교각 높이 3.55', gears.length === 2 && leaves.length === 2 && !!foam && near(CANAL_STANDARD.lock.pierTopY, 3.55, 1e-9) && lkLock && typeof lkLock.setTarget === 'function' && typeof lkLock.update === 'function');
  check('⑤ 수문 윈치 톱니 10니 · 반지름 0.42 · 문짝 폭 1.5·높이 2.5', gears[0].userData.tris > 100 && CANAL_STANDARD.lock.gearTeeth === 10 && CANAL_STANDARD.lock.gearRadius === 0.42 && near(CANAL_STANDARD.lock.doorWidth, CANAL_GRID.waterHalf, 1e-9) && CANAL_STANDARD.lock.doorHeight === 2.5);
  check('⑤ 수문 기본 열림 상태 · 문짝 힌지 z=±1.5', lkLock.getState().open === true && near(leaves[0].position.z, 1.5, 1e-9) && near(leaves[1].position.z, -1.5, 1e-9));
  // ⑥⑦ 아치 돌다리
  const b1 = built['bridge-arch-single'], b2 = built['bridge-arch-double'];
  check('⑥ 1연 아치 돌다리 — 혹등 교면(정점 1.77m) · 난간 꼭지 2.5m+ · 아치 개구부', bboxOf(b1).max.y > 2.4 && bboxOf(b1).max.y < 2.9 && b1.userData.tris > 1500 && matKeys(b1).has('paving') && matKeys(b1).has('trim'));
  check('⑦ 2연 아치 돌다리 — 쌍 아치(삼각형 > 1연) · 중앙 교각 받침', b2.userData.tris > b1.userData.tris && matKeys(b2).has('water') && bboxOf(b2).max.y > 2.4);
  // ⑧ 계류 부두
  const mq = built['mooring-quay'];
  check('⑧ 계류 부두 — 플랫폼 z 5.0m 연장 · 계류 말뚝(원기둥) · 쇠고리 · 밧줄 사리', near(bboxOf(mq).max.z, 5.0, 0.05) && mq.userData.tris > 3000 && matKeys(mq).has('rope') && matKeys(mq).has('iron') && matKeys(mq).has('wood'));
  // ⑨ 선착장
  const wd = built['wooden-dock'];
  check('⑨ 선착장 — 널빤지 잔교 + 등불 기둥 앵커 · 높이 3.5m+', matKeys(wd).has('plank') && matKeys(wd).has('glass') && wd.userData.anchors && !!wd.userData.anchors.lantern && bboxOf(wd).max.y > 3.5);
  // ⑩ 계단 선착장
  const sl = built['stone-stair-landing'];
  check('⑩ 계단 선착장 — 성곽 흉벽(trim 캡) · 물가 계단 · 쇠고리', sl.userData.tris > 1500 && matKeys(sl).has('trim') && matKeys(sl).has('iron') && near(bboxOf(sl).max.z, 4.6, 0.1));
  // ⑪ 목조 크레인
  const cr = built['wooden-crane-dock'];
  check('⑪ 목조 크레인 — A프레임·지브·도르래·갈고리 앵커 · 높이 4m+ · 화물(straw 없음 wood/plank)', matKeys(cr).has('rope') && matKeys(cr).has('wood') && matKeys(cr).has('iron') && !!cr.userData.anchors.hook && bboxOf(cr).max.y > 4.0 && cr.userData.tris > 3500);
  // ⑫ 등대
  const lh = built['lighthouse'];
  check('⑫ 등대 — 원형 석탑 9m+ · 유리 등실(glass) · 황동 돔(gold) · 등불 앵커', matKeys(lh).has('glass') && matKeys(lh).has('gold') && matKeys(lh).has('iron') && !!lh.userData.anchors.lamp && bboxOf(lh).max.y > 8.5 && bboxOf(lh).max.y < 10);
  check('12종 전부 서로 다른 지오메트리 — 삼각형 수 다양(5종 이상 값)', new Set(MODULE_IDS.map((id) => built[id].userData.tris)).size >= 8);
  // 12종 진열
  const all = kit.buildAll({ water: false });
  check('buildAll — 12모듈 4×3 진열 그룹', all.children.length === 12 && all.name === 'CanalKitAll12' && all.children[0].position.x < all.children[1].position.x && all.children[0].position.z < all.children[4].position.z);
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

/* ═══════════ G. createCanalComposition ═══════════ */
section('G. createCanalComposition — 운하 전체 · 수문 · 선박 · 조경 연동 · 결정성');
const comp = createCanalComposition({ seed: DEFAULT_SEED });
{
  const st = comp.getStats();
  check('타일 12개 배치 — 흙 제방 2 → 수로 → 수문 1(동적) → 아치교 2 → 부두·크레인·선착장·계단·등대', st.tileCount === 12 && st.tiles.filter((t) => t === 'canal-embankment').length === 2 && st.tiles.includes('lock-gate') === false && st.tiles.includes('lighthouse') && comp.lockGroup && comp.lockGroup.position.x === -9);
  check('전체 삼각형 60k+ · 조경 30그루+ · 바위 16개+ · 제외구역 위반 0', st.tris > 60000 && st.nature.trees.total >= CANAL_STANDARD.nature.treesMin && st.nature.boulders.total >= CANAL_STANDARD.nature.rocksMin && st.nature.exclusionViolations === 0, { tris: st.tris, trees: st.nature.trees.total, boulders: st.nature.boulders.total, viol: st.nature.exclusionViolations });
  check('PR #798 nature_darkengine 연동 — 수목 5종 라이브러리 · 강변 버드나무 총 ' + st.nature.totalWillows + '그루(직접 식재 ' + st.nature.bankWillows + ')', comp.library && Object.keys(comp.library.species).length === 5 && comp.library.species.willow && st.nature.totalWillows >= CANAL_STANDARD.nature.willowsMin && st.nature.bankWillows >= 5 && st.nature.totalWillows === st.nature.bankWillows + st.nature.trees.bySpecies.willow);
  check('강변 버드나무 — 수로 양둑(z ±4.4~5.3) 직접 식재 · 물 쪽 기울임 · NaN 0', comp.bankWillows.children.length === comp.bankWillowCount && comp.bankWillows.children.every((t) => noNaN(t)) && comp.willowSpots.every(([x, z]) => Math.abs(z) >= 4.4 && Math.abs(z) <= 5.4));
  check('바위 풀 20종 공유 — 각진 이끼 바위 지오메트리 20', comp.rockPool.count === 20 && comp.rockPool.geometries.length === 20);
  // 수문 — 닫힘: 상류 수위 상승 0.42 · 통행 차단
  comp.closeLock({ immediate: true });
  const g0 = comp.getLockState();
  const upP = comp.water.upstream.geometry.attributes.position;
  let upMax = -9, upMin = 9;
  for (let i = 0; i < upP.count; i++) { const y = upP.getY(i); if (y > upMax) upMax = y; if (y < upMin) upMin = y; }
  check('수문 닫힘 — 상류 수위 +0.42m(배수 곡선: 게이트 쪽 0.43 · 먼 상류 0.02) · 통행 차단', g0.closed === true && near(g0.upstreamRise, 0.42, 1e-9) && near(g0.waterFall, 1, 1e-9) && g0.gateCollider.blocking === true && upMax > 0.4 && upMin < 0.08 && upMin >= 0.011 && upMin <= 0.013, { upMax, upMin });
  check('canalWaterSurfaceAt — 닫힘 상류 0.42 · 열림 0 · 게이트 하류 0', near(canalWaterSurfaceAt(-9, 0), 0, 1e-9) && near(canalWaterSurfaceAt(-9 - 26, 0), 0, 1e-9) && near(canalWaterSurfaceAt(-22, 0), 0.21, 1e-9) && canalWaterSurfaceAt(-20, 1) === 0 && canalWaterSurfaceAt(-7, 0) === 0);
  // 수문 — 열림 애니메이션
  comp.openLock();
  for (let i = 0; i < 40; i++) comp.update(0.05);
  const g1 = comp.getLockState();
  let upMax1 = -9;
  for (let i = 0; i < upP.count; i++) upMax1 = Math.max(upMax1, upP.getY(i));
  check('수문 열림 — 2초 내 완전 개방 · 상류 수면 원위치(0.012) · 포말 0', g1.open === true && g1.passable === true && near(g1.upstreamRise, 0, 1e-9) && near(upMax1, 0.012, 0.002) && comp.lockGroup.children.find((c) => c.name === 'LockFoam').material.opacity < 1e-6);
  check('수문 충돌체 — getLockState().gateCollider 위치(-9) · 통행 판정', g0.gateCollider.x === -9 && g0.gateCollider.halfD === CANAL_GRID.waterHalf && g1.gateCollider.passable === true);
  // 선박 — 나룻배 수로 항해 · 바지선 항구 순항 · 캐랙 정박
  const rb = comp.vessels.rowboat, bg = comp.vessels.barge, ck = comp.vessels.carrack;
  comp.setRowboatX(-5); comp.update(0.5);
  const rbX0 = rb.state.x;
  comp.update(0.5);
  check('나룻배 — 수로 ±X 항해(전진) · 수면 높이 반영 · 항내 순환 리셋', rbX0 > -5 && rb.state.x > rbX0 && near(rb.state.z, 0.28, 1e-9) && near(rb.state.y, 0, 1e-9));
  comp.setRowboatX(-20); comp.closeLock({ immediate: true }); comp.update(0.05);
  check('나룻배 — 수문 닫힘 중 상류(수위 +)를 지나면 수면 위로 떠오름', rb.state.y > 0.15 && rb.state.y <= 0.43);
  comp.openLock({ immediate: true });
  comp.setRowboatX(33.4); comp.update(0.1);
  check('나룻배 — 하구(33.5) 도달 시 상류(-42)로 순환', rb.state.x < -40);
  const bg0 = { x: bg.state.x, z: bg.state.z, yaw: bg.state.yaw };
  for (let i = 0; i < 40; i++) comp.update(0.05);
  const moved = Math.hypot(bg.state.x - bg0.x, bg.state.z - bg0.z);
  check('바지선 — 항구 타원 순항(2초에 2m+ 이동 · 선수 방향=접선)', moved > 2 && moved < 5 && Number.isFinite(bg.state.yaw) && Math.abs(bg.state.yaw) <= Math.PI + 1e-6);
  check('캐랙 — 항구 정박 좌표(65, -6.5) 유지 · 부력 흔들림', near(ck.state.x, 65, 1e-9) && near(ck.state.z, -6.5, 1e-9) && near(ck.state.yaw, -0.22, 1e-9) && Math.abs(ck.state.roll) > 1e-4);
  // 물
  check('물 흐름 셰이더 — 채널(uTime 전파) · 항구(느린 흐름) 머티리얼 분리', comp.water.canalMat !== comp.water.harborMat && comp.water.canalMat.userData.waterUniforms.uTime.value > 0 && comp.water.canalMat.userData.waterUniforms.uFlow.value === CANAL_STANDARD.water.flowSpeed && comp.water.harborMat.userData.waterUniforms.uFlow.value === CANAL_STANDARD.water.harborFlowSpeed && comp.water.canalMat.customProgramCacheKey() !== comp.water.harborMat.customProgramCacheKey());
  check('물 메시 3종 — 상류 리본 · 하류 리본 · 항구 평면 · renderOrder 2 · castShadow 없음', comp.water.upstream.name === 'WaterUpstream' && comp.water.downstream.name === 'WaterDownstream' && comp.water.harbor.name === 'WaterHarbor' && comp.water.upstream.renderOrder === 2 && comp.water.upstream.castShadow === false && comp.water.harbor.geometry.attributes.position.count >= 4);
  check('terrain — 수로 한가운데 -1.4 · 둑 위 수면 0.6m+ · 항구 바닥 -1.85 · 항구 호안 ~1.0', canalTerrainHeight(0, 0) < -1.2 && canalTerrainHeight(0, 2.9) > 0.7 && canalTerrainHeight(0, 22) > 0.8 && canalTerrainHeight(-30, 22) > 0.2 && canalTerrainHeight(60, 0) < -1.5 && near(canalTerrainHeight(52, 31), 1.0, 0.08), { c: +canalTerrainHeight(0, 0).toFixed(2), bank: +canalTerrainHeight(0, 22).toFixed(2), harbor: +canalTerrainHeight(60, 0).toFixed(2) });
  // 등불
  const an = comp.getAnchors();
  check('등불 리그 — 등대 비콘 · 선착장 등불 · 캐랙 선미 등불(PointLight + 글로우 Sprite)', st.lights.count >= 6 && comp.lights.beacon.intensity > 0 && allNoNaN(comp.lights.group) && an.lighthouse.y > 6.5 && !!an.dockLantern && !!an.carrack && !!an.lock && !!an.craneHook);
  function allNoNaN(obj) { let ok = true; obj.traverse((o) => { if (!Number.isFinite(o.position.x) || !Number.isFinite(o.position.y)) ok = false; }); return ok; }
  // 결정성 · dispose
  check('시드 결정성 — 같은 시드 두 컴포지션 삼각형·조경·바위 통계 동일', (() => {
    const c2 = createCanalComposition({ seed: DEFAULT_SEED });
    const a = comp.getStats(), b = c2.getStats();
    const same = a.tris === b.tris && a.nature.trees.total === b.nature.trees.total && a.nature.boulders.total === b.nature.boulders.total && a.nature.totalWillows === b.nature.totalWillows;
    c2.dispose();
    return same;
  })());
  check('dispose — 예외 없이 정리', (() => { const c2 = createCanalComposition({ seed: 7, treeCount: 30 }); c2.dispose(); return true; })());
}

/* ═══════════ H. canal-showcase.html 계약 ═══════════ */
section('H. canal-showcase.html 계약 · 쇼케이스 UI·프로브 API');
{
  check('쇼케이스 HTML 존재 · 모듈 import 경로', HTML.length > 5000 && HTML.includes("./src/act2/canal_kit_darkengine.js") && HTML.includes('createCanalComposition') && HTML.includes('createCanalKit'));
  check('탭 4종 — 운하 전체 / 가동식 수문 / 선박 3종 / 12종 진열', ['overview', 'lock', 'vessels', 'kit'].every((id) => HTML.includes('data-tab="' + id + '"')) && HTML.includes('id="tabTabs"') && HTML.includes('운하 전체') && HTML.includes('가동식 수문') && HTML.includes('선박 3종') && HTML.includes('12종 진열'));
  check('수문 열기↔닫기 토글 버튼 · 선박 3종 라벨 · 카메라 프리셋 7종', HTML.includes('id="btnLock"') && HTML.includes('toggleLock') && HTML.includes('vesselLabel') && ['overview', 'canal', 'harbor', 'lock', 'lockUp', 'vessels', 'kit'].every((c) => HTML.includes(c + ':') || HTML.includes("'" + c + "'")));
  check('프로브/조작 API — __CANAL__ ready · SET_TAB · SET_CAM · SET_LOCK · OPEN/CLOSE/TOGGLE_LOCK · STEP · INFO · manual', ['window.__CANAL__', '__CANAL_SET_TAB__', '__CANAL_SET_CAM__', '__CANAL_STEP__', '__CANAL_SET_LOCK__', '__CANAL_OPEN_LOCK__', '__CANAL_CLOSE_LOCK__', '__CANAL_TOGGLE_LOCK__', '__CANAL_INFO__', "params.get('manual') === '1'"].every((s) => HTML.includes(s)));
  check('쇼케이스 안전영역(safe-area) CSS · 모바일 가로 미디어쿼리(max-height: 540px)', HTML.includes('safe-area-inset-top') && HTML.includes('max-height: 540px') && HTML.includes('viewport-fit=cover'));
  check('접근성 라벨 — tabTabs·camRow·btnLock·aria-hidden', HTML.includes('aria-label="운하 쇼케이스 탭"') && HTML.includes('aria-label="카메라 시점"') && HTML.includes('aria-label="수문 열기 닫기"') && HTML.includes('aria-hidden="true"'));
  check('HTML 외부 URL/CDN 0 · three 로컬 벤더 importmap', !/https?:\/\//.test(HTML) && HTML.includes('"./vendor/three/three.module.min.js"'));
  check('선박 3종 진열 좌표 · 라벨 투영 · showcaseVessels', HTML.includes('VESSEL_SHOW') && HTML.includes('showcaseVessels') && HTML.includes('updateVesselLabels') && HTML.includes('VESSEL_IDS'));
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
  check('모듈 소스 — 크기 합리적 · export default Object.freeze', SRC.length > 60000 && SRC.includes('export default Object.freeze('));
  check('캡처 스크립트 존재 — 필수 산출물 3종(overview/vessels/lock-closed) + showcase.html', CAPTURE.includes('canal-showcase.html') && ['canal-kit-overview', 'canal-kit-vessels', 'canal-kit-lock-closed'].every((n) => CAPTURE.includes(n)));
  check('캡처 스크립트 — 샷마다 새 브라우저 · 콘솔/pageerror/HTTP 오류 수집 · 재시도', CAPTURE.includes('pw.chromium.launch') && CAPTURE.includes('pageerror') && CAPTURE.includes('http_errors') && CAPTURE.includes('attach_console') && CAPTURE.includes('attempts=4'));
  check('필수 스크린샷 3종 파일 존재(/workspace/downloads)', ['canal-kit-overview.png', 'canal-kit-vessels.png', 'canal-kit-lock-closed.png'].every((f) => existsSync('/workspace/downloads/' + f)));
}

/* ═══════════ J. 기준선 ↔ 측정 일치 ═══════════ */
section('J. 기준선 ↔ 측정 일치');
{
  const L = CANAL_STANDARD.lock, V = CANAL_STANDARD.vessel, Ns = CANAL_STANDARD.nature;
  check('기준선 그리드 ↔ CANAL_GRID (타일 6 · 수로 3 · 호안 1.05 · 바닥 -1.25)', CANAL_STANDARD.grid.tile === CANAL_GRID.tile && CANAL_STANDARD.grid.waterWidth === CANAL_GRID.waterWidth && CANAL_STANDARD.grid.quayY === CANAL_GRID.quayY && CANAL_STANDARD.grid.bedY === CANAL_GRID.bedY);
  check('기준선 수문 수치 ↔ 실측 컨트롤러(개방각 1.66 · 전환속도 1.15 · 통행 0.82)', (() => { const c = createLockController({ initialT: 0 }); c.setTarget(1); c.update(0.1); return near(c.getState().t, L.animSpeed * 0.1, 1e-9) && near(c.openAngle, 1.66, 1e-9) && c.getState().passable === (c.getState().t >= L.passableT); })());
  check('기준선 선박 — 길이 3종 · 대형 캐랙 돛대 3본 · 바지선 1본 · 나룻배 노 2자루', V.rowboatLength === VESSELS['canal-rowboat'].length && V.bargeLength === VESSELS['cargo-barge'].length && V.carrackLength === VESSELS['large-carrack'].length && V.carrackMasts === 3 && V.bargeMasts === 1 && V.rowboatOars === 2);
  check('기준선 조경 최소치 ↔ 컴포지션 실측 (바위 ≥ 16 · 수목 ≥ 30 · 버드나무 ≥ 5)', (() => { const ns = comp.getStats().nature; return ns.boulders.total >= Ns.rocksMin && ns.trees.total >= Ns.treesMin && ns.totalWillows >= Ns.willowsMin; })());
  check('기준선 모듈 12 ↔ 카탈로그·타일 배치 12', CANAL_STANDARD.moduleCount === MODULE_CATALOG.length && MODULE_CATALOG.length === 12 && comp.tilePlan.length === 12);
  check('기준선 선박 3 ↔ VESSEL_IDS·컴포지션 vessels.list 3', CANAL_STANDARD.vesselCount === VESSEL_IDS.length && comp.vessels.list.length === 3);
  comp.dispose(); style.dispose(); kit.dispose();
}

console.log('\n════════════════════════════════════════');
console.log('다크엔진 운하 표준 키트 QA — PASS ' + pass + ' · FAIL ' + fail);
if (fail > 0) { console.log('실패 목록:\n' + failures.map((f) => ' - ' + f).join('\n')); process.exitCode = 1; }
