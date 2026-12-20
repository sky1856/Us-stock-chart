// UU1 QA — node medieval-guild/qa/test_enemy_ai_tactics_uu1.js
import {
  ARCHETYPES, ENEMY_AI_TACTICS, VERIFICATION_LEVELS,
  validateCatalog, validateProfile, getProfile, listProfiles,
  planSurroundSlot, assignSurroundSlots, planAggroTransition,
} from '../src/rpg/enemy_ai_tactics_uu1.js';

let pass = 0, fail = 0;
function ok(cond, name) { if (cond) pass++; else { fail++; console.log('FAIL', name); } }
function clone(v) { return JSON.parse(JSON.stringify(v)); }
const base = () => clone(ENEMY_AI_TACTICS);
const prof = (a) => clone(ENEMY_AI_TACTICS.profiles.find((p) => p.archetype === a));

// 기본 카탈로그
ok(validateCatalog().ok, 'default catalog valid');
ok(validateCatalog(base()).ok, 'cloned catalog valid');
ok(ARCHETYPES.length === 5, 'five archetypes');
ok(listProfiles().profiles.length === 5, 'list 5');
ok(VERIFICATION_LEVELS.integration === 'not-verified', 'verification levels honest');
for (const a of ARCHETYPES) {
  const g = getProfile(a);
  ok(g.ok && g.profile.archetype === a, `get ${a}`);
  ok(validateProfile(prof(a)).ok, `profile valid ${a}`);
  ok(g.profile.surround.slotAnglesDeg.length === g.profile.surround.slotCount, `slot angles count ${a}`);
  ok(g.profile.aggro.aggroRadiusM < g.profile.aggro.deaggroRadiusM
    && g.profile.aggro.deaggroRadiusM < g.profile.aggro.leashRadiusM, `aggro order ${a}`);
}
// 유형 간 선호 거리 순서
const pref = Object.fromEntries(ENEMY_AI_TACTICS.profiles.map((p) => [p.archetype, p.optimalRangeM.preferred]));
ok(pref.melee < pref.charger && pref.charger < pref.ranged && pref.ranged < pref.summoner, 'preferred order');

// 등록되지 않은 유형 / 프로토타입 키
for (const bad of ['constructor', 'toString', '__proto__', 'paladin', 'archer', '', 3, null, undefined]) {
  ok(!getProfile(bad).ok, `getProfile rejects ${String(bad)}`);
}
{
  const p = prof('melee'); p.archetype = 'constructor';
  ok(!validateProfile(p).ok, 'archetype constructor rejected');
  const q = prof('melee'); q.id = 'tactics_ranged';
  ok(!validateProfile(q).ok, 'id/archetype mismatch rejected');
  const r = prof('melee'); r.nameKo = 42;
  ok(!validateProfile(r).ok, 'numeric name rejected');
  const s = prof('melee'); s.extra = 1;
  ok(!validateProfile(s).ok, 'extra key rejected');
  const t = prof('melee'); delete t.aggro;
  ok(!validateProfile(t).ok, 'missing key rejected');
}

