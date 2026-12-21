// Dark Muse Engine v1.4.0 AI behavior layer — independent Node QA.
// Run: node medieval-guild/qa/test_dark_muse_ai_v49.js
import {
  ENGINE_VERSION, MODULE_ID, BLOCK_META,
  scoreUtility, planBehaviorTree, planAggro, planFlockDecision,
  planBossPhase, planDynamicDifficulty, pickSeededAction,
  planNpcSchedule, planPerception, planAiBudget,
} from '../src/rpg/dark_muse_ai_v49.js';

let pass = 0; let failCount = 0;
const eq = (name, got, want) => {
  const g = JSON.stringify(got); const w = JSON.stringify(want);
  if (g === w) { pass += 1; } else { failCount += 1; console.log(`FAIL ${name}: got ${g} want ${w}`); }
};
const truthy = (name, v) => eq(name, Boolean(v), true);

eq('version', ENGINE_VERSION, '1.4.0');
eq('meta', [MODULE_ID, BLOCK_META.kind, BLOCK_META.deps.length], ['dark_muse_ai', 'pure', 0]);

// Utility AI
const u1 = scoreUtility({ actions: [
  { id: 'attack', considerations: [{ value: 0.9 }, { value: 0.8 }] },
  { id: 'flee', considerations: [{ value: 0.2 }] },
] });
eq('utility chosen', u1.chosen, 'attack');
const u2 = scoreUtility({ actions: [
  { id: 'attack', considerations: [{ value: 0 }, { value: 1 }] },
  { id: 'flee', considerations: [{ value: 0.1 }] },
] });
eq('utility veto', [u2.chosen, u2.ranked[1].score], ['flee', 0]);
eq('utility tie by id', scoreUtility({ actions: [
  { id: 'b', considerations: [{ value: 0.5 }] },
  { id: 'a', considerations: [{ value: 0.5 }] },
] }).chosen, 'a');
eq('utility inverse curve', scoreUtility({ actions: [
  { id: 'heal', considerations: [{ value: 0.1, curve: 'inverse' }] },
  { id: 'attack', considerations: [{ value: 0.5 }] },
] }).chosen, 'heal');
eq('utility bad value', scoreUtility({ actions: [{ id: 'x', considerations: [{ value: 2 }] }] }).ok, false);
eq('utility dup id', scoreUtility({ actions: [
  { id: 'x', considerations: [{ value: 1 }] }, { id: 'x', considerations: [{ value: 1 }] },
] }).ok, false);

// Behavior tree
const tree = { id: 'root', kind: 'selector', children: [
  { id: 'combat', kind: 'sequence', children: [
    { id: 'see', kind: 'condition' }, { id: 'hit', kind: 'action' }] },
  { id: 'idle', kind: 'action' },
] };
eq('bt sequence running', planBehaviorTree({ tree, statuses: { see: 'success', hit: 'running', idle: 'success' } }).status, 'running');
eq('bt fallthrough', planBehaviorTree({ tree, statuses: { see: 'failure', hit: 'success', idle: 'success' } }).activeLeaf, 'idle');
eq('bt missing status', planBehaviorTree({ tree, statuses: { see: 'success' } }).ok, false);
eq('bt budget', planBehaviorTree({ tree, statuses: { see: 'success', hit: 'success', idle: 'success' }, budget: 1 }).reason, 'budget-exceeded');
eq('bt dup node', planBehaviorTree({ tree: { id: 'r', kind: 'selector', children: [{ id: 'r', kind: 'action' }] }, statuses: { r: 'success' } }).ok, false);

