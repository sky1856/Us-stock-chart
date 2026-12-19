// dungeon_encounters.js 단위 테스트 (MUSE) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_dungeon_encounters_test.js
import {
  FLOOR_MIN, FLOOR_MAX, ENCOUNTERS, drawRng, getEncounter, encountersForFloor,
  rollEncounter, createEncounterEvent, resolveEncounterChoice,
  validateEncounterData, validateEncounterSave,
} from '../src/rpg/dungeon_encounters.js';
import defaultExport from '../src/rpg/dungeon_encounters.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
// 순서대로 값을 내는 결정적 rng (함수형 / 엔진형 {next()} 양쪽) + 소비 횟수 기록
const seq = (...vals) => {
  let i = 0;
  const fn = () => vals[Math.min(i++, vals.length - 1)];
  fn.draws = () => i;
  return fn;
};
const seqNext = (...vals) => {
  let i = 0;
  return { next: () => vals[Math.min(i++, vals.length - 1)], draws: () => i };
};
const frozenSave = (silver, extra = {}) => Object.freeze({
  silver, claimedEventIds: Object.freeze([]), ...extra,
});

// ---------------------------------------------------------- 데이터 무결성
check('data valid', validateEncounterData().length === 0);
check('encounters 30종 이상', ENCOUNTERS.length >= 30);
check('encounter id 중복 없음',
  new Set(ENCOUNTERS.map((e) => e.id)).size === ENCOUNTERS.length);
for (const kind of ['merchant', 'altar', 'chest', 'trap', 'mercenary']) {
  check(`${kind} 존재`, ENCOUNTERS.some((e) => e.kind === kind));
}
check('모든 인카운터 선택지 2개 이상 + leave',
  ENCOUNTERS.every((e) => e.choices.length >= 2 && e.choices.some((c) => c.id === 'leave')));
check('모든 층 인카운터 3종 이상',
  Array.from({ length: FLOOR_MAX - FLOOR_MIN + 1 }, (_, i) => FLOOR_MIN + i)
    .every((f) => encountersForFloor(f).length >= 3));
check('getEncounter 미지 null', getEncounter('nope') === null);
check('default export 일치', defaultExport.ENCOUNTERS === ENCOUNTERS
  && defaultExport.resolveEncounterChoice === resolveEncounterChoice);

// ---------------------------------------------------------- RNG 양쪽 호환
check('drawRng 함수형', drawRng(() => 0.5) === 0.5);
check('drawRng {next()}', drawRng({ next: () => 0.25 }) === 0.25);
check('drawRng 경계 0/0.999999 정상', drawRng(() => 0) === 0 && drawRng(() => 0.999999) === 0.999999);
// 누락·비정상 RNG는 성공값 0으로 고치지 않고 NaN(오류)으로 보고한다 (닷 반례)
for (const [label, badRng] of [
  ['undefined', undefined], ['null', null], ['숫자', 0.5], ['문자열', 'rng'],
  ['빈 객체', {}], ['next 비함수', { next: 0.5 }], ['next null', { next: null }],
  ['NaN 반환', () => NaN], ['Infinity 반환', () => Infinity],
  ['-Infinity 반환', () => -Infinity], ['1 반환(범위 밖)', () => 1],
  ['1.5 반환', () => 1.5], ['음수 반환', () => -0.001],
  ['문자열 반환', () => '0.1'], ['null 반환', () => null],
  ['undefined 반환', () => undefined], ['boolean 반환', () => true],
  ['객체 반환', () => ({})], ['{next} NaN 반환', { next: () => NaN }],
  ['{next} 1 반환', { next: () => 1 }],
  ['예외 던짐', () => { throw new Error('rng boom'); }],
  ['{next} 예외 던짐', { next: () => { throw new Error('rng boom'); } }],
]) {
  check(`drawRng 비정상 ${label} -> NaN`, Number.isNaN(drawRng(badRng)));
}

