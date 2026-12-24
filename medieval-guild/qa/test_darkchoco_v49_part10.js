// test_darkchoco_v49_part10.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.8 (차기 10탄 · 피날레)
//   「이방성 갑옷/무기 메탈릭 하이라이트 · 던전 용암/심연 바닥 반사광 · 3D 쇼크웨이브 & 착지/돌진 먼지 파동」 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_v49_part10.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · 정적 규율(no Math.random · import 0 · no window/document/eval · no bare require · no WebGLRenderTarget/HalfFloatType)
//  · ① AnisoArmorMetalV49 — 프리셋(steel/gold/blade) · CPU 미러(이방성 스펙큘러/브러시 스트리크/스윕 글린트/프레넬) ·
//       실제 r147 ShaderChunk 주입(멱등·앵커) · 실 onBeforeCompile(8 uniform · 훅 체이닝 · 캐시 키 · group traverse · basic 스킵 · dispose 원복)
//  · ② DungeonUnderGlowV49 — 구역 프리셋(crypt/blood/boss) · CPU 미러(높이 감쇠/방사 반경/면 가중/일렁임/색 보간) ·
//       실제 r147 주입 · 실 onBeforeCompile(6 uniform · 캐시 키 · setZone/setOrigin 전수 · dispose 원복)
//  · ③ ShockwaveDustV49 — 옵션 fail-closed · emit 검증 · 링/퍼프 자세 미러 · 단일 InstancedMesh(토러스 1200 + 이코 240 = 1440 verts) ·
//       aKind/aSeed/aAlpha/aTint · slam/land/dash 인스턴스 수(21/12/9) · 만료·용량·결정론 · opacity/enabled · dispose
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import V49, {
  MODULE_ID, MODULE_VERSION,
  ANISO_PRESETS, ANISO_DEFAULTS, ANISO_RANGES, ANISO_UNIFORM_NAMES, ANISO_SHADER_SOURCES,
  injectAnisoVertex, injectAnisoFragment, normalizeAnisoOptions, anisoStreakCPU, anisoGlintCPU, anisoSampleCPU, anisoApplyCPU,
  createAnisoArmorMetal, AnisoArmorMetalV49,
  UNDERGLOW_ZONES, UNDERGLOW_PRESETS, UNDERGLOW_DEFAULTS, UNDERGLOW_RANGES, UNDERGLOW_UNIFORM_NAMES, UNDERGLOW_SHADER_SOURCES,
  injectGlowVertex, injectGlowFragment, normalizeGlowOptions, glowNoise2CPU, underGlowSampleCPU, underGlowApplyCPU,
  createDungeonUnderGlow, DungeonUnderGlowV49,
  SHOCKWAVE_KINDS, SHOCKWAVE_PRESETS, SHOCKWAVE_DEFAULTS, SHOCKWAVE_RANGES, SHOCKWAVE_UNIFORM_NAMES,
  SHOCKWAVE_VERTEX_SHADER, SHOCKWAVE_FRAGMENT_SHADER, SHOCKWAVE_SHADER_SOURCES, SHOCKWAVE_RING_TUBE,
  normalizeShockwaveOptions, validateShockwaveEmit, shockwaveRingPoseCPU, shockwavePuffPoseCPU,
  createShockwaveDust, ShockwaveDustV49,
} from '../src/dungeon/darkchoco_lava_aniso_shockwave_v49.js';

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
const fract = (x) => x - Math.floor(x);
const isFrozenDeep = (o) => { if (!o || typeof o !== 'object') return true; if (!Object.isFrozen(o)) return false; return Object.keys(o).every((k) => isFrozenDeep(o[k])); };
const srgbToLinearT = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const hexLin = (hex) => { const n = parseInt(hex.slice(1), 16); return [srgbToLinearT(((n >> 16) & 255) / 255), srgbToLinearT(((n >> 8) & 255) / 255), srgbToLinearT((n & 255) / 255)]; };
const vn = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vmul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vrot = (v, axis, ang) => {
  const c = Math.cos(ang); const s = Math.sin(ang);
  return vadd(vadd(vmul(v, c), vmul(vcross(axis, v), s)), vmul(axis, vdot(axis, v) * (1 - c)));
};
const SRC = readFileSync(new URL('../src/dungeon/darkchoco_lava_aniso_shockwave_v49.js', import.meta.url), 'utf8');
const RING_V = 1200; const PUFF_V = 240; const TOTAL_V = RING_V + PUFF_V;

