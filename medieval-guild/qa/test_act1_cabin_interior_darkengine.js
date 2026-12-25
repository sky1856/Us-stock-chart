// test_act1_cabin_interior_darkengine.js — 1막 「아버지의 오두막 — 실내」 다크엔진 3D 모듈 Node 계약·동작·수명주기 테스트
// 실행: node --experimental-default-type=module medieval-guild/qa/test_act1_cabin_interior_darkengine.js
//       (또는 medieval-guild 폴더에서 node --experimental-default-type=module qa/test_act1_cabin_interior_darkengine.js)
//
// 검증 경계 (헤드리스 — WebGL 렌더러·DOM 없이 실제 Three.js r169 씬 그래프):
//  A. 모듈·API 계약: createDarkEngineCabinInterior(THREE, opts) → { group, update, setChestOpen, colliders, anchors, dispose }
//  B. 1막 act1_config WORLD.cabin 닻 정합성(스폰 · 상자 · 문 · 벽난로 · 방 경계)
//  C. 씬 내용: 3겹 GLSL 화염 · 창 유리 · 문턱 매트 · 유품 상자/뚜껑 피벗 · 벽난로 조명 · 햇살 기둥 · 먼지 · 연기
//  D. setChestOpen(0..1): 뚜껑 각도·상자 불빛·빛기둥 불투명도 단조 변화
//  E. update(dt): 화염 uTime 진행 · dt 클램프 · 시드 결정성 · NaN 없는 지오메트리
//  F. cullForCamera: 카메라가 벽 밖일 때 가까운 벽·천장 숨김(컷어웨이), 안일 때 전부 표시
//  G. dispose 수명주기 + 소스 위생(Math.random 금지 · EffectComposer/Bloom/HalfFloat 금지) + 미리보기 HTML 계약
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import * as THREE from '../vendor/three/three.module.min.js';
import {
  createDarkEngineCabinInterior, CAMERA_PRESETS, PRESET_IDS, ROOM, ANCHORS,
  MODULE_ID, MODULE_VERSION, DEFAULT_SEED
} from '../src/act1/act1_cabin_interior_darkengine.js';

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
const src = read('src/act1/act1_cabin_interior_darkengine.js');
const preview = read('cabin-interior-preview.html');
const config = read('src/act1/act1_config.js');
check('MODULE_ID', MODULE_ID === 'act1_cabin_interior_darkengine');
check('MODULE_VERSION', typeof MODULE_VERSION === 'string' && MODULE_VERSION.length > 0);
check('DEFAULT_SEED', Number.isInteger(DEFAULT_SEED));
check('PRESET_IDS 3종', PRESET_IDS.length === 3 && ['overview', 'chest', 'hearth'].every(k => PRESET_IDS.includes(k)));
check('CAMERA_PRESETS 라벨(한글)', ['전체 실내', '유품 상자', '벽난로 & 창가'].every(l => Object.values(CAMERA_PRESETS).some(p => p.label === l)));

const scene = new THREE.Scene();
const cabin = createDarkEngineCabinInterior(THREE, { seed: DEFAULT_SEED, shadows: true });
scene.add(cabin.group);
check('API group', cabin.group && cabin.group.isGroup);
check('API update', typeof cabin.update === 'function');
check('API setChestOpen', typeof cabin.setChestOpen === 'function');
check('API cullForCamera', typeof cabin.cullForCamera === 'function');
check('API dispose', typeof cabin.dispose === 'function');
check('API colliders 배열', Array.isArray(cabin.colliders) && cabin.colliders.length >= 10);
check('API anchors 4종', ['spawn', 'chest', 'door', 'hearth'].every(k => cabin.anchors && cabin.anchors[k] && Number.isFinite(cabin.anchors[k].x) && Number.isFinite(cabin.anchors[k].z)));
check('API bounds', cabin.bounds && cabin.bounds.minX < cabin.bounds.maxX && cabin.bounds.minZ < cabin.bounds.maxZ);
check('group.name', cabin.group.name === 'DarkEngineCabinInterior');
check('옵션만 넘겨도 동작(내부 THREE)', (() => { const c = createDarkEngineCabinInterior({ quality: 'low' }); const ok = !!c.group && typeof c.update === 'function'; c.dispose(); return ok; })());

