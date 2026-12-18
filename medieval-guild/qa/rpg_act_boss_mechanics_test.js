// QA for medieval-guild/src/rpg/act_boss_mechanics.js (R block).
// Run directly with node from the repo root:
//   node medieval-guild/qa/rpg_act_boss_mechanics_test.js
// Exits non-zero if any check fails. All boss numbers are test hypotheses.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  ACT_BOSSES,
  PHASE_THRESHOLDS,
  applyAddsDefeated,
  applyDamage,
  canonicalDefeatReceiptId,
  createEncounter,
  createSeededRng,
  deserializeEncounter,
  getBoss,
  getDefeatRecord,
  getEncounterView,
  listBosses,
  normalizeAngleOffsetDeg,
  resolveTelegraphHit,
  selectTelegraph,
  serializeEncounter,
  tickEncounter,
  validateBossData,
  validateEncounterState,
} from '../src/rpg/act_boss_mechanics.js';

let checks = 0;
let failures = 0;
function check(name, condition) {
  checks += 1;
  if (!condition) {
    failures += 1;
    console.error(`FAIL: ${name}`);
  }
}
function eq(name, actual, expected) {
  check(`${name} (expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)})`, actual === expected);
}
function deepEq(name, actual, expected) {
  check(`${name} (expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)})`,
    JSON.stringify(actual) === JSON.stringify(expected));
}
function types(events) { return events.map((e) => e.type); }
function deepFreeze(value) {
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}
function fresh(bossId, encounterId = 'enc-1', maxHp = 1000, startedAtMs = 0) {
  const r = createEncounter({ bossId, encounterId, maxHp, startedAtMs });
  if (!r.ok) throw new Error(`setup createEncounter failed: ${JSON.stringify(r)}`);
  return r.state;
}

// --- Source hygiene: pure module, no DOM, no ambient randomness ----------
{
  const src = readFileSync(fileURLToPath(new URL('../src/rpg/act_boss_mechanics.js', import.meta.url)), 'utf8');
  check('source has no Math.random', !src.includes('Math.random'));
  check('source has no document access', !/\bdocument\s*\./.test(src));
  check('source has no window access', !/\bwindow\s*\./.test(src));
  check('source states numbers are hypotheses', src.includes('TEST HYPOTHESES'));
  check('source states boss_raids/endgame boundary', src.includes('boss_raids') && src.includes('endgame'));
}

// --- Boss data -------------------------------------------------------------
{
  eq('four act bosses', ACT_BOSSES.length, 4);
  deepEq('boss acts in order', ACT_BOSSES.map((b) => b.act), [1, 2, 3, 4]);
  deepEq('boss names', ACT_BOSSES.map((b) => b.nameKo),
    ['부패 여왕', '모래 군주', '번개 대주교', '심연 군주 아즈고라스']);
  deepEq('phase thresholds', [...PHASE_THRESHOLDS], [0.7, 0.35]);
  check('validateBossData passes shipped data', validateBossData().ok);
  eq('listBosses length', listBosses().length, 4);
  eq('getBoss known', getBoss('act4_azgoras').nameKo, '심연 군주 아즈고라스');
  eq('getBoss unknown is null', getBoss('nope'), null);
  eq('getBoss non-string is null', getBoss(42), null);
  check('boss data is frozen', Object.isFrozen(ACT_BOSSES) && Object.isFrozen(ACT_BOSSES[0].telegraphs[0]));
  const shapes = new Set(ACT_BOSSES.flatMap((b) => b.telegraphs.map((t) => t.shape)));
  deepEq('all four telegraph shapes covered', [...shapes].sort(), ['circle', 'cone', 'line', 'ring']);
  for (const boss of ACT_BOSSES) {
    check(`${boss.id} has phase 2+3 summons`,
      boss.phaseSummons.some((s) => s.phase === 2) && boss.phaseSummons.some((s) => s.phase === 3));
    check(`${boss.id} telegraphs carry warn + damage spec`,
      boss.telegraphs.every((t) => t.warnMs > 0 && t.damage.flatHypothesis >= 0
        && t.damage.pctTargetMaxHpHypothesis >= 0));
    check(`${boss.id} enrage permanent flag matches duration`,
      boss.enrage.permanent === (boss.enrage.durationMs === null));
  }
  eq('act1 enrage is time-based permanent', getBoss('act1_corruption_queen').enrage.trigger.type, 'time');
  eq('act2 enrage is hp-based timed', getBoss('act2_sand_lord').enrage.trigger.type, 'hp');
  check('act2 enrage has finite duration', getBoss('act2_sand_lord').enrage.durationMs > 0);
  eq('act3 enrage is time_or_hp', getBoss('act3_lightning_archbishop').enrage.trigger.type, 'time_or_hp');
  eq('act4 enrage is time_or_hp', getBoss('act4_azgoras').enrage.trigger.type, 'time_or_hp');
  const tampered = JSON.parse(JSON.stringify(ACT_BOSSES));
  tampered[0].telegraphs[0].radius = -1;
  check('validateBossData rejects tampered telegraph', !validateBossData(tampered).ok);
  check('validateBossData rejects non-array without throwing', !validateBossData('x').ok);
  check('validateBossData rejects polluted data',
    !validateBossData(JSON.parse('[{"__proto__":{}}]')).ok);
}

