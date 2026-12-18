// fishing_camp_mini.js 단위 테스트 (MUSE, 블록 28) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_fishing_camp_mini_test.js
import {
  INGREDIENTS, RECIPES, getIngredient, listIngredients, getRecipe, listRecipes,
  createCampState, canCook, cook, addIngredient, gatherIngredient,
  buffTotals, tickBuffs, validateFishingCampData,
} from '../src/rpg/fishing_camp_mini.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const deepEq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 데이터 무결성
check('data valid', validateFishingCampData().length === 0);
check('ingredients 3종 어획/약초/고기',
  deepEq(INGREDIENTS.map((i) => i.id), ['fish', 'herb', 'meat'])
  && INGREDIENTS.map((i) => i.name).join(',') === '어획물,약초,고기');
check('recipes >= 3', RECIPES.length >= 3);
check('buff stats crit/maxHp/drop 존재',
  ['crit', 'maxHp', 'drop'].every((s) => RECIPES.some((r) => r.buff.stat === s)));
check('getIngredient unknown null', getIngredient('gold') === null);
check('getRecipe unknown null', getRecipe('nope') === null);
check('list copies', listIngredients().length === 3 && listRecipes().length === RECIPES.length
  && listRecipes() !== RECIPES);

// 초기 state 정리 (미지/음수/NaN -> 0, 미지 버프 제거, 중첩 캡)
const init = createCampState({
  ingredients: { fish: 3, herb: -2, meat: NaN, gold: 99 },
  buffs: [
    { recipeId: 'grilled_abyss_fish', stacks: 99, remainingTurns: 2 },
    { recipeId: 'nope', stacks: 1, remainingTurns: 2 },
    { recipeId: 'herb_meat_stew', stacks: -1, remainingTurns: 2 },
  ],
});
check('create sanitizes ingredients', init.ingredients.fish === 3
  && init.ingredients.herb === 0 && init.ingredients.meat === 0
  && !('gold' in init.ingredients));
check('create caps stacks & drops unknown', init.buffs.length === 1
  && init.buffs[0].stacks === getRecipe('grilled_abyss_fish').maxStacks);
check('create empty', deepEq(createCampState(),
  { ingredients: { fish: 0, herb: 0, meat: 0 }, buffs: [] }));

// 조리 성공: 재료 차감 + 버프 부여 원자 처리, 입력 무변경
const s0 = createCampState({ ingredients: { fish: 5, herb: 3, meat: 0 } });
const s0Snapshot = JSON.stringify(s0);
const c1 = cook(s0, 'grilled_abyss_fish');
check('cook ok', c1.ok === true && c1.buff.stacks === 1 && c1.buff.stat === 'crit');
check('cook consumes cost', c1.state.ingredients.fish === 3 && c1.state.ingredients.herb === 2);
check('cook input unchanged', JSON.stringify(s0) === s0Snapshot);
check('cook buff active', c1.state.buffs.length === 1
  && c1.state.buffs[0].remainingTurns === getRecipe('grilled_abyss_fish').durationTurns);
check('buffTotals crit', buffTotals(c1.state).crit === 5);

// 중첩: 같은 요리 반복 조리 시 stacks 증가 + 지속턴 갱신(감소 없음)
let s = c1.state;
s = tickBuffs(s, 2).state; // remaining 3 -> 1
check('tick decrements', s.buffs[0].remainingTurns === 1);
const c2 = cook(s, 'grilled_abyss_fish');
check('cook stacks up', c2.ok && c2.buff.stacks === 2 && c2.state.buffs.length === 1);
check('cook refreshes duration', c2.buff.remainingTurns
  === getRecipe('grilled_abyss_fish').durationTurns);
check('buffTotals stacked', buffTotals(c2.state).crit === 10);

// 최대 중첩: 상한 도달 후 조리는 무변경 거부(재료 미차감)
let full = createCampState({ ingredients: { fish: 99, herb: 99, meat: 99 } });
const maxStacks = getRecipe('grilled_abyss_fish').maxStacks;
for (let i = 0; i < maxStacks; i += 1) full = cook(full, 'grilled_abyss_fish').state;
check('reached max stacks', full.buffs[0].stacks === maxStacks);
const over = cook(full, 'grilled_abyss_fish');
check('max stacks rejected', over.ok === false && over.reason === 'max_stacks');
check('max stacks no change (same ref)', over.state === full);
check('canCook max_stacks', canCook(full, 'grilled_abyss_fish').reason === 'max_stacks');
// 중복 항목으로 쪼개진 중첩도 합산해 상한 판정
const split = {
  ingredients: { fish: 99, herb: 99, meat: 99 },
  buffs: [
    { recipeId: 'grilled_abyss_fish', stacks: 2, remainingTurns: 2 },
    { recipeId: 'grilled_abyss_fish', stacks: 1, remainingTurns: 2 },
  ],
};
check('split stacks count toward max', cook(split, 'grilled_abyss_fish').reason === 'max_stacks');
check('split stacks totals capped', buffTotals(split).crit === 15);

