// shrines_curses.js 단위 테스트 (MUSE, 블록 O) — node 실행 전용.
// 실행: node medieval-guild/qa/rpg_shrines_curses_test.js
import assert from 'node:assert/strict';
import def, {
  SHRINES, STATUSES, GEM_TIERS,
  RESIST_CAP, RESIST_FLOOR, IMMUNE_THRESHOLD,
  getShrine, isShrineId, getStatus, isStatusId, validateShrineCurseData,
  decayResistance, effectiveResistance, damageAfterResistance,
  createShrineCurseState, validateShrineCurseState,
  isShrineActive, activateShrine, applyStatus, removeStatus, pruneExpired,
  rollGemShrine, tickEffects, aggregateModifiers, logicalTickKey,
} from '../src/rpg/shrines_curses.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const seq = (...vals) => { let i = 0; const f = () => vals[Math.min(i++, vals.length - 1)]; f.calls = () => i; return f; };
const seqNext = (...vals) => {
  let i = 0;
  return { next: () => vals[Math.min(i++, vals.length - 1)], calls: () => i };
};
const fresh = () => createShrineCurseState().state;
const at = (turn, nowMs) => ({ turn, nowMs });

// --- 데이터 무결성: 성소 10종 sc_ id, 상태이상/저주 6종 이상 ---
check('data valid', validateShrineCurseData().length === 0);
check('10 shrines', SHRINES.length === 10);
check('all sc_ prefix', SHRINES.every((s) => s.id.startsWith('sc_')));
check('shrine ids unique', new Set(SHRINES.map((s) => s.id)).size === 10);
check('gem shrine exists', isShrineId('sc_gem') && getShrine('sc_gem').gemPerTick === true);
check('unknown shrine', !isShrineId('sc_nope') && getShrine('vigor') === null && !isShrineId(null));
check('statuses >= 6', STATUSES.length >= 6);
for (const id of ['poison', 'freeze', 'burn', 'shock', 'amplify', 'weaken']) {
  check(`status ${id}`, isStatusId(id) && getStatus(id).durationTurns > 0 && getStatus(id).durationMs > 0);
}
check('every shrine both durations', SHRINES.every((s) => s.durationTurns > 0 && s.durationMs > 0));
check('default export mirrors', def.SHRINES === SHRINES && typeof def.tickEffects === 'function');
check('definitions frozen', Object.isFrozen(SHRINES) && Object.isFrozen(SHRINES[0])
  && Object.isFrozen(STATUSES) && Object.isFrozen(GEM_TIERS));

// --- 만료 경계: durationTurns와 durationMs 둘 다, 경계값은 만료 ---
{
  // sc_vigor: 10턴 / 120000ms. turn 5, 1000ms에 활성화 → 만료 turn 15 / 121000ms
  const s = activateShrine(fresh(), 'sc_vigor', at(5, 1000)).state;
  check('active at activation', isShrineActive(s, 'sc_vigor', at(5, 1000)).active);
  check('active just before turn expiry', isShrineActive(s, 'sc_vigor', at(14, 1000)).active);
  check('expired at turn boundary', !isShrineActive(s, 'sc_vigor', at(15, 1000)).active);
  check('active just before ms expiry', isShrineActive(s, 'sc_vigor', at(5, 120999)).active);
  check('expired at ms boundary', !isShrineActive(s, 'sc_vigor', at(5, 121000)).active);
  check('expired after both', !isShrineActive(s, 'sc_vigor', at(99, 999999)).active);
  check('not active before activation', !isShrineActive(s, 'sc_vigor', at(4, 1000)).active);
  const pruned = pruneExpired(s, at(15, 1000));
  check('prune at turn boundary', pruned.expiredShrines.join() === 'sc_vigor'
    && pruned.state.shrines.length === 0);
  check('prune before boundary keeps', pruneExpired(s, at(14, 120999)).state.shrines.length === 1);
  check('input state unchanged by prune', s.shrines.length === 1);
}

