// test_inn_darkengine.js — 1막 여관 「잿빛 멧돼지」 실내 다크엔진 3D 모듈 Node 계약·동작·수명주기 테스트
// 실행: node --experimental-default-type=module medieval-guild/qa/test_inn_darkengine.js
//       (또는 medieval-guild 폴더에서 node --experimental-default-type=module qa/test_inn_darkengine.js)
//
// 검증 경계 (헤드리스 — WebGL 렌더러·DOM 없이 실제 Three.js r169 씬 그래프):
//  A. 모듈·API 계약: createDarkEngineInnInterior(THREE, opts) →
//     { group, update(dt,t), dispose, cullForCamera(cam), interactables, doorExit, restZone, spawnPoint, collision } + getHeight
//  B. getHeight — 1층 바닥(0) → 목재 계단 경사(단조 증가/감소) → 2층 다락(발코니 2.80m), 1층 다락 아래 문맥(y) 구분
//  C. 2층 restZone 좌표 유효성(다락 바닥 위 · 침대 앞 · 충돌 없음 · 상호작용 목록과 일치)
//  D. collision — 경계 · 1층/2층 원형 장애물 · 2층 난간 · 계단 난간 · 계단 단차 규칙
//  E. 씬 내용: 3겹 GLSL 화염 · 바 카운터/선반/잔걸이 · 테이블 3세트/러그 3 · 샹들리에 · 2층 마루/난간/계단/침대 2/등롱 · 창 유리 · 먼지
//  F. rest()·interact() — 2층 침대 E/탭: HP·MP 100% 풀회복 + 「푹 쉰 몸」 버프 + 아침 + 동료/소문 갱신 + onRest 콜백
//  G. update(dt,t): 화염 uTime 진행 · dt 클램프 · 외부 t · 시드 결정성 · NaN 없는 지오메트리
//  H. cullForCamera: 벽 밖 카메라 → 가까운 벽·천장 숨김(컷어웨이), 실내·2층에서는 전부 표시(2층 시야 안 가림)
//  I. dispose 수명주기 + 소스 위생(Math.random 금지 · EffectComposer/Bloom/HalfFloat 금지) + 미리보기 HTML 계약(WebGL 폴백 포함)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import * as THREE from '../vendor/three/three.module.min.js';
import {
  createDarkEngineInnInterior, getHeight as getHeightExport, getFloorAt, CAMERA_PRESETS, PRESET_IDS,
  ROOM, ANCHORS, INTERACTABLES, DOOR_EXIT, REST_ZONE, REST_BUFF, SPAWN_POINT, COLLISION, FLOOR2,
  MODULE_ID, MODULE_VERSION, DEFAULT_SEED
} from '../src/act1/act1_inn_interior_darkengine.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..'); // medieval-guild/
const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');

let pass = 0, fail = 0;
const failures = [];
function check(name, cond, detail) {
  if (cond) pass += 1;
  else { fail += 1; failures.push(name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : '')); console.log('FAIL: ' + name + (detail !== undefined ? ' ' + JSON.stringify(detail) : '')); }
}
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

/* ── A. 모듈·API 계약 ── */
const src = read('src/act1/act1_inn_interior_darkengine.js');
const preview = read('inn-interior-preview.html');
check('MODULE_ID', MODULE_ID === 'act1_inn_interior_darkengine');
check('MODULE_VERSION', typeof MODULE_VERSION === 'string' && MODULE_VERSION.length > 0);
check('DEFAULT_SEED', Number.isInteger(DEFAULT_SEED));
check('PRESET_IDS 4종', PRESET_IDS.length === 4 && ['overview', 'bar', 'hearth', 'loft'].every(k => PRESET_IDS.includes(k)));
check('CAMERA_PRESETS 라벨(한글)', ['전체 홀', '바 카운터', '벽난로', '2층 다락 침대'].every(l => Object.values(CAMERA_PRESETS).some(p => p.label === l)));
check('FLOOR2 = 2.80', FLOOR2 === 2.8 && ROOM.floor2 === 2.8);

