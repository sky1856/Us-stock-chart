// test_darkchoco_water_v47.js — 《다크 솔트》 다크초코 3D 엔진 v4.7 「실사 GLSL 물 셰이더」 단위 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_water_v47.js
//
// 실제 THREE 대신 생성 자원 추적 Fake THREE 를 주입해
//  · 셰이더 소스(2방향 스크롤 잔물결·해석적 값노이즈 기울기·프레넬·Beer-Lambert 흡수·포말·젖은 테두리·횃불 4개·r147 톤맵/인코딩)
//  · 프리셋 3종(puddle·stream·harbor) 파라미터 유효 범위·서로 다른 방향/속도/주파수
//  · 깊이장 sampleWaterEdge/Depth (물가 0 → 중심 1 · 결정론)
//  · 옵션 fail-closed 검증(알 수 없는 키·범위·타입·lights 상한)
//  · 지오메트리 정점/인덱스/aDepth · 유니폼 대응 · update 무효 입력 무시 · setLights · dispose 정확히 1회(멱등)
// 을 검증한다. 브라우저 WebGL2 실렌더·픽셀 비교는 qa/smoke_darkchoco_water_v47.py 담당.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import W47, {
  MODULE_ID, MODULE_VERSION, WATER_PRESET_KEYS, WATER_PRESETS, DEFAULT_WATER_PRESET,
  SIZE_RANGE, SEGMENTS_RANGE, SEED_RANGE, MAX_LIGHTS, LIGHT_INTENSITY_RANGE, OPACITY_RANGE,
  SHADER_SOURCES, sampleWaterEdge, sampleWaterDepth, normalizeWaterOptions, createRealisticWater,
} from '../src/dungeon/darkchoco_water_v47.js';

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log('FAIL: ' + name); }
}
function throwsType(fn, ctor, name) {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  check(name, err !== null && (ctor ? err instanceof ctor : true));
}
const near = (a, b, eps = 1e-4) => Math.abs(a - b) <= eps;
const luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const dot2 = (a, b) => a[0] * b[0] + a[1] * b[1];
const norm2 = (a) => Math.hypot(a[0], a[1]);
const allFinite = (arr) => { for (let i = 0; i < arr.length; i += 1) if (!Number.isFinite(arr[i])) return false; return true; };

/* ════════════════ Fake THREE (생성 자원 추적) ════════════════ */
const created = { geo: [], mat: [], mesh: [] };

class Vec3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
class Obj {
  constructor() {
    this.children = []; this.position = new Vec3(); this.rotation = { x: 0, y: 0, z: 0 };
    this.name = ''; this.userData = {}; this.visible = true; this.frustumCulled = true; this.renderOrder = 0;
  }
  add(o) { this.children.push(o); return this; }
  remove(o) { const i = this.children.indexOf(o); if (i >= 0) this.children.splice(i, 1); return this; }
  clear() { this.children.length = 0; return this; }
  traverse(fn) { fn(this); for (const ch of this.children) { if (ch && ch.traverse) ch.traverse(fn); else fn(ch); } }
}
class Group extends Obj { constructor() { super(); this.isGroup = true; } }
class Mesh extends Obj {
  constructor(geo, mat) { super(); this.isMesh = true; this.geometry = geo; this.material = mat; created.mesh.push(this); }
}
class Res {
  constructor(kind) { this.kind = kind; this.disposeCount = 0; }
  dispose() { this.disposeCount += 1; }
}
class BufferGeometry extends Res {
  constructor() { super('geo'); this.attributes = {}; this.index = null; this.userData = {}; created.geo.push(this); }
  setAttribute(name, attr) { this.attributes[name] = attr; return this; }
  setIndex(idx) { this.index = idx; return this; }
}
class BufferAttribute {
  constructor(array, itemSize) {
    this.array = array; this.itemSize = itemSize; this.count = array.length / itemSize; this.needsUpdate = false;
  }
}
class ShaderMaterial extends Res {
  constructor(params) {
    super('mat'); Object.assign(this, params || {}); this.type = 'ShaderMaterial'; this.isShaderMaterial = true;
    created.mat.push(this);
  }
}

function makeFakeTHREE() {
  return {
    Group, Mesh, BufferGeometry, BufferAttribute, ShaderMaterial, Vector3: Vec3,
    NormalBlending: 1, DoubleSide: 2, FrontSide: 0, BackSide: 1, AdditiveBlending: 2,
  };
}
const THREE = makeFakeTHREE();

