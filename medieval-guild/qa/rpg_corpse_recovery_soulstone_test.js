// corpse_recovery_soulstone.js 단위 테스트 (MUSE) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_corpse_recovery_soulstone_test.js
import mod, {
  DEATH_PENALTY_BALANCE, SOULSTONE_REWARDS,
  silverToCents, centsToSilver, parseSilverLedger, formatSilverLedger,
  createCorpseRecoveryState, validateCorpseRecoveryState,
  enterField, returnToTown, respawnInTown, syncLevel,
  applyDeath, recoverCorpse, sealSoulstone, purifySoulstone,
  getCorpseRecoverySummary, exportCorpseRecoveryState, importCorpseRecoveryState,
} from '../src/rpg/corpse_recovery_soulstone.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const snap = (v) => JSON.stringify(v);

// --- 소수 은화 변환 ---
check('default export', mod && typeof mod.applyDeath === 'function');
check('silver 0 -> 0c', silverToCents(0) === 0);
check('silver 12.34 -> 1234c', silverToCents(12.34) === 1234);
check('silver 0.1+0.2 float -> 30c', silverToCents(0.1 + 0.2) === 30);
check('silver 3dp rejected', silverToCents(1.005) === null);
check('silver negative rejected', silverToCents(-0.01) === null);
check('silver NaN rejected', silverToCents(NaN) === null);
check('silver Infinity rejected', silverToCents(Infinity) === null);
check('silver string rejected', silverToCents('10') === null);
check('cents -> silver', centsToSilver(1234) === 12.34 && centsToSilver(5) === 0.05);
check('cents invalid', centsToSilver(-1) === null && centsToSilver(1.5) === null);

// --- 초기 상태 ---
const s0 = createCorpseRecoveryState({
  level: 10, exp: 15000, levelFloorExp: 10000, silver: 1234.56,
});
check('fresh state valid', validateCorpseRecoveryState(s0).ok);
check('fresh silver cents', s0.player.silverCents === 123456 && s0.player.silverRemainder === '0');
check('fresh alive in town', s0.alive && s0.location.kind === 'town');
let threw = false;
try { createCorpseRecoveryState({ exp: 10, levelFloorExp: 20 }); } catch { threw = true; }
check('floor above exp throws', threw);
// 센트 미만 소수가 있는 실제 장부 잔액은 거부하지 않고 나머지를 보존한다(DOT 7845274622)
const subCent = createCorpseRecoveryState({ silver: 1.005 });
check('silver 3dp accepted with remainder', subCent.player.silverCents === 100
  && subCent.player.silverRemainder === '0.005');
threw = false;
try { createCorpseRecoveryState({ silver: -1 }); } catch { threw = true; }
check('silver negative throws', threw);
threw = false;
try { createCorpseRecoveryState({ silver: NaN }); } catch { threw = true; }
check('silver NaN throws', threw);
threw = false;
try { createCorpseRecoveryState({ level: 0 }); } catch { threw = true; }
check('level 0 throws', threw);

// --- 사망: 패널티+시체 원자 ---
const inField = enterField(s0, { eventId: 'e1', act: 1, zoneId: 'blood_wastes', turn: 1 });
check('enter field ok', inField.ok && inField.state.location.zoneId === 'blood_wastes');
check('enter input immutable', s0.location.kind === 'town');
const enterDup = enterField(inField.state, { eventId: 'e1', act: 1, zoneId: 'blood_wastes', turn: 1 });
check('enter duplicate idempotent', enterDup.ok && enterDup.duplicate && enterDup.state === inField.state);
const enterConflict = enterField(inField.state, { eventId: 'e1', act: 1, zoneId: 'other', turn: 1 });
check('enter id conflict', !enterConflict.ok && enterConflict.reason === 'event_id_conflict'
  && enterConflict.state === inField.state);

const deathInput = {
  deathId: 'd1', act: 1, zoneId: 'blood_wastes', x: 12, y: -4, turn: 2,
  equipmentIds: ['sword-1', 'shield-1'],
};
const died = applyDeath(inField.state, deathInput);
check('death ok', died.ok && died.state.alive === false);
// 진행도 5000의 10% = 500 상실, 회수 가능 75% = 375
check('exp penalty', died.penalty.expLost === 500 && died.penalty.expRecoverable === 375);
check('exp after death', died.state.player.exp === 14500);
// 은화 123456c의 10% = 12345c 절삭, 회수 가능 75% = 9258c
check('silver penalty cents', died.corpse.silverLostCents === 12345
  && died.corpse.silverRecoverableCents === 9258);