/* ── B. 1막 act1_config WORLD.cabin 닻 정합성 ── */
function numAfter(label, key) {
  const m = config.match(new RegExp(label + '\\s*:\\s*\\{[^}]*' + key + '\\s*:\\s*(-?[0-9.]+)'));
  return m ? parseFloat(m[1]) : NaN;
}
check('config 스폰 x', near(ANCHORS.spawn.x, numAfter('spawn', 'x'), 1e-6), [ANCHORS.spawn.x, numAfter('spawn', 'x')]);
check('config 스폰 z', near(ANCHORS.spawn.z, numAfter('spawn', 'z'), 1e-6), [ANCHORS.spawn.z, numAfter('spawn', 'z')]);
check('config 상자 x', near(ANCHORS.chest.x, numAfter('chest', 'x'), 1e-6), [ANCHORS.chest.x, numAfter('chest', 'x')]);
check('config 상자 z', near(ANCHORS.chest.z, numAfter('chest', 'z'), 1e-6), [ANCHORS.chest.z, numAfter('chest', 'z')]);
check('config 문 상호작용점 outsideX', near(ANCHORS.door.outsideX, numAfter('door', 'x'), 1e-6), [ANCHORS.door.outsideX, numAfter('door', 'x')]);
check('config 문 z', near(ANCHORS.door.z, numAfter('door', 'z'), 1e-6), [ANCHORS.door.z, numAfter('door', 'z')]);
check('방 경계 = config(minX/maxX/minZ/maxZ)', near(ROOM.minX, -3.25) && near(ROOM.maxX, 3.25) && near(ROOM.minZ, -2.75) && near(ROOM.maxZ, 2.75));
check('앵커 방 안', [ANCHORS.spawn, ANCHORS.chest, ANCHORS.hearth].every(a => Math.abs(a.x) < 3.05 && Math.abs(a.z) < 2.6));
check('문은 동벽(x=3.25)', near(ANCHORS.door.x, 3.25) && ANCHORS.door.z > 0.9 && ANCHORS.door.z < 2.0);
check('충돌체 라벨·반지름', cabin.colliders.every(c => Number.isFinite(c.x) && Number.isFinite(c.z) && c.r > 0.1 && c.r < 1.2 && typeof c.label === 'string'));
check('충돌체 상자 자리', cabin.colliders.some(c => c.label === 'chest' && near(c.x, ANCHORS.chest.x) && near(c.z, ANCHORS.chest.z)));
check('스폰은 어떤 충돌체와도 겹치지 않음', cabin.colliders.every(c => Math.hypot(ANCHORS.spawn.x - c.x, ANCHORS.spawn.z - c.z) > c.r * 0.6));