// 재료 부족: 무변경(같은 참조) + missing 부족분 정확
const poor = createCampState({ ingredients: { fish: 1, herb: 0, meat: 5 } });
const poorSnapshot = JSON.stringify(poor);
const failCook = cook(poor, 'grilled_abyss_fish');
check('insufficient rejected', failCook.ok === false
  && failCook.reason === 'insufficient_ingredients');
check('insufficient missing exact', deepEq(failCook.missing, { fish: 1, herb: 1 }));
check('insufficient no change (same ref + deep)', failCook.state === poor
  && JSON.stringify(poor) === poorSnapshot);
check('canCook insufficient', canCook(poor, 'grilled_abyss_fish').ok === false);
check('canCook ok', canCook(s0, 'grilled_abyss_fish').ok === true);

// 미지 요리/재료 반례: 무변경
check('unknown recipe rejected', cook(s0, 'dragon_soup').reason === 'unknown_recipe'
  && cook(s0, 'dragon_soup').state === s0);
check('unknown recipe canCook', canCook(s0, undefined).reason === 'unknown_recipe');
check('unknown ingredient rejected', addIngredient(s0, 'gold', 3).reason === 'unknown_ingredient'
  && addIngredient(s0, 'gold', 3).state === s0);

// 음수/0/NaN/소수 수량 반례: 무변경
for (const q of [-1, 0, NaN, 1.5, '2', undefined]) {
  const r = addIngredient(s0, 'fish', q);
  check(`invalid quantity ${String(q)}`, r.ok === false
    && r.reason === 'invalid_quantity' && r.state === s0);
}
const added = addIngredient(s0, 'meat', 2);
check('addIngredient ok', added.ok && added.state.ingredients.meat === 2
  && s0.ingredients.meat === 0);

// 오염된 state 반례: 음수 재료/미지 재료 키/깨진 버프는 무변경 거부
const negState = { ingredients: { fish: -5, herb: 99, meat: 99 }, buffs: [] };
check('negative ingredient state rejected', cook(negState, 'grilled_abyss_fish').reason === 'invalid_state'
  && cook(negState, 'grilled_abyss_fish').state === negState);
const unknownKeyState = { ingredients: { fish: 99, herb: 99, gold: 1 }, buffs: [] };
check('unknown ingredient key rejected', cook(unknownKeyState, 'grilled_abyss_fish').reason === 'invalid_state');
const badBuffState = {
  ingredients: { fish: 99, herb: 99, meat: 99 },
  buffs: [{ recipeId: 'nope', stacks: 1, remainingTurns: 1 }],
};
check('unknown buff state rejected', cook(badBuffState, 'grilled_abyss_fish').reason === 'invalid_state');
check('null state rejected', cook(null, 'grilled_abyss_fish').ok === false
  && addIngredient(null, 'fish', 1).ok === false
  && tickBuffs(null).ok === false);

// 소수 재료 잔량은 내림하지 않고 보존 (지갑 소수 보존 원칙)
const frac = { ingredients: { fish: 2.5, herb: 1, meat: 0 }, buffs: [] };
const fracCook = cook(frac, 'grilled_abyss_fish');
check('fractional remainder preserved', fracCook.ok
  && fracCook.state.ingredients.fish === 0.5);

// 버프 합산 방어: 위조 중첩 캡, 만료/미지/음수 버프 무시
const forged = {
  ingredients: { fish: 0, herb: 0, meat: 0 },
  buffs: [
    { recipeId: 'campfire_meat_feast', stacks: 999, remainingTurns: 3 },
    { recipeId: 'herb_meat_stew', stacks: 2, remainingTurns: 0 },
    { recipeId: 'nope', stacks: 5, remainingTurns: 3 },
    { recipeId: 'grilled_abyss_fish', stacks: -3, remainingTurns: 3 },
  ],
};
const forgedTotals = buffTotals(forged);
check('forged stacks capped in totals', forgedTotals.drop
  === 10 * getRecipe('campfire_meat_feast').maxStacks);
check('expired/unknown/negative buffs ignored',
  forgedTotals.maxHp === 0 && forgedTotals.crit === 0 && forgedTotals.atk === 0);
check('buffTotals empty/garbage', deepEq(buffTotals(createCampState()),
  { crit: 0, maxHp: 0, drop: 0, atk: 0 })
  && deepEq(buffTotals(null), { crit: 0, maxHp: 0, drop: 0, atk: 0 }));

// 서로 다른 요리 버프 동시 활성 + 합산
let multi = createCampState({ ingredients: { fish: 9, herb: 9, meat: 9 } });
multi = cook(multi, 'grilled_abyss_fish').state;
multi = cook(multi, 'herb_meat_stew').state;
multi = cook(multi, 'campfire_meat_feast').state;
const multiTotals = buffTotals(multi);
check('multi buffs coexist', multi.buffs.length === 3
  && multiTotals.crit === 5 && multiTotals.maxHp === 30 && multiTotals.drop === 10);

// 턴 경과/만료
const ticked = tickBuffs(multi, 3);
check('tick expires duration-3 buffs', ticked.ok
  && ticked.expired.includes('grilled_abyss_fish')
  && ticked.expired.includes('campfire_meat_feast')
  && ticked.state.buffs.length === 1
  && ticked.state.buffs[0].recipeId === 'herb_meat_stew'
  && ticked.state.buffs[0].remainingTurns === 1);
