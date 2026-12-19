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
    // 복구한 뒤 첫 저장에서 손상본/TITLE이 정상 백업을 덮지 않게 한다.
    if (playable(prev)) store.setItem(SAVE_KEY + '.bak', prev);
    store.setItem(SAVE_KEY, payload);
    return true;
  } catch {
    return false;
  }
}

function readSlot(key) {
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
  return playable(readSlot(SAVE_KEY)) || loadBackup() || playable(memory);
}

export function loadBackup() {
  return playable(readSlot(SAVE_KEY + '.bak'));
}

export function clear() {
  const store = ls();
  memory = null;
  if (!store) return;
  store.removeItem(SAVE_KEY);
  store.removeItem(SAVE_KEY + '.bak');
}

export function hasSave() {
  return !!(readSlot(SAVE_KEY) || readSlot(SAVE_KEY + '.bak') || memory);
}
