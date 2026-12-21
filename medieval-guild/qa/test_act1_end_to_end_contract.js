// CCC5 QA: 1막 엔드투엔드 계약
import assert from 'node:assert/strict';
import {
  ACT1_STAGES, validateCatalog, validateStage, createInitialState, validateState,
  planAdvance, simulateAct1Run, planReconnect, nextStage, levelForXp,
} from '../src/rpg/act1_end_to_end_contract_test.js';

let pass = 0;
const t = (name, fn) => { fn(); pass += 1; console.log('ok', name); };

const fullRun = [
  { eventId: 'e1', type: 'complete_stage', stageId: 'tutorial' },
  { eventId: 'e2', type: 'complete_stage', stageId: 'field' },
  { eventId: 'e3', type: 'complete_stage', stageId: 'catacombs' },
  { eventId: 'e4', type: 'boss_defeat', bossId: 'azgorath', runId: 'run_1' },
  { eventId: 'e5', type: 'unlock_act2' },
];

t('catalog', () => {
  assert.equal(validateCatalog().ok, true);
  assert.equal(ACT1_STAGES.length, 5);
  assert.equal(validateStage({ ...ACT1_STAGES[0], silver: 99999 }).ok, false);
  assert.equal(validateStage({ id: 'constructor' }).ok, false);
});

t('level thresholds', () => {
  assert.equal(levelForXp(0), 1); assert.equal(levelForXp(100), 2);
  assert.equal(levelForXp(1000), 5); assert.equal(levelForXp(1e250), null);
  assert.equal(levelForXp(-1), null); assert.equal(levelForXp(1.5), null);
});

t('full run tutorial to act2 unlock', () => {
  const r = simulateAct1Run(createInitialState(), fullRun);
  assert.equal(r.ok, true);
  assert.equal(r.act2Unlocked, true);
  assert.equal(r.silver, 1350); assert.equal(r.xp, 1000);
  assert.equal(r.state.level, 5);
  assert.deepEqual(r.state.completedStageIds, ['tutorial', 'field', 'catacombs', 'boss', 'act2_unlock']);
  assert.ok(r.state.records.includes('boss_defeat:blood_lord'));
  assert.equal(nextStage(r.state).done, true);
});

t('reconnect after boss defeat, then unlock', () => {
  const mid = simulateAct1Run(createInitialState(), fullRun.slice(0, 4));
  assert.equal(mid.ok, true);
  const back = planReconnect(mid.state);
  assert.equal(back.ok, true); assert.equal(back.bossDefeated, true); assert.equal(back.act2Unlocked, false);
  const done = planAdvance(back.state, { eventId: 'e9', type: 'unlock_act2' });
  assert.equal(done.ok, true); assert.equal(done.state.act2Unlocked, true);
});

t('boss re-defeat with new runId/eventId pays 0 (alias and canonical)', () => {
  const mid = simulateAct1Run(createInitialState(), fullRun.slice(0, 4)).state;
  for (const bossId of ['azgorath', 'blood_lord']) {
    const again = planAdvance(mid, { eventId: 'new_ev', type: 'boss_defeat', bossId, runId: 'run_2' });
    assert.equal(again.ok, true); assert.equal(again.duplicate, true);
    assert.equal(again.silver, 0); assert.equal(again.state.silver, mid.silver);
  }
  const unlock2 = simulateAct1Run(mid, [{ eventId: 'u1', type: 'unlock_act2' }, { eventId: 'u2', type: 'unlock_act2' }]);
  assert.equal(unlock2.ok, true); assert.equal(unlock2.trace[1].duplicate, true);
});

t('out of order and bypass rejected, simulate is atomic', () => {
  const init = createInitialState();
  assert.equal(planAdvance(init, { eventId: 'x', type: 'complete_stage', stageId: 'field' }).ok, false);
  assert.equal(planAdvance(init, { eventId: 'x', type: 'unlock_act2' }).ok, false);
  assert.equal(planAdvance(init, { eventId: 'x', type: 'complete_stage', stageId: 'boss' }).ok, false);
  assert.equal(planAdvance(init, { eventId: 'x', type: 'boss_defeat', bossId: 'fallen_archbishop' }).ok, false);
  const bad = simulateAct1Run(init, [fullRun[0], { eventId: 'x', type: 'unlock_act2' }]);
  assert.equal(bad.ok, false); assert.deepEqual(bad.state, init);
});

