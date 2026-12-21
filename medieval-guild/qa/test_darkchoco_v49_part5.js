// test_darkchoco_v49_part5.js — 《다크 솔트》 다크초코 3D 엔진 v4.9 5탄
//   「무기 속성 인챈트 발광 셰이더 · 동적 소프트 컨택트 AO · 보스전 시네마틱 디렉터」 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_v49_part5.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · 정적 규율(no Math.random · import 0 · no window/document/eval · no bare require) · 모듈 규격 · 설명 핸들 동결
//  · ① WeaponEnchantVFXV49 — 등급 강도 배수 · 옵션 fail-closed · 주입 순수함수(실제 ShaderChunk 문자열·멱등) ·
//       onBeforeCompile 실 r147(MeshStandardMaterial 패치 · 공유 uniform · 타입/등급/세기 전환 · 그룹 traverse · 원복 dispose)
//  · ② ContactGroundAOV49 — contactAOShape(방향·연신·높이 페이드·저고도 연신) · buildAOBasis(평면/경사/퇴화 정규직교) ·
//       aoFalloff 단조 · 옵션 fail-closed · 실 r147 InstancedMesh 128슬롯(행렬 위치·축 길이·기저 · aAO 속성 ·
//       경사 정렬 · 링버퍼 랩 · setSun 방향 반전 · dispose)
//  · ③ CinematicDirectorV49 — sampleKeyRamp · decayEnvelope · sampleCinematicCue(레터박스 인/아웃 · 타임스케일 0.25~1.0 ·
//       감쇠 쉐이크 · 비네팅·색수차 임펄스) · 옵션 fail-closed · 실 r147(오버레이 1쿼드 CustomBlending · uniform 갱신 ·
//       applyTimeScale · captureCamera/applyCamera/restoreCamera · seek 결정론 · 자동 종료 · dispose)
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import V49, {
  MODULE_ID, MODULE_VERSION,
  ENCHANT_TYPES, ENCHANT_TYPE_IDS, ENCHANT_TYPE_LABELS, ENCHANT_GRADES, ENCHANT_GRADE_INTENSITY, ENCHANT_PALETTE,
  ENCHANT_DEFAULTS, ENCHANT_RANGES, ENCHANT_SHADER_SOURCES, ENCHANT_VERTEX_PARS, ENCHANT_VERTEX_BODY,
  ENCHANT_FRAGMENT_PARS, ENCHANT_FRAGMENT_BODY,
  enchantEffectiveIntensity, injectEnchantVertex, injectEnchantFragment, normalizeEnchantOptions,
  createWeaponEnchant, WeaponEnchantVFXV49,
  AO_DEFAULTS, AO_RANGES, AO_VERTEX_SHADER, AO_FRAGMENT_SHADER, AO_SHADER_SOURCES,
  contactAOShape, buildAOBasis, aoFalloff, normalizeAOOptions, createContactGroundAO, ContactGroundAOV49,
  CINEMATIC_CUES, CINEMATIC_CUE_IDS, CINEMATIC_TIME_SCALE_RANGE, CINEMATIC_DEFAULTS, CINEMATIC_RANGES,
  CINEMATIC_VERTEX_SHADER, CINEMATIC_FRAGMENT_SHADER, CINEMATIC_SHADER_SOURCES,
  sampleKeyRamp, decayEnvelope, sampleCinematicCue, normalizeCinematicOptions, createCinematicDirector, CinematicDirectorV49,
} from '../src/dungeon/darkchoco_enchant_ao_cinematic_v49.js';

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
const DEG = Math.PI / 180;
const srgbToLinearT = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const hexLin = (hex) => { const n = parseInt(hex.slice(1), 16); return [srgbToLinearT(((n >> 16) & 255) / 255), srgbToLinearT(((n >> 8) & 255) / 255), srgbToLinearT((n & 255) / 255)]; };

const SRC = readFileSync(new URL('../src/dungeon/darkchoco_enchant_ao_cinematic_v49.js', import.meta.url), 'utf8');

/* ════════════════════ 1. 정적 규율 · 모듈 규격 ════════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('no Math.random', !/Math\.random\s*\(/.test(SRC));
check('no window/document/eval/new Function', !/\bwindow\./.test(SRC) && !/\bdocument\./.test(SRC) && !/\beval\s*\(/.test(SRC) && !/new Function\s*\(/.test(SRC));
check('zero imports / zero require (pure injected module)', !/^\s*import\s/m.test(SRC) && !/\brequire\s*\(/.test(SRC));
check('module id/version', MODULE_ID === 'darkchoco_enchant_ao_cinematic_v49' && MODULE_VERSION === '49.0.0');
check('default export carries all three builders', V49 && V49.createWeaponEnchant === createWeaponEnchant
  && V49.createContactGroundAO === createContactGroundAO && V49.createCinematicDirector === createCinematicDirector
  && V49.injectEnchantVertex === injectEnchantVertex && V49.contactAOShape === contactAOShape && V49.sampleCinematicCue === sampleCinematicCue);
check('brief name handles exist & wired', ['WeaponEnchantVFXV49', 'ContactGroundAOV49', 'CinematicDirectorV49'].every((k) => V49[k] && Object.isFrozen(V49[k]) && typeof V49[k].create === 'function'));
check('WeaponEnchantVFXV49 handle', WeaponEnchantVFXV49.id === 'WeaponEnchantVFXV49' && WeaponEnchantVFXV49.create === createWeaponEnchant
  && WeaponEnchantVFXV49.defaults === ENCHANT_DEFAULTS && WeaponEnchantVFXV49.types === ENCHANT_TYPES && WeaponEnchantVFXV49.grades === ENCHANT_GRADES);
check('ContactGroundAOV49 handle', ContactGroundAOV49.id === 'ContactGroundAOV49' && ContactGroundAOV49.create === createContactGroundAO
  && ContactGroundAOV49.defaults === AO_DEFAULTS && ContactGroundAOV49.shaderSources === AO_SHADER_SOURCES);
check('CinematicDirectorV49 handle', CinematicDirectorV49.id === 'CinematicDirectorV49' && CinematicDirectorV49.create === createCinematicDirector
  && CinematicDirectorV49.defaults === CINEMATIC_DEFAULTS && CinematicDirectorV49.cues === CINEMATIC_CUES);
check('constants deeply frozen', isFrozenDeep(ENCHANT_DEFAULTS) && isFrozenDeep(ENCHANT_RANGES) && isFrozenDeep(ENCHANT_PALETTE)
  && isFrozenDeep(ENCHANT_TYPE_IDS) && isFrozenDeep(ENCHANT_GRADE_INTENSITY) && isFrozenDeep(ENCHANT_SHADER_SOURCES)
  && isFrozenDeep(AO_DEFAULTS) && isFrozenDeep(AO_RANGES) && isFrozenDeep(AO_SHADER_SOURCES)
  && isFrozenDeep(CINEMATIC_CUES) && isFrozenDeep(CINEMATIC_DEFAULTS) && isFrozenDeep(CINEMATIC_RANGES) && isFrozenDeep(CINEMATIC_SHADER_SOURCES));
check('ENCHANT_TYPES 4 types exact & ids aligned', JSON.stringify(ENCHANT_TYPES) === JSON.stringify(['fire', 'frost', 'lightning', 'holy'])
  && ENCHANT_TYPES.every((k, i) => ENCHANT_TYPE_IDS[k] === i) && ENCHANT_TYPE_LABELS.holy === '암흑/성광');
check('ENCHANT palette frozen & hex', ENCHANT_TYPES.every((k) => /^#[0-9a-fA-F]{6}$/.test(ENCHANT_PALETTE[k].A) && /^#[0-9a-fA-F]{6}$/.test(ENCHANT_PALETTE[k].B)));

/* ════════════════════ 2. ① WeaponEnchantVFXV49 — 순수 함수 ════════════════════ */
check('effective intensity: none 0', enchantEffectiveIntensity('none', 1) === 0 && enchantEffectiveIntensity('none', 3) === 0);
check('effective intensity: grade ladder monotonic', ['common', 'rare', 'epic', 'legendary', 'mythic'].every((g, i, a) => i === 0 || ENCHANT_GRADE_INTENSITY[g] > ENCHANT_GRADE_INTENSITY[a[i - 1]]));
check('effective intensity: epic × 1 = 1.05 · mythic × 2 = 3.5', near(enchantEffectiveIntensity('epic', 1), 1.05, 1e-9) && near(enchantEffectiveIntensity('mythic', 2), ENCHANT_GRADE_INTENSITY.mythic * 2, 1e-9));
check('effective intensity: clamps mul [0,3] & unknown grade 0', near(enchantEffectiveIntensity('epic', 99), 1.05 * 3, 1e-9) && enchantEffectiveIntensity('epic', -2) === 0 && enchantEffectiveIntensity('nope', 1) === 0);
check('effective intensity: non-number mul → ×1', near(enchantEffectiveIntensity('rare', NaN), 0.8, 1e-9));

