// GGG7 QA: 1막 스킬 연계 콤보 12종(4직업) 순수 로직 테스트. 실행: node medieval-guild/qa/test_act1_skill_combos_v48.js
import assert from 'node:assert/strict';
import {
  COMBOS, SKILL_REGISTRY, validateCombo, validateCatalog, getCombo, comboForPair,
  listCombos, planAvailableCombos, planComboTrigger, planComboSequence,
} from '../src/act1_skill_combos_v48.js';

let pass = 0;
function check(name, fn) {
  try { fn(); pass += 1; } catch (e) { console.error(`FAIL ${name}: ${e.message}`); process.exitCode = 1; }
}

check('카탈로그 12종·직업별 3종', () => {
  const v = validateCatalog();
  assert.equal(v.ok, true);
  assert.equal(v.count, 12);
  assert.deepEqual(v.perClass, { warrior: 3, ranger: 3, mage: 3, rogue: 3 });
  assert.equal(listCombos('warrior').length, 3);
  assert.equal(listCombos('archer').length, 0);
  assert.equal(listCombos().length, 12);
  assert.equal(listCombos('rogue').length, 3);
  assert.equal(listCombos('assassin').length, 0);
});

check('전 콤보 정본 검증·스킬 레지스트리 일치', () => {
  for (const c of COMBOS) {
    assert.equal(validateCombo(c).ok, true, c.id);
    assert.equal(SKILL_REGISTRY[c.openerSkillId].classId, c.classId);
    assert.equal(SKILL_REGISTRY[c.finisherSkillId].classId, c.classId);
    assert.equal(getCombo(c.id), c);
    assert.equal(comboForPair(c.openerSkillId, c.finisherSkillId), c);
  }
  assert.equal(getCombo('constructor'), null);
  assert.equal(comboForPair('warrior_heavy_strike', 'mage_meteor'), null);
});

check('변조·위조 카탈로그 거부', () => {
  const tampered = { ...COMBOS[0], damageBonusPct: 40 };
  assert.equal(validateCombo(tampered).ok, false);
  assert.equal(validateCombo({ ...COMBOS[0], nameKo: 'Charge Strike' }).ok, false);
  assert.equal(validateCombo({ ...COMBOS[0], nameKo: 123 }).ok, false);
  assert.equal(validateCombo({ ...COMBOS[0], windowSec: 1e250 }).ok, false);
  assert.equal(validateCombo({ ...COMBOS[0], extra: 1 }).ok, false);
  assert.equal(validateCatalog(COMBOS.slice(0, 11)).ok, false);
  const dup = [...COMBOS.slice(0, 11), COMBOS[0]];
  assert.equal(validateCatalog(dup).ok, false);
  const sparse = [...COMBOS]; delete sparse[3];
  assert.equal(validateCatalog(sparse).ok, false);
});

check('던지는 getter 미실행', () => {
  let calls = 0;
  const evil = { ...COMBOS[0] };
  Object.defineProperty(evil, 'damageBonusPct', { enumerable: false, get() { calls += 1; throw new Error('x'); } });
  assert.equal(validateCombo(evil).ok, false);
  const evilInput = {
    classId: 'warrior', level: 13, openerSkillId: 'warrior_shield_charge',
    finisherSkillId: 'warrior_heavy_strike', openerHit: true, secondsSinceOpener: 1,
    targetStatuses: ['stun'], eventId: 'evt-1',
  };
  Object.defineProperty(evilInput, 'level', { enumerable: true, get() { calls += 1; throw new Error('x'); } });
  assert.equal(planComboTrigger(evilInput).ok, false);
  assert.equal(calls, 0);
});

const warriorTrigger = (over = {}) => planComboTrigger({
  classId: 'warrior', level: 13,
  openerSkillId: 'warrior_shield_charge', finisherSkillId: 'warrior_heavy_strike',
  openerHit: true, secondsSinceOpener: 2, targetStatuses: ['stun'],
  baseDamage: 200, eventId: 'evt-w1', processedEventIds: [],
  ...over,
});

check('전사 돌진 강타 발동: 피해·쿨타임·마나', () => {
  const r = warriorTrigger();
  assert.equal(r.ok, true);
  assert.equal(r.triggered, true);
  assert.equal(r.comboId, 'combo_warrior_charge_strike');
  assert.equal(r.bonusDamage, 50); // 200의 25%
  assert.equal(r.baseCooldownSec, 4);
  assert.equal(r.effectiveCooldownSec, 2.8); // 30% 단축
  assert.equal(r.manaRefund, 4);
  assert.deepEqual(r.nextProcessedEventIds, ['evt-w1']);
});

