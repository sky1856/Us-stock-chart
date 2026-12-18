// act_waypoints_relics.js 단위 테스트 (MUSE, M 모듈) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_act_waypoints_relics_test.js
import {
  ACTS, WAYPOINTS, ACT_BOSSES, RELIC_RECIPES, EXCLUDED_RELIC_IDS,
  INITIAL_WAYPOINT_ID,
  getWaypoint, getActBoss, getRelicRecipe, isExcludedRelic,
  formatSilverDisplay,
  createActWaypointState, normalizeActWaypointState,
  serializeActWaypointState, deserializeActWaypointState,
  isActUnlocked, isWaypointUnlocked, isBossDefeated, isRelicAssembled,
  getActProgress, canEnter, canUnlockWaypoint, canAssembleRelic,
  unlockWaypoint, travelToWaypoint, assembleRelic, recordBossDefeat,
} from '../src/rpg/act_waypoints_relics.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const clone = (v) => JSON.parse(JSON.stringify(v));
const wp = (id) => getWaypoint(id);
const roundTripOk = (s) => normalizeActWaypointState(s) !== null
  && eq(deserializeActWaypointState(serializeActWaypointState(s)), s);

const ALL_PARTS = RELIC_RECIPES.flatMap((r) => r.parts);
const fullInventory = () => Object.fromEntries(ALL_PARTS.map((id) => [id, 2]));
const fresh = (silver = 10000.25) => createActWaypointState({
  silver, inventory: fullInventory(),
});
// 1막 보스 격파 → 2막 마을 해금(보스 기록 id를 근거로 연결)까지 진행한 상태
const act2Open = () => {
  let s = fresh();
  s = recordBossDefeat(s, 'boss_andariel', { recordId: 'boss-record:andariel:1' }).state;
  s = unlockWaypoint(s, 'act2_lut_gholein', { basisId: 'boss-record:andariel:1' }).state;
  return s;
};

// 데이터 무결성
check('acts 1-4', ACTS.length === 4 && eq(ACTS.map((a) => a.act), [1, 2, 3, 4]));
check('waypoints unique ids', new Set(WAYPOINTS.map((w) => w.id)).size === WAYPOINTS.length);
check('waypoints cover all acts',
  [1, 2, 3, 4].every((act) => WAYPOINTS.some((w) => w.act === act)));
check('waypoint costs nonnegative integers', WAYPOINTS.every(
  (w) => Number.isSafeInteger(w.unlockCost) && w.unlockCost >= 0
    && Number.isSafeInteger(w.travelCost) && w.travelCost >= 0,
));
check('bosses 4 one per act', ACT_BOSSES.length === 4
  && eq(ACT_BOSSES.map((b) => b.act), [1, 2, 3, 4]));
check('act chain requires prev boss', ACTS[0].requiredBossId === null
  && ACTS[1].requiredBossId === 'boss_andariel'
  && ACTS[2].requiredBossId === 'boss_duriel'
  && ACTS[3].requiredBossId === 'boss_mephisto');
check('horadric recipe act2 parts', (() => {
  const r = getRelicRecipe('horadric_staff');
  return r.act === 2 && eq([...r.parts], ['amulet_of_the_viper', 'staff_of_kings']);
})());
check('khalim recipe act3 parts', (() => {
  const r = getRelicRecipe('khalims_flail');
  return r.act === 3 && eq([...r.parts],
    ['khalims_flail_part', 'khalims_eye', 'khalims_brain', 'khalims_heart']);
})());
check('hellfire excluded (K module)', EXCLUDED_RELIC_IDS.includes('hellfire_torch')
  && isExcludedRelic('hellfire_torch') && !isExcludedRelic('horadric_staff')
  && getRelicRecipe('hellfire_torch') === null);
check('getters unknown null', getWaypoint('nope') === null && getWaypoint(42) === null
  && getActBoss('nope') === null && getRelicRecipe(null) === null);

// 생성·소수 은화 보존·초기 해금
{
  const s = fresh();
  check('create ok decimal silver', s !== null && s.silver === 10000.25);
  check('initial waypoint unlocked+current',
    s.currentWaypointId === INITIAL_WAYPOINT_ID
    && eq(s.unlockedWaypoints, [INITIAL_WAYPOINT_ID]));
  check('initial ledger entry', s.ledger.length === 1
    && s.ledger[0].type === 'unlock_waypoint' && s.ledger[0].cost === 0);
  check('create default', createActWaypointState().silver === 0
    && roundTripOk(createActWaypointState()));
  check('create invalid silver', createActWaypointState({ silver: NaN }) === null
    && createActWaypointState({ silver: -1 }) === null
    && createActWaypointState({ silver: Infinity }) === null
    && createActWaypointState({ silver: '100' }) === null);
  check('create invalid inventory', createActWaypointState({ inventory: { a: -1 } }) === null
    && createActWaypointState({ inventory: { a: 1.5 } }) === null
    && createActWaypointState({ inventory: { a: NaN } }) === null);
  check('create polluted', createActWaypointState(
    JSON.parse('{"inventory":{"__proto__":1}}'),
  ) === null);
  check('create forged relic inventory', createActWaypointState(
    { inventory: { horadric_staff: 1 } },
  ) === null);
}