const scene = new THREE.Scene();
let restCalls = [];
const inn = createDarkEngineInnInterior(THREE, { seed: DEFAULT_SEED, shadows: true, onRest: (r) => { restCalls.push(r); return { ok: true, tag: 'rested' }; } });
scene.add(inn.group);
check('API group', inn.group && inn.group.isGroup);
check('API update', typeof inn.update === 'function');
check('API dispose', typeof inn.dispose === 'function');
check('API cullForCamera', typeof inn.cullForCamera === 'function');
check('API interactables', Array.isArray(inn.interactables) && inn.interactables.length >= 5);
check('API doorExit', inn.doorExit && Number.isFinite(inn.doorExit.z) && Number.isFinite(inn.doorExit.outsideZ));
check('API restZone', inn.restZone && Number.isFinite(inn.restZone.x) && Number.isFinite(inn.restZone.z) && Number.isFinite(inn.restZone.y));
check('API spawnPoint', inn.spawnPoint && Number.isFinite(inn.spawnPoint.x) && Number.isFinite(inn.spawnPoint.z) && Number.isFinite(inn.spawnPoint.yaw));
check('API collision', inn.collision && typeof inn.collision.isBlocked === 'function' && Array.isArray(inn.collision.circles) && Array.isArray(inn.collision.rails) && inn.collision.bounds);
check('API getHeight (export + 반환)', typeof getHeightExport === 'function' && typeof inn.getHeight === 'function' && inn.getHeight === getHeightExport);
check('group.name', inn.group.name === 'DarkEngineInnInterior');
check('interactables id 5종', ['innkeeper', 'hearth', 'table', 'innBedRest', 'innDoor'].every(id => INTERACTABLES.some(o => o.id === id)));
check('interactables 필드 유한', INTERACTABLES.every(o => Number.isFinite(o.x) && Number.isFinite(o.z) && o.r > 0 && typeof o.label === 'string' && typeof o.prompt === 'string' && (o.floor === 1 || o.floor === 2)));
check('interactables = 반환값 동일', inn.interactables === INTERACTABLES);
check('doorExit = 반환값 동일', inn.doorExit === DOOR_EXIT && DOOR_EXIT.to === 'village' && DOOR_EXIT.outsideZ > ROOM.maxZ);
check('restZone = 반환값 동일', inn.restZone === REST_ZONE && inn.spawnPoint === SPAWN_POINT && inn.collision === COLLISION);
check('옵션만 넘겨도 동작(내부 THREE)', (() => { const c = createDarkEngineInnInterior({ quality: 'low' }); const ok = !!c.group && typeof c.update === 'function' && typeof c.dispose === 'function'; c.dispose(); return ok; })());

/* ── B. getHeight — 계단 오르내림 단조 증가 · 다락 ── */
const S = ROOM.stair;
const midX = (S.x0 + S.x1) / 2;
check('1층 바닥 = 0', getHeightExport(1.4, 3.5) === 0 && getHeightExport(0, 2.0) === 0 && getHeightExport(-3, 3) === 0);
check('계단 아래 입구(y=0)', near(getHeightExport(midX, S.zBottom), 0, 1e-9));
check('계단 꼭대기(y=FLOOR2)', near(getHeightExport(midX, S.zTop), FLOOR2, 1e-9));
check('계단 중간 = FLOOR2/2', near(getHeightExport(midX, (S.zBottom + S.zTop) / 2), FLOOR2 / 2, 1e-6), getHeightExport(midX, (S.zBottom + S.zTop) / 2));
{
  const N = 41; let prev = -1, monoUp = true, monoDown = true, inRange = true, prev2 = FLOOR2 + 1;
  const up = [];
  for (let i = 0; i < N; i++) {
    const z = S.zBottom + (S.zTop - S.zBottom) * (i / (N - 1));
    const h = getHeightExport(midX, z);
    up.push(h);
    if (h <= prev) monoUp = false;           // z 가 작아질수록(오를수록) 엄격히 증가
    if (h < 0 - 1e-9 || h > FLOOR2 + 1e-9) inRange = false;
    prev = h;
  }
  for (let i = N - 1; i >= 0; i--) { if (up[i] >= prev2) monoDown = false; prev2 = up[i]; }
  check('계단 오르기 단조 증가(41샘플)', monoUp, up.slice(0, 5));
  check('계단 내려가기 단조 감소(41샘플)', monoDown, up.slice(-5));
  check('계단 높이 범위 0..FLOOR2', inRange);
  check('계단 시작/끝 정확', near(up[0], 0, 1e-9) && near(up[N - 1], FLOOR2, 1e-9));
}
check('계단 폭 전체 동일 높이', near(getHeightExport(S.x0 + 0.02, 0.9), getHeightExport(S.x1 - 0.02, 0.9), 1e-9) && near(getHeightExport(S.x0 + 0.02, 0.9), FLOOR2 * (S.zBottom - 0.9) / (S.zBottom - S.zTop), 1e-9));
check('계단 밖 1층 = 0 (계단 옆)', getHeightExport(S.x0 - 0.2, 0.9) === 0 && getHeightExport(3.5, 0.0) === 0);
check('계단 위·아래 경계 연속', Math.abs(getHeightExport(midX, S.zTop + 0.002) - getHeightExport(midX, S.zTop - 0.002)) < 0.01 && Math.abs(getHeightExport(midX, S.zBottom - 0.002) - getHeightExport(midX, S.zBottom + 0.002)) < 0.01);
check('2층 다락 바닥 = FLOOR2 (높이 문맥 없이)', getHeightExport(1.95, -2.5) === FLOOR2 && getHeightExport(-4.5, -3.5) === FLOOR2 && getHeightExport(0.2, -1.2) === FLOOR2);
check('1층 다락 아래 문맥(y=0) → 0', getHeightExport(1.95, -2.5, 0) === 0 && getHeightExport(0.2, -3.0, 0) === 0);
check('2층 문맥(y=FLOOR2) → FLOOR2', getHeightExport(1.95, -2.5, FLOOR2) === FLOOR2 && getHeightExport(-2.9, -3.5, FLOOR2) === FLOOR2);
check('계단 위 문맥(y=ramp) → 경사값', near(getHeightExport(midX, 1.2, getHeightExport(midX, 1.2)), getHeightExport(midX, 1.2), 1e-9));
check('다락 밖 south = 0', getHeightExport(1.95, -0.5) === 0 && getHeightExport(1.95, -0.99) === 0);
check('실외·비유한 = 0', getHeightExport(20, 20) === 0 && getHeightExport(NaN, 1) === 0 && getHeightExport(1, Infinity) === 0);
check('getFloorAt — 1층/2층', getFloorAt(1.4, 3.5) === 1 && getFloorAt(1.95, -1.55, FLOOR2) === 2 && getFloorAt(1.95, -2.5) === 2);

