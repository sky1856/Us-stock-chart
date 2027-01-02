// QA for dark_salt_light_ai_v1.js — transplantable lightweight AI.
// Run: node medieval-guild/qa/test_dark_salt_light_ai_v1.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BLOCK_META, PROFILE_PRESETS, MERCENARY_ROSTER, PERSONALITY_AXES, generateMercenaryProfiles, createLightAiModule, createSeededRng, difficultyProfile, adjustDifficulty,
  CLASS_ID, CLASS_ROSTER, CLASS_TRAIT_POOL, HIRE_CARD_SPEC, normalizeClassId, hireCardFor, generateClassMercenaryProfiles,
  PERF_BUDGET, MEMORY_EVENT, moraleFor, bossPhaseFor, BASIC_RANGE,
  SQUAD_SIZE, SQUAD_OFFSETS, SQUAD_PRESETS, planSquads, squadMoraleFor,
} from '../src/muse/dark_salt_light_ai_v1.js';

let passed = 0;
function check(name, fn) { fn(); passed += 1; console.log('ok ' + passed + ' - ' + name); }

const W = { threat: 2, lowHp: 2, proximity: 1, heal: 2, protect: 2, focus: 3 };
const monsterProfile = { kind: 'monster', role: 'brute', tactic: 'balanced', trait: 'none', aggression: 0.6, retreatHpRatio: 0.15, weights: { ...W } };
const companionProfile = { kind: 'companion', role: 'support', tactic: 'heal', trait: 'none', aggression: 0.4, retreatHpRatio: 0.25, weights: { ...W } };
const ent = (id, hp, maxHp, x, y, threat = 0) => ({ id, hp, maxHp, x, y, threat });
const skill = (id, kind, range, power, ready = true) => ({ id, kind, range, power, ready });
const char = (id, hp, maxHp, x, y, hostiles = [], allies = [], skills = [], focusTargetId = null, loot = null) =>
  ({ id, hp, maxHp, x, y, hostiles, allies, skills, focusTargetId, loot });

function makeAi(over = {}) {
  const r = createLightAiModule({ seed: 42, difficulty: 'normal', tickBudget: 4000, maxActors: 16, ...over });
  assert.equal(r.ok, true);
  return r.ai;
}
function readyAi(over) {
  const ai = makeAi(over);
  assert.equal(ai.init({ hostId: 'host-1' }).ok, true);
  return ai;
}
// tick 0 is always a think tick for offset 0; use fresh module per scenario.
function decide(profile, character, over) {
  const ai = readyAi(over);
  assert.equal(ai.attach(character.id, profile).ok, true);
  const r = ai.update(1 / 60, { tick: 0, characters: [character] });
  assert.equal(r.ok, true, JSON.stringify(r));
  return r.intents[0];
}

check('meta: not LLM, verified/applied false, lifecycle', () => {
  assert.equal(BLOCK_META.isLlm, false);
  assert.equal(BLOCK_META.verified, false);
  assert.equal(BLOCK_META.kind, 'lifecycle');
});
check('no Math.random in source', () => {
  const src = readFileSync(new URL('../src/muse/dark_salt_light_ai_v1.js', import.meta.url), 'utf8');
  assert.equal(src.includes('Math.random('), false);
});
check('seeded rng deterministic and bounded', () => {
  const a = createSeededRng(7); const b = createSeededRng(7);
  for (let i = 0; i < 100; i++) { const v = a.next(); assert.equal(v, b.next()); assert.ok(v >= 0 && v < 1); }
  assert.equal(createSeededRng(-1).ok, false);
});
check('invalid config fails closed', () => {
  assert.equal(createLightAiModule({ seed: 1, difficulty: 'normal', tickBudget: 100 }).ok, false);
  assert.equal(createLightAiModule({ seed: 1, difficulty: 'insane', tickBudget: 100, maxActors: 4 }).ok, false);
  assert.equal(createLightAiModule(null).ok, false);
});
check('update before init / after dispose fails; dispose idempotent', () => {
  const ai = makeAi();
  assert.equal(ai.update(1 / 60, { tick: 0, characters: [] }).reason, 'NOT_INITIALIZED');
  assert.equal(ai.attach('m1', monsterProfile).ok, false);
  ai.init({ hostId: 'h' });
  assert.equal(ai.init({ hostId: 'h' }).alreadyInitialized, true);
  assert.equal(ai.dispose().ok, true);
  assert.equal(ai.dispose().alreadyDisposed, true);
  assert.equal(ai.update(1 / 60, { tick: 0, characters: [] }).reason, 'DISPOSED');
  assert.equal(ai.init({ hostId: 'h' }).ok, false);
});
check('ctx injection: emitIntent receives intents, forged ctx rejected', () => {
  const ai = makeAi();
  assert.equal(ai.init({ hostId: 'h', evil: 1 }).ok, false);
  assert.equal(ai.init({ hostId: 'h', emitIntent: 'x' }).ok, false);
  const got = [];
  assert.equal(ai.init({ hostId: 'h', emitIntent: (i) => got.push(i) }).ok, true);
  ai.attach('m1', monsterProfile);
  ai.update(1 / 60, { tick: 0, characters: [char('m1', 100, 100, 0, 0)] });
  assert.equal(got.length, 1); // single batch delivery, no partial emission
  assert.equal(got[0].intents[0].action, 'idle');
});
check('host emit reentry is blocked, module still usable after', () => {
  const ai = makeAi();
  let inner = null;
  ai.init({ hostId: 'h', emitIntent: () => { inner = ai.update(1 / 60, { tick: 0, characters: [] }); } });
  ai.attach('m1', monsterProfile);
  const r = ai.update(1 / 60, { tick: 0, characters: [char('m1', 100, 100, 0, 0)] });
  assert.equal(r.ok, true);
  assert.equal(inner.reason, 'REENTRANT');
  assert.equal(ai.update(1 / 60, { tick: 12, characters: [char('m1', 100, 100, 0, 0)] }).ok, true);
});
check('attach/detach: duplicate, unknown, cap, re-attach after detach', () => {
  const ai = readyAi({ maxActors: 2 });
  assert.equal(ai.attach('a', monsterProfile).ok, true);
  assert.equal(ai.attach('a', monsterProfile).reason, 'ALREADY_ATTACHED');
  assert.equal(ai.attach('b', companionProfile).ok, true);
  assert.equal(ai.attach('c', monsterProfile).reason, 'MAX_ACTORS');
  assert.equal(ai.detach('zz').reason, 'NOT_ATTACHED');
  assert.equal(ai.detach('a').ok, true);
  assert.equal(ai.attach('c', monsterProfile).ok, true);
  assert.deepEqual(ai.attachedIds().ids, ['b', 'c']);
});
check('invalid profile rejected, state unchanged', () => {
  const ai = readyAi();
  assert.equal(ai.attach('a', { ...monsterProfile, aggression: 2 }).ok, false);
  assert.equal(ai.attach('a', { ...monsterProfile, weights: { ...W, heal: NaN } }).ok, false);
  assert.equal(ai.attach('a', { ...monsterProfile, extra: 1 }).ok, false);
  assert.deepEqual(ai.attachedIds().ids, []);
});
check('hot-swap profile changes behaviour atomically; bad swap keeps old', () => {
  const ai = readyAi();
  ai.attach('m1', { ...monsterProfile, retreatHpRatio: 0.1 });
  const hurt = char('m1', 30, 100, 0, 0, [ent('p1', 100, 100, 1, 0, 50)]);
  assert.notEqual(ai.update(1 / 60, { tick: 0, characters: [hurt] }).intents[0].action, 'retreat');
  assert.equal(ai.swapProfile('m1', { ...monsterProfile, retreatHpRatio: 0.5 }).ok, true);
  assert.equal(ai.update(1 / 60, { tick: 12, characters: [hurt] }).intents[0].action, 'retreat');
  assert.equal(ai.swapProfile('m1', { ...monsterProfile, aggression: 9 }).ok, false);
  assert.equal(ai.update(1 / 60, { tick: 24, characters: [hurt] }).intents[0].action, 'retreat');
  assert.equal(ai.swapProfile('ghost', monsterProfile).reason, 'NOT_ATTACHED');
});
check('multi-character isolation: profiles do not leak', () => {
  const ai = readyAi();
  ai.attach('coward', { ...monsterProfile, retreatHpRatio: 0.6, aggression: 0.1 });
  ai.attach('berserk', { ...monsterProfile, retreatHpRatio: 0.05, aggression: 0.99 });
  const mk = (id) => char(id, 40, 100, 0, 0, [ent('p1', 100, 100, 1, 0, 50)], [], [skill('smash', 'damage', 2, 120)]);
  const r = ai.update(1 / 60, { tick: 0, characters: [mk('coward'), mk('berserk')] });
  const byId = Object.fromEntries(r.intents.map((i) => [i.characterId, i.action]));
  assert.equal(byId.coward, 'retreat');
  assert.notEqual(byId.berserk, 'retreat');
});
check('monster aggro: high threat + low hp target wins', () => {
  const i = decide(monsterProfile, char('m1', 100, 100, 0, 0,
    [ent('tank', 100, 100, 1, 0, 10), ent('healer', 20, 100, 3, 0, 90)]));
  assert.equal(i.targetId, 'healer');
});
check('monster chase / attack / skill by range and utility', () => {
  const far = decide(monsterProfile, char('m1', 100, 100, 0, 0, [ent('p1', 100, 100, 10, 0, 50)]));
  assert.equal(far.action, 'chase');
  assert.ok(far.move.x > 0.99);
  const near = decide(monsterProfile, char('m1', 100, 100, 0, 0, [ent('p1', 100, 100, 1, 0, 50)]));
  assert.equal(near.action, 'attack');
  const skilled = decide(monsterProfile, char('m1', 100, 100, 0, 0,
    [ent('p1', 30, 100, 1.5, 0, 50)], [], [skill('smash', 'damage', 2, 160)]));
  assert.equal(skilled.action, 'skill');
  assert.equal(skilled.skillId, 'smash');
  const cooling = decide(monsterProfile, char('m1', 100, 100, 0, 0,
    [ent('p1', 30, 100, 1.5, 0, 50)], [], [skill('smash', 'damage', 2, 160, false)]));
  assert.equal(cooling.action, 'attack');
});
check('monster retreat at low hp, dead and idle states', () => {
  assert.equal(decide(monsterProfile, char('m1', 10, 100, 0, 0, [ent('p1', 100, 100, 1, 0, 50)])).action, 'retreat');
  assert.equal(decide(monsterProfile, char('m1', 0, 100, 0, 0, [ent('p1', 100, 100, 1, 0, 50)])).action, 'dead');
  assert.equal(decide(monsterProfile, char('m1', 100, 100, 0, 0, [ent('p1', 0, 100, 1, 0, 50)])).action, 'idle');
});
check('companion heal / protect / focus tactics', () => {
  const heal = decide(companionProfile, char('c1', 100, 100, 0, 0,
    [ent('e1', 100, 100, 5, 0, 50)], [ent('ally', 20, 100, 2, 0)], [skill('mend', 'heal', 6, 80)]));
  assert.equal(heal.action, 'heal');
  assert.equal(heal.targetId, 'ally');
  const protect = decide({ ...companionProfile, tactic: 'protect' }, char('c1', 100, 100, 0, 0,
    [ent('e1', 100, 100, 5, 0, 50)], [ent('ally', 90, 100, 2, 0, 80)], [skill('ward', 'shield', 6, 50)]));
  assert.equal(protect.action, 'protect');
  const focus = decide({ ...companionProfile, tactic: 'focus' }, char('c1', 100, 100, 0, 0,
    [ent('e1', 10, 100, 1, 0, 0), ent('marked', 100, 100, 2, 0, 0)], [], [], 'marked'));
  assert.equal(focus.targetId, 'marked');
  const flee = decide({ ...companionProfile, tactic: 'retreat' }, char('c1', 90, 100, 0, 0, [ent('e1', 100, 100, 1, 0, 50)]));
  assert.equal(flee.action, 'retreat');
});
check('determinism: same seed/tick/input -> identical intents', () => {
  const run = () => {
    const ai = readyAi();
    ai.attach('m1', monsterProfile);
    return ai.update(1 / 60, { tick: 0, characters: [char('m1', 80, 100, 0, 0,
      [ent('a', 50, 100, 2, 1, 30), ent('b', 50, 100, 1, 2, 30)], [], [skill('s', 'damage', 3, 90)])] });
  };
  assert.deepEqual(run(), run());
});
check('tick budget caps ops and defers, never exceeds', () => {
  const ai = readyAi({ tickBudget: 16, maxActors: 16 });
  const chars = [];
  for (let n = 0; n < 16; n++) {
    ai.attach('m' + n, monsterProfile);
    chars.push(char('m' + n, 100, 100, 0, 0, [ent('p1', 100, 100, 5, 0, 50)]));
  }
  let deferredSeen = 0;
  for (let tick = 0; tick < 24; tick++) {
    const r = ai.update(1 / 60, { tick, characters: chars });
    assert.equal(r.ok, true);
    assert.ok(r.opsUsed <= 16, 'ops ' + r.opsUsed);
    deferredSeen += r.deferred;
  }
  assert.ok(deferredSeen > 0);
});
check('think stagger: off-tick actors hold instead of deciding', () => {
  const ai = readyAi();
  ai.attach('m1', monsterProfile);
  const c = char('m1', 100, 100, 0, 0, [ent('p1', 100, 100, 1, 0, 50)]);
  assert.notEqual(ai.update(1 / 60, { tick: 0, characters: [c] }).intents[0].action, 'hold');
  assert.equal(ai.update(1 / 60, { tick: 1, characters: [c] }).intents[0].state, 'think_wait');
});
check('missing state row holds; unattached rows ignored', () => {
  const ai = readyAi();
  ai.attach('m1', monsterProfile);
  const r = ai.update(1 / 60, { tick: 0, characters: [char('other', 100, 100, 0, 0)] });
  assert.equal(r.intents.length, 1);
  assert.equal(r.intents[0].reason, 'MISSING_STATE');
});
check('hostile inputs fail closed: getter, proxy, NaN, dup ids, holes', () => {
  const ai = readyAi();
  ai.attach('m1', monsterProfile);
  const evil = { tick: 0, get characters() { throw new Error('boom'); } };
  assert.equal(ai.update(1 / 60, evil).ok, false);
  const { proxy, revoke } = Proxy.revocable({ tick: 0, characters: [] }, {});
  revoke();
  assert.equal(ai.update(1 / 60, proxy).ok, false);
  assert.equal(ai.update(1 / 60, { tick: 0, characters: [char('m1', NaN, 100, 0, 0)] }).ok, false);
  assert.equal(ai.update(1 / 60, { tick: 0, characters: [char('m1', 150, 100, 0, 0)] }).ok, false);
  const dup = char('m1', 100, 100, 0, 0, [ent('p1', 100, 100, 1, 0), ent('p1', 100, 100, 2, 0)]);
  assert.equal(ai.update(1 / 60, { tick: 0, characters: [dup] }).ok, false);
  const holey = [char('m1', 100, 100, 0, 0)]; holey.length = 2;
  assert.equal(ai.update(1 / 60, { tick: 0, characters: holey }).ok, false);
  assert.equal(ai.update(0, { tick: 0, characters: [] }).ok, false);
  assert.equal(ai.update(1, { tick: 0, characters: [] }).ok, false);
  // module unharmed after hostile barrage
  assert.equal(ai.update(1 / 60, { tick: 0, characters: [char('m1', 100, 100, 0, 0)] }).ok, true);
});
check('input not mutated', () => {
  const ai = readyAi();
  ai.attach('m1', monsterProfile);
  const c = char('m1', 100, 100, 0, 0, [ent('p1', 100, 100, 1, 0, 50)]);
  const before = JSON.stringify(c);
  ai.update(1 / 60, { tick: 0, characters: [c] });
  assert.equal(JSON.stringify(c), before);
});
check('difficulty profile + dynamic adjust with hysteresis/cooldown', () => {
  assert.equal(difficultyProfile('hard').reactionTicks, 8);
  assert.equal(difficultyProfile('nope').ok, false);
  const easy = adjustDifficulty({ current: 'normal', playerDeaths: 0, clearTimeRatio: 0.8, hpRemainingRatio: 0.95, ticksSinceChange: 5000 });
  assert.equal(easy.next, 'hard');
  const hard = adjustDifficulty({ current: 'normal', playerDeaths: 3, clearTimeRatio: 1.8, hpRemainingRatio: 0.1, ticksSinceChange: 5000 });
  assert.equal(hard.next, 'easy');
  const cool = adjustDifficulty({ current: 'normal', playerDeaths: 0, clearTimeRatio: 0.5, hpRemainingRatio: 1, ticksSinceChange: 10 });
  assert.equal(cool.changed, false);
  assert.equal(cool.reason, 'cooldown');
  const cap = adjustDifficulty({ current: 'nightmare', playerDeaths: 0, clearTimeRatio: 0.5, hpRemainingRatio: 1, ticksSinceChange: 5000 });
  assert.equal(cap.next, 'nightmare');
  assert.equal(adjustDifficulty({ current: 'normal', playerDeaths: -1, clearTimeRatio: 1, hpRemainingRatio: 1, ticksSinceChange: 1 }).ok, false);
});