// 정수 은화 표기 헬퍼 (표시 전용)
check('format silver integer floor', formatSilverDisplay(123.99) === '123'
  && formatSilverDisplay(0) === '0' && formatSilverDisplay(10000.25) === '10000');
check('format silver invalid null', formatSilverDisplay(NaN) === null
  && formatSilverDisplay(-1) === null && formatSilverDisplay(Infinity) === null
  && formatSilverDisplay('12') === null && formatSilverDisplay(undefined) === null);

// 단일 진입 판정 canEnter: 잠긴 핀·잠긴 액트·이미 있는 곳 (DOT #126)
{
  const s = fresh();
  check('canEnter current already_there',
    canEnter(s, INITIAL_WAYPOINT_ID).reason === 'already_there');
  check('canEnter locked waypoint pin rejected',
    canEnter(s, 'act1_cold_plains').ok === false
    && canEnter(s, 'act1_cold_plains').reason === 'waypoint_locked'
    && canEnter(s, 'act1_cold_plains').cost === wp('act1_cold_plains').travelCost);
  check('canEnter locked act pin rejected',
    canEnter(s, 'act2_lut_gholein').reason === 'act_locked'
    && canEnter(s, 'act4_river_of_flame').reason === 'act_locked');
  check('canEnter unknown/invalid', canEnter(s, 'nope').reason === 'unknown_waypoint'
    && canEnter(null, 'act1_cold_plains').reason === 'invalid_state'
    && canEnter(s, 42).reason === 'unknown_waypoint');
  check('isActUnlocked', isActUnlocked(s, 1) === true && isActUnlocked(s, 2) === false
    && isActUnlocked(s, 9) === null && isActUnlocked(null, 1) === null);
}

// 해금: 비용 1회 차감+플래그+원장 원자적, 입력 무변경, 재해금 무차감
{
  const s0 = fresh();
  const before = clone(s0);
  check('canUnlock ok', canUnlockWaypoint(s0, 'act1_cold_plains').ok
    && canUnlockWaypoint(s0, 'act1_cold_plains').cost === 20);
  const r = unlockWaypoint(s0, 'act1_cold_plains', { basisId: 'quest-record:cold-plains' });
  check('unlock ok charged once', r.ok && r.charged === 20
    && r.state.silver === 10000.25 - 20);
  check('unlock flag+ledger+basis', isWaypointUnlocked(r.state, 'act1_cold_plains')
    && r.state.ledger.at(-1).type === 'unlock_waypoint'
    && r.state.ledger.at(-1).basisId === 'quest-record:cold-plains'
    && r.state.ledger.at(-1).cost === 20);
  check('unlock input unchanged', eq(s0, before));
  check('unlock roundtrip', roundTripOk(r.state));
  const r2 = unlockWaypoint(r.state, 'act1_cold_plains',
    { basisId: 'quest-record:cold-plains' });
  check('re-unlock no double charge', !r2.ok && r2.reason === 'already_unlocked'
    && eq(r2.state, r.state) && r2.state.silver === r.state.silver);
  check('canUnlock after false',
    canUnlockWaypoint(r.state, 'act1_cold_plains').reason === 'already_unlocked');
  check('re-unlock initial no charge',
    unlockWaypoint(s0, INITIAL_WAYPOINT_ID).reason === 'already_unlocked');
}

// 해금 반례: 잠긴 액트·잔액 부족·오염 basis 무차감 거부
{
  const s = fresh();
  const lockedAct = unlockWaypoint(s, 'act2_dry_hills');
  check('unlock in locked act rejected no charge', !lockedAct.ok
    && lockedAct.reason === 'act_locked' && eq(lockedAct.state, s));
  const poor = fresh(10.5);
  const r = unlockWaypoint(poor, 'act1_cold_plains');
  check('unlock insufficient no charge', !r.ok && r.reason === 'insufficient_silver'
    && eq(r.state, poor) && r.state.silver === 10.5);
  check('unlock exact balance ok', (() => {
    const exact = unlockWaypoint(fresh(20), 'act1_cold_plains');
    return exact.ok && exact.state.silver === 0;
  })());
  check('unlock invalid basis', unlockWaypoint(s, 'act1_cold_plains', { basisId: '' })
    .reason === 'invalid_basis_id'
    && unlockWaypoint(s, 'act1_cold_plains', { basisId: 7 }).reason === 'invalid_basis_id'
    && unlockWaypoint(s, 'act1_cold_plains', 'x').reason === 'invalid_options'
    && unlockWaypoint(s, 'nope').reason === 'unknown_waypoint');
}