throwsType(() => normalizeEnchantOptions({ bogus: 1 }), TypeError, 'enchant opts: unknown key throws');
throwsType(() => normalizeEnchantOptions('fire'), TypeError, 'enchant opts: non-object throws');
throwsType(() => normalizeEnchantOptions({ type: 'ice' }), RangeError, 'enchant opts: unknown type throws');
throwsType(() => normalizeEnchantOptions({ grade: 'super' }), RangeError, 'enchant opts: unknown grade throws');
throwsType(() => normalizeEnchantOptions({ intensity: -1 }), RangeError, 'enchant opts: intensity range');
throwsType(() => normalizeEnchantOptions({ intensity: NaN }), TypeError, 'enchant opts: intensity NaN');
throwsType(() => normalizeEnchantOptions({ speed: 0 }), RangeError, 'enchant opts: speed range');
throwsType(() => normalizeEnchantOptions({ rimPower: 9 }), RangeError, 'enchant opts: rimPower range');
throwsType(() => normalizeEnchantOptions({ seed: 1.5 }), TypeError, 'enchant opts: seed int');
throwsType(() => normalizeEnchantOptions({ seed: 10000 }), RangeError, 'enchant opts: seed range');
const eOpt = normalizeEnchantOptions({ type: 'frost', grade: 'legendary', intensity: 1.2, speed: 2, rimPower: 3, seed: 7 });
check('enchant opts: frozen & values', Object.isFrozen(eOpt) && eOpt.type === 'frost' && eOpt.grade === 'legendary' && eOpt.intensity === 1.2 && eOpt.seed === 7);

{
  // 실제 r147 ShaderChunk 문자열에 주입
  const vSrc = THREE.ShaderChunk.meshphysical_vert;
  const fSrc = THREE.ShaderChunk.meshphysical_frag;
  const vOut = injectEnchantVertex(vSrc);
  check('inject vertex: varying + body added', vOut.indexOf('varying vec3 vEnchPos;') >= 0 && vOut.indexOf('vEnchPos = position;') >= 0);
  check('inject vertex: anchors preserved', vOut.indexOf('#include <common>') >= 0 && vOut.indexOf('#include <begin_vertex>') >= 0 && vOut.indexOf('#include <project_vertex>') >= 0);
  check('inject vertex: idempotent', injectEnchantVertex(vOut) === vOut);
  check('inject vertex: varying precedes main body', vOut.indexOf('varying vec3 vEnchPos;') < vOut.indexOf('void main()') && vOut.indexOf('vEnchPos = position;') > vOut.indexOf('#include <begin_vertex>'));
  const fOut = injectEnchantFragment(fSrc);
  check('inject fragment: parser + glow added', fOut.indexOf('vec3 v49EnchantGlow(') >= 0 && fOut.indexOf('gl_FragColor.rgb += v49EnchantGlow(vEnchPos, normal, vViewPosition);') >= 0);
  check('inject fragment: all uniforms declared', ['uEnchTime', 'uEnchType', 'uEnchIntensity', 'uEnchRimPower', 'uEnchSeed', 'uEnchColorA', 'uEnchColorB'].every((u) => fOut.indexOf('uniform float ' + u) >= 0 || fOut.indexOf('uniform vec3 ' + u) >= 0));
  check('inject fragment: idempotent', injectEnchantFragment(fOut) === fOut);
  check('inject fragment: glow added after output_fragment and before tonemapping', fOut.indexOf('#include <output_fragment>') < fOut.indexOf('gl_FragColor.rgb += v49EnchantGlow(') && fOut.indexOf('gl_FragColor.rgb += v49EnchantGlow(') < fOut.indexOf('#include <tonemapping_fragment>'));
  check('inject fragment: 4 property branches present', ['flame', 'crystal', 'arc', 'glint'].every((k) => fOut.indexOf(k) >= 0) && fOut.indexOf('uEnchType < 0.5') >= 0 && fOut.indexOf('uEnchType < 1.5') >= 0 && fOut.indexOf('uEnchType < 2.5') >= 0);
  check('inject fragment: anchors common & output kept', fOut.indexOf('#include <common>') >= 0 && fOut.indexOf('#include <output_fragment>') >= 0 && fOut.indexOf('#include <encodings_fragment>') >= 0);
  check('inject fragment: minimal fallback', injectEnchantFragment('#include <common>\n#include <output_fragment>').indexOf('v49EnchantGlow(') >= 0);
  throwsType(() => injectEnchantFragment('#include <common>\nvoid main(){}'), Error, 'inject fragment: missing output anchor throws');
  check('shader source exports wired', ENCHANT_SHADER_SOURCES.vertexPars === ENCHANT_VERTEX_PARS && ENCHANT_SHADER_SOURCES.fragmentBody === ENCHANT_FRAGMENT_BODY
    && ENCHANT_VERTEX_PARS.indexOf('vEnchPos') >= 0 && ENCHANT_FRAGMENT_PARS.indexOf('uEnchColorB') >= 0);
}

