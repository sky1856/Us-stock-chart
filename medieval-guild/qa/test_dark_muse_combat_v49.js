// QA for dark_muse_combat_v49 (Dark Muse Engine v3.3.0).
import {
  ENGINE_VERSION, BLOCK_META, LIMITS,
  planAdaptiveEnemy, planBossCounter, planPartyCoordination, auditTelegraphs, planCombat,
} from '../src/rpg/dark_muse_combat_v49.js';

let pass = 0; let failCount = 0;
const check = (name, cond) => { if (cond) pass++; else { failCount++; console.log('FAIL', name); } };

check('version', ENGINE_VERSION === '3.3.0');
check('meta-frozen', Object.isFrozen(BLOCK_META) && BLOCK_META.kind === 'pure' && BLOCK_META.deps.length === 0);

const wins = Array.from({ length: 10 }, () => ({ outcome: 'player-win', playerHpLeftPct: 80 }));
const losses = Array.from({ length: 10 }, () => ({ outcome: 'player-loss', playerHpLeftPct: 0 }));

let r = planAdaptiveEnemy({ enemyId: 'goblin', baseAggressionPct: 50, observations: [] });
check('no-obs-no-adapt', r.ok && r.adapted === false && r.aggressionPct === 50 && r.payout === 0);
r = planAdaptiveEnemy({ enemyId: 'goblin', baseAggressionPct: 50, observations: wins });
check('dominating-raises', r.ok && r.adjustmentPct === 5 && r.aggressionPct === 52.5);
r = planAdaptiveEnemy({ enemyId: 'goblin', baseAggressionPct: 50, observations: losses });
check('struggling-lowers', r.ok && r.adjustmentPct === -5 && r.aggressionPct === 47.5);
r = planAdaptiveEnemy({ enemyId: 'goblin', baseAggressionPct: 50, observations: wins, currentAdjustmentPct: 15 });
check('band-capped', r.ok && r.adjustmentPct === LIMITS.adaptBandPct && r.stance === 'aggressive');
r = planAdaptiveEnemy({ enemyId: 'goblin', baseAggressionPct: 50, observations: wins, currentAdjustmentPct: 99 });
check('invalid-current-adj', !r.ok);
check('invalid-outcome', !planAdaptiveEnemy({ enemyId: 'g', baseAggressionPct: 50, observations: [{ outcome: 'draw', playerHpLeftPct: 10 }] }).ok);
check('invalid-base', !planAdaptiveEnemy({ enemyId: 'g', baseAggressionPct: 101, observations: [] }).ok);

r = planBossCounter({ bossId: 'blood_lord', tacticCounts: { dodge: 2, parry: 1 } });
check('boss-insufficient', r.ok && r.counter === null && r.reason === 'insufficient-samples');
r = planBossCounter({ bossId: 'blood_lord', tacticCounts: { dodge: 3, parry: 3, block: 3 } });
check('boss-no-dominant', r.ok && r.counter === null && r.reason === 'no-dominant-tactic');
r = planBossCounter({ bossId: 'blood_lord', tacticCounts: { dodge: 9, parry: 1 } });
check('boss-counter-capped', r.ok && r.counter.tactic === 'dodge' && r.counter.strengthPct <= LIMITS.bossCounterCapPct);
check('boss-invalid-count', !planBossCounter({ bossId: 'b', tacticCounts: { dodge: -1 } }).ok);
check('boss-proto-key', !planBossCounter(JSON.parse('{"bossId":"b","tacticCounts":{"__proto__":5}}')).ok);

const party = {
  members: [
    { id: 'w1', role: 'tank', hpPct: 80 },
    { id: 'm1', role: 'damage', hpPct: 60 },
    { id: 'h1', role: 'healer', hpPct: 90 },
    { id: 'r1', role: 'support', hpPct: 20 },
  ],
  hostiles: [{ id: 'e1', hpPct: 70 }, { id: 'e2', hpPct: 30 }, { id: 'e3', hpPct: 0 }],
};
r = planPartyCoordination(party);
check('party-focus-lowest', r.ok && r.focusTargetId === 'e2');
check('party-emergency-heal', r.ok && r.duties.find((d) => d.memberId === 'h1').duty === 'emergency-heal'
  && r.duties.find((d) => d.memberId === 'h1').targetId === 'r1');