check('presets: all 9 attach cleanly, unknown trait rejected', () => {
  const ai = readyAi({ maxActors: 16 });
  Object.entries(PROFILE_PRESETS).forEach(([name, p], i) => {
    assert.equal(ai.attach('preset' + i, p).ok, true, name);
  });
  assert.equal(Object.keys(PROFILE_PRESETS).length, 9);
  assert.equal(ai.attach('bad', { ...monsterProfile, trait: 'godmode' }).ok, false);
});
check('preset shadow_guard: sticks to ward, body-blocks instead of chasing kills', () => {
  const far = decide(PROFILE_PRESETS.shield_shadow, char('c1', 100, 100, 0, 0,
    [ent('e1', 10, 100, 1, 0, 90)], [ent('hero', 100, 100, 8, 0, 50)], [skill('ward', 'shield', 6, 50)], 'hero'));
  assert.equal(far.state, 'shadow'); assert.equal(far.targetId, 'hero');
  const near = decide(PROFILE_PRESETS.shield_shadow, char('c1', 100, 100, 7, 0,
    [ent('e1', 100, 100, 9, 0, 90)], [ent('hero', 100, 100, 8, 0, 50)], [skill('ward', 'shield', 6, 50)], 'hero'));
  assert.equal(near.action, 'protect'); assert.equal(near.state, 'body_block');
});
check('preset kill_stealer: weakest only, distance obsession, kill-shot skill', () => {
  const steal = decide(PROFILE_PRESETS.archer_kill_stealer, char('c1', 100, 100, 0, 0,
    [ent('strong', 100, 100, 5, 0, 99), ent('weak', 20, 100, 6, 0, 0)], [], [skill('shot', 'damage', 10, 30)]));
  assert.equal(steal.targetId, 'weak'); assert.equal(steal.action, 'skill');
  const crowded = decide(PROFILE_PRESETS.archer_kill_stealer, char('c1', 100, 100, 0, 0,
    [ent('e1', 100, 100, 1, 0, 50)], [], [skill('shot', 'damage', 10, 30)]));
  assert.equal(crowded.action, 'retreat'); assert.equal(crowded.state, 'keep_distance');
});
check('preset heal_obsessed: heals scratches, MP miser on damage skills', () => {
  const scratch = decide(PROFILE_PRESETS.mage_heal_obsessed, char('c1', 100, 100, 0, 0,
    [ent('e1', 10, 100, 3, 0, 50)], [ent('ally', 80, 100, 2, 0)], [skill('mend', 'heal', 6, 80), skill('bolt', 'damage', 8, 90)]));
  assert.equal(scratch.action, 'heal');
  const miser = decide(PROFILE_PRESETS.mage_heal_obsessed, char('c1', 100, 100, 0, 0,
    [ent('e1', 100, 100, 3, 0, 50)], [ent('ally', 100, 100, 2, 0)], [skill('mend', 'heal', 6, 80), skill('bolt', 'damage', 8, 90)]));
  assert.equal(miser.action, 'attack'); // 90 power cannot kill 100hp: no MP spent
});
check('preset berserker: never retreats, rampages at low hp', () => {
  const i = decide(PROFILE_PRESETS.berserker, char('c1', 5, 100, 0, 0,
    [ent('e1', 100, 100, 1, 0, 50)], [], [skill('smash', 'damage', 2, 60)]));
  assert.equal(i.action, 'skill'); assert.equal(i.state, 'rampage');
});
check('preset radius_guardian: refuses to leave ward radius', () => {
  const bait = decide(PROFILE_PRESETS.radius_guardian, char('c1', 100, 100, 0, 0,
    [ent('bait', 10, 100, 20, 0, 99)], [ent('hero', 100, 100, 1, 0, 50)], [], 'hero'));
  assert.equal(bait.action, 'hold'); assert.equal(bait.state, 'guard_radius');
  const strayed = decide(PROFILE_PRESETS.radius_guardian, char('c1', 100, 100, 10, 0,
    [ent('e1', 100, 100, 11, 0, 50)], [ent('hero', 100, 100, 0, 0, 50)], [], 'hero'));
  assert.equal(strayed.state, 'return_to_radius'); assert.equal(strayed.targetId, 'hero');
});
check('preset assassin: stalks healthy grouped targets, strikes weakest', () => {
  const stalk = decide(PROFILE_PRESETS.assassin, char('c1', 100, 100, 0, 0,
    [ent('a', 90, 100, 2, 0, 50), ent('b', 100, 100, 3, 0, 50)]));
  assert.equal(stalk.action, 'hold'); assert.equal(stalk.state, 'stalk');
  const strike = decide(PROFILE_PRESETS.assassin, char('c1', 100, 100, 0, 0,
    [ent('a', 30, 100, 1, 0, 50), ent('b', 100, 100, 2, 0, 99)]));
  assert.equal(strike.action, 'attack'); assert.equal(strike.targetId, 'a');
});
check('preset coward: flees, then returns to ward when safe', () => {
  const flee = decide(PROFILE_PRESETS.coward_recruit, char('c1', 60, 100, 0, 0,
    [ent('e1', 100, 100, 3, 0, 50)], [ent('hero', 100, 100, -5, 0, 50)], [], 'hero'));
  assert.equal(flee.action, 'retreat'); assert.equal(flee.state, 'flee');
  const back = decide(PROFILE_PRESETS.coward_recruit, char('c1', 60, 100, 0, 0,
    [ent('e1', 100, 100, 30, 0, 50)], [ent('hero', 100, 100, 5, 0, 50)], [], 'hero'));
  assert.equal(back.action, 'chase'); assert.equal(back.state, 'return'); assert.equal(back.targetId, 'hero');
});
check('preset greedy: loot before a free kill', () => {
  const i = decide(PROFILE_PRESETS.greedy_mercenary, char('c1', 100, 100, 0, 0,
    [ent('e1', 5, 100, 1, 0, 0)], [], [skill('stab', 'damage', 2, 50)], null, ent('loot-1', 1, 1, 4, 0)));
  assert.equal(i.state, 'loot'); assert.equal(i.targetId, 'loot-1');
});
check('preset duelist: strongest opponent only, ignores weakling', () => {
  const i = decide(PROFILE_PRESETS.honor_duelist, char('c1', 100, 100, 0, 0,
    [ent('weak', 5, 100, 1, 0, 0), ent('champion', 200, 200, 1.5, 0, 50)]));
  assert.equal(i.targetId, 'champion'); assert.equal(i.state, 'duel');
});
check('same scene, nine presets -> visibly different intents', () => {
  const scene = () => char('c1', 45, 100, 0, 0,
    [ent('weak', 15, 100, 4, 0, 10), ent('champion', 200, 200, 5, 0, 80)],
    [ent('hero', 70, 100, 3, 0, 60)],
    [skill('hit', 'damage', 10, 40), skill('mend', 'heal', 8, 60), skill('ward', 'shield', 8, 50)],
    'hero', ent('loot-1', 1, 1, -4, 0));
  const seen = new Set(Object.values(PROFILE_PRESETS).map((p) => {
    const i = decide(p, scene());
    return i.action + ':' + i.state + ':' + i.targetId;
  }));
  assert.ok(seen.size >= 7, [...seen].join(' | '));
});

check('perf smoke: 64 actors x 600 ticks stays bounded', () => {
  const ai = readyAi({ tickBudget: 2000, maxActors: 64 });
  const chars = [];
  for (let n = 0; n < 64; n++) {
    ai.attach('a' + n, n % 2 ? companionProfile : monsterProfile);
    chars.push(char('a' + n, 80, 100, n % 8, n % 5,
      [ent('p1', 60, 100, 3, 3, 40), ent('p2', 90, 100, 6, 1, 20)],
      [ent('ally', 40, 100, 1, 1)], [skill('s1', 'damage', 4, 90), skill('s2', 'heal', 6, 60)]));
  }
  const t0 = Date.now();
  for (let tick = 0; tick < 600; tick++) {
    const r = ai.update(1 / 60, { tick, characters: chars });
    assert.ok(r.opsUsed <= 2000);
  }
  const ms = Date.now() - t0;
  console.log('  perf: 64 actors x 600 ticks in ' + ms + 'ms (node, not device FPS)');
  assert.ok(ms < 5000);
});

// --- mercenary roster + axis generator (headcount-scale variety) ---
function sceneChar(id) {
  return char(id, 70, 100, 0, 0,
    [ent('weak', 15, 100, 2, 0, 5), ent('strong', 300, 300, 5, 0, 90), ent('far', 80, 100, 12, 0, 20), ent('near', 60, 100, 1, 0, 30)],
    [ent('hero', 45, 100, 1, 1, 80), ent('ally2', 85, 100, 3, 3, 0)],
    [skill('dmg', 'damage', 6, 90), skill('heal1', 'heal', 6, 60), skill('shield1', 'shield', 6, 50)],
    'strong', ent('loot1', 1, 1, 2, 2, 0));
}
function distribution(profiles) {
  const ai = readyAi({ tickBudget: 100000, maxActors: 128 });
  const chars = profiles.map((profile, i) => { ai.attach('m' + i, profile); return sceneChar('m' + i); });
  const sigs = new Map();
  for (let tick = 0; tick < 12; tick++) {
    const r = ai.update(1 / 60, { tick, characters: chars });
    assert.equal(r.ok, true);
    for (const intent of r.intents) {
      if (intent.state === 'think_wait' || intent.state === 'budget_deferred') continue;
      if (!sigs.has(intent.characterId)) sigs.set(intent.characterId, intent.action + '/' + intent.state + '/' + intent.targetId);
    }
  }
  return sigs;
}
check('roster: 36+ unique mercenary personalities with name and one-line', () => {
  assert.ok(MERCENARY_ROSTER.length >= 36, String(MERCENARY_ROSTER.length));
  assert.equal(new Set(MERCENARY_ROSTER.map((r) => r.id)).size, MERCENARY_ROSTER.length);
  assert.equal(new Set(MERCENARY_ROSTER.map((r) => r.profile.trait)).size, MERCENARY_ROSTER.length);
  for (const r of MERCENARY_ROSTER) {
    assert.ok(r.nameKo.length > 0 && r.oneLine.length > 0);
    const ai = readyAi(); assert.equal(ai.attach('x', r.profile).ok, true, r.id);
  }
});
check('roster distribution: same scene, personalities actually diverge', () => {
  const sigs = distribution(MERCENARY_ROSTER.map((r) => r.profile));
  assert.equal(sigs.size, MERCENARY_ROSTER.length);
  const distinct = new Set(sigs.values());
  console.log('  roster intents: ' + distinct.size + ' distinct of ' + sigs.size);
  assert.ok(distinct.size >= 18, [...distinct].join(' | '));
});
check('generator: headcount-many unique deterministic profiles, no duplicates', () => {
  const a = generateMercenaryProfiles({ seed: 7, count: 128 });
  const b = generateMercenaryProfiles({ seed: 7, count: 128 });
  assert.equal(a.ok, true); assert.equal(a.count, 128);
  assert.equal(new Set(a.profiles.map((x) => x.combo)).size, 128);
  assert.equal(new Set(a.profiles.map((x) => JSON.stringify(x.axes))).size, 128);
  assert.deepEqual(a.profiles.map((x) => x.combo), b.profiles.map((x) => x.combo));
  const c = generateMercenaryProfiles({ seed: 8, count: 128 });
  assert.notDeepEqual(a.profiles.map((x) => x.combo), c.profiles.map((x) => x.combo));
  for (const axis of PERSONALITY_AXES) assert.ok(a.profiles.every((x) => x.axes[axis] >= 0 && x.axes[axis] <= 3));
  const max = generateMercenaryProfiles({ seed: 0, count: 512 });
  assert.equal(new Set(max.profiles.map((x) => x.combo)).size, 512);
});
check('generator hostile input fails closed', () => {
  assert.equal(generateMercenaryProfiles({ seed: 1, count: 0 }).ok, false);
  assert.equal(generateMercenaryProfiles({ seed: 1, count: 513 }).ok, false);
  assert.equal(generateMercenaryProfiles({ seed: -1, count: 4 }).ok, false);
  assert.equal(generateMercenaryProfiles({ seed: 1, count: 4, extra: 1 }).ok, false);
  assert.equal(generateMercenaryProfiles(null).ok, false);
  const evil = {}; Object.defineProperty(evil, 'seed', { enumerable: true, get() { throw new Error('x'); } });
  evil.count = 4;
  assert.equal(generateMercenaryProfiles(evil).ok, false);
});
check('generated distribution: 64 generated mercenaries diverge in same scene', () => {
  const gen = generateMercenaryProfiles({ seed: 99, count: 64 });
  const sigs = distribution(gen.profiles.map((x) => x.profile));
  assert.equal(sigs.size, 64);
  const distinct = new Set(sigs.values());
  console.log('  generated intents: ' + distinct.size + ' distinct of 64');
  assert.ok(distinct.size >= 10, [...distinct].join(' | '));
});
check('perf: 128 generated mercenaries x 600 ticks within budget', () => {
  const gen = generateMercenaryProfiles({ seed: 3, count: 128 });
  const ai = readyAi({ tickBudget: 4000, maxActors: 128 });
  const chars = gen.profiles.map((x, i) => { ai.attach('g' + i, x.profile); return sceneChar('g' + i); });
  const t0 = Date.now();
  for (let tick = 0; tick < 600; tick++) {
    const r = ai.update(1 / 60, { tick, characters: chars });
    assert.ok(r.opsUsed <= 4000);
  }
  const ms = Date.now() - t0;
  console.log('  perf: 128 mercenaries x 600 ticks in ' + ms + 'ms (node, not device FPS)');
  assert.ok(ms < 5000);
});


