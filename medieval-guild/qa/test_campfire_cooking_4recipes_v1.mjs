import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const C = createRequire(import.meta.url)('../modules/campfire_cooking_4recipes_v1.js');
const results = [];
const test = (name, fn) => { try { fn(); results.push({ name, pass: true }); } catch (e) { results.push({ name, pass: false, error: String(e.message || e) }); } };

let seq = 0;
const R = () => `qa-${++seq}`; // 거래/이벤트 영수증 id (연산마다 1회 발급)
const stocked = () => {
  let s = C.createState().state;
  for (const [id, qty] of [['raw_meat', 8], ['salt', 2], ['herb', 6], ['mushroom', 4], ['water', 2], ['honey', 3], ['wheat', 4], ['raw_fish', 2]]) {
    s = C.addStock(s, { kind: 'ingredient', id, qty, receiptId: `in-${id}` }).state;
  }
  s = C.addStock(s, { kind: 'potion', id: 'hp_potion', qty: 3, receiptId: 'in-hp_potion' }).state;
  s = C.addStock(s, { kind: 'potion', id: 'mp_potion', qty: 2, receiptId: 'in-mp_potion' }).state;
  return s;
};
const cooked = (recipeId, startAt = 0) => {
  let s = stocked();
  s = C.startCook(s, { recipeId, nowMinute: startAt, receiptId: 'cook-start' }).state;
  return C.completeCook(s, { nowMinute: startAt + 10, receiptId: 'cook-done' }).state;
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
});

test('manifest 전용 파일: id/version/path가 모듈과 일치', () => {
  const m = JSON.parse(readFileSync(new URL('../modules/campfire_cooking_4recipes_v1.manifest.json', import.meta.url), 'utf8'));
  assert.equal(m.id, C.MODULE_ID);
  assert.equal(m.version, C.VERSION);
  assert.equal(m.path, 'medieval-guild/modules/campfire_cooking_4recipes_v1.js');
});

test('생성: 자동먹기·자동물약 기본 ON, 각각 OFF 생성, 잘못된 옵션 거부', () => {
  const d = C.createState().state;
  assert.equal(d.autoEatEnabled, true); assert.equal(d.autoPotionEnabled, true);
  const off = C.createState({ autoEatEnabled: false, autoPotionEnabled: false }).state;
  assert.equal(off.autoEatEnabled, false); assert.equal(off.autoPotionEnabled, false);
  const mixed = C.createState({ autoPotionEnabled: false }).state;
  assert.equal(mixed.autoEatEnabled, true); assert.equal(mixed.autoPotionEnabled, false);
  assert.equal(C.createState({ autoPotionEnabled: 'yes' }).reason, 'invalid-input');
  assert.equal(C.createState({ gold: 5 }).reason, 'resource-ledger-forbidden');
  assert.equal(C.createState(null).reason, 'invalid-input');
});

test('입고 영수증: addStock 동일 입력 2회 → 재고 1회만 증가, 중복 receipt 거부', () => {
  const s = stocked();
  const input = { kind: 'ingredient', id: 'salt', qty: 3, receiptId: 'tx-salt-1' };
  const first = C.addStock(s, input);
  assert.equal(first.ok, true); assert.equal(first.state.ingredients.salt, 5);
  assert.equal(first.info.addedQty, 3); assert.equal(first.info.qty, 5);
  assert.deepEqual(first.info.receipt, { receiptId: 'tx-salt-1', type: 'stock-in', itemKind: 'ingredient', itemId: 'salt', qty: 3 });
  const replay = C.addStock(first.state, input); // 동일 입력 재전송
  assert.equal(replay.ok, false); assert.equal(replay.reason, 'duplicate-receipt');
  assert.equal(replay.state.ingredients.salt, 5); // 중복 증가 없음
  // 같은 receiptId를 다른 품목/수량으로 재사용해도 거부
  assert.equal(C.addStock(first.state, { kind: 'potion', id: 'hp_potion', qty: 1, receiptId: 'tx-salt-1' }).reason, 'duplicate-receipt');
  assert.equal(C.hasProcessedReceipt(first.state, 'tx-salt-1'), true);
  assert.equal(C.hasProcessedReceipt(s, 'tx-salt-1'), false);
});

