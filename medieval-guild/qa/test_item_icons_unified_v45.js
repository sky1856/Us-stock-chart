// SS1 QA — unified item icons v45. Run: node medieval-guild/qa/test_item_icons_unified_v45.js
import {
  VERIFICATION_LEVELS, REQUIRED_SLOTS, ICON_GRADES, SUBKINDS_BY_SLOT,
  DEFAULT_SUBKIND, SLOT_ALIASES, GRADE_STYLES,
  resolveSlot, getUnifiedItemIconSvg, listIconCatalog, validateIconCatalog,
} from '../src/rpg/item_icons_unified_v45.js';

let pass = 0, fail = 0;
function ok(cond, label) {
  if (cond) pass++; else { fail++; console.error('FAIL', label); }
}

// Registry shape
ok(REQUIRED_SLOTS.length === 10, '10 slots');
for (const s of ['weapon','helmet','armor','gloves','boots','ring','amulet','potion','gem','rune']) {
  ok(REQUIRED_SLOTS.includes(s), `slot ${s}`);
  ok(Array.isArray(SUBKINDS_BY_SLOT[s]) && SUBKINDS_BY_SLOT[s].length > 0, `subkinds ${s}`);
  ok(SUBKINDS_BY_SLOT[s].includes(DEFAULT_SUBKIND[s]), `default in slot ${s}`);
}
ok(ICON_GRADES.length === 6, '6 grades');
for (const g of ICON_GRADES) ok(!!GRADE_STYLES[g], `grade style ${g}`);
ok(VERIFICATION_LEVELS.browserRender === 'unverified', 'render unverified labelled');

// Completeness: mapping 누락 0 across every slot x subKind x grade
const catalog = listIconCatalog();
const expected = REQUIRED_SLOTS.reduce((n, s) => n + SUBKINDS_BY_SLOT[s].length, 0) * ICON_GRADES.length;
ok(catalog.length === expected, `catalog ${catalog.length}===${expected}`);
const v = validateIconCatalog();
ok(v.ok, `validateIconCatalog ok ${JSON.stringify(v.errors)}`);
ok(v.checked === expected, `checked ${v.checked}`);

// Every combo renders distinct-ish, well-formed SVG
const svgs = new Set();
for (const { slot, subKind, grade } of catalog) {
  const r = getUnifiedItemIconSvg(slot, grade, subKind, { idPrefix: 'qa' });
  ok(r.ok && r.svg.startsWith('<svg') && r.svg.endsWith('</svg>'), `render ${slot}/${subKind}/${grade}`);
  ok(r.slot === slot && r.grade === grade && r.subKind === subKind, `echo ${slot}/${subKind}/${grade}`);
  svgs.add(r.svg);
}
ok(svgs.size === catalog.length, 'all combo SVGs unique');

// Defaults + aliases
ok(getUnifiedItemIconSvg('weapon').subKind === 'sword', 'default subkind');
ok(getUnifiedItemIconSvg('weapon').grade === 'common', 'default grade');
ok(resolveSlot('helm') === 'helmet' && resolveSlot('chest') === 'armor', 'aliases resolve');
ok(getUnifiedItemIconSvg('offhand', 'rare').slot === 'weapon', 'offhand alias');
for (const [alias, target] of Object.entries(SLOT_ALIASES)) {
  ok(REQUIRED_SLOTS.includes(target), `alias target registered ${alias}`);
}