/* ════════════════════ 3. ① WeaponEnchantVFXV49 — 실 r147 onBeforeCompile ════════════════════ */
throwsType(() => createWeaponEnchant(null), TypeError, 'enchant create: null THREE throws');
throwsType(() => createWeaponEnchant({}), TypeError, 'enchant create: THREE without Color throws');
{
  const enc = createWeaponEnchant(THREE);
  check('enchant: default state (fire · epic → 1.05)', enc.getState().type === 'fire' && enc.getState().grade === 'epic' && near(enc.getState().effectiveIntensity, 1.05, 1e-9));
  check('enchant: stats frozen · zero added draw calls', Object.isFrozen(enc.stats) && enc.stats.drawCallsAdded === 0 && enc.getStats().attachedMaterials === 0);
  check('enchant: uniforms exist & shared colors linear', enc.uniforms.uEnchTime && enc.uniforms.uEnchType.value === 0 && near(enc.uniforms.uEnchIntensity.value, 1.05, 1e-9)
    && near(enc.uniforms.uEnchColorA.value.r, hexLin('#ff5a1f')[0], 1e-5) && near(enc.uniforms.uEnchColorB.value.b, hexLin('#ffd166')[2], 1e-5));

  const mat = new THREE.MeshStandardMaterial({ color: 0x777777, roughness: 0.4, metalness: 0.8 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.2, 0.05), mat);
  const origOB = mat.onBeforeCompile;
  const origKey = mat.customProgramCacheKey;
  const v0 = mat.version;
  check('enchant attach(mesh) → 1', enc.attach(mesh) === 1);
  check('enchant attach: onBeforeCompile replaced · needsUpdate bumped', mat.onBeforeCompile !== origOB && mat.version > v0);
  check('enchant attach: cache key carries v49 marker', String(mat.customProgramCacheKey()).indexOf('v49_enchant_v1') >= 0);
  check('enchant attach: double attach idempotent (0)', enc.attach(mesh) === 0 && enc.getState().attached === 1);

  const shader = { vertexShader: THREE.ShaderChunk.meshphysical_vert, fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  mat.onBeforeCompile(shader);
  check('enchant compile: vertex/fragment patched', shader.vertexShader.indexOf('varying vec3 vEnchPos;') >= 0 && shader.fragmentShader.indexOf('gl_FragColor.rgb += v49EnchantGlow(') >= 0);
  check('enchant compile: 7 uniforms bound to shared objects', ['uEnchTime', 'uEnchType', 'uEnchIntensity', 'uEnchRimPower', 'uEnchSeed', 'uEnchColorA', 'uEnchColorB'].every((k) => shader.uniforms[k] === enc.uniforms[k]));
  check('enchant compile: count 1', enc.getState().compiles === 1);
  mat.onBeforeCompile(shader);
  check('enchant compile: same shader object not double-injected', enc.getState().compiles === 1 && (shader.fragmentShader.match(/gl_FragColor\.rgb \+= v49EnchantGlow\(/g) || []).length === 1);
  const shader2 = { vertexShader: THREE.ShaderChunk.meshphysical_vert, fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  mat.onBeforeCompile(shader2);
  check('enchant compile: fresh shader counts 2', enc.getState().compiles === 2 && shader2.uniforms.uEnchTime === enc.uniforms.uEnchTime);

  // 그룹 traverse — 3 표준 재질 + 1 비지원(MeshBasicMaterial)
  const group = new THREE.Group();
  const mats = [new THREE.MeshStandardMaterial(), new THREE.MeshPhysicalMaterial(), new THREE.MeshStandardMaterial()];
  for (const m of mats) group.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), m));
  group.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial()));
  check('enchant attach(group): 3 standard/physical patched · basic skipped', enc.attach(group) === 3 && enc.getState().attached === 4);
  check('enchant attach(group): basic material untouched', group.children[3].material.onBeforeCompile === THREE.Material.prototype.onBeforeCompile);
  check('enchant detach one material → 1', enc.detach(mats[0]) === 1 && enc.getState().attached === 3 && mats[0].onBeforeCompile === THREE.Material.prototype.onBeforeCompile);
  // 훅 체이닝 — 기존 onBeforeCompile 보존
  let chained = 0;
  const matC = new THREE.MeshStandardMaterial();
  matC.onBeforeCompile = function custom(sh) { chained += 1; sh.userData = (sh.userData || 0) + 1; };
  const enc2 = createWeaponEnchant(THREE, { type: 'lightning', grade: 'rare', seed: 12 });
  check('enchant2 attach material with existing hook', enc2.attach(matC) === 1);
  const shC = { vertexShader: THREE.ShaderChunk.meshphysical_vert, fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  matC.onBeforeCompile(shC);
  check('enchant2: previous onBeforeCompile chained', chained === 1 && shC.userData === 1 && shC.uniforms.uEnchType.value === 2);

  // 런타임 전환
  enc.setType('frost');
  check('enchant setType frost → id 1 · palette swapped', enc.uniforms.uEnchType.value === 1 && near(enc.uniforms.uEnchColorA.value.r, hexLin('#7fd4ff')[0], 1e-5)
    && near(enc.uniforms.uEnchColorB.value.g, hexLin('#e8fbff')[1], 1e-5));
  check('enchant setType invalid ignored', enc.setType('poison') === 'frost' && enc.getState().type === 'frost');
  enc.setType('lightning'); enc.setType('holy');
  check('enchant setType holy → id 3', enc.uniforms.uEnchType.value === 3 && near(enc.uniforms.uEnchColorA.value.r, hexLin('#8a3dff')[0], 1e-5));
  check('enchant setGrade mythic → 1.75', enc.setGrade('mythic') === 'mythic' && near(enc.uniforms.uEnchIntensity.value, 1.75, 1e-9));
  check('enchant setGrade none → 0 · invalid ignored', enc.setGrade('none') === 'none' && enc.uniforms.uEnchIntensity.value === 0 && enc.setGrade('godly') === 'none');
  enc.setGrade('epic');
  check('enchant setIntensity 2 → 2.1 · clamp 99 → 3 (3.15) · NaN ignored', near(enc.setIntensity(2), 2.1, 1e-9) && near(enc.setIntensity(99), 1.05 * 3, 1e-9) && near(enc.setIntensity(NaN), 1.05 * 3, 1e-9));
  enc.setIntensity(1);
  enc.setSpeed(2);
  check('enchant update: dt 0.1 × speed 2 → time 0.2', near(enc.update(0.1), 0.2, 1e-9) && near(enc.uniforms.uEnchTime.value, 0.2, 1e-9));
  check('enchant update: dt clamped 0.25 → +0.5', near(enc.update(5), 0.7, 1e-9));
  check('enchant seek(0.3) · negative clamps 0', near(enc.seek(0.3), 0.3, 1e-9) && enc.seek(-4) === 0 && near(enc.uniforms.uEnchTime.value, 0, 1e-12));
  check('enchant setRimPower clamp [0.5, 8]', enc.setRimPower(5) === 5 && enc.uniforms.uEnchRimPower.value === 5 && enc.setRimPower(100) === 8 && enc.setRimPower('x') === 8);
  check('enchant setVisible(false) → intensity 0 · back restores', enc.setVisible(false) === false && enc.uniforms.uEnchIntensity.value === 0 && enc.setVisible(true) === true && near(enc.uniforms.uEnchIntensity.value, 1.05, 1e-9));
  check('enchant getState/getStats', enc.getState().attached === 3 && enc.getStats().attachedMaterials === 3 && Object.isFrozen(enc.getStats()));

  // 원복 dispose
  const vBefore = mat.version;
  const rep = enc.dispose();
  check('enchant dispose: report 3 materials restored · no draw calls', rep.disposed === true && rep.materials === 3 && rep.restored === 3 && rep.drawCallsAdded === 0 && rep.module === MODULE_ID);
  check('enchant dispose: original hook restored · needsUpdate bumped', mat.onBeforeCompile === origOB && mat.customProgramCacheKey === origKey && mat.version > vBefore);
  check('enchant dispose: idempotent same report · isDisposed · attach after dispose 0', enc.dispose() === rep && enc.isDisposed() === true && enc.attach(new THREE.MeshStandardMaterial()) === 0 && enc.getState().disposed === true);
  check('enchant update after dispose frozen time', enc.update(0.2) === 0);
  const rep2 = enc2.dispose();
  check('enchant2 dispose: 1 material · hook restored', rep2.materials === 1 && matC.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile && enc2.isDisposed());
}

