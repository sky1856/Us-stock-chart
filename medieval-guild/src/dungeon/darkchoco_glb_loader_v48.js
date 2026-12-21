// darkchoco_glb_loader_v48.js — 《다크 솔트》 다크초코 3D 엔진 v4.8 「CC0 GLB 캐릭터·몬스터·소품 로더 · 리타겟 상태기계」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 2026-12-21 — 자료집 work/dark-engine-research-v3.md §1-3·§2-4 + 실제 CC0 GLB 6종
//   (assets/models/cc0/: knight.glb · skeleton_warrior.glb · ual_standard.glb · wine_barrel_01.glb ·
//    wooden_crate_01.glb · wooden_lantern_01.glb)을 r147 GLTFLoader 로 파싱해 검증한 독립 모듈.
//
// 본편(dungeon3d.js · index.html) 무수정 · THREE · GLTFLoader · SkeletonUtils 를 인자로 주입받는(import 없음)
// 독립 모듈. 외부 의존 0 · Three.js r147 호환 · 결정론(Math.random 없음) · DOM 없음.
//
//  ■ createGLBAssetLibrary(THREE, GLTFLoader, SkeletonUtils, opts)
//    · 비동기 GLB 프리로드/캐시: preload(keys?, { onProgress }?) → 키별 1회만 로드(진행 중 Promise 공유).
//        실패 시 fail-closed: 해당 키는 status 'error' 로 고정, preload 는 원인 키·URL 이 담긴 Error 로 reject,
//        cloneActor/cloneProp 는 예외. 잘못된 인자·미지의 옵션 키·범위 밖 값도 즉시 예외.
//    · cloneActor(key, cloneOpts?) — SkeletonUtils.clone 으로 스킨드 메시를 안전 복제(지오메트리·재질·텍스처는
//        원본과 공유, 본 계층·Skeleton·AnimationMixer 는 인스턴스별). actor 핸들
//        { root, mixer, setState, update, getState, getClipName, getAction, getWeights, dispose, ... } 반환.
//    · cloneProp(key, cloneOpts?) — 정적 소품(나무통·상자·랜턴) 복제 핸들 { root, dispose }. 애니메이션 없음.
//    · AnimationMixer crossFadeTo 상태기계 — 상태 5종 'idle' | 'walk' | 'attack' | 'hit' | 'death'
//        - idle·walk: LoopRepeat. attack·hit·death: LoopOnce + clampWhenFinished(마지막 포즈 유지).
//        - 전환 시 next.reset() → play() → prev.crossFadeTo(next, fade, false) (r147 표준 패턴).
//        - attack·hit 은 클립이 끝나면(mixer 'finished') returnState('idle' | 'walk', 기본 'idle') 로 자동 복귀.
//        - death 는 자동 복귀 없음(명시적 setState 로만 부활). 같은 상태 재호출은 루프 상태면 no-op,
//          attack·hit 이면 처음부터 재시작.
//        - 미지의 상태·클립 없는 상태·잘못된 dt(NaN·음수)는 fail-closed(예외 또는 무시).
//    · dispose(): 라이브 actor/prop 전부 정리 → 원본 지오메트리·재질·텍스처·Skeleton(boneTexture)을 Set 으로
//        중복 없이 1회씩 dispose(클론이 공유하는 자원은 라이브러리가 단일 소유). 멱등. 해제 후 호출은 예외.
//
//  ■ CC0_MODELS 카탈로그 — 이 모듈과 함께 배포되는 실제 GLB 6종(라이선스 CC0 1.0, assets/models/cc0/LICENSE-CC0.txt)
//      knight            knight.glb            (KayKit Adventurers, 76애니)   idle Idle / walk Walking_A / attack 1H_Melee_Attack_Chop / hit Hit_A / death Death_A
//      skeleton_warrior  skeleton_warrior.glb  (KayKit Skeletons, 95애니)     idle Idle / walk Walking_A / attack 1H_Melee_Attack_Chop / hit Hit_A / death Death_A
//      ual_standard      ual_standard.glb      (Quaternius UAL Std, 46애니)  idle Idle_Loop / walk Walk_Loop / attack Sword_Attack / hit Hit_Chest / death Death01
//      wine_barrel_01    wine_barrel_01.glb    (Poly Haven 1k, prop)         애니메이션 없음
//      wooden_crate_01   wooden_crate_01.glb   (Poly Haven 1k, prop)         애니메이션 없음
//      wooden_lantern_01 wooden_lantern_01.glb (Poly Haven 1k, prop)         애니메이션 없음
//
//  사용 예 (r147 전역 빌드: three.min.js → GLTFLoader.r147.js → SkeletonUtils.r147.js):
//    const lib = createGLBAssetLibrary(THREE, THREE.GLTFLoader, THREE.SkeletonUtils,
//                                      { baseUrl: '../assets/models/cc0/' });
//    await lib.preload();                                  // 6종 프리로드/캐시
//    const hero = lib.cloneActor('knight', { position: [0, 0, 0], rotationY: Math.PI });
//    scene.add(hero.root); hero.setState('attack'); hero.update(dt);
//    const barrel = lib.cloneProp('wine_barrel_01', { position: [2, 0, 0] });
//    // 씬 종료: hero.dispose(); barrel.dispose(); lib.dispose();
//
//  · 검증: qa/qa_v48_glb_loader.mjs (Node · 실제 r147 three.min.js + SkeletonUtils r147 + 스텁 GLTFLoader)
//          qa/v48_glb_loader_preview.html + qa/smoke_darkchoco_v48_glb.py (Playwright WebGL2 실렌더 1920×1080 1컷)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_glb_loader_v48';
export const MODULE_VERSION = '48.0.0';