check('silver after death', died.state.player.silverCents === 123456 - 12345);
check('corpse created atomically', died.corpse.corpseId === 'corpse:d1'
  && died.corpse.status === 'unrecovered'
  && snap(died.corpse.equipmentIds) === snap(['shield-1', 'sword-1']));
check('death input immutable', inField.state.alive && inField.state.player.exp === 15000
  && Object.keys(inField.state.corpses).length === 0);
check('state valid after death', validateCorpseRecoveryState(died.state).ok);

// 같은 deathId 재전송: 패널티 재차감 없음
const deathDup = applyDeath(died.state, deathInput);
check('death duplicate no double penalty', deathDup.ok && deathDup.duplicate
  && deathDup.state === died.state && deathDup.state.player.exp === 14500);
const deathConflict = applyDeath(died.state, { ...deathInput, x: 99 });
check('death id conflict', !deathConflict.ok && deathConflict.reason === 'death_id_conflict'
  && deathConflict.state === died.state);
// 죽은 상태에서 새 사망 거부(부분 차감 없음)
const deadAgain = applyDeath(died.state, { ...deathInput, deathId: 'dX', turn: 3 });
check('already dead rejected', !deadAgain.ok && deadAgain.reason === 'already_dead'
  && deadAgain.state === died.state);

// --- 부활/귀환: 시체 유지, 보상 없음 ---
const respawned = respawnInTown(died.state, { eventId: 'r1', turn: 3 });
check('respawn ok', respawned.ok && respawned.state.alive
  && respawned.state.location.kind === 'town');
check('corpse survives respawn', respawned.state.corpses['corpse:d1'].status === 'unrecovered');
check('respawn grants nothing', respawned.state.player.exp === 14500
  && respawned.state.player.silverCents === died.state.player.silverCents);
const respawnDup = respawnInTown(respawned.state, { eventId: 'r1', turn: 3 });
check('respawn duplicate idempotent', respawnDup.ok && respawnDup.duplicate);
const respawnAlive = respawnInTown(respawned.state, { eventId: 'r2', turn: 4 });
check('respawn while alive rejected', !respawnAlive.ok && respawnAlive.reason === 'not_dead');

// 마을에서 회수 시도: 거부, 보상 없음(원자)
const recoverInTown = recoverCorpse(respawned.state, { corpseId: 'corpse:d1', recoveryId: 'rec1', turn: 4 });
check('recover in town rejected', !recoverInTown.ok && recoverInTown.reason === 'corpse_not_here'
  && recoverInTown.state === respawned.state);

// --- 시체 회수: 표시+보상 원자 ---
const backToField = enterField(respawned.state, { eventId: 'e2', act: 1, zoneId: 'blood_wastes', turn: 4 });
const recovered = recoverCorpse(backToField.state, { corpseId: 'corpse:d1', recoveryId: 'rec1', turn: 5 });
check('recover ok', recovered.ok && recovered.state.corpses['corpse:d1'].status === 'recovered');
check('recover exp reward', recovered.reward.exp === 375 && recovered.state.player.exp === 14875);
check('recover silver reward', recovered.reward.silver === 92.58
  && recovered.state.player.silverCents === died.state.player.silverCents + 9258);
check('recover equipment returned', snap(recovered.reward.equipmentIds) === snap(['shield-1', 'sword-1']));
check('recover input immutable', backToField.state.corpses['corpse:d1'].status === 'unrecovered');
// 재지급 금지: 같은 recoveryId 재전송 / 새 recoveryId 재시도 모두 무지급
const recoverDup = recoverCorpse(recovered.state, { corpseId: 'corpse:d1', recoveryId: 'rec1', turn: 5 });
check('recover duplicate no regrant', recoverDup.ok && recoverDup.duplicate
  && recoverDup.state === recovered.state);
const recoverAgain = recoverCorpse(recovered.state, { corpseId: 'corpse:d1', recoveryId: 'rec2', turn: 6 });
check('recover again rejected no regrant', !recoverAgain.ok
  && recoverAgain.reason === 'already_recovered' && recoverAgain.state === recovered.state
  && recoverAgain.state.player.exp === 14875);
