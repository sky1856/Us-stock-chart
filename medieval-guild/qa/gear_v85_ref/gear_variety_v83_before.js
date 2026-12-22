// gear_variety_v83.js — 《다크 솔트》 v83 다종 3D 장비 (QQQ1~4 모양 + GG2 무기팩2)
// 'use strict';
//
// ── 왜 만든 것인가 (v83) ─────────────────────────────────────────────────────
//  · 박지훈 님: "장비 모양별로 종류 많나" → "채워" · "능력치 다르게해서 종류는 많아지는거지"
//  · 뮤즈 QQQ1~4(투구 6·갑옷 6·방패 6·장갑 4·장화 4)와 GG2 무기팩2 6종의 데이터를 실제 THREE 블록으로 만든다.
//  · v81 bag_hero_gear_3d.js 는 어느 장비를 껴도 GD2 고급 장비 1종(전사)·v48 기본 1종만 보여줬다 →
//    이 모듈이 슬롯별 여러 블록(v83_<slot>_<shape>)을 kit.__gearRegistry 에 등록하면
//    bag_hero_gear_3d.js 가 장비 모양에 맞는 블록을 골라 부착한다.
//  · 좌표계는 gear_detail_v2 / ual_pbr_gear_v48 과 동일: 모델 좌표(정면 +Z, 좌측 +X, 위 +Y).
//  · THREE·G·kit 는 ctx 로 주입(순수 모듈) · Math.random 없음 · DOM 없음 · 결정론.

import { HELM_SHAPES_V49, HELM_MATERIALS_V49 } from '../../src/rpg/helm_shapes_v49.js';
import { listArmorShapes } from '../../src/rpg/armor_shapes_v49.js';
import { SHIELD_SHAPES } from '../../src/rpg/shield_shapes_v49.js';
import { BOOTS_GLOVES_CATALOG } from '../../src/rpg/boots_gloves_shapes_v49.js';
import { getWeapon } from '../../src/items_3d_weapons_pack2.js';
import { V83_SHAPES } from '../../src/dungeon/bag_hero_gear_presets.js';

export const GEAR_VARIETY_V83_SOURCE = 'gear_variety_v83';
export const GEAR_VARIETY_V83_VERSION = '1.0.0';

const DEG = Math.PI / 180;

export function v83BlockId(slotKey, shapeId) {
  return 'v83_' + slotKey + '_' + shapeId;
}

export const V83_BLOCK = Object.freeze({
  helm: Object.freeze(Object.fromEntries(V83_SHAPES.helm.map((id) => [id, v83BlockId('helm', id)]))),
  armor: Object.freeze(Object.fromEntries(V83_SHAPES.armor.map((id) => [id, v83BlockId('armor', id)]))),
  shoulderL: Object.freeze(Object.fromEntries(V83_SHAPES.armor.map((id) => [id, v83BlockId('shoulderL', id)]))),
  shoulderR: Object.freeze(Object.fromEntries(V83_SHAPES.armor.map((id) => [id, v83BlockId('shoulderR', id)]))),
  shield: Object.freeze(Object.fromEntries(V83_SHAPES.shield.map((id) => [id, v83BlockId('shield', id)]))),
  glovesL: Object.freeze(Object.fromEntries(V83_SHAPES.gloves.map((id) => [id, v83BlockId('glovesL', id)]))),
  glovesR: Object.freeze(Object.fromEntries(V83_SHAPES.gloves.map((id) => [id, v83BlockId('glovesR', id)]))),
  bootsL: Object.freeze(Object.fromEntries(V83_SHAPES.boots.map((id) => [id, v83BlockId('bootsL', id)]))),
  bootsR: Object.freeze(Object.fromEntries(V83_SHAPES.boots.map((id) => [id, v83BlockId('bootsR', id)]))),
  weapon: Object.freeze(Object.fromEntries(V83_SHAPES.weapon.map((id) => [id, v83BlockId('weapon', id)]))),
});

/* ═══════════════════════ 공용 유틸 ═══════════════════════ */
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;

function packItems(THREE, G, items) {
  const byMat = new Map();
  for (const it of items) {
    if (!it || !it.geo) continue;
    if (!byMat.has(it.mat)) byMat.set(it.mat, []);
    byMat.get(it.mat).push(it.geo);
  }
  const group = new THREE.Group();
  let tris = 0;
  for (const [mat, geos] of byMat) {
    const merged = geos.length === 1 ? geos[0] : G.merge(geos);
    if (geos.length > 1) for (const g of geos) if (g !== merged && g.dispose) g.dispose();
    let geo = merged;
    if (merged.index) { geo = merged.toNonIndexed(); merged.dispose(); }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh);
    tris += Math.round((geo.attributes && geo.attributes.position ? geo.attributes.position.count : 0) / 3);
  }
  group.userData.v83Tris = tris;
  return group;
}

function rotY(v, a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
}

/* ═══════════════════════ 재질 (PBR) ═══════════════════════ */
function getMat(THREE, kit, key, spec) {
  if (!kit.__v83Mats) kit.__v83Mats = {};
  const cache = kit.__v83Mats;
  const ck = key + '|' + (spec.color === undefined ? '' : spec.color) + '|' + (spec.emissive === undefined ? '' : spec.emissive) + '|' + (spec.emissiveIntensity === undefined ? '' : spec.emissiveIntensity);
  if (cache[ck]) return cache[ck];
  const K = (kit && kit.mats) || {};
  const opts = { color: spec.color, metalness: spec.metalness === undefined ? 0.3 : spec.metalness, roughness: spec.roughness === undefined ? 0.6 : spec.roughness, envMapIntensity: spec.envMapIntensity === undefined ? 0.7 : spec.envMapIntensity };
  if (spec.emissive !== undefined) { opts.emissive = spec.emissive; opts.emissiveIntensity = spec.emissiveIntensity === undefined ? 1 : spec.emissiveIntensity; }
  const tex = K.steel || K.iron;
  if (spec.metalness > 0.6 && tex && tex.normalMap && spec.normalMap !== false) { opts.normalMap = tex.normalMap; opts.normalScale = new THREE.Vector2(0.7, 0.7); }
  const m = new THREE.MeshStandardMaterial(opts);
  m.name = 'v83_' + key;
  if (spec.side === 'double') m.side = THREE.DoubleSide;
  cache[ck] = m;
  return m;
}

function matsOf(THREE, kit) {
  if (!kit.__v83MatSet) kit.__v83MatSet = createMats(THREE, kit);
  return kit.__v83MatSet;
}