// 이동: canEnter와 같은 판정, 소수 정밀도 그대로 차감
{
  let s = unlockWaypoint(fresh(), 'act1_cold_plains').state; // silver 9980.25
  const before = clone(s);
  check('canEnter unlocked ok', canEnter(s, 'act1_cold_plains').ok
    && canEnter(s, 'act1_cold_plains').cost === 5);
  const r = travelToWaypoint(s, 'act1_cold_plains', { moveId: 'move-1' });
  check('travel ok charged', r.ok && !r.duplicate && r.charged === 5
    && r.state.silver === 9980.25 - 5
    && r.state.currentWaypointId === 'act1_cold_plains');
  check('travel ledger', r.state.ledger.at(-1).type === 'travel'
    && r.state.ledger.at(-1).moveId === 'move-1'
    && r.state.ledger.at(-1).cost === 5);
  check('travel input unchanged', eq(s, before));
  check('travel roundtrip', roundTripOk(r.state));
  // 소수 잔액 정밀도: round6 적용 없이 그대로 뺀다
  s = unlockWaypoint(fresh(100.123456789), 'act1_cold_plains').state;
  const precise = travelToWaypoint(s, 'act1_cold_plains', { moveId: 'move-precise' });
  check('travel decimal precision preserved',
    precise.ok && precise.state.silver === 100.123456789 - 20 - 5
    && precise.state.silver !== Math.round(precise.state.silver * 1e6) / 1e6);
  check('display integer only', formatSilverDisplay(precise.state.silver) === '75');
}

// 이동 멱등성: 같은 moveId 재전송·재접속(JSON 재로드) 무차감 (DOT)
{
  let s = unlockWaypoint(fresh(), 'act1_cold_plains').state;
  s = travelToWaypoint(s, 'act1_cold_plains', { moveId: 'move-reconnect' }).state;
  const silverAfter = s.silver;
  const dup = travelToWaypoint(s, 'act1_cold_plains', { moveId: 'move-reconnect' });
  check('same moveId idempotent', dup.ok && dup.duplicate && dup.charged === 0
    && eq(dup.state, s) && dup.state.silver === silverAfter);
  const loaded = deserializeActWaypointState(serializeActWaypointState(s));
  const dupLoaded = travelToWaypoint(loaded, 'act1_cold_plains',
    { moveId: 'move-reconnect' });
  check('reloaded same moveId idempotent', dupLoaded.ok && dupLoaded.duplicate
    && dupLoaded.charged === 0 && eq(dupLoaded.state, s));
  // 다른 곳으로 이동한 뒤 옛 moveId 재전송도 무차감·위치 무변경
  let s2 = unlockWaypoint(s, 'act1_dark_wood').state;
  s2 = travelToWaypoint(s2, 'act1_dark_wood', { moveId: 'move-2' }).state;
  const replay = travelToWaypoint(s2, 'act1_cold_plains', { moveId: 'move-reconnect' });
  check('old moveId replay no charge no move', replay.ok && replay.duplicate
    && replay.state.currentWaypointId === 'act1_dark_wood'
    && replay.state.silver === s2.silver);
  check('moveId other destination conflict',
    travelToWaypoint(s2, 'act1_dark_wood', { moveId: 'move-reconnect' }).reason
      === 'move_id_conflict');
  check('moveId different cost conflict',
    travelToWaypoint(s, 'act1_cold_plains', { moveId: 'move-reconnect', cost: 99 }).reason
      === 'move_id_conflict');
}

// 잠긴 핀 반복 클릭: 차감 0 + moveId 미소모 → 해금 후 같은 moveId 1회만 차감
{
  const s0 = fresh();
  for (let i = 0; i < 3; i += 1) {
    const click = travelToWaypoint(s0, 'act1_cold_plains', { moveId: 'pin-click-1' });
    check('locked pin click no charge', !click.ok
      && click.reason === 'waypoint_locked' && eq(click.state, s0));
  }
  const lockedActClick = travelToWaypoint(s0, 'act2_lut_gholein', { moveId: 'pin-click-2' });
  check('locked act pin click no charge', !lockedActClick.ok
    && lockedActClick.reason === 'act_locked' && eq(lockedActClick.state, s0));
  const s1 = unlockWaypoint(s0, 'act1_cold_plains').state;
  const first = travelToWaypoint(s1, 'act1_cold_plains', { moveId: 'pin-click-1' });
  check('same moveId after unlock charged once', first.ok && !first.duplicate
    && first.charged === 5 && first.state.silver === s1.silver - 5);
  const again = travelToWaypoint(first.state, 'act1_cold_plains',
    { moveId: 'pin-click-1' });
  check('and retransmit free', again.ok && again.duplicate && again.charged === 0);
}

