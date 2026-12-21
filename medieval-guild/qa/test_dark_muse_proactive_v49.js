// Dark Muse Engine v2.3.0 proactive intelligence QA (independent Node).
import {
  ENGINE_VERSION, BLOCK_META, planGoals, detectSituation, planWorkQueue,
  evaluateSelf, safetyGuard, planProactiveCycle,
} from '../src/rpg/dark_muse_proactive_v49.js';

let pass = 0; let failCount = 0;
const check = (name, cond) => { if (cond) pass++; else { failCount++; console.log('FAIL', name); } };

check('version', ENGINE_VERSION === '2.3.0' && BLOCK_META.kind === 'pure' && Object.isFrozen(BLOCK_META));

// Goal planning: priority order, exact budget, dependency waves.
const goals = planGoals({
  budget: 100,
  goals: [
    { id: 'core', value: 1, urgency: 1, confidence: 1 },
    { id: 'ui', value: 0.5, urgency: 0.5, confidence: 0.5, deps: ['core'] },
    { id: 'docs', value: 0.2, urgency: 0.2, confidence: 0.2 },
  ],
});
check('goals ok', goals.ok && goals.budgetTotal === 100);
check('goals budget sum', goals.goals.reduce((s, g) => s + g.budget, 0) === 100);
check('goals top priority', goals.goals[0].id === 'core');
check('goals waves deps', goals.waves[0].includes('core') && goals.waves.flat().indexOf('ui') > goals.waves.flat().indexOf('core'));
check('goals cycle rejected', !planGoals({ budget: 10, goals: [
  { id: 'a', value: 1, urgency: 1, confidence: 1, deps: ['b'] },
  { id: 'b', value: 1, urgency: 1, confidence: 1, deps: ['a'] },
] }).ok);
check('goals huge budget rejected', !planGoals({ budget: Number.MAX_VALUE, goals: [
  { id: 'a', value: 1, urgency: 1, confidence: 1 },
] }).ok);

// Situation awareness: crossings, sharp delta, dedupe, quiet.
const sit = detectSituation({ metrics: [
  { id: 'vram', before: 80, after: 97, warnAbove: 90, critAbove: 96 },
  { id: 'fps', before: 60, after: 58 },
  { id: 'errors', before: 1, after: 9 },
  { id: 'errors', before: 1, after: 9 },
] });
check('situation alerts', sit.ok && sit.alerts.length === 2 && sit.alerts[0].kind === 'crit-crossing');
check('situation quiet', detectSituation({ metrics: [{ id: 'fps', before: 60, after: 60 }] }).quiet === true);

// Work queue: overlap prevention, deps, completed unlock, parallel cap.
const queue = planWorkQueue({
  maxParallel: 8,
  completed: ['done1'],
  tasks: [
    { id: 'done1', files: ['a.js'] },
    { id: 't1', files: ['shared.js'] },
    { id: 't2', files: ['shared.js'] },
    { id: 't3', files: ['other.js'], deps: ['done1'] },
    { id: 't4', files: ['x.js'], deps: ['t1'] },
  ],
});
check('queue ok', queue.ok && queue.pending === 4);
check('queue overlap split', !(queue.waves[0].includes('t1') && queue.waves[0].includes('t2')));
check('queue dep order', queue.waves.flat().indexOf('t4') > queue.waves.flat().indexOf('t1'));
check('queue next wave', queue.next === queue.waves[0]);
check('queue cycle rejected', !planWorkQueue({ tasks: [
  { id: 'a', deps: ['b'] }, { id: 'b', deps: ['a'] },
] }).ok);
const capped = planWorkQueue({ maxParallel: 2, tasks: [
  { id: 'a', files: ['1'] }, { id: 'b', files: ['2'] }, { id: 'c', files: ['3'] },
] });
check('queue parallel cap', capped.ok && capped.waves[0].length === 2);
// DOT counterexample: path aliases of one file must serialize, not share a wave.
const aliasQueue = planWorkQueue({ tasks: [
  { id: 'a', files: ['src/rpg/rules.js'] },
  { id: 'b', files: ['src/rpg/./rules.js'] },
  { id: 'c', files: ['./src//rpg/rules.js'] },
  { id: 'd', files: ['src\\rpg\\rules.js'] },
  { id: 'e', files: ['src/other/../rpg/rules.js'] },
  { id: 'f', files: ['src/rpg/other.js'] },
] });
check('queue path aliases serialize', aliasQueue.ok
  && aliasQueue.waves.every((w) => w.filter((id) => 'abcde'.includes(id)).length <= 1)
  && aliasQueue.waves[0].includes('f'));