function createMats(THREE, kit) {
  const g = (k, s) => getMat(THREE, kit, k, s);
  const dark = g('dark', { color: 0x050608, metalness: 0, roughness: 0.98, envMapIntensity: 0.04 });
  const leather = g('leather', { color: 0x5a3a20, metalness: 0.03, roughness: 0.82, envMapIntensity: 0.35 });
  const leatherDark = g('leather_dark', { color: 0x2a1c11, metalness: 0.03, roughness: 0.88, envMapIntensity: 0.3 });
  const cloth = g('cloth', { color: 0x6b6152, metalness: 0, roughness: 0.96, envMapIntensity: 0.2 });
  const wool = g('wool', { color: 0x5a5145, metalness: 0, roughness: 0.98, envMapIntensity: 0.18 });
  const iron = g('iron', { color: 0x646a72, metalness: 0.85, roughness: 0.52, envMapIntensity: 0.7 });
  const steel = g('steel', { color: 0x9aa3ad, metalness: 0.92, roughness: 0.34, envMapIntensity: 0.9 });
  const steelDark = g('steel_dark', { color: 0x2e3641, metalness: 0.9, roughness: 0.46, envMapIntensity: 0.7 });
  const bronze = g('bronze', { color: 0xa9743f, metalness: 0.88, roughness: 0.42, envMapIntensity: 0.8 });
  const brass = g('brass', { color: 0xb08a3e, metalness: 0.9, roughness: 0.36, envMapIntensity: 0.85 });
  const silver = g('silver', { color: 0xc9cdd3, metalness: 0.95, roughness: 0.28, envMapIntensity: 0.95 });
  const gold = g('gold', { color: 0xd4af37, metalness: 0.95, roughness: 0.3, envMapIntensity: 1.0 });
  const goldDark = g('gold_dark', { color: 0x8f6519, metalness: 0.95, roughness: 0.4, envMapIntensity: 0.85 });
  const horn = g('horn', { color: 0xd8c7a3, metalness: 0.0, roughness: 0.7, envMapIntensity: 0.25 });
  const fur = g('fur', { color: 0x4a3826, metalness: 0.0, roughness: 1.0, envMapIntensity: 0.12 });
  const runeStone = g('rune_stone', { color: 0x3e6b7a, metalness: 0.1, roughness: 0.6, envMapIntensity: 0.4, emissive: 0x1d5566, emissiveIntensity: 0.55 });
  const gemRuby = g('gem_ruby', { color: 0xb3122e, metalness: 0.0, roughness: 0.15, envMapIntensity: 0.6, emissive: 0x5a0a14, emissiveIntensity: 0.8 });
  const gemSapphire = g('gem_sapphire', { color: 0x1d4fa3, metalness: 0.0, roughness: 0.15, envMapIntensity: 0.6, emissive: 0x0a2050, emissiveIntensity: 0.8 });
  const oak = g('oak_wood', { color: 0x7a5a34, metalness: 0.02, roughness: 0.85, envMapIntensity: 0.25 });
  const mythril = g('mythril', { color: 0xa8c8e8, metalness: 0.95, roughness: 0.22, envMapIntensity: 1.05, emissive: 0x245a8a, emissiveIntensity: 0.4 });
  const runeGlow = g('rune_glow', { color: 0xe6b04a, metalness: 0.3, roughness: 0.3, emissive: 0xffa030, emissiveIntensity: 1.8 });
  const woodPine = g('pine_wood', { color: 0x6b4a2f, metalness: 0.0, roughness: 0.86, envMapIntensity: 0.2 });
  const stone = g('ancient_stone', { color: 0x6c6a64, metalness: 0.05, roughness: 0.9, envMapIntensity: 0.25 });
  return { dark, leather, leatherDark, cloth, wool, iron, steel, steelDark, bronze, brass, silver, gold, goldDark, horn, fur, runeStone, gemRuby, gemSapphire, oak, mythril, runeGlow, woodPine, stone };
}

const HELM_MAT_BY_ID = new Map(HELM_MATERIALS_V49.map((m) => [m.id, m]));
function darkenHex(hex, f) {
  const n = parseInt(String(hex || '#9aa3ad').replace('#', ''), 16) || 0x9aa3ad;
  const r = Math.min(255, Math.round(((n >> 16) & 255) * f)), g = Math.min(255, Math.round(((n >> 8) & 255) * f)), b = Math.min(255, Math.round((n & 255) * f));
  return (r << 16) | (g << 8) | b;
}

function helmMat(THREE, kit, id) {
  const d = HELM_MAT_BY_ID.get(id) || HELM_MAT_BY_ID.get('steel');
  const f = (id === 'cloth' || id === 'leather' || id === 'fur' || id === 'horn') ? 0.78 : 0.5;
  const hl = darkenHex(d.baseColorHex, f);
  const spec = { color: hl, metalness: d.metalness, roughness: Math.min(1, d.roughness + 0.12), envMapIntensity: 0.44 };
  if (id === 'rune_stone') { spec.emissive = 0x16404e; spec.emissiveIntensity = 0.4; }
  if (id === 'gem_ruby') { spec.emissive = 0x4a0810; spec.emissiveIntensity = 0.55; }
  if (id === 'gem_sapphire') { spec.emissive = 0x081a40; spec.emissiveIntensity = 0.55; }
  return getMat(THREE, kit, 'helm_' + id, spec);
}

const ARMOR_FAMILY = {
  linen: { m: 0.0, r: 0.95, e: 0.0 }, wool: { m: 0.0, r: 0.98, e: 0.0 }, cloth: { m: 0.0, r: 0.95, e: 0.0 },
  leather: { m: 0.05, r: 0.72, e: 0.0 }, brass: { m: 0.9, r: 0.35, e: 0.0 },
  'iron-chain': { m: 0.85, r: 0.5, e: 0.0 }, 'steel-plate': { m: 0.95, r: 0.28, e: 0.0 },
  'rune-alloy': { m: 0.85, r: 0.35, e: 0.6 }, gemstone: { m: 0.2, r: 0.15, e: 0.8 },
  'gilded-steel': { m: 0.95, r: 0.26, e: 0.25 },
};
function armorMat(THREE, kit, material, colorHex, trimHex, emissive) {
  const fam = ARMOR_FAMILY[material] || ARMOR_FAMILY['steel-plate'];
  const soft = material === 'linen' || material === 'wool' || material === 'cloth' || material === 'leather';
  const color = darkenHex(colorHex || '#9aa3ad', soft ? 0.76 : 0.42);
  const spec = { color, metalness: fam.m, roughness: Math.min(1, fam.r + 0.1), envMapIntensity: 0.42 };
  const em = clamp(emissive || 0, 0, 1);
  if (em > 0 || fam.e > 0) {
    const source = /rune|gem/.test(material) ? darkenHex(trimHex || colorHex, 0.55) : darkenHex(colorHex, 0.6);
    spec.emissive = source || 0x2a5f6e;
    spec.emissiveIntensity = Math.min(0.2, Math.max(fam.e * 0.2, em * 0.2));
  }
  return getMat(THREE, kit, 'armor_' + material, spec);
}

const SHIELD_MAT_DEF = {
  oak_wood: { c: 0x5f4528, m: 0.02, r: 0.85 }, leather: { c: 0x45301b, m: 0.05, r: 0.8 },
  iron: { c: 0x4d535b, m: 0.85, r: 0.52 }, steel: { c: 0x747d88, m: 0.92, r: 0.34 },
  brass: { c: 0x8f6f30, m: 0.9, r: 0.36 }, dark_iron: { c: 0x262c34, m: 0.88, r: 0.44 },
  mythril: { c: 0x6d87a6, m: 0.95, r: 0.26, e: 0x15324e, ei: 0.16 },
  gold: { c: 0xa8842a, m: 0.95, r: 0.3, e: 0x33220a, ei: 0.22 },
};
function shieldMat(THREE, kit, key) {
  const d = SHIELD_MAT_DEF[key] || SHIELD_MAT_DEF.steel;
  const spec = { color: d.c, metalness: d.m, roughness: d.r, envMapIntensity: 0.75 };
  if (d.e !== undefined) { spec.emissive = d.e; spec.emissiveIntensity = d.ei; }
  return getMat(THREE, kit, 'shield_' + key, spec);
}

const GB_MAT_DEF = {
  cloth: { c: 0x4f483f, e: null }, leather: { c: 0x47301d, e: null },
  steel: { c: 0x5f6771, e: null }, rune: { c: 0x313c50, e: 0x123240, ei: 0.08 },
};
function gbMat(THREE, kit, item) {
  const d = GB_MAT_DEF[item.material] || GB_MAT_DEF.cloth;
  const r = item.reflect || {};
  const spec = { color: d.c, metalness: r.metalness === undefined ? 0.1 : Math.min(0.76, r.metalness), roughness: r.roughness === undefined ? 0.8 : Math.min(0.95, r.roughness + 0.14), envMapIntensity: Math.min(0.5, r.envMapIntensity === undefined ? 0.4 : r.envMapIntensity * 0.42) };
  if (d.e !== null) { spec.emissive = d.e; spec.emissiveIntensity = d.ei; }
  return getMat(THREE, kit, 'gb_' + item.material, spec);
}

