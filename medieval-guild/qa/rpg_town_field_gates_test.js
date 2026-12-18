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
check('town entry free, field cost positive', TOWNS.every((t) => t.entryCost === 0)
  && FIELDS.every((f) => f.entryCost > 0));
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
  check('canEnter pin ok', viaPin.ok && viaPin.cost === getField(F1).entryCost);
  check('canEnter gate ok same cost', viaGate.ok && viaGate.cost === viaPin.cost);
  check('canEnter gateId infers gate', viaGateId.ok && viaGateId.via === 'gate');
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
  check('canEnter poor', canEnter(fresh(1), F1).reason === 'insufficient_silver');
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
  check('enter via gate charges once', r1.ok && r1.charged === getField(F1).entryCost
    && r1.state.currentLocationId === F1);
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
  const r2 = enterField(s, F1, { entryId: 'e:3' });
  check('re-enter charges again with new id', r2.ok && r2.charged === getField(F1).entryCost);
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

// ---- 미니보스 스폰 ----
{
  let s = enterField(fresh(), F1, { entryId: 'e:mb' }).state;
  const silverBefore = s.silver;
  const spawn = rollMinibossSpawn(s, F1, { spawnId: 'mb-spawn:1', rng: () => 0.1 });
  check('miniboss spawns under chance', spawn.ok && spawn.spawned
    && spawn.minibossId === getField(F1).miniboss.id && spawn.payout === 0);
  check('spawn does not pay yet', spawn.state.silver === silverBefore);
  check('spawn coords metadata', eq(spawn.coords, getField(F1).coords));
  let rngCalls = 0;
  const dup = rollMinibossSpawn(spawn.state, F1, {
    spawnId: 'mb-spawn:1', rng: () => { rngCalls += 1; return 0.99; },
  });
  check('duplicate spawnId no re-roll', dup.ok && dup.duplicate && dup.spawned
    && rngCalls === 0 && dup.roll === 0.1);
  check('spawnId conflict other field',
    rollMinibossSpawn(spawn.state, 'field_act1_dark_wood', { spawnId: 'mb-spawn:1' })
      .reason === 'spawn_id_conflict');
  const noSpawn = rollMinibossSpawn(spawn.state, F1, { spawnId: 'mb-spawn:2', rng: () => 0.99 });
  check('roll over chance no spawn', noSpawn.ok && !noSpawn.spawned && noSpawn.rewardSilver === 0);
  check('claim not-spawned rejected',
    claimMinibossReward(noSpawn.state, 'mb-spawn:2').reason === 'not_spawned');
  // 보상 1회
  const claim = claimMinibossReward(noSpawn.state, 'mb-spawn:1', { rewardId: 'rw:1' });
  check('miniboss reward paid once', claim.ok
    && claim.payout === getField(F1).miniboss.rewardSilver
    && claim.state.silver === silverBefore + claim.payout);
  const reloaded = deserializeTownFieldState(serializeTownFieldState(claim.state));
  check('reward duplicate same rewardId after reload', (() => {
    const r = claimMinibossReward(reloaded, 'mb-spawn:1', { rewardId: 'rw:1' });
    return r.ok && r.duplicate && r.payout === 0 && r.state.silver === claim.state.silver;
  })());
  check('reward again different rewardId blocked',
    claimMinibossReward(reloaded, 'mb-spawn:1', { rewardId: 'rw:2' }).reason === 'already_rewarded');
  check('unknown spawn claim', claimMinibossReward(reloaded, 'nope:1').reason === 'unknown_spawn');
  s = claim.state;
  check('miniboss flow round trip', roundTripOk(s));
}
{
  // seed 결정론: 같은 seed+spawnId는 같은 결과, seed 파생도 결정론
  const base = enterField(fresh(), F1, { entryId: 'e:seed' }).state;
  const a = rollMinibossSpawn(base, F1, { spawnId: 's:1', seed: 'abc' });
  const b = rollMinibossSpawn(base, F1, { spawnId: 's:1', seed: 'abc' });
  check('same seed same spawn roll', a.roll === b.roll && a.spawned === b.spawned);
  const c = rollMinibossSpawn(base, F1, { spawnId: 'derived:1' });
  const d = rollMinibossSpawn(base, F1, { spawnId: 'derived:1' });
  check('derived seed deterministic', c.roll === d.roll);
  const objRng = rollMinibossSpawn(base, F1, { spawnId: 's:2', rng: { next: () => 0 } });
  check('{next()} rng accepted', objRng.ok && objRng.spawned);
}
{
  // NaN/무효 RNG: 무지급·spawnId 미소모·상태 무변경
  const base = enterField(fresh(), F1, { entryId: 'e:nan' }).state;
  const before = clone(base);
  const badRngs = [() => NaN, () => Infinity, () => -0.1, () => 1, () => '0.1',
    () => { throw new Error('boom'); }, 42, {}, { next: 1 }];
  check('invalid rng all rejected no payout', badRngs.every((rng) => {
    const r = rollMinibossSpawn(base, F1, { spawnId: 'nan:1', rng });
    return !r.ok && r.reason === 'invalid_rng' && r.payout === 0 && eq(r.state, before);
  }));
  check('invalid seed rejected',
    rollMinibossSpawn(base, F1, { spawnId: 'nan:1', seed: NaN }).reason === 'invalid_rng');
  check('rng+seed ambiguous rejected',
    rollMinibossSpawn(base, F1, { spawnId: 'nan:1', seed: 'x', rng: () => 0 })
      .reason === 'invalid_rng');
  const retry = rollMinibossSpawn(base, F1, { spawnId: 'nan:1', rng: () => 0 });
  check('spawnId not consumed by invalid rng', retry.ok && retry.spawned && !retry.duplicate);
  check('spawn outside field rejected, rng untouched', (() => {
    let calls = 0;
    const r = rollMinibossSpawn(fresh(), F1, {
      spawnId: 'out:1', rng: () => { calls += 1; return 0; },
    });
    return !r.ok && r.reason === 'not_in_field' && calls === 0;
  })());
  check('spawn in locked act rejected',
    rollMinibossSpawn(fresh(), F2, { spawnId: 'out:2' }).reason === 'act_locked');
}

