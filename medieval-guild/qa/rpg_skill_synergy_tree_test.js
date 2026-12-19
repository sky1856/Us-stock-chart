// medieval-guild/qa/rpg_skill_synergy_tree_test.js
// 모듈 T skill_synergy_tree 테스트. 실행: node medieval-guild/qa/rpg_skill_synergy_tree_test.js
// 종료 코드 0 = 전부 통과. 수치는 테스트 가설 검증용이다.

import {
  SKILLS, SKILL_BY_ID, BRANCHES, CLASS_IDS, MAX_RANK, MAX_SYNERGY_PCT,
  getSkill, listSkills, createState, validateState, exportState, importState,
  summary, directRank, grantSkillPoints, gainLevels, addSilver,
  investPoint, respec, synergyBonus, effectiveSkillStats, passiveBonuses,
  rollSkillProc, drawRng, createRng, silverToCents, centsToSilver, respecCostCents,
} from '../src/rpg/skill_synergy_tree.js';

let checks = 0;
let failures = 0;
function check(name, cond) {
  checks += 1;
  if (!cond) { failures += 1; console.error(`FAIL: ${name}`); }
}
const approx = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const deepEqual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function fresh(opts = {}) {
  const r = createState({ classId: 'fire_mage', level: 20, skillPoints: 60, silver: 100.10, ...opts });
  if (!r.ok) throw new Error(`createState failed: ${r.reason}`);
  return r.state;
}
let opSeq = 0;
const op = () => `op-${(opSeq += 1)}`;
function invest(state, skillId, points = 1) {
  const r = investPoint(state, { opId: op(), skillId, points });
  if (!r.ok) throw new Error(`invest ${skillId} failed: ${r.reason}`);
  return r.state;
}

// --- 데이터 규격: 4직업 × 3갈래 × 4티어 ------------------------------------
check('직업 4종', deepEqual(CLASS_IDS, ['warrior', 'fire_mage', 'shadow_assassin', 'archer']));
check('갈래 12개', BRANCHES.length === 12);
check('스킬 48종', SKILLS.length === 48);
check('스킬 ID 중복 없음', new Set(SKILLS.map((s) => s.id)).size === 48);
for (const classId of CLASS_IDS) {
  check(`${classId} 갈래 3개`, BRANCHES.filter((b) => b.classId === classId).length === 3);
  check(`${classId} 스킬 12종`, listSkills(classId).length === 12);
  for (const b of BRANCHES.filter((x) => x.classId === classId)) {
    const branchSkills = listSkills(classId, b.branchId);
    check(`${classId}/${b.branchId} 티어 1..4`, branchSkills.length === 4
      && deepEqual(branchSkills.map((s) => s.tier), [1, 2, 3, 4]));
  }
}
for (const s of SKILLS) {
  check(`${s.id}: 최대 랭크`, s.maxRank === MAX_RANK);
  check(`${s.id}: 이름 존재`, typeof s.nameKo === 'string' && s.nameKo.length > 0);
  check(`${s.id}: 시너지 출처 실존·자기 제외·같은 직업`, s.synergies.length >= 1
    && s.synergies.every((syn) => getSkill(syn.fromSkillId)
      && syn.fromSkillId !== s.id
      && getSkill(syn.fromSkillId).classId === s.classId
      && syn.perRankPct > 0));
  check(`${s.id}: 선행 조건 규격`, s.tier === 1 ? s.prerequisites.length === 0
    : s.prerequisites.length === 1
      && getSkill(s.prerequisites[0].skillId).branchId === s.branchId
      && getSkill(s.prerequisites[0].skillId).tier === s.tier - 1);
  check(`${s.id}: 종류 규격`, s.tier === 2 ? s.kind === 'passive' && s.passive !== null
    : s.kind === 'active' && s.passive === null && s.baseDamage > 0 && s.baseManaCost > 0);
  if (s.tier === 1) check(`${s.id}: Q 투사체 연결`, typeof s.projectileSkillId === 'string');
}
check('getSkill 미지/비문자열 null', getSkill('nope') === null && getSkill(42) === null
  && getSkill('__proto__') === null);