// ---------------------------------------------------------- 층별 추첨
{
  const rngFn = seq(0.5);
  const rngNext = seqNext(0.5);
  const a = rollEncounter(5, rngFn);
  const b = rollEncounter(5, rngNext);
  check('rollEncounter RNG 양쪽 형식 일치', a !== null && a.id === b.id);
  check('rollEncounter 추첨 정확히 1회', rngFn.draws() === 1 && rngNext.draws() === 1);
  check('rollEncounter 층 범위 내', a.minFloor <= 5 && 5 <= a.maxFloor);
  for (const bad of [0, FLOOR_MAX + 1, 1.5, NaN, '5', null, undefined]) {
    const r = seq(0.5);
    check(`rollEncounter 층 거부 ${String(bad)} (RNG 미소비)`,
      rollEncounter(bad, r) === null && r.draws() === 0);
  }
  check('encountersForFloor 범위 밖 빈 배열',
    encountersForFloor(0).length === 0 && encountersForFloor(FLOOR_MAX + 1).length === 0);
}

// ---------------------------------------------------------- 사건 생성 거부
check('create 미지 인카운터 null',
  createEncounterEvent({ eventId: 'e1', encounterId: 'nope', floor: 1 }) === null);
check('create 빈 eventId null',
  createEncounterEvent({ eventId: '', encounterId: 'merchant_hooded', floor: 1 }) === null);
check('create 층 범위 밖 null (상인 1-10, 11층)',
  createEncounterEvent({ eventId: 'e1', encounterId: 'merchant_hooded', floor: 11 }) === null);
check('create 정상',
  createEncounterEvent({ eventId: 'e1', encounterId: 'merchant_hooded', floor: 1 }).resolved === false);

// ---------------------------------------------------------- 기본 판정/정산
{
  // 저주받은 철상자 open: 성공 확률 0.55, 성공 은화 120-300
  const state = createEncounterEvent({ eventId: 'evt_chest_1', encounterId: 'chest_cursed_iron', floor: 3 });
  const save = frozenSave(1000, { hp: 100, maxHp: 100 });
  const rng = seq(0.1, 0); // 판정 성공, 은화 최소 120
  const r = resolveEncounterChoice(state, save, 'open', rng);
  check('판정 성공+은화 최소', r.ok && r.outcome.success === true
    && r.outcome.rolledSilver === 120 && r.save.silver === 1120);
  check('수락 시 추첨 정확히 2회', rng.draws() === 2);
  check('정산 원자성: 보상+처리ID 한 save',
    r.save.claimedEventIds.includes('evt_chest_1') && r.state.resolved === true);
  check('입력 무변경 (save/state 원본)',
    save.silver === 1000 && save.claimedEventIds.length === 0 && state.resolved === false);

  // 같은 이벤트 ID 재정산: 보상 0·무변경·RNG 미소비 (반례: 중복 ID)
  const rng2 = seq(0.1, 0);
  const replay = resolveEncounterChoice(r.state, r.save, 'open', rng2);
  check('중복 ID 재정산 차단 (already_claimed)',
    !replay.ok && replay.reason === 'already_claimed' && replay.outcome === null
    && replay.save === r.save && replay.state === r.state && rng2.draws() === 0);
  // state를 새로 만들어도 save의 처리 ID가 막는다 (재접속 재생)
  const freshState = createEncounterEvent({ eventId: 'evt_chest_1', encounterId: 'chest_cursed_iron', floor: 3 });
  const rng3 = seq(0.1, 0);
  const replay2 = resolveEncounterChoice(freshState, r.save, 'open', rng3);
  check('재접속 재생 차단 (save 처리ID)', !replay2.ok && replay2.reason === 'already_claimed'
    && replay2.save === r.save && rng3.draws() === 0);

  // 실패 판정: 은화 20-60, hp -18, 저주 효과
  const failRng = seq(0.9, 0.999);
  const fr = resolveEncounterChoice(
    createEncounterEvent({ eventId: 'evt_chest_2', encounterId: 'chest_cursed_iron', floor: 3 }),
    save, 'open', failRng);
  check('판정 실패+페널티', fr.ok && fr.outcome.success === false
    && fr.outcome.rolledSilver === 60 && fr.save.silver === 1060
    && fr.save.hp === 82 && fr.outcome.hpDelta === -18
    && fr.outcome.effect !== null && fr.outcome.effect.id === 'chest_curse');
  check('실패도 추첨 2회', failRng.draws() === 2);
}