const recoverConflict = recoverCorpse(recovered.state, { corpseId: 'corpse:other', recoveryId: 'rec1', turn: 6 });
check('recovery id conflict', !recoverConflict.ok && recoverConflict.reason === 'recovery_id_conflict');
const recoverMissing = recoverCorpse(recovered.state, { corpseId: 'corpse:nope', recoveryId: 'rec9', turn: 6 });
check('recover missing corpse', !recoverMissing.ok && recoverMissing.reason === 'corpse_not_found');

// --- 귀환: 살아서 마을로 돌아와도 시체/보상 불변 ---
const returned = returnToTown(recovered.state, { eventId: 'ret1', turn: 6 });
check('return to town ok', returned.ok && returned.state.location.kind === 'town');
check('return grants nothing', returned.state.player.exp === 14875);
const returnAgain = returnToTown(returned.state, { eventId: 'ret2', turn: 7 });
check('return while in town rejected', !returnAgain.ok && returnAgain.reason === 'already_in_town');

// --- 회수 전 재사망: 옛 시체 유지, 새 시체 별도, 장비 복제 차단 ---
let s = createCorpseRecoveryState({ level: 5, exp: 2000, levelFloorExp: 1000, silver: 100.00 });
s = enterField(s, { eventId: 'a1', act: 2, zoneId: 'cursed_forest', turn: 1 }).state;
const deathA = applyDeath(s, {
  deathId: 'da', act: 2, zoneId: 'cursed_forest', x: 1, y: 1, turn: 2, equipmentIds: ['axe-1'],
});
check('first death penalty', deathA.ok && deathA.penalty.expLost === 100
  && deathA.state.player.exp === 1900 && deathA.state.player.silverCents === 9000);
s = respawnInTown(deathA.state, { eventId: 'a2', turn: 3 }).state;
s = enterField(s, { eventId: 'a3', act: 2, zoneId: 'cursed_forest', turn: 4 }).state;
// 옛 시체 장비(axe-1)를 다시 떨어뜨리려는 재사망은 거부되고 패널티도 차감되지 않는다
const dupEquipDeath = applyDeath(s, {
  deathId: 'db', act: 2, zoneId: 'cursed_forest', x: 2, y: 2, turn: 5, equipmentIds: ['axe-1'],
});
check('equipment on corpse cannot drop again', !dupEquipDeath.ok
  && dupEquipDeath.reason === 'equipment_already_on_corpse' && dupEquipDeath.state === s);
// 다른 장비로 재사망: 진행도 900의 10%=90, 은화 9000c의 10%=900c
const deathB = applyDeath(s, {
  deathId: 'db', act: 2, zoneId: 'cursed_forest', x: 2, y: 2, turn: 5, equipmentIds: ['bow-1'],
});
check('re-death ok', deathB.ok && deathB.penalty.expLost === 90
  && deathB.state.player.exp === 1810 && deathB.state.player.silverCents === 8100);
check('old corpse kept after re-death',
  deathB.state.corpses['corpse:da'].status === 'unrecovered'
  && deathB.state.corpses['corpse:db'].status === 'unrecovered');
s = respawnInTown(deathB.state, { eventId: 'a4', turn: 6 }).state;
s = enterField(s, { eventId: 'a5', act: 2, zoneId: 'cursed_forest', turn: 7 }).state;
// 두 시체 각각 한 번씩만 회수: da 75exp/750c(1000c의 75%), db 67exp(90*75%=67.5절삭)/675c
const recA = recoverCorpse(s, { corpseId: 'corpse:da', recoveryId: 'ra', turn: 8 });
check('recover old corpse', recA.ok && recA.reward.exp === 75
  && recA.state.player.exp === 1885 && recA.state.player.silverCents === 8100 + 750);
const recB = recoverCorpse(recA.state, { corpseId: 'corpse:db', recoveryId: 'rb', turn: 9 });
check('recover new corpse', recB.ok && recB.reward.exp === 67
  && recB.state.player.exp === 1952 && recB.state.player.silverCents === 8100 + 750 + 675);
check('exp never exceeds pre-death via recovery', recB.state.player.exp <= 2000);
check('summary no unrecovered', getCorpseRecoverySummary(recB.state).unrecoveredCorpses.length === 0);

