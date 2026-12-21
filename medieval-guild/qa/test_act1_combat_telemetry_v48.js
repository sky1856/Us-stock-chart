// HHH8 QA: act1_combat_telemetry_v48
import {
  ACT1_ENCOUNTERS, BOSS_DEFEAT_RECORD, aggregateSessions, compareSessions,
  getEncounter, listEncounters, summarizeSession, validateCatalog, validateSession,
} from '../src/rpg/act1_combat_telemetry_v48.js';

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.error(`FAIL: ${name}`); }
}
const ev = (eventId, tMs, type, extra = {}) => ({ eventId, tMs, type, ...extra });
const base = (extra = {}) => ({
  sessionId: 'sess_001', classId: 'warrior', encounterId: 'catacombs',
  durationMs: 10000, cleared: true, clearTimeMs: 10000,
  events: [
    ev('e1', 0, 'damage_dealt', { amount: 100, crit: true, sourceId: 'slash' }),
    ev('e2', 1000, 'damage_dealt', { amount: 50, sourceId: 'slash' }),
    ev('e3', 1500, 'attack_miss', { sourceId: 'slash' }),
    ev('e4', 2000, 'dodge_success'),
    ev('e5', 2500, 'dodge_fail'),
    ev('e6', 2600, 'damage_taken', { amount: 30, sourceId: 'skeleton' }),
    ev('e7', 3000, 'heal_received', { amount: 10 }),
    ev('e8', 4000, 'kill', { targetId: 'skeleton' }),
    ev('e9', 4500, 'potion_used', { sourceId: 'potion_hp' }),
  ],
  ...extra,
});

// 기본 요약
const s = summarizeSession(base());
check('basic ok', s.ok === true);
check('dps 150/10s=15', s.dps === 15 && s.totalDamageDealt === 150);
check('taken/heal/net', s.totalDamageTaken === 30 && s.totalHealReceived === 10 && s.netDamageTaken === 20);
check('damageTakenPerSec', s.damageTakenPerSec === 3);
check('dodge rate 1/2', s.dodgeRate === 0.5 && s.dodgeAttempts === 2);
check('accuracy 2/3', s.accuracy === 0.6667);
check('crit rate 1/2', s.critRate === 0.5);
check('kills/potions/deaths', s.kills === 1 && s.potionsUsed === 1 && s.deaths === 0);
check('clearTimeSec', s.clearTimeSec === 10);
check('bySource share', s.bySource.length === 1 && s.bySource[0].share === 1);
check('buckets', s.buckets.length === 1 && s.buckets[0].damage === 150);
check('grantsRecord null', s.grantsRecord === null);
check('validateSession ok', validateSession(base()).ok === true);
check('catalog ok', validateCatalog().ok === true && listEncounters().length === 7);
check('getEncounter boss', getEncounter('boss_blood_lord').labelKo === '아즈고라스');
check('getEncounter unknown null', getEncounter('constructor') === null);

// DPS는 클리어 시간 기준(세션 전체 시간 아님)
const fast = summarizeSession(base({ durationMs: 60000, clearTimeMs: 10000 }));
check('dps uses clear time', fast.dps === 15 && fast.activeMs === 10000);
// 미클리어는 duration 기준, 등급 null
const wipe = summarizeSession(base({ cleared: false, clearTimeMs: null }));
check('wipe grade null', wipe.ok && wipe.grade === null && wipe.clearTimeSec === null);
// 시도 없으면 회피율/명중률은 0%가 아니라 null
const idle = summarizeSession(base({ events: [] }));
check('idle rates null', idle.dodgeRate === null && idle.accuracy === null && idle.critRate === null && idle.dps === 0);
// 소수점 정확 합산
const decimal = summarizeSession(base({
  events: [
    ev('d1', 0, 'damage_dealt', { amount: 0.1, sourceId: 'slash' }),
    ev('d2', 1, 'damage_dealt', { amount: 0.2, sourceId: 'slash' }),
  ],
}));
check('decimal exact 0.3', decimal.totalDamageDealt === 0.3);
// 버스트 윈도우 경계: t=0과 t=5000은 같은 5초 윈도우가 아님
const burst = summarizeSession(base({
  events: [
    ev('b1', 0, 'damage_dealt', { amount: 100, sourceId: 'slash' }),
    ev('b2', 4999, 'damage_dealt', { amount: 100, sourceId: 'slash' }),
    ev('b3', 5000, 'damage_dealt', { amount: 100, sourceId: 'slash' }),
  ],
}));
check('burst window half-open', burst.burstDamage === 200 && burst.burstDps === 40);
// 등급
const gradeS = summarizeSession({
  sessionId: 'g_s', classId: 'mage', encounterId: 'tutorial', durationMs: 100000,
  cleared: true, clearTimeMs: 100000,
  events: [ev('g1', 0, 'damage_dealt', { amount: 3000, sourceId: 'fireball' })],
});
check('grade S', gradeS.grade === 'S');
check('grade C slow', summarizeSession(base({ durationMs: 2000000, clearTimeMs: 2000000 })).grade === 'C');
// 회복이 피해보다 크면 net 음수 그대로 보고
const overheal = summarizeSession(base({
  events: [ev('h1', 0, 'damage_taken', { amount: 5 }), ev('h2', 1, 'heal_received', { amount: 9 })],
}));
check('net negative reported', overheal.netDamageTaken === -4);
// 정렬 안 된 이벤트/동결 입력 무변경
const frozen = base({ events: [...base().events].reverse() });
Object.freeze(frozen); frozen.events.forEach(Object.freeze); Object.freeze(frozen.events);
check('frozen unsorted ok', summarizeSession(frozen).dps === 15);
// 동일 이벤트 재전송은 한 번만, 내용 충돌은 거부
const dup = summarizeSession(base({ events: [...base().events, { ...base().events[0] }] }));
check('duplicate event ignored once', dup.ok && dup.totalDamageDealt === 150 && dup.duplicatesIgnored === 1);
check('event id conflict rejected', summarizeSession(base({
  events: [...base().events, ev('e1', 0, 'damage_dealt', { amount: 999, sourceId: 'slash' })],
})).reason === 'event-id-conflict');
// 프로토타입 키 sourceId도 Map으로 안전하게 집계
const protoSource = summarizeSession(base({
  events: [ev('p1', 0, 'damage_dealt', { amount: 10, sourceId: 'constructor' })],
}));
check('constructor source safe', protoSource.ok && protoSource.bySource[0].sourceId === 'constructor'
  && ({}).polluted === undefined);

