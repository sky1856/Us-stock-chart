// town_props_glb_v93.js — 《다크 솔트》 v93 「기존 보유 CC0 3D 소품 GLB 3종(와인통·나무상자·랜턴) 마을 실배치」
// ════════════════════════════════════════════════════════════════════════════
// 2026-12-25 — 박지훈 님 `"있는걸 활용해"` / `"필요하면 저런거 사용해"` 지시 + ?v=92 전수 점검.
//   assets/models/cc0/ 에 이미 들어 있으나 "미사용"으로 잡혀 있던 Poly Haven CC0 1k 소품 3종
//   (wine_barrel_01.glb · wooden_crate_01.glb · wooden_lantern_01.glb)을
//   기존 darkchoco_glb_loader_v48.js (createGLBAssetLibrary — 캐시·fail-closed·cloneProp) 로
//   읽어 마을(아르덴 성 거점, town_v45)의 빈 자리에 덧대는 독립 모듈이다.
//
//  ■ 설계 원칙
//   · 기존 절차형 소품(통/상자/가로등)은 그대로 둔다 — GLB 소품은 빈 자리 옆에 «추가»만 한다.
//     따라서 로드 실패 · 저사양 · `?glbprops=0` 에서는 아무 일도 일어나지 않고 기존 소품이 그대로 폴백이다.
//   · 기본 lazy-load + 캐시: 마을 바닥이 그려진 뒤 update(time) 가 lazyDelaySec 를 지나면
//     와인통 → 나무상자 → 랜턴 순서로 한 키씩(keyGapSec 간격) preload 한다(마을 진입 히치 방지).
//     GLBAssetLibrary 는 컨트롤러에 1개만 두고 createDungeon 생명주기 동안 캐시를 유지한다
//     → 층/필드 재진입 시 재다운로드 0, 이미 받은 키는 mount 즉시 복제된다.
//   · 모바일: 더 적은 슬롯(mobile:true 4개)만 배치하고 lazyDelaySec 도 더 길게 잡는다.
//     `navigator.connection.saveData` 또는 저메모리(deviceMemory <= lowMemoryGB) 기기는 기본 건너뛴다
//     (`?glbprops=1|on` 으로 강제 가능).
//   · 배치 슬롯은 이름 있는 마을 그룹(TownV48_Barrels / TownV48_Cart / TownV48_Lamp_i)에 앵커해
//     마을 리모델링(5구역)으로 배치가 바뀌어도 따라가고, 앵커가 없으면 fallback 좌표로 떨어진다.
//   · 소유권: 복제 소품의 지오메트리·재질·텍스처는 라이브러리 원본과 공유한다 → 마운트 해제 시
//     각 cloneProp 핸들만 dispose(부모에서 떼기)하고, floorGroup 인라인 지오메트리 스윕
//     (disposeFloorInlineGeos)이 공유 지오메트리를 건드리지 않도록 모든 노드에 userData.keepGeo = true 를 박는다.
//     공유 자원의 실제 해제는 controller.dispose() → library.dispose() 1회만 한다.
//   · DOM 의존 없음(flags/search·saveData·deviceMemory 는 인자로 주입). Math.random/Date.now 없음.
//
//  ■ 사용 (dungeon3d.js — createDungeon 안)
//    const ctl = createTownPropsGlb93(THREE, GLTFLoaderESM, SkeletonUtilsESM,
//                                     { baseUrl, search: location.search, mobile: MOBILE_TIER, saveData, deviceMemory });
//    villageAssets.propsGlb93 = ctl.mount({ townGroup: townV45.group, parent: floorGroup });
//    // 마을 update 루프가 villageAssets[k].update(time, dt, camera) 를 호출 → lazy-load 펌프
//    // 층 전환: mount.dispose() (villageAssets 정리 경로) · 엔진 종료: ctl.dispose()
//
//  ■ 검증: qa/test_existing_bgm_props_v93.mjs
// ════════════════════════════════════════════════════════════════════════════
'use strict';

import { createGLBAssetLibrary, MODULE_ID as LOADER_ID } from './darkchoco_glb_loader_v48.js';

