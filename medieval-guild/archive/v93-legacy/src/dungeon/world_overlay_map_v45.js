// SS3 — Act I world overlay map (minimap expansion) v4.5, pure data/resolver.
// Tapping the minimap expands to a full map showing the player position and
// heading plus remaining mob packs, elites, boss, chests and portals, all
// projected to normalized [0,1] map coordinates. Numbers are test
// hypotheses until integrated and verified on a real device.
// No DOM, no Math.random. All public entry points fail closed on polluted
// input (throwing getters, sparse arrays, prototype keys, huge numbers).

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-data-only',
  integration: 'not-integrated',
  render: 'unverified',
  device: 'unverified',
  balance: 'test-hypothesis',
});

// World space: x east+, z south+ (so north is -z). Map space: u east+,
// v south+ (screen-down), both normalized to [0,1] over WORLD_BOUNDS.
export const WORLD_BOUNDS = Object.freeze({ minX: -600, maxX: 600, minZ: -600, maxZ: 600 });

export const ZONE_IDS = Object.freeze([
  'arden_town', 'arden_outskirts', 'blood_wilds', 'cursed_forest', 'hell_wasteland',
]);
// Zone rectangles must tile inside WORLD_BOUNDS without overlap.
export const ZONE_RECTS = Object.freeze([
  Object.freeze({ zoneId: 'arden_town', minX: -600, maxX: 600, minZ: 300, maxZ: 600 }),
  Object.freeze({ zoneId: 'arden_outskirts', minX: -600, maxX: 600, minZ: 0, maxZ: 300 }),
  Object.freeze({ zoneId: 'blood_wilds', minX: -600, maxX: -150, minZ: -300, maxZ: 0 }),
  Object.freeze({ zoneId: 'cursed_forest', minX: -150, maxX: 600, minZ: -300, maxZ: 0 }),
  Object.freeze({ zoneId: 'hell_wasteland', minX: -600, maxX: 600, minZ: -600, maxZ: -300 }),
]);

export const MARKER_TYPES = Object.freeze(['mob_pack', 'elite', 'boss', 'chest', 'portal']);
// Per-type lifecycle states. Only `visibleStates` are drawn on the overlay:
// cleared packs/elites/boss and opened chests disappear ("remaining" only);
// a locked portal stays visible but dimmed so the goal is still readable.
export const MARKER_STATES = Object.freeze({
  mob_pack: Object.freeze(['remaining', 'cleared']),
  elite: Object.freeze(['remaining', 'cleared']),
  boss: Object.freeze(['remaining', 'cleared']),
  chest: Object.freeze(['unopened', 'opened']),
  portal: Object.freeze(['locked', 'open']),
});
export const MARKER_STYLES = Object.freeze({
  mob_pack: Object.freeze({ icon: 'pack_dot', color: '#c0392b', priority: 10, visibleStates: Object.freeze(['remaining']) }),
  elite: Object.freeze({ icon: 'elite_star', color: '#e67e22', priority: 30, visibleStates: Object.freeze(['remaining']) }),
  boss: Object.freeze({ icon: 'boss_skull', color: '#8e44ad', priority: 40, visibleStates: Object.freeze(['remaining']) }),
  chest: Object.freeze({ icon: 'chest_box', color: '#f1c40f', priority: 20, visibleStates: Object.freeze(['unopened']) }),
  portal: Object.freeze({ icon: 'portal_ring', color: '#3498db', priority: 25, visibleStates: Object.freeze(['locked', 'open']) }),
});
// Act I boss is a single registered id (shared with QQ3/RR1 completion).
export const ACT1_BOSS_ID = 'blood_lord';