// --- 같은 성소 재활성화: 중첩 아님, 갱신 ---
{
  let s = activateShrine(fresh(), 'sc_vigor', at(0, 0)).state;
  const again = activateShrine(s, 'sc_vigor', at(5, 50000));
  check('refresh flag', again.ok && again.refreshed === true && again.stacked === false);
  s = again.state;
  check('still one entry, stacks 1', s.shrines.length === 1 && s.shrines[0].stacks === 1);
  check('expiry moved by refresh', s.shrines[0].expiresTurn === 15
    && s.shrines[0].expiresAtMs === 170000);
  const mods = aggregateModifiers(s, at(6, 60000)).modifiers;
  check('modifier not doubled', mods.atkPct === 0.2);
  // 만료 후 재활성화는 갱신이 아니라 신규
  const reborn = activateShrine(s, 'sc_vigor', at(20, 200000));
  check('reactivate after expiry not refresh', reborn.ok && reborn.refreshed === false
    && reborn.state.shrines.length === 1);
  // 다른 성소는 공존
  const both = activateShrine(s, 'sc_stone', at(6, 60000)).state;
  check('different shrines coexist', both.shrines.length === 2);
  const bothMods = aggregateModifiers(both, at(6, 60000)).modifiers;
  check('coexisting modifiers sum', bothMods.atkPct === 0.2 && bothMods.defPct === 0.25);
  check('unknown shrine rejected', activateShrine(fresh(), 'sc_nope', at(0, 0)).reason === 'unknown_shrine');
  check('bad clock rejected', activateShrine(fresh(), 'sc_vigor', at(-1, 0)).reason === 'invalid_clock'
    && activateShrine(fresh(), 'sc_vigor', at(0, NaN)).reason === 'invalid_clock'
    && activateShrine(fresh(), 'sc_vigor', null).reason === 'invalid_clock');
}

// --- 보석 RNG: 결정론, 함수형/{next()}, NaN 등 비정상 무지급 ---
{
  check('gem flawless boundary', rollGemShrine(seq(0)).gem === 'flawless_gem'
    && rollGemShrine(seq(0.0199)).gem === 'flawless_gem');
  check('gem perfect boundary', rollGemShrine(seq(0.02)).gem === 'perfect_gem'
    && rollGemShrine(seq(0.0999)).gem === 'perfect_gem');
  check('gem plain boundary', rollGemShrine(seq(0.1)).gem === 'gem'
    && rollGemShrine(seq(0.2999)).gem === 'gem');
  check('gem none at/after 0.3', rollGemShrine(seq(0.3)).gem === null
    && rollGemShrine(seq(0.3)).payout === 0 && rollGemShrine(seq(0.99)).payout === 0);
  check('gem {next} rng', rollGemShrine(seqNext(0.05)).gem === 'perfect_gem');
  check('gem deterministic', rollGemShrine(seq(0.05)).gem === rollGemShrine(seq(0.05)).gem
    && rollGemShrine(seqNext(0.15)).gem === rollGemShrine(seq(0.15)).gem);
  const badRngs = [null, undefined, 42, {}, { next: 1 }, () => NaN, () => Infinity,
    () => -0.1, () => 1, () => 1.5, () => '0.1', { next: () => NaN },
    () => { throw new Error('boom'); }];
  badRngs.forEach((r, i) => {
    const rolled = rollGemShrine(r);
    check(`invalid gem rng #${i} no payout`, rolled.ok === false
      && rolled.reason === 'invalid_rng' && rolled.gem === null && rolled.payout === 0);
  });
}

