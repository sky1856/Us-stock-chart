// father_heirloom_v1 QA — node qa/test_father_heirloom_v1.mjs
import { readFileSync } from 'node:fs';
import {
  MODULE_ID, VERSION, BLOCK_META, AWAKENING_TABLE, REASON_CODES,
  createInitialState, getStageStats, evaluateAction, applyAction,
  previewAwakening, attemptAwakening,
  createFinalBossEncounter, getFinalBossReaction, transitionFinalBoss,
} from '../src/rpg/father_heirloom_v1.mjs';

let pass = 0; let failCount = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { failCount += 1; console.log(`FAIL: ${name}`); }
}
function eq(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function isFrozenDeep(v) {
  if (v === null || typeof v !== 'object') return true;
  return Object.isFrozen(v) && Object.keys(v).every((k) => isFrozenDeep(v[k]));
}
function receiptsUpTo(stage, questPoints = 200) {
  return AWAKENING_TABLE.slice(1, stage + 1).map((row) => ({
    stage: row.stage,
    questFlag: row.unlock.questFlag,
    questPointsAtAwakening: questPoints,
    materials: { ...row.materials },
    goldCost: row.goldCost,
  }));
}
function richState(overrides = {}) {
  const base = createInitialState().state;
  const stage = overrides.stage ?? 0;
  return {
    ...base, gold: 10000, questPoints: 200,
    questFlags: {
      father_letter_read: true, village_restored: true, guild_oath_sworn: true,
      abyss_merchant_defeated: true, final_boss_gate_open: true,
    },
    materials: { iron_shard: 99, memory_thread: 99, oath_steel: 99, ember_core: 99, ancestral_rune: 99 },
    awakeningReceipts: receiptsUpTo(stage),
    ...overrides,
  };
}

// 메타/표
check('MODULE_ID', MODULE_ID === 'father_heirloom_v1');
check('VERSION', VERSION === '1.0.0' && BLOCK_META.version === VERSION && BLOCK_META.block === MODULE_ID);
check('BLOCK_META frozen/deterministic', Object.isFrozen(BLOCK_META) && BLOCK_META.deterministic === true && BLOCK_META.sideEffects === false);
check('표 0~5단계', AWAKENING_TABLE.length === 6 && AWAKENING_TABLE.every((r, i) => r.stage === i));
check('표 동결', isFrozenDeep(AWAKENING_TABLE));
check('스탯 단조증가', AWAKENING_TABLE.every((r, i) => i === 0
  || (r.stats.attack > AWAKENING_TABLE[i - 1].stats.attack
    && r.stats.defense > AWAKENING_TABLE[i - 1].stats.defense
    && r.stats.vitality > AWAKENING_TABLE[i - 1].stats.vitality)));
check('각성단계 재료/비용/해금 존재', AWAKENING_TABLE.slice(1).every((r) =>
  Object.keys(r.materials).length > 0 && r.goldCost > 0
  && typeof r.unlock.questFlag === 'string' && r.unlock.minQuestPoints > 0));
check('getStageStats', getStageStats(5).stats.attack === 65 && isFrozenDeep(getStageStats(5)));
check('getStageStats 손상', getStageStats(6).ok === false && getStageStats(1.5).ok === false && getStageStats('5').ok === false);

// 영구잠금 vs 허용
const s0 = richState();
const lockReasons = new Set();
for (const action of ['sell', 'dismantle', 'discard', 'force_remove']) {
  const v = evaluateAction(s0, action);
  check(`잠금 차단 ${action}`, v.ok === true && v.allowed === false && v.permanentLock === true && v.reason === REASON_CODES[action]);
  lockReasons.add(v.reason);
  const a = applyAction(s0, action);
  check(`잠금 적용 거부 ${action}`, a.ok === false && a.reason === REASON_CODES[action] && eq(a.state.stage, 0));
}
check('잠금 이유코드 4종 구분', lockReasons.size === 4);
check('보관 허용', evaluateAction(s0, 'store').allowed === true);
check('장비해제 허용', evaluateAction(s0, 'unequip').allowed === true);
const stored = applyAction(s0, 'store');
check('보관 적용', stored.ok && stored.state.stored === true && stored.state.equipped === false);
check('보관 중에도 판매 잠금', evaluateAction(stored.state, 'sell').allowed === false);
check('중복 보관 거부(잠금아님)', (() => { const v = evaluateAction(stored.state, 'store'); return v.allowed === false && v.permanentLock === false && v.reason === 'ALREADY_STORED'; })());
const unequipped = applyAction(s0, 'unequip');
check('해제 적용', unequipped.ok && unequipped.state.equipped === false && unequipped.state.stored === false);
check('미장비 해제 거부', evaluateAction(unequipped.state, 'unequip').reason === 'NOT_EQUIPPED');
check('재장비 허용', applyAction(stored.state, 'equip').state.equipped === true);
check('미지 행동 fail-closed', evaluateAction(s0, 'trade').ok === false && evaluateAction(s0, 42).ok === false && evaluateAction(s0, null).ok === false);

// 각성: 순차 0→5, 비용 차감, 입력 불변
let cur = richState();
const before = JSON.stringify(cur);
let totalGold = 0;
for (let target = 1; target <= 5; target += 1) {
  const prev = cur;
  const r = attemptAwakening(cur, target);
  totalGold += AWAKENING_TABLE[target].goldCost;
  check(`각성 ${target}단계`, r.ok === true && r.stage === target && r.state.stage === target
    && r.state.gold === prev.gold - AWAKENING_TABLE[target].goldCost && isFrozenDeep(r));
  cur = r.state;
}
check('입력 스냅샷 불변', JSON.stringify(richState()) === before && s0.stage === 0 && s0.gold === 10000);
check('총비용 차감', cur.gold === 10000 - totalGold && cur.materials.iron_shard === 99 - 9 && cur.materials.ember_core === 99 - 6);
check('중복 각성 거부', attemptAwakening(cur, 5).reason === 'DUPLICATE_AWAKENING');
check('단계 후퇴 거부', attemptAwakening(cur, 3).reason === 'STAGE_REGRESSION_FORBIDDEN');
check('단계 건너뛰기 거부', attemptAwakening(richState(), 2).reason === 'STAGE_SKIP_FORBIDDEN'
  && attemptAwakening(richState({ stage: 2 }), 5).reason === 'STAGE_SKIP_FORBIDDEN');
check('목표단계 손상', attemptAwakening(s0, 6).ok === false && attemptAwakening(s0, -1).ok === false
  && attemptAwakening(s0, 1.5).ok === false && attemptAwakening(s0, '1').ok === false);
check('퀘스트 플래그 해금 거부', (() => {
  const st = richState(); st.questFlags = { ...st.questFlags, father_letter_read: false };
  const r = attemptAwakening(st, 1);
  return r.ok === false && r.reason === 'QUEST_FLAG_REQUIRED' && r.requiredQuestFlag === 'father_letter_read' && r.state.stage === 0;
})());
check('퀘스트 포인트 해금 거부', (() => {
  const r = attemptAwakening(richState({ questPoints: 9 }), 1);
  return r.ok === false && r.reason === 'QUEST_POINTS_REQUIRED' && r.requiredQuestPoints === 10;
})());
check('포인트 경계값 허용', attemptAwakening(richState({ questPoints: 10 }), 1).ok === true);
check('재료 부족 거부+부족분', (() => {
  const st = richState(); st.materials = { ...st.materials, iron_shard: 2 };
  const r = attemptAwakening(st, 1);
  return r.ok === false && r.reason === 'INSUFFICIENT_MATERIALS'
    && r.missing.length === 1 && r.missing[0].materialId === 'iron_shard' && r.missing[0].shortBy === 1
    && r.state.materials.iron_shard === 2;
})());
check('골드 부족 거부', (() => {
  const r = attemptAwakening(richState({ gold: 99 }), 1);
  return r.ok === false && r.reason === 'INSUFFICIENT_GOLD' && r.requiredGold === 100;
})());
check('미리보기', (() => {
  const p = previewAwakening(richState(), 1);
  return p.ok && p.goldCost === 100 && p.materials.iron_shard === 3 && isFrozenDeep(p)
    && previewAwakening(richState(), 3).reason === 'STAGE_SKIP_FORBIDDEN';
})());
check('부분 재료/플래그 객체 허용(누락=0/false)', (() => {
  const st = { ...richState(), materials: { iron_shard: 3 }, questFlags: { father_letter_read: true } };
  const r = attemptAwakening(st, 1);
  return r.ok === true && r.state.materials.memory_thread === 0 && r.state.questFlags.village_restored === false;
})());

// 손상상태 fail-closed 반례
const corruptCases = [
  ['null', null], ['배열', []], ['문자열', 'x'], ['빈객체', {}],
  ['잘못된 id', richState({ heirloomId: 'other' })],
  ['stage 범위초과', richState({ stage: 6 })],
  ['stage 소수', richState({ stage: 1.5 })],
  ['stage NaN', richState({ stage: NaN })],
  ['gold 음수', richState({ gold: -1 })],
  ['gold Infinity', richState({ gold: Infinity })],
  ['questPoints 소수', richState({ questPoints: 1.2 })],
  ['장비+보관 충돌', richState({ equipped: true, stored: true })],
  ['equipped 비boolean', richState({ equipped: 'yes' })],
  ['미지 키', { ...richState(), hack: 1 }],
  ['키 누락', (() => { const s = richState(); delete s.gold; return s; })()],
  ['미지 재료', (() => { const s = richState(); s.materials = { ...s.materials, mithril: 1 }; return s; })()],
  ['재료 음수', (() => { const s = richState(); s.materials = { ...s.materials, iron_shard: -1 }; return s; })()],
  ['미지 플래그', (() => { const s = richState(); s.questFlags = { ...s.questFlags, secret: true }; return s; })()],
  ['플래그 비boolean', (() => { const s = richState(); s.questFlags = { ...s.questFlags, father_letter_read: 1 }; return s; })()],
  ['클래스 인스턴스', new (class { constructor() { Object.assign(this, richState()); } })()],
  ['상속 프로토타입', Object.create({ stage: 5 })],
  ['__proto__ 키', JSON.parse(JSON.stringify(richState()).replace('{', '{"__proto__":{"polluted":true},'))],
  ['constructor 키', { ...richState(), constructor: 1 }],
  ['심볼 키', { ...richState(), [Symbol('x')]: 1 }],
  ['비열거 키', (() => { const s = richState(); Object.defineProperty(s, 'gold', { value: 5, enumerable: false }); return s; })()],
];
for (const [name, bad] of corruptCases) {
  const r = attemptAwakening(bad, 1);
  check(`손상 거부: ${name}`, r.ok === false && typeof r.reason === 'string' && isFrozenDeep(r));
  check(`손상 행동 거부: ${name}`, evaluateAction(bad, 'store').ok === false);
}
check('프로토타입 오염 없음', ({}).polluted === undefined && Object.prototype.polluted === undefined);

// getter 반례: 호출되지 않고 거부
let getterCalls = 0;
const getterState = richState();
Object.defineProperty(getterState, 'stage', { enumerable: true, get() { getterCalls += 1; return 0; } });
check('getter 거부+미호출', attemptAwakening(getterState, 1).reason === 'INVALID_STATE_ACCESSOR' && getterCalls === 0);
const nestedGetter = richState();
Object.defineProperty(nestedGetter.materials, 'iron_shard', { enumerable: true, get() { getterCalls += 1; return 99; } });
check('중첩 getter 거부+미호출', attemptAwakening(nestedGetter, 1).ok === false && getterCalls === 0);
const throwingGetter = richState();
Object.defineProperty(throwingGetter.questFlags, 'father_letter_read', { enumerable: true, get() { throw new Error('boom'); } });
check('throw getter도 fail-closed', attemptAwakening(throwingGetter, 1).ok === false);

// 반환 동결/스냅샷 독립성
const mutable = richState();
const awakened = attemptAwakening(mutable, 1);
mutable.materials.iron_shard = 0; mutable.gold = 0;
check('반환 스냅샷 독립', awakened.state.materials.iron_shard === 96 && awakened.state.gold === 9900);
check('반환 동결', isFrozenDeep(awakened) && isFrozenDeep(evaluateAction(s0, 'sell')) && isFrozenDeep(createInitialState()));
check('동결 반환 변조 불가', (() => { try { awakened.state.stage = 5; } catch { /* strict */ } return awakened.state.stage === 1; })());
check('동결 입력 허용', attemptAwakening(awakened.state, 2).ok === true);

// 최종보스 상태머신
const boss5 = richState({ stage: 5 });
let enc = createFinalBossEncounter().encounter;
check('보스 초기상태', enc.phase === 'dormant' && isFrozenDeep(enc));
check('dormant 무효전이', transitionFinalBoss(boss5, enc, 'strike_seal').ok === false);
check('미지 이벤트', transitionFinalBoss(boss5, enc, 'explode').reason === 'UNKNOWN_BOSS_EVENT');
let step = transitionFinalBoss(boss5, enc, 'encounter_final_boss');
check('조우 반응 5단계', step.ok && step.phase === 'encountered' && step.reaction === 'full_awakening_echo'
  && step.gimmickUnlocked === true && step.encounter.encounterCount === 1 && step.encounter.resonance === 100);
enc = step.encounter;
step = transitionFinalBoss(boss5, enc, 'activate_gimmick');
check('공명 전 기믹 무효', step.ok === false && step.reason === 'INVALID_BOSS_TRANSITION');
step = transitionFinalBoss(boss5, enc, 'present_heirloom');
check('유품 제시→공명', step.ok && step.phase === 'resonating' && step.encounter.resonance === 100);
enc = step.encounter;
step = transitionFinalBoss(boss5, enc, 'activate_gimmick');
check('기믹 활성 봉인3', step.ok && step.phase === 'gimmick_active' && step.encounter.sealHp === 3);
enc = step.encounter;
check('기믹 중 후퇴 거부', transitionFinalBoss(boss5, enc, 'retreat').reason === 'GIMMICK_ACTIVE_CANNOT_RETREAT');
check('봉인 파괴 전 처치 거부', transitionFinalBoss(boss5, enc, 'boss_defeated').ok === false);
step = transitionFinalBoss(boss5, enc, 'strike_seal');
check('봉인 타격 5단계 피해2', step.ok && step.encounter.sealHp === 1 && step.sealDamageDealt === 2);
enc = step.encounter;
step = transitionFinalBoss(boss5, enc, 'strike_seal');
check('봉인 파괴', step.ok && step.phase === 'gimmick_broken' && step.encounter.sealHp === 0);
enc = step.encounter;
step = transitionFinalBoss(boss5, enc, 'boss_defeated');
check('보스 처치→resolved', step.ok && step.phase === 'resolved' && step.reaction === 'heirloom_at_rest');
check('resolved 이후 거부', transitionFinalBoss(boss5, step.encounter, 'encounter_final_boss').reason === 'ENCOUNTER_ALREADY_RESOLVED');

// 낮은 단계: faint_echo, 기믹 잠김, 후퇴/재조우 결정론
const boss0 = richState({ stage: 0 });
let e0 = transitionFinalBoss(boss0, createFinalBossEncounter().encounter, 'encounter_final_boss');
check('조우 반응 0단계', e0.reaction === 'faint_echo' && e0.gimmickUnlocked === false && e0.encounter.resonance === 0);
e0 = transitionFinalBoss(boss0, e0.encounter, 'present_heirloom');
check('0단계 제시해도 공명 없음', e0.ok && e0.phase === 'encountered' && e0.reaction === 'faint_echo');
check('0단계 기믹 무효', transitionFinalBoss(boss0, e0.encounter, 'activate_gimmick').ok === false);
const retreated = transitionFinalBoss(boss0, e0.encounter, 'retreat');
check('후퇴→dormant 카운트유지', retreated.ok && retreated.phase === 'dormant' && retreated.encounter.encounterCount === 1);
check('결정론 동일입력 동일출력', eq(
  transitionFinalBoss(boss5, createFinalBossEncounter().encounter, 'encounter_final_boss'),
  transitionFinalBoss(boss5, createFinalBossEncounter().encounter, 'encounter_final_boss'),
));
check('반응 조회 3단계', (() => {
  const r = getFinalBossReaction(richState({ stage: 3 }), createFinalBossEncounter().encounter);
  return r.ok && r.reaction === 'resonance_echo' && r.sealDamage === 1 && r.bossDefenseDownBps === 1500;
})());
// 3단계 봉인 3타
let e3 = createFinalBossEncounter().encounter;
for (const ev of ['encounter_final_boss', 'present_heirloom', 'activate_gimmick']) {
  e3 = transitionFinalBoss(richState({ stage: 3 }), e3, ev).encounter;
}
for (let i = 0; i < 3; i += 1) e3 = transitionFinalBoss(richState({ stage: 3 }), e3, 'strike_seal').encounter;
check('3단계 봉인 3타 파괴', e3.phase === 'gimmick_broken');
// 손상 조우상태
for (const [name, bad] of [
  ['null', null], ['미지 phase', { phase: 'angry', sealHp: 0, resonance: 0, encounterCount: 0 }],
  ['봉인 정합성', { phase: 'dormant', sealHp: 2, resonance: 0, encounterCount: 0 }],
  ['공명 초과', { phase: 'dormant', sealHp: 0, resonance: 101, encounterCount: 0 }],
  ['미지 키', { phase: 'dormant', sealHp: 0, resonance: 0, encounterCount: 0, x: 1 }],
]) {
  check(`손상 조우 거부: ${name}`, transitionFinalBoss(boss5, bad, 'encounter_final_boss').ok === false);
}
let bossGetterCalls = 0;
const getterEnc = { phase: 'dormant', sealHp: 0, resonance: 0 };
Object.defineProperty(getterEnc, 'encounterCount', { enumerable: true, get() { bossGetterCalls += 1; return 0; } });
check('조우 getter 거부+미호출', transitionFinalBoss(boss5, getterEnc, 'encounter_final_boss').ok === false && bossGetterCalls === 0);

// --- DOT 반례 마감 ---
// (1) stage만 5로 위조: 퀘스트 false/points 0, 영수증 없음 → 전 API 거부
{
  const forged = {
    ...createInitialState().state, stage: 5, questPoints: 0,
    questFlags: {
      father_letter_read: false, village_restored: false, guild_oath_sworn: false,
      abyss_merchant_defeated: false, final_boss_gate_open: false,
    },
  };
  const reaction = getFinalBossReaction(forged, createFinalBossEncounter().encounter);
  check('DOT1 stage위조 반응 거부', reaction.ok === false && reaction.reaction === undefined);
  check('DOT1 stage위조 전이 거부', transitionFinalBoss(forged, createFinalBossEncounter().encounter, 'encounter_final_boss').ok === false);
  check('DOT1 stage위조 행동/각성 거부', evaluateAction(forged, 'store').ok === false
    && previewAwakening(forged, 5).ok === false && attemptAwakening(forged, 5).ok === false);
  // 플래그/포인트까지 채워도 영수증 없으면 거부
  const forged2 = richState({ stage: 5, awakeningReceipts: [] });
  check('DOT1 영수증 없는 5단계 거부', getFinalBossReaction(forged2, createFinalBossEncounter().encounter).ok === false);
  // 영수증 위조 변형: 개수 부족/재료 변조/골드 변조/포인트 하한 미달/순서 뒤바뀜/플래그 해제
  const variants = [
    receiptsUpTo(4),
    receiptsUpTo(5).map((r, i) => (i === 4 ? { ...r, materials: { ...r.materials, ember_core: 0 } } : r)),
    receiptsUpTo(5).map((r, i) => (i === 0 ? { ...r, goldCost: 0 } : r)),
    receiptsUpTo(5).map((r, i) => (i === 4 ? { ...r, questPointsAtAwakening: 149 } : r)),
    [...receiptsUpTo(5)].reverse(),
    receiptsUpTo(5).map((r, i) => (i === 2 ? { ...r, questFlag: 'father_letter_read' } : r)),
  ];
  variants.forEach((receipts, i) => {
    check(`DOT1 영수증 위조 거부 ${i}`,
      getFinalBossReaction(richState({ stage: 5, awakeningReceipts: receipts }),
        createFinalBossEncounter().encounter).ok === false);
  });
  const flagOff = richState({ stage: 5 });
  flagOff.questFlags = { ...flagOff.questFlags, final_boss_gate_open: false };
  check('DOT1 해금 플래그 해제 상태 거부',
    getFinalBossReaction(flagOff, createFinalBossEncounter().encounter).reason === 'INVALID_STAGE_UNLOCK');
  check('DOT1 현재 포인트 하한 미달 거부',
    getFinalBossReaction(richState({ stage: 5, questPoints: 100 }),
      createFinalBossEncounter().encounter).ok === false);
  // 정상 각성 경로는 영수증이 쌓이고 그 상태로 보스 반응 허용
  let legit = richState();
  for (let t = 1; t <= 5; t += 1) legit = attemptAwakening(legit, t).state;
  check('DOT1 정상 각성 영수증 5장', legit.awakeningReceipts.length === 5
    && legit.awakeningReceipts[4].stage === 5 && isFrozenDeep(legit));
  const legitReaction = getFinalBossReaction(legit, createFinalBossEncounter().encounter);
  check('DOT1 정상 5단계 full_awakening_echo', legitReaction.ok === true
    && legitReaction.reaction === 'full_awakening_echo');
  // 영수증 getter 미호출 거부
  let receiptGetterCalls = 0;
  const getterReceipt = richState({ stage: 1 });
  Object.defineProperty(getterReceipt.awakeningReceipts[0], 'goldCost',
    { enumerable: true, get() { receiptGetterCalls += 1; return 100; } });
  check('DOT1 영수증 getter 거부+미호출',
    evaluateAction(getterReceipt, 'store').ok === false && receiptGetterCalls === 0);
}
// (2) 도달 불가능한 조우 조합: gimmick_broken인데 resonance 0/카운터 0 등
{
  const impossible = [
    { phase: 'gimmick_broken', sealHp: 0, resonance: 0, encounterCount: 0 },
    { phase: 'gimmick_broken', sealHp: 0, resonance: 100, encounterCount: 0 },
    { phase: 'gimmick_broken', sealHp: 0, resonance: 99, encounterCount: 1 },
    { phase: 'resolved', sealHp: 0, resonance: 0, encounterCount: 0 },
    { phase: 'resolved', sealHp: 0, resonance: 100, encounterCount: 1 },
    { phase: 'encountered', sealHp: 0, resonance: 100, encounterCount: 0 },
    { phase: 'encountered', sealHp: 0, resonance: 30, encounterCount: 1 },
    { phase: 'resonating', sealHp: 0, resonance: 100, encounterCount: 0 },
    { phase: 'gimmick_active', sealHp: 3, resonance: 0, encounterCount: 1 },
    { phase: 'dormant', sealHp: 0, resonance: 20, encounterCount: 1 },
  ];
  impossible.forEach((enc, i) => {
    check(`DOT2 불가능 조우 거부 ${i}`,
      transitionFinalBoss(boss5, enc, 'boss_defeated').ok === false
      && getFinalBossReaction(boss5, enc).ok === false);
  });
  check('DOT2 gimmick_broken 위조 boss_defeated 차단',
    transitionFinalBoss(boss5,
      { phase: 'gimmick_broken', sealHp: 0, resonance: 0, encounterCount: 0 },
      'boss_defeated').reason === 'INVALID_ENCOUNTER_STATE');
  // 단계 부족 상태에서는 공명 이후 phase 자체가 불가능
  check('DOT2 저단계 resonating 거부',
    transitionFinalBoss(boss0, { phase: 'resonating', sealHp: 0, resonance: 100, encounterCount: 1 },
      'activate_gimmick').ok === false);
  check('DOT2 저단계 resolved 거부',
    getFinalBossReaction(boss0, { phase: 'resolved', sealHp: 0, resonance: 0, encounterCount: 1 }).ok === false);
  check('DOT2 encountered 공명이 현재 단계 초과 거부',
    getFinalBossReaction(boss0, { phase: 'encountered', sealHp: 0, resonance: 20, encounterCount: 1 }).ok === false);
  // 정상 도달 가능 조합은 허용
  check('DOT2 정상 gimmick_broken 허용',
    transitionFinalBoss(boss5, { phase: 'gimmick_broken', sealHp: 0, resonance: 100, encounterCount: 1 },
      'boss_defeated').ok === true);
}
// (3) encounterCount overflow 사전 차단
{
  const maxed = { phase: 'dormant', sealHp: 0, resonance: 0, encounterCount: Number.MAX_SAFE_INTEGER };
  const r = transitionFinalBoss(boss5, maxed, 'encounter_final_boss');
  check('DOT3 overflow 사전 차단', r.ok === false && r.reason === 'ENCOUNTER_COUNT_OVERFLOW'
    && r.encounter.encounterCount === Number.MAX_SAFE_INTEGER
    && Number.isSafeInteger(r.encounter.encounterCount));
  const nearMax = { phase: 'dormant', sealHp: 0, resonance: 0, encounterCount: Number.MAX_SAFE_INTEGER - 1 };
  const okStep = transitionFinalBoss(boss5, nearMax, 'encounter_final_boss');
  check('DOT3 MAX-1 조우는 MAX까지 허용', okStep.ok === true
    && okStep.encounter.encounterCount === Number.MAX_SAFE_INTEGER);
  const retreatedMax = transitionFinalBoss(boss5,
    { phase: 'encountered', sealHp: 0, resonance: 100, encounterCount: Number.MAX_SAFE_INTEGER },
    'retreat');
  check('DOT3 MAX 후퇴 후 재조우 차단', retreatedMax.ok === true
    && transitionFinalBoss(boss5, retreatedMax.encounter, 'encounter_final_boss').reason
      === 'ENCOUNTER_COUNT_OVERFLOW');
}

// 금지 토큰 소스 검사
const src = readFileSync(new URL('../src/rpg/father_heirloom_v1.mjs', import.meta.url), 'utf8');
for (const token of ['Math.random', 'Date', 'document', 'window', 'localStorage', 'fetch(']) {
  check(`금지 토큰 없음: ${token}`, !src.includes(token));
}

console.log(`father_heirloom_v1 QA: ${pass} passed, ${failCount} failed`);
if (failCount > 0) process.exit(1);
