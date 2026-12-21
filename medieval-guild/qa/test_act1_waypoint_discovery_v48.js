// HHH7 QA — node medieval-guild/qa/test_act1_waypoint_discovery_v48.js
import {
  WAYPOINTS, validateWaypoint, validateCatalog, getWaypoint, listWaypoints,
  receiptIdFor, planDiscovery, planMinimapPings, planDiscoverySummary, LEDGER_CAP,
} from '../src/rpg/act1_waypoint_discovery_v48.js';

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) pass += 1; else { fail += 1; console.log('FAIL', name); } };
const clone = (v) => JSON.parse(JSON.stringify(v));
const base = (over = {}) => ({
  waypointId: 'arden_gate', player: { x: 0, z: 120, zoneId: 'arden' },
  level: 1, silver: 100, xp: 0, discoveredIds: [], receipts: [], ...over,
});

// 카탈로그
ok(WAYPOINTS.length === 6, '거점 6곳');
ok(validateCatalog(clone(WAYPOINTS)).ok, '카탈로그 검증');
ok(listWaypoints().length === 6 && getWaypoint('catacombs_entrance').labelKo === '카타콤 입구', '조회');
ok(getWaypoint('constructor') === null && getWaypoint('__proto__') === null, '프로토타입 키 거부');
ok(receiptIdFor('arden_gate') === 'waypoint_discovery:arden_gate' && receiptIdFor('nope') === null, '영수증 키');
{ const w = clone(WAYPOINTS[0]); w.xp = 9999; ok(!validateWaypoint(w).ok, '보상 변조 거부'); }
{ const w = clone(WAYPOINTS[0]); w.labelKo = 'Gate'; ok(!validateWaypoint(w).ok, '영어 라벨 거부'); }
{ const c = clone(WAYPOINTS); c[1] = clone(c[0]); ok(!validateCatalog(c).ok, '중복 카탈로그 거부'); }
{ const c = clone(WAYPOINTS); delete c[2]; ok(!validateCatalog(c).ok, 'sparse 카탈로그 거부'); }

// 첫 발견
{
  const r = planDiscovery(base());
  ok(r.ok && r.xp === 20 && r.silver === 0 && r.receiptId === 'waypoint_discovery:arden_gate', '첫 발견 보상');
  ok(r.nextSilver === 100 && r.nextXp === 20 && r.nextDiscoveredIds.length === 1 && r.fastTravelUnlocked, '다음 상태');
  const again = planDiscovery(base({ discoveredIds: r.nextDiscoveredIds, receipts: [r.receiptId], xp: r.nextXp }));
  ok(!again.ok && again.duplicate && again.xp === 0 && again.silver === 0, '재접속 중복 0');
  const receiptOnly = planDiscovery(base({ receipts: [r.receiptId] }));
  ok(!receiptOnly.ok && receiptOnly.xp === 0 && receiptOnly.nextDiscoveredIds.includes('arden_gate'), '영수증만 있는 부분 상태 재지급 0+정합화');
  const listOnly = planDiscovery(base({ discoveredIds: ['arden_gate'] }));
  ok(!listOnly.ok && listOnly.silver === 0, '목록만 있는 부분 상태 재지급 0');
}
// 게이트
ok(planDiscovery(base({ player: { x: 0, z: 200, zoneId: 'arden' } })).reason === 'too-far', '거리 밖 거부');
ok(planDiscovery(base({ player: { x: 0, z: 138, zoneId: 'arden' } })).ok, '반경 경계(18m) 허용');
ok(planDiscovery(base({ player: { x: 0, z: 120, zoneId: 'forest' } })).reason === 'wrong-zone', '구역 불일치 거부');
ok(planDiscovery(base({ player: { x: 0, z: 120 } })).reason === 'zone-required', '지역 ID 필수(닷 보완)');
{ const r = planDiscovery(base({ waypointId: 'arden_market', player: { x: 52, z: 24, zoneId: 'arden' }, silver: 100.25 }));
  ok(r.ok && r.nextSilver === 115.25 && r.silverDisplay === 115, '소수점 은화 센트 보존·정수 표시'); }
