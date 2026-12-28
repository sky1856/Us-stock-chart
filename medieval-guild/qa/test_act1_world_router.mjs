// test_act1_world_router.mjs — 《꺼져가는 등불의 순례》 1막 「단일 월드 라우터」 계약·동작 QA
// 실행(medieval-guild 폴더에서):
//   node --experimental-default-type=module qa/test_act1_world_router.mjs
//
// 검증 경계(헤드리스 — DOM·Three 렌더러 없이 순수 모듈 + 실제 기준표 모듈 교차 대조):
//  A. export 계약 — ACT1_ZONES · ACT1_ZONE_IDS · BGM_TRACKS · transitionTo 팩토리 · 직렬화 · 지도 계약
//  B. 장소 노드 그래프 — 필수 7노드(+촌장집) · 양방향 링크 · 고립 0 · 마을에서 전 노드 도달 · returnPortal
//  C. 스폰 좌표/방향 정합성 — 실제 모듈 기준표(SPAWNS·ANCHORS·PORTAL·REST_ZONE·config)와 1:1 교차 대조 + 보행 가능
//  D. BGM 8곡 자동 매칭 — village/village-night/inn/field/dungeon1/dungeon2/dungeon3/boss · 파일 실존 · act1_audio.js 일치
//  E. 평화 구역 직립 대기 · 안전지대 플래그 — 목책 안전지대 격자 1:1 비교 · 사냥터 안전선/야영지
//  F. 전체 지도 v4 1:1 방위 계약 — 마을 동쪽 문(+X) → 사냥터 서쪽 입구(+X 진입) · 던전 북쪽(−Z) · 절대 엇갈리지 않음
//  G. 장소 전환 단일 파이프라인 transitionTo — ①페이드 아웃→②BGM→③평화→④안전지대→⑤스폰→⑥페이드 인 순서 · 방어 · 훅 오류 격리
//  H. 마을 귀환 포탈(town_portal_return) — 사냥터·던전→마을 광장 복귀 · 직전 위치 기억 → portal_return 재진입 · 실제 상태기계 payload
//  I. 세이브/복원 직렬화 — 라운드트립 · 깨진 데이터/알 수 없는 존 → village 폴백 · localStorage 안전(예외·손상·용량)
//  J. 소스 위생·격리 — THREE/DOM/외부 URL/Math.random 0 · 기존 act1.html 0줄 수정(라우터 미배선) · localStorage try/catch
//  K. BGM·config 단일 기준표 텍스트 대조
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import * as R from '../src/act1/act1_world_router.js';
import * as H from '../src/act1/act1_hometown_darkengine.js';
import * as EF from '../src/act1/act1_east_field_darkengine.js';
import * as INN from '../src/act1/act1_inn_interior_darkengine.js';
import * as DG from '../src/act1/act1_dungeons_darkengine.js';
import * as CB from '../src/act1/act1_cabin_interior_darkengine.js';
import * as CH from '../src/act1/act1_chief_house_darkengine.js';
import * as TPR from '../archive/v93-legacy/src/town_portal_return.js';

const {
  MODULE_ID, MODULE_VERSION, ROUTER_VERSION, STORAGE_KEY, TOWN_PORTAL_SOURCE, TOWN_PORTAL_ARRIVAL, PORTAL_RETURN_TAG,
  FADE, CROSSFADE_MS, BGM_TRACKS, BGM, VILLAGE_SAFE_AREA, ACT1_MAP_V4, ACT1_ZONES, ACT1_ZONE_IDS, CORE_ZONE_IDS, ZONE_ALIASES,
  normalizeYaw, yawToDir, isInBounds, resolveZoneId, getZone, listZones, neighbors, findPath, analyzeGraph,
  resolveSpawn, resolveBgm, bgmInfo, isPeaceZone, isSafeZone, stanceFor, palisadeRadiusAt, isSafeAt,
  verifyMapContract, computeTransition, serializeWorldState, hydrateWorldState, createWorldRouter
} = R;

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..'); // medieval-guild/
const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');
const exists = (rel) => existsSync(resolve(ROOT, rel));

let pass = 0, fail = 0;
const failures = [];
function check(name, cond, detail) {
  if (cond) pass += 1;
  else { fail += 1; failures.push(name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : '')); console.log('FAIL: ' + name + (detail !== undefined ? ' ' + JSON.stringify(detail) : '')); }
}
function section(t) { console.log('\n── ' + t); }
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const near3 = (a, b, eps = 1e-6) => near(a.x, b.x, eps) && near(a.z, b.z, eps) && (b.y === undefined || near(a.y, b.y, eps));

const SRC = read('src/act1/act1_world_router.js');
const HTML = read('act1.html');
const COMBAT = read('src/act1/act1_combat.js');
const WELLSRC = read('src/act1/act1_well_secret_darkengine.js');
const CFG = read('src/act1/act1_config.js');
const AUDIO = read('src/act1/act1_audio.js');
const ARCHIVE_PORTAL = read('archive/v93-legacy/src/town_portal_return.js');

const cfgNum = (re) => { const m = re.exec(CFG); return m ? { x: +m[1], z: +m[2], yaw: +m[3] } : null; };
const CFG_WAKE = cfgNum(/wake:\s*\{\s*x:\s*(-?[\d.]+),\s*z:\s*(-?[\d.]+),\s*yaw:\s*(-?[\d.]+)\s*\}/);
const CFG_CHEST_RETURN = cfgNum(/chestReturn:\s*\{\s*x:\s*(-?[\d.]+),\s*z:\s*(-?[\d.]+),\s*yaw:\s*(-?[\d.]+)\s*\}/);
const CFG_CHIEF_EXIT = cfgNum(/exit:\s*\{\s*x:\s*(-?[\d.]+),\s*z:\s*(-?[\d.]+),\s*yaw:\s*(-?[\d.]+)\s*\}/);

/* ═══════════ A. export 계약 ═══════════ */
section('A. export 계약');
{
  check('MODULE_ID / MODULE_VERSION / ROUTER_VERSION', MODULE_ID === 'act1_world_router' && MODULE_VERSION === '1.0.0' && ROUTER_VERSION === 1);
  check('createWorldRouter 함수 · default 동일', typeof createWorldRouter === 'function' && R.default && R.default.createWorldRouter === createWorldRouter);
  check('필수 7노드 CORE_ZONE_IDS', Object.isFrozen(CORE_ZONE_IDS) && CORE_ZONE_IDS.join(',') === 'cabin,village,inn,east_field,dungeon_wolf,dungeon_ore,dungeon_crypt');
  check('전체 11노드 ACT1_ZONE_IDS (+chief_house · +well_secret · +sunset_road · +gate_hill_road)', Object.isFrozen(ACT1_ZONE_IDS) && ACT1_ZONE_IDS.join(',') === 'cabin,village,inn,chief_house,east_field,dungeon_wolf,dungeon_ore,dungeon_crypt,well_secret,sunset_road,gate_hill_road');
  check('ACT1_ZONES 깊은 동결(노드·스폰·링크)', Object.isFrozen(ACT1_ZONES) && Object.isFrozen(ACT1_ZONES.village.spawns) && Object.isFrozen(ACT1_ZONES.village.links) && Object.isFrozen(ACT1_ZONES.village.safeArea) && Object.isFrozen(ACT1_ZONES.east_field.returnPortal));
  check('순수 도우미 export — resolveSpawn·resolveBgm·isPeaceZone·isSafeZone·isSafeAt·verifyMapContract·computeTransition·hydrateWorldState·serializeWorldState', ['resolveSpawn', 'resolveBgm', 'isPeaceZone', 'isSafeZone', 'isSafeAt', 'verifyMapContract', 'computeTransition', 'hydrateWorldState', 'serializeWorldState', 'findPath', 'analyzeGraph', 'normalizeYaw', 'yawToDir'].every((k) => typeof R[k] === 'function'));
  check('상수 — STORAGE_KEY · TOWN_PORTAL_SOURCE · FADE · CROSSFADE_MS 1400', STORAGE_KEY === 'act1_world_router_state_v1' && TOWN_PORTAL_SOURCE === 'archive/v93-legacy/src/town_portal_return.js' && FADE.outMs > 0 && FADE.inMs > 0 && CROSSFADE_MS === 1400);
  check('BGM_TRACKS 10곡(+프로시저럴 2곡) — 정확한 키 순서', Object.isFrozen(BGM_TRACKS) && BGM_TRACKS.join(',') === 'village,village-night,inn,field,dungeon1,dungeon2,dungeon3,boss,sunset-road,gate-hill');
  check('BGM 표 10곡 동결 · mp3 8곡 파일 실존(assets/audio) + 프로시저럴 2곡 · id/file/path/gain', BGM_TRACKS.every((k) => {
    const b = BGM[k];
    if (!b || b.id !== k || !Object.isFrozen(b) || !(b.gain > 0)) return false;
    if (b.procedural) return b.file === null && b.path === null;
    return typeof b.file === 'string' && b.path === 'assets/audio/' + b.file && exists(b.path);
  }));
  check('normalizeYaw(−π, π] · yawToDir = (sin, cos)', normalizeYaw(0) === 0 && near(normalizeYaw(Math.PI / 2), Math.PI / 2) && near(normalizeYaw(-Math.PI), Math.PI) && near(normalizeYaw(3 * Math.PI), Math.PI) && (() => { const d = yawToDir(Math.PI / 2); return near(d.x, 1, 1e-9) && near(d.z, 0, 1e-9); })());
  check('ACT1_MAP_V4 동결 · version v4 · 출처 v4 지도', Object.isFrozen(ACT1_MAP_V4) && ACT1_MAP_V4.version === 'v4' && ACT1_MAP_V4.source.includes('darksalt-full-world-map-v4.png'));
}