// --- Creation validation ---------------------------------------------------
{
  const ok = createEncounter({ bossId: 'act1_corruption_queen', encounterId: 'enc-a' });
  check('create with defaults ok', ok.ok && ok.state.phase === 1 && ok.state.hp === ok.state.maxHp);
  eq('default maxHp from hypothesis data', ok.state.maxHp, getBoss('act1_corruption_queen').maxHpHypothesis);
  check('unknown boss rejected', !createEncounter({ bossId: 'nope', encounterId: 'e1' }).ok);
  check('bad encounterId rejected', !createEncounter({ bossId: 'act1_corruption_queen', encounterId: 'bad id!' }).ok);
  check('empty encounterId rejected', !createEncounter({ bossId: 'act1_corruption_queen', encounterId: '' }).ok);
  check('NaN maxHp rejected', !createEncounter({ bossId: 'act1_corruption_queen', encounterId: 'e1', maxHp: NaN }).ok);
  check('negative startedAtMs rejected',
    !createEncounter({ bossId: 'act1_corruption_queen', encounterId: 'e1', startedAtMs: -1 }).ok);
  check('null input rejected without throw', !createEncounter(null).ok);
  check('array input rejected without throw', !createEncounter([]).ok);
  check('polluted input rejected',
    !createEncounter(JSON.parse('{"bossId":"act1_corruption_queen","encounterId":"e1","__proto__":{}}')).ok);
  eq('canonical receipt id format',
    canonicalDefeatReceiptId('enc-9', 'act2_sand_lord'), 'act-boss-defeat:enc-9:act2_sand_lord');
  eq('canonical receipt id invalid encounter', canonicalDefeatReceiptId('bad id', 'act2_sand_lord'), null);
  eq('canonical receipt id unknown boss', canonicalDefeatReceiptId('enc-9', 'nope'), null);
}

// --- Exact HP boundaries ---------------------------------------------------
{
  let s = fresh('act1_corruption_queen');
  let r = applyDamage(s, { damageEventId: 'd1', amount: 299, atMs: 100 });
  check('hp 701/1000 stays phase 1', r.ok && r.state.phase === 1 && r.state.aliveAdds === 0);
  s = r.state;
  r = applyDamage(s, { damageEventId: 'd2', amount: 1, atMs: 200 });
  check('exactly 70% triggers phase 2', r.ok && r.state.hp === 700 && r.state.phase === 2);
  eq('phase 2 summon granted', r.state.aliveAdds, 3);
  deepEq('event order at 70%', types(r.events),
    ['damage_applied', 'phase_crossed', 'phase_activated', 'adds_summoned']);
  s = r.state;
  r = applyDamage(s, { damageEventId: 'd3', amount: 349, atMs: 300 });
  check('hp 351/1000 stays phase 2', r.ok && r.state.phase === 2);
  s = r.state;
  r = applyDamage(s, { damageEventId: 'd4', amount: 1, atMs: 400 });
  check('exactly 35% triggers phase 3', r.ok && r.state.hp === 350 && r.state.phase === 3);
  const summon = r.events.find((e) => e.type === 'adds_summoned');
  check('phase 3 summon capped by alive cap', summon.requested === 4 && summon.granted === 3 && summon.capped === true);
  eq('alive adds at cap', r.state.aliveAdds, 6);
  deepEq('ledger thresholds in order', r.state.phaseLedger.map((e) => e.threshold), [0.7, 0.35]);
  check('both transitions activated', r.state.phaseLedger.every((e) => e.activated));
}

// --- Simultaneous non-lethal crossing --------------------------------------
{
  const s = fresh('act1_corruption_queen');
  const r = applyDamage(s, { damageEventId: 'burst', amount: 700, atMs: 100 });
  check('simultaneous crossing ok', r.ok && r.state.hp === 300 && r.state.phase === 3);
  deepEq('simultaneous event order 70 then 35', types(r.events), [
    'damage_applied', 'phase_crossed', 'phase_activated', 'adds_summoned',
    'phase_crossed', 'phase_activated', 'adds_summoned',
  ]);
  deepEq('crossed thresholds ordered', r.events.filter((e) => e.type === 'phase_crossed').map((e) => e.threshold), [0.7, 0.35]);
  deepEq('summon phases ordered once each', r.state.summonLedger.map((e) => e.phase), [2, 3]);
  eq('total summoned', r.state.totalSummoned, 6);
  const r2 = applyDamage(r.state, { damageEventId: 'more', amount: 100, atMs: 200 });
  check('further damage does not re-transition or re-summon',
    r2.ok && types(r2.events).join() === 'damage_applied' && r2.state.phaseLedger.length === 2
    && r2.state.summonLedger.length === 2);
}

