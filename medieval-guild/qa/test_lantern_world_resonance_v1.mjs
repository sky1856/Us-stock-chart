// QA for lantern_world_resonance_v1 v1.0.0 (module-qa-only)
// run: node medieval-guild/qa/test_lantern_world_resonance_v1.mjs
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  BLOCK_META, SAFE_ZONE_RADIUS_METERS, CORE_RADIUS_METERS,
  RESONANCE_DURATION_MS, RESONANCE_MIDPOINT_MS, COMPANION_COUNT,
  COMPANION_REACTIONS, REACTION_TRIGGERS,
  isValidEventKey, evaluateLanternSafeZone,
  createLanternResonanceState, isValidLanternResonanceState,
  applyLanternEvent, advanceResonance, getResonanceProgress,
  serializeState, deserializeState,
} from '../modules/lantern_world_resonance_v1.js';

let checks = 0; let failures = 0;
function check(label, cond) {
  checks += 1;
  if (!cond) { failures += 1; console.error(`FAIL: ${label}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const clone = (v) => JSON.parse(JSON.stringify(v));
const HERE = dirname(fileURLToPath(import.meta.url));
const LANTERN = { x: 0, z: 0 };
const INSIDE = { x: 3, z: 4 }; // 거리 5m (safe)
const CORE = { x: 0, z: 4 }; // 거리 4m 경계 (core)
const EDGE = { x: 12, z: 0 }; // 거리 12m 경계 (safe)
const OUTSIDE = { x: 12.01, z: 0 };
const CONFIG = {
  lanternId: 'lantern_ashen_01', relicId: 'heirloom_warrior',
  companionIds: ['companion_a', 'companion_b', 'companion_c'],
};

// --- 메타/상수 ---
check('meta id/version', BLOCK_META.id === 'lantern_world_resonance_v1' && BLOCK_META.version === '1.0.0');
check('meta verification module-qa-only',
  BLOCK_META.verification.module === 'module-qa-only'
  && BLOCK_META.verification.integration === 'not-verified'
  && BLOCK_META.verification.device === 'not-verified');
check('constants 12/4/5000/2500/3',
  SAFE_ZONE_RADIUS_METERS === 12 && CORE_RADIUS_METERS === 4
  && RESONANCE_DURATION_MS === 5000 && RESONANCE_MIDPOINT_MS === 2500
  && COMPANION_COUNT === 3);
check('eventKey 규격', isValidEventKey('evt:1') && !isValidEventKey('bad key')
  && !isValidEventKey('__proto__') && !isValidEventKey('a'.repeat(81)));

// --- 동료 3인 반응 테이블 ---
check('reaction triggers', eq(REACTION_TRIGGERS, ['started', 'midpoint', 'completed', 'interrupted']));
for (const trigger of REACTION_TRIGGERS) {
  const rows = COMPANION_REACTIONS[trigger];
  check(`${trigger} 반응 정확히 3인`, rows.length === 3 && eq(rows.map((r) => r.slot), [0, 1, 2]));
  check(`${trigger} 반응 서로 다름`, new Set(rows.map((r) => r.lineKo)).size === 3
    && rows.every((r) => typeof r.lineKo === 'string' && r.lineKo.length > 0));
}
check('reactions frozen', Object.isFrozen(COMPANION_REACTIONS) && Object.isFrozen(COMPANION_REACTIONS.started));

// --- 안전지대 판정 ---
const zone = (lit, actor) => evaluateLanternSafeZone(
  { lanternLit: lit, lanternPosition: LANTERN, actorPosition: actor });
check('core 경계 4m 포함', zone(true, CORE).tier === 'core' && zone(true, CORE).inside);
check('safe 5m', zone(true, INSIDE).tier === 'safe' && zone(true, INSIDE).distanceMeters === 5);
check('safe 경계 12m 포함', zone(true, EDGE).tier === 'safe' && zone(true, EDGE).inside);
check('12m 초과 outside', zone(true, OUTSIDE).tier === 'outside' && !zone(true, OUTSIDE).inside);
check('꺼진 등불은 중심에서도 unlit', zone(false, LANTERN).tier === 'unlit' && !zone(false, LANTERN).inside);
check('inside만 차단/공명 허용', zone(true, INSIDE).hostileEntryBlocked
  && zone(true, INSIDE).spawnBlocked && zone(true, INSIDE).resonanceAllowed
  && !zone(true, OUTSIDE).hostileEntryBlocked && !zone(true, OUTSIDE).spawnBlocked
  && !zone(false, INSIDE).resonanceAllowed);
for (const [label, bad] of [
  ['null', null], ['extra key', { lanternLit: true, lanternPosition: LANTERN, actorPosition: INSIDE, x: 1 }],
  ['NaN 위치', { lanternLit: true, lanternPosition: { x: NaN, z: 0 }, actorPosition: INSIDE }],
  ['Infinity 위치', { lanternLit: true, lanternPosition: LANTERN, actorPosition: { x: Infinity, z: 0 } }],
  ['lit 비불리언', { lanternLit: 'yes', lanternPosition: LANTERN, actorPosition: INSIDE }],
]) {
  const r = evaluateLanternSafeZone(bad);
  check(`zone invalid ${label}`, !r.ok && r.code === 'invalid_input');
}
let getterCalls = 0;
const evilZone = { lanternLit: true, lanternPosition: LANTERN };
Object.defineProperty(evilZone, 'actorPosition', { enumerable: true, get() { getterCalls += 1; return INSIDE; } });
check('zone getter 거부+미호출', !evaluateLanternSafeZone(evilZone).ok && getterCalls === 0);

// --- 상태 생성: 동료 정확히 3인, 중복 금지 ---
const s0 = createLanternResonanceState(CONFIG);
check('initial state', s0.phase === 'idle' && !s0.lanternLit && s0.version === 1
  && eq(s0.companionIds, CONFIG.companionIds) && isValidLanternResonanceState(s0));
check('initial frozen', Object.isFrozen(s0) && Object.isFrozen(s0.companionIds)
  && Object.isFrozen(s0.processedEventIds));
for (const [label, bad] of [
  ['동료 2인', { ...CONFIG, companionIds: ['a_one', 'b_two'] }],
  ['동료 4인', { ...CONFIG, companionIds: ['a_one', 'b_two', 'c_three', 'd_four'] }],
  ['동료 중복', { ...CONFIG, companionIds: ['a_one', 'a_one', 'c_three'] }],
  ['동료 id 무효', { ...CONFIG, companionIds: ['A', 'b_two', 'c_three'] }],
  ['lanternId 무효', { ...CONFIG, lanternId: 'Bad Id' }],
  ['extra key', { ...CONFIG, extra: 1 }],
  ['null', null],
]) {
  check(`create invalid ${label}`, createLanternResonanceState(bad) === null);
}

// --- 점등 전 공명 거부, 거부된 eventId는 소비되지 않음 ---
const startEvt = (eventId, atMs, actor = INSIDE) => ({
  type: 'start_resonance', eventId, atMs, lanternPosition: LANTERN, actorPosition: actor,
});
const rUnlit = applyLanternEvent(s0, startEvt('evt-start', 1000));
check('unlit start 거부', !rUnlit.ok && rUnlit.code === 'lantern_unlit' && eq(rUnlit.state, s0));
const rLight = applyLanternEvent(s0, { type: 'light_lantern', eventId: 'evt-light', atMs: 900 });
check('light ok', rLight.ok && rLight.changed && rLight.state.lanternLit
  && eq(rLight.effects, [{ type: 'lantern_lit', lanternId: 'lantern_ashen_01' }]));
check('input s0 비변이', !s0.lanternLit && s0.processedEventIds.length === 0);
check('재점등 거부', applyLanternEvent(rLight.state,
  { type: 'light_lantern', eventId: 'evt-light-2', atMs: 950 }).code === 'already_lit');
const rOutside = applyLanternEvent(rLight.state, startEvt('evt-start', 1000, OUTSIDE));
check('outside start 거부 + eventId 미소비', !rOutside.ok
  && rOutside.code === 'outside_safe_zone' && eq(rOutside.state, rLight.state));

// --- 공명 시작: 5초 창 + 동료 3인 시작 반응 ---
const rStart = applyLanternEvent(rLight.state, startEvt('evt-start', 1000));
check('start ok (거부됐던 eventId 재사용 가능)', rStart.ok && rStart.state.phase === 'resonating');
check('5초 창', rStart.state.startedAtMs === 1000 && rStart.state.endsAtMs === 6000);
check('started effect', eq(rStart.effects[0], {
  type: 'resonance_started', relicId: 'heirloom_warrior',
  startedAtMs: 1000, endsAtMs: 6000, durationMs: 5000, tier: 'safe',
}));
const startReactions = rStart.effects.filter((e) => e.type === 'companion_reaction');
check('시작 반응 3인 전원/순서', startReactions.length === 3
  && eq(startReactions.map((e) => e.companionId), CONFIG.companionIds)
  && startReactions.every((e) => e.trigger === 'started'));
check('중복 start eventId duplicate', (() => {
  const d = applyLanternEvent(rStart.state, startEvt('evt-start', 1100));
  return d.ok && d.duplicate && !d.changed && d.effects.length === 0 && eq(d.state, rStart.state);
})());
check('공명 중 재시작 거부', applyLanternEvent(rStart.state, startEvt('evt-start-2', 1100)).code === 'already_resonating');
check('시간 역행 거부', applyLanternEvent(rStart.state,
  { type: 'interrupt_resonance', eventId: 'evt-x', atMs: 999, reason: 'damage' }).code === 'time_regression');

// --- 틱: 진행률/중간 반응 1회/완료 1회 ---
const tick = (state, atMs, actor = INSIDE) => advanceResonance(state,
  { atMs, lanternPosition: LANTERN, actorPosition: actor });
const t1 = tick(rStart.state, 2000);
check('tick 1초 progress 0.2 무효과', t1.ok && t1.code === 'resonating'
  && t1.progress === 0.2 && t1.effects.length === 0);
check('progress 조회', getResonanceProgress(t1.state, 3500) === 0.5
  && getResonanceProgress(t1.state, 999) === null
  && getResonanceProgress(s0, 0) === 0);
const tMid = tick(t1.state, 3500);
check('중간(2.5초) 반응 3인', tMid.code === 'midpoint' && tMid.progress === 0.5
  && tMid.effects.length === 3 && tMid.effects.every((e) => e.trigger === 'midpoint')
  && eq(tMid.effects.map((e) => e.companionId), CONFIG.companionIds));
const tMidAgain = tick(tMid.state, 4000);
check('중간 반응 중복 방출 없음', tMidAgain.code === 'resonating' && tMidAgain.effects.length === 0);
check('완료 직전 5999 미완료', tick(tMidAgain.state, 5999).code === 'resonating');
const tDone = tick(tMidAgain.state, 6000);
check('정확히 5초에 완료', tDone.code === 'completed' && tDone.state.phase === 'completed'
  && tDone.state.completedAtMs === 6000 && tDone.progress === 1);
check('완료 효과 1건 + 완료 반응 3인',
  tDone.effects.filter((e) => e.type === 'resonance_completed').length === 1
  && tDone.effects.filter((e) => e.trigger === 'completed').length === 3);
const tDoneAgain = tick(tDone.state, 7000);
check('완료 후 반복 틱 무효과', tDoneAgain.code === 'not_resonating'
  && tDoneAgain.effects.length === 0 && tDoneAgain.progress === 1);
check('completed 종단: 재시작 거부',
  applyLanternEvent(tDone.state, startEvt('evt-again', 8000)).code === 'already_completed');
check('completed progress 1', getResonanceProgress(tDone.state, 99999) === 1);

// 중간 틱을 건너뛰고 완료해도 중간+완료 반응이 순서대로 1회씩
const rStart2 = applyLanternEvent(rLight.state, startEvt('evt-start-b', 1000));
const tSkip = tick(rStart2.state, 6500);
check('틱 점프 완료 시 midpoint→completed 순서',
  eq(tSkip.effects.map((e) => e.type === 'companion_reaction' ? e.trigger : e.type),
    ['midpoint', 'midpoint', 'midpoint', 'resonance_completed', 'completed', 'completed', 'completed']));

// --- 중단 경로: 안전지대 이탈 / 소등 / 명시 중단, 이후 재시작 ---
const tLeave = tick(rStart.state, 3000, OUTSIDE);
check('안전지대 이탈 시 중단', tLeave.code === 'interrupted'
  && tLeave.state.phase === 'interrupted' && tLeave.state.interruptCount === 1
  && tLeave.effects[0].reason === 'left_safe_zone'
  && tLeave.effects.filter((e) => e.trigger === 'interrupted').length === 3
  && !tLeave.effects.some((e) => e.type === 'resonance_completed'));
const rRestart = applyLanternEvent(tLeave.state, startEvt('evt-restart', 4000, CORE));
check('중단 후 재시작 가능 (core)', rRestart.ok && rRestart.state.phase === 'resonating'
  && rRestart.state.endsAtMs === 9000 && rRestart.effects[0].tier === 'core'
  && rRestart.state.interruptCount === 1);
const rExtinguish = applyLanternEvent(rRestart.state,
  { type: 'extinguish_lantern', eventId: 'evt-out', atMs: 5000 });
check('공명 중 소등 = 중단 + 반응 3인', rExtinguish.ok && !rExtinguish.state.lanternLit
  && rExtinguish.state.phase === 'interrupted' && rExtinguish.state.interruptCount === 2
  && rExtinguish.effects.some((e) => e.type === 'resonance_interrupted'
    && e.reason === 'lantern_extinguished')
  && rExtinguish.effects.filter((e) => e.trigger === 'interrupted').length === 3);
check('꺼진 등불 재소등 거부', applyLanternEvent(rExtinguish.state,
  { type: 'extinguish_lantern', eventId: 'evt-out-2', atMs: 5100 }).code === 'already_unlit');

const rStart3 = applyLanternEvent(
  applyLanternEvent(rExtinguish.state, { type: 'light_lantern', eventId: 'evt-light-3', atMs: 5200 }).state,
  startEvt('evt-start-c', 5300));
const rInterrupt = applyLanternEvent(rStart3.state,
  { type: 'interrupt_resonance', eventId: 'evt-int', atMs: 6000, reason: 'damage' });
check('명시 중단', rInterrupt.ok && rInterrupt.state.phase === 'interrupted'
  && rInterrupt.effects[0].reason === 'damage');
check('비공명 중단 거부', applyLanternEvent(rInterrupt.state,
  { type: 'interrupt_resonance', eventId: 'evt-int-2', atMs: 6100, reason: 'damage' }).code === 'not_resonating');
check('무효 중단 사유 거부', applyLanternEvent(rStart3.state,
  { type: 'interrupt_resonance', eventId: 'evt-int-3', atMs: 6100, reason: 'whatever' }).code === 'invalid_event');

// --- 무효 입력 fail-closed ---
for (const [label, r] of [
  ['event null', applyLanternEvent(s0, null)],
  ['eventId 없음', applyLanternEvent(s0, { type: 'light_lantern', atMs: 0 })],
  ['미지 type', applyLanternEvent(s0, { type: 'explode', eventId: 'e1', atMs: 0 })],
  ['extra key', applyLanternEvent(s0, { type: 'light_lantern', eventId: 'e1', atMs: 0, x: 1 })],
  ['atMs 음수', applyLanternEvent(s0, { type: 'light_lantern', eventId: 'e1', atMs: -1 })],
  ['atMs 소수', applyLanternEvent(s0, { type: 'light_lantern', eventId: 'e1', atMs: 1.5 })],
]) {
  check(`${label} invalid_event`, !r.ok && r.code === 'invalid_event' && eq(r.state, s0));
}
check('무효 상태 state:null', applyLanternEvent({ bogus: 1 },
  { type: 'light_lantern', eventId: 'e1', atMs: 0 }).state === null
  && advanceResonance(null, { atMs: 0, lanternPosition: LANTERN, actorPosition: INSIDE }).state === null);
check('무효 틱', tick(rStart.state, -5).code === 'invalid_tick'
  && advanceResonance(rStart.state, { atMs: 2000 }).code === 'invalid_tick');
check('틱 시간 역행', tick(tMid.state, 3000).code === 'time_regression');
let eventGetterCalls = 0;
const evilEvent = { eventId: 'e1', atMs: 0 };
Object.defineProperty(evilEvent, 'type', { enumerable: true, get() { eventGetterCalls += 1; return 'light_lantern'; } });
check('event getter 거부+미호출',
  applyLanternEvent(s0, evilEvent).code === 'invalid_event' && eventGetterCalls === 0);

// mutable 입력 비변이
const mutableConfig = clone(CONFIG);
const mutableState = createLanternResonanceState(mutableConfig);
mutableConfig.companionIds[0] = 'mutated_id';
check('config 사후 변이가 상태에 영향 없음', mutableState.companionIds[0] === 'companion_a');

// --- 직렬화 라운드트립 + 위조 거부 ---
for (const [label, st] of [['idle', s0], ['resonating', rStart.state],
  ['interrupted', tLeave.state], ['completed', tDone.state]]) {
  const json = serializeState(st);
  check(`serialize ${label}`, typeof json === 'string' && eq(deserializeState(json), st));
}
for (const [label, forge] of [
  ['완료인데 completedAtMs<endsAtMs', { ...clone(tDone.state), completedAtMs: 5000, lastAtMs: 5000 }],
  ['창 길이 4999', { ...clone(rStart.state), endsAtMs: 5999 }],
  ['동료 2인', { ...clone(s0), companionIds: ['a_one', 'b_two'] }],
  ['eventId 중복', { ...clone(rStart.state), processedEventIds: ['e1', 'e1'] }],
  ['resonating인데 unlit', { ...clone(rStart.state), lanternLit: false }],
  ['미지 키', { ...clone(s0), cheat: true }],
]) {
  check(`위조 상태 거부 ${label}`, deserializeState(JSON.stringify(forge)) === null
    && !isValidLanternResonanceState(forge));
}
check('deserialize 무효 입력', deserializeState('not json') === null
  && deserializeState(42) === null && serializeState({}) === null);

// --- 순수성: 금지 API 스캔 ---
const modulePath = join(HERE, '..', 'modules', 'lantern_world_resonance_v1.js');
const source = readFileSync(modulePath, 'utf8');
for (const banned of ['Math.random', 'Date.now', 'new Date', 'document.', 'window.',
  'fetch(', 'localStorage', 'setTimeout', 'setInterval', 'performance.now']) {
  check(`순수성: ${banned} 없음`, !source.includes(banned));
}

// --- QA manifest 정합성 ---
const manifestPath = join(HERE, '..', '..', 'manifest.json');
check('manifest 존재', existsSync(manifestPath));
if (existsSync(manifestPath)) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  check('manifest id/version', manifest.id === BLOCK_META.id && manifest.version === BLOCK_META.version);
  check('manifest verification', manifest.verification?.module === 'module-qa-only'
    && manifest.verification?.integration === 'not-verified'
    && manifest.verification?.device === 'not-verified');
  check('manifest 상수', manifest.constants?.resonanceDurationMs === 5000
    && manifest.constants?.safeZoneRadiusMeters === 12
    && manifest.constants?.companionCount === 3);
  for (const file of manifest.files ?? []) {
    const abs = join(HERE, '..', '..', file.path);
    check(`manifest 파일 존재 ${file.path}`, existsSync(abs));
    if (existsSync(abs) && file.sha256) {
      const hash = createHash('sha256').update(readFileSync(abs)).digest('hex');
      check(`manifest sha256 ${file.path}`, hash === file.sha256);
    }
  }
}

console.log(`lantern_world_resonance_v1 QA: ${checks - failures}/${checks} passed`);
if (failures > 0) process.exit(1);
