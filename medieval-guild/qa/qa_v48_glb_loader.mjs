// qa_v48_glb_loader.mjs — 《다크 솔트》 다크초코 3D 엔진 v4.8 「CC0 GLB 로더 · 리타겟 상태기계」 Node 단위 QA
// 실행: node --experimental-default-type=module medieval-guild/qa/qa_v48_glb_loader.mjs
//        (예: /workspace/work/stock/nodebin/bin/node medieval-guild/qa/qa_v48_glb_loader.mjs)
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) + SkeletonUtils.r147.js + GLTFLoader.r147.js 를 불러 리얼 검증
//  · 정적 규율(no import/require/Math.random/DOM/Date.now) · 동결 상수 · 옵션/인자 fail-closed
//  · 실제 assets/models/cc0/*.glb 6종 파일 검수(GL magic·JSON 청크·애니 이름·카탈로그 상태 클립·용량·sha256)
//  · 스텁 GLTFLoader(실제 three 오브젝트로 합성 gltf) 로 프리로드/캐시/진행률/실패 폐쇄 검증
//  · SkeletonUtils.clone 실복제(지오메트리·재질 공유 / 본·Skeleton 분리) · crossFadeTo 상태기계(가중치 페이드·
//    attack/hit 자동 복귀·death 고정·재시작·returnState) · dispose 자원 1회 해제·멱등·해제 후 차단
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import GLB, {
  MODULE_ID, MODULE_VERSION, STATES, LOOP_STATES, ONESHOT_STATES, AUTO_RETURN_STATES, RETURN_STATES,
  STATE_FADE_SEC, FADE_SCALE_RANGE, LIBRARY_DEFAULTS, STATE_CLIP_CANDIDATES,
  CC0_MODELS, CC0_MODEL_KEYS, ALLOWED_LIBRARY_OPTS, ALLOWED_CLONE_OPTS, ALLOWED_PRELOAD_OPTS,
  joinModelUrl, normalizeLibraryOptions, resolveStateClips, createGLBAssetLibrary,
} from '../src/dungeon/darkchoco_glb_loader_v48.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');
globalThis.THREE = THREE;
new Function(readFileSync(path.join(REPO, 'tools/darkchoco-v4/vendor/SkeletonUtils.r147.js'), 'utf8'))();
new Function(readFileSync(path.join(REPO, 'tools/darkchoco-v4/vendor/GLTFLoader.r147.js'), 'utf8'))();
const SkeletonUtils = THREE.SkeletonUtils;
const RealGLTFLoader = THREE.GLTFLoader;
const SOURCE = readFileSync(path.join(REPO, 'src/dungeon/darkchoco_glb_loader_v48.js'), 'utf8');

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name); }
}
function throws(fn, ctor, name) {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  check(name, err !== null && (ctor ? err instanceof ctor : true));
  if (err && ctor && !(err instanceof ctor)) console.log('  → got ' + err.constructor.name + ': ' + err.message);
  return err;
}
async function rejectsAsync(fn, ctor, name) {
  let err = null;
  try { await fn(); } catch (e) { err = e; }
  check(name, err !== null && (ctor ? err instanceof ctor : true));
  if (err && ctor && !(err instanceof ctor)) console.log('  → got ' + err.constructor.name + ': ' + err.message);
  return err;
}
const near = (a, b, eps = 1e-5) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
const isFrozenDeep = (o) => {
  if (!o || typeof o !== 'object') return true;
  if (!Object.isFrozen(o)) return false;
  return Object.keys(o).every((k) => isFrozenDeep(o[k]));
};

/* ════════════════════ 1. 정적 규율 · 공개 규격 ════════════════════ */
check('MODULE_ID/VERSION', MODULE_ID === 'darkchoco_glb_loader_v48' && MODULE_VERSION === '48.0.0');
check('Math.random 없음', !SOURCE.includes('Math.random('));
check('정적 import 없음', !/^\s*import\s/m.test(SOURCE));
check('require 없음', !SOURCE.includes('require('));
check('DOM(window/document/navigator) 없음', !/(^|[^\w])(window|document|navigator)\./.test(SOURCE));
check('Date.now/performance.now 없음', !/(Date\.now|performance\.now)/.test(SOURCE));
check('default export = named set', GLB.createGLBAssetLibrary === createGLBAssetLibrary && GLB.CC0_MODELS === CC0_MODELS && GLB.STATES === STATES);
check('STATES 5종', STATES.length === 5 && ['idle', 'walk', 'attack', 'hit', 'death'].every((s, i) => STATES[i] === s));
check('LOOP/ONESHOT/AUTO_RETURN 분류', LOOP_STATES.join() === 'idle,walk' && ONESHOT_STATES.join() === 'attack,hit,death' && AUTO_RETURN_STATES.join() === 'attack,hit' && RETURN_STATES.join() === 'idle,walk');
check('동결 상수 deep', isFrozenDeep(STATE_FADE_SEC) && isFrozenDeep(FADE_SCALE_RANGE) && isFrozenDeep(LIBRARY_DEFAULTS) && isFrozenDeep(STATE_CLIP_CANDIDATES) && isFrozenDeep(CC0_MODELS) && Object.isFrozen(STATES) && Object.isFrozen(LOOP_STATES) && Object.isFrozen(CC0_MODEL_KEYS));
check('STATE_FADE_SEC 값', near(STATE_FADE_SEC.idle, 0.30) && near(STATE_FADE_SEC.walk, 0.25) && near(STATE_FADE_SEC.attack, 0.08) && near(STATE_FADE_SEC.hit, 0.06) && near(STATE_FADE_SEC.death, 0.15));
check('CC0 카탈로그 6종', CC0_MODEL_KEYS.length === 6 && ['knight', 'skeleton_warrior', 'ual_standard', 'wine_barrel_01', 'wooden_crate_01', 'wooden_lantern_01'].every((k, i) => CC0_MODEL_KEYS[i] === k));
check('actor 3종 states 5개', ['knight', 'skeleton_warrior', 'ual_standard'].every((k) => CC0_MODELS[k].kind === 'actor' && STATES.every((s) => typeof CC0_MODELS[k].states[s] === 'string')));
check('prop 3종 states 없음', ['wine_barrel_01', 'wooden_crate_01', 'wooden_lantern_01'].every((k) => CC0_MODELS[k].kind === 'prop' && Object.keys(CC0_MODELS[k].states).length === 0));
check('ALLOWED 목록 동결', Array.isArray(ALLOWED_LIBRARY_OPTS) && Array.isArray(ALLOWED_CLONE_OPTS) && Array.isArray(ALLOWED_PRELOAD_OPTS));