// ---------------------------------------------------------- RNG 양쪽 형식 일치 (판정)
{
  const mk = () => createEncounterEvent({ eventId: 'evt_rng', encounterId: 'gambler_old', floor: 5 });
  const a = resolveEncounterChoice(mk(), frozenSave(500), 'bet', seq(0.2, 0.5));
  const b = resolveEncounterChoice(mk(), frozenSave(500), 'bet', seqNext(0.2, 0.5));
  check('resolve RNG 양쪽 형식 일치',
    a.ok && b.ok && a.save.silver === b.save.silver
    && a.outcome.rolledSilver === b.outcome.rolledSilver
    && a.outcome.success === b.outcome.success);
}

// ---------------------------------------------------------- 소수 은화 보존 (반례)
{
  // 287.20896 + 확정 보상: 열쇠공 150 차감 후 400-800, 추첨 0 -> 400
  const state = createEncounterEvent({ eventId: 'evt_frac', encounterId: 'chest_golden_sealed', floor: 20 });
  const save = frozenSave(287.20896 + 150); // 437.20896
  const r = resolveEncounterChoice(state, save, 'use_key', seq(0.5, 0));
  check('소수 은화 보존: 437.20896 - 150 + 400 = 687.20896',
    r.ok && Math.abs(r.save.silver - 687.20896) < 1e-9 && r.save.silver !== 687);
  // 보상만 받는 경우: 287.20896 + 120 = 407.20896
  const r2 = resolveEncounterChoice(
    createEncounterEvent({ eventId: 'evt_frac2', encounterId: 'chest_cursed_iron', floor: 3 }),
    frozenSave(287.20896), 'open', seq(0.1, 0));
  check('소수 은화 보존: 287.20896 + 120 = 407.20896',
    r2.ok && Math.abs(r2.save.silver - 407.20896) < 1e-9);
  check('소수 은화 저장본 검증 통과', validateEncounterSave({ silver: 287.20896 }).ok);
  // 은화 손실이 잔액을 넘으면 0에서 멈추고 소수 잔액만큼만 차감
  const r3 = resolveEncounterChoice(
    createEncounterEvent({ eventId: 'evt_frac3', encounterId: 'merchant_salt_smuggler', floor: 10 }),
    frozenSave(130.5), 'buy_salt', seq(0.9, 0)); // 비용 120, 실패 은화 -40
  check('손실 clamp: 130.5 - 120 - 10.5 = 0',
    r3.ok && r3.save.silver === 0 && r3.outcome.silverDelta === -130.5
    && r3.outcome.rolledSilver === -40);
}

// ---------------------------------------------------------- 오염 입력 거부 (반례, RNG 미소비)
{
  const state = createEncounterEvent({ eventId: 'evt_bad', encounterId: 'chest_cursed_iron', floor: 3 });
  for (const badSilver of ['1000', NaN, Infinity, -1, null, undefined]) {
    const save = Object.freeze({ silver: badSilver, claimedEventIds: Object.freeze([]) });
    const rng = seq(0.1, 0);
    const r = resolveEncounterChoice(state, save, 'open', rng);
    check(`오염 잔액 거부 ${String(badSilver)} (무변경·RNG 미소비)`,
      !r.ok && r.reason === 'invalid_silver' && r.save === save && r.state === state
      && r.outcome === null && rng.draws() === 0);
  }
  const dupSave = Object.freeze({ silver: 100, claimedEventIds: Object.freeze(['a', 'a']) });
  const rngDup = seq(0.1, 0);
  check('중복 처리ID 저장본 거부',
    resolveEncounterChoice(state, dupSave, 'open', rngDup).reason === 'invalid_save'
    && rngDup.draws() === 0);
  const badHp = Object.freeze({ silver: 100, hp: 'full', claimedEventIds: Object.freeze([]) });
  check('오염 hp 거부', resolveEncounterChoice(state, badHp, 'open', seq(0.1, 0)).reason === 'invalid_save');
  check('save 없음 거부', resolveEncounterChoice(state, null, 'open', seq(0.1)).reason === 'no_save');
  check('state 없음 거부', resolveEncounterChoice(null, frozenSave(100), 'open', seq(0.1)).reason === 'no_state');
}

