// town_portal_belt.js 단위 테스트 (MUSE) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_town_portal_belt_test.js
import mod, {
  BELT_SLOT_COUNT, BELT_HOTKEYS, MAX_POTION_STACK, POTIONS,
  createTownPortalBeltState, validateTownPortalBeltState,
  openTownPortal, enterTownPortal, reenterDungeon, expireTownPortal, closeTownPortal,
  slotForHotkey, hotkeyForSlot, equipPotion, equipPotionAuto, unequipPotion, consumePotion,
  identifyItem,
} from '../src/rpg/town_portal_belt.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const snap = (v) => JSON.stringify(v);
function seqRng(values) {
  let i = 0;
  return () => values[i++];
}

// 기본 상태/내보내기
const s0 = createTownPortalBeltState();
check('default export', mod && typeof mod.identifyItem === 'function');
check('belt 4 slots', s0.belt.length === 4 && BELT_SLOT_COUNT === 4);
check('hotkeys 1-4', snap(BELT_HOTKEYS) === snap(['1', '2', '3', '4']));
check('fresh state valid', validateTownPortalBeltState(s0).ok);

// --- 포탈 생성/귀환/재진입 ---
const opened = openTownPortal(s0, {
  portalId: 'p1', dungeonId: 'salt_mine', floor: 3, x: 12, y: -4, turn: 10,
});
check('open ok', opened.ok && opened.state.portal.status === 'open');
check('open records place', opened.portal.dungeonId === 'salt_mine'
  && opened.portal.floor === 3 && opened.portal.x === 12 && opened.portal.y === -4);
check('open input immutable', s0.portal === null);

const dupOpen = openTownPortal(opened.state, {
  portalId: 'p1', dungeonId: 'salt_mine', floor: 3, x: 12, y: -4, turn: 11,
});
check('duplicate open idempotent', dupOpen.ok && dupOpen.duplicate === true
  && dupOpen.state.portal.createdTurn === 10);
const conflict = openTownPortal(opened.state, {
  portalId: 'p1', dungeonId: 'salt_mine', floor: 4, x: 0, y: 0, turn: 11,
});
check('same id other place rejected', !conflict.ok && conflict.reason === 'portal_id_conflict'
  && conflict.state === opened.state);

const earlyReenter = reenterDungeon(opened.state, { turn: 11 });
check('reenter before return rejected', !earlyReenter.ok
  && earlyReenter.reason === 'not_returned' && earlyReenter.state === opened.state);

const returned = enterTownPortal(opened.state, { portalId: 'p1', turn: 12 });
check('enter to town', returned.ok && returned.destination.location === 'town');
check('portal kept after return', returned.state.portal.status === 'returned');
const enterAgain = enterTownPortal(returned.state, { turn: 13 });
check('enter twice rejected', !enterAgain.ok && enterAgain.reason === 'already_returned');

const back = reenterDungeon(returned.state, { portalId: 'p1', turn: 14 });
check('reenter same spot', back.ok && back.destination.dungeonId === 'salt_mine'
  && back.destination.floor === 3 && back.destination.x === 12 && back.destination.y === -4);
check('portal consumed after reenter', back.state.portal === null);
const reenterNoPortal = reenterDungeon(back.state, { turn: 15 });
check('reenter without portal rejected', !reenterNoPortal.ok
  && reenterNoPortal.reason === 'no_portal' && reenterNoPortal.state === back.state);
const enterNoPortal = enterTownPortal(back.state, { turn: 15 });
check('enter without portal rejected', !enterNoPortal.ok && enterNoPortal.reason === 'no_portal');
const reuseId = openTownPortal(back.state, {
  portalId: 'p1', dungeonId: 'salt_mine', floor: 1, x: 0, y: 0, turn: 16,
});
check('consumed portal id reuse rejected', !reuseId.ok && reuseId.reason === 'portal_id_used');

// 중복 생성: 새 포탈이 기존을 교체
const replaced = openTownPortal(opened.state, {
  portalId: 'p2', dungeonId: 'ruined_chapel', floor: 1, x: 1, y: 2, turn: 20,
});
check('new portal replaces old', replaced.ok && replaced.state.portal.portalId === 'p2'
  && replaced.replaced.portalId === 'p1');
check('replaced portal id recorded as used',
  replaced.state.usedPortalIds.p1 === true && replaced.state.usedPortalIds.p2 === undefined);

