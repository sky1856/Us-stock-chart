// test_equipment_3d_v43_catalog.js — KK3 자체 QA (MUSE).
// 실행: node medieval-guild/qa/test_equipment_3d_v43_catalog.js
// 데이터 정의 범위만 검증한다. 로드/렌더/장착 판정은 미검증.

import {
  VERIFICATION_LEVELS, EQUIPMENT_SOCKETS, EQUIPMENT_CATEGORIES,
  EQUIPMENT_RARITIES, CATEGORY_SOCKETS, STD_MATERIAL_CODES,
  ANISOTROPIC_METAL_CODES, ANISOTROPIC_PROFILES, SMOOTHING_TAGS,
  EQUIPMENT_LIMITS, EQUIPMENT_CATALOG,
  validateEquipment, validateCatalog, getEquipment, listEquipment,
  summarizeBudgets,
} from '../src/dungeon/equipment_3d_v43_catalog.js';

let passed = 0;
let failed = 0;
function check(name, cond) {
  if (cond) { passed += 1; } else { failed += 1; console.log(`FAIL: ${name}`); }
}
function clone(v) { return JSON.parse(JSON.stringify(v)); }

// --- 카탈로그 기본 ---
check('catalog >= 16', EQUIPMENT_CATALOG.length >= 16);
check('validateCatalog clean', validateCatalog().length === 0);
check('ids unique', new Set(EQUIPMENT_CATALOG.map((e) => e.id)).size === EQUIPMENT_CATALOG.length);
for (const c of EQUIPMENT_CATEGORIES) {
  check(`category covered: ${c}`, EQUIPMENT_CATALOG.some((e) => e.category === c));
  check(`category has legendary: ${c}`,
    EQUIPMENT_CATALOG.some((e) => e.category === c && e.rarity === 'legendary'));
  check(`category has rare: ${c}`,
    EQUIPMENT_CATALOG.some((e) => e.category === c && e.rarity === 'rare'));
}
for (const s of EQUIPMENT_SOCKETS) {
  check(`socket covered: ${s}`, EQUIPMENT_CATALOG.some((e) => e.sockets.includes(s)));
}
for (const r of EQUIPMENT_RARITIES) {
  check(`rarity present: ${r}`, EQUIPMENT_CATALOG.some((e) => e.rarity === r));
}

// --- 항목별 정합성 ---
for (const e of EQUIPMENT_CATALOG) {
  check(`${e.id} validates`, validateEquipment(clone(e)).length === 0);
  check(`${e.id} sockets match category`,
    JSON.stringify([...e.sockets].sort())
      === JSON.stringify([...CATEGORY_SOCKETS[e.category]].sort()));
  check(`${e.id} mirrored iff pauldron`, e.mirrored === (e.category === 'pauldron'));
  check(`${e.id} parts in range`,
    e.parts.length >= EQUIPMENT_LIMITS.minParts
    && e.parts.length <= EQUIPMENT_LIMITS.maxParts);
  for (const p of e.parts) {
    check(`${e.id}.${p.slot} std code known`, STD_MATERIAL_CODES.includes(p.stdCode));
    check(`${e.id}.${p.slot} anisotropic iff metal`,
      p.anisotropic === ANISOTROPIC_METAL_CODES.includes(p.stdCode));
    check(`${e.id}.${p.slot} smoothing tag known or null`,
      p.smoothingTag === null || SMOOTHING_TAGS.includes(p.smoothingTag));
  }
  const hasRune = e.parts.some((p) => p.stdCode === 'RUNE_GLOW');
  check(`${e.id} glow iff rune part`, hasRune === (e.glow !== null));
  if (e.glow) {
    check(`${e.id} bloom owner engine`, e.glow.bloomOwner === 'engine-vfx-bloom');
    check(`${e.id} glow intensity range`,
      e.glow.intensity > 0 && e.glow.intensity <= EQUIPMENT_LIMITS.glowIntensity[1]);
  }
  check(`${e.id} lod decreasing`,
    e.lod.lod0.tris > e.lod.lod1.tris && e.lod.lod1.tris > e.lod.mobile.tris);
  check(`${e.id} mobile ratio`,
    e.lod.mobile.tris / e.lod.lod0.tris <= EQUIPMENT_LIMITS.mobileTrisRatioMax);
  check(`${e.id} dispose ownership`,
    e.dispose.ownership === 'instance'
    && e.dispose.releaseInstanceOwnedOnce === true
    && e.dispose.preserveSharedPbrCache === true);
  check(`${e.id} frozen`, Object.isFrozen(e) && Object.isFrozen(e.parts)
    && Object.isFrozen(e.lod) && Object.isFrozen(e.sockets));
}

