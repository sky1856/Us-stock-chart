// enchant_runewords.js 단위 테스트 (MUSE) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_enchant_runewords_test.js
import { readFileSync } from 'node:fs';
import {
  CURRENT_MAX_SOCKETS, SYNTHESIS_INPUT_COUNT, MAX_ENCHANT_LEVEL, STAT_CAPS,
  RUNES, RUNEWORDS,
  createRng, getRune, listRunes, getNextRune, synthesisRecipe,
  combineRunes, synthesizeFromInventory, autoSynthesize,
  getRuneword, isRunewordAvailable, isRunewordDisplayable,
  listRunewords, listDisplayableRunewords, listAvailableRunewords,
  findRunewordBySequence, matchRuneword,
  runeBonuses, socketRunes,
  enchantSuccessRate, attemptEnchant, rollRuneDrop,
  validateEnchantRunewordData,
} from '../src/rpg/enchant_runewords.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// --- 데이터 무결성 ---
check('data valid', validateEnchantRunewordData().length === 0);
check('runes 15', RUNES.length === 15 && listRunes().length === 15);
check('rune tiers 1..15', RUNES.every((r, i) => r.tier === i + 1));
check('rune ids unique', new Set(RUNES.map((r) => r.id)).size === 15);
check('runewords 8', RUNEWORDS.length === 8);
check('runeword ids unique', new Set(RUNEWORDS.map((w) => w.id)).size === 8);
check('socket distribution 2x3 3x3 4x2',
  RUNEWORDS.filter((w) => w.socketCount === 2).length === 3
  && RUNEWORDS.filter((w) => w.socketCount === 3).length === 3
  && RUNEWORDS.filter((w) => w.socketCount === 4).length === 2);
check('sequence length = socketCount',
  RUNEWORDS.every((w) => w.sequence.length === w.socketCount));
check('all sequence runes exist',
  RUNEWORDS.every((w) => w.sequence.every((id) => getRune(id))));
check('getRune unknown null', getRune('nope') === null);
check('getRuneword unknown null', getRuneword('nope') === null);
check('current max sockets 2', CURRENT_MAX_SOCKETS === 2);

// --- 닷 ACK: 3~4룬워드 해금/표시 제한 ---
for (const word of RUNEWORDS) {
  const unlocked = word.socketCount <= 2;
  check(`flag available ${word.id}`, word.available === unlocked);
  check(`flag displayable ${word.id}`, word.displayable === unlocked);
  check(`lockedReason ${word.id}`,
    unlocked ? word.lockedReason === null : typeof word.lockedReason === 'string');
  check(`isAvailable default ${word.id}`,
    isRunewordAvailable(word.id) === unlocked);
  check(`isDisplayable default ${word.id}`,
    isRunewordDisplayable(word) === unlocked);
  check(`isAvailable at own sockets ${word.id}`,
    isRunewordAvailable(word.id, word.socketCount) === true);
  check(`isAvailable below own sockets ${word.id}`,
    isRunewordAvailable(word.id, word.socketCount - 1) === false);
}
check('listRunewords default hides locked',
  listRunewords().length === 3
  && listRunewords().every((w) => w.socketCount <= 2));
check('listDisplayable default = 2socket only',
  listDisplayableRunewords().length === 3);
check('listAvailable default = 2socket only',
  listAvailableRunewords().length === 3);
check('listRunewords includeLocked = 8',
  listRunewords({ includeLocked: true }).length === 8);
check('maxSockets 3 unlocks 3socket',
  listDisplayableRunewords(3).length === 6
  && listDisplayableRunewords(3).every((w) => w.socketCount <= 3));
check('maxSockets 4 unlocks all', listDisplayableRunewords(4).length === 8);
check('maxSockets 0 unlocks none', listDisplayableRunewords(0).length === 0);
check('unknown runeword not available',
  isRunewordAvailable('nope') === false
  && isRunewordDisplayable(null) === false);

// --- 정확한 순서 매칭 (반례 포함) ---
for (const word of RUNEWORDS) {
  check(`exact order recognized ${word.id}`,
    findRunewordBySequence([...word.sequence])?.id === word.id);
  check(`exact order matches when unlocked ${word.id}`,
    matchRuneword([...word.sequence], { maxSockets: 4 })?.id === word.id);
  const reversed = [...word.sequence].reverse();
  if (!eq(reversed, word.sequence)) {
    check(`reversed order no match ${word.id}`,
      findRunewordBySequence(reversed)?.id !== word.id);
  }
  check(`subset no match ${word.id}`,
    findRunewordBySequence(word.sequence.slice(0, -1))?.id !== word.id);
  check(`superset no match ${word.id}`,
    findRunewordBySequence([...word.sequence, 'ember'])?.id !== word.id);
}
check('swapped 2socket no match',
  findRunewordBySequence(['iron', 'ember']) === null);
