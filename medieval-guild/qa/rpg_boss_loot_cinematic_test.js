// boss_loot_cinematic.js 단위 테스트 (MUSE, 블록 Z1) — node 실행 전용.
// 실행: node medieval-guild/qa/rpg_boss_loot_cinematic_test.js
import {
  BOSS_KINDS, PAR_TIME_MS, RANK_BONUS_PCT, FIRST_KILL_BONUS_SILVER,
  BEAM_STYLES, normalizeBossKind, parTimeMs, canonicalActBossReceiptId,
  firstKillBonusSilver, evaluateClearRank, classifyDropBeam,
  buildLootFountain, buildCinematicPlan, createBossLootState,
  settleBossLoot, serializeBossLootState, deserializeBossLootState,
  validateBossLootData,
} from '../src/rpg/boss_loot_cinematic.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const eq = (a, b) => Math.abs(a - b) < 1e-9;
const rank = (over) => evaluateClearRank({
  bossKind: 'act_boss', act: 1, elapsedMs: 60000, deaths: 0, potionsUsed: 0, ...over,
});

/* ── 기본 데이터/정규화 ── */
check('보스 종류 2종', BOSS_KINDS.join(',') === 'act_boss,rift_boss');
check('보스 종류 별칭', normalizeBossKind('boss') === 'act_boss'
  && normalizeBossKind('rift') === 'rift_boss'
  && normalizeBossKind('균열보스') === 'rift_boss'
  && normalizeBossKind('normal') === null && normalizeBossKind(null) === null);
check('par 시간 액트 증가', PAR_TIME_MS.act1 < PAR_TIME_MS.act2
  && PAR_TIME_MS.act2 < PAR_TIME_MS.act3 && PAR_TIME_MS.act3 < PAR_TIME_MS.act4);
check('par 조회', parTimeMs('act_boss', 1) === 120000 && parTimeMs('act_boss', 5) === null
  && parTimeMs('rift_boss', null, 1) === 180000 && parTimeMs('rift_boss', null, 3) === 210000);
check('R 영수증 형식 재현', canonicalActBossReceiptId('enc1', 'act1_corruption_queen')
  === 'act-boss-defeat:enc1:act1_corruption_queen'
  && canonicalActBossReceiptId('a:b', 'boss') === null);
check('첫 처치 보너스 표', firstKillBonusSilver('act_boss', 1) === 500
  && firstKillBonusSilver('act_boss', 4) === 4000
  && firstKillBonusSilver('rift_boss', null, 2) === 1750
  && firstKillBonusSilver('act_boss', 9) === null);
check('랭크 보너스 비율 순서', RANK_BONUS_PCT.S > RANK_BONUS_PCT.A
  && RANK_BONUS_PCT.A > RANK_BONUS_PCT.B && RANK_BONUS_PCT.B > RANK_BONUS_PCT.C);
check('데이터 자가 점검', validateBossLootData().length === 0);

/* ── 랭크 산출 ── */
const perfect = rank({});
check('완벽한 기록 S 100점', perfect.ok && perfect.rank === 'S' && perfect.score === 100
  && perfect.breakdown.time === 50 && perfect.breakdown.survival === 30
  && perfect.breakdown.potion === 20 && perfect.capsApplied.length === 0);
check('par 75% 무사망 물약2 S', rank({ elapsedMs: 90000, potionsUsed: 2 }).rank === 'S');
check('par 정각 무사망 무물약 A', rank({ elapsedMs: 120000 }).rank === 'A'
  && rank({ elapsedMs: 120000 }).score === 84);
check('par 1.5배 정각은 A, 초과하면 B', rank({ elapsedMs: 180000 }).rank === 'A'
  && rank({ elapsedMs: 180001 }).rank === 'B');
check('매우 느리면 C 캡', rank({ elapsedMs: 400000 }).rank === 'C'
  && rank({ elapsedMs: 400000 }).capsApplied.includes('elapsed_over_2_5x_par'));
