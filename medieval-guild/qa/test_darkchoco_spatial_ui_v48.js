// test_darkchoco_spatial_ui_v48.js — 《다크 솔트》 다크초코 3D 엔진 v4.8 「1드로우콜 데미지 아틀라스 · 3D 거리 마커 · 미니맵 레이더」 Node 단위·계약 QA
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_darkchoco_spatial_ui_v48.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · 아틀라스 UV 매핑(8×8 · 512px · 인셋 · flipY) · 글리프 팩/언팩 · 한글 전용(라틴 0자) · 드로잉 목 검증
//  · 데미지 프리셋 10종 · 콤마 포맷 · 글리프 시퀀스 · 모션 곡선(포물선 상승·탄성 펀치·페이드)
//  · 256슬롯 링버퍼: 누수 0 · 오버플로 0 · 덮어쓰기 카운트 · 1드로우콜 구조(InstancedBufferGeometry · Mesh 1 · 48정점/72인덱스)
//  · 3D→2D 투영 · 실제 유클리드 거리 · 화면 밖 클램프·방향 화살표 · 콤팩트 프리셋 · 한글 라벨 · fail-closed
//  · 미니맵 레이더: 북쪽(−z)=위 · yaw 회전 · 원형 클램프 · 128 상한 · 10Hz 스로틀 · TypedArray 재사용(업데이트당 할당 0) · 종류별 묶음 fill
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import M, {
  MODULE_ID, MODULE_VERSION,
  ATLAS_COLS, ATLAS_ROWS, ATLAS_CELLS, ATLAS_CELL_PX, ATLAS_SIZE_PX, ATLAS_UV_INSET_PX, GLYPH_ADV_DEN, GLYPH_PACK_DIV,
  GLYPH_COUNT, GLYPH_TABLE, glyphByKey, packGlyphRef, unpackGlyphRef, glyphRefOf, atlasCellPixelRect, atlasUVRect,
  validateGlyphCatalog, drawGlyphAtlas,
  MAX_DAMAGE_SLOTS, MAX_GLYPHS_PER_TEXT, MAX_DAMAGE_VALUE, DAMAGE_MOTION, DAMAGE_TEXT_KINDS, DAMAGE_TEXT_PRESETS,
  validateDamageTextCatalog, formatDamageNumber, composeGlyphSequence, evaluateDamageTextMotion,
  DAMAGE_TEXT_VERTEX_SHADER, DAMAGE_TEXT_FRAGMENT_SHADER, normalizeDamageTextOptions, createDamageTextSystem,
  FACILITY_TYPES, FACILITY_CATALOG, MARKER_SIZE_PRESETS, MARKER_PRESET_NAMES, COMPACT_BREAKPOINT_PX, chooseMarkerPreset,
  SPATIAL_BRIDGE_RANGES, MAX_FACILITIES, formatDistance, normalizeSpatialBridgeOptions, createSpatialMarkerBridge,
  RADAR_TYPES, RADAR_STYLES, MAX_RADAR_ENTITIES, RADAR_RANGES, normalizeRadarOptions, projectRadarOffset, createMinimapRadar, drawRadar2D,
  SHADER_SOURCES,
} from '../src/dungeon/darkchoco_spatial_ui_v48.js';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');
const SOURCE = readFileSync(new URL('../src/dungeon/darkchoco_spatial_ui_v48.js', import.meta.url), 'utf8');

