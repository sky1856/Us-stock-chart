// test_dungeons_darkengine.mjs — 1막 비정형 던전 3종 다크엔진 3D 모듈 Node 계약·동작·수명주기 테스트
// 실행: node --experimental-default-type=module medieval-guild/qa/test_dungeons_darkengine.mjs
//       (또는 medieval-guild 폴더에서 node --experimental-default-type=module qa/test_dungeons_darkengine.mjs)
//
// 검증 경계 (헤드리스 — WebGL 렌더러·DOM 없이 실제 Three.js r169 씬 그래프):
//  A. 모듈·API 계약: DUNGEON_IDS 3종 · DUNGEON_META · CAMERA_PRESETS/PRESET_IDS · SPAWNS · PORTAL · COLLISION ·
//     createDungeonScene(dungeonId, opts) → { group, update, dispose, cullForCamera, spawnPoint, bossAnchor, portal, portalZone,
//     interactables, collision, presets, getHeight, defeatBoss, activatePortal, returnToTown, interact, getState, getStats }
//  B. 높이 함수 — wolf_den 계단식 바위 턱 + 지하 개울 trough / ore_vein 경사 갱도·보스 방 -2.2 / forgotten_crypt 2단 제단
//  C. 비정형 충돌 — 비정형 외곽 shapes · 원형 장애물 · 턱 단차 규칙 · 불량 좌표 거부 · 스폰→보스 도보 경로 연속성
//  D. 씬 내용(던전별 명소 구조물 존재): 암반 셸 · 채광 구멍 햇살 · 개울 · 뿌리 아치 · 뼈 · 모닥불 · 목재 지지대 ·
//     광차 레일·광차 · 등롱 · 푸른 마석 광맥 · 고딕 기둥/첨두 아치 · 철창 게이트 · 천장 격자 · 십자 제단 · 별 하늘
//  E. 귀환 포탈 규칙: 보스 격파 전 폐쇄 → defeatBoss() → 포탈 개방 → returnToTown() to:'village'·phase 'RETURN_TO_TOWN'
//     · 콜백 · interact() · activatePortal 규칙
//  F. update(dt,t): 셰이더 uTime 진행 · dt 클램프 · 시드 결정성 · 지오메트리 유한(NaN 없음)
//  G. cullForCamera: 밖(남동) → 남·동 사분면 숨김 / 안 → 4면 전부 표시
//  H. dispose 수명주기 + 소스 위생(Math.random·EffectComposer·Bloom·HalfFloat·외부 URL 0) + 미리보기 HTML 계약
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import * as THREE from '../vendor/three/three.module.min.js';
import {
  createDungeonScene, DUNGEON_IDS, DUNGEON_META, CAMERA_PRESETS, PRESET_IDS, SPAWNS, PORTAL, COLLISION, INTERACTABLES, LEVERS, CHESTS,
  getHeight as getHeightExport, heightWolfDen, heightOreVein, heightCrypt, WOLF_SHAPES, WOLF_OBSTACLES, CRYPT, ORE,
  WOLF, MODULE_ID, MODULE_VERSION, DEFAULT_SEED, clamp, mulberry32,
  DUNGEON_GLB, DUNGEON_GLB_KEYS, DUNGEON_GLB_BY_DUNGEON, DUNGEON_GLB_SPOTS
} from '../src/act1/act1_dungeons_darkengine.js';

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
const src = read('src/act1/act1_dungeons_darkengine.js');
const preview = read('dungeons-preview.html');
const stripComments = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"])\/\/[^\n]*/g, '$1');
const srcCode = stripComments(src);
const previewCode = stripComments(preview);
check('MODULE_ID', MODULE_ID === 'act1_dungeons_darkengine');
check('MODULE_VERSION', typeof MODULE_VERSION === 'string' && MODULE_VERSION.length > 0);
check('DEFAULT_SEED 정수', Number.isInteger(DEFAULT_SEED));
check('DUNGEON_IDS 3종', DUNGEON_IDS.length === 3 && ['wolf_den', 'ore_vein', 'forgotten_crypt'].every(k => DUNGEON_IDS.includes(k)));
check('DUNGEON_META 한글 이름·보스', DUNGEON_META.wolf_den.name === '버려진 늑대 굴' && DUNGEON_META.ore_vein.name === '숨겨진 광맥 굴' && DUNGEON_META.forgotten_crypt.name === '잊혀진 지하 묘지'
  && DUNGEON_META.wolf_den.boss.name === '잿빛 송곳니' && DUNGEON_META.ore_vein.boss.name === '녹슨 곡괭이 거인' && DUNGEON_META.forgotten_crypt.boss.name === '묘지의 수호기사');
for (const id of DUNGEON_IDS) {
  check(id + ' 프리셋 5종(v2)', PRESET_IDS[id].length === 5 && PRESET_IDS[id].includes('overview') && PRESET_IDS[id].includes('boss') && PRESET_IDS[id].includes('hidden'));
  check(id + ' CAMERA_PRESETS 키 일치', PRESET_IDS[id].every(k => CAMERA_PRESETS[id][k] && Number.isFinite(CAMERA_PRESETS[id][k].theta) && Number.isFinite(CAMERA_PRESETS[id][k].dist) && Array.isArray(CAMERA_PRESETS[id][k].target) && typeof CAMERA_PRESETS[id][k].label === 'string'));
  check(id + ' SPAWNS.spawn/boss 유한', Number.isFinite(SPAWNS[id].spawn.x) && Number.isFinite(SPAWNS[id].spawn.z) && Number.isFinite(SPAWNS[id].spawn.y) && Number.isFinite(SPAWNS[id].boss.x) && Number.isFinite(SPAWNS[id].boss.z));
  const P = PORTAL[id];
  check(id + ' PORTAL 푸른 타운 포탈 규격', P.color === 'blue' && P.entryRadius === 1.5 && P.to === 'village' && P.zone === 'hometown' && P.action === 'return_to_town' && P.phaseOnEnter === 'RETURN_TO_TOWN' && P.requiresBossDefeat === true && Number.isFinite(P.x) && Number.isFinite(P.z));
  check(id + ' COLLISION shapes/circles/isBlocked', Array.isArray(COLLISION[id].shapes) && COLLISION[id].shapes.length >= 3 && Array.isArray(COLLISION[id].circles) && COLLISION[id].circles.length >= 6 && typeof COLLISION[id].isBlocked === 'function');
  check(id + ' INTERACTABLES portal/boss 포함', INTERACTABLES[id].some(o => o.id === 'returnPortal' && o.action === 'return_to_town') && INTERACTABLES[id].some(o => o.id === 'boss' && o.action === 'boss_arena'));
}

