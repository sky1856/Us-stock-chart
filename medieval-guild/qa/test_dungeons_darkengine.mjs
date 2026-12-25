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
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import * as THREE from '../vendor/three/three.module.min.js';
import {
  createDungeonScene, DUNGEON_IDS, DUNGEON_META, CAMERA_PRESETS, PRESET_IDS, SPAWNS, PORTAL, COLLISION, INTERACTABLES,
  getHeight as getHeightExport, heightWolfDen, heightOreVein, heightCrypt, WOLF_SHAPES, WOLF_OBSTACLES, CRYPT,
  WOLF, MODULE_ID, MODULE_VERSION, DEFAULT_SEED, clamp, mulberry32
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
  check(id + ' 프리셋 4종', PRESET_IDS[id].length === 4 && PRESET_IDS[id].includes('overview') && PRESET_IDS[id].includes('boss'));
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
  check(id + ' API collision/presets', d.collision === COLLISION[id] && d.presets === CAMERA_PRESETS[id] && Array.isArray(d.presetIds) && d.presetIds.length === 4);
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
  check('wolf 모닥불·포탈·큰 바위 차단', COLLISION.wolf_den.isBlocked(-2.2, 9.9, 0.3, 0) === 'campfire' && COLLISION.wolf_den.isBlocked(2.45, 11.3, 0.3, 0) === 'returnPortal' && COLLISION.wolf_den.isBlocked(-5.4, 3.0, 0.3, 0) === 'boulderW');
  check('wolf 바위 턱 절벽 단차 차단(h-y>0.62)', COLLISION.wolf_den.isBlocked(1.9, -1.0, 0.3, 0) === 'ledge', COLLISION.wolf_den.isBlocked(1.9, -1.0, 0.3, 0));
  check('wolf 바위 턱 위(y=0.95)는 걷기 가능', COLLISION.wolf_den.isBlocked(1.9, -1.0, 0.3, 0.95) === null);
  check('wolf 비정형 외곽(네모 방 아님) — 모서리 차단', COLLISION.wolf_den.isBlocked(7.0, 7.0, 0.3, 0) === 'bounds' && COLLISION.wolf_den.isBlocked(-7.5, 7.5, 0.3, 0) === 'bounds');
  check('ore 보스 방·기둥·광차 차단', COLLISION.ore_vein.isBlocked(9.0, -10.3, 0.3, heightOreVein(9.0, -10.3)) === 'pickMonument' && COLLISION.ore_vein.isBlocked(5.1, -2.7, 0.3, heightOreVein(5.1, -2.7)) === 'cart' && COLLISION.ore_vein.isBlocked(-0.95, 7.6, 0.3, 0) === 'postS1');
  check('ore 경사 단차 규칙(±0.7)', COLLISION.ore_vein.isBlocked(8.6, -8.8, 0.3, 0) === 'slope');
  check('ore 비정형 외곽 — 교차로 밖 모서리 차단', COLLISION.ore_vein.isBlocked(-3.8, -3.4, 0.3, 0) === 'bounds' && COLLISION.ore_vein.isBlocked(3.8, 3.4, 0.3, 0) === 'bounds');
  check('crypt 열주 기둥·석관·제단 차단', COLLISION.forgotten_crypt.isBlocked(-3.7, 3.6, 0.3, 0) === 'colL1' && COLLISION.forgotten_crypt.isBlocked(-1.25, 5.5, 0.3, 0) === 'sarcN0' && COLLISION.forgotten_crypt.isBlocked(0, -13.3, 0.3, 0.5) === 'altar');
  check('crypt 게이트 기둥 차단 · 중앙 통과 가능(반쯤 올라간 철창)', COLLISION.forgotten_crypt.isBlocked(-3.2, -8.0, 0.3, 0) === 'gatePostL' && COLLISION.forgotten_crypt.isBlocked(0, -8.05, 0.3, 0) === null);
  check('crypt 제단 단(0.5m)은 단차 차단 아님(≤0.62)', COLLISION.forgotten_crypt.isBlocked(0, -11.4, 0.3, 0) === null);
  check('crypt 비정형 외곽 — 회랑 밖·아프스 모서리 차단', COLLISION.forgotten_crypt.isBlocked(8.0, 11.0, 0.3, 0) === 'bounds' && COLLISION.forgotten_crypt.isBlocked(0, -17.0, 0.3, 0) === 'bounds' && COLLISION.forgotten_crypt.isBlocked(4.6, -9.2, 0.3, 0) === 'bounds');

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

/* 미리보기 HTML 계약 */
check('preview importmap 로컬 vendor', /"three": "\.\/vendor\/three\/three\.module\.min\.js"/.test(preview) && !/https?:\/\//.test(preview));
check('preview 모듈 import', /from '\.\/src\/act1\/act1_dungeons_darkengine\.js'/.test(preview));
check('preview 던전 전환 탭 3종', ['wolf_den', 'ore_vein', 'forgotten_crypt'].every(id => preview.indexOf(`data-dungeon="${id}"`) >= 0));
check('preview 보스 격파·마을 복귀 버튼', /id="bossBtn"/.test(preview) && /id="returnBtn"/.test(preview) && /defeatBoss\(\)/.test(preview) && /returnToTown\(/.test(preview));
check('preview WebGL 폴백(nogl=1)', /nogl=1/.test(preview) && /enableFallback/.test(preview) && /__DUNready/.test(preview));
check('preview QA 훅', /__DUNsetDungeon/.test(preview) && /__DUNsetPreset/.test(preview) && /__DUNstep/.test(preview) && /__DUNinfo/.test(preview));
check('preview Bloom/EffectComposer 0건', !/EffectComposer|UnrealBloomPass|HalfFloat/.test(previewCode));
check('preview createDungeonScene(THREE, id, opts) 호출', /createDungeonScene\(THREE, id, \{/.test(preview));

console.log(`\n=== dungeons darkengine QA: ${pass} PASS / ${fail} FAIL ===`);
if (fail > 0) { console.log(failures.join('\n')); process.exit(1); }