// --- Lethal crossing: death priority ---------------------------------------
{
  const s = fresh('act1_corruption_queen');
  const r = applyDamage(s, { damageEventId: 'kill', amount: 1500, atMs: 500 });
  check('overkill clamps hp to 0', r.ok && r.state.hp === 0 && r.state.status === 'defeated');
  eq('overkill amount recorded', r.events[0].overkillAmount, 500);
  eq('applied damage capped at hp', r.events[0].applied, 1000);
  deepEq('lethal crossings still ledgered in order', r.state.phaseLedger.map((e) => e.threshold), [0.7, 0.35]);
  check('lethal crossings suppressed by death priority',
    r.state.phaseLedger.every((e) => !e.activated && e.suppressedReason === 'death_priority'));
  eq('phase does not advance after death', r.state.phase, 1);
  eq('no posthumous summon', r.state.aliveAdds, 0);
  check('no summon/activation/enrage events after death',
    !types(r.events).some((t) => ['adds_summoned', 'phase_activated', 'enrage_triggered'].includes(t)));
  eq('last event is boss_defeated', types(r.events).at(-1), 'boss_defeated');
  const rec = r.defeatRecord;
  eq('defeat receipt canonical', rec.receiptId, 'act-boss-defeat:enc-1:act1_corruption_queen');
  deepEq('record thresholds crossed', rec.thresholdsCrossed, [0.7, 0.35]);
  deepEq('record thresholds activated empty', rec.thresholdsActivated, []);
  eq('record overkill', rec.overkillAmount, 500);
  eq('R does not settle rewards/quests', rec.settledByR, false);
  deepEq('record consumers share receipt', rec.consumers, ['waypoint', 'quest', 'reward']);
  deepEq('getDefeatRecord matches', getDefeatRecord(r.state), rec);

  // Post-death rejection + killing-blow replay.
  const after = applyDamage(r.state, { damageEventId: 'late', amount: 10, atMs: 600 });
  check('damage after death rejected', !after.ok && after.error.code === 'encounter_defeated' && after.state === r.state);
  check('tick after death rejected', !tickEncounter(r.state, { atMs: 600 }).ok);
  check('pattern after death rejected',
    !selectTelegraph(r.state, { patternEventId: 'p-late', atMs: 600, seed: 1 }).ok);
  check('adds bookkeeping after death rejected',
    !applyAddsDefeated(r.state, { eventId: 'a-late', count: 1, atMs: 600 }).ok);
  const replay = applyDamage(r.state, { damageEventId: 'kill', amount: 1500, atMs: 500 });
  check('killing blow resend replays', replay.ok && replay.replayed === true && replay.state === r.state);
  deepEq('replay returns identical defeat record', replay.defeatRecord, rec);
}

// Lethal crossing of only 35% from phase 2.
{
  let s = fresh('act1_corruption_queen');
  s = applyDamage(s, { damageEventId: 'd1', amount: 400, atMs: 100 }).state; // hp 600, phase 2
  eq('setup phase 2', s.phase, 2);
  const r = applyDamage(s, { damageEventId: 'kill', amount: 600, atMs: 200 });
  check('lethal from phase 2 defeated', r.ok && r.state.status === 'defeated' && r.state.phase === 2);
  deepEq('ledger: 70 activated, 35 suppressed',
    r.state.phaseLedger.map((e) => [e.threshold, e.activated]), [[0.7, true], [0.35, false]]);
  eq('only phase 2 summon happened', r.state.summonLedger.length, 1);
  deepEq('record activated thresholds', r.defeatRecord.thresholdsActivated, [0.7]);
}