// 보스 클리어 정본 기록
const boss = (extra = {}) => ({
  sessionId: 'boss_1', classId: 'rogue', encounterId: 'boss_blood_lord',
  durationMs: 120000, cleared: true, clearTimeMs: 120000,
  events: [ev('k1', 0, 'damage_dealt', { amount: 24000, sourceId: 'backstab' })],
  ...extra,
});
check('boss clear without record rejected', summarizeSession(boss()).reason === 'boss-defeat-record-missing');
check('boss alias record rejected', summarizeSession(boss({ records: ['boss_defeat:azgorath'] })).reason === 'boss-record-alias');
const bossOk = summarizeSession(boss({ records: [BOSS_DEFEAT_RECORD] }));
check('boss clear with record ok', bossOk.ok && bossOk.dps === 200 && bossOk.grantsRecord === null);
check('boss wipe without record ok', summarizeSession(boss({ cleared: false, clearTimeMs: null })).ok === true);

// 직업/인카운터/형식 반례
check('archer rejected', summarizeSession(base({ classId: 'archer' })).reason === 'class-unknown');
check('paladin rejected', summarizeSession(base({ classId: 'paladin' })).reason === 'class-unknown');
check('rogue ok', summarizeSession(base({ classId: 'rogue' })).ok === true);
check('unknown encounter', summarizeSession(base({ encounterId: 'act2_harbor' })).reason === 'encounter-unknown');
check('numeric sessionId', summarizeSession(base({ sessionId: 123 })).reason === 'session-id');
check('unknown session field', summarizeSession(base({ cheat: true })).reason === 'session-shape');
check('null session', summarizeSession(null).ok === false);
check('array session', summarizeSession([]).ok === false);
check('duration zero', summarizeSession(base({ durationMs: 0 })).reason === 'duration');
check('duration huge', summarizeSession(base({ durationMs: Number.MAX_VALUE })).reason === 'duration');
check('duration 1e250', summarizeSession(base({ durationMs: 1e250 })).reason === 'duration');
check('clear without time', summarizeSession(base({ clearTimeMs: null })).reason === 'clear-time');
check('time without clear', summarizeSession(base({ cleared: false })).reason === 'clear-time-without-clear');
check('clear after duration', summarizeSession(base({ clearTimeMs: 10001 })).reason === 'clear-time');
check('event after clear', summarizeSession(base({
  durationMs: 20000, events: [ev('x1', 10001, 'damage_dealt', { amount: 1, sourceId: 'slash' })],
})).reason === 'event-after-clear');
check('event negative time', summarizeSession(base({ events: [ev('x1', -1, 'kill')] })).reason === 'event-time');
check('unknown event type', summarizeSession(base({ events: [ev('x1', 0, 'teleport')] })).reason === 'event-type-unknown');
check('amount on dodge forbidden', summarizeSession(base({ events: [ev('x1', 0, 'dodge_success', { amount: 5 })] })).ok === false);
check('crit on taken forbidden', summarizeSession(base({ events: [ev('x1', 0, 'damage_taken', { amount: 5, crit: true })] })).ok === false);
check('damage source required', summarizeSession(base({ events: [ev('x1', 0, 'damage_dealt', { amount: 5 })] })).reason === 'event-source-required');
check('amount zero', summarizeSession(base({ events: [ev('x1', 0, 'damage_dealt', { amount: 0, sourceId: 'slash' })] })).ok === false);
check('amount negative', summarizeSession(base({ events: [ev('x1', 0, 'damage_dealt', { amount: -5, sourceId: 'slash' })] })).ok === false);
check('amount NaN', summarizeSession(base({ events: [ev('x1', 0, 'damage_dealt', { amount: NaN, sourceId: 'slash' })] })).ok === false);
check('amount Infinity', summarizeSession(base({ events: [ev('x1', 0, 'damage_dealt', { amount: Infinity, sourceId: 'slash' })] })).ok === false);
check('amount 1e250', summarizeSession(base({ events: [ev('x1', 0, 'damage_dealt', { amount: 1e250, sourceId: 'slash' })] })).ok === false);
check('amount precision', summarizeSession(base({ events: [ev('x1', 0, 'damage_dealt', { amount: 1.0001, sourceId: 'slash' })] })).ok === false);
check('duplicate records', summarizeSession(base({ records: ['a:b', 'a:b'] })).reason === 'record-duplicate');
// sparse 이벤트
const sparse = base(); sparse.events = new Array(2); sparse.events[1] = ev('s1', 0, 'kill');
check('sparse events rejected', summarizeSession(sparse).ok === false);
// 던지는 getter(비열거 포함) 미실행
let getterCalls = 0;
const evil = base();
Object.defineProperty(evil, 'durationMs', { enumerable: false, get() { getterCalls += 1; throw new Error('boom'); } });
check('throwing getter not executed', summarizeSession(evil).ok === false && getterCalls === 0);
const evilEvent = base();
Object.defineProperty(evilEvent.events[0], 'amount', { enumerable: true, get() { getterCalls += 1; throw new Error('boom'); } });
check('event getter not executed', summarizeSession(evilEvent).ok === false && getterCalls === 0);

