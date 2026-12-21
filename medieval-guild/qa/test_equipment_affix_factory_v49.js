// test_equipment_affix_factory_v49.js — RRR1 장비 조합 생성기 Node QA (로컬 전용)
// 실행: node qa/test_equipment_affix_factory_v49.js
import { readFileSync } from 'node:fs';
import {
  BLOCK_META, LIMITS_V49, GRADES_V49, GRADE_WEIGHTS_BP_V49, AFFIXES_V49, BASE_SHAPES_V49,
  createEquipmentAffixFactoryV49, generateEquipmentV49, validateEquipmentV49,
  validateGradeWeightsV49, computeSilverPriceV49, serializedSizeGuardV49, listBaseShapesV49, validateEquipmentInventoryV49,
} from '../src/rpg/equipment_affix_factory_v49.js';

let passed = 0; let total = 0;
function ok(cond, name) { total += 1; if (!cond) throw new Error(`FAIL: ${name}`); passed += 1; }
function eq(a, b, name) { ok(JSON.stringify(a) === JSON.stringify(b), `${name} (${JSON.stringify(a)} !== ${JSON.stringify(b)})`); }
function bad(res, name) { ok(res && res.ok === false && typeof res.reason === 'string' && res.reason.length > 0, `${name}: ${JSON.stringify(res)}`); }

// --- 소스 규율: import 0 / Math.random 금지 / DOM 금지 ---
const src = readFileSync(new URL('../src/rpg/equipment_affix_factory_v49.js', import.meta.url), 'utf8');
ok(!/^\s*import\s/m.test(src), 'src import 0');
ok(!src.includes('Math.random'), 'src Math.random 금지');
ok(!/\b(document|window|localStorage)\b/.test(src), 'src DOM 금지');

// --- BLOCK_META freeze ---
eq(BLOCK_META, { id: 'RRR1', version: 'v49', kind: 'equipment-affix-factory', deps: [] }, 'BLOCK_META');
ok(Object.isFrozen(BLOCK_META) && Object.isFrozen(BLOCK_META.deps), 'BLOCK_META freeze');
ok(Object.isFrozen(GRADES_V49) && Object.isFrozen(AFFIXES_V49) && Object.isFrozen(BASE_SHAPES_V49), '카탈로그 freeze');

// --- 카탈로그 정합성 ---
eq(GRADES_V49.map((g) => g.labelKo), ['일반', '고급', '희귀', '영웅', '전설', '신화'], '등급 일반~신화');
eq(GRADE_WEIGHTS_BP_V49.reduce((s, e) => s + e.weightBp, 0), 10000, '등급 확률 합 100%');
eq(AFFIXES_V49.map((a) => a.labelKo).sort(), ['공속', '성광', '저항', '치명', '흡혈', '화염'].sort(), '옵션 6종');
eq(AFFIXES_V49.reduce((s, a) => s + a.weightBp, 0), 10000, '옵션 확률 합 100%');
ok(BASE_SHAPES_V49.length === 32, '베이스 모양 32종(방어구26+무기6)');
ok(new Set(BASE_SHAPES_V49.map((b) => b.id)).size === 32, '베이스 id 중복 없음');
ok(BASE_SHAPES_V49.every((b) => b.existenceAsserted === false), '실존 단정 금지 명시');
eq([...new Set(BASE_SHAPES_V49.map((b) => b.source))].sort(),
  ['QQQ1', 'QQQ2', 'QQQ3', 'QQQ4', 'items_3d_weapons_pack2'].sort(), '출처 QQQ1~4+무기팩2');
ok(listBaseShapesV49() === BASE_SHAPES_V49, 'listBaseShapesV49');

// --- 결정론: 같은 시드 → 같은 결과 / 다른 시드 → (대개) 다른 결과 ---
const a1 = generateEquipmentV49({ seed: 'dark-salt-001', itemLevel: 30 });
const a2 = generateEquipmentV49({ seed: 'dark-salt-001', itemLevel: 30 });
ok(a1.ok && a2.ok, '생성 성공');
eq(a1.item, a2.item, '같은 시드 같은 결과');
ok(Object.isFrozen(a1.item) && Object.isFrozen(a1.item.prefixes), '결과 freeze');
const ids = new Set();
for (let i = 0; i < 200; i += 1) {
  const r = generateEquipmentV49({ seed: `seed-${i}`, itemLevel: 50 });
  ok(r.ok, `seed-${i} 생성`);
  ok(validateEquipmentV49(r.item).ok, `seed-${i} 검증 통과`);
  ok(r.serializedBytes <= LIMITS_V49.maxSerializedBytes, `seed-${i} 직렬화 상한`);
  ids.add(r.item.id);
}
ok(ids.size > 150, `시드 다양성 (unique ${ids.size}/200)`);

