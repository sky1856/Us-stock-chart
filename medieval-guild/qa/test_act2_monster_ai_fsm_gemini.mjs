// test_act2_monster_ai_fsm_gemini.js
// Unit & counterexample tests for Act 2 Monster/Elite/Boss AI FSM.
// Standalone Node v18+ runner (no package.json "type":"module" needed).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
async function loadEsmJs(relPath) {
  const code = fs.readFileSync(path.resolve("medieval-guild/qa", relPath), 'utf8');
  return import(`data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`);
}

const mod = await loadEsmJs('../src/rpg/act2_monster_ai_fsm_gemini.js');
let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`PASS [${passed}] ${name}`); };

test('Exports MODULE_ID, MODULE_VERSION, BLOCK_META cleanly', () => {
  assert.equal(mod.MODULE_ID, 'act2_monster_ai_fsm_gemini');
  assert.equal(mod.BLOCK_META.id, mod.MODULE_ID);
  assert.equal(mod.BLOCK_META.kind, 'pure');
  assert.deepEqual(mod.BLOCK_META.deps, []);
});

test('Rejects unknown archetype and invalid seed/maxDt fail-closed', () => {
  assert.equal(mod.createMonsterAiFsm({ archetypeId: 'missing_mob' }).ok, false);
  assert.equal(mod.createMonsterAiFsm({ archetypeId: 'tide_crab', seed: 1.5 }).ok, false);
  assert.equal(mod.createMonsterAiFsm({ archetypeId: 'tide_crab', maxDt: 0 }).ok, false);
});

test('Full normal lifecycle: idle -> aggro -> chase -> windup -> attack -> recover -> chase', () => {
  const fsm = mod.createMonsterAiFsm({ archetypeId: 'tide_crab', seed: 42 });
  assert.equal(fsm.step(0.05, { distance: 5, hasTarget: true }).state, 'aggro');
  for (let i = 0; i < 6; i += 1) fsm.step(0.05, { distance: 5, hasTarget: true });
  assert.equal(fsm.getState().state, 'chase');
  const w = fsm.step(0.05, { distance: 1.5, hasTarget: true });
  assert.equal(w.state, 'windup');
  assert.ok(w.activePattern && w.activePattern.telegraph);
  for (let i = 0; i < 10; i += 1) fsm.step(0.05, { distance: 1.5, hasTarget: true });
  const cur = fsm.getState();
  assert.ok(['attack', 'recover'].includes(cur.state));
  assert.equal(cur.attackSeq, 1);
});

test('Idle transitions to patrol and back when no target', () => {
  const fsm = mod.createMonsterAiFsm({ archetypeId: 'salt_skeleton', seed: 7, patrolWaitSec: 0.2 });
  fsm.step(0.1, { hasTarget: false });
  const p = fsm.step(0.1, { hasTarget: false });
  assert.equal(p.state, 'patrol');
  fsm.step(0.1, { hasTarget: false });
  assert.equal(fsm.step(0.1, { hasTarget: false }).state, 'idle');
});

test('Boss phase transitions fire once each without duplicates and trigger enrage on final phase', () => {
  const boss = mod.createMonsterAiFsm({ archetypeId: 'fallen_archbishop', seed: 99 });
  const r1 = boss.step(0.05, { hp: 1400, maxHp: 2200, distance: 10, hasTarget: true }); // ~63.6% <= 65%
  assert.equal(r1.phase, 2);
  const p2Count = r1.events.filter((e) => e.type === 'phase' && e.phase === 2).length;
  assert.equal(p2Count, 1);
  // Repeat at same HP ratio: no duplicate phase 2 event
  const r2 = boss.step(0.05, { hp: 1350, maxHp: 2200, distance: 10, hasTarget: true });
  assert.equal(r2.events.filter((e) => e.type === 'phase').length, 0);
  // Drop to <= 30%: phase 3 + enrage
  const r3 = boss.step(0.05, { hp: 600, maxHp: 2200, distance: 10, hasTarget: true });
  assert.equal(r3.phase, 3);
  assert.equal(r3.enraged, true);
  assert.equal(r3.state, 'enrage');
  // Heal back up & drop again: still no duplicate phase 2/3
  const r4 = boss.step(0.05, { hp: 2000, maxHp: 2200, distance: 10, hasTarget: true });
  const r5 = boss.step(0.05, { hp: 500, maxHp: 2200, distance: 10, hasTarget: true });
  assert.equal(r4.events.filter((e) => e.type === 'phase').length, 0);
  assert.equal(r5.events.filter((e) => e.type === 'phase').length, 0);
});