// 거리 반례
for (const [mut, name] of [
  [(p) => { p.optimalRangeM.preferred = 1e250; }, 'huge preferred'],
  [(p) => { p.optimalRangeM.preferred = NaN; }, 'NaN preferred'],
  [(p) => { p.optimalRangeM.min = Infinity; }, 'Infinity min'],
  [(p) => { p.optimalRangeM.min = 3; }, 'min above preferred'],
  [(p) => { p.optimalRangeM.max = 1.0; }, 'max below preferred'],
  [(p) => { p.optimalRangeM.preferred = 10; p.optimalRangeM.max = 12; p.surround.slotRadiusM = 10; }, 'melee preferred beyond archetype cap'],
  [(p) => { p.retreatBelowM = 1; }, 'melee kite must be zero'],
  [(p) => { p.aggro.leashRadiusM = p.aggro.deaggroRadiusM; }, 'leash equals deaggro'],
  [(p) => { p.aggro.deaggroRadiusM = p.aggro.aggroRadiusM - 1; }, 'deaggro below aggro'],
  [(p) => { p.aggro.aggroRadiusM = 2; }, 'aggro within optimal max'],
  [(p) => { p.separation.crowdAvoidRadiusM = 5; }, 'crowd exceeds slot spacing'],
  [(p) => { p.separation.personalSpaceM = 2; }, 'personal exceeds crowd'],
  [(p) => { p.separation.separationWeight = 1.5; }, 'weight above 1'],
  [(p) => { p.separation.maxNeighbors = 0; }, 'maxNeighbors zero'],
  [(p) => { p.surround.maxAttackersSimultaneous = 99; }, 'attackers huge'],
  [(p) => { p.movement.turnRateDegPerSec = 0; }, 'turn rate zero'],
]) {
  const p = prof('melee'); mut(p);
  ok(!validateProfile(p).ok, `reject ${name}`);
}
{
  const p = prof('ranged'); p.retreatBelowM = 0;
  ok(!validateProfile(p).ok, 'ranged kite required');
  const q = prof('ranged'); q.retreatBelowM = 7;
  ok(!validateProfile(q).ok, 'ranged retreat not below min');
  const r = prof('boss'); r.surround.maxAttackersSimultaneous = 2;
  ok(!validateProfile(r).ok, 'boss attackers cap 1');
}

// 슬롯 각도 반례
for (const [mut, name] of [
  [(p) => { p.surround.slotAnglesDeg[1] = p.surround.slotAnglesDeg[0]; }, 'duplicate angle'],
  [(p) => { p.surround.slotAnglesDeg[0] = 360; }, 'angle 360'],
  [(p) => { p.surround.slotAnglesDeg[0] = -10; }, 'angle negative'],
  [(p) => { p.surround.slotAnglesDeg.pop(); }, 'angle count mismatch'],
  [(p) => { p.surround.slotAnglesDeg[1] += 5; }, 'uneven spacing'],
  [(p) => { p.surround.slotRadiusM = 10; }, 'slot radius outside optimal'],
  [(p) => { p.surround.slotCount = 500; }, 'slotCount 500'],
]) {
  const p = prof('melee'); mut(p);
  ok(!validateProfile(p).ok, `reject ${name}`);
}

// 오염 입력: sparse / 던지는 getter / 접근자
{
  const p = prof('melee');
  p.surround.slotAnglesDeg = [0, , 90, 135, 180, 225, 270, 315];
  ok(!validateProfile(p).ok, 'sparse angles rejected');
  let executed = false;
  const evil = prof('melee');
  Object.defineProperty(evil, 'aggro', { enumerable: true, get() { executed = true; throw new Error('x'); } });
  ok(!validateProfile(evil).ok && !executed, 'throwing getter not executed');
  const cat = base();
  cat.profiles = [cat.profiles[0], , cat.profiles[2], cat.profiles[3], cat.profiles[4]];
  ok(!validateCatalog(cat).ok, 'sparse profiles rejected');
  ok(!validateCatalog(null).ok, 'null catalog rejected');
  ok(!validateCatalog({ version: 'uu1-v1', profiles: [] }).ok, 'empty profiles rejected');
  const dup = base(); dup.profiles[1] = clone(dup.profiles[0]);
  ok(!validateCatalog(dup).ok, 'duplicate archetype rejected');
  const ver = base(); ver.version = 'constructor';
  ok(!validateCatalog(ver).ok, 'bad version rejected');
  const order = base();
  order.profiles.find((x) => x.archetype === 'ranged').optimalRangeM = { min: 7, preferred: 15, max: 16 };
  order.profiles.find((x) => x.archetype === 'ranged').surround.slotRadiusM = 15;
  ok(!validateCatalog(order).ok, 'preferred order violation rejected');
}

