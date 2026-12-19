// 《잿빛 길드: 심연의 상인》 — 모닥불 요리 & 버프 식사 순수 모듈 (MUSE, 블록 28)
// 규칙: DOM 접근 없음, 전역 난수 없음(인자 rng만 사용), 상태 저장 없음(입력 -> 반환).
// 본체 조립 시 초코가 state 연결을 맡는다. 수치는 테스트 가설이며
// 닷 밸런스 기준표 확정 시 이 파일 안에서만 조정한다.
//
// state 형태:
//   {
//     ingredients: { fish: n, herb: n, meat: n },          // 어획물/약초/고기
//     buffs: [{ recipeId, stacks, remainingTurns }],        // 활성 버프
//   }
// 실패 반환은 입력 state를 그대로(같은 참조) 돌려준다 — 재료 부족·최대 중첩·
// 미지 ID·음수 수량 등 어떤 실패에서도 재료/버프가 변하지 않는다(무변경 보장).
// 성공 반환은 새 state 객체이며 입력은 변형하지 않는다.

// 재료 3종. id는 저장 키이므로 바꾸지 않는다.
export const INGREDIENTS = Object.freeze([
  Object.freeze({ id: 'fish', name: '어획물', source: 'fishing' }),
  Object.freeze({ id: 'herb', name: '약초', source: 'forage' }),
  Object.freeze({ id: 'meat', name: '고기', source: 'hunt' }),
]);

const INGREDIENT_IDS = new Set(INGREDIENTS.map((i) => i.id));
// Map 조회만 쓴다 — 평범한 객체 조회는 'toString'/'constructor' 같은
// Object.prototype 상속 키가 등록된 출처인 것처럼 통과해 재료 상태에
// 잘못된 키/NaN을 만든다. 등록된 출처만 정확히 받는다.
const SOURCE_TO_INGREDIENT = new Map([
  ['fishing', 'fish'],
  ['forage', 'herb'],
  ['hunt', 'meat'],
]);

// 버프 요리. buff.amount 단위: crit/drop은 %포인트, maxHp는 절대값.
// maxStacks가 요리별 최대 중첩 상한이다.
export const RECIPES = Object.freeze([
  Object.freeze({
    id: 'grilled_abyss_fish', name: '심연 생선구이',
    cost: Object.freeze({ fish: 2, herb: 1 }),
    buff: Object.freeze({ stat: 'crit', amount: 5 }),
    durationTurns: 3, maxStacks: 3,
  }),
  Object.freeze({
    id: 'herb_meat_stew', name: '약초 고기 스튜',
    cost: Object.freeze({ herb: 2, meat: 1 }),
    buff: Object.freeze({ stat: 'maxHp', amount: 30 }),
    durationTurns: 4, maxStacks: 3,
  }),
  Object.freeze({
    id: 'campfire_meat_feast', name: '모닥불 고기 잔치',
    cost: Object.freeze({ meat: 2, fish: 1 }),
    buff: Object.freeze({ stat: 'drop', amount: 10 }),
    durationTurns: 3, maxStacks: 2,
  }),
  Object.freeze({
    id: 'guild_surf_and_turf', name: '길드 산해진미',
    cost: Object.freeze({ fish: 2, meat: 2, herb: 2 }),
    buff: Object.freeze({ stat: 'atk', amount: 8 }),
    durationTurns: 5, maxStacks: 2,
  }),
]);

export function getIngredient(id) {
  return INGREDIENTS.find((i) => i.id === id) || null;
}

export function listIngredients() {
  return [...INGREDIENTS];
}

export function getRecipe(id) {
  return RECIPES.find((r) => r.id === id) || null;
}

export function listRecipes() {
  return [...RECIPES];
}