export const OVERLAY_STATES = Object.freeze(['minimap', 'expanded']);
export const OVERLAY_ACTIONS = Object.freeze(['tap_minimap', 'tap_close', 'tap_outside', 'pan', 'zoom']);
// State machine: minimap --tap_minimap--> expanded --tap_close/tap_outside-->
// minimap. Pan/zoom are only meaningful while expanded (self-transition).
// Every other (state, action) pair is rejected, never silently ignored.
export const OVERLAY_TRANSITIONS = Object.freeze([
  Object.freeze({ from: 'minimap', action: 'tap_minimap', to: 'expanded' }),
  Object.freeze({ from: 'expanded', action: 'tap_close', to: 'minimap' }),
  Object.freeze({ from: 'expanded', action: 'tap_outside', to: 'minimap' }),
  Object.freeze({ from: 'expanded', action: 'pan', to: 'expanded' }),
  Object.freeze({ from: 'expanded', action: 'zoom', to: 'expanded' }),
]);

export const OVERLAY_CAPS = Object.freeze({
  coordAbsMax: 10000,     // beyond this a coordinate is forged, not clamped
  markersMax: 200,
  mobPackCountMax: 50,    // remaining count shown on a pack marker
  zoomMin: 1,
  zoomMax: 4,
});

const ZONE_SET = new Set(ZONE_IDS);
const TYPE_SET = new Set(MARKER_TYPES);
const STATE_SET = new Set(OVERLAY_STATES);
const ACTION_SET = new Set(OVERLAY_ACTIONS);
const ID_RE = /^[a-z][a-z0-9_]{2,63}$/;
const COLOR_RE = /^#[0-9a-f]{6}$/;

// --- descriptor-only snapshot: never invokes getters -----------------------
function snapshot(value, depth = 0) {
  if (depth > 8) return { ok: false };
  if (value === null || typeof value !== 'object') return { ok: true, value };
  if (Array.isArray(value)) {
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, String(i));
      if (!d || !('value' in d)) return { ok: false }; // hole or accessor
      const s = snapshot(d.value, depth + 1);
      if (!s.ok) return s;
      out.push(s.value);
    }
    return { ok: true, value: out };
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return { ok: false };
  const out = {};
  for (const key of Object.keys(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !('value' in d)) return { ok: false };
    const s = snapshot(d.value, depth + 1);
    if (!s.ok) return s;
    out[key] = s.value;
  }
  return { ok: true, value: out };
}

const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round6 = (v) => Math.round(v * 1e6) / 1e6;

// Validate the static catalog itself (zone tiling, styles, transitions), so
// a data edit that breaks the spec fails QA instead of shipping silently.
export function validateCatalog() {
  const errors = [];
  const seenZones = new Set();
  for (const r of ZONE_RECTS) {
    if (!ZONE_SET.has(r.zoneId)) errors.push(`zone:unregistered:${String(r.zoneId)}`);
    if (seenZones.has(r.zoneId)) errors.push(`zone:duplicate:${r.zoneId}`);
    seenZones.add(r.zoneId);
    if (!(r.minX < r.maxX && r.minZ < r.maxZ)) errors.push(`zone:degenerate:${r.zoneId}`);
    if (r.minX < WORLD_BOUNDS.minX || r.maxX > WORLD_BOUNDS.maxX ||
        r.minZ < WORLD_BOUNDS.minZ || r.maxZ > WORLD_BOUNDS.maxZ) {
      errors.push(`zone:outside-bounds:${r.zoneId}`);
    }
  }
  for (const z of ZONE_IDS) if (!seenZones.has(z)) errors.push(`zone:missing-rect:${z}`);
  for (let i = 0; i < ZONE_RECTS.length; i++) {
    for (let j = i + 1; j < ZONE_RECTS.length; j++) {
      const a = ZONE_RECTS[i]; const b = ZONE_RECTS[j];
      const overlap = a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ;
      if (overlap) errors.push(`zone:overlap:${a.zoneId}/${b.zoneId}`);
    }
  }
  const priorities = new Set();
  for (const t of MARKER_TYPES) {
    const s = MARKER_STYLES[t];
    if (!s || typeof s.icon !== 'string' || !ID_RE.test(s.icon)) errors.push(`style:icon:${t}`);
    if (!s || !COLOR_RE.test(s.color)) errors.push(`style:color:${t}`);
    if (!s || !isInt(s.priority, 1, 100)) errors.push(`style:priority:${t}`);
    else if (priorities.has(s.priority)) errors.push(`style:priority-duplicate:${t}`);
    else priorities.add(s.priority);
    const states = MARKER_STATES[t] || [];
    for (const vs of (s ? s.visibleStates : [])) {
      if (!states.includes(vs)) errors.push(`style:visible-state:${t}:${String(vs)}`);
    }
    if (!s || s.visibleStates.length < 1) errors.push(`style:no-visible-state:${t}`);
  }
  const seenTrans = new Set();
  for (const tr of OVERLAY_TRANSITIONS) {
    if (!STATE_SET.has(tr.from) || !STATE_SET.has(tr.to)) errors.push('transition:state');
    if (!ACTION_SET.has(tr.action)) errors.push('transition:action');
    const key = `${tr.from}:${tr.action}`;
    if (seenTrans.has(key)) errors.push(`transition:duplicate:${key}`);
    seenTrans.add(key);
  }
  return { ok: errors.length === 0, errors };
}