/* ── C. restZone(2층 침대 앞) 좌표 유효성 ── */
const RZ = REST_ZONE;
check('restZone 2층 · 좌표 = 닻', RZ.floor === 2 && near(RZ.x, ANCHORS.rest.x) && near(RZ.z, ANCHORS.rest.z) && near(RZ.y, FLOOR2));
check('restZone 높이 = 2층 마루', near(getHeightExport(RZ.x, RZ.z), FLOOR2) && near(getHeightExport(RZ.x, RZ.z, RZ.y), FLOOR2));
check('restZone 다락 경계 안', RZ.x > ROOM.loft.minX + 0.3 && RZ.x < ROOM.loft.maxX - 0.3 && RZ.z > ROOM.loft.minZ + 0.5 && RZ.z < ROOM.loft.maxZ - 0.3, [RZ.x, RZ.z, ROOM.loft]);
check('restZone 침대 남쪽 앞(발치 앞)', RZ.z > RZ.bed.z + 1.3 && RZ.z < ROOM.loft.maxZ, [RZ.z, RZ.bed.z]);
check('restZone = interactables innBedRest 동일 좌표', (() => { const it = INTERACTABLES.find(o => o.id === 'innBedRest'); return it && it.floor === 2 && near(it.x, RZ.x) && near(it.y, RZ.y) && near(it.z, RZ.z) && it.action === 'rest'; })());
check('restZone 충돌 없음(플레이어 r 0.3)', COLLISION.isBlocked(RZ.x, RZ.z, 0.3, FLOOR2) === null, COLLISION.isBlocked(RZ.x, RZ.z, 0.3, FLOOR2));
check('restZone → 벽난로/바 상호작용점 1층 높이 0', (() => { const a = INTERACTABLES.find(o => o.id === 'hearth'), b = INTERACTABLES.find(o => o.id === 'innkeeper'), c = INTERACTABLES.find(o => o.id === 'innDoor'), d = INTERACTABLES.find(o => o.id === 'table'); return [a, b, c, d].every(o => o.floor === 1 && getHeightExport(o.x, o.z, 0) === 0); })());
check('restZone 보상 정의', RZ.heal.hp === 1 && RZ.heal.mp === 1 && RZ.heal.hpMode === 'full' && RZ.heal.mpMode === 'full' && RZ.buff.id === 'well_rested' && RZ.buff.label === '푹 쉰 몸' && RZ.buff.xpMult > 1 && RZ.buff.atkMult > 1 && RZ.morning === true && RZ.refreshCompanions === true && RZ.refreshRumors === true);
check('REST_BUFF = restZone.buff', REST_BUFF === RZ.buff && REST_BUFF.icon && REST_BUFF.durationSec > 0);
check('spawnPoint 1층 출입문 안쪽', near(getHeightExport(SPAWN_POINT.x, SPAWN_POINT.z), 0) && SPAWN_POINT.z < ROOM.door.z && SPAWN_POINT.z > 3.0 && near(SPAWN_POINT.y, 0));

