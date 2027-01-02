import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const C = createRequire(import.meta.url)('../modules/campfire_cooking_4recipes_v1.js');
const results = [];
const test = (name, fn) => { try { fn(); results.push({ name, pass: true }); } catch (e) { results.push({ name, pass: false, error: String(e.message || e) }); } };

let seq = 0;
const R = () => `qa-${++seq}`; // 거래/이벤트 영수증 id (연산마다 1회 발급)
const OWNER = 'player-1';
// 호스트 바인딩 래퍼: owner 고정 + receiptSeq(호스트 단조 발급 흉내) +
// expectedStockVersion(현재 호스트 재고 버전)을 주입한다.
const bind = (state, input) => {
  try {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return input;
    if (!('receiptId' in input) || 'ownerId' in input) return input;
    return {
      ...input, ownerId: OWNER,
      receiptSeq: (state?.ledgerCheckpoint?.throughSeq ?? 0) + (state?.processedReceipts?.length ?? 0) + 1,
      expectedStockVersion: state?.stockVersion ?? 0,
    };
  } catch { return input; }
};
const createState = (opts) => C.createState(
  opts && typeof opts === 'object' && !Array.isArray(opts) && !('ownerId' in opts)
    ? { ownerId: OWNER, ...opts } : (opts === undefined ? { ownerId: OWNER } : opts));
const addStock = (s, i) => C.addStock(s, bind(s, i));
const startCook = (s, i) => C.startCook(s, bind(s, i));
const cancelCook = (s, i) => C.cancelCook(s, bind(s, i));
const completeCook = (s, i) => C.completeCook(s, bind(s, i));
const eat = (s, i) => C.eat(s, bind(s, i));
const usePotion = (s, i) => C.usePotion(s, bind(s, i));
const autoEatTick = (s, i) => C.autoEatTick(s, bind(s, i));
const stocked = () => {
  let s = createState().state;
  for (const [id, qty] of [['raw_meat', 8], ['salt', 2], ['herb', 6], ['mushroom', 4], ['water', 2], ['honey', 3], ['wheat', 4], ['raw_fish', 2]]) {
    s = addStock(s, { kind: 'ingredient', id, qty, receiptId: `in-${id}` }).state;
  }
  s = addStock(s, { kind: 'potion', id: 'hp_potion', qty: 3, receiptId: 'in-hp_potion' }).state;
  s = addStock(s, { kind: 'potion', id: 'mp_potion', qty: 2, receiptId: 'in-mp_potion' }).state;
  return s;
};
const cooked = (recipeId, startAt = 0) => {
  let s = stocked();
  s = startCook(s, { recipeId, nowMinute: startAt, receiptId: 'cook-start' }).state;
  return completeCook(s, { nowMinute: startAt + 10, receiptId: 'cook-done' }).state;
};
const vitals = { hp: 50, maxHp: 100, mp: 0, maxMp: 100 };

test('표: 확정 요리4종 구운고기/약초스튜/벌꿀빵/성채만찬 효과', () => {
  assert.deepEqual(C.listRecipes().map((r) => [r.id, r.labelKo]), [
    ['grilled_meat', '구운고기'], ['herb_stew', '약초스튜'],
    ['honey_bread', '벌꿀빵'], ['fortress_feast', '성채만찬'],
  ]);
  const [meat, stew, bread, feast] = C.listRecipes();
  assert.equal(meat.hpRestoreFull, true); assert.equal(meat.hpRestore, null);
  assert.deepEqual(meat.buff, { attackBp: 1500 }); // HP풀 + 공격15%
  assert.deepEqual(stew.buff, { defenseBp: 2000 }); // 방어20%
  assert.equal(bread.mpRestore, 50); assert.deepEqual(bread.buff, { moveSpeedBp: 1500 }); // 이속15%·MP
  assert.deepEqual(feast.buff, { experienceBp: 2000, dropRateBp: 2000 }); // 경험치·드랍20%
  for (const r of C.listRecipes()) {
    assert.equal(r.cookMinutes, 10); assert.equal(r.buffMinutes, 10);
    for (const id of Object.keys(r.ingredients)) assert.ok(C.listIngredients().includes(id));
  }
  assert.equal(C.getPotion('hp_potion').hpRestore, 50);
  assert.equal(C.getPotion('mp_potion').mpRestore, 40);
  assert.equal(C.AUTO_EAT_HP_THRESHOLD_PERCENT, 35);
  assert.equal(C.BLOCK_META.ownsResourceLedger, false);
  assert.equal(C.BLOCK_META.duplicateReceiptRejected, true);
  assert.equal(C.BLOCK_META.ownerBound, true);
  assert.equal(C.BLOCK_META.hostStockVersionBound, true);
  assert.equal(C.LEDGER_POLICY.canonicalStore, 'host-ledger');
  assert.equal(C.LEDGER_POLICY.localWindowCap, 10000);
  assert.equal(C.LEDGER_POLICY.pruneOnlyAfterHostCheckpoint, true);
  assert.equal(C.LEDGER_POLICY.receiptDeletionForbidden, true);
  assert.equal(C.LEDGER_POLICY.watermarkRejectsReplay, true);
});

