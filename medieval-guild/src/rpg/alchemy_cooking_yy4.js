// YY4 — 물약·비약·음식(버프/회복) 제작 레시피 & 효과 데이터
// 순수 ES module. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 밸런스 검증을 대체하지 않는다.
export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});
export const CAPS = Object.freeze({
  qty: 99, silver: 1000000, level: 60, inventoryPerItem: 9999,
  healPct: 100, buffPct: 50, durationSec: 3600, cooldownSec: 3600, stackMax: 99,
});
export const CATEGORIES = Object.freeze(['potion', 'elixir', 'food']);
export const STATIONS = Object.freeze(['alchemy', 'cooking']);
export const EFFECT_KINDS = Object.freeze(['heal', 'buff', 'heal_over_time', 'cleanse']);
export const STATS = Object.freeze(['atk', 'def', 'moveSpeed', 'critRate', 'xpGain', 'goldGain']);
export const CLEANSES = Object.freeze(['poison', 'bleed', 'burn', 'freeze', 'stun', 'silence']);
// 같은 stackGroup 효과는 동시 중첩 금지(교체만) — 버프 인플레이션 차단 규격
export const STACK_GROUPS = Object.freeze(['combat', 'defense', 'utility', 'recovery', 'none']);
const CAT_SET = new Set(CATEGORIES), STATION_SET = new Set(STATIONS);
const KIND_SET = new Set(EFFECT_KINDS), STAT_SET = new Set(STATS);
const CLEANSE_SET = new Set(CLEANSES), GROUP_SET = new Set(STACK_GROUPS);

export const INGREDIENTS = Object.freeze([
  ['red_herb', '붉은 약초', 1], ['blue_herb', '푸른 약초', 1], ['spring_water', '샘물', 1],
  ['salt_crystal', '소금 결정', 2], ['honey', '꿀', 1], ['wheat', '밀', 1],
  ['boar_meat', '멧돼지 고기', 2], ['river_fish', '강 물고기', 2], ['mushroom', '버섯', 1],
  ['ember_core', '잿불 핵', 3], ['frost_shard', '서리 파편', 3], ['arcane_dust', '비전 가루', 3],
  ['holy_relic_fragment', '성물 파편', 4], ['dragon_scale', '용 비늘', 5],
].map(([id, nameKo, tier]) => Object.freeze({ id, nameKo, tier, stackCap: 999 })));
export const INGREDIENT_IDS = Object.freeze(INGREDIENTS.map(m => m.id));
const ING_SET = new Set(INGREDIENT_IDS);

// effect: heal{healPct} / buff{stat,buffPct,durationSec} / heal_over_time{healPct,durationSec} / cleanse{cleanses[]}
const E = (kind, extra) => Object.freeze({ kind, ...extra });
const R = (id, nameKo, category, station, requiredLevel, silverCost, outputQty, cooldownSec, stackGroup, effect, inputs) =>
  Object.freeze({
    id, nameKo, category, station, requiredLevel, silverCost, cooldownSec, stackGroup,
    output: Object.freeze({ itemId: id, qty: outputQty }),
    effect,
    inputs: Object.freeze(inputs.map(([ingredientId, qty]) => Object.freeze({ ingredientId, qty }))),
  });