/* ═══════════ B. 장소 노드 그래프 ═══════════ */
section('B. 장소 노드 그래프 (ACT1_ZONES)');
{
  check('필수 7노드 모두 ACT1_ZONES 에 존재', CORE_ZONE_IDS.every((id) => !!getZone(id)));
  const hasLink = (a, b) => getZone(a).links.some((l) => l.to === b);
  const pairs = [['cabin', 'village'], ['village', 'inn'], ['village', 'east_field'], ['east_field', 'dungeon_wolf'], ['east_field', 'dungeon_ore'], ['east_field', 'dungeon_crypt'], ['village', 'chief_house']];
  check('요구 연결 전부 양방향 — cabin↔village · village↔inn · village↔east_field · east_field↔던전3 · village↔chief_house', pairs.every(([a, b]) => hasLink(a, b) && hasLink(b, a)));

  const g = analyzeGraph();
  check('그래프 문제 0건 (analyzeGraph.issues)', g.issues.length === 0, g.issues);
  check('고립 노드 0', g.isolated.length === 0, g.isolated);
  check('마을에서 전 노드 도달 · 미도달 0', g.unreachable.length === 0 && g.reachable.length === ACT1_ZONE_IDS.length, { reachable: g.reachable });
  check('모든 간선 양방향(bidirectional)', g.edges.every((e) => e.bidirectional) && g.edges.length >= 7, g.edges);

  check('모든 링크 — 대상 존 실존 · arrive 스폰 태그 실존 · id/라벨/방향 필드', ACT1_ZONE_IDS.every((id) => ACT1_ZONES[id].links.every((l) => {
    const t = getZone(l.to);
    return t && Object.prototype.hasOwnProperty.call(t.spawns, l.arrive) && typeof l.id === 'string' && typeof l.label === 'string' && typeof l.direction === 'string';
  })));

  check('모든 노드 — 이름·부제·kind·sceneKey·module 파일 실존·bounds·default 스폰', ACT1_ZONE_IDS.every((id) => {
    const z = ACT1_ZONES[id];
    const b = z.bounds;
    return z.id === id && typeof z.name === 'string' && z.name.length > 1 && typeof z.sub === 'string' && ['interior', 'village', 'field', 'dungeon'].includes(z.kind)
      && typeof z.sceneKey === 'string' && typeof z.module === 'string' && exists(z.module)
      && b && b.minX < b.maxX && b.minZ < b.maxZ && Object.prototype.hasOwnProperty.call(z.spawns, 'default');
  }));

  check('던전 3종 — dungeonId 가 act1_dungeons_darkengine DUNGEON_IDS 와 1:1 · sceneKey = dungeons:<id>', ACT1_ZONES.dungeon_wolf.dungeonId === 'wolf_den' && ACT1_ZONES.dungeon_ore.dungeonId === 'ore_vein' && ACT1_ZONES.dungeon_crypt.dungeonId === 'forgotten_crypt'
    && ['dungeon_wolf', 'dungeon_ore', 'dungeon_crypt'].every((id) => DG.DUNGEON_IDS.includes(ACT1_ZONES[id].dungeonId) && ACT1_ZONES[id].sceneKey === 'dungeons:' + ACT1_ZONES[id].dungeonId));

  check('returnPortal — east_field + 던전 3종 → village / town_portal_return · 평화 구역은 null', ['east_field', 'dungeon_wolf', 'dungeon_ore', 'dungeon_crypt'].every((id) => {
    const rp = ACT1_ZONES[id].returnPortal;
    return rp && rp.to === 'village' && rp.arrive === TOWN_PORTAL_ARRIVAL && rp.source === TOWN_PORTAL_SOURCE && rp.entryRadius === 1.5 && ACT1_ZONES.village.spawns[rp.arrive] && isFinite(rp.x) && isFinite(rp.z);
  }) && ['cabin', 'village', 'inn', 'chief_house'].every((id) => ACT1_ZONES[id].returnPortal === null));

  check('findPath — cabin→dungeon_crypt 최단 경로 [cabin, village, east_field, dungeon_crypt] · village→inn 2노드 · 동일 존 · 모르는 존 null', JSON.stringify(findPath('cabin', 'dungeon_crypt')) === JSON.stringify(['cabin', 'village', 'east_field', 'dungeon_crypt']) && JSON.stringify(findPath('village', 'inn')) === JSON.stringify(['village', 'inn']) && JSON.stringify(findPath('village', 'village')) === JSON.stringify(['village']) && findPath('nope', 'village') === null && findPath('village', 'nope') === null);
  check('neighbors(village) — cabin · inn · chief_house · east_field', ['cabin', 'inn', 'chief_house', 'east_field'].every((id) => neighbors('village').includes(id)) && neighbors('nope').length === 0);
  check('존 별칭 정규화 — wolf_den→dungeon_wolf · hometown→village · chief→chief_house · east→east_field · crypt→dungeon_crypt · 미지 null', resolveZoneId('wolf_den') === 'dungeon_wolf' && resolveZoneId('hometown') === 'village' && resolveZoneId('chief') === 'chief_house' && resolveZoneId('east') === 'east_field' && resolveZoneId('crypt') === 'dungeon_crypt' && resolveZoneId('atlantis') === null && resolveZoneId('') === null && resolveZoneId(null) === null);
  check('listZones · getZone — 모르는 ID null', listZones().length === ACT1_ZONE_IDS.length && getZone('village').id === 'village' && getZone('__proto__') === null && getZone('toString') === null && getZone(undefined) === null);
}