// 이동 반례: 잔액 부족·NaN/음수 비용·이미 있는 곳 무차감, moveId 미소모
{
  let poor = unlockWaypoint(fresh(24.5), 'act1_cold_plains').state; // silver 4.5 < 5
  const r = travelToWaypoint(poor, 'act1_cold_plains', { moveId: 'move-poor' });
  check('travel insufficient no charge', !r.ok && r.reason === 'insufficient_silver'
    && eq(r.state, poor));
  check('canEnter insufficient matches travel',
    canEnter(poor, 'act1_cold_plains').reason === 'insufficient_silver');

  const s = unlockWaypoint(fresh(), 'act1_cold_plains').state;
  for (const badCost of [NaN, -1, Infinity, '5', null, 4]) {
    const bad = travelToWaypoint(s, 'act1_cold_plains',
      { moveId: 'move-bad-cost', cost: badCost });
    check('invalid cost no charge', !bad.ok && bad.reason === 'invalid_cost'
      && eq(bad.state, s));
    check('canEnter invalid cost matches',
      canEnter(s, 'act1_cold_plains', { cost: badCost }).reason === 'invalid_cost');
  }
  const retry = travelToWaypoint(s, 'act1_cold_plains', { moveId: 'move-bad-cost' });
  check('moveId not consumed by invalid cost', retry.ok && retry.charged === 5);
  const surcharge = travelToWaypoint(
    unlockWaypoint(fresh(), 'act1_dark_wood').state,
    'act1_dark_wood', { moveId: 'move-surcharge', cost: 12.5 },
  );
  check('dynamic cost above base charged exactly', surcharge.ok
    && surcharge.charged === 12.5
    && surcharge.state.silver === 10000.25 - 40 - 12.5);
  check('travel already there no charge', (() => {
    const there = travelToWaypoint(retry.state, 'act1_cold_plains',
      { moveId: 'move-there' });
    return !there.ok && there.reason === 'already_there' && eq(there.state, retry.state);
  })());
  check('travel invalid moveId/options',
    travelToWaypoint(s, 'act1_cold_plains', { moveId: '' }).reason === 'invalid_move_id'
    && travelToWaypoint(s, 'act1_cold_plains', { moveId: 7 }).reason === 'invalid_move_id'
    && travelToWaypoint(s, 'act1_cold_plains', 'x').reason === 'invalid_options'
    && travelToWaypoint(s, 'nope').reason === 'unknown_waypoint');
  // moveId 생략: 결정론 자동 ID, 명시 ID 점유 후보 건너뜀
  const auto1 = travelToWaypoint(s, 'act1_cold_plains');
  check('auto moveId deterministic', auto1.ok && auto1.moveId === 'move:1');
  let sAuto = unlockWaypoint(fresh(), 'act1_cold_plains').state;
  sAuto = travelToWaypoint(sAuto, 'act1_cold_plains', { moveId: 'move:2' }).state;
  sAuto = unlockWaypoint(sAuto, 'act1_dark_wood').state;
  const auto2 = travelToWaypoint(sAuto, 'act1_dark_wood');
  check('auto moveId skips occupied', auto2.ok && auto2.moveId === 'move:3'
    && roundTripOk(auto2.state));
}

