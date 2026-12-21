// EEE7: v4.5~v4.7 세이브 -> v4.8 (14슬롯 + 퀘스트 스키마) 무손실 이관 순수 로직.
// 순수 ES module. DOM/Math.random 없음. 오염 입력은 descriptor 스냅샷으로 fail-closed.
// 숫자는 테스트 가설이며 본편 통합·실제 저장/복원은 미검증이다.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'main-game-integration-unverified',
  device: 'real-device-unverified',
});

export const SOURCE_VERSIONS = Object.freeze(['4.5', '4.6', '4.7']);
export const TARGET_VERSION = '4.8';
export const SAVE_MAX_CHARS = 100000;
export const LEDGER_MAX = 1000;

export const SLOTS_14 = Object.freeze([
  'face', 'hair', 'helm', 'chest', 'shoulderL', 'shoulderR',
  'gauntletL', 'gauntletR', 'belt', 'greaveL', 'greaveR',
  'cape', 'weaponR', 'offhandL',
]);

// 구버전 단일 슬롯 -> v4.8 슬롯. 좌우 쌍은 왼쪽에 넣고 오른쪽은 비운다(보고에 명시).
export const LEGACY_SLOT_MAP = Object.freeze({
  head: 'helm', helm: 'helm', face: 'face', hair: 'hair',
  body: 'chest', chest: 'chest', armor: 'chest',
  shoulder: 'shoulderL', shoulders: 'shoulderL',
  gloves: 'gauntletL', gauntlet: 'gauntletL',
  belt: 'belt', boots: 'greaveL', greave: 'greaveL', greaves: 'greaveL',
  cape: 'cape', cloak: 'cape',
  weapon: 'weaponR', mainHand: 'weaponR',
  shield: 'offhandL', offhand: 'offhandL', subHand: 'offhandL',
});

export const CLASSES = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
export const CLASS_ALIASES = Object.freeze({ archer: 'ranger' });
export const QUEST_STATES = Object.freeze(['locked', 'available', 'active', 'completed', 'claimed']);
export const BOSS_ALIAS_MAP = Object.freeze({ azgorath: 'blood_lord' });

const KNOWN_TOP_KEYS = new Set([
  'version', 'saveVersion', 'player', 'silver', 'xp', 'level',
  'equipment', 'equipped', 'inventory', 'quests', 'questProgress',
  'completedQuests', 'records', 'claimedReceiptIds', 'preserved', 'migratedFrom',
]);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_:.\-]{0,127}$/;

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
}

// descriptor 전용 깊은 스냅샷. getter는 호출하지 않고 거부, sparse/순환/거대 수치 거부.
export function snapshot(value, depth = 0, seen = new Set()) {
  if (depth > 12) return { ok: false, reason: 'too-deep' };
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return { ok: true, value };
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER) {
      return { ok: false, reason: 'bad-number' };
    }
    return { ok: true, value };
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) return { ok: false, reason: 'cycle' };
    seen.add(value);
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, String(i));
      if (!d || !('value' in d)) { seen.delete(value); return { ok: false, reason: 'sparse-or-accessor' }; }
      const s = snapshot(d.value, depth + 1, seen);
      if (!s.ok) { seen.delete(value); return s; }
      out.push(s.value);
    }
    seen.delete(value);
    return { ok: true, value: out };
  }
  if (isPlainObject(value)) {
    if (seen.has(value)) return { ok: false, reason: 'cycle' };
    seen.add(value);
    const out = {};
    for (const key of Object.getOwnPropertyNames(value)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        seen.delete(value); return { ok: false, reason: 'prototype-key' };
      }
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !('value' in d)) { seen.delete(value); return { ok: false, reason: 'accessor' }; }
      const s = snapshot(d.value, depth + 1, seen);
      if (!s.ok) { seen.delete(value); return s; }
      out[key] = s.value;
    }
    seen.delete(value);
    return { ok: true, value: out };
  }
  return { ok: false, reason: 'bad-type' };
}

function nonNegInt(v) { return Number.isSafeInteger(v) && v >= 0; }
function fail(reason) { return { ok: false, reason, migrated: null }; }

function normalizeRecords(records, report) {
  if (records === undefined) return { ok: true, value: [] };
  if (!Array.isArray(records) || records.length > LEDGER_MAX) return { ok: false, reason: 'records-shape' };
  const out = [];
  const seenSet = new Set();
  for (const r of records) {
    if (typeof r !== 'string' || !ID_RE.test(r)) return { ok: false, reason: 'record-id' };
    let rec = r;
    const m = /^boss_defeat:([A-Za-z0-9_]+)$/.exec(r);
    if (m && BOSS_ALIAS_MAP[m[1]]) {
      rec = `boss_defeat:${BOSS_ALIAS_MAP[m[1]]}`;
      report.normalizedRecords.push({ from: r, to: rec });
    }
    if (seenSet.has(rec)) { report.dedupedRecords.push(rec); continue; }
    seenSet.add(rec);
    out.push(rec);
  }
  return { ok: true, value: out };
}