// --- Idempotency: resend, conflict, save/reload ----------------------------
{
  let s = fresh('act1_corruption_queen');
  const r1 = applyDamage(s, { damageEventId: 'd1', amount: 700, atMs: 100 });
  s = r1.state;
  const replay = applyDamage(s, { damageEventId: 'd1', amount: 700, atMs: 100 });
  check('same damageEventId replays without re-applying',
    replay.ok && replay.replayed && replay.state === s && replay.state.hp === 300
    && replay.state.summonLedger.length === 2);
  const conflict = applyDamage(s, { damageEventId: 'd1', amount: 701, atMs: 100 });
  check('damageEventId reuse with different payload conflicts',
    !conflict.ok && conflict.error.code === 'event_id_conflict' && conflict.state === s);

  const pat = selectTelegraph(s, { patternEventId: 'p1', atMs: 200, seed: 'seed-a' });
  check('pattern selection ok', pat.ok);
  s = pat.state;
  const serialized = serializeEncounter(s);
  check('serialize ok', serialized.ok && typeof serialized.json === 'string');
  const restored = deserializeEncounter(serialized.json);
  check('deserialize ok', restored.ok);
  deepEq('round trip preserves state', restored.state, s);
  const replayAfterReload = applyDamage(restored.state, { damageEventId: 'd1', amount: 700, atMs: 100 });
  check('damage resend after reload does not duplicate',
    replayAfterReload.ok && replayAfterReload.replayed && replayAfterReload.state.hp === 300
    && replayAfterReload.state.phaseLedger.length === 2 && replayAfterReload.state.summonLedger.length === 2);
  const patReplay = selectTelegraph(restored.state, { patternEventId: 'p1', atMs: 200, seed: 'other' });
  check('pattern resend after reload replays same telegraph',
    patReplay.ok && patReplay.replayed
    && patReplay.selection.telegraph.id === pat.selection.telegraph.id
    && patReplay.state.patternLedger.length === 1);

  check('deserialize invalid json rejected', !deserializeEncounter('{oops').ok);
  check('deserialize non-string rejected', !deserializeEncounter(42).ok);
  const tampered = JSON.parse(serialized.json);
  tampered.phaseLedger.push({ ...tampered.phaseLedger[0] });
  check('tampered duplicate ledger rejected on reload',
    !deserializeEncounter(JSON.stringify(tampered)).ok);
  const tampered2 = JSON.parse(serialized.json);
  tampered2.aliveAdds = 999;
  check('tampered aliveAdds over cap rejected', !validateEncounterState(tampered2).ok);
  const tampered3 = JSON.parse(serialized.json);
  tampered3.extraKey = 1;
  check('unknown state key rejected', !validateEncounterState(tampered3).ok);
  check('polluted state rejected',
    !validateEncounterState(JSON.parse('{"__proto__":{}}')).ok);
  check('null state rejected without throw', !applyDamage(null, { damageEventId: 'x', amount: 1, atMs: 0 }).ok);
}

// --- Enrage: time boundary, once-only, permanent ---------------------------
{
  let s = fresh('act1_corruption_queen');
  let r = tickEncounter(s, { atMs: 179999 });
  check('enrage not yet at 179999ms', r.ok && !r.state.enrage.active && r.events.length === 0);
  s = r.state;
  r = tickEncounter(s, { atMs: 180000 });
  check('enrage triggers exactly at boundary', r.ok && r.state.enrage.active
    && types(r.events).join() === 'enrage_triggered' && r.events[0].triggerKind === 'time');
  check('permanent enrage has no expiry', r.state.enrage.expiresAtMs === null && r.state.enrage.permanent);
  s = r.state;
  r = tickEncounter(s, { atMs: 999999 });
  check('enrage does not re-trigger', r.ok && r.events.length === 0 && r.state.enrage.triggerCount === 1);
  const dmg = applyDamage(r.state, { damageEventId: 'd1', amount: 10, atMs: 1000000 });
  check('damage after enrage does not re-trigger',
    dmg.ok && !types(dmg.events).includes('enrage_triggered'));
}

// --- Enrage: hp boundary, timed expiry, no re-arm --------------------------
{
  let s = fresh('act2_sand_lord');
  let r = applyDamage(s, { damageEventId: 'd1', amount: 799, atMs: 1000 }); // hp 201 > 20%
  check('hp just above enrage threshold: no enrage', r.ok && !r.state.enrage.active);
  s = r.state;
  r = applyDamage(s, { damageEventId: 'd2', amount: 1, atMs: 2000 }); // hp 200 = 20%
  check('hp exactly at enrage threshold triggers', r.ok && r.state.enrage.active
    && r.events.at(-1).type === 'enrage_triggered' && r.events.at(-1).triggerKind === 'hp');
  eq('timed enrage expiry set', r.state.enrage.expiresAtMs, 2000 + 30000);
  s = r.state;
  const viewBefore = getEncounterView(s, 31999);
  check('view shows enrage active before expiry', viewBefore.ok && viewBefore.view.enrageActive);
  const viewAfter = getEncounterView(s, 32000);
  check('view shows enrage inactive at expiry', viewAfter.ok && !viewAfter.view.enrageActive);
  r = tickEncounter(s, { atMs: 32000 });
  check('enrage expires at boundary', r.ok && !r.state.enrage.active
    && types(r.events).join() === 'enrage_expired');
  s = r.state;
  r = tickEncounter(s, { atMs: 100000 });
  check('expired enrage never re-arms on tick', r.ok && r.events.length === 0 && r.state.enrage.triggerCount === 1);
  const dmg = applyDamage(r.state, { damageEventId: 'd3', amount: 50, atMs: 100100 });
  check('expired enrage never re-arms on damage',
    dmg.ok && !types(dmg.events).includes('enrage_triggered') && !dmg.state.enrage.active);
}