// ---- 신단 스폰: 메타데이터만, sc_* 참조, 보상 1회 ----
{
  let s = enterField(fresh(), F1, { entryId: 'e:sh' }).state;
  const silverBefore = s.silver;
  const rolls = [0.1, 0.9];
  const spawn = rollShrineSpawn(s, F1, { spawnId: 'sh:1', rng: () => rolls.shift() });
  check('shrine spawns with sc_* reference', spawn.ok && spawn.spawned
    && /^sc_[a-z_]+$/.test(spawn.shrineId) && isShrineReferenceId(spawn.shrineId)
    && getField(F1).shrinePool.includes(spawn.shrineId));
  check('shrine metadata only, no effect fields', spawn.metadataOnly === true
    && spawn.effectOwner === 'O' && !('effect' in spawn) && !('buff' in spawn)
    && !('duration' in spawn) && spawn.payout === 0
    && spawn.state.silver === silverBefore);
  check('shrine pick deterministic from pickRoll',
    spawn.shrineId === getField(F1).shrinePool[2]);
  const dup = rollShrineSpawn(spawn.state, F1, { spawnId: 'sh:1', rng: () => 0.99 });
  check('shrine duplicate spawnId same metadata', dup.duplicate
    && dup.shrineId === spawn.shrineId && dup.roll === spawn.roll);
  const noSpawn = rollShrineSpawn(spawn.state, F1, {
    spawnId: 'sh:2', rng: (() => { const v = [0.99, 0]; return () => v.shift(); })(),
  });
  check('shrine no-spawn shrineId null', noSpawn.ok && !noSpawn.spawned
    && noSpawn.shrineId === null && noSpawn.rewardSilver === 0);
  check('claim no-spawn shrine rejected',
    claimShrineReward(noSpawn.state, 'sh:2').reason === 'not_spawned');
  const claim = claimShrineReward(noSpawn.state, 'sh:1', { rewardId: 'sh-rw:1' });
  check('shrine reward paid once', claim.ok
    && claim.payout === getField(F1).shrineRewardSilver
    && claim.shrineId === spawn.shrineId && claim.metadataOnly === true);
  const reloaded = deserializeTownFieldState(serializeTownFieldState(claim.state));
  check('shrine reward duplicate after reload no payout', (() => {
    const r = claimShrineReward(reloaded, 'sh:1', { rewardId: 'sh-rw:1' });
    return r.ok && r.duplicate && r.payout === 0;
  })());
  check('shrine reward again blocked',
    claimShrineReward(reloaded, 'sh:1', { rewardId: 'sh-rw:2' }).reason === 'already_rewarded');
  check('shrine flow round trip', roundTripOk(claim.state));
  s = claim.state;
}
{
  // 신단 NaN RNG (첫/둘째 굴림 모두) 무지급·미소모
  const base = enterField(fresh(), F1, { entryId: 'e:shnan' }).state;
  const before = clone(base);
  check('shrine NaN first roll invalid', (() => {
    const r = rollShrineSpawn(base, F1, { spawnId: 'shnan:1', rng: () => NaN });
    return !r.ok && r.reason === 'invalid_rng' && r.payout === 0 && eq(r.state, before);
  })());
  check('shrine NaN pick roll invalid', (() => {
    const v = [0.1, NaN];
    const r = rollShrineSpawn(base, F1, { spawnId: 'shnan:1', rng: () => v.shift() });
    return !r.ok && r.reason === 'invalid_rng' && eq(r.state, before);
  })());
  const retry = rollShrineSpawn(base, F1, {
    spawnId: 'shnan:1', rng: (() => { const v = [0, 0]; return () => v.shift(); })(),
  });
  check('shrine spawnId reusable after NaN', retry.ok && retry.spawned);
  // seed 결정론
  const a = rollShrineSpawn(base, F1, { spawnId: 'shseed:1', seed: 7 });
  const b = rollShrineSpawn(base, F1, { spawnId: 'shseed:1', seed: 7 });
  check('shrine seed deterministic', a.roll === b.roll && a.shrineId === b.shrineId);
}
{
  // rewardId 교대 사용 차단: 미니보스 보상 ID로 신단 보상 청구 불가
  let s = enterField(fresh(), F1, { entryId: 'e:cross' }).state;
  s = rollMinibossSpawn(s, F1, { spawnId: 'x:mb', rng: () => 0 }).state;
  s = rollShrineSpawn(s, F1, {
    spawnId: 'x:sh', rng: (() => { const v = [0, 0]; return () => v.shift(); })(),
  }).state;
  s = claimMinibossReward(s, 'x:mb', { rewardId: 'x:rw' }).state;
  check('rewardId cross-claim conflict',
    claimShrineReward(s, 'x:sh', { rewardId: 'x:rw' }).reason === 'reward_id_conflict');
  const okClaim = claimShrineReward(s, 'x:sh', { rewardId: 'x:rw2' });
  check('shrine claim with fresh rewardId ok', okClaim.ok && okClaim.payout > 0);
  // 필드를 떠나면 청구 불가, 돌아오면 1회 청구 가능
  let t = enterField(fresh(), F1, { entryId: 'e:leave' }).state;
  t = rollMinibossSpawn(t, F1, { spawnId: 'lv:1', rng: () => 0 }).state;
  t = enterTown(t, INITIAL_LOCATION_ID, { entryId: 'e:leave2' }).state;
  check('claim outside field rejected',
    claimMinibossReward(t, 'lv:1').reason === 'not_in_field');
  t = enterField(t, F1, { entryId: 'e:leave3' }).state;
  check('claim after return ok once', claimMinibossReward(t, 'lv:1').ok);
}

