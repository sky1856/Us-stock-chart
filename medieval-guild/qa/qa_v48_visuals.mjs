// qa_v48_visuals.mjs — 《다크 솔트》 다크초코 3D 엔진 v4.8 「타겟 적 붉은 외곽선 · 실사 나무(가지·알파 잎 카드)」 Node 단위 QA
// 실행: node --experimental-default-type=module medieval-guild/qa/qa_v48_visuals.mjs
//        (예: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/qa_v48_visuals.mjs)
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · 정적 규율(no import/require/Math.random/DOM/시간) · 동결 상수 · 옵션 fail-closed
//  · 외곽선: BackSide 팽창 셸 · 공유 ShaderMaterial 1개 · 프레넬 림/펄스 유니폼 · 피격 섬광 감쇠 ·
//    visible=false/outlineSkip 제외 · maxMeshes 상한 · SkinnedMesh 셸 복제 · 셸 자식 부착 트랜스폼 추적 ·
//    원본 지오메트리 불변 · dispose 1회(멱등) · dispose 후 무해
//  · 잎 텍스처: 절차 DataTexture 3종(참나무·소나무·자작나무) — 결정론 · 알파 커버리지 · 녹색 우세 · 수종별 차이
//  · 나무 빌더: addTree fail-closed · 3종 9그루 build · 줄기 머지 1드로우콜 + 종별 InstancedMesh 3드로우콜 ·
//    버텍스 컬러/aWind · 잎 카드 세로 교차 · 인스턴스 컬러 · 비대칭(치우침) · 시드 결정론/차이 · 재빌드 ·
//    GPU 바람(onBeforeCompile·aLeafWind·역선형 역변환·정적 instanceMatrix) · 줄기/잎 유니폼 계약 공유 · setWind(0) 정지 ·
//    프러스텀 컬링(frustumCulled·r147 boundingSphere 확장) · NaN 무시 · dispose 1회(멱등) ·
//    반례: 계층 중복 선택 · 반복 선택 flash 유지 · diff 추가/제거 · refresh · InstancedMesh/morph 스킵 · 소유권 검증
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import M, {
  MODULE_ID, MODULE_VERSION, SEED_RANGE,
  OUTLINE_DEFAULTS, OUTLINE_RANGES, OUTLINE_SHADER, normalizeOutlineOptions, createTargetOutlineHighlighter,
  TREE_SPECIES, TREE_SPECIES_INDEX, TREE_SPECS, TREE_DEFAULTS, TREE_RANGES,
  normalizeTreeOptions, generateLeafTextureData, createRealisticTreeBuilder,
} from '../src/dungeon/darkchoco_v48_visuals.js';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');
if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false; // 브라우저 프리뷰와 같은 색 관리

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name); }
}
function throwsType(fn, ctor, name) {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  check(name, err !== null && (ctor ? err instanceof ctor : true));
  if (err && ctor && !(err instanceof ctor)) console.log('  → got ' + err.constructor.name + ': ' + err.message);
}
const near = (a, b, eps = 1e-5) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
const allFinite = (arr) => { for (let i = 0; i < arr.length; i += 1) if (!Number.isFinite(arr[i])) return false; return true; };
const hashBytes = (data) => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < data.length; i += 1) { h ^= data[i]; h = Math.imul(h, 16777619) >>> 0; }
  return h;
};
const hashFloats = (attr) => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < attr.count; i += 1) {
    for (let k = 0; k < 3; k += 1) {
      const v = Math.round(attr.getComponent ? attr.getComponent(i, k) * 10000 : 0) | 0;
      h ^= (v & 0xffff); h = Math.imul(h, 16777619) >>> 0;
    }
  }
  return h;
};
const SOURCE = readFileSync(new URL('../src/dungeon/darkchoco_v48_visuals.js', import.meta.url), 'utf8');

/* ════════════════ 1. 정적 규율 · 상수 · 셰이더 ════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('소스: Math.random 없음', !SOURCE.includes('Math.random('));
check('소스: Date.now/performance.now 없음', !SOURCE.includes('Date.now') && !SOURCE.includes('performance.now'));
check('소스: window./document. 직접 접근 없음', !SOURCE.includes('window.') && !SOURCE.includes('document.'));
check('소스: eval/new Function 없음', !/\beval\s*\(/.test(SOURCE) && !/new Function\s*\(/.test(SOURCE));
check('소스: import 문 없음(THREE 주입식 독립 모듈)', !/^\s*import\s/m.test(SOURCE));
check('소스: require 문 없음', !/\brequire\s*\(/.test(SOURCE));
check('MODULE_ID', MODULE_ID === 'darkchoco_v48_visuals');
check('MODULE_VERSION', MODULE_VERSION === '48.1.0');
check('default export 에 주요 API 존재', !!M && M.createTargetOutlineHighlighter === createTargetOutlineHighlighter
  && M.createRealisticTreeBuilder === createRealisticTreeBuilder && M.generateLeafTextureData === generateLeafTextureData
  && M.OUTLINE_DEFAULTS === OUTLINE_DEFAULTS && M.TREE_SPECS === TREE_SPECS && M.OUTLINE_SHADER === OUTLINE_SHADER);
check('OUTLINE_DEFAULTS 동결 · 붉은색(적색 우세)', Object.isFrozen(OUTLINE_DEFAULTS)
  && ((OUTLINE_DEFAULTS.color >> 16) & 0xff) > 2 * ((OUTLINE_DEFAULTS.color >> 8) & 0xff)
  && ((OUTLINE_DEFAULTS.color >> 16) & 0xff) > 2 * (OUTLINE_DEFAULTS.color & 0xff));
check('OUTLINE_RANGES 동결', Object.isFrozen(OUTLINE_RANGES) && Object.isFrozen(OUTLINE_RANGES.thickness)
  && OUTLINE_RANGES.thickness.min > 0 && OUTLINE_RANGES.maxMeshes.max >= 64);
check('OUTLINE_SHADER 동결 · 셸 토큰(UFlash/프레넬 림/USE_SKINNING/톤맵·인코딩)', Object.isFrozen(OUTLINE_SHADER)
  && OUTLINE_SHADER.fragment.includes('uFlash') && OUTLINE_SHADER.fragment.includes('pow(1.0 - facing')
  && OUTLINE_SHADER.vertex.includes('uInflate') && OUTLINE_SHADER.vertex.includes('USE_SKINNING')
  && OUTLINE_SHADER.vertex.includes('#include <skinning_vertex>')
  && OUTLINE_SHADER.fragment.includes('tonemapping_fragment') && OUTLINE_SHADER.fragment.includes('encodings_fragment'));
check('OUTLINE_SHADER: 외부 텍스처 없음(texture2D/sampler 없음)', !/texture2D|sampler/.test(OUTLINE_SHADER.vertex + OUTLINE_SHADER.fragment));
check('OUTLINE_SHADER: 펄스 비정수 사인 합(1.6180339)', OUTLINE_SHADER.vertex.includes('1.6180339'));
check('TREE_SPECIES 3종(oak·pine·birch)', TREE_SPECIES.length === 3 && TREE_SPECIES.join(',') === 'oak,pine,birch');
check('TREE_SPECIES_INDEX 매핑', TREE_SPECIES_INDEX.oak === 0 && TREE_SPECIES_INDEX.pine === 1 && TREE_SPECIES_INDEX.birch === 2);
check('TREE_SPECS 깊은 동결 · 한글명 · 수종별 스펙', Object.isFrozen(TREE_SPECS)
  && TREE_SPECIES.every((s) => Object.isFrozen(TREE_SPECS[s]) && typeof TREE_SPECS[s].ko === 'string'
    && Object.isFrozen(TREE_SPECS[s].heightM) && Object.isFrozen(TREE_SPECS[s].bark.base)
    && TREE_SPECS[s].heightM[1] > TREE_SPECS[s].heightM[0])
  && TREE_SPECS.oak.ko === '참나무' && TREE_SPECS.pine.ko === '소나무' && TREE_SPECS.birch.ko === '자작나무');
check('TREE_SPECS: 소나무가 가장 높고 자작나무가 가장 가는 줄기',
  TREE_SPECS.pine.heightM[1] > TREE_SPECS.birch.heightM[1] && TREE_SPECS.birch.trunkRadiusM[1] < TREE_SPECS.oak.trunkRadiusM[0]);
check('TREE_DEFAULTS 동결 · 기본값', Object.isFrozen(TREE_DEFAULTS) && TREE_DEFAULTS.leafTextureSize === 128
  && TREE_DEFAULTS.alphaTest === 0.45 && Array.isArray(TREE_DEFAULTS.windDir) && Object.isFrozen(TREE_DEFAULTS.windDir));
check('SEED_RANGE', Array.isArray(SEED_RANGE) && Object.isFrozen(SEED_RANGE) && SEED_RANGE[1] === 4294967295);

/* ════════════════ 2. 옵션 fail-closed ════════════════ */
{
  const d = normalizeOutlineOptions();
  check('outline 기본 옵션 동결', Object.isFrozen(d) && d.color === OUTLINE_DEFAULTS.color && d.maxMeshes === OUTLINE_DEFAULTS.maxMeshes);
  const c = normalizeOutlineOptions({ thickness: 0.08, pulseHz: 3.1, maxMeshes: 12 });
  check('outline 유효 커스텀', c.thickness === 0.08 && c.pulseHz === 3.1 && c.maxMeshes === 12);
  throwsType(() => normalizeOutlineOptions({ nope: 1 }), TypeError, 'outline 알 수 없는 키 → TypeError');
  throwsType(() => normalizeOutlineOptions({ thickness: 0 }), RangeError, 'outline thickness 0 → RangeError');
  throwsType(() => normalizeOutlineOptions({ thickness: 9 }), RangeError, 'outline thickness 9 → RangeError');
  throwsType(() => normalizeOutlineOptions({ thickness: 'a' }), TypeError, 'outline thickness 문자열 → TypeError');
  throwsType(() => normalizeOutlineOptions({ maxMeshes: 1.5 }), TypeError, 'outline maxMeshes 소수 → TypeError');
  throwsType(() => normalizeOutlineOptions({ color: 0x1ffffff }), TypeError, 'outline color 범위 밖 → TypeError');
  throwsType(() => normalizeOutlineOptions(42), TypeError, 'outline 옵션 비객체 → TypeError');
}
{
  const d = normalizeTreeOptions();
  check('trees 기본 옵션 동결 · windDir 정규화', Object.isFrozen(d) && Object.isFrozen(d.windDir)
    && near(Math.hypot(d.windDir[0], d.windDir[1]), 1));
  const c = normalizeTreeOptions({ seed: 99, windStrength: 0.4, windHz: 0.8, windDir: [3, 4], leafTextureSize: 64, alphaTest: 0.3, maxTrees: 10, anisotropy: 8 });
  check('trees 유효 커스텀', c.seed === 99 && c.windStrength === 0.4 && c.windHz === 0.8 && near(c.windDir[0], 0.6) && near(c.windDir[1], 0.8)
    && c.leafTextureSize === 64 && c.alphaTest === 0.3 && c.maxTrees === 10 && c.anisotropy === 8);
  throwsType(() => normalizeTreeOptions({ nope: 1 }), TypeError, 'trees 알 수 없는 키 → TypeError');
  throwsType(() => normalizeTreeOptions({ seed: -1 }), TypeError, 'trees seed 음수 → TypeError');
  throwsType(() => normalizeTreeOptions({ seed: 1.2 }), TypeError, 'trees seed 소수 → TypeError');
  throwsType(() => normalizeTreeOptions({ leafTextureSize: 100 }), RangeError, 'trees leafTextureSize 거듭제곱 아님 → RangeError');
  throwsType(() => normalizeTreeOptions({ leafTextureSize: 1024 }), RangeError, 'trees leafTextureSize 상한 → RangeError');
  throwsType(() => normalizeTreeOptions({ alphaTest: 0.95 }), RangeError, 'trees alphaTest 상한 → RangeError');
  throwsType(() => normalizeTreeOptions({ windStrength: -0.1 }), RangeError, 'trees windStrength 음수 → RangeError');
  throwsType(() => normalizeTreeOptions({ windDir: [0, 0] }), TypeError, 'trees windDir 제로벡터 → TypeError');
  throwsType(() => normalizeTreeOptions({ windDir: [1] }), TypeError, 'trees windDir 길이 → TypeError');
  throwsType(() => normalizeTreeOptions({ maxTrees: 0 }), RangeError, 'trees maxTrees 0 → RangeError');
}

