// class_advancement.js 단위 테스트 (MUSE) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_class_advancement_test.js
import adv, {
  ADVANCEMENT_LEVEL, AWAKENING_LEVEL, CLASS_ADVANCEMENTS,
  listClassIds, getClassAdvancement, getBranch, listBranches,
  validateAdvancement, advanceClass, validateAwakening, awakenClass,
  getAdvancementStatus, passiveFor, ultimateFor, statBonusesFor, applyStatBonuses,
  LEGACY_CLASS_ID_MAP, LEGACY_CLASS_SKILLS, RANGER_UNLOCK,
  normalizeClassId, isLegacyClassId, legacySkillIdsFor, migrateLegacyClassState,
  isClassUnlocked, listUnlockedClassIds, validateClassSelection, unlockRanger,
  computeMaxHp, recomputeMaxHp,
} from '../src/rpg/class_advancement.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const snap = (v) => JSON.stringify(v);

// --- 카탈로그 무결성 ---
check('levels 5/10', ADVANCEMENT_LEVEL === 5 && AWAKENING_LEVEL === 10);
check('4 classes', snap(listClassIds()) === snap(['warrior', 'mage', 'rogue', 'ranger']));
check('each 2 branches', CLASS_ADVANCEMENTS.every((c) => c.branches.length === 2));
check('branch ids unique', new Set(CLASS_ADVANCEMENTS.flatMap((c) => c.branches.map((b) => b.id))).size === 8);
check('passive ids unique', new Set([
  ...CLASS_ADVANCEMENTS.map((c) => c.passive.id),
  ...CLASS_ADVANCEMENTS.flatMap((c) => c.branches.map((b) => b.passive.id)),
  ...CLASS_ADVANCEMENTS.flatMap((c) => c.branches.map((b) => b.awakening.passive.id)),
]).size === 20);
check('ultimate ids unique', new Set(
  CLASS_ADVANCEMENTS.flatMap((c) => c.branches.map((b) => b.ultimate.id))).size === 8);
check('ultimate fields sane', CLASS_ADVANCEMENTS.every((c) => c.branches.every((b) =>
  b.ultimate.mana > 0 && b.ultimate.cooldown > 0 && b.ultimate.coef > 0 && b.ultimate.range > 0)));
check('bonuses non-negative finite', CLASS_ADVANCEMENTS.every((c) => c.branches.every((b) =>
  [b.statBonuses, b.awakening.statBonuses].every((s) =>
    ['hp', 'atk', 'def', 'speed', 'crit'].every((k) => Number.isFinite(s[k]) && s[k] >= 0)))));
check('catalog frozen', Object.isFrozen(CLASS_ADVANCEMENTS)
  && Object.isFrozen(CLASS_ADVANCEMENTS[0].branches[0].ultimate));
check('default export matches', adv.advanceClass === advanceClass && adv.awakenClass === awakenClass);
check('getClass unknown null', getClassAdvancement('paladin') === null
  && getClassAdvancement(null) === null && getClassAdvancement(5) === null);
check('getBranch mismatch null', getBranch('warrior', 'assassin') === null
  && getBranch('warrior', 'berserker').name === '광전사');
check('listBranches unknown empty', listBranches('nope').length === 0
  && listBranches('mage').length === 2);

// --- 레벨 경계: 전직 4/5 ---
const w4 = { classId: 'warrior', level: 4 };
check('lv4 cannot advance', validateAdvancement(w4, 'berserker').ok === false
  && validateAdvancement(w4, 'berserker').reason === 'level_too_low'
  && validateAdvancement(w4, 'berserker').requiredLevel === 5);
const w4r = advanceClass(w4, 'berserker');
check('lv4 advance rejected unchanged', w4r.ok === false && w4r.state === w4 && !('branchId' in w4));
const w5 = { classId: 'warrior', level: 5 };
const w5r = advanceClass(w5, 'berserker');
check('lv5 advance ok', w5r.ok === true && w5r.state.branchId === 'berserker'
  && w5r.state.awakened === false && w5r.passive.id === 'blood_frenzy');
check('advance does not mutate input', !('branchId' in w5) && w5r.state !== w5);
check('advance catch-up at lv12', advanceClass({ classId: 'mage', level: 12 }, 'pyromancer').ok === true);

