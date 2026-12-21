// KKK1: 저장 손상·버전 불일치·NaN 잔액 자동 복구 및 백업 슬롯 순수 로직.
// 본편 통합/실제 저장·복원/실기기는 미검증. 숫자는 테스트 가설.
export const VERIFICATION_LEVELS = Object.freeze({ module: 'node-qa', integration: 'unverified', device: 'unverified' });
export const CURRENT_SAVE_VERSION = '4.8';
export const SUPPORTED_SAVE_VERSIONS = Object.freeze(['4.5', '4.6', '4.7', '4.8']);
export const SAVE_MAX_CHARS = 100000;
export const LEDGER_MAX = 1000;
export const BACKUP_SLOTS = Object.freeze(['primary', 'backup1', 'backup2']);
const CLASSES = new Set(['warrior', 'mage', 'rogue', 'ranger']);
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// descriptor 스냅샷: 접근자(getter)는 실행하지 않고 거부, sparse/순환 거부.
function snap(v, depth = 0, seen = new Set()) {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'number') return v; // NaN/Infinity는 검사 단계에서 판정
  if (typeof v !== 'object' || depth > 12 || seen.has(v)) throw new Error('shape');
  seen.add(v);
  let out;
  if (Array.isArray(v)) {
    out = [];
    for (let i = 0; i < v.length; i++) {
      const d = Object.getOwnPropertyDescriptor(v, i);
      if (!d || !('value' in d)) throw new Error('sparse/accessor');
      out.push(snap(d.value, depth + 1, seen));
    }
  } else {
    out = {};
    for (const k of Object.keys(v)) {
      if (BAD_KEYS.has(k)) throw new Error('proto-key');
      const d = Object.getOwnPropertyDescriptor(v, k);
      if (!d || !('value' in d)) throw new Error('accessor');
      out[k] = snap(d.value, depth + 1, seen);
    }
  }
  seen.delete(v);
  return out;
}
const isSafeNonNeg = (n) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;

export function computeChecksum(save) {
  let s;
  try { s = snap(save); } catch { return null; }
  if (!s || typeof s !== 'object' || Array.isArray(s)) return null;
  const copy = { ...s }; delete copy.checksum;
  const text = JSON.stringify(copy, Object.keys(copy).sort());
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

function parseInput(input) {
  if (typeof input === 'string') {
    if (input.length > SAVE_MAX_CHARS) return { error: 'too-large' };
    try { return { value: snap(JSON.parse(input)) }; } catch { return { error: 'parse' }; }
  }
  try {
    const v = snap(input);
    if (JSON.stringify(v)?.length > SAVE_MAX_CHARS) return { error: 'too-large' };
    return { value: v };
  } catch { return { error: 'shape' }; }
}

export function inspectSave(input) {
  const { value: s, error } = parseInput(input);
  if (error) return { ok: false, usable: false, issues: [error], save: null };
  if (!s || typeof s !== 'object' || Array.isArray(s)) return { ok: false, usable: false, issues: ['not-object'], save: null };
  const issues = [];
  if (!SUPPORTED_SAVE_VERSIONS.includes(s.version)) issues.push('version-unsupported');
  if (!s.player || typeof s.player !== 'object' || Array.isArray(s.player)) issues.push('player-missing');
  else {
    const cls = s.player.classId ?? s.player.class;
    if (cls === 'archer') issues.push('class-alias-archer');
    else if (!CLASSES.has(cls)) issues.push('class-unknown');
    if (!isSafeNonNeg(s.player.level) || s.player.level < 1 || s.player.level > 100) issues.push('level-invalid');
  }
  for (const f of ['silver', 'xp']) {
    if (typeof s[f] !== 'number' || Number.isNaN(s[f])) issues.push(`${f}-nan`);
    else if (!Number.isFinite(s[f])) issues.push(`${f}-infinite`);
    else if (!isSafeNonNeg(s[f])) issues.push(`${f}-invalid`);
  }
  for (const f of ['records', 'claimedReceiptIds']) {
    if (s[f] !== undefined && (!Array.isArray(s[f]) || s[f].length > LEDGER_MAX || s[f].some((x) => typeof x !== 'string'))) issues.push(`${f}-invalid`);
  }
  if (s.checksum !== undefined && s.checksum !== computeChecksum(s)) issues.push('checksum-mismatch');
  const fatal = issues.some((i) => ['version-unsupported', 'player-missing', 'class-unknown', 'level-invalid', 'records-invalid', 'claimedReceiptIds-invalid', 'checksum-mismatch'].includes(i));
  return { ok: issues.length === 0, usable: !fatal, issues, save: s };
}

// 손상 필드만 백업 값(없으면 0)으로 복구. 복구본은 체크섬 재발급.
export function planRecovery(input) {
  let req;
  try { req = snap(input); } catch { return { ok: false, reason: 'shape', save: null }; }
  if (!req || typeof req !== 'object' || Array.isArray(req)) return { ok: false, reason: 'shape', save: null };
  const primary = inspectSave(req.primary);
  const backup = req.backup !== undefined ? inspectSave(req.backup) : null;
  if (primary.ok && primary.save.version === CURRENT_SAVE_VERSION) return { ok: true, source: 'primary', repaired: [], save: primary.save };
  if (primary.usable) {
    const save = { ...primary.save, player: { ...primary.save.player } };
    const repaired = [];
    for (const f of ['silver', 'xp']) {
      if (!isSafeNonNeg(save[f])) {
        save[f] = backup?.usable && isSafeNonNeg(backup.save[f]) ? backup.save[f] : 0;
        repaired.push(f);
      }
    }
    if (save.player.classId === 'archer' || save.player.class === 'archer') {
      save.player.classId = 'ranger'; delete save.player.class; repaired.push('classId');
    }
    if (save.version !== CURRENT_SAVE_VERSION) { save.needsMigration = true; repaired.push('needsMigration'); }
    save.checksum = computeChecksum(save);
    const check = inspectSave(save);
    if (!check.usable) return { ok: false, reason: 'repair-failed', issues: check.issues, save: null };
    return { ok: true, source: 'primary-repaired', repaired, issues: primary.issues, save };
  }
  if (backup?.usable) {
    const r = planRecovery({ primary: backup.save });
    if (r.ok) return { ...r, source: 'backup', issues: primary.issues };
  }
  // 양쪽 모두 못 쓰면 새 게임을 만들지 않고 실패(fail-closed): 원본 보존이 본편 책임.
  return { ok: false, reason: 'unrecoverable', issues: primary.issues, save: null, preserveOriginals: true };
}

// 백업 회전: 유효한 새 저장만 primary 승격, 기존은 한 칸씩 밀림. 손상본은 회전 금지.
export function planBackupRotation(input) {
  let req;
  try { req = snap(input); } catch { return { ok: false, reason: 'shape' }; }
  if (!req || typeof req !== 'object' || Array.isArray(req)) return { ok: false, reason: 'shape' };
  const next = inspectSave(req.newSave);
  if (!next.ok) return { ok: false, reason: 'new-save-invalid', issues: next.issues };
  const slots = req.slots && typeof req.slots === 'object' && !Array.isArray(req.slots) ? req.slots : {};
  const keep = (v) => (v !== undefined && inspectSave(v).usable ? inspectSave(v).save : null);
  return {
    ok: true,
    slots: { primary: next.save, backup1: keep(slots.primary), backup2: keep(slots.backup1) },
    dropped: slots.backup2 !== undefined ? 'backup2' : null,
    atomicWrite: 'write-temp-then-rename-all-slots',
  };
}
