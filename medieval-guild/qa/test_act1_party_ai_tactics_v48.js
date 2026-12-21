// EEE5 QA: 동료 전술 프리셋 순수 로직 반례 검증. 로컬 node 실행 전용.
import {
  TACTIC_PRESETS, validatePreset, validateCatalog, getPreset, listPresets,
  planTacticsAssignment, planCompanionAction, planTargetSelection, planStanceSwitch,
} from '../src/rpg/act1_party_ai_tactics_v48.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.error(`FAIL: ${name}`); }
}
const clone = (v) => JSON.parse(JSON.stringify(v));
const baseAction = {
  companionId: 'korban', stance: 'offense', selfHpPct: 90, playerHpPct: 90,
  lowestAllyHpPct: 90, enemyCount: 3, bossPresent: false, elitePresent: false,
  distanceToTargetM: 2, skillReady: false,
};

// 카탈로그 기본
check('catalog ok', validateCatalog().ok === true);
check('catalog 9 presets', TACTIC_PRESETS.length === 9);
check('list all', listPresets().length === 9);
check('list companion', listPresets({ companionId: 'ria' }).length === 3);
check('list stance', listPresets({ stance: 'support' }).length === 3);
check('list unknown companion empty', listPresets({ companionId: 'constructor' }).length === 0);
check('getPreset', getPreset('asel', 'support')?.supportAction === 'heal_ally');
check('getPreset unknown null', getPreset('korban', 'berserk') === null);
check('getPreset prototype null', getPreset('__proto__', 'offense') === null);

// 프리셋 변조 반례
{
  const p = clone(TACTIC_PRESETS[0]); p.aggressionPct = 50;
  check('offense low aggression rejected', validatePreset(p).ok === false);
}
{
  const p = clone(TACTIC_PRESETS[0]); p.preferredRangeM = 10;
  check('warrior long range rejected', validatePreset(p).ok === false);
}
{
  const p = clone(TACTIC_PRESETS[3]); p.preferredRangeM = 2;
  check('ranger short range rejected', validatePreset(p).ok === false);
}
{
  const p = clone(TACTIC_PRESETS[1]); p.protectMode = 'none';
  check('defense no-protect rejected', validatePreset(p).ok === false);
}
{
  const p = clone(TACTIC_PRESETS[8]); p.supportBelowPct = 30;
  check('support low threshold rejected', validatePreset(p).ok === false);
}
{
  const p = clone(TACTIC_PRESETS[0]); p.id = 'korban_defense';
  check('id-stance mismatch rejected', validatePreset(p).ok === false);
}
{
  const p = clone(TACTIC_PRESETS[0]); p.nameKo = 'Korban 1';
  check('english/digit name rejected', validatePreset(p).ok === false);
}
{
  const p = clone(TACTIC_PRESETS[0]); p.aggressionPct = 1e250;
  check('huge aggression rejected', validatePreset(p).ok === false);
}
{
  const p = clone(TACTIC_PRESETS[0]); p.leashRangeM = Number.MAX_VALUE;
  check('max leash rejected', validatePreset(p).ok === false);
}
{
  const list = clone(TACTIC_PRESETS); list[1] = clone(list[0]);
  check('duplicate catalog rejected', validateCatalog(list).ok === false);
}
{
  const list = clone(TACTIC_PRESETS); delete list[4];
  check('sparse catalog rejected', validateCatalog(list).ok === false);
}
{
  let calls = 0;
  const p = clone(TACTIC_PRESETS[0]);
  Object.defineProperty(p, 'aggressionPct', { enumerable: true, get() { calls += 1; throw new Error('getter'); } });
  check('throwing getter rejected without call', validatePreset(p).ok === false && calls === 0);
}
{
  let calls = 0;
  const p = clone(TACTIC_PRESETS[0]);
  Object.defineProperty(p, 'hidden', { enumerable: false, get() { calls += 1; throw new Error('getter'); } });
  check('non-enumerable accessor rejected without call', validatePreset(p).ok === false && calls === 0);
}