check('시간창 경계: 정확히 windowSec 발동, 초과 무발동', () => {
  assert.equal(warriorTrigger({ secondsSinceOpener: 4, eventId: 'evt-a' }).triggered, true);
  const late = warriorTrigger({ secondsSinceOpener: 4.01, eventId: 'evt-b' });
  assert.equal(late.triggered, false);
  assert.equal(late.reason, 'window-expired');
  assert.equal(late.bonusDamage, 0);
  assert.equal(late.effectiveCooldownSec, late.baseCooldownSec);
});

check('선행 빗나감·상태 없음·레벨 잠금 무발동', () => {
  assert.equal(warriorTrigger({ openerHit: false, eventId: 'evt-c' }).reason, 'opener-missed');
  assert.equal(warriorTrigger({ targetStatuses: [], eventId: 'evt-d' }).reason, 'status-missing');
  assert.equal(warriorTrigger({ targetStatuses: ['root'], eventId: 'evt-e' }).reason, 'status-missing');
  // 돌진 강타 해금은 방패돌진 레벨 7
  assert.equal(warriorTrigger({ level: 6, eventId: 'evt-f' }).reason, 'level-locked');
  assert.equal(warriorTrigger({ level: 7, eventId: 'evt-g' }).triggered, true);
});

check('중복 이벤트·조건 바꿔 재전송 차단', () => {
  const first = warriorTrigger();
  const dup = warriorTrigger({ processedEventIds: first.nextProcessedEventIds });
  assert.equal(dup.duplicate, true);
  assert.equal(dup.bonusDamage, 0);
  // 실패로 기록된 이벤트를 조건만 고쳐 재전송해도 보너스 없음
  const failed = warriorTrigger({ targetStatuses: [], eventId: 'evt-h' });
  const retry = warriorTrigger({ eventId: 'evt-h', processedEventIds: failed.nextProcessedEventIds });
  assert.equal(retry.duplicate, true);
  assert.equal(retry.triggered, false);
});

check('궁수·마법사 콤보 발동', () => {
  const ranger = planComboTrigger({
    classId: 'ranger', level: 13, openerSkillId: 'ranger_trap_shot',
    finisherSkillId: 'ranger_piercing_arrow', openerHit: true, secondsSinceOpener: 1,
    targetStatuses: ['root'], baseDamage: 100, eventId: 'evt-r1',
  });
  assert.equal(ranger.triggered, true);
  assert.equal(ranger.bonusDamage, 30);
  assert.equal(ranger.effectiveCooldownSec, 4.9); // 7초의 30% 단축
  const mage = planComboTrigger({
    classId: 'mage', level: 13, openerSkillId: 'mage_frost_nova',
    finisherSkillId: 'mage_lightning_chain', openerHit: true, secondsSinceOpener: 0,
    targetStatuses: ['freeze'], baseDamage: 100, eventId: 'evt-m1',
  });
  assert.equal(mage.triggered, true);
  assert.equal(mage.effectiveCooldownSec, 6); // 8초의 25% 단축
  const arcane = planComboTrigger({
    classId: 'mage', level: 10, openerSkillId: 'mage_arcane_shield',
    finisherSkillId: 'mage_fireball', openerHit: false, openerBuffApplied: true, secondsSinceOpener: 3,
    targetStatuses: ['shield'], baseDamage: 100, eventId: 'evt-m2',
  });
  assert.equal(arcane.triggered, true);
  assert.equal(arcane.effectiveCooldownSec, 2.4); // 4초의 40% 단축
});

check('쿨타임 하한·랭크 단축 쿨타임 허용·위조 거부', () => {
  const ranked = warriorTrigger({ finisherCooldownSec: 2, eventId: 'evt-i' });
  assert.equal(ranked.effectiveCooldownSec, 1.4);
  const floored = warriorTrigger({ finisherCooldownSec: 1.2, eventId: 'evt-j' });
  assert.equal(floored.effectiveCooldownSec, 1); // 하한 1초
  assert.equal(warriorTrigger({ finisherCooldownSec: 99, eventId: 'evt-k' }).ok, false);
  assert.equal(warriorTrigger({ finisherCooldownSec: 0.5, eventId: 'evt-l' }).ok, false);
  assert.equal(warriorTrigger({ finisherCooldownSec: Number.MAX_VALUE, eventId: 'evt-m' }).ok, false);
});

