// test_accessory_pack4_v43.js — NN1 장신구 팩4 자체 QA (node 실행).
import {
  ACCESSORIES, VERIFICATION_LEVELS, ACCESSORY_CATEGORIES, EQUIP_SLOTS,
  STD_MATERIAL_CODES, ANISOTROPIC_METAL_CODES,
  validateAccessory, validateCatalog, getAccessory, listAccessories,
  composeAura, sampleGemGlow, disposePlan,
} from '../src/dungeon/accessory_pack4_v43.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass++; } else { fail++; console.log('FAIL', name); }
}
const clone = (v) => JSON.parse(JSON.stringify(v));

// 카탈로그 기본
check('catalog size 8', ACCESSORIES.length === 8);
check('catalog valid', validateCatalog(ACCESSORIES).ok);
check('verification levels', VERIFICATION_LEVELS.length === 4
  && VERIFICATION_LEVELS[0].verifiedByThisModule === true
  && VERIFICATION_LEVELS.slice(1).every((l) => l.verifiedByThisModule === false));
for (const cat of ACCESSORY_CATEGORIES) {
  check(`category ${cat} present`, ACCESSORIES.some((a) => a.category === cat));
}
check('rarities rare+legendary', ACCESSORIES.some((a) => a.rarity === 'rare')
  && ACCESSORIES.some((a) => a.rarity === 'legendary'));
check('unique ids', new Set(ACCESSORIES.map((a) => a.id)).size === 8);
check('unique aura sources', new Set(ACCESSORIES.map((a) => a.aura.source)).size === 8);
for (const a of ACCESSORIES) {
  check(`${a.id} valid`, validateAccessory(a).ok);
  check(`${a.id} slots`, JSON.stringify(a.equipSlots) === JSON.stringify(EQUIP_SLOTS[a.category]));
  check(`${a.id} glow part`, a.parts.some((p) => p.stdCode === 'RUNE_GLOW'));
  for (const p of a.parts) {
    check(`${a.id}/${p.slot} std`, STD_MATERIAL_CODES.includes(p.stdCode));
    check(`${a.id}/${p.slot} aniso`, p.anisotropic === ANISOTROPIC_METAL_CODES.includes(p.stdCode));
  }
  check(`${a.id} lod monotonic`, a.lod.mobile.tris <= a.lod.lod1.tris
    && a.lod.lod1.tris <= a.lod.lod0.tris);
  check(`${a.id} frozen`, Object.isFrozen(a) && Object.isFrozen(a.parts));
}

// 조회/필터
check('get known', getAccessory('ring_void_crown')?.rarity === 'legendary');
check('get unknown null', getAccessory('nope') === null);
check('get non-string null', getAccessory(42) === null && getAccessory(null) === null);
check('get copy frozen', Object.isFrozen(getAccessory('ring_void_crown')));
check('list all', listAccessories().length === 8);
check('list ring', listAccessories({ category: 'ring' }).length === 3);
check('list legendary', listAccessories({ rarity: 'legendary' }).length === 3);
check('list bad filter null', listAccessories({ category: 'weapon' }) === null);
check('list polluted filter null', listAccessories(JSON.parse('{"__proto__":{}}')) === null);
check('list non-object null', listAccessories('ring') === null && listAccessories([1]) === null);

// 오라 합산 + 중복 가산 차단
const combo = composeAura(['ring_ember_signet', 'ring_frostbite_band',
  'necklace_salt_pendant', 'artifact_salt_heart']);
check('compose ok', combo.ok && combo.sources.length === 4);
check('compose total', Math.abs(combo.totalIntensity - (0.5 + 0.45 + 0.4 + 0.9)) < 1e-9);
check('compose empty ok', composeAura([]).ok && composeAura([]).totalIntensity === 0);
check('compose duplicate id blocked',
  !composeAura(['ring_ember_signet', 'ring_ember_signet']).ok);
check('compose 3 rings slot overflow', !composeAura(
  ['ring_ember_signet', 'ring_frostbite_band', 'ring_void_crown']).ok);
check('compose 2 necklaces blocked', !composeAura(
  ['necklace_salt_pendant', 'necklace_abyss_pearl']).ok);
check('compose unknown blocked', !composeAura(['nope']).ok);
check('compose non-array blocked', !composeAura('ring_ember_signet').ok
  && !composeAura(null).ok && !composeAura(42).ok);
const sparse = []; sparse[1] = 'ring_ember_signet';
check('compose sparse blocked', !composeAura(sparse).ok);
check('compose null slot blocked', !composeAura([null]).ok);
check('compose too many blocked', !composeAura(
  [...ACCESSORIES.map((a) => a.id)]).ok);
check('compose failure total 0',
  composeAura(['ring_ember_signet', 'ring_ember_signet']).totalIntensity === 0);

// 보석 발광 샘플
const s0 = sampleGemGlow('ring_ember_signet', 0);
check('glow sample t0', s0 !== null && Number.isFinite(s0.intensity));
check('glow deterministic',
  sampleGemGlow('ring_ember_signet', 1.25).intensity
  === sampleGemGlow('ring_ember_signet', 1.25).intensity);
check('glow MAX_VALUE null', sampleGemGlow('ring_ember_signet', Number.MAX_VALUE) === null);
check('glow NaN/Infinity/negative null', sampleGemGlow('ring_ember_signet', NaN) === null
  && sampleGemGlow('ring_ember_signet', Infinity) === null
  && sampleGemGlow('ring_ember_signet', -1) === null);
check('glow unknown null', sampleGemGlow('nope', 0) === null);

// dispose
check('dispose ok', disposePlan(['ring_ember_signet']).ok);
check('dispose duplicate blocked',
  !disposePlan(['ring_ember_signet', 'ring_ember_signet']).ok);