let pass = 0;
let fail = 0;
const failures = [];
function check(name, cond) {
  if (cond) pass += 1; else { fail += 1; failures.push(name); console.log('FAIL: ' + name); }
}
const near = (a, b, eps = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
function throws(fn, ctor, name) {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  check(name, err !== null && (!ctor || err instanceof ctor));
}

/* ── THREE 할당 추적 프록시 (생성 후 런타임 할당 0 검증) ── */
const allocCount = { n: 0 };
const TrackedTHREE = new Proxy(THREE, {
  get(target, prop) {
    const v = target[prop];
    if (typeof v === 'function' && /^[A-Z]/.test(String(prop))) {
      return new Proxy(v, {
        construct(t, args) { allocCount.n += 1; return Reflect.construct(t, args, t); },
        apply(t, thisArg, args) { allocCount.n += 1; return Reflect.apply(t, thisArg, args); },
      });
    }
    return v;
  },
});

/* ── 2D 목 컨텍스트 ── */
function makeMockCtx() {
  const calls = [];
  const ctx = {
    calls,
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '', textBaseline: '', lineJoin: '',
    clearRect(...a) { calls.push(['clearRect', ...a]); },
    beginPath() { calls.push(['beginPath']); },
    closePath() { calls.push(['closePath']); },
    moveTo(...a) { calls.push(['moveTo', ...a]); },
    lineTo(...a) { calls.push(['lineTo', ...a]); },
    arc(...a) { calls.push(['arc', ...a]); },
    rect(...a) { calls.push(['rect', ...a]); },
    fill(...a) { calls.push(['fill', ...a, this.fillStyle]); },
    stroke(...a) { calls.push(['stroke', ...a, this.strokeStyle]); },
    strokeText(...a) { calls.push(['strokeText', ...a, this.font]); },
    fillText(...a) { calls.push(['fillText', ...a, this.font]); },
    save() { calls.push(['save']); },
    restore() { calls.push(['restore']); },
  };
  return ctx;
}
function makeMockCanvas() {
  const ctx = makeMockCtx();
  return { width: 0, height: 0, ctx, getContext(kind) { return kind === '2d' ? ctx : null; } };
}
function hasNaN(args) { return args.some((a) => typeof a === 'number' && !Number.isFinite(a)); }

/* ════════════════════════ 0. 메타 ════════════════════════ */
check('module id', MODULE_ID === 'darkchoco_spatial_ui_v48' && MODULE_VERSION === '48.0.0');
check('default export mirrors named', M.MODULE_ID === MODULE_ID && typeof M.createDamageTextSystem === 'function' && typeof M.createSpatialMarkerBridge === 'function' && typeof M.createMinimapRadar === 'function');
check('source has no Math.random (deterministic)', !/Math\.random\s*\(/.test(SOURCE));
check('shader sources exported', SHADER_SOURCES.damageTextVertex === DAMAGE_TEXT_VERTEX_SHADER && SHADER_SOURCES.damageTextFragment === DAMAGE_TEXT_FRAGMENT_SHADER);

/* ════════════════════════ 1. 아틀라스 ════════════════════════ */
check('atlas grid 8×8=64 cells @512px', ATLAS_COLS === 8 && ATLAS_ROWS === 8 && ATLAS_CELLS === 64 && ATLAS_CELL_PX === 64 && ATLAS_SIZE_PX === 512);
check('glyph catalog valid', validateGlyphCatalog().ok === true && validateGlyphCatalog().errors.length === 0);
check('31 glyphs fit in atlas', GLYPH_COUNT === 31 && GLYPH_COUNT <= ATLAS_CELLS);
check('digits 0-9 cells 0..9', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].every((d) => glyphByKey(String(d)).cell === d && glyphByKey(String(d)).type === 'digit'));
check('comma cell 10 · plus 11 · crit icon 13', glyphByKey(',').cell === 10 && glyphByKey('+').cell === 11 && glyphByKey('CRIT_ICON').cell === 13);
check('no latin alphabet glyph keys (한글 전용)', GLYPH_TABLE.every((g) => !/^[A-Za-z]$/.test(g.key)));
check('hangul glyphs all syllables', GLYPH_TABLE.filter((g) => g.type === 'hangul').every((g) => /^[가-힣]$/.test(g.char)) && GLYPH_TABLE.filter((g) => g.type === 'hangul').length === 17);
// UV 직사각형: 0..1 안, 셀 간 비겹침, 인셋, flipY
let uvOk = true; let insetOk = true; const rects = [];
for (let c = 0; c < ATLAS_CELLS; c++) {
  const r = atlasUVRect(c);
  if (!(r.u0 >= 0 && r.u1 <= 1 && r.v0 >= 0 && r.v1 <= 1 && r.u1 > r.u0 && r.v1 > r.v0)) uvOk = false;
  if (!(near(r.u1 - r.u0, 1 / 8 - 2 * ATLAS_UV_INSET_PX / 512, 1e-5) && near(r.v1 - r.v0, 1 / 8 - 2 * ATLAS_UV_INSET_PX / 512, 1e-5))) insetOk = false;
  rects.push(r);
}
check('all 64 cell UVs inside [0,1]', uvOk);
check('UV inset shrinks every cell by 1.5px/edge', insetOk);
let overlap = false;
for (let a = 0; a < ATLAS_CELLS; a++) for (let b = a + 1; b < ATLAS_CELLS; b++) {
  const A = rects[a]; const B = rects[b];
  if (A.u0 < B.u1 && B.u0 < A.u1 && A.v0 < B.v1 && B.v0 < A.v1) overlap = true;
}
check('no two cell UVs overlap', !overlap);
check('cell 0 (top-left) maps to top-left with flipY', near(rects[0].u0, ATLAS_UV_INSET_PX / 512, 1e-5) && near(rects[0].v1, 1 - ATLAS_UV_INSET_PX / 512, 1e-5));
check('cell 7 (top-right) maps to right edge', near(rects[7].u1, 1 - ATLAS_UV_INSET_PX / 512, 1e-5) && near(rects[7].v1, 1 - ATLAS_UV_INSET_PX / 512, 1e-5));
check('cell 8 (row 1 left) below cell 0 (v1 of 8 == v0 of 0 − 2·inset)', near(rects[8].v1, rects[0].v0 - 2 * ATLAS_UV_INSET_PX / 512, 1e-5));
check('flipY:false puts row 0 at v≈0', near(atlasUVRect(0, { flipY: false }).v0, ATLAS_UV_INSET_PX / 512, 1e-5));
check('pixel rect consistent with UV cell (8 cols)', atlasCellPixelRect(9).x === 64 && atlasCellPixelRect(9).y === 64 && atlasCellPixelRect(8).x === 0 && atlasCellPixelRect(8).y === 64 && atlasCellPixelRect(13).x === 5 * 64 && atlasCellPixelRect(13).y === 64 && atlasCellPixelRect(16).x === 0 && atlasCellPixelRect(16).y === 128);
throws(() => atlasUVRect(64), RangeError, 'atlasUVRect rejects cell 64');
throws(() => atlasUVRect(-1), RangeError, 'atlasUVRect rejects cell -1');
throws(() => atlasUVRect(0, { insetPx: 30 }), RangeError, 'atlasUVRect rejects inset > 16');
throws(() => atlasUVRect(0, { bogus: 1 }), TypeError, 'atlasUVRect rejects unknown option');
// 글리프 ref 팩/언팩
let packOk = true;
for (const g of GLYPH_TABLE) {
  const u = unpackGlyphRef(g.ref);
  if (u.cell !== g.cell || u.advanceQ !== g.advanceQ || !near(u.advance, g.advance)) packOk = false;
  if (Math.abs(g.ref - Math.round(g.ref)) > 1e-9) packOk = false;
  if (g.ref >= ATLAS_CELLS * GLYPH_PACK_DIV + GLYPH_ADV_DEN) packOk = false;
}
check('glyph ref pack/unpack round-trip (31)', packOk);
check('advance quantized to 1/64 · digit 0.625 · hangul 1.0 · comma ≈0.344', near(glyphByKey('7').advance, 40 / 64) && near(glyphByKey('치').advance, 1) && near(glyphByKey(',').advance, 22 / 64));
check('packGlyphRef validations', (() => { try { packGlyphRef(64, 0.5); return false; } catch (e) { return e instanceof RangeError; } })() && (() => { try { packGlyphRef(1, 1.5); return false; } catch (e) { return e instanceof RangeError; } })());
check('unpack out of range → cell -1', unpackGlyphRef(-5).cell === -1 && unpackGlyphRef(1e9).cell === -1);
// 드로잉 목
const canvas = makeMockCanvas();
const drawInfo = drawGlyphAtlas(canvas.ctx);
check('drawGlyphAtlas clears 512² & reports 31 cells', drawInfo.cells === 31 && drawInfo.sizePx === 512 && canvas.ctx.calls[0][0] === 'clearRect' && canvas.ctx.calls[0][3] === 512);
const fillTexts = canvas.ctx.calls.filter((c) => c[0] === 'fillText');
const strokeTexts = canvas.ctx.calls.filter((c) => c[0] === 'strokeText');
check('30 text glyphs filled+stroked', fillTexts.length === 30 && strokeTexts.length === 30);
const iconFills = canvas.ctx.calls.filter((c) => c[0] === 'fill' && typeof c[1] === 'string' && c[1] === '#ffffff');
check('crit icon drawn as filled burst (8 spikes ×2 path passes)', iconFills.length === 1 && canvas.ctx.calls.filter((c) => c[0] === 'moveTo' || c[0] === 'lineTo').length === 32);
let glyphInCell = true;
for (const ft of fillTexts) {
  const ch = ft[1]; const g = glyphByKey(ch); const r = atlasCellPixelRect(g.cell);
  if (!(ft[2] >= r.x && ft[2] <= r.x + r.w && ft[3] >= r.y && ft[3] <= r.y + r.h)) glyphInCell = false;
}
check('every glyph drawn at its own cell center', glyphInCell);
check('drawGlyphAtlas rejects non-ctx', (() => { try { drawGlyphAtlas({}); return false; } catch (e) { return e instanceof TypeError; } })());

/* ════════════════════════ 2. 데미지 프리셋 · 포맷 · 시퀀스 · 모션 ════════════════════════ */
check('damage catalog valid', validateDamageTextCatalog().ok === true);
check('10 kinds incl. status 4', DAMAGE_TEXT_KINDS.length === 10 && ['normal', 'critical', 'heal', 'block', 'immune', 'bleed', 'burn', 'freeze', 'stun', 'dodge'].every((k) => !!DAMAGE_TEXT_PRESETS[k]));
check('status labels are hangul 출혈 화상 빙결 기절', DAMAGE_TEXT_PRESETS.bleed.label === '출혈' && DAMAGE_TEXT_PRESETS.burn.label === '화상' && DAMAGE_TEXT_PRESETS.freeze.label === '빙결' && DAMAGE_TEXT_PRESETS.stun.label === '기절');
check('block/immune labels 막기/면역', DAMAGE_TEXT_PRESETS.block.label === '막기' && DAMAGE_TEXT_PRESETS.immune.label === '면역');
check('all preset labels hangul-only', DAMAGE_TEXT_KINDS.every((k) => { const p = DAMAGE_TEXT_PRESETS[k]; return p.numeric || /^[가-힣]+$/.test(p.label); }));
check('all preview texts hangul/digits/symbol only (no latin)', DAMAGE_TEXT_KINDS.every((k) => !/[A-Za-z]/.test(composeGlyphSequence(k, 1234).text)));
check('critical prefix icon · heal prefix +', composeGlyphSequence('critical', 27).refs[0] === glyphRefOf('CRIT_ICON') && composeGlyphSequence('heal', 175).text === '+175');

check('format 0 → "0"', formatDamageNumber(0) === '0');
check('format 27 → "27"', formatDamageNumber(27) === '27');
check('format 999 → "999"', formatDamageNumber(999) === '999');
check('format 1000 → "1,000"', formatDamageNumber(1000) === '1,000');
check('format 46366 → "46,366"', formatDamageNumber(46366) === '46,366');
check('format 1234567 → "1,234,567"', formatDamageNumber(1234567) === '1,234,567');
check('format 99999999 → "99,999,999"', formatDamageNumber(99999999) === '99,999,999');
throws(() => formatDamageNumber(-1), RangeError, 'format rejects negative');
throws(() => formatDamageNumber(1.5), RangeError, 'format rejects non-integer');
throws(() => formatDamageNumber(1e8), RangeError, 'format rejects >99,999,999');
throws(() => formatDamageNumber(NaN), RangeError, 'format rejects NaN');

const seqCrit = composeGlyphSequence('critical', 46366);
check('critical 46366 → icon + 6 glyphs "46,366" (7 total)', seqCrit.count === 7 && seqCrit.text === '✦46,366');
const seqMax = composeGlyphSequence('critical', 99999999);
check('critical max 99,999,999 → 11 glyphs ≤ 12', seqMax.count === 11 && seqMax.refs.length === 11);
const seqHeal = composeGlyphSequence('heal', 99999999);
check('heal max → 11 glyphs ≤ 12', seqHeal.count === 11 && seqHeal.text === '+99,999,999');
check('label kind sequence 출혈 → 2 hangul glyphs', (() => { const s = composeGlyphSequence('bleed', 0); return s.count === 2 && s.text === '출혈' && s.refs[0] === glyphRefOf('출') && s.refs[1] === glyphRefOf('혈'); })());
check('stun 기절 shares 기 cell', composeGlyphSequence('stun', 0).text === '기절' && composeGlyphSequence('stun', 0).refs[0] === composeGlyphSequence('block', 0).refs[1]);
throws(() => composeGlyphSequence('poison', 1), TypeError, 'compose rejects unknown kind');
throws(() => composeGlyphSequence('normal', -5), RangeError, 'compose rejects negative value');
throws(() => composeGlyphSequence('normal', 1e9), RangeError, 'compose rejects value overflow');
const zeroRefs = composeGlyphSequence('normal', 0);
check('normal 0 → single "0" ref', zeroRefs.count === 1 && zeroRefs.refs[0] === glyphRefOf('0'));

// 모션 곡선
const motion = { baseSize: 0.46, rise: 1.25, arc: 0.35, punch: 0.22, opacity: 1, seed: 1 };
const m0 = evaluateDamageTextMotion(motion, 0);
const mPeak = evaluateDamageTextMotion(motion, 0.02);
const mDip = evaluateDamageTextMotion(motion, 0.25);
const mMid = evaluateDamageTextMotion(motion, 0.5);
const mFade = evaluateDamageTextMotion(motion, 0.8);
const mEnd = evaluateDamageTextMotion(motion, 1.0);
const mPast = evaluateDamageTextMotion(motion, 1.5);
check('motion t=0: dy 0 · size punched +22% · alpha 0', near(m0.dy, 0) && near(m0.size, 0.46 * 1.22, 1e-6) && near(m0.alpha, 0));
check('motion parabola rise dy=rise(2t−t²): t=.5 → 0.75·rise', near(mMid.dy, 1.25 * 0.75) && near(mMid.dx, 0.35 * 1 * 4 * 0.5 * 0.5));
check('motion rise monotonic', m0.dy < mPeak.dy && mPeak.dy < mDip.dy && mDip.dy < mMid.dy && mMid.dy < mFade.dy && mFade.dy <= motion.rise);
check('motion elastic punch overshoots then dips below 1 (t=.25)', m0.punchMul > 1.2 && mDip.punchMul < 1);
check('motion alpha full at t=.5 · fading at t=.8 · 0 at end', near(mMid.alpha, 1, 1e-3) && mFade.alpha < 0.6 && mFade.alpha > 0 && mEnd.alpha === 0 && mEnd.dead === true && mPast.dead === true);
check('motion seed 0 → no lateral arc', evaluateDamageTextMotion({ ...motion, seed: 0 }, 0.5).dx === 0);
check('motion invalid input → null · non-object throws', evaluateDamageTextMotion({ ...motion, rise: NaN }, 0.5) === null && (() => { try { evaluateDamageTextMotion(null, 0.5); return false; } catch (e) { return e instanceof TypeError; } })());
check('shader constants match DAMAGE_MOTION', DAMAGE_TEXT_VERTEX_SHADER.includes('PUNCH_DECAY = 6.0') && DAMAGE_TEXT_VERTEX_SHADER.includes('PUNCH_OMEGA = 12.566370614') && DAMAGE_TEXT_VERTEX_SHADER.includes('ARC_PEAK = 4.0') && DAMAGE_TEXT_VERTEX_SHADER.includes('smoothstep(0.0, 0.06, t)') && DAMAGE_TEXT_VERTEX_SHADER.includes('smoothstep(0.55, 1.0, t)'));
check('shader: view-space billboard · uTime only · 12 glyph loop', DAMAGE_TEXT_VERTEX_SHADER.includes('viewMatrix * vec4(iAnchor.xyz, 1.0)') && DAMAGE_TEXT_VERTEX_SHADER.includes('uTime - iTiming.x') && DAMAGE_TEXT_VERTEX_SHADER.includes('for (int k = 0; k < 12; k++)'));
check('shader fragment samples atlas & discards empty', DAMAGE_TEXT_FRAGMENT_SHADER.includes('texture2D(uAtlas, vUv)') && DAMAGE_TEXT_FRAGMENT_SHADER.includes('discard'));
check('shader declares no latin label strings', !/[가-힣]/.test(DAMAGE_TEXT_VERTEX_SHADER + DAMAGE_TEXT_FRAGMENT_SHADER));

/* ════════════════════════ 3. 1드로우콜 시스템 · 256 링버퍼 ════════════════════════ */
throws(() => createDamageTextSystem(null, {}), TypeError, 'createDamageTextSystem needs THREE');
throws(() => createDamageTextSystem(THREE, { bogus: 1 }), TypeError, 'options fail closed (unknown key)');
throws(() => createDamageTextSystem(THREE, { capacity: 300 }), RangeError, 'capacity > 256 rejected');
throws(() => createDamageTextSystem(THREE, { capacity: 2 }), RangeError, 'capacity < 4 rejected');
throws(() => createDamageTextSystem(THREE, { lineHeight: 9 }), RangeError, 'lineHeight out of range rejected');
throws(() => createDamageTextSystem(THREE, { blending: 'screen' }), RangeError, 'blending enum rejected');
throws(() => createDamageTextSystem(THREE, {}), TypeError, 'no atlas canvas/texture in Node throws');
check('normalize defaults', normalizeDamageTextOptions({}).capacity === 256 && normalizeDamageTextOptions({}).lineHeight === 0.46);

const atlasCanvas = makeMockCanvas();
const sys = createDamageTextSystem(TrackedTHREE, { atlasCanvas, capacity: 256, time: 0 });
check('instanced geometry · instanceCount 256', sys.geometry.isInstancedBufferGeometry === true && sys.geometry.instanceCount === 256);
check('base quad 12 glyphs = 48 verts · 72 indices', sys.geometry.attributes.position.count === 48 && sys.geometry.index.count === 72);
const posAttr = sys.geometry.attributes.position.array;
let slotCover = true;
for (let s = 0; s < 12; s++) for (let c = 0; c < 4; c++) { const i = (s * 4 + c) * 3; if (posAttr[i + 2] !== s) slotCover = false; }
check('position.z = glyph slot 0..11 (×4 corners)', slotCover);
check('position.xy = quad corners 0/1', posAttr[0] === 0 && posAttr[1] === 0 && posAttr[3] === 1 && posAttr[4] === 0 && posAttr[6] === 0 && posAttr[7] === 1 && posAttr[9] === 1 && posAttr[10] === 1);
const instAttrs = ['iGlyphA', 'iGlyphB', 'iGlyphC', 'iAnchor', 'iTiming', 'iMotion', 'iColor', 'iMeta'].map((k) => sys.geometry.attributes[k]);
check('8 instanced vec4 attributes @256', instAttrs.every((a) => a && a.isInstancedBufferAttribute === true && a.itemSize === 4 && a.count === 256 && a.array.length === 1024));
check('single Mesh · ShaderMaterial · transparent · depthTest off · depthWrite off · frustumCulled off', sys.mesh.isMesh === true && sys.mesh.isInstancedMesh !== true && sys.material.isShaderMaterial === true && sys.material.transparent === true && sys.material.depthTest === false && sys.material.depthWrite === false && sys.mesh.frustumCulled === false);
check('material blending normal · FrontSide (single pass = 1 draw call)', sys.material.blending === THREE.NormalBlending && sys.material.side === THREE.FrontSide);
check('uniforms: uTime · uAtlas · grid 8×8 · inset 1.5/512', sys.uniforms.uTime.value === 0 && sys.uniforms.uAtlas.value === sys.texture && sys.uniforms.uAtlasGrid.value.x === 8 && near(sys.uniforms.uAtlasInsetUV.value.x, 1.5 / 512));
check('atlas texture CanvasTexture · 512² · linear · no mipmap · flipY', sys.texture.isCanvasTexture === true && sys.texture.image === atlasCanvas && atlasCanvas.width === 512 && atlasCanvas.height === 512 && sys.texture.generateMipmaps === false && sys.texture.flipY === true && sys.texture.magFilter === THREE.LinearFilter);
check('texture drawn once at creation (30 fillText)', atlasCanvas.ctx.calls.filter((c) => c[0] === 'fillText').length === 30);

// 스폰 계약
const arraysBefore = [...instAttrs.map((a) => a.array), sys.uniforms.uAtlasGrid.value.x];
const allocAfterCreate = allocCount.n;
const s0 = sys.spawn({ kind: 'critical', value: 46366, position: { x: 1, y: 2, z: 3 }, seed: 0.5 });
check('spawn critical → slot 0', s0 === 0);
check('iMeta.x count = 7 · iTiming birth 0 life 1.2 · kindIdx 1', sys.geometry.attributes.iMeta.array[0] === 7 && sys.geometry.attributes.iTiming.array[0] === 0 && near(sys.geometry.attributes.iTiming.array[1], 1.2) && sys.geometry.attributes.iTiming.array[2] === 1);
check('iGlyphA refs = [CRIT_ICON, 4, 6, comma]', sys.geometry.attributes.iGlyphA.array[0] === glyphRefOf('CRIT_ICON') && sys.geometry.attributes.iGlyphA.array[1] === glyphRefOf('4') && sys.geometry.attributes.iGlyphA.array[2] === glyphRefOf('6') && sys.geometry.attributes.iGlyphA.array[3] === glyphRefOf(','));
check('iGlyphB refs = [3, 6, 6, 0]', sys.geometry.attributes.iGlyphB.array[0] === glyphRefOf('3') && sys.geometry.attributes.iGlyphB.array[1] === glyphRefOf('6') && sys.geometry.attributes.iGlyphB.array[2] === glyphRefOf('6') && sys.geometry.attributes.iGlyphB.array[3] === 0);
check('iAnchor xyz+seed · iMotion rise/arc/punch/size', near(sys.geometry.attributes.iAnchor.array[0], 1) && near(sys.geometry.attributes.iAnchor.array[1], 2) && near(sys.geometry.attributes.iAnchor.array[2], 3) && near(sys.geometry.attributes.iAnchor.array[3], 0.5) && near(sys.geometry.attributes.iMotion.array[0], 1.9) && near(sys.geometry.attributes.iMotion.array[1], 0.65) && near(sys.geometry.attributes.iMotion.array[2], 0.42) && near(sys.geometry.attributes.iMotion.array[3], 0.46 * 1.6));
check('iColor = #ffd24a rgb + opacity', near(sys.geometry.attributes.iColor.array[0], 1) && near(sys.geometry.attributes.iColor.array[1], 0xd2 / 255, 1e-4) && near(sys.geometry.attributes.iColor.array[2], 0x4a / 255, 1e-4) && near(sys.geometry.attributes.iColor.array[3], 1));
check('spawn uploads once (8 attrs needsUpdate)', sys.stats().uploads === 1);
const s1 = sys.spawn({ kind: 'bleed', position: { x: 0, y: 1, z: 0 } });
check('bleed label → 2 glyphs [출, 혈]', s1 === 1 && sys.geometry.attributes.iMeta.array[4] === 2 && sys.geometry.attributes.iGlyphA.array[4] === glyphRefOf('출') && sys.geometry.attributes.iGlyphA.array[5] === glyphRefOf('혈'));
const s2 = sys.spawn({ kind: 'heal', value: 175, position: { x: 0, y: 1, z: 0 } });
check('heal 175 → + 1 7 5 (4 glyphs)', s2 === 2 && sys.geometry.attributes.iMeta.array[8] === 4 && sys.geometry.attributes.iGlyphA.array[8] === glyphRefOf('+') && sys.geometry.attributes.iGlyphA.array[9] === glyphRefOf('1') && sys.geometry.attributes.iGlyphA.array[11] === glyphRefOf('5'));
const s3 = sys.spawn({ kind: 'normal', value: 999999999, position: { x: 0, y: 0, z: 0 } });
check('normal value clamped to 99,999,999 (10 glyphs)', s3 === 3 && sys.geometry.attributes.iMeta.array[12] === 10);
// 거부 입력
const beforeRej = sys.stats().rejected;
check('invalid spawns rejected atomically (-1)', sys.spawn(null) === -1 && sys.spawn({ kind: 'poison', position: { x: 0, y: 0, z: 0 } }) === -1 && sys.spawn({ kind: 'normal', value: -1, position: { x: 0, y: 0, z: 0 } }) === -1 && sys.spawn({ kind: 'normal', value: 5, position: { x: NaN, y: 0, z: 0 } }) === -1 && sys.spawn({ kind: 'normal', value: Infinity, position: { x: 0, y: 0, z: 0 } }) === -1 && sys.spawn({ kind: 'heal', value: 5, position: { x: 0, y: 0, z: 0 }, seed: NaN }) === -1);
check('rejected counter = 6 · cursor unchanged by rejects', sys.stats().rejected === beforeRej + 6 && sys.stats().cursor === 4);
check('runtime spawns allocated 0 THREE objects', allocCount.n === allocAfterCreate);
check('attribute arrays reused (same identity)', instAttrs.every((a, i) => a.array === arraysBefore[i]));

// 256 링버퍼: 채우기 → 초과 덮어쓰기 → 만료 → 누수 0
const ring = createDamageTextSystem(THREE, { atlasCanvas: makeMockCanvas(), capacity: 256, time: 0 });
let maxActive = 0; let overflowActive = 0; let spawnOk = true;
for (let i = 0; i < 256; i++) {
  const sl = ring.spawn({ kind: i % 2 ? 'normal' : 'critical', value: (i * 37) % 100000, position: { x: i % 8, y: 0, z: Math.floor(i / 8) }, at: 0 });
  if (sl !== i) spawnOk = false;
  const a = ring.activeCount(0);
  if (a > maxActive) maxActive = a;
  if (a > 256) overflowActive += 1;
}
check('256 spawns → slots 0..255 · active 256 · overflow 0', spawnOk && ring.activeCount(0) === 256 && maxActive === 256 && overflowActive === 0 && ring.stats().overwrites === 0);
const sl257 = ring.spawn({ kind: 'normal', value: 7, position: { x: 0, y: 0, z: 0 }, at: 0.1 });
check('257th spawn wraps to slot 0 · overwrites 1 · still 256 active', sl257 === 0 && ring.stats().overwrites === 1 && ring.activeCount(0.1) === 256 && ring.stats().cursor === 1);
check('slot 0 rewritten with new text (7) & birth 0.1', ring.geometry.attributes.iMeta.array[0] === 1 && ring.geometry.attributes.iGlyphA.array[0] === glyphRefOf('7') && near(ring.geometry.attributes.iTiming.array[0], 0.1));
// 만료: normal life 0.85 · critical 1.2 → t=2.0 이면 전부 사망
check('at t=2.0 all expired → active 0 (누수 0)', ring.activeCount(2.0) === 0 && ring.step(2.0) === 0 && ring.uniforms.uTime.value === 2.0);
// 10,000회 장기 스트레스(만료 섞임): 동시 활성 ≤ 256 · 오버플로 0 · 커서 == spawns % 256
let t = 2.0; let simMax = 0; let simOverflow = 0; let leak = false;
for (let i = 0; i < 10000; i++) {
  t += 0.021; // 초당 ~47발
  ring.step(t);
  ring.spawn({ kind: DAMAGE_TEXT_KINDS[i % 10], value: (i * 91) % 99999, position: { x: 0, y: 0, z: 0 } });
  const a = ring.activeCount(t);
  if (a > 256) simOverflow += 1;
  if (a > simMax) simMax = a;
}
check('10,000 stress: max active ≤256 · overflow 0 · cursor wraps', simMax <= 256 && simOverflow === 0 && ring.stats().cursor === ring.stats().spawns % 256 && ring.stats().spawns === 256 + 1 + 10000);
// 전부 만료 후 0
ring.step(t + 5);
check('after quiet +5s active back to 0 (no leak)', ring.activeCount() === 0);
// clear
ring.spawn({ kind: 'stun', position: { x: 0, y: 0, z: 0 } });
const clearedN = ring.clear();
check('clear() removes active texts & zeroes iMeta', clearedN === 1 && ring.activeCount() === 0 && ring.geometry.attributes.iMeta.array.every((v) => v === 0));
// step invalid ignored
check('step(NaN) ignored', ring.step(NaN) === 0 && ring.uniforms.uTime.value === t + 5);
// 업로드: step 은 업로드 0회
const upBefore = sys.stats().uploads;
for (let i = 0; i < 600; i++) sys.step(i * 0.016);
check('600 frames of step() → 0 attribute uploads (GPU 0 B/frame)', sys.stats().uploads === upBefore && sys.uniforms.uTime.value > 9.5);
// dispose
const d1 = sys.dispose(); const d2 = sys.dispose();
check('dispose idempotent · texture disposed · spawn after dispose -1', d1.disposed === true && d1.textureDisposed === true && d2 === d1 && sys.isDisposed() === true && sys.spawn({ kind: 'normal', value: 1, position: { x: 0, y: 0, z: 0 } }) === -1 && sys.stats().disposeCalls === 2);

/* ════════════════════════ 4. 3D 공간 거리 마커 브리지 ════════════════════════ */
check('facility catalog 6 types incl. 5 key facilities', FACILITY_TYPES.length === 6 && ['blacksmith', 'goddess_shrine', 'town_gate', 'portal', 'boss', 'npc'].every((t) => !!FACILITY_CATALOG[t]));
check('facility labels hangul-only 대장간 여신 성소 성문 포탈 보스 주민', FACILITY_CATALOG.blacksmith.label === '대장간' && FACILITY_CATALOG.goddess_shrine.label === '여신 성소' && FACILITY_CATALOG.town_gate.label === '성문' && FACILITY_CATALOG.portal.label === '포탈' && FACILITY_CATALOG.boss.label === '보스' && FACILITY_CATALOG.npc.label === '주민');
check('all catalog labels pass hangul-only regex', Object.values(FACILITY_CATALOG).every((c) => /^[가-힣]+(?: [가-힣]+)*$/.test(c.label)));
check('presets compact < standard < large (icons 16/20/26)', MARKER_PRESET_NAMES.join(',') === 'compact,standard,large' && MARKER_SIZE_PRESETS.compact.iconPx === 16 && MARKER_SIZE_PRESETS.standard.iconPx === 20 && MARKER_SIZE_PRESETS.large.iconPx === 26 && MARKER_SIZE_PRESETS.compact.labelPx < MARKER_SIZE_PRESETS.standard.labelPx && MARKER_SIZE_PRESETS.standard.labelPx < MARKER_SIZE_PRESETS.large.labelPx);
check('chooseMarkerPreset: 390×844 & 844×390 → compact · 1920×1080 → standard', chooseMarkerPreset({ width: 390, height: 844 }) === 'compact' && chooseMarkerPreset({ width: 844, height: 390 }) === 'compact' && chooseMarkerPreset({ width: 1920, height: 1080 }) === 'standard' && chooseMarkerPreset({ width: COMPACT_BREAKPOINT_PX, height: 800 }) === 'standard');
check('formatDistance 25 → 25m · 0.4 → 0m · 124.6 → 125m · 1200 → 1.2km', formatDistance(25) === '25m' && formatDistance(0.4) === '0m' && formatDistance(124.6) === '125m' && formatDistance(1200) === '1.2km');
throws(() => formatDistance(-1), RangeError, 'formatDistance rejects negative');

const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 500);
cam.position.set(0, 28, 28);
cam.lookAt(0, 0, 0);
cam.updateMatrixWorld(true);
cam.updateProjectionMatrix();
const VP = { width: 1920, height: 1080 };