// Enrage suppressed by lethal hit even when hp condition would hold.
{
  const s = fresh('act2_sand_lord');
  const r = applyDamage(s, { damageEventId: 'kill', amount: 1000, atMs: 100 });
  check('lethal hit suppresses hp enrage',
    r.ok && r.state.enrage.triggerCount === 0 && !types(r.events).includes('enrage_triggered'));
  eq('defeat record enrage flag false', r.defeatRecord.enrageTriggered, false);
}

// Enrage time_or_hp via hp (act3) and via time on pattern select (act4).
{
  const s3 = fresh('act3_lightning_archbishop');
  const r3 = applyDamage(s3, { damageEventId: 'd1', amount: 750, atMs: 100 }); // hp 250 = 25%
  check('act3 enrage via hp', r3.ok && r3.state.enrage.active && r3.state.enrage.triggerKind === 'hp');
  const s4 = fresh('act4_azgoras');
  const r4 = selectTelegraph(s4, { patternEventId: 'p1', atMs: 200000, rng: () => 0 });
  check('act4 enrage via time on pattern select',
    r4.ok && types(r4.events).join() === 'enrage_triggered,telegraph_selected'
    && r4.selection.enrageApplied === true);
  eq('enraged warn shortened', r4.selection.effectiveWarnMs, Math.round(1100 * 0.75));
  eq('enraged flat damage scaled', r4.selection.effectiveDamage.flatHypothesis, 3600 * 1.75);
}

// --- Summon cap + adds bookkeeping -----------------------------------------
{
  let s = fresh('act4_azgoras');
  let r = applyDamage(s, { damageEventId: 'd1', amount: 650, atMs: 100 }); // hp 350, phase 3
  check('act4 simultaneous to exactly 35%', r.ok && r.state.phase === 3 && r.state.hp === 350);
  deepEq('act4 summon grants capped at cap 10',
    r.state.summonLedger.map((e) => [e.requested, e.granted, e.capped]),
    [[5, 5, false], [6, 5, true]]);
  eq('alive adds at cap', r.state.aliveAdds, 10);
  s = r.state;
  r = applyAddsDefeated(s, { eventId: 'a1', count: 4, atMs: 200 });
  check('adds defeated frees cap space', r.ok && r.state.aliveAdds === 6 && r.events[0].removed === 4);
  s = r.state;
  const replay = applyAddsDefeated(s, { eventId: 'a1', count: 4, atMs: 200 });
  check('adds event resend replays', replay.ok && replay.replayed && replay.state.aliveAdds === 6);
  check('adds event conflict rejected',
    !applyAddsDefeated(s, { eventId: 'a1', count: 5, atMs: 200 }).ok);
  r = applyAddsDefeated(s, { eventId: 'a2', count: 999, atMs: 300 });
  check('adds over-report clamps at zero', r.ok && r.state.aliveAdds === 0 && r.events[0].removed === 6);
  const dmg = applyDamage(r.state, { damageEventId: 'd2', amount: 10, atMs: 400 });
  check('consumed summons never refire after adds die',
    dmg.ok && !types(dmg.events).includes('adds_summoned') && dmg.state.totalSummoned === 10);
  check('adds count zero rejected', !applyAddsDefeated(dmg.state, { eventId: 'a3', count: 0, atMs: 500 }).ok);
  check('adds count fractional rejected', !applyAddsDefeated(dmg.state, { eventId: 'a3', count: 1.5, atMs: 500 }).ok);
}