export const RECIPES = Object.freeze([
  R('potion_minor_heal', '하급 회복 물약', 'potion', 'alchemy', 1, 30, 3, 30, 'none',
    E('heal', { healPct: 25 }), [['red_herb', 2], ['spring_water', 1]]),
  R('potion_heal', '회복 물약', 'potion', 'alchemy', 10, 120, 3, 30, 'none',
    E('heal', { healPct: 50 }), [['red_herb', 4], ['honey', 1], ['spring_water', 2]]),
  R('potion_greater_heal', '상급 회복 물약', 'potion', 'alchemy', 24, 450, 2, 45, 'none',
    E('heal', { healPct: 80 }), [['red_herb', 6], ['salt_crystal', 2], ['arcane_dust', 1]]),
  R('potion_antidote', '해독 물약', 'potion', 'alchemy', 6, 80, 2, 20, 'none',
    E('cleanse', { cleanses: Object.freeze(['poison', 'bleed']) }), [['blue_herb', 3], ['spring_water', 1]]),
  R('potion_purify', '정화 물약', 'potion', 'alchemy', 20, 380, 1, 60, 'none',
    E('cleanse', { cleanses: Object.freeze(['burn', 'freeze', 'stun', 'silence']) }),
    [['blue_herb', 4], ['frost_shard', 1], ['arcane_dust', 1]]),
  R('elixir_strength', '힘의 비약', 'elixir', 'alchemy', 14, 300, 1, 120, 'combat',
    E('buff', { stat: 'atk', buffPct: 15, durationSec: 600 }), [['ember_core', 1], ['red_herb', 3]]),
  R('elixir_guardian', '수호의 비약', 'elixir', 'alchemy', 14, 300, 1, 120, 'defense',
    E('buff', { stat: 'def', buffPct: 15, durationSec: 600 }), [['frost_shard', 1], ['blue_herb', 3]]),
  R('elixir_swift', '신속의 비약', 'elixir', 'alchemy', 18, 420, 1, 120, 'utility',
    E('buff', { stat: 'moveSpeed', buffPct: 12, durationSec: 480 }), [['arcane_dust', 2], ['honey', 2]]),
  R('elixir_focus', '집중의 비약', 'elixir', 'alchemy', 26, 700, 1, 180, 'combat',
    E('buff', { stat: 'critRate', buffPct: 10, durationSec: 600 }), [['arcane_dust', 3], ['salt_crystal', 2]]),
  R('elixir_wisdom', '지혜의 비약', 'elixir', 'alchemy', 22, 650, 1, 300, 'utility',
    E('buff', { stat: 'xpGain', buffPct: 20, durationSec: 1800 }), [['holy_relic_fragment', 1], ['blue_herb', 4]]),
  R('elixir_dragons_blood', '용혈 비약', 'elixir', 'alchemy', 40, 3000, 1, 600, 'combat',
    E('buff', { stat: 'atk', buffPct: 30, durationSec: 900 }),
    [['dragon_scale', 1], ['ember_core', 2], ['red_herb', 6]]),
  R('food_bread', '소금 빵', 'food', 'cooking', 1, 20, 3, 60, 'recovery',
    E('heal_over_time', { healPct: 20, durationSec: 60 }), [['wheat', 3], ['salt_crystal', 1]]),
  R('food_grilled_fish', '소금구이 생선', 'food', 'cooking', 8, 90, 2, 90, 'recovery',
    E('heal_over_time', { healPct: 35, durationSec: 90 }), [['river_fish', 2], ['salt_crystal', 1]]),
  R('food_boar_stew', '멧돼지 스튜', 'food', 'cooking', 16, 260, 1, 120, 'defense',
    E('buff', { stat: 'def', buffPct: 10, durationSec: 1200 }), [['boar_meat', 3], ['mushroom', 2], ['wheat', 2]]),
  R('food_honey_tea', '꿀차', 'food', 'cooking', 5, 60, 2, 60, 'recovery',
    E('heal_over_time', { healPct: 25, durationSec: 60 }), [['honey', 2], ['spring_water', 2]]),
  R('food_feast', '길드 연회 요리', 'food', 'cooking', 32, 1500, 1, 600, 'utility',
    E('buff', { stat: 'goldGain', buffPct: 25, durationSec: 1800 }),
    [['boar_meat', 4], ['river_fish', 3], ['honey', 3], ['salt_crystal', 2]]),
]);
export const RECIPE_IDS = Object.freeze(RECIPES.map(r => r.id));
const RECIPE_MAP = new Map(RECIPES.map(r => [r.id, r]));

// ---- fail-closed snapshot helpers (descriptor only, getter never invoked) ----
function isPlain(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
  const p = Object.getPrototypeOf(o);
  return p === Object.prototype || p === null;
}
function snap(v, seen = new Set()) {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return { ok: true, value: v };
  if (typeof v === 'number') return Number.isFinite(v) ? { ok: true, value: v } : { ok: false };
  if (Array.isArray(v)) {
    if (seen.has(v)) return { ok: false };
    seen.add(v);
    if (Object.keys(v).length !== v.length) return { ok: false };
    const out = [];
    for (let i = 0; i < v.length; i++) {
      const d = Object.getOwnPropertyDescriptor(v, i);
      if (!d || !('value' in d)) return { ok: false };
      const s = snap(d.value, seen);
      if (!s.ok) return { ok: false };
      out.push(s.value);
    }
    seen.delete(v);
    return { ok: true, value: out };
  }
  if (isPlain(v)) {
    if (seen.has(v)) return { ok: false };
    seen.add(v);
    const out = {};
    for (const k of Object.keys(v)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return { ok: false };
      const d = Object.getOwnPropertyDescriptor(v, k);
      if (!d || !('value' in d)) return { ok: false };
      const s = snap(d.value, seen);
      if (!s.ok) return { ok: false };
      out[k] = s.value;
    }
    seen.delete(v);
    return { ok: true, value: out };
  }
  return { ok: false };
}
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const hasKorean = s => typeof s === 'string' && /[가-힣]/.test(s) && s.length <= 40;