/* ════════════════════ 1. 정적 규율 · 모듈 규격 ════════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('no Math.random', !/Math\.random\s*\(/.test(SRC));
check('no window/document/eval/new Function', !/\bwindow\./.test(SRC) && !/\bdocument\./.test(SRC) && !/\beval\s*\(/.test(SRC) && !/new Function\s*\(/.test(SRC));
check('zero imports / zero require (pure injected module)', !/^\s*import\s/m.test(SRC) && !/\brequire\s*\(/.test(SRC));
check('no WebGLRenderTarget / HalfFloatType usage', !/WebGLRenderTarget/.test(SRC) && !/HalfFloatType/.test(SRC));
check('module id/version', MODULE_ID === 'darkchoco_lava_aniso_shockwave_v49' && MODULE_VERSION === '49.8.0');
check('default export carries all three builders + mirrors', V49 && V49.createAnisoArmorMetal === createAnisoArmorMetal
  && V49.createDungeonUnderGlow === createDungeonUnderGlow && V49.createShockwaveDust === createShockwaveDust
  && V49.injectAnisoVertex === injectAnisoVertex && V49.injectGlowFragment === injectGlowFragment
  && V49.anisoSampleCPU === anisoSampleCPU && V49.underGlowSampleCPU === underGlowSampleCPU && V49.shockwaveRingPoseCPU === shockwaveRingPoseCPU);
check('brief name handles exist & wired', ['AnisoArmorMetalV49', 'DungeonUnderGlowV49', 'ShockwaveDustV49'].every((k) => V49[k] && Object.isFrozen(V49[k]) && typeof V49[k].create === 'function'));
check('AnisoArmorMetalV49 handle', AnisoArmorMetalV49.id === 'AnisoArmorMetalV49' && AnisoArmorMetalV49.create === createAnisoArmorMetal
  && AnisoArmorMetalV49.defaults === ANISO_DEFAULTS && AnisoArmorMetalV49.ranges === ANISO_RANGES
  && AnisoArmorMetalV49.presets === ANISO_PRESETS && AnisoArmorMetalV49.programKey === 'v49-aniso-armor-metal-1');
check('DungeonUnderGlowV49 handle', DungeonUnderGlowV49.id === 'DungeonUnderGlowV49' && DungeonUnderGlowV49.create === createDungeonUnderGlow
  && DungeonUnderGlowV49.defaults === UNDERGLOW_DEFAULTS && DungeonUnderGlowV49.ranges === UNDERGLOW_RANGES
  && DungeonUnderGlowV49.zones === UNDERGLOW_ZONES && DungeonUnderGlowV49.presets === UNDERGLOW_PRESETS
  && DungeonUnderGlowV49.programKey === 'v49-dungeon-under-glow-1');
check('ShockwaveDustV49 handle', ShockwaveDustV49.id === 'ShockwaveDustV49' && ShockwaveDustV49.create === createShockwaveDust
  && ShockwaveDustV49.defaults === SHOCKWAVE_DEFAULTS && ShockwaveDustV49.ranges === SHOCKWAVE_RANGES
  && ShockwaveDustV49.kinds === SHOCKWAVE_KINDS && ShockwaveDustV49.presets === SHOCKWAVE_PRESETS
  && ShockwaveDustV49.shaderSources === SHOCKWAVE_SHADER_SOURCES && ShockwaveDustV49.ringTube === 0.055);
check('constants deeply frozen', isFrozenDeep(ANISO_PRESETS) && isFrozenDeep(ANISO_DEFAULTS) && isFrozenDeep(ANISO_RANGES) && isFrozenDeep(ANISO_SHADER_SOURCES)
  && isFrozenDeep(UNDERGLOW_PRESETS) && isFrozenDeep(UNDERGLOW_DEFAULTS) && isFrozenDeep(UNDERGLOW_RANGES) && isFrozenDeep(UNDERGLOW_SHADER_SOURCES)
  && isFrozenDeep(SHOCKWAVE_PRESETS) && isFrozenDeep(SHOCKWAVE_DEFAULTS) && isFrozenDeep(SHOCKWAVE_RANGES) && isFrozenDeep(SHOCKWAVE_SHADER_SOURCES)
  && isFrozenDeep(SHOCKWAVE_KINDS) && isFrozenDeep(UNDERGLOW_ZONES));
check('KINDS/ZONES exact', JSON.stringify(SHOCKWAVE_KINDS) === JSON.stringify(['slam', 'land', 'dash']) && JSON.stringify(UNDERGLOW_ZONES) === JSON.stringify(['crypt', 'blood', 'boss']));
check('uniform name lists', ANISO_UNIFORM_NAMES.length === 8 && ANISO_UNIFORM_NAMES.indexOf('uAnisoAxis') >= 0 && ANISO_UNIFORM_NAMES.indexOf('uAnisoTime') >= 0
  && UNDERGLOW_UNIFORM_NAMES.length === 6 && UNDERGLOW_UNIFORM_NAMES.indexOf('uGlowMeta') >= 0
  && SHOCKWAVE_UNIFORM_NAMES.length === 1 && SHOCKWAVE_UNIFORM_NAMES[0] === 'uSwOpacity');
check('aniso presets distinct (steel/gold/blade)', ANISO_PRESETS.steel.color !== ANISO_PRESETS.gold.color && ANISO_PRESETS.gold.color !== ANISO_PRESETS.blade.color
  && ANISO_PRESETS.blade.anisotropy > ANISO_PRESETS.steel.anisotropy && ANISO_PRESETS.steel.anisotropy > ANISO_PRESETS.gold.anisotropy
  && ANISO_PRESETS.blade.brushFreq > ANISO_PRESETS.steel.brushFreq && ANISO_PRESETS.gold.brushFreq < ANISO_PRESETS.steel.brushFreq);
check('underglow zones distinct (crypt violet · blood red · boss lava)', UNDERGLOW_PRESETS.crypt.colorB !== UNDERGLOW_PRESETS.blood.colorB
  && UNDERGLOW_PRESETS.blood.colorB !== UNDERGLOW_PRESETS.boss.colorB && UNDERGLOW_PRESETS.boss.intensity > UNDERGLOW_PRESETS.crypt.intensity
  && UNDERGLOW_PRESETS.boss.height > UNDERGLOW_PRESETS.blood.height);
check('shockwave presets scale & counts order (slam > land > dash)', SHOCKWAVE_PRESETS.slam.radius > SHOCKWAVE_PRESETS.land.radius
  && SHOCKWAVE_PRESETS.land.radius > SHOCKWAVE_PRESETS.dash.radius && SHOCKWAVE_PRESETS.slam.rings === 3 && SHOCKWAVE_PRESETS.land.rings === 2 && SHOCKWAVE_PRESETS.dash.rings === 1
  && SHOCKWAVE_PRESETS.slam.puffs === 18 && SHOCKWAVE_PRESETS.land.puffs === 10 && SHOCKWAVE_PRESETS.dash.puffs === 8
  && SHOCKWAVE_PRESETS.slam.duration > SHOCKWAVE_PRESETS.land.duration && SHOCKWAVE_PRESETS.land.duration > SHOCKWAVE_PRESETS.dash.duration);
check('SHOCKWAVE_SHADER_SOURCES mirror', SHOCKWAVE_SHADER_SOURCES.vertex === SHOCKWAVE_VERTEX_SHADER && SHOCKWAVE_SHADER_SOURCES.fragment === SHOCKWAVE_FRAGMENT_SHADER
  && SHOCKWAVE_SHADER_SOURCES.kinds === SHOCKWAVE_KINDS && SHOCKWAVE_RING_TUBE === 0.055);

/* ════════════════════ 2. ① AnisoArmorMetalV49 — 옵션·순수 함수 ════════════════════ */
throwsType(() => normalizeAnisoOptions('x'), TypeError, 'aniso opts: non-object throws');
throwsType(() => normalizeAnisoOptions({ bogus: 1 }), TypeError, 'aniso opts: unknown key throws');
throwsType(() => normalizeAnisoOptions({ preset: 'diamond' }), TypeError, 'aniso opts: unknown preset throws');
throwsType(() => normalizeAnisoOptions({ anisotropy: 2 }), RangeError, 'aniso opts: anisotropy range');
throwsType(() => normalizeAnisoOptions({ highlightStrength: -1 }), RangeError, 'aniso opts: highlightStrength range');
throwsType(() => normalizeAnisoOptions({ brushFreq: 0 }), RangeError, 'aniso opts: brushFreq range');
throwsType(() => normalizeAnisoOptions({ brushContrast: 1.5 }), RangeError, 'aniso opts: brushContrast range');
throwsType(() => normalizeAnisoOptions({ fresnelPower: 0 }), RangeError, 'aniso opts: fresnelPower range');
throwsType(() => normalizeAnisoOptions({ fresnelStrength: 9 }), RangeError, 'aniso opts: fresnelStrength range');
throwsType(() => normalizeAnisoOptions({ sweepSpeed: 9 }), RangeError, 'aniso opts: sweepSpeed range');
throwsType(() => normalizeAnisoOptions({ sweepWidth: 0 }), RangeError, 'aniso opts: sweepWidth range');
throwsType(() => normalizeAnisoOptions({ sweepPeriod: 0.1 }), RangeError, 'aniso opts: sweepPeriod range');
throwsType(() => normalizeAnisoOptions({ glintStrength: 9 }), RangeError, 'aniso opts: glintStrength range');
throwsType(() => normalizeAnisoOptions({ metalFloor: -0.1 }), RangeError, 'aniso opts: metalFloor range');
throwsType(() => normalizeAnisoOptions({ anisotropy: NaN }), TypeError, 'aniso opts: NaN throws');
throwsType(() => normalizeAnisoOptions({ axis: [0, 0, 0] }), RangeError, 'aniso opts: zero axis throws');
throwsType(() => normalizeAnisoOptions({ axis: [1, 2] }), TypeError, 'aniso opts: bad axis throws');
throwsType(() => normalizeAnisoOptions({ lightDir: [0, 0, 0] }), RangeError, 'aniso opts: zero lightDir throws');
throwsType(() => normalizeAnisoOptions({ color: 'silver' }), TypeError, 'aniso opts: color hex');
throwsType(() => normalizeAnisoOptions({ fresnelColor: '#12345' }), TypeError, 'aniso opts: fresnelColor hex');
throwsType(() => normalizeAnisoOptions({ name: '' }), TypeError, 'aniso opts: empty name');
{
  const o = normalizeAnisoOptions({ preset: 'gold', anisotropy: 0.9, color: '#ff0000', axis: [0, 2, 0] });
  check('aniso opts: gold preset inherited & override · normalized axis · frozen', Object.isFrozen(o) && o.preset === 'gold' && o.anisotropy === 0.9
    && o.brushFreq === ANISO_PRESETS.gold.brushFreq && o.highlightStrength === ANISO_PRESETS.gold.highlightStrength
    && o.fresnelPower === ANISO_PRESETS.gold.fresnelPower && o.sweepPeriod === ANISO_PRESETS.gold.sweepPeriod
    && o.color === '#ff0000' && o.fresnelColor === ANISO_PRESETS.gold.fresnelColor && near(o.axis[1], 1, 1e-9) && o.axis[0] === 0 && o.name === ANISO_DEFAULTS.name);
  const d = normalizeAnisoOptions();
  check('aniso opts: defaults = steel preset', d.preset === 'steel' && d.anisotropy === ANISO_PRESETS.steel.anisotropy && d.brushFreq === ANISO_PRESETS.steel.brushFreq
    && d.color === ANISO_PRESETS.steel.color && d.fresnelColor === ANISO_PRESETS.steel.fresnelColor);
  check('aniso defaults frozen & lightDir normalized', Object.isFrozen(ANISO_DEFAULTS) && near(Math.hypot(...ANISO_DEFAULTS.lightDir), 1, 1e-6)
    && near(Math.hypot(...ANISO_DEFAULTS.axis), 1, 1e-6));
}
{
  // anisoStreakCPU
  const a = anisoStreakCPU(0.12, 0.3, 44);
  const b = anisoStreakCPU(0.12, 0.3, 44);
  check('aniso streak: deterministic · in [0,1]', a === b && a >= 0 && a <= 1 && Number.isFinite(a));
  let min = 1; let max = 0;
  for (let i = 0; i < 60; i += 1) { const v = anisoStreakCPU(i * 0.031, 0.1, 44); if (v < min) min = v; if (v > max) max = v; }
  check('aniso streak: varies across brush (min<max · range spread)', max - min > 0.2 && min >= 0 && max <= 1);
  check('aniso streak: freq changes pattern', anisoStreakCPU(0.12, 0.3, 44) !== anisoStreakCPU(0.12, 0.3, 88));

  // anisoGlintCPU
  const g0 = anisoGlintCPU(0.5 * 2.6, 0, { preset: 'blade' }); // sw = fract(0.5) - 0.5 = 0 → 1
  check('aniso glint: peak 1 at band center · falls off away', near(g0, 1, 1e-9) && anisoGlintCPU(0.5 * 2.6 + 0.15 * 2.6, 0, { preset: 'blade' }) < 0.6
    && anisoGlintCPU(0.5 * 2.6, 0.4, { preset: 'blade' }) < 0.2);
  check('aniso glint: moves with time (periodic)', anisoGlintCPU(1.0, 0, { preset: 'blade' }) > 0.05 && anisoGlintCPU(1.0, 0.5, { preset: 'blade' }) < 0.2);
  check('aniso glint: range [0,1]', [0, 0.3, 1.1, 2.7].every((t) => { const v = anisoGlintCPU(0.7, t, {}); return v >= 0 && v <= 1; }));
}
{
  // anisoSampleCPU — 거울 반사 자세(정규화)
  const preset = 'steel';
  const L = vn(ANISO_PRESETS.steel.lightDir);
  const V = vn([0, 0.05, 1]);
  const H = vn(vadd(L, V));
  let T = vsub([0, 1, 0], vmul(H, vdot([0, 1, 0], H))); T = vn(T);
  const mirror = anisoSampleCPU({ normal: H, viewDir: V, tangent: T, lightDir: L, position: [0, 0.2, 0.3], roughness: 0.3, metalness: 0.9, time: 0.2 }, { preset });
  check('aniso sample: mirror pose produces metallic highlight (spec > 0.1 · add>0.1)', mirror.spec > 0.1 && mirror.add[0] > 0.1 && mirror.add[2] > mirror.add[0], mirror);
  check('aniso sample: frozen result · deterministic', Object.isFrozen(mirror) && Object.isFrozen(mirror.add)
    && JSON.stringify(anisoSampleCPU({ normal: H, viewDir: V, tangent: T, lightDir: L, position: [0, 0.2, 0.3], roughness: 0.3, metalness: 0.9, time: 0.2 }, { preset })) === JSON.stringify(mirror));
  const off = anisoSampleCPU({ normal: vn([1, 0, 0]), viewDir: V, tangent: [0, 1, 0], lightDir: L, position: [0, 0.2, 0.3], roughness: 0.3, metalness: 0.9, time: 0.2 }, { preset });
  check('aniso sample: off-mirror spec ~0 but fresnel rim > 0 (grazing)', off.spec < 0.01 && off.fresnel > 0.1 && off.fresnel > mirror.fresnel, off);
  const facing = anisoSampleCPU({ normal: [0, 0, 1], viewDir: [0, 0, 1], tangent: [0, 1, 0], lightDir: L, position: [0, 0, 0], roughness: 0.3, metalness: 0.9, time: 0.2 }, { preset });
  check('aniso sample: fresnel is 0 when facing (N·V=1) · 1 at perpendicular', facing.fresnel < 1e-6 && near(off.fres, 1, 1e-9));
  // 이방성 스트레치(결 T 방향 20° 기울임 — B·H=0 유지)
  const B = vn(vcross(H, T));
  const Ht = vn(vrot(H, B, 20 * Math.PI / 180));
  const high = anisoSampleCPU({ normal: Ht, viewDir: V, tangent: T, lightDir: L, position: [0, 0.2, 0.3], roughness: 0.3, metalness: 0.9, time: 0.2 }, { preset });
  const iso = anisoSampleCPU({ normal: Ht, viewDir: V, tangent: T, lightDir: L, position: [0, 0.2, 0.3], roughness: 0.3, metalness: 0.9, time: 0.2 }, { preset, anisotropy: 0 });
  check('aniso sample: highlight stretches along brush axis T (high aniso ≫ isotropic off-mirror along T)', high.spec > iso.spec * 2 && high.spec > 0.05, { high: high.spec, iso: iso.spec });
  // 하이라이트 강도·금속도
  const x2 = anisoSampleCPU({ normal: H, viewDir: V, tangent: T, lightDir: L, position: [0, 0.2, 0.3], roughness: 0.3, metalness: 0.9, time: 0.2 }, { preset, highlightStrength: 2 });
  check('aniso sample: highlightStrength scales spec linearly', near(x2.spec, mirror.spec * (2 / ANISO_PRESETS.steel.highlightStrength), 1e-6));
  const nonMetal = anisoSampleCPU({ normal: H, viewDir: V, tangent: T, lightDir: L, position: [0, 0.2, 0.3], roughness: 0.3, metalness: 0, time: 0.2 }, { preset });
  check('aniso sample: metalFloor keeps non-metal faint (metalMix = metalFloor)', near(nonMetal.metal, ANISO_PRESETS.steel.metalFloor, 1e-9) && nonMetal.spec < mirror.spec * 0.4);
  // disabled → zero add
  const dis = anisoSampleCPU({ normal: H, viewDir: V, tangent: T, lightDir: L, position: [0, 0.2, 0.3], roughness: 0.3, metalness: 0.9, time: 0.2 }, { preset, enabled: false });
  check('aniso sample: disabled → zero add', dis.add[0] === 0 && dis.add[1] === 0 && dis.add[2] === 0);
  // 색 배수
  const red = anisoSampleCPU({ normal: H, viewDir: V, tangent: T, lightDir: L, position: [0, 0.2, 0.3], roughness: 0.3, metalness: 0.9, time: 0.2 }, { preset, color: '#ff0000', fresnelColor: '#0000ff' });
  check('aniso sample: color drives highlight channels · fresnelColor separate', red.spec > 0 && red.add[0] > red.add[1] && near(red.add[1], 0, 1e-6) && red.add[2] > 0 && near(red.add[2], red.fresnel, 1e-9));
  // glint peak in add
  const gl = anisoSampleCPU({ normal: H, viewDir: V, tangent: T, lightDir: L, position: [0, 0.2, 0.3], roughness: 0.3, metalness: 0.9, time: 0.0 }, { preset: 'blade' });
  const swAlong = (fract(0.0) + 0.5) * ANISO_PRESETS.blade.sweepPeriod; // sw=0 지점
  const gl2 = anisoSampleCPU({ normal: H, viewDir: V, tangent: T, lightDir: L, position: [0, swAlong, 0], roughness: 0.3, metalness: 0.9, time: 0.0 }, { preset: 'blade' });
  check('aniso sample: glint band brightens the brush at sweep position', gl2.glint > 0 && gl2.glint > gl.glint, { g0: gl.glint, g1: gl2.glint });
  // apply
  const ap = anisoApplyCPU([0.2, 0.2, 0.2], { normal: H, viewDir: V, tangent: T, lightDir: L, position: [0, 0.2, 0.3], roughness: 0.3, metalness: 0.9, time: 0.2 }, { preset });
  check('aniso apply: rgb + add', near(ap[0], 0.2 + mirror.add[0], 1e-9) && near(ap[1], 0.2 + mirror.add[1], 1e-9) && near(ap[2], 0.2 + mirror.add[2], 1e-9)
    && anisoApplyCPU([0.2, 0.2, 0.2], { normal: H, viewDir: V, tangent: T, lightDir: L }, { preset, enabled: false }).every((v) => near(v, 0.2, 1e-12)));
}