// 닷 보완 1: 생성 턴보다 이른 요청 거부 (10턴 생성 → 9턴 귀환/재진입/만료 불가, 저장·재로드 후에도)
const portalA = openTownPortal(s0, {
  portalId: 'A', dungeonId: 'salt_mine', floor: 1, x: 3, y: 4, turn: 10,
});
const earlyEnter = enterTownPortal(portalA.state, { portalId: 'A', turn: 9 });
check('enter before creation rejected', !earlyEnter.ok
  && earlyEnter.reason === 'portal_before_creation' && earlyEnter.state === portalA.state);
const earlyExpire = expireTownPortal(portalA.state, { turn: 9 });
check('expire before creation rejected', !earlyExpire.ok
  && earlyExpire.reason === 'portal_before_creation' && earlyExpire.state === portalA.state);
const returnedA = enterTownPortal(portalA.state, { portalId: 'A', turn: 10 });
check('enter at creation turn allowed', returnedA.ok
  && returnedA.state.portal.status === 'returned');
const earlyReenterA = reenterDungeon(returnedA.state, { portalId: 'A', turn: 9 });
check('reenter before creation rejected', !earlyReenterA.ok
  && earlyReenterA.reason === 'portal_before_creation' && earlyReenterA.state === returnedA.state);
const reloadedA = JSON.parse(snap(returnedA.state));
const earlyReenterReloaded = reenterDungeon(reloadedA, { portalId: 'A', turn: 9 });
check('reenter before creation rejected after reload', !earlyReenterReloaded.ok
  && earlyReenterReloaded.reason === 'portal_before_creation'
  && earlyReenterReloaded.state === reloadedA && reloadedA.portal.portalId === 'A');
const earlyEnterReloaded = enterTownPortal(JSON.parse(snap(portalA.state)),
  { portalId: 'A', turn: 9 });
check('enter before creation rejected after reload', !earlyEnterReloaded.ok
  && earlyEnterReloaded.reason === 'portal_before_creation');

// 닷 보완 2: A를 B로 교체한 뒤 A ID 재요청이 현 포탈 B를 덮어쓰지 못함 (저장·재로드 후에도)
const portalB = openTownPortal(portalA.state, {
  portalId: 'B', dungeonId: 'ruined_chapel', floor: 2, x: 5, y: 6, turn: 11,
});
check('replace A with B records A as used', portalB.ok
  && portalB.state.portal.portalId === 'B' && portalB.state.usedPortalIds.A === true);
const reopenA = openTownPortal(portalB.state, {
  portalId: 'A', dungeonId: 'salt_mine', floor: 1, x: 3, y: 4, turn: 12,
});
check('replaced id reopen rejected, current portal kept', !reopenA.ok
  && reopenA.reason === 'portal_id_used' && reopenA.state === portalB.state
  && reopenA.state.portal.portalId === 'B');
const reloadedB = JSON.parse(snap(portalB.state));
const reopenAReloaded = openTownPortal(reloadedB, {
  portalId: 'A', dungeonId: 'salt_mine', floor: 1, x: 3, y: 4, turn: 12,
});
check('replaced id reopen rejected after reload, B kept', !reopenAReloaded.ok
  && reopenAReloaded.reason === 'portal_id_used' && reopenAReloaded.state === reloadedB
  && reloadedB.portal.portalId === 'B' && reloadedB.usedPortalIds.A === true);
check('reloaded replaced state valid', validateTownPortalBeltState(reloadedB).ok);

// 만료
const timed = openTownPortal(s0, {
  portalId: 'pt', dungeonId: 'salt_mine', floor: 2, x: 0, y: 0, turn: 10, ttlTurns: 5,
});
check('expiresTurn recorded', timed.state.portal.expiresTurn === 15);
const notYet = expireTownPortal(timed.state, { turn: 15 });
check('not expired at boundary', notYet.ok && notYet.expired === false
  && notYet.state.portal !== null);
const lateEnter = enterTownPortal(timed.state, { turn: 16 });
check('expired enter rejected unchanged', !lateEnter.ok
  && lateEnter.reason === 'portal_expired' && lateEnter.state === timed.state);
const expired = expireTownPortal(timed.state, { turn: 16 });
check('expire closes portal', expired.ok && expired.expired === true
  && expired.state.portal === null && expired.closedPortal.portalId === 'pt');