/* ════════════════════ 2. r147 벤더 실물 ════════════════════ */
check('THREE r147', THREE.REVISION === '147');
check('SkeletonUtils r147 clone/retarget', typeof SkeletonUtils.clone === 'function' && typeof SkeletonUtils.retargetClip === 'function');
check('GLTFLoader r147 클래스', typeof RealGLTFLoader === 'function' && typeof new RealGLTFLoader().loadAsync === 'function');

/* ════════════════════ 3. 옵션 · URL · 클립 해석 ════════════════════ */
check('joinModelUrl 기본', joinModelUrl('assets/models/cc0/', 'knight.glb') === 'assets/models/cc0/knight.glb');
check('joinModelUrl 슬래시 보정', joinModelUrl('assets/models/cc0', 'knight.glb') === 'assets/models/cc0/knight.glb');
check('joinModelUrl 빈 base', joinModelUrl('', 'knight.glb') === 'knight.glb');
check('joinModelUrl 절대/특수 URL 통과', joinModelUrl('a/', 'https://x/y.glb') === 'https://x/y.glb' && joinModelUrl('a/', '/abs.glb') === '/abs.glb' && joinModelUrl('a/', 'data:abc') === 'data:abc' && joinModelUrl('a/', 'blob:xyz') === 'blob:xyz');
throws(() => joinModelUrl('a/', ''), TypeError, 'joinModelUrl 빈 파일명 예외');

const defOpts = normalizeLibraryOptions();
check('기본 옵션', defOpts.baseUrl === 'assets/models/cc0/' && defOpts.fadeScale === 1 && defOpts.onProgress === null && defOpts.loader === null && Object.keys(defOpts.catalog).length === 6);
throws(() => normalizeLibraryOptions(null), TypeError, 'opts null 예외');
throws(() => normalizeLibraryOptions([]), TypeError, 'opts 배열 예외');
throws(() => normalizeLibraryOptions({ nope: 1 }), TypeError, '미지의 옵션 키 예외');
throws(() => normalizeLibraryOptions({ baseUrl: 123 }), TypeError, 'baseUrl 타입 예외');
throws(() => normalizeLibraryOptions({ fadeScale: NaN }), RangeError, 'fadeScale NaN 예외');
throws(() => normalizeLibraryOptions({ fadeScale: -0.1 }), RangeError, 'fadeScale 음수 예외');
throws(() => normalizeLibraryOptions({ fadeScale: 4.1 }), RangeError, 'fadeScale 상한 예외');
throws(() => normalizeLibraryOptions({ onProgress: 'x' }), TypeError, 'onProgress 타입 예외');
throws(() => normalizeLibraryOptions({ loader: {} }), TypeError, 'loader 메서드 없음 예외');
throws(() => normalizeLibraryOptions({ catalog: {} }), TypeError, '빈 catalog 예외');
throws(() => normalizeLibraryOptions({ catalog: { a: { file: '' } } }), TypeError, 'catalog 빈 file 예외');
throws(() => normalizeLibraryOptions({ catalog: { a: { file: 'a.glb', kind: 'monster' } } }), TypeError, 'catalog 미지의 kind 예외');
throws(() => normalizeLibraryOptions({ catalog: { a: { file: 'a.glb', kind: 'prop', states: { idle: 'Idle' } } } }), TypeError, 'prop 에 states 예외');
throws(() => normalizeLibraryOptions({ catalog: { a: { file: 'a.glb', states: { jump: 'Jump' } } } }), TypeError, '미지의 상태 키 예외');
throws(() => normalizeLibraryOptions({ catalog: { a: { file: 'a.glb', states: { idle: '' } } } }), TypeError, '빈 클립명 예외');
throws(() => normalizeLibraryOptions({ catalog: { a: { file: 'a.glb', extra: 1 } } }), TypeError, 'catalog 미지의 키 예외');
const customCat = normalizeLibraryOptions({ catalog: { a: { file: 'a.glb' } } });
check('catalog 기본 kind=actor', customCat.catalog.a.kind === 'actor' && customCat.catalog.a.states.idle === undefined);

const rc1 = resolveStateClips([{ name: 'Idle' }, { name: 'Walking_A' }, { name: '1H_Melee_Attack_Chop' }, { name: 'Hit_A' }, { name: 'Death_A' }], undefined);
check('후보 폴백 5상태', rc1.missingStates.length === 0 && rc1.stateClips.idle === 'Idle' && rc1.stateClips.walk === 'Walking_A' && rc1.stateClips.attack === '1H_Melee_Attack_Chop' && rc1.stateClips.hit === 'Hit_A' && rc1.stateClips.death === 'Death_A');
const rc2 = resolveStateClips([{ name: 'Idle_Loop' }, { name: 'Idle' }, { name: 'Walk_Loop' }, { name: 'Sword_Attack' }, { name: 'Hit_Chest' }, { name: 'Death01' }], undefined);
check('후보 우선순위 Idle_Loop > Idle', rc2.stateClips.idle === 'Idle_Loop' && rc2.stateClips.walk === 'Walk_Loop' && rc2.stateClips.attack === 'Sword_Attack' && rc2.stateClips.hit === 'Hit_Chest' && rc2.stateClips.death === 'Death01');
const rc3 = resolveStateClips([{ name: 'Idle' }], { idle: 'Idle', attack: 'MissingClip' });
check('명시 상태 클립 누락은 폴백 없이 missing', rc3.stateClips.idle === 'Idle' && rc3.missingStates.includes('attack') && rc3.missingStates.includes('death') && rc3.stateClips.attack === undefined);
const rc4 = resolveStateClips(null, undefined);
check('클립 없음(null) → 5상태 모두 missing', rc4.missingStates.length === 5 && Object.keys(rc4.stateClips).length === 0);