// --- 등급별 옵션 개수·캡 (전 등급 강제 생성 × 다수 시드) ---
for (const g of GRADES_V49) {
  for (let i = 0; i < 60; i += 1) {
    const r = generateEquipmentV49({ seed: `g-${g.id}-${i}`, grade: g.id, itemLevel: 100 });
    ok(r.ok, `${g.id} 생성 ${i}: ${JSON.stringify(r)}`);
    ok(r.item.affixCount === g.affixCount, `${g.id} 옵션 개수 ${g.affixCount}`);
    ok(r.item.prefixes.length <= g.prefixMax && r.item.suffixes.length <= g.suffixMax, `${g.id} 슬롯 상한`);
    ok(r.item.totalPowerBp <= g.totalPowerCapBp, `${g.id} 밸런스 캡`);
    for (const e of [...r.item.prefixes, ...r.item.suffixes]) {
      ok(e.valueBp <= e.capBp, `${g.id}/${e.id} 수치 캡`);
      ok(e.slot === (r.item.prefixes.includes(e) ? 'prefix' : 'suffix'), `${e.id} 슬롯 배치`);
    }
    const dup = new Set([...r.item.prefixes, ...r.item.suffixes].map((e) => e.id));
    ok(dup.size === r.item.affixCount, `${g.id} 옵션 중복 없음`);
  }
}
// 등급 확률 분포 sanity (결정론 시드 2000개, 일반이 최다·신화 희귀)
const dist = {};
for (let i = 0; i < 2000; i += 1) {
  const r = generateEquipmentV49({ seed: `dist-${i}` });
  dist[r.item.grade] = (dist[r.item.grade] || 0) + 1;
}
ok(dist.common > 900 && dist.common < 1300, `일반 분포 ~55% (${dist.common})`);
ok((dist.mythic || 0) < 20, `신화 분포 ~0.2% (${dist.mythic || 0})`);

// --- 베이스 지정 / 무기·방어구 ---
const weapon = generateEquipmentV49({ seed: 'w1', baseShapeId: 'hellfire_axe', grade: 'mythic', itemLevel: 80 });
ok(weapon.ok && weapon.item.category === 'weapon' && weapon.item.catalogSource === 'items_3d_weapons_pack2', '무기 베이스');
ok(weapon.item.existenceAsserted === false, '무기 실존 단정 없음');
bad(generateEquipmentV49({ seed: 'w1', baseShapeId: 'no_such_shape' }), '미지 베이스 거부');
bad(generateEquipmentV49({ seed: 'w1', grade: 'godlike' }), '미지 등급 거부');

// --- 은화 가격 정밀도 보존 ---
const p1 = computeSilverPriceV49({ baseSilverText: '287.20896' });
ok(p1.ok && p1.price.exactText === '287.20896', `287.20896 손실 없음 (${p1.price?.exactText})`);
ok(p1.price.displaySilver === 287 && Number.isInteger(p1.price.displaySilver), '표시는 정수 분리');
const p2 = computeSilverPriceV49({ baseSilverText: '287.20896', gradeMultiplierBp: 150000, affixPowerBp: 5200, itemLevel: 100 });
ok(p2.ok && /^\d+\.\d+$/.test(p2.price.exactText), `복합 가격 exactText (${p2.price?.exactText})`);
// 수기 검산: 100 * 2.6 * (1+1400/20000) * (1+49/50) = 100*2.6*1.07*1.98 = 550.836
const p3 = computeSilverPriceV49({ baseSilverText: '100', gradeMultiplierBp: 26000, affixPowerBp: 1400, itemLevel: 50 });
eq(p3.price.exactText, '550.836', '가격 수기 검산');
eq(p3.price.displaySilver, 550, '가격 표시 정수');
bad(computeSilverPriceV49({ baseSilverText: '1e9' }), '지수 표기 가격 거부');
bad(computeSilverPriceV49({ baseSilverText: '-5' }), '음수 가격 거부');
bad(computeSilverPriceV49({ baseSilverText: 287.20896 }), '숫자형 가격 거부(문자열 강제)');
bad(computeSilverPriceV49({ baseSilverText: '99999999999.5' }), '거대 가격 거부');
bad(computeSilverPriceV49(null), '가격 null 거부');