// Project one world point to normalized map coordinates. Coordinates inside
// the forgery cap but outside the world are clamped to the edge and flagged,
// so an off-map entity pins to the border instead of vanishing or wrapping.
export function projectPoint(point) {
  const snap = snapshot(point);
  if (!snap.ok || !snap.value || typeof snap.value !== 'object' || Array.isArray(snap.value)) {
    return { ok: false, errors: ['point:not-plain-object'] };
  }
  const { x, z } = snap.value;
  if (!isNum(x, -OVERLAY_CAPS.coordAbsMax, OVERLAY_CAPS.coordAbsMax)) return { ok: false, errors: ['point:x'] };
  if (!isNum(z, -OVERLAY_CAPS.coordAbsMax, OVERLAY_CAPS.coordAbsMax)) return { ok: false, errors: ['point:z'] };
  const cx = clamp(x, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX);
  const cz = clamp(z, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ);
  return {
    ok: true,
    u: round6((cx - WORLD_BOUNDS.minX) / (WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX)),
    v: round6((cz - WORLD_BOUNDS.minZ) / (WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ)),
    clamped: cx !== x || cz !== z,
  };
}

// Which zone contains a world point (edges belong to the zone whose rect
// includes them; shared borders resolve to the first matching rect).
export function zoneAt(point) {
  const snap = snapshot(point);
  if (!snap.ok || !snap.value || typeof snap.value !== 'object' || Array.isArray(snap.value)) {
    return { ok: false, errors: ['point:not-plain-object'] };
  }
  const { x, z } = snap.value;
  if (!isNum(x, -OVERLAY_CAPS.coordAbsMax, OVERLAY_CAPS.coordAbsMax)) return { ok: false, errors: ['point:x'] };
  if (!isNum(z, -OVERLAY_CAPS.coordAbsMax, OVERLAY_CAPS.coordAbsMax)) return { ok: false, errors: ['point:z'] };
  const rect = ZONE_RECTS.find((r) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ);
  return { ok: true, zoneId: rect ? rect.zoneId : null };
}

// Overlay open/close state machine. Unknown state/action or an unlisted
// pair fails closed; the caller keeps its current state on ok:false.
export function transitionOverlay(input) {
  const snap = snapshot(input);
  if (!snap.ok || !snap.value || typeof snap.value !== 'object' || Array.isArray(snap.value)) {
    return { ok: false, errors: ['input:not-plain-object'] };
  }
  const { state, action } = snap.value;
  const errors = [];
  if (!STATE_SET.has(state)) errors.push('state:unregistered');
  if (!ACTION_SET.has(action)) errors.push('action:unregistered');
  if (errors.length) return { ok: false, errors };
  const tr = OVERLAY_TRANSITIONS.find((t) => t.from === state && t.action === action);
  if (!tr) return { ok: false, errors: [`transition:illegal:${state}:${action}`] };
  return { ok: true, from: state, action, to: tr.to };
}