/* ════════════════════ 4. ② ContactGroundAOV49 — 순수 함수 ════════════════════ */
{
  const s0 = contactAOShape(0.7, 0, 0, 45 * DEG, {});
  check('AO shape: sun az 0 → AO shifts −Z (opposite sun)', near(s0.dirX, 0, 1e-9) && near(s0.dirZ, -1, 1e-9) && s0.offsetZ < 0 && near(s0.offsetX, 0, 1e-9));
  check('AO shape: flat 45° numbers (offset 0.1176 · major 0.90825 · minor 0.644 · alpha 0.82)', near(s0.offsetDist, 0.7 * 0.42 * 1 * 0.4, 1e-9) && near(s0.major, 0.7 * (1 + 0.85 * 0.35), 1e-9)
    && near(s0.minor, 0.7 * (1 - 0.16 * 0.5), 1e-9) && near(s0.alpha, 0.82, 1e-9) && near(s0.bias, 0.55, 1e-9));
  check('AO shape: ellipse elongated along sun-opposite (major > radius > minor)', s0.major > 0.7 && s0.minor < 0.7 && s0.major > s0.minor);
  const s90 = contactAOShape(0.7, 0, 90 * DEG, 45 * DEG, {});
  check('AO shape: sun az 90° → dir −X', near(s90.dirX, -1, 1e-9) && near(s90.dirZ, 0, 1e-9) && s90.offsetX < 0);
  const s180 = contactAOShape(0.7, 0, 180 * DEG, 45 * DEG, {});
  check('AO shape: sun az 180° flips offset vs az 0', near(s180.offsetZ, -s0.offsetZ, 1e-9) && near(s180.dirZ, 1, 1e-9));
  const sH = contactAOShape(0.7, 1.5, 0, 45 * DEG, {});
  check('AO shape: height → fainter alpha · wider offset/major · softer', sH.alpha < s0.alpha && near(sH.alpha, 0.82 / (1 + 1.5 * 0.35 * 1.5), 1e-9) && sH.offsetDist > s0.offsetDist
    && sH.major > s0.major && sH.softness > s0.softness && near(sH.softness, 0.78 + 1.5 * 0.05, 1e-9));
  const sLow = contactAOShape(0.7, 0, 0, 15 * DEG, {});
  check('AO shape: low sun → lateral clamp 3.2 → longer major/offset', near(sLow.lateral, 3.2, 1e-9) && sLow.major > s0.major && sLow.offsetDist > s0.offsetDist);
  const sR = contactAOShape(1.4, 0, 0, 45 * DEG, {});
  check('AO shape: radius linear scaling', near(sR.major, s0.major * 2, 1e-9) && near(sR.minor, s0.minor * 2, 1e-9) && near(sR.offsetDist, s0.offsetDist * 2, 1e-9));
  const sS = contactAOShape(0.5, 0, 0, 45 * DEG, { opacity: 0.4, softness: 0.5, stretch: 0, offset: 0, directionalBias: 0 });
  check('AO shape: cfg overrides (stretch 0 → major=radius · offset 0 centered · bias 0)', near(sS.major, 0.5, 1e-9) && near(sS.minor, 0.5 * (1 - 0.16 * 0.5), 1e-9) && sS.offsetDist === 0 && sS.bias === 0 && near(sS.alpha, 0.4, 1e-9) && near(sS.softness, 0.5, 1e-9));
  check('AO shape: garbage inputs safe', contactAOShape(NaN, -3, NaN, NaN, {}).major > 0 && contactAOShape(0.5, 0, 0, 45 * DEG, {}).alpha <= 1);
  const sClamp = contactAOShape(0.5, 99, 0, 45 * DEG, {});
  check('AO shape: values stay finite & alpha ≥ 0 (height 99)', Number.isFinite(sClamp.alpha) && sClamp.alpha >= 0 && sClamp.alpha < 0.05);
}
{
  const b0 = buildAOBasis(0, -1, [0, 1, 0]);
  check('AO basis flat: X=dir(0,0,−1) · Y=up · Z=X×Y=(1,0,0)', near(b0.x[0], 0, 1e-9) && near(b0.x[2], -1, 1e-9) && near(b0.y[1], 1, 1e-9) && near(b0.z[0], 1, 1e-9) && near(b0.z[2], 0, 1e-9));
  const nSlope = [0, 0.8, 0.6];
  const bs = buildAOBasis(0, -1, nSlope);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);
  check('AO basis slope: unit & orthogonal (X·Y · X·Z · Y·Z 0)', near(len(bs.x), 1, 1e-9) && near(len(bs.y), 1, 1e-9) && near(len(bs.z), 1, 1e-9)
    && Math.abs(dot(bs.x, bs.y)) < 1e-9 && Math.abs(dot(bs.x, bs.z)) < 1e-9 && Math.abs(dot(bs.y, bs.z)) < 1e-9);
  check('AO basis slope: Y = normal · X tangent to plane (projected sun-opposite)', near(bs.y[1], 0.8, 1e-9) && near(bs.y[2], 0.6, 1e-9)
    && near(bs.x[0], 0, 1e-9) && near(bs.x[1], 0.6, 1e-9) && near(bs.x[2], -0.8, 1e-9));
  const cx = [bs.x[1] * bs.y[2] - bs.x[2] * bs.y[1], bs.x[2] * bs.y[0] - bs.x[0] * bs.y[2], bs.x[0] * bs.y[1] - bs.x[1] * bs.y[0]];
  check('AO basis: right-handed Z = X × Y', near(cx[0], bs.z[0], 1e-9) && near(cx[1], bs.z[1], 1e-9) && near(cx[2], bs.z[2], 1e-9));
  const bd = buildAOBasis(1, 0, [1, 0, 0]); // 퇴화 — 법선이 수평 방향과 평행
  check('AO basis degenerate: still orthonormal & right-handed', near(len(bd.x), 1, 1e-9) && Math.abs(dot(bd.x, bd.y)) < 1e-9 && near(dot(bd.y, [1, 0, 0]), 1, 1e-9));
  const bn = buildAOBasis(0, -1, [0, 2, 0]); // 비단위 법선 정규화
  check('AO basis: non-unit normal normalized', near(bn.y[1], 1, 1e-9));
}
{
  check('aoFalloff: center/inner plateau 1', aoFalloff(0, 0.78) === 1 && aoFalloff(0.22, 0.78) === 1);
  check('aoFalloff: ≥1 → 0 · negative/NaN → 0', aoFalloff(1, 0.78) === 0 && aoFalloff(1.5, 0.78) === 0 && aoFalloff(-1, 0.78) === 0 && aoFalloff(NaN, 0.78) === 0);
  let prev = 2; let mono = true; let midVal = 0;
  for (let d = 0; d <= 1.0001; d += 0.01) {
    const a = aoFalloff(d, 0.78);
    if (a > prev + 1e-12 || a < 0 || a > 1) mono = false;
    prev = a;
    if (Math.abs(d - 0.6) < 1e-9) midVal = a;
  }
  check('aoFalloff: monotonic decreasing · [0,1] · mid ≈ 0.41', mono && midVal > 0.3 && midVal < 0.55);
  check('aoFalloff: softer edge (higher softness) → more gradual (lower mid alpha)', aoFalloff(0.6, 0.92) < aoFalloff(0.6, 0.5) && aoFalloff(0.6, 0.5) > 0);
  throwsType(() => normalizeAOOptions({ bogus: 1 }), TypeError, 'AO opts: unknown key throws');
  throwsType(() => normalizeAOOptions(null), TypeError, 'AO opts: null throws');
  throwsType(() => normalizeAOOptions({ capacity: 8 }), RangeError, 'AO opts: capacity range');
  throwsType(() => normalizeAOOptions({ capacity: 12.5 }), TypeError, 'AO opts: capacity int');
  throwsType(() => normalizeAOOptions({ sunAzimuth: 400 }), RangeError, 'AO opts: sunAzimuth range');
  throwsType(() => normalizeAOOptions({ sunElevation: 2 }), RangeError, 'AO opts: sunElevation range');
  throwsType(() => normalizeAOOptions({ opacity: 1.5 }), RangeError, 'AO opts: opacity range');
  throwsType(() => normalizeAOOptions({ softness: 0.1 }), RangeError, 'AO opts: softness range');
  throwsType(() => normalizeAOOptions({ stretch: 2.5 }), RangeError, 'AO opts: stretch range');
  throwsType(() => normalizeAOOptions({ offset: -1 }), RangeError, 'AO opts: offset range');
  throwsType(() => normalizeAOOptions({ heightFalloff: 3 }), RangeError, 'AO opts: heightFalloff range');
  throwsType(() => normalizeAOOptions({ directionalBias: 2 }), RangeError, 'AO opts: directionalBias range');
  throwsType(() => normalizeAOOptions({ lift: 1 }), RangeError, 'AO opts: lift range');
  throwsType(() => normalizeAOOptions({ color: 'red' }), TypeError, 'AO opts: color hex');
  throwsType(() => normalizeAOOptions({ groundNormal: [0, 0, 0] }), RangeError, 'AO opts: zero groundNormal');
  throwsType(() => normalizeAOOptions({ parent: {} }), TypeError, 'AO opts: parent without add');
  const aOpt = normalizeAOOptions({ capacity: 32, sunAzimuth: 120, groundNormal: [0, 2, 0] });
  check('AO opts: frozen & normalized normal', Object.isFrozen(aOpt) && aOpt.capacity === 32 && aOpt.sunAzimuth === 120 && near(aOpt.groundNormal[1], 1, 1e-9));
}