/* ═══════════ C. 스폰 좌표/방향 정합성 (실제 모듈 기준표 교차 대조) ═══════════ */
section('C. 스폰 좌표/방향 정합성 — 실제 모듈 교차 대조');
{
  const V = ACT1_ZONES.village.spawns;

  check('village.default = H.SPAWNS.squareCenter (x·z·y·yaw)', near3(V.default, H.SPAWNS.squareCenter) && near(V.default.yaw, H.SPAWNS.squareCenter.yaw));
  check('village.fromCabin = H.SPAWNS.cabinDoor', near3(V.fromCabin, H.SPAWNS.cabinDoor) && near(V.fromCabin.yaw, H.SPAWNS.cabinDoor.yaw));
  check('village.fromField = H.SPAWNS.fieldExit', near3(V.fromField, H.SPAWNS.fieldExit) && near(V.fromField.yaw, H.SPAWNS.fieldExit.yaw));
  check('village.forge = H.SPAWNS.forge', near3(V.forge, H.SPAWNS.forge) && near(V.forge.yaw, H.SPAWNS.forge.yaw));
  check('village.town_portal_return = 광장(default) — 귀환 도착지', near3(V.town_portal_return, V.default) && near(V.town_portal_return.yaw, Math.PI));
  check('village.fromChief = act1_config CHIEF_HOUSE.exit (x 1.86 · z −10.19 · yaw −0.134)', !!CFG_CHIEF_EXIT && near(V.fromChief.x, CFG_CHIEF_EXIT.x) && near(V.fromChief.z, CFG_CHIEF_EXIT.z) && near(V.fromChief.yaw, CFG_CHIEF_EXIT.yaw), CFG_CHIEF_EXIT);
  check('village.fromInn — 여관 충돌체(r4.9) 밖 0.75m · 보행 가능 · 안전지대 안 · 광장을 바라봄', (() => {
    const sp = V.fromInn, tv = H.LAYOUT.tavern;
    const d = Math.hypot(sp.x - tv.x, sp.z - tv.z);
    const dir = yawToDir(sp.yaw);
    const toPlaza = { x: H.LAYOUT.plaza.x - sp.x, z: H.LAYOUT.plaza.z - sp.z };
    const len = Math.hypot(toPlaza.x, toPlaza.z);
    const dot = (dir.x * toPlaza.x + dir.z * toPlaza.z) / len;
    return d > 4.9 + 0.45 && d < 6.2 && H.isBlocked(sp.x, sp.z, 0.45) === null && H.isInVillageSafeZone(sp.x, sp.z, 0) === true && dot > 0.99 && near(sp.y, H.getTerrainHeight(sp.x, sp.z));
  })(), V.fromInn);

  const C = ACT1_ZONES.cabin.spawns;
  check('cabin.default · fromVillage = CB.ANCHORS.spawn', near3(C.default, CB.ANCHORS.spawn) && near(C.default.yaw, CB.ANCHORS.spawn.yaw) && near3(C.fromVillage, CB.ANCHORS.spawn));
  check('cabin.wake = act1_config WORLD.cabin.wake · chestReturn = WORLD.cabin.chestReturn', !!CFG_WAKE && !!CFG_CHEST_RETURN && near(C.wake.x, CFG_WAKE.x) && near(C.wake.z, CFG_WAKE.z) && near(C.wake.yaw, CFG_WAKE.yaw) && near(C.chestReturn.x, CFG_CHEST_RETURN.x) && near(C.chestReturn.z, CFG_CHEST_RETURN.z) && near(C.chestReturn.yaw, CFG_CHEST_RETURN.yaw), { CFG_WAKE, CFG_CHEST_RETURN });

  const I = ACT1_ZONES.inn.spawns;
  check('inn.default · fromVillage = INN.ANCHORS.spawn · rest = INN.REST_ZONE (1.95, 2.80, −1.55)', near3(I.default, INN.ANCHORS.spawn) && near(I.default.yaw, INN.ANCHORS.spawn.yaw) && near3(I.rest, { x: INN.REST_ZONE.x, y: INN.REST_ZONE.y, z: INN.REST_ZONE.z }) && near(I.fromVillage.x, INN.ANCHORS.spawn.x));

  const CHS = ACT1_ZONES.chief_house.spawns;
  check('chief_house.default · fromVillage = CH.ANCHORS.spawn', near3(CHS.default, CH.ANCHORS.spawn) && near(CHS.default.yaw, CH.ANCHORS.spawn.yaw) && near3(CHS.fromVillage, CH.ANCHORS.spawn));

  const F = ACT1_ZONES.east_field.spawns;
  check('east_field.fromVillage — 자리 = EF.SPAWNS.fromTown (4.2, 1.5) · y = EF.getHeight · 바라보는 방향은 마을→사냥터 +X (모듈 −π/2 를 +π/2 로 보정)', near3({ x: F.fromVillage.x, y: F.fromVillage.y, z: F.fromVillage.z }, EF.SPAWNS.fromTown) && near(F.fromVillage.yaw, -EF.SPAWNS.fromTown.yaw) && near(Math.sin(F.fromVillage.yaw), 1, 1e-9) && near(F.default.x, F.fromVillage.x));
  check('east_field.portal_return = EF.PORTAL.approach (9.4, 5.5) · yaw π (포탈 −Z 를 바라봄) · 포탈 중심에서 2.0m(> entryRadius 1.5)', near3({ x: F.portal_return.x, y: F.portal_return.y, z: F.portal_return.z }, EF.SPAWNS.portalApproach) && near(F.portal_return.yaw, EF.SPAWNS.portalApproach.yaw) && near(Math.hypot(F.portal_return.x - EF.PORTAL.x, F.portal_return.z - EF.PORTAL.z), 2.0, 1e-9) && 2.0 > EF.PORTAL.entryRadius);
  check('east_field.safeCampRespawn = EF.SPAWNS.safeCampRespawn (68.6, −1.4 · yaw 2.0708)', near3(F.safeCampRespawn, EF.SPAWNS.safeCampRespawn) && near(F.safeCampRespawn.yaw, EF.SPAWNS.safeCampRespawn.yaw));
  check('east_field.zone3Approach — 자리 = EF.SPAWNS.zone3Approach (96, 1) · y = EF.getHeight · 진입 방향 +X', near3({ x: F.zone3Approach.x, y: F.zone3Approach.y, z: F.zone3Approach.z }, EF.SPAWNS.zone3Approach) && near(F.zone3Approach.yaw, -EF.SPAWNS.zone3Approach.yaw) && near(Math.sin(F.zone3Approach.yaw), 1, 1e-9));
  check('east_field.boss = EF.SPAWNS.boss (보스 앵커 — 109.8, 1.4 · yaw −1.4108)', near3(F.boss, EF.SPAWNS.boss) && near(F.boss.yaw, EF.SPAWNS.boss.yaw));

  const cavePairs = [['dungeon_wolf', 'fromDungeon_wolf', 4.481372891009082], ['dungeon_ore', 'fromDungeon_ore', 6.975522788847617], ['dungeon_crypt', 'fromDungeon_crypt', 8.356755640339731]];
  check('east_field.fromDungeon_* — 동굴 입구 북쪽(−Z) 에서 1.8m 앞(+Z) · y = EF.getHeight · 남쪽(+Z) 필드를 바라봄', cavePairs.every(([d, tag, y]) => {
    const cave = ACT1_MAP_V4.caveEntrances[d], sp = F[tag];
    return cave && near(sp.x, cave.x) && near(sp.z, cave.z + 1.8) && near(sp.y, y) && near(sp.y, EF.getHeight(sp.x, sp.z)) && sp.yaw === 0 && EF.isBlocked(sp.x, sp.z, 0.45) === null;
  }), cavePairs.map(([d, tag]) => F[tag]));

  const DG_CASES = [['dungeon_wolf', 'rest'], ['dungeon_ore', 'rest'], ['dungeon_crypt', 'rest']];
  check('던전 3종 — default·fromField = DG.SPAWNS[id].spawn · rest = rest(묘지는 apse) · boss = boss · y 1:1 (spawn·boss 는 DG.getHeight)', DG_CASES.every(([zoneId, restTag]) => {
    const z = ACT1_ZONES[zoneId], id = z.dungeonId, S = DG.SPAWNS[id], sp = z.spawns;
    const restSrc = id === 'forgotten_crypt' ? S.apse : S.rest;
    return near3(sp.default, S.spawn) && near(sp.default.yaw, S.spawn.yaw) && near3(sp.fromField, S.spawn) && near3(sp.rest, restSrc) && near3(sp.boss, S.boss) && near(sp.boss.yaw, S.boss.yaw)
      && near(sp.default.y, DG.getHeight(sp.default.x, sp.default.z, id)) && near(sp.boss.y, DG.getHeight(sp.boss.x, sp.boss.z, id)) && near(sp.rest.y, restSrc.y);
  }));
  check('던전 3종 portal_return — 포탈에서 2.2m 앞(> entryRadius 1.5) · y = DG.getHeight · 보행 가능 · 보스 홀을 바라봄', DG_CASES.every(([zoneId]) => {
    const z = ACT1_ZONES[zoneId], id = z.dungeonId, P = DG.PORTAL[id], pr = z.spawns.portal_return, boss = z.spawns.boss;
    const d = Math.hypot(pr.x - P.x, pr.z - P.z);
    const dir = yawToDir(pr.yaw);
    const bx = boss.x - pr.x, bz = boss.z - pr.z, bl = Math.hypot(bx, bz);
    const dot = (dir.x * bx + dir.z * bz) / bl;
    return d >= P.entryRadius && near(d, 2.2, 1e-9) && near(pr.y, DG.getHeight(pr.x, pr.z, id)) && DG.COLLISION[id].isBlocked(pr.x, pr.z, 0.45, pr.y) === null && dot > 0.99
      && near(P.x, z.returnPortal.x) && near(P.z, z.returnPortal.z);
  }), DG_CASES.map(([zoneId]) => ACT1_ZONES[zoneId].spawns.portal_return));

  /* 공통 위생 — 모든 스폰 유한·경계 안·yaw 정규화 */
  let allSpawnFinite = true, allInBounds = true, allYawOk = true, count = 0;
  for (const id of ACT1_ZONE_IDS) {
    const z = ACT1_ZONES[id];
    for (const tag of Object.keys(z.spawns)) {
      const s = z.spawns[tag]; count += 1;
      if (![s.x, s.y, s.z, s.yaw].every((v) => typeof v === 'number' && Number.isFinite(v))) allSpawnFinite = false;
      if (!isInBounds(z.bounds, s.x, s.z)) allInBounds = false;
      if (!(s.yaw > -Math.PI && s.yaw <= Math.PI)) allYawOk = false;
    }
  }
  check('전 스폰(' + count + '개) 유한 좌표 · 존 bounds 안 · yaw 정규화(−π, π]', allSpawnFinite && allInBounds && allYawOk && count >= 30, { allSpawnFinite, allInBounds, allYawOk, count });

  /* 보행 가능 — 플레이어 스폰 태그 전부 (보스 앵커 'boss' 제외) */
  const walkable = (zoneId) => {
    const z = ACT1_ZONES[zoneId];
    return Object.keys(z.spawns).filter((t) => t !== 'boss').every((t) => {
      const s = z.spawns[t];
      if (zoneId === 'village') return H.isBlocked(s.x, s.z, 0.45) === null;
      if (zoneId === 'east_field') return EF.isBlocked(s.x, s.z, 0.45) === null;
      if (z.kind === 'dungeon') return DG.COLLISION[z.dungeonId].isBlocked(s.x, s.z, 0.45, s.y) === null;
      return isInBounds(z.bounds, s.x, s.z);
    });
  };
  check('플레이어 스폰 전부 보행 가능 — 마을 H.isBlocked · 사냥터 EF.isBlocked · 던전 COLLISION (보스 앵커 제외)', ['village', 'east_field', 'dungeon_wolf', 'dungeon_ore', 'dungeon_crypt'].every(walkable));

  check('마을 스폰 — 목책 안전지대 안(6개) · fromCabin 만 문밖 예외(오두막 문밖 — 몹 스폰 0 구역)', ['default', 'fromInn', 'fromChief', 'fromField', 'town_portal_return', 'forge'].every((t) => H.isInVillageSafeZone(V[t].x, V[t].z, 0) === true) && H.isInVillageSafeZone(V.fromCabin.x, V.fromCabin.z, 0) === false && near(V.fromCabin.x, H.SPAWNS.cabinDoor.x));
  check('동굴 입구 3곳(ACT1_MAP_V4.caveEntrances) — 사냥터 bounds 안 · 보행 가능 · 북쪽(−Z) · 구역 순서대로 서→동', ['dungeon_wolf', 'dungeon_ore', 'dungeon_crypt'].every((id) => {
    const e = ACT1_MAP_V4.caveEntrances[id];
    return isInBounds(ACT1_ZONES.east_field.bounds, e.x, e.z) && EF.isBlocked(e.x, e.z, 0.5) === null && e.z < 0 && e.x > EF.TERRAIN.gate.x;
  }) && ACT1_MAP_V4.caveEntrances.dungeon_wolf.x < ACT1_MAP_V4.caveEntrances.dungeon_ore.x && ACT1_MAP_V4.caveEntrances.dungeon_ore.x < ACT1_MAP_V4.caveEntrances.dungeon_crypt.x);

  check('resolveSpawn — 모르는 태그 → default 폴백(fallback true) · 모르는 존 ok:false · 기본값 default', (() => {
    const a = resolveSpawn('village');
    const b = resolveSpawn('village', 'no_such_spot');
    const c = resolveSpawn('atlantis', 'default');
    const d = resolveSpawn('village', 12345);
    return a.ok && a.tag === 'default' && a.fallback === false && near(a.x, 0) && near(a.z, 4.2)
      && b.ok && b.tag === 'default' && b.fallback === true && b.reason === 'unknown_spawn_tag' && near(b.yaw, Math.PI)
      && c.ok === false && c.reason === 'unknown_zone' && Number.isNaN(c.x)
      && d.ok && d.tag === 'default' && d.fallback === true;
  })());
}

/* ═══════════ D. BGM 8곡 자동 매칭 ═══════════ */
section('D. BGM 8곡 자동 매칭');
{
  const day = ['cabin', 'village', 'inn', 'chief_house', 'east_field', 'dungeon_wolf', 'dungeon_ore', 'dungeon_crypt'].map((z) => resolveBgm(z, { timeOfDay: 'day' }));
  check('낮 매핑 — cabin/village/chief=village · inn=inn · east_field=field · 던전=dungeon1/2/3', day.join(',') === 'village,village,inn,village,field,dungeon1,dungeon2,dungeon3', day);
  const night = ['cabin', 'village', 'inn', 'chief_house'].map((z) => resolveBgm(z, { timeOfDay: 'night' }));
  check('밤 매핑 — cabin/village/chief=village-night · inn=inn(밤낮 무관)', night.join(',') === 'village-night,village-night,inn,village-night', night);
  check('boss 오버라이드 — east_field·던전 3종 = boss · 마을·여관은 boss 무시', resolveBgm('east_field', { boss: true }) === 'boss' && resolveBgm('dungeon_wolf', { boss: true }) === 'boss' && resolveBgm('dungeon_ore', { boss: true }) === 'boss' && resolveBgm('dungeon_crypt', { boss: true }) === 'boss' && resolveBgm('village', { boss: true, timeOfDay: 'day' }) === 'village' && resolveBgm('inn', { boss: true }) === 'inn');
  const allBgmKeys = [];
  for (const z of ACT1_ZONE_IDS) for (const tod of ['day', 'night']) for (const boss of [false, true]) allBgmKeys.push(resolveBgm(z, { timeOfDay: tod, boss }));
  check('모든 존 × 낮/밤 × boss 조합 결과가 BGM_TRACKS 10곡 중 하나 · 10곡 모두 도달 가능', allBgmKeys.every((k) => BGM_TRACKS.includes(k)) && BGM_TRACKS.every((t) => allBgmKeys.includes(t)));
  check('모르는 존 → null · 10곡 전부 해석(10/10)', resolveBgm('atlantis') === null && new Set(BGM_TRACKS.map((t) => bgmInfo(t) && bgmInfo(t).id)).size === 10);
  check('bgmInfo — file·path·label·gain·crossfadeMs 1400 · 모르면 null', BGM_TRACKS.every((t) => { const i = bgmInfo(t); return i.id === t && i.crossfadeMs === 1400 && (i.procedural ? i.path === null : i.path === 'assets/audio/' + i.file) && typeof i.label === 'string' && i.gain > 0; }) && bgmInfo('nope') === null);
  check('BGM mp3 8곡 디스크 실존 · act1_audio.js TRACKS 파일명과 1:1 (+ 프로시저럴 2곡 키)', BGM_TRACKS.every((t) => BGM[t].procedural ? AUDIO.includes("'" + t + "':") : (exists('assets/audio/' + BGM[t].file) && AUDIO.includes("'" + BGM[t].file + "'"))));
}