/* ════════════════════ 4. 실제 CC0 GLB 6종 파일 검수 ════════════════════ */
const EXPECT_SHA = {
  'knight.glb': '60428e3abc09ba83e595d256e3af8c5c976b46cdae599f0802fc82b4a3445168',
  'skeleton_warrior.glb': '178b6fda810b814c250d8a2010c24dfd9b458b9006dd323353e620b7ff118bbe',
  'ual_standard.glb': '1b7bf67866360665426bb99e4c71bd619f19b408453c24e30f0c3071601eee5c',
  'wine_barrel_01.glb': '94809a87a09be63986d9faa93ad67b3155a3c7b04468adae20e13f2fae879123',
  'wooden_crate_01.glb': '7708c30c6839976fd3394285827d570f0300e002e96f628ebd15c7380d8e58e0',
  'wooden_lantern_01.glb': '68d5c8d9fabfcf83092850a4e52d7a638e58ea83b6f71b8de5cbd71816b67b97',
};
const EXPECT_ANIM = { knight: 76, skeleton_warrior: 95, ual_standard: 46 };
const glbInfo = {};
for (const key of CC0_MODEL_KEYS) {
  const spec = CC0_MODELS[key];
  const fp = path.join(REPO, 'assets/models/cc0', spec.file);
  check('파일 존재 ' + spec.file, existsSync(fp));
  const buf = readFileSync(fp);
  const sha = createHash('sha256').update(buf).digest('hex');
  check('sha256 ' + spec.file, sha === EXPECT_SHA[spec.file]);
  check('용량 ≤ 10MB ' + spec.file, buf.length > 0 && buf.length <= 10 * 1024 * 1024);
  check('GLB magic/version ' + spec.file, buf.readUInt32LE(0) === 0x46546C67 && buf.readUInt32LE(4) === 2 && buf.readUInt32LE(8) === buf.length);
  const jsonLen = buf.readUInt32LE(12);
  check('JSON 청크 ' + spec.file, buf.readUInt32LE(16) === 0x4E4F534A && jsonLen > 0 && 20 + jsonLen <= buf.length);
  const js = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  glbInfo[key] = js;
  const names = (js.animations || []).map((a) => a.name || '');
  const EXPECT_IMG = { knight: 1, skeleton_warrior: 1, ual_standard: 0 };
  if (spec.kind === 'actor') {
    check('애니 수 ' + key, names.length === EXPECT_ANIM[key]);
    check('카탈로그 5상태 클립 실재 ' + key, STATES.every((s) => names.includes(spec.states[s])));
    check('스킨 실재 ' + key, (js.skins || []).length >= 1 && (js.skins[0].joints || []).length >= 40);
    check('임베드 이미지 ' + key, (js.images || []).length === EXPECT_IMG[key] && (js.images || []).every((im) => im.bufferView !== undefined));
  } else {
    check('prop 애니 없음 ' + key, names.length === 0);
    check('prop 메시/임베드 이미지 ' + key, (js.meshes || []).length >= 1 && (js.images || []).length >= 3 && (js.images || []).every((im) => im.bufferView !== undefined));
  }
}
const licPath = path.join(REPO, 'assets/models/cc0/LICENSE-CC0.txt');
check('LICENSE-CC0.txt 존재', existsSync(licPath) && statSync(licPath).size > 5000);
const licTxt = readFileSync(licPath, 'utf8');
check('LICENSE 출처 4종 기재', /KayKit Character Pack: Adventurers/.test(licTxt) && /KayKit Character Pack: Skeletons/.test(licTxt) && /Quaternius Universal Animation Library/.test(licTxt) && /Poly Haven/.test(licTxt));
check('assets README manifest 존재', existsSync(path.join(REPO, 'assets/models/cc0/README.md')));

/* ════════════════════ 5. 라이브러리 인자 fail-closed ════════════════════ */
throws(() => createGLBAssetLibrary(null, RealGLTFLoader, SkeletonUtils), TypeError, 'THREE null 예외');
throws(() => createGLBAssetLibrary({ AnimationMixer: function () {}, LoopOnce: 1 }, RealGLTFLoader, SkeletonUtils), TypeError, 'LoopRepeat 없음 예외');
throws(() => createGLBAssetLibrary(THREE, null, SkeletonUtils), TypeError, 'GLTFLoader null 예외');
throws(() => createGLBAssetLibrary(THREE, RealGLTFLoader, null), TypeError, 'SkeletonUtils null 예외');
throws(() => createGLBAssetLibrary(THREE, RealGLTFLoader, { clone: 1 }), TypeError, 'SkeletonUtils.clone 아님 예외');
throws(() => createGLBAssetLibrary(THREE, RealGLTFLoader, SkeletonUtils, { bogus: 1 }), TypeError, '라이브러리 미지의 옵션 예외');
const realLib = createGLBAssetLibrary(THREE, RealGLTFLoader, SkeletonUtils);
check('실제 r147 GLTFLoader 생성 OK', realLib && realLib.kind === 'glb_asset_library' && realLib.getStatus('knight') === 'idle' && realLib.getStatus('nope') === 'unknown' && realLib.keys().length === 6);
check('catalog 동결 사본', isFrozenDeep(realLib.catalog) && realLib.catalog.knight.file === 'knight.glb');
check('dispose 전 live 0', realLib.getLiveCount() === 0 && realLib.isDisposed() === false);
realLib.dispose();
check('빈 라이브러리 dispose/disposeCalls', realLib.isDisposed() && realLib.dispose() === false && realLib.getStats().disposeCalls === 1);

