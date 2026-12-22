// test_dark_muse_neuro_v52.js — 다크뮤즈엔진 v0.7.0 신경 가소성 QA
import {
  DARK_MUSE_NEURO, createNetwork, learnEpisode, predictNext, planSpeculative,
  planFusion, planSelfHeal, consolidate, evolveOrder, attentionBudget,
} from '../src/rpg/dark_muse_neuro_v52.js';

let pass = 0; let failCount = 0;
const t = (name, cond) => { if (cond) { pass += 1; } else { failCount += 1; console.error('FAIL', name); } };

t('version', DARK_MUSE_NEURO.version === '0.7.0');
const blocks = [
  { id: 'load_save', effect: 'query', cost: 2 },
  { id: 'calc_stats', effect: 'pure', cost: 3 },
  { id: 'render_hud', effect: 'pure', cost: 5 },
  { id: 'pay_reward', effect: 'reward', cost: 1 },
  { id: 'write_save', effect: 'state', cost: 2 },
];
const created = createNetwork(blocks);
t('create', created.ok && created.network.episodes === 0);
t('create-dup-reject', !createNetwork([...blocks, blocks[0]]).ok);
t('create-bad-effect', !createNetwork([{ id: 'x', effect: 'magic' }]).ok);

// 헤비안: 반복 에피소드 후 연속 쌍 가중치 상승, 입력 불변
let net = created.network;
for (let i = 0; i < 10; i += 1) {
  net = learnEpisode(net, { sequence: ['load_save', 'calc_stats', 'render_hud'], success: true }).network;
}
const syn = net.synapses.find((s) => s.from === 'load_save' && s.to === 'calc_stats');
t('hebbian-strong', syn && syn.weight > 0.8);
t('immutable-input', created.network.synapses.length === 0 && created.network.episodes === 0);
t('episodes-count', net.episodes === 10);
// 실패 에피소드는 약화
const weakened = learnEpisode(net, { sequence: ['load_save', 'calc_stats'], success: false }).network;
t('failure-weakens', weakened.synapses.find((s) => s.from === 'load_save' && s.to === 'calc_stats').weight < syn.weight);
t('unknown-block-reject', !learnEpisode(net, { sequence: ['nope'] }).ok);

// 예측: calc_stats 다음은 render_hud가 1위, 확률 합 ~1
const pred = predictNext(net, ['load_save', 'calc_stats'], 3);
t('predict-top', pred.ok && pred.predictions[0].id === 'render_hud');
t('predict-prob', pred.predictions[0].probability > 0.5);

// 선행계산: pure만, reward/state 제외, 예산 준수
let net2 = created.network;
for (let i = 0; i < 10; i += 1) {
  net2 = learnEpisode(net2, { sequence: ['calc_stats', 'pay_reward'], success: true }).network;
  net2 = learnEpisode(net2, { sequence: ['calc_stats', 'render_hud'], success: true }).network;
}
const spec = planSpeculative(net2, ['calc_stats'], { maxCost: 100, minProbability: 0.1 });
t('speculative-pure-only', spec.ok && spec.precompute.every((p) => p.id !== 'pay_reward')
  && spec.excludedEffects.includes('pay_reward'));
const specBudget = planSpeculative(net2, ['calc_stats'], { maxCost: 0, minProbability: 0 });
t('speculative-budget', specBudget.ok && specBudget.spent === 0 && specBudget.precompute.length === 0);

// 융합: 강한 연결 매크로, effect 포함 시 원자 표시
const fusion = planFusion(net, 0.8);
t('fusion-macro', fusion.ok && fusion.macros.length >= 1 && fusion.macros[0].steps.length === 2);
let net3 = created.network;
for (let i = 0; i < 12; i += 1) {
  net3 = learnEpisode(net3, { sequence: ['pay_reward', 'write_save'], success: true }).network;
}
const fusionFx = planFusion(net3, 0.8);
t('fusion-atomic', fusionFx.macros.some((m) => m.requiresAtomic));

