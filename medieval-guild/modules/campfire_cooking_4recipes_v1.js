'use strict';
/**
 * campfire_cooking_4recipes_v1 — 모닥불 요리 4종 순수 로직.
 *
 * 규격: 요리 4종, 조리 10분(COOK_MINUTES) / 섭취 버프 10분(BUFF_MINUTES),
 * HP·MP 물약, 자동먹기 HP 35% 이하에서 ON/OFF 토글.
 * 시간은 호출자가 주는 정수 분(nowMinute)으로만 흐른다 — Date/난수 없음.
 * 재료·물약·완성품 재고는 이 모듈 state가 소유하고, 골드 등 외부 자원
 * 원장 키(gold/resources/...)가 입력에 있으면 거부한다.
 * 결정론·fail-closed·입력 무변형·반환 동결. 손상 state면 state:null.
 * 자동먹기 우선순위(결정론): 완성 요리(HP 회복량 큰 순, 동률이면 레시피
 * 표 순서) → HP 물약. 한 번의 tick에 최대 1개만 소비한다. MP 물약은
 * 자동 사용하지 않는다(수동 usePotion 전용). 사망(hp=0) 시 먹지 않는다.
 * 음식 버프는 1슬롯: 새로 먹으면 기존 버프를 교체한다(중첩 없음).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CampfireCooking4RecipesV1 = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const MODULE_ID = 'campfire_cooking_4recipes_v1';
  const VERSION = '1.0.0';
  const COOK_MINUTES = 10;
  const BUFF_MINUTES = 10;
  const AUTO_EAT_HP_THRESHOLD_PERCENT = 35;
  const MAX_STOCK = 999;
  const MAX_SERVINGS = 99;
  const MAX_VITAL = 1000000;

  const BLOCK_META = Object.freeze({
    id: MODULE_ID, version: VERSION, kind: 'pure-logic', deterministic: true,
    failClosed: true, dependencies: Object.freeze([]),
    recipeCount: 4, cookMinutes: COOK_MINUTES, buffMinutes: BUFF_MINUTES,
    autoEatHpThresholdPercent: AUTO_EAT_HP_THRESHOLD_PERCENT,
    ownsResourceLedger: false,
  });

  // buffBp: 섭취 후 BUFF_MINUTES 동안 적용되는 보정(bp). 회복량은 정수 고정.
  const RECIPES = Object.freeze([
    recipe('grilled_meat', '구운 고기', { raw_meat: 2, salt: 1 }, 45, 0, { attackBp: 800 }),
    recipe('mushroom_soup', '버섯 수프', { mushroom: 3, water: 1 }, 25, 20, { defenseBp: 800 }),
    recipe('herb_tea', '허브차', { herb: 2, water: 1 }, 10, 45, { mpRegenBp: 1200 }),
    recipe('roasted_fish', '구운 생선', { raw_fish: 2, herb: 1 }, 35, 15, { critBp: 600 }),
  ]);
  function recipe(id, labelKo, ingredients, hpRestore, mpRestore, buff) {
    return Object.freeze({
      id, labelKo, ingredients: Object.freeze({ ...ingredients }),
      cookMinutes: COOK_MINUTES, buffMinutes: BUFF_MINUTES,
      hpRestore, mpRestore, buff: Object.freeze({ ...buff }),
    });
  }
  const RECIPE_BY_ID = new Map(RECIPES.map((r) => [r.id, r]));
  const INGREDIENT_IDS = Object.freeze(['raw_meat', 'salt', 'mushroom', 'water', 'herb', 'raw_fish']);
  const POTIONS = Object.freeze([
    Object.freeze({ id: 'hp_potion', labelKo: 'HP 물약', hpRestore: 50, mpRestore: 0 }),
    Object.freeze({ id: 'mp_potion', labelKo: 'MP 물약', hpRestore: 0, mpRestore: 40 }),
  ]);
  const POTION_BY_ID = new Map(POTIONS.map((p) => [p.id, p]));
  const LEDGER_KEYS = Object.freeze(['resources', 'gold', 'wood', 'stone', 'iron', 'cost', 'price']);

  const isInt = (v) => typeof v === 'number' && Number.isSafeInteger(v);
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

  const STATE_KEYS = ['schema', 'version', 'autoEatEnabled', 'lastMinute', 'ingredients', 'potions', 'servings', 'pendingCook', 'activeBuff'];
  const zeroMap = (ids) => Object.fromEntries(ids.map((id) => [id, 0]));
  const isCountMap = (v, ids, max) => exactKeys(v, ids) && ids.every((id) => isInt(v[id]) && v[id] >= 0 && v[id] <= max);

  function isValidState(s) {
    try {
      if (!exactKeys(s, STATE_KEYS) || s.schema !== MODULE_ID || s.version !== VERSION) return false;
      if (typeof s.autoEatEnabled !== 'boolean') return false;
      if (!isInt(s.lastMinute) || s.lastMinute < 0) return false;
      if (!isCountMap(s.ingredients, INGREDIENT_IDS, MAX_STOCK)) return false;
      if (!isCountMap(s.potions, POTIONS.map((p) => p.id), MAX_STOCK)) return false;
      if (!isCountMap(s.servings, RECIPES.map((r) => r.id), MAX_SERVINGS)) return false;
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
      autoEatEnabled: s.autoEatEnabled, lastMinute: s.lastMinute,
      ingredients: { ...s.ingredients }, potions: { ...s.potions }, servings: { ...s.servings },
      pendingCook: s.pendingCook ? { ...s.pendingCook } : null,
      activeBuff: s.activeBuff ? { ...s.activeBuff } : null,
      ...patch,
    });
  }
  // 공통 입력 검증: 손상 state -> state:null, 원장 키/키 불일치/시간 역행 거부.
  function guard(state, input, keys) {
    if (!isValidState(state)) return fail(null, 'invalid-state');
    if (hasLedgerKey(input)) return fail(state, 'resource-ledger-forbidden');
    if (!exactKeys(input, keys)) return fail(state, 'invalid-input');
    return null;
  }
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

  function createState(input) {
    const opts = input === undefined ? {} : input;
    if (hasLedgerKey(opts)) return fail(null, 'resource-ledger-forbidden');
    if (!isPlain(opts) || !Object.keys(opts).every((k) => k === 'autoEatEnabled')) return fail(null, 'invalid-input');
    if (Object.hasOwn(opts, 'autoEatEnabled') && typeof opts.autoEatEnabled !== 'boolean') return fail(null, 'invalid-input');
    return succeed(deepFreeze({
      schema: MODULE_ID, version: VERSION,
      autoEatEnabled: Object.hasOwn(opts, 'autoEatEnabled') ? opts.autoEatEnabled : true,
      lastMinute: 0,
      ingredients: zeroMap(INGREDIENT_IDS),
      potions: zeroMap(POTIONS.map((p) => p.id)),
      servings: zeroMap(RECIPES.map((r) => r.id)),
      pendingCook: null, activeBuff: null,
    }));
  }

  function setAutoEat(state, input) {
    const g = guard(state, input, ['enabled']); if (g) return g;
    if (typeof input.enabled !== 'boolean') return fail(state, 'invalid-input');
    return succeed(clone(state, { autoEatEnabled: input.enabled }),
      { autoEatEnabled: input.enabled, thresholdPercent: AUTO_EAT_HP_THRESHOLD_PERCENT });
  }

  // 재고 입고: kind 'ingredient'|'potion'. 완성 요리는 조리로만 얻는다.
  function addStock(state, input) {
    const g = guard(state, input, ['kind', 'id', 'qty']); if (g) return g;
    if (!isInt(input.qty) || input.qty < 1) return fail(state, 'invalid-qty');
    if (input.kind === 'ingredient') {
      if (!INGREDIENT_IDS.includes(input.id)) return fail(state, 'unknown-ingredient');
      if (state.ingredients[input.id] + input.qty > MAX_STOCK) return fail(state, 'stock-capacity-exceeded');
      const ingredients = { ...state.ingredients, [input.id]: state.ingredients[input.id] + input.qty };
      return succeed(clone(state, { ingredients }), { kind: input.kind, id: input.id, qty: ingredients[input.id] });
    }
    if (input.kind === 'potion') {
      if (!POTION_BY_ID.has(input.id)) return fail(state, 'unknown-potion');
      if (state.potions[input.id] + input.qty > MAX_STOCK) return fail(state, 'stock-capacity-exceeded');
      const potions = { ...state.potions, [input.id]: state.potions[input.id] + input.qty };
      return succeed(clone(state, { potions }), { kind: input.kind, id: input.id, qty: potions[input.id] });
    }
    return fail(state, 'unknown-stock-kind');
  }

  function startCook(state, input) {
    const g = guard(state, input, ['recipeId', 'nowMinute']); if (g) return g;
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
    return succeed(clone(state, { ingredients, pendingCook, lastMinute: input.nowMinute }),
      { recipeId: r.id, readyAtMinute: pendingCook.readyAtMinute, cookMinutes: COOK_MINUTES });
  }

  function cancelCook(state, input) {
    const g = guard(state, input, ['nowMinute']); if (g) return g;
    const t = checkMinute(state, input.nowMinute); if (t) return t;
    if (!state.pendingCook) return fail(state, 'no-pending-cook');
    if (input.nowMinute >= state.pendingCook.readyAtMinute) return fail(state, 'already-ready');
    const r = RECIPE_BY_ID.get(state.pendingCook.recipeId);
    const ingredients = { ...state.ingredients };
    for (const [id, need] of Object.entries(r.ingredients)) {
      if (ingredients[id] + need > MAX_STOCK) return fail(state, 'stock-capacity-exceeded');
      ingredients[id] += need;
    }
    return succeed(clone(state, { ingredients, pendingCook: null, lastMinute: input.nowMinute }),
      { recipeId: r.id, refunded: { ...r.ingredients } });
  }

  function completeCook(state, input) {
    const g = guard(state, input, ['nowMinute']); if (g) return g;
    const t = checkMinute(state, input.nowMinute); if (t) return t;
    if (!state.pendingCook) return fail(state, 'no-pending-cook');
    if (input.nowMinute < state.pendingCook.readyAtMinute) {
      return fail(state, 'not-ready', { remainingMinutes: state.pendingCook.readyAtMinute - input.nowMinute });
    }
    const r = RECIPE_BY_ID.get(state.pendingCook.recipeId);
    if (state.servings[r.id] >= MAX_SERVINGS) return fail(state, 'servings-capacity-exceeded');
    const servings = { ...state.servings, [r.id]: state.servings[r.id] + 1 };
    return succeed(clone(state, { servings, pendingCook: null, lastMinute: input.nowMinute }),
      { recipeId: r.id, servings: servings[r.id] });
  }

  function applyEat(state, r, input) {
    const hpRestored = cappedRestore(input.hp, input.maxHp, r.hpRestore);
    const mpRestored = cappedRestore(input.mp, input.maxMp, r.mpRestore);
    const servings = { ...state.servings, [r.id]: state.servings[r.id] - 1 };
    const activeBuff = { recipeId: r.id, startedAtMinute: input.nowMinute, expiresAtMinute: input.nowMinute + BUFF_MINUTES };
    const next = clone(state, { servings, activeBuff, lastMinute: input.nowMinute });
    return succeed(next, {
      action: 'eat', recipeId: r.id, hpRestored, mpRestored,
      hp: input.hp + hpRestored, mp: input.mp + mpRestored,
      buff: { ...r.buff }, buffExpiresAtMinute: activeBuff.expiresAtMinute,
    });
  }

  function eat(state, input) {
    const g = guard(state, input, ['recipeId', 'nowMinute', 'hp', 'maxHp', 'mp', 'maxMp']); if (g) return g;
    const t = checkMinute(state, input.nowMinute); if (t) return t;
    const v = checkVitals(state, input); if (v) return v;
    const r = RECIPE_BY_ID.get(input.recipeId);
    if (!r) return fail(state, 'unknown-recipe');
    if (input.hp === 0) return fail(state, 'dead');
    if (state.servings[r.id] < 1) return fail(state, 'no-serving');
    return applyEat(state, r, input);
  }

  function applyPotion(state, p, input) {
    const hpRestored = cappedRestore(input.hp, input.maxHp, p.hpRestore);
    const mpRestored = cappedRestore(input.mp, input.maxMp, p.mpRestore);
    const potions = { ...state.potions, [p.id]: state.potions[p.id] - 1 };
    const next = clone(state, { potions, lastMinute: input.nowMinute });
    return succeed(next, {
      action: 'potion', potionId: p.id, hpRestored, mpRestored,
      hp: input.hp + hpRestored, mp: input.mp + mpRestored,
    });
  }

  function usePotion(state, input) {
    const g = guard(state, input, ['potionId', 'nowMinute', 'hp', 'maxHp', 'mp', 'maxMp']); if (g) return g;
    const t = checkMinute(state, input.nowMinute); if (t) return t;
    const v = checkVitals(state, input); if (v) return v;
    const p = POTION_BY_ID.get(input.potionId);
    if (!p) return fail(state, 'unknown-potion');
    if (input.hp === 0) return fail(state, 'dead');
    if (state.potions[p.id] < 1) return fail(state, 'no-potion');
    // 낭비 방지: 해당 자원이 가득이면 소비하지 않는다.
    if (p.hpRestore > 0 && input.hp >= input.maxHp) return fail(state, 'already-full');
    if (p.mpRestore > 0 && input.mp >= input.maxMp) return fail(state, 'already-full');
    return applyPotion(state, p, input);
  }

  // 자동먹기: HP <= 35% (정수 비교 hp*100 <= maxHp*35) 일 때만 1개 소비.
  function autoEatTick(state, input) {
    const g = guard(state, input, ['nowMinute', 'hp', 'maxHp', 'mp', 'maxMp']); if (g) return g;
    const t = checkMinute(state, input.nowMinute); if (t) return t;
    const v = checkVitals(state, input); if (v) return v;
    const none = (why) => succeed(clone(state, { lastMinute: input.nowMinute }),
      { action: 'none', triggered: false, why, hp: input.hp, mp: input.mp });
    if (!state.autoEatEnabled) return none('auto-eat-off');
    if (input.hp === 0) return none('dead');
    if (input.hp * 100 > input.maxHp * AUTO_EAT_HP_THRESHOLD_PERCENT) return none('above-threshold');
    const candidates = RECIPES.filter((r) => state.servings[r.id] > 0 && r.hpRestore > 0)
      .sort((a, b) => b.hpRestore - a.hpRestore || RECIPES.indexOf(a) - RECIPES.indexOf(b));
    if (candidates.length) {
      const r = applyEat(state, candidates[0], input);
      return succeed(r.state, { ...r.info, triggered: true, via: 'auto-eat' });
    }
    if (state.potions.hp_potion > 0) {
      const r = applyPotion(state, POTION_BY_ID.get('hp_potion'), input);
      return succeed(r.state, { ...r.info, triggered: true, via: 'auto-eat' });
    }
    return succeed(clone(state, { lastMinute: input.nowMinute }),
      { action: 'none', triggered: true, why: 'no-food-or-hp-potion', hp: input.hp, mp: input.mp });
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
      thresholdPercent: AUTO_EAT_HP_THRESHOLD_PERCENT,
      pendingCook: state.pendingCook ? { ...state.pendingCook,
        remainingMinutes: Math.max(0, state.pendingCook.readyAtMinute - input.nowMinute) } : null,
      activeBuff: buff,
      servings: { ...state.servings }, potions: { ...state.potions },
    });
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
    COOK_MINUTES, BUFF_MINUTES, AUTO_EAT_HP_THRESHOLD_PERCENT,
    listRecipes: () => RECIPES,
    getRecipe: (id) => RECIPE_BY_ID.get(id) || null,
    listIngredients: () => INGREDIENT_IDS,
    listPotions: () => POTIONS,
    getPotion: (id) => POTION_BY_ID.get(id) || null,
    createState, setAutoEat, addStock,
    startCook, cancelCook, completeCook,
    eat, usePotion, autoEatTick, summary, snapshot, restore,
  });
});