// Inline ID uniqueness (OO2 lesson) + deterministic idPrefix
const a = getUnifiedItemIconSvg('gem', 'epic', 'ruby');
const b = getUnifiedItemIconSvg('gem', 'epic', 'ruby');
const idsA = [...a.svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
const idsB = [...b.svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
ok(idsA.every((id) => !idsB.includes(id)), 'inline ids unique across calls');
const d1 = getUnifiedItemIconSvg('gem', 'epic', 'ruby', { idPrefix: 'fixed' });
const d2 = getUnifiedItemIconSvg('gem', 'epic', 'ruby', { idPrefix: 'fixed' });
ok(d1.svg === d2.svg, 'idPrefix deterministic');

// Tiny size serialization (OO2 lesson)
ok(getUnifiedItemIconSvg('ring', 'rare', 'band', { size: 0.0001 }).svg.includes('width="0.0001"'), 'tiny size preserved');
ok(!getUnifiedItemIconSvg('ring', 'rare', 'band', { size: 1e-9 }).svg.includes('width="0"'), '1e-9 not zero');
ok(getUnifiedItemIconSvg('ring', 'rare', 'band', { size: 48 }).svg.includes('width="48"'), 'int size');

// Fail-closed counterexamples
const bad = [
  ['constructor', 'common', 'sword'], ['toString', 'common', 'sword'],
  ['weapon', 'constructor', 'sword'], ['weapon', 'common', 'constructor'],
  ['helmet', 'common', 'bow'],           // subKind from another slot
  ['weapon', 'godlike', 'sword'],        // unregistered grade
  ['shield', 'common', 'shield'],        // unregistered slot (not an alias)
  [null, 'common', 'sword'], [42, 'common', 'sword'],
  ['weapon', null, 'sword'], ['weapon', 'common', null],
  ['weapon', 'common', 42], ['', 'common', 'sword'],
  ['WEAPON', 'common', 'sword'],         // case-sensitive registry
];
for (const [s, g, k] of bad) {
  const r = getUnifiedItemIconSvg(s, g, k);
  ok(!r.ok && r.errors.length > 0 && !('svg' in r), `reject ${String(s)}/${String(g)}/${String(k)}`);
}
for (const size of [0, -1, NaN, Infinity, 1025, '64', null]) {
  ok(!getUnifiedItemIconSvg('ring', 'rare', 'band', { size }).ok, `reject size ${String(size)}`);
}
for (const idPrefix of ['', '1abc', 'a b', 'a"b', '<x>', 42, null]) {
  ok(!getUnifiedItemIconSvg('ring', 'rare', 'band', { idPrefix }).ok, `reject idPrefix ${String(idPrefix)}`);
}
ok(!getUnifiedItemIconSvg('ring', 'rare', 'band', { evil: 1 }).ok, 'unknown option key rejected');
ok(!getUnifiedItemIconSvg('ring', 'rare', 'band', null).ok, 'null options rejected');
ok(!getUnifiedItemIconSvg('ring', 'rare', 'band', []).ok, 'array options rejected');

// Throwing getter must not execute
let getterRan = false;
const evil = {};
Object.defineProperty(evil, 'size', { enumerable: true, get() { getterRan = true; return 64; } });
ok(!getUnifiedItemIconSvg('ring', 'rare', 'band', evil).ok && !getterRan, 'throwing getter not executed');

// Catalog checker rejects broken registries (checker is not a rubber stamp)
const missing = { ...SUBKINDS_BY_SLOT }; delete missing.rune;
ok(!validateIconCatalog({ slots: missing }).ok, 'missing slot rejected');
ok(!validateIconCatalog({ slots: { ...SUBKINDS_BY_SLOT, cape: ['cloak'] } }).ok, 'extra slot rejected');
ok(!validateIconCatalog({ slots: { ...SUBKINDS_BY_SLOT, gem: [] } }).ok, 'empty subkinds rejected');
ok(!validateIconCatalog({ slots: { ...SUBKINDS_BY_SLOT, gem: ['ruby', 'ruby'] } }).ok, 'duplicate subkind rejected');
ok(!validateIconCatalog({ slots: { ...SUBKINDS_BY_SLOT, gem: ['ruby', 'unobtanium'] } }).ok, 'unregistered subkind rejected');
const sparse = ['ruby', , 'emerald'];
ok(!validateIconCatalog({ slots: { ...SUBKINDS_BY_SLOT, gem: sparse } }).ok, 'sparse subkinds rejected');
ok(!validateIconCatalog({ grades: ICON_GRADES.slice(0, 5) }).ok, 'missing grade rejected');
ok(!validateIconCatalog({ grades: [...ICON_GRADES, 'mythic'] }).ok, 'duplicate grade rejected');
ok(!validateIconCatalog(null).ok, 'null registry rejected');
ok(!validateIconCatalog({ slots: null }).ok, 'null slots rejected');

console.log(`SS1 QA: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