test('manifest 전용 파일: id/version/path가 모듈과 일치', () => {
  const m = JSON.parse(readFileSync(new URL('../modules/campfire_cooking_4recipes_v1.manifest.json', import.meta.url), 'utf8'));
  assert.equal(m.id, C.MODULE_ID);
  assert.equal(m.version, C.VERSION);
  assert.equal(m.path, 'medieval-guild/modules/campfire_cooking_4recipes_v1.js');
  assert.equal(m.ledgerPolicy.canonicalStore, 'host-ledger');
  assert.equal(m.ledgerPolicy.localWindowCap, 10000);
  assert.equal(m.ledgerPolicy.pruneOnlyAfterHostCheckpoint, true);
  assert.equal(m.ledgerPolicy.receiptDeletionForbidden, true);
  assert.equal(m.hostBinding.ownerFixedInState, true);
  assert.equal(m.hostBinding.stockVersionBound, true);
});

test('생성: 자동먹기·자동물약 기본 ON, 각각 OFF 생성, 잘못된 옵션 거부', () => {
  const d = createState().state;
  assert.equal(d.autoEatEnabled, true); assert.equal(d.autoPotionEnabled, true);
  const off = createState({ autoEatEnabled: false, autoPotionEnabled: false }).state;
  assert.equal(off.autoEatEnabled, false); assert.equal(off.autoPotionEnabled, false);
  const mixed = createState({ autoPotionEnabled: false }).state;
  assert.equal(mixed.autoEatEnabled, true); assert.equal(mixed.autoPotionEnabled, false);
  assert.equal(createState({ autoPotionEnabled: 'yes' }).reason, 'invalid-input');
  assert.equal(createState({ gold: 5 }).reason, 'resource-ledger-forbidden');
  assert.equal(createState(null).reason, 'invalid-input');
});

test('입고 영수증: addStock 동일 입력 2회 → 재고 1회만 증가, 중복 receipt 거부', () => {
  const s = stocked();
  const input = { kind: 'ingredient', id: 'salt', qty: 3, receiptId: 'tx-salt-1' };
  const first = addStock(s, input);
  assert.equal(first.ok, true); assert.equal(first.state.ingredients.salt, 5);
  assert.equal(first.info.addedQty, 3); assert.equal(first.info.qty, 5);
  assert.deepEqual(first.info.receipt, { receiptId: 'tx-salt-1', ownerId: OWNER, seq: 11, stockVersionBefore: 10, stockVersionAfter: 11, type: 'stock-in', itemKind: 'ingredient', itemId: 'salt', qty: 3 });
  const replay = addStock(first.state, input); // 동일 입력 재전송
  assert.equal(replay.ok, false); assert.equal(replay.reason, 'duplicate-receipt');
  assert.equal(replay.state.ingredients.salt, 5); // 중복 증가 없음
  // 같은 receiptId를 다른 품목/수량으로 재사용해도 거부
  assert.equal(addStock(first.state, { kind: 'potion', id: 'hp_potion', qty: 1, receiptId: 'tx-salt-1' }).reason, 'duplicate-receipt');
  assert.equal(C.hasProcessedReceipt(first.state, 'tx-salt-1'), true);
  assert.equal(C.hasProcessedReceipt(s, 'tx-salt-1'), false);
});

test('입고 반례: receipt 누락/형식 오류 거부, 실패 연산은 receipt 미소모(재시도 가능)', () => {
  const s = stocked();
  assert.equal(addStock(s, { kind: 'ingredient', id: 'salt', qty: 1 }).reason, 'invalid-input');
  assert.equal(addStock(s, { kind: 'ingredient', id: 'salt', qty: 1, receiptId: '' }).reason, 'invalid-receipt');
  assert.equal(addStock(s, { kind: 'ingredient', id: 'salt', qty: 1, receiptId: 'has space' }).reason, 'invalid-receipt');
  assert.equal(addStock(s, { kind: 'ingredient', id: 'salt', qty: 1, receiptId: 123 }).reason, 'invalid-receipt');
  assert.equal(addStock(s, { kind: 'ingredient', id: 'dragon', qty: 1, receiptId: 'tx-retry' }).reason, 'unknown-ingredient');
  assert.equal(C.hasProcessedReceipt(s, 'tx-retry'), false);
  const retry = addStock(s, { kind: 'ingredient', id: 'salt', qty: 1, receiptId: 'tx-retry' });
  assert.equal(retry.ok, true); assert.equal(retry.state.ingredients.salt, 3);
  assert.equal(addStock(s, { kind: 'serving', id: 'grilled_meat', qty: 1, receiptId: R() }).reason, 'unknown-stock-kind');
  assert.equal(addStock(s, { kind: 'ingredient', id: 'salt', qty: 0, receiptId: R() }).reason, 'invalid-qty');
  assert.equal(addStock(s, { kind: 'ingredient', id: 'salt', qty: 999, receiptId: R() }).reason, 'stock-capacity-exceeded');
});

