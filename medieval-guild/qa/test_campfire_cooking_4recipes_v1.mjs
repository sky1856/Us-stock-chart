import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const C = createRequire(import.meta.url)('../campfire_cooking_4recipes_v1.js');
const results = [];
const test = (name, fn) => { try { fn(); results.push({ name, pass: true }); } catch (e) { results.push({ name, pass: false, error: String(e.message || e) }); } };

const stocked = () => {
  let s = C.createState().state;
  for (const [id, qty] of [['raw_meat', 4], ['salt', 2], ['mushroom', 3], ['water', 2], ['herb', 3], ['raw_fish', 2]]) {
    s = C.addStock(s, { kind: 'ingredient', id, qty }).state;
  }
  s = C.addStock(s, { kind: 'potion', id: 'hp_potion', qty: 2 }).state;
  s = C.addStock(s, { kind: 'potion', id: 'mp_potion', qty: 1 }).state;
  return s;
};
const cooked = (recipeId, startAt = 0) => {
  let s = stocked();
  s = C.startCook(s, { recipeId, nowMinute: startAt }).state;
  return C.completeCook(s, { nowMinute: startAt + 10 }).state;
};

test('표: 요리4종·조리10분·버프10분·HP/MP물약·자동먹기35%', () => {
  assert.equal(C.listRecipes().length, 4);
  assert.deepEqual(C.listRecipes().map((r) => r.id), ['grilled_meat', 'mushroom_soup', 'herb_tea', 'roasted_fish']);
  for (const r of C.listRecipes()) {
    assert.equal(r.cookMinutes, 10); assert.equal(r.buffMinutes, 10);
    assert.ok(Object.keys(r.ingredients).length >= 2);
    for (const id of Object.keys(r.ingredients)) assert.ok(C.listIngredients().includes(id));
  }
  assert.equal(C.getPotion('hp_potion').hpRestore, 50);
  assert.equal(C.getPotion('mp_potion').mpRestore, 40);
  assert.equal(C.AUTO_EAT_HP_THRESHOLD_PERCENT, 35);
  assert.equal(C.getRecipe('nope'), null); assert.equal(C.getPotion('nope'), null);
  assert.equal(C.BLOCK_META.ownsResourceLedger, false);
});

test('생성: 자동먹기 기본 ON, OFF로 생성 가능, 잘못된 옵션 거부', () => {
  assert.equal(C.createState().state.autoEatEnabled, true);
  assert.equal(C.createState({ autoEatEnabled: false }).state.autoEatEnabled, false);
  assert.equal(C.createState({ autoEatEnabled: 'yes' }).reason, 'invalid-input');
  assert.equal(C.createState({ gold: 5 }).reason, 'resource-ledger-forbidden');
  assert.equal(C.createState(null).reason, 'invalid-input');
});

test('입고: 재료/물약, 미지 id·수량·상한·완성품 입고 거부', () => {
  const s = stocked();
  assert.equal(s.ingredients.raw_meat, 4); assert.equal(s.potions.hp_potion, 2);
  assert.equal(C.addStock(s, { kind: 'ingredient', id: 'dragon', qty: 1 }).reason, 'unknown-ingredient');
  assert.equal(C.addStock(s, { kind: 'potion', id: 'elixir', qty: 1 }).reason, 'unknown-potion');
  assert.equal(C.addStock(s, { kind: 'serving', id: 'grilled_meat', qty: 1 }).reason, 'unknown-stock-kind');
  assert.equal(C.addStock(s, { kind: 'ingredient', id: 'salt', qty: 0 }).reason, 'invalid-qty');
  assert.equal(C.addStock(s, { kind: 'ingredient', id: 'salt', qty: 1.5 }).reason, 'invalid-qty');
  assert.equal(C.addStock(s, { kind: 'ingredient', id: 'salt', qty: 999 }).reason, 'stock-capacity-exceeded');
});

test('조리: 재료 차감→10분 전 완성 거부(잔여1분)→10분 완성', () => {
  let s = stocked();
  const r = C.startCook(s, { recipeId: 'grilled_meat', nowMinute: 100 });
  assert.equal(r.ok, true); assert.equal(r.info.readyAtMinute, 110);
  assert.equal(r.state.ingredients.raw_meat, 2); assert.equal(r.state.ingredients.salt, 1);
  assert.equal(s.ingredients.raw_meat, 4); // 입력 무변형
  const early = C.completeCook(r.state, { nowMinute: 109 });
  assert.equal(early.reason, 'not-ready'); assert.equal(early.info.remainingMinutes, 1);
  const done = C.completeCook(r.state, { nowMinute: 110 });
  assert.equal(done.ok, true); assert.equal(done.state.servings.grilled_meat, 1);
  assert.equal(done.state.pendingCook, null);
  assert.equal(C.completeCook(done.state, { nowMinute: 111 }).reason, 'no-pending-cook');
});

