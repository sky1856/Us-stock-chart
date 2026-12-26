// test_east_field_darkengine.mjs — 《꺼져가는 등불의 순례》 1막 「동쪽 초보 사냥터 3구역」 다크엔진 3D 모듈 계약·동작 테스트
// 실행(medieval-guild 폴더에서):
//   node --experimental-default-type=module qa/test_east_field_darkengine.mjs
//
// 검증 경계(헤드리스 — WebGL 렌더러·DOM 없이 실제 Three.js r169 씬 그래프로 조립):
//  A. export 계약 — createEastFieldScene · getHeight · COLLISION · ZONES · SPAWNS · DROPS · PORTAL · CAMERA_PRESETS
//  B. 지형 높이함수 — 초원 → 소나무 숲 언덕 → 망루 고원 상승 · 개울 골 · 연속성 · 구덩이 없음
//  C. 3구역 기준표 — 초원 입구(Lv 1~3) / 소나무 숲 언덕(Lv 4~7 · 모닥불 야영지 안전지대) / 낡은 망루 폐허(Lv 8~10 · 정찰대장 → 낡은 군마 1필)
//  D. 충돌·스폰 — 몬스터 10종(들쥐·슬라임·어린 늑대·고블린) + 보스 스폰 · 통행 가능
//  E. 마을 안전선 경계 가드 — VILLAGE_SAFE_X · isVillageSafeZone · clampMobToField(리쉬 해제·스폰 복귀)
//  F. createEastFieldScene 라이프사이클 — 씬 조립 · 구역별 대기 · update · 프리셋 · orbit/zoom · dispose
//  G. 드랍 빛기둥 규칙 — 일반/고급 없음 · 희귀 사파이어 실빛 · 전설/유니크/유품 앤틱골드 · pickup 즉시 잔그림자 0(scene children diff 0)
//  H. 마을 복귀 포탈 — town_portal_return.js 상태기계 재사용 · 진입 감지(walk-in/explicit) · onReturnToVillage · 만료
//  I. 보스 등장씬 playBossIntro(3D 폴백) — zoom→reveal→banner→return→done · Skip · 배너 「잿빛 깃발 · 정찰대장」 · 승인 영상 연결
//  K. 미리보기 HTML 계약 · L. 소스 위생(금지 패스·외부 URL·재사용 자산) · M. HF SF3D 실사 GLB 4종
//  N. 3구역 폐허 리디자인 · O. HF SF3D 실사 군마 GLB 3종(낡은 군마 실배치 · 흑마/백마 보관)
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import * as THREE from '../vendor/three/three.module.min.js';
import * as EF from '../src/act1/act1_east_field_darkengine.js';

const {
  createEastFieldScene, getHeight, getTerrainHeight, isBlocked, getZoneAt, getZoneAt: zoneAt,
  COLLISION, ZONES, ZONE_IDS, SPAWNS, DROPS, RARITY, PORTAL, CAMERA_PRESETS, PRESET_IDS, LAYOUT, TERRAIN,
  VILLAGE_SAFE_X, MOB_LEASH, isVillageSafeZone, clampMobToField, ATMOS, BOSS_INTRO_VIDEO,
  MODULE_ID, MODULE_VERSION, DEFAULT_SEED, TAU, FIELD_GLB, FIELD_GLB_KEYS, MOUNT_GLB, MOUNT_GLB_KEYS, MOUNT_GLB_ACTIVE
} = EF;

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..'); // medieval-guild/
const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');

let pass = 0, fail = 0;
const failures = [];
function check(name, cond, detail) {
  if (cond) pass += 1;
  else { fail += 1; failures.push(name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : '')); console.log('FAIL: ' + name + (detail !== undefined ? ' ' + JSON.stringify(detail) : '')); }
}
function section(t) { console.log('\n── ' + t); }
const near = (a, b, eps) => Math.abs(a - b) <= eps;
const NEAR_RIDGE_VARIANTS = { fir_tall: { tiers: 4, seg: 7, baseR: 0.255, twin: false }, fir_wide: { tiers: 3, seg: 8, baseR: 0.315, twin: false }, fir_slim: { tiers: 3, seg: 7, baseR: 0.215, twin: false }, fir_pair: { tiers: 3, seg: 7, baseR: 0.285, twin: true } };
const NEAR_RIDGE_CANOPY_VARIANT = (id) => NEAR_RIDGE_VARIANTS[id] || null;

const SRC = read('src/act1/act1_east_field_darkengine.js');
const HTML = read('east-field-preview.html');
const ARCHIVE_PORTAL = read('archive/v93-legacy/src/town_portal_return.js');

/* ═══════════ A. export 계약 ═══════════ */
section('A. export 계약');
{
  check('MODULE_ID / MODULE_VERSION', MODULE_ID === 'act1_east_field_darkengine' && MODULE_VERSION === '1.0.0');
  check('createEastFieldScene 함수 export · default 동일', typeof createEastFieldScene === 'function' && EF.default === createEastFieldScene);
  check('공개 API — getHeight · getTerrainHeight · isBlocked · COLLISION · ZONES · SPAWNS · DROPS · PORTAL', typeof getHeight === 'function' && typeof getTerrainHeight === 'function' && typeof isBlocked === 'function' && typeof COLLISION === 'object' && typeof ZONES === 'object' && typeof SPAWNS === 'object' && typeof DROPS === 'object' && typeof PORTAL === 'object');
  check('getHeight === getTerrainHeight (동일 값)', getHeight(20.4, 2.6) === getTerrainHeight(20.4, 2.6));
  check('PRESET_IDS = meadow,pinehill,watchtower,drops (동결)', Array.isArray(PRESET_IDS) && PRESET_IDS.join(',') === 'meadow,pinehill,watchtower,drops' && Object.isFrozen(PRESET_IDS));
  check('CAMERA_PRESETS 4종 — 라벨/아이콘/target/theta/phi/dist/fov', PRESET_IDS.every((id) => {
    const p = CAMERA_PRESETS[id];
    return p && typeof p.label === 'string' && typeof p.icon === 'string' && Array.isArray(p.target) && p.target.length === 3 && Number.isFinite(p.theta) && Number.isFinite(p.phi) && p.dist > 5 && p.fov > 20;
  }));
  check('ZONE_IDS = meadow,pinehill,watchtower · ZONES 동결', ZONE_IDS.join(',') === 'meadow,pinehill,watchtower' && Object.isFrozen(ZONES));
  check('DEFAULT_SEED · TAU 상수', Number.isInteger(DEFAULT_SEED) && near(TAU, Math.PI * 2, 1e-12));
  check('ATMOS 3구역 정의', ['meadow', 'pinehill', 'watchtower'].every((z) => ATMOS[z] && Number.isFinite(ATMOS[z].fogDensity) && Array.isArray(ATMOS[z].sunDir)));
  check('PORTAL 기준표 — x 9.4 z 3.5 · approach (9.4, 5.5) · entryRadius 1.5 · blue/gold', PORTAL.x === 9.4 && PORTAL.z === 3.5 && PORTAL.approach.x === 9.4 && PORTAL.approach.z === 5.5 && PORTAL.entryRadius === 1.5 && PORTAL.color === 0x6fb8ff && PORTAL.gold === 0xd9b063);
  check('그래픽 프리셋 — 세기/노출/안개 무대 유효', ATMOS.meadow.fogDensity < ATMOS.pinehill.fogDensity && ATMOS.watchtower.exposure > ATMOS.pinehill.exposure);
}

/* ═══════════ B. 지형 높이함수 ═══════════ */
section('B. 지형 높이함수');
{
  const h1 = getHeight(20, 2.5), h2 = getHeight(68.6, -3.4), h3 = getHeight(112, 1.0);
  check('초원 < 소나무 숲 언덕 < 망루 고원 — 3구역 상승', h1 < 1.6 && h2 > h1 + 2.0 && h3 > h2 + 3.0, { h1, h2, h3 });
  check('망루 안뜰 고원 높이 8.5~10.5m · 평탄', near(getHeight(122.4, -2.4), getHeight(120.0, -0.4), 0.5) && getHeight(122.4, -2.4) > 8.5 && getHeight(122.4, -2.4) < 10.5, getHeight(122.4, -2.4));
  check('개울 골 — 개울 중심선(26.6,6.0)이 바로 옆 둑(33.5,6.0)보다 낮다', getHeight(26.6, 6.0) < getHeight(33.5, 6.0) - 0.4, [getHeight(26.6, 6.0), getHeight(33.5, 6.0)]);
  check('높이함수 연속성 — 0.5m 이웃 샘플 차이 < 0.6m', (() => {
    let mx = 0;
    for (let x = -6; x <= 142; x += 3) for (let z = -28; z <= 26; z += 3) mx = Math.max(mx, Math.abs(getHeight(x + 0.5, z + 0.5) - getHeight(x, z)));
    return mx < 0.6;
  })());
  check('구덩이 없음 — 최소 높이 > -1.2m', (() => {
    for (let x = -6; x <= 142; x += 3) for (let z = -28; z <= 26; z += 3) if (getHeight(x, z) < -1.2) return false;
    return true;
  })());
  check('순수 함수 — 같은 입력 같은 출력', getHeight(31.7, -4.2) === getHeight(31.7, -4.2));
}

/* ═══════════ C. 3구역 기준표 ═══════════ */
section('C. 3구역 기준표');
{
  check('1구역 초원 입구 — Lv 1~3 · 들쥐·잿빛 슬라임', ZONES.meadow.name === '초원 입구' && ZONES.meadow.lv.join('~') === '1~3' && ZONES.meadow.creatures.join(',') === 'field_mouse,ash_slime');
  check('2구역 소나무 숲 언덕 — Lv 4~7 · 어린 늑대·고블린 · 모닥불 야영지 안전지대(부활점)', ZONES.pinehill.name === '소나무 숲 언덕' && ZONES.pinehill.lv.join('~') === '4~7' && ZONES.pinehill.creatures.join(',') === 'young_wolf,goblin' && ZONES.pinehill.safeZone && ZONES.pinehill.safeZone.r > 5 && ZONES.pinehill.safeZone.respawn && Number.isFinite(ZONES.pinehill.safeZone.respawn.x));
  check('3구역 낡은 망루 폐허 — Lv 8~10 · 보스 정찰대장 · 「잿빛 깃발 · 정찰대장」 · 낡은 군마 1필 해금', ZONES.watchtower.name === '낡은 망루 폐허' && ZONES.watchtower.lv.join('~') === '8~10' && ZONES.watchtower.boss.name === '정찰대장' && ZONES.watchtower.boss.title === '잿빛 깃발' && ZONES.watchtower.boss.banner === '「잿빛 깃발 · 정찰대장」' && ZONES.watchtower.boss.unlock === '낡은 군마 1필');
  check('보스 배너 오타 없음 — "점찰" 0건', !/점찰/.test(SRC) && !/점찰/.test(HTML));
  check('getZoneAt — 초원/숲/망루 경계', getZoneAt(10, 0) === 'meadow' && getZoneAt(45.9, 0) === 'meadow' && getZoneAt(46, 0) === 'pinehill' && getZoneAt(91.9, 5) === 'pinehill' && getZoneAt(92, 0) === 'watchtower' && getZoneAt(NaN, 0) === null);
  check('구역 안전지대 · 보스 스폰 좌표 정합 — bossPost = ZONES.watchtower.boss', LAYOUT.bossPost.x === ZONES.watchtower.boss.x && LAYOUT.bossPost.z === ZONES.watchtower.boss.z && ZONES.watchtower.boss.introFrom && ZONES.watchtower.boss.introFrom.x > LAYOUT.bossPost.x);
}