test('조리: 재료 차감→10분 전 완성 거부→완성, 시작/완성 중복 receipt 거부', () => {
  const s = stocked();
  const start = { recipeId: 'grilled_meat', nowMinute: 100, receiptId: 'cook-tx-1' };
  const r = startCook(s, start);
  assert.equal(r.ok, true); assert.equal(r.info.readyAtMinute, 110);
  assert.equal(r.state.ingredients.raw_meat, 6); assert.equal(r.state.ingredients.salt, 1);
  assert.equal(s.ingredients.raw_meat, 8); // 입력 무변형
  assert.equal(r.info.receipt.type, 'ingredient-consumption');
  const replay = startCook(r.state, start);
  assert.equal(replay.reason, 'duplicate-receipt');
  assert.equal(replay.state.ingredients.raw_meat, 6); // 재료 이중 차감 없음
  const early = completeCook(r.state, { nowMinute: 109, receiptId: 'cook-tx-2' });
  assert.equal(early.reason, 'not-ready'); assert.equal(early.info.remainingMinutes, 1);
  const done = completeCook(r.state, { nowMinute: 110, receiptId: 'cook-tx-2' }); // 실패분 재시도
  assert.equal(done.ok, true); assert.equal(done.state.servings.grilled_meat, 1);
  const doneReplay = completeCook(done.state, { nowMinute: 110, receiptId: 'cook-tx-2' });
  assert.equal(doneReplay.reason, 'duplicate-receipt');
  assert.equal(doneReplay.state.servings.grilled_meat, 1); // 완성품 중복 생성 없음
});

test('조리 거부: 재료 부족(무차감)·점유·미지 레시피·시간 역행·원장 키', () => {
  const empty = createState().state;
  const lack = startCook(empty, { recipeId: 'herb_stew', nowMinute: 0, receiptId: R() });
  assert.equal(lack.reason, 'insufficient-ingredients');
  assert.deepEqual(lack.info.missing.map((m) => m.id), ['herb', 'mushroom', 'water']);
  assert.deepEqual(lack.state.ingredients, empty.ingredients);
  const s = startCook(stocked(), { recipeId: 'grilled_meat', nowMinute: 5, receiptId: R() }).state;
  assert.equal(startCook(s, { recipeId: 'honey_bread', nowMinute: 6, receiptId: R() }).reason, 'campfire-busy');
  assert.equal(startCook(stocked(), { recipeId: 'pizza', nowMinute: 0, receiptId: R() }).reason, 'unknown-recipe');
  assert.equal(startCook(s, { recipeId: 'honey_bread', nowMinute: 4, receiptId: R() }).reason, 'time-regression');
  assert.equal(startCook(stocked(), { recipeId: 'honey_bread', nowMinute: 0, receiptId: R(), gold: 1 }).reason, 'resource-ledger-forbidden');
});

test('조리 취소: 재료 전액 환급, 취소 중복 receipt 거부, 완성 후 취소 거부', () => {
  const s = startCook(stocked(), { recipeId: 'herb_stew', nowMinute: 0, receiptId: R() }).state;
  const cancel = { nowMinute: 3, receiptId: 'cancel-tx-1' };
  const c = cancelCook(s, cancel);
  assert.equal(c.ok, true);
  assert.equal(c.state.ingredients.herb, 6); assert.equal(c.state.ingredients.mushroom, 4);
  assert.equal(c.info.receipt.type, 'cook-cancel-refund');
  const replay = cancelCook(c.state, cancel);
  assert.equal(replay.reason, 'duplicate-receipt');
  assert.equal(replay.state.ingredients.herb, 6); // 환급 중복 없음
  assert.equal(cancelCook(s, { nowMinute: 10, receiptId: R() }).reason, 'already-ready');
});