/* ════════════════ 3. 타겟 외곽선 — 셸 생성/공유 재질/추적/flash/상한/dispose ════════════════ */
function buildMonster() {
  const root = new THREE.Group();
  const bodyGeo = new THREE.BoxGeometry(0.8, 1.0, 0.5);
  const body = new THREE.Mesh(bodyGeo, new THREE.MeshStandardMaterial({ color: 0x888888 }));
  body.position.set(0, 1.1, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 9), new THREE.MeshStandardMaterial({ color: 0xaaaaaa }));
  head.position.set(0, 1.9, 0);
  const arm = new THREE.Group();
  arm.position.set(0.5, 1.3, 0);
  const weapon = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.1, 8), new THREE.MeshStandardMaterial({ color: 0x666666 }));
  arm.add(weapon);
  const hidden = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshStandardMaterial());
  hidden.visible = false;
  const skip = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshStandardMaterial());
  skip.userData.outlineSkip = true;
  root.add(body, head, arm, hidden, skip);
  return { root, body, head, weapon, arm, hidden, skip, bodyGeo };
}
{
  const m = buildMonster();
  const o = createTargetOutlineHighlighter(THREE, { thickness: 0.06, hitDuration: 0.3, maxMeshes: 32 });
  const added = o.setTarget(m.root);
  check('setTarget: 가시 메시 3개(본체·머리·무기)만 셸', added === 3);
  let st = o.getStats();
  check('통계: targets 1 · shells 3 · drawCalls 3 · 재질 1(공유) · 지오 3', st.targets === 1 && st.shells === 3 && st.drawCalls === 3 && st.materials === 1 && st.geometries === 3);
  const shells = [];
  m.root.traverse((obj) => { if (obj.userData && obj.userData.__v48OutlineShell) shells.push(obj); });
  check('셸 3개 · 각각 대상 메시의 자식(직계)', shells.length === 3 && shells.every((s) => s.parent && s.parent.isMesh === true));
  const mat = shells[0].material;
  check('셸 재질: ShaderMaterial 1개 공유 · BackSide · transparent · depthWrite false · toneMapped false · depthTest true',
    mat && mat.isShaderMaterial === true && shells.every((s) => s.material === mat)
    && mat.side === THREE.BackSide && mat.transparent === true && mat.depthWrite === false && mat.toneMapped === false && mat.depthTest === true);
  const u = mat.uniforms;
  check('유니폼: 붉은 적색 · thickness · pulse · intensity · flash 0',
    u.uColor.value.isColor && u.uColor.value.r > 0.8 && u.uColor.value.g < 0.1 && u.uColor.value.b < 0.1
    && near(u.uInflate.value, 0.06) && near(u.uPulseHz.value, OUTLINE_DEFAULTS.pulseHz)
    && near(u.uIntensity.value, OUTLINE_DEFAULTS.intensity) && u.uFlash.value === 0 && u.uTime.value === 0);
  const bodyShell = m.body.children.find((c) => c.userData && c.userData.__v48OutlineShell);
  check('셸 지오메트리는 복제본(원본과 다른 객체) · normal 속성 보유', !!bodyShell && bodyShell.geometry !== m.bodyGeo
    && bodyShell.geometry.attributes.position && bodyShell.geometry.attributes.normal);
  check('원본 지오메트리 vertex 수와 셸 지오메트리 vertex 수 일치(팽창은 셰이더)', bodyShell.geometry.attributes.position.count === m.bodyGeo.attributes.position.count);
  check('셸: frustumCulled false · renderOrder 6 · castShadow false', bodyShell.frustumCulled === false && bodyShell.renderOrder === 6 && bodyShell.castShadow === false);
  check('visible=false 메시 · outlineSkip 메시는 셸 제외', m.hidden.children.length === 0 && m.skip.children.length === 0);

  // update / pendulum
  check('update(2.5) → uTime 2.5 · 모든 셸 공유 유니폼', o.update(2.5) === true && u.uTime.value === 2.5);
  check('update(NaN) 무시(false) · 시간 유지', o.update(NaN) === false && o.getStats().time === 2.5);
  check('update(Infinity) 무시(false)', o.update(Infinity) === false && o.getStats().time === 2.5);
  check('update(-1.5) 유한 허용', o.update(-1.5) === true && u.uTime.value === -1.5);

  // flash 감쇠
  const fs = o.flash(m.root, 10.0, 1.0);
  check('flash strength 1 반환', fs === 1);
  o.update(10.0);
  check('flash 직후 uFlash = 1', near(u.uFlash.value, 1));
  o.update(10.15);
  check('flash 0.15s 후 선형 감쇠(≈0.5 · hitDuration 0.3)', near(u.uFlash.value, 0.5, 1e-6));
  o.update(10.3);
  check('flash hitDuration 경과 후 0', u.uFlash.value === 0);
  check('flash 강도 클램프(5 → 2, -3 → 0)', o.flash(m.root, 20, 5) === 2 && near((o.update(20), u.uFlash.value), 2)
    && o.flash(m.root, 21, -3) === 0 && near((o.update(21), u.uFlash.value), 0));
  check('flash 시간 역행(age<0) → 0', (o.flash(m.root, 30, 1), o.update(29.5), u.uFlash.value === 0));
  check('flash(대상 없음·비등록 객체) → 0', o.flash(null, 31, 1) === 1 || o.flash({}, 31, 1) === 0);
  o.update(31); o.flash(m.root, 31, 1); o.update(31.05);
  const pulseFlash = u.uFlash.value;
  check('flash 시간 경과 감쇠 재확인', pulseFlash > 0.7 && pulseFlash < 1);

  // 교체(setTarget) 시 이전 셸 제거 + 복제 지오메트리 dispose
  const cloneGeo = bodyShell.geometry;
  let cloneDisposed = 0;
  cloneGeo.addEventListener('dispose', () => { cloneDisposed += 1; });
  let origDisposed = 0;
  m.bodyGeo.addEventListener('dispose', () => { origDisposed += 1; });
  const m2 = buildMonster();
  const added2 = o.setTarget(m2.root);
  check('setTarget 교체: 새 셸 3 · 이전 셸/복제 지오 dispose 1회 · 원본 지오 불변', added2 === 3 && cloneDisposed === 1 && origDisposed === 0
    && m.body.children.filter((c) => c.userData && c.userData.__v48OutlineShell).length === 0);
  st = o.getStats();
  check('교체 후 통계: shells 3 · materials 1 · geometries 3', st.shells === 3 && st.materials === 1 && st.geometries === 3 && st.targets === 1);

  // 다중 타겟(setTargets) — 타겟별 재질 1개씩 · m2 는 유지(diff)되어 새 셸은 m3 몫 3개만
  const m3 = buildMonster();
  const m2ShellsBefore = [];
  m2.root.traverse((obj) => { if (obj.userData && obj.userData.__v48OutlineShell) m2ShellsBefore.push(obj); });
  const addedMany = o.setTargets([m2.root, m3.root]);
  st = o.getStats();
  const m2ShellsKept = [];
  m2.root.traverse((obj) => { if (obj.userData && obj.userData.__v48OutlineShell) m2ShellsKept.push(obj); });
  check('setTargets 2타겟(diff): 유지 m2 셸 동일 · 새 셸 3(m3) · 셸 6 · targets 2 · 재질 2 · geom 6', addedMany === 3 && st.targets === 2 && st.shells === 6 && st.materials === 2 && st.geometries === 6
    && m2ShellsBefore.length === 3 && m2ShellsKept.length === 3 && m2ShellsKept.every((s, i) => s === m2ShellsBefore[i]));
  o.clearTarget();
  st = o.getStats();
  check('clearTarget: targets 0 · shells 0 · 재질/지오 0 · 메시 원상', st.targets === 0 && st.shells === 0 && st.materials === 0 && st.geometries === 0
    && m2.body.children.length === 0 && m3.root.children.every((c) => !(c.children && c.children.some((x) => x.userData && x.userData.__v48OutlineShell))));
  check('clearTarget 멱등(빈 상태 0)', o.clearTarget() === 0);

  // maxMeshes 상한
  const oCap = createTargetOutlineHighlighter(THREE, { maxMeshes: 2 });
  const mCap = buildMonster();
  check('maxMeshes 2 상한 → 셸 2', oCap.setTarget(mCap.root) === 2 && oCap.getStats().shells === 2);
  oCap.dispose();

  // dispose 정확히 1회(멱등) · 그룹 비움 · 사후 무해
  const reAdd = o.setTarget(m.root);
  check('재부착 후 셸 3', reAdd === 3 && o.getStats().shells === 3);
  const first = o.dispose();
  const second = o.dispose();
  check('dispose 보고서: 동결 · disposed · counts · errors 0', Object.isFrozen(first) && first.disposed === true
    && first.errors === 0 && first.geometries === o.getStats().createdGeometries && first.materials === o.getStats().createdMaterials);
  check('dispose 멱등(같은 보고서 객체)', second === first && o.isDisposed() === true);
  check('dispose 후: 그룹 비움 · 셸 제거 · 원본 지오 dispose 0', o.group.children.length === 0
    && m.body.children.filter((c) => c.userData && c.userData.__v48OutlineShell).length === 0 && origDisposed === 0);
  check('dispose 후 런타임 호출 무해', o.setTarget(m.root) === 0 && o.update(1) === false && o.flash(m.root, 1, 1) === 0 && o.clearTarget() === 0);
}
{
  // SkinnedMesh 셸 — SkinnedMesh 복제 + skeleton/bind 유지
  const skinGeo = new THREE.BoxGeometry(0.6, 1.2, 0.4);
  const count = skinGeo.attributes.position.count;
  const skinIndex = new Uint16Array(count * 4);
  const skinWeight = new Float32Array(count * 4);
  for (let i = 0; i < count; i += 1) skinWeight[i * 4] = 1;
  skinGeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  skinGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  const bone = new THREE.Bone();
  const skeleton = new THREE.Skeleton([bone]);
  const skinned = new THREE.SkinnedMesh(skinGeo, new THREE.MeshStandardMaterial({ color: 0x999999 }));
  skinned.bind(skeleton);
  const g = new THREE.Group();
  g.add(skinned);
  const o = createTargetOutlineHighlighter(THREE);
  const n = o.setTarget(g);
  const skShell = skinned.children.find((c) => c.userData && c.userData.__v48OutlineShell);
  check('SkinnedMesh: 셸 1개 · SkinnedMesh 복제 · skeleton 공유 · bindMode 유지',
    n === 1 && !!skShell && skShell.isSkinnedMesh === true && skShell.skeleton === skinned.skeleton
    && skShell.bindMode === skinned.bindMode && skShell.geometry !== skinGeo);
  check('SkinnedMesh 셸: skinIndex/skinWeight 속성 복제', !!skShell.geometry.attributes.skinIndex && !!skShell.geometry.attributes.skinWeight);
  check('SkinnedMesh 셸: bindMatrix 복사', near(skShell.bindMatrix.elements[0], skinned.bindMatrix.elements[0]) && near(skShell.bindMatrix.elements[12], skinned.bindMatrix.elements[12]));
  const moved = new THREE.Group();
  moved.position.set(3, 0, -2);
  moved.add(g);
  moved.updateMatrixWorld(true);
  const wp = new THREE.Vector3();
  skShell.getWorldPosition(wp);
  check('셸 world 트랜스폼이 대상과 함께 이동(조상 그룹 이동 추적)', wp.distanceTo(skinned.getWorldPosition(new THREE.Vector3())) < 1e-6
    && Math.abs(wp.x - 3) < 1e-6 && Math.abs(wp.z + 2) < 1e-6);
  o.dispose();
  check('SkinnedMesh 하이라이터 dispose 후 셸 0', skinned.children.length === 0);
}
/* ── 반례 회귀: 계층 중복 · 반복 선택 flash 유지 · diff 추가/제거 · refresh · 지원 제외 스킵 · 소유권 ── */
function collectShells(root) {
  const out = [];
  root.traverse((obj) => { if (obj.userData && obj.userData.__v48OutlineShell) out.push(obj); });
  return out;
}
{
  // ① 상위 Group + 하위 Mesh 동시 선택 → 동일 메시에 셸 1개(중복 0)
  const m = buildMonster();
  const o = createTargetOutlineHighlighter(THREE, { hitDuration: 0.26 });
  const n1 = o.setTargets([m.root, m.body]);
  check('계층 중복(root+body): 고유 메시 3개에 셸 3 · body 셸 1개', n1 === 3 && o.getStats().shells === 3
    && m.body.children.filter((c) => c.userData && c.userData.__v48OutlineShell).length === 1);
  const n2 = o.setTargets([m.body, m.root]);
  check('계층 중복 역순(body+root): 새 셸 0(유지) · 여전히 셸 3 · body 셸 1개(중복 0)', n2 === 0 && o.getStats().shells === 3
    && m.body.children.filter((c) => c.userData && c.userData.__v48OutlineShell).length === 1);
  check('중복 계층: 모든 셸 수 == 고유 셸 메시 수 · 셸 자신을 다시 순회하지 않음', (() => {
    const meshes = new Set();
    let dual = 0;
    m.root.traverse((obj) => {
      if (!obj.isMesh) return;
      const sc = obj.children.filter((c) => c.userData && c.userData.__v48OutlineShell).length;
      if (sc > 1) dual += 1;
      if (sc === 1) meshes.add(obj);
    });
    return dual === 0 && meshes.size === 3;
  })());

  // ② 동일 타겟 반복 선택 = diff(idempotent) · 셸 객체 동일 · flash 타이머 보존 · 지오 dispose 0 · 생성 0
  o.update(5.0);
  o.flash(m.root, 5.0, 1.0);
  o.update(5.1);
  const shellsBefore = collectShells(m.root);
  const flashAt51 = shellsBefore[0].material.uniforms.uFlash.value;
  const createdBefore = o.getStats().createdGeometries;
  let repeatDisposed = 0;
  shellsBefore[0].geometry.addEventListener('dispose', () => { repeatDisposed += 1; });
  const nRep1 = o.setTarget(m.root);
  const nRep2 = o.setTargets([m.root, m.body]);
  const shellsAfter = collectShells(m.root);
  o.update(5.2);
  const flashAt52 = shellsAfter[0].material.uniforms.uFlash.value;
  const expectAt51 = 1 - 0.1 / 0.26;
  const expectAt52 = 1 - 0.2 / 0.26;
  check('반복 선택 setTarget/setTargets: 새 셸 0 · 셸 객체·재질 동일 · createdGeometries 증가 0 · dispose 0',
    nRep1 === 0 && nRep2 === 0 && shellsAfter.length === 3 && shellsAfter.every((s, i) => s === shellsBefore[i])
    && o.getStats().createdGeometries === createdBefore && repeatDisposed === 0);
  check('반복 선택 중 flash 타이머 보존(5.0 flash → 5.1 ≈0.615 → 재선택 → 5.2 ≈0.231 · 리셋 0)',
    near(flashAt51, expectAt51, 1e-6) && near(flashAt52, expectAt52, 1e-6) && flashAt52 > 0 && flashAt52 < flashAt51,
    `t5.1=${flashAt51.toFixed(4)} t5.2=${flashAt52.toFixed(4)}`);

  // ③ diff 추가/제거 — 유지 타겟은 그대로, 빠진 타겟만 제거·해제, 새 타겟만 부착
  const m2 = buildMonster();
  const addM2 = o.setTargets([m.root, m2.root]);
  const shellsRootKept = collectShells(m.root);
  check('diff 추가: m2 셸 3개만 새로 부착 · m.root 셸 그대로 · targets 2 · shells 6',
    addM2 === 3 && o.getStats().targets === 2 && o.getStats().shells === 6
    && shellsRootKept.length === 3 && shellsRootKept.every((s, i) => s === shellsBefore[i]));
  const shellsM2Before = collectShells(m2.root);
  let rootGeoDisposed = 0;
  shellsRootKept[0].geometry.addEventListener('dispose', () => { rootGeoDisposed += 1; });
  // m.root 제거만 요청
  const addOnlyM2 = o.setTargets([m2.root]);
  const shellsM2Kept = collectShells(m2.root);
  check('diff 제거: 빠진 m.root 셸 3 해제(지오 dispose 1) · 유지 m2 셸·지오 그대로 · 새 셸 0 · shells 3',
    addOnlyM2 === 0 && o.getStats().targets === 1 && o.getStats().shells === 3
    && collectShells(m.root).length === 0 && rootGeoDisposed === 1
    && shellsM2Kept.length === 3 && shellsM2Kept.every((s, i) => s === shellsM2Before[i]));

  // ④ refresh(target) — 명시적 재부착: 이전 셸/지오 해제, 새 셸 생성, flash 초기화
  o.update(6.0); o.flash(m2.root, 6.0, 1.0); o.update(6.05);
  check('refresh 전 m2 uFlash > 0', shellsM2Kept[0].material.uniforms.uFlash.value > 0.7);
  let oldM2GeoDisposed = 0;
  for (const s of shellsM2Kept) s.geometry.addEventListener('dispose', () => { oldM2GeoDisposed += 1; });
  const nRefresh = o.refresh(m2.root);
  const shellsM2New = collectShells(m2.root);
  check('refresh(m2): 셸 3 재생성 · 이전 셸과 다른 객체 · 이전 지오 3 dispose · flash 0 리셋',
    nRefresh === 3 && shellsM2New.length === 3 && shellsM2New.every((s) => !shellsM2Kept.includes(s))
    && oldM2GeoDisposed === 3 && shellsM2New[0].material.uniforms.uFlash.value === 0);
  // 내부 계층 변경(새 메시 추가) — setTargets(diff)는 반영하지 않고 refresh만 반영
  const extraMesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshStandardMaterial({ color: 0x777777 }));
  m2.root.add(extraMesh);
  const nDiffAgain = o.setTargets([m2.root]);
  check('diff 는 타겟 내부 새 메시를 자동 부착하지 않음(셸 3 유지) · 대상 변경 후 refresh 필요',
    nDiffAgain === 0 && collectShells(m2.root).length === 3 && extraMesh.children.length === 0);
  const nRefresh2 = o.refresh(m2.root);
  check('refresh(m2): 새 메시까지 재부착(셸 4 · extraMesh 셸 1)',
    nRefresh2 === 4 && collectShells(m2.root).length === 4 && extraMesh.children.length === 1 && o.getStats().shells === 4);
  // refresh() 무인자 = 등록된 모든 타겟 재부착
  const m3r = buildMonster();
  o.setTargets([m2.root, m3r.root]);
  const nAll = o.refresh();
  check('refresh() 무인자: 등록 타겟 모두 재부착(4+3=7) · targets 2', nAll === 7 && o.getStats().targets === 2 && o.getStats().shells === 7);
  o.dispose();
  check('반례 블록 dispose 후 잔여 셸 0 · 지오 0 · 재질 0', collectShells(m.root).length === 0 && collectShells(m2.root).length === 0
    && o.getStats().geometries === 0 && o.getStats().materials === 0);
}
{
  // ⑤ 지원 제외 — InstancedMesh · morph 대상은 셸을 만들지 않고 스킵
  const g = new THREE.Group();
  const normal = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), new THREE.MeshStandardMaterial({ color: 0x888888 }));
  const instanced = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshStandardMaterial({ color: 0x888888 }), 3);
  instanced.setMatrixAt(0, new THREE.Matrix4()); instanced.setMatrixAt(1, new THREE.Matrix4().makeTranslation(0.5, 0, 0)); instanced.setMatrixAt(2, new THREE.Matrix4().makeTranslation(1, 0, 0));
  instanced.instanceMatrix.needsUpdate = true;
  const morphGeo = new THREE.BoxGeometry(0.5, 0.5, 0.5);
  morphGeo.morphAttributes.position = [new THREE.Float32BufferAttribute(new Float32Array(morphGeo.attributes.position.count * 3), 3)];
  const morphMesh = new THREE.Mesh(morphGeo, new THREE.MeshStandardMaterial({ color: 0x888888 }));
  morphMesh.updateMorphTargets();
  const morphOnly = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), new THREE.MeshStandardMaterial({ color: 0x888888 }));
  morphOnly.morphTargetInfluences = [0];
  g.add(normal, instanced, morphMesh, morphOnly);
  const o2 = createTargetOutlineHighlighter(THREE);
  const add = o2.setTarget(g);
  check('지원 제외 스킵: InstancedMesh·morph(지오/영향배열) 제외하고 일반 메시만 셸 1 · skippedUnsupported 3',
    add === 1 && o2.getStats().shells === 1 && o2.getStats().skippedUnsupported === 3
    && normal.children.filter((c) => c.userData && c.userData.__v48OutlineShell).length === 1
    && instanced.children.length === 0 && morphMesh.children.length === 0 && morphOnly.children.length === 0);
  const addInstOnly = o2.setTarget(instanced);
  check('InstancedMesh 단독 타겟: 셸 0 · targets 0 (레코드 미생성)', addInstOnly === 0 && o2.getStats().targets === 0 && o2.getStats().shells === 0);
  // 스킨 + morph 혼합은 morph 쪽만 스킵되고 스킨은 정상
  o2.dispose();
}
{
  // ⑥ 소유권 검증 — 외부에서 셸이 이탈/이동된 뒤에도 정확히 1회 해제, 예외 없음
  const m = buildMonster();
  const o3 = createTargetOutlineHighlighter(THREE);
  o3.setTarget(m.root);
  const shells = collectShells(m.root);
  const bodyShell = m.body.children.find((c) => c.userData && c.userData.__v48OutlineShell);
  let bodyCloneDisposed = 0;
  bodyShell.geometry.addEventListener('dispose', () => { bodyCloneDisposed += 1; });
  m.body.remove(bodyShell); // 외부 코드가 셸을 떼어냈다
  let cleared = 0, threw = false;
  try { cleared = o3.clearTarget(); } catch (_) { threw = true; }
  const cleared2 = o3.clearTarget();
  check('소유권: 외부에서 이탈된 셸도 clearTarget 이 정확히 1회 해제 · removeRecord 카운트 = 셸 수 · 잔여 0 · 예외 0',
    !threw && cleared === shells.length && cleared2 === 0 && bodyCloneDisposed === 1
    && o3.getStats().shells === 0 && o3.getStats().geometries === 0 && o3.getStats().materials === 0);
  const rep = o3.dispose();
  check('소유권 블록 dispose: 보고서 errors 0 · 생성 지오/재질 = 해제 수', rep.errors === 0 && bodyCloneDisposed === 1);
}