function normalizeReceipts(receipts) {
  if (receipts === undefined) return { ok: true, value: [] };
  if (!Array.isArray(receipts) || receipts.length > LEDGER_MAX) return { ok: false, reason: 'receipts-shape' };
  const seenSet = new Set();
  for (const r of receipts) {
    if (typeof r !== 'string' || !ID_RE.test(r)) return { ok: false, reason: 'receipt-id' };
    if (seenSet.has(r)) return { ok: false, reason: 'receipt-duplicate' };
    seenSet.add(r);
  }
  return { ok: true, value: [...receipts] };
}

function preserveEquipmentValue(report, preferredKey, item, source) {
  const bag = report.preservedEquipment;
  const candidates = [preferredKey, `${source}:${preferredKey}`];
  for (const key of candidates) {
    if (!(key in bag)) { bag[key] = item; return key; }
    if (bag[key] === item) return key;
  }
  let n = 2;
  while (`${source}:${preferredKey}:${n}` in bag
      && bag[`${source}:${preferredKey}:${n}`] !== item) n++;
  const key = `${source}:${preferredKey}:${n}`;
  bag[key] = item;
  return key;
}

function migrateEquipment(sources, report) {
  const equipment = {};
  for (const slot of SLOTS_14) equipment[slot] = null;
  const entries = [];
  const aliasRank = new Map(Object.keys(LEGACY_SLOT_MAP).map((key, i) => [key, i]));

  sources.forEach(({ name: source, value: rawEquip }, sourceRank) => {
    if (rawEquip === undefined || rawEquip === null) return;
    if (!isPlainObject(rawEquip)) entries.push({ error: 'equipment-shape' });
    else {
      for (const [key, item] of Object.entries(rawEquip)) {
        if (item !== null && (typeof item !== 'string' || !ID_RE.test(item))) {
          entries.push({ error: 'equipment-item' });
          continue;
        }
        const canonical = SLOTS_14.includes(key);
        const target = canonical ? key : LEGACY_SLOT_MAP[key];
        entries.push({
          source, sourceRank, key, item, target,
          // 입력 객체의 키 순서와 무관하게 정본 v4.8 슬롯이 구 별칭보다 우선한다.
          // 같은 등급에서는 equipment가 equipped보다, 그다음은 별칭 표 순서가 우선한다.
          rank: [canonical ? 0 : 1, sourceRank, aliasRank.get(key) ?? Number.MAX_SAFE_INTEGER],
        });
      }
    }
  });
  const bad = entries.find((entry) => entry.error);
  if (bad) return { ok: false, reason: bad.error };

  entries.sort((a, b) => a.rank[0] - b.rank[0]
    || a.rank[1] - b.rank[1] || a.rank[2] - b.rank[2]);
  for (const { source, key, item, target } of entries) {
    if (!target) {
      // 알 수 없는 슬롯은 버리지 않고 preserved로 보존(무손실).
      preserveEquipmentValue(report, key, item, source);
      continue;
    }
    if (item === null) continue;
    if (equipment[target] !== null) {
      if (equipment[target] !== item) {
        // 충돌한 값도 출처를 구분해 보존한다. 같은 키가 양쪽 필드에 있어도 덮지 않는다.
        preserveEquipmentValue(report, key, item, source);
        report.warnings.push(`slot-conflict:${source}.${key}->${target}`);
      }
      continue;
    }
    equipment[target] = item;
    if (key !== target) report.mappedSlots.push({ from: key, to: target, item, source });
  }
  return { ok: true, value: equipment };
}