/* ════════════════════ 5. ② ContactGroundAOV49 — 실 r147 InstancedMesh ════════════════════ */
throwsType(() => createContactGroundAO(null), TypeError, 'AO create: null THREE throws');
throwsType(() => createContactGroundAO({}), TypeError, 'AO create: empty THREE throws');
{
  const scene = new THREE.Scene();
  const ao = createContactGroundAO(THREE, { sunAzimuth: 0, sunElevation: 45, parent: scene });
  check('AO: InstancedMesh 1드로우콜 128슬롯 · scene child', ao.mesh.isInstancedMesh === true && ao.mesh.count === 128 && scene.children.length === 1 && scene.children[0] === ao.mesh);
  check('AO: 1 geometry · 1 material · 0 textures', ao.getStats().geometries === 1 && ao.getStats().materials === 1 && ao.getStats().textures === 0 && ao.getStats().drawCalls === 1 && Object.isFrozen(ao.stats));
  check('AO: shader sources wired', ao.material.vertexShader === AO_VERTEX_SHADER && ao.material.fragmentShader === AO_FRAGMENT_SHADER.replace('#include <encodings_fragment>', THREE.ShaderChunk.colorspace_fragment && !THREE.ShaderChunk.encodings_fragment ? '#include <colorspace_fragment>' : '#include <encodings_fragment>'));
  check('AO: transparent · no depth write · polygonOffset', ao.material.transparent === true && ao.material.depthWrite === false && ao.material.polygonOffset === true);
  const aoAttr = ao.geometry.attributes.aAO;
  check('AO: aAO InstancedBufferAttribute 128×4', aoAttr && aoAttr.isInstancedBufferAttribute === true && aoAttr.itemSize === 4 && aoAttr.array.length === 512 && aoAttr.array[3] === 0);
  check('AO: initial state all inactive · matrices zero-scale', ao.getState().activeCount === 0 && ao.mesh.instanceMatrix.array[0] === 0 && ao.mesh.instanceMatrix.array[5] === 0);

  const i0 = ao.place(1, 0, 2, { radius: 0.7 });
  check('AO place → slot 0 · activeCount 1', i0 === 0 && ao.getState().activeCount === 1 && ao.getState().placedTotal === 1);
  const info0 = ao.getSlotInfo(0);
  check('AO slot0 info matches pure shape', info0.active === true && near(info0.offsetZ, -0.1176, 1e-6) && near(info0.offsetX, 0, 1e-6) && near(info0.major, 0.90825, 1e-6)
    && near(info0.minor, 0.644, 1e-6) && near(info0.alpha, 0.82, 1e-6) && near(info0.bias, 0.55, 1e-6) && info0.normal[1] === 1);
  const m = new THREE.Matrix4();
  ao.mesh.getMatrixAt(0, m);
  const el = m.elements;
  check('AO matrix0: translation x=1 · y=lift · z=2+offsetZ', near(el[12], 1, 1e-6) && near(el[13], 0.018, 1e-6) && near(el[14], 2 - 0.1176, 1e-6));
  check('AO matrix0: X 축 길이 = 2×major · Z 축 길이 = 2×minor · Y = up', near(Math.hypot(el[0], el[1], el[2]), 2 * 0.90825, 1e-6) && near(Math.hypot(el[8], el[9], el[10]), 2 * 0.644, 1e-6)
    && near(el[4], 0, 1e-6) && near(el[5], 1, 1e-6) && near(el[6], 0, 1e-6));
  check('AO aAO data0 = alpha·softness·bias·active', near(aoAttr.array[0], 0.82, 1e-6) && near(aoAttr.array[1], 0.78, 1e-6) && near(aoAttr.array[2], 0.55, 1e-6) && aoAttr.array[3] === 1);

  // 경사면 적응
  const iS = ao.place(0, 0, 0, { radius: 0.5, groundNormal: [0, 0.8, 0.6] });
  const mS = new THREE.Matrix4();
  ao.mesh.getMatrixAt(iS, mS);
  const eS = mS.elements;
  check('AO slope: Y axis = slope normal (0,0.8,0.6)', near(eS[4], 0, 1e-6) && near(eS[5], 0.8, 1e-6) && near(eS[6], 0.6, 1e-6));
  check('AO slope: X axis tangent & ⟂ normal', Math.abs(eS[0] * 0 + eS[1] * 0.8 + eS[2] * 0.6) < 1e-6 && near(Math.hypot(eS[0], eS[1], eS[2]), 2 * 0.5 * (1 + 0.85 * 0.35), 1e-6));
  check('AO slope: position hugs plane (P·n = lift)', near(eS[12] * 0 + eS[13] * 0.8 + eS[14] * 0.6, 0.018, 1e-6) && eS[13] > 0);
  const infoS = ao.getSlotInfo(iS);
  check('AO slope: slot info basis matches buildAOBasis', (() => {
    const bb = buildAOBasis(0, -1, [0, 0.8, 0.6]);
    return infoS.basisX && infoS.basisY && infoS.basisZ
      && near(infoS.basisX[0], bb.x[0], 1e-6) && near(infoS.basisX[1], bb.x[1], 1e-6) && near(infoS.basisX[2], bb.x[2], 1e-6)
      && near(infoS.basisY[0], bb.y[0], 1e-6) && near(infoS.basisY[1], bb.y[1], 1e-6) && near(infoS.basisY[2], bb.y[2], 1e-6)
      && near(infoS.basisZ[0], bb.z[0], 1e-6) && near(infoS.basisZ[1], bb.z[1], 1e-6) && near(infoS.basisZ[2], bb.z[2], 1e-6);
  })());
  check('AO slope: info basisY = (0,0.8,0.6) · basisX tangent', near(infoS.basisY[1], 0.8, 1e-6) && near(Math.abs(infoS.basisX[0] * 0 + infoS.basisX[1] * 0.8 + infoS.basisX[2] * 0.6), 0, 1e-6));

  // move · setSlot
  check('AO move updates translation', ao.move(1, 4, 0, -3) === true && near(ao.getSlotInfo(1).x, 4, 1e-9));
  const beforeH = ao.getSlotInfo(1);
  check('AO setSlot(height 2) → alpha lower · softness higher · offset larger', ao.setSlot(1, { height: 2 }) === true
    && ao.getSlotInfo(1).alpha < beforeH.alpha && ao.getSlotInfo(1).softness > beforeH.softness && Math.hypot(ao.getSlotInfo(1).offsetX, ao.getSlotInfo(1).offsetZ) > Math.hypot(beforeH.offsetX, beforeH.offsetZ));
  check('AO setSlot invalid index/patch → false', ao.setSlot(-1, {}) === false && ao.setSlot(200, {}) === false && ao.setSlot(0, 'x') === false);
  check('AO place invalid coords → -1', ao.place(NaN, 0, 0) === -1 && ao.place(0, Infinity, 0) === -1 && ao.place(0, 0, 'a') === -1);
  check('AO move/remove invalid → false', ao.move(-1, 0, 0, 0) === false && ao.remove(999) === false && ao.move(0, NaN, 0, 0) === false);

  // setSun 방향 반전
  ao.setSun(180, 45);
  check('AO setSun 180 → offset flips +Z · dir flips', ao.getSlotInfo(0).offsetZ > 0 && near(ao.getSlotInfo(0).dirZ, 1, 1e-9));
  const mFlip = new THREE.Matrix4(); ao.mesh.getMatrixAt(0, mFlip);
  check('AO setSun 180: matrix translation z = 2 + 0.1176', near(mFlip.elements[14], 2 + 0.1176, 1e-6));
  ao.setSun(90, 45);
  check('AO setSun 90 → dir −X offsetX < 0 · sun.dir x ≈ +1', ao.getSlotInfo(0).offsetX < 0 && near(ao.getSun().dir[0], Math.cos(45 * DEG), 1e-6));
  check('AO setSun garbage ignored', near(ao.setSun('x', 'y').azimuth, 90, 1e-9));
  ao.setSun(0, 45);

  // 세터
  check('AO setOpacity 0.5 → alpha 0.5 (height 0 slot0)', ao.setOpacity(0.5) === 0.5 && near(ao.getSlotInfo(0).alpha, 0.5, 1e-6));
  ao.setOpacity(0.82);
  const majorBefore = ao.getSlotInfo(0).major;
  check('AO setStretch 2 → major grows (clamped) · setStretch 99 → 2', ao.setStretch(2) === 2 && ao.getSlotInfo(0).major > majorBefore && ao.setStretch(99) === 2);
  ao.setStretch(0.85);
  check('AO setSoftness clamp · setHeightFalloff clamp · setDirectionalBias clamp · setLift clamp',
    ao.setSoftness(0.5) === 0.5 && ao.setSoftness(0.01) === 0.15 && ao.setHeightFalloff(1) === 1 && ao.setDirectionalBias(0) === 0 && ao.setLift(0.03) === 0.03);
  const gInfo = ao.setGroundNormal([0, 1, 0]);
  check('AO setGroundNormal valid array · invalid ignored', near(gInfo[1], 1, 1e-9) && near(ao.setGroundNormal('bad')[1], 1, 1e-9));

  // 링버퍼 랩
  ao.clear();
  check('AO clear: returns cleared count · activeCount 0 · nextSlot reset', ao.getState().activeCount === 0 && ao.getState().nextSlot === 0);
  for (let k = 0; k < 130; k += 1) ao.place(k * 0.1, 0, 0, { radius: 0.3 });
  check('AO ring wrap: 130 placed → active 128 · placedTotal 130 · nextSlot 2', ao.getState().activeCount === 128 && ao.getState().placedTotal === 130 && ao.getState().nextSlot === 2);
  const infoWrapped = ao.getSlotInfo(0);
  check('AO ring wrap: slot 0 overwritten by 129th placement (x = 128×0.1)', infoWrapped.active === true && near(infoWrapped.x, 12.8, 1e-6));
  check('AO getSlotInfo invalid → null', ao.getSlotInfo(-1) === null && ao.getSlotInfo(128) === null && ao.getSlotInfo(1.5) === null);
  check('AO setVisible false/true toggles mesh', ao.setVisible(false) === false && ao.mesh.visible === false && ao.setVisible(true) === true && ao.mesh.visible === true);
  check('AO getState frozen · sun frozen', Object.isFrozen(ao.getState()) && Object.isFrozen(ao.getSun()) && ao.getState().revision > 0);

  const rep = ao.dispose();
  check('AO dispose report: 1/1/0 · removed parent · errors 0', rep.disposed === true && rep.geometries === 1 && rep.materials === 1 && rep.textures === 0 && rep.removedFromParent === 1 && rep.errors === 0 && rep.capacity === 128);
  check('AO dispose: scene empty · isDisposed · idempotent · place −1', scene.children.length === 0 && ao.isDisposed() === true && ao.dispose() === rep && ao.place(0, 0, 0) === -1 && ao.getState().disposed === true);
}