function validateEffect(eff, category, stackGroup, errors) {
  if (!isPlain(eff) || !KIND_SET.has(eff.kind)) { errors.push('effect-kind'); return; }
  const keys = Object.keys(eff).sort().join(',');
  if (eff.kind === 'heal') {
    if (keys !== 'healPct,kind' || !isInt(eff.healPct, 1, CAPS.healPct)) errors.push('effect-heal');
    if (category !== 'potion') errors.push('effect-category');
    if (stackGroup !== 'none') errors.push('effect-stackGroup');
  } else if (eff.kind === 'heal_over_time') {
    if (keys !== 'durationSec,healPct,kind' || !isInt(eff.healPct, 1, CAPS.healPct)
      || !isInt(eff.durationSec, 5, CAPS.durationSec)) errors.push('effect-hot');
    if (category !== 'food') errors.push('effect-category');
    if (stackGroup !== 'recovery') errors.push('effect-stackGroup');
  } else if (eff.kind === 'buff') {
    if (keys !== 'buffPct,durationSec,kind,stat' || !STAT_SET.has(eff.stat)
      || !isInt(eff.buffPct, 1, CAPS.buffPct) || !isInt(eff.durationSec, 30, CAPS.durationSec)) errors.push('effect-buff');
    if (category === 'potion') errors.push('effect-category');
    if (stackGroup === 'none' || stackGroup === 'recovery') errors.push('effect-stackGroup');
  } else { // cleanse
    if (keys !== 'cleanses,kind' || !Array.isArray(eff.cleanses) || eff.cleanses.length < 1
      || eff.cleanses.length > CLEANSES.length
      || eff.cleanses.some(c => !CLEANSE_SET.has(c))
      || new Set(eff.cleanses).size !== eff.cleanses.length) errors.push('effect-cleanse');
    if (category !== 'potion') errors.push('effect-category');
    if (stackGroup !== 'none') errors.push('effect-stackGroup');
  }
}

export function validateRecipe(input) {
  const s = snap(input);
  if (!s.ok) return { ok: false, errors: ['polluted-input'] };
  const r = s.value, e = [];
  if (!isPlain(r)) return { ok: false, errors: ['not-object'] };
  if (typeof r.id !== 'string' || !/^[a-z][a-z0-9_]{2,40}$/.test(r.id)) e.push('id');
  if (!hasKorean(r.nameKo)) e.push('nameKo');
  if (!CAT_SET.has(r.category)) e.push('category');
  if (!STATION_SET.has(r.station)) e.push('station');
  // 음식은 요리, 물약·비약은 연금술 — 작업대 불일치 거부
  if (CAT_SET.has(r.category) && STATION_SET.has(r.station)
    && ((r.category === 'food') !== (r.station === 'cooking'))) e.push('station-category');
  if (!isInt(r.requiredLevel, 1, CAPS.level)) e.push('requiredLevel');
  if (!isInt(r.silverCost, 0, CAPS.silver)) e.push('silverCost');
  if (!isInt(r.cooldownSec, 0, CAPS.cooldownSec)) e.push('cooldownSec');
  if (!GROUP_SET.has(r.stackGroup)) e.push('stackGroup');
  if (!isPlain(r.output) || r.output.itemId !== r.id || !isInt(r.output.qty, 1, 10)) e.push('output');
  validateEffect(r.effect, r.category, r.stackGroup, e);
  if (!Array.isArray(r.inputs) || r.inputs.length < 1 || r.inputs.length > 6) e.push('inputs');
  else {
    const seen = new Set();
    for (const inp of r.inputs) {
      if (!isPlain(inp) || !ING_SET.has(inp.ingredientId) || !isInt(inp.qty, 1, CAPS.qty)) e.push('input-entry');
      else if (seen.has(inp.ingredientId)) e.push('input-duplicate');
      else seen.add(inp.ingredientId);
    }
  }
  return { ok: e.length === 0, errors: e };
}

