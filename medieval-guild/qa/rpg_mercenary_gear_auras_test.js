// mercenary_gear_auras.js 단위 테스트 (MUSE) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_mercenary_gear_auras_test.js
import {
  AURAS, MERCENARY_SLOTS, MERCENARY_GEAR, MERCENARY_TEMPLATES,
  MERCENARY_SOURCE, MAX_AURA_LEVEL,
  getAura, getMercenaryGear, getMercenaryTemplate, mercenaryGearBySlot,
  auraLevelFor, auraBuffAt, hireCost, reviveCost, mercenaryBaseStats,
  createMercenaryState, validateMercenaryState, validateMercenaryData,
  hireMercenary, fireMercenary, levelUpMercenary, setAuraActive,
  addOwnedGear, equipMercenaryGear, unequipMercenaryGear,
  mercenaryGearStats, mercenaryStatBreakdown, partyAuraBuff,
  killMercenary, reviveMercenary, rollHireOffer, drawRng, createRng, formatSilverDisplay,
} from '../src/rpg/mercenary_gear_auras.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const deepFreeze = (o) => {
  if (o && typeof o === 'object') { Object.values(o).forEach(deepFreeze); Object.freeze(o); }
  return o;
};
const snap = (o) => JSON.stringify(o);

// 데이터 무결성
check('data valid', validateMercenaryData().length === 0);
check('auras 4', AURAS.length === 4
  && ['guardian', 'valor', 'meditation', 'flame'].every((id) => getAura(id)));
check('aura names', ['수호', '용맹', '명상', '화염'].every((n) => AURAS.some((a) => a.name === n)));
check('slots 3', MERCENARY_SLOTS.length === 3
  && ['helm', 'armor', 'weapon'].every((s) => mercenaryGearBySlot(s).length >= 1));
check('gear source tag', MERCENARY_GEAR.every((it) => it.source === MERCENARY_SOURCE
  && it.id.startsWith('mg_')));
check('templates cover auras', AURAS.every((a) => MERCENARY_TEMPLATES.some((t) => t.auraId === a.id)));
check('unknown lookups null', getAura('nope') === null && getMercenaryGear('nope') === null
  && getMercenaryTemplate('nope') === null);
// 외부 모듈 장비는 전용 카탈로그에 없음 (이중 가산 방지)
check('foreign gear not in catalog', getMercenaryGear('w_rusty_sword') === null
  && getMercenaryGear('a_chainmail') === null);

// 비용/레벨 규칙
check('hireCost level scaling', hireCost('merc_guardian', 1) === 180
  && hireCost('merc_guardian', 3) === 205);
check('hireCost invalid null', hireCost('nope', 1) === null && hireCost('merc_guardian', NaN) === null
  && hireCost('merc_guardian', 0) === null && hireCost('merc_guardian', -2) === null
  && hireCost('merc_guardian', 1.5) === null && hireCost('merc_guardian', 999) === null);
check('reviveCost level proportional', reviveCost(1) === 39 && reviveCost(10) === 300
  && reviveCost(20) > reviveCost(10));
check('reviveCost invalid null', reviveCost(NaN) === null && reviveCost(0) === null
  && reviveCost(-1) === null && reviveCost('3') === null);
check('auraLevelFor', auraLevelFor(1) === 1 && auraLevelFor(2) === 1 && auraLevelFor(3) === 2
  && auraLevelFor(50) === MAX_AURA_LEVEL && auraLevelFor(0) === 0 && auraLevelFor(NaN) === 0);
check('auraBuffAt scaling+cap', auraBuffAt('valor', 10).atkPct === 0.2
  && auraBuffAt('valor', 999).atkPct === auraBuffAt('valor', MAX_AURA_LEVEL).atkPct);
check('auraBuffAt invalid empty', Object.keys(auraBuffAt('nope', 5)).length === 0
  && Object.keys(auraBuffAt('valor', NaN)).length === 0
  && Object.keys(auraBuffAt('valor', -1)).length === 0);
