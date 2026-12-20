// RR3 독립 QA — hero_silhouette_parts_v44
// 실행: node medieval-guild/qa/test_hero_silhouette_parts_v44.js
import {
  HERO_SILHOUETTE_PARTS, CLASS_IDS, PART_KINDS, KIND_SOCKETS, PART_LIMITS,
  validatePart, validateCatalog, getPart, listParts, planEquip, VERIFICATION_LEVELS,
} from '../src/rpg/hero_silhouette_parts_v44.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.error(`FAIL: ${name}`); }
}
const clone = (o) => JSON.parse(JSON.stringify(o));
const base = () => clone(HERO_SILHOUETTE_PARTS[0]); // helm_warrior_horns (legendary)

// 카탈로그 기본
check('catalog valid', validateCatalog().ok);
check('catalog 12 parts', HERO_SILHOUETTE_PARTS.length === 12);
for (const c of CLASS_IDS) {
  for (const k of PART_KINDS) {
    check(`coverage ${c}/${k}`, HERO_SILHOUETTE_PARTS.some((p) => p.classId === c && p.kind === k));
  }
}
check('every part valid', HERO_SILHOUETTE_PARTS.every((p) => validatePart(p).ok));
check('legendary 4 with aura', HERO_SILHOUETTE_PARTS.filter((p) => p.grade === 'legendary').length === 4
  && HERO_SILHOUETTE_PARTS.filter((p) => p.grade === 'legendary').every((p) => typeof p.auraTag === 'string'));
check('non-legendary no aura', HERO_SILHOUETTE_PARTS.filter((p) => p.grade !== 'legendary').every((p) => p.auraTag === null));
check('aura unique', new Set(HERO_SILHOUETTE_PARTS.map((p) => p.auraTag).filter(Boolean)).size === 4);
for (const k of PART_KINDS) {
  const outlines = HERO_SILHOUETTE_PARTS.filter((p) => p.kind === k).map((p) => p.outline);
  check(`top-down outline distinct ${k}`, new Set(outlines).size === 4);
}
check('mobile<=desktop all axes', HERO_SILHOUETTE_PARTS.every((p) =>
  ['tris', 'verts', 'meshes'].every((a) => p.lod.mobile[a] <= p.lod.near[a])));
check('mobile meshes within cap', HERO_SILHOUETTE_PARTS.every((p) => p.lod.mobile.meshes <= PART_LIMITS.mobileMeshes));
check('cape expansion not persisted', KIND_SOCKETS.cape.expansionSlot === true && KIND_SOCKETS.cape.persist === false);
check('pauldron L/R sockets', KIND_SOCKETS.pauldron.sockets.length === 2);
check('verification levels separate', VERIFICATION_LEVELS.render.includes('not-verified')
  && VERIFICATION_LEVELS.device.includes('not-verified'));

// 조회/필터
check('getPart hit', getPart('helm_mage_crown')?.classId === 'mage');
check('getPart miss null', getPart('constructor') === null && getPart(123) === null && getPart(null) === null);
check('listParts class', listParts({ classId: 'rogue' }).parts.length === 3);
check('listParts kind', listParts({ kind: 'cape' }).parts.length === 4);
check('listParts grade', listParts({ grade: 'legendary' }).parts.length === 4);
check('listParts bad class rejected', !listParts({ classId: 'paladin' }).ok);
check('listParts archer rejected', !listParts({ classId: 'archer' }).ok);
check('listParts bad kind rejected', !listParts({ kind: 'shield' }).ok);

// 장착 계획
const warriorSet = planEquip('warrior', ['helm_warrior_horns', 'pauldron_warrior_spikes', 'cape_warrior_split']);
check('planEquip warrior set ok', warriorSet.ok && warriorSet.plan.length === 3);
check('planEquip cape not persisted', warriorSet.plan.find((x) => x.kind === 'cape').persist === false);
check('planEquip helm persisted', warriorSet.plan.find((x) => x.kind === 'helm').persist === true);
check('planEquip class mismatch', !planEquip('mage', ['helm_warrior_horns']).ok);
check('planEquip duplicate kind', !planEquip('warrior', ['helm_warrior_horns', 'helm_warrior_horns']).ok);
check('planEquip unregistered id', !planEquip('warrior', ['helm_nope']).ok);
check('planEquip empty', !planEquip('warrior', []).ok);
check('planEquip bad class', !planEquip('paladin', ['helm_warrior_horns']).ok);
check('planEquip non-array', !planEquip('warrior', 'helm_warrior_horns').ok);
check('planEquip sparse', !planEquip('warrior', ['helm_warrior_horns', , 'cape_warrior_split']).ok);
check('planEquip numeric id', !planEquip('warrior', [123]).ok);

