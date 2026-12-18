// town_field_gates.js 단위 테스트 (MUSE, N 모듈) — node 실행 전용.
// 실행: node medieval-guild/qa/rpg_town_field_gates_test.js
import {
  ACTS, ACT_BOSSES, TOWNS, FIELDS, GATES, LOCATIONS,
  SHRINE_REFERENCE_IDS, INITIAL_LOCATION_ID,
  getTown, getField, getGate, getLocation, isShrineReferenceId,
  formatSilverDisplay, createSeededRng,
  createTownFieldState, normalizeTownFieldState,
  serializeTownFieldState, deserializeTownFieldState,
  isActUnlocked, isBossDefeated, getMapPins, getActProgress,
  canEnter, enterLocation, enterField, enterTown, enterViaGate, enterViaPin,
  recordBossDefeat, rollMinibossSpawn, rollShrineSpawn,
  recordMinibossDefeat, isMinibossDefeated, getCanonicalSpawnId,
  GATE_TRAVEL_COST, TOWN_FIELD_STATE_VERSION,
  claimMinibossReward, claimShrineReward,
} from '../src/rpg/town_field_gates.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const clone = (v) => JSON.parse(JSON.stringify(v));
const roundTripOk = (s) => normalizeTownFieldState(s) !== null
  && eq(deserializeTownFieldState(serializeTownFieldState(s)), s);
const fresh = (silver = 10000.25) => createTownFieldState({ silver });
const F1 = 'field_act1_cold_plains';
const F2 = 'field_act2_dry_hills';

// ---- 데이터 무결성 ----
check('acts 1-4', eq(ACTS.map((a) => a.act), [1, 2, 3, 4]));
check('act chain', ACTS[0].requiredBossId === null
  && ACTS[1].requiredBossId === 'boss_andariel'
  && ACTS[2].requiredBossId === 'boss_duriel'
  && ACTS[3].requiredBossId === 'boss_mephisto');
check('towns 4 one per act', TOWNS.length === 4
  && eq(TOWNS.map((t) => t.act), [1, 2, 3, 4]));
check('fields 12 three per act', FIELDS.length === 12
  && [1, 2, 3, 4].every((act) => FIELDS.filter((f) => f.act === act).length === 3));
check('location ids unique', new Set(LOCATIONS.map((l) => l.id)).size === LOCATIONS.length);
check('gate ids unique, one per location', GATES.length === LOCATIONS.length
  && new Set(GATES.map((g) => g.id)).size === GATES.length
  && LOCATIONS.every((l) => getGate(l.gateId)?.toLocationId === l.id));
check('all coords finite', LOCATIONS.every(
  (l) => Number.isFinite(l.coords.x) && Number.isFinite(l.coords.y),
) && GATES.every((g) => Number.isFinite(g.coords.x) && Number.isFinite(g.coords.y)));
check('coords distinct per location',
  new Set(LOCATIONS.map((l) => `${l.coords.x},${l.coords.y}`)).size === LOCATIONS.length);
check('town entry free, field pin cost positive, gate travel free',
  TOWNS.every((t) => t.entryCost === 0)
  && FIELDS.every((f) => f.entryCost > 0)
  && GATE_TRAVEL_COST === 0 && GATES.every((g) => g.travelCost === 0));
check('field level ranges sane', FIELDS.every((f) => f.levelMin < f.levelMax));
check('miniboss ids unique mb_*', new Set(FIELDS.map((f) => f.miniboss.id)).size === 12
  && FIELDS.every((f) => f.miniboss.id.startsWith('mb_')));
check('spawn chances in (0,1)', FIELDS.every(
  (f) => f.miniboss.spawnChance > 0 && f.miniboss.spawnChance < 1
    && f.shrineChance > 0 && f.shrineChance < 1,
));
check('shrine pools only sc_* O references', FIELDS.every(
  (f) => f.shrinePool.length >= 2
    && f.shrinePool.every((id) => /^sc_[a-z_]+$/.test(id) && isShrineReferenceId(id)),
));
check('shrine reference ids all sc_*',
  SHRINE_REFERENCE_IDS.every((id) => id.startsWith('sc_')));
check('rewards positive', FIELDS.every(
  (f) => f.miniboss.rewardSilver > 0 && f.shrineRewardSilver > 0,
));
check('getters reject non-string', getField(1) === null && getTown(null) === null
  && getGate({}) === null && getLocation(undefined) === null);