check('class: canonical 4 classes, archer alias, paladin rejected', () => {
  assert.deepEqual([...CLASS_ID], ['warrior', 'ranger', 'mage', 'rogue']);
  assert.equal(normalizeClassId('archer'), 'ranger');
  assert.equal(normalizeClassId('paladin'), null);
  const base = { kind: 'companion', tactic: 'balanced', trait: 'cautious', aggression: 0.4, retreatHpRatio: 0.3, weights: { ...W } };
  const ai = readyAi();
  assert.equal(ai.attach('a', { ...base, classId: 'archer', role: 'ranger' }).ok, true);
  assert.equal(ai.attach('b', { ...base, classId: 'paladin', role: 'melee' }).ok, false);
  assert.equal(ai.attach('c', { ...base, classId: 'ranger', role: 'melee' }).ok, false); // class/role mismatch
  assert.equal(ai.attach('d', { ...base, classId: 'mage', role: 'mage', trait: 'berserk' }).ok, false); // trait not in class pool
});
check('class roster: 12 per class, hire cards within spec', () => {
  for (const classId of CLASS_ID) {
    assert.equal(CLASS_ROSTER[classId].length, 12, classId);
    for (const e of CLASS_ROSTER[classId]) {
      assert.equal(e.profile.classId, classId);
      assert.ok(CLASS_TRAIT_POOL[classId].includes(e.profile.trait), e.id);
      const ai = readyAi(); assert.equal(ai.attach('x', e.profile).ok, true, e.id);
      const card = e.hireCard;
      assert.ok(card.nameKo.length >= 1 && card.nameKo.length <= HIRE_CARD_SPEC.nameKoMaxChars, e.id);
      assert.ok(card.oneLine.length >= 1 && card.oneLine.length <= HIRE_CARD_SPEC.oneLineMaxChars, e.id + ' ' + card.oneLine);
      assert.ok(card.tags.length >= HIRE_CARD_SPEC.tagsMin && card.tags.length <= HIRE_CARD_SPEC.tagsMax, e.id);
      assert.equal(card.classId, classId); assert.ok(card.classKo.length > 0);
    }
  }
  assert.equal(HIRE_CARD_SPEC.uiImplementation, 'mockup-confirm-first');
});
check('hire card: funny short one-lines across all rosters, length cap', () => {
  for (const r of MERCENARY_ROSTER) {
    assert.ok(r.oneLine.length <= HIRE_CARD_SPEC.oneLineMaxChars, r.id + ' ' + r.oneLine);
    assert.ok(r.nameKo.length <= HIRE_CARD_SPEC.nameKoMaxChars, r.id);
  }
  const berserk = CLASS_ROSTER.warrior.find((e) => e.profile.trait === 'berserk');
  assert.equal(berserk.hireCard.oneLine, '피 빠질수록 신난다');
  const card = hireCardFor(CLASS_ROSTER.ranger[0].profile);
  assert.equal(card.ok, true);
  assert.ok(card.hireCard.oneLine.length <= HIRE_CARD_SPEC.oneLineMaxChars);
  assert.equal(hireCardFor(companionProfile).ok, false); // legacy profile has no class
});
check('class generator: headcount-many unique, single class, pool traits, hire cards', () => {
  for (const classId of ['warrior', 'archer', 'mage', 'rogue']) {
    const gen = generateClassMercenaryProfiles({ seed: 11, count: 128, classId });
    assert.equal(gen.ok, true, classId);
    const canon = normalizeClassId(classId);
    assert.equal(new Set(gen.profiles.map((x) => x.combo)).size, 128);
    for (const x of gen.profiles) {
      assert.equal(x.classId, canon);
      assert.equal(x.profile.classId, canon);
      assert.ok(CLASS_TRAIT_POOL[canon].includes(x.profile.trait));
      assert.ok(x.hireCard.tags.length >= 2 && x.hireCard.tags.length <= 3);
      assert.ok(x.hireCard.oneLine.length <= HIRE_CARD_SPEC.oneLineMaxChars);
    }
  }
  assert.equal(generateClassMercenaryProfiles({ seed: 1, count: 4, classId: 'paladin' }).ok, false);
  assert.equal(generateClassMercenaryProfiles({ seed: 1, count: 4 }).ok, false);
  const mixed = generateMercenaryProfiles({ seed: 5, count: 128 });
  assert.deepEqual([...new Set(mixed.profiles.map((x) => x.classId))].sort(), [...CLASS_ID].sort());
});
check('class gate: ranger/mage never melee-charge, warrior holds line, rogue flanks', () => {
  const mk = (classId, role, trait, tactic = 'balanced') => ({ kind: 'companion', classId, role, tactic, trait, aggression: 0.9, retreatHpRatio: 0.1, weights: { ...W } });
  const close = (id) => char(id, 90, 100, 0, 0, [ent('near', 80, 100, 1, 0, 30), ent('weak', 10, 100, 6, 0, 0)],
    [ent('hero', 90, 100, 1, 1, 0)], [skill('dmg', 'damage', 6, 90), skill('shield1', 'shield', 6, 50)], 'hero');
  assert.equal(decide(mk('ranger', 'ranger', 'cautious'), close('r1')).action, 'retreat');
  assert.equal(decide(mk('mage', 'mage', 'zealot', 'focus'), close('m1')).action, 'retreat');
  const warriorRetreat = { ...mk('warrior', 'melee', 'none', 'retreat') };
  const wIntent = decide(warriorRetreat, close('w1'));
  assert.equal(wIntent.action, 'retreat'); // explicit order outranks class gate (DOT P0)
  assert.equal(wIntent.state, 'ordered_retreat');
  const rogueDuel = decide(mk('rogue', 'skirmisher', 'duelist_weak', 'focus'),
    char('g1', 90, 100, 0, 0, [ent('strong', 300, 300, 2, 0, 90), ent('weak', 10, 100, 4, 0, 0)], [], [skill('dmg', 'damage', 6, 90)]));
  assert.equal(rogueDuel.targetId, 'weak');
});
check('same personality, different class: intents diverge', () => {
  const mk = (classId, role) => ({ kind: 'companion', classId, role, tactic: 'focus', trait: 'coward', aggression: 0.8, retreatHpRatio: 0.1, weights: { ...W } });
  const scene = (id) => char(id, 90, 100, 0, 0,
    [ent('strong', 300, 300, 2, 0, 90), ent('weak', 10, 100, 5, 0, 0)],
    [ent('hero', 90, 100, 1, 1, 0)], [skill('dmg', 'damage', 6, 90)], 'strong');
  const sigs = new Set();
  for (const [classId, role] of [['warrior', 'melee'], ['ranger', 'ranger'], ['mage', 'mage'], ['rogue', 'skirmisher']]) {
    const i = decide(mk(classId, role), scene('c_' + classId));
    sigs.add(i.action + '/' + i.state + '/' + i.targetId);
  }
  console.log('  coward x4 classes: ' + [...sigs].join(' | '));
  assert.ok(sigs.size >= 3, [...sigs].join(' | '));
});
check('class roster distribution: 48 class mercenaries diverge', () => {
  const all = CLASS_ID.flatMap((c) => CLASS_ROSTER[c].map((e) => e.profile));
  const sigs = distribution(all);
  const distinct = new Set(sigs.values());
  console.log('  class roster intents: ' + distinct.size + ' distinct of ' + sigs.size);
  assert.ok(distinct.size >= 12, [...distinct].join(' | '));
});


check('hire detail: behavior/strength/weakness/synergy, selected-only, caps', () => {
  assert.equal(HIRE_CARD_SPEC.detailVisibility, 'selected-only');
  const cards = [...CLASS_ID.flatMap((c) => CLASS_ROSTER[c].map((e) => e.hireCard)),
    ...generateMercenaryProfiles({ seed: 2, count: 64 }).profiles.map((x) => x.hireCard)];
  for (const card of cards) {
    assert.ok(card.oneLine.length <= HIRE_CARD_SPEC.oneLineMaxChars);
    for (const f of HIRE_CARD_SPEC.detailFields) {
      assert.ok(typeof card.detail[f] === 'string' && card.detail[f].length > 0, f);
      assert.ok(card.detail[f].length <= HIRE_CARD_SPEC.detailMaxChars, f + ' ' + card.detail[f]);
    }
  }
  const berserk = CLASS_ROSTER.warrior.find((e) => e.profile.trait === 'berserk').hireCard;
  assert.equal(berserk.oneLine, '피 빠질수록 신난다');
  assert.ok(berserk.detail.behavior.includes('피'));
  assert.ok(berserk.detail.weakness.length > 0 && berserk.detail.synergy.length > 0);
});

// --- v2: DOT HOLD counterexamples ---
check('dot hold: prototype class ids, generated id collision, class swap gate', () => {
  for (const bad of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) assert.equal(normalizeClassId(bad), null, bad);
  assert.equal(generateClassMercenaryProfiles({ seed: 7, count: 4, classId: 'constructor' }).ok, false);
  const ids = new Set();
  for (const c of CLASS_ID) for (const x of generateClassMercenaryProfiles({ seed: 7, count: 12, classId: c }).profiles) ids.add(x.id);
  assert.equal(ids.size, 48);
  const ai = readyAi();
  const ranger = { kind: 'companion', classId: 'ranger', role: 'ranger', tactic: 'balanced', trait: 'cautious', aggression: 0.4, retreatHpRatio: 0.3, weights: { ...W } };
  ai.attach('r1', ranger);
  assert.equal(ai.swapProfile('r1', { ...ranger, classId: 'warrior', role: 'melee', trait: 'berserk' }).reason, 'CLASS_CHANGE_REQUIRES_REATTACH');
  const { classId, ...legacy } = ranger;
  assert.equal(ai.swapProfile('r1', legacy).reason, 'CLASS_CHANGE_REQUIRES_REATTACH');
  assert.equal(ai.swapProfile('r1', { ...ranger, trait: 'sniper' }).ok, true);
});
check('dot hold: retreat order, team id overlap, hp0 budget, range honesty', () => {
  const aggressive = { ...companionProfile, tactic: 'retreat', aggression: 1, trait: 'hothead', role: 'brute' };
  assert.equal(decide(aggressive, char('c1', 90, 100, 0, 0, [ent('e1', 100, 100, 2, 0, 50)])).action, 'retreat');
  const berserkOrder = { ...aggressive, trait: 'berserk' };
  assert.notEqual(decide(berserkOrder, char('c1', 90, 100, 0, 0, [ent('e1', 100, 100, 2, 0, 50)])).action, 'retreat');
  const overlap = readyAi(); overlap.attach('c1', companionProfile);
  assert.equal(overlap.update(1 / 60, { tick: 0, characters: [char('c1', 90, 100, 0, 0,
    [ent('x', 50, 100, 2, 0)], [ent('x', 50, 100, 1, 0)])] }).ok, false);
  const tight = readyAi({ tickBudget: 16 });
  tight.attach('d1', monsterProfile);
  const dead = tight.update(1 / 60, { tick: 0, characters: [char('d1', 0, 100, 0, 0,
    [ent('a', 1, 1, 1, 0), ent('b', 1, 1, 2, 0), ent('c', 1, 1, 3, 0), ent('d', 1, 1, 4, 0), ent('e', 1, 1, 5, 0)])] });
  assert.equal(dead.intents[0].action, 'dead');
  const far = decide({ ...monsterProfile, role: 'mage' },
    char('m1', 100, 100, 0, 0, [ent('e1', 100, 100, 20, 0, 10)], [], [skill('weak', 'damage', 30, 1)]));
  assert.notEqual(far.action, 'attack');
});
check('dot hold: proxy dispose during snapshot, emit dispose single batch', () => {
  const ai = readyAi(); ai.attach('m1', monsterProfile);
  const evil = new Proxy({ tick: 0, characters: [char('m1', 100, 100, 0, 0)] }, {
    ownKeys(t) { ai.dispose(); return Reflect.ownKeys(t); },
  });
  const r = ai.update(1 / 60, evil);
  assert.equal(r.ok, false); assert.equal(r.reason, 'DISPOSED'); // v2.1: dispose during snapshot aborts, no emit
  assert.equal(ai.update(1 / 60, { tick: 12, characters: [] }).reason, 'DISPOSED');
  let batches = 0;
  const ai2 = makeAi(); ai2.init({ hostId: 'h', emitIntent: () => { batches += 1; ai2.dispose(); } });
  ai2.attach('a', monsterProfile); ai2.attach('b', monsterProfile);
  const r2 = ai2.update(1 / 60, { tick: 0, characters: [char('a', 100, 100, 0, 0), char('b', 100, 100, 1, 0)] });
  assert.equal(r2.ok, true); assert.equal(batches, 1);
  assert.equal(ai2.update(1 / 60, { tick: 12, characters: [] }).reason, 'DISPOSED');
});

// --- v2 features ---
check('v2 memory: affinity/grudge/trust/trauma/obedience + grudge hunt', () => {
  const ai = readyAi(); ai.attach('c1', { ...companionProfile, tactic: 'balanced', trait: 'none', role: 'melee' });
  assert.equal(ai.recordEvent({ type: 'saved_by_player', characterId: 'c1', targetId: null, amount: 1, tick: 0 }).ok, true);
  assert.equal(ai.recordEvent({ type: 'ally_died', characterId: 'c1', targetId: null, amount: 1, tick: 1 }).ok, true);
  assert.equal(ai.recordEvent({ type: 'order_followed', characterId: 'c1', targetId: null, amount: 1, tick: 2 }).ok, true);
  const mem = ai.memoryOf('c1').memory;
  assert.ok(mem.affinity > 0 && mem.trust > 0.5 && mem.trauma > 0 && mem.obedience > 0.5);
  assert.equal(ai.recordEvent({ type: 'harmed_by', characterId: 'c1', targetId: 'e9', amount: 1, tick: 3 }).ok, true);
  const r = ai.update(1 / 60, { tick: 0, characters: [char('c1', 90, 100, 0, 0,
    [ent('e1', 10, 100, 1, 0, 0), ent('e9', 90, 100, 2, 0, 0)])] });
  assert.equal(r.intents[0].state, 'grudge'); assert.equal(r.intents[0].targetId, 'e9');
  assert.equal(ai.recordEvent({ type: 'nope', characterId: 'c1', targetId: null, amount: 1, tick: 0 }).ok, false);
  assert.ok(MEMORY_EVENT.includes('witnessed_death'));
});
check('v2 morale: ally deaths + outnumbered break fragile, fearless holds', () => {
  const scene = (id) => char(id, 90, 100, 0, 0,
    [ent('e1', 90, 100, 3, 0, 50), ent('e2', 90, 100, 4, 0, 50), ent('e3', 90, 100, 5, 0, 50), ent('e4', 90, 100, 6, 0, 50)],
    [ent('dead1', 0, 100, 1, 0), ent('dead2', 0, 100, 1, 1)]);
  const coward = { ...companionProfile, trait: 'coward', tactic: 'balanced', role: 'melee', aggression: 0.5, retreatHpRatio: 0.1 };
  const zealot = { ...coward, trait: 'zealot' };
  assert.ok(moraleFor(coward, scene('x'), null).morale < moraleFor(zealot, scene('x'), null).morale);
  const ai = readyAi(); ai.attach('c1', coward);
  ai.recordEvent({ type: 'witnessed_death', characterId: 'c1', targetId: null, amount: 1, tick: 0 });
  const r = ai.update(1 / 60, { tick: 0, characters: [scene('c1')] });
  assert.equal(r.intents[0].state, 'morale_break');
  assert.ok(r.intents[0].morale < 0.25);
});
check('v2 squad: shared focus, healer protection, formation anchor', () => {
  const ai = readyAi();
  ai.attach('w1', { kind: 'companion', classId: 'warrior', role: 'melee', tactic: 'balanced', trait: 'disciplined', aggression: 0.6, retreatHpRatio: 0.1, weights: { ...W } });
  const r = ai.update(1 / 60, { tick: 0,
    characters: [char('w1', 90, 100, 0, 0, [ent('weak', 10, 100, 2, 0, 0), ent('boss', 300, 300, 3, 0, 90)],
      [ent('healer', 80, 100, 1, 0)], [skill('shield1', 'shield', 6, 50)], null)],
    events: [], squad: { focusTargetId: 'boss', healerId: 'healer', anchorX: 0, anchorY: 0 }, boss: null });
  assert.equal(r.intents[0].state, 'protect_healer');
  const ai2 = readyAi();
  ai2.attach('w1', { kind: 'companion', classId: 'warrior', role: 'melee', tactic: 'balanced', trait: 'disciplined', aggression: 0.6, retreatHpRatio: 0.1, weights: { ...W } });
  const r2 = ai2.update(1 / 60, { tick: 0, characters: [char('w1', 90, 100, 10, 10)],
    events: [], squad: { focusTargetId: null, healerId: null, anchorX: 0, anchorY: 0 }, boss: null });
  assert.equal(r2.intents[0].state, 'formation');
});
check('v2 bark: personality line with cooldown, boss phases switch', () => {
  const ai = readyAi();
  ai.attach('b1', { ...companionProfile, trait: 'berserk', tactic: 'balanced', role: 'brute', aggression: 1, retreatHpRatio: 0 });
  const scene = char('b1', 30, 100, 0, 0, [ent('e1', 90, 100, 1, 0, 50)]);
  const r = ai.update(1 / 60, { tick: 0, characters: [scene] });
  assert.ok(r.intents[0].bark && r.intents[0].bark.textKo.length > 0);
  const r2 = ai.update(1 / 60, { tick: 12, characters: [scene] });
  assert.equal(r2.intents[0].bark, null); // cooldown
  assert.equal(bossPhaseFor(0.9).phase, 1); assert.equal(bossPhaseFor(0.5).phase, 2);
  assert.equal(bossPhaseFor(0.2).phase, 3); assert.equal(bossPhaseFor(2).ok, false);
  const bossAi = readyAi(); bossAi.attach('boss', monsterProfile);
  let bossTick = 0; // one execution per tick: variant scenes advance tick
  const mk = (hp) => bossAi.update(1 / 60, { tick: (bossTick += 12) - 12, characters: [char('boss', hp, 1000, 0, 0,
    [ent('weak', 10, 100, 2, 0, 0), ent('strong', 300, 300, 3, 0, 90)], [], [skill('dmg', 'damage', 6, 90)])],
    events: [], squad: null, boss: { characterId: 'boss' } }).intents[0];
  assert.equal(mk(900).bossPhase, 1);
  assert.equal(mk(500).state, 'boss_phase2');
  const p3 = mk(200); assert.equal(p3.state, 'boss_phase3_enrage'); assert.equal(p3.targetId, 'weak');
});
check('v2 serialize/restore: roundtrip, checksum, stale revision, atomic reject', () => {
  const ai = readyAi();
  ai.attach('c1', { kind: 'companion', classId: 'ranger', role: 'ranger', tactic: 'focus', trait: 'sniper', aggression: 0.7, retreatHpRatio: 0.4, weights: { ...W } });
  ai.recordEvent({ type: 'player_helped', characterId: 'c1', targetId: null, amount: 1, tick: 0 });
  const snap = ai.serialize();
  assert.equal(snap.ok, true);
  const ai2 = readyAi();
  assert.equal(ai2.restore({ snapshot: snap.snapshot, expectedRevision: 0 }).ok, true);
  assert.deepEqual(ai2.attachedIds().ids, ['c1']);
  assert.ok(ai2.memoryOf('c1').memory.affinity > 0);
  assert.equal(ai2.restore({ snapshot: snap.snapshot, expectedRevision: 0 }).reason, 'STALE_REVISION');
  const tampered = JSON.parse(JSON.stringify(snap.snapshot));
  tampered.slots[0].memory.trust = 1;
  const ai3 = readyAi();
  assert.equal(ai3.restore({ snapshot: tampered, expectedRevision: 0 }).ok, false);
  assert.deepEqual(ai3.attachedIds().ids, []);
});
check('v2 perf guardrails: think cap, distance stagger, degradation, size budget', () => {
  const src = readFileSync(new URL('../src/muse/dark_salt_light_ai_v1.js', import.meta.url));
  assert.ok(src.length <= PERF_BUDGET.maxModuleBytes, src.length + ' > ' + PERF_BUDGET.maxModuleBytes);
  const ai = readyAi({ tickBudget: 100000, maxActors: 256, maxThinkPerTick: 8 });
  const chars = [];
  for (let n = 0; n < 64; n++) { ai.attach('a' + n, monsterProfile); chars.push(char('a' + n, 90, 100, 0, 0, [ent('e', 90, 100, 2, 0, 10)])); }
  const r = ai.update(1 / 60, { tick: 0, characters: chars });
  assert.ok(r.perf.decided <= 8, JSON.stringify(r.perf));
  assert.equal(r.perf.degradationLevel, 1);
  assert.equal(r.perf.features.bark, false); // budget first, bark off
  // far actors think rarely: same actor, far enemy, most ticks hold
  const farAi = readyAi({ maxThinkPerTick: 16 });
  farAi.attach('f1', monsterProfile);
  let holds = 0;
  for (let tick = 0; tick < 48; tick++) {
    const rr = farAi.update(1 / 60, { tick, characters: [char('f1', 90, 100, 0, 0, [ent('e', 90, 100, 60, 0, 10)])] });
    if (rr.intents[0].state === 'think_wait') holds += 1;
  }
  assert.ok(holds >= 40, 'far holds ' + holds);
});
check('v2 bench: 32/64/128/256 actors ms/tick within caps (node, not device FPS)', () => {
  for (const n of [32, 64, 128, 256]) {
    const ai = readyAi({ tickBudget: 4000, maxActors: 256, maxThinkPerTick: 16 });
    const chars = [];
    for (let i = 0; i < n; i++) {
      ai.attach('a' + i, i % 2 ? companionProfile : monsterProfile);
      chars.push(char('a' + i, 80, 100, i % 8, i % 5,
        [ent('p1', 60, 100, 3, 3, 40), ent('p2', 90, 100, 6, 1, 20)],
        [ent('ally', 40, 100, 1, 1)], [skill('s1', 'damage', 4, 90), skill('s2', 'heal', 6, 60)]));
    }
    const ticks = 300; const t0 = Date.now();
    for (let tick = 0; tick < ticks; tick++) {
      const r = ai.update(1 / 60, { tick, characters: chars });
      assert.ok(r.opsUsed <= 4000 && r.perf.decided <= 16);
    }
    const msPerTick = (Date.now() - t0) / ticks;
    console.log('  bench ' + n + ' actors: ' + msPerTick.toFixed(3) + ' ms/tick (node, not device FPS)');
    assert.ok(msPerTick < 16, n + ' actors ' + msPerTick);
  }
});