const WEAPON_MAT_DEF = {
  PINE_WOOD: { c: 0x5a3d26, m: 0.0, r: 0.86 }, LEATHER_WORN: { c: 0x33221a, m: 0.04, r: 0.8 },
  DARK_IRON: { c: 0x272c34, m: 0.9, r: 0.46 }, STEEL_BLADE: { c: 0x8f99a6, m: 1.0, r: 0.28 },
  GOLD_TRIM: { c: 0x9c7d2c, m: 1.0, r: 0.32 }, ANCIENT_STONE: { c: 0x5c5a54, m: 0.05, r: 0.9 },
  WET_COBBLE: { c: 0x484c52, m: 0.1, r: 0.55 },
};
function weaponMat(THREE, kit, code, glowHex) {
  if (code === 'RUNE_GLOW') {
    const col = glowHex ? parseInt(String(glowHex).replace('#', ''), 16) : 0xffa030;
    return getMat(THREE, kit, 'weapon_glow_' + String(glowHex || 'default'), { color: col, metalness: 0.2, roughness: 0.3, envMapIntensity: 0.4, emissive: col, emissiveIntensity: 1.3 });
  }
  const d = WEAPON_MAT_DEF[code] || WEAPON_MAT_DEF.STEEL_BLADE;
  return getMat(THREE, kit, 'weapon_' + code, { color: d.c, metalness: d.m, roughness: d.r, envMapIntensity: 0.6 });
}

/* ═══════════════════════ 투구 6종 (QQQ1 helm_shapes_v49) ═══════════════════════ */
function helmPrimGeo(THREE, G, part, offsetMm) {
  const sx = part.sizeMm.x / 1000, sy = part.sizeMm.y / 1000, sz = part.sizeMm.z / 1000;
  switch (part.geometry) {
    case 'box': return G.box(sx, sy, sz);
    case 'cylinder': { const g = G.cyl(0.5, 0.5, 1, 16); return G.trs(g, null, null, [sx, sy, sz]); }
    case 'sphere_half': { const g = new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2); return G.trs(g, null, null, [sx, sy, sz]); }
    case 'disc': { const g = G.cyl(0.5, 0.5, 1, 20); return G.trs(g, null, null, [sx, sy, sz]); }
    case 'cone': { const g = G.cyl(0.02, 0.5, 1, 12); return G.trs(g, null, null, [sx, sy, sz]); }
    case 'spike': { const g = G.cyl(0.005, 0.5, 1, 8); return G.trs(g, null, null, [sx, sy, sz]); }
    case 'torus': {
      const g = G.torus(0.5, 0.06, 8, 24);
      return G.trs(g, null, null, [sx / 1.12, sy / 1.12, Math.max(0.002, sz) / 0.12]);
    }
    case 'faceted_gem': { const g = G.sphere(1, 4, 2); return G.trs(g, null, null, [sx * 0.46, sy * 0.5, sz * 0.46]); }
    case 'curved_plate': return helmCurvedPlate(THREE, G, part, offsetMm, sx, sy, sz);
    default: return G.box(sx, sy, sz);
  }
}

function helmCurvedPlate(THREE, G, part, offsetMm, sx, sy, sz) {
  const rx = sx / 2, ry = sy / 2, rz = sz / 2;
  const ell = (lonDeg, latDeg) => {
    const lo = lonDeg * DEG, la = latDeg * DEG, cp = Math.cos(la);
    return [rx * cp * Math.sin(lo), ry * Math.sin(la), rz * cp * Math.cos(lo)];
  };
  let lon0 = -180, lon1 = 180, lat0 = -25, lat1 = 88, nu = 24, nv = 10;
  const role = part.role;
  if (role === 'shell') {
    if (part._silhouette === 'hood') { lon0 = 62; lon1 = 298; lat0 = -58; lat1 = 88; }
  } else if (role === 'visor') { lon0 = -58; lon1 = 58; lat0 = -22; lat1 = 22; nu = 14; nv = 6; }
  else if (role === 'cheek_guard') {
    const side = offsetMm.x >= 0 ? 1 : -1; lon0 = side * 90 - 32; lon1 = side * 90 + 32; lat0 = -56; lat1 = 14; nu = 10; nv = 8;
  } else if (role === 'neck_guard') { lon0 = 115; lon1 = 245; lat0 = -70; lat1 = -12; nu = 14; nv = 6; }
  else if (role === 'lining') {
    const sp = G.sphere(1, 14, 10); return G.trs(sp, null, null, [rx, ry, rz]);
  }
  const fn = (u, v) => ell(lerp(lon0, lon1, u), lerp(lat0, lat1, v));
  return G.shellGeo(nu, nv, fn, 0.008, { center: [0, 0, 0], wrapU: lon1 - lon0 >= 359.9, uvFn: (a, b) => [a * 2, b] });
}

function buildHelmV83(ctx, shapeId) {
  const { THREE, G, anchors, kit } = ctx;
  const M = matsOf(THREE, kit);
  const shape = HELM_SHAPES_V49.find((h) => h.id === shapeId);
  if (!shape) throw new Error('buildHelmV83: unknown helm shape ' + shapeId);
  const H = anchors.head;
  const hc0 = [0, H.minY + H.hy, (H.minZ + H.maxZ) * 0.5];
  const an = shape.anchorMm || { x: 0, y: 0, z: 0 };
  const base = [hc0[0] + an.x / 1000, hc0[1] + 0.010 + an.y / 1000, hc0[2] - 0.004 + an.z / 1000];
  const items = [];
  // 속이 비지 않게 어두운 내피 — 얼굴/머리 뒤쪽이 검게 채워진다
  {
    const lin = G.sphere(1, 16, 10);
    G.trs(lin, [base[0], base[1], base[2]], null, [Math.min(0.108, H.hx + 0.014), Math.min(0.128, H.hy + 0.012), Math.min(0.112, H.hz + 0.012)]);
    items.push({ geo: lin, mat: M.dark });
  }
  for (const part of shape.parts) {
    const qty = part.quantity || 1;
    for (let k = 0; k < qty; k++) {
      const ang = qty > 1 ? (k / qty) * Math.PI * 2 : 0;
      const off = rotY([part.offsetMm.x / 1000, part.offsetMm.y / 1000, part.offsetMm.z / 1000], ang);
      const pos = [base[0] + off[0], base[1] + off[1], base[2] + off[2]];
      const rot = [part.rotationDeg.x * DEG, part.rotationDeg.y * DEG + ang, part.rotationDeg.z * DEG];
      const p = Object.assign({ _silhouette: shape.silhouette }, part);
      const geo = helmPrimGeo(THREE, G, p, part.offsetMm);
      G.trs(geo, pos, rot, null);
      items.push({ geo, mat: helmMat(THREE, kit, part.material) });
    }
  }
  const group = packItems(THREE, G, items);
  group.name = 'V83_helm_' + shapeId;
  return [{ bone: 'DEF-head', group }];
}

/* ═══════════════════════ 갑옷 6종 (QQQ2 armor_shapes_v49) ═══════════════════════ */
const ARMOR_BY_ID = new Map(listArmorShapes().map((a) => [a.id, a]));

