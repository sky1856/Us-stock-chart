// crafted_recipes.js 단위 테스트 (MUSE, L 모듈) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_crafted_recipes_test.js
import {
  CRAFTED_FAMILIES, CRAFTED_RECIPES, CRAFTED_AFFIXES, STAT_CAPS,
  MIN_RANDOM_AFFIXES, MAX_RANDOM_AFFIXES,
  getRecipe, listRecipes, getAffix, drawRng, computeRequiredLevel,
  normalizeCraftedItem, normalizeCraftedState, createCraftedState,
  serializeCraftedState, deserializeCraftedState,
  consumedInstanceIds, isInstanceConsumed, findItemInstance,
  planInstanceConsumption, validateCraftMaterials, canCraft,
  rollCraftedAffixes, summarizeCraftedStats, craftItem,
  disposeCraftedItem, isCraftedItemDisposed,
} from '../src/rpg/crafted_recipes.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const clone = (v) => JSON.parse(JSON.stringify(v));
const seqRng = (values) => { let i = 0; return () => values[i++]; };
const SILVER = 287.2089609;

// 레시피 재료 개체 세트 생성 (개체 ID 단위)
function materialSet(recipe, prefix, overrides = {}) {
  const items = [
    { instanceId: `${prefix}-equip`, kind: 'equipment', slot: recipe.slot, grade: 'magic', itemLevel: 40 },
    { instanceId: `${prefix}-rune`, kind: 'rune', runeId: recipe.runeId },
    { instanceId: `${prefix}-gem`, kind: 'gem', gemId: recipe.gemId },
    { instanceId: `${prefix}-jewel`, kind: 'jewel', jewelId: 'jewel_rare' },
  ].map((it, i) => ({ ...it, ...(overrides[['equipment', 'rune', 'gem', 'jewel'][i]] ?? {}) }));
  const materials = {
    equipmentInstanceId: items[0].instanceId,
    runeInstanceId: items[1].instanceId,
    gemInstanceId: items[2].instanceId,
    jewelInstanceId: items[3].instanceId,
  };
  return { items, materials };
}
function stateWith(recipe, prefix = 'm', overrides, extraItems = []) {
  const { items, materials } = materialSet(recipe, prefix, overrides);
  const state = createCraftedState({ silver: SILVER, items: [...items, ...extraItems] });
  return { state, materials, items };
}

// 데이터 무결성: 4계열 × 4부위 = 16종 (12종 이상)
check('recipes >= 12', CRAFTED_RECIPES.length >= 12 && CRAFTED_RECIPES.length === 16);
check('recipe ids unique', new Set(CRAFTED_RECIPES.map((r) => r.id)).size === 16);
check('families 4', CRAFTED_FAMILIES.length === 4
  && eq(CRAFTED_FAMILIES.map((f) => f.id), ['blood', 'caster', 'hit_power', 'safety']));
for (const fam of CRAFTED_FAMILIES) {
  check(`family ${fam.id} 4 recipes`, listRecipes(fam.id).length === 4);
}
check('listRecipes all/unknown', listRecipes().length === 16 && listRecipes('nope') === null);
check('getRecipe', getRecipe('blood_gloves').family === 'blood'
  && getRecipe('nope') === null && getRecipe(42) === null);
for (const r of CRAFTED_RECIPES) {
  check(`recipe ${r.id} materials spec`, r.equipmentGrade === 'magic'
    && /^rune_[a-z]+$/.test(r.runeId) && /^gem_perfect_[a-z]+$/.test(r.gemId)
    && r.jewelRequired === true
    && r.minRandomAffixes === 1 && r.maxRandomAffixes === 4);
  check(`recipe ${r.id} fixed prefix+suffix`,
    r.fixedAffixes.some((a) => a.kind === 'prefix')
    && r.fixedAffixes.some((a) => a.kind === 'suffix')
    && r.fixedAffixes.every((a) => a.min <= a.max && a.max <= a.cap
      && STAT_CAPS[a.stat] !== undefined));
  check(`recipe ${r.id} pool valid`, r.randomAffixPool.length >= 4
    && new Set(r.randomAffixPool).size === r.randomAffixPool.length
    && r.randomAffixPool.every((id) => getAffix(id) !== null));
}
check('affix catalog ranges/caps', CRAFTED_AFFIXES.every(
  (a) => a.min <= a.max && a.max <= a.cap && a.levelReq >= 1 && STAT_CAPS[a.stat] !== undefined,
));
check('affix count bounds constants', MIN_RANDOM_AFFIXES === 1 && MAX_RANDOM_AFFIXES === 4);

