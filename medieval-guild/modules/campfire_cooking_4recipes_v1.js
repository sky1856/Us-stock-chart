'use strict';
/**
 * campfire_cooking_4recipes_v1 — 모닥불 요리 4종 순수 로직. (v1.1.0 닷 보완)
 *
 * 확정 요리 4종:
 *  - 구운고기(grilled_meat): HP 풀회복 + 공격 +15%(attackBp 1500)
 *  - 약초스튜(herb_stew): HP 40 / MP 10 + 방어 +20%(defenseBp 2000)
 *  - 벌꿀빵(honey_bread): HP 10 / MP 50 + 이동속도 +15%(moveSpeedBp 1500)
 *  - 성채만찬(fortress_feast): HP 50 / MP 50 + 경험치 +20% / 드랍 +20%
 *    (experienceBp 2000, dropRateBp 2000)
 * 조리 10분(COOK_MINUTES) / 섭취 버프 10분(BUFF_MINUTES), 버프 1슬롯 교체.
 *
 * 자동 사용 토글은 분리한다: autoEatEnabled(완성 요리)와
 * autoPotionEnabled(HP 물약)를 각각 ON/OFF 할 수 있다. 자동 판정은
 * HP 35% 이하에서만, 한 tick에 최대 1개만 소비한다. 요리 우선(실효 HP
 * 회복량 큰 순, 동률이면 레시피 표 순서), 그다음 HP 물약. MP 물약은
 * 자동 사용하지 않는다. 수동 eat/usePotion은 토글과 무관하게 동작한다.
 *
 * 원장 영수증(receipt) 계약 — 실제 소비/입고의 멱등성:
 *  - 재고를 바꾸는 모든 연산(addStock/startCook/cancelCook/completeCook/
 *    eat/usePotion/autoEatTick의 실제 소비)은 호출자(거래·이벤트 원장)가
 *    발급한 receiptId를 필수로 받는다.
 *  - 성공한 연산만 receiptId를 state.processedReceipts에 1회 기록하고,
 *    info.receipt로 원장에 연결할 영수증(종류·품목·수량·시각)을 돌려준다.
 *  - 같은 receiptId를 다시 제시하면 'duplicate-receipt'로 거부하고
 *    재고를 바꾸지 않는다. 따라서 addStock 동일 입력을 2회 보내도
 *    재고는 1회만 늘고, 같은 소비 입력 재전송도 1회만 소비된다.
 *  - 실패한 연산과 소비 없는 autoEatTick(none)은 receiptId를 소모하지
 *    않으므로, 원인은 고친 뒤 같은 receiptId로 재시도할 수 있다.
 *  - 판정은 최신 state(또는 원장) 기준이다. 옛 state 사본에 같은 입력을
 *    다시 적용하는 것은 순수 함수가 막을 수 없으므로, 호출자는 항상
 *    최신 state를 이어받아야 한다.
 *
 * 시간은 호출자가 주는 정수 분(nowMinute)으로만 흐른다 — Date/난수 없음.
 * 재료·물약·완성품 재고는 이 모듈 state가 소유하고, 골드 등 외부 자원
 * 원장 키(gold/resources/...)가 입력에 있으면 거부한다.
 * 결정론·fail-closed·입력 무변형·반환 동결. 손상 state면 state:null.
 * 사망(hp=0) 시 먹지 않는다.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CampfireCooking4RecipesV1 = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const MODULE_ID = 'campfire_cooking_4recipes_v1';
  const VERSION = '1.1.0';
  const COOK_MINUTES = 10;
  const BUFF_MINUTES = 10;
  const AUTO_EAT_HP_THRESHOLD_PERCENT = 35;
  const MAX_STOCK = 999;
  const MAX_SERVINGS = 99;
  const MAX_VITAL = 1000000;
  const MAX_RECEIPTS = 10000;
  const RECEIPT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;

  const BLOCK_META = Object.freeze({
    id: MODULE_ID, version: VERSION, kind: 'pure-logic', deterministic: true,
    failClosed: true, dependencies: Object.freeze([]),
    recipeCount: 4, cookMinutes: COOK_MINUTES, buffMinutes: BUFF_MINUTES,
    autoEatHpThresholdPercent: AUTO_EAT_HP_THRESHOLD_PERCENT,
    autoEatToggle: 'autoEatEnabled', autoPotionToggle: 'autoPotionEnabled',
    receiptRequiredForStockChange: true, duplicateReceiptRejected: true,
    ownsResourceLedger: false,
  });

  // buffBp 단위: 100bp = 1%. hpRestoreFull이면 HP를 최대치까지 회복한다
  // (이때 hpRestore는 null). 회복량은 정수 고정.
  const RECIPES = Object.freeze([
    recipe('grilled_meat', '구운고기', { raw_meat: 2, salt: 1 }, null, 0, { attackBp: 1500 }),
    recipe('herb_stew', '약초스튜', { herb: 2, mushroom: 2, water: 1 }, 40, 10, { defenseBp: 2000 }),
    recipe('honey_bread', '벌꿀빵', { wheat: 2, honey: 1 }, 10, 50, { moveSpeedBp: 1500 }),
    recipe('fortress_feast', '성채만찬', { raw_meat: 2, raw_fish: 1, honey: 1, herb: 1 }, 50, 50,
      { experienceBp: 2000, dropRateBp: 2000 }),
  ]);
  function recipe(id, labelKo, ingredients, hpRestore, mpRestore, buff) {
    return Object.freeze({
      id, labelKo, ingredients: Object.freeze({ ...ingredients }),
      cookMinutes: COOK_MINUTES, buffMinutes: BUFF_MINUTES,
      hpRestore, hpRestoreFull: hpRestore === null, mpRestore,
      buff: Object.freeze({ ...buff }),
    });
  }
  const RECIPE_BY_ID = new Map(RECIPES.map((r) => [r.id, r]));
  const INGREDIENT_IDS = Object.freeze(['raw_meat', 'salt', 'herb', 'mushroom', 'water', 'honey', 'wheat', 'raw_fish']);
  const POTIONS = Object.freeze([
    Object.freeze({ id: 'hp_potion', labelKo: 'HP 물약', hpRestore: 50, mpRestore: 0 }),
    Object.freeze({ id: 'mp_potion', labelKo: 'MP 물약', hpRestore: 0, mpRestore: 40 }),
  ]);
  const POTION_BY_ID = new Map(POTIONS.map((p) => [p.id, p]));
  const LEDGER_KEYS = Object.freeze(['resources', 'gold', 'wood', 'stone', 'iron', 'cost', 'price']);

  const isInt = (v) => typeof v === 'number' && Number.isSafeInteger(v);
  const isReceiptId = (v) => typeof v === 'string' && RECEIPT_ID_PATTERN.test(v);
  function deepFreeze(v) {
    if (v && typeof v === 'object' && !Object.isFrozen(v)) {
      for (const k of Object.keys(v)) deepFreeze(v[k]);
      Object.freeze(v);
    }
    return v;
  }
  function isPlain(v) {
    try {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
      const p = Object.getPrototypeOf(v);
      if (p !== Object.prototype && p !== null) return false;
      for (const k of Object.keys(v)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') return false;
        const d = Object.getOwnPropertyDescriptor(v, k);
        if (!d || !('value' in d)) return false;
      }
      return true;
    } catch { return false; }
  }
  const exactKeys = (v, keys) => isPlain(v) && Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
  const hasLedgerKey = (v) => isPlain(v) && Object.keys(v).some((k) => LEDGER_KEYS.includes(k));
  function fail(state, reason, info) { return deepFreeze({ ok: false, reason, state, ...(info ? { info } : {}) }); }
  function succeed(state, info) { return deepFreeze({ ok: true, reason: null, state, ...(info ? { info } : {}) }); }

  const STATE_KEYS = ['schema', 'version', 'autoEatEnabled', 'autoPotionEnabled', 'lastMinute',
    'ingredients', 'potions', 'servings', 'pendingCook', 'activeBuff', 'processedReceipts'];
  const zeroMap = (ids) => Object.fromEntries(ids.map((id) => [id, 0]));
  const isCountMap = (v, ids, max) => exactKeys(v, ids) && ids.every((id) => isInt(v[id]) && v[id] >= 0 && v[id] <= max);
  const isReceiptList = (v) => Array.isArray(v) && v.length <= MAX_RECEIPTS
    && v.every(isReceiptId) && new Set(v).size === v.length;

  function isValidState(s) {
    try {
      if (!exactKeys(s, STATE_KEYS) || s.schema !== MODULE_ID || s.version !== VERSION) return false;
      if (typeof s.autoEatEnabled !== 'boolean' || typeof s.autoPotionEnabled !== 'boolean') return false;
      if (!isInt(s.lastMinute) || s.lastMinute < 0) return false;
      if (!isCountMap(s.ingredients, INGREDIENT_IDS, MAX_STOCK)) return false;
      if (!isCountMap(s.potions, POTIONS.map((p) => p.id), MAX_STOCK)) return false;
      if (!isCountMap(s.servings, RECIPES.map((r) => r.id), MAX_SERVINGS)) return false;
      if (!isReceiptList(s.processedReceipts)) return false;
      if (s.pendingCook !== null) {
        const p = s.pendingCook;
        if (!exactKeys(p, ['recipeId', 'startedAtMinute', 'readyAtMinute'])) return false;
        if (!RECIPE_BY_ID.has(p.recipeId)) return false;
        if (!isInt(p.startedAtMinute) || p.startedAtMinute < 0 || p.startedAtMinute > s.lastMinute) return false;
        if (p.readyAtMinute !== p.startedAtMinute + COOK_MINUTES) return false;
      }
      if (s.activeBuff !== null) {
        const b = s.activeBuff;
        if (!exactKeys(b, ['recipeId', 'startedAtMinute', 'expiresAtMinute'])) return false;
        if (!RECIPE_BY_ID.has(b.recipeId)) return false;
        if (!isInt(b.startedAtMinute) || b.startedAtMinute < 0 || b.startedAtMinute > s.lastMinute) return false;
        if (b.expiresAtMinute !== b.startedAtMinute + BUFF_MINUTES) return false;
      }
      return true;
    } catch { return false; }
  }
  function clone(s, patch) {
    return deepFreeze({
      schema: MODULE_ID, version: VERSION,
      autoEatEnabled: s.autoEatEnabled, autoPotionEnabled: s.autoPotionEnabled,
      lastMinute: s.lastMinute,
      ingredients: { ...s.ingredients }, potions: { ...s.potions }, servings: { ...s.servings },
      pendingCook: s.pendingCook ? { ...s.pendingCook } : null,
      activeBuff: s.activeBuff ? { ...s.activeBuff } : null,
      processedReceipts: [...s.processedReceipts],
      ...patch,
    });
  }
  // 공통 입력 검증: 손상 state -> state:null, 원장 키/키 불일치 거부.
  function guard(state, input, keys) {
    if (!isValidState(state)) return fail(null, 'invalid-state');
    if (hasLedgerKey(input)) return fail(state, 'resource-ledger-forbidden');
    if (!exactKeys(input, keys)) return fail(state, 'invalid-input');
    return null;
  }
  // 영수증 사전 검사: 형식 오류/중복은 다른 검증보다 먼저 거부한다(재전송 탐지).
  // 성공 시에만 기록하므로, 여기서 통과해도 실패 연산은 receiptId를 소모하지 않는다.
  function checkReceipt(state, receiptId) {
    if (!isReceiptId(receiptId)) return fail(state, 'invalid-receipt');
    if (state.processedReceipts.includes(receiptId)) {
      return fail(state, 'duplicate-receipt', { receiptId });
    }
    if (state.processedReceipts.length >= MAX_RECEIPTS) return fail(state, 'receipt-capacity-exceeded');
    return null;
  }
  const withReceipt = (state, receiptId, patch) =>
    clone(state, { ...patch, processedReceipts: [...state.processedReceipts, receiptId] });
  function checkMinute(state, nowMinute) {
    if (!isInt(nowMinute) || nowMinute < 0) return fail(state, 'invalid-minute');
    if (nowMinute < state.lastMinute) return fail(state, 'time-regression');
    return null;
  }
  function checkVitals(state, input) {
    const { hp, maxHp, mp, maxMp } = input;
    if (![hp, maxHp, mp, maxMp].every(isInt)) return fail(state, 'invalid-vitals');
    if (maxHp < 1 || maxMp < 0 || maxHp > MAX_VITAL || maxMp > MAX_VITAL) return fail(state, 'invalid-vitals');
    if (hp < 0 || hp > maxHp || mp < 0 || mp > maxMp) return fail(state, 'invalid-vitals');
    return null;
  }
  const cappedRestore = (cur, max, amount) => Math.min(amount, max - cur);
  const recipeHpRestore = (r, hp, maxHp) => (r.hpRestoreFull ? maxHp - hp : cappedRestore(hp, maxHp, r.hpRestore));

  function createState(input) {
    const opts = input === undefined ? {} : input;
    if (hasLedgerKey(opts)) return fail(null, 'resource-ledger-forbidden');
    if (!isPlain(opts) || !Object.keys(opts).every((k) => k === 'autoEatEnabled' || k === 'autoPotionEnabled')) {
      return fail(null, 'invalid-input');
    }
    for (const k of ['autoEatEnabled', 'autoPotionEnabled']) {
      if (Object.hasOwn(opts, k) && typeof opts[k] !== 'boolean') return fail(null, 'invalid-input');
    }
    return succeed(deepFreeze({
      schema: MODULE_ID, version: VERSION,
      autoEatEnabled: Object.hasOwn(opts, 'autoEatEnabled') ? opts.autoEatEnabled : true,
      autoPotionEnabled: Object.hasOwn(opts, 'autoPotionEnabled') ? opts.autoPotionEnabled : true,
      lastMinute: 0,
      ingredients: zeroMap(INGREDIENT_IDS),
      potions: zeroMap(POTIONS.map((p) => p.id)),
      servings: zeroMap(RECIPES.map((r) => r.id)),
      pendingCook: null, activeBuff: null, processedReceipts: [],
    }));
  }

  function setAutoEat(state, input) {
    const g = guard(state, input, ['enabled']); if (g) return g;
    if (typeof input.enabled !== 'boolean') return fail(state, 'invalid-input');
    return succeed(clone(state, { autoEatEnabled: input.enabled }),
      { autoEatEnabled: input.enabled, autoPotionEnabled: state.autoPotionEnabled, thresholdPercent: AUTO_EAT_HP_THRESHOLD_PERCENT });
  }
  function setAutoPotion(state, input) {
    const g = guard(state, input, ['enabled']); if (g) return g;
    if (typeof input.enabled !== 'boolean') return fail(state, 'invalid-input');
    return succeed(clone(state, { autoPotionEnabled: input.enabled }),
      { autoEatEnabled: state.autoEatEnabled, autoPotionEnabled: input.enabled, thresholdPercent: AUTO_EAT_HP_THRESHOLD_PERCENT });
  }

  // 재고 입고: kind 'ingredient'|'potion'. 완성 요리는 조리로만 얻는다.
  // 동일 입력(receiptId 포함) 재전송은 duplicate-receipt로 거부되어
  // 재고가 중복 증가하지 않는다.
  function addStock(state, input) {
    const g = guard(state, input, ['kind', 'id', 'qty', 'receiptId']); if (g) return g;
    const rc = checkReceipt(state, input.receiptId); if (rc) return rc;
    if (!isInt(input.qty) || input.qty < 1) return fail(state, 'invalid-qty');
    if (input.kind === 'ingredient') {
      if (!INGREDIENT_IDS.includes(input.id)) return fail(state, 'unknown-ingredient');
      if (state.ingredients[input.id] + input.qty > MAX_STOCK) return fail(state, 'stock-capacity-exceeded');
      const ingredients = { ...state.ingredients, [input.id]: state.ingredients[input.id] + input.qty };
      return succeed(withReceipt(state, input.receiptId, { ingredients }), {
        kind: input.kind, id: input.id, addedQty: input.qty, qty: ingredients[input.id],
        receipt: { receiptId: input.receiptId, type: 'stock-in', itemKind: 'ingredient', itemId: input.id, qty: input.qty },
      });
    }
    if (input.kind === 'potion') {
      if (!POTION_BY_ID.has(input.id)) return fail(state, 'unknown-potion');
      if (state.potions[input.id] + input.qty > MAX_STOCK) return fail(state, 'stock-capacity-exceeded');
      const potions = { ...state.potions, [input.id]: state.potions[input.id] + input.qty };
      return succeed(withReceipt(state, input.receiptId, { potions }), {
        kind: input.kind, id: input.id, addedQty: input.qty, qty: potions[input.id],
        receipt: { receiptId: input.receiptId, type: 'stock-in', itemKind: 'potion', itemId: input.id, qty: input.qty },
      });
    }
    return fail(state, 'unknown-stock-kind');
  }

  function startCook(state, input) {
    const g = guard(state, input, ['recipeId', 'nowMinute', 'receiptId']); if (g) return g;
    const rc = checkReceipt(state, input.receiptId); if (rc) return rc;
    const t = checkMinute(state, input.nowMinute); if (t) return t;
    const r = RECIPE_BY_ID.get(input.recipeId);
    if (!r) return fail(state, 'unknown-recipe');
    if (state.pendingCook) return fail(state, 'campfire-busy');
    if (state.servings[r.id] >= MAX_SERVINGS) return fail(state, 'servings-capacity-exceeded');
    const missing = Object.entries(r.ingredients)
      .filter(([id, need]) => state.ingredients[id] < need)
      .map(([id, need]) => ({ id, need, have: state.ingredients[id] }));
    if (missing.length) return fail(state, 'insufficient-ingredients', { missing });
    const ingredients = { ...state.ingredients };
    for (const [id, need] of Object.entries(r.ingredients)) ingredients[id] -= need;
    const pendingCook = { recipeId: r.id, startedAtMinute: input.nowMinute, readyAtMinute: input.nowMinute + COOK_MINUTES };
    return succeed(withReceipt(state, input.receiptId, { ingredients, pendingCook, lastMinute: input.nowMinute }), {
      recipeId: r.id, readyAtMinute: pendingCook.readyAtMinute, cookMinutes: COOK_MINUTES,
      receipt: { receiptId: input.receiptId, type: 'ingredient-consumption', itemKind: 'recipe', itemId: r.id, ingredients: { ...r.ingredients }, atMinute: input.nowMinute },
    });
  }

  function cancelCook(state, input) {
    const g = guard(state, input, ['nowMinute', 'receiptId']); if (g) return g;
    const rc = checkReceipt(state, input.receiptId); if (rc) return rc;
    const t = checkMinute(state, input.nowMinute); if (t) return t;
    if (!state.pendingCook) return fail(state, 'no-pending-cook');
    if (input.nowMinute >= state.pendingCook.readyAtMinute) return fail(state, 'already-ready');
    const r = RECIPE_BY_ID.get(state.pendingCook.recipeId);
    const ingredients = { ...state.ingredients };
    for (const [id, need] of Object.entries(r.ingredients)) {
      if (ingredients[id] + need > MAX_STOCK) return fail(state, 'stock-capacity-exceeded');
      ingredients[id] += need;
    }
    return succeed(withReceipt(state, input.receiptId, { ingredients, pendingCook: null, lastMinute: input.nowMinute }), {
      recipeId: r.id, refunded: { ...r.ingredients },
      receipt: { receiptId: input.receiptId, type: 'cook-cancel-refund', itemKind: 'recipe', itemId: r.id, ingredients: { ...r.ingredients }, atMinute: input.nowMinute },
    });
  }

  function completeCook(state, input) {
    const g = guard(state, input, ['nowMinute', 'receiptId']); if (g) return g;
    const rc = checkReceipt(state, input.receiptId); if (rc) return rc;
    const t = checkMinute(state, input.nowMinute); if (t) return t;
    if (!state.pendingCook) return fail(state, 'no-pending-cook');
    if (input.nowMinute < state.pendingCook.readyAtMinute) {
      return fail(state, 'not-ready', { remainingMinutes: state.pendingCook.readyAtMinute - input.nowMinute });
    }
    const r = RECIPE_BY_ID.get(state.pendingCook.recipeId);
    if (state.servings[r.id] >= MAX_SERVINGS) return fail(state, 'servings-capacity-exceeded');
    const servings = { ...state.servings, [r.id]: state.servings[r.id] + 1 };
    return succeed(withReceipt(state, input.receiptId, { servings, pendingCook: null, lastMinute: input.nowMinute }), {
      recipeId: r.id, servings: servings[r.id],
      receipt: { receiptId: input.receiptId, type: 'cook-complete', itemKind: 'recipe', itemId: r.id, qty: 1, atMinute: input.nowMinute },
    });
  }

  function applyEat(state, r, input, via) {
    const hpRestored = recipeHpRestore(r, input.hp, input.maxHp);
    const mpRestored = cappedRestore(input.mp, input.maxMp, r.mpRestore);
    const servings = { ...state.servings, [r.id]: state.servings[r.id] - 1 };
    const activeBuff = { recipeId: r.id, startedAtMinute: input.nowMinute, expiresAtMinute: input.nowMinute + BUFF_MINUTES };
    const next = withReceipt(state, input.receiptId, { servings, activeBuff, lastMinute: input.nowMinute });
    return succeed(next, {
      action: 'eat', recipeId: r.id, hpRestored, mpRestored,
      hp: input.hp + hpRestored, mp: input.mp + mpRestored,
      buff: { ...r.buff }, buffExpiresAtMinute: activeBuff.expiresAtMinute,
      receipt: { receiptId: input.receiptId, type: 'consumption', itemKind: 'recipe', itemId: r.id, qty: 1, via, atMinute: input.nowMinute },
    });
  }

  function eat(state, input) {
    const g = guard(state, input, ['recipeId', 'nowMinute', 'hp', 'maxHp', 'mp', 'maxMp', 'receiptId']); if (g) return g;
    const rc = checkReceipt(state, input.receiptId); if (rc) return rc;
    const t = checkMinute(state, input.nowMinute); if (t) return t;
    const v = checkVitals(state, input); if (v) return v;
    const r = RECIPE_BY_ID.get(input.recipeId);
    if (!r) return fail(state, 'unknown-recipe');
    if (input.hp === 0) return fail(state, 'dead');
    if (state.servings[r.id] < 1) return fail(state, 'no-serving');
    return applyEat(state, r, input, 'manual');
  }

  function applyPotion(state, p, input, via) {
    const hpRestored = cappedRestore(input.hp, input.maxHp, p.hpRestore);
    const mpRestored = cappedRestore(input.mp, input.maxMp, p.mpRestore);
    const potions = { ...state.potions, [p.id]: state.potions[p.id] - 1 };
    const next = withReceipt(state, input.receiptId, { potions, lastMinute: input.nowMinute });
    return succeed(next, {
      action: 'potion', potionId: p.id, hpRestored, mpRestored,
      hp: input.hp + hpRestored, mp: input.mp + mpRestored,
      receipt: { receiptId: input.receiptId, type: 'consumption', itemKind: 'potion', itemId: p.id, qty: 1, via, atMinute: input.nowMinute },
    });
  }

  function usePotion(state, input) {
    const g = guard(state, input, ['potionId', 'nowMinute', 'hp', 'maxHp', 'mp', 'maxMp', 'receiptId']); if (g) return g;
    const rc = checkReceipt(state, input.receiptId); if (rc) return rc;
    const t = checkMinute(state, input.nowMinute); if (t) return t;
    const v = checkVitals(state, input); if (v) return v;
    const p = POTION_BY_ID.get(input.potionId);
    if (!p) return fail(state, 'unknown-potion');
    if (input.hp === 0) return fail(state, 'dead');
    if (state.potions[p.id] < 1) return fail(state, 'no-potion');
    // 낭비 방지: 해당 자원이 가득이면 소비하지 않는다(receiptId도 소모하지 않음).
    if (p.hpRestore > 0 && input.hp >= input.maxHp) return fail(state, 'already-full');
    if (p.mpRestore > 0 && input.mp >= input.maxMp) return fail(state, 'already-full');
    return applyPotion(state, p, input, 'manual');
  }

  // 자동 판정: HP <= 35% (정수 비교 hp*100 <= maxHp*35) 일 때만 1개 소비.
  // autoEatEnabled=요리, autoPotionEnabled=HP 물약을 각각 따로 켜고 끈다.
  // 실제 소비가 있을 때만 receiptId를 기록하고, none이면 소모하지 않는다.
  function autoEatTick(state, input) {
    const g = guard(state, input, ['nowMinute', 'hp', 'maxHp', 'mp', 'maxMp', 'receiptId']); if (g) return g;
    const rc = checkReceipt(state, input.receiptId); if (rc) return rc;
    const t = checkMinute(state, input.nowMinute); if (t) return t;
    const v = checkVitals(state, input); if (v) return v;
    const none = (why, triggered) => succeed(clone(state, { lastMinute: input.nowMinute }), {
      action: 'none', triggered, why, hp: input.hp, mp: input.mp, receipt: null,
      autoEatEnabled: state.autoEatEnabled, autoPotionEnabled: state.autoPotionEnabled,
    });
    if (input.hp === 0) return none('dead', false);
    if (input.hp * 100 > input.maxHp * AUTO_EAT_HP_THRESHOLD_PERCENT) return none('above-threshold', false);
    if (!state.autoEatEnabled && !state.autoPotionEnabled) return none('auto-eat-and-auto-potion-off', false);
    if (state.autoEatEnabled) {
      const candidates = RECIPES.filter((r) => state.servings[r.id] > 0 && recipeHpRestore(r, input.hp, input.maxHp) > 0)
        .sort((a, b) => recipeHpRestore(b, input.hp, input.maxHp) - recipeHpRestore(a, input.hp, input.maxHp)
          || RECIPES.indexOf(a) - RECIPES.indexOf(b));
      if (candidates.length) {
        const r = applyEat(state, candidates[0], input, 'auto-eat');
        return succeed(r.state, { ...r.info, triggered: true, via: 'auto-eat' });
      }
    }
    if (state.autoPotionEnabled && state.potions.hp_potion > 0) {
      const r = applyPotion(state, POTION_BY_ID.get('hp_potion'), input, 'auto-potion');
      return succeed(r.state, { ...r.info, triggered: true, via: 'auto-potion' });
    }
    const why = state.autoEatEnabled && !state.autoPotionEnabled ? 'no-food-auto-potion-off'
      : !state.autoEatEnabled && state.autoPotionEnabled ? 'no-hp-potion-auto-eat-off'
        : 'no-food-or-hp-potion';
    return none(why, true);
  }

  function summary(state, input) {
    const g = guard(state, input, ['nowMinute']); if (g) return g;
    const t = checkMinute(state, input.nowMinute); if (t) return t;
    const buff = state.activeBuff && input.nowMinute < state.activeBuff.expiresAtMinute
      ? { recipeId: state.activeBuff.recipeId, buff: { ...RECIPE_BY_ID.get(state.activeBuff.recipeId).buff },
          remainingMinutes: state.activeBuff.expiresAtMinute - input.nowMinute }
      : null;
    return succeed(state, {
      autoEatEnabled: state.autoEatEnabled,
      autoPotionEnabled: state.autoPotionEnabled,
      thresholdPercent: AUTO_EAT_HP_THRESHOLD_PERCENT,
      pendingCook: state.pendingCook ? { ...state.pendingCook,
        remainingMinutes: Math.max(0, state.pendingCook.readyAtMinute - input.nowMinute) } : null,
      activeBuff: buff,
      servings: { ...state.servings }, potions: { ...state.potions },
      processedReceiptCount: state.processedReceipts.length,
    });
  }

  function hasProcessedReceipt(state, receiptId) {
    return isValidState(state) && isReceiptId(receiptId) && state.processedReceipts.includes(receiptId);
  }
  function snapshot(state) {
    if (!isValidState(state)) return fail(null, 'invalid-state');
    return succeed(clone(state, {}));
  }
  function restore(snap) {
    if (!isValidState(snap)) return fail(null, 'invalid-snapshot');
    return succeed(clone(snap, {}));
  }

  return deepFreeze({
    MODULE_ID, VERSION, BLOCK_META,
    COOK_MINUTES, BUFF_MINUTES, AUTO_EAT_HP_THRESHOLD_PERCENT, MAX_RECEIPTS,
    listRecipes: () => RECIPES,
    getRecipe: (id) => RECIPE_BY_ID.get(id) || null,
    listIngredients: () => INGREDIENT_IDS,
    listPotions: () => POTIONS,
    getPotion: (id) => POTION_BY_ID.get(id) || null,
    isReceiptId, hasProcessedReceipt,
    createState, setAutoEat, setAutoPotion, addStock,
    startCook, cancelCook, completeCook,
    eat, usePotion, autoEatTick, summary, snapshot, restore,
  });
});