check('데이터 동결', Object.isFrozen(SKILLS) && Object.isFrozen(SKILLS[0])
  && Object.isFrozen(SKILL_BY_ID) && Object.isFrozen(SKILLS[0].synergies));

// --- 생성·검증 ---------------------------------------------------------------
check('미지 직업 거부', createState({ classId: 'nope' }).ok === false);
check('레벨 범위 거부', createState({ classId: 'archer', level: 0 }).ok === false
  && createState({ classId: 'archer', level: 100 }).ok === false
  && createState({ classId: 'archer', level: 1.5 }).ok === false);
check('기본 포인트 = 레벨-1', summary(createState({ classId: 'archer', level: 11 }).state)
  .grantedPoints === 10);
check('음수/과다 포인트 거부', createState({ classId: 'archer', skillPoints: -1 }).ok === false
  && createState({ classId: 'archer', skillPoints: 201 }).ok === false);
check('소수 은화 보존 생성', summary(fresh()).silverCents === 10010
  && summary(fresh()).silver === 100.10 && fresh().silver === 100.10);
// 닷 반례: 287.2089609 잔액은 invalid_silver가 아니고 그대로 보존된다.
check('닷 반례 잔액 생성 보존', (() => {
  const r = createState({ classId: 'archer', level: 20, skillPoints: 10, silver: 287.2089609 });
  return r.ok && r.state.silver === 287.2089609 && summary(r.state).silver === 287.2089609
    && summary(r.state).silverCents === 28720.89609;
})());
check('셋째 자리 이하 은화도 보존(센트 환산만 null)',
  createState({ classId: 'archer', silver: 1.001 }).state.silver === 1.001
  && silverToCents(287.2089609) === null
  && silverToCents(1.001) === null && silverToCents(-1) === null && silverToCents(NaN) === null);
check('음수/NaN 은화 거부', createState({ classId: 'archer', silver: -0.01 }).ok === false
  && createState({ classId: 'archer', silver: NaN }).ok === false
  && createState({ classId: 'archer', silver: Infinity }).ok === false);
check('은화 변환 왕복', silverToCents(0.01) === 1 && silverToCents(25.50) === 2550
  && centsToSilver(2550) === 25.5);
check('은화 오버플로 거부', silverToCents(1e20) === null
  && createState({ classId: 'archer', silver: 1e20 }).ok === false);

// --- 투자 원장·선행 조건 ------------------------------------------------------
let st = fresh();
const stSnapshot = JSON.stringify(st);
st = invest(st, 'fire_mage_flame_t1', 5);
check('투자 랭크 기록', directRank(st, 'fire_mage_flame_t1') === 5);
check('미사용 포인트 차감', summary(st).spentPoints === 5 && summary(st).unspentPoints === 55);
check('입력 상태 불변', JSON.stringify(fresh()) === stSnapshot
  && directRank(JSON.parse(stSnapshot), 'fire_mage_flame_t1') === 0);
check('선행 없이 t2 거부·무변경', (() => {
  const s0 = fresh();
  const r = investPoint(s0, { opId: op(), skillId: 'fire_mage_flame_t2' });
  return !r.ok && r.reason === 'missing_prerequisite' && r.state === s0;
})());
check('레벨 부족 거부', (() => {
  const s0 = fresh({ level: 5, skillPoints: 10 });
  const s1 = invest(s0, 'fire_mage_flame_t1', 1);
  const r = investPoint(s1, { opId: op(), skillId: 'fire_mage_flame_t2' });
  return !r.ok && r.reason === 'level_too_low' && r.requiredLevel === 6 && r.state === s1;
})());
check('타 직업 스킬 거부', investPoint(st, { opId: op(), skillId: 'warrior_blade_t1' }).reason
  === 'wrong_class');