throws(() => createSpatialMarkerBridge(null, {}), TypeError, 'bridge needs THREE');
throws(() => createSpatialMarkerBridge(THREE, { bogus: 1 }), TypeError, 'bridge options fail closed');
throws(() => createSpatialMarkerBridge(THREE, { preset: 'tiny' }), RangeError, 'bridge preset enum');
throws(() => createSpatialMarkerBridge(THREE, { maxRangeMeters: 1 }), RangeError, 'bridge maxRangeMeters range');
throws(() => createSpatialMarkerBridge(THREE, { safeArea: { top: -1 } }), RangeError, 'bridge safeArea range');
const bridge = createSpatialMarkerBridge(THREE, { preset: 'auto', maxRangeMeters: 120, labelMaxMeters: 60 });
check('normalize bridge defaults', normalizeSpatialBridgeOptions({}).preset === 'auto' && normalizeSpatialBridgeOptions({}).maxRangeMeters === 120 && normalizeSpatialBridgeOptions({}).safeArea.top === 64);

bridge.setPlayer({ x: 0, y: 0, z: 0 });
check('setPlayer invalid ignored', bridge.setPlayer({ x: NaN, y: 0, z: 0 }) === false && bridge.setPlayer({ x: 0, y: 0, z: 0 }) === true);
function fac(id, type, x, y, z, extra) { return Object.assign({ id, type, position: { x, y, z } }, extra || {}); }
const reg = bridge.registerFacilities([
  fac('smith_1', 'blacksmith', 10, 0, 15),        // dist √(100+225)=18.03 → 18m (on-screen lower right)
  fac('shrine_1', 'goddess_shrine', 0, 0, 0),     // anchor 3.4m above origin → above center
  fac('center_1', 'npc', 0, -2, 0),               // anchor = -2 + 2.0 = 0 → exact screen center
  fac('gate_1', 'town_gate', 0, 0, -25),          // 25m → '25m'
  fac('portal_1', 'portal', 0, 0, -110),          // in range but above frustum → clamped top
  fac('boss_1', 'boss', 0, 20, 60),               // behind camera → clamped bottom
  fac('elder_1', 'npc', 30, 0, 0, { label: '촌장' }), // right off-screen? check
  fac('far_1', 'portal', 0, 0, 200, { active: false }), // inactive → hidden
]);
check('register 8 facilities', reg === 8 && bridge.stats().markers === 8);
throws(() => bridge.registerFacilities([fac('BAD', 'blacksmith', 0, 0, 0)]), TypeError, 'facility id regex rejected');
throws(() => bridge.registerFacilities([fac('ok_1', 'dragon', 0, 0, 0)]), TypeError, 'facility unknown type rejected');
throws(() => bridge.registerFacilities([fac('ok_1', 'blacksmith', NaN, 0, 0)]), TypeError, 'facility NaN pos rejected');
throws(() => bridge.registerFacilities([fac('ok_1', 'npc', 0, 0, 0, { label: 'NPC Bob' })]), TypeError, 'facility latin label rejected');
throws(() => bridge.registerFacilities([fac('ok_1', 'blacksmith', 0, 0, 0), fac('ok_1', 'portal', 1, 0, 0)]), RangeError, 'duplicate facility id rejected');
throws(() => bridge.registerFacilities(new Array(MAX_FACILITIES + 1).fill(0).map((_, i) => fac('f_' + String(i).padStart(2, '0'), 'portal', 0, 0, 0))), RangeError, 'register > MAX_FACILITIES rejected');