const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/* ════════════════════════════════════════════════════════════════════════
   0. 공개 규격 — 상태 · 페이드 · CC0 모델 카탈로그
   ════════════════════════════════════════════════════════════════════════ */
export const STATES = Object.freeze(['idle', 'walk', 'attack', 'hit', 'death']);
export const LOOP_STATES = Object.freeze(['idle', 'walk']);
export const ONESHOT_STATES = Object.freeze(['attack', 'hit', 'death']);
export const AUTO_RETURN_STATES = Object.freeze(['attack', 'hit']);
export const RETURN_STATES = Object.freeze(['idle', 'walk']);

/** 전환 시 새 상태가 페이드인되는 기본 시간(초) — fadeScale 옵션(0..4, 기본 1)로 배율 조절 */
export const STATE_FADE_SEC = Object.freeze({
  idle: 0.30,
  walk: 0.25,
  attack: 0.08,
  hit: 0.06,
  death: 0.15,
});
export const FADE_SCALE_RANGE = Object.freeze({ min: 0, max: 4 });

export const LIBRARY_DEFAULTS = Object.freeze({
  baseUrl: 'assets/models/cc0/',
  fadeScale: 1,
  onProgress: null,
});

/** 카탈로그에 states 맵이 없을 때 상태별로 찾아볼 클립 이름(우선순위순). */
export const STATE_CLIP_CANDIDATES = Object.freeze({
  idle: Object.freeze(['Idle_Loop', 'Idle', 'Idle_Combat', 'Unarmed_Idle', 'Sword_Idle']),
  walk: Object.freeze(['Walking_A', 'Walk_Loop', 'Jog_Fwd_Loop', 'Running_A']),
  attack: Object.freeze(['1H_Melee_Attack_Chop', 'Sword_Attack', 'Unarmed_Melee_Attack_Punch_A']),
  hit: Object.freeze(['Hit_A', 'Hit_Chest', 'Hit_Head']),
  death: Object.freeze(['Death_A', 'Death01', 'Death_C_Skeletons']),
});

const RAW_CC0_MODELS = {
  knight: {
    file: 'knight.glb',
    kind: 'actor',
    ko: '아르덴 기사 (KayKit Adventurers)',
    states: {
      idle: 'Idle',
      walk: 'Walking_A',
      attack: '1H_Melee_Attack_Chop',
      hit: 'Hit_A',
      death: 'Death_A',
    },
  },
  skeleton_warrior: {
    file: 'skeleton_warrior.glb',
    kind: 'actor',
    ko: '해골 전사 (KayKit Skeletons)',
    states: {
      idle: 'Idle',
      walk: 'Walking_A',
      attack: '1H_Melee_Attack_Chop',
      hit: 'Hit_A',
      death: 'Death_A',
    },
  },
  ual_standard: {
    file: 'ual_standard.glb',
    kind: 'actor',
    ko: '표준 휴머노이드 모션 (Quaternius UAL Standard)',
    states: {
      idle: 'Idle_Loop',
      walk: 'Walk_Loop',
      attack: 'Sword_Attack',
      hit: 'Hit_Chest',
      death: 'Death01',
    },
  },
  wine_barrel_01: {
    file: 'wine_barrel_01.glb',
    kind: 'prop',
    ko: '와인 나무통 (Poly Haven 1k)',
    states: {},
  },
  wooden_crate_01: {
    file: 'wooden_crate_01.glb',
    kind: 'prop',
    ko: '나무 상자 (Poly Haven 1k)',
    states: {},
  },
  wooden_lantern_01: {
    file: 'wooden_lantern_01.glb',
    kind: 'prop',
    ko: '나무 랜턴 (Poly Haven 1k)',
    states: {},
  },
};

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const k of Object.keys(o)) deepFreeze(o[k]);
  }
  return o;
}

export const CC0_MODELS = deepFreeze(RAW_CC0_MODELS);
export const CC0_MODEL_KEYS = Object.freeze(Object.keys(CC0_MODELS));

export const ALLOWED_LIBRARY_OPTS = Object.freeze(['baseUrl', 'catalog', 'loader', 'fadeScale', 'onProgress']);
export const ALLOWED_MODEL_SPEC_KEYS = Object.freeze(['file', 'kind', 'ko', 'states']);
export const ALLOWED_CLONE_OPTS = Object.freeze(['position', 'rotationY', 'scale', 'visible', 'state', 'returnState']);
export const ALLOWED_PRELOAD_OPTS = Object.freeze(['onProgress']);