/* ═══════════ E. 평화 구역 · 안전지대 플래그 ═══════════ */
section('E. 평화 구역 직립 대기 · 안전지대 플래그');
{
  check('평화 구역 — cabin · village · inn · chief_house = true · east_field · 던전 3종 = false', isPeaceZone('cabin') && isPeaceZone('village') && isPeaceZone('inn') && isPeaceZone('chief_house') && !isPeaceZone('east_field') && !isPeaceZone('dungeon_wolf') && !isPeaceZone('dungeon_ore') && !isPeaceZone('dungeon_crypt'));
  check('안전지대 — cabin · village · inn · chief_house = true · east_field · 던전 3종 = false', isSafeZone('cabin') && isSafeZone('village') && isSafeZone('inn') && isSafeZone('chief_house') && !isSafeZone('east_field') && !isSafeZone('dungeon_wolf') && !isSafeZone('dungeon_ore') && !isSafeZone('dungeon_crypt'));
  check('대기 자세 — 평화 구역 upright(직립) · 그 외 combat · 모르는 존 combat', stanceFor('cabin') === 'upright' && stanceFor('village') === 'upright' && stanceFor('inn') === 'upright' && stanceFor('chief_house') === 'upright' && stanceFor('east_field') === 'combat' && stanceFor('dungeon_wolf') === 'combat' && stanceFor('atlantis') === 'combat');
  check('존 플래그 데이터 — peace===safe (평화 구역=안전지대) · east_field·던전은 safeArea 기술', ACT1_ZONE_IDS.every((id) => ACT1_ZONES[id].peace === ACT1_ZONES[id].safe) && ACT1_ZONES.east_field.safeArea.type === 'field' && ACT1_ZONES.village.safeArea.type === 'palisade');

  /* 목책 안전지대 — 모듈 VILLAGE_SAFE_ZONE.contains 와 1m 격자 + 문 4곳 1:1 비교 */
  let mismatch = 0, tested = 0, firstBad = null;
  for (let x = -26; x <= 26; x += 1) {
    for (let z = -23; z <= 23; z += 1) {
      const a = isSafeAt('village', x, z);
      const b = H.isInVillageSafeZone(x, z, 0);
      tested += 1;
      if (a !== b) { mismatch += 1; if (!firstBad) firstBad = { x, z, router: a, module: b }; }
    }
  }
  check('village isSafeAt ↔ H.isInVillageSafeZone 1m 격자 ' + tested + '점 100% 일치 (굽이·문 4곳 통로 포함)', mismatch === 0, { mismatch, firstBad });

  check('문 4곳 통로 경계 — 문 중심·문 안쪽·문 밖 depth 2.6m 끝 · 그 너머는 밖', (() => {
    for (const id of ['east', 'cabin', 'north', 'south']) {
      const g = H.VILLAGE_SAFE_ZONE.gates.find((q) => q.id === id);
      const inX = g.x + g.dirX * 1.0, inZ = g.z + g.dirZ * 1.0;
      const outX = g.x + g.dirX * 2.55, outZ = g.z + g.dirZ * 2.55;
      const beyondX = g.x + g.dirX * 3.2, beyondZ = g.z + g.dirZ * 3.2;
      if (!(isSafeAt('village', g.x, g.z) === true && isSafeAt('village', inX, inZ) === true && isSafeAt('village', outX, outZ) === true && isSafeAt('village', beyondX, beyondZ) === false)) return false;
    }
    return true;
  })());
  check('palisadeRadiusAt ↔ H.palisadeRadius 24방위 1e-9 일치', (() => { for (let i = 0; i < 24; i++) { const phi = (i / 24) * Math.PI * 2 - Math.PI; if (!near(palisadeRadiusAt(VILLAGE_SAFE_AREA, phi), H.palisadeRadius(phi), 1e-9)) return false; } return true; })());

  /* 사냥터 — 마을 안전선 x < 5.0(VILLAGE_SAFE_X) + 모닥불 야영지 원(68.6, −3.4, r 7.4) */
  check('east_field isSafeAt — 서쪽 안전선(4.2,1.5)=안전 · 포탈(9.4,3.5)=위험 · 야영지 중심/가장자리=안전 · 밖=위험', isSafeAt('east_field', 4.2, 1.5) === true && isSafeAt('east_field', EF.VILLAGE_SAFE_X - 0.01, 1.5) === true && isSafeAt('east_field', EF.VILLAGE_SAFE_X + 0.01, 1.5) === EF.isVillageSafeZone(EF.VILLAGE_SAFE_X + 0.01, 1.5) && isSafeAt('east_field', 9.4, 3.5) === false && isSafeAt('east_field', 68.6, -3.4) === true && isSafeAt('east_field', 68.6, -3.4 + 7.39) === true && isSafeAt('east_field', 68.6, -3.4 + 7.41) === false && isSafeAt('east_field', 100, 1) === false);
  check('east_field isSafeAt ↔ EF.isVillageSafeZone(x<5) + safeZone 원 — 표본 12점 일치', [[0, 0], [4.9, 1.5], [5.1, 1.5], [9.4, 3.5], [50, 0], [61.2, -3.4], [61.3, -3.4], [68.6, -3.4], [75.9, -3.4], [76.1, -3.4], [100, 1], [120, -2]].every(([x, z]) => {
    const expected = EF.isVillageSafeZone(x, z) || Math.hypot(x - EF.ZONES.pinehill.safeZone.x, z - EF.ZONES.pinehill.safeZone.z) <= EF.ZONES.pinehill.safeZone.r;
    return isSafeAt('east_field', x, z) === expected;
  }));
  check('실내 3곳 isSafeAt — bounds 안 true · 밖 false · 던전·모르는 존·비유한 false', isSafeAt('cabin', -0.25, 1.55) === true && isSafeAt('cabin', 5, 0) === false && isSafeAt('inn', 1.4, 3.5) === true && isSafeAt('inn', 0, -5) === false && isSafeAt('chief_house', 2.82, 1.52) === true && isSafeAt('dungeon_wolf', 0.2, 12.5) === false && isSafeAt('atlantis', 0, 0) === false && isSafeAt('village', NaN, 0) === false && isSafeAt('village', 0, Infinity) === false);
}

/* ═══════════ F. 전체 지도 v4 1:1 방위 계약 ═══════════ */
section('F. 전체 지도 v4 1:1 방위 계약');
{
  const mc = verifyMapContract();
  check('verifyMapContract ok · 실패 0 · 검사 ' + mc.checks.length + '개', mc.ok && mc.failures.length === 0 && mc.checks.length >= 15, mc.failures);
  check('마을 동쪽 문 좌표 = H.VILLAGE_SAFE_ZONE east gate (x·z·dirX·dirZ·halfW)', (() => {
    const a = VILLAGE_SAFE_AREA.gates.east, b = H.VILLAGE_SAFE_ZONE.gates.find((g) => g.id === 'east');
    return near(a.x, b.x) && near(a.z, b.z) && near(a.dirX, b.dirX) && near(a.dirZ, b.dirZ) && a.halfW === b.halfW && near(b.dirX, Math.cos(b.phi)) && near(b.dirZ, Math.sin(b.phi)) && b.dirX > 0.9;
  })());
  check('사냥터 서쪽 문 = EF.TERRAIN.gate (1.6, 1.4) · 초원(24) < 소나무 숲(69) < 망루(114) → 동쪽 +X 진행', near(ACT1_MAP_V4.field.westGate.x, EF.TERRAIN.gate.x) && near(ACT1_MAP_V4.field.westGate.z, EF.TERRAIN.gate.z) && near(ACT1_MAP_V4.field.zones.meadow.centerX, EF.ZONES.meadow.center.x) && near(ACT1_MAP_V4.field.zones.pinehill.centerX, EF.ZONES.pinehill.center.x) && near(ACT1_MAP_V4.field.zones.watchtower.centerX, EF.ZONES.watchtower.center.x) && near(ACT1_MAP_V4.field.tower.x, EF.TERRAIN.tower.x) && ACT1_MAP_V4.field.zones.meadow.centerX < ACT1_MAP_V4.field.zones.pinehill.centerX && ACT1_MAP_V4.field.zones.pinehill.centerX < ACT1_MAP_V4.field.zones.watchtower.centerX);
  check('구역 경계 1:1 — meadow x[2,46] · pinehill [46,92] · watchtower [92,134] (EF.ZONES)', near(ACT1_MAP_V4.field.zones.meadow.xMin, EF.ZONES.meadow.xMin) && near(ACT1_MAP_V4.field.zones.meadow.xMax, EF.ZONES.meadow.xMax) && near(ACT1_MAP_V4.field.zones.pinehill.xMin, EF.ZONES.pinehill.xMin) && near(ACT1_MAP_V4.field.zones.pinehill.xMax, EF.ZONES.pinehill.xMax) && near(ACT1_MAP_V4.field.zones.watchtower.xMin, EF.ZONES.watchtower.xMin) && near(ACT1_MAP_V4.field.zones.watchtower.xMax, EF.ZONES.watchtower.xMax));
  check('방향 계약 — village_to_field: 마을 동쪽 문(+) → 사냥터 서쪽 입구(+X 진입, yaw +π/2) · field_to_village: 서쪽 문(−) → 마을 동쪽 문 안쪽(−X, yaw −π/2)', ACT1_MAP_V4.transitions.village_to_field.axis === '+X' && near(ACT1_MAP_V4.transitions.village_to_field.facing, Math.PI / 2) && ACT1_MAP_V4.transitions.field_to_village.axis === '-X' && near(ACT1_MAP_V4.transitions.field_to_village.facing, -Math.PI / 2) && near(Math.sin(ACT1_ZONES.east_field.spawns.fromVillage.yaw), 1, 1e-9) && near(Math.sin(ACT1_ZONES.village.spawns.fromField.yaw), -1, 1e-9));
  check('절대 엇갈리지 않음 — 사냥터 진입 x(4.2) > 서쪽 문(1.6) ∧ 마을 복귀 x(17.0) < 동쪽 문(19.23) · 동서 반전 0', ACT1_ZONES.east_field.spawns.fromVillage.x > EF.TERRAIN.gate.x && ACT1_ZONES.village.spawns.fromField.x < VILLAGE_SAFE_AREA.gates.east.x && ACT1_ZONES.east_field.spawns.fromVillage.x < ACT1_MAP_V4.field.zones.meadow.centerX && ACT1_ZONES.village.spawns.fromField.x > ACT1_MAP_V4.village.plaza.x);
  check('지도 배치 — 오두막=남서 · 여관=마을 북서 · 촌장집=마을 북 · 사냥터=동 · 던전 3종=북', ACT1_MAP_V4.placement.cabin.side === 'southwest' && ACT1_MAP_V4.placement.village.side === 'southwest' && ACT1_MAP_V4.placement.inn.side === 'village-northwest' && ACT1_MAP_V4.placement.chief_house.side === 'village-north' && ACT1_MAP_V4.placement.east_field.side === 'east' && ['dungeon_wolf', 'dungeon_ore', 'dungeon_crypt'].every((id) => ACT1_MAP_V4.placement[id].side === 'north'));
  check('스토리 순서 1:1 — cabin → village → east_field(meadow → pinehill → watchtower) → arden_castle', ACT1_MAP_V4.storyOrder.join('>') === 'cabin>village>east_field>arden_castle' && ACT1_MAP_V4.subZoneOrder.join('>') === 'meadow>pinehill>watchtower');

  /* 런타임 방위 검증 — 실제 전환 결과의 yaw */
  const rt = createWorldRouter({ initialZone: 'village' });
  const go = rt.transitionTo('east_field', 'fromVillage');
  const enteredDir = yawToDir(go.to.yaw);
  const back = rt.transitionTo('village', 'fromField');
  const backDir = yawToDir(back.to.yaw);
  check('전환 결과 — 사냥터 진입 시 +X(동쪽)를 바라봄 · 마을 복귀 시 −X(서쪽)를 바라봄', go.ok && enteredDir.x > 0.99 && back.ok && backDir.x < -0.99, { enteredYaw: go.to.yaw, backYaw: back.to.yaw });
  check('마을 → 사냥터 → 도보로 마을 링크 왕복 — east_field.links.west_gate.arrive=fromField · village.links.to_east_field.arrive=fromVillage', ACT1_ZONES.east_field.links.find((l) => l.to === 'village').arrive === 'fromField' && ACT1_ZONES.village.links.find((l) => l.to === 'east_field').arrive === 'fromVillage');
}

