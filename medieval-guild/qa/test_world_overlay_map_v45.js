// SS3 QA — world overlay map v4.5. Run: node medieval-guild/qa/test_world_overlay_map_v45.js
import {
  VERIFICATION_LEVELS, WORLD_BOUNDS, ZONE_RECTS, MARKER_TYPES, MARKER_STYLES,
  ACT1_BOSS_ID, validateCatalog, projectPoint, zoneAt, transitionOverlay, resolveOverlay,
} from '../src/dungeon/world_overlay_map_v45.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass++; } else { fail++; console.log(`FAIL: ${name}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// --- catalog ---------------------------------------------------------------
const cat = validateCatalog();
check('catalog ok', cat.ok && cat.errors.length === 0);
check('zones tile world area', ZONE_RECTS.reduce((s, r) => s + (r.maxX - r.minX) * (r.maxZ - r.minZ), 0) ===
  (WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX) * (WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ));
check('boss on top priority', MARKER_STYLES.boss.priority > MARKER_STYLES.elite.priority &&
  MARKER_STYLES.elite.priority > MARKER_STYLES.mob_pack.priority);
check('verification levels distinct', VERIFICATION_LEVELS.render === 'unverified' &&
  VERIFICATION_LEVELS.integration === 'not-integrated');

// --- projection ------------------------------------------------------------
check('center projects 0.5/0.5', eq(projectPoint({ x: 0, z: 0 }), { ok: true, u: 0.5, v: 0.5, clamped: false }));
check('NW corner 0/0', eq(projectPoint({ x: -600, z: -600 }), { ok: true, u: 0, v: 0, clamped: false }));
check('SE corner 1/1', eq(projectPoint({ x: 600, z: 600 }), { ok: true, u: 1, v: 1, clamped: false }));
const clampedP = projectPoint({ x: 5000, z: -5000 });
check('outside clamps to edge + flag', clampedP.ok && clampedP.u === 1 && clampedP.v === 0 && clampedP.clamped);
check('huge coord rejected not clamped', !projectPoint({ x: 1e250, z: 0 }).ok);
check('MAX_VALUE rejected', !projectPoint({ x: Number.MAX_VALUE, z: 0 }).ok);
check('NaN rejected', !projectPoint({ x: NaN, z: 0 }).ok);
check('Infinity rejected', !projectPoint({ x: 0, z: Infinity }).ok);
check('string coord rejected', !projectPoint({ x: '0', z: 0 }).ok);
check('null point rejected', !projectPoint(null).ok);
check('array point rejected', !projectPoint([0, 0]).ok);
let getterRan = false;
const evilPoint = {};
Object.defineProperty(evilPoint, 'x', { enumerable: true, get() { getterRan = true; return 0; } });
evilPoint.z = 0;
check('throwing/accessor getter rejected unrun', !projectPoint(evilPoint).ok && !getterRan);

// --- zoneAt ----------------------------------------------------------------
check('town zone', zoneAt({ x: 0, z: 450 }).zoneId === 'arden_town');
check('outskirts zone', zoneAt({ x: 500, z: 100 }).zoneId === 'arden_outskirts');
check('blood wilds zone', zoneAt({ x: -400, z: -100 }).zoneId === 'blood_wilds');
check('cursed forest zone', zoneAt({ x: 400, z: -100 }).zoneId === 'cursed_forest');
check('hell zone', zoneAt({ x: 0, z: -450 }).zoneId === 'hell_wasteland');
check('outside world zone null', zoneAt({ x: 5000, z: 0 }).zoneId === null);
check('zoneAt NaN rejected', !zoneAt({ x: NaN, z: 0 }).ok);

// --- state transitions -----------------------------------------------------
check('tap minimap expands', transitionOverlay({ state: 'minimap', action: 'tap_minimap' }).to === 'expanded');
check('tap close collapses', transitionOverlay({ state: 'expanded', action: 'tap_close' }).to === 'minimap');
check('tap outside collapses', transitionOverlay({ state: 'expanded', action: 'tap_outside' }).to === 'minimap');
check('pan stays expanded', transitionOverlay({ state: 'expanded', action: 'pan' }).to === 'expanded');
check('zoom stays expanded', transitionOverlay({ state: 'expanded', action: 'zoom' }).to === 'expanded');
check('close from minimap illegal', !transitionOverlay({ state: 'minimap', action: 'tap_close' }).ok);
check('pan from minimap illegal', !transitionOverlay({ state: 'minimap', action: 'pan' }).ok);
check('re-expand illegal', !transitionOverlay({ state: 'expanded', action: 'tap_minimap' }).ok);
check('prototype state rejected', !transitionOverlay({ state: 'constructor', action: 'tap_minimap' }).ok);
check('unregistered action rejected', !transitionOverlay({ state: 'minimap', action: 'fly' }).ok);
check('numeric state rejected', !transitionOverlay({ state: 1, action: 'tap_minimap' }).ok);

