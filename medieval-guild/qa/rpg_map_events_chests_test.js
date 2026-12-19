// map_events_chests.js 단위 테스트 (MUSE) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_map_events_chests_test.js
import assert from 'node:assert/strict';
import def, {
  MAP_EVENT_FIELDS, MAP_EVENT_FIELD_IDS, MAP_EVENT_KINDS, MAP_EVENT_KIND_IDS,
  getMapEventField, getMapEventKind, rollMapEventKind,
  createMapEventState, validateMapEventState, spawnMapEvent, openMapChest,
  recordMapEventKill, completeMapEvent, leaveMapField, expireMapEvents,
  resumeMapEvent, getMapEventWaveMonsterIds, getMapEventDescriptor,
  settleMapEventDescriptor,
  summarizeMapEvents,
} from '../src/rpg/map_events_chests.js';
import {
  settleWorldEventReward, validateWorldEventSave,
} from '../src/rpg/world_events.js';

let pass = 0; let failCount = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { failCount += 1; console.log(`FAIL: ${name}`); }
}
const roundTrip = (s) => JSON.parse(JSON.stringify(s));
const seq = (...vals) => { let i = 0; return () => vals[Math.min(i++, vals.length - 1)]; };
const seqNext = (...vals) => { let i = 0; return { next: () => vals[Math.min(i++, vals.length - 1)] }; };
const fresh = (silver, claimedEventIds) => createMapEventState({ silver, claimedEventIds }).state;
// 발급 명단의 남은 웨이브 몬스터를 전부 처치해 완료까지 진행.
function clearWave(state, eventId, startMs) {
  let cur = state; let last = null;
  const roster = getMapEventWaveMonsterIds(cur, eventId);
  assert.equal(roster.length, cur.events[eventId].requiredKills);
  roster.forEach((killId, i) => {
    if (cur.events[eventId].killIds[killId]) return;
    last = recordMapEventKill(cur, eventId, { killId, nowMs: startMs + i });
    assert.equal(last.ok, true, `clearWave ${eventId} kill ${i}: ${last.reason}`);
    cur = last.state;
  });
  return last;
}
const rosterOf = (state, eventId) => getMapEventWaveMonsterIds(state, eventId);

// --- 데이터 무결성 ---
check('default export mirrors named', def.spawnMapEvent === spawnMapEvent
  && def.settleMapEventDescriptor === settleMapEventDescriptor
  && def.MAP_EVENT_FIELDS === MAP_EVENT_FIELDS);
check('3 fields', MAP_EVENT_FIELD_IDS.join() === 'blood_wastes,cursed_forest,hell_wasteland');
check('field names', MAP_EVENT_FIELDS.blood_wastes.name === '피의 황야'
  && MAP_EVENT_FIELDS.cursed_forest.name === '저주받은 숲'
  && MAP_EVENT_FIELDS.hell_wasteland.name === '지옥 황무지');
check('3 kinds', MAP_EVENT_KIND_IDS.join() === 'golden_chest,cursed_chest,sudden_wave');
for (const fid of MAP_EVENT_FIELD_IDS) {
  const f = MAP_EVENT_FIELDS[fid];
  check(`${fid} def`, f.silverMultiplier > 0 && Number.isInteger(f.waveBonus));
}
for (const kid of MAP_EVENT_KIND_IDS) {
  const k = MAP_EVENT_KINDS[kid];
  check(`${kid} def`, k.silverMin > 0 && k.silverMax > k.silverMin);
}
check('getters reject prototype keys', getMapEventField('__proto__') === null
  && getMapEventKind('constructor') === null && getMapEventField(null) === null);
check('roll kind deterministic', rollMapEventKind('blood_wastes', seq(0)) === 'golden_chest'
  && rollMapEventKind('cursed_forest', seq(0.99)) === 'sudden_wave'
  && rollMapEventKind('hell_wasteland', seqNext(0.5)) === 'sudden_wave');
check('roll kind invalid', rollMapEventKind('nowhere', seq(0)) === null
  && rollMapEventKind('blood_wastes', seq(NaN)) === null
  && rollMapEventKind('blood_wastes', null) === null);

// --- 상태 생성/검증 ---
check('create default', (() => {
  const s = fresh();
  return s.silver === 0 && s.claimedEventIds.length === 0
    && validateMapEventState(s).ok && validateWorldEventSave(s).ok;
})());
check('create decimal silver preserved', fresh(287.2089609).silver === 287.2089609);
for (const bad of [-1, NaN, Infinity, '10', null]) {
  check(`create invalid silver ${String(bad)}`, !createMapEventState({ silver: bad }).ok);
}
check('create claimed dup rejected', !createMapEventState({ claimedEventIds: ['a', 'a'] }).ok);
check('create claimed invalid rejected', !createMapEventState({ claimedEventIds: [''] }).ok
  && !createMapEventState({ claimedEventIds: 'a' }).ok);