/* ═══════════ G. 장소 전환 단일 파이프라인 transitionTo ═══════════ */
section('G. 장소 전환 단일 파이프라인 — ①페이드아웃→②BGM→③평화→④안전지대→⑤스폰→⑥페이드인');
{
  const order = [];
  const events = [];
  const rt = createWorldRouter({
    initialZone: 'village',
    hooks: {
      onFadeOut: (e) => { order.push('fade_out'); events.push(e); },
      onBgm: (e) => { order.push('bgm'); events.push(e); },
      onStance: (e) => { order.push('stance'); events.push(e); },
      onSafeZone: (e) => { order.push('safe'); events.push(e); },
      onSpawn: (e) => { order.push('spawn'); events.push(e); },
      onFadeIn: (e) => { order.push('fade_in'); events.push(e); }
    }
  });
  const r1 = rt.transitionTo('east_field', 'fromVillage');
  check('transitionTo(east_field, fromVillage) ok · 훅 6단계 정확한 순서(①②③④⑤⑥)', r1.ok && order.join(',') === 'fade_out,bgm,stance,safe,spawn,fade_in' && r1.steps.join(',') === 'fade_out,bgm,stance,safe,spawn,fade_in' && r1.hooks.join(',') === 'onFadeOut,onBgm,onStance,onSafeZone,onSpawn,onFadeIn', { order, steps: r1.steps, hooks: r1.hooks });
  check('① 페이드 아웃 훅 — from village → to east_field · durationMs 240', events[0].phase === 'fade_out' && events[0].from.zoneId === 'village' && events[0].to.zoneId === 'east_field' && events[0].durationMs === FADE.outMs && events[0].source === null);
  check('② BGM — field · 파일 bgm-act1-field.mp3 · changed true · crossfadeMs 1400 · prev village', r1.bgm.track === 'field' && r1.bgm.file === 'bgm-act1-field.mp3' && r1.bgm.prevTrack === 'village' && r1.bgm.changed === true && r1.bgm.crossfadeMs === 1400 && events[1].track === 'field');
  check('③ 평화 구역 — east_field peace false · stance combat · idlePose combat · combatCrouch true', r1.peace === false && r1.stance === 'combat' && r1.idlePose === 'combat' && events[2].peace === false && events[2].stance === 'combat' && events[2].combatCrouch === true);
  check('④ 안전지대 — east_field safe false · monstersBlocked false · attackBlocked false', r1.safe === false && r1.monstersBlocked === false && r1.attackBlocked === false && events[3].safe === false && events[3].monstersBlocked === false && events[3].attackBlocked === false);
  check('⑤ 스폰 — 4.2 / 0.0800 / 1.5 / yaw +π/2 · spawnFallback false · remembered false', near(r1.to.x, 4.2) && near(r1.to.y, 0.08003315218920812) && near(r1.to.z, 1.5) && near(r1.to.yaw, Math.PI / 2) && r1.to.spawnFallback === false && r1.to.remembered === false && events[4].phase === 'spawn' && near(events[4].x, 4.2));
  check('⑥ 페이드 인 — zoneName·sub·sceneKey·bgmTrack·stance·safe · durationMs 320', events[5].phase === 'fade_in' && events[5].zoneName === '동쪽 초보 사냥터' && events[5].sceneKey === 'east_field' && events[5].bgmTrack === 'field' && events[5].stance === 'combat' && events[5].safe === false && events[5].durationMs === FADE.inMs);

  check('상태 확정 — zoneId east_field · spawnTag fromVillage · seq 1 · visited 2 · transitionCount 1', (() => { const s = rt.getState(); return s.zoneId === 'east_field' && s.spawnTag === 'fromVillage' && s.seq === 1 && s.visited.village === true && s.visited.east_field === true && s.transitionCount === 1 && s.lastTransition.from === 'village' && s.lastTransition.to === 'east_field' && near(s.x, 4.2) && near(s.yaw, Math.PI / 2); })());

  const r2 = rt.transitionTo('dungeon_wolf', 'fromField');
  check('east_field → dungeon_wolf(fromField) — BGM dungeon1 · 스폰 (0.2, 12.5 · yaw π) · to.zoneId dungeon_wolf', r2.ok && r2.to.zoneId === 'dungeon_wolf' && r2.bgm.track === 'dungeon1' && r2.bgm.prevTrack === 'field' && r2.bgm.changed === true && near(r2.to.x, 0.2) && near(r2.to.z, 12.5) && near(r2.to.yaw, Math.PI) && r2.stance === 'combat' && r2.safe === false);
  const r3 = rt.transitionTo('village', 'town_portal_return');
  check('dungeon_wolf → village(town_portal_return) — BGM village · peace true · stance upright · safe true · 광장 (0, 4.2)', r3.ok && r3.bgm.track === 'village' && r3.peace === true && r3.stance === 'upright' && r3.safe === true && r3.monstersBlocked === true && r3.attackBlocked === true && near(r3.to.x, 0.0) && near(r3.to.z, 4.2) && near(r3.to.yaw, Math.PI));
  const r4 = rt.transitionTo('inn', 'fromVillage');
  check('village → inn(fromVillage) — BGM inn(밤낮 무관) · peace true · 스폰 (1.4, 3.5 · yaw π)', r4.ok && r4.bgm.track === 'inn' && r4.peace === true && r4.stance === 'upright' && near(r4.to.x, 1.40) && near(r4.to.z, 3.50) && near(r4.to.yaw, Math.PI));
  const r5 = rt.transitionTo('village', 'fromInn');
  check('inn → village(fromInn) — 여관 문 앞 (−4.85, −4.97) · BGM village · upright', r5.ok && r5.bgm.track === 'village' && r5.stance === 'upright' && near(r5.to.x, -4.85) && near(r5.to.z, -4.97));
  const r6 = rt.transitionTo('cabin', 'fromVillage');
  check('village → cabin(fromVillage) — BGM village · peace true · 실내 스폰 (−0.25, 1.55 · yaw π)', r6.ok && r6.bgm.track === 'village' && r6.peace === true && r6.safe === true && near(r6.to.x, -0.25) && near(r6.to.z, 1.55) && near(r6.to.yaw, Math.PI));
  const r7 = rt.transitionTo('chief_house', 'fromVillage');
  check('→ chief_house(fromVillage) — BGM village · upright · 스폰 (2.82, 1.52 · yaw −2.59)', r7.ok && r7.bgm.track === 'village' && r7.stance === 'upright' && near(r7.to.x, 2.82) && near(r7.to.z, 1.52) && near(r7.to.yaw, -2.59));

  /* timeOfDay · boss · 별칭 */
  const r8 = rt.transitionTo('village', 'default', { timeOfDay: 'night' });
  check('timeOfDay night — 마을 village-night · state.timeOfDay night 유지 · 이후 cabin 도 village-night', r8.ok && r8.bgm.track === 'village-night' && rt.getTimeOfDay() === 'night' && rt.transitionTo('cabin', 'fromVillage').bgm.track === 'village-night' && rt.transitionTo('village', 'default', { timeOfDay: 'day' }).bgm.track === 'village');
  const r9 = rt.transitionTo('east_field', 'fromVillage', { boss: true });
  check('전환 파라미터 boss:true — 사냥터 보스전 BGM boss · state.bossMusic true', r9.ok && r9.bgm.track === 'boss' && r9.bgm.boss === true && rt.getState().bossMusic === true && rt.getBgm() === 'boss');
  const r10 = rt.transitionTo('village', 'default');
  check('보스전 → 마을 이동 시 bossMusic 자동 해제 · BGM village', r10.ok && r10.bgm.track === 'village' && r10.bgm.boss === false && rt.getState().bossMusic === false);
  const r11 = rt.transitionTo('wolf_den', 'fromField');
  check('존 별칭 허용 — transitionTo("wolf_den") → dungeon_wolf · BGM dungeon1', r11.ok && r11.zone === 'dungeon_wolf' && r11.bgm.track === 'dungeon1');

  /* 방어 — 잘못된 존 · 잘못된 스폰 · 훅 오류 · 재진입 · disposed */
  const before = JSON.stringify(rt.getState());
  let rejected = null;
  const rtErr = createWorldRouter({ initialZone: 'village', hooks: { onReject: (e) => { rejected = e; } } });
  const bad1 = rtErr.transitionTo('atlantis', 'default');
  const bad2 = rtErr.transitionTo(undefined, 'default');
  const bad3 = rtErr.transitionTo(null);
  check('잘못된 존 방어 — unknown_zone / invalid_zone_id / invalid_zone_id · 상태 불변 · onReject 호출', !bad1.ok && bad1.reason === 'unknown_zone' && !bad2.ok && bad2.reason === 'invalid_zone_id' && !bad3.ok && bad3.reason === 'invalid_zone_id' && JSON.stringify(rtErr.getState()) === JSON.stringify(createWorldRouter({ initialZone: 'village' }).getState()) && rejected && rejected.ok === false);
  const nope = rtErr.transitionTo('village', 'no_such_spot');
  check('잘못된 스폰 태그 방어 — default 폴백 · spawnFallback true · 전환은 성공', nope.ok && nope.to.spawnTag === 'default' && nope.to.spawnFallback === true && nope.to.spawnTag === 'default' && near(nope.to.x, 0) && near(nope.to.yaw, Math.PI));
  const weirdSpawn = rtErr.transitionTo('inn', { toString: () => 'evil' });
  check('비문자열 스폰 태그 방어 — default 폴백 · 성공', weirdSpawn.ok && weirdSpawn.to.spawnTag === 'default' && weirdSpawn.to.spawnFallback === true);

  const callOrder = [];
  const rtThrow = createWorldRouter({
    initialZone: 'village',
    hooks: { onFadeOut: () => { callOrder.push('fade_out'); }, onBgm: () => { callOrder.push('bgm'); throw new Error('bgm-hook-boom'); }, onStance: () => { callOrder.push('stance'); }, onSafeZone: () => { callOrder.push('safe'); }, onSpawn: () => { callOrder.push('spawn'); }, onFadeIn: () => { callOrder.push('fade_in'); } }
  });
  const thrown = rtThrow.transitionTo('east_field', 'fromVillage');
  check('훅 예외 격리 — onBgm 이 던져도 전환 완료 · 나머지 훅 모두 호출 · hookErrors 기록', thrown.ok && callOrder.join(',') === 'fade_out,bgm,stance,safe,spawn,fade_in' && thrown.hookErrors.length === 1 && thrown.hookErrors[0].hook === 'onBgm' && thrown.hookErrors[0].message === 'bgm-hook-boom' && rtThrow.getZoneId() === 'east_field');

  let inner = null;
  const rtNest = createWorldRouter({ initialZone: 'village', hooks: { onFadeOut: () => { inner = rtNest.transitionTo('inn'); } } });
  const outer = rtNest.transitionTo('east_field', 'fromVillage');
  check('전환 재진입 가드 — 훅 안에서 부른 transitionTo 는 transition_in_progress 로 거절 · 바깥 전환은 정상 완료', outer.ok && inner && inner.ok === false && inner.reason === 'transition_in_progress' && rtNest.getZoneId() === 'east_field');

  const overrideSeen = [];
  const rtOver = createWorldRouter({ initialZone: 'village', hooks: { onFadeIn: () => { overrideSeen.push('base'); } } });
  rtOver.transitionTo('inn', 'fromVillage', { hooks: { onFadeIn: () => { overrideSeen.push('call'); } } });
  check('호출별 hooks 가 기본 hooks 를 덮어씀', overrideSeen.join(',') === 'call');

  rtOver.dispose();
  const dis = rtOver.transitionTo('village', 'default');
  check('dispose 후 전환 거절 → router_disposed', !dis.ok && dis.reason === 'router_disposed');

  /* computeTransition(무상태) — 전 존 */
  const allPlans = ACT1_ZONE_IDS.map((id) => computeTransition(id, 'default', { timeOfDay: 'day', prevTrack: 'village' }));
  check('computeTransition(무상태) — 전 존 ok · 스폰 bounds 안 · BGM 키 10곡 중 · fade 상수', allPlans.every((p, i) => p.ok && isInBounds(ACT1_ZONES[ACT1_ZONE_IDS[i]].bounds, p.spawn.x, p.spawn.z) && BGM_TRACKS.includes(p.bgm.track) && (p.bgm.file || p.bgm.procedural) && p.fade.outMs === FADE.outMs && p.fade.inMs === FADE.inMs) && computeTransition('atlantis').ok === false);
  check('computeTransition boss 옵션 — east_field boss → boss · 마을은 무시', computeTransition('east_field', 'fromVillage', { boss: true }).bgm.track === 'boss' && computeTransition('village', 'default', { boss: true }).bgm.track === 'village');
  void before;
}