test('섭취 구운고기: HP 풀회복+공격15% 버프10분, 소비 영수증·중복 거부', () => {
  let s = stocked();
  s = startCook(s, { recipeId: 'grilled_meat', nowMinute: 0, receiptId: R() }).state;
  s = completeCook(s, { nowMinute: 10, receiptId: R() }).state;
  s = startCook(s, { recipeId: 'grilled_meat', nowMinute: 10, receiptId: R() }).state;
  s = completeCook(s, { nowMinute: 20, receiptId: R() }).state;
  assert.equal(s.servings.grilled_meat, 2);
  const input = { recipeId: 'grilled_meat', nowMinute: 20, hp: 1, maxHp: 200, mp: 0, maxMp: 100, receiptId: 'eat-tx-1' };
  const r = eat(s, input);
  assert.equal(r.ok, true);
  assert.equal(r.info.hpRestored, 199); assert.equal(r.info.hp, 200); // 고정량이 아닌 풀회복
  assert.deepEqual(r.info.buff, { attackBp: 1500 });
  assert.equal(r.info.buffExpiresAtMinute, 30);
  assert.deepEqual(r.info.receipt, { receiptId: 'eat-tx-1', ownerId: OWNER, seq: 15, stockVersionBefore: 14, stockVersionAfter: 15, type: 'consumption', itemKind: 'recipe', itemId: 'grilled_meat', qty: 1, via: 'manual', atMinute: 20 });
  const replay = eat(r.state, input); // 남은 1개가 있어도 중복 영수증이면 거부
  assert.equal(replay.reason, 'duplicate-receipt');
  assert.equal(replay.state.servings.grilled_meat, 1);
  assert.equal(replay.state.activeBuff.expiresAtMinute, 30);
  assert.equal(C.summary(r.state, { nowMinute: 29 }).info.activeBuff.remainingMinutes, 1);
  assert.equal(C.summary(r.state, { nowMinute: 30 }).info.activeBuff, null);
});

test('섭취 약초스튜/벌꿀빵/성채만찬: 방어20%·이속15%+MP·경험치/드랍20%', () => {
  const stew = eat(cooked('herb_stew'), { recipeId: 'herb_stew', nowMinute: 10, ...vitals, receiptId: R() });
  assert.equal(stew.info.hp, 90); assert.equal(stew.info.mp, 10);
  assert.deepEqual(stew.info.buff, { defenseBp: 2000 });
  const bread = eat(cooked('honey_bread'), { recipeId: 'honey_bread', nowMinute: 10, hp: 95, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() });
  assert.equal(bread.info.hpRestored, 5); assert.equal(bread.info.mpRestored, 50); assert.equal(bread.info.mp, 50);
  assert.deepEqual(bread.info.buff, { moveSpeedBp: 1500 });
  const feast = eat(cooked('fortress_feast'), { recipeId: 'fortress_feast', nowMinute: 10, ...vitals, receiptId: R() });
  assert.equal(feast.info.hp, 100); assert.equal(feast.info.mp, 50);
  assert.deepEqual(feast.info.buff, { experienceBp: 2000, dropRateBp: 2000 });
});

test('섭취 거부: 완성품 없음·사망·미지 레시피·잘못된 vitals (receipt 미소모)', () => {
  const s = cooked('grilled_meat');
  assert.equal(eat(s, { recipeId: 'honey_bread', nowMinute: 10, ...vitals, receiptId: 'eat-retry' }).reason, 'no-serving');
  assert.equal(C.hasProcessedReceipt(s, 'eat-retry'), false);
  assert.equal(eat(s, { recipeId: 'grilled_meat', nowMinute: 10, hp: 0, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() }).reason, 'dead');
  assert.equal(eat(s, { recipeId: 'pizza', nowMinute: 10, ...vitals, receiptId: R() }).reason, 'unknown-recipe');
  assert.equal(eat(s, { recipeId: 'grilled_meat', nowMinute: 10, hp: NaN, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() }).reason, 'invalid-vitals');
});

test('버프 1슬롯: 다른 요리 섭취 시 교체(중첩 없음)', () => {
  let s = stocked();
  s = startCook(s, { recipeId: 'herb_stew', nowMinute: 0, receiptId: R() }).state;
  s = completeCook(s, { nowMinute: 10, receiptId: R() }).state;
  s = startCook(s, { recipeId: 'honey_bread', nowMinute: 10, receiptId: R() }).state;
  s = completeCook(s, { nowMinute: 20, receiptId: R() }).state;
  s = eat(s, { recipeId: 'herb_stew', nowMinute: 20, ...vitals, receiptId: R() }).state;
  const r = eat(s, { recipeId: 'honey_bread', nowMinute: 22, hp: 95, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() });
  assert.equal(r.state.activeBuff.recipeId, 'honey_bread');
  assert.deepEqual(C.summary(r.state, { nowMinute: 22 }).info.activeBuff.buff, { moveSpeedBp: 1500 });
});

