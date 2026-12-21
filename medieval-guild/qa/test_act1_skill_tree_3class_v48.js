// FFF5 QA: act1_skill_tree_3class_v48 (로컬 node 실행, 모듈 QA 전용)
import {
  SKILLS, SKILL_CLASSES, MAX_RANK, validateSkill, validateCatalog, getSkill, listSkills,
  prerequisiteOf, effectiveStats, planLearn, planCast, planRespec,
} from '../src/rpg/act1_skill_tree_3class_v48.js';

let pass = 0; let failCount = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { failCount += 1; console.error('FAIL:', name); }
}
const clone = (v) => JSON.parse(JSON.stringify(v));

// 카탈로그 기본
check('catalog ok', validateCatalog().ok === true);
check('15 skills', SKILLS.length === 15);
for (const c of SKILL_CLASSES) {
  check(`5 per ${c}`, listSkills(c).skills.length === 5);
  check(`tiers ${c}`, listSkills(c).skills.map((s) => s.tier).join() === '1,2,3,4,5');
  check(`unlock ${c}`, listSkills(c).skills.map((s) => s.unlockLevel).join() === '1,4,7,10,13');
}
check('archer rejected', listSkills('archer').ok === false);
check('rogue rejected in 3class tree', listSkills('rogue').ok === false);
check('paladin rejected', listSkills('paladin').ok === false);
check('unknown skill', getSkill('constructor').ok === false && getSkill('__proto__').ok === false);
check('prereq tier1 null', prerequisiteOf('warrior_heavy_strike') === null);
check('prereq chain', prerequisiteOf('mage_meteor') === 'mage_arcane_shield');

// 변조/구조 반례
const tampered = clone(SKILLS[0]); tampered.coefficient = 9;
check('tampered coefficient', validateSkill(tampered).ok === false);
const tamperedMana = clone(SKILLS[0]); tamperedMana.manaCost = 0;
check('tampered mana', validateSkill(tamperedMana).ok === false);
const engName = clone(SKILLS[0]); engName.nameKo = 'Heavy Strike';
check('english name', validateSkill(engName).ok === false);
const numName = clone(SKILLS[0]); numName.nameKo = 123;
check('numeric name', validateSkill(numName).ok === false);
const huge = clone(SKILLS[0]); huge.cooldownSec = 1e250;
check('huge cooldown', validateSkill(huge).ok === false);
const dup = clone(SKILLS); dup[14] = clone(SKILLS[0]);
check('duplicate catalog', validateCatalog(dup).ok === false);
check('short catalog', validateCatalog(clone(SKILLS).slice(0, 14)).ok === false);
const sparse = clone(SKILLS); delete sparse[3];
check('sparse catalog', validateCatalog(sparse).ok === false);

// 던지는 getter 미실행 (열거/비열거)
let getterCalls = 0;
const evil = clone(SKILLS[0]);
Object.defineProperty(evil, 'manaCost', { enumerable: true, get() { getterCalls += 1; throw new Error('x'); } });
check('throwing getter rejected', validateSkill(evil).ok === false && getterCalls === 0);
const evil2 = { classId: 'warrior', level: 13, skillPoints: 9 };
Object.defineProperty(evil2, 'skillId', { enumerable: false, get() { getterCalls += 1; throw new Error('x'); } });
check('non-enumerable getter rejected', planLearn(evil2).ok === false && getterCalls === 0);

// 강화 실효 수치: 전 스킬 전 랭크 상한/하한 + 단조
for (const s of SKILLS) {
  let prev = null; let mono = true;
  for (let r = 1; r <= MAX_RANK; r += 1) {
    const st = effectiveStats(s.id, r);
    if (!st.ok || st.cooldownSec < 1 || st.manaCost > 60 || st.coefficient > 4) mono = false;
    if (prev && (st.coefficient < prev.coefficient || st.cooldownSec > prev.cooldownSec)) mono = false;
    prev = st;
  }
  check(`enhance monotonic ${s.id}`, mono);
}
check('rank 0 rejected', effectiveStats('mage_meteor', 0).ok === false);
check('rank 6 rejected', effectiveStats('mage_meteor', 6).ok === false);
check('meteor max stats', (() => { const s = effectiveStats('mage_meteor', 5); return s.ok && s.coefficient === 3.96 && s.manaCost === 44 && s.cooldownSec === 16; })());