/* ── D. collision ── */
const C = COLLISION;
check('bounds = 방 안쪽 경계', near(C.bounds.minX, -5.05) && near(C.bounds.maxX, 5.05) && near(C.bounds.minZ, -4.05) && near(C.bounds.maxZ, 4.05));
check('원형 충돌체 30개+', C.circles.length >= 30, C.circles.length);
check('원형 충돌체 유효', C.circles.every(c => Number.isFinite(c.x) && Number.isFinite(c.z) && c.r > 0.1 && c.r < 1.2 && (c.floor === 1 || c.floor === 2) && typeof c.label === 'string' && typeof c.id === 'string'));
check('1층/2층 원형 분리', C.circles.filter(c => c.floor === 1).length >= 25 && C.circles.filter(c => c.floor === 2).length >= 5, [C.circles.filter(c => c.floor === 1).length, C.circles.filter(c => c.floor === 2).length]);
check('난간 3종(다락·계단·칸막이)', C.rails.length === 3 && ['loftRail', 'stairRail', 'privacyScreen'].every(id => C.rails.some(r => r.id === id)));
check('난간 floor 속성(다락 2 · 계단 0(전층) · 칸막이 2)', C.rails.find(r => r.id === 'loftRail').floor === 2 && C.rails.find(r => r.id === 'stairRail').floor === 0 && C.rails.find(r => r.id === 'privacyScreen').floor === 2);
check('경계 밖 막힘', C.isBlocked(5.5, 0, 0.3, 0) === 'bounds' && C.isBlocked(0, -4.5, 0.3, 0) === 'bounds');
check('NaN 좌표 → invalid', C.isBlocked(NaN, 0, 0.3, 0) === 'invalid' && C.isBlocked(0, 0, NaN, 0) === 'invalid');
check('스폰 자리 자유', C.isBlocked(SPAWN_POINT.x, SPAWN_POINT.z, 0.3, 0) === null);
check('문 상호작용점 자유', C.isBlocked(1.4, 3.62, 0.3, 0) === null);
check('바 상호작용점 자유', C.isBlocked(0.80, -1.35, 0.3, 0) === null, C.isBlocked(0.80, -1.35, 0.3, 0));
check('벽난로 상호작용점 자유', C.isBlocked(-3.50, 0.0, 0.3, 0) === null, C.isBlocked(-3.50, 0.0, 0.3, 0));
check('테이블 상호작용점 자유', C.isBlocked(0.60, 1.15, 0.3, 0) === null, C.isBlocked(0.60, 1.15, 0.3, 0));
check('벽난로 원형 막힘', C.isBlocked(-4.50, 0, 0.3, 0) === 'hearth');
check('테이블 원형 막힘', C.isBlocked(-0.55, 1.2, 0.3, 0) === 'table2' && C.isBlocked(2.55, 1.35, 0.3, 0) === 'table3');
check('계단 옆에서 1층으로 진입 금지', C.isBlocked(4.7, 0.5, 0.3, 0) === 'stair' && C.isBlocked(4.2, 2.0, 0.3, 0) === 'stair');
check('계단 경사 위(y 맞음) 통행 가능', C.isBlocked(4.55, 0.9, 0.3, getHeightExport(4.55, 0.9)) === null, [getHeightExport(4.55, 0.9), C.isBlocked(4.55, 0.9, 0.3, getHeightExport(4.55, 0.9))]);
check('계단 안쪽 난간 막힘(계단 위)', C.isBlocked(4.05, 0.9, 0.2, getHeightExport(4.55, 0.9)) === 'stairRail');
check('2층 난간 막힘(다락→홀 추락 금지)', C.isBlocked(1.95, -0.9, 0.3, FLOOR2) === 'loftRail' && C.isBlocked(0.0, -1.0, 0.2, FLOOR2) === 'loftRail');
check('2층 난간 앞 통행 가능', C.isBlocked(1.95, -1.55, 0.3, FLOOR2) === null);
check('2층 큰 침대 막힘', C.isBlocked(1.95, -3.05, 0.3, FLOOR2) === 'bedDouble');
check('2층 침대 칸막이 막힘', C.isBlocked(2.98, -3.1, 0.2, FLOOR2) === 'privacyScreen');
check('2층 원형 장애물은 1층에서 무시', C.isBlocked(-2.9, -3.5, 0.2, 0) === null && C.isBlocked(-2.9, -3.5, 0.2, FLOOR2) === 'bedSingle');
check('1층 테이블은 2층에서 무시', C.isBlocked(-0.55, 1.2, 0.2, FLOOR2) === null || C.isBlocked(-0.55, 1.2, 0.2, FLOOR2) !== 'table2');