ok(planDiscovery(base({ silver: 100.001 })).reason === 'wallet-shape', '센트 미만 잔액 거부');
ok(planDiscovery(base({ silver: -0.5 })).reason === 'wallet-shape', '음수 잔액 거부');
ok(planDiscovery(base({ waypointId: 'catacombs_entrance', player: { x: 40, z: -320, zoneId: 'catacombs' }, level: 9 })).reason === 'level-gate', '레벨 게이트');
ok(planDiscovery(base({ waypointId: 'catacombs_entrance', player: { x: 40, z: -320, zoneId: 'catacombs' }, level: 10 })).xp === 180, '카타콤 발견 보상');
ok(planDiscovery(base({ waypointId: 'azgorath' })).reason === 'unknown-waypoint', '미등록 거점 거부');
ok(planDiscovery(base({ receiptId: 'waypoint_discovery:other' })).reason === 'external-receipt-id', '외부 영수증 주입 거부');
// 장부
ok(planDiscovery(base({ receipts: ['story:ch1', 'act1_quest:q1'] })).ok, '타 시스템 영수증 무시');
ok(planDiscovery(base({ receipts: ['waypoint_discovery:forged'] })).reason === 'receipts-shape', '자체 네임스페이스 위조 거부');
ok(planDiscovery(base({ receipts: Array(LEDGER_CAP).fill('story:x') })).reason === 'save-capacity', '장부 1000건 선검사');
ok(planDiscovery(base({ receipts: Array(LEDGER_CAP - 1).fill('story:x') })).ok, '장부 999건 허용');
ok(planDiscovery(base({ waypointId: 'arden_market', player: { x: 52, z: 24, zoneId: 'arden' }, silver: Number.MAX_SAFE_INTEGER })).reason === 'save-capacity', '안전 정수 초과 선검사');
ok(planDiscovery(base({ discoveredIds: ['arden_gate', 'arden_gate'] })).reason === 'discovered-shape', '중복 발견 목록 거부');
ok(planDiscovery(base({ discoveredIds: ['nope'] })).reason === 'discovered-shape', '위조 발견 목록 거부');
// 오염 입력
{
  let calls = 0;
  const evil = base(); Object.defineProperty(evil, 'level', { enumerable: true, get() { calls += 1; throw new Error('x'); } });
  ok(!planDiscovery(evil).ok && calls === 0, '던지는 getter 미실행');
  const sparse = base(); sparse.receipts = new Array(2);
  ok(!planDiscovery(sparse).ok, 'sparse 영수증 거부');
  ok(!planDiscovery(base({ player: { x: 1e250, z: 0 } })).ok, '거대 좌표 거부');
  ok(!planDiscovery(base({ level: Number.MAX_VALUE })).ok, '거대 레벨 거부');
  ok(!planDiscovery(null).ok && !planDiscovery('x').ok, '형식 거부');
}
// 핑
{
  const r = planMinimapPings({ player: { x: 0, z: 120 }, discoveredIds: ['arden_gate'] });
  ok(r.ok && r.pings[0].labelKo === '잿빛 성문' && r.pings[0].distanceLabel === '도착', '발견 핑 라벨');
  const masked = r.pings.find((p) => !p.discovered);
  ok(!masked || (masked.labelKo === '미발견 거점' && masked.waypointId === null), '미발견 마스킹');
  ok(r.pings.every((p) => p.distanceM <= 240), '힌트 반경 밖 핑 없음');
  const far = planMinimapPings({ player: { x: 0, z: 120 }, discoveredIds: [], maxPings: 1 });
  ok(far.ok && far.pings.length === 1, 'maxPings');
  ok(!planMinimapPings({ player: { x: 0, z: 0 }, discoveredIds: ['nope'] }).ok, '핑 위조 목록 거부');
  const north = planMinimapPings({ player: { x: 0, z: 300 }, discoveredIds: ['arden_gate'] });
  ok(north.pings[0].directionKo === '북' && north.pings[0].distanceLabel === '180m', '방위·거리 라벨');
}
// 요약
{
  const s0 = planDiscoverySummary({ discoveredIds: [] });
  ok(s0.ok && s0.discoveredCount === 0 && s0.remainingXp === 460 && s0.nextWaypointId === 'arden_gate', '요약 초기');
  const sAll = planDiscoverySummary({ discoveredIds: WAYPOINTS.map((w) => w.id) });
  ok(sAll.complete && sAll.remainingXp === 0 && sAll.nextWaypointId === null, '요약 완료');
  ok(!planDiscoverySummary({ discoveredIds: 'x' }).ok, '요약 형식 거부');
}

console.log(`QA ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