check('미지 스킬 거부', investPoint(st, { opId: op(), skillId: 'nope' }).reason === 'unknown_skill');
check('최대 랭크 초과 거부(부분 적용 없음)', (() => {
  const r = investPoint(st, { opId: op(), skillId: 'fire_mage_flame_t1', points: 16 });
  return !r.ok && r.reason === 'max_rank' && directRank(r.state, 'fire_mage_flame_t1') === 5;
})());
check('포인트 부족 거부', (() => {
  const s0 = fresh({ skillPoints: 2 });
  const r = investPoint(s0, { opId: op(), skillId: 'fire_mage_flame_t1', points: 3 });
  return !r.ok && r.reason === 'not_enough_points' && r.state === s0;
})());
check('잘못된 포인트 수 거부', [0, -1, 1.5, NaN].every((points) => !investPoint(st,
  { opId: op(), skillId: 'fire_mage_flame_t1', points }).ok));

// --- 시너지: 직접 투자만 기준 --------------------------------------------------
// flame t3 시너지 = t1 직접랭크×4% + t2 직접랭크×2%
let syn = fresh();
syn = invest(syn, 'fire_mage_flame_t1', 10);
syn = invest(syn, 'fire_mage_flame_t2', 5);
syn = invest(syn, 'fire_mage_flame_t3', 1);
const synBonus = synergyBonus(syn, 'fire_mage_flame_t3');
check('시너지 직접 투자 계산', synBonus.synergyPct === 10 * 4 + 5 * 2);
check('시너지 출처 내역', synBonus.sources.length === 2
  && synBonus.sources[0].directRank === 10 && synBonus.sources[0].pct === 40);
// 장비·부적 올스킬은 유효 레벨만 올리고 시너지 %는 바꾸지 못한다.
const noGear = effectiveSkillStats(syn, 'fire_mage_flame_t3', { baseDamage: 100, baseManaCost: 20 });
const withGear = effectiveSkillStats(syn, 'fire_mage_flame_t3',
  { baseDamage: 100, baseManaCost: 20, gearAllSkills: 7, charmAllSkills: 3 });
check('장비 올스킬 유효 랭크만 상승', withGear.effectiveRank === noGear.effectiveRank + 10
  && withGear.directRank === 1);
check('장비 올스킬 시너지 재투입 금지', withGear.synergyPct === noGear.synergyPct
  && withGear.appliedSynergyPct === 50);
check('피해 공식 = 기준×레벨배율×(1+시너지)', approx(noGear.damage, 100 * 1 * 1.5)
  && approx(withGear.damage, 100 * (1 + 0.10 * 10) * 1.5));
check('마나 공식 = 기준×레벨배율', approx(noGear.manaCost, 20)
  && approx(withGear.manaCost, 20 * (1 + 0.04 * 10)));
// 시너지로 올라간 피해가 다른 스킬 시너지로 되돌아가지 않는다:
// t1 시너지는 t3 직접 랭크(1)×2% 뿐, t3의 시너지 상승분(50%)과 무관하다.
check('타 시너지 상승분 재투입 금지', synergyBonus(syn, 'fire_mage_flame_t1').synergyPct === 2);
// 장비 올스킬은 0포인트 스킬을 해금하지 못한다.
const locked = effectiveSkillStats(syn, 'fire_mage_inferno_t1',
  { baseDamage: 77, baseManaCost: 9, gearAllSkills: 10, charmAllSkills: 5 });
check('0포인트+장비 = 기준값 그대로', locked.usable === false && locked.effectiveRank === 0
  && locked.damage === 77 && locked.manaCost === 9 && locked.appliedSynergyPct === 0);
check('잘못된 장비 값 거부', effectiveSkillStats(syn, 'fire_mage_flame_t3',
  { gearAllSkills: -1 }) === null
  && effectiveSkillStats(syn, 'fire_mage_flame_t3', { gearAllSkills: 1.5 }) === null
  && effectiveSkillStats(syn, 'nope') === null
  && effectiveSkillStats(syn, 'fire_mage_flame_t3', { baseDamage: -1 }) === null);
check('올스킬 합산 상한', effectiveSkillStats(syn, 'fire_mage_flame_t3',
  { gearAllSkills: 99, charmAllSkills: 99 }).bonusLevels === 30);
