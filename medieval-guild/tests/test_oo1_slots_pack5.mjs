// test_oo1_slots_pack5.mjs — OO1 장착 슬롯 확장 팩5 QA (MUSE).
import {
  VERIFICATION_LEVELS, SLOT_IDS, LEGACY_SLOT_IDS, EXPANSION_SLOT_IDS, ITEM_IDS,
  SET_BONUSES, listSlots, getSlot, getItem, listItems,
  validateItem, validateCatalog, validateLoadout,
  computeExpansionStats, planEquip, migrateLegacyLoadout,
} from '../src/rpg/equipment_slots_pack5.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.error(`FAIL: ${name}`); }
}
function throws(fn) { try { fn(); return false; } catch { return true; } }

// --- 카탈로그/슬롯 구조 ---
check('catalog ok', validateCatalog().ok === true);
check('10 slots', SLOT_IDS.length === 10);
check('legacy 6', LEGACY_SLOT_IDS.length === 6);
check('expansion 4', EXPANSION_SLOT_IDS.join(',') === 'cape,belt,charm,emblem');
check('8 items', ITEM_IDS.length === 8);
check('listSlots sorted by uiOrder', listSlots().every((s, i, a) => i === 0 || a[i - 1].uiOrder < s.uiOrder));
check('expansion sockets proposed', EXPANSION_SLOT_IDS.every((id) => getSlot(id).socketProposed === true));
check('unknown slot null', getSlot('ring') === null && getSlot(null) === null && getSlot(42) === null);
check('unknown item null', getItem('nope') === null && getItem(undefined) === null);
check('filter cape 2', listItems({ slot: 'cape' }).length === 2);
check('filter legendary 4', listItems({ rarity: 'legendary' }).length === 4);
check('filter set 4', listItems({ setId: 'ashen_oath' }).length === 4);
check('filter bad slot null', listItems({ slot: 'ring' }) === null);
check('filter unknown key null', listItems({ foo: 1 }) === null);
check('filter null null', listItems(null) === null);
check('filter array null', listItems([]) === null);
check('verification levels distinguish', VERIFICATION_LEVELS[0].verifiedByThisModule === true
  && VERIFICATION_LEVELS.slice(1).every((v) => v.verifiedByThisModule === false));

// 동결/복사: 반환값을 바꿔도 레지스트리 불변
const itemCopy = getItem('cape_ashen_oath');
check('item frozen', Object.isFrozen(itemCopy) && Object.isFrozen(itemCopy.stats));
check('mutate frozen throws or no-op', throws(() => { itemCopy.stats.def = 999; }) || itemCopy.stats.def === 11);
check('registry intact', getItem('cape_ashen_oath').stats.def === 11);

// --- validateItem 반례 ---
const good = JSON.parse(JSON.stringify(getItem('belt_salt_road')));
check('good item ok', validateItem(good).ok === true);
check('null item', validateItem(null).ok === false);
check('array item', validateItem([]).ok === false);
check('parts-like null stats', validateItem({ ...good, stats: null }).ok === false);
check('empty stats', validateItem({ ...good, stats: {} }).ok === false);
check('unknown stat', validateItem({ ...good, stats: { luck: 3 } }).ok === false);
check('stat not allowed in slot', validateItem({ ...good, stats: { atk: 3 } }).ok === false);
check('NaN stat', validateItem({ ...good, stats: { hp: NaN } }).ok === false);
check('Infinity stat', validateItem({ ...good, stats: { hp: Infinity } }).ok === false);
check('negative stat', validateItem({ ...good, stats: { hp: -5 } }).ok === false);
check('zero stat', validateItem({ ...good, stats: { hp: 0 } }).ok === false);
check('legacy slot rejected', validateItem({ ...good, slot: 'weapon' }).ok === false);
check('unknown slot rejected', validateItem({ ...good, slot: 'ring' }).ok === false);
check('socket mismatch', validateItem({ ...good, socketMeta: { ...good.socketMeta, socket: 'BackSocket' } }).ok === false);
check('emissive over 1', validateItem({ ...good, socketMeta: { ...good.socketMeta, emissive: 2 } }).ok === false);
check('emissive NaN', validateItem({ ...good, socketMeta: { ...good.socketMeta, emissive: NaN } }).ok === false);
check('unknown std code', validateItem({ ...good, socketMeta: { ...good.socketMeta, stdCode: 'PLASTIC' } }).ok === false);
check('unknown key', validateItem({ ...good, hack: true }).ok === false);
check('polluted key', validateItem(JSON.parse('{"__proto__":{"x":1}}')).ok === false);
check('bad rarity', validateItem({ ...good, rarity: 'mythic' }).ok === false);
check('bad itemLv', validateItem({ ...good, itemLv: 0 }).ok === false);
check('fractional itemLv', validateItem({ ...good, itemLv: 1.5 }).ok === false);

