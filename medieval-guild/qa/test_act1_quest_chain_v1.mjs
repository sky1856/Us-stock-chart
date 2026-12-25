// QA for act1_quest_chain_v1 — run: node medieval-guild/qa/test_act1_quest_chain_v1.mjs
import { readFileSync } from 'node:fs';
import {
  BLOCK_META, STEPS, SWEEP_TARGET, HEIRLOOM_ITEM_ID,
  createAct1QuestChainState, applyAct1QuestEvent,
  openCabinChest, enterVillage, recordSweepDefeat, prepareForgePolish,
  getCurrentObjective, isValidAct1QuestChainState,
  serializeState, deserializeState,
} from '../src/rpg/act1_quest_chain_v1.mjs';

let checks = 0; let failures = 0;
function check(label, cond) {
  checks += 1;
  if (!cond) { failures += 1; console.error(`FAIL: ${label}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// --- 메타/초기 상태 ---
check('meta id', BLOCK_META.id === 'act1_quest_chain_v1');
check('steps order', eq(STEPS.map((s) => s.id), ['cabin_chest', 'village_advance', 'sweep', 'forge_polish']));
check('sweep target 5', SWEEP_TARGET === 5);
const s0 = createAct1QuestChainState();
check('initial stage', s0.stage === 'cabin_chest' && !s0.heirloomObtained && s0.sweepCount === 0);
check('initial objective', getCurrentObjective(s0).stepId === 'cabin_chest');
check('initial frozen', Object.isFrozen(s0) && Object.isFrozen(s0.processedSweepEventIds));

// --- 역행금지: 선행 미완료 후행 이벤트 거부, 상태 불변 ---
for (const [label, r] of [
  ['village before chest', enterVillage(s0)],
  ['sweep before village', recordSweepDefeat(s0, 'kill-1')],
  ['forge before sweep', prepareForgePolish(s0)],
]) {
  check(`${label} rejected`, !r.ok && r.code === 'prerequisite_not_met' && !r.changed && r.effects.length === 0);
  check(`${label} state unchanged`, eq(r.state, s0));
}

// --- 정상 체인: 상자→유품 ---
const r1 = openCabinChest(s0);
check('chest ok', r1.ok && r1.changed && !r1.duplicate);
check('heirloom granted once in effects', eq(r1.effects, [{ type: 'grant_item', itemId: HEIRLOOM_ITEM_ID, quantity: 1 }]));
check('stage after chest', r1.state.stage === 'village_advance' && r1.state.heirloomObtained);
check('input not mutated', s0.heirloomObtained === false && s0.stage === 'cabin_chest');

// 멱등: 상자 재열기
const r1b = openCabinChest(r1.state);
check('chest duplicate idempotent', r1b.ok && r1b.duplicate && !r1b.changed && r1b.effects.length === 0 && eq(r1b.state, r1.state));

// --- 마을 진출 ---
check('sweep still blocked before village', !recordSweepDefeat(r1.state, 'kill-1').ok);
const r2 = enterVillage(r1.state);
check('village ok', r2.ok && r2.state.stage === 'sweep' && r2.state.villageEntered);
check('village duplicate idempotent', enterVillage(r2.state).duplicate === true);
check('objective sweep 0/5', eq(getCurrentObjective(r2.state).progress, { current: 0, target: 5 }));

// --- 소탕 0/5 ---
let s = r2.state;
check('forge blocked at 0/5', !prepareForgePolish(s).ok);
for (let i = 1; i <= 5; i += 1) {
  const r = recordSweepDefeat(s, `kill-${i}`);
  check(`sweep ${i}/5`, r.ok && r.changed && r.state.sweepCount === i);
  check(`sweep ${i} progress effect`, r.effects[0].type === 'sweep_progress' && r.effects[0].current === i);
  s = r.state;
  if (i < 5) {
    check(`forge blocked at ${i}/5`, !prepareForgePolish(s).ok);
    check(`objective ${i}/5`, eq(getCurrentObjective(s).progress, { current: i, target: 5 }));
  }
}
check('stage forge_polish at 5/5', s.stage === 'forge_polish');
// 멱등: 같은 eventId 재전송, 초과 처치
check('sweep same eventId duplicate', recordSweepDefeat(s, 'kill-3').duplicate === true);
const over = recordSweepDefeat(s, 'kill-6');
check('sweep over target no-op', over.ok && over.duplicate && over.state.sweepCount === 5);
// 역행금지: 완료 단계 재전송이 상태를 되돌리지 않음
check('chest replay no regression', eq(openCabinChest(s).state, s));
check('village replay no regression', eq(enterVillage(s).state, s));

// --- 대장간 연마 준비 → 완료 ---
const r3 = prepareForgePolish(s);
check('forge polish ready', r3.ok && r3.state.forgePolishReady && r3.state.stage === 'complete');
check('forge effect', eq(r3.effects, [{ type: 'forge_polish_ready', itemId: HEIRLOOM_ITEM_ID }]));
check('objective complete', getCurrentObjective(r3.state).complete === true);
check('forge duplicate idempotent', prepareForgePolish(r3.state).duplicate === true);
check('all replays after complete are duplicates',
  [openCabinChest(r3.state), enterVillage(r3.state), recordSweepDefeat(r3.state, 'kill-1'), prepareForgePolish(r3.state)]
    .every((r) => r.ok && r.duplicate && eq(r.state, r3.state)));

// --- JSON 라운드트립: 모든 단계 ---
let cur = createAct1QuestChainState();
const snapshots = [cur];
cur = openCabinChest(cur).state; snapshots.push(cur);
cur = enterVillage(cur).state; snapshots.push(cur);
for (let i = 1; i <= 5; i += 1) { cur = recordSweepDefeat(cur, `rt-${i}`).state; snapshots.push(cur); }
cur = prepareForgePolish(cur).state; snapshots.push(cur);
for (const [i, snap] of snapshots.entries()) {
  const json = serializeState(snap);
  check(`roundtrip ${i} serialize`, typeof json === 'string');
  const back = deserializeState(json);
  check(`roundtrip ${i} equal`, eq(back, snap));
  check(`roundtrip ${i} re-serialize stable`, serializeState(back) === json);
  check(`roundtrip ${i} frozen+valid`, Object.isFrozen(back) && isValidAct1QuestChainState(back));
}
// 라운드트립 후 이어서 진행 가능(세이브/로드 연속성)
const mid = deserializeState(serializeState(snapshots[4])); // 소탕 2/5
check('resume after load', recordSweepDefeat(mid, 'rt-3').state.sweepCount === 3);
check('loaded duplicate still duplicate', recordSweepDefeat(mid, 'rt-1').duplicate === true);

// --- 역직렬화 거부: 모순/조작 상태 ---
const base = JSON.parse(serializeState(snapshots[0]));
const tampered = [
  ['village without heirloom', { ...base, villageEntered: true, stage: 'sweep' }],
  ['sweep without village', { ...base, heirloomObtained: true, sweepCount: 1, processedSweepEventIds: ['x'], stage: 'village_advance' }],
  ['forge before sweep done', { ...base, heirloomObtained: true, villageEntered: true, forgePolishReady: true, stage: 'complete' }],
  ['sweep over target', { ...base, heirloomObtained: true, villageEntered: true, sweepCount: 6, processedSweepEventIds: ['a', 'b', 'c', 'd', 'e', 'f'], stage: 'forge_polish' }],
  ['count/id mismatch', { ...base, heirloomObtained: true, villageEntered: true, sweepCount: 2, processedSweepEventIds: ['a'], stage: 'sweep' }],
  ['duplicate ids', { ...base, heirloomObtained: true, villageEntered: true, sweepCount: 2, processedSweepEventIds: ['a', 'a'], stage: 'sweep' }],
  ['stage mismatch', { ...base, stage: 'complete' }],
  ['wrong version', { ...base, version: 2 }],
  ['extra key', { ...base, gold: 999 }],
  ['missing key', (() => { const o = { ...base }; delete o.stage; return o; })()],
  ['non-integer count', { ...base, sweepCount: 1.5 }],
  ['bad event id', { ...base, heirloomObtained: true, villageEntered: true, sweepCount: 1, processedSweepEventIds: ['bad id!'], stage: 'sweep' }],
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
  ['null state', applyAct1QuestEvent(null, { type: 'open_cabin_chest' })],
  ['garbage state', applyAct1QuestEvent({ foo: 1 }, { type: 'open_cabin_chest' })],
  ['null event', applyAct1QuestEvent(s0, null)],
  ['unknown event', applyAct1QuestEvent(s0, { type: 'teleport' })],
  ['event extra key', applyAct1QuestEvent(s0, { type: 'open_cabin_chest', gold: 1 })],
  ['sweep missing eventId', applyAct1QuestEvent(r2.state, { type: 'sweep_defeat' })],
  ['sweep bad eventId', recordSweepDefeat(r2.state, 'bad id!')],
  ['sweep empty eventId', recordSweepDefeat(r2.state, '')],
]) {
  check(`fail-closed ${label}`, r.ok === false && r.changed === false);
}
check('invalid state returns null state', applyAct1QuestEvent(null, { type: 'open_cabin_chest' }).state === null);
check('objective invalid null', getCurrentObjective(null) === null && getCurrentObjective({}) === null);

// --- 순수성: 소스에 금지 요소 없음 ---
const src = readFileSync(new URL('../src/rpg/act1_quest_chain_v1.mjs', import.meta.url), 'utf8');
for (const banned of ['Math.random', 'Date.now', 'document.', 'window.', 'fetch(', 'localStorage']) {
  check(`no ${banned}`, !src.includes(banned));
}

console.log(`act1_quest_chain_v1 QA: ${checks - failures}/${checks} passed`);
if (failures > 0) process.exit(1);