// 시너지 상한
let cap = fresh({ skillPoints: 100 });
cap = invest(cap, 'fire_mage_flame_t1', 20);
cap = invest(cap, 'fire_mage_flame_t2', 20);
cap = invest(cap, 'fire_mage_flame_t3', 20);
check('시너지 원값/상한', synergyBonus(cap, 'fire_mage_flame_t3').rawPct === 20 * 4 + 20 * 2
  && synergyBonus(cap, 'fire_mage_flame_t3').synergyPct === Math.min(MAX_SYNERGY_PCT, 120));

// --- 패시브 파생·초기화 원복 ----------------------------------------------------
const passiveBefore = passiveBonuses(syn);
check('패시브 파생 계산', passiveBefore.details.length === 1
  && approx(passiveBefore.totals.firePct, 0.012 * 5 * (1 + 10 / 100))); // t2 시너지=t1 직접10×1%
const passiveGear = passiveBonuses(syn, { gearAllSkills: 5 });
check('패시브 장비 유효랭크만·시너지 불변', passiveGear.details[0].synergyPct === 10
  && approx(passiveGear.totals.firePct, 0.012 * 10 * 1.1));
check('잘못된 패시브 옵션 null', passiveBonuses(syn, { gearAllSkills: -2 }) === null);

// Q 기준값(피해 100·마나 20)이 초기화 후 정확히 원래 값으로 돌아온다.
const respecOp = op();
const respecResult = respec(syn, { opId: respecOp });
check('초기화 성공·환급', respecResult.ok && respecResult.refundedPoints === 16);
check('초기화 비용 소수 은화 정확', respecResult.costCents === respecCostCents(16, 0)
  && respecResult.costCents === 1025 + 35 * 16
  && summary(respecResult.state).silverCents === 10010 - (1025 + 35 * 16)
  && approx(summary(respecResult.state).silver, 100.10 - 15.85));
check('초기화 후 포인트 전액 복원', summary(respecResult.state).unspentPoints === 60
  && summary(respecResult.state).spentPoints === 0);
const afterReset = effectiveSkillStats(respecResult.state, 'fire_mage_flame_t3',
  { baseDamage: 100, baseManaCost: 20, gearAllSkills: 10, charmAllSkills: 5 });
check('초기화 후 Q 피해/마나 원복(장비 있어도)', afterReset.damage === 100
  && afterReset.manaCost === 20 && afterReset.synergyPct === 0);
check('초기화 후 패시브 원복', deepEqual(passiveBonuses(respecResult.state,
  { gearAllSkills: 10 }).totals, {}));
check('초기화 입력 불변', directRank(syn, 'fire_mage_flame_t1') === 10);
// 초기화 멱등: 같은 opId 재전송은 이중 차감 없음, 재배분 후에도 그 opId는 중복.
const respecReplay = respec(respecResult.state, { opId: respecOp });
check('초기화 재전송 멱등', respecReplay.ok && respecReplay.duplicate === true
  && respecReplay.state === respecResult.state
  && summary(respecReplay.state).silverCents === summary(respecResult.state).silverCents);
let redistributed = invest(respecResult.state, 'fire_mage_inferno_t1', 3);
const staleRespec = respec(redistributed, { opId: respecOp });
check('재배분 후 옛 초기화 opId 중복 차단', staleRespec.duplicate === true
  && directRank(staleRespec.state, 'fire_mage_inferno_t1') === 3);
// 두 번째 초기화는 횟수 가산 비용이 붙는다.
const secondRespec = respec(redistributed, { opId: op() });
check('2회차 초기화 비용 가산', secondRespec.ok
  && secondRespec.costCents === 1025 + 35 * 3 + 515
  && summary(secondRespec.state).respecCount === 2);
