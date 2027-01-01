// Performance budget bench for rigid_body_physics_v1 v1.1.0.
// Budget (Node, this machine class): 128-body auto-contact step < 8ms avg,
// 256-body broadphase < 4ms avg. Prints measurements; exits 1 over budget.
// Host/device FPS is separate and unverified here.
import { createWorld, stepWorld, broadphasePairs } from '../modules/rigid_body_physics_v1.js';

const plane = { id: 'ground', shape: { kind: 'plane', normal: [0, 1, 0], offset: 0 }, position: [0, 0, 0], mass: 0, friction: 1 };
function grid(n) {
  const bodies = [plane];
  for (let i = 0; i < n - 1; i++) {
    bodies.push({
      id: `s${i}`, shape: { kind: 'sphere', radius: 0.5 },
      position: [(i % 16) * 1.2, 0.5 + Math.floor(i / 16) * 1.2, (i % 4) * 0.3],
      mass: 1, friction: 0.5,
    });
  }
  const w = createWorld({ bodies });
  if (!w.ok) throw new Error(JSON.stringify(w));
  return w.state;
}
function bench(name, budgetMs, fn, rounds = 30) {
  fn(); // warmup
  const t0 = performance.now();
  for (let i = 0; i < rounds; i++) fn();
  const avg = (performance.now() - t0) / rounds;
  console.log(`${name}: avg ${avg.toFixed(3)}ms (budget ${budgetMs}ms) ${avg < budgetMs ? 'PASS' : 'OVER'}`);
  return avg < budgetMs;
}
let ok = true;
{
  let state = grid(128);
  ok = bench('128-body auto-contact step', 8, () => {
    state = stepWorld(state, { expectedTick: state.tick, dt: 1 / 60, autoContacts: true }).state;
  }) && ok;
}
{
  const state = grid(256);
  ok = bench('256-body broadphase', 4, () => { broadphasePairs(state, { margin: 0.1 }); }) && ok;
}
{
  let state = grid(256);
  ok = bench('256-body auto-contact step', 16, () => {
    state = stepWorld(state, { expectedTick: state.tick, dt: 1 / 60, autoContacts: true }).state;
  }, 10) && ok;
}
if (!ok) process.exit(1);
console.log('bench PASS');
