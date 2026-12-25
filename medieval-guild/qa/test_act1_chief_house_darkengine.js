// test_act1_chief_house_darkengine.js — 1막 「촌장집 — 실내」 다크엔진 3D 모듈 Node 계약·동작·수명주기 테스트
// 실행(medieval-guild 폴더에서):
//   node --experimental-default-type=module qa/test_act1_chief_house_darkengine.js
//
// 검증 경계 (헤드리스 — WebGL 렌더러·DOM 없이 실제 Three.js r169 씬 그래프):
//  A. 모듈·API 계약: createDarkEngineChiefHouse(THREE, opts) → { group, update, setLetterHighlight, colliders, anchors, dispose }
//  B. 촌장집 배치 닻 정합성(방 8×6.8m · 스폰 · 촌장 · 책상 · 문 · 벽난로 · 편지 · 충돌체)
//  C. 씬 내용: 반목조 벽 4면 파셋 · 3겹 GLSL 화염 · 벽난로 · 아덴 지도(512×352) · 봉랍 편지 · 마을 배너 · 책장 · 창 · 문 · 등롱 · 촛대
//  D. setLetterHighlight(0..1): 편지 빛기둥·점광·발광 단조 증가 + 범위 클램프
//  E. update(dt): 화염 uTime 진행 · dt 클램프 · 시드 결정성 · NaN 없는 지오메트리
//  F. cullForCamera: 카메라가 벽 밖일 때 가까운 벽·천장 숨김(컷어웨이), 안일 때 전부 표시
//  G. dispose 수명주기 + 소스 위생(Math.random 금지 · EffectComposer/Bloom/HalfFloat 금지) + 미리보기 HTML 계약
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import * as THREE from '../vendor/three/three.module.min.js';
import {
  createDarkEngineChiefHouse, CAMERA_PRESETS, PRESET_IDS, ROOM, ANCHORS,
  MODULE_ID, MODULE_VERSION, DEFAULT_SEED
} from '../src/act1/act1_chief_house_darkengine.js';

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
const src = read('src/act1/act1_chief_house_darkengine.js');
const preview = read('chief-house-preview.html');
check('MODULE_ID', MODULE_ID === 'act1_chief_house_darkengine');
check('MODULE_VERSION', typeof MODULE_VERSION === 'string' && MODULE_VERSION.length > 0);
check('DEFAULT_SEED', Number.isInteger(DEFAULT_SEED));
check('PRESET_IDS 3종', PRESET_IDS.length === 3 && ['overview', 'desk', 'hearth'].every(k => PRESET_IDS.includes(k)));
check('CAMERA_PRESETS 라벨(한글)', ['전체 실내', '촌장 책상 & 지도', '벽난로 & 창가'].every(l => Object.values(CAMERA_PRESETS).some(p => p.label === l)), Object.values(CAMERA_PRESETS).map(p => p.label));

const scene = new THREE.Scene();
const house = createDarkEngineChiefHouse(THREE, { seed: DEFAULT_SEED, shadows: true });
scene.add(house.group);
check('API group', house.group && house.group.isGroup);
check('API update', typeof house.update === 'function');
check('API setLetterHighlight', typeof house.setLetterHighlight === 'function');
check('API cullForCamera', typeof house.cullForCamera === 'function');
check('API dispose', typeof house.dispose === 'function');
check('API colliders 배열', Array.isArray(house.colliders) && house.colliders.length >= 10, house.colliders && house.colliders.length);
check('API anchors 5종', ['spawn', 'chief', 'desk', 'door', 'hearth'].every(k => house.anchors && house.anchors[k] && Number.isFinite(house.anchors[k].x) && Number.isFinite(house.anchors[k].z)));
check('API anchors.letter', house.anchors.letter && Number.isFinite(house.anchors.letter.x) && Number.isFinite(house.anchors.letter.y) && Number.isFinite(house.anchors.letter.z));
check('API bounds', house.bounds && house.bounds.minX < house.bounds.maxX && house.bounds.minZ < house.bounds.maxZ);
check('group.name', house.group.name === 'DarkEngineChiefHouse');
check('옵션만 넘겨도 동작(내부 THREE)', (() => { const c = createDarkEngineChiefHouse({ quality: 'low' }); const ok = !!c.group && typeof c.update === 'function'; c.dispose(); return ok; })());