check('빠르지만 사망 1회면 최대 A', rank({ deaths: 1 }).rank === 'A'
  && rank({ deaths: 1 }).capsApplied.includes('death_occurred'));
check('사망 3회면 최대 B', rank({ deaths: 3 }).rank === 'B');
check('물약 11개면 최대 B', rank({ potionsUsed: 11 }).rank === 'B'
  && rank({ potionsUsed: 11 }).capsApplied.includes('potions_11_or_more'));
check('물약 구간 점수', rank({ potionsUsed: 5 }).breakdown.potion === 11
  && rank({ potionsUsed: 10 }).breakdown.potion === 6
  && rank({ potionsUsed: 99 }).breakdown.potion === 2);
check('생존 구간 점수', rank({ deaths: 2 }).breakdown.survival === 8
  && rank({ deaths: 9 }).breakdown.survival === 0);
check('타임스탬프로 경과 산출', (() => {
  const r = evaluateClearRank({
    bossKind: 'act_boss', act: 1, startedAtMs: 1000, defeatedAtMs: 61000,
    deaths: 0, potionsUsed: 0,
  });
  return r.elapsedMs === 60000 && r.elapsedSource === 'timestamps' && r.rank === 'S';
})());
check('균열 보스 랭크', evaluateClearRank({
  bossKind: 'rift_boss', riftTier: 1, elapsedMs: 90000, deaths: 0, potionsUsed: 0,
}).rank === 'S');

/* ── 시간 기록 없음: 0초/S 금지 (DOT) ── */
const noTime = evaluateClearRank({ bossKind: 'act_boss', act: 1, deaths: 0, potionsUsed: 0 });
check('시간 없음 랭크 없음', noTime.ok && noTime.rank === null && noTime.score === null
  && noTime.elapsedMs === null && noTime.reason === 'missing_elapsed_time'
  && noTime.breakdown.time === null);
check('elapsedMs 0은 기록 없음', rank({ elapsedMs: 0 }).rank === null
  && rank({ elapsedMs: 0 }).elapsedMs === null);
check('시작=종료 타임스탬프도 기록 없음', evaluateClearRank({
  bossKind: 'act_boss', act: 1, startedAtMs: 5000, defeatedAtMs: 5000,
  deaths: 0, potionsUsed: 0,
}).rank === null);
check('종료만 있으면 기록 없음', evaluateClearRank({
  bossKind: 'act_boss', act: 1, defeatedAtMs: 5000, deaths: 0, potionsUsed: 0,
}).rank === null);
check('음수 시간 거부', !rank({ elapsedMs: -1 }).ok
  && rank({ elapsedMs: -1 }).reason === 'invalid_elapsed_time');
check('NaN 시간 거부', !rank({ elapsedMs: NaN }).ok);
check('문자열 시간 거부', !rank({ elapsedMs: '60000' }).ok);
check('시작>종료 거부', !evaluateClearRank({
  bossKind: 'act_boss', act: 1, startedAtMs: 9000, defeatedAtMs: 1000,
  deaths: 0, potionsUsed: 0,
}).ok);
check('사망 음수/소수 거부', !rank({ deaths: -1 }).ok && !rank({ deaths: 0.5 }).ok);
check('물약 NaN 거부', !rank({ potionsUsed: NaN }).ok);
check('사망/물약 미입력은 가정 표시+최대 A', (() => {
  const r = evaluateClearRank({ bossKind: 'act_boss', act: 1, elapsedMs: 60000 });
  return r.rank === 'A' && r.warnings.includes('deaths_assumed_zero')
    && r.capsApplied.includes('unverified_deaths_or_potions');
})());
check('잘못된 액트 거부', !rank({ act: 5 }).ok && !rank({ act: '1' }).ok);
check('랭크 평가 오염 입력 무예외', !evaluateClearRank(null).ok
  && !evaluateClearRank(JSON.parse('{"__proto__":{}}')).ok);