const scenes = {};
let bossCalls = [], returnCalls = [];
for (const id of DUNGEON_IDS) {
  const sc = new THREE.Scene();
  const d = createDungeonScene(THREE, id, {
    seed: DEFAULT_SEED, shadows: true,
    onBossDefeat: (r) => { bossCalls.push({ id, r }); return { ok: true }; },
    onReturn: (r) => { returnCalls.push({ id, r }); return { ok: true }; }
  });
  scenes[id] = d;
  sc.add(d.group);

  check(id + ' group 이름', d.group.name === 'DarkEngineDungeon:' + id && d.group.isGroup);
  check(id + ' API update/dispose/cull', typeof d.update === 'function' && typeof d.dispose === 'function' && typeof d.cullForCamera === 'function');
  check(id + ' API spawnPoint/bossAnchor', d.spawnPoint === SPAWNS[id].spawn && d.bossAnchor === SPAWNS[id].boss && Number.isFinite(d.spawnPoint.y));
  check(id + ' API portal/portalZone', d.portal === PORTAL[id] && d.portalZone.radius === 1.5 && d.portalZone.color === 'blue' && d.portalZone.requiresBossDefeat === true && near(d.portalZone.x, PORTAL[id].x) && near(d.portalZone.z, PORTAL[id].z));
  check(id + ' API collision/presets', d.collision === COLLISION[id] && d.presets === CAMERA_PRESETS[id] && Array.isArray(d.presetIds) && d.presetIds.length === 5);
  check(id + ' API getHeight/defeatBoss/returnToTown/interact', typeof d.getHeight === 'function' && typeof d.defeatBoss === 'function' && typeof d.returnToTown === 'function' && typeof d.activatePortal === 'function' && typeof d.interact === 'function');
  check(id + ' getHeight = 모듈 export', near(d.getHeight(SPAWNS[id].spawn.x, SPAWNS[id].spawn.z), getHeightExport(SPAWNS[id].spawn.x, SPAWNS[id].spawn.z, id), 1e-9) && d.getHeight === d.getHeight);
  check(id + ' 스폰·보스 좌표 충돌 없음(r 0.3)', d.collision.isBlocked(d.spawnPoint.x, d.spawnPoint.z, 0.3, d.spawnPoint.y) === null && d.collision.isBlocked(d.bossAnchor.x, d.bossAnchor.z, 0.3, d.bossAnchor.y) === null,
    [d.collision.isBlocked(d.spawnPoint.x, d.spawnPoint.z, 0.3, d.spawnPoint.y), d.collision.isBlocked(d.bossAnchor.x, d.bossAnchor.z, 0.3, d.bossAnchor.y)]);

  const st = d.getStats();
  check(id + ' getStats 메시·삼각형·조명', st.meshes >= 20 && st.triangles >= 15000 && st.lights >= 4 && st.lights <= 10 && st.textures >= 12, st);

  /* ── D. 씬 내용물 — 이름·재질 기반 ── */
  const names = [], mats = new Set(), geos = [];
  d.group.traverse(o => {
    if (o.name) names.push(o.name);
    if (o.material && o.material.name) mats.add(o.material.name);
    if (o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position) geos.push(o.geometry);
  });
  const hasName = (n) => names.some(x => x.includes(n));
  check(id + ' 귀환 포탈 그룹·표시등', hasName('ReturnPortal') && hasName('BossMarkerRing'));
  check(id + ' 사분면 암반 셸 4면', hasName('shellQ0') && hasName('shellQ1') && hasName('shellQ2') && hasName('shellQ3'));
  check(id + ' 3겹 화염 셰이더', (() => { let n = 0; d.group.traverse(o => { if (o.isMesh && o.material && o.material.isShaderMaterial && o.material.fragmentShader && o.material.fragmentShader.indexOf('uCore') >= 0) n++; }); return n >= 3; })());
  check(id + ' 빛줄기 빔 셰이더', (() => { let n = 0; d.group.traverse(o => { if (o.isMesh && o.material && o.material.isShaderMaterial && o.material.uniforms && o.material.uniforms.uOpacity) n++; }); return n >= 1; })());
  check(id + ' 포탈 소용돌이 셰이더', (() => { let n = 0; d.group.traverse(o => { if (o.isMesh && o.material && o.material.isShaderMaterial && o.material.uniforms && o.material.uniforms.uActive) n++; }); return n === 1; })());
  check(id + ' Procedural PBR DataTexture', st.textures >= 12 && [...mats].some(m => m === 'rockA' || m === 'cryptFloor' || m === 'oreRock'));

  if (id === 'wolf_den') {
    check('wolf_den 개울 수면 메시', hasName('UndergroundStream'));
    check('wolf_den 하늘 채광 구멍 원판', hasName('SkylightDisc'));
    check('wolf_den 지하 개울 물 재질·바위 턱 이끼', mats.has('water') && mats.has('moss') && mats.has('bark') && mats.has('bone') && mats.has('shelfRock'));
    check('wolf_den 모닥불·뿌리·종유석·뼈 소품', mats.has('ember') && mats.has('char') && mats.has('bark') && mats.has('boneDark'));
    check('wolf_den 보스 붉은 눈·고리 재질', mats.has('eyeGlow') && mats.has('bossRing'));
  }
  if (id === 'ore_vein') {
    check('ore_vein 갱도 목재·녹슨 쇠·판재', mats.has('timber') && mats.has('rust') && mats.has('planks') && mats.has('timberDark'));
    check('ore_vein 푸른 마석·광석 재질', mats.has('crystalBlue') && mats.has('crystalPale') && mats.has('oreGold') && mats.has('oreIron') && mats.has('oreRock'));
    check('ore_vein 등롱·유리·물웅덩이', mats.has('glassWarm') && mats.has('puddle') && st.sprites >= 12);
    check('ore_vein 곡선 레일·광차(녹슨 쇠 병합 메시)', (() => { let n = 0; d.group.traverse(o => { if (o.isMesh && o.material && o.material.name === 'rust' && o.geometry && o.geometry.attributes.position.count >= 3000) n++; }); return n >= 1; })());
  }
  if (id === 'forgotten_crypt') {
    check('crypt 판석·성벽·조각석·문장 천', mats.has('cryptFloor') && mats.has('block') && mats.has('dressed') && mats.has('dressedPale') && mats.has('banner'));
    check('crypt 철창(포트컬리스)·철창 격자', mats.has('ironbar') && mats.has('ironDark'));
    check('crypt 밤하늘 원판 2개(회랑 격자 + 아프스 오쿨루스)', names.filter(n => n === 'NightSkyDisc').length === 2);
    check('crypt 석관·촛불·십자 제단', mats.has('sarcophagus') && mats.has('sarcophagusDark') && mats.has('candleWax'));
    check('crypt 고딕 첨두 아치 리브(조각석 메시 삼각형 다수)', (() => { let tris = 0; d.group.traverse(o => { if (o.isMesh && o.material && /^dressed/.test(o.material.name) && o.geometry && o.geometry.attributes.position) { const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; } }); return tris >= 6000; })());
  }

  /* ── F. 지오메트리 유한성 ── */
  let bad = 0, sampled = 0;
  for (const g of geos) {
    const p = g.attributes.position;
    const step = Math.max(1, Math.floor(p.count / 240));
    for (let i = 0; i < p.count; i += step) {
      sampled++;
      if (!Number.isFinite(p.getX(i)) || !Number.isFinite(p.getY(i)) || !Number.isFinite(p.getZ(i))) bad++;
    }
  }
  check(id + ' 지오메트리 유한(샘플 ' + sampled + ')', bad === 0, bad);

  /* ── G. cullForCamera ── */
  const wallQ = () => d.group.children.filter(c => /^WallQ[0-3]$/.test(c.name)).map(c => c.visible);
  d.cullForCamera(new THREE.Vector3(12, 16, 20)); // 남동쪽 밖
  check(id + ' cullForCamera 밖(남동) → 남(2)·동(1) 숨김 · 북(0)·서(3) 표시', JSON.stringify(wallQ()) === JSON.stringify([true, false, false, true]), wallQ());
  d.cullForCamera(new THREE.Vector3(SPAWNS[id].spawn.x, 1.6, SPAWNS[id].spawn.z)); // 안
  check(id + ' cullForCamera 안 → 4면 전부 표시', JSON.stringify(wallQ()) === JSON.stringify([true, true, true, true]), wallQ());
  d.cullForCamera(scenes[id].group); // Vector3 아님(포지션 없음) → 무시, 크래시 없음
  d.cullForCamera(null);

  /* ── E. 귀환 포탈 규칙 ── */
  check(id + ' 초기 상태 미격파·포탈 닫힘', d.getState().bossDefeated === false && d.getState().portalActive === false);
  const early = d.returnToTown();
  check(id + ' 보스 격파 전 returnToTown 거부', early.ok === false && early.reason === 'boss_not_defeated', early);
  const ap0 = d.activatePortal();
  check(id + ' 보스 격파 전 activatePortal 거부', ap0.ok === false && ap0.reason === 'boss_not_defeated', ap0);
  const it0 = d.interact('returnPortal');
  check(id + ' interact(returnPortal) 격파 전 거부', it0 && it0.ok === false);
  const df = d.defeatBoss();
  check(id + ' defeatBoss 성공·보상·포탈 개방', df.ok === true && df.defeated === true && df.reward && df.reward.tier === 'unique' && df.portal.active === true && d.getState().bossDefeated === true && d.getState().portalActive === true);
  check(id + ' onBossDefeat 콜백', bossCalls.length > 0 && bossCalls[bossCalls.length - 1].id === id && bossCalls[bossCalls.length - 1].r.ok === true);
  const df2 = d.defeatBoss();
  check(id + ' defeatBoss 멱등', df2.ok === true && df2.already === true);
  const itBoss = d.interact('boss');
  check(id + ' interact(boss) → 격파 결과', itBoss && itBoss.ok === true && itBoss.defeated === true);
  const rt = d.interact('returnPortal');
  check(id + ' interact(returnPortal) → 마을 복귀', rt && rt.ok === true && rt.to === 'village' && rt.zone === 'hometown' && rt.phase === 'RETURN_TO_TOWN' && rt.color === 'blue' && rt.via === 'portal' && rt.returnCount === 1, rt);
  check(id + ' onReturn 콜백', returnCalls.length > 0 && returnCalls[returnCalls.length - 1].id === id && returnCalls[returnCalls.length - 1].r.to === 'village');
  const rt2 = d.returnToTown({ via: 'walk_in' });
  check(id + ' returnToTown 재진입 via 유지·카운트', rt2.ok === true && rt2.via === 'walk_in' && rt2.returnCount === 2);
  check(id + ' activatePortal 격파 후 성공', d.activatePortal().ok === true);
  check(id + ' 알 수 없는 interact → null', d.interact('nope') === null);
}