// --- v2.1 DOT HOLD 8151690798 + 8151975146 regressions ---
const prof2 = (o = {}) => ({ kind: 'companion', role: 'melee', tactic: 'balanced', trait: 'none', aggression: 0.6, retreatHpRatio: 0.15, weights: { ...W }, ...o });
check('hold1: dispose during snapshot aborts every entry point, emit never fires', () => {
  let emitted = 0;
  const ai = makeAi(); ai.init({ hostId: 'h', emitIntent: () => { emitted += 1; } });
  ai.attach('m1', monsterProfile);
  const evil = new Proxy({ tick: 0, characters: [char('m1', 100, 100, 0, 0)] },
    { ownKeys(t) { ai.dispose(); return Reflect.ownKeys(t); } });
  assert.equal(ai.update(1 / 60, evil).reason, 'DISPOSED');
  assert.equal(emitted, 0); // emit 중단
  // sibling paths: attach/swap/record/restore/init proxy-dispose
  for (const mode of ['attach', 'swap', 'record', 'restore', 'init']) {
    const a = mode === 'init' ? makeAi() : readyAi();
    if (mode !== 'init') a.attach('m1', monsterProfile);
    const snap = mode === 'restore' ? a.serialize().snapshot : null;
    const rev = mode === 'restore' ? a.attachedIds().revision : 0;
    const payload = mode === 'attach' ? { ...monsterProfile }
      : mode === 'swap' ? { ...monsterProfile, trait: 'berserk' }
      : mode === 'record' ? { type: 'player_helped', characterId: 'm1', targetId: null, amount: 1, tick: 0 }
      : mode === 'restore' ? { snapshot: snap, expectedRevision: rev } : { hostId: 'h' };
    const proxy = new Proxy(payload, { ownKeys(t) { a.dispose(); return Reflect.ownKeys(t); } });
    const r = mode === 'attach' ? a.attach('m2', proxy) : mode === 'swap' ? a.swapProfile('m1', proxy)
      : mode === 'record' ? a.recordEvent(proxy) : mode === 'restore' ? a.restore(proxy) : a.init(proxy);
    assert.equal(r.ok, false, mode); assert.equal(r.reason, 'DISPOSED', mode);
    assert.equal(a.attach('z', monsterProfile).reason, 'DISPOSED', mode); // no resurrection
  }
  // reentry from inside snapshot trap: all mutators blocked
  const a2 = readyAi(); a2.attach('m1', monsterProfile);
  const inner = {};
  const evil2 = new Proxy({ tick: 0, characters: [char('m1', 100, 100, 0, 0)] }, {
    ownKeys(t) {
      inner.attach = a2.attach('m2', monsterProfile).reason;
      inner.swap = a2.swapProfile('m1', monsterProfile).reason;
      inner.record = a2.recordEvent({ type: 'player_helped', characterId: 'm1', targetId: null, amount: 1, tick: 0 }).reason;
      inner.detach = a2.detach('m1').reason;
      inner.update = a2.update(1 / 60, { tick: 0, characters: [] }).reason;
      return Reflect.ownKeys(t);
    },
  });
  assert.equal(a2.update(1 / 60, evil2).ok, true);
  assert.deepEqual(inner, { attach: 'REENTRANT', swap: 'REENTRANT', record: 'REENTRANT', detach: 'REENTRANT', update: 'REENTRANT' });
});
check('hold2: emit batch receipt, indeterminate failure, idempotent retry, event dedupe', () => {
  let batches = 0; const seenBatchIds = [];
  const ai = makeAi();
  ai.init({ hostId: 'h', emitIntent: (r) => { batches += 1; seenBatchIds.push(r.batchId); throw new Error('host died'); } });
  ai.attach('c1', prof2());
  const state = { tick: 0, characters: [char('c1', 90, 100, 0, 0, [ent('e1', 90, 100, 2, 0, 10)])],
    events: [{ eventId: 'ev-1', type: 'harmed_by', characterId: 'c1', targetId: 'e1', amount: 1, tick: 0 }], squad: null, boss: null };
  const r1 = ai.update(1 / 60, state);
  assert.equal(r1.ok, false); assert.equal(r1.reason, 'HOST_EMIT_FAILED');
  assert.equal(r1.emitStatus, 'indeterminate'); assert.equal(r1.batchId, seenBatchIds[0]);
  assert.equal(r1.intents.length, 1); // host can dedupe/apply by batchId
  const r2 = ai.update(1 / 60, state); // identical retry: replay, no re-emit/re-apply
  assert.equal(r2.replayed, true); assert.equal(r2.batchId, r1.batchId); assert.equal(batches, 1);
  assert.equal(ai.memoryOf('c1').memory.eventsSeen, 1);
  // same eventId in a later batch: duplicate skipped; conflict rejected
  const later = { ...state, tick: 12 };
  const ai2 = readyAi(); ai2.attach('c1', prof2());
  assert.equal(ai2.update(1 / 60, state).duplicateEvents, 0);
  assert.equal(ai2.update(1 / 60, later).duplicateEvents, 1);
  assert.equal(ai2.memoryOf('c1').memory.eventsSeen, 1);
  const conflict = { ...state, tick: 24, events: [{ eventId: 'ev-1', type: 'player_helped', characterId: 'c1', targetId: null, amount: 1, tick: 0 }] };
  assert.equal(ai2.update(1 / 60, conflict).reason, 'EVENT_ID_CONFLICT');
  // legacy event without id: identical payload deduped across paths
  const legacy = { type: 'player_helped', characterId: 'c1', targetId: null, amount: 1, tick: 5 };
  assert.equal(ai2.recordEvent(legacy).duplicate, false);
  assert.equal(ai2.recordEvent(legacy).duplicate, true);
  assert.equal(ai2.recordEvent({ eventId: 'ev-1', type: 'harmed_by', characterId: 'c1', targetId: 'e1', amount: 1, tick: 0 }).duplicate, true);
  // duplicate inside one batch applied once
  const ai3 = readyAi(); ai3.attach('c1', prof2());
  const dupBatch = { tick: 0, characters: [char('c1', 90, 100, 0, 0)], events: [{ ...legacy, tick: 0 }, { ...legacy, tick: 0 }], squad: null, boss: null };
  const rd = ai3.update(1 / 60, dupBatch);
  assert.equal(rd.duplicateEvents, 1); assert.equal(ai3.memoryOf('c1').memory.eventsSeen, 1);
});
check('hold3: restore stale snapshot, cross-class, config mismatch, ledger survives', () => {
  const ranger = { kind: 'companion', classId: 'ranger', role: 'ranger', tactic: 'focus', trait: 'sniper', aggression: 0.7, retreatHpRatio: 0.4, weights: { ...W } };
  const warrior = { kind: 'companion', classId: 'warrior', role: 'melee', tactic: 'balanced', trait: 'berserk', aggression: 0.9, retreatHpRatio: 0.1, weights: { ...W } };
  const src = readyAi(); src.attach('c1', warrior);
  src.recordEvent({ eventId: 'ev-9', type: 'player_helped', characterId: 'c1', targetId: null, amount: 1, tick: 0 });
  const snap = src.serialize().snapshot;
  const dst = readyAi(); dst.attach('c1', ranger);
  assert.equal(dst.restore({ snapshot: snap, expectedRevision: dst.attachedIds().revision }).reason, 'CLASS_CHANGE_REQUIRES_REATTACH');
  const fresh = readyAi();
  assert.equal(fresh.restore({ snapshot: snap, expectedRevision: 0 }).ok, true);
  assert.equal(fresh.recordEvent({ eventId: 'ev-9', type: 'player_helped', characterId: 'c1', targetId: null, amount: 1, tick: 0 }).duplicate, true);
  // stale: older snapshot into live module
  const live = readyAi(); live.attach('c1', ranger);
  const oldSnap = live.serialize().snapshot;
  live.recordEvent({ type: 'player_helped', characterId: 'c1', targetId: null, amount: 1, tick: 0 });
  assert.equal(live.restore({ snapshot: oldSnap, expectedRevision: live.attachedIds().revision }).reason, 'STALE_SNAPSHOT');
  assert.equal(live.restore({ snapshot: oldSnap, expectedRevision: 999 }).reason, 'STALE_REVISION');
  // config binding: different seed module rejects
  const other = makeAi({ seed: 999 }); other.init({ hostId: 'h' });
  assert.equal(other.restore({ snapshot: snap, expectedRevision: 0 }).reason, 'SNAPSHOT_CONFIG_MISMATCH');
});
check('hold4: nested getter throw isolated at every level, state unchanged', () => {
  const boom = (obj, key) => { Object.defineProperty(obj, key, { enumerable: true, get() { throw new Error('boom'); } }); return obj; };
  const ai = readyAi(); ai.attach('c1', prof2());
  const before = ai.attachedIds().revision;
  const cases = [
    () => ai.attach('x1', { ...prof2(), weights: boom({ ...W }, 'heal') }),
    () => ai.swapProfile('c1', boom({ ...prof2() }, 'trait')),
    () => ai.recordEvent(boom({ type: 'player_helped', characterId: 'c1', targetId: null, amount: 1, tick: 0 }, 'amount')),
    () => ai.update(1 / 60, { tick: 0, characters: [boom(char('c1', 90, 100, 0, 0), 'hostiles')] }),
    () => ai.update(1 / 60, { tick: 0, characters: [char('c1', 90, 100, 0, 0, [boom(ent('e1', 90, 100, 1, 0), 'hp')])] }),
    () => ai.update(1 / 60, { tick: 0, characters: [char('c1', 90, 100, 0, 0, [], [], [boom(skill('s', 'damage', 2, 90), 'power')])] }),
    () => ai.update(1 / 60, { tick: 0, characters: [char('c1', 90, 100, 0, 0)], events: [], squad: boom({ focusTargetId: null, healerId: null, anchorX: 0, anchorY: 0 }, 'anchorX'), boss: null }),
    () => ai.update(1 / 60, boom({ tick: 0, characters: [] }, 'tick')),
  ];
  for (const fn of cases) assert.equal(fn().ok, false);
  const snap = JSON.parse(JSON.stringify(ai.serialize().snapshot));
  snap.slots[0].memory = boom({ ...snap.slots[0].memory }, 'trust');
  assert.equal(ai.restore({ snapshot: snap, expectedRevision: ai.attachedIds().revision }).ok, false);
  assert.equal(ai.attachedIds().revision, before);
  assert.equal(ai.update(1 / 60, { tick: 0, characters: [char('c1', 90, 100, 0, 0)] }).ok, true);
});
check('hold5: explicit retreat beats squad/boss/grudge/morale/loot, berserk marked', () => {
  const retreat = prof2({ tactic: 'retreat', aggression: 1, trait: 'hothead', role: 'brute' });
  const squadState = (c) => ({ tick: 0, characters: [c], events: [],
    squad: { focusTargetId: 'e1', healerId: 'healer', anchorX: 0, anchorY: 0 }, boss: null });
  const a1 = readyAi(); a1.attach('c1', retreat);
  assert.equal(a1.update(1 / 60, squadState(char('c1', 90, 100, 0, 0,
    [ent('e1', 90, 100, 2, 0, 50)], [ent('healer', 80, 100, 1, 0)], [skill('sh', 'shield', 6, 50)]))).intents[0].state, 'ordered_retreat');
  const a2 = readyAi(); a2.attach('c1', retreat);
  assert.equal(a2.update(1 / 60, { tick: 0, characters: [char('c1', 90, 100, 10, 10)], events: [],
    squad: { focusTargetId: null, healerId: null, anchorX: 0, anchorY: 0 }, boss: null }).intents[0].state, 'ordered_retreat');
  assert.equal(decide({ ...retreat, kind: 'monster' }, char('boss', 200, 1000, 0, 0, [ent('e1', 90, 100, 2, 0, 10)]),
    {}, { events: [], squad: null, boss: { characterId: 'boss' } }).state, 'ordered_retreat');
  assert.equal(decide(prof2({ tactic: 'retreat', trait: 'greedy', role: 'skirmisher' }),
    char('c1', 90, 100, 0, 0, [], [], [], null, ent('loot1', 1, 1, 4, 0))).state, 'ordered_retreat');
  const berserk = decide(prof2({ tactic: 'retreat', trait: 'berserk', role: 'brute', aggression: 1 }),
    char('c1', 90, 100, 0, 0, [ent('e1', 90, 100, 2, 0, 50)]));
  assert.notEqual(berserk.action, 'retreat'); assert.equal(berserk.orderIgnored, 'berserk');
  // retreat bypasses think-wait and tick budget like death
  const tight = readyAi({ tickBudget: 16 }); tight.attach('c1', retreat);
  const many = [ent('a', 90, 100, 1, 0, 10), ent('b', 90, 100, 2, 0), ent('c', 90, 100, 3, 0), ent('d', 90, 100, 4, 0), ent('e', 90, 100, 5, 0)];
  assert.equal(tight.update(1 / 60, { tick: 1, characters: [char('c1', 90, 100, 0, 0, many)] }).intents[0].state, 'ordered_retreat');
});
check('hold6: cached keep_intent revalidated (dead target / ready / range), valid kept', () => {
  function farScene(enemy, skills) {
    const ai = readyAi({ tickBudget: 100000, maxActors: 256, maxThinkPerTick: 16 });
    const chars = [];
    for (let i = 0; i < 129; i++) {
      ai.attach('a' + String(i).padStart(3, '0'), prof2({ role: 'mage' }));
      chars.push(char('a' + String(i).padStart(3, '0'), 90, 100, 0, 0, [ent('far', 90, 100, 60, 0, 10)]));
    }
    chars[0] = char('a000', 90, 100, 0, 0, [enemy], [], skills);
    return { ai, chars };
  }
  // valid keep: chase far living target, move recomputed
  {
    const { ai, chars } = farScene(ent('e1', 90, 100, 30, 0, 10), []);
    assert.equal(ai.update(1 / 60, { tick: 0, characters: chars }).intents[0].action, 'chase');
    chars[0] = char('a000', 90, 100, 0, 0, [ent('e1', 90, 100, 0, 30, 10)]);
    const kept = ai.update(1 / 60, { tick: 1, characters: chars }).intents[0];
    assert.equal(kept.state, 'keep_intent'); assert.ok(kept.move.y > 0.99 && Math.abs(kept.move.x) < 0.01);
  }
  // dead target: stale, not kept
  {
    const { ai, chars } = farScene(ent('e1', 90, 100, 30, 0, 10), []);
    ai.update(1 / 60, { tick: 0, characters: chars });
    chars[0] = char('a000', 90, 100, 0, 0, [ent('e1', 0, 100, 30, 0, 10)]);
    assert.equal(ai.update(1 / 60, { tick: 1, characters: chars }).intents[0].state, 'stale_intent');
  }
  // skill cooldown + out of range: stale
  for (const variant of ['cooldown', 'range']) {
    const { ai, chars } = farScene(ent('e1', 90, 100, 30, 0, 10), [skill('bolt', 'damage', 40, 90)]);
    assert.equal(ai.update(1 / 60, { tick: 0, characters: chars }).intents[0].action, 'skill', variant);
    chars[0] = variant === 'cooldown'
      ? char('a000', 90, 100, 0, 0, [ent('e1', 90, 100, 30, 0, 10)], [], [skill('bolt', 'damage', 40, 90, false)])
      : char('a000', 90, 100, 0, 0, [ent('e1', 90, 100, 50, 0, 10)], [], [skill('bolt', 'damage', 40, 90)]);
    assert.equal(ai.update(1 / 60, { tick: 1, characters: chars }).intents[0].state, 'stale_intent', variant);
  }
});
check('hold926: team loot overlap, selectable skills, oversized liveness, ops estimate', () => {
  const overlap = readyAi(); overlap.attach('c1', prof2({ trait: 'greedy', role: 'skirmisher' }));
  assert.equal(overlap.update(1 / 60, { tick: 0, characters: [char('c1', 90, 100, 0, 0,
    [ent('x', 90, 100, 1, 0)], [], [], null, ent('x', 1, 1, 4, 0))] }).ok, false);
  const picked = decide(prof2({ role: 'mage' }), char('m1', 100, 100, 0, 0,
    [ent('e1', 100, 100, 20, 0, 10)], [], [skill('nuke', 'damage', 2, 200), skill('bolt', 'damage', 30, 90)]));
  assert.equal(picked.skillId, 'bolt'); // in-range weaker beats out-of-range stronger
  const healPicked = decide({ ...companionProfile, tactic: 'heal' }, char('c1', 90, 100, 0, 0,
    [ent('e1', 90, 100, 9, 0, 10)], [ent('ally', 20, 100, 5, 0)],
    [skill('bigmend', 'heal', 2, 200), skill('mend', 'heal', 6, 60)]));
  assert.equal(healPicked.action, 'heal'); assert.equal(healPicked.skillId, 'mend');
  const zeroPower = decide({ ...companionProfile, tactic: 'heal' }, char('c1', 90, 100, 0, 0,
    [], [ent('ally', 20, 100, 2, 0)], [skill('mend', 'heal', 6, 0)]));
  assert.notEqual(zeroPower.action, 'heal');
  // alive actor whose ops exceed whole budget still decides (flagged)
  const tight = readyAi({ tickBudget: 16 }); tight.attach('m1', monsterProfile);
  const r = tight.update(1 / 60, { tick: 0, characters: [char('m1', 90, 100, 0, 0,
    [ent('a', 90, 100, 1, 0, 10), ent('b', 90, 100, 2, 0), ent('c', 90, 100, 3, 0), ent('d', 90, 100, 4, 0), ent('e', 90, 100, 5, 0)])] });
  assert.notEqual(r.intents[0].state, 'budget_deferred');
  assert.equal(r.perf.overBudget, true); assert.equal(r.opsEstimated, true);
  assert.ok(r.perf.snapshotOpsEstimate > 0 && r.perf.totalOpsEstimate >= r.opsUsed);
});
check('hold926: starvation bound + frame-rate independent think', () => {
  const ai = readyAi({ tickBudget: 100000, maxActors: 128, maxThinkPerTick: 8 });
  const chars = [];
  for (let i = 0; i < 128; i++) { ai.attach('a' + i, monsterProfile); chars.push(char('a' + i, 90, 100, 0, 0, [ent('e', 90, 100, 2, 0, 10)])); }
  const last = new Map(); const counts = new Map(); let maxWait = 0;
  for (let t = 0; t < 240; t++) {
    for (const intent of ai.update(1 / 60, { tick: t, characters: chars }).intents) {
      if (intent.state === 'think_wait' || intent.state === 'budget_deferred') continue;
      if (last.has(intent.characterId)) maxWait = Math.max(maxWait, t - last.get(intent.characterId));
      last.set(intent.characterId, t);
      counts.set(intent.characterId, (counts.get(intent.characterId) || 0) + 1);
    }
  }
  console.log('  starvation: maxWait ' + maxWait + ' ticks, min decisions ' + Math.min(...counts.values()) + '/240 ticks');
  assert.equal(counts.size, 128); assert.ok(maxWait <= 36, 'maxWait ' + maxWait);
  // dt accumulation: 0.25s steps decide next tick; 1/60 steps wait
  const fast = readyAi(); fast.attach('m1', monsterProfile);
  const c = char('m1', 90, 100, 0, 0, [ent('e', 90, 100, 2, 0, 10)]);
  fast.update(0.25, { tick: 0, characters: [c] });
  assert.notEqual(fast.update(0.25, { tick: 1, characters: [c] }).intents[0].state, 'think_wait');
  const slow = readyAi(); slow.attach('m1', monsterProfile);
  slow.update(1 / 60, { tick: 0, characters: [c] });
  assert.equal(slow.update(1 / 60, { tick: 1, characters: [c] }).intents[0].state, 'think_wait');
});
check('hold926 bench: 128 actors x 32 hostiles/32 allies steady-state p95 (node, not device FPS)', () => {
  const ai = readyAi({ tickBudget: 100000, maxActors: 128, maxThinkPerTick: 16 });
  const hostiles = Array.from({ length: 32 }, (_, i) => ent('e' + i, 50 + i, 100, 2 + (i % 8), i % 5, i * 3));
  const allies = Array.from({ length: 32 }, (_, i) => ent('al' + i, 40 + i, 100, 1, i % 4, i));
  const chars = [];
  const gen = generateMercenaryProfiles({ seed: 3, count: 128 });
  for (let i = 0; i < 128; i++) {
    ai.attach('a' + i, gen.profiles[i].profile);
    chars.push(char('a' + i, 80, 100, i % 8, i % 5, hostiles, allies,
      [skill('dmg', 'damage', 6, 90), skill('heal1', 'heal', 6, 60), skill('shield1', 'shield', 6, 50)], 'e3', ent('loot1', 1, 1, 2, 2)));
  }
  let coldMs = 0;
  for (let tick = 0; tick < 90; tick++) { // warmup: JIT + caches, excluded from samples
    const t0 = performance.now();
    assert.equal(ai.update(1 / 60, { tick, characters: chars }).ok, true);
    if (tick === 0) coldMs = performance.now() - t0;
  }
  const times = [];
  for (let tick = 90; tick < 690; tick++) {
    const t0 = performance.now();
    const r = ai.update(1 / 60, { tick, characters: chars });
    times.push(performance.now() - t0);
    assert.equal(r.ok, true); assert.ok(r.perf.decided <= 16);
  }
  times.sort((a, b) => a - b);
  const p50 = times[Math.floor(times.length * 0.5)]; const p95 = times[Math.floor(times.length * 0.95)];
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  console.log('  bench 128x(32+32) shared lists: cold ' + coldMs.toFixed(3) + 'ms, steady p50 ' + p50.toFixed(3) +
    'ms p95 ' + p95.toFixed(3) + 'ms mean ' + mean.toFixed(3) + 'ms max ' + times[times.length - 1].toFixed(3) + 'ms (node, not device FPS)');
  assert.ok(p50 < 8, 'p50 ' + p50);
  assert.ok(p95 < 16, 'p95 ' + p95);
});
check('differentiation: 12 scenes x roster/generated, state-excluded + survival/win spread', () => {
  const SK = [skill('dmg', 'damage', 6, 90), skill('heal1', 'heal', 6, 60), skill('shield1', 'shield', 6, 50)];
  const scenes = [
    (id) => char(id, 70, 100, 0, 0, [ent('weak', 15, 100, 2, 0, 5), ent('strong', 300, 300, 5, 0, 90), ent('far', 80, 100, 12, 0, 20), ent('near', 60, 100, 1, 0, 30)], [ent('hero', 45, 100, 1, 1, 80), ent('ally2', 85, 100, 3, 3, 0)], SK, 'strong', ent('loot1', 1, 1, 2, 2, 0)),
    (id) => char(id, 90, 100, 0, 0, [ent('far', 80, 100, 20, 0, 20), ent('farweak', 10, 100, 25, 0, 0)], [ent('hero', 90, 100, 1, 1, 0)], SK),
    (id) => char(id, 18, 100, 0, 0, [ent('near', 80, 100, 1, 0, 60), ent('weak', 10, 100, 3, 0, 0)], [ent('hero', 60, 100, 2, 0, 40)], SK),
    (id) => char(id, 90, 100, 0, 0, [ent('e1', 90, 100, 4, 0, 70)], [ent('hero', 8, 100, 2, 0, 80), ent('ally2', 90, 100, 3, 0, 0)], SK, 'hero'),
    (id) => char(id, 90, 100, 0, 0, [ent('weak', 5, 100, 1, 0, 0)], [ent('hero', 90, 100, 1, 1, 0)], SK, null, ent('loot1', 1, 1, -3, 0)),
    (id) => char(id, 70, 100, 0, 0, [ent('weak', 15, 100, 2, 0, 5), ent('strong', 300, 300, 5, 0, 90)], [ent('hero', 45, 100, 1, 1, 80)], [], 'strong'),
    (id) => char(id, 70, 100, 0, 0, [ent('weak', 15, 100, 2, 0, 5), ent('strong', 300, 300, 5, 0, 90)], [ent('hero', 45, 100, 1, 1, 80)], SK.map((s) => ({ ...s, ready: false })), 'strong', ent('loot1', 1, 1, 2, 2, 0)),
    (id) => char(id, 60, 100, 0, 0, [ent('e1', 90, 100, 3, 0, 50), ent('e2', 90, 100, 4, 0, 50), ent('e3', 90, 100, 5, 0, 50), ent('weak', 10, 100, 2, 0, 0)], [ent('dead1', 0, 100, 1, 0), ent('hero', 50, 100, 1, 1, 60)], SK),
    (id) => char(id, 90, 100, 0, 0, [ent('boss', 500, 500, 4, 0, 99)], [ent('hero', 90, 100, 1, 1, 0)], SK, 'boss'),
    (id) => char(id, 90, 100, 0, 0, [ent('w1', 10, 100, 1, 0, 0), ent('w2', 20, 100, 2, 0, 0), ent('w3', 30, 100, 3, 0, 0), ent('w4', 90, 100, 6, 0, 10)], [ent('hero', 90, 100, 1, 1, 0)], SK, null, ent('loot1', 1, 1, 5, 5, 0)),
    (id) => char(id, 90, 100, 0, 0, [], [ent('hero', 30, 100, 2, 0, 0)], SK, null, ent('loot1', 1, 1, 3, 0, 0)),
    (id) => char(id, 70, 100, 0, 0, [ent('weak', 15, 100, 2, 0, 5), ent('strong', 300, 300, 5, 0, 90)], [ent('hero', 45, 100, 1, 1, 80)], SK, 'weak'),
  ];
  function profileSignatures(profiles) {
    const perProfile = profiles.map(() => []);
    for (const build of scenes) {
      const ai = readyAi({ tickBudget: 100000, maxActors: 128 });
      const chars = profiles.map((p, i) => { ai.attach('m' + i, p); return build('m' + i); });
      const got = new Map();
      for (let t = 0; t < 60 && got.size < profiles.length; t++) {
        for (const intent of ai.update(1 / 60, { tick: t, characters: chars }).intents) {
          if (intent.state === 'think_wait' || intent.state === 'budget_deferred') continue;
          if (!got.has(intent.characterId)) got.set(intent.characterId, intent);
        }
      }
      assert.equal(got.size, profiles.length);
      profiles.forEach((p, i) => {
        const intent = got.get('m' + i); const c = chars[i];
        perProfile[i].push(intent.action + '/' + intent.targetId + '/' + intent.skillId + '/' +
          (intent.move ? intent.move.x + ',' + intent.move.y : '-')); // state excluded
        const target = [...c.hostiles, ...c.allies].find((e) => e.id === intent.targetId);
        const d = target ? Math.hypot(c.x - target.x, c.y - target.y) : null;
        if (intent.action === 'attack' && d !== null) assert.ok(d <= BASIC_RANGE[p.role] + 1e-9, 'attack range ' + p.trait);
        if (['skill', 'heal', 'protect'].includes(intent.action)) {
          const k = c.skills.find((x) => x.id === intent.skillId);
          assert.ok(k && k.ready && k.power > 0 && (d === null || d <= k.range), 'skill selectable ' + p.trait);
        }
      });
    }
    return new Set(perProfile.map((a) => a.join('|'))).size;
  }
  const rosterDistinct = profileSignatures(MERCENARY_ROSTER.map((r) => r.profile));
  const genDistinct = profileSignatures(generateMercenaryProfiles({ seed: 99, count: 64 }).profiles.map((x) => x.profile));
  console.log('  differentiation 12 scenes: roster signatures ' + rosterDistinct + '/45, generated ' + genDistinct + '/64');
  assert.ok(rosterDistinct >= 30, 'roster ' + rosterDistinct);
  assert.ok(genDistinct >= 30, 'generated ' + genDistinct);
  // Host-executed survival/win simulation across 3 encounters.
  function sim(profile, enc) {
    const ai = readyAi({ tickBudget: 100000, maxActors: 4 });
    ai.attach('merc', profile);
    let hp = 100; let allyHp = enc.allyHp; let x = 0;
    const enemies = enc.enemies.map((e) => ({ ...e }));
    for (let tick = 0; tick < 600; tick++) {
      if (tick % 12 === 0) {
        const c = char('merc', Math.max(0, hp), 100, x, 0,
          enemies.filter((e) => e.hp > 0).map((e) => ent(e.id, Math.max(0, e.hp), e.maxHp, e.x, 0, e.threat)),
          [ent('ally', Math.max(0, allyHp), 100, x + 1, 1, 50)], SK, 'ally', enc.loot ? ent('loot1', 1, 1, x - 3, 0) : null);
        const intent = ai.update(1 / 60, { tick, characters: [c] }).intents[0];
        const e = enemies.find((en) => en.id === intent.targetId);
        if (intent.action === 'attack' && e && Math.abs(e.x - x) <= BASIC_RANGE[profile.role]) e.hp -= 12;
        if (intent.action === 'skill' && e) e.hp -= 45;
        if (intent.action === 'heal') allyHp = Math.min(100, allyHp + 40);
        if ((intent.action === 'chase' || intent.action === 'retreat') && intent.move) x += intent.move.x * 1.2;
      }
      for (const e of enemies) {
        if (e.hp <= 0) continue;
        if (Math.abs(e.x - x) > 1.6) e.x += Math.sign(x - e.x) * 0.03; else hp -= enc.dmg / 60;
        if (allyHp > 0 && Math.abs(e.x - (x + 1)) <= 2) allyHp -= enc.dmg / 120;
      }
      if (hp <= 0) return [0, tick, 0, Math.max(0, Math.round(allyHp))];
      if (enemies.every((e) => e.hp <= 0)) return [1, tick, Math.round(hp), Math.max(0, Math.round(allyHp))];
    }
    return [0, 600, Math.round(hp), Math.max(0, Math.round(allyHp))];
  }
  const encs = [
    { allyHp: 60, dmg: 14, enemies: [{ id: 'e1', hp: 60, maxHp: 60, x: 3, threat: 30 }, { id: 'e2', hp: 40, maxHp: 40, x: 6, threat: 10 }] },
    { allyHp: 30, dmg: 22, enemies: [{ id: 'boss', hp: 220, maxHp: 220, x: 4, threat: 90 }] },
    { allyHp: 90, dmg: 10, loot: true, enemies: [{ id: 'w1', hp: 25, maxHp: 25, x: 2, threat: 0 }, { id: 'w2', hp: 25, maxHp: 25, x: 4, threat: 0 }, { id: 'w3', hp: 60, maxHp: 60, x: 7, threat: 40 }] },
  ];
  for (const [label, profiles] of [['roster', MERCENARY_ROSTER.map((r) => r.profile)],
      ['generated', generateMercenaryProfiles({ seed: 99, count: 64 }).profiles.map((x) => x.profile)]]) {
    const outcomes = profiles.map((p) => encs.map((e) => sim(p, e)));
    const tuples = new Set(outcomes.map((o) => JSON.stringify(o))).size;
    const wins = outcomes.map((o) => o.reduce((a, b) => a + b[0], 0));
    console.log('  sim ' + label + ': outcome tuples ' + tuples + '/' + profiles.length +
      ', wins ' + Math.min(...wins) + '-' + Math.max(...wins) + ' of 3');
    assert.ok(tuples >= 20, label + ' tuples ' + tuples);
    assert.ok(Math.max(...wins) > Math.min(...wins), label + ' win spread');
  }
});

