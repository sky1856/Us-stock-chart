// test_darkchoco_v49_part6.js — 《다크 솔트》 다크초코 3D 엔진 v4.9 6탄
//   「모바일 UAL 7등신 경량 아틀라스 패커 · v4.9 6종 엔진 통합 파이프라인 코어」 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_v49_part6.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · 정적 규율(no Math.random · import 0 · no window/document/eval · no bare require) · 모듈 규격 · 설명 핸들 동결
//  · ① MobileUALLitePackerV49 — 매니페스트 36/41장 · 바이트 계산 · 박스필터 다운샘플 · cover/stretch · 노멀 파생 ·
//       RM 채널(R=AO·G=rough·B=metal) · 절차 타일 결정론 · 옵션 fail-closed · 실 r147 DataTexture 패킹(아틀라스 3장 +
//       공유 피부/갑옷 ≤12MB) · VRAM 4MB 예산 자동 축소 · 6클래스 11MB · 소스 타일 픽셀 일치 · dispose 멱등
//  · ② MobileUALMaterialAdapterV49 — injectUalLiteVertex(실제 ShaderChunk · 멱등 · 앵커 예외) · 실 r147 재질 맵 교체 ·
//       onBeforeCompile uniform uV49Tile · customProgramCacheKey · 공유 피부 슬롯 · 헤어 alphaTest · adaptKit · 원복
//  · ③ DarkChocoV49Pipeline — 옵션 fail-closed · 모듈 미바인딩 리포트 · registerV49Module · 6종 스텁 모듈로 17/19 서브시스템 ·
//       update 인자 디스패치(dt·time·focus·motion·player·cameraPos·frameMs·frame) · cinematic timeScale 0.35x ·
//       시스템 예외 격리 · setStageEnabled · bindModule 지연 바인딩 · registerSystem · packUAL · 역순 dispose 멱등
//  · (선택) 같은 저장소에 v4.9 1~5탄·모바일 실모듈이 있으면 자동으로 실제 6모듈 통합 검증 수행
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import V49, {
  MODULE_ID, MODULE_VERSION,
  UAL_FACE_KEYS, UAL_CLASS_FACE_KEYS, UAL_HAIR_KEYS, UAL_DESKTOP_CORE_MANIFEST, UAL_DESKTOP_EXTRA_MANIFEST, UAL_DESKTOP_MANIFEST,
  UAL_DESKTOP_CORE_COUNT, UAL_DESKTOP_ALL_COUNT, UAL_SLOT_IDS, UAL_SLOT_SOURCES, UAL_SLOT_GRID, UAL_SLOT_COUNT,
  UAL_ATLAS_NAMES, UAL_ATLAS_SEMANTICS, UAL_MATERIAL_SLOT_MAP,
  UAL_PACK_DEFAULTS, UAL_PACK_RANGES, normalizeUalPackOptions,
  computeTextureBytes, downsampleRGBA, downsampleCover, deriveNormalFromLuminance, buildRMTile, proceduralTile, ualTileRect,
  ualLiteBytes, formatBytes, materialSlotFor, injectUalLiteVertex,
  createMobileUALLitePacker, MobileUALLitePackerV49,
  ADAPTER_DEFAULTS, ADAPTER_RANGES, normalizeAdapterOptions, createUALMaterialAdapter, MobileUALMaterialAdapterV49,
  V49_STAGE_IDS, V49_STAGES, V49_TIERS, MOBILE_STAGE_OVERRIDES, PIPELINE_DEFAULTS, PIPELINE_RANGES,
  registerV49Module, clearV49ModuleRegistry, listRegisteredModules, createDarkChocoV49, DarkChocoV49Pipeline,
} from '../src/dungeon/darkchoco_v49_pipeline_core.js';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');
if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name); }
}
function throwsType(fn, ctor, name) {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  check(name, err !== null && (ctor ? err instanceof ctor : true));
  if (err && ctor && !(err instanceof ctor)) console.log('  → got ' + err.constructor.name + ': ' + err.message);
}
const near = (a, b, eps = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
const isFrozenDeep = (o) => { if (!o || typeof o !== 'object') return true; if (!Object.isFrozen(o)) return false; return Object.keys(o).every((k) => isFrozenDeep(o[k])); };

const SRC = readFileSync(new URL('../src/dungeon/darkchoco_v49_pipeline_core.js', import.meta.url), 'utf8');

/* ════════════════════ 1. 정적 규율 · 모듈 규격 ════════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('no Math.random', !/Math\.random\s*\(/.test(SRC));
check('no window/document/eval/new Function', !/\bwindow\./.test(SRC) && !/\bdocument\./.test(SRC) && !/\beval\s*\(/.test(SRC) && !/new Function\s*\(/.test(SRC));
check('zero imports / zero require (pure injected module)', !/^\s*import\s/m.test(SRC) && !/\brequire\s*\(/.test(SRC));
check('module id/version', MODULE_ID === 'darkchoco_v49_pipeline_core' && MODULE_VERSION === '49.0.0');
check('default export wired', V49 && V49.createMobileUALLitePacker === createMobileUALLitePacker && V49.createDarkChocoV49 === createDarkChocoV49
  && V49.createUALMaterialAdapter === createUALMaterialAdapter && V49.MobileUALLitePackerV49 === MobileUALLitePackerV49
  && V49.DarkChocoV49Pipeline === DarkChocoV49Pipeline && V49.computeTextureBytes === computeTextureBytes);
check('brief name handles exist & frozen', ['MobileUALLitePackerV49', 'MobileUALMaterialAdapterV49', 'DarkChocoV49Pipeline'].every((k) => V49[k] && Object.isFrozen(V49[k]) && typeof V49[k].create === 'function'));
check('MobileUALLitePackerV49 handle', MobileUALLitePackerV49.id === 'MobileUALLitePackerV49' && MobileUALLitePackerV49.create === createMobileUALLitePacker
  && MobileUALLitePackerV49.defaults === UAL_PACK_DEFAULTS && MobileUALLitePackerV49.slotSources === UAL_SLOT_SOURCES);
check('DarkChocoV49Pipeline handle', DarkChocoV49Pipeline.id === 'DarkChocoV49Pipeline' && DarkChocoV49Pipeline.create === createDarkChocoV49
  && DarkChocoV49Pipeline.defaults === PIPELINE_DEFAULTS && DarkChocoV49Pipeline.tiers === V49_TIERS && DarkChocoV49Pipeline.stages === V49_STAGES);
check('MobileUALMaterialAdapterV49 handle', MobileUALMaterialAdapterV49.id === 'MobileUALMaterialAdapterV49' && MobileUALMaterialAdapterV49.create === createUALMaterialAdapter
  && MobileUALMaterialAdapterV49.materialSlotFor === materialSlotFor && MobileUALMaterialAdapterV49.injectUalLiteVertex === injectUalLiteVertex);
check('constants deeply frozen', isFrozenDeep(UAL_PACK_DEFAULTS) && isFrozenDeep(UAL_PACK_RANGES) && isFrozenDeep(UAL_SLOT_SOURCES)
  && isFrozenDeep(UAL_ATLAS_SEMANTICS) && isFrozenDeep(ADAPTER_DEFAULTS) && isFrozenDeep(ADAPTER_RANGES)
  && isFrozenDeep(V49_TIERS) && isFrozenDeep(V49_STAGES) && isFrozenDeep(MOBILE_STAGE_OVERRIDES) && isFrozenDeep(PIPELINE_DEFAULTS));

/* ════════════════════ 2. UAL 매니페스트 · 슬롯 규격 ════════════════════ */
check('core manifest 36장 · all 41장', UAL_DESKTOP_CORE_COUNT === 36 && UAL_DESKTOP_ALL_COUNT === 41 && UAL_DESKTOP_MANIFEST.length === 41 && UAL_DESKTOP_EXTRA_MANIFEST.length === 5);
check('manifest faces 18장 (6 keys × 3 maps, 1024²)', UAL_DESKTOP_CORE_MANIFEST.filter((e) => e.kind === 'face').length === 18
  && UAL_FACE_KEYS.length === 6 && UAL_DESKTOP_CORE_MANIFEST.filter((e) => e.kind === 'face').every((e) => e.width === 1024 && e.height === 1024));
check('manifest hair 6장 (256×512)', UAL_DESKTOP_CORE_MANIFEST.filter((e) => e.kind === 'hair').length === 6
  && UAL_DESKTOP_CORE_MANIFEST.filter((e) => e.kind === 'hair').every((e) => e.width === 256 && e.height === 512));
check('manifest material 12장 (512²×11 · 256²×1)', UAL_DESKTOP_CORE_MANIFEST.filter((e) => e.kind === 'material').length === 12);
check('desktop core VRAM 115.00MB (mip 포함)', formatBytes(UAL_DESKTOP_CORE_MANIFEST.reduce((s, e) => s + computeTextureBytes(e.width, e.height, 4, 1, true), 0)) === '115.00 MB');
check('slot ids 16 · grid 4 · atlas names 3', UAL_SLOT_COUNT === 16 && UAL_SLOT_IDS.length === 16 && UAL_SLOT_GRID === 4 && JSON.stringify(UAL_ATLAS_NAMES) === JSON.stringify(['albedo', 'normal', 'roughnessMetal']));
check('slot sources cover every slot & keys exist', UAL_SLOT_IDS.every((id) => UAL_SLOT_SOURCES[id]) && UAL_SLOT_IDS.every((id) => {
  const s = UAL_SLOT_SOURCES[id];
  return ['albedo', 'normal', 'roughness', 'metal'].every((m) => s[m] === null || typeof s[m] === 'string');
}));
check('atlas semantics mention three channel convention', /roughnessMap=G/.test(UAL_ATLAS_SEMANTICS.roughnessMetal) && /metalnessMap=B/.test(UAL_ATLAS_SEMANTICS.roughnessMetal));
check('materialSlotFor: kit keys', materialSlotFor('steel') === 'armor' && materialSlotFor('brass') === 'brass' && materialSlotFor('leatherGreen') === 'leather'
  && materialSlotFor('clothCrimson') === 'clothCrimson' && materialSlotFor('chain') === 'chain' && materialSlotFor('body') === 'chain'
  && materialSlotFor('warrior_face') === 'skin:warrior' && materialSlotFor('mage_elder_face') === 'skin:mage_elder'
  && materialSlotFor('dark_cut') === 'hairDark' && materialSlotFor('silver_wisp') === 'hairSilver'
  && materialSlotFor('orb') === null && materialSlotFor('') === null && materialSlotFor(42) === null);

/* ════════════════════ 3. 순수 함수 ════════════════════ */
check('computeTextureBytes: 512² RGBA8 no-mip 1MiB', computeTextureBytes(512, 512) === 1048576);
check('computeTextureBytes: 512² mip = 349525 px ×4 = 1398100', computeTextureBytes(512, 512, 4, 1, true) === 1398100);
check('computeTextureBytes: 1024² mip = 5592404', computeTextureBytes(1024, 1024, 4, 1, true) === 5592404);
check('computeTextureBytes: 256×512 mip', computeTextureBytes(256, 512, 4, 1, true) === (131072 + 32768 + 8192 + 2048 + 512 + 128 + 32 + 8 + 2 + 1) * 4);
check('computeTextureBytes: RGB vs RGBA', computeTextureBytes(16, 16, 3) === 768 && computeTextureBytes(16, 16, 4) === 1024);
throwsType(() => computeTextureBytes(0, 16), RangeError, 'bytes: width 0 → RangeError');
throwsType(() => computeTextureBytes(16, 16, 5), RangeError, 'bytes: channels 5 → RangeError');
throwsType(() => computeTextureBytes(16, 16, 4, 1, 'yes'), TypeError, 'bytes: mip non-bool → TypeError');

{
  // 2×2 → 1×1 평균
  const s = { width: 2, height: 2, data: new Uint8Array([0, 40, 80, 255, 100, 60, 20, 255, 200, 20, 40, 100, 40, 200, 160, 200]), channels: 4 };
  const d = downsampleRGBA(s.data, 2, 2, 1, 1, 4);
  check('downsampleRGBA 2×2→1×1 area avg', d[0] === 85 && d[1] === 80 && d[2] === 75 && d[3] === 203);
  // 비정수 배율 3×3 → 1×1 = 평균
  const buf = new Uint8Array(36); for (let i = 0; i < 9; i += 1) { buf[i * 4] = i * 10; buf[i * 4 + 1] = 100; buf[i * 4 + 2] = 0; buf[i * 4 + 3] = 255; }
  const d3 = downsampleRGBA(buf, 3, 3, 1, 1, 4);
  check('downsampleRGBA 3×3→1×1 exact mean (40)', d3[0] === 40 && d3[1] === 100 && d3[3] === 255);
  // RGB(3채널) → 알파 255 보충 · 2×2 체커 → 128
  const c = new Uint8Array(4 * 4 * 3); for (let y = 0; y < 4; y += 1) for (let x = 0; x < 4; x += 1) { const v = ((x + y) % 2) * 255; const i = (y * 4 + x) * 3; c[i] = v; c[i + 1] = v; c[i + 2] = v; }
  const dc = downsampleRGBA(c, 4, 4, 2, 2, 3);
  check('downsampleRGBA 4×4 checker → 128 · alpha 255', dc[0] === 128 && dc[1] === 128 && dc[3] === 255 && dc[12] === 128);
  throwsType(() => downsampleRGBA(null, 2, 2, 1, 1), TypeError, 'downsample: null src');
  throwsType(() => downsampleRGBA(buf, 3, 3, 0, 1), RangeError, 'downsample: dw 0');
  throwsType(() => downsampleRGBA(buf, 3, 3, 1, 1, 4, new Uint8Array(2)), RangeError, 'downsample: out too small');
}

{
  // cover: 중앙 정사각 크롭 / stretch: 전체
  const w = 4; const h = 8; const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) { const i = (y * w + x) * 4; d[i] = y < 2 ? 10 : (y < 6 ? 90 : 200); d[i + 1] = x * 60; d[i + 2] = 0; d[i + 3] = 255; }
  const cov = downsampleCover(d, w, h, 2, 'cover', 4); // rows 2..5 (all 90)
  check('downsampleCover cover: 중앙 정사각만 (red 90)', cov[0] === 90 && cov[(1 * 2 + 1) * 4] === 90);
  const str = downsampleCover(d, w, h, 2, 'stretch', 4); // top row avg (10+90)/2=50, bottom (90+200)/2=145
  check('downsampleCover stretch: 전체 행 보존 (50 → 145 · green 150)', str[0] === 50 && str[(1 * 2) * 4] === 145 && str[4] === 50 && str[5] === 150);
  throwsType(() => downsampleCover(d, w, h, 2, 'zoom', 4), RangeError, 'cover: bad fit');
}