// 포위 슬롯 계획
{
  const r1 = planSurroundSlot('melee', [], 0);
  ok(r1.ok && r1.slotIndex === 0 && r1.slotAngleDeg === 0, 'slot nearest 0');
  const r2 = planSurroundSlot('melee', [0], 10);
  ok(r2.ok && r2.slotIndex === 1, 'occupied skipped');
  const r3 = planSurroundSlot('melee', [0, 1, 2, 3, 4, 5, 6, 7], 0);
  ok(!r3.ok, 'slots full rejected');
  ok(!planSurroundSlot('melee', [8], 0).ok, 'index out of range');
  ok(!planSurroundSlot('melee', [1, 1], 0).ok, 'duplicate occupied');
  ok(!planSurroundSlot('melee', [0, , 2], 0).ok, 'sparse occupied');
  ok(!planSurroundSlot('melee', [], NaN).ok, 'NaN preferred angle');
  ok(!planSurroundSlot('constructor', [], 0).ok, 'bad archetype slot');
  const wrap = planSurroundSlot('melee', [], 359);
  ok(wrap.ok && wrap.slotIndex === 0, 'angle wrap 359 -> slot 0');
  const neg = planSurroundSlot('melee', [], -45);
  ok(neg.ok && neg.slotAngleDeg === 315, 'negative angle normalized');
}
{
  const a = assignSurroundSlots('melee', 4, 0);
  ok(a.ok && a.assignments.length === 4, 'assign 4');
  ok(new Set(a.assignments.map((x) => x.slotIndex)).size === 4, 'assign unique');
  ok(a.assignments.map((x) => x.slotAngleDeg).join(',') === '0,90,180,270', 'assign evenly spread');
  ok(!assignSurroundSlots('melee', 9).ok, 'assign exceeds slots');
  ok(!assignSurroundSlots('melee', 0).ok, 'assign zero');
  ok(!assignSurroundSlots('melee', 2.5).ok, 'assign fractional');
  ok(!assignSurroundSlots('melee', 2, Infinity).ok, 'assign bad start angle');
  const b = assignSurroundSlots('boss', 1, 90);
  ok(b.ok && b.assignments[0].slotAngleDeg === 90, 'boss single slot');
}

// 어그로 전이
{
  ok(planAggroTransition('melee', 'idle', 5, 0).nextState === 'combat', 'aggro enter');
  ok(planAggroTransition('melee', 'idle', 20, 0).nextState === 'idle', 'idle far');
  ok(planAggroTransition('melee', 'combat', 15, 0).nextState === 'combat', 'within deaggro stays');
  ok(planAggroTransition('melee', 'combat', 20, 0).nextState === 'returning', 'escaped deaggro');
  ok(planAggroTransition('melee', 'combat', 5, 30).nextState === 'returning', 'leash overrides combat');
  ok(planAggroTransition('melee', 'returning', 20, 0).nextState === 'idle', 'arrived home');
  ok(planAggroTransition('melee', 'returning', 5, 10).nextState === 'combat', 're-aggro returning');
  ok(planAggroTransition('melee', 'returning', 20, 10).nextState === 'returning', 'still returning');
  ok(!planAggroTransition('melee', 'constructor', 5, 0).ok, 'bad state rejected');
  ok(!planAggroTransition('melee', 'idle', NaN, 0).ok, 'NaN distance rejected');
  ok(!planAggroTransition('melee', 'idle', -1, 0).ok, 'negative distance rejected');
  ok(!planAggroTransition('melee', 'idle', 5, 1e250).ok, 'huge home distance rejected');
  // 경계값: 어그로 반경 정확히 = 진입, 리시 정확히 = 초과 아님
  ok(planAggroTransition('melee', 'idle', 12, 0).nextState === 'combat', 'aggro boundary inclusive');
  ok(planAggroTransition('melee', 'combat', 5, 26).nextState === 'combat', 'leash boundary not exceeded');
}

console.log(`UU1 QA: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
