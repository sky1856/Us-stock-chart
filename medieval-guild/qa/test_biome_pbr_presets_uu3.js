// UU3 QA — biome_pbr_presets_uu3 독립 검증 (node 실행)
import assert from 'node:assert/strict';
import {
  BIOME_IDS, MATERIAL_IDS, BIOME_PBR_PRESETS, VERIFICATION_LEVELS,
  validatePreset, validateCatalog, getPreset, listPresets, planBiomeTransition,
} from '../src/dungeon/biome_pbr_presets_uu3.js';

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };
const clone = (v) => JSON.parse(JSON.stringify(v));

// 카탈로그 기본
ok(validateCatalog(BIOME_PBR_PRESETS).ok, 'catalog valid');
ok(BIOME_PBR_PRESETS.length === 5, '5 biomes');
ok(listPresets(1).length === 4 && listPresets(2).length === 1, 'act split 4/1');
ok(listPresets(3).length === 0 && listPresets('1').length === 0, 'bad act empty');
ok(getPreset('catacombs').nameKo === '카타콤', 'getPreset');
ok(getPreset('constructor') === null && getPreset(null) === null && getPreset(42) === null, 'proto/numeric id null');
ok(VERIFICATION_LEVELS.render === 'render-unverified', 'verification levels');

for (const p of BIOME_PBR_PRESETS) {
  ok(validatePreset(p).ok, `preset ${p.id}`);
  ok(MATERIAL_IDS.includes(p.floor.materialId) && MATERIAL_IDS.includes(p.wall.materialId), `${p.id} materials registered`);
  ok(p.floor.mobileTexturePx <= p.floor.desktopTexturePx, `${p.id} mobile<=desktop`);
  ok(p.lighting.fillIntensity <= p.lighting.keyIntensity, `${p.id} fill<=key`);
  ok(p.fog.far > p.fog.near, `${p.id} fog far>near`);
}
ok(new Set(BIOME_PBR_PRESETS.map((p) => p.id)).size === 5, 'unique ids');
ok(BIOME_IDS.every((id) => getPreset(id)), 'all required present');

// 반례: 오염/위조 입력 fail-closed
const base = () => clone(getPreset('hub_arden'));
const bad = (mut, msg) => { const p = base(); mut(p); ok(!validatePreset(p).ok, msg); };
bad((p) => { p.id = 'constructor'; }, 'proto biome');
bad((p) => { p.id = 'unknown_biome'; }, 'unregistered biome');
bad((p) => { p.nameKo = 42; }, 'numeric name');
bad((p) => { p.act = 2; }, 'act mismatch hub');
bad((p) => { p.floor.materialId = 'constructor'; }, 'proto material');
bad((p) => { p.floor.materialId = 'plastic'; }, 'unregistered material');
bad((p) => { p.wall.materialId = p.floor.materialId; }, 'floor=wall material');
bad((p) => { p.floor.roughness = 1.5; }, 'roughness>1');
bad((p) => { p.floor.roughness = Number.MAX_VALUE; }, 'huge roughness');
bad((p) => { p.floor.metalness = NaN; }, 'NaN metalness');
bad((p) => { p.floor.baseColor = 'red'; }, 'bad hex');
bad((p) => { p.floor.baseColor = '#12345'; }, 'short hex');
bad((p) => { p.floor.textureRepeat = [12]; }, 'repeat len');
bad((p) => { p.floor.textureRepeat = [0, 12]; }, 'repeat zero');
bad((p) => { p.floor.mobileTexturePx = 4096; }, 'mobile over cap');
bad((p) => { p.floor.desktopTexturePx = 512; p.floor.mobileTexturePx = 1024; }, 'mobile>desktop');
bad((p) => { p.floor.desktopTexturePx = 1000; }, 'non-pow2 texture');
bad((p) => { p.fog.density = 0.5; }, 'fog density cap');
bad((p) => { p.fog.far = p.fog.near; }, 'fog far<=near');
bad((p) => { p.lighting.keyColorTempK = 20000; }, 'color temp cap');
bad((p) => { p.lighting.keyColorTempK = Infinity; }, 'inf color temp');
bad((p) => { p.lighting.fillIntensity = 99; }, 'fill cap');
bad((p) => { p.lighting.fillIntensity = p.lighting.keyIntensity + 0.1; }, 'fill>key');
bad((p) => { p.lighting.exposure = 0; }, 'exposure floor');
bad((p) => { p.extra = 1; }, 'extra key');
bad((p) => { delete p.fog; }, 'missing fog');
ok(!validatePreset(null).ok && !validatePreset([]).ok && !validatePreset('x').ok, 'non-object');
ok(!validateCatalog([]).ok, 'empty catalog');
ok(!validateCatalog(BIOME_PBR_PRESETS.slice(1)).ok, 'missing required biome');
ok(!validateCatalog([...BIOME_PBR_PRESETS, clone(BIOME_PBR_PRESETS[0])]).ok, 'duplicate biome');

// sparse / throwing getter (실행 없이 거부)
const sparse = clone(BIOME_PBR_PRESETS); delete sparse[1];
ok(!validateCatalog(sparse).ok, 'sparse catalog');
let getterRan = false;
const evil = base();
Object.defineProperty(evil.floor, 'roughness', { enumerable: true, get() { getterRan = true; throw new Error('boom'); } });
ok(!validatePreset(evil).ok && !getterRan, 'throwing getter not executed');

// 전환 보간
const t0 = planBiomeTransition('hub_arden', 'catacombs', 0);
const t1 = planBiomeTransition('hub_arden', 'catacombs', 1);
const tm = planBiomeTransition('hub_arden', 'catacombs', 0.5);
ok(t0.ok && t0.fog.density === getPreset('hub_arden').fog.density, 't=0 from');
ok(t1.ok && t1.lighting.keyColorTempK === 2700, 't=1 to');
ok(tm.ok && tm.fog.density > t0.fog.density && tm.fog.density < t1.fog.density, 'mid fog between');
ok(/^#[0-9a-f]{6}$/.test(tm.fog.color), 'mid fog hex');
ok(tm.floorMaterialId === getPreset('catacombs').floor.materialId, 'mid switches material');
ok(!planBiomeTransition('hub_arden', 'catacombs', -0.1).ok, 't<0 rejected');
ok(!planBiomeTransition('hub_arden', 'catacombs', 1.1).ok, 't>1 rejected');
ok(!planBiomeTransition('hub_arden', 'catacombs', NaN).ok, 't NaN rejected');
ok(!planBiomeTransition('constructor', 'catacombs', 0.5).ok, 'proto from rejected');
ok(!planBiomeTransition('hub_arden', 'nope', 0.5).ok, 'unregistered to rejected');

console.log(`UU3 QA: ${pass} pass, 0 fail`);
