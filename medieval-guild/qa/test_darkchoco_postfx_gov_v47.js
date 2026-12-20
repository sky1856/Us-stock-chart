// test_darkchoco_postfx_gov_v47.js — 《다크 솔트》 다크초코 3D 엔진 v4.7 「빛내림(God Rays)·위기 비네팅·적응형 FPS 품질 방어기」 단위 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_postfx_gov_v47.js
//
// 실제 THREE 대신 생성 자원 추적 Fake THREE 를 주입해
//  · 정적 규율(Math.random·import·window/document 없음) · 셰이더 소스 특성(Fresnel 가장자리 감쇠·3D 높이 페이드·먼지 반짝임·
//    슈퍼엘립스 가장자리 전용 비네팅·심장박동 lub-dub·r147 tonemapping/encodings·텍스처 샘플러 0)
//  · 빛기둥 프리셋 3종(temple·torch·forest) 파라미터 · 기하 정점/삼각형 수 · 먼지가 기둥 부피 안에 있는지 · 결정론
//  · 비네팅 심장박동 펄스 클램프 · 모드 전환 · 저체력 가중 · 피격 플래시 감쇠 · render() autoClear 복원
//  · FPS 방어기 3단 강등(HIGH→MEDIUM→LOW) · 히스테리시스(쿨다운+안정 지속) 복구 · 이상치 클램프 · 콜백 예외 격리
//  · dispose 멱등 · 옵션 fail-closed(TypeError/RangeError)
// 을 검증한다. 브라우저 WebGL2 실렌더·픽셀 비교는 qa/smoke_darkchoco_postfx_gov_v47.py 담당.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import P47, {
  MODULE_ID, MODULE_VERSION,
  GODRAY_PRESET_KEYS, GODRAY_PRESETS, DEFAULT_GODRAY_PRESET, MAX_SHAFTS,
  SHAFT_RADIUS_RANGE, SHAFT_INTENSITY_RANGE, GODRAY_INTENSITY_RANGE, EDGE_POWER_RANGE, SPARKLE_RANGE,
  DUST_COUNT_RANGE, DUST_SIZE_RANGE, DUST_SCALE_RANGE, STREAK_RANGE, FLOW_RANGE, SEED_RANGE,
  SEGMENTS_RADIAL_RANGE, SEGMENTS_HEIGHT_RANGE, PIXEL_RATIO_RANGE, DEFAULT_HEIGHT_FADE, DEFAULT_DUST_COUNT,
  SHADER_SOURCES, normalizeGodRayOptions, createGodRayShafts,
  VIGNETTE_MODES, VIGNETTE_PRESETS, DEFAULT_VIGNETTE_MODE, VIGNETTE_HEART_RATE_RANGE,
  VIGNETTE_INNER_RANGE, VIGNETTE_OUTER_RANGE, VIGNETTE_INTENSITY_RANGE, VIGNETTE_PULSE_DEPTH_RANGE,
  VIGNETTE_PULSE_MIN_RANGE, VIGNETTE_FLASH_DECAY_RANGE, VIGNETTE_ALPHA_MAX_RANGE, VIGNETTE_LOWHP_THRESHOLD_RANGE,
  heartbeatPulse, normalizeVignetteOptions, createVignetteOverlay,
  QUALITY_TIERS, QUALITY_BUDGETS, GOVERNOR_DEFAULTS, GOVERNOR_LIMITS,
  normalizeGovernorOptions, createAdaptiveQualityGovernor,
} from '../src/dungeon/darkchoco_postfx_gov_v47.js';

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log('FAIL: ' + name); }
}
function throwsType(fn, ctor, name) {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  check(name, err !== null && (ctor ? err instanceof ctor : true) + ' :: ' + (err && err.name ? err.name : String(err)));
}
const near = (a, b, eps = 1e-4) => Math.abs(a - b) <= eps;

/* ════════════════ Fake THREE (생성 자원 추적) ════════════════ */
const created = { geo: [], mat: [], mesh: [], points: [] };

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
class Scene extends Obj { constructor() { super(); this.isScene = true; } }
class Camera extends Obj { constructor() { super(); this.isCamera = true; } }
class Mesh extends Obj {
  constructor(geo, mat) { super(); this.isMesh = true; this.geometry = geo; this.material = mat; created.mesh.push(this); }
}
class Points extends Obj {
  constructor(geo, mat) { super(); this.isPoints = true; this.geometry = geo; this.material = mat; created.points.push(this); }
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
    if (this.toneMapped === undefined) this.toneMapped = true;
    created.mat.push(this);
  }
}

function makeFakeTHREE() {
  return {
    Group, Scene, Camera, Mesh, Points, BufferGeometry, BufferAttribute, ShaderMaterial, Vector3: Vec3,
    NormalBlending: 1, AdditiveBlending: 2, DoubleSide: 2, BackSide: 1, FrontSide: 0,
  };
}
const THREE = makeFakeTHREE();

