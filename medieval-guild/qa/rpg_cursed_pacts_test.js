// cursed_pacts.js 단위 테스트 (MUSE, 블록23) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_cursed_pacts_test.js
import {
  PACTS, MAX_ACTIVE_PACTS, STAT_FLOORS, getPact, validatePactData,
  sanitizeActiveIds, createPactState, activatePact, deactivatePact,
  pactModifiers, applyPacts, canUsePotion, adjustCurrentHp,
  setActivePacts, usePotion, drawRng, randomPactOffer,
} from '../src/rpg/cursed_pacts.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const BASE = { atk: 20, def: 10, maxHp: 100, speed: 10, critChance: 0.1, silverPct: 0, dropPct: 0 };

// 데이터 무결성: 계약 10종, 이득+대가 쌍, 물약금지 계약 존재
check('pact data valid', validatePactData().length === 0);
check('pacts 10', PACTS.length === 10);
check('max active 2', MAX_ACTIVE_PACTS === 2);
check('unknown pact null', getPact('nope') === null);
check('every pact tradeoff', PACTS.every((p) => Object.keys(p.boon).length > 0
  && Object.keys(p.curse).length > 0));
check('no-potion pact exists', PACTS.some((p) => p.flags.noPotions));

// 활성화/해제 정상 경로 + 불변성
const s0 = createPactState();
const a1 = activatePact(s0, 'blood_oath');
check('activate ok', a1.ok && eq(a1.state.activeIds, ['blood_oath']));
check('activate immutable', eq(s0.activeIds, []));
const a2 = activatePact(a1.state, 'glass_crown');
check('activate second ok', a2.ok && a2.state.activeIds.length === 2);
const d1 = deactivatePact(a2.state, 'blood_oath');
check('deactivate ok', d1.ok && eq(d1.state.activeIds, ['glass_crown']));
check('deactivate immutable', a2.state.activeIds.length === 2);

// 반례: 3번째 초과 / 미지 / 중복 활성화 / 비활성 해제 / 미지 해제
const over = activatePact(a2.state, 'iron_shackle');
check('third pact rejected', !over.ok && over.reason === 'pact_limit'
  && eq(over.state.activeIds, a2.state.activeIds));
check('unknown activate rejected', activatePact(s0, 'nope').reason === 'unknown_pact');
check('duplicate activate rejected', activatePact(a1.state, 'blood_oath').reason === 'already_active');
check('inactive deactivate rejected', deactivatePact(a1.state, 'glass_crown').reason === 'not_active');
check('unknown deactivate rejected', deactivatePact(a1.state, 'nope').reason === 'unknown_pact');
check('sanitize dedupe/unknown/cap',
  eq(sanitizeActiveIds(['blood_oath', 'blood_oath', 'nope', 'glass_crown', 'iron_shackle']),
    ['blood_oath', 'glass_crown']));

// 순스탯 합산 + 하한 클램프
check('modifiers sum', pactModifiers(['blood_oath', 'glass_crown']).atk === 12
  && pactModifiers(['blood_oath', 'glass_crown']).maxHp === -40
  && pactModifiers(['blood_oath', 'glass_crown']).def === -6);
const weak = applyPacts({ atk: 3, def: 2, maxHp: 30, speed: 2, critChance: 0.02, silverPct: 0, dropPct: 0 },
  ['blood_oath', 'shadow_pact']);
check('floor maxHp', weak.maxHp === STAT_FLOORS.maxHp);
check('floor atk stays >=1', applyPacts({ ...BASE, atk: 2 }, ['greedy_idol', 'vampire_veil']).atk === 1);
check('floor def/speed/crit/pct',
  applyPacts({ ...BASE, def: 3 }, ['glass_crown', 'berserk_heart']).def === 0
  && applyPacts({ ...BASE, speed: 2 }, ['iron_shackle', 'titan_burden']).speed === 1
  && applyPacts({ ...BASE, critChance: 0.01 }, ['titan_burden']).critChance === 0
  && applyPacts(BASE, ['fortune_worm']).silverPct === 0);
check('no pact = base', eq(applyPacts(BASE, []).atk, 20) && applyPacts(BASE, []).noPotions === false);

// 닷 반례: 장착/해제 후 현재체력 보정 (비율 유지)
check('hp ratio shrink', adjustCurrentHp(50, 100, 60) === 30);
check('hp ratio grow', adjustCurrentHp(50, 100, 200) === 100);
check('hp full stays full', adjustCurrentHp(100, 100, 60) === 60 && adjustCurrentHp(100, 100, 200) === 200);
check('hp alive min 1', adjustCurrentHp(1, 100, 10) === 1);
check('hp dead no revive', adjustCurrentHp(0, 100, 500) === 0);
check('hp over-max clamped first', adjustCurrentHp(999, 100, 50) === 50);

const hero = { hp: 50, baseStats: BASE, activeIds: [] };
const equipped = setActivePacts(hero, ['blood_oath']); // maxHp 100 -> 60
check('equip adjusts hp', equipped.ok && equipped.stats.maxHp === 60 && equipped.hp === 30);
const unequipped = setActivePacts({ ...hero, hp: equipped.hp, activeIds: ['blood_oath'] }, []);
check('unequip adjusts hp back', unequipped.ok && unequipped.stats.maxHp === 100 && unequipped.hp === 50);
check('set unknown rejected unchanged',
  setActivePacts(hero, ['nope']).reason === 'unknown_pact' && setActivePacts(hero, ['nope']).hp === 50);
