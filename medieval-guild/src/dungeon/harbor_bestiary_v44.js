// PP3 — Act II harbor/coast bestiary v4.4 (data + 3D assembly spec only).
// Pure ES module: no DOM, no Math.random. All numbers are test hypotheses.
// Defines and validates data fail-closed; does not load/render/judge/pay.
export const VERIFICATION_LEVELS = Object.freeze({
  dataDefinition: 'verified-by-qa', load: 'unverified', render: 'unverified',
  judgement: 'unverified', device: 'unverified',
});
export const STD_CODES = Object.freeze(['STEEL_BLADE','DARK_IRON','GOLD_TRIM','WET_COBBLE','ANCIENT_STONE','PINE_WOOD','RUNE_GLOW','MOSS']);
export const SMOOTH_TAGS = Object.freeze(['face','faceF','helmetDome','hood','pauldron','robe','kitRock','kitMoss','kitPine','shell','fin','tentacle']);
export const RANKS = Object.freeze(['normal','elite','midboss']);
export const HABITATS = Object.freeze(['pier','salt_market','shipyard','lighthouse','fortress_gate','coast']);
export const ELEMENTS = Object.freeze(['physical','frost','arcane','shadow','flame']);
export const BESTIARY_LIMITS = Object.freeze({
  maxCreatures: 32, maxParts: 32, maxDesktopTris: 80000, maxDesktopVerts: 60000,
  maxDesktopMeshes: 64, maxMobileMeshes: 64, mobileRatioCap: 0.65,
  maxHp: 1000000, maxAtk: 100000, maxDef: 100000,
  maxSpawnCount: 20, maxEncounterMobileTris: 120000,
});
function part(id, tris, stdCode, smoothTag, anchor) {
  return { id, tris, verts: Math.round(tris * 0.62), meshes: 1, stdCode, smoothTag, anchor };
}
function creature(c) {
  const tris = c.parts.reduce((s, p) => s + p.tris, 0);
  const verts = c.parts.reduce((s, p) => s + p.verts, 0);
  const meshes = c.parts.reduce((s, p) => s + p.meshes, 0);
  return { ...c, originY: 0, lod: {
    desktop: { tris, verts, meshes },
    mobile: { tris: Math.round(tris * 0.5), verts: Math.round(verts * 0.5),
      meshes: Math.max(1, Math.floor(meshes * 0.5)) },
  } };
}
export const HARBOR_BESTIARY = Object.freeze([
  creature({ id:'brine_crab', nameKo:'소금물 게', nameEn:'Brine Crab', rank:'normal', habitat:'pier', element:'physical', level:12,
    stats:{hp:420,atk:38,def:22,speedMps:1.6,radiusM:0.55,rangeM:1.1,atkCdSec:1.8}, heightM:0.7, auraSource:null, phases:[],
    parts:[part('shell',2400,'ANCIENT_STONE','shell','torso'),part('claw_l',900,'WET_COBBLE','shell','L_Hand'),part('claw_r',900,'WET_COBBLE','shell','R_Hand'),part('legs',1400,'DARK_IRON','kitRock','hips'),part('moss_patch',500,'MOSS','kitMoss','torso')],
    sockets:[{socket:'R_SwordSocket',mapped:false,reason:'claw-is-weapon'}] }),
  creature({ id:'barnacle_husk', nameKo:'따개비 껍데기', nameEn:'Barnacle Husk', rank:'normal', habitat:'shipyard', element:'physical', level:13,
    stats:{hp:560,atk:34,def:34,speedMps:1.1,radiusM:0.6,rangeM:1.0,atkCdSec:2.2}, heightM:1.5, auraSource:null, phases:[],
    parts:[part('husk',3000,'ANCIENT_STONE','shell','torso'),part('barnacles',1600,'WET_COBBLE','kitRock','torso'),part('arm_l',800,'PINE_WOOD','robe','L_Hand'),part('arm_r',800,'PINE_WOOD','robe','R_Hand'),part('moss_beard',600,'MOSS','kitMoss','head')],
    sockets:[{socket:'HelmetSocket',mapped:false,reason:'no-head'}] }),
  creature({ id:'tide_lurker', nameKo:'조수 잠복자', nameEn:'Tide Lurker', rank:'normal', habitat:'coast', element:'frost', level:14,
    stats:{hp:480,atk:52,def:18,speedMps:2.4,radiusM:0.5,rangeM:1.6,atkCdSec:1.5}, heightM:1.7, auraSource:null, phases:[],
    parts:[part('body',2800,'WET_COBBLE','robe','torso'),part('fin_back',900,'STEEL_BLADE','fin','torso'),part('tentacle_l',1100,'MOSS','tentacle','L_Hand'),part('tentacle_r',1100,'MOSS','tentacle','R_Hand'),part('head',1000,'WET_COBBLE','face','head')],
    sockets:[{socket:'L_ShieldSocket',mapped:false,reason:'tentacle-arm'}] }),
  creature({ id:'gull_harpy', nameKo:'갈매기 하피', nameEn:'Gull Harpy', rank:'normal', habitat:'lighthouse', element:'physical', level:14,
    stats:{hp:390,atk:58,def:14,speedMps:3.4,radiusM:0.45,rangeM:1.4,atkCdSec:1.3}, heightM:1.6, auraSource:null, phases:[],
    parts:[part('body',2200,'PINE_WOOD','robe','torso'),part('wing_l',1800,'ANCIENT_STONE','fin','L_PauldronSocket'),part('wing_r',1800,'ANCIENT_STONE','fin','R_PauldronSocket'),part('head',900,'WET_COBBLE','faceF','head'),part('talons',700,'DARK_IRON','kitRock','hips')],
    sockets:[{socket:'L_PauldronSocket',mapped:true,reason:'wing-root'},{socket:'R_PauldronSocket',mapped:true,reason:'wing-root'}] }),
  creature({ id:'rope_wraith', nameKo:'밧줄 망령', nameEn:'Rope Wraith', rank:'normal', habitat:'fortress_gate', element:'shadow', level:15,
    stats:{hp:510,atk:64,def:16,speedMps:2.0,radiusM:0.5,rangeM:2.0,atkCdSec:1.7}, heightM:1.9, auraSource:null, phases:[],
    parts:[part('shroud',2600,'DARK_IRON','hood','torso'),part('rope_coil',1200,'PINE_WOOD','tentacle','hips'),part('hook',600,'STEEL_BLADE','kitRock','R_Hand'),part('head',800,'ANCIENT_STONE','face','head'),part('glow_eyes',200,'RUNE_GLOW','face','head')],
    sockets:[{socket:'R_SwordSocket',mapped:true,reason:'hook'}] }),
  creature({ id:'anchor_brute', nameKo:'닻 거한', nameEn:'Anchor Brute', rank:'elite', habitat:'pier', element:'physical', level:17,
    stats:{hp:2400,atk:118,def:72,speedMps:1.4,radiusM:0.9,rangeM:2.2,atkCdSec:2.4}, heightM:2.6, auraSource:'aura:anchor_brute', phases:[],
    parts:[part('torso',5200,'WET_COBBLE','robe','torso'),part('anchor',3400,'DARK_IRON','kitRock','R_Hand'),part('chain',1800,'STEEL_BLADE','tentacle','torso'),part('pauldron_l',1200,'STEEL_BLADE','pauldron','L_PauldronSocket'),part('pauldron_r',1200,'STEEL_BLADE','pauldron','R_PauldronSocket'),part('head',1100,'WET_COBBLE','face','head'),part('legs',2400,'PINE_WOOD','robe','hips')],
    sockets:[{socket:'R_SwordSocket',mapped:true,reason:'anchor'},{socket:'L_PauldronSocket',mapped:true,reason:'pauldron'},{socket:'R_PauldronSocket',mapped:true,reason:'pauldron'}] }),
  creature({ id:'siren_adept', nameKo:'사이렌 술사', nameEn:'Siren Adept', rank:'elite', habitat:'coast', element:'arcane', level:17,
    stats:{hp:1750,atk:142,def:44,speedMps:2.2,radiusM:0.55,rangeM:7.0,atkCdSec:2.0}, heightM:1.9, auraSource:'aura:siren_adept', phases:[],
    parts:[part('body',3600,'WET_COBBLE','robe','torso'),part('tail_fin',2200,'STEEL_BLADE','fin','hips'),part('hair',1400,'MOSS','hood','head'),part('head',1000,'WET_COBBLE','faceF','head'),part('orb',700,'RUNE_GLOW','shell','L_Hand'),part('trim',800,'GOLD_TRIM','pauldron','torso')],
    sockets:[{socket:'L_ShieldSocket',mapped:true,reason:'orb'}] }),
  creature({ id:'rust_corsair', nameKo:'녹슨 해적', nameEn:'Rust Corsair', rank:'elite', habitat:'salt_market', element:'shadow', level:18,
    stats:{hp:2050,atk:136,def:58,speedMps:2.8,radiusM:0.6,rangeM:1.8,atkCdSec:1.4}, heightM:2.0, auraSource:'aura:rust_corsair', phases:[],
    parts:[part('coat',3800,'DARK_IRON','robe','torso'),part('cutlass',1100,'STEEL_BLADE','kitRock','R_Hand'),part('hat',900,'PINE_WOOD','helmetDome','head'),part('head',1000,'WET_COBBLE','face','head'),part('boots',900,'PINE_WOOD','robe','hips'),part('trim',700,'GOLD_TRIM','pauldron','torso')],
    sockets:[{socket:'R_SwordSocket',mapped:true,reason:'cutlass'},{socket:'HelmetSocket',mapped:true,reason:'hat'}] }),
  creature({ id:'harbor_warden', nameKo:'항구의 파수꾼', nameEn:'Harbor Warden', rank:'midboss', habitat:'fortress_gate', element:'flame', level:20,
    stats:{hp:9200,atk:210,def:110,speedMps:1.8,radiusM:1.3,rangeM:3.0,atkCdSec:2.6}, heightM:3.8, auraSource:'aura:harbor_warden', phases:[70,40,15],
    parts:[part('hull_torso',9000,'PINE_WOOD','robe','torso'),part('lantern_mast',3200,'DARK_IRON','kitRock','torso'),part('lantern_glow',900,'RUNE_GLOW','shell','torso'),part('arm_l',3600,'ANCIENT_STONE','pauldron','L_Hand'),part('arm_r',3600,'ANCIENT_STONE','pauldron','R_Hand'),part('anchor_flail',3000,'STEEL_BLADE','kitRock','R_Hand'),part('head',1800,'WET_COBBLE','face','head'),part('barnacle_skirt',2800,'MOSS','kitMoss','hips'),part('trim',1200,'GOLD_TRIM','pauldron','torso')],
    sockets:[{socket:'R_SwordSocket',mapped:true,reason:'anchor-flail'}] }),
].map((c) => Object.freeze(c)));

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
}
// Copy only plain data properties; accessors are never read (fail-closed).
function snapshot(value, path, errors, seen = new WeakMap()) {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) { errors.push(`${path}:circular`); return undefined; }
  if (Array.isArray(value)) {
    seen.set(value, true);
    const out = new Array(value.length);
    for (let i = 0; i < value.length; i += 1) {
      const d = Object.getOwnPropertyDescriptor(value, String(i));
      if (!d) { errors.push(`${path}[${i}]:hole`); out[i] = undefined; continue; }
      if (!('value' in d)) { errors.push(`${path}[${i}]:accessor`); out[i] = undefined; continue; }
      out[i] = snapshot(d.value, `${path}[${i}]`, errors, seen);
    }
    seen.delete(value); return out;
  }
  if (!isPlainObject(value)) { errors.push(`${path}:not-plain-object`); return undefined; }
  seen.set(value, true);
  const out = {};
  let keys;
  try { keys = Reflect.ownKeys(value); } catch { errors.push(`${path}:ownkeys-failed`); seen.delete(value); return undefined; }
  for (const k of keys) {
    if (typeof k !== 'string') { errors.push(`${path}:symbol-key`); continue; }
    let d;
    try { d = Object.getOwnPropertyDescriptor(value, k); } catch { errors.push(`${path}.${k}:descriptor-failed`); continue; }
    if (!d || !('value' in d)) { errors.push(`${path}.${k}:accessor`); out[k] = undefined; continue; }
    out[k] = snapshot(d.value, `${path}.${k}`, errors, seen);
  }
  seen.delete(value); return out;
}
const CREATURE_KEYS = ['id','nameKo','nameEn','rank','habitat','element','level','stats','heightM','auraSource','phases','parts','sockets','lod','originY'];
const STAT_KEYS = ['hp','atk','def','speedMps','radiusM','rangeM','atkCdSec'];
const PART_KEYS = ['id','tris','verts','meshes','stdCode','smoothTag','anchor'];
const SOCKET_KEYS = ['socket','mapped','reason'];
const KNOWN_SOCKETS = ['HelmetSocket','L_PauldronSocket','R_PauldronSocket','R_SwordSocket','L_ShieldSocket'];
function exactKeys(o, keys, path, errors) {
  for (const k of Object.keys(o)) if (!keys.includes(k)) errors.push(`${path}:unknown-key:${k}`);
  for (const k of keys) if (!(k in o)) errors.push(`${path}:missing-key:${k}`);
}
const nonEmptyString = (v) => typeof v === 'string' && v.trim().length > 0;
const finiteIn = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const intIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