// ---------------------------------------------------------- 무효 선택지/미지/층 거부 (RNG 미소비)
{
  const save = frozenSave(1000);
  const state = createEncounterEvent({ eventId: 'evt_inv', encounterId: 'merchant_hooded', floor: 2 });
  const rng = seq(0.1, 0);
  const r = resolveEncounterChoice(state, save, 'steal_everything', rng);
  check('무효 선택지 거부 (무변경·RNG 미소비)',
    !r.ok && r.reason === 'unknown_choice' && r.save === save && r.state === state && rng.draws() === 0);
  const ghostState = Object.freeze({ eventId: 'evt_g', encounterId: 'nope', floor: 1, resolved: false });
  const rngG = seq(0.1, 0);
  check('미지 인카운터 거부',
    resolveEncounterChoice(ghostState, save, 'leave', rngG).reason === 'unknown_encounter' && rngG.draws() === 0);
  const floorState = Object.freeze({ eventId: 'evt_f', encounterId: 'merchant_hooded', floor: 25, resolved: false });
  const rngF = seq(0.1, 0);
  check('층 범위 밖 거부',
    resolveEncounterChoice(floorState, save, 'leave', rngF).reason === 'floor_out_of_range' && rngF.draws() === 0);
  const noIdState = Object.freeze({ eventId: '', encounterId: 'merchant_hooded', floor: 2, resolved: false });
  check('빈 eventId 거부',
    resolveEncounterChoice(noIdState, save, 'leave', seq(0.1)).reason === 'missing_event_id');
}

// ---------------------------------------------------------- 비용/leave/hp clamp
{
  const state = createEncounterEvent({ eventId: 'evt_cost', encounterId: 'merchant_hooded', floor: 2 });
  const poor = frozenSave(50.25);
  const rng = seq(0.1, 0);
  const r = resolveEncounterChoice(state, poor, 'buy_potion', rng);
  check('은화 부족 거부 (소수 잔액 비교·RNG 미소비)',
    !r.ok && r.reason === 'insufficient_silver' && r.save === poor && rng.draws() === 0);
  // 잔액이 비용과 정확히 같으면 허용
  const exact = resolveEncounterChoice(state, frozenSave(80, { hp: 10, maxHp: 100 }), 'buy_potion', seq(0.9, 0.9));
  check('비용 정확히 일치 허용 + 확정 성공',
    exact.ok && exact.outcome.success === true && exact.save.silver === 0 && exact.save.hp === 40);
  // leave: 보상 0이지만 처리 ID는 기록되고 추첨 2회는 소비 (규약 고정)
  const leaveRng = seq(0.3, 0.7);
  const lr = resolveEncounterChoice(
    createEncounterEvent({ eventId: 'evt_leave', encounterId: 'merchant_hooded', floor: 2 }),
    frozenSave(287.20896), 'leave', leaveRng);
  check('leave 무보상·소수 잔액 그대로·처리ID 기록',
    lr.ok && lr.save.silver === 287.20896 && lr.outcome.silverDelta === 0
    && lr.save.claimedEventIds.includes('evt_leave') && leaveRng.draws() === 2);
  // hp 상한 clamp: 95 + 35 -> 100, 실제 hpDelta 5 보고
  const heal = resolveEncounterChoice(
    createEncounterEvent({ eventId: 'evt_heal', encounterId: 'fountain_healing', floor: 5 }),
    frozenSave(0, { hp: 95, maxHp: 100 }), 'drink', seq(0.1, 0));
  check('hp 상한 clamp', heal.ok && heal.save.hp === 100 && heal.outcome.hpDelta === 5);
  // hp 하한 clamp: 10 - 30 -> 0
  const hurt = resolveEncounterChoice(
    createEncounterEvent({ eventId: 'evt_hurt', encounterId: 'chest_mimic', floor: 10 }),
    frozenSave(0, { hp: 10, maxHp: 100 }), 'open', seq(0.9, 0));
  check('hp 하한 clamp', hurt.ok && hurt.save.hp === 0 && hurt.outcome.hpDelta === -10);
  // hp 없는 save: hpDelta만 보고, save에 hp를 만들지 않음
  const noHp = resolveEncounterChoice(
    createEncounterEvent({ eventId: 'evt_nohp', encounterId: 'fountain_healing', floor: 5 }),
    frozenSave(10), 'drink', seq(0.1, 0));
  check('hp 없는 save는 hpDelta 보고만',
    noHp.ok && noHp.outcome.hpDelta === 35 && !('hp' in noHp.save));
}

