// save_and_respawn.js — 《다크 솔트: 꺼져가는 등불의 순례》 1막 기본기 코어: #4 자동 저장·이어하기 · #5 가벼운 사망·부활
// ─────────────────────────────────────────────────────────────────────────────
// · 박지훈 님 확정 규칙(2026-12-25, notes/darksalt-lantern-pilgrimage-plan.md RPG 기본기 4종 「반영」):
//   ④ 자동 저장 · 이어하기 — 퀘스트·강화·레벨업·체크포인트마다 자동 저장(save_envelope_v1 기반) → 재접속 시 「이어하기」
//      · localStorage 안전 래퍼(접근 거부·용량 초과·미지원 → 세션 메모리 폴백, 절대 throw 0)
//      · 버전/체크섬 엔벨로프 { format:'save_envelope_v1', version:1, checksum, payload }
//      · 손상(잘못된 JSON · 체크섬 불일치 · 버전 불일치) → 직전 정상 저장(.bak) 자동 복구 → 없으면 초기화 폴백
//   ⑤ 가벼운 사망 · 부활 — 쓰러지면 최근 모닥불/오두막 체크포인트에서 HP/MP 풀 회복 부활, 장비/유품/골드 손실 0
// ─────────────────────────────────────────────────────────────────────────────
// · 공개 API (본편에서 다음 PR에 1줄로 붙인다):
//     import { createSaveSystem, createRespawnSystem } from './src/act1/save_and_respawn.js';
//     const save = createSaveSystem({ slot: 'auto' });
//     save.autosave('quest', { level: 4, hp: 180, questStage: 2 });   // 퀘스트 달성 순간
//     save.autosave('levelup', payload);  save.autosave('upgrade', payload);
//     const resumed = save.resume();      // → { canResume, payload, savedAt, recovered }
//     const respawn = createRespawnSystem({ initialCheckpoint: 'cabin' });
//     respawn.setCheckpoint('safe_camp_bonfire');                     // 모닥불 도달
//     const player = { hp: 0, maxHp: 240, mp: 12, maxMp: 96, x: 74, z: 2, yaw: 0, gold: 320, equipment: [...], relics: [...] };
//     respawn.die(player);                // 사망 기록
//     const r = respawn.respawn(player);  // → hp 240/240 · mp 96/96 · 체크포인트 좌표 · losses {gold:0, equipment:0, relic:0}
//   헤드리스(Node)에서 전부 동작(결정적 · 난수 0 · 시계는 옵션 now() 로만).
// ─────────────────────────────────────────────────────────────────────────────
// · 제약: 의존성 0(정적 import 0) · THREE 0 · DOM 0 · Math.random 0. 표시 문구는 100% 한글(오류 사유는 영문 코드).
// ─────────────────────────────────────────────────────────────────────────────
export const MODULE_ID = 'act1_save_and_respawn';
export const MODULE_VERSION = '1.0.0';

export const SAVE_FORMAT = 'save_envelope_v1';
export const SAVE_VERSION = 1;
export const DEFAULT_PREFIX = 'darksalt_act1';
export const DEFAULT_SLOT = 'auto';
export const AUTO_SAVE_EVENTS = Object.freeze(['quest', 'upgrade', 'levelup', 'checkpoint', 'zone']);
export const AUTO_SAVE_EVENT_LABELS_KO = Object.freeze({
  quest: '퀘스트', upgrade: '장비 강화', levelup: '레벨업', checkpoint: '모닥불·체크포인트', zone: '지역 이동', manual: '수동 저장'
});

/* ═══════════════════════════════════════════════════════════════════════════
   안전 헬퍼
   ═══════════════════════════════════════════════════════════════════════════ */
const hasOwn = (obj, key) => obj != null && Object.prototype.hasOwnProperty.call(obj, key);
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function isPlainObject(v) { return v != null && typeof v === 'object' && !Array.isArray(v); }