// --- v2.2 squads: regular troops 3-per-AI, companions/boss individual ---
const mini = (id, hp, maxHp, x, y) => ({ id, hp, maxHp, x, y });
const squadScene = (leaderHp = 90) => [
  char('t1', leaderHp, 100, 0, 0, [ent('e1', 90, 100, 1, 0, 50)]),
  mini('t2', 90, 100, -1.2, 0.8),
  mini('t3', 90, 100, 10, 10),
];
check('squad: one decision yields 3 offset intents, minimal member rows, personality diverges', () => {
  assert.equal(SQUAD_SIZE, 3);
  assert.deepEqual(planSquads(['a', 'b', 'c', 'd', 'e', 'f', 'g']).groups, [['a', 'b', 'c'], ['d', 'e', 'f'], ['g']]);
  assert.equal(planSquads(['a', 'a']).ok, false);
  for (const [name, profile] of Object.entries(SQUAD_PRESETS)) {
    const a = readyAi(); assert.equal(a.attachSquad('sq', profile, ['x1', 'x2', 'x3']).ok, true, name);
  }
  const ai = readyAi();
  assert.equal(ai.attachSquad('sq1', SQUAD_PRESETS.disciplined_line, ['t1', 't2', 't3']).leaderId, 't1');
  const r = ai.update(1 / 60, { tick: 0, characters: squadScene() });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.perf.decided, 1); assert.equal(r.perf.squadDecisions, 1);
  assert.equal(r.perf.aiUnits, 1); assert.equal(r.perf.squadMembers, 3);
  assert.equal(r.intents.length, 3);
  const [leader, m2, m3] = r.intents;
  assert.equal(leader.squadRole, 'leader'); assert.equal(leader.action, 'attack'); assert.equal(leader.targetId, 'e1');
  assert.deepEqual(leader.offset, SQUAD_OFFSETS[0]); assert.deepEqual(m2.offset, SQUAD_OFFSETS[1]);
  assert.equal(m2.targetId, 'e1'); assert.equal(m2.bark, null);
  assert.equal(m3.state, 'squad_formation'); assert.equal(m3.targetId, 't1'); assert.ok(m3.move.x < 0 && m3.move.y < 0);
  assert.ok(r.intents.every((i) => i.squadId === 'sq1' && i.leaderId === 't1' && i.morale === leader.morale));
  // same scene, different squad personality -> different leader order, members mirror it
  const run = (profile) => {
    const a = readyAi(); a.attachSquad('sq', profile, ['t1', 't2', 't3']);
    return a.update(1 / 60, { tick: 0, characters: [
      char('t1', 70, 100, 0, 0, [ent('e1', 90, 100, 1, 0, 50)]),
      mini('t2', 90, 100, -1.2, 0.8), mini('t3', 90, 100, -1.2, -0.8)] }).intents;
  };
  const coward = run(SQUAD_PRESETS.coward_militia);
  const zealot = run(SQUAD_PRESETS.zealot_cult);
  assert.equal(coward[0].action, 'retreat');
  assert.ok(coward.every((i) => i.action === 'retreat')); // retreat mirrors to all members
  assert.notEqual(zealot[0].action, 'retreat');
  // missing member row: leader still decides, missing member holds
  const partial = ai.update(1 / 60, { tick: 12, characters: [
    char('t1', 90, 100, 0, 0, [ent('e1', 90, 100, 1, 0, 50)]), mini('t2', 90, 100, -1.2, 0.8)] });
  assert.equal(partial.intents.length, 3);
  assert.equal(partial.intents[2].reason, 'MISSING_STATE');
  assert.equal(partial.intents[0].action, 'attack');
  const full = squadMoraleFor(SQUAD_PRESETS.cautious_skirmish,
    { livingMembers: 3, totalMembers: 3, livingHostiles: 1, livingAllies: 0 }, null).morale;
  const hurt = squadMoraleFor(SQUAD_PRESETS.cautious_skirmish,
    { livingMembers: 1, totalMembers: 3, livingHostiles: 6, livingAllies: 0 }, null).morale;
  assert.ok(hurt < full, full + ' -> ' + hurt);
});
check('squad offset: chase target+offset, attack in range, skill stays leader-only', () => {
  const ai = readyAi(); ai.attachSquad('sq1', SQUAD_PRESETS.disciplined_line, ['t1', 't2', 't3']);
  const chase = ai.update(1 / 60, { tick: 0, characters: [
    char('t1', 90, 100, 0, 0, [ent('e1', 90, 100, 10, 0, 50)]),
    mini('t2', 90, 100, -1.2, 0.8), mini('t3', 90, 100, -1.2, -0.8)] }).intents;
  assert.equal(chase[0].action, 'chase');
  assert.equal(chase[1].action, 'chase'); assert.equal(chase[1].targetId, 'e1');
  assert.ok(chase[1].move.x > 0.99 && Math.abs(chase[1].move.y) < 0.01); // toward e1+offset, offset kept
  const ai2 = readyAi(); ai2.attachSquad('sq1', SQUAD_PRESETS.disciplined_line, ['t1', 't2', 't3']);
  const strike = ai2.update(1 / 60, { tick: 0, characters: [
    char('t1', 90, 100, 0, 0, [ent('e1', 90, 100, -0.5, 0, 50)], [], [skill('smash', 'damage', 6, 90)]),
    mini('t2', 90, 100, -1.2, 0.8), mini('t3', 90, 100, -1.2, -0.8)] }).intents;
  assert.equal(strike[0].action, 'skill'); assert.equal(strike[0].skillId, 'smash');
  assert.equal(strike[1].action, 'attack'); assert.equal(strike[1].targetId, 'e1'); assert.equal(strike[1].skillId, null);
});
check('squad succession: leader death deterministic, persists, member death drops morale', () => {
  const ai = readyAi(); ai.attachSquad('sq1', SQUAD_PRESETS.cautious_skirmish, ['t1', 't2', 't3']);
  const full = ai.update(1 / 60, { tick: 0, characters: squadScene() });
  const moraleFull = full.intents[0].morale;
  const r = ai.update(0.25, { tick: 12, characters: [
    mini('t1', 0, 100, 0, 0),
    char('t2', 90, 100, -1.2, 0.8, [ent('e1', 90, 100, 0, 0, 50), ent('e2', 90, 100, 3, 0, 50)]),
    mini('t3', 90, 100, -1.2, -0.8)] });
  assert.equal(ai.squadInfo('sq1').leaderId, 't2');
  assert.equal(r.intents[0].action, 'dead'); assert.equal(r.intents[0].squadRole, 'member');
  assert.equal(r.intents[1].squadRole, 'leader'); assert.ok(r.intents.every((i) => i.leaderId === 't2'));
  assert.ok(r.intents[1].morale < moraleFull, moraleFull + ' -> ' + r.intents[1].morale);
  // revived ex-leader does not flip leadership back
  ai.update(0.25, { tick: 24, characters: [
    mini('t1', 90, 100, 0, 0),
    char('t2', 90, 100, -1.2, 0.8, [ent('e1', 90, 100, 0, 0, 50)]),
    mini('t3', 90, 100, -1.2, -0.8)] });
  assert.equal(ai.squadInfo('sq1').leaderId, 't2');
  // leader + successor dead -> last member leads
  ai.update(0.25, { tick: 36, characters: [
    mini('t1', 0, 100, 0, 0), mini('t2', 0, 100, 0, 0),
    char('t3', 90, 100, -1.2, -0.8, [ent('e1', 90, 100, 0, 0, 50)])] });
  assert.equal(ai.squadInfo('sq1').leaderId, 't3');
});
check('squad dissolved: annihilation, no intents after, members freed, cleanup', () => {
  const ai = readyAi(); ai.attachSquad('sq1', SQUAD_PRESETS.disciplined_line, ['t1', 't2', 't3']);
  const r = ai.update(1 / 60, { tick: 0, characters: [mini('t1', 0, 100, 0, 0), mini('t2', 0, 100, 1, 0), mini('t3', 0, 100, 2, 0)] });
  assert.equal(r.intents.length, 3);
  assert.ok(r.intents.every((i) => i.action === 'dead' && i.squadState === 'dissolved'));
  assert.equal(ai.squadInfo('sq1').dissolved, true);
  assert.equal(ai.attachedSquads().aiUnits, 0);
  const after = ai.update(1 / 60, { tick: 12, characters: [mini('t1', 0, 100, 0, 0), mini('t2', 0, 100, 1, 0), mini('t3', 0, 100, 2, 0)] });
  assert.equal(after.ok, true); assert.equal(after.intents.length, 0); // dissolved: no further intents
  assert.equal(ai.attachSquad('sq1', SQUAD_PRESETS.disciplined_line, ['u1', 'u2', 'u3']).reason, 'ALREADY_ATTACHED');
  assert.equal(ai.attach('t1', monsterProfile).ok, true); // member id freed
  assert.equal(ai.detachSquad('sq1').ok, true);
  assert.equal(ai.squadInfo('sq1').reason, 'NOT_ATTACHED');
});
check('squad morale collapse vs fearless, explicit retreat priority, berserk ignores order', () => {
  const scene = () => [
    char('t1', 90, 100, 0, 0, Array.from({ length: 6 }, (_, i) => ent('e' + i, 90, 100, 2 + i, 0, 50))),
    mini('t2', 0, 100, -1.2, 0.8), mini('t3', 0, 100, -1.2, -0.8)];
  const coward = readyAi(); coward.attachSquad('sq', SQUAD_PRESETS.coward_militia, ['t1', 't2', 't3']);
  const broken = coward.update(1 / 60, { tick: 0, characters: scene() }).intents;
  assert.equal(broken[0].state, 'squad_morale_break'); assert.equal(broken[0].action, 'retreat');
  assert.ok(broken[0].morale < 0.25);
  assert.equal(broken[1].action, 'dead');
  const zealot = readyAi(); zealot.attachSquad('sq', SQUAD_PRESETS.zealot_cult, ['t1', 't2', 't3']);
  assert.notEqual(zealot.update(1 / 60, { tick: 0, characters: scene() }).intents[0].state, 'squad_morale_break');
  const ordered = readyAi();
  ordered.attachSquad('sq', { ...SQUAD_PRESETS.disciplined_line, tactic: 'retreat', trait: 'hothead', role: 'brute' }, ['t1', 't2', 't3']);
  const retreat = ordered.update(1 / 60, { tick: 1, characters: [
    char('t1', 90, 100, 0, 0, [ent('e1', 90, 100, 2, 0, 50)], [], [], null, ent('loot1', 1, 1, 3, 0)),
    mini('t2', 90, 100, -1.2, 0.8), mini('t3', 90, 100, -1.2, -0.8)] }).intents; // tick 1: retreat bypasses think stagger
  assert.ok(retreat.every((i) => i.action === 'retreat' && i.state === 'ordered_retreat'));
  // explicit retreat wins even when the leader row is missing
  const leaderless = readyAi();
  leaderless.attachSquad('sq', { ...SQUAD_PRESETS.disciplined_line, tactic: 'retreat' }, ['t1', 't2', 't3']);
  const ll = leaderless.update(1 / 60, { tick: 0, characters: [
    char('t2', 90, 100, 0, 0, [ent('e1', 90, 100, 2, 0, 50)]), mini('t3', 90, 100, -1.2, -0.8)] }).intents;
  assert.equal(ll[0].reason, 'MISSING_STATE');
  assert.ok(ll.slice(1).every((i) => i.action === 'retreat' && i.state === 'ordered_retreat'));
  const berserk = readyAi();
  berserk.attachSquad('sq', { ...SQUAD_PRESETS.reckless_charge, tactic: 'retreat', trait: 'berserk' }, ['t1', 't2', 't3']);
  const ignored = berserk.update(0.25, { tick: 0, characters: squadScene() }).intents;
  assert.notEqual(ignored[0].action, 'retreat'); assert.equal(ignored[0].orderIgnored, 'berserk');
});
check('squad mixed with individual companion and boss: units counted, roles separate', () => {
  const ai = readyAi({ maxActors: 8 });
  ai.attach('c1', companionProfile);
  ai.attachSquad('sq1', SQUAD_PRESETS.disciplined_line, ['t1', 't2', 't3']);
  ai.attach('boss', monsterProfile);
  const r = ai.update(0.25, { tick: 0, characters: [
    char('c1', 100, 100, 0, 5, [ent('e9', 100, 100, 5, 5, 50)], [ent('ally', 20, 100, 2, 5)], [skill('mend', 'heal', 6, 80)]),
    char('t1', 90, 100, 0, 0, [ent('e1', 90, 100, 1, 0, 50)]),
    mini('t2', 90, 100, -1.2, 0.8), mini('t3', 90, 100, -1.2, -0.8),
    char('boss', 500, 1000, 20, 0, [ent('weak', 10, 100, 22, 0, 0), ent('strong', 300, 300, 23, 0, 90)], [], [skill('dmg', 'damage', 6, 90)])],
    events: [], squad: null, boss: { characterId: 'boss' } });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.perf.aiUnits, 3); assert.equal(r.perf.decided, 3); assert.equal(r.perf.squadDecisions, 1);
  assert.equal(r.intents.length, 5);
  const byId = Object.fromEntries(r.intents.map((i) => [i.characterId, i]));
  assert.equal(byId.c1.action, 'heal'); assert.equal(byId.c1.squadId, undefined);
  assert.equal(byId.boss.state, 'boss_phase2'); assert.equal(byId.boss.bossPhase, 2);
  assert.equal(byId.t1.squadRole, 'leader'); assert.equal(byId.t2.targetId, 'e1');
});
check('squad attach/detach/replace/remove/swap/cap: atomic, succession on remove', () => {
  const ai = readyAi({ maxActors: 2 });
  ai.attach('solo', monsterProfile);
  assert.equal(ai.attachSquad('sq1', SQUAD_PRESETS.disciplined_line, ['a', 'b', 'c', 'd']).ok, false); // >3
  assert.equal(ai.attachSquad('sq1', SQUAD_PRESETS.disciplined_line, ['a', 'a', 'b']).ok, false); // dup
  assert.equal(ai.attachSquad('sq1', SQUAD_PRESETS.disciplined_line, ['solo', 'b', 'c']).reason, 'ALREADY_ATTACHED');
  assert.deepEqual(ai.attachedSquads().squads, []); // atomic: nothing attached
  assert.equal(ai.attachSquad('sq1', SQUAD_PRESETS.disciplined_line, ['a', 'b', 'c']).ok, true);
  assert.equal(ai.attachSquad('sq2', SQUAD_PRESETS.disciplined_line, ['d', 'e', 'f']).reason, 'MAX_ACTORS'); // units cap
  assert.equal(ai.attach('a', monsterProfile).reason, 'ALREADY_ATTACHED');
  assert.equal(ai.swapProfile('a', monsterProfile).reason, 'SQUAD_MEMBER');
  assert.equal(ai.replaceSquadMember('sq1', 'c', 'c2').ok, true);
  assert.deepEqual(ai.squadInfo('sq1').memberIds, ['a', 'b', 'c2']);
  assert.equal(ai.replaceSquadMember('sq1', 'a', 'a2').leaderId, 'a2'); // replacement inherits leader slot
  assert.equal(ai.removeSquadMember('sq1', 'a2').leaderId, 'b'); // succession on remove
  assert.equal(ai.swapSquadProfile('sq1', SQUAD_PRESETS.zealot_cult).ok, true);
  const rangerSquad = { kind: 'companion', classId: 'ranger', role: 'ranger', tactic: 'focus', trait: 'sniper', aggression: 0.7, retreatHpRatio: 0.4, weights: { ...W } };
  assert.equal(ai.swapSquadProfile('sq1', rangerSquad).reason, 'CLASS_CHANGE_REQUIRES_REATTACH');
  assert.equal(ai.detach('b').kind, 'squad_member');
  const last = ai.detach('c2');
  assert.equal(last.squadRemoved, true); assert.equal(ai.squadInfo('sq1').reason, 'NOT_ATTACHED');
  assert.equal(ai.attachSquad('sq9', SQUAD_PRESETS.disciplined_line, ['x', 'y', 'z']).ok, true);
  assert.equal(ai.detach('sq9').kind, 'squad');
  assert.equal(ai.detachSquad('sq9').reason, 'NOT_ATTACHED');
});
check('squad think/budget: one slot per squad, deferred members hold, retreat bypasses', () => {
  const ai = readyAi({ tickBudget: 100000, maxActors: 8, maxThinkPerTick: 1 });
  for (let n = 0; n < 3; n++) ai.attachSquad('sq' + n, SQUAD_PRESETS.disciplined_line, ['a' + n, 'b' + n, 'c' + n]);
  const chars = [];
  for (let n = 0; n < 3; n++) {
    chars.push(char('a' + n, 90, 100, 0, 0, [ent('e1', 90, 100, 1, 0, 50)]));
    chars.push(mini('b' + n, 90, 100, -1.2, 0.8), mini('c' + n, 90, 100, -1.2, -0.8));
  }
  const r = ai.update(0.25, { tick: 0, characters: chars });
  assert.equal(r.perf.decided, 1); assert.equal(r.perf.deferred ?? r.deferred, 2);
  assert.equal(r.intents.filter((i) => i.state === 'budget_deferred').length, 6);
  const tight = readyAi({ tickBudget: 16 });
  tight.attachSquad('sq', { ...SQUAD_PRESETS.disciplined_line, tactic: 'retreat' }, ['t1', 't2', 't3']);
  const many = Array.from({ length: 8 }, (_, i) => ent('e' + i, 90, 100, 1 + i, 0, 10));
  const rr = tight.update(1 / 60, { tick: 1, characters: [
    char('t1', 90, 100, 0, 0, many), mini('t2', 90, 100, -1.2, 0.8), mini('t3', 90, 100, -1.2, -0.8)] });
  assert.ok(rr.intents.every((i) => i.state === 'ordered_retreat'));
});
check('squad hostile inputs + event dedupe + serialize/restore roundtrip', () => {
  const ai = readyAi(); ai.attachSquad('sq1', SQUAD_PRESETS.disciplined_line, ['t1', 't2', 't3']);
  const evilMembers = ['u1', 'u2'];
  Object.defineProperty(evilMembers, '1', { enumerable: true, get() { throw new Error('boom'); } });
  assert.equal(ai.attachSquad('sq2', SQUAD_PRESETS.disciplined_line, evilMembers).ok, false);
  const evilRow = mini('t2', 90, 100, 0, 0);
  Object.defineProperty(evilRow, 'hp', { enumerable: true, get() { throw new Error('boom'); } });
  assert.equal(ai.update(1 / 60, { tick: 0, characters: [char('t1', 90, 100, 0, 0), evilRow, mini('t3', 90, 100, 0, 0)] }).ok, false);
  // own member listed as hostile: inconsistent state fails closed
  assert.equal(ai.update(1 / 60, { tick: 0, characters: [
    char('t1', 90, 100, 0, 0, [ent('t2', 90, 100, 1, 0, 50)]), mini('t2', 90, 100, 0, 0), mini('t3', 90, 100, 0, 0)] }).ok, false);
  // minimal row for a non-member is not a character row
  assert.equal(ai.update(1 / 60, { tick: 0, characters: [mini('ghost', 90, 100, 0, 0)] }).ok, false);
  // events to a member apply once to squad memory, duplicates deduped
  const ev = { eventId: 'sq-ev-1', type: 'player_helped', characterId: 't2', targetId: null, amount: 1, tick: 0 };
  assert.equal(ai.recordEvent(ev).duplicate, false);
  assert.equal(ai.recordEvent(ev).duplicate, true);
  assert.ok(ai.memoryOf('sq1').memory.affinity > 0);
  assert.equal(ai.memoryOf('t3').memory.eventsSeen, 1);
  const state = { tick: 0, characters: squadScene(),
    events: [{ eventId: 'sq-ev-2', type: 'harmed_by', characterId: 't1', targetId: 'e1', amount: 1, tick: 0 }],
    squad: null, boss: null };
  const r1 = ai.update(1 / 60, state);
  assert.equal(r1.ok, true);
  const r2 = ai.update(1 / 60, state);
  assert.equal(r2.replayed, true); assert.equal(r2.batchId, r1.batchId);
  assert.equal(ai.memoryOf('sq1').memory.eventsSeen, 2);
  // serialize/restore keeps squad roster, leader, memory; tamper rejected
  const snap = ai.serialize().snapshot;
  assert.equal(snap.version, '2.5.0');
  const ai2 = readyAi();
  assert.equal(ai2.restore({ snapshot: snap, expectedRevision: 0 }).ok, true);
  assert.deepEqual(ai2.squadInfo('sq1').memberIds, ['t1', 't2', 't3']);
  assert.equal(ai2.squadInfo('sq1').leaderId, 't1');
  assert.ok(ai2.memoryOf('sq1').memory.affinity > 0);
  assert.equal(ai2.recordEvent(ev).duplicate, true); // ledger survives restore
  const tampered = JSON.parse(JSON.stringify(snap));
  tampered.squads[0].leaderId = 't2';
  const ai3 = readyAi();
  assert.equal(ai3.restore({ snapshot: tampered, expectedRevision: 0 }).ok, false);
  assert.deepEqual(ai3.attachedSquads().squads, []);
  // dispose during attachSquad snapshot aborts, no resurrection
  const ai4 = readyAi();
  const evilProfile = new Proxy({ ...SQUAD_PRESETS.disciplined_line, weights: { ...W } },
    { ownKeys(t) { ai4.dispose(); return Reflect.ownKeys(t); } });
  assert.equal(ai4.attachSquad('sqx', evilProfile, ['a', 'b', 'c']).reason, 'DISPOSED');
  assert.equal(ai4.attachSquad('sqy', SQUAD_PRESETS.disciplined_line, ['a', 'b', 'c']).reason, 'DISPOSED');
});
check('squad bench: 384 troops = 128 squads steady-state p95 (node, not device FPS)', () => {
  const ai = readyAi({ tickBudget: 100000, maxActors: 128, maxThinkPerTick: 16 });
  const hostiles = Array.from({ length: 32 }, (_, i) => ent('e' + i, 50 + i, 100, 2 + (i % 8), i % 5, i * 3));
  const allies = Array.from({ length: 32 }, (_, i) => ent('al' + i, 40 + i, 100, 1, i % 4, i));
  const presets = Object.values(SQUAD_PRESETS);
  const chars = [];
  for (let n = 0; n < 128; n++) {
    ai.attachSquad('sq' + n, presets[n % presets.length], ['t' + n + 'a', 't' + n + 'b', 't' + n + 'c']);
    chars.push(char('t' + n + 'a', 80, 100, n % 8, n % 5, hostiles, allies,
      [skill('dmg', 'damage', 6, 90)], 'e3', ent('loot1', 1, 1, 2, 2)));
    chars.push(mini('t' + n + 'b', 80, 100, (n % 8) - 1.2, (n % 5) + 0.8));
    chars.push(mini('t' + n + 'c', 80, 100, (n % 8) - 1.2, (n % 5) - 0.8));
  }
  for (let tick = 0; tick < 90; tick++) assert.equal(ai.update(1 / 60, { tick, characters: chars }).ok, true);
  const times = []; let decidedSum = 0;
  for (let tick = 90; tick < 690; tick++) {
    const t0 = performance.now();
    const r = ai.update(1 / 60, { tick, characters: chars });
    times.push(performance.now() - t0);
    assert.equal(r.intents.length, 384);
    assert.ok(r.perf.decided <= 16 && r.perf.squadDecisions <= 16);
    decidedSum += r.perf.decided;
  }
  times.sort((a, b) => a - b);
  const p50 = times[Math.floor(times.length * 0.5)]; const p95 = times[Math.floor(times.length * 0.95)];
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  console.log('  bench 384 troops/128 squads: p50 ' + p50.toFixed(3) + 'ms p95 ' + p95.toFixed(3) +
    'ms mean ' + mean.toFixed(3) + 'ms max ' + times[times.length - 1].toFixed(3) +
    'ms, avg decided/tick ' + (decidedSum / times.length).toFixed(1) + ' (node, not device FPS)');
  assert.ok(p50 < 8, 'p50 ' + p50);
  assert.ok(p95 < 16, 'p95 ' + p95);
});