// ---------------------------------------------------------- 누락·비정상 RNG 전체 거부 (닷 반례)
// 은화·HP·효과·수령 원장·state가 전부 불변이어야 한다. save/state 참조 동일성으로 증명.
{
  const mkSave = () => Object.freeze({
    silver: 287.20896, hp: 80, maxHp: 100,
    claimedEventIds: Object.freeze(['evt_prior']),
    activeEffects: Object.freeze([Object.freeze({ id: 'prior_effect' })]),
  });
  const unchanged = (r, state, save) => !r.ok && r.reason === 'invalid_rng'
    && r.outcome === null && r.state === state && r.save === save
    && save.silver === 287.20896 && save.hp === 80
    && save.claimedEventIds.length === 1 && save.claimedEventIds[0] === 'evt_prior'
    && save.activeEffects.length === 1 && state.resolved === false;

  // 닷 반례 그대로: RNG를 빼면 밀수꾼 rob가 성공 처리되어 +150 지급되던 문제
  {
    const state = createEncounterEvent({ eventId: 'evt_smuggler_no_rng', encounterId: 'merchant_salt_smuggler', floor: 10 });
    const save = mkSave();
    const r = resolveEncounterChoice(state, save, 'rob', undefined);
    check('닷 반례: RNG 누락 시 밀수꾼 +150 미지급·전부 불변', unchanged(r, state, save));
    // 원장이 소비되지 않았으므로 정상 RNG로 재시도하면 그때 한 번만 정산된다
    const retry = resolveEncounterChoice(state, save, 'rob', seq(0.1, 0));
    check('invalid_rng 후 정상 RNG 재시도 1회 정산',
      retry.ok && retry.outcome.rolledSilver === 150
      && Math.abs(retry.save.silver - 437.20896) < 1e-9
      && retry.save.claimedEventIds.includes('evt_smuggler_no_rng'));
  }

  // 누락/형식 오류 RNG (비용 있는 선택지: 비용도 차감되면 안 됨)
  for (const [label, badRng] of [
    ['undefined', undefined], ['null', null], ['숫자', 0], ['문자열', 'rng'],
    ['빈 객체', {}], ['next 비함수', { next: 0.5 }],
  ]) {
    const state = createEncounterEvent({ eventId: 'evt_no_rng', encounterId: 'merchant_salt_smuggler', floor: 10 });
    const save = mkSave();
    const r = resolveEncounterChoice(state, save, 'buy_salt', badRng);
    check(`RNG 누락/형식오류 ${label} 거부·비용 포함 전부 불변`, unchanged(r, state, save));
  }

  // 첫 추첨(판정) 비정상: 함수형/{next()} 양쪽, 두 번째 추첨은 소비하지 않음
  for (const bad of [NaN, Infinity, -Infinity, -0.001, 1, 1.5, '0.1', null, undefined, true]) {
    for (const make of [seq, seqNext]) {
      const state = createEncounterEvent({ eventId: 'evt_bad_judge', encounterId: 'chest_cursed_iron', floor: 3 });
      const save = mkSave();
      const rng = make(bad, 0);
      const r = resolveEncounterChoice(state, save, 'open', rng);
      check(`첫 추첨 비정상 ${String(bad)} 거부·전부 불변·2차 미소비`,
        unchanged(r, state, save) && rng.draws() === 1);
    }
  }

  // 두 번째 추첨(은화) 비정상: 첫 판정이 성공이어도 전체 거부 (보상·효과·원장 불변)
  for (const bad of [NaN, Infinity, -Infinity, -0.001, 1, 2, '0', null, undefined]) {
    for (const make of [seq, seqNext]) {
      const state = createEncounterEvent({ eventId: 'evt_bad_silver', encounterId: 'altar_ancient_blood', floor: 5 });
      const save = mkSave();
      const rng = make(0.1, bad); // 판정 성공 + 효과(blood_fury) 예정이었음
      const r = resolveEncounterChoice(state, save, 'offer_blood', rng);
      check(`두 번째 추첨 비정상 ${String(bad)} 전체 거부·효과 포함 전부 불변`,
        unchanged(r, state, save) && rng.draws() === 2);
    }
  }

  // RNG가 예외를 던지는 경우 (첫/두 번째 추첨 모두)
  {
    const state = createEncounterEvent({ eventId: 'evt_throw1', encounterId: 'merchant_salt_smuggler', floor: 10 });
    const save = mkSave();
    const r = resolveEncounterChoice(state, save, 'rob', () => { throw new Error('boom'); });
    check('RNG 예외(첫 추첨) 거부·전부 불변', unchanged(r, state, save));
    let calls = 0;
    const state2 = createEncounterEvent({ eventId: 'evt_throw2', encounterId: 'merchant_salt_smuggler', floor: 10 });
    const save2 = mkSave();
    const r2 = resolveEncounterChoice(state2, save2, 'rob', {
      next: () => { calls += 1; if (calls === 2) throw new Error('boom'); return 0.1; },
    });
    check('RNG 예외(두 번째 추첨) 전체 거부·전부 불변',
      unchanged(r2, state2, save2) && calls === 2);
  }

  // rollEncounter도 누락·비정상 RNG면 인카운터를 만들지 않는다
  for (const [label, badRng] of [
    ['undefined', undefined], ['null', null], ['빈 객체', {}],
    ['NaN', () => NaN], ['Infinity', () => Infinity], ['1', () => 1],
    ['음수', () => -0.5], ['문자열 반환', () => '0.5'],
    ['{next} NaN', { next: () => NaN }],
    ['예외', () => { throw new Error('boom'); }],
  ]) {
    check(`rollEncounter 비정상 RNG ${label} -> null`, rollEncounter(5, badRng) === null);
  }
}

// ---------------------------------------------------------- 전 인카운터 스모크 (성공/실패 양쪽)
{
  let smokeOk = true;
  for (const e of ENCOUNTERS) {
    for (const c of e.choices) {
      for (const roll of [0, 0.999]) {
        const state = createEncounterEvent({
          eventId: `smoke_${e.id}_${c.id}_${roll}`, encounterId: e.id, floor: e.minFloor,
        });
        const save = frozenSave(100000, { hp: 500, maxHp: 500 });
        const rng = seq(roll, 0.5);
        const r = resolveEncounterChoice(state, save, c.id, rng);
        const range = r.ok && (r.outcome.success ? c.success : c.failure);
        if (!r.ok || rng.draws() !== 2
          || r.outcome.rolledSilver < range.silverMin
          || r.outcome.rolledSilver > range.silverMax
          || r.save.silver < 0 || save.silver !== 100000) smokeOk = false;
      }
    }
  }
  check('전 인카운터×선택지×성공/실패 스모크', smokeOk);
}

console.log(`rpg_dungeon_encounters_test: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