// ---- 초기 상태 ----
{
  const s = fresh();
  check('initial town', s.currentLocationId === INITIAL_LOCATION_ID
    && eq(s.visitedLocationIds, [INITIAL_LOCATION_ID]) && s.ledger.length === 0);
  check('initial round trip', roundTripOk(s));
  check('create invalid silver null', createTownFieldState({ silver: NaN }) === null
    && createTownFieldState({ silver: -1 }) === null
    && createTownFieldState({ silver: '5' }) === null
    && createTownFieldState({ bogus: 1 }) === null
    && createTownFieldState(null) === null);
  check('format display floors', formatSilverDisplay(10.9) === '10'
    && formatSilverDisplay(NaN) === null && formatSilverDisplay(-1) === null);
  check('act1 unlocked, act2 locked', isActUnlocked(s, 1) === true
    && isActUnlocked(s, 2) === false && isActUnlocked(s, 9) === null
    && isActUnlocked(null, 1) === null);
  const pins = getMapPins(s);
  check('map pins cover locations with coords', pins.length === LOCATIONS.length
    && pins.every((p) => Number.isFinite(p.coords.x) && Number.isFinite(p.coords.y)));
  check('map pins locked act2 cannot enter',
    pins.filter((p) => p.act === 2).every((p) => !p.actUnlocked && !p.canEnter));
  check('map pins act1 field can enter',
    pins.find((p) => p.locationId === F1).canEnter === true);
  check('act progress shape', getActProgress(s).length === 4
    && getActProgress(null) === null);
}

// ---- canEnter 단일 판정: gate/pin 동일 ----
{
  const s = fresh();
  const viaPin = canEnter(s, F1, { via: 'pin' });
  const viaGate = canEnter(s, F1, { via: 'gate' });
  const viaGateId = canEnter(s, F1, { gateId: getField(F1).gateId });
  check('canEnter pin ok charges entryCost', viaPin.ok && viaPin.cost === getField(F1).entryCost);
  check('canEnter gate free (DOT 7843697049)', viaGate.ok && viaGate.cost === 0
    && viaGate.gateCost === 0 && viaGate.pinCost === getField(F1).entryCost);
  check('canEnter gateId infers gate free', viaGateId.ok && viaGateId.via === 'gate'
    && viaGateId.cost === 0);
  check('canEnter default pin', canEnter(s, F1).via === 'pin');
  check('canEnter wrong gate mismatch',
    canEnter(s, F1, { via: 'gate', gateId: 'gate_act1_town' }).reason === 'gate_mismatch');
  check('canEnter pin with gateId invalid route',
    canEnter(s, F1, { via: 'pin', gateId: getField(F1).gateId }).reason === 'invalid_route');
  check('canEnter invalid via', canEnter(s, F1, { via: 'teleport' }).reason === 'invalid_via');
  check('canEnter unknown', canEnter(s, 'field_nope').reason === 'unknown_location');
  check('canEnter already there',
    canEnter(s, INITIAL_LOCATION_ID).reason === 'already_there');
  check('canEnter invalid state', canEnter(null, F1).reason === 'invalid_state'
    && canEnter({ bogus: 1 }, F1).reason === 'invalid_state');
  check('canEnter poor pin insufficient, gate still free',
    canEnter(fresh(1), F1).reason === 'insufficient_silver'
    && canEnter(fresh(0.25), F1, { via: 'gate' }).ok
    && canEnter(fresh(0.25), F1, { via: 'gate' }).cost === 0);
  check('canEnter basisId non-string invalid',
    canEnter(s, F1, { basisId: 42 }).reason === 'invalid_basis_id'
    && canEnter(s, F1, { basisId: {} }).reason === 'invalid_basis_id'
    && canEnter(s, F1, { basisId: '' }).reason === 'invalid_basis_id');
  check('canEnter basisId string ok', canEnter(s, F1, { basisId: 'quest:1' }).ok);
}

// ---- 잠긴 액트: gate/pin 교대 + basisId 문자열로도 불가, ID 미소모 ----
{
  let s = fresh();
  const before = clone(s);
  const attempts = [
    () => enterViaGate(s, F2, { entryId: 'try:1', basisId: 'boss-record:fake' }),
    () => enterViaPin(s, F2, { entryId: 'try:1', basisId: 'boss-record:fake' }),
    () => enterViaGate(s, 'town_act2_lut_gholein', { moveId: 'try:2' }),
    () => enterViaPin(s, 'town_act2_lut_gholein', { moveId: 'try:2' }),
    () => enterField(s, F2, { entryId: 'try:3' }),
    () => enterTown(s, 'town_act2_lut_gholein', { entryId: 'try:4' }),
  ];
  check('locked act alternating gate/pin all rejected',
    attempts.every((fn) => { const r = fn(); return !r.ok && r.reason === 'act_locked'; }));
  check('locked attempts charge nothing, state intact',
    eq(s, before) && attempts.every((fn) => eq(fn().state, before)));
  check('canEnter locked both routes',
    canEnter(s, F2, { via: 'gate', basisId: 'x:1' }).reason === 'act_locked'
    && canEnter(s, F2, { via: 'pin', basisId: 'x:1' }).reason === 'act_locked');
  // 해금 후 같은 entryId로 처음 진입하면 그때 1회만 차감
  s = recordBossDefeat(s, 'boss_andariel', { recordId: 'boss-record:andariel:1' }).state;
  const entered = enterViaPin(s, F2, { entryId: 'try:1', basisId: 'boss-record:andariel:1' });
  check('after unlock same entryId enters once', entered.ok && !entered.duplicate
    && entered.charged === getField(F2).entryCost);
  check('basisId recorded in ledger',
    entered.state.ledger.at(-1).basisId === 'boss-record:andariel:1');
  check('decimal silver preserved', entered.state.silver === 10000.25 - getField(F2).entryCost);
}