check('bench distinct lists: 128 actors, per-actor hostiles/allies arrays, steady p95 (node)', () => {
  // Worst case for snapshot cost: no shared arrays for the identity cache.
  const ai = readyAi({ tickBudget: 100000, maxActors: 128, maxThinkPerTick: 16 });
  const gen = generateMercenaryProfiles({ seed: 3, count: 128 });
  const chars = [];
  for (let i = 0; i < 128; i++) {
    ai.attach('a' + i, gen.profiles[i].profile);
    chars.push(char('a' + i, 80, 100, i % 8, i % 5,
      Array.from({ length: 32 }, (_, j) => ent('e' + j, 50 + j, 100, 2 + (j % 8), j % 5, j * 3)),
      Array.from({ length: 32 }, (_, j) => ent('al' + j, 40 + j, 100, 1, j % 4, j)),
      [skill('dmg', 'damage', 6, 90), skill('heal1', 'heal', 6, 60), skill('shield1', 'shield', 6, 50)],
      'e3', ent('loot1', 1, 1, 2, 2)));
  }
  for (let tick = 0; tick < 90; tick++) assert.equal(ai.update(1 / 60, { tick, characters: chars }).ok, true);
  const times = [];
  for (let tick = 90; tick < 690; tick++) {
    const t0 = performance.now();
    const r = ai.update(1 / 60, { tick, characters: chars });
    times.push(performance.now() - t0);
    assert.equal(r.ok, true); assert.ok(r.perf.decided <= 16);
  }
  times.sort((a, b) => a - b);
  const p50 = times[Math.floor(times.length * 0.5)]; const p95 = times[Math.floor(times.length * 0.95)];
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  console.log('  bench 128x(32+32) distinct lists: p50 ' + p50.toFixed(3) + 'ms p95 ' + p95.toFixed(3) +
    'ms mean ' + mean.toFixed(3) + 'ms max ' + times[times.length - 1].toFixed(3) + 'ms (node, not device FPS)');
  assert.ok(p50 < 8, 'p50 ' + p50);
  assert.ok(p95 < 16, 'p95 ' + p95);
});

