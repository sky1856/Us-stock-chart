// world_events.js 단위 테스트 (MUSE) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_world_events_test.js
import {
  drawRng, weightedPick,
  TREASURE_GOBLIN, rollGoblinSpawn, createGoblinEncounter,
  advanceGoblinTurn, applyGoblinDamage,
  SHRINES, getShrine, rollShrine, applyShrine, tickShrineEffects, shrineModifiers,
  SECRET_ROOM, rollSecretRoom, createSecretRoom, claimSecretRoomLoot,
  CURSED_CHEST, createCursedChest, curseChanceFor, openCursedChest,
  validateWorldEventData,
  makeEventId, settleWorldEventReward, validateWorldEventSave,
} from '../src/rpg/world_events.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
// 순서대로 값을 내는 결정적 rng (함수형 / 엔진형 {next()} 양쪽)
const seq = (...vals) => { let i = 0; return () => vals[Math.min(i++, vals.length - 1)]; };
const seqNext = (...vals) => { let i = 0; return { next: () => vals[Math.min(i++, vals.length - 1)] }; };

// 데이터 무결성
check('data valid', validateWorldEventData().length === 0);
check('shrines 4', SHRINES.length === 4);
check('shrine unknown null', getShrine('nope') === null);

// RNG 양쪽 호환 + 경계
check('drawRng function', drawRng(() => 0.5) === 0.5);
check('drawRng {next()}', drawRng({ next: () => 0.25 }) === 0.25);
check('drawRng 1 clamp', drawRng(() => 1) < 1);
check('drawRng 음수 clamp', drawRng(() => -3) === 0);
check('drawRng 없음 0', drawRng(undefined) === 0 && drawRng(null) === 0);
check('drawRng NaN 0', drawRng(() => NaN) === 0);
check('weightedPick 경계 첫칸', weightedPick([{ id: 'a', weight: 1 }, { id: 'b', weight: 1 }], () => 0).id === 'a');
check('weightedPick 경계 끝칸', weightedPick([{ id: 'a', weight: 1 }, { id: 'b', weight: 1 }], () => 0.999).id === 'b');
check('weightedPick weight0 제외', weightedPick([{ id: 'a', weight: 0 }, { id: 'b', weight: 1 }], () => 0).id === 'b');
check('weightedPick 빈 목록 null', weightedPick([], () => 0) === null);

// 보물 고블린: 등장/생성
check('spawn 성공', rollGoblinSpawn(() => 0.01) === true);
check('spawn 실패', rollGoblinSpawn(() => 0.5) === false);
check('spawn {next()}', rollGoblinSpawn(seqNext(0.01)) === true);
const g1 = createGoblinEncounter({ floor: 1 });
check('goblin 초기 상태', g1.turn === 1 && g1.turnLimit === TREASURE_GOBLIN.turnLimit
  && g1.hp === g1.maxHp && !g1.defeated && !g1.escaped && !g1.rewardClaimed);
check('goblin 층 스케일', createGoblinEncounter({ floor: 3 }).maxHp > g1.maxHp);
check('goblin floor 하한', createGoblinEncounter({ floor: 0 }).floor === 1);

// 고블린: 제한 턴 경계 (닷 반례) — 마지막 턴 처치는 성공, 넘기면 도망
let g = createGoblinEncounter({ floor: 1, turnLimit: 3 });
g = advanceGoblinTurn(g); // turn 2
g = advanceGoblinTurn(g); // turn 3 = turnLimit
check('제한 턴 도달 전 도망 아님', g.turn === 3 && g.escaped === false);
const killAtLimit = applyGoblinDamage(g, 99999, { rng: seq(0.5, 0.5) });
check('제한 턴 경계 처치 성공+보상', killAtLimit.defeated === true && killAtLimit.reward !== null
  && killAtLimit.reward.silver >= TREASURE_GOBLIN.silverMin
  && killAtLimit.reward.silver <= TREASURE_GOBLIN.silverMax);
