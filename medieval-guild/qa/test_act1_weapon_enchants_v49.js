// test_act1_weapon_enchants_v49.js — III8 무기 속성 인챈트 독립 QA (Node, 의존성 없음)
// 실행: node medieval-guild/qa/test_act1_weapon_enchants_v49.js
import {
  VERIFICATION_LEVELS, ENCHANT_GRADES, GRADE_CAPS, WEAPON_ENCHANTS,
  validateWeaponEnchants, getEnchant, listEnchants,
  computeEnchantDamage, planResistance, planGlow,
} from '../src/rpg/act1_weapon_enchants_v49.js';

let passed = 0;
let failed = 0;
function check(name, cond) {
  if (cond) { passed += 1; } else { failed += 1; console.error(`FAIL: ${name}`); }
}
const clone = () => structuredClone(WEAPON_ENCHANTS);

// --- 카탈로그 기본 ---
check('내장 카탈로그 validate ok', validateWeaponEnchants().ok === true);
check('인챈트 5종 (화염·냉기·번개·암흑·성광 분리 해석)', listEnchants().length === 5);
check('id 집합', ['flame', 'frost', 'lightning', 'darkness', 'radiance'].every((id) => getEnchant(id)?.id === id));
check('한글 이름', listEnchants().every((e) => /^[가-힣 ]+$/.test(e.nameKo)));
check('색상 #rrggbb + 유일', new Set(listEnchants().map((e) => e.colorHex)).size === 5
  && listEnchants().every((e) => /^#[0-9a-f]{6}$/.test(e.colorHex)));
check('VERIFICATION_LEVELS 구분 존재', VERIFICATION_LEVELS.unit === 'unit-tested'
  && VERIFICATION_LEVELS.integration.includes('unverified')
  && VERIFICATION_LEVELS.balance.includes('hypothesis')
  && VERIFICATION_LEVELS.render.includes('unverified')
  && VERIFICATION_LEVELS.device.includes('unverified'));

// --- 등급 단조 + 상한 ---
for (const e of listEnchants()) {
  const [c, r, l] = ENCHANT_GRADES.map((g) => e.tiers[g]);
  check(`${e.id} 발광 단조`, c.glow < r.glow && r.glow < l.glow);
  check(`${e.id} 피해비율 단조`, c.damageRatio < r.damageRatio && r.damageRatio < l.damageRatio);
  check(`${e.id} 고정값/상한/지속 단조`, c.flatDamage <= r.flatDamage && r.flatDamage <= l.flatDamage
    && c.damageCap <= r.damageCap && r.damageCap <= l.damageCap
    && c.durationEffect.durationSec <= r.durationEffect.durationSec
    && r.durationEffect.durationSec <= l.durationEffect.durationSec);
  for (const g of ENCHANT_GRADES) {
    check(`${e.id}/${g} 등급 상한 이내`, e.tiers[g].glow <= GRADE_CAPS[g].glowMax
      && e.tiers[g].damageRatio <= GRADE_CAPS[g].damageRatioMax
      && e.tiers[g].flatDamage <= GRADE_CAPS[g].flatDamageMax
      && e.tiers[g].damageCap <= GRADE_CAPS[g].damageCapMax);
  }
  check(`${e.id} 일반 등급 발광 과다 금지 (<=0.35)`, e.tiers.common.glow <= 0.35);
}

// --- 추가 피해 계산 ---
const dmg = (enchantId, grade, baseDamage, resistance = 0) => computeEnchantDamage({ enchantId, grade, baseDamage, resistance });
check('화염 common base100 = 100*0.05+2=7', dmg('flame', 'common', 100).extraDamage === 7);
check('화염 rare base100 = 14', dmg('flame', 'rare', 100).extraDamage === 14);
check('화염 legendary base100 = 24', dmg('flame', 'legendary', 100).extraDamage === 24);
check('등급 단조 피해 (모든 인챈트, base 0/50/100/1000)', listEnchants().every((e) => [0, 50, 100, 1000].every((b) => {
  const v = ENCHANT_GRADES.map((g) => dmg(e.id, g, b).extraDamage);
  return v[0] <= v[1] && v[1] <= v[2];
})));
check('상한 적용: base 100000 common 은 cap 30', dmg('flame', 'common', 100000).extraDamage === 30
  && dmg('flame', 'common', 100000).capped === true);
check('상한 미적용 플래그', dmg('flame', 'common', 100).capped === false);
check('base 0 이면 고정값만', dmg('darkness', 'legendary', 0).extraDamage === 12);
check('저항 0.5 적용', dmg('flame', 'rare', 100, 0.5).extraDamage === 7);
check('취약 -0.5 적용 (+50%)', dmg('flame', 'rare', 100, -0.5).extraDamage === 21);
check('저항 최대 0.9 에서도 10% 통과', dmg('flame', 'rare', 100, 0.9).extraDamage === 1.4);
check('총 피해 = 기본 + 추가', dmg('frost', 'rare', 200).totalDamage === 200 + dmg('frost', 'rare', 200).extraDamage);
check('지속 효과 규격 반환', dmg('flame', 'common', 100).durationEffect.kind === 'burn');

// --- 저항 계획 ---
check('저항 계획 resistant', planResistance({ enchantId: 'flame', resistanceByElement: { flame: 0.4 } }).category === 'resistant'
  && planResistance({ enchantId: 'flame', resistanceByElement: { flame: 0.4 } }).multiplier === 0.6);
check('저항 계획 누락 속성 = neutral 0', planResistance({ enchantId: 'frost', resistanceByElement: {} }).category === 'neutral');
check('저항 계획 vulnerable', planResistance({ enchantId: 'radiance', resistanceByElement: { radiance: -0.2 } }).category === 'vulnerable');

// --- 발광 계획 ---
for (const e of listEnchants()) {
  for (const g of ENCHANT_GRADES) {
    const m = planGlow({ enchantId: e.id, grade: g, platform: 'mobile', intensityScale: 1 });
    const d = planGlow({ enchantId: e.id, grade: g, platform: 'desktop', intensityScale: 1 });
    check(`${e.id}/${g} mobile<=desktop`, m.ok && d.ok && m.glowIntensity <= d.glowIntensity);
    check(`${e.id}/${g} 발광 등급 상한 이내`, d.glowIntensity <= GRADE_CAPS[g].glowMax && m.glowIntensity <= GRADE_CAPS[g].glowMax);
    check(`${e.id}/${g} 모바일 파티클 <= 데스크톱`, m.particleBudget <= d.particleBudget);
  }
}
check('intensityScale 0 이면 발광 0', planGlow({ enchantId: 'flame', grade: 'legendary', platform: 'desktop', intensityScale: 0 }).glowIntensity === 0);

// --- 닷 반례: descriptor 스냅샷 fail-closed ---
let getterCalled = false;
const evilCatalog = clone();
Object.defineProperty(evilCatalog[0], 'nameKo', { enumerable: true, get() { getterCalled = true; throw new Error('boom'); } });
check('던지는 getter: validate 거부 + getter 미실행', validateWeaponEnchants(evilCatalog).ok === false && getterCalled === false);

let inputGetterCalled = false;
const evilInput = { enchantId: 'flame', grade: 'rare', resistance: 0 };
Object.defineProperty(evilInput, 'baseDamage', { enumerable: true, get() { inputGetterCalled = true; return 100; } });
check('입력 getter 거부 + 미실행', computeEnchantDamage(evilInput).ok === false && inputGetterCalled === false);

// sparse / 중복 / 누락
const sparse = clone(); delete sparse[2];
check('sparse 배열 거부', validateWeaponEnchants(sparse).ok === false);
const dup = clone(); dup[1] = structuredClone(dup[0]);
check('중복 id 거부', validateWeaponEnchants(dup).ok === false);
check('누락 인챈트 거부 (4종만)', validateWeaponEnchants(clone().slice(0, 4)).ok === false);
const missingKey = clone(); delete missingKey[0].colorHex;
check('누락 키 거부', validateWeaponEnchants(missingKey).ok === false);
const extraKey = clone(); extraKey[0].hack = 1;
check('추가 키 거부', validateWeaponEnchants(extraKey).ok === false);

// 프로토타입 키
check('getEnchant __proto__/constructor/prototype = null',
  getEnchant('__proto__') === null && getEnchant('constructor') === null && getEnchant('prototype') === null);
check('getEnchant 알 수 없는 id = null', getEnchant('poison') === null && getEnchant(42) === null && getEnchant(null) === null);
const protoKey = clone();
Object.defineProperty(protoKey[0], '__proto__', { enumerable: true, value: { polluted: true } });
check('__proto__ 키 포함 카탈로그 거부', validateWeaponEnchants(protoKey).ok === false);
check('프로토타입 오염 없음', ({}).polluted === undefined);
check('저항 맵 프로토타입 키 거부',
  planResistance({ enchantId: 'flame', resistanceByElement: JSON.parse('{"__proto__":0.5}') }).ok === false);
check('저항 맵 알 수 없는 속성 거부',
  planResistance({ enchantId: 'flame', resistanceByElement: { poison: 0.5 } }).ok === false);

// 거대 수치 / NaN / 음수
check('음수 피해 거부', dmg('flame', 'rare', -1).ok === false);
check('NaN 피해 거부', dmg('flame', 'rare', NaN).ok === false);
check('Infinity 피해 거부', dmg('flame', 'rare', Infinity).ok === false);
check('거대 수치 거부 (>1e6)', dmg('flame', 'rare', 1e12).ok === false);
check('경계값 1e6 허용 + 상한 적용', dmg('flame', 'legendary', 1000000).ok === true
  && dmg('flame', 'legendary', 1000000).extraDamage === 140);
check('저항 범위 밖 거부', dmg('flame', 'rare', 100, 1).ok === false && dmg('flame', 'rare', 100, -0.6).ok === false
  && dmg('flame', 'rare', 100, NaN).ok === false);
check('잘못된 등급/인챈트 거부', dmg('flame', 'mythic', 100).ok === false && dmg('poison', 'rare', 100).ok === false
  && dmg('__proto__', 'rare', 100).ok === false);

// 등급 역전 / 상한 초과 변조
const inverted = clone(); inverted[0].tiers.rare.glow = 0.1;
check('등급 역전(발광) 거부', validateWeaponEnchants(inverted).ok === false);
const invertedRatio = clone(); invertedRatio[0].tiers.legendary.damageRatio = 0.01;
check('등급 역전(비율) 거부', validateWeaponEnchants(invertedRatio).ok === false);
const overCap = clone(); overCap[0].tiers.common.glow = 0.9;
check('일반 등급 발광 상한 초과 변조 거부', validateWeaponEnchants(overCap).ok === false);
const overRatio = clone(); overRatio[0].tiers.legendary.damageRatio = 0.99;
check('피해비율 상한 초과 변조 거부', validateWeaponEnchants(overRatio).ok === false);
const nanTier = clone(); nanTier[0].tiers.rare.flatDamage = NaN;
check('NaN 티어 수치 거부', validateWeaponEnchants(nanTier).ok === false);
const hugeTier = clone(); hugeTier[0].tiers.legendary.damageCap = 1e9;
check('거대 상한 변조 거부', validateWeaponEnchants(hugeTier).ok === false);

// 숫자·영어 이름 거부
const engName = clone(); engName[0].nameKo = 'Flame Enchant';
check('영어 이름 거부', validateWeaponEnchants(engName).ok === false);
const numName = clone(); numName[0].nameKo = '화염2';
check('숫자 포함 이름 거부', validateWeaponEnchants(numName).ok === false);

// 발광 계획 변조
check('intensityScale 상한 초과 거부', planGlow({ enchantId: 'flame', grade: 'common', platform: 'desktop', intensityScale: 2 }).ok === false);
check('잘못된 platform 거부', planGlow({ enchantId: 'flame', grade: 'common', platform: 'tv', intensityScale: 1 }).ok === false);

// 입력 누락/추가 키
check('입력 누락 키 거부', computeEnchantDamage({ enchantId: 'flame', grade: 'rare', baseDamage: 100 }).ok === false);
check('입력 추가 키 거부', computeEnchantDamage({ enchantId: 'flame', grade: 'rare', baseDamage: 100, resistance: 0, extra: 1 }).ok === false);
check('null/배열 입력 거부', computeEnchantDamage(null).ok === false && computeEnchantDamage([]).ok === false
  && validateWeaponEnchants(null).ok === false && validateWeaponEnchants({}).ok === false);

// 결정성: 같은 입력 같은 출력
check('결정성', JSON.stringify(dmg('lightning', 'rare', 333, 0.25)) === JSON.stringify(dmg('lightning', 'rare', 333, 0.25)));

console.log(`QA act1_weapon_enchants_v49: ${passed}/${passed + failed} PASS`);
if (failed > 0) process.exit(1);