const VALID_KINDS = Object.freeze(['actor', 'prop']);

/* ════════════════════════════════════════════════════════════════════════
   1. 유틸 — URL 결합 · 카탈로그 정규화 · 클립 해석
   ════════════════════════════════════════════════════════════════════════ */
export function joinModelUrl(baseUrl, file) {
  if (typeof file !== 'string' || !file.length) throw new TypeError('file must be a non-empty string');
  if (/^(https?:|data:|blob:|\/)/.test(file)) return file;
  const base = typeof baseUrl === 'string' ? baseUrl : '';
  if (!base.length) return file;
  return (base.endsWith('/') ? base : base + '/') + file;
}

function validateModelSpec(key, spec) {
  if (!isPlainObject(spec)) throw new TypeError('catalog["' + key + '"] must be an object');
  for (const k of Object.keys(spec)) {
    if (!ALLOWED_MODEL_SPEC_KEYS.includes(k)) throw new TypeError('catalog["' + key + '"]: unknown key "' + k + '"');
  }
  if (typeof spec.file !== 'string' || !spec.file.length) throw new TypeError('catalog["' + key + '"].file must be a non-empty string');
  const kind = spec.kind === undefined ? 'actor' : spec.kind;
  if (!VALID_KINDS.includes(kind)) throw new TypeError('catalog["' + key + '"].kind must be "actor" or "prop"');
  if (spec.ko !== undefined && typeof spec.ko !== 'string') throw new TypeError('catalog["' + key + '"].ko must be a string');
  const states = spec.states === undefined ? {} : spec.states;
  if (!isPlainObject(states)) throw new TypeError('catalog["' + key + '"].states must be an object');
  for (const st of Object.keys(states)) {
    if (!STATES.includes(st)) throw new TypeError('catalog["' + key + '"].states: unknown state "' + st + '"');
    if (typeof states[st] !== 'string' || !states[st].length) {
      throw new TypeError('catalog["' + key + '"].states["' + st + '"] must be a non-empty clip name');
    }
  }
  if (kind === 'prop' && Object.keys(states).length) {
    throw new TypeError('catalog["' + key + '"]: prop models cannot declare animation states');
  }
  return {
    file: spec.file,
    kind,
    ko: spec.ko || key,
    states: Object.assign({}, states),
  };
}

function normalizeCatalog(catalog) {
  const src = catalog === undefined ? CC0_MODELS : catalog;
  if (!isPlainObject(src)) throw new TypeError('catalog must be an object');
  const keys = Object.keys(src);
  if (!keys.length) throw new TypeError('catalog must not be empty');
  const out = {};
  for (const key of keys) {
    if (typeof key !== 'string' || !key.length) throw new TypeError('catalog key must be a non-empty string');
    out[key] = validateModelSpec(key, src[key]);
  }
  return out;
}

export function normalizeLibraryOptions(opts) {
  const o = opts === undefined ? {} : opts;
  if (!isPlainObject(o)) throw new TypeError('options must be an object');
  for (const k of Object.keys(o)) {
    if (!ALLOWED_LIBRARY_OPTS.includes(k)) throw new TypeError('unknown option "' + k + '"');
  }
  const baseUrl = o.baseUrl === undefined ? LIBRARY_DEFAULTS.baseUrl : o.baseUrl;
  if (typeof baseUrl !== 'string') throw new TypeError('baseUrl must be a string');
  const fadeScale = o.fadeScale === undefined ? LIBRARY_DEFAULTS.fadeScale : o.fadeScale;
  if (!isFiniteNum(fadeScale) || fadeScale < FADE_SCALE_RANGE.min || fadeScale > FADE_SCALE_RANGE.max) {
    throw new RangeError('fadeScale must be a finite number in [' + FADE_SCALE_RANGE.min + ', ' + FADE_SCALE_RANGE.max + ']');
  }
  const onProgress = o.onProgress === undefined ? null : o.onProgress;
  if (onProgress !== null && typeof onProgress !== 'function') throw new TypeError('onProgress must be a function or null');
  let loader = null;
  if (o.loader !== undefined && o.loader !== null) {
    const ok = (typeof o.loader === 'object' || typeof o.loader === 'function') &&
      (typeof o.loader.loadAsync === 'function' || typeof o.loader.load === 'function');
    if (!ok) throw new TypeError('loader must expose loadAsync() or load()');
    loader = o.loader;
  }
  return {
    baseUrl,
    fadeScale,
    onProgress,
    loader,
    catalog: normalizeCatalog(o.catalog),
  };
}

/**
 * 애니메이션 클립 이름 목록에서 상태별 클립을 해석한다.
 * specStates[state] 가 있으면 그 이름이 정확히 있어야 하며(없으면 missing), 없으면 STATE_CLIP_CANDIDATES 로 폴백.
 * @returns {{ stateClips: Object<string,string>, missingStates: string[], clipNames: string[] }}
 */