const mismatch = enterTownPortal(opened.state, { portalId: 'nope', turn: 11 });
check('portal mismatch rejected', !mismatch.ok && mismatch.reason === 'portal_mismatch');

// 포탈 오염/무효 입력 (예외 없이 거부, 원본 보존)
for (const [name, input] of [
  ['NaN x', { portalId: 'a', dungeonId: 'd', floor: 1, x: NaN, y: 0, turn: 0 }],
  ['Infinity y', { portalId: 'a', dungeonId: 'd', floor: 1, x: 0, y: Infinity, turn: 0 }],
  ['floor 0', { portalId: 'a', dungeonId: 'd', floor: 0, x: 0, y: 0, turn: 0 }],
  ['floor frac', { portalId: 'a', dungeonId: 'd', floor: 1.5, x: 0, y: 0, turn: 0 }],
  ['negative turn', { portalId: 'a', dungeonId: 'd', floor: 1, x: 0, y: 0, turn: -1 }],
  ['empty id', { portalId: '', dungeonId: 'd', floor: 1, x: 0, y: 0, turn: 0 }],
  ['null input', null],
  ['ttl 0', { portalId: 'a', dungeonId: 'd', floor: 1, x: 0, y: 0, turn: 0, ttlTurns: 0 }],
]) {
  const r = openTownPortal(s0, input);
  check(`open invalid: ${name}`, !r.ok && r.state === s0);
}
const corruptState = { ...createTownPortalBeltState(), belt: [null, null] };
const corruptBefore = snap(corruptState);
const corruptRes = openTownPortal(corruptState, {
  portalId: 'a', dungeonId: 'd', floor: 1, x: 0, y: 0, turn: 0,
});
check('corrupt state rejected preserved', !corruptRes.ok
  && corruptRes.reason === 'corrupt_state' && snap(corruptState) === corruptBefore);
check('validate corrupt belt', !validateTownPortalBeltState(corruptState).ok);
check('validate null state', !validateTownPortalBeltState(null).ok);
check('validate NaN portal', !validateTownPortalBeltState({
  ...createTownPortalBeltState(),
  portal: {
    portalId: 'p', dungeonId: 'd', floor: 1, x: NaN, y: 0,
    createdTurn: 0, expiresTurn: null, status: 'open',
  },
}).ok);

// --- 벨트 ---
let belt = equipPotion(s0, { slot: 0, potionId: 'healing', count: 3 });
check('equip ok', belt.ok && belt.state.belt[0].count === 3);
check('equip input immutable', s0.belt[0] === null);
belt = equipPotion(belt.state, { slot: 0, potionId: 'healing', count: 4 });
check('same potion stacks', belt.ok && belt.state.belt[0].count === 7 && belt.overflow === 0);
belt = equipPotion(belt.state, { slot: 0, potionId: 'healing', count: 9 });
check('stack cap overflow returned', belt.ok
  && belt.state.belt[0].count === MAX_POTION_STACK && belt.overflow === 6);
const swapped = equipPotion(belt.state, { slot: 0, potionId: 'mana', count: 2 });
check('different potion replaces', swapped.ok && swapped.state.belt[0].potionId === 'mana'
  && swapped.replaced.potionId === 'healing' && swapped.replaced.count === MAX_POTION_STACK);

const fifth = equipPotion(s0, { slot: 4, potionId: 'healing' });
check('5th slot rejected', !fifth.ok && fifth.reason === 'invalid_slot' && fifth.state === s0);
check('negative slot rejected', !equipPotion(s0, { slot: -1, potionId: 'healing' }).ok);
check('unknown potion rejected',
  equipPotion(s0, { slot: 0, potionId: 'elixir' }).reason === 'unknown_potion');
check('count 0 rejected', equipPotion(s0, { slot: 0, potionId: 'healing', count: 0 }).reason === 'invalid_count');
check('count NaN rejected', !equipPotion(s0, { slot: 0, potionId: 'healing', count: NaN }).ok);
check('count frac rejected', !equipPotion(s0, { slot: 0, potionId: 'healing', count: 1.5 }).ok);

// 자동 장착 + 벨트 가득
let auto = createTownPortalBeltState();
for (const id of ['healing', 'mana', 'rejuvenation', 'minor_healing']) {
  auto = equipPotionAuto(auto, { potionId: id }).state;
}
check('auto fills 4 slots', auto.belt.every((s) => s !== null));
const beltFull = equipPotionAuto(auto, { potionId: 'greater_healing' });
check('5th potion belt_full', !beltFull.ok && beltFull.reason === 'belt_full'
  && beltFull.state === auto);
