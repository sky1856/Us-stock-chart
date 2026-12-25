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
} from '../modules/daynight_schedule_bridge_v1.js';

const approx = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} !~= ${expected}`);

test('module identity and frozen metadata/catalogues', () => {
  assert.equal(MODULE_ID, 'daynight_schedule_bridge_v1');
  assert.equal(MODULE_VERSION, '1.0.0');
  assert.deepEqual(BLOCK_META, {
    id: 'daynight_schedule_bridge_v1',
    version: '1.0.0',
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
    isNightEventOpen: true,
    plans: [
      {
        eventId: 'night_herald', nameKo: '밤의 전령', eligible: true,
        reason: 'eligible', spawnId: 'night_herald:day3',
        locationHint: 'gate_or_watchtower',
      },
      {
        eventId: 'campfire_rumor', nameKo: '모닥불 뒷소문', eligible: true,
        reason: 'eligible', spawnId: 'campfire_rumor:day3',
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

test('planNightSpawns: completed spawnId blocks same-day respawn only', () => {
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
  assert.ok(nextDay.plans.every((p) => p.eligible && p.spawnId.endsWith(':day6')));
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