check('base stats growth', mercenaryBaseStats('merc_guardian', 1).hp === 140
  && mercenaryBaseStats('merc_guardian', 11).hp === 280
  && mercenaryBaseStats('nope', 1) === null && mercenaryBaseStats('merc_guardian', NaN) === null);

// 고용
let s = createMercenaryState({ silver: 500.74 });
check('create state', s.silver === 500.74 && s.mercenary === null
  && validateMercenaryState(s).length === 0);
check('create contaminated opts sanitized', createMercenaryState({ silver: NaN }).silver === 0
  && createMercenaryState(null).silver === 0
  && createMercenaryState({ silver: -5 }).silver === 0
  && createMercenaryState({ ownedGear: ['mg_helm_iron', 'mg_helm_iron', 'w_rusty_sword', 42] })
    .ownedGear.join() === 'mg_helm_iron');
const beforeHire = snap(s);
const hired = hireMercenary(deepFreeze(s), 'merc_guardian', { level: 3 });
check('hire ok + fractional silver preserved', hired.ok && hired.cost === 205
  && hired.state.silver === 295.74 && hired.state.mercenary.level === 3
  && hired.state.mercenary.alive === true && hired.state.mercenary.auraId === 'guardian');
check('hire input immutable', snap(s) === beforeHire);
s = hired.state;
check('duplicate hire rejected unchanged', (() => {
  const r = hireMercenary(s, 'merc_valor');
  return !r.ok && r.reason === 'already_hired' && r.state === s;
})());
check('hire unknown/insufficient/invalid rejected', (() => {
  const poor = createMercenaryState({ silver: 10.5 });
  return hireMercenary(poor, 'nope').reason === 'unknown_template'
    && hireMercenary(poor, 'merc_guardian').reason === 'insufficient_silver'
    && hireMercenary(poor, 'merc_guardian', { level: NaN }).reason === 'invalid_level'
    && hireMercenary(poor, 'merc_guardian', { level: -1 }).reason === 'invalid_level'
    && poor.silver === 10.5 && poor.mercenary === null;
})());

// 장비 보유/장착/해제/합산
check('add owned foreign rejected', addOwnedGear(s, 'w_rusty_sword').reason === 'foreign_or_unknown_gear'
  && addOwnedGear(s, null).ok === false && addOwnedGear(s, 42).ok === false);
for (const id of ['mg_helm_iron', 'mg_helm_salt', 'mg_armor_chain', 'mg_weapon_halberd']) {
  const r = addOwnedGear(s, id); check(`add owned ${id}`, r.ok); s = r.state;
}
check('duplicate owned rejected', addOwnedGear(s, 'mg_helm_iron').reason === 'already_owned');
check('equip unowned no increase', (() => {
  const r = equipMercenaryGear(s, 'mg_weapon_saltbrand'); // 미보유
  return !r.ok && r.reason === 'not_owned' && r.state === s
    && mercenaryGearStats(s).stats.atk === 0;
})());
let r = equipMercenaryGear(deepFreeze(s), 'mg_helm_iron');
check('equip helm', r.ok && r.slot === 'helm' && r.replaced === null); s = r.state;
check('duplicate equip rejected no increase', (() => {
  const d = equipMercenaryGear(s, 'mg_helm_iron');
  return !d.ok && d.reason === 'already_equipped'
    && mercenaryGearStats(s).stats.def === 4;
})());
r = equipMercenaryGear(s, 'mg_helm_salt'); // 같은 부위 교체
check('same slot replace, no double count', r.ok && r.replaced === 'mg_helm_iron'
  && mercenaryGearStats(r.state).stats.def === 7
  && mercenaryGearStats(r.state).stats.hp === 45
  && r.state.ownedGear.includes('mg_helm_iron')); s = r.state;