// --- 황금 상자: 개봉 -> descriptor -> 정산 1회 ---
{
  let s = fresh(287.2089609);
  const sp = spawnMapEvent(s, {
    eventId: 'golden_chest_1', fieldId: 'blood_wastes', kind: 'golden_chest',
    nowMs: 1000, rng: seq(0, 0),
  });
  check('golden spawn ok', sp.ok && sp.event.status === 'spawned' && sp.silverGranted === 0);
  s = sp.state;
  const dupSpawn = spawnMapEvent(s, {
    eventId: 'golden_chest_1', fieldId: 'blood_wastes', kind: 'golden_chest',
    nowMs: 1000, rng: seq(0, 0),
  });
  check('duplicate event id rejected', !dupSpawn.ok && dupSpawn.reason === 'duplicate_event_id'
    && dupSpawn.state === s);
  const early = completeMapEvent(s, 'golden_chest_1', 2000);
  check('golden complete before open rejected', !early.ok && early.reason === 'not_opened');
  const opened = openMapChest(s, 'golden_chest_1', 2000);
  check('golden open completes', opened.ok && opened.descriptor
    && opened.descriptor.eventId === 'golden_chest_1'
    && opened.descriptor.completionId === 'golden_chest_1'
    && opened.descriptor.silver === 500
    && opened.descriptor.equipment.tier === 'rare'
    && opened.silverGranted === 0);
  s = opened.state;
  // 재접속 재전송: 같은 descriptor, 재굴림·지급 없음
  const resumed = resumeMapEvent(roundTrip(s), 'golden_chest_1', 3000);
  check('golden resume same descriptor', resumed.ok
    && resumed.descriptor.silver === 500 && resumed.silverGranted === 0
    && resumed.equipmentGranted === null);
  const reopened = openMapChest(s, 'golden_chest_1', 3000);
  check('golden reopen duplicate no pay', reopened.ok && reopened.duplicate
    && reopened.descriptor.silver === 500 && reopened.silverGranted === 0);
  const settled = settleMapEventDescriptor(s, opened.descriptor);
  check('golden settle pays once', settled.ok && settled.silverGranted === 500
    && settled.equipmentGranted.tier === 'rare'
    && settled.state.silver === 287.2089609 + 500
    && settled.state.claimedEventIds.includes('golden_chest_1')
    && settled.state.equipmentCounts.rare === 1);
  check('decimal precision exact', settled.state.silver === 787.2089609);
  s = roundTrip(settled.state);
  const replay = settleMapEventDescriptor(s, opened.descriptor);
  check('golden settle replay 0 after reload', !replay.ok
    && replay.reason === 'already_claimed' && replay.silverGranted === 0
    && replay.equipmentGranted === null && replay.state.silver === 787.2089609
    && replay.state.equipmentCounts.rare === 1);
  // world_events 경로 재전송도 같은 완료 ID로 막힌다
  const cross = settleWorldEventReward(s, opened.descriptor.eventId, opened.descriptor);
  check('world_events replay blocked by shared id', !cross.ok
    && cross.reason === 'already_claimed' && cross.silverGranted === 0
    && cross.save.silver === 787.2089609);
  check('settled state validates', validateMapEventState(s).ok);
}

// --- world_events 먼저 정산하면 이 모듈 추가 지급 0 (저주 상자 이중 지급 차단) ---
{
  let s = fresh(100.5);
  s = spawnMapEvent(s, {
    eventId: 'cursed_chest_7', fieldId: 'cursed_forest', kind: 'cursed_chest',
    nowMs: 0, rng: seq(0.5, 0),
  }).state;
  const opened = openMapChest(s, 'cursed_chest_7', 1000);
  check('cursed open starts wave + curse', opened.ok && opened.curse.id === 'chest_curse'
    && opened.event.status === 'active' && opened.event.requiredKills === 10
    && opened.descriptor === null && opened.silverGranted === 0);
  check('cursed open issues bound wave roster',
    opened.event.waveMonsterIds.length === 10
    && opened.event.waveMonsterIds[0] === 'cursed_chest_7:wave:1'
    && rosterOf(opened.state, 'cursed_chest_7').join()
      === opened.event.waveMonsterIds.join());
  s = opened.state;
  const done = clearWave(s, 'cursed_chest_7', 2000);
  check('cursed wave complete descriptor', done.ok && done.descriptor
    && done.descriptor.silver === Math.round((350 + 0.5 * 350) * 1.25)
    && done.descriptor.equipment.tier === 'rare');
  s = done.state;
  // 본편이 world_events 경로로 먼저 정산한 경우
  const ext = settleWorldEventReward(s, done.descriptor.eventId, done.descriptor);
  check('world_events settle first ok', ext.ok
    && ext.save.silver === 100.5 + done.descriptor.silver
    && ext.save.claimedEventIds.includes('cursed_chest_7'));
  const merged = { ...s, silver: ext.save.silver, claimedEventIds: [...ext.save.claimedEventIds] };
  const second = settleMapEventDescriptor(roundTrip(merged), done.descriptor);
  check('map settle after world settle pays 0 silver+equipment', !second.ok
    && second.reason === 'already_claimed' && second.silverGranted === 0
    && second.equipmentGranted === null
    && second.state.silver === merged.silver
    && second.state.equipmentCounts.rare === 0
    && second.state.events.cursed_chest_7.status === 'settled_external');
  const third = settleMapEventDescriptor(second.state, done.descriptor);
  check('external settled replay still 0', !third.ok && third.silverGranted === 0
    && third.equipmentGranted === null);
  check('external settled validates', validateMapEventState(second.state).ok);
}