// ---- 진입 멱등성 entryId/moveId, JSON 재로드 ----
{
  let s = fresh();
  const r1 = enterField(s, F1, { entryId: 'e:1', moveId: 'm:1', via: 'gate' });
  check('enter via gate free, decimal preserved (DOT 7843697049)',
    r1.ok && r1.charged === 0 && r1.state.silver === 10000.25
    && r1.state.currentLocationId === F1
    && r1.state.ledger.at(-1).cost === 0);
  check('input state immutable', s.currentLocationId === INITIAL_LOCATION_ID
    && s.ledger.length === 0);
  const reloaded = deserializeTownFieldState(serializeTownFieldState(r1.state));
  check('reload round trip', eq(reloaded, r1.state));
  const dupEntry = enterField(reloaded, F1, { entryId: 'e:1' });
  const dupMove = enterField(reloaded, F1, { moveId: 'm:1' });
  const dupBoth = enterLocation(reloaded, F1, { entryId: 'e:1', moveId: 'm:1', via: 'pin' });
  check('duplicate entryId no charge', dupEntry.ok && dupEntry.duplicate && dupEntry.charged === 0);
  check('duplicate moveId no charge', dupMove.ok && dupMove.duplicate && dupMove.charged === 0);
  check('duplicate both ids via other route', dupBoth.ok && dupBoth.duplicate);
  check('duplicate keeps silver', dupEntry.state.silver === r1.state.silver);
  check('entryId reuse other destination conflict',
    enterField(reloaded, 'field_act1_dark_wood', { entryId: 'e:1' }).reason === 'entry_id_conflict');
  check('moveId reuse as entryId conflict',
    enterField(reloaded, 'field_act1_dark_wood', { entryId: 'm:1' }).reason === 'entry_id_conflict');
  check('mixed prior+new id conflict',
    enterField(reloaded, F1, { entryId: 'e:1', moveId: 'm:new' }).reason === 'entry_id_conflict');
  // 마을 복귀 후 재진입은 새 ID로 다시 차감
  s = enterTown(r1.state, INITIAL_LOCATION_ID, { entryId: 'e:2' }).state;
  check('return town free', s.silver === r1.state.silver);
  const r2 = enterField(s, F1, { entryId: 'e:3' }); // 기본 pin 직행
  check('re-enter via pin charges entryCost with new id',
    r2.ok && r2.charged === getField(F1).entryCost
    && r2.state.silver === 10000.25 - getField(F1).entryCost);
  check('visited recorded once', eq(r2.state.visitedLocationIds, [INITIAL_LOCATION_ID, F1]));
  check('auto entry id generated', (() => {
    const a = enterTown(r2.state, INITIAL_LOCATION_ID);
    const b = enterField(a.state, F1);
    return a.ok && b.ok && a.entryId !== b.entryId && roundTripOk(b.state);
  })());
  check('invalid entry ids rejected',
    enterField(fresh(), F1, { entryId: 7 }).reason === 'invalid_entry_id'
    && enterField(fresh(), F1, { moveId: '' }).reason === 'invalid_move_id'
    && enterField(fresh(), F1, { bogus: 1 }).reason === 'invalid_options');
  check('unknown field/town', enterField(fresh(), INITIAL_LOCATION_ID).reason === 'unknown_field'
    && enterTown(fresh(), F1).reason === 'unknown_town');
}

// ---- 보스 격파 / 액트 해금 ----
{
  let s = fresh();
  check('locked boss defeat rejected',
    recordBossDefeat(s, 'boss_duriel').reason === 'act_locked');
  const r = recordBossDefeat(s, 'boss_andariel', { recordId: 'rec:1' });
  check('boss defeat ok', r.ok && isBossDefeated(r.state, 'boss_andariel')
    && isActUnlocked(r.state, 2) === true && isActUnlocked(r.state, 3) === false);
  check('boss defeat duplicate no-op',
    recordBossDefeat(r.state, 'boss_andariel', { recordId: 'rec:2' }).duplicate === true);
  check('recordId reuse other boss conflict',
    recordBossDefeat(r.state, 'boss_duriel', { recordId: 'rec:1' }).reason === 'record_id_conflict');
  check('unknown boss', recordBossDefeat(s, 'boss_nope').reason === 'unknown_boss');
  s = r.state;
  for (const boss of ['boss_duriel', 'boss_mephisto', 'boss_diablo']) {
    s = recordBossDefeat(s, boss).state;
  }
  check('all acts unlocked after chain', [1, 2, 3, 4].every((a) => isActUnlocked(s, a)));
  check('full chain round trip', roundTripOk(s));
  check('act bosses data', ACT_BOSSES.length === 4);
}