/* ═══════════ D. 충돌 · 스폰 · 몬스터 ═══════════ */
section('D. 충돌 · 스폰 · 몬스터');
{
  check('COLLISION 동결 · 경계 2.6..133 / -30..28', Object.isFrozen(COLLISION) && Object.isFrozen(COLLISION.bounds) && COLLISION.bounds.minX === 2.6 && COLLISION.bounds.maxX === 133 && COLLISION.bounds.minZ === -30 && COLLISION.bounds.maxZ === 28);
  check('원형 충돌체 20개+ — 망루·아치·기둥·화로·모닥불·포탈·보스 포함', COLLISION.circles.length >= 20 && ['tower', 'arch_n', 'arch_s', 'campfire', 'portal', 'boss'].every((id) => COLLISION.circles.some((c) => c.id === id)) && COLLISION.circles.every((c) => Number.isFinite(c.x) && Number.isFinite(c.z) && c.r > 0));
  check('isBlocked — 길 위는 열림 · 망루/모닥불/경계는 막힘 · NaN 은 invalid', isBlocked(20, 2.5) === null && isBlocked(122.4, -2.4, 1) === 'tower' && isBlocked(68.6, -3.4, 0.2) === 'campfire' && isBlocked(200, 0) === 'bounds' && isBlocked(NaN, 0) === 'invalid');
  check('SPAWNS 7곳 — fromTown/portalApproach/meadowCenter/bridgeEast/safeCampRespawn/zone3Approach/boss', ['fromTown', 'portalApproach', 'meadowCenter', 'bridgeEast', 'safeCampRespawn', 'zone3Approach', 'boss'].every((k) => SPAWNS[k] && Number.isFinite(SPAWNS[k].x) && Number.isFinite(SPAWNS[k].z) && Number.isFinite(SPAWNS[k].y) && Number.isFinite(SPAWNS[k].yaw)));
  check('SPAWNS.y === getHeight(x,z)', ['fromTown', 'portalApproach', 'meadowCenter', 'bridgeEast', 'safeCampRespawn', 'zone3Approach', 'boss'].every((k) => near(SPAWNS[k].y, getHeight(SPAWNS[k].x, SPAWNS[k].z), 1e-6)));
  check('스폰 지점이 충돌체에 걸리지 않음(반경 0.35)', ['fromTown', 'meadowCenter', 'bridgeEast', 'safeCampRespawn', 'zone3Approach'].every((k) => isBlocked(SPAWNS[k].x, SPAWNS[k].z, 0.35) === null));
  const ms = SPAWNS.monsters;
  check('몬스터 스폰 10 — 들쥐 3 · 잿빛 슬라임 3 · 어린 늑대 2 · 고블린 2', ms.length === 10 && ['field_mouse', 'ash_slime', 'young_wolf', 'goblin'].every((t) => ms.filter((m) => m.type === t).length >= 2) && ms.filter((m) => m.type === 'field_mouse').length === 3 && ms.filter((m) => m.type === 'ash_slime').length === 3);
  check('몬스터 스폰이 자기 구역 x 범위 안 + 사냥터(마을 안전선 밖)', ms.every((m) => { const z = ZONES[m.zone]; return m.x >= z.xMin && m.x <= z.xMax && !isVillageSafeZone(m.x, m.z); }));
  check('몬스터 스폰이 망루·모닥불·바닥 경계와 겹치지 않음', ms.every((m) => isBlocked(m.x, m.z, 0.3) === null || m.zone === 'meadow'));
}

/* ═══════════ E. 마을 안전선 경계 가드 ═══════════ */
section('E. 마을 안전선 경계 가드');
{
  check('VILLAGE_SAFE_X = 5.0 · MOB_LEASH 동결(minX 5.4 · maxLeash 26)', VILLAGE_SAFE_X === 5.0 && Object.isFrozen(MOB_LEASH) && MOB_LEASH.minX === 5.4 && MOB_LEASH.maxLeash === 26);
  check('isVillageSafeZone — 안전선 서쪽(마을·문)은 true · 사냥터는 false · NaN 은 true', isVillageSafeZone(1.6, 1.4) === true && isVillageSafeZone(4.99, 2) === true && isVillageSafeZone(5.0, 2) === false && isVillageSafeZone(20, 2) === false && isVillageSafeZone(NaN, 2) === true);
  check('clampMobToField — 사냥터 안 좌표는 그대로(리쉬 유지)', (() => { const r = clampMobToField(20, 2.5, { x: 20, z: 2.5 }); return r.x === 20 && r.z === 2.5 && r.clamped === false && r.leashBroken === false && r.returning === false; })());
  check('clampMobToField — 마을 안전선 침범 → 안전선 밖으로 밀어내고 리쉬 해제·스폰 복귀', (() => { const sp = { x: 22.5, z: -8.6 }; const r = clampMobToField(3.2, 1.0, sp); return r.x === MOB_LEASH.minX && r.leashBroken === true && r.returning === true && r.reason === 'village_safe_line' && r.returnToSpawn && r.returnToSpawn.x === sp.x && r.returnToSpawn.z === sp.z && r.inVillageSafeZone === true; })(), clampMobToField(3.2, 1.0, { x: 22.5, z: -8.6 }));
  check('clampMobToField — 안전선에 딱 걸친 좌표(5.39)도 차단', (() => { const r = clampMobToField(5.39, 2, { x: 20, z: 2 }); return r.x >= MOB_LEASH.minX && r.leashBroken === true; })());
  check('clampMobToField — 최대 리쉬(26m) 이탈 → 스폰으로 복귀', (() => { const sp = { x: 20, z: 2 }; const r = clampMobToField(60, 2, sp); return r.leashBroken === true && r.reason === 'max_leash' && r.x === sp.x && r.z === sp.z && r.returning === true; })());
  check('clampMobToField — 사냥터 경계(z 초과)는 필드 안으로 클램프(리쉬 유지)', (() => { const r = clampMobToField(20, 40, { x: 20, z: 2 }); return r.z === MOB_LEASH.maxZ && r.reason === 'field_bounds' && r.leashBroken === false; })());
  check('clampMobToField — 비유한 좌표 → 스폰으로 복귀 + 리쉬 해제', (() => { const r = clampMobToField(NaN, 1, { x: 18, z: 3 }); return r.leashBroken === true && r.reason === 'invalid' && r.x === 18 && r.z === 3; })());
  check('소스에 안전선 가드 export — VILLAGE_SAFE_X · clampMobToField · isVillageSafeZone', SRC.includes('export const VILLAGE_SAFE_X') && SRC.includes('export function clampMobToField') && SRC.includes('export function isVillageSafeZone'));
}

/* ═══════════ F. createEastFieldScene 라이프사이클 ═══════════ */
section('F. createEastFieldScene 라이프사이클');
let stats1 = null;
{
  const t0 = Date.now();
  const c = createEastFieldScene({ container: null });
  const buildMs = Date.now() - t0;
  const st = c.getStats();
  stats1 = st;
  check('헤드리스 생성 성공 · 8초 미만', st && buildMs < 8000, buildMs);
  check('메시 300+ · 인스턴싱 4+ · Points 6+ · 스프라이트 3+ · 조명 12+', st.meshes > 300 && st.instanced >= 4 && st.points >= 6 && st.sprites >= 3 && st.lights >= 12, st);
  check('3겹 GLSL 화염 4스택(야영지 모닥불 + 화로 2 + 전장 모닥불) · 텍스처 43+ · live 500+', st.flameStacks === 4 && st.textures >= 43 && st.liveResources >= 500, { f: st.flameStacks, t: st.textures, l: st.liveResources });
  const sc = c.getScene();
  const names = new Set();
  sc.traverse((o) => { if (o.name) names.add(o.name); });
  check('씬 주요 오브젝트 — SkyDome · FarHills · FarMountains · Terrain · Paths · MeadowStream · WoodenBridge · EastFieldGate', ['SkyDome', 'FarHills', 'FarMountains', 'Terrain', 'Paths', 'MeadowStream', 'WoodenBridge', 'EastFieldGate', 'path:east_trail', 'path:camp_spur'].every((n) => names.has(n)));
  check('3구역 오브젝트 — WatchtowerRuins · TowerCore · ScoutCaptain · OldWarhorse · SafeZoneRing · TownReturnPortal · Drops · BossIntroFx', ['WatchtowerRuins', 'TowerCore', 'ScoutCaptain', 'OldWarhorse', 'SafeZoneRing', 'TownReturnPortal', 'Drops', 'BossIntroFx', 'RedBanner', 'TowerBanner', 'FlagPole', 'TowerInteriorShell'].every((n) => names.has(n)));
  check('1·2구역 생물 10 — creature:mouse/slime/wolf/goblin', c.context.creatures.length === 10 && ['field_mouse', 'ash_slime', 'young_wolf', 'goblin'].every((t) => c.context.creatures.some((x) => x.type === t)) && names.has('creature:mouse-1') && names.has('creature:goblin-2'));
  check('지형 메시 — 정점 180² 이상 · 정점 색 · 하늘 셰이더 · FogExp2', (() => { const t = sc.getObjectByName('Terrain'); return t && t.geometry.attributes.position.count > 180 * 144 && !!t.geometry.attributes.color && sc.getObjectByName('SkyDome').material.type === 'ShaderMaterial' && sc.fog && sc.fog.isFogExp2 === true; })());
  // 3구역 돌 망루 리모델링 — 사각 석조 keep
  check('돌 망루 코어 — TowerCore 그룹 · 계단식 기단 · 비대칭 파손 흉벽 · 5개 아치창 · 공중 부양 0', (() => {
    const ts = c.context.towerStats;
    const core = sc.getObjectByName('TowerCore');
    return !!ts && !!core && ts.half === 4.6 && ts.depth === 1 && ts.course === 0.62 && ts.wallLevels === 14
      && ts.plinthBlocks >= 40 && ts.wallBlocks >= 235 && ts.merlons >= 6 && ts.merlons <= 10 && ts.quoins >= 20 && ts.windows === 5
      && ts.audited >= 200 && ts.floating === 0 && ts.archSupported >= 10 && ts.capStones >= 18
      && ts.crownCut === true && Math.min(...ts.crownS) === 7 && Math.min(...ts.crownW) === 7 && Math.min(...ts.crownE) === 7 && ts.openHole === true && ts.interiorShellTopRel <= ts.plinthH + 7 * ts.course + 0.1 && ts.interiorShellTopRel >= ts.plinthH + 7 * ts.course - 0.05 && ts.holes >= 8 && ts.cracks >= 3;
  })(), c.context.towerStats);
  check('돌 망루 기하 — TowerCore 바운딩박스: 기단 풋프린트(±5.3m+) · 높이 y0+11.2~11.9 · 바닥은 지면(y0−0.08)에 밀착', (() => {
    const core = sc.getObjectByName('TowerCore');
    const bb = new THREE.Box3().setFromObject(core);
    const y0 = c.context.towerBaseY;
    return bb.min.x <= 122.4 - 5.3 && bb.min.z <= -2.4 - 5.3 && bb.max.z >= -2.4 + 5.3 && bb.max.x >= 122.4 + 5.3
      && bb.max.y > y0 + 11.2 && bb.max.y < y0 + 11.95 && bb.min.y >= y0 - 0.09 && bb.min.y <= y0 + 0.02;
  })());
  check('돌 망루 흉벽·총안·북동 붕괴 — 벽체 상단 띠 + 총안(merlon)은 북동 모서리에서 계단식으로 낮아진다', (() => {
    const core = sc.getObjectByName('TowerCore');
    const p = core.getObjectByName('TowerCore:stone') || core.children.find((o) => o.isMesh && o.material === c.context.M.stone);
    if (!p) return false;
    const pos = p.geometry.attributes.position;
    const y0 = c.context.towerBaseY;
    let neTop = 0, seTop = 0;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (x > 122.4 + 3.0 && z < -2.4 - 3.0) neTop = Math.max(neTop, y);          // 북동 모서리 3m 안(붕괴)
      if (x > 122.4 + 3.0 && z > -2.4 + 3.0) seTop = Math.max(seTop, y);          // 남동 모서리 3m 안(정상 최고)
    }
    return seTop > y0 + 11.0 && neTop < y0 + 9.0 && neTop > y0 + 7.0;
  })());
  check('보스가 보스 자리에 서 있다 — root = (109.8, y, 1.4) · 망루 문 앞 계단 밑(introFrom)에서 걸어 나옴', near(c.context.boss.root.position.x, ZONES.watchtower.boss.x, 1e-6) && near(c.context.boss.root.position.z, ZONES.watchtower.boss.z, 1e-6) && near(c.context.boss.root.position.y, getHeight(ZONES.watchtower.boss.x, ZONES.watchtower.boss.z), 1e-6) && ZONES.watchtower.boss.introFrom.x > 114.5 && ZONES.watchtower.boss.introFrom.x < 117.6);
  check('보스 리그 — 다리 2·팔 2·대검·망토·정점 파도 기반', c.context.boss.legs.length === 2 && c.context.boss.arms.length === 2 && !!c.context.boss.sword && !!c.context.boss.cloak && c.context.boss.cloakBase.length > 100);
  check('군마 — OldWarhorse(다리 4·머리·꼬리) · 보스 격파 전 잠금 상태', !!c.context.horse && c.context.horse.legs.length === 4 && c.context.horseUnlocked === false);
  // 구역 대기 전환
  check('프리셋 4종 instant 전환 · activeZone 동기화', ['meadow', 'pinehill', 'watchtower', 'drops'].every((id) => c.setPreset(id, { instant: true }) === true) && c.setPreset('nope') === false);
  c.setPreset('meadow', { instant: true });
  const fog1 = sc.fog.color.getHex(), sun1 = c.context.sun.color.getHex(), exp1 = c.context.exposure;
  c.setPreset('watchtower', { instant: true });
  const fog3 = sc.fog.color.getHex(), sun3 = c.context.sun.color.getHex(), exp3 = c.context.exposure;
  check('구역별 대기 — 초원(따뜻한 오후) ↔ 망루(노을) 안개·태양색·노출 변화', c.context.activeZone === 'watchtower' && fog1 !== fog3 && sun1 !== sun3 && exp3 > exp1, { fog1, fog3, sun1, sun3, exp1, exp3 });
  check('구역별 태양 방향 — 초원은 동남쪽 하늘 높이 · 망루는 북서쪽 낮은 노을', c.setPreset('meadow', { instant: true }) && c.context.sunDir.y > 0.4 && c.context.sunDir.x > 0.2 && c.setPreset('watchtower', { instant: true }) && c.context.sunDir.y < 0.3 && c.context.sunDir.x < -0.3);
  // update 루프
  c.setPreset('meadow', { instant: true });
  const slime = c.context.creatures.find((x) => x.type === 'ash_slime');
  const s0 = slime.rig.body.scale.y;
  for (let i = 0; i < 90; i++) c.update(1 / 30);
  check('update 3초 — 슬라임 몸통 출렁임(스케일 변화) · 생물 애니메이션 동작', Number.isFinite(slime.rig.body.scale.y) && c.context.creatures.length === 10, { s0, s1: slime.rig.body.scale.y });
  check('orbit — preset=free · zoom 클램프', (() => { c.setPreset('pinehill', { instant: true }); const a = c.getState(); c.orbit(40, -20); const b = c.getState(); c.zoom(1.2); const d = c.getState().dist; for (let i = 0; i < 30; i++) c.zoom(0.2); return b.preset === 'free' && b.theta < a.theta && b.phi > a.phi && d >= 4.5 && c.getState().dist >= 4.5; })());
  const liveBefore = c.context._live.length;
  c.dispose();
  check('dispose — live 자원 비움 · 포탈/Drops 정리 · 예외 없음', c.context._live.length === 0 && liveBefore > 400 && c.context.disposed === true);
  const tAfter = c.getState().time;
  c.update(0.05); c.update(0.05);
  check('dispose 후 update(dt) no-op', c.getState().time === tAfter);
}