// --- 이미 정산된 ID로는 스폰 불가 (world_events 저주 상자 재파밍 차단) ---
{
  const s = fresh(0, ['cursed_chest_1', 'goblin_1']);
  const sp = spawnMapEvent(s, {
    eventId: 'cursed_chest_1', fieldId: 'blood_wastes', kind: 'cursed_chest',
    nowMs: 0, rng: seq(0, 0),
  });
  check('spawn claimed id blocked', !sp.ok && sp.reason === 'already_claimed' && sp.state === s);
}

// --- 돌발 웨이브: 처치 멱등, 마감 경계, 완료 후 재전송 0 ---
{
  let s = fresh(10.25);
  const sp = spawnMapEvent(s, {
    eventId: 'wave_1', fieldId: 'hell_wasteland', kind: 'sudden_wave',
    nowMs: 10000, rng: seqNext(1 - 1e-9, 0.99),
  });
  check('wave spawn active', sp.ok && sp.event.status === 'active'
    && sp.event.requiredKills === 10 && sp.event.deadlineMs === 55000
    && sp.event.waveMonsterIds.length === 10
    && sp.event.waveMonsterIds[0] === 'wave_1:wave:1');
  s = sp.state;
  const roster = rosterOf(s, 'wave_1');
  const k1 = recordMapEventKill(s, 'wave_1', { killId: roster[0], nowMs: 11000 });
  const k1dup = recordMapEventKill(k1.state, 'wave_1', { killId: roster[0], nowMs: 12000 });
  check('kill idempotent', k1.ok && k1.event.killCount === 1
    && k1dup.ok && k1dup.duplicate && k1dup.event.killCount === 1);
  s = k1dup.state;
  // 나머지 9처치, 마지막은 마감 exactly
  let last = null;
  for (let i = 0; i < 9; i += 1) {
    last = recordMapEventKill(s, 'wave_1', {
      killId: roster[i + 1], nowMs: i === 8 ? 55000 : 13000 + i,
    });
    s = last.state;
  }
  check('wave complete at deadline inclusive', last.ok && last.descriptor
    && last.event.status === 'completed'
    && last.descriptor.silver === Math.round(550 * 1.6)
    && last.descriptor.equipment === null);
  const lateKill = recordMapEventKill(s, 'wave_1', { killId: roster[0], nowMs: 99999 });
  check('kill after complete no extra', lateKill.ok && lateKill.duplicate
    && lateKill.silverGranted === 0 && lateKill.descriptor.silver === last.descriptor.silver);
  const settled = settleMapEventDescriptor(roundTrip(s), last.descriptor);
  check('wave settle decimal', settled.ok && settled.state.silver === 10.25 + 880
    && settled.equipmentGranted === null);
  const replay = settleMapEventDescriptor(settled.state, last.descriptor);
  check('wave settle replay 0', !replay.ok && replay.silverGranted === 0
    && replay.equipmentGranted === null);
}