export function validateCatalog(recipes = RECIPES, ingredients = INGREDIENTS) {
  const s = snap(recipes), sm = snap(ingredients);
  if (!s.ok || !sm.ok || !Array.isArray(s.value) || !Array.isArray(sm.value)) {
    return { ok: false, errors: ['polluted-input'] };
  }
  const e = [];
  if (s.value.length === 0) e.push('empty-recipes');
  if (sm.value.length !== INGREDIENT_IDS.length) e.push('ingredients-count');
  const mids = new Set();
  for (const m of sm.value) {
    if (!isPlain(m) || !ING_SET.has(m.id) || !hasKorean(m.nameKo) || !isInt(m.tier, 1, 5) || m.stackCap !== 999) e.push('ingredient-entry');
    else if (mids.has(m.id)) e.push('ingredient-duplicate');
    else mids.add(m.id);
  }
  const ids = new Set(), byCat = { potion: 0, elixir: 0, food: 0 };
  for (const r of s.value) {
    const v = validateRecipe(r);
    if (!v.ok) e.push(...v.errors);
    else if (ids.has(r.id)) e.push('recipe-duplicate');
    else { ids.add(r.id); byCat[r.category]++; }
  }
  for (const c of CATEGORIES) if (byCat[c] === 0) e.push(`category-empty:${c}`);
  return { ok: e.length === 0, errors: e, recipeCount: s.value.length, ingredientCount: sm.value.length, byCategory: byCat };
}

export function getRecipe(id) {
  return typeof id === 'string' && RECIPE_MAP.has(id) ? RECIPE_MAP.get(id) : null;
}
export function listRecipes(filter) {
  if (filter === undefined) return [...RECIPES];
  const s = snap(filter);
  if (!s.ok || !isPlain(s.value)) return null;
  const f = s.value;
  if (f.category !== undefined && !CAT_SET.has(f.category)) return null;
  if (f.station !== undefined && !STATION_SET.has(f.station)) return null;
  if (f.maxLevel !== undefined && !isInt(f.maxLevel, 1, CAPS.level)) return null;
  return RECIPES.filter(r =>
    (f.category === undefined || r.category === f.category)
    && (f.station === undefined || r.station === f.station)
    && (f.maxLevel === undefined || r.requiredLevel <= f.maxLevel));
}

function validInventory(inv) {
  const s = snap(inv);
  if (!s.ok || !isPlain(s.value)) return null;
  for (const [k, v] of Object.entries(s.value)) {
    if (!ING_SET.has(k) && !RECIPE_MAP.has(k)) return null;
    if (!isInt(v, 0, CAPS.inventoryPerItem)) return null;
  }
  return s.value;
}
function validReceipt(receiptId, claimed) {
  if (typeof receiptId !== 'string' || !/^[A-Za-z0-9:_-]{2,80}$/.test(receiptId)) return null;
  const s = snap(claimed ?? []);
  if (!s.ok || !Array.isArray(s.value) || s.value.some(x => typeof x !== 'string')) return null;
  return { receiptId, already: s.value.includes(receiptId) };
}
const atomic = receiptId => ({
  claimReceiptId: receiptId,
  idempotencyKey: `yy4:${receiptId}`,
  atomicSaveWith: ['inventory', 'silver', 'claimedReceiptIds'],
});

export function planCraft(input) {
  const s = snap(input);
  if (!s.ok || !isPlain(s.value)) return { ok: false, errors: ['polluted-input'] };
  const { recipeId, inventory, silver, level, receiptId, claimedReceiptIds } = s.value;
  const recipe = getRecipe(recipeId);
  if (!recipe) return { ok: false, errors: ['unregistered-recipe'] };
  const inv = validInventory(inventory);
  if (!inv) return { ok: false, errors: ['inventory'] };
  if (!isInt(silver, 0, CAPS.silver * 10)) return { ok: false, errors: ['silver'] };
  if (!isInt(level, 1, CAPS.level)) return { ok: false, errors: ['level'] };
  const rc = validReceipt(receiptId, claimedReceiptIds);
  if (!rc) return { ok: false, errors: ['receipt'] };
  if (rc.already) return { ok: false, errors: ['already-claimed'], consumeNothing: true };
  if (level < recipe.requiredLevel) return { ok: false, errors: ['level-too-low'], consumeNothing: true };
  if (silver < recipe.silverCost) return { ok: false, errors: ['silver-insufficient'], consumeNothing: true };
  const missing = [];
  for (const inp of recipe.inputs) {
    const have = inv[inp.ingredientId] ?? 0;
    if (have < inp.qty) missing.push({ ingredientId: inp.ingredientId, need: inp.qty, have });
  }
  if (missing.length) return { ok: false, errors: ['ingredients-insufficient'], missing, consumeNothing: true };
  const nextInventory = { ...inv };
  for (const inp of recipe.inputs) nextInventory[inp.ingredientId] -= inp.qty;
  const stacked = (nextInventory[recipe.id] ?? 0) + recipe.output.qty;
  if (stacked > CAPS.inventoryPerItem) return { ok: false, errors: ['output-stack-cap'], consumeNothing: true };
  nextInventory[recipe.id] = stacked;
  return {
    ok: true, recipeId, output: { ...recipe.output },
    nextInventory, nextSilver: silver - recipe.silverCost, ...atomic(receiptId),
  };
}