test('물약: HP+50/MP+40, 소비 영수증·중복 거부, 가득이면 미소비+receipt 재시도', () => {
  const s = stocked();
  const input = { potionId: 'hp_potion', nowMinute: 0, hp: 80, maxHp: 100, mp: 0, maxMp: 100, receiptId: 'potion-tx-1' };
  const hp = usePotion(s, input);
  assert.equal(hp.info.hpRestored, 20); assert.equal(hp.state.potions.hp_potion, 2);
  assert.equal(hp.info.receipt.type, 'consumption'); assert.equal(hp.info.receipt.itemKind, 'potion');
  const replay = usePotion(hp.state, input);
  assert.equal(replay.reason, 'duplicate-receipt');
  assert.equal(replay.state.potions.hp_potion, 2); // 이중 소비 없음
  const mp = usePotion(s, { potionId: 'mp_potion', nowMinute: 0, hp: 100, maxHp: 100, mp: 30, maxMp: 100, receiptId: R() });
  assert.equal(mp.info.mpRestored, 40); assert.equal(mp.info.mp, 70);
  const full = { potionId: 'hp_potion', nowMinute: 0, hp: 100, maxHp: 100, mp: 0, maxMp: 100, receiptId: 'potion-retry' };
  assert.equal(usePotion(s, full).reason, 'already-full');
  assert.equal(C.hasProcessedReceipt(s, 'potion-retry'), false);
  assert.equal(usePotion(s, { ...full, hp: 50 }).ok, true); // 같은 receipt 재시도 성공
  assert.equal(usePotion(s, { potionId: 'elixir', nowMinute: 0, ...vitals, receiptId: R() }).reason, 'unknown-potion');
  assert.equal(usePotion(s, { potionId: 'hp_potion', nowMinute: 0, hp: 0, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() }).reason, 'dead');
});

test('자동 경계: HP 35% 정확히 발동(구운고기 풀회복), 36% 미발동·receipt 미소모', () => {
  const s = cooked('grilled_meat');
  const at = autoEatTick(s, { nowMinute: 10, hp: 35, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() });
  assert.equal(at.info.triggered, true); assert.equal(at.info.action, 'eat');
  assert.equal(at.info.hp, 100); assert.equal(at.info.via, 'auto-eat');
  assert.equal(at.info.receipt.via, 'auto-eat');
  const overInput = { nowMinute: 10, hp: 36, maxHp: 100, mp: 0, maxMp: 100, receiptId: 'tick-over' };
  const over = autoEatTick(s, overInput);
  assert.equal(over.info.triggered, false); assert.equal(over.info.why, 'above-threshold');
  assert.equal(over.info.receipt, null);
  assert.equal(C.hasProcessedReceipt(over.state, 'tick-over'), false);
  assert.equal(over.state.servings.grilled_meat, 1);
  const at200 = autoEatTick(s, { nowMinute: 10, hp: 70, maxHp: 200, mp: 0, maxMp: 100, receiptId: R() });
  assert.equal(at200.info.hp, 200);
});

test('자동 토글 분리①: 먹기 OFF·물약 ON → 요리 건너뛰고 HP물약 소비', () => {
  let s = cooked('grilled_meat');
  s = C.setAutoEat(s, { enabled: false }).state;
  assert.equal(s.autoEatEnabled, false); assert.equal(s.autoPotionEnabled, true);
  const r = autoEatTick(s, { nowMinute: 10, hp: 30, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() });
  assert.equal(r.info.action, 'potion'); assert.equal(r.info.via, 'auto-potion');
  assert.equal(r.info.hp, 80);
  assert.equal(r.state.servings.grilled_meat, 1); // 요리는 그대로
  assert.equal(r.state.potions.hp_potion, 2);
  assert.equal(r.info.receipt.itemKind, 'potion'); assert.equal(r.info.receipt.via, 'auto-potion');
});

test('자동 토글 분리②: 먹기 ON·물약 OFF → 요리 없으면 물약 무소비, 켜면 같은 receipt로 소비', () => {
  let s = C.setAutoPotion(stocked(), { enabled: false }).state;
  assert.equal(s.autoEatEnabled, true); assert.equal(s.autoPotionEnabled, false);
  const tick = { nowMinute: 0, hp: 30, maxHp: 100, mp: 0, maxMp: 100, receiptId: 'tick-toggle' };
  const off = autoEatTick(s, tick);
  assert.equal(off.info.action, 'none'); assert.equal(off.info.why, 'no-food-auto-potion-off');
  assert.equal(off.state.potions.hp_potion, 3);
  assert.equal(C.hasProcessedReceipt(off.state, 'tick-toggle'), false);
  s = C.setAutoPotion(off.state, { enabled: true }).state;
  const on = autoEatTick(s, tick);
  assert.equal(on.info.action, 'potion'); assert.equal(on.state.potions.hp_potion, 2);
  // 요리가 있으면 물약 OFF여도 요리는 자동 섭취
  const withFood = C.setAutoPotion(cooked('herb_stew'), { enabled: false }).state;
  const ate = autoEatTick(withFood, { nowMinute: 10, hp: 30, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() });
  assert.equal(ate.info.action, 'eat'); assert.equal(ate.state.potions.hp_potion, 3);
});