// 집계: 가중 DPS(단순 평균 아님)
const aggA = {
  sessionId: 'agg_a', classId: 'warrior', encounterId: 'catacombs', durationMs: 10000,
  cleared: true, clearTimeMs: 10000,
  events: [ev('a1', 0, 'damage_dealt', { amount: 1000, sourceId: 'slash' }),
    ev('a2', 1, 'dodge_success'), ev('a3', 2, 'dodge_fail')],
};
const aggB = {
  sessionId: 'agg_b', classId: 'warrior', encounterId: 'catacombs', durationMs: 100000,
  cleared: false, clearTimeMs: null,
  events: [ev('b1', 0, 'damage_dealt', { amount: 1000, sourceId: 'slash' }),
    ev('b2', 1, 'dodge_success'), ev('b3', 2, 'death')],
};
const agg = aggregateSessions([aggA, aggB]);
check('aggregate ok', agg.ok && agg.sessionCount === 2 && agg.clearRate === 0.5);
check('weighted dps 2000/110', agg.weightedDps === 18.182);
check('pooled dodge rate', agg.dodgeRate === 0.6667);
check('median/fastest clear', agg.medianClearTimeMs === 10000 && agg.fastestClearTimeMs === 10000);
check('aggregate deaths', agg.deaths === 1);
check('aggregate duplicate session rejected', aggregateSessions([aggA, aggA]).reason === 'session-duplicate');
check('aggregate empty rejected', aggregateSessions([]).ok === false);
const sparseSessions = new Array(2); sparseSessions[1] = aggA;
check('aggregate sparse rejected', aggregateSessions(sparseSessions).ok === false);

// 비교
const cmp = compareSessions(aggA, { ...aggA, sessionId: 'agg_c', events: [ev('c1', 0, 'damage_dealt', { amount: 1500, sourceId: 'slash' })] });
check('compare dps delta', cmp.ok && cmp.dpsDelta === 50 && cmp.dpsDeltaPercent === 50 && cmp.sameClass === true);
check('compare encounter mismatch', compareSessions(aggA, boss({ records: [BOSS_DEFEAT_RECORD] })).reason === 'encounter-mismatch');
const zeroBase = { ...aggA, sessionId: 'agg_z', events: [] };
check('compare zero baseline percent null', compareSessions(zeroBase, aggA).dpsDeltaPercent === null);

// 카탈로그 변조
check('catalog duplicate rejected', validateCatalog([...ACT1_ENCOUNTERS, ACT1_ENCOUNTERS[0]]).ok === false);
check('catalog numeric label rejected', validateCatalog(
  ACT1_ENCOUNTERS.map((e, i) => (i === 0 ? { ...e, labelKo: 123 } : e)),
).ok === false);
check('catalog two bosses rejected', validateCatalog(
  ACT1_ENCOUNTERS.map((e, i) => (i === 0 ? { ...e, boss: true } : e)),
).ok === false);

console.log(`act1_combat_telemetry_v48 QA: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