// ---- 시드 RNG 결정론 ----
{
  const a = createSeededRng('seed-1'); const b = createSeededRng('seed-1');
  const seqA = [a(), a(), a()]; const seqB = [b.next(), b.next(), b.next()];
  check('seeded rng deterministic fn/{next}', eq(seqA, seqB)
    && seqA.every((v) => v >= 0 && v < 1));
  const c = createSeededRng(42); const d = createSeededRng(42);
  check('numeric seed deterministic', c() === d());
  check('different seeds differ', createSeededRng('x')() !== createSeededRng('y')());
  check('invalid seeds null', createSeededRng(NaN) === null
    && createSeededRng(Infinity) === null && createSeededRng('') === null
    && createSeededRng(null) === null && createSeededRng({}) === null);
}

// ---- 미니보스 스폰: 시스템 고정 ID + 처치 확인 후 보상 ----
{
  let s = enterField(fresh(), F1, { entryId: 'e:mb', via: 'gate' }).state;
  const silverBefore = s.silver;
  const canonical = getCanonicalSpawnId(s, F1, 'miniboss');
  check('canonical spawnId fixed to field+cooldown window',
    canonical === `miniboss:${F1}:w0`);
  const spawn = rollMinibossSpawn(s, F1, { rng: () => 0.1 });
  check('miniboss spawns under chance with canonical id', spawn.ok && spawn.spawned
    && spawn.spawnId === canonical
    && spawn.minibossId === getField(F1).miniboss.id && spawn.payout === 0);
  check('spawn does not pay yet', spawn.state.silver === silverBefore);
  check('spawn coords metadata', eq(spawn.coords, getField(F1).coords));
  let rngCalls = 0;
  const dup = rollMinibossSpawn(spawn.state, F1, {
    spawnId: canonical, rng: () => { rngCalls += 1; return 0.99; },
  });
  check('duplicate canonical spawnId no re-roll', dup.ok && dup.duplicate && dup.spawned
    && rngCalls === 0 && dup.roll === 0.1);
  check('arbitrary spawnId mismatch, rng untouched', (() => {
    let calls = 0;
    const r = rollMinibossSpawn(spawn.state, F1, {
      spawnId: 'mb-spawn:other', rng: () => { calls += 1; return 0; },
    });
    return !r.ok && r.reason === 'spawn_id_mismatch'
      && r.expectedSpawnId === canonical && calls === 0 && eq(r.state, spawn.state);
  })());
  // 처치 없이 청구하면 무지급, rewardId 미소모
  const early = claimMinibossReward(spawn.state, canonical, { rewardId: 'rw:1' });
  check('claim without defeat rejected no payout (DOT 7843697049)',
    !early.ok && early.reason === 'miniboss_not_defeated' && early.payout === 0
    && early.state.silver === silverBefore && eq(early.state, spawn.state));
  check('defeat requires combatId', !recordMinibossDefeat(spawn.state, canonical).ok
    && recordMinibossDefeat(spawn.state, canonical, {}).reason === 'invalid_combat_id'
    && recordMinibossDefeat(spawn.state, canonical, { combatId: 'c:1', minibossId: 'mb_nope' })
      .reason === 'miniboss_mismatch');
  const defeat = recordMinibossDefeat(spawn.state, canonical, {
    combatId: 'combat:1', minibossId: getField(F1).miniboss.id,
  });
  check('defeat recorded, no payout yet', defeat.ok && !defeat.duplicate
    && defeat.payout === 0 && defeat.state.silver === silverBefore
    && isMinibossDefeated(defeat.state, canonical));
  check('defeat duplicate idempotent', (() => {
    const r = recordMinibossDefeat(defeat.state, canonical, { combatId: 'combat:1' });
    return r.ok && r.duplicate && r.payout === 0 && eq(r.state, defeat.state);
  })());
  const claim = claimMinibossReward(defeat.state, canonical, { rewardId: 'rw:1' });
  check('miniboss reward paid once after defeat, same rewardId reusable', claim.ok
    && claim.payout === getField(F1).miniboss.rewardSilver
    && claim.state.silver === silverBefore + claim.payout);
  const reloaded = deserializeTownFieldState(serializeTownFieldState(claim.state));
  check('reward duplicate same rewardId after reload', (() => {
    const r = claimMinibossReward(reloaded, canonical, { rewardId: 'rw:1' });
    return r.ok && r.duplicate && r.payout === 0 && r.state.silver === claim.state.silver;
  })());
  check('reward again different rewardId blocked',
    claimMinibossReward(reloaded, canonical, { rewardId: 'rw:2' }).reason === 'already_rewarded');
  check('unknown spawn claim', claimMinibossReward(reloaded, 'nope:1').reason === 'unknown_spawn');
  s = claim.state;
  check('miniboss flow round trip', roundTripOk(s));
}
{
  // 굴림 실패(미스폰)도 같은 쿨다운 창에서는 다시 굴리지 않는다
  const base = enterField(fresh(), F1, { entryId: 'e:nospawn', via: 'gate' }).state;
  const noSpawn = rollMinibossSpawn(base, F1, { rng: () => 0.99 });
  check('roll over chance no spawn', noSpawn.ok && !noSpawn.spawned && noSpawn.rewardSilver === 0);
  check('claim not-spawned rejected',
    claimMinibossReward(noSpawn.state, noSpawn.spawnId).reason === 'not_spawned');
  check('defeat not-spawned rejected',
    recordMinibossDefeat(noSpawn.state, noSpawn.spawnId, { combatId: 'c:x' })
      .reason === 'not_spawned');
  let calls = 0;
  const again = rollMinibossSpawn(noSpawn.state, F1, {
    rng: () => { calls += 1; return 0; },
  });
  check('no re-roll fishing in same cooldown window',
    again.ok && again.duplicate && !again.spawned && calls === 0);
}
{
  // seed 결정론: 같은 seed+고정 spawnId는 같은 결과, seed 파생도 결정론
  const base = enterField(fresh(), F1, { entryId: 'e:seed' }).state;
  const a = rollMinibossSpawn(base, F1, { seed: 'abc' });
  const b = rollMinibossSpawn(base, F1, { seed: 'abc' });
  check('same seed same spawn roll', a.ok && a.roll === b.roll && a.spawned === b.spawned
    && a.spawnId === b.spawnId);
  const c = rollMinibossSpawn(base, F1);
  const d = rollMinibossSpawn(base, F1);
  check('derived seed deterministic', c.ok && c.roll === d.roll);
  const objRng = rollMinibossSpawn(base, F1, { rng: { next: () => 0 } });
  check('{next()} rng accepted', objRng.ok && objRng.spawned);
}
{
  // NaN/무효 RNG: 무지급·스폰 미소모·상태 무변경
  const base = enterField(fresh(), F1, { entryId: 'e:nan' }).state;
  const before = clone(base);
  const badRngs = [() => NaN, () => Infinity, () => -0.1, () => 1, () => '0.1',
    () => { throw new Error('boom'); }, 42, {}, { next: 1 }];
  check('invalid rng all rejected no payout', badRngs.every((rng) => {
    const r = rollMinibossSpawn(base, F1, { rng });
    return !r.ok && r.reason === 'invalid_rng' && r.payout === 0 && eq(r.state, before);
  }));
  check('invalid seed rejected',
    rollMinibossSpawn(base, F1, { seed: NaN }).reason === 'invalid_rng');
  check('rng+seed ambiguous rejected',
    rollMinibossSpawn(base, F1, { seed: 'x', rng: () => 0 }).reason === 'invalid_rng');
  const retry = rollMinibossSpawn(base, F1, { rng: () => 0 });
  check('spawn not consumed by invalid rng', retry.ok && retry.spawned && !retry.duplicate);
  check('spawn outside field rejected, rng untouched', (() => {
    let calls = 0;
    const r = rollMinibossSpawn(fresh(), F1, {
      rng: () => { calls += 1; return 0; },
    });
    return !r.ok && r.reason === 'not_in_field' && calls === 0;
  })());
  check('spawn in locked act rejected',
    rollMinibossSpawn(fresh(), F2).reason === 'act_locked');
}

