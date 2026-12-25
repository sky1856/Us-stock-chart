// QA for act1_quest_chain_v1 v1.1.0 (#741 보완)
// run: node medieval-guild/qa/test_act1_quest_chain_v1.mjs
import { readFileSync } from 'node:fs';
import {
  BLOCK_META, STEPS, SWEEP_TARGET, FORGE_UPGRADE_MIN_LEVEL,
  isValidJobId, heirloomItemIdForJob,
  createAct1QuestChainState, applyAct1QuestEvent,
  openCabinChest, enterVillage, recordSweepDefeat, prepareForgePolish,
  forgeUpgradeReady, getHeirloomReceipt,
  getCurrentObjective, isValidAct1QuestChainState,
  serializeState, deserializeState,
} from '../src/rpg/act1_quest_chain_v1.mjs';

let checks = 0; let failures = 0;
function check(label, cond) {
  checks += 1;
  if (!cond) { failures += 1; console.error(`FAIL: ${label}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const clone = (v) => JSON.parse(JSON.stringify(v));

// --- 메타/직업별 유품ID ---
check('meta id/version', BLOCK_META.id === 'act1_quest_chain_v1' && BLOCK_META.version === '1.1.0');
check('steps order', eq(STEPS.map((s) => s.id), ['cabin_chest', 'village_advance', 'sweep', 'forge_polish']));
check('sweep target 5 / forge min level 12', SWEEP_TARGET === 5 && FORGE_UPGRADE_MIN_LEVEL === 12);
check('heirloom id per job distinct',
  heirloomItemIdForJob('warrior') === 'heirloom_warrior'
  && heirloomItemIdForJob('mage') === 'heirloom_mage'
  && heirloomItemIdForJob('warrior') !== heirloomItemIdForJob('mage'));
for (const bad of ['', 'Warrior', 'a', 'bad job', '9lives', null, 42, undefined]) {
  check(`invalid jobId ${String(bad)}`, !isValidJobId(bad) && heirloomItemIdForJob(bad) === null
    && createAct1QuestChainState(bad) === null);
}

const s0 = createAct1QuestChainState('warrior');
check('initial stage/job', s0.stage === 'cabin_chest' && s0.jobId === 'warrior' && s0.version === 2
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
  receipt: { receiptId: 'heirloom_receipt_evt-chest', itemId: 'heirloom_warrior', jobId: 'warrior', eventId: 'evt-chest' },
}]));
check('receipt in state', eq(r1.state.heirloomReceipt, r1.effects[0].receipt)
  && eq(getHeirloomReceipt(r1.state), r1.effects[0].receipt));
check('stage after chest', r1.state.stage === 'village_advance' && r1.state.heirloomObtained);
check('input not mutated', s0.heirloomObtained === false && s0.heirloomReceipt === null);

// 다른 직업은 다른 유품/영수증
const mage1 = openCabinChest(createAct1QuestChainState('mage'), 'evt-chest');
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
let s = enterVillage(openCabinChest(createAct1QuestChainState('archer'), 'c1').state, 'v1').state;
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

// --- prepareForgePolish vs forgeUpgradeReady 분리 ---
const req = { iron_ore: 3, leather: 1 };
const enough = { iron_ore: 5, leather: 1 };
// 준비 전: Lv12+재료 충분해도 업그레이드 불가
let up = forgeUpgradeReady(s, { level: 12, ownedMaterials: enough, requiredMaterials: req });
check('upgrade blocked before polish prep', !up.ready && eq(up.reasons, ['forge_polish_not_prepared']));
// 준비 자체는 레벨/재료 없이 완료되고 소비도 없다 (초과 소탕 ID 재사용 가능)
const r3 = prepareForgePolish(s, 'kill-6');
check('forge polish prepared', r3.ok && r3.state.forgePolishPrepared && r3.state.stage === 'complete');
check('polish effect is not upgrade-ready', eq(r3.effects, [{
  type: 'forge_polish_prepared', itemId: 'heirloom_archer', upgradeReady: false,
}]));
check('objective complete', getCurrentObjective(r3.state).complete === true);
check('forge duplicate idempotent', prepareForgePolish(r3.state, 'f2').duplicate === true);
// 준비 후에도 Lv11이면 불가, 재료 부족이면 불가, 둘 다 충족해야 가능
up = forgeUpgradeReady(r3.state, { level: 11, ownedMaterials: enough, requiredMaterials: req });
check('upgrade blocked at Lv11', !up.ready && eq(up.reasons, ['level_below_minimum']) && up.minLevel === 12);
up = forgeUpgradeReady(r3.state, { level: 12, ownedMaterials: { iron_ore: 2 }, requiredMaterials: req });
check('upgrade blocked materials missing', !up.ready && eq(up.reasons, ['materials_missing'])
  && eq(up.missingMaterials, [
    { itemId: 'iron_ore', required: 3, owned: 2, missing: 1 },
    { itemId: 'leather', required: 1, owned: 0, missing: 1 },
  ]));
up = forgeUpgradeReady(r3.state, { level: 12, ownedMaterials: enough, requiredMaterials: req });
check('upgrade ready Lv12+materials+prep', up.ready && up.code === 'ready' && eq(up.reasons, []));
check('upgrade ready above Lv12', forgeUpgradeReady(r3.state,
  { level: 30, ownedMaterials: enough, requiredMaterials: req }).ready);
// 판정은 순수: 상태 불변, 반복 호출 동일, eventId 미소비
const beforeUp = clone(r3.state);
forgeUpgradeReady(r3.state, { level: 12, ownedMaterials: enough, requiredMaterials: req });
check('forgeUpgradeReady pure', eq(r3.state, beforeUp));
// fail-closed 컨텍스트
for (const [label, ctx] of [
  ['null context', null],
  ['missing fields', { level: 12 }],
  ['extra key', { level: 12, ownedMaterials: enough, requiredMaterials: req, gold: 1 }],
  ['empty required', { level: 12, ownedMaterials: enough, requiredMaterials: {} }],
  ['zero required', { level: 12, ownedMaterials: enough, requiredMaterials: { iron_ore: 0 } }],
  ['negative owned', { level: 12, ownedMaterials: { iron_ore: -1 }, requiredMaterials: req }],
  ['fractional level', { level: 12.5, ownedMaterials: enough, requiredMaterials: req }],
  ['array materials', { level: 12, ownedMaterials: [], requiredMaterials: req }],
]) {
  const r = forgeUpgradeReady(r3.state, ctx);
  check(`forgeUpgradeReady fail-closed ${label}`, !r.ready && r.code === 'invalid_context');
}
check('forgeUpgradeReady invalid state', forgeUpgradeReady(null,
  { level: 12, ownedMaterials: enough, requiredMaterials: req }).code === 'invalid_state');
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
  // getter가 읽을 때마다 값을 바꿔도 스냅샷 1회 읽기로 일관성 유지
  const base = clone(r2.state);
  let reads = 0;
  Object.defineProperty(base, 'sweepCount', { enumerable: true, get() { reads += 1; return reads === 1 ? 0 : 5; } });
  const r = recordSweepDefeat(base, 'getter-1');
  check('getter state snapshot consistent', r.ok && r.state.sweepCount === 1 && reads === 1);
}
{
  // 재료 맵 mutable 입력 비변이 + 결과와 참조 분리
  const owned = { iron_ore: 5, leather: 1 };
  const required = { iron_ore: 3, leather: 1 };
  const r = forgeUpgradeReady(r3.state, { level: 12, ownedMaterials: owned, requiredMaterials: required });
  check('materials input unchanged', eq(owned, { iron_ore: 5, leather: 1 })
    && eq(required, { iron_ore: 3, leather: 1 }) && r.ready && Object.isFrozen(r));
}

// --- JSON 라운드트립: 모든 단계 ---
let cur = createAct1QuestChainState('cleric');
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
  receiptId: 'heirloom_receipt_rt-chest', itemId: 'heirloom_cleric', jobId: 'cleric', eventId: 'rt-chest',
}));

// --- 역직렬화 거부: 모순/조작/구버전 ---
const base0 = clone(snapshots[0]);
const baseDone = clone(snapshots[snapshots.length - 1]);
const tampered = [
  ['v1 legacy state', { version: 1, stage: 'cabin_chest', heirloomObtained: false, villageEntered: false, sweepCount: 0, forgePolishReady: false, processedSweepEventIds: [] }],
  ['village without heirloom', { ...base0, villageEntered: true, stage: 'sweep', processedEventIds: ['v'] }],
  ['heirloom without receipt', { ...base0, heirloomObtained: true, stage: 'village_advance', processedEventIds: ['c'] }],
  ['receipt without heirloom', { ...base0, heirloomReceipt: { receiptId: 'heirloom_receipt_c', itemId: 'heirloom_cleric', jobId: 'cleric', eventId: 'c' } }],
  ['receipt job mismatch', { ...baseDone, heirloomReceipt: { ...baseDone.heirloomReceipt, jobId: 'mage', itemId: 'heirloom_mage' } }],
  ['receipt id mismatch', { ...baseDone, heirloomReceipt: { ...baseDone.heirloomReceipt, receiptId: 'heirloom_receipt_other' } }],
  ['receipt event not first', { ...baseDone, processedEventIds: ['zz', ...baseDone.processedEventIds.slice(1)] }],
  ['job changed after receipt', { ...baseDone, jobId: 'mage' }],
  ['forge before sweep done', { ...baseDone, sweepCount: 4, processedEventIds: baseDone.processedEventIds.slice(0, 7) }],
  ['count/eventId mismatch', { ...baseDone, processedEventIds: baseDone.processedEventIds.slice(0, 7) }],
  ['duplicate eventIds', { ...baseDone, processedEventIds: [...baseDone.processedEventIds.slice(0, 7), 'rt-chest'] }],
  ['stage mismatch', { ...base0, stage: 'complete' }],
  ['wrong version', { ...base0, version: 3 }],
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

console.log(`act1_quest_chain_v1 QA: ${checks - failures}/${checks} passed`);
if (failures > 0) process.exit(1);