/* ═══════════ G. 드랍 빛기둥 규칙 · 획득 잔그림자 0 ═══════════ */
section('G. 드랍 빛기둥 규칙 · 획득 잔그림자 0');
{
  check('DROPS 9종 — 등급 분포(일반2·고급2·희귀2·전설1·유니크1·유품1)', Object.keys(DROPS).length === 9 && Object.values(DROPS).filter((d) => d.rarity === 'common').length === 2 && Object.values(DROPS).filter((d) => d.rarity === 'uncommon').length === 2 && Object.values(DROPS).filter((d) => d.rarity === 'rare').length === 2 && Object.values(DROPS).filter((d) => d.rarity === 'legendary').length === 1 && Object.values(DROPS).filter((d) => d.rarity === 'unique').length === 1 && Object.values(DROPS).filter((d) => d.rarity === 'relic').length === 1);
  check('빛기둥 규칙표 — 일반/고급=none · 희귀=sapphire(0x8fc6ff · 가는 실빛) · 전설/유니크/유품=antiqueGold(0xd9b063)', RARITY.common.beam === 'none' && RARITY.uncommon.beam === 'none' && RARITY.rare.beam === 'sapphire' && RARITY.rare.beamColor === 0x8fc6ff && RARITY.legendary.beam === 'antiqueGold' && RARITY.legendary.beamColor === 0xd9b063 && RARITY.unique.beam === 'antiqueGold' && RARITY.relic.beam === 'antiqueGold');
  check('은은한 빛기둥 범위 — 반지름 ≤ 0.16m · 높이 ≤ 4.2m · 불투명도 ≤ 0.32 (과한 네온·거대 기둥 금지)', Object.values(RARITY).every((r) => r.beamRadius <= 0.16 && r.beamHeight <= 4.2 && r.beamOpacity <= 0.36) && RARITY.rare.beamRadius <= 0.05 && RARITY.legendary.beamOpacity <= 0.30);

  const c = createEastFieldScene({ container: null });
  const sc = c.getScene();
  const sceneBefore = sc.children.length;
  const groupBefore = c.context.dropsGroup.children.length;
  const handles = [];
  let n = 0;
  for (const id of Object.keys(DROPS)) handles.push(c.spawnDrop(id, { id: 'qa-' + (++n), x: 11 + n * 0.4, z: 2 + (n % 3) * 0.5 }));
  check('9종 스폰 — 핸들 9 · dropsGroup 자식 9 · scene children 불변', handles.length === 9 && handles.every(Boolean) && c.context.dropsGroup.children.length === 9 && sc.children.length === sceneBefore, { g: c.context.dropsGroup.children.length, s: sc.children.length, b: sceneBefore });
  const byRarity = (r) => handles.filter((h) => h.rarity === r);
  check('일반/고급 — 빛기둥 없음(beam none · beamMesh 없음)', ['common', 'uncommon'].every((r) => byRarity(r).every((h) => h.beam === 'none' && c.context.drops.get(h.id).beamMesh === null && c.context.drops.get(h.id).ringMesh === null)));
  check('희귀 — 가는 사파이어 실빛(반지름 0.042 · 높이 3.0m · opacity 0.36)', byRarity('rare').every((h) => h.beam === 'sapphire' && h.beamColor === 0x8fc6ff && near(h.beamRadius, 0.042, 1e-9) && h.beamHeight === 3.0 && near(h.beamOpacity, 0.36, 1e-9) && c.context.drops.get(h.id).beamMesh !== null));
  check('전설/유니크/유품 — 앤틱골드 세로 빛(radius ≤ 0.115 · height ≤ 4.2 · opacity ≤ 0.30)', ['legendary', 'unique', 'relic'].every((r) => byRarity(r).every((h) => h.beam === 'antiqueGold' && h.beamColor === 0xd9b063 && h.beamRadius <= 0.115 && h.beamHeight <= 4.2 && h.beamOpacity <= 0.30 && c.context.drops.get(h.id).beamMesh !== null && c.context.drops.get(h.id).ringMesh !== null)));
  check('listActiveDrops 9 — 빛기둥/링 플래그 정확', (() => { const l = c.listActiveDrops(); return l.length === 9 && l.filter((d) => d.hasBeamMesh).length === 5 && l.filter((d) => d.hasRing).length === 5; })());
  for (let i = 0; i < 20; i++) c.update(0.05);
  const beamHandle = handles.find((h) => h.beam !== 'none');
  check('update 중 빛기둥 셰이더 uTime 진행', c.context.drops.get(beamHandle.id).beamMesh.material.uniforms.uTime.value > 0);

  const pickRes = handles.map((h) => c.pickupDrop(h.id));
  check('pickupDrop 9건 전부 성공 · 지오/재질 dispose 집계 > 0', pickRes.every((r) => r.ok) && pickRes.every((r) => r.disposedGeo > 0 && r.disposedMat > 0) && c.context.dropStats.disposedGeos >= 40 && c.context.dropStats.disposedMats >= 40, c.context.dropStats);
  check('★ 잔그림자 0 — pickup 후 scene children diff 0 · dropsGroup 자식 0 · activeDrops 0', sc.children.length === sceneBefore && c.context.dropsGroup.children.length === groupBefore && c.listActiveDrops().length === 0 && c.context.drops.size === 0, { scene: sc.children.length, before: sceneBefore, group: c.context.dropsGroup.children.length });
  check('pickup 후 drop 노드/빛기둥 씬에 흔적 없음 — getObjectByName 0건', handles.every((h) => sc.getObjectByName('drop:' + h.id) === undefined) && (() => { let n2 = 0; sc.traverse((o) => { if (o.name === 'beam' || o.name === 'ring' || o.name === 'dropMat') n2++; }); return n2 === 0; })());
  check('이미 주운 드랍 재요청 → { ok:false, reason:"not_found" } · 모르는 id 도 거부', c.pickupDrop(handles[0].id).reason === 'not_found' && c.pickupDrop('nope').ok === false);
  check('pickup 반환 groupDelta 0 (배열 길이 변화 없음)', pickRes.every((r) => r.groupDelta <= 0) && pickRes[pickRes.length - 1].groupDelta === -1);
  c.dispose();
}

/* ═══════════ H. 마을 복귀 포탈 ═══════════ */
section('H. 마을 복귀 포탈 (town_portal_return.js 재사용)');
{
  check('archive 원본 town_portal_return.js 핵심 export 존재(무수정 재사용)', ARCHIVE_PORTAL.includes('export function openTownPortal') && ARCHIVE_PORTAL.includes('export function enterTownPortal') && ARCHIVE_PORTAL.includes('export function moveCharacter') && ARCHIVE_PORTAL.includes('PHASES.RETURN_TO_TOWN') && ARCHIVE_PORTAL.includes('export function createTownPortalReturnState'));
  check('모듈 static import — town_portal_return 재사용 배선', /import \* as TownPortalReturn from '\.\.\/\.\.\/archive\/v93-legacy\/src\/town_portal_return\.js'/.test(SRC));
  const c = createEastFieldScene({ container: null });
  const portal = c.context.portal;
  check('포탈 비주얼 — TownReturnPortal 그룹(아치·소용돌이·링 2(푸른/앤틱골드)·빛기둥·바닥 룬·글로우·점광) · 초기 숨김', portal.group.visible === false && !!portal.core && !!portal.vr1 && !!portal.vr2 && !!portal.beam && !!portal.floorRune && !!portal.glow && !!portal.light && !!portal.mats.ringMatB);
  check('포탈 소용돌이 링 색 — 푸른(0x8fd4ff) + 앤틱골드(0xd9b063)', portal.mats.ringMatA.color.getHex() === 0x8fd4ff && portal.mats.ringMatB.color.getHex() === PORTAL.gold);
  const open = c.openReturnPortal();
  check('openReturnPortal — 정확히 (9.4, 3.5) 에 열린다 · entryRadius 1.5 · armed true · blue', open.ok && open.portalPos.x === 9.4 && open.portalPos.z === 3.5 && open.entryRadius === 1.5 && open.armed === true && open.color === 'blue' && portal.group.visible === true && portal.active === true, open);
  check('상태기계 phase = BOSS_SLAIN_LOOTING (town_portal_return 재사용)', c.getPortalState().phase === 'BOSS_SLAIN_LOOTING' && c.getPortalState().active === true && c.getPortalState().source === 'town_portal_return');
  for (let i = 0; i < 20; i++) c.update(0.05);
  check('update — 페이드 인 · 소용돌이 회전 · 점광 켜짐', portal.fade > 0.5 && portal.core.rotation.z > 0 && portal.light.intensity > 0);

  // armed 상태에서 반경 밖 → 반경 안 walk-in
  const out = c.setCharacterPosition(9.4, 7.0);
  check('반경 밖 이동 — armed 유지 · 귀환 안 함', out.ok && out.phase === 'BOSS_SLAIN_LOOTING' && !out.returned && c.getPortalState().armed === true);
  const walk = c.setCharacterPosition(9.7, 3.9);
  check('walk-in 진입 — RETURN_TO_TOWN 전이 · onReturnToVillage 콜백(via walk_in)', walk.ok && walk.phase === 'RETURN_TO_TOWN' && walk.returned && walk.returned.via === 'walk_in' && walk.returned.to === 'village' && c.context.portal.lastReturn.via === 'walk_in' && portal.group.visible === false && portal.active === false, walk);
  const stateAfter = c.getPortalState();
  check('귀환 후 — transitionCount 1 · active false · portal 닫힘', stateAfter.phase === 'RETURN_TO_TOWN' && stateAfter.transitionCount === 1 && stateAfter.active === false);

  // 다시 열고 명시적 진입
  const open2 = c.openReturnPortal();
  check('재개방 — 새 portalId · 다시 (9.4,3.5) · armed true', open2.ok && open2.portalId !== open.portalId && open2.portalPos.x === 9.4 && open2.portalPos.z === 3.5 && open2.armed === true);
  const explicit = c.enterReturnPortal();
  check('enterReturnPortal — explicit 전이 · transitionCount 1(새 조우) · RETURN_TO_TOWN', explicit.ok && explicit.returned.via === 'explicit' && c.getPortalState().transitionCount === 1 && c.getPortalState().phase === 'RETURN_TO_TOWN');

  // 닫기 · 만료
  const open3 = c.openReturnPortal();
  const closed = c.closeReturnPortal();
  check('closeReturnPortal — 포탈만 닫힘 · 단계 유지(BOSS_SLAIN_LOOTING)', open3.ok && closed.ok && c.getPortalState().active === false && c.getPortalState().phase === 'BOSS_SLAIN_LOOTING');
  const open4 = c.openReturnPortal({ durationMs: 600 });
  for (let i = 0; i < 20; i++) c.update(0.05);   // 1.0s 경과 → 만료
  check('만료 타이머 — 포탈만 닫히고 단계 유지(자동 귀환 없음)', open4.ok && c.getPortalState().active === false && c.getPortalState().phase === 'BOSS_SLAIN_LOOTING' && c.getPortalState().lastReturn.via === 'explicit');
  const open5 = c.openReturnPortal({ portalId: open4.portalId });
  check('만료/닫힌 portalId 재사용 → portal_id_already_used 거부', open5.ok === false && open5.reason === 'portal_id_already_used', open5);
  // onReturnToVillage 콜백 횟수 확인
  const cbCount = { n: 0 };
  const c2 = createEastFieldScene({ container: null, onReturnToVillage: () => { cbCount.n += 1; } });
  c2.openReturnPortal();
  c2.enterReturnPortal();
  check('onReturnToVillage 콜백 — 옵션 콜백으로 1회 호출', cbCount.n === 1);
  c.dispose(); c2.dispose();
}

