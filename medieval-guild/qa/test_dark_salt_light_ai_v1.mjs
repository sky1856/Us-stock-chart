// QA for dark_salt_light_ai_v1.js — transplantable lightweight AI.
// Run: node medieval-guild/qa/test_dark_salt_light_ai_v1.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BLOCK_META, PROFILE_PRESETS, MERCENARY_ROSTER, PERSONALITY_AXES, generateMercenaryProfiles, createLightAiModule, createSeededRng, difficultyProfile, adjustDifficulty,
  CLASS_ID, CLASS_ROSTER, CLASS_TRAIT_POOL, HIRE_CARD_SPEC, normalizeClassId, hireCardFor, generateClassMercenaryProfiles,
  PERF_BUDGET, MEMORY_EVENT, moraleFor, bossPhaseFor,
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
  assert.equal(r.ok, true);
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
  const mk = (hp) => bossAi.update(1 / 60, { tick: 0, characters: [char('boss', hp, 1000, 0, 0,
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

console.log('\n' + passed + '/' + passed + ' PASS');
