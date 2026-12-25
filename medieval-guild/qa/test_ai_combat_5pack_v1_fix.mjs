// GEMINI #761 fix regression QA — every DOT counterexample + happy paths.
// Run: node medieval-guild/qa/test_ai_combat_5pack_v1_fix.mjs
import * as M from '../src/gemini/ai_combat_5pack_v1/ai_combat_5pack_v1_fix.js';

let pass = 0, failN = 0;
const ok = (cond, name) => { if (cond) pass++; else { failN++; console.log('FAIL', name); } };
const throwProxy = () => new Proxy({}, { get() { throw new Error('proxy-boom'); } });
const throwGetter = (field) => Object.defineProperty({}, field, { enumerable: true, get() { throw new Error('getter-boom'); } });

// ---- 1 boss ----
ok(M.BOSS_PHASE2_RATIO === 0.50, 'boss-phase2-threshold-0.50');
// forged: full HP + claimed phase2 + purify2 + window -> NO purify victory
const forged = M.evaluateBoss({ hp: 1000, maxHp: 1000, phase: 2, purifyCount: 2, purifyWindowOpen: true });
ok(forged.ok && forged.phase === 1 && forged.purifyVictory === false && forged.outcome === 'ongoing', 'boss-forged-fullhp-no-purify-win');
// 0.55 boundary: ratio 0.54/0.51 still phase1, exactly 0.50 phase2
ok(M.evaluateBoss({ hp: 540, maxHp: 1000, purifyCount: 2, purifyWindowOpen: true }).phase === 1, 'boss-ratio-0.54-phase1');
ok(M.evaluateBoss({ hp: 510, maxHp: 1000, purifyCount: 2, purifyWindowOpen: true }).purifyVictory === false, 'boss-ratio-0.51-no-win');
const legit = M.evaluateBoss({ hp: 500, maxHp: 1000, purifyCount: 2, purifyWindowOpen: true });
ok(legit.ok && legit.phase === 2 && legit.purifyVictory === true && legit.outcome === 'purify-victory', 'boss-legit-purify-win-at-0.50');
ok(M.evaluateBoss({ hp: 400, maxHp: 1000, purifyCount: 1, purifyWindowOpen: true }).purifyVictory === false, 'boss-purify1-no-win');
ok(M.evaluateBoss({ hp: 400, maxHp: 1000, purifyCount: 2, purifyWindowOpen: false }).purifyVictory === false, 'boss-window-closed-no-win');
ok(!M.evaluateBoss({ hp: NaN, maxHp: 1000, purifyCount: 2, purifyWindowOpen: true }).ok, 'boss-hp-NaN-rejected');
ok(!M.evaluateBoss({ hp: undefined, maxHp: 1000, purifyCount: 2, purifyWindowOpen: true }).ok, 'boss-hp-undefined-rejected');
ok(!M.evaluateBoss(throwProxy()).ok, 'boss-proxy-throw-fail-closed');
ok(!M.evaluateBoss(null).ok && !M.evaluateBoss({ hp: 10, maxHp: 0, purifyCount: 0, purifyWindowOpen: false }).ok, 'boss-invalid-inputs');
// Lv45 heirloom 4-job mapping (host job ids; completeness enforced)
const jobs = ['jobA', 'jobB', 'jobC', 'jobD'];
const full = Object.fromEntries(jobs.map((j) => [j, { level: 45, gold: 5000 }]));
ok(M.validateHeirloomLv45JobMap(full, jobs).ok, 'heirloom-lv45-4jobs-ok');
const missing = { ...full }; delete missing.jobD;
ok(!M.validateHeirloomLv45JobMap(missing, jobs).ok, 'heirloom-missing-job-rejected');
ok(!M.validateHeirloomLv45JobMap({ ...full, jobA: { level: 36, gold: 2000 } }, jobs).ok, 'heirloom-wrong-stage-rejected');
ok(!M.validateHeirloomLv45JobMap({ ...full, extra: { level: 45, gold: 5000 } }, jobs).ok, 'heirloom-extra-job-rejected');
ok(!M.validateHeirloomLv45JobMap(full, ['jobA', 'jobB', 'jobC']).ok, 'heirloom-3jobs-rejected');
ok(M.HEIRLOOM_STAGES.map((s) => s.level).join(',') === '1,12,24,36,45'
   && M.HEIRLOOM_STAGES.map((s) => s.gold).join(',') === '0,150,600,2000,5000', 'heirloom-canonical-table');