// --- 상수 ---
check('5 sockets', EQUIPMENT_SOCKETS.length === 5);
check('metal codes 3', ANISOTROPIC_METAL_CODES.length === 3);
for (const code of ANISOTROPIC_METAL_CODES) {
  const p = ANISOTROPIC_PROFILES[code];
  check(`profile ${code}`, p && p.aniso > 0 && p.pow > 0 && p.rim > 0 && p.rim <= 1);
}
check('verification levels distinguish',
  VERIFICATION_LEVELS[0].id === 'data-definition'
  && VERIFICATION_LEVELS[0].verifiedByThisModule === true
  && VERIFICATION_LEVELS.slice(1).every((v) => v.verifiedByThisModule === false));

// --- 조회 API ---
const first = EQUIPMENT_CATALOG[0];
check('getEquipment hit', getEquipment(first.id)?.id === first.id);
check('getEquipment copy frozen', Object.isFrozen(getEquipment(first.id)));
check('getEquipment unknown null', getEquipment('no_such_item') === null);
check('getEquipment bad type null', getEquipment(42) === null && getEquipment(null) === null);
check('getEquipment polluted id null', getEquipment('__proto__') === null);
check('list all', listEquipment().length === EQUIPMENT_CATALOG.length);
check('list weapon', listEquipment({ category: 'weapon' })
  .every((e) => e.category === 'weapon'));
check('list legendary', listEquipment({ rarity: 'legendary' })
  .every((e) => e.rarity === 'legendary'));
check('list by shield socket', listEquipment({ socket: 'L_ShieldSocket' })
  .every((e) => e.category === 'shield'));
check('list by pauldron socket', listEquipment({ socket: 'R_PauldronSocket' })
  .every((e) => e.category === 'pauldron' && e.mirrored));
check('list maxMobileTris', listEquipment({ maxMobileTris: 1500 })
  .every((e) => e.lod.mobile.tris <= 1500));
check('list empty result is array',
  Array.isArray(listEquipment({ maxMobileTris: 0 }))
  && listEquipment({ maxMobileTris: 0 }).length === 0);
check('list bad category null', listEquipment({ category: 'ring' }) === null);
check('list bad socket null', listEquipment({ socket: 'BackSocket' }) === null);
check('list unknown filter key null', listEquipment({ grade: 'x' }) === null);
check('list polluted filter null',
  listEquipment(JSON.parse('{"__proto__":{}}')) === null);
check('list non-object filter null', listEquipment('weapon') === null
  && listEquipment(null) === null && listEquipment([]) === null);
check('list bad maxMobileTris null', listEquipment({ maxMobileTris: -1 }) === null
  && listEquipment({ maxMobileTris: 1.5 }) === null
  && listEquipment({ maxMobileTris: NaN }) === null);

// --- 요약 ---
const summary = summarizeBudgets();
check('summary total', summary.total === EQUIPMENT_CATALOG.length);
check('summary category sum',
  Object.values(summary.byCategory).reduce((a, b) => a + b, 0) === summary.total);
check('summary socket coverage',
  EQUIPMENT_SOCKETS.every((s) => summary.bySocket[s] >= 1));
check('summary mobile < lod0', summary.mobileTris < summary.lod0Tris);
check('summary hypotheses flag', summary.numbersAreTestHypotheses === true);
check('summary frozen', Object.isFrozen(summary));

// --- 오염 입력 fail-closed (반례) ---
function mutated(fn) { const e = clone(first); fn(e); return validateEquipment(e); }
check('reject non-object', validateEquipment(null).length > 0
  && validateEquipment([]).length > 0 && validateEquipment('x').length > 0);
check('reject polluted key',
  validateEquipment(JSON.parse('{"__proto__":{}}')).length > 0);
check('reject unknown key', mutated((e) => { e.extra = 1; }).length > 0);
check('reject missing key', mutated((e) => { delete e.lod; }).length > 0);
check('reject bad id', mutated((e) => { e.id = 'Bad ID!'; }).length > 0);
check('reject bad category', mutated((e) => { e.category = 'ring'; }).length > 0);
// DOT 반례: 소켓 1개 항목 + 잘못된 분류 'constructor'에서 TypeError 없이 오류 배열.
check('reject prototype-key category without throw',
  ['constructor', 'toString', 'hasOwnProperty', 'prototype'].every((c) => {
    const errs = mutated((e) => { e.category = c; });
    return Array.isArray(errs) && errs.includes('bad-category');
  }));