// --- 상태이상/저주: 중첩, 상한, 갱신, 틱 피해 ---
{
  let s = fresh();
  let r = applyStatus(s, 'poison', at(0, 0));
  check('poison applied 1 stack', r.ok && r.applied && r.stacks === 1);
  s = r.state;
  r = applyStatus(s, 'poison', at(1, 1000));
  check('poison stacks to 2 + refresh', r.stacks === 2 && r.refreshed === true
    && r.state.statuses[0].expiresTurn === 6);
  s = r.state;
  for (let i = 0; i < 5; i += 1) s = applyStatus(s, 'poison', at(2, 2000)).state;
  check('poison stack capped at max', s.statuses[0].stacks === getStatus('poison').maxStacks);
  const capped = applyStatus(s, 'poison', at(3, 3000));
  check('poison over-cap refresh only', capped.stacks === 5 && capped.stackCapped === true
    && capped.state.statuses.length === 1);

  // freeze는 중첩 없이 갱신만, frozen 플래그 + 속도 감소
  let f = applyStatus(fresh(), 'freeze', at(0, 0)).state;
  const f2 = applyStatus(f, 'freeze', at(1, 1000));
  check('freeze refresh not stack', f2.stacks === 1 && f2.refreshed === true);
  f = f2.state;
  const fMods = aggregateModifiers(f, at(1, 1000));
  check('freeze modifiers', fMods.frozen === true && fMods.modifiers.speedPct === -0.5);
  check('freeze expired at boundary', aggregateModifiers(f, at(3, 1000)).frozen === false);

  // amplify/weaken 저주 수정치는 스택 비례
  let c = fresh();
  c = applyStatus(c, 'amplify', at(0, 0)).state;
  c = applyStatus(c, 'amplify', at(0, 0)).state;
  c = applyStatus(c, 'weaken', at(0, 0)).state;
  c = applyStatus(c, 'weaken', at(0, 0)).state;
  c = applyStatus(c, 'weaken', at(0, 0)).state;
  const cMods = aggregateModifiers(c, at(0, 0)).modifiers;
  check('amplify stacks incoming damage', cMods.incomingDamagePct === 0.5);
  check('weaken stacks atk down', cMods.atkPct === -0.6);

  // burn/shock 틱 피해 합산 (스택 비례)
  let b = fresh();
  b = applyStatus(b, 'burn', at(0, 0)).state;
  b = applyStatus(b, 'burn', at(0, 0)).state; // 2스택 × 6 = 12
  b = applyStatus(b, 'shock', at(0, 0)).state; // 1스택 × 3 = 3
  const tick = tickEffects(b, { tickId: 't1', turn: 0, nowMs: 0 });
  check('burn+shock tick damage', tick.ok && tick.totalDamage === 15
    && tick.events.length === 2);
  // 만료 경계 틱에서는 피해 없음 (burn 4턴: turn 4가 경계)
  const expiredTick = tickEffects(b, { tickId: 't2', turn: 4, nowMs: 0 });
  check('expired status no tick damage', expiredTick.totalDamage === 0
    && expiredTick.expiredStatuses.includes('burn'));
  // ms 경계도 마찬가지 (shock 15000ms)
  const msTick = tickEffects(b, { tickId: 't3', turn: 1, nowMs: 15000 });
  check('ms-boundary status expired', msTick.expiredStatuses.includes('shock')
    && msTick.totalDamage === 12); // burn만 남음

  check('remove status', removeStatus(b, 'burn').removed === true
    && removeStatus(b, 'poison').removed === false
    && removeStatus(b, 'nope').ok === false);
  check('unknown status rejected', applyStatus(fresh(), 'curse_x', at(0, 0)).reason === 'unknown_status');
}