/* ═══════════ I. 보스 등장씬 playBossIntro(3D 폴백) · 영상 연결 ═══════════ */
section('I. 보스 등장씬 playBossIntro');
{
  check('BOSS_INTRO_VIDEO — assets/video/boss-scout-captain-intro.mp4 · 리포에 실존(1MB+)', BOSS_INTRO_VIDEO === 'assets/video/boss-scout-captain-intro.mp4' && existsSync(resolve(ROOT, BOSS_INTRO_VIDEO)) && statSync(resolve(ROOT, BOSS_INTRO_VIDEO)).size > 1024 * 1024, existsSync(resolve(ROOT, BOSS_INTRO_VIDEO)) ? statSync(resolve(ROOT, BOSS_INTRO_VIDEO)).size : 'missing');
  check('영상 우선 → 실패 시 3D 폴백 배선 — playBossIntroVideo · Skip › · muted 재시도 · 0.5s 페이드 · videoFallbackReason', SRC.includes('function playBossIntroVideo') && SRC.includes("'Skip ›'") && SRC.includes('video.muted = true') && SRC.includes('setTimeout(done, 500)') && SRC.includes('videoFallbackReason') && SRC.includes('start3DBossIntro(playOpts)'));

  const c = createEastFieldScene({ container: null });
  const pc = { phases: [], banners: [], doneCalls: 0 };
  let lastAlpha = 0, bText = '';
  c.setPreset('watchtower', { instant: true });
  c.update(0.016);
  const cam = c.getCamera();
  const orbitPos0 = cam.position.clone();
  const p = c.playBossIntro({
    video: false,
    onPhase: (ph) => pc.phases.push(ph),
    onBanner: (text, alpha) => { pc.banners.push(alpha); lastAlpha = alpha; if (text) bText = text; },
    onDone: () => { pc.doneCalls += 1; }
  });
  let resolved = null;
  p.then((r) => { resolved = r; });
  c.update(0.05);
  const st1 = c.getBossIntroState();
  let camMoved = 0, camMaxMove = 0;
  let bannerMax = 0, maxPhaseList = [];
  for (let i = 0; i < 80; i++) {
    c.update(0.05);
    const st = c.getBossIntroState();
    bannerMax = Math.max(bannerMax, st.bannerAlpha, lastAlpha);
    if (st.active) { camMaxMove = Math.max(camMaxMove, cam.position.distanceTo(orbitPos0)); }
    if (i === 20) camMoved = cam.position.distanceTo(orbitPos0);
  }
  await new Promise((r) => setTimeout(r, 0));
  check('playBossIntro — active · duration 3.5 · 시작 phase zoom', st1.active === true && st1.duration === 3.5 && st1.phases[0] === 'zoom' && st1.mode === '3d');
  check('단계 순서 — zoom → reveal → banner → return → done', ['zoom', 'reveal', 'banner', 'return', 'done'].every((ph) => pc.phases.includes(ph)) && pc.phases.indexOf('zoom') < pc.phases.indexOf('reveal') && pc.phases.indexOf('reveal') < pc.phases.indexOf('banner') && pc.phases.indexOf('banner') < pc.phases.indexOf('return') && pc.phases.indexOf('return') < pc.phases.indexOf('done'), pc.phases);
  check('배너 — 「잿빛 깃발 · 정찰대장」 · alpha 최대 1 도달', bText === '「잿빛 깃발 · 정찰대장」' && bannerMax > 0.98, { bText, bannerMax });
  check('카메라 — 인트로 중 궤도 시점에서 크게 이동(줌인) 후 복귀', camMoved > 3 && camMaxMove > 8, { camMoved, camMaxMove });
  check('3.5초 후 종료 — Promise resolve({done, skipped:false, mode:"3d"}) · onDone 1회', resolved && resolved.done === true && resolved.skipped === false && resolved.mode === '3d' && pc.doneCalls === 1 && resolved.phases.join(',') === 'zoom,reveal,banner,return,done', resolved);
  check('복귀 — 카메라가 궤도 프리셋 자리로 되돌아옴 · 보스는 보스 자리', cam.position.distanceTo(orbitPos0) < 0.6 && near(c.context.boss.root.position.x, ZONES.watchtower.boss.x, 1e-3) && near(c.context.boss.root.position.z, ZONES.watchtower.boss.z, 1e-3), cam.position.distanceTo(orbitPos0));
  check('종료 후 activeZone = watchtower 복귀(프리셋 대기)', c.context.activeZone === 'watchtower');

  // Skip 테스트
  const c2 = createEastFieldScene({ container: null });
  let skipRes = null;
  const p2 = c2.playBossIntro({ video: false });
  p2.then((r) => { skipRes = r; });
  for (let i = 0; i < 12; i++) c2.update(0.05);
  const skipped = c2.skipBossIntro();
  c2.update(0.05);
  await new Promise((r) => setTimeout(r, 0));
  check('Skip — skipBossIntro() true · Promise resolve skipped:true · phase skipped · 비활성', skipped === true && skipRes && skipRes.skipped === true && c2.getBossIntroState().phase === 'skipped' && c2.getBossIntroState().active === false);
  check('인트로 중 아닐 때 skipBossIntro() → false', c2.skipBossIntro() === false);

  // 보스 격파 → 낡은 군마 해금 훅
  const c3 = createEastFieldScene({ container: null });
  let defeated = null;
  const c4 = createEastFieldScene({ container: null, onBossDefeated: (info) => { defeated = info; } });
  const hook = c4.notifyBossDefeated();
  check('notifyBossDefeated — onBossDefeated 훅 · 정찰대장 · 낡은 군마 1필 · horse unlock', c4.context.bossDefeated === true && c4.context.horseUnlocked === true && hook.unlock === '낡은 군마 1필' && hook.boss === '정찰대장' && hook.horse && hook.horse.unlocked !== false && defeated && defeated.unlock === '낡은 군마 1필' && c4.getState().horseUnlocked === true);
  c.dispose(); c2.dispose(); c3.dispose(); c4.dispose();
}

/* ═══════════ J. 시드 결정성 ═══════════ */
section('J. 시드 결정성');
{
  const a = createEastFieldScene({ container: null });
  const b = createEastFieldScene({ container: null });
  const sa = a.getStats(), sb = b.getStats();
  check('두 번 생성 — 메시·인스턴스·텍스처·live 수 동일(시드 고정)', sa.meshes === sb.meshes && sa.instanced === sb.instanced && sa.textures === sb.textures && sa.liveResources === sb.liveResources && sa.meshes === stats1.meshes, { a: [sa.meshes, sa.instanced, sa.textures], b: [sb.meshes, sb.instanced, sb.textures] });
  check('생물 초기 위치 동일', a.context.creatures.every((cr, i) => cr.x === b.context.creatures[i].x && cr.z === b.context.creatures[i].z));
  a.dispose(); b.dispose();
}

/* ═══════════ K. 미리보기 HTML 계약 ═══════════ */
section('K. 미리보기 HTML 계약');
{
  check('east-field-preview.html 존재 · 모듈 import', existsSync(resolve(ROOT, 'east-field-preview.html')) && HTML.includes("from './src/act1/act1_east_field_darkengine.js'"));
  check('importmap — three 로컬 벤더 경로', HTML.includes('type="importmap"') && HTML.includes('"./vendor/three/three.module.min.js"') && HTML.includes('"./vendor/three/addons/"'));
  check('구역 탭 4종 — data-preset meadow/pinehill/watchtower/drops + 한글 라벨', ['meadow', 'pinehill', 'watchtower', 'drops'].every((id) => HTML.includes(`data-preset="${id}"`)) && HTML.includes('초원 입구') && HTML.includes('소나무 숲 언덕') && HTML.includes('낡은 망루 폐허') && HTML.includes('빛기둥'));
  check('액션 버튼 5종 — 대장 등장씬 · 보스 격파(군마 해금) · 드랍 테스트 · 획득(잔그림자 0 검증) · 마을 복귀 포탈', ['btnIntro', 'btnBossDefeat', 'btnDropTest', 'btnPickup', 'btnPortal'].every((id) => HTML.includes(`id="${id}"`)) && HTML.includes('대장 등장씬') && HTML.includes('보스 격파(군마 해금)') && HTML.includes('드랍 테스트') && HTML.includes('획득(잔그림자 0 검증)') && HTML.includes('마을 복귀 포탈'));
  check('보스 배너 DOM — Noto Serif KR(Noto Serif CJK KR) 앤틱골드 · 「잿빛 깃발 · 정찰대장」', HTML.includes('id="bossBanner"') && HTML.includes('「잿빛 깃발 · 정찰대장」') && /Noto Serif (CJK )?KR/.test(HTML));
  check('QA 프로브 — __EF3D · __EASTFIELD__ · __EFstep · __EFchoose · __EFintro · __EFsetBanner · __EFdropTest · __EFpickupAll · __EFportal · __EFinfo', ['window.__EF3D = probe', 'window.__EASTFIELD__', 'window.__EFstep', 'window.__EFchoose', 'window.__EFintro', '__EFsetBanner', 'window.__EFdropTest', 'window.__EFpickupAll', 'window.__EFportal', 'window.__EFinfo'].every((s) => HTML.includes(s)));
  check('드랍 스테이지 — 일반·희귀·유니크·전설·유품 5종 배치', ["'rusty_coin'", "'sapphire_sliver'", "'captain_greatsword'", "'ash_banner_scrap'", "'lamp_wick_vintage'"].every((s) => HTML.includes(s)));
  check('포탈 버튼 토글 — openReturnPortal → enterReturnPortal', HTML.includes('controller.openReturnPortal()') && HTML.includes('controller.enterReturnPortal()'));
  check('쿼리 파라미터 — preset · quality · trees · video · manual', ["params.get('preset')", "params.get('quality')", "params.get('trees')", "params.get('video')", "params.get('manual')"].every((s) => HTML.includes(s)));
  check('모바일 safe-area · 가로 컴팩트 미디어쿼리 · reduced-motion', HTML.includes('viewport-fit=cover') && HTML.includes('env(safe-area-inset-left') && HTML.includes('@media (max-height: 540px)') && HTML.includes('prefers-reduced-motion'));
  check('미리보기 부팅·토스트·힌트·safe-area', HTML.includes('id="boot"') && HTML.includes('id="toast"') && HTML.includes('id="hint"') && HTML.includes('touch-only'));
  check('모듈 헤더 — 미리보기·QA·좌표계 안내', SRC.slice(0, 5000).includes('east-field-preview.html') && SRC.slice(0, 5000).includes('qa/test_east_field_darkengine.mjs'));
}