check('dispose unknown blocked', !disposePlan(['nope']).ok);
check('dispose sparse blocked', !disposePlan(sparse).ok);
check('dispose preserves cache', disposePlan([]).preserveSharedPbrCache === true);

// 오염 입력 반례 (validateAccessory)
const base = clone(ACCESSORIES[0]);
check('clone valid', validateAccessory(base).ok);
const mut = (fn) => { const c = clone(base); fn(c); return validateAccessory(c); };
check('null entry', !validateAccessory(null).ok);
check('array entry', !validateAccessory([]).ok);
check('parts=[null]', !mut((c) => { c.parts = [null]; }).ok);
check('parts sparse', !mut((c) => { const p = []; p[1] = c.parts[0]; c.parts = p; }).ok);
check('parts non-array', !mut((c) => { c.parts = 1; }).ok);
check('duplicate part slot', !mut((c) => { c.parts[1].slot = c.parts[0].slot; }).ok);
check('bad stdCode', !mut((c) => { c.parts[0].stdCode = 'PLASTIC'; }).ok);
check('anisotropic mismatch', !mut((c) => { c.parts[0].anisotropic = false; }).ok);
check('bad smoothingTag', !mut((c) => { c.parts[0].smoothingTag = 'shiny'; }).ok);
check('no glow part', !mut((c) => {
  c.parts = c.parts.filter((p) => p.stdCode !== 'RUNE_GLOW');
}).ok);
check('extra key', !mut((c) => { c.extra = 1; }).ok);
check('missing key', !mut((c) => { delete c.aura; }).ok);
check('polluted key', !validateAccessory(
  JSON.parse(JSON.stringify({ ...base, ['__proto__']: {} }))).ok);
check('NaN glow', !mut((c) => { c.gemGlow.intensity = NaN; }).ok);
check('Infinity aura', !mut((c) => { c.aura.intensity = Infinity; }).ok);
check('bad color', !mut((c) => { c.gemGlow.color = 'red'; }).ok);
check('bloom owner', !mut((c) => { c.gemGlow.bloomOwner = 'self'; }).ok);
check('stacking not unique', !mut((c) => { c.aura.stacking = 'additive'; }).ok);
check('slot mismatch', !mut((c) => { c.equipSlots = ['necklace']; }).ok);
check('equipSlots sparse', !mut((c) => {
  const s = []; s[1] = 'ring_right'; c.equipSlots = s;
}).ok);
check('lod non-monotonic', !mut((c) => { c.lod.mobile.tris = c.lod.lod0.tris; }).ok);
check('lod fractional', !mut((c) => { c.lod.lod0.tris = 900.5; }).ok);
check('dispose mismatch', !mut((c) => { c.dispose.preserveSharedPbrCache = false; }).ok);
check('dimension zero', !mut((c) => { c.dimensionsM.w = 0; }).ok);

// 카탈로그 반례
check('catalog duplicate id', !validateCatalog(
  [...ACCESSORIES.slice(0, 7), ACCESSORIES[0]]).ok);
check('catalog sparse', !validateCatalog(sparse).ok);
check('catalog non-array', !validateCatalog(null).ok);
const dupSource = clone(ACCESSORIES);
dupSource[1].aura.source = dupSource[0].aura.source;
check('catalog duplicate aura source', !validateCatalog(dupSource).ok);

// 닷 반례: 던지는 id getter가 validateCatalog에서 예외로 전파되면 안 된다.
// 정상 데이터 속성만 읽고, 실패 항목 집계에서 원본을 다시 읽지 않는다.
const throwingId = clone(ACCESSORIES);
Object.defineProperty(throwingId[0], 'id', {
  enumerable: true,
  get() { throw new Error('id getter'); },
});
let throwingIdResult = null;
let throwingIdThrew = false;
try { throwingIdResult = validateCatalog(throwingId); } catch { throwingIdThrew = true; }
check('catalog throwing id getter no throw', !throwingIdThrew);
check('catalog throwing id getter fail-closed',
  throwingIdResult !== null && !throwingIdResult.ok
  && throwingIdResult.errors.some((e) => e.includes('id:invalid')));
// 중첩 aura.source / category getter도 같은 방식으로 무효 처리
const throwingNested = clone(ACCESSORIES);
Object.defineProperty(throwingNested[1].aura, 'source', {
  enumerable: true,
  get() { throw new Error('source getter'); },
});
Object.defineProperty(throwingNested[2], 'category', {
  enumerable: true,
  get() { throw new Error('category getter'); },
});
let throwingNestedResult = null;
try { throwingNestedResult = validateCatalog(throwingNested); } catch { /* 아래에서 실패 */ }
check('catalog throwing nested getters fail-closed',
  throwingNestedResult !== null && !throwingNestedResult.ok);
// 카탈로그 배열 자체의 접근자 슬롯
const accessorSlot = clone(ACCESSORIES);
Object.defineProperty(accessorSlot, '0', {
  enumerable: true,
  get() { throw new Error('slot getter'); },
});
let accessorSlotResult = null;
try { accessorSlotResult = validateCatalog(accessorSlot); } catch { /* 아래에서 실패 */ }
check('catalog accessor slot fail-closed',
  accessorSlotResult !== null && !accessorSlotResult.ok
  && accessorSlotResult.errors.some((e) => e.includes('accessor-entry-0')));
// 정상 카탈로그는 여전히 통과 (스냅샷이 정상 데이터를 깨지 않음)
check('catalog valid after snapshot', validateCatalog(clone(ACCESSORIES)).ok);

console.log(`NN1 QA: ${pass} pass, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