/* ── aniso r147 ShaderChunk 주입 ── */
{
  const vSrc = THREE.ShaderChunk.meshphysical_vert;
  const fSrc = THREE.ShaderChunk.meshphysical_frag;
  check('r147 anchors present: vertex common/project_vertex · fragment common/output_fragment', vSrc.indexOf('#include <common>') >= 0 && vSrc.indexOf('#include <project_vertex>') >= 0
    && fSrc.indexOf('#include <common>') >= 0 && fSrc.indexOf('#include <output_fragment>') >= 0);
  const vOut = injectAnisoVertex(vSrc);
  check('aniso inject vertex: uniforms + varyings added', ['uniform vec3 uAnisoAxis;', 'uniform vec3 uAnisoLightDir;', 'varying vec3 v49AnisoPos;', 'varying vec3 v49AnisoTView;', 'varying vec3 v49AnisoLView;'].every((s) => vOut.indexOf(s) >= 0));
  check('aniso inject vertex: view-space tangent (instancing aware) · light dir · object pos', vOut.indexOf('#ifdef USE_INSTANCING') >= 0 && vOut.indexOf('( modelViewMatrix * vec4( v49AnisoAxisW, 0.0 ) ).xyz') >= 0
    && vOut.indexOf('( viewMatrix * vec4( uAnisoLightDir, 0.0 ) ).xyz') >= 0 && vOut.indexOf('v49AnisoPos = transformed;') >= 0);
  check('aniso inject vertex: ordering after anchors · idempotent', vOut.indexOf('varying vec3 v49AnisoPos;') > vOut.indexOf('#include <common>') && vOut.indexOf('v49AnisoPos = transformed;') > vOut.indexOf('#include <project_vertex>')
    && injectAnisoVertex(vOut) === vOut);
  const fOut = injectAnisoFragment(fSrc);
  check('aniso inject fragment: uniforms + varyings + helpers added', ['uniform vec4 uAnisoParams;', 'uniform vec4 uAnisoParams2;', 'uniform vec4 uAnisoParams3;', 'uniform vec3 uAnisoColor;', 'uniform vec3 uAnisoFresnelColor;', 'uniform float uAnisoTime;', 'varying vec3 v49AnisoPos;', 'float v49AnisoHash(', 'float v49AnisoStreak('].every((s) => fOut.indexOf(s) >= 0));
  check('aniso inject fragment: anisotropic GGX (at small along B · ab wide along T) + brush + glint + fresnel + additive', fOut.indexOf('( v49ATh * v49ATh ) / ( v49Ab * v49Ab ) + ( v49ABh * v49ABh ) / ( v49At * v49At )') >= 0
    && fOut.indexOf('roughnessFactor') >= 0 && fOut.indexOf('metalnessFactor') >= 0 && fOut.indexOf('uAnisoParams3.w > 0.5') >= 0 && fOut.indexOf('gl_FragColor.rgb += v49Add;') >= 0);
  check('aniso inject fragment: injection after output_fragment · idempotent', fOut.indexOf('gl_FragColor.rgb += v49Add;') > fOut.indexOf('#include <output_fragment>') && injectAnisoFragment(fOut) === fOut);
  throwsType(() => injectAnisoVertex(123), TypeError, 'aniso inject vertex: non-string throws');
  throwsType(() => injectAnisoVertex('void main(){}'), Error, 'aniso inject vertex: missing anchors throws');
  throwsType(() => injectAnisoVertex('#include <common>\nvoid main(){}'), Error, 'aniso inject vertex: missing project_vertex anchor throws');
  throwsType(() => injectAnisoFragment(null), TypeError, 'aniso inject fragment: non-string throws');
  throwsType(() => injectAnisoFragment('#include <output_fragment>\nvoid main(){}'), Error, 'aniso inject fragment: missing common anchor throws');
  throwsType(() => injectAnisoFragment('#include <common>\nvoid main(){}'), Error, 'aniso inject fragment: missing output_fragment anchor throws');
}