// rng 양쪽 형식 호환: 함수형 rng() 또는 엔진형 { next() }.
// 무효 rng(형식 불일치/예외/NaN·Infinity 등 비유한 반환)는 null을 돌려
// 호출자가 기본 수량을 지급하지 않고 원본 state를 유지하게 한다.
// 유한한 범위 밖 값만 [0, 1) 로 클램프한다.
function drawRng(rng) {
  let v;
  try {
    if (typeof rng === 'function') v = rng();
    else if (rng && typeof rng.next === 'function') v = rng.next();
    else return null;
  } catch {
    return null;
  }
  if (!Number.isFinite(v)) return null;
  if (v <= 0) return 0;
  if (v >= 1) return 1 - Number.EPSILON;
  return v;
}

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

// state 유효성 검사. 재료 수량이 음수/NaN이거나 버프 항목이 깨졌으면
// 조리·채집·틱을 무변경으로 거부하기 위한 판정이다(조용한 클램프로
// 음수 재료를 0으로 만들어 조리를 통과시키지 않는다).
// 미지 재료 키는 무시하지 않고 무효로 본다 — 저장 오염을 조기에 드러낸다.
function validateState(state) {
  if (!isPlainObject(state)) return 'invalid_state';
  const ing = state.ingredients === undefined ? {} : state.ingredients;
  if (!isPlainObject(ing)) return 'invalid_state';
  for (const [id, n] of Object.entries(ing)) {
    if (!INGREDIENT_IDS.has(id)) return 'invalid_state';
    if (!Number.isFinite(n) || n < 0) return 'invalid_state';
  }
  const buffs = state.buffs === undefined ? [] : state.buffs;
  if (!Array.isArray(buffs)) return 'invalid_state';
  for (const b of buffs) {
    if (!isPlainObject(b) || !getRecipe(b.recipeId)) return 'invalid_state';
    if (!Number.isInteger(b.stacks) || b.stacks < 1) return 'invalid_state';
    if (!Number.isInteger(b.remainingTurns) || b.remainingTurns < 1) return 'invalid_state';
  }
  return null;
}

function cloneState(state) {
  const ingredients = {};
  for (const { id } of INGREDIENTS) {
    ingredients[id] = (state.ingredients && state.ingredients[id]) || 0;
  }
  return {
    ingredients,
    buffs: (state.buffs || []).map((b) => ({
      recipeId: b.recipeId, stacks: b.stacks, remainingTurns: b.remainingTurns,
    })),
  };
}

// 빈 캠프 state 생성. initial의 미지 재료/음수/NaN은 0으로 정리한다
// (생성 시점 정리이며, 이후 연산에서는 validateState가 엄격히 거부한다).
export function createCampState(initial = {}) {
  const src = isPlainObject(initial) && isPlainObject(initial.ingredients)
    ? initial.ingredients : {};
  const ingredients = {};
  for (const { id } of INGREDIENTS) {
    const n = src[id];
    ingredients[id] = Number.isFinite(n) && n > 0 ? n : 0;
  }
  const buffs = [];
  if (isPlainObject(initial) && Array.isArray(initial.buffs)) {
    for (const b of initial.buffs) {
      const recipe = isPlainObject(b) ? getRecipe(b.recipeId) : null;
      if (!recipe) continue;
      if (!Number.isInteger(b.stacks) || b.stacks < 1) continue;
      if (!Number.isInteger(b.remainingTurns) || b.remainingTurns < 1) continue;
      buffs.push({
        recipeId: b.recipeId,
        stacks: Math.min(b.stacks, recipe.maxStacks),
        remainingTurns: b.remainingTurns,
      });
    }
  }
  return { ingredients, buffs };
}

// 같은 요리의 활성 중첩 합계(중복 항목이 있어도 합산해 상한 판정에 쓴다).
function activeStacks(state, recipeId) {
  let total = 0;
  for (const b of state.buffs || []) {
    if (b.recipeId === recipeId) total += b.stacks;
  }
  return total;
}