// --- 시간 초과: 은화·장비 0, 되살리기 불가 ---
{
  let s = fresh(50.5);
  s = spawnMapEvent(s, {
    eventId: 'cursed_chest_9', fieldId: 'blood_wastes', kind: 'cursed_chest',
    nowMs: 0, rng: seq(0, 0),
  }).state;
  s = openMapChest(s, 'cursed_chest_9', 1000).state; // 마감 61000
  const roster9 = rosterOf(s, 'cursed_chest_9');
  s = recordMapEventKill(s, 'cursed_chest_9', { killId: roster9[0], nowMs: 2000 }).state;
  const late = recordMapEventKill(s, 'cursed_chest_9', { killId: roster9[1], nowMs: 61001 });
  check('timeout kill expires no pay', !late.ok && late.reason === 'time_expired'
    && late.silverGranted === 0 && late.equipmentGranted === null
    && late.state.events.cursed_chest_9.status === 'expired'
    && late.state.silver === 50.5);
  s = roundTrip(late.state);
  const revive = recordMapEventKill(s, 'cursed_chest_9', { killId: roster9[2], nowMs: 3000 });
  check('expired cannot revive with rewound clock', !revive.ok
    && revive.reason === 'already_expired' && revive.silverGranted === 0);
  const complete = completeMapEvent(s, 'cursed_chest_9', 3000);
  check('expired complete pays 0', !complete.ok && complete.descriptor === null
    && complete.silverGranted === 0 && complete.equipmentGranted === null);
  const respawn = spawnMapEvent(s, {
    eventId: 'cursed_chest_9', fieldId: 'blood_wastes', kind: 'cursed_chest',
    nowMs: 4000, rng: seq(0, 0),
  });
  check('expired id reuse blocked', !respawn.ok && respawn.reason === 'duplicate_event_id');
  check('expired descriptor null', getMapEventDescriptor(s, 'cursed_chest_9') === null);
  check('expired state validates', validateMapEventState(s).ok);
}
// 황금 상자 미개봉 만료 + expireMapEvents 일괄
{
  let s = fresh(0);
  s = spawnMapEvent(s, {
    eventId: 'golden_chest_2', fieldId: 'cursed_forest', kind: 'golden_chest',
    nowMs: 0, rng: seq(0.5, 0.5),
  }).state;
  const tick = expireMapEvents(s, 120001);
  check('golden despawn expire', tick.ok && tick.expired.join() === 'golden_chest_2'
    && tick.silverGranted === 0 && tick.equipmentGranted === null);
  const open = openMapChest(tick.state, 'golden_chest_2', 1000);
  check('expired golden open pays 0', !open.ok && open.descriptor === null
    && open.silverGranted === 0 && open.equipmentGranted === null);
  const tick2 = expireMapEvents(tick.state, 999999);
  check('expire idempotent', tick2.ok && tick2.expired.length === 0
    && tick2.state === tick.state);
}

// --- 필드 이탈: 미완료 무지급 고정, 완료분은 정산 1회만 ---
{
  let s = fresh(20.75);
  s = spawnMapEvent(s, {
    eventId: 'wave_leave', fieldId: 'blood_wastes', kind: 'sudden_wave',
    nowMs: 0, rng: seq(0, 0),
  }).state;
  s = spawnMapEvent(s, {
    eventId: 'golden_leave', fieldId: 'blood_wastes', kind: 'golden_chest',
    nowMs: 0, rng: seq(0, 0),
  }).state;
  s = spawnMapEvent(s, {
    eventId: 'golden_other', fieldId: 'cursed_forest', kind: 'golden_chest',
    nowMs: 0, rng: seq(0, 0),
  }).state;
  const left = leaveMapField(s, 'blood_wastes', 5000);
  check('leave abandons unfinished', left.ok
    && left.abandoned.sort().join() === 'golden_leave,wave_leave'
    && left.silverGranted === 0 && left.equipmentGranted === null
    && left.state.events.golden_other.status === 'spawned');
  s = roundTrip(left.state);
  const kill = recordMapEventKill(s, 'wave_leave', { killId: rosterOf(s, 'wave_leave')[0], nowMs: 6000 });
  check('abandoned wave kill pays 0', !kill.ok && kill.reason === 'already_abandoned'
    && kill.silverGranted === 0 && kill.equipmentGranted === null);
  const open = openMapChest(s, 'golden_leave', 6000);
  check('abandoned chest open pays 0', !open.ok && open.descriptor === null
    && open.silverGranted === 0);
  const resume = resumeMapEvent(s, 'wave_leave', 6000);
  check('abandoned resume no pay', resume.ok && resume.descriptor === null
    && resume.silverGranted === 0 && resume.event.status === 'abandoned');
  check('leave unknown field', !leaveMapField(s, 'nowhere', 0).ok);
}
{
  // 완료 후 이탈: descriptor 정산은 1회만, 재전송 추가 지급 0
  let s = fresh(0);
  s = spawnMapEvent(s, {
    eventId: 'golden_done', fieldId: 'blood_wastes', kind: 'golden_chest',
    nowMs: 0, rng: seq(0, 0.99),
  }).state;
  const opened = openMapChest(s, 'golden_done', 1000);
  check('golden legendary roll', opened.descriptor.equipment.tier === 'legendary');
  s = leaveMapField(opened.state, 'blood_wastes', 2000).state;
  const settled = settleMapEventDescriptor(roundTrip(s), opened.descriptor);
  check('completed survives leave, settles once', settled.ok
    && settled.state.equipmentCounts.legendary === 1);
  const replay = settleMapEventDescriptor(settled.state, opened.descriptor);
  check('after leave settle replay 0', !replay.ok && replay.silverGranted === 0
    && replay.equipmentGranted === null
    && replay.state.equipmentCounts.legendary === 1);
}