function torsoShellV83(THREE, G, dims, silhouette, thickness, yBottom, yTop, colorMat) {
  const rx = dims.width / 2 * 0.88, rz = dims.depth / 2 * 0.9;
  const e = silhouette === 'angular' ? 0.72 : (silhouette === 'bulky' ? 0.8 : 0.88);
  const fn = (u, v) => {
    const a = u * Math.PI * 2;
    const y = lerp(yBottom, yTop, v);
    const prof = 0.9 + 0.16 * Math.sin(Math.PI * clamp(v * 0.92 + 0.04, 0, 1)) - 0.1 * Math.pow(v, 3);
    const s = Math.sin(a), c = Math.cos(a);
    return [rx * prof * Math.sign(s) * Math.pow(Math.abs(s), e), y, 0.004 + rz * prof * Math.sign(c) * Math.pow(Math.abs(c), e)];
  };
  const nu = silhouette === 'angular' ? 14 : 26;
  const geo = G.shellGeo(nu, 12, fn, thickness, { center: [0, (yBottom + yTop) / 2, 0.004], wrapU: true, uvFn: (a, b) => [a * 4, b * 2] });
  const items = [{ geo, mat: colorMat }];
  return { items, fn, rx, rz, e };
}

function buildArmorChestV83(ctx, armorId) {
  const { THREE, G, kit } = ctx;
  const def = ARMOR_BY_ID.get(armorId);
  if (!def) throw new Error('buildArmorChestV83: unknown armor ' + armorId);
  const comp = def.components[0];
  const dims = comp.dimensionsM;
  const bodyMat = armorMat(THREE, kit, comp.material, comp.colorHex, comp.trimColorHex, def.emissive);
  const trimMat = armorMat(THREE, kit, comp.parts && comp.parts.some((p) => p.material === 'brass') ? 'brass' : comp.material === 'gilded-steel' ? 'brass' : 'steel-plate', comp.trimColorHex, comp.colorHex, def.emissive * 0.6);
  const gemMat = matsOf(THREE, kit).gemSapphire;
  const yTop = 1.535, yBottom = yTop - dims.height;
  const { items, fn, rx, rz } = torsoShellV83(THREE, G, dims, comp.silhouette, 0.012, yBottom, yTop, bodyMat);
  const V = G.V3;
  const add = (geo, mat) => items.push({ geo, mat });
  const edge = (vv, r, mat, scale) => {
    const pts = [];
    for (let i = 0; i <= 32; i++) { const p = fn(i / 32, vv); pts.push(V(p[0] * (scale || 1.02), p[1], 0.004 + (p[2] - 0.004) * (scale || 1.02))); }
    add(G.tube(pts, r, 44, 6, { closed: true }), mat);
  };
  edge(0.06, 0.0062, trimMat, 1.025);
  edge(0.94, 0.0058, trimMat, 1.02);

  // 실루엣별 디테일
  if (comp.silhouette === 'layered') {
    for (const vv of [0.28, 0.52, 0.76]) edge(vv, 0.0042, trimMat, 1.012);
  } else if (comp.silhouette === 'angular') {
    // 각진 룬 경갑 — 어깨~가슴 대각 룬 선 2줄 + 흉부 룬 판
    for (const s of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= 8; i++) { const vv = lerp(0.2, 0.86, i / 8); const u = 0.5 + s * 0.16 * (1 - 0.4 * i / 8); const p = fn(u, vv); pts.push(V(p[0] * 1.03, p[1], 0.004 + (p[2] - 0.004) * 1.03)); }
      add(G.tube(pts, 0.0052, 20, 5), trimMat);
    }
    const gem = G.sphere(1, 4, 2); G.trs(gem, [0, yTop - dims.height * 0.34, rz * 0.98], [0, 0, Math.PI / 4], [0.024, 0.032, 0.012]);
    add(gem, gemMat);
  } else if (comp.silhouette === 'bulky' || comp.silhouette === 'ceremonial') {
    // 판금 능선(중앙 흉판 줄기) + 금장 목깃
    const pts = [];
    for (let i = 0; i <= 10; i++) { const vv = lerp(0.1, 0.92, i / 10); const p = fn(0.5, vv); pts.push(V(p[0], p[1], p[2] + 0.008)); }
    add(G.tube(pts, 0.009, 22, 6), trimMat);
    const collar = G.torus(0.104, 0.012, 6, 24); G.trs(collar, [0, yTop - 0.008, 0.004], [Math.PI / 2, 0, 0]);
    add(collar, trimMat);
  } else if (comp.silhouette === 'slim' || comp.silhouette === 'fitted') {
    // 옷깃/가슴 끈 장식
    for (const s of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= 6; i++) { const vv = lerp(0.55, 0.9, i / 6); const u = 0.5 + s * 0.1; const p = fn(u, vv); pts.push(V(p[0] * 1.02, p[1], 0.004 + (p[2] - 0.004) * 1.02)); }
      add(G.tube(pts, 0.0042, 14, 5), trimMat);
    }
  }
  // 가슴 엠블럼(금장 원판 + 보석) — ceremonial/gilded 는 더 크게
  {
    const ce = comp.silhouette === 'ceremonial' ? 1.25 : (comp.silhouette === 'bulky' ? 1.0 : 0.72);
    const cy = yTop - dims.height * 0.30;
    const disc = G.cyl(0.05 * ce, 0.056 * ce, 0.014, 22); G.trs(disc, [0, cy, rz * 0.94 + 0.006], [Math.PI / 2, 0, 0]);
    add(disc, trimMat);
    const ring = G.torus(0.04 * ce, 0.0062, 6, 20); G.trs(ring, [0, cy, rz * 0.94 + 0.014], [0, 0, 0]);
    add(ring, trimMat);
    const gem = G.sphere(1, 4, 2); G.trs(gem, [0, cy, rz * 0.94 + 0.02], [0, 0, Math.PI / 4], [0.018 * ce, 0.022 * ce, 0.01]);
    add(gem, comp.material === 'rune-alloy' ? matsOf(THREE, kit).runeStone : comp.material === 'gilded-steel' ? matsOf(THREE, kit).gemRuby : gemMat);
  }
  const group = packItems(THREE, G, items);
  group.name = 'V83_armor_' + armorId;
  // 낮은 폴드(스커트)는 spine002 에 — chainmail/plate 는 아래층 추가
  const parts = [{ bone: 'DEF-spine003', group }];
  if (comp.silhouette === 'layered' || comp.silhouette === 'bulky' || comp.silhouette === 'ceremonial') {
    const skirtItems = [];
    const skirtTop = yBottom + 0.10, skirtBot = Math.max(0.86, yBottom - 0.12);
    const sk = torsoShellV83(THREE, G, { width: dims.width * 0.95, depth: dims.depth * 0.95 }, comp.silhouette, 0.010, skirtBot, skirtTop, bodyMat);
    skirtItems.push(...sk.items);
    const p = [];
    for (let i = 0; i <= 32; i++) { const q = sk.fn(i / 32, 0.06); p.push(V(q[0] * 1.02, q[1], 0.004 + (q[2] - 0.004) * 1.02)); }
    skirtItems.push({ geo: G.tube(p, 0.005, 44, 6, { closed: true }), mat: trimMat });
    const g2 = packItems(THREE, G, skirtItems); g2.name = 'V83_armor_skirt_' + armorId;
    parts.push({ bone: 'DEF-spine002', group: g2 });
  }
  return parts;
}

