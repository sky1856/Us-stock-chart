// GGG8 세트 보너스 QA — node medieval-guild/qa/test_set_bonus_v48.js
import {
  SET_CATALOG, SET_TIER_PIECES, SET_ITEM_IDS, setItemIdFor, validateCatalog, validateSet, getSet, listSets, planSetBonus, planSwap,
  validateEquipmentIdMapping, resolveMainEquipmentId, mapMainEquippedToCanonical,
} from '../src/rpg/set_bonus_v48.js';

let pass = 0; let failCount = 0;
function check(name, cond) {
  if (cond) { pass++; } else { failCount++; console.log('FAIL', name); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const piece = (slot, setId) => ({ slot, itemId: `${setId}_${slot.toLowerCase()}`, setId });
const ashen = (slots) => slots.map((s) => piece(s, 'ashen_knight'));

// 카탈로그
check('catalog ok', validateCatalog().ok && validateCatalog().count === 8);
check('list all/class', listSets().length === 8 && listSets('mage').length === 2 && listSets('archer').length === 0);
check('getSet', getSet('wind_ranger').nameKo === '바람 궁수' && getSet('constructor') === null && getSet(123) === null);
check('catalog tamper', !validateCatalog(SET_CATALOG.map((s, i) => (i ? s : { ...s, minLevel: 1 }))).ok);
check('catalog dup', !validateCatalog([...SET_CATALOG.slice(1), SET_CATALOG[1]]).ok);
check('validateSet cape piece', !validateSet({ ...SET_CATALOG[0], pieces: ['cape', 'chest', 'helm'] }).ok);
check('validateSet paladin', !validateSet({ ...SET_CATALOG[0], classId: 'paladin' }).ok);
check('validateSet tier order', !validateSet({ ...SET_CATALOG[0], tiers: [...SET_CATALOG[0].tiers].reverse() }).ok);
check('validateSet bonus cap', !validateSet({ ...SET_CATALOG[0], tiers: [{ pieces: 2, labelKo: '과잉', bonus: { attackPct: 999 } }] }).ok);
check('validateSet english name', !validateSet({ ...SET_CATALOG[0], nameKo: 'Ashen' }).ok);

// 단계 활성화 2/3/5 누적
const two = planSetBonus({ classId: 'warrior', level: 20, equipped: ashen(['helm', 'chest']) });
check('2pc', two.ok && eq(two.bonus, { defensePct: 6, hpPct: 8 }) && eq(two.sets[0].activeTiers, [2]) && two.sets[0].nextTier === 3 && two.sets[0].piecesNeeded === 1);
const three = planSetBonus({ classId: 'warrior', level: 20, equipped: ashen(['helm', 'chest', 'shoulderL']) });
check('3pc cumulative', three.ok && eq(three.bonus, { attackPct: 5, defensePct: 12, hpPct: 8 }));
const five = planSetBonus({ classId: 'warrior', level: 20, equipped: ashen(['helm', 'chest', 'shoulderL', 'gauntletL', 'greaveL']) });
check('5pc', five.ok && eq(five.bonus, { attackPct: 15, defensePct: 12, hpPct: 20, lifestealPct: 3 }) && five.sets[0].nextTier === null);
const one = planSetBonus({ classId: 'warrior', level: 20, equipped: ashen(['helm']) });
check('1pc no bonus', one.ok && eq(one.bonus, {}) && one.sets[0].piecesNeeded === 1);
const none = planSetBonus({ classId: 'warrior', level: 20, equipped: [{ slot: 'chest', itemId: 'plain_chest', setId: null }, { slot: 'cape', itemId: 'plain_cape' }] });
check('non-set+cape ignored', none.ok && eq(none.bonus, {}) && none.sets.length === 0);

// 직업 불일치·레벨 게이트는 비활성(보너스 0, 사유 표기)
const mismatch = planSetBonus({ classId: 'mage', level: 20, equipped: ashen(['helm', 'chest']) });
check('class mismatch inactive', mismatch.ok && eq(mismatch.bonus, {}) && mismatch.sets[0].inactiveReason === 'class-mismatch');
const gated = planSetBonus({ classId: 'warrior', level: 5, equipped: ashen(['helm', 'chest']) });
check('level gate inactive', gated.ok && eq(gated.bonus, {}) && gated.sets[0].inactiveReason === 'level-gate');
check('level gate boundary', planSetBonus({ classId: 'warrior', level: 8, equipped: ashen(['helm', 'chest']) }).bonus.defensePct === 6);

// 두 세트 동시 + 상한 (전사 두 세트 5+? 슬롯 겹침 없이 2+3)
const mixed = planSetBonus({ classId: 'warrior', level: 20, equipped: [...ashen(['helm', 'shoulderL']), ...['belt', 'gauntletR', 'weaponR'].map((s) => piece(s, 'blood_warden'))] });
check('two sets', mixed.ok && mixed.sets.length === 2 && mixed.bonus.attackPct === 6 && mixed.bonus.critChancePct === 5);

// 위조/오염 입력 fail-closed
check('archer class', !planSetBonus({ classId: 'archer', level: 20, equipped: [] }).ok);
check('paladin class', !planSetBonus({ classId: 'paladin', level: 20, equipped: [] }).ok);
check('huge level', !planSetBonus({ classId: 'warrior', level: 1e250, equipped: [] }).ok);
check('max level num', !planSetBonus({ classId: 'warrior', level: Number.MAX_VALUE, equipped: [] }).ok);
check('duplicate slot', !planSetBonus({ classId: 'warrior', level: 20, equipped: ashen(['helm', 'helm']) }).ok);
check('forged piece slot', !planSetBonus({ classId: 'warrior', level: 20, equipped: [piece('belt', 'ashen_knight')] }).ok);
check('cape set piece', !planSetBonus({ classId: 'warrior', level: 20, equipped: [piece('cape', 'ashen_knight')] }).ok);
check('unknown set', !planSetBonus({ classId: 'warrior', level: 20, equipped: [piece('helm', 'no_such_set')] }).ok);
check('constructor set', !planSetBonus({ classId: 'warrior', level: 20, equipped: [{ slot: 'helm', itemId: 'x_item', setId: 'constructor' }] }).ok);
check('numeric itemId', !planSetBonus({ classId: 'warrior', level: 20, equipped: [{ slot: 'helm', itemId: 42, setId: 'ashen_knight' }] }).ok);
const sparse = []; sparse[1] = piece('helm', 'ashen_knight');
check('sparse equipped', !planSetBonus({ classId: 'warrior', level: 20, equipped: sparse }).ok);
let getterCalls = 0;
const evil = { classId: 'warrior', level: 20 };
Object.defineProperty(evil, 'equipped', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
check('throwing getter not run', !planSetBonus(evil).ok && getterCalls === 0);
const evilItem = { slot: 'helm', setId: 'ashen_knight' };
Object.defineProperty(evilItem, 'itemId', { enumerable: false, get() { getterCalls++; return 'x'; } });
check('non-enum getter not run', !planSetBonus({ classId: 'warrior', level: 20, equipped: [evilItem] }).ok && getterCalls === 0);
check('null input', !planSetBonus(null).ok && !planSwap(undefined).ok);

// 교체 미리보기: 2→3단계 획득 / 해제 시 상실 / 무변화
const gain = planSwap({ classId: 'warrior', level: 20, equipped: ashen(['helm', 'chest']), slot: 'shoulderL', item: piece('shoulderL', 'ashen_knight') });
check('swap gain tier', gain.ok && eq(gain.gainedTiers, ['ashen_knight:3']) && gain.delta.attackPct === 5 && gain.delta.defensePct === 6);
const lose = planSwap({ classId: 'warrior', level: 20, equipped: ashen(['helm', 'chest', 'shoulderL']), slot: 'shoulderL', item: null });
check('swap lose tier', lose.ok && eq(lose.lostTiers, ['ashen_knight:3']) && lose.delta.attackPct === -5);
const replace = planSwap({ classId: 'warrior', level: 20, equipped: ashen(['helm', 'chest']), slot: 'chest', item: { slot: 'chest', itemId: 'plain_chest', setId: null } });
check('swap to non-set', replace.ok && eq(replace.lostTiers, ['ashen_knight:2']) && eq(replace.after, {}));
check('swap forged item', !planSwap({ classId: 'warrior', level: 20, equipped: [], slot: 'belt', item: piece('belt', 'ashen_knight') }).ok);
check('swap bad slot', !planSwap({ classId: 'warrior', level: 20, equipped: [], slot: 'constructor', item: null }).ok);

// 결정론·입력 무변경
const input = { classId: 'ranger', level: 20, equipped: ['hair', 'chest', 'belt'].map((s) => piece(s, 'wind_ranger')) };
const beforeJson = JSON.stringify(input);
check('deterministic+immutable', eq(planSetBonus(input), planSetBonus(input)) && JSON.stringify(input) === beforeJson);

// 닷 보완: 단계 2/3/5 고정 + 미등록 itemId 거부
check('tier pieces canonical', eq([...SET_TIER_PIECES], [2, 3, 5]) && SET_CATALOG.every((x) => eq(x.tiers.map((t) => t.pieces), [2, 3, 5]) && x.pieces.length === 5));
check('validateSet tier 2/4/5 rejected', !validateSet({ ...SET_CATALOG[0], tiers: SET_CATALOG[0].tiers.map((t, i) => (i === 1 ? { ...t, pieces: 4 } : t)) }).ok);
check('validateSet tier missing rejected', !validateSet({ ...SET_CATALOG[0], tiers: SET_CATALOG[0].tiers.slice(0, 2) }).ok);
check('validateSet 6 pieces rejected', !validateSet({ ...SET_CATALOG[0], pieces: [...SET_CATALOG[0].pieces, 'belt'] }).ok);
check('set item registry', SET_ITEM_IDS.length === 40 && setItemIdFor('ashen_knight', 'shoulderL') === 'ashen_knight_shoulderl' && setItemIdFor('ashen_knight', 'belt') === null && setItemIdFor('constructor', 'helm') === null);
check('unregistered itemId rejected', !planSetBonus({ classId: 'warrior', level: 20, equipped: [{ slot: 'helm', itemId: 'foo_bar', setId: 'ashen_knight' }, piece('chest', 'ashen_knight')] }).ok);
check('other set itemId rejected', !planSetBonus({ classId: 'warrior', level: 20, equipped: [{ slot: 'chest', itemId: 'blood_warden_chest', setId: 'ashen_knight' }] }).ok);
check('canonical item without setId rejected', !planSetBonus({ classId: 'warrior', level: 20, equipped: [{ slot: 'helm', itemId: 'ashen_knight_helm', setId: null }] }).ok);
check('swap unregistered itemId rejected', !planSwap({ classId: 'warrior', level: 20, equipped: [], slot: 'helm', item: { itemId: 'foo_bar', setId: 'ashen_knight' } }).ok);
check('non-set plain item ok', planSetBonus({ classId: 'warrior', level: 20, equipped: [{ slot: 'helm', itemId: 'plain_helm', setId: null }] }).ok);

// 닷 보완: 본편 장비 ID 매핑 계약
const fullMapping = Object.fromEntries(SET_ITEM_IDS.map((id) => [id, `main_${id}`]));
check('mapping complete ok', validateEquipmentIdMapping(fullMapping).ok
  && validateEquipmentIdMapping(fullMapping).complete);
check('mapping incomplete rejected', !validateEquipmentIdMapping({ ashen_knight_helm: 'main_helm' }).ok
  && validateEquipmentIdMapping({ ashen_knight_helm: 'main_helm' }).unmapped.length === 39);
check('mapping partial allowed when not required',
  validateEquipmentIdMapping({ ashen_knight_helm: 'main_helm' }, { requireComplete: false }).ok);
check('mapping duplicate main id rejected',
  !validateEquipmentIdMapping({ ...fullMapping, ashen_knight_chest: fullMapping.ashen_knight_helm }).ok);
check('mapping unknown canonical rejected',
  !validateEquipmentIdMapping({ ...fullMapping, foo_bar: 'main_foo' }).ok);
check('resolve main equipment', resolveMainEquipmentId('main_ashen_knight_helm', fullMapping)?.setId === 'ashen_knight'
  && resolveMainEquipmentId('main_unknown', fullMapping) === null);
check('map main equipped to canonical + bonus', (() => {
  const m = mapMainEquippedToCanonical(
    ['main_ashen_knight_helm', 'main_ashen_knight_chest', 'main_ashen_knight_shoulderl'], fullMapping);
  if (!m.ok) return false;
  const r = planSetBonus({ classId: 'warrior', level: 20, equipped: m.equipped });
  return r.ok && r.sets[0].count === 3 && eq(r.sets[0].activeTiers, [2, 3]);
})());
check('map unmapped main id rejected', !mapMainEquippedToCanonical(['main_nope'], fullMapping).ok);

console.log(`QA ${pass} pass, ${failCount} fail`);
if (failCount) process.exit(1);