// 빈 트리 초기화는 무료, 은화 부족이면 거부·무변경.
const emptyRespec = respec(fresh({ silver: 0 }), { opId: op() });
check('빈 트리 초기화 무료', emptyRespec.ok && emptyRespec.costCents === 0);
const poor = invest(fresh({ silver: 1.25 }), 'fire_mage_flame_t1', 1);
const poorRespec = respec(poor, { opId: op() });
check('은화 부족 초기화 거부·무변경', !poorRespec.ok
  && poorRespec.reason === 'not_enough_silver' && poorRespec.state === poor
  && summary(poor).silverCents === 125);
check('초기화 비용 공식 규격', respecCostCents(0, 0) === 1025
  && respecCostCents(-1, 0) === null && respecCostCents(1.5, 0) === null);

// --- 멱등 원장: 지급·레벨·은화·투자 ---------------------------------------------
let ledger = fresh({ skillPoints: 0, silver: 0.05 });
const grant1 = grantSkillPoints(ledger, { opId: 'grant-1', points: 5, source: 'quest' });
check('포인트 지급', grant1.ok && summary(grant1.state).grantedPoints === 5);
const grantReplay = grantSkillPoints(grant1.state, { opId: 'grant-1', points: 5, source: 'quest' });
check('지급 재전송 멱등', grantReplay.ok && grantReplay.duplicate === true
  && grantReplay.state === grant1.state);
check('같은 opId 다른 내용 충돌', (() => {
  const r = grantSkillPoints(grant1.state, { opId: 'grant-1', points: 6, source: 'quest' });
  return !r.ok && r.reason === 'op_conflict' && r.state === grant1.state;
})());
check('잘못된 지급 거부', !grantSkillPoints(ledger, { opId: op(), points: 0 }).ok
  && !grantSkillPoints(ledger, { opId: op(), points: 101 }).ok
  && !grantSkillPoints(ledger, { opId: '', points: 1 }).ok);
const silver1 = addSilver(grant1.state, { opId: 'silver-1', amount: 12.34 });
check('소수 은화 지급 보존', silver1.ok && summary(silver1.state).silverCents === 5 + 1234);
check('은화 재전송 멱등', addSilver(silver1.state, { opId: 'silver-1', amount: 12.34 }).duplicate
  === true && summary(silver1.state).silverCents === 1239);
check('은화 충돌/무효 금액 거부', addSilver(silver1.state, { opId: 'silver-1', amount: 1 }).reason
  === 'op_conflict'
  && !addSilver(silver1.state, { opId: op(), amount: -1 }).ok
  && !addSilver(silver1.state, { opId: op(), amount: NaN }).ok
  && !addSilver(silver1.state, { opId: op(), amount: 0 }).ok);
check('미세 은화 지급 정확 보존', (() => {
  const r = addSilver(silver1.state, { opId: op(), amount: 0.001 });
  return r.ok && r.state.silver === 12.391 && summary(r.state).silver === 12.391;
})());
const level1 = gainLevels(silver1.state, { opId: 'level-1', levels: 3 });
check('레벨업 포인트 지급', level1.ok && summary(level1.state).level === 23
  && summary(level1.state).grantedPoints === 8);
check('레벨업 재전송 멱등', gainLevels(level1.state, { opId: 'level-1', levels: 3 }).duplicate
  === true);
check('레벨 상한 거부', !gainLevels(fresh({ level: 99 }), { opId: op(), levels: 1 }).ok);
const investOnce = investPoint(level1.state, { opId: 'invest-1', skillId: 'fire_mage_flame_t1', points: 2 });
const investReplay = investPoint(investOnce.state,
  { opId: 'invest-1', skillId: 'fire_mage_flame_t1', points: 2 });
check('투자 재전송 멱등', investReplay.ok && investReplay.duplicate === true
  && directRank(investReplay.state, 'fire_mage_flame_t1') === 2);

// --- 오염 방어 -------------------------------------------------------------------
for (const badOp of ['__proto__', 'constructor', 'prototype']) {
  check(`위험 opId 거부 ${badOp}`, investPoint(fresh(),
    { opId: badOp, skillId: 'fire_mage_flame_t1' }).reason === 'invalid_op_id');
}
check('위험 skillId 거부', investPoint(fresh(), { opId: op(), skillId: '__proto__' }).reason
  === 'unknown_skill');