test('입고 반례: receipt 누락/형식 오류 거부, 실패 연산은 receipt 미소모(재시도 가능)', () => {
  const s = stocked();
  assert.equal(C.addStock(s, { kind: 'ingredient', id: 'salt', qty: 1 }).reason, 'invalid-input');
  assert.equal(C.addStock(s, { kind: 'ingredient', id: 'salt', qty: 1, receiptId: '' }).reason, 'invalid-receipt');
  assert.equal(C.addStock(s, { kind: 'ingredient', id: 'salt', qty: 1, receiptId: 'has space' }).reason, 'invalid-receipt');
  assert.equal(C.addStock(s, { kind: 'ingredient', id: 'salt', qty: 1, receiptId: 123 }).reason, 'invalid-receipt');
  assert.equal(C.addStock(s, { kind: 'ingredient', id: 'dragon', qty: 1, receiptId: 'tx-retry' }).reason, 'unknown-ingredient');
  assert.equal(C.hasProcessedReceipt(s, 'tx-retry'), false);
  const retry = C.addStock(s, { kind: 'ingredient', id: 'salt', qty: 1, receiptId: 'tx-retry' });
  assert.equal(retry.ok, true); assert.equal(retry.state.ingredients.salt, 3);
  assert.equal(C.addStock(s, { kind: 'serving', id: 'grilled_meat', qty: 1, receiptId: R() }).reason, 'unknown-stock-kind');
  assert.equal(C.addStock(s, { kind: 'ingredient', id: 'salt', qty: 0, receiptId: R() }).reason, 'invalid-qty');
  assert.equal(C.addStock(s, { kind: 'ingredient', id: 'salt', qty: 999, receiptId: R() }).reason, 'stock-capacity-exceeded');
});

test('조리: 재료 차감→10분 전 완성 거부→완성, 시작/완성 중복 receipt 거부', () => {
  const s = stocked();
  const start = { recipeId: 'grilled_meat', nowMinute: 100, receiptId: 'cook-tx-1' };
  const r = C.startCook(s, start);
  assert.equal(r.ok, true); assert.equal(r.info.readyAtMinute, 110);
  assert.equal(r.state.ingredients.raw_meat, 6); assert.equal(r.state.ingredients.salt, 1);
  assert.equal(s.ingredients.raw_meat, 8); // 입력 무변형
  assert.equal(r.info.receipt.type, 'ingredient-consumption');
  const replay = C.startCook(r.state, start);
  assert.equal(replay.reason, 'duplicate-receipt');
  assert.equal(replay.state.ingredients.raw_meat, 6); // 재료 이중 차감 없음
  const early = C.completeCook(r.state, { nowMinute: 109, receiptId: 'cook-tx-2' });
  assert.equal(early.reason, 'not-ready'); assert.equal(early.info.remainingMinutes, 1);
  const done = C.completeCook(r.state, { nowMinute: 110, receiptId: 'cook-tx-2' }); // 실패분 재시도
  assert.equal(done.ok, true); assert.equal(done.state.servings.grilled_meat, 1);
  const doneReplay = C.completeCook(done.state, { nowMinute: 110, receiptId: 'cook-tx-2' });
  assert.equal(doneReplay.reason, 'duplicate-receipt');
  assert.equal(doneReplay.state.servings.grilled_meat, 1); // 완성품 중복 생성 없음
});

test('조리 거부: 재료 부족(무차감)·점유·미지 레시피·시간 역행·원장 키', () => {
  const empty = C.createState().state;
  const lack = C.startCook(empty, { recipeId: 'herb_stew', nowMinute: 0, receiptId: R() });
  assert.equal(lack.reason, 'insufficient-ingredients');
  assert.deepEqual(lack.info.missing.map((m) => m.id), ['herb', 'mushroom', 'water']);
  assert.deepEqual(lack.state.ingredients, empty.ingredients);
  const s = C.startCook(stocked(), { recipeId: 'grilled_meat', nowMinute: 5, receiptId: R() }).state;
  assert.equal(C.startCook(s, { recipeId: 'honey_bread', nowMinute: 6, receiptId: R() }).reason, 'campfire-busy');
  assert.equal(C.startCook(stocked(), { recipeId: 'pizza', nowMinute: 0, receiptId: R() }).reason, 'unknown-recipe');
  assert.equal(C.startCook(s, { recipeId: 'honey_bread', nowMinute: 4, receiptId: R() }).reason, 'time-regression');
  assert.equal(C.startCook(stocked(), { recipeId: 'honey_bread', nowMinute: 0, receiptId: R(), gold: 1 }).reason, 'resource-ledger-forbidden');
});