// 조리 가능 판정. missing은 부족분만 담는다.
export function canCook(state, recipeId) {
  const recipe = getRecipe(recipeId);
  if (!recipe) return { ok: false, reason: 'unknown_recipe', missing: {} };
  const invalid = validateState(state);
  if (invalid) return { ok: false, reason: invalid, missing: {} };
  if (activeStacks(state, recipeId) >= recipe.maxStacks) {
    return { ok: false, reason: 'max_stacks', missing: {}, maxStacks: recipe.maxStacks };
  }
  const missing = {};
  for (const [id, need] of Object.entries(recipe.cost)) {
    const have = (state.ingredients && state.ingredients[id]) || 0;
    if (have < need) missing[id] = need - have;
  }
  if (Object.keys(missing).length > 0) {
    return { ok: false, reason: 'insufficient_ingredients', missing };
  }
  return { ok: true, reason: 'ok', missing: {} };
}

// 조리: 재료 차감 + 버프 중첩(상한 내) + 지속턴 갱신을 한 번의 반환으로
// 원자 처리한다. 실패 시 입력 state를 그대로 반환한다(무변경).
// 이미 있는 버프는 항목을 하나로 합치고 remainingTurns는
// max(기존, 요리 지속턴)으로 갱신한다(줄어들지 않는다).
export function cook(state, recipeId) {
  const verdict = canCook(state, recipeId);
  if (!verdict.ok) return { ok: false, reason: verdict.reason, missing: verdict.missing, state };
  const recipe = getRecipe(recipeId);
  const next = cloneState(state);
  for (const [id, need] of Object.entries(recipe.cost)) {
    next.ingredients[id] -= need;
  }
  const existing = next.buffs.filter((b) => b.recipeId === recipeId);
  const stacks = Math.min(
    existing.reduce((sum, b) => sum + b.stacks, 0) + 1,
    recipe.maxStacks,
  );
  const remainingTurns = Math.max(
    recipe.durationTurns,
    ...existing.map((b) => b.remainingTurns),
  );
  next.buffs = next.buffs.filter((b) => b.recipeId !== recipeId);
  next.buffs.push({ recipeId, stacks, remainingTurns });
  return {
    ok: true, reason: 'ok', state: next,
    buff: { recipeId, stacks, remainingTurns, stat: recipe.buff.stat, amount: recipe.buff.amount },
  };
}

// 재료 획득(수동 지급/전리품 등). 미지 재료·음수·0·NaN·소수 수량은 무변경 거부.
export function addIngredient(state, ingredientId, quantity) {
  if (!INGREDIENT_IDS.has(ingredientId)) {
    return { ok: false, reason: 'unknown_ingredient', state };
  }
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return { ok: false, reason: 'invalid_quantity', state };
  }
  const invalid = validateState(state);
  if (invalid) return { ok: false, reason: invalid, state };
  const next = cloneState(state);
  next.ingredients[ingredientId] += quantity;
  return { ok: true, reason: 'ok', state: next, ingredientId, quantity };
}

// 캠프 채집 미니게임: 낚시(fishing)->어획물, 채집(forage)->약초, 사냥(hunt)->고기.
// 성공 시 rng 정확히 1회 추첨: [0,0.6)=1개, [0.6,0.9)=2개, [0.9,1)=3개.
// 미지 source/무효 state에서는 추첨하지 않는다(반례: rng 미소비).
// 무효 rng에서는 기본 수량을 지급하지 않고 원본 state를 그대로 반환한다.
export function gatherIngredient(state, source, rng) {
  const ingredientId = SOURCE_TO_INGREDIENT.get(source);
  if (!ingredientId) return { ok: false, reason: 'unknown_source', state };
  const invalid = validateState(state);
  if (invalid) return { ok: false, reason: invalid, state };
  const roll = drawRng(rng);
  if (roll === null) return { ok: false, reason: 'invalid_rng', state };
  const quantity = roll < 0.6 ? 1 : roll < 0.9 ? 2 : 3;
  const next = cloneState(state);
  next.ingredients[ingredientId] += quantity;
  return { ok: true, reason: 'ok', state: next, source, ingredientId, quantity };
}