// Aggro
const ag1 = planAggro({ entries: [
  { targetId: 'tank', threat: 100, lastHitAgoSec: 0 },
  { targetId: 'mage', threat: 100, lastHitAgoSec: 10 },
], halfLifeSec: 10, currentTargetId: 'tank' });
eq('aggro decay keeps tank', ag1.targetId, 'tank');
const ag2 = planAggro({ entries: [
  { targetId: 'tank', threat: 100 }, { targetId: 'mage', threat: 105 },
], currentTargetId: 'tank', hysteresisPct: 10 });
eq('aggro hysteresis no flip', [ag2.targetId, ag2.switched], ['tank', false]);
const ag3 = planAggro({ entries: [
  { targetId: 'tank', threat: 100 }, { targetId: 'mage', threat: 200 },
], currentTargetId: 'tank', hysteresisPct: 10 });
eq('aggro steal', [ag3.targetId, ag3.switched], ['mage', true]);
eq('aggro taunt cap', planAggro({ entries: [{ targetId: 't', threat: 10, tauntMultiplier: 99 }] }).ok, false);
eq('aggro positive is combat', ag1.state, 'combat');
// DOT counterexample regression: all-zero threat must not pick a hostile.
const agZero = planAggro({ entries: [
  { targetId: 'tank', threat: 0 }, { targetId: 'mage', threat: 0 },
] });
eq('aggro all-zero no target idle', [agZero.ok, agZero.targetId, agZero.state, agZero.switched], [true, null, 'idle', false]);
const agZeroCurrent = planAggro({ entries: [
  { targetId: 'mage', threat: 0 }, { targetId: 'tank', threat: 0 },
], currentTargetId: 'tank' });
eq('aggro all-zero drops current to idle', [agZeroCurrent.targetId, agZeroCurrent.state, agZeroCurrent.switched], [null, 'idle', true]);
eq('aggro all-zero order-independent', [agZero.targetId, agZero.state], [agZeroCurrent.targetId, agZeroCurrent.state]);
const agDecayedZero = planAggro({ entries: [
  { targetId: 'tank', threat: 1, lastHitAgoSec: 86400 },
], halfLifeSec: 0.1, currentTargetId: 'tank' });
eq('aggro decayed-to-zero idle', [agDecayedZero.table[0].effectiveThreat, agDecayedZero.targetId, agDecayedZero.state], [0, null, 'idle']);
let aggroGetterRan = false;
const evilAggro = {};
Object.defineProperty(evilAggro, 'entries', { enumerable: true, get() { aggroGetterRan = true; throw new Error('boom'); } });
eq('aggro getter rejected', planAggro(evilAggro).ok, false);
eq('aggro getter not run', aggroGetterRan, false);

// Flock
const fl1 = planFlockDecision({ self: { x: 0, y: 0 }, neighbors: [{ x: 1, y: 0, vx: 0, vy: 0 }], radius: 3, maxForce: 10 });
truthy('flock separation pushes away', fl1.steerX < 0);
eq('flock empty', planFlockDecision({ self: { x: 0, y: 0 }, neighbors: [] }).neighborsInRadius, 0);
const fl3 = planFlockDecision({ self: { x: 0, y: 0 }, neighbors: [{ x: 0.1, y: 0, vx: 100, vy: 0 }], radius: 3, maxForce: 0.5 });
truthy('flock force capped', Math.hypot(fl3.steerX, fl3.steerY) <= 0.500001);

// Boss phase
eq('boss no transition', planBossPhase({ hpPct: 80, thresholds: [70, 40, 15], currentPhase: 0 }).phase, 0);
eq('boss one step', planBossPhase({ hpPct: 10, thresholds: [70, 40, 15], currentPhase: 0 }).phase, 1);
eq('boss skip allowed', planBossPhase({ hpPct: 10, thresholds: [70, 40, 15], currentPhase: 0, allowSkip: true }).phase, 3);
eq('boss never regress', planBossPhase({ hpPct: 90, thresholds: [70, 40], currentPhase: 2 }).phase, 2);
eq('boss enrage', planBossPhase({ hpPct: 90, thresholds: [70], elapsedSec: 300, enrageAtSec: 240 }).enraged, true);
eq('boss threshold order', planBossPhase({ hpPct: 50, thresholds: [40, 70] }).ok, false);