function validateMarker(raw, errors) {
  const m = raw;
  if (!m || typeof m !== 'object' || Array.isArray(m)) { errors.push('marker:not-object'); return null; }
  if (typeof m.id !== 'string' || !ID_RE.test(m.id)) { errors.push('marker:id'); return null; }
  if (!TYPE_SET.has(m.type)) errors.push(`${m.id}:unregistered-type:${String(m.type)}`);
  else if (!MARKER_STATES[m.type].includes(m.state)) errors.push(`${m.id}:unregistered-state:${String(m.state)}`);
  if (!ZONE_SET.has(m.zoneId)) errors.push(`${m.id}:unregistered-zone:${String(m.zoneId)}`);
  if (!isNum(m.x, -OVERLAY_CAPS.coordAbsMax, OVERLAY_CAPS.coordAbsMax)) errors.push(`${m.id}:x`);
  if (!isNum(m.z, -OVERLAY_CAPS.coordAbsMax, OVERLAY_CAPS.coordAbsMax)) errors.push(`${m.id}:z`);
  // Declared zone must agree with the coordinates, so a marker cannot claim
  // one zone while projecting into another.
  if (ZONE_SET.has(m.zoneId) &&
      isNum(m.x, -OVERLAY_CAPS.coordAbsMax, OVERLAY_CAPS.coordAbsMax) &&
      isNum(m.z, -OVERLAY_CAPS.coordAbsMax, OVERLAY_CAPS.coordAbsMax)) {
    const rect = ZONE_RECTS.find((r) => r.zoneId === m.zoneId);
    if (m.x < rect.minX || m.x > rect.maxX || m.z < rect.minZ || m.z > rect.maxZ) {
      errors.push(`${m.id}:outside-declared-zone`);
    }
  }
  if (m.type === 'mob_pack') {
    if (!isInt(m.remainingCount, 0, OVERLAY_CAPS.mobPackCountMax)) errors.push(`${m.id}:remainingCount`);
    else if (m.state === 'remaining' && m.remainingCount < 1) errors.push(`${m.id}:remaining-empty`);
    else if (m.state === 'cleared' && m.remainingCount !== 0) errors.push(`${m.id}:cleared-nonempty`);
  }
  if (m.type === 'boss' && m.entityId !== ACT1_BOSS_ID) errors.push(`${m.id}:boss-entity`);
  return m;
}