check('프로토타입 오염 없음', ({}).polluted === undefined
  && Object.prototype.polluted === undefined);
const pollutedJson = '{"schema":"skill-synergy-tree-v1","classId":"archer","level":20,'
  + '"grantedPoints":10,"invested":{"__proto__":{"polluted":1}},"silver":0,'
  + '"respecCount":0,"ops":{}}';
check('오염 JSON import 거부', importState(pollutedJson).ok === false
  && ({}).polluted === undefined);
const pollutedTop = JSON.parse(JSON.stringify(fresh()));
Object.defineProperty(pollutedTop, '__proto__', { value: { polluted: 1 }, enumerable: true });
check('오염 최상위 키 거부', validateState(pollutedTop).ok === false
  && ({}).polluted === undefined);

// --- 저장/재로드 -------------------------------------------------------------------
const exported = exportState(investOnce.state);
check('export 성공', exported.ok && exported.data.schema === 'skill-synergy-tree-v1');
const reloaded = importState(JSON.stringify(exported.data));
check('재로드 상태 동일', reloaded.ok && deepEqual(reloaded.state, investOnce.state));
check('재로드 후 재전송 멱등', investPoint(reloaded.state,
  { opId: 'invest-1', skillId: 'fire_mage_flame_t1', points: 2 }).duplicate === true
  && grantSkillPoints(reloaded.state, { opId: 'grant-1', points: 5, source: 'quest' }).duplicate
    === true);
check('재로드 소수 은화 보존', summary(reloaded.state).silverCents === 1239);
exported.data.invested.fire_mage_flame_t1 = 99;
check('export 복사본 오염 격리', directRank(investOnce.state, 'fire_mage_flame_t1') === 2);
check('깨진 JSON 거부', importState('{oops').ok === false && importState(null).ok === false
  && importState(42).ok === false);
function tampered(mutate) {
  const data = JSON.parse(JSON.stringify(fresh()));
  data.invested = { fire_mage_flame_t1: 2 };
  mutate(data);
  return importState(data);
}
check('변조: 랭크 초과 거부', tampered((d) => { d.invested.fire_mage_flame_t1 = 21; }).ok === false);
check('변조: 0랭크 항목 거부', tampered((d) => { d.invested.fire_mage_flame_t1 = 0; }).ok === false);
check('변조: 지급 초과 투자 거부', tampered((d) => { d.grantedPoints = 1; }).ok === false);
check('변조: 선행 누락 거부', tampered((d) => {
  d.invested = { fire_mage_flame_t2: 1 };
}).ok === false);
check('변조: 타 직업 스킬 거부', tampered((d) => {
  d.invested = { warrior_blade_t1: 1 };
}).ok === false);
check('변조: 미지 스킬 거부', tampered((d) => { d.invested = { nope_t1: 1 }; }).ok === false);
check('변조: 음수 은화 거부', tampered((d) => { d.silver = -1; }).ok === false);
check('변조: 문자열 은화 거부', tampered((d) => { d.silver = '287.2089609'; }).ok === false);
check('변조: 옛 silverCents 키 거부', tampered((d) => { d.silverCents = 10010; }).ok === false);
check('변조: 스키마 거부', tampered((d) => { d.schema = 'other'; }).ok === false);
check('변조: 알 수 없는 키 거부', tampered((d) => { d.bonusDamage = 999; }).ok === false);
check('변조: 레벨 낮춤 거부', tampered((d) => {
  d.level = 1; d.invested = { fire_mage_flame_t1: 1, fire_mage_flame_t2: 1 };
}).ok === false);
check('변조: 위험 opId 거부', tampered((d) => { d.ops = { constructor: 'x' }; }).ok === false);
check('정상 변조 없음 통과', tampered(() => {}).ok === true);
check('무효 상태 연산 거부', investPoint({ bogus: true },
  { opId: op(), skillId: 'fire_mage_flame_t1' }).reason === 'invalid_state'
  && summary(null) === null && synergyBonus(null, 'fire_mage_flame_t1') === null);

