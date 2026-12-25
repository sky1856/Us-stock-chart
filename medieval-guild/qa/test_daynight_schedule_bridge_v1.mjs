import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MODULE_ID,
  MODULE_VERSION,
  BLOCK_META,
  DAYNIGHT_PHASE_WINDOWS,
  NPC_PHASE_WINDOWS,
  NPC_IDS,
  NIGHT_EVENT_IDS,
  NIGHT_EVENT_CATALOG,
  NIGHT_EVENT_NAMES_KO,
  bridgeHour,
  planNightSpawns,
  resolveNpcPhase,
  nightIdFor,
  compactNightSpawnHistory,
  DAWN_HOUR,
  NIGHT_START_HOUR,
  CLOCK_TEXT_RULE,
  MAX_COMPLETED_SPAWN_IDS,
} from '../modules/daynight_schedule_bridge_v1.js';

const approx = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} !~= ${expected}`);

test('module identity and frozen metadata/catalogues', () => {
  assert.equal(MODULE_ID, 'daynight_schedule_bridge_v1');
  assert.equal(MODULE_VERSION, '1.1.0');
  assert.deepEqual(BLOCK_META, {
    id: 'daynight_schedule_bridge_v1',
    version: '1.1.0',
    kind: 'pure',
    deps: ['act1_daynight_cycle', 'npc_daily_schedule_v1'],
  });
  assert.deepEqual(NPC_IDS, [
    'blacksmith_bran',
    'innkeeper_mira',
    'merchant_tomas',
    'campfire_dog',
  ]);
  assert.deepEqual(NIGHT_EVENT_IDS, ['night_herald', 'campfire_rumor']);
  assert.deepEqual(NIGHT_EVENT_NAMES_KO, {
    night_herald: '밤의 전령',
    campfire_rumor: '모닥불 뒷소문',
  });
  assert.deepEqual(
    NIGHT_EVENT_CATALOG.map((e) => [e.eventId, e.nameKo, e.locationHint]),
    [
      ['night_herald', '밤의 전령', 'gate_or_watchtower'],
      ['campfire_rumor', '모닥불 뒷소문', 'campfire'],
    ],
  );
  // The two phase systems differ on purpose; pin both tables down.
  assert.deepEqual(
    DAYNIGHT_PHASE_WINDOWS.map((w) => [w.phase, w.startHour, w.endHour, w.wrapsMidnight]),
    [
      ['morning', 6, 10, false],
      ['day', 10, 16.5, false],
      ['sunset', 16.5, 19.5, false],
      ['night', 19.5, 6, true],
    ],
  );
  assert.deepEqual(
    NPC_PHASE_WINDOWS.map((w) => [w.phase, w.startHour, w.endHour, w.wrapsMidnight]),
    [
      ['morning', 6, 11, false],
      ['day', 11, 18, false],
      ['evening', 18, 22, false],
      ['night', 22, 6, true],
    ],
  );
  for (const frozen of [
    BLOCK_META, BLOCK_META.deps, DAYNIGHT_PHASE_WINDOWS, DAYNIGHT_PHASE_WINDOWS[0],
    NPC_PHASE_WINDOWS, NPC_IDS, NIGHT_EVENT_IDS, NIGHT_EVENT_CATALOG,
    NIGHT_EVENT_CATALOG[0], NIGHT_EVENT_NAMES_KO,
  ]) {
    assert.ok(Object.isFrozen(frozen));
  }
});

test('bridgeHour boundary sweep across both phase systems', () => {
  // [hour, clockText, daynightPhase, npcPhase, isNightEventOpen, lantern]
  const cases = [
    [0, '00:00', 'night', 'night', true, 1],
    [5, '05:00', 'night', 'night', true, 1],
    [5.5, '05:30', 'night', 'night', true, 0.5],
    [5.999, '05:59', 'night', 'night', true, 1 - (0.999 ** 2 * (3 - 2 * 0.999))],
    [6, '06:00', 'morning', 'morning', false, 0],
    [9.999, '09:59', 'morning', 'morning', false, 0],
    [10, '10:00', 'day', 'morning', false, 0], // systems diverge here
    [11, '11:00', 'day', 'day', false, 0],
    [16.499, '16:29', 'day', 'day', false, 0],
    [16.5, '16:30', 'sunset', 'day', false, 0],
    [17.75, '17:45', 'sunset', 'day', false, 0.325],
    [18, '18:00', 'sunset', 'evening', false, 0.4212],
    [19, '19:00', 'sunset', 'evening', false, 0.65],
    [19.25, '19:15', 'sunset', 'evening', false, 0.825],
    [19.5, '19:30', 'night', 'evening', true, 1], // events open, NPCs still evening
    [22, '22:00', 'night', 'night', true, 1],
    [23.999, '23:59', 'night', 'night', true, 1],
  ];
  for (const [hour, clockText, daynightPhase, npcPhase, open, lantern] of cases) {
    const r = bridgeHour(hour);
    assert.equal(r.ok, true, `hour=${hour}`);
    assert.equal(r.hour, hour);
    assert.equal(r.clockText, clockText, `hour=${hour}`);
    assert.equal(r.daynightPhase, daynightPhase, `hour=${hour}`);
    assert.equal(r.npcPhase, npcPhase, `hour=${hour}`);
    assert.equal(r.isNightEventOpen, open, `hour=${hour}`);
    approx(r.lanternIntensity, lantern);
    assert.deepEqual(r.nightEventIds, open ? ['night_herald', 'campfire_rumor'] : []);
    assert.equal(r.applied, false);
    assert.equal(r.verified, false);
    assert.ok(Object.isFrozen(r) && Object.isFrozen(r.nightEventIds));
  }
});

test('bridgeHour rejects out-of-range / non-number hours, no wrapping', () => {
  for (const bad of [24, 24.0, 25, -0.001, -1, NaN, Infinity, -Infinity,
    '12', '0', null, undefined, true, {}, [], Symbol('h')]) {
    assert.deepEqual(bridgeHour(bad), { ok: false, reason: 'invalid-hour' });
  }
});

test('planNightSpawns: night + lit campfire makes both events eligible', () => {
  const r = planNightSpawns({
    hour: 21, dayIndex: 3, completedSpawnIds: [], context: { campfireLit: true },
  });
  assert.deepEqual(r, {
    ok: true,
    hour: 21,
    dayIndex: 3,
    nightId: 'night3',
    nightStartDayIndex: 3,
    isNightEventOpen: true,
    plans: [
      {
        eventId: 'night_herald', nameKo: '밤의 전령', eligible: true,
        reason: 'eligible', spawnId: 'night_herald:night3',
        nightId: 'night3', nightStartDayIndex: 3,
        legacySpawnIds: ['night_herald:day3'],
        locationHint: 'gate_or_watchtower',
      },
      {
        eventId: 'campfire_rumor', nameKo: '모닥불 뒷소문', eligible: true,
        reason: 'eligible', spawnId: 'campfire_rumor:night3',
        nightId: 'night3', nightStartDayIndex: 3,
        legacySpawnIds: ['campfire_rumor:day3'],
        locationHint: 'campfire',
      },
    ],
    applied: false,
    verified: false,
  });
  assert.ok(Object.isFrozen(r) && Object.isFrozen(r.plans) && Object.isFrozen(r.plans[0]));
});

test('planNightSpawns: campfire condition gates only campfire_rumor', () => {
  for (const context of [undefined, {}, { campfireLit: false }]) {
    const input = { hour: 2, dayIndex: 0, completedSpawnIds: [] };
    if (context !== undefined) input.context = context;
    const r = planNightSpawns(input);
    assert.equal(r.ok, true);
    assert.equal(r.plans[0].eligible, true); // herald needs no campfire
    assert.deepEqual(
      [r.plans[1].eligible, r.plans[1].reason],
      [false, 'campfire-unlit'],
    );
  }
});

test('planNightSpawns: daytime closes both events', () => {
  for (const hour of [6, 12, 16.5, 19.499]) {
    const r = planNightSpawns({
      hour, dayIndex: 7, completedSpawnIds: [], context: { campfireLit: true },
    });
    assert.equal(r.isNightEventOpen, false);
    for (const plan of r.plans) {
      assert.deepEqual([plan.eligible, plan.reason], [false, 'night-event-closed']);
    }
  }
});

test('planNightSpawns: completed spawnId blocks same-night respawn only', () => {
  const r = planNightSpawns({
    hour: 23, dayIndex: 5,
    completedSpawnIds: ['night_herald:day5', 'campfire_rumor:day4'],
    context: { campfireLit: true },
  });
  assert.deepEqual([r.plans[0].eligible, r.plans[0].reason], [false, 'already-completed']);
  assert.equal(r.plans[1].eligible, true); // yesterday's rumor does not block today

  const nextDay = planNightSpawns({
    hour: 23, dayIndex: 6,
    completedSpawnIds: ['night_herald:day5', 'campfire_rumor:day5'],
    context: { campfireLit: true },
  });
  assert.ok(nextDay.plans.every((p) => p.eligible && p.spawnId.endsWith(':night6')));
});

test('planNightSpawns validation is fail-closed', () => {
  const base = { hour: 21, dayIndex: 1, completedSpawnIds: [] };
  const bad = [
    null, undefined, 42, 'x', [],
    { ...base, extra: 1 },
    { dayIndex: 1, completedSpawnIds: [] }, // missing hour
    { hour: 21, completedSpawnIds: [] }, // missing dayIndex
    { hour: 21, dayIndex: 1 }, // missing completedSpawnIds
    { ...base, hour: 24 },
    { ...base, hour: NaN },
    { ...base, hour: '21' },
    { ...base, dayIndex: -1 },
    { ...base, dayIndex: 100001 },
    { ...base, dayIndex: 1.5 },
    { ...base, dayIndex: '1' },
    { ...base, completedSpawnIds: 'night_herald:day1' },
    { ...base, completedSpawnIds: [42] },
    { ...base, completedSpawnIds: [null] },
    { ...base, completedSpawnIds: new Array(1001).fill('x').map((_, i) => `s${i}`) },
    { ...base, context: null },
    { ...base, context: [] },
    { ...base, context: { campfireLit: 'yes' } },
    { ...base, context: { campfireLit: 1 } },
    { ...base, context: { campfireLit: true, weather: 'rain' } },
  ];
  for (const input of bad) {
    const r = planNightSpawns(input);
    assert.equal(r.ok, false, JSON.stringify(input));
    assert.equal(typeof r.reason, 'string');
    assert.ok(Object.isFrozen(r));
  }
  // Boundary dayIndex values are accepted.
  for (const dayIndex of [0, 100000]) {
    assert.equal(planNightSpawns({ ...base, dayIndex }).ok, true);
  }
  // Exactly 1000 completed ids are accepted.
  const thousand = Array.from({ length: 1000 }, (_, i) => `spawn:${i}`);
  assert.equal(planNightSpawns({ ...base, completedSpawnIds: thousand }).ok, true);
});

test('duplicate / sparse / accessor / Proxy inputs are rejected', () => {
  const base = { hour: 21, dayIndex: 1, completedSpawnIds: [] };

  const dup = planNightSpawns({ ...base, completedSpawnIds: ['a', 'b', 'a'] });
  assert.deepEqual(dup, { ok: false, reason: 'duplicate-completed-spawn-id' });

  const sparse = ['a', , 'b']; // eslint-disable-line no-sparse-arrays
  assert.equal(planNightSpawns({ ...base, completedSpawnIds: sparse }).ok, false);

  const withExtraProp = ['a'];
  withExtraProp.extra = 'x';
  assert.equal(planNightSpawns({ ...base, completedSpawnIds: withExtraProp }).ok, false);

  let getterCalls = 0;
  const getterInput = { dayIndex: 1, completedSpawnIds: [] };
  Object.defineProperty(getterInput, 'hour', {
    enumerable: true,
    get() { getterCalls += 1; return 21; },
  });
  assert.equal(planNightSpawns(getterInput).ok, false);
  assert.equal(getterCalls, 0); // descriptor snapshot never invokes the getter

  const getterArray = [];
  Object.defineProperty(getterArray, '0', {
    enumerable: true,
    get() { getterCalls += 1; return 'a'; },
  });
  getterArray.length = 1;
  assert.equal(planNightSpawns({ ...base, completedSpawnIds: getterArray }).ok, false);
  assert.equal(getterCalls, 0);

  const throwingProxy = new Proxy({}, {
    getPrototypeOf() { throw new Error('trap'); },
    ownKeys() { throw new Error('trap'); },
    getOwnPropertyDescriptor() { throw new Error('trap'); },
  });
  assert.equal(planNightSpawns(throwingProxy).ok, false);
  assert.equal(resolveNpcPhase(throwingProxy).ok, false);
  assert.equal(
    planNightSpawns({ ...base, completedSpawnIds: throwingProxy }).ok, false,
  );
  assert.equal(
    planNightSpawns({ ...base, context: throwingProxy }).ok, false,
  );

  const symbolKeyed = { ...base, [Symbol('x')]: 1 };
  assert.equal(planNightSpawns(symbolKeyed).ok, false);

  class NotPlain { constructor() { Object.assign(this, base); } }
  assert.equal(planNightSpawns(new NotPlain()).ok, false);
});

test('inputs are never mutated', () => {
  const completedSpawnIds = ['night_herald:day2'];
  const context = { campfireLit: true };
  const input = { hour: 21, dayIndex: 2, completedSpawnIds, context };
  const before = JSON.stringify(input);
  const r = planNightSpawns(input);
  assert.equal(r.ok, true);
  assert.equal(JSON.stringify(input), before);
  assert.ok(!Object.isFrozen(input)); // freezing applies to outputs, not inputs
  assert.ok(!Object.isFrozen(completedSpawnIds));
});

test('resolveNpcPhase maps registered NPCs through both systems', () => {
  for (const npcId of NPC_IDS) {
    assert.deepEqual(resolveNpcPhase({ npcId, hour: 10.5 }), {
      ok: true, npcId, hour: 10.5,
      npcPhase: 'morning', daynightPhase: 'day', isNightEventOpen: false,
    });
  }
  assert.deepEqual(resolveNpcPhase({ npcId: 'campfire_dog', hour: 20 }), {
    ok: true, npcId: 'campfire_dog', hour: 20,
    npcPhase: 'evening', daynightPhase: 'night', isNightEventOpen: true,
  });
  assert.deepEqual(resolveNpcPhase({ npcId: 'innkeeper_mira', hour: 3 }), {
    ok: true, npcId: 'innkeeper_mira', hour: 3,
    npcPhase: 'night', daynightPhase: 'night', isNightEventOpen: true,
  });
  assert.ok(Object.isFrozen(resolveNpcPhase({ npcId: 'merchant_tomas', hour: 12 })));
});

test('resolveNpcPhase rejects unknown NPCs and malformed input', () => {
  for (const npcId of ['stranger', '', 'BLACKSMITH_BRAN', 42, null, undefined]) {
    assert.deepEqual(
      resolveNpcPhase({ npcId, hour: 12 }),
      { ok: false, reason: 'unknown-npc' },
    );
  }
  for (const input of [
    null, [], 'blacksmith_bran',
    { npcId: 'blacksmith_bran' },
    { hour: 12 },
    { npcId: 'blacksmith_bran', hour: 12, extra: true },
    { npcId: 'blacksmith_bran', hour: 24 },
    { npcId: 'blacksmith_bran', hour: NaN },
    { npcId: 'blacksmith_bran', hour: '12' },
  ]) {
    assert.equal(resolveNpcPhase(input).ok, false, JSON.stringify(input));
  }
});

test('같은 밤 1회: day8 23:54 완료 -> day9 00:06 재생성 차단', () => {
  // 23:54 = 23.9, 00:06 = 0.1. 전날 해질녘 기준 같은 night8.
  assert.equal(nightIdFor({ dayIndex: 8, hour: 23.9 }).nightId, 'night8');
  assert.equal(nightIdFor({ dayIndex: 9, hour: 0.1 }).nightId, 'night8');
  assert.equal(nightIdFor({ dayIndex: 9, hour: 19.5 }).nightId, 'night9');
  assert.equal(nightIdFor({ dayIndex: 0, hour: 2 }).nightId, 'night-1');

  const evening = planNightSpawns({
    hour: 23.9, dayIndex: 8, completedSpawnIds: [], context: { campfireLit: true },
  });
  assert.equal(evening.plans[0].spawnId, 'night_herald:night8');
  assert.equal(evening.plans[0].eligible, true);

  // 새 spawnId 로 저장한 경우와 legacy day8 로 저장한 경우 모두 차단.
  for (const completedSpawnIds of [
    ['night_herald:night8'],
    ['night_herald:day8'],
    ['night_herald:day9'], // 자정 뒤 legacy 기록도 같은 밤
  ]) {
    const afterMidnight = planNightSpawns({
      hour: 0.1, dayIndex: 9, completedSpawnIds, context: { campfireLit: true },
    });
    assert.equal(afterMidnight.nightId, 'night8');
    assert.deepEqual(
      [afterMidnight.plans[0].eligible, afterMidnight.plans[0].reason],
      [false, 'already-completed'],
      completedSpawnIds[0],
    );
    assert.equal(afterMidnight.plans[1].eligible, true);
  }

  // 다음 밤(day9 해질녘)에는 다시 eligible.
  const nextNight = planNightSpawns({
    hour: 19.5, dayIndex: 9,
    completedSpawnIds: ['night_herald:night8', 'night_herald:day8'],
    context: { campfireLit: true },
  });
  assert.equal(nextNight.nightId, 'night9');
  assert.equal(nextNight.plans[0].eligible, true);
});

test('#768 HUD 경계 공유 상수: 5.999 -> 05:59 밤, 6.0 -> 06:00 아침', () => {
  assert.equal(DAWN_HOUR, 6);
  assert.equal(NIGHT_START_HOUR, 19.5);
  assert.equal(MAX_COMPLETED_SPAWN_IDS, 1000);
  assert.equal(CLOCK_TEXT_RULE.rounding, 'floor-minute');
  assert.equal(CLOCK_TEXT_RULE.dawnHour, DAWN_HOUR);
  // 창 테이블이 공유 상수를 그대로 쓴다.
  const night = DAYNIGHT_PHASE_WINDOWS.find((w) => w.phase === 'night');
  assert.equal(night.startHour, NIGHT_START_HOUR);
  assert.equal(night.endHour, DAWN_HOUR);
  for (const example of CLOCK_TEXT_RULE.examples) {
    const r = bridgeHour(example.hour);
    assert.equal(r.clockText, example.clockText);
    assert.equal(r.daynightPhase, example.daynightPhase);
    assert.equal(r.clockTextRounding, 'floor-minute');
  }
  assert.equal(bridgeHour(5.999).nightStartDayOffset, -1);
  assert.equal(bridgeHour(6).nightStartDayOffset, 0);
  assert.equal(bridgeHour(5.999).isNightEventOpen, true);
  assert.equal(bridgeHour(6).isNightEventOpen, false);
});

test('history 체크포인트 압축: max1000, 현재/전날 밤 유지, 재진입 차단', () => {
  // 알려진 이벤트의 오래된 밤 id 2000개 + 현재 밤 + 미지 id.
  const old = Array.from({ length: 2000 }, (_, i) =>
    `${i % 2 ? 'night_herald' : 'campfire_rumor'}:night${i}`);
  const history = [...old, 'night_herald:night8', 'host:other:1'];
  const compacted = compactNightSpawnHistory({
    completedSpawnIds: history, dayIndex: 9, hour: 0.1,
  });
  assert.equal(compacted.ok, true);
  assert.ok(compacted.keptCount <= 1000);
  assert.equal(compacted.checkpoint.nightId, 'night8');
  assert.equal(compacted.checkpoint.maxEntries, 1000);
  assert.ok(compacted.completedSpawnIds.includes('night_herald:night8'));
  assert.ok(compacted.completedSpawnIds.includes('host:other:1'));
  assert.ok(!compacted.completedSpawnIds.includes('night_herald:night1'));
  assert.equal(compacted.droppedCount, history.length - compacted.keptCount);
  assert.equal(compacted.applied, false);
  assert.equal(compacted.verified, false);
  assert.ok(Object.isFrozen(compacted.completedSpawnIds));

  // 압축 결과를 저장해 재진입해도 같은 밤 차단이 유지된다.
  const reentry = planNightSpawns({
    hour: 0.1, dayIndex: 9,
    completedSpawnIds: compacted.completedSpawnIds,
    context: { campfireLit: true },
  });
  assert.equal(reentry.plans[0].eligible, false);

  // 미지 id 가 cap 을 넘으면 오래된 것부터 버리고 현재 밤은 지킨다.
  const unknown = Array.from({ length: 1500 }, (_, i) => `host:x:${i}`);
  const capped = compactNightSpawnHistory({
    completedSpawnIds: [...unknown, 'campfire_rumor:night8'],
    dayIndex: 9, hour: 0.1,
  });
  assert.equal(capped.keptCount, 1000);
  assert.ok(capped.completedSpawnIds.includes('campfire_rumor:night8'));
  assert.ok(capped.completedSpawnIds.includes('host:x:1499'));
  assert.ok(!capped.completedSpawnIds.includes('host:x:0'));

  // 압축 전 over-cap history 를 plan 에 직접 넣으면 압축 요구 사유.
  assert.deepEqual(
    planNightSpawns({ hour: 21, dayIndex: 9, completedSpawnIds: history }),
    { ok: false, reason: 'completed-history-exceeds-max-compact-required' },
  );
  assert.equal(compactNightSpawnHistory({
    completedSpawnIds: ['a', 'a'], dayIndex: 9, hour: 0.1,
  }).ok, false);
  assert.equal(compactNightSpawnHistory({
    completedSpawnIds: [], dayIndex: 9, hour: 0.1, maxEntries: 1001,
  }).ok, false);
});