check('empty sequence null', findRunewordBySequence([]) === null);
check('non-array null', findRunewordBySequence('ember') === null
  && findRunewordBySequence(null) === null);
check('unknown rune in sequence null',
  findRunewordBySequence(['ember', 'nope']) === null);
check('single rune null', findRunewordBySequence(['ember']) === null);

// 기본 상한(2)에서는 3~4룬 조합이 순서가 맞아도 발동하지 않는다.
for (const word of RUNEWORDS.filter((w) => w.socketCount > 2)) {
  check(`locked match blocked default ${word.id}`,
    matchRuneword([...word.sequence]) === null);
  check(`locked recognized but gated ${word.id}`,
    findRunewordBySequence([...word.sequence])?.id === word.id);
}
for (const word of RUNEWORDS.filter((w) => w.socketCount === 2)) {
  check(`2socket matches default ${word.id}`,
    matchRuneword([...word.sequence])?.id === word.id);
}

// --- 룬 합성 3 -> 1 ---
check('synthesis count 3', SYNTHESIS_INPUT_COUNT === 3);
for (let i = 0; i < RUNES.length - 1; i += 1) {
  const rune = RUNES[i];
  const result = combineRunes([rune.id, rune.id, rune.id]);
  check(`combine ${rune.id} -> next`,
    result.ok === true && result.runeId === RUNES[i + 1].id);
  check(`recipe ${rune.id}`,
    synthesisRecipe(rune.id)?.input.count === 3
    && synthesisRecipe(rune.id)?.output.runeId === RUNES[i + 1].id);
  check(`getNextRune ${rune.id}`, getNextRune(rune.id)?.id === RUNES[i + 1].id);
}
const top = RUNES[RUNES.length - 1];
check('top tier combine blocked',
  combineRunes([top.id, top.id, top.id]).ok === false
  && combineRunes([top.id, top.id, top.id]).reason === 'max_tier');
check('top tier no next/recipe',
  getNextRune(top.id) === null && synthesisRecipe(top.id) === null);
check('combine 2 blocked', combineRunes(['ember', 'ember']).ok === false);
check('combine 4 blocked',
  combineRunes(['ember', 'ember', 'ember', 'ember']).ok === false);
check('combine mixed blocked',
  combineRunes(['ember', 'ember', 'salt']).reason === 'runes_must_match');
check('combine unknown blocked',
  combineRunes(['nope', 'nope', 'nope']).reason === 'unknown_rune');
check('combine non-array blocked', combineRunes('ember').ok === false);

// 인벤토리 합성: 성공 시 새 객체, 실패 시 원본 그대로, 원본 불변.
{
  const inv = { ember: 5, salt: 1 };
  const before = JSON.stringify(inv);
  const ok = synthesizeFromInventory(inv, 'ember');
  check('inventory synthesis ok', ok.ok === true && ok.runeId === 'salt');
  check('inventory synthesis counts',
    ok.inventory.ember === 2 && ok.inventory.salt === 2);
  check('inventory synthesis immutable', JSON.stringify(inv) === before);
  check('inventory synthesis new object', ok.inventory !== inv);

  const exact = synthesizeFromInventory({ ember: 3 }, 'ember');
  check('inventory exact 3 consumed',
    exact.ok === true && !('ember' in exact.inventory)
    && exact.inventory.salt === 1);

  const poor = { ember: 2 };
  const failResult = synthesizeFromInventory(poor, 'ember');
  check('inventory insufficient blocked',
    failResult.ok === false && failResult.reason === 'not_enough_runes');
  check('inventory failure returns original', failResult.inventory === poor);
  check('inventory unknown blocked',
    synthesizeFromInventory(poor, 'nope').ok === false);
  check('inventory top tier blocked',
    synthesizeFromInventory({ [top.id]: 9 }, top.id).reason === 'max_tier');
  check('inventory garbage counts ignored',
    synthesizeFromInventory({ ember: 'x' }, 'ember').ok === false);
}