test('조리 취소: 재료 전액 환급, 취소 중복 receipt 거부, 완성 후 취소 거부', () => {
  const s = C.startCook(stocked(), { recipeId: 'herb_stew', nowMinute: 0, receiptId: R() }).state;
  const cancel = { nowMinute: 3, receiptId: 'cancel-tx-1' };
  const c = C.cancelCook(s, cancel);
  assert.equal(c.ok, true);
  assert.equal(c.state.ingredients.herb, 6); assert.equal(c.state.ingredients.mushroom, 4);
  assert.equal(c.info.receipt.type, 'cook-cancel-refund');
  const replay = C.cancelCook(c.state, cancel);
  assert.equal(replay.reason, 'duplicate-receipt');
  assert.equal(replay.state.ingredients.herb, 6); // 환급 중복 없음
  assert.equal(C.cancelCook(s, { nowMinute: 10, receiptId: R() }).reason, 'already-ready');
});

test('섭취 구운고기: HP 풀회복+공격15% 버프10분, 소비 영수증·중복 거부', () => {
  let s = stocked();
  s = C.startCook(s, { recipeId: 'grilled_meat', nowMinute: 0, receiptId: R() }).state;
  s = C.completeCook(s, { nowMinute: 10, receiptId: R() }).state;
  s = C.startCook(s, { recipeId: 'grilled_meat', nowMinute: 10, receiptId: R() }).state;
  s = C.completeCook(s, { nowMinute: 20, receiptId: R() }).state;
  assert.equal(s.servings.grilled_meat, 2);
  const input = { recipeId: 'grilled_meat', nowMinute: 20, hp: 1, maxHp: 200, mp: 0, maxMp: 100, receiptId: 'eat-tx-1' };
  const r = C.eat(s, input);
  assert.equal(r.ok, true);
  assert.equal(r.info.hpRestored, 199); assert.equal(r.info.hp, 200); // 고정량이 아닌 풀회복
  assert.deepEqual(r.info.buff, { attackBp: 1500 });
  assert.equal(r.info.buffExpiresAtMinute, 30);
  assert.deepEqual(r.info.receipt, { receiptId: 'eat-tx-1', type: 'consumption', itemKind: 'recipe', itemId: 'grilled_meat', qty: 1, via: 'manual', atMinute: 20 });
  const replay = C.eat(r.state, input); // 남은 1개가 있어도 중복 영수증이면 거부
  assert.equal(replay.reason, 'duplicate-receipt');
  assert.equal(replay.state.servings.grilled_meat, 1);
  assert.equal(replay.state.activeBuff.expiresAtMinute, 30);
  assert.equal(C.summary(r.state, { nowMinute: 29 }).info.activeBuff.remainingMinutes, 1);
  assert.equal(C.summary(r.state, { nowMinute: 30 }).info.activeBuff, null);
});

test('섭취 약초스튜/벌꿀빵/성채만찬: 방어20%·이속15%+MP·경험치/드랍20%', () => {
  const stew = C.eat(cooked('herb_stew'), { recipeId: 'herb_stew', nowMinute: 10, ...vitals, receiptId: R() });
  assert.equal(stew.info.hp, 90); assert.equal(stew.info.mp, 10);
  assert.deepEqual(stew.info.buff, { defenseBp: 2000 });
  const bread = C.eat(cooked('honey_bread'), { recipeId: 'honey_bread', nowMinute: 10, hp: 95, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() });
  assert.equal(bread.info.hpRestored, 5); assert.equal(bread.info.mpRestored, 50); assert.equal(bread.info.mp, 50);
  assert.deepEqual(bread.info.buff, { moveSpeedBp: 1500 });
  const feast = C.eat(cooked('fortress_feast'), { recipeId: 'fortress_feast', nowMinute: 10, ...vitals, receiptId: R() });
  assert.equal(feast.info.hp, 100); assert.equal(feast.info.mp, 50);
  assert.deepEqual(feast.info.buff, { experienceBp: 2000, dropRateBp: 2000 });
});