check('위조 입력 거부', () => {
  assert.equal(warriorTrigger({ classId: 'archer' }).ok, false);
  assert.equal(warriorTrigger({ classId: 'paladin' }).ok, false);
  assert.equal(warriorTrigger({ classId: 'mage' }).ok, false); // 직업 불일치
  assert.equal(warriorTrigger({ finisherSkillId: 'mage_meteor' }).ok, false); // 없는 쌍
  assert.equal(warriorTrigger({ comboId: 'combo_mage_frost_chain' }).ok, false);
  assert.equal(warriorTrigger({ eventId: '' }).ok, false);
  assert.equal(warriorTrigger({ eventId: 'evt with space' }).ok, false);
  assert.equal(warriorTrigger({ receiptId: 'forged' }).ok, false);
  assert.equal(warriorTrigger({ baseDamage: 1e250 }).ok, false);
  assert.equal(warriorTrigger({ baseDamage: -1 }).ok, false);
  assert.equal(warriorTrigger({ secondsSinceOpener: -1 }).ok, false);
  assert.equal(warriorTrigger({ targetStatuses: ['stun', 'stun'] }).ok, false);
  assert.equal(warriorTrigger({ targetStatuses: ['constructor'] }).ok, false);
  assert.equal(warriorTrigger({ processedEventIds: ['evt-w1', 'evt-w1'] }).ok, false);
  const sparse = ['evt-x']; sparse.length = 3;
  assert.equal(warriorTrigger({ processedEventIds: sparse }).ok, false);
});

check('기록 용량 선검사: 가득 차면 보너스 없이 거부, 중복은 판정 유지', () => {
  const full = Array.from({ length: 1000 }, (_, i) => `evt-old-${i}`);
  const r = warriorTrigger({ eventId: 'evt-new', processedEventIds: full });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'save-capacity');
  const dup = warriorTrigger({ eventId: 'evt-old-0', processedEventIds: full });
  assert.equal(dup.ok, true);
  assert.equal(dup.duplicate, true);
  const almost = Array.from({ length: 999 }, (_, i) => `evt-old-${i}`);
  const ok = warriorTrigger({ eventId: 'evt-last', processedEventIds: almost });
  assert.equal(ok.triggered, true);
  assert.equal(ok.nextProcessedEventIds.length, 1000);
});

check('사용 가능 콤보·잠김 사유', () => {
  const all = planAvailableCombos({
    classId: 'warrior', level: 13,
    learnedSkillIds: ['warrior_heavy_strike', 'warrior_whirlwind', 'warrior_shield_charge',
      'warrior_blood_roar', 'warrior_executioner'],
  });
  assert.equal(all.ok, true);
  assert.equal(all.available.length, 3);
  assert.equal(all.locked.length, 0);
  const early = planAvailableCombos({
    classId: 'warrior', level: 4, learnedSkillIds: ['warrior_heavy_strike', 'warrior_whirlwind'],
  });
  assert.deepEqual(early.available, ['combo_warrior_break_whirl']);
  assert.equal(early.locked.length, 2);
  assert.equal(planAvailableCombos({ classId: 'warrior', level: 4, learnedSkillIds: ['mage_meteor'] }).ok, false);
  assert.equal(planAvailableCombos({ classId: 'warrior', level: 4, learnedSkillIds: ['unknown_skill'] }).ok, false);
  assert.equal(planAvailableCombos({
    classId: 'warrior', level: 4, learnedSkillIds: ['warrior_heavy_strike', 'warrior_heavy_strike'],
  }).ok, false);
});

check('시퀀스: 인접 쌍만 인정·연쇄 콤보', () => {
  const r = planComboSequence({
    classId: 'warrior', level: 13,
    casts: [
      { skillId: 'warrior_shield_charge', atSec: 0, hit: true, eventId: 'cast-1' },
      { skillId: 'warrior_heavy_strike', atSec: 2, hit: true, targetStatuses: ['stun'], baseDamage: 200, eventId: 'cast-2' },
      { skillId: 'warrior_whirlwind', atSec: 5, hit: true, baseDamage: 100, eventId: 'cast-3' },
    ],
  });
  assert.equal(r.ok, true);
  assert.equal(r.triggeredCount, 2); // 돌진 강타 + 파쇄 회전 연쇄
  assert.equal(r.totalBonusDamage, 70); // 50 + 20
  assert.deepEqual(r.nextProcessedEventIds, ['cast-2', 'cast-3']);
});

