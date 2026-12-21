// test_helm_shapes_v49.js — QQQ1 투구 6종 Node QA (로컬 전용)
// 실행: node qa/test_helm_shapes_v49.js
import { readFileSync } from 'node:fs';
import {
  VERIFICATION_LEVELS,
  NUMERIC_HYPOTHESIS_STATUS,
  HELM_SOCKET_V49,
  HELM_GRADES_V49,
  HELM_JOBS_V49,
  HELM_MATERIALS_V49,
  HELM_SHAPES_V49,
  validateHelmShapeV49,
  validateHelmShapesV49,
  validateHelmCatalogV49,
  getHelmShapeV49,
  listHelmShapesV49,
  planHelmShapeV49,
} from '../src/rpg/helm_shapes_v49.js';

let passed = 0;
let total = 0;
function ok(cond, name) {
  total += 1;
  if (!cond) throw new Error(`FAIL: ${name}`);
  passed += 1;
}
function throws(fn, name) {
  total += 1;
  try {
    fn();
  } catch {
    passed += 1;
    return;
  }
  throw new Error(`FAIL (던지지 않음): ${name}`);
}
const clone = (v) => JSON.parse(JSON.stringify(v));

// --- 정본 카탈로그: 6종, 라벨, 소켓 ---
const EXPECTED = [
  ['leather_hood', '가죽 두건'],
  ['iron_pot_helm', '철제 냄비투구'],
  ['viking_horn_helm', '바이킹 뿔투구'],
  ['sanctuary_visor_helm', '성소 바이저 헬름'],
  ['rune_circlet', '룬 서클릿'],
  ['legendary_crown', '전설 왕관'],
];
ok(HELM_SHAPES_V49.length === 6, '투구 6종');
EXPECTED.forEach(([id, labelKo], i) => {
  ok(HELM_SHAPES_V49[i].id === id, `순서/id ${id}`);
  ok(HELM_SHAPES_V49[i].labelKo === labelKo, `한국어 라벨 ${labelKo}`);
  ok(HELM_SHAPES_V49[i].socket === 'head' && HELM_SOCKET_V49 === 'head', `${id} 소켓 head`);
  ok(getHelmShapeV49(id) === HELM_SHAPES_V49[i], `get ${id}`);
});
ok(validateHelmCatalogV49().length === 6, '정본 카탈로그 검증');
ok(validateHelmCatalogV49(clone(HELM_SHAPES_V49)).length === 6, '복제본 카탈로그 검증');
ok(validateHelmShapesV49(clone(HELM_SHAPES_V49)).length === 6, '배열 검증');
ok(validateHelmShapeV49(clone(HELM_SHAPES_V49[0])).id === 'leather_hood', '단일 검증');