/* ── 빛기둥 분류 ── */
check('유니크 금 빛기둥', classifyDropBeam({ kind: 'weapon', grade: 'unique' }).color === 'gold');
check('전설 별칭도 유니크 빛기둥', classifyDropBeam({ kind: 'weapon', grade: 'legendary' }).beamTier === 'unique');
check('세트 초록 빛기둥', classifyDropBeam({ kind: 'armor', grade: 'set' }).color === 'green');
check('룬/보석 빛기둥', classifyDropBeam({ kind: 'rune', grade: null }).color === 'orange'
  && classifyDropBeam({ kind: 'gem', grade: null }).color === 'cyan');
check('일반/매직/물약 빛기둥 없음', classifyDropBeam({ kind: 'weapon', grade: 'normal' }) === null
  && classifyDropBeam({ kind: 'weapon', grade: 'magic' }) === null
  && classifyDropBeam({ kind: 'potion', grade: null }) === null
  && classifyDropBeam(null) === null);
check('빛기둥 높이 순서', BEAM_STYLES.unique.height > BEAM_STYLES.set.height
  && BEAM_STYLES.set.height > BEAM_STYLES.rare.height);

/* ── 전리품 분수 ── */
const drops = [
  { dropId: 'drop:kill1:0', kind: 'weapon', grade: 'unique', status: 'available' },
  { dropId: 'drop:kill1:1', kind: 'armor', grade: 'set', status: 'available' },
  { dropId: 'drop:kill1:2', kind: 'rune', grade: null, detail: 'el', status: 'available' },
  { dropId: 'drop:kill1:3', kind: 'weapon', grade: 'normal', status: 'available' },
  { dropId: 'drop:kill1:4', kind: 'gem', grade: null, status: 'consumed' },
];
const fountain = buildLootFountain({ receiptId: 'act-boss-defeat:enc1:act1_corruption_queen', silver: 1000, drops });
check('분수 생성', fountain.ok && fountain.grantsLoot === false && fountain.particles.length > 0);
check('분수 파티클 합=은화', eq(fountain.particles.reduce((s, p) => s + p.value, 0), 1000));
check('빛기둥은 유니크/세트/룬만', fountain.beams.length === 3
  && fountain.beams[fountain.beams.length - 1].beamTier === 'unique');
check('소비된 드롭 제외', fountain.skippedDropIds.includes('drop:kill1:4')
  && !fountain.dropIds.includes('drop:kill1:4'));
check('일반 드롭은 plain 참조', fountain.plainDropIds.join() === 'drop:kill1:3'
  && fountain.dropIds.length === 4);
check('분수 결정론(재생 동일)', JSON.stringify(buildLootFountain({
  receiptId: 'act-boss-defeat:enc1:act1_corruption_queen', silver: 1000, drops,
})) === JSON.stringify(fountain));
check('다른 영수증은 다른 분수 기하', JSON.stringify(buildLootFountain({
  receiptId: 'act-boss-defeat:enc2:act1_corruption_queen', silver: 1000, drops,
}).particles) !== JSON.stringify(fountain.particles));
const dupFountain = buildLootFountain({
  receiptId: 'r1', silver: 100,
  drops: [drops[0], drops[0], { kind: 'weapon', grade: 'unique' }],
});
check('중복 dropId 한 번만', dupFountain.beams.length === 1
  && dupFountain.warnings.some((w) => w.startsWith('duplicate_drop_id:'))
  && dupFountain.warnings.includes('drop_without_id_skipped'));
const decimalFountain = buildLootFountain({ receiptId: 'r2', silver: 287.2089609, drops: [] });
check('소수 은화 분수 합 보존', Math.abs(
  decimalFountain.particles.reduce((s, p) => s + p.value, 0) - 287.2089609) < 1e-9);