// --- RNG: 함수/{next()} ------------------------------------------------------------
check('drawRng 함수형', drawRng(() => 0.25) === 0.25);
check('drawRng {next()}형', drawRng({ next: () => 0.75 }) === 0.75);
check('drawRng 무효 거부', [null, undefined, 42, () => 1, () => -0.1, () => NaN,
  () => Infinity, { next: () => 'x' }, () => { throw new Error('boom'); }]
  .every((rng) => drawRng(rng) === null));
const rngA = createRng(12345);
const rngB = createRng(12345);
check('시드 RNG 결정론', deepEqual(
  [rngA.next(), rngA.next(), rngA.next()], [rngB.next(), rngB.next(), rngB.next()]));
let procState = fresh();
procState = invest(procState, 'fire_mage_flame_t1', 20); // 확률 0.005×20=0.10
check('발동 확률 직접 랭크 기준', approx(
  rollSkillProc(procState, { skillId: 'fire_mage_flame_t1', rng: () => 0.05 }).chance, 0.10));
check('발동 성공/실패 경계', rollSkillProc(procState,
  { skillId: 'fire_mage_flame_t1', rng: () => 0.099 }).proc === true
  && rollSkillProc(procState, { skillId: 'fire_mage_flame_t1', rng: { next: () => 0.10 } }).proc
    === false);
check('발동 무효 RNG 거부', rollSkillProc(procState,
  { skillId: 'fire_mage_flame_t1', rng: () => 2 }).reason === 'invalid_rng');
check('0포인트 발동 없음(RNG 미소비)', (() => {
  let called = false;
  const r = rollSkillProc(fresh(), {
    skillId: 'fire_mage_flame_t1', rng: () => { called = true; return 0; },
  });
  return r.ok && r.proc === false && r.roll === null && called === false;
})());
check('패시브 발동 없음', rollSkillProc(procState,
  { skillId: 'fire_mage_flame_t2', rng: () => 0 }).chance === 0);
check('발동 미지 스킬 거부', rollSkillProc(procState, { skillId: 'nope', rng: () => 0 }).ok
  === false);

// --- 전 직업 스모크: 투자→시너지→초기화 원복 ---------------------------------------
for (const classId of CLASS_IDS) {
  let s = createState({ classId, level: 20, skillPoints: 30, silver: 50.25 }).state;
  const [t1, t2, t3] = listSkills(classId, BRANCHES.find((b) => b.classId === classId).branchId);
  s = invest(s, t1.id, 4);
  s = invest(s, t2.id, 3);
  s = invest(s, t3.id, 2);
  check(`${classId} 시너지 적용`, synergyBonus(s, t3.id).synergyPct === 4 * 4 + 3 * 2
    && effectiveSkillStats(s, t3.id, { baseDamage: 50, baseManaCost: 10 }).damage > 50);
  const r = respec(s, { opId: op() });
  const after = effectiveSkillStats(r.state, t3.id,
    { baseDamage: 50, baseManaCost: 10, gearAllSkills: 9 });
  check(`${classId} 초기화 원복`, r.ok && after.damage === 50 && after.manaCost === 10
    && deepEqual(passiveBonuses(r.state).totals, {})
    && summary(r.state).unspentPoints === 30);
}