// 사용 계획: 쿨다운·스택 그룹 교체·과회복 클램프를 순수 계산. 실제 적용/저장은 본편 몫.
export function planConsume(input) {
  const s = snap(input);
  if (!s.ok || !isPlain(s.value)) return { ok: false, errors: ['polluted-input'] };
  const { itemId, inventory, hpPct, activeEffects, cooldowns, nowSec, receiptId, claimedReceiptIds } = s.value;
  const recipe = getRecipe(itemId);
  if (!recipe) return { ok: false, errors: ['unregistered-item'] };
  const inv = validInventory(inventory);
  if (!inv) return { ok: false, errors: ['inventory'] };
  if (!isInt(hpPct, 0, 100)) return { ok: false, errors: ['hpPct'] };
  if (!isInt(nowSec, 0, Number.MAX_SAFE_INTEGER)) return { ok: false, errors: ['nowSec'] };
  const rc = validReceipt(receiptId, claimedReceiptIds);
  if (!rc) return { ok: false, errors: ['receipt'] };
  if (rc.already) return { ok: false, errors: ['already-claimed'], consumeNothing: true };
  if ((inv[itemId] ?? 0) < 1) return { ok: false, errors: ['item-insufficient'], consumeNothing: true };

  // 쿨다운: 카테고리 단위 마지막 사용 시각 {potion:sec,...}
  const cd = snap(cooldowns ?? {});
  if (!cd.ok || !isPlain(cd.value)) return { ok: false, errors: ['cooldowns'] };
  for (const [k, v] of Object.entries(cd.value)) {
    if (!CAT_SET.has(k) || !isInt(v, 0, Number.MAX_SAFE_INTEGER)) return { ok: false, errors: ['cooldowns'] };
  }
  const lastUsed = cd.value[recipe.category];
  if (lastUsed !== undefined && nowSec < lastUsed + recipe.cooldownSec) {
    return {
      ok: false, errors: ['cooldown'], consumeNothing: true,
      retryAfterSec: lastUsed + recipe.cooldownSec - nowSec,
    };
  }

  // 활성 효과: [{itemId, stackGroup, expiresAtSec}] — 등록 아이템·그룹 대조
  const ae = snap(activeEffects ?? []);
  if (!ae.ok || !Array.isArray(ae.value)) return { ok: false, errors: ['activeEffects'] };
  const replaced = [];
  for (const a of ae.value) {
    if (!isPlain(a) || !RECIPE_MAP.has(a.itemId) || !GROUP_SET.has(a.stackGroup)
      || RECIPE_MAP.get(a.itemId).stackGroup !== a.stackGroup
      || !isInt(a.expiresAtSec, 0, Number.MAX_SAFE_INTEGER)) {
      return { ok: false, errors: ['activeEffects'] };
    }
    if (recipe.stackGroup !== 'none' && a.stackGroup === recipe.stackGroup && a.expiresAtSec > nowSec) {
      replaced.push(a.itemId);
    }
  }

  const eff = recipe.effect;
  let applied;
  if (eff.kind === 'heal') {
    const healedPct = Math.min(eff.healPct, 100 - hpPct);
    if (healedPct <= 0) return { ok: false, errors: ['hp-full'], consumeNothing: true };
    applied = { kind: 'heal', healedPct, nextHpPct: hpPct + healedPct };
  } else if (eff.kind === 'heal_over_time') {
    applied = {
      kind: 'heal_over_time', healPct: eff.healPct, durationSec: eff.durationSec,
      expiresAtSec: nowSec + eff.durationSec,
    };
  } else if (eff.kind === 'buff') {
    applied = {
      kind: 'buff', stat: eff.stat, buffPct: eff.buffPct, durationSec: eff.durationSec,
      expiresAtSec: nowSec + eff.durationSec,
    };
  } else {
    applied = { kind: 'cleanse', cleanses: [...eff.cleanses] };
  }
  const nextInventory = { ...inv, [itemId]: inv[itemId] - 1 };
  return {
    ok: true, itemId, applied, replacedStackGroupEffects: replaced,
    nextInventory,
    nextCooldowns: { ...cd.value, [recipe.category]: nowSec },
    ...atomic(receiptId),
  };
}