/* ── 실 r147 createAnisoArmorMetal ── */
throwsType(() => createAnisoArmorMetal(null), TypeError, 'aniso create: null THREE throws');
throwsType(() => createAnisoArmorMetal({}), TypeError, 'aniso create: THREE without ctors throws');
{
  const a = createAnisoArmorMetal(THREE, {});
  const st = a.getState();
  check('aniso default state', st.preset === 'steel' && st.anisotropy === ANISO_PRESETS.steel.anisotropy && st.brushFreq === ANISO_PRESETS.steel.brushFreq && st.brushContrast === ANISO_PRESETS.steel.brushContrast
    && st.highlightStrength === ANISO_PRESETS.steel.highlightStrength && st.fresnelPower === ANISO_PRESETS.steel.fresnelPower && st.fresnelStrength === ANISO_PRESETS.steel.fresnelStrength
    && st.sweepWidth === ANISO_PRESETS.steel.sweepWidth && st.glintStrength === ANISO_PRESETS.steel.glintStrength && st.sweepSpeed === ANISO_PRESETS.steel.sweepSpeed
    && st.sweepPeriod === ANISO_PRESETS.steel.sweepPeriod && st.metalFloor === ANISO_PRESETS.steel.metalFloor && st.color === ANISO_PRESETS.steel.color
    && st.fresnelColor === ANISO_PRESETS.steel.fresnelColor && st.enabled === true && st.time === 0 && st.attached === 0 && st.compiled === 0 && st.disposed === false);
  check('aniso uniforms: axis/lightDir normalized Vector3 · params Vector4 packing · colors linear · time 0', near(a.uniforms.uAnisoAxis.value.length(), 1, 1e-6) && near(a.uniforms.uAnisoLightDir.value.length(), 1, 1e-6)
    && a.uniforms.uAnisoParams.value.x === ANISO_PRESETS.steel.anisotropy && a.uniforms.uAnisoParams.value.y === ANISO_PRESETS.steel.brushFreq && a.uniforms.uAnisoParams.value.z === ANISO_PRESETS.steel.brushContrast && a.uniforms.uAnisoParams.value.w === ANISO_PRESETS.steel.highlightStrength
    && a.uniforms.uAnisoParams2.value.x === ANISO_PRESETS.steel.fresnelPower && a.uniforms.uAnisoParams2.value.y === ANISO_PRESETS.steel.fresnelStrength && a.uniforms.uAnisoParams2.value.z === ANISO_PRESETS.steel.sweepWidth && a.uniforms.uAnisoParams2.value.w === ANISO_PRESETS.steel.glintStrength
    && a.uniforms.uAnisoParams3.value.x === ANISO_PRESETS.steel.sweepSpeed && a.uniforms.uAnisoParams3.value.y === ANISO_PRESETS.steel.sweepPeriod && a.uniforms.uAnisoParams3.value.z === ANISO_PRESETS.steel.metalFloor && a.uniforms.uAnisoParams3.value.w === 1
    && near(a.uniforms.uAnisoColor.value.r, hexLin(ANISO_PRESETS.steel.color)[0], 1e-6) && near(a.uniforms.uAnisoFresnelColor.value.b, hexLin(ANISO_PRESETS.steel.fresnelColor)[2], 1e-6) && a.uniforms.uAnisoTime.value === 0);
  check('aniso stats: 0 drawcalls · 0 textures · 8 mapped uniforms · frozen · no half float', Object.isFrozen(a.stats) && a.stats.drawCallsAdded === 0 && a.stats.textures === 0
    && a.stats.mappedUniforms === 8 && a.stats.attachedMaterials === 0 && a.stats.halfFloatUsed === false);

  const mat = new THREE.MeshStandardMaterial({ color: 0x8fa0b8, roughness: 0.3, metalness: 0.9 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
  const origOB = mat.onBeforeCompile;
  const v0 = mat.version;
  check('aniso attach(mesh) → 1 · onBeforeCompile replaced · needsUpdate bumped', a.attach(mesh) === 1 && mat.onBeforeCompile !== origOB && mat.version > v0);
  check('aniso attach: cache key carries v49 marker', String(mat.customProgramCacheKey()).indexOf('v49_aniso_armor_metal_v1') >= 0);
  check('aniso attach: double attach idempotent (0)', a.attach(mesh) === 0 && a.getState().attached === 1);
  const shader = { vertexShader: THREE.ShaderChunk.meshphysical_vert, fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  mat.onBeforeCompile(shader);
  check('aniso compile: vertex/fragment patched', shader.vertexShader.indexOf('v49AnisoPos') >= 0 && shader.fragmentShader.indexOf('uAnisoFresnelColor') >= 0);
  check('aniso compile: 8 uniforms bound to shared objects', ANISO_UNIFORM_NAMES.every((k) => shader.uniforms[k] === a.uniforms[k]));
  check('aniso compile: count 1 · same shader not double-injected', a.getState().compiled === 1 && (shader.fragmentShader.match(/gl_FragColor\.rgb \+= v49Add;/g) || []).length === 1);
  mat.onBeforeCompile(shader);
  const shader2 = { vertexShader: THREE.ShaderChunk.meshphysical_vert, fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  mat.onBeforeCompile(shader2);
  check('aniso compile: fresh shader counts 2', a.getState().compiled === 2 && shader2.uniforms.uAnisoColor === a.uniforms.uAnisoColor);

  const group = new THREE.Group();
  const mats = [new THREE.MeshStandardMaterial(), new THREE.MeshPhysicalMaterial(), new THREE.MeshStandardMaterial()];
  for (const m of mats) group.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), m));
  group.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial()));
  check('aniso attach(group): 3 standard/physical patched · basic skipped', a.attach(group) === 3 && a.getState().attached === 4);
  check('aniso attach(group): basic material untouched', group.children[3].material.onBeforeCompile === THREE.Material.prototype.onBeforeCompile);
  check('aniso detach one material → 1 · restored', a.detach(mats[0]) === 1 && a.getState().attached === 3 && mats[0].onBeforeCompile === THREE.Material.prototype.onBeforeCompile && String(mats[0].customProgramCacheKey() || '').indexOf('v49_') < 0);

  let chained = 0;
  const matC = new THREE.MeshStandardMaterial();
  matC.onBeforeCompile = function custom(sh) { chained += 1; sh.userData = (sh.userData || 0) + 1; };
  const aC = createAnisoArmorMetal(THREE, { preset: 'gold' });
  check('aC (gold) attach material with existing hook', aC.attach(matC) === 1);
  const shC = { vertexShader: THREE.ShaderChunk.meshphysical_vert, fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  matC.onBeforeCompile(shC);
  check('aC: previous onBeforeCompile chained · gold uniforms shared', chained === 1 && shC.userData === 1 && shC.uniforms.uAnisoParams.value.x === ANISO_PRESETS.gold.anisotropy && shC.uniforms.uAnisoColor === aC.uniforms.uAnisoColor);
  aC.dispose();

  // 프리셋·세터 전수
  check('aniso setPreset gold → values/colors swapped', a.setPreset('gold') === 'gold' && a.getState().preset === 'gold' && a.uniforms.uAnisoParams.value.x === ANISO_PRESETS.gold.anisotropy && a.getState().color === ANISO_PRESETS.gold.color && near(a.uniforms.uAnisoColor.value.r, hexLin(ANISO_PRESETS.gold.color)[0], 1e-6));
  check('aniso setPreset blade → highest anisotropy · invalid ignored', a.setPreset('blade') === 'blade' && a.setPreset('diamond') === 'blade' && a.getState().anisotropy === ANISO_PRESETS.blade.anisotropy);
  check('aniso setAnisotropy 0.5 · clamp 9→1 · invalid ignored', a.setAnisotropy(0.5) === 0.5 && a.setAnisotropy(9) === 1 && a.setAnisotropy('x') === 1 && a.uniforms.uAnisoParams.value.x === 1);
  check('aniso setBrushFreq 60 · clamp 0→1 · 999→160', a.setBrushFreq(60) === 60 && a.setBrushFreq(0) === 1 && a.setBrushFreq(999) === 160 && a.uniforms.uAnisoParams.value.y === 160);
  check('aniso setBrushContrast 0.4 · clamp 2→1', a.setBrushContrast(0.4) === 0.4 && a.setBrushContrast(2) === 1);
  check('aniso setHighlightStrength 2 · clamp -1→0', a.setHighlightStrength(2) === 2 && a.setHighlightStrength(-1) === 0);
  check('aniso setFresnelPower 2.5 · clamp 0→0.5', a.setFresnelPower(2.5) === 2.5 && a.setFresnelPower(0) === 0.5);
  check('aniso setFresnelStrength 1.5 · clamp 9→4', a.setFresnelStrength(1.5) === 1.5 && a.setFresnelStrength(9) === 4);
  check('aniso setSweepWidth 0.2 · clamp 0→0.02', a.setSweepWidth(0.2) === 0.2 && a.setSweepWidth(0) === 0.02);
  check('aniso setGlintStrength 1.1 · clamp 9→4', a.setGlintStrength(1.1) === 1.1 && a.setGlintStrength(9) === 4);
  check('aniso setSweepSpeed 0.4 · clamp 9→3', a.setSweepSpeed(0.4) === 0.4 && a.setSweepSpeed(9) === 3);
  check('aniso setSweepPeriod 2.2 · clamp 0.1→0.5', a.setSweepPeriod(2.2) === 2.2 && a.setSweepPeriod(0.1) === 0.5);
  check('aniso setMetalFloor 0.3 · clamp 9→1', a.setMetalFloor(0.3) === 0.3 && a.setMetalFloor(9) === 1);
  check('aniso setAxis normalizes · invalid ignored', JSON.stringify(a.setAxis([1, 0, 1]).map((v) => +v.toFixed(6))) === JSON.stringify([0.707107, 0, 0.707107])
    && JSON.stringify(a.setAxis([0, 0, 0]).map((v) => +v.toFixed(6))) === JSON.stringify([0.707107, 0, 0.707107]));
  check('aniso setLightDir normalizes · invalid ignored', a.setLightDir([0, 3, 4]).join(',') === '0,0.6,0.8' && a.setLightDir('bad').join(',') === '0,0.6,0.8');
  check('aniso setColor/setFresnelColor linear · invalid false', a.setColor('#ff0000') === true && near(a.uniforms.uAnisoColor.value.r, 1, 1e-6) && a.setColor('red') === false
    && a.setFresnelColor('#00ff00') === true && near(a.uniforms.uAnisoFresnelColor.value.g, 1, 1e-6) && a.setFresnelColor(null) === false);
  check('aniso setEnabled false → uniform w 0 · true → 1', a.setEnabled(false) === false && a.uniforms.uAnisoParams3.value.w === 0 && a.setEnabled(true) === true && a.uniforms.uAnisoParams3.value.w === 1);
  check('aniso update dt clamp 0.5→0.25 · seek(t) · invalid ignored', a.update(0.5) === 0.25 && a.getState().time === 0.25 && a.seek(1.7) === 1.7 && a.uniforms.uAnisoTime.value === 1.7 && a.update(NaN) === 1.7 && a.seek('x') === 1.7);

  const mc = a.createMaterial({ color: 0x445566, roughness: 0.25, metalness: 0.9 });
  check('aniso createMaterial patched standard material', mc && mc.isMeshStandardMaterial && String(mc.customProgramCacheKey()).indexOf('v49_') >= 0 && a.getState().attached === 4);
  throwsType(() => a.createMaterial({ bogus: 1 }), TypeError, 'aniso createMaterial unknown param throws');
  throwsType(() => a.createMaterial('x'), TypeError, 'aniso createMaterial non-object throws');

  const rep = a.dispose();
  check('aniso dispose: 4 materials restored · 0 textures · 0 drawcalls · errors 0', rep.disposed === true && rep.materials === 4 && rep.textures === 0 && rep.drawCallsAdded === 0 && rep.halfFloatUsed === false && rep.errors === 0, rep);
  check('aniso dispose: idempotent same report · cache keys restored · state disposed', a.dispose() === rep && String(mat.customProgramCacheKey() || '').indexOf('v49_') < 0 && String(mc.customProgramCacheKey() || '').indexOf('v49_') < 0
    && mat.onBeforeCompile === THREE.Material.prototype.onBeforeCompile && a.getState().disposed === true && a.getState().compiled === 2);
}