/* ── A2. 광맥 굴 보스 기본 프리셋 — 나무 지지대 빔이 곡괭이 거인 정면을 가리지 않는 클린 정면 각도 (2026-12-26 잔여 수정) ── */
{
  const P = CAMERA_PRESETS.ore_vein.boss, B = SPAWNS.ore_vein.boss;
  const cp = Math.cos(P.phi), hx = P.dist * cp * Math.sin(P.theta), hz = P.dist * cp * Math.cos(P.theta);
  const camX = P.target[0] + hx, camZ = P.target[2] + hz;
  const ex = (camX - 14.5) / 7.6, ez = (camZ + 27.0) / 6.8;   // 보스 홀 C5 타원(14.5,-27 · rx 7.6 · rz 6.8)
  check('ore_vein.boss 프리셋 카메라가 보스 홀(14.5,-27 타원) 안 · 거인 앞쪽(+Z) 정면', ex * ex + ez * ez < 1 && camZ > B.z && Math.abs(camX - B.x) < 2.5 && P.theta < 0 && P.theta > -0.7,
    { cam: [camX.toFixed(2), camZ.toFixed(2)], ellipse: +(ex * ex + ez * ez).toFixed(3), theta: P.theta });
  /* 보스 홀 나무 지지대 2개(17.6,-23.2)-(16.2,-23.9) · (10.4,-24.4)-(11.2,-25.6) — 카메라→거인 사이에 들어와 화면을 가리는가 */
  const frames = [[[17.6, -23.2], [16.2, -23.9]], [[10.4, -24.4], [11.2, -25.6]]];
  const ax = B.x - camX, az = B.z - camZ, aLen = Math.hypot(ax, az), ux = ax / aLen, uz = az / aLen;
  let blocked = [];
  for (const seg of frames) for (let k = 0; k <= 4; k++) {
    const px = seg[0][0] + (seg[1][0] - seg[0][0]) * k / 4, pz = seg[0][1] + (seg[1][1] - seg[0][1]) * k / 4;
    const vx = px - camX, vz = pz - camZ, vl = Math.hypot(vx, vz);
    if (vl >= aLen - 0.1) continue;                        // 거인보다 뒤 → 가림 아님
    const ang = Math.acos(Math.max(-1, Math.min(1, (vx * ux + vz * uz) / vl))) * 180 / Math.PI;
    if (ang < 16) blocked.push({ px: +px.toFixed(1), pz: +pz.toFixed(1), ang: +ang.toFixed(1), d: +vl.toFixed(2) });
  }
  check('ore_vein.boss — 지지대 빔이 거인 정면(±16° 각폭)을 가리지 않음(가림 0)', blocked.length === 0 && aLen > 4.0, { blocked, dist: +aLen.toFixed(2) });
  check('ore_vein.boss — 거인 머리까지 시야에 들어오는 높이(목표 y -0.45 · 카메라 y 0 이상 1.2 미만)', P.target[1] >= -0.8 && P.target[1] <= 0.2 && (B.y + P.dist * Math.sin(P.phi)) > B.y && P.fov >= 64 && P.fov <= 72,
    { targetY: P.target[1], camY: +(B.y + P.dist * Math.sin(P.phi)).toFixed(2), fov: P.fov });
}

/* ── B. 높이 함수 ── */
{
  // wolf_den
  const s = WOLF.shelf;
  check('wolf 바위 턱 꼭대기 ≈ 0.95', Math.abs(heightWolfDen(s.cx, s.cz) - s.top) < 0.09, heightWolfDen(s.cx, s.cz));
  check('wolf 턱 밖 바닥 ≈ 0', Math.abs(heightWolfDen(-6.5, 4.5)) < 0.09, heightWolfDen(-6.5, 4.5));
  // 턱 경사면(남쪽 0.99 방향) 하강 단조
  const uz = 0.99, ux = 0.12, dl = Math.hypot(ux, uz); const k = Math.sqrt((ux / dl / s.rx) ** 2 + (uz / dl / s.rz) ** 2);
  const hs = []; for (let i = 0; i <= 10; i++) { const u = 0.78 + i * 0.024; const t = u / k; hs.push(heightWolfDen(s.cx + ux / dl * t, s.cz + uz / dl * t)); }
  let mono = true; for (let i = 1; i < hs.length; i++) if (hs[i] > hs[i - 1] + 1e-9) mono = false;
  check('wolf 턱 경사면 아래로 단조 감소', mono && hs[0] > 0.8 && hs[hs.length - 1] < 0.15, hs.map(v => +v.toFixed(2)));
  // 지하 개울 trough
  const sm = heightWolfDen(4.9, 1.4);
  check('wolf 개울 중심 파임(-0.5 미만)', sm < -0.4, sm);
  check('wolf 개울 밖(동쪽 벽 쪽 위) 0 근처', Math.abs(heightWolfDen(6.8, 1.4)) < 0.12, heightWolfDen(6.8, 1.4));
  check('wolf 비유한 → 0', heightWolfDen(NaN, 1) === 0 && heightWolfDen(1, Infinity) === 0);

  // ore_vein
  check('ore 입구 ≈ 0', Math.abs(heightOreVein(0, 11.5)) < 0.06, heightOreVein(0, 11.5));
  check('ore 교차로 ≈ 0', Math.abs(heightOreVein(0, 0.6)) < 0.06, heightOreVein(0, 0.6));
  check('ore 보스 방 ≈ -2.2', Math.abs(heightOreVein(8.6, -8.8) - (-2.2)) < 0.1, heightOreVein(8.6, -8.8));
  // 동쪽 경사 터널 단조 하강
  const ramp = []; for (let i = 0; i <= 10; i++) { const t = i / 10; const x = 2.2 + (7.2 - 2.2) * t, z = 0.2 + (-6.6 - 0.2) * t; ramp.push(heightOreVein(x, z)); }
  let down = true; for (let i = 1; i < ramp.length; i++) if (ramp[i] > ramp[i - 1] + 0.08) down = false;
  check('ore 동쪽 경사 단조 하강(≈0 → ≈-2.2)', down && ramp[0] > -0.2 && ramp[ramp.length - 1] < -1.8, ramp.map(v => +v.toFixed(2)));
  check('ore 서쪽 막장 ≈ -1.5', Math.abs(heightOreVein(-10.2, -4.0) - (-1.5)) < 0.2, heightOreVein(-10.2, -4.0));
  check('ore 비유한 → 0', heightOreVein(NaN, 0) === 0);

  // forgotten_crypt
  check('crypt 회랑 바닥 0', heightCrypt(0, 1.5) === 0 && heightCrypt(-6, 4) === 0 && heightCrypt(0, 11.5) === 0);
  check('crypt 제단 단 2단(중심 0.5 · 경사단 0.25..0.5 · 바깥 0)', heightCrypt(0, -11.8) === 0.5 && heightCrypt(0, -14.9) >= 0.25 && heightCrypt(0, -14.9) < 0.5 && heightCrypt(0, -15.6) === 0, [heightCrypt(0, -11.8), heightCrypt(0, -14.9), heightCrypt(0, -15.6)]);
  check('crypt 제단 단 반경 밖 0', heightCrypt(0, -8.4) === 0 && heightCrypt(5, -11.8) === 0);
  check('crypt 비유한 → 0', heightCrypt(NaN, -11) === 0);
}