t('forged states rejected', () => {
  const init = createInitialState();
  assert.equal(validateState({ ...init, act2Unlocked: true }).ok, false);
  assert.equal(validateState({ ...init, completedStageIds: ['boss'], records: ['boss_defeat:blood_lord'], receipts: ['act1_receipt:boss'], silver: 1000, xp: 1000, level: 5 }).ok, false);
  const mid = simulateAct1Run(init, fullRun.slice(0, 4)).state;
  assert.equal(validateState({ ...mid, records: mid.records.filter((r) => r !== 'boss_defeat:blood_lord') }).ok, false);
  assert.equal(validateState({ ...mid, silver: 0 }).ok, false);
  assert.equal(validateState({ ...mid, level: 99 }).ok, false);
  assert.equal(validateState({ ...mid, receipts: [...mid.receipts, mid.receipts[0]] }).ok, false);
});

t('shared ledger extra entries allowed, own mismatch not', () => {
  const mid = simulateAct1Run(createInitialState(), fullRun.slice(0, 2)).state;
  const shared = { ...mid, records: [...mid.records, 'boss_defeat:fallen_archbishop', 'codex:slime:1'], receipts: [...mid.receipts, 'settle:lst_001'] };
  assert.equal(validateState(shared).ok, true);
  assert.equal(planAdvance(shared, fullRun[2]).ok, true);
});

t('ledger cap and silver overflow checked before success', () => {
  const mid = simulateAct1Run(createInitialState(), fullRun.slice(0, 3)).state;
  const filler = Array.from({ length: 1000 - mid.records.length }, (_, i) => `other:${i}`);
  const full = { ...mid, records: [...mid.records, ...filler] };
  assert.equal(validateState(full).ok, true);
  const r = planAdvance(full, fullRun[3]);
  assert.equal(r.ok, false); assert.equal(r.reason, 'ledger-full'); assert.equal(r.silver, 0);
  const rich = { ...mid, silver: Number.MAX_SAFE_INTEGER };
  const r2 = planAdvance(rich, fullRun[3]);
  assert.equal(r2.ok, false); assert.equal(r2.reason, 'silver-overflow');
});

t('getter not executed, sparse and huge rejected', () => {
  let calls = 0;
  const evil = { ...createInitialState() };
  Object.defineProperty(evil, 'silver', { enumerable: true, get() { calls += 1; throw new Error('boom'); } });
  assert.equal(validateState(evil).ok, false); assert.equal(calls, 0);
  const evilEvent = { eventId: 'e1', type: 'complete_stage' };
  Object.defineProperty(evilEvent, 'stageId', { enumerable: false, get() { calls += 1; throw new Error('boom'); } });
  assert.equal(planAdvance(createInitialState(), evilEvent).ok, false); assert.equal(calls, 0);
  const sparse = createInitialState(); sparse.records = new Array(2);
  assert.equal(validateState(sparse).ok, false);
  assert.equal(validateState({ ...createInitialState(), silver: 1e250 }).ok, false);
  assert.equal(validateState({ ...createInitialState(), xp: Number.MAX_VALUE }).ok, false);
  assert.equal(planAdvance(createInitialState(), { eventId: 'e', type: 'complete_stage', stageId: 'constructor' }).ok, false);
  assert.equal(planAdvance(createInitialState(), { eventId: 42, type: 'complete_stage', stageId: 'tutorial' }).ok, false);
});

t('atomic save spec and fixed receipt keys', () => {
  const r = planAdvance(createInitialState(), fullRun[0]);
  assert.equal(r.ok, true);
  assert.equal(r.receiptId, 'act1_receipt:tutorial');
  assert.ok(r.atomicSave.keys.includes('records') && r.atomicSave.keys.includes('silver'));
  const bossRun = simulateAct1Run(createInitialState(), fullRun.slice(0, 4));
  assert.equal(bossRun.trace[3].silver, 1000);
});

console.log(`\n${pass} pass, 0 fail`);