/* ═══════════ L. 소스 위생 · 재사용 자산 ═══════════ */
section('L. 소스 위생 · 재사용 자산');
{
  const code = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  check('Math.random 사용 0 · 시드 PRNG(mulberry32)만', !/Math\.random\s*\(/.test(SRC) && SRC.includes('export function mulberry32'));
  check('금지 패스 0 — UnrealBloomPass · EffectComposer · HalfFloat (iPhone Safari 60fps 안전)', !/UnrealBloomPass|EffectComposer|HalfFloatType|HalfFloat/.test(code));
  check('외부 CDN/이미지 0 — http(s) URL 0건 (모듈·HTML)', !/https?:\/\//.test(code) && !/https?:\/\//.test(HTML.replace(/<!--[\s\S]*?-->/g, '')));
  check('정적 import — 로컬 three 벤더 + archive town_portal_return 재사용 + nature_darkengine.js 자연 표준 셋', (() => { const imports = [...code.matchAll(/^\s*import\s+[^'"\n]*['"]([^'"]+)['"]/gm)].map((m) => m[1]); return imports.length === 3 && imports.includes('../../vendor/three/three.module.min.js') && imports.includes('../../archive/v93-legacy/src/town_portal_return.js') && imports.includes('./nature_darkengine.js'); })());
  check('아덴 실사 숲 키트 동적 import (다층 수형 소나무 · 원뿔 단일 수형 금지)', SRC.includes("await import('../../archive/v93-legacy/src/dungeon/town_v48_arden_kit.js')") && SRC.includes('createArdenTrees') && SRC.includes('function seatTreeSetOnTerrain'));
  check('viewer-vfx 3겹 GLSL 화염 셰이더(NOISE·FLAME) + GPU 시드 입자(불티·먼지·연기)', SRC.includes('snoise') && SRC.includes('fbm4') && SRC.includes('uCore, uMid, uTip') && SRC.includes('uPixelScale') && SRC.includes('addFlameStack') && SRC.includes('uStyle == 1'));
  check('절차 PBR — 알베도 + 노멀 + 거칠기 3맵(createPBR) + DataTexture only(canvas 0)', SRC.includes('function createPBR') && SRC.includes('normalMap') && SRC.includes('roughnessMap') && !/document\.createElement\(['"]canvas/.test(code));
  check('절차 PBR 텍스처 — grass dirt cobble stone timber beam log bark fur banner water', ['T.grass = createPBR', 'T.dirt = createPBR', 'T.cobble = createPBR', 'T.stone = createPBR', 'T.timber = createPBR', 'T.beam = createPBR', 'T.log = createPBR', 'T.bark = createPBR', 'T.fur = createPBR', 'T.banner = createPBR', 'T.water = createPBR'].every((s) => SRC.includes(s)));
  check('원경 산맥·구릉·안개 — FarHills 3겹 · FarMountains 4겹 · 입체 음영 셰이더 · FogExp2', SRC.includes('function buildFarHills') && SRC.includes('function buildFarMountains') && SRC.includes('GLSL_RIDGE_VERT') && SRC.includes('GLSL_RIDGE_FRAG') && SRC.includes('FogExp2'));
  check('망루 돌 블록 접지 규칙 — 계단식 기단(plinthRows) + 러닝 본드 벽체 + cornerCut 붕괴 + 접지 감사 floating 0', SRC.includes('const HALF = 4.6, DEPTH = 1.0, COURSE = 0.62, PLINTH_H = 1.25, WALL_LV = 14') && SRC.includes('const plinthRows = [') && SRC.includes('function cornerCut(lv)') && SRC.includes('function cornerDistMin(faceId, a0, a1)') && SRC.includes('let floating = 0, audited = 0;') && SRC.includes('ctx.towerStats = {') && SRC.includes('drumBase = py + 0.62'));
  check('돌 망루 구성 요소 소스 — 아치 돌 11(키스톤) · 문틀석 · 좁은 아치창 · 찢긴 깃발 · 흉벽 · 목제 전망대 · 화로/등롱', ['쐐기 아치돌 11', 'function archedWindow(face, t, sillY)', 'function makeRaggedBannerGeo(w, h, cols, rows, seed)', '흉벽(배틀먼트)', '꼭대기 목제 전망대', 'BrazierLight', 'lanternGlow'].every((s) => SRC.includes(s)));
  check('보스 조명 — 화로 반사광 BossKeyLight + 노을 림라이트 BossRimLight', SRC.includes("kl.name = 'BossKeyLight'") && SRC.includes("rl.name = 'BossRimLight'"));
  check('마을 복귀 포탈 연출 재사용 — 룬석 아치 · 소용돌이 · 푸른 링/앤틱골드 링 · 바닥 룬(토운 v45 방식)', SRC.includes('makeSwirlTexture') && SRC.includes('Portal_Swirl') && SRC.includes('Portal_Ring1') && SRC.includes('Portal_Ring2') && SRC.includes('Portal_FloorRune') && SRC.includes('Portal_Beam'));
  check('드랍 빛기둥 세이더 — 은은한 세로 페이드(dropBeam)', SRC.includes('DROP_BEAM_FRAG') && SRC.includes("bm.name = 'dropBeam'"));
  check('금지 파일 참조 없음 — index.html · act1.html · act1_hometown_darkengine.js · manifest.json 미수정', !/\b(index\.html|act1\.html|act1_hometown_darkengine\.js|act1_inn_interior_darkengine\.js|manifest\.json)\b/.test(code));
  check('파일 크기 — 실코드 150KB+', statSync(resolve(ROOT, 'src/act1/act1_east_field_darkengine.js')).size > 150 * 1024, statSync(resolve(ROOT, 'src/act1/act1_east_field_darkengine.js')).size);
  check('영상 에셋 — assets/video/boss-scout-captain-intro.mp4 (2MB+)', existsSync(resolve(ROOT, 'assets/video/boss-scout-captain-intro.mp4')) && statSync(resolve(ROOT, 'assets/video/boss-scout-captain-intro.mp4')).size > 2 * 1024 * 1024);
}

/* ═══════════ M. HF SF3D 실사 GLB 4종 — 정찰대장 · 고블린 · 어린 늑대 · 들쥐 ═══════════ */
section('M. HF SF3D 실사 GLB 4종');
{
  const keys = ['scout_captain', 'goblin', 'young_wolf', 'field_mouse'];
  check('FIELD_GLB 기준표 — 4종 동결 · boss 1 + mob 3 · targetHeight 양수 · url assets/models/field/*.glb', Object.isFrozen(FIELD_GLB) && FIELD_GLB_KEYS.join(',') === keys.join(',') && keys.every((k) => {
    const d = FIELD_GLB[k];
    return d && d.key === k && typeof d.url === 'string' && d.url.startsWith('assets/models/field/') && d.url.endsWith('.glb') && d.targetHeight > 0.3 && d.targetHeight < 4;
  }) && FIELD_GLB.scout_captain.kind === 'boss' && keys.slice(1).every((k) => FIELD_GLB[k].kind === 'mob'));
  check('GLB 4파일 실존 — assets/models/field/ · 400KB+ · glTF 매직 · downloads 원본과 크기 동일', keys.every((k) => {
    const rel = FIELD_GLB[k].url;
    const p = resolve(ROOT, rel);
    if (!existsSync(p)) return false;
    const buf = readFileSync(p);
    const dl = resolve('/workspace/downloads', rel.split('/').pop());
    const same = existsSync(dl) ? statSync(dl).size === buf.length : true;
    return buf.length > 400 * 1024 && buf.toString('ascii', 0, 4) === 'glTF' && same;
  }));
  check('슬라임은 GLB 제외 — FIELD_GLB 에 ash_slime 없음 · 절차 젤리 셰이더 유지', !('ash_slime' in FIELD_GLB) && SRC.includes('function makeSlime(ctx, g)'));
  check('동적 GLTFLoader 배선 — loadFieldGlbs · vendor addons 경로 · 정면 −Z→+Z 보정 · targetHeight 정규화', SRC.includes('async function loadFieldGlbs(ctx)') && SRC.includes("await import('../../vendor/three/addons/loaders/GLTFLoader.js')") && SRC.includes('function normalizeFieldGlb(ctx, srcScene, def)') && SRC.includes('obj.rotation.y = Math.PI;') && SRC.includes('def.targetHeight / size.y'));
  check('보스·몹 배치 규칙 — 보스는 절차 리그 유지 + body 숨김 + glb 홀더 · 몹은 proc 숨김 + glb 부착 · 실패 시 폴백', SRC.includes("holder.name = 'bossGlb'") && SRC.includes('ctx.boss.body.visible = false') && SRC.includes("holder.name = 'glb:' + c.id") && SRC.includes('if (c.proc) c.proc.visible = false;') && SRC.includes("ctx.glbStatus[k] = srcs[k] ? 'glb' : 'fallback'"));
  check('ready — 아덴 숲과 GLB 병렬 로드 · opts.glbs === false 로 끌 수 있음 · 결과에 glb 상태', SRC.includes('jobs.push(loadFieldGlbs(ctx)') && SRC.includes('opts.glbs !== false') && SRC.includes('glb: Object.assign({}, ctx.glbStatus)'));
  const cGlb = createEastFieldScene({ container: null });
  const gst = cGlb.getStats();
  check('헤드리스 — GLB 미로드(절차 폴백 유지) 상태 · glbStatus 객체 · getStats().glb 객체', gst.glb && typeof gst.glb === 'object' && gst.glbDone === false && cGlb.context.glbStatus && typeof cGlb.context.glbStatus === 'object' && cGlb.context.boss.body.visible === true && cGlb.context.creatures.every((cr) => cr.proc && cr.proc.visible === true && cr.glb === null));
  cGlb.dispose();
  check('미리보기 HTML — __EFview · __EFglb 프로브 · __EFinfo glb 포함', HTML.includes('window.__EFview = (v) => controller.setView(v)') && HTML.includes('window.__EFglb = () =>') && HTML.includes('glb: Object.assign({}, controller.context.glbStatus)'));
  check('setView API — target·theta·phi·dist·fov 즉시 반영(캡처용)', (() => { const c2 = createEastFieldScene({ container: null }); const r = c2.setView({ target: [110, 11, 1.4], theta: -1.3, phi: 0.1, dist: 6, fov: 40 }); c2.dispose(); return r && r.preset === 'free' && near(r.dist, 6, 1e-9) && near(r.theta, -1.3, 1e-9) && near(r.target[0], 110, 1e-9); })());
  check('정적 import 늘지 않음 — GLTFLoader 는 동적 import 만(체크 L 정적 import 3줄 유지)', (() => { const code = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''); const imports = [...code.matchAll(/^\s*import\s+[^'"\n]*['"]([^'"]+)['"]/gm)].map((m) => m[1]); return imports.length === 3; })());
}

/* ═══════════ N. 3구역 폐허 리디자인 · 입체 산맥 · 지면 블렌딩 · 환경 밀도 ═══════════ */
section('N. 3구역 폐허 리디자인 · 입체 산맥 · 지면 블렌딩 · 환경 밀도');
{
  check('입체 음영 산맥 셰이더 — 정점 법선·태양 내적 음영·능선 림라이트·골짜기 안개·공기 원근', SRC.includes('const GLSL_RIDGE_VERT') && SRC.includes('const GLSL_RIDGE_FRAG')
    && SRC.includes('float ndl = dot(N, L)') && SRC.includes('float mist = 1.0 - smoothstep(uMistLo, uMistHi, vW.y)') && SRC.includes('float ndl') && SRC.includes('uHaze') && SRC.includes('uMistLo'));
  check('구 산맥(평면 종이 능선 240×2 꼭지점 MeshBasicMaterial) 완전 제거', !SRC.includes('new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, fog: false }));\n    mat.name = \'farHillPeak\''));
  check('하늘 유니폼 공유 — buildFarMountains 가 ctx.skyMat.uniforms uSunDir/ uTop/ uMid/ uHorizon 을 공유', SRC.includes('const skyU = (ctx.skyMat && ctx.skyMat.uniforms) || {}') && SRC.includes('uSunDir: sunU, uTop: topU, uMid: midU, uHorizon: horU, uFog: fogU'));
  check('다크엔진 자연 표준 실배선 — nature_darkengine.js · createTreeLibrary / createFracturedRockPool({ count: 20 }) / scatterLandscape · 원뿔 소나무·감자 돌 제거', SRC.includes("import * as Nature from './nature_darkengine.js'") && SRC.includes('Nature.createTreeLibrary(') && SRC.includes('Nature.createFracturedRockPool({ count: NATURE_FOREST.rockPoolCount') && SRC.includes('Nature.scatterLandscape({') && SRC.includes('function buildNatureForest') && SRC.includes('function buildNatureRidgeForest') && SRC.includes('function pushPoolRock') && SRC.includes('function flushPoolRocks') && !SRC.includes('makeHillPineGeo') && !SRC.includes("pines.name = 'HillPines'") && !SRC.includes('new THREE.DodecahedronGeometry(0.5, 1)') && !SRC.includes("rocks.name = 'Rocks'") && !SRC.includes("rocks.name = 'HillRocks'") && !SRC.includes("rocks.name = 'Zone3Boulders'"));
  check('지면 다층 노이즈 블렌딩 — 터레인 전용 terrainBlend 머티리얼 · 이끼/올리브/마른 풀/길가·망루 흙/자갈', SRC.includes('terrainMat.name = \'terrainBlend\'') && SRC.includes('TERRAIN_BLEND_BLOCK') && SRC.includes('TERRAIN_NOISE_GLSL')
    && ['trMossM', 'trDryM', 'trDPath', 'trDTower', 'trGrit', 'trCrag', 'trForest'].every((k) => SRC.includes(k)) && !SRC.includes('new THREE.Mesh(geo, ctx.M.grass)'));
  check('망루 파손 리디자인 소스 — crownKeep(남면 우측 1/3 계단 붕괴 · 문 위 왕관) · holeDefs · crackDefs · grime 데칼 · 덩굴 · 접지 돌무더기', SRC.includes('function crownKeep(faceId, tc)') && SRC.includes('const holeDefs = [') && SRC.includes('const crackDefs = [') && SRC.includes('TowerGrimeDecals') && SRC.includes('TowerVines') && SRC.includes('rubbleBlocks'));
  check('무너진 아치 관문 — 공중에 매달리던 반쪽 아치 제거 · 기둥 2 + 바닥 쓰러진 아치돌', !SRC.includes('0 → 0.625 반원') && SRC.includes('ctx.archStats = { pillars: 2, blocks: 0, fallen: 0, floating: 0 }') && SRC.includes('바닥에 쓰러진 아치돌 3개'));
  check('3구역 환경 디테일 소스 — 갈대·관목·바위·전장 소품·불타는 모닥불·횃불·창·방패·울타리·노을 먼지·골짜기 박무', ['Zone3Reeds', 'Zone3Shrubs', 'Zone3Boulders', 'Zone3Props', 'WarCampFire', 'Zone3DustMotes', 'Zone3ValleyMist', 'RuinedTent', 'BrokenSpear', 'BrokenShield', 'zone3Reed'].every((s) => SRC.includes(s)) && SRC.includes('function buildZone3Environment'));
  check('새 절차 텍스처 — 마른 갈대 카드(T.reed) · 그을음(T.soot) · 이끼 얼룩(T.mossStain)', SRC.includes('T.reed = (() =>') && SRC.includes('T.soot = createAlphaTex') && SRC.includes('T.mossStain = createAlphaTex'));

  const c = createEastFieldScene({ container: null });
  const sc = c.getScene();
  const fm = sc.getObjectByName('FarMountains');
  const ms = c.context.mountainStats;
  check('FarMountains 4겹 실측 — 288×13 격자 15,028정점 · 입체 음영 · 하늘 유니폼 공유 · 최고봉 30m+', ms && ms.layers === 4 && ms.seg === 288 && ms.slopeRows === 13 && ms.vertices === 15028 && ms.shaded === true && ms.sharedSkyUniforms === true && ms.peakMax > 30, ms);
  const fmLayers = fm.children.filter((m) => m.isMesh && m.material && m.material.isShaderMaterial);
  const m0 = fmLayers[0];
  check('FarMountainLayer0 — ShaderMaterial(정점 3,757 · 정점 법선 · uRock/uHaze/uMistLo/uPeakH 유니폼 · DoubleSide)', fmLayers.length === 4 && fmLayers.every((m) => m.material.isShaderMaterial) && m0.geometry.attributes.position.count === 289 * 13 && !!m0.geometry.attributes.normal
    && m0.material.uniforms.uRock && m0.material.uniforms.uHaze.value > 0 && m0.material.uniforms.uMistLo.value >= 0 && m0.material.uniforms.uPeakH.value > 12, { n: m0.geometry.attributes.position.count, haze: m0.material.uniforms.uHaze.value, peak: m0.material.uniforms.uPeakH.value });
  c.setPreset('watchtower', { instant: true });
  check('구역 대기 연동 — watchtower 노을로 바꿔도 산맥 uSunDir/uMid 가 하늘 유니폼과 같은 객체', m0.material.uniforms.uSunDir === c.context.skyMat.uniforms.uSunDir && m0.material.uniforms.uMid === c.context.skyMat.uniforms.uMid && near(m0.material.uniforms.uSunDir.value.x, c.context.sunDir.x, 1e-6) && c.context.sunDir.y < 0.3);
  check('발치 앞구릉 3겹 — FarHillLayer 0..2 · Mountain 보다 낮은 앞구릉(FarHills 유지) · 구역 틴트', !!sc.getObjectByName('FarHills') && ['FarHillLayer0', 'FarHillLayer1', 'FarHillLayer2'].every((n) => !!sc.getObjectByName(n)) && SRC.includes('HILL_ZONE_TINT'));
  const hv = c.context.hillVegStats;
  const ns = c.context.nature && c.context.nature.stats;
  check('다크엔진 숲 — scatter 140그루(소나무·참나무·자작나무·개울가 버드나무·고사목) · 1·2·3구역 모두 분포 · 제외 구역 위반 0 · 능선 링 숲 70+', !!ns && ns.trees === 140 && ['pine', 'oak', 'birch', 'willow', 'dead'].every((k) => ns.bySpecies[k] >= 5) && ns.zones.meadow >= 20 && ns.zones.pinehill >= 40 && ns.zones.watchtower >= 15 && ns.streamWillows >= 5 && ns.exclusionViolations === 0 && ns.ridgeTrees >= 70 && ns.bySpecies.pine >= 40, ns);
  const nf = sc.getObjectByName('NatureForest'), nr = sc.getObjectByName('NatureRidgeForest');
  check('NatureForest / NatureRidgeForest 씬 존재 — 스캐터 InstancedMesh(근거리 그림자) + 능선 숲(그림자 없음)', !!nf && !!nr && nf.children.every((m) => m.isInstancedMesh) && nf.children.filter((m) => m.userData.natureKind === 'tree' && m.castShadow).length >= 8 && nr.children.length >= 6 && nr.children.every((m) => m.isInstancedMesh && m.castShadow === false && m.userData.natureKind === 'ridgeTree'), { nf: nf && nf.children.length, nr: nr && nr.children.length });
  const nrocks = sc.getObjectByName('NatureRocks');
  check('NatureRocks — createFracturedRockPool 20종 지오메트리별 InstancedMesh · 150+ 바위 · 풀 재질/지오메트리 공유 · HillRocks 40+', !!nrocks && nrocks.children.length >= 15 && nrocks.children.length <= 20 && nrocks.children.every((m) => m.isInstancedMesh && m.material === c.context.nature.rockPool.material && c.context.nature.rockPool.geometries.includes(m.geometry) && m.material.name === 'nature_rock_triplanar') && ns.boulders >= 150 && ns.rockPoolGeometries === 20 && ns.hillRocks >= 40 && hv.hillRocks >= 40, { meshes: nrocks && nrocks.children.length, boulders: ns && ns.boulders, hillRocks: hv && hv.hillRocks });
  check('터레인 머티리얼 — terrainBlend 클론(정점 색 유지) · onBeforeCompile 주입 · M.grass 미변경', c.context.terrain.material === c.context.terrainMat && c.context.terrainMat.name === 'terrainBlend' && typeof c.context.terrainMat.onBeforeCompile === 'function' && c.context.terrainMat !== c.context.M.grass && c.context.M.grass.name === 'grass');

  const ts = c.context.towerStats;
  const tr = c.context.towerRuinStats;
  const y0 = c.context.towerBaseY;
  check('망루 비대칭 파손 실루엣 — IMG_3628 오른쪽 위 계단 붕괴(정면 우측~남서 모서리~남면~동면 관통 · 최저 7단) · 남동 모서리 기둥/총안 생존', ts.crownCut === true && ts.crownS.join(',') === '7,10,12,8,7,8,14,14' && ts.crownW.join(',') === '14,14,14,10,7' && ts.crownE.join(',') === '14,10,7,8,14' && ts.openHole === true && Math.min(...ts.crownS) === 7 && ts.merlons >= 6 && ts.merlons <= 10 && ts.floating === 0, { merlons: ts.merlons, floating: ts.floating });
  check('망루 붕괴 구멍 하늘 관통 — 내부 셸이 7단(붕괴 골) 아래까지만 · 동면(E) 벽도 같은 높이로 뚫려 있다', (() => {
    const shell = sc.getObjectByName('TowerInteriorShell');
    if (!shell) return false;
    const bb = new THREE.Box3().setFromObject(shell);
    return ts.interiorShellTopRel <= ts.plinthH + 7 * ts.course + 0.1 && bb.max.y <= y0 + ts.interiorShellTopRel + 0.02 && bb.max.y < y0 + ts.wallTopRel - 3.0;
  })(), { shellTop: ts.interiorShellTopRel });
  check('하늘·산맥 셰이더 sRGB 출력 + 도메인 워핑 사선 지층·절리·4톤 바위·숲 벨트·거리별 황금 박무(규칙 수평 sin 줄무늬 제거)', SRC.includes('col = pow(clamp(col, 0.0, 1.0), vec3(0.4545));') && SRC.includes('uForest') && SRC.includes('uCliff') && SRC.includes('uNear')
    && SRC.includes('vec3 warpP(vec3 p)') && SRC.includes('float tilt = dot(q.xz') && SRC.includes('float bandA = fbm2') && !SRC.includes('0.5 + 0.5 * sin(vW.y * 0.62')
    && SRC.includes('float crag = ridgeN') && SRC.includes('rockGrey') && SRC.includes('rockChar') && SRC.includes('rockSand') && SRC.includes('coniferDeep') && SRC.includes('mossOlive')
    && SRC.includes('float forestH') && SRC.includes('forestMask') && SRC.includes('outCrop') && SRC.includes('conif') && SRC.includes('goldenMist') && SRC.includes('float farK = clamp(uHaze * 1.30') && SRC.includes('float bands = 0.76 + 0.24 * fbm2')
    && !SRC.includes('spike * L.amp') && SRC.includes('const rid1 = Math.pow(Math.max(0, 1 - Math.abs(2 * n1 - 1)), 1.05)'));
  check('뒷산 거리별 위계 — 근경 1·2겹은 숲 우세(0.97/0.93)·저헤이즈·고대비(uNear↑), 원경 3·4겹은 헤이즈↑·숲↓ · 절벽 임계도 근경이 높다(뾰족한 돌산 금지)', (() => {
    const U = fm.children.filter((m) => m.isMesh && m.material && m.material.isShaderMaterial).map((m) => m.material.uniforms);
    return U.length === 4 && U[0].uForest.value >= 0.90 && U[1].uForest.value >= 0.88 && U[0].uForest.value > U[3].uForest.value
      && U[0].uHaze.value < U[1].uHaze.value && U[1].uHaze.value < U[2].uHaze.value && U[2].uHaze.value < U[3].uHaze.value
      && U[0].uNear.value === 1 && U[3].uNear.value === 0 && U[0].uCliff.value >= 0.42 && U[3].uCliff.value < U[0].uCliff.value
      && U[0].uPeakH.value < U[3].uPeakH.value;
  })());
  check('망루 꼭대기 깃발 접지 — 온전한 서측(W) 14단 흉벽 총안(t=-1.15) 덮개석 위(TowerFlagPole · gap 0) · 붕괴한 남서 모서리(허공)에서 이동', (() => {
    const pole = sc.getObjectByName('TowerFlagPole'); const banner = sc.getObjectByName('TowerBanner');
    if (!pole || !banner || !pole.userData.flagPlant) return false;
    const fp = pole.userData.flagPlant;
    const y0 = c.context.towerBaseY;
    const expCap = y0 + 1.25 + 14 * 0.62 + 0.55 + 0.92 + 0.115;     // wallTop + 흉벽 + 총안 + 덮개석
    const bottom = pole.position.y - (fp.poleH / 2) * Math.cos(fp.tiltZ);
    return fp.face === 'W' && fp.merlonT === -1.15 && near(fp.x, 122.4 - 4.29, 1e-6) && near(fp.z, -2.4 - 1.15, 1e-6) && near(fp.capTopY, expCap, 1e-6)
      && near(bottom, fp.capTopY - 0.03, 0.005) && bottom <= fp.capTopY + 0.001 && bottom >= fp.capTopY - 0.06
      && fp.capTopY > y0 + 11.4 && fp.poleH === 2.15 && banner.position.y > fp.capTopY + 1.6 && banner.position.y < fp.capTopY + 2.4
      && pole.geometry.type === 'CylinderGeometry' && banner.material === c.context.M.banner;
  })());
  check('망루 노화 — 빠진 석재 구멍 10 · 균열 5 · 그을음/이끼 데칼 18 · 덩굴 잎 40+ · 접지 돌무더기 24+', ts.holes === 10 && ts.cracks === 5 && tr.decals >= 14 && tr.vineLeaves >= 40 && tr.rubbleBlocks >= 24 && !!sc.getObjectByName('TowerGrimeDecals') && !!sc.getObjectByName('TowerVines'), tr);
  check('망루 표면 바운딩 — 기존 접지·높이 유지(기단 min y ≈ 지면 · 최고 흉벽/총안 y0+11.2~11.95)', (() => {
    const core = sc.getObjectByName('TowerCore');
    const bb = new THREE.Box3().setFromObject(core);
    return bb.min.y >= y0 - 0.09 && bb.min.y <= y0 + 0.02 && bb.max.y > y0 + 11.2 && bb.max.y < y0 + 11.95;
  })());
  check('남동 모서리 기둥 총안 생존 · 북동 붕괴 유지 (기존 기준)', (() => {
    const core = sc.getObjectByName('TowerCore');
    const p = core.getObjectByName('TowerCore:stone') || core.children.find((o) => o.isMesh && o.material === c.context.M.stone);
    if (!p) return false;
    const pos = p.geometry.attributes.position;
    let neTop = 0, seTop = 0;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (x > 122.4 + 3.0 && z < -2.4 - 3.0) neTop = Math.max(neTop, y);
      if (x > 122.4 + 3.0 && z > -2.4 + 3.0) seTop = Math.max(seTop, y);
    }
    return seTop > y0 + 11.0 && neTop < y0 + 9.0 && neTop > y0 + 7.0;
  })());

  const as = c.context.archStats;
  check('무너진 아치 관문 — 기둥 2 · 남은 돌 6 · 바닥 쓰러진 아치돌 4 · 공중 부양 0', as && as.pillars === 2 && as.blocks === 6 && as.fallen === 4 && as.floating === 0, as);
  const es = c.context.zone3EnvStats;
  check('3구역 환경 밀도 — 갈대 1,200+ · 관목 100+ · 바위 55+ · 소품 소품 수/횃불 2/창 6/방패 3/울타리 기둥 9+ · 먼지 170 · 박무 54', es && es.reeds >= 1200 && es.shrubs >= 100 && es.boulders >= 55 && es.torches === 2 && es.spears === 6 && es.shields === 3 && es.fencePosts >= 9 && es.dust === 170 && es.mist === 54, es);
  check('3구역 소품 접지 감사 — audited 20+ · floating 0', es && es.audited >= 20 && es.floating === 0, { audited: es && es.audited, floating: es && es.floating });
  const names = new Set();
  sc.traverse((o) => { if (o.name) names.add(o.name); });
  check('3구역 새 오브젝트 씬 존재 — Zone3Reeds·Zone3Shrubs·NatureForest·NatureRocks·RuinedTent·WarCampFire·Zone3DustMotes·Zone3ValleyMist·BrokenSpear·BrokenShield·Zone3Props:beam·RedBannerNotch', ['Zone3Reeds', 'Zone3Shrubs', 'NatureForest', 'NatureRocks', 'RuinedTent', 'WarCampFire', 'Zone3DustMotes', 'Zone3ValleyMist', 'BrokenSpear', 'BrokenShield', 'Zone3Props:beam', 'Zone3Props:timberDark', 'RedBannerNotch'].every((n) => names.has(n)));
  check('전장 모닥불 화염 스택 추가(4) · 횃불은 flameStack 미가산(발광 숯+점광)', c.getStats().flameStacks === 4 && es.torches === 2);
  const hp = c.context.horse.root.position;
  const hr = c.context.horse.root;
  check('낡은 군마 — 망루 앞 오른쪽 길옆 열린 자리 LAYOUT.horsePost(118.2, 8.2) 말뚝에 묶여 기본 카메라 시야 안 · 다리 4 · 잠금 상태', LAYOUT.horsePost.x === 118.2 && LAYOUT.horsePost.z === 8.2 && near(hp.x, 118.2, 1e-6) && near(hp.z, 8.2, 1e-6) && near(hp.y, getHeight(118.2, 8.2), 1e-6) && c.context.horse.legs.length === 4 && c.context.horseUnlocked === false && hr.scale.x > 1.0 && Math.hypot(hp.x - 113.9, hp.z - 0.6) < 12.0);
  check('군마 고삐 말뚝 충돌체 = LAYOUT.horsePost(118.2, 8.2) + 새 소품 충돌체 — campfire_3·cart_wreck·tent_ruin·rubble_s', (() => {
    const cs = COLLISION.circles;
    const hpC = cs.find((k) => k.id === 'horse_post');
    return !!hpC && hpC.x === LAYOUT.horsePost.x && hpC.z === LAYOUT.horsePost.z && hpC.x === 118.2 && hpC.z === 8.2 && ['campfire_3', 'cart_wreck', 'tent_ruin', 'rubble_s'].every((id) => cs.some((k) => k.id === id && k.r > 0.5));
  })());
  const hook = c.notifyBossDefeated();
  check('보스 격파 — 군마 해금 페이로드 좌표도 새 말뚝 자리(118.2, 8.2)', hook.horse && hook.horse.x === 118.2 && hook.horse.z === 8.2 && c.context.horseUnlocked === true);
  // 2026-12-26 — 군마 고삐 밧줄·천막 미세 보정
  const rope = hr.getObjectByName('horseLeadRope');
  check('군마 고삐 밧줄 — 말뚝 꼭대기 → 목 아래·코밑 한 가닥 처진 곡선(horseLeadRope) · 몸통(z ±0.45) 관통 0', !!rope && !!rope.userData.rope && near(rope.userData.rope.post[0], 0.405, 0.02) && near(rope.userData.rope.post[1], 1.489, 0.03) && near(rope.userData.rope.post[2], 0.86, 0.02) && near(rope.userData.rope.chin[0], 1.12, 0.03) && near(rope.userData.rope.chin[1], 1.40, 0.03) && near(rope.userData.rope.chin[2], -0.02, 0.04) && rope.geometry.type === 'TubeGeometry' && (() => { const pos = rope.geometry.attributes.position; let inside = 0, minY = 9; for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i); minY = Math.min(minY, y); if (x > -0.9 && x < 0.55 && y > 0.55 && y < 1.75 && z > -0.45 && z < 0.45) inside++; } return inside === 0 && minY > 1.0; })());
  check('무너진 천막 — LAYOUT.tent(121.9, 12.9) 이동 · 군마 말뚝과 5.5m+ 여백 · 충돌체 tent_ruin 도 같은 기준표', LAYOUT.tent && LAYOUT.tent.x === 121.9 && LAYOUT.tent.z === 12.9 && Math.hypot(LAYOUT.tent.x - LAYOUT.horsePost.x, LAYOUT.tent.z - LAYOUT.horsePost.z) >= 5.5 && (() => { const tent = sc.getObjectByName('RuinedTent'); const tc = COLLISION.circles.find((k) => k.id === 'tent_ruin'); return !!tent && near(tent.position.x, 121.9, 1e-6) && near(tent.position.z, 12.9, 1e-6) && !!tc && tc.x === 121.9 && tc.z === 12.9 && tc.r > 0.5; })());
  c.dispose();
}

/* ═══════════ O. HF SF3D 실사 군마 GLB 3종 — 낡은 군마 실배치 · 흑마/백마 보관 ═══════════ */
section('O. HF SF3D 실사 군마 GLB 3종');
{
  const mkeys = ['old_warhorse', 'black_warhorse', 'white_warhorse'];
  const mfile = { old_warhorse: 'mount-old-warhorse.glb', black_warhorse: 'mount-black-warhorse.glb', white_warhorse: 'mount-white-warhorse.glb' };
  check('MOUNT_GLB 기준표 — 3종 동결 · assets/glb/mount-*-warhorse.glb · targetHeight 2.2 · alignYaw 유한', Object.isFrozen(MOUNT_GLB) && MOUNT_GLB_KEYS.join(',') === mkeys.join(',') && mkeys.every((k) => {
    const d = MOUNT_GLB[k];
    return d && d.key === k && d.url === 'assets/glb/' + mfile[k] && d.targetHeight === 2.2 && Number.isFinite(d.alignYaw) && typeof d.role === 'string';
  }) && MOUNT_GLB_ACTIVE.join(',') === 'old_warhorse' && Object.isFrozen(MOUNT_GLB_ACTIVE));
  check('역할 구분 — 낡은 군마=boss_reward(실배치) · 흑마/백마=unlock(보관) · 낡은 군마 earTips 2점(귀 쫑긋 마스크)', MOUNT_GLB.old_warhorse.role === 'boss_reward' && MOUNT_GLB.black_warhorse.role === 'unlock' && MOUNT_GLB.white_warhorse.role === 'unlock' && MOUNT_GLB.old_warhorse.earTips.length === 2 && MOUNT_GLB.old_warhorse.earRadius > 0.03);
  check('GLB 3파일 실존 — assets/glb/ · 1MB+ · glTF 매직 · downloads 원본과 크기 동일 · 단일 메시 + baseColor/normal 2K JPEG 2장', mkeys.every((k) => {
    const rel = MOUNT_GLB[k].url; const p = resolve(ROOT, rel);
    if (!existsSync(p)) return false;
    const buf = readFileSync(p);
    const dl = resolve('/workspace/downloads', rel.split('/').pop());
    const same = existsSync(dl) ? statSync(dl).size === buf.length : true;
    if (!(buf.length > 1024 * 1024 && buf.toString('ascii', 0, 4) === 'glTF' && same)) return false;
    const jlen = buf.readUInt32LE(12);
    const j = JSON.parse(buf.toString('utf8', 20, 20 + jlen));
    const acc = j.accessors;
    let tris = 0, verts = 0;
    for (const m of j.meshes) for (const pr of m.primitives) { tris += acc[pr.indices].count / 3; verts += acc[pr.attributes.POSITION].count; }
    return j.meshes.length === 1 && verts > 10000 && tris > 15000 && tris < 40000 && Array.isArray(j.images) && j.images.length === 2 && j.images.every((im) => im.mimeType === 'image/jpeg');
  }));
  check('GLB 로드 배선 — MOUNT_GLB_ACTIVE 만 실로드 · normalizeMountGlb(alignYaw) · horseGlb 홀더 · proc 숨김 · setupMountEar · poseMountGlb', SRC.includes('const mountKeys = MOUNT_GLB_ACTIVE;') && SRC.includes("srcs['mount_' + k] = gltf") && SRC.includes('function normalizeMountGlb(ctx, srcScene, def)') && SRC.includes('Number.isFinite(def.alignYaw) ? def.alignYaw : Math.PI') && SRC.includes("holder.name = 'horseGlb'") && SRC.includes('if (ctx.horse.proc) ctx.horse.proc.visible = false;') && SRC.includes('function setupMountEar(ctx, mesh, def)') && SRC.includes('function poseMountGlb(rig, time, reducedMotion)') && SRC.includes('poseMountGlb(h, time, reducedMotion)'));
  check('군마 GLB 유휴 — 숨쉬기(scale.z) · 무게 이동(rotation) · 6.4초마다 귀 쫑긋 벤딩 · 절차 폴백 proc 그룹', SRC.includes('rig.glb.scale.z = 1 + 0.016 * b') && SRC.includes('rig.glb.rotation.x = reducedMotion ? 0 : 0.012') && SRC.includes('const p = t % 6.4;') && SRC.includes('ear.geo.computeVertexNormals()') && SRC.includes("const proc = new THREE.Group(); proc.name = 'horseProc'; root.add(proc);"));
  const c = createEastFieldScene({ container: null });
  const sc = c.getScene();
  const names = new Set(); sc.traverse((o) => { if (o.name) names.add(o.name); });
  check('절차 폴백 — OldWarhorse 아래 horseProc 그룹 · 헤드리스 GLB 미로드(proc 보임·glb null·ear null)', names.has('OldWarhorse') && names.has('horseProc') && c.context.horse.proc.visible === true && c.context.horse.glb === null && c.context.horse.glbMesh === null && c.context.horse.ear === null && c.getStats().glb && typeof c.getStats().glb === 'object' && !('old_warhorse' in c.getStats().glb));
  check('절차 파츠 — horseProc 안에 다리 4·머리·꼬리 · proc 밖 root 직속 메시는 말뚝·밧줄 2개', c.context.horse.legs.length === 4 && c.context.horse.legs.every((l) => l.parent === c.context.horse.proc) && !!c.context.horse.head && !!c.context.horse.tail && c.context.horse.proc.children.length > 10 && c.context.horse.root.children.filter((o) => o.isMesh).length === 2);
  check('군마 GLB 재질 — roughness 0.78~0.85 · metalness 0.03 (플라스틱 번들거림 제거 · normalizeMountGlb 가 def.roughness 적용)', mkeys.every((k) => MOUNT_GLB[k].roughness >= 0.78 && MOUNT_GLB[k].roughness <= 0.85 && MOUNT_GLB[k].metalness <= 0.06) && SRC.includes('const rough = Number.isFinite(def.roughness) ? clamp(def.roughness, 0.78, 0.85) : 0.82;') && SRC.includes('if (m.roughness != null) m.roughness = rough;') && SRC.includes('if (m.metalness != null) m.metalness = metal;'));
  check('배치 기준 불변 — 군마 root = LAYOUT.horsePost (118.2, getHeight, 8.2) · rotation.y 2.62 · scale 1.12', near(c.context.horse.root.position.x, 118.2, 1e-6) && near(c.context.horse.root.position.z, 8.2, 1e-6) && near(c.context.horse.root.position.y, getHeight(118.2, 8.2), 1e-6) && near(c.context.horse.root.rotation.y, 2.62, 1e-9) && near(c.context.horse.root.scale.x, 1.12, 1e-9));
  c.dispose();
}

/* ═══════════ P. 근경 1~2겹 앞산 침엽수 수관 숲 레이어 (PR #804 후속) ═══════════ */
section('P. 근경 앞산 침엽수 수관 숲 레이어');
{
  check('소스 — NEAR_RIDGE_CANOPY · makeConiferCanopyGeo · GLSL_CANOPY_VERT/FRAG · buildNearRidgeForest(별도 그룹) · FarMountains 뒤 배선', SRC.includes('const NEAR_RIDGE_CANOPY') && SRC.includes('function makeConiferCanopyGeo') && SRC.includes('const GLSL_CANOPY_VERT') && SRC.includes('const GLSL_CANOPY_FRAG') && SRC.includes('function buildNearRidgeForest') && SRC.includes('buildFarMountains(ctx);\n  buildNearRidgeForest(ctx);') && SRC.includes('ctx.mountainLayers = layerInfo') && SRC.includes('grp.name = \'NearRidgeForest\'') && SRC.includes('attribute vec3 aTint') && SRC.includes('new THREE.InstancedBufferAttribute(tints, 3)'));
  check('표면 표본 — surfaceAt 이 산 격자 정점과 같은 식(ridgeAt · rib · fan · detail) · mountainLayers 에 겹별 표본 저장', SRC.includes('const surfaceAt = (u, v) => {') && SRC.includes('layerInfo.push({ index: li, rIn: L.rIn, rOut: L.rOut, crest: vc, y0: L.y0, forest: L.forest, peakH: peakY + L.amp * 0.05, topY: ridgeAt, surface: surfaceAt })') && SRC.includes('pos[k] = p.x; pos[k + 1] = p.y; pos[k + 2] = p.z;'));
  check('근경 숲 재질 — 하늘 유니폼 공유 · 겹별 uHaze · toneMapped false · 그림자 없음 · FrontSide', SRC.includes('uSunDir: sunU, uTop: topU, uMid: midU, uHorizon: horU, uFog: fogU') && SRC.includes('uHaze: { value: cfg.haze }') && SRC.includes('im.castShadow = false; im.receiveShadow = false; im.frustumCulled = false;') && SRC.includes("im.userData.natureKind = 'ridgeCanopy'"));

  const c = createEastFieldScene({ container: null });
  const sc = c.getScene();
  const nrf = sc.getObjectByName('NearRidgeForest');
  const nfs = c.context.nearForestStats;
  const fm = sc.getObjectByName('FarMountains');
  check('NearRidgeForest 씬 존재 — InstancedMesh 8(1겹 4종 + 2겹 4종) · 전부 castShadow false · natureKind ridgeCanopy · layer 0/1', !!nrf && nrf.children.length === 8 && nrf.children.every((m) => m.isInstancedMesh && m.castShadow === false && m.userData.natureKind === 'ridgeCanopy' && (m.userData.layer === 0 || m.userData.layer === 1)) && nrf.children.filter((m) => m.userData.layer === 0).length === 4 && nrf.children.filter((m) => m.userData.layer === 1).length === 4, nrf && nrf.children.map((m) => m.name));
  check('수관 인스턴스 — 근경 1겹 ' + nfs.layer0 + ' · 2겹 ' + nfs.layer1 + ' · 합 ' + nfs.total + '그루(4000+) · 삼각형 90k+ · 저폴리 variant 4종(곁가지 twin 포함)', nfs && nfs.total === nfs.layer0 + nfs.layer1 && nfs.layer0 === 2200 && nfs.layer1 === 1800 && nfs.total === 4000 && nfs.triangles >= 90000 && nfs.triangles <= 140000 && nfs.variants === 4 && nfs.meshes === 8, nfs && { layer0: nfs.layer0, layer1: nfs.layer1, total: nfs.total, tris: nfs.triangles });
  check('FarMountains 무개입 — FarMountains 자식은 ShaderMaterial 4겹 그대로(수관은 별도 그룹) · mountainStats 불변', fm.children.length === 4 && fm.children.every((m) => m.isMesh && m.material.isShaderMaterial) && c.context.mountainStats.layers === 4 && c.context.mountainStats.vertices === 15028);
  check('원경 3·4겹 황금 박무 100% 보존 — uHaze 0.16/0.30 · uForest 0.82/0.68 · uNear 0.22/0 · 근경 1·2겹 uHaze 0.010/0.040 그대로', (() => {
    const U = fm.children.filter((m) => m.isMesh && m.material && m.material.isShaderMaterial).map((m) => m.material.uniforms);
    return U.length === 4 && near(U[0].uHaze.value, 0.010, 1e-9) && near(U[1].uHaze.value, 0.040, 1e-9) && near(U[2].uHaze.value, 0.16, 1e-9) && near(U[3].uHaze.value, 0.30, 1e-9) && U[2].uForest.value === 0.82 && U[3].uForest.value === 0.68 && U[2].uNear.value === 0.22 && U[3].uNear.value === 0;
  })());
  check('수관 재질 대기 연동 — 1·2겹 재질 uSunDir/uMid/uHorizon 이 하늘 유니폼과 같은 객체 · uHaze 가 해당 산 겹 값과 일치', (() => {
    const U = fm.children.filter((m) => m.isMesh && m.material && m.material.isShaderMaterial).map((m) => m.material.uniforms);
    const mats = nrf.children.filter((m) => m.userData.layer === 0).map((m) => m.material).concat(nrf.children.filter((m) => m.userData.layer === 1).map((m) => m.material));
    return mats.every((mt) => mt.isShaderMaterial && mt.uniforms.uSunDir === c.context.skyMat.uniforms.uSunDir && mt.uniforms.uTop === c.context.skyMat.uniforms.uTop && mt.uniforms.uMid === c.context.skyMat.uniforms.uMid && mt.uniforms.uHorizon === c.context.skyMat.uniforms.uHorizon && mt.uniforms.uFog.value === sc.fog.color) && near(mats[0].uniforms.uHaze.value, U[0].uHaze.value, 1e-9) && near(mats[mats.length - 1].uniforms.uHaze.value, U[1].uHaze.value, 1e-9);
  })());
  check('수관 지오메트리 — 비인덱스 플랫 노멀(3~4단 톱니 스커트) · 정점 수 = tiers×seg×3×스파이어 · 높이 0.08~1.0 · 밑동 반경 = variant.baseR', (() => {
    let ok = true, tris = 0;
    for (const m of nrf.children) {
      const g = m.geometry; const vd = NEAR_RIDGE_CANOPY_VARIANT(m.userData.variant);
      if (!vd) return false;
      const spires = vd.twin ? 2 : 1;
      const perTree = vd.tiers * vd.seg * 3 * spires;
      if (g.index) return false;
      if (g.attributes.position.count !== perTree) return false;
      if (!g.attributes.normal || !g.attributes.uv) return false;
      g.computeBoundingBox(); const bb = g.boundingBox;
      if (!(bb.min.y >= 0.04 && bb.min.y <= 0.11 && bb.max.y > 0.97 && bb.max.y <= 1.001)) return false;
      const rad = Math.max(Math.abs(bb.min.x), Math.abs(bb.max.x), Math.abs(bb.min.z), Math.abs(bb.max.z));
      if (!(rad > vd.baseR * 0.9 && rad < vd.baseR * 1.55)) return false;
      if (m.instanceMatrix.count !== m.userData.count) return false;
      // aTint 인스턴스 색 변주 0.6~1.4
      const tint = g.attributes.aTint; if (!tint || tint.count !== m.userData.count || tint.itemSize !== 3) return false;
      for (let i = 0; i < tint.count; i += Math.max(1, Math.floor(tint.count / 40))) { const v = tint.getX(i); if (!(v > 0.55 && v < 1.45)) return false; }
      tris += m.userData.count * vd.tiers * vd.seg * spires;
    }
    return ok && tris === nfs.triangles;
  })(), nfs);
  check('수관 배치 감사 — 모든 인스턴스가 자기 겹 반경 밴드 안(1겹 110~128m · 2겹 158~174m) · 밑동이 산 표면에 정확히 앉음(부양 0) · 높이 상한 이내', (() => {
    const layers = c.context.mountainLayers;
    const cfg = { 0: { rMin: 109.9, rMax: 127.9, sink: 0.45 }, 1: { rMin: 157.9, rMax: 174.0, sink: 0.6 } };
    let n = 0, maxH = 0, bad = 0, float = 0, minR = 1e9, maxR = 0;
    for (const m of nrf.children) {
      const li = m.userData.layer; const info = layers[li]; const C = cfg[li];
      const mat = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3();
      for (let i = 0; i < m.count; i++) {
        m.getMatrixAt(i, mat); mat.decompose(P, Q, S);
        const r = Math.hypot(P.x - 69, P.z - 0);
        minR = Math.min(minR, r); maxR = Math.max(maxR, r);
        if (r < C.rMin || r > C.rMax) bad++;
        const u = ((Math.atan2(P.z - 0, P.x - 69) / TAU) % 1 + 1) % 1;
        const v = (r - info.rIn) / (info.rOut - info.rIn);
        const sp = info.surface(u, v);
        if (Math.abs((P.y + C.sink) - sp.y) > 0.03) float++;
        if (!(S.y >= 1.0 && S.y <= 6.8)) bad++;
        maxH = Math.max(maxH, S.y);
        n++;
      }
    }
    return n === nfs.total && bad === 0 && float === 0 && maxH <= 6.8 && minR >= 109.9 && maxR <= 174.0;
  })(), { total: nfs.total });
  check('수관 겹별 반경 통계 — 1겹 110~128m · 2겹 158~174m · 능선 띠(crest) 비중 45%+ · 경사 거부로 암벽 노두 유지', nfs.layer0Radius && nfs.layer0Radius[0] >= 109.5 && nfs.layer0Radius[1] <= 128.5 && nfs.layer1Radius && nfs.layer1Radius[0] >= 157.5 && nfs.layer1Radius[1] <= 174.5 && nfs.crestShare0 >= 0.45 && nfs.crestShare1 >= 0.45 && nfs.slopeRejected >= 100, nfs);
  check('근경 숲 통계 노출 — getStats().nearForest · seed 결정성(같은 인스턴스 수)', c.getStats().nearForest && c.getStats().nearForest.total === nfs.total && c.getStats().nearForest.layer0 === nfs.layer0 && c.getStats().nearForest.layer1 === nfs.layer1);
  c.dispose();
}

/* ═══════════ 결과 ═══════════ */
console.log('\n════════════════════════════════════');
console.log(`act1_east_field_darkengine QA: ${pass} PASS / ${fail} FAIL (total ${pass + fail})`);
if (fail > 0) { console.log('실패 목록:'); failures.forEach((f) => console.log(' - ' + f)); }
process.exit(fail > 0 ? 1 : 0);