test('조리 거부: 재료 부족(무차감)·모닥불 점유·미지 레시피·시간 역행', () => {
  const empty = C.createState().state;
  const lack = C.startCook(empty, { recipeId: 'herb_tea', nowMinute: 0 });
  assert.equal(lack.reason, 'insufficient-ingredients');
  assert.deepEqual(lack.info.missing.map((m) => m.id), ['herb', 'water']);
  assert.deepEqual(lack.state.ingredients, empty.ingredients);
  let s = C.startCook(stocked(), { recipeId: 'grilled_meat', nowMinute: 5 }).state;
  assert.equal(C.startCook(s, { recipeId: 'herb_tea', nowMinute: 6 }).reason, 'campfire-busy');
  assert.equal(C.startCook(stocked(), { recipeId: 'pizza', nowMinute: 0 }).reason, 'unknown-recipe');
  assert.equal(C.startCook(s, { recipeId: 'herb_tea', nowMinute: 4 }).reason, 'time-regression');
  assert.equal(C.startCook(stocked(), { recipeId: 'herb_tea', nowMinute: -1 }).reason, 'invalid-minute');
  assert.equal(C.startCook(stocked(), { recipeId: 'herb_tea', nowMinute: 0, gold: 1 }).reason, 'resource-ledger-forbidden');
});

test('조리 취소: 완성 전 재료 전액 환급, 완성 후 취소 거부', () => {
  let s = C.startCook(stocked(), { recipeId: 'mushroom_soup', nowMinute: 0 }).state;
  const c = C.cancelCook(s, { nowMinute: 3 });
  assert.equal(c.ok, true);
  assert.equal(c.state.ingredients.mushroom, 3); assert.equal(c.state.ingredients.water, 2);
  assert.equal(c.state.pendingCook, null);
  assert.equal(C.cancelCook(c.state, { nowMinute: 4 }).reason, 'no-pending-cook');
  assert.equal(C.cancelCook(s, { nowMinute: 10 }).reason, 'already-ready');
});

test('섭취: HP/MP 회복 상한 캡·버프 10분·만료 경계', () => {
  const s = cooked('mushroom_soup'); // lastMinute=10, hp+25 mp+20
  const r = C.eat(s, { recipeId: 'mushroom_soup', nowMinute: 20, hp: 90, maxHp: 100, mp: 95, maxMp: 100 });
  assert.equal(r.ok, true);
  assert.equal(r.info.hpRestored, 10); assert.equal(r.info.mpRestored, 5);
  assert.equal(r.info.hp, 100); assert.equal(r.info.mp, 100);
  assert.equal(r.info.buffExpiresAtMinute, 30);
  assert.equal(r.state.servings.mushroom_soup, 0);
  const before = C.summary(r.state, { nowMinute: 29 }).info.activeBuff;
  assert.equal(before.remainingMinutes, 1); assert.equal(before.buff.defenseBp, 800);
  assert.equal(C.summary(r.state, { nowMinute: 30 }).info.activeBuff, null);
});

test('섭취 거부: 완성품 없음·사망·미지 레시피·잘못된 vitals', () => {
  const s = cooked('grilled_meat');
  assert.equal(C.eat(s, { recipeId: 'herb_tea', nowMinute: 10, hp: 50, maxHp: 100, mp: 0, maxMp: 50 }).reason, 'no-serving');
  assert.equal(C.eat(s, { recipeId: 'grilled_meat', nowMinute: 10, hp: 0, maxHp: 100, mp: 0, maxMp: 50 }).reason, 'dead');
  assert.equal(C.eat(s, { recipeId: 'pizza', nowMinute: 10, hp: 50, maxHp: 100, mp: 0, maxMp: 50 }).reason, 'unknown-recipe');
  assert.equal(C.eat(s, { recipeId: 'grilled_meat', nowMinute: 10, hp: 101, maxHp: 100, mp: 0, maxMp: 50 }).reason, 'invalid-vitals');
  assert.equal(C.eat(s, { recipeId: 'grilled_meat', nowMinute: 10, hp: NaN, maxHp: 100, mp: 0, maxMp: 50 }).reason, 'invalid-vitals');
});

test('버프 1슬롯: 다른 요리 섭취 시 교체(중첩 없음)', () => {
  let s = stocked();
  s = C.startCook(s, { recipeId: 'grilled_meat', nowMinute: 0 }).state;
  s = C.completeCook(s, { nowMinute: 10 }).state;
  s = C.startCook(s, { recipeId: 'herb_tea', nowMinute: 10 }).state;
  s = C.completeCook(s, { nowMinute: 20 }).state;
  s = C.eat(s, { recipeId: 'grilled_meat', nowMinute: 20, hp: 50, maxHp: 100, mp: 0, maxMp: 100 }).state;
  const r = C.eat(s, { recipeId: 'herb_tea', nowMinute: 22, hp: 95, maxHp: 100, mp: 0, maxMp: 100 });
  assert.equal(r.state.activeBuff.recipeId, 'herb_tea');
  assert.equal(r.state.activeBuff.expiresAtMinute, 32);
  assert.deepEqual(Object.keys(C.summary(r.state, { nowMinute: 22 }).info.activeBuff.buff), ['mpRegenBp']);
});