export const MODULE_ID = 'town_props_glb_v93';
export const MODULE_VERSION = '93.0.0';

/** 배치하는 CC0 소품 키(로더 카탈로그의 prop 3종) — 로드 순서이기도 하다(작은 것 → 큰 것). */
export const PROP_KEYS = Object.freeze(['wine_barrel_01', 'wooden_crate_01', 'wooden_lantern_01']);

/** URL 플래그 이름 — `?glbprops=0|off|false` 로 끄고 `?glbprops=1|on|true` 로 강제한다. */
export const FLAG_NAME = 'glbprops';

export const DEFAULT_OPTIONS = Object.freeze({
  lazyDelaySec: 0.8,        // 데스크톱 — 마을 바닥 구축 후 첫 로드까지 대기(초)
  lazyDelaySecMobile: 1.2,  // 모바일 — 진입 직후 프레임 안정을 더 기다린다
  keyGapSec: 0.25,          // 키 사이 간격(초) — 한 번에 몰아 받지 않는다
  propY: 0.02,              // 지면(0.006~0.03)과의 z-fighting 방지용 미세 y
  lowMemoryGB: 2,           // navigator.deviceMemory(GB) 가 이 값 이하면 저사양으로 본다(0/미지원은 정상)
});

/**
 * 마을 배치 슬롯(12개 — 데스크톱 기본. mobile:true 4개는 모바일도 배치).
 *  · anchor/index ─ townGroup 안에서 같은 name 을 가진 그룹의 index 번째(발견 순).
 *  · offset        ─ 앵커 로컬 좌표계의 [dx, dz] (앵커 rotation.y 를 적용해 월드로 회전).
 *  · rotY          ─ 앵커 rotation.y 에 더하는 상대 회전.
 *  · fallback      ─ 앵커를 못 찾았을 때 쓰는 마을 절대 좌표 [x, z] (현 TOWN_V45_LAYOUT 기준 계산값).
 *  · 좌표는 Rules.VILLAGE obstacles/obbs · 도로 · 가로등 · 수레 · 통 더미 · v95 5구역 신규 배치와
 *    겹치지 않는 자리로 검산했다(qa/test_existing_bgm_props_v93.mjs 가 슬롯 불변식을 지킨다).
 */