// 배정
{
  const r = planTacticsAssignment({ assignments: [
    { companionId: 'korban', stance: 'defense' },
    { companionId: 'ria', stance: 'offense' },
    { companionId: 'asel', stance: 'support' },
  ] });
  check('balanced assignment ok', r.ok && r.warnings.length === 0 && r.presets.length === 3);
}
{
  const r = planTacticsAssignment({ assignments: [
    { companionId: 'korban', stance: 'offense' },
    { companionId: 'ria', stance: 'offense' },
    { companionId: 'asel', stance: 'offense' },
  ] });
  check('all offense warnings', r.ok && r.warnings.includes('no-support') && r.warnings.includes('no-defense'));
}
check('duplicate companion rejected', planTacticsAssignment({ assignments: [
  { companionId: 'ria', stance: 'offense' }, { companionId: 'ria', stance: 'support' },
] }).ok === false);
check('unknown stance rejected', planTacticsAssignment({ assignments: [
  { companionId: 'ria', stance: 'berserk' },
] }).ok === false);
check('empty assignment rejected', planTacticsAssignment({ assignments: [] }).ok === false);
{
  let calls = 0;
  const assignments = [{ companionId: 'ria', stance: 'offense' }];
  Object.defineProperty(assignments, '0', { enumerable: true, get() { calls += 1; throw new Error('getter'); } });
  check('assignment getter not called', planTacticsAssignment({ assignments }).ok === false && calls === 0);
}

// 행동 계획
check('offense attack in range', planCompanionAction(baseAction).action === 'attack');
check('no enemy follows', planCompanionAction({ ...baseAction, enemyCount: 0 }).action === 'follow_player');
check('down state', planCompanionAction({ ...baseAction, selfHpPct: 0 }).action === 'down');
check('retreat at threshold', planCompanionAction({ ...baseAction, selfHpPct: 15 }).action === 'retreat');
check('retreat boundary above', planCompanionAction({ ...baseAction, selfHpPct: 16 }).action === 'attack');
check('offense skill on cooldown', planCompanionAction({ ...baseAction, skillReady: true }).action === 'use_skill');
check('leash exceeded returns', planCompanionAction({ ...baseAction, distanceToTargetM: 20 }).action === 'return_to_party');
check('too far moves', planCompanionAction({ ...baseAction, distanceToTargetM: 6 }).action === 'move_to_range');
check('support heals ally first', planCompanionAction({
  ...baseAction, companionId: 'asel', stance: 'support', distanceToTargetM: 10,
  lowestAllyHpPct: 70, skillReady: true,
}).action === 'heal_ally');
check('support above threshold attacks', planCompanionAction({
  ...baseAction, companionId: 'asel', stance: 'support', distanceToTargetM: 10, lowestAllyHpPct: 71,
}).action === 'attack');
check('defense shields player', planCompanionAction({
  ...baseAction, stance: 'defense', playerHpPct: 50,
}).action === 'shield_ally');
check('defense skill self low', planCompanionAction({
  ...baseAction, stance: 'defense', selfHpPct: 55, skillReady: true,
}).action === 'use_skill');
check('ranger kites when too close', planCompanionAction({
  ...baseAction, companionId: 'ria', distanceToTargetM: 3,
}).action === 'kite_back');
check('elite skill trigger', planCompanionAction({
  ...baseAction, companionId: 'ria', distanceToTargetM: 11, skillReady: true, elitePresent: true,
}).action === 'use_skill');
check('elite skill not triggered on normal', planCompanionAction({
  ...baseAction, companionId: 'ria', distanceToTargetM: 11, skillReady: true,
}).action === 'attack');
check('huge hp rejected', planCompanionAction({ ...baseAction, selfHpPct: 1e250 }).ok === false);
check('fraction hp rejected', planCompanionAction({ ...baseAction, selfHpPct: 50.5 }).ok === false);
check('extra receipt key rejected', planCompanionAction({ ...baseAction, receiptId: 'x' }).ok === false);
{
  let calls = 0;
  const input = { ...baseAction };
  Object.defineProperty(input, 'selfHpPct', { enumerable: true, get() { calls += 1; throw new Error('getter'); } });
  check('action getter not called', planCompanionAction(input).ok === false && calls === 0);
}

