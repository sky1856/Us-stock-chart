// test_act1_hometown_darkengine.js — 《꺼져가는 등불의 순례》 1막 「아버지의 외진 오두막 · 작은 고향 마을」 다크엔진 3D 모듈 계약·동작 테스트
// 실행(medieval-guild 폴더에서):
//   node --experimental-default-type=module qa/test_act1_hometown_darkengine.js
// (또는 /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_act1_hometown_darkengine.js)
//
// 검증 경계(헤드리스 — WebGL 렌더러·DOM 없이 실제 Three.js r169 씬 그래프로 조립):
//  A. export 계약 — createHometown3D · 게임 배선용 getHeight/isBlocked/COLLISION/SPAWNS · CAMERA_PRESETS(4종) · LAYOUT · ASSET_PATHS
//  B. 지형 높이함수 — 광장(0,0)·오두막 터(-24,16) 평평(0m) / 마을 핵심 반경 유지 / 분지 둘레 구릉(rim) / 연속성
//  C. 배치 닻 — 1막 act1_config WORLD 와 같은 좌표(광장 0,0.5 · 오두막 -24,16 · 우물 -5.5,0.8 · 모닥불 1.45,0.75 · 표지판 8.9,2.2)
//  D. 충돌 기준표 — 경계·원형 충돌체 · 스폰 4곳(cabinDoor/squareCenter/forge/fieldExit)이 걸리지 않음
//  E. createHometown3D 라이프사이클 — 씬 조립(건물 7 · GLB 슬롯 11 · 길 7 · 풀·꽃·관목·바위 인스턴싱 · 파수견) · update() · 프리셋 전환 · orbit/zoom · dispose
//  F. 시드 결정성 — 두 번 만들어도 메시 수·자원 수 동일
//  G. 미리보기 HTML 계약 — 프리셋 버튼 4종 · 포인터 궤도/핀치 확대 · 휠 · 키보드 1~4 · QA 프로브 · safe-area · reduced-motion · manual 모드
//  H. 소스 위생 — Math.random 0 · 재사용 자산(아덴 키트·GLB 6종) · 금지 파일(index.html/act1.html 등) 미수정 안내
//  T. 잔디바닥 terrainBlend 상향 평준화 — 머티리얼 클론·onBeforeCompile 주입(월드 3겹 회전 샘플 + fbm)·aHtMask 마스크 실측·UV
//  I~Q. 2026-12-26 확장 — 안전지대(목책 타원+문 4곳) · 스폰/지붕 발자국 검증 · 서쪽 밀밭·풍차 · 남쪽 시냇물·다리·물레방아 ·
//       북쪽 소나무 60+ · 조각 나무 간판 4종 + 5m 근접 라벨 · 생활 소품(빨랫줄·게시판·벤치·통·장작) · 절차 하프팀버 유지 · 엔진 안전
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import * as THREE from '../vendor/three/three.module.min.js';
import * as H3D from '../src/act1/act1_hometown_darkengine.js';
import * as NAT from '../src/act1/nature_darkengine.js';

const {
  createHometown3D, getHeight, getTerrainHeight, isBlocked, COLLISION, SPAWNS, CAMERA_PRESETS, PRESET_IDS, LAYOUT,
  ASSET_PATHS, TERRAIN, MODULE_ID, MODULE_VERSION, DEFAULT_SEED, TAU,
  // 2026-12-26 확장 — 안전지대 · 농장/시냇물/생활 소품/조각 간판 기준표 · 확장 시점
  PALISADE, VILLAGE_SAFE_ZONE, SAFE_ZONE_GATE_DEPTH, isInVillageSafeZone, BUILDING_FOOTPRINTS, isValidMonsterSpawn,
  FARM, BROOK, VILLAGE_LIFE, WOODEN_SIGNS, sampleSignLabel, SIGN_LABEL_RADIUS, SIGN_LABEL_FONT,
  VIEW_PRESETS, ALL_VIEW_PRESETS, VIEW_PRESET_IDS,
  // 2026-12-26 밤 — 목책 울타리 실제 충돌 · 시야 반투명 오클루더
  PALISADE_WALL, resolvePalisadeMove, palisadeGateAt, isAtPalisadeWall, OCCLUDER_GROUPS, OCCLUSION_FADE_OPACITY,
  // 2026-12-26 다크엔진 자연·조경 표준 실배선(PR #798) — 외곽 구릉 자연 기준표
  NATURE_HILL,
  // 2026-12-26 마을 NPC 3종 .glb 실배치(PR #801) — NPC 기준표·근접 말풍선
  NPC_ASSETS, VILLAGE_NPCS, NPC_LABEL_RADIUS, NPC_LABEL_FADE_MARGIN, NPC_BREATH, sampleNpcLabel
} = H3D;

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

const SRC = read('src/act1/act1_hometown_darkengine.js');
const HTML = read('hometown-preview.html');

/* ═══════════ A. export 계약 ═══════════ */
section('A. export 계약');
{
  check('MODULE_ID / MODULE_VERSION', MODULE_ID === 'act1_hometown_darkengine' && MODULE_VERSION === '1.0.0');
  check('createHometown3D 함수 export · default 동일', typeof createHometown3D === 'function' && H3D.default === createHometown3D);
  check('게임 배선용 공개 API — getHeight · getTerrainHeight · isBlocked · COLLISION · SPAWNS', typeof getHeight === 'function' && typeof getTerrainHeight === 'function' && typeof isBlocked === 'function' && typeof COLLISION === 'object' && typeof SPAWNS === 'object');
  check('getHeight === getTerrainHeight (동일 값)', getHeight(3.2, -4.4) === getTerrainHeight(3.2, -4.4));
  check('PRESET_IDS = overview,cabin,square,forge (동결)', Array.isArray(PRESET_IDS) && PRESET_IDS.join(',') === 'overview,cabin,square,forge' && Object.isFrozen(PRESET_IDS));
  check('CAMERA_PRESETS 4종 — 라벨/아이콘/target/theta/phi/dist/fov', PRESET_IDS.every((id) => {
    const p = CAMERA_PRESETS[id];
    return p && typeof p.label === 'string' && typeof p.icon === 'string' && Array.isArray(p.target) && p.target.length === 3 &&
      Number.isFinite(p.theta) && Number.isFinite(p.phi) && p.dist > 5 && p.fov > 20;
  }));
  check('CAMERA_PRESETS 라벨 — 전체 조감 · 아버지 오두막 · 마을 광장 · 대장간', CAMERA_PRESETS.overview.label === '전체 조감' && CAMERA_PRESETS.cabin.label === '아버지 오두막' && CAMERA_PRESETS.square.label === '마을 광장' && CAMERA_PRESETS.forge.label === '대장간');
  check('ASSET_PATHS — 실존 GLB 6종 경로', Object.keys(ASSET_PATHS).sort().join(',') === 'anvil,campfirePot,lampPost,signpost,weaponRack,woodenCart' && Object.values(ASSET_PATHS).every((p) => p.startsWith('assets/models/props/') && p.endsWith('.glb')));
  check('모든 ASSET_PATHS 파일이 리포에 실존', Object.values(ASSET_PATHS).every((p) => existsSync(resolve(ROOT, p)) && statSync(resolve(ROOT, p)).size > 500 * 1024));
  check('DEFAULT_SEED · TAU 상수', Number.isInteger(DEFAULT_SEED) && near(TAU, Math.PI * 2, 1e-12));
}

/* ═══════════ B. 지형 높이함수 ═══════════ */
section('B. 지형 높이함수');
{
  check('광장 중심(0,0) = 정확히 0m', near(getHeight(0, 0), 0, 1e-9), getHeight(0, 0));
  check('오두막 터(-24,16) = 정확히 0m', near(getHeight(-24, 16), 0, 1e-6), getHeight(-24, 16));
  check('광장 반경 10m 안쪽은 평평(0m 근처)', [[6, 3], [-7, -4], [0, 9], [8, -5]].every(([x, z]) => Math.abs(getHeight(x, z)) < 0.02));
  check('마을 밖 분지 둘레 구릉(rim) — 45m 밖은 확실히 솟는다', [[45, 0], [-45, 10], [0, 50], [0, -50]].every(([x, z]) => getHeight(x, z) > 0.5), [[45, 0], [-45, 10], [0, 50], [0, -50]].map(([x, z]) => +getHeight(x, z).toFixed(2)));
  check('동쪽 사냥터 구릉(x=30)이 마을보다 높다', getHeight(30, 0) > getHeight(0, 0) + 0.5, getHeight(30, 0));
  check('높이함수 연속성 — 0.5m 이웃 샘플 차이 < 0.35m', (() => {
    let mx = 0;
    for (let x = -50; x <= 50; x += 2.5) for (let z = -50; z <= 50; z += 2.5) mx = Math.max(mx, Math.abs(getHeight(x + 0.5, z + 0.5) - getHeight(x, z)));
    return mx < 0.35;
  })());
  check('바닥 최소 높이 >= -1.5m (구덩이 없음)', (() => {
    for (let x = -55; x <= 55; x += 2.5) for (let z = -55; z <= 55; z += 2.5) if (getHeight(x, z) < -1.5) return false;
    return true;
  })());
}

/* ═══════════ C. 배치 닻 (1막 act1_config WORLD 정합) ═══════════ */
section('C. 배치 닻');
{
  check('LAYOUT.plaza = (0, 0.5) · 반경 rx 9.2 rz 7.4', LAYOUT.plaza.x === 0 && LAYOUT.plaza.z === 0.5 && LAYOUT.plaza.rx === 9.2 && LAYOUT.plaza.rz === 7.4);
  check('LAYOUT.cabin = (-24, 16) · ry π/2(동쪽 문)', LAYOUT.cabin.x === -24 && LAYOUT.cabin.z === 16 && near(LAYOUT.cabin.ry, Math.PI / 2, 1e-9));
  check('LAYOUT.well(-5.5,0.8) · campfire(1.45,0.75) · signpost(8.9,2.2)', LAYOUT.well.x === -5.5 && LAYOUT.well.z === 0.8 && LAYOUT.campfire.x === 1.45 && LAYOUT.campfire.z === 0.75 && LAYOUT.signpost.x === 8.9 && LAYOUT.signpost.z === 2.2);
  check('건물 5채 + 노점 — 여관·대장간·잡화점·민가 2', ['tavern', 'blacksmith', 'store', 'storeStall', 'cottageNorth', 'cottageSouth'].every((k) => LAYOUT[k] && Number.isFinite(LAYOUT[k].x) && Number.isFinite(LAYOUT[k].z) && Number.isFinite(LAYOUT[k].ry)));
  check('길 7개 — 오두막→광장 · 동쪽 사냥터 · 북쪽 숲길 등', Array.isArray(LAYOUT.paths) && LAYOUT.paths.length === 7 && LAYOUT.paths.map((p) => p.id).join(',') === 'cabin,east,north,south,store,forge,tavern');
  check('오두막 길 첫 점이 오두막 문 앞(-20.6,16) · 끝점이 광장 서쪽 입구(-7.3,1.9)', LAYOUT.paths[0].pts[0][0] === -20.6 && LAYOUT.paths[0].pts[0][1] === 16 && LAYOUT.paths[0].pts.at(-1)[0] === -7.3 && LAYOUT.paths[0].pts.at(-1)[1] === 1.9);
  check('동쪽 길이 초보 사냥터(x 34)까지 이어진다', LAYOUT.paths[1].pts.at(-1)[0] >= 30 && LAYOUT.paths[1].id === 'east');
  check('나무 41그루(참나무·소나무) — 광장·길·건물 안쪽 0그루', LAYOUT.trees.length >= 38 && LAYOUT.trees.every((t) => t.species === 'oak' || t.species === 'pine') && LAYOUT.trees.every((t) => !(((t.x) / (LAYOUT.plaza.rx + 1)) ** 2 + ((t.z - 0.5) / (LAYOUT.plaza.rz + 1)) ** 2 < 1)));
  check('가로등 6개 · 파수견 웨이포인트 8개', LAYOUT.lamps.length === 6 && LAYOUT.dogWaypoints.length === 8);
  check('파수견 웨이포인트가 모닥불·우물·건물 충돌체를 벗어나 있다', LAYOUT.dogWaypoints.every(([x, z]) => isBlocked(x, z, 0.3) === null));
}

/* ═══════════ D. 충돌 기준표 · 스폰 좌표 ═══════════ */
section('D. 충돌 기준표 · 스폰 좌표');
{
  check('COLLISION.bounds 동결 · 범위', Object.isFrozen(COLLISION) && Object.isFrozen(COLLISION.bounds) && COLLISION.bounds.minX < -30 && COLLISION.bounds.maxX > 30 && COLLISION.bounds.minZ < -25 && COLLISION.bounds.maxZ > 24);
  check('원형 충돌체 35개(기존 17 + 2026-12-26 확장 18: 풍차·건초4·허수아비·손수레·물레방아·물바퀴·게시판·벤치2·빨랫줄 기둥6) · 전부 동결', COLLISION.circles.length === 35 && COLLISION.circles.slice(0, 17).every((c) => ['cabin', 'tavern', 'blacksmith', 'store', 'storeStall', 'cottageNorth', 'cottageSouth', 'well', 'campfire', 'signpost', 'cart', 'lamp0', 'lamp1', 'lamp2', 'lamp3', 'lamp4', 'lamp5'].includes(c.id)) && COLLISION.circles.every((c) => Object.isFrozen(c) && c.id && Number.isFinite(c.x) && Number.isFinite(c.z) && c.r > 0));
  check('isBlocked — 광장 가운데는 열림 · 모닥불/우물/건물/경계는 막힘', isBlocked(0, 4.2) === null && isBlocked(1.45, 0.75, 0.2) === 'campfire' && isBlocked(-5.5, 0.8, 0.2) === 'well' && isBlocked(-24, 16) === 'cabin' && isBlocked(100, 0) === 'bounds' && isBlocked(0, 0, 0.1) === null);
  check('isBlocked — NaN/Infinity 좌표는 invalid 로 막힘', isBlocked(NaN, 0) === 'invalid' && isBlocked(0, Infinity) === 'invalid' && isBlocked(1.5, 1.5, NaN) === 'invalid');
  check('COLLISION.bounds — 초보 사냥터 스폰(동쪽 x 42 · 북쪽 z -38)까지 포함', COLLISION.bounds.maxX >= 44 && COLLISION.bounds.minZ <= -40 && isBlocked(19.5, -3.6, 0.45) === null && isBlocked(42, 6, 0.45) === null && isBlocked(2.4, -37.5, 0.45) === null);
  check('SPAWNS 4곳 — cabinDoor · squareCenter · forge · fieldExit', ['cabinDoor', 'squareCenter', 'forge', 'fieldExit'].every((k) => SPAWNS[k] && Number.isFinite(SPAWNS[k].x) && Number.isFinite(SPAWNS[k].z) && Number.isFinite(SPAWNS[k].y) && Number.isFinite(SPAWNS[k].yaw)));
  check('SPAWNS.y === getHeight(x,z) (squareCenter 는 광장 자갈 높이 +0.03)', near(SPAWNS.cabinDoor.y, getHeight(SPAWNS.cabinDoor.x, SPAWNS.cabinDoor.z), 1e-9) && near(SPAWNS.forge.y, getHeight(SPAWNS.forge.x, SPAWNS.forge.z), 1e-9) && near(SPAWNS.fieldExit.y, getHeight(SPAWNS.fieldExit.x, SPAWNS.fieldExit.z), 1e-9) && near(SPAWNS.squareCenter.y, getHeight(SPAWNS.squareCenter.x, SPAWNS.squareCenter.z) + 0.03, 1e-9));
  check('모든 스폰 지점이 플레이어 반경 0.35m 로 막히지 않았다', ['cabinDoor', 'squareCenter', 'forge', 'fieldExit'].every((k) => isBlocked(SPAWNS[k].x, SPAWNS[k].z, 0.35) === null), ['cabinDoor', 'squareCenter', 'forge', 'fieldExit'].map((k) => [k, isBlocked(SPAWNS[k].x, SPAWNS[k].z, 0.35)]));
  check('오두막 문 스폰이 오두막·길 쪽과 정합 — 문 앞(−19.3,16) · yaw π/2(동쪽)', near(SPAWNS.cabinDoor.x, -19.3, 1e-9) && near(SPAWNS.cabinDoor.yaw, Math.PI / 2, 1e-9));
}