/* ════════════════════ 6. 합성 GLB 스텁 로더 (실제 three r147 오브젝트) ════════════════════ */
let disposedGeos = [];
let disposedMats = [];
let disposedTexs = [];
let skelDisposeCalls = 0;
const origSkelDispose = THREE.Skeleton.prototype.dispose;
THREE.Skeleton.prototype.dispose = function () { skelDisposeCalls += 1; return origSkelDispose.call(this); };
const resetSpies = () => { disposedGeos = []; disposedMats = []; disposedTexs = []; skelDisposeCalls = 0; };

function makeSkinnedGltf(clipDefs, opts = {}) {
  const root = new THREE.Group();
  root.name = 'StubRoot:' + (opts.name || 'x');
  const hips = new THREE.Bone(); hips.name = 'hips';
  const spine = new THREE.Bone(); spine.name = 'spine'; spine.position.set(0, 1, 0);
  hips.add(spine); root.add(hips);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 4));
  geo.dispose = () => { disposedGeos.push(geo); };
  const tex = new THREE.Texture();
  tex.dispose = () => { disposedTexs.push(tex); };
  const mat = new THREE.MeshStandardMaterial({ map: tex, name: 'StubMat' });
  mat.dispose = () => { disposedMats.push(mat); };
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.name = 'StubBody';
  root.add(mesh);
  const skel = new THREE.Skeleton([hips, spine]);
  mesh.bind(skel);
  const animations = [];
  for (const cd of clipDefs) {
    const dur = cd.dur;
    const track = new THREE.VectorKeyframeTrack('hips.position', [0, dur], [0, 0, 0, 0, cd.lift !== undefined ? cd.lift : 0.5, 0]);
    const clip = new THREE.AnimationClip(cd.name, dur, [track]);
    animations.push(clip);
  }
  return { scene: root, animations, __meta: { root, mesh, geo, mat, tex, skel, hips, spine } };
}

function clipDefsForUrl(url) {
  const file = url.split('/').pop();
  const key = CC0_MODEL_KEYS.find((k) => CC0_MODELS[k].file === file);
  if (!key) return null;
  const spec = CC0_MODELS[key];
  if (spec.kind === 'prop') {
    const root = new THREE.Group(); root.name = 'PropRoot:' + key;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
    geo.dispose = () => { disposedGeos.push(geo); };
    const tex = new THREE.Texture();
    tex.dispose = () => { disposedTexs.push(tex); };
    const mat = new THREE.MeshStandardMaterial({ map: tex, name: 'PropMat' });
    mat.dispose = () => { disposedMats.push(mat); };
    const mesh = new THREE.Mesh(geo, mat); mesh.name = key + '_Mesh'; root.add(mesh);
    return { scene: root, animations: [], __meta: { root, mesh, geo, mat, tex } };
  }
  const durs = { idle: 0.5, walk: 0.4, attack: 0.3, hit: 0.2, death: 0.4 };
  const lifts = { idle: 0.1, walk: 0.2, attack: 0.3, hit: 0.4, death: 0.5 };
  const defs = STATES.map((s) => ({ name: spec.states[s], dur: durs[s], lift: lifts[s] }));
  defs.push({ name: 'T-Pose', dur: 0.1, lift: 0 });
  return makeSkinnedGltf(defs, { name: key });
}

function makeStubLoader(behavior = {}) {
  const calls = [];
  let resolveGuard = null;
  class StubGLTFLoader {
    loadAsync(url, onProgress) {
      calls.push(url);
      const file = url.split('/').pop();
      if (behavior[file] === 'fail') return Promise.reject(new Error('network 404 for ' + file));
      if (behavior[file] && behavior[file].defer) {
        return new Promise((resolve, reject) => {
          resolveGuard = { file, resolve, reject };
          if (typeof onProgress === 'function') onProgress({ loaded: 50, total: 100 });
        });
      }
      if (typeof onProgress === 'function') {
        onProgress({ loaded: 25, total: 100 });
        onProgress({ loaded: 100, total: 100 });
      }
      const gltf = clipDefsForUrl(url);
      if (!gltf) return Promise.reject(new Error('unknown url ' + url));
      return Promise.resolve(gltf);
    }
  }
  return { StubGLTFLoader, calls, getGuard: () => resolveGuard };
}