// 표적 선택
const cand = (id, hpPct, distanceM, threat, extra = {}) => ({
  id, hpPct, distanceM, threat, isBoss: false, isElite: false, casting: false, ...extra,
});
{
  const r = planTargetSelection({ companionId: 'korban', stance: 'offense', candidates: [
    cand('enemy_a', 80, 2, 10), cand('enemy_b', 20, 5, 10), cand('enemy_c', 0, 1, 99),
  ] });
  check('lowest hp target, dead excluded', r.ok && r.targetId === 'enemy_b' && !r.rankedIds.includes('enemy_c'));
}
{
  const r = planTargetSelection({ companionId: 'ria', stance: 'offense', candidates: [
    cand('enemy_a', 10, 5, 10), cand('enemy_b', 90, 12, 10, { casting: true }),
  ] });
  check('casting first target', r.ok && r.targetId === 'enemy_b');
}
{
  const r = planTargetSelection({ companionId: 'korban', stance: 'defense', candidates: [
    cand('enemy_a', 50, 2, 30), cand('enemy_b', 50, 9, 90),
  ] });
  check('highest threat target', r.ok && r.targetId === 'enemy_b');
}
{
  const r = planTargetSelection({ companionId: 'ria', stance: 'support', candidates: [
    cand('enemy_a', 50, 5, 99, { isElite: true }), cand('blood_lord', 50, 15, 10, { isBoss: true }),
  ] });
  check('boss first target', r.ok && r.targetId === 'blood_lord');
}
{
  const r = planTargetSelection({ companionId: 'korban', stance: 'offense', candidates: [
    cand('enemy_b', 50, 5, 10), cand('enemy_a', 50, 5, 10),
  ] });
  check('tie broken by id', r.ok && r.targetId === 'enemy_a');
}
check('all dead no target', planTargetSelection({
  companionId: 'korban', stance: 'offense', candidates: [cand('enemy_a', 0, 2, 10)],
}).targetId === null);
check('duplicate candidate rejected', planTargetSelection({
  companionId: 'korban', stance: 'offense',
  candidates: [cand('enemy_a', 50, 2, 10), cand('enemy_a', 40, 3, 10)],
}).ok === false);
check('huge threat rejected', planTargetSelection({
  companionId: 'korban', stance: 'offense', candidates: [cand('enemy_a', 50, 2, Number.MAX_VALUE)],
}).ok === false);
{
  const candidates = [cand('enemy_a', 50, 2, 10), cand('enemy_b', 40, 3, 10)];
  delete candidates[1];
  check('sparse candidates rejected', planTargetSelection({
    companionId: 'korban', stance: 'offense', candidates,
  }).ok === false);
}

// 태세 전환
check('switch out of combat free', planStanceSwitch({
  companionId: 'ria', currentStance: 'offense', requestedStance: 'support',
  nowSec: 100, lastSwitchSec: 100, inCombat: false,
}).changed === true);
check('switch cooldown blocked', (() => {
  const r = planStanceSwitch({
    companionId: 'ria', currentStance: 'offense', requestedStance: 'support',
    nowSec: 104, lastSwitchSec: 100, inCombat: true,
  });
  return r.ok === false && r.retryAfterSec === 1;
})());
check('switch cooldown boundary ok', planStanceSwitch({
  companionId: 'ria', currentStance: 'offense', requestedStance: 'support',
  nowSec: 105, lastSwitchSec: 100, inCombat: true,
}).changed === true);
check('same stance unchanged', planStanceSwitch({
  companionId: 'ria', currentStance: 'offense', requestedStance: 'offense',
  nowSec: 100, lastSwitchSec: 100, inCombat: true,
}).changed === false);
check('future last switch rejected', planStanceSwitch({
  companionId: 'ria', currentStance: 'offense', requestedStance: 'support',
  nowSec: 100, lastSwitchSec: 101, inCombat: false,
}).ok === false);

console.log(`EEE5 QA: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