test('자동 토글 분리③: 둘 다 OFF 무소비, 수동 섭취/물약은 토글 무관', () => {
  let s = cooked('grilled_meat');
  s = C.setAutoEat(s, { enabled: false }).state;
  s = C.setAutoPotion(s, { enabled: false }).state;
  const tick = { nowMinute: 10, hp: 10, maxHp: 100, mp: 0, maxMp: 100, receiptId: 'tick-both-off' };
  const off = autoEatTick(s, tick);
  assert.equal(off.info.action, 'none'); assert.equal(off.info.why, 'auto-eat-and-auto-potion-off');
  assert.equal(off.info.triggered, false);
  assert.equal(off.state.servings.grilled_meat, 1); assert.equal(off.state.potions.hp_potion, 3);
  assert.equal(C.setAutoEat(s, { enabled: 1 }).reason, 'invalid-input');
  assert.equal(C.setAutoPotion(s, { enabled: 'on' }).reason, 'invalid-input');
  const manualEat = eat(off.state, { recipeId: 'grilled_meat', nowMinute: 10, hp: 10, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() });
  assert.equal(manualEat.ok, true); assert.equal(manualEat.info.hp, 100);
  const manualPotion = usePotion(off.state, { potionId: 'hp_potion', nowMinute: 10, hp: 10, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() });
  assert.equal(manualPotion.ok, true);
  // 먹기만 다시 켜면 같은 tick receipt로 자동 섭취 (none은 receipt 미소모)
  const reOn = C.setAutoEat(off.state, { enabled: true }).state;
  assert.equal(autoEatTick(reOn, tick).info.action, 'eat');
});

test('자동 우선순위: 실효 HP회복 큰 요리 먼저→다음 요리→HP물약, MP물약 자동사용 안 함', () => {
  let s = stocked();
  s = startCook(s, { recipeId: 'honey_bread', nowMinute: 0, receiptId: R() }).state; // HP+10
  s = completeCook(s, { nowMinute: 10, receiptId: R() }).state;
  s = startCook(s, { recipeId: 'herb_stew', nowMinute: 10, receiptId: R() }).state; // HP+40
  s = completeCook(s, { nowMinute: 20, receiptId: R() }).state;
  const tick = (state, minute) => autoEatTick(state, { nowMinute: minute, hp: 30, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() });
  const r1 = tick(s, 20);
  assert.equal(r1.info.recipeId, 'herb_stew'); assert.equal(r1.state.servings.honey_bread, 1);
  const r2 = tick(r1.state, 21);
  assert.equal(r2.info.recipeId, 'honey_bread');
  const r3 = tick(r2.state, 22);
  assert.equal(r3.info.action, 'potion'); assert.equal(r3.info.potionId, 'hp_potion');
  assert.equal(r3.state.potions.mp_potion, 2);
});

test('자동 중복 receipt: 같은 tick 재전송 거부, 이중 소비 없음 / 먹을 것 없음·사망', () => {
  const s = cooked('grilled_meat');
  const tick = { nowMinute: 10, hp: 30, maxHp: 100, mp: 0, maxMp: 100, receiptId: 'tick-dup' };
  const first = autoEatTick(s, tick);
  assert.equal(first.info.action, 'eat');
  const replay = autoEatTick(first.state, tick);
  assert.equal(replay.reason, 'duplicate-receipt');
  assert.equal(replay.state.potions.hp_potion, 3); // 물약까지 이어서 소비하지 않음
  const empty = createState().state;
  const none = autoEatTick(empty, { nowMinute: 0, hp: 20, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() });
  assert.equal(none.info.triggered, true); assert.equal(none.info.why, 'no-food-or-hp-potion');
  const dead = autoEatTick(s, { nowMinute: 10, hp: 0, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() });
  assert.equal(dead.info.why, 'dead'); assert.equal(dead.state.servings.grilled_meat, 1);
  // 먹기 OFF + 물약 ON인데 물약도 없음
  const noPotion = C.setAutoEat(createState().state, { enabled: false }).state;
  const r = autoEatTick(noPotion, { nowMinute: 0, hp: 20, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() });
  assert.equal(r.info.why, 'no-hp-potion-auto-eat-off');
});