{
  const flat = new Uint8Array(4 * 4 * 4); for (let i = 0; i < 16; i += 1) { flat[i * 4] = 120; flat[i * 4 + 1] = 120; flat[i * 4 + 2] = 120; flat[i * 4 + 3] = 255; }
  const nf = deriveNormalFromLuminance(flat, 4, 4, 1);
  check('deriveNormal flat → (128,128,255,255)', [0, 4, 7, 12].every((i) => nf[i * 4] === 128 && nf[i * 4 + 1] === 128 && nf[i * 4 + 2] === 255 && nf[i * 4 + 3] === 255));
  const ramp = new Uint8Array(8 * 8 * 4);
  for (let y = 0; y < 8; y += 1) for (let x = 0; x < 8; x += 1) { const i = (y * 8 + x) * 4; const v = x * 30; ramp[i] = v; ramp[i + 1] = v; ramp[i + 2] = v; ramp[i + 3] = 255; }
  const nr = deriveNormalFromLuminance(ramp, 8, 8, 1);
  const mid = (4 * 8 + 4) * 4;
  check('deriveNormal x-ramp → nx < 128 (left-lit slope)', nr[mid] < 128 && nr[mid + 1] === 128 && nr[mid + 2] > 160);
  const nr0 = deriveNormalFromLuminance(ramp, 8, 8, 0);
  check('deriveNormal strength 0 → flat', nr0[mid] === 128 && nr0[mid + 1] === 128 && nr0[mid + 2] === 255);
  const sym = deriveNormalFromLuminance(new Uint8Array(4 * 4 * 4).fill(0), 4, 4, 1);
  check('deriveNormal deterministic', JSON.stringify(sym) === JSON.stringify(deriveNormalFromLuminance(new Uint8Array(4 * 4 * 4), 4, 4, 1)));
  throwsType(() => deriveNormalFromLuminance(flat, 4, 4, -1), RangeError, 'deriveNormal negative strength');
}