export const VILLAGE_SLOTS = Object.freeze([
  Object.freeze({ id: 'barrel_cluster0', prop: 'wine_barrel_01', anchor: 'TownV48_Barrels', index: 0, offset: Object.freeze([0.2, 0.9]), rotY: 0.42, scale: 1.0, fallback: Object.freeze([17.8347, -3.1489]), mobile: true }),
  Object.freeze({ id: 'barrel_cluster1', prop: 'wine_barrel_01', anchor: 'TownV48_Barrels', index: 1, offset: Object.freeze([1.6, 0.0]), rotY: -0.35, scale: 0.96, fallback: Object.freeze([-6.9959, -5.5329]), mobile: false }),
  Object.freeze({ id: 'barrel_cluster2', prop: 'wine_barrel_01', anchor: 'TownV48_Barrels', index: 2, offset: Object.freeze([0.2, 0.9]), rotY: 0.55, scale: 1.02, fallback: Object.freeze([13.9293, 11.3028]), mobile: false }),
  Object.freeze({ id: 'barrel_cluster3', prop: 'wine_barrel_01', anchor: 'TownV48_Barrels', index: 3, offset: Object.freeze([1.6, 0.0]), rotY: 0.12, scale: 0.98, fallback: Object.freeze([15.6681, -3.9179]), mobile: false }),
  Object.freeze({ id: 'crate_cart0', prop: 'wooden_crate_01', anchor: 'TownV48_Cart', index: 0, offset: Object.freeze([1.0, -1.2]), rotY: -0.35, scale: 1.25, fallback: Object.freeze([6.6253, 8.6543]), mobile: true }),
  Object.freeze({ id: 'crate_cart1', prop: 'wooden_crate_01', anchor: 'TownV48_Cart', index: 1, offset: Object.freeze([-0.6, 0.0]), rotY: 0.2, scale: 1.25, fallback: Object.freeze([16.9549, -11.6523]), mobile: false }),
  Object.freeze({ id: 'crate_cart2', prop: 'wooden_crate_01', anchor: 'TownV48_Cart', index: 2, offset: Object.freeze([0.6, 0.0]), rotY: 0.15, scale: 1.2, fallback: Object.freeze([-15.3364, 10.0057]), mobile: false }),
  Object.freeze({ id: 'lantern_lamp1', prop: 'wooden_lantern_01', anchor: 'TownV48_Lamp_1', index: 0, offset: Object.freeze([-0.6, -0.1]), rotY: 0.3, scale: 1.4, fallback: Object.freeze([5.2, 9.1]), mobile: false }),
  Object.freeze({ id: 'lantern_lamp2', prop: 'wooden_lantern_01', anchor: 'TownV48_Lamp_2', index: 0, offset: Object.freeze([-0.6, 0.0]), rotY: -0.2, scale: 1.4, fallback: Object.freeze([-8.4, -4.6]), mobile: true }),
  Object.freeze({ id: 'lantern_lamp3', prop: 'wooden_lantern_01', anchor: 'TownV48_Lamp_3', index: 0, offset: Object.freeze([-0.6, 0.0]), rotY: 0.45, scale: 1.4, fallback: Object.freeze([11.2, -4.9]), mobile: true }),
  Object.freeze({ id: 'lantern_lamp4', prop: 'wooden_lantern_01', anchor: 'TownV48_Lamp_4', index: 0, offset: Object.freeze([0.0, -0.6]), rotY: -0.3, scale: 1.4, fallback: Object.freeze([16.4, 12.2]), mobile: false }),
  Object.freeze({ id: 'lantern_lamp5', prop: 'wooden_lantern_01', anchor: 'TownV48_Lamp_5', index: 0, offset: Object.freeze([-0.6, 0.0]), rotY: 0.15, scale: 1.4, fallback: Object.freeze([-10.6, 12.8]), mobile: false }),
]);

const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const k of Object.keys(o)) deepFreeze(o[k]);
  }
  return o;
}

/**
 * URL 검색 문자열에서 glbprops 플래그를 읽는다.
 *  · 기본: enabled true (명시적 off 없음 · forced 아님)
 *  · `?glbprops=0|off|false` → enabled false (explicitOff)
 *  · `?glbprops=1|on|true` → enabled true + forced(저사양·데이터 절약 기기에서도 강제)
 */
export function parsePropFlags(search) {
  const out = { enabled: true, forced: false, explicitOff: false, optIn: false };
  try {
    const raw = typeof search === 'string' ? search : '';
    if (!raw) return out;
    const q = new URLSearchParams(raw.charAt(0) === '?' ? raw.slice(1) : raw);
    const v = q.get(FLAG_NAME);
    if (v != null) {
      const lv = String(v).trim().toLowerCase();
      if (lv === '1' || lv === 'on' || lv === 'true') { out.enabled = true; out.forced = true; out.optIn = true; }
      else if (lv === '0' || lv === 'off' || lv === 'false') { out.enabled = false; out.explicitOff = true; }
    }
  } catch (e) { /* URLSearchParams 없는 환경 — 기본값 유지 */ }
  return out;
}

/**
 * 슬롯 월드 좌표 계산 — 앵커(위치 ax,az · 회전 anchorRotY) 로컬 offset[dx,dz] 을 three.js Y회전 규약대로 월드로 옮긴다.
 *   x = ax + dx·cos + dz·sin
 *   z = az − dx·sin + dz·cos
 */
export function computeSlotWorld(ax, az, anchorRotY, offset) {
  const rot = isFiniteNum(anchorRotY) ? anchorRotY : 0;
  const c = Math.cos(rot), s = Math.sin(rot);
  const dx = Array.isArray(offset) && isFiniteNum(offset[0]) ? offset[0] : 0;
  const dz = Array.isArray(offset) && isFiniteNum(offset[1]) ? offset[1] : 0;
  return { x: ax + dx * c + dz * s, z: az - dx * s + dz * c };
}