function validateCreature(c, path, errors) {
  if (!isPlainObject(c)) { errors.push(`${path}:not-plain-object`); return; }
  exactKeys(c, CREATURE_KEYS, path, errors);
  if (!nonEmptyString(c.id) || !/^[a-z][a-z0-9_]*$/.test(c.id)) errors.push(`${path}.id:invalid`);
  if (!nonEmptyString(c.nameKo)) errors.push(`${path}.nameKo:invalid`);
  if (!nonEmptyString(c.nameEn)) errors.push(`${path}.nameEn:invalid`);
  if (!RANKS.includes(c.rank)) errors.push(`${path}.rank:invalid`);
  if (!HABITATS.includes(c.habitat)) errors.push(`${path}.habitat:invalid`);
  if (!ELEMENTS.includes(c.element)) errors.push(`${path}.element:invalid`);
  if (!intIn(c.level, 1, 100)) errors.push(`${path}.level:invalid`);
  if (!finiteIn(c.heightM, 0.1, 20)) errors.push(`${path}.heightM:invalid`);
  if (c.originY !== 0) errors.push(`${path}.originY:not-zero`);
  if (!isPlainObject(c.stats)) errors.push(`${path}.stats:not-plain-object`);
  else {
    exactKeys(c.stats, STAT_KEYS, `${path}.stats`, errors);
    if (!intIn(c.stats.hp, 1, BESTIARY_LIMITS.maxHp)) errors.push(`${path}.stats.hp:invalid`);
    if (!intIn(c.stats.atk, 0, BESTIARY_LIMITS.maxAtk)) errors.push(`${path}.stats.atk:invalid`);
    if (!intIn(c.stats.def, 0, BESTIARY_LIMITS.maxDef)) errors.push(`${path}.stats.def:invalid`);
    if (!finiteIn(c.stats.speedMps, 0, 20)) errors.push(`${path}.stats.speedMps:invalid`);
    if (!finiteIn(c.stats.radiusM, 0.05, 10)) errors.push(`${path}.stats.radiusM:invalid`);
    if (!finiteIn(c.stats.rangeM, 0.1, 50)) errors.push(`${path}.stats.rangeM:invalid`);
    if (!finiteIn(c.stats.atkCdSec, 0.1, 60)) errors.push(`${path}.stats.atkCdSec:invalid`);
    if (c.rank === 'elite' && Number.isInteger(c.stats.hp) && c.stats.hp < 1000) errors.push(`${path}.stats.hp:elite-too-low`);
    if (c.rank === 'midboss' && Number.isInteger(c.stats.hp) && c.stats.hp < 5000) errors.push(`${path}.stats.hp:midboss-too-low`);
  }
  if (c.rank === 'normal') { if (c.auraSource !== null) errors.push(`${path}.auraSource:normal-must-be-null`); }
  else if (!nonEmptyString(c.auraSource)) errors.push(`${path}.auraSource:required`);
  if (!Array.isArray(c.phases)) errors.push(`${path}.phases:not-array`);
  else {
    if (c.rank === 'midboss' && c.phases.length === 0) errors.push(`${path}.phases:midboss-required`);
    if (c.rank !== 'midboss' && c.phases.length !== 0) errors.push(`${path}.phases:only-midboss`);
    let prev = 100;
    c.phases.forEach((p, i) => {
      if (!finiteIn(p, 1, 99) || p >= prev) errors.push(`${path}.phases[${i}]:not-descending`);
      else prev = p;
    });
  }
  let partTris = 0; let partVerts = 0; let partMeshes = 0;
  if (!Array.isArray(c.parts) || c.parts.length === 0 || c.parts.length > BESTIARY_LIMITS.maxParts) {
    errors.push(`${path}.parts:invalid`);
  } else {
    const seenParts = new Set();
    c.parts.forEach((p, i) => {
      const pp = `${path}.parts[${i}]`;
      if (!isPlainObject(p)) { errors.push(`${pp}:not-plain-object`); return; }
      exactKeys(p, PART_KEYS, pp, errors);
      if (!nonEmptyString(p.id)) errors.push(`${pp}.id:invalid`);
      else if (seenParts.has(p.id)) errors.push(`${pp}.id:duplicate`);
      else seenParts.add(p.id);
      if (!intIn(p.tris, 1, BESTIARY_LIMITS.maxDesktopTris)) errors.push(`${pp}.tris:invalid`); else partTris += p.tris;
      if (!intIn(p.verts, 1, BESTIARY_LIMITS.maxDesktopVerts)) errors.push(`${pp}.verts:invalid`); else partVerts += p.verts;
      if (!intIn(p.meshes, 1, BESTIARY_LIMITS.maxDesktopMeshes)) errors.push(`${pp}.meshes:invalid`); else partMeshes += p.meshes;
      if (!STD_CODES.includes(p.stdCode)) errors.push(`${pp}.stdCode:invalid`);
      if (!SMOOTH_TAGS.includes(p.smoothTag)) errors.push(`${pp}.smoothTag:invalid`);
      if (!nonEmptyString(p.anchor)) errors.push(`${pp}.anchor:invalid`);
    });
  }
  if (!Array.isArray(c.sockets)) errors.push(`${path}.sockets:not-array`);
  else {
    const seenSockets = new Set();
    c.sockets.forEach((s, i) => {
      const sp = `${path}.sockets[${i}]`;
      if (!isPlainObject(s)) { errors.push(`${sp}:not-plain-object`); return; }
      exactKeys(s, SOCKET_KEYS, sp, errors);
      if (!KNOWN_SOCKETS.includes(s.socket)) errors.push(`${sp}.socket:invalid`);
      else if (seenSockets.has(s.socket)) errors.push(`${sp}.socket:duplicate`);
      else seenSockets.add(s.socket);
      if (typeof s.mapped !== 'boolean') errors.push(`${sp}.mapped:invalid`);
      if (!nonEmptyString(s.reason)) errors.push(`${sp}.reason:invalid`);
    });
  }
  if (!isPlainObject(c.lod) || !isPlainObject(c.lod.desktop) || !isPlainObject(c.lod.mobile)) {
    errors.push(`${path}.lod:invalid`);
  } else {
    exactKeys(c.lod, ['desktop','mobile'], `${path}.lod`, errors);
    for (const tier of ['desktop','mobile']) {
      exactKeys(c.lod[tier], ['tris','verts','meshes'], `${path}.lod.${tier}`, errors);
      if (!intIn(c.lod[tier].tris, 1, BESTIARY_LIMITS.maxDesktopTris)) errors.push(`${path}.lod.${tier}.tris:invalid`);
      if (!intIn(c.lod[tier].verts, 1, BESTIARY_LIMITS.maxDesktopVerts)) errors.push(`${path}.lod.${tier}.verts:invalid`);
      if (!intIn(c.lod[tier].meshes, 1, BESTIARY_LIMITS.maxDesktopMeshes)) errors.push(`${path}.lod.${tier}.meshes:invalid`);
    }
    if (c.lod.desktop.tris !== partTris) errors.push(`${path}.lod.desktop.tris:parts-sum-mismatch`);
    if (c.lod.desktop.verts !== partVerts) errors.push(`${path}.lod.desktop.verts:parts-sum-mismatch`);
    if (c.lod.desktop.meshes !== partMeshes) errors.push(`${path}.lod.desktop.meshes:parts-sum-mismatch`);
    for (const k of ['tris','verts','meshes']) {
      const d = c.lod.desktop[k]; const m = c.lod.mobile[k];
      if (Number.isInteger(d) && Number.isInteger(m)) {
        if (m > d) errors.push(`${path}.lod.mobile.${k}:over-desktop`);
        if (d > 0 && m / d > BESTIARY_LIMITS.mobileRatioCap) errors.push(`${path}.lod.mobile.${k}:ratio-over-cap`);
      }
    }
  }
}
export function validateCatalog(catalog = HARBOR_BESTIARY) {
  const errors = [];
  const snap = snapshot(catalog, 'catalog', errors);
  if (!Array.isArray(snap)) return { ok: false, errors: [...errors, 'catalog:not-array'] };
  if (snap.length === 0 || snap.length > BESTIARY_LIMITS.maxCreatures) errors.push('catalog:size-invalid');
  const ids = new Set(); const auras = new Set();
  snap.forEach((c, i) => {
    validateCreature(c, `catalog[${i}]`, errors);
    if (isPlainObject(c) && nonEmptyString(c.id)) {
      if (ids.has(c.id)) errors.push(`catalog[${i}].id:duplicate`);
      ids.add(c.id);
    }
    if (isPlainObject(c) && nonEmptyString(c.auraSource)) {
      if (auras.has(c.auraSource)) errors.push(`catalog[${i}].auraSource:duplicate`);
      auras.add(c.auraSource);
    }
  });
  return { ok: errors.length === 0, errors };
}
function deepFreeze(v) {
  if (v && typeof v === 'object') { Object.values(v).forEach(deepFreeze); Object.freeze(v); }
  return v;
}
export function getCreature(id) {
  if (typeof id !== 'string') return null;
  const found = HARBOR_BESTIARY.find((c) => c.id === id);
  if (!found) return null;
  return deepFreeze(snapshot(found, 'creature', []));
}
export function listCreatures(filter = {}) {
  const errors = [];
  const snap = snapshot(filter, 'filter', errors);
  if (errors.length || !isPlainObject(snap)) return null;
  for (const k of Object.keys(snap)) if (!['rank','habitat'].includes(k)) return null;
  if (snap.rank !== undefined && !RANKS.includes(snap.rank)) return null;
  if (snap.habitat !== undefined && !HABITATS.includes(snap.habitat)) return null;
  return HARBOR_BESTIARY
    .filter((c) => (snap.rank === undefined || c.rank === snap.rank)
      && (snap.habitat === undefined || c.habitat === snap.habitat))
    .map((c) => c.id);
}
export function planEncounter(entries) {
  const errors = [];
  const snap = snapshot(entries, 'entries', errors);
  if (errors.length || !Array.isArray(snap) || snap.length === 0) {
    return { ok: false, errors: errors.length ? errors : ['entries:invalid'] };
  }
  const seen = new Set();
  let mobileTris = 0; let totalCount = 0;
  snap.forEach((e, i) => {
    if (!isPlainObject(e)) { errors.push(`entries[${i}]:not-plain-object`); return; }
    exactKeys(e, ['id','count'], `entries[${i}]`, errors);
    const c = typeof e.id === 'string' ? HARBOR_BESTIARY.find((x) => x.id === e.id) : null;
    if (!c) { errors.push(`entries[${i}].id:unknown`); return; }
    if (seen.has(e.id)) { errors.push(`entries[${i}].id:duplicate`); return; }
    seen.add(e.id);
    if (!intIn(e.count, 1, BESTIARY_LIMITS.maxSpawnCount)) { errors.push(`entries[${i}].count:invalid`); return; }
    if (c.rank === 'midboss' && e.count !== 1) { errors.push(`entries[${i}].count:midboss-must-be-1`); return; }
    mobileTris += c.lod.mobile.tris * e.count;
    totalCount += e.count;
  });
  if (mobileTris > BESTIARY_LIMITS.maxEncounterMobileTris) errors.push('entries:mobile-tris-over-budget');
  if (errors.length) return { ok: false, errors };
  return { ok: true, totalCount, mobileTris, verification: VERIFICATION_LEVELS };
}