/* ── E. 씬 내용 ── */
const names = new Set();
let meshes = 0, sprites = 0, points = 0, lights = 0, dirLights = 0, pointLights = 0, badGeo = 0, triangles = 0;
inn.group.traverse(o => {
  if (o.name) names.add(o.name);
  if (o.isMesh) {
    meshes++;
    const g = o.geometry;
    if (g) {
      const p = g.attributes.position;
      if (p) {
        triangles += (g.index ? g.index.count : p.count) / 3;
        for (let i = 0; i < p.count; i++) { if (!Number.isFinite(p.getX(i)) || !Number.isFinite(p.getY(i)) || !Number.isFinite(p.getZ(i))) { badGeo++; break; } }
      }
    }
  } else if (o.isSprite) sprites++;
  else if (o.isPoints) points++;
  else if (o.isLight) { lights++; if (o.isDirectionalLight) dirLights++; if (o.isPointLight) pointLights++; }
});
check('메시 수 충실', meshes >= 180, meshes);
check('삼각형 8만+', triangles >= 80000, Math.round(triangles));
check('스프라이트(촛불·등롱) 20+', sprites >= 20, sprites);
check('Points 3종(불티·연기·먼지)', points >= 3, points);
check('조명 구성(방향광 1 + 점광 5+ · 총 8+)', dirLights >= 1 && pointLights >= 5 && lights >= 8, { dirLights, pointLights, lights });
check('NaN 지오메트리 0', badGeo === 0, badGeo);

const named = (n) => !!inn.group.getObjectByName(n);
for (const n of ['FlameStack3Layer', 'HearthPointLight', 'HearthEmbers', 'ChimneySmoke', 'HearthFloorGlow', 'HearthBoarCrest',
  'BarCounter', 'BarBackShelf', 'MugRack', 'BarLanternL', 'BarLanternR', 'BarLanternLight', 'BackBarLight',
  'TableSet1', 'TableSet2', 'TableSet3', 'Rug1', 'Rug2', 'Rug3', 'Chandelier', 'ChandelierPointLight',
  'InnLoft', 'LoftFloor', 'LoftRailing', 'Staircase', 'BedDouble', 'BedSingle', 'LoftRug', 'PrivacyScreen',
  'RestZoneMarker', 'RestZoneGlowSprite', 'LoftLantern', 'LoftLanternGlass', 'LoftLanternLight', 'BedCandleLight',
  'WindowGlass', 'WindowGlassS2', 'WindowGlassS3', 'WindowGlassS4', 'WindowGlassS5', 'WindowGlassN1', 'WindowGlassW1', 'WindowGlassE1',
  'ThresholdMat', 'DoorLeak', 'DoorGlowPool', 'TavernBoarSign', 'TavernBoarCrest', 'WindowSunbeam', 'SunbeamDustMotes',
  'InnSun', 'InnHemi', 'InnAmbient', 'InnMain', 'InnNorth', 'InnSouth', 'InnEast', 'InnWest', 'InnCeiling',
  'DoorLanternL', 'DoorLanternR', 'StairCornerLantern', 'WestLantern']) {
  check('씬 객체 ' + n, named(n));
}
const flame = inn.group.getObjectByName('FlameStack3Layer');
check('화염 3겹 셰이더 메시', flame && flame.children.length === 3 && flame.children.every(m => m.material && m.material.isShaderMaterial));
check('화염 = AdditiveBlending · depthWrite false', flame && flame.children.every(m => m.material.blending === THREE.AdditiveBlending && m.material.depthWrite === false));
check('화염 프래그먼트 노이즈(fbm/snoise)', flame && flame.children[0].material.fragmentShader.includes('snoise') && flame.children[0].material.fragmentShader.includes('fbm4'));
const sun = inn.group.getObjectByName('InnSun');
check('햇살 그림자 castShadow', sun && sun.castShadow === true && sun.shadow.mapSize.x >= 1024);
const glass = inn.group.getObjectByName('WindowGlass');
check('창 유리 발광 맵', glass && glass.material.map && glass.material.toneMapped === false);
check('창 유리 8장(남 5 · 북 1 · 서 1 · 동 1)', (() => { let n = 0; inn.group.traverse(o => { if (o.isMesh && o.material && o.material.name === 'windowGlassGlow') n++; }); return n === 8; })());
check('바 카운터 그룹 충실', inn.group.getObjectByName('BarCounter').children.length >= 5 && inn.group.getObjectByName('BarBackShelf').children.length >= 5 && inn.group.getObjectByName('MugRack').children.length >= 2, [inn.group.getObjectByName('BarCounter').children.length, inn.group.getObjectByName('BarBackShelf').children.length, inn.group.getObjectByName('MugRack').children.length]);
check('테이블 3세트 그룹', ['TableSet1', 'TableSet2', 'TableSet3'].every(n => inn.group.getObjectByName(n).children.length >= 4));
check('러그 3장 서로 다른 재질', (() => { const a = inn.group.getObjectByName('Rug1'), b = inn.group.getObjectByName('Rug2'), c = inn.group.getObjectByName('Rug3'); return a && b && c && a.isMesh && a.material !== b.material && b.material !== c.material && a.material !== c.material; })());
check('샹들리에 메시/스프라이트', inn.group.getObjectByName('Chandelier').isGroup && inn.group.getObjectByName('Chandelier').children.length >= 1);
check('계단 그룹 메시 충실', (() => { let n = 0; inn.group.getObjectByName('Staircase').traverse(o => { if (o.isMesh) n++; }); return n >= 8; })());
check('다락 난간 메시', (() => { let n = 0; inn.group.getObjectByName('LoftRailing').traverse(o => { if (o.isMesh) n++; }); return n >= 3; })());
check('침대 2개 그룹', ['BedDouble', 'BedSingle'].every(n => { let k = 0; inn.group.getObjectByName(n).traverse(o => { if (o.isMesh) k++; }); return k >= 3; }));
inn.group.updateMatrixWorld(true);
{
  const v = new THREE.Vector3();
  const marker = inn.group.getObjectByName('RestZoneMarker');
  marker.getWorldPosition(v);
  check('RestZoneMarker 위치 = restZone(2층 바닥)', Math.abs(v.x - RZ.x) < 0.05 && Math.abs(v.y - (FLOOR2 + 0.04)) < 0.03 && Math.abs(v.z - (RZ.z + 0.08)) < 0.12, [v.x, v.y, v.z]);
  const ll = inn.group.getObjectByName('LoftLantern');
  ll.getWorldPosition(v);
  check('LoftLantern 2층 상공에 매달림', v.y > FLOOR2 + 1.0 && v.y < 5.2 && v.z < ROOM.loft.maxZ, [v.x, v.y, v.z]);
  const ll2 = inn.group.getObjectByName('LoftLanternLight');
  ll2.getWorldPosition(v);
  check('LoftLanternLight 2층 다락 비춤', v.y > FLOOR2 + 0.8 && v.z < ROOM.loft.maxZ, [v.x, v.y, v.z]);
  const box = new THREE.Box3().setFromObject(inn.group.getObjectByName('Staircase'));
  check('계단 바운딩박스: 1층 바닥 ~ 2층 난간 높이', box.min.y < 0.15 && box.max.y > FLOOR2 + 0.85 && box.min.x < 4.2 && box.max.x > 5.0, [box.min.y, box.max.y, box.min.x, box.max.x]);
  const lbox = new THREE.Box3().setFromObject(inn.group.getObjectByName('LoftFloor'));
  check('다락 마루 바운딩박스: y≈FLOOR2 · z -4.05..-1.0', lbox.max.y > FLOOR2 && lbox.max.y < FLOOR2 + 0.06 && lbox.min.y < FLOOR2 - 0.3 && lbox.min.z < -4.0 && lbox.max.z > -1.05 && lbox.max.z < -0.85 && lbox.min.x < -5.0 && lbox.max.x > 5.0, [lbox.min.y, lbox.max.y, lbox.min.z, lbox.max.z]);
  const bd = new THREE.Box3().setFromObject(inn.group.getObjectByName('BedDouble'));
  check('2층 큰 침대 y 범위(FLOOR2 위)', bd.min.y > FLOOR2 - 0.05 && bd.max.y > FLOOR2 + 1.0 && bd.max.y < FLOOR2 + 1.6, [bd.min.y, bd.max.y]);
}