check('hold8154230764a: restore revision monotonic, old snapshot cannot roll back history', () => {
  const src = readyAi();
  src.attach('c1', companionProfile);
  const oldSnap = src.serialize().snapshot;
  for (let i = 0; i < 8; i++) {
    assert.equal(src.recordEvent({ eventId: 'ev' + i, type: 'player_helped', characterId: 'c1', targetId: null, amount: 0.5, tick: i }).ok, true);
  }
  const snap = src.serialize();
  assert.ok(snap.revision >= 9, 'rev ' + snap.revision);
  const fresh = readyAi();
  const r = fresh.restore({ snapshot: snap.snapshot, expectedRevision: 0 });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(r.revision > snap.revision, 'revision must not downgrade: ' + r.revision);
  assert.equal(fresh.memoryOf('c1').memory.eventsSeen, 8);
  const back = fresh.restore({ snapshot: oldSnap, expectedRevision: fresh.attachedIds().revision });
  assert.equal(back.ok, false);
  assert.equal(fresh.memoryOf('c1').memory.eventsSeen, 8);
  assert.equal(fresh.recordEvent({ eventId: 'ev0', type: 'player_helped', characterId: 'c1', targetId: null, amount: 0.5, tick: 0 }).duplicate, true);
});
check('hold8154230764b: same-length event type change is canonical conflict', () => {
  const ai = readyAi();
  ai.attach('c1', companionProfile);
  const ev = { eventId: 'e1', type: 'player_helped', characterId: 'c1', targetId: null, amount: 0.5, tick: 0 };
  assert.equal(ai.recordEvent(ev).ok, true);
  assert.equal(ai.recordEvent({ ...ev, type: 'player_healed' }).reason, 'EVENT_ID_CONFLICT');
  assert.equal(ai.recordEvent(ev).duplicate, true);
  const ai2 = readyAi();
  ai2.attach('c1', companionProfile);
  const st = { tick: 0, characters: [char('c1', 100, 100, 0, 0)], events: [ev], squad: null, boss: null };
  assert.equal(ai2.update(1 / 60, st).ok, true);
  const st2 = { tick: 1, characters: [char('c1', 100, 100, 0, 0)], events: [{ ...ev, type: 'player_healed' }], squad: null, boss: null };
  assert.equal(ai2.update(1 / 60, st2).reason, 'EVENT_ID_CONFLICT');
});
check('hold8154230764c: tick regression cannot re-emit executed batch', () => {
  let emits = 0;
  const ai = makeAi();
  ai.init({ hostId: 'h', emitIntent: () => { emits += 1; } });
  ai.attach('m1', monsterProfile);
  const chars = [char('m1', 100, 100, 0, 0, [ent('p1', 50, 50, 1, 0)])];
  const r0 = ai.update(1 / 60, { tick: 0, characters: chars });
  assert.equal(r0.ok, true); assert.equal(r0.replayed, false);
  assert.equal(ai.update(1 / 60, { tick: 1, characters: chars }).ok, true);
  const back = ai.update(1 / 60, { tick: 0, characters: chars });
  assert.equal(back.ok, false);
  assert.ok(['BATCH_ALREADY_EXECUTED', 'TICK_REGRESSION'].includes(back.reason), back.reason);
  assert.equal(emits, 2);
  // reconnect: snapshot carries receipts/lastTick, old tick stays blocked
  const snap = ai.serialize().snapshot;
  const ai2 = makeAi();
  let emits2 = 0;
  ai2.init({ hostId: 'h', emitIntent: () => { emits2 += 1; } });
  assert.equal(ai2.restore({ snapshot: snap, expectedRevision: 0 }).ok, true);
  assert.equal(ai2.update(1 / 60, { tick: 0, characters: chars }).ok, false);
  assert.equal(emits2, 0);
  assert.equal(ai2.update(1 / 60, { tick: 2, characters: chars }).ok, true);
});