/* ── C. 비정형 충돌 ── */
{
  for (const id of DUNGEON_IDS) {
    const C = COLLISION[id];
    check(id + ' 경계 밖 차단', C.isBlocked(999, 999, 0.3, 0) === 'bounds' && C.isBlocked(-999, 0, 0.3, 0) === 'bounds');
    check(id + ' 불량 좌표 거부', C.isBlocked(NaN, 0) === 'invalid' && C.isBlocked(0, Infinity) === 'invalid' && C.isBlocked(0, 0, NaN) === 'invalid');
  }
  check('wolf 모닥불·포탈·큰 바위 차단', COLLISION.wolf_den.isBlocked(-2.2, 9.9, 0.3, 0) === 'campfire' && COLLISION.wolf_den.isBlocked(PORTAL.wolf_den.x, PORTAL.wolf_den.z, 0.3, 0) === 'returnPortal' && COLLISION.wolf_den.isBlocked(-5.4, 3.0, 0.3, 0) === 'boulderW');
  check('wolf 바위 턱 절벽 단차 차단(h-y>0.62)', COLLISION.wolf_den.isBlocked(1.9, -1.0, 0.3, 0) === 'ledge', COLLISION.wolf_den.isBlocked(1.9, -1.0, 0.3, 0));
  check('wolf 바위 턱 위(y=0.95)는 걷기 가능', COLLISION.wolf_den.isBlocked(1.9, -1.0, 0.3, 0.95) === null);
  check('wolf 비정형 외곽(네모 방 아님) — 모서리 차단', COLLISION.wolf_den.isBlocked(7.0, 7.0, 0.3, 0) === 'bounds' && COLLISION.wolf_den.isBlocked(-7.5, 7.5, 0.3, 0) === 'bounds');
  check('ore 보스 방·기둥·광차 차단', COLLISION.ore_vein.isBlocked(9.0, -10.3, 0.3, heightOreVein(9.0, -10.3)) === 'pickMonument' && COLLISION.ore_vein.isBlocked(5.1, -2.7, 0.3, heightOreVein(5.1, -2.7)) === 'cart' && COLLISION.ore_vein.isBlocked(-0.95, 7.6, 0.3, 0) === 'postS1');
  check('ore 경사 단차 규칙(±0.7)', COLLISION.ore_vein.isBlocked(8.6, -8.8, 0.3, 0) === 'slope');
  check('ore 비정형 외곽 — 교차로 밖 모서리 차단', COLLISION.ore_vein.isBlocked(-3.8, -3.4, 0.3, 0) === 'bounds' && COLLISION.ore_vein.isBlocked(3.8, 3.4, 0.3, 0) === 'bounds');
  check('crypt 열주 기둥·석관·제단 차단', COLLISION.forgotten_crypt.isBlocked(-3.7, 3.6, 0.3, 0) === 'colL1' && COLLISION.forgotten_crypt.isBlocked(-1.25, 5.5, 0.3, 0) === 'sarcN0' && COLLISION.forgotten_crypt.isBlocked(0, -13.3, 0.3, 0.5) === 'altar');
  check('crypt 게이트 기둥 차단 · 중앙 통과 가능(반쯤 올라간 철창)', COLLISION.forgotten_crypt.isBlocked(-3.2, -8.0, 0.3, 0) === 'gatePostL' && COLLISION.forgotten_crypt.isBlocked(0, -8.05, 0.3, 0) === null);
  check('crypt 제단 단(0.5m)은 단차 차단 아님(≤0.62)', COLLISION.forgotten_crypt.isBlocked(0, -11.4, 0.3, 0) === null);
  check('crypt 비정형 외곽 — 회랑 밖·아프스 모서리 차단', COLLISION.forgotten_crypt.isBlocked(8.0, 11.0, 0.3, 0) === 'bounds' && COLLISION.forgotten_crypt.isBlocked(0, -44.8, 0.3, 0) === 'bounds' && COLLISION.forgotten_crypt.isBlocked(4.6, -9.2, 0.3, 0) === 'bounds');

  // 도보 경로 연속성: 스폰 → 보스 (각 단계 y=getHeight 추종)
  const routes = {
    wolf_den: [[0.2, 12.5], [0.2, 10.5], [0.05, 8.6], [0.1, 6.8], [0.0, 4.6], [-0.6, 2.6], [-1.9, -1.0], [-1.0, -3.0], [-1.6, -5.2], [-2.9, -7.2], [-4.4, -10.0]],
    ore_vein: [[0.4, 12.6], [0, 10.6], [0, 8.4], [0.1, 6.4], [0.1, 4.6], [0.12, 2.9], [0.3, 1.5], [0.9, 0.85], [1.9, 0.45], [2.4, 0.1], [4.2, -1.1], [5.0, -1.2], [5.8, -1.6], [6.2, -2.2], [6.4, -4.0], [7.3, -6.2], [8.4, -8.8]],
    forgotten_crypt: [[0.2, 12.2], [0.05, 10.6], [0.1, 8.6], [0.2, 6.5], [0.1, 4.4], [-0.8, 2.5], [-0.4, 0.6], [0.3, -1.0], [0.0, -2.6], [-0.3, -4.3], [0.0, -6.2], [0.0, -8.0], [0.0, -9.2], [0.0, -11.4]]
  };
  for (const id of DUNGEON_IDS) {
    const C = COLLISION[id], pts = routes[id];
    let blockedAt = null, y = getHeightExport(pts[0][0], pts[0][1], id);
    for (let i = 0; i < pts.length - 1 && !blockedAt; i++) {
      const [x1, z1] = pts[i], [x2, z2] = pts[i + 1];
      const L = Math.hypot(x2 - x1, z2 - z1), n = Math.max(1, Math.ceil(L / 0.25));
      for (let k = 1; k <= n; k++) {
        const x = x1 + (x2 - x1) * k / n, z = z1 + (z2 - z1) * k / n;
        const b = C.isBlocked(x, z, 0.3, y);
        if (b) { blockedAt = { from: pts[i], to: pts[i + 1], x: +x.toFixed(2), z: +z.toFixed(2), y: +y.toFixed(2), reason: b }; break; }
        y = getHeightExport(x, z, id);
      }
    }
    check(id + ' 스폰→보스 도보 경로 연속(0.25m 샘플)', blockedAt === null, blockedAt);
  }
  // 비정형성 수치: 네모 방이 아님 — 무작위 표본의 walkable 비율 < 0.7 (외접 사각형 대비) & wolf 팔각 모서리 차단 비율
  for (const id of DUNGEON_IDS) {
    const b = COLLISION[id].bounds; let inside = 0, total = 0;
    for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) {
      const x = b.minX + (b.maxX - b.minX) * (i + 0.5) / 40, z = b.minZ + (b.maxZ - b.minZ) * (j + 0.5) / 40;
      total++; if (COLLISION[id].isBlocked(x, z, 0, 0) !== 'bounds') inside++;
    }
    const ratio = inside / total;
    const cap = id === 'forgotten_crypt' ? 0.85 : 0.72;
    check(id + ' 비정형 외곽(외접 사각형 대비 점유율 < ' + cap + ')', ratio < cap && ratio > 0.2, +ratio.toFixed(3));
  }
}