function buildArmorShoulderV83(ctx, armorId, side) {
  const { THREE, G, anchors, kit } = ctx;
  const def = ARMOR_BY_ID.get(armorId);
  if (!def) throw new Error('buildArmorShoulderV83: unknown armor ' + armorId);
  const comp = def.components[1];
  const dims = comp.dimensionsM;
  const bodyMat = armorMat(THREE, kit, comp.material, comp.colorHex, comp.trimColorHex, def.emissive);
  const trimMat = armorMat(THREE, kit, comp.parts && comp.parts.some((p) => p.material === 'brass') ? 'brass' : 'steel-plate', comp.trimColorHex, comp.colorHex, def.emissive * 0.5);
  const S = side === 'L' ? anchors.armL.s : anchors.armR.s;
  const sign = side === 'L' ? 1 : -1;
  const items = [];
  const rxP = dims.width / 4 * (comp.silhouette === 'bulky' ? 0.92 : 0.86);
  const ryP = dims.height * (comp.silhouette === 'bulky' ? 0.62 : 0.72);
  const rzP = dims.depth / 2 * 0.72;
  const dome = new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  G.trs(dome, [S[0] + sign * 0.018, S[1] + 0.006, S[2]], [0, 0, -sign * 0.18], [rxP, ryP, rzP]);
  items.push({ geo: dome, mat: bodyMat });
  // 테두리 트림
  const ring = G.torus(1, 0.07, 6, 22);
  G.trs(ring, [S[0] + sign * 0.018, S[1] + 0.004, S[2]], [Math.PI / 2, 0, 0], [rxP * 0.99, rzP * 0.99, 0.09]);
  items.push({ geo: ring, mat: trimMat });
  // 계층(사슬)·각진(룬)·의전(금) — 윗줄 장식
  if (comp.silhouette === 'layered') {
    for (const k of [0.55, 0.82]) {
      const r2 = G.torus(1, 0.05, 6, 20);
      G.trs(r2, [S[0] + sign * 0.018, S[1] + 0.006 + ryP * k * 0.6, S[2]], [Math.PI / 2, 0, 0], [rxP * 0.94, rzP * 0.94, 0.07]);
      items.push({ geo: r2, mat: trimMat });
    }
  } else if (comp.silhouette === 'angular') {
    const spike = G.cyl(0.02, 0.5, 1, 8);
    G.trs(spike, [S[0] + sign * (rxP * 0.35), S[1] + 0.006 + ryP * 0.82, S[2]], [0, 0, -sign * 0.6], [0.045, 0.13, 0.045]);
    items.push({ geo: spike, mat: matsOf(THREE, kit).gemSapphire });
  } else if (comp.silhouette === 'ceremonial' || comp.silhouette === 'bulky') {
    const ridge = G.torus(1, 0.045, 6, 20);
    G.trs(ridge, [S[0] + sign * 0.018, S[1] + 0.006 + ryP * 0.5, S[2]], [Math.PI / 2, 0.2 * sign, 0], [rxP * 0.6, rzP * 0.6, 0.06]);
    items.push({ geo: ridge, mat: trimMat });
  }
  const group = packItems(THREE, G, items);
  group.name = 'V83_shoulder' + side + '_' + armorId;
  return [{ bone: side === 'L' ? 'DEF-upper_armL' : 'DEF-upper_armR', group }];
}

/* ═══════════════════════ 방패 6종 (QQQ3 shield_shapes_v49) ═══════════════════════ */
const SHIELD_BY_ID = new Map(SHIELD_SHAPES.map((s) => [s.id, s]));

function shieldHalfW(shape, w) {
  const hw = w / 2;
  if (shape === 'round' || shape === 'buckler' || shape === 'spiked_round') {
    return (v) => hw * Math.sqrt(Math.max(0, 1 - Math.pow(2 * clamp(v, 0.01, 0.99) - 1, 2)));
  }
  if (shape === 'tower') {
    return (v) => {
      let f = 1;
      if (v < 0.12) f = lerp(0.84, 1, v / 0.12);
      if (v > 0.86) f = Math.sqrt(Math.max(0.02, 1 - Math.pow((v - 0.86) / 0.14, 2)));
      return hw * f * 0.94;
    };
  }
  if (shape === 'kite') {
    const prof = [[0, 0.02], [0.05, 0.32], [0.16, 0.66], [0.34, 0.88], [0.58, 0.99], [0.78, 1.0], [0.92, 0.97], [1.0, 0.9]];
    return (v) => hw * G_curve1(prof, v);
  }
  // aegis
  const prof = [[0, 0.02], [0.05, 0.36], [0.16, 0.72], [0.36, 0.92], [0.62, 1.0], [0.82, 0.99], [0.94, 0.94], [1.0, 0.88]];
  return (v) => hw * G_curve1(prof, v);
}
function G_curve1(pts, x) {
  const n = pts.length;
  if (x <= pts[0][0]) return pts[0][1];
  if (x >= pts[n - 1][0]) return pts[n - 1][1];
  let i = 0; while (i < n - 2 && x > pts[i + 1][0]) i++;
  const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
  const t = (x - p1[0]) / (p2[0] - p1[0]);
  const m1 = (p2[1] - p0[1]) / Math.max(1e-6, p2[0] - p0[0]) * (p2[0] - p1[0]);
  const m2 = (p3[1] - p1[1]) / Math.max(1e-6, p3[0] - p1[0]) * (p2[0] - p1[0]);
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2;
}

