// XX4 QA: node medieval-guild/qa/test_act2_harbor_quests_xx4.js
import {
  ACT2_BOSS_ID, HARBOR_CATALOG, HARBOR_DIALOGUES, HARBOR_NPCS,
  HARBOR_QUEST_STAGES, REQUIRED_STAGE_IDS, VERIFICATION_LEVELS,
  availableStages, getStage, listNpcs, listStages,
  planDialogue, planRewardClaim, validateCatalog,
} from '../src/rpg/act2_harbor_quests_xx4.js';

let pass = 0; let fail = 0;
function ok(cond, name) {
  if (cond) { pass += 1; } else { fail += 1; console.error(`FAIL ${name}`); }
}
const clone = (v) => JSON.parse(JSON.stringify(v));

// 기본 카탈로그
ok(validateCatalog().ok, 'default catalog valid');
ok(validateCatalog(clone(HARBOR_CATALOG)).ok, 'cloned catalog valid');
ok(HARBOR_QUEST_STAGES.length === 8, '8 stages');
ok(listStages().length === 8 && listNpcs().length === 5, 'list helpers');
ok(getStage('h8_fallen_archbishop').objectives[0].targetId === ACT2_BOSS_ID, 'finale boss');
ok(getStage('constructor') === null && getStage(42) === null, 'getStage fail-closed');
ok(VERIFICATION_LEVELS.integration === 'not-verified', 'verification levels');
ok(new Set(HARBOR_QUEST_STAGES.map((s) => s.giverNpcId)).size === 5, 'every npc gives');
for (const npc of HARBOR_NPCS) {
  for (const moment of ['greeting', 'active', 'done']) {
    ok(HARBOR_DIALOGUES[npc.id][moment].length === 2, `dialogue ${npc.id}/${moment}`);
  }
}

// 진행/해금
ok(availableStages([]).nextStageId === 'h1_arrival_seal', 'first available');
ok(availableStages(REQUIRED_STAGE_IDS.slice(0, 3)).nextStageId === 'h4_lighthouse_oil', 'prefix next');
ok(availableStages([...REQUIRED_STAGE_IDS]).isComplete, 'complete');
ok(!availableStages(['h2_tide_chart']).ok, 'skip rejected');
ok(!availableStages(['h1_arrival_seal', 'h1_arrival_seal']).ok, 'duplicate completed rejected');
ok(!availableStages('h1_arrival_seal').ok, 'non-array completed rejected');
const sparse = []; sparse.length = 2;
ok(!availableStages(sparse).ok, 'sparse completed rejected');

// 보상 영수증 1회
const claim = planRewardClaim({
  stageId: 'h1_arrival_seal', completedStageIds: ['h1_arrival_seal'], claimedReceiptIds: [],
});
ok(claim.ok && claim.reward.silver === 120 && claim.receiptId === 'quest_reward:h1_arrival_seal', 'claim pays');
const reclaim = planRewardClaim({
  stageId: 'h1_arrival_seal', completedStageIds: ['h1_arrival_seal'],
  claimedReceiptIds: ['quest_reward:h1_arrival_seal'],
});
ok(reclaim.ok && reclaim.alreadyClaimed && reclaim.reward.silver === 0, 'reclaim pays 0');
ok(!planRewardClaim({ stageId: 'h2_tide_chart', completedStageIds: ['h1_arrival_seal'], claimedReceiptIds: [] }).ok,
  'uncompleted claim rejected');
ok(!planRewardClaim({
  stageId: 'h1_arrival_seal', completedStageIds: ['h1_arrival_seal'],
  claimedReceiptIds: ['quest_reward:h8_fallen_archbishop'],
}).ok, 'forged receipt rejected');
ok(!planRewardClaim({
  stageId: 'constructor', completedStageIds: [], claimedReceiptIds: [],
}).ok, 'prototype stage rejected');

// 대사 계획
const line = planDialogue({ npcId: 'captain_sela', moment: 'greeting', completedStageIds: [] });
ok(line.ok && /[가-힣]/.test(line.lineKo) && !/[A-Za-z]/.test(line.lineKo), 'korean dialogue');
ok(planDialogue({ npcId: 'captain_sela', moment: 'done', completedStageIds: REQUIRED_STAGE_IDS.slice(0, 2) }).lineIndex === 1,
  'dialogue advances');