let gLate = createGoblinEncounter({ floor: 1, turnLimit: 3 });
gLate = advanceGoblinTurn(advanceGoblinTurn(advanceGoblinTurn(gLate))); // turn 4 > 3
check('제한 턴 초과 시 도망', gLate.turn === 4 && gLate.escaped === true);
const lateHit = applyGoblinDamage(gLate, 99999, { rng: seq(0.5, 0.5) });
check('도망 뒤 처치 무효·보상 없음', lateHit.defeated === false && lateHit.reward === null
  && lateHit.reason === 'escaped' && lateHit.dealt === 0);
check('도망 뒤 턴 진행 무효', advanceGoblinTurn(gLate) === gLate);
// turn이 이미 초과한 손상 상태도 도망으로 판정
const stale = { ...createGoblinEncounter({ turnLimit: 2 }), turn: 5 };
check('초과 turn 상태 도망 판정', applyGoblinDamage(stale, 99999).reason === 'escaped');

// 고블린: 보상 1회만 (닷 반례)
const again = applyGoblinDamage(killAtLimit.state, 99999, { rng: seq(0.5, 0.01) });
check('처치 후 재공격 보상 없음', again.reward === null && again.reason === 'already_claimed');
check('처치 후 턴 진행 무효', advanceGoblinTurn(killAtLimit.state) === killAtLimit.state);
check('rewardClaimed 기록', killAtLimit.state.rewardClaimed === true);
// 부분 피해는 보상 없이 hp만 감소, 입력 state 불변
const gBefore = createGoblinEncounter({ floor: 1 });
const partial = applyGoblinDamage(gBefore, 10);
check('부분 피해', partial.defeated === false && partial.reward === null
  && partial.state.hp === gBefore.hp - 10 && gBefore.hp === gBefore.maxHp);
check('음수 피해 0', applyGoblinDamage(gBefore, -50).dealt === 0);
check('state 없음 방어', applyGoblinDamage(null, 10).reason === 'no_state');
// 보상 아이템 추첨 경계
const legKill = applyGoblinDamage(createGoblinEncounter({}), 99999, { rng: seq(0, 0.01) });
check('전설 아이템 추첨', legKill.reward.itemTier === 'legendary');
const noItemKill = applyGoblinDamage(createGoblinEncounter({}), 99999, { rng: seqNext(0, 0.9) });
check('아이템 없음 추첨 {next()}', noItemKill.reward.itemTier === null
  && noItemKill.reward.silver === TREASURE_GOBLIN.silverMin);

// 성소: 추첨/적용/갱신/중첩
check('rollShrine 첫칸', rollShrine(() => 0).id === SHRINES[0].id);
check('rollShrine 끝칸', rollShrine(() => 0.999).id === SHRINES[3].id);
check('rollShrine {next()}', rollShrine(seqNext(0.5)).id === SHRINES[2].id);
const applied = applyShrine([], 'berserker');
check('성소 적용', applied.ok === true && applied.effects.length === 1
  && applied.effects[0].remainingTurns === getShrine('berserker').durationTurns);
const stacked = applyShrine(applied.effects, 'guardian');
check('다른 성소 중첩', stacked.effects.length === 2);
const tickedOnce = tickShrineEffects(stacked.effects);
const refreshed = applyShrine(tickedOnce, 'berserker');
check('같은 성소 갱신(중첩 아님)', refreshed.refreshed === true && refreshed.effects.length === 2
  && refreshed.effects.find((e) => e.shrineId === 'berserker').remainingTurns
    === getShrine('berserker').durationTurns);
check('알 수 없는 성소 거부', applyShrine([], 'nope').ok === false);
check('applyShrine 입력 불변', applied.effects.length === 1);