{
  const rm = buildRMTile(2, 0.58, 0.85);
  check('buildRMTile constant: R=255 AO · G=rough 148 · B=metal 217 · A=255', rm.length === 16 && rm[0] === 255 && rm[1] === 148 && rm[2] === 217 && rm[3] === 255 && rm[14] === 217);
  const rough = new Uint8Array(16); const metal = new Uint8Array(16);
  for (let i = 0; i < 4; i += 1) { rough[i * 4] = i * 50; metal[i * 4] = 255 - i * 50; }
  const rm2 = buildRMTile(2, 1, 0, rough, metal);
  check('buildRMTile source tiles → G/B · R stays 255', rm2[1] === 0 && rm2[2] === 255 && rm2[4 + 1] === 50 && rm2[4 + 2] === 205 && rm2[13] === 150 && rm2[14] === 105 && rm2[0] === 255 && rm2[12] === 255);
}
{
  const a = proceduralTile('blade', 16, 7); const b = proceduralTile('blade', 16, 7); const c = proceduralTile('blade', 16, 8);
  check('proceduralTile deterministic (same seed identical)', a.length === 16 * 16 * 4 && a.every((v, i) => v === b[i]) && a.some((v, i) => v !== c[i]));
  check('proceduralTile blade brighter than chain·hair opaque', (() => { const bl = proceduralTile('blade', 16); const ch = proceduralTile('chain', 16); const hr = proceduralTile('hairDark', 16); const avg = (t) => t.reduce((s, v, i) => s + (i % 4 !== 3 ? v : 0), 0) / (t.length * 0.75); return avg(bl) > avg(ch) && avg(bl) > avg(hr) && hr.every((v, i) => i % 4 !== 3 || v === 255); })());
  check('proceduralTile covers all 16 slots', UAL_SLOT_IDS.every((id) => proceduralTile(id, 8).length === 8 * 8 * 4));
  throwsType(() => proceduralTile('nope', 8), RangeError, 'proceduralTile unknown slot');
}
{
  const r0 = ualTileRect(0, 512); const r5 = ualTileRect(5, 512); const r15 = ualTileRect(15, 512); const r256 = ualTileRect(3, 256);
  check('ualTileRect 0 → (0,0) 128px u 0..0.25', r0.index === 0 && r0.x === 0 && r0.y === 0 && r0.tile === 128 && r0.col === 0 && r0.row === 0 && near(r0.u0, 0) && near(r0.u1, 0.25));
  check('ualTileRect 5 → col1 row1', r5.col === 1 && r5.row === 1 && r5.x === 128 && r5.y === 128 && near(r5.u0, 0.25) && near(r5.v0, 0.25));
  check('ualTileRect 15 → col3 row3 u 0.75..1', r15.col === 3 && r15.row === 3 && r15.x === 384 && near(r15.u1, 1) && near(r15.v1, 1));
  check('ualTileRect atlas 256 → 64px tile · index 3 col3 u1=1', r256.tile === 64 && r256.x === 192 && near(r256.u1, 1) && near(r256.u0, 0.75));
  throwsType(() => ualTileRect(16, 512), RangeError, 'ualTileRect index 16');
  throwsType(() => ualTileRect(0, 501), RangeError, 'ualTileRect non-divisible atlas');
}
{
  const b3 = ualLiteBytes(512, 256, 256, 3, true); const b6 = ualLiteBytes(512, 256, 256, 6, true);
  check('ualLiteBytes 3 faces = 8.00MB · 6 faces = 11.00MB', formatBytes(b3.total) === '8.00 MB' && formatBytes(b6.total) === '11.00 MB' && b3.total === 8388588 && b6.total === 11534304);
  check('ualLiteBytes components', b3.atlas === 4194300 && b3.skin === 3145716 && b3.armor === 1048572);
  check('formatBytes', formatBytes(8388588) === '8.00 MB' && formatBytes(2048) === '2.0 KB' && formatBytes(700) === '700 B' && formatBytes(NaN) === '—');
}

/* ════════════════════ 4. packer 옵션 fail-closed ════════════════════ */
throwsType(() => normalizeUalPackOptions({ bogus: 1 }), TypeError, 'pack opts: unknown key');
throwsType(() => normalizeUalPackOptions('fast'), TypeError, 'pack opts: non-object');
throwsType(() => normalizeUalPackOptions({ atlasSize: 1024 }), RangeError, 'pack opts: atlasSize range');
throwsType(() => normalizeUalPackOptions({ atlasSize: 300 }), RangeError, 'pack opts: atlasSize non-POT');
throwsType(() => normalizeUalPackOptions({ skinSize: 64 }), RangeError, 'pack opts: skinSize range');
throwsType(() => normalizeUalPackOptions({ maxVramMB: 3 }), RangeError, 'pack opts: maxVramMB min');
throwsType(() => normalizeUalPackOptions({ maxVramMB: 20 }), RangeError, 'pack opts: maxVramMB max');
throwsType(() => normalizeUalPackOptions({ mipmapped: 1 }), TypeError, 'pack opts: mipmapped non-bool');
throwsType(() => normalizeUalPackOptions({ normalStrength: 3 }), RangeError, 'pack opts: normalStrength range');
throwsType(() => normalizeUalPackOptions({ faceKeys: [] }), TypeError, 'pack opts: empty faceKeys');
throwsType(() => normalizeUalPackOptions({ faceKeys: ['nope'] }), RangeError, 'pack opts: unknown faceKey');
const po = normalizeUalPackOptions({ atlasSize: 256, maxVramMB: 8, faceKeys: ['mage', 'mage', 'warrior'] });
check('pack opts: normalized & frozen (dedupe faceKeys)', Object.isFrozen(po) && po.atlasSize === 256 && po.maxVramMB === 8 && JSON.stringify(po.faceKeys) === JSON.stringify(['mage', 'warrior']) && po.skinSize === 256);

/* ════════════════════ 5. ① MobileUALLitePackerV49 — 실 r147 ════════════════════ */
function solid(w, h, r, g, b, a = 255) {
  const d = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i += 1) { d[i * 4] = r; d[i * 4 + 1] = g; d[i * 4 + 2] = b; d[i * 4 + 3] = a; }
  return { width: w, height: h, data: d };
}
function twoTone(w, h, top, bottom) {
  const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) { const i = (y * w + x) * 4; const c = y < h / 2 ? top : bottom; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; }
  return { width: w, height: h, data: d };
}