/* ── F. rest() · interact() · onRest 콜백 ── */
{
  restCalls = [];
  const r1 = inn.rest({ day: 5 });
  check('rest zone/floor', r1 && r1.zone === 'innBedRest' && r1.floor === 2);
  check('rest HP·MP 100% 풀회복 정의', r1.heal.hp === 1 && r1.heal.mp === 1 && r1.heal.hpMode === 'full' && r1.heal.mpMode === 'full');
  check('rest 「푹 쉰 몸」 버프', r1.buff && r1.buff.id === 'well_rested' && r1.buff.label === '푹 쉰 몸' && r1.buff.xpMult > 1 && r1.buff.atkMult > 1);
  check('rest 아침 전환 · 동료/소문 갱신', r1.morning === true && r1.dayAdvance === 1 && r1.day === 6 && r1.refreshCompanions === true && r1.refreshRumors === true);
  check('rest restCount 1', r1.restCount === 1);
  check('onRest 콜백 호출 · 결과 전달', restCalls.length === 1 && restCalls[0].zone === 'innBedRest' && restCalls[0].buff.id === 'well_rested' && restCalls[0].heal.hp === 1);
  check('onRest 반환값 전파', r1.callbackResult && r1.callbackResult.ok === true && r1.callbackResult.tag === 'rested');
  const r2 = inn.interact('innBedRest');
  check('interact(innBedRest) → rest + 콜백 2회', r2 && r2.zone === 'innBedRest' && r2.restCount === 2 && restCalls.length === 2);
  check('getRestCount/getLastRest', inn.getRestCount() === 2 && inn.getLastRest() && inn.getLastRest().restCount === 2);
  const e = inn.interact('innDoor');
  check('interact(innDoor) → 마을로 나가기', e && e.ok && e.type === 'exit' && e.outsideZ === DOOR_EXIT.outsideZ && e.to === 'village');
  const ru = inn.interact('innkeeper');
  check('interact(innkeeper) → 여관 주인/소문', ru && ru.ok && ru.type === 'rumor' && ru.label === '여관 주인');
  const ck = inn.interact('hearth');
  check('interact(hearth) → 요리', ck && ck.ok && ck.type === 'cook');
  const tb = inn.interact('table');
  check('interact(table) → 한 잔/소문', tb && tb.ok && tb.type === 'tavern_talk');
  check('interact(없는 id) → null', inn.interact('nope') === null);
  let newCalls = 0;
  inn.setOnRest(() => { newCalls++; return { replaced: true }; });
  const r3 = inn.rest();
  check('setOnRest 교체 동작', newCalls === 1 && r3.callbackResult && r3.callbackResult.replaced === true && restCalls.length === 2);
  inn.setOnRest(null);
  const r4 = inn.rest();
  check('setOnRest(null) → 콜백 없이 결과만', r4 && r4.restCount === 4 && r4.callbackResult === undefined);
  inn.setOnRest(() => { throw new Error('boom'); });
  const r5 = inn.rest();
  check('콜백 예외에도 rest 안전', r5 && r5.restCount === 5 && typeof r5.callbackError === 'string' && r5.callbackError.includes('boom'));
  inn.setOnRest((r) => { restCalls.push(r); return { ok: true }; });
}