test('물약: HP+50/MP+40 캡, 가득이면 무소비 거부, 없음·사망 거부', () => {
  const s = stocked();
  const hp = C.usePotion(s, { potionId: 'hp_potion', nowMinute: 0, hp: 80, maxHp: 100, mp: 0, maxMp: 50 });
  assert.equal(hp.info.hpRestored, 20); assert.equal(hp.state.potions.hp_potion, 1);
  const mp = C.usePotion(s, { potionId: 'mp_potion', nowMinute: 0, hp: 100, maxHp: 100, mp: 30, maxMp: 100 });
  assert.equal(mp.info.mpRestored, 40); assert.equal(mp.info.mp, 70);
  assert.equal(C.usePotion(s, { potionId: 'hp_potion', nowMinute: 0, hp: 100, maxHp: 100, mp: 0, maxMp: 50 }).reason, 'already-full');
  assert.equal(C.usePotion(s, { potionId: 'mp_potion', nowMinute: 0, hp: 50, maxHp: 100, mp: 50, maxMp: 50 }).reason, 'already-full');
  assert.equal(C.usePotion(s, { potionId: 'elixir', nowMinute: 0, hp: 50, maxHp: 100, mp: 0, maxMp: 50 }).reason, 'unknown-potion');
  assert.equal(C.usePotion(s, { potionId: 'hp_potion', nowMinute: 0, hp: 0, maxHp: 100, mp: 0, maxMp: 50 }).reason, 'dead');
  const drained = C.usePotion(hp.state, { potionId: 'hp_potion', nowMinute: 1, hp: 10, maxHp: 100, mp: 0, maxMp: 50 }).state;
  assert.equal(C.usePotion(drained, { potionId: 'hp_potion', nowMinute: 2, hp: 10, maxHp: 100, mp: 0, maxMp: 50 }).reason, 'no-potion');
});

test('자동먹기 경계: HP 35% 정확히 발동, 35.5%/36% 미발동', () => {
  const s = cooked('grilled_meat'); // servings 1, hp_potion 2
  const at = C.autoEatTick(s, { nowMinute: 10, hp: 35, maxHp: 100, mp: 0, maxMp: 50 });
  assert.equal(at.info.triggered, true); assert.equal(at.info.action, 'eat');
  assert.equal(at.info.hp, 80); // 35+45
  const at200 = C.autoEatTick(s, { nowMinute: 10, hp: 70, maxHp: 200, mp: 0, maxMp: 50 });
  assert.equal(at200.info.triggered, true);
  const over = C.autoEatTick(s, { nowMinute: 10, hp: 71, maxHp: 200, mp: 0, maxMp: 50 });
  assert.equal(over.info.triggered, false); assert.equal(over.info.why, 'above-threshold');
  assert.equal(over.state.servings.grilled_meat, 1);
  const over36 = C.autoEatTick(s, { nowMinute: 10, hp: 36, maxHp: 100, mp: 0, maxMp: 50 });
  assert.equal(over36.info.action, 'none');
});

test('자동먹기 OFF: 35% 이하라도 무소비, ON 복귀 시 발동', () => {
  let s = cooked('grilled_meat');
  s = C.setAutoEat(s, { enabled: false }).state;
  const off = C.autoEatTick(s, { nowMinute: 10, hp: 10, maxHp: 100, mp: 0, maxMp: 50 });
  assert.equal(off.info.action, 'none'); assert.equal(off.info.why, 'auto-eat-off');
  assert.equal(off.state.servings.grilled_meat, 1); assert.equal(off.state.potions.hp_potion, 2);
  s = C.setAutoEat(off.state, { enabled: true }).state;
  const on = C.autoEatTick(s, { nowMinute: 11, hp: 10, maxHp: 100, mp: 0, maxMp: 50 });
  assert.equal(on.info.triggered, true); assert.equal(on.state.servings.grilled_meat, 0);
  assert.equal(C.setAutoEat(s, { enabled: 1 }).reason, 'invalid-input');
});