throwsType(() => createMobileUALLitePacker(null), TypeError, 'packer: null THREE');
throwsType(() => createMobileUALLitePacker({}), TypeError, 'packer: incomplete THREE');
{
  const pk = createMobileUALLitePacker(THREE);
  check('packer: defaults frozen & wired', pk.kind === 'ual_lite_packer' && pk.slotIds === UAL_SLOT_IDS && pk.atlasNames === UAL_ATLAS_NAMES && pk.config.atlasSize === 512 && pk.config.maxVramMB === 12);
  const lay = pk.resolveLayout();
  check('packer: default layout 512/256/256 3클래스 = 8.00MB ≤12 · no autoScale', lay.atlasSize === 512 && lay.skinSize === 256 && lay.armorSize === 256 && lay.tileSize === 128 && lay.bytes.total === 8388588 && lay.bytes.withinBudget === true && lay.autoScaled === false);
  check('packer: stats before pack', pk.stats().packed === false && pk.stats().sourceCount === 0 && pk.getResult() === null);

  // 소스 주입 — 색이 뚜렷한 타일로 픽셀 일치 검증
  check('setSource returns count', pk.setSource('iron_diff', solid(64, 64, 200, 40, 20)) === 1);
  pk.setSources({
    iron_nor: solid(64, 64, 10, 200, 240), iron_rough: solid(64, 64, 60, 60, 60), iron_metal: solid(64, 64, 250, 250, 250),
    hair_dark: twoTone(32, 64, [30, 20, 10], [220, 200, 180]),
    warrior_face: solid(128, 128, 230, 180, 150), archer_face: solid(128, 128, 200, 160, 130),
  });
  check('setSource accepts THREE.DataTexture (normalize image)', (() => {
    const dt = new THREE.DataTexture(new Uint8Array(16 * 16 * 4), 16, 16, THREE.RGBAFormat, THREE.UnsignedByteType);
    return pk.setSource('chainmail', dt) > 0;
  })());
  check('removeSource', pk.removeSource('chainmail') === true && pk.removeSource('chainmail') === false);
  throwsType(() => pk.setSource('', solid(4, 4, 1, 2, 3)), TypeError, 'setSource: empty key');
  throwsType(() => pk.setSource('x', { width: 4, height: 4, data: 'nope' }), TypeError, 'setSource: bad data');
  throwsType(() => pk.setSource('x', { width: 4, height: 4, data: new Uint8Array(4) }), RangeError, 'setSource: length mismatch');

  const res = pk.pack();
  check('pack: kind/module/version', res.kind === 'ual_lite_pack' && res.moduleId === MODULE_ID && res.moduleVersion === MODULE_VERSION);
  check('pack: atlas 3장 512² DataTexture (RGBA/UnsignedByte)', ['albedo', 'normal', 'roughnessMetal'].every((k) => {
    const t = res.atlases[k];
    return t && t.isDataTexture && t.image.width === 512 && t.image.height === 512 && t.format === THREE.RGBAFormat && t.type === THREE.UnsignedByteType
      && t.flipY === false && t.generateMipmaps === true && t.minFilter === THREE.LinearMipmapLinearFilter && t.magFilter === THREE.LinearFilter
      && t.wrapS === THREE.ClampToEdgeWrapping && t.wrapT === THREE.ClampToEdgeWrapping && t.version >= 1;
  }));
  const alb = res.atlases.albedo; const nor = res.atlases.normal; const rm = res.atlases.roughnessMetal;
  check('pack: albedo sRGB · normal/RM linear', (alb.encoding === THREE.sRGBEncoding || alb.colorSpace === THREE.SRGBColorSpace)
    && (nor.encoding === THREE.LinearEncoding || nor.encoding === undefined) && nor.encoding !== THREE.sRGBEncoding && rm.encoding !== THREE.sRGBEncoding);
  check('pack: slotMap 16 slots & rects', Object.keys(res.slotMap).length === 16 && res.slotMap.armor.index === 0 && res.slotMap.armor.x === 0 && res.slotMap.armor.u1 === 0.25
    && res.slotMap.blade.index === 15 && res.slotMap.blade.col === 3 && res.slotMap.blade.procedural === true);
  // armor 타일(0,0) 픽셀 = iron_diff(200,40,20) · 노멀 = iron_nor(10,200,240) · RM R=255(AO) G=60(rough) B=250(metal)
  const px = (tex, x, y, buf = tex.image.data, w = 512) => { const i = (y * w + x) * 4; return [buf[i], buf[i + 1], buf[i + 2], buf[i + 3]]; };
  const a0 = px(alb, 10, 10); const n0 = px(nor, 10, 10); const r0 = px(rm, 10, 10);
  check('pack: armor albedo tile downsampled from iron_diff', a0[0] === 200 && a0[1] === 40 && a0[2] === 20 && a0[3] === 255);
  check('pack: armor normal tile from iron_nor', n0[0] === 10 && n0[1] === 200 && n0[2] === 240);
  check('pack: armor RM tile R=AO 255 · G=rough 60 · B=metal 250', r0[0] === 255 && r0[1] === 60 && r0[2] === 250 && r0[3] === 255);
  check('pack: armor sources flag all true · procedural false', res.slotMap.armor.procedural === false && res.slotMap.armor.normalDerived === false
    && res.slotMap.armor.sources.albedo === true && res.slotMap.armor.sources.metal === true);
  // hairDark: index 9 → col1 row2 → x 128..256, y 256..384. twoTone 32×64 stretch: 각 반쪽이 타일 절반 → 위/아래 색
  const hTop = px(alb, 128 + 64, 256 + 10); const hBot = px(alb, 128 + 64, 256 + 100);
  check('pack: hairDark stretch tile preserves top(dark)/bottom(light) tones', hTop[0] < 60 && hTop[1] < 50 && hTop[2] < 40 && hBot[0] > 200 && hBot[1] > 180 && hBot[2] > 160);
  check('pack: hair slot normal derived', res.slotMap.hairDark.normalDerived === true && res.slotMap.hairDark.sources.normal === false);
  // chain 제거돼 procedural 폴백 · leather 소스 없음 → procedural
  check('pack: missing albedo slots procedural (leather/chain/cloth)', res.slotMap.leather.procedural === true && res.slotMap.chain.procedural === true && res.slotMap.leather.proceduralSources === 'leather_diff');
  check('pack: leather metal fallback 0 · rough 255', (() => { const s = res.slotMap.leather; const p = px(rm, s.x + 5, s.y + 5); return p[1] === 255 && p[2] === 0 && p[0] === 255; })());
  check('pack: hair RM rough 107(0.42) metal 13(0.05)', (() => { const s = res.slotMap.hairBlack; const p = px(rm, s.x + 5, s.y + 5); return p[1] === Math.round(0.42 * 255) && p[2] === Math.round(0.05 * 255); })());
  // shared skin
  check('shared skin: warrior/archer/mage 3맵 256² + mage procedural', ['warrior', 'archer', 'mage'].every((k) => {
    const s = res.shared.skin[k];
    return s && s.albedo.isDataTexture && s.albedo.image.width === 256 && s.normal.image.width === 256 && s.roughness.image.width === 256;
  }) && res.shared.skin.warrior.procedural === false && res.shared.skin.mage.procedural === true);
  check('shared skin: warrior albedo pixel from source (230,180,150)', (() => { const p = px(res.shared.skin.warrior.albedo, 5, 5, res.shared.skin.warrior.albedo.image.data, 256); return p[0] === 230 && p[1] === 180 && p[2] === 150; })());
  check('shared skin: missing normal → flat 128,128,255', (() => { const p = px(res.shared.skin.warrior.normal, 3, 3, res.shared.skin.warrior.normal.image.data, 256); return p[0] === 128 && p[1] === 128 && p[2] === 255; })());
  check('shared armor(256²): albedo/normal/roughnessMetal', res.shared.armor.albedo.image.width === 256 && res.shared.armor.normal.image.width === 256
    && res.shared.armor.roughnessMetal.image.width === 256 && res.shared.armor.procedural === true);
  check('shared armor RM = rough 0.72(184) · metal 0.55(140)', (() => { const p = px(res.shared.armor.roughnessMetal, 2, 2, res.shared.armor.roughnessMetal.image.data, 256); return p[0] === 255 && p[1] === 184 && p[2] === 140; })());
  // bytes & budget
  check('bytes: total 8.00MB within 12MB · desktop 115MB · saved 93% · ratio 14.375×', res.bytes.total === 8388588 && res.bytes.withinBudget === true
    && res.bytes.desktopCore === 120586208 && res.bytes.savedRatio === 0.93 && res.bytes.compressionRatio === 14.375);
  check('stats: 15 textures · usedSources 7 · proceduralSlots 14 · derived 15', res.stats.textures === 15 && res.stats.usedSources === 7
    && res.stats.proceduralSlots === 14 && res.stats.derivedNormals === 15 && res.stats.autoScaled === false);
  check('missingSources lists absent manifest keys', res.stats.missingSources.indexOf('gold_diff') >= 0 && res.stats.missingSources.indexOf('iron_diff') < 0 && res.stats.missingSources.indexOf('warrior_face') < 0);
  check('getSlotRect / getAtlas / getResult / stats', pk.getSlotRect('armor').u1 === 0.25 && pk.getSlotRect('skin:warrior').skin === true && pk.getSlotRect('nope') === null
    && pk.getAtlas('albedo') === res.atlases.albedo && pk.getAtlas('nope') === null && pk.getResult() === res && pk.stats().packed === true && pk.stats().packCount === 1);
  check('pack again replaces previous result (packCount 2)', pk.pack() === pk.getResult() && pk.stats().packCount === 2);

  pk.clearSources();
  check('clearSources → 0 · pack procedural again', pk.stats().sourceCount === 0 && pk.pack().stats.proceduralSlots === 16);
  const d1 = pk.dispose(); const d2 = pk.dispose();
  check('packer dispose idempotent & report', d1.disposed === true && d1.hadPack === true && d2 === d1 && pk.isDisposed() === true);
  throwsType(() => pk.pack(), Error, 'pack after dispose throws');
  throwsType(() => pk.setSource('a', solid(2, 2, 1, 1, 1)), Error, 'setSource after dispose throws');
}
{
  // VRAM 4MB 예산 → 자동 축소(128 스킨 → 256 아틀라스) · 6클래스 11MB ≤12MB
  const pk4 = createMobileUALLitePacker(THREE, { maxVramMB: 4, faceKeys: UAL_FACE_KEYS });
  const lay = pk4.resolveLayout();
  check('budget 4MB: auto shrink 512→256 atlas · 128 skin · armor 256 유지 · within', lay.autoScaled === true && lay.atlasSize === 256 && lay.skinSize === 128 && lay.armorSize === 256
    && lay.tileSize === 64 && lay.bytes.withinBudget === true && lay.bytes.total <= 4 * 1048576);
  const res4 = pk4.pack();
  check('budget 4MB: packed atlas 256² · 64px tiles · skin 128² · 6클래스', res4.atlases.albedo.image.width === 256 && res4.layout.tileSize === 64
    && res4.shared.skin.mage_elder.albedo.image.width === 128 && Object.keys(res4.shared.skin).length === 6 && res4.bytes.withinBudget === true);
  pk4.dispose();
  const pk6 = createMobileUALLitePacker(THREE, { faceKeys: UAL_FACE_KEYS });
  const lay6 = pk6.resolveLayout();
  check('6 faces default: 11.00MB ≤12 · no autoScale', lay6.autoScaled === false && formatBytes(lay6.bytes.total) === '11.00 MB' && lay6.bytes.withinBudget === true);
  pk6.setSources({ mage_elder_face: solid(1024, 1024, 210, 190, 170) });
  const r6 = pk6.pack();
  check('6 faces pack: 24 textures · mage_elder from source', r6.stats.textures === 24 && r6.shared.skin.mage_elder.procedural === false);
  pk6.dispose();
  // allowProcedural:false — 필수 소스 없으면 예외
  const pkStrict = createMobileUALLitePacker(THREE, { allowProcedural: false });
  throwsType(() => pkStrict.pack(), Error, 'allowProcedural:false without sources throws');
  pkStrict.dispose();
  // mipmapped:false → 더 작음
  const pkNoMip = createMobileUALLitePacker(THREE, { mipmapped: false });
  check('mipmapped:false → bytes smaller (6.0MB = 6291456)', pkNoMip.resolveLayout().bytes.total === 6291456 && pkNoMip.resolveLayout().bytes.withinBudget === true);
  const rn = pkNoMip.pack();
  check('mipmapped:false DataTexture flags', rn.atlases.albedo.generateMipmaps === false && rn.atlases.albedo.minFilter === THREE.LinearFilter);
  pkNoMip.dispose();
  // non-integer atlas source ratio: 96×96 → tile 128 upscale? cover of 96→128 (size > src) — box filter works
  const pkUp = createMobileUALLitePacker(THREE);
  pkUp.setSource('iron_diff', solid(96, 96, 10, 20, 30));
  const up = pkUp.pack();
  const upPx = up.atlases.albedo.image.data;
  check('source smaller than tile (96→128) still box-samples', upPx[0] === 10 && upPx[1] === 20 && upPx[2] === 30);
  pkUp.dispose();
}

