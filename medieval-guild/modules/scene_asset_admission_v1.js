// scene_asset_admission_v1.js — pure logic, verified/applied=false
// Binds the three asset stages into one fail-closed scene admission decision:
//   catalog caution gate (#1022) -> prop placement clearance (#1021)
//   -> asset load contract (#1016), all for the same scene generation.
// A stage result from another catalog, another generation, or with a
// quarantined/blocked asset placed or loaded never admits the scene.
// Host wiring/render/device are separate (CHOCO scope); DOT review pending
// on each stage module, so this contract only binds their digests/ID sets.
export const VERSION = '1.0.0';
const ID_RE = /^[a-z0-9][a-z0-9_-]{0,127}$/;
const DIGEST_RE = /^[0-9a-f]{8,64}$/;
const MAX_IDS = 1024;

function bad(msg) { return { ok: false, admit: false, error: msg, digest: null }; }

// Snapshot a plain data object through own descriptors: getters, symbols,
// non-enumerable and inherited fields are rejected, never invoked.
function snap(o, allowed) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  let proto, descs;
  try { proto = Object.getPrototypeOf(o); descs = Object.getOwnPropertyDescriptors(o); }
  catch { return null; }
  if (proto !== Object.prototype && proto !== null) return null;
  const out = {};
  for (const k of Reflect.ownKeys(descs)) {
    if (typeof k !== 'string' || !allowed.includes(k)) return null;
    const d = descs[k];
    if (!d.enumerable || !('value' in d)) return null;
    out[k] = d.value;
  }
  return out;
}

function idSet(v, { allowEmpty = false } = {}) {
  if (!Array.isArray(v) || v.length > MAX_IDS) return null;
  if (!allowEmpty && v.length === 0) return null;
  const s = new Set();
  for (const id of v) {
    if (typeof id !== 'string' || !ID_RE.test(id) || s.has(id)) return null;
    s.add(id);
  }
  return s;
}

function stage(v, fields) {
  const s = snap(v, fields);
  if (!s) return null;
  if (typeof s.digest !== 'string' || !DIGEST_RE.test(s.digest)) return null;
  if (typeof s.catalogDigest !== 'string' || !DIGEST_RE.test(s.catalogDigest)) return null;
  if (!Number.isSafeInteger(s.generation) || s.generation < 1) return null;
  return s;
}

export function evaluateSceneAssetAdmission(input) {
  const top = snap(input, ['sceneId', 'generation', 'catalogDigest', 'caution', 'placement', 'load']);
  if (!top) return bad('input_invalid');
  const { sceneId, generation, catalogDigest } = top;
  if (typeof sceneId !== 'string' || !ID_RE.test(sceneId)) return bad('scene_id_invalid');
  if (!Number.isSafeInteger(generation) || generation < 1) return bad('generation_invalid');
  if (typeof catalogDigest !== 'string' || !DIGEST_RE.test(catalogDigest)) return bad('catalog_digest_invalid');

  const caution = stage(top.caution, ['digest', 'catalogDigest', 'generation', 'placeIds', 'quarantinedIds', 'blockedIds']);
  const placement = stage(top.placement, ['digest', 'catalogDigest', 'generation', 'placedIds', 'violationCount']);
  const load = stage(top.load, ['digest', 'catalogDigest', 'generation', 'requiredIds', 'optionalIds']);
  if (!caution) return bad('caution_stage_invalid');
  if (!placement) return bad('placement_stage_invalid');
  if (!load) return bad('load_stage_invalid');

  // Every stage must describe this catalog at this scene generation.
  for (const [name, s] of [['caution', caution], ['placement', placement], ['load', load]]) {
    if (s.catalogDigest !== catalogDigest) return bad(name + '_catalog_mismatch');
    if (s.generation !== generation) return bad(name + '_generation_mismatch');
  }

  const place = idSet(caution.placeIds);
  const quarantined = idSet(caution.quarantinedIds, { allowEmpty: true });
  const blocked = idSet(caution.blockedIds, { allowEmpty: true });
  const placed = idSet(placement.placedIds);
  const required = idSet(load.requiredIds);
  const optional = idSet(load.optionalIds, { allowEmpty: true });
  if (!place) return bad('place_ids_invalid');
  if (!quarantined || !blocked) return bad('quarantine_ids_invalid');
  if (!placed) return bad('placed_ids_invalid');
  if (!required || !optional) return bad('load_ids_invalid');
  if (!Number.isSafeInteger(placement.violationCount) || placement.violationCount !== 0) {
    return bad('placement_violations_present');
  }

  // Caution verdicts are disjoint; nothing quarantined/blocked may be
  // placed or loaded, and placement may only place gate-approved assets.
  for (const id of quarantined) if (place.has(id) || blocked.has(id)) return bad('caution_verdict_overlap:' + id);
  for (const id of blocked) if (place.has(id)) return bad('caution_verdict_overlap:' + id);
  for (const id of placed) {
    if (quarantined.has(id) || blocked.has(id)) return bad('quarantined_placed:' + id);
    if (!place.has(id)) return bad('placed_not_gate_approved:' + id);
  }
  // Load plan accounts for exactly what is placed: every required asset is
  // placed, required/optional are disjoint, and no placed asset is left
  // unloaded (it would render without the load contract's fallback rules).
  for (const id of required) {
    if (optional.has(id)) return bad('load_required_optional_overlap:' + id);
    if (!placed.has(id)) return bad('required_not_placed:' + id);
  }
  for (const id of optional) if (!placed.has(id)) return bad('optional_not_placed:' + id);
  for (const id of placed) if (!required.has(id) && !optional.has(id)) return bad('placed_not_in_load_plan:' + id);

  const admittedIds = [...placed].sort();
  let h = 2166136261;
  const s = [sceneId, generation, catalogDigest, caution.digest, placement.digest, load.digest,
    admittedIds.join(','), [...required].sort().join(',')].join('\n');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return {
    ok: true, admit: true, version: VERSION, verified: false, applied: false,
    sceneId, generation, admittedIds,
    summary: {
      placed: placed.size, required: required.size, optional: optional.size,
      quarantined: quarantined.size, blocked: blocked.size,
      gateApprovedNotPlaced: place.size - placed.size,
    },
    digest: h.toString(16).padStart(8, '0'),
  };
}