// --- 저항 감소: 캡/하한, 면역 1/5, difficulty cap과의 순서 고정 ---
{
  check('caps constants', RESIST_CAP === 95 && RESIST_FLOOR === -100 && IMMUNE_THRESHOLD === 100);
  // 기본: 캡 전 합산 후 캡
  const capped = decayResistance({ base: 80, difficultyBonus: 40 });
  check('raw before cap', capped.raw === 120 && capped.immuneBeforeReduction === true);
  check('effective capped at 95', capped.effective === 95 && capped.immune === true);
  check('shrine bonus summed pre-cap',
    decayResistance({ base: 50, shrineBonus: 30 }).effective === 80);
  check('floor -100', decayResistance({ base: -50, reduction: 100 }).effective === -100
    && decayResistance({ base: -50, reduction: 100 }).uncapped === -150);
  check('non-immune full reduction',
    decayResistance({ base: 80, reduction: 50 }).effective === 30);
  // 면역(>=100)에게는 감소 1/5만
  const immune = decayResistance({ base: 100, reduction: 50 });
  check('immune reduction one fifth', immune.effectiveReduction === 10
    && immune.uncapped === 90 && immune.immune === false && immune.effective === 90);
  const stillImmune = decayResistance({ base: 120, reduction: 50 });
  check('still immune after fifth', stillImmune.uncapped === 110 && stillImmune.immune === true);
  check('immune boundary exactly 100', decayResistance({ base: 100 }).immune === true
    && decayResistance({ base: 99.99 }).immune === false);
  // 순서 반례 고정: base 80 + difficulty 40 - reduction 50.
  // 계약 순서(합산→면역판정→1/5→캡) = raw120, 감소10, uncapped110, effective95, 면역.
  // 캡 먼저(95-50=45)나 감소 먼저(80-50+40=70)는 쓰지 않는다.
  const ordered = decayResistance({ base: 80, difficultyBonus: 40, reduction: 50 });
  check('order vs difficulty cap fixed', ordered.raw === 120
    && ordered.effectiveReduction === 10 && ordered.uncapped === 110
    && ordered.effective === 95 && ordered.immune === true
    && ordered.effective !== 45 && ordered.effective !== 70);
  // 면역을 깨는 경우: raw 120, reduction 150 → 1/5=30 → uncapped 90
  const broken = decayResistance({ base: 80, difficultyBonus: 40, reduction: 150 });
  check('immunity broken by large reduction', broken.uncapped === 90
    && broken.immune === false && broken.effective === 90);
  check('effectiveResistance alias', effectiveResistance === decayResistance);
  // 오염 입력 거부
  for (const bad of [null, 42, {}, { base: NaN }, { base: 10, reduction: -5 },
    { base: 10, difficultyBonus: Infinity }, { base: '10' }]) {
    check(`invalid resistance ${JSON.stringify(bad)}`, decayResistance(bad).ok === false);
  }
  // 피해 계산
  check('immune damage zero', damageAfterResistance(100, { base: 120 }).damage === 0);
  check('resist damage', damageAfterResistance(100, { base: 50 }).damage === 50);
  check('negative resist amplifies', damageAfterResistance(100, { base: -50 }).damage === 150);
  check('floor caps amplification', damageAfterResistance(100, { base: -500 }).damage === 200);
  check('cap limits reduction', damageAfterResistance(100, { base: 99 }).damage === 5);
  check('invalid damage rejected', damageAfterResistance(NaN, { base: 0 }).ok === false
    && damageAfterResistance(-1, { base: 0 }).ok === false);
}

// --- 저항 스냅샷: 면역이면 상태이상 차단, 아니면 틱 피해 감소 ---
{
  const blocked = applyStatus(fresh(), 'poison', at(0, 0), { base: 100 });
  check('immune blocks poison', blocked.ok && blocked.applied === false
    && blocked.blocked === true && blocked.state.statuses.length === 0);
  // 면역 깨짐: raw 120 - 150/5 = 90 → 적용되고 틱 피해 90% 감소
  let s = applyStatus(fresh(), 'poison', at(0, 0),
    { base: 80, difficultyBonus: 40, reduction: 150 }).state;
  check('broken immunity allows poison', s.statuses.length === 1
    && s.statuses[0].resistUncapped === 90);
  const tick = tickEffects(s, { tickId: 'r1', turn: 0, nowMs: 0 });
  check('poison tick reduced by resist', tick.totalDamage === 0.4); // 4 × 0.1
  check('invalid resistance on apply rejected',
    applyStatus(fresh(), 'poison', at(0, 0), { base: NaN }).ok === false);
}