check('hold8155461862a: restore same tick (0 and 1) exact/variant never re-emits', () => {
  for (const tick of [0, 1]) {
    let emits = 0;
    const ai = makeAi(); ai.init({ hostId: 'h', emitIntent: () => { emits += 1; } });
    ai.attach('m1', monsterProfile);
    const chars = [char('m1', 100, 100, 0, 0, [ent('p1', 50, 50, 1, 0)])];
    if (tick === 1) assert.equal(ai.update(1 / 60, { tick: 0, characters: chars }).ok, true);
    const r = ai.update(1 / 60, { tick, characters: chars });
    assert.equal(r.ok, true); if (tick === 0) assert.equal(r.intents[0].action, 'attack');
    assert.ok(!r.batchId.includes('_e'), 'epoch-independent batchId: ' + r.batchId);
    const snap = ai.serialize().snapshot;
    // exact replay in the same instance: single result, no re-emit
    const replay = ai.update(1 / 60, { tick, characters: chars });
    assert.equal(replay.replayed, true); assert.equal(replay.batchId, r.batchId);
    // variant in the same instance: blocked, no emit
    const variant = [char('m1', 99, 100, 0, 0, [ent('p1', 50, 50, 1, 0)])];
    assert.equal(ai.update(1 / 60, { tick, characters: variant }).reason, 'BATCH_ALREADY_EXECUTED');
    // fresh instance + restore (epoch bump): exact and variant both blocked
    let emits2 = 0;
    const ai2 = makeAi(); ai2.init({ hostId: 'h', emitIntent: () => { emits2 += 1; } });
    assert.equal(ai2.restore({ snapshot: snap, expectedRevision: 0 }).ok, true);
    assert.equal(ai2.update(1 / 60, { tick, characters: chars }).reason, 'BATCH_ALREADY_EXECUTED');
    assert.equal(ai2.update(1 / 60, { tick, characters: variant }).reason, 'BATCH_ALREADY_EXECUTED');
    assert.equal(emits2, 0);
    assert.equal(ai2.update(1 / 60, { tick: tick + 12, characters: chars }).ok, true);
    assert.equal(emits2, 1);
    assert.equal(emits, tick + 1);
  }
  // legacy v2.3 snapshot: epoch-prefixed receipt normalizes, tick stays executed
  const ai = readyAi(); ai.attach('m1', monsterProfile);
  const chars = [char('m1', 100, 100, 0, 0, [ent('p1', 50, 50, 1, 0)])];
  const r0 = ai.update(1 / 60, { tick: 0, characters: chars });
  const snap = JSON.parse(JSON.stringify(ai.serialize().snapshot));
  const fnv = (text) => { let h = 2166136261 >>> 0; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0; return ('00000000' + h.toString(16)).slice(-8); };
  const legacy = { version: '2.3.0', revision: snap.revision, cursor: snap.cursor, slots: snap.slots,
    squads: snap.squads, seenEvents: snap.seenEvents, epoch: 0, lastTick: 0,
    batchReceipts: ['0:0:' + r0.batchId.split('_')[2]], config: snap.config };
  legacy.checksum = fnv(JSON.stringify(legacy));
  let emits3 = 0;
  const ai3 = makeAi(); ai3.init({ hostId: 'h', emitIntent: () => { emits3 += 1; } });
  assert.equal(ai3.restore({ snapshot: legacy, expectedRevision: 0 }).ok, true);
  assert.equal(ai3.update(1 / 60, { tick: 0, characters: chars }).ok, false);
  assert.equal(emits3, 0);
});
check('hold8155461862b: canonical exact before cache; hash collisions never replay', () => {
  let emits = 0;
  const ai = makeAi(); ai.init({ hostId: 'h', emitIntent: () => { emits += 1; } });
  ai.attach('c1', companionProfile); ai.attach('c2', companionProfile);
  const ev = { eventId: 'e1', type: 'player_helped', characterId: 'c1', targetId: 'c2', amount: 0.5, tick: 0 };
  const chars = [char('c1', 100, 100, 0, 0), char('c2', 100, 100, 1, 0)];
  const st = { tick: 0, characters: chars, events: [ev], squad: null, boss: null };
  assert.equal(ai.update(1 / 60, st).ok, true);
  const memBefore = JSON.stringify(ai.memoryOf('c1').memory);
  // XOR swap + amount rounding + same-length type: conflict, never replayed
  for (const bad of [{ ...ev, characterId: 'c2', targetId: 'c1' },
    { ...ev, amount: 0.5000001 }, { ...ev, type: 'player_healed' }]) {
    const r = ai.update(1 / 60, { ...st, events: [bad] });
    assert.equal(r.ok, false); assert.equal(r.reason, 'EVENT_ID_CONFLICT');
    assert.notEqual(r.replayed, true);
  }
  // character/dt/context hash-rounding variants: blocked, never replayed
  const hpVariant = { ...st, characters: [char('c1', 100.0001, 100.0001, 0, 0), chars[1]] };
  assert.equal(ai.update(1 / 60, hpVariant).reason, 'BATCH_ALREADY_EXECUTED');
  assert.equal(ai.update(1 / 30, st).reason, 'BATCH_ALREADY_EXECUTED'); // dt differs
  const ctxVariant = { ...st, squad: { focusTargetId: null, healerId: null, anchorX: 0.0001, anchorY: 0 } };
  assert.equal(ai.update(1 / 60, ctxVariant).ok, false);
  assert.equal(emits, 1);
  assert.equal(JSON.stringify(ai.memoryOf('c1').memory), memBefore);
  // exact input still replays the single result without emitting
  assert.equal(ai.update(1 / 60, st).replayed, true);
  assert.equal(emits, 1);
});
check('hold8155461862c: failed restore is atomic (ledger full, state identical)', () => {
  const big = (prefix, id) => {
    const ai = readyAi(); ai.attach(id, companionProfile);
    for (let i = 0; i < 4097; i++) {
      assert.equal(ai.recordEvent({ eventId: prefix + i, type: 'player_helped',
        characterId: id, targetId: null, amount: 0.5, tick: i }).ok, true);
    }
    return ai;
  };
  const host = big('a', 'm1'); const src = big('b', 'm2');
  assert.equal(host.attachedIds().revision, 4098);
  const before = JSON.stringify(host.serialize().snapshot);
  const r = host.restore({ snapshot: src.serialize().snapshot, expectedRevision: 4098 });
  assert.equal(r.ok, false); assert.equal(r.reason, 'EVENT_LEDGER_FULL');
  assert.equal(JSON.stringify(host.serialize().snapshot), before);
  assert.deepEqual(host.attachedIds().ids, ['m1']);
  assert.equal(host.attachedIds().revision, 4098);
  assert.equal(host.memoryOf('m1').ok, true);
  assert.equal(host.memoryOf('m2').ok, false);
  assert.equal(host.recordEvent({ eventId: 'a0', type: 'player_helped', characterId: 'm1',
    targetId: null, amount: 0.5, tick: 0 }).duplicate, true);
  assert.equal(host.update(1 / 60, { tick: 0, characters: [char('m1', 100, 100, 0, 0)] }).ok, true);
});

check('hold8156158512: 4097+ emit failures keep receipts capped, serialize/restore, tick authority', () => {
  assert.equal(BLOCK_META.version, '2.5.0');
  const chars = [char('m1', 100, 100, 0, 0)];
  let emits = 0;
  const ai = makeAi();
  ai.init({ hostId: 'h', emitIntent: () => { emits += 1; throw new Error('host died'); } });
  ai.attach('m1', monsterProfile);
  for (let tick = 0; tick < 4200; tick++) {
    const r = ai.update(1 / 60, { tick, characters: chars });
    assert.equal(r.reason, 'HOST_EMIT_FAILED', 'tick ' + tick);
  }
  assert.equal(emits, 4200);
  const snap = ai.serialize().snapshot;
  assert.equal(snap.version, '2.5.0');
  assert.ok(snap.batchReceipts.length <= 4096, 'receipts ' + snap.batchReceipts.length);
  assert.equal(snap.lastTick, 4199);
  let emits2 = 0;
  const fresh = makeAi();
  fresh.init({ hostId: 'h', emitIntent: () => { emits2 += 1; } });
  assert.equal(fresh.restore({ snapshot: snap, expectedRevision: 0 }).ok, true);
  assert.equal(fresh.update(1 / 60, { tick: 4198, characters: chars }).ok, false); // previous tick blocked
  assert.equal(fresh.update(1 / 60, { tick: 4199, characters: chars }).reason, 'BATCH_ALREADY_EXECUTED'); // lastTick exact dup
  assert.equal(emits2, 0);
  assert.equal(fresh.update(1 / 60, { tick: 4200, characters: chars }).ok, true); // next tick allowed
  assert.equal(emits2, 1);
  // original keeps failing forward without breaking its own snapshot
  assert.equal(ai.update(1 / 60, { tick: 4200, characters: chars }).reason, 'HOST_EMIT_FAILED');
  const snap2 = ai.serialize().snapshot;
  assert.ok(snap2.batchReceipts.length <= 4096);
  const fresh2 = readyAi();
  assert.equal(fresh2.restore({ snapshot: snap2, expectedRevision: 0 }).ok, true);
});
check('hold8156158512 sibling: same-tick cap authority, both emit paths, merge overflow atomic', () => {
  // v2.4+ one execution per tick: same-tick distinct batches never reach
  // the cap; they are blocked with no emit and no event applied.
  for (const throws of [false, true]) {
    let emits = 0;
    const ai = makeAi();
    ai.init({ hostId: 'h', emitIntent: () => { emits += 1; if (throws) throw new Error('host died'); } });
    ai.attach('m1', monsterProfile);
    const first = ai.update(1 / 60, { tick: 0, characters: [char('m1', 100, 100, 0, 0)] });
    assert.equal(first.ok, !throws);
    if (throws) assert.equal(first.reason, 'HOST_EMIT_FAILED');
    const seenBefore = ai.memoryOf('m1').memory.eventsSeen;
    const variant = ai.update(1 / 60, { tick: 0, characters: [char('m1', 100, 100, 1, 0)],
      events: [{ eventId: 'same-tick', type: 'player_helped', characterId: 'm1', targetId: null, amount: 1, tick: 0 }],
      squad: null, boss: null });
    assert.equal(variant.reason, 'BATCH_ALREADY_EXECUTED');
    assert.equal(emits, 1);
    assert.equal(ai.memoryOf('m1').memory.eventsSeen, seenBefore);
    const next = ai.update(1 / 60, { tick: 1, characters: [char('m1', 100, 100, 1, 0)] });
    assert.equal(next.ok, !throws); // advancing the tick is allowed again
    assert.ok(ai.serialize().snapshot.batchReceipts.length <= 4096);
  }
  // ledger exactly at cap (4096 receipts at lastTick) restores, blocks
  // that tick, and prunes once the tick advances
  const fnv = (text) => { let h = 2166136261 >>> 0;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
    return ('00000000' + h.toString(16)).slice(-8); };
  const resign = (snap, patch) => { const { checksum, ...body } = JSON.parse(JSON.stringify(snap));
    Object.assign(body, patch); return { ...body, checksum: fnv(JSON.stringify(body)) }; };
  const base = readyAi(); base.attach('m1', monsterProfile);
  base.update(1 / 60, { tick: 5, characters: [char('m1', 100, 100, 0, 0)] });
  const baseSnap = base.serialize().snapshot;
  const full = Array.from({ length: 4096 }, (_, i) =>
    '5:' + i.toString(16).padStart(16, '0')).sort();
  const capped = readyAi();
  assert.equal(capped.restore({ snapshot: resign(baseSnap, { batchReceipts: full }),
    expectedRevision: 0 }).ok, true);
  assert.equal(capped.serialize().snapshot.batchReceipts.length, 4096);
  assert.equal(capped.update(1 / 60, { tick: 5, characters: [char('m1', 100, 100, 9, 9)] }).reason,
    'BATCH_ALREADY_EXECUTED');
  assert.equal(capped.update(1 / 60, { tick: 6, characters: [char('m1', 100, 100, 9, 9)] }).ok, true);
  assert.ok(capped.serialize().snapshot.batchReceipts.length <= 4096);
  // merge overflow at lastTick: BATCH_LEDGER_FULL before mutation, unchanged
  const victim = readyAi(); victim.attach('m1', monsterProfile);
  victim.update(1 / 60, { tick: 5, characters: [char('m1', 100, 100, 3, 3)] });
  const before = victim.serialize().snapshot;
  assert.equal(victim.restore({ snapshot: resign(baseSnap, { batchReceipts: full }),
    expectedRevision: victim.attachedIds().revision }).reason, 'BATCH_LEDGER_FULL');
  const after = victim.serialize().snapshot;
  assert.equal(after.revision, before.revision);
  assert.equal(after.lastTick, before.lastTick);
  assert.deepEqual(after.batchReceipts, before.batchReceipts);
  assert.equal(victim.update(1 / 60, { tick: 6, characters: [char('m1', 100, 100, 3, 3)] }).ok, true);
});
check('hold8156158512 sibling: restore merge capped, forged receipts rejected, legacy compat', () => {
  const fnv = (text) => { let h = 2166136261 >>> 0;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
    return ('00000000' + h.toString(16)).slice(-8); };
  const resign = (snap, patch) => { const { checksum, ...body } = JSON.parse(JSON.stringify(snap));
    Object.assign(body, patch); return { ...body, checksum: fnv(JSON.stringify(body)) }; };
  // merge of two 3000-receipt lineages prunes below lastTick, stays restorable
  const src = readyAi(); src.attach('m1', monsterProfile);
  for (let tick = 0; tick < 3000; tick++) src.update(1 / 60, { tick, characters: [char('m1', 100, 100, 0, 0)] });
  const dst = readyAi(); dst.attach('m1', monsterProfile);
  for (let tick = 0; tick < 3000; tick++) dst.update(1 / 60, { tick, characters: [char('m1', 100, 100, 1, 1)] });
  assert.equal(dst.restore({ snapshot: src.serialize().snapshot,
    expectedRevision: dst.attachedIds().revision }).ok, true);
  const merged = dst.serialize().snapshot;
  assert.ok(merged.batchReceipts.length <= 4096, 'merged ' + merged.batchReceipts.length);
  assert.equal(merged.lastTick, 2999);
  const fresh = readyAi();
  assert.equal(fresh.restore({ snapshot: merged, expectedRevision: 0 }).ok, true);
  assert.equal(dst.update(1 / 60, { tick: 2998, characters: [char('m1', 100, 100, 1, 1)] }).ok, false);
  assert.equal(dst.update(1 / 60, { tick: 2999, characters: [char('m1', 100, 100, 1, 1)] }).reason, 'BATCH_ALREADY_EXECUTED');
  assert.equal(dst.update(1 / 60, { tick: 3000, characters: [char('m1', 100, 100, 1, 1)] }).ok, true);
  // forged receipt shapes / authority inconsistencies fail closed
  const base = readyAi(); base.attach('m1', monsterProfile);
  base.update(1 / 60, { tick: 5, characters: [char('m1', 100, 100, 0, 0)] });
  const baseSnap = base.serialize().snapshot;
  const hash = '0123456789abcdef';
  for (const bad of [['garbage'], ['6:' + hash], ['1:5:' + hash], ['05:' + hash],
    ['0:05:' + hash], ['5:' + hash, '0:5:' + hash]]) {
    const ai = readyAi();
    assert.equal(ai.restore({ snapshot: resign(baseSnap, { batchReceipts: bad }),
      expectedRevision: 0 }).reason, 'INVALID_SNAPSHOT', bad.join(','));
  }
  // v2.4.0 and v2.3.0 snapshots still restore, keep lastTick duplicate authority
  for (const version of ['2.4.0', '2.3.0']) {
    const legacy = readyAi();
    assert.equal(legacy.restore({ snapshot: resign(baseSnap, { version }),
      expectedRevision: 0 }).ok, true, version);
    assert.equal(legacy.update(1 / 60, { tick: 5, characters: [char('m1', 100, 100, 0, 0)] }).reason,
      'BATCH_ALREADY_EXECUTED');
    assert.equal(legacy.update(1 / 60, { tick: 6, characters: [char('m1', 100, 100, 0, 0)] }).ok, true);
  }
  // epoch ceiling: restore that would mint an unrestorable epoch fails closed
  const epochAi = readyAi();
  assert.equal(epochAi.restore({ snapshot: resign(baseSnap, { epoch: 1000000, batchReceipts: [] }),
    expectedRevision: 0 }).reason, 'EPOCH_EXHAUSTED');
  assert.deepEqual(epochAi.attachedIds().ids, []);
});

console.log('\n' + passed + '/' + passed + ' PASS');
