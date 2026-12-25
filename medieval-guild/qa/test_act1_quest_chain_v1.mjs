// QA for act1_quest_chain_v1 v1.3.0 (#741 닷 8063350493 항목1 보완)
// run: node medieval-guild/qa/test_act1_quest_chain_v1.mjs
import { readFileSync } from 'node:fs';
import {
  BLOCK_META, STEPS, SWEEP_TARGET, FORGE_UPGRADE_MIN_LEVEL,
  FORGE_UPGRADE_REQUIREMENT, EVENT_KEY_MAX_LENGTH, isValidEventKey,
  isValidJobId, heirloomItemIdForJob,
  createAct1QuestChainState, applyAct1QuestEvent,
  openCabinChest, enterVillage, recordSweepDefeat, prepareForgePolish,
  forgeUpgradeReady, getHeirloomReceipt, MAX_LEVEL,
  getCurrentObjective, isValidAct1QuestChainState,
  serializeState, deserializeState,
} from '../src/rpg/act1_quest_chain_v1.mjs';
import { RELIC_STAGES as ECONOMY_RELIC_STAGES, MAX_LEVEL as ECONOMY_MAX_LEVEL }
  from '../modules/act1_economy_balance_v1.mjs';

let checks = 0; let failures = 0;
function check(label, cond) {
  checks += 1;
  if (!cond) { failures += 1; console.error(`FAIL: ${label}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const OWNER = 'owner_a';
const SLOT = 'slot_1';
const mk = (jobId, ownerId = OWNER, slotId = SLOT) => createAct1QuestChainState(jobId, ownerId, slotId);
const bind = (jobId) => ({ ownerId: OWNER, slotId: SLOT, heirloomItemId: `heirloom_${jobId}` });
const clone = (v) => JSON.parse(JSON.stringify(v));

// --- 메타/직업별 유품ID ---
check('meta id/version', BLOCK_META.id === 'act1_quest_chain_v1' && BLOCK_META.version === '1.3.0');
check('forge requirement = #739 stage2 단일표', eq(FORGE_UPGRADE_REQUIREMENT, {
  targetStage: 2, requiredLevel: 12, gold: 150,
  materials: { iron: 8, leather: 4 },
  source: 'act1_economy_balance_v1 RELIC_STAGES[stage=2]',
}) && Object.isFrozen(FORGE_UPGRADE_REQUIREMENT)
  && Object.isFrozen(FORGE_UPGRADE_REQUIREMENT.materials));
check('eventKey 규격 상수', EVENT_KEY_MAX_LENGTH === 80
  && isValidEventKey('battle:1') && isValidEventKey('a'.repeat(80))
  && !isValidEventKey('a'.repeat(81)) && !isValidEventKey('-battle')
  && !isValidEventKey('_battle') && !isValidEventKey('bad key')
  && !isValidEventKey('__proto__'));
check('steps order', eq(STEPS.map((s) => s.id), ['cabin_chest', 'village_advance', 'sweep', 'forge_polish']));
check('sweep target 5 / forge min level 12', SWEEP_TARGET === 5 && FORGE_UPGRADE_MIN_LEVEL === 12);
check('heirloom id per job distinct',
  heirloomItemIdForJob('warrior') === 'heirloom_warrior'
  && heirloomItemIdForJob('mage') === 'heirloom_mage'
  && heirloomItemIdForJob('warrior') !== heirloomItemIdForJob('mage'));
for (const bad of ['', 'Warrior', 'a', 'bad job', '9lives', null, 42, undefined]) {
  check(`invalid jobId ${String(bad)}`, !isValidJobId(bad) && heirloomItemIdForJob(bad) === null
    && createAct1QuestChainState(bad, OWNER, SLOT) === null);
}

const s0 = mk('warrior');
check('initial stage/job', s0.stage === 'cabin_chest' && s0.jobId === 'warrior' && s0.version === 3 && s0.ownerId === OWNER && s0.slotId === SLOT
  && !s0.heirloomObtained && s0.heirloomReceipt === null && s0.sweepCount === 0);
check('initial objective heirloom', getCurrentObjective(s0).heirloomItemId === 'heirloom_warrior');
check('initial frozen', Object.isFrozen(s0) && Object.isFrozen(s0.processedEventIds));
check('no receipt before chest', getHeirloomReceipt(s0) === null);

// --- 공통 eventId: 전 이벤트 필수 ---
for (const [label, r] of [
  ['chest no eventId', openCabinChest(s0)],
  ['chest bad eventId', openCabinChest(s0, 'bad id!')],
  ['village empty eventId', enterVillage(s0, '')],
  ['forge numeric eventId', prepareForgePolish(s0, 7)],
  ['event extra key', applyAct1QuestEvent(s0, { type: 'open_cabin_chest', eventId: 'e1', jobId: 'mage' })],
]) {
  check(`${label} invalid_event`, !r.ok && r.code === 'invalid_event' && eq(r.state, s0));
}

// --- 역행금지 + 거부된 eventId는 소비되지 않음 ---
for (const [label, r] of [
  ['village before chest', enterVillage(s0, 'evt-village')],
  ['sweep before village', recordSweepDefeat(s0, 'evt-kill-1')],
  ['forge before sweep', prepareForgePolish(s0, 'evt-forge')],
]) {
  check(`${label} rejected`, !r.ok && r.code === 'prerequisite_not_met' && !r.changed && r.effects.length === 0);
  check(`${label} state unchanged`, eq(r.state, s0));
}

// --- 정상 체인: 상자→직업별 유품+수령영수증 ---
const r1 = openCabinChest(s0, 'evt-chest');
check('chest ok', r1.ok && r1.changed && !r1.duplicate);
check('grant effect with receipt', eq(r1.effects, [{
  type: 'grant_item', itemId: 'heirloom_warrior', quantity: 1,
  receipt: { receiptId: 'heirloom_receipt_evt-chest', itemId: 'heirloom_warrior', jobId: 'warrior', eventId: 'evt-chest', ownerId: OWNER, slotId: SLOT },
}]));
check('receipt in state', eq(r1.state.heirloomReceipt, r1.effects[0].receipt)
  && eq(getHeirloomReceipt(r1.state), r1.effects[0].receipt));
check('stage after chest', r1.state.stage === 'village_advance' && r1.state.heirloomObtained);
check('input not mutated', s0.heirloomObtained === false && s0.heirloomReceipt === null);

// 다른 직업은 다른 유품/영수증
const mage1 = openCabinChest(mk('mage'), 'evt-chest');
check('mage heirloom distinct', mage1.effects[0].itemId === 'heirloom_mage'
  && mage1.state.heirloomReceipt.jobId === 'mage');

// 멱등: 같은 eventId 재전송 / 새 eventId 의미상 중복 — 둘 다 재지급 없고 영수증 유지
for (const [label, r] of [['same eventId', openCabinChest(r1.state, 'evt-chest')],
  ['new eventId', openCabinChest(r1.state, 'evt-chest-2')]]) {
  check(`chest duplicate ${label}`, r.ok && r.duplicate && !r.changed && r.effects.length === 0
    && eq(r.state, r1.state) && r.state.heirloomReceipt.eventId === 'evt-chest');
}
// 공통 eventId: 수락된 ID를 다른 종류 이벤트에 재사용하면 중복(진행 안 됨)
const crossReuse = enterVillage(r1.state, 'evt-chest');
check('cross-type eventId reuse duplicate', crossReuse.ok && crossReuse.duplicate
  && !crossReuse.state.villageEntered && eq(crossReuse.state, r1.state));
// 의미상 중복은 eventId 미소비: evt-chest-2를 마을 진출에 쓸 수 있다
// 거부됐던 evt-village도 미소비라 재시도 성공해야 한다
const r2 = enterVillage(r1.state, 'evt-village');
check('rejected eventId retry succeeds', r2.ok && r2.state.stage === 'sweep' && r2.state.villageEntered);
check('semantic-duplicate eventId not consumed',
  recordSweepDefeat(r2.state, 'evt-chest-2').ok === true);

// --- 소탕 0/5 (위에서 1회 기록됨, 새 체인으로 정밀 검증) ---
let s = enterVillage(openCabinChest(mk('archer'), 'c1').state, 'v1').state;
check('forge blocked at 0/5', !prepareForgePolish(s, 'f1').ok);
for (let i = 1; i <= 5; i += 1) {
  const r = recordSweepDefeat(s, `kill-${i}`);
  check(`sweep ${i}/5`, r.ok && r.changed && r.state.sweepCount === i);
  check(`sweep ${i} progress effect`, r.effects[0].type === 'sweep_progress' && r.effects[0].current === i);
  s = r.state;
  if (i < 5) {
    check(`forge blocked at ${i}/5`, !prepareForgePolish(s, 'f1').ok);
    check(`objective ${i}/5`, eq(getCurrentObjective(s).progress, { current: i, target: 5 }));
  }
}
check('stage forge_polish at 5/5', s.stage === 'forge_polish');
check('sweep same eventId duplicate', recordSweepDefeat(s, 'kill-3').duplicate === true);
check('sweep cross-type reuse duplicate', prepareForgePolish(s, 'kill-3').duplicate === true
  && !prepareForgePolish(s, 'kill-3').state.forgePolishPrepared);
const over = recordSweepDefeat(s, 'kill-6');
check('sweep over target no-op, id not consumed', over.ok && over.duplicate && over.state.sweepCount === 5);
check('chest/village replay no regression',
  eq(openCabinChest(s, 'c2').state, s) && eq(enterVillage(s, 'v2').state, s));

// --- prepareForgePolish vs forgeUpgradeReady 분리 (#739 단일표 고정) ---
const enough = { iron: 8, leather: 4 };
const readyCtx = { ...bind('archer'), level: 12, gold: 150, ownedMaterials: enough };
// 준비 전: Lv12+150G+재료 충분해도 업그레이드 불가
let up = forgeUpgradeReady(s, readyCtx);
check('upgrade blocked before polish prep', !up.ready && eq(up.reasons, ['forge_polish_not_prepared'])
  && up.requiredGold === 150 && eq(up.requiredMaterials, { iron: 8, leather: 4 }));
// 준비 자체는 레벨/재료 없이 완료되고 소비도 없다 (초과 소탕 ID 재사용 가능)
const r3 = prepareForgePolish(s, 'kill-6');
check('forge polish prepared', r3.ok && r3.state.forgePolishPrepared && r3.state.stage === 'complete');
check('polish effect is not upgrade-ready', eq(r3.effects, [{
  type: 'forge_polish_prepared', itemId: 'heirloom_archer', upgradeReady: false,
}]));
check('objective complete', getCurrentObjective(r3.state).complete === true);
check('forge duplicate idempotent', prepareForgePolish(r3.state, 'f2').duplicate === true);
// 준비 후에도 Lv11/골드149/재료 부족이면 불가, 전부 충족해야 가능
up = forgeUpgradeReady(r3.state, { ...bind('archer'), level: 11, gold: 150, ownedMaterials: enough });
check('upgrade blocked at Lv11', !up.ready && eq(up.reasons, ['level_below_minimum']) && up.minLevel === 12);
up = forgeUpgradeReady(r3.state, { ...bind('archer'), level: 12, gold: 149, ownedMaterials: enough });
check('upgrade blocked at 149G', !up.ready && eq(up.reasons, ['gold_missing']) && up.missingGold === 1);
up = forgeUpgradeReady(r3.state, { ...bind('archer'), level: 12, gold: 150, ownedMaterials: { iron: 7, leather: 3 } });
check('upgrade blocked materials missing', !up.ready && eq(up.reasons, ['materials_missing'])
  && eq(up.missingMaterials, [
    { itemId: 'iron', required: 8, owned: 7, missing: 1 },
    { itemId: 'leather', required: 4, owned: 3, missing: 1 },
  ]));
// 임의 재료(dirt)로는 충족 불가, requiredMaterials 주입 자체가 거부
up = forgeUpgradeReady(r3.state, { ...bind('archer'), level: 12, gold: 150, ownedMaterials: { dirt: 99 } });
check('dirt does not satisfy iron/leather', !up.ready
  && eq(up.missingMaterials, [
    { itemId: 'iron', required: 8, owned: 0, missing: 8 },
    { itemId: 'leather', required: 4, owned: 0, missing: 4 },
  ]));
check('requiredMaterials {dirt:1} injection rejected', forgeUpgradeReady(r3.state, {
  level: 12, gold: 150, ownedMaterials: { dirt: 1 }, requiredMaterials: { dirt: 1 },
}).code === 'invalid_context');
up = forgeUpgradeReady(r3.state, readyCtx);
check('upgrade ready Lv12+150G+iron8+leather4+prep', up.ready && up.code === 'ready'
  && eq(up.reasons, []) && up.missingGold === 0 && Object.isFrozen(up)
  && Object.isFrozen(up.requiredMaterials));
check('upgrade ready above minimums', forgeUpgradeReady(r3.state,
  { ...bind('archer'), level: 30, gold: 9999, ownedMaterials: { iron: 99, leather: 99, dirt: 1 } }).ready);
// 판정은 순수: 상태 불변, 반복 호출 동일, eventId 미소비
const beforeUp = clone(r3.state);
forgeUpgradeReady(r3.state, readyCtx);
check('forgeUpgradeReady pure', eq(r3.state, beforeUp));
// fail-closed 컨텍스트
for (const [label, ctx] of [
  ['null context', null],
  ['missing fields', { ...bind('archer'), level: 12 }],
  ['missing gold', { ...bind('archer'), level: 12, ownedMaterials: enough }],
  ['extra key', { ...readyCtx, silver: 1 }],
  ['negative owned', { ...bind('archer'), level: 12, gold: 150, ownedMaterials: { iron: -1 } }],
  ['fractional level', { ...bind('archer'), level: 12.5, gold: 150, ownedMaterials: enough }],
  ['negative gold', { ...bind('archer'), level: 12, gold: -1, ownedMaterials: enough }],
  ['fractional gold', { ...bind('archer'), level: 12, gold: 150.5, ownedMaterials: enough }],
  ['array materials', { ...bind('archer'), level: 12, gold: 150, ownedMaterials: [] }],
]) {
  const r = forgeUpgradeReady(r3.state, ctx);
  check(`forgeUpgradeReady fail-closed ${label}`, !r.ready && r.code === 'invalid_context');
}
check('forgeUpgradeReady invalid state', forgeUpgradeReady(null, readyCtx).code === 'invalid_state');
check('all replays after complete are duplicates',
  [openCabinChest(r3.state, 'x1'), enterVillage(r3.state, 'x2'),
    recordSweepDefeat(r3.state, 'kill-1'), prepareForgePolish(r3.state, 'x3')]
    .every((r) => r.ok && r.duplicate && eq(r.state, r3.state)));

// --- mutable input 비변이 ---
{
  const mutable = clone(r2.state); // 동결 안 된 일반 객체
  const mutableBefore = clone(mutable);
  const ev = { type: 'sweep_defeat', eventId: 'mut-1' };
  const r = applyAct1QuestEvent(mutable, ev);
  check('mutable input accepted', r.ok && r.state.sweepCount === 1);
  check('mutable state input unchanged', eq(mutable, mutableBefore));
  check('mutable event input unchanged', eq(ev, { type: 'sweep_defeat', eventId: 'mut-1' }));
  check('returned state independent copy', r.state !== mutable
    && r.state.processedEventIds !== mutable.processedEventIds
    && r.state.heirloomReceipt !== mutable.heirloomReceipt);
  mutable.sweepCount = 99; mutable.processedEventIds.push('hack'); mutable.heirloomReceipt.itemId = 'hack';
  check('post-mutation of input does not affect result',
    r.state.sweepCount === 1 && !r.state.processedEventIds.includes('hack')
    && r.state.heirloomReceipt.itemId === 'heirloom_warrior');
  check('result deep-frozen', Object.isFrozen(r) && Object.isFrozen(r.state)
    && Object.isFrozen(r.state.processedEventIds) && Object.isFrozen(r.state.heirloomReceipt)
    && Object.isFrozen(r.effects));
}
{
  // 거부/중복 반환도 입력과 별개 복사본
  const mutable = clone(s0);
  const rej = enterVillage(mutable, 'mut-v');
  check('reject returns independent frozen copy', rej.state !== mutable
    && Object.isFrozen(rej.state) && eq(rej.state, s0) && eq(mutable, s0));
  const dupState = clone(r1.state);
  const dup = openCabinChest(dupState, 'evt-chest');
  check('duplicate returns independent frozen copy', dup.state !== dupState
    && Object.isFrozen(dup.state) && eq(dup.state, r1.state));
}
{
  // descriptor snapshot: state getter는 호출 0회로 거부
  const base = clone(r2.state);
  let reads = 0;
  Object.defineProperty(base, 'sweepCount', { enumerable: true, get() { reads += 1; return 0; } });
  const r = recordSweepDefeat(base, 'getter-1');
  check('state getter not called, invalid_state', !r.ok && r.code === 'invalid_state'
    && r.state === null && reads === 0);
}
{
  // event.type/eventId getter 호출 0회 (요구: 1회 이하)
  let typeReads = 0;
  const evType = { eventId: 'getter-ev-1' };
  Object.defineProperty(evType, 'type', {
    enumerable: true, get() { typeReads += 1; return 'sweep_defeat'; },
  });
  const r1g = applyAct1QuestEvent(r2.state, evType);
  check('event.type getter 0 calls', !r1g.ok && r1g.code === 'invalid_event'
    && typeReads === 0 && eq(r1g.state, r2.state));
  let idReads = 0;
  const evId = { type: 'sweep_defeat' };
  Object.defineProperty(evId, 'eventId', {
    enumerable: true, get() { idReads += 1; return 'getter-ev-2'; },
  });
  const r2g = applyAct1QuestEvent(r2.state, evId);
  check('event.eventId getter 0 calls', !r2g.ok && r2g.code === 'invalid_event' && idReads === 0);
  // context/재료 getter도 호출 0회
  let ctxReads = 0;
  const ctx = { gold: 150, ownedMaterials: { iron: 8, leather: 4 } };
  Object.defineProperty(ctx, 'level', {
    enumerable: true, get() { ctxReads += 1; return 12; },
  });
  const ownedGetter = { leather: 4 };
  Object.defineProperty(ownedGetter, 'iron', {
    enumerable: true, get() { ctxReads += 1; return 8; },
  });
  check('context/materials getter 0 calls',
    forgeUpgradeReady(r3.state, ctx).code === 'invalid_context'
    && forgeUpgradeReady(r3.state,
      { ...bind('archer'), level: 12, gold: 150, ownedMaterials: ownedGetter }).code === 'invalid_context'
    && ctxReads === 0);
  // 비열거/심볼 키도 거부
  const nonEnum = { type: 'sweep_defeat' };
  Object.defineProperty(nonEnum, 'eventId', { enumerable: false, value: 'ne-1' });
  check('non-enumerable eventId rejected',
    applyAct1QuestEvent(r2.state, nonEnum).code === 'invalid_event');
}
{
  // 재료 맵 mutable 입력 비변이 + 결과와 참조 분리
  const owned = { iron: 8, leather: 4 };
  const r = forgeUpgradeReady(r3.state, { ...bind('archer'), level: 12, gold: 150, ownedMaterials: owned });
  check('materials input unchanged', eq(owned, { iron: 8, leather: 4 })
    && r.ready && Object.isFrozen(r));
}

// --- 공통 eventKey: battle:1 / 80자 수락, 81자/선행기호 거부 ---
{
  let chain = enterVillage(openCabinChest(mk('warrior'), 'c-battle').state, 'v-battle').state;
  const battle = recordSweepDefeat(chain, 'battle:1');
  check('sweep eventId battle:1 accepted', battle.ok && battle.state.sweepCount === 1);
  chain = battle.state;
  check('sweep battle:1 duplicate', recordSweepDefeat(chain, 'battle:1').duplicate === true);
  check('eventId 81 chars rejected',
    recordSweepDefeat(chain, 'a'.repeat(81)).code === 'invalid_event');
  check('eventId leading symbol rejected',
    recordSweepDefeat(chain, '-battle:2').code === 'invalid_event'
    && recordSweepDefeat(chain, '_battle:2').code === 'invalid_event');
  const longId = 'e'.repeat(80);
  const longChest = openCabinChest(mk('mage'), longId);
  check('chest eventId 80 chars accepted + receipt', longChest.ok
    && longChest.state.heirloomReceipt.eventId === longId
    && longChest.state.heirloomReceipt.receiptId === `heirloom_receipt_${longId}`);
  const back = deserializeState(serializeState(longChest.state));
  check('80-char eventId roundtrip', eq(back, longChest.state));
}

// --- JSON 라운드트립: 모든 단계 ---
let cur = mk('cleric');
const snapshots = [cur];
cur = openCabinChest(cur, 'rt-chest').state; snapshots.push(cur);
cur = enterVillage(cur, 'rt-village').state; snapshots.push(cur);
for (let i = 1; i <= 5; i += 1) { cur = recordSweepDefeat(cur, `rt-${i}`).state; snapshots.push(cur); }
cur = prepareForgePolish(cur, 'rt-forge').state; snapshots.push(cur);
for (const [i, snap] of snapshots.entries()) {
  const json = serializeState(snap);
  check(`roundtrip ${i} serialize`, typeof json === 'string');
  const back = deserializeState(json);
  check(`roundtrip ${i} equal`, eq(back, snap));
  check(`roundtrip ${i} re-serialize stable`, serializeState(back) === json);
  check(`roundtrip ${i} frozen+valid`, Object.isFrozen(back) && isValidAct1QuestChainState(back));
}
const mid = deserializeState(serializeState(snapshots[4])); // 소탕 2/5
check('resume after load', recordSweepDefeat(mid, 'rt-3').state.sweepCount === 3);
check('loaded duplicate still duplicate (common eventId)',
  recordSweepDefeat(mid, 'rt-1').duplicate === true
  && enterVillage(mid, 'rt-chest').duplicate === true);
check('receipt survives roundtrip', eq(getHeirloomReceipt(cur), {
  receiptId: 'heirloom_receipt_rt-chest', itemId: 'heirloom_cleric', jobId: 'cleric',
  eventId: 'rt-chest', ownerId: OWNER, slotId: SLOT,
}));

// --- 역직렬화 거부: 모순/조작/구버전 ---
const base0 = clone(snapshots[0]);
const baseDone = clone(snapshots[snapshots.length - 1]);
const tampered = [
  ['v1 legacy state', { version: 1, stage: 'cabin_chest', heirloomObtained: false, villageEntered: false, sweepCount: 0, forgePolishReady: false, processedSweepEventIds: [] }],
  ['village without heirloom', { ...base0, villageEntered: true, stage: 'sweep', processedEventIds: ['v'] }],
  ['heirloom without receipt', { ...base0, heirloomObtained: true, stage: 'village_advance', processedEventIds: ['c'] }],
  ['receipt without heirloom', { ...base0, heirloomReceipt: { receiptId: 'heirloom_receipt_c', itemId: 'heirloom_cleric', jobId: 'cleric', eventId: 'c', ownerId: OWNER, slotId: SLOT } }],
  ['receipt job mismatch', { ...baseDone, heirloomReceipt: { ...baseDone.heirloomReceipt, jobId: 'mage', itemId: 'heirloom_mage' } }],
  ['receipt id mismatch', { ...baseDone, heirloomReceipt: { ...baseDone.heirloomReceipt, receiptId: 'heirloom_receipt_other' } }],
  ['receipt event not first', { ...baseDone, processedEventIds: ['zz', ...baseDone.processedEventIds.slice(1)] }],
  ['job changed after receipt', { ...baseDone, jobId: 'mage' }],
  ['forge before sweep done', { ...baseDone, sweepCount: 4, processedEventIds: baseDone.processedEventIds.slice(0, 7) }],
  ['count/eventId mismatch', { ...baseDone, processedEventIds: baseDone.processedEventIds.slice(0, 7) }],
  ['duplicate eventIds', { ...baseDone, processedEventIds: [...baseDone.processedEventIds.slice(0, 7), 'rt-chest'] }],
  ['stage mismatch', { ...base0, stage: 'complete' }],
  ['wrong version', { ...base0, version: 2 }],
  ['extra key', { ...base0, gold: 999 }],
  ['missing key', (() => { const o = { ...base0 }; delete o.jobId; return o; })()],
  ['bad jobId', { ...base0, jobId: 'Bad Job' }],
];
for (const [label, obj] of tampered) {
  check(`deserialize rejects ${label}`, deserializeState(JSON.stringify(obj)) === null);
}
for (const [label, bad] of [['null', null], ['number', 42], ['empty', ''], ['not json', '{oops'], ['array json', '[]'], ['null json', 'null']]) {
  check(`deserialize rejects ${label}`, deserializeState(bad) === null);
}
check('serialize invalid state null', serializeState({ stage: 'complete' }) === null && serializeState(null) === null);

// --- 잘못된 입력 fail-closed (throw 없음) ---
for (const [label, r] of [
  ['null state', applyAct1QuestEvent(null, { type: 'open_cabin_chest', eventId: 'e' })],
  ['garbage state', applyAct1QuestEvent({ foo: 1 }, { type: 'open_cabin_chest', eventId: 'e' })],
  ['null event', applyAct1QuestEvent(s0, null)],
  ['unknown event', applyAct1QuestEvent(s0, { type: 'teleport', eventId: 'e' })],
]) {
  check(`fail-closed ${label}`, r.ok === false && r.changed === false);
}
check('invalid state returns null state',
  applyAct1QuestEvent(null, { type: 'open_cabin_chest', eventId: 'e' }).state === null);
check('objective invalid null', getCurrentObjective(null) === null && getCurrentObjective({}) === null);

// --- 순수성: 소스에 금지 요소 없음 ---
const src = readFileSync(new URL('../src/rpg/act1_quest_chain_v1.mjs', import.meta.url), 'utf8');
for (const banned of ['Math.random', 'Date.now', 'document.', 'window.', 'fetch(', 'localStorage']) {
  check(`no ${banned}`, !src.includes(banned));
}

// --- 닷 8063350493 항목1 반례 회귀 ---
{
  check('shared single export: requirement derived from #739 RELIC_STAGES[1]',
    FORGE_UPGRADE_REQUIREMENT.requiredLevel === ECONOMY_RELIC_STAGES[1].requiredLevel
    && FORGE_UPGRADE_REQUIREMENT.gold === ECONOMY_RELIC_STAGES[1].gold
    && eq(FORGE_UPGRADE_REQUIREMENT.materials, ECONOMY_RELIC_STAGES[1].materials)
    && MAX_LEVEL === 50 && MAX_LEVEL === ECONOMY_MAX_LEVEL
    && src.includes("from '../../modules/act1_economy_balance_v1.mjs'"));
  check('create requires owner/slot binding',
    createAct1QuestChainState('mage') === null
    && createAct1QuestChainState('mage', OWNER) === null
    && createAct1QuestChainState('mage', '', SLOT) === null
    && createAct1QuestChainState('mage', OWNER, '') === null);
  // mage 영수증 owner/slot 변조 저장본 거부 (타 소유자 재사용 차단)
  const mageDone = clone(openCabinChest(mk('mage'), 'evt-chest').state);
  for (const [label, mutate] of [
    ['receipt owner b', (c) => { c.heirloomReceipt.ownerId = 'owner_b'; }],
    ['receipt slot2', (c) => { c.heirloomReceipt.slotId = 'slot_2'; }],
    ['state owner b', (c) => { c.ownerId = 'owner_b'; }],
    ['state slot2', (c) => { c.slotId = 'slot_2'; }],
  ]) {
    const copy = clone(mageDone); mutate(copy);
    check(`deserialize rejects binding tamper ${label}`,
      deserializeState(JSON.stringify(copy)) === null && !isValidAct1QuestChainState(copy));
  }
  check('forge owner mismatch blocked',
    eq(forgeUpgradeReady(r3.state, { ...readyCtx, ownerId: 'owner_b' }).reasons, ['owner_mismatch']));
  check('forge slot mismatch blocked',
    eq(forgeUpgradeReady(r3.state, { ...readyCtx, slotId: 'slot_2' }).reasons, ['slot_mismatch']));
  check('forge heirloom not owned blocked',
    eq(forgeUpgradeReady(r3.state, { ...readyCtx, heirloomItemId: 'heirloom_mage' }).reasons, ['heirloom_not_owned']));
  check('level cap 50: Lv50 ready, Lv51/Lv99 invalid',
    forgeUpgradeReady(r3.state, { ...readyCtx, level: 50 }).ready
    && forgeUpgradeReady(r3.state, { ...readyCtx, level: 51 }).code === 'invalid_context'
    && forgeUpgradeReady(r3.state, { ...readyCtx, level: 99 }).code === 'invalid_context');
}

console.log(`act1_quest_chain_v1 QA: ${checks - failures}/${checks} passed`);
if (failures > 0) process.exit(1);