check('은화 0이면 파티클 없음', buildLootFountain({ receiptId: 'r3', silver: 0 }).particles.length === 0);
check('reducedMotion 파티클 축소·합 동일', (() => {
  const f = buildLootFountain({ receiptId: 'r4', silver: 100000, reducedMotion: true });
  return f.particles.length <= 12
    && eq(f.particles.reduce((s, p) => s + p.value, 0), 100000);
})());
check('분수 잘못된 입력 거부', !buildLootFountain({ silver: 100 }).ok
  && !buildLootFountain({ receiptId: 'r', silver: -5 }).ok
  && !buildLootFountain({ receiptId: 'r', silver: NaN }).ok
  && !buildLootFountain(null).ok);

/* ── 멱등 정산 원장 ── */
const defeat = {
  schema: 'act_boss_defeat_record_v1',
  receiptId: 'act-boss-defeat:enc1:act1_corruption_queen',
  encounterId: 'enc1', bossId: 'act1_corruption_queen', act: 1,
  defeatedAtMs: 61000,
};
const settleInput = {
  defeat, bossKind: 'act_boss', startedAtMs: 1000,
  deaths: 0, potionsUsed: 0, baseSilver: 1000, drops,
};
const s0 = createBossLootState();
const first = settleBossLoot(s0, settleInput);
check('첫 정산 성공', first.ok && !first.duplicate && first.state !== s0);
check('S랭크+첫 처치 합산', first.settlement.rank === 'S'
  && first.settlement.rankBonusSilver === 250
  && first.settlement.firstKillBonusSilver === FIRST_KILL_BONUS_SILVER.act1
  && first.settlement.bonusSilver === 750
  && first.settlement.totalSilver === 1750
  && first.settlement.isFirstKill === true);
check('합산 계약 명시', first.settlement.mergeInstruction
  === 'add_bonus_only_or_replace_total_not_both');
check('R/W ID 그대로 참조', first.settlement.receiptId === defeat.receiptId
  && first.settlement.dropIds.includes('drop:kill1:0'));
check('분수 은화=총액', eq(first.settlement.fountain.silver, 1750)
  && eq(first.settlement.fountain.particles.reduce((s, p) => s + p.value, 0), 1750));

const replay = settleBossLoot(first.state, settleInput);
check('같은 영수증 재호출 멱등', replay.ok && replay.duplicate
  && replay.state === first.state && replay.settlement === first.settlement);
const replayChanged = settleBossLoot(first.state, {
  ...settleInput, startedAtMs: 60000, deaths: 5, potionsUsed: 99,
  baseSilver: 999999, drops: [],
});
check('값 바꿔 재호출해도 원래 정산', replayChanged.duplicate
  && replayChanged.settlement.totalSilver === 1750
  && replayChanged.settlement.rank === 'S');
check('같은 영수증 다른 보스 conflict', (() => {
  const r = settleBossLoot(first.state, {
    receiptId: defeat.receiptId, bossId: 'act2_sand_lord', bossKind: 'act_boss',
    act: 2, elapsedMs: 60000, deaths: 0, potionsUsed: 0, baseSilver: 100,
  });
  return !r.ok && r.reason === 'receipt_conflict' && r.state === first.state;
})());

const secondKill = settleBossLoot(first.state, {
  defeat: { ...defeat, receiptId: 'act-boss-defeat:enc2:act1_corruption_queen', encounterId: 'enc2' },
  bossKind: 'act_boss', startedAtMs: 1000, deaths: 0, potionsUsed: 0,
  baseSilver: 1000, drops: [],
});
check('두 번째 처치는 첫 처치 보너스 없음', secondKill.ok
  && secondKill.settlement.isFirstKill === false
  && secondKill.settlement.firstKillBonusSilver === 0
  && secondKill.settlement.totalSilver === 1250);
const otherBoss = settleBossLoot(secondKill.state, {
  receiptId: 'act-boss-defeat:enc3:act2_sand_lord', encounterId: 'enc3',
  bossId: 'act2_sand_lord', bossKind: 'act_boss', act: 2,
  elapsedMs: 75000, deaths: 0, potionsUsed: 0, baseSilver: 2000, drops: [],
});
check('다른 보스는 각자 첫 처치', otherBoss.ok && otherBoss.settlement.isFirstKill
  && otherBoss.settlement.firstKillBonusSilver === 1000);