// 습득 계획
check('learn tier1', (() => {
  const r = planLearn({ classId: 'warrior', level: 1, skillPoints: 3, learned: {}, skillId: 'warrior_heavy_strike' });
  return r.ok && r.cost === 1 && r.toRank === 1 && r.skillPointsAfter === 2;
})());
check('learn level gate', planLearn({ classId: 'warrior', level: 3, skillPoints: 9, learned: { warrior_heavy_strike: 1 }, skillId: 'warrior_whirlwind' }).reason === 'learn-level-gate');
check('learn prerequisite skip', planLearn({ classId: 'mage', level: 13, skillPoints: 99, learned: {}, skillId: 'mage_meteor' }).reason === 'learn-prerequisite');
check('learn other class', planLearn({ classId: 'warrior', level: 13, skillPoints: 99, learned: {}, skillId: 'mage_meteor' }).reason === 'learn-other-class');
check('learn points insufficient', planLearn({ classId: 'ranger', level: 13, skillPoints: 2, learned: { ranger_quick_shot: 1, ranger_piercing_arrow: 1, ranger_trap_shot: 1, ranger_rain_of_arrows: 1 }, skillId: 'ranger_sniper_shot' }).reason === 'learn-points-insufficient');
check('learn max rank', planLearn({ classId: 'warrior', level: 13, skillPoints: 9, learned: { warrior_heavy_strike: 5 }, skillId: 'warrior_heavy_strike' }).reason === 'learn-max-rank');
check('learn enhance cost 1', (() => {
  const r = planLearn({ classId: 'warrior', level: 5, skillPoints: 3, learned: { warrior_heavy_strike: 1 }, skillId: 'warrior_heavy_strike' });
  return r.ok && r.cost === 1 && r.toRank === 2 && r.stats.coefficient === 1.52;
})());
check('learned forged closure', planLearn({ classId: 'mage', level: 13, skillPoints: 9, learned: { mage_meteor: 1 }, skillId: 'mage_fireball' }).ok === false);
check('learned other class forged', planLearn({ classId: 'warrior', level: 13, skillPoints: 9, learned: { mage_fireball: 1 }, skillId: 'warrior_heavy_strike' }).ok === false);
check('learn huge points', planLearn({ classId: 'warrior', level: 13, skillPoints: 1e250, learned: {}, skillId: 'warrior_heavy_strike' }).ok === false);

// 전 구간 습득 시뮬레이션 (직업별 tier1~5)
for (const c of SKILL_CLASSES) {
  let learned = {}; let points = 30; let okAll = true;
  for (const s of listSkills(c).skills) {
    const r = planLearn({ classId: c, level: 13, skillPoints: points, learned, skillId: s.id });
    if (!r.ok) { okAll = false; break; }
    learned = r.nextLearned; points = r.skillPointsAfter;
  }
  check(`full tree learn ${c}`, okAll && Object.keys(learned).length === 5 && points === 30 - 9);
}

// 시전 계획
check('cast ok', (() => {
  const r = planCast({ skillId: 'mage_fireball', rank: 1, mana: 50, cooldownRemainingSec: 0, attack: 100 });
  return r.ok && r.damage === 150 && r.manaAfter === 40 && r.cooldownSec === 4 && r.status === 'burn';
})());
check('cast mana insufficient', planCast({ skillId: 'mage_meteor', rank: 5, mana: 43, cooldownRemainingSec: 0, attack: 100 }).reason === 'cast-mana-insufficient');
check('cast on cooldown', planCast({ skillId: 'ranger_quick_shot', rank: 1, mana: 50, cooldownRemainingSec: 1.5, attack: 100 }).reason === 'cast-on-cooldown');
check('cast buff zero coeff rank1', (() => {
  const r = planCast({ skillId: 'mage_arcane_shield', rank: 1, mana: 50, cooldownRemainingSec: 0, attack: 100 });
  return r.ok && r.damage === 0 && r.type === 'buff';
})());
check('cast huge attack', planCast({ skillId: 'mage_meteor', rank: 1, mana: 99, cooldownRemainingSec: 0, attack: Number.MAX_VALUE }).ok === false);
check('cast negative mana', planCast({ skillId: 'mage_meteor', rank: 1, mana: -1, cooldownRemainingSec: 0, attack: 10 }).ok === false);

// 리스펙 멱등
check('respec refund', (() => {
  const r = planRespec({ classId: 'warrior', eventId: 'evt_0001', learned: { warrior_heavy_strike: 3, warrior_whirlwind: 1 }, receipts: [] });
  return r.ok && !r.duplicate && r.refundPoints === 1 + 2 + 1 && Object.keys(r.nextLearned).length === 0;
})());
check('respec duplicate zero', (() => {
  const r = planRespec({ classId: 'warrior', eventId: 'evt_0001', learned: { warrior_heavy_strike: 3 }, receipts: ['skill_respec:evt_0001'] });
  return r.ok && r.duplicate && r.refundPoints === 0;
})());
check('respec receipt injection', planRespec({ classId: 'warrior', eventId: 'evt_0002', receiptId: 'skill_respec:evt_0002', learned: {}, receipts: [] }).ok === false);
check('respec ledger full', planRespec({
  classId: 'warrior', eventId: 'evt_0003', learned: { warrior_heavy_strike: 1 },
  receipts: Array.from({ length: 1000 }, (_, i) => `other:${i}`),
}).reason === 'save-capacity');

console.log(`FFF5 QA: ${pass} pass, ${failCount} fail`);
if (failCount > 0) process.exit(1);