// --- 경험치 음수 차단: 진행도 0 / 극소 진행도 ---
let low = createCorpseRecoveryState({ level: 3, exp: 1000, levelFloorExp: 1000, silver: 0.01 });
low = enterField(low, { eventId: 'l1', act: 1, zoneId: 'z', turn: 1 }).state;
const lowDeath = applyDeath(low, { deathId: 'dl', act: 1, zoneId: 'z', x: 0, y: 0, turn: 2 });
check('zero progress no exp loss', lowDeath.ok && lowDeath.penalty.expLost === 0
  && lowDeath.state.player.exp === 1000);
check('tiny silver penalty floors to 0c', lowDeath.corpse.silverLostCents === 0
  && lowDeath.state.player.silverCents === 1);
// 극단 밸런스(100% 상실)에서도 바닥 아래로 안 내려간다
let harsh = createCorpseRecoveryState({ level: 3, exp: 1005, levelFloorExp: 1000, silver: 10 });
harsh = enterField(harsh, { eventId: 'h1', act: 1, zoneId: 'z', turn: 1 }).state;
const harshDeath = applyDeath(harsh,
  { deathId: 'dh', act: 1, zoneId: 'z', x: 0, y: 0, turn: 2 },
  { expLossRate: 1, silverLossRate: 1, expRecoveryRate: 1, silverRecoveryRate: 1 });
check('100% loss stops at floor', harshDeath.ok && harshDeath.state.player.exp === 1000
  && harshDeath.state.player.silverCents === 0);
const badBalance = applyDeath(harsh, { deathId: 'dh2', act: 1, zoneId: 'z', x: 0, y: 0, turn: 2 },
  { expLossRate: 1.5, silverLossRate: 0, expRecoveryRate: 0, silverRecoveryRate: 0 });
check('invalid balance rejected atomic', !badBalance.ok && badBalance.reason === 'invalid_balance'
  && badBalance.state === harsh);
check('balance hypothesis exported', DEATH_PENALTY_BALANCE.expLossRate === 0.10);

// 위치 불일치 사망 거부(패널티 없음)
const wrongPlace = applyDeath(harsh, { deathId: 'dw', act: 1, zoneId: 'elsewhere', x: 0, y: 0, turn: 2 });
check('death location mismatch', !wrongPlace.ok && wrongPlace.reason === 'location_mismatch'
  && wrongPlace.state === harsh);
// 오래된 turn 거부
const stale = enterField(harsh, { eventId: 'h9', act: 1, zoneId: 'z2', turn: 0 });
check('stale turn rejected', !stale.ok && stale.reason === 'stale_turn');

// --- 영혼석 봉인/정화 ---
let g = createCorpseRecoveryState({ level: 20, exp: 50000, levelFloorExp: 40000, silver: 50.25 });
g = enterField(g, { eventId: 'g1', act: 4, zoneId: 'hell_wastes', turn: 1 }).state;
const sealed = sealSoulstone(g, {
  soulstoneId: 'ss4', act: 4, bossId: 'abyss_lord', bossKillId: 'kill4', turn: 2,
});
check('seal ok', sealed.ok && sealed.soulstone.status === 'sealed'
  && sealed.soulstone.reward.exp === SOULSTONE_REWARDS[4].exp);
check('seal grants nothing yet', sealed.state.player.exp === 50000);
const sealDup = sealSoulstone(sealed.state, {
  soulstoneId: 'ss4', act: 4, bossId: 'abyss_lord', bossKillId: 'kill4', turn: 2,
});
check('seal duplicate idempotent', sealDup.ok && sealDup.duplicate && sealDup.state === sealed.state);
const sealAgain = sealSoulstone(sealed.state, {
  soulstoneId: 'ss4b', act: 4, bossId: 'abyss_lord', bossKillId: 'kill4b', turn: 3,
});
check('second soulstone same act rejected', !sealAgain.ok
  && sealAgain.reason === 'act_already_sealed' && sealAgain.state === sealed.state);
const sealKillReuse = sealSoulstone(sealed.state, {
  soulstoneId: 'ss3', act: 3, bossId: 'other', bossKillId: 'kill4', turn: 3,
});
check('boss kill id reuse rejected', !sealKillReuse.ok && sealKillReuse.reason === 'boss_kill_conflict');
// 필드에서 정화 거부(마을 대장간에서만)
const purifyField = purifySoulstone(sealed.state, { soulstoneId: 'ss4', purifyId: 'p4', turn: 3 });
check('purify in field rejected', !purifyField.ok && purifyField.reason === 'not_in_town'
  && purifyField.state === sealed.state);