/* ════════════════════ 6. ③ CinematicDirectorV49 — 순수 함수 ════════════════════ */
{
  const keys = [[0, 1], [1, 0.5], [2, 0.5]];
  check('ramp: exact keys · clamp both ends', sampleKeyRamp(keys, 0) === 1 && sampleKeyRamp(keys, 1) === 0.5 && sampleKeyRamp(keys, 2) === 0.5
    && sampleKeyRamp(keys, -5) === 1 && sampleKeyRamp(keys, 9) === 0.5);
  check('ramp: smoothstep midpoint 0.75 (not linear 0.75? smoothstep 0.5 → 0.75)', near(sampleKeyRamp(keys, 0.5), 0.75, 1e-9));
  check('ramp: quarter point eased (smoothstep(0.25) = 0.15625 → 1 − 0.5×0.15625 = 0.921875)', near(sampleKeyRamp(keys, 0.25), 1 - 0.5 * 0.15625, 1e-9));
  check('ramp: garbage safe', sampleKeyRamp(keys, NaN) === 1 && sampleKeyRamp([], 1) === 1 && sampleKeyRamp(null, 1) === 1);
  check('decay: negative/zero/pre-impulse 0', decayEnvelope(-1, 1) === 0 && decayEnvelope(0, 1) === 0 && decayEnvelope(NaN, 1) === 0);
  check('decay: 50ms attack midpoint 0.4877 (sstep 0.5 × exp(−0.025)) · peak at 0.05 = exp(−0.05)', near(decayEnvelope(0.025, 1), 0.5 * Math.exp(-0.025), 1e-9) && near(decayEnvelope(0.05, 1), Math.exp(-0.05), 1e-9));
  check('decay: exp tail (1s → 0.3679 · 1.5s → 0.2231)', near(decayEnvelope(1, 1), Math.exp(-1), 1e-9) && near(decayEnvelope(1.5, 1), Math.exp(-1.5), 1e-9));
  check('decay: longer decay lasts longer · bad decay falls back 1', decayEnvelope(1, 2) > decayEnvelope(1, 1) && near(decayEnvelope(1, 0), Math.exp(-1), 1e-9));
  let dm = true; let prevD = 2;
  for (let t = 0.05; t < 4; t += 0.05) { const d = decayEnvelope(t, 1); if (d > prevD + 1e-12) dm = false; prevD = d; }
  check('decay: monotonic decreasing after attack', dm);
}
{
  const f0 = sampleCinematicCue('boss_intro', 0);
  check('cue intro t=0: active · letterbox 0 · timescale 1 · no fx', f0.active === true && f0.letterbox === 0 && f0.timeScale === 1 && f0.shake === 0 && f0.vignette === 0 && f0.chromatic === 0);
  const fMid = sampleCinematicCue('boss_intro', 1.5);
  check('cue intro t=1.5: letterbox 0.115 · timescale 0.35 (slow-mo plateau)', near(fMid.letterbox, 0.115, 1e-9) && near(fMid.timeScale, 0.35, 1e-9));
  const fRamp = sampleCinematicCue('boss_intro', 0.65);
  check('cue intro t=0.65: timescale smooth midpoint 0.675', near(fRamp.timeScale, 0.675, 1e-9));
  const fImp = sampleCinematicCue('boss_intro', 0.95);
  check('cue intro t=0.95 (impulse+0.05): chromatic ≈ exp(−0.1) · shakeLow/High > 0', near(fImp.chromatic, Math.exp(-0.1), 1e-6) && fImp.shakeLow > 0.15 && fImp.shakeHigh > 0.08 && fImp.shake === fImp.shakeLow + fImp.shakeHigh);
  check('cue intro: before impulse shake 0 · exact impulse age 0 → 0', sampleCinematicCue('boss_intro', 0.85).shake === 0 && sampleCinematicCue('boss_intro', 0.9).shake === 0);
  check('cue intro: shake decays after impulse', sampleCinematicCue('boss_intro', 0.95).shake > sampleCinematicCue('boss_intro', 1.4).shake && sampleCinematicCue('boss_intro', 1.4).shake > sampleCinematicCue('boss_intro', 2.4).shake);
  const fOut = sampleCinematicCue('boss_intro', 4.2);
  check('cue intro t=4.2: letterbox sliding out (≈0.048) · timescale back 1', fOut.letterbox > 0 && fOut.letterbox < 0.06 && near(fOut.timeScale, 1, 1e-9));
  const fEnd = sampleCinematicCue('boss_intro', 4.4);
  check('cue intro end: inactive · letterbox 0 · timescale 1 · fx 0', fEnd.active === false && fEnd.letterbox === 0 && fEnd.timeScale === 1 && fEnd.shake === 0 && fEnd.vignette === 0 && fEnd.chromatic === 0);
  check('cue intro: t beyond duration clamps · negative clamps 0', sampleCinematicCue('boss_intro', 99).t === 4.4 && sampleCinematicCue('boss_intro', -3).t === 0);

  const d1 = sampleCinematicCue('boss_defeat', 1.0);
  check('cue defeat t=1.0: deepest slow-mo 0.25 · shake active', near(d1.timeScale, 0.25, 1e-9) && d1.shake > 0);
  check('cue defeat end inactive', sampleCinematicCue('boss_defeat', 3.8).active === false && sampleCinematicCue('boss_defeat', 3.8).timeScale === 1);
  check('cue ids exported', JSON.stringify(CINEMATIC_CUE_IDS) === JSON.stringify(['boss_intro', 'boss_defeat']) && CINEMATIC_TIME_SCALE_RANGE[0] === 0.25 && CINEMATIC_TIME_SCALE_RANGE[1] === 1);

  // 전 구간 불변식 스윕
  for (const id of CINEMATIC_CUE_IDS) {
    const cue = CINEMATIC_CUES[id];
    let tsOk = true; let lbOk = true; let vigOk = true; let chOk = true; let minTs = 9; let maxLb = 0;
    for (let t = 0; t <= cue.duration + 1e-9; t += 0.01) {
      const f = sampleCinematicCue(id, t);
      if (f.timeScale < 0.25 - 1e-12 || f.timeScale > 1 + 1e-12) tsOk = false;
      if (f.letterbox < 0 || f.letterbox > 0.45 + 1e-12) lbOk = false;
      if (f.vignette < 0 || f.vignette > 1.5 + 1e-12) vigOk = false;
      if (f.chromatic < 0 || f.chromatic > 3 + 1e-12) chOk = false;
      if (f.timeScale < minTs) minTs = f.timeScale;
      if (f.letterbox > maxLb) maxLb = f.letterbox;
    }
    check('cue ' + id + ': timescale always [0.25, 1.0] · reaches slow-mo', tsOk && near(minTs, id === 'boss_intro' ? 0.35 : 0.25, 1e-9));
    check('cue ' + id + ': letterbox [0, 0.45] · peaks at cue.letterbox', lbOk && near(maxLb, cue.letterbox, 1e-9));
    check('cue ' + id + ': vignette & chromatic bounded', vigOk && chOk);
  }
  const sc0 = sampleCinematicCue('boss_intro', 1.5, { letterboxScale: 0, shakeScale: 0, vignetteScale: 0, chromaticScale: 0 });
  check('cue scales 0 → fx 0 but timescale unchanged', sc0.letterbox === 0 && sc0.shake === 0 && sc0.vignette === 0 && sc0.chromatic === 0 && near(sc0.timeScale, 0.35, 1e-9));
  const sc2 = sampleCinematicCue('boss_intro', 0.95, { shakeScale: 2, chromaticScale: 2 });
  const sc1 = sampleCinematicCue('boss_intro', 0.95, {});
  check('cue scales 2 double shake & chromatic', near(sc2.shake, sc1.shake * 2, 1e-9) && near(sc2.chromatic, Math.min(3, sc1.chromatic * 2), 1e-9));
  throwsType(() => sampleCinematicCue('nope', 1), RangeError, 'sample cue: unknown id throws');
  check('cue getter frozen', Object.isFrozen(CINEMATIC_CUES.boss_intro));

  throwsType(() => normalizeCinematicOptions({ bogus: 1 }), TypeError, 'cine opts: unknown key throws');
  throwsType(() => normalizeCinematicOptions({ seed: 1.5 }), TypeError, 'cine opts: seed int');
  throwsType(() => normalizeCinematicOptions({ seed: 100000 }), RangeError, 'cine opts: seed range');
  throwsType(() => normalizeCinematicOptions({ intensity: 3 }), RangeError, 'cine opts: intensity range');
  throwsType(() => normalizeCinematicOptions({ letterboxScale: -1 }), RangeError, 'cine opts: letterboxScale range');
  throwsType(() => normalizeCinematicOptions({ shakeScale: 2.5 }), RangeError, 'cine opts: shakeScale range');
  throwsType(() => normalizeCinematicOptions({ vignetteScale: 2.5 }), RangeError, 'cine opts: vignetteScale range');
  throwsType(() => normalizeCinematicOptions({ chromaticScale: 2.5 }), RangeError, 'cine opts: chromaticScale range');
  throwsType(() => normalizeCinematicOptions({ shakeFreqLow: 6 }), RangeError, 'cine opts: shakeFreqLow range');
  throwsType(() => normalizeCinematicOptions({ shakeFreqHigh: 30 }), RangeError, 'cine opts: shakeFreqHigh range');
  throwsType(() => normalizeCinematicOptions({ fringeColorA: 'red' }), TypeError, 'cine opts: fringe hex');
  const cOpt = normalizeCinematicOptions({ seed: 42, intensity: 1.5, shakeFreqHigh: 14 });
  check('cine opts: frozen & values', Object.isFrozen(cOpt) && cOpt.seed === 42 && cOpt.intensity === 1.5 && cOpt.shakeFreqHigh === 14);
}

