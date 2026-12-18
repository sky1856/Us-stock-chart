// monster_bestiary.js 단위 테스트 (MUSE, 블록10) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_monster_bestiary_test.js
import { readFileSync } from 'node:fs';
import {
  MAX_ELITE_AFFIXES, TRIGGER_CHANCE_CAP, ELITE_AFFIXES, SPECIES, BESTIARY_TIERS,
  getAffix, getSpecies, rollEliteAffixes, applyAffixes, affixTriggerCheck,
  weaknessMultiplier, speciesDropWeights, bestiaryBonus,
  createBestiaryState, recordKill, claimBestiaryBonus, totalBestiaryBonus,
  validateMonsterBestiaryData,
} from '../src/rpg/monster_bestiary.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const near = (a, b) => Math.abs(a - b) < 1e-9;

// 데이터 무결성
check('data valid', validateMonsterBestiaryData().length === 0);
check('affixes 20', ELITE_AFFIXES.length === 20);
check('affix ids unique', new Set(ELITE_AFFIXES.map((a) => a.id)).size === 20);
check('species 4', SPECIES.length === 4);
check('species names', ['언데드', '악마', '타락자', '심연체'].every((n) => SPECIES.some((s) => s.name === n)));
check('getAffix unknown null', getAffix('nope') === null);
check('getSpecies unknown null', getSpecies('nope') === null);
check('every affix has trigger+cap', ELITE_AFFIXES.every((a) => a.trigger.chance > 0 && a.maxStacks >= 1));

// 순수성: 전역 난수/DOM 토큰이 소스에 없어야 한다
const src = readFileSync(new URL('../src/rpg/monster_bestiary.js', import.meta.url), 'utf8');
check('no global rng token', !src.includes('Math' + '.random'));
check('no DOM tokens', !/\b(document|window|localStorage)\b/.test(src));

// 추첨 판정 (결정론, 양쪽 rng 형식)
check('roll count', rollEliteAffixes(() => 0.5, 3).length === 3);
check('roll count clamp max', rollEliteAffixes(() => 0.5, 99).length === MAX_ELITE_AFFIXES);
check('roll count 0', rollEliteAffixes(() => 0.5, 0).length === 0);
check('roll negative 0', rollEliteAffixes(() => 0.5, -2).length === 0);
check('roll deterministic fn', JSON.stringify(rollEliteAffixes(() => 0.42, 4))
  === JSON.stringify(rollEliteAffixes(() => 0.42, 4)));
check('roll rng forms agree', [0, 0.25, 0.5, 0.75, 0.99].every((v) =>
  JSON.stringify(rollEliteAffixes(() => v, 4)) === JSON.stringify(rollEliteAffixes({ next: () => v }, 4))));
let draws = 0;
rollEliteAffixes({ next() { draws += 1; return 0.5; } }, 3);
check('roll draws once per affix', draws === 3);
check('roll invalid rng fallback 0', JSON.stringify(rollEliteAffixes({}, 2))
  === JSON.stringify(rollEliteAffixes(() => 0, 2))
  && JSON.stringify(rollEliteAffixes({ next: () => NaN }, 2)) === JSON.stringify(rollEliteAffixes(() => 0, 2)));
check('roll rng out of range clamped', rollEliteAffixes(() => 5, 2).length === 2
  && rollEliteAffixes(() => -1, 2).length === 2);

// 중복 상한: 적대적 rng(항상 같은 구간)여도 maxStacks 초과 불가
for (const v of [0, 0.1, 0.5, 0.9, 0.999]) {
  const rolled = rollEliteAffixes(() => v, MAX_ELITE_AFFIXES);
  const counts = {};
  for (const id of rolled) counts[id] = (counts[id] || 0) + 1;
  check(`stack cap rng=${v}`, Object.entries(counts).every(([id, n]) => n <= getAffix(id).maxStacks));
}
// rng 0은 첫 어픽스(brutal, maxStacks 3)를 반복 -> 4번째는 다른 어픽스여야 한다
const zeroRoll = rollEliteAffixes(() => 0, 4);
check('stack cap forces variety', zeroRoll.filter((id) => id === zeroRoll[0]).length === getAffix(zeroRoll[0]).maxStacks
  && zeroRoll[3] !== zeroRoll[0]);
