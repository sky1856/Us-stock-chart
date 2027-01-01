// catalog_caution_gate_v1.js — pure logic, verified/applied=false
// Decides whether catalog assets may auto-place in a scene.
// normal: allowed. caution: only with explicit allowlist entry (reason + normal fallback).
// blocked/unknown: never. Host wiring/render/device are separate (CHOCO scope).
//
// v1.1.0 (DOT HOLD 8282980779): every field is read exactly once from its own
// data descriptor (accessor/getter fields are rejected, never invoked), arrays
// are snapshotted by index (custom iterators/extra props/holes rejected), any
// hostile throw (getter/Proxy trap) is contained as ok:false, the allowlist
// reason is bound into the decision and digest, and the result is frozen.
export const VERSION = '1.1.0';
const STATUSES = new Set(['normal', 'caution', 'blocked']);
const ID_RE = /^[a-z0-9][a-z0-9_-]{0,127}$/;
const CONTROL_RE = /[\u0000-\u001f\u007f]/;

function bad(msg) {
  return Object.freeze({ ok: false, error: msg, decisions: Object.freeze([]), digest: null });
}

// Snapshot a plain object's own enumerable data fields exactly once.
// Returns Map<key, value> or null. Accessors are rejected without invoking
// them; symbol keys and non-enumerable fields are rejected, not ignored.
function snapshotPlain(o, allowed, required) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const proto = Object.getPrototypeOf(o);
  if (proto !== Object.prototype && proto !== null) return null;
  const descs = Object.getOwnPropertyDescriptors(o);
  const out = new Map();
  for (const key of Reflect.ownKeys(descs)) {
    if (typeof key !== 'string' || !allowed.includes(key)) return null;
    const d = descs[key];
    if (!('value' in d) || d.enumerable !== true) return null;
    out.set(key, d.value);
  }
  for (const key of required) if (!out.has(key)) return null;
  return out;
}

// Snapshot a dense plain Array by index descriptor, never via its iterator.
// Custom iterators, extra/symbol props, holes and accessor elements reject.
function snapshotArray(arr, cap) {
  if (!Array.isArray(arr) || Object.getPrototypeOf(arr) !== Array.prototype) return null;
  const descs = Object.getOwnPropertyDescriptors(arr);
  const lenDesc = descs.length;
  if (!lenDesc || !('value' in lenDesc)) return null;
  const len = lenDesc.value;
  if (!Number.isInteger(len) || len < 0 || len > cap) return null;
  const keys = Reflect.ownKeys(descs);
  if (keys.length !== len + 1) return null; // indices + length, nothing else
  const out = new Array(len);
  for (let i = 0; i < len; i++) {
    const d = descs[String(i)];
    if (!d || !('value' in d) || d.enumerable !== true) return null;
    out[i] = d.value;
  }
  return out;
}

export function evaluateCatalogGate(input) {
  try {
    return evaluate(input);
  } catch {
    // Hostile getter/Proxy trap etc.: contain, never leak the thrown value.
    return bad('input_unreadable');
  }
}

function evaluate(input) {
  const top = snapshotPlain(input, ['assets', 'allowlist'], ['assets']);
  if (!top) return bad('input_invalid');
  const assets = snapshotArray(top.get('assets'), 1024);
  if (!assets || assets.length === 0) return bad('assets_invalid');
  const allowlist = top.has('allowlist') ? snapshotArray(top.get('allowlist'), 256) : [];
  if (!allowlist) return bad('allowlist_invalid');

  const allow = new Map();
  for (const entry of allowlist) {
    const a = snapshotPlain(entry, ['id', 'reason', 'fallbackId'], ['id', 'reason', 'fallbackId']);
    if (!a) return bad('allowlist_entry_invalid');
    const id = a.get('id');
    const reasonRaw = a.get('reason');
    const fallbackId = a.get('fallbackId');
    if (typeof id !== 'string' || !ID_RE.test(id)) return bad('allowlist_id_invalid');
    if (typeof reasonRaw !== 'string' || CONTROL_RE.test(reasonRaw)) return bad('allowlist_reason_invalid');
    const reason = reasonRaw.trim();
    if (reason.length < 4 || reason.length > 200) return bad('allowlist_reason_invalid');
    if (typeof fallbackId !== 'string' || !ID_RE.test(fallbackId) || fallbackId === id) {
      return bad('allowlist_fallback_invalid');
    }
    if (allow.has(id)) return bad('allowlist_duplicate:' + id);
    allow.set(id, { reason, fallbackId });
  }

  const byId = new Map();
  for (const entry of assets) {
    const a = snapshotPlain(entry, ['id', 'status'], ['id', 'status']);
    if (!a) return bad('asset_invalid');
    const id = a.get('id');
    const status = a.get('status');
    if (typeof id !== 'string' || !ID_RE.test(id)) return bad('asset_id_invalid');
    if (!STATUSES.has(status)) return bad('asset_status_unknown:' + id);
    if (byId.has(id)) return bad('asset_duplicate:' + id);
    byId.set(id, status);
  }
  // Allowlist may only name caution assets, with a normal fallback present in catalog.
  for (const [id, a] of allow) {
    if (byId.get(id) !== 'caution') return bad('allowlist_not_caution:' + id);
    if (byId.get(a.fallbackId) !== 'normal') return bad('fallback_not_normal:' + id);
  }

  const decisions = [...byId.entries()]
    .sort(([x], [y]) => (x < y ? -1 : 1))
    .map(([id, status]) => {
      if (status === 'normal') return { id, status, place: true, via: 'normal' };
      if (status === 'blocked') return { id, status, place: false, via: 'blocked' };
      const a = allow.get(id);
      return a
        ? { id, status, place: true, via: 'caution_allowlisted', fallbackId: a.fallbackId, reason: a.reason }
        : { id, status, place: false, via: 'caution_quarantined' };
    });
  for (const d of decisions) Object.freeze(d);
  Object.freeze(decisions);

  // Length-prefixed fields so no field content can alias another decision set;
  // the allowlist reason is part of the bound record.
  const field = (v) => `${String(v).length}:${v}`;
  const s = decisions
    .map((d) => [d.id, d.status, d.place ? 1 : 0, d.via, d.fallbackId || '', d.reason || ''].map(field).join('|'))
    .join('\n');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return Object.freeze({
    ok: true,
    version: VERSION,
    verified: false,
    applied: false,
    decisions,
    summary: Object.freeze({
      total: decisions.length,
      place: decisions.filter((d) => d.place).length,
      quarantined: decisions.filter((d) => d.via === 'caution_quarantined').length,
      blocked: decisions.filter((d) => d.via === 'blocked').length,
    }),
    digest: h.toString(16).padStart(8, '0'),
  });
}