function collectNamedNodes(root, name, out) {
  if (!root || typeof root.traverse !== 'function' || typeof name !== 'string' || !name.length) return out;
  root.traverse((o) => { if (o && o.name === name) out.push(o); });
  return out;
}

/**
 * VILLAGE_SLOTS 를 실제 마을 그룹 기준으로 해석한다.
 *  · 앵커(같은 name 그룹의 index 번째)가 있으면 그 위치·회전 기준으로, 없으면 fallback 좌표로 배치.
 *  · opts.mobile 이면 mobile:true 슬롯만 돌려준다.
 * @returns {Array<{id,prop,x,z,y,rotY,scale,anchored,anchor}>}
 */
export function resolveVillageSlots(townGroup, opts) {
  const o = opts || {};
  const mobile = !!o.mobile;
  const propY = isFiniteNum(o.propY) ? o.propY : DEFAULT_OPTIONS.propY;
  const cache = new Map();
  const out = [];
  for (const slot of VILLAGE_SLOTS) {
    if (mobile && !slot.mobile) continue;
    let list = cache.get(slot.anchor);
    if (!list) { list = collectNamedNodes(townGroup, slot.anchor, []); cache.set(slot.anchor, list); }
    const idx = isFiniteNum(slot.index) ? slot.index : 0;
    const anchor = list[idx] || null;
    let x, z, baseRot = 0, anchored = false, anchorName = null;
    if (anchor) {
      const p = anchor.position || { x: 0, z: 0 };
      const ay = p.y;
      void ay;
      baseRot = (anchor.rotation && isFiniteNum(anchor.rotation.y)) ? anchor.rotation.y : 0;
      const w = computeSlotWorld(isFiniteNum(p.x) ? p.x : 0, isFiniteNum(p.z) ? p.z : 0, baseRot, slot.offset);
      x = w.x; z = w.z; anchored = true; anchorName = anchor.name;
    } else {
      x = slot.fallback[0]; z = slot.fallback[1];
    }
    out.push(Object.freeze({
      id: slot.id, prop: slot.prop,
      x, z, y: propY,
      rotY: baseRot + slot.rotY,
      scale: slot.scale,
      anchored, anchor: anchorName,
      mobileOnly: !slot.mobile,
    }));
  }
  return out;
}

/**
 * CC0 소품 GLB 3종 마을 배치 컨트롤러.
 *  · 라이브러리 캐시(컨트롤러 1개) · 마운트(층 1개) 분리 — mount() 는 villageAssets 항목으로 등록해
 *    { group, update, dispose, stats } 를 제공한다.
 * @param {object} THREE r147 namespace
 * @param {Function} GLTFLoader GLTFLoader 생성자(또는 loader.loadAsync 를 가진 객체 — opts.loader 로도 주입)
 * @param {object} SkeletonUtils SkeletonUtils.clone 제공
 * @param {object} rawOpts { baseUrl, search, mobile, saveData, deviceMemory, lazyDelaySec, keyGapSec, propY, lowMemoryGB, loader }
 */