test('섭취 거부: 완성품 없음·사망·미지 레시피·잘못된 vitals (receipt 미소모)', () => {
  const s = cooked('grilled_meat');
  assert.equal(C.eat(s, { recipeId: 'honey_bread', nowMinute: 10, ...vitals, receiptId: 'eat-retry' }).reason, 'no-serving');
  assert.equal(C.hasProcessedReceipt(s, 'eat-retry'), false);
  assert.equal(C.eat(s, { recipeId: 'grilled_meat', nowMinute: 10, hp: 0, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() }).reason, 'dead');
  assert.equal(C.eat(s, { recipeId: 'pizza', nowMinute: 10, ...vitals, receiptId: R() }).reason, 'unknown-recipe');
  assert.equal(C.eat(s, { recipeId: 'grilled_meat', nowMinute: 10, hp: NaN, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() }).reason, 'invalid-vitals');
});

test('버프 1슬롯: 다른 요리 섭취 시 교체(중첩 없음)', () => {
  let s = stocked();
  s = C.startCook(s, { recipeId: 'herb_stew', nowMinute: 0, receiptId: R() }).state;
  s = C.completeCook(s, { nowMinute: 10, receiptId: R() }).state;
  s = C.startCook(s, { recipeId: 'honey_bread', nowMinute: 10, receiptId: R() }).state;
  s = C.completeCook(s, { nowMinute: 20, receiptId: R() }).state;
  s = C.eat(s, { recipeId: 'herb_stew', nowMinute: 20, ...vitals, receiptId: R() }).state;
  const r = C.eat(s, { recipeId: 'honey_bread', nowMinute: 22, hp: 95, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() });
  assert.equal(r.state.activeBuff.recipeId, 'honey_bread');
  assert.deepEqual(C.summary(r.state, { nowMinute: 22 }).info.activeBuff.buff, { moveSpeedBp: 1500 });
});

test('물약: HP+50/MP+40, 소비 영수증·중복 거부, 가득이면 미소비+receipt 재시도', () => {
  const s = stocked();
  const input = { potionId: 'hp_potion', nowMinute: 0, hp: 80, maxHp: 100, mp: 0, maxMp: 100, receiptId: 'potion-tx-1' };
  const hp = C.usePotion(s, input);
  assert.equal(hp.info.hpRestored, 20); assert.equal(hp.state.potions.hp_potion, 2);
  assert.equal(hp.info.receipt.type, 'consumption'); assert.equal(hp.info.receipt.itemKind, 'potion');
  const replay = C.usePotion(hp.state, input);
  assert.equal(replay.reason, 'duplicate-receipt');
  assert.equal(replay.state.potions.hp_potion, 2); // 이중 소비 없음
  const mp = C.usePotion(s, { potionId: 'mp_potion', nowMinute: 0, hp: 100, maxHp: 100, mp: 30, maxMp: 100, receiptId: R() });
  assert.equal(mp.info.mpRestored, 40); assert.equal(mp.info.mp, 70);
  const full = { potionId: 'hp_potion', nowMinute: 0, hp: 100, maxHp: 100, mp: 0, maxMp: 100, receiptId: 'potion-retry' };
  assert.equal(C.usePotion(s, full).reason, 'already-full');
  assert.equal(C.hasProcessedReceipt(s, 'potion-retry'), false);
  assert.equal(C.usePotion(s, { ...full, hp: 50 }).ok, true); // 같은 receipt 재시도 성공
  assert.equal(C.usePotion(s, { potionId: 'elixir', nowMinute: 0, ...vitals, receiptId: R() }).reason, 'unknown-potion');
  assert.equal(C.usePotion(s, { potionId: 'hp_potion', nowMinute: 0, hp: 0, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() }).reason, 'dead');
});