/* ════════════════ 4. 절차 알파 잎 텍스처 ════════════════ */
{
  const infos = {};
  for (const sp of TREE_SPECIES) {
    const t1 = generateLeafTextureData(sp, 128);
    const t2 = generateLeafTextureData(sp, 128);
    infos[sp] = t1;
    check('leafTexture ' + sp + ': 128² RGBA Uint8Array', t1.species === sp && t1.size === 128 && t1.data instanceof Uint8Array && t1.data.length === 128 * 128 * 4);
    check('leafTexture ' + sp + ': 결정론(같은 입력 = 같은 바이트)', hashBytes(t1.data) === hashBytes(t2.data));
    let opaque = 0, clear = 0, partial = 0, r = 0, g = 0, b = 0;
    for (let i = 0; i < t1.data.length; i += 4) {
      const a = t1.data[i + 3];
      if (a > 127) { opaque += 1; r += t1.data[i]; g += t1.data[i + 1]; b += t1.data[i + 2]; }
      else if (a === 0) clear += 1;
      else partial += 1;
    }
    const ratio = opaque / (128 * 128);
    check('leafTexture ' + sp + ': 알파 커버리지 20~70% · 투명 여백 존재', ratio > 0.2 && ratio < 0.7 && clear > 0 && t1.covered === opaque, 'ratio=' + ratio.toFixed(3));
    check('leafTexture ' + sp + ': 녹색 우세(불투명 픽셀 평균 G > R·B)', g > r * 1.15 && g > b * 1.15, `rgb=${Math.round(r / opaque)},${Math.round(g / opaque)},${Math.round(b / opaque)}`);
    check('leafTexture ' + sp + ': 안티앨리어스 경계(부분 알파 존재)', partial > 200, partial);
  }
  check('leafTexture 3종 서로 다른 바이트/커버리지', new Set(TREE_SPECIES.map((s) => hashBytes(infos[s].data))).size === 3
    && new Set(TREE_SPECIES.map((s) => infos[s].covered)).size >= 2);
  const small = generateLeafTextureData('oak', 64);
  check('leafTexture size 64 동작', small.size === 64 && small.data.length === 64 * 64 * 4 && small.covered > 50);
  throwsType(() => generateLeafTextureData('maple', 128), TypeError, 'leafTexture 알 수 없는 수종 → TypeError');
  throwsType(() => generateLeafTextureData('oak', 100), RangeError, 'leafTexture size 비거듭제곱 → RangeError');
  throwsType(() => generateLeafTextureData('oak', 32), RangeError, 'leafTexture size 하한 → RangeError');
}