// Resolve everything the expanded overlay draws for one frame of state:
// player arrow (position + normalized heading), visible markers sorted by
// draw priority (boss on top), remaining counts, and the pan/zoom viewport
// clamped so it never scrolls past the world edge.
export function resolveOverlay(input) {
  const snap = snapshot(input);
  if (!snap.ok || !snap.value || typeof snap.value !== 'object' || Array.isArray(snap.value)) {
    return { ok: false, errors: ['input:not-plain-object'] };
  }
  const { state, player, markers, viewport } = snap.value;
  const errors = [];
  if (!STATE_SET.has(state)) errors.push('state:unregistered');

  if (!player || typeof player !== 'object' || Array.isArray(player)) errors.push('player:not-object');
  else {
    if (!isNum(player.x, -OVERLAY_CAPS.coordAbsMax, OVERLAY_CAPS.coordAbsMax)) errors.push('player:x');
    if (!isNum(player.z, -OVERLAY_CAPS.coordAbsMax, OVERLAY_CAPS.coordAbsMax)) errors.push('player:z');
    // Heading: degrees clockwise from north; any finite value is accepted
    // and normalized, but non-finite/huge values are forged input.
    if (!isNum(player.headingDeg, -36000, 36000)) errors.push('player:headingDeg');
  }

  if (!Array.isArray(markers)) errors.push('markers:not-array');
  else if (markers.length > OVERLAY_CAPS.markersMax) errors.push('markers:too-many');

  let zoom = 1; let centerU = 0.5; let centerV = 0.5;
  if (viewport !== undefined) {
    if (!viewport || typeof viewport !== 'object' || Array.isArray(viewport)) errors.push('viewport:not-object');
    else {
      if (!isNum(viewport.zoom, OVERLAY_CAPS.zoomMin, OVERLAY_CAPS.zoomMax)) errors.push('viewport:zoom');
      else zoom = viewport.zoom;
      if (!isNum(viewport.centerU, -1, 2)) errors.push('viewport:centerU');
      else centerU = viewport.centerU;
      if (!isNum(viewport.centerV, -1, 2)) errors.push('viewport:centerV');
      else centerV = viewport.centerV;
    }
  }
  // Pan/zoom only exists while expanded; a minimap frame carrying a zoomed
  // viewport is inconsistent state, not something to silently normalize.
  if (state === 'minimap' && viewport !== undefined &&
      (zoom !== 1 || centerU !== 0.5 || centerV !== 0.5)) {
    errors.push('viewport:minimap-must-be-default');
  }

  const valid = [];
  if (Array.isArray(markers) && markers.length <= OVERLAY_CAPS.markersMax) {
    const ids = new Set();
    let bossCount = 0;
    for (const raw of markers) {
      const m = validateMarker(raw, errors);
      if (!m) continue;
      if (ids.has(m.id)) errors.push(`duplicate-id:${m.id}`);
      ids.add(m.id);
      if (m.type === 'boss') bossCount++;
      valid.push(m);
    }
    if (bossCount > 1) errors.push('boss:multiple');
  }
  if (errors.length) return { ok: false, errors };

  const playerProj = projectPoint({ x: player.x, z: player.z });
  const headingDeg = round6(((player.headingDeg % 360) + 360) % 360);

  // Viewport window in normalized space, center clamped so the window
  // stays inside [0,1]x[0,1] at any zoom.
  const span = 1 / zoom;
  const half = span / 2;
  const clampedCenterU = clamp(centerU, half, 1 - half);
  const clampedCenterV = clamp(centerV, half, 1 - half);

  const visible = [];
  const remaining = { mob_pack: 0, elite: 0, boss: 0, chest: 0, portal_locked: 0, portal_open: 0 };
  for (const m of valid) {
    const style = MARKER_STYLES[m.type];
    if (m.type === 'portal') remaining[m.state === 'open' ? 'portal_open' : 'portal_locked']++;
    else if (style.visibleStates.includes(m.state)) remaining[m.type]++;
    if (!style.visibleStates.includes(m.state)) continue;
    const p = projectPoint({ x: m.x, z: m.z });
    const dx = m.x - player.x; const dz = m.z - player.z;
    visible.push({
      id: m.id, type: m.type, state: m.state, zoneId: m.zoneId,
      u: p.u, v: p.v, clamped: p.clamped,
      icon: style.icon, color: style.color, priority: style.priority,
      dimmed: m.type === 'portal' && m.state === 'locked',
      ...(m.type === 'mob_pack' ? { remainingCount: m.remainingCount } : {}),
      ...(m.type === 'boss' ? { entityId: m.entityId } : {}),
      distanceM: round6(Math.hypot(dx, dz)),
      // Bearing clockwise from north, matching headingDeg convention.
      bearingDeg: round6(((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360),
      inViewport: p.u >= clampedCenterU - half && p.u <= clampedCenterU + half &&
                  p.v >= clampedCenterV - half && p.v <= clampedCenterV + half,
    });
  }
  visible.sort((a, b) => a.priority - b.priority || (a.id < b.id ? -1 : 1));

  return {
    ok: true,
    state,
    player: {
      u: playerProj.u, v: playerProj.v, clamped: playerProj.clamped,
      headingDeg,
      zoneId: zoneAt({ x: player.x, z: player.z }).zoneId,
    },
    markers: visible,
    remaining,
    viewport: {
      zoom, centerU: round6(clampedCenterU), centerV: round6(clampedCenterV),
      spanU: round6(span), spanV: round6(span),
      centerClamped: clampedCenterU !== centerU || clampedCenterV !== centerV,
    },
    verification: VERIFICATION_LEVELS,
  };
}