// --- 전 직업 양분기 전직+각성 전수 ---
for (const cls of CLASS_ADVANCEMENTS) {
  for (const b of cls.branches) {
    const s5 = { classId: cls.id, level: 5 };
    const a = advanceClass(s5, b.id);
    check(`${cls.id}/${b.id} advance`, a.ok && a.state.branchId === b.id);
    const s10 = { ...a.state, level: 10 };
    const k = awakenClass(s10);
    check(`${cls.id}/${b.id} awaken`, k.ok && k.state.awakened === true
      && k.state.awakeningId === b.awakening.id && k.ultimate.id === b.ultimate.id
      && k.passive.id === b.awakening.passive.id);
    check(`${cls.id}/${b.id} ultimate gated`, ultimateFor(s10) === null
      && ultimateFor(k.state).id === b.ultimate.id);
  }
}

// --- 레벨 경계: 각성 9/10 ---
const rogue9 = { classId: 'rogue', level: 9, branchId: 'assassin' };
check('lv9 cannot awaken', awakenClass(rogue9).ok === false
  && awakenClass(rogue9).reason === 'level_too_low'
  && awakenClass(rogue9).requiredLevel === 10 && awakenClass(rogue9).state === rogue9);
check('lv10 awaken ok', awakenClass({ ...rogue9, level: 10 }).ok === true);
check('awaken without branch blocked',
  awakenClass({ classId: 'rogue', level: 10 }).reason === 'not_advanced');
check('validateAwakening mirrors', validateAwakening(rogue9).ok === false
  && validateAwakening({ ...rogue9, level: 10 }).ok === true);

// --- 중복 호출 / 분기 재선택 차단 ---
const advd = advanceClass({ classId: 'ranger', level: 7 }, 'sharpshooter').state;
check('duplicate advance same branch blocked',
  advanceClass(advd, 'sharpshooter').reason === 'already_advanced');
check('branch reselection blocked',
  advanceClass(advd, 'beastmaster').reason === 'already_advanced'
  && advanceClass(advd, 'beastmaster').state === advd
  && advd.branchId === 'sharpshooter');
const awakened = awakenClass({ ...advd, level: 10 }).state;
check('duplicate awaken blocked', awakenClass(awakened).reason === 'already_awakened'
  && awakenClass(awakened).state === awakened);
check('advance after awakening blocked',
  advanceClass(awakened, 'beastmaster').reason === 'already_advanced');

// --- 잘못된 직업/분기 ---
check('unknown class advance', advanceClass({ classId: 'paladin', level: 9 }, 'berserker').reason === 'unknown_class');
check('unknown branch', advanceClass(w5, 'paladin').reason === 'unknown_branch');
check('branch of other class', advanceClass(w5, 'pyromancer').reason === 'branch_class_mismatch');
check('branch non-string', advanceClass(w5, 5).reason === 'unknown_branch'
  && advanceClass(w5, null).reason === 'unknown_branch'
  && advanceClass(w5, undefined).reason === 'unknown_branch');
check('classId case sensitive', advanceClass({ classId: 'Warrior', level: 5 }, 'berserker').reason === 'unknown_class');

// --- 오염 입력: 예외 없이 거부 + 무변경 ---
const polluted = [
  null, undefined, 42, 'warrior', [], {},
  { classId: 'warrior' },
  { classId: 'warrior', level: NaN },
  { classId: 'warrior', level: Infinity },
  { classId: 'warrior', level: -Infinity },
  { classId: 'warrior', level: 0 },
  { classId: 'warrior', level: -3 },
  { classId: 'warrior', level: 4.5 },
  { classId: 'warrior', level: '5' },
  { classId: 'warrior', level: 5, branchId: 7 },
  { classId: 'warrior', level: 5, branchId: 'nope' },
  { classId: 'warrior', level: 5, branchId: 'assassin' },
  { classId: 'warrior', level: 3, branchId: 'berserker' },
  { classId: 'warrior', level: 10, awakened: true },
  { classId: 'warrior', level: 9, branchId: 'berserker', awakened: true },
  { classId: 'warrior', level: 10, branchId: 'berserker', awakened: 'yes' },
  { classId: 'warrior', level: 10, branchId: 'berserker', awakened: true, awakeningId: 'guardian_awakening' },
  { classId: 'warrior', level: 10, branchId: 'berserker', awakeningId: 'berserker_awakening' },
  JSON.parse('{"classId":"warrior","level":5,"__proto__":{"polluted":true}}'),
];
polluted.forEach((bad, i) => {
  const before = snap(bad);
  let r1; let r2; let st;
  try {
    r1 = advanceClass(bad, 'berserker');
    r2 = awakenClass(bad);
    st = getAdvancementStatus(bad);
  } catch (e) {
    check(`polluted[${i}] no throw`, false);
    return;
  }
  check(`polluted[${i}] rejected`, r1.ok === false && r2.ok === false
    && st.ok === false && st.stage === 'invalid');
  check(`polluted[${i}] unchanged`, snap(bad) === before && r1.state === bad && r2.state === bad);
  check(`polluted[${i}] getters null`, passiveFor(bad) === null
    && ultimateFor(bad) === null && statBonusesFor(bad) === null);
});
check('proto not polluted', ({}).polluted === undefined);