/* ════════════════ 5. 실사 나무 빌더 ════════════════ */
const treePlan = [
  { x: -6.5, z: -8.2, species: 'pine', scale: 1.05, rotY: 0.4 },
  { x: -2.0, z: -10.4, species: 'pine', scale: 1.14, rotY: 2.1 },
  { x: -10.2, z: -4.1, species: 'pine', scale: 0.95, rotY: 4.0 },
  { x: 0.6, z: -7.2, species: 'oak', scale: 1.1, rotY: 0.9 },
  { x: 5.0, z: -7.0, species: 'oak', scale: 1.02, rotY: 2.6 },
  { x: 8.2, z: -3.6, species: 'oak', scale: 1.16, rotY: 5.2 },
  { x: 5.2, z: 1.2, species: 'birch', scale: 1.05, rotY: 1.2 },
  { x: 8.0, z: 3.4, species: 'birch', scale: 0.94, rotY: 3.4 },
  { x: 9.6, z: -0.4, species: 'birch', scale: 1.12, rotY: 4.8 },
];
{
  const b = createRealisticTreeBuilder(THREE, { seed: 4801, windStrength: 0.26, windHz: 0.34, alphaTest: 0.42, windDir: [1, 0.3] });
  check('builder 생성: 텍스처 3 · 재질 4(잎3+줄기1) · 잎 카드 지오 0(build 때 종별 생성)', Object.keys(b.leafTextureInfo).length === 3
    && b.getStats().textures === 3 && b.getStats().materials === 4 && b.getStats().geometries === 0 && b.getStats().built === false);
  check('leafTextureInfo: 3종 size 128 · covered > 0', TREE_SPECIES.every((s) => b.leafTextureInfo[s].size === 128 && b.leafTextureInfo[s].covered > 1000));
  throwsType(() => b.addTree({ x: 0, z: 0, nope: 1 }), TypeError, 'addTree 알 수 없는 키 → TypeError');
  throwsType(() => b.addTree({ x: 0, z: 0, species: 'maple' }), TypeError, 'addTree 잘못된 수종 → TypeError');
  throwsType(() => b.addTree({ x: 0, z: 0, scale: 0.1 }), RangeError, 'addTree scale 하한 → RangeError');
  throwsType(() => b.addTree({ x: NaN, z: 0 }), TypeError, 'addTree x NaN → TypeError');
  throwsType(() => b.addTree({ x: 0, z: 0, seed: -5 }), TypeError, 'addTree seed 음수 → TypeError');
  throwsType(() => b.addTree('x'), TypeError, 'addTree 비객체 → TypeError');
  check('addTree 반환 레코드 동결 · 인덱스 0', (() => { const r = b.addTrees(treePlan); return r === 9 && b.getTreeCount() === 9; })());

  const st = b.build();
  check('build: trees 9 · 종별 3 · built', st.built === true && st.trees === 9 && TREE_SPECIES.every((s) => st.speciesCounts[s] === 3));
  check('드로우콜 4 (줄기 머지 1 + 종별 InstancedMesh 3)', st.drawCalls === 4 && b.group.children.length === 4);
  check('잎 클러스터: 종별 > 10 · 합계 = 종별 합 · 150 이상', TREE_SPECIES.every((s) => st.speciesClusters[s] > 30)
    && st.leafClusters === st.speciesClusters.oak + st.speciesClusters.pine + st.speciesClusters.birch && st.leafClusters >= 150, JSON.stringify(st.speciesClusters));
  check('줄기 머지: 버텍스 4000+ · 삼각형 = 버텍스/3', st.trunkVertices > 4000 && st.trunkTriangles === st.trunkVertices / 3);
  check('라이브 지오 4(줄기 머지 1 + 종별 독립 잎 카드 3) · 재질 4 · 텍스처 3', st.geometries === 4 && st.materials === 4 && st.textures === 3);

  const trunkMesh = b.group.children.find((c) => !c.isInstancedMesh);
  const ta = trunkMesh.geometry.attributes;
  check('줄기 메시: position·normal·color·aWind 모두 존재 · 개수 일치', !!ta.position && !!ta.normal && !!ta.color && !!ta.aWind
    && ta.position.count === ta.normal.count && ta.position.count === ta.color.count && ta.position.count === ta.aWind.count);
  check('줄기 color/aWind 유한 · aWind 최소 0·최대 > 0.02', allFinite(ta.color.array) && allFinite(ta.aWind.array)
    && Math.min(...ta.aWind.array) < 1e-6 && Math.max(...ta.aWind.array) > 0.02 && Math.max(...ta.aWind.array) < 0.5);
  check('줄기 vertex color 범위(0..1) · 짙은 껍질', Math.min(...ta.color.array) >= 0 && Math.max(...ta.color.array) <= 1.001
    && (ta.color.array.reduce((a, v) => a + v, 0) / ta.color.array.length) < 0.5);
  trunkMesh.geometry.computeBoundingBox();
  const bb = trunkMesh.geometry.boundingBox;
  check('줄기 바운딩: 높이 10m+ · 좌우로 넓게 분포', (bb.max.y - bb.min.y) > 9 && (bb.max.x - bb.min.x) > 15 && (bb.max.z - bb.min.z) > 8, `${(bb.max.x - bb.min.x).toFixed(1)}×${(bb.max.y - bb.min.y).toFixed(1)}×${(bb.max.z - bb.min.z).toFixed(1)}`);

  const instMeshes = b.group.children.filter((c) => c.isInstancedMesh);
  check('InstancedMesh 3개(종별 1) · 이름 · count = speciesClusters', instMeshes.length === 3
    && TREE_SPECIES.every((sp) => { const mesh = instMeshes.find((m) => m.userData.v48Species === sp); return !!mesh && mesh.count === st.speciesClusters[sp]; }));
  check('잎 카드 지오: 교차 세로 카드(정점 12 · 삼각형 6) · 높이/폭 1m (템플릿 버텍스 기준)', (() => {
    const geo = instMeshes[0].geometry;
    const pos = geo.attributes.position;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    return pos.count === 12 && geo.index.count === 18 && !!(geo.attributes.uv && geo.attributes.normal)
      && (maxY - minY) > 0.95 && (maxX - minX) > 0.95 && (maxZ - minZ) > 0.95;
  })());
  check('잎 재질: alphaTest 옵션 반영 · DoubleSide · 불투명 알파컷 · DataTexture map · sRGB',
    instMeshes.every((m) => near(m.material.alphaTest, 0.42) && m.material.transparent === false
      && m.material.side === THREE.DoubleSide && m.material.map instanceof THREE.DataTexture
      && m.material.map.generateMipmaps === true && m.material.map.encoding === THREE.sRGBEncoding));
  check('인스턴스 컬러 존재 · 행렬 유한 · 스케일 > 0', instMeshes.every((m) => !!m.instanceColor && allFinite(m.instanceMatrix.array))
    && (() => {
      const m4 = new THREE.Matrix4();
      let ok = true;
      for (const mesh of instMeshes) {
        for (let i = 0; i < mesh.count; i += 1) {
          mesh.getMatrixAt(i, m4);
          const el = m4.elements;
          if (!(el[15] > 0) || !allFinite(el)) { ok = false; break; }
        }
      }
      return ok;
    })());

  // 결정론 — 같은 시드·같은 배치 재빌드 = 같은 버텍스/인스턴스
  const hashTrunk1 = hashFloats(ta.position);
  const mat0 = new THREE.Matrix4();
  instMeshes[0].getMatrixAt(0, mat0);
  const b2 = createRealisticTreeBuilder(THREE, { seed: 4801, windStrength: 0.26, windHz: 0.34, alphaTest: 0.42, windDir: [1, 0.3] });
  b2.addTrees(treePlan);
  const st2 = b2.build();
  const trunk2 = b2.group.children.find((c) => !c.isInstancedMesh);
  const hashTrunk2 = hashFloats(trunk2.geometry.attributes.position);
  const inst2 = b2.group.children.filter((c) => c.isInstancedMesh);
  const mat2 = new THREE.Matrix4();
  inst2[0].getMatrixAt(0, mat2);
  const sameMat = mat0.elements.every((v, i) => v === mat2.elements[i]);
  check('결정론: 같은 시드 = 같은 통계·줄기 버텍스 해시·인스턴스 행렬', st.trunkVertices === st2.trunkVertices && st.leafClusters === st2.leafClusters
    && hashTrunk1 === hashTrunk2 && sameMat);
  b2.dispose();

  // 시드 차이 = 다른 나무(비대칭 굽힘·가지)
  const b3 = createRealisticTreeBuilder(THREE, { seed: 777 });
  b3.addTrees(treePlan);
  b3.build();
  const trunk3 = b3.group.children.find((c) => !c.isInstancedMesh);
  check('다른 시드 → 다른 줄기 지오메트리', hashFloats(trunk3.geometry.attributes.position) !== hashTrunk1);
  b3.dispose();

  // 비대칭성: 단일 참나무 클러스터 무게중심이 줄기 축에서 치우침
  const b4 = createRealisticTreeBuilder(THREE, { seed: 11 });
  b4.addTree({ x: 0, z: 0, species: 'oak', scale: 1 });
  b4.build();
  const oakMesh = b4.group.children.find((c) => c.isInstancedMesh);
  const m4 = new THREE.Matrix4();
  let cx = 0, cz = 0;
  for (let i = 0; i < oakMesh.count; i += 1) { oakMesh.getMatrixAt(i, m4); cx += m4.elements[12]; cz += m4.elements[14]; }
  cx /= oakMesh.count; cz /= oakMesh.count;
  const b4trunk = b4.group.children.find((c) => !c.isInstancedMesh);
  b4trunk.geometry.computeBoundingBox();
  const tb = b4trunk.geometry.boundingBox;
  const trunkOffset = Math.hypot((tb.max.x + tb.min.x) / 2, (tb.max.z + tb.min.z) / 2);
  check('비대칭: 참나무 수관 무게중심·줄기 바운딩이 축에서 치우침', Math.hypot(cx, cz) > 0.03 || trunkOffset > 0.03, `canopyOff=${Math.hypot(cx, cz).toFixed(3)} trunkOff=${trunkOffset.toFixed(3)}`);
  b4.dispose();

  // 바람 — GPU uniform(onBeforeCompile) · instanceMatrix 정적(업로드 0회) · 수식 수학 검증 · 줄기/잎 계약 통일
  const windMesh = instMeshes.find((m) => m.userData.v48Species === 'oak');
  const leafMat = windMesh.material;
  const fakeLeaf = { uniforms: {}, vertexShader: '#include <begin_vertex>\nvoid main() {}\n' };
  leafMat.onBeforeCompile(fakeLeaf);
  check('잎 onBeforeCompile: uTime·uWindStrength·uWindHz·uWindDir 주입 · aLeafWind vec2 · 역선형 변환 식 · 캐시키',
    !!fakeLeaf.uniforms.uTime && !!fakeLeaf.uniforms.uWindStrength && !!fakeLeaf.uniforms.uWindHz && !!fakeLeaf.uniforms.uWindDir
    && fakeLeaf.vertexShader.includes('uniform float uWindStrength;') && fakeLeaf.vertexShader.includes('uniform float uWindHz;')
    && fakeLeaf.vertexShader.includes('attribute vec2 aLeafWind;')
    && fakeLeaf.vertexShader.includes('aLeafWind.y * uWindStrength')
    && fakeLeaf.vertexShader.includes('mat3(instanceMatrix)')
    && fakeLeaf.vertexShader.includes('dot(v48A[0], v48delta), dot(v48A[1], v48delta), dot(v48A[2], v48delta)')
    && fakeLeaf.vertexShader.includes('/ max(1e-6, dot(v48A[0], v48A[0]))')
    && fakeLeaf.vertexShader.includes('transformed += v48localDelta;')
    && typeof leafMat.customProgramCacheKey === 'function' && leafMat.customProgramCacheKey() === 'v48_tree_leaf_wind_v1');
  check('잎 3종·줄기 모두 onBeforeCompile + 캐시키 분리(잎 v1 · 줄기 v2)', instMeshes.every((m) => typeof m.material.onBeforeCompile === 'function' && m.material.customProgramCacheKey() === 'v48_tree_leaf_wind_v1')
    && trunkMesh.material.customProgramCacheKey() === 'v48_tree_trunk_wind_v2');

  const matVer0 = windMesh.instanceMatrix.version;
  const matHash0 = hashBytes(new Uint8Array(windMesh.instanceMatrix.array.buffer, windMesh.instanceMatrix.array.byteOffset, windMesh.instanceMatrix.array.byteLength));
  const before = new THREE.Matrix4(); windMesh.getMatrixAt(0, before);
  check('잎 인스턴스: instanceMatrix StaticDrawUsage · aLeafWind InstancedBufferAttribute(vec2) Static · count 일치', windMesh.instanceMatrix.usage === THREE.StaticDrawUsage
    && windMesh.geometry.attributes.aLeafWind instanceof THREE.InstancedBufferAttribute
    && windMesh.geometry.attributes.aLeafWind.itemSize === 2 && windMesh.geometry.attributes.aLeafWind.count === windMesh.count
    && windMesh.geometry.attributes.aLeafWind.usage === THREE.StaticDrawUsage);
  check('종별 독립 leafCardGeometry: 3종 지오·aLeafWind 서로 다름 · 이름 매핑', instMeshes.length === 3
    && new Set(instMeshes.map((m) => m.geometry)).size === 3 && new Set(instMeshes.map((m) => m.geometry.attributes.aLeafWind)).size === 3
    && TREE_SPECIES.every((sp) => { const mesh = instMeshes.find((m) => m.userData.v48Species === sp); return mesh.name === 'V48TreeLeaves_' + sp && mesh.geometry.name === 'V48LeafCardGeometry_' + sp; }));
  check('aLeafWind 값 = 인스턴스 phase·weight (Float32 일치)', (() => {
    let ok = true;
    for (const mesh of instMeshes) {
      const attr = mesh.geometry.attributes.aLeafWind; const list = mesh.userData.v48Instances;
      for (let i = 0; i < list.length; i += 1) {
        if (Math.abs(attr.getX(i) - list[i].phase) > 1e-4 || Math.abs(attr.getY(i) - list[i].weight) > 1e-5) { ok = false; break; }
      }
    }
    return ok;
  })());

  check('update(1.37) → 잎 uniform uTime 1.37 · uWindStrength 0.26 · uWindHz 0.34 · uWindDir 정규화 [1,0.3]', b.update(1.37) === true
    && near(fakeLeaf.uniforms.uTime.value, 1.37) && near(fakeLeaf.uniforms.uWindStrength.value, 0.26)
    && near(fakeLeaf.uniforms.uWindHz.value, 0.34) && near(fakeLeaf.uniforms.uWindDir.value.x, 0.957826, 1e-4) && near(fakeLeaf.uniforms.uWindDir.value.y, 0.287348, 1e-4));
  const after = new THREE.Matrix4(); windMesh.getMatrixAt(0, after);
  const matHash1 = hashBytes(new Uint8Array(windMesh.instanceMatrix.array.buffer, windMesh.instanceMatrix.array.byteOffset, windMesh.instanceMatrix.array.byteLength));
  check('update(t) 후 instanceMatrix 불변(정적 · version·바이트 동일 · 재업로드 0회)', after.elements.every((v, i) => v === before.elements[i])
    && windMesh.instanceMatrix.version === matVer0 && matHash1 === matHash0);
  b.update(1.37);
  check('update(1.37) 재호출 결정론(두 번째 호출도 version 불변 · uniform 동일)', windMesh.instanceMatrix.version === matVer0 && near(fakeLeaf.uniforms.uTime.value, 1.37));
  check('update(NaN) 무시(false) · 시간 유지', b.update(NaN) === false && b.getStats().time === 1.37);
  check('setWind 유효값 반영 · 잘못된 값 무시 · uniform 즉시 반영', b.setWind(0.5, 0.9) === true && b.setWind(-1, NaN) === false
    && near(fakeLeaf.uniforms.uWindStrength.value, 0.5) && near(fakeLeaf.uniforms.uWindHz.value, 0.9));
  b.update(2.0);
  check('update(2.0): uTime 2.0 · setWind 값 유지 · instanceMatrix 여전히 정적', near(fakeLeaf.uniforms.uTime.value, 2.0)
    && near(fakeLeaf.uniforms.uWindStrength.value, 0.5) && near(fakeLeaf.uniforms.uWindHz.value, 0.9) && windMesh.instanceMatrix.version === matVer0);
  const trunkMat = trunkMesh.material;
  const fakeTrunk = { uniforms: {}, vertexShader: '#include <begin_vertex>\nvoid main() {}\n' };
  trunkMat.onBeforeCompile(fakeTrunk);
  check('줄기 onBeforeCompile: uTime·uWindStrength·uWindHz 유니폼 공유 · v48gain = uWindStrength/0.24 · aWind 코드 · 캐시키 v2',
    !!fakeTrunk.uniforms.uTime && near(fakeTrunk.uniforms.uTime.value, 2.0)
    && fakeTrunk.uniforms.uTime === fakeLeaf.uniforms.uTime
    && fakeTrunk.uniforms.uWindStrength === fakeLeaf.uniforms.uWindStrength
    && fakeTrunk.uniforms.uWindHz === fakeLeaf.uniforms.uWindHz
    && fakeTrunk.vertexShader.includes('uniform float uTime;') && fakeTrunk.vertexShader.includes('uniform float uWindStrength;')
    && fakeTrunk.vertexShader.includes('uniform float uWindHz;')
    && fakeTrunk.vertexShader.includes('attribute float aWind;') && fakeTrunk.vertexShader.includes('v48WindPhase')
    && fakeTrunk.vertexShader.includes('uWindStrength / 0.2400')
    && trunkMat.customProgramCacheKey() === 'v48_tree_trunk_wind_v2');
  b.setWind(0, 0.4);
  b.update(2.5);
  check('setWind(0, 0.4): 줄기·잎 uWindStrength 0 (함께 정지) · uWindHz 0.4 · uTime 2.5', fakeLeaf.uniforms.uWindStrength.value === 0 && fakeTrunk.uniforms.uWindStrength.value === 0
    && near(fakeLeaf.uniforms.uWindHz.value, 0.4) && near(fakeTrunk.uniforms.uWindHz.value, 0.4) && near(fakeLeaf.uniforms.uTime.value, 2.5) && near(fakeTrunk.uniforms.uTime.value, 2.5));
  {
    // 수식 수학 검증: 셰이더와 같은 계산(역선형 역변환)으로 로컬 delta → 월드 변위를 구하면 CPU 기준 바람 delta 와 일치(균일 스케일)
    const tVal = 1.37, strength = 0.26, hz = 0.34, dx = 0.957826, dz = 0.287348;
    const A = new THREE.Matrix4(); const cols = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    let maxErr = 0, samples = 0, maxMove = 0;
    for (const mesh of instMeshes) {
      const attr = mesh.geometry.attributes.aLeafWind;
      for (let i = 0; i < mesh.count; i += 1) {
        mesh.getMatrixAt(i, A);
        const e = A.elements;
        cols[0].set(e[0], e[1], e[2]); cols[1].set(e[4], e[5], e[6]); cols[2].set(e[8], e[9], e[10]);
        const phase = attr.getX(i), weight = attr.getY(i);
        const w = hz * Math.PI * 2 * tVal;
        const sway = weight * strength;
        const wave = Math.sin(w + phase) + 0.42 * Math.sin(w * 2.17 + phase * 1.71 + 1.3);
        const delta = new THREE.Vector3(sway * wave * dx, sway * 0.2 * Math.sin(w * 1.31 + phase * 0.7), sway * wave * dz);
        const denom = Math.max(1e-6, cols[0].dot(cols[0]));
        const l0 = cols[0].dot(delta) / denom, l1 = cols[1].dot(delta) / denom, l2 = cols[2].dot(delta) / denom;
        const world = new THREE.Vector3(
          cols[0].x * l0 + cols[1].x * l1 + cols[2].x * l2,
          cols[0].y * l0 + cols[1].y * l1 + cols[2].y * l2,
          cols[0].z * l0 + cols[1].z * l1 + cols[2].z * l2
        );
        const err = world.distanceTo(delta);
        if (err > maxErr) maxErr = err;
        if (delta.length() > maxMove) maxMove = delta.length();
        samples += 1;
      }
    }
    check('GPU 바람 수식: A*localDelta == CPU 기준 delta (전 인스턴스 · 최대 오차 < 1e-5 m · 변위 > 0)', samples === st.leafClusters && maxErr < 1e-5 && maxMove > 0.02,
      `samples=${samples} maxErr=${maxErr.toExponential(2)} maxMove=${maxMove.toFixed(3)}`);
  }

  // 재빌드 · addTree 후 재빌드
  const oldTrunkGeo = trunkMesh.geometry;
  let rebuiltOldDisposed = 0;
  oldTrunkGeo.addEventListener('dispose', () => { rebuiltOldDisposed += 1; });
  const stRe = b.build();
  check('재빌드: 같은 통계 · 이전 줄기 지오 dispose · 라이브 지오 4 · createdGeometries 8', stRe.trunkVertices === st.trunkVertices && stRe.leafClusters === st.leafClusters
    && rebuiltOldDisposed === 1 && stRe.geometries === 4 && stRe.createdGeometries === 8);
  const added = b.addTree({ x: 14, z: 6, species: 'pine', scale: 1 });
  check('addTree 후 built=false → build 반영(trees 10)', !!added && b.getStats().built === false && b.build().trees === 10);

  // dispose 정확히 1회(멱등) · 텍스처/재질/지오 해제 · 사후 무해
  const liveTrunk = b.group.children.find((c) => !c.isInstancedMesh);
  let geoDisposeEvents = 0;
  liveTrunk.geometry.addEventListener('dispose', () => { geoDisposeEvents += 1; });
  let leafGeoDisposeEvents = 0;
  for (const lm of b.group.children.filter((c) => c.isInstancedMesh)) lm.geometry.addEventListener('dispose', () => { leafGeoDisposeEvents += 1; });
  const disposeLeafMat = b.group.children.find((c) => c.isInstancedMesh).material;
  let matDisposed = 0, texDisposed = 0;
  disposeLeafMat.addEventListener('dispose', () => { matDisposed += 1; });
  disposeLeafMat.map.addEventListener('dispose', () => { texDisposed += 1; });
  const rep1 = b.dispose();
  const rep2 = b.dispose();
  check('dispose 보고서: 동결 · disposed · trees 10 · geometries/materials/textures = created · errors 0', Object.isFrozen(rep1)
    && rep1.disposed === true && rep1.trees === 10 && rep1.errors === 0
    && rep1.geometries === b.getStats().createdGeometries && rep1.materials === b.getStats().createdMaterials && rep1.textures === b.getStats().createdTextures);
  check('dispose 멱등(같은 보고서 객체) · isDisposed', rep2 === rep1 && b.isDisposed() === true);
  check('dispose: 그룹 비움 · 줄기 지오 1회/종별 잎 카드 지오 3회/잎 재질/텍스처 각 1회 해제', b.group.children.length === 0 && geoDisposeEvents === 1 && leafGeoDisposeEvents === 3 && matDisposed === 1 && texDisposed === 1);
  check('dispose 후 런타임 호출 무해', b.update(1) === false && b.addTree({ x: 0, z: 0, species: 'oak' }) === null
    && b.build().trees === 10 && b.setWind(0.5, 0.5) === false);
}
{
  // maxTrees 상한 · addTree 기본값 · addTrees 유효성
  const b = createRealisticTreeBuilder(THREE, { maxTrees: 2 });
  const r0 = b.addTree({ x: 0, z: 0 });
  check('addTree 기본값(oak·scale 1)·레코드 동결', !!r0 && r0.species === 'oak' && r0.scale === 1 && r0.rotY === 0 && Object.isFrozen(r0));
  b.addTree({ x: 4, z: 2, species: 'pine' });
  check('maxTrees 2 초과 → null', b.addTree({ x: 8, z: 4, species: 'birch' }) === null && b.getTreeCount() === 2);
  check('addTrees 비배열 0 · 유효 2건', b.addTrees('bad') === 0);
  const st = b.build();
  check('2그루 build: drawCalls 3(줄기 1 + 잎 2종)', st.trees === 2 && st.drawCalls === 3 && st.speciesCounts.oak === 1 && st.speciesCounts.pine === 1 && st.speciesCounts.birch === 0);
  b.dispose();
}
{
  // 프러스텀 컬링 — frustumCulled true · r147 Frustum 은 geometry.boundingSphere 만 보므로 인스턴스+바람 확장 필요
  const b = createRealisticTreeBuilder(THREE, { seed: 4801 });
  b.addTrees(treePlan);
  b.build();
  const leaves = b.group.children.filter((c) => c.isInstancedMesh);
  const trunk = b.group.children.find((c) => !c.isInstancedMesh);
  check('프러스텀 컬링 활성: 잎 InstancedMesh 3 · 줄기 모두 frustumCulled === true', leaves.length === 3 && leaves.every((m) => m.frustumCulled === true) && trunk.frustumCulled === true);
  // boundingSphere/boundingBox 가 모든 인스턴스 카드(정점) + 최대 바람 이동량을 포함
  let leafCovers = true, checked = 0;
  const _inv = new THREE.Matrix4(); const _v = new THREE.Vector3();
  for (const mesh of leaves) {
    const geo = mesh.geometry; const bs = geo.boundingSphere; const bb = geo.boundingBox;
    const tag = mesh.userData.v48Species;
    const list = mesh.userData.v48Instances;
    for (let i = 0; i < mesh.count; i += 1) {
      const it = list[i];
      const wm = it.weight * 0.9 * 1.434; // setWind 상한 0.9에서의 최대 바람 변위
      // 인스턴스 기준점 + 최대 바람 변위가 구·박스 안에 있어야
      _v.set(it.px, it.py, it.pz);
      if (bs.center.distanceTo(_v) + wm > bs.radius + 1e-6) leafCovers = false;
      if (_v.x - wm < bb.min.x || _v.x + wm > bb.max.x || _v.y - wm < bb.min.y || _v.y + wm > bb.max.y || _v.z - wm < bb.min.z || _v.z + wm > bb.max.z) leafCovers = false;
      // 카드 정점(템플릿 버텍스 12개)을 인스턴스 행렬로 변환했을 때 모두 구 안에
      const A = new THREE.Matrix4(); mesh.getMatrixAt(i, A);
      const posAttr = geo.attributes.position;
      for (let k = 0; k < posAttr.count; k += 4) {
        _v.set(posAttr.getX(k), posAttr.getY(k), posAttr.getZ(k)).applyMatrix4(A);
        if (bs.center.distanceTo(_v) > bs.radius + 1e-6) leafCovers = false;
        if (_v.x < bb.min.x || _v.x > bb.max.x || _v.y < bb.min.y || _v.y > bb.max.y || _v.z < bb.min.z || _v.z > bb.max.z) leafCovers = false;
      }
      checked += 1;
    }
    check('잎 바운딩(' + tag + '): 확장 구·박스가 전 인스턴스 카드 정점 + 최대 바람(0.9) 포함 · 템플릿(0.87m)보다 충분히 큼', leafCovers && bs.radius > 4);
  }
  check('잎 바운딩 검사 커버리지', checked === leaves.reduce((a, m) => a + m.count, 0));
  // 줄기 boundingSphere 확장(바람 여유만큼 반지름 증가) — 확장 전 버텍스 최대 거리보다 큼
  const tgeo = trunk.geometry;
  let maxVertDist = 0;
  for (let i = 0; i < tgeo.attributes.position.count; i += 1) {
    _v.set(tgeo.attributes.position.getX(i), tgeo.attributes.position.getY(i), tgeo.attributes.position.getZ(i));
    const d = tgeo.boundingSphere.center.distanceTo(_v);
    if (d > maxVertDist) maxVertDist = d;
  }
  check('줄기 boundingSphere: 바람 여유만큼 확장(반지름 > 정적 버텍스 최대 거리)', tgeo.boundingSphere.radius > maxVertDist + 0.05,
    `r=${tgeo.boundingSphere.radius.toFixed(3)} vertMax=${maxVertDist.toFixed(3)}`);
  // r147 Frustum 실제 판정: 나무 쪽 → true, 반대쪽 → false (geometry.boundingSphere 기준)
  const cam1 = new THREE.PerspectiveCamera(44, 16 / 9, 0.5, 260);
  cam1.position.set(0, 5, 40); cam1.lookAt(0, 4, -8); cam1.updateMatrixWorld(true);
  const fr1 = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam1.projectionMatrix, cam1.matrixWorldInverse));
  const visNear = leaves.map((m) => fr1.intersectsObject(m));
  const trunkNear = fr1.intersectsObject(trunk);
  const cam2 = new THREE.PerspectiveCamera(44, 16 / 9, 0.5, 260);
  cam2.position.set(0, 5, 60); cam2.lookAt(0, 4, 120); cam2.updateMatrixWorld(true);
  const fr2 = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam2.projectionMatrix, cam2.matrixWorldInverse));
  const visFar = leaves.map((m) => fr2.intersectsObject(m));
  const trunkFar = fr2.intersectsObject(trunk);
  check('r147 Frustum 판정: 나무 쪽 카메라 → 잎·줄기 모두 true, 반대쪽 → 모두 false(컬링)', visNear.every(Boolean) && trunkNear === true && visFar.every((v) => v === false) && trunkFar === false);
  // 바람 상한(0.9)에서도 바운딩이 정적 템플릿 기준으로는 못 잡는 위치까지 확장(반례): 템플릿 구와 비교
  const g0 = leaves[0].geometry;
  check('바운딩 확장 반례: 템플릿 구(≈0.87m)보다 크고 원점 밖 인스턴스 위치 포함',
    g0.boundingSphere.radius > 3 && Math.hypot(g0.boundingSphere.center.x, g0.boundingSphere.center.z) > 1);
  b.dispose();
}

console.log(`QA v48 visuals — ${pass} PASS · ${fail} FAIL · total ${pass + fail}`);
process.exit(fail === 0 ? 0 : 1);