// 액트 보스 격파: 1회 기록·중복 무영향·다음 액트 해금 근거 연결 (#122)
{
  const s0 = fresh();
  check('boss in locked act rejected',
    recordBossDefeat(s0, 'boss_duriel').reason === 'act_locked');
  const r = recordBossDefeat(s0, 'boss_andariel',
    { recordId: 'boss-record:andariel:1' });
  check('boss defeat recorded', r.ok && !r.duplicate
    && isBossDefeated(r.state, 'boss_andariel')
    && r.state.ledger.at(-1).type === 'boss_defeat'
    && r.state.ledger.at(-1).recordId === 'boss-record:andariel:1');
  check('act2 unlocked after boss', isActUnlocked(r.state, 2) === true
    && isActUnlocked(r.state, 3) === false);
  const dupSame = recordBossDefeat(r.state, 'boss_andariel',
    { recordId: 'boss-record:andariel:1' });
  check('duplicate defeat same record no effect', dupSame.ok && dupSame.duplicate
    && eq(dupSame.state, r.state));
  const dupNew = recordBossDefeat(r.state, 'boss_andariel',
    { recordId: 'boss-record:andariel:2' });
  check('duplicate defeat new record no effect', dupNew.ok && dupNew.duplicate
    && eq(dupNew.state, r.state)
    && dupNew.state.defeatedBosses.length === 1);
  check('recordId other boss conflict',
    recordBossDefeat(r.state, 'boss_duriel',
      { recordId: 'boss-record:andariel:1' }).reason === 'record_id_conflict');
  check('boss invalid inputs',
    recordBossDefeat(r.state, 'nope').reason === 'unknown_boss'
    && recordBossDefeat(r.state, 'boss_duriel', { recordId: '' }).reason
      === 'invalid_record_id'
    && recordBossDefeat(r.state, 'boss_duriel', 'x').reason === 'invalid_options');
  // 보스 기록 id를 해금 근거로 연결
  const unlock = unlockWaypoint(r.state, 'act2_lut_gholein',
    { basisId: 'boss-record:andariel:1' });
  check('unlock basis is boss record', unlock.ok && unlock.charged === 0
    && unlock.state.ledger.at(-1).basisId === 'boss-record:andariel:1');
  const travel = travelToWaypoint(unlock.state, 'act2_lut_gholein',
    { moveId: 'move-to-act2' });
  check('travel to act2 town', travel.ok && travel.charged === 10
    && travel.state.currentWaypointId === 'act2_lut_gholein'
    && roundTripOk(travel.state));
}

// 전체 액트 진행: 보스 격파 체인으로 4막까지, 잠긴 액트 진입 거부 유지
{
  let s = act2Open();
  check('act3 still locked', canEnter(s, 'act3_kurast_docks').reason === 'act_locked'
    && unlockWaypoint(s, 'act3_kurast_docks').reason === 'act_locked');
  s = recordBossDefeat(s, 'boss_duriel', { recordId: 'boss-record:duriel:1' }).state;
  s = unlockWaypoint(s, 'act3_kurast_docks',
    { basisId: 'boss-record:duriel:1' }).state;
  s = travelToWaypoint(s, 'act3_kurast_docks', { moveId: 'move-to-act3' }).state;
  check('act3 town reached', s.currentWaypointId === 'act3_kurast_docks'
    && isActUnlocked(s, 3) === true && isActUnlocked(s, 4) === false);
  s = recordBossDefeat(s, 'boss_mephisto', { recordId: 'boss-record:mephisto:1' }).state;
  s = unlockWaypoint(s, 'act4_pandemonium_fortress',
    { basisId: 'boss-record:mephisto:1' }).state;
  s = travelToWaypoint(s, 'act4_pandemonium_fortress', { moveId: 'move-to-act4' }).state;
  check('act4 fortress reached', s.currentWaypointId === 'act4_pandemonium_fortress'
    && isActUnlocked(s, 4) === true);
  s = recordBossDefeat(s, 'boss_diablo', { recordId: 'boss-record:diablo:1' }).state;
  check('all bosses defeated once', eq(s.defeatedBosses,
    ['boss_andariel', 'boss_duriel', 'boss_mephisto', 'boss_diablo'])
    && roundTripOk(s));
  const progress = getActProgress(s);
  check('act progress summary', progress.length === 4
    && progress.every((a) => a.unlocked && a.bossDefeated)
    && progress[3].waypoints.some((w) => w.current)
    && getActProgress(null) === null);
}

// 유물 조합: 호라드릭 지팡이 부품 차감+완성품+플래그+원장 원자적
{
  const s0 = act2Open();
  const before = clone(s0);
  check('canAssemble horadric', canAssembleRelic(s0, 'horadric_staff').ok);
  const r = assembleRelic(s0, 'horadric_staff', { assemblyId: 'assemble:horadric:1' });
  check('assemble horadric ok', r.ok && !r.duplicate
    && eq(r.consumed, ['amulet_of_the_viper', 'staff_of_kings']));
  check('parts consumed once each', r.state.inventory.amulet_of_the_viper === 1
    && r.state.inventory.staff_of_kings === 1
    && r.state.inventory.khalims_eye === 2);
  check('relic granted+flag+ledger', r.state.inventory.horadric_staff === 1
    && isRelicAssembled(r.state, 'horadric_staff')
    && r.state.ledger.at(-1).type === 'assemble_relic'
    && r.state.ledger.at(-1).assemblyId === 'assemble:horadric:1');
  check('assemble input unchanged', eq(s0, before));
  check('assemble roundtrip', roundTripOk(r.state));
  check('silver untouched by assemble', r.state.silver === s0.silver);
  // 같은 assemblyId 재전송: 부품 무차감 중복
  const dup = assembleRelic(r.state, 'horadric_staff',
    { assemblyId: 'assemble:horadric:1' });
  check('same assemblyId idempotent', dup.ok && dup.duplicate
    && eq(dup.consumed, []) && eq(dup.state, r.state));
  // 다른 assemblyId 재조합: 무차감 거부
  const again = assembleRelic(r.state, 'horadric_staff',
    { assemblyId: 'assemble:horadric:2' });
  check('already assembled no deduction', !again.ok
    && again.reason === 'already_assembled' && eq(again.state, r.state));
  check('canAssemble after false',
    canAssembleRelic(r.state, 'horadric_staff').reason === 'already_assembled');
}