// ---- 2 monster ----
for (const bad of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'dragon', '']) {
  ok(!M.resolveMonster({ monsterType: bad, hp: 10, maxHp: 10 }).ok, `monster-type-${bad || 'empty'}-rejected`);
}
ok(!M.resolveMonster({ monsterType: 'wild_dog', hp: undefined, maxHp: 10 }).ok, 'monster-hp-undefined-rejected');
ok(!M.resolveMonster({ monsterType: 'wild_dog', hp: NaN, maxHp: 10 }).ok, 'monster-hp-NaN-rejected');
ok(M.resolveMonster({ monsterType: 'dog', hp: 5, maxHp: 10 }).monsterType === 'wild_dog', 'monster-alias-dog');
ok(M.resolveMonster({ monsterType: 'slime', hp: 5, maxHp: 10 }).monsterType === 'ash_slime', 'monster-alias-slime');
ok(M.resolveMonster({ monsterType: 'bandit', hp: 5, maxHp: 10 }).monsterType === 'field_bandit', 'monster-alias-bandit');
ok(M.resolveMonster({ monsterType: 'scout_captain', hp: 5, maxHp: 10 }).monsterType === 'scout_captain', 'monster-scout_captain-canonical');
ok(M.resolveMonster({ monsterType: 'wild_dog', hp: 0, maxHp: 10 }).alive === false, 'monster-hp0-not-alive');
ok(!M.resolveMonster(throwProxy()).ok, 'monster-proxy-throw-fail-closed');

// ---- 3 tactics ----
const retreat = M.decideTactics({ hp: 0, maxHp: 100, dead: false, self: { x: 3, y: 4 }, threat: { x: 0, y: 0 }, hazard: false });
ok(retreat.ok && retreat.action === 'RETREAT', 'tactics-hp0-retreat');
ok(Math.abs(Math.hypot(retreat.move.x, retreat.move.y) - 1) < 1e-9
   && retreat.move.x > 0 && retreat.move.y > 0, 'tactics-hp0-retreat-vector-away-normalized');
const samePos = M.decideTactics({ hp: 0, maxHp: 100, dead: false, self: { x: 1, y: 1 }, threat: { x: 1, y: 1 }, hazard: false });
ok(samePos.action === 'RETREAT' && (samePos.move.x !== 0 || samePos.move.y !== 0), 'tactics-hp0-samepos-nonzero-vector');
const dead = M.decideTactics({ hp: 0, maxHp: 100, dead: true, self: { x: 3, y: 4 }, threat: { x: 0, y: 0 }, hazard: false });
ok(dead.ok && dead.action === 'NONE' && dead.move.x === 0 && dead.move.y === 0, 'tactics-dead-no-move');
const deadHp = M.decideTactics({ hp: 50, maxHp: 100, dead: true, self: { x: 0, y: 0 }, threat: { x: 1, y: 0 }, hazard: true });
ok(deadHp.action === 'NONE' && deadHp.move.x === 0, 'tactics-dead-flag-wins-over-hp');
const hz = { hp: 50, maxHp: 100, dead: false, self: { x: 0, y: 0 }, threat: { x: 1, y: 0 } };
Object.defineProperty(hz, 'hazard', { enumerable: true, get() { throw new Error('hazard-boom'); } });
ok(!M.decideTactics(hz).ok, 'tactics-hazard-getter-throw-fail-closed');
ok(M.decideTactics({ hp: 50, maxHp: 100, dead: false, self: { x: 0, y: 0 }, threat: { x: 1, y: 0 }, hazard: true }).action === 'REPOSITION', 'tactics-hazard-reposition');
ok(M.decideTactics({ hp: 50, maxHp: 100, dead: false, self: { x: 0, y: 0 }, threat: { x: 1, y: 0 }, hazard: false }).action === 'ENGAGE', 'tactics-normal-engage');
ok(!M.decideTactics({ hp: NaN, maxHp: 100, dead: false, self: { x: 0, y: 0 }, threat: { x: 1, y: 0 }, hazard: false }).ok, 'tactics-hp-NaN-rejected');