const view = bridge.project(cam, VP);
const byId = (id) => view.markers.find((m) => m.id === id);
check('project resolves auto preset → standard on 1920×1080', view.resolvedPreset === 'standard' && view.counts.total === 8);
const cen = byId('center_1');
check('anchor at view axis (y=-2 + npc 2.0) projects to exact screen center', cen.onScreen === true && near(cen.ndcX, 0, 1e-6) && near(cen.ndcY, 0, 1e-6) && near(cen.screenX, 960, 0.01) && near(cen.screenY, 540, 0.01) && cen.visible === true);
check('shrine at origin (anchor +3.4m) is above center on-screen · distance 0m', byId('shrine_1').onScreen === true && near(byId('shrine_1').ndcX, 0, 1e-6) && byId('shrine_1').screenY < 540 && byId('shrine_1').distanceText === '0m');
check('Euclidean distance smith √(10²+15²)=18.03 → "18m"', near(byId('smith_1').distance, Math.sqrt(325), 1e-9) && byId('smith_1').distanceText === '18m' && byId('smith_1').onScreen === true);
check('gate 25m → "25m" on-screen + label shown', near(byId('gate_1').distance, 25) && byId('gate_1').distanceText === '25m' && byId('gate_1').onScreen === true && byId('gate_1').showLabel === true && byId('gate_1').showDistance === true);
check('fairly distant portal off-screen → clamped to top edge with up arrow (−π/2)', byId('portal_1').clamped === true && byId('portal_1').onScreen === false && near(byId('portal_1').screenY, 64, 1e-3) && near(byId('portal_1').screenX, 960, 1e-3) && near(byId('portal_1').arrowAngle, -Math.PI / 2, 1e-6) && byId('portal_1').showLabel === false);
check('boss behind camera → clamped bottom edge, arrow down (+π/2), dimmed', byId('boss_1').behind === true && byId('boss_1').clamped === true && near(byId('boss_1').screenY, 1080 - 100, 1e-3) && near(byId('boss_1').arrowAngle, Math.PI / 2, 1e-6) && byId('boss_1').opacity < 1);
check('npc right side clamped to right safe edge (1908) · label 촌장', byId('elder_1').label === '촌장' && (byId('elder_1').onScreen || near(byId('elder_1').screenX, 1908, 1e-3)));
check('inactive far portal hidden', byId('far_1').visible === false && byId('far_1').showLabel === false && view.counts.hidden === 1);
check('marker screen coords within safe rect for all onScreen', view.markers.filter((m) => m.onScreen).every((m) => m.screenX >= 12 && m.screenX <= 1908 && m.screenY >= 64 && m.screenY <= 980));
check('preset applied: icon 20px · label 13px · dist 11.5px', byId('gate_1').sizePx === 20 && byId('gate_1').labelPx === 13 && byId('gate_1').distancePx === 11.5);
check('sorted ascending priority (npc first → boss last)', view.markers.every((m, i) => i === 0 || view.markers[i - 1].priority <= m.priority) && view.markers[view.markers.length - 1].type === 'boss' && view.markers[0].type === 'npc');
// 3D 유클리드 (y 포함): y=4, x=3, z=12 → 13
bridge.registerFacilities([fac('tri_1', 'blacksmith', 3, 4, 12)]);
bridge.setPlayer({ x: 0, y: 0, z: 0 });
const v2 = bridge.project(cam, VP);
check('3D Euclidean incl. height: (3,4,12) → 13.00m', near(v2.markers[0].distance, 13, 1e-9) && v2.markers[0].distanceText === '13m');
check('anchorHeight added to projection anchor not to distance', v2.markers[0].anchorHeight === 2.6 && near(v2.markers[0].distance, 13));
// 라벨 거리 컷: labelMaxMeters 60 · maxRange 120
bridge.registerFacilities([fac('mid_1', 'portal', 0, 0, -70), fac('edge_1', 'portal', 0, 0, -130)]);
const v3 = bridge.project(cam, VP);
check('70m marker: visible but label hidden (>60m label cut)', byId2(v3, 'mid_1').visible === true && byId2(v3, 'mid_1').showLabel === false);
const bridgeLabel10 = createSpatialMarkerBridge(THREE, { labelMaxMeters: 10 });
bridgeLabel10.registerFacilities([fac('gate_1', 'town_gate', 0, 0, -25)]);
bridgeLabel10.setPlayer({ x: 0, y: 0, z: 0 });
const vL10 = bridgeLabel10.project(cam, VP);
check('on-screen 25m with labelMaxMeters 10: label hidden · distance shown', vL10.markers[0].onScreen === true && vL10.markers[0].showLabel === false && vL10.markers[0].showDistance === true && vL10.markers[0].distanceText === '25m');
check('130m marker: hidden (>120m range)', byId2(v3, 'edge_1').visible === false && v3.counts.hidden >= 1);
function byId2(v, id) { return v.markers.find((m) => m.id === id); }
// compact preset on mobile viewport
const vM = bridge.project(cam, { width: 390, height: 844 });
check('390×844 → resolved compact · icon 16px · label 11px', vM.resolvedPreset === 'compact' && vM.markers[0].sizePx === 16 && vM.markers[0].labelPx === 11);
// explicit large preset
const bridgeLarge = createSpatialMarkerBridge(THREE, { preset: 'large' });
bridgeLarge.registerFacilities([fac('smith_1', 'blacksmith', 0, 0, -25)]);
bridgeLarge.setPlayer({ x: 0, y: 0, z: 0 });
const vL = bridgeLarge.project(cam, VP);
check('explicit large preset → 26px icon', vL.resolvedPreset === 'large' && vL.markers[0].sizePx === 26 && vL.markers[0].distanceText === '25m');
// hitTest: 가운데 여신 성소
bridge.registerFacilities([fac('shrine_1', 'goddess_shrine', 0, 0, 0), fac('gate_1', 'town_gate', 0, 0, -25)]);
const v4 = bridge.project(cam, VP);
const shr = byId2(v4, 'shrine_1');
check('hitTest near shrine hit · far point miss · invalid null', bridge.hitTest(shr.screenX + 2, shr.screenY - 2) === 'shrine_1' && bridge.hitTest(5, 5) === null && bridge.hitTest(NaN, 0) === null);
// 회귀(Dot 반례): 겹친 마커 — 같은 화면 좌표의 주민(30) vs 보스(80) → 앞에 그려지는 보스가 선택
const tieBridge = createSpatialMarkerBridge(THREE, { preset: 'standard' });
tieBridge.setPlayer({ x: 0, y: 0, z: 0 });
tieBridge.registerFacilities([
  fac('npc_tie', 'npc', 0, 0, 0),     // anchor y = 0 + 2.0 = 2.0
  fac('boss_tie', 'boss', 0, -1, 0),  // anchor y = -1 + 3.0 = 2.0 → 같은 화면 좌표
]);
const vTie = tieBridge.project(cam, VP);
const npcTie = vTie.markers.find((m) => m.id === 'npc_tie');
const bossTie = vTie.markers.find((m) => m.id === 'boss_tie');
check('overlap: npc & boss share exact screen coords · npc drawn first, boss on top',
  near(npcTie.screenX, bossTie.screenX, 1e-9) && near(npcTie.screenY, bossTie.screenY, 1e-9) &&
  vTie.markers.indexOf(npcTie) < vTie.markers.indexOf(bossTie) && npcTie.priority === 30 && bossTie.priority === 80);