check('reject bad rarity', mutated((e) => { e.rarity = 'common'; }).length > 0);
check('reject socket mismatch',
  mutated((e) => { e.sockets = ['HelmetSocket']; }).length > 0);
check('reject unknown socket',
  mutated((e) => { e.sockets = ['BackSocket']; }).length > 0);
check('reject duplicate socket',
  mutated((e) => { e.sockets = ['R_SwordSocket', 'R_SwordSocket']; }).length > 0);
check('reject mirrored mismatch', mutated((e) => { e.mirrored = true; }).length > 0);
check('reject too few parts', mutated((e) => { e.parts = [e.parts[0]]; }).length > 0);
check('reject unknown std code',
  mutated((e) => { e.parts[0].stdCode = 'PINE_WOOD'; }).length > 0);
check('reject anisotropic flip',
  mutated((e) => { e.parts[0].anisotropic = !e.parts[0].anisotropic; }).length > 0);
check('reject unknown smoothing tag',
  mutated((e) => { e.parts[0].smoothingTag = 'sparkle'; }).length > 0);
check('reject duplicate part slot',
  mutated((e) => { e.parts[1].slot = e.parts[0].slot; }).length > 0);
check('reject glow removed with rune part',
  mutated((e) => { e.glow = null; }).length > 0);
check('reject bad glow color',
  mutated((e) => { e.glow.color = 'red'; }).length > 0);
check('reject glow intensity 0',
  mutated((e) => { e.glow.intensity = 0; }).length > 0);
check('reject glow intensity NaN',
  mutated((e) => { e.glow.intensity = NaN; }).length > 0);
check('reject bloom owner change',
  mutated((e) => { e.glow.bloomOwner = 'self'; }).length > 0);
check('reject negative dimension',
  mutated((e) => { e.dimensionsM.h = -1; }).length > 0);
check('reject infinite offset',
  mutated((e) => { e.attachOffsetM.w = Infinity; }).length > 0);
check('reject lod not decreasing',
  mutated((e) => { e.lod.mobile.tris = e.lod.lod0.tris; }).length > 0);
check('reject mobile ratio high',
  mutated((e) => {
    e.lod.lod1.tris = e.lod.lod0.tris - 10;
    e.lod.mobile.tris = e.lod.lod0.tris - 20;
  }).length > 0);
check('reject fractional tris',
  mutated((e) => { e.lod.lod0.tris = 100.5; }).length > 0);
// DOT 반례: LOD0 메시 5개 항목의 mobile 메시 16개는 경량화 계약 위반.
check('reject mobile meshes above lod0',
  mutated((e) => { e.lod.mobile.meshes = 16; })
    .includes('lod-meshes-not-decreasing:mobile'));
check('reject lod1 meshes above lod0',
  mutated((e) => { e.lod.lod1.meshes = e.lod.lod0.meshes + 1; })
    .includes('lod-meshes-not-decreasing:lod1'));
check('reject mobile verts above lod1',
  mutated((e) => { e.lod.mobile.verts = e.lod.lod1.verts + 1; })
    .includes('lod-verts-not-decreasing:mobile'));
check('reject mobile meshes ratio high',
  mutated((e) => {
    e.lod.lod1.meshes = e.lod.lod0.meshes;
    e.lod.mobile.meshes = e.lod.lod0.meshes - 1;
  }).includes('mobile-meshes-ratio-too-high'));
check('reject mobile verts ratio high',
  mutated((e) => {
    e.lod.lod1.verts = e.lod.lod0.verts - 10;
    e.lod.mobile.verts = e.lod.lod0.verts - 20;
  }).includes('mobile-verts-ratio-too-high'));
check('reject dispose cache drop',
  mutated((e) => { e.dispose.preserveSharedPbrCache = false; }).length > 0);
check('reject catalog not array', validateCatalog('x').length > 0);
check('reject catalog too small', validateCatalog([clone(first)]).length > 0);
check('reject catalog duplicate id', (() => {
  const c = clone(EQUIPMENT_CATALOG); c[1].id = c[0].id;
  return validateCatalog(c).some((e) => e.startsWith('duplicate-id'));
})());
check('reject catalog missing socket coverage', (() => {
  const c = clone(EQUIPMENT_CATALOG).filter((e) => e.category !== 'shield');
  return validateCatalog(c).some((e) => e === 'socket-not-covered:L_ShieldSocket');
})());

console.log(`equipment_3d_v43_catalog QA: ${passed}/${passed + failed} PASS`);
if (failed > 0) process.exit(1);