s = equipMercenaryGear(s, 'mg_armor_chain').state;
s = equipMercenaryGear(s, 'mg_weapon_halberd').state;
const gs = mercenaryGearStats(s);
check('gear stats sum 3 slots', gs.source === MERCENARY_SOURCE
  && gs.stats.def === 13 && gs.stats.hp === 80 && gs.stats.atk === 8
  && gs.stats.speed === -2 && gs.stats.mp === 10
  && gs.bySlot.helm === 'mg_helm_salt' && gs.bySlot.weapon === 'mg_weapon_halberd');
check('equip foreign rejected', equipMercenaryGear(s, 'a_plate_cuirass').reason === 'foreign_or_unknown_gear');
r = unequipMercenaryGear(s, 'weapon');
check('unequip keeps owned', r.ok && r.removed === 'mg_weapon_halberd'
  && r.state.ownedGear.includes('mg_weapon_halberd')
  && mercenaryGearStats(r.state).stats.atk === 0); s = r.state;
check('unequip empty/unknown slot rejected', unequipMercenaryGear(s, 'weapon').reason === 'slot_empty'
  && unequipMercenaryGear(s, 'ring').reason === 'unknown_slot'
  && unequipMercenaryGear(s, null).ok === false);
s = equipMercenaryGear(s, 'mg_weapon_halberd').state;
const bd = mercenaryStatBreakdown(s);
check('breakdown sources + total', bd.base.source === 'mercenary_base'
  && bd.gear.source === MERCENARY_SOURCE
  && bd.total.def === bd.base.stats.def + bd.gear.stats.def
  && bd.total.hp === bd.base.stats.hp + bd.gear.stats.hp);
// 오염 상태: 같은 장비가 두 슬롯에 있어도 한 번만 합산, 외부 장비는 무증가
check('contaminated gear sum dedupes/ignores foreign', (() => {
  const dirty = JSON.parse(snap(s));
  dirty.gear.armor = 'mg_helm_salt'; // 부위 불일치 + 중복
  dirty.gear.weapon = 'w_saltbrand'; // 외부 장비
  const g = mercenaryGearStats(dirty);
  return g.stats.def === 7 && g.stats.atk === 0
    && validateMercenaryState(dirty).length > 0;
})());
check('gear stats contaminated input no throw', mercenaryGearStats(null).stats.atk === 0
  && mercenaryGearStats({ gear: 'x' }).stats.def === 0
  && mercenaryGearStats(undefined).source === MERCENARY_SOURCE);

// 오라 파티 버프: 중복은 최고 레벨만, 다른 오라는 합산, 비활성/사망 제외
const guardianLv3 = s; // 수호, 용병 레벨 3 → 오라 2
let other = hireMercenary(createMercenaryState({ silver: 9999 }), 'merc_guardian', { level: 11 }).state;
let valor = hireMercenary(createMercenaryState({ silver: 9999 }), 'merc_valor', { level: 5 }).state;
const party = partyAuraBuff([guardianLv3, other, valor]);
check('aura duplicate highest only', party.activeAuras.filter((a) => a.auraId === 'guardian').length === 1
  && party.activeAuras.find((a) => a.auraId === 'guardian').level === 6
  && party.buffs.def === 6 && party.buffs.defPct === 0.09);
check('aura different stack', party.buffs.atkPct === 0.06 && party.source === 'mercenary_aura');
check('aura single state input', partyAuraBuff(valor).buffs.atkPct === 0.06);
const inactive = setAuraActive(valor, false);
check('setAuraActive + inactive excluded', inactive.ok
  && partyAuraBuff([inactive.state]).activeAuras.length === 0
  && setAuraActive(inactive.state, false).reason === 'already_in_state'
  && setAuraActive(valor, 'yes').reason === 'invalid_active');