g = returnToTown(sealed.state, { eventId: 'g2', turn: 3 }).state;
const purified = purifySoulstone(g, { soulstoneId: 'ss4', purifyId: 'p4', turn: 4 });
check('purify ok atomic reward', purified.ok && purified.soulstone.status === 'purified'
  && purified.reward.exp === 5000 && purified.reward.silver === 1000
  && purified.state.player.exp === 55000
  && purified.state.player.silverCents === 5025 + 100000);
const purifyDup = purifySoulstone(purified.state, { soulstoneId: 'ss4', purifyId: 'p4', turn: 4 });
check('purify duplicate no regrant', purifyDup.ok && purifyDup.duplicate
  && purifyDup.state === purified.state);
const purifyAgain = purifySoulstone(purified.state, { soulstoneId: 'ss4', purifyId: 'p4b', turn: 5 });
check('purify again rejected no regrant', !purifyAgain.ok
  && purifyAgain.reason === 'already_purified' && purifyAgain.state === purified.state
  && purifyAgain.state.player.exp === 55000);
const purifyMissing = purifySoulstone(purified.state, { soulstoneId: 'nope', purifyId: 'px', turn: 5 });
check('purify missing rejected', !purifyMissing.ok && purifyMissing.reason === 'soulstone_not_found');

// --- 재접속: 직렬화 왕복 후에도 재지급/재차감 차단 ---
const exported = exportCorpseRecoveryState(purified.state);
check('export ok', exported.ok && typeof exported.json === 'string');
const imported = importCorpseRecoveryState(exported.json);
check('import ok', imported.ok && snap(imported.state) === snap(purified.state));
const purifyAfterReconnect = purifySoulstone(imported.state,
  { soulstoneId: 'ss4', purifyId: 'p4', turn: 4 });
check('reconnect purify replay no regrant', purifyAfterReconnect.ok
  && purifyAfterReconnect.duplicate && purifyAfterReconnect.state.player.exp === 55000);
const summaryBefore = getCorpseRecoverySummary(imported.state);
const summaryAfter = getCorpseRecoverySummary(imported.state);
check('query grants nothing', summaryBefore.ok && snap(summaryBefore) === snap(summaryAfter)
  && summaryAfter.player.silver === 1050.25 && summaryAfter.player.silverExact === '1050.25'
  && summaryAfter.player.silverCents === 105025 && summaryAfter.player.silverRemainder === '0');
check('import corrupt json rejected', !importCorpseRecoveryState('{bad').ok);
check('import null rejected', !importCorpseRecoveryState(null).ok);

// 사망/회수 재접속 재전송
const diedExport = exportCorpseRecoveryState(died.state);
const diedImport = importCorpseRecoveryState(diedExport.json);
const deathReplay = applyDeath(diedImport.state, deathInput);
check('reconnect death replay no double penalty', deathReplay.ok && deathReplay.duplicate
  && deathReplay.state.player.exp === 14500);

// --- 오염 상태 거부(원본 보존) ---
function corruptCase(name, mutate, fn) {
  const base = JSON.parse(snap(recB.state));
  mutate(base);
  const before = snap(base);
  const r = fn(base);
  check(name, !r.ok && r.reason === 'corrupt_state' && snap(base) === before);
}
corruptCase('negative exp corrupt', (b) => { b.player.exp = -1; },
  (b) => enterField(b, { eventId: 'x1', act: 1, zoneId: 'z', turn: 99 }));
corruptCase('exp below floor corrupt', (b) => { b.player.exp = b.player.levelFloorExp - 1; },
  (b) => enterField(b, { eventId: 'x1', act: 1, zoneId: 'z', turn: 99 }));
corruptCase('fractional cents corrupt', (b) => { b.player.silverCents = 10.5; },
  (b) => enterField(b, { eventId: 'x1', act: 1, zoneId: 'z', turn: 99 }));
corruptCase('recoverable above lost corrupt',
  (b) => { b.corpses['corpse:da'].expRecoverable = b.corpses['corpse:da'].expLost + 1; },
  (b) => recoverCorpse(b, { corpseId: 'corpse:da', recoveryId: 'zz', turn: 99 }));
corruptCase('recovered without ledger corrupt',
  (b) => { delete b.recoveryIds.ra; },
  (b) => recoverCorpse(b, { corpseId: 'corpse:da', recoveryId: 'zz', turn: 99 }));