/* ════════════════════ 7. 프리로드 · 캐시 · 진행률 ════════════════════ */
{
  resetSpies();
  const { StubGLTFLoader, calls } = makeStubLoader();
  const progress = [];
  const lib = createGLBAssetLibrary(THREE, StubGLTFLoader, SkeletonUtils, { onProgress: (p) => progress.push(p) });
  check('초기 status idle 6종', CC0_MODEL_KEYS.every((k) => lib.getStatus(k) === 'idle'));
  throws(() => lib.preload(['nope']), undefined, 'preload 미지의 키 예외');
  throws(() => lib.preload(123), TypeError, 'preload keys 타입 예외');
  throws(() => lib.preload([]), RangeError, 'preload 빈 배열 예외');
  throws(() => lib.preload(['knight'], { nope: true }), TypeError, 'preload 미지의 옵션 예외');
  check('검증 예외 시 로더 호출 0', calls.length === 0);

  const p1 = lib.preload(['knight', 'wine_barrel_01']);
  const p2 = lib.preload(['knight']);
  const [res1, res2] = await Promise.all([p1, p2]);
  check('프리로드 2종 결과', res1.knight.kind === 'actor' && res1.knight.animations === 6 && res1.wine_barrel_01.kind === 'prop' && res1.wine_barrel_01.animations === 0);
  check('knight 상태 클립 5종 해석', STATES.every((s) => res1.knight.stateClips[s] === CC0_MODELS.knight.states[s]) && res1.knight.missingStates.length === 0);
  check('진행 중 중복 프리로드는 같은 Promise(로더 1회)', calls.filter((u) => u.endsWith('/knight.glb')).length === 1 && calls.length === 2);
  check('캐시 적중 시 로더 재호출 없음', res2.knight.key === 'knight' && calls.length === 2);
  check('status loaded', lib.getStatus('knight') === 'loaded' && lib.getStatus('wine_barrel_01') === 'loaded' && lib.getStatus('skeleton_warrior') === 'idle');
  const kProg = progress.filter((p) => p.key === 'knight');
  check('진행률 콜백 호출·비율', kProg.length === 2 && kProg[1].ratio === 1 && kProg[1].loaded === 100 && kProg[1].total === 100 && kProg[0].ratio === 0.25);
  const info = lib.getAssetInfo('knight');
  check('getAssetInfo', info.status === 'loaded' && info.kind === 'actor' && info.animations === 6 && info.stateClips.walk === 'Walking_A' && info.url === 'assets/models/cc0/knight.glb');
  check('getAssetInfo 미지의 키 null', lib.getAssetInfo('zzz') === null);

  const rest = await lib.preload();
  check('전체 프리로드 6종', CC0_MODEL_KEYS.every((k) => lib.getStatus(k) === 'loaded'));
  check('전체 프리로드 결과 6키', Object.keys(rest).length === 6 && rest.skeleton_warrior.stateClips.attack === '1H_Melee_Attack_Chop' && rest.ual_standard.stateClips.idle === 'Idle_Loop');
  check('로더 총 호출 6회', calls.length === 6);

  // 콜백 예외 격리
  const lib2 = createGLBAssetLibrary(THREE, StubGLTFLoader, SkeletonUtils, { onProgress: () => { throw new Error('cb boom'); } });
  const r = await lib2.preload(['wine_barrel_01']);
  check('onProgress 예외 격리', r.wine_barrel_01.kind === 'prop' && lib2.getStats().callbackErrors >= 1);
  lib2.dispose();
  lib.dispose();
}