// 자동 합성: 연쇄 + 가치 보존 + 원본 불변.
{
  const inv = { ember: 27 };
  const result = autoSynthesize(inv);
  check('auto 27 tier1 -> 1 tier4', eq(result, { stone: 1 }));
  check('auto immutable', eq(inv, { ember: 27 }));
  check('auto leftovers', eq(autoSynthesize({ ember: 10 }), { ember: 1, wind: 1 }));
  check('auto mixed chain',
    eq(autoSynthesize({ ember: 2, salt: 2 }), { ember: 2, salt: 2 }));
  check('auto top tier stays',
    eq(autoSynthesize({ [top.id]: 5 }), { [top.id]: 5 }));
  const valueOf = (o) => Object.entries(o).reduce(
    (sum, [id, n]) => sum + n * Math.pow(3, getRune(id).tier - 1), 0);
  const messy = { ember: 40, salt: 17, wind: 5, stone: 2 };
  check('auto value conserved',
    valueOf(autoSynthesize(messy)) === valueOf(messy));
  check('auto unknown keys dropped',
    eq(autoSynthesize({ nope: 99, ember: 3 }), { salt: 1 }));
}

// --- 소켓 장착 / 보너스 ---
{
  const item = { id: 'sword1', socketCount: 2 };
  const ok = socketRunes(item, ['ember', 'iron']);
  check('socket runeword ok', ok.ok === true && ok.runeword?.id === 'ashen_edge');
  check('socket sets runewordId', ok.item.runewordId === 'ashen_edge');
  check('socket original immutable', !('runes' in item) && ok.item !== item);
  // ember atk2 + iron atk6/def3 + 룬워드 atk12/crit5
  check('socket bonuses summed',
    ok.item.runeBonuses.atk === 20
    && ok.item.runeBonuses.def === 3
    && ok.item.runeBonuses.critChance === 5);

  const wrongOrder = socketRunes(item, ['iron', 'ember']);
  check('wrong order no runeword bonus',
    wrongOrder.ok === true && wrongOrder.runeword === null
    && wrongOrder.item.runeBonuses.atk === 8);

  const overflow = socketRunes(item, ['ember', 'iron', 'salt']);
  check('overflow blocked',
    overflow.ok === false && overflow.reason === 'not_enough_sockets'
    && overflow.item === item);
  const unknown = socketRunes(item, ['ember', 'nope']);
  check('unknown rune blocked',
    unknown.ok === false && unknown.reason === 'unknown_rune'
    && unknown.item === item);
  check('invalid item blocked', socketRunes(null, []).ok === false);

  // 3소켓 장비가 있어도 기본 상한에서는 3룬워드 장착 차단,
  // maxSockets를 올리면(장비 해금 후) 허용.
  const item3 = { id: 'armor3', socketCount: 3 };
  const locked = socketRunes(item3, ['grove', 'moon', 'silver']);
  check('3runeword socket blocked by default',
    locked.ok === false && locked.reason === 'runeword_not_available_yet'
    && locked.item === item3);
  const unlocked = socketRunes(item3, ['grove', 'moon', 'silver'],
    { maxSockets: 3 });
  check('3runeword socket allowed after unlock',
    unlocked.ok === true && unlocked.runeword?.id === 'grove_moon');
  // 룬워드가 아닌 3룬 조합은 기본 상한에서도 장착 가능 (개별 보너스만).
  const plain = socketRunes(item3, ['ember', 'salt', 'wind']);
  check('non-runeword 3 runes allowed',
    plain.ok === true && plain.runeword === null);
}

// 보너스 상한: 고티어 룬을 잔뜩 박아도 캡을 넘지 않는다.
{
  const many = Array.from({ length: 20 }, () => 'fate');
  const bonuses = runeBonuses(many);
  check('crit cap', bonuses.critChance === STAT_CAPS.critChance);
  const steal = runeBonuses(Array.from({ length: 20 }, () => 'abyss'));
  check('lifeSteal cap', steal.lifeSteal === STAT_CAPS.lifeSteal);
  check('bonuses unknown ignored', eq(runeBonuses(['nope']), {}));
  check('bonuses non-array empty', eq(runeBonuses(null), {}));
  // 잠긴 룬워드 보너스는 기본 상한에서 붙지 않는다.
  const lockedSeq = ['grove', 'moon', 'silver'];
  const lockedBonuses = runeBonuses(lockedSeq);
  const unlockedBonuses = runeBonuses(lockedSeq, { maxSockets: 3 });
  check('locked runeword bonus withheld',
    (unlockedBonuses.mp || 0) > (lockedBonuses.mp || 0));
}