// --- 틱 멱등: 같은 tickId 재실행 시 독/보석 이중 지급 없음 ---
{
  let s = fresh();
  s = activateShrine(s, 'sc_gem', at(0, 0)).state;
  s = applyStatus(s, 'poison', at(0, 0)).state;
  s = applyStatus(s, 'poison', at(0, 0)).state; // 2스택 × 4 = 8
  const rng = seq(0.05);
  const first = tickEffects(s, { tickId: 'tick-1', turn: 0, nowMs: 0, rng });
  check('first tick pays gem + poison', first.ok && first.duplicate === false
    && first.gem === 'perfect_gem' && first.gemPayout === 1 && first.totalDamage === 8);
  check('rng consumed once', rng.calls() === 1);
  const replayRng = seq(0.05);
  const replay = tickEffects(first.state, { tickId: 'tick-1', turn: 0, nowMs: 0, rng: replayRng });
  check('same tickId duplicate', replay.ok && replay.duplicate === true);
  check('duplicate no double poison/gem', replay.totalDamage === 0
    && replay.gemPayout === 0 && replay.gem === null && replay.events.length === 0);
  check('duplicate consumes no rng', replayRng.calls() === 0);
  check('duplicate state unchanged',
    JSON.stringify(replay.state) === JSON.stringify(first.state));
  // 다른 tickId는 정상 처리
  const second = tickEffects(first.state, { tickId: 'tick-2', turn: 1, nowMs: 1000, rng: seq(0.05) });
  check('new tickId processes again', second.duplicate === false
    && second.gemPayout === 1 && second.totalDamage === 8);
  // 숫자 tickId도 멱등, 문자열 "1"과는 별개 (논리 틱은 전진시켜 분리)
  const numTick = tickEffects(second.state, { tickId: 1, turn: 2, nowMs: 2000, rng: seq(0.9) });
  const numReplay = tickEffects(numTick.state, { tickId: 1, turn: 2, nowMs: 2000, rng: seq(0.05) });
  check('numeric tickId idempotent', numTick.duplicate === false
    && numReplay.duplicate === true && numReplay.gemPayout === 0);
  const strTick = tickEffects(numTick.state, { tickId: '1', turn: 3, nowMs: 3000, rng: seq(0.9) });
  check('string "1" distinct from numeric 1', strTick.ok && strTick.duplicate === false);
  check('invalid tickId rejected', tickEffects(s, { turn: 0, nowMs: 0 }).reason === 'invalid_tick_id'
    && tickEffects(s, { tickId: '', turn: 0, nowMs: 0 }).reason === 'invalid_tick_id'
    && tickEffects(s, { tickId: NaN, turn: 0, nowMs: 0 }).reason === 'invalid_tick_id');
}

