// QA for act1_economy_balance_v1 v1.3.0 (#739 닷 8063350493 항목1 보완)
// run: node medieval-guild/modules/test_act1_economy_balance_v1.mjs
import { readFileSync } from 'node:fs';
import {
  MODULE_ID, VERSION, BLOCK_META, MAX_LEVEL, MAX_RELIC_STAGE,
  LEVEL_CURVE, TOTAL_EXP_TO_MAX,
  TOTAL_GOLD_REWARD_TABLE_SUM, TOTAL_LEVEL_UP_GOLD_GRANTED, TOTAL_GOLD_REWARD_TO_MAX,
  MATERIAL_IDS, RELIC_STAGES, RELIC_TOTAL_GOLD,
  expToNextLevel, cumulativeExpForLevel, goldRewardForLevel, levelForTotalExp,
  getRelicStageCost, createEconomyState, restoreEconomyState,
  grantExp, earnGold, spendGold, earnMaterial, upgradeRelic, OPENING_GOLD,
  sellRelic, dismantleRelic, canSellRelic,
} from './act1_economy_balance_v1.js';
import * as economyJs from './act1_economy_balance_v1.js';
import * as economyMjs from './act1_economy_balance_v1.mjs';

let checks = 0;
let failures = 0;
function check(label, condition) {
  checks += 1;
  if (!condition) { failures += 1; console.error(`FAIL: ${label}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const BAD = [-1, NaN, Infinity, -Infinity, 1.5, '10', null, undefined, {}, [], true];
const OWNER = 'hero_1';
const SLOT = 'slot_1';
const JOB = 'warrior';
const mk = (ownerId = OWNER, slotId = SLOT, jobId = JOB) =>
  createEconomyState({ ownerId, slotId, jobId }).state;
const seed = (state, gold = 0, materials = {}) => {
  let cur = state;
  if (gold > 0) cur = earnGold(cur, req({ amount: gold })).state;
  for (const [materialId, amount] of Object.entries(materials)) {
    if (amount > 0) cur = earnMaterial(cur, req({ materialId, amount })).state;
  }
  return cur;
};
let txSeq = 0;
const tx = () => `tx_${(txSeq += 1)}`;
const req = (extra = {}) => ({ ownerId: OWNER, slotId: SLOT, txId: tx(), ...extra });
// #741 오두막 상자 수령영수증 형식 (stage1 무료 강화 게이트)
const CHEST = {
  receiptId: 'heirloom_receipt_evt-chest', itemId: 'heirloom_warrior',
  jobId: 'warrior', eventId: 'evt-chest', ownerId: OWNER, slotId: SLOT,
};

// --- meta / purity ---
check('id/version', MODULE_ID === 'act1_economy_balance_v1' && VERSION === '1.3.0');
check('meta frozen+flags', Object.isFrozen(BLOCK_META) && BLOCK_META.relicTable === 'single_5_stage'
  && BLOCK_META.relicSellable === false && BLOCK_META.relicFailRate === 0);
check('tables frozen deep', Object.isFrozen(LEVEL_CURVE) && Object.isFrozen(RELIC_STAGES)
  && Object.isFrozen(RELIC_STAGES[1].materials));
const src = readFileSync(new URL('./act1_economy_balance_v1.js', import.meta.url), 'utf8');
check('no random/clock/io', !/Math\.random|Date\.|performance\.|fetch\(|require\(|from 'node:/.test(src));
check('87242 vs 87197 comment present', src.includes('87242') && src.includes('87197'));
// .mjs 단일 기준: 재export만, 구 v1.0.0 직업별표 export 없음, 참조 동일
const mjsSrc = readFileSync(new URL('./act1_economy_balance_v1.mjs', import.meta.url), 'utf8');
check('.mjs re-export only', mjsSrc.includes("export * from './act1_economy_balance_v1.js'")
  && !/CLASSES|RELICS|STAGE_COSTS|1\.0\.0/.test(mjsSrc) && mjsSrc.length < 1000);
check('.mjs same references as .js', economyMjs.VERSION === economyJs.VERSION
  && economyMjs.RELIC_STAGES === economyJs.RELIC_STAGES
  && economyMjs.upgradeRelic === economyJs.upgradeRelic
  && economyMjs.CLASSES === undefined && economyMjs.RELICS === undefined
  && economyMjs.getRelic === undefined);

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
const created = createEconomyState({ ownerId: OWNER, slotId: SLOT, jobId: JOB });
check('create fresh', created.ok && created.created === true && created.restored === false
  && created.state.level === 1 && created.state.totalExp === 0 && created.state.relicStage === 0
  && created.state.gold === 0 && created.state.receipts.length === 1
  && created.state.receipts[0].type === 'opening_balance'
  && created.state.receipts[0].gold === 0
  && Object.isFrozen(created.state) && Object.isFrozen(created.state.materials));
check('opening canonical 0/0, gold/materials injection rejected', (() => {
  const c = createEconomyState({ ownerId: OWNER, slotId: SLOT, jobId: JOB });
  return OPENING_GOLD === 0 && c.state.gold === 0
    && Object.values(c.state.materials).every((v) => v === 0)
    && c.state.receipts[0].gold === 0 && c.state.receipts[0].ownerId === OWNER
    && c.state.receipts[0].slotId === SLOT && c.state.receipts[0].jobId === JOB
    && createEconomyState({ ownerId: OWNER, slotId: SLOT, jobId: JOB, gold: 9999 }).reason === 'unknown_key'
    && createEconomyState({ ownerId: OWNER, slotId: SLOT, jobId: JOB, materials: { iron: 8 } }).reason === 'unknown_key';
})());
check('earnGold/earnMaterial ledger grants', (() => {
  const seeded = seed(mk(), 100, { iron: 8 });
  return seeded.gold === 100 && seeded.materials.iron === 8
    && seeded.receipts.map((x) => x.type).join(',') === 'opening_balance,earn_gold,earn_material'
    && restoreEconomyState(JSON.parse(JSON.stringify(seeded))).ok;
})());
check('opening txId reserved', earnGold(created.state,
  { ownerId: OWNER, slotId: SLOT, txId: 'opening_balance', amount: 1 }).reason === 'duplicate_tx_id');
for (const extra of [{ totalExp: 999 }, { level: 50 }, { relicStage: 5 }, { receipts: [] }, { appliedTxIds: [] }]) {
  const r = createEconomyState({ ownerId: OWNER, slotId: SLOT, jobId: JOB, ...extra });
  check(`create rejects restore field ${Object.keys(extra)[0]}`, !r.ok && r.reason === 'unknown_key' && r.state === null);
}
for (const bad of [undefined, null, {}, { ownerId: '' }, { ownerId: '__proto__' }, { ownerId: 7 },
  { ownerId: OWNER }, { ownerId: OWNER, slotId: SLOT },
  { ownerId: OWNER, slotId: '', jobId: JOB }, { ownerId: OWNER, slotId: SLOT, jobId: 'Warrior' },
  { ownerId: OWNER, slotId: SLOT, jobId: JOB, gold: -1 },
  { ownerId: OWNER, slotId: SLOT, jobId: JOB, materials: { mithril: 1 } }]) {
  check(`create bad ${JSON.stringify(bad)}`, !createEconomyState(bad).ok);
}

// --- 전체 흐름: Lv1→50 지급 87197, 게이트 통과 강화 1..5 ---
let st = seed(mk(), 10000,
  { iron: 8, leather: 4, steel: 10, blue_gemstone: 3, holy_ore: 8, officer_token: 2, eternal_ember: 1, relic_shard: 3 });
let r = upgradeRelic(st, req({ targetStage: 1, chestReceipt: CHEST }));
check('stage1 free at Lv1 with chest receipt', r.ok && r.state.relicStage === 1 && r.state.gold === 10000
  && r.receipt.type === 'relic_upgrade' && r.receipt.goldCost === 0
  && eq(r.receipt.chestReceipt, CHEST));
st = r.state;
r = upgradeRelic(st, req({ targetStage: 2 }));
check('level gate Lv1<12 blocks stage2, no charge', !r.ok && r.reason === 'level_gate'
  && r.state.gold === 10000 && r.state.materials.iron === 8 && r.state.receipts.length === st.receipts.length);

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

// --- stage1 상자 영수증 게이트 ---
{
  const noChestState = mk();
  const noChest = upgradeRelic(noChestState, req({ targetStage: 1 }));
  check('stage1 without chest receipt forbidden', !noChest.ok
    && noChest.reason === 'chest_receipt_required' && noChest.state.relicStage === 0);
  check('stage1 null chest receipt forbidden',
    upgradeRelic(noChestState, req({ targetStage: 1, chestReceipt: null })).reason === 'chest_receipt_required');
  for (const [label, bad] of [
    ['receiptId mismatch', { ...CHEST, receiptId: 'heirloom_receipt_other' }],
    ['itemId mismatch', { ...CHEST, itemId: 'heirloom_mage' }],
    ['bad jobId', { ...CHEST, jobId: 'Warrior', itemId: 'heirloom_Warrior' }],
    ['bad eventId space', { ...CHEST, eventId: 'bad id', receiptId: 'heirloom_receipt_bad id' }],
    ['eventId too long', { ...CHEST, eventId: 'a'.repeat(81), receiptId: `heirloom_receipt_${'a'.repeat(81)}` }],
    ['extra key', { ...CHEST, gold: 999 }],
    ['missing key', { receiptId: CHEST.receiptId, itemId: CHEST.itemId, jobId: CHEST.jobId }],
    ['string', 'evt-chest'],
  ]) {
    const out = upgradeRelic(noChestState, req({ targetStage: 1, chestReceipt: bad }));
    check(`stage1 invalid chest receipt ${label}`, !out.ok
      && out.reason === 'invalid_chest_receipt' && out.state.relicStage === 0);
  }
  // 공통 eventKey 규격: battle:1 / 80자 eventId 영수증도 유효
  const battleChest = {
    receiptId: 'heirloom_receipt_battle:1', itemId: 'heirloom_mage',
    jobId: 'mage', eventId: 'battle:1', ownerId: OWNER, slotId: SLOT,
  };
  check('stage1 chest receipt battle:1 eventKey (matching job)',
    upgradeRelic(mk(OWNER, SLOT, 'mage'), req({ targetStage: 1, chestReceipt: battleChest })).ok);
  check('stage1 chest receipt job mismatch vs state rejected',
    !upgradeRelic(noChestState, req({ targetStage: 1, chestReceipt: battleChest })).ok);
  const longId = 'b'.repeat(80);
  check('stage1 chest receipt 80-char eventKey', upgradeRelic(mk(OWNER, SLOT, 'mage'), req({
    targetStage: 1,
    chestReceipt: {
      receiptId: `heirloom_receipt_${longId}`, itemId: 'heirloom_mage',
      jobId: 'mage', eventId: longId, ownerId: OWNER, slotId: SLOT,
    },
  })).ok);
  // getter 영수증은 호출 없이 거부
  let getterCalls = 0;
  const getterChest = { ...CHEST };
  Object.defineProperty(getterChest, 'eventId', {
    enumerable: true, get() { getterCalls += 1; return 'evt-chest'; },
  });
  check('chest receipt getter not called', !upgradeRelic(noChestState,
    req({ targetStage: 1, chestReceipt: getterChest })).ok && getterCalls === 0);
}

// --- 소유권 ---
const fresh = seed(mk(), 500);
for (const [label, fn] of [
  ['grantExp', () => grantExp(fresh, { ownerId: 'thief', slotId: SLOT, txId: tx(), amount: 10 })],
  ['earnGold', () => earnGold(fresh, { ownerId: 'thief', slotId: SLOT, txId: tx(), amount: 10 })],
  ['spendGold', () => spendGold(fresh, { ownerId: 'thief', slotId: SLOT, txId: tx(), amount: 10 })],
  ['upgradeRelic', () => upgradeRelic(fresh, { ownerId: 'thief', slotId: SLOT, txId: tx(), targetStage: 1, chestReceipt: CHEST })],
  ['sellRelic', () => sellRelic(fresh, { ownerId: 'thief', slotId: SLOT })],
  ['dismantleRelic', () => dismantleRelic(fresh, { ownerId: 'thief', slotId: SLOT })],
]) {
  const out = fn();
  check(`owner_mismatch ${label}`, !out.ok && out.reason === 'owner_mismatch' && eq(out.state, fresh));
}
check('missing/bad owner', grantExp(fresh, { slotId: SLOT, txId: tx(), amount: 1 }).reason === 'invalid_owner_id'
  && grantExp(fresh, { ownerId: '__proto__', slotId: SLOT, txId: tx(), amount: 1 }).reason === 'invalid_owner_id');

// --- 거래영수증 중복방지 ---
const e1 = earnGold(fresh, { ownerId: OWNER, slotId: SLOT, txId: 'pay_1', amount: 100 });
check('earn ok + receipt appended', e1.ok && e1.state.gold === 600 && e1.state.receipts.length === 3
  && e1.receipt.txId === 'pay_1' && Object.isFrozen(e1.receipt));
const dup = earnGold(e1.state, { ownerId: OWNER, slotId: SLOT, txId: 'pay_1', amount: 100 });
check('duplicate txId rejected, no double credit', !dup.ok && dup.reason === 'duplicate_tx_id'
  && dup.state.gold === 600 && dup.state.receipts.length === 3);
check('duplicate txId across op types', spendGold(e1.state, { ownerId: OWNER, slotId: SLOT, txId: 'pay_1', amount: 1 }).reason === 'duplicate_tx_id'
  && upgradeRelic(e1.state, { ownerId: OWNER, slotId: SLOT, txId: 'pay_1', targetStage: 1, chestReceipt: CHEST }).reason === 'duplicate_tx_id'
  && grantExp(e1.state, { ownerId: OWNER, slotId: SLOT, txId: 'pay_1', amount: 1 }).reason === 'duplicate_tx_id');
const failedSpend = spendGold(e1.state, { ownerId: OWNER, slotId: SLOT, txId: 'pay_2', amount: 99999 });
check('failed op leaves no receipt', !failedSpend.ok && failedSpend.reason === 'insufficient_gold'
  && failedSpend.state.receipts.length === 3);
check('txId reusable after failure', spendGold(e1.state, { ownerId: OWNER, slotId: SLOT, txId: 'pay_2', amount: 50 }).ok);
for (const badTx of [undefined, '', 'a b', '__proto__', 42, null]) {
  check(`invalid txId ${String(badTx)}`,
    earnGold(fresh, { ownerId: OWNER, slotId: SLOT, txId: badTx, amount: 1 }).reason === 'invalid_tx_id');
}
for (const bad of BAD) {
  check(`earn bad amount ${String(bad)}`, !earnGold(fresh, req({ amount: bad })).ok);
  check(`grant bad amount ${String(bad)}`, !grantExp(fresh, req({ amount: bad })).ok);
}

// --- 단계 규칙/비용 부족 ---
check('stage skip rejected', upgradeRelic(fresh, req({ targetStage: 2 })).reason === 'stage_skip');
const poor = mk();
const poorLv = grantExp(poor, req({ amount: expTo(12) })).state;
const poorStage1 = upgradeRelic(poorLv, req({ targetStage: 1, chestReceipt: CHEST })).state;
check('insufficient material (gold from levelup enough)',
  upgradeRelic(poorStage1, req({ targetStage: 2 })).reason === 'insufficient_material');
{
  // 재료는 충분하고 골드만 150 미만인 상태를 정상 연산으로 만든다
  // (상태 직접 변조는 이제 원장 대조로 거부되므로 위조로 만들지 않는다).
  let broke = seed(mk(), 0, { iron: 8, leather: 4 });
  broke = grantExp(broke, req({ amount: expTo(12) })).state;
  broke = upgradeRelic(broke, req({ targetStage: 1, chestReceipt: CHEST })).state;
  broke = spendGold(broke, req({ amount: broke.gold - 100 })).state;
  check('insufficient gold', broke.gold === 100
    && upgradeRelic(broke, req({ targetStage: 2 })).reason === 'insufficient_gold');
  check('stage2 with mismatched chest receipt rejected', upgradeRelic(broke, req({
    targetStage: 2,
    chestReceipt: { ...CHEST, eventId: 'evt-other', receiptId: 'heirloom_receipt_evt-other' },
  })).reason === 'chest_receipt_mismatch');
  check('stage2 with recorded chest receipt passes gate (gold still short)',
    upgradeRelic(broke, req({ targetStage: 2, chestReceipt: CHEST })).reason === 'insufficient_gold');
}
check('sell/dismantle always rejected for owner',
  sellRelic(fresh, { ownerId: OWNER, slotId: SLOT }).reason === 'relic_not_sellable'
  && dismantleRelic(fresh, { ownerId: OWNER, slotId: SLOT }).reason === 'relic_not_dismantlable'
  && canSellRelic().sellable === false);

// --- restore: 저장본 전용 + 정합성 ---
const saved = JSON.parse(JSON.stringify(st));
const restored = restoreEconomyState(saved);
check('restore ok, flags, deep copy', restored.ok && restored.restored === true && restored.created === false
  && eq(restored.state, st) && restored.state !== saved && Object.isFrozen(restored.state.receipts));
check('restored state still duplicate-protected',
  earnGold(restored.state, { ownerId: OWNER, slotId: SLOT, txId: st.receipts[0].txId, amount: 1 }).reason === 'duplicate_tx_id');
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
// 골드/재료 단독 변조: 영수증 합 대조로 거부
tamper('gold inflated +1', (c) => { c.gold += 1; }, 'receipt_mismatch');
tamper('gold deflated -1', (c) => { c.gold -= 1; }, 'receipt_mismatch');
tamper('material inflated', (c) => { c.materials.iron += 1; }, 'receipt_mismatch');
tamper('material deflated below zero-sum', (c) => { c.materials.leather = 3; }, 'receipt_mismatch');
tamper('opening gold forged alone', (c) => { c.receipts[0].gold += 1; }, 'receipt_mismatch');
tamper('opening materials forged alone', (c) => { c.receipts[0].materials.iron += 1; }, 'receipt_mismatch');
tamper('opening receipt removed', (c) => { c.receipts.shift(); }, 'receipt_mismatch');
tamper('second opening receipt', (c) => {
  c.receipts.push({ ...c.receipts[0], txId: 'opening_2' });
}, 'invalid_receipt');
tamper('chest receipt removed from stage1', (c) => {
  c.receipts.find((x) => x.type === 'relic_upgrade' && x.toStage === 1).chestReceipt = null;
}, 'chest_receipt_required');
tamper('chest receipt forged in stage1', (c) => {
  c.receipts.find((x) => x.type === 'relic_upgrade' && x.toStage === 1)
    .chestReceipt = { ...CHEST, itemId: 'heirloom_mage' };
}, 'chest_receipt_required');
// 레벨 게이트 위반 저장본: Lv12 미만인데 2단계 (영수증까지 갖춘 위조)
{
  const s1 = upgradeRelic(seed(mk(), 1000, { iron: 8, leather: 4 }),
    req({ targetStage: 1, chestReceipt: CHEST })).state;
  const forged = JSON.parse(JSON.stringify(s1));
  forged.relicStage = 2;
  forged.receipts.push({
    txId: 'forged_1', type: 'relic_upgrade', ownerId: OWNER, slotId: SLOT,
    fromStage: 1, toStage: 2, goldCost: 150, materialsCost: { iron: 8, leather: 4 },
    chestReceipt: null,
  });
  check('restore level_gate forged stage2 at Lv1', restoreEconomyState(forged).reason === 'level_gate');
  check('mutation on forged state also rejected', earnGold(forged, req({ amount: 1 })).reason === 'level_gate');
}
{
  // earn/spend goldAfter 연속성 변조 거부
  let ledger = seed(mk(), 50);
  ledger = earnGold(ledger, req({ amount: 100 })).state;
  ledger = spendGold(ledger, req({ amount: 30 })).state;
  check('ledger gold 120 restores', ledger.gold === 120
    && restoreEconomyState(JSON.parse(JSON.stringify(ledger))).ok);
  for (const [label, mutate] of [
    ['earn amount forged', (c) => { c.receipts[2].amount += 1; }],
    ['earn goldAfter forged', (c) => { c.receipts[2].goldAfter += 1; }],
    ['spend amount forged', (c) => { c.receipts[3].amount += 1; }],
    ['spend goldAfter forged', (c) => { c.receipts[3].goldAfter -= 1; }],
    ['gold forged vs ledger', (c) => { c.gold = 9999; }],
  ]) {
    const copy = JSON.parse(JSON.stringify(ledger));
    mutate(copy);
    check(`restore ledger tamper ${label}`,
      restoreEconomyState(copy).reason === 'receipt_mismatch');
    check(`mutation on ledger-tampered state ${label}`,
      earnGold(copy, req({ amount: 1 })).reason === 'receipt_mismatch');
  }
}
// create 결과는 restore 가능(opening 원장 정합), restore 입력으로 create 흉내 불가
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

// --- 닷 8063350493 항목1 반례 회귀 ---
{
  // 실제 #741 mage 영수증(owner a/slot_1)을 owner b, 타 슬롯에 재사용 차단
  const mageChestA = {
    receiptId: 'heirloom_receipt_evt-chest', itemId: 'heirloom_mage',
    jobId: 'mage', eventId: 'evt-chest', ownerId: 'owner_a', slotId: SLOT,
  };
  const aState = mk('owner_a', SLOT, 'mage');
  check('DOT counterexample: bound mage receipt ok for owner a',
    upgradeRelic(aState, { ownerId: 'owner_a', slotId: SLOT, txId: tx(), targetStage: 1, chestReceipt: mageChestA }).ok);
  const bState = mk('owner_b', SLOT, 'mage');
  check('DOT counterexample: same receipt blocked for owner b',
    upgradeRelic(bState, { ownerId: 'owner_b', slotId: SLOT, txId: tx(), targetStage: 1, chestReceipt: mageChestA }).reason === 'invalid_chest_receipt');
  const aSlot2 = mk('owner_a', 'slot_2', 'mage');
  check('DOT counterexample: same receipt blocked for other slot',
    upgradeRelic(aSlot2, { ownerId: 'owner_a', slotId: 'slot_2', txId: tx(), targetStage: 1, chestReceipt: mageChestA }).reason === 'invalid_chest_receipt');
  check('slot_mismatch on mutation',
    earnGold(fresh, { ownerId: OWNER, slotId: 'slot_2', txId: tx(), amount: 1 }).reason === 'slot_mismatch');
  check('missing slot rejected',
    earnGold(fresh, { ownerId: OWNER, txId: tx(), amount: 1 }).reason === 'invalid_slot_id');
  // opening gold 와 gold 를 함께 9999 로 변조해도 정본 대조로 거부
  const forgedOpening = JSON.parse(JSON.stringify(mk()));
  forgedOpening.gold = 9999; forgedOpening.receipts[0].gold = 9999;
  check('DOT counterexample: opening+gold both 9999 restore rejected',
    restoreEconomyState(forgedOpening).reason === 'receipt_mismatch');
  const forgedOpeningMat = JSON.parse(JSON.stringify(mk()));
  forgedOpeningMat.materials.iron = 99; forgedOpeningMat.receipts[0].materials.iron = 99;
  check('opening+material both forged restore rejected',
    restoreEconomyState(forgedOpeningMat).reason === 'receipt_mismatch');
  const slotTamper = JSON.parse(JSON.stringify(fresh)); slotTamper.slotId = 'slot_2';
  check('state slot tamper vs receipts rejected', !restoreEconomyState(slotTamper).ok);
  const jobTamper = JSON.parse(JSON.stringify(fresh)); jobTamper.jobId = 'mage';
  check('state job tamper vs opening rejected', !restoreEconomyState(jobTamper).ok);
  check('earnMaterial invalid/duplicate',
    earnMaterial(fresh, req({ materialId: 'mithril', amount: 1 })).reason === 'invalid_material'
    && earnMaterial(e1.state, { ownerId: OWNER, slotId: SLOT, txId: 'pay_1', materialId: 'iron', amount: 1 }).reason === 'duplicate_tx_id');
}

console.log(`act1_economy_balance_v1 QA: ${checks - failures}/${checks} PASS, failures=${failures}`);
if (failures > 0) process.exit(1);