function migrateQuests(save, report) {
  const byId = new Map();
  const add = (id, state, progress, target, extra) => {
    if (typeof id !== 'string' || !ID_RE.test(id)) return 'quest-id';
    if (!QUEST_STATES.includes(state)) return 'quest-state';
    if (!nonNegInt(progress) || !nonNegInt(target)) return 'quest-progress';
    if (target > 0 && progress > target && state !== 'completed' && state !== 'claimed') {
      return 'quest-progress-over';
    }
    const prev = byId.get(id);
    if (prev) {
      // 더 진행된 상태를 유지하고 나머지는 preserved로 보존.
      const rank = (s) => QUEST_STATES.indexOf(s);
      const keep = rank(state) > rank(prev.state) ? { id, state, progress, target, ...extra } : prev;
      const drop = keep === prev ? { id, state, progress, target, ...extra } : prev;
      report.preservedQuests.push(drop);
      byId.set(id, keep);
      return null;
    }
    byId.set(id, { id, state, progress, target, ...extra });
    return null;
  };

  if (save.quests !== undefined) {
    if (!Array.isArray(save.quests) || save.quests.length > LEDGER_MAX) return { ok: false, reason: 'quests-shape' };
    for (const q of save.quests) {
      if (!isPlainObject(q)) return { ok: false, reason: 'quest-shape' };
      const { id, state, progress = 0, target = 0, ...extra } = q;
      const err = add(id, state ?? 'available', progress, target, extra);
      if (err) return { ok: false, reason: err };
    }
  }
  if (save.questProgress !== undefined) {
    if (!isPlainObject(save.questProgress)) return { ok: false, reason: 'quest-progress-shape' };
    for (const [id, v] of Object.entries(save.questProgress)) {
      if (!isPlainObject(v)) return { ok: false, reason: 'quest-progress-entry' };
      const { done, claimed, progress = 0, target = 0, state, ...extra } = v;
      const st = state ?? (claimed ? 'claimed' : done ? 'completed' : progress > 0 ? 'active' : 'available');
      const err = add(id, st, progress, target, extra);
      if (err) return { ok: false, reason: err };
    }
  }
  if (save.completedQuests !== undefined) {
    if (!Array.isArray(save.completedQuests)) return { ok: false, reason: 'completed-quests-shape' };
    for (const id of save.completedQuests) {
      const err = add(id, 'completed', 0, 0, {});
      if (err) return { ok: false, reason: err };
    }
  }
  return { ok: true, value: [...byId.values()] };
}

export function validateSaveV48(save) {
  const snap = snapshot(save);
  if (!snap.ok) return { ok: false, reason: snap.reason };
  const s = snap.value;
  if (!isPlainObject(s)) return { ok: false, reason: 'save-shape' };
  if (s.version !== TARGET_VERSION) return { ok: false, reason: 'version' };
  if (!isPlainObject(s.player) || !CLASSES.includes(s.player.classId)) return { ok: false, reason: 'player' };
  if (!nonNegInt(s.silver) || !nonNegInt(s.xp) || !nonNegInt(s.level) || s.level < 1) {
    return { ok: false, reason: 'wallet' };
  }
  if (!isPlainObject(s.equipment)) return { ok: false, reason: 'equipment-shape' };
  for (const slot of SLOTS_14) {
    if (!(slot in s.equipment)) return { ok: false, reason: `slot-missing:${slot}` };
    const item = s.equipment[slot];
    if (item !== null && (typeof item !== 'string' || !ID_RE.test(item))) {
      return { ok: false, reason: 'equipment-item' };
    }
  }
  for (const key of Object.keys(s.equipment)) {
    if (!SLOTS_14.includes(key)) return { ok: false, reason: `slot-unknown:${key}` };
  }
  if (!Array.isArray(s.quests)) return { ok: false, reason: 'quests-shape' };
  const qids = new Set();
  for (const q of s.quests) {
    if (!isPlainObject(q) || typeof q.id !== 'string' || !QUEST_STATES.includes(q.state)) {
      return { ok: false, reason: 'quest-shape' };
    }
    if (qids.has(q.id)) return { ok: false, reason: 'quest-duplicate' };
    qids.add(q.id);
  }
  if (!Array.isArray(s.inventory) || !Array.isArray(s.records) || !Array.isArray(s.claimedReceiptIds)) {
    return { ok: false, reason: 'ledgers-shape' };
  }
  if (JSON.stringify(s).length > SAVE_MAX_CHARS) return { ok: false, reason: 'save-too-large' };
  return { ok: true, reason: null };
}