// --- 입력 불변: 동결 입력 + 소수 은화 보존 ---
const frozen = Object.freeze({ classId: 'mage', level: 10, silver: 287.20896, name: '테스트' });
const fr = advanceClass(frozen, 'frostweaver');
check('frozen input advance ok', fr.ok === true && frozen.branchId === undefined);
check('fractional silver preserved exactly', fr.state.silver === 287.20896);
const fr2 = awakenClass(Object.freeze(fr.state));
check('frozen advanced awaken ok + silver preserved',
  fr2.ok === true && fr2.state.silver === 287.20896 && fr2.state.name === '테스트');
const extra = { classId: 'warrior', level: 5, inventory: ['검'], silver: 0.1 };
const extraR = advanceClass(extra, 'guardian');
check('extra fields preserved by reference/value',
  extraR.state.inventory === extra.inventory && extraR.state.silver === 0.1);

// --- 상태 요약 ---
const stBase = getAdvancementStatus({ classId: 'warrior', level: 3 });
check('status base', stBase.ok && stBase.stage === 'base' && stBase.canAdvance === false
  && stBase.levelsToAdvancement === 2 && stBase.availableBranches.length === 0
  && stBase.passive.id === 'warrior_resolve' && stBase.ultimate === null);
const stReady = getAdvancementStatus({ classId: 'warrior', level: 5 });
check('status ready', stReady.canAdvance === true
  && snap(stReady.availableBranches) === snap(['berserker', 'guardian']));
const stAdv = getAdvancementStatus({ classId: 'warrior', level: 10, branchId: 'guardian' });
check('status advanced canAwaken', stAdv.stage === 'advanced' && stAdv.canAwaken === true
  && stAdv.passive.id === 'aegis_stance' && stAdv.levelsToAwakening === 0);
const stAwk = getAdvancementStatus(awakened);
check('status awakened', stAwk.stage === 'awakened' && stAwk.canAdvance === false
  && stAwk.canAwaken === false && stAwk.ultimate.id === 'starfall_arrow');

// --- 패시브 단계 전이 ---
check('passive base->branch->awakened',
  passiveFor({ classId: 'rogue', level: 1 }).id === 'shadow_step_passive'
  && passiveFor({ classId: 'rogue', level: 5, branchId: 'trickster' }).id === 'venom_trick'
  && passiveFor({ classId: 'rogue', level: 10, branchId: 'trickster', awakened: true }).id === 'mirror_legion');

// --- 스탯 보너스 ---
check('bonus base zero', snap(statBonusesFor({ classId: 'warrior', level: 5 }))
  === snap({ hp: 0, atk: 0, def: 0, speed: 0, crit: 0 }));
const bAdv = statBonusesFor({ classId: 'warrior', level: 5, branchId: 'berserker' });
check('bonus advanced', bAdv.hp === 40 && bAdv.atk === 6 && bAdv.crit === 0.03);
const bAwk = statBonusesFor({ classId: 'warrior', level: 10, branchId: 'berserker', awakened: true });
check('bonus awakened cumulative', bAwk.hp === 120 && bAwk.atk === 16 && bAwk.def === 2
  && Math.abs(bAwk.crit - 0.08) < 1e-9);
const baseStats = Object.freeze({ hp: 180, atk: 16, def: 14, speed: 8, crit: 0.05, mp: 60 });
const applied = applyStatBonuses(baseStats,
  { classId: 'warrior', level: 10, branchId: 'berserker', awakened: true });
check('apply bonuses', applied.ok && applied.stats.hp === 300 && applied.stats.atk === 32
  && applied.stats.mp === 60 && baseStats.hp === 180 && applied.stats !== baseStats);
check('apply invalid stats rejected',
  applyStatBonuses({ hp: NaN }, w5).reason === 'invalid_stats'
  && applyStatBonuses({ hp: -1 }, w5).reason === 'invalid_stats'
  && applyStatBonuses({ hp: Infinity }, w5).reason === 'invalid_stats'
  && applyStatBonuses({ hp: '180' }, w5).reason === 'invalid_stats'
  && applyStatBonuses(null, w5).reason === 'invalid_stats');