test('Stagger interrupts windup and clears activePattern', () => {
  const fsm = mod.createMonsterAiFsm({ archetypeId: 'fortress_executioner', seed: 11 });
  fsm.step(0.05, { distance: 5, hasTarget: true });
  for (let i = 0; i < 6; i += 1) fsm.step(0.05, { distance: 5, hasTarget: true });
  assert.equal(fsm.step(0.05, { distance: 2, hasTarget: true }).state, 'windup');
  const st = fsm.step(0.05, { distance: 2, hasTarget: true, stagger: true });
  assert.equal(st.state, 'stagger');
  assert.equal(st.activePattern, null);
});

test('Dead state is terminal and rejects forceAttack', () => {
  const fsm = mod.createMonsterAiFsm({ archetypeId: 'deep_tide_mother', seed: 5 });
  const d1 = fsm.step(0.05, { hp: 0, maxHp: 1650, distance: 2, hasTarget: true });
  assert.equal(d1.state, 'dead');
  assert.equal(fsm.isDead(), true);
  const d2 = fsm.step(0.05, { hp: 500, maxHp: 1650, distance: 2, hasTarget: true, forceAttack: true });
  assert.equal(d2.state, 'dead');
  assert.ok(d2.events.some((e) => e.type === 'rejected' && e.reason === 'dead-cannot-attack'));
});

test('Negative, NaN, and Infinity dt are rejected fail-closed', () => {
  const fsm = mod.createMonsterAiFsm({ archetypeId: 'tide_crab', seed: 1 });
  assert.equal(fsm.step(-0.01, { distance: 3 }).ok, false);
  assert.equal(fsm.step(Number.NaN, { distance: 3 }).ok, false);
  assert.equal(fsm.step(Number.POSITIVE_INFINITY, { distance: 3 }).ok, false);
});

test('Invalid hp (> maxHp or negative) and throwing getter context fail-closed', () => {
  const fsm = mod.createMonsterAiFsm({ archetypeId: 'tide_crab', seed: 1 });
  assert.equal(fsm.step(0.05, { hp: 999, maxHp: 100, distance: 3 }).ok, false);
  assert.equal(fsm.step(0.05, { hp: -1, maxHp: 100, distance: 3 }).ok, false);
  const evil = {};
  Object.defineProperty(evil, 'distance', { enumerable: true, get() { throw new Error('boom'); } });
  assert.equal(fsm.step(0.05, evil).ok, false);
});

test('Same seed produces identical pattern sequences across independent runs', () => {
  const run = (seed) => {
    const f = mod.createMonsterAiFsm({ archetypeId: 'deep_tide_mother', seed });
    const out = [];
    for (let i = 0; i < 60; i += 1) {
      const s = f.step(0.1, { hp: 500, maxHp: 1650, distance: 3, hasTarget: true });
      for (const e of s.events) if (e.type === 'attack') out.push(e.pattern.id);
    }
    return out;
  };
  assert.deepEqual(run(12345), run(12345));
});

test('Zero Math.random in source file', () => {
  const src = fs.readFileSync(path.resolve(__dirname, '../src/rpg/act2_monster_ai_fsm_gemini.js'), 'utf8');
  assert.equal(/Math\.random\s*\(/.test(src), false);
});

console.log(`\nALL PASSED: ${passed}/${passed}`);