// 성소: 수정치 합산 (버프+디버프 동시) / 만료 경계
const mods = shrineModifiers([{ shrineId: 'berserker', remainingTurns: 2 }]);
check('성소 버프+디버프 동시', mods.atkPct === 0.25 && mods.defPct === -0.15);
const mods2 = shrineModifiers([
  { shrineId: 'berserker', remainingTurns: 1 },
  { shrineId: 'greed', remainingTurns: 1 },
]);
check('성소 중첩 합산', Math.abs(mods2.atkPct - 0.15) < 1e-9 && mods2.silverPct === 0.4);
check('만료 효과 수정치 제외',
  shrineModifiers([{ shrineId: 'berserker', remainingTurns: 0 }]).atkPct === 0);
let eff = applyShrine([], 'berserker').effects; // duration 3
eff = tickShrineEffects(eff); check('tick1 유지', eff.length === 1 && eff[0].remainingTurns === 2);
eff = tickShrineEffects(eff); check('tick2 유지', eff.length === 1 && eff[0].remainingTurns === 1);
eff = tickShrineEffects(eff); check('tick3 만료 제거', eff.length === 0);
check('tick 알 수 없는 효과 제거', tickShrineEffects([{ shrineId: 'nope', remainingTurns: 5 }]).length === 0);

// 비밀 보물방: 발견 판정 + 수령 1회
check('비밀방 발견', rollSecretRoom(() => 0.01) === true);
check('비밀방 미발견', rollSecretRoom(() => 0.5) === false);
check('발견 보너스', rollSecretRoom(() => 0.2, { discoveryBonus: 0.2 }) === true);
check('발견 확률 상한', rollSecretRoom(() => 0.999, { chance: 2 }) === true);
const room = createSecretRoom({ floor: 2 });
const loot1 = claimSecretRoomLoot(room, seq(0, 0.5)); // silver_pile
check('비밀방 전리품', loot1.ok === true && loot1.loot.id === 'silver_pile'
  && loot1.loot.silver >= 200 && loot1.loot.silver <= 500 && room.claimed === false);
const loot2 = claimSecretRoomLoot(loot1.state, seq(0, 0.5));
check('비밀방 재수령 차단', loot2.ok === false && loot2.reason === 'already_claimed' && loot2.loot === null);
const shrineLoot = claimSecretRoomLoot(createSecretRoom({}), seq(0.85, 0, 0));
check('비밀방 성소 통로', shrineLoot.loot.id === 'shrine_passage'
  && getShrine(shrineLoot.loot.shrineId) !== null);
const legLoot = claimSecretRoomLoot(createSecretRoom({}), seqNext(0.99, 1));
check('비밀방 전설 보관함 {next()}', legLoot.loot.id === 'legendary_cache'
  && legLoot.loot.itemTier === 'legendary' && legLoot.loot.silver <= 800);
check('loot 가중치 합', SECRET_ROOM.loot.reduce((s, e) => s + e.weight, 0) === 100);

// 저주받은 궤짝: 판정/저항 경계/개봉 1회
check('저주 확률 기본', curseChanceFor({}) === CURSED_CHEST.curseChance);
check('저주 저항 하한', curseChanceFor({ curseResist: 1 }) === CURSED_CHEST.curseChanceMin);
check('저주 확률 상한', curseChanceFor({ curseChance: 5 }) === CURSED_CHEST.curseChanceMax);
const chest = createCursedChest({});
const cursedOpen = openCursedChest(chest, seq(0.1, 0.5)); // 0.1 < 0.3 저주
check('저주 판정', cursedOpen.ok === true && cursedOpen.cursed === true
  && cursedOpen.curse.id === 'chest_curse'
  && cursedOpen.loot.silver >= CURSED_CHEST.cursedSilverMin
  && cursedOpen.loot.silver <= CURSED_CHEST.cursedSilverMax
  && cursedOpen.loot.itemTier === null && chest.opened === false);
const reopen = openCursedChest(cursedOpen.state, seq(0.9, 0.5, 0.1));
check('궤짝 재개봉 차단', reopen.ok === false && reopen.reason === 'already_opened' && reopen.loot === null);
const safeOpen = openCursedChest(createCursedChest({}), seqNext(0.9, 0.5, 0.1));
check('비저주 판정 {next()}', safeOpen.cursed === false && safeOpen.curse === null
  && safeOpen.loot.itemTier === 'rare'
  && safeOpen.loot.silver >= CURSED_CHEST.silverMin
  && safeOpen.loot.silver <= CURSED_CHEST.silverMax);