// 이관 계획. 입력은 변경하지 않는다. 성공 시 migrated는 validateSaveV48을 통과하고
// serialize 가능한 크기여야 한다(저장 가능 상태만 ok:true).
export function planMigration(input) {
  const snap = snapshot(input);
  if (!snap.ok) return fail(snap.reason);
  const save = snap.value;
  if (!isPlainObject(save)) return fail('save-shape');

  const fromVersion = save.version ?? save.saveVersion;
  if (fromVersion === TARGET_VERSION) {
    const v = validateSaveV48(save);
    if (!v.ok) return fail(v.reason);
    return {
      ok: true, alreadyCurrent: true, migrated: save,
      report: { fromVersion, toVersion: TARGET_VERSION, mappedSlots: [], preservedKeys: [], warnings: [] },
      atomicSave: { required: true, note: '이관 결과와 원본 백업을 한 트랜잭션으로 저장' },
    };
  }
  if (!SOURCE_VERSIONS.includes(fromVersion)) return fail('unsupported-version');

  if (!isPlainObject(save.player)) return fail('player');
  let classId = save.player.classId ?? save.player.class;
  if (CLASS_ALIASES[classId]) classId = CLASS_ALIASES[classId];
  if (!CLASSES.includes(classId)) return fail('class-unknown');
  if (!nonNegInt(save.silver ?? 0) || !nonNegInt(save.xp ?? 0)) return fail('wallet');
  const level = save.level ?? save.player.level ?? 1;
  if (!nonNegInt(level) || level < 1 || level > 999) return fail('level');

  const inventory = save.inventory ?? [];
  if (!Array.isArray(inventory) || inventory.length > LEDGER_MAX) return fail('inventory-shape');
  const invIds = new Set();
  for (const item of inventory) {
    const id = typeof item === 'string' ? item : (isPlainObject(item) ? item.uid ?? item.id : null);
    if (typeof id !== 'string' || !ID_RE.test(id)) return fail('inventory-item');
    if (invIds.has(id)) return fail('inventory-duplicate');
    invIds.add(id);
  }

  const report = {
    fromVersion, toVersion: TARGET_VERSION,
    mappedSlots: [], preservedKeys: [], preservedEquipment: {},
    preservedQuests: [], normalizedRecords: [], dedupedRecords: [], warnings: [],
  };

  // equipment와 equipped가 함께 있으면 어느 한쪽을 버리지 않고 병합한다.
  const equip = migrateEquipment([
    { name: 'equipment', value: save.equipment },
    { name: 'equipped', value: save.equipped },
  ], report);
  if (!equip.ok) return fail(equip.reason);
  const quests = migrateQuests(save, report);
  if (!quests.ok) return fail(quests.reason);
  const records = normalizeRecords(save.records, report);
  if (!records.ok) return fail(records.reason);
  const receipts = normalizeReceipts(save.claimedReceiptIds);
  if (!receipts.ok) return fail(receipts.reason);

  // 알 수 없는 최상위 키는 preserved에 그대로 보존(무손실).
  const preserved = isPlainObject(save.preserved) ? { ...save.preserved } : {};
  for (const [key, value] of Object.entries(save)) {
    if (!KNOWN_TOP_KEYS.has(key)) {
      preserved[key] = value;
      report.preservedKeys.push(key);
    }
  }
  if (Object.keys(report.preservedEquipment).length > 0) {
    if (preserved.equipment === undefined) {
      preserved.equipment = report.preservedEquipment;
    } else if (isPlainObject(preserved.equipment)) {
      // 기존 preserved.equipment를 덮지 않고 충돌 키만 출처를 붙여 병합한다.
      const merged = { ...preserved.equipment };
      for (const [key, item] of Object.entries(report.preservedEquipment)) {
        if (!(key in merged) || merged[key] === item) merged[key] = item;
        else {
          let n = 1;
          while (`migration:${key}:${n}` in merged
              && merged[`migration:${key}:${n}`] !== item) n++;
          merged[`migration:${key}:${n}`] = item;
        }
      }
      preserved.equipment = merged;
    } else {
      let n = 1;
      while (`equipment:migration:${n}` in preserved) n++;
      preserved[`equipment:migration:${n}`] = report.preservedEquipment;
    }
  }
  if (report.preservedQuests.length > 0) preserved.quests = report.preservedQuests;
  const { class: _legacyClass, level: _legacyLevel, ...playerRest } = save.player;

  const migrated = {
    version: TARGET_VERSION,
    migratedFrom: fromVersion,
    player: { ...playerRest, classId },
    silver: save.silver ?? 0,
    xp: save.xp ?? 0,
    level,
    equipment: equip.value,
    inventory,
    quests: quests.value,
    records: records.value,
    claimedReceiptIds: receipts.value,
    preserved,
  };

  const v = validateSaveV48(migrated);
  if (!v.ok) return fail(v.reason);
  // 무손실 대조: 지갑·인벤토리 개수가 원본과 같아야 한다.
  if (migrated.silver !== (save.silver ?? 0) || migrated.xp !== (save.xp ?? 0)
      || migrated.inventory.length !== inventory.length) {
    return fail('lossy-migration');
  }
  return {
    ok: true, alreadyCurrent: false, migrated, report,
    atomicSave: { required: true, note: '이관 결과와 원본 백업을 한 트랜잭션으로 저장, 실패 시 원본 유지' },
  };
}

export function serializeSave(save) {
  const v = validateSaveV48(save);
  if (!v.ok) return null;
  const text = JSON.stringify(save);
  return text.length > SAVE_MAX_CHARS ? null : text;
}