// --- 어휘/검증 단계/가설 표기 ---
ok(VERIFICATION_LEVELS.length === 5, 'VERIFICATION_LEVELS 5단계');
ok(VERIFICATION_LEVELS.every((v) => /[가-힣]/.test(v.labelKo)), '검증 단계 한국어 라벨');
ok(HELM_GRADES_V49.length === 5 && HELM_JOBS_V49.length === 7, '등급/직업 어휘');
ok(HELM_MATERIALS_V49.length === 12, '재질 12종');
for (const m of HELM_MATERIALS_V49) {
  ok(/^#[0-9A-F]{6}$/.test(m.baseColorHex), `재질 색상 ${m.id}`);
  ok(m.roughness >= 0 && m.roughness <= 1 && m.metalness >= 0 && m.metalness <= 1, `재질 PBR ${m.id}`);
  ok(/[가-힣]/.test(m.labelKo), `재질 한국어 라벨 ${m.id}`);
}
for (const helm of HELM_SHAPES_V49) {
  ok(helm.numericHypothesis.status === NUMERIC_HYPOTHESIS_STATUS, `${helm.id} 가설 상태`);
  ok(helm.numericHypothesis.labelKo.includes('미검증'), `${helm.id} 가설 미검증 라벨`);
  ok(Number.isInteger(helm.numericHypothesis.weightGrams), `${helm.id} 가설 무게 정수`);
}

// --- 파츠/총합/mobile<=desktop ---
for (const helm of HELM_SHAPES_V49) {
  const d = helm.parts.reduce((s, p) => s + p.triangles.desktop, 0);
  const m = helm.parts.reduce((s, p) => s + p.triangles.mobile, 0);
  ok(d === helm.lod.desktop.triangleBudget, `${helm.id} desktop 총합`);
  ok(m === helm.lod.mobile.triangleBudget, `${helm.id} mobile 총합`);
  ok(m <= d, `${helm.id} mobile<=desktop 총합`);
  ok(helm.parts.every((p) => p.triangles.mobile <= p.triangles.desktop), `${helm.id} 파츠별 mobile<=desktop`);
  ok(new Set(helm.parts.map((p) => p.id)).size === helm.parts.length, `${helm.id} 파츠 id 유일`);
  ok(helm.parts.every((p) => /[가-힣]/.test(p.labelKo)), `${helm.id} 파츠 한국어 라벨`);
  const mats = [...new Set(helm.parts.map((p) => p.material))];
  ok(JSON.stringify(mats) === JSON.stringify(helm.materialIds), `${helm.id} 재질 목록 일치`);
  ok(helm.jobAffinity.every((e, i, a) => i === 0 || e.score <= a[i - 1].score), `${helm.id} 직업 적합도 내림차순`);
}

// --- 동결(변조 방지) ---
ok(Object.isFrozen(HELM_SHAPES_V49) && Object.isFrozen(HELM_SHAPES_V49[0])
  && Object.isFrozen(HELM_SHAPES_V49[0].parts)
  && Object.isFrozen(HELM_SHAPES_V49[0].parts[0].triangles), '깊은 동결');
throws(() => { HELM_SHAPES_V49[0].grade = 'legendary'; }, '동결 객체 수정 거부');
throws(() => { HELM_SHAPES_V49.push(HELM_SHAPES_V49[0]); }, '동결 배열 push 거부');

// --- list / plan ---
ok(listHelmShapesV49().length === 6, 'list 전체');
ok(listHelmShapesV49({ grade: 'legendary' }).length === 1, 'list 등급 필터');
ok(listHelmShapesV49({ grade: 'rare' }).map((h) => h.id).join(',') === 'viking_horn_helm,rune_circlet', 'list 희귀 2종');
ok(listHelmShapesV49({ material: 'gold' })[0].id === 'legendary_crown', 'list 재질 필터');
ok(listHelmShapesV49({ job: 'mage' }).length >= 3, 'list 직업 필터');
ok(Object.isFrozen(listHelmShapesV49()), 'list 결과 동결');
throws(() => listHelmShapesV49({ grade: 'mythic' }), 'list 알 수 없는 등급');
throws(() => listHelmShapesV49({ color: 'red' }), 'list 알 수 없는 필터 키');
throws(() => listHelmShapesV49({ job: '__proto__' }), 'list 프로토타입 직업');

const planD = planHelmShapeV49('sanctuary_visor_helm');
ok(planD.platform === 'desktop' && planD.totalTriangles === 1600, 'plan desktop 총합');
ok(planD.socket === 'head' && planD.parts.length === 6, 'plan 소켓/파츠');
ok(planD.materials.map((m) => m.id).join(',') === 'steel,bronze', 'plan 재질 전개');
ok(planD.verificationLevels.length === 5, 'plan 검증 단계');
const planM = planHelmShapeV49('sanctuary_visor_helm', { platform: 'mobile', job: 'paladin' });
ok(planM.totalTriangles === 800 && planM.totalTriangles <= planM.desktopTriangles, 'plan mobile<=desktop');
ok(planM.jobAffinityScore === 95, 'plan 직업 적합도');
ok(planHelmShapeV49('leather_hood', { job: 'paladin' }).jobAffinityScore === 0, 'plan 미적합 직업 0점');
ok(Object.isFrozen(planM) && Object.isFrozen(planM.parts[0]), 'plan 동결');
for (const helm of HELM_SHAPES_V49) {
  const p = planHelmShapeV49(helm.id, { platform: 'mobile' });
  ok(p.totalTriangles === helm.lod.mobile.triangleBudget, `${helm.id} mobile plan 총합`);
}
throws(() => planHelmShapeV49('sanctuary_visor_helm', { platform: 'vr' }), 'plan 알 수 없는 플랫폼');
throws(() => planHelmShapeV49('sanctuary_visor_helm', { job: 'necromancer' }), 'plan 알 수 없는 직업');
throws(() => planHelmShapeV49('__proto__'), 'plan 프로토타입 id');
throws(() => getHelmShapeV49('constructor'), 'get constructor 거부');
throws(() => getHelmShapeV49('nope'), 'get 알 수 없는 id');
throws(() => getHelmShapeV49(42), 'get 비문자열 id');

// --- descriptor 스냅샷: 던지는 getter 미실행 ---
let getterCalls = 0;
const evil = clone(HELM_SHAPES_V49[0]);
Object.defineProperty(evil, 'grade', {
  enumerable: true,
  get() { getterCalls += 1; throw new Error('getter 실행됨'); },
});
throws(() => validateHelmShapeV49(evil), '던지는 getter 거부');
ok(getterCalls === 0, 'getter 미실행(최상위)');

const evilNested = clone(HELM_SHAPES_V49[0]);
Object.defineProperty(evilNested.parts[0], 'triangles', {
  enumerable: true,
  get() { getterCalls += 1; return { desktop: 1, mobile: 1 }; },
});
throws(() => validateHelmShapeV49(evilNested), '중첩 getter 거부');
ok(getterCalls === 0, 'getter 미실행(중첩)');

const evilFilter = {};
Object.defineProperty(evilFilter, 'grade', {
  enumerable: true,
  get() { getterCalls += 1; return 'rare'; },
});
throws(() => listHelmShapesV49(evilFilter), '필터 getter 거부');
ok(getterCalls === 0, 'getter 미실행(필터)');

// --- sparse / 프로토타입 키 / 심볼 / 비plain / 순환 ---
const sparseParts = clone(HELM_SHAPES_V49[0]);
sparseParts.parts = new Array(2);
sparseParts.parts[1] = clone(HELM_SHAPES_V49[0].parts[0]);
throws(() => validateHelmShapeV49(sparseParts), 'sparse 파츠 배열 거부');
throws(() => validateHelmShapesV49(new Array(2)), 'sparse 최상위 배열 거부');

const protoKey = clone(HELM_SHAPES_V49[0]);
Object.defineProperty(protoKey, '__proto__', { enumerable: true, value: { polluted: true } });
throws(() => validateHelmShapeV49(protoKey), '__proto__ 키 거부');
ok({}.polluted === undefined, '프로토타입 오염 없음');
const ctorKey = clone(HELM_SHAPES_V49[0]);
ctorKey.constructor = 'x';
throws(() => validateHelmShapeV49(ctorKey), 'constructor 키 거부');

const symKey = clone(HELM_SHAPES_V49[0]);
symKey[Symbol('s')] = 1;
throws(() => validateHelmShapeV49(symKey), '심볼 키 거부');

class FakeHelm {}
throws(() => validateHelmShapeV49(new FakeHelm()), '클래스 인스턴스 거부');
throws(() => validateHelmShapeV49(new Date(0)), 'Date 거부');
throws(() => validateHelmShapeV49(null), 'null 거부');
throws(() => validateHelmShapeV49('leather_hood'), '문자열 거부');

const circular = clone(HELM_SHAPES_V49[0]);
circular.anchorMm = circular;
throws(() => validateHelmShapeV49(circular), '순환 참조 거부');

const extraArrayProp = clone(HELM_SHAPES_V49[0]);
extraArrayProp.parts.extra = 1;
throws(() => validateHelmShapeV49(extraArrayProp), '배열 외 키 거부');

const nonEnum = clone(HELM_SHAPES_V49[0]);
Object.defineProperty(nonEnum, 'hidden', { enumerable: false, value: 1 });
throws(() => validateHelmShapeV49(nonEnum), '비열거 키 거부');

// --- 거대수치 / 비유한 ---
for (const bad of [1e12, Infinity, -Infinity, NaN]) {
  const h = clone(HELM_SHAPES_V49[0]);
  h.parts[0].triangles.desktop = bad;
  throws(() => validateHelmShapeV49(h), `거대/비유한 삼각형 거부 ${String(bad)}`);
}
const hugeWeight = clone(HELM_SHAPES_V49[0]);
hugeWeight.numericHypothesis.weightGrams = 999999999;
throws(() => validateHelmShapeV49(hugeWeight), '거대 무게 거부');
const hugeScale = clone(HELM_SHAPES_V49[0]);
hugeScale.scale.x = 1e9;
throws(() => validateHelmShapeV49(hugeScale), '거대 스케일 거부');

// --- 중복 ---
const dupPart = clone(HELM_SHAPES_V49[0]);
dupPart.parts[1].id = dupPart.parts[0].id;
throws(() => validateHelmShapeV49(dupPart), '중복 파츠 id 거부');
const dupJob = clone(HELM_SHAPES_V49[0]);
dupJob.jobAffinity[1].job = dupJob.jobAffinity[0].job;
throws(() => validateHelmShapeV49(dupJob), '중복 직업 거부');
const dupMat = clone(HELM_SHAPES_V49[0]);
dupMat.materialIds = ['leather', 'leather'];
throws(() => validateHelmShapeV49(dupMat), '중복 재질 거부');
const dupHelm = clone(HELM_SHAPES_V49);
dupHelm[1] = clone(dupHelm[0]);
throws(() => validateHelmShapesV49(dupHelm), '중복 투구 거부');

// --- 변조 ---
const tamperTotal = clone(HELM_SHAPES_V49[0]);
tamperTotal.lod.desktop.triangleBudget += 1;
throws(() => validateHelmShapeV49(tamperTotal), '총합 변조 거부');
const tamperMobile = clone(HELM_SHAPES_V49[0]);
tamperMobile.parts[0].triangles.mobile = tamperMobile.parts[0].triangles.desktop + 1;
throws(() => validateHelmShapeV49(tamperMobile), 'mobile>desktop 변조 거부');
const tamperMat = clone(HELM_SHAPES_V49[0]);
tamperMat.materialIds = ['cloth', 'leather'];
throws(() => validateHelmShapeV49(tamperMat), '재질 순서 변조 거부');
const tamperCatalog = clone(HELM_SHAPES_V49);
tamperCatalog[5].numericHypothesis.defenseScore = 999;
throws(() => validateHelmCatalogV49(tamperCatalog), '카탈로그 수치 변조 거부');
const reordered = clone(HELM_SHAPES_V49);
[reordered[0], reordered[1]] = [reordered[1], reordered[0]];
throws(() => validateHelmCatalogV49(reordered), '카탈로그 순서 변조 거부');
throws(() => validateHelmCatalogV49(clone(HELM_SHAPES_V49).slice(0, 5)), '카탈로그 5종 거부');

const badSocket = clone(HELM_SHAPES_V49[0]);
badSocket.socket = 'neck';
throws(() => validateHelmShapeV49(badSocket), '소켓 변조 거부');
const badGrade = clone(HELM_SHAPES_V49[0]);
badGrade.grade = 'mythic';
throws(() => validateHelmShapeV49(badGrade), '알 수 없는 등급 거부');
const badMaterial = clone(HELM_SHAPES_V49[0]);
badMaterial.parts[0].material = 'mithril';
throws(() => validateHelmShapeV49(badMaterial), '알 수 없는 재질 거부');
const badRole = clone(HELM_SHAPES_V49[0]);
badRole.parts[0].role = 'wings';
throws(() => validateHelmShapeV49(badRole), '알 수 없는 파츠 역할 거부');
const badLabel = clone(HELM_SHAPES_V49[0]);
badLabel.labelKo = 'Leather Hood';
throws(() => validateHelmShapeV49(badLabel), '비한국어 라벨 거부');
const extraKey = clone(HELM_SHAPES_V49[0]);
extraKey.power = 9999;
throws(() => validateHelmShapeV49(extraKey), '추가 키 거부');
const missingKey = clone(HELM_SHAPES_V49[0]);
delete missingKey.parts;
throws(() => validateHelmShapeV49(missingKey), '키 누락 거부');
const badHypothesis = clone(HELM_SHAPES_V49[0]);
badHypothesis.numericHypothesis.status = 'verified';
throws(() => validateHelmShapeV49(badHypothesis), '가설을 검증됨으로 변조 거부');

// --- 순수성: DOM/Math.random 없음 (소스 검사) ---
const source = readFileSync(new URL('../src/rpg/helm_shapes_v49.js', import.meta.url), 'utf8');
ok(!/Math\.random\s*\(/.test(source), '난수 호출 없음');
ok(!/\bdocument\s*\./.test(source) && !/\bwindow\s*\./.test(source), 'DOM 없음');
ok(!source.includes('require('), 'CommonJS require 없음(순수 ESM)');

console.log(`helm_shapes_v49 QA: ${passed}/${total} passed`);
if (passed !== total) process.exit(1);