function buildShieldV83(ctx, shieldId) {
  const { THREE, G, anchors, kit } = ctx;
  const M = matsOf(THREE, kit);
  const def = SHIELD_BY_ID.get(shieldId);
  if (!def) throw new Error('buildShieldV83: unknown shield ' + shieldId);
  const V = G.V3;
  const w = def.widthM, h = def.heightM, t = def.thicknessM, c = def.curvature;
  const halfW = shieldHalfW(def.shape, w);
  const yBot = -h * 0.42, yTop = h * 0.58;
  const midY = (yBot + yTop) / 2;
  const surfZ = (x, v) => {
    const nx = clamp(Math.abs(x) / Math.max(1e-6, halfW(v)), 0, 1);
    return c * 10 * (1 - Math.pow(nx, 1.7)) * 0.32 + c * 0.55 * Math.sin(v * Math.PI) - 0.02;
  };
  const surf = (u, v, off) => {
    const vv = clamp(v, 0.01, 0.99);
    const x = (u - 0.5) * 2 * halfW(vv);
    return [x, lerp(yBot, yTop, vv), surfZ(x, vv) + (off || 0)];
  };
  const bodyMat = shieldMat(THREE, kit, def.primaryMaterial);
  const rimMat = shieldMat(THREE, kit, def.rimMaterial);
  const accentMat = def.emblem === 'rune_circle' ? M.runeStone : (def.emblem === 'aegis_sun' || def.emblem === 'sanctuary_cross' ? M.gold : M.brass);
  const gemMat = def.emblem === 'rune_circle' ? M.runeStone : (def.emblem === 'aegis_sun' ? M.gemRuby : M.gemSapphire);
  const items = [];
  const add = (geo, mat) => items.push({ geo, mat });

  // 본체 셸
  add(G.shellGeo(30, 18, (u, v) => surf(u, v, 0), Math.max(0.016, t * 0.55), { center: [0, midY, -0.08], uvFn: (a, b) => [a * 2, b * 2] }), bodyMat);
  // 안쪽 패드(가죽)
  add(G.shellGeo(18, 12, (u, v) => { const p = surf(0.5 + (u - 0.5) * 0.72, 0.12 + v * 0.76, 0); return [p[0], p[1], p[2] - t * 0.5 - 0.004]; }, 0.008, { center: [0, midY, -0.08], flipNormal: true }), M.leatherDark);

  // 외곽 테두리
  const outline = [];
  const N = 26;
  const sample = (u, v) => { const p = surf(u, v, 0.002); return V(p[0], p[1], p[2]); };
  for (let i = 0; i <= N; i++) outline.push(sample(0.5 - 0.5 * Math.cos((i / N) * Math.PI / 2), 0.01));
  for (let i = 0; i <= N; i++) outline.push(sample(0.02, lerp(0.02, 0.98, i / N)));
  for (let i = 0; i <= N; i++) outline.push(sample(lerp(0.02, 0.98, i / N), 0.98));
  for (let i = 0; i <= N; i++) outline.push(sample(0.98, lerp(0.98, 0.02, i / N)));
  for (let i = 0; i <= N; i++) outline.push(sample(0.5 + 0.5 * Math.cos((i / N) * Math.PI / 2), 0.01));
  add(G.tube(outline, def.shape === 'tower' || def.shape === 'aegis' ? 0.013 : 0.011, 140, 8, { closed: true }), rimMat);

  // 리벳
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const u = 0.5 + 0.4 * Math.cos(a), v = 0.5 + 0.4 * Math.sin(a);
    const p = surf(u, v, 0.006);
    const rg = G.sphere(0.0072, 8, 6); G.trs(rg, p, null, [1, 1, 0.62]);
    add(rg, rimMat);
  }

  // 중앙 면(문양 필드)
  const faceMat = def.emblem === 'aegis_sun' ? M.goldDark : (def.shape === 'tower' ? M.steelDark : (def.shape === 'round' ? M.oak : M.steelDark));
  add(G.shellGeo(20, 12, (u, v) => surf(0.5 + (u - 0.5) * 0.8, 0.06 + v * 0.88, 0.005), 0.005, { center: [0, midY, -0.08] }), faceMat);

  // 엠블럼
  const es = clamp(def.emblemScale, 0.15, 0.85);
  const ex = 0, ey = lerp(yBot, yTop, 0.56), ez = surfZ(0, 0.56) + 0.014;
  const er = es * (w / 2);
  if (def.emblem === 'iron_boss' || def.emblem === 'central_boss') {
    const disc = G.cyl(er, er * 1.06, 0.018, 22); G.trs(disc, [ex, ey, ez], [Math.PI / 2, 0, 0]); add(disc, rimMat);
    const dome = G.sphere(0.72, 16, 10); G.trs(dome, [ex, ey, ez + 0.008], null, [er, er, er * 0.55]); add(dome, def.emblem === 'central_boss' ? rimMat : M.iron);
    const ring = G.torus(er * 0.86, 0.008, 6, 22); G.trs(ring, [ex, ey, ez + 0.012]); add(ring, rimMat);
  } else if (def.emblem === 'tower_crest') {
    const b1 = G.box(er * 0.55, er * 1.35, 0.012); G.trs(b1, [ex, ey, ez]); add(b1, rimMat);
    for (const dx of [-0.36, 0, 0.36]) { const b2 = G.box(er * 0.24, er * 0.34, 0.012); G.trs(b2, [ex + dx * er, ey + er * 0.78, ez]); add(b2, rimMat); }
    const base = G.box(er * 1.2, er * 0.16, 0.014); G.trs(base, [ex, ey - er * 0.58, ez]); add(base, rimMat);
  } else if (def.emblem === 'sanctuary_cross') {
    const v1 = G.box(er * 0.26, er * 1.5, 0.012); G.trs(v1, [ex, ey, ez]); add(v1, accentMat);
    const h1 = G.box(er * 1.1, er * 0.26, 0.012); G.trs(h1, [ex, ey + er * 0.28, ez]); add(h1, accentMat);
    const gem = G.sphere(1, 4, 2); G.trs(gem, [ex, ey + er * 0.28, ez + 0.012], [0, 0, Math.PI / 4], [er * 0.24, er * 0.24, er * 0.12]); add(gem, gemMat);
  } else if (def.emblem === 'rune_circle') {
    const r1 = G.torus(er * 0.72, 0.009, 6, 24); G.trs(r1, [ex, ey, ez]); add(r1, runeGlowOf(kit, THREE));
    const r2 = G.torus(er * 0.42, 0.007, 6, 20); G.trs(r2, [ex, ey, ez]); add(r2, runeGlowOf(kit, THREE));
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 4;
      const bar = G.box(er * 0.16, er * 0.5, 0.008); G.trs(bar, [ex + Math.cos(a) * er * 0.3, ey + Math.sin(a) * er * 0.3, ez], [0, 0, a + Math.PI / 2]); add(bar, M.runeStone);
    }
  } else {
    // aegis_sun
    const disc = G.cyl(er * 0.5, er * 0.56, 0.016, 22); G.trs(disc, [ex, ey, ez], [Math.PI / 2, 0, 0]); add(disc, accentMat);
    const gem = G.sphere(1, 4, 2); G.trs(gem, [ex, ey, ez + 0.012], [0, 0, Math.PI / 4], [er * 0.3, er * 0.3, er * 0.14]); add(gem, gemMat);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const ray = G.box(er * 0.34, er * 0.1, 0.01); G.trs(ray, [ex + Math.cos(a) * er * 0.86, ey + Math.sin(a) * er * 0.86, ez], [0, 0, a]); add(ray, accentMat);
    }
    const ring = G.torus(er * 0.66, 0.008, 6, 24); G.trs(ring, [ex, ey, ez + 0.004]); add(ring, accentMat);
  }

  // 가시(가시 룬 방패)
  if ((def.spikeCount || 0) > 0) {
    for (let k = 0; k < def.spikeCount; k++) {
      const a = (k / def.spikeCount) * Math.PI * 2;
      const rx = (w / 2) * 0.92, ry = (h / 2) * 0.92;
      const sx0 = Math.cos(a) * rx, sy0 = midY + Math.sin(a) * ry;
      const sp = G.cyl(0.008, 0.5, 1, 8);
      G.trs(sp, [sx0, sy0, -0.01], [0, 0, a - Math.PI / 2], [0.042, 0.12, 0.042]);
      add(sp, rimMat);
    }
  }

  // 뒤쪽 — 팔 스트랩 2개 + 손잡이
  for (const dy of [0.12, -0.12]) {
    const st = G.box(w * 0.62, 0.032, 0.012); G.trs(st, [0, midY + dy * h, -t * 0.5 - 0.02]); add(st, M.leatherDark);
  }
  { const hd = G.cyl(0.018, 0.018, 0.14, 10); G.trs(hd, [0, midY, -t * 0.5 - 0.055], [0, 0, Math.PI / 2]); add(hd, M.leather); }

  // 부착 행렬 — GD2 카이트 실드와 동일(Idle 포즈에서 뾰족한 끝 아래 · 넓은 윗변 위)
  const L = anchors.armL;
  const Mx = new THREE.Matrix4().makeBasis(V(0, 0, -1), V(-1, 0, 0), V(0, 1, 0));
  Mx.setPosition(0.585, L.e[1] + 0.082, L.e[2] - 0.02);
  for (const it of items) it.geo.applyMatrix4(Mx);

  const group = packItems(THREE, G, items);
  group.name = 'V83_shield_' + shieldId;
  return [{ bone: 'DEF-handL', group }];
}

function runeGlowOf(kit, THREE) {
  return getMat(THREE, kit, 'shield_rune_glow', { color: 0x3c7d9c, metalness: 0.2, roughness: 0.4, envMapIntensity: 0.3, emissive: 0x1f6886, emissiveIntensity: 0.5 });
}

/* ═══════════════════════ 장갑·장화 (QQQ4 boots_gloves_shapes_v49) ═══════════════════════ */
const GB_BY_ID = new Map(BOOTS_GLOVES_CATALOG.map((it) => [it.id, it]));