// ---- 신단 스폰: 메타데이터만, sc_* 참조, 고정 ID, 보상 1회 ----
{
  let s = enterField(fresh(), F1, { entryId: 'e:sh', via: 'gate' }).state;
  const silverBefore = s.silver;
  const rolls = [0.1, 0.9];
  const spawn = rollShrineSpawn(s, F1, { rng: () => rolls.shift() });
  check('shrine spawns with sc_* reference and canonical id', spawn.ok && spawn.spawned
    && spawn.spawnId === `shrine:${F1}:w0`
    && /^sc_[a-z_]+$/.test(spawn.shrineId) && isShrineReferenceId(spawn.shrineId)
    && getField(F1).shrinePool.includes(spawn.shrineId));
  check('shrine metadata only, no effect fields', spawn.metadataOnly === true
    && spawn.effectOwner === 'O' && !('effect' in spawn) && !('buff' in spawn)
    && !('duration' in spawn) && spawn.payout === 0
    && spawn.state.silver === silverBefore);
  check('shrine pick deterministic from pickRoll',
    spawn.shrineId === getField(F1).shrinePool[2]);
  const dup = rollShrineSpawn(spawn.state, F1, { rng: () => 0.99 });
  check('shrine duplicate same window same metadata', dup.duplicate
    && dup.shrineId === spawn.shrineId && dup.roll === spawn.roll);
  check('shrine arbitrary spawnId mismatch',
    rollShrineSpawn(spawn.state, F1, { spawnId: 'sh:other', rng: () => 0 })
      .reason === 'spawn_id_mismatch');
  const claim = claimShrineReward(spawn.state, spawn.spawnId, { rewardId: 'sh-rw:1' });
  check('shrine reward paid once', claim.ok
    && claim.payout === getField(F1).shrineRewardSilver
    && claim.shrineId === spawn.shrineId && claim.metadataOnly === true);
  const reloaded = deserializeTownFieldState(serializeTownFieldState(claim.state));
  check('shrine reward duplicate after reload no payout', (() => {
    const r = claimShrineReward(reloaded, spawn.spawnId, { rewardId: 'sh-rw:1' });
    return r.ok && r.duplicate && r.payout === 0;
  })());
  check('shrine reward again blocked',
    claimShrineReward(reloaded, spawn.spawnId, { rewardId: 'sh-rw:2' }).reason === 'already_rewarded');
  check('shrine flow round trip', roundTripOk(claim.state));
  s = claim.state;
}
{
  const base = enterField(fresh(), F1, { entryId: 'e:shno', via: 'gate' }).state;
  const noSpawn = rollShrineSpawn(base, F1, {
    rng: (() => { const v = [0.99, 0]; return () => v.shift(); })(),
  });
  check('shrine no-spawn shrineId null', noSpawn.ok && !noSpawn.spawned
    && noSpawn.shrineId === null && noSpawn.rewardSilver === 0);
  check('claim no-spawn shrine rejected',
    claimShrineReward(noSpawn.state, noSpawn.spawnId).reason === 'not_spawned');
}
{
  // 신단 NaN RNG (첫/둘째 굴림 모두) 무지급·미소모
  const base = enterField(fresh(), F1, { entryId: 'e:shnan' }).state;
  const before = clone(base);
  check('shrine NaN first roll invalid', (() => {
    const r = rollShrineSpawn(base, F1, { rng: () => NaN });
    return !r.ok && r.reason === 'invalid_rng' && r.payout === 0 && eq(r.state, before);
  })());
  check('shrine NaN pick roll invalid', (() => {
    const v = [0.1, NaN];
    const r = rollShrineSpawn(base, F1, { rng: () => v.shift() });
    return !r.ok && r.reason === 'invalid_rng' && eq(r.state, before);
  })());
  const retry = rollShrineSpawn(base, F1, {
    rng: (() => { const v = [0, 0]; return () => v.shift(); })(),
  });
  check('shrine spawn reusable after NaN', retry.ok && retry.spawned);
  // seed 결정론
  const a = rollShrineSpawn(base, F1, { seed: 7 });
  const b = rollShrineSpawn(base, F1, { seed: 7 });
  check('shrine seed deterministic', a.ok && a.roll === b.roll && a.shrineId === b.shrineId);
}
{
  // rewardId 교대 사용 차단: 미니보스 보상 ID로 신단 보상 청구 불가
  let s = enterField(fresh(), F1, { entryId: 'e:cross', via: 'gate' }).state;
  const mb = rollMinibossSpawn(s, F1, { rng: () => 0 });
  s = mb.state;
  const sh = rollShrineSpawn(s, F1, {
    rng: (() => { const v = [0, 0]; return () => v.shift(); })(),
  });
  s = sh.state;
  s = recordMinibossDefeat(s, mb.spawnId, { combatId: 'x:combat' }).state;
  s = claimMinibossReward(s, mb.spawnId, { rewardId: 'x:rw' }).state;
  check('rewardId cross-claim conflict',
    claimShrineReward(s, sh.spawnId, { rewardId: 'x:rw' }).reason === 'reward_id_conflict');
  const okClaim = claimShrineReward(s, sh.spawnId, { rewardId: 'x:rw2' });
  check('shrine claim with fresh rewardId ok', okClaim.ok && okClaim.payout > 0);
  // 처치 후 필드를 떠나면 청구 불가, 돌아오면 1회 청구 가능
  let t = enterField(fresh(), F1, { entryId: 'e:leave', via: 'gate' }).state;
  const lv = rollMinibossSpawn(t, F1, { rng: () => 0 });
  t = recordMinibossDefeat(lv.state, lv.spawnId, { combatId: 'lv:combat' }).state;
  t = enterTown(t, INITIAL_LOCATION_ID, { entryId: 'e:leave2', via: 'gate' }).state;
  check('claim outside field rejected',
    claimMinibossReward(t, lv.spawnId).reason === 'not_in_field');
  t = enterField(t, F1, { entryId: 'e:leave3', via: 'gate' }).state;
  check('claim after return ok once', claimMinibossReward(t, lv.spawnId).ok);
}