check('queue root escape rejected', !planWorkQueue({ tasks: [{ id: 'a', files: ['../secret.js'] }] }).ok);
check('queue empty path rejected', !planWorkQueue({ tasks: [{ id: 'a', files: ['./'] }] }).ok);

// Self-evaluation: quality, causes, clamped weights, input immutable.
const weightsIn = { fast: 1, slow: 1 };
const selfEval = evaluateSelf({
  weights: weightsIn,
  results: [
    { strategy: 'fast', ok: true, quality: 0.9 },
    { strategy: 'fast', ok: true, quality: 1 },
    { strategy: 'slow', ok: false, cause: 'rate-limit' },
    { strategy: 'slow', ok: false, cause: 'counterexample' },
  ],
});
check('self ok', selfEval.ok && selfEval.passed === 2 && selfEval.failed === 2);
check('self causes', selfEval.causes['rate-limit'] === 1 && selfEval.causes.counterexample === 1);
check('self weights move', selfEval.weights.fast > 1 && selfEval.weights.slow < 1 && weightsIn.fast === 1);
check('self bad cause rejected', !evaluateSelf({ results: [{ strategy: 'x', ok: false, cause: 'nope' }] }).ok);

// Safety guard: stop, bypass, big decision, merge rules, proceed.
check('guard stop halts', safetyGuard({ action: 'work-queue', directive: '중단' }).decision === 'halt');
check('guard bypass refused', safetyGuard({ action: 'work-queue', bypassApproval: true }).decision === 'refuse');
check('guard merge escalates', safetyGuard({ action: 'merge' }).decision === 'escalate');
check('guard merge needs review', safetyGuard({ action: 'merge', explicitApproval: true }).decision === 'escalate');
check('guard merge approved', safetyGuard({ action: 'merge', explicitApproval: true, reviewPassed: true }).decision === 'proceed');
check('guard normal proceeds', safetyGuard({ action: 'work-queue' }).decision === 'proceed');
check('guard stop outranks approval', safetyGuard({ action: 'merge', directive: '그만해도 되겠다', explicitApproval: true, reviewPassed: true }).decision === 'halt');

// Proactive cycle: guard short-circuit and full plan.
const halted = planProactiveCycle({ guard: { action: 'work-queue', directive: '중단' }, tasks: [{ id: 'a', files: ['f'] }] });
check('cycle halt', halted.ok && halted.decision === 'halt' && halted.next.length === 0);
const cycle = planProactiveCycle({
  metrics: [{ id: 'vram', before: 80, after: 97, critAbove: 96 }],
  tasks: [{ id: 'a', files: ['f1'] }, { id: 'b', files: ['f2'] }],
});
check('cycle proceed', cycle.ok && cycle.decision === 'proceed' && cycle.alerts.length === 1 && cycle.next.length === 2);

// Input safety: throwing getter never executes, sparse/prototype rejected.
let getterRan = 0;
const evil = {};
Object.defineProperty(evil, 'goals', { enumerable: true, get() { getterRan++; throw new Error('boom'); } });
check('getter not executed', !planGoals(evil).ok && getterRan === 0);
const sparse = []; sparse.length = 3;
check('sparse rejected', !planWorkQueue({ tasks: sparse }).ok);
check('prototype key rejected', !safetyGuard(JSON.parse('{"action":"merge","__proto__":{}}')).ok);
check('deterministic', JSON.stringify(planGoals({ budget: 7, goals: [{ id: 'a', value: 1, urgency: 0, confidence: 0 }] }))
  === JSON.stringify(planGoals({ budget: 7, goals: [{ id: 'a', value: 1, urgency: 0, confidence: 0 }] })));

console.log(`QA ${pass}/${pass + failCount} PASS`);
if (failCount > 0) process.exit(1);