// --- 재접속: 미완료 웨이브 이어서, 마감 지난 재접속 만료 ---
{
  let s = fresh(0);
  s = spawnMapEvent(s, {
    eventId: 'wave_resume', fieldId: 'blood_wastes', kind: 'sudden_wave',
    nowMs: 0, rng: seq(0.5, 0.5),
  }).state;
  s = recordMapEventKill(s, 'wave_resume', { killId: rosterOf(s, 'wave_resume')[0], nowMs: 1000 }).state;
  const resumed = resumeMapEvent(roundTrip(s), 'wave_resume', 2000);
  check('resume active no pay', resumed.ok && resumed.event.killCount === 1
    && resumed.descriptor === null && resumed.silverGranted === 0);
  const done = clearWave(roundTrip(s), 'wave_resume', 3000);
  // 재접속 뒤에도 발급 명단이 남아 남은 몬스터만으로 완료된다
  check('resume then complete', done.ok && done.descriptor !== null);
  const lateResume = resumeMapEvent(roundTrip(s), 'wave_resume', 45001);
  check('resume after deadline expires 0', lateResume.ok
    && lateResume.reason === 'time_expired' && lateResume.descriptor === null
    && lateResume.silverGranted === 0 && lateResume.equipmentGranted === null
    && lateResume.state.events.wave_resume.status === 'expired');
  // 시계 되돌리기: 워터마크 이후 마감 연장 불가
  let s2 = fresh(0);
  s2 = spawnMapEvent(s2, {
    eventId: 'wave_clock', fieldId: 'blood_wastes', kind: 'sudden_wave',
    nowMs: 0, rng: seq(0, 0),
  }).state;
  const rosterClock = rosterOf(s2, 'wave_clock');
  s2 = recordMapEventKill(s2, 'wave_clock', { killId: rosterClock[0], nowMs: 44000 }).state;
  const rewound = recordMapEventKill(s2, 'wave_clock', { killId: rosterClock[1], nowMs: 1000 });
  check('rewound clock clamped to watermark', rewound.ok
    && rewound.state.events.wave_clock.lastSeenMs === 44000);
}

// --- 위조 descriptor / 미완료 정산 / 알 수 없는 이벤트 ---
{
  let s = fresh(100);
  s = spawnMapEvent(s, {
    eventId: 'golden_forge', fieldId: 'blood_wastes', kind: 'golden_chest',
    nowMs: 0, rng: seq(0, 0),
  }).state;
  const opened = openMapChest(s, 'golden_forge', 1000);
  s = opened.state;
  const forged = { ...opened.descriptor, silver: 999999 };
  const r1 = settleMapEventDescriptor(s, forged);
  check('forged silver descriptor rejected', !r1.ok
    && r1.reason === 'descriptor_mismatch' && r1.silverGranted === 0
    && r1.state === s && r1.state.silver === 100);
  const forgedEq = { ...opened.descriptor, equipment: { tier: 'legendary', count: 1 } };
  check('forged equipment rejected', !settleMapEventDescriptor(s, forgedEq).ok);
  const forgedId = { ...opened.descriptor, completionId: 'other_id' };
  check('completion id mismatch rejected',
    settleMapEventDescriptor(s, forgedId).reason === 'invalid_descriptor');
  check('null descriptor rejected', !settleMapEventDescriptor(s, null).ok);
  const unknown = settleMapEventDescriptor(s, {
    ...opened.descriptor, eventId: 'golden_nope', completionId: 'golden_nope',
  });
  check('unknown event descriptor pays 0', !unknown.ok
    && unknown.reason === 'unknown_event' && unknown.silverGranted === 0);
  // 정산 실패 뒤 정상 descriptor는 여전히 1회 정산 가능
  const okSettle = settleMapEventDescriptor(s, opened.descriptor);
  check('valid settle after forgery attempts', okSettle.ok
    && okSettle.state.silver === 600);
}
{
  let s = fresh(0);
  s = spawnMapEvent(s, {
    eventId: 'wave_pending', fieldId: 'blood_wastes', kind: 'sudden_wave',
    nowMs: 0, rng: seq(0, 0),
  }).state;
  const fake = {
    descriptorVersion: 1, eventId: 'wave_pending', completionId: 'wave_pending',
    kind: 'sudden_wave', fieldId: 'blood_wastes', silver: 250,
    equipment: { tier: 'rare', count: 1 },
    settleVia: 'world_events.settleWorldEventReward',
  };
  const r = settleMapEventDescriptor(s, fake);
  check('settle before completion pays 0', !r.ok && r.reason === 'not_completed'
    && r.silverGranted === 0 && r.equipmentGranted === null);
}

