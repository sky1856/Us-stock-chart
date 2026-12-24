// test_act1_fog_of_war_zones_v49.js — III5 독립 Node QA
// 실행: node medieval-guild/qa/test_act1_fog_of_war_zones_v49.js
import { readFileSync } from 'node:fs';
import {
  ACT1_FOG_ZONES,
  FOG_STATE_MINIMAP_COLORS,
  FOG_ZONE_LIMITS,
  INITIAL_REVEALED_ZONE_IDS,
  VERIFICATION_LEVELS,
  createInitialExplorationState,
  getFogZone,
  isExplorationMonotone,
  listFogZones,
  planExplorationUpdate,
  planVisibility,
  validateExplorationState,
  validateFogZones,
  zoneAtPosition,
} from '../src/rpg/act1_fog_of_war_zones_v49.js';

let pass = 0;
let fail = 0;
function check(name, condition) {
  if (condition) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
function cloneZones() {
  return JSON.parse(JSON.stringify(ACT1_FOG_ZONES));
}

// --- 기본 테이블 ---
check('구역 6개', ACT1_FOG_ZONES.length === 6);
check('validate 기본 테이블 통과', validateFogZones() !== null);
check('list 6개', listFogZones().length === 6);
check('초기 공개는 입구 회랑만', INITIAL_REVEALED_ZONE_IDS.length === 1 && INITIAL_REVEALED_ZONE_IDS[0] === 'entrance_hall');
check('테이블 동결', Object.isFrozen(ACT1_FOG_ZONES) && ACT1_FOG_ZONES.every((z) => Object.isFrozen(z) && Object.isFrozen(z.bounds) && Object.isFrozen(z.minimapColor)));
check('한글명 전부 한글', ACT1_FOG_ZONES.every((z) => /^[가-힣 ]+$/.test(z.nameKo)));
check('반경 범위 내', ACT1_FOG_ZONES.every((z) => z.visionRadius >= FOG_ZONE_LIMITS.visionRadiusMin && z.visionRadius <= FOG_ZONE_LIMITS.visionRadiusMax));
check('반음영 범위 내', ACT1_FOG_ZONES.every((z) => z.exploredShade >= FOG_ZONE_LIMITS.exploredShadeMin && z.exploredShade <= FOG_ZONE_LIMITS.exploredShadeMax));
check('미니맵 상태색 PR368 동일', JSON.stringify(FOG_STATE_MINIMAP_COLORS) === JSON.stringify({ unexplored: [4, 6, 12], explored: [70, 88, 118], visible: [238, 224, 178] }));
check('VERIFICATION_LEVELS 구분', VERIFICATION_LEVELS.hypothesis === '가설' && VERIFICATION_LEVELS.unverified === '미검증' && VERIFICATION_LEVELS.contract === '계약');

// 소스 규약: DOM/Math.random 없음
const source = readFileSync(new URL('../src/rpg/act1_fog_of_war_zones_v49.js', import.meta.url), 'utf8');
check('Math.random 없음', !source.includes('Math.random'));
check('DOM 없음', !/\bdocument\b|\bwindow\b/.test(source));

// --- get/list ---
check('get 정상', getFogZone('bone_chapel')?.nameKo === '뼈 예배당');
check('get 미지 id null', getFogZone('nope') === null);
check('get __proto__ null', getFogZone('__proto__') === null);
check('get constructor null', getFogZone('constructor') === null);
check('get 비문자열 null', getFogZone(3) === null && getFogZone(null) === null);

// --- 위치 → 구역 ---
check('중심 위치', zoneAtPosition({ x: -20, z: -15 })?.id === 'entrance_hall');
check('경계 min 포함', zoneAtPosition({ x: -10, z: 0 })?.id === 'abyss_antechamber');
check('월드 최대 경계 포함', zoneAtPosition({ x: 30, z: 30 })?.id === 'blood_lord_chamber');
check('월드 최소 경계 포함', zoneAtPosition({ x: -30, z: -30 })?.id === 'entrance_hall');
check('범위 밖 null', zoneAtPosition({ x: 30.1, z: 0 }) === null && zoneAtPosition({ x: 0, z: -31 }) === null);
check('NaN/Infinity null', zoneAtPosition({ x: NaN, z: 0 }) === null && zoneAtPosition({ x: Infinity, z: 0 }) === null);
check('거대 수치 null', zoneAtPosition({ x: 1e308, z: 0 }) === null);
check('추가 키 거부', zoneAtPosition({ x: 0, z: 0, extra: 1 }) === null);

// 던지는 getter 미실행 (descriptor 스냅샷)
let getterRan = false;
const evilPos = { z: 0 };
Object.defineProperty(evilPos, 'x', { enumerable: true, get() { getterRan = true; throw new Error('boom'); } });
check('던지는 getter 거부+미실행', zoneAtPosition(evilPos) === null && getterRan === false);

// --- validate 반례 ---
check('5구역 거부', validateFogZones(cloneZones().slice(0, 5)) === null);
check('7구역 거부', validateFogZones([...cloneZones(), cloneZones()[0]]) === null);
{
  const z = cloneZones(); z[1].id = z[0].id;
  check('중복 id 거부', validateFogZones(z) === null);
}
{
  const z = cloneZones(); z[1].nameKo = z[0].nameKo;
  check('중복 이름 거부', validateFogZones(z) === null);
}
{
  const z = cloneZones(); z[1].initiallyRevealed = true;
  check('초기 공개 2개 거부', validateFogZones(z) === null);
}
{
  const z = cloneZones(); z[0].initiallyRevealed = false;
  check('초기 공개 0개 거부', validateFogZones(z) === null);
}
{
  const z = cloneZones(); z[0].visionRadius = 999;
  check('반경 위조(과대) 거부', validateFogZones(z) === null);
}
{
  const z = cloneZones(); z[0].visionRadius = 0;
  check('반경 위조(0) 거부', validateFogZones(z) === null);
}
{
  const z = cloneZones(); z[0].exploredShade = 1;
  check('밝기 위조(1) 거부', validateFogZones(z) === null);
}
{
  const z = cloneZones(); z[0].exploredShade = NaN;
  check('밝기 NaN 거부', validateFogZones(z) === null);
}
{
  const z = cloneZones(); z[0].center.x = 1e308;
  check('중심 거대 수치 거부', validateFogZones(z) === null);
}
{
  const z = cloneZones(); z[0].center.x = -19; // 중점 아님
  check('중심-경계 불일치 거부', validateFogZones(z) === null);
}
{
  const z = cloneZones(); z[0].nameKo = '입구2';
  check('숫자 이름 거부', validateFogZones(z) === null);
}
{
  const z = cloneZones(); z[0].nameKo = 'Entrance';
  check('영어 이름 거부', validateFogZones(z) === null);
}
{
  const z = cloneZones(); z[0].id = '__proto__';
  check('프로토타입 키 id 거부', validateFogZones(z) === null);
}
{
  const z = cloneZones(); delete z[0].visionRadius;
  check('누락 키 거부', validateFogZones(z) === null);
}
{
  const z = cloneZones(); z[0].extra = 1;
  check('추가 키 거부', validateFogZones(z) === null);
}
{
  const sparse = cloneZones(); delete sparse[2];
  check('sparse 배열 거부', validateFogZones(sparse) === null);
}
{
  const z = cloneZones();
  let ran = false;
  Object.defineProperty(z[0], 'visionRadius', { enumerable: true, get() { ran = true; return 9; } });
  check('구역 getter 거부+미실행', validateFogZones(z) === null && ran === false);
}
{
  const z = cloneZones(); z[0].minimapColor = [256, 0, 0];
  check('미니맵 색 범위 위조 거부', validateFogZones(z) === null);
}
{
  const z = cloneZones(); z[0].minimapColor = [1.5, 0, 0];
  check('미니맵 색 비정수 거부', validateFogZones(z) === null);
}
check('비배열 거부', validateFogZones({}) === null && validateFogZones(null) === null && validateFogZones('x') === null);

// --- 탐험 상태 ---
const initial = createInitialExplorationState();
check('초기 상태는 입구만', initial.exploredZoneIds.length === 1 && initial.revision === 0);
check('초기 상태 검증 통과', validateExplorationState(initial) !== null);
check('초기 구역 누락 거부', validateExplorationState({ exploredZoneIds: ['bone_chapel'], revision: 1 }) === null);
check('중복 탐험 거부', validateExplorationState({ exploredZoneIds: ['entrance_hall', 'entrance_hall'], revision: 0 }) === null);
check('미지 탐험 id 거부', validateExplorationState({ exploredZoneIds: ['entrance_hall', '__proto__'], revision: 0 }) === null);
check('revision 음수 거부', validateExplorationState({ exploredZoneIds: ['entrance_hall'], revision: -1 }) === null);
check('revision 거대 거부', validateExplorationState({ exploredZoneIds: ['entrance_hall'], revision: 1e12 }) === null);
check('revision 비정수 거부', validateExplorationState({ exploredZoneIds: ['entrance_hall'], revision: 0.5 }) === null);
{
  const sparseIds = ['entrance_hall', , 'bone_chapel']; // eslint-disable-line no-sparse-arrays
  check('sparse 탐험 목록 거부', validateExplorationState({ exploredZoneIds: sparseIds, revision: 0 }) === null);
}

// 단조성: 역행 거부
const explored2 = { exploredZoneIds: ['entrance_hall', 'flooded_crypt'], revision: 1 };
check('단조 증가 허용', isExplorationMonotone(initial, explored2) === true);
check('탐험 역행 거부', isExplorationMonotone(explored2, { exploredZoneIds: ['entrance_hall'], revision: 2 }) === false);
check('revision 역행 거부', isExplorationMonotone(explored2, { exploredZoneIds: ['entrance_hall', 'flooded_crypt'], revision: 0 }) === false);
check('위조 상태 단조검사 거부', isExplorationMonotone(initial, { exploredZoneIds: ['bone_chapel'], revision: 9 }) === false);

// --- 가시성 계획 ---
const plan0 = planVisibility({ x: -20, z: -15, exploredZoneIds: initial.exploredZoneIds });
check('계획 생성', plan0 !== null && plan0.currentZoneId === 'entrance_hall');
check('현재 구역 visible 밝기 1', plan0.zones.find((z) => z.zoneId === 'entrance_hall').brightness === 1);
check('먼 미탐험 구역 마스킹 밝기 0', (() => { const z = plan0.zones.find((v) => v.zoneId === 'blood_lord_chamber'); return z.state === 'unexplored' && z.brightness === 0 && z.masked === true; })());
check('미탐험 미니맵색', JSON.stringify(plan0.zones.find((z) => z.zoneId === 'blood_lord_chamber').minimapColor) === '[4,6,12]');
check('가설 등급 표기', plan0.verificationLevel === '가설');
check('계획 동결', Object.isFrozen(plan0) && Object.isFrozen(plan0.zones));

// 시야 밖 탐험 구역 반음영
const plan1 = planVisibility({ x: 20, z: 15, exploredZoneIds: ['entrance_hall', 'blood_lord_chamber'] });
{
  const entrance = plan1.zones.find((z) => z.zoneId === 'entrance_hall');
  check('시야 밖 탐험 반음영', entrance.state === 'explored' && entrance.brightness === getFogZone('entrance_hall').exploredShade && entrance.masked === false);
  check('탐험 미니맵색', JSON.stringify(entrance.minimapColor) === '[70,88,118]');
  const current = plan1.zones.find((z) => z.zoneId === 'blood_lord_chamber');
  check('현재 시야 미니맵색', JSON.stringify(current.minimapColor) === '[238,224,178]');
}
check('계획 범위 밖 위치 거부', planVisibility({ x: 99, z: 0, exploredZoneIds: ['entrance_hall'] }) === null);
check('계획 위조 탐험 거부', planVisibility({ x: 0, z: 0, exploredZoneIds: ['bone_chapel'] }) === null);
check('계획 NaN 거부', planVisibility({ x: NaN, z: 0, exploredZoneIds: ['entrance_hall'] }) === null);

// --- 탐험 누적 계획 ---
const step1 = planExplorationUpdate(initial, { x: 0, z: -15 });
check('위치 이동으로 탐험 누적', step1 !== null && step1.state.exploredZoneIds.includes('flooded_crypt') && step1.addedZoneIds.includes('flooded_crypt'));
check('누적 후에도 초기 구역 유지', step1.state.exploredZoneIds.includes('entrance_hall'));
check('revision 증가', step1.state.revision === 1);
const stepSame = planExplorationUpdate(step1.state, { x: 0, z: -15 });
check('같은 위치 재방문 revision 불변', stepSame.addedZoneIds.length === 0 && stepSame.state.revision === step1.state.revision);
const stepIds = planExplorationUpdate(initial, { visibleZoneIds: ['salt_vault'] });
check('id 목록으로 누적', stepIds.state.exploredZoneIds.includes('salt_vault') && stepIds.monotone === true);
check('미지 id 누적 거부', planExplorationUpdate(initial, { visibleZoneIds: ['__proto__'] }) === null);
check('중복 id 누적 거부', planExplorationUpdate(initial, { visibleZoneIds: ['salt_vault', 'salt_vault'] }) === null);
check('위조 prev 거부', planExplorationUpdate({ exploredZoneIds: ['bone_chapel'], revision: 3 }, { x: 0, z: 0 }) === null);
check('혼합 observation 거부', planExplorationUpdate(initial, { x: 0, z: 0, visibleZoneIds: [] }) === null);
check('빈 observation 거부', planExplorationUpdate(initial, {}) === null);

// 전 구역 순회 시 전부 탐험되고 단조 유지
let state = initial;
let monotoneAll = true;
for (const zone of ACT1_FOG_ZONES) {
  const next = planExplorationUpdate(state, { x: zone.center.x, z: zone.center.z });
  if (!next || !isExplorationMonotone(state, next.state)) monotoneAll = false;
  state = next.state;
}
check('전 구역 순회 단조 유지', monotoneAll);
check('전 구역 탐험 완료', state.exploredZoneIds.length === 6);

console.log(`\n${pass} PASS / ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