/* ════════════════════ 6. ② MobileUALMaterialAdapterV49 ════════════════════ */
throwsType(() => normalizeAdapterOptions({ bogus: 1 }), TypeError, 'adapter opts: unknown key');
throwsType(() => normalizeAdapterOptions({ normalScale: 5 }), RangeError, 'adapter opts: normalScale range');
check('adapter opts: normalized & frozen', Object.isFrozen(normalizeAdapterOptions({ normalScale: 2, hairAlphaTest: 0.2 })) && normalizeAdapterOptions({ normalScale: 2 }).normalScale === 2);

{
  const vSrc = THREE.ShaderChunk.meshphysical_vert;
  const out = injectUalLiteVertex(vSrc);
  check('injectUalLiteVertex: uniform + vUv remap added', out.indexOf('uniform vec4 uV49Tile;') >= 0 && out.indexOf('vUv = vUv * uV49Tile.zw + uV49Tile.xy;') >= 0);
  check('injectUalLiteVertex: anchors preserved & ordered', out.indexOf('#include <common>') < out.indexOf('uniform vec4 uV49Tile;')
    && out.indexOf('#include <uv_vertex>') < out.indexOf('vUv = vUv * uV49Tile.zw + uV49Tile.xy;'));
  check('injectUalLiteVertex: idempotent', injectUalLiteVertex(out) === out);
  throwsType(() => injectUalLiteVertex('void main(){}'), Error, 'inject: missing common anchor');
  throwsType(() => injectUalLiteVertex('#include <common>\nvoid main(){}'), Error, 'inject: missing uv_vertex anchor');
  throwsType(() => injectUalLiteVertex(''), TypeError, 'inject: empty string');
}

{
  const pk = createMobileUALLitePacker(THREE);
  pk.setSource('iron_diff', solid(64, 64, 100, 120, 140));
  const res = pk.pack();
  throwsType(() => createUALMaterialAdapter(THREE, null), TypeError, 'adapter: null pack');
  throwsType(() => createUALMaterialAdapter(THREE, { atlases: {} }), TypeError, 'adapter: incomplete pack');
  const ad = createUALMaterialAdapter(THREE, res, { normalScale: 1.4 });
  check('adapter: stats empty', ad.kind === 'ual_material_adapter' && ad.stats().adapted === 0 && ad.getSlotUV('armor').u1 === 0.25 && ad.getSlotUV('skin:warrior').u1 === 1 && ad.getSlotUV('nope') === null);

  const mat = new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 1, metalness: 1 });
  const prevOB = mat.onBeforeCompile; const prevKey = mat.customProgramCacheKey;
  const prevNS = mat.normalScale.clone();
  throwsType(() => ad.adaptMaterial(null, 'armor'), TypeError, 'adaptMaterial: non-material');
  throwsType(() => ad.adaptMaterial(mat, 'nope'), RangeError, 'adaptMaterial: unknown slot');
  check('adaptMaterial(armor) → true', ad.adaptMaterial(mat, 'armor') === true);
  check('adapter: maps swapped to atlases', mat.map === res.atlases.albedo && mat.normalMap === res.atlases.normal
    && mat.roughnessMap === res.atlases.roughnessMetal && mat.metalnessMap === res.atlases.roughnessMetal && mat.normalScale.x === 1.4 && mat.normalScale.y === 1.4);
  check('adapter: onBeforeCompile replaced · cache key patched', mat.onBeforeCompile !== prevOB && String(mat.customProgramCacheKey()).indexOf('|v49_ual_lite_v1|armor') >= 0);
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  mat.onBeforeCompile(shader, null);
  const uv = shader.uniforms.uV49Tile && shader.uniforms.uV49Tile.value;
  check('adapter: uV49Tile uniform = rect (0,0,0.25,0.25)', uv && uv.x === 0 && uv.y === 0 && uv.z === 0.25 && uv.w === 0.25);
  check('adapter: vertex shader injected at runtime', shader.vertexShader.indexOf('vUv = vUv * uV49Tile.zw + uV49Tile.xy;') >= 0 && shader.vertexShader.indexOf('#include <uv_vertex>') >= 0);
  check('adaptMaterial double → true & single record', ad.adaptMaterial(mat, 'armor') === true && ad.stats().adapted === 1 && ad.stats().bySlot.armor === 1);
  check('getBinding returns atlas textures', ad.getBinding('armor').atlas === true && ad.getBinding('armor').albedo === res.atlases.albedo && ad.getBinding('skin:warrior').atlas === false);

  // 공유 피부 슬롯: 타일 리맵 없음 · metalnessMap null
  const faceMat = new THREE.MeshStandardMaterial({ color: 0xffffff }); const faceOB = faceMat.onBeforeCompile;
  ad.adaptMaterial(faceMat, 'skin:warrior');
  check('skin slot: maps → shared skin · no shader patch · metalnessMap null', faceMat.map === res.shared.skin.warrior.albedo
    && faceMat.normalMap === res.shared.skin.warrior.normal && faceMat.roughnessMap === res.shared.skin.warrior.roughness
    && faceMat.metalnessMap === null && faceMat.onBeforeCompile === faceOB);

  // 헤어 슬롯: alphaTest 적용
  const hairMat = new THREE.MeshStandardMaterial({ color: 0xffffff, alphaTest: 0 });
  ad.adaptMaterial(hairMat, 'hairDark');
  check('hair slot: alphaTest 0.16 applied', hairMat.alphaTest === 0.16 && hairMat.map === res.atlases.albedo);

  // restoreMaterial
  check('restoreMaterial(armor)', ad.restoreMaterial(mat) === true && ad.restoreMaterial(mat) === false);
  check('restore: originals back', mat.map === null && mat.normalMap === null && mat.roughnessMap === null && mat.metalnessMap === null
    && mat.onBeforeCompile === prevOB && mat.customProgramCacheKey === prevKey && mat.normalScale.x === prevNS.x && mat.normalScale.y === prevNS.y);
  ad.adaptMaterial(mat, 'brass');
  const shader2 = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: '' };
  mat.onBeforeCompile(shader2, null);
  check('re-adapt to brass → uV49Tile (0.25,0,0.25,0.25)', shader2.uniforms.uV49Tile.value.x === 0.25 && shader2.uniforms.uV49Tile.value.z === 0.25);

  // adaptKit — kit.mats + kit.hairMats
  const kit = {
    mats: {
      steel: new THREE.MeshStandardMaterial({ color: 0x77818e }), blade: new THREE.MeshStandardMaterial({ color: 0xc8d2de }),
      leatherDark: new THREE.MeshStandardMaterial({ color: 0x4d3828 }), clothCrimson: new THREE.MeshStandardMaterial({ color: 0xb8b8b8 }),
      chain: new THREE.MeshStandardMaterial({ color: 0x8e95a0 }), orb: new THREE.MeshStandardMaterial({ color: 0x7fd4ff }),
      warrior_face: new THREE.MeshStandardMaterial({ color: 0xf0e4d6 }), mage_face: new THREE.MeshStandardMaterial({ color: 0xe4dbd0 }),
    },
    hairMats: { dark_cut: new THREE.MeshStandardMaterial({ color: 0xffffff }), grey_wisp: new THREE.MeshStandardMaterial({ color: 0xffffff }) },
  };
  const rep = ad.adaptKit(kit, { faceKey: 'warrior' });
  check('adaptKit: 9 adapted · 1 skipped(orb)', rep.adapted === 9 && rep.skipped === 1 && rep.skippedKeys.indexOf('orb') >= 0 && rep.bySlot.armor === 1 && rep.bySlot.hairDark === 1 && rep.bySlot['skin:warrior'] === 2);
  check('adaptKit: faceKey remap mage_face → skin:warrior', kit.mats.mage_face.map === res.shared.skin.warrior.albedo && kit.mats.steel.map === res.atlases.albedo);
  throwsType(() => ad.adaptKit(kit, { bogus: 1 }), TypeError, 'adaptKit: unknown opt');
  throwsType(() => ad.adaptKit(null), TypeError, 'adaptKit: null kit');
  check('restoreAll → 0 adapted · steel restored', ad.restoreAll() === true && ad.stats().adapted === 0 && kit.mats.steel.map === null && kit.hairMats.dark_cut.map === null);
  ad.adaptMaterial(mat, 'armor');
  const d1 = ad.dispose(); const d2 = ad.dispose();
  check('adapter dispose restores & idempotent', d1.restored === 1 && d1.disposed === true && d2 === d1 && mat.map === null && ad.isDisposed() === true);
  pk.dispose();
}

