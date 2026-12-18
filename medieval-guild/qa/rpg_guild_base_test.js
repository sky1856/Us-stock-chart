// 길드 거점 순수 모듈 테스트 — node qa/rpg_guild_base_test.js (ESM)
// 닷 반례 핵심: 최대 초과·은화/선행/레벨 미달·잘못된 입력이면 무변경
// (입력 base 같은 참조 반환 + 은화 미차감).
import {
  FACILITIES, getFacility, MAX_FACILITY_LEVEL, createGuildBase, normalizeBase,
  facilityLevel, upgradeQuote, canUpgrade, upgradeFacility, guildBuffs, drawRng,
  MAX_PARTY_SIZE, mercenaryRosterSlots, partyLimit, validatePartySelection,
} from '../src/rpg/guild_base.js';

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; } else { fail++; console.log('FAIL:', name); }
}
const deepFreeze = o => { Object.values(o).forEach(v => { if (v && typeof v === 'object') deepFreeze(v); }); return Object.freeze(o); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 시설 구성: 5시설, 각 5단계, 비용·레벨 단조 증가, 선행은 실재 시설만
check('5 facilities', FACILITIES.length === 5
  && ['smithy', 'alchemy', 'tavern', 'warehouse', 'exchange'].every(id => getFacility(id)));
check('names', eq(FACILITIES.map(f => f.name), ['대장간', '연금술소', '선술집', '길드창고', '거래소']));
check('unknown facility null', getFacility('nope') === null && getFacility(null) === null);
check('each 5 tiers frozen', FACILITIES.every(f => f.tiers.length === MAX_FACILITY_LEVEL && Object.isFrozen(f.tiers)));
check('cost/guildLevel strictly increasing', FACILITIES.every(f =>
  f.tiers.every((t, i) => i === 0 || (t.cost > f.tiers[i - 1].cost && t.guildLevel > f.tiers[i - 1].guildLevel))));
check('prereqs reference real facilities, never self', FACILITIES.every(f =>
  f.tiers.every(t => !t.requires || (getFacility(t.requires.id) && t.requires.id !== f.id
    && t.requires.level >= 1 && t.requires.level <= MAX_FACILITY_LEVEL))));

// 초기 상태/정규화
check('createGuildBase all zero', eq(createGuildBase(),
  { smithy: 0, alchemy: 0, tavern: 0, warehouse: 0, exchange: 0 }));
check('normalize clamps and drops unknown keys',
  eq(normalizeBase({ smithy: 99, alchemy: -2, tavern: 2.7, warehouse: '3', hack: 5 }),
    { smithy: 5, alchemy: 0, tavern: 2, warehouse: 0, exchange: 0 }));
check('normalize invalid input -> empty base', eq(normalizeBase(null), createGuildBase())
  && eq(normalizeBase('x'), createGuildBase()) && eq(normalizeBase([1, 2]), createGuildBase()));
check('facilityLevel invalid -> 0', facilityLevel(null, 'smithy') === 0
  && facilityLevel({ smithy: NaN }, 'smithy') === 0 && facilityLevel({ smithy: 3 }, 'nope') === 0);

// 업그레이드 성공: 새 객체, 정확한 차감, 입력 불변(frozen에서도 동작)
{
  const base = deepFreeze(createGuildBase());
  const r = upgradeFacility(base, 'smithy', { guildLevel: 1, silver: 500 });
  check('upgrade ok', r.ok && r.base.smithy === 1 && r.silver === 300);
  check('upgrade new object, input intact', r.base !== base && eq(base, createGuildBase()));
  check('quote details', r.quote.cost === 200 && r.quote.fromLevel === 0 && r.quote.toLevel === 1
    && r.quote.requiredGuildLevel === 1 && r.quote.requires === null);
  check('canUpgrade true', canUpgrade(base, 'tavern', { guildLevel: 1, silver: 150 }));
}

// 닷 반례 1: 최대 단계 초과 — 무변경
{
  const base = deepFreeze({ smithy: 5, alchemy: 5, tavern: 5, warehouse: 5, exchange: 5 });
  const r = upgradeFacility(base, 'smithy', { guildLevel: 99, silver: 999999 });
  check('max level not ok', !r.ok && r.reason === 'max_level');
  check('max level same ref, silver intact', r.base === base && r.silver === 999999);
  // 단계 값이 5를 넘어 저장돼 있어도 최대 취급(정규화 캡)
  check('over-max stored level treated as max',
    upgradeFacility({ smithy: 9 }, 'smithy', { guildLevel: 99, silver: 9999 }).reason === 'max_level');
}

// 닷 반례 2: 은화 미달 — 무변경 + 부족분 보고
{
  const base = deepFreeze(createGuildBase());
  const r = upgradeFacility(base, 'smithy', { guildLevel: 5, silver: 199 });
  check('silver short not ok', !r.ok && r.reason === 'not_enough_silver' && r.quote.missingSilver === 1);
  check('silver short same ref, no deduction', r.base === base && r.silver === 199 && eq(base, createGuildBase()));
}

// 닷 반례 3: 선행 미달 — 무변경 (연금술소 1단계는 대장간 1단계 필요)
{
  const base = deepFreeze(createGuildBase());
  const r = upgradeFacility(base, 'alchemy', { guildLevel: 10, silver: 9999 });
  check('prereq not met', !r.ok && r.reason === 'prerequisite_not_met'
    && eq(r.quote.requires, { id: 'smithy', level: 1 }));
  check('prereq same ref, silver intact', r.base === base && r.silver === 9999);
  const ok = upgradeFacility({ ...createGuildBase(), smithy: 1 }, 'alchemy', { guildLevel: 10, silver: 9999 });
  check('prereq met upgrades', ok.ok && ok.base.alchemy === 1 && ok.silver === 9999 - 250);
}

// 닷 반례 4: 길드 레벨 미달 — 무변경
{
  const base = deepFreeze(createGuildBase());
  const r = upgradeFacility(base, 'exchange', { guildLevel: 1, silver: 9999 });
  check('guild level too low', !r.ok && r.reason === 'guild_level_too_low' && r.quote.requiredGuildLevel === 2);
  check('guild level same ref', r.base === base && r.silver === 9999);
}

// 닷 반례 5: 잘못된 입력 — 전부 무변경(같은 참조)
{
  const base = deepFreeze(createGuildBase());
  const ctx = { guildLevel: 10, silver: 9999 };
  check('unknown facility no change', (() => { const r = upgradeFacility(base, 'nope', ctx); return !r.ok && r.reason === 'unknown_facility' && r.base === base && r.silver === 9999; })());
  check('null id no change', upgradeFacility(base, null, ctx).base === base);
  check('NaN silver invalid', (() => { const r = upgradeFacility(base, 'smithy', { guildLevel: 10, silver: NaN }); return !r.ok && r.reason === 'invalid_input' && r.base === base; })());
  check('negative silver invalid', upgradeFacility(base, 'smithy', { guildLevel: 10, silver: -5 }).reason === 'invalid_input');
  check('string silver invalid', upgradeFacility(base, 'smithy', { guildLevel: 10, silver: '9999' }).reason === 'invalid_input');
  check('missing ctx invalid', upgradeFacility(base, 'smithy').reason === 'invalid_input'
    && upgradeFacility(base, 'smithy', null).base === base);
  check('null base invalid, returned as-is', (() => { const r = upgradeFacility(null, 'smithy', ctx); return !r.ok && r.reason === 'invalid_input' && r.base === null; })());
  check('array base invalid', upgradeFacility([1], 'smithy', ctx).reason === 'invalid_input');
  check('quote invalid mirrors', upgradeQuote(base, 'smithy', {}).reason === 'invalid_input'
    && upgradeQuote(base, 'nope', ctx).reason === 'unknown_facility');
}

// 연속 업그레이드: 선행 체인 따라 전 시설 5단계까지 도달 가능(순환 없음 증명)
{
  let base = createGuildBase();
  let silver = 1000000;
  const ctx = () => ({ guildLevel: 99, silver });
  let guard = 0;
  while (FACILITIES.some(f => facilityLevel(base, f.id) < MAX_FACILITY_LEVEL) && guard++ < 100) {
    for (const f of FACILITIES) {
      const r = upgradeFacility(base, f.id, ctx());
      if (r.ok) { base = r.base; silver = r.silver; }
    }
  }
  check('all facilities reach max via prereq chain',
    FACILITIES.every(f => base[f.id] === MAX_FACILITY_LEVEL));
  const totalCost = FACILITIES.reduce((s, f) => s + f.tiers.reduce((a, t) => a + t.cost, 0), 0);
  check('total silver deducted exactly', silver === 1000000 - totalCost);
}

// 영구버프 합산: 0단계=0, 부분 단계, 만렙 합계
check('buffs zero at start', eq(guildBuffs(createGuildBase()),
  { craftDiscountPct: 0, potionPotencyPct: 0, mercenarySlots: 0, storageSlots: 0, dropBonusPct: 0, mercenaryRosterSlots: 0, partyMax: 5 }));
check('buffs partial sum', eq(guildBuffs({ smithy: 2, alchemy: 1, tavern: 3, warehouse: 2, exchange: 1 }),
  { craftDiscountPct: 0.08, potionPotencyPct: 0.06, mercenarySlots: 3, storageSlots: 20, dropBonusPct: 0.03, mercenaryRosterSlots: 3, partyMax: 5 }));
check('buffs max sum', eq(guildBuffs({ smithy: 5, alchemy: 5, tavern: 5, warehouse: 5, exchange: 5 }),
  { craftDiscountPct: 0.2, potionPotencyPct: 0.3, mercenarySlots: 5, storageSlots: 50, dropBonusPct: 0.15, mercenaryRosterSlots: 5, partyMax: 5 }));
check('buffs invalid input zero', eq(guildBuffs(null), guildBuffs(createGuildBase()))
  && guildBuffs({ smithy: 99 }).craftDiscountPct === 0.2);

// RNG 양쪽 호환
check('drawRng function/object/invalid',
  drawRng(() => 0.5) === 0.5 && drawRng({ next: () => 0.25 }) === 0.25
  && drawRng(null) === 0 && drawRng(() => NaN) === 0 && drawRng(() => 2) === 0.999999);

// 닷 반례: 선술집 고용 슬롯이 출전 파티 최대 5인을 바꾸지 않는다
check('tavern roster slots do not raise party max', (() => {
  const maxBase = { smithy: 5, alchemy: 5, tavern: 5, warehouse: 5, exchange: 5 };
  return MAX_PARTY_SIZE === 5 && partyLimit(maxBase) === 5
    && mercenaryRosterSlots(maxBase) === 5 && guildBuffs(maxBase).partyMax === 5
    && validatePartySelection(['a','b','c','d','e'], maxBase).ok
    && validatePartySelection(['a','b','c','d','e','f'], maxBase).reason === 'party_full'
    && validatePartySelection(['a','a'], maxBase).ok === false;
})());

console.log(`guild_base: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