// ---- 오염 입력 무예외 거부 / 위조 원장 거부 ----
{
  const good = enterField(fresh(), F1, { entryId: 'e:forge' }).state;
  const forged = [
    null, undefined, 42, 'x', [], { ...good, silver: NaN },
    { ...good, version: 1 }, { ...good, version: 99 }, { ...good, extra: 1 },
    { ...good, currentLocationId: 'town_act2_lut_gholein' },
    { ...good, visitedLocationIds: [INITIAL_LOCATION_ID] },
    { ...good, defeatedBosses: ['boss_andariel'] },
    { ...clone(good), ledger: [] },
    (() => { const c = clone(good); c.ledger[0].cost = 0; return c; })(), // pin 무료 위조
    (() => { // gate인데 5 차감 위조 (DOT 7843697049)
      const c = clone(good); c.ledger[0].via = 'gate';
      c.ledger[0].gateId = getField(F1).gateId; c.ledger[0].cost = 5; return c;
    })(),
    (() => { const c = clone(good); c.ledger[0].seq = 9; return c; })(),
    (() => { const c = clone(good); c.ledger[0].via = 'gate'; return c; })(),
    (() => {
      const c = clone(good);
      c.ledger.push({
        seq: 2, type: 'enter', locationId: F2, entryId: 'f:1', moveId: 'f:1',
        via: 'pin', cost: getField(F2).entryCost,
      });
      c.currentLocationId = F2;
      c.visitedLocationIds.push(F2);
      return c;
    })(),
    JSON.parse('{"__proto__":{"polluted":true}}'),
  ];
  check('contaminated states normalize null',
    forged.every((f) => normalizeTownFieldState(f) === null));
  check('contaminated ops no-throw reject', forged.every((f) => {
    try {
      return !enterField(f, F1).ok && !canEnter(f, F1).ok
        && !rollMinibossSpawn(f, F1).ok && !rollShrineSpawn(f, F1).ok
        && !claimMinibossReward(f, 'x:1').ok && !recordBossDefeat(f, 'boss_andariel').ok
        && !recordMinibossDefeat(f, 'x:1', { combatId: 'c:1' }).ok
        && getMapPins(f) === null;
    } catch { return false; }
  }));
  check('deserialize garbage null', deserializeTownFieldState('not json') === null
    && deserializeTownFieldState(null) === null
    && deserializeTownFieldState('{"version":1}') === null);
  check('serialize contaminated null', serializeTownFieldState({ bogus: 1 }) === null);
  // 보상 위조: 금액 부풀리기 / 중복 보상 원장
  let s = enterField(fresh(), F1, { entryId: 'e:forge2', via: 'gate' }).state;
  const fg = rollMinibossSpawn(s, F1, { rng: () => 0 });
  s = recordMinibossDefeat(fg.state, fg.spawnId, { combatId: 'fg:combat' }).state;
  // 처치 기록을 지운 보상 원장은 위조다
  const noDefeat = clone(s);
  noDefeat.ledger = noDefeat.ledger.filter((e) => e.type !== 'miniboss_defeat')
    .map((e, i) => ({ ...e, seq: i + 1 }));
  noDefeat.ledger.push({
    seq: noDefeat.ledger.length + 1, type: 'miniboss_reward', spawnId: fg.spawnId,
    fieldId: F1, minibossId: getField(F1).miniboss.id,
    rewardId: 'fg:rw', amount: getField(F1).miniboss.rewardSilver,
  });
  check('reward ledger without defeat rejected',
    normalizeTownFieldState(noDefeat) === null);
  const arbitrarySpawn = clone(fg.state);
  arbitrarySpawn.ledger.at(-1).spawnId = 'fg:arbitrary';
  check('arbitrary spawnId ledger rejected',
    normalizeTownFieldState(arbitrarySpawn) === null);
  s = claimMinibossReward(s, fg.spawnId, { rewardId: 'fg:rw' }).state;
  const inflated = clone(s);
  inflated.ledger.at(-1).amount = 999999;
  check('inflated reward ledger rejected', normalizeTownFieldState(inflated) === null);
  const dupReward = clone(s);
  dupReward.ledger.push({ ...dupReward.ledger.at(-1), seq: dupReward.ledger.length + 1, rewardId: 'fg:rw2' });
  check('duplicate reward ledger rejected', normalizeTownFieldState(dupReward) === null);
  const fakeSpawn = clone(s);
  fakeSpawn.ledger.find((e) => e.type === 'miniboss_spawn').roll = 0.99; // spawned=true와 모순
  check('spawn roll contradiction rejected', normalizeTownFieldState(fakeSpawn) === null);
}

