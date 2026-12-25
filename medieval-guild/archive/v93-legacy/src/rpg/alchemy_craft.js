// 연금술·대장간 모듈 (뮤즈) — 순수 함수만. DOM·Math.random 금지.
// 닷 반례 규칙: 재료/은화 부족·알 수 없는 대상·최대 레벨이면 입력 inventory를
// 그대로(같은 참조) 반환하고 RNG도 소비하지 않는다. 성공 시에만 새 객체를 만든다.
// RNG 양쪽 호환: 함수 rng() 또는 엔진 객체 {next()} 모두 받는다.
// 다른 블록 파일에 의존하지 않도록 drawRng를 자체 포함한다(단독 PR 테스트 가능).
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export function drawRng(rng) {
  const v = typeof rng === 'function' ? rng()
    : rng && typeof rng.next === 'function' ? rng.next() : NaN;
  return Number.isFinite(v) ? clamp(v, 0, 0.999999) : 0;
}

export const MATERIALS = Object.freeze([
  'herb', 'crystal', 'bone_dust', 'iron_scrap', 'salt_shard', 'ember', 'abyss_essence',
]);

// 연금술: 체력/마나 물약, 영약(힘/수호), 물약 조합 영약. 대장간: 숫돌/갑옷 보강재.
export const RECIPES = Object.freeze([
  { id: 'hp_potion', name: '체력 물약', kind: 'alchemy', cost: { herb: 2, crystal: 1 }, effect: { heal: 120 } },
  { id: 'mp_potion', name: '마나 물약', kind: 'alchemy', cost: { herb: 1, crystal: 2 }, effect: { mana: 80 } },
  { id: 'elixir_power', name: '힘의 영약', kind: 'alchemy', cost: { ember: 2, abyss_essence: 1 }, effect: { atkPct: 0.15, durationSec: 120 } },
  { id: 'elixir_guard', name: '수호 영약', kind: 'alchemy', cost: { bone_dust: 2, salt_shard: 2 }, effect: { defPct: 0.15, durationSec: 120 } },
  // 조합: 완성된 체력+마나 물약을 합쳐 한 번에 회복하는 영약으로 만든다.
  { id: 'elixir_vitality', name: '활력 영약', kind: 'alchemy', cost: { hp_potion: 1, mp_potion: 1, crystal: 1 }, effect: { heal: 160, mana: 110 } },
  { id: 'sharpening_stone', name: '숫돌', kind: 'smith', cost: { iron_scrap: 3, salt_shard: 1 }, effect: { atk: 2 } },
  { id: 'armor_patch', name: '갑옷 보강재', kind: 'smith', cost: { iron_scrap: 4, bone_dust: 1 }, effect: { def: 2 } },
].map(r => Object.freeze({ ...r, cost: Object.freeze(r.cost), effect: Object.freeze(r.effect) })));

const BY_ID = new Map(RECIPES.map(r => [r.id, r]));
export const getRecipe = id => BY_ID.get(id) || null;

const have = (inventory, key) => Math.max(0, Math.floor(num(inventory && inventory[key])));

export function missingMaterials(inventory, cost) {
  const miss = {};
  for (const [k, v] of Object.entries(cost || {})) {
    const lack = Math.max(0, Math.floor(num(v))) - have(inventory, k);
    if (lack > 0) miss[k] = lack;
  }
  return miss;
}

export function canCraft(inventory, recipeId) {
  const recipe = getRecipe(recipeId);
  if (!recipe) return { ok: false, reason: 'unknown_recipe' };
  const missing = missingMaterials(inventory, recipe.cost);
  return Object.keys(missing).length
    ? { ok: false, reason: 'not_enough_materials', missing }
    : { ok: true, recipe };
}

// 제작: 부족하면 입력 그대로 반환(무변경). 성공하면 재료 차감한 새 inventory.
export function craft(inventory, recipeId) {
  const chk = canCraft(inventory, recipeId);
  if (!chk.ok) return { ok: false, reason: chk.reason, missing: chk.missing || null, inventory, itemId: null };
  const next = { ...(inventory || {}) };
  for (const [k, v] of Object.entries(chk.recipe.cost)) next[k] = have(next, k) - v;
  return { ok: true, inventory: next, itemId: chk.recipe.id, effect: chk.recipe.effect };
}

