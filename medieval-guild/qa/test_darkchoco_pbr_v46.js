// test_darkchoco_pbr_v46.js — 《다크 솔트》 다크초코 3D 엔진 v4.6 「CC0 실사 PBR 12종 + 림라이트·블롭·안티타일링」 단위 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_pbr_v46.js
//
// 실제 tex-v46/ 파일(존재·바이트·sha256 앞 16자리)을 manifest.json 과 대조하고,
// Fake THREE 로 로더·ORM 팩·재질 적용·림라이트 주입·블롭 그림자·안티타일링 3연산을 검증한다.
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import P46, {
  MODULE_ID, MODULE_VERSION, PBR_PACK_DIR, PBR_TEXTURE_SIZE, PBR_MAP_KINDS, PBR_COLOR_SPACE,
  PBR_MATERIALS, PBR_MATERIAL_IDS, PBR_PACK_TOTALS, PBR_DEFAULTS,
  normalizeBaseUrl, materialUrls, packUrls, normalizePBROptions,
  ormFromPixels, packORMFromPixels, loadPBRPack, setPBRRepeat, applyPBRToMaterial, createPBRMaterial,
  RIM_DEFAULTS, RIM_GLSL, normalizeRimOptions, applyRimLight,
  BLOB_DEFAULTS, makeBlobGradient, makeBlobShadowTexture, createBlobShadow, updateBlobShadow,
  ANTITILE_MODES, ANTITILE_DEFAULTS, ANTITILE_GLSL, antiTileGLSL, detectMapUvVar, normalizeAntiTileOptions, applyAntiTile,
} from '../src/dungeon/darkchoco_pbr_v46.js';