const deadValor = killMercenary(valor).state;
check('dead aura excluded', partyAuraBuff([deadValor]).activeAuras.length === 0);
check('aura contaminated members skipped', (() => {
  const p = partyAuraBuff([null, 42, 'x', { mercenary: { auraId: 'valor', alive: true, auraActive: true, level: NaN } },
    { auraId: 'flame', templateId: 'merc_guardian', alive: true, auraActive: true, level: 10 }, valor]);
  return p.activeAuras.length === 1 && p.buffs.atkPct === 0.06;
})());
check('meditation/flame buffs', (() => {
  const med = hireMercenary(createMercenaryState({ silver: 9999 }), 'merc_meditation', { level: 9 }).state;
  const fl = hireMercenary(createMercenaryState({ silver: 9999 }), 'merc_flame', { level: 9 }).state;
  const p = partyAuraBuff([med, fl]);
  return p.buffs.mpRegen === 2.5 && p.buffs.fireDmg === 10 && p.buffs.fireResist === 0.05;
})());

// 레벨업
r = levelUpMercenary(s, 2);
check('level up + aura level', r.ok && r.level === 5 && r.auraLevel === 3); s = r.state;
check('level up invalid rejected', levelUpMercenary(s, NaN).ok === false
  && levelUpMercenary(s, 0).ok === false && levelUpMercenary(s, -1).ok === false
  && levelUpMercenary(s, 999).reason === 'level_cap'
  && levelUpMercenary(createMercenaryState({}), 1).reason === 'no_mercenary');

// 사망 / 부활 / 원장
check('revive while alive rejected', reviveMercenary(s).reason === 'already_alive');
const silverBeforeDeath = s.silver;
r = killMercenary(deepFreeze(s));
check('kill ok', r.ok && r.deathId === 'death-1' && r.state.mercenary.alive === false
  && r.state.silver === silverBeforeDeath); s = r.state;
check('double kill rejected', killMercenary(s).reason === 'already_dead');
check('equip/levelup while dead rejected', equipMercenaryGear(s, 'mg_helm_iron').reason === 'mercenary_dead'
  && levelUpMercenary(s, 1).reason === 'mercenary_dead');
check('dead aura off in party', partyAuraBuff([s]).activeAuras.length === 0);
const cost5 = reviveCost(5); // 25+62.5+37.5=125
r = reviveMercenary(deepFreeze(s));
check('revive ok fractional silver + ledger', r.ok && r.cost === cost5
  && r.state.silver === silverBeforeDeath - cost5
  && String(r.state.silver).endsWith('.74')
  && r.state.mercenary.alive === true && r.state.mercenary.deathId === null
  && r.state.reviveLedger.join() === 'death-1'); s = r.state;
check('same death re-revive blocked (alive)', reviveMercenary(s).reason === 'already_alive');
check('same death re-revive blocked (ledger, contaminated)', (() => {
  const dirty = JSON.parse(snap(s));
  dirty.mercenary.alive = false; dirty.mercenary.deathId = 'death-1'; // 이미 부활한 사망
  const rr = reviveMercenary(dirty);
  return !rr.ok && rr.reason === 'already_revived' && rr.state === dirty
    && dirty.silver === s.silver;
})());
check('death id reuse rejected', killMercenary(s, 'death-1').reason === 'death_id_reused'
  && killMercenary(s, '').ok === false && killMercenary(s, 42).ok === false);
check('revive insufficient silver unchanged', (() => {
  let poor = hireMercenary(createMercenaryState({ silver: 200.25 }), 'merc_flame', { level: 1 }).state;
  poor = killMercenary(poor).state; // 잔액 -39.75? 고용 240 > 200 이면 고용 실패하므로 아래에서 재확인
  return poor.mercenary === null || reviveMercenary(poor).ok === false;
})());
check('revive insufficient exact', (() => {
  let st = hireMercenary(createMercenaryState({ silver: 240.5 }), 'merc_flame', { level: 1 }).state;
  st = killMercenary(st).state; // 잔액 0.5, 부활 39 필요
  const rr = reviveMercenary(st);
  return !rr.ok && rr.reason === 'insufficient_silver' && rr.state === st && st.silver === 0.5;
})());
// 두 번째 사망은 새 deathId로 다시 부활 가능
s = killMercenary(s).state;
check('second death new id', s.mercenary.deathId === 'death-2');
r = reviveMercenary(s);
check('second revive ok ledger grows', r.ok && r.state.reviveLedger.join() === 'death-1,death-2');
s = r.state;