test('자동 경계: HP 35% 정확히 발동(구운고기 풀회복), 36% 미발동·receipt 미소모', () => {
  const s = cooked('grilled_meat');
  const at = C.autoEatTick(s, { nowMinute: 10, hp: 35, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() });
  assert.equal(at.info.triggered, true); assert.equal(at.info.action, 'eat');
  assert.equal(at.info.hp, 100); assert.equal(at.info.via, 'auto-eat');
  assert.equal(at.info.receipt.via, 'auto-eat');
  const overInput = { nowMinute: 10, hp: 36, maxHp: 100, mp: 0, maxMp: 100, receiptId: 'tick-over' };
  const over = C.autoEatTick(s, overInput);
  assert.equal(over.info.triggered, false); assert.equal(over.info.why, 'above-threshold');
  assert.equal(over.info.receipt, null);
  assert.equal(C.hasProcessedReceipt(over.state, 'tick-over'), false);
  assert.equal(over.state.servings.grilled_meat, 1);
  const at200 = C.autoEatTick(s, { nowMinute: 10, hp: 70, maxHp: 200, mp: 0, maxMp: 100, receiptId: R() });
  assert.equal(at200.info.hp, 200);
});

test('자동 토글 분리①: 먹기 OFF·물약 ON → 요리 건너뛰고 HP물약 소비', () => {
  let s = cooked('grilled_meat');
  s = C.setAutoEat(s, { enabled: false }).state;
  assert.equal(s.autoEatEnabled, false); assert.equal(s.autoPotionEnabled, true);
  const r = C.autoEatTick(s, { nowMinute: 10, hp: 30, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() });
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
  const off = C.autoEatTick(s, tick);
  assert.equal(off.info.action, 'none'); assert.equal(off.info.why, 'no-food-auto-potion-off');
  assert.equal(off.state.potions.hp_potion, 3);
  assert.equal(C.hasProcessedReceipt(off.state, 'tick-toggle'), false);
  s = C.setAutoPotion(off.state, { enabled: true }).state;
  const on = C.autoEatTick(s, tick);
  assert.equal(on.info.action, 'potion'); assert.equal(on.state.potions.hp_potion, 2);
  // 요리가 있으면 물약 OFF여도 요리는 자동 섭취
  const withFood = C.setAutoPotion(cooked('herb_stew'), { enabled: false }).state;
  const ate = C.autoEatTick(withFood, { nowMinute: 10, hp: 30, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() });
  assert.equal(ate.info.action, 'eat'); assert.equal(ate.state.potions.hp_potion, 3);
});

test('자동 토글 분리③: 둘 다 OFF 무소비, 수동 섭취/물약은 토글 무관', () => {
  let s = cooked('grilled_meat');
  s = C.setAutoEat(s, { enabled: false }).state;
  s = C.setAutoPotion(s, { enabled: false }).state;
  const tick = { nowMinute: 10, hp: 10, maxHp: 100, mp: 0, maxMp: 100, receiptId: 'tick-both-off' };
  const off = C.autoEatTick(s, tick);
  assert.equal(off.info.action, 'none'); assert.equal(off.info.why, 'auto-eat-and-auto-potion-off');
  assert.equal(off.info.triggered, false);
  assert.equal(off.state.servings.grilled_meat, 1); assert.equal(off.state.potions.hp_potion, 3);
  assert.equal(C.setAutoEat(s, { enabled: 1 }).reason, 'invalid-input');
  assert.equal(C.setAutoPotion(s, { enabled: 'on' }).reason, 'invalid-input');
  const manualEat = C.eat(off.state, { recipeId: 'grilled_meat', nowMinute: 10, hp: 10, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() });
  assert.equal(manualEat.ok, true); assert.equal(manualEat.info.hp, 100);
  const manualPotion = C.usePotion(off.state, { potionId: 'hp_potion', nowMinute: 10, hp: 10, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() });
  assert.equal(manualPotion.ok, true);
  // 먹기만 다시 켜면 같은 tick receipt로 자동 섭취 (none은 receipt 미소모)
  const reOn = C.setAutoEat(off.state, { enabled: true }).state;
  assert.equal(C.autoEatTick(reOn, tick).info.action, 'eat');
});