// ---- 입력 불변성 (깊은 동결 입력) ----
{
  const deepFreeze = (v) => {
    if (v && typeof v === 'object') {
      Object.values(v).forEach(deepFreeze);
      Object.freeze(v);
    }
    return v;
  };
  const s = deepFreeze(enterField(fresh(), F1, { entryId: 'e:frozen' }).state);
  let okAll = true;
  try {
    okAll = canEnter(s, INITIAL_LOCATION_ID).ok
      && enterTown(s, INITIAL_LOCATION_ID, { entryId: 'e:frozen2' }).ok
      && rollMinibossSpawn(s, F1, { rng: () => 0 }).ok
      && rollShrineSpawn(s, F1, { seed: 'z' }).ok
      && recordBossDefeat(s, 'boss_andariel').ok;
  } catch { okAll = false; }
  check('frozen input not mutated, no throw', okAll);
}

// ---- DOT 7843697049 회귀: 무료 성문 + spawnId 3개 무전투 3회 지급 차단 ----
{
  // (1) 무료 성문으로 차가운 평원 직행: 5 은화 차감 없음, 소수 보존
  const start = fresh(100.25);
  const gate = enterViaGate(start, F1, { entryId: 'dot:gate' });
  check('DOT gate to cold plains free', gate.ok && gate.charged === 0
    && gate.state.silver === 100.25);
  const pin = enterViaPin(fresh(100.25), F1, { entryId: 'dot:pin' });
  check('DOT pin to cold plains charges 5', pin.ok && pin.charged === 5
    && pin.state.silver === 95.25);
  check('DOT gate free even with only decimal silver',
    enterViaGate(fresh(0.25), F1, { entryId: 'dot:poor' }).state.silver === 0.25);
  check('state version bumped for new ledger rules',
    gate.state.version === TOWN_FIELD_STATE_VERSION && TOWN_FIELD_STATE_VERSION === 2);

  // (2) 입장 1회 뒤 서로 다른 spawnId 3개: 스폰도, 무전투 보상도 없음
  let s = gate.state;
  const beforeLedger = s.ledger.length;
  let rngCalls = 0;
  const attempts = ['dot:spawn:1', 'dot:spawn:2', 'dot:spawn:3'].map((spawnId) => {
    const roll = rollMinibossSpawn(s, F1, {
      spawnId, rng: () => { rngCalls += 1; return 0; },
    });
    const claim = claimMinibossReward(s, spawnId, { rewardId: `dot:rw:${spawnId}` });
    return { roll, claim };
  });
  check('DOT three arbitrary spawnIds create no spawn, pay nothing',
    attempts.every(({ roll, claim }) => !roll.ok
      && roll.reason === 'spawn_id_mismatch' && !claim.ok && claim.payout === 0)
    && rngCalls === 0 && s.silver === 100.25 && s.ledger.length === beforeLedger);
  // 고정 ID로 스폰해도 처치 전 청구는 3번 다 무지급
  const spawn = rollMinibossSpawn(s, F1, { rng: () => 0 });
  s = spawn.state;
  const earlyClaims = [1, 2, 3].map((n) => claimMinibossReward(
    s, spawn.spawnId, { rewardId: `dot:early:${n}` },
  ));
  check('DOT three claims without combat pay nothing',
    spawn.spawned && earlyClaims.every((r) => !r.ok
      && r.reason === 'miniboss_not_defeated' && r.payout === 0)
    && s.silver === 100.25);
  // 실제 처치 확인 뒤에만 40 은화 1회
  s = recordMinibossDefeat(s, spawn.spawnId, { combatId: 'dot:combat:1' }).state;
  const paid = claimMinibossReward(s, spawn.spawnId, { rewardId: 'dot:early:1' });
  check('DOT reward 40 once after defeat', paid.ok && paid.payout === 40
    && paid.state.silver === 140.25);
  s = paid.state;
  check('DOT second claim after payout blocked',
    claimMinibossReward(s, spawn.spawnId, { rewardId: 'dot:rw:again' }).payout === 0
    && s.silver === 140.25);
  // 성문으로 나갔다 재입장해도 같은 쿨다운 창: 재굴림·재지급 없음
  s = enterTown(s, INITIAL_LOCATION_ID, { entryId: 'dot:out', via: 'gate' }).state;
  s = enterViaGate(s, F1, { entryId: 'dot:back' }).state;
  let reCalls = 0;
  const reRoll = rollMinibossSpawn(s, F1, {
    rng: () => { reCalls += 1; return 0; },
  });
  check('DOT re-entry same cooldown window no re-roll no re-pay',
    reRoll.ok && reRoll.duplicate && reRoll.spawnId === spawn.spawnId
    && reCalls === 0 && s.silver === 140.25
    && claimMinibossReward(s, spawn.spawnId, { rewardId: 'dot:rw:re' }).payout === 0);
  // 쿨다운 창은 액트 보스 격파로만 넘어가 새 고정 ID가 된다
  s = recordBossDefeat(s, 'boss_andariel', { recordId: 'dot:boss' }).state;
  const nextSpawn = rollMinibossSpawn(s, F1, { rng: () => 0 });
  check('DOT cooldown window advances on act boss defeat',
    nextSpawn.ok && !nextSpawn.duplicate
    && nextSpawn.spawnId === `miniboss:${F1}:w1` && nextSpawn.spawned);
  const nextPaidState = recordMinibossDefeat(
    nextSpawn.state, nextSpawn.spawnId, { combatId: 'dot:combat:2' },
  ).state;
  const nextPaid = claimMinibossReward(
    nextPaidState, nextSpawn.spawnId, { rewardId: 'dot:rw:w1' },
  );
  check('DOT next window reward after defeat', nextPaid.ok && nextPaid.payout === 40
    && nextPaid.state.silver === 180.25 && roundTripOk(nextPaid.state));
  check('DOT combatId reuse across spawns conflict',
    recordMinibossDefeat(nextPaid.state, spawn.spawnId, { combatId: 'dot:combat:2' })
      .reason === 'combat_id_conflict');
}

console.log(`\n${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