test('스냅샷 복원 + 위조 거부(중복/형식오류 receipt, 토글, 옛 요리 키)', () => {
  const s = cooked('grilled_meat');
  const snap = C.snapshot(s).state;
  assert.deepEqual(C.restore(JSON.parse(JSON.stringify(snap))).state, s);
  assert.equal(C.hasProcessedReceipt(s, 'cook-start'), true);
  const forge = (patch) => C.restore({ ...JSON.parse(JSON.stringify(s)), ...patch }).reason;
  assert.equal(forge({ processedReceipts: [{ receiptId: 'a-1', seq: 1 }, { receiptId: 'a-1', seq: 2 }] }), 'invalid-snapshot');
  assert.equal(forge({ processedReceipts: [{ receiptId: 'a-1', seq: 1 }, { receiptId: 'a-2', seq: 1 }] }), 'invalid-snapshot');
  assert.equal(forge({ ownerId: 'player-2', ledgerCheckpoint: { throughSeq: 5, checkpointId: 'ckpt-1' }, processedReceipts: [{ receiptId: 'a-1', seq: 5 }] }), 'invalid-snapshot');
  assert.equal(forge({ processedReceipts: [{ receiptId: 'has space', seq: 1 }] }), 'invalid-snapshot');
  assert.equal(forge({ processedReceipts: 'cook-start' }), 'invalid-snapshot');
  assert.equal(forge({ autoPotionEnabled: 'on' }), 'invalid-snapshot');
  assert.equal(forge({ servings: { grilled_meat: 1, mushroom_soup: 0, herb_tea: 0, roasted_fish: 0 } }), 'invalid-snapshot');
  assert.equal(forge({ gold: 100 }), 'invalid-snapshot');
  const noReceipts = JSON.parse(JSON.stringify(s)); delete noReceipts.processedReceipts;
  assert.equal(C.restore(noReceipts).reason, 'invalid-snapshot');
  assert.equal(C.restore(null).state, null);
  assert.equal(C.summary(s, { nowMinute: 10 }).info.processedReceiptCount, s.processedReceipts.length);
});

test('fail-closed: 손상 state/getter/NaN throw 없음, 입력 무변형·동결', () => {
  const s = stocked();
  assert.equal(startCook(null, { recipeId: 'grilled_meat', nowMinute: 0, receiptId: R() }).state, null);
  assert.equal(autoEatTick({ schema: 'x' }, { nowMinute: 0, hp: 1, maxHp: 100, mp: 0, maxMp: 0, receiptId: R() }).reason, 'invalid-state');
  const evil = {}; Object.defineProperty(evil, 'recipeId', { get() { throw new Error('boom'); } });
  evil.nowMinute = 0; evil.receiptId = 'evil-1';
  assert.equal(startCook(s, evil).ok, false);
  assert.equal(eat(s, { recipeId: 'grilled_meat', nowMinute: 0, hp: Infinity, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() }).ok, false);
  const before = JSON.stringify(s);
  const r = startCook(s, { recipeId: 'grilled_meat', nowMinute: 0, receiptId: R() });
  assert.equal(JSON.stringify(s), before);
  assert.ok(Object.isFrozen(r) && Object.isFrozen(r.state) && Object.isFrozen(r.state.processedReceipts));
  assert.throws(() => { r.state.processedReceipts.push('x'); }, TypeError);
});

test('호스트 바인딩: owner 필수·고정, stale stockVersion, 중복 seq 거부', () => {
  assert.equal(C.createState().reason, 'missing-owner');
  assert.equal(C.createState({ ownerId: 'has space' }).reason, 'missing-owner');
  const hosted = C.createState({ ownerId: OWNER, hostStockVersion: 42 }).state;
  assert.equal(hosted.ownerId, OWNER); assert.equal(hosted.stockVersion, 42);
  const s = stocked();
  const base = { kind: 'ingredient', id: 'salt', qty: 1, receiptId: 'bind-1', receiptSeq: 900, expectedStockVersion: s.stockVersion };
  assert.equal(C.addStock(s, { ...base, ownerId: 'player-2' }).reason, 'owner-mismatch');
  assert.equal(C.addStock(s, { ...base }).reason, 'invalid-input'); // ownerId 누락
  assert.equal(C.addStock(s, { ...base, ownerId: OWNER, expectedStockVersion: s.stockVersion - 1 }).reason, 'stale-stock-version');
  const okStock = C.addStock(s, { ...base, ownerId: OWNER });
  assert.equal(okStock.ok, true);
  assert.equal(okStock.state.stockVersion, s.stockVersion + 1); // 성공 시 버전 1 증가
  assert.equal(okStock.state.ownerId, OWNER);
  // 같은 seq를 새 receiptId로 재사용 거부 / 옛 버전 입력 재전송도 거부
  assert.equal(C.addStock(okStock.state, { ...base, ownerId: OWNER, receiptId: 'bind-2', expectedStockVersion: okStock.state.stockVersion }).reason, 'duplicate-receipt-seq');
  assert.equal(C.addStock(okStock.state, { ...base, ownerId: OWNER, receiptId: 'bind-3', receiptSeq: 901 }).reason, 'stale-stock-version');
  assert.equal(C.summary(okStock.state, { nowMinute: 0 }).info.stockVersion, okStock.state.stockVersion);
});