check('tick input unchanged', multi.buffs.length === 3);
check('tick 0 no-op copy', tickBuffs(multi, 0).ok
  && deepEq(tickBuffs(multi, 0).state, multi)
  && tickBuffs(multi, 0).state !== multi);
for (const t of [-1, NaN, 1.5, '1']) {
  const r = tickBuffs(multi, t);
  check(`invalid turns ${String(t)}`, r.ok === false && r.state === multi);
}
check('tick past expiry clears all', tickBuffs(multi, 99).state.buffs.length === 0);

// 채집 미니게임 + RNG 양쪽 형식 (함수형 / {next()}), 경계값
const camp = createCampState();
check('gather fishing low roll =1', gatherIngredient(camp, 'fishing', () => 0).quantity === 1);
check('gather boundary 0.6 =2', gatherIngredient(camp, 'fishing', () => 0.6).quantity === 2);
check('gather boundary 0.9 =3', gatherIngredient(camp, 'forage', () => 0.9).quantity === 3);
check('gather sources map ingredients',
  gatherIngredient(camp, 'fishing', () => 0).ingredientId === 'fish'
  && gatherIngredient(camp, 'forage', () => 0).ingredientId === 'herb'
  && gatherIngredient(camp, 'hunt', () => 0).ingredientId === 'meat');
const gathered = gatherIngredient(camp, 'hunt', { next: () => 0.95 });
check('gather engine rng {next()}', gathered.ok && gathered.quantity === 3
  && gathered.state.ingredients.meat === 3 && camp.ingredients.meat === 0);
check('gather rng forms agree', [0, 0.59, 0.6, 0.89, 0.9, 0.99].every((v) =>
  gatherIngredient(camp, 'fishing', () => v).quantity
  === gatherIngredient(camp, 'fishing', { next: () => v }).quantity));
// 성공 시 정확히 1회 추첨, 미지 source/무효 state에서는 미추첨
let draws = 0;
gatherIngredient(camp, 'fishing', () => { draws += 1; return 0.5; });
check('gather draws exactly once', draws === 1);
let draws2 = 0;
const badSource = gatherIngredient(camp, 'mining', () => { draws2 += 1; return 0.5; });
check('unknown source rejected no draw', badSource.ok === false
  && badSource.reason === 'unknown_source' && badSource.state === camp && draws2 === 0);
let draws3 = 0;
const badStateGather = gatherIngredient(negState, 'fishing', () => { draws3 += 1; return 0.5; });
check('invalid state gather no draw', badStateGather.ok === false && draws3 === 0);
// 등록되지 않은 상속 키 source 반례: toString 등이 성공 처리되어
// 재료 상태에 잘못된 키/NaN이 생기면 안 된다(무변경·미추첨·키 집합 불변).
const campSnapshot = JSON.stringify(camp);
for (const src of ['toString', 'constructor', 'hasOwnProperty', '__proto__', 'valueOf']) {
  let protoDraws = 0;
  const r = gatherIngredient(camp, src, () => { protoDraws += 1; return 0.5; });
  check(`unregistered source ${src} rejected`, r.ok === false
    && r.reason === 'unknown_source' && r.state === camp && protoDraws === 0
    && deepEq(Object.keys(camp.ingredients), ['fish', 'herb', 'meat'])
    && Object.values(camp.ingredients).every((n) => Number.isFinite(n))
    && JSON.stringify(camp) === campSnapshot);
}
// 무효 rng: 기본 수량을 지급하지 않고 원본 state를 그대로 유지한다.
const invalidRngs = [
  {}, null, undefined, 42, 'rng', { next: 42 },
  () => NaN, () => Infinity, () => -Infinity, () => '0.5', () => undefined,
  { next: () => NaN }, { next: () => { throw new Error('boom'); } },
  () => { throw new Error('boom'); },
];
invalidRngs.forEach((badRng, i) => {
  const r = gatherIngredient(camp, 'fishing', badRng);
  check(`invalid rng #${i} no grant, original kept`, r.ok === false
    && r.reason === 'invalid_rng' && r.state === camp
    && JSON.stringify(camp) === campSnapshot);
});
// 유한한 범위 밖 rng 값만 클램프한다.
check('rng out of range clamped', gatherIngredient(camp, 'fishing', () => 5).quantity === 3
  && gatherIngredient(camp, 'fishing', () => -1).quantity === 1);

// 채집 -> 조리 연계 (재료 흐름)
let flow = createCampState();
flow = gatherIngredient(flow, 'fishing', () => 0.95).state; // fish 3
flow = gatherIngredient(flow, 'forage', () => 0).state; // herb 1
const flowCook = cook(flow, 'grilled_abyss_fish');
check('gather then cook flow', flowCook.ok
  && flowCook.state.ingredients.fish === 1
  && flowCook.state.ingredients.herb === 0
  && buffTotals(flowCook.state).crit === 5);

console.log(`rpg_fishing_camp_mini_test: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
