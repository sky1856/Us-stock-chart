import assert from 'node:assert/strict';
import {
  CREDITS, BRIDGE_LINES, STAT_DEFS, ACT1_COMPLETION_RECORD,
  validateCatalog, scoreStats, planFinaleSummary, planAct2Unlock,
} from '../src/rpg/act1_finale_summary_v48.js';

let pass = 0;
const t = (name, fn) => { fn(); pass++; };
const goodStats = () => ({
  playTimeSec: 7200, level: 20, kills: 500, eliteKills: 20, deaths: 2,
  questsCompleted: 15, collectiblesFound: 12, silverEarned: 30000, bossClearTimeSec: 240,
});
const goodInput = () => ({
  completionRecords: [ACT1_COMPLETION_RECORD], stats: goodStats(), heroNameKo: '잿빛용사',
});

t('catalog ok', () => assert.equal(validateCatalog().ok, true));
t('credits/bridge nonempty unique', () => {
  const ids = [...CREDITS, ...BRIDGE_LINES].map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length);
});
t('summary ok', () => {
  const r = planFinaleSummary(goodInput());
  assert.equal(r.ok, true); assert.equal(r.unlock.actId, 'act2_harbor');
  assert.equal(r.statRows.length, STAT_DEFS.length); assert.equal(r.completionPct, 80);
});
t('grade range', () => assert.ok(['S', 'A', 'B', 'C'].includes(planFinaleSummary(goodInput()).grade)));
t('score deterministic', () => assert.deepEqual(scoreStats(goodStats()), scoreStats(goodStats())));
t('perfect-ish high score', () => {
  const s = { ...goodStats(), collectiblesFound: 15, questsCompleted: 30, level: 30, eliteKills: 40, kills: 1000, deaths: 0 };
  assert.equal(scoreStats(s).grade, 'S');
});
t('no completion record rejected', () => {
  assert.equal(planFinaleSummary({ ...goodInput(), completionRecords: [] }).ok, false);
});
t('forged boss id rejected', () => {
  assert.equal(planFinaleSummary({ ...goodInput(), completionRecords: ['boss_defeat:constructor'] }).ok, false);
  assert.equal(planFinaleSummary({ ...goodInput(), completionRecords: ['boss_defeat:abyss_avatar'] }).ok, false);
});
t('duplicate records rejected', () => {
  assert.equal(planFinaleSummary({ ...goodInput(), completionRecords: [ACT1_COMPLETION_RECORD, ACT1_COMPLETION_RECORD] }).ok, false);
});
t('sparse records rejected', () => {
  const rec = []; rec[1] = ACT1_COMPLETION_RECORD;
  assert.equal(planFinaleSummary({ ...goodInput(), completionRecords: rec }).ok, false);
});
t('throwing getter not executed', () => {
  let calls = 0;
  const input = goodInput();
  Object.defineProperty(input, 'stats', { enumerable: true, get() { calls++; throw new Error('x'); } });
  assert.equal(planFinaleSummary(input).ok, false); assert.equal(calls, 0);
});
t('getter in stats not executed', () => {
  let calls = 0; const s = goodStats();
  Object.defineProperty(s, 'level', { enumerable: true, get() { calls++; return 20; } });
  assert.equal(scoreStats(s).ok, false); assert.equal(calls, 0);
});
t('huge stat rejected', () => assert.equal(scoreStats({ ...goodStats(), kills: 1e250 }).ok, false));
t('MAX_VALUE rejected', () => assert.equal(scoreStats({ ...goodStats(), silverEarned: Number.MAX_VALUE }).ok, false));
t('negative/float/NaN rejected', () => {
  for (const v of [-1, 1.5, NaN, Infinity, '20', null]) assert.equal(scoreStats({ ...goodStats(), level: v }).ok, false);
});
t('collectibles over 15 rejected', () => assert.equal(scoreStats({ ...goodStats(), collectiblesFound: 16 }).ok, false));
t('elite>kills rejected', () => assert.equal(scoreStats({ ...goodStats(), eliteKills: 9999 }).ok, false));
t('missing/extra stat key rejected', () => {
  const s = goodStats(); delete s.deaths; assert.equal(scoreStats(s).ok, false);
  assert.equal(scoreStats({ ...goodStats(), constructor: 1 }).ok, false);
  assert.equal(scoreStats({ ...goodStats(), luck: 1 }).ok, false);
});
t('english hero name rejected', () => assert.equal(planFinaleSummary({ ...goodInput(), heroNameKo: 'Hero' }).ok, false));
t('numeric hero name rejected', () => assert.equal(planFinaleSummary({ ...goodInput(), heroNameKo: 123 }).ok, false));
t('null/array input rejected', () => {
  assert.equal(planFinaleSummary(null).ok, false); assert.equal(planFinaleSummary([]).ok, false);
  assert.equal(scoreStats(null).ok, false);
});
t('unlock ok + atomic save spec', () => {
  const r = planAct2Unlock({ completionRecords: [ACT1_COMPLETION_RECORD], receiptId: 'finale_001', claimedReceiptIds: [] });
  assert.equal(r.ok, true); assert.equal(r.unlockActId, 'act2_harbor');
  assert.deepEqual(r.saveAtomically, ['act2_unlock', 'receipt:finale_001']);
});
t('unlock duplicate receipt pays 0', () => {
  const r = planAct2Unlock({ completionRecords: [ACT1_COMPLETION_RECORD], receiptId: 'finale_001', claimedReceiptIds: ['finale_001'] });
  assert.equal(r.ok, true); assert.equal(r.alreadyClaimed, true); assert.equal(r.unlockActId, null);
});
t('unlock without clear rejected', () => {
  assert.equal(planAct2Unlock({ completionRecords: [], receiptId: 'finale_001', claimedReceiptIds: [] }).ok, false);
});
t('unlock bad receipt/claimed rejected', () => {
  assert.equal(planAct2Unlock({ completionRecords: [ACT1_COMPLETION_RECORD], receiptId: 'constructor', claimedReceiptIds: [] }).ok, false);
  const sparse = []; sparse[1] = 'finale_001';
  assert.equal(planAct2Unlock({ completionRecords: [ACT1_COMPLETION_RECORD], receiptId: 'finale_002', claimedReceiptIds: sparse }).ok, false);
});
t('catalog tamper rejected', () => {
  assert.equal(validateCatalog([{ id: 'x', roleKo: '역할', namesKo: ['이름'] }], BRIDGE_LINES).ok, false);
  assert.equal(validateCatalog(CREDITS, [{ id: 'bridge_x', speakerKo: 'NPC', textKo: 'hello' }]).ok, false);
});
t('frozen output', () => assert.equal(Object.isFrozen(planFinaleSummary(goodInput())), true));

console.log(`BBB10 QA ${pass} pass, 0 fail`);