/* ── G. update · 결정성 ── */
{
  const m = flame.children[0].material;
  const t0 = m.uniforms.uTime.value;
  inn.update(0.016); inn.update(0.016); inn.update(99);
  const t1 = m.uniforms.uTime.value;
  check('update 시 화염 uTime 진행', t1 > t0, [t0, t1]);
  check('dt 클램프(99s → 0.05s)', near(t1 - t0, 0.016 + 0.016 + 0.05, 1e-6), t1 - t0);
  inn.update(0.016, 12.5);
  check('update(dt, t) 외부 시간 반영', near(m.uniforms.uTime.value, 12.5, 1e-6), m.uniforms.uTime.value);
  const s1 = inn.getStats();
  const inn2 = createDarkEngineInnInterior(THREE, { seed: DEFAULT_SEED });
  const s2 = inn2.getStats();
  check('시드 결정성(동일 통계)', s1.meshes === s2.meshes && s1.triangles === s2.triangles && s1.textures === s2.textures && s1.lights === s2.lights, [s1, s2]);
  check('텍스처 38장+', s1.textures >= 38, s1.textures);
  check('재질 90종+', s1.materials >= 90, s1.materials);
  check('조명 8+ (인스턴스)', s1.lights >= 8, s1.lights);
  inn2.dispose();
  check('getStats 필드', s1.meshes > 0 && s1.sprites > 0 && s1.points === 3 && s1.drawCallsApprox === s1.meshes + s1.sprites + s1.points);
}