// 유물 조합: 칼림의 도리깨 4부품, 순서 무관 제출
{
  const s0 = fresh();
  const parts = ['khalims_heart', 'khalims_brain', 'khalims_eye', 'khalims_flail_part'];
  const r = assembleRelic(s0, 'khalims_flail', { parts, assemblyId: 'assemble:khalim:1' });
  check('assemble khalim ok any order', r.ok
    && ['khalims_flail_part', 'khalims_eye', 'khalims_brain', 'khalims_heart']
      .every((id) => r.state.inventory[id] === 1)
    && r.state.inventory.khalims_flail === 1
    && roundTripOk(r.state));
  // 저장·재로드 후 같은 부품/조합 재전송도 한 번만 차감
  const loaded = deserializeActWaypointState(serializeActWaypointState(r.state));
  const replay = assembleRelic(loaded, 'khalims_flail',
    { parts, assemblyId: 'assemble:khalim:1' });
  check('reloaded assembly replay no deduction', replay.ok && replay.duplicate
    && eq(replay.state, r.state));
  const replayNew = assembleRelic(loaded, 'khalims_flail',
    { assemblyId: 'assemble:khalim:2' });
  check('reloaded re-assemble rejected no deduction', !replayNew.ok
    && replayNew.reason === 'already_assembled' && eq(replayNew.state, r.state));
}

// 유물 조합 반례: 부품 부족·중복 부품·미지 부품 무차감 거부
{
  const poor = createActWaypointState({
    silver: 0, inventory: { amulet_of_the_viper: 1 },
  });
  const r = assembleRelic(poor, 'horadric_staff');
  check('missing part rejected', !r.ok && r.reason === 'missing_parts'
    && eq(r.missing, ['staff_of_kings']) && eq(r.state, poor));
  check('canAssemble missing', canAssembleRelic(poor, 'horadric_staff').reason
    === 'missing_parts');
  const s = fresh();
  check('duplicate parts rejected no deduction', (() => {
    const dup = assembleRelic(s, 'horadric_staff',
      { parts: ['amulet_of_the_viper', 'amulet_of_the_viper'] });
    return !dup.ok && dup.reason === 'invalid_parts' && eq(dup.state, s);
  })());
  check('short/extra/unknown parts rejected',
    assembleRelic(s, 'horadric_staff', { parts: ['amulet_of_the_viper'] }).reason
      === 'invalid_parts'
    && assembleRelic(s, 'horadric_staff',
      { parts: ['amulet_of_the_viper', 'staff_of_kings', 'khalims_eye'] }).reason
      === 'invalid_parts'
    && assembleRelic(s, 'horadric_staff',
      { parts: ['amulet_of_the_viper', 'nope'] }).reason === 'invalid_parts'
    && assembleRelic(s, 'horadric_staff', { parts: 'all' }).reason === 'invalid_parts');
  check('khalim parts do not assemble horadric',
    assembleRelic(s, 'horadric_staff',
      { parts: ['khalims_eye', 'khalims_brain'] }).reason === 'invalid_parts');
  check('assemble invalid inputs',
    assembleRelic(s, 'nope').reason === 'unknown_relic'
    && assembleRelic(s, null).reason === 'unknown_relic'
    && assembleRelic(s, 'horadric_staff', { assemblyId: '' }).reason
      === 'invalid_assembly_id'
    && assembleRelic(s, 'horadric_staff', 'x').reason === 'invalid_options');
  // assemblyId 다른 유물 재사용 거부
  const done = assembleRelic(s, 'horadric_staff',
    { assemblyId: 'assemble:shared' }).state;
  check('assemblyId other relic conflict',
    assembleRelic(done, 'khalims_flail', { assemblyId: 'assemble:shared' }).reason
      === 'assembly_id_conflict');
  // assemblyId 생략 시 결정론 자동 ID
  const auto = assembleRelic(fresh(), 'horadric_staff');
  check('auto assemblyId deterministic', auto.ok
    && auto.assemblyId === 'assemble:horadric_staff' && roundTripOk(auto.state));
}