const autoStack = equipPotionAuto(auto, { potionId: 'mana', count: 2 });
check('auto stacks existing when full', autoStack.ok && autoStack.state.belt[1].count === 3);

// 단축키 매핑
check('hotkey mapping', slotForHotkey('1') === 0 && slotForHotkey('4') === 3
  && hotkeyForSlot(2) === '3');
check('bad hotkeys', slotForHotkey('5') === -1 && slotForHotkey('q') === -1
  && slotForHotkey(1) === -1 && hotkeyForSlot(4) === null);

// 소비 + 멱등 ID
let drink = equipPotion(s0, { slot: 1, potionId: 'healing', count: 2 }).state;
const drinkBefore = snap(drink);
const used = consumePotion(drink, { hotkey: '2', consumeId: 'c1' });
check('consume via hotkey', used.ok && used.slot === 1 && used.remaining === 1
  && used.effect.hp === POTIONS.healing.hp && used.effect.mp === 0);
check('consume input immutable', snap(drink) === drinkBefore);
const dupConsume = consumePotion(used.state, { hotkey: '2', consumeId: 'c1' });
check('duplicate consume blocked', !dupConsume.ok
  && dupConsume.reason === 'duplicate_consume' && dupConsume.state === used.state
  && dupConsume.state.belt[1].count === 1);
const used2 = consumePotion(used.state, { slot: 1, consumeId: 'c2' });
check('last potion empties slot', used2.ok && used2.state.belt[1] === null);
const emptyUse = consumePotion(used2.state, { slot: 1, consumeId: 'c3' });
check('empty slot consume rejected', !emptyUse.ok && emptyUse.reason === 'empty_slot');
const retryAfterEquip = consumePotion(
  equipPotion(used2.state, { slot: 1, potionId: 'mana' }).state,
  { slot: 1, consumeId: 'c3' },
);
check('failed consume id reusable', retryAfterEquip.ok
  && retryAfterEquip.effect.mp === POTIONS.mana.mp);
check('invalid hotkey consume', consumePotion(drink, { hotkey: '9', consumeId: 'x' }).reason === 'invalid_hotkey');
check('slot/hotkey mismatch', consumePotion(drink, { slot: 0, hotkey: '2', consumeId: 'x' }).reason === 'slot_hotkey_mismatch');
check('missing consume id', consumePotion(drink, { slot: 1 }).reason === 'invalid_consume_id');
check('invalid slot consume', consumePotion(drink, { slot: 7, consumeId: 'x' }).reason === 'invalid_slot');

const uneq = unequipPotion(drink, { slot: 1 });
check('unequip returns potion', uneq.ok && uneq.removed.count === 2
  && uneq.state.belt[1] === null);
check('unequip empty rejected', unequipPotion(s0, { slot: 0 }).reason === 'empty_slot');

// --- 감정 ---
const item = { id: 'sword-1', baseType: 'sword', rarity: 'magic', identified: false, itemLevel: 10 };
const itemBefore = snap(item);
const id1 = identifyItem(s0, item, seqRng([0, 0.5, 0.99, 0]), { silver: 100.25, costSilver: 12.5 });
check('identify ok', id1.ok && id1.item.identified === true
  && id1.item.prefix && id1.item.suffix);
check('identify deterministic affixes', id1.item.prefix.affixId === 'sturdy'
  && id1.item.suffix.affixId === 'of_the_fox');
check('identify fractional silver preserved', id1.silver === 87.75 && id1.chargedSilver === 12.5);
// 닷 보완: 센트 반올림 없이 소수 잔액 그대로 보존 (287.20896 - 18 = 269.20896)
const idExactSilver = identifyItem(s0,
  { id: 'sword-exact-silver', identified: false, itemLevel: 1 },
  seqRng([0, 0.5, 0.99, 0]), { silver: 287.20896, costSilver: 18 });
check('identify silver not rounded to cents', idExactSilver.ok
  && idExactSilver.silver === 269.20896 && idExactSilver.chargedSilver === 18);
check('identify item input immutable', snap(item) === itemBefore && s0.identifiedItems['sword-1'] === undefined);