// --- 논리 틱 멱등 (DOT 7843697049): tickId만 바꿔 같은 turn/nowMs 재호출 ---
{
  let s = fresh();
  s = activateShrine(s, 'sc_gem', at(0, 0)).state;
  s = applyStatus(s, 'poison', at(0, 0)).state; // 1스택 × 4
  const first = tickEffects(s, { tickId: 'dot-a', turn: 1, nowMs: 1000, rng: seq(0.05) });
  check('DOT first tick poison 4 + gem 1', first.ok && first.duplicate === false
    && first.totalDamage === 4 && first.gemPayout === 1);
  check('logical ledger linked 1:1', first.state.processedTickIds.length === 1
    && first.state.processedLogicalTicks.length === 1
    && first.state.processedLogicalTicks[0].tickId === 'dot-a'
    && first.state.processedLogicalTicks[0].turn === 1
    && first.state.processedLogicalTicks[0].nowMs === 1000
    && logicalTickKey(1, 1000) === '1|1000');
  // tickId만 다르게 같은 turn:1, nowMs:1000 재호출 → 이중 지급 없음
  const replayRng = seq(0.05);
  const replay = tickEffects(first.state,
    { tickId: 'dot-b', turn: 1, nowMs: 1000, rng: replayRng });
  check('same logical tick different tickId duplicate', replay.ok
    && replay.duplicate === true && replay.duplicateReason === 'logical_tick');
  check('logical duplicate no poison/gem/rng', replay.totalDamage === 0
    && replay.gemPayout === 0 && replay.events.length === 0 && replayRng.calls() === 0);
  check('logical duplicate state unchanged',
    JSON.stringify(replay.state) === JSON.stringify(first.state));
  // JSON 저장·재로드 후에도 같은 논리 틱/tickId 중복 차단
  const reloaded = JSON.parse(JSON.stringify(first.state));
  check('reloaded state valid', validateShrineCurseState(reloaded).ok);
  const reloadRng = seq(0.05);
  const reloadReplay = tickEffects(reloaded,
    { tickId: 'dot-c', turn: 1, nowMs: 1000, rng: reloadRng });
  check('JSON reload logical duplicate blocked', reloadReplay.duplicate === true
    && reloadReplay.totalDamage === 0 && reloadReplay.gemPayout === 0
    && reloadRng.calls() === 0);
  check('JSON reload same tickId blocked',
    tickEffects(reloaded, { tickId: 'dot-a', turn: 9, nowMs: 9000, rng: seq(0.05) }).duplicate === true);
  // 한쪽 시계만 전진하면 새 논리 틱 (실시간 전진 / 턴 전진 각각)
  const msAdvance = tickEffects(reloaded,
    { tickId: 'dot-d', turn: 1, nowMs: 2000, rng: seq(0.05) });
  check('nowMs advance is new logical tick', msAdvance.duplicate === false
    && msAdvance.totalDamage === 4 && msAdvance.gemPayout === 1);
  const turnAdvance = tickEffects(msAdvance.state,
    { tickId: 'dot-e', turn: 2, nowMs: 2000, rng: seq(0.05) });
  check('turn advance is new logical tick', turnAdvance.duplicate === false
    && turnAdvance.totalDamage === 4 && turnAdvance.gemPayout === 1);
  // 시계 후퇴(지난 논리 틱 구간 재실행)는 tickId가 새로워도 차단
  const staleRng = seq(0.05);
  const stale = tickEffects(turnAdvance.state,
    { tickId: 'dot-f', turn: 1, nowMs: 3000, rng: staleRng });
  check('turn regression blocked', stale.duplicate === true
    && stale.duplicateReason === 'stale_logical_tick'
    && stale.totalDamage === 0 && stale.gemPayout === 0 && staleRng.calls() === 0);
  const staleMs = tickEffects(turnAdvance.state,
    { tickId: 'dot-g', turn: 3, nowMs: 1500, rng: seq(0.05) });
  check('nowMs regression blocked', staleMs.duplicate === true
    && staleMs.totalDamage === 0 && staleMs.gemPayout === 0);
  // 비정상 RNG 거부는 논리 틱을 기록하지 않아 같은 쌍 재시도 가능,
  // 성공 후에는 tickId를 바꿔도 차단
  const badRngTick = tickEffects(turnAdvance.state,
    { tickId: 'dot-h', turn: 3, nowMs: 3000, rng: () => NaN });
  check('invalid rng leaves logical tick unrecorded', badRngTick.ok === false
    && badRngTick.state.processedLogicalTicks.length
      === turnAdvance.state.processedLogicalTicks.length);
  const retried = tickEffects(badRngTick.state,
    { tickId: 'dot-i', turn: 3, nowMs: 3000, rng: seq(0.05) });
  check('same logical tick retry after invalid rng succeeds once',
    retried.ok && retried.duplicate === false && retried.gemPayout === 1);
  check('retried logical tick then blocked for new tickId',
    tickEffects(retried.state, { tickId: 'dot-j', turn: 3, nowMs: 3000, rng: seq(0.05) })
      .duplicate === true);
  // 원장 연결 위조: 한쪽 삭제/길이 불일치/tickId 불일치/후퇴 사슬 거부
  const noLogical = JSON.parse(JSON.stringify(first.state));
  delete noLogical.processedLogicalTicks;
  check('ledger deleted with tick records rejected',
    validateShrineCurseState(noLogical).ok === false
    && tickEffects(noLogical, { tickId: 'x', turn: 1, nowMs: 1000, rng: seq(0.05) }).ok === false);
  const shortLogical = JSON.parse(JSON.stringify(retried.state));
  shortLogical.processedLogicalTicks.pop();
  check('ledger length mismatch rejected', validateShrineCurseState(shortLogical).ok === false);
  const wrongLink = JSON.parse(JSON.stringify(first.state));
  wrongLink.processedLogicalTicks[0].tickId = 'forged';
  check('ledger tickId mismatch rejected', validateShrineCurseState(wrongLink).ok === false);
  const regressed = JSON.parse(JSON.stringify(turnAdvance.state));
  regressed.processedLogicalTicks[2].turn = 0;
  check('ledger regressed chain rejected', validateShrineCurseState(regressed).ok === false);
  // 구버전 빈 저장본(원장 없음 + tick 기록 없음)만 빈 원장으로 인정
  const legacy = { shrines: [], statuses: [], processedTickIds: [] };
  check('legacy empty state accepted', validateShrineCurseState(legacy).ok);
  const legacyTick = tickEffects(legacy, { tickId: 'legacy-1', turn: 0, nowMs: 0 });
  check('legacy tick materializes ledger', legacyTick.ok
    && legacyTick.state.processedLogicalTicks.length === 1);
}

