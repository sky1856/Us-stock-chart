// QA for act1_economy_balance_v1 v1.1.0 (#739 닷 HOLD 보완)
// run: node medieval-guild/modules/test_act1_economy_balance_v1.mjs
import { readFileSync } from 'node:fs';
import {
  MODULE_ID, VERSION, BLOCK_META, MAX_LEVEL, MAX_RELIC_STAGE,
  LEVEL_CURVE, TOTAL_EXP_TO_MAX,
  TOTAL_GOLD_REWARD_TABLE_SUM, TOTAL_LEVEL_UP_GOLD_GRANTED, TOTAL_GOLD_REWARD_TO_MAX,
  MATERIAL_IDS, RELIC_STAGES, RELIC_TOTAL_GOLD,
  expToNextLevel, cumulativeExpForLevel, goldRewardForLevel, levelForTotalExp,
  getRelicStageCost, createEconomyState, restoreEconomyState,
  grantExp, earnGold, spendGold, upgradeRelic,
  sellRelic, dismantleRelic, canSellRelic,
} from './act1_economy_balance_v1.js';

let checks = 0;
let failures = 0;
function check(label, condition) {
  checks += 1;
  if (!condition) { failures += 1; console.error(`FAIL: ${label}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const BAD = [-1, NaN, Infinity, -Infinity, 1.5, '10', null, undefined, {}, [], true];
const OWNER = 'hero_1';
let txSeq = 0;
const tx = () => `tx_${(txSeq += 1)}`;
const req = (extra = {}) => ({ ownerId: OWNER, txId: tx(), ...extra });

// --- meta / purity ---
check('id/version', MODULE_ID === 'act1_economy_balance_v1' && VERSION === '1.1.0');
check('meta frozen+flags', Object.isFrozen(BLOCK_META) && BLOCK_META.relicTable === 'single_5_stage'
  && BLOCK_META.relicSellable === false && BLOCK_META.relicFailRate === 0);
check('tables frozen deep', Object.isFrozen(LEVEL_CURVE) && Object.isFrozen(RELIC_STAGES)
  && Object.isFrozen(RELIC_STAGES[1].materials));
const src = readFileSync(new URL('./act1_economy_balance_v1.js', import.meta.url), 'utf8');
check('no random/clock/io', !/Math\.random|Date\.|performance\.|fetch\(|require\(|from 'node:/.test(src));
check('87242 vs 87197 comment present', src.includes('87242') && src.includes('87197'));

// --- 곡선 + 87242/87197 ---
check('curve 50', LEVEL_CURVE.length === 50 && MAX_LEVEL === 50 && TOTAL_EXP_TO_MAX === 648901);
check('table sum 87242', TOTAL_GOLD_REWARD_TABLE_SUM === 87242 && TOTAL_GOLD_REWARD_TO_MAX === 87242
  && LEVEL_CURVE.reduce((s, r) => s + r.goldReward, 0) === 87242);
check('granted 87197 = 87242-45(Lv1)', TOTAL_LEVEL_UP_GOLD_GRANTED === 87197
  && goldRewardForLevel(1).goldReward === 45
  && TOTAL_GOLD_REWARD_TABLE_SUM - TOTAL_LEVEL_UP_GOLD_GRANTED === 45);
check('curve boundaries', levelForTotalExp(0).level === 1 && levelForTotalExp(110).level === 2
  && levelForTotalExp(TOTAL_EXP_TO_MAX).level === 50
  && levelForTotalExp(TOTAL_EXP_TO_MAX + 9).capped === true);
for (const row of LEVEL_CURVE) check(`level exact Lv${row.level}`, levelForTotalExp(row.cumulativeExp).level === row.level);
for (const bad of [0, 51, -1, NaN, Infinity, 2.5, '3', null]) {
  check(`invalid level ${String(bad)}`, !expToNextLevel(bad).ok && !goldRewardForLevel(bad).ok
    && !cumulativeExpForLevel(bad).ok);
}
for (const bad of BAD) check(`levelForTotalExp bad ${String(bad)}`, !levelForTotalExp(bad).ok);

// --- 단일 5단계표 정확값 ---
check('material ids', eq([...MATERIAL_IDS],
  ['iron', 'leather', 'steel', 'blue_gemstone', 'holy_ore', 'officer_token', 'eternal_ember', 'relic_shard']));
check('single table exact', eq(RELIC_STAGES.map((s) => [s.stage, s.requiredLevel, s.gold, s.materials]), [
  [1, 1, 0, {}],
  [2, 12, 150, { iron: 8, leather: 4 }],
  [3, 24, 600, { steel: 10, blue_gemstone: 3 }],
  [4, 36, 2000, { holy_ore: 8, officer_token: 2 }],
  [5, 45, 5000, { eternal_ember: 1, relic_shard: 3 }],
]) && MAX_RELIC_STAGE === 5 && RELIC_TOTAL_GOLD === 7750);
check('stage cost api', getRelicStageCost(1).gold === 0 && getRelicStageCost(5).requiredLevel === 45
  && eq(getRelicStageCost(2).materials, { iron: 8, leather: 4 }));
for (const bad of [0, 6, -1, 1.5, NaN, '2', null]) check(`invalid stage ${String(bad)}`, !getRelicStageCost(bad).ok);

// --- create: 신규 전용 ---
const created = createEconomyState({ ownerId: OWNER });
check('create fresh', created.ok && created.created === true && created.restored === false
  && created.state.level === 1 && created.state.totalExp === 0 && created.state.relicStage === 0
  && created.state.gold === 0 && eq(created.state.receipts, [])
  && Object.isFrozen(created.state) && Object.isFrozen(created.state.materials));
check('create with starting grant', createEconomyState(
  { ownerId: OWNER, gold: 100, materials: { iron: 8 } }).state.materials.iron === 8);
for (const extra of [{ totalExp: 999 }, { level: 50 }, { relicStage: 5 }, { receipts: [] }, { appliedTxIds: [] }]) {
  const r = createEconomyState({ ownerId: OWNER, ...extra });
  check(`create rejects restore field ${Object.keys(extra)[0]}`, !r.ok && r.reason === 'unknown_key' && r.state === null);
}
for (const bad of [undefined, null, {}, { ownerId: '' }, { ownerId: '__proto__' }, { ownerId: 7 },
  { ownerId: OWNER, gold: -1 }, { ownerId: OWNER, gold: 1.5 }, { ownerId: OWNER, materials: { mithril: 1 } },
  { ownerId: OWNER, materials: { iron: -1 } }, { ownerId: OWNER, materials: { iron: NaN } }]) {
  check(`create bad ${JSON.stringify(bad)}`, !createEconomyState(bad).ok);
}

// --- 전체 흐름: Lv1→50 지급 87197, 게이트 통과 강화 1..5 ---
let st = createEconomyState({
  ownerId: OWNER, gold: 10000,
  materials: { iron: 8, leather: 4, steel: 10, blue_gemstone: 3, holy_ore: 8, officer_token: 2, eternal_ember: 1, relic_shard: 3 },
}).state;
let r = upgradeRelic(st, req({ targetStage: 1 }));
check('stage1 free at Lv1', r.ok && r.state.relicStage === 1 && r.state.gold === 10000
  && r.receipt.type === 'relic_upgrade' && r.receipt.goldCost === 0);
st = r.state;
r = upgradeRelic(st, req({ targetStage: 2 }));
check('level gate Lv1<12 blocks stage2, no charge', !r.ok && r.reason === 'level_gate'
  && r.state.gold === 10000 && r.state.materials.iron === 8 && r.state.receipts.length === 1);

const expTo = (lv) => cumulativeExpForLevel(lv).cumulativeExp;
let grant = grantExp(st, req({ amount: expTo(12) }));
check('grant to Lv12', grant.ok && grant.state.level === 12 && grant.receipt.fromLevel === 1
  && grant.receipt.toLevel === 12);
st = grant.state;
r = upgradeRelic(st, req({ targetStage: 2 }));
check('stage2 exact cost', r.ok && r.state.gold === st.gold - 150
  && r.state.materials.iron === 0 && r.state.materials.leather === 0);
st = r.state;
for (const [lv, stage] of [[24, 3], [36, 4], [45, 5]]) {
  const g = grantExp(st, req({ amount: expTo(lv) - st.totalExp }));
  check(`grant to Lv${lv}`, g.ok && g.state.level === lv);
  st = g.state;
  const u = upgradeRelic(st, req({ targetStage: stage }));
  check(`stage${stage} at Lv${lv}`, u.ok && u.state.relicStage === stage);
  st = u.state;
}
check('all materials consumed', Object.values(st.materials).every((v) => v === 0));
const finalGrant = grantExp(st, req({ amount: TOTAL_EXP_TO_MAX - st.totalExp }));
check('grant to Lv50', finalGrant.ok && finalGrant.state.level === 50);
st = finalGrant.state;
const levelUpGold = st.receipts.filter((x) => x.type === 'grant_exp')
  .reduce((s, x) => s + x.goldReward, 0);
check('actual Lv1->50 gold granted = 87197 (not 87242)', levelUpGold === 87197);
check('gold reconciles: 10000+87197-7750', st.gold === 10000 + 87197 - 7750);
check('max stage duplicate/skip rejected', upgradeRelic(st, req({ targetStage: 5 })).reason === 'duplicate_stage'
  && upgradeRelic(st, req({ targetStage: 6 })).reason === 'invalid_stage');

// --- 소유권 ---
const fresh = createEconomyState({ ownerId: OWNER, gold: 500 }).state;
for (const [label, fn] of [
  ['grantExp', () => grantExp(fresh, { ownerId: 'thief', txId: tx(), amount: 10 })],
  ['earnGold', () => earnGold(fresh, { ownerId: 'thief', txId: tx(), amount: 10 })],
  ['spendGold', () => spendGold(fresh, { ownerId: 'thief', txId: tx(), amount: 10 })],
  ['upgradeRelic', () => upgradeRelic(fresh, { ownerId: 'thief', txId: tx(), targetStage: 1 })],
  ['sellRelic', () => sellRelic(fresh, { ownerId: 'thief' })],
  ['dismantleRelic', () => dismantleRelic(fresh, { ownerId: 'thief' })],
]) {
  const out = fn();
  check(`owner_mismatch ${label}`, !out.ok && out.reason === 'owner_mismatch' && eq(out.state, fresh));
}
check('missing/bad owner', grantExp(fresh, { txId: tx(), amount: 1 }).reason === 'invalid_owner_id'
  && grantExp(fresh, { ownerId: '__proto__', txId: tx(), amount: 1 }).reason === 'invalid_owner_id');

// --- 거래영수증 중복방지 ---
const e1 = earnGold(fresh, { ownerId: OWNER, txId: 'pay_1', amount: 100 });
check('earn ok + receipt appended', e1.ok && e1.state.gold === 600 && e1.state.receipts.length === 1
  && e1.receipt.txId === 'pay_1' && Object.isFrozen(e1.receipt));
const dup = earnGold(e1.state, { ownerId: OWNER, txId: 'pay_1', amount: 100 });
check('duplicate txId rejected, no double credit', !dup.ok && dup.reason === 'duplicate_tx_id'
  && dup.state.gold === 600 && dup.state.receipts.length === 1);
check('duplicate txId across op types', spendGold(e1.state, { ownerId: OWNER, txId: 'pay_1', amount: 1 }).reason === 'duplicate_tx_id'
  && upgradeRelic(e1.state, { ownerId: OWNER, txId: 'pay_1', targetStage: 1 }).reason === 'duplicate_tx_id'
  && grantExp(e1.state, { ownerId: OWNER, txId: 'pay_1', amount: 1 }).reason === 'duplicate_tx_id');
const failedSpend = spendGold(e1.state, { ownerId: OWNER, txId: 'pay_2', amount: 99999 });
check('failed op leaves no receipt', !failedSpend.ok && failedSpend.reason === 'insufficient_gold'
  && failedSpend.state.receipts.length === 1);
check('txId reusable after failure', spendGold(e1.state, { ownerId: OWNER, txId: 'pay_2', amount: 50 }).ok);
for (const badTx of [undefined, '', 'a b', '__proto__', 42, null]) {
  check(`invalid txId ${String(badTx)}`,
    earnGold(fresh, { ownerId: OWNER, txId: badTx, amount: 1 }).reason === 'invalid_tx_id');
}
for (const bad of BAD) {
  check(`earn bad amount ${String(bad)}`, !earnGold(fresh, req({ amount: bad })).ok);
  check(`grant bad amount ${String(bad)}`, !grantExp(fresh, req({ amount: bad })).ok);
}

// --- 단계 규칙/비용 부족 ---
check('stage skip rejected', upgradeRelic(fresh, req({ targetStage: 2 })).reason === 'stage_skip');
const poor = createEconomyState({ ownerId: OWNER }).state;
const poorLv = grantExp(poor, req({ amount: expTo(12) })).state;
const poorStage1 = upgradeRelic(poorLv, req({ targetStage: 1 })).state;
check('insufficient material (gold from levelup enough)',
  upgradeRelic(poorStage1, req({ targetStage: 2 })).reason === 'insufficient_material');
const broke = { ...poorStage1, gold: 0, materials: { ...poorStage1.materials, iron: 8, leather: 4 } };
check('insufficient gold', upgradeRelic(broke, req({ targetStage: 2 })).reason === 'insufficient_gold');
check('sell/dismantle always rejected for owner',
  sellRelic(fresh, { ownerId: OWNER }).reason === 'relic_not_sellable'
  && dismantleRelic(fresh, { ownerId: OWNER }).reason === 'relic_not_dismantlable'
  && canSellRelic().sellable === false);

// --- restore: 저장본 전용 + 정합성 ---
const saved = JSON.parse(JSON.stringify(st));
const restored = restoreEconomyState(saved);
check('restore ok, flags, deep copy', restored.ok && restored.restored === true && restored.created === false
  && eq(restored.state, st) && restored.state !== saved && Object.isFrozen(restored.state.receipts));
check('restored state still duplicate-protected',
  earnGold(restored.state, { ownerId: OWNER, txId: st.receipts[0].txId, amount: 1 }).reason === 'duplicate_tx_id');
const tamper = (label, mutate, reason) => {
  const copy = JSON.parse(JSON.stringify(st));
  mutate(copy);
  const out = restoreEconomyState(copy);
  check(`restore tamper ${label}`, !out.ok && (!reason || out.reason === reason) && out.state === null);
};
tamper('level mismatch', (c) => { c.level = 49; }, 'level_mismatch');
tamper('stage without receipts', (c) => { c.receipts = c.receipts.filter((x) => x.type !== 'relic_upgrade'); }, 'receipt_mismatch');
tamper('exp without receipts', (c) => { c.receipts = c.receipts.filter((x) => x.type !== 'grant_exp'); }, 'receipt_mismatch');
tamper('duplicate txId in ledger', (c) => { c.receipts[1].txId = c.receipts[0].txId; }, 'duplicate_tx_id');
tamper('receipt owner mismatch', (c) => { c.receipts[0].ownerId = 'thief'; }, 'owner_mismatch');
tamper('receipt goldCost forged', (c) => {
  c.receipts.find((x) => x.type === 'relic_upgrade' && x.toStage === 5).goldCost = 0;
}, 'receipt_mismatch');
tamper('receipt materials forged', (c) => {
  c.receipts.find((x) => x.type === 'relic_upgrade' && x.toStage === 2).materialsCost = { iron: 1, leather: 4 };
}, 'receipt_mismatch');
tamper('grant goldReward forged', (c) => {
  c.receipts.find((x) => x.type === 'grant_exp').goldReward += 45;
}, 'receipt_mismatch');
tamper('unknown field', (c) => { c.admin = true; }, 'unknown_key');
tamper('missing receipts', (c) => { delete c.receipts; }, 'missing_field');
tamper('negative gold', (c) => { c.gold = -1; }, 'invalid_amount');
tamper('unknown material', (c) => { c.materials.mithril = 1; }, 'unknown_key');
// 레벨 게이트 위반 저장본: Lv12 미만인데 2단계 (영수증까지 갖춘 위조)
{
  const s1 = upgradeRelic(createEconomyState({ ownerId: OWNER, gold: 1000, materials: { iron: 8, leather: 4 } }).state,
    req({ targetStage: 1 })).state;
  const forged = JSON.parse(JSON.stringify(s1));
  forged.relicStage = 2;
  forged.receipts.push({
    txId: 'forged_1', type: 'relic_upgrade', ownerId: OWNER,
    fromStage: 1, toStage: 2, goldCost: 150, materialsCost: { iron: 8, leather: 4 },
  });
  check('restore level_gate forged stage2 at Lv1', restoreEconomyState(forged).reason === 'level_gate');
  check('mutation on forged state also rejected', earnGold(forged, req({ amount: 1 })).reason === 'level_gate');
}
// create 결과는 restore 가능(빈 원장 정합), restore 입력으로 create 흉내 불가
check('fresh state restores', restoreEconomyState(JSON.parse(JSON.stringify(fresh))).ok);
check('create cannot take saved state', !createEconomyState(JSON.parse(JSON.stringify(st))).ok);

// --- 입력 변형 없음 / hostile 입력 ---
const input = JSON.parse(JSON.stringify(fresh));
const inputJson = JSON.stringify(input);
earnGold(input, req({ amount: 5 }));
check('input not mutated', JSON.stringify(input) === inputJson);
const hostile = {};
Object.defineProperty(hostile, 'ownerId', { enumerable: true, get() { throw new Error('boom'); } });
check('throwing getter fail-closed', !createEconomyState(hostile).ok && !restoreEconomyState(hostile).ok);
check('null/garbage states', !earnGold(null, req({ amount: 1 })).ok
  && !grantExp('x', req({ amount: 1 })).ok && !upgradeRelic([], req({ targetStage: 1 })).ok);

console.log(`act1_economy_balance_v1 QA: ${checks - failures}/${checks} PASS, failures=${failures}`);
if (failures > 0) process.exit(1);