// 기존 보유분이 상한이면 그 어픽스는 다시 안 나오고, 총량 상한도 지킨다
const withExisting = rollEliteAffixes(() => 0, 4, { existing: ['brutal', 'brutal', 'brutal'] });
check('existing cap excluded', !withExisting.includes('brutal') && withExisting.length === 1);
check('existing full -> none', rollEliteAffixes(() => 0.5, 2, { existing: ['brutal', 'armored', 'swift', 'burning'] }).length === 0);

// 수치 합산
const base = { hp: 100, atk: 20, def: 5, spd: 10 };
const applied = applyAffixes(base, ['brutal', 'brutal', 'armored']);
check('apply atk mul stacks', applied.stats.atk === Math.round(20 * 1.15 * 1.15));
check('apply def add', applied.stats.def === 9);
check('apply hp mul', applied.stats.hp === 110);
check('apply input immutable', base.hp === 100 && base.atk === 20);
const overCapped = applyAffixes(base, ['explosive', 'explosive', 'explosive']);
check('apply stack cap reported', overCapped.capped.includes('explosive') && overCapped.applied.explosive === 1);
check('apply capped stats once', overCapped.stats.hp === 90);
const withUnknown = applyAffixes(base, ['nope', 'brutal']);
check('apply unknown ignored', withUnknown.ignored.includes('nope') && withUnknown.stats.atk === 23);
check('apply empty = base', applyAffixes(base, []).stats.hp === 100);
check('apply crit cap', applyAffixes({ ...base, crit: 0.9 }, ['assassin', 'assassin']).stats.crit === 0.95);
check('apply spd floor 0', applyAffixes({ ...base, spd: 1 }, ['colossal', 'colossal']).stats.spd === 0);

// 발동 판정
check('trigger hit', affixTriggerCheck('brutal', 'on_hit', () => 0).triggered === true);
check('trigger miss', affixTriggerCheck('brutal', 'on_hit', () => 0.99).triggered === false);
check('trigger boundary roll==chance miss', affixTriggerCheck('brutal', 'on_hit', () => 0.15).triggered === false);
let mismatchDraws = 0;
const mismatch = affixTriggerCheck('brutal', 'on_death', { next() { mismatchDraws += 1; return 0; } });
check('trigger event mismatch no draw', mismatch.triggered === false && mismatch.reason === 'event_mismatch' && mismatchDraws === 0);
check('trigger guaranteed no rng needed', affixTriggerCheck('explosive', 'on_death', null).triggered === true);
check('trigger always event', affixTriggerCheck('colossal', 'on_hit', null).triggered === true);
check('trigger unknown', affixTriggerCheck('nope', 'on_hit', () => 0).reason === 'unknown_affix');
const stacked = affixTriggerCheck('regenerating', 'on_turn_start', () => 0.85, 2);
check('trigger stack raises chance capped', stacked.chance === TRIGGER_CHANCE_CAP && stacked.triggered === true);
check('trigger rng forms agree', [0.1, 0.5, 0.9].every((v) =>
  affixTriggerCheck('vampiric', 'on_hit', () => v).triggered
  === affixTriggerCheck('vampiric', 'on_hit', { next: () => v }).triggered));

// 종족 약점/저항
check('weakness undead holy', weaknessMultiplier('undead', 'holy') > 1);
check('resistance undead poison', weaknessMultiplier('undead', 'poison') < 1);
check('neutral element 1', weaknessMultiplier('demon', 'physical') === 1);
check('weakness unknown species null', weaknessMultiplier('nope', 'holy') === null);
check('all species weak to holy', SPECIES.every((s) => weaknessMultiplier(s.id, 'holy') > 1));