// --- 인챈트 ---
check('enchant rate lv0 100%', enchantSuccessRate(0) === 1);
check('enchant rate decreasing',
  enchantSuccessRate(1) > enchantSuccessRate(5)
  && enchantSuccessRate(5) > enchantSuccessRate(9));
check('enchant rate floor 10%', enchantSuccessRate(9) >= 0.1);
check('enchant rate max level 0',
  enchantSuccessRate(MAX_ENCHANT_LEVEL) === 0);
{
  const item = { id: 'sword1', enchantLevel: 0 };
  const always = attemptEnchant(item, () => 0.999);
  check('enchant lv0 always success',
    always.success === true && always.level === 1
    && always.item.enchantLevel === 1 && item.enchantLevel === 0);

  const hard = { id: 'sword2', enchantLevel: 9 };
  const rate = enchantSuccessRate(9);
  const success = attemptEnchant(hard, () => rate - 0.001);
  const failure = attemptEnchant(hard, () => rate + 0.001);
  check('enchant boundary success', success.success === true
    && success.level === 10);
  check('enchant boundary failure keeps level',
    failure.success === false && failure.level === 9
    && failure.item === hard);

  const maxed = attemptEnchant({ enchantLevel: MAX_ENCHANT_LEVEL }, () => 0);
  check('enchant max level blocked',
    maxed.ok === false && maxed.reason === 'max_level');
  check('enchant invalid item', attemptEnchant(null, () => 0).ok === false);
  check('enchant missing level = 0',
    attemptEnchant({}, () => 0.5).level === 1);
}

// --- RNG 양쪽 호환 (함수형 / {next()}), 추첨 1회 ---
for (const v of [0, 0.25, 0.5, 0.75, 0.99]) {
  check(`drop rng forms agree ${v}`,
    rollRuneDrop(() => v).id === rollRuneDrop({ next: () => v }).id);
  check(`enchant rng forms agree ${v}`,
    attemptEnchant({ enchantLevel: 5 }, () => v).success
    === attemptEnchant({ enchantLevel: 5 }, { next: () => v }).success);
}
{
  let draws = 0;
  rollRuneDrop({ next() { draws += 1; return 0.5; } });
  check('drop draws once', draws === 1);
  draws = 0;
  attemptEnchant({ enchantLevel: 5 }, { next() { draws += 1; return 0.5; } });
  check('enchant draws once', draws === 1);
  check('invalid rng fallback 0',
    rollRuneDrop({}).id === rollRuneDrop(() => 0).id
    && rollRuneDrop({ next: () => NaN }).id === rollRuneDrop(() => 0).id
    && rollRuneDrop(null).id === rollRuneDrop(() => 0).id);
  check('rng >=1 clamped',
    rollRuneDrop(() => 1).tier <= 15 && rollRuneDrop(() => 5).id
    === rollRuneDrop(() => 0.999999).id);
  check('rng negative clamped to 0',
    rollRuneDrop(() => -3).id === rollRuneDrop(() => 0).id);
}
{
  const a = createRng(42); const b = createRng(42);
  const seqA = [a(), a(), a.next(), a()];
  const seqB = [b(), b(), b(), b.next()];
  check('createRng deterministic both forms', eq(seqA, seqB));
  check('createRng range', seqA.every((v) => v >= 0 && v < 1));
  const dropA = rollRuneDrop(createRng(7)).id;
  const dropB = rollRuneDrop(createRng(7)).id;
  check('seeded drop reproducible', dropA === dropB);
}
check('drop maxTier respected',
  [0, 0.5, 0.99].every((v) => rollRuneDrop(() => v, { maxTier: 3 }).tier <= 3));
check('drop low roll = low tier', rollRuneDrop(() => 0).tier === 1);
check('drop high roll = high tier', rollRuneDrop(() => 0.999999).tier >= 10);
check('luck shifts to higher tier',
  rollRuneDrop(() => 0.9, { luck: 5 }).tier
  >= rollRuneDrop(() => 0.9).tier);

// --- 순수성: 모듈 소스에 DOM/전역 난수 금지 ---
{
  const source = readFileSync(
    new URL('../src/rpg/enchant_runewords.js', import.meta.url), 'utf8');
  check('no Math.random in module', !source.includes('Math.random'));
  check('no document in module', !/\bdocument\b/.test(source));
  check('no window in module', !/\bwindow\b/.test(source));
  check('no localStorage in module', !source.includes('localStorage'));
}

console.log(`rpg_enchant_runewords_test: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