// 생성·소수 은화 보존
{
  const recipe = getRecipe('blood_gloves');
  const { state } = stateWith(recipe);
  check('create ok silver exact', state !== null && Object.is(state.silver, SILVER));
  check('create default', createCraftedState().silver === 0
    && eq(createCraftedState().items, []));
  check('create invalid silver', createCraftedState({ silver: NaN }) === null
    && createCraftedState({ silver: -1 }) === null
    && createCraftedState({ silver: Infinity }) === null
    && createCraftedState({ silver: '10' }) === null);
  const dup = materialSet(recipe, 'd');
  check('create duplicate instanceId null', createCraftedState({
    items: [dup.items[0], dup.items[0]],
  }) === null);
  check('create polluted null',
    createCraftedState(JSON.parse('{"items":[{"instanceId":"x","kind":"rune","runeId":"rune_nef","__proto__":1}]}')) === null);
  check('create unknown kind/bad rune/bad gem null',
    createCraftedState({ items: [{ instanceId: 'a', kind: 'scroll' }] }) === null
    && createCraftedState({ items: [{ instanceId: 'a', kind: 'rune', runeId: 'nef' }] }) === null
    && createCraftedState({ items: [{ instanceId: 'a', kind: 'gem', gemId: 'ruby' }] }) === null
    && createCraftedState({ items: [{ instanceId: 'a', kind: 'equipment', slot: 'gloves', grade: 'magic', itemLevel: NaN }] }) === null
    && createCraftedState({ items: [{ instanceId: 'a', kind: 'equipment', slot: 'gloves', grade: 'magic', itemLevel: -3 }] }) === null);
}

// RNG 양쪽 호환 + 비정상 거부
check('drawRng function', drawRng(() => 0.5) === 0.5);
check('drawRng engine object', drawRng({ next: () => 0.5 }) === 0.5);
check('drawRng abnormal null', drawRng(() => NaN) === null && drawRng(() => 1) === null
  && drawRng(() => -0.1) === null && drawRng(() => Infinity) === null
  && drawRng(() => '0.5') === null && drawRng(undefined) === null
  && drawRng({}) === null && drawRng(() => { throw new Error('x'); }) === null);

// 레벨 요구치 계산
check('required level base', computeRequiredLevel('blood_gloves', 10, []) === 20);
check('required level input driven', computeRequiredLevel('blood_gloves', 40, []) === 30);
check('required level affix driven',
  computeRequiredLevel('blood_gloves', 10, ['affix_all_resist']) === 25);
check('required level fixed affix',
  computeRequiredLevel('blood_helm', 10, [{ affixId: 'fixed_blood_life' }]) === 26);
check('required level monotonic',
  computeRequiredLevel('blood_gloves', 80, []) > computeRequiredLevel('blood_gloves', 40, []));
check('required level invalid null',
  computeRequiredLevel('blood_gloves', NaN, []) === null
  && computeRequiredLevel('blood_gloves', -5, []) === null
  && computeRequiredLevel('blood_gloves', 0, []) === null
  && computeRequiredLevel('blood_gloves', 100, []) === null
  && computeRequiredLevel('blood_gloves', 40.5, []) === null
  && computeRequiredLevel('nope', 40, []) === null
  && computeRequiredLevel('blood_gloves', 40, ['affix_nope']) === null
  && computeRequiredLevel('blood_gloves', 40, 'x') === null);