/* ════════════════════ 3. ② DungeonUnderGlowV49 — 옵션·순수 함수 ════════════════════ */
throwsType(() => normalizeGlowOptions('x'), TypeError, 'glow opts: non-object throws');
throwsType(() => normalizeGlowOptions({ bogus: 1 }), TypeError, 'glow opts: unknown key throws');
throwsType(() => normalizeGlowOptions({ zone: 'lava' }), TypeError, 'glow opts: unknown zone throws');
throwsType(() => normalizeGlowOptions({ intensity: 5 }), RangeError, 'glow opts: intensity range');
throwsType(() => normalizeGlowOptions({ height: 0 }), RangeError, 'glow opts: height range');
throwsType(() => normalizeGlowOptions({ power: 0 }), RangeError, 'glow opts: power range');
throwsType(() => normalizeGlowOptions({ flicker: 2 }), RangeError, 'glow opts: flicker range');
throwsType(() => normalizeGlowOptions({ noiseScale: 0 }), RangeError, 'glow opts: noiseScale range');
throwsType(() => normalizeGlowOptions({ waveFreq: 0 }), RangeError, 'glow opts: waveFreq range');
throwsType(() => normalizeGlowOptions({ waveSpeed: 9 }), RangeError, 'glow opts: waveSpeed range');
throwsType(() => normalizeGlowOptions({ radius: 99 }), RangeError, 'glow opts: radius range');
throwsType(() => normalizeGlowOptions({ seed: 1.5 }), TypeError, 'glow opts: seed integer throws');
throwsType(() => normalizeGlowOptions({ seed: -1 }), RangeError, 'glow opts: seed range');
throwsType(() => normalizeGlowOptions({ colorA: 'purple' }), TypeError, 'glow opts: colorA hex');
throwsType(() => normalizeGlowOptions({ colorB: '#12345' }), TypeError, 'glow opts: colorB hex');
throwsType(() => normalizeGlowOptions({ name: '' }), TypeError, 'glow opts: empty name');
{
  const o = normalizeGlowOptions({ zone: 'boss', intensity: 2, colorB: '#ff00ff', seed: 12 });
  check('glow opts: boss preset inherited & override · frozen', Object.isFrozen(o) && o.zone === 'boss' && o.intensity === 2 && o.height === UNDERGLOW_PRESETS.boss.height
    && o.power === UNDERGLOW_PRESETS.boss.power && o.flicker === UNDERGLOW_PRESETS.boss.flicker && o.noiseScale === UNDERGLOW_PRESETS.boss.noiseScale
    && o.waveFreq === UNDERGLOW_PRESETS.boss.waveFreq && o.waveSpeed === UNDERGLOW_PRESETS.boss.waveSpeed && o.radius === UNDERGLOW_PRESETS.boss.radius
    && o.colorA === UNDERGLOW_PRESETS.boss.colorA && o.colorB === '#ff00ff' && o.seed === 12 && o.name === UNDERGLOW_DEFAULTS.name);
  const d = normalizeGlowOptions();
  check('glow opts: defaults = crypt preset', d.zone === 'crypt' && d.intensity === UNDERGLOW_PRESETS.crypt.intensity && d.colorA === UNDERGLOW_PRESETS.crypt.colorA && d.seed === 498);
}
{
  // glowNoise2CPU
  const n1 = glowNoise2CPU(1.3, 2.7, 5);
  check('glow noise: deterministic · in [0,1]', n1 === glowNoise2CPU(1.3, 2.7, 5) && n1 >= 0 && n1 <= 1);
  let min = 1; let max = 0;
  for (let i = 0; i < 50; i += 1) { const v = glowNoise2CPU(i * 0.37, i * 0.11, 498); if (v < min) min = v; if (v > max) max = v; }
  check('glow noise: varying field', max - min > 0.25);
  check('glow noise: seed changes field', glowNoise2CPU(1.3, 2.7, 5) !== glowNoise2CPU(1.3, 2.7, 6));

  const low = underGlowSampleCPU([0, 0.1, 0], [0, 0, 1], { zone: 'boss', time: 1 });
  const mid = underGlowSampleCPU([0, 1.2, 0], [0, 0, 1], { zone: 'boss', time: 1 });
  const high = underGlowSampleCPU([0, 3.2, 0], [0, 0, 1], { zone: 'boss', time: 1 });
  const sum = (s) => s.add[0] + s.add[1] + s.add[2];
  check('glow sample: floor-side bright · height falls off · above height → 0', sum(low) > sum(mid) && sum(mid) > sum(high) && sum(high) === 0 && low.heightFrac > 0.9 && mid.heightFrac > 0 && mid.heightFrac < 0.7);
  check('glow sample: frozen result & deterministic', Object.isFrozen(low) && Object.isFrozen(low.add) && JSON.stringify(low) === JSON.stringify(underGlowSampleCPU([0, 0.1, 0], [0, 0, 1], { zone: 'boss', time: 1 })));
  check('glow sample: disabled → zero add', underGlowSampleCPU([0, 0.1, 0], [0, 0, 1], { zone: 'boss', enabled: false }).add.every((v) => v === 0));
  check('glow sample: intensity scales linearly', (() => { const a = underGlowSampleCPU([0, 0.1, 0], [0, 0, 1], { zone: 'boss', intensity: 1, time: 1 }); const b = underGlowSampleCPU([0, 0.1, 0], [0, 0, 1], { zone: 'boss', intensity: 2, time: 1 }); return near(b.add[0], a.add[0] * 2, 1e-9) && near(b.add[2], a.add[2] * 2, 1e-9); })());
  // zone colors
  const crypt = underGlowSampleCPU([0, 0.1, 0], [0, 0, 1], { zone: 'crypt', time: 1 });
  const blood = underGlowSampleCPU([0, 0.1, 0], [0, 0, 1], { zone: 'blood', time: 1 });
  const boss = underGlowSampleCPU([0, 0.1, 0], [0, 0, 1], { zone: 'boss', time: 1 });
  check('glow sample: crypt violet (b > r > g) · blood red (r ≫ b) · boss lava (r > g > b)', crypt.add[2] > crypt.add[0] && crypt.add[0] > crypt.add[1]
    && blood.add[0] > blood.add[2] * 5 && blood.add[0] > blood.add[1] * 5 && boss.add[0] > boss.add[1] && boss.add[1] > boss.add[2], { crypt: crypt.add, blood: blood.add, boss: boss.add });
  // face weighting — 벽(수평 노멀) > 바닥(수직 노멀)
  const wall = underGlowSampleCPU([0.4, 0.3, 0], [0, 0, 1], { zone: 'crypt', time: 1 });
  const floor = underGlowSampleCPU([0.4, 0.3, 0], [0, 1, 0], { zone: 'crypt', time: 1 });
  check('glow sample: wall-facing > floor-facing (face weighting 1.0 vs 0.58)', near(wall.face, 1, 1e-9) && near(floor.face, 0.58, 1e-9) && sum(wall) > sum(floor) * 1.5);
  // radial radius + origin
  const radFar = underGlowSampleCPU([3, 0.1, 0], [0, 0, 1], { zone: 'boss', radius: 2.5, origin: [0, 0], time: 1 });
  const radNear = underGlowSampleCPU([0.5, 0.1, 0], [0, 0, 1], { zone: 'boss', radius: 2.5, origin: [0, 0], time: 1 });
  const radOriginShift = underGlowSampleCPU([3, 0.1, 0.5], [0, 0, 1], { zone: 'boss', radius: 2.5, origin: [3, 0], time: 1 });
  check('glow sample: radius radial cutoff (far 0 · near 1 · origin shifts)', radFar.add.every((v) => v === 0) && radFar.radial === 0 && radNear.radial === 1 && radNear.add[0] > 0
    && radOriginShift.radial > 0.9 && radOriginShift.add[0] > 0, { far: radFar.radial, near: radNear.radial, shifted: radOriginShift.radial });
  // flicker & time motion
  const f0 = underGlowSampleCPU([0.3, 1.0, 0.4], [0, 0, 1], { zone: 'boss', flicker: 0, time: 0.5 });
  const tA = underGlowSampleCPU([0.3, 1.0, 0.4], [0, 0, 1], { zone: 'boss', time: 0 });
  const tB = underGlowSampleCPU([0.3, 1.0, 0.4], [0, 0, 1], { zone: 'boss', time: 1 });
  check('glow sample: flicker 0 → flick 1 · time animates noise (mixV/add changes)', near(f0.flick, 1, 1e-9) && (tA.mixV !== tB.mixV || !near(sum(tA), sum(tB), 1e-6)));
  // apply
  const ap = underGlowApplyCPU([0.1, 0.1, 0.1], [0, 0.1, 0], [0, 0, 1], { zone: 'crypt', time: 1 });
  check('glow apply: rgb + add', near(ap[0], 0.1 + crypt.add[0], 1e-9) && near(ap[2], 0.1 + crypt.add[2], 1e-9)
    && underGlowApplyCPU([0.1, 0.1, 0.1], [0, 0.1, 0], [0, 0, 1], { zone: 'crypt', enabled: false }).every((v) => near(v, 0.1, 1e-12)));
}

/* ── glow r147 ShaderChunk 주입 ── */
{
  const vSrc = THREE.ShaderChunk.meshphysical_vert;
  const fSrc = THREE.ShaderChunk.meshphysical_frag;
  const vOut = injectGlowVertex(vSrc);
  check('glow inject vertex: varying + world position (instancing aware)', vOut.indexOf('varying vec3 v49GlowWP;') >= 0 && vOut.indexOf('#ifdef USE_INSTANCING') >= 0
    && vOut.indexOf('v49GlowW4 = instanceMatrix * v49GlowW4;') >= 0 && vOut.indexOf('v49GlowWP = ( modelMatrix * v49GlowW4 ).xyz;') >= 0);
  check('glow inject vertex: after anchors · idempotent', vOut.indexOf('varying vec3 v49GlowWP;') > vOut.indexOf('#include <common>') && vOut.indexOf('v49GlowWP = ( modelMatrix') > vOut.indexOf('#include <project_vertex>') && injectGlowVertex(vOut) === vOut);
  const fOut = injectGlowFragment(fSrc);
  check('glow inject fragment: uniforms + varyings + noise helpers', ['uniform vec3 uGlowColorA;', 'uniform vec3 uGlowColorB;', 'uniform vec4 uGlowParams;', 'uniform vec4 uGlowParams2;', 'uniform vec4 uGlowMeta;', 'uniform float uGlowTime;', 'varying vec3 v49GlowWP;', 'float v49GlowNoise('].every((s) => fOut.indexOf(s) >= 0));
  check('glow inject fragment: height falloff · radial · wave noise · face weight · additive (0 extra lights)', fOut.indexOf('1.0 - v49GY / v49GH') >= 0 && fOut.indexOf('smoothstep( v49GR * 0.62, v49GR, length( v49GD ) )') >= 0
    && fOut.indexOf('v49GWave') >= 0 && fOut.indexOf('inverseTransformDirection( normal, viewMatrix )') >= 0 && fOut.indexOf('gl_FragColor.rgb += v49GAdd;') >= 0 && fOut.indexOf('uGlowMeta.y > 0.5') >= 0);
  check('glow inject fragment: after output_fragment · idempotent', fOut.indexOf('gl_FragColor.rgb += v49GAdd;') > fOut.indexOf('#include <output_fragment>') && injectGlowFragment(fOut) === fOut);
  throwsType(() => injectGlowVertex(123), TypeError, 'glow inject vertex: non-string throws');
  throwsType(() => injectGlowVertex('void main(){}'), Error, 'glow inject vertex: missing anchors throws');
  throwsType(() => injectGlowVertex('#include <common>\nvoid main(){}'), Error, 'glow inject vertex: missing project_vertex anchor throws');
  throwsType(() => injectGlowFragment(null), TypeError, 'glow inject fragment: non-string throws');
  throwsType(() => injectGlowFragment('#include <output_fragment>\nvoid main(){}'), Error, 'glow inject fragment: missing common anchor throws');
  throwsType(() => injectGlowFragment('#include <common>\nvoid main(){}'), Error, 'glow inject fragment: missing output_fragment anchor throws');
}