export function resolveStateClips(animations, specStates) {
  const clips = Array.isArray(animations) ? animations : [];
  const clipNames = clips.map((a) => (a && typeof a.name === 'string' ? a.name : ''));
  const stateMap = isPlainObject(specStates) ? specStates : {};
  const stateClips = {};
  const missingStates = [];
  for (const state of STATES) {
    let found = null;
    if (hasOwn(stateMap, state)) {
      if (clipNames.includes(stateMap[state])) found = stateMap[state];
    } else {
      const cands = STATE_CLIP_CANDIDATES[state];
      for (const c of cands) {
        if (clipNames.includes(c)) { found = c; break; }
      }
    }
    if (found) stateClips[state] = found;
    else missingStates.push(state);
  }
  return { stateClips, missingStates, clipNames };
}

/* ════════════════════════════════════════════════════════════════════════
   2. 라이브러리 팩토리
   ════════════════════════════════════════════════════════════════════════ */
export function createGLBAssetLibrary(THREE, GLTFLoader, SkeletonUtils, opts) {
  if (!THREE || typeof THREE !== 'object' && typeof THREE !== 'function') throw new TypeError('THREE namespace is required');
  if (typeof THREE.AnimationMixer !== 'function') throw new TypeError('THREE.AnimationMixer is required (three r147)');
  if (THREE.LoopOnce === undefined || THREE.LoopRepeat === undefined) throw new TypeError('THREE.LoopOnce/LoopRepeat are required (three r147)');
  if (typeof GLTFLoader !== 'function') throw new TypeError('GLTFLoader constructor is required');
  if (!SkeletonUtils || typeof SkeletonUtils.clone !== 'function') throw new TypeError('SkeletonUtils.clone is required');

  const options = normalizeLibraryOptions(opts);
  const catalog = options.catalog;
  const catalogKeys = Object.keys(catalog);

  let loader = options.loader;
  if (!loader) {
    try {
      loader = new GLTFLoader();
    } catch (e) {
      throw new TypeError('GLTFLoader could not be constructed: ' + (e && e.message ? e.message : String(e)));
    }
  }

  let disposed = false;

  /** key → { status:'idle'|'loading'|'loaded'|'error', promise, entry, error, loadedBytes, totalBytes } */
  const slots = new Map();
  for (const key of catalogKeys) slots.set(key, { status: 'idle', promise: null, entry: null, error: null, loadedBytes: 0, totalBytes: 0 });

  /** 라이브 인스턴스(actor·prop) 핸들 */
  const liveInstances = new Set();
  const stats = {
    loads: 0, loadFailures: 0, cacheHits: 0, progressCalls: 0, callbackErrors: 0,
    actorsCreated: 0, propsCreated: 0, actorsDisposed: 0, propsDisposed: 0,
    transitions: 0, disposeCalls: 0,
    disposedResources: { geometries: 0, materials: 0, textures: 0, skeletons: 0 },
  };

  function assertNotDisposed(what) {
    if (disposed) throw new Error(MODULE_ID + ': library is disposed (' + what + ')');
  }

  function requireKey(key, what) {
    if (typeof key !== 'string' || !key.length) throw new TypeError(what + ': key must be a non-empty string');
    if (!hasOwn(catalog, key)) throw new Error(what + ': unknown model key "' + key + '"');
    return catalog[key];
  }

  function emitProgress(cb, payload) {
    if (typeof cb !== 'function') return;
    stats.progressCalls += 1;
    try {
      cb(payload);
    } catch (e) {
      stats.callbackErrors += 1;
    }
  }

  function loaderLoad(url, onProgress) {
    if (typeof loader.loadAsync === 'function') return loader.loadAsync(url, onProgress);
    return new Promise((resolve, reject) => {
      try {
        loader.load(url, resolve, onProgress, reject);
      } catch (e) {
        reject(e);
      }
    });
  }

  function loadKey(key, preloadCtx) {
    const slot = slots.get(key);
    const spec = catalog[key];
    const url = joinModelUrl(options.baseUrl, spec.file);

    if (slot.status === 'loaded') { stats.cacheHits += 1; return Promise.resolve(slot.entry); }
    if (slot.status === 'error') return Promise.reject(slot.error);
    if (slot.status === 'loading') { stats.cacheHits += 1; return slot.promise; }

    slot.status = 'loading';
    stats.loads += 1;
    const p = loaderLoad(url, (ev) => {
      const total = ev && isFiniteNum(ev.total) ? ev.total : 0;
      const loaded = ev && isFiniteNum(ev.loaded) ? ev.loaded : 0;
      slot.loadedBytes = loaded;
      slot.totalBytes = total;
      const ratio = total > 0 ? Math.min(1, Math.max(0, loaded / total)) : null;
      emitProgress(preloadCtx.onProgress, {
        key, url, loaded, total, ratio,
        done: preloadCtx.doneCount(), count: preloadCtx.count,
      });
    }).then((gltf) => {
      if (disposed) {
        // 로드 완료 전에 dispose 되었으면 결과를 즉시 해제하고 버린다(누수 방지).
        disposeGltfResources(gltf, stats.disposedResources);
        throw new Error(MODULE_ID + ': library disposed while loading "' + key + '"');
      }
      if (!gltf || !gltf.scene) throw new Error('GLTFLoader returned no scene for "' + key + '"');
      const animations = Array.isArray(gltf.animations) ? gltf.animations : [];
      const resolved = resolveStateClips(animations, spec.states);
      const entry = {
        key, spec, url,
        scene: gltf.scene,
        animations,
        clipNames: resolved.clipNames,
        stateClips: resolved.stateClips,
        missingStates: resolved.missingStates,
        kind: spec.kind,
        disposed: false,
      };
      slot.entry = entry;
      slot.status = 'loaded';
      slot.promise = Promise.resolve(entry);
      preloadCtx.complete(key);
      return entry;
    }, (err) => {
      const e = err instanceof Error ? err : new Error(String(err));
      const wrapped = new Error(MODULE_ID + ': failed to load "' + key + '" (' + url + '): ' + e.message);
      wrapped.key = key;
      wrapped.url = url;
      wrapped.cause = e;
      slot.status = 'error';
      slot.error = wrapped;
      slot.promise = Promise.reject(wrapped);
      // 처리되지 않은 거부 경고 방지용 — 호출자의 Promise 가 실제 거부를 전달한다.
      slot.promise.catch(() => {});
      stats.loadFailures += 1;
      preloadCtx.fail(key);
      throw wrapped;
    });
    slot.promise = p;
    p.catch(() => {});
    return p;
  }

  /**
   * GLB 프리로드/캐시. keys 생략 시 카탈로그 전체.
   * @returns {Promise<Object<string, Object>>} key → { key, url, kind, animations, clipNames, stateClips, missingStates }
   */
  function preload(keys, preloadOpts) {
    assertNotDisposed('preload');
    let list;
    if (keys === undefined) list = catalogKeys.slice();
    else if (typeof keys === 'string') list = [keys];
    else if (Array.isArray(keys)) list = keys.slice();
    else throw new TypeError('preload: keys must be an array of model keys or undefined');
    let onProgress = options.onProgress;
    if (preloadOpts !== undefined) {
      if (!isPlainObject(preloadOpts)) throw new TypeError('preload: options must be an object');
      for (const k of Object.keys(preloadOpts)) {
        if (!ALLOWED_PRELOAD_OPTS.includes(k)) throw new TypeError('preload: unknown option "' + k + '"');
      }
      if (preloadOpts.onProgress !== undefined) {
        if (preloadOpts.onProgress !== null && typeof preloadOpts.onProgress !== 'function') throw new TypeError('preload: onProgress must be a function or null');
        onProgress = preloadOpts.onProgress;
      }
    }
    const unique = [];
    for (const key of list) {
      if (typeof key !== 'string' || !key.length) throw new TypeError('preload: key must be a non-empty string');
      if (!hasOwn(catalog, key)) throw new Error('preload: unknown model key "' + key + '"');
      if (!unique.includes(key)) unique.push(key);
    }
    if (!unique.length) throw new RangeError('preload: keys must not be empty');
    let doneCount = 0;
    const preloadCtx = {
      onProgress,
      count: unique.length,
      doneCount: () => doneCount,
      complete: () => { doneCount += 1; },
      fail: () => { doneCount += 1; },
    };
    const pending = unique.map((key) => loadKey(key, preloadCtx));
    return Promise.all(pending).then((entries) => {
      const out = {};
      for (const en of entries) {
        out[en.key] = {
          key: en.key, url: en.url, kind: en.kind,
          animations: en.animations.length, clipNames: en.clipNames.slice(),
          stateClips: Object.assign({}, en.stateClips), missingStates: en.missingStates.slice(),
        };
      }
      return out;
    });
  }

  function requireLoaded(key, what) {
    const slot = slots.get(key);
    if (!slot) throw new Error(what + ': unknown model key "' + key + '"');
    if (slot.status === 'loaded') return slot.entry;
    if (slot.status === 'error') throw new Error(what + ': asset "' + key + '" failed to load: ' + slot.error.message);
    if (slot.status === 'loading') throw new Error(what + ': asset "' + key + '" is still loading — await preload(["' + key + '"]) first');
    throw new Error(what + ': asset "' + key + '" is not preloaded — call preload(["' + key + '"]) first');
  }

  function validateCloneOpts(cloneOpts, kind) {
    const o = cloneOpts === undefined ? {} : cloneOpts;
    if (!isPlainObject(o)) throw new TypeError('clone options must be an object');
    for (const k of Object.keys(o)) {
      if (!ALLOWED_CLONE_OPTS.includes(k)) throw new TypeError('clone options: unknown key "' + k + '"');
    }
    let position = null;
    if (o.position !== undefined) {
      if (!Array.isArray(o.position) || o.position.length !== 3 || !o.position.every(isFiniteNum)) {
        throw new TypeError('clone options: position must be [x, y, z] finite numbers');
      }
      position = [o.position[0], o.position[1], o.position[2]];
    }
    let rotationY = 0;
    if (o.rotationY !== undefined) {
      if (!isFiniteNum(o.rotationY)) throw new TypeError('clone options: rotationY must be a finite number');
      rotationY = o.rotationY;
    }
    let scale = [1, 1, 1];
    if (o.scale !== undefined) {
      if (isFiniteNum(o.scale)) {
        if (o.scale <= 0) throw new RangeError('clone options: scale must be > 0');
        scale = [o.scale, o.scale, o.scale];
      } else if (Array.isArray(o.scale) && o.scale.length === 3 && o.scale.every((v) => isFiniteNum(v) && v > 0)) {
        scale = [o.scale[0], o.scale[1], o.scale[2]];
      } else {
        throw new TypeError('clone options: scale must be a positive number or [sx, sy, sz]');
      }
    }
    let visible = true;
    if (o.visible !== undefined) {
      if (typeof o.visible !== 'boolean') throw new TypeError('clone options: visible must be a boolean');
      visible = o.visible;
    }
    let state = null;
    let returnState = 'idle';
    if (kind === 'actor') {
      if (o.state !== undefined) {
        if (typeof o.state !== 'string' || !STATES.includes(o.state)) throw new TypeError('clone options: state must be one of ' + STATES.join('/'));
        state = o.state;
      }
      if (o.returnState !== undefined) {
        if (typeof o.returnState !== 'string' || !RETURN_STATES.includes(o.returnState)) throw new TypeError('clone options: returnState must be "idle" or "walk"');
        returnState = o.returnState;
      }
    } else if (o.state !== undefined || o.returnState !== undefined) {
      throw new TypeError('clone options: state/returnState are only valid for actor assets');
    }
    return { position, rotationY, scale, visible, state, returnState };
  }

  function applyRootTransform(root, co) {
    if (co.position) root.position.set(co.position[0], co.position[1], co.position[2]);
    if (co.rotationY) root.rotation.y = co.rotationY; // rotationY 미지정 시 원본 회전 유지
    root.scale.set(co.scale[0], co.scale[1], co.scale[2]);
    root.visible = co.visible;
  }

  function buildActor(key, entry, co) {
    if (entry.kind !== 'actor') throw new TypeError('cloneActor: "' + key + '" is a prop — use cloneProp()');
    if (entry.missingStates.includes('idle')) {
      throw new Error('cloneActor: asset "' + key + '" has no idle clip (' + entry.missingStates.join(', ') + ' missing)');
    }
    if (entry.missingStates.includes(co.returnState)) {
      throw new Error('cloneActor: returnState "' + co.returnState + '" clip is missing on "' + key + '"');
    }
    const root = SkeletonUtils.clone(entry.scene);
    if (!root || !root.isObject3D) throw new Error('cloneActor: SkeletonUtils.clone returned invalid root for "' + key + '"');
    applyRootTransform(root, co);
    const returnState = co.returnState;

    const mixer = new THREE.AnimationMixer(root);
    const clipByName = new Map();
    for (const clip of entry.animations) if (clip && typeof clip.name === 'string') clipByName.set(clip.name, clip);

    const actions = {};
    for (const state of STATES) {
      const clipName = entry.stateClips[state];
      if (!clipName) continue;
      const clip = clipByName.get(clipName);
      if (!clip) continue;
      const action = mixer.clipAction(clip);
      const loop = LOOP_STATES.includes(state);
      action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
      action.clampWhenFinished = !loop;
      actions[state] = action;
    }

    let current = null;
    let actorDisposed = false;
    let transitions = 0;
    let currentFadeSec = 0;
    const localStats = { transitions: 0, autoReturns: 0, restarts: 0, ignoredUpdates: 0 };

    function fadeFor(state) {
      return STATE_FADE_SEC[state] * options.fadeScale;
    }

    function transition(next, opts) {
      const from = current;
      const prevAction = from ? actions[from] : null;
      const nextAction = actions[next];
      const fadeSec = opts && isFiniteNum(opts.fadeSec) ? opts.fadeSec : fadeFor(next);
      const restart = from === next;

      nextAction.reset();
      nextAction.enabled = true;
      nextAction.paused = false;
      nextAction.setEffectiveTimeScale(1);
      nextAction.setEffectiveWeight(1);
      nextAction.play();

      if (prevAction && prevAction !== nextAction) {
        prevAction.enabled = true;
        if (fadeSec > 0) {
          prevAction.crossFadeTo(nextAction, fadeSec, false);
        } else {
          prevAction.stop();
          prevAction.enabled = false;
          prevAction.setEffectiveWeight(0);
        }
      }
      current = next;
      currentFadeSec = fadeSec;
      if (!(opts && opts.initial)) {
        transitions += 1;
        localStats.transitions += 1;
        stats.transitions += 1;
        if (restart) localStats.restarts += 1;
      }
      return true;
    }

    function onFinished(ev) {
      if (actorDisposed || disposed) return;
      const st = current;
      if (!st || !AUTO_RETURN_STATES.includes(st)) return;
      if (!ev || ev.action !== actions[st]) return;
      localStats.autoReturns += 1;
      transition(returnState);
    }
    mixer.addEventListener('finished', onFinished);

    function setState(next) {
      if (actorDisposed) throw new Error('actor "' + key + '": disposed');
      if (typeof next !== 'string' || !STATES.includes(next)) {
        throw new TypeError('setState: state must be one of ' + STATES.join('/') + ' (got ' + String(next) + ')');
      }
      if (!actions[next]) {
        throw new Error('setState: asset "' + key + '" has no "' + next + '" clip (missing: ' + entry.missingStates.join(', ') + ')');
      }
      if (next === current) {
        if (LOOP_STATES.includes(next) || next === 'death') return false;
        return transition(next); // attack·hit 재입력 = 처음부터 재시작
      }
      return transition(next);
    }

    function update(dt) {
      if (actorDisposed || disposed) return false;
      if (!isFiniteNum(dt) || dt < 0) { localStats.ignoredUpdates += 1; return false; }
      mixer.update(dt);
      return true;
    }

    function getWeights() {
      const out = {};
      for (const st of STATES) {
        const a = actions[st];
        // 아직 재생되지 않은(스케줄되지 않은) 액션은 r147 생성자 초기값(_effectiveWeight=1)이 남아 있으므로 0 으로 본다.
        out[st] = a && a.isScheduled() ? a.getEffectiveWeight() : 0;
      }
      return out;
    }

    const handle = {
      kind: 'actor',
      moduleId: MODULE_ID,
      key,
      root,
      mixer,
      states: STATES,
      stateClips: Object.freeze(Object.assign({}, entry.stateClips)),
      returnState,
      setState,
      update,
      getState: () => current,
      getCurrentClipName: () => (current ? entry.stateClips[current] || null : null),
      getClipName: (state) => entry.stateClips[state] || null,
      getAction: (state) => actions[state] || null,
      getWeights,
      getLastFadeSec: () => currentFadeSec,
      getStats: () => Object.assign({ transitions, disposed: actorDisposed }, localStats),
      isDisposed: () => actorDisposed,
      dispose() {
        if (actorDisposed) return false;
        actorDisposed = true;
        mixer.removeEventListener('finished', onFinished);
        mixer.stopAllAction();
        mixer.uncacheRoot(root);
        const skels = new Set();
        root.traverse((o) => { if (o && o.isSkinnedMesh && o.skeleton) skels.add(o.skeleton); });
        for (const sk of skels) {
          if (typeof sk.dispose === 'function') sk.dispose();
          stats.disposedResources.skeletons += 1;
        }
        if (root.parent && typeof root.parent.remove === 'function') root.parent.remove(root);
        for (const st of Object.keys(actions)) delete actions[st];
        current = null;
        liveInstances.delete(handle);
        stats.actorsDisposed += 1;
        return true;
      },
    };

    // 초기 상태 — idle 클립으로 시작(옵션 state 가 있으면 그 상태로 전환)
    transition('idle', { fadeSec: 0, initial: true });
    if (co.state && co.state !== 'idle') setState(co.state);

    liveInstances.add(handle);
    stats.actorsCreated += 1;
    return handle;
  }

  function buildProp(key, entry, co) {
    if (entry.kind !== 'prop') throw new TypeError('cloneProp: "' + key + '" is an actor — use cloneActor()');
    const root = SkeletonUtils.clone(entry.scene);
    if (!root || !root.isObject3D) throw new Error('cloneProp: SkeletonUtils.clone returned invalid root for "' + key + '"');
    applyRootTransform(root, co);
    let propDisposed = false;
    const handle = {
      kind: 'prop',
      moduleId: MODULE_ID,
      key,
      root,
      isDisposed: () => propDisposed,
      dispose() {
        if (propDisposed) return false;
        propDisposed = true;
        if (root.parent && typeof root.parent.remove === 'function') root.parent.remove(root);
        liveInstances.delete(handle);
        stats.propsDisposed += 1;
        return true;
      },
    };
    liveInstances.add(handle);
    stats.propsCreated += 1;
    return handle;
  }

  function cloneActor(key, cloneOpts) {
    assertNotDisposed('cloneActor');
    requireKey(key, 'cloneActor');
    const co = validateCloneOpts(cloneOpts, 'actor');
    const entry = requireLoaded(key, 'cloneActor');
    return buildActor(key, entry, co);
  }

  function cloneProp(key, cloneOpts) {
    assertNotDisposed('cloneProp');
    requireKey(key, 'cloneProp');
    const co = validateCloneOpts(cloneOpts, 'prop');
    const entry = requireLoaded(key, 'cloneProp');
    return buildProp(key, entry, co);
  }

  function getStatus(key) {
    if (typeof key !== 'string' || !hasOwn(catalog, key)) return 'unknown';
    return slots.get(key).status;
  }

  function getAssetInfo(key) {
    if (typeof key !== 'string' || !hasOwn(catalog, key)) return null;
    const slot = slots.get(key);
    const info = {
      key,
      status: slot.status,
      url: joinModelUrl(options.baseUrl, catalog[key].file),
      kind: catalog[key].kind,
      ko: catalog[key].ko,
      specStates: Object.assign({}, catalog[key].states),
    };
    if (slot.entry) {
      info.animations = slot.entry.animations.length;
      info.clipNames = slot.entry.clipNames.slice();
      info.stateClips = Object.assign({}, slot.entry.stateClips);
      info.missingStates = slot.entry.missingStates.slice();
    }
    if (slot.error) info.error = slot.error.message;
    return info;
  }

  function disposeGltfResources(gltf, counter) {
    const entry = gltf && gltf.scene ? { scene: gltf.scene, animations: gltf.animations } : null;
    if (!entry) return;
    disposeSceneResources(THREE, entry.scene, counter);
  }

  function disposeSceneResources(THREERef, scene, counter) {
    const geos = new Set(), mats = new Set(), texs = new Set(), skels = new Set();
    if (scene && typeof scene.traverse === 'function') {
      scene.traverse((o) => {
        if (!o) return;
        if (o.geometry) geos.add(o.geometry);
        if (o.material) {
          const list = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of list) {
            if (!m) continue;
            mats.add(m);
            for (const k in m) {
              const v = m[k];
              if (v && v.isTexture) texs.add(v);
            }
          }
        }
        if (o.isSkinnedMesh && o.skeleton) skels.add(o.skeleton);
      });
    }
    for (const sk of skels) { if (typeof sk.dispose === 'function') sk.dispose(); counter.skeletons += 1; }
    for (const tx of texs) { if (typeof tx.dispose === 'function') tx.dispose(); counter.textures += 1; }
    for (const mt of mats) { if (typeof mt.dispose === 'function') mt.dispose(); counter.materials += 1; }
    for (const gm of geos) { if (typeof gm.dispose === 'function') gm.dispose(); counter.geometries += 1; }
  }

  function dispose() {
    if (disposed) return false;
    disposed = true;
    stats.disposeCalls += 1;
    for (const inst of Array.from(liveInstances)) {
      try { inst.dispose(); } catch (e) { /* 개별 해제 실패가 전체 해제를 막지 않는다 */ }
    }
    liveInstances.clear();
    for (const key of catalogKeys) {
      const slot = slots.get(key);
      if (slot.entry && !slot.entry.disposed) {
        slot.entry.disposed = true;
        disposeSceneResources(THREE, slot.entry.scene, stats.disposedResources);
        if (Array.isArray(slot.entry.animations)) slot.entry.animations.length = 0;
        slot.entry.animations = [];
        slot.entry.scene = null;
      }
      slot.promise = null;
      slot.entry = null;
    }
    return true;
  }

  function getStats() {
    return {
      loads: stats.loads, loadFailures: stats.loadFailures, cacheHits: stats.cacheHits,
      progressCalls: stats.progressCalls, callbackErrors: stats.callbackErrors,
      actorsCreated: stats.actorsCreated, propsCreated: stats.propsCreated,
      actorsDisposed: stats.actorsDisposed, propsDisposed: stats.propsDisposed,
      transitions: stats.transitions, disposeCalls: stats.disposeCalls,
      liveInstances: liveInstances.size,
      disposedResources: Object.assign({}, stats.disposedResources),
    };
  }

  return {
    kind: 'glb_asset_library',
    moduleId: MODULE_ID,
    moduleVersion: MODULE_VERSION,
    catalog: deepFreeze(JSON.parse(JSON.stringify(catalog))),
    keys: () => catalogKeys.slice(),
    baseUrl: options.baseUrl,
    fadeScale: options.fadeScale,
    preload,
    cloneActor,
    cloneProp,
    getStatus,
    getAssetInfo,
    isDisposed: () => disposed,
    getLiveCount: () => liveInstances.size,
    getStats,
    dispose,
  };
}

export default {
  MODULE_ID, MODULE_VERSION,
  STATES, LOOP_STATES, ONESHOT_STATES, AUTO_RETURN_STATES, RETURN_STATES,
  STATE_FADE_SEC, FADE_SCALE_RANGE, LIBRARY_DEFAULTS,
  STATE_CLIP_CANDIDATES, CC0_MODELS, CC0_MODEL_KEYS,
  ALLOWED_LIBRARY_OPTS, ALLOWED_MODEL_SPEC_KEYS, ALLOWED_CLONE_OPTS, ALLOWED_PRELOAD_OPTS,
  joinModelUrl, normalizeLibraryOptions, resolveStateClips, createGLBAssetLibrary,
};