/* ═══════════ H. 마을 귀환 포탈 (town_portal_return) ═══════════ */
section('H. 마을 귀환 포탈 — 사냥터·던전 → 마을 광장 복귀 · 직전 위치 기억 → portal_return 재진입');
{
  const rt = createWorldRouter({ initialZone: 'village' });
  rt.transitionTo('east_field', 'fromVillage');

  const back = rt.returnToTown({ via: 'walk_in', portalId: 'east_field_town_portal-1', source: 'town_portal_return' });
  check('returnToTown — 마을 광장(town_portal_return 0, 4.2 · yaw π) 복귀 · BGM village · peace true · via town_portal_return', back.ok && back.zone === 'village' && back.to.zoneId === 'village' && back.to.spawnTag === 'town_portal_return' && near(back.to.x, 0.0) && near(back.to.z, 4.2) && near(back.to.yaw, Math.PI) && back.bgm.track === 'village' && back.peace === true && back.via === 'town_portal_return' && back.returnedFrom === 'east_field', back.to);
  check('직전 위치 기억 — east_field 앵커 = portal_return 기본점(9.4, 5.5) · portalId·via·source 기록', (() => { const a = rt.getReturnAnchor('east_field'); return a && near(a.x, 9.4) && near(a.z, 5.5) && a.portalId === 'east_field_town_portal-1' && a.via === 'walk_in' && a.source === 'town_portal_return' && near(back.rememberedAnchor.x, 9.4); })());
  check('getVillageReturn — fromZoneId east_field · via walk_in · portalId', (() => { const v = rt.getVillageReturn(); return v && v.fromZoneId === 'east_field' && v.via === 'walk_in' && v.portalId === 'east_field_town_portal-1'; })());

  const re = rt.reenterLastZone();
  check('reenterLastZone — east_field.portal_return · remembered true · (9.4, 5.5 · yaw π) · via portal_return', re.ok && re.zone === 'east_field' && re.to.spawnTag === 'portal_return' && re.to.remembered === true && near(re.to.x, 9.4) && near(re.to.z, 5.5) && near(re.to.yaw, Math.PI) && re.via === 'portal_return');
  check('재진입 결과 — 포탈 중심(9.4, 3.5) 이 아닌 포탈 앞 2m(entryRadius 1.5 밖) → 즉시 재귀환 없음', near(Math.hypot(re.to.x - ACT1_ZONES.east_field.returnPortal.x, re.to.z - ACT1_ZONES.east_field.returnPortal.z), 2.0, 1e-9));

  /* 직전 좌표를 넘기면 그 자리를 기억 */
  rt.transitionTo('east_field', 'portal_return');
  const withPos = rt.returnToTown({ position: { x: 55, y: 1.25, z: 2, yaw: 0.4 }, via: 'explicit', portalId: 'p-2' });
  check('position 포함 귀환 — 정확한 직전 좌표(55, 1.25, 2 · yaw 0.4) 앵커 기억', withPos.ok && (() => { const a = rt.getReturnAnchor('east_field'); return near(a.x, 55) && near(a.y, 1.25) && near(a.z, 2) && near(a.yaw, 0.4) && a.via === 'explicit'; })());
  rt.transitionTo('village', 'default');
  const re2 = rt.reenterLastZone();
  check('재진입 시 직전 좌표 복귀(55, 2) · remembered true', re2.ok && near(re2.to.x, 55) && near(re2.to.z, 2) && near(re2.to.yaw, 0.4) && re2.to.remembered === true);
  rt.returnToTown();
  check('position 없는 귀환 — 앵커가 portal_return 기본점(9.4, 5.5)으로 초기화', near(rt.getReturnAnchor('east_field').x, 9.4) && near(rt.getReturnAnchor('east_field').z, 5.5));
  rt.transitionTo('east_field', 'fromVillage');
  const badPos = rt.returnToTown({ position: { x: 9999, y: 0, z: 0 } });
  check('bounds 밖 position 무시 — 기본 portal_return 앵커 사용 · NaN position 도 무시', badPos.ok && near(rt.getReturnAnchor('east_field').x, 9.4) && near(rt.getReturnAnchor('east_field').z, 5.5) && (rt.transitionTo('east_field', 'portal_return'), rt.returnToTown({ position: { x: NaN, y: 0, z: NaN } }).ok) && near(rt.getReturnAnchor('east_field').x, 9.4));

  /* 던전 → 마을 */
  rt.transitionTo('east_field', 'fromVillage');
  rt.transitionTo('dungeon_ore', 'fromField');
  const dgBack = rt.returnToTown({ via: 'explicit', portalId: 'oreVeinPortal' });
  check('던전(광맥 굴) → 마을 복귀 — village town_portal_return · 앵커 = 광맥 굴 portal_return(11.4, −28.4)', dgBack.ok && dgBack.to.zoneId === 'village' && dgBack.to.spawnTag === 'town_portal_return' && near(rt.getReturnAnchor('dungeon_ore').x, 11.4) && near(rt.getReturnAnchor('dungeon_ore').z, -28.4) && near(rt.getReturnAnchor('dungeon_ore').y, -2.172064948052293));
  const dgRe = rt.reenterLastZone();
  check('reenterLastZone — dungeon_ore portal_return · remembered true · (11.4, −28.4 · yaw 0.7509) 보스 홀 방향', dgRe.ok && dgRe.zone === 'dungeon_ore' && dgRe.to.spawnTag === 'portal_return' && dgRe.to.remembered === true && near(dgRe.to.x, 11.4) && near(dgRe.to.z, -28.4) && near(dgRe.to.yaw, 0.7509));
  check('던전 3종 각각 독립 앵커 — wolf/crypt 기본 portal_return 도 유효', (() => {
    const r = createWorldRouter({ initialZone: 'village' });
    const res = {};
    for (const id of ['dungeon_wolf', 'dungeon_ore', 'dungeon_crypt']) {
      r.transitionTo(id, 'fromField');
      const b = r.returnToTown();
      const reenter = r.reenterLastZone();
      res[id] = b.ok && reenter.ok && reenter.zone === id && reenter.to.spawnTag === 'portal_return' && near(reenter.to.x, ACT1_ZONES[id].spawns.portal_return.x) && near(reenter.to.z, ACT1_ZONES[id].spawns.portal_return.z);
    }
    return res.dungeon_wolf && res.dungeon_ore && res.dungeon_crypt;
  })());

  /* 거절 — 이미 마을 / 귀환 포탈 없는 곳 */
  const rtV = createWorldRouter({ initialZone: 'village' });
  const inTown = rtV.returnToTown();
  rtV.transitionTo('inn', 'fromVillage');
  const inInn = rtV.returnToTown();
  rtV.transitionTo('cabin', 'fromVillage');
  const inCabin = rtV.returnToTown();
  check('returnToTown 거절 — 마을 already_in_town · 여관/오두막 no_return_portal · 상태 불변', !inTown.ok && inTown.reason === 'already_in_town' && !inInn.ok && inInn.reason === 'no_return_portal' && !inCabin.ok && inCabin.reason === 'no_return_portal' && rtV.getZoneId() === 'cabin');
  const rtNoLast = createWorldRouter({ initialZone: 'village' });
  const noLast = rtNoLast.reenterLastZone();
  check('reenterLastZone — 귀환 이력 없으면 no_last_zone 거절', !noLast.ok && noLast.reason === 'no_last_zone');

  /* 실제 archive 상태기계(town_portal_return.js) payload 로 1:1 통합 */
  let st = TPR.createTownPortalReturnState();
  let r = TPR.enterBossSlainLooting(st, { encounterId: 'east-field-return', characterPos: { x: EF.PORTAL.approach.x, y: EF.PORTAL.approach.z }, groundLoot: [], nowMs: 1000 });
  st = r.state;
  r = TPR.openTownPortal(st, { portalId: 'east-field-return-1', characterPos: { x: EF.PORTAL.approach.x, y: EF.PORTAL.approach.z }, entryRadius: EF.PORTAL.entryRadius, durationMs: EF.PORTAL.durationMs, nowMs: 2000 });
  st = r.state;
  const portalPos = st.portal ? st.portal.portalPos : null;
  const openOk = r.ok && portalPos && near(portalPos.x, ACT1_ZONES.east_field.returnPortal.x) && near(portalPos.y, ACT1_ZONES.east_field.returnPortal.z);
  r = TPR.enterTownPortal(st, { characterPos: { x: portalPos.x, y: portalPos.y }, nowMs: 3000 });
  const retInfo = r.returnInfo;
  const rtM = createWorldRouter({ initialZone: 'east_field' });
  const mRes = rtM.returnToTown(retInfo);
  check('archive 상태기계 → 라우터 통합 — openTownPortal 좌표 (9.4, 3.5) = east_field.returnPortal · enterTownPortal returnInfo → returnToTown 성공', openOk && r.ok && retInfo && retInfo.via === 'explicit' && mRes.ok && mRes.zone === 'village' && mRes.to.spawnTag === 'town_portal_return' && mRes.rememberedAnchor.portalId === 'east-field-return-1' && mRes.rememberedAnchor.via === 'explicit' && mRes.rememberedAnchor.source === TOWN_PORTAL_SOURCE && rtM.getVillageReturn().fromZoneId === 'east_field', { retInfo, anchor: mRes.rememberedAnchor });
  check('archive 모듈 무수정 · PHASES.RETURN_TO_TOWN 확인 · 던전 PORTAL phaseOnEnter RETURN_TO_TOWN', ARCHIVE_PORTAL.includes('RETURN_TO_TOWN') && TPR.PHASES.RETURN_TO_TOWN === 'RETURN_TO_TOWN' && DG.PORTAL.wolf_den.phaseOnEnter === 'RETURN_TO_TOWN' && DG.PORTAL.ore_vein.phaseOnEnter === 'RETURN_TO_TOWN' && DG.PORTAL.forgotten_crypt.phaseOnEnter === 'RETURN_TO_TOWN' && DG.PORTAL.wolf_den.to === 'village' && DG.PORTAL.ore_vein.to === 'village' && DG.PORTAL.forgotten_crypt.to === 'village');
  check('던전 PORTAL 좌표 = 라우터 returnPortal 좌표 1:1 (wolf −19.6,−29.8 · ore 11.4,−30.6 · crypt 0,−40.6)', near(DG.PORTAL.wolf_den.x, ACT1_ZONES.dungeon_wolf.returnPortal.x) && near(DG.PORTAL.wolf_den.z, ACT1_ZONES.dungeon_wolf.returnPortal.z) && near(DG.PORTAL.ore_vein.x, ACT1_ZONES.dungeon_ore.returnPortal.x) && near(DG.PORTAL.ore_vein.z, ACT1_ZONES.dungeon_ore.returnPortal.z) && near(DG.PORTAL.forgotten_crypt.x, ACT1_ZONES.dungeon_crypt.returnPortal.x) && near(DG.PORTAL.forgotten_crypt.z, ACT1_ZONES.dungeon_crypt.returnPortal.z));
}