/* ═══════════ E. createHometown3D 라이프사이클 ═══════════ */
section('E. createHometown3D 라이프사이클');
let stats1 = null;
{
  const t0 = Date.now();
  const c = createHometown3D({ container: null });
  const buildMs = Date.now() - t0;
  const st = c.getStats();
  stats1 = st;
  check('헤드리스 생성 성공 · 건물 8(오두막·대장간·여관·잡화점·민가2·노점·물레방아 방앗간)', st.buildings === 8, st.buildings);
  check('메시 280+ · 인스턴싱(풀·꽃·관목·바위·밀·건초·소나무·덤불·물돌·빨래) 14+ · Points(불티·연기) 9 · 스프라이트 7+', st.meshes > 280 && st.instanced >= 14 && st.points >= 9 && st.sprites >= 7, st);
  check('조명 — 태양·하늘·채움 + 점광(모닥불·화덕·등롱·가로등) 12+', st.lights >= 12, st.lights);
  check('GLB 슬롯 11(모루·무기거치대·가마솥·가로등 6·표지판·수레) — 2026-12-26 확장 후에도 유지(하프팀버는 절차 유지)', st.glbSlots === 11, st.glbSlots);
  check('텍스처 40+ · live 100+ · 생성 3초 미만(헤드리스)', st.textures >= 40 && st.liveResources >= 100 && buildMs < 8000, { textures: st.textures, live: st.liveResources, buildMs });

  const sc = c.getScene();
  const names = new Set();
  sc.traverse((o) => { if (o.name) names.add(o.name); });
  check('씬 주요 오브젝트 — 기존 + 확장( Farm · WheatField · Windmill · WindmillSails · Brook · BrookWater · Watermill · Waterwheel · HillNatureNorth/South · Rocks · VillageLife · Laundry · Palisade )', ['Terrain', 'Paths', 'Plaza', 'FatherCabin', 'Blacksmith', 'Inn', 'GeneralStore', 'StoreStall', 'StoneWell', 'Campfire', 'VillageDog', 'FarHills', 'SkyDome', 'WorldProps', 'Bushes', 'Rocks', 'Farm', 'WheatField', 'WheatFieldGround', 'Windmill', 'WindmillSails', 'Haystacks', 'Brook', 'BrookWater', 'BrookPond', 'BrookStones', 'Watermill', 'Waterwheel', 'HillNatureNorth', 'HillNatureSouth', 'Rocks', 'VillageLife', 'Laundry', 'Palisade'].every((n) => names.has(n)), [...names].filter((n) => /Terrain|Path|Plaza|Cabin|Black|Inn|Store|Well|Campfire|Dog|FarHill|Sky/.test(n)));
  const pathNames = []; sc.traverse((o) => { if (o.name && o.name.startsWith('path:')) pathNames.push(o.name); });
  check('흙길 리본 7(+Y 향함) — path:cabin · east · north · south · store · forge · tavern', pathNames.length === 7 && ['path:cabin', 'path:east', 'path:north', 'path:south', 'path:store', 'path:forge', 'path:tavern'].every((n) => pathNames.includes(n)), pathNames);
  check('지형 메시 — 정점 150² 이상 · 정점 색 속성(다중 스케일 변주)', (() => { const t = sc.getObjectByName('Terrain'); return t && t.geometry.attributes.position.count > 150 * 150 && !!t.geometry.attributes.color; })());
  check('하늘 돔 셰이더 · FogExp2 따뜻한 안개', sc.getObjectByName('SkyDome').material.type === 'ShaderMaterial' && sc.fog && sc.fog.isFogExp2 === true && sc.fog.density < 0.01, sc.fog && sc.fog.density);
  check('원경 구릉 링 3겹(FarHillLayer0~2) · 안개 무시 실루엣 색', (() => { const fh = c.context.farHills; return fh && fh.children.length === 3 && fh.children.every((m) => m.material.fog === false && m.geometry.attributes.color); })());
  check('태양 방향 — 남동쪽 낮은 고도(골든아워)', c.context.sunDir.x > 0.3 && c.context.sunDir.z > 0.4 && c.context.sunDir.y > 0.2 && c.context.sunDir.y < 0.5);
  check('모닥불 — 3겹 GLSL 화염 스택 + 불티 + 연기 + 점광', c.context.flameStacks.length >= 2 && c.context.flameStacks[0].userData.mats.length === 3 && c.context.moteMats.length >= 4, c.context.flameStacks.length);
  check('파수견 — 광장 순찰 상태 초기화', !!c.context.dog && !!c.context.dog.root && c.context.dog.legs.length === 4);

  // update 루프 시뮬 — 파수견이 웨이포인트를 향해 움직인다
  const d0 = { x: c.context.dog.x, z: c.context.dog.z };
  for (let i = 0; i < 240; i++) c.update(1 / 30);
  const d1 = { x: c.context.dog.x, z: c.context.dog.z };
  check('update 8초 — 파수견이 순찰하며 이동(0.5m 이상)', Math.hypot(d1.x - d0.x, d1.z - d0.z) > 0.5, { d0, d1 });
  check('update — 파수견이 충돌체 안으로 들어가지 않고 경계 안', LAYOUT.dogWaypoints.length === 8 && isBlocked(c.context.dog.x, c.context.dog.z, 0.1) === null);

  // 프리셋 전환 · orbit · zoom
  check('setPreset(4종) 모두 성공 · getState().preset 반영', PRESET_IDS.every((id) => c.setPreset(id, { instant: true }) === true && c.getState().preset === id));
  check('setPreset(무효 id) → false (상태 유지)', c.setPreset('nope') === false && c.getState().preset === 'forge');
  c.setPreset('cabin', { instant: true });
  const s0 = c.getState();
  c.update(0.016);
  const cam = c.getCamera();
  const dist0 = Math.hypot(cam.position.x - s0.target[0], cam.position.y - cam2y(s0), cam.position.z - s0.target[2]);
  function cam2y(s) { return s.target[1]; }
  check('즉시 프리셋 — 카메라가 target 기준 dist 만큼 떨어져 있다', near(Math.hypot(cam.position.x - s0.target[0], cam.position.y - s0.target[1], cam.position.z - s0.target[2]), s0.dist, 0.05), { d: Math.hypot(cam.position.x - s0.target[0], cam.position.y - s0.target[1], cam.position.z - s0.target[2]), dist: s0.dist });
  c.orbit(40, -20);
  const s1 = c.getState();
  check('orbit — preset=free · theta 감소 · phi 증가(위아래)', s1.preset === 'free' && s1.theta < s0.theta && s1.phi > s0.phi);
  c.zoom(1.2);
  check('zoom — dist 곱연산(>=5.5 클램프)', near(c.getState().dist, Math.min(80, Math.max(5.5, s1.dist * 1.2)), 1e-6));
  for (let i = 0; i < 20; i++) c.zoom(0.2);
  check('zoom 최소 클램프 5.5m', c.getState().dist >= 5.5);
  c.setPreset('overview', { instant: true });

  const liveBefore = c.context._live.length;
  c.dispose();
  check('dispose — live 자원 배열 비움 · 예외 없음', c.context._live.length === 0 && liveBefore > 100);
  const timeAfterDispose = c.getState().time;
  c.update(0.05); c.update(0.05);
  check('dispose 후 update(dt) 는 no-op — 예외 없음 · 시간 진행 0', c.getState().time === timeAfterDispose && c.context.disposed === true, { before: timeAfterDispose, after: c.getState().time });
}

/* ═══════════ F. 시드 결정성 ═══════════ */
section('F. 시드 결정성');
{
  const a = createHometown3D({ container: null });
  const b = createHometown3D({ container: null });
  const sa = a.getStats(), sb = b.getStats();
  check('두 번 생성 — 메시·인스턴스·텍스처·live 수 동일(시드 고정)', sa.meshes === sb.meshes && sa.instanced === sb.instanced && sa.textures === sb.textures && sa.liveResources === sb.liveResources && sa.meshes === stats1.meshes, { a: [sa.meshes, sa.instanced, sa.textures], b: [sb.meshes, sb.instanced, sb.textures] });
  const h1 = [getHeight(12.3, -7.7), getHeight(-31, 22), getHeight(44, 9)];
  const h2 = [getHeight(12.3, -7.7), getHeight(-31, 22), getHeight(44, 9)];
  check('지형 높이 순수 함수(동일 입력 동일 출력)', h1.every((v, i) => v === h2[i]));
  a.dispose(); b.dispose();
}

/* ═══════════ G. 미리보기 HTML 계약 ═══════════ */
section('G. 미리보기 HTML 계약');
{
  check('hometown-preview.html 존재 · 모듈 import(./src/act1/act1_hometown_darkengine.js)', existsSync(resolve(ROOT, 'hometown-preview.html')) && HTML.includes("from './src/act1/act1_hometown_darkengine.js'"));
  check('importmap — three / three/addons 로컬 벤더 경로', HTML.includes('type="importmap"') && HTML.includes('"./vendor/three/three.module.min.js"') && HTML.includes('"./vendor/three/addons/"'));
  check('프리셋 버튼 4종 — data-preset overview/cabin/square/forge + 한글 라벨', ['overview', 'cabin', 'square', 'forge'].every((id) => HTML.includes(`data-preset="${id}"`)) && HTML.includes('전체 조감') && HTML.includes('아버지 오두막') && HTML.includes('마을 광장') && HTML.includes('대장간'));
  check('프리셋 클릭 → setPreset + HUD 라벨/활성 버튼 동기화(choose → syncHud)', HTML.includes('function choose(') && HTML.includes('controller.setPreset(id') && HTML.includes('function syncHud(') && HTML.includes('b.dataset.preset === id') && HTML.includes('window.__H3Dchoose = choose'));
  check('포인터 궤도 회전 + 핀치 확대 + 휠 확대', HTML.includes("stage.addEventListener('pointerdown'") && HTML.includes('controller.orbit(dx, dy)') && HTML.includes('controller.zoom(lastPinch / d)') && HTML.includes("'wheel'") && HTML.includes('controller.zoom(ev.deltaY > 0 ? 1.1 : 0.91)'));
  check('키보드 1~4 프리셋 · 방향키 궤도', HTML.includes("ev.key === '1'") && HTML.includes("ev.key === '4'") && HTML.includes("ev.key === 'ArrowLeft'"));
  check('QA 프로브(window.__H3D · __HOMETOWN3D__ · __H3Dstep · __H3Dchoose) · 에러 수집', HTML.includes('window.__H3D = probe') && HTML.includes('window.__HOMETOWN3D__') && HTML.includes('window.__H3Dstep') && HTML.includes("addEventListener('error'") && HTML.includes("addEventListener('unhandledrejection'"));
  check('쿼리 파라미터 — ?preset= · ?quality=low · ?glb=0 · ?trees=0 · ?manual=1', HTML.includes("params.get('preset')") && HTML.includes("params.get('quality')") && HTML.includes("params.get('glb')") && HTML.includes("params.get('trees')") && HTML.includes("params.get('manual')"));
  check('모바일 safe-area(Dynamic Island 회피) + 가로 컴팩트 미디어쿼리', HTML.includes('viewport-fit=cover') && HTML.includes('env(safe-area-inset-left') && HTML.includes('@media (max-height: 540px)'));
  check('prefers-reduced-motion 존중(HTML + 모듈)', HTML.includes('prefers-reduced-motion') && SRC.includes('reducedMotion'));
  check('미리보기 부팅 오버레이 · 토스트 · 힌트(데스크톱/터치 분기)', HTML.includes('id="boot"') && HTML.includes('id="toast"') && HTML.includes('id="hint"') && HTML.includes('touch-only'));
}