function buildGlovesV83(ctx, itemId, side) {
  const { THREE, G, anchors, kit } = ctx;
  const M = matsOf(THREE, kit);
  const item = GB_BY_ID.get(itemId);
  if (!item) throw new Error('buildGlovesV83: unknown gloves ' + itemId);
  const A = side === 'L' ? anchors.armL : anchors.armR;
  const sign = side === 'L' ? 1 : -1;
  const mat = gbMat(THREE, kit, item);
  const trim = item.material === 'steel' ? M.brass : (item.material === 'rune' ? M.silver : (item.material === 'leather' ? M.leatherDark : M.cloth));
  const W = A.w; // 손목
  const hand = A.hand;
  const E = A.e;
  const dx = W[0] - E[0], dy = W[1] - E[1], dz = W[2] - E[2];
  const dl = Math.hypot(dx, dy, dz) || 1;
  const dir = [dx / dl, dy / dl, dz / dl];
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dir[0], dir[1], dir[2]));
  const armItems = [], handItems = [];
  const put = (list, geo, mat2, pos, quat) => { G.trs(geo, pos, quat || null, null); list.push({ geo, mat: mat2 }); };
  // 소매/커프 (전완)
  const cuffLen = item.material === 'cloth' ? 0.085 : item.material === 'leather' ? 0.105 : item.material === 'steel' ? 0.13 : 0.145;
  const cuffR = item.material === 'cloth' ? 0.050 : item.material === 'leather' ? 0.055 : item.material === 'steel' ? 0.062 : 0.066;
  const cuffPos = [W[0] - dir[0] * cuffLen * 0.55, W[1] - dir[1] * cuffLen * 0.55, W[2] - dir[2] * cuffLen * 0.55];
  const cuff = G.cyl(cuffR * 0.94, cuffR, cuffLen, 14);
  put(armItems, cuff, mat, cuffPos, q);
  // 커프 트림 링
  if (item.material !== 'cloth') {
    const ring = G.torus(cuffR * 1.01, 0.007, 6, 18);
    ring.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(dir[0], dir[1], dir[2])));
    ring.translate(W[0] - dir[0] * 0.015, W[1] - dir[1] * 0.015, W[2] - dir[2] * 0.015);
    armItems.push({ geo: ring, mat: trim });
  }
  // 손등 장갑 본체
  const palm = G.sphere(1, 12, 8);
  G.trs(palm, [hand[0], hand[1] + 0.004, hand[2]], null, [0.052, 0.060, 0.044]);
  handItems.push({ geo: palm, mat });
  // 손가락 덮개(반원통)
  const fingers = G.cyl(0.5, 0.5, 1, 12);
  G.trs(fingers, [hand[0] + sign * 0.04, hand[1] + 0.002, hand[2] + 0.01], [0, 0, Math.PI / 2], [0.085, 0.078, 0.062]);
  handItems.push({ geo: fingers, mat });
  if (item.components.includes('knuckle_plate')) {
    const kp = G.box(0.07, 0.036, 0.09); G.trs(kp, [hand[0] + sign * 0.015, hand[1] + 0.036, hand[2] + 0.018]); handItems.push({ geo: kp, mat: trim });
    const kp2 = G.sphere(1, 10, 8); G.trs(kp2, [hand[0] + sign * 0.015, hand[1] + 0.046, hand[2] + 0.018], null, [0.04, 0.022, 0.05]); handItems.push({ geo: kp2, mat });
  }
  if (item.components.includes('wrist_strap')) {
    const st = G.torus(cuffR * 1.05, 0.008, 6, 18);
    st.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(dir[0], dir[1], dir[2])));
    st.translate(W[0] - dir[0] * 0.05, W[1] - dir[1] * 0.05, W[2] - dir[2] * 0.05);
    armItems.push({ geo: st, mat: trim });
  }
  if (item.components.includes('rune_inlay')) {
    const ri = G.box(0.045, 0.012, 0.055); G.trs(ri, [hand[0] + sign * 0.015, hand[1] + 0.058, hand[2] + 0.018]); handItems.push({ geo: ri, mat: runeGlowOf(kit, THREE) });
  }
  const gArm = packItems(THREE, G, armItems); gArm.name = 'V83_glovesArm_' + side + '_' + itemId;
  const gHand = packItems(THREE, G, handItems); gHand.name = 'V83_glovesHand_' + side + '_' + itemId;
  return [
    { bone: side === 'L' ? 'DEF-forearmL' : 'DEF-forearmR', group: gArm },
    { bone: side === 'L' ? 'DEF-handL' : 'DEF-handR', group: gHand },
  ];
}

function buildBootsV83(ctx, itemId, side) {
  const { THREE, G, anchors, kit } = ctx;
  const M = matsOf(THREE, kit);
  const item = GB_BY_ID.get(itemId);
  if (!item) throw new Error('buildBootsV83: unknown boots ' + itemId);
  const Lg = side === 'L' ? anchors.legL : anchors.legR;
  const sign = side === 'L' ? 1 : -1;
  const mat = gbMat(THREE, kit, item);
  const trim = item.material === 'steel' ? M.brass : (item.material === 'rune' ? M.silver : (item.material === 'leather' ? M.leatherDark : M.cloth));
  const K = Lg.k, A = Lg.a;
  const cx = A[0] || sign * 0.092, cz = A[2] || 0.006;
  const shinTop = K[1] - 0.02, shinBot = A[1] + 0.035;
  const shinH = Math.max(0.16, shinTop - shinBot);
  const shinMidY = (shinTop + shinBot) / 2;
  const rShin = item.material === 'cloth' ? 0.070 : item.material === 'leather' ? 0.075 : item.material === 'steel' ? 0.083 : 0.086;
  const armItems = [], footItems = [];
  // 정강이
  const shin = G.cyl(rShin * 0.92, rShin * 1.02, shinH, 14);
  G.trs(shin, [cx, shinMidY, cz]);
  armItems.push({ geo: shin, mat });
  if (item.material !== 'cloth') {
    const ring = G.torus(rShin * 1.01, 0.007, 6, 18); G.trs(ring, [cx, shinTop - 0.015, cz], [Math.PI / 2, 0, 0]);
    armItems.push({ geo: ring, mat: trim });
  }
  if (item.components.includes('shin_plate')) {
    const plate = G.box(rShin * 1.5, shinH * 0.72, 0.05);
    G.trs(plate, [cx, shinMidY + 0.01, cz + rShin * 0.78]);
    armItems.push({ geo: plate, mat });
    const ridge = G.box(0.026, shinH * 0.66, 0.02);
    G.trs(ridge, [cx, shinMidY + 0.01, cz + rShin * 0.78 + 0.032]);
    armItems.push({ geo: ridge, mat: trim });
  }
  if (item.material === 'steel' || item.material === 'rune') {
    const cop = G.sphere(1, 12, 8); G.trs(cop, [cx, K[1] - 0.012, cz + 0.02], null, [rShin * 1.06, rShin * 0.86, rShin * 1.04]);
    armItems.push({ geo: cop, mat });
  }
  if (item.components.includes('ankle_strap')) {
    const st = G.torus(rShin * 1.03, 0.009, 6, 18); G.trs(st, [cx, shinBot + 0.02, cz], [Math.PI / 2, 0, 0]);
    armItems.push({ geo: st, mat: trim });
  }
  if (item.components.includes('rune_inlay')) {
    const ri = G.box(0.03, shinH * 0.56, 0.014); G.trs(ri, [cx, shinMidY + 0.01, cz + rShin * 0.78 + 0.046]);
    armItems.push({ geo: ri, mat: runeGlowOf(kit, THREE) });
  }
  // 발 — 발등 덮개 + 앞코 + 밑창
  const footLen = item.material === 'cloth' ? 0.22 : 0.25;
  const toe = G.sphere(1, 12, 8);
  G.trs(toe, [cx, A[1] - 0.01, cz + footLen * 0.42], null, [0.055, 0.048, footLen * 0.56]);
  footItems.push({ geo: toe, mat });
  const cap = G.sphere(1, 10, 8);
  G.trs(cap, [cx, A[1] - 0.008, cz + footLen * 0.80], null, [0.056, 0.044, 0.062]);
  footItems.push({ geo: cap, mat: item.material === 'steel' || item.material === 'rune' ? trim : mat });
  const sole = G.box(0.115, 0.026, footLen);
  G.trs(sole, [cx, A[1] - 0.052, cz + footLen * 0.42]);
  footItems.push({ geo: sole, mat: M.dark });
  const gArm = packItems(THREE, G, armItems); gArm.name = 'V83_bootsShin_' + side + '_' + itemId;
  const gFoot = packItems(THREE, G, footItems); gFoot.name = 'V83_bootsFoot_' + side + '_' + itemId;
  return [
    { bone: side === 'L' ? 'DEF-shinL' : 'DEF-shinR', group: gArm },
    { bone: side === 'L' ? 'DEF-footL' : 'DEF-footR', group: gFoot },
  ];
}