/* ── F. update / 시드 결정성 / dt 클램프 ── */
for (const id of DUNGEON_IDS) {
  const d = scenes[id];
  d.update(0.016, 1.0);
  d.update(100, 2.0); // dt 클램프(0.05)
  const s1 = d.getState();
  check(id + ' update dt 클램프·프레임 증가', s1.frames >= 2 && Number.isFinite(s1.time) && s1.time < 10, s1);
  const d2 = createDungeonScene(id, { seed: DEFAULT_SEED }); // THREE 없이(opts만) 생성
  check(id + ' opts만 넘겨도 생성(내부 THREE)', !!d2.group && typeof d2.update === 'function' && typeof d2.dispose === 'function');
  const a = d.getStats(), b = d2.getStats();
  check(id + ' 시드 결정성(getStats 동일)', a.meshes === b.meshes && a.triangles === b.triangles && a.lights === b.lights && a.textures === b.textures, [a, b]);
  d2.dispose();
  check(id + ' dispose 후 update 무시·group 분리', (() => { const before = d2.getState().frames; d2.update(0.016, 3); const after = d2.getState().frames; return after === before; })());
  check(id + ' 잘못된 dungeonId 예외', (() => { try { createDungeonScene('no_such_dungeon'); return false; } catch (e) { return true; } })());
}