// Dynamic difficulty
eq('dda ease', planDynamicDifficulty({ recentDeaths: 3, clearTimeRatio: 2 }).adjPct, -5);
eq('dda cap floor', planDynamicDifficulty({ recentDeaths: 99, clearTimeRatio: 9, currentAdjPct: -15 }).adjPct, -15);
eq('dda tighten', planDynamicDifficulty({ recentDeaths: 0, clearTimeRatio: 0.5 }).adjPct, 5);
eq('dda bad current', planDynamicDifficulty({ recentDeaths: 0, clearTimeRatio: 1, currentAdjPct: 99 }).ok, false);

// Seeded choice determinism
const acts = [{ id: 'a', weight: 1 }, { id: 'b', weight: 3 }];
const p1 = pickSeededAction({ seed: 42, actions: acts });
const p2 = pickSeededAction({ seed: 42, actions: acts });
eq('seed deterministic', [p1.chosen, p1.nextSeed], [p2.chosen, p2.nextSeed]);
truthy('seed advances', p1.nextSeed !== 42);
eq('seed zero remapped', pickSeededAction({ seed: 0, actions: acts }).ok, true);

// NPC schedule (wraps midnight)
const sched = { blocks: [
  { activity: 'sleep', fromHour: 22, toHour: 6 },
  { activity: 'work', fromHour: 6, toHour: 18 },
  { activity: 'tavern', fromHour: 18, toHour: 22 },
] };
eq('npc night', planNpcSchedule({ ...sched, hour: 23 }).activity, 'sleep');
eq('npc day', planNpcSchedule({ ...sched, hour: 10 }).activity, 'work');
eq('npc next', planNpcSchedule({ ...sched, hour: 17 }).nextActivity, 'tavern');
eq('npc gap rejected', planNpcSchedule({ blocks: [{ activity: 'work', fromHour: 6, toHour: 18 }], hour: 23 }).ok, false);

// Perception
eq('perception close alert', planPerception({ distance: 2, angleDiffDeg: 170, sightRange: 20 }).state, 'alert');
eq('perception behind unaware', planPerception({ distance: 15, angleDiffDeg: 170, sightRange: 20 }).state, 'unaware');
eq('perception suspicious', planPerception({ distance: 15, angleDiffDeg: 0, sightRange: 20 }).state, 'suspicious');

// AI budget
eq('budget mobile groups', planAiBudget({ agentCount: 100, tier: 'mobile' }).groups, 4);
eq('budget desktop', planAiBudget({ agentCount: 100, tier: 'desktop' }).groups, 1);
eq('budget zero', planAiBudget({ agentCount: 0 }).decisionsPerFrame, 0);

// Input safety: throwing getter never executes, sparse/prototype/huge rejected
let getterRan = false;
const evil = {};
Object.defineProperty(evil, 'actions', { enumerable: true, get() { getterRan = true; throw new Error('boom'); } });
eq('getter rejected', scoreUtility(evil).ok, false);
eq('getter not run', getterRan, false);
const sparse = { actions: [] }; sparse.actions.length = 2;
eq('sparse rejected', scoreUtility(sparse).ok, false);
eq('proto key rejected', planAggro(JSON.parse('{"entries":[{"targetId":"t","threat":1}],"__proto__":{}}')).ok, false);
eq('huge threat rejected', planAggro({ entries: [{ targetId: 't', threat: Number.MAX_VALUE }] }).ok, false);
eq('nan rejected', planPerception({ distance: NaN, angleDiffDeg: 0 }).ok, false);
eq('null input', scoreUtility(null).ok, false);

console.log(`dark_muse_ai v${ENGINE_VERSION} QA: ${pass}/${pass + failCount} PASS`);
if (failCount > 0) process.exit(1);