/* ═══════════════════════════════════════════════════════════════════════════
   ① localStorage 안전 래퍼 — 절대 throw 하지 않는다
   ═══════════════════════════════════════════════════════════════════════════ */
/**
 * @param {object|null} [raw] localStorage 호환 객체({getItem,setItem,removeItem}). 생략 시 globalThis.localStorage.
 * @param {object} [options] { memoryFallback=true } — 저장소를 못 쓰면 세션 메모리(Map)로 폴백
 */
export function createSafeStorage(raw, options = {}) {
  const opt = isPlainObject(options) ? options : {};
  const memoryFallback = opt.memoryFallback !== false;
  const memory = new Map();
  let backend = raw;
  if (backend === undefined) {
    try { backend = (typeof globalThis !== 'undefined' && globalThis.localStorage) ? globalThis.localStorage : null; } catch (e) { backend = null; }
  }
  let available = false;
  let reason = null;

  const shaped = !!backend && typeof backend.getItem === 'function' && typeof backend.setItem === 'function' && typeof backend.removeItem === 'function';
  function probeWrite() {
    if (!shaped) { reason = 'no_storage'; return false; }
    try {
      const probe = '__darksalt_save_probe__';
      backend.setItem(probe, '1');
      const got = backend.getItem(probe);
      backend.removeItem(probe);
      available = got === '1';
      reason = available ? null : 'probe_failed';
    } catch (e) {
      available = false;
      reason = 'storage_denied';
    }
    return available;
  }
  // 기본 세션 폴백은 유지한다. 영구 저장이 필요한 경우에는 쓰기가
  // 막혀도 기존 여정을 읽고 공간이 확보되면 같은 세션에서 다시 쓴다.
  const volatile = !probeWrite() && memoryFallback;

  function readItem(key) {
    const k = String(key);
    if (volatile) return { ok: true, value: memory.get(k) ?? null };
    if (shaped) {
      try {
        const value = backend.getItem(k);
        return { ok: true, value: typeof value === 'string' ? value : null };
      } catch (e) { /* 읽기 오류와 실제 빈 슬롯을 구분한다. */ }
    }
    return { ok: false, reason: 'read_failed', value: null };
  }
  return {
    get available() { return available; },
    get volatile() { return volatile; },
    get reason() { return reason; },
    readItem,
    getItem(key) { return readItem(key).value; },
    setItem(key, value) {
      const k = String(key); const str = String(value);
      if (volatile) { memory.set(k, str); return { ok: true, volatile: true }; }
      if (!available && !probeWrite()) return { ok: false, reason };
      try { backend.setItem(k, str); return { ok: true, volatile: false }; }
      catch (e) { return { ok: false, reason: 'write_failed' }; }
    },
    removeItem(key) {
      const k = String(key);
      if (volatile) { memory.delete(k); return { ok: true, volatile: true }; }
      if (!available && !probeWrite()) return { ok: false, reason };
      try { backend.removeItem(k); return { ok: true, volatile: false }; } catch (e) { return { ok: false, reason: 'remove_failed' }; }
    }
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
   ② 체크섬 · 안정 직렬화 · save_envelope_v1 엔벨로프
   ═══════════════════════════════════════════════════════════════════════════ */
/** 키 순서와 무관하게 같은 문자열을 만드는 결정적 JSON(체크섬용). 순환 참조는 throw. */
export function stableStringify(value) {
  const stack = [];
  function walk(v) {
    if (v === null) return 'null';
    const t = typeof v;
    if (t === 'number') return Number.isFinite(v) ? JSON.stringify(v) : 'null';
    if (t === 'string' || t === 'boolean') return JSON.stringify(v);
    if (t === 'bigint') return JSON.stringify(v.toString());
    if (t === 'undefined' || t === 'function' || t === 'symbol') return 'null';
    if (t === 'object') {
      if (stack.indexOf(v) !== -1) throw new Error('cyclic_structure');
      stack.push(v);
      let out;
      if (Array.isArray(v)) {
        out = '[' + v.map((x) => (x === undefined || typeof x === 'function' || typeof x === 'symbol' ? 'null' : walk(x))).join(',') + ']';
      } else {
        const keys = Object.keys(v).filter((k) => v[k] !== undefined && typeof v[k] !== 'function' && typeof v[k] !== 'symbol').sort();
        out = '{' + keys.map((k) => JSON.stringify(k) + ':' + walk(v[k])).join(',') + '}';
      }
      stack.pop();
      return out;
    }
    return 'null';
  }
  return walk(value);
}

/** FNV-1a 32비트 — UTF-16 코드 유닛 단위(결정적 · 라이브러리 0). */
export function fnv1a32(text) {
  const s = String(text);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function computeChecksum(text) {
  const s = String(text);
  return 'fnv1a32:' + fnv1a32(s) + ':' + s.length;
}

/** save_envelope_v1 엔벨로프 생성. */
export function createSaveEnvelope(payload, meta = {}) {
  const m = isPlainObject(meta) ? meta : {};
  const body = stableStringify(payload);
  return {
    format: SAVE_FORMAT,
    version: SAVE_VERSION,
    slot: typeof m.slot === 'string' && m.slot ? m.slot : DEFAULT_SLOT,
    savedAt: finiteOr(Number(m.savedAt), 0),
    reason: typeof m.reason === 'string' && m.reason ? m.reason : 'manual',
    auto: m.auto === true,
    checksum: computeChecksum(body),
    payload
  };
}

/** 엔벨로프 검증 — 형식·버전·페이로드·체크섬. */
export function verifyEnvelope(env) {
  if (!isPlainObject(env)) return { ok: false, reason: 'not_object' };
  if (env.format !== SAVE_FORMAT) return { ok: false, reason: 'bad_format' };
  if (env.version !== SAVE_VERSION) return { ok: false, reason: 'unsupported_version', version: env.version };
  if (!isPlainObject(env.payload)) return { ok: false, reason: 'bad_payload' };
  if (typeof env.checksum !== 'string' || !env.checksum) return { ok: false, reason: 'missing_checksum' };
  let body;
  try { body = stableStringify(env.payload); } catch (e) { return { ok: false, reason: 'cyclic_payload' }; }
  if (computeChecksum(body) !== env.checksum) return { ok: false, reason: 'checksum_mismatch' };
  return { ok: true, reason: null };
}

function normalizeSlot(slot) {
  if (typeof slot !== 'string') return DEFAULT_SLOT;
  const cleaned = slot.trim().replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 24);
  return cleaned || DEFAULT_SLOT;
}

/* ═══════════════════════════════════════════════════════════════════════════
   ③ 자동 저장 · 이어하기 컨트롤러
   ═══════════════════════════════════════════════════════════════════════════ */
/**
 * @param {object} [options] { storage?(raw localStorage 호환), prefix?, slot?, now?(), memoryFallback? }
 */
export function createSaveSystem(options = {}) {
  const opt = isPlainObject(options) ? options : {};
  const prefix = typeof opt.prefix === 'string' && opt.prefix.trim() ? opt.prefix.trim() : DEFAULT_PREFIX;
  const slot = normalizeSlot(opt.slot);
  const storage = createSafeStorage(opt.storage, { memoryFallback: opt.memoryFallback !== false });
  const nowFn = typeof opt.now === 'function' ? opt.now : () => Date.now();
  const mainKey = prefix + '.' + slot + '.' + SAVE_FORMAT;
  const backupKey = mainKey + '.bak';

  let lastSave = null;
  let autoSaveCount = 0;

  function clock() { try { return finiteOr(Number(nowFn()), Date.now()); } catch (e) { return Date.now(); } }

  function parseEnvelope(raw) {
    if (raw == null) return { ok: false, reason: 'missing' };
    let env;
    try { env = JSON.parse(raw); } catch (e) { return { ok: false, reason: 'bad_json' }; }
    const v = verifyEnvelope(env);
    if (!v.ok) return v;
    return { ok: true, envelope: env };
  }

  function loadResult(env, recovered, source, recoveryReason) {
    return {
      ok: true, slot: env.slot, savedAt: env.savedAt, checksum: env.checksum,
      payload: env.payload, reason: env.reason || null, auto: env.auto === true,
      recovered: recovered === true, source, recoveryReason: recoveryReason || null
    };
  }

  /** 저장 — 기존 정상 저장은 .bak 으로 옮겨두고 새 엔벨로프를 쓴다. */
  function save(payload, saveOpts = {}) {
    const so = isPlainObject(saveOpts) ? saveOpts : {};
    if (!isPlainObject(payload)) return { ok: false, reason: 'invalid_payload' };
    let body;
    try { body = stableStringify(payload); } catch (e) { return { ok: false, reason: 'not_serializable' }; }
    let savedAt = so.savedAt !== undefined ? Number(so.savedAt) : clock();
    if (!Number.isFinite(savedAt)) savedAt = clock();
    const reason = typeof so.reason === 'string' && so.reason.trim() ? so.reason.trim() : 'manual';
    const envelope = createSaveEnvelope(payload, { slot, savedAt, reason, auto: so.auto === true });
    const serialized = JSON.stringify(envelope);

    // 직전 정상 저장만 백업으로 승격(손상된 메인으로 정상 백업을 덮지 않는다).
    const prev = storage.readItem(mainKey);
    if (!prev.ok) return { ok: false, reason: prev.reason, volatile: storage.volatile };
    if (prev.value != null && parseEnvelope(prev.value).ok) storage.setItem(backupKey, prev.value);

    const w = storage.setItem(mainKey, serialized);
    if (!w.ok) return { ok: false, reason: w.reason || 'write_failed', storageReason: storage.reason, volatile: storage.volatile };
    lastSave = { savedAt, checksum: envelope.checksum, reason, auto: envelope.auto, bytes: serialized.length, volatile: storage.volatile };
    return {
      ok: true, slot, key: mainKey, savedAt, checksum: envelope.checksum,
      bytes: serialized.length, reason, auto: envelope.auto, volatile: storage.volatile
    };
  }

  /** 불러오기 — 메인 손상 시 백업 복구, 둘 다 불량이면 초기화 폴백 신호(shouldReset:true). */
  function load() {
    const unreadable = { ok: false, reason: 'read_failed', shouldReset: false, payload: null, recovered: false, source: null };
    const primary = storage.readItem(mainKey);
    if (!primary.ok) return unreadable;
    const main = parseEnvelope(primary.value);
    if (main.ok) return loadResult(main.envelope, false, 'main', null);

    const backup = storage.readItem(backupKey);
    if (!backup.ok) return unreadable;
    const bak = parseEnvelope(backup.value);
    if (bak.ok) {
      storage.setItem(mainKey, backup.value); // 정상 백업을 메인으로 복구
      return loadResult(bak.envelope, true, 'backup', main.reason || 'corrupt');
    }
    let reason = main.reason || bak.reason || 'corrupt';
    if (main.reason === 'missing' && bak.reason === 'missing') reason = 'missing';
    else if (main.reason === 'missing') reason = bak.reason || 'corrupt';
    return {
      ok: false, reason, shouldReset: true, payload: null, recovered: false, source: null,
      triedBackup: true, backupReason: bak.reason || null
    };
  }

  /** 이어하기 판정 — 재접속 화면의 「이어하기」 버튼이 그대로 쓴다. */
  function resume() {
    const r = load();
    const freshStart = !r.ok && r.shouldReset === true;
    return Object.assign({ canResume: r.ok, freshStart }, r, { labelKo: r.ok ? '이어하기' : freshStart ? '새로 시작' : '저장 확인 필요' });
  }

  /** 손상 데이터 초기화 폴백 — 메인·백업 모두 제거하고 새 시작. */
  function loadOrReset() {
    const r = load();
    if (r.ok || !r.shouldReset) return r;
    storage.removeItem(mainKey);
    storage.removeItem(backupKey);
    return {
      ok: false, reset: true, freshStart: true, shouldReset: true, reason: r.reason, payload: null,
      recovered: false, source: null
    };
  }

  /** 자동 저장 — 퀘스트·강화·레벨업·체크포인트·지역 이동 순간 호출. */
  function autosave(event, payload) {
    if (typeof event !== 'string' || !event.trim()) return { ok: false, reason: 'invalid_event' };
    const ev = event.trim();
    const r = save(payload, { reason: ev, auto: true });
    if (r.ok) {
      autoSaveCount += 1;
      r.event = ev;
      r.knownEvent = AUTO_SAVE_EVENTS.indexOf(ev) !== -1;
      r.autoSaveCount = autoSaveCount;
      r.labelKo = hasOwn(AUTO_SAVE_EVENT_LABELS_KO, ev) ? AUTO_SAVE_EVENT_LABELS_KO[ev] : ev;
    }
    return r;
  }

  function hasSave() { return load().ok; }
  function clear() {
    const a = storage.removeItem(mainKey);
    const b = storage.removeItem(backupKey);
    lastSave = null;
    return { ok: a.ok || b.ok, removed: [mainKey, backupKey] };
  }

  function getState() {
    const loaded = load();
    return {
      module: MODULE_ID, version: MODULE_VERSION, slot, mainKey, backupKey,
      storageAvailable: storage.available, volatile: storage.volatile, storageReason: storage.reason,
      autoSaveCount, lastSave, hasSave: loaded.ok,
      savedAt: loaded.ok ? loaded.savedAt : null, checksum: loaded.ok ? loaded.checksum : null
    };
  }

  return {
    keys: { main: mainKey, backup: backupKey },
    save, load, resume, loadOrReset, autosave, hasSave, clear, getState,
    get autoSaveCount() { return autoSaveCount; },
    get storage() { return storage; }
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
   ④ 가벼운 사망 · 부활 — 최근 모닥불/오두막 체크포인트 · HP/MP 풀 회복 · 손실 0
   ═══════════════════════════════════════════════════════════════════════════ */
export const CHECKPOINT_KINDS = Object.freeze({ CABIN: 'cabin', BONFIRE: 'bonfire' });

export const DEFAULT_CHECKPOINTS = Object.freeze({
  cabin: Object.freeze({ id: 'cabin', kind: 'cabin', nameKo: '아버지의 오두막', x: -19.3, z: 16.0, yaw: 1.5707963267948966, zone: 'village' }),
  village_bonfire: Object.freeze({ id: 'village_bonfire', kind: 'bonfire', nameKo: '마을 광장 모닥불', x: 0.0, z: 4.2, yaw: 3.141592653589793, zone: 'village' }),
  safe_camp_bonfire: Object.freeze({ id: 'safe_camp_bonfire', kind: 'bonfire', nameKo: '모닥불 야영지 · 등불 안전지대', x: 68.6, z: -1.4, yaw: 2.0707963267948966, zone: 'east_field' })
});
export const DEFAULT_CHECKPOINT_IDS = Object.freeze(['cabin', 'village_bonfire', 'safe_camp_bonfire']);

export const RESPAWN_RULES = Object.freeze({ restoreHpPct: 100, restoreMpPct: 100, equipmentLoss: 0, relicLoss: 0, goldLoss: 0 });

function copyCheckpoint(cp) { return { id: cp.id, kind: cp.kind, nameKo: cp.nameKo, x: cp.x, z: cp.z, yaw: cp.yaw, zone: cp.zone }; }

function normalizeCheckpoint(cp) {
  if (!isPlainObject(cp)) return { ok: false, reason: 'invalid_checkpoint' };
  const id = typeof cp.id === 'string' ? cp.id.trim() : '';
  if (!id) return { ok: false, reason: 'missing_id' };
  const kind = cp.kind === 'cabin' ? 'cabin' : cp.kind === 'bonfire' ? 'bonfire' : null;
  if (!kind) return { ok: false, reason: 'invalid_kind' };
  const x = Number(cp.x), z = Number(cp.z);
  if (!Number.isFinite(x) || !Number.isFinite(z)) return { ok: false, reason: 'invalid_position' };
  const yaw = Number.isFinite(Number(cp.yaw)) ? Number(cp.yaw) : 0;
  const nameKo = typeof cp.nameKo === 'string' && cp.nameKo.trim() ? cp.nameKo.trim() : (kind === 'cabin' ? '오두막' : '모닥불');
  const zone = typeof cp.zone === 'string' && cp.zone.trim() ? cp.zone.trim() : 'village';
  return { ok: true, value: { id, kind, nameKo, x, z, yaw, zone } };
}

function validatePlayer(player) {
  if (!player || typeof player !== 'object') return { ok: false, reason: 'invalid_player' };
  const maxHp = Number(player.maxHp);
  if (!Number.isFinite(maxHp) || maxHp <= 0) return { ok: false, reason: 'invalid_max_hp' };
  if (player.hp !== undefined && !Number.isFinite(Number(player.hp))) return { ok: false, reason: 'invalid_hp' };
  return { ok: true };
}

function tokenOf(v) {
  if (v == null) return '';
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (typeof v === 'object') {
    if (typeof v.id === 'string' || typeof v.id === 'number') return String(v.id);
    if (typeof v.key === 'string') return v.key;
    if (typeof v.name === 'string') return v.name;
    try { return stableStringify(v); } catch (e) { return '[object]'; }
  }
  return String(v);
}

function listTokens(value) {
  if (value == null) return [];
  if (Array.isArray(value)) return value.filter((v) => v != null).map(tokenOf);
  if (typeof value === 'object') {
    return Object.keys(value).filter((k) => value[k] != null && value[k] !== false).map((k) => k + ':' + tokenOf(value[k])).sort();
  }
  return [tokenOf(value)];
}

function countLost(before, after) {
  const counts = new Map();
  for (let i = 0; i < after.length; i++) counts.set(after[i], (counts.get(after[i]) || 0) + 1);
  let lost = 0;
  for (let i = 0; i < before.length; i++) {
    const c = counts.get(before[i]) || 0;
    if (c > 0) counts.set(before[i], c - 1);
    else lost += 1;
  }
  return lost;
}

/** 장비 · 유품(heirlooms) · 골드의 현재 보유 스냅샷(손실 0 비교용). */
export function snapshotValuables(player) {
  const p = isPlainObject(player) ? player : {};
  const gold = Math.max(0, finiteOr(Number(p.gold), 0));
  const equipment = listTokens(p.equipment);
  const relics = listTokens(p.relics).concat(listTokens(p.heirlooms)).concat(listTokens(p.relicItems));
  return { gold, equipment, relics };
}

/** 사망 전/후 보유품 비교 — 잃은 장비·유품·골드 개수(정상 부활이면 전부 0). */
export function verifyNoLoss(beforeSnap, afterSnap) {
  const b = beforeSnap && typeof beforeSnap === 'object' ? beforeSnap : {};
  const a = afterSnap && typeof afterSnap === 'object' ? afterSnap : {};
  const goldLost = Math.max(0, finiteOr(Number(b.gold), 0) - finiteOr(Number(a.gold), 0));
  const equipmentLost = countLost(Array.isArray(b.equipment) ? b.equipment : [], Array.isArray(a.equipment) ? a.equipment : []);
  const relicLost = countLost(Array.isArray(b.relics) ? b.relics : [], Array.isArray(a.relics) ? a.relics : []);
  return { ok: goldLost === 0 && equipmentLost === 0 && relicLost === 0, goldLost, equipmentLost, relicLost };
}

/**
 * @param {object} [options] { checkpoints?, initialCheckpoint?, onDeath?, onRespawn?, onCheckpoint? }
 */
export function createRespawnSystem(options = {}) {
  const opt = isPlainObject(options) ? options : {};
  const checkpoints = new Map();

  function registerCheckpoint(cp) {
    const n = normalizeCheckpoint(cp);
    if (!n.ok) return { ok: false, reason: n.reason };
    checkpoints.set(n.value.id, n.value);
    return { ok: true, checkpoint: copyCheckpoint(n.value) };
  }

  for (let i = 0; i < DEFAULT_CHECKPOINT_IDS.length; i++) registerCheckpoint(DEFAULT_CHECKPOINTS[DEFAULT_CHECKPOINT_IDS[i]]);
  if (Array.isArray(opt.checkpoints)) {
    for (let i = 0; i < opt.checkpoints.length; i++) registerCheckpoint(opt.checkpoints[i]);
  }

  let activeId = checkpoints.has('cabin') ? 'cabin' : (checkpoints.size ? checkpoints.keys().next().value : null);
  if (typeof opt.initialCheckpoint === 'string' && checkpoints.has(opt.initialCheckpoint)) activeId = opt.initialCheckpoint;

  let pending = null;
  let deathCount = 0;
  let respawnCount = 0;
  let checkpointSetCount = 0;

  function emit(name, payload) {
    const fn = opt['on' + name];
    if (typeof fn === 'function') { try { fn(payload); } catch (e) { /* 사용자 훅 오류는 부활을 막지 않는다 */ } }
  }

  function getCheckpoint(id) { return checkpoints.get(id) || null; }
  function listCheckpoints() { return Array.from(checkpoints.values()).map(copyCheckpoint); }
  function getActiveCheckpoint() { return activeId ? copyCheckpoint(checkpoints.get(activeId)) : null; }

  /** 체크포인트 도달 — 최근 모닥불/오두막을 기억한다. */
  function setCheckpoint(id) {
    if (typeof id !== 'string' || !checkpoints.has(id)) return { ok: false, reason: 'unknown_checkpoint', id: id == null ? null : String(id) };
    activeId = id;
    checkpointSetCount += 1;
    const cp = copyCheckpoint(checkpoints.get(id));
    emit('Checkpoint', { checkpoint: cp, count: checkpointSetCount });
    return { ok: true, checkpoint: cp, count: checkpointSetCount };
  }

  /** 모닥불에서 휴식 — 체크포인트 등록 + (플레이어를 넘기면) HP/MP 풀 회복. */
  function restAtBonfire(id, player) {
    const cp = checkpoints.get(id);
    if (!cp) return { ok: false, reason: 'unknown_checkpoint', id: id == null ? null : String(id) };
    if (cp.kind !== 'bonfire') return { ok: false, reason: 'not_bonfire', id };
    const set = setCheckpoint(id);
    let healed = null;
    if (player !== undefined && player !== null) {
      const h = healFull(player);
      if (!h.ok) return { ok: false, reason: h.reason };
      healed = h;
    }
    return { ok: true, checkpoint: set.checkpoint, healed };
  }

  function healFull(player) {
    const check = validatePlayer(player);
    if (!check.ok) return { ok: false, reason: check.reason };
    player.hp = Number(player.maxHp);
    const hasMp = Number.isFinite(Number(player.maxMp));
    if (hasMp) player.mp = Number(player.maxMp);
    return { ok: true, hp: player.hp, mp: hasMp ? player.mp : (Number.isFinite(Number(player.mp)) ? Number(player.mp) : null) };
  }

  /** 쓰러짐 기록 — 부활 계획만 만들고 플레이어 객체는 건드리지 않는다(손실 0). */
  function die(player, context = {}) {
    const check = validatePlayer(player);
    if (!check.ok) return { ok: false, reason: check.reason };
    const cp = checkpoints.get(activeId);
    if (!cp) return { ok: false, reason: 'no_checkpoint' };
    deathCount += 1;
    const plan = {
      died: true, deathCount, checkpoint: copyCheckpoint(cp),
      at: { x: finiteOr(Number(player.x), null), z: finiteOr(Number(player.z), null) },
      restore: { hpPct: RESPAWN_RULES.restoreHpPct, mpPct: RESPAWN_RULES.restoreMpPct },
      penalty: { equipmentLost: 0, relicLost: 0, goldLost: 0 }
    };
    pending = plan;
    emit('Death', plan);
    return Object.assign({ ok: true }, plan, { context: isPlainObject(context) ? context : {} });
  }

  /** 부활 — 최근 모닥불/오두막 좌표로 복귀 · HP/MP 풀 회복 · 장비/유품/골드 손실 0. */
  function respawn(player, respawnOpts = {}) {
    if (!pending) return { ok: false, reason: 'not_dead' };
    const check = validatePlayer(player);
    if (!check.ok) return { ok: false, reason: check.reason };
    const ro = isPlainObject(respawnOpts) ? respawnOpts : {};
    const cp = checkpoints.get(activeId);
    if (!cp) return { ok: false, reason: 'no_checkpoint' };

    const before = snapshotValuables(player);
    const maxHp = Number(player.maxHp);
    const hasMp = Number.isFinite(Number(player.maxMp));

    player.hp = maxHp;
    if (hasMp) player.mp = Number(player.maxMp);
    player.x = cp.x;
    player.z = cp.z;
    player.yaw = cp.yaw;
    if (hasOwn(player, 'dead')) player.dead = false;
    if (hasOwn(player, 'isDead')) player.isDead = false;

    const after = snapshotValuables(player);
    const losses = verifyNoLoss(before, after);

    pending = null;
    respawnCount += 1;
    const result = {
      ok: true, respawned: true, checkpoint: copyCheckpoint(cp),
      hp: player.hp, mp: hasMp ? player.mp : null, maxHp, maxMp: hasMp ? Number(player.maxMp) : null,
      position: { x: cp.x, z: cp.z, yaw: cp.yaw },
      losses, deathCount, respawnCount, reason: typeof ro.reason === 'string' ? ro.reason : null
    };
    emit('Respawn', result);
    return result;
  }

  function serialize() { return { checkpointId: activeId, deathCount, respawnCount }; }

  function restore(state) {
    const s = isPlainObject(state) ? state : null;
    if (!s) return { ok: false, reason: 'invalid_state' };
    if (typeof s.checkpointId === 'string' && checkpoints.has(s.checkpointId)) activeId = s.checkpointId;
    if (Number.isInteger(s.deathCount) && s.deathCount >= 0) deathCount = s.deathCount;
    if (Number.isInteger(s.respawnCount) && s.respawnCount >= 0) respawnCount = s.respawnCount;
    return { ok: true, checkpoint: getActiveCheckpoint(), deathCount, respawnCount };
  }

  function getState() {
    return {
      module: MODULE_ID, version: MODULE_VERSION,
      activeCheckpoint: getActiveCheckpoint(),
      checkpoints: listCheckpoints(),
      pendingDeath: pending ? { died: true, checkpoint: copyCheckpoint(checkpoints.get(activeId)), deathCount } : null,
      deathCount, respawnCount, checkpointSetCount,
      rules: RESPAWN_RULES, losses: { equipmentLost: 0, relicLost: 0, goldLost: 0 }
    };
  }

  return {
    registerCheckpoint, getCheckpoint, listCheckpoints, getActiveCheckpoint,
    setCheckpoint, restAtBonfire, healFull,
    die, respawn, hasPendingDeath: () => !!pending,
    serialize, restore, getState
  };
}

export default createSaveSystem;