const resisted = openCursedChest(createCursedChest({}), seq(0.1, 0.5, 0.9), { curseResist: 1 });
check('저항으로 저주 회피', resisted.cursed === false);
check('궤짝 state 없음 방어', openCursedChest(null, seq(0)).reason === 'no_state');


// 닷 반례: 사건 보상과 수령 상태를 함께 저장 — 재로딩 후 재 정산해도 1회만
{
  const eventId = makeEventId('save1', 7, 'goblin');
  check('makeEventId 형식', eventId === 'goblin_save1_7');
  check('makeEventId 잘못된 입력 null', makeEventId('bad id!', 1) === null
    && makeEventId('save1', -1) === null);
  // 고블린 처치 보상 -> 정산 -> 저장(JSON 왕복) -> 같은 사건 재 정산 차단
  const enc = createGoblinEncounter({ eventId });
  const kill = applyGoblinDamage(enc, 99999, { rng: seq(0.5, 0.5) });
  check('정산 전 보상 존재', kill.reward !== null && kill.state.rewardClaimed === true);
  const save0 = Object.freeze({ silver: 100, claimedEventIds: Object.freeze([]) });
  const settled = settleWorldEventReward(save0, kill.state.eventId, kill.reward);
  check('보상 정산 은화+수령기록 동시', settled.ok
    && settled.save.silver === 100 + kill.reward.silver
    && settled.save.claimedEventIds.includes(eventId) && save0.silver === 100);
  const reloaded = JSON.parse(JSON.stringify({
    save: settled.save, eventState: kill.state,
  }));
  check('재로딩 저장본 검증 통과', validateWorldEventSave(reloaded.save).ok);
  const replay = settleWorldEventReward(reloaded.save, eventId, kill.reward);
  check('재로딩 후 재 정산 무변경', !replay.ok && replay.reason === 'already_claimed'
    && replay.save === reloaded.save && replay.silverGranted === 0);
  check('재로딩 사건 재공격 보상 없음',
    applyGoblinDamage(reloaded.eventState, 99999).reason === 'already_claimed');
  // 비밀방/궤짝도 같은 정산 경로로 1회만
  const roomId = makeEventId('save1', 8, 'secret_room');
  const loot = claimSecretRoomLoot(createSecretRoom({ eventId: roomId }), seq(0, 0.5));
  const sRoom = settleWorldEventReward(reloaded.save, roomId, loot.loot);
  check('비밀방 보상 정산', sRoom.ok && sRoom.save.silver === reloaded.save.silver + loot.loot.silver);
  check('비밀방 재 정산 차단',
    settleWorldEventReward(sRoom.save, roomId, loot.loot).reason === 'already_claimed');
  const chestId = makeEventId('save1', 9, 'cursed_chest');
  const opened = openCursedChest(createCursedChest({ eventId: chestId }), seq(0.9, 0.5, 0.9));
  const sChest = settleWorldEventReward(sRoom.save, chestId, opened.loot);
  check('궤짝 보상 정산', sChest.ok
    && sChest.save.claimedEventIds.length === 3);
  check('궤짝 재 정산 차단',
    settleWorldEventReward(sChest.save, chestId, opened.loot).save === sChest.save);
  // 잘못된 입력은 저장본 무변경
  check('eventId 없으면 정산 거부',
    settleWorldEventReward(sChest.save, '', { silver: 10 }).save === sChest.save);
  check('음수/NaN/Infinity/문자열 보상 거부 무변경',
    settleWorldEventReward(sChest.save, 'x_1', { silver: -5 }).reason === 'invalid_reward'
    && settleWorldEventReward(sChest.save, 'x_1', { silver: NaN }).save === sChest.save
    && settleWorldEventReward(sChest.save, 'x_1', { silver: Infinity }).save === sChest.save
    && settleWorldEventReward(sChest.save, 'x_1', { silver: '18' }).save === sChest.save);
  check('중복 claimed 저장본 검증 실패',
    !validateWorldEventSave({ silver: 0, claimedEventIds: ['a', 'a'] }).ok);
  check('손상 은화 저장본 검증 실패',
    !validateWorldEventSave({ silver: -1, claimedEventIds: [] }).ok);
}