test('자동 우선순위: 실효 HP회복 큰 요리 먼저→다음 요리→HP물약, MP물약 자동사용 안 함', () => {
  let s = stocked();
  s = C.startCook(s, { recipeId: 'honey_bread', nowMinute: 0, receiptId: R() }).state; // HP+10
  s = C.completeCook(s, { nowMinute: 10, receiptId: R() }).state;
  s = C.startCook(s, { recipeId: 'herb_stew', nowMinute: 10, receiptId: R() }).state; // HP+40
  s = C.completeCook(s, { nowMinute: 20, receiptId: R() }).state;
  const tick = (state, minute) => C.autoEatTick(state, { nowMinute: minute, hp: 30, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() });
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
  const first = C.autoEatTick(s, tick);
  assert.equal(first.info.action, 'eat');
  const replay = C.autoEatTick(first.state, tick);
  assert.equal(replay.reason, 'duplicate-receipt');
  assert.equal(replay.state.potions.hp_potion, 3); // 물약까지 이어서 소비하지 않음
  const empty = C.createState().state;
  const none = C.autoEatTick(empty, { nowMinute: 0, hp: 20, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() });
  assert.equal(none.info.triggered, true); assert.equal(none.info.why, 'no-food-or-hp-potion');
  const dead = C.autoEatTick(s, { nowMinute: 10, hp: 0, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() });
  assert.equal(dead.info.why, 'dead'); assert.equal(dead.state.servings.grilled_meat, 1);
  // 먹기 OFF + 물약 ON인데 물약도 없음
  const noPotion = C.setAutoEat(C.createState().state, { enabled: false }).state;
  const r = C.autoEatTick(noPotion, { nowMinute: 0, hp: 20, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() });
  assert.equal(r.info.why, 'no-hp-potion-auto-eat-off');
});

test('스냅샷 복원 + 위조 거부(중복/형식오류 receipt, 토글, 옛 요리 키)', () => {
  const s = cooked('grilled_meat');
  const snap = C.snapshot(s).state;
  assert.deepEqual(C.restore(JSON.parse(JSON.stringify(snap))).state, s);
  assert.equal(C.hasProcessedReceipt(s, 'cook-start'), true);
  const forge = (patch) => C.restore({ ...JSON.parse(JSON.stringify(s)), ...patch }).reason;
  assert.equal(forge({ processedReceipts: ['a-1', 'a-1'] }), 'invalid-snapshot');
  assert.equal(forge({ processedReceipts: ['has space'] }), 'invalid-snapshot');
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
  assert.equal(C.startCook(null, { recipeId: 'grilled_meat', nowMinute: 0, receiptId: R() }).state, null);
  assert.equal(C.autoEatTick({ schema: 'x' }, { nowMinute: 0, hp: 1, maxHp: 100, mp: 0, maxMp: 0, receiptId: R() }).reason, 'invalid-state');
  const evil = {}; Object.defineProperty(evil, 'recipeId', { get() { throw new Error('boom'); } });
  evil.nowMinute = 0; evil.receiptId = 'evil-1';
  assert.equal(C.startCook(s, evil).ok, false);
  assert.equal(C.eat(s, { recipeId: 'grilled_meat', nowMinute: 0, hp: Infinity, maxHp: 100, mp: 0, maxMp: 100, receiptId: R() }).ok, false);
  const before = JSON.stringify(s);
  const r = C.startCook(s, { recipeId: 'grilled_meat', nowMinute: 0, receiptId: R() });
  assert.equal(JSON.stringify(s), before);
  assert.ok(Object.isFrozen(r) && Object.isFrozen(r.state) && Object.isFrozen(r.state.processedReceipts));
  assert.throws(() => { r.state.processedReceipts.push('x'); }, TypeError);
});

test('결정론: 동일 입력 동일 출력(조리→자동먹기 전 과정)', () => {
  const run = () => {
    let s = stocked();
    s = C.startCook(s, { recipeId: 'grilled_meat', nowMinute: 7, receiptId: 'det-cook' }).state;
    s = C.completeCook(s, { nowMinute: 17, receiptId: 'det-done' }).state;
    return JSON.stringify(C.autoEatTick(s, { nowMinute: 18, hp: 35, maxHp: 100, mp: 10, maxMp: 100, receiptId: 'det-tick' }));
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