// --- Telegraph selection determinism + RNG contract -------------------------
{
  // Phase 3 pool has 3 telegraphs; rng value picks the index.
  const base = applyDamage(fresh('act1_corruption_queen'),
    { damageEventId: 'd1', amount: 700, atMs: 100 }).state;
  const pick = (v, id) => selectTelegraph(base, { patternEventId: id, atMs: 200, rng: () => v });
  eq('rng 0 picks first pool entry', pick(0, 'p0').selection.telegraph.id, 'corruption_bloom');
  eq('rng 0.5 picks second pool entry', pick(0.5, 'p1').selection.telegraph.id, 'spore_cone');
  eq('rng 0.999 picks third pool entry', pick(0.999, 'p2').selection.telegraph.id, 'rot_ring');
  const viaNext = selectTelegraph(base, { patternEventId: 'p3', atMs: 200, rng: { next: () => 0.5 } });
  check('{next()} rng supported', viaNext.ok && viaNext.selection.telegraph.id === 'spore_cone');
  const sel = pick(0, 'p4').selection;
  eq('selection resolves after warn', sel.resolvesAtMs, 200 + sel.effectiveWarnMs);
  eq('non-enraged warn unmodified', sel.effectiveWarnMs, 1400);
  eq('non-enraged damage unmodified', sel.effectiveDamage.flatHypothesis, 850);

  // Phase 1 pool contains only minPhase 1 telegraphs.
  const p1 = selectTelegraph(fresh('act1_corruption_queen'),
    { patternEventId: 'px', atMs: 0, rng: () => 0.999 });
  eq('phase 1 pool restricted', p1.selection.telegraph.id, 'corruption_bloom');

  // Seed determinism: same seed + encounter + event => same pick.
  const seedPick = () => selectTelegraph(
    applyDamage(fresh('act1_corruption_queen', 'enc-seed'),
      { damageEventId: 'd1', amount: 700, atMs: 100 }).state,
    { patternEventId: 'p-seed', atMs: 200, seed: 'fixed-seed' });
  const a = seedPick();
  const b = seedPick();
  check('seed selection deterministic',
    a.ok && b.ok && a.selection.telegraph.id === b.selection.telegraph.id
    && a.selection.rngValue === b.selection.rngValue);
  const numericSeed = selectTelegraph(base, { patternEventId: 'p-num', atMs: 200, seed: 12345 });
  check('integer seed supported', numericSeed.ok);

  // Invalid RNG: rejected, no fallback, state untouched, id not consumed.
  for (const [label, rng] of [
    ['NaN', () => NaN], ['exactly 1', () => 1], ['negative', () => -0.1],
    ['Infinity', () => Infinity], ['string return', () => 'x'],
    ['throwing', () => { throw new Error('boom'); }], ['non-function', 42],
    ['object without next', {}],
  ]) {
    const bad = selectTelegraph(base, { patternEventId: 'p-bad', atMs: 200, rng });
    check(`invalid rng (${label}) rejected atomically`,
      !bad.ok && bad.error.code === 'invalid_rng' && bad.state === base
      && base.patternLedger.length === 0);
  }
  const retry = selectTelegraph(base, { patternEventId: 'p-bad', atMs: 200, rng: () => 0 });
  check('pattern id not consumed by invalid rng; retry succeeds', retry.ok);
  const noRng = selectTelegraph(base, { patternEventId: 'p-none', atMs: 200 });
  check('missing rng and seed rejected (no ambient randomness)',
    !noRng.ok && noRng.error.code === 'rng_required' && noRng.state === base);
  check('invalid seed rejected',
    !selectTelegraph(base, { patternEventId: 'p-s', atMs: 200, seed: '' }).ok);
  check('NaN seed rejected',
    !selectTelegraph(base, { patternEventId: 'p-s', atMs: 200, seed: NaN }).ok);

  // Replay never consults rng again.
  const replayThrow = selectTelegraph(retry.state, {
    patternEventId: 'p-bad', atMs: 200, rng: () => { throw new Error('must not be called'); },
  });
  check('pattern replay ignores rng and returns same selection',
    replayThrow.ok && replayThrow.replayed
    && replayThrow.selection.telegraph.id === retry.selection.telegraph.id);
}

// Enraged effective warn/damage (act1, phase 1).
{
  let s = fresh('act1_corruption_queen');
  s = tickEncounter(s, { atMs: 180000 }).state;
  const r = selectTelegraph(s, { patternEventId: 'p1', atMs: 180100, rng: () => 0 });
  check('enrage applied to selection', r.ok && r.selection.enrageApplied === true);
  eq('enraged warn 1400*0.85', r.selection.effectiveWarnMs, 1190);
  eq('enraged damage 850*1.5', r.selection.effectiveDamage.flatHypothesis, 1275);
}

// --- Seeded RNG factory ------------------------------------------------------
{
  const r1 = createSeededRng('abc');
  const r2 = createSeededRng('abc');
  const seq1 = [r1(), r1(), r1()];
  const seq2 = [r2(), r2(), r2()];
  deepEq('seeded rng sequence deterministic', seq1, seq2);
  check('seeded rng values in [0,1)', seq1.every((v) => v >= 0 && v < 1));
  eq('invalid seed rng is null', createSeededRng(''), null);
  eq('NaN seed rng is null', createSeededRng(NaN), null);
  check('seeded rng usable in selectTelegraph',
    selectTelegraph(fresh('act2_sand_lord'), { patternEventId: 'p1', atMs: 0, rng: createSeededRng(7) }).ok);
}