// 활성 버프 합산. 위조/오염된 state 방어: 미지 요리·만료(remainingTurns<1)·
// 음수 중첩은 무시하고, 중첩은 요리별 maxStacks로 캡한다(중복 항목 합산 후 캡).
export function buffTotals(state) {
  const totals = { crit: 0, maxHp: 0, drop: 0, atk: 0 };
  if (!isPlainObject(state) || !Array.isArray(state.buffs)) return totals;
  const stacksByRecipe = new Map();
  for (const b of state.buffs) {
    if (!isPlainObject(b)) continue;
    const recipe = getRecipe(b.recipeId);
    if (!recipe) continue;
    if (!Number.isInteger(b.stacks) || b.stacks < 1) continue;
    if (!Number.isInteger(b.remainingTurns) || b.remainingTurns < 1) continue;
    stacksByRecipe.set(b.recipeId, (stacksByRecipe.get(b.recipeId) || 0) + b.stacks);
  }
  for (const [recipeId, stacks] of stacksByRecipe) {
    const recipe = getRecipe(recipeId);
    totals[recipe.buff.stat] += recipe.buff.amount * Math.min(stacks, recipe.maxStacks);
  }
  return totals;
}

// 턴 경과: remainingTurns 차감, 0 이하가 된 버프 제거(expired에 recipeId 목록).
// 음수/NaN/소수 turns는 무변경 거부. turns=0은 무변화 성공(복사본 반환).
export function tickBuffs(state, turns = 1) {
  if (!Number.isInteger(turns) || turns < 0) {
    return { ok: false, reason: 'invalid_turns', state, expired: [] };
  }
  const invalid = validateState(state);
  if (invalid) return { ok: false, reason: invalid, state, expired: [] };
  const next = cloneState(state);
  const expired = [];
  next.buffs = next.buffs.filter((b) => {
    b.remainingTurns -= turns;
    if (b.remainingTurns <= 0) {
      expired.push(b.recipeId);
      return false;
    }
    return true;
  });
  return { ok: true, reason: 'ok', state: next, expired };
}

// 데이터 무결성 자체 점검(테스트/QA용). 문제 목록 반환, 정상이면 [].
export function validateFishingCampData() {
  const problems = [];
  const ingredientIds = new Set();
  for (const ing of INGREDIENTS) {
    if (ingredientIds.has(ing.id)) problems.push(`duplicate ingredient ${ing.id}`);
    ingredientIds.add(ing.id);
    if (SOURCE_TO_INGREDIENT.get(ing.source) !== ing.id) {
      problems.push(`ingredient ${ing.id} source mismatch`);
    }
  }
  const recipeIds = new Set();
  const stats = new Set();
  for (const recipe of RECIPES) {
    if (recipeIds.has(recipe.id)) problems.push(`duplicate recipe ${recipe.id}`);
    recipeIds.add(recipe.id);
    stats.add(recipe.buff.stat);
    const costEntries = Object.entries(recipe.cost);
    if (costEntries.length === 0) problems.push(`recipe ${recipe.id} empty cost`);
    for (const [id, need] of costEntries) {
      if (!ingredientIds.has(id)) problems.push(`recipe ${recipe.id} unknown ingredient ${id}`);
      if (!Number.isInteger(need) || need <= 0) problems.push(`recipe ${recipe.id} bad cost ${id}`);
    }
    if (!(recipe.buff.amount > 0)) problems.push(`recipe ${recipe.id} bad buff amount`);
    if (!Number.isInteger(recipe.durationTurns) || recipe.durationTurns < 1) {
      problems.push(`recipe ${recipe.id} bad duration`);
    }
    if (!Number.isInteger(recipe.maxStacks) || recipe.maxStacks < 1) {
      problems.push(`recipe ${recipe.id} bad maxStacks`);
    }
  }
  // 치명/체력/드롭 3종 버프가 모두 존재해야 한다(블록 28 스펙).
  for (const stat of ['crit', 'maxHp', 'drop']) {
    if (!stats.has(stat)) problems.push(`missing buff stat ${stat}`);
  }
  return problems;
}