// --- resolveOverlay --------------------------------------------------------
const baseMarkers = () => ([
  { id: 'pack_blood_01', type: 'mob_pack', state: 'remaining', zoneId: 'blood_wilds', x: -400, z: -100, remainingCount: 4 },
  { id: 'pack_blood_02', type: 'mob_pack', state: 'cleared', zoneId: 'blood_wilds', x: -300, z: -50, remainingCount: 0 },
  { id: 'elite_forest_01', type: 'elite', state: 'remaining', zoneId: 'cursed_forest', x: 200, z: -150 },
  { id: 'boss_blood_lord', type: 'boss', state: 'remaining', zoneId: 'hell_wasteland', x: 0, z: -500, entityId: ACT1_BOSS_ID },
  { id: 'chest_forest_01', type: 'chest', state: 'unopened', zoneId: 'cursed_forest', x: 100, z: -100 },
  { id: 'chest_town_01', type: 'chest', state: 'opened', zoneId: 'arden_town', x: 0, z: 400 },
  { id: 'portal_hell_01', type: 'portal', state: 'locked', zoneId: 'hell_wasteland', x: 300, z: -450 },
  { id: 'portal_town_01', type: 'portal', state: 'open', zoneId: 'arden_town', x: -100, z: 450 },
]);
const baseInput = () => ({
  state: 'expanded',
  player: { x: 0, z: 100, headingDeg: 90 },
  markers: baseMarkers(),
});

const r = resolveOverlay(baseInput());
check('resolve ok', r.ok);
check('cleared/opened hidden, remaining shown', r.ok && r.markers.length === 6 &&
  !r.markers.some((m) => m.id === 'pack_blood_02' || m.id === 'chest_town_01'));
check('boss drawn last (top)', r.ok && r.markers[r.markers.length - 1].type === 'boss');
check('remaining counts', r.ok && eq(r.remaining,
  { mob_pack: 1, elite: 1, boss: 1, chest: 1, portal_locked: 1, portal_open: 1 }));
check('locked portal dimmed, open not', r.ok &&
  r.markers.find((m) => m.id === 'portal_hell_01').dimmed === true &&
  r.markers.find((m) => m.id === 'portal_town_01').dimmed === false);
check('player projection+zone', r.ok && r.player.u === 0.5 && r.player.zoneId === 'arden_outskirts');
check('heading kept', r.ok && r.player.headingDeg === 90);
check('pack count carried', r.ok && r.markers.find((m) => m.id === 'pack_blood_01').remainingCount === 4);
check('boss entity carried', r.ok && r.markers.find((m) => m.type === 'boss').entityId === 'blood_lord');
const bossM = r.ok && r.markers.find((m) => m.type === 'boss');
check('boss distance/bearing sane', !!bossM && bossM.distanceM === 600 && bossM.bearingDeg === 0);
check('default viewport full map', r.ok && r.viewport.zoom === 1 && r.viewport.spanU === 1 && !r.viewport.centerClamped);
check('all markers in default viewport', r.ok && r.markers.every((m) => m.inViewport));

// heading normalization
for (const [inp, want] of [[-90, 270], [360, 0], [450, 90], [-360, 0], [720.5, 0.5]]) {
  const rr = resolveOverlay({ ...baseInput(), player: { x: 0, z: 0, headingDeg: inp } });
  check(`heading ${inp} -> ${want}`, rr.ok && rr.player.headingDeg === want);
}
check('huge heading rejected', !resolveOverlay({ ...baseInput(), player: { x: 0, z: 0, headingDeg: 1e250 } }).ok);
check('NaN heading rejected', !resolveOverlay({ ...baseInput(), player: { x: 0, z: 0, headingDeg: NaN } }).ok);

// viewport pan/zoom clamp
const zoomed = resolveOverlay({ ...baseInput(), viewport: { zoom: 4, centerU: 0, centerV: 1 } });
check('zoom center clamped inside', zoomed.ok && zoomed.viewport.centerU === 0.125 &&
  zoomed.viewport.centerV === 0.875 && zoomed.viewport.centerClamped);
check('zoom span quarter', zoomed.ok && zoomed.viewport.spanU === 0.25);
check('zoom over cap rejected', !resolveOverlay({ ...baseInput(), viewport: { zoom: 5, centerU: 0.5, centerV: 0.5 } }).ok);
check('zoom under 1 rejected', !resolveOverlay({ ...baseInput(), viewport: { zoom: 0.5, centerU: 0.5, centerV: 0.5 } }).ok);
check('NaN center rejected', !resolveOverlay({ ...baseInput(), viewport: { zoom: 2, centerU: NaN, centerV: 0.5 } }).ok);
check('minimap zoomed viewport rejected',
  !resolveOverlay({ ...baseInput(), state: 'minimap', viewport: { zoom: 2, centerU: 0.5, centerV: 0.5 } }).ok);