/* ── H. cullForCamera 컷어웨이 (2층 포함) ── */
const G = { south: inn.group.getObjectByName('InnSouth'), north: inn.group.getObjectByName('InnNorth'), east: inn.group.getObjectByName('InnEast'), west: inn.group.getObjectByName('InnWest'), ceiling: inn.group.getObjectByName('InnCeiling') };
inn.cullForCamera(new THREE.Vector3(7.27, 8.32, 8.39)); // 조감(남동 바깥)
check('조감: 남벽·동벽·천장 숨김', G.south.visible === false && G.east.visible === false && G.ceiling.visible === false, [G.south.visible, G.east.visible, G.ceiling.visible]);
check('조감: 북벽·서벽 보임', G.north.visible === true && G.west.visible === true);
inn.cullForCamera(new THREE.Vector3(1.0, 1.5, 1.5)); // 1층 실내
check('1층 실내: 벽 4면·천장 모두 보임', G.south.visible && G.north.visible && G.east.visible && G.west.visible && G.ceiling.visible);
inn.cullForCamera(new THREE.Vector3(-0.83, 4.04, -1.68)); // 2층 다락 실내 (loft 프리셋 카메라)
check('2층 다락 실내: 벽 4면·천장 모두 보임(시야 안 가림)', G.south.visible && G.north.visible && G.east.visible && G.west.visible && G.ceiling.visible, [G.south.visible, G.north.visible, G.east.visible, G.west.visible, G.ceiling.visible]);
inn.cullForCamera(new THREE.Vector3(1.95, 3.5, -2.5));
check('2층 침대 앞: 전부 보임', G.south.visible && G.ceiling.visible && G.north.visible && G.east.visible && G.west.visible);
inn.cullForCamera({ position: new THREE.Vector3(6.5, 2.0, 0.0) }); // 카메라 객체 — 동쪽 바깥
check('카메라 객체 입력 · 동쪽 바깥: 동벽 숨김', G.east.visible === false && G.west.visible === true && G.ceiling.visible === false);
inn.cullForCamera(new THREE.Vector3(-6.5, 2.0, 0.0));
check('서쪽 바깥: 서벽 숨김', G.west.visible === false && G.east.visible === true);
inn.cullForCamera(new THREE.Vector3(0.0, 2.0, -5.5));
check('북쪽 바깥: 북벽 숨김', G.north.visible === false && G.south.visible === true);
inn.cullForCamera(new THREE.Vector3(0.0, 2.0, 5.5));
check('남쪽 바깥: 남벽 숨김', G.south.visible === false && G.north.visible === true);
check('cullForCamera(null/이상값) 무시', (() => { try { inn.cullForCamera(null); inn.cullForCamera(undefined); inn.cullForCamera({}); return true; } catch (e) { return false; } })());
inn.cullForCamera(new THREE.Vector3(1.0, 1.5, 1.5));

/* ── I. dispose · 소스 위생 · 미리보기 HTML ── */
inn.dispose();
check('dispose 후 씬에서 제거', inn.group.parent === null);
check('dispose 후 update/cull/rest/interact 안전', (() => { try { inn.update(0.016); inn.cullForCamera(new THREE.Vector3(0, 1, 0)); const a = inn.rest(); const b = inn.interact('innDoor'); inn.dispose(); return a === null && b === null; } catch (e) { return false; } })());
check('소스 Math.random 금지', !/Math\.random\s*\(/.test(src));
{
  // 주석을 제거한 실행 코드에만 EffectComposer/Bloom/HalfFloat 가 없는지(헤더 주석의 '미사용' 문구는 제외)
  const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');
  check('EffectComposer/UnrealBloomPass/HalfFloat 미사용(실행 코드)', !/EffectComposer|UnrealBloomPass|HalfFloatType|HalfFloat/.test(codeOnly));
}
check('3겹 노이즈 화염 셰이더 재사용(NOISE_GLSL · FLAME_FRAG)', src.includes('const NOISE_GLSL') && src.includes('const FLAME_FRAG') && src.includes('FIRE_LAYERS'));
check('vendor three 로컬 ES 모듈 import', src.includes("from '../../vendor/three/three.module.min.js'"));
check('내보내기: named + default + getHeight', /export function createDarkEngineInnInterior/.test(src) && /export default createDarkEngineInnInterior/.test(src) && /export function getHeight/.test(src));
check('계약 반환 키 전부', ['group', 'update', 'dispose', 'cullForCamera', 'interactables', 'doorExit', 'restZone', 'spawnPoint', 'collision'].every(k => src.includes(k)));
check('미리보기 importmap three 로컬 벤더', preview.includes('"three": "./vendor/three/three.module.min.js"'));
check('미리보기 프리셋 4버튼', ['data-preset="overview"', 'data-preset="bar"', 'data-preset="hearth"', 'data-preset="loft"'].every(s => preview.includes(s)));
check('미리보기 푹 쉬기 · 계단 오르기 버튼', preview.includes('id="restBtn"') && preview.includes('id="walkBtn"') && preview.includes('푹 쉬기') && preview.includes('계단 오르기'));
check('미리보기 viewport-fit=cover · safe-area', preview.includes('viewport-fit=cover') && preview.includes('env(safe-area-inset-top'));
check('미리보기 reduced-motion 배려', preview.includes('prefers-reduced-motion'));
check('미리보기 모듈 import', preview.includes("from './src/act1/act1_inn_interior_darkengine.js'"));
check('미리보기 onRest 콜백 · getHeight 사용', preview.includes('onRest:') && preview.includes('getHeight('));
check('미리보기 WebGL 미지원 폴백', preview.includes('WebGL 없음') && preview.includes('enableFallback') && preview.includes("nogl") && preview.includes('bootFallback'));

console.log(`\n${MODULE_ID} v${MODULE_VERSION} QA: ${pass} PASS · ${fail} FAIL`);
if (fail) { console.log('FAILURES:', failures.length); process.exit(1); }