/* ── B. 촌장집 배치 닻 정합성 ── */
check('방 8.0×6.8m 경계', near(ROOM.minX, -4) && near(ROOM.maxX, 4) && near(ROOM.minZ, -3.4) && near(ROOM.maxZ, 3.4) && near(ROOM.height, 3.32));
check('스폰 방 안(동쪽 문 앞)', Math.abs(ANCHORS.spawn.x) < 3.7 && Math.abs(ANCHORS.spawn.z) < 3.1 && ANCHORS.spawn.x > 2.0 && Number.isFinite(ANCHORS.spawn.yaw));
check('촌장은 책상 뒤(북쪽)에 선다', ANCHORS.chief.z < ANCHORS.desk.z - 0.3 && ANCHORS.chief.x > ANCHORS.desk.x - ROOM.desk.w / 2 && ANCHORS.chief.x < ANCHORS.desk.x + ROOM.desk.w / 2, [ANCHORS.chief, ANCHORS.desk]);
check('촌장–책장 사이 여유', ANCHORS.chief.z - ROOM.shelf.front > 0.3, ANCHORS.chief.z - ROOM.shelf.front);
check('촌장은 +Z(남쪽 플레이어)를 향한다', ANCHORS.chief.yaw === 0);
check('책상 닻 = 책상 중심 · topY', near(ANCHORS.desk.x, ROOM.desk.x) && near(ANCHORS.desk.z, ROOM.desk.z) && near(ANCHORS.desk.topY, ROOM.desk.topY));
check('문은 동벽(x=4) · z 0.95..2.08', near(ANCHORS.door.x, 4.0) && ANCHORS.door.z > 0.9 && ANCHORS.door.z < 2.1 && ANCHORS.door.outsideX > 4.0);
check('벽난로는 북서 돌 굴뚝', near(ANCHORS.hearth.x, ROOM.hearth.x) && near(ANCHORS.hearth.z, ROOM.hearth.front) && ROOM.hearth.x < -1.5);
check('창문은 서벽 · 높은 창', near(ROOM.window.y0, 1.02) && ROOM.window.y1 - ROOM.window.y0 >= 1.5 && ROOM.window.z1 - ROOM.window.z0 >= 1.6);
check('편지 닻은 책상 위(y ≥ topY)', ANCHORS.letter.y >= ROOM.desk.topY && Math.abs(ANCHORS.letter.x - ROOM.desk.x) < ROOM.desk.w / 2 && Math.abs(ANCHORS.letter.z - ROOM.desk.z) < ROOM.desk.d / 2, ANCHORS.letter);
check('충돌체 라벨·반지름', house.colliders.every(c => Number.isFinite(c.x) && Number.isFinite(c.z) && c.r > 0.1 && c.r < 1.4 && typeof c.label === 'string'));
check('충돌체 책상 자리', house.colliders.some(c => c.label === 'desk' && near(c.x, ANCHORS.desk.x) && near(c.z, ANCHORS.desk.z)));
check('충돌체 벽난로 자리', house.colliders.some(c => c.label === 'hearth' && near(c.x, ROOM.hearth.x)));
check('스폰은 어떤 충돌체와도 겹치지 않음', house.colliders.every(c => Math.hypot(ANCHORS.spawn.x - c.x, ANCHORS.spawn.z - c.z) > c.r * 0.8));