check('시퀀스: 비인접·시간 초과·재접속 중복', () => {
  const gap = planComboSequence({
    classId: 'mage', level: 13,
    casts: [
      { skillId: 'mage_frost_nova', atSec: 0, hit: true, eventId: 'cast-1' },
      { skillId: 'mage_fireball', atSec: 1, hit: true, eventId: 'cast-2' },
      { skillId: 'mage_lightning_chain', atSec: 2, hit: true, targetStatuses: ['freeze'], eventId: 'cast-3' },
    ],
  });
  assert.equal(gap.ok, true);
  assert.equal(gap.triggeredCount, 0); // 서리폭발과 연쇄번개 사이에 다른 시전
  const first = planComboSequence({
    classId: 'ranger', level: 13,
    casts: [
      { skillId: 'ranger_trap_shot', atSec: 0, hit: true, eventId: 'cast-1' },
      { skillId: 'ranger_piercing_arrow', atSec: 9, hit: true, targetStatuses: ['root'], baseDamage: 100, eventId: 'cast-2' },
    ],
  });
  assert.equal(first.triggeredCount, 0); // 시간창 5초 초과
  assert.equal(first.triggers[0].reason, 'window-expired');
  const replay = planComboSequence({
    classId: 'ranger', level: 13, processedEventIds: first.nextProcessedEventIds,
    casts: [
      { skillId: 'ranger_trap_shot', atSec: 0, hit: true, eventId: 'cast-9' },
      { skillId: 'ranger_piercing_arrow', atSec: 1, hit: true, targetStatuses: ['root'], baseDamage: 100, eventId: 'cast-2' },
    ],
  });
  assert.equal(replay.triggeredCount, 0);
  assert.equal(replay.triggers[0].duplicate, true);
});

check('시퀀스 위조 거부', () => {
  const base = {
    classId: 'warrior', level: 13,
    casts: [
      { skillId: 'warrior_shield_charge', atSec: 0, hit: true, eventId: 'cast-1' },
      { skillId: 'warrior_heavy_strike', atSec: 2, hit: true, targetStatuses: ['stun'], eventId: 'cast-2' },
    ],
  };
  assert.equal(planComboSequence({ ...base, casts: [base.casts[1], base.casts[0]] }).ok, false); // 시간 역순
  assert.equal(planComboSequence({
    ...base, casts: [base.casts[0], { ...base.casts[1], eventId: 'cast-1' }],
  }).ok, false); // 이벤트 중복
  assert.equal(planComboSequence({
    ...base, casts: [base.casts[0], { ...base.casts[1], skillId: 'mage_meteor' }],
  }).ok, false); // 타 직업
  assert.equal(planComboSequence({ ...base, casts: [] }).ok, false);
  assert.equal(planComboSequence({ ...base, receiptId: 'forged' }).ok, false);
  const sparse = [base.casts[0]]; sparse.length = 2;
  assert.equal(planComboSequence({ ...base, casts: sparse }).ok, false);
});