// --- 입력 검증 / RNG ---
{
  const s = fresh(10);
  const base = {
    eventId: 'e1', fieldId: 'blood_wastes', kind: 'golden_chest',
    nowMs: 0, rng: seq(0, 0),
  };
  check('spawn unknown field', spawnMapEvent(s, { ...base, fieldId: 'x' }).reason === 'unknown_field');
  check('spawn unknown kind', spawnMapEvent(s, { ...base, kind: 'x' }).reason === 'unknown_kind');
  check('spawn invalid id', spawnMapEvent(s, { ...base, eventId: '' }).reason === 'invalid_event_id'
    && spawnMapEvent(s, { ...base, eventId: 'a b' }).reason === 'invalid_event_id');
  check('spawn invalid time', spawnMapEvent(s, { ...base, nowMs: NaN }).reason === 'invalid_time'
    && spawnMapEvent(s, { ...base, nowMs: -1 }).reason === 'invalid_time');
  for (const badRng of [null, undefined, seq(NaN), seq(1), seq(-0.1), seq('0.5'),
    () => { throw new Error('boom'); }, seq(0.5, NaN)]) {
    const r = spawnMapEvent(s, { ...base, rng: badRng });
    check(`spawn invalid rng ${String(badRng)}`, !r.ok && r.reason === 'invalid_rng' && r.state === s);
  }
  check('open unknown event', openMapChest(s, 'nope', 0).reason === 'unknown_event');
  check('kill unknown event', recordMapEventKill(s, 'nope', { killId: 'k', nowMs: 0 }).reason === 'unknown_event');
  check('resume unknown event', resumeMapEvent(s, 'nope', 0).reason === 'unknown_event');
  const wave = spawnMapEvent(s, { ...base, eventId: 'w1', kind: 'sudden_wave' }).state;
  check('open wave not a chest', openMapChest(wave, 'w1', 0).reason === 'not_a_chest');
  check('kill invalid kill id', recordMapEventKill(wave, 'w1', { killId: '', nowMs: 0 }).reason === 'invalid_kill_id');
  check('kill invalid time', recordMapEventKill(wave, 'w1', { killId: 'k', nowMs: Infinity }).reason === 'invalid_time');
  const chest = spawnMapEvent(s, base).state;
  check('kill spawned chest not active',
    recordMapEventKill(chest, 'e1', { killId: 'k', nowMs: 0 }).reason === 'not_active');
  const cursed = openMapChest(
    spawnMapEvent(s, { ...base, eventId: 'c1', kind: 'cursed_chest' }).state, 'c1', 0,
  ).state;
  check('reopen active cursed rejected', openMapChest(cursed, 'c1', 1000).reason === 'already_opened');
  check('complete kills incomplete', completeMapEvent(cursed, 'c1', 1000).reason === 'kills_incomplete');
}

// --- 프로토타입 키 안전성 ---
{
  let s = fresh(0);
  const sp = spawnMapEvent(s, {
    eventId: '__proto__', fieldId: 'blood_wastes', kind: 'golden_chest',
    nowMs: 0, rng: seq(0, 0),
  });
  check('proto event id spawn', sp.ok
    && Object.prototype.hasOwnProperty.call(sp.state.events, '__proto__'));
  s = roundTrip(sp.state);
  check('proto event id survives reload', validateMapEventState(s).ok);
  const opened = openMapChest(s, '__proto__', 1000);
  const settled = settleMapEventDescriptor(opened.state, opened.descriptor);
  check('proto event settle once', settled.ok
    && settled.state.claimedEventIds.includes('__proto__'));
  const replay = settleMapEventDescriptor(roundTrip(settled.state), opened.descriptor);
  check('proto event replay 0', !replay.ok && replay.silverGranted === 0);
  let w = spawnMapEvent(fresh(0), {
    eventId: 'wave_proto', fieldId: 'blood_wastes', kind: 'sudden_wave',
    nowMs: 0, rng: seq(0, 0),
  }).state;
  const protoKill = recordMapEventKill(w, 'wave_proto', { killId: '__proto__', nowMs: 1 });
  check('unissued proto kill id rejected', !protoKill.ok
    && protoKill.reason === 'unknown_wave_monster' && protoKill.state === w);
  const rosterProto = rosterOf(w, 'wave_proto');
  w = recordMapEventKill(w, 'wave_proto', { killId: rosterProto[0], nowMs: 1 }).state;
  const dup = recordMapEventKill(roundTrip(w), 'wave_proto', { killId: rosterProto[0], nowMs: 2 });
  check('issued kill id idempotent', dup.ok && dup.duplicate && dup.event.killCount === 1);
  check('Object.prototype unpolluted', ({}).silver === undefined && ({}).status === undefined);
}