check('apply invalid state rejected',
  applyStatBonuses({ hp: 100 }, { classId: 'nope', level: 5 }).reason === 'unknown_class');

// --- 결정론: 같은 입력 -> 같은 출력, 카탈로그 오염 시도 무효 ---
const det1 = advanceClass({ classId: 'mage', level: 6 }, 'pyromancer');
const det2 = advanceClass({ classId: 'mage', level: 6 }, 'pyromancer');
check('deterministic advance', snap(det1.state) === snap(det2.state));
try { CLASS_ADVANCEMENTS[0].branches[0].statBonuses.hp = 99999; } catch (e) { /* frozen */ }
check('catalog mutation has no effect',
  statBonusesFor({ classId: 'warrior', level: 5, branchId: 'berserker' }).hp === 40);

// --- 닷 보완: 레거시 직업 ID 매핑 + 기존 직업·스킬 보존 ---
check('legacy map exact', snap(LEGACY_CLASS_ID_MAP) === snap({
  ash_knight: 'warrior', flame_mage: 'mage', shadow_assassin: 'rogue',
}) && Object.isFrozen(LEGACY_CLASS_ID_MAP));
check('normalize legacy+canonical+unknown',
  normalizeClassId('ash_knight') === 'warrior'
  && normalizeClassId('flame_mage') === 'mage'
  && normalizeClassId('shadow_assassin') === 'rogue'
  && normalizeClassId('ranger') === 'ranger'
  && normalizeClassId('paladin') === null && normalizeClassId(null) === null
  && normalizeClassId('Ash_Knight') === null);
check('isLegacyClassId', isLegacyClassId('ash_knight') && !isLegacyClassId('warrior')
  && !isLegacyClassId('ranger') && !isLegacyClassId(5));
check('legacy skills preserved catalog',
  snap(legacySkillIdsFor('ash_knight')) === snap(LEGACY_CLASS_SKILLS.ash_knight)
  && snap(legacySkillIdsFor('mage')) === snap(LEGACY_CLASS_SKILLS.flame_mage)
  && legacySkillIdsFor('shadow_assassin').includes('shadow_execute')
  && legacySkillIdsFor('ranger').length === 0 && legacySkillIdsFor('nope').length === 0);
const legacySkillsCopy = legacySkillIdsFor('ash_knight');
legacySkillsCopy.push('hacked');
check('legacy skills copy not catalog', !legacySkillIdsFor('ash_knight').includes('hacked'));
check('getClass via legacy id', getClassAdvancement('ash_knight').id === 'warrior'
  && listBranches('flame_mage').length === 2
  && getBranch('shadow_assassin', 'assassin').id === 'assassin');

// 기존 저장 그대로 전직이 열려야 한다 (마이그레이션 선행 없이).
for (const [legacyId, canonical, branchId] of [
  ['ash_knight', 'warrior', 'guardian'],
  ['flame_mage', 'mage', 'pyromancer'],
  ['shadow_assassin', 'rogue', 'trickster'],
]) {
  const save = {
    classId: legacyId, level: 5, silver: 287.20896,
    skills: legacySkillIdsFor(legacyId), cooldowns: { [legacySkillIdsFor(legacyId)[0]]: 3 },
  };
  const st = getAdvancementStatus(save);
  check(`${legacyId} status opens`, st.ok && st.classId === canonical
    && st.legacyClassId === legacyId && st.canAdvance === true
    && st.availableBranches.length === 2);
  const r = advanceClass(save, branchId);
  check(`${legacyId} advance direct`, r.ok && r.state.classId === canonical
    && r.state.legacyClassId === legacyId && r.state.branchId === branchId);
  check(`${legacyId} skills/silver preserved`, r.state.skills === save.skills
    && snap(r.state.skills) === snap(legacySkillIdsFor(legacyId))
    && r.state.cooldowns === save.cooldowns && r.state.silver === 287.20896
    && save.classId === legacyId && !('branchId' in save));
  const awk = awakenClass({ ...r.state, level: 10 });
  check(`${legacyId} awaken after advance`, awk.ok && awk.state.classId === canonical
    && awk.state.legacyClassId === legacyId && awk.ultimate !== null);
}
// 레거시 ID인 채로 이미 전직/각성 상태인 저장도 조회·보너스 정상.
check('legacy advanced state readable',
  passiveFor({ classId: 'ash_knight', level: 5, branchId: 'berserker' }).id === 'blood_frenzy'
  && statBonusesFor({ classId: 'flame_mage', level: 10, branchId: 'pyromancer', awakened: true }).hp === 40
  && ultimateFor({ classId: 'shadow_assassin', level: 10, branchId: 'assassin', awakened: true }).id === 'thousand_cuts');
