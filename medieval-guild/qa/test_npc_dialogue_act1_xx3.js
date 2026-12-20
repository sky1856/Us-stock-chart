import {
  AFFINITY_TIERS, NPC_DIALOGUE_XX3, NPC_IDS, VERIFICATION_LEVELS,
  getNpc, listNpcs, planDialogue, tierForAffinity, validateCatalog,
} from '../src/rpg/npc_dialogue_act1_xx3.js';

let pass = 0; let fail = 0;
function ok(cond, name) { if (cond) pass += 1; else { fail += 1; console.error('FAIL', name); } }
function clone(v) { return JSON.parse(JSON.stringify(v)); }
const baseInput = {
  npcId: 'blacksmith', affinity: 10, flags: [], topicId: null,
  choiceId: null, receiptId: null, claimedReceiptIds: [],
};

// 카탈로그 기본
ok(validateCatalog().ok, 'catalog valid');
ok(NPC_IDS.length === 5, '5 npcs');
ok(listNpcs().length === 5 && listNpcs().every((n) => /[가-힣]/.test(n.nameKo)), 'list korean');
ok(VERIFICATION_LEVELS.data === 'module-qa-only', 'verification levels');
for (const npc of NPC_DIALOGUE_XX3.npcs) {
  ok(npc.topics.length === 3, `${npc.id} topics 3`);
  for (const t of npc.topics) ok(t.choices.length === 2, `${npc.id}/${t.id} choices 2`);
  for (const tier of AFFINITY_TIERS) ok(npc.greetings[tier.id].length >= 30, `${npc.id} greeting ${tier.id}`);
}

// 구간 경계
ok(tierForAffinity(0).id === 'wary' && tierForAffinity(19).id === 'wary', 'wary bounds');
ok(tierForAffinity(20).id === 'neutral' && tierForAffinity(49).id === 'neutral', 'neutral bounds');
ok(tierForAffinity(50).id === 'friendly' && tierForAffinity(79).id === 'friendly', 'friendly bounds');
ok(tierForAffinity(80).id === 'trusted' && tierForAffinity(100).id === 'trusted', 'trusted bounds');
ok(tierForAffinity(-1) === null && tierForAffinity(101) === null, 'affinity out of range');
ok(tierForAffinity(1e250) === null && tierForAffinity(NaN) === null && tierForAffinity(10.5) === null, 'affinity invalid');
ok(tierForAffinity('50') === null, 'affinity string');

// 인사/주제 목록
const greet = planDialogue(baseInput);
ok(greet.ok && greet.tierId === 'wary' && greet.availableTopics.length === 1 && greet.lockedTopics.length === 2, 'greeting wary topics');
const greetTrusted = planDialogue({ ...baseInput, npcId: 'choco_goddess', affinity: 90 });
ok(greetTrusted.ok && greetTrusted.tierId === 'trusted' && greetTrusted.availableTopics.length === 3, 'greeting trusted');

// 잠긴 주제
const locked = planDialogue({ ...baseInput, topicId: 'smith_masterwork' });
ok(!locked.ok && locked.errors.includes('input:topic-locked'), 'locked topic rejected');

// 선택지 목록 (선택 전)
const topicOnly = planDialogue({ ...baseInput, topicId: 'smith_repair' });
ok(topicOnly.ok && topicOnly.topic.choices.length === 2 && topicOnly.affinityPlan === null, 'topic choices listed');
ok(!('affinityDelta' in topicOnly.topic.choices[0]), 'delta not leaked in choice list');

// 호감도 적용 + 영수증
const applied = planDialogue({
  ...baseInput, topicId: 'smith_repair', choiceId: 'pay_fair', receiptId: 'rcpt_001',
});
ok(applied.ok && applied.affinityPlan.delta === 3 && applied.affinityPlan.nextAffinity === 13, 'affinity applied');
ok(applied.affinityPlan.flagsToSet.includes('smith_regular'), 'flag set');
ok(applied.affinityPlan.atomicSaveWith.includes('claimedReceiptIds'), 'atomic save spec');
const dup = planDialogue({
  ...baseInput, affinity: 13, flags: ['smith_regular'], topicId: 'smith_repair',
  choiceId: 'pay_fair', receiptId: 'rcpt_001', claimedReceiptIds: ['rcpt_001'],
});
ok(dup.ok && dup.affinityPlan.duplicate && dup.affinityPlan.delta === 0 && dup.affinityPlan.nextAffinity === 13, 'duplicate receipt no reapply');
ok(dup.affinityPlan.flagsToSet.length === 0, 'duplicate no flag');