// 물약/영약 사용 효과 적용(순수): heal/mana는 최대치로 캡, 입력 state 불변.
export function applyEffect(state, recipeId) {
  const recipe = getRecipe(recipeId);
  if (!state || !recipe) return { ok: false, reason: !state ? 'no_state' : 'unknown_recipe', state };
  const e = recipe.effect;
  const next = { ...state };
  if (e.heal) next.hp = Math.min(num(state.maxHp, num(state.hp)), num(state.hp) + e.heal);
  if (e.mana) next.mp = Math.min(num(state.maxMp, num(state.mp)), num(state.mp) + e.mana);
  return { ok: true, state: next, effect: e };
}

// 전리품 분해: 등급별 재료 산출. 알 수 없는 등급은 무변경.
const DISMANTLE = Object.freeze({
  common: { iron_scrap: 1 },
  magic: { iron_scrap: 2, crystal: 1 },
  rare: { iron_scrap: 3, crystal: 2, salt_shard: 1 },
  legendary: { ember: 2, abyss_essence: 1, salt_shard: 2 },
  set: { ember: 1, abyss_essence: 1, crystal: 2 },
});
export const DISMANTLE_YIELDS = DISMANTLE;
export function dismantle(inventory, item) {
  const gained = item && DISMANTLE[item.grade];
  if (!gained) return { ok: false, reason: 'unknown_grade', inventory, gained: null };
  const next = { ...(inventory || {}) };
  for (const [k, v] of Object.entries(gained)) next[k] = have(next, k) + v;
  return { ok: true, inventory: next, gained: { ...gained } };
}

// 장비 강화: 비용/성공률 곡선. 부족·최대 레벨이면 무변경 + RNG 미소비.
// 시도 실패 시 재료·은화는 소모되되 레벨 유지(파괴·하락 없음).
export const MAX_ENHANCE = 10;
const clampLevel = level => clamp(Math.floor(num(level)), 0, MAX_ENHANCE);
export function enhanceCost(level) {
  const lv = clampLevel(level);
  return { iron_scrap: 2 + lv, salt_shard: Math.floor(lv / 2), silver: 40 * (lv + 1) };
}
export function enhanceSuccessRate(level) {
  return Math.max(0.35, 0.95 - clampLevel(level) * 0.06);
}
export function enhance(inventory, silver, level, rng) {
  const lv = clampLevel(level);
  if (lv >= MAX_ENHANCE) return { ok: false, reason: 'max_level', inventory, silver, level: lv };
  const cost = enhanceCost(lv);
  const missing = missingMaterials(inventory, cost);
  delete missing.silver;
  if (Object.keys(missing).length || num(silver) < cost.silver) {
    return { ok: false, reason: 'not_enough_materials', missing, inventory, silver, level: lv };
  }
  const next = { ...(inventory || {}) };
  for (const k of ['iron_scrap', 'salt_shard']) {
    if (cost[k] > 0) next[k] = have(next, k) - cost[k];
  }
  const success = drawRng(rng) < enhanceSuccessRate(lv);
  return { ok: true, success, inventory: next, silver: num(silver) - cost.silver, level: success ? lv + 1 : lv, cost };
}

// 재련: 옵션 리롤 비용 지불만 담당(옵션 생성은 items_legendary 몫). 부족하면 무변경.
export function reforgeCost(rerollCount) {
  const n = Math.max(0, Math.floor(num(rerollCount)));
  return { crystal: 2 + n, silver: 80 * (n + 1) };
}
export function payReforge(inventory, silver, rerollCount) {
  const cost = reforgeCost(rerollCount);
  const missing = missingMaterials(inventory, cost);
  delete missing.silver;
  if (Object.keys(missing).length || num(silver) < cost.silver) {
    return { ok: false, reason: 'not_enough_materials', missing, inventory, silver };
  }
  const next = { ...(inventory || {}) };
  next.crystal = have(next, 'crystal') - cost.crystal;
  return { ok: true, inventory: next, silver: num(silver) - cost.silver, cost };
}