// 지옥불 횃불/유물: K 모듈 담당, M에서 지급 거부 (DOT 조건)
{
  const s = createActWaypointState({
    silver: 100,
    inventory: { ...fullInventory(), hellfire_torch: 1 },
  });
  check('hellfire in inventory tolerated (K grants)', s !== null);
  for (const id of EXCLUDED_RELIC_IDS) {
    const r = assembleRelic(s, id, { assemblyId: `assemble:${id}` });
    check('hellfire assemble excluded no grant', !r.ok
      && r.reason === 'excluded_relic' && eq(r.state, s));
    check('canAssemble hellfire excluded',
      canAssembleRelic(s, id).reason === 'excluded_relic');
  }
  check('hellfire count unchanged', s.inventory.hellfire_torch === 1
    && !isRelicAssembled(s, 'hellfire_torch'));
}

// JSON 저장·재로드: 해금·이동·조합·격파 전부 1회만 (닷 반례)
{
  let s = act2Open();
  s = unlockWaypoint(s, 'act2_dry_hills', { basisId: 'quest-record:dry-hills' }).state;
  s = travelToWaypoint(s, 'act2_dry_hills', { moveId: 'move-save' }).state;
  s = assembleRelic(s, 'horadric_staff', { assemblyId: 'assemble:save' }).state;
  const json = serializeActWaypointState(s);
  check('serialize ok', typeof json === 'string');
  const loaded = deserializeActWaypointState(json);
  check('reload equal + decimal silver', eq(loaded, s) && loaded.silver === s.silver);
  check('reload re-unlock blocked no charge',
    unlockWaypoint(loaded, 'act2_dry_hills').reason === 'already_unlocked');
  check('reload same move no charge', (() => {
    const replay = travelToWaypoint(loaded, 'act2_dry_hills', { moveId: 'move-save' });
    return replay.ok && replay.duplicate && replay.charged === 0;
  })());
  check('reload same assembly no deduction', (() => {
    const replay = assembleRelic(loaded, 'horadric_staff',
      { assemblyId: 'assemble:save' });
    return replay.ok && replay.duplicate && eq(replay.state, s);
  })());
  check('reload duplicate boss no effect', (() => {
    const replay = recordBossDefeat(loaded, 'boss_andariel',
      { recordId: 'boss-record:andariel:99' });
    return replay.ok && replay.duplicate && eq(replay.state, s);
  })());
  check('deserialize garbage null', deserializeActWaypointState('{bad') === null
    && deserializeActWaypointState('null') === null
    && deserializeActWaypointState(42) === null);
  check('serialize invalid null', serializeActWaypointState({ version: 9 }) === null);
}

// 원장 위조 저장본 거부: 원장만 지우거나 플래그만 켜면 무효
{
  let s = act2Open();
  s = travelToWaypoint(s, 'act2_lut_gholein', { moveId: 'move-forge' }).state;
  s = assembleRelic(s, 'horadric_staff', { assemblyId: 'assemble:forge' }).state;
  const renumber = (st) => st.ledger.forEach((e, i) => { e.seq = i + 1; });

  const erasedUnlock = clone(s);
  erasedUnlock.ledger = erasedUnlock.ledger
    .filter((e) => !(e.type === 'unlock_waypoint' && e.waypointId === 'act2_lut_gholein'));
  renumber(erasedUnlock);
  check('erased unlock ledger invalid', normalizeActWaypointState(erasedUnlock) === null);

  const erasedAssemble = clone(s);
  erasedAssemble.ledger = erasedAssemble.ledger.filter((e) => e.type !== 'assemble_relic');
  renumber(erasedAssemble);
  check('erased assemble ledger invalid',
    normalizeActWaypointState(erasedAssemble) === null
    && deserializeActWaypointState(JSON.stringify(erasedAssemble)) === null);

  const erasedBoss = clone(s);
  erasedBoss.ledger = erasedBoss.ledger.filter((e) => e.type !== 'boss_defeat');
  renumber(erasedBoss);
  check('erased boss ledger invalid', normalizeActWaypointState(erasedBoss) === null);

  const flagged = fresh();
  flagged.unlockedWaypoints.push('act1_cold_plains');
  check('unlock flag without ledger invalid', normalizeActWaypointState(flagged) === null);

  const movedFlag = clone(s);
  movedFlag.currentWaypointId = INITIAL_WAYPOINT_ID;
  check('current position mismatch invalid', normalizeActWaypointState(movedFlag) === null);

  const cheapUnlock = clone(s);
  cheapUnlock.ledger.find((e) => e.type === 'unlock_waypoint'
    && e.waypointId === 'act2_lut_gholein').cost = 999;
  check('forged unlock cost invalid', normalizeActWaypointState(cheapUnlock) === null);

  const cheapTravel = clone(s);
  cheapTravel.ledger.find((e) => e.type === 'travel').cost = 0;
  check('travel cost below base invalid', normalizeActWaypointState(cheapTravel) === null);

  const dupMove = clone(s);
  dupMove.ledger.push({ ...dupMove.ledger.find((e) => e.type === 'travel'),
    seq: dupMove.ledger.length + 1 });
  check('duplicate move ledger invalid', normalizeActWaypointState(dupMove) === null);

  const inflated = clone(s);
  inflated.inventory.horadric_staff = 2;
  check('relic count 2 invalid', normalizeActWaypointState(inflated) === null);

  const lockedActTravel = fresh();
  lockedActTravel.unlockedWaypoints.push('act2_lut_gholein');
  lockedActTravel.currentWaypointId = 'act2_lut_gholein';
  lockedActTravel.ledger.push(
    { seq: 2, type: 'unlock_waypoint', waypointId: 'act2_lut_gholein', cost: 0 },
    { seq: 3, type: 'travel', waypointId: 'act2_lut_gholein', moveId: 'move-x', cost: 10 },
  );
  check('locked act unlock/travel ledger invalid',
    normalizeActWaypointState(lockedActTravel) === null);
}