// 상·하한 클램프
const clampHi = planDialogue({
  ...baseInput, npcId: 'town_guard', affinity: 98, topicId: 'guard_oath',
  choiceId: 'swear_oath', receiptId: 'rcpt_002',
});
ok(clampHi.ok && clampHi.affinityPlan.nextAffinity === 100 && clampHi.affinityPlan.appliedDelta === 2, 'clamp high');
const clampLo = planDialogue({
  ...baseInput, npcId: 'town_guard', affinity: 62, topicId: 'guard_oath',
  choiceId: 'break_promise', receiptId: 'rcpt_003',
});
ok(clampLo.ok && clampLo.affinityPlan.nextAffinity === 57, 'negative delta');
const clampFloor = planDialogue({
  ...baseInput, npcId: 'herbalist', affinity: 2, topicId: 'herb_remedy',
  choiceId: 'grab_herbs', receiptId: 'rcpt_004',
});
ok(clampFloor.ok && clampFloor.affinityPlan.nextAffinity === 0, 'clamp floor');

// 입력 오염 fail-closed
ok(!planDialogue({ ...baseInput, npcId: 'constructor' }).ok, 'prototype npc rejected');
ok(!planDialogue({ ...baseInput, npcId: 'unknown_npc' }).ok, 'unknown npc rejected');
ok(!planDialogue({ ...baseInput, affinity: 1e250 }).ok, 'huge affinity rejected');
ok(!planDialogue({ ...baseInput, topicId: 'fly' }).ok, 'unregistered topic rejected');
ok(!planDialogue({ ...baseInput, topicId: 'smith_repair', choiceId: 'constructor', receiptId: 'rcpt_005' }).ok, 'prototype choice rejected');
ok(!planDialogue({ ...baseInput, topicId: 'smith_repair', choiceId: 'pay_fair' }).ok, 'choice without receipt rejected');
ok(!planDialogue({ ...baseInput, choiceId: 'pay_fair', receiptId: 'rcpt_006' }).ok, 'choice without topic rejected');
ok(!planDialogue({ ...baseInput, flags: ['a_flag', 'a_flag'] }).ok, 'duplicate flags rejected');
const sparse = { ...baseInput, flags: [] }; sparse.flags.length = 2;
ok(!planDialogue(sparse).ok, 'sparse flags rejected');
let getterRan = false;
const evil = { ...baseInput };
Object.defineProperty(evil, 'affinity', { enumerable: true, get() { getterRan = true; return 10; } });
ok(!planDialogue(evil).ok && !getterRan, 'throwing/getter input rejected without running');
ok(!planDialogue(null).ok && !planDialogue([]).ok && !planDialogue('x').ok, 'non-object input rejected');
ok(getNpc('constructor') === null && getNpc(123) === null, 'getNpc guard');

// 카탈로그 오염 반례
function mutated(fn, name) {
  const c = clone(NPC_DIALOGUE_XX3); fn(c);
  ok(!validateCatalog(c).ok, name);
}
mutated((c) => { c.npcs = []; }, 'empty npcs rejected');
mutated((c) => { c.npcs.pop(); }, 'missing npc rejected');
mutated((c) => { c.npcs[0].id = 'constructor'; }, 'prototype npc id rejected');
mutated((c) => { c.npcs[0].roleKo = '대장장이'; }, 'role mismatch rejected');
mutated((c) => { c.npcs[0].greetings.wary = 'hello there traveler, welcome to town'; }, 'english greeting rejected');
mutated((c) => { c.npcs[0].greetings.wary = '짧다'; }, 'short greeting rejected');
mutated((c) => { delete c.npcs[0].greetings.trusted; }, 'missing tier greeting rejected');
mutated((c) => { c.npcs[1].topics[0].choices[0].affinityDelta = 1e250; }, 'huge delta rejected');
mutated((c) => { c.npcs[1].topics[0].choices[0].affinityDelta = 0; }, 'zero delta rejected');
mutated((c) => { c.npcs[1].topics[0].choices[1].affinityDelta = 2; }, 'all-positive choices rejected');
mutated((c) => { c.npcs[1].topics[0].minAffinity = 90; }, 'minAffinity order rejected');
mutated((c) => { c.npcs[1].topics[1].id = c.npcs[1].topics[0].id; }, 'duplicate topic rejected');
mutated((c) => { c.npcs[2].nameKo = 123; }, 'numeric name rejected');
mutated((c) => { c.act = 2; }, 'act mismatch rejected');
const sparseCat = clone(NPC_DIALOGUE_XX3); sparseCat.npcs.length = 6;
ok(!validateCatalog(sparseCat).ok, 'sparse npcs rejected');
let catGetterRan = false;
const evilCat = clone(NPC_DIALOGUE_XX3);
Object.defineProperty(evilCat.npcs[0], 'greetings', { enumerable: true, get() { catGetterRan = true; return {}; } });
ok(!validateCatalog(evilCat).ok && !catGetterRan, 'catalog getter rejected without running');

console.log(`${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