// --- 확률 합 100% 검증 ---
ok(validateGradeWeightsV49(GRADE_WEIGHTS_BP_V49).ok, '기본 확률 합 통과');
bad(validateGradeWeightsV49([{ grade: 'common', weightBp: 9999 }]), '확률 합 99.99% 거부');
bad(validateGradeWeightsV49([{ grade: 'common', weightBp: 10001 }]), '확률 합 초과 거부');
bad(validateGradeWeightsV49([{ grade: 'common', weightBp: 5000 }, { grade: 'common', weightBp: 5000 }]), '확률 중복 id 거부');
bad(validateGradeWeightsV49([{ grade: 'nope', weightBp: 10000 }]), '확률 미지 등급 거부');
bad(generateEquipmentV49({ seed: 'x', gradeWeightsBp: [{ grade: 'mythic', weightBp: 9999 }] }), '생성 시 확률 합 불일치 거부');
const alwaysMythic = generateEquipmentV49({ seed: 'x', gradeWeightsBp: [{ grade: 'mythic', weightBp: 10000 }] });
ok(alwaysMythic.ok && alwaysMythic.item.grade === 'mythic', '커스텀 확률 100% 신화');
bad(generateEquipmentV49({ seed: 'x', affixWeightsBp: [{ affix: 'crit', weightBp: 5000 }] }), '옵션 확률 합 불일치 거부');
const critOnly = generateEquipmentV49({
  seed: 'x', grade: 'uncommon',
  affixWeightsBp: [{ affix: 'crit', weightBp: 5000 }, { affix: 'lifesteal', weightBp: 5000 }],
});
ok(critOnly.ok && ['crit', 'lifesteal'].includes([...critOnly.item.prefixes, ...critOnly.item.suffixes][0].id), '커스텀 옵션 확률');

// --- 닷 반례: null/undefined/sparse/getter/프로토타입/거대 수치 ---
bad(generateEquipmentV49(null), 'null 입력');
bad(generateEquipmentV49(undefined), 'undefined 입력');
bad(generateEquipmentV49('seed'), '문자열 입력');
bad(generateEquipmentV49([]), '배열 입력');
bad(generateEquipmentV49({}), '시드 없음');
bad(generateEquipmentV49({ seed: '' }), '빈 시드');
bad(generateEquipmentV49({ seed: 1.5 }), '비정수 시드');
bad(generateEquipmentV49({ seed: 'x', itemLevel: 0 }), '레벨 0');
bad(generateEquipmentV49({ seed: 'x', itemLevel: 101 }), '레벨 초과');
bad(generateEquipmentV49({ seed: 'x', itemLevel: 1e12 }), '거대 수치 레벨');
bad(generateEquipmentV49({ seed: 'x', itemLevel: NaN }), 'NaN 레벨');
bad(generateEquipmentV49({ seed: 'x', itemLevel: Infinity }), 'Infinity 레벨');
bad(generateEquipmentV49({ seed: 'x', unknown: 1 }), '미지 키 거부');
const sparse = []; sparse.length = 3;
bad(generateEquipmentV49({ seed: 'x', gradeWeightsBp: sparse }), 'sparse 배열 거부');
let getterRan = false;
const evil = { seed: 'x' };
Object.defineProperty(evil, 'itemLevel', { enumerable: true, get() { getterRan = true; throw new Error('boom'); } });
bad(generateEquipmentV49(evil), 'throwing getter 거부');
ok(getterRan === false, 'getter 미실행');
const protoKey = JSON.parse('{"seed":"x","__proto__":{"polluted":true}}');
bad(generateEquipmentV49(protoKey), '__proto__ 키 거부');
ok({}.polluted === undefined, '프로토타입 오염 없음');
bad(generateEquipmentV49({ seed: 'x', constructor: 1 }), 'constructor 키 거부');
const cyclic = { seed: 'x' }; cyclic.self = cyclic;
bad(generateEquipmentV49(cyclic), '순환 참조 거부');
bad(generateEquipmentV49({ seed: 'x', gradeWeightsBp: [{ grade: 'common', weightBp: 1e12 }] }), '거대 가중치 거부');
bad(validateEquipmentV49(null), '검증 null');
bad(validateEquipmentV49(undefined), '검증 undefined');