test('원장 캡10000: 체크포인트 전 차단, 후 재개, 정리분 재제시 워터마크 거부', () => {
  const full = C.restore({
    ...JSON.parse(JSON.stringify(createState().state)),
    stockVersion: 10000,
    processedReceipts: Array.from({ length: 10000 }, (_, i) => ({ receiptId: `old-${i}`, seq: i + 1 })),
  }).state;
  assert.equal(full.processedReceipts.length, 10000);
  const input = { kind: 'ingredient', id: 'salt', qty: 1, receiptId: 'fresh-1', ownerId: OWNER, receiptSeq: 10001, expectedStockVersion: 10000 };
  const blocked = C.addStock(full, input);
  assert.equal(blocked.reason, 'receipt-capacity-exceeded');
  assert.equal(blocked.info.requiresCheckpoint, true);
  assert.equal(C.applyLedgerCheckpoint(full, { ownerId: 'player-2', checkpointId: 'ckpt-1', throughSeq: 10000 }).reason, 'owner-mismatch');
  assert.equal(C.applyLedgerCheckpoint(full, { ownerId: OWNER, checkpointId: 'ckpt-1', throughSeq: 10001 }).reason, 'checkpoint-beyond-ledger');
  const partial = C.applyLedgerCheckpoint(full, { ownerId: OWNER, checkpointId: 'ckpt-1', throughSeq: 9990 });
  assert.equal(partial.ok, true); assert.equal(partial.info.prunedCount, 9990);
  assert.equal(partial.info.remainingCount, 10);
  assert.ok(partial.state.processedReceipts.every((e) => e.seq > 9990)); // 초과분 보존(삭제 금지)
  assert.equal(partial.state.stockVersion, 10000); // 체크포인트는 재고 버전 무변경
  assert.equal(C.applyLedgerCheckpoint(partial.state, { ownerId: OWNER, checkpointId: 'ckpt-0', throughSeq: 9989 }).reason, 'checkpoint-regression');
  const drained = C.applyLedgerCheckpoint(full, { ownerId: OWNER, checkpointId: 'ckpt-2', throughSeq: 10000 });
  assert.equal(drained.info.remainingCount, 0);
  const resumed = C.addStock(drained.state, input); // 장기 차단 해소
  assert.equal(resumed.ok, true); assert.equal(resumed.state.ingredients.salt, 1);
  assert.equal(resumed.state.ledgerCheckpoint.throughSeq, 10000);
  const replay = C.addStock(resumed.state, { ...input, receiptId: 'old-0', receiptSeq: 1, expectedStockVersion: resumed.state.stockVersion });
  assert.equal(replay.reason, 'already-checkpointed'); // 정리 후에도 재입고 불가
  assert.equal(replay.state.ingredients.salt, 1);
  // 닷 반례: 빈 원장 throughSeq=999999 전진 거부 (요리 동일 정책)
  const empty = createState().state;
  assert.equal(C.applyLedgerCheckpoint(empty, { ownerId: OWNER, checkpointId: 'ckpt-x', throughSeq: 999999 }).reason, 'checkpoint-beyond-ledger');
  assert.equal(C.applyLedgerCheckpoint(drained.state, { ownerId: OWNER, checkpointId: 'ckpt-x', throughSeq: 999999 }).reason, 'checkpoint-beyond-ledger');
  const gap = C.restore({
    ...JSON.parse(JSON.stringify(createState().state)),
    stockVersion: 10,
    processedReceipts: [{ receiptId: 'gap-10', seq: 10 }],
  }).state;
  assert.equal(C.applyLedgerCheckpoint(gap, { ownerId: OWNER, checkpointId: 'ckpt-gap', throughSeq: 9 }).reason, 'checkpoint-gap');
  assert.equal(C.applyLedgerCheckpoint(gap, { ownerId: OWNER, checkpointId: 'ckpt-gap', throughSeq: 10 }).ok, true);
});

test('결정론: 동일 입력 동일 출력(조리→자동먹기 전 과정)', () => {
  const run = () => {
    let s = stocked();
    s = startCook(s, { recipeId: 'grilled_meat', nowMinute: 7, receiptId: 'det-cook' }).state;
    s = completeCook(s, { nowMinute: 17, receiptId: 'det-done' }).state;
    return JSON.stringify(autoEatTick(s, { nowMinute: 18, hp: 35, maxHp: 100, mp: 10, maxMp: 100, receiptId: 'det-tick' }));
  };
  assert.equal(run(), run());
});

const passed = results.filter((r) => r.pass).length;
if (process.argv.includes('--json')) console.log(JSON.stringify({ results }));
else {
  for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.name}${r.error ? ` — ${r.error}` : ''}`);
  console.log(`${passed}/${results.length}`);
}
process.exit(passed === results.length ? 0 : 1);