check('minimap default ok', resolveOverlay({ ...baseInput(), state: 'minimap' }).ok);
check('unregistered state rejected', !resolveOverlay({ ...baseInput(), state: 'constructor' }).ok);

// marker validation counterexamples
const withMarker = (m) => resolveOverlay({ ...baseInput(), markers: [m] });
check('unregistered type rejected', !withMarker(
  { id: 'mark_01', type: 'fly', state: 'remaining', zoneId: 'blood_wilds', x: -400, z: -100 }).ok);
check('prototype type rejected', !withMarker(
  { id: 'mark_01', type: 'constructor', state: 'remaining', zoneId: 'blood_wilds', x: -400, z: -100 }).ok);
check('wrong state for type rejected', !withMarker(
  { id: 'mark_01', type: 'chest', state: 'remaining', zoneId: 'blood_wilds', x: -400, z: -100 }).ok);
check('unregistered zone rejected', !withMarker(
  { id: 'mark_01', type: 'elite', state: 'remaining', zoneId: 'nowhere', x: -400, z: -100 }).ok);
check('zone/coords mismatch rejected', !withMarker(
  { id: 'mark_01', type: 'elite', state: 'remaining', zoneId: 'arden_town', x: -400, z: -100 }).ok);
check('numeric id rejected', !withMarker(
  { id: 42, type: 'elite', state: 'remaining', zoneId: 'blood_wilds', x: -400, z: -100 }).ok);
check('remaining pack count 0 rejected', !withMarker(
  { id: 'pack_01', type: 'mob_pack', state: 'remaining', zoneId: 'blood_wilds', x: -400, z: -100, remainingCount: 0 }).ok);
check('cleared pack count nonzero rejected', !withMarker(
  { id: 'pack_01', type: 'mob_pack', state: 'cleared', zoneId: 'blood_wilds', x: -400, z: -100, remainingCount: 3 }).ok);
check('pack count over cap rejected', !withMarker(
  { id: 'pack_01', type: 'mob_pack', state: 'remaining', zoneId: 'blood_wilds', x: -400, z: -100, remainingCount: 51 }).ok);
check('wrong boss entity rejected', !withMarker(
  { id: 'boss_01', type: 'boss', state: 'remaining', zoneId: 'hell_wasteland', x: 0, z: -500, entityId: 'arden_gate_warlord' }).ok);
check('duplicate marker id rejected', !resolveOverlay({ ...baseInput(), markers: [
  { id: 'elite_01', type: 'elite', state: 'remaining', zoneId: 'blood_wilds', x: -400, z: -100 },
  { id: 'elite_01', type: 'elite', state: 'remaining', zoneId: 'blood_wilds', x: -350, z: -100 },
] }).ok);
check('two bosses rejected', !resolveOverlay({ ...baseInput(), markers: [
  { id: 'boss_01', type: 'boss', state: 'remaining', zoneId: 'hell_wasteland', x: 0, z: -500, entityId: ACT1_BOSS_ID },
  { id: 'boss_02', type: 'boss', state: 'cleared', zoneId: 'hell_wasteland', x: 100, z: -500, entityId: ACT1_BOSS_ID },
] }).ok);
check('empty markers ok', resolveOverlay({ ...baseInput(), markers: [] }).ok);
check('markers not array rejected', !resolveOverlay({ ...baseInput(), markers: {} }).ok);
const sparse = [];
sparse[1] = baseMarkers()[0];
check('sparse markers rejected', !resolveOverlay({ ...baseInput(), markers: sparse }).ok);
check('null marker rejected', !withMarker(null).ok);
let markerGetterRan = false;
const evilMarker = { id: 'elite_01', type: 'elite', state: 'remaining', zoneId: 'blood_wilds', z: -100 };
Object.defineProperty(evilMarker, 'x', { enumerable: true, get() { markerGetterRan = true; return -400; } });
check('marker getter rejected unrun', !withMarker(evilMarker).ok && !markerGetterRan);
check('too many markers rejected', !resolveOverlay({ ...baseInput(),
  markers: Array.from({ length: 201 }, (_, i) => ({
    id: `pack_${String(i).padStart(3, '0')}`, type: 'mob_pack', state: 'remaining',
    zoneId: 'blood_wilds', x: -400, z: -100, remainingCount: 1,
  })) }).ok);
check('player huge coord rejected',
  !resolveOverlay({ ...baseInput(), player: { x: 1e250, z: 0, headingDeg: 0 } }).ok);
check('null input rejected', !resolveOverlay(null).ok);
for (const t of MARKER_TYPES) check(`style exists ${t}`, !!MARKER_STYLES[t]);

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