check('party-dup-member', !planPartyCoordination({ members: [{ id: 'a', role: 'tank', hpPct: 50 }, { id: 'a', role: 'damage', hpPct: 50 }], hostiles: [] }).ok);
check('party-bad-role', !planPartyCoordination({ members: [{ id: 'a', role: 'paladin', hpPct: 50 }], hostiles: [] }).ok);
check('party-bad-taunt', !planPartyCoordination({ members: [{ id: 'a', role: 'tank', hpPct: 50 }], hostiles: [{ id: 'e', hpPct: 50, tauntedBy: 'ghost' }] }).ok);
r = planPartyCoordination({ members: [{ id: 'a', role: 'damage', hpPct: 50 }], hostiles: [] });
check('party-no-hostiles', r.ok && r.focusTargetId === null && r.duties[0].duty === 'hold');

const goodTele = [{ id: 't1', durationMs: 1200, contrastRatio: 4.5, hasIcon: true, simultaneous: true }];
r = auditTelegraphs({ telegraphs: goodTele });
check('tele-readable', r.ok && r.readable === true && r.findings.length === 0);
r = auditTelegraphs({ telegraphs: [{ id: 't1', durationMs: 300, contrastRatio: 4.5, hasIcon: true }] });
check('tele-too-short', r.ok && !r.readable && r.findings.some((f) => f.code === 'telegraph-too-short'));
r = auditTelegraphs({ telegraphs: [{ id: 't1', durationMs: 1200, contrastRatio: 1.5, hasIcon: true }] });
check('tele-low-contrast', r.ok && r.findings.some((f) => f.code === 'contrast-too-low'));
r = auditTelegraphs({ telegraphs: [{ id: 't1', durationMs: 1200, contrastRatio: 4.5 }] });
check('tele-color-only', r.ok && r.findings.some((f) => f.code === 'color-only-cue'));
r = auditTelegraphs({ telegraphs: Array.from({ length: 4 }, (_, i) => ({ id: `t${i}`, durationMs: 1200, contrastRatio: 4.5, hasIcon: true, simultaneous: true })) });
check('tele-too-many', r.ok && r.findings.some((f) => f.code === 'too-many-simultaneous'));
check('tele-dup-id', !auditTelegraphs({ telegraphs: [...goodTele, ...goodTele] }).ok);

const combatInput = {
  enemy: { enemyId: 'goblin', baseAggressionPct: 50, observations: wins },
  boss: { bossId: 'blood_lord', tacticCounts: { dodge: 9, parry: 1 } },
  party,
  telegraphs: { telegraphs: goodTele },
};
r = planCombat(combatInput);
check('combat-ready', r.ok && r.status === 'ready' && r.payout === 0);
r = planCombat({ ...combatInput, telegraphs: { telegraphs: [{ id: 't1', durationMs: 200, contrastRatio: 4.5, hasIcon: true }] } });
check('combat-hold-unreadable', r.ok && r.status === 'hold' && r.reason === 'unreadable-telegraph');
check('combat-invalid', !planCombat(null).ok);

// Input safety: throwing getter never executes, sparse array rejected.
let getterRan = false;
const evil = { enemyId: 'g', baseAggressionPct: 50 };
Object.defineProperty(evil, 'observations', { enumerable: true, get() { getterRan = true; return []; } });
check('getter-not-run', !planAdaptiveEnemy(evil).ok && getterRan === false);
const sparse = { enemyId: 'g', baseAggressionPct: 50, observations: new Array(3) };
check('sparse-rejected', !planAdaptiveEnemy(sparse).ok);
check('huge-number', !planAdaptiveEnemy({ enemyId: 'g', baseAggressionPct: Number.MAX_VALUE, observations: [] }).ok);

console.log(`QA ${pass}/${pass + failCount}`);
if (failCount > 0) process.exit(1);