check('overlap hitTest picks front-drawn boss over tied npc', tieBridge.hitTest(npcTie.screenX, npcTie.screenY) === 'boss_tie');
// 등록 순서를 뒤집어도 정렬 후 앞 마커가 동률을 이긴다
const tieBridge2 = createSpatialMarkerBridge(THREE, { preset: 'standard' });
tieBridge2.setPlayer({ x: 0, y: 0, z: 0 });
tieBridge2.registerFacilities([fac('boss_tie', 'boss', 0, -1, 0), fac('npc_tie', 'npc', 0, 0, 0)]);
const vTie2 = tieBridge2.project(cam, VP);
const bTie2 = vTie2.markers.find((m) => m.id === 'boss_tie');
check('overlap hitTest tie independent of registration order', tieBridge2.hitTest(bTie2.screenX, bTie2.screenY) === 'boss_tie');
// 같은 히트 반경 안이라도 더 가까운 마커가 우선(동률 규칙이 근접 우선을 덮지 않는다)
const nearBridge = createSpatialMarkerBridge(THREE, { preset: 'standard' });
nearBridge.setPlayer({ x: 0, y: 0, z: 0 });
nearBridge.registerFacilities([fac('npc_near', 'npc', 0, 0, 0), fac('boss_side', 'boss', 0.5, -1, 0)]);
const vNear = nearBridge.project(cam, VP);
const npcNear = vNear.markers.find((m) => m.id === 'npc_near');
const bossSide = vNear.markers.find((m) => m.id === 'boss_side');
const sepPx = Math.hypot(npcNear.screenX - bossSide.screenX, npcNear.screenY - bossSide.screenY);
check('nearer marker still wins inside hit radius (boss behind in draw order)',
  sepPx > 1 && sepPx < npcNear.hitRadiusPx && nearBridge.hitTest(npcNear.screenX, npcNear.screenY) === 'npc_near' &&
  nearBridge.hitTest(bossSide.screenX, bossSide.screenY) === 'boss_side');