const hardMode = settleBossLoot(otherBoss.state, {
  receiptId: 'act-boss-defeat:enc4:act1_corruption_queen', encounterId: 'enc4',
  bossId: 'act1_corruption_queen', bossKind: 'act_boss', act: 1,
  difficulty: 'hard', elapsedMs: 60000, deaths: 0, potionsUsed: 0,
  baseSilver: 1000, drops: [],
});
check('난이도 다르면 첫 처치 별도', hardMode.ok && hardMode.settlement.isFirstKill === true);

/* ── 시간 없음 정산: 랭크 보너스만 0 ── */
const noTimeSettle = settleBossLoot(createBossLootState(), {
  receiptId: 'act-boss-defeat:enc9:act1_corruption_queen', encounterId: 'enc9',
  bossId: 'act1_corruption_queen', bossKind: 'act_boss', act: 1,
  deaths: 0, potionsUsed: 0, baseSilver: 1000, drops: [],
});
check('시간 없음 정산은 랭크/보너스 없음', noTimeSettle.ok
  && noTimeSettle.settlement.rank === null
  && noTimeSettle.settlement.rankBonusSilver === 0
  && noTimeSettle.settlement.firstKillBonusSilver === 500
  && noTimeSettle.settlement.totalSilver === 1500);
check('시간 없음 재호출도 S로 안 바뀜', settleBossLoot(noTimeSettle.state, {
  receiptId: 'act-boss-defeat:enc9:act1_corruption_queen', encounterId: 'enc9',
  bossId: 'act1_corruption_queen', bossKind: 'act_boss', act: 1,
  elapsedMs: 1000, deaths: 0, potionsUsed: 0, baseSilver: 1000, drops: [],
}).settlement.rank === null);

/* ── 균열 보스/소수 은화 ── */
const rift = settleBossLoot(createBossLootState(), {
  receiptId: 'rift-defeat:run7:rift_warden', bossId: 'rift_warden',
  bossKind: 'rift_boss', riftTier: 3, elapsedMs: 100000,
  deaths: 0, potionsUsed: 1, baseSilver: 287.2089609, drops: [],
});
check('균열 보스 정산', rift.ok && rift.settlement.rank === 'S'
  && rift.settlement.firstKillBonusSilver === 2000);
check('소수 은화 반올림 없음', Math.abs(rift.settlement.rankBonusSilver
  - 287.2089609 * 0.25) < 1e-12
  && Math.abs(rift.settlement.totalSilver
    - (287.2089609 + 287.2089609 * 0.25 + 2000)) < 1e-9);

/* ── 거부 시 state 무변경·영수증 미소모 ── */
const badBase = settleBossLoot(s0, { ...settleInput, baseSilver: -1 });
check('음수 baseSilver 거부', !badBase.ok && badBase.state === s0);
const badDeaths = settleBossLoot(s0, { ...settleInput, deaths: -1 });
check('잘못된 사망 수 거부 후 재시도 가능', !badDeaths.ok && badDeaths.state === s0
  && settleBossLoot(badDeaths.state, settleInput).ok);
check('영수증 형식 불일치 거부', (() => {
  const r = settleBossLoot(s0, { ...settleInput, encounterId: 'other' });
  return !r.ok && r.reason === 'receipt_mismatch' && r.state === s0;
})());
check('영수증/보스 누락 거부', !settleBossLoot(s0, { bossId: 'b', act: 1 }).ok
  && !settleBossLoot(s0, { receiptId: 'r', act: 1 }).ok);
check('손상 state 거부', !settleBossLoot(null, settleInput).ok
  && !settleBossLoot({ schema: 'x' }, settleInput).ok
  && !settleBossLoot(JSON.parse('{"__proto__":{}}'), settleInput).ok);
check('오염 입력 무예외 거부', !settleBossLoot(s0, null).ok
  && !settleBossLoot(s0, JSON.parse('{"__proto__":{"polluted":1}}')).ok
  && ({}).polluted === undefined);