// --- 위조 상태 거부 (원본 무변경) ---
{
  let s = fresh(100.5);
  s = spawnMapEvent(s, {
    eventId: 'golden_tamper', fieldId: 'blood_wastes', kind: 'golden_chest',
    nowMs: 0, rng: seq(0, 0),
  }).state;
  s = openMapChest(s, 'golden_tamper', 1000).state;
  const tamperedSilver = { ...roundTrip(s), silver: -5 };
  check('tampered silver invalid', !validateMapEventState(tamperedSilver).ok
    && settleMapEventDescriptor(tamperedSilver, s.events.golden_tamper.descriptor).reason === 'invalid_state');
  const tamperedDesc = roundTrip(s);
  tamperedDesc.events.golden_tamper.descriptor.silver = 999999;
  check('tampered descriptor in state invalid', !validateMapEventState(tamperedDesc).ok);
  const tamperedRolls = roundTrip(s);
  tamperedRolls.events.golden_tamper.rolls = [0.99, 0];
  check('tampered rolls invalid (descriptor mismatch)', !validateMapEventState(tamperedRolls).ok);
  const tamperedClaimed = roundTrip(s);
  tamperedClaimed.claimedEventIds = ['golden_tamper', 'golden_tamper'];
  check('duplicate claimed invalid', !validateMapEventState(tamperedClaimed).ok);
  const tamperedCounts = roundTrip(s);
  tamperedCounts.equipmentCounts.rare = 99;
  check('tampered equipment counts invalid', !validateMapEventState(tamperedCounts).ok);
  const settled = settleMapEventDescriptor(s, s.events.golden_tamper.descriptor).state;
  const unclaimed = roundTrip(settled);
  unclaimed.claimedEventIds = [];
  check('settled without claim invalid', !validateMapEventState(unclaimed).ok);
  const doubleGrant = roundTrip(settled);
  doubleGrant.equipmentCounts.rare = 2;
  check('double grant count invalid', !validateMapEventState(doubleGrant).ok);
  check('invalid state spawn rejected',
    spawnMapEvent(tamperedSilver, {
      eventId: 'x1', fieldId: 'blood_wastes', kind: 'golden_chest', nowMs: 0, rng: seq(0, 0),
    }).reason === 'invalid_state');
  check('null state rejected', !validateMapEventState(null).ok
    && openMapChest(null, 'x', 0).reason === 'invalid_state'
    && summarizeMapEvents(null) === null);
}

