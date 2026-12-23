// 저장 — localStorage 2중 슬롯. 같은 세이브는 같은 미래(시드·난수 상태 포함).
import { SAVE_KEY } from './state.js';
import { ensureRpg } from './rpg/progression.js';
import { normalizeGuildModules, batch5SyncTownProgress } from './dungeon/guild_modules.js';

/** 구세이브(state.rpg.guild 없음)도 Batch 2 기본값으로 이관한다. */
function migrate(saved) {
  const s = ensureRpg(saved);
  if (s && s.rpg) {
    s.rpg.guild = normalizeGuildModules(s.rpg.guild);
    // Batch 5 — Dot #147 보완: 이미 아즈고라스를 처치한(clears>0) 구세이브는 관문 액트 보스 기록을 채워
    // 야외 필드·액트 지도가 같은 진행도 원천(관문 해금 상태)으로 열리게 한다(근거 없는 해금 없음).
    batch5SyncTownProgress(s.rpg.guild, s);
  }
  return s;
}

let memory = null; // localStorage를 못 쓰는 환경(프라이빗 모드) 폴백

/* ─────────────────────────────────────────────────────────────
 * 테스트/QA 전용 저장 backend 훅 (기본값: null = 기존 localStorage 100% 동일)
 *  · saveBackend === null 이면 아래 모든 경로가 기존과 똑같이 localStorage만 쓴다.
 *  · 테스트/QA 하네스가 setSaveBackend(memoryBackend)를 명시적으로 설정한 동안에만
 *    읽기·쓰기·삭제(load/save/clear/loadBackup/hasSave 전부)가 그 backend로만 향한다.
 *    이때 localStorage의 원본 키(SAVE_KEY·SAVE_KEY+'.bak')는 읽지도, 쓰지도, 지우지도 않는다.
 *    프로브 키(__sw_probe__)도 localStorage에 쓰지 않는다(접근 자체 0회).
 *  · setSaveBackend는 이전 backend를 반환하므로, 호출자가 정확히 그 값으로 원복할 수 있다.
 * ───────────────────────────────────────────────────────────── */
let saveBackend = null;
// 소유권 token 잠금 — 테스트 backend를 설치한 격리 세션만 자기 backend임을 확인하고 해제할 수 있다(DOT #7999267748 P0-2).
//  · WeakMap이라 backend 객체가 GC되면 자동 정리된다. 기본 경로(backend null)에는 관여하지 않는다.
const saveBackendOwners = new WeakMap();

/** 설치된 테스트 backend에 소유권 token을 부여한다(현재 활성 backend일 때만 성공). */
export function claimSaveBackendOwnership(backend, token) {
  if (!backend || typeof backend !== 'object') return false;
  if (saveBackend !== backend) return false;
  if (typeof token !== 'string' || !token) return false;
  saveBackendOwners.set(backend, token);
  return true;
}

/** backend의 소유권 token(없으면 null). 인자 생략 시 현재 활성 backend. */
export function getSaveBackendOwner(backend) {
  const target = backend === undefined ? saveBackend : backend;
  if (!target || typeof target !== 'object') return null;
  return saveBackendOwners.get(target) || null;
}

/** 테스트/QA 전용 메모리 저장 backend. localStorage와 완전히 분리된 Map 하나만 사용한다. */
export function createMemorySaveBackend(initialEntries) {
  const map = new Map();
  if (initialEntries && typeof initialEntries.forEach === 'function') {
    initialEntries.forEach((value, key) => { map.set(String(key), String(value)); });
  }
  return Object.freeze({
    kind: 'memory-save-backend',
    explicitTestBackend: true,
    getItem(key) { const k = String(key); return map.has(k) ? map.get(k) : null; },
    setItem(key, value) { map.set(String(key), String(value)); },
    removeItem(key) { map.delete(String(key)); },
    clear() { map.clear(); },
    has(key) { return map.has(String(key)); },
    keys() { return Array.from(map.keys()); },
    entries() { return Array.from(map.entries()); },
    snapshot() { return Object.fromEntries(map.entries()); },
    get size() { return map.size; },
  });
}

/** 현재 저장 backend(기본 null = localStorage). */
export function getSaveBackend() {
  return saveBackend;
}

/**
 * 테스트/QA 전용 저장 backend를 명시적으로 설치/원복한다. (null = 기본 localStorage)
 * @returns 이전 backend — 원복 시 호출자가 그대로 넘기면 된다.
 */
export function setSaveBackend(next) {
  const target = next === undefined ? null : next;
  if (target !== null) {
    if (typeof target !== 'object' || target === null
      || typeof target.getItem !== 'function' || typeof target.setItem !== 'function' || typeof target.removeItem !== 'function') {
      throw new TypeError('setSaveBackend: backend must provide getItem/setItem/removeItem');
    }
  }
  const prev = saveBackend;
  saveBackend = target;
  return prev;
}

function ls() {
  if (saveBackend) return saveBackend; // 명시적 테스트 backend — localStorage 접근 없음
  try {
    const t = '__sw_probe__';
    localStorage.setItem(t, '1');
    localStorage.removeItem(t);
    return localStorage;
  } catch {
    return null;
  }
}

export function save(state) {
  const payload = JSON.stringify(state);
  const store = ls();
  if (!store) { memory = payload; return true; }
  try {
    const prev = store.getItem(SAVE_KEY);
    // 복구한 뒤 첫 저장에서 손상본/TITLE이 정상 백업을 덮지 않게 한다.
    if (playable(prev)) store.setItem(SAVE_KEY + '.bak', prev);
    store.setItem(SAVE_KEY, payload);
    return true;
  } catch {
    return false;
  }
}

function readSlot(key) {
  if (saveBackend) {
    try { return saveBackend.getItem(key); } catch { return null; }
  }
  try { return localStorage.getItem(key); } catch { return null; }
}

const PLAYABLE_PHASES = new Set(['HUB', 'MARKET', 'ROUTE', 'TRANSIT', 'SETTLE', 'COMBAT', 'DUNGEON', 'ENDING']);

function playable(raw) {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw);
    if (!s || s.v !== 1 || !PLAYABLE_PHASES.has(s.phase)) return null;
    return migrate(s);
  } catch {
    return null;
  }
}

export function load() {
  // 각 슬롯을 따로 검사한다. 읽기만 하며 원본과 백업은 변경하지 않는다.
  // 테스트 backend 모드에서는 모듈 공용 memory 폴백(프라이빗 모드용)을 섞지 않는다.
  return playable(readSlot(SAVE_KEY)) || loadBackup() || (saveBackend ? null : playable(memory));
}

export function loadBackup() {
  return playable(readSlot(SAVE_KEY + '.bak'));
}

export function clear() {
  const store = ls();
  if (!saveBackend) memory = null; // 테스트 backend 모드는 공용 memory 폴백을 건드리지 않는다
  if (!store) return;
  store.removeItem(SAVE_KEY);
  store.removeItem(SAVE_KEY + '.bak');
}

export function hasSave() {
  return !!(readSlot(SAVE_KEY) || readSlot(SAVE_KEY + '.bak') || (saveBackend ? false : memory));
}