/* ── 실 r147 createDungeonUnderGlow ── */
throwsType(() => createDungeonUnderGlow(null), TypeError, 'glow create: null THREE throws');
throwsType(() => createDungeonUnderGlow({}), TypeError, 'glow create: THREE without ctors throws');
{
  const g = createDungeonUnderGlow(THREE, {});
  const st = g.getState();
  check('glow default state = crypt', st.zone === 'crypt' && st.colorA === UNDERGLOW_PRESETS.crypt.colorA && st.colorB === UNDERGLOW_PRESETS.crypt.colorB
    && st.intensity === UNDERGLOW_PRESETS.crypt.intensity && st.height === UNDERGLOW_PRESETS.crypt.height && st.power === UNDERGLOW_PRESETS.crypt.power
    && st.flicker === UNDERGLOW_PRESETS.crypt.flicker && st.noiseScale === UNDERGLOW_PRESETS.crypt.noiseScale && st.waveFreq === UNDERGLOW_PRESETS.crypt.waveFreq
    && st.waveSpeed === UNDERGLOW_PRESETS.crypt.waveSpeed && st.radius === 0 && st.origin[0] === 0 && st.origin[1] === 0 && st.seed === 498
    && st.enabled === true && st.time === 0 && st.attached === 0 && st.compiled === 0 && st.disposed === false);
  check('glow uniforms: colors linear · params packing · meta (seed,enabled,ox,oz) · time', near(g.uniforms.uGlowColorA.value.r, hexLin(UNDERGLOW_PRESETS.crypt.colorA)[0], 1e-6)
    && near(g.uniforms.uGlowColorB.value.b, hexLin(UNDERGLOW_PRESETS.crypt.colorB)[2], 1e-6)
    && g.uniforms.uGlowParams.value.x === UNDERGLOW_PRESETS.crypt.intensity && g.uniforms.uGlowParams.value.y === UNDERGLOW_PRESETS.crypt.height && g.uniforms.uGlowParams.value.z === UNDERGLOW_PRESETS.crypt.power && g.uniforms.uGlowParams.value.w === UNDERGLOW_PRESETS.crypt.flicker
    && g.uniforms.uGlowParams2.value.x === UNDERGLOW_PRESETS.crypt.noiseScale && g.uniforms.uGlowParams2.value.y === UNDERGLOW_PRESETS.crypt.waveFreq && g.uniforms.uGlowParams2.value.z === UNDERGLOW_PRESETS.crypt.waveSpeed && g.uniforms.uGlowParams2.value.w === 0
    && g.uniforms.uGlowMeta.value.x === 498 && g.uniforms.uGlowMeta.value.y === 1 && g.uniforms.uGlowMeta.value.z === 0 && g.uniforms.uGlowMeta.value.w === 0 && g.uniforms.uGlowTime.value === 0);
  check('glow stats: 0 drawcalls · 0 textures · 0 lights · 6 uniforms · frozen', Object.isFrozen(g.stats) && g.stats.drawCallsAdded === 0 && g.stats.textures === 0
    && g.stats.lightsAdded === 0 && g.stats.mappedUniforms === 6 && g.stats.attachedMaterials === 0 && g.stats.halfFloatUsed === false);

  const wallMat = new THREE.MeshStandardMaterial({ color: 0x3a3a42, roughness: 0.95 });
  const wall = new THREE.Mesh(new THREE.BoxGeometry(2, 3, 0.4), wallMat);
  const origOB = wallMat.onBeforeCompile;
  const v0 = wallMat.version;
  check('glow attach(mesh) → 1 · onBeforeCompile replaced · needsUpdate bumped', g.attach(wall) === 1 && wallMat.onBeforeCompile !== origOB && wallMat.version > v0);
  check('glow attach: cache key carries v49 marker', String(wallMat.customProgramCacheKey()).indexOf('v49_dungeon_under_glow_v1') >= 0);
  check('glow attach: double attach idempotent (0)', g.attach(wall) === 0 && g.getState().attached === 1);
  const shader = { vertexShader: THREE.ShaderChunk.meshphysical_vert, fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  wallMat.onBeforeCompile(shader);
  check('glow compile: vertex/fragment patched', shader.vertexShader.indexOf('v49GlowWP') >= 0 && shader.fragmentShader.indexOf('uGlowColorA') >= 0);
  check('glow compile: 6 uniforms bound to shared objects', UNDERGLOW_UNIFORM_NAMES.every((k) => shader.uniforms[k] === g.uniforms[k]));
  check('glow compile: count 1 · same shader not double-injected', g.getState().compiled === 1 && (shader.fragmentShader.match(/gl_FragColor\.rgb \+= v49GAdd;/g) || []).length === 1);
  wallMat.onBeforeCompile(shader);
  const shader2 = { vertexShader: THREE.ShaderChunk.meshphysical_vert, fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  wallMat.onBeforeCompile(shader2);
  check('glow compile: fresh shader counts 2', g.getState().compiled === 2 && shader2.uniforms.uGlowColorA === g.uniforms.uGlowColorA);

  const group = new THREE.Group();
  const mats = [new THREE.MeshStandardMaterial(), new THREE.MeshPhysicalMaterial(), new THREE.MeshStandardMaterial()];
  for (const m of mats) group.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), m));
  group.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial()));
  check('glow attach(group): 3 patched · basic skipped', g.attach(group) === 3 && g.getState().attached === 4);
  check('glow detach one → 1 · restored', g.detach(mats[0]) === 1 && g.getState().attached === 3 && mats[0].onBeforeCompile === THREE.Material.prototype.onBeforeCompile && String(mats[0].customProgramCacheKey() || '').indexOf('v49_') < 0);

  let chained = 0;
  const matC = new THREE.MeshStandardMaterial();
  matC.onBeforeCompile = function custom(sh) { chained += 1; sh.userData = (sh.userData || 0) + 1; };
  const gC = createDungeonUnderGlow(THREE, { zone: 'blood' });
  check('gC (blood) attach material with existing hook', gC.attach(matC) === 1);
  const shC = { vertexShader: THREE.ShaderChunk.meshphysical_vert, fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  matC.onBeforeCompile(shC);
  check('gC: previous hook chained · blood uniforms shared', chained === 1 && shC.userData === 1 && shC.uniforms.uGlowParams.value.x === UNDERGLOW_PRESETS.blood.intensity && shC.uniforms.uGlowColorB === gC.uniforms.uGlowColorB);
  gC.dispose();

  // 세터 전수
  check('glow setZone boss → params/colors swapped', g.setZone('boss') === 'boss' && g.getState().zone === 'boss' && g.getState().intensity === UNDERGLOW_PRESETS.boss.intensity
    && g.getState().height === UNDERGLOW_PRESETS.boss.height && g.getState().colorB === UNDERGLOW_PRESETS.boss.colorB && near(g.uniforms.uGlowColorB.value.r, hexLin(UNDERGLOW_PRESETS.boss.colorB)[0], 1e-6));
  check('glow setZone blood → another palette · invalid ignored', g.setZone('blood') === 'blood' && g.setZone('lava') === 'blood' && g.getState().colorA === UNDERGLOW_PRESETS.blood.colorA);
  check('glow setColors / setColorA / setColorB · invalid false', g.setColors({ colorA: '#112233', colorB: '#445566' }) === true && g.getState().colorA === '#112233' && g.getState().colorB === '#445566'
    && g.setColorA('#ff0000') === true && near(g.uniforms.uGlowColorA.value.r, 1, 1e-6) && g.setColorA('bad') === false && g.setColorB('#00ff00') === true && near(g.uniforms.uGlowColorB.value.g, 1, 1e-6) && g.setColorB(null) === false);
  check('glow setIntensity 1.5 · clamp 9→4', g.setIntensity(1.5) === 1.5 && g.setIntensity(9) === 4 && g.setIntensity('x') === 4);
  check('glow setHeight 2.2 · clamp 0→0.2 · 99→12', g.setHeight(2.2) === 2.2 && g.setHeight(0) === 0.2 && g.setHeight(99) === 12);
  check('glow setPower 2.5 · clamp 0→0.5', g.setPower(2.5) === 2.5 && g.setPower(0) === 0.5);
  check('glow setFlicker 0.7 · clamp 9→1', g.setFlicker(0.7) === 0.7 && g.setFlicker(9) === 1);
  check('glow setNoiseScale 0.8 · clamp 0→0.05', g.setNoiseScale(0.8) === 0.8 && g.setNoiseScale(0) === 0.05);
  check('glow setWaveFreq 2.1 · clamp 0→0.2', g.setWaveFreq(2.1) === 2.1 && g.setWaveFreq(0) === 0.2);
  check('glow setWaveSpeed 1.3 · clamp 9→4', g.setWaveSpeed(1.3) === 1.3 && g.setWaveSpeed(9) === 4);
  check('glow setRadius 6 · clamp 99→60', g.setRadius(6) === 6 && g.setRadius(99) === 60 && g.uniforms.uGlowParams2.value.w === 60);
  check('glow setOrigin sets meta zw · invalid ignored', JSON.stringify(g.setOrigin(3.5, -2)) === '[3.5,-2]' && JSON.stringify(g.setOrigin('x', NaN)) === '[3.5,-2]' && g.uniforms.uGlowMeta.value.z === 3.5 && g.uniforms.uGlowMeta.value.w === -2);
  check('glow setEnabled false → meta y 0 · true → 1', g.setEnabled(false) === false && g.uniforms.uGlowMeta.value.y === 0 && g.setEnabled(true) === true && g.uniforms.uGlowMeta.value.y === 1);
  check('glow update dt clamp 0.5→0.25 · seek(t) · invalid ignored', g.update(0.5) === 0.25 && g.getState().time === 0.25 && g.seek(2.4) === 2.4 && g.uniforms.uGlowTime.value === 2.4 && g.update(NaN) === 2.4 && g.seek('x') === 2.4);

  const mc = g.createMaterial({ color: 0x333344, roughness: 0.9 });
  check('glow createMaterial patched standard material', mc && mc.isMeshStandardMaterial && String(mc.customProgramCacheKey()).indexOf('v49_') >= 0 && g.getState().attached === 4);
  throwsType(() => g.createMaterial({ bogus: 1 }), TypeError, 'glow createMaterial unknown param throws');

  const rep = g.dispose();
  check('glow dispose: 4 materials restored · 0 lights · 0 drawcalls · errors 0', rep.disposed === true && rep.materials === 4 && rep.textures === 0 && rep.lightsRemoved === 0 && rep.drawCallsAdded === 0 && rep.halfFloatUsed === false && rep.errors === 0, rep);
  check('glow dispose: idempotent same report · cache keys restored · meta y 0 · state disposed', g.dispose() === rep && String(wallMat.customProgramCacheKey() || '').indexOf('v49_') < 0
    && String(mc.customProgramCacheKey() || '').indexOf('v49_') < 0 && wallMat.onBeforeCompile === THREE.Material.prototype.onBeforeCompile && g.uniforms.uGlowMeta.value.y === 0 && g.getState().disposed === true && g.getState().compiled === 2);
}