corruptCase('inflated soulstone reward corrupt', (b) => {
  b.soulstones.ss = {
    soulstoneId: 'ss', act: 1, bossId: 'b', bossKillId: 'k', status: 'sealed',
    reward: { exp: 999999, silverCents: 0 }, sealedTurn: 1, purifiedTurn: null, purifyId: null,
  };
  b.bossKillIds.k = 'ss';
}, (b) => purifySoulstone(b, { soulstoneId: 'ss', purifyId: 'pz', turn: 99 }));
check('validate null corrupt', !validateCorpseRecoveryState(null).ok);
check('validate extra key corrupt',
  !validateCorpseRecoveryState({ ...s0, extra: 1 }).ok);

// --- syncLevel 단조 증가 ---
const synced = syncLevel(purified.state, { level: 21, levelFloorExp: 52000 });
check('sync level ok', synced.ok && synced.state.player.level === 21);
const syncBack = syncLevel(synced.state, { level: 20, levelFloorExp: 40000 });
check('sync level regression rejected', !syncBack.ok && syncBack.reason === 'level_regression');
const syncAbove = syncLevel(synced.state, { level: 22, levelFloorExp: 999999 });
check('sync floor above exp rejected', !syncAbove.ok && syncAbove.reason === 'floor_above_exp');

// 잘못된 입력 전반
check('death invalid input', applyDeath(s0, null).reason === 'invalid_input');
check('recover invalid input', recoverCorpse(s0, {}).reason === 'invalid_input');
check('seal invalid act', sealSoulstone(s0,
  { soulstoneId: 's', act: 9, bossId: 'b', bossKillId: 'k', turn: 1 }).reason === 'invalid_input');
check('final state valid', validateCorpseRecoveryState(synced.state).ok);

// --- DOT 보완 7845274622: 장부 소수 나머지 보존(BigInt 십진) ---
// 파싱/포맷 왕복: 센트와 센트 미만 나머지가 정확히 분리·복원된다
const ledger287 = parseSilverLedger(287.2089609);
check('ledger 287.2089609 splits cents/remainder', ledger287 !== null
  && ledger287.silverCents === 28720 && ledger287.silverRemainder === '0.0089609');
check('ledger format roundtrip exact',
  formatSilverLedger(ledger287.silverCents, ledger287.silverRemainder) === '287.2089609');
check('ledger string trailing zero canonical',
  snap(parseSilverLedger('287.20896090')) === snap(ledger287));
check('ledger exponent number', snap(parseSilverLedger(1e-7))
  === snap({ silverCents: 0, silverRemainder: '0.0000001' }));
check('ledger cent-only canonical format', formatSilverLedger(105025, '0') === '1050.25'
  && formatSilverLedger(10000, '0') === '100' && formatSilverLedger(5020, '0') === '50.2');
// 큰 잔액도 BigInt 십진으로 정확히(부동소수점이면 나머지가 뭉개지는 자리)
const bigLedger = parseSilverLedger('1234567890123.2089609');
check('ledger big decimal exact', bigLedger.silverCents === 123456789012320
  && formatSilverLedger(bigLedger.silverCents, bigLedger.silverRemainder)
    === '1234567890123.2089609');
check('ledger invalid rejected', parseSilverLedger(-0.01) === null
  && parseSilverLedger(NaN) === null && parseSilverLedger(Infinity) === null
  && parseSilverLedger('1e3') === null && parseSilverLedger('') === null
  && parseSilverLedger(null) === null && parseSilverLedger({}) === null);
check('format invalid rejected', formatSilverLedger(-1, '0') === null
  && formatSilverLedger(100, '0.01') === null && formatSilverLedger(100, '0.00896090') === null);

// 사망→재로드→회수→재로드: 패널티/회수는 센트만 반영, 소수 나머지는 전 구간 동일
let d = createCorpseRecoveryState({
  level: 10, exp: 15000, levelFloorExp: 10000, silver: 287.2089609,
  locationKind: 'field', act: 1, zoneId: 'blood_wastes',
});
check('init 287.2089609 no RangeError', validateCorpseRecoveryState(d).ok
  && getCorpseRecoverySummary(d).player.silverExact === '287.2089609'
  && getCorpseRecoverySummary(d).player.silver === 287.2089609);