check('set duplicate rejected', setActivePacts(hero, ['blood_oath', 'blood_oath']).reason === 'duplicate_pact');
check('set over limit rejected',
  setActivePacts(hero, ['blood_oath', 'glass_crown', 'iron_shackle']).reason === 'pact_limit');

// 닷 반례: 물약금지 적용 (표시가 아니라 회복 차단)
check('canUsePotion false under berserk', canUsePotion(['berserk_heart']) === false
  && canUsePotion(['blood_oath']) === true);
const forbidden = usePotion({ hp: 40, baseStats: BASE, activeIds: ['berserk_heart'] }, 50);
check('potion forbidden no heal', !forbidden.ok && forbidden.reason === 'potion_forbidden'
  && forbidden.hp === 40 && forbidden.healed === 0);
const healed = usePotion({ hp: 40, baseStats: BASE, activeIds: ['blood_oath'] }, 50); // maxHp 60
check('potion heals to pact maxHp', healed.ok && healed.hp === 60 && healed.healed === 20);
check('potion dead/full rejected',
  usePotion({ hp: 0, baseStats: BASE, activeIds: [] }, 50).reason === 'dead'
  && usePotion({ hp: 100, baseStats: BASE, activeIds: [] }, 50).reason === 'full_hp');
const afterRelease = usePotion({ hp: 40, baseStats: BASE, activeIds: [] }, 10);
check('potion allowed after release', afterRelease.ok && afterRelease.hp === 50);

// RNG 양쪽 형식: 함수 rng() / 엔진 {next()} 동일 수열이면 동일 제안
const seq = [0.1, 0.5, 0.9];
const fnRng = () => seq.shift();
const seq2 = [0.1, 0.5, 0.9];
const objRng = { next: () => seq2.shift() };
const offerFn = randomPactOffer(fnRng, ['blood_oath'], 3);
const offerObj = randomPactOffer(objRng, ['blood_oath'], 3);
check('rng both forms same offer', eq(offerFn, offerObj) && offerFn.length === 3);
check('offer excludes active, no dup', !offerFn.includes('blood_oath')
  && new Set(offerFn).size === 3 && offerFn.every((id) => getPact(id)));
check('invalid rng empty offer', eq(randomPactOffer(null, [], 3), [])
  && drawRng(undefined) === null && drawRng(() => 2) === 0.999999);

// 닷 반례: 배열 아닌 오염 입력은 setActivePacts 무변경 거부(TypeError 금지)
const CORRUPT = ['broken', 'blood_oath', null, 123, true, {}, { 0: 'blood_oath', length: 1 }, new Set(['blood_oath'])];
const heroActive = { hp: 30, baseStats: BASE, activeIds: ['blood_oath'] }; // maxHp 60
for (const bad of CORRUPT) {
  let r = null; let threw = false;
  try { r = setActivePacts(heroActive, bad); } catch { threw = true; }
  check(`set corrupt ${String(bad)} rejected unchanged`, !threw && r && !r.ok
    && r.reason === 'invalid_pacts' && r.hp === 30
    && eq(r.activeIds, ['blood_oath']) && r.stats.maxHp === 60 && r.stats.atk === 32);
}
check('set corrupt hero unmutated', heroActive.hp === 30 && eq(heroActive.activeIds, ['blood_oath']));
check('set corrupt element rejected unchanged',
  setActivePacts(heroActive, ['glass_crown', 123]).reason === 'unknown_pact'
  && setActivePacts(heroActive, [null]).hp === 30);

// 다른 함수도 오염 입력에 TypeError 없이 정규화/거부한다
for (const bad of CORRUPT) {
  let threw = false; let vals = null;
  try {
    vals = [
      sanitizeActiveIds(bad), createPactState(bad).activeIds,
      pactModifiers(bad).atk, applyPacts(BASE, bad).atk, canUsePotion(bad),
      activatePact({ activeIds: bad }, 'blood_oath').ok,
      deactivatePact({ activeIds: bad }, 'blood_oath').reason,
      usePotion({ hp: 40, baseStats: BASE, activeIds: bad }, 10).ok,
      randomPactOffer(() => 0.1, bad, 3).length,
      getPact(bad), drawRng(bad), adjustCurrentHp(bad, bad, bad),
    ];
  } catch { threw = true; }
  check(`corrupt no-throw ${String(bad)}`, !threw && vals
    && eq(vals[0], []) && eq(vals[1], []) && vals[2] === 0 && vals[3] === 20
    && vals[4] === true && vals[5] === true && vals[6] === 'not_active'
    && vals[7] === true && vals[8] === 3
    && (bad === 'blood_oath' ? vals[9].id === 'blood_oath' : vals[9] === null)
    && vals[10] === null && vals[11] === (bad === 123 ? 123 : 0));
}
check('corrupt hero/state/base no-throw',
  setActivePacts(null, []).ok === true
  && setActivePacts('broken', 'broken').reason === 'invalid_pacts'
  && activatePact(null, 'blood_oath').ok === true
  && activatePact('broken', 123).reason === 'unknown_pact'
  && applyPacts('broken', 'broken').maxHp === STAT_FLOORS.maxHp
  && usePotion(null, 'broken').reason === 'dead');

console.log(`rpg_cursed_pacts_test: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
