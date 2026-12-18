// 연금술·대장간 순수 모듈 테스트 — node qa/rpg_alchemy_craft_test.js (ESM)
// 닷 반례 핵심: 재료 부족 시 제작/강화/재련 무변경(입력 불변 + RNG 미소비).
import {
  RECIPES, getRecipe, missingMaterials, canCraft, craft, applyEffect,
  dismantle, MAX_ENHANCE, enhanceCost, enhanceSuccessRate, enhance,
  reforgeCost, payReforge, drawRng,
} from '../src/rpg/alchemy_craft.js';

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; } else { fail++; console.log('FAIL:', name); }
}
const deepFreeze = o => { Object.values(o).forEach(v => { if (v && typeof v === 'object') deepFreeze(v); }); return Object.freeze(o); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 레시피 구성: 체력/마나/영약/조합/대장간
check('hp/mp/elixir/smith recipes exist',
  ['hp_potion', 'mp_potion', 'elixir_power', 'elixir_guard', 'elixir_vitality', 'sharpening_stone', 'armor_patch']
    .every(id => getRecipe(id)));
check('unknown recipe null', getRecipe('nope') === null);
check('recipes frozen', Object.isFrozen(RECIPES) && RECIPES.every(r => Object.isFrozen(r.cost)));

// 닷 반례 1: 재료 부족 제작 — 같은 참조 반환, 입력 불변(frozen에서도 동작)
{
  const inv = deepFreeze({ herb: 1, crystal: 5 });
  const r = craft(inv, 'hp_potion'); // herb 2 필요
  check('insufficient craft not ok', !r.ok && r.reason === 'not_enough_materials');
  check('insufficient craft returns same inventory ref', r.inventory === inv);
  check('insufficient craft missing herb:1', eq(r.missing, { herb: 1 }));
  check('input unchanged', eq(inv, { herb: 1, crystal: 5 }));
  check('unknown recipe no change', craft(inv, 'nope').inventory === inv);
  check('canCraft reports missing', eq(canCraft(inv, 'hp_potion').missing, { herb: 1 }));
  check('missingMaterials empty when enough', eq(missingMaterials({ herb: 9 }, { herb: 2 }), {}));
}

// 제작 성공: 정확한 차감, 입력 불변, 새 객체
{
  const inv = deepFreeze({ herb: 5, crystal: 3, ember: 1 });
  const r = craft(inv, 'hp_potion');
  check('craft ok', r.ok && r.itemId === 'hp_potion' && r.effect.heal === 120);
  check('craft deducts exact cost', eq(r.inventory, { herb: 3, crystal: 2, ember: 1 }));
  check('craft new object, input intact', r.inventory !== inv && eq(inv, { herb: 5, crystal: 3, ember: 1 }));
  // 영약 조합: 완성 물약 2종 + 수정 소비
  const combo = craft(deepFreeze({ hp_potion: 1, mp_potion: 1, crystal: 1 }), 'elixir_vitality');
  check('elixir combo consumes potions', combo.ok && eq(combo.inventory, { hp_potion: 0, mp_potion: 0, crystal: 0 }));
  check('elixir combo insufficient no change',
    craft(deepFreeze({ hp_potion: 1, crystal: 9 }), 'elixir_vitality').ok === false);
}

// 물약 사용: 캡 + 입력 불변
{
  const st = deepFreeze({ hp: 100, maxHp: 150, mp: 10, maxMp: 90 });
  check('heal capped at maxHp', applyEffect(st, 'hp_potion').state.hp === 150);
  check('mana applied', applyEffect(st, 'mp_potion').state.mp === 90);
  check('applyEffect input intact', eq(st, { hp: 100, maxHp: 150, mp: 10, maxMp: 90 }));
  check('applyEffect unknown no change', applyEffect(st, 'nope').state === st);
}

// 분해: 등급별 산출, 알 수 없는 등급 무변경
{
  const inv = deepFreeze({ iron_scrap: 1 });
  const r = dismantle(inv, { grade: 'rare' });
  check('dismantle rare yields', r.ok && eq(r.inventory, { iron_scrap: 4, crystal: 2, salt_shard: 1 }));
  check('dismantle input intact', eq(inv, { iron_scrap: 1 }));
  check('dismantle legendary essence', dismantle({}, { grade: 'legendary' }).inventory.abyss_essence === 1);
  const bad = dismantle(inv, { grade: 'mythic' });
  check('dismantle unknown grade same ref', !bad.ok && bad.inventory === inv);
  check('dismantle null item same ref', dismantle(inv, null).inventory === inv);
}

// 강화 곡선
check('enhance cost grows', enhanceCost(0).silver === 40 && enhanceCost(9).silver === 400
  && enhanceCost(9).iron_scrap > enhanceCost(0).iron_scrap);
check('success rate falls, floor 0.35', enhanceSuccessRate(0) === 0.95
  && enhanceSuccessRate(10) === 0.35 && enhanceSuccessRate(5) < enhanceSuccessRate(0));

// 닷 반례 2: 강화 재료/은화 부족 — 무변경 + RNG 미소비
{
  let calls = 0;
  const rng = () => { calls++; return 0; };
  const inv = deepFreeze({ iron_scrap: 1 });
  const r = enhance(inv, 10000, 0, rng);
  check('enhance insufficient materials', !r.ok && r.inventory === inv && r.silver === 10000 && r.level === 0);
  check('enhance insufficient does not consume RNG', calls === 0);
  const poor = enhance(deepFreeze({ iron_scrap: 99, salt_shard: 99 }), 10, 0, rng);
  check('enhance insufficient silver no change', !poor.ok && poor.silver === 10 && calls === 0);
  const maxed = enhance(deepFreeze({ iron_scrap: 99, salt_shard: 99 }), 99999, MAX_ENHANCE, rng);
  check('enhance max level no change, no RNG', !maxed.ok && maxed.reason === 'max_level' && calls === 0);
}

// 강화 성공/실패 + RNG 양쪽 호환(함수 vs {next()})
{
  const inv = deepFreeze({ iron_scrap: 10, salt_shard: 5 });
  const winFn = enhance(inv, 1000, 0, () => 0.1);
  const winObj = enhance(inv, 1000, 0, { next: () => 0.1 });
  check('enhance success fn rng', winFn.ok && winFn.success && winFn.level === 1);
  check('enhance success {next()} rng identical', eq(winObj, winFn));
  check('enhance deducts cost', winFn.inventory.iron_scrap === 8 && winFn.silver === 960);
  check('enhance input intact', eq(inv, { iron_scrap: 10, salt_shard: 5 }));
  const lose = enhance(inv, 1000, 0, { next: () => 0.99 });
  check('enhance fail keeps level, consumes cost',
    lose.ok && !lose.success && lose.level === 0 && lose.inventory.iron_scrap === 8 && lose.silver === 960);
  check('drawRng both forms', drawRng(() => 0.5) === 0.5 && drawRng({ next: () => 0.5 }) === 0.5);
  check('drawRng clamps/invalid', drawRng(() => 2) < 1 && drawRng(null) === 0);
}

// 재련 비용: 부족 무변경, 성공 차감, 비용 증가
{
  check('reforge cost grows', reforgeCost(0).crystal === 2 && reforgeCost(3).crystal === 5
    && reforgeCost(3).silver > reforgeCost(0).silver);
  const inv = deepFreeze({ crystal: 1 });
  const r = payReforge(inv, 10000, 0);
  check('reforge insufficient same ref', !r.ok && r.inventory === inv && r.silver === 10000);
  check('reforge insufficient silver', !payReforge({ crystal: 99 }, 10, 0).ok);
  const ok = payReforge(deepFreeze({ crystal: 5 }), 1000, 1);
  check('reforge pays exact', ok.ok && ok.inventory.crystal === 2 && ok.silver === 1000 - 160);
}

console.log(`rpg_alchemy_craft_test: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