// --- DOT 7845274622: 같은 필드 활성 궤짝 2개, 동일 killId 양쪽 적립 차단 ---
{
  let s = fresh(287.2089609);
  for (const eventId of ['cursed_chest_a', 'cursed_chest_b']) {
    s = spawnMapEvent(s, {
      eventId, fieldId: 'cursed_forest', kind: 'cursed_chest',
      nowMs: 0, rng: seq(0, 0),
    }).state;
    s = openMapChest(s, eventId, 1000).state;
  }
  const rosterA = rosterOf(s, 'cursed_chest_a');
  const rosterB = rosterOf(s, 'cursed_chest_b');
  check('two active chests same field, disjoint rosters',
    s.events.cursed_chest_a.status === 'active'
    && s.events.cursed_chest_b.status === 'active'
    && rosterA.length === 10 && rosterB.length === 10
    && rosterA.every((id) => !rosterB.includes(id)));
  // 임의 필드 몬스터는 어느 궤짝 웨이브 몬스터도 아니다
  for (const eventId of ['cursed_chest_a', 'cursed_chest_b']) {
    const r = recordMapEventKill(s, eventId, { killId: 'field-mob-1', nowMs: 2000 });
    check(`unissued field mob rejected ${eventId}`, !r.ok
      && r.reason === 'unknown_wave_monster' && r.state === s
      && r.event.killCount === 0 && r.silverGranted === 0
      && r.equipmentGranted === null);
  }
  // A 명단 몬스터를 B에 먼저 제출: B 카운트 0, A 적립권은 소모되지 않음
  const mismatch = recordMapEventKill(s, 'cursed_chest_b', { killId: rosterA[0], nowMs: 2000 });
  check('other chest monster mismatch, count unchanged', !mismatch.ok
    && mismatch.reason === 'kill_event_mismatch' && mismatch.state === s
    && mismatch.event.killCount === 0 && mismatch.silverGranted === 0);
  const first = recordMapEventKill(s, 'cursed_chest_a', { killId: rosterA[0], nowMs: 2000 });
  check('first chest credits its own monster', first.ok
    && first.event.killCount === 1 && first.silverGranted === 0);
  s = first.state;
  // 동일 killId를 B에 적립 시도: 차단, 상태 참조·카운트·보상 불변
  const second = recordMapEventKill(s, 'cursed_chest_b', { killId: rosterA[0], nowMs: 3000 });
  check('same killId second chest blocked', !second.ok
    && second.reason === 'kill_already_credited' && second.duplicate
    && second.state === s && second.event.killCount === 0
    && second.descriptor === null && second.silverGranted === 0
    && second.equipmentGranted === null
    && second.state.silver === 287.2089609
    && second.state.equipmentCounts.rare === 0);
  // 재접속(JSON 왕복) 뒤 재시도도 카운트·보상 불변
  const reloaded = roundTrip(s);
  const secondAfterReload = recordMapEventKill(
    reloaded, 'cursed_chest_b', { killId: rosterA[0], nowMs: 4000 },
  );
  check('same killId blocked after reconnect', !secondAfterReload.ok
    && secondAfterReload.reason === 'kill_already_credited'
    && secondAfterReload.state === reloaded
    && secondAfterReload.event.killCount === 0
    && reloaded.events.cursed_chest_a.killCount === 1
    && reloaded.events.cursed_chest_b.killCount === 0
    && reloaded.silver === 287.2089609
    && reloaded.equipmentCounts.rare === 0
    && validateMapEventState(reloaded).ok);
  // B는 자기 명단으로만 완료·정산 1회, A 보상은 그대로 미정산
  const doneB = clearWave(reloaded, 'cursed_chest_b', 5000);
  check('second chest completes on own roster only', doneB.ok
    && doneB.event.killCount === 10 && doneB.descriptor.eventId === 'cursed_chest_b');
  const settledB = settleMapEventDescriptor(roundTrip(doneB.state), doneB.descriptor);
  check('second chest reward paid once', settledB.ok
    && settledB.state.silver === 287.2089609 + doneB.descriptor.silver
    && settledB.state.events.cursed_chest_a.killCount === 1
    && settledB.state.events.cursed_chest_a.status === 'active');
  const replayB = settleMapEventDescriptor(roundTrip(settledB.state), doneB.descriptor);
  check('second chest reward replay 0 after reconnect', !replayB.ok
    && replayB.silverGranted === 0 && replayB.equipmentGranted === null
    && replayB.state.silver === settledB.state.silver);
  // 위조 저장본: 같은 killId를 두 이벤트에 박으면 검증 실패
  const forged = roundTrip(s);
  forged.events.cursed_chest_b.killIds[rosterA[0]] = true;
  forged.events.cursed_chest_b.killCount = 1;
  const forgedCheck = validateMapEventState(forged);
  check('forged duplicate kill across events invalid', !forgedCheck.ok
    && forgedCheck.errors.some((e) => e.startsWith('duplicate_kill_id_across_events:'))
    && recordMapEventKill(forged, 'cursed_chest_b', { killId: rosterB[0], nowMs: 5000 })
      .reason === 'invalid_state');
  // 위조 저장본: B 명단을 A 명단으로 교체해도 검증 실패
  const forgedRoster = roundTrip(s);
  forgedRoster.events.cursed_chest_b.waveMonsterIds = [...rosterA];
  check('forged roster swap invalid', !validateMapEventState(forgedRoster).ok);
}

// --- 요약 / 필드 배율 ---
{
  let s = fresh(1.5);
  for (const [fid, mult] of [['blood_wastes', 1], ['cursed_forest', 1.25], ['hell_wasteland', 1.6]]) {
    const id = `golden_${fid}`;
    s = spawnMapEvent(s, {
      eventId: id, fieldId: fid, kind: 'golden_chest', nowMs: 0, rng: seq(0, 0),
    }).state;
    const opened = openMapChest(s, id, 1000);
    check(`${fid} silver multiplier`, opened.descriptor.silver === Math.round(500 * mult));
    s = settleMapEventDescriptor(opened.state, opened.descriptor).state;
  }
  const sum = summarizeMapEvents(roundTrip(s));
  check('summary', sum.eventCount === 3 && sum.byStatus.settled === 3
    && sum.equipmentCounts.rare === 3 && sum.claimedEventIds.length === 3
    && sum.silver === 1.5 + 500 + 625 + 800);
}

console.log(`rpg_map_events_chests_test: ${pass} passed, ${failCount} failed`);
if (failCount > 0) process.exit(1);
