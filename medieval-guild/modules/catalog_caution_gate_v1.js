// catalog_caution_gate_v1.js — pure logic, verified/applied=false
// Decides whether catalog assets may auto-place in a scene.
// normal: allowed. caution: only with explicit allowlist entry (reason + normal fallback).
// blocked/unknown: never. Host wiring/render/device are separate (CHOCO scope).
export const VERSION = '1.0.0';
const STATUSES = new Set(['normal', 'caution', 'blocked']);
const ID_RE = /^[a-z0-9][a-z0-9_-]{0,127}$/;

function isPlain(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
  const p = Object.getPrototypeOf(o);
  return p === Object.prototype || p === null;
}
function bad(msg) { return { ok: false, error: msg, decisions: [], digest: null }; }

export function evaluateCatalogGate(input) {
  if (!isPlain(input)) return bad('input_not_plain_object');
  for (const k of Object.keys(input)) {
    if (!['assets', 'allowlist'].includes(k)) return bad('unknown_field:' + k);
  }
  const { assets, allowlist = [] } = input;
  if (!Array.isArray(assets) || assets.length === 0) return bad('assets_empty');
  if (assets.length > 1024) return bad('assets_over_cap');
  if (!Array.isArray(allowlist) || allowlist.length > 256) return bad('allowlist_invalid');

  const allow = new Map();
  for (const a of allowlist) {
    if (!isPlain(a)) return bad('allowlist_entry_invalid');
    for (const k of Object.keys(a)) if (!['id', 'reason', 'fallbackId'].includes(k)) return bad('allowlist_unknown_field:' + k);
    if (typeof a.id !== 'string' || !ID_RE.test(a.id)) return bad('allowlist_id_invalid');
    if (typeof a.reason !== 'string' || a.reason.trim().length < 4 || a.reason.length > 200) return bad('allowlist_reason_invalid');
    if (typeof a.fallbackId !== 'string' || !ID_RE.test(a.fallbackId) || a.fallbackId === a.id) return bad('allowlist_fallback_invalid');
    if (allow.has(a.id)) return bad('allowlist_duplicate:' + a.id);
    allow.set(a.id, a);
  }

  const byId = new Map();
  for (const a of assets) {
    if (!isPlain(a)) return bad('asset_invalid');
    for (const k of Object.keys(a)) if (!['id', 'status'].includes(k)) return bad('asset_unknown_field:' + k);
    if (typeof a.id !== 'string' || !ID_RE.test(a.id)) return bad('asset_id_invalid');
    if (!STATUSES.has(a.status)) return bad('asset_status_unknown:' + a.id);
    if (byId.has(a.id)) return bad('asset_duplicate:' + a.id);
    byId.set(a.id, a.status);
  }
  // Allowlist may only name caution assets, with a normal fallback present in catalog.
  for (const [id, a] of allow) {
    if (byId.get(id) !== 'caution') return bad('allowlist_not_caution:' + id);
    if (byId.get(a.fallbackId) !== 'normal') return bad('fallback_not_normal:' + id);
  }

  const decisions = [...byId.entries()].sort(([x], [y]) => x < y ? -1 : 1).map(([id, status]) => {
    if (status === 'normal') return { id, status, place: true, via: 'normal' };
    if (status === 'blocked') return { id, status, place: false, via: 'blocked' };
    const a = allow.get(id);
    return a
      ? { id, status, place: true, via: 'caution_allowlisted', fallbackId: a.fallbackId }
      : { id, status, place: false, via: 'caution_quarantined' };
  });
  let h = 2166136261;
  const s = decisions.map(d => `${d.id}|${d.status}|${d.place ? 1 : 0}|${d.via}|${d.fallbackId || ''}`).join('\n');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return {
    ok: true, version: VERSION, verified: false, applied: false,
    decisions,
    summary: {
      total: decisions.length,
      place: decisions.filter(d => d.place).length,
      quarantined: decisions.filter(d => d.via === 'caution_quarantined').length,
      blocked: decisions.filter(d => d.via === 'blocked').length,
    },
    digest: h.toString(16).padStart(8, '0'),
  };
}