// 접사 굴림: 줄 수 경계 0/5 거부, 1/4 허용, 결정론
{
  const one = rollCraftedAffixes('blood_gloves', seqRng([0, 0, 0, 0, 0]), { affixCount: 1 });
  check('roll affixCount 1 ok', one.ok && one.randomAffixes.length === 1
    && one.fixedAffixes.length === 3);
  const four = rollCraftedAffixes('caster_helm',
    seqRng([0.999, 0.999, 0.999, 0, 0.5, 0.2, 0.5, 0.8, 0.5, 0.1, 0.5]),
    { affixCount: 4 });
  check('roll affixCount 4 ok no dup', four.ok && four.randomAffixes.length === 4
    && new Set(four.randomAffixes.map((a) => a.affixId)).size === 4);
  for (const bad of [0, 5, -1, NaN, 1.5, Infinity, '2', null]) {
    const r = rollCraftedAffixes('blood_gloves', () => 0, { affixCount: bad });
    check(`roll affixCount ${String(bad)} rejected`, !r.ok && r.reason === 'invalid_affix_count');
  }
  const autoMin = rollCraftedAffixes('blood_gloves', seqRng([0, 0, 0, 0, 0, 0]));
  check('roll auto count min 1', autoMin.ok && autoMin.randomAffixes.length === 1);
  const autoMax = rollCraftedAffixes('blood_gloves',
    seqRng([0.999, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
  check('roll auto count max 4', autoMax.ok && autoMax.randomAffixes.length === 4);
  const seq = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7];
  const a = rollCraftedAffixes('safety_belt', seqRng(seq), { affixCount: 2 });
  let i = 0;
  const b = rollCraftedAffixes('safety_belt', { next: () => seq[i++] }, { affixCount: 2 });
  check('roll deterministic fn vs {next}', a.ok && eq(a, b));
  check('roll values in range/cap', [...a.fixedAffixes, ...a.randomAffixes].every((e) => {
    const def = getAffix(e.affixId)
      ?? getRecipe('safety_belt').fixedAffixes.find((f) => f.affixId === e.affixId);
    return e.value >= def.min && e.value <= def.max && e.value <= def.cap;
  }));
  check('roll fixed matches recipe',
    eq(a.fixedAffixes.map((e) => e.affixId),
      getRecipe('safety_belt').fixedAffixes.map((f) => f.affixId)));
  check('roll abnormal rng rejected',
    rollCraftedAffixes('blood_gloves', () => NaN, { affixCount: 1 }).reason === 'invalid_rng'
    && rollCraftedAffixes('blood_gloves', seqRng([0.5, Infinity]), { affixCount: 1 }).reason === 'invalid_rng'
    && rollCraftedAffixes('blood_gloves', undefined).reason === 'invalid_rng'
    && rollCraftedAffixes('nope', () => 0).reason === 'unknown_recipe');
}

// 제작 성공: 차감+결과+원장 원자적, 은화 비트 단위 동일, 입력 무변경
{
  const recipe = getRecipe('blood_gloves');
  const { state, materials } = stateWith(recipe);
  const before = clone(state);
  check('canCraft before', canCraft(state, recipe.id, materials)
    && validateCraftMaterials(state, recipe.id, materials).ok);
  const r = craftItem(state, recipe.id, materials,
    seqRng([0.5, 0.5, 0.5, 0, 0.5, 0.5, 0.5]), { craftId: 'craft-1', affixCount: 2 });
  check('craft ok', r.ok && !r.duplicate && r.craftId === 'craft-1');
  check('craft silver bit-identical 0-cost', Object.is(r.state.silver, SILVER)
    && r.state.silver === 287.2089609);
  check('craft materials deducted', r.state.items.length === 1
    && r.state.items[0].instanceId === r.result.instanceId
    && eq(r.consumedInstanceIds, Object.values(materials)));
  check('craft result shape', r.result.grade === 'crafted'
    && r.result.family === 'blood' && r.result.slot === 'gloves'
    && r.result.fixedAffixes.length === 3 && r.result.randomAffixes.length === 2);
  check('craft required level', r.result.requiredLevel
    === computeRequiredLevel(recipe.id, 40,
      [...r.result.fixedAffixes, ...r.result.randomAffixes]));
  check('craft ledger bundled', r.state.ledger.length === 1
    && r.state.ledger[0].type === 'craft' && r.state.ledger[0].craftId === 'craft-1'
    && eq(r.state.ledger[0].consumedInstanceIds, Object.values(materials))
    && r.state.ledger[0].resultInstanceId === r.result.instanceId);
  check('craft input unchanged', eq(state, before) && Object.is(state.silver, SILVER));
  check('canCraft after false (consumed)', !canCraft(r.state, recipe.id, materials));
  check('result normalize ok', normalizeCraftedItem(r.result) !== null
    && normalizeCraftedState(r.state) !== null);

  // 같은 craftId 재전송: 멱등 무변경, RNG 미소비
  let calls = 0;
  const dup = craftItem(r.state, recipe.id, materials,
    () => { calls += 1; return 0; }, { craftId: 'craft-1', affixCount: 2 });
  check('same craftId idempotent', dup.ok && dup.duplicate
    && eq(dup.state, r.state) && dup.result.instanceId === r.result.instanceId
    && calls === 0 && Object.is(dup.state.silver, SILVER));
  // 같은 craftId 다른 레시피/재료: 거부 무변경
  const conflictRecipe = craftItem(r.state, 'blood_belt', materials, () => 0,
    { craftId: 'craft-1' });
  check('craftId conflict recipe', !conflictRecipe.ok
    && conflictRecipe.reason === 'craft_id_conflict' && eq(conflictRecipe.state, r.state));
  const other = materialSet(recipe, 'other');
  const conflictMats = craftItem(r.state, recipe.id, other.materials, () => 0,
    { craftId: 'craft-1' });
  check('craftId conflict materials', !conflictMats.ok
    && conflictMats.reason === 'craft_id_conflict' && eq(conflictMats.state, r.state));

  // JSON 저장·재로드 후에도 멱등 + 이중 소비 차단 + 은화 보존
  const json = serializeCraftedState(r.state);
  check('serialize silver literal', typeof json === 'string' && json.includes('287.2089609'));
  const loaded = deserializeCraftedState(json);
  check('reload equal silver exact', eq(loaded, r.state) && Object.is(loaded.silver, SILVER));
  const replay = craftItem(loaded, recipe.id, materials, () => 0.999,
    { craftId: 'craft-1', affixCount: 2 });
  check('reload same craftId no duplicate', replay.ok && replay.duplicate
    && replay.state.items.length === 1 && replay.state.ledger.length === 1);
  check('deserialize garbage null', deserializeCraftedState('{bad') === null
    && deserializeCraftedState('null') === null && deserializeCraftedState(42) === null);
  check('serialize invalid null', serializeCraftedState({ version: 9 }) === null);
}

// 이중 소비 차단: 같은 주얼/장비 개체 재사용 (재로드 후 포함)
{
  const recipe = getRecipe('caster_belt');
  const first = stateWith(recipe, 'a');
  const r1 = craftItem(first.state, recipe.id, first.materials,
    seqRng([0, 0, 0, 0, 0]), { craftId: 'c-a', affixCount: 1 });
  check('double-consume setup craft ok', r1.ok);
  // 새 재료 세트에 소비된 주얼만 끼워 넣기
  const second = materialSet(recipe, 'b');
  const withItems = {
    ...r1.state,
    items: [...r1.state.items, ...second.items.filter((it) => it.kind !== 'jewel')],
  };
  const reuseJewel = craftItem(withItems, recipe.id,
    { ...second.materials, jewelInstanceId: first.materials.jewelInstanceId },
    () => 0, { craftId: 'c-b', affixCount: 1 });
  check('consumed jewel reuse blocked', !reuseJewel.ok
    && reuseJewel.reason === 'instance_already_consumed'
    && eq(reuseJewel.state, normalizeCraftedState(withItems))
    && Object.is(reuseJewel.state.silver, SILVER));
  const reuseEquip = craftItem(withItems, recipe.id,
    { ...second.materials, equipmentInstanceId: first.materials.equipmentInstanceId },
    () => 0, { craftId: 'c-c', affixCount: 1 });
  check('consumed equipment reuse blocked', !reuseEquip.ok
    && reuseEquip.reason === 'instance_already_consumed');
  const loaded = deserializeCraftedState(serializeCraftedState(withItems));
  const reuseAfterLoad = craftItem(loaded, recipe.id,
    { ...second.materials, jewelInstanceId: first.materials.jewelInstanceId },
    () => 0, { craftId: 'c-d', affixCount: 1 });
  check('consumed jewel blocked after reload', !reuseAfterLoad.ok
    && reuseAfterLoad.reason === 'instance_already_consumed');
  // 공유 차감 경로 API
  check('consumedInstanceIds', eq(
    [...consumedInstanceIds(r1.state)].sort(),
    Object.values(first.materials).sort(),
  ));
  check('isInstanceConsumed', isInstanceConsumed(r1.state, first.materials.jewelInstanceId) === true
    && isInstanceConsumed(r1.state, r1.result.instanceId) === false
    && isInstanceConsumed(null, 'x') === null);
  check('findItemInstance', findItemInstance(r1.state, r1.result.instanceId).grade === 'crafted'
    && findItemInstance(r1.state, first.materials.jewelInstanceId) === null);
  check('plan consumption ok/missing/dup/consumed',
    planInstanceConsumption(withItems, [second.materials.runeInstanceId]).ok
    && planInstanceConsumption(withItems, ['nope-1']).reason === 'material_not_owned'
    && planInstanceConsumption(withItems,
      [second.materials.runeInstanceId, second.materials.runeInstanceId]).reason === 'duplicate_instance'
    && planInstanceConsumption(withItems,
      [first.materials.jewelInstanceId]).reason === 'instance_already_consumed'
    && planInstanceConsumption(null, ['x']).reason === 'invalid_state'
    && planInstanceConsumption(withItems, []).reason === 'invalid_materials'
    && planInstanceConsumption(withItems, [NaN]).reason === 'invalid_materials');
}

// 반례: 재료 미보유·부위/등급/룬/보석/주얼 불일치 — 전부 무차감·은화 동일
{
  const recipe = getRecipe('blood_gloves');
  const cases = [
    ['equipment not owned', {}, { equipmentInstanceId: 'ghost-equip' }, 'material_not_owned'],
    ['rune not owned', {}, { runeInstanceId: 'ghost-rune' }, 'material_not_owned'],
    ['gem not owned', {}, { gemInstanceId: 'ghost-gem' }, 'material_not_owned'],
    ['jewel not owned', {}, { jewelInstanceId: 'ghost-jewel' }, 'material_not_owned'],
    ['slot mismatch', { equipment: { slot: 'belt' } }, {}, 'slot_mismatch'],
    ['rune wrong type', { rune: { runeId: 'rune_tal' } }, {}, 'rune_mismatch'],
    ['gem flawless not perfect', { gem: { gemId: 'gem_flawless_ruby' } }, {}, 'gem_mismatch'],
    ['gem wrong perfect', { gem: { gemId: 'gem_perfect_sapphire' } }, {}, 'gem_mismatch'],
  ];
  for (const [name, overrides, matPatch, reason] of cases) {
    const { state, materials } = stateWith(recipe, 'x', overrides);
    const before = clone(state);
    const r = craftItem(state, recipe.id, { ...materials, ...matPatch },
      () => 0, { craftId: 'bad-1', affixCount: 1 });
    check(`reject ${name}`, !r.ok && r.reason === reason
      && eq(r.state, before) && eq(state, before) && Object.is(r.state.silver, SILVER));
  }
  for (const grade of ['normal', 'rare', 'unique', 'set']) {
    const { state, materials } = stateWith(recipe, 'g', { equipment: { grade } });
    const r = craftItem(state, recipe.id, materials, () => 0,
      { craftId: 'bad-grade', affixCount: 1 });
    check(`reject grade ${grade} no deduction`, !r.ok && r.reason === 'grade_mismatch'
      && eq(r.state, state) && Object.is(r.state.silver, SILVER));
  }
  // 역할 바꿔치기: 룬 자리에 보석 개체, 주얼 자리에 보석 개체, 장비 자리에 룬 개체
  const { state, materials } = stateWith(recipe, 'swap');
  const swapCases = [
    [{ ...materials, runeInstanceId: materials.gemInstanceId, gemInstanceId: materials.runeInstanceId }, 'rune_mismatch'],
    [{ ...materials, jewelInstanceId: materials.gemInstanceId, gemInstanceId: materials.jewelInstanceId }, 'gem_mismatch'],
    [{ ...materials, equipmentInstanceId: materials.runeInstanceId, runeInstanceId: materials.equipmentInstanceId }, 'material_type_mismatch'],
  ];
  for (const [mats, reason] of swapCases) {
    const r = craftItem(state, recipe.id, mats, () => 0, { craftId: 'swap-1', affixCount: 1 });
    check(`reject role swap ${reason}`, !r.ok && r.reason === reason && eq(r.state, state));
  }
  // 주얼 누락·재료 누락·중복 개체·오염 재료
  const noJewel = { ...materials };
  delete noJewel.jewelInstanceId;
  check('reject missing jewel', craftItem(state, recipe.id, noJewel, () => 0).reason === 'missing_jewel');
  const noRune = { ...materials };
  delete noRune.runeInstanceId;
  check('reject missing rune material',
    craftItem(state, recipe.id, noRune, () => 0).reason === 'missing_material');
  check('reject duplicate instance in materials',
    craftItem(state, recipe.id,
      { ...materials, jewelInstanceId: materials.equipmentInstanceId }, () => 0)
      .reason === 'duplicate_instance');
  check('reject polluted materials',
    craftItem(state, recipe.id, null, () => 0).reason === 'invalid_materials'
    && craftItem(state, recipe.id, { ...materials, extra: 1 }, () => 0).reason === 'invalid_materials'
    && craftItem(state, recipe.id, { ...materials, jewelInstanceId: 7 }, () => 0).reason === 'invalid_materials'
    && craftItem(state, recipe.id, { ...materials, jewelInstanceId: '' }, () => 0).reason === 'invalid_materials');
  check('reject unknown recipe / bad ids / affixCount bounds',
    craftItem(state, 'nope', materials, () => 0).reason === 'unknown_recipe'
    && craftItem(state, recipe.id, materials, () => 0, { craftId: '' }).reason === 'invalid_craft_id'
    && craftItem(state, recipe.id, materials, () => 0, { craftId: 7 }).reason === 'invalid_craft_id'
    && craftItem(state, recipe.id, materials, () => 0, { affixCount: 0 }).reason === 'invalid_affix_count'
    && craftItem(state, recipe.id, materials, () => 0, { affixCount: 5 }).reason === 'invalid_affix_count'
    && craftItem(state, recipe.id, materials, () => 0, { affixCount: NaN }).reason === 'invalid_affix_count'
    && craftItem(state, recipe.id, materials, () => 0, { affixCount: -2 }).reason === 'invalid_affix_count'
    && eq(state, clone(state)) && Object.is(state.silver, SILVER));
  check('validate/canCraft reject paths',
    validateCraftMaterials(state, 'nope', materials).reason === 'unknown_recipe'
    && validateCraftMaterials(null, recipe.id, materials).reason === 'invalid_state'
    && !canCraft(state, recipe.id, noJewel));
}

// 비정상 RNG: 차감 없이 거부, 이후 정상 재시도 가능
{
  const recipe = getRecipe('hit_power_boots');
  const { state, materials } = stateWith(recipe, 'rng');
  for (const bad of [() => NaN, () => 1, () => -1, undefined, {}, () => { throw new Error('x'); }]) {
    const r = craftItem(state, recipe.id, materials, bad, { craftId: 'rng-1', affixCount: 2 });
    check('abnormal rng no deduction', !r.ok && r.reason === 'invalid_rng'
      && eq(r.state, state) && Object.is(r.state.silver, SILVER));
  }
  const halfBad = craftItem(state, recipe.id, materials,
    seqRng([0.5, 0.5, Infinity]), { craftId: 'rng-1', affixCount: 2 });
  check('mid-roll abnormal rng no deduction', !halfBad.ok && eq(halfBad.state, state));
  const retry = craftItem(state, recipe.id, materials,
    seqRng([0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]), { craftId: 'rng-1', affixCount: 2 });
  check('retry after bad rng ok silver exact', retry.ok
    && Object.is(retry.state.silver, SILVER));
}

// 자동 craftId·결과 ID 충돌 처리
{
  const recipe = getRecipe('safety_helm');
  const a = stateWith(recipe, 'auto-a');
  const b = materialSet(recipe, 'auto-b');
  const state = { ...a.state, items: [...a.state.items, ...b.items] };
  const r1 = craftItem(state, recipe.id, a.materials, seqRng([0, 0, 0, 0, 0]), { affixCount: 1 });
  check('auto craftId deterministic', r1.ok && r1.craftId === 'craft:1'
    && r1.result.instanceId === 'crafted:craft:1');
  const r2 = craftItem(r1.state, recipe.id, b.materials, seqRng([0, 0, 0, 0, 0]), { affixCount: 1 });
  check('auto craftId second distinct', r2.ok && r2.craftId === 'craft:2'
    && r2.state.items.filter((it) => it.grade === 'crafted').length === 2
    && Object.is(r2.state.silver, SILVER)
    && normalizeCraftedState(r2.state) !== null);
  const c = stateWith(recipe, 'auto-c');
  const conflict = craftItem(c.state, recipe.id, c.materials, () => 0,
    { craftId: 'x-1', resultInstanceId: c.materials.jewelInstanceId, affixCount: 1 });
  check('result id conflict with material', !conflict.ok
    && conflict.reason === 'result_id_conflict' && eq(conflict.state, c.state));
  const explicit = craftItem(c.state, recipe.id, c.materials, seqRng([0, 0, 0, 0, 0]),
    { craftId: 'x-2', resultInstanceId: 'my-crafted-1', affixCount: 1 });
  check('explicit result id ok', explicit.ok && explicit.result.instanceId === 'my-crafted-1');
}

// 원장 위조 저장본 거부
{
  const recipe = getRecipe('blood_belt');
  const { state, materials } = stateWith(recipe, 'forge');
  const r = craftItem(state, recipe.id, materials, seqRng([0, 0, 0, 0, 0]),
    { craftId: 'forge-1', affixCount: 1 });
  check('forge setup ok', r.ok);
  const erased = clone(r.state);
  erased.ledger = [];
  check('erased ledger invalid', normalizeCraftedState(erased) === null
    && deserializeCraftedState(JSON.stringify(erased)) === null);
  const revived = clone(r.state);
  revived.items.push({ instanceId: materials.jewelInstanceId, kind: 'jewel', jewelId: 'jewel_rare' });
  check('consumed item revived invalid', normalizeCraftedState(revived) === null);
  const noResult = clone(r.state);
  noResult.items = [];
  check('ledger without result is disposed not invalid',
    normalizeCraftedState(noResult) !== null
    && normalizeCraftedState(noResult).ledger[0].resultDisposition === 'disposed'
    && serializeCraftedState(noResult) !== null);
  const tamperLevel = clone(r.state);
  tamperLevel.items[0].requiredLevel += 1;
  check('tampered requiredLevel invalid', normalizeCraftedState(tamperLevel) === null);
  const tamperFixed = clone(r.result);
  tamperFixed.fixedAffixes[0].value = 999;
  check('fixed value out of range invalid', normalizeCraftedItem(tamperFixed) === null);
  const zeroAffix = clone(r.result);
  zeroAffix.randomAffixes = [];
  check('random affixes 0 invalid', normalizeCraftedItem(zeroAffix) === null);
  const fiveAffix = clone(r.result);
  fiveAffix.randomAffixes = Array.from({ length: 5 }, () => clone(r.result.randomAffixes[0]));
  check('random affixes 5 invalid', normalizeCraftedItem(fiveAffix) === null);
  const offPool = clone(r.result);
  offPool.randomAffixes = [{ affixId: 'affix_gold_find', kind: 'suffix', stat: 'gold_find', value: 10 }];
  check('random affix off pool invalid', normalizeCraftedItem(offPool) === null);
  const overCap = clone(r.result);
  overCap.randomAffixes[0].value = 9999;
  check('random value over cap invalid', normalizeCraftedItem(overCap) === null);
  const craftedAsMaterial = craftItem(r.state, recipe.id, {
    equipmentInstanceId: r.result.instanceId,
    runeInstanceId: 'ghost-r', gemInstanceId: 'ghost-g', jewelInstanceId: 'ghost-j',
  }, () => 0, { craftId: 'forge-2' });
  check('crafted grade not reusable as magic', !craftedAsMaterial.ok);
}

// 오염 state 무예외 거부
{
  const recipe = getRecipe('blood_gloves');
  const { state, materials } = stateWith(recipe, 'pollute');
  const cases = [
    null, undefined, 42, 'state', [], { version: 1 },
    { ...clone(state), silver: NaN }, { ...clone(state), silver: -0.5 },
    { ...clone(state), items: 'x' }, { ...clone(state), ledger: 'x' },
    { ...clone(state), extra: 1 },
    { ...clone(state), items: [{ instanceId: 'a', kind: 'equipment', slot: 'gloves', grade: 'magic', itemLevel: -1 }] },
  ];
  for (const bad of cases) {
    let threw = false; let r;
    try { r = craftItem(bad, recipe.id, materials, () => 0); } catch { threw = true; }
    check('polluted state rejected no throw', !threw && !r.ok && r.reason === 'invalid_state');
  }
}

// 스탯 합산 상한
{
  const item = {
    instanceId: 'sum-1', kind: 'equipment', slot: 'gloves', grade: 'crafted',
    family: 'blood', recipeId: 'blood_gloves', itemLevel: 20, requiredLevel: 20,
    fixedAffixes: [
      { affixId: 'fixed_blood_life_leech', kind: 'suffix', stat: 'life_leech', value: 3 },
      { affixId: 'fixed_blood_life', kind: 'prefix', stat: 'life', value: 20 },
      { affixId: 'fixed_slot_gloves_attack_speed', kind: 'prefix', stat: 'increased_attack_speed', value: 10 },
    ],
    randomAffixes: [
      { affixId: 'affix_life', kind: 'suffix', stat: 'life', value: 30 },
    ],
  };
  const sum = summarizeCraftedStats(item);
  check('summarize caps life total', sum !== null && sum.stats.life === STAT_CAPS.life
    && sum.cappedStats.includes('life') && sum.stats.life_leech === 3);
  check('summarize polluted null', summarizeCraftedStats(null) === null
    && summarizeCraftedStats({ ...item, requiredLevel: 99 }) === null);
}

// 연속 제작해도 은화는 끝까지 비트 단위 동일
{
  let state = createCraftedState({ silver: SILVER, items: [] });
  let okAll = true;
  for (const recipe of CRAFTED_RECIPES.slice(0, 4)) {
    const set = materialSet(recipe, `seq-${recipe.id}`);
    state = { ...state, items: [...state.items, ...set.items] };
    const r = craftItem(state, recipe.id, set.materials,
      seqRng([0.25, 0.25, 0.25, 0.25, 0.25]), { affixCount: 1 });
    okAll = okAll && r.ok && Object.is(r.state.silver, SILVER);
    state = r.state;
  }
  check('sequential crafts silver bit-identical', okAll
    && state.ledger.length === 4 && Object.is(state.silver, 287.2089609)
    && normalizeCraftedState(state) !== null);
}

// 처분(disposition): 결과물 제거 후에도 저장 가능, 원장·영수증 보존,
// 재전송으로 부활 없음 (DOT 7842751264)
{
  const recipe = getRecipe('safety_gloves');
  const { state, materials } = stateWith(recipe, 'disp');
  const r = craftItem(state, recipe.id, materials,
    seqRng([0.5, 0.5, 0.5, 0, 0.5, 0.5, 0.5]), { craftId: 'disp-1', affixCount: 2 });
  check('disposition setup craft ok held receipt', r.ok
    && r.state.ledger[0].resultDisposition === 'held'
    && r.state.ledger[0].resultAffixCount === 2
    && isCraftedItemDisposed(r.state, r.result.instanceId) === false);

  // 외부 시스템이 인벤토리에서만 제거한 경우: serialize가 null이 아니다
  const removed = { ...clone(r.state), items: [] };
  const removedJson = serializeCraftedState(removed);
  check('serialize after external removal not null', typeof removedJson === 'string');
  const loaded = deserializeCraftedState(removedJson);
  check('disposed reload keeps ledger receipt, item absent', loaded !== null
    && loaded.items.length === 0 && loaded.ledger.length === 1
    && loaded.ledger[0].craftId === 'disp-1'
    && eq(loaded.ledger[0].consumedInstanceIds, Object.values(materials))
    && loaded.ledger[0].resultInstanceId === r.result.instanceId
    && loaded.ledger[0].resultDisposition === 'disposed'
    && loaded.ledger[0].resultAffixCount === 2
    && Object.is(loaded.silver, SILVER)
    && isCraftedItemDisposed(loaded, r.result.instanceId) === true
    && findItemInstance(loaded, r.result.instanceId) === null);
  check('consumed ledger preserved after disposal',
    eq([...consumedInstanceIds(loaded)].sort(), Object.values(materials).sort())
    && isInstanceConsumed(loaded, materials.jewelInstanceId) === true);

  // 같은 craftId 재전송: 부활 없이 duplicate, RNG 미소비, state 무변경
  let calls = 0;
  const replay = craftItem(loaded, recipe.id, materials,
    () => { calls += 1; return 0; }, { craftId: 'disp-1', affixCount: 2 });
  check('retransmission after disposal does not resurrect', replay.ok && replay.duplicate
    && replay.disposed === true && replay.result === null
    && replay.resultInstanceId === r.result.instanceId
    && eq(replay.consumedInstanceIds, Object.values(materials))
    && eq(replay.state, loaded) && replay.state.items.length === 0 && calls === 0);
  // 영수증과 다른 접사 수·재료·레시피 재전송은 여전히 충돌 거부
  check('disposed retransmission affixCount conflict',
    craftItem(loaded, recipe.id, materials, () => 0,
      { craftId: 'disp-1', affixCount: 3 }).reason === 'craft_id_conflict');
  const other = materialSet(recipe, 'disp-other');
  check('disposed retransmission materials conflict',
    craftItem(loaded, recipe.id, other.materials, () => 0,
      { craftId: 'disp-1' }).reason === 'craft_id_conflict');
  check('disposed retransmission recipe conflict',
    craftItem(loaded, 'safety_belt', materials, () => 0,
      { craftId: 'disp-1' }).reason === 'craft_id_conflict');

  // 처분 후에도 소비된 재료 재사용 차단 (새 재료 세트 + 처분 상태에 합류)
  const withNew = { ...loaded, items: [...other.items] };
  check('consumed jewel reuse blocked after disposal+reload',
    craftItem(withNew, recipe.id,
      { ...other.materials, jewelInstanceId: materials.jewelInstanceId },
      () => 0, { craftId: 'disp-2', affixCount: 1 }).reason === 'instance_already_consumed');
  // 처분된 결과물 ID를 새 결과물 ID로 재사용 금지
  check('disposed result id reuse blocked',
    craftItem(withNew, recipe.id, other.materials, () => 0,
      { craftId: 'disp-3', resultInstanceId: r.result.instanceId, affixCount: 1 })
      .reason === 'result_id_conflict');
  // 처분 이후 새 제작도 정상: disposed 영수증 + held 결과물 공존·재로드
  const after = craftItem(withNew, recipe.id, other.materials,
    seqRng([0, 0, 0, 0, 0]), { craftId: 'disp-new', affixCount: 1 });
  check('craft after disposal coexists held+disposed', after.ok
    && after.state.items.length === 1 && after.state.ledger.length === 2
    && after.state.ledger[0].resultDisposition === 'disposed'
    && after.state.ledger[1].resultDisposition === 'held'
    && eq(deserializeCraftedState(serializeCraftedState(after.state)), after.state));
  // 처분 표시된 저장본에 결과물을 다시 끼워 넣으면 거부 (강제 복귀 금지)
  const forcedBack = clone(loaded);
  forcedBack.items.push(clone(r.result));
  check('disposed item forced back invalid', normalizeCraftedState(forcedBack) === null
    && deserializeCraftedState(JSON.stringify(forcedBack)) === null
    && serializeCraftedState(forcedBack) === null);
  // 처분 상태 위조값·접사 수 위조 거부
  const badDisp = clone(loaded);
  badDisp.ledger[0].resultDisposition = 'lost';
  const badCount = clone(r.state);
  badCount.ledger[0].resultAffixCount = 4;
  check('forged disposition/affixCount invalid',
    normalizeCraftedState(badDisp) === null && normalizeCraftedState(badCount) === null);

  // disposeCraftedItem API: 제거+처분 기록, 멱등, 입력 무변경, 은화 동일
  const beforeDispose = clone(r.state);
  const d1 = disposeCraftedItem(r.state, r.result.instanceId);
  check('disposeCraftedItem ok', d1.ok && !d1.duplicate && d1.disposed
    && d1.state.items.length === 0
    && d1.state.ledger[0].resultDisposition === 'disposed'
    && eq(d1.state.ledger[0].consumedInstanceIds, Object.values(materials))
    && Object.is(d1.state.silver, SILVER) && eq(r.state, beforeDispose)
    && serializeCraftedState(d1.state) !== null);
  const d2 = disposeCraftedItem(d1.state, r.result.instanceId);
  check('disposeCraftedItem idempotent', d2.ok && d2.duplicate && eq(d2.state, d1.state));
  check('disposeCraftedItem rejects unknown/invalid',
    disposeCraftedItem(r.state, 'nope-1').reason === 'result_not_found'
    && disposeCraftedItem(r.state, materials.jewelInstanceId).reason === 'result_not_found'
    && disposeCraftedItem(r.state, 7).reason === 'invalid_instance_id'
    && disposeCraftedItem(null, r.result.instanceId).reason === 'invalid_state'
    && isCraftedItemDisposed(r.state, 'nope-1') === null
    && isCraftedItemDisposed(null, 'x') === null);

  // 구버전 저장본(처분 필드 없음): 보유 중이면 held로, 제거됐으면 disposed로
  const legacyHeld = clone(r.state);
  delete legacyHeld.ledger[0].resultDisposition;
  delete legacyHeld.ledger[0].resultAffixCount;
  check('legacy held save loads as held',
    normalizeCraftedState(legacyHeld)?.ledger[0].resultDisposition === 'held'
    && normalizeCraftedState(legacyHeld)?.ledger[0].resultAffixCount === 2);
  const legacyDisposed = { ...clone(legacyHeld), items: [] };
  const legacyLoaded = deserializeCraftedState(serializeCraftedState(legacyDisposed));
  check('legacy disposed save loads, retransmission no resurrect', legacyLoaded !== null
    && legacyLoaded.items.length === 0
    && legacyLoaded.ledger[0].resultDisposition === 'disposed'
    && (() => {
      const again = craftItem(legacyLoaded, recipe.id, materials, () => 0,
        { craftId: 'disp-1', affixCount: 2 });
      return again.ok && again.duplicate && again.result === null
        && again.state.items.length === 0;
    })());
}


console.log(`crafted_recipes: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