// --- Telegraph hit judgement -------------------------------------------------
{
  const boss1 = getBoss('act1_corruption_queen');
  const circle = boss1.telegraphs.find((t) => t.shape === 'circle');
  const cone = boss1.telegraphs.find((t) => t.shape === 'cone');
  const ring = boss1.telegraphs.find((t) => t.shape === 'ring');
  const line = getBoss('act2_sand_lord').telegraphs.find((t) => t.shape === 'line');
  check('circle center hits', resolveTelegraphHit(circle, { distance: 0 }).hit === true);
  check('circle boundary inclusive', resolveTelegraphHit(circle, { distance: circle.radius }).hit === true);
  check('circle outside misses', resolveTelegraphHit(circle, { distance: circle.radius + 0.01 }).hit === false);
  check('ring inner hole misses', resolveTelegraphHit(ring, { distance: ring.innerRadius - 0.01 }).hit === false);
  check('ring inner boundary hits', resolveTelegraphHit(ring, { distance: ring.innerRadius }).hit === true);
  check('ring outer boundary hits', resolveTelegraphHit(ring, { distance: ring.outerRadius }).hit === true);
  check('ring beyond outer misses', resolveTelegraphHit(ring, { distance: ring.outerRadius + 0.01 }).hit === false);
  check('cone centerline hits', resolveTelegraphHit(cone, { distance: cone.length, angleOffsetDeg: 0 }).hit === true);
  check('cone angle boundary inclusive',
    resolveTelegraphHit(cone, { distance: 1, angleOffsetDeg: cone.angleDeg / 2 }).hit === true);
  check('cone outside angle misses',
    resolveTelegraphHit(cone, { distance: 1, angleOffsetDeg: cone.angleDeg / 2 + 0.01 }).hit === false);
  check('cone beyond length misses',
    resolveTelegraphHit(cone, { distance: cone.length + 0.01, angleOffsetDeg: 0 }).hit === false);

  // Angle wraparound (DOT review 7843792721): equivalent representations of
  // the same direction must judge identically on both sides of the 0°
  // boundary — 359° is -1°, not a near-full turn away from the centerline.
  const coneHit = (angleOffsetDeg, distance = 1) =>
    resolveTelegraphHit(cone, { distance, angleOffsetDeg }).hit;
  eq('normalize 359 to -1', normalizeAngleOffsetDeg(359), -1);
  eq('normalize -1 stays -1', normalizeAngleOffsetDeg(-1), -1);
  eq('normalize 1 stays 1', normalizeAngleOffsetDeg(1), 1);
  eq('normalize -359 to 1', normalizeAngleOffsetDeg(-359), 1);
  eq('normalize 720 to 0', normalizeAngleOffsetDeg(720), 0);
  eq('normalize -361 to -1', normalizeAngleOffsetDeg(-361), -1);
  eq('normalize 180 to -180', normalizeAngleOffsetDeg(180), -180);
  eq('normalize -180 stays -180', normalizeAngleOffsetDeg(-180), -180);
  eq('normalize 540 to -180', normalizeAngleOffsetDeg(540), -180);
  check('normalize -360 to +0 (not -0)', 1 / normalizeAngleOffsetDeg(-360) === Infinity);
  eq('normalize NaN is null', normalizeAngleOffsetDeg(NaN), null);
  eq('normalize Infinity is null', normalizeAngleOffsetDeg(Infinity), null);
  eq('normalize non-number is null', normalizeAngleOffsetDeg('-1'), null);
  for (const group of [
    [-1, 359, -361, 719], // same direction, just left of centerline
    [1, -359, 361, 721, -719], // same direction, just right of centerline
    [0, 360, -360, 720, -720], // dead center
    [cone.angleDeg / 2, -325, 395, -cone.angleDeg / 2, 325, -395], // boundary
  ]) {
    check(`cone wraparound group [${group.join(', ')}] all hit`,
      group.every((a) => coneHit(a) === true));
  }
  for (const group of [
    [cone.angleDeg / 2 + 0.01, -324.99, 395.01], // just outside boundary
    [90, -270, 450], // perpendicular
    [180, -180, 540, -540], // directly behind
  ]) {
    check(`cone wraparound group [${group.join(', ')}] all miss`,
      group.every((a) => coneHit(a) === false));
  }
  eq('cone result reports normalized angle',
    resolveTelegraphHit(cone, { distance: 1, angleOffsetDeg: 359 }).normalizedAngleOffsetDeg, -1);
  check('wrapped angle still gated by length',
    coneHit(359, cone.length + 0.01) === false && coneHit(-1, cone.length) === true);
  const fullCone = { shape: 'cone', length: 5, angleDeg: 360 };
  check('360 cone hits every wrapped direction',
    [0, 179, 180, -180, 359, 720].every(
      (a) => resolveTelegraphHit(fullCone, { distance: 5, angleOffsetDeg: a }).hit === true));
  check('NaN angleOffsetDeg rejected',
    !resolveTelegraphHit(cone, { distance: 1, angleOffsetDeg: NaN }).ok);
  check('Infinity angleOffsetDeg rejected',
    !resolveTelegraphHit(cone, { distance: 1, angleOffsetDeg: Infinity }).ok);
  check('line center hits', resolveTelegraphHit(line, { along: line.length, lateral: 0 }).hit === true);
  check('line lateral boundary inclusive',
    resolveTelegraphHit(line, { along: 1, lateral: line.width / 2 }).hit === true);
  check('line outside width misses',
    resolveTelegraphHit(line, { along: 1, lateral: line.width / 2 + 0.01 }).hit === false);
  check('line behind origin misses', resolveTelegraphHit(line, { along: -0.01, lateral: 0 }).hit === false);
  check('line beyond length misses',
    resolveTelegraphHit(line, { along: line.length + 0.01, lateral: 0 }).hit === false);
  check('NaN geometry rejected without throw', !resolveTelegraphHit(circle, { distance: NaN }).ok);
  check('negative distance rejected', !resolveTelegraphHit(circle, { distance: -1 }).ok);
  check('unknown shape rejected', !resolveTelegraphHit({ shape: 'hexagon' }, { distance: 0 }).ok);
  check('polluted telegraph rejected',
    !resolveTelegraphHit(JSON.parse('{"shape":"circle","radius":1,"__proto__":{}}'), { distance: 0 }).ok);
  check('null geometry rejected', !resolveTelegraphHit(circle, null).ok);
}