ok(!planDialogue({ npcId: 'captain_sela', moment: 'done', completedStageIds: [] }).ok, 'done before progress rejected');
ok(!planDialogue({ npcId: 'constructor', moment: 'greeting', completedStageIds: [] }).ok, 'prototype npc rejected');
ok(!planDialogue({ npcId: 'captain_sela', moment: 'fly', completedStageIds: [] }).ok, 'unregistered moment rejected');

// 카탈로그 반례
function mutated(name, fn) {
  const c = clone(HARBOR_CATALOG); fn(c);
  ok(!validateCatalog(c).ok, name);
}
mutated('empty stages', (c) => { c.stages = []; });
mutated('missing stage', (c) => { c.stages.pop(); });
mutated('stage order swap', (c) => { [c.stages[0], c.stages[1]] = [c.stages[1], c.stages[0]]; });
mutated('prerequisite skip', (c) => { c.stages[2].prerequisiteId = 'h1_arrival_seal'; });
mutated('unregistered objective type', (c) => { c.stages[0].objectives[0].type = 'fly'; });
mutated('prototype objective type', (c) => { c.stages[0].objectives[0].type = 'constructor'; });
mutated('talk target is item', (c) => { c.stages[0].objectives[0].targetId = 'harbor_seal'; });
mutated('defeat target is npc', (c) => { c.stages[1].objectives[1].targetId = 'captain_sela'; });
mutated('act1 boss in act2', (c) => { c.stages[7].objectives[0].targetId = 'blood_lord'; });
mutated('boss early', (c) => { c.stages[0].objectives[1] = { id: 'x_boss', type: 'defeat', targetId: ACT2_BOSS_ID, count: 1 }; });
mutated('boss count 2', (c) => { c.stages[7].objectives[0].count = 2; });
mutated('huge count', (c) => { c.stages[1].objectives[1].count = 1e250; });
mutated('huge silver', (c) => { c.stages[0].reward.silver = Number.MAX_VALUE; });
mutated('numeric title', (c) => { c.stages[0].titleKo = 42; });
mutated('english title', (c) => { c.stages[0].titleKo = 'Arrival Seal'; });
mutated('level regress', (c) => { c.stages[3].minLevel = 12; });
mutated('zone regress', (c) => { c.stages[5].zoneId = 'harbor_arrival'; });
mutated('entry forged', (c) => { c.entry.minLevel = 1; });
mutated('entry state forged', (c) => { c.entry.requiredBridgeStates = ['locked']; });
mutated('dialogue missing npc', (c) => { delete c.dialogues.captain_sela; });
mutated('dialogue english line', (c) => { c.dialogues.captain_sela.greeting[0] = 'Hello sailor'; });
mutated('dialogue duplicate line', (c) => {
  c.dialogues.captain_sela.greeting[1] = c.dialogues.captain_sela.greeting[0];
});
mutated('extra key', (c) => { c.stages[0].cheat = true; });
mutated('reward item unregistered', (c) => { c.stages[0].reward.itemId = 'constructor'; });

// 던지는 getter는 실행되지 않고 거부
let getterRan = false;
const evil = clone(HARBOR_CATALOG);
Object.defineProperty(evil.stages[0], 'titleKo', {
  enumerable: true,
  get() { getterRan = true; throw new Error('boom'); },
});
ok(!validateCatalog(evil).ok && !getterRan, 'throwing getter not executed');
const evilClaim = { stageId: 'h1_arrival_seal', completedStageIds: ['h1_arrival_seal'] };
Object.defineProperty(evilClaim, 'claimedReceiptIds', {
  enumerable: true,
  get() { getterRan = true; throw new Error('boom'); },
});
ok(!planRewardClaim(evilClaim).ok && !getterRan, 'claim getter not executed');

// 순환/인스턴스 거부
const cyclic = clone(HARBOR_CATALOG); cyclic.self = cyclic;
ok(!validateCatalog(cyclic).ok, 'cycle rejected');
ok(!validateCatalog(new Date()).ok, 'class instance rejected');
ok(!validateCatalog(null).ok && !validateCatalog([]).ok, 'null/array catalog rejected');

console.log(`XX4 QA: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