// 자기치유: open 우회 / half-open 탐침 / closed 정상
const heal = planSelfHeal([
  { id: 'flaky', failures: 8, successes: 2, lastFailureAt: 100000, cooldownMs: 60000, fallbackId: 'stable' },
  { id: 'stable', failures: 0, successes: 10 },
  { id: 'recovering', failures: 5, successes: 5, lastFailureAt: 0, cooldownMs: 60000 },
], 120000);
t('heal-open', heal.routes[0].state === 'open' && heal.routes[0].routeTo === 'stable');
t('heal-closed', heal.routes[1].state === 'closed' && heal.routes[1].routeTo === 'stable');
t('heal-half-open', heal.routes[2].state === 'half-open' && heal.routes[2].probeOnly);

// 수면 통합: 재생 + 가지치기 + 매크로
const slept = consolidate(created.network, Array.from({ length: 12 }, () => (
  { sequence: ['load_save', 'calc_stats', 'render_hud'], success: true })), 0.05);
t('consolidate', slept.ok && slept.stats.replayed === 12 && slept.stats.macros.length >= 1);
t('consolidate-prune', slept.network.synapses.every((s) => s.weight >= 0.05));

// 진화: 의존성·effect 순서 보존, 원래보다 나쁘지 않음, 결정론
const steps = [
  { id: 'a', effect: 'pure', cost: 10, deps: [] },
  { id: 'b', effect: 'pure', cost: 1, deps: [] },
  { id: 'pay', effect: 'reward', cost: 1, deps: ['b'] },
  { id: 'c', effect: 'pure', cost: 1, deps: ['a'] },
  { id: 'save', effect: 'state', cost: 1, deps: ['pay'] },
];
const evo1 = evolveOrder(steps, { seed: 42, generations: 24, population: 16 });
const evo2 = evolveOrder(steps, { seed: 42, generations: 24, population: 16 });
t('evolve-ok', evo1.ok && evo1.criticalPathCost <= evo1.originalCriticalPathCost);
t('evolve-deterministic', JSON.stringify(evo1.order) === JSON.stringify(evo2.order));
const pos = new Map(evo1.order.map((id, i) => [id, i]));
t('evolve-deps', pos.get('b') < pos.get('pay') && pos.get('a') < pos.get('c') && pos.get('pay') < pos.get('save'));
t('evolve-effect-order', pos.get('pay') < pos.get('save'));
t('evolve-invalid-reject', !evolveOrder([{ id: 'a', deps: ['ghost'] }]).ok);

// 주의 예산: 합계 정확, 현저성 높을수록 많이
const att = attentionBudget([{ id: 'a', salience: 100 }, { id: 'b', salience: 1 }, { id: 'c', salience: 0 }], 100);
t('attention-sum', att.ok && att.allocations.reduce((x, r) => x + r.amount, 0) === 100);
t('attention-order', att.allocations[0].amount > att.allocations[1].amount);

// 입력 안전: 던지는 getter 미실행, sparse, 프로토타입 키, 거대 수치
let getterCalls = 0;
const evil = { sequence: ['load_save'] };
Object.defineProperty(evil, 'success', { enumerable: true, get() { getterCalls += 1; throw new Error('boom'); } });
t('getter-not-run', !learnEpisode(net, evil).ok && getterCalls === 0);
const sparse = []; sparse.length = 3; sparse[0] = 'load_save';
t('sparse-reject', !learnEpisode(net, { sequence: sparse }).ok);
t('proto-reject', !createNetwork(JSON.parse('[{"id":"a","__proto__":{"x":1}}]')).ok);
t('huge-cost-reject', !createNetwork([{ id: 'a', cost: Number.MAX_VALUE }]).ok);
t('nan-reject', !attentionBudget([{ id: 'a', salience: NaN }], 10).ok);


t('evolve-0-1-2-boundary', evolveOrder([]).ok && evolveOrder([]).order.length===0
  && evolveOrder([{id:'only',effect:'reward'}]).order.join()==='only'
  && evolveOrder([{id:'a'},{id:'b',deps:['a']}]).order.join()==='a,b');
t('speculative-plan-only', spec.planOnly===true && spec.payout===0 && spec.requiresVerifiedReadOnlyRegistry===true);

console.log(`dark_muse_neuro v${DARK_MUSE_NEURO.version}: ${pass} pass, ${failCount} fail`);
if (failCount) process.exit(1);