// --- 보석 성소 만료 경계 틱: 지급 없음, RNG 소모 없음 ---
{
  const s = activateShrine(fresh(), 'sc_gem', at(0, 0)).state; // 5턴/60000ms
  const rngTurn = seq(0.05);
  const atTurnBoundary = tickEffects(s, { tickId: 'g1', turn: 5, nowMs: 0, rng: rngTurn });
  check('gem expired at turn boundary no payout', atTurnBoundary.gemPayout === 0
    && atTurnBoundary.expiredShrines.includes('sc_gem') && rngTurn.calls() === 0);
  const rngMs = seq(0.05);
  const atMsBoundary = tickEffects(s, { tickId: 'g2', turn: 0, nowMs: 60000, rng: rngMs });
  check('gem expired at ms boundary no payout', atMsBoundary.gemPayout === 0
    && rngMs.calls() === 0);
  const justBefore = tickEffects(s, { tickId: 'g3', turn: 4, nowMs: 59999, rng: seq(0.05) });
  check('gem pays just before boundary', justBefore.gemPayout === 1);
}

// --- 비정상 RNG 틱: 원자적 거부, tickId 미기록이라 재시도 가능 ---
{
  let s = fresh();
  s = activateShrine(s, 'sc_gem', at(0, 0)).state;
  s = applyStatus(s, 'poison', at(0, 0)).state;
  const bad = tickEffects(s, { tickId: 'retry-1', turn: 0, nowMs: 0, rng: () => NaN });
  check('NaN rng tick rejected', bad.ok === false && bad.reason === 'invalid_rng'
    && bad.gemPayout === 0 && bad.totalDamage === 0);
  check('NaN rng state unchanged', JSON.stringify(bad.state) === JSON.stringify(s));
  const retry = tickEffects(bad.state, { tickId: 'retry-1', turn: 0, nowMs: 0, rng: seqNext(0.05) });
  check('same tickId retry after NaN succeeds once', retry.ok && retry.duplicate === false
    && retry.gemPayout === 1 && retry.totalDamage === 4);
  const retryReplay = tickEffects(retry.state, { tickId: 'retry-1', turn: 0, nowMs: 0, rng: seq(0.05) });
  check('retry success then duplicate blocked', retryReplay.duplicate === true
    && retryReplay.gemPayout === 0);
  // 보석 성소가 없으면 RNG 없이도 틱 가능
  const noGem = tickEffects(applyStatus(fresh(), 'poison', at(0, 0)).state,
    { tickId: 'plain', turn: 0, nowMs: 0 });
  check('tick without gem shrine needs no rng', noGem.ok && noGem.totalDamage === 4);
}