let pass = 0; let fail = 0;
function check(name, cond, detail) {
  if (cond) { pass += 1; } else { fail += 1; console.log('FAIL: ' + name + (detail !== undefined ? ' — ' + detail : '')); }
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MOD_PATH = path.join(HERE, '..', 'src', 'dungeon', 'darkchoco_pbr_v46.js');
const PACK_DIR = path.join(HERE, '..', 'src', 'dungeon', PBR_PACK_DIR);
const src = readFileSync(MOD_PATH, 'utf8');

/* ════════════════ 1. 정적 규율 · 공개 규격 ════════════════ */
check('no Math.random', !/Math\.random\s*\(/.test(src));
check('no ES import (THREE 주입식 독립 모듈)', !/^\s*import\s/m.test(src));
check('no window/eval/new Function', !/\bwindow\./.test(src) && !/\beval\s*\(/.test(src) && !/new Function\s*\(/.test(src));
check('no external texture/CSS asset dependency (canvas only)', !/https?:\/\/(?!polyhaven|ambientcg)/.test(src));
check('module id/version', MODULE_ID === 'darkchoco_pbr_v46' && MODULE_VERSION === '46.0.0');
check('default export complete', P46 && P46.loadPBRPack === loadPBRPack && P46.applyRimLight === applyRimLight && P46.createBlobShadow === createBlobShadow && P46.applyAntiTile === applyAntiTile && P46.PBR_MATERIALS === PBR_MATERIALS);
check('12 materials · 39 maps · 2.13MB', PBR_MATERIAL_IDS.length === 12 && PBR_PACK_TOTALS.files === 39 && PBR_PACK_TOTALS.bytes === 2235556 && (PBR_PACK_TOTALS.bytes / 1048576).toFixed(2) === '2.13', JSON.stringify(PBR_PACK_TOTALS));
check('material metadata frozen', Object.isFrozen(PBR_MATERIALS) && Object.isFrozen(PBR_MATERIALS.metal_gold_hammered) && Object.isFrozen(PBR_MATERIALS.metal_gold_hammered.maps));
check('all CC0 + source attribution', PBR_MATERIAL_IDS.every((id) => /CC0/.test(PBR_MATERIALS[id].license) && PBR_MATERIALS[id].source && PBR_MATERIALS[id].sourceUrl.startsWith('https://') && PBR_MATERIALS[id].author && PBR_MATERIALS[id].ko));
check('map kinds', PBR_MAP_KINDS.join(',') === 'diff,nor,rough,metal,disp');
check('colorspace: diff srgb only', PBR_COLOR_SPACE.diff === 'srgb' && PBR_COLOR_SPACE.nor === 'linear' && PBR_COLOR_SPACE.rough === 'linear' && PBR_COLOR_SPACE.metal === 'linear' && PBR_COLOR_SPACE.disp === 'linear');
check('metal maps only on 2 metals · disp only gold', PBR_MATERIAL_IDS.filter((id) => PBR_MATERIALS[id].maps.includes('metal')).join(',') === 'metal_iron_rusty,metal_gold_hammered' && PBR_MATERIAL_IDS.filter((id) => PBR_MATERIALS[id].maps.includes('disp')).join(',') === 'metal_gold_hammered');

/* ════════════════ 2. 팩 파일 ↔ manifest 실물 대조 ════════════════ */
const manifest = JSON.parse(readFileSync(path.join(PACK_DIR, 'manifest.json'), 'utf8'));
check('manifest pack id/count', manifest.pack === 'pbr-pack-v45' && manifest.count === 12 && manifest.total_bytes === PBR_PACK_TOTALS.bytes);
let fileOk = 0; let fileBad = [];
for (const m of manifest.materials) {
  const meta = PBR_MATERIALS[m.id];
  if (!meta || meta.bytes !== m.bytes || meta.license !== m.license || meta.sourceId !== m.source_id || meta.sourceUrl !== m.source_url) fileBad.push(m.id + ':meta');
  const kinds = m.maps ? Object.keys(m.maps).sort() : [];
  if (!meta || JSON.stringify(meta.maps.slice().sort()) !== JSON.stringify(kinds)) fileBad.push(m.id + ':kinds');
  for (const kind of Object.keys(m.maps || {})) {
    const info = m.maps[kind];
    const fp = path.join(PACK_DIR, info.file);
    if (!existsSync(fp)) { fileBad.push(info.file + ':missing'); continue; }
    const buf = readFileSync(fp);
    const sha = createHash('sha256').update(buf).digest('hex').slice(0, 16);
    if (statSync(fp).size !== info.bytes || buf.length !== info.bytes) fileBad.push(info.file + ':size');
    if (sha !== info.sha256_16) fileBad.push(info.file + ':sha');
    if (info.size[0] !== PBR_TEXTURE_SIZE || info.size[1] !== PBR_TEXTURE_SIZE) fileBad.push(info.file + ':dims');
    fileOk += 1;
  }
}
check('39 map files exist · exact bytes · sha256_16 · 512px', fileOk === 39 && fileBad.length === 0, fileBad.slice(0, 6).join(', '));
check('total pack bytes on disk = 2235556', manifest.materials.reduce((a, x) => a + x.bytes, 0) === 2235556);

/* ════════════════ 3. URL 규격 · 옵션 정규화 ════════════════ */
check('normalizeBaseUrl', normalizeBaseUrl('x/y') === 'x/y/' && normalizeBaseUrl('x/y/') === 'x/y/' && normalizeBaseUrl('') === './' + PBR_PACK_DIR + '/');
check('materialUrls', materialUrls('b/', 'stone_slab_wet').diff === 'b/stone_slab_wet/stone_slab_wet_diff.webp' && materialUrls('b', 'metal_iron_rusty').metal === 'b/metal_iron_rusty/metal_iron_rusty_metal.webp' && materialUrls('b', 'nope') === null);
const allUrls = packUrls('https://cdn.example/tex-v46');
check('packUrls 12종 39경로', Object.keys(allUrls).length === 12 && Object.values(allUrls).reduce((a, u) => a + Object.keys(u).length, 0) === 39);
check('packUrls gold has disp', allUrls.metal_gold_hammered.disp.endsWith('metal_gold_hammered/metal_gold_hammered_disp.webp'));
const o1 = normalizePBROptions({ id: 'planks_old_oak' });
check('options default tileMeters from meta', o1.tileMeters === PBR_MATERIALS.planks_old_oak.tileMeters && o1.repeat === 1);
const o2 = normalizePBROptions({ id: 'stone_slab_wet', sizeMeters: 6.4 });
check('repeat = sizeMeters / tileMeters', Math.abs(o2.repeat - 6.4 / PBR_MATERIALS.stone_slab_wet.tileMeters) < 1e-9 && o2.repeat === 2);
const o3 = normalizePBROptions({ id: 'metal_gold_hammered' });
check('gold normalBoost 1.7', o3.normalScale === 1.7 && normalizePBROptions({ id: 'metal_gold_hammered', normalScale: 1.2 }).normalScale === 1.2);
check('options clamp', normalizePBROptions({ anisotropy: 999, envMapIntensity: -5, tileMeters: 0 }).anisotropy === 16 && normalizePBROptions({ envMapIntensity: -5 }).envMapIntensity === 0 && normalizePBROptions({ tileMeters: 0 }).tileMeters === 0.2);
check('options fail-closed(비객체)', normalizePBROptions(null).anisotropy === PBR_DEFAULTS.anisotropy);

/* ════════════════ 4. ORM 팩(순수) ════════════════ */
const rough = new Uint8Array(4 * 4 * 4).fill(120);
const metal = new Uint8Array(4 * 4 * 4).fill(200);
const orm = ormFromPixels(4, rough, metal);
check('ormFromPixels R=255 G=rough B=metal A=255', orm.length === 64 && orm[0] === 255 && orm[1] === 120 && orm[2] === 200 && orm[3] === 255 && orm[63] === 255);
const ormNoMetal = ormFromPixels(4, rough, null);
check('ormFromPixels metal 없음 → B=0', ormNoMetal[2] === 0 && ormNoMetal[1] === 120);

/* ════════════════ 5. Fake THREE — 로더 · 재질 · 림 · 블롭 · 안티타일 ════════════════ */
function makeFakeTHREE() {
  class Color { constructor(v) { this.value = v; this.r = 0.6; this.g = 0.7; this.b = 0.9; } set(v) { this.value = v; return this; } }
  class DataTexture {
    constructor(data, w, h, fmt) { this.image = { data, width: w, height: h }; this.data = data; this.width = w; this.height = h; this.format = fmt; this.encoding = 0; this.userData = {}; this.needsUpdate = false; }
  }
  class PlaneGeometry { constructor(w, h) { this.type = 'PlaneGeometry'; this.parameters = { width: w, height: h }; } }
  class MeshBasicMaterial { constructor(p) { Object.assign(this, p || {}); this.type = 'MeshBasicMaterial'; } }
  class MeshStandardMaterial { constructor(p) { Object.assign(this, p || {}); this.type = 'MeshStandardMaterial'; this.userData = {}; this.color = new Color(p && p.color); this.normalScale = { x: 1, y: 1 }; this.aoMapIntensity = 1; this.envMapIntensity = 1; this.needsUpdate = false; } }
  class Mesh {
    constructor(geo, mat) { this.geometry = geo; this.material = mat; this.userData = {}; this.name = ''; this.renderOrder = 0; this.rotation = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }; this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }; this.scale = { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }; }
  }
  function FakeTexture() { this.encoding = 0; this.wrapS = 0; this.wrapT = 0; this.anisotropy = 0; this.userData = {}; this.needsUpdate = false; this.generateMipmaps = false; this.repeat = { x: 1, y: 1 }; }
  class TextureLoader {
    load(url, onLoad) { const t = new FakeTexture(); t.url = url; if (onLoad) onLoad(t); }
  }
  return {
    Color, DataTexture, PlaneGeometry, MeshBasicMaterial, MeshStandardMaterial, Mesh, TextureLoader,
    sRGBEncoding: 3001, LinearEncoding: 3000, RGBAFormat: 1023, RepeatWrapping: 1000, LinearFilter: 1006, LinearMipmapLinearFilter: 1008, DoubleSide: 2,
  };
}
const T = makeFakeTHREE();

// 로더: 12종 × 맵 39개 · 색공간 · wrap · anisotropy
const loadedPack = await loadPBRPack(T, { baseUrl: 'mem://tex-v46/', maxAnisotropy: 4, buildORM: false });
check('loadPBRPack 39 textures loaded · failed 0', loadedPack.loaded === 39 && loadedPack.failed.length === 0 && Object.keys(loadedPack.sets).length === 12, JSON.stringify(loadedPack.failed.slice(0, 2)));
const sw = loadedPack.sets.stone_slab_wet.textures;
check('diff sRGB · nor/rough linear', sw.diff.encoding === 3001 && sw.nor.encoding === 3000 && sw.rough.encoding === 3000);
check('wrap Repeat · anisotropy ≤ maxAnisotropy', sw.diff.wrapS === 1000 && sw.diff.wrapT === 1000 && sw.diff.anisotropy === 4 && sw.diff.userData.dcPbrKind === 'diff');
check('url loaded from resolved path', sw.diff.url === 'mem://tex-v46/stone_slab_wet/stone_slab_wet_diff.webp');
const gd = loadedPack.sets.metal_gold_hammered.textures;
check('gold disp + metal loaded', !!gd.disp && !!gd.metal && gd.disp.encoding === 3000 && gd.metal.encoding === 3000);
check('only id filtering', (await loadPBRPack(T, { only: ['leather_brown'], buildORM: false })).loaded === 3);

// ORM DataTexture (Fake)
const dt = packORMFromPixels(T, 4, rough, metal, { anisotropy: 4, name: 'test' });
check('packORMFromPixels DataTexture', dt && dt.width === 4 && dt.data[0] === 255 && dt.data[1] === 120 && dt.data[2] === 200 && dt.encoding === 3000 && dt.needsUpdate === true && dt.name === 'test_ORM');
check('packORMFromPixels null THREE → null', packORMFromPixels(null, 4, rough, metal) === null);

// 재질 적용
const mat = new T.MeshStandardMaterial({ name: 'kitStone', envMapIntensity: 0.46 });
const ret = applyPBRToMaterial(mat, loadedPack.sets.rock_wall_broken, { id: 'rock_wall_broken', envMapIntensity: 0.5, normalScale: 1.2 });
check('applyPBRToMaterial assigns maps', mat.map === sw ? false : (mat.map === loadedPack.sets.rock_wall_broken.textures.diff && mat.normalMap === loadedPack.sets.rock_wall_broken.textures.nor));
check('applyPBRToMaterial roughness map 1.0 · 비금속 metalness 0', mat.roughnessMap === loadedPack.sets.rock_wall_broken.textures.rough && mat.metalnessMap === undefined && mat.roughness === 1 && mat.metalness === 0);
const matIron = new T.MeshStandardMaterial();
applyPBRToMaterial(matIron, loadedPack.sets.metal_iron_rusty, {});
check('applyPBRToMaterial 금속 재질 metalnessMap + 1.0', matIron.metalnessMap === loadedPack.sets.metal_iron_rusty.textures.metal && matIron.metalness === 1);
check('applyPBRToMaterial normalScale/env · needsUpdate · userData (ORM 없으면 AO 중립 0)', mat.normalScale.x === 1.2 && mat.normalScale.y === 1.2 && mat.aoMapIntensity === 0 && mat.envMapIntensity === 0.5 && mat.needsUpdate === true && mat.userData.dcPbr.id === 'rock_wall_broken');
check('applyPBRToMaterial returns same material', ret === mat);
check('applyPBRToMaterial fail-closed', applyPBRToMaterial(null, loadedPack.sets.rock_wall_broken) === null && applyPBRToMaterial(mat, null) === mat);

// ORM 세트가 있으면 ao/rough/metal 모두 ORM 텍스처로
const matOrm = new T.MeshStandardMaterial();
const setWithOrm = { id: 'stone_slab_wet', textures: Object.assign({}, sw, { orm: dt }) };
applyPBRToMaterial(matOrm, setWithOrm, {});
check('ORM 있으면 aoMap=roughnessMap=metalnessMap=orm · aoMapIntensity 1', matOrm.aoMap === dt && matOrm.roughnessMap === dt && matOrm.metalnessMap === dt && matOrm.aoMapIntensity === 1);
const packMetalOrm = await loadPBRPack(T, { ormIds: ['metal_iron_rusty', 'metal_gold_hammered'], buildORM: false });
check('ormIds 옵션은 지정 재질만 ORM 대상(로드 자체는 39)', packMetalOrm.loaded === 39 && packMetalOrm.sets.stone_slab_wet.textures.orm === undefined);

// createPBRMaterial
const created = createPBRMaterial(T, setWithOrm, { color: 0x8899aa, envMapIntensity: 0.4, normalScale: 1.1 });
check('createPBRMaterial', created && created.name === 'pbr46_stone_slab_wet' && created.color.value === 0x8899aa && created.envMapIntensity === 0.4 && created.normalScale.x === 1.1 && created.map === sw.diff && created.aoMap === dt);
check('createPBRMaterial null THREE → null', createPBRMaterial(null, setWithOrm) === null);

// setPBRRepeat
const rep = setPBRRepeat(setWithOrm, 3);
check('setPBRRepeat 3 (orm 포함)', rep === 3 && sw.diff.repeat.x === 3 && dt.repeat.x === 3 && dt.repeat.y === 3);

/* ── 림라이트 ── */
check('RIM_DEFAULTS from reference (pow 2.6~4.0 · strength 0.5~0.9 · cool moon)', RIM_DEFAULTS.power >= 2.6 && RIM_DEFAULTS.power <= 4.0 && RIM_DEFAULTS.strength >= 0.5 && RIM_DEFAULTS.strength <= 0.9 && RIM_DEFAULTS.color === 0x9ab4e8);
check('RIM_GLSL fresnel formula', /pow\(\s*1\.0 - clamp\(\s*dot\(\s*normalize\(\s*normal\s*\), normalize\(\s*vViewPosition\s*\)\s*\), 0\.0, 1\.0\s*\), uDcRimPow\s*\)\s*\*\s*uDcRimStrength/.test(RIM_GLSL));
const rimMat = new T.MeshStandardMaterial();
let prevCalled = 0;
rimMat.onBeforeCompile = function () { prevCalled += 1; };
rimMat.customProgramCacheKey = function () { return 'prev-key'; };
const rim = applyRimLight(T, rimMat, { power: 2.8, strength: 0.6, color: 0x55c8ff });
const shader = { uniforms: {}, fragmentShader: 'void main() {\n#include <emissivemap_fragment>\n}' };
rimMat.onBeforeCompile(shader, null);
check('rim: prev onBeforeCompile chain preserved', prevCalled === 1);
check('rim: uniforms injected + GLSL after emissivemap_fragment', shader.uniforms.uDcRimPow === rim.uniforms.uDcRimPow && shader.uniforms.uDcRimStrength.value === 0.6 && /emissivemap_fragment>\n[^\n]*totalEmissiveRadiance \+= uDcRimColor/.test(shader.fragmentShader) && /uniform vec3 uDcRimColor/.test(shader.fragmentShader));
check('rim: customProgramCacheKey prev 보존 + 파라미터', rimMat.customProgramCacheKey().startsWith('prev-key|dcrim-2.80-0.60-'));
check('rim: idempotent handle', applyRimLight(T, rimMat, { strength: 0.7 }) === rim && rimMat.userData.dcRim.uniforms.uDcRimStrength.value === 0.7);
check('rim: normalize clamps', normalizeRimOptions({ power: 99, strength: -3 }).power === 8 && normalizeRimOptions({ strength: -3 }).strength === 0);

/* ── 블롭 그림자 ── */
const grad = makeBlobGradient(32, 0.6);
const center = ((15 * 32 + 15) * 4);
const corner = 0;
check('blob gradient: center alpha ~0.6 · corner 0 · RGB black', grad[center + 3] > 130 && grad[center + 3] <= 153 && grad[corner + 3] === 0 && grad[center] === 0 && grad[center + 1] === 0 && grad[center + 2] === 0, String(grad[center + 3]));
check('blob gradient deterministic', JSON.stringify(makeBlobGradient(32, 0.6)) === JSON.stringify(grad));
const tex = makeBlobShadowTexture(T, { textureSize: 64 });
check('blob texture DataTexture 64px', tex && tex.width === 64 && tex.height === 64 && tex.name === 'dc_blob_shadow' && tex.needsUpdate === true);
const blob = createBlobShadow(T, { size: 1.3, opacity: 0.6, x: 1, z: 2 });
check('blob mesh: plane -π/2 · y 0.012 · transparent depthWrite false · renderOrder 2', blob && blob.rotation.x === -Math.PI / 2 && blob.position.y === 0.012 && blob.position.x === 1 && blob.position.z === 2 && blob.material.transparent === true && blob.material.depthWrite === false && blob.renderOrder === 2 && blob.material.map instanceof T.DataTexture);
const u0 = updateBlobShadow(blob, 0); const sx0 = blob.scale.x;
const u1 = updateBlobShadow(blob, 1); const u5 = updateBlobShadow(blob, 5);
check('blob update: h=0 scale 1 op 0.6', u0.scale === 1 && u0.opacity === 0.6 && sx0 === 1);
check('blob update: h=1 scale 1.4 op 0.3', Math.abs(u1.scale - 1.4) < 1e-9 && Math.abs(u1.opacity - 0.3) < 1e-9);
check('blob update: minOpacity 0.15 floor', u5.opacity === 0.15 && blob.material.opacity === 0.15);
check('blob fail-closed', updateBlobShadow(null, 1) === null && createBlobShadow(null) === null);
check('BLOB_DEFAULTS from reference (128px · 0.6 · 1.0~1.4m)', BLOB_DEFAULTS.textureSize === 128 && BLOB_DEFAULTS.opacity === 0.6 && BLOB_DEFAULTS.size >= 1.0 && BLOB_DEFAULTS.size <= 1.4);

/* ── 안티타일링 UV 3연산 ── */
check('ANTITILE modes', ANTITILE_MODES.join(',') === 'off,rot2,rot3' && ANTITILE_DEFAULTS.mode === 'rot3' && ANTITILE_DEFAULTS.angle === 0.2);
check('rot3 GLSL: 3 texture2D samples + noise weights', (ANTITILE_GLSL.rot3.match(/texture2D\( map, dcUv\d \)/g) || []).length === 3 && /dcW0/.test(ANTITILE_GLSL.rot3) && /dcS2/.test(ANTITILE_GLSL.rot3) && /sampledDiffuseColor/.test(ANTITILE_GLSL.rot3));
check('rot2 GLSL: 2 samples only', (ANTITILE_GLSL.rot2.match(/texture2D\( map, dcUv\d \)/g) || []).length === 2 && !/dcS2/.test(ANTITILE_GLSL.rot2));
check('anti-tile normalize', normalizeAntiTileOptions({ mode: 'bogus' }).mode === 'rot3' && normalizeAntiTileOptions({ strength: 9, angle: 9 }).strength === 1 && normalizeAntiTileOptions({ angle: 9 }).angle === 0.8);
const atMat = new T.MeshStandardMaterial();
const at = applyAntiTile(atMat, { mode: 'rot3', strength: 0.8, angle: 0.2 });
const sh2 = { uniforms: {}, fragmentShader: 'void main() {\n#include <map_fragment>\n}' };
atMat.onBeforeCompile(sh2, null);
check('anti-tile: uniform + map_fragment 교체 (3샘플)', !!sh2.uniforms.uDcAntiTile && Array.isArray(sh2.uniforms.uDcAntiTile.value) && sh2.uniforms.uDcAntiTile.value[0] === 0.2 && sh2.uniforms.uDcAntiTile.value[1] === 0.8 && !/^.*#include <map_fragment>/m.test(sh2.fragmentShader) && (sh2.fragmentShader.match(/texture2D\( map,/g) || []).length === 3);
check('anti-tile: customProgramCacheKey', /dcanti-rot3-0\.80-0\.20/.test(atMat.customProgramCacheKey()));
check('anti-tile: set() updates uniform + mode', at.set({ mode: 'rot2', strength: 0.5 }).mode === 'rot2' && atMat.userData.dcAntiTile.uniforms.uDcAntiTile.value[1] === 0.5 && /dcanti-rot2-0\.50/.test(atMat.customProgramCacheKey()));
check('anti-tile: idempotent handle', applyAntiTile(atMat, { strength: 0.4 }) === at);
check('anti-tile: r151+ vMapUv 자동 대응 (r147 vUv)', /vec2 dcUv0 = vMapUv;/.test(antiTileGLSL('rot3', 'vMapUv')) && /dcS2 = texture2D\( map, dcUv2 \)/.test(antiTileGLSL('rot3', 'vMapUv')) && !/\bvUv\b/.test(antiTileGLSL('rot3', 'vMapUv')) && /vec2 dcUv0 = vUv;/.test(antiTileGLSL('rot3')) && /vec2 dcUv0 = vUv;/.test(antiTileGLSL('rot3', 'bad name;')));
const atMat2 = new T.MeshStandardMaterial();
applyAntiTile(atMat2, { mode: 'rot3' });
const sh3 = { uniforms: {}, fragmentShader: 'void main() {\n#include <map_fragment>\n}' };
atMat2.onBeforeCompile(sh3, null);
check('anti-tile: 기본 vUv 경로(r147)', /vec2 dcUv0 = vUv;/.test(sh3.fragmentShader));
const atMat3 = new T.MeshStandardMaterial();
applyAntiTile(atMat3, { mode: 'rot3' }, { ShaderChunk: { map_fragment: 'vec4 sampledDiffuseColor = texture2D( map, vMapUv );' } });
const sh4 = { uniforms: {}, fragmentShader: 'void main() {\n#include <map_fragment>\n}' };
atMat3.onBeforeCompile(sh4, null);
check('anti-tile: THREE 주입 시 ShaderChunk 로 vMapUv 자동 판별(r169)', detectMapUvVar({ ShaderChunk: { map_fragment: 'texture2D( map, vMapUv )' } }) === 'vMapUv' && detectMapUvVar(T) === 'vUv' && /vec2 dcUv0 = vMapUv;/.test(sh4.fragmentShader) && !/\bvUv\b/.test(sh4.fragmentShader));
const rPix = new Uint8Array(16); [10, 20, 30, 40].forEach((v, i) => { rPix[i * 4] = v; });
const ormFlip = ormFromPixels(2, rPix, null, true);
check('ormFromPixels flipY 행 반전', ormFlip[1] === 30 && ormFlip[5] === 40 && ormFlip[8 + 1] === 10 && ormFlip[12 + 1] === 20 && ormFlip[0] === 255);

/* ── Dot REVIEW 회귀 3건 (상속 키 fail-closed · 중복 ID 1회 로드) ── */
check('inherited material IDs fail closed (constructor/__proto__/toString → null)', ['constructor', '__proto__', 'toString'].every((id) => {
  try { return materialUrls('/x/', id) === null; } catch (e) { return false; }
}));
{
  let requests = 0;
  const loader = { load(url, onLoad) { requests += 1; onLoad({ isTexture: true, repeat: { x: 1, y: 1 }, userData: {} }); } };
  let invalidPack = null;
  try { invalidPack = await loadPBRPack({}, { only: ['constructor', '__proto__', 'toString'], loader, buildORM: false }); } catch (e) { invalidPack = null; }
  check('invalid inherited IDs in only[] do not reject or load', !!invalidPack && invalidPack.loaded === 0 && requests === 0);
  const once = await loadPBRPack({}, { only: ['leather_brown'], loader, buildORM: false });
  requests = 0;
  const repeated = await loadPBRPack({}, { only: ['leather_brown', 'leather_brown', 'leather_brown'], loader, buildORM: false });
  check('duplicate registered IDs load maps once', requests === once.loaded && repeated.loaded === once.loaded && Object.keys(repeated.sets).length === 1);
}

console.log(`darkchoco pbr v46 QA ${pass}/${pass + fail} PASS`);
if (fail) process.exit(1);