// ---- 오염 입력 무예외 거부 / 위조 원장 거부 ----
{
  const good = enterField(fresh(), F1, { entryId: 'e:forge' }).state;
  const forged = [
    null, undefined, 42, 'x', [], { ...good, silver: NaN },
    { ...good, version: 2 }, { ...good, extra: 1 },
    { ...good, currentLocationId: 'town_act2_lut_gholein' },
    { ...good, visitedLocationIds: [INITIAL_LOCATION_ID] },
    { ...good, defeatedBosses: ['boss_andariel'] },
    { ...clone(good), ledger: [] },
    (() => { const c = clone(good); c.ledger[0].cost = 0; return c; })(),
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
        && getMapPins(f) === null;
    } catch { return false; }
  }));
  check('deserialize garbage null', deserializeTownFieldState('not json') === null
    && deserializeTownFieldState(null) === null
    && deserializeTownFieldState('{"version":1}') === null);
  check('serialize contaminated null', serializeTownFieldState({ bogus: 1 }) === null);
  // 보상 위조: 금액 부풀리기 / 중복 보상 원장
  let s = enterField(fresh(), F1, { entryId: 'e:forge2' }).state;
  s = rollMinibossSpawn(s, F1, { spawnId: 'fg:1', rng: () => 0 }).state;
  s = claimMinibossReward(s, 'fg:1', { rewardId: 'fg:rw' }).state;
  const inflated = clone(s);
  inflated.ledger.at(-1).amount = 999999;
  check('inflated reward ledger rejected', normalizeTownFieldState(inflated) === null);
  const dupReward = clone(s);
  dupReward.ledger.push({ ...dupReward.ledger.at(-1), seq: dupReward.ledger.length + 1, rewardId: 'fg:rw2' });
  check('duplicate reward ledger rejected', normalizeTownFieldState(dupReward) === null);
  const fakeSpawn = clone(s);
  fakeSpawn.ledger[1].roll = 0.99; // spawned=true와 모순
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
      && rollMinibossSpawn(s, F1, { spawnId: 'fz:1', rng: () => 0 }).ok
      && rollShrineSpawn(s, F1, { spawnId: 'fz:2', seed: 'z' }).ok
      && recordBossDefeat(s, 'boss_andariel').ok;
  } catch { okAll = false; }
  check('frozen input not mutated, no throw', okAll);
}

console.log(`\n${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