// --- 상한 초과/변조 장비 거부 ---
const good = generateEquipmentV49({ seed: 'tamper', grade: 'legendary', baseShapeId: 'arden_plate', itemLevel: 60 }).item;
ok(validateEquipmentV49(good).ok, '정상 장비 검증');
const clone = () => JSON.parse(JSON.stringify(good));
let t = clone(); t.prefixes[0].valueBp = t.prefixes[0].capBp + 1; t.totalPowerBp += 1;
bad(validateEquipmentV49(t), '옵션 캡 초과 거부');
t = clone(); t.totalPowerBp = t.totalPowerCapBp + 1;
bad(validateEquipmentV49(t), '합산 캡/총합 변조 거부');
t = clone(); t.suffixes.push({ ...t.suffixes[0] }); t.affixCount += 1;
bad(validateEquipmentV49(t), '옵션 개수 초과·중복 거부');
t = clone(); t.grade = 'common';
bad(validateEquipmentV49(t), '등급 강등 변조 거부');
t = clone(); t.price.exactText = '0.01';
bad(validateEquipmentV49(t), '가격 변조 거부');
t = clone(); t.existenceAsserted = true;
bad(validateEquipmentV49(t), '실존 단정 변조 거부');
t = clone(); t.baseShapeId = 'ghost_item';
bad(validateEquipmentV49(t), '미지 베이스 장비 거부');
t = clone(); t.extra = 'x'.repeat(400);
bad(validateEquipmentV49(t), '미지 키 장비 거부');

// --- 직렬화 크기 가드 ---
ok(serializedSizeGuardV49(good).ok, '직렬화 가드 통과');
bad(serializedSizeGuardV49({ blob: '가'.repeat(1000) }), '직렬화 상한 초과 거부(UTF-8)');
bad(serializedSizeGuardV49(good, 10), '작은 상한 거부');
bad(serializedSizeGuardV49(null, -1), '상한 값 자체 검증');

// --- deps 주입: 중복 id / 캡 변조 / 확률 합 ---
const dupShapes = [...BASE_SHAPES_V49, { ...BASE_SHAPES_V49[0] }];
bad(createEquipmentAffixFactoryV49({ baseShapes: dupShapes }), 'deps 베이스 중복 id 거부');
const dupAffixes = AFFIXES_V49.map((a) => ({ ...a, capBpByGrade: { ...a.capBpByGrade } }));
dupAffixes[1] = { ...dupAffixes[1], id: 'crit' };
bad(createEquipmentAffixFactoryV49({ affixes: dupAffixes }), 'deps 옵션 중복 id 거부');
const badWeights = AFFIXES_V49.map((a) => ({ ...a, capBpByGrade: { ...a.capBpByGrade }, weightBp: a.weightBp + 1 }));
bad(createEquipmentAffixFactoryV49({ affixes: badWeights }), 'deps 옵션 확률 합 불일치 거부');
const hugeCap = AFFIXES_V49.map((a) => ({ ...a, capBpByGrade: { ...a.capBpByGrade, mythic: 99999 } }));
bad(createEquipmentAffixFactoryV49({ affixes: hugeCap }), 'deps 거대 캡 거부');
bad(createEquipmentAffixFactoryV49(null), 'deps null 거부');
bad(createEquipmentAffixFactoryV49({ nope: 1 }), 'deps 미지 키 거부');
const custom = createEquipmentAffixFactoryV49({
  baseShapes: [{ id: 'test_blade', labelKo: '시험 검', category: 'weapon', slot: 'mainhand', source: 'test', baseSilverText: '10.5', existenceAsserted: false }],
});
ok(custom.ok, 'deps 커스텀 카탈로그 팩토리');
const cg = custom.generate({ seed: 'c1', grade: 'rare' });
ok(cg.ok && cg.item.baseShapeId === 'test_blade' && custom.validateEquipment(cg.item).ok, '커스텀 팩토리 생성·검증');
eq(custom.generate({ seed: 'c1', grade: 'rare' }).item, cg.item, '커스텀 팩토리 결정론');


// DOT 회귀: 같은 시드·일반 leather_hood라도 레벨이 다르면 조합 ID가 달라야 한다.
const lv1 = generateEquipmentV49({ seed: 'dot-seed', baseShapeId: 'leather_hood', grade: 'common', itemLevel: 1, instanceId: 'inst-lv1' });
const lv30 = generateEquipmentV49({ seed: 'dot-seed', baseShapeId: 'leather_hood', grade: 'common', itemLevel: 30, instanceId: 'inst-lv30' });
ok(lv1.ok && lv30.ok, 'DOT 레벨별 생성');
ok(lv1.item.combinationId !== lv30.item.combinationId, 'DOT 조합 ID에 레벨 포함');
ok(lv1.item.instanceId !== lv30.item.instanceId, 'DOT 인스턴스 ID 분리');
ok(validateEquipmentInventoryV49([lv1.item, lv30.item]).ok, 'DOT 두 장비 함께 저장·복구 검증');
bad(validateEquipmentInventoryV49([lv1.item, lv1.item]), 'DOT 중복 인스턴스 거부');
console.log(`RRR1 equipment_affix_factory_v49 QA: ${passed}/${total} passed`);


console.log(`grade distribution(2000): ${JSON.stringify(dist)}`);
if (passed !== total) process.exit(1);