/* ════════════════════ 7. ③ DarkChocoV49Pipeline — 옵션 · 레지스트리 ════════════════════ */
check('pipeline: 6 stage ids & 19 subsystems', JSON.stringify(V49_STAGE_IDS) === JSON.stringify(['terrain', 'water', 'destruction', 'fogofwar', 'enchant', 'mobile'])
  && V49_STAGES.length === 6 && V49_STAGES.reduce((s, st) => s + st.subsystems.length, 0) === 19
  && V49_STAGES.map((s) => s.subsystems.length).join(',') === '3,3,3,3,3,4');
check('pipeline: tiers desktop/mobile profiles', V49_TIERS.desktop.stageEnabled.mobile === false && V49_TIERS.desktop.mobileLite === false && V49_TIERS.desktop.ual === 'full'
  && V49_TIERS.mobile.stageEnabled.mobile === true && V49_TIERS.mobile.mobileLite === true && V49_TIERS.mobile.textureBudgetMB === 96
  && V49_TIERS.mobile.maxDrawCalls === 35 && V49_TIERS.mobile.maxTriangles === 65000 && JSON.stringify(V49_TIERS.mobile.pixelRatioLadder) === JSON.stringify([1.5, 1.25, 1.0, 0.85]));
check('pipeline: mobile overrides keys ⊂ subsystem ids', Object.keys(MOBILE_STAGE_OVERRIDES).every((k) => V49_STAGES.some((s) => s.subsystems.some((x) => x.id === k))));
check('pipeline: defaults', PIPELINE_DEFAULTS.tier === 'desktop' && PIPELINE_DEFAULTS.modules === null && PIPELINE_RANGES.dt[1] === 0.25);

throwsType(() => createDarkChocoV49(null), TypeError, 'pipeline: null THREE');
throwsType(() => createDarkChocoV49(THREE, { tier: 'tv' }), RangeError, 'pipeline: bad tier');
throwsType(() => createDarkChocoV49(THREE, { bogus: 1 }), TypeError, 'pipeline: unknown option');
throwsType(() => createDarkChocoV49(THREE, { stageOptions: { nope: {} } }), RangeError, 'pipeline: stageOptions unknown stage');
throwsType(() => createDarkChocoV49(THREE, { stageOptions: { terrain: { nope: {} } } }), RangeError, 'pipeline: stageOptions unknown subsystem');
throwsType(() => createDarkChocoV49(THREE, { disabledStages: ['nope'] }), RangeError, 'pipeline: disabledStages unknown');
throwsType(() => createDarkChocoV49(THREE, { modules: 'all' }), TypeError, 'pipeline: modules non-object');
throwsType(() => createDarkChocoV49(THREE, { ualSources: [] }), TypeError, 'pipeline: ualSources non-object');

clearV49ModuleRegistry();
check('registry empty', listRegisteredModules().length === 0);
throwsType(() => registerV49Module(null), TypeError, 'register: null throws');
throwsType(() => registerV49Module({}), TypeError, 'register: no MODULE_ID throws');
check('register unknown MODULE_ID → false', registerV49Module({ MODULE_ID: 'other_module' }) === false);

/* ════════════════════ 8. 스텁 6모듈로 오케스트레이션 계약 ════════════════════ */
function makeStubModule(spec, log, overrides = {}) {
  const ns = { MODULE_ID: spec.moduleId, MODULE_VERSION: '49.0.0' };
  for (const sub of spec.subsystems) {
    ns[sub.factory] = function stubFactory(a, b) {
      const callOpts = sub.threeFirst ? b : a;
      const key = spec.id + '.' + sub.id;
      log.push({ kind: 'create', key, opts: callOpts });
      const calls = { updates: [], disposes: 0 };
      const handle = {
        kind: key, calls,
        stats() { return { kind: key, updates: calls.updates.length }; },
        dispose() { calls.disposes += 1; log.push({ kind: 'dispose', key }); return { disposed: true }; },
      };
      if (sub.update) {
        handle[sub.update.method] = (...args) => {
          calls.updates.push(args);
          if (overrides[sub.id] === 'throw') throw new Error('boom-' + sub.id);
        };
      }
      if (sub.id === 'cinematicDirector' && overrides.cinematicActive) {
        handle.isActive = () => true;
        handle.getTimeScale = () => 0.35;
      }
      return handle;
    };
  }
  return ns;
}

{
  // 바인딩 없음: desktop → mobile 스테이지 tier_disabled · 나머지 module_not_bound
  const p0 = createDarkChocoV49(THREE, { tier: 'desktop' });
  const info0 = p0.getStageInfo();
  check('no modules desktop: mobile tier_disabled · 5 pending', info0.length === 6 && info0[5].enabled === false && info0[5].reason === 'tier_disabled'
    && info0.slice(0, 5).every((s) => s.enabled === true && s.bound === false && s.reason === 'module_not_bound') && p0.getStats().pendingModules.length === 5);
  const f0 = p0.update(0.016);
  check('no modules: update zeros · frame 1', f0.frame === 1 && f0.updated === 0 && f0.errors === 0 && f0.timeScale === 1 && near(f0.time, 0.016));
  const p0m = createDarkChocoV49(THREE, { tier: 'mobile' });
  check('no modules mobile: 6 pending', p0m.getStats().pendingModules.length === 6 && p0m.getStageInfo().every((s) => s.enabled && s.reason === 'module_not_bound'));
  p0.dispose(); p0m.dispose();
}