// 드롭 가중치
for (const s of SPECIES) {
  const w = speciesDropWeights(s.id);
  check(`drop weights sum 1 ${s.id}`, near(Object.values(w).reduce((a, b) => a + b, 0), 1));
}
check('drop weights unknown null', speciesDropWeights('nope') === null);
check('elite raises relic share', speciesDropWeights('abyssal', 4).relic > speciesDropWeights('abyssal', 0).relic);
check('elite count clamped', near(speciesDropWeights('demon', 99).relic, speciesDropWeights('demon', MAX_ELITE_AFFIXES).relic));

// 도감 보너스 단계
check('bonus 0 kills', bestiaryBonus(0).tier === -1 && bestiaryBonus(0).dmgBonusPct === 0);
check('bonus tier1', bestiaryBonus(1).tier === 0);
check('bonus just below tier', bestiaryBonus(9).tier === 0 && bestiaryBonus(10).tier === 1);
check('bonus max tier', bestiaryBonus(10000).tier === BESTIARY_TIERS.length - 1);
check('bonus invalid kills', bestiaryBonus(NaN).tier === -1 && bestiaryBonus(-5).tier === -1);

// 처치 기록 멱등 (중복 반영 차단)
let state = createBestiaryState();
let r = recordKill(state, 'undead', 'kill_1');
check('record kill ok', r.ok && !r.duplicate && r.kills === 1);
check('record input immutable', Object.keys(state.kills).length === 0);
state = r.state;
r = recordKill(state, 'undead', 'kill_1');
check('duplicate kill blocked', r.duplicate === true && r.kills === 1);
state = r.state;
r = recordKill(state, 'demon', 'kill_1');
check('duplicate id other species blocked', r.duplicate === true && (state.kills.demon || 0) === 0);
r = recordKill(state, 'undead', '');
check('missing kill id rejected', r.ok === false && r.reason === 'missing_kill_id' && r.kills === 1);
r = recordKill(state, 'undead', null);
check('null kill id rejected', r.ok === false);
r = recordKill(state, 'nope', 'kill_2');
check('unknown species rejected', r.ok === false && r.reason === 'unknown_species');
// 저장/복원(JSON 왕복) 후에도 중복 차단 유지
const restored = JSON.parse(JSON.stringify(state));
check('duplicate blocked after restore', recordKill(restored, 'undead', 'kill_1').duplicate === true);

// 보너스 수령 1회성
let s2 = createBestiaryState();
let claim = claimBestiaryBonus(s2, 'undead');
check('claim no tier grants 0', claim.granted.dmgBonusPct === 0 && claim.reason === 'no_tier');
s2 = claim.state;
for (let i = 1; i <= 10; i += 1) s2 = recordKill(s2, 'undead', `u_${i}`).state;
claim = claimBestiaryBonus(s2, 'undead');
check('claim grants tier bonus', claim.reason === 'granted' && claim.granted.dmgBonusPct === 3 && claim.granted.dropBonusPct === 2);
s2 = claim.state;
claim = claimBestiaryBonus(s2, 'undead');
check('reclaim blocked', claim.reason === 'already_claimed' && claim.granted.dmgBonusPct === 0);
for (let i = 11; i <= 25; i += 1) s2 = recordKill(s2, 'undead', `u_${i}`).state;
claim = claimBestiaryBonus(s2, 'undead');
check('next tier grants delta only', claim.granted.dmgBonusPct === 2 && claim.granted.dropBonusPct === 2);
check('claim unknown species', claimBestiaryBonus(s2, 'nope').ok === false);
// 중복 처치로는 단계가 오르지 않는다 (같은 id 100회)
let s3 = createBestiaryState();
for (let i = 0; i < 100; i += 1) s3 = recordKill(s3, 'abyssal', 'same_kill').state;
check('duplicate kills do not farm tier', s3.kills.abyssal === 1 && bestiaryBonus(s3.kills.abyssal).tier === 0);

// 합산 보너스
check('total bonus empty', totalBestiaryBonus(createBestiaryState()).dmgBonusPct === 0);
check('total bonus sums species', totalBestiaryBonus(s2).dmgBonusPct === 5);
check('total bonus invalid state', totalBestiaryBonus(null).dmgBonusPct === 0);

console.log(`rpg_monster_bestiary_test: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