/* ════════════════════ 7. ③ CinematicDirectorV49 — 실 r147 오버레이/카메라 ════════════════════ */
throwsType(() => createCinematicDirector(null), TypeError, 'cine create: null THREE throws');
throwsType(() => createCinematicDirector({}), TypeError, 'cine create: empty THREE throws');
{
  const dir = createCinematicDirector(THREE);
  check('cine: overlay scene 1 quad · ortho camera', dir.overlayScene.children.length === 1 && dir.overlayScene.children[0] === dir.quad && dir.overlayCamera.isOrthographicCamera === true);
  check('cine: quad geometry 1 · ShaderMaterial · fullscreen clip-space vertex', dir.quad.geometry.type === 'PlaneGeometry' && dir.material.isShaderMaterial === true
    && dir.material.vertexShader === CINEMATIC_VERTEX_SHADER && dir.material.fragmentShader.indexOf('uLetterbox') >= 0 && dir.material.vertexShader.indexOf('gl_Position = vec4(position.xy') >= 0);
  check('cine: CustomBlending One + dst×(1−srcα) · transparent · no depth', dir.material.transparent === true && dir.material.blending === THREE.CustomBlending
    && dir.material.blendSrc === THREE.OneFactor && dir.material.blendDst === THREE.OneMinusSrcAlphaFactor && dir.material.blendSrcAlpha === THREE.OneFactor && dir.material.blendDstAlpha === THREE.OneMinusSrcAlphaFactor
    && dir.material.blendEquation === THREE.AddEquation && dir.material.depthTest === false && dir.material.depthWrite === false);
  check('cine: uniform keys & linear colors', ['uLetterbox', 'uVignette', 'uChromatic', 'uTime', 'uVignetteColor', 'uFringeA', 'uFringeB'].every((k) => dir.uniforms[k] && dir.uniforms[k].value !== undefined)
    && near(dir.uniforms.uFringeA.value.r, hexLin('#ff2a3c')[0], 1e-5) && near(dir.uniforms.uFringeB.value.b, hexLin('#27d8ff')[2], 1e-5));
  check('cine: idle frame & quad hidden · stats frozen', dir.isActive() === false && dir.getTimeScale() === 1 && dir.quad.visible === false
    && dir.renderOverlay({ autoClear: true, render() {} }) === true && Object.isFrozen(dir.stats) && dir.stats.drawCalls === 1);
  check('cine: invalid play false · play boss_intro true', dir.play('nope') === false && dir.play('boss_intro') === true && dir.getCueId() === 'boss_intro' && dir.isActive() === true);

  // 카메라 기준 자세
  const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 200);
  cam.position.set(1.5, 12, 14);
  cam.lookAt(0, 0.5, 0);
  cam.updateMatrixWorld(true);
  const basePos = cam.position.clone();
  const baseQuat = cam.quaternion.clone();
  check('cine: captureCamera stores base', dir.captureCamera(cam) === true && dir.getState().cameraCaptured === true);

  // update 누적 → 0.95초(임펄스 직후)
  dir.update(0);
  check('cine update(0): t=0 letterbox 0 · timescale 1', dir.getTime() === 0 && dir.uniforms.uLetterbox.value === 0 && near(dir.getTimeScale(), 1, 1e-9));
  for (let k = 0; k < 9; k += 1) dir.update(0.1);
  dir.update(0.05);
  check('cine update ×10 → t=0.95', near(dir.getTime(), 0.95, 1e-9));
  const fImp = dir.getFrame();
  check('cine t=0.95: frame has shakeVec (low+high) · shakeMag > 0', fImp.shakeVec && fImp.shakeVec !== null && fImp.shakeMag > 0 && fImp.chromatic > 0.8);
  check('cine t=0.95: letterbox uniform ≈ 0.115 · vignette > 0.4 · quad visible', near(dir.uniforms.uLetterbox.value, 0.115, 1e-6) && dir.uniforms.uVignette.value > 0.4 && dir.uniforms.uChromatic.value > 0.8 && dir.quad.visible === true);
  check('cine t=0.95: bound camera moved by shake (position & quat differ)', cam.position.distanceTo(basePos) > 1e-4 && !cam.quaternion.equals(baseQuat));
  check('cine t=0.95: shake offset bounded (< 0.25m)', cam.position.distanceTo(basePos) < 0.25);

  // dt 클램프 0.25
  const beforeT = dir.getTime();
  dir.update(5);
  check('cine update(5) clamps dt 0.25 → t=1.2', near(dir.getTime(), beforeT + 0.25, 1e-9));

  // 1.5초 → 슬로우모션 0.35 & applyTimeScale
  dir.seek(1.5);
  check('cine seek(1.5): timescale 0.35 · applyTimeScale(0.016) = 0.0056', near(dir.getTimeScale(), 0.35, 1e-9) && near(dir.applyTimeScale(0.016), 0.016 * 0.35, 1e-12));
  check('cine seek(1.5): letterbox 0.115 · vignette uniform mirror frame', near(dir.uniforms.uLetterbox.value, 0.115, 1e-6) && near(dir.uniforms.uVignette.value, dir.getFrame().vignette, 1e-9));
  const keyOf = (f) => [f.t, f.letterbox, f.timeScale, f.shake, f.vignette, f.chromatic, f.shakeMag].map((v) => (typeof v === 'number' ? v.toFixed(9) : v)).join('|');
  dir.seek(1.5);
  const keyA = keyOf(dir.getFrame());
  const poseA = [cam.position.x.toFixed(9), cam.position.y.toFixed(9), cam.position.z.toFixed(9), cam.quaternion.x.toFixed(9), cam.quaternion.w.toFixed(9)].join(',');
  dir.seek(1.5);
  const keyB = keyOf(dir.getFrame());
  const poseB = [cam.position.x.toFixed(9), cam.position.y.toFixed(9), cam.position.z.toFixed(9), cam.quaternion.x.toFixed(9), cam.quaternion.w.toFixed(9)].join(',');
  check('cine seek deterministic: same frame & same camera pose on re-seek', keyA === keyB && poseA === poseB && dir.getTime() === 1.5);
  check('cine applyTimeScale invalid → 0', dir.applyTimeScale(NaN) === 0);

  // 세터 — intensity 0 → fx 0 (timescale 유지)
  dir.setIntensity(0);
  const fNoFx = dir.getFrame();
  check('cine setIntensity(0): shake/vignette/chromatic 0 · timescale 0.35 유지', fNoFx.shake === 0 && fNoFx.vignette === 0 && fNoFx.chromatic === 0 && near(fNoFx.timeScale, 0.35, 1e-9));
  check('cine setIntensity(0): camera restored to base pose', cam.position.distanceTo(basePos) < 1e-9 && cam.quaternion.equals(baseQuat));
  check('cine setIntensity clamp [0,2] · invalid ignored', dir.setIntensity(99) === 2 && dir.setIntensity('x') === 2);
  dir.setIntensity(1);
  check('cine setLetterboxScale(0) → letterbox 0 · clamp 99 → 1.5', dir.setLetterboxScale(0) === 0 && dir.uniforms.uLetterbox.value === 0 && dir.setLetterboxScale(99) === 1.5);
  dir.setLetterboxScale(1);
  check('cine setShakeScale/setVignetteScale/setChromaticScale clamp', dir.setShakeScale(99) === 2 && dir.setVignetteScale(99) === 2 && dir.setChromaticScale(99) === 2);
  dir.setShakeScale(1); dir.setVignetteScale(1); dir.setChromaticScale(1);

  // 오버레이 렌더 · autoClear 보존
  const calls = [];
  const fakeRenderer = { autoClear: true, render(scene, camera) { calls.push([scene, camera, this.autoClear]); } };
  check('cine renderOverlay: 1 call · autoClear restored', dir.renderOverlay(fakeRenderer) === true && calls.length === 1 && calls[0][0] === dir.overlayScene && calls[0][1] === dir.overlayCamera && calls[0][2] === false && fakeRenderer.autoClear === true);
  check('cine renderOverlay invalid → false', dir.renderOverlay(null) === false && dir.renderOverlay({}) === false);

  // 종료 시점 → 복원
  dir.seek(4.4);
  check('cine end: inactive · letterbox 0 · timescale 1 · camera restored', dir.isActive() === false && dir.uniforms.uLetterbox.value === 0 && near(dir.getTimeScale(), 1, 1e-9) && cam.position.distanceTo(basePos) < 1e-9 && cam.quaternion.equals(baseQuat));
  check('cine stop(): cue null · idle frame', dir.stop() === true && dir.getCueId() === null && dir.isActive() === false && dir.getTimeScale() === 1 && dir.quad.visible === false);

  // boss_defeat 자동 종료
  check('cine play boss_defeat', dir.play('boss_defeat') === true && near(dir.getTimeScale(), 1, 1e-9));
  dir.seek(1.0);
  check('cine boss_defeat t=1.0: deepest slow-mo 0.25 · camera shaking', near(dir.getTimeScale(), 0.25, 1e-9) && cam.position.distanceTo(basePos) > 1e-5);
  for (let k = 0; k < 16; k += 1) dir.update(0.25);
  check('cine auto-end: playing false · t=duration · timescale 1 · camera restored', dir.getState().playing === false && near(dir.getTime(), 3.8, 1e-9) && near(dir.getTimeScale(), 1, 1e-9)
    && cam.position.distanceTo(basePos) < 1e-9 && dir.quad.visible === false);

  // restoreCamera / applyCamera
  dir.play('boss_intro');
  dir.seek(0.95);
  check('cine applyCamera: camera displaced', cam.position.distanceTo(basePos) > 1e-4);
  check('cine restoreCamera: camera back to base', dir.restoreCamera(cam) === true && cam.position.distanceTo(basePos) < 1e-9 && cam.quaternion.equals(baseQuat));
  check('cine applyCamera: re-applies pose', dir.applyCamera(cam) === true && cam.position.distanceTo(basePos) > 1e-4);

  const rep = dir.dispose();
  check('cine dispose report: 1/1/0 · removed parent · cameraRestored · errors 0', rep.disposed === true && rep.geometries === 1 && rep.materials === 1 && rep.textures === 0
    && rep.removedFromParent === 1 && rep.cameraRestored === true && rep.errors === 0 && rep.module === MODULE_ID);
  check('cine dispose: overlay scene empty · camera restored · isDisposed · idempotent', dir.overlayScene.children.length === 0 && cam.position.distanceTo(basePos) < 1e-9
    && dir.isDisposed() === true && dir.dispose() === rep && dir.play('boss_intro') === false && dir.getState().disposed === true);
}

/* ════════════════════ 8. 종합 ════════════════════ */
console.log('PASS ' + pass + ' · FAIL ' + fail);
if (fail > 0) process.exit(1);