check('던지는 getter 무예외', (() => {
  const evil = {};
  Object.defineProperty(evil, 'receiptId', { get() { throw new Error('boom'); } });
  try { return !settleBossLoot(s0, evil).ok; } catch { return false; }
})());
check('입력 객체 변경 없음', (() => {
  const input = JSON.parse(JSON.stringify(settleInput));
  const snapshot = JSON.stringify(input);
  settleBossLoot(createBossLootState(), input);
  return JSON.stringify(input) === snapshot;
})());
check('동결 입력 정산 가능', settleBossLoot(createBossLootState(),
  Object.freeze({ ...settleInput, drops: Object.freeze(drops.map((d) => Object.freeze({ ...d }))) })).ok);

/* ── 연출 계획: 스킵/재생 지급 불변 ── */
const play = buildCinematicPlan(first.settlement, { mode: 'play' });
const skip = buildCinematicPlan(first.settlement, { mode: 'skip' });
const replayPlan = buildCinematicPlan(first.settlement, { mode: 'replay' });
check('재생 타임라인', play.ok && play.durationMs > 0
  && play.events.some((e) => e.type === 'rank_reveal' && e.rank === 'S')
  && play.events.some((e) => e.type === 'silver_fountain')
  && play.events.filter((e) => e.type === 'loot_beam').length === 3);
check('스킵해도 지급 동일', skip.ok && skip.durationMs === 0
  && skip.totalSilver === play.totalSilver
  && skip.dropIds.join() === play.dropIds.join()
  && skip.payoutDeltaSilver === 0 && play.payoutDeltaSilver === 0);
check('재생해도 지급 동일·결정론', replayPlan.totalSilver === play.totalSilver
  && JSON.stringify(replayPlan.events) === JSON.stringify(play.events)
  && replayPlan.payoutDeltaSilver === 0);
check('연출은 드롭을 지급하지 않음', play.grantsLoot === false && skip.grantsLoot === false);
check('랭크 없음 연출 표기', buildCinematicPlan(noTimeSettle.settlement)
  .events.some((e) => e.type === 'rank_unrecorded'));
check('알 수 없는 모드 거부', !buildCinematicPlan(first.settlement, { mode: 'fast' }).ok);
check('잘못된 정산 연출 거부', !buildCinematicPlan(null).ok
  && !buildCinematicPlan({ receiptId: 'r', totalSilver: -1 }).ok);

/* ── 저장/복원 ── */
const saved = serializeBossLootState(otherBoss.state);
check('직렬화', typeof saved === 'string');
const restored = deserializeBossLootState(saved);
check('복원 후 멱등 유지', restored.ok
  && settleBossLoot(restored.state, settleInput).duplicate
  && settleBossLoot(restored.state, {
    receiptId: 'act-boss-defeat:enc5:act1_corruption_queen', encounterId: 'enc5',
    bossId: 'act1_corruption_queen', bossKind: 'act_boss', act: 1,
    elapsedMs: 60000, deaths: 0, potionsUsed: 0, baseSilver: 1000, drops: [],
  }).settlement.isFirstKill === false);
check('손상 JSON 거부', !deserializeBossLootState('{oops').ok
  && !deserializeBossLootState(null).ok
  && serializeBossLootState(null) === null);
check('총액 조작 state 거부', (() => {
  const tampered = JSON.parse(saved);
  const key = Object.keys(tampered.entries)[0];
  tampered.entries[key].totalSilver += 10000;
  return !deserializeBossLootState(JSON.stringify(tampered)).ok;
})());
check('첫 처치 원장 조작 거부', (() => {
  const tampered = JSON.parse(saved);
  tampered.firstKillBossKeys = [];
  return !deserializeBossLootState(JSON.stringify(tampered)).ok;
})());
check('중복 영수증 원장 거부', (() => {
  const tampered = JSON.parse(saved);
  tampered.settledReceiptIds.push(tampered.settledReceiptIds[0]);
  return !deserializeBossLootState(JSON.stringify(tampered)).ok;
})());

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