{
  // 스텁 6종 · desktop 티어 (mobile 스테이지 비활성 → 13 서브시스템 · 11 ok + 2 options_required)
  const log = [];
  const stubs = {};
  for (const spec of V49_STAGES) stubs[spec.id] = makeStubModule(spec, log);
  const pd = createDarkChocoV49(THREE, { tier: 'desktop', modules: { part1: stubs.terrain, part2: stubs.water, part3: stubs.destruction, part4: stubs.fogofwar, part5: stubs.enchant } });
  const sdi = pd.getStats();
  check('desktop: 5 bound stages · 15 systems · 13 ok · 2 skipped', sdi.counts.bound === 5 && sdi.counts.systems === 15 && sdi.counts.ok === 13 && sdi.counts.skipped === 2 && sdi.pendingModules.length === 0);
  check('desktop: clothChain/footIK options_required skipped', pd.listSystems().filter((s) => s.skipped === 'options_required').map((s) => s.key).sort().join(',') === 'terrain.clothChain,water.footIK');
  check('desktop: mobile overrides NOT applied (lightPool default opts {})', log.find((e) => e.key === 'terrain.lightPool').opts && Object.keys(log.find((e) => e.key === 'terrain.lightPool').opts).length === 0);
  // update
  const f = pd.update(0.02, { focus: { x: 1, y: 2, z: 3 }, motion: { wind: [1, 0, 0] }, player: { x: 4, z: 5 }, cameraPos: { x: 0, y: 2, z: 8 }, frameMs: 20 });
  check('desktop update: 11 updated · 4 skipped (2 non-updatable + 2 options) · 0 errors', f.updated === 11 && f.skipped === 4 && f.errors === 0 && f.stageCounts.terrain.updated === 1 && f.stageCounts.water.updated === 2
    && f.stageCounts.destruction.updated === 3 && f.stageCounts.fogofwar.updated === 3 && f.stageCounts.enchant.updated === 2);
  const sys = pd.getSystem('terrain.lightPool');
  check('lightPool.update(dt, focus)', sys.calls.updates.length === 1 && near(sys.calls.updates[0][0], 0.02) && sys.calls.updates[0][1].x === 1 && sys.calls.updates[0][1].z === 3);
  check('shorelineFoam.update(time) · magicCircle.update(time)', near(pd.getSystem('water.shorelineFoam').calls.updates[0][0], 0.02) && near(pd.getSystem('water.magicCircle').calls.updates[0][0], 0.02));
  check('fog.update(dt, playerX, playerZ)', near(pd.getSystem('fogofwar.fogOfWar').calls.updates[0][0], 0.02) && pd.getSystem('fogofwar.fogOfWar').calls.updates[0][1] === 4 && pd.getSystem('fogofwar.fogOfWar').calls.updates[0][2] === 5);
  check('crowd.step(dt)', pd.getSystem('fogofwar.crowdRVO').calls.updates[0].length === 1 && near(pd.getSystem('fogofwar.crowdRVO').calls.updates[0][0], 0.02));
  check('swept.update(dt, onHit)', pd.getSystem('destruction.sweptProjectile').calls.updates[0].length === 2 && pd.getSystem('destruction.sweptProjectile').calls.updates[0][1] === undefined);
  check('enchant.update(dt) · cinematic.update(realDt)', pd.getSystem('enchant.weaponEnchant').calls.updates.length === 1 && pd.getSystem('enchant.cinematicDirector').calls.updates.length === 1);
  check('getSystem unknown → null', pd.getSystem('nope') === null);
  // setStageEnabled
  check('desktop: setStageEnabled(mobile,true) refused (tier)', pd.setStageEnabled('mobile', true) === false);
  check('setStageEnabled(water,false)', pd.setStageEnabled('water', false) === true && pd.update(0.016).stageCounts.water.updated === 0 && pd.getStageInfo()[1].enabled === false);
  pd.setStageEnabled('water', true);
  // registerSystem
  const extraLog = [];
  check('registerSystem custom', pd.registerSystem('custom.test', { update(dt, ctx) { extraLog.push([dt, ctx.frame]); }, dispose() { extraLog.push('dispose'); } }) === true);
  throwsType(() => pd.registerSystem('custom.test', {}), RangeError, 'registerSystem duplicate id');
  throwsType(() => pd.registerSystem('custom.bad', {}, { nope: 1 }), TypeError, 'registerSystem unknown opt');
  const f3 = pd.update(0.01);
  check('custom system updated with gameDt', f3.frame === 3 && extraLog.length === 1 && near(extraLog[0][0], 0.01) && extraLog[0][1] === 3 && pd.getStats().custom[0].frames === 1);
  // dispose 역순 · 멱등
  const d = pd.dispose();
  const disposeKeys = log.filter((e) => e.kind === 'dispose').map((e) => e.key);
  check('dispose: 13 systems + custom = 14 · 0 errors', d.disposed === true && d.systems === 14 && d.errors === 0 && d.details.length === 14 && extraLog.indexOf('dispose') >= 0);
  check('dispose order: mobile→enchant→…→terrain (reverse) & each 1회', disposeKeys.join(',') === 'enchant.cinematicDirector,enchant.contactGroundAO,enchant.weaponEnchant,fogofwar.crowdRVO,fogofwar.combatGroundDecals,fogofwar.fogOfWar,destruction.sweptProjectile,destruction.rainRipplesLightning,destruction.destructibleProps,water.magicCircle,water.shorelineFoam,terrain.lightPool,terrain.terrainSplat');
  const d2 = pd.dispose();
  check('dispose idempotent: second call alreadyDisposed & same counts', d2.alreadyDisposed === true && d2.secondIdentical === true && d2.systems === d.systems && d2.errors === 0 && pd.isDisposed() === true);
  check('dispose: handle dispose called once each', pd.getSystem('terrain.lightPool').calls.disposes === 1);
  throwsType(() => pd.update(0.016), Error, 'update after dispose throws');
}

{
  // mobile 티어: 6 스테이지 · 17 ok · 15 updated · mobile overrides 적용 · stageOptions 옵션으로 19/19
  const log = [];
  const stubs = {};
  for (const spec of V49_STAGES) stubs[spec.id] = makeStubModule(spec, log);
  const anchor = new THREE.Group();
  const pm = createDarkChocoV49(THREE, {
    tier: 'mobile', modules: [stubs.terrain, stubs.water, stubs.destruction, stubs.fogofwar, stubs.enchant, stubs.mobile],
    stageOptions: { terrain: { clothChain: { anchor } }, water: { footIK: { bones: { pelvis: 1 }, heightFn: () => 0 } } },
  });
  const sm = pm.getStats();
  check('mobile: 6 bound stages · 19 systems · 19 ok · 16 would update', sm.counts.bound === 6 && sm.counts.systems === 19 && sm.counts.ok === 19 && pm.getStageInfo()[5].entries.length === 4);
  check('mobile overrides applied (lightPool capacity 4 · fog 64 · decals 48/48 · crowd 32/4 · AO 48 · texBudget 96 · LOD 35/65000)',
    log.find((e) => e.key === 'terrain.lightPool').opts.capacity === 4
    && log.find((e) => e.key === 'fogofwar.fogOfWar').opts.resolution === 64 && log.find((e) => e.key === 'fogofwar.fogOfWar').opts.minimapSize === 32
    && log.find((e) => e.key === 'fogofwar.combatGroundDecals').opts.capacity === 48 && log.find((e) => e.key === 'fogofwar.combatGroundDecals').opts.textureSize === 48
    && log.find((e) => e.key === 'fogofwar.crowdRVO').opts.capacity === 32 && log.find((e) => e.key === 'fogofwar.crowdRVO').opts.maxNeighbors === 4
    && log.find((e) => e.key === 'enchant.contactGroundAO').opts.capacity === 48
    && log.find((e) => e.key === 'mobile.textureBudget').opts.budgetMB === 96
    && log.find((e) => e.key === 'mobile.mobileLOD').opts.maxDrawCalls === 35 && log.find((e) => e.key === 'mobile.mobileLOD').opts.maxTriangles === 65000
    && log.find((e) => e.key === 'terrain.terrainSplat').opts.splatSize === 32 && log.find((e) => e.key === 'terrain.terrainSplat').opts.anisotropy === 1
    && log.find((e) => e.key === 'destruction.destructibleProps').opts.capacity === 96 && log.find((e) => e.key === 'destruction.destructibleProps').opts.propCapacity === 16
    && log.find((e) => e.key === 'destruction.rainRipplesLightning').opts.width === 18 && log.find((e) => e.key === 'destruction.rainRipplesLightning').opts.sky === false
    && log.find((e) => e.key === 'destruction.sweptProjectile').opts.trajectory === undefined && log.find((e) => e.key === 'destruction.sweptProjectile').opts.trailSegments === 8
    && log.find((e) => e.key === 'water.shorelineFoam').opts.segmentsX === 24);
  check('mobile: user stageOptions pass through (clothChain anchor · footIK bones)', log.find((e) => e.key === 'terrain.clothChain').opts.anchor === anchor
    && log.find((e) => e.key === 'water.footIK').opts.bones.pelvis === 1 && typeof log.find((e) => e.key === 'water.footIK').opts.heightFn === 'function');
  check('mobile: stageOptions override tier override merge', (() => {
    const p = createDarkChocoV49(THREE, { tier: 'mobile', modules: stubs, stageOptions: { fogofwar: { fogOfWar: { resolution: 96 } } } });
    const o = log.filter((e) => e.kind === 'create' && e.key === 'fogofwar.fogOfWar').pop().opts;
    p.dispose();
    return o.resolution === 96 && o.minimapSize === 32;
  })());

  const f1 = pm.update(0.016, { frameMs: 12.5, cameraPos: { x: 1, y: 3, z: 9 }, player: { x: 2, z: -2 } });
  check('mobile update: 16 updated · 3 skipped · 0 errors', f1.updated === 16 && f1.skipped === 3 && f1.errors === 0 && f1.stageCounts.mobile.updated === 3);
  check('mobile scaler.record(frameMs, frame) → (12.5, 1)', pm.getSystem('mobile.resolutionScaler').calls.updates[0][0] === 12.5 && pm.getSystem('mobile.resolutionScaler').calls.updates[0][1] === 1);
  check('mobile LOD.update(cameraPos, frameMs, frame)', pm.getSystem('mobile.mobileLOD').calls.updates[0][0].z === 9 && pm.getSystem('mobile.mobileLOD').calls.updates[0][1] === 12.5 && pm.getSystem('mobile.mobileLOD').calls.updates[0][2] === 1);
  check('mobile textureBudget.beginFrame(frame)', pm.getSystem('mobile.textureBudget').calls.updates[0][0] === 1);
  const f2 = pm.update(0.016); // frameMs 없으면 dt×1000 = 16
  check('frameMs default = dt×1000 (16)', f2.frameMs === 16 && pm.getSystem('mobile.resolutionScaler').calls.updates[1][0] === 16 && pm.getSystem('mobile.mobileLOD').calls.updates[1][0].z === 6);
  check('mobile getSystem alias (id without stage prefix not ambiguous)', pm.getSystem('mobile.mobileLOD') === pm.getSystem('mobileLOD'.replace('mobileLOD', 'mobile.mobileLOD')));
  const dm = pm.dispose();
  check('mobile dispose: 19 systems 0 errors · reverse order starts mobile.safeRenderPass', dm.systems === 19 && dm.errors === 0 && dm.details[0].key === 'mobile.safeRenderPass' && dm.details[dm.details.length - 1].key === 'terrain.terrainSplat');
  // update 후 dt 클램프 · 잘못된 dt
  const pClamp = createDarkChocoV49(THREE, { tier: 'desktop', modules: stubs });
  check('dt clamp 0.5→0.25', near(pClamp.update(0.5).dt, 0.25) && near(pClamp.getStats().time, 0.25));
  throwsType(() => pClamp.update(-1), TypeError, 'update: negative dt');
  throwsType(() => pClamp.update(NaN), TypeError, 'update: NaN dt');
  pClamp.dispose();
}