const dDeathInput = {
  deathId: 'dd1', act: 1, zoneId: 'blood_wastes', x: 3, y: 4, turn: 1, equipmentIds: ['ring-1'],
};
const dDied = applyDeath(d, dDeathInput);
// 센트 28720의 10% = 2872c 차감, 회수 가능 75% = 2154c. 나머지 0.0089609는 불변.
check('death cent penalty only', dDied.ok && dDied.corpse.silverLostCents === 2872
  && dDied.corpse.silverRecoverableCents === 2154
  && dDied.penalty.silverLost === 28.72 && dDied.penalty.silverRecoverable === 21.54);
check('death balance keeps remainder exact',
  getCorpseRecoverySummary(dDied.state).player.silverExact === '258.4889609'
  && dDied.state.player.silverRemainder === '0.0089609');
// 재로드 후 사망 재전송: 재차감 없음, 정밀도 유지
const dReload1 = importCorpseRecoveryState(exportCorpseRecoveryState(dDied.state).json);
check('reload after death exact', dReload1.ok
  && getCorpseRecoverySummary(dReload1.state).player.silverExact === '258.4889609');
const dDeathReplay = applyDeath(dReload1.state, dDeathInput);
check('reload death replay no double deduction', dDeathReplay.ok && dDeathReplay.duplicate
  && getCorpseRecoverySummary(dDeathReplay.state).player.silverExact === '258.4889609');
d = respawnInTown(dReload1.state, { eventId: 'dr1', turn: 2 }).state;
d = enterField(d, { eventId: 'de1', act: 1, zoneId: 'blood_wastes', turn: 3 }).state;
const dRecovered = recoverCorpse(d, { corpseId: 'corpse:dd1', recoveryId: 'drec1', turn: 4 });
check('recover cent reward only', dRecovered.ok && dRecovered.reward.silver === 21.54
  && getCorpseRecoverySummary(dRecovered.state).player.silverExact === '280.0289609'
  && dRecovered.state.player.silverRemainder === '0.0089609');
// 재로드 후 회수 재전송/새 ID 재시도: 재지급 없음, 정밀도 유지
const dReload2 = importCorpseRecoveryState(exportCorpseRecoveryState(dRecovered.state).json);
check('reload after recover exact', dReload2.ok
  && getCorpseRecoverySummary(dReload2.state).player.silverExact === '280.0289609');
const dRecoverReplay = recoverCorpse(dReload2.state,
  { corpseId: 'corpse:dd1', recoveryId: 'drec1', turn: 4 });
check('reload recover replay no regrant', dRecoverReplay.ok && dRecoverReplay.duplicate
  && getCorpseRecoverySummary(dRecoverReplay.state).player.silverExact === '280.0289609');
const dRecoverAgain = recoverCorpse(dReload2.state,
  { corpseId: 'corpse:dd1', recoveryId: 'drec2', turn: 5 });
check('reload recover again rejected no regrant', !dRecoverAgain.ok
  && dRecoverAgain.reason === 'already_recovered'
  && getCorpseRecoverySummary(dRecoverAgain.state).player.silverExact === '280.0289609');
// 오염된 나머지(센트 이상/비정규형)는 재로드에서 거부
const tamperedRemainder = JSON.parse(exportCorpseRecoveryState(dRecovered.state).json);
tamperedRemainder.player.silverRemainder = '0.01';
check('tampered remainder rejected on reload', !importCorpseRecoveryState(tamperedRemainder).ok);
tamperedRemainder.player.silverRemainder = '0.00896090';
check('non-canonical remainder rejected on reload',
  !importCorpseRecoveryState(tamperedRemainder).ok);
// 영혼석 정화 보상(센트)도 나머지를 건드리지 않는다
let dStone = createCorpseRecoveryState({
  silver: '287.2089609', locationKind: 'field', act: 1, zoneId: 'blood_wastes',
});
dStone = sealSoulstone(dStone, {
  soulstoneId: 'dss1', act: 1, bossId: 'boss1', bossKillId: 'dkill1', turn: 1,
}).state;
dStone = returnToTown(dStone, { eventId: 'dret1', turn: 2 }).state;
const dPurified = purifySoulstone(dStone, { soulstoneId: 'dss1', purifyId: 'dp1', turn: 3 });
check('purify keeps remainder exact', dPurified.ok
  && getCorpseRecoverySummary(dPurified.state).player.silverExact === '387.2089609');

console.log(`rpg_corpse_recovery_soulstone_test: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
