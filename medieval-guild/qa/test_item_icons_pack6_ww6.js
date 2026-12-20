// WW6 QA — item_icons_pack6_ww6 (30 icons). Run: node medieval-guild/qa/test_item_icons_pack6_ww6.js
import {
  VERIFICATION_LEVELS, ICON_CATEGORIES, ITEMS, MOTIFS,
  validateItem, validateCatalog, getItem, listItems, getItemIconSvg,
} from '../src/rpg/item_icons_pack6_ww6.js';

let pass = 0, fail = 0;
function ok(cond, label) {
  if (cond) { pass += 1; } else { fail += 1; console.error('FAIL', label); }
}

// Catalog shape: exactly 30, 10 per category, unique ids/motifs.
ok(ITEMS.length === 30, 'total 30');
for (const c of ICON_CATEGORIES) {
  ok(ITEMS.filter((i) => i.category === c).length === 10, `count ${c}`);
  ok(listItems({ category: c }).length === 10, `list ${c}`);
}
ok(new Set(ITEMS.map((i) => i.id)).size === 30, 'unique ids');
ok(new Set(ITEMS.map((i) => i.motif)).size === 30, 'unique motifs');
ok(MOTIFS.length === 30, 'motif registry 30');
const cat = validateCatalog();
ok(cat.ok, `catalog valid ${cat.errors.join(',')}`);
ok(VERIFICATION_LEVELS.browserRender === 'unverified', 'render unverified labelled');

// Every item renders a distinct, well-formed SVG.
const svgs = new Set();
for (const it of ITEMS) {
  ok(validateItem(it).ok, `valid ${it.id}`);
  const svg = getItemIconSvg(it.id, { idPrefix: 'qa' });
  ok(typeof svg === 'string' && svg.startsWith('<svg') && svg.endsWith('</svg>'), `svg ${it.id}`);
  ok(svg.includes(`aria-label="${it.nameKo}"`), `label ${it.id}`);
  ok(svg.includes(`id="qa-${it.id}"`) && svg.includes(`url(#qa-${it.id})`), `gradient ref ${it.id}`);
  svgs.add(svg);
}
ok(svgs.size === 30, 'all 30 svgs distinct');

// Inline reuse: default prefixes never collide; references resolve.
const inline = [0, 1, 2].map(() => getItemIconSvg(ITEMS[0].id)).join('');
const ids = [...inline.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
ok(ids.length === 3 && new Set(ids).size === 3, 'inline gradient ids unique');
for (const id of ids) ok(inline.includes(`url(#${id})`), `ref resolves ${id}`);

// Tiny size preserved, deterministic with explicit prefix.
ok(getItemIconSvg(ITEMS[0].id, { size: 0.0001 }).includes('width="0.0001"'), 'tiny size');
ok(getItemIconSvg(ITEMS[0].id, { size: 1e-9 }).includes('width="1e-9"'), 'tinier size not 0');
ok(getItemIconSvg(ITEMS[0].id, { idPrefix: 'x' }) === getItemIconSvg(ITEMS[0].id, { idPrefix: 'x' }), 'deterministic prefix');

// Fail-closed lookups / options.
for (const bad of ['constructor', '__proto__', 'nope', '', 42, null, undefined, {}]) {
  ok(getItem(bad) === null, `getItem rejects ${String(bad)}`);
  ok(getItemIconSvg(bad) === null, `svg rejects ${String(bad)}`);
}
for (const badOpt of [{ size: 0 }, { size: -1 }, { size: NaN }, { size: Infinity },
  { size: 1e250 }, { size: '64' }, { idPrefix: '1bad' }, { idPrefix: 'a b' },
  { idPrefix: '' }, { unknown: 1 }, [], 'x', 42]) {
  ok(getItemIconSvg(ITEMS[0].id, badOpt) === null, `options reject ${JSON.stringify(badOpt)}`);
}
let getterRan = false;
const evilOpt = {};
Object.defineProperty(evilOpt, 'size', { enumerable: true, get() { getterRan = true; return 64; } });
ok(getItemIconSvg(ITEMS[0].id, evilOpt) === null && !getterRan, 'throwing/accessor option not executed');

// Filters fail-closed.
ok(listItems().length === 30, 'list all');
ok(listItems({ grade: 'mythic' }).every((i) => i.grade === 'mythic'), 'list mythic');
ok(listItems({ category: 'constructor' }) === null, 'filter prototype category');
ok(listItems({ grade: 'ultra' }) === null, 'filter bad grade');
ok(listItems({ bogus: 1 }) === null, 'filter unknown key');

// Item validation counterexamples.
const base = { ...ITEMS[0] };
ok(!validateItem({ ...base, category: 'constructor' }).ok, 'prototype category');
ok(!validateItem({ ...base, grade: 'common' }).ok, 'relic low grade band');
ok(!validateItem({ ...ITEMS[10], grade: 'mythic' }).ok, 'material mythic band');
ok(!validateItem({ ...ITEMS[20], grade: 'rare' }).ok, 'legendary accessory low band');
ok(!validateItem({ ...base, nameKo: 42 }).ok, 'numeric name');
ok(!validateItem({ ...base, nameKo: 'English Only' }).ok, 'non-korean name');
ok(!validateItem({ ...base, motif: 'constructor' }).ok, 'prototype motif');
ok(!validateItem({ ...base, metal: 'red' }).ok, 'bad hex');
ok(!validateItem({ ...base, accent: base.metal }).ok, 'same palette');
ok(!validateItem({ ...base, extra: 1 }).ok, 'unknown key');
const { motif, ...missing } = base;
ok(!validateItem(missing).ok, 'missing key');
const evilItem = { ...base };
Object.defineProperty(evilItem, 'id', { enumerable: true, get() { getterRan = true; return base.id; } });
getterRan = false;
ok(!validateItem(evilItem).ok && !getterRan, 'accessor item not executed');

// Catalog counterexamples: empty, short, duplicate, sparse, accessor slot.
ok(!validateCatalog([]).ok, 'empty catalog');
ok(!validateCatalog(ITEMS.slice(0, 29)).ok, '29 catalog');
ok(!validateCatalog([...ITEMS.slice(0, 29), ITEMS[0]]).ok, 'duplicate id/motif catalog');
const sparse = [...ITEMS]; delete sparse[3];
ok(!validateCatalog(sparse).ok, 'sparse catalog');
const accessorCat = [...ITEMS];
Object.defineProperty(accessorCat, '0', { enumerable: true, get() { getterRan = true; return ITEMS[0]; } });
getterRan = false;
ok(!validateCatalog(accessorCat).ok && !getterRan, 'accessor catalog slot not executed');
ok(!validateCatalog('nope').ok, 'non-array catalog');
ok(!validateCatalog([...ITEMS.slice(0, 29),
  { ...ITEMS[29], category: 'material', grade: 'common' }]).ok, 'category count drift');

console.log(`WW6 QA: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