/* ════════════════════ 4. ③ ShockwaveDustV49 — 옵션·순수 함수 ════════════════════ */
throwsType(() => normalizeShockwaveOptions('x'), TypeError, 'shock opts: non-object throws');
throwsType(() => normalizeShockwaveOptions({ bogus: 1 }), TypeError, 'shock opts: unknown key throws');
throwsType(() => normalizeShockwaveOptions({ capacity: 15 }), RangeError, 'shock opts: capacity range low');
throwsType(() => normalizeShockwaveOptions({ capacity: 300 }), RangeError, 'shock opts: capacity range high');
throwsType(() => normalizeShockwaveOptions({ capacity: 32.5 }), TypeError, 'shock opts: capacity integer throws');
throwsType(() => normalizeShockwaveOptions({ seed: -1 }), RangeError, 'shock opts: seed range');
throwsType(() => normalizeShockwaveOptions({ seed: 1.2 }), TypeError, 'shock opts: seed integer throws');
throwsType(() => normalizeShockwaveOptions({ opacity: 3 }), RangeError, 'shock opts: opacity range');
throwsType(() => normalizeShockwaveOptions({ parent: {} }), TypeError, 'shock opts: bad parent throws');
throwsType(() => normalizeShockwaveOptions({ name: '' }), TypeError, 'shock opts: empty name');
{
  const o = normalizeShockwaveOptions({ capacity: 64, seed: 7, opacity: 0.5 });
  check('shock opts: parsed · frozen', Object.isFrozen(o) && o.capacity === 64 && o.seed === 7 && o.opacity === 0.5 && o.parent === null && o.name === SHOCKWAVE_DEFAULTS.name);
  check('shock opts: defaults', normalizeShockwaveOptions().capacity === 96 && normalizeShockwaveOptions().seed === 498 && normalizeShockwaveOptions().opacity === 1);

  check('shock emit validate: unknown kind → null', validateShockwaveEmit('boom', { x: 0, z: 0 }) === null && validateShockwaveEmit(null, { x: 0, z: 0 }) === null);
  check('shock emit validate: missing/bad opts → null', validateShockwaveEmit('slam', null) === null && validateShockwaveEmit('slam', 'x') === null && validateShockwaveEmit('slam', { x: NaN, z: 0 }) === null
    && validateShockwaveEmit('slam', { x: 0 }) === null && validateShockwaveEmit('slam', { x: 5000, z: 0 }) === null);
  const v = validateShockwaveEmit('land', { x: 1, z: -2, radius: 99, scale: 0.01, strength: 9, angle: 1.25, seed: 3.9, extra: 'ignored' });
  check('shock emit validate: clamps radius/scale/strength · floors seed · unknown key ignored · frozen', v && Object.isFrozen(v) && v.kind === 'land' && v.x === 1 && v.z === -2
    && v.radius === 12 && v.scale === 0.25 && v.strength === 2 && v.angle === 1.25 && v.seed === 3);
  const v2 = validateShockwaveEmit('dash', { x: 0.5, z: 0.5 });
  check('shock emit validate: optional fields defaults', v2.radius === null && v2.scale === 1 && v2.strength === 1 && v2.angle === 0 && v2.seed === null);

  // 링/퍼프 자세 미러
  const r0 = shockwaveRingPoseCPU(0, { ringHeight: 2.35 });
  const r25 = shockwaveRingPoseCPU(0.25, { ringHeight: 2.35 });
  const r50 = shockwaveRingPoseCPU(0.5, { ringHeight: 2.35 });
  const r100 = shockwaveRingPoseCPU(1, { ringHeight: 2.35 });
  check('ring pose: t=0 start 0.14·alpha 0·full height · t=1 radius 1·alpha 0·height 0.45×', near(r0.radiusFrac, 0.14, 1e-12) && r0.alpha === 0 && near(r0.heightScale, 2.35, 1e-12)
    && near(r100.radiusFrac, 1, 1e-12) && r100.alpha === 0 && near(r100.heightScale, 2.35 * 0.45, 1e-12) && r100.lift === 0);
  check('ring pose: radius monotonic easeOut · height shrinks · alpha peaks then fades · frozen', r0.radiusFrac < r25.radiusFrac && r25.radiusFrac < r50.radiusFrac && r50.radiusFrac < r100.radiusFrac
    && r0.heightScale > r25.heightScale && r25.heightScale > r50.heightScale && r50.heightScale > r100.heightScale
    && r25.alpha > r50.alpha && r50.alpha > r100.alpha && r25.alpha > r0.alpha && Object.isFrozen(r50));
  check('ring pose: easeOutCubic exact at t=0.5', near(r50.radiusFrac, 0.14 + 0.86 * (1 - Math.pow(0.5, 3)), 1e-12) && near(r50.lift, 0.06 * Math.pow(0.5, 3), 1e-12));
  const p0 = shockwavePuffPoseCPU(0, { spinRate: 1.2 });
  const p25 = shockwavePuffPoseCPU(0.25, { spinRate: 1.2 });
  const p50 = shockwavePuffPoseCPU(0.5, { spinRate: 1.2 });
  const p100 = shockwavePuffPoseCPU(1, { spinRate: 1.2 });
  check('puff pose: t=0 radial 0·scale 0.35·alpha 0 → t=1 radial 1·alpha 0', p0.radialFrac === 0 && near(p0.scaleFrac, 0.35, 1e-12) && p0.alpha === 0 && p0.riseFrac === 0 && p0.spin === 0
    && near(p100.radialFrac, 1, 1e-12) && p100.alpha === 0 && near(p100.scaleFrac, 1.25, 1e-12));
  check('puff pose: radial/scale/rise monotonic · alpha peaks then fades · spin advances · frozen', p0.radialFrac < p25.radialFrac && p25.radialFrac < p50.radialFrac && p50.radialFrac < p100.radialFrac
    && p0.scaleFrac < p25.scaleFrac && p25.scaleFrac < p50.scaleFrac && p50.scaleFrac < p100.scaleFrac
    && p0.riseFrac < p25.riseFrac && p50.riseFrac < p100.riseFrac
    && p25.alpha > p50.alpha && p50.alpha > p100.alpha && p25.alpha > p0.alpha && near(p50.spin, 0.6, 1e-12) && Object.isFrozen(p50));
  check('puff pose: easeOutQuad exact at t=0.5', near(p50.radialFrac, 1 - Math.pow(0.5, 2.2), 1e-12) && near(p50.scaleFrac, 1.0 * 1.125, 1e-12));
}

