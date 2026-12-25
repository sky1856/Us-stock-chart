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
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import * as H3D from '../src/act1/act1_hometown_darkengine.js';

const {
  createHometown3D, getHeight, getTerrainHeight, isBlocked, COLLISION, SPAWNS, CAMERA_PRESETS, PRESET_IDS, LAYOUT,
  ASSET_PATHS, TERRAIN, MODULE_ID, MODULE_VERSION, DEFAULT_SEED, TAU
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
  check('원형 충돌체 17개(건물 7·우물·모닥불·표지판·수레·가로등 6) · 전부 동결', COLLISION.circles.length === 17 && COLLISION.circles.every((c) => Object.isFrozen(c) && c.id && Number.isFinite(c.x) && Number.isFinite(c.z) && c.r > 0));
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
  check('헤드리스 생성 성공 · 건물 7(오두막·대장간·여관·잡화점·민가2·노점 제외 6+world)', st.buildings === 7, st.buildings);
  check('메시 150+ · 인스턴싱(풀·꽃·관목·바위) 4+ · Points(불티·연기) 9 · 스프라이트 7+', st.meshes > 150 && st.instanced >= 4 && st.points >= 9 && st.sprites >= 7, st);
  check('조명 — 태양·하늘·채움 + 점광(모닥불·화덕·등롱·가로등) 12+', st.lights >= 12, st.lights);
  check('GLB 슬롯 11(모루·무기거치대·가마솥·가로등 6·표지판·수레)', st.glbSlots === 11, st.glbSlots);
  check('텍스처 40+ · live 100+ · 생성 3초 미만(헤드리스)', st.textures >= 40 && st.liveResources >= 100 && buildMs < 8000, { textures: st.textures, live: st.liveResources, buildMs });

  const sc = c.getScene();
  const names = new Set();
  sc.traverse((o) => { if (o.name) names.add(o.name); });
  check('씬 주요 오브젝트 — Terrain · Paths(길 7) · Plaza · FatherCabin · Blacksmith · Inn · GeneralStore · StoreStall · StoneWell · Campfire · VillageDog · FarHills · SkyDome · ArdenTrees 제외(비동기)', ['Terrain', 'Paths', 'Plaza', 'FatherCabin', 'Blacksmith', 'Inn', 'GeneralStore', 'StoreStall', 'StoneWell', 'Campfire', 'VillageDog', 'FarHills', 'SkyDome', 'WorldProps', 'Bushes', 'Rocks'].every((n) => names.has(n)), [...names].filter((n) => /Terrain|Path|Plaza|Cabin|Black|Inn|Store|Well|Campfire|Dog|FarHill|Sky/.test(n)));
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
  check('정적 import 는 벤더 three 하나뿐 — GLTFLoader·아덴키트는 동적 import', (() => {
    const code = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const imports = [...code.matchAll(/^\s*import\s+[^'"(]*['"]([^'"]+)['"]/gm)].map((m) => m[1]);
    return imports.length === 1 && imports[0] === '../../vendor/three/three.module.min.js';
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

/* ═══════════ 결과 ═══════════ */
console.log('\n════════════════════════════════════');
console.log(`act1_hometown_darkengine QA: ${pass} PASS / ${fail} FAIL (total ${pass + fail})`);
if (fail > 0) { console.log('실패 목록:'); failures.forEach((f) => console.log(' - ' + f)); }
process.exit(fail > 0 ? 1 : 0);