check('도적 콤보 발동·class-unknown 회귀', () => {
  const poison = planComboTrigger({
    classId: 'rogue', level: 13, openerSkillId: 'rogue_poison_blade',
    finisherSkillId: 'rogue_shadow_strike', openerHit: true, secondsSinceOpener: 2,
    targetStatuses: ['poison'], baseDamage: 100, eventId: 'evt-g1',
  });
  assert.equal(poison.ok, true); // 도적이 class-unknown으로 거부되지 않음
  assert.equal(poison.triggered, true);
  assert.equal(poison.comboId, 'combo_rogue_poison_shadow');
  assert.equal(poison.bonusDamage, 30);
  assert.equal(poison.effectiveCooldownSec, 7.5); // 10초의 25% 단축
  // 중독 상태 없으면 무발동, 해금 레벨 7 미만 잠금
  assert.equal(planComboTrigger({
    classId: 'rogue', level: 13, openerSkillId: 'rogue_poison_blade',
    finisherSkillId: 'rogue_shadow_strike', openerHit: true, secondsSinceOpener: 1,
    targetStatuses: [], eventId: 'evt-g2',
  }).reason, 'status-missing');
  assert.equal(planComboTrigger({
    classId: 'rogue', level: 6, openerSkillId: 'rogue_poison_blade',
    finisherSkillId: 'rogue_shadow_strike', openerHit: true, secondsSinceOpener: 1,
    targetStatuses: ['poison'], eventId: 'evt-g3',
  }).reason, 'level-locked');
  const smoke = planComboTrigger({
    classId: 'rogue', level: 13, openerSkillId: 'rogue_smoke_screen',
    finisherSkillId: 'rogue_shadow_strike', openerHit: false, openerCastSuccess: true, secondsSinceOpener: 3,
    targetStatuses: ['buff'], baseDamage: 200, eventId: 'evt-g4',
  });
  assert.equal(smoke.triggered, true);
  assert.equal(smoke.bonusDamage, 70); // 200의 35%
  // 닷 보완: 연막은 공격 명중이 없으므로 시전 성공/버프 적용 신호로 발동한다.
  const smokeCast = planComboTrigger({
    classId: 'rogue', level: 13, openerSkillId: 'rogue_smoke_screen',
    finisherSkillId: 'rogue_shadow_strike', openerHit: false, openerCastSuccess: true,
    secondsSinceOpener: 3, targetStatuses: ['buff'], baseDamage: 200, eventId: 'evt-g4b',
  });
  assert.equal(smokeCast.triggered, true);
  assert.equal(smokeCast.openerSignal, 'cast-success');
  const smokeBuff = planComboTrigger({
    classId: 'rogue', level: 13, openerSkillId: 'rogue_smoke_screen',
    finisherSkillId: 'rogue_shadow_strike', openerHit: false, openerBuffApplied: true,
    secondsSinceOpener: 3, targetStatuses: ['buff'], baseDamage: 200, eventId: 'evt-g4c',
  });
  assert.equal(smokeBuff.triggered, true);
  assert.equal(smokeBuff.openerSignal, 'buff-applied');
  // 신호가 없으면 명중=true로 위장해도 발동하지 않는다.
  assert.equal(planComboTrigger({
    classId: 'rogue', level: 13, openerSkillId: 'rogue_smoke_screen',
    finisherSkillId: 'rogue_shadow_strike', openerHit: true,
    secondsSinceOpener: 3, targetStatuses: ['buff'], eventId: 'evt-g4d',
  }).reason, 'opener-cast-not-confirmed');
  // 시퀀스에서도 연막 시전 성공 신호가 전달된다.
  const smokeSeq = planComboSequence({
    classId: 'rogue', level: 13,
    casts: [
      { skillId: 'rogue_smoke_screen', atSec: 0, hit: false, castSuccess: true, buffApplied: true, eventId: 'cast-g3' },
      { skillId: 'rogue_shadow_strike', atSec: 2, hit: true, targetStatuses: ['buff'], baseDamage: 100, eventId: 'cast-g4' },
    ],
  });
  assert.equal(smokeSeq.triggeredCount, 1);
  const fan = planComboTrigger({
    classId: 'rogue', level: 13, openerSkillId: 'rogue_dagger_strike',
    finisherSkillId: 'rogue_fan_of_knives', openerHit: true, secondsSinceOpener: 1,
    baseDamage: 100, eventId: 'evt-g5',
  });
  assert.equal(fan.triggered, true);
  assert.equal(fan.effectiveCooldownSec, 10.5); // 14초의 25% 단축
  // 별칭·타 직업 거부 유지
  assert.equal(planComboTrigger({
    classId: 'assassin', level: 13, openerSkillId: 'rogue_poison_blade',
    finisherSkillId: 'rogue_shadow_strike', openerHit: true, secondsSinceOpener: 1,
    targetStatuses: ['poison'], eventId: 'evt-g6',
  }).ok, false);
  assert.equal(planComboTrigger({
    classId: 'rogue', level: 13, openerSkillId: 'warrior_shield_charge',
    finisherSkillId: 'warrior_heavy_strike', openerHit: true, secondsSinceOpener: 1,
    targetStatuses: ['stun'], eventId: 'evt-g7',
  }).ok, false);
});

check('도적 사용 가능·시퀀스', () => {
  const all = planAvailableCombos({
    classId: 'rogue', level: 13,
    learnedSkillIds: ['rogue_dagger_strike', 'rogue_poison_blade', 'rogue_shadow_strike',
      'rogue_smoke_screen', 'rogue_fan_of_knives'],
  });
  assert.equal(all.ok, true);
  assert.equal(all.available.length, 3);
  assert.equal(all.locked.length, 0);
  const seq = planComboSequence({
    classId: 'rogue', level: 13,
    casts: [
      { skillId: 'rogue_poison_blade', atSec: 0, hit: true, eventId: 'cast-g1' },
      { skillId: 'rogue_shadow_strike', atSec: 2, hit: true, targetStatuses: ['poison'], baseDamage: 100, eventId: 'cast-g2' },
    ],
  });
  assert.equal(seq.ok, true);
  assert.equal(seq.triggeredCount, 1);
  assert.equal(seq.totalBonusDamage, 30);
});


console.log(`GGG7 QA: ${pass} pass, ${process.exitCode ? 'FAIL' : '0 fail'}`);