/* ═══════════ I. 세이브/복원 직렬화 + localStorage 안전 ═══════════ */
section('I. 세이브/복원 직렬화 — 라운드트립 · 손상 데이터 → village 폴백 · localStorage 안전');
{
  const rt = createWorldRouter({ initialZone: 'village' });
  rt.transitionTo('east_field', 'fromVillage');
  rt.transitionTo('dungeon_wolf', 'fromField');
  rt.setTimeOfDay('night');
  rt.setBossMusic(true);
  rt.returnToTown({ position: { x: 0.2, y: -0.0094, z: 12.5, yaw: 3.14 }, via: 'explicit', portalId: 'wolfDenPortal' });
  rt.transitionTo('village', 'default');
  rt.transitionTo('east_field', 'portal_return');

  const ser = rt.serializeState();
  const json = JSON.stringify(ser);
  check('serializeState — v 1 · module · zoneId · spawnTag · x/y/z/yaw · visited · returnAnchors · villageReturn · lastTransition', ser.v === 1 && ser.module === 'act1_world_router' && ser.zoneId === 'east_field' && ser.spawnTag === 'portal_return' && typeof ser.x === 'number' && ser.timeOfDay === 'night' && ser.visited.dungeon_wolf === true && ser.returnAnchors.dungeon_wolf && ser.villageReturn && ser.villageReturn.fromZoneId === 'dungeon_wolf' && ser.lastTransition && ser.lastTransition.to === 'east_field');
  const rt2 = createWorldRouter({ initialZone: 'inn' });
  const hy = rt2.hydrateState(json);
  check('hydrateState(JSON) — ok · 라운드트립 동일 상태 · timeOfDay/bossMusic/anchors/villageReturn 보존', hy.ok && hy.fallback === false && JSON.stringify(rt2.serializeState()) === json && rt2.getZoneId() === 'east_field' && rt2.getTimeOfDay() === 'night' && rt2.getState().returnAnchors.dungeon_wolf.portalId === 'wolfDenPortal' && rt2.getVillageReturn().fromZoneId === 'dungeon_wolf', hy);

  const r3 = createWorldRouter({ initialZone: 'village' });
  r3.transitionTo('east_field', 'fromVillage');
  r3.transitionTo('dungeon_ore', 'fromField');
  // 중간 지점 좌표를 가진 저장본
  const mid = r3.serializeState(); mid.x = 12.5; mid.z = -14.0; mid.y = -2.18; mid.yaw = 0.75;
  const r4 = createWorldRouter({ initialZone: 'village' });
  const hMid = r4.hydrateState(JSON.stringify(mid));
  check('hydrate 중간 좌표 보존 — bounds 안이면 저장 좌표 그대로 복원(던전 ore 12.5, −14)', hMid.ok && hMid.fallback === false && near(r4.getPosition().x, 12.5) && near(r4.getPosition().z, -14.0) && near(r4.getPosition().y, -2.18) && near(r4.getPosition().yaw, 0.75));

  /* 손상 입력 방어 — 깨진 JSON / 알 수 없는 존 / 버전 불일치 / 배열 / null / 빈 문자열 */
  const cases = [
    ['{not json', 'invalid_json'],
    ['', 'empty'],
    ['   ', 'empty'],
    [JSON.stringify({ v: 1, zoneId: 'atlantis' }), 'unknown_zone'],
    [JSON.stringify({ v: 99, zoneId: 'village' }), 'version_mismatch'],
    [JSON.stringify({ v: 1 }), 'unknown_zone'],
    [JSON.stringify({ zoneId: 'village' }), 'version_mismatch'],
    ['[]', 'invalid_state'],
    ['null', 'invalid_state'],
    ['42', 'invalid_state']
  ];
  check('손상 데이터 방어 — 10종 모두 예외 없이 village 폴백(zoneId village · ok false · fallback true)', cases.every(([raw, reason]) => {
    const r = createWorldRouter({ initialZone: 'inn' });
    const h = r.hydrateState(raw);
    return h.ok === false && h.fallback === true && h.reason === reason && r.getZoneId() === 'village' && r.getSpawnTag() === 'default' && near(r.getPosition().x, 0) && near(r.getPosition().z, 4.2);
  }), cases.map(([raw]) => { const h = createWorldRouter({ initialZone: 'inn' }).hydrateState(raw); return { raw: raw.slice(0, 18), reason: h.reason, zone: h.zoneId }; }));
  check('hydrate 무예외 fuzz — 숫자·불리언·함수·중첩 객체·긴 문자열에도 throw 0', (() => {
    const fuzz = [0, 1, true, false, {}, { v: 1 }, { v: 1, zoneId: 5 }, { v: 1, zoneId: 'village', spawnTag: [] }, { v: 1, zoneId: 'village', x: 'NaN', z: Infinity }, { v: 1, zoneId: 'inn', x: 1e308, z: -1e308, yaw: 1e12 }, { v: 1, zoneId: 'east_field', visited: 'x', returnAnchors: 5, villageReturn: { fromZoneId: 'nope' } }, JSON.stringify({ v: 1, zoneId: 'east_field', spawnTag: 'fromVillage', x: 4.2, z: 1.5, yaw: 7.85 }), 'x'.repeat(500)];
    for (const f of fuzz) {
      try { const r = createWorldRouter(); const h = r.hydrateState(f); if (!h || typeof h.ok !== 'boolean' || !getZone(r.getZoneId())) return false; } catch (e) { return false; }
    }
    return true;
  })());

  const r5 = createWorldRouter({ initialZone: 'village' });
  r5.transitionTo('village', 'default');
  const s5 = r5.serializeState(); s5.spawnTag = 'no_such_spot'; s5.x = 0; s5.z = 4.2; s5.yaw = 3.14;
  const r5b = createWorldRouter();
  const h5 = r5b.hydrateState(JSON.stringify(s5));
  check('알 수 없는 스폰 태그 — default 로 정규화 · ok true · fallback true · reason unknown_spawn_tag · 존은 유지', h5.ok === true && h5.fallback === true && h5.reason === 'unknown_spawn_tag' && r5b.getSpawnTag() === 'default' && r5b.getZoneId() === 'village');
  const s6 = r5.serializeState(); s6.x = 9999; s6.z = 9999;
  const r6 = createWorldRouter();
  const h6 = r6.hydrateState(JSON.stringify(s6));
  check('경계 밖 좌표 — 존은 유지 · default 스폰으로 되돌림 · ok false · fallback true · reason position_out_of_bounds', h6.ok === false && h6.fallback === true && h6.reason === 'position_out_of_bounds' && r6.getZoneId() === 'village' && near(r6.getPosition().x, 0) && near(r6.getPosition().z, 4.2) && h6.warnings.includes('position_out_of_bounds'));
  const s7 = ser; // y·yaw 누락
  const s7b = Object.assign({}, s7, { y: undefined, yaw: undefined }); delete s7b.y; delete s7b.yaw;
  const r7 = createWorldRouter();
  const h7 = r7.hydrateState(JSON.stringify(s7b));
  check('y·yaw 누락 — y·yaw 만 스폰 표에서 보정 · 경고 기록', h7.ok === true && h7.warnings.includes('y_fallback') && h7.warnings.includes('yaw_fallback') && Number.isFinite(r7.getPosition().y) && Number.isFinite(r7.getPosition().yaw));

  /* 사본 독립성 */
  const snap = rt.getState(); snap.zoneId = 'cabin'; snap.visited.hack = true;
  const anchorCopy = rt.getReturnAnchor('dungeon_wolf'); anchorCopy.x = -1;
  check('상태 사본 독립 — getState/getReturnAnchor 변조가 라우터 내부 상태에 영향 0', rt.getZoneId() === 'east_field' && rt.getState().visited.hack === undefined && rt.getReturnAnchor('dungeon_wolf').x !== -1);

  /* localStorage mock — 정상 · 읽기/쓰기 예외 · 손상 값 · 빈 값 · 저장소 없음 */
  const store = new Map();
  const mock = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); } };
  const rw = createWorldRouter({ initialZone: 'village', storage: mock });
  rw.transitionTo('east_field', 'fromVillage');
  rw.transitionTo('inn', 'fromVillage');
  const saved = rw.save();
  const rw2 = createWorldRouter({ initialZone: 'cabin', storage: mock });
  const loaded = rw2.load();
  check('localStorage mock — save ok · 새 라우터 load 로 동일 상태 복원(zone inn · fromVillage)', saved.ok && saved.key === STORAGE_KEY && loaded.ok && loaded.fallback === false && rw2.getZoneId() === 'inn' && rw2.getSpawnTag() === 'fromVillage' && JSON.stringify(rw2.serializeState()) === JSON.stringify(rw.serializeState()));
  const throwing = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('quota'); } };
  const rt_ = createWorldRouter({ initialZone: 'village', storage: throwing });
  const sErr = rt_.save();
  const lErr = rt_.load();
  check('localStorage 예외 — save storage_write_failed · load storage_read_failed · throw 0 · 상태 불변', sErr.ok === false && sErr.reason === 'storage_write_failed' && lErr.ok === false && lErr.reason === 'storage_read_failed' && rt_.getZoneId() === 'village');
  store.set(STORAGE_KEY, '{{{corrupt');
  const rcor = createWorldRouter({ initialZone: 'inn', storage: mock });
  const lcor = rcor.load();
  check('localStorage 손상 값 — load → village 폴백 · ok false · fallback true', lcor.ok === false && lcor.fallback === true && lcor.reason === 'invalid_json' && rcor.getZoneId() === 'village');
  store.set(STORAGE_KEY, JSON.stringify({ v: 1, zoneId: 'parallel_universe' }));
  const runk = createWorldRouter({ initialZone: 'inn', storage: mock });
  const lunk = runk.load();
  check('localStorage 알 수 없는 존 ID — village 폴백', lunk.ok === false && lunk.reason === 'unknown_zone' && lunk.fallback === true && runk.getZoneId() === 'village');
  store.delete(STORAGE_KEY);
  const rempty = createWorldRouter({ initialZone: 'village', storage: mock });
  const lempty = rempty.load();
  check('localStorage 빈 값 — reason empty · 상태 불변', lempty.ok === false && lempty.reason === 'empty' && rempty.getZoneId() === 'village');
  const rnostore = createWorldRouter({ initialZone: 'village' });
  const lno = rnostore.save(null);
  check('저장소 없음(헤드리스 globalThis.localStorage undefined) — no_storage · throw 0', lno.ok === false && lno.reason === 'no_storage');

  /* reset */
  const rz = createWorldRouter({ initialZone: 'village' });
  rz.transitionTo('dungeon_crypt', 'fromField');
  const rres = rz.reset('village', 'fromCabin');
  check('reset — village · fromCabin 으로 초기화', rres.ok && rz.getZoneId() === 'village' && rz.getSpawnTag() === 'fromCabin' && near(rz.getPosition().x, -19.3) && near(rz.getPosition().z, 16));
}