test('자동먹기 우선순위: HP회복 큰 요리 먼저, 없으면 HP물약, MP물약 자동사용 안 함', () => {
  let s = stocked();
  s = C.startCook(s, { recipeId: 'herb_tea', nowMinute: 0 }).state; // hp+10
  s = C.completeCook(s, { nowMinute: 10 }).state;
  s = C.startCook(s, { recipeId: 'roasted_fish', nowMinute: 10 }).state; // hp+35
  s = C.completeCook(s, { nowMinute: 20 }).state;
  const r = C.autoEatTick(s, { nowMinute: 20, hp: 30, maxHp: 100, mp: 0, maxMp: 50 });
  assert.equal(r.info.recipeId, 'roasted_fish');
  assert.equal(r.state.servings.herb_tea, 1); // 1개만 소비
  // 요리 소진 후 HP 물약 폴백
  const r2 = C.autoEatTick(r.state, { nowMinute: 21, hp: 30, maxHp: 100, mp: 0, maxMp: 50 });
  assert.equal(r2.info.recipeId, 'herb_tea');
  const r3 = C.autoEatTick(r2.state, { nowMinute: 22, hp: 30, maxHp: 100, mp: 0, maxMp: 50 });
  assert.equal(r3.info.action, 'potion'); assert.equal(r3.info.potionId, 'hp_potion');
  assert.equal(r3.state.potions.mp_potion, 1);
});

test('자동먹기: 먹을 것 없으면 triggered+none, 사망 시 미발동', () => {
  const empty = C.createState().state;
  const r = C.autoEatTick(empty, { nowMinute: 0, hp: 20, maxHp: 100, mp: 0, maxMp: 50 });
  assert.equal(r.ok, true); assert.equal(r.info.triggered, true);
  assert.equal(r.info.action, 'none'); assert.equal(r.info.why, 'no-food-or-hp-potion');
  const s = cooked('grilled_meat');
  const dead = C.autoEatTick(s, { nowMinute: 10, hp: 0, maxHp: 100, mp: 0, maxMp: 50 });
  assert.equal(dead.info.why, 'dead'); assert.equal(dead.state.servings.grilled_meat, 1);
});

test('스냅샷 복원 + 위조 거부(준비시각/버프만료/음수재고/미지키)', () => {
  const s = cooked('grilled_meat');
  const snap = C.snapshot(s).state;
  assert.deepEqual(C.restore(JSON.parse(JSON.stringify(snap))).state, s);
  const forge = (patch) => C.restore({ ...JSON.parse(JSON.stringify(s)), ...patch }).reason;
  assert.equal(forge({ pendingCook: { recipeId: 'grilled_meat', startedAtMinute: 0, readyAtMinute: 9 } }), 'invalid-snapshot');
  assert.equal(forge({ activeBuff: { recipeId: 'grilled_meat', startedAtMinute: 0, expiresAtMinute: 99 } }), 'invalid-snapshot');
  assert.equal(forge({ potions: { hp_potion: -1, mp_potion: 0 } }), 'invalid-snapshot');
  assert.equal(forge({ servings: { grilled_meat: 100, mushroom_soup: 0, herb_tea: 0, roasted_fish: 0 } }), 'invalid-snapshot');
  assert.equal(forge({ gold: 100 }), 'invalid-snapshot');
  assert.equal(forge({ autoEatEnabled: 'on' }), 'invalid-snapshot');
  assert.equal(C.restore(null).state, null);
});

test('fail-closed: 손상 state/getter/NaN throw 없음, 입력 무변형·동결', () => {
  const s = stocked();
  assert.equal(C.startCook(null, { recipeId: 'grilled_meat', nowMinute: 0 }).state, null);
  assert.equal(C.autoEatTick({ schema: 'x' }, { nowMinute: 0, hp: 1, maxHp: 100, mp: 0, maxMp: 0 }).reason, 'invalid-state');
  const evil = {}; Object.defineProperty(evil, 'recipeId', { get() { throw new Error('boom'); } });
  evil.nowMinute = 0;
  assert.equal(C.startCook(s, evil).ok, false);
  assert.equal(C.eat(s, { recipeId: 'grilled_meat', nowMinute: 0, hp: Infinity, maxHp: 100, mp: 0, maxMp: 50 }).ok, false);
  const before = JSON.stringify(s);
  const r = C.startCook(s, { recipeId: 'grilled_meat', nowMinute: 0 });
  assert.equal(JSON.stringify(s), before);
  assert.ok(Object.isFrozen(r) && Object.isFrozen(r.state) && Object.isFrozen(r.state.ingredients));
  assert.throws(() => { r.state.ingredients.salt = 99; }, TypeError);
});

test('결정론: 동일 입력 동일 출력(조리→섭취→자동먹기 전 과정)', () => {
  const run = () => {
    let s = stocked();
    s = C.startCook(s, { recipeId: 'grilled_meat', nowMinute: 7 }).state;
    s = C.completeCook(s, { nowMinute: 17 }).state;
    const a = C.autoEatTick(s, { nowMinute: 18, hp: 35, maxHp: 100, mp: 10, maxMp: 50 });
    return JSON.stringify(a);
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