// 해고 정리
const silverBeforeFire = s.silver;
r = fireMercenary(deepFreeze(s));
check('fire cleanup', r.ok && r.state.mercenary === null
  && r.state.gear.helm === null && r.state.gear.armor === null && r.state.gear.weapon === null
  && r.returnedGear.length === 3
  && r.state.ownedGear.includes('mg_helm_salt')
  && r.state.silver === silverBeforeFire
  && r.state.reviveLedger.join() === 'death-1,death-2'
  && partyAuraBuff([r.state]).activeAuras.length === 0);
s = r.state;
check('fire without mercenary rejected', fireMercenary(s).reason === 'no_mercenary');
check('equip without mercenary rejected', equipMercenaryGear(s, 'mg_helm_iron').reason === 'no_mercenary');
s = { ...s, silver: s.silver + 500 }; // 통합 측 은화 지급 가정
r = hireMercenary(s, 'merc_meditation', { level: 1 });
check('rehire after fire + gear still owned', r.ok
  && equipMercenaryGear(r.state, 'mg_helm_iron').ok);
check('fire dead mercenary cleanup', (() => {
  const dead = killMercenary(r.state).state;
  const f = fireMercenary(dead);
  return f.ok && f.state.mercenary === null && reviveMercenary(f.state).reason === 'no_mercenary';
})());

// 오염 입력 무예외 거부 + 원자성
const dirtyStates = [
  null, undefined, 42, 'x', [], {},
  { silver: NaN, mercenary: null, gear: {}, ownedGear: [], reviveLedger: [], deathSeq: 0 },
  { silver: -10, mercenary: null, gear: { helm: null, armor: null, weapon: null }, ownedGear: [], reviveLedger: [], deathSeq: 0 },
  { silver: 100, mercenary: { templateId: 'nope', level: 1, auraId: 'valor', alive: true, auraActive: true, deathId: null }, gear: { helm: null, armor: null, weapon: null }, ownedGear: [], reviveLedger: [], deathSeq: 0 },
  { silver: 100, mercenary: null, gear: { helm: 'mg_helm_iron', armor: null, weapon: null }, ownedGear: [], reviveLedger: [], deathSeq: 0 },
  { silver: 100, mercenary: null, gear: { helm: null, armor: null, weapon: null }, ownedGear: ['mg_helm_iron', 'mg_helm_iron'], reviveLedger: ['d', 'd'], deathSeq: -1 },
];
for (const [i, dirty] of dirtyStates.entries()) {
  const before = snap(dirty);
  let ok = true;
  try {
    ok = validateMercenaryState(dirty).length > 0
      && hireMercenary(dirty, 'merc_valor').ok === false
      && fireMercenary(dirty).ok === false
      && equipMercenaryGear(dirty, 'mg_helm_iron').ok === false
      && reviveMercenary(dirty).ok === false
      && killMercenary(dirty).ok === false
      && addOwnedGear(dirty, 'mg_helm_iron').ok === false;
  } catch { ok = false; }
  check(`contaminated state ${i} rejected no-throw unchanged`, ok && snap(dirty) === before);
}

// RNG 양쪽 호환 + 결정론
check('drawRng function/object valid', drawRng(() => 0.5) === 0.5
  && drawRng({ next: () => 0.25 }) === 0.25
  && drawRng(() => 0) === 0 && drawRng({ next: () => 0.999999 }) === 0.999999);