// --- validateLoadout 반례 ---
check('empty loadout ok', validateLoadout({}).ok === true);
check('null loadout', validateLoadout(null).ok === false);
check('array loadout', validateLoadout([]).ok === false);
check('unknown slot key', validateLoadout({ ring: 'cape_salt_road' }).ok === false);
check('slot mismatch', validateLoadout({ belt: 'cape_salt_road' }).ok === false);
check('pack5 item in legacy slot', validateLoadout({ weapon: 'cape_salt_road' }).ok === false);
check('unknown expansion item', validateLoadout({ cape: 'cape_unknown' }).ok === false);
check('duplicate item', validateLoadout({ cape: 'cape_salt_road', belt: 'cape_salt_road' }).ok === false);
check('non-string item', validateLoadout({ cape: 42 }).ok === false);
check('null item id in object value ok as empty', validateLoadout({ cape: null }).ok === true);
check('legacy item id allowed', validateLoadout({ weapon: 'iron_sword' }).ok === true);
check('polluted loadout', validateLoadout(JSON.parse('{"__proto__":{}}')).ok === false);

// --- 스탯 합산/세트 보너스 ---
const empty = computeExpansionStats({});
check('empty stats zero', empty !== null && Object.keys(empty.totals).length === 0 && empty.appliedTiers.length === 0);
const twoSalt = computeExpansionStats({ cape: 'cape_salt_road', belt: 'belt_salt_road' });
check('2pc salt tier', twoSalt.appliedTiers.length === 1 && twoSalt.appliedTiers[0].pieces === 2);
check('2pc move total', twoSalt.totals.movePct === 3 + 4);
check('2pc gold total', twoSalt.totals.goldPct === 4 + 5);
const fourAshen = computeExpansionStats({
  cape: 'cape_ashen_oath', belt: 'belt_ashen_oath',
  charm: 'charm_ashen_oath', emblem: 'emblem_ashen_oath',
});
check('4pc both tiers', fourAshen.appliedTiers.length === 2);
check('4pc atk total', fourAshen.totals.atk === 12 + 8 + 14);
check('4pc hp total', fourAshen.totals.hp === 55 + 40);
const mixed = computeExpansionStats({ cape: 'cape_salt_road', belt: 'belt_ashen_oath' });
check('mixed sets no tier', mixed.appliedTiers.length === 0);
check('invalid loadout stats null', computeExpansionStats({ cape: 'belt_salt_road' }) === null);
check('null loadout stats null', computeExpansionStats(null) === null);
// 같은 아이템 중복으로 세트 부풀리기 차단
check('dup set inflation blocked', computeExpansionStats({
  cape: 'cape_ashen_oath', belt: 'cape_ashen_oath',
  charm: 'cape_ashen_oath', emblem: 'cape_ashen_oath',
}) === null);

// --- planEquip ---
const plan1 = planEquip({}, 'cape_salt_road');
check('plan equip empty', plan1 !== null && plan1.slot === 'cape' && plan1.replacedItemId === null);
const plan2 = planEquip({ cape: 'cape_salt_road' }, 'cape_ashen_oath');
check('plan replace', plan2 !== null && plan2.replacedItemId === 'cape_salt_road'
  && plan2.nextLoadout.cape === 'cape_ashen_oath');
check('plan already equipped null', planEquip({ cape: 'cape_salt_road' }, 'cape_salt_road') === null);
check('plan unknown item null', planEquip({}, 'nope') === null);
check('plan invalid loadout null', planEquip({ ring: 'x' }, 'cape_salt_road') === null);
check('plan null loadout null', planEquip(null, 'cape_salt_road') === null);

// --- 마이그레이션 ---
const migrated = migrateLegacyLoadout({ weapon: 'iron_sword', helm: 'iron_helm' });
check('migrate preserves', migrated !== null && migrated.weapon === 'iron_sword' && migrated.helm === 'iron_helm');
check('migrate adds expansion nulls', EXPANSION_SLOT_IDS.every((id) => migrated[id] === null));
check('migrate 10 keys', Object.keys(migrated).length === 10);
check('migrate empty ok', migrateLegacyLoadout({}) !== null);
check('migrate unknown key null', migrateLegacyLoadout({ ring: 'gold_ring' }) === null);
check('migrate expansion key null', migrateLegacyLoadout({ cape: 'cape_salt_road' }) === null);
check('migrate pack5 item null', migrateLegacyLoadout({ weapon: 'cape_salt_road' }) === null);
check('migrate duplicate null', migrateLegacyLoadout({ weapon: 'iron_sword', offhand: 'iron_sword' }) === null);
check('migrate non-string null', migrateLegacyLoadout({ weapon: 42 }) === null);
check('migrate null null', migrateLegacyLoadout(null) === null);
check('migrate array null', migrateLegacyLoadout([]) === null);
check('migrated loadout validates', validateLoadout(migrated).ok === true);

// 세트 정의 자체 정합
for (const setId of Object.keys(SET_BONUSES)) {
  check(`set ${setId} tiers ascending`,
    SET_BONUSES[setId].tiers[0].pieces < SET_BONUSES[setId].tiers[1].pieces);
}

console.log(`OO1 QA: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