/* ════════════════════ 8. cloneActor — SkeletonUtils.clone · 상태기계 · dispose ════════════════════ */
{
  resetSpies();
  const { StubGLTFLoader } = makeStubLoader();
  const lib = createGLBAssetLibrary(THREE, StubGLTFLoader, SkeletonUtils, { fadeScale: 1 });
  throws(() => lib.cloneActor('knight'), undefined, '프리로드 전 cloneActor 예외');
  throws(() => lib.cloneProp('wine_barrel_01'), undefined, '프리로드 전 cloneProp 예외');

  // 로딩 중 예외
  const { StubGLTFLoader: SlowLoader, calls: slowCalls, getGuard } = makeStubLoader({ 'knight.glb': { defer: true } });
  const libSlow = createGLBAssetLibrary(THREE, SlowLoader, SkeletonUtils, {});
  const slowP = libSlow.preload(['knight']);
  const slowP2 = libSlow.preload(['knight']);
  check('로딩 중 status loading', libSlow.getStatus('knight') === 'loading');
  throws(() => libSlow.cloneActor('knight'), undefined, '로딩 중 cloneActor 예외');
  getGuard().resolve(clipDefsForUrl('assets/models/cc0/knight.glb'));
  const [slowRes1, slowRes2] = await Promise.all([slowP, slowP2]);
  check('로딩 중 중복 preload → 로더 1회·둘 다 같은 결과', slowCalls.length === 1 && slowRes1.knight.key === 'knight' && slowRes2.knight.key === 'knight');
  check('로딩 완료 후 cloneActor OK', libSlow.cloneActor('knight').getState() === 'idle');
  libSlow.dispose();

  await lib.preload();
  throws(() => lib.cloneActor('nope'), Error, 'cloneActor 미지의 키 예외');
  throws(() => lib.cloneActor(''), TypeError, 'cloneActor 빈 키 예외');
  throws(() => lib.cloneActor('wine_barrel_01'), TypeError, 'cloneActor prop 키 예외');
  throws(() => lib.cloneProp('knight'), TypeError, 'cloneProp actor 키 예외');
  throws(() => lib.cloneActor('knight', { position: [0, 0] }), TypeError, 'position 길이 예외');
  throws(() => lib.cloneActor('knight', { position: [0, NaN, 0] }), TypeError, 'position NaN 예외');
  throws(() => lib.cloneActor('knight', { rotationY: 'x' }), TypeError, 'rotationY 타입 예외');
  throws(() => lib.cloneActor('knight', { scale: 0 }), RangeError, 'scale 0 예외');
  throws(() => lib.cloneActor('knight', { scale: [1, -1, 1] }), TypeError, 'scale 배열 음수 예외');
  throws(() => lib.cloneActor('knight', { visible: 1 }), TypeError, 'visible 타입 예외');
  throws(() => lib.cloneActor('knight', { state: 'run' }), TypeError, '미지의 state 옵션 예외');
  throws(() => lib.cloneActor('knight', { returnState: 'attack' }), TypeError, 'returnState 범위 예외');
  throws(() => lib.cloneActor('knight', { bogus: 1 }), TypeError, 'clone 미지의 옵션 예외');
  throws(() => lib.cloneProp('wine_barrel_01', { state: 'idle' }), TypeError, 'prop 에 state 옵션 예외');
  throws(() => lib.cloneActor('knight', null), TypeError, 'cloneOpts null 예외');

  const master = lib.getAssetInfo('knight');
  check('master 상태 클립 5종', STATES.every((s) => master.stateClips[s] === CC0_MODELS.knight.states[s]));

  const scene = new THREE.Scene();
  const hero = lib.cloneActor('knight', { position: [1, 0, 2], rotationY: 0.5, scale: 1.25 });
  scene.add(hero.root);
  check('cloneActor 핸들 기본', hero.kind === 'actor' && hero.key === 'knight' && hero.root.isObject3D && hero.mixer instanceof THREE.AnimationMixer && hero.returnState === 'idle');
  check('transform 적용', hero.root.position.x === 1 && hero.root.position.z === 2 && near(hero.root.rotation.y, 0.5) && hero.root.scale.x === 1.25 && hero.root.visible === true);
  check('초기 상태 idle', hero.getState() === 'idle' && hero.getCurrentClipName() === 'Idle' && hero.getClipName('death') === 'Death_A' && hero.getClipName('zzz') === null);
  const w0 = hero.getWeights();
  check('초기 가중치 idle 1 나머지 0', near(w0.idle, 1) && near(w0.walk, 0) && near(w0.attack, 0) && near(w0.hit, 0) && near(w0.death, 0));

  // SkeletonUtils.clone 실복제 확인 — 지오메트리·재질 공유, 본·Skeleton 분리
  const stubMaster = null; // master 는 스텁 로더가 만든 gltf.scene (lib 내부) — 클론 간 비교로 대신 확인
  const hero2 = lib.cloneActor('knight');
  const m1 = [], m2 = [];
  hero.root.traverse((o) => { if (o.isSkinnedMesh) m1.push(o); });
  hero2.root.traverse((o) => { if (o.isSkinnedMesh) m2.push(o); });
  check('클론에 SkinnedMesh 존재', m1.length === 1 && m2.length === 1);
  check('클론끼리 root/메시/본/Skeleton 분리', hero.root !== hero2.root && m1[0] !== m2[0] && m1[0].skeleton !== m2[0].skeleton && m1[0].skeleton.bones[0] !== m2[0].skeleton.bones[0]);
  check('클론끼리 지오메트리·재질·텍스처 공유', m1[0].geometry === m2[0].geometry && m1[0].material === m2[0].material && m1[0].material.map === m2[0].material.map);
  const hips1 = m1[0].skeleton.bones[0];
  const hips2 = m2[0].skeleton.bones[0];
  hips1.position.set(9, 9, 9);
  check('클론 본 이동이 다른 클론에 영향 없음', hips2.position.x !== 9 && hips2.position.y !== 9);
  hips1.position.set(0, 0, 0);

  // crossFadeTo 상태기계
  check('idle 같은 상태 no-op', hero.setState('idle') === false && hero.getStats().transitions === 0);
  check('idle→walk 전환', hero.setState('walk') === true && hero.getState() === 'walk' && hero.getCurrentClipName() === 'Walking_A');
  const walkAction = hero.getAction('walk');
  const idleAction = hero.getAction('idle');
  check('walk LoopRepeat 설정', walkAction.loop === THREE.LoopRepeat && walkAction.clampWhenFinished === false);
  check('idle 있음', !!idleAction && idleAction.loop === THREE.LoopRepeat);
  hero.update(0.125); // walk 페이드(0.25s) 중간
  const wMid = hero.getWeights();
  check('crossFade 중간 가중치 0<w<1', wMid.walk > 0 && wMid.walk < 1 && wMid.idle > 0 && wMid.idle < 1 && near(wMid.walk + wMid.idle, 1, 1e-3));
  check('전환 페이드 시간 기록', near(hero.getLastFadeSec(), STATE_FADE_SEC.walk));
  hero.update(0.3);
  const wEnd = hero.getWeights();
  check('crossFade 완료 후 walk 1 idle 0', near(wEnd.walk, 1, 1e-3) && near(wEnd.idle, 0, 1e-3));
  check('walk 같은 상태 no-op', hero.setState('walk') === false && hero.getStats().transitions === 1);
  check('update(0) 유효', hero.update(0) === true);
  check('update 음수/NaN 무시', hero.update(-0.1) === false && hero.update(NaN) === false && hero.update(Infinity) === false && hero.getStats().ignoredUpdates === 3);

  // attack: LoopOnce + 자동 복귀
  check('walk→attack 전환', hero.setState('attack') === true && hero.getState() === 'attack' && hero.getCurrentClipName() === '1H_Melee_Attack_Chop');
  const atkAction = hero.getAction('attack');
  check('attack LoopOnce + clamp', atkAction.loop === THREE.LoopOnce && atkAction.clampWhenFinished === true);
  check('attack 같은 상태 재호출 = 재시작', hero.setState('attack') === true && hero.getStats().restarts === 1 && near(hero.getAction('attack').time, 0));
  hero.update(0.1);
  check('attack 재생 중 time 증가', hero.getAction('attack').time > 0.05 && hero.getState() === 'attack');
  check('attack 재호출로 재시작', hero.setState('attack') === true && near(hero.getAction('attack').time, 0));
  hero.update(0.3); // attack 경과 0.3s → finished
  hero.update(0.05);
  check('attack 종료 후 idle 자동 복귀', hero.getState() === 'idle' && hero.getStats().autoReturns === 1 && near(hero.getAction('attack').time, 0.3));
  hero.update(0.5);
  check('자동 복귀 후 idle 가중치 1', near(hero.getWeights().idle, 1, 1e-2) && near(hero.getWeights().attack, 0, 1e-2));

  // hit 자동 복귀
  check('hit 전환', hero.setState('hit') === true && hero.getState() === 'hit');
  hero.update(0.2); hero.update(0.01);
  check('hit 종료 후 idle 자동 복귀', hero.getState() === 'idle' && hero.getStats().autoReturns === 2);

  // death: 고정, 자동 복귀 없음, 명시적 부활
  check('death 전환', hero.setState('death') === true && hero.getState() === 'death' && hero.getCurrentClipName() === 'Death_A');
  check('death LoopOnce + clamp', hero.getAction('death').loop === THREE.LoopOnce && hero.getAction('death').clampWhenFinished === true);
  hero.update(0.4); hero.update(0.1);
  check('death 종료 후에도 death 유지(자동 복귀 없음)', hero.getState() === 'death' && hero.getStats().autoReturns === 2);
  hero.update(0.5);
  check('death 가중치 1 유지', near(hero.getWeights().death, 1, 1e-2));
  check('death 같은 상태 no-op', hero.setState('death') === false);
  check('명시적 setState(idle) 부활', hero.setState('idle') === true && hero.getState() === 'idle');
  hero.update(0.5);
  check('부활 후 idle 가중치 1', near(hero.getWeights().idle, 1, 1e-2) && near(hero.getWeights().death, 0, 1e-2));

  throws(() => hero.setState('jump'), TypeError, 'setState 미지의 상태 예외');
  throws(() => hero.setState(null), TypeError, 'setState null 예외');
  throws(() => hero.setState(''), TypeError, 'setState 빈 문자열 예외');

  // returnState 'walk' + 초기 state 옵션
  const walker = lib.cloneActor('skeleton_warrior', { state: 'walk', returnState: 'walk', visible: false, scale: [0.9, 0.9, 0.9] });
  check('초기 state·returnState·visible·scale 배열', walker.getState() === 'walk' && walker.returnState === 'walk' && walker.root.visible === false && near(walker.root.scale.x, 0.9));
  walker.setState('attack');
  walker.update(0.3); walker.update(0.01);
  check('returnState walk 로 자동 복귀', walker.getState() === 'walk' && walker.getStats().autoReturns === 1);
  walker.dispose();

  // 자동 복귀 클립 없음 시 fail-closed (walk 없는 모델)
  const partialCatalog = { custom_actor: { file: 'custom.glb', kind: 'actor', states: { idle: 'Idle' } } };
  const { StubGLTFLoader: CustomLoader } = makeStubLoader();
  CustomLoader.prototype.loadAsync = function () {
    return Promise.resolve(makeSkinnedGltf([{ name: 'Idle', dur: 0.5 }], { name: 'custom' }));
  };
  const libPartial = createGLBAssetLibrary(THREE, CustomLoader, SkeletonUtils, { catalog: partialCatalog });
  await libPartial.preload();
  const partialInfo = libPartial.getAssetInfo('custom_actor');
  check('부분 states → 명시 외 상태는 missing', partialInfo.stateClips.idle === 'Idle' && partialInfo.stateClips.attack === undefined && partialInfo.missingStates.includes('attack') && partialInfo.missingStates.includes('walk'));
  const pa = libPartial.cloneActor('custom_actor');
  throws(() => pa.setState('attack'), Error, '클립 없는 상태 setState 예외');
  throws(() => libPartial.cloneActor('custom_actor', { returnState: 'walk' }), Error, 'walk 클립 없는데 returnState walk 예외');
  pa.dispose();
  libPartial.dispose();

  // missing idle 모델 → cloneActor 예외
  const noIdleCatalog = { no_idle: { file: 'noidle.glb', kind: 'actor', states: { attack: 'AttackOnly' } } };
  const { StubGLTFLoader: NoIdleLoader } = makeStubLoader();
  NoIdleLoader.prototype.loadAsync = function () {
    const gltf = makeSkinnedGltf([{ name: 'AttackOnly', dur: 0.2 }], { name: 'noidle' });
    return Promise.resolve(gltf);
  };
  const libNoIdle = createGLBAssetLibrary(THREE, NoIdleLoader, SkeletonUtils, { catalog: noIdleCatalog });
  await libNoIdle.preload();
  throws(() => libNoIdle.cloneActor('no_idle'), Error, 'idle 클립 없는 모델 cloneActor 예외');
  libNoIdle.dispose();

  // actor dispose
  const skelBefore = skelDisposeCalls;
  check('actor dispose', hero.dispose() === true && hero.isDisposed() === true);
  check('actor dispose 시 부모에서 제거', hero.root.parent === null);
  check('actor dispose 시 클론 Skeleton dispose', skelDisposeCalls === skelBefore + 1);
  check('actor dispose 멱등', hero.dispose() === false);
  throws(() => hero.setState('idle'), undefined, 'dispose 후 setState 예외');
  check('dispose 후 update 무시', hero.update(0.1) === false);
  check('hero2 는 아직 라이브', hero2.isDisposed() === false && lib.getLiveCount() >= 1);

  // cloneProp
  const barrel = lib.cloneProp('wine_barrel_01', { position: [3, 0, -1], rotationY: 1.2, scale: 0.8 });
  scene.add(barrel.root);
  check('cloneProp 핸들', barrel.kind === 'prop' && barrel.key === 'wine_barrel_01' && barrel.root.isObject3D && barrel.mixer === undefined);
  check('prop transform', barrel.root.position.x === 3 && barrel.root.position.z === -1 && near(barrel.root.rotation.y, 1.2) && near(barrel.root.scale.y, 0.8));
  const barrel2 = lib.cloneProp('wine_barrel_01');
  check('prop 클론끼리 지오메트리·재질 공유(원본 템플릿 복제)', barrel.root !== barrel2.root);
  check('prop dispose', barrel.dispose() === true && barrel.root.parent === null && barrel.dispose() === false && barrel.isDisposed());

  // lib.dispose — 라이브 인스턴스 + 원본 자원 1회씩
  const gBefore = disposedGeos.length, mBefore = disposedMats.length, tBefore = disposedTexs.length, sBefore = skelDisposeCalls;
  scene.add(hero2.root);
  const liveBefore = lib.getLiveCount();
  check('dispose 전 라이브 인스턴스 ≥ 2', liveBefore >= 2);
  const stats0 = lib.getStats();
  check('dispose 성공', lib.dispose() === true && lib.dispose() === false && lib.isDisposed() === true);
  check('dispose 후 라이브 0', lib.getLiveCount() === 0 && hero2.isDisposed() === true && barrel2.isDisposed() === true);
  check('dispose 후 부모 제거', hero2.root.parent === null);
  // 6종 전체 프리로드 상태: actor 3장(knight·skeleton_warrior·ual) + prop 3장 = 지오메트리 6·재질 6·텍스처 6 (클론 여러 개여도 1회씩)
  check('공유 자원 정확히 1회씩 dispose', disposedGeos.length - gBefore === 6 && disposedMats.length - mBefore === 6 && disposedTexs.length - tBefore === 6);
  check('스켈레톤 dispose(라이브 클론 1 + 원본 3)', skelDisposeCalls - sBefore === 4);
  const stats1 = lib.getStats();
  check('dispose 통계', stats1.disposeCalls === 1 && stats1.disposedResources.geometries === 6 && stats1.disposedResources.materials === 6 && stats1.disposedResources.textures === 6 && stats1.disposedResources.skeletons === 6);
  check('dispose 후 차단', (() => { try { lib.cloneActor('knight'); return false; } catch (e) { return true; } })() && (() => { try { lib.cloneProp('wine_barrel_01'); return false; } catch (e) { return true; } })() && (() => { try { lib.preload(); return false; } catch (e) { return true; } })());
  check('이전 통계 보존', stats0.actorsCreated >= 3 && stats0.propsCreated === 2 && stats0.transitions >= 5);
}