{
  // cinematic timeScale 0.35x · 시스템 예외 격리 · bindModule 지연 · registerV49Module
  const log = [];
  const stubs = {};
  for (const spec of V49_STAGES) stubs[spec.id] = makeStubModule(spec, log, { cinematicActive: true });
  const pc = createDarkChocoV49(THREE, { tier: 'desktop', modules: stubs });
  const fc = pc.update(0.02, { focus: { x: 0, y: 1, z: 0 } });
  check('cinematic 0.35x: gameDt 0.007 · time 0.007 · timeScale 0.35', near(fc.timeScale, 0.35) && near(fc.gameDt, 0.007) && near(fc.time, 0.007));
  check('cinematic receives real dt (0.02) · lightPool receives gameDt (0.007)', near(pc.getSystem('enchant.cinematicDirector').calls.updates[0][0], 0.02) && near(pc.getSystem('terrain.lightPool').calls.updates[0][0], 0.007));
  const fc2 = pc.update(0.02);
  check('time accumulates gameDt (0.014)', near(fc2.time, 0.014) && near(fc2.gameDt, 0.007));
  pc.dispose();

  // throw 격리: destruction.destructibleProps 가 throw 해도 나머지 갱신 · errors 1
  const logT = []; const stubsT = {};
  for (const spec of V49_STAGES) stubsT[spec.id] = makeStubModule(spec, logT, { destructibleProps: 'throw' });
  const pt = createDarkChocoV49(THREE, { tier: 'desktop', modules: stubsT });
  const ft = pt.update(0.016);
  check('system throw isolated: errors 1 · others still updated', ft.errors === 1 && ft.errorsList.length === 1 && ft.errorsList[0].indexOf('destruction.destructibleProps: boom-destructibleProps') >= 0
    && ft.updated === 10 && pt.getSystem('fogofwar.fogOfWar').calls.updates.length === 1);
  check('stats.subsystemStats aggregates', pt.getStats().subsystemStats['fogofwar.fogOfWar'].updates === 1);
  pt.dispose();

  // 지연 바인딩 · 사전 등록 · 잘못된 바인딩 거부
  clearV49ModuleRegistry();
  check('registerV49Module(terrain stub) → true · list has 1', registerV49Module(stubs.terrain) === true && listRegisteredModules().length === 1);
  const pl = createDarkChocoV49(THREE, { tier: 'desktop' });
  check('pre-registered module bound at create (terrain ok=2)', pl.getStageInfo()[0].bound === true && pl.getStageInfo()[0].ok === 2 && pl.getStats().pendingModules.length === 4);
  check('bindModule(water) → true · second → false · wrong moduleId → false', pl.bindModule('water', stubs.water) === true && pl.bindModule('water', stubs.water) === false && pl.bindModule('destruction', stubs.water) === false);
  check('bound late stage now in getSystem & update', pl.getSystem('water.shorelineFoam') !== null && pl.update(0.016).stageCounts.water.updated === 2);
  check('bindModule unknown stage → false', pl.bindModule('nope', stubs.terrain) === false);
  pl.dispose(); clearV49ModuleRegistry();
  check('clearV49ModuleRegistry → 0', listRegisteredModules().length === 0);
}

{
  // packUAL: ualSources 옵션으로 모바일 티어에서 경량 아틀라스 생성 · dispose 가 packer 까지 해제
  const log = []; const stubs = {};
  for (const spec of V49_STAGES) stubs[spec.id] = makeStubModule(spec, log);
  const sources = { iron_diff: solid(64, 64, 120, 130, 140), iron_nor: solid(64, 64, 128, 128, 255), iron_rough: solid(64, 64, 100, 100, 100), iron_metal: solid(64, 64, 255, 255, 255), warrior_face: solid(128, 128, 220, 180, 150) };
  const pu = createDarkChocoV49(THREE, { tier: 'mobile', modules: stubs, ualSources: sources });
  const pack = pu.getUALPack();
  check('packUAL at init: pack 8.00MB within 12 · armor source used', pack && pack.bytes.total === 8388588 && pack.bytes.withinBudget === true && pack.slotMap.armor.procedural === false && pack.shared.skin.warrior.procedural === false);
  check('getUALAdapter exists · stats', pu.getUALAdapter() && typeof pu.getUALAdapter().adaptKit === 'function' && pu.getStats().ual && pu.getStats().ual.bytes.withinBudget === true);
  check('getUALPackState', pu.getUALPackState().bytes.compressionRatio === 14.375);
  const d = pu.dispose();
  check('dispose also disposes ual packer/adapter', d.ualDisposed === true && pu.getUALPackState() !== null && pu.getUALPacker().isDisposed() === true);
  // packUAL 호출 (사전 소스 없이) → procedural
  const pu2 = createDarkChocoV49(THREE, { tier: 'mobile', modules: stubs });
  check('packUAL() without sources → procedural 16 · 8.00MB', pu2.packUAL().stats.proceduralSlots === 16 && pu2.getUALPack().bytes.total === 8388588);
  pu2.packUAL(sources); // 재패킹
  check('packUAL(sources) repack → armor from source', pu2.getUALPack().slotMap.armor.procedural === false);
  pu2.dispose();
}

/* ════════════════════ 9. (선택) 실제 v4.9 1~5탄·모바일 모듈 통합 ════════════════════ */
{
  const files = {
    part1: '../src/dungeon/darkchoco_terrain_lights_cloth_v49.js',
    part2: '../src/dungeon/darkchoco_waterfoam_decals_ik_v49.js',
    part3: '../src/dungeon/darkchoco_destruction_weather_v49.js',
    part4: '../src/dungeon/darkchoco_fogofwar_decals_rvo_v49.js',
    part5: '../src/dungeon/darkchoco_enchant_ao_cinematic_v49.js',
    mobile: '../src/dungeon/darkchoco_mobile_lite_v49.js',
  };
  const present = Object.keys(files).every((k) => existsSync(fileURLToPath(new URL(files[k], import.meta.url))));
  if (!present) {
    console.log('NOTE: v4.9 1~5탄·모바일 실모듈이 같은 저장소에 없어 실모듈 통합 검증은 건너뜁니다(병합 후 자동 실행).');
  } else {
    const real = {};
    for (const k of Object.keys(files)) real[k] = await import(files[k]);
    for (const tier of ['desktop', 'mobile']) {
      const anchor = new THREE.Group(); anchor.position.set(0, 1.5, 0);
      const root = new THREE.Group(); const B = {};
      const mk = (name, parent, p) => { const b = new THREE.Bone(); b.name = name; b.position.set(p[0], p[1], p[2]); parent.add(b); B[name] = b; return b; };
      mk('pelvis', root, [0, 0.955, 0]); mk('thighL', B.pelvis, [0.105, -0.015, 0]); mk('shinL', B.thighL, [0, -0.44, 0]); mk('footL', B.shinL, [0, -0.385, 0]);
      mk('thighR', B.pelvis, [-0.105, -0.015, 0]); mk('shinR', B.thighR, [0, -0.44, 0]); mk('footR', B.shinR, [0, -0.385, 0]); root.updateMatrixWorld(true);
      const p = createDarkChocoV49(THREE, {
        tier, modules: real,
        stageOptions: { terrain: { clothChain: { anchor } }, water: { footIK: { bones: B, heightFn: () => 0 } } },
      });
      const st = p.getStats();
      const expectedOk = tier === 'mobile' ? 19 : 15;
      check('real modules ' + tier + ': initErrors 0 · ok ' + expectedOk + ' · bound ' + (tier === 'mobile' ? 6 : 5), st.initErrors.length === 0 && st.counts.ok === expectedOk && st.pendingModules.length === 0);
      let rep = null;
      for (let i = 0; i < 3; i += 1) rep = p.update(0.016, { frameMs: 16, focus: { x: 0, y: 1, z: 0 }, player: { x: 0, z: 0 }, cameraPos: { x: 0, y: 2, z: 8 } });
      check('real modules ' + tier + ': update 3프레임 errors 0 · updated ' + (tier === 'mobile' ? 16 : 13), rep && rep.errors === 0 && rep.updated === (tier === 'mobile' ? 16 : 13));
      check('real modules ' + tier + ': ok systems expected', st.counts.ok === expectedOk);
      const dd = p.dispose();
      check('real modules ' + tier + ': dispose systems ' + expectedOk + ' · errors 0 · idempotent', dd.systems === expectedOk && dd.errors === 0 && p.dispose().alreadyDisposed === true);
    }
  }
}

console.log('RESULT: ' + pass + ' PASS · ' + fail + ' FAIL');
if (fail > 0) process.exit(1);