/* ════════════════ 1. 정적 규율 · 모듈 규격 ════════════════ */
const src = readFileSync(new URL('../src/dungeon/darkchoco_water_v47.js', import.meta.url), 'utf8');
check('no Math.random', !/Math\.random\s*\(/.test(src));
check('no ES import (THREE 주입식 독립 모듈)', !/^\s*import\s/m.test(src));
check('no window/document/eval/new Function', !/\bwindow\./.test(src) && !/\bdocument\./.test(src) && !/\beval\s*\(/.test(src) && !/new Function\s*\(/.test(src));
check('module id/version', MODULE_ID === 'darkchoco_water_v47' && MODULE_VERSION === '47.0.0');
check('default export carries builders',
  W47 && W47.createRealisticWater === createRealisticWater && W47.WATER_PRESETS === WATER_PRESETS
  && W47.sampleWaterDepth === sampleWaterDepth && W47.normalizeWaterOptions === normalizeWaterOptions);

/* ════════════════ 2. 셰이더 소스 특성 (2방향 스크롤 · 프레넬 · 흡수 · 포말 · 젖은 테두리 · r147) ════════════════ */
const VS = SHADER_SOURCES.vertex;
const FS = SHADER_SOURCES.fragment;
check('vertex: aDepth attribute · varying vWorldPos/vDepth', /attribute float aDepth/.test(VS) && /varying vec3 vWorldPos/.test(VS) && /varying float vDepth/.test(VS));
check('vertex: depth-weighted bobbing (pin at shore)', /transformed\.y \+= bob \* uVertex\.x \* d \* d/.test(VS) && /modelMatrix \* vec4/.test(VS));
check('fragment: 2 wave layers called with separate uniforms', /waveLayerGrad\(p, uWaveADir, uWaveAParams\.x, uWaveAParams\.y, uWaveAParams\.z, uWaveAStretch, uWaveAParams\.w/.test(FS)
  && /waveLayerGrad\(p, uWaveBDir, uWaveBParams\.x, uWaveBParams\.y, uWaveBParams\.z, uWaveBStretch, uWaveBParams\.w/.test(FS));
check('fragment: analytic value-noise gradient (vnoiseD)', /vec3 vnoiseD\(vec2 p\)/.test(FS) && /\(k1 \+ k4 \* u\.y\) \* du\.x/.test(FS));
check('fragment: scrolling coordinate (s -= time * speed * freq)', /q \* freq \* stretch - vec2\(uTime \* speed \* freq, 0\.0\)/.test(FS));
check('fragment: swell term present', /uSwellAmp/.test(FS) && /cos\(ph\)/.test(FS));
check('fragment: fresnel pow(1-ndv)', /uFresnel\.x \+ \(1\.0 - uFresnel\.x\) \* pow\(1\.0 - ndv, uFresnel\.z\)/.test(FS) && /reflect\(-V, N\)/.test(FS));
check('fragment: beer-lambert absorption exp(-k*d)', /1\.0 - exp\(-uBodyParams\.x \* d\)/.test(FS) && /mix\(uShallowColor, uDeepColor, absorb\)/.test(FS));
check('fragment: sky reflection + sun specular/sparkle', /skyColor\(R\)/.test(FS) && /uSunParams\.y\) \* uSunParams\.x \* spark/.test(FS) && /uSparkleParams/.test(FS));
check('fragment: torch mirror reflection (4 inputs)', (FS.match(/addTorch\(uTorchPos\[/g) || []).length === 4 && /pow\(sd, uTorchParams\.z\)/.test(FS));
check('fragment: shoreline foam band', /uFoamParams\.y \+ lap/.test(FS) && /fbm3\(foamP\)/.test(FS) && /foamMix/.test(FS));
check('fragment: wet rim uses wetStart/wetColor', /smoothstep\(uFoamParams2\.z, min\(1\.0, uFoamParams2\.z \+ 0\.035\), shoreW\)/.test(FS) && /uWetColor/.test(FS));
check('fragment: discard outside depth field + edge feather', /if \(d <= 0\.0006\) discard;/.test(FS) && /smoothstep\(0\.0, 0\.012, d\)/.test(FS));
check('fragment: r147 tonemapping + encodings include', /#include <tonemapping_fragment>/.test(FS) && /#include <encodings_fragment>/.test(FS));
check('fragment: zero external texture sampler', !/sampler2D|texture2D|textureCube/.test(FS + VS));
check('fragment: no derivative extension dependency', !/dFdx|dFdy|fwidth/.test(FS));
check('fragment: no smoothstep reversed edges pattern risk (static spot-check)', !/smoothstep\(0\.35, 0\.0/.test(FS));

/* ════════════════ 3. 프리셋 3종 규격 ════════════════ */
check('preset keys exact', JSON.stringify(WATER_PRESET_KEYS) === JSON.stringify(['puddle', 'stream', 'harbor']));
check('default preset is stream', DEFAULT_WATER_PRESET === 'stream');
check('presets frozen', Object.isFrozen(WATER_PRESETS) && WATER_PRESET_KEYS.every((k) => Object.isFrozen(WATER_PRESETS[k])));

const REQUIRED_KEYS = ['ko', 'defaultWidth', 'defaultLength', 'segX', 'segZ', 'defaultSeed', 'depthShape', 'shoreFrac',
  'shallowColor', 'deepColor', 'absorption', 'alphaShallow', 'alphaDeep', 'fresnelBias', 'fresnelStrength', 'fresnelPower',
  'skyZenith', 'skyHorizon', 'skyGround', 'envIntensity', 'sunDir', 'sunColor', 'sunSpec', 'sunShininess', 'sunReflect',
  'waves', 'swell', 'flowDir', 'normalStrength', 'sparkle', 'sparkleScale', 'foamColor', 'foamStrength', 'foamStart',
  'foamEnd', 'foamPulse', 'foamScale', 'foamSpeed', 'wetStart', 'wetColor', 'wetStrength', 'depthWobble',
  'vertexAmp', 'vertexFreq', 'vertexSpeed', 'torchFalloff', 'torchSpec', 'torchReflect', 'torchSpecExp'];

for (const key of WATER_PRESET_KEYS) {
  const P = WATER_PRESETS[key];
  check(key + ': required keys present', REQUIRED_KEYS.every((k) => P[k] !== undefined));
  check(key + ': width/length/segments valid', P.defaultWidth >= SIZE_RANGE[0] && P.defaultWidth <= SIZE_RANGE[1]
    && P.defaultLength >= SIZE_RANGE[0] && P.defaultLength <= SIZE_RANGE[1]
    && Number.isInteger(P.segX) && P.segX >= SEGMENTS_RANGE[0] && P.segX <= SEGMENTS_RANGE[1]
    && Number.isInteger(P.segZ) && P.segZ >= SEGMENTS_RANGE[0] && P.segZ <= SEGMENTS_RANGE[1]);
  check(key + ': absorption 0.5~8', P.absorption >= 0.5 && P.absorption <= 8);
  check(key + ': alphaShallow < alphaDeep (shallow translucent, deep opaque)', P.alphaShallow >= 0 && P.alphaShallow < P.alphaDeep && P.alphaDeep <= 1);
  check(key + ': colors are linear rgb 0..1 (shallow/deep/sky/foam/wet/sun)',
    [P.shallowColor, P.deepColor, P.skyZenith, P.skyHorizon, P.skyGround, P.foamColor, P.wetColor, P.sunColor]
      .every((c) => Array.isArray(c) && c.length === 3 && c.every((v) => v >= 0 && v <= 1)));
  check(key + ': shallow lighter than deep (absorption deepens)', luma(P.shallowColor) > luma(P.deepColor));
  check(key + ': sky horizon lighter than zenith', luma(P.skyHorizon) > luma(P.skyZenith));
  check(key + ': fresnel bias/strength/power in range', P.fresnelBias >= 0.01 && P.fresnelBias <= 0.3
    && P.fresnelStrength >= 0.5 && P.fresnelStrength <= 3 && P.fresnelPower >= 1.5 && P.fresnelPower <= 6);
  check(key + ': sunDir unit-ish', near(Math.hypot(P.sunDir[0], P.sunDir[1], P.sunDir[2]), 1, 1e-3));
  check(key + ': two wave layers with valid specs', Array.isArray(P.waves) && P.waves.length === 2
    && P.waves.every((w) => Number.isFinite(w.dirDeg) && w.freq >= 0.2 && w.freq <= 9 && w.speed >= 0 && w.speed <= 5
      && w.amp > 0 && w.amp <= 0.5 && Array.isArray(w.stretch) && w.stretch.length === 2 && w.stretch.every((s) => s > 0.2 && s < 3)
      && w.octaveMix >= 0 && w.octaveMix <= 1));
  const dirA = [Math.sin(P.waves[0].dirDeg * Math.PI / 180), Math.cos(P.waves[0].dirDeg * Math.PI / 180)];
  const dirB = [Math.sin(P.waves[1].dirDeg * Math.PI / 180), Math.cos(P.waves[1].dirDeg * Math.PI / 180)];
  check(key + ': wave dirs are unit', near(norm2(dirA), 1, 1e-9) && near(norm2(dirB), 1, 1e-9));
  check(key + ': wave A/B directions differ (dot < 0.98)', Math.abs(dot2(dirA, dirB)) < 0.98);
  check(key + ': wave A/B speeds differ', Math.abs(P.waves[0].speed - P.waves[1].speed) > 0.05);
  check(key + ': wave A/B frequencies differ', Math.abs(P.waves[0].freq - P.waves[1].freq) > 0.2);
  check(key + ': foam band ordered start<end<=wetStart<1', P.foamStart > 0.4 && P.foamStart < P.foamEnd
    && P.foamEnd <= P.wetStart && P.wetStart < 1 && P.foamPulse > 0 && P.foamStrength > 0);
  check(key + ': flowDir unit', near(Math.hypot(P.flowDir[0], P.flowDir[1]), 1, 1e-3));
  check(key + ': sparkle scale > 0', P.sparkleScale > 0 && P.sparkle >= 0 && P.sparkle <= 1);
  check(key + ': vertexAmp >= 0 · torch params valid', P.vertexAmp >= 0 && P.torchFalloff > 0 && P.torchSpecExp > 4 && P.torchSpec > 0 && P.torchReflect >= 0);
}
// 프리셋 간 차별화
check('harbor wave amp > stream > puddle', WATER_PRESETS.harbor.waves[0].amp > WATER_PRESETS.stream.waves[0].amp
  && WATER_PRESETS.stream.waves[0].amp > WATER_PRESETS.puddle.waves[0].amp);
check('harbor has swell; puddle/stream no swell', WATER_PRESETS.harbor.swell.amp > 0.05 && WATER_PRESETS.puddle.swell.amp === 0 && WATER_PRESETS.stream.swell.amp === 0);
check('puddle is flat (vertexAmp 0) & calm (speed < stream)', WATER_PRESETS.puddle.vertexAmp === 0
  && WATER_PRESETS.puddle.waves[0].speed < WATER_PRESETS.stream.waves[0].speed);
check('puddle fresnelStrength > harbor (mirror puddle)', WATER_PRESETS.puddle.fresnelStrength > WATER_PRESETS.harbor.fresnelStrength);
check('harbor default size largest', WATER_PRESETS.harbor.defaultWidth > WATER_PRESETS.stream.defaultWidth
  && WATER_PRESETS.harbor.defaultWidth > WATER_PRESETS.puddle.defaultWidth);
check('presets have distinct deep colors', luma(WATER_PRESETS.puddle.deepColor) !== luma(WATER_PRESETS.stream.deepColor)
  && luma(WATER_PRESETS.stream.deepColor) !== luma(WATER_PRESETS.harbor.deepColor));

/* ════════════════ 4. 깊이장 sampleWaterEdge / sampleWaterDepth ════════════════ */
throwsType(() => sampleWaterDepth('ocean', 0.5, 0.5), RangeError, 'sampleWaterDepth unknown preset → RangeError');
throwsType(() => sampleWaterEdge('__proto__', 0.5, 0.5), RangeError, 'sampleWaterEdge prototype key → RangeError');
for (const key of WATER_PRESET_KEYS) {
  const sd = WATER_PRESETS[key].defaultSeed;
  const c = sampleWaterDepth(key, 0.5, 0.5, sd);
  const c2 = sampleWaterDepth(key, 0.5, 0.5, sd);
  check(key + ': center depth >= 0.75', c >= 0.75 && c <= 1);
  check(key + ': deterministic', c === c2);
  check(key + ': depth bounded 0..1 across grid', (() => {
    for (let j = 0; j <= 20; j += 1) for (let i = 0; i <= 20; i += 1) {
      const d = sampleWaterDepth(key, i / 20, j / 20, 4701);
      if (!(d >= 0 && d <= 1)) return false;
    }
    return true;
  })());
  if (key === 'harbor') {
    check(key + ': border is dry along quay edge (v=0)', sampleWaterDepth(key, 0, 0, 0) === 0 && sampleWaterDepth(key, 1, 0, 0) === 0 && sampleWaterDepth(key, 0.5, 0.02, 0) === 0);
  } else {
    check(key + ': border is dry (depth 0 at corner)', sampleWaterDepth(key, 0, 0, 0) === 0 && sampleWaterDepth(key, 1, 1, 0) === 0);
  }
}
check('puddle: edge negative outside blob', sampleWaterEdge('puddle', 0.01, 0.01, 4701) < 0 && sampleWaterEdge('puddle', 0.5, 0.5, 4701) > 0);
check('puddle: depth rises toward center', sampleWaterDepth('puddle', 0.5, 0.5, 4701) > sampleWaterDepth('puddle', 0.25, 0.5, 4701));
check('stream: depth rises from bank to centerline', sampleWaterDepth('stream', 0.1, 0.5, 4702) === 0
  && sampleWaterDepth('stream', 0.3, 0.5, 4702) > 0.2
  && sampleWaterDepth('stream', 0.3, 0.5, 4702) < sampleWaterDepth('stream', 0.5, 0.5, 4702)
  && sampleWaterDepth('stream', 0.5, 0.5, 4702) > 0.75);
check('stream: bank curves with z (asymmetric edge at different v)',
  sampleWaterEdge('stream', 0.5, 0.2, 4702) !== sampleWaterEdge('stream', 0.5, 0.8, 4702));
check('harbor: dry at quay edge v=0, deep at v=0.5', sampleWaterDepth('harbor', 0.5, 0.0, 4703) === 0
  && sampleWaterDepth('harbor', 0.5, 0.5, 4703) >= 0.99 && sampleWaterDepth('harbor', 0.5, 0.1, 4703) > sampleWaterDepth('harbor', 0.5, 0.06, 4703));

/* ════════════════ 5. normalizeWaterOptions fail-closed ════════════════ */
const d0 = normalizeWaterOptions();
check('defaults: stream preset & preset sizes', d0.preset === 'stream' && d0.width === 6.2 && d0.length === 28.0
  && d0.segmentsX === 40 && d0.segmentsZ === 120 && d0.seed === 4702);
check('defaults: zeroed transform, no lights, opacity 1', JSON.stringify(d0.position) === '[0,0,0]' && d0.rotationY === 0
  && Array.isArray(d0.lights) && d0.lights.length === 0 && d0.opacity === 1 && d0.sunDir === null && d0.sunColor === null);
const dp = normalizeWaterOptions({ preset: 'puddle' });
check('puddle preset defaults', dp.preset === 'puddle' && dp.width === 4.6 && dp.length === 3.8 && dp.segmentsX === 56 && dp.segmentsZ === 48 && dp.seed === 4701);
const dh = normalizeWaterOptions({ preset: 'harbor' });
check('harbor preset defaults', dh.preset === 'harbor' && dh.width === 34 && dh.length === 24 && dh.segmentsX === 76 && dh.segmentsZ === 56 && dh.seed === 4703);

throwsType(() => normalizeWaterOptions(null), TypeError, 'null opts → TypeError');
throwsType(() => normalizeWaterOptions([]), TypeError, 'array opts → TypeError');
throwsType(() => normalizeWaterOptions('stream'), TypeError, 'string opts → TypeError');
throwsType(() => normalizeWaterOptions({ bogus: 1 }), TypeError, 'unknown option → TypeError');
throwsType(() => normalizeWaterOptions({ preset: 'ocean' }), RangeError, 'unknown preset → RangeError');
throwsType(() => normalizeWaterOptions({ preset: 3 }), RangeError, 'non-string preset → RangeError');
throwsType(() => normalizeWaterOptions({ preset: '__proto__' }), RangeError, 'prototype preset key → RangeError');
throwsType(() => normalizeWaterOptions({ width: NaN }), RangeError, 'width NaN → RangeError');
throwsType(() => normalizeWaterOptions({ width: 0.1 }), RangeError, 'width min → RangeError');
throwsType(() => normalizeWaterOptions({ width: 250 }), RangeError, 'width max → RangeError');
throwsType(() => normalizeWaterOptions({ width: '5' }), RangeError, 'width string → RangeError');
throwsType(() => normalizeWaterOptions({ length: Infinity }), RangeError, 'length Infinity → RangeError');
throwsType(() => normalizeWaterOptions({ segmentsX: 7 }), RangeError, 'segmentsX min → RangeError');
throwsType(() => normalizeWaterOptions({ segmentsZ: 201 }), RangeError, 'segmentsZ max → RangeError');
throwsType(() => normalizeWaterOptions({ segmentsX: 12.5 }), RangeError, 'segmentsX non-integer → RangeError');
throwsType(() => normalizeWaterOptions({ seed: -1 }), RangeError, 'seed negative → RangeError');
throwsType(() => normalizeWaterOptions({ seed: 4294967296 }), RangeError, 'seed too large → RangeError');
throwsType(() => normalizeWaterOptions({ seed: 1.5 }), RangeError, 'seed non-integer → RangeError');
throwsType(() => normalizeWaterOptions({ position: [1, 2] }), TypeError, 'position length 2 → TypeError');
throwsType(() => normalizeWaterOptions({ position: ['a', 0, 0] }), TypeError, 'position non-number → TypeError');
throwsType(() => normalizeWaterOptions({ rotationY: NaN }), RangeError, 'rotationY NaN → RangeError');
throwsType(() => normalizeWaterOptions({ opacity: 1.5 }), RangeError, 'opacity > 1 → RangeError');
throwsType(() => normalizeWaterOptions({ opacity: -0.1 }), RangeError, 'opacity < 0 → RangeError');
throwsType(() => normalizeWaterOptions({ lights: 'x' }), TypeError, 'lights non-array → TypeError');
throwsType(() => normalizeWaterOptions({ lights: Array.from({ length: 5 }, () => ({ pos: [0, 0, 0] })) }), RangeError, 'lights > 4 → RangeError');
throwsType(() => normalizeWaterOptions({ lights: [null] }), TypeError, 'lights null entry → TypeError');
throwsType(() => normalizeWaterOptions({ lights: [{ color: '#ffffff' }] }), TypeError, 'lights missing pos → TypeError');
throwsType(() => normalizeWaterOptions({ lights: [{ pos: [0, 0, 0], extra: 1 }] }), TypeError, 'lights unknown key → TypeError');
throwsType(() => normalizeWaterOptions({ lights: [{ pos: [0, 0, 0], color: 'red' }] }), TypeError, 'lights bad color → TypeError');
throwsType(() => normalizeWaterOptions({ lights: [{ pos: [0, 0, 0], color: '#fff' }] }), TypeError, 'lights short hex → TypeError');
throwsType(() => normalizeWaterOptions({ lights: [{ pos: [0, 0, 0], intensity: 9 }] }), RangeError, 'lights intensity > 8 → RangeError');
throwsType(() => normalizeWaterOptions({ lights: [{ pos: [0, 0, 0], intensity: NaN }] }), RangeError, 'lights intensity NaN → RangeError');
throwsType(() => normalizeWaterOptions({ sunDir: [0, 0, 0] }), RangeError, 'sunDir zero vector → RangeError');
throwsType(() => normalizeWaterOptions({ sunDir: [0, 1] }), TypeError, 'sunDir wrong length → TypeError');
throwsType(() => normalizeWaterOptions({ sunColor: 'blue' }), TypeError, 'sunColor bad hex → TypeError');
throwsType(() => normalizeWaterOptions({ sunColor: [1, 2] }), TypeError, 'sunColor wrong length → TypeError');

const okOpts = normalizeWaterOptions({
  preset: 'harbor', width: 20, length: 18, segmentsX: 48, segmentsZ: 40, seed: 0,
  position: [1, 0.02, -3], rotationY: 1.57, opacity: 0.9,
  sunDir: [0, 2, 0], sunColor: '#ffddaa',
  lights: [{ pos: [1, 2, 3], color: '#ffb066' }, { pos: [-2, 1, 0], color: '#ffffff', intensity: 2 }],
});
check('valid options normalize', okOpts.preset === 'harbor' && okOpts.width === 20 && okOpts.seed === 0
  && JSON.stringify(okOpts.position) === '[1,0.02,-3]' && okOpts.opacity === 0.9);
check('sunDir normalized to unit', near(okOpts.sunDir[0], 0, 1e-9) && near(okOpts.sunDir[1], 1, 1e-9) && near(okOpts.sunDir[2], 0, 1e-9));
check('sunColor hex → linear', near(okOpts.sunColor[0], 1, 1e-3) && okOpts.sunColor[1] > 0.5 && okOpts.sunColor[2] < 0.6);
check('lights normalized (default color #ffb066 · intensity 1)', okOpts.lights.length === 2
  && okOpts.lights[0].intensity === 1 && near(okOpts.lights[0].color[0], 1, 1e-3) && okOpts.lights[0].color[1] > 0.3 && okOpts.lights[0].color[1] < 0.6
  && okOpts.lights[1].intensity === 2 && JSON.stringify(okOpts.lights[0].pos) === '[1,2,3]');
check('ranges exported & frozen', SIZE_RANGE[0] === 0.4 && SEGMENTS_RANGE[1] === 200 && SEED_RANGE[1] === 4294967295
  && MAX_LIGHTS === 4 && LIGHT_INTENSITY_RANGE[1] === 8 && OPACITY_RANGE[1] === 1);

/* ════════════════ 6. createRealisticWater — 검증 가드 ════════════════ */
throwsType(() => createRealisticWater(null), TypeError, 'create: null THREE → TypeError');
throwsType(() => createRealisticWater({}), TypeError, 'create: missing THREE ctors → TypeError');
throwsType(() => createRealisticWater({ ...THREE, ShaderMaterial: undefined }), TypeError, 'create: missing ShaderMaterial → TypeError');
throwsType(() => createRealisticWater({ ...THREE, NormalBlending: undefined }), TypeError, 'create: missing NormalBlending → TypeError');
throwsType(() => createRealisticWater(THREE, { preset: 'ocean' }), RangeError, 'create: bad preset → RangeError');
throwsType(() => createRealisticWater(THREE, { unknownKey: 1 }), TypeError, 'create: unknown option → TypeError');

/* ════════════════ 7. 프리셋 3종 생성 — 지오메트리 · 유니폼 ════════════════ */
function makeHandle(opts) {
  const before = { geo: created.geo.length, mat: created.mat.length, mesh: created.mesh.length };
  const h = createRealisticWater(THREE, opts);
  return { h, before };
}

const handles = {};
for (const key of WATER_PRESET_KEYS) {
  const P = WATER_PRESETS[key];
  const { h, before } = makeHandle({ preset: key });
  handles[key] = h;
  const U = h.uniforms;
  const G = h.geometry;
  const A = G.attributes;

  check(key + ': handle identity', h.kind === 'water' && h.preset === key && h.moduleId === MODULE_ID && h.moduleVersion === MODULE_VERSION && h.ko === P.ko && h.seed === P.defaultSeed);
  check(key + ': group/mesh wiring', h.group.children.length === 1 && h.group.children[0] === h.mesh && h.mesh.geometry === G && h.mesh.material === h.material && h.mesh.renderOrder >= 1);
  check(key + ': group name & defaults', h.group.name === 'v47_water_' + key && h.group.position.x === 0 && h.group.rotation.y === 0);
  check(key + ': one geometry + one material created', created.geo.length - before.geo === 1 && created.mat.length - before.mat === 1 && created.mesh.length - before.mesh === 1);
  check(key + ': material flags (transparent, depthWrite false, depthTest, double side, normal blending)',
    h.material.transparent === true && h.material.depthWrite === false && h.material.depthTest === true
    && h.material.side === 2 && h.material.blending === 1 && h.material.vertexShader === VS && h.material.fragmentShader === FS);
  const cols = h.segmentsX + 1;
  const rows = h.segmentsZ + 1;
  check(key + ': geometry attributes present', !!A.position && !!A.uv && !!A.aDepth && G.index !== null);
  check(key + ': vertex count & itemSize', A.position.count === cols * rows && A.position.itemSize === 3 && A.uv.count === cols * rows && A.uv.itemSize === 2 && A.aDepth.count === cols * rows && A.aDepth.itemSize === 1);
  check(key + ': index triangle count', G.index.count === h.segmentsX * h.segmentsZ * 6 && G.index.itemSize === 1);
  check(key + ': positions finite & span width/length', allFinite(A.position.array) && allFinite(A.aDepth.array)
    && near(A.position.array[0], -h.width / 2, 1e-4) && near(A.position.array[2], -h.length / 2, 1e-4)
    && near(A.position.array[(cols * rows - 1) * 3], h.width / 2, 1e-4) && near(A.position.array[(cols * rows - 1) * 3 + 2], h.length / 2, 1e-4));
  check(key + ': y stays 0 in rest pose (bobbing in vertex shader)', (() => {
    for (let i = 1; i < A.position.array.length; i += 3) if (A.position.array[i] !== 0) return false; return true;
  })());
  const dryB = key === 'harbor' ? A.aDepth.array[cols - 1] : A.aDepth.array[cols * rows - 1];
  check(key + ': aDepth range 0..1 with dry border & deep core', h.stats.depthMin === 0 && h.stats.depthMax >= 0.75 && h.stats.depthMax <= 1
    && A.aDepth.array[0] === 0 && dryB === 0
    && A.aDepth.array[(rows >> 1) * cols + (cols >> 1)] >= 0.75);
  check(key + ': stats consistent', h.stats.geometries === 1 && h.stats.materials === 1 && h.stats.meshes === 1
    && h.stats.vertices === cols * rows && h.stats.triangles === h.segmentsX * h.segmentsZ * 2);

  check(key + ': initial time uniform 0', U.uTime.value === 0 && h.getTime() === 0);
  check(key + ': colors linear & shallow brighter', U.uShallowColor.value.length === 3 && luma(U.uShallowColor.value) > luma(U.uDeepColor.value));
  check(key + ': body params [absorption, alphaShallow, alphaDeep, opacity]',
    near(U.uBodyParams.value[0], P.absorption) && near(U.uBodyParams.value[1], P.alphaShallow) && near(U.uBodyParams.value[2], P.alphaDeep) && near(U.uBodyParams.value[3], 1));
  check(key + ': fresnel uniform matches preset', near(U.uFresnel.value[0], P.fresnelBias) && near(U.uFresnel.value[1], P.fresnelStrength) && near(U.uFresnel.value[2], P.fresnelPower));
  check(key + ': sky uniforms match preset', near(U.uSkyZenith.value[0], P.skyZenith[0]) && near(U.uSkyHorizon.value[2], P.skyHorizon[2])
    && near(U.uSkyGround.value[0], P.skyGround[0]) && near(U.uEnvIntensity.value, P.envIntensity));
  check(key + ': sun dir unit & params', near(Math.hypot(U.uSunDir.value[0], U.uSunDir.value[1], U.uSunDir.value[2]), 1, 1e-4)
    && near(U.uSunParams.value[0], P.sunSpec) && near(U.uSunParams.value[1], P.sunShininess) && near(U.uSunParams.value[2], P.sunReflect));
  check(key + ': wave A dir unit + params', near(Math.hypot(U.uWaveADir.value[0], U.uWaveADir.value[1]), 1, 1e-6)
    && near(U.uWaveAParams.value[0], P.waves[0].freq) && near(U.uWaveAParams.value[1], P.waves[0].speed)
    && near(U.uWaveAParams.value[2], P.waves[0].amp) && near(U.uWaveAParams.value[3], P.waves[0].octaveMix)
    && near(U.uWaveAStretch.value[0], P.waves[0].stretch[0]) && near(U.uWaveAStretch.value[1], P.waves[0].stretch[1]));
  check(key + ': wave B dir unit + params', near(Math.hypot(U.uWaveBDir.value[0], U.uWaveBDir.value[1]), 1, 1e-6)
    && near(U.uWaveBParams.value[0], P.waves[1].freq) && near(U.uWaveBParams.value[1], P.waves[1].speed)
    && near(U.uWaveBParams.value[2], P.waves[1].amp) && near(U.uWaveBParams.value[3], P.waves[1].octaveMix));
  check(key + ': wave A & B uniforms actually differ (dir, speed, freq)',
    Math.abs(dot2(U.uWaveADir.value, U.uWaveBDir.value)) < 0.98
    && U.uWaveAParams.value[1] !== U.uWaveBParams.value[1] && U.uWaveAParams.value[0] !== U.uWaveBParams.value[0]);
  check(key + ': swell uniform', near(U.uSwellAmp.value, P.swell.amp)
    && near(U.uSwell.value[2], P.swell.freq) && near(U.uSwell.value[3], P.swell.speed)
    && near(norm2([U.uSwell.value[0], U.uSwell.value[1]]), 1, 1e-6));
  check(key + ': flow dir & normal strength & sparkle', near(Math.hypot(U.uFlowDir.value[0], U.uFlowDir.value[1]), 1, 1e-3)
    && near(U.uNormalStrength.value, P.normalStrength)
    && near(U.uSparkleParams.value[0], P.sparkle) && near(U.uSparkleParams.value[1], P.sparkleScale));
  check(key + ': foam uniforms [strength,start,end,pulse]', near(U.uFoamParams.value[0], P.foamStrength) && near(U.uFoamParams.value[1], P.foamStart)
    && near(U.uFoamParams.value[2], P.foamEnd) && near(U.uFoamParams.value[3], P.foamPulse) && near(U.uFoamColor.value[0], P.foamColor[0]));
  check(key + ': foam2/wet uniforms [scale,speed,wetStart,wetStrength]', near(U.uFoamParams2.value[0], P.foamScale) && near(U.uFoamParams2.value[1], P.foamSpeed)
    && near(U.uFoamParams2.value[2], P.wetStart) && near(U.uFoamParams2.value[3], P.wetStrength) && near(U.uWetColor.value[1], P.wetColor[1]));
  check(key + ': depth wobble & vertex uniforms', near(U.uDepthWobble.value, P.depthWobble) && near(U.uVertex.value[0], P.vertexAmp)
    && near(U.uVertex.value[1], P.vertexFreq) && near(U.uVertex.value[2], P.vertexSpeed));
  check(key + ': torch uniforms initialised (count 0, arrays 12)', U.uTorchCount.value === 0
    && Array.isArray(U.uTorchPos.value) && U.uTorchPos.value.length === 12 && Array.isArray(U.uTorchCol.value) && U.uTorchCol.value.length === 12
    && U.uTorchPos.value.every((v) => v === 0) && U.uTorchCol.value.every((v) => v === 0)
    && near(U.uTorchParams.value[0], P.torchFalloff) && near(U.uTorchParams.value[1], P.torchSpec)
    && near(U.uTorchParams.value[2], P.torchSpecExp) && near(U.uTorchParams.value[3], P.torchReflect));
  check(key + ': seed uniform in small range', U.uSeed.value > 0 && U.uSeed.value < 100);
}

/* ════════════════ 8. update() — 유효/무효 입력 ════════════════ */
{
  const h = handles.stream;
  check('update valid returns t & writes uTime', h.update(2.5) === 2.5 && h.uniforms.uTime.value === 2.5 && h.getTime() === 2.5);
  check('update NaN ignored', h.update(NaN) === 2.5 && h.uniforms.uTime.value === 2.5);
  check('update negative ignored', h.update(-3) === 2.5 && h.uniforms.uTime.value === 2.5);
  check('update Infinity ignored', h.update(Infinity) === 2.5 && h.uniforms.uTime.value === 2.5);
  check('update string ignored', h.update('3.0') === 2.5 && h.uniforms.uTime.value === 2.5);
  check('update null ignored', h.update(null) === 2.5 && h.uniforms.uTime.value === 2.5);
  check('update 0 accepted', h.update(0) === 0 && h.uniforms.uTime.value === 0);
  h.update(7.25);
  check('update monotonic write', h.uniforms.uTime.value === 7.25);
}

/* ════════════════ 9. setLights() — 최대 4개 횃불 반사 ════════════════ */
{
  const h = handles.puddle;
  check('setLights 1 light → count 1 & uniforms', h.setLights([{ pos: [1, 2, 3], color: '#ff0000', intensity: 2 }]) === 1
    && h.getLightCount() === 1 && h.uniforms.uTorchCount.value === 1
    && h.uniforms.uTorchPos.value[0] === 1 && h.uniforms.uTorchPos.value[1] === 2 && h.uniforms.uTorchPos.value[2] === 3
    && near(h.uniforms.uTorchCol.value[0], 2, 1e-4) && near(h.uniforms.uTorchCol.value[1], 0, 1e-4) && near(h.uniforms.uTorchCol.value[2], 0, 1e-4)
    && h.uniforms.uTorchPos.value[3] === 0);
  check('setLights 2 lights fills second slot', h.setLights([
    { pos: [4, 0, -1], color: '#ffffff', intensity: 0.5 }, { pos: [-2, 1, 3], color: '#00ff00', intensity: 1 },
  ]) === 2 && h.uniforms.uTorchCount.value === 2
    && h.uniforms.uTorchPos.value[0] === 4 && h.uniforms.uTorchPos.value[3] === -2 && h.uniforms.uTorchPos.value[4] === 1
    && near(h.uniforms.uTorchCol.value[0], 0.5, 1e-3) && near(h.uniforms.uTorchCol.value[4], 1, 1e-4) && near(h.uniforms.uTorchCol.value[5], 0, 1e-4));
  let threw = null;
  try { h.setLights([{ pos: [0, 0, 0], color: 'nope' }]); } catch (e) { threw = e; }
  check('setLights invalid throws TypeError & preserves state', threw instanceof TypeError && h.getLightCount() === 2 && h.uniforms.uTorchCount.value === 2);
  threw = null;
  try { h.setLights(Array.from({ length: 5 }, () => ({ pos: [0, 0, 0] }))); } catch (e) { threw = e; }
  check('setLights >4 throws RangeError & preserves state', threw instanceof RangeError && h.getLightCount() === 2);
  check('setLights [] clears all slots', h.setLights([]) === 0 && h.uniforms.uTorchCount.value === 0
    && h.uniforms.uTorchPos.value.every((v) => v === 0) && h.uniforms.uTorchCol.value.every((v) => v === 0));
  h.setLights([{ pos: [1, 2, 3], color: '#ffb066', intensity: 1 }]);
}
// 생성 시 lights 옵션 · sunDir/sunColor override · position/rotation/opacity
{
  const { h } = makeHandle({
    preset: 'stream', width: 5, length: 20, segmentsX: 16, segmentsZ: 24, seed: 123,
    position: [1.5, 0.02, -2.5], rotationY: 0.5, opacity: 0.85,
    sunDir: [0, 0, 1], sunColor: '#ff0000',
    lights: [{ pos: [2, 3, 4], color: '#ffffff', intensity: 0.75 }, { pos: [-1, 0.5, 0], color: '#ffb066' }],
  });
  check('opts: transform applied', h.group.position.x === 1.5 && h.group.position.y === 0.02 && h.group.position.z === -2.5 && h.group.rotation.y === 0.5);
  check('opts: size/segments/seed applied', h.width === 5 && h.length === 20 && h.segmentsX === 16 && h.segmentsZ === 24 && h.seed === 123
    && h.geometry.attributes.position.count === 17 * 25);
  check('opts: opacity & sun overrides on uniforms', near(h.uniforms.uBodyParams.value[3], 0.85)
    && near(h.uniforms.uSunDir.value[2], 1) && near(h.uniforms.uSunColor.value[0], 1, 1e-4) && near(h.uniforms.uSunColor.value[1], 0, 1e-4));
  check('opts: lights applied at creation', h.uniforms.uTorchCount.value === 2 && h.getLightCount() === 2
    && h.uniforms.uTorchPos.value[0] === 2 && h.uniforms.uTorchPos.value[3] === -1
    && near(h.uniforms.uTorchCol.value[0], 0.75, 1e-4));
  // 정리
  const rep = h.dispose();
  check('opts handle dispose clean', rep.disposed && rep.geometries === 1 && rep.materials === 1 && h.isDisposed());
}

/* ════════════════ 10. dispose() — 정확히 1회 · 멱등 · fail-closed ════════════════ */
for (const key of WATER_PRESET_KEYS) {
  const h = handles[key];
  const G = h.geometry;
  const M = h.material;
  const S = h.stats;
  const lastTime = h.getTime();
  check(key + ': alive before dispose', !h.isDisposed() && G.disposeCount === 0 && M.disposeCount === 0);
  const rep1 = h.dispose();
  check(key + ': dispose report', rep1 && rep1.disposed === true && rep1.geometries === S.geometries && rep1.materials === S.materials);
  check(key + ': resources disposed once', G.disposeCount === 1 && M.disposeCount === 1);
  check(key + ': group emptied & isDisposed', h.group.children.length === 0 && h.isDisposed() === true);
  const rep2 = h.dispose();
  check(key + ': dispose idempotent (same report, still once)', rep2 === rep1 && G.disposeCount === 1 && M.disposeCount === 1);
  check(key + ': update after dispose ignored', h.update(lastTime + 5) === lastTime && h.uniforms.uTime.value === lastTime);
  check(key + ': setLights after dispose ignored', h.setLights([{ pos: [0, 0, 0], color: '#ffffff' }]) === h.getLightCount()
    && h.uniforms.uTorchCount.value === h.getLightCount());
}
// 세 핸들 자원 합계 = 생성 수
check('total created === 3 geometries / 3 materials (disposed)', created.geo.length >= 4 && created.mat.length >= 4
  && created.geo.filter((g) => g.disposeCount === 1).length >= 4 && created.mat.filter((m) => m.disposeCount === 1).length >= 4
  && created.geo.every((g) => g.disposeCount === 1) && created.mat.every((m) => m.disposeCount === 1));

/* ════════════════ 11. 독립 핸들 — 하나를 dispose 해도 다른 핸들 영향 없음 ════════════════ */
{
  const a = createRealisticWater(THREE, { preset: 'puddle', width: 3, length: 2.5, segmentsX: 12, segmentsZ: 12 });
  const b = createRealisticWater(THREE, { preset: 'harbor', width: 10, length: 8, segmentsX: 12, segmentsZ: 12 });
  a.dispose();
  check('dispose isolation: b remains alive', a.isDisposed() && !b.isDisposed() && b.group.children.length === 1);
  check('dispose isolation: b updates still work', b.update(1.5) === 1.5 && b.uniforms.uTime.value === 1.5);
  const rb = b.dispose();
  check('dispose isolation: b later disposes cleanly', rb.disposed && rb.geometries === 1 && rb.materials === 1
    && b.geometry.disposeCount === 1 && b.material.disposeCount === 1 && created.geo.every((g) => g.disposeCount === 1));
}

/* ════════════════ 12. DOT 리뷰 반영 회귀 — dispose 예외 격리 · 보고서 보존 · 부모 씬 분리 ════════════════ */
{
  // Fake THREE: material.dispose() 예외에도 geometry·그룹 정리 계속 · 보고서 동일 반환 · 부모 씬 분리
  const h = createRealisticWater(THREE, { preset: 'puddle', width: 3, length: 2.5, segmentsX: 10, segmentsZ: 10 });
  const scene = new Group();
  scene.add(h.group);
  h.group.parent = scene; // Fake Obj 는 parent 를 추적하지 않으므로 수동 연결
  h.material.dispose = () => { throw new Error('material dispose listener failed'); };
  const rep = h.dispose();
  check('회귀: 재질 dispose 예외에도 지오메트리 해제', rep.disposed === true && rep.materials === 0 && rep.errors >= 1 && h.geometry.disposeCount === 1 && rep.geometries === 1);
  check('회귀: 재질 dispose 예외에도 그룹 비움 + 부모 씬 분리', h.group.children.length === 0 && h.isDisposed() === true && scene.children.length === 0);
  const rep2 = h.dispose();
  check('회귀: 예외 후에도 동일 동결 보고서 반환', rep2 === rep && Object.isFrozen(rep) && h.geometry.disposeCount === 1);
}
{
  // Fake THREE: geometry.dispose() 예외에도 재질 정리 · 그룹 비움
  const h = createRealisticWater(THREE, { preset: 'stream', width: 4, length: 4, segmentsX: 10, segmentsZ: 10 });
  h.geometry.dispose = () => { throw new Error('geometry dispose failed'); };
  const rep = h.dispose();
  check('회귀: 지오메트리 dispose 예외에도 재질 해제 + 그룹 비움', rep.geometries === 0 && rep.materials === 1 && h.material.disposeCount === 1 && rep.errors >= 1 && h.group.children.length === 0 && h.isDisposed());
  check('회귀: 지오메트리 예외 후 재호출 동일 보고서', h.dispose() === rep && Object.isFrozen(rep));
}
{
  // 실제 THREE r147: material dispose 이벤트 리스너 예외 → geometry 해제 · 그룹 비움 · 부모 씬 분리 · 보고서 보존
  const require = createRequire(import.meta.url);
  const realThree = require('../tools/darkchoco-v4/vendor/three.min.js');
  check('실제 THREE r147 로드', realThree.REVISION === '147');
  const h = createRealisticWater(realThree, { preset: 'harbor', width: 8, length: 6, segmentsX: 16, segmentsZ: 12 });
  const scene = new realThree.Scene();
  scene.add(h.group);
  let geoDisposed = 0;
  h.geometry.addEventListener('dispose', () => { geoDisposed += 1; });
  h.material.addEventListener('dispose', () => { throw new Error('material dispose listener boom'); });
  const rep = h.dispose();
  check('실제 THREE: material 리스너 예외에도 geometry dispose 이벤트 1회', geoDisposed === 1 && rep.geometries === 1 && rep.disposed === true);
  check('실제 THREE: 그룹 메쉬 제거 · 부모 씬 분리 · isDisposed', h.group.children.length === 0 && h.group.parent === null && scene.children.length === 0 && h.isDisposed() === true);
  check('실제 THREE: 보고서 동결 · 재호출 동일 보고서', Object.isFrozen(rep) && rep.errors >= 1 && h.dispose() === rep && geoDisposed === 1);
  check('실제 THREE: dispose 후 update 무시', h.update(5) === 0 && h.uniforms.uTime.value === 0);
}

console.log(`\nWATER_V47 TESTS: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