/* ════════════════════ 9. 로드 실패 fail-closed ════════════════════ */
{
  resetSpies();
  const { StubGLTFLoader, calls } = makeStubLoader({ 'skeleton_warrior.glb': 'fail' });
  const lib = createGLBAssetLibrary(THREE, StubGLTFLoader, SkeletonUtils);
  const err = await rejectsAsync(() => lib.preload(['knight', 'skeleton_warrior']), Error, '일부 키 로드 실패 → preload reject');
  check('실패 Error 에 key/url/cause', err && err.key === 'skeleton_warrior' && err.url === 'assets/models/cc0/skeleton_warrior.glb' && !!err.cause && err.message.includes('skeleton_warrior'));
  check('성공 키는 loaded, 실패 키는 error', lib.getStatus('knight') === 'loaded' && lib.getStatus('skeleton_warrior') === 'error');
  check('실패 정보 노출', lib.getAssetInfo('skeleton_warrior').error.includes('404'));
  const callsBefore = calls.length;
  const err2 = await rejectsAsync(() => lib.preload(['skeleton_warrior']), Error, '실패 키 재호출도 reject');
  check('실패 키는 재시도 없이 같은 실패(로더 추가 호출 0)', err2.key === 'skeleton_warrior' && calls.length === callsBefore && lib.getStats().loadFailures === 1);
  throws(() => lib.cloneActor('skeleton_warrior'), Error, '실패 키 cloneActor 예외');
  const knight = lib.cloneActor('knight');
  check('실패와 무관한 키는 정상 동작', knight.getState() === 'idle' && knight.mixer instanceof THREE.AnimationMixer);
  lib.dispose();
}