// --- 오염 상태 거부 + 불변성 ---
{
  const corrupt = [
    null, undefined, 42, 'x', [],
    {},
    { shrines: [], statuses: [] },
    { shrines: [{ id: 'sc_nope', stacks: 1, activatedTurn: 0, activatedAtMs: 0, expiresTurn: 10, expiresAtMs: 120000 }], statuses: [], processedTickIds: [] },
    // 성소 중첩 위조 (stacks 2)
    { shrines: [{ id: 'sc_vigor', stacks: 2, activatedTurn: 0, activatedAtMs: 0, expiresTurn: 10, expiresAtMs: 120000 }], statuses: [], processedTickIds: [] },
    // 지속시간 위조
    { shrines: [{ id: 'sc_vigor', stacks: 1, activatedTurn: 0, activatedAtMs: 0, expiresTurn: 99, expiresAtMs: 120000 }], statuses: [], processedTickIds: [] },
    // 같은 성소 중복 항목
    { shrines: [
      { id: 'sc_vigor', stacks: 1, activatedTurn: 0, activatedAtMs: 0, expiresTurn: 10, expiresAtMs: 120000 },
      { id: 'sc_vigor', stacks: 1, activatedTurn: 0, activatedAtMs: 0, expiresTurn: 10, expiresAtMs: 120000 },
    ], statuses: [], processedTickIds: [] },
    // 스택 상한 초과
    { shrines: [], statuses: [{ id: 'poison', stacks: 99, activatedTurn: 0, activatedAtMs: 0, expiresTurn: 5, expiresAtMs: 30000 }], processedTickIds: [] },
    // tickId 중복 기록
    { shrines: [], statuses: [], processedTickIds: ['a', 'a'] },
    { shrines: [], statuses: [], processedTickIds: [NaN] },
  ];
  corrupt.forEach((c, i) => {
    check(`corrupt state #${i} rejected`, validateShrineCurseState(c).ok === false);
    check(`corrupt state #${i} tick rejected`,
      tickEffects(c, { tickId: 'x', turn: 0, nowMs: 0 }).ok === false);
    check(`corrupt state #${i} activate rejected`,
      activateShrine(c, 'sc_vigor', at(0, 0)).ok === false);
  });

  // 입력 불변성: 활성화/적용/틱이 원본을 바꾸지 않는다
  const s0 = fresh();
  const snapshot = JSON.stringify(s0);
  const s1 = activateShrine(s0, 'sc_gem', at(0, 0)).state;
  const s2 = applyStatus(s1, 'poison', at(0, 0)).state;
  tickEffects(s2, { tickId: 'imm', turn: 0, nowMs: 0, rng: seq(0.05) });
  check('inputs immutable', JSON.stringify(s0) === snapshot
    && s1.statuses.length === 0 && s2.processedTickIds.length === 0);
  check('fresh state valid', validateShrineCurseState(fresh()).ok);
  assert.equal(typeof tickEffects, 'function');
}

console.log(`rpg_shrines_curses_test: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