/* ── I. v2 확장 — 2~3배 구조(입구→갈림길→숨은 보물방→기믹→중간 정예/휴식 화로→보스 전실→보스 홀+복귀 포탈) ── */
{
  const V2_ROUTES = {
    wolf_den: [[0.2, 12.5], [0.2, 10.5], [0.05, 8.6], [0.1, 6.8], [0, 4.6], [0.4, 2.8], [2.8, 2.0], [4.8, 0.6], [5.2, -1.2], [4.5, -2.4], [4.4, -3.2], [4.9, -4.6], [5.5, -6.1], [5.4, -6.8], [4.5, -7.2], [3.5, -7.5], [2.6, -7.8], [1.62, -7.95], [1.0, -8.05], [0.2, -8.3], [-1.5, -8.5], [-3.0, -8.7], [-4.6, -8.8], [-6.5, -10.2], [-8.2, -11.5], [-8.7, -11.7], [-9.3, -12.0], [-10.3, -12.2], [-11.8, -12.8], [-14.0, -14.0], [-14.7, -15.6], [-15.0, -17.4], [-15.2, -19.2], [-15.5, -21.0], [-16.0, -24.6], [-17.5, -27.5], [-18.6, -28.5]],
    ore_vein: [[0.4, 12.6], [0, 10.6], [0, 8.4], [0.1, 6.4], [0.1, 4.6], [0.12, 2.9], [0.3, 1.5], [0.0, 0.6], [0.15, -1.0], [0.15, -2.6], [0.4, -3.6], [2.3, -4.8], [2.9, -8.4], [2.9, -11.6], [3.1, -12.8], [3.2, -13.4], [4.0, -13.2], [4.7, -12.6], [5.3, -12.3], [5.32, -11.98], [5.5, -11.3], [5.7, -11.0], [6.8, -10.2], [7.0, -9.0], [8.2, -8.5], [10.8, -9.0], [11.4, -9.6], [10.4, -11.3], [9.5, -12.2], [9.2, -13.5], [9.7, -14.0], [9.8, -15.5], [9.8, -17.0], [10.4, -18.6], [11.1, -19.8], [11.35, -20.3], [11.6, -20.8], [12.4, -22.4], [13.5, -24.2], [14.2, -25.4], [13.0, -28.0]],
    forgotten_crypt: [[0.2, 12.2], [0.05, 10.6], [0.1, 8.6], [0.2, 8.2], [-1.5, 8.8], [-4.4, 8.8], [-6.2, 8.5], [-7.4, 7.9], [-8.2, 7.4], [-8.6, 7.4], [-9.6, 7.4], [-10.8, 7.4], [-12.0, 7.0], [-13.0, 6.2], [-13.4, 5.8], [-13.4, 4.8], [-12.7, 3.9], [-11.6, 3.8], [-10.8, 3.8], [-9.2, 3.8], [-8.6, 3.8], [-7.8, 3.8], [-6.0, 3.8], [-4.8, 3.4], [-5.2, 2.8], [-4.6, 2.2], [-3.0, 2.0], [-1.0, 2.0], [0, 0.5], [0, -2.0], [0, -4.5], [0, -6.2], [0, -8.0], [0, -9.2], [0, -11.4], [-2.4, -12.2], [-2.6, -14.2], [-1.8, -15.6], [-0.8, -16.6], [0, -17.0], [0, -17.5], [0, -19.0], [0, -21.0], [0, -22.5], [0, -24.4], [0, -25.8], [0, -27.3], [0, -29.0], [0, -31.0], [0, -33.5], [0, -37.0], [0, -39.0]]
  };
  const V2_MIN_LEN = { wolf_den: 40, ore_vein: 45, forgotten_crypt: 45 };
  const V2_CAMS = {
    wolf_den: { cam: [-0.6, 11, 1.4], pl: [-0.6, 0.4, 1.4] },
    ore_vein: { cam: [0, 11, 0.6], pl: [0, 0.2, 0.6] },
    forgotten_crypt: { cam: [0, 9.5, 6.0], pl: [0, 0.2, 6.0] }
  };
  for (const id of DUNGEON_IDS) {
    const d = createDungeonScene(THREE, id, { seed: DEFAULT_SEED });
    const C = COLLISION[id], K = id === 'wolf_den' ? WOLF : id === 'ore_vein' ? ORE : CRYPT;
    /* API 계약 */
    check(id + ' v2 API occlusion/isBlocked/pullLever/openChest', typeof d.updateOcclusionFade === 'function' && typeof d.getOcclusionState === 'function' && typeof d.isBlocked === 'function' && typeof d.pullLever === 'function' && typeof d.openChest === 'function');
    check(id + ' v2 occluders ≥ 6 + wall 포함', d.occluderIds.length >= 6 && d.getOcclusionState().kinds.includes('wall'), d.occluderIds);
    check(id + ' v2 occluders gate·door 포함', d.occluderIds.includes('gate:ironGate') && d.occluderIds.includes('door:shortcutDoor'), d.occluderIds);
    if (id === 'forgotten_crypt') check('crypt v2 occluders 기둥·아치·천장', ['column', 'arch', 'ceiling'].every(k => d.getOcclusionState().kinds.includes(k)), d.getOcclusionState().kinds.slice(0, 8));
    check(id + ' v2 레버 2 + 보물상자 + 휴식 화로 상호작용', ['gateLever', 'shortcutLever', 'treasureChest', 'restBrazier'].every(x => INTERACTABLES[id].some(o => o.id === x)) && LEVERS[id].length === 2 && CHESTS[id].length === 1);
    /* 확장 규모 */
    const b = C.bounds, area = (b.maxX - b.minX) * (b.maxZ - b.minZ);
    const rts = V2_ROUTES[id]; let len = 0; for (let i = 0; i < rts.length - 1; i++) len += Math.hypot(rts[i + 1][0] - rts[i][0], rts[i + 1][1] - rts[i][1]);
    check(id + ' v2 2~3배 스케일(경로 ' + Math.round(len) + 'm · 면적 ' + Math.round(area) + '㎡)', len >= V2_MIN_LEN[id] && area >= 1300, { len: Math.round(len), area: Math.round(area) });
    /* 숨은 보물방 */
    const hid = SPAWNS[id].hidden;
    check(id + ' 숨은 보물방 입장 가능(동적 충돌 null)', d.isBlocked(hid.x, hid.z, 0.3, hid.y) === null, d.isBlocked(hid.x, hid.z, 0.3, hid.y));
    /* 기믹 — 철창 게이트·숏컷 문: 정적 차단 → 동적 차단 → 레버 후 통과 */
    const gy = d.getHeight(K.gate.x, K.gate.z);
    check(id + ' 철창 게이트 정적 차단(ironGate)', C.isBlocked(K.gate.x, K.gate.z, 0.3, gy) === 'ironGate', C.isBlocked(K.gate.x, K.gate.z, 0.3, gy));
    check(id + ' 레버 전 동적 차단(ironGate)', d.isBlocked(K.gate.x, K.gate.z, 0.3, gy) === 'ironGate');
    const sd = K.shortcutDoor;
    check(id + ' 숏컷 문 정적 차단(shortcutDoor)', C.isBlocked(sd.cx, sd.cz, 0.3, d.getHeight(sd.cx, sd.cz)) === 'shortcutDoor', C.isBlocked(sd.cx, sd.cz, 0.3, d.getHeight(sd.cx, sd.cz)));
    check(id + ' 레버 전 숏컷 문 차단(shortcutDoor)', d.isBlocked(sd.cx, sd.cz, 0.3, d.getHeight(sd.cx, sd.cz)) === 'shortcutDoor');
    const walkDyn = () => {
      let y = d.getHeight(rts[0][0], rts[0][1]); let bad = null;
      for (let i = 0; i < rts.length - 1 && !bad; i++) {
        const [x1, z1] = rts[i], [x2, z2] = rts[i + 1]; const L = Math.hypot(x2 - x1, z2 - z1); const n = Math.max(1, Math.ceil(L / 0.25));
        for (let k = 1; k <= n; k++) {
          const x = x1 + (x2 - x1) * k / n, z = z1 + (z2 - z1) * k / n;
          const r = d.isBlocked(x, z, 0.3, y);
          if (r) { bad = { x: +x.toFixed(2), z: +z.toFixed(2), why: r }; break; }
          y = d.getHeight(x, z);
        }
      }
      return bad;
    };
    const before = walkDyn();
    check(id + ' v2 확장 경로 레버 전 차단(게이트/문)', before !== null && (before.why === 'ironGate' || before.why === 'shortcutDoor'), before);
    const l1 = d.pullLever('gateLever'), l2 = d.pullLever('shortcutLever');
    check(id + ' v2 레버 당김(gateLever→ironGate·shortcutLever→shortcutDoor)', l1.ok && l1.gateOpen === true && l1.opens === 'ironGate' && l2.ok && l2.doorOpen === true && l2.opens === 'shortcutDoor', [l1, l2]);
    check(id + ' 레버 후 게이트·문 동적 통과', d.isBlocked(K.gate.x, K.gate.z, 0.3, gy) === null && d.isBlocked(sd.cx, sd.cz, 0.3, d.getHeight(sd.cx, sd.cz)) === null);
    check(id + ' 레버 후에도 정적 COLLISION 유지(동적 분리)', C.isBlocked(K.gate.x, K.gate.z, 0.3, gy) === 'ironGate');
    const after = walkDyn();
    check(id + ' v2 확장 경로 스폰→숨은방→기믹→휴식→보스전실→보스홀→포탈 완주(0.25m)', after === null, after);
    const l1b = d.interact('gateLever');
    check(id + ' 레버 interact 멱등', l1b && l1b.ok === true && l1b.already === true);
    /* 보물상자 */
    const oc = d.openChest('treasureChest');
    check(id + ' 보물상자 loot 지급·상태', oc.ok && oc.opened && Array.isArray(oc.loot) && oc.loot.length >= 2 && d.getState().openedChests.includes('treasureChest'), oc);
    check(id + ' 보물상자 interact 멱등', d.interact('treasureChest').already === true);
    check(id + ' 게이트·문·상자·레버 메시 존재', (() => { const names = []; d.group.traverse(o => { if (o.name) names.push(o.name); }); return names.includes('Gate:ironGate') && names.includes('Door:shortcutDoor') && names.some(n => n.includes('TreasureChest')) && names.includes('Lever:gateLever') && names.includes('Lever:shortcutLever'); })());
    /* 높이 */
    if (id === 'ore_vein') {
      const pts = ORE.hiddenRamp.pts; const hs = [];
      for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < 6; k++) { const t = k / 6; hs.push(heightOreVein(pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t)); }
      let down = true; for (let i = 1; i < hs.length; i++) if (hs[i] > hs[i - 1] + 0.08) down = false;
      check('ore 숨은 경사 터널 단조 하강(0 → -2.2)', down && hs[0] > -0.3 && hs[hs.length - 1] < -2.0, hs.map(v => +v.toFixed(2)));
      check('ore 보스 홀 바닥 -2.2', Math.abs(heightOreVein(14.5, -27.0) - (-2.2)) < 0.1, heightOreVein(14.5, -27.0));
    }
    if (id === 'forgotten_crypt') check('crypt 대성소 바닥 0', Math.abs(heightCrypt(0, -35)) < 0.001 && Math.abs(heightCrypt(3, -30)) < 0.001);
    /* 두꺼운 암반 림·외곽 어둠 마스킹 */
    {
      let rimTris = 0, shellMaxX = -Infinity, shellMinX = Infinity, hasMask = false, outerTris = 0;
      const rimName = id === 'forgotten_crypt' ? 'blockDark' : 'rockDark';
      d.group.traverse(o => {
        if (o.isMesh && /shellQ/.test(o.name)) {
          const pos = o.geometry.attributes.position;
          for (let i = 0; i < pos.count; i += 3) { const x = pos.getX(i); if (x > shellMaxX) shellMaxX = x; if (x < shellMinX) shellMinX = x; }
          if (o.material.name === rimName) rimTris += (o.geometry.index ? o.geometry.index.count : pos.count) / 3;
        }
        if (o.isMesh && o.name === 'outerMask') { hasMask = true; outerTris = (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; }
      });
      check(id + ' v2 두꺼운 암반 림(' + rimName + ' 삼각형 ≥ 1400)', rimTris >= 1400, Math.round(rimTris));
      check(id + ' v2 셸 외곽이 충돌 경계 밖으로 확장(두께)', shellMaxX > C.bounds.maxX + 0.4 || shellMinX < C.bounds.minX - 0.4, { shellMaxX: +shellMaxX.toFixed(1), shellMinX: +shellMinX.toFixed(1), boundMaxX: C.bounds.maxX, boundMinX: C.bounds.minX });
      check(id + ' v2 외곽 어둠 마스킹(outerMask)', hasMask && outerTris > 100, { hasMask, outerTris: Math.round(outerTris) });
    }
    /* updateOcclusionFade — 반투명 페이드 */
    const tc = V2_CAMS[id];
    d.cullForCamera(new THREE.Vector3(SPAWNS[id].spawn.x, 1.5, SPAWNS[id].spawn.z));
    const r1 = d.updateOcclusionFade({ x: tc.cam[0], y: tc.cam[1], z: tc.cam[2] }, { x: tc.pl[0], y: tc.pl[1], z: tc.pl[2] });
    const fadedId = r1.occluded[0];
    check(id + ' updateOcclusionFade 차단 감지(카메라 위→내부)', r1.occluded.length > 0 && ['wallQ0', 'wallQ1', 'wallQ2', 'wallQ3', 'ceiling'].includes(fadedId), r1.occluded);
    check(id + ' updateOcclusionFade 점진 페이드(첫 호출 < 1)', !!fadedId && r1.fades[fadedId] > 0.3 && r1.fades[fadedId] < 1, fadedId && r1.fades[fadedId]);
    let rN = r1;
    for (let i = 0; i < 40; i++) rN = d.updateOcclusionFade({ x: tc.cam[0], y: tc.cam[1], z: tc.cam[2] }, { x: tc.pl[0], y: tc.pl[1], z: tc.pl[2] });
    check(id + ' updateOcclusionFade 반투명 도달(opacity ≈ 0.18)', !!fadedId && Math.abs(rN.fades[fadedId] - 0.18) <= 0.02 && rN.anyFaded === true, fadedId && rN.fades[fadedId]);
    const fadedMat = (() => { let out = null; d.group.traverse(o => { if (!out && o.isMesh && /shellQ|cryptRoof/.test(o.name) && o.material && Math.abs(o.material.opacity - 0.18) < 0.03) out = o.material; }); return out; })();
    check(id + ' updateOcclusionFade 재질 실제 opacity≈0.18·transparent·depthWrite off', !!fadedMat && fadedMat.transparent === true && fadedMat.depthWrite === false && Math.abs(fadedMat.opacity - 0.18) <= 0.03, fadedMat ? fadedMat.name : null);
    let r2 = null; for (let i = 0; i < 60; i++) r2 = d.updateOcclusionFade({ x: tc.pl[0], y: tc.pl[1] + 0.5, z: tc.pl[2] }, { x: tc.pl[0], y: tc.pl[1], z: tc.pl[2] });
    check(id + ' updateOcclusionFade 시야 가림 없음 → 원상 복구(1.0)', r2.occluded.length === 0 && r2.anyFaded === false && Math.max(...Object.values(r2.fades)) >= 0.98, Math.max(...Object.values(r2.fades)));
    const rBad = d.updateOcclusionFade(null, { x: NaN, y: 0, z: 0 });
    check(id + ' updateOcclusionFade 불량 입력 안전', rBad && Array.isArray(rBad.occluded) && rBad.occluded.length === 0);
    if (id === 'forgotten_crypt') {
      let rc = null; for (let i = 0; i < 30; i++) rc = d.updateOcclusionFade({ x: -6.0, y: 1.4, z: 3.6 }, { x: -1.2, y: 1.4, z: 3.6 });
      check('crypt updateOcclusionFade 기둥(col1) 반투명', rc.occluded.includes('col1') && rc.fades.col1 <= 0.25, rc.occluded);
      let rceil = null; for (let i = 0; i < 30; i++) rceil = d.updateOcclusionFade({ x: 0, y: 9.5, z: 6.0 }, { x: 0, y: 0.2, z: 6.0 });
      check('crypt updateOcclusionFade 천장(ceiling) 반투명', rceil.occluded.includes('ceiling') && rceil.fades.ceiling <= 0.25, rceil.occluded);
    }
    d.dispose();
  }
}