// 닷 정정 7835072450: 소수 잔액은 0/내림 취급 금지, 그대로 보존 (#96·#108 기준)
{
  const fracSave = Object.freeze({ silver: 287.20896, claimedEventIds: Object.freeze([]) });
  const fracSettled = settleWorldEventReward(fracSave, 'frac_1', { silver: 18 });
  check('소수 잔액 287.20896+18=305.20896 보존', fracSettled.ok
    && fracSettled.save.silver === 305.20896 && fracSettled.silverGranted === 18
    && fracSettled.save.claimedEventIds.includes('frac_1') && fracSave.silver === 287.20896);
  check('소수 잔액 저장본 검증 통과', validateWorldEventSave(fracSave).ok
    && validateWorldEventSave(fracSettled.save).ok);
  // 소수 잔액에서 보상 0: 잔액 그대로, 수령 기록만 원자적으로 추가
  const zeroSettled = settleWorldEventReward(fracSave, 'frac_zero', { silver: 0 });
  check('소수 잔액 보상 0 보존', zeroSettled.ok && zeroSettled.save.silver === 287.20896
    && zeroSettled.silverGranted === 0
    && zeroSettled.save.claimedEventIds.includes('frac_zero'));
  // 소수 보상도 내림 없이 그대로 가산
  const fracReward = settleWorldEventReward(fracSave, 'frac_reward', { silver: 1.5 });
  check('소수 보상 287.20896+1.5=288.70896', fracReward.ok
    && fracReward.save.silver === 288.70896 && fracReward.silverGranted === 1.5);
  // 재시도/재로딩 멱등: 같은 eventId는 보상 0, 원본 참조 보존
  const fracReloaded = JSON.parse(JSON.stringify(fracSettled.save));
  const fracReplay = settleWorldEventReward(fracReloaded, 'frac_1', { silver: 18 });
  check('소수 잔액 재로딩 재 정산 멱등', !fracReplay.ok
    && fracReplay.reason === 'already_claimed' && fracReplay.silverGranted === 0
    && fracReplay.save === fracReloaded && fracReloaded.silver === 305.20896);
  check('소수 잔액 같은 객체 재시도 멱등',
    settleWorldEventReward(fracSettled.save, 'frac_1', { silver: 18 }).save === fracSettled.save);
  // 오염 잔액은 0으로 덮지 않고 무변경 거부 (원본 참조 보존)
  for (const bad of [-1, -0.5, NaN, Infinity, -Infinity, '287.20896', null, undefined, true, {}]) {
    const badSave = { silver: bad, claimedEventIds: [] };
    const rejected = settleWorldEventReward(badSave, 'frac_bad', { silver: 18 });
    check(`오염 잔액 거부 무변경 ${String(bad)}`, !rejected.ok
      && rejected.reason === 'invalid_silver' && rejected.silverGranted === 0
      && rejected.save === badSave && badSave.claimedEventIds.length === 0
      && !validateWorldEventSave(badSave).ok);
  }
  // 합산이 Infinity가 되는 경우도 무변경 거부
  const hugeSave = { silver: 1e308, claimedEventIds: [] };
  const overflow = settleWorldEventReward(hugeSave, 'frac_huge', { silver: 1e308 });
  check('합산 overflow 무변경 거부', !overflow.ok && overflow.save === hugeSave
    && overflow.silverGranted === 0 && hugeSave.claimedEventIds.length === 0);
}

console.log(`rpg_world_events_test: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