check('legacy branch mismatch still blocked',
  advanceClass({ classId: 'ash_knight', level: 5 }, 'pyromancer').reason === 'branch_class_mismatch');

// 마이그레이션 함수: 멱등 + 무변경 + 거부.
const migIn = Object.freeze({
  classId: 'flame_mage', level: 7, skills: ['mage_firebolt'], silver: 0.1,
});
const mig = migrateLegacyClassState(migIn);
check('migrate legacy', mig.ok && mig.migrated === true
  && mig.fromClassId === 'flame_mage' && mig.toClassId === 'mage'
  && mig.state.classId === 'mage' && mig.state.legacyClassId === 'flame_mage'
  && mig.state.skills === migIn.skills && mig.state.silver === 0.1
  && migIn.classId === 'flame_mage');
const mig2 = migrateLegacyClassState(mig.state);
check('migrate idempotent', mig2.ok && mig2.migrated === false && mig2.state === mig.state);
check('migrate canonical passthrough',
  migrateLegacyClassState(w5).migrated === false && migrateLegacyClassState(w5).state === w5);
const migBad = { classId: 'paladin', level: 5 };
check('migrate unknown rejected unchanged',
  migrateLegacyClassState(migBad).ok === false
  && migrateLegacyClassState(migBad).reason === 'unknown_class'
  && migrateLegacyClassState(migBad).state === migBad
  && migrateLegacyClassState(null).ok === false);

// --- 닷 보완: ranger(궁수) 해금 경로 ---
check('ranger unlock spec', RANGER_UNLOCK.classId === 'ranger'
  && RANGER_UNLOCK.flag === 'rangerUnlocked' && RANGER_UNLOCK.defaultUnlocked === false
  && Object.isFrozen(RANGER_UNLOCK));
const oldSave = { classId: 'ash_knight', level: 12, silver: 100 };
check('ranger locked in legacy save (no flag)',
  isClassUnlocked(oldSave, 'ranger') === false
  && isClassUnlocked({}, 'ranger') === false
  && isClassUnlocked(null, 'ranger') === false
  && isClassUnlocked({ rangerUnlocked: false }, 'ranger') === false
  && isClassUnlocked({ rangerUnlocked: 'yes' }, 'ranger') === false
  && isClassUnlocked({ unlockedClasses: ['warrior'] }, 'ranger') === false);
check('legacy/canonical classes always unlocked',
  isClassUnlocked(oldSave, 'ash_knight') && isClassUnlocked(oldSave, 'warrior')
  && isClassUnlocked(null, 'mage') && isClassUnlocked(null, 'rogue')
  && !isClassUnlocked(oldSave, 'paladin'));
check('unlocked list legacy save', snap(listUnlockedClassIds(oldSave))
  === snap(['warrior', 'mage', 'rogue']));
check('validate selection locked ranger',
  validateClassSelection(oldSave, 'ranger').ok === false
  && validateClassSelection(oldSave, 'ranger').reason === 'class_locked'
  && validateClassSelection(oldSave, 'ash_knight').classId === 'warrior'
  && validateClassSelection(oldSave, 'paladin').reason === 'unknown_class');
const unlocked = unlockRanger(Object.freeze({ ...oldSave }));
check('unlockRanger sets flag', unlocked.ok && unlocked.unlocked === true
  && unlocked.state.rangerUnlocked === true
  && unlocked.state.unlockedClasses.includes('ranger')
  && unlocked.state.classId === 'ash_knight' && unlocked.state.silver === 100
  && !('rangerUnlocked' in oldSave));
check('ranger unlocked after flag',
  isClassUnlocked(unlocked.state, 'ranger') === true
  && validateClassSelection(unlocked.state, 'ranger').ok === true
  && snap(listUnlockedClassIds(unlocked.state)) === snap(['warrior', 'mage', 'rogue', 'ranger']));
const unlocked2 = unlockRanger(unlocked.state);
check('unlockRanger idempotent', unlocked2.ok && unlocked2.alreadyUnlocked === true
  && unlocked2.state === unlocked.state
  && unlocked.state.unlockedClasses.filter((c) => c === 'ranger').length === 1);