// 결정론: 같은 RNG 수열 = 같은 결과
const id1b = identifyItem(s0, item, seqRng([0, 0.5, 0.99, 0]), { silver: 100.25, costSilver: 12.5 });
check('identify same rng same result', snap(id1b.item) === snap(id1.item));

// 멱등: 재감정 시 재추첨/재차감 없음 (RNG가 터져도, 은화가 없어도 기존 옵션 유지)
let rngCalls = 0;
const id2 = identifyItem(id1.state, item, () => { rngCalls += 1; return NaN; },
  { silver: 0, costSilver: 12.5 });
check('re-identify idempotent', id2.ok && id2.duplicate === true && rngCalls === 0
  && id2.chargedSilver === 0 && id2.silver === 0
  && snap(id2.item.prefix) === snap(id1.item.prefix)
  && snap(id2.item.suffix) === snap(id1.item.suffix));

// 저장/재로드 멱등: 상태를 JSON 왕복해도 레지스트리 유지
const reloaded = JSON.parse(snap(id1.state));
const id3 = identifyItem(reloaded, { ...item }, null, { silver: 5, costSilver: 12.5 });
check('identify idempotent after reload', id3.ok && id3.duplicate === true
  && id3.chargedSilver === 0 && snap(id3.item.prefix) === snap(id1.item.prefix));

// 이미 감정된 아이템 입력도 멱등 + 레지스트리 등록
const id4 = identifyItem(s0, id1.item, null, { silver: 1 });
check('already identified item idempotent', id4.ok && id4.duplicate === true
  && id4.chargedSilver === 0 && id4.state.identifiedItems['sword-1'] !== undefined);

// {next()} RNG 양쪽 지원
const objRng = { values: [0.2, 0.2, 0.2, 0.2], i: 0, next() { return this.values[this.i++]; } };
const idObj = identifyItem(s0, { id: 'ring-1', identified: false }, objRng);
check('object rng supported', idObj.ok && idObj.silver === null && idObj.chargedSilver === 0);

// invalid RNG: 누락/NaN/Infinity/범위밖/예외 — 무변경 거부
for (const [name, rng] of [
  ['missing', null],
  ['undefined', undefined],
  ['NaN', () => NaN],
  ['Infinity', () => Infinity],
  ['negative', () => -0.1],
  ['one', () => 1],
  ['throws', () => { throw new Error('boom'); }],
  ['mid-draw bad', seqRng([0.1, 0.1, NaN, 0.1])],
]) {
  const r = identifyItem(s0, { id: 'amulet-1', identified: false }, rng, { silver: 100 });
  check(`invalid rng: ${name}`, !r.ok && r.reason === 'invalid_rng' && r.state === s0);
}

// 은화 부족: 추첨 전에 거부(RNG 미소모), 무변경
let poorCalls = 0;
const poor = identifyItem(s0, { id: 'amulet-2', identified: false },
  () => { poorCalls += 1; return 0.5; }, { silver: 10.5, costSilver: 12.5 });
check('not enough silver', !poor.ok && poor.reason === 'not_enough_silver'
  && poor.state === s0 && poorCalls === 0);
check('negative silver rejected',
  identifyItem(s0, item, () => 0.5, { silver: -1 }).reason === 'invalid_input');
check('NaN cost rejected',
  identifyItem(s0, item, () => 0.5, { silver: 100, costSilver: NaN }).reason === 'invalid_input');
check('invalid item rejected', identifyItem(s0, null, () => 0.5).reason === 'invalid_item');
check('item without id rejected',
  identifyItem(s0, { identified: false }, () => 0.5).reason === 'invalid_item');
check('corrupt identified item rejected', identifyItem(s0,
  { id: 'x', identified: true, prefix: null, suffix: null }, () => 0.5).reason === 'corrupt_item');
check('identify corrupt state rejected',
  identifyItem(corruptState, item, () => 0.5).reason === 'corrupt_state');

// 서로 다른 아이템은 각자 감정됨
const other = identifyItem(id1.state, { id: 'sword-2', identified: false, itemLevel: 1 },
  seqRng([0.5, 0.5, 0.5, 0.5]));
check('different item identifies separately', other.ok && !other.duplicate
  && other.state.identifiedItems['sword-1'] !== undefined
  && other.state.identifiedItems['sword-2'] !== undefined);
check('final state valid', validateTownPortalBeltState(other.state).ok);

console.log(`rpg_town_portal_belt_test: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