check('rollHireOffer deterministic both rng forms', (() => {
  const a = rollHireOffer(createRng(42), { level: 3 });
  const rng = createRng(42);
  const b = rollHireOffer(() => rng.next(), { level: 3 });
  const c = rollHireOffer(createRng(42), { level: 3 });
  return a.templateId === b.templateId && a.templateId === c.templateId
    && a.cost === hireCost(a.templateId, 3) && getMercenaryTemplate(a.templateId) !== null;
})());
check('rollHireOffer invalid level with valid rng safe', (() => {
  const o = rollHireOffer(() => 0, { level: NaN });
  return o.ok === true && getMercenaryTemplate(o.templateId) !== null && o.level === 1 && o.cost > 0;
})());

// 닷 반례 1: 실제 잔액은 센트로 반올림하지 않고 소수를 완전히 보존
check('DOT counterexample create preserves sub-cent silver',
  createMercenaryState({ silver: 287.20896 }).silver === 287.20896);
check('DOT counterexample hire 287.20896 - 180 = 107.20896', (() => {
  const st = deepFreeze(createMercenaryState({ silver: 287.20896 }));
  const rr = hireMercenary(st, 'merc_guardian'); // 고용비 180
  return rr.ok && rr.cost === 180 && rr.state.silver === 107.20896
    && st.silver === 287.20896;
})());
check('DOT counterexample revive 287.20896 - 39 = 248.20896', (() => {
  let st = hireMercenary(createMercenaryState({ silver: 1000 }), 'merc_guardian').state;
  st = killMercenary(st).state;
  st = deepFreeze({ ...st, silver: 287.20896 });
  const rr = reviveMercenary(st); // 레벨 1 부활비 39
  return rr.ok && rr.cost === 39 && rr.state.silver === 248.20896
    && st.silver === 287.20896 && rr.state.reviveLedger.length === 1;
})());
check('sub-cent silver preserved through other transitions', (() => {
  const hired = hireMercenary(createMercenaryState({ silver: 287.20896 }), 'merc_guardian').state;
  const leveled = levelUpMercenary(hired, 1).state;
  const fired = fireMercenary(leveled).state;
  return hired.silver === 107.20896 && leveled.silver === 107.20896
    && fired.silver === 107.20896;
})());
check('rounding only in display helper', formatSilverDisplay(107.20896) === '107.21'
  && formatSilverDisplay(248.20896) === '248.21'
  && formatSilverDisplay(NaN) === null && formatSilverDisplay('107.20896') === null);

// 닷 반례 2: 잘못된 RNG는 오류 거부, 대체 제안/지급 없음 (함수형·{next()} 양쪽)
const badRngs = [
  undefined, null, 42, 'rng', {}, { next: 0.5 }, [],
  () => NaN, () => Infinity, () => -Infinity, () => -0.1, () => 1, () => 5,
  () => '0.5', () => null, () => undefined, () => { throw new Error('x'); },
  { next: () => NaN }, { next: () => Infinity }, { next: () => -1 },
  { next: () => 1 }, { next: () => '0.5' }, { next: () => { throw new Error('x'); } },
];
for (const [i, bad] of badRngs.entries()) {
  check(`invalid rng ${i} rejected no substitute offer`, (() => {
    const opts = deepFreeze({ level: 1 });
    const ledgerState = deepFreeze(createMercenaryState({ silver: 287.20896 }));
    const before = snap(ledgerState);
    let o; let d;
    try { o = rollHireOffer(bad, opts); d = drawRng(bad); } catch { return false; }
    return o.ok === false && o.reason === 'invalid_rng'
      && o.templateId === undefined && o.cost === undefined && d === null
      && snap(ledgerState) === before && ledgerState.silver === 287.20896
      && ledgerState.reviveLedger.length === 0;
  })());
}

console.log(`rpg_mercenary_gear_auras_test: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