// --- Polluted / invalid inputs: no throw, atomic ----------------------------
{
  const s = fresh('act1_corruption_queen');
  const cases = [
    ['amount NaN', { damageEventId: 'x', amount: NaN, atMs: 0 }],
    ['amount zero', { damageEventId: 'x', amount: 0, atMs: 0 }],
    ['amount negative', { damageEventId: 'x', amount: -5, atMs: 0 }],
    ['amount Infinity', { damageEventId: 'x', amount: Infinity, atMs: 0 }],
    ['amount string', { damageEventId: 'x', amount: '10', atMs: 0 }],
    ['missing damageEventId', { amount: 10, atMs: 0 }],
    ['atMs NaN', { damageEventId: 'x', amount: 10, atMs: NaN }],
    ['atMs negative', { damageEventId: 'x', amount: 10, atMs: -1 }],
  ];
  for (const [label, input] of cases) {
    const r = applyDamage(s, input);
    check(`invalid damage (${label}) rejected atomically`, !r.ok && r.state === s && s.hp === 1000);
  }
  check('polluted damage input rejected',
    !applyDamage(s, JSON.parse('{"damageEventId":"x","amount":10,"atMs":0,"__proto__":{}}')).ok);
  check('null damage input rejected', !applyDamage(s, null).ok);
  const later = applyDamage(s, { damageEventId: 'd1', amount: 10, atMs: 500 }).state;
  const backwards = applyDamage(later, { damageEventId: 'd2', amount: 10, atMs: 499 });
  check('non-monotonic time rejected atomically',
    !backwards.ok && backwards.error.code === 'non_monotonic_time' && backwards.state === later);
  check('same timestamp allowed',
    applyDamage(later, { damageEventId: 'd2', amount: 10, atMs: 500 }).ok);
  check('tick backwards rejected', !tickEncounter(later, { atMs: 1 }).ok);
  check('tick invalid input rejected', !tickEncounter(later, null).ok);
}

// --- Input immutability ------------------------------------------------------
{
  const s = deepFreeze(fresh('act1_corruption_queen'));
  const snapshot = JSON.stringify(s);
  const r = applyDamage(s, deepFreeze({ damageEventId: 'd1', amount: 700, atMs: 100 }));
  check('applyDamage works on frozen state/input', r.ok && r.state.phase === 3);
  eq('input state unmodified', JSON.stringify(s), snapshot);
  check('returned state is a new object', r.state !== s);
  const frozenNext = deepFreeze(r.state);
  const pat = selectTelegraph(frozenNext, { patternEventId: 'p1', atMs: 200, seed: 1 });
  check('selectTelegraph works on frozen state', pat.ok && frozenNext.patternLedger.length === 0);
}

// --- View --------------------------------------------------------------------
{
  const s = fresh('act3_lightning_archbishop');
  const v = getEncounterView(s);
  check('view ok', v.ok && v.view.hpRatio === 1 && v.view.nextPhaseThreshold === 0.7
    && v.view.defeatReceiptId === null && v.view.bossNameKo === '번개 대주교');
  const s2 = applyDamage(s, { damageEventId: 'd1', amount: 300, atMs: 0 }).state;
  eq('view next threshold after 70%', getEncounterView(s2).view.nextPhaseThreshold, 0.35);
  check('view invalid state rejected', !getEncounterView(null).ok);
  eq('getDefeatRecord null while active', getDefeatRecord(s), null);
  eq('getDefeatRecord null on invalid state', getDefeatRecord(null), null);
}

console.log(`rpg_act_boss_mechanics_test: ${checks - failures}/${checks} checks passed`);
if (failures > 0) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