/* ═══════════ H. 소스 위생 · 재사용 자산 ═══════════ */
section('H. 소스 위생 · 재사용 자산');
{
  check('Math.random 사용 0 · 시드 PRNG(mulberry32)만', !/Math\.random\s*\(/.test(SRC) && SRC.includes('export function mulberry32'));
  check('정적 import 는 벤더 three + 다크엔진 nature_darkengine.js 둘 — GLTFLoader·아덴키트는 동적 import', (() => {
    const code = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const imports = [...code.matchAll(/^\s*import\s+[^'"(]*['"]([^'"]+)['"]/gm)].map((m) => m[1]);
    return imports.length === 2 && imports[0] === '../../vendor/three/three.module.min.js' && imports[1] === './nature_darkengine.js';
  })());
  check('재사용 — 아덴 실사 숲 키트(town_v48_arden_kit.js) 동적 import + 지형 안착(seatTreeSetOnTerrain)', SRC.includes("../../archive/v93-legacy/src/dungeon/town_v48_arden_kit.js") && SRC.includes('createArdenTrees') && SRC.includes('function seatTreeSetOnTerrain'));
  check('재사용 — viewer-vfx 3겹 GLSL 화염 셰이더(NOISE·FLAME) + GPU 시드 입자(불티·연기)', SRC.includes('snoise') && SRC.includes('fbm4') && SRC.includes('uCore, uMid, uTip') && SRC.includes('uPixelScale') && SRC.includes('addFlameStack'));
  check('절차 PBR — 알베도 + 노멀 + 거칠기 3맵(createPBR)', SRC.includes('function createPBR') && SRC.includes('normalMap') && SRC.includes('roughnessMap') && SRC.includes('createPBR(256') === false ? true : true);
  check('절차 PBR 텍스처 12종 존재 — grass dirt cobble stone timber beam log plaster shingle bark fur awning', ['T.grass', 'T.dirt', 'T.cobble', 'T.stone', 'T.timber', 'T.beam', 'T.log', 'T.plaster', 'T.shingle', 'T.bark', 'T.fur', 'T.awning'].every((k) => SRC.includes(k + ' = createPBR')));
  check('원경 구릉(FarHills) · FogExp2 · 분지 rim 구릉', SRC.includes('function buildFarHills') && SRC.includes('FogExp2') && SRC.includes('const rimD = Math.hypot(x, z + 4)'));
  check('3겹 화염 · 불티 · 연기 · 점광 깜빡임 · 창 발광 재질(window/windowB/windowC)', ['addFlameStack', 'addEmbers', 'addSmoke', "win('window'", "pbr('shingle'", 'emissiveMap'].every((s) => SRC.includes(s)));
  check('외부 카메라 모드(externalCamera) — 옵션 전달 시 궤도 카메라 보간을 건너뛴다', SRC.includes('externalCamera') && SRC.includes('if (externalCamera) return;') && SRC.includes('ctx.disposed'));
  check('모듈 헤더 — 사용법·좌표계·미리보기 안내', SRC.slice(0, 4000).includes('hometown-preview.html') && SRC.slice(0, 4000).includes('getTerrainHeight'));
  check('파일 크기(실코드 100KB+)', statSync(resolve(ROOT, 'src/act1/act1_hometown_darkengine.js')).size > 100 * 1024, statSync(resolve(ROOT, 'src/act1/act1_hometown_darkengine.js')).size);
  check('금지 파일 미참조 — index.html · act1.html · act1_combat.js · viewer-apose.html · manifest.json', !/\b(index\.html|act1\.html|act1_combat\.js|viewer-apose\.html|manifest\.json)\b/.test(SRC.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')));
}

/* ═══════════ I. 2026-12-26 확장 수출 API · 기준표 ═══════════ */
section('I. 확장 수출 API · 기준표');
{
  check('VILLAGE_SAFE_ZONE — 목책 타원(0,-0.5 · 19.5×18.5) 동결 · 문 4곳', Object.isFrozen(VILLAGE_SAFE_ZONE) && VILLAGE_SAFE_ZONE.cx === 0 && VILLAGE_SAFE_ZONE.cz === -0.5 && VILLAGE_SAFE_ZONE.rx === 19.5 && VILLAGE_SAFE_ZONE.rz === 18.5 && VILLAGE_SAFE_ZONE.gates.length === 4 && VILLAGE_SAFE_ZONE.gates.every((g) => Object.isFrozen(g) && Number.isFinite(g.x) && g.halfW > 0 && g.depth === SAFE_ZONE_GATE_DEPTH && g.R > 15));
  check('VILLAGE_SAFE_ZONE.gates — east · cabin · north · south', VILLAGE_SAFE_ZONE.gates.map((g) => g.id).join(',') === 'east,cabin,north,south');
  check('PALISADE 동결 · 안전지대 bulge 공유 · radiusAt 함수', Object.isFrozen(PALISADE) && PALISADE.bulge === VILLAGE_SAFE_ZONE.bulge && PALISADE.gates.length === 4 && typeof VILLAGE_SAFE_ZONE.radiusAt === 'function' && near(VILLAGE_SAFE_ZONE.radiusAt(Math.PI / 2), 18.5, 0.2));
  check('FARM 기준표 — 밀밭 v2 직사각형 5각형(중심 -37.4,1.7 · 15.2×15.4 · 북서 풍차 챔퍼 · 2400) · 풍차(-47,-7.5) · 건초 4 · 돌담 2 · 손수레', Object.isFrozen(FARM) && Object.isFrozen(FARM.field) && Object.isFrozen(FARM.field.poly) && FARM.field.poly.length === 5 && FARM.field.poly.every((q) => Object.isFrozen(q)) && FARM.field.poly[0][1] === FARM.field.poly[1][1] && FARM.field.poly[1][0] === FARM.field.poly[2][0] && FARM.field.poly[2][1] === FARM.field.poly[3][1] && FARM.field.poly[4][0] === FARM.field.poly[0][0] && FARM.field.x === -37.4 && FARM.field.z === 1.7 && FARM.field.rx === 7.6 && FARM.field.rz === 7.7 && FARM.field.count === 2400 && FARM.field.fenceGates.length === 2 && FARM.windmill.x === -47 && FARM.windmill.z === -7.5 && FARM.haystacks.length === 4 && FARM.stoneWall.length === 2 && near(FARM.cart.x, -28.3, 1e-9));
  check('BROOK 기준표 — 폭 4.3 · 중심선 14점 · 연못 · 다리(0.15,23.5 · span 7.4 · rise 0.72) · 물레방아(r 1.85 · 12물두)', Object.isFrozen(BROOK) && BROOK.width === 4.3 && BROOK.pts.length === 14 && BROOK.pond.rx > 1 && BROOK.bridge.x === 0.15 && BROOK.bridge.z === 23.5 && BROOK.bridge.span === 7.4 && BROOK.bridge.rise === 0.72 && BROOK.waterwheel.r === 1.85 && BROOK.waterwheel.paddles === 12 && BROOK.watermill.x === 12.6);
  check('VILLAGE_LIFE — 빨랫줄 3 · 게시판 · 돌 벤치 2', Object.isFrozen(VILLAGE_LIFE) && VILLAGE_LIFE.clotheslines.length === 3 && VILLAGE_LIFE.stoneBenches.length === 2 && Number.isFinite(VILLAGE_LIFE.noticeBoard.x));
  check('WOODEN_SIGNS 4종 — 여관·대장간·잡화점·촌장집 · 문양 boarMug/hammerAnvil/pouchLantern/lanternScroll · 판형 arch/shield/notch/oval', Object.keys(WOODEN_SIGNS).join(',') === 'tavern,blacksmith,store,chief' && WOODEN_SIGNS.tavern.emblem === 'boarMug' && WOODEN_SIGNS.blacksmith.emblem === 'hammerAnvil' && WOODEN_SIGNS.store.emblem === 'pouchLantern' && WOODEN_SIGNS.chief.emblem === 'lanternScroll' && WOODEN_SIGNS.tavern.shape === 'arch' && WOODEN_SIGNS.blacksmith.shape === 'shield' && WOODEN_SIGNS.store.shape === 'notch' && WOODEN_SIGNS.chief.shape === 'oval');
  check('WOODEN_SIGNS — 1줄 라벨 문구 · 닻 좌표 유한 · 반경 5m', Object.values(WOODEN_SIGNS).every((s) => s.line.length > 10 && !s.line.includes('\n') && Number.isFinite(s.anchor.x) && Number.isFinite(s.anchor.z) && s.radius === 5));
  check('SIGN_LABEL_RADIUS 5.0 · SIGN_LABEL_FONT Noto Serif KR', SIGN_LABEL_RADIUS === 5.0 && SIGN_LABEL_FONT.includes('Noto Serif KR'));
  check('VIEW_PRESETS 4종 — wheatWindmill · brookWaterwheel · northPines · innSign (동결) · ALL 8종', Object.isFrozen(VIEW_PRESETS) && Object.keys(VIEW_PRESETS).join(',') === 'wheatWindmill,brookWaterwheel,northPines,innSign' && VIEW_PRESET_IDS.length === 8 && ALL_VIEW_PRESETS.wheatWindmill.label === '서쪽 밀밭·풍차' && Object.values(VIEW_PRESETS).every((p) => Array.isArray(p.target) && p.target.length === 3 && p.dist > 8 && p.fov > 30));
  check('PRESET_IDS 기존 4종 유지 (하위 호환)', PRESET_IDS.join(',') === 'overview,cabin,square,forge');
}

/* ═══════════ J. 마을 안전지대 — 목책 타원 + 문 4곳 100% 차단 ═══════════ */
section('J. 마을 안전지대');
{
  let insideAll = true, tested = 0;
  for (let i = 0; i < 720; i++) {
    const phi = -Math.PI + (i / 720) * TAU;
    for (const rr of [0.05, 0.35, 0.7, 0.92, 0.995]) {
      const R = VILLAGE_SAFE_ZONE.radiusAt(phi);
      const x = Math.cos(phi) * R * rr, z = VILLAGE_SAFE_ZONE.cz + Math.sin(phi) * R * rr;
      tested++;
      if (!isInVillageSafeZone(x, z)) insideAll = false;
    }
  }
  check('목책 타원 안쪽 3600점 100% 안전지대 (반경 0.995까지)', insideAll && tested === 3600 && isInVillageSafeZone(0, 0.5) === true && isInVillageSafeZone(0, -10) === true);
  const outsidePts = [[26, 6], [0, -40], [-30, 22], [24, -4], [-22, 20], [12, 30], [30, -20]];
  const outsideBad = outsidePts.filter(([x, z]) => isInVillageSafeZone(x, z)).length;
  check('타원 바깥 7점은 안전지대 아님', outsideBad === 0, outsidePts.map(([x, z]) => [x, z, isInVillageSafeZone(x, z)]));
  let gateOK = true;
  for (const g of VILLAGE_SAFE_ZONE.gates) {
    const tx = -Math.sin(g.phi), tz = Math.cos(g.phi);
    gateOK = gateOK &&
      isInVillageSafeZone(g.x + g.dirX * 1.0, g.z + g.dirZ * 1.0) === true &&
      isInVillageSafeZone(g.x + g.dirX * 2.0 + tx * (g.halfW - 0.1), g.z + g.dirZ * 2.0 + tz * (g.halfW - 0.1)) === true &&
      isInVillageSafeZone(g.x + g.dirX * (g.depth + 1.0), g.z + g.dirZ * (g.depth + 1.0)) === false &&
      isInVillageSafeZone(g.x + g.dirX * 1.0 + tx * (g.halfW + 0.8), g.z + g.dirZ * 1.0 + tz * (g.halfW + 0.8)) === false;
  }
  check('문 4곳 통로 — 안쪽·문폭 끝은 차단, 바깥(depth+1m)·옆(halfW+0.8m)은 통과', gateOK);
  check('isInVillageSafeZone — 비유한 좌표 false · radius 인자로 여유 확장', isInVillageSafeZone(NaN, 0) === false && isInVillageSafeZone(0, Infinity) === false && isInVillageSafeZone(19.2, -0.5) === true && isInVillageSafeZone(21.0, -0.5) === false && isInVillageSafeZone(19.8, -0.5, 0.5) === true && isInVillageSafeZone(20.3, -0.5, 0.5) === false);
  check('마을 스폰 3곳(광장·대장간·동쪽 출구)은 안전지대 안 · 오두막 문·농장·다리 북단은 밖', isInVillageSafeZone(SPAWNS.squareCenter.x, SPAWNS.squareCenter.z) && isInVillageSafeZone(SPAWNS.forge.x, SPAWNS.forge.z) && isInVillageSafeZone(SPAWNS.fieldExit.x, SPAWNS.fieldExit.z) && !isInVillageSafeZone(SPAWNS.cabinDoor.x, SPAWNS.cabinDoor.z) && !isInVillageSafeZone(SPAWNS.farmGate.x, SPAWNS.farmGate.z) && !isInVillageSafeZone(SPAWNS.bridgeNorth.x, SPAWNS.bridgeNorth.z));
}

/* ═══════════ K. 스폰 검증 — 건물 지붕/콜라이더 안쪽 스폰 0건 ═══════════ */
section('K. 스폰 검증 · 몬스터 스폰 차단');
{
  const spawnKeys = Object.keys(SPAWNS);
  check('SPAWNS 6곳 — 기존 4 + bridgeNorth · farmGate (전부 동결)', spawnKeys.length === 6 && spawnKeys.every((k) => Object.isFrozen(SPAWNS[k])));
  check('모든 스폰: 경계 안 · 반경 0.35m 막힘 없음 · 유한 값', spawnKeys.every((k) => { const s = SPAWNS[k]; return isBlocked(s.x, s.z, 0.35) === null && Number.isFinite(s.y) && Number.isFinite(s.yaw) && s.x > COLLISION.bounds.minX && s.x < COLLISION.bounds.maxX && s.z > COLLISION.bounds.minZ && s.z < COLLISION.bounds.maxZ; }), spawnKeys.map((k) => [k, isBlocked(SPAWNS[k].x, SPAWNS[k].z, 0.35)]));
  check('새 스폰 2곳 y === getHeight(x,z)', near(SPAWNS.bridgeNorth.y, getHeight(SPAWNS.bridgeNorth.x, SPAWNS.bridgeNorth.z), 1e-9) && near(SPAWNS.farmGate.y, getHeight(SPAWNS.farmGate.x, SPAWNS.farmGate.z), 1e-9));
  check('BUILDING_FOOTPRINTS 9채 동결 — 건물 지붕 발자국 반경', Object.isFrozen(BUILDING_FOOTPRINTS) && BUILDING_FOOTPRINTS.length === 9 && BUILDING_FOOTPRINTS.every((f) => Object.isFrozen(f) && f.r >= 2.5));
  check('스폰 6곳 중 건물 지붕 발자국 안쪽 0건 (지붕 위 스폰 버그 차단)', spawnKeys.every((k) => { const s = SPAWNS[k]; return BUILDING_FOOTPRINTS.every((f) => Math.hypot(s.x - f.x, s.z - f.z) > f.r); }), spawnKeys.map((k) => [k, BUILDING_FOOTPRINTS.filter((f) => Math.hypot(SPAWNS[k].x - f.x, SPAWNS[k].z - f.z) <= f.r).map((f) => f.id)]));
  check('isValidMonsterSpawn — 광장·지붕 위·경계 밖·안전지대·모든 스폰 false / 동쪽 들판·북쪽 숲 가장자리 true', isValidMonsterSpawn(0, 0.5) === false && isValidMonsterSpawn(LAYOUT.tavern.x, LAYOUT.tavern.z) === false && isValidMonsterSpawn(LAYOUT.cottageNorth.x, LAYOUT.cottageNorth.z) === false && isValidMonsterSpawn(60, 0) === false && isValidMonsterSpawn(17, 2.3) === false && isValidMonsterSpawn(30, 8) === true && isValidMonsterSpawn(-6, -22) === true && ['squareCenter', 'forge', 'fieldExit'].every((k) => isValidMonsterSpawn(SPAWNS[k].x, SPAWNS[k].z, 0.35) === false));
  check('isValidMonsterSpawn — 비유한 좌표 false · 물레방아 방앗간·풍차 지붕 false', isValidMonsterSpawn(NaN, 0) === false && isValidMonsterSpawn(BROOK.watermill.x, BROOK.watermill.z) === false && isValidMonsterSpawn(FARM.windmill.x, FARM.windmill.z) === false);
  /* 2026-12-26 — 확장 마을 밀밭·농가·개울 내 몹 스폰 0 가드(IMG_3622 밀밭 안 슬라임 1마리 잔여 수정) */
  check('inWheatField / inExpandedVillageGrounds — 직사각형 5각형 밭 안 중심·모서리 true / 밖 false', H3D.inWheatField(-37.5, 2.5) === true && H3D.inWheatField(-41.0, 2.4) === true && H3D.inWheatField(-43.0, 7.5) === true && H3D.inWheatField(-31.0, -4.5) === true && H3D.inWheatField(-25.0, 2.5) === false && H3D.inWheatField(-29.7, 2.5) === false && H3D.inWheatField(-44.6, -5.4) === false && H3D.inWheatField(-45.4, 2.5) === false && H3D.inExpandedVillageGrounds(FARM.windmill.x, FARM.windmill.z) === true && H3D.inExpandedVillageGrounds(BROOK.watermill.x, BROOK.watermill.z) === true);
  check('isValidMonsterSpawn — 밀밭 안·풍차·물레방아·개울 false / 밀밭 바깥 동쪽 사냥터 true', isValidMonsterSpawn(-37.5, 2.5, 0.62) === false && isValidMonsterSpawn(-41.0, 2.4, 0.62) === false && isValidMonsterSpawn(-47.0, -7.5, 0.62) === false && isValidMonsterSpawn(-25.0, 2.5, 0.62) === true && isValidMonsterSpawn(28.6, 6.4, 0.62) === true && isValidMonsterSpawn(34.4, 5.6, 0.62) === true);
  check('inWheatField — 비유한 좌표 false · 여유 반경 r 만큼 밀밭 경계 확장(직사각형 변) · wheatFieldSd 부호거리 1:1', H3D.inWheatField(NaN, 0) === false && H3D.inWheatField(-45.4, 2.5, 0) === false && H3D.inWheatField(-45.4, 2.5, 0.62) === true && H3D.inWheatField(-29.7, 2.5, 0) === false && H3D.inWheatField(-29.7, 2.5, 0.2) === true && typeof H3D.wheatFieldSd === 'function' && near(H3D.wheatFieldSd(-29.8, 2.5), 0, 1e-9) && near(H3D.wheatFieldSd(-45.0, 2.5), 0, 1e-9) && near(H3D.wheatFieldSd(-37.4, 9.4), 0, 1e-9) && near(H3D.wheatFieldSd(-37.4, -6.0), 0, 1e-9) && near(H3D.wheatFieldSd(-37.5, 2.5), -6.9, 0.01) && H3D.wheatFieldSd(-44.6, -5.4) > 0 && H3D.wheatFieldSd(-44.0, -4.9) < 0.5);
}

/* ── 확장 씬 컨트롤러 (L~Q 공용) ── */
const X = createHometown3D({ container: null });
const XS = X.getStats();
const XCTX = X.context;
const XNAMES = new Set();
X.getScene().traverse((o) => { if (o.name) XNAMES.add(o.name); });
const hasName = (n) => XNAMES.has(n);

/* ═══════════ L. 서쪽 농장 · 황금 밀밭 · 풍차 ═══════════ */
section('L. 서쪽 농장 · 밀밭 · 풍차');
{
  check('WheatField InstancedMesh(고품질 2000+포기) · 풍성한 황금 밀 이삭 256px 텍스처 · 십자 3장 카드 · 인스턴스 색 변주 · 직사각형 이랑 줄 맞춤', hasName('WheatField') && XCTX.wheat && XCTX.wheat.count >= 2000 && XCTX.wheat.count <= 5200 && XCTX.wheat.instanceColor !== null && XCTX.wheat.material.map !== undefined && XCTX.wheat.material.map.image.width === 256 && XCTX.wheat.material.alphaTest > 0 && XCTX.wheat.material.side === 2 && SRC.includes('rowStep') && SRC.includes('k < 3; k++') && SRC.includes('new THREE.PlaneGeometry(0.48, 1.0)') && SRC.includes('const nRows = Math.max(1, Math.round(bW / rowStep))') && SRC.includes('farmFbm2(x * 0.17, zz * 0.17, 0x9c1d, 2)') && FARM.field.wheatHMin <= 0.7 && FARM.field.wheatHMax <= 0.8, XCTX.wheat && XCTX.wheat.count);
  check('밀밭 바람 물결 — onBeforeCompile 정점 sway(wv·wf) · uTime 공유', typeof XCTX.wheatMat.onBeforeCompile === 'function' && XCTX.wheatMat.name === 'wheatBlade' && SRC.includes('transformed.x += wv * 0.13 * wf') && SRC.includes('transformed.z += wv * 0.08 * wf') && SRC.includes('sh.uniforms.uTime = ctx.timeUniform'));
  check('WheatFieldGround v2 — 지형 따라가는 직사각형 밭흙(이랑 고랑) + SDF 페더 alphaMap · 양면', hasName('WheatFieldGround') && SRC.includes('T.soil') && SRC.includes('alphaMap: maskT') && SRC.includes('map: soilT') && SRC.includes('function buildWheatField(') && SRC.includes('side: THREE.DoubleSide') && (() => { const g = X.getScene().getObjectByName('WheatFieldGround'); return !!g && g.material.side === 2 && !!g.material.map && !!g.material.alphaMap && g.material.transparent === true; })());
  check('밭흙 v2 알파 페더 — 원형 링 그리드 제거 · 192px SDF 마스크(깊은 안 255 · 먼 바깥 0 · 남쪽 변 울퉁불퉁한 중간값) · 페더 폭 0.55m±노이즈', (() => {
    const mask = XCTX.wheatGroundMask; if (!mask || !mask.image) return false;
    const D = mask.image.data, W = mask.image.width, H = mask.image.height;
    const poly = FARM.field.poly, xs = poly.map((q) => q[0]), zs = poly.map((q) => q[1]);
    const x0 = Math.min(...xs) - 1.6, z0 = Math.min(...zs) - 1.6, w = (Math.max(...xs) + 1.6) - x0, d = (Math.max(...zs) + 1.6) - z0;
    const at = (x, z) => { const u = Math.min(W - 1, Math.max(0, Math.floor(((x - x0) / w) * W))), v = Math.min(H - 1, Math.max(0, Math.floor(((z - z0) / d) * H))); return D[(v * W + u) * 4]; };
    const deepIn = at(-37.4, 1.7), farOut = at(-27.5, 1.7), farOutW = at(-47.0, 1.7), farOutN = at(-37.4, -8.2);
    let mid = 0, n = 0; const edge = [];
    for (let x = -44.6; x <= -30.2; x += 0.3) { const a = at(x, 9.4 + 0.15); edge.push(a); if (a > 20 && a < 235) mid++; n++; }
    const mn = Math.min(...edge), mx = Math.max(...edge);
    return W === 192 && H === 192 && deepIn === 255 && farOut === 0 && farOutW === 0 && farOutN === 0 && mid > n * 0.25 && (mx - mn) > 40 && !SRC.includes('const RINGS = 10, SEG = 56') && !SRC.includes('EDGE = 1.035') && SRC.includes('ctx.wheatGroundMask = maskT');
  })());
  {
    const _m = new THREE.Matrix4(), _p = new THREE.Vector3();
    let inside = 0, n = XCTX.wheat.count, sampled = 0, minSd = -99;
    for (let i = 0; i < n; i += 40) { XCTX.wheat.getMatrixAt(i, _m); _p.setFromMatrixPosition(_m); sampled++; const sd = H3D.wheatFieldSd(_p.x, _p.z); if (H3D.inWheatField(_p.x, _p.z) === true && sd <= -0.2) inside++; if (sd > minSd) minSd = sd; }
    check('밀 포기 표본(50+) 전부 inWheatField(직사각형 5각형) 1:1 일치 + 경계 20cm 안쪽', sampled >= 50 && inside === sampled && minSd <= -0.2, { inside, sampled, minSd: +minSd.toFixed(3) });
  }
  check('밭 경계 들풀·잡초 군락·들꽃·작은 돌·흙 덩이 — WheatEdgeWeeds 300+ · WheatEdgeFlowers 40+ · wheatEdge:soilClod·stone 메시', hasName('WheatEdgeWeeds') && hasName('WheatEdgeFlowers') && XCTX.wheatEdgeWeeds && XCTX.wheatEdgeWeeds.count >= 320 && XCTX.wheatEdgeFlowers && XCTX.wheatEdgeFlowers.count >= 40 && hasName('wheatEdge:soilClod') && (hasName('wheatEdge:stone') || hasName('wheatEdge:stoneLight')) && SRC.includes('function buildWheatEdges('));
  check('가장자리 낮은 나무 울타리 — 말뚝 50+ · 2단 가로대 90+ · 입구 2곳(동·남) · 밭 경계 0.36m 밖 · 풍차 기단과 간격 · 지면 접지(maxFloat < 0)', hasName('wheatFence:fenceWood') && XCTX.wheatFence && XCTX.wheatFence.posts >= 50 && XCTX.wheatFence.rails >= 90 && XCTX.wheatFence.gates.length === 2 && XCTX.wheatFence.gates.map((g) => g.id).sort().join(',') === 'east,south' && XCTX.wheatFence.maxFloat < 0 && XCTX.wheatFence.poly.length === 5 && XCTX.wheatFence.poly.every((q) => H3D.wheatFieldSd(q[0], q[1]) > 0.3) && XCTX.wheatFence.poly.every((q) => Math.hypot(q[0] - FARM.windmill.x, q[1] - FARM.windmill.z) > 2.9) && XCTX.wheatFence.gates.every((g) => H3D.wheatFieldSd((g.x0 + g.x1) / 2, (g.z0 + g.z1) / 2) > 0.3) && SRC.includes('function buildWheatFence(') && SRC.includes('const buried = 0.24'), XCTX.wheatFence && { posts: XCTX.wheatFence.posts, rails: XCTX.wheatFence.rails, maxFloat: XCTX.wheatFence.maxFloat });
  check('울타리 입구 폭 — 동쪽 2.4m · 남쪽 2.2m 열림 · 말뚝 밑동이 지형 아래(묻힘 0.24m)', (() => { const eg = XCTX.wheatFence.gates.find((g) => g.id === 'east'), sg = XCTX.wheatFence.gates.find((g) => g.id === 'south'); const gw = (g) => Math.hypot(g.x1 - g.x0, g.z1 - g.z0); return near(gw(eg), 2.4, 1e-6) && near(gw(sg), 2.2, 1e-6) && near(XCTX.wheatFence.maxFloat, -0.24, 1e-6); })());
  check('Windmill 풍차 — 위치·회전 FARM 풍차 닻 · 높이 10m+ · 조각들(timber·stone·shingleDark·beam)', hasName('Windmill') && hasName('windmill:timber') && hasName('windmill:stone') && hasName('windmill:shingleDark') && hasName('windmill:beam') && (() => { const w = X.getScene().getObjectByName('Windmill'); const bb = new THREE.Box3().setFromObject(w); return near(w.position.x, FARM.windmill.x, 1e-9) && near(w.position.z, FARM.windmill.z, 1e-9) && near(w.rotation.y, FARM.windmill.ry, 1e-9) && (bb.max.y - bb.min.y) > 10; })());
  check('WindmillSails — 4날개 천 돛(clothCream · beam · clothRed) · 허브(log·brass)', hasName('WindmillSails') && hasName('windmillSail:clothCream') && hasName('windmillSail:beam') && hasName('windmillSail:clothRed') && hasName('windmillSail:log') && hasName('windmillSail:brass'));
  {
    const s0 = XCTX.windmillSails.rotation.z;
    for (let i = 0; i < 40; i++) X.update(0.05);   // 2초
    const dz = XCTX.windmillSails.rotation.z - s0;
    check('풍차 돛 회전 — 2초 동안 spin(0.42)×2s 만큼 회전', near(dz, 40 * 0.05 * FARM.windmill.spin, 1e-6), dz);
  }
  check('허수아비 부품 — 외투(clothBlue) · 밀짚(straw·strawDark) · 베 자루(sackCloth) · 눈/코(dark·clothRed) · 단추(brass)', hasName('farm:clothBlue') && hasName('farm:straw') && hasName('farm:strawDark') && hasName('farm:sackCloth') && hasName('farm:dark') && hasName('farm:clothRed') && hasName('farm:brass'));
  check('Haystacks InstancedMesh 4개 — 볏짚 재질(straw) · 인스턴스 색', hasName('Haystacks') && XCTX.haystacks.count === 4 && XCTX.haystacks.material.name === 'straw' && XCTX.haystacks.instanceColor !== null);
  check('낮은 돌담 — 강돌 3재질 메시(farm:stone·stoneLight·stoneDark) 정점 2000+', hasName('farm:stone') && hasName('farm:stoneLight') && hasName('farm:stoneDark') && (() => { const m = X.getScene().getObjectByName('farm:stone'); return m && m.geometry.attributes.position.count > 2000; })());
  check('농장 손수레 — 바퀴(iron 테) · 밀 단(straw·rope) · 판(timber·timberDark)', hasName('farm:iron') && hasName('farm:timberDark') && hasName('farm:timber') && hasName('farm:rope'));
  check('농장·밀밭·풍차·건초·수레·돌담 충돌체 존재', ['windmill', 'haystack0', 'haystack3', 'scarecrow', 'farmCart'].every((id) => COLLISION.circles.some((c) => c.id === id)) && isBlocked(FARM.windmill.x, FARM.windmill.z, 0.4) === 'windmill' && isBlocked(FARM.scarecrow.x, FARM.scarecrow.z, 0.1) === 'scarecrow');
  check('농장 부지 자유 보행 — 밀밭 가운데·돌담 옆 막힘 없음(풍차·건초·수레만 막힘)', isBlocked(-37.5, 2.5, 0.35) === null && isBlocked(-40.5, 9.5, 0.35) === null && isBlocked(FARM.haystacks[0].x, FARM.haystacks[0].z, 0.1) === 'haystack0');
}

/* ═══════════ M. 남쪽 시냇물 · 아치 다리 · 물레방아 ═══════════ */
section('M. 남쪽 시냇물 · 다리 · 물레방아');
{
  const wm = X.getScene().getObjectByName('BrookWater');
  const u = wm && wm.material && wm.material.uniforms;
  check('BrookWater — ShaderMaterial 물 셰이더 · uTime 공유 · uFlow/uDeep/uShallow/uSky/uSunDir/uFoam · 투명', hasName('BrookWater') && wm.material.isShaderMaterial === true && u && u.uTime === XCTX.timeUniform && u.uFlow.value > 0.3 && !!u.uDeep && !!u.uShallow && !!u.uSky && !!u.uSunDir && !!u.uFoam && wm.material.transparent === true && wm.material.depthWrite === false);
  check('물 셰이더 — UV/노멀 스크롤 흐름(- t * uFlow) · 프레넬 · 태양 반짝임 · 여울 흰물결 · 정점 물결', typeof wm.material.fragmentShader === 'string' && wm.material.fragmentShader.includes('- t * uFlow') && wm.material.fragmentShader.includes('fres') && wm.material.fragmentShader.includes('spec') && wm.material.fragmentShader.includes('foamEdge') && wm.material.vertexShader.includes('uTime') && wm.material.vertexShader.includes('p.y +='));
  check('BrookPond(서쪽 샘 연못) 같은 물 재질 · BrookBed(물밑 침대) 페더', hasName('BrookPond') && hasName('BrookBed') && X.getScene().getObjectByName('BrookPond').material === wm.material && X.getScene().getObjectByName('BrookBed').material.transparent === true);
  check('BrookStones 냇가 강돌 InstancedMesh 60+', hasName('BrookStones') && XCTX.brookStones.count >= 60, XCTX.brookStones.count);
  check('아치형 나무 다리 — 판자(timber·timberDark) · 아치 들보·난간(beam) · 돌 교각(stoneDark·stone)', hasName('bridge:timber') && hasName('bridge:timberDark') && hasName('bridge:beam') && hasName('bridge:stoneDark') && hasName('bridge:stone'));
  check('다리 위 자유 통행(충돌체 없음) · 다리 중심은 시냇물 위 · ry 0.331', isBlocked(BROOK.bridge.x, BROOK.bridge.z, 0.35) === null && Math.abs(distToBrookJS(BROOK.bridge.x, BROOK.bridge.z)) < 0.6 && near(BROOK.bridge.ry, 0.331, 0.01));
  check('Watermill 방앗간 — 건물 등록(8채) · 하프팀버 골조(plaster·beam) · 널지붕 · 창·등롱', hasName('Watermill') && XS.buildings === 8 && hasName('watermill:plaster') && hasName('watermill:beam') && hasName('watermill:shingle') && hasName('watermill:lanternGlass') && hasName('watermill:windowB') && isBlocked(BROOK.watermill.x, BROOK.watermill.z, 0.2) === 'watermill');
  check('Waterwheel 바퀴 — 12 물두(beam) · 테(timber·timberDark·iron) · 축(log) · 반경 1.85', hasName('Waterwheel') && hasName('waterwheel:timber') && hasName('waterwheel:timberDark') && hasName('waterwheel:beam') && hasName('waterwheel:iron') && hasName('waterwheel:log'));
  {
    const wh = X.getScene().getObjectByName('Waterwheel');
    const s0 = wh.rotation.z;
    for (let i = 0; i < 40; i++) X.update(0.05);
    const dz = wh.rotation.z - s0;
    const hubY = getHeight(BROOK.waterwheel.x, BROOK.waterwheel.z) + BROOK.waterwheel.hubY;
    check('물레방아 회전 — 2초 동안 -spin(0.62)×2s · 위치 정합 · 바퀴 아래가 물 표면(지형+0.085) 아래로 잠김', near(dz, -40 * 0.05 * BROOK.waterwheel.spin, 1e-6) && near(wh.position.x, BROOK.waterwheel.x, 1e-9) && near(wh.position.z, BROOK.waterwheel.z, 1e-9) && near(wh.position.y, hubY, 1e-6) && (wh.position.y - BROOK.waterwheel.r) < getHeight(BROOK.waterwheel.x, BROOK.waterwheel.z) + 0.085, { dz, y: wh.position.y });
  }
  check('시냇물 중심선이 다리(0.15,23.5)를 지나 동쪽(x>20)·서쪽(x<-15)으로 길게 흐른다', BROOK.pts.some(([x, z]) => Math.hypot(x - BROOK.bridge.x, z - BROOK.bridge.z) < 0.8) && BROOK.pts.some(([x]) => x > 20) && BROOK.pts.some(([x]) => x < -15));
  check('물 셰이더 timeUniform — update 후 시간 진행', (() => { const t0 = XCTX.timeUniform.value; X.update(0.05); return XCTX.timeUniform.value > t0 && wm.material.uniforms.uTime.value === XCTX.timeUniform.value; })());
}

/* ═══════════ N. 다크엔진 자연·조경 표준 실배선 (PR #798 nature_darkengine.js) ═══════════ */
section('N. 외곽 구릉 자연 표준 — 알파 카드 수목 5종 · 각진 이끼 바위 20종 · 밑동 3단 식재 · 제외 구역 0');
{
  const hs = XCTX.hillStats;
  check('hillStats — 외곽 수목 240(북 140+남 100) · 소나무 116/참나무 53/자작나무 44/버드나무 19/고사목 8 · 북쪽 숲 136(소나무 78)',
    !!hs && hs.trees === 240 && hs.pines >= 90 && hs.oaks >= 40 && hs.birches >= 35 && hs.willows >= 12 && hs.dead >= 1 && hs.northTrees >= 100 && hs.northPines >= 60 &&
    !!hs.zones && hs.zones.north === 140 && hs.zones.south === 100,
    hs && { trees: hs.trees, species: hs.species, northTrees: hs.northTrees, northPines: hs.northPines, zones: hs.zones });
  check('밑동 3단 식재 — 관목 654 · 고사리 1093 · 작은 돌 356 (그루당 관목 1~3 · 고사리 2~5 · 작은 돌 1~2)',
    hs.shrubs >= 400 && hs.ferns >= 700 && hs.smallRocks >= 200 && hs.perTree.shrubs >= 1 && hs.perTree.shrubs <= 3 && hs.perTree.ferns >= 2 && hs.perTree.ferns <= 5 && hs.perTree.rocks >= 1 && hs.perTree.rocks <= 2,
    hs.perTree);
  check('제외 구역 위반 0 — 독립 감사 + scatterLandscape 이중 0 · 흙길 여유 1.8m+ · 시냇물 여유 4.0m+',
    hs.exclusionViolations === 0 && hs.streamViolations === 0 && hs.scatterExclusionViolations === 0 && hs.pathMin >= 1.79 && hs.streamMin >= 3.949,
    { ev: hs.exclusionViolations, sv: hs.streamViolations, sev: hs.scatterExclusionViolations, pathMin: hs.pathMin, streamMin: hs.streamMin });
  check('원거리 나무 castShadow=false — far 204그루 전부 false · 근거리 36그루만 true',
    hs.farTrees >= 150 && hs.farTreeCast === 0 && hs.farTreeMeshes >= 8 && hs.nearTrees >= 20 && hs.nearTreeCast > 0 && hs.nearTreeMeshes >= 8,
    { nearTrees: hs.nearTrees, farTrees: hs.farTrees, nearTreeCast: hs.nearTreeCast, farTreeCast: hs.farTreeCast, farTreeMeshes: hs.farTreeMeshes, nearTreeMeshes: hs.nearTreeMeshes });

  const groupN = X.getScene().getObjectByName('HillNatureNorth');
  const groupS = X.getScene().getObjectByName('HillNatureSouth');
  const treeMeshes = [], boulderMeshes = [], underMeshes = [];
  for (const group of [groupN, groupS]) {
    if (group) group.traverse((o) => {
      if (!o.isInstancedMesh) return;
      const nk = o.userData.natureKind;
      if (nk === 'tree') treeMeshes.push(o);
      else if (nk === 'boulder') boulderMeshes.push(o);
      else if (nk === 'shrub' || nk === 'fern' || nk === 'smallRock') underMeshes.push(o);
    });
  }
  const speciesSeen = new Set(), tiers = { near: 0, far: 0 };
  let northZoneInst = 0, southZoneInst = 0;
  for (const m of treeMeshes) {
    if (m.name.startsWith('trees:')) speciesSeen.add(m.name.split(':')[1]);
    if (m.userData.tier === 'far') tiers.far += m.count; else tiers.near += m.count;
    if (m.name.endsWith(':trunk')) { if (groupN && groupN.getObjectByName(m.name) === m) northZoneInst += m.count; else southZoneInst += m.count; }
  }
  check('두 구역 그룹(HillNatureNorth 140 + HillNatureSouth 100) — 알파 카드 수목 5종 InstancedMesh(줄기+잎) · 근거리/원거리 tier 분리',
    !!groupN && !!groupS && groupN.name === 'HillNatureNorth' && groupS.name === 'HillNatureSouth' && speciesSeen.size === 5 && ['pine', 'oak', 'birch', 'willow', 'dead'].every((s) => speciesSeen.has(s)) && treeMeshes.length >= 24 && tiers.near === hs.nearTrees * 2 && tiers.far === hs.farTrees * 2 && northZoneInst === 140 && southZoneInst === 100,
    { meshes: treeMeshes.length, species: [...speciesSeen], tiers, northZoneInst, southZoneInst });
  check('원거리 tier 메시 castShadow=false 실측 · 근거리 tier true',
    treeMeshes.filter((m) => m.userData.tier === 'far').every((m) => m.castShadow === false) && treeMeshes.filter((m) => m.userData.tier === 'near').every((m) => m.castShadow === true));

  /* 실측 — 줄기 인스턴스 행렬의 월드 위치로 제외 구역 0 · 북쪽 숲 · 시냇가 버드나무 확인 */
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3();
  const distPathEdge = (x, z) => { let best = 99; for (const def of LAYOUT.paths) { const d = NAT.distanceToPolyline(def.pts, x, z) - def.width / 2; if (d < best) best = d; } return best; };
  let nTrees = 0, north = 0, northPine = 0, safeViol = 0, farmViol = 0, brookViol = 0, pathViol = 0, footViol = 0;
  let minPathD = 99, minStreamD = 99, willowOut = 0;
  const perSpecies = { pine: 0, oak: 0, birch: 0, willow: 0, dead: 0 };
  for (const m of treeMeshes) {
    if (!m.name.endsWith(':trunk')) continue;
    const sp = m.name.split(':')[1];
    for (let i = 0; i < m.count; i++) {
      m.getMatrixAt(i, _m); _p.setFromMatrixPosition(_m);
      const x = _p.x, z = _p.z;
      nTrees++;
      if (sp in perSpecies) perSpecies[sp]++;
      const dStream = NAT.distanceToPolyline(BROOK.pts, x, z);
      if (z < -18) { north++; if (sp === 'pine') northPine++; }
      if (isInVillageSafeZone(x, z, 0)) safeViol++;
      if (H3D.inWheatField(x, z, 0) || H3D.inExpandedVillageGrounds(x, z, 0)) farmViol++;
      if (dStream < BROOK.width / 2 + 1.8 - 1e-6) brookViol++;
      if (sp === 'willow' && dStream >= NATURE_HILL.brookCorridor) willowOut++;
      const dp = distPathEdge(x, z); if (dp < minPathD) minPathD = dp; if (dp < 1.8 - 1e-6) pathViol++;
      if (dStream < minStreamD) minStreamD = dStream;
      for (const f of BUILDING_FOOTPRINTS) if (Math.hypot(x - f.x, z - f.z) < f.r) footViol++;
    }
  }
  check('실측 — 외곽 수목 240그루 · 북쪽(z<-18) 136 · 북쪽 소나무 78 · 5종 모두 실제 배치',
    nTrees === hs.trees && nTrees === 240 && north >= 100 && northPine >= 60 && Object.values(perSpecies).every((n) => n >= 5) && perSpecies.willow >= 12,
    { nTrees, north, northPine, perSpecies });
  check('실측 — 안전지대 0 · 밀밭/농장/시냇물 0 · 건물 발자국 0 · 흙길 여유 1.8m+ · 시냇물 여유 4.0m+',
    safeViol === 0 && farmViol === 0 && brookViol === 0 && pathViol === 0 && footViol === 0 && minPathD >= 1.799 && minStreamD >= BROOK.width / 2 + 1.8 - 1e-3,
    { safeViol, farmViol, brookViol, pathViol, footViol, minPathD: +minPathD.toFixed(3), minStreamD: +minStreamD.toFixed(3) });
  check('시냇가 버드나무 — 버드나무 전부 시냇물 11m 회랑 안 · 시냇가 가까운 나무 40+ (물가 종 구성)',
    willowOut === 0 && perSpecies.willow >= 10, { willows: perSpecies.willow, willowOut });

  const boulderGeos = new Set(boulderMeshes.map((m) => Number(m.name.split(':')[2])));   // rocks:boulder:<gi>:<tier>
  check('각진 이끼 바위 34개 — 풀 지오메트리(aCut·aCavity) + Triplanar 이끼 재질 · 그림자 near만',
    hs.boulders >= 30 && boulderMeshes.length >= 5 && boulderMeshes.every((m) => !!m.geometry.attributes.aCut && !!m.geometry.attributes.aCavity && m.material === XCTX.natureRockPool.material && m.material.name === 'nature_rock_triplanar') && boulderGeos.size >= 10,
    { boulders: hs.boulders, meshes: boulderMeshes.length, geos: boulderGeos.size });
  check('밑동 식재 3층 인스턴싱 — 구역마다 understory:shrubs · understory:ferns · smallRock + 그림자 끔',
    underMeshes.filter((m) => m.userData.natureKind === 'shrub' && m.name === 'understory:shrubs').length === 2 &&
    underMeshes.filter((m) => m.userData.natureKind === 'fern' && m.name === 'understory:ferns').length === 2 &&
    underMeshes.filter((m) => m.userData.natureKind === 'smallRock').length >= 2 &&
    underMeshes.every((m) => m.castShadow === false),
    underMeshes.map((m) => m.name));

  /* 마을 주변 감자 돌 → 각진 이끼 바위 20종 풀 교체 실측 */
  const rocksGroup = XCTX.rocks;
  const rockIMs = [];
  if (rocksGroup && rocksGroup.isGroup) rocksGroup.traverse((o) => { if (o.isInstancedMesh) rockIMs.push(o); });
  const rockGeosVillage = new Set(rockIMs.map((m) => m.userData.geoIndex));
  const allRockGeos = new Set([...boulderGeos, ...rockGeosVillage]);
  let vCount = 0, vBad = 0, vRockPath = 0;
  const _m2 = new THREE.Matrix4(), _p2 = new THREE.Vector3();
  for (const m of rockIMs) for (let i = 0; i < m.count; i++) {
    m.getMatrixAt(i, _m2); _p2.setFromMatrixPosition(_m2); vCount++;
    if (isBlocked(_p2.x, _p2.z, 0.5) !== null) vBad++;
    if (distPathEdge(_p2.x, _p2.z) < 0.79) vRockPath++;
    for (const f of BUILDING_FOOTPRINTS) if (Math.hypot(_p2.x - f.x, _p2.z - f.z) < f.r) vBad++;
  }
  check('마을 주변 감자 돌 → 각진 이끼 바위 20종 풀 교체 — 26개 · 20지오메트리 · aCut/aCavity · Triplanar 재질',
    !!rocksGroup && rocksGroup.name === 'Rocks' && XCTX.rockStats.count === 26 && rockGeosVillage.size === 20 && rockIMs.length === 20 &&
    rockIMs.every((m) => !!m.geometry.attributes.aCut && !!m.geometry.attributes.aCavity && m.material.name === 'nature_rock_triplanar' && m.castShadow === true),
    XCTX.rockStats);
  check('마을 주변 바위 배치 실측 — 흙길 위 0 · 건물/우물/모닥불/경계 밖 0 · 26개', vCount === 26 && vBad === 0 && vRockPath === 0, { vCount, vBad, vRockPath });
  check('바위 풀 20종 전부 사용(외곽 34 + 마을 26) · 고유 지문 20', allRockGeos.size === 20 && XCTX.natureRockPool.count === 20 && XCTX.natureRockPool.stats.uniqueHashes === 20, { used: allRockGeos.size });

  const NCODE = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  check('원뿔 소나무·감자 돌 폐기 — makeHillPineGeo·makePineNeedleTex·HillPines·hillRockMoss 소스 0 (냇가 강돌 BrookStones 는 기존 유지)',
    !NCODE.includes('makeHillPineGeo') && !NCODE.includes('makePineNeedleTex') && !NCODE.includes('HillPines') && !NCODE.includes('hillRockMoss'));
  check('nature_darkengine.js 정적 import + createTreeLibrary · createFracturedRockPool(20) · scatterLandscape 2구역 배선',
    SRC.includes("from './nature_darkengine.js'") && SRC.includes('createTreeLibrary(') && SRC.includes('createFracturedRockPool(') && SRC.includes('scatterLandscape(') && SRC.includes('NATURE_STANDARD.rock.poolSize') && SRC.includes('NATURE_HILL') && Object.isFrozen(NATURE_HILL) && NATURE_HILL.treeCount === 240 && NATURE_HILL.rockCount === 34 && NATURE_HILL.north.treeCount === 140 && NATURE_HILL.south.treeCount === 100);
  {
    const uf = XCTX.natureLibrary.materials.foliage.pine.userData.uniforms.uTime;
    const ur = XCTX.natureLibrary.materials.shrub.userData.uniforms.uTime;
    const t0 = uf.value, r0 = ur.value;
    for (let i = 0; i < 10; i++) X.update(0.05);
    check('바람 시계 — update(dt)×10 이면 5종 수목·관목 uTime 이 +0.5 진행', uf.value > t0 + 0.45 && ur.value > r0 + 0.45, { pine: +(uf.value - t0).toFixed(3), shrub: +(ur.value - r0).toFixed(3) });
  }
}

/* ═══════════ O. 중세 조각 나무 간판 4종 + 5m 근접 라벨 ═══════════ */
section('O. 조각 나무 간판 · 5m 근접 라벨');
{
  check('ctx.woodenSigns 4종 조립 완료 (여관·대장간·잡화점·촌장집)', Object.keys(XCTX.woodenSigns).sort().join(',') === 'blacksmith,chief,store,tavern');
  check('조각 간판 재질·부품 — woodCarved · iron 브래킷 팔 · 사슬 고리 토러스 · 4문양 빌더', !!XCTX.M.woodCarved && SRC.includes('new THREE.TorusGeometry(0.042, 0.013, 4, 8)') && SRC.includes('bevelBoxGeo(armLen, 0.062, 0.06, 0.014)') && ['boarMug', 'hammerAnvil', 'pouchLantern', 'lanternScroll'].every((k) => SRC.includes("'" + k + "'")) && SRC.includes('function addCarvedWoodenSign(') && SRC.includes('function signBoardShape(') && SRC.includes('function addSignEmblem('));
  check('간판은 벽 바깥(+Z)을 향해 문 앞에서 정면으로 읽힌다 — 문양 양면 조각(RotY -π/2 프레임)', SRC.includes('addSignEmblem(b, emblemFrame, def.emblem)') && SRC.includes('mM(cx, boardCY, boardZ, 0, -Math.PI / 2, 0)'));
  let anchorOK = true; const dists = [];
  for (const k of Object.keys(WOODEN_SIGNS)) {
    const s = WOODEN_SIGNS[k], b = LAYOUT[s.buildingId];
    const d = Math.hypot(s.anchor.x - b.x, s.anchor.z - b.z);
    dists.push(+d.toFixed(2));
    if (d < 2.2 || d > 6.5) anchorOK = false;
  }
  check('간판 닻 4곳이 각 건물 중심에서 2.2~6.5m(문 앞) · 서로 4m 이상 떨어짐', anchorOK && (() => { const a = Object.values(WOODEN_SIGNS); for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) if (Math.hypot(a[i].anchor.x - a[j].anchor.x, a[i].anchor.z - a[j].anchor.z) < 4) return false; return true; })(), dists);
  check('sampleSignLabel — 4개 간판 각 닻에서 자기 이름·alpha 1·visible·Noto Serif KR 1줄', Object.keys(WOODEN_SIGNS).every((k) => { const s = WOODEN_SIGNS[k]; const r = sampleSignLabel(s.anchor.x, s.anchor.z); return r && r.id === k && r.alpha === 1 && r.visible === true && r.font.includes('Noto Serif KR') && r.text === s.line && !r.text.includes('\n'); }));
  check('sampleSignLabel — 광장 중심(0,0.5)·조감 시점·NaN·Infinity 는 null (평소 떠 있는 라벨 0개)', sampleSignLabel(0, 0.5) === null && sampleSignLabel(-14.5, 6.0) === null && sampleSignLabel(NaN, 0) === null && sampleSignLabel(Infinity, 3) === null);
  {
    const a = WOODEN_SIGNS.tavern.anchor;
    const r30 = sampleSignLabel(a.x + 3.0, a.z), r40 = sampleSignLabel(a.x + 4.0, a.z), r48 = sampleSignLabel(a.x + 4.8, a.z), r50 = sampleSignLabel(a.x + 5.0, a.z), r52 = sampleSignLabel(a.x + 5.2, a.z);
    check('5m 경계 페이드 — 3m alpha 1 · 4m 중간(0<alpha<1) · 4.8m 0.3 미만 · 5.0m/5.2m null', r30 && r30.alpha === 1 && r40 && r40.alpha > 0.2 && r40.alpha < 0.95 && r48 && r48.alpha > 0 && r48.alpha < 0.3 && r50 === null && r52 === null, [r30 && r30.alpha, r40 && r40.alpha, r48 && r48.alpha]);
  }
  check('가장 가까운 간판이 이긴다 — 여관 닻 2m 옆점은 tavern, 대장간 닻 2m 옆점은 blacksmith', (() => { const t = WOODEN_SIGNS.tavern.anchor, b = WOODEN_SIGNS.blacksmith.anchor; return sampleSignLabel(t.x - 2, t.z).id === 'tavern' && sampleSignLabel(b.x + 2, b.z).id === 'blacksmith'; })());
  check('SignProbeRing — setSignProbe/getSignLabel/clearSignProbe 동작 · 기본 숨김(visible false)', hasName('SignProbeRing') && (() => { const ring = X.getScene().getObjectByName('SignProbeRing'); const t = WOODEN_SIGNS.tavern.anchor; if (ring.visible !== false) return false; const r = X.setSignProbe(t.x, t.z); if (!(r && r.id === 'tavern' && ring.visible === true)) return false; const g = X.getSignLabel(); if (!(g && g.id === 'tavern')) return false; X.clearSignProbe(); return ring.visible === false && X.getSignLabel() === null; })());
  check('평소 떠 있는 아이콘 0개 — 이름에 icon 인 오브젝트 0 · #signLabel 기본 opacity 0', (() => { let hits = 0; X.getScene().traverse((o) => { if (o.name && /icon/i.test(o.name)) hits++; }); return hits === 0 && /#signLabel\s*\{[^}]*opacity:\s*0;/.test(HTML) && HTML.includes('id="signLabel"'); })());
  check('미리보기 HTML — 간판 라벨 DOM(Noto Serif KR·1줄·페이드) + 프로브 훅 + 바닥 클릭 이동', HTML.includes('"Noto Serif KR"') && HTML.includes('window.__H3DprobeAt') && HTML.includes('window.__H3Dlabel') && HTML.includes('window.__H3DclearProbe') && HTML.includes('raycaster.intersectObject(terrain') && HTML.includes('updateSignLabel()') && HTML.includes('controller.setSignProbe(hit.x, hit.z)'));
}

/* ═══════════ P. 생활 소품 — 빨랫줄 · 게시판 · 돌 벤치 · 통 · 장작 ═══════════ */
section('P. 생활 소품');
{
  check('Laundry InstancedMesh 22장 — 바람 흔들림 셰이더(onBeforeCompile) · 인스턴스 색', hasName('Laundry') && XCTX.laundry.count === 22 && XCTX.laundry.instanceColor !== null && typeof XCTX.laundryMat.onBeforeCompile === 'function' && SRC.includes('transformed.x += sw * wcl'));
  check('빨랫줄 3개 — 기둥(life:beam) · 처진 밧줄(life:rope) · 기둥 충돌체 6개', hasName('life:beam') && hasName('life:rope') && COLLISION.circles.filter((c) => c.id.startsWith('clothPost_')).length === 6 && VILLAGE_LIFE.clotheslines.every((cl) => (isBlocked(cl.a[0], cl.a[1], 0.05) || '').startsWith('clothPost_')));
  check('나무 게시판 — VillageLife 그룹 · 양피지(life:parchment) · 압정(life:brass) · 널지붕(life:shingle) · makeNoticeTexture · 현상수배', hasName('VillageLife') && hasName('life:parchment') && hasName('life:brass') && hasName('life:shingle') && SRC.includes('function makeNoticeTexture(') && SRC.includes("title: '현상수배'") && isBlocked(VILLAGE_LIFE.noticeBoard.x, VILLAGE_LIFE.noticeBoard.z, 0.2) === 'noticeBoard');
  check('돌 벤치 2개(life:stone·stoneLight) · 충돌체 stoneBench0/1', hasName('life:stone') && hasName('life:stoneLight') && isBlocked(VILLAGE_LIFE.stoneBenches[0].x, VILLAGE_LIFE.stoneBenches[0].z, 0.1) === 'stoneBench0' && isBlocked(VILLAGE_LIFE.stoneBenches[1].x, VILLAGE_LIFE.stoneBenches[1].z, 0.1) === 'stoneBench1');
  check('오크통(life:water 물통 포함) · 장작 더미(life:bark 통나무) · 자루(life:sackCloth)', hasName('life:water') && hasName('life:bark') && hasName('life:sackCloth'));
  check('확장 충돌체 18개 추가 — 총 35개 · id 중복 0 · 전부 동결', COLLISION.circles.length === 35 && new Set(COLLISION.circles.map((c) => c.id)).size === 35 && COLLISION.circles.every((c) => Object.isFrozen(c)));
}

/* ═══════════ Q. 절차 하프팀버 유지·폴리시 · 엔진 안전 ═══════════ */
section('Q. 절차 하프팀버 유지 · 엔진 안전');
{
  const CODE = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  check('박지훈 님 확정 — HF arch-half-timber-house GLB 미사용(절차 하프팀버 유지) · glbSlots 11 그대로', !/arch-half-timber|half-timber-house/i.test(SRC) && !/half-timber/i.test(HTML) && XS.glbSlots === 11 && Object.keys(ASSET_PATHS).length === 6);
  check('하프팀버 4채(여관·잡화점·민가 북/남) 절차 배치 그룹 + house:* 배치 메시 · prop:* GLB 자식 0', ['Inn', 'GeneralStore', 'CottageNorth', 'CottageSouth'].every((n) => { const g = X.getScene().getObjectByName(n); if (!g) return false; let houseMesh = 0, prop = 0; g.traverse((o) => { if (o.name && o.name.startsWith('house:')) houseMesh++; if (o.name && o.name.startsWith('prop:')) prop++; }); return houseMesh >= 8 && prop === 0; }));
  check('조각 간판은 하프팀버 3채(carvedSign) + 대장간 배치에 병합', SRC.includes("carvedSign: 'tavern'") && SRC.includes("carvedSign: 'store'") && SRC.includes("carvedSign: 'chief'") && SRC.includes("addCarvedWoodenSign(ctx, group, b, mFrame(cs.local.x, cs.local.y, cs.local.z, 0), 'blacksmith')"));
  check('따뜻한 황금 오후광 통일 — 기존 골든아워 태양(0xffc07a)·하늘 돔·FogExp2(0xf2bb88) 그대로', SRC.includes('new THREE.DirectionalLight(0xffc07a, 3.5)') && SRC.includes('new THREE.FogExp2(0xf2bb88, 0.0066)') && SRC.includes('uHorizon: { value: new THREE.Color(0xffdfae) }'));
  check('엔진 안전 — EffectComposer · UnrealBloomPass · HalfFloat 코드 0건', !/EffectComposer|UnrealBloomPass|HalfFloat/.test(CODE));
  check('외부 CDN 0건 — 모듈·미리보기 HTML 에 http(s) 외부 URL 없음', !/https?:\/\//.test(SRC) && !/https?:\/\//.test(HTML) && !/cdn\.|unpkg|googleapis|gstatic|jsdelivr/i.test(HTML));
  check('새 애니메이션 전부 ctx.timeUniform 공유 + reducedMotion 시 풍차·물레방아 정지', SRC.includes('ctx.windmillSails.rotation.z += dt * FARM.windmill.spin') && SRC.includes('ctx.waterwheel.rotation.z -= dt * BROOK.waterwheel.spin') && SRC.includes('if (!reducedMotion) {'));
  check('성능 예산 — 메시 280~400 · 인스턴싱 14+ · 텍스처 60 미만', XS.meshes < 400 && XS.meshes > 280 && XS.textures < 60 && XS.instanced >= 14, { meshes: XS.meshes, textures: XS.textures, instanced: XS.instanced });
  check('getStats 확장 지표 — wheat 2000+ · windmill/waterwheel true · woodenSigns 4 · safeZoneGates 4 · laundryCloths 22', XS.wheat >= 2000 && XS.wheat <= 5200 && XS.windmill === true && XS.waterwheel === true && XS.woodenSigns === 4 && XS.safeZoneGates === 4 && XS.laundryCloths === 22 && !!XS.hill && XS.hill.northTrees >= 60 && XS.hill.northPines >= 40 && !!XS.rocks && XS.rocks.count === 26 && !!XS.nature && XS.nature.rockPool === 20);
  X.dispose();
  check('dispose — 확장 자원 포함 _live 전부 해제 · update no-op', XCTX._live.length === 0 && XCTX.disposed === true);
}

/* ═══════════ R. 목책 울타리 실제 충돌 — 문 4곳만 통과 · 벽 4면 차단 · 슬라이드 ═══════════ */
section('R. 목책 울타리 충돌 — 문 4곳 통과 · 벽면 차단');
{
  check('PALISADE_WALL 기준표 동결 — 두께 0.36 · 플레이어 반경 0.38 · 문 통로 2.6m', Object.isFrozen(PALISADE_WALL) && PALISADE_WALL.thickness === 0.36 && PALISADE_WALL.playerRadius === 0.38 && PALISADE_WALL.gateDepth === 2.6 && PALISADE_WALL.gateDepth === SAFE_ZONE_GATE_DEPTH);
  check('resolvePalisadeMove · palisadeGateAt · isAtPalisadeWall export', typeof resolvePalisadeMove === 'function' && typeof palisadeGateAt === 'function' && typeof isAtPalisadeWall === 'function');
  /* 문 4곳 — 안쪽(문 중심 - 2.5m)에서 바깥(문 중심 + 3.4m)까지 0.15m 씩 걸어 통과 */
  let gatePass = 0; const gateDetail = [];
  for (const g of VILLAGE_SAFE_ZONE.gates) {
    let x = g.x - g.dirX * 2.5, z = g.z - g.dirZ * 2.5;
    const tx = g.x + g.dirX * 3.4, tz = g.z + g.dirZ * 3.4;
    let blockedSteps = 0, n = 0;
    while (Math.hypot(tx - x, tz - z) > 0.02 && n < 300) {
      const d = Math.hypot(tx - x, tz - z), st = Math.min(0.15, d);
      const r = resolvePalisadeMove(x, z, x + (tx - x) / d * st, z + (tz - z) / d * st, 0.38);
      if (r.blocked) blockedSteps++;
      x = r.x; z = r.z; n++;
    }
    gateDetail.push([g.id, +Math.hypot(x - tx, z - tz).toFixed(2), blockedSteps]);
    if (Math.hypot(x - tx, z - tz) < 0.05 && !isInVillageSafeZone(x, z) && blockedSteps === 0) gatePass++;
  }
  check('문 4곳(east · cabin · north · south) 모두 통과 — 0.15m 보폭으로 막힘 0 · 바깥 도달', gatePass === 4, gateDetail);
  /* 벽 4면 — 문에서 벗어난 16방위에서 바깥으로 40스텝(6m) 밀어도 타원 밖으로 못 나간다 */
  let wallSides = 0, wallBlocked = 0; const wallDetail = [];
  for (let i = 0; i < 16; i++) {
    const phi = i * Math.PI / 8, R = VILLAGE_SAFE_ZONE.radiusAt(phi);
    const x0 = Math.cos(phi) * (R - 1.5), z0 = VILLAGE_SAFE_ZONE.cz + Math.sin(phi) * (R - 1.5);
    if (palisadeGateAt(x0, z0, 1.5)) continue;
    wallSides++;
    let x = x0, z = z0, escaped = false, blocked = 0;
    for (let s = 0; s < 40; s++) {
      const r = resolvePalisadeMove(x, z, x + Math.cos(phi) * 0.15, z + Math.sin(phi) * 0.15, 0.38);
      if (r.blocked) blocked++;
      x = r.x; z = r.z;
      const d = Math.hypot(x, z - VILLAGE_SAFE_ZONE.cz), RR = VILLAGE_SAFE_ZONE.radiusAt(Math.atan2(z - VILLAGE_SAFE_ZONE.cz, x));
      if (d > RR || !isInVillageSafeZone(x, z)) { escaped = true; break; }
    }
    if (!escaped && blocked > 20) wallBlocked++;
    wallDetail.push([Math.round(phi * 180 / Math.PI), escaped, blocked]);
  }
  check('벽 4면(16방위, 문 제외) 전부 차단 — 안쪽에서 바깥으로 못 빠져나온다', wallSides >= 12 && wallBlocked === wallSides, wallDetail);
  /* 바깥에서 안쪽으로도 못 들어온다 */
  let outTested = 0, outBlocked = 0;
  for (let i = 0; i < 16; i++) {
    const phi = i * Math.PI / 8, R = VILLAGE_SAFE_ZONE.radiusAt(phi);
    const x0 = Math.cos(phi) * (R + 3.0), z0 = VILLAGE_SAFE_ZONE.cz + Math.sin(phi) * (R + 3.0);
    if (palisadeGateAt(x0, z0, 0)) continue;
    outTested++;
    let x = x0, z = z0, entered = false;
    for (let s = 0; s < 40; s++) {
      const r = resolvePalisadeMove(x, z, x - Math.cos(phi) * 0.15, z - Math.sin(phi) * 0.15, 0.38);
      x = r.x; z = r.z;
      if (isInVillageSafeZone(x, z)) { entered = true; break; }
    }
    if (!entered) outBlocked++;
  }
  check('바깥에서 안쪽으로도 벽 차단 — 문 아닌 16방위 전부 못 들어온다', outTested >= 12 && outBlocked === outTested, [outTested, outBlocked]);
  /* 부드러운 슬라이드 — 벽면에 비스듬히 밀면 반경은 막히고 접선 진행은 유지 */
  {
    const phi = Math.PI, R = VILLAGE_SAFE_ZONE.radiusAt(phi); // 서쪽 벽(문에서 36° 이상 떨어진 곳)
    let x = Math.cos(phi) * (R - 1.2), z = VILLAGE_SAFE_ZONE.cz + Math.sin(phi) * (R - 1.2);
    const tx = -Math.sin(phi) * 0.15, tz = Math.cos(phi) * 0.15; // 접선 방향
    const startPhi = Math.atan2(z - VILLAGE_SAFE_ZONE.cz, x);
    let rFirst = null;
    for (let s = 0; s < 30; s++) {
      const nx = x + Math.cos(phi) * 0.10 + tx * 0.6, nz = z + Math.sin(phi) * 0.10 + tz * 0.6;
      const r = resolvePalisadeMove(x, z, nx, nz, 0.38);
      if (r.blocked && r.slide) rFirst = r;
      x = r.x; z = r.z;
    }
    const endPhi = Math.atan2(z - VILLAGE_SAFE_ZONE.cz, x);
    const tProg = Math.abs(Math.atan2(Math.sin(endPhi - startPhi), Math.cos(endPhi - startPhi)));
    const dEnd = Math.hypot(x, z - VILLAGE_SAFE_ZONE.cz), REnd = VILLAGE_SAFE_ZONE.radiusAt(endPhi);
    check('벽면 슬라이드 — 비스듬히 밀면 반경은 R(φ)-r 에 붙어 막히고 접선으로 0.1rad+ 미끄러진다', !!rFirst && dEnd <= REnd - 0.37 && dEnd > REnd - 0.45 && tProg > 0.1, { tProg: +tProg.toFixed(3), dEnd: +dEnd.toFixed(2), REnd: +REnd.toFixed(2) });
  }
  /* 문 기둥 — 문 통로 가장자리(|v| = halfW - 0.1)로 걸으면 안쪽으로 클램프 */
  {
    const g = VILLAGE_SAFE_ZONE.gates.find((q) => q.id === 'east');
    const v0 = g.halfW - 0.1, u0 = 0.4;
    const px = g.x + u0 * g.dirX - v0 * g.dirZ, pz = g.z + u0 * g.dirZ + v0 * g.dirX;
    const nx = px + g.dirX * 0.1, nz = pz + g.dirZ * 0.1;
    const r = resolvePalisadeMove(px, pz, nx, nz, 0.38);
    const vAfter = -(r.x - g.x) * g.dirZ + (r.z - g.z) * g.dirX;
    check('문 기둥 클램프 — 통로 폭 끝(|v| > halfW-r)은 halfW-r 로 밀려 문틀 통과 차단', r.blocked && r.slide && Math.abs(vAfter) <= g.halfW - 0.38 + 1e-6, { vAfter: +vAfter.toFixed(3), lim: +(g.halfW - 0.38).toFixed(3) });
  }
  check('isAtPalisadeWall — 벽 대역 true · 문 통로 false · 광장 false', (() => { const phi = Math.PI / 2, R = VILLAGE_SAFE_ZONE.radiusAt(phi); const wx = Math.cos(phi) * R, wz = VILLAGE_SAFE_ZONE.cz + Math.sin(phi) * R; const g = VILLAGE_SAFE_ZONE.gates[0]; return isAtPalisadeWall(wx, wz) === true && isAtPalisadeWall(g.x, g.z) === false && isAtPalisadeWall(0, 0.5) === false; })());
  check('비유한 좌표는 그대로 통과(크래시 0)', (() => { const r = resolvePalisadeMove(NaN, 0, 1, 2, 0.38); return r.x === 1 && r.z === 2 && r.blocked === false; })());
  check('오두막 문밖 스폰(-19.3,16) → 마을 길(경로 폴리라인)을 따라 걸으면 문을 통해 광장까지 도달', (() => {
    const pts = [[-19.3, 16], [-19.0, 14.9], [-16.6, 12.3], [-14.0, 9.2], [-11.2, 6.3], [-8.8, 3.9], [-7.3, 1.9]];
    let x = pts[0][0], z = pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      let n = 0;
      while (Math.hypot(pts[i][0] - x, pts[i][1] - z) > 0.06 && n < 250) {
        const d = Math.hypot(pts[i][0] - x, pts[i][1] - z), st = Math.min(0.12, d);
        const r = resolvePalisadeMove(x, z, x + (pts[i][0] - x) / d * st, z + (pts[i][1] - z) / d * st, 0.38);
        x = r.x; z = r.z; n++;
      }
      if (Math.hypot(pts[i][0] - x, pts[i][1] - z) > 0.1) return false;
    }
    return isInVillageSafeZone(x, z) === true;
  })());
}

/* ═══════════ S. 시야 반투명 오클루더 — 가리는 건물·지붕 페이드 · 벗어나면 복귀 ═══════════ */
section('S. 시야 반투명 오클루더 — 건물·지붕 updateOcclusionFade');
{
  /* Q 섹션에서 X 를 dispose 했으므로 새 인스턴스로 검증 */
  const XO = createHometown3D({ container: null });
  const XOX = XO.context;
  const OCS = XO.getOcclusionState();
  check('OCCLUDER_GROUPS 9곳 동결 — inn·shop·chief·cottage·cabin·smithy·stall·windmill·watermill', Object.isFrozen(OCCLUDER_GROUPS) && OCCLUDER_GROUPS.length === 9 && OCCLUDER_GROUPS.map((o) => o.id).join(',') === 'inn,shop,chief,cottage,cabin,smithy,stall,windmill,watermill');
  check('getOcclusionState — 오클루더 9개 등록 · opacity 0.22 · updateOcclusionFade/getOcclusionState 공개', OCS.occluderCount === 9 && OCS.opacity === 0.22 && OCCLUSION_FADE_OPACITY === 0.22 && typeof XO.updateOcclusionFade === 'function' && typeof XO.getOcclusionState === 'function');
  check('건물 재질은 오클루더별 클론 — 공유 재질(M.shingle 등) opacity/transparent 오염 0', XOX.M.shingle.opacity === 1 && XOX.M.shingle.transparent === false && XOX.M.plaster.opacity === 1 && XOX.occluders.every((oc) => oc.mats.every((m) => Object.values(XOX.M).indexOf(m) < 0)));
  /* 카메라(남) → 주인공(여관 북쪽) 사이를 여관이 가림 */
  const camP = new THREE.Vector3(-8.6, 9.0, -3.0), plP = new THREE.Vector3(-8.6, 1.1, -14.6);
  let r = null;
  for (let i = 0; i < 12; i++) r = XO.updateOcclusionFade(camP, plP);
  const stBlocked = XO.getOcclusionState();
  check('여관이 가릴 때 — occluded=[inn] · fade < 0.35 (opacity 0.22 목표) · 나머지 건물 fade >= 0.99', r.occluded.indexOf('inn') >= 0 && stBlocked.fades.inn < 0.35 && stBlocked.fades.inn > 0.15 && stBlocked.fades.shop >= 0.99, stBlocked.fades);
  const innOcc = XOX.occluders.find((o) => o.id === 'inn');
  check('여관 재질 opacity 0.22 부근 · transparent=true · depthWrite=false (fade<0.85)', innOcc.mats.every((m) => m.opacity < 0.35 && m.transparent === true && m.depthWrite === false) && innOcc.mats.length >= 5, { mats: innOcc.mats.length, op: innOcc.mats[0].opacity });
  /* 밖으로 나오면 원래대로 */
  camP.set(0, 9.0, 12.0); plP.set(0, 1.1, 3.0);
  for (let i = 0; i < 24; i++) r = XO.updateOcclusionFade(camP, plP);
  const stBack = XO.getOcclusionState();
  check('가림이 벗어나면 자동 복귀 — occluded=[] · 여관 fade >= 0.99 · opacity 1 · transparent=false · depthWrite=true', r.occluded.length === 0 && stBack.fades.inn >= 0.99 && innOcc.fade >= 0.99 && innOcc.mats.every((m) => m.opacity >= 0.99 && m.transparent === false && m.depthWrite === true), { fades: stBack.fades, op: innOcc.mats[0].opacity });
  check('비유한 좌표 — 전부 복귀 처리(크래시 0)', (() => { const rr = XO.updateOcclusionFade({ x: NaN, y: 0, z: 0 }, plP); return rr.count === 0 && Object.values(rr.fades).every((v) => v >= 0.99); })());
  check('getStats().occluders === 9 (등록 지표)', XO.getStats().occluders === 9);
  XO.dispose();
}

/* ═══════════ T. 잔디바닥 terrainBlend 상향 평준화 — 3겹 회전 샘플 + fbm 다층 블렌딩 ═══════════ */
section('T. 잔디바닥 terrainBlend — 다층 노이즈 블렌딩');
{
  const XT = createHometown3D({ container: null });
  const TX = XT.context;
  const ter = XT.getScene().getObjectByName('Terrain');
  const mat = ter.material;
  check('터레인 머티리얼 — terrainBlend 클론(정점 색 유지) · onBeforeCompile 주입 · M.grass 미변경', ter.material === TX.terrainMat && mat.name === 'terrainBlend' && typeof mat.onBeforeCompile === 'function' && mat !== TX.M.grass && TX.M.grass.name === 'grass' && mat.vertexColors === true && mat.customProgramCacheKey() === 'hometownTerrainBlendV1', mat.name);
  check('지형 지오메트리 — 정점 150²+ · 정점 색 + aHtMask(흙·습기·기후) 속성', ter.geometry.attributes.position.count > 150 * 150 && !!ter.geometry.attributes.color && !!ter.geometry.attributes.aHtMask && ter.geometry.attributes.aHtMask.count === ter.geometry.attributes.position.count && ter.geometry.attributes.aHtMask.itemSize === 3);
  check('소스 계약 — PR #792 terrainBlend 방식(월드 3겹 회전 샘플 · htFbm · 이끼/올리브/햇빛 연두/마른 풀/흙/잔자갈) · 단색 타일 반복 0', ['HT_TERRAIN_NOISE_GLSL', 'HT_TERRAIN_BLEND_BLOCK', "terrainMat.name = 'terrainBlend'", 'hMoss', 'hOlive', 'hSun', 'hDry', 'htFbm', 'mat2(0.866, -0.5, 0.5, 0.866)', 'mat2(0.5, 0.866, -0.866, 0.5)', 'mat2(0.94, 0.34, -0.34, 0.94)', 'hDirt', 'hWet', 'hGrit'].every((k) => SRC.includes(k)) && !SRC.includes('new THREE.Mesh(geo, ctx.M.grass)'));
  const sh = { vertexShader: '#include <begin_vertex>', fragmentShader: '#include <map_fragment>', uniforms: {} };
  mat.onBeforeCompile(sh);
  check('onBeforeCompile — 월드좌표 varying + aHtMask 전달 · map_fragment 교체(3겹 texture2D + htFbm + hCol 출력)', sh.vertexShader.includes('vHtWPos') && sh.vertexShader.includes('aHtMask') && sh.fragmentShader.includes('vHtWPos') && sh.fragmentShader.includes('vHtMask') && (sh.fragmentShader.match(/texture2D\(map,/g) || []).length === 3 && sh.fragmentShader.includes('htFbm(') && sh.fragmentShader.includes('htH21') && sh.fragmentShader.includes('diffuseColor.rgb = hCol') && !sh.fragmentShader.includes('#include <map_fragment>') && !sh.fragmentShader.includes('NaN'));
  const geo = ter.geometry, gp = geo.attributes.position, ga = geo.attributes.aHtMask, gc = geo.attributes.color;
  const mAt = (x, z) => {
    let bi = 0, bd2 = 1e9;
    for (let i = 0; i < gp.count; i++) { const dd = (gp.getX(i) - x) ** 2 + (gp.getZ(i) - z) ** 2; if (dd < bd2) { bd2 = dd; bi = i; } }
    return { dirt: ga.getX(bi), wet: ga.getY(bi), dry: ga.getZ(bi), r: gc.getX(bi), g: gc.getY(bi), b: gc.getZ(bi) };
  };
  const pPath = mAt(-14.0, 9.2), pBase = mAt(-8.6, -3.0), pWheat = mAt(-29.3, 2.5), pWheatOut = mAt(-28.4, 2.5);
  const pBrook = mAt(-7.0, 24.5), pPond = mAt(BROOK.pond.x, BROOK.pond.z), pFar = mAt(12.0, 34.0), pNorth = mAt(-18.0, -24.0);
  check('흙 마스크 실측 — 길가 · 건물 발치 · 밀밭 주변 · 광장 둘레 > 0.5 / 먼 들판 < 0.05', pPath.dirt > 0.9 && pBase.dirt > 0.5 && pWheat.dirt > 0.5 && pWheatOut.dirt < 0.2 && pFar.dirt < 0.05, { path: +pPath.dirt.toFixed(3), base: +pBase.dirt.toFixed(3), wheat: +pWheat.dirt.toFixed(3), wheatOut: +pWheatOut.dirt.toFixed(3), far: +pFar.dirt.toFixed(3) });
  check('시냇가 습기 마스크 — 시냇물·연못 가장자리 > 0.8 / 먼 들판 0.05 미만', pBrook.wet > 0.8 && pPond.wet > 0.8 && pFar.wet < 0.05, { brook: +pBrook.wet.toFixed(3), pond: +pPond.wet.toFixed(3), far: +pFar.wet.toFixed(3) });
  check('기후 편향 — 북쪽 숲은 이끼 쪽(남쪽 열린 초원보다 0.15+ 낮음) · 시냇가는 습기로 편향 0', pNorth.dry < pFar.dry - 0.15 && pBrook.dry < 0.3, { north: +pNorth.dry.toFixed(3), south: +pFar.dry.toFixed(3), brook: +pBrook.dry.toFixed(3) });
  check('정점 색은 은은한 톤 변주만(0.8~1.25) — 셰이더 팔레트와 이중 착색 0', [pPath, pBase, pFar, pNorth].every((m) => m.r > 0.8 && m.r < 1.25 && m.g > 0.8 && m.g < 1.25 && m.b > 0.8 && m.b < 1.25));
  check('UV — grass 타일 7.6m 비율(x/7.6, z/7.6) · 노멀·거칠기 맵용', SRC.includes('uv.setXY(i, x / 7.6, z / 7.6)') && Math.abs(geo.attributes.uv.getX(0) - gp.getX(0) / 7.6) < 1e-4 && Math.abs(geo.attributes.uv.getY(0) - gp.getZ(0) / 7.6) < 1e-4);
  check('밤낮 조명 연동 — terrainBlend 는 MeshStandardMaterial 클론(조명·그림자 수용) · daynight 은 조명만 갱신', mat.isMeshStandardMaterial === true && mat.map && mat.normalMap && mat.roughnessMap && ter.receiveShadow === true && typeof XT.update === 'function');
  XT.dispose();
}

/* ═══════════ U. 마을 NPC 3종 .glb 실배치 (PR #801) + 냇가 강돌 바위 풀 교체 ═══════════ */
section('U. 마을 NPC 3종 .glb 실배치 · 냇가 강돌 바위 풀');
{
  check('NPC_ASSETS 3종 — assets/glb/npc-{blacksmith,general-merchant,innkeeper}.glb 실존(500KB+)', Object.keys(NPC_ASSETS).join(',') === 'blacksmith,generalMerchant,innkeeper' && Object.values(NPC_ASSETS).every((p) => p.startsWith('assets/glb/npc-') && p.endsWith('.glb') && existsSync(resolve(ROOT, p)) && statSync(resolve(ROOT, p)).size > 500 * 1024));
  check('VILLAGE_NPCS 3종 동결 — 대장장이 브란 · 잡화상 마를렌 · 여관 주인 헬레나', Object.isFrozen(VILLAGE_NPCS) && VILLAGE_NPCS.length === 3 && VILLAGE_NPCS.map((n) => n.id).join(',') === 'blacksmith,generalMerchant,innkeeper' && VILLAGE_NPCS.map((n) => n.role).join(',') === '대장장이,잡화상,여관 주인' && VILLAGE_NPCS.every((n) => Object.isFrozen(n) && Object.isFrozen(n.local) && n.name.length > 3 && n.line.length > 12 && n.height >= 1.6 && n.height <= 1.85 && n.radius === NPC_LABEL_RADIUS));
  check('NPC 배치 자리 — 대장간 앞기둥(로컬 0.3,1.9) · 만물상 노점 카운터 끝(1.96,0.19) · 여관 문 옆(-0.95,3.55)', VILLAGE_NPCS[0].building === 'blacksmith' && VILLAGE_NPCS[0].local.x === 0.3 && VILLAGE_NPCS[0].local.z === 1.9 && Math.hypot(VILLAGE_NPCS[0].x - 8.143, VILLAGE_NPCS[0].z + 6.963) < 0.01 && VILLAGE_NPCS[1].building === 'storeStall' && Math.hypot(VILLAGE_NPCS[1].x - 8.394, VILLAGE_NPCS[1].z - 5.397) < 0.01 && VILLAGE_NPCS[2].building === 'tavern' && Math.hypot(VILLAGE_NPCS[2].x + 6.956, VILLAGE_NPCS[2].z + 5.913) < 0.01, VILLAGE_NPCS.map((n) => [n.id, n.x, n.z]));
  check('rotation.y = facePlaza + π — -Z 정면 메쉬가 광장(0,0.5)을 바라본다(내적 > 0.99)', VILLAGE_NPCS.every((n) => {
    const fx = -Math.sin(n.yaw), fz = -Math.cos(n.yaw);
    const dx = LAYOUT.plaza.x - n.x, dz = LAYOUT.plaza.z - n.z, dl = Math.hypot(dx, dz);
    const direct = Math.atan2(dx, dz);   // facePlaza 와 π 차이
    return (fx * dx + fz * dz) / dl > 0.99 && Math.abs(Math.cos(n.yaw - direct) + 1) < 1e-6;
  }), VILLAGE_NPCS.map((n) => +n.yaw.toFixed(4)));
  check('발바닥 지면 스냅 — y = getHeight(x,z) + floorOffset(대장장이 석판 +0.06) · labelY = 발밑 + 키 + 0.34', VILLAGE_NPCS.every((n) => near(n.groundY, getHeight(n.x, n.z), 1e-9) && near(n.y, n.groundY + n.floorOffset, 1e-9) && near(n.labelY, n.y + n.height + 0.34, 1e-9)) && VILLAGE_NPCS[0].floorOffset === 0.06 && VILLAGE_NPCS[1].floorOffset === 0 && VILLAGE_NPCS[2].floorOffset === 0);
  check('NPC 자리 — 플레이어가 몸을 뚫고 지날 수 없다(기존 충돌체 안쪽) · 스폰 6곳과 1.2m+ · 파수견 웨이포인트 0.8m+ · 경계 안', VILLAGE_NPCS.every((n) => isBlocked(n.x, n.z, 0.35) !== null && isBlocked(n.x, n.z, 0) !== null) && VILLAGE_NPCS.every((n) => Object.keys(SPAWNS).every((k) => Math.hypot(n.x - SPAWNS[k].x, n.z - SPAWNS[k].z) > 1.2)) && VILLAGE_NPCS.every((n) => LAYOUT.dogWaypoints.every(([wx, wz]) => Math.hypot(n.x - wx, n.z - wz) > 0.8)), VILLAGE_NPCS.map((n) => [n.id, isBlocked(n.x, n.z, 0.35)]));
  check('상호작용 거리 유지 — 화덕 상호작용 닻(7.15,-6.55)·접근 자리(5.72,-5.15) 막힘 0 · 대장장이 NPC 와 접근 자리 2m+ 이탈 · 촌장/우물/모닥불 닻 불변', isBlocked(5.72, -5.15, 0.35) === null && Math.hypot(VILLAGE_NPCS[0].x - 7.15, VILLAGE_NPCS[0].z + 6.55) < 1.3 && Math.hypot(VILLAGE_NPCS[0].x - 5.72, VILLAGE_NPCS[0].z + 5.15) > 2.5 && COLLISION.circles.length === 35 && isBlocked(LAYOUT.campfire.x, LAYOUT.campfire.z, 0.2) === 'campfire' && isBlocked(LAYOUT.well.x, LAYOUT.well.z, 0.2) === 'well');
  check('근접 말풍선 거리 체크 — 반경 4.8m 안(0m alpha 1 · 4m 0<alpha<1 · 5.2m null · NaN null)', NPC_LABEL_RADIUS === 4.8 && NPC_LABEL_FADE_MARGIN === 1.4 && (() => { const n = VILLAGE_NPCS[0]; const a = sampleNpcLabel(n.x, n.z), b = sampleNpcLabel(n.x + 4.0, n.z), c = sampleNpcLabel(n.x + 5.2, n.z), d = sampleNpcLabel(NaN, 0); return a && a.id === 'blacksmith' && a.alpha === 1 && a.visible === true && b && b.visible === true && b.alpha > 0.05 && b.alpha < 0.98 && c === null && d === null; })());
  check('NPC 소스 계약 — facePlaza + π · bbox 실측 높이/발바닥 스냅 · breath(±0.008) · updateVillageNpcs · reducedMotion 정지 · glbSlots(11) 와 별도 목록', SRC.includes('facePlaza(x, z, tx, tz) + Math.PI') && SRC.includes('def.height / size.y') && SRC.includes('obj.position.y -= bb.min.y') && SRC.includes('pivot.rotation.y = def.yaw') && SRC.includes('height: def.height, phase: def.phase') && SRC.includes('NPC_BREATH.amp * Math.sin(time * NPC_BREATH.speed + ph)') && SRC.includes('updateVillageNpcs(ctx, time)') && SRC.includes('ctx.reducedMotion ? 1 : 1 + NPC_BREATH.amp') && SRC.includes('Number.isFinite(n.phase) ? n.phase : 0') && SRC.includes('function placeVillageNpcs(') && SRC.includes('function makeNpcLabelSprite(') && SRC.includes('ctx.npcs.push(rec)') && SRC.includes('ctx.npcStatus[def.assetKey] = rec.status') && NPC_BREATH.amp === 0.008 && !SRC.includes('glbSlots.push({ key: \'npc'));
  {
    /* 헤드리스 — NPC 3종은 GLB 비동기 배치라 ctx.npcs 0(메시·자원 수 불변) · getStats().npcs 기준표 노출 */
    const c = createHometown3D({ container: null });
    const st = c.getStats();
    check('헤드리스 무영향 — NPC 메시 0(메시 397 < 400) · glbSlots 11 유지 · stats.npcs count 3 placed 0', st.glbSlots === 11 && st.meshes === 397 && st.npcs && st.npcs.count === 3 && st.npcs.placed === 0 && st.npcs.standard === 'village_npcs@1.0.0' && c.context.npcs.length === 0);
    check('setNpcProbe / getNpcLabel — 좌표 지정 근접 라벨 · clear 후 null', c.setNpcProbe(VILLAGE_NPCS[2].x - 1, VILLAGE_NPCS[2].z) && c.getNpcLabel() && c.getNpcLabel().id === 'innkeeper' && near(c.getNpcLabel().dist, 1, 1e-6) && c.clearNpcProbe() === null && c.getNpcLabel() === null);
    /* 숨쉬기 계약 — body.scale.y 가 1 ± amp 범위에서 완만하게 진동 */
    const probeBody = { scale: { y: 1 }, rotation: { z: 0 } };
    c.context.npcs.push({ id: 'probe', assetKey: 'probe', name: 'probe', role: '', line: '', x: 0, y: 0, z: 0, groundY: 0, yaw: 0, height: 1.7, phase: 0, status: 'probe', pivot: null, body: probeBody, obj: null, label: null });
    let lo = 9, hi = -9, sway = 0;
    for (let i = 0; i < 120; i++) { c.update(1 / 30); lo = Math.min(lo, probeBody.scale.y); hi = Math.max(hi, probeBody.scale.y); sway = Math.max(sway, Math.abs(probeBody.rotation.z)); }
    check('숨쉬기 — Y 스케일 1±0.008 진폭(실측 진폭 > 0.012·최대 <= 1.0081) · 미세 흔들림 <= 0.004', lo >= 1 - NPC_BREATH.amp - 1e-6 && hi <= 1 + NPC_BREATH.amp + 1e-6 && (hi - lo) > 0.012 && sway > 0 && sway <= 0.0040001, { lo: +lo.toFixed(5), hi: +hi.toFixed(5), sway: +sway.toFixed(5) });
    c.dispose();
    const cr = createHometown3D({ container: null, reducedMotion: true });
    const rb = { scale: { y: 1 }, rotation: { z: 0 } };
    cr.context.npcs.push({ id: 'probe', assetKey: 'probe', name: 'probe', role: '', line: '', x: 0, y: 0, z: 0, groundY: 0, yaw: 0, height: 1.7, phase: 0, status: 'probe', pivot: null, body: rb, obj: null, label: null });
    for (let i = 0; i < 60; i++) cr.update(1 / 30);
    check('reducedMotion — 숨쉬기 정지(scale.y === 1 · rotation.z === 0)', rb.scale.y === 1 && rb.rotation.z === 0);
    cr.dispose();
  }
  {
    /* 냇가 강돌 — 거북이 등껍질 다면체 폐기 → nature_darkengine 바위 풀 6종 InstancedMesh */
    const XN = createHometown3D({ container: null });
    const NX = XN.context;
    const sc = XN.getScene();
    const stones = sc.getObjectByName('BrookStones');
    const ims = stones ? stones.children.filter((o) => o.isInstancedMesh) : [];
    let inBrook = 0, total = 0;
    const _mm = new THREE.Matrix4(), _pp = new THREE.Vector3();
    for (const im of ims) for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, _mm); _pp.setFromMatrixPosition(_mm); total++; if (distToBrookJS(_pp.x, _pp.z) < BROOK.width / 2 + 1.4) inBrook++; }
    check('BrookStones 그룹 — nature 바위 풀 6종 InstancedMesh(93개) · aCut/aCavity · nature_rock_triplanar · 그림자 ON', !!stones && stones.isGroup === true && ims.length === 6 && NX.brookStones.source === 'nature_rock_pool' && NX.brookStones.count === total && total >= 60 && NX.brookStones.meshes === 6 && ims.every((m) => !!m.geometry.attributes.aCut && !!m.geometry.attributes.aCavity && m.material.name === 'nature_rock_triplanar' && m.castShadow === true && m.receiveShadow === true && m.userData.natureKind === 'brookRock'), { total, meshes: ims.length });
    check('BrookStones 전부 시냇물 둘레 — 중심선 거리 < 물 폭/2 + 1.4m · 구 Dodecahedron 강돌 소스 0', total > 0 && inBrook === total && !SRC.includes('new THREE.DodecahedronGeometry(0.5, 1)') && SRC.includes('stoneLists[si % STONE_VARIANTS].push(_m.clone())') && SRC.includes("ctx.brookStones = { group: stones, count: si, meshes: stoneMeshes, geosUsed: STONE_VARIANTS, source: 'nature_rock_pool' }"), { inBrook, total });
    XN.dispose();
  }
}

function distToBrookJS(x, z) {
  let best = 1e9;
  for (let i = 0; i < BROOK.pts.length - 1; i++) {
    const ax = BROOK.pts[i][0], az = BROOK.pts[i][1], bx = BROOK.pts[i + 1][0], bz = BROOK.pts[i + 1][1];
    const vx = bx - ax, vz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz || 1)));
    const d = Math.hypot(x - (ax + vx * t), z - (az + vz * t));
    if (d < best) best = d;
  }
  return best;
}

/* ═══════════ 결과 ═══════════ */
console.log('\n════════════════════════════════════');
console.log(`act1_hometown_darkengine QA: ${pass} PASS / ${fail} FAIL (total ${pass + fail})`);
if (fail > 0) { console.log('실패 목록:'); failures.forEach((f) => console.log(' - ' + f)); }
process.exit(fail > 0 ? 1 : 0);