// --- 닷 보완 7845274622: 잔액 287.2089609 + null 요청 ---------------------------
// 배분(invest)·포인트 지급은 은화 불변, 초기화는 비용만 정확 차감해 소수 보존.
{
  const rich = createState({
    classId: 'fire_mage', level: 20, skillPoints: 10, silver: 287.2089609,
  }).state;
  const allocated = investPoint(rich, { opId: op(), skillId: 'fire_mage_flame_t1', points: 1 });
  check('배분 시 은화 불변(287.2089609)', allocated.ok
    && allocated.state.silver === 287.2089609
    && summary(allocated.state).silver === 287.2089609);
  const granted = grantSkillPoints(allocated.state, { opId: op(), points: 2 });
  check('포인트 지급 시 은화 불변', granted.ok && granted.state.silver === 287.2089609);
  // 환급 1포인트 초기화 비용 = 10.25 + 0.35 = 10.60 → 276.6089609 (소수 완전 보존)
  const reset = respec(granted.state, { opId: op() });
  check('초기화 비용만 정확 차감·소수 보존', reset.ok && reset.costSilver === 10.6
    && reset.state.silver === 276.6089609
    && summary(reset.state).silver === 276.6089609
    && summary(reset.state).silverCents === 27660.89609);
  // 재배분 후 2회차 초기화: 비용 10.25+0.35+5.15=15.75 → 260.8589609
  const again = invest(reset.state, 'fire_mage_flame_t1', 1);
  check('재배분 은화 불변', again.silver === 276.6089609);
  const reset2 = respec(again, { opId: op() });
  check('2회차 초기화 소수 보존', reset2.ok && reset2.state.silver === 260.8589609);
  // 빈 트리 무료 초기화도 잔액 그대로
  const freeReset = respec(reset2.state, { opId: op() });
  check('무료 초기화 은화 불변', freeReset.ok && freeReset.costCents === 0
    && freeReset.state.silver === 260.8589609);
  // 미세 지급도 정확히: 287.2089609 + 0.0000001 = 287.208961
  const tiny = addSilver(rich, { opId: op(), amount: 0.0000001 });
  check('미세 은화 지급 소수 보존', tiny.ok && tiny.state.silver === 287.208961);
  // 저장/재로드 왕복에서도 잔액 비트 보존
  const roundTrip = importState(JSON.stringify(exportState(allocated.state).data));
  check('재로드 잔액 287.2089609 보존', roundTrip.ok
    && roundTrip.state.silver === 287.2089609);
  // 비용보다 미세하게 부족하면 거부·무변경, 미세하게 남으면 정확히 잔존
  const short = invest(fresh({ silver: 10.5999999 }), 'fire_mage_flame_t1', 1);
  const shortReset = respec(short, { opId: op() });
  check('미세 부족 초기화 거부·무변경', !shortReset.ok
    && shortReset.reason === 'not_enough_silver' && shortReset.state === short
    && short.silver === 10.5999999);
  const barely = invest(fresh({ silver: 10.6000001 }), 'fire_mage_flame_t1', 1);
  const barelyReset = respec(barely, { opId: op() });
  check('미세 잔존 초기화 정확', barelyReset.ok && barelyReset.state.silver === 0.0000001);
}
// null(및 비객체) 요청: TypeError 없이 무변경 거부 (상태 참조 동일·잔액/랭크 불변)
{
  const base = invest(fresh({ silver: 287.2089609 }), 'fire_mage_flame_t1', 2);
  for (const badReq of [null, 'x', 42, []]) {
    const label = JSON.stringify(badReq);
    const ri = investPoint(base, badReq);
    check(`investPoint ${label} 요청 무변경 거부`, !ri.ok
      && ri.reason === 'invalid_request' && ri.state === base);
    const rr = respec(base, badReq);
    check(`respec ${label} 요청 무변경 거부`, !rr.ok
      && rr.reason === 'invalid_request' && rr.state === base);
    const rg = grantSkillPoints(base, badReq);
    check(`grantSkillPoints ${label} 요청 무변경 거부`, !rg.ok
      && rg.reason === 'invalid_request' && rg.state === base);
  }
  check('null 요청 후 상태 불변', base.silver === 287.2089609
    && directRank(base, 'fire_mage_flame_t1') === 2
    && summary(base).grantedPoints === 60);
  check('gainLevels/addSilver/rollSkillProc null 요청 거부',
    gainLevels(base, null).reason === 'invalid_request'
    && gainLevels(base, null).state === base
    && addSilver(base, null).reason === 'invalid_request'
    && addSilver(base, null).state === base
    && rollSkillProc(base, null).reason === 'invalid_request');
}

console.log(`${checks - failures}/${checks} checks pass`);
if (failures > 0) process.exit(1);