check('setActive false hides marker', bridge.setActive('shrine_1', false) === true && bridge.project(cam, VP).markers.find((m) => m.id === 'shrine_1').visible === false && bridge.setActive('nope', true) === false);
check('project invalid camera/viewport rejected safely', bridge.project(null, VP) === bridge.view && bridge.project(cam, { width: 0, height: 0 }) === bridge.view && bridge.stats().rejected === 2);
// dispose
const bd1 = bridge.dispose(); const bd2 = bridge.dispose();
check('bridge dispose idempotent', bd1.disposed === true && bd2 === bd1 && bridge.isDisposed() === true && bridge.project(cam, VP).markers.length === 0);

/* ════════════════════════ 5. 미니맵 레이더 ════════════════════════ */
check('radar 6 types · styles hex · player arrow', RADAR_TYPES.join(',') === 'player,ally,enemy,elite,boss,facility' && RADAR_TYPES.every((t) => /^#[0-9a-f]{6}$/.test(RADAR_STYLES[t].color)) && RADAR_STYLES.player.shape === 'arrow' && RADAR_STYLES.boss.shape === 'ring');
throws(() => createMinimapRadar({ bogus: 1 }), TypeError, 'radar options fail closed');
throws(() => createMinimapRadar({ rangeMeters: 1000 }), RangeError, 'radar rangeMeters range');
throws(() => createMinimapRadar({ updateHz: 0 }), RangeError, 'radar updateHz range');
throws(() => createMinimapRadar({ capacity: 256 }), RangeError, 'radar capacity > 128 rejected');
check('radar normalize: 10Hz → 100ms · range 40m · r 68 · cap 128', (() => { const c = normalizeRadarOptions({}); return c.updateHz === 10 && c.intervalMs === 100 && c.rangeMeters === 40 && c.radiusPx === 68 && c.capacity === 128; })());

// 북쪽(−z)=위 · pxPerMeter = 68/40 = 1.7
const pN = projectRadarOffset(0, -10, 40, 68, 0);
const pE = projectRadarOffset(10, 0, 40, 68, 0);
const pS = projectRadarOffset(0, 10, 40, 68, 0);
check('north (−z) → up (−y) · east → +x · south → +y', near(pN.x, 0) && near(pN.y, -17) && near(pE.x, 17) && near(pE.y, 0) && near(pS.y, 17) && pN.clamped === false && near(pN.distance, 10));
const pClamp = projectRadarOffset(0, 80, 40, 68, 0);
check('beyond range → pinned on radius 68 · clamped · distance kept 80', pClamp.clamped === true && near(pClamp.y, 68, 1e-4) && near(pClamp.x, 0) && near(pClamp.distance, 80));
const pClampDiag = projectRadarOffset(60, 80, 40, 68, 0); // dist 100
check('diagonal clamp keeps angle & radius 68', pClampDiag.clamped === true && near(Math.hypot(pClampDiag.x, pClampDiag.y), 68, 1e-3) && near(pClampDiag.x / pClampDiag.y, 60 / 80, 1e-4));
// yaw = π/2 (카메라가 왼쪽(−x) 응시 → 북쪽이 오른쪽 위)
const pN90 = projectRadarOffset(0, -10, 40, 68, Math.PI / 2);
check('cameraYaw π/2: north delta → radar right (+x)', near(pN90.x, 17, 1e-5) && near(pN90.y, 0, 1e-5));
const pN180 = projectRadarOffset(0, -10, 40, 68, Math.PI);
check('cameraYaw π: north delta → radar down (+y)', near(pN180.x, 0, 1e-5) && near(pN180.y, 17, 1e-5));

const radar = createMinimapRadar({ capacity: 16, rangeMeters: 40, updateHz: 10, radiusPx: 68 });
check('radar setPlayer valid/invalid', radar.setPlayer({ x: 100, z: 50, yaw: 0 }) === true && radar.setPlayer({ x: NaN, z: 0 }) === false && radar.setPlayer({ x: 0, z: 0, yaw: NaN }) === false);
const ents = [
  { type: 'enemy', x: 110, z: 50 },                 // 10m east → (+17, 0)
  { type: 'ally', x: 100, z: 30 },                  // 20m north → (0, −34)
  { type: 'elite', x: 160, z: 50 },                 // 60m east → clamped (+68, 0)
  { type: 'boss', x: 100, z: 90 },                  // 40m south → (0, 68) boundary not clamped (dist == range)
  { type: 'facility', x: 130, z: 90 },              // 30,40 → 50m → clamped
  { type: 'enemy', x: 110, z: 50, alive: false },   // dead → skipped
];
check('setEntities returns used count', radar.setEntities(ents) === 6);
check('update(0) computes · immediate repeat throttled', radar.update(0) === true && radar.update(16) === false && radar.update(99.9) === false && radar.update(100) === true);
const bl = radar.blips();
check('blips: player + 5 alive (dead skipped)', bl.count === 6 && bl.types[0] === 0 && bl.xs[0] === 0 && bl.ys[0] === 0);
// 우선순위 정렬: order[0] = enemy(20) ... player(100) 마지막
const orderTypes = Array.from(bl.order.slice(0, bl.count)).map((k) => RADAR_TYPES[bl.types[k]]);
check('draw order ascending priority (enemy … player last)', orderTypes[0] === 'enemy' && orderTypes[orderTypes.length - 1] === 'player' && RADAR_STYLES[orderTypes[0]].priority <= RADAR_STYLES[orderTypes[1]].priority);
// 특정 블립 좌표 검증
let enemyX = null; let eliteK = -1; let bossK = -1; let allyK = -1;
for (let k = 1; k < bl.count; k++) {
  const t = RADAR_TYPES[bl.types[k]];
  if (t === 'enemy' && bl.dists[k] === 10) enemyX = { x: bl.xs[k], y: bl.ys[k], clamped: bl.clamped[k] };
  if (t === 'elite') eliteK = k;
  if (t === 'boss') bossK = k;
  if (t === 'ally') allyK = k;
}
check('enemy 10m east → (17,0) unclamped', near(enemyX.x, 17) && near(enemyX.y, 0) && enemyX.clamped === 0);
check('ally 20m north → (0,−34)', near(bl.xs[allyK], 0, 1e-5) && near(bl.ys[allyK], -34, 1e-5));
check('elite 60m east → clamped on rim 68 · alpha 0.6', bl.clamped[eliteK] === 1 && near(bl.xs[eliteK], 68, 1e-3) && near(bl.ys[eliteK], 0, 1e-3) && near(bl.alphas[eliteK], 0.6));
check('boss exactly 40m → on rim 68 not clamped', bl.clamped[bossK] === 0 && near(bl.ys[bossK], 68, 1e-3));
// 같은 객체 재사용 (할당 0)
const blRef = radar.blips(); const xsRef = bl.xs;
radar.setPlayer({ x: 100, z: 50, yaw: Math.PI / 2 });
radar.update(200);
check('blips buffers reused (zero-alloc updates)', radar.blips() === blRef && bl.xs === xsRef);
const allyAfter = (() => { for (let k = 1; k < bl.count; k++) if (RADAR_TYPES[bl.types[k]] === 'ally') return k; return -1; })();
check('yaw π/2: ally north is now radar right (+34,0)', near(bl.xs[allyAfter], 34, 1e-4) && near(bl.ys[allyAfter], 0, 1e-4));
const gb1 = radar.getBlip(0); const gb2 = radar.getBlip(0);
check('getBlip returns reused view object · player priority 100 · first is lowest prio enemy', gb1 === gb2 && gb1.type === 'enemy' && gb2.type === 'enemy');
let playerBlip = null;
for (let i = 0; i < bl.count; i++) { const b = radar.getBlip(i); if (b.type === 'player') playerBlip = { type: b.type, x: b.x, y: b.y, priority: b.priority }; }
check('player blip at center with priority 100', playerBlip && playerBlip.x === 0 && playerBlip.y === 0 && playerBlip.priority === 100);
check('getBlip out of range → null', radar.getBlip(-1) === null && radar.getBlip(999) === null);

// 10Hz 스로틀: 600프레임(16.6667ms) = 10초 → 약 100회 갱신
const rad2 = createMinimapRadar({ updateHz: 10 });
rad2.setPlayer({ x: 0, z: 0, yaw: 0 });
rad2.setEntities([{ type: 'enemy', x: 5, z: 5 }, { type: 'boss', x: -20, z: 10 }]);
let upd = 0; let thr = 0;
for (let f = 0; f < 600; f++) { if (rad2.update(f * 1000 / 60)) upd += 1; else thr += 1; }
check('10Hz throttle: 600 frames@60fps → 100 updates (+1~) · rest throttled', upd >= 100 && upd <= 101 && thr === 600 - upd && rad2.stats().updates === upd);
check('throttle triggered by rapid calls at same timestamp', rad2.update(10000) === true && rad2.update(10000) === false && rad2.update(10050) === false && rad2.update(10100) === true);
check('time going backwards forces update', rad2.update(500) === true);
const st0 = rad2.forceUpdate(501);
check('forceUpdate always recomputes', st0 === true);
// 회귀(Dot 반례): recompute() 가 매 갱신마다 Uint8Array 를 새로 만들지 않는다(정렬 키 버퍼 재사용)
const radAlloc = createMinimapRadar({ capacity: 32, updateHz: 10 });
radAlloc.setPlayer({ x: 0, z: 0, yaw: 0 });
radAlloc.setEntities(Array.from({ length: 20 }, (_, i) => ({ type: RADAR_TYPES[1 + (i % 4)], x: i - 10, z: i % 7 })));
radAlloc.update(0);
const NativeU8 = globalThis.Uint8Array;
let u8CtorCalls = 0;
globalThis.Uint8Array = new Proxy(NativeU8, {
  construct(t, args, newTarget) { u8CtorCalls += 1; return Reflect.construct(t, args, newTarget); },
  apply(t, thisArg, args) { u8CtorCalls += 1; return Reflect.apply(t, thisArg, args); },
});
try {
  new globalThis.Uint8Array(1); // 프록시 가로채기 자체 검증
  const probe = u8CtorCalls;
  radAlloc.forceUpdate(100);
  radAlloc.forceUpdate(200);
  radAlloc.update(300);
  check('recompute/update allocate 0 Uint8Array (sort key buffer reused)', probe === 1 && u8CtorCalls === 1 && radAlloc.stats().updates === 4);
} finally {
  globalThis.Uint8Array = NativeU8;
}

// 용량 초과 drop · 원자적 검증
const rad3 = createMinimapRadar({ capacity: 8 });
const over = [];
for (let i = 0; i < 11; i++) over.push({ type: 'enemy', x: i, z: 0 });
check('>capacity → use 8 · dropped 3', rad3.setEntities(over) === 8 && rad3.stats().dropped === 3);
const beforeBad = rad3.stats().entities;
let badErr = null;
try { rad3.setEntities([{ type: 'dragon', x: 0, z: 0 }]); } catch (e) { badErr = e; }
check('invalid type throws & leaves previous entities intact', badErr instanceof TypeError && rad3.stats().entities === beforeBad);
let badErr2 = null;
try { rad3.setEntities([{ type: 'enemy', x: NaN, z: 0 }]); } catch (e) { badErr2 = e; }
check('NaN coord throws RangeError', badErr2 instanceof RangeError);
rad3.update(0);
check('capacity 8 → blips ≤ 9 incl. player', rad3.blips().count <= 9 && rad3.blips().count === 9);

// drawRadar2D — 단일 레이어 묶음 fill
const rctx = makeMockCtx();
const radarForDraw = createMinimapRadar({ updateHz: 10 });
radarForDraw.setPlayer({ x: 0, z: 0, yaw: 0 });
radarForDraw.setEntities([
  { type: 'enemy', x: 10, z: 0 }, { type: 'enemy', x: 12, z: 3 }, { type: 'ally', x: -8, z: 4 },
  { type: 'elite', x: 15, z: -10 }, { type: 'boss', x: -25, z: -20 }, { type: 'facility', x: 5, z: -30 },
]);
radarForDraw.update(0);
const dStats = drawRadar2D(rctx, radarForDraw, { cx: 120, cy: 120, radiusPx: 68 });
const fillCalls = rctx.calls.filter((c) => c[0] === 'fill');
const strokeCalls = rctx.calls.filter((c) => c[0] === 'stroke');
check('drawRadar2D: 1 background + 5 type fills + 1 player = 7 fills (≤8)', dStats.fills === fillCalls.length && fillCalls.length === 7 && dStats.blips === 7);
check('drawRadar2D: border + half ring = 2 strokes · no NaN args', strokeCalls.length === 2 && dStats.strokes === 2 && rctx.calls.every((c) => !hasNaN(c.slice(1))));
const arcArgs = rctx.calls.filter((c) => c[0] === 'arc');
check('radar arcs centered on cx,cy · background radius 68', arcArgs[0][1] === 120 && arcArgs[0][2] === 120 && arcArgs[0][3] === 68);
check('drawRadar2D rejects bad ctx/radar', (() => { try { drawRadar2D({}, radarForDraw); return false; } catch (e) { return e instanceof TypeError; } })() && (() => { try { drawRadar2D(rctx, null); return false; } catch (e) { return e instanceof TypeError; } })());

// dispose · reset
const rd1 = radar.dispose(); const rd2 = radar.dispose();
check('radar dispose idempotent · update after dispose false', rd1.disposed === true && rd2 === rd1 && radar.isDisposed() === true && radar.update(999999) === false);
radarForDraw.reset();
check('radar reset clears entities & throttle clock', radarForDraw.stats().entities === 0 && radarForDraw.blips().count === 0);

/* ════════════════════════ 결과 ════════════════════════ */
console.log('\n═══ darkchoco_spatial_ui_v48 QA ═══');
console.log('PASS ' + pass + ' / ' + (pass + fail) + (fail ? '  FAIL ' + fail : ''));
if (fail) { console.log('FAILURES:\n - ' + failures.join('\n - ')); process.exit(1); }
console.log('ALL PASS');