/* ── C. 씬 내용 ── */
const names = new Set();
let meshes = 0, sprites = 0, points = 0, lights = 0, dirLights = 0, pointLights = 0, badGeo = 0, triangles = 0;
const matNames = new Set();
const mapMats = [];
house.group.traverse(o => {
  if (o.name) names.add(o.name);
  if (o.isMesh) {
    meshes++;
    if (o.material && o.material.name) matNames.add(o.material.name);
    if (o.material && o.material.name === 'map') mapMats.push(o.material);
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
check('메시 수 충실', meshes >= 70, meshes);
check('삼각형 6만+', triangles >= 60000, Math.round(triangles));
check('스프라이트(촛불·등롱·편지 잔광)', sprites >= 10, sprites);
check('Points 3종(불티·연기·먼지)', points >= 3, points);
check('조명 구성(방향광 + 점광 ≥5)', dirLights >= 1 && pointLights >= 5 && lights >= 7, { dirLights, pointLights, lights });
check('NaN 지오메트리 0', badGeo === 0, badGeo);

const named = (n) => !!house.group.getObjectByName(n);
for (const n of ['FlameStack3Layer', 'ArdenMap', 'LetterShine', 'LetterGlowPool', 'LetterGoldenBeam', 'LetterGlowLight', 'WindowGlass', 'ThresholdMat', 'DoorLeak', 'DoorGlowPool', 'WovenRug', 'HearthPointLight', 'HearthFloorGlow', 'HearthEmbers', 'ChimneySmoke', 'WindowSunbeam', 'SunbeamDustMotes', 'LanternPointLight', 'LanternGlass', 'DeskCandleLight', 'CandelabraLight', 'ChiefWindowSun', 'ChiefHouseHemi', 'ChiefHouseCeiling', 'VillageCharter', 'chiefMain:banner', 'chiefMain:bookRed', 'chiefMain:bookBlue', 'wall-north:plaster', 'wall-south:plaster', 'wall-west:plaster', 'wall-east:plaster', 'wall-north:beam', 'ceiling:beam']) {
  check('씬 객체 ' + n, named(n));
}
const flame = house.group.getObjectByName('FlameStack3Layer');
check('화염 3겹 셰이더 메시', flame && flame.children.length === 3 && flame.children.every(m => m.material && m.material.isShaderMaterial));
check('화염 = AdditiveBlending · depthWrite false', flame && flame.children.every(m => m.material.blending === THREE.AdditiveBlending && m.material.depthWrite === false));
check('화염 프래그먼트 노이즈(fbm/snoise)', flame && flame.children[0].material.fragmentShader.includes('snoise') && flame.children[0].material.fragmentShader.includes('fbm4'));
const sun = house.group.getObjectByName('ChiefWindowSun');
check('햇살 그림자 castShadow', sun && sun.castShadow === true && sun.shadow.mapSize.x >= 1024);
const glass = house.group.getObjectByName('WindowGlass');
check('창 유리 발광 맵(toneMapped=false)', glass && glass.material.map && glass.material.toneMapped === false);
check('아덴 지도 메시 재질(map PBR + 발광)', mapMats.length === 1 && mapMats[0].map && mapMats[0].emissiveMap && mapMats[0].normalMap && mapMats[0].roughnessMap);
check('아덴 지도 텍스처 512×352', mapMats.length === 1 && mapMats[0].map.image && mapMats[0].map.image.width === 512 && mapMats[0].map.image.height === 352, mapMats[0] && mapMats[0].map.image && [mapMats[0].map.image.width, mapMats[0].map.image.height]);
{
  // 지도 픽셀이 실제로 그려졌는지(단색 아님 — 서로 다른 색 350가지 이상)
  const d = mapMats[0].map.image.data; const set = new Set();
  for (let i = 0; i < d.length; i += 4 * 17) set.add((d[i] >> 2) << 12 | (d[i + 1] >> 2) << 6 | (d[i + 2] >> 2));
  check('지도 알베도 다양성(350+ 색)', set.size >= 350, set.size);
}
const mapMesh = house.group.getObjectByName('ArdenMap');
check('지도는 책상 위(높이 0.84..0.92)', mapMesh && mapMesh.position.y > 0.84 && mapMesh.position.y < 0.92 && mapMesh.position.z < ROOM.desk.z, mapMesh && mapMesh.position.toArray());
const letterShine = house.group.getObjectByName('LetterShine');
check('편지 잔광은 편지 닻 근처', letterShine && Math.hypot(letterShine.position.x - ANCHORS.letter.x, letterShine.position.z - ANCHORS.letter.z) < 0.1, letterShine && letterShine.position.toArray());
const banner = house.group.getObjectByName('chiefMain:banner');
check('마을 배너 = 돌 굴뚝 벽 앞', banner && banner.geometry.boundingBox && banner.geometry.boundingBox.min.x < ROOM.hearth.x && banner.geometry.boundingBox.max.x > ROOM.hearth.x && banner.geometry.boundingBox.max.z < -2.5, banner && banner.geometry.boundingBox);
const rug = house.group.getObjectByName('WovenRug');
check('융단은 방 가운데', rug && Math.abs(rug.position.x) < 1 && Math.abs(rug.position.z) < 1.5);
check('벽 4면은 각자 벽 그룹 소속', ['wall-north:plaster', 'wall-south:plaster', 'wall-west:plaster', 'wall-east:plaster'].every(n => { const m = house.group.getObjectByName(n); return m && m.parent && m.parent.name.startsWith('ChiefHouse'); }));
check('문 관련 매트는 main 그룹 · 문틈 빛줄', named('ThresholdMat') && house.group.getObjectByName('ThresholdMat').position.x > 3.0 && named('DoorLeak'));

/* ── D. setLetterHighlight 0..1 ── */
const letterLight = house.group.getObjectByName('LetterGlowLight');
const letterBeam = house.group.getObjectByName('LetterGoldenBeam');
let letterMat = null; house.group.traverse(o => { if (o.isMesh && o.material && o.material.name === 'letter') letterMat = o.material; });
check('letter 재질 존재', !!letterMat);
house.update(0.016);
house.setLetterHighlight(0);
const beam0 = letterBeam.material.uniforms.uOpacity.value, light0 = letterLight.intensity, emis0 = letterMat.emissiveIntensity, shine0 = letterShine.material.opacity;
house.setLetterHighlight(0.5);
const beamH = letterBeam.material.uniforms.uOpacity.value, lightH = letterLight.intensity, emisH = letterMat.emissiveIntensity;
house.setLetterHighlight(1);
const beam1 = letterBeam.material.uniforms.uOpacity.value, light1 = letterLight.intensity, emis1 = letterMat.emissiveIntensity, shine1 = letterShine.material.opacity;
check('강조 0: 은은한 잔광(0.1~0.4)', beam0 > 0.08 && beam0 < 0.35 && light0 > 0.2 && light0 < 1.0, [beam0, light0]);
check('편지 빛기둥 0 → 0.5 → 1 단조 증가', beamH > beam0 && beam1 > beamH, [beam0, beamH, beam1]);
check('편지 점광 0 → 1 단조 증가', lightH > light0 && light1 > lightH, [light0, lightH, light1]);
check('편지 자체 발광 0 → 1 단조 증가', emisH > emis0 && emis1 > emisH, [emis0, emisH, emis1]);
check('편지 스프라이트 1 > 0', shine1 > shine0, [shine0, shine1]);
check('setLetterHighlight 범위 클램프', (() => { house.setLetterHighlight(5); const a = house.getLetterHighlight(); house.setLetterHighlight(-3); const b = house.getLetterHighlight(); house.setLetterHighlight(0); return a === 1 && b === 0; })());

/* ── E. update · 결정성 ── */
const uTimeBefore = flame.children[0].material.uniforms.uTime.value;
house.update(0.016); house.update(0.016); house.update(99);
const uTimeAfter = flame.children[0].material.uniforms.uTime.value;
check('update 시 화염 uTime 진행', uTimeAfter > uTimeBefore, [uTimeBefore, uTimeAfter]);
check('dt 클램프(99s → 0.05s)', near(uTimeAfter - uTimeBefore, 0.016 + 0.016 + 0.05, 1e-6), uTimeAfter - uTimeBefore);
check('편지 빛기둥 uTime 도 진행', letterBeam.material.uniforms.uTime.value > 0);
const stats1 = house.getStats();
const house2 = createDarkEngineChiefHouse(THREE, { seed: DEFAULT_SEED });
const stats2 = house2.getStats();
check('시드 결정성(동일 통계)', stats1.meshes === stats2.meshes && stats1.triangles === stats2.triangles && stats1.textures === stats2.textures, [stats1, stats2]);
check('텍스처 36장+', stats1.textures >= 36, stats1.textures);
check('재질 80+', stats1.materials >= 80, stats1.materials);
house2.dispose();

/* ── F. cullForCamera 컷어웨이 ── */
// groups 순서: [main, north, south, east, west, ceiling]
const G = (i) => house.group.children[i];
check('자식 그룹 순서(main·north·south·east·west·ceiling)', house.group.children.length === 6 && G(0).name === 'ChiefHouseMain' && G(1).name === 'ChiefHouseNorth' && G(2).name === 'ChiefHouseSouth' && G(3).name === 'ChiefHouseEast' && G(4).name === 'ChiefHouseWest' && G(5).name === 'ChiefHouseCeiling');
house.cullForCamera(new THREE.Vector3(3.7, 5.7, 7.0)); // 조감(방 남동쪽 바깥)
const outside = { south: G(2).visible, ceiling: G(5).visible, north: G(1).visible, west: G(4).visible };
house.cullForCamera(new THREE.Vector3(1.0, 1.6, 1.4)); // 방 안
const inside = { south: G(2).visible, ceiling: G(5).visible, north: G(1).visible, east: G(3).visible, west: G(4).visible };
check('조감: 남벽·천장 숨김, 북·서벽 보임', outside.south === false && outside.ceiling === false && outside.north === true && outside.west === true, outside);
check('실내: 남벽·천장 보임', inside.south === true && inside.ceiling === true, inside);
check('실내: 동·서·북벽 보임', inside.east === true && inside.west === true && inside.north === true, inside);
house.cullForCamera(new THREE.Vector3(4.6, 1.6, 1.4));
check('동쪽 바깥: 동벽 숨김', G(3).visible === false);
house.cullForCamera(new THREE.Vector3(-4.6, 1.6, 1.0));
check('서쪽 바깥: 서벽 숨김', G(4).visible === false && G(3).visible === true);
house.cullForCamera(new THREE.Vector3(0.5, 1.6, -4.2));
check('북쪽 바깥: 북벽 숨김', G(1).visible === false);
house.cullForCamera(null); // 무시
house.cullForCamera(new THREE.Vector3(1.0, 1.5, 1.4));
check('null 카메라 위치 무시', G(1).visible === true && G(2).visible === true && G(5).visible === true);

/* ── G. dispose · 소스 위생 · 미리보기 HTML ── */
house.dispose();
check('dispose 후 씬에서 제거', house.group.parent === null);
check('dispose 후 update/setLetterHighlight 안전', (() => { try { house.update(0.016); house.setLetterHighlight(0.7); return true; } catch (e) { return false; } })());
check('소스 Math.random 금지', !/Math\.random\s*\(/.test(src));
{
  const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');
  check('EffectComposer/UnrealBloomPass/HalfFloat 미사용(실행 코드)', !/EffectComposer|UnrealBloomPass|HalfFloatType|HalfFloat/.test(codeOnly));
}
check('3겹 노이즈 화염 셰이더 재사용(NOISE_GLSL · FLAME_FRAG · FIRE_LAYERS)', src.includes('const NOISE_GLSL') && src.includes('const FLAME_FRAG') && src.includes('FIRE_LAYERS') && src.includes('LETTER_BEAM_FRAG'));
check('vendor three 로컬 ES 모듈 import', src.includes("from '../../vendor/three/three.module.min.js'"));
check('내보내기: named + default', /export function createDarkEngineChiefHouse/.test(src) && /export default createDarkEngineChiefHouse/.test(src));
check('절차 PBR 팩토리(createPBRWH · 노멀 · 거칠기)', src.includes('createPBRWH') && src.includes('normalMap') && src.includes('roughnessMap'));
check('아덴 지도 · 반목조 벽 · 벽난로 · 책 상수 포함', src.includes('ARDEN') && src.includes('buildTimberWall') && src.includes('buildHearth') && src.includes('buildDesk') && src.includes('buildBookshelves'));
check('미리보기 importmap three 로컬 벤더', preview.includes('"three": "./vendor/three/three.module.min.js"'));
check('미리보기 프리셋 3버튼', ['data-preset="overview"', 'data-preset="desk"', 'data-preset="hearth"'].every(s => preview.includes(s)));
check('미리보기 프리셋 라벨(전체 실내 · 촌장 책상 · 벽난로)', preview.includes('전체 실내') && preview.includes('촌장 책상') && preview.includes('벽난로'));
check('미리보기 아버지의 편지 버튼', preview.includes('id="letterBtn"') && preview.includes('아버지의 편지'));
check('미리보기 viewport-fit=cover · safe-area', preview.includes('viewport-fit=cover') && preview.includes('env(safe-area-inset-top'));
check('미리보기 reduced-motion 배려', preview.includes('prefers-reduced-motion'));
check('미리보기 모듈 import', preview.includes("from './src/act1/act1_chief_house_darkengine.js'"));
check('미리보기 QA 훅(__CHIEFsetPreset · __CHIEFsetLetter · __CHIEFinfo)', preview.includes('window.__CHIEFsetPreset') && preview.includes('window.__CHIEFsetLetter') && preview.includes('window.__CHIEFinfo'));

console.log(`\n${MODULE_ID} v${MODULE_VERSION} QA: ${pass} PASS · ${fail} FAIL`);
if (fail) { console.log('FAILURES:', failures.length); process.exit(1); }