/* ── 실 r147 createShockwaveDust ── */
throwsType(() => createShockwaveDust(null), TypeError, 'shock create: null THREE throws');
throwsType(() => createShockwaveDust({}), TypeError, 'shock create: THREE without ctors throws');
{
  const w = createShockwaveDust(THREE, {});
  const st = w.getState();
  check('shock default state', st.time === 0 && st.enabled === true && st.capacity === 96 && st.opacity === 1 && st.activeInstances === 0 && st.activeRings === 0
    && st.activePuffs === 0 && st.activeWaves === 0 && st.waveSeq === 0 && st.emitted === 0 && st.geometryVerts === TOTAL_V && st.ringVerts === RING_V && st.puffVerts === PUFF_V && st.disposed === false);
  check('shock geometry: single BufferGeometry (torus 1200 + ico 240 = 1440) · aPart 0×1200 then 1×240', w.geometry.getAttribute('position').count === TOTAL_V && w.geometry.getAttribute('normal').count === TOTAL_V
    && w.geometry.getAttribute('aPart').count === TOTAL_V && w.geometry.getAttribute('aPart').array[0] === 0 && w.geometry.getAttribute('aPart').array[RING_V - 1] === 0
    && w.geometry.getAttribute('aPart').array[RING_V] === 1 && w.geometry.getAttribute('aPart').array[TOTAL_V - 1] === 1 && w.geometry.index === null);
  check('shock attrs: InstancedBufferAttribute aKind 96 / aSeed 96×3 / aAlpha 96 / aTint 96×3', w.attributes.aKind.count === 96 && w.attributes.aSeed.count === 96 && w.attributes.aSeed.itemSize === 3
    && w.attributes.aAlpha.count === 96 && w.attributes.aTint.count === 96 && w.attributes.aTint.itemSize === 3 && w.attributes.aKind.isInstancedBufferAttribute === true);
  check('shock material: ShaderMaterial transparent · depthWrite false · NormalBlending(1) · DoubleSide(2) · uSwOpacity 1', w.material.isShaderMaterial === true && w.material.transparent === true && w.material.depthWrite === false
    && w.material.blending === THREE.NormalBlending && w.material.blending === 1 && w.material.side === THREE.DoubleSide && w.uniforms.uSwOpacity.value === 1);
  check('shock mesh: InstancedMesh capacity 96 · count 0 · visible false · frustumCulled false', w.mesh.isInstancedMesh === true && w.mesh.count === 0 && w.mesh.visible === false && w.mesh.frustumCulled === false && w.mesh.instanceMatrix.count === 96);
  check('shock stats initial: 0 drawcalls · 0 textures · geo 1 · mat 1 · frozen', Object.isFrozen(w.stats) && w.stats.drawCallsAdded === 0 && w.stats.textures === 0 && w.stats.geometries === 1 && w.stats.materials === 1 && w.stats.activeInstances === 0);
  check('shock shader sources contain instancing path + mismatch collapse + kind branch', SHOCKWAVE_VERTEX_SHADER.indexOf('#ifdef USE_INSTANCING') >= 0 && SHOCKWAVE_VERTEX_SHADER.indexOf('v49Mismatch > 0.5') >= 0
    && SHOCKWAVE_VERTEX_SHADER.indexOf('instanceMatrix * v49Mv') >= 0 && SHOCKWAVE_FRAGMENT_SHADER.indexOf('v49SwKind < 0.5') >= 0 && SHOCKWAVE_FRAGMENT_SHADER.indexOf('uniform float uSwOpacity;') >= 0);

  // emit 검증
  check('shock emit invalid → null (no state change)', w.emit('boom', { x: 0, z: 0 }) === null && w.emit('slam', { x: NaN, z: 0 }) === null && w.emit('slam', null) === null && w.getState().emitted === 0 && w.getState().waveSeq === 0);
  const e1 = w.emit('slam', { x: 0, z: 0 });
  check('shock emit slam → rings 3 · puffs 18 · radius 3.4 · duration 0.72 · id 1', e1 && Object.isFrozen(e1) && e1.id === 1 && e1.kind === 'slam' && e1.rings === 3 && e1.puffs === 18 && near(e1.radius, 3.4, 1e-12)
    && near(e1.duration, 0.72, 1e-12) && e1.x === 0 && e1.z === 0 && typeof e1.seed === 'number' && w.getState().emitted === 1 && w.getState().waveSeq === 1 && w.getState().activeWaves === 1);
  check('shock emit at t=0: none visible yet (ring/puff alpha 0 → not packed) · no drawcall', w.getState().activeInstances === 0 && w.mesh.count === 0 && w.mesh.visible === false && w.getStats().drawCallsAdded === 0);
  w.seek(0.2);
  let s = w.getState();
  check('shock at t=0.2: 21 active (3 rings + 18 puffs) · 1 drawcall · mesh.count 21 visible', s.activeInstances === 21 && s.activeRings === 3 && s.activePuffs === 18 && w.mesh.count === 21 && w.mesh.visible === true
    && w.getStats().drawCallsAdded === 1 && s.time === 0.2);
  const aKindArr = w.attributes.aKind.array;
  const aAlphaArr = w.attributes.aAlpha.array;
  const aTintArr = w.attributes.aTint.array;
  let ringKinds = 0; let puffKinds = 0;
  for (let i = 0; i < 21; i += 1) { if (aKindArr[i] === 0) ringKinds += 1; else if (aKindArr[i] === 1) puffKinds += 1; }
  check('shock packing: 3 ring instances (kind 0) first · 18 puff instances (kind 1) after', ringKinds === 3 && puffKinds === 18 && aKindArr[0] === 0 && aKindArr[2] === 0 && aKindArr[3] === 1 && aKindArr[20] === 1);
  check('shock alphas in (0,1] · ring0 alpha0 1 highest', aAlphaArr[0] > 0 && aAlphaArr[0] <= 1 && [...Array(21).keys()].every((i) => aAlphaArr[i] > 0 && aAlphaArr[i] <= 1) && aAlphaArr[0] >= aAlphaArr[1] && aAlphaArr[1] >= aAlphaArr[2]);
  check('shock ring tints linear of preset colors (ring0 #ff8a36 · ring1 #ffd08a · puff #a68a70)', near(aTintArr[0], hexLin(SHOCKWAVE_PRESETS.slam.ringColor)[0], 1e-6) && near(aTintArr[5], hexLin(SHOCKWAVE_PRESETS.slam.ringColor2)[2], 1e-6)
    && near(aTintArr[3], hexLin(SHOCKWAVE_PRESETS.slam.ringColor2)[0], 1e-6) && near(aTintArr[9], hexLin(SHOCKWAVE_PRESETS.slam.puffColor)[0], 1e-6) && near(aTintArr[10], hexLin(SHOCKWAVE_PRESETS.slam.puffColor)[1], 1e-6));

  // 링 자세 실검증 (인스턴스 행렬)
  const mat4 = new THREE.Matrix4();
  w.mesh.getMatrixAt(0, mat4);
  const el = mat4.elements;
  const tRing = 0.2 / 0.72;
  const expPose = shockwaveRingPoseCPU(tRing, { ringHeight: SHOCKWAVE_PRESETS.slam.ringHeight });
  check('shock ring0 instance matrix: radius = 3.4 × radiusFrac · height scale = radius × heightScale', near(el[0], 3.4 * expPose.radiusFrac, 1e-5) && near(el[10], 3.4 * expPose.radiusFrac, 1e-5)
    && near(el[5], 3.4 * expPose.radiusFrac * expPose.heightScale, 1e-4) && near(el[12], 0, 1e-6) && near(el[14], 0, 1e-6) && el[13] > 0.05);
  check('shock ring0 y sits on floor ridge (tube 0.055·r·hgt·0.78 + lift)', near(el[13], SHOCKWAVE_RING_TUBE * 3.4 * expPose.radiusFrac * expPose.heightScale * 0.78 + expPose.lift, 1e-4));
  const mPuff = new THREE.Matrix4();
  w.mesh.getMatrixAt(5, mPuff);
  const pel = mPuff.elements;
  const pdist = Math.hypot(pel[12] - 0, pel[14] - 0);
  const pcol0 = Math.hypot(pel[0], pel[1], pel[2]); const pcol1 = Math.hypot(pel[4], pel[5], pel[6]);
  check('shock puff instance: radially displaced from center · above floor · non-zero scale (flattened)', pdist > 0.05 && pdist < 3.4 && pel[13] > 0.08 && pcol0 > 0.02 && pcol1 > 0 && near(pcol1 / pcol0, 0.86, 1e-4));
  const aSeedArr = w.attributes.aSeed.array;
  check('shock aSeed per instance: seed in slot 0 · t in slot 2 (ring t=0.2/0.72 · puff differs)', aSeedArr[0] >= 0 && aSeedArr[0] <= 1 && near(aSeedArr[2], tRing, 1e-6)
    && aSeedArr[3 * 20 + 2] > 0 && aSeedArr[3 * 20 + 2] <= 1 && Math.abs(aSeedArr[3 * 20 + 2] - tRing) > 1e-5);

  // 두 번째·세 번째 파동
  const e2 = w.emit('land', { x: 4, z: 0 });
  const e3 = w.emit('dash', { x: -4, z: 0 });
  check('shock emit land (2+10=12) & dash (1+8=9) at t=0.2', e2 && e2.id === 2 && e2.rings === 2 && e2.puffs === 10 && e3 && e3.id === 3 && e3.rings === 1 && e3.puffs === 8 && w.getState().emitted === 3);
  w.seek(0.26);
  s = w.getState();
  check('shock at t=0.26: 42 active (21 slam + 12 land + 9 dash) · 1 drawcall · count 42', s.activeInstances === 42 && s.activeRings === 6 && s.activePuffs === 36 && w.mesh.count === 42 && w.getStats().drawCallsAdded === 1);
  w.seek(0.62);
  s = w.getState();
  check('shock at t=0.62: dash expired → fewer active · still > 0', s.activeInstances < 42 && s.activeInstances > 0 && s.activeInstances === s.activeRings + s.activePuffs);
  w.seek(1.8);
  s = w.getState();
  check('shock at t=1.8: everything expired → 0 active · hidden · 0 drawcall · waves pruned', s.activeInstances === 0 && s.activeRings === 0 && s.activePuffs === 0 && s.activeWaves === 0 && w.mesh.count === 0 && w.mesh.visible === false && w.getStats().drawCallsAdded === 0);

  // enabled / opacity / update
  w.emit('slam', { x: 0, z: 0 });
  w.seek(2.0);
  check('shock emit after idle: reused slots · active 21', w.getState().activeInstances === 21 && w.getState().activeWaves === 1);
  check('shock setEnabled(false) hides all · re-enable restores', w.setEnabled(false) === false && w.getState().activeInstances === 0 && w.mesh.visible === false && w.getStats().drawCallsAdded === 0
    && w.setEnabled(true) === true && w.getState().activeInstances === 21 && w.mesh.visible === true);
  check('shock setOpacity clamp [0,2] · invalid ignored', w.setOpacity(0.5) === 0.5 && w.uniforms.uSwOpacity.value === 0.5 && w.setOpacity(9) === 2 && w.setOpacity('x') === 2);
  check('shock emit disabled → null', w.setEnabled(false) === false && w.emit('dash', { x: 0, z: 0 }) === null && w.setEnabled(true) === true);
  check('shock update dt clamp 0.5→0.25 · accumulates time · invalid ignored', w.update(0.5) === 2.25 && w.getState().time === 2.25 && w.update(NaN) === 2.25);
  check('shock clear: removes all active · returns count', w.clear() === 21 && w.getState().activeInstances === 0 && w.getState().activeWaves === 0 && w.mesh.visible === false);

  // 결정론
  const wA = createShockwaveDust(THREE, { seed: 11 });
  const wB = createShockwaveDust(THREE, { seed: 11 });
  wA.emit('slam', { x: 1, z: 2 });
  wB.emit('slam', { x: 1, z: 2 });
  wA.seek(0.27); wB.seek(0.27);
  check('shock determinism: same seed → identical instanceMatrix & attributes', Array.from(wA.mesh.instanceMatrix.array).every((v, i) => near(v, wB.mesh.instanceMatrix.array[i], 1e-6))
    && Array.from(wA.attributes.aAlpha.array).every((v, i) => near(v, wB.attributes.aAlpha.array[i], 1e-9)) && Array.from(wA.attributes.aSeed.array).every((v, i) => near(v, wB.attributes.aSeed.array[i], 1e-9)));
  wA.dispose(); wB.dispose();

  // 용량·radius/scale/strength/solid
  const wSmall = createShockwaveDust(THREE, { capacity: 16 });
  check('shock capacity 16: slam (21) → null', wSmall.emit('slam', { x: 0, z: 0 }) === null);
  const landSmall = wSmall.emit('land', { x: 0, z: 0 });
  wSmall.seek(0.15);
  check('shock capacity 16: land (12) fits · 12 active · second land (only 4 free) → null', landSmall && wSmall.getState().activeInstances === 12 && wSmall.emit('land', { x: 1, z: 1 }) === null);
  check('shock capacity 16: dash (9) needs 9 free → null · clear → 12 cleared · then fits', wSmall.emit('dash', { x: 0, z: 0 }) === null && wSmall.clear() === 12 && wSmall.emit('dash', { x: 0, z: 0 }) !== null);
  wSmall.seek(0.3);
  check('shock capacity 16: dash active 9 after clear+emit', wSmall.getState().activeInstances === 9);
  wSmall.dispose();

  const wOpt = createShockwaveDust(THREE, {});
  const eo = wOpt.emit('land', { x: 0, z: 0, radius: 4, strength: 0.5, angle: Math.PI });
  wOpt.seek(0.12);
  check('shock emit radius override 4 → sizeScale 2 (puffs larger) · strength 0.5 halves alpha', eo && eo.radius === 4 && wOpt.getState().activeInstances === 12 && wOpt.attributes.aAlpha.array[0] < 1 && wOpt.attributes.aAlpha.array[0] > 0
    && wOpt.attributes.aAlpha.array[0] + 1e-9 < 0.9);
  wOpt.dispose();

  // parent + dispose report
  const scene = new THREE.Scene();
  const wP = createShockwaveDust(THREE, { parent: scene, capacity: 32 });
  check('shock parent: mesh added to scene', scene.children.indexOf(wP.mesh) >= 0 && scene.children.length === 1);
  wP.emit('dash', { x: 0, z: 0 });
  wP.seek(0.1);
  const rep = wP.dispose();
  check('shock dispose: geometries 1 · materials 1 · textures 0 · removedFromParent 1 · errors 0', rep.disposed === true && rep.geometries === 1 && rep.materials === 1 && rep.textures === 0 && rep.removedFromParent === 1 && rep.errors === 0, rep);
  check('shock dispose: idempotent same report · mesh removed from scene · state reset', wP.dispose() === rep && scene.children.indexOf(wP.mesh) < 0 && scene.children.length === 0 && wP.getState().disposed === true && wP.getState().activeInstances === 0 && wP.emit('dash', { x: 0, z: 0 }) === null);

  const repNoParent = w.dispose();
  check('shock dispose (main): geometries 1 · materials 1 · removedFromParent 0 · errors 0 · idempotent', repNoParent.disposed === true && repNoParent.geometries === 1 && repNoParent.materials === 1 && repNoParent.removedFromParent === 0 && repNoParent.errors === 0 && w.dispose() === repNoParent);
}

console.log('\nPART10 CONTRACT: ' + pass + ' PASS · ' + fail + ' FAIL');
if (fail > 0) process.exit(1);