export function createTownPropsGlb93(THREE, GLTFLoader, SkeletonUtils, rawOpts) {
  if (!THREE || typeof THREE !== 'object' && typeof THREE !== 'function') throw new TypeError('THREE namespace is required');
  const raw = rawOpts || {};
  const baseUrl = typeof raw.baseUrl === 'string' && raw.baseUrl.length ? raw.baseUrl : 'assets/models/cc0/';
  const mobile = !!raw.mobile;
  const flags = parsePropFlags(raw.search);
  const saveData = !!raw.saveData;
  const deviceMemoryNum = Number(raw.deviceMemory);
  const deviceMemory = Number.isFinite(deviceMemoryNum) ? deviceMemoryNum : 0;
  const lowMemoryGB = isFiniteNum(raw.lowMemoryGB) ? raw.lowMemoryGB : DEFAULT_OPTIONS.lowMemoryGB;
  const lowEnd = saveData || (deviceMemory > 0 && deviceMemory <= lowMemoryGB);
  const delaySec = isFiniteNum(raw.lazyDelaySec) ? raw.lazyDelaySec : (mobile ? DEFAULT_OPTIONS.lazyDelaySecMobile : DEFAULT_OPTIONS.lazyDelaySec);
  const gapSec = isFiniteNum(raw.keyGapSec) ? raw.keyGapSec : DEFAULT_OPTIONS.keyGapSec;
  const propY = isFiniteNum(raw.propY) ? raw.propY : DEFAULT_OPTIONS.propY;
  const injectedLoader = raw.loader || null;

  let disabledReason = null;
  if (!flags.enabled) disabledReason = 'flag-off';
  else if (lowEnd && !flags.forced) disabledReason = saveData ? 'save-data' : 'low-memory';
  const enabled = disabledReason === null;

  let disposed = false;
  let lib = null;
  let mountSeq = 0;
  const mounts = new Set();
  const state = {
    mounts: 0, mountsDisposed: 0, loadsAttempted: 0, clonesSpawned: 0, cloneErrors: 0,
    keysLoaded: [], keysFailed: [], lastError: null,
  };

  function ensureLib() {
    if (lib) return lib;
    const libOpts = { baseUrl };
    if (injectedLoader) libOpts.loader = injectedLoader;
    lib = createGLBAssetLibrary(THREE, GLTFLoader, SkeletonUtils, libOpts);
    return lib;
  }

  function mount(ctx) {
    if (disposed) return null;
    const c = ctx || {};
    const parent = c.parent && typeof c.parent.add === 'function' ? c.parent : null;
    const townGroup = c.townGroup || null;
    const mid = ++mountSeq;
    state.mounts += 1;

    const group = new THREE.Group();
    group.name = 'TownPropsGlb93';
    group.userData.keepGeo = true;      // floorGroup 인라인 지오메트리 스윕 보호(공유 지오메트리)
    group.userData.propsId = MODULE_ID;

    const slots = enabled ? resolveVillageSlots(townGroup, { mobile, propY }) : [];
    const keyState = {};
    for (const k of PROP_KEYS) keyState[k] = 'idle';
    const handles = [];
    const queue = [];
    const local = { spawned: 0, keysLoaded: [], keysFailed: [] };
    let mountDisposed = false;
    let firstTime = null;
    let lastStart = -Infinity;
    let busy = false;
    let finished = false;

    function spawnFor(key) {
      const arr = slots.filter((s) => s.prop === key);
      for (const s of arr) {
        try {
          const h = lib.cloneProp(key, { position: [s.x, s.y, s.z], rotationY: s.rotY, scale: s.scale });
          h.root.name = 'TownProp93_' + s.id;
          h.root.userData.keepGeo = true;
          h.root.userData.propsId = MODULE_ID;
          h.root.userData.slotId = s.id;
          if (typeof h.root.traverse === 'function') {
            h.root.traverse((o2) => { if (o2) { o2.userData = o2.userData || {}; o2.userData.keepGeo = true; } });
          }
          group.add(h.root);
          handles.push(h);
          local.spawned += 1;
          state.clonesSpawned += 1;
        } catch (e) {
          local.cloneErr = String(e && e.message || e);
          state.cloneErrors += 1;
        }
      }
    }

    function beginNext() {
      const key = queue.shift();
      if (!key) { finished = true; busy = false; return; }
      busy = true;
      keyState[key] = 'loading';
      state.loadsAttempted += 1;
      let p;
      try { p = ensureLib().preload([key]); } catch (e) { p = Promise.reject(e); }
      Promise.resolve(p).then(() => {
        if (mountDisposed || disposed) { keyState[key] = 'skipped'; return; }
        keyState[key] = 'loaded';
        local.keysLoaded.push(key);
        state.keysLoaded.push(key);
        spawnFor(key);
      }, (err) => {
        // 폴백 — 아무것도 추가하지 않는다. 기존 절차형 통·상자·가로등이 그대로 남는다.
        keyState[key] = 'error';
        local.keysFailed.push(key);
        state.keysFailed.push(key);
        state.lastError = String(err && err.message || err);
      }).then(() => {
        busy = false;
        if (!queue.length) finished = true;
      });
    }

    function update(time) {
      if (!enabled || mountDisposed || disposed || finished) return;
      const t = isFiniteNum(time) ? time : 0;
      if (firstTime === null) firstTime = t;
      if (t - firstTime < delaySec) return;
      if (!busy && queue.length && (t - lastStart) >= gapSec) { lastStart = t; beginNext(); }
    }

    function dispose() {
      if (mountDisposed) return false;
      mountDisposed = true;
      for (const h of handles) { try { if (h && h.dispose) h.dispose(); } catch (e) { /* noop */ } }
      handles.length = 0;
      try { if (group.parent && group.parent.remove) group.parent.remove(group); } catch (e) { /* noop */ }
      mounts.delete(handle);
      state.mountsDisposed += 1;
      return true;
    }

    function stats() {
      return {
        enabled, disabledReason, mobile, mountId: mid,
        slots: slots.length, spawned: local.spawned, children: group.children.length,
        keyState: Object.assign({}, keyState), queueLeft: queue.length, busy, finished,
        keysLoaded: local.keysLoaded.slice(), keysFailed: local.keysFailed.slice(),
        anchoredSlots: slots.filter((s) => s.anchored).length,
      };
    }

    function debug() {
      return Object.assign(stats(), { slotsDetail: slots.map((s) => ({ id: s.id, prop: s.prop, x: +s.x.toFixed(2), z: +s.z.toFixed(2), anchored: s.anchored })) });
    }

    const handle = Object.freeze({
      kind: 'town_props_glb_93_mount', moduleId: MODULE_ID, id: mid,
      group, slots, update, dispose, stats, debug,
      isDisposed: () => mountDisposed,
    });

    if (!enabled) {
      finished = true;
    } else if (parent) {
      parent.add(group);
    }
    mounts.add(handle);

    // 이미 캐시된 키(이전 마을 진입에서 받은 것)는 기다리지 않고 바로 복제한다 — 재진입 즉시 표시.
    if (enabled) {
      for (const key of PROP_KEYS) {
        if (!slots.some((s) => s.prop === key)) continue;
        if (lib && lib.getStatus(key) === 'loaded') {
          try { keyState[key] = 'loaded'; local.keysLoaded.push(key); state.keysLoaded.push(key); spawnFor(key); } catch (e) { keyState[key] = 'error'; }
        } else {
          queue.push(key);
        }
      }
      if (!queue.length) finished = true;
    }

    return handle;
  }

  function dispose() {
    if (disposed) return false;
    disposed = true;
    for (const m of Array.from(mounts)) { try { m.dispose(); } catch (e) { /* noop */ } }
    mounts.clear();
    if (lib) { try { lib.dispose(); } catch (e) { /* noop */ } lib = null; }
    return true;
  }

  function debug() {
    return {
      moduleId: MODULE_ID, moduleVersion: MODULE_VERSION, loader: LOADER_ID,
      enabled, disabledReason, mobile, lowEnd, saveData, deviceMemory, flags: Object.assign({}, flags),
      delaySec, gapSec, keys: PROP_KEYS.slice(), mounts: mounts.size,
      state: {
        mounts: state.mounts, mountsDisposed: state.mountsDisposed, loadsAttempted: state.loadsAttempted,
        clonesSpawned: state.clonesSpawned, cloneErrors: state.cloneErrors,
        keysLoaded: state.keysLoaded.slice(), keysFailed: state.keysFailed.slice(), lastError: state.lastError,
      },
      lib: lib ? lib.getStats() : null,
    };
  }

  return Object.freeze({
    kind: 'town_props_glb_93', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    flags: deepFreeze(Object.assign({}, flags)),
    enabled, disabledReason, mobile, keys: PROP_KEYS,
    mount, dispose, debug, isDisposed: () => disposed,
  });
}

export default {
  MODULE_ID, MODULE_VERSION, PROP_KEYS, FLAG_NAME, DEFAULT_OPTIONS, VILLAGE_SLOTS,
  parsePropFlags, computeSlotWorld, resolveVillageSlots, createTownPropsGlb93,
};