// 오염 입력 무예외 거부 (NaN·음수·중복·오염)
{
  const s = act2Open();
  const cases = [
    null, undefined, 42, 'state', [], { version: 1 },
    { ...clone(s), silver: NaN }, { ...clone(s), silver: -0.5 },
    { ...clone(s), silver: Infinity },
    { ...clone(s), inventory: { a: -1 } }, { ...clone(s), inventory: { a: '1' } },
    { ...clone(s), currentWaypointId: 'nope' },
    { ...clone(s), unlockedWaypoints: [INITIAL_WAYPOINT_ID, INITIAL_WAYPOINT_ID] },
    { ...clone(s), unlockedWaypoints: ['act1_cold_plains'] },
    { ...clone(s), assembledRelics: ['hellfire_torch'] },
    { ...clone(s), defeatedBosses: ['boss_andariel', 'boss_andariel'] },
    { ...clone(s), ledger: 'x' }, { ...clone(s), extra: 1 },
    JSON.parse('{"version":1,"silver":0,"inventory":{"__proto__":1},'
      + '"currentWaypointId":"act1_rogue_encampment",'
      + '"unlockedWaypoints":["act1_rogue_encampment"],"assembledRelics":[],'
      + '"defeatedBosses":[],"ledger":[{"seq":1,"type":"unlock_waypoint",'
      + '"waypointId":"act1_rogue_encampment","basisId":"start","cost":0}]}'),
  ];
  for (const bad of cases) {
    let threw = false; let r;
    try { r = travelToWaypoint(bad, 'act2_lut_gholein', { moveId: 'move-bad' }); }
    catch { threw = true; }
    check('polluted state rejected no throw', !threw && !r.ok
      && r.reason === 'invalid_state');
  }
  check('polluted helpers safe', canEnter(null, 'act1_cold_plains').ok === false
    && canUnlockWaypoint(undefined, 'act1_cold_plains').ok === false
    && canAssembleRelic([], 'horadric_staff').ok === false
    && isWaypointUnlocked(null, INITIAL_WAYPOINT_ID) === false
    && isBossDefeated(null, 'boss_andariel') === false
    && isRelicAssembled(null, 'horadric_staff') === false);
  // NaN 잔액에서는 어떤 차감도 일어나지 않는다
  const nanState = { ...clone(s), silver: NaN };
  check('NaN silver no deduction anywhere',
    !unlockWaypoint(nanState, 'act2_dry_hills').ok
    && !travelToWaypoint(nanState, 'act2_lut_gholein', { moveId: 'm' }).ok
    && nanState.silver !== nanState.silver);
}

// 보스 격파 + 유물 조합 + 해금이 같은 저장 단위로 함께 처리
{
  let s = act2Open();
  s = assembleRelic(s, 'horadric_staff', { assemblyId: 'assemble:unit' }).state;
  s = assembleRelic(s, 'khalims_flail', { assemblyId: 'assemble:unit2' }).state;
  const loaded = deserializeActWaypointState(serializeActWaypointState(s));
  check('boss+relics+unlocks one save unit', eq(loaded, s)
    && isBossDefeated(loaded, 'boss_andariel')
    && isRelicAssembled(loaded, 'horadric_staff')
    && isRelicAssembled(loaded, 'khalims_flail')
    && isWaypointUnlocked(loaded, 'act2_lut_gholein')
    && loaded.inventory.horadric_staff === 1
    && loaded.inventory.khalims_flail === 1);
}

console.log(`act_waypoints_relics: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