/* ═══════════ J. 소스 위생 · 격리 ═══════════ */
section('J. 소스 위생 · 격리 — 라우터 순수 모듈 (THREE·DOM 0) · act1.html 실연결')
{
  check('THREE 의존 0 — import 문 0줄 · three 미언급(import)', !/^\s*import\s/m.test(SRC) && !SRC.includes("from 'three'") && !SRC.includes('three.module'));
  check('외부 URL 0 — http/https 링크 없음', !/https?:\/\//i.test(SRC));
  check('Math.random 0', !SRC.includes('Math.random('));
  check('DOM(window/document) 직접 접근 0 — 유일한 전역 접근은 try/catch 감싼 localStorage·guarded window', !/\bdocument\./.test(SRC) && !/[^.]\bwindow\.(?!===)/.test(SRC.replace('globalThis.window === globalThis', '')) && SRC.includes('globalThis.window === globalThis') && SRC.includes('function defaultStorageRef'));
  check('localStorage — try/catch 가드 + 저장소 주입 가능(storage 옵션)', SRC.includes('storage_read_failed') && SRC.includes('storage_write_failed') && SRC.includes('function usableStorage') && SRC.includes('fixedStorage'));
  check('JSON.parse — try/catch 로 invalid_json 방어 · 직렬화는 순수 객체(JSON 라운드트립 항등)', SRC.includes("reason = 'invalid_json'") && !SRC.includes('new Date(') && (() => { const s = createWorldRouter().serializeState(); return JSON.stringify(JSON.parse(JSON.stringify(s))) === JSON.stringify(s); })());
  check('act1.html 라우터 실연결(2026-12-26 1막 본편 개통) — act1_world_router 동적 import · combat.js v=8 · 새 3D 레이어/전환 페이드/낡은 쪽지 DOM', HTML.includes('a1East3D') && HTML.includes('a1Zone3D') && HTML.includes('a1TravelFade') && HTML.includes('a1NotePop') && COMBAT.includes("import('./act1_world_router.js") && COMBAT.includes("import('./act1_well_secret_darkengine.js") && HTML.includes('./src/act1/act1_combat.js?v=8'));
  check('우물 지하 비밀 수로 모듈 — 사다리·비밀 계단·보물상자·낡은 쪽지·깊은 철문 5상호작용 · 3스폰 · cullForCamera', WELLSRC.includes("MODULE_ID = 'act1_well_secret_darkengine'") && ['wellLadder', 'innStairs', 'ironDoor', 'secretChest', 'oldNote'].every((k) => WELLSRC.includes(k)) && WELLSRC.includes('function cullForCamera'));
  check('신규 파일 3개 실존 — src/act1/act1_world_router.js · src/act1/act1_well_secret_darkengine.js · qa/test_act1_world_router.mjs', exists('src/act1/act1_world_router.js') && exists('src/act1/act1_well_secret_darkengine.js') && exists('qa/test_act1_world_router.mjs'));
  check('모듈 헤더 — 전환 6단계 주석 · 전체 지도 v4 방위 계약 주석 · town_portal_return 명시', SRC.includes('① 페이드 아웃 훅') && SRC.includes('전체 지도 v4') && SRC.includes('town_portal_return') && SRC.includes('평화 구역') && SRC.includes('안전지대'));
  check('기존 기준표 모듈 무수정 확인 — 모듈 export 시그니처 그대로(SPAWNS · ANCHORS · PORTAL · DUNGEON_META)', typeof H.SPAWNS.cabinDoor === 'object' && typeof H.VILLAGE_SAFE_ZONE.contains === 'function' && typeof EF.SPAWNS.fromTown === 'object' && typeof EF.PORTAL.approach === 'object' && typeof INN.REST_ZONE === 'object' && typeof DG.PORTAL.wolf_den === 'object' && typeof CB.ANCHORS.spawn === 'object' && typeof CH.ANCHORS.spawn === 'object');
}

/* ═══════════ K. BGM · config 단일 기준표 텍스트 대조 ═══════════ */
section('K. BGM · config 단일 기준표 텍스트 대조');
{
  check('act1_audio.js — BGM 10곡(파일명 8 + 프로시저럴 2) 라벨이 라우터 BGM 표와 1:1', BGM_TRACKS.every((t) => (BGM[t].procedural ? AUDIO.includes("'" + t + "':") : AUDIO.includes("file: '" + BGM[t].file + "'")) && AUDIO.includes("label: '" + BGM[t].label + "'")));
  check('act1_audio.js — CROSSFADE_SEC 1.4 = CROSSFADE_MS 1400/1000', /CROSSFADE_SEC:\s*1\.4\b/.test(AUDIO) && CROSSFADE_MS === 1400);
  check('act1_audio.js — resolveTrack 규약과 동일(cabin·chief·village→village/village-night · inn→inn · field→field)', AUDIO.includes("if (zone === 'cabin' || zone === 'chief' || zone === 'village') return A.timeOfDay() === 'night' ? 'village-night' : 'village';") && AUDIO.includes("if (zone === 'inn') return 'inn';") && AUDIO.includes("if (zone === 'field' || zone === 'east' || zone === 'north' || zone === 'homestead') return 'field';"));
  check('act1_config.js — WORLD.cabin wake/chestReturn · CHIEF_HOUSE.exit 원문과 라우터 값 일치', !!CFG_WAKE && !!CFG_CHEST_RETURN && !!CFG_CHIEF_EXIT && CFG.includes('wake: { x: 1.20, z: 0.00, yaw: -1.94 }') && CFG.includes('chestReturn: { x: -0.88, z: -0.42, yaw: 2.476 }') && CFG.includes('exit: { x: 1.86, z: -10.19, yaw: -0.134 }'));
  check('act1_config.js — WORLD.cabin.spawn = CB.ANCHORS.spawn · WORLD.plaza = (0, 0.5)', /cabin:\s*\{[\s\S]*?spawn:\s*\{\s*x:\s*-0\.25,\s*z:\s*1\.55,\s*yaw:\s*Math\.PI\s*\}/.test(CFG) && /plaza:\s*\{\s*x:\s*0,\s*z:\s*0\.5\s*\}/.test(CFG));
}

/* ═══════════ 결과 ═══════════ */
console.log('\n════════════════════════════════════');
console.log(`act1_world_router QA: ${pass} PASS / ${fail} FAIL (total ${pass + fail})`);
if (fail > 0) { console.log('실패 목록:'); failures.forEach((f) => console.log(' - ' + f)); }
process.exit(fail > 0 ? 1 : 0);