check('unlock via unlockedClasses only',
  isClassUnlocked({ unlockedClasses: ['ranger'] }, 'ranger') === true);
check('unlockRanger invalid rejected', unlockRanger(null).ok === false
  && unlockRanger([]).ok === false);
// 이미 ranger 인 캐릭터는 소급 잠금 없이 전직 가능(기존 API 하위호환).
check('existing ranger not retro-locked',
  advanceClass({ classId: 'ranger', level: 5 }, 'beastmaster').ok === true);

// --- 닷 보완: hp 보너스 maxHp 1회 반영 (장비 교체·재로드 중복 방지) ---
const hpState = { classId: 'ash_knight', level: 10, branchId: 'berserker', awakened: true };
// base 180 + 전직/각성 hp 120 + 장비 30 = 330, 몇 번 계산해도 동일.
const hp1 = computeMaxHp(180, hpState, 30);
check('computeMaxHp once', hp1.ok && hp1.maxHp === 330 && hp1.baseMaxHp === 180
  && hp1.advancementHpBonus === 120 && hp1.equipmentHpBonus === 30);
let hpStable = true;
for (let i = 0; i < 5; i += 1) hpStable = hpStable && computeMaxHp(180, hpState, 30).maxHp === 330;
check('computeMaxHp repeat stable', hpStable);
check('computeMaxHp no equip / base class',
  computeMaxHp(180, hpState).maxHp === 300
  && computeMaxHp(180, { classId: 'warrior', level: 5 }, 30).maxHp === 210);
// 장비 교체 시뮬레이션: 항상 base 에서 재계산하므로 교체 이력이 누적되지 않는다.
const equipSeq = [30, 0, 50, 30, 0].map((eq) => computeMaxHp(180, hpState, eq).maxHp);
check('equipment swap no accumulation', snap(equipSeq) === snap([330, 300, 350, 330, 300]));
// 재로드 시뮬레이션: 저장에 이미 반영된 maxHp 가 있어도 읽지 않고 base 로 재계산.
let saveHp = {
  ...hpState, baseMaxHp: 180, equipmentHpBonus: 30, maxHp: 330,
  skills: legacySkillIdsFor('ash_knight'),
};
for (let reload = 0; reload < 3; reload += 1) {
  const restored = JSON.parse(JSON.stringify(saveHp));
  const rec = recomputeMaxHp(restored);
  check(`reload[${reload}] maxHp not doubled`, rec.ok && rec.maxHp === 330);
  saveHp = { ...restored, maxHp: rec.maxHp };
}
// 오염/과거 저장 방어: maxHp 만 있고 baseMaxHp 가 없으면 대체 계산하지 않는다.
check('recompute without base rejected (no maxHp fallback)',
  recomputeMaxHp({ ...hpState, maxHp: 330 }).ok === false
  && recomputeMaxHp({ ...hpState, maxHp: 330 }).reason === 'invalid_stats');
check('recompute equipment object form',
  recomputeMaxHp({ ...hpState, baseMaxHp: 180, equipment: { hpBonus: 20 }, maxHp: 9999 }).maxHp === 320);
check('computeMaxHp invalid rejected',
  computeMaxHp(NaN, hpState).ok === false
  && computeMaxHp(Infinity, hpState).ok === false
  && computeMaxHp(0, hpState).ok === false
  && computeMaxHp(-180, hpState).ok === false
  && computeMaxHp('180', hpState).ok === false
  && computeMaxHp(180, hpState, NaN).ok === false
  && computeMaxHp(180, { classId: 'paladin', level: 10 }).reason === 'unknown_class'
  && recomputeMaxHp(null).ok === false);
// applyStatBonuses 도 base 에서 매번 계산하면 장비 교체/재로드에 안정적.
let applyStable = true;
for (const eqHp of [30, 0, 50, 30]) {
  const r = applyStatBonuses({ hp: 180 + eqHp, atk: 16, def: 14, speed: 8, crit: 0.05 }, hpState);
  applyStable = applyStable && r.ok && r.stats.hp === 300 + eqHp;
}
check('applyStatBonuses from base stable across swaps', applyStable);
check('default export new helpers', adv.LEGACY_CLASS_ID_MAP === LEGACY_CLASS_ID_MAP
  && adv.migrateLegacyClassState === migrateLegacyClassState
  && adv.computeMaxHp === computeMaxHp && adv.unlockRanger === unlockRanger);


console.log(`rpg_class_advancement: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