/* ── C. 씬 내용 ── */
const names = new Set();
let meshes = 0, sprites = 0, points = 0, lights = 0, dirLights = 0, pointLights = 0, badGeo = 0, triangles = 0;
const matNames = new Set();
cabin.group.traverse(o => {
  if (o.name) names.add(o.name);
  if (o.isMesh) {
    meshes++;
    if (o.material && o.material.name) matNames.add(o.material.name);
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
check('메시 수 충실', meshes >= 60, meshes);
check('삼각형 3만+', triangles >= 30000, Math.round(triangles));
check('스프라이트(촛불·잔광)', sprites >= 8, sprites);
check('Points 3종(불티·연기·먼지)', points >= 3, points);
check('조명 구성(방향광 + 점광 ≥4)', dirLights >= 1 && pointLights >= 4 && lights >= 6, { dirLights, pointLights, lights });
check('NaN 지오메트리 0', badGeo === 0, badGeo);

const named = (n) => !!cabin.group.getObjectByName(n);
for (const n of ['FlameStack3Layer', 'WindowGlass', 'ThresholdMat', 'HeirloomChest', 'ChestLidPivot', 'ChestRelicBeam', 'ChestGlowLight', 'ChestGlowSprite', 'ChestFloorGlow', 'WovenRug', 'HearthPointLight', 'HearthEmbers', 'ChimneySmoke', 'WindowSunbeam', 'SunbeamDustMotes', 'LanternPointLight', 'LanternGlass', 'CabinWindowSun', 'CabinHemi', 'CabinCeiling']) {
  check('씬 객체 ' + n, named(n));
}
const flame = cabin.group.getObjectByName('FlameStack3Layer');
check('화염 3겹 셰이더 메시', flame && flame.children.length === 3 && flame.children.every(m => m.material && m.material.isShaderMaterial));
check('화염 = AdditiveBlending · depthWrite false', flame && flame.children.every(m => m.material.blending === THREE.AdditiveBlending && m.material.depthWrite === false));
check('화염 프래그먼트 노이즈(fbm/snoise)', flame && flame.children[0].material.fragmentShader.includes('snoise') && flame.children[0].material.fragmentShader.includes('fbm4'));
const sun = cabin.group.getObjectByName('CabinWindowSun');
check('햇살 그림자 castShadow', sun && sun.castShadow === true && sun.shadow.mapSize.x >= 1024);
const glass = cabin.group.getObjectByName('WindowGlass');
check('창 유리 발광 맵', glass && glass.material.map && glass.material.toneMapped === false);
const lid = cabin.group.getObjectByName('ChestLidPivot');
check('상자 뚜껑 피벗 위치(뒤쪽 경첩)', lid && near(lid.position.y, 0.48, 1e-6) && lid.position.z < 0);
check('상자 몸통 배치 = anchors.chest', (() => { const c = cabin.group.getObjectByName('HeirloomChest'); return c && near(c.position.x, ANCHORS.chest.x, 1e-6) && near(c.position.z, ANCHORS.chest.z, 1e-6); })());

/* ── D. setChestOpen 0..1 ── */
const chestLight = cabin.group.getObjectByName('ChestGlowLight');
const beam = cabin.group.getObjectByName('ChestRelicBeam');
cabin.update(0.016);
cabin.setChestOpen(0);
const rotClosed = lid.rotation.x, beamClosed = beam.material.uniforms.uOpacity.value, lightClosed = chestLight.intensity;
cabin.setChestOpen(0.5);
const rotHalf = lid.rotation.x, beamHalf = beam.material.uniforms.uOpacity.value, lightHalf = chestLight.intensity;
cabin.setChestOpen(1);
const rotOpen = lid.rotation.x, beamOpen = beam.material.uniforms.uOpacity.value, lightOpen = chestLight.intensity;
check('뚜껑 닫힘 = 0rad', near(rotClosed, 0, 1e-6), rotClosed);
check('뚜껑 열림 = 뒤로 약 105°(음수 X회전)', rotOpen < -1.7 && rotOpen > -2.0, rotOpen);
check('뚜껑 반열림 단조', rotHalf < rotClosed && rotHalf > rotOpen, [rotClosed, rotHalf, rotOpen]);
check('빛기둥 불투명도 0 → 증가', near(beamClosed, 0, 1e-6) && beamHalf > beamClosed && beamOpen > beamHalf, [beamClosed, beamHalf, beamOpen]);
check('상자 불빛 세기 0 → 증가', lightHalf > lightClosed && lightOpen > lightHalf, [lightClosed, lightHalf, lightOpen]);
check('setChestOpen 범위 클램프', (() => { cabin.setChestOpen(5); const a = cabin.getChestOpen(); cabin.setChestOpen(-3); const b = cabin.getChestOpen(); cabin.setChestOpen(0); return a === 1 && b === 0; })());

/* ── E. update · 결정성 ── */
const uTimeBefore = flame.children[0].material.uniforms.uTime.value;
cabin.update(0.016); cabin.update(0.016); cabin.update(99);
const uTimeAfter = flame.children[0].material.uniforms.uTime.value;
check('update 시 화염 uTime 진행', uTimeAfter > uTimeBefore, [uTimeBefore, uTimeAfter]);
check('dt 클램프(99s → 0.05s)', near(uTimeAfter - uTimeBefore, 0.016 + 0.016 + 0.05, 1e-6), uTimeAfter - uTimeBefore);
const stats1 = cabin.getStats();
const cabin2 = createDarkEngineCabinInterior(THREE, { seed: DEFAULT_SEED });
const stats2 = cabin2.getStats();
check('시드 결정성(동일 통계)', stats1.meshes === stats2.meshes && stats1.triangles === stats2.triangles && stats1.textures === stats2.textures, [stats1, stats2]);
check('텍스처 30장+', stats1.textures >= 30, stats1.textures);
cabin2.dispose();

/* ── F. cullForCamera 컷어웨이 ── */
const south = cabin.group.getObjectByName('CabinMain') && cabin.group.children.find(g => g.name === '' || true); // 그룹 참조는 cull 결과로 확인
cabin.cullForCamera(new THREE.Vector3(2.6, 4.5, 5.7)); // 조감(방 남쪽 바깥)
const outside = { south: cabin.group.children[2].visible, ceiling: cabin.group.getObjectByName('CabinCeiling').visible };
cabin.cullForCamera(new THREE.Vector3(1.0, 1.5, 1.4)); // 방 안
const inside = { south: cabin.group.children[2].visible, ceiling: cabin.group.getObjectByName('CabinCeiling').visible };
const inside2 = { east: cabin.group.children[3].visible, west: cabin.group.children[4].visible, north: cabin.group.children[1].visible };
check('조감: 남벽·천장 숨김', outside.south === false && outside.ceiling === false, outside);
check('실내: 남벽·천장 보임', inside.south === true && inside.ceiling === true, inside);
check('실내: 동·서·북벽 보임', inside2.east === true && inside2.west === true && inside2.north === true, inside2);
cabin.cullForCamera(new THREE.Vector3(4.0, 1.5, 1.4));
check('동쪽 바깥: 동벽 숨김', cabin.group.children[3].visible === false);
cabin.cullForCamera(null); // 무시
cabin.cullForCamera(new THREE.Vector3(1.0, 1.5, 1.4));

/* ── G. dispose · 소스 위생 · 미리보기 HTML ── */
cabin.dispose();
check('dispose 후 씬에서 제거', cabin.group.parent === null);
check('dispose 후 update/setChestOpen 안전', (() => { try { cabin.update(0.016); cabin.setChestOpen(0.7); return true; } catch (e) { return false; } })());
check('소스 Math.random 금지', !/Math\.random\s*\(/.test(src));
{
  // 주석을 제거한 실행 코드에만 EffectComposer/Bloom/HalfFloat 가 없는지(헤더 주석의 '미사용' 문구는 제외)
  const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');
  check('EffectComposer/UnrealBloomPass/HalfFloat 미사용(실행 코드)', !/EffectComposer|UnrealBloomPass|HalfFloatType|HalfFloat/.test(codeOnly));
}
check('3겹 노이즈 화염 셰이더 재사용(NOISE_GLSL · FLAME_FRAG)', src.includes('const NOISE_GLSL') && src.includes('const FLAME_FRAG') && src.includes('FIRE_LAYERS'));
check('vendor three 로컬 ES 모듈 import', src.includes("from '../../vendor/three/three.module.min.js'"));
check('내보내기: named + default', /export function createDarkEngineCabinInterior/.test(src) && /export default createDarkEngineCabinInterior/.test(src));
check('미리보기 importmap three 로컬 벤더', preview.includes('"three": "./vendor/three/three.module.min.js"'));
check('미리보기 프리셋 3버튼', ['data-preset="overview"', 'data-preset="chest"', 'data-preset="hearth"'].every(s => preview.includes(s)));
check('미리보기 상자 열기/닫기 버튼', preview.includes('id="chestBtn"') && preview.includes('상자 열기') && preview.includes('상자 닫기'));
check('미리보기 viewport-fit=cover · safe-area', preview.includes('viewport-fit=cover') && preview.includes('env(safe-area-inset-top'));
check('미리보기 reduced-motion 배려', preview.includes('prefers-reduced-motion'));
check('미리보기 모듈 import', preview.includes("from './src/act1/act1_cabin_interior_darkengine.js'"));

console.log(`\n${MODULE_ID} v${MODULE_VERSION} QA: ${pass} PASS · ${fail} FAIL`);
if (fail) { console.log('FAILURES:', failures.length); process.exit(1); }