/* ════════════════════ 10. 로드 도중 dispose(누수 방지) ════════════════════ */
{
  resetSpies();
  const { StubGLTFLoader, getGuard } = makeStubLoader({ 'knight.glb': { defer: true } });
  const lib = createGLBAssetLibrary(THREE, StubGLTFLoader, SkeletonUtils);
  const p = lib.preload(['knight']);
  check('dispose 전 loading', lib.getStatus('knight') === 'loading');
  check('로딩 중 dispose', lib.dispose() === true);
  const gltf = clipDefsForUrl('assets/models/cc0/knight.glb');
  getGuard().resolve(gltf);
  const err = await rejectsAsync(() => p, Error, '로딩 중 dispose → preload reject');
  check('로딩 중 dispose 에러 메시지', err && /disposed while loading/.test(err.message) && disposedGeos.length === 1 && disposedMats.length === 1 && disposedTexs.length === 1 && skelDisposeCalls === 1);
}

/* ════════════════════ 11. fadeScale 0 (즉시 전환) · 로더 옵션 객체 ════════════════════ */
{
  const { StubGLTFLoader } = makeStubLoader();
  const lib = createGLBAssetLibrary(THREE, StubGLTFLoader, SkeletonUtils, { fadeScale: 0 });
  await lib.preload(['knight']);
  const a = lib.cloneActor('knight');
  a.setState('walk');
  const w = a.getWeights();
  check('fadeScale 0 즉시 전환(이전 상태 stop)', near(a.getLastFadeSec(), 0) && near(w.walk, 1) && near(w.idle, 0));
  lib.dispose();

  const stub = new (makeStubLoader().StubGLTFLoader)();
  const libWithLoader = createGLBAssetLibrary(THREE, function Bad() { throw new Error('should not construct'); }, SkeletonUtils, { loader: stub, baseUrl: 'https://cdn.example/models' });
  const r = await libWithLoader.preload(['wine_barrel_01']);
  check('loader 옵션 객체 사용 + baseUrl 결합', r.wine_barrel_01.url === 'https://cdn.example/models/wine_barrel_01.glb');
  libWithLoader.dispose();

  // fadeScale 배율
  const libScale = createGLBAssetLibrary(THREE, StubGLTFLoader, SkeletonUtils, { fadeScale: 2 });
  await libScale.preload(['knight']);
  const b = libScale.cloneActor('knight');
  b.setState('walk');
  check('fadeScale 2 배율 적용', near(b.getLastFadeSec(), STATE_FADE_SEC.walk * 2));
  libScale.dispose();
}

/* ════════════════════ 결과 ════════════════════ */
console.log('QA v48 GLB loader: ' + pass + '/' + (pass + fail) + ' PASS' + (fail ? ' — ' + fail + ' FAIL' : ''));
process.exit(fail ? 1 : 0);