/* ════════════════ 1. 정적 규율 · 모듈 규격 ════════════════ */
const src = readFileSync(new URL('../src/dungeon/darkchoco_postfx_gov_v47.js', import.meta.url), 'utf8');
check('no Math.random', !/Math\.random\s*\(/.test(src));
check('no ES import (THREE 주입식 독립 모듈)', !/^\s*import\s/m.test(src));
check('no window./document./eval/new Function', !/\bwindow\./.test(src) && !/\bdocument\./.test(src) && !/\beval\s*\(/.test(src) && !/new Function\s*\(/.test(src));
check('module id/version', MODULE_ID === 'darkchoco_postfx_gov_v47' && MODULE_VERSION === '47.0.0');
check('default export carries all three builders',
  P47 && P47.createGodRayShafts === createGodRayShafts && P47.createVignetteOverlay === createVignetteOverlay
  && P47.createAdaptiveQualityGovernor === createAdaptiveQualityGovernor && P47.SHADER_SOURCES === SHADER_SOURCES);
check('default export carries presets/budgets', P47.GODRAY_PRESETS === GODRAY_PRESETS && P47.VIGNETTE_PRESETS === VIGNETTE_PRESETS
  && P47.QUALITY_BUDGETS === QUALITY_BUDGETS && P47.heartbeatPulse === heartbeatPulse);

/* ════════════════ 2. 셰이더 소스 특성 ════════════════ */
const SV = SHADER_SOURCES.shaftVertex;
const SF = SHADER_SOURCES.shaftFragment;
const DV = SHADER_SOURCES.dustVertex;
const DF = SHADER_SOURCES.dustFragment;
const VV = SHADER_SOURCES.vignetteVertex;
const VF = SHADER_SOURCES.vignetteFragment;

// 2-1) 빛기둥 — Fresnel 가장자리 감쇠 + 3D 높이 페이드 + 미세 먼지 반짝임 + r147
check('shaft VS: attributes aUv/aParams · world/view/normal varyings', /attribute vec2 aUv;/.test(SV) && /attribute vec3 aParams;/.test(SV)
  && /varying vec3 vWorldPos;/.test(SV) && /varying vec3 vViewPos;/.test(SV) && /varying vec3 vViewNormal;/.test(SV));
check('shaft VS: view-space normal via normalMatrix (no mat3(mat4))', /vViewNormal = normalize\(normalMatrix \* normal\);/.test(SV) && !/mat3\(\s*modelMatrix\s*\)/.test(SV));
check('shaft FS: Fresnel edge attenuation pow(|N·V|, uEdgePower)', /float ndv = clamp\(abs\(dot\(normalize\(vViewNormal\), V\)\), 0\.0, 1\.0\);/.test(SF) && /float edge = pow\(ndv, uEdgePower\);/.test(SF));
check('shaft FS: 3D height fade bottom + top (uHeightFade.x/y/z/w)', /smoothstep\(uHeightFade\.x, uHeightFade\.y, vUv\.y\)/.test(SF) && /1\.0 - smoothstep\(uHeightFade\.z, uHeightFade\.w, vUv\.y\)/.test(SF));
check('shaft FS: fine dust sparkle — 3D hash grid + twinkle', /vec3 hash33\(vec3 p\)/.test(SF) && /float speck = 1\.0 - smoothstep\(0\.0, 0\.16, length\(f - off\)\);/.test(SF)
  && /pow\(max\(0\.0, sin\(uTime \* \(1\.2 \+ rnd\.x \* 2\.6\) \+ rnd\.y \* 43\.0\)\), 12\.0\)/.test(SF));
check('shaft FS: volumetric wisps + angular streaks', /float wisp = 0\.82 \+ 0\.18 \* sin\(/.test(SF) && /float streak = 1\.0 - uStreak/.test(SF));
check('shaft FS: additive output vec4(col, 1.0)', /gl_FragColor = vec4\(col, 1\.0\);/.test(SF));
check('shaft FS: r147 tonemapping + encodings include', /#include <tonemapping_fragment>/.test(SF) && /#include <encodings_fragment>/.test(SF));
check('shaft FS: no external sampler', !/sampler2D|texture2D|textureCube/.test(SV + SF));
check('shaft FS: no pow() on possibly-negative base', !/pow\(\s*\(/.test(SF) && !/pow\(\s*max\(/.test(SF.replace(/pow\(max\(0\.0, sin/g, '')));

// 2-2) 먼지 Points
check('dust VS: gl_PointSize clamp + twinkle varying', /gl_PointSize = clamp\(uDustSize/.test(DV) && /vTw = tw \* aSeed\.y \* uSparkle;/.test(DV));
check('dust FS: round soft point (gl_PointCoord)', /length\(gl_PointCoord - vec2\(0\.5\)\)/.test(DF) && /smoothstep\(0\.5, 0\.06, d\)/.test(DF));
check('dust: r147 tonemapping + encodings include', /#include <tonemapping_fragment>/.test(DF) && /#include <encodings_fragment>/.test(DF));

// 2-3) 비네팅 — 가장자리 전용(슈퍼엘립스) + 심장박동 lub-dub + HalfFloat 0
check('vignette VS: fullscreen clip-space quad (camera-independent)', /gl_Position = vec4\(position\.xy, 0\.0, 1\.0\);/.test(VV));
check('vignette FS: superellipse edge radius (center untouched)', /vec2 e = pow\(abs\(p\), vec2\(2\.6\)\);/.test(VF) && /float r = pow\(e\.x \+ e\.y, 1\.0 \/ 2\.6\);/.test(VF));
check('vignette FS: edge = smoothstep(inner, outer, r) — 알파 0 at center', /float inner = clamp\(uShape\.x - uLowHp \* 0\.10 - uFlash \* 0\.08, 0\.05, 0\.95\);/.test(VF) && /float edge = smoothstep\(inner, outer, r\);/.test(VF));
check('vignette FS: heartbeat lub-dub double gaussian without pow(neg)', /float a = \(t - 0\.12\) \/ 0\.060;/.test(VF) && /float lub = exp\(-a \* a\);/.test(VF) && /float dub = 0\.58 \* exp\(-b \* b\);/.test(VF) && /return clamp\(lub \+ dub, 0\.0, 1\.0\);/.test(VF));
check('vignette FS: pulse mix(pulseMin..1) · alpha clamp', /float pulse = mix\(uShape\.z, 1\.0, hb\(uTime \* uHeartRate - uHeartPhase\)\);/.test(VF) && /gl_FragColor = vec4\(clamp\(col, 0\.0, 1\.0\), clamp\(a, 0\.0, uAlphaMax\)\);/.test(VF));
check('vignette FS: red rim + dark outer color mix', /vec3 col = mix\(uColorRed, uColorDark, rim\);/.test(VF));
check('vignette FS: no HalfFloat / RT / sampler (RGBA8-safe)', !/HalfFloat|sampler2D|texture2D|gl_FragData/.test(VV + VF));

/* ════════════════ 3. 빛기둥 프리셋 3종 ════════════════ */
check('godray preset keys exact', JSON.stringify(GODRAY_PRESET_KEYS) === JSON.stringify(['temple', 'torch', 'forest']));
check('godray default preset temple', DEFAULT_GODRAY_PRESET === 'temple');
check('godray presets frozen', Object.isFrozen(GODRAY_PRESETS) && GODRAY_PRESET_KEYS.every((k) => Object.isFrozen(GODRAY_PRESETS[k]) && Object.isFrozen(GODRAY_PRESETS[k].shafts)));
const GRAY_KEYS = ['ko', 'hex', 'color', 'intensity', 'edgePower', 'sparkle', 'dustScale', 'streak', 'flow', 'dustHex', 'dustColor', 'dustSize', 'dustCount', 'shafts'];
for (const key of GODRAY_PRESET_KEYS) {
  const P = GODRAY_PRESETS[key];
  check(key + ': required keys present', GRAY_KEYS.every((k) => P[k] !== undefined));
  check(key + ': linear colors 0..1', [P.color, P.dustColor].every((c) => Array.isArray(c) && c.length === 3 && c.every((v) => v >= 0 && v <= 1)));
  check(key + ': intensity/edgePower/sparkle/dust params in range',
    P.intensity >= GODRAY_INTENSITY_RANGE[0] && P.intensity <= GODRAY_INTENSITY_RANGE[1]
    && P.edgePower >= EDGE_POWER_RANGE[0] && P.edgePower <= EDGE_POWER_RANGE[1]
    && P.sparkle >= SPARKLE_RANGE[0] && P.sparkle <= SPARKLE_RANGE[1]
    && P.dustCount >= DUST_COUNT_RANGE[0] && P.dustCount <= DUST_COUNT_RANGE[1] && Number.isInteger(P.dustCount)
    && P.dustSize >= DUST_SIZE_RANGE[0] && P.dustSize <= DUST_SIZE_RANGE[1]
    && P.dustScale >= DUST_SCALE_RANGE[0] && P.dustScale <= DUST_SCALE_RANGE[1]
    && P.streak >= STREAK_RANGE[0] && P.streak <= STREAK_RANGE[1] && P.flow >= FLOW_RANGE[0] && P.flow <= FLOW_RANGE[1]);
  check(key + ': shafts 1..MAX & each valid (top above bottom, bottomRadius ≥ topRadius)',
    Array.isArray(P.shafts) && P.shafts.length >= 1 && P.shafts.length <= MAX_SHAFTS
    && P.shafts.every((s) => s.top.length === 3 && s.bottom.length === 3 && s.top.every(Number.isFinite) && s.bottom.every(Number.isFinite)
      && s.top[1] > s.bottom[1] && s.topRadius >= SHAFT_RADIUS_RANGE[0] && s.topRadius <= SHAFT_RADIUS_RANGE[1]
      && s.bottomRadius >= s.topRadius && s.bottomRadius <= SHAFT_RADIUS_RANGE[1]
      && s.intensity >= SHAFT_INTENSITY_RANGE[0] && s.intensity <= SHAFT_INTENSITY_RANGE[1] && Number.isFinite(s.phase)));
}
check('temple: 5 shafts · torch: 3 · forest: 6', GODRAY_PRESETS.temple.shafts.length === 5 && GODRAY_PRESETS.torch.shafts.length === 3 && GODRAY_PRESETS.forest.shafts.length === 6);
check('presets have distinct colors', GODRAY_PRESETS.temple.hex !== GODRAY_PRESETS.torch.hex && GODRAY_PRESETS.torch.hex !== GODRAY_PRESETS.forest.hex);
check('temple is warm gold (r > b in linear)', GODRAY_PRESETS.temple.color[0] > GODRAY_PRESETS.temple.color[2] * 3);
check('torch is orange-red warm & shortest shafts', GODRAY_PRESETS.torch.color[0] > GODRAY_PRESETS.torch.color[1]
  && Math.max(...GODRAY_PRESETS.torch.shafts.map((s) => s.top[1] - s.bottom[1])) < 3.0);
check('forest shafts start higher (canopy ≥ 10m)', GODRAY_PRESETS.forest.shafts.every((s) => s.top[1] >= 10.0));
check('forest edgePower < temple edgePower (wider softer shafts)', GODRAY_PRESETS.forest.edgePower < GODRAY_PRESETS.temple.edgePower);

/* ════════════════ 4. normalizeGodRayOptions — 기본값 · fail-closed ════════════════ */
const g0 = normalizeGodRayOptions();
check('godray defaults: temple preset values', g0.preset === 'temple' && g0.shafts.length === 5 && g0.intensity === GODRAY_PRESETS.temple.intensity
  && g0.edgePower === GODRAY_PRESETS.temple.edgePower && g0.dustCount === DEFAULT_DUST_COUNT && g0.seed === 4707
  && g0.segmentsRadial === 10 && g0.segmentsHeight === 5 && g0.pixelRatio === 1);
check('godray defaults: heightFade [0,0.30,0.93,1] frozen', JSON.stringify(g0.heightFade) === JSON.stringify(DEFAULT_HEIGHT_FADE) && Object.isFrozen(g0.heightFade));
check('godray torch preset defaults', normalizeGodRayOptions({ preset: 'torch' }).shafts.length === 3 && normalizeGodRayOptions({ preset: 'torch' }).color[0] === GODRAY_PRESETS.torch.color[0]);

const customShafts = [
  { top: [0, 6, 0], bottom: [1, 0, 1], topRadius: 0.3, bottomRadius: 1.2, intensity: 0.8, phase: 0.25 },
  { top: [-2, 5, -2], bottom: [-1, 0.2, -1] },
];
const gc = normalizeGodRayOptions({ preset: 'temple', shafts: customShafts, intensity: 1.5, edgePower: 2.5, sparkle: 1.2, dustCount: 10, dustSize: 3, dustScale: 2,
  streak: 0.2, flow: 1.5, seed: 7, segmentsRadial: 8, segmentsHeight: 4, pixelRatio: 2, heightFade: [0.05, 0.25, 0.9, 1], color: '#ffffff', dustColor: '#ff0000' });
check('custom shafts normalize (defaults fill: topRadius .34 bottomRadius 1 intensity 1 phase 0.37i)',
  gc.shafts.length === 2 && gc.shafts[1].topRadius === 0.34 && gc.shafts[1].bottomRadius === 1.0 && gc.shafts[1].intensity === 1.0 && near(gc.shafts[1].phase, 0.37));
check('custom options carried', gc.intensity === 1.5 && gc.edgePower === 2.5 && gc.dustCount === 10 && gc.seed === 7 && gc.segmentsRadial === 8
  && gc.pixelRatio === 2 && JSON.stringify(gc.heightFade) === JSON.stringify([0.05, 0.25, 0.9, 1]));
check('white color → linear [1,1,1]', near(gc.color[0], 1) && near(gc.color[1], 1) && near(gc.color[2], 1));
check('red dust color → linear r=1 g=0 b=0', near(gc.dustColor[0], 1) && near(gc.dustColor[1], 0) && near(gc.dustColor[2], 0));

throwsType(() => normalizeGodRayOptions(null), TypeError, 'godray null opts → TypeError');
throwsType(() => normalizeGodRayOptions([]), TypeError, 'godray array opts → TypeError');
throwsType(() => normalizeGodRayOptions('temple'), TypeError, 'godray string opts → TypeError');
throwsType(() => normalizeGodRayOptions({ bogus: 1 }), TypeError, 'godray unknown option → TypeError');
throwsType(() => normalizeGodRayOptions({ preset: 'cave' }), RangeError, 'godray unknown preset → RangeError');
throwsType(() => normalizeGodRayOptions({ preset: 3 }), RangeError, 'godray numeric preset → RangeError');
throwsType(() => normalizeGodRayOptions({ preset: '__proto__' }), RangeError, 'godray prototype preset → RangeError');
throwsType(() => normalizeGodRayOptions({ shafts: 'x' }), TypeError, 'shafts non-array → TypeError');
throwsType(() => normalizeGodRayOptions({ shafts: [] }), RangeError, 'shafts empty → RangeError');
throwsType(() => normalizeGodRayOptions({ shafts: Array.from({ length: MAX_SHAFTS + 1 }, () => ({ top: [0, 3, 0], bottom: [0, 0, 0] })) }), RangeError, 'shafts > MAX → RangeError');
throwsType(() => normalizeGodRayOptions({ shafts: [null] }), TypeError, 'shaft null entry → TypeError');
throwsType(() => normalizeGodRayOptions({ shafts: [{ top: [0, 3, 0], bottom: [0, 0, 0], extra: 1 }] }), TypeError, 'shaft unknown key → TypeError');
throwsType(() => normalizeGodRayOptions({ shafts: [{ top: [0, 3], bottom: [0, 0, 0] }] }), TypeError, 'shaft top length 2 → TypeError');
throwsType(() => normalizeGodRayOptions({ shafts: [{ top: [0, 'a', 0], bottom: [0, 0, 0] }] }), RangeError, 'shaft top non-number → RangeError');
throwsType(() => normalizeGodRayOptions({ shafts: [{ top: [0, NaN, 0], bottom: [0, 0, 0] }] }), RangeError, 'shaft top NaN → RangeError');
throwsType(() => normalizeGodRayOptions({ shafts: [{ top: [0, 0, 0], bottom: [0, 3, 0] }] }), RangeError, 'shaft top below bottom → RangeError');
throwsType(() => normalizeGodRayOptions({ shafts: [{ top: [1, 1, 1], bottom: [1, 1, 1] }] }), RangeError, 'shaft zero length → RangeError');
throwsType(() => normalizeGodRayOptions({ shafts: [{ top: [0, 3, 0], bottom: [0, 0, 0], topRadius: 0.001 }] }), RangeError, 'shaft topRadius too small → RangeError');
throwsType(() => normalizeGodRayOptions({ shafts: [{ top: [0, 3, 0], bottom: [0, 0, 0], bottomRadius: 7 }] }), RangeError, 'shaft bottomRadius too big → RangeError');
throwsType(() => normalizeGodRayOptions({ shafts: [{ top: [0, 3, 0], bottom: [0, 0, 0], topRadius: 1.0, bottomRadius: 0.5 }] }), RangeError, 'shaft bottomRadius < topRadius → RangeError');
throwsType(() => normalizeGodRayOptions({ shafts: [{ top: [0, 3, 0], bottom: [0, 0, 0], intensity: 4 }] }), RangeError, 'shaft intensity > 3 → RangeError');
throwsType(() => normalizeGodRayOptions({ shafts: [{ top: [0, 3, 0], bottom: [0, 0, 0], phase: NaN }] }), RangeError, 'shaft phase NaN → RangeError');
throwsType(() => normalizeGodRayOptions({ intensity: -0.1 }), RangeError, 'intensity < 0 → RangeError');
throwsType(() => normalizeGodRayOptions({ intensity: 3.5 }), RangeError, 'intensity > 3 → RangeError');
throwsType(() => normalizeGodRayOptions({ intensity: NaN }), RangeError, 'intensity NaN → RangeError');
throwsType(() => normalizeGodRayOptions({ intensity: '1' }), RangeError, 'intensity string → RangeError');
throwsType(() => normalizeGodRayOptions({ edgePower: 0.1 }), RangeError, 'edgePower < 0.4 → RangeError');
throwsType(() => normalizeGodRayOptions({ edgePower: 9 }), RangeError, 'edgePower > 8 → RangeError');
throwsType(() => normalizeGodRayOptions({ sparkle: 4 }), RangeError, 'sparkle > 3 → RangeError');
throwsType(() => normalizeGodRayOptions({ dustCount: 2001 }), RangeError, 'dustCount > 2000 → RangeError');
throwsType(() => normalizeGodRayOptions({ dustCount: -1 }), RangeError, 'dustCount < 0 → RangeError');
throwsType(() => normalizeGodRayOptions({ dustCount: 12.5 }), RangeError, 'dustCount non-integer → RangeError');
throwsType(() => normalizeGodRayOptions({ dustSize: 0.1 }), RangeError, 'dustSize < 0.5 → RangeError');
throwsType(() => normalizeGodRayOptions({ dustScale: 10 }), RangeError, 'dustScale > 6 → RangeError');
throwsType(() => normalizeGodRayOptions({ streak: 1.2 }), RangeError, 'streak > 1 → RangeError');
throwsType(() => normalizeGodRayOptions({ flow: 5 }), RangeError, 'flow > 4 → RangeError');
throwsType(() => normalizeGodRayOptions({ seed: -1 }), RangeError, 'seed negative → RangeError');
throwsType(() => normalizeGodRayOptions({ seed: 1.5 }), RangeError, 'seed non-integer → RangeError');
throwsType(() => normalizeGodRayOptions({ seed: 4294967296 }), RangeError, 'seed too large → RangeError');
throwsType(() => normalizeGodRayOptions({ segmentsRadial: 5 }), RangeError, 'segmentsRadial < 6 → RangeError');
throwsType(() => normalizeGodRayOptions({ segmentsRadial: 21 }), RangeError, 'segmentsRadial > 20 → RangeError');
throwsType(() => normalizeGodRayOptions({ segmentsHeight: 1 }), RangeError, 'segmentsHeight < 2 → RangeError');
throwsType(() => normalizeGodRayOptions({ segmentsHeight: 11 }), RangeError, 'segmentsHeight > 10 → RangeError');
throwsType(() => normalizeGodRayOptions({ pixelRatio: 0.1 }), RangeError, 'pixelRatio < 0.25 → RangeError');
throwsType(() => normalizeGodRayOptions({ pixelRatio: 5 }), RangeError, 'pixelRatio > 4 → RangeError');
throwsType(() => normalizeGodRayOptions({ color: 'gold' }), TypeError, 'color bad hex → TypeError');
throwsType(() => normalizeGodRayOptions({ color: '#fff' }), TypeError, 'color short hex → TypeError');
throwsType(() => normalizeGodRayOptions({ dustColor: 123 }), TypeError, 'dustColor non-string → TypeError');
throwsType(() => normalizeGodRayOptions({ heightFade: [0, 0.3, 0.93] }), TypeError, 'heightFade length 3 → TypeError');
throwsType(() => normalizeGodRayOptions({ heightFade: [0, 0.5, 0.3, 1] }), RangeError, 'heightFade unordered → RangeError');
throwsType(() => normalizeGodRayOptions({ heightFade: [0, 0.3, 0.93, 1.2] }), RangeError, 'heightFade > 1 → RangeError');

/* ════════════════ 5. createGodRayShafts — 지오메트리 · 유니폼 · 먼지 ════════════════ */
throwsType(() => createGodRayShafts(null, {}), TypeError, 'createGodRayShafts THREE null → TypeError');
throwsType(() => createGodRayShafts({}, {}), TypeError, 'createGodRayShafts empty THREE → TypeError');
throwsType(() => createGodRayShafts({ ...THREE, Points: undefined }, { dustCount: 10 }), TypeError, 'createGodRayShafts dust without Points ctor → TypeError');

const hT = createGodRayShafts(THREE, { preset: 'temple' });
{
  const G = hT.geometry;
  const R = 10, H = 5, SH = 5;
  check('temple handle meta', hT.kind === 'godrays' && hT.moduleId === MODULE_ID && hT.preset === 'temple' && hT.ko === '신전 아치' && hT.shaftCount === 5 && hT.seed === 4707);
  check('temple geometry vertex count = shafts*(R+1)*(H+1)', G.attributes.position.count === SH * (R + 1) * (H + 1) && G.attributes.position.count === 330);
  check('temple geometry attributes position/normal/aUv/aParams', G.attributes.position.itemSize === 3 && G.attributes.normal.itemSize === 3 && G.attributes.aUv.itemSize === 2 && G.attributes.aParams.itemSize === 3);
  check('temple index count = shafts*R*H*6', G.index.count === SH * R * H * 6 && G.index.count === 1500);
  check('temple stats', hT.stats.vertices === 330 && hT.stats.triangles === 500 && hT.stats.shafts === 5 && hT.stats.dustCount === 240
    && hT.stats.points === 1 && hT.stats.meshes === 1 && hT.stats.drawCalls === 2 && hT.stats.geometries === 2 && hT.stats.materials === 2);
  check('temple stats frozen', Object.isFrozen(hT.stats));
  check('temple bounds: minY < 0.5 · maxY > 9.2', hT.stats.minY < 0.5 && hT.stats.minY > -1.5 && hT.stats.maxY > 9.2 && hT.stats.maxY < 11);
  check('temple material flags: transparent · depthWrite false · depthTest true · Additive · BackSide',
    hT.material.transparent === true && hT.material.depthWrite === false && hT.material.depthTest === true
    && hT.material.blending === THREE.AdditiveBlending && hT.material.side === THREE.BackSide);
  check('temple material shaders wired', hT.material.vertexShader === SHADER_SOURCES.shaftVertex && hT.material.fragmentShader === SHADER_SOURCES.shaftFragment);
  check('temple uniforms initial', hT.uniforms.uTime.value === 0 && near(hT.uniforms.uIntensity.value, GODRAY_PRESETS.temple.intensity)
    && near(hT.uniforms.uEdgePower.value, GODRAY_PRESETS.temple.edgePower) && JSON.stringify(hT.uniforms.uHeightFade.value) === JSON.stringify(DEFAULT_HEIGHT_FADE)
    && near(hT.uniforms.uColor.value[0], GODRAY_PRESETS.temple.color[0]) && hT.uniforms.uSparkle.value === 1.0);
  check('temple group has mesh + points, renderOrder layering', hT.group.children.length === 2 && hT.mesh.renderOrder === 6 && hT.dust.points.renderOrder === 7
    && hT.mesh.frustumCulled === false && hT.dust.points.frustumCulled === false);
  check('dust points created & materials wired', hT.dust && hT.dust.count === 240 && hT.dust.points.isPoints === true && hT.dust.points.geometry === hT.dust.geometry
    && hT.dust.material.vertexShader === SHADER_SOURCES.dustVertex && hT.dust.material.fragmentShader === SHADER_SOURCES.dustFragment
    && hT.dust.material.transparent === true && hT.dust.material.depthWrite === false && hT.dust.material.blending === THREE.AdditiveBlending);
  check('dust uniforms share uTime object with shafts', hT.dust.uniforms.uTime === hT.uniforms.uTime
    && hT.dust.geometry.attributes.position.count === 240 && hT.dust.geometry.attributes.aSeed.count === 240);
  check('dust uniforms initial', hT.dust.uniforms.uDustSize.value === GODRAY_PRESETS.temple.dustSize && hT.dust.uniforms.uPixelRatio.value === 1
    && near(hT.dust.uniforms.uDustColor.value[0], GODRAY_PRESETS.temple.dustColor[0]));

  // 먼지가 기둥 부피(원뿔대 * 0.86) 안에 있는지 기하검증
  const pos = hT.dust.geometry.attributes.position.array;
  const shafts = GODRAY_PRESETS.temple.shafts;
  function insideSomeShaft(px, py, pz) {
    for (const s of shafts) {
      const ax = [s.bottom[0] - s.top[0], s.bottom[1] - s.top[1], s.bottom[2] - s.top[2]];
      const L = Math.hypot(ax[0], ax[1], ax[2]);
      const a = [ax[0] / L, ax[1] / L, ax[2] / L];
      const rx = px - s.top[0], ry = py - s.top[1], rz = pz - s.top[2];
      const along = rx * a[0] + ry * a[1] + rz * a[2];
      const t = along / L;
      if (t < 0.05 || t > 0.97) continue;
      const dx = rx - a[0] * along, dy = ry - a[1] * along, dz = rz - a[2] * along;
      const radial = Math.hypot(dx, dy, dz);
      const rad = s.topRadius + (s.bottomRadius - s.topRadius) * Math.pow(t, 1.12);
      if (radial <= rad * 0.86 + 1e-4) return true;
    }
    return false;
  }
  let inside = 0;
  for (let k = 0; k < 240; k += 1) if (insideSomeShaft(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2])) inside += 1;
  check('dust: all 240 motes live inside shaft volumes', inside === 240);

  // 꼭대기 반지름 < 바닥 반지름 (원뿔대) & vUv.y 정점 값: 꼭대기 1 / 바닥 0
  const uv = hT.geometry.attributes.aUv.array;
  const uvY = new Set(); for (let i = 0; i < uv.length; i += 2) uvY.add(+uv[i + 1].toFixed(3));
  check('shaft aUv.y rows: 1(top) .. 0(bottom) in 6 steps', uvY.size === 6 && uvY.has(1) && uvY.has(0) && uvY.has(0.6));
  const pa = hT.geometry.attributes.aParams.array;
  check('shaft aParams: intensity/phase/shaft index', near(pa[0], GODRAY_PRESETS.temple.shafts[0].intensity) && near(pa[1], GODRAY_PRESETS.temple.shafts[0].phase) && pa[2] === 0);
  // 첫 기둥: 꼭대기 링(정점 0..10) 반지름 < 바닥 링(정점 55..65) 반지름
  const P = hT.geometry.attributes.position.array;
  const topC = GODRAY_PRESETS.temple.shafts[0].top, botC = GODRAY_PRESETS.temple.shafts[0].bottom;
  const topRingR = Math.hypot(P[0] - topC[0], P[1] - topC[1], P[2] - topC[2]);
  const botBase = 55 * 3;
  const botRingR = Math.hypot(P[botBase] - botC[0], P[botBase + 1] - botC[1], P[botBase + 2] - botC[2]);
  check('shaft cone widens downward (bottom ring radius > top ring radius)', botRingR > topRingR * 2 && near(topRingR, GODRAY_PRESETS.temple.shafts[0].topRadius, 1e-3) && near(botRingR, GODRAY_PRESETS.temple.shafts[0].bottomRadius, 1e-3));

  // update / setters
  check('update(t) sets shared uTime', hT.update(2.5) === 2.5 && hT.uniforms.uTime.value === 2.5 && hT.dust.uniforms.uTime.value === 2.5);
  check('update invalid ignored (neg/NaN/Inf/str)', hT.update(-1) === 2.5 && hT.update(NaN) === 2.5 && hT.update(Infinity) === 2.5 && hT.update('3') === 2.5 && hT.uniforms.uTime.value === 2.5);
  check('update(0) accepted', hT.update(0) === 0 && hT.uniforms.uTime.value === 0);
  check('setIntensity valid', hT.setIntensity(1.4) === 1.4 && hT.uniforms.uIntensity.value === 1.4 && hT.getIntensity() === 1.4);
  throwsType(() => hT.setIntensity(4), RangeError, 'setIntensity > 3 → RangeError');
  throwsType(() => hT.setIntensity(NaN), RangeError, 'setIntensity NaN → RangeError');
  check('setSparkle updates shaft + dust uniform', hT.setSparkle(0.4) === 0.4 && hT.uniforms.uSparkle.value === 0.4 && hT.dust.uniforms.uSparkle.value === 0.4);
  throwsType(() => hT.setSparkle(5), RangeError, 'setSparkle > 3 → RangeError');
  const col = hT.setColor('#ffffff');
  check('setColor #ffffff → linear [1,1,1]', col[0] === 1 && col[1] === 1 && col[2] === 1 && hT.uniforms.uColor.value[0] === 1);
  throwsType(() => hT.setColor('nope'), TypeError, 'setColor bad hex → TypeError');
  check('setVisible toggles group.visible', hT.setVisible(false) === false && hT.group.visible === false && hT.setVisible(true) === true && hT.group.visible === true);
}

// dustCount 0 → 1 draw call
{
  const h1 = createGodRayShafts(THREE, { preset: 'torch', dustCount: 0 });
  check('dustCount 0 → 1 draw call, no Points, no dust', h1.stats.drawCalls === 1 && h1.stats.points === 0 && h1.stats.geometries === 1 && h1.stats.materials === 1
    && h1.dust === null && h1.group.children.length === 1 && h1.stats.shafts === 3);
  check('torch preset geometry 3 shafts', h1.geometry.attributes.position.count === 3 * 11 * 6);
  check('torch dispose report 1 geo / 1 mat', (() => { const r = h1.dispose(); return r.disposed && r.geometries === 1 && r.materials === 1 && h1.isDisposed(); })());
}

// custom shafts + determinism
{
  const opts = { shafts: customShafts, dustCount: 50, seed: 99, segmentsRadial: 8, segmentsHeight: 4 };
  const a = createGodRayShafts(THREE, opts);
  const b = createGodRayShafts(THREE, opts);
  check('custom shafts: 2 shafts geometry count', a.geometry.attributes.position.count === 2 * 9 * 5 && a.stats.triangles === 2 * 8 * 4 * 2 && a.stats.shafts === 2);
  check('custom shafts: intensity/phase per-vertex', near(a.geometry.attributes.aParams.array[0], 0.8) && near(a.geometry.attributes.aParams.array[1], 0.25));
  const pa = a.dust.geometry.attributes.position.array;
  const pb = b.dust.geometry.attributes.position.array;
  let same = pa.length === pb.length && pa.length === 150;
  for (let i = 0; same && i < pa.length; i += 1) if (pa[i] !== pb[i]) same = false;
  check('determinism: same opts → identical dust positions', same);
  const sa = a.geometry.attributes.position.array, sb = b.geometry.attributes.position.array;
  let sameS = sa.length === sb.length;
  for (let i = 0; sameS && i < sa.length; i += 1) if (sa[i] !== sb[i]) sameS = false;
  check('determinism: same opts → identical shaft vertices', sameS);
  // dispose isolation
  a.dispose();
  check('dispose isolation: b alive after a.dispose', a.isDisposed() && !b.isDisposed() && b.group.children.length === 2 && b.update(1.5) === 1.5 && b.uniforms.uTime.value === 1.5);
  b.dispose();
}

// dispose 멱등 (temple handle)
{
  const G = hT.geometry, M = hT.material, DG = hT.dust.geometry, DM = hT.dust.material;
  const S = hT.stats;
  check('alive before dispose', !hT.isDisposed() && G.disposeCount === 0 && M.disposeCount === 0 && DG.disposeCount === 0 && DM.disposeCount === 0);
  const r1 = hT.dispose();
  check('dispose report {disposed, geometries 2, materials 2}', r1 && r1.disposed === true && r1.geometries === S.geometries && r1.materials === S.materials && r1.geometries === 2 && r1.materials === 2);
  check('dispose: each resource disposed exactly once', G.disposeCount === 1 && M.disposeCount === 1 && DG.disposeCount === 1 && DM.disposeCount === 1);
  check('dispose: group emptied & isDisposed', hT.group.children.length === 0 && hT.isDisposed() === true);
  const r2 = hT.dispose();
  check('dispose idempotent (same report, still once)', r2 === r1 && G.disposeCount === 1 && M.disposeCount === 1 && DG.disposeCount === 1 && DM.disposeCount === 1);
  const lastT = hT.getTime();
  check('update after dispose ignored', hT.update(lastT + 5) === lastT && hT.uniforms.uTime.value === lastT);
  const lastI = hT.getIntensity();
  check('setIntensity after dispose ignored', hT.setIntensity(0.1) === lastI && hT.uniforms.uIntensity.value === lastI);
  check('setColor after dispose → null', hT.setColor('#ffffff') === null);
  check('setSparkle after dispose ignored', hT.setSparkle(0.1) === hT.getSparkle());
}

/* ════════════════ 6. heartbeatPulse · 비네팅 프리셋 ════════════════ */
{
  let minP = Infinity, maxP = -Infinity;
  for (let i = 0; i < 2000; i += 1) {
    const p = heartbeatPulse(i / 500 - 2);
    if (p < minP) minP = p;
    if (p > maxP) maxP = p;
    if (!(p >= 0 && p <= 1)) { minP = -Infinity; break; }
  }
  check('heartbeatPulse bounded & clamped 0..1 across phases', minP >= 0 && maxP <= 1 && maxP > 0.95);
  check('heartbeatPulse lub peak near 0.12 ≥ 0.95', heartbeatPulse(0.12) >= 0.95);
  check('heartbeatPulse dub bump near 0.34 ≈ 0.58', near(heartbeatPulse(0.34), 0.58, 0.05) && heartbeatPulse(0.34) < heartbeatPulse(0.12));
  check('heartbeatPulse diastole valley near 0.48 < 0.05', heartbeatPulse(0.48) < 0.05);
  check('heartbeatPulse periodic (phase + 1, phase - 3 same)', near(heartbeatPulse(0.2), heartbeatPulse(1.2), 1e-9) && near(heartbeatPulse(0.2), heartbeatPulse(-2.8), 1e-9));
  check('heartbeatPulse invalid → 0', heartbeatPulse(NaN) === 0 && heartbeatPulse(Infinity) === 0 && heartbeatPulse('0.1') === 0);
  check('heartbeatPulse never exceeds 1 (extreme large phase)', heartbeatPulse(1e9 + 0.12) <= 1 && heartbeatPulse(-1e9 + 0.12) >= 0);
}
check('vignette modes exact', JSON.stringify(VIGNETTE_MODES) === JSON.stringify(['off', 'calm', 'damage', 'lowHp', 'boss']));
check('vignette default mode calm', DEFAULT_VIGNETTE_MODE === 'calm');
check('vignette presets frozen', Object.isFrozen(VIGNETTE_PRESETS) && VIGNETTE_MODES.every((m) => Object.isFrozen(VIGNETTE_PRESETS[m])));
const VIG_KEYS = ['ko', 'hexDark', 'hexRed', 'colorDark', 'colorRed', 'inner', 'outer', 'intensity', 'pulseDepth', 'pulseMin', 'heartRate', 'alphaMax'];
for (const m of VIGNETTE_MODES) {
  const P = VIGNETTE_PRESETS[m];
  check(m + ': required keys present', VIG_KEYS.every((k) => P[k] !== undefined));
  check(m + ': display colors 0..1', [P.colorDark, P.colorRed].every((c) => Array.isArray(c) && c.length === 3 && c.every((v) => v >= 0 && v <= 1)));
  check(m + ': inner/outer valid (inner < outer)', P.inner >= VIGNETTE_INNER_RANGE[0] && P.inner <= VIGNETTE_INNER_RANGE[1]
    && P.outer >= VIGNETTE_OUTER_RANGE[0] && P.outer <= VIGNETTE_OUTER_RANGE[1] && P.outer > P.inner + 0.05);
  check(m + ': intensity/pulseDepth/pulseMin/alphaMax in range', P.intensity >= 0 && P.intensity <= 1 && P.pulseDepth >= 0 && P.pulseDepth <= 1
    && P.pulseMin >= 0 && P.pulseMin <= 1 && P.alphaMax >= VIGNETTE_ALPHA_MAX_RANGE[0] && P.alphaMax <= VIGNETTE_ALPHA_MAX_RANGE[1]);
  check(m + ': heartRate in range', P.heartRate >= VIGNETTE_HEART_RATE_RANGE[0] && P.heartRate <= VIGNETTE_HEART_RATE_RANGE[1]);
}
check('off mode has zero intensity', VIGNETTE_PRESETS.off.intensity === 0);
check('lowHp: tighter & faster than boss & calm; red rim present', VIGNETTE_PRESETS.lowHp.inner < VIGNETTE_PRESETS.calm.inner
  && VIGNETTE_PRESETS.lowHp.heartRate > VIGNETTE_PRESETS.boss.heartRate && VIGNETTE_PRESETS.lowHp.heartRate > VIGNETTE_PRESETS.calm.heartRate
  && VIGNETTE_PRESETS.lowHp.colorRed[0] > VIGNETTE_PRESETS.lowHp.colorRed[2] * 2 && VIGNETTE_PRESETS.boss.colorRed[0] > VIGNETTE_PRESETS.boss.colorRed[2] * 2);
check('damage/lowHp have heartbeat pulseDepth > 0; calm 0', VIGNETTE_PRESETS.calm.pulseDepth === 0 && VIGNETTE_PRESETS.damage.pulseDepth > 0
  && VIGNETTE_PRESETS.lowHp.pulseDepth > VIGNETTE_PRESETS.boss.pulseDepth);

/* ════════════════ 7. normalizeVignetteOptions fail-closed ════════════════ */
const v0 = normalizeVignetteOptions();
check('vignette defaults: calm preset values', v0.mode === 'calm' && v0.intensity === VIGNETTE_PRESETS.calm.intensity && v0.inner === VIGNETTE_PRESETS.calm.inner
  && v0.pulseDepth === VIGNETTE_PRESETS.calm.pulseDepth && v0.heartRate === VIGNETTE_PRESETS.calm.heartRate && v0.flashDecay === 0.55 && v0.lowHpThreshold === 0.35 && v0.heartPhase === 0);
check('vignette off preset → intensity 0', normalizeVignetteOptions({ mode: 'off' }).intensity === 0);
const vo = normalizeVignetteOptions({ mode: 'lowHp', intensity: 0.5, pulseDepth: 0.9, pulseMin: 0.2, heartRate: 2.0, heartPhase: 0.25, inner: 0.4, outer: 1.3,
  colorDark: '#000000', colorRed: '#ff0000', flashDecay: 1.2, alphaMax: 0.8, lowHpThreshold: 0.5 });
check('vignette custom options carried', vo.mode === 'lowHp' && vo.intensity === 0.5 && vo.pulseDepth === 0.9 && vo.pulseMin === 0.2 && vo.heartRate === 2.0
  && vo.heartPhase === 0.25 && vo.inner === 0.4 && vo.outer === 1.3 && vo.flashDecay === 1.2 && vo.alphaMax === 0.8 && vo.lowHpThreshold === 0.5);
check('vignette hex → display [0..1] (red #ff0000 = [1,0,0])', vo.colorRed[0] === 1 && vo.colorRed[1] === 0 && vo.colorRed[2] === 0 && vo.colorDark[0] === 0);

throwsType(() => normalizeVignetteOptions(null), TypeError, 'vignette null opts → TypeError');
throwsType(() => normalizeVignetteOptions([]), TypeError, 'vignette array opts → TypeError');
throwsType(() => normalizeVignetteOptions({ bogus: 1 }), TypeError, 'vignette unknown option → TypeError');
throwsType(() => normalizeVignetteOptions({ mode: 'panic' }), RangeError, 'vignette unknown mode → RangeError');
throwsType(() => normalizeVignetteOptions({ mode: 3 }), RangeError, 'vignette numeric mode → RangeError');
throwsType(() => normalizeVignetteOptions({ mode: '__proto__' }), RangeError, 'vignette prototype mode → RangeError');
throwsType(() => normalizeVignetteOptions({ inner: 0.96 }), RangeError, 'vignette inner > 0.95 → RangeError');
throwsType(() => normalizeVignetteOptions({ outer: 0.2 }), RangeError, 'vignette outer < 0.3 → RangeError');
throwsType(() => normalizeVignetteOptions({ inner: 0.7, outer: 0.72 }), RangeError, 'vignette outer ≤ inner+0.05 → RangeError');
throwsType(() => normalizeVignetteOptions({ intensity: 1.2 }), RangeError, 'vignette intensity > 1 → RangeError');
throwsType(() => normalizeVignetteOptions({ pulseDepth: -0.1 }), RangeError, 'vignette pulseDepth < 0 → RangeError');
throwsType(() => normalizeVignetteOptions({ pulseMin: 1.1 }), RangeError, 'vignette pulseMin > 1 → RangeError');
throwsType(() => normalizeVignetteOptions({ heartRate: 0.2 }), RangeError, 'vignette heartRate < 0.4Hz → RangeError');
throwsType(() => normalizeVignetteOptions({ heartRate: 5 }), RangeError, 'vignette heartRate > 4Hz → RangeError');
throwsType(() => normalizeVignetteOptions({ heartPhase: 1.5 }), RangeError, 'vignette heartPhase > 1 → RangeError');
throwsType(() => normalizeVignetteOptions({ flashDecay: 0.01 }), RangeError, 'vignette flashDecay < 0.05 → RangeError');
throwsType(() => normalizeVignetteOptions({ flashDecay: 10 }), RangeError, 'vignette flashDecay > 5 → RangeError');
throwsType(() => normalizeVignetteOptions({ alphaMax: 0 }), RangeError, 'vignette alphaMax < 0.05 → RangeError');
throwsType(() => normalizeVignetteOptions({ lowHpThreshold: 0 }), RangeError, 'vignette lowHpThreshold 0 → RangeError');
throwsType(() => normalizeVignetteOptions({ colorDark: 'red' }), TypeError, 'vignette colorDark bad hex → TypeError');
throwsType(() => normalizeVignetteOptions({ colorRed: [1, 0, 0] }), TypeError, 'vignette colorRed array → TypeError');

/* ════════════════ 8. createVignetteOverlay — 동작 · 클램프 · render · dispose ════════════════ */
throwsType(() => createVignetteOverlay(null, {}), TypeError, 'createVignetteOverlay THREE null → TypeError');
throwsType(() => createVignetteOverlay({ ...THREE, Scene: undefined }, {}), TypeError, 'createVignetteOverlay without Scene → TypeError');

const vg = createVignetteOverlay(THREE, { mode: 'lowHp', heartRate: 1.0, heartPhase: 0 });
{
  check('vignette handle meta', vg.kind === 'vignette' && vg.moduleId === MODULE_ID && vg.getMode() === 'lowHp');
  check('vignette geometry: 4 verts / 2 tris fullscreen quad', vg.geometry.attributes.position.count === 4 && vg.geometry.attributes.uv.count === 4 && vg.geometry.index.count === 6
    && vg.stats.vertices === 4 && vg.stats.triangles === 2 && vg.stats.drawCalls === 1 && vg.stats.geometries === 1 && vg.stats.materials === 1);
  check('vignette scene: 1 mesh, renderOrder 999, frustumCulled false', vg.scene.children.length === 1 && vg.scene.children[0] === vg.mesh && vg.mesh.renderOrder === 999 && vg.mesh.frustumCulled === false);
  check('vignette material: transparent · depthTest/Write false · NormalBlending · toneMapped false',
    vg.material.transparent === true && vg.material.depthWrite === false && vg.material.depthTest === false
    && vg.material.blending === THREE.NormalBlending && vg.material.toneMapped === false);
  check('vignette material shaders wired', vg.material.vertexShader === SHADER_SOURCES.vignetteVertex && vg.material.fragmentShader === SHADER_SOURCES.vignetteFragment);
  check('vignette uniforms initial from lowHp preset (heartRate override 1.0)', vg.uniforms.uShape.value[0] === VIGNETTE_PRESETS.lowHp.inner
    && vg.uniforms.uShape.value[1] === VIGNETTE_PRESETS.lowHp.outer && vg.uniforms.uShape.value[2] === VIGNETTE_PRESETS.lowHp.pulseMin
    && vg.uniforms.uShape.value[3] === VIGNETTE_PRESETS.lowHp.pulseDepth && vg.uniforms.uIntensity.value === VIGNETTE_PRESETS.lowHp.intensity
    && vg.uniforms.uHeartRate.value === 1.0 && vg.uniforms.uHeartPhase.value === 0 && vg.uniforms.uFlash.value === 0 && vg.uniforms.uLowHp.value === 0);

  // 펄스 클램프 — 시간 0.12s = 심박 피크(lub)
  vg.update(0.06); vg.update(0.06);
  const peak = vg.getPulse();
  check('pulse reaches peak ≈ 1 at lub (t=0.12, rate 1Hz)', peak >= 0.99 && peak <= 1 && near(vg.uniforms.uTime.value, 0.12));
  for (let i = 0; i < 6; i += 1) vg.update(0.06); // t=0.48 계곡
  const valley = vg.getPulse();
  const P = VIGNETTE_PRESETS.lowHp;
  check('pulse falls to pulseMin valley at diastole (≈0.340)', valley >= P.pulseMin && valley < P.pulseMin + 0.02);
  check('pulse always clamped within [pulseMin, 1]', (() => {
    for (let i = 0; i < 400; i += 1) {
      vg.update(0.013);
      const p = vg.getPulse();
      if (!(p >= P.pulseMin - 1e-9 && p <= 1 + 1e-9)) return false;
    }
    return true;
  })());
  check('getState snapshot', (() => { const s = vg.getState(); return s.mode === 'lowHp' && s.pulse >= P.pulseMin && s.pulse <= 1 && s.flash === 0 && s.lowHp === 0 && s.hpRatio === 1 && s.heartRate === 1.0; })());

  // update fail-closed + dt 클램프
  const tBefore = vg.getTime();
  check('update invalid dt ignored', vg.update(-1) === tBefore && vg.update(NaN) === tBefore && vg.update(Infinity) === tBefore && vg.update('0.1') === tBefore && vg.getTime() === tBefore);
  check('update dt clamps to 0.25s max', near(vg.update(5), tBefore + 0.25, 1e-9));

  // setHealth 저체력 가중
  check('setHealth(1) → lowHp 0', vg.setHealth(1) === 0 && vg.uniforms.uLowHp.value === 0 && vg.getHealth() === 1);
  check('setHealth(0.35) at threshold → 0', near(vg.setHealth(0.35), 0, 1e-9));
  check('setHealth(0.175) → 0.5', near(vg.setHealth(0.175), 0.5, 1e-6) && near(vg.uniforms.uLowHp.value, 0.5, 1e-6));
  check('setHealth(0) → 1 (max low HP)', near(vg.setHealth(0), 1, 1e-9));
  throwsType(() => vg.setHealth(1.1), RangeError, 'setHealth > 1 → RangeError');
  throwsType(() => vg.setHealth(-0.1), RangeError, 'setHealth < 0 → RangeError');
  throwsType(() => vg.setHealth(NaN), RangeError, 'setHealth NaN → RangeError');
  throwsType(() => vg.setHealth('0.5'), RangeError, 'setHealth string → RangeError');

  // flash 클램프 + 감쇠
  check('flash(2) clamps to 1', vg.flash(2) === 1 && vg.uniforms.uFlash.value === 1);
  check('flash(-1) does not lower current flash', vg.flash(-1) === 1 && vg.uniforms.uFlash.value === 1);
  throwsType(() => vg.flash(NaN), RangeError, 'flash NaN → RangeError');
  vg.update(0.11); // decay 0.11/0.55 = 0.2 → 0.8
  check('flash decays over flashDecay seconds', near(vg.getFlash(), 0.8, 1e-6) && near(vg.uniforms.uFlash.value, 0.8, 1e-6));
  for (let i = 0; i < 6; i += 1) vg.update(0.25);
  check('flash reaches 0 and stays (never negative)', vg.getFlash() === 0 && vg.uniforms.uFlash.value === 0);
  check('flash(0.4) on clean state → 0.4', vg.flash(0.4) === 0.4);

  // setMode
  check('setMode(boss) updates uniforms & preset', vg.setMode('boss') === 'boss' && vg.getMode() === 'boss'
    && vg.uniforms.uShape.value[0] === VIGNETTE_PRESETS.boss.inner && vg.uniforms.uIntensity.value === VIGNETTE_PRESETS.boss.intensity
    && vg.uniforms.uHeartRate.value === VIGNETTE_PRESETS.boss.heartRate && vg.mesh.visible === true);
  check('setMode(off) hides mesh · intensity 0', vg.setMode('off') === 'off' && vg.mesh.visible === false && vg.uniforms.uIntensity.value === 0);
  check('setMode(damage) shows mesh again', vg.setMode('damage') === 'damage' && vg.mesh.visible === true);
  throwsType(() => vg.setMode('panic'), RangeError, 'setMode unknown → RangeError');
  throwsType(() => vg.setMode(7), RangeError, 'setMode numeric → RangeError');
  check('setIntensity valid', vg.setIntensity(0.6) === 0.6 && vg.uniforms.uIntensity.value === 0.6);
  throwsType(() => vg.setIntensity(2), RangeError, 'vignette setIntensity > 1 → RangeError');

  // dispose 멱등 (lowHp 핸들)
  const vG = vg.geometry, vM = vg.material;
  const vr1 = vg.dispose();
  check('vg dispose report 1 geo / 1 mat · scene emptied', vr1.disposed === true && vr1.geometries === 1 && vr1.materials === 1
    && vG.disposeCount === 1 && vM.disposeCount === 1 && vg.scene.children.length === 0 && vg.isDisposed() === true);
  check('vg dispose idempotent (same report, still once)', vg.dispose() === vr1 && vG.disposeCount === 1 && vM.disposeCount === 1);
}

// render(renderer)
{
  const h = createVignetteOverlay(THREE, { mode: 'boss' });
  const calls = [];
  const r1 = { autoClear: true, render(scene, camera) { calls.push([scene, camera, this.autoClear]); } };
  check('render returns true & calls renderer.render(scene, camera) with autoClear false', h.render(r1) === true && calls.length === 1
    && calls[0][0] === h.scene && calls[0][1] === h.camera && calls[0][2] === false);
  check('render restores autoClear true', r1.autoClear === true);
  const r2 = { autoClear: false, render(scene, camera) { calls.push([scene, camera, this.autoClear]); } };
  h.render(r2);
  check('render keeps autoClear false when it was false', r2.autoClear === false && calls.length === 2 && calls[1][2] === false);
  check('render(null) → false (fail-closed)', h.render(null) === false && h.render({}) === false);

  // dispose 멱등
  const G = h.geometry, M = h.material;
  check('vignette alive before dispose', !h.isDisposed() && G.disposeCount === 0 && M.disposeCount === 0 && h.scene.children.length === 1);
  const rep1 = h.dispose();
  check('vignette dispose report 1 geo / 1 mat', rep1 && rep1.disposed === true && rep1.geometries === 1 && rep1.materials === 1);
  check('vignette resources disposed once & scene emptied', G.disposeCount === 1 && M.disposeCount === 1 && h.scene.children.length === 0 && h.isDisposed() === true);
  const rep2 = h.dispose();
  check('vignette dispose idempotent (same report)', rep2 === rep1 && G.disposeCount === 1 && M.disposeCount === 1);
  const lastT = h.getTime(); const lastFlash = h.getFlash();
  check('vignette update after dispose ignored', h.update(lastT + 1) === lastT && h.uniforms.uTime.value === lastT);
  check('vignette setMode/flash/setHealth after dispose harmless', h.setMode('calm') === null && h.flash(1) === lastFlash && h.setHealth(0) === h.getLowHp());
  check('vignette render after dispose → false', h.render(r1) === false && calls.length === 2);
}

/* ════════════════ 9. FPS 품질 방어기 — 예산 · 정규화 fail-closed ════════════════ */
check('quality tiers exact', JSON.stringify(QUALITY_TIERS) === JSON.stringify(['HIGH', 'MEDIUM', 'LOW']));
check('quality budgets frozen', Object.isFrozen(QUALITY_BUDGETS) && QUALITY_TIERS.every((t) => Object.isFrozen(QUALITY_BUDGETS[t])));
{
  const H = QUALITY_BUDGETS.HIGH, M = QUALITY_BUDGETS.MEDIUM, L = QUALITY_BUDGETS.LOW;
  const BKEYS = ['tier', 'tierIndex', 'pixelRatio', 'shadow', 'shadowQuality', 'shadowMapSize', 'shadowDistance', 'particleDensity', 'maxParticles', 'bloom'];
  check('budgets carry required fields', [H, M, L].every((b) => BKEYS.every((k) => b[k] !== undefined)));
  check('tier names/index', H.tier === 'HIGH' && H.tierIndex === 0 && M.tier === 'MEDIUM' && M.tierIndex === 1 && L.tier === 'LOW' && L.tierIndex === 2);
  check('pixelRatio strictly decreases HIGH>MEDIUM>LOW', H.pixelRatio > M.pixelRatio && M.pixelRatio > L.pixelRatio && L.pixelRatio >= 0.5 && H.pixelRatio <= 1);
  check('shadow map strictly decreases & LOW off', H.shadowMapSize > M.shadowMapSize && M.shadowMapSize > L.shadowMapSize && L.shadowMapSize === 0
    && H.shadow === true && M.shadow === true && L.shadow === false && H.shadowQuality === 'high' && M.shadowQuality === 'medium' && L.shadowQuality === 'off');
  check('particle density strictly decreases', H.particleDensity > M.particleDensity && M.particleDensity > L.particleDensity && L.particleDensity > 0);
  check('maxParticles decreases with density', H.maxParticles > M.maxParticles && M.maxParticles > L.maxParticles
    && near(H.maxParticles * M.particleDensity, M.maxParticles, 30) && near(H.maxParticles * L.particleDensity, L.maxParticles, 30));
  check('bloom switch HIGH on · MEDIUM on · LOW off', H.bloom === true && M.bloom === true && L.bloom === false);
}
const gd = normalizeGovernorOptions();
check('governor defaults (45/58fps · 1800/4500ms sustain · 6000ms cooldown · window 45 · warmup 12 · maxFrameMs 250)',
  gd.initialTier === 'HIGH' && gd.downgradeFps === 45 && gd.upgradeFps === 58 && gd.downgradeSustainMs === 1800 && gd.upgradeSustainMs === 4500
  && gd.cooldownMs === 6000 && gd.windowSize === 45 && gd.warmupFrames === 12 && gd.maxFrameMs === 250 && gd.onChange === null);
check('governor warmup auto-capped by small window', normalizeGovernorOptions({ windowSize: 6 }).warmupFrames === 6);
check('governor initialTier MEDIUM', normalizeGovernorOptions({ initialTier: 'MEDIUM' }).initialTier === 'MEDIUM');
throwsType(() => normalizeGovernorOptions(null), TypeError, 'governor null opts → TypeError');
throwsType(() => normalizeGovernorOptions([]), TypeError, 'governor array opts → TypeError');
throwsType(() => normalizeGovernorOptions({ bogus: 1 }), TypeError, 'governor unknown option → TypeError');
throwsType(() => normalizeGovernorOptions({ initialTier: 'ULTRA' }), RangeError, 'governor unknown initialTier → RangeError');
throwsType(() => normalizeGovernorOptions({ initialTier: '__proto__' }), RangeError, 'governor prototype tier → RangeError');
throwsType(() => normalizeGovernorOptions({ initialTier: 3 }), RangeError, 'governor numeric initialTier → RangeError');
throwsType(() => normalizeGovernorOptions({ windowSize: 3 }), RangeError, 'governor windowSize < 4 → RangeError');
throwsType(() => normalizeGovernorOptions({ windowSize: 241 }), RangeError, 'governor windowSize > 240 → RangeError');
throwsType(() => normalizeGovernorOptions({ windowSize: 10.5 }), RangeError, 'governor windowSize non-integer → RangeError');
throwsType(() => normalizeGovernorOptions({ windowSize: 10, warmupFrames: 11 }), RangeError, 'governor warmupFrames > windowSize → RangeError');
throwsType(() => normalizeGovernorOptions({ warmupFrames: -1 }), RangeError, 'governor warmupFrames < 0 → RangeError');
throwsType(() => normalizeGovernorOptions({ downgradeFps: 10 }), RangeError, 'governor downgradeFps < 15 → RangeError');
throwsType(() => normalizeGovernorOptions({ downgradeFps: 250 }), RangeError, 'governor downgradeFps > 240 → RangeError');
throwsType(() => normalizeGovernorOptions({ downgradeFps: 50, upgradeFps: 50 }), RangeError, 'governor upgradeFps ≤ downgradeFps → RangeError');
throwsType(() => normalizeGovernorOptions({ downgradeFps: 50, upgradeFps: 50.5 }), RangeError, 'governor upgradeFps < downgradeFps+1 → RangeError');
throwsType(() => normalizeGovernorOptions({ upgradeFps: NaN }), RangeError, 'governor upgradeFps NaN → RangeError');
throwsType(() => normalizeGovernorOptions({ downgradeSustainMs: -1 }), RangeError, 'governor downgradeSustainMs < 0 → RangeError');
throwsType(() => normalizeGovernorOptions({ upgradeSustainMs: 200000 }), RangeError, 'governor upgradeSustainMs > 120000 → RangeError');
throwsType(() => normalizeGovernorOptions({ cooldownMs: 200000 }), RangeError, 'governor cooldownMs > 120000 → RangeError');
throwsType(() => normalizeGovernorOptions({ maxFrameMs: 5 }), RangeError, 'governor maxFrameMs < 10 → RangeError');
throwsType(() => normalizeGovernorOptions({ maxFrameMs: 6000 }), RangeError, 'governor maxFrameMs > 5000 → RangeError');
throwsType(() => normalizeGovernorOptions({ onChange: 'x' }), TypeError, 'governor onChange non-function → TypeError');

/* ════════════════ 10. FPS 품질 방어기 — 3단 강등 · 히스테리시스 복구 · 이상치 · 콜백 ════════════════ */
const CFG = { windowSize: 8, warmupFrames: 4, downgradeFps: 45, upgradeFps: 58, downgradeSustainMs: 300, upgradeSustainMs: 400, cooldownMs: 800, maxFrameMs: 250 };

{
  // 10-1) 3단 강등 + 3단 복구(한 번에 한 단계씩 · 쿨다운 후)
  const changes = [];
  const g = createAdaptiveQualityGovernor({ ...CFG, onChange: (budget, prev, reason) => changes.push({ tier: budget.tier, prev, reason }) });
  check('governor initial HIGH · budget HIGH', g.getTier() === 'HIGH' && g.getBudget() === QUALITY_BUDGETS.HIGH && g.getStats().changes === 0);

  let fToMedium = 0;
  for (let i = 0; i < 100; i += 1) { fToMedium += 1; if (g.update(30) === 'MEDIUM') break; }
  check('30ms(33fps) sustained → HIGH → MEDIUM after warmup(4)+sustain(300/30=10) = 13 frames', fToMedium === 13 && g.getTier() === 'MEDIUM' && g.getBudget() === QUALITY_BUDGETS.MEDIUM);
  let fToLow = 0;
  for (let i = 0; i < 100; i += 1) { fToLow += 1; if (g.update(30) === 'LOW') break; }
  check('30ms sustained → MEDIUM → LOW after 13 more frames (buffer flushed)', fToLow === 13 && g.getTier() === 'LOW' && g.getBudget() === QUALITY_BUDGETS.LOW);
  const lowFrame = g.getStats().frames;
  {
    const gf = createAdaptiveQualityGovernor(CFG);
    for (let i = 0; i < 200; i += 1) gf.update(30);
    check('LOW is floor — 200 slow frames stay LOW (no further downgrade)', gf.getTier() === 'LOW' && gf.getStats().changes === 2);
    gf.dispose();
  }
  check('two downgrade transitions logged', JSON.stringify(g.getStats().transitions.map((t) => [t.from, t.to, t.reason])) === JSON.stringify([['HIGH', 'MEDIUM', 'downgrade'], ['MEDIUM', 'LOW', 'downgrade']]));
  check('onChange fired twice (downgrade)', changes.length === 2 && changes[0].prev === 'HIGH' && changes[0].tier === 'MEDIUM' && changes[0].reason === 'downgrade'
    && changes[1].prev === 'MEDIUM' && changes[1].tier === 'LOW');

  // 12ms(83fps) 복구 — 쿨다운 800ms(67프레임) 전에는 절대 복구하지 않는다
  let fLowToMedium = 0;
  let upgradedEarly = false;
  for (let i = 0; i < 200; i += 1) {
    fLowToMedium += 1;
    const t = g.update(12);
    if (t !== 'LOW') break;
  }
  check('LOW → MEDIUM recovery not before cooldown (≥ ceil(800/12)=67 frames)', fLowToMedium >= 67 && g.getTier() === 'MEDIUM');
  check('recovery reason upgrade & stepwise (LOW→MEDIUM only)', JSON.stringify(g.getStats().transitions[2]) .includes('"from":"LOW"') && JSON.stringify(g.getStats().transitions[2]).includes('"to":"MEDIUM"') && JSON.stringify(g.getStats().transitions[2]).includes('"reason":"upgrade"'));
  let fMedToHigh = 0;
  for (let i = 0; i < 200; i += 1) { fMedToHigh += 1; const t = g.update(12); if (t === 'HIGH') break; }
  check('MEDIUM → HIGH recovery stepwise after cooldown again (≥ 67 frames)', fMedToHigh >= 67 && g.getTier() === 'HIGH' && g.getBudget() === QUALITY_BUDGETS.HIGH);
  check('recovery never skips a tier (4 transitions total: ↓↓↑↑)', g.getStats().transitions.length === 4 && g.getStats().changes === 4);
  check('onChange received upgrade events with budget', changes.length === 4 && changes[2].reason === 'upgrade' && changes[2].tier === 'MEDIUM' && changes[3].tier === 'HIGH');
  check('getStats frozen snapshot (buffer flushed after final upgrade)', (() => { const s = g.getStats(); return Object.isFrozen(s) && s.tier === 'HIGH' && s.frames === lowFrame + fLowToMedium + fMedToHigh && s.frames === 160 && s.samples === 0 && s.fps === 0 && s.callbackErrors === 0; })());
  for (let i = 0; i < 10; i += 1) g.update(12);
  check('after recovery, steady 12ms → fps > 58 & samples ≤ 8', (() => { const s = g.getStats(); return s.fps > 58 && s.samples === 8 && s.avgFrameMs === 12; })());
  g.dispose();
}

{
  // 10-2) 히스테리시스 데드밴드(45~58fps) 에서는 등급 변화 없음
  const g = createAdaptiveQualityGovernor(CFG);
  for (let i = 0; i < 400; i += 1) g.update(18); // 55.6fps — 밴드 안
  check('dead band 55.6fps → stays HIGH for 400 frames', g.getTier() === 'HIGH' && g.getStats().changes === 0 && g.getStats().transitions.length === 0);
  // 22ms(45.45fps)도 45fps 이상이면 강등 아님
  for (let i = 0; i < 200; i += 1) g.update(22);
  check('just above 45fps (22ms=45.45fps) → no downgrade', g.getTier() === 'HIGH');
  // 23ms(43.5fps) 미만 지속 → 강등
  let f = 0;
  for (let i = 0; i < 100; i += 1) { f += 1; if (g.update(23) === 'MEDIUM') break; }
  check('below 45fps (23ms=43.5fps) sustained → downgrade', g.getTier() === 'MEDIUM' && f > 4 && f < 100);
  g.dispose();
}

{
  // 10-3) 지속 시간 미달 시 리셋 (중간에 빠른 프레임이 들어오면 강등 카운터 초기화)
  const g = createAdaptiveQualityGovernor({ windowSize: 4, warmupFrames: 4, downgradeSustainMs: 300, upgradeSustainMs: 100000, cooldownMs: 100000 });
  for (let i = 0; i < 12; i += 1) g.update(30); // warmup 4 후 9프레임*30=270ms < 300
  check('sustained 270ms (<300ms) → still HIGH', g.getTier() === 'HIGH' && near(g.getStats().belowMs, 270, 0.1));
  for (let i = 0; i < 4; i += 1) g.update(12); // 창(4)이 빠른 프레임으로 교체되면 f55.6~83fps → below 카운터 0
  check('fast frames reset below accumulator', g.getTier() === 'HIGH' && g.getStats().belowMs === 0 && g.getStats().aboveMs > 0);
  let fReset = 0;
  for (let i = 0; i < 100; i += 1) { fReset += 1; if (g.update(30) === 'MEDIUM') break; }
  check('after reset, must re-accumulate full 300ms before downgrade (no early trigger)', g.getTier() === 'MEDIUM' && fReset > 9 && fReset < 20);
  g.dispose();
}

{
  // 10-4) 프레임 이상치 상한 + 무효 입력 무시
  const g = createAdaptiveQualityGovernor({ windowSize: 4, warmupFrames: 4, downgradeSustainMs: 100000, maxFrameMs: 250 });
  for (let i = 0; i < 10; i += 1) g.update(16);
  g.update(10000); // 탭 전환 등 이상치 → 250ms 로 클램프
  const st = g.getStats();
  check('outlier frameMs clamped to maxFrameMs (avg = (16*3+250)/4 = 74.5)', near(st.avgFrameMs, 74.5, 0.01) && st.avgFrameMs <= 250);
  const framesBefore = st.frames;
  check('invalid frameMs ignored (NaN/Inf/0/-5/string/null/undefined)', g.update(NaN) === 'HIGH' && g.update(Infinity) === 'HIGH' && g.update(0) === 'HIGH'
    && g.update(-5) === 'HIGH' && g.update('16') === 'HIGH' && g.update(null) === 'HIGH' && g.update(undefined) === 'HIGH');
  check('invalid frames did not advance counters/buffer', g.getStats().frames === framesBefore && g.getStats().samples === 4);
  g.dispose();
}

{
  // 10-5) 콜백 예외 격리 + reset + dispose 멱등
  let calls = 0;
  const g = createAdaptiveQualityGovernor({ ...CFG, onChange: () => { calls += 1; throw new Error('boom'); } });
  let f = 0;
  for (let i = 0; i < 60; i += 1) { f += 1; if (g.update(30) === 'MEDIUM') break; }
  check('throwing onChange isolated: tier still changed', g.getTier() === 'MEDIUM' && calls === 1 && g.getStats().callbackErrors === 1);
  for (let i = 0; i < 20; i += 1) g.update(30);
  check('governor continues after callback error (→LOW, errors 2)', g.getTier() === 'LOW' && g.getStats().callbackErrors === 2);

  check('reset() → HIGH · counters cleared · transitions cleared', g.reset() === 'HIGH' && g.getTier() === 'HIGH' && g.getStats().frames === 0
    && g.getStats().changes === 0 && g.getStats().transitions.length === 0 && g.getStats().samples === 0 && g.getStats().callbackErrors === 0);
  check('reset() idempotent → HIGH', g.reset() === 'HIGH' && g.getTier() === 'HIGH');
  for (let i = 0; i < 20; i += 1) g.update(16);
  check('after reset fast frames keep HIGH', g.getTier() === 'HIGH' && g.getStats().frames === 20);

  // dispose
  for (let i = 0; i < 13; i += 1) g.update(30);
  check('downgraded once more before dispose', g.getTier() === 'MEDIUM' && g.getStats().changes === 1 && g.getStats().callbackErrors === 1);
  const callsBeforeDispose = calls;
  const rep1 = g.dispose();
  check('governor dispose report', rep1 && rep1.disposed === true && rep1.tier === 'MEDIUM' && rep1.frames === 33 && rep1.changes === 1 && Array.isArray(rep1.transitions) && rep1.transitions.length === 1 && Object.isFrozen(rep1));
  check('governor isDisposed', g.isDisposed() === true);
  const rep2 = g.dispose();
  check('governor dispose idempotent (same report object)', rep2 === rep1);
  check('after dispose: update/getTier/getBudget/getStats/reset → null', g.update(16) === null && g.getTier() === null && g.getBudget() === null && g.getStats() === null && g.reset() === null);
  check('after dispose: onChange never fires again', calls === callsBeforeDispose && g.update(30) === null && calls === callsBeforeDispose);
}

{
  // 10-6) 결정론 — 같은 시퀀스 = 같은 전이
  const seq = [];
  for (let i = 0; i < 30; i += 1) seq.push(30);
  for (let i = 0; i < 80; i += 1) seq.push(12);
  const run = () => { const g = createAdaptiveQualityGovernor(CFG); const out = []; for (const ms of seq) out.push(g.update(ms)); const tr = g.getStats().transitions.map((t) => t.from + '>' + t.to + '@' + t.frame); g.dispose(); return { out, tr }; };
  const a = run(); const b = run();
  check('governor deterministic across identical sequences', JSON.stringify(a.tr) === JSON.stringify(b.tr) && JSON.stringify(a.out) === JSON.stringify(b.out) && a.tr.length >= 1);
  // 전이 로그 상한 16
  const g2 = createAdaptiveQualityGovernor({ windowSize: 4, warmupFrames: 0, downgradeSustainMs: 0, upgradeSustainMs: 0, cooldownMs: 0 });
  for (let i = 0; i < 12; i += 1) { for (let k = 0; k < 4; k += 1) g2.update(40); for (let k = 0; k < 4; k += 1) g2.update(10); }
  const s2 = g2.getStats();
  check('transition log capped at 16 & changes counted all', s2.transitions.length <= 16 && s2.changes > 16 && s2.transitions.length === 16);
  g2.dispose();
}

/* ════════════════ 11. 전체 생성 자원 합계 — 모두 정확히 1회 해제 ════════════════ */
check('every created geometry/material disposed exactly once', created.geo.length >= 8 && created.mat.length >= 8
  && created.geo.every((g) => g.disposeCount === 1) && created.mat.every((m) => m.disposeCount === 1));

/* ════════════════ 12. DOT 리뷰 반영 회귀 — dispose 예외 격리 (실제 THREE r147) ════════════════ */
{
  const require = createRequire(import.meta.url);
  const realThree = require('../tools/darkchoco-v4/vendor/three.min.js');
  check('실제 THREE r147 로드', realThree.REVISION === '147');
  // 빛내림 — 재질 dispose 리스너 예외에도 자식 2개 제거 · 지오메트리 2개 해제 · 보고서 보존
  const h = createGodRayShafts(realThree, { preset: 'temple' });
  check('빛내림: 자식 2개(빛기둥 mesh + 먼지 points)', h.group.children.length === 2 && !!h.dust);
  const parent = new realThree.Scene();
  parent.add(h.group);
  let geoDisposed = 0;
  h.geometry.addEventListener('dispose', () => { geoDisposed += 1; });
  if (h.dust) h.dust.geometry.addEventListener('dispose', () => { geoDisposed += 1; });
  h.material.addEventListener('dispose', () => { throw new Error('godray material dispose boom'); });
  if (h.dust) h.dust.material.addEventListener('dispose', () => { throw new Error('godray dust material dispose boom'); });
  const rep = h.dispose();
  check('빛내림: 재질 2건 예외에도 지오메트리 2개 해제 · 자식 0 · 부모 분리', geoDisposed === 2 && rep.geometries === 2 && rep.materials === 0 && rep.errors >= 2 && h.group.children.length === 0 && h.group.parent === null && parent.children.length === 0 && h.isDisposed() === true);
  check('빛내림: 동일 동결 보고서 · 재호출 멱등', Object.isFrozen(rep) && h.dispose() === rep && geoDisposed === 2);
  // 빛내림 — 지오메트리 dispose 리스너가 던져도 재질은 해제 · 자식 제거
  const h2 = createGodRayShafts(realThree, { preset: 'torch', dustCount: 0 });
  let matDisposed = 0;
  h2.material.addEventListener('dispose', () => { matDisposed += 1; });
  h2.geometry.addEventListener('dispose', () => { throw new Error('godray geometry dispose boom'); });
  const rep2 = h2.dispose();
  check('빛내림: 지오메트리 예외에도 재질 해제 · 자식 0 · 보고서 보존', matDisposed === 1 && rep2.materials === 1 && rep2.geometries === 0 && rep2.errors >= 1 && h2.group.children.length === 0 && h2.isDisposed() === true && h2.dispose() === rep2);
  // 비네팅 — 재질 dispose 리스너 예외에도 지오메트리 해제 · 자식 0 · 보고서 보존
  const v = createVignetteOverlay(realThree, { mode: 'damage' });
  let vGeoDisposed = 0;
  v.geometry.addEventListener('dispose', () => { vGeoDisposed += 1; });
  v.material.addEventListener('dispose', () => { throw new Error('vignette material dispose boom'); });
  const vRep = v.dispose();
  check('비네팅: 재질 예외에도 지오메트리 해제 · 자식 0 · 보고서 보존', vGeoDisposed === 1 && vRep.geometries === 1 && vRep.materials === 0 && vRep.errors >= 1 && v.scene.children.length === 0 && v.isDisposed() === true && v.dispose() === vRep && Object.isFrozen(vRep));
}

console.log(`\nPOSTFX_GOV_V47 TESTS: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