/* ── H. 소스 위생 ── */
check('Math.random 0건', !/Math\.random\s*\(/.test(srcCode));
check('EffectComposer/UnrealBloomPass/HalfFloat 0건', !/EffectComposer|UnrealBloomPass|HalfFloat/.test(srcCode));
check('외부 URL/CDN 0건', !/https?:\/\//.test(srcCode) && !/cdn\./i.test(srcCode));
check('document/window/localStorage 0건(모듈)', !/\bdocument\.|\bwindow\.|localStorage/.test(srcCode));
check('Three 로컬 벤더만 import', /from '\.\.\/\.\.\/vendor\/three\/three\.module\.min\.js'/.test(src) && (src.match(/^import /gm) || []).length >= 1);
check('DataTexture 절차 PBR 팩토리', /DataTexture/.test(src) && /normalMap/.test(src) && /roughnessMap/.test(src));
check('3겹 노이즈 화염 셰이더', /FIRE_LAYERS/.test(src) && /fbm4/.test(src) && /AdditiveBlending/.test(src));
check('비정형 네모 방 0건 표식', /네모 방/.test(src) && /addRockChamber/.test(src) && /addRockTunnel/.test(src));
check('portal 규격 주석(archive/v93-legacy/town_portal_return.js)', /town_portal_return\.js/.test(src) && /entryRadius/.test(src) && /RETURN_TO_TOWN/.test(src));
check('v2 updateOcclusionFade API·Raycaster·FADE 0.18', /function updateOcclusionFade/.test(src) && /Raycaster/.test(src) && /FADE_OPACITY\s*=\s*0\.18/.test(src) && /function getOcclusionState/.test(src));
check('v2 두꺼운 암반 림·외곽 마스킹 코드', /function buildOuterMask/.test(src) && /const oTop = \[\]/.test(src) && /const outer = \[\]/.test(src) && /outerRock/.test(src));
check('v2 철창 게이트·레버·숏컷 문·보물상자 코드', /function addIronGate/.test(src) && /function addLever/.test(src) && /function addShortcutDoor/.test(src) && /function addTreasureChest/.test(src) && /export const LEVERS/.test(src) && /export const CHESTS/.test(src));

/* 미리보기 HTML 계약 */
check('preview importmap 로컬 vendor', /"three": "\.\/vendor\/three\/three\.module\.min\.js"/.test(preview) && !/https?:\/\//.test(preview));
check('preview 모듈 import', /from '\.\/src\/act1\/act1_dungeons_darkengine\.js'/.test(preview));
check('preview 던전 전환 탭 3종', ['wolf_den', 'ore_vein', 'forgotten_crypt'].every(id => preview.indexOf(`data-dungeon="${id}"`) >= 0));
check('preview 보스 격파·마을 복귀 버튼', /id="bossBtn"/.test(preview) && /id="returnBtn"/.test(preview) && /defeatBoss\(\)/.test(preview) && /returnToTown\(/.test(preview));
check('preview WebGL 폴백(nogl=1)', /nogl=1/.test(preview) && /enableFallback/.test(preview) && /__DUNready/.test(preview));
check('preview QA 훅', /__DUNsetDungeon/.test(preview) && /__DUNsetPreset/.test(preview) && /__DUNstep/.test(preview) && /__DUNinfo/.test(preview));
check('preview Bloom/EffectComposer 0건', !/EffectComposer|UnrealBloomPass|HalfFloat/.test(previewCode));
check('preview createDungeonScene(THREE, id, opts) 호출', /createDungeonScene\(THREE, id, \{/.test(preview));
check('preview v2 드래그 360° 회전(세타 클램프 제거·최단각 보간)', !/minTheta|maxTheta/.test(previewCode) && /goal\.theta -= dx/.test(preview) && /wrapPi\(goal\.theta - cam\.theta\)/.test(preview));
check('preview v2 두 손가락 핀치 줌·휠 확대', /pointers\.size === 2/.test(preview) && /pinchD \/ d/.test(preview) && /addEventListener\('wheel'/.test(preview));
check('preview v2 updateOcclusionFade 호출·QA 훅', /updateOcclusionFade\(/.test(preview) && /__DUNorbit/.test(preview) && /__DUNsetOrbit/.test(preview) && /__DUNocclusion/.test(preview) && /__DUNoccludeCheck/.test(preview));
check('preview v2 maxDist ≥ 90(확장 던전 전체뷰)', /maxDist:\s*9[0-9]/.test(preview));

/* ── J. HF SF3D 실사 GLB 6종 — 보스 3(잿빛 송곳니·녹슨 곡괭이 거인·묘지의 수호기사) + 고유 몹 2(저주받은 광부·묘지 해골) + 재사용 늑대 ── */
{
  const K = ['ashen_fang', 'wolf_den_wolf', 'pickaxe_giant', 'cursed_miner', 'crypt_warden', 'crypt_skeleton'];
  check('DUNGEON_GLB 기준표 — 6종 동결 · boss 3 + mob 3(신규 2 + 늑대 재사용 1) · targetHeight 양수', Object.isFrozen(DUNGEON_GLB) && DUNGEON_GLB_KEYS.join(',') === K.join(',') && K.every((k) => {
    const d = DUNGEON_GLB[k];
    return d && d.key === k && d.dungeon && typeof d.url === 'string' && d.url.endsWith('.glb') && d.targetHeight > 0.8 && d.targetHeight < 4.5 && typeof d.label === 'string';
  }) && DUNGEON_GLB.ashen_fang.kind === 'boss' && DUNGEON_GLB.pickaxe_giant.kind === 'boss' && DUNGEON_GLB.crypt_warden.kind === 'boss' && [DUNGEON_GLB.wolf_den_wolf, DUNGEON_GLB.cursed_miner, DUNGEON_GLB.crypt_skeleton].every((d) => d.kind === 'mob'));
  check('DUNGEON_GLB 보스 이름·던전 매핑 — 늑대 굴 잿빛 송곳니 · 광맥 굴 녹슨 곡괭이 거인 · 지하 묘지 묘지의 수호기사', DUNGEON_GLB.ashen_fang.dungeon === 'wolf_den' && DUNGEON_GLB.ashen_fang.label === '잿빛 송곳니' && DUNGEON_GLB.pickaxe_giant.dungeon === 'ore_vein' && DUNGEON_GLB.pickaxe_giant.label === '녹슨 곡괭이 거인' && DUNGEON_GLB.crypt_warden.dungeon === 'forgotten_crypt' && DUNGEON_GLB.crypt_warden.label === '묘지의 수호기사');
  check('DUNGEON_GLB_BY_DUNGEON — 던전별 보스 1 + 몹 1 (2키)', DUNGEON_IDS.every((id) => DUNGEON_GLB_BY_DUNGEON[id].length === 2 && DUNGEON_GLB_BY_DUNGEON[id].some((k) => DUNGEON_GLB[k].kind === 'boss') && DUNGEON_GLB_BY_DUNGEON[id].some((k) => DUNGEON_GLB[k].kind === 'mob') && DUNGEON_GLB_BY_DUNGEON[id].every((k) => DUNGEON_GLB[k].dungeon === id)) && DUNGEON_GLB_BY_DUNGEON.wolf_den.includes('wolf_den_wolf') && DUNGEON_GLB_BY_DUNGEON.ore_vein.includes('cursed_miner') && DUNGEON_GLB_BY_DUNGEON.forgotten_crypt.includes('crypt_skeleton'));
  check('늑대 굴 — 동쪽 사냥터 어린 늑대 GLB 재사용(assets/models/field/mob-young-wolf-sf3d.glb)', DUNGEON_GLB.wolf_den_wolf.url === 'assets/models/field/mob-young-wolf-sf3d.glb' && existsSync(resolve(ROOT, DUNGEON_GLB.wolf_den_wolf.url)));
  const NEW5 = ['ashen_fang', 'pickaxe_giant', 'cursed_miner', 'crypt_warden', 'crypt_skeleton'];
  check('GLB 5파일 실존 — assets/models/dungeons/ · 800KB+ · glTF 매직 · downloads 원본과 크기 동일', NEW5.every((k) => {
    const rel = DUNGEON_GLB[k].url;
    const p = resolve(ROOT, rel);
    if (!rel.startsWith('assets/models/dungeons/') || !existsSync(p)) return false;
    const buf = readFileSync(p);
    const dl = resolve('/workspace/downloads', rel.split('/').pop());
    const same = existsSync(dl) ? statSync(dl).size === buf.length : true;
    return buf.length > 800 * 1024 && buf.toString('ascii', 0, 4) === 'glTF' && same;
  }));
  check('실배치 기준표 — 던전별 보스 홀 보스 1(SPAWNS.boss 좌표) + 늑대 3(입구·갈림길·굴) / 광부 4 / 해골 4 · 전부 충돌 없음 · y=getHeight', DUNGEON_IDS.every((id) => {
    const sp = DUNGEON_GLB_SPOTS[id], C = COLLISION[id];
    if (!Array.isArray(sp) || sp.length < 4) return false;
    const boss = sp.filter((s) => s.kind === 'boss');
    if (boss.length !== 1 || boss[0].x !== SPAWNS[id].boss.x || boss[0].z !== SPAWNS[id].boss.z || DUNGEON_GLB[boss[0].key].kind !== 'boss' || DUNGEON_GLB[boss[0].key].dungeon !== id) return false;
    const ids = new Set();
    return sp.every((s) => {
      if (ids.has(s.id)) return false; ids.add(s.id);
      const near = Math.abs(s.y - getHeightExport(s.x, s.z, id)) < 1e-9;
      const free = C.isBlocked(s.x, s.z, 0.3, s.y) === null;
      return near && free && Number.isFinite(s.yaw) && DUNGEON_GLB[s.key] && DUNGEON_GLB[s.key].dungeon === id;
    });
  }) && DUNGEON_GLB_SPOTS.wolf_den.filter((s) => s.kind === 'mob').length === 3 && DUNGEON_GLB_SPOTS.ore_vein.filter((s) => s.kind === 'mob').length === 4 && DUNGEON_GLB_SPOTS.forgotten_crypt.filter((s) => s.kind === 'mob').length === 4);
  check('동적 GLTFLoader 배선 — loadDungeonGlbs · vendor addons 경로 · −Z→+Z 정면 보정 · targetHeight 정규화', src.includes('async function loadDungeonGlbs(ctx)') && src.includes("await import('../../vendor/three/addons/loaders/GLTFLoader.js')") && src.includes('function normalizeDungeonGlb(ctx, srcScene, def)') && src.includes('obj.rotation.y = Math.PI;') && src.includes('def.targetHeight / size.y') && src.includes('bb.min.y'));
  check('모든 지오/재질/텍스처 dispose 추적 — registry.tex/mats/geos 등록 · _glbTexSet/_glbGeoSet 중복 방지', src.includes('function trackGlbTex(ctx, t)') && src.includes('ctx.registry.tex.push(t)') && src.includes('ctx.registry.mats.push(c)') && src.includes('ctx.registry.geos.push(n.geometry)') && src.includes('ctx._glbTexSet') && src.includes('ctx._glbGeoSet'));
  check('로드 실패 안전 폴백 — load-fail 기록 · fallback 상태 유지 · 절차 연출(보스 고리) 유지 · dispose 후 늦은 부착 차단', src.includes("'load-fail:' + k") && src.includes("ctx.glbStatus[k] = srcs[k] ? 'glb' : 'fallback'") && src.includes("ctx.glbStatus[sp.key] = 'fallback'") && src.includes('if (ctx.isDisposed && ctx.isDisposed())') && src.includes("holder.name = (def.kind === 'boss' ? 'BossGlb:' : 'MobGlb:') + sp.id"));
  check('정적 import 1줄 유지 — GLTFLoader 는 동적 import 만', (src.match(/^import /gm) || []).length === 1 && /await import\(/.test(src));
  for (const id of DUNGEON_IDS) {
    const d = createDungeonScene(THREE, id, { seed: DEFAULT_SEED });
    const gs = d.getGlbState();
    const stt = d.getStats();
    const glbRoot = d.group.getObjectByName('GlbActors');
    check(id + ' GLB 미로드 기본 상태 — getGlbState(){done:false, boss:null, mobs:[]} · GlbActors 그룹 · getStats.glbLoaded 0 · loadGlbs/getGlbState API', typeof d.loadGlbs === 'function' && typeof d.getGlbState === 'function' && gs.done === false && gs.boss === null && Array.isArray(gs.mobs) && gs.mobs.length === 0 && gs.loaded === 0 && !!glbRoot && glbRoot.isGroup && glbRoot.parent === d.group && stt.glbLoaded === 0 && stt.glbDone === false && stt.glbActors === 0);
    d.dispose();
    const gs2 = d.getGlbState();
    check(id + ' dispose 후 GLB 상태 초기화(boss null·actors 0)', gs2.boss === null && gs2.actors.length === 0 && gs2.mobs.length === 0);
  }
  {
    const dOff = createDungeonScene(THREE, 'wolf_den', { seed: DEFAULT_SEED, glbs: false });
    const status = await dOff.loadGlbs();
    const gs = dOff.getGlbState();
    check('opts.glbs === false — 로더 건너뛰고 즉시 완료 · 빈 상태 · 보스 고리(BossMarkerRing) 폴백 유지', gs.done === true && status && Object.keys(status).length === 0 && gs.boss === null && !!dOff.group.getObjectByName('BossMarkerRing'));
    dOff.dispose();
  }
  check('미리보기 HTML — loadGlbs 호출 · __DUNglb/__DUNwaitGlb 프로브 · __DUNinfo glb 포함', preview.includes('st.inst.loadGlbs()') && preview.includes('window.__DUNglb = (id) =>') && preview.includes('window.__DUNwaitGlb = (id) =>') && preview.includes('glb: inst ? inst.getGlbState() : null') && preview.includes('glb: {}'));
}

console.log(`\n=== dungeons darkengine QA: ${pass} PASS / ${fail} FAIL ===`);
if (fail > 0) { console.log(failures.join('\n')); process.exit(1); }