// ---- 4 balance ----
const defeatLong = M.evaluateBalance({ outcome: 'defeat', ttkSeconds: 9999, spongeTtkSeconds: 60 });
ok(defeatLong.ok && defeatLong.verdict === 'DEFEAT' && defeatLong.sponge === false, 'balance-defeat-never-sponge');
ok(M.evaluateBalance({ outcome: 'defeat', ttkSeconds: 5, spongeTtkSeconds: 60 }).verdict === 'DEFEAT', 'balance-defeat-fast');
ok(M.evaluateBalance({ outcome: 'victory', ttkSeconds: 61, spongeTtkSeconds: 60 }).verdict === 'SPONGE', 'balance-victory-slow-sponge');
ok(M.evaluateBalance({ outcome: 'victory', ttkSeconds: 60, spongeTtkSeconds: 60 }).verdict === 'OK', 'balance-victory-at-threshold-ok');
ok(M.evaluateBalance({ outcome: 'victory', ttkSeconds: 30, spongeTtkSeconds: 60 }).verdict === 'OK', 'balance-victory-fast-ok');
const balGetter = { outcome: 'victory', spongeTtkSeconds: 60 };
Object.defineProperty(balGetter, 'ttkSeconds', { enumerable: true, get() { throw new Error('ttk-boom'); } });
ok(!M.evaluateBalance(balGetter).ok, 'balance-getter-throw-fail-closed');
ok(!M.evaluateBalance({ outcome: 'draw', ttkSeconds: 10, spongeTtkSeconds: 60 }).ok, 'balance-unknown-outcome-rejected');
ok(!M.evaluateBalance({ outcome: 'victory', ttkSeconds: NaN, spongeTtkSeconds: 60 }).ok, 'balance-ttk-NaN-rejected');

// ---- 5 npc ----
const registry = {
  npc_a: { name: 'NPC A', slots: { morning: 'plaza', day: 'shop', night: 'home' } },
};
for (const bad of ['constructor', '__proto__', 'toString', 'npc_nope']) {
  let threw = false, r;
  try { r = M.resolveNpc({ npcId: bad, hour: 10 }, registry); } catch { threw = true; }
  ok(!threw && !r.ok, `npc-id-${bad}-rejected-no-throw`);
}
const hourGetter = { npcId: 'npc_a' };
Object.defineProperty(hourGetter, 'hour', { enumerable: true, get() { throw new Error('hour-boom'); } });
ok(!M.resolveNpc(hourGetter, registry).ok, 'npc-hour-getter-throw-fail-closed');
ok(M.NPC_TIME_SLOTS.length === 3, 'npc-exactly-3-slots');
ok(M.npcSlotForHour(5) === 'morning' && M.npcSlotForHour(11) === 'morning'
   && M.npcSlotForHour(12) === 'day' && M.npcSlotForHour(18) === 'day'
   && M.npcSlotForHour(19) === 'night' && M.npcSlotForHour(23) === 'night'
   && M.npcSlotForHour(0) === 'night' && M.npcSlotForHour(4) === 'night', 'npc-3slot-boundaries');
ok(M.npcSlotForHour(24) === null && M.npcSlotForHour(-1) === null
   && M.npcSlotForHour(10.5) === null && M.npcSlotForHour(NaN) === null, 'npc-hour-invalid');
const npcDay = M.resolveNpc({ npcId: 'npc_a', hour: 13 }, registry);
ok(npcDay.ok && npcDay.name === 'NPC A' && npcDay.slot === 'day' && npcDay.location === 'shop', 'npc-resolve-day');
ok(!M.resolveNpc({ npcId: 'npc_a', hour: 13 }, { npc_a: { name: '', slots: { morning: 'a', day: 'b', night: 'c' } } }).ok, 'npc-empty-name-rejected');
ok(!M.resolveNpc({ npcId: 'npc_a', hour: 13 }, { npc_a: { name: 'A', slots: { morning: 'a', day: 'b' } } }).ok, 'npc-missing-slot-rejected');
ok(!M.resolveNpc(throwProxy(), registry).ok, 'npc-proxy-throw-fail-closed');

console.log(`ai_combat_5pack_v1_fix QA: ${pass} pass, ${failN} fail`);
process.exit(failN ? 1 : 0);