// 반례: 오염 입력 fail-closed
check('null part', !validatePart(null).ok);
check('array part', !validatePart([]).ok);
check('empty catalog', !validateCatalog([]).ok);
check('non-array catalog', !validateCatalog({}).ok);
check('sparse catalog', !validateCatalog([HERO_SILHOUETTE_PARTS[0], , HERO_SILHOUETTE_PARTS[1]]).ok);
check('missing coverage catalog', !validateCatalog(clone(HERO_SILHOUETTE_PARTS).slice(0, 11)).ok);
{
  const dup = clone(HERO_SILHOUETTE_PARTS); dup[1].id = dup[0].id;
  check('duplicate id catalog', !validateCatalog(dup).ok);
  const dupAura = clone(HERO_SILHOUETTE_PARTS); dupAura[3].auraTag = dupAura[0].auraTag;
  check('duplicate aura catalog', !validateCatalog(dupAura).ok);
  const dupOutline = clone(HERO_SILHOUETTE_PARTS); dupOutline[3].outline = 'horns';
  check('duplicate helm outline catalog', !validateCatalog(dupOutline).ok);
}
{
  const p = base(); p.classId = 'paladin'; check('paladin rejected', !validatePart(p).ok);
  const p2 = base(); p2.classId = 'archer'; check('archer rejected', !validatePart(p2).ok);
  const p3 = base(); p3.classId = 'constructor'; check('prototype class rejected', !validatePart(p3).ok);
  const p4 = base(); p4.kind = 'shield'; check('unregistered kind', !validatePart(p4).ok);
  const p5 = base(); p5.outline = 'crown'; p5.kind = 'cape'; check('outline wrong for kind', !validatePart(p5).ok);
  const p6 = base(); p6.grade = 'mythic'; check('unregistered grade', !validatePart(p6).ok);
  const p7 = base(); p7.skinTag = 'skin_matte'; check('skin tag wrong grade', !validatePart(p7).ok);
  const p8 = base(); p8.auraTag = null; check('legendary without aura', !validatePart(p8).ok);
  const p9 = base(); p9.grade = 'epic'; p9.skinTag = 'skin_gilded'; check('non-legendary with aura', !validatePart(p9).ok);
  const p10 = base(); p10.auraTag = 'aura_nope'; check('unregistered aura', !validatePart(p10).ok);
  const p11 = base(); p11.name = 123; check('numeric name', !validatePart(p11).ok);
  const p12 = base(); p12.name = '   '; check('blank name', !validatePart(p12).ok);
  const p13 = base(); p13.id = 'Helm Bad'; check('bad id', !validatePart(p13).ok);
  const p14 = base(); p14.stdCode = 'helm_horns'; check('bad std code', !validatePart(p14).ok);
  const p15 = base(); p15.smoothingTag = 'smooth_nope'; check('unregistered smoothing', !validatePart(p15).ok);
}
{
  const p = base(); p.silhouette.widthM = Number.MAX_VALUE; check('huge width', !validatePart(p).ok);
  const p2 = base(); p2.silhouette.heightM = NaN; check('NaN height', !validatePart(p2).ok);
  const p3 = base(); p3.silhouette.depthM = 0; check('zero depth', !validatePart(p3).ok);
  const p4 = base(); p4.silhouette.widthM = Infinity; check('Infinity width', !validatePart(p4).ok);
  const p5 = base(); p5.socketPreset.offset = [10, 0, 0]; check('huge offset', !validatePart(p5).ok);
  const p6 = base(); p6.socketPreset.offset = [0, 0]; check('short offset', !validatePart(p6).ok);
  const p7 = base(); p7.socketPreset.rotationDeg = [0, 0, 999]; check('huge rotation', !validatePart(p7).ok);
  const p8 = base(); p8.socketPreset.scale = 100; check('huge scale', !validatePart(p8).ok);
  const p9 = base(); p9.socketPreset.scale = 0; check('zero scale', !validatePart(p9).ok);
}
{
  const p = base(); p.lod.mobile.meshes = 500; check('mobile meshes 500', !validatePart(p).ok);
  const p2 = base(); p2.lod.mobile.tris = p2.lod.near.tris + 1; check('mobile tris > desktop', !validatePart(p2).ok);
  const p3 = base(); p3.lod.mobile.verts = p3.lod.near.verts + 1; check('mobile verts > desktop', !validatePart(p3).ok);
  const p4 = base(); p4.lod.mid.tris = p4.lod.near.tris + 1; check('mid > near not monotonic', !validatePart(p4).ok);
  const p5 = base(); p5.lod.far.meshes = p5.lod.mid.meshes + 1; check('far > mid not monotonic', !validatePart(p5).ok);
  const p6 = base(); p6.lod.near.tris = PART_LIMITS.nearTris + 1; p6.lod.mid.tris = 1; p6.lod.far.tris = 1; p6.lod.mobile.tris = 1;
  check('near tris over cap', !validatePart(p6).ok);
  const p7 = base(); p7.lod.near.tris = 1.5; check('non-integer tris', !validatePart(p7).ok);
  const p8 = base(); delete p8.lod.mobile; check('missing mobile tier', !validatePart(p8).ok);
}
{
  // 던지는 getter는 실행 없이 거부
  let executed = false;
  const evil = base();
  Object.defineProperty(evil, 'name', { enumerable: true, get() { executed = true; throw new Error('boom'); } });
  check('throwing getter rejected', !validatePart(evil).ok);
  check('throwing getter not executed', executed === false);
  const evil2 = base();
  Object.defineProperty(evil2.lod, 'near', { enumerable: true, get() { executed = true; return {}; } });
  check('nested accessor rejected', !validatePart(evil2).ok && executed === false);
  const evil3 = { classId: 'warrior' };
  Object.defineProperty(evil3, 'kind', { enumerable: true, get() { executed = true; return 'helm'; } });
  check('filter accessor rejected', !listParts(evil3).ok && executed === false);
}

console.log(`hero_silhouette_parts_v44 QA: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