/* ═══════════════════════ 무기 6종 (GG2 items_3d_weapons_pack2) ═══════════════════════ */
function weaponPartGeo(THREE, G, part) {
  const sx = part.size[0], sy = part.size[1], sz = part.size[2];
  switch (part.shape) {
    case 'box': return G.box(sx, sy, sz);
    case 'cylinder': { const g = G.cyl(0.5, 0.5, 1, 14); return G.trs(g, null, null, [sx, sy, sz]); }
    case 'cone': { const g = G.cyl(0.02, 0.5, 1, 12); return G.trs(g, null, null, [sx, sy, sz]); }
    case 'sphere': { const g = G.sphere(0.5, 14, 10); return G.trs(g, null, null, [sx, sy, sz]); }
    case 'torus': { const g = G.torus(0.5, 0.06, 6, 20); return G.trs(g, null, null, [sx / 1.12, sy / 1.12, Math.max(0.004, sz) / 0.12]); }
    case 'prism': { const g = G.cyl(0.5, 0.5, 1, 6); return G.trs(g, null, null, [sx, sy, sz]); }
    case 'disc': { const g = G.cyl(0.5, 0.5, 1, 18); return G.trs(g, null, null, [sx, sz, sy]); }
    case 'wedge': {
      const rings = [
        { y: -sy * 0.5, rx: sx * 0.22, rz: sz * 0.5, p: 1.8 },
        { y: -sy * 0.12, rx: sx * 0.42, rz: sz * 0.5, p: 1.8 },
        { y: sy * 0.25, rx: sx * 0.5, rz: sz * 0.45, p: 1.6 },
        { y: sy * 0.5, rx: sx * 0.16, rz: sz * 0.35, p: 1.4 },
      ];
      return G.loftY(rings, 8, { tileU: 1, tileV: 1 });
    }
    default: return G.box(sx, sy, sz);
  }
}

function buildWeaponV83(ctx, weaponId) {
  const { THREE, G, anchors, kit } = ctx;
  const got = getWeapon(weaponId);
  if (!got || !got.ok) throw new Error('buildWeaponV83: unknown weapon ' + weaponId);
  const def = got.weapon;
  const glowByPart = new Map((def.glowCores || []).map((g) => [g.partId, g]));
  const R = anchors.armR, L = anchors.armL;
  const O = [R.hand[0], R.hand[1] + 0.006, R.hand[2]];
  const OL = [L.hand[0], L.hand[1] + 0.006, L.hand[2]];
  const mainItems = [], offItems = [];
  for (const part of def.parts) {
    const glow = glowByPart.get(part.id);
    const mat = weaponMat(THREE, kit, part.materialCode, glow ? glow.color : null);
    const geo = weaponPartGeo(THREE, G, part);
    const isOff = part.parentSocket === 'L_ShieldSocket';
    const origin = isOff ? OL : O;
    const p = part.position;
    const rot = part.rotationEuler || [0, 0, 0];
    G.trs(geo, [origin[0] + p[0], origin[1] + p[1], origin[2] + p[2]], rot, null);
    (isOff ? offItems : mainItems).push({ geo, mat });
  }
  const gMain = packItems(THREE, G, mainItems); gMain.name = 'V83_weapon_' + weaponId;
  const out = [{ bone: 'DEF-handR', group: gMain }];
  if (offItems.length) {
    const gOff = packItems(THREE, G, offItems); gOff.name = 'V83_weaponOff_' + weaponId;
    out.push({ bone: 'DEF-handL', group: gOff });
  }
  return out;
}

/* ═══════════════════════ 레지스트리 등록 ═══════════════════════ */
export function registerGearVarietyV83(ctxKit) {
  const { THREE, G, kit } = ctxKit;
  const registry = ctxKit.registry || (kit && kit.__gearRegistry);
  if (!registry) throw new Error('registerGearVarietyV83: registry(kit.__gearRegistry) 필요');
  const reg = (cls, slot, blockId, label, build) => {
    registry[cls] = registry[cls] || {};
    registry[cls][slot] = registry[cls][slot] || {};
    registry[cls][slot][blockId] = { blockId, slot, cls, label, v83: true, build };
  };
  const classes = ['warrior', 'archer', 'mage'];
  for (const cls of classes) {
    for (const id of V83_SHAPES.helm) reg(cls, 'helm', V83_BLOCK.helm[id], 'v83 투구 ' + id, (ctx) => buildHelmV83(ctx, id));
    for (const id of V83_SHAPES.armor) {
      reg(cls, 'chest', V83_BLOCK.armor[id], 'v83 갑옷 ' + id, (ctx) => buildArmorChestV83(ctx, id));
      reg(cls, 'shoulderL', V83_BLOCK.shoulderL[id], 'v83 견갑 L ' + id, (ctx) => buildArmorShoulderV83(ctx, id, 'L'));
      reg(cls, 'shoulderR', V83_BLOCK.shoulderR[id], 'v83 견갑 R ' + id, (ctx) => buildArmorShoulderV83(ctx, id, 'R'));
    }
    for (const id of V83_SHAPES.shield) reg(cls, 'offhandL', V83_BLOCK.shield[id], 'v83 방패 ' + id, (ctx) => buildShieldV83(ctx, id));
    for (const id of V83_SHAPES.gloves) {
      reg(cls, 'gauntletL', V83_BLOCK.glovesL[id], 'v83 장갑 L ' + id, (ctx) => buildGlovesV83(ctx, id, 'L'));
      reg(cls, 'gauntletR', V83_BLOCK.glovesR[id], 'v83 장갑 R ' + id, (ctx) => buildGlovesV83(ctx, id, 'R'));
    }
    for (const id of V83_SHAPES.boots) {
      reg(cls, 'greaveL', V83_BLOCK.bootsL[id], 'v83 장화 L ' + id, (ctx) => buildBootsV83(ctx, id, 'L'));
      reg(cls, 'greaveR', V83_BLOCK.bootsR[id], 'v83 장화 R ' + id, (ctx) => buildBootsV83(ctx, id, 'R'));
    }
    for (const id of V83_SHAPES.weapon) reg(cls, 'weaponR', V83_BLOCK.weapon[id], 'v83 무기 ' + id, (ctx) => buildWeaponV83(ctx, id));
  }
  return registry;
}

export default Object.freeze({
  GEAR_VARIETY_V83_SOURCE, GEAR_VARIETY_V83_VERSION, V83_BLOCK,
  registerGearVarietyV83, v83BlockId,
});
