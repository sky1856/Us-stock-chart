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

function ls() {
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
    if (prev) store.setItem(SAVE_KEY + '.bak', prev);
    store.setItem(SAVE_KEY, payload);
    return true;
  } catch {
    return false;
  }
}

export function load() {
  const store = ls();
  const raw = store ? store.getItem(SAVE_KEY) || store.getItem(SAVE_KEY + '.bak') : memory;
  if (!raw) return null;
  try {
    const s = JSON.parse(raw);
    if (!s || s.v !== 1 || !s.phase) return null;
    return migrate(s); // 구세이브(state.rpg 없음 · state.rpg.guild 없음) 호환 마이그레이션
  } catch {
    return null;
  }
}

export function loadBackup() {
  const store = ls();
  const raw = store ? store.getItem(SAVE_KEY + '.bak') : null;
  if (!raw) return null;
  try {
    const s = JSON.parse(raw);
    return s && s.v === 1 ? migrate(s) : null;
  } catch { return null; }
}

export function clear() {
  const store = ls();
  memory = null;
  if (!store) return;
  store.removeItem(SAVE_KEY);
  store.removeItem(SAVE_KEY + '.bak');
}

export function hasSave() {
  return !!(ls() ? ls().getItem(SAVE_KEY) : memory);
}
