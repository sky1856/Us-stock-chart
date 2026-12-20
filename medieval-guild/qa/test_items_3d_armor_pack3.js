// test_items_3d_armor_pack3.js — MM2 QA (node, 실패 시 exit 1)
import {
  PACK_ID, ITEMS, STD_CODES, CATEGORIES, MATERIAL_CLASSES, VERIFICATION_LEVELS,
  validateItem, validatePack, listItems, resolveItem, collectGlowSources, packSummary,
} from '../src/rpg/items_3d_armor_pack3.js';

let pass = 0; let failCount = 0;
function check(name, cond, extra = '') {
  if (cond) { pass += 1; console.log(`PASS ${name}`); }
  else { failCount += 1; console.log(`FAIL ${name} ${extra}`); }
}
const clone = (v) => JSON.parse(JSON.stringify(v));
const bad = (name, mutate) => {
  const d = clone(ITEMS[0]); mutate(d);
  const r = validateItem(d);
  check(name, r.ok === false && Array.isArray(r.errors) && r.errors.length > 0, JSON.stringify(r));
};

check('pack id', PACK_ID === 'mm2_armor_pack3');
check('8 items', ITEMS.length === 8);
check('ids unique', new Set(ITEMS.map((i) => i.id)).size === 8);
for (const c of MATERIAL_CLASSES) check(`class ${c} = 2`, ITEMS.filter((i) => i.materialClass === c).length === 2);
check('helmets = 2', ITEMS.filter((i) => i.category === 'helmet').length === 2);
check('cloaks = 2', ITEMS.filter((i) => i.category === 'cloak').length === 2);
check('chests = 4', ITEMS.filter((i) => i.category === 'chest').length === 4);
check('built-in pack validates', validatePack().ok === true, JSON.stringify(validatePack()));
check('summary ok, render unverified', packSummary().ok && packSummary().renderVerified === false);
check('verification levels', VERIFICATION_LEVELS.dataDefinitionChecked === true
  && VERIFICATION_LEVELS.loadVerified === false && VERIFICATION_LEVELS.renderVerified === false);
check('all preview, not main verified', ITEMS.every((i) => i.preview && !i.mainVerified && !i.renderVerified));
check('helmets on HelmetSocket', ITEMS.filter((i) => i.category === 'helmet').every((i) => i.socket === 'HelmetSocket'));
check('chest/cloak no socket, joint anchor', ITEMS.filter((i) => i.category !== 'helmet')
  .every((i) => i.socket === null && typeof i.anchorJoint === 'string'));
check('floor origin minY=0', ITEMS.every((i) => i.floorOrigin.minY === 0));
check('parts std codes valid', ITEMS.every((i) => i.parts.every((p) => STD_CODES.includes(p.stdCode))));
check('parts tris sum = desktop', ITEMS.every((i) => i.parts.reduce((n, p) => n + p.tris, 0) === i.desktopTris));
check('mobile <= desktop', ITEMS.every((i) => i.mobileTris <= i.desktopTris && i.mobileTris > 0));
check('glow parts are RUNE_GLOW', ITEMS.every((i) => i.parts.every((p) => !p.glow || p.stdCode === 'RUNE_GLOW')));
check('listItems', listItems().ok && listItems().items.length === 8);
check('resolve ok', resolveItem(ITEMS[0].id).ok === true);
check('resolve unknown fail-closed', resolveItem('mm2_nope').ok === false);
check('resolve proto fail-closed', resolveItem('__proto__').ok === false);
check('resolve null fail-closed', resolveItem(null).ok === false);
const glowIds = ITEMS.filter((i) => i.glowSourceTag).map((i) => i.id);
check('glow dedupe count once', collectGlowSources([...glowIds, ...glowIds]).sources.length === glowIds.length);
check('glow unknown id fail-closed', collectGlowSources(['mm2_nope']).ok === false);
check('glow non-array fail-closed', collectGlowSources('x').ok === false);
check('glow sparse fail-closed', collectGlowSources([glowIds[0], , glowIds[1]]).ok === false);

// ---- 닷 반례 선제: null/sparse/비배열/비유한/프로토타입/mobile>desktop
check('validate null', validateItem(null).ok === false);
check('validate array', validateItem([]).ok === false);
check('validate string', validateItem('x').ok === false);
check('pack null', validatePack(null).ok === false);
check('pack non-array', validatePack({}).ok === false);
check('pack sparse', validatePack([ITEMS[0], , ITEMS[1]]).ok === false);
check('pack duplicate id', validatePack([ITEMS[0], ITEMS[0]]).ok === false);
bad('parts null', (d) => { d.parts = null; });
bad('parts [null]', (d) => { d.parts = [null]; });
bad('parts non-array', (d) => { d.parts = {}; });
bad('parts sparse', (d) => { d.parts = [d.parts[0], , d.parts[1]]; });
bad('mobile > desktop', (d) => { d.mobileTris = d.desktopTris + 1; });
bad('desktop NaN-ish null', (d) => { d.desktopTris = null; });
bad('desktop Infinity via 1e999 clone guard', (d) => { d.desktopTris = 1e999; });
bad('part tris negative', (d) => { d.parts[0].tris = -5; });
bad('part tris fractional', (d) => { d.parts[0].tris = 1.5; });
bad('unknown stdCode', (d) => { d.parts[0].stdCode = 'LEATHER_WORN'; });
bad('unknown smoothTag', (d) => { d.parts[0].smoothTag = 'kitRock'; });
bad('socket mismatch', (d) => { d.socket = 'HelmetSocket'; });
bad('preview flag off', (d) => { d.preview = false; });
bad('mainVerified true', (d) => { d.mainVerified = true; });
bad('glow tag missing', (d) => { d.glowSourceTag = null; });
bad('unknown key', (d) => { d.extra = 1; });
bad('pbr key', (d) => { d.roughness = 0.5; });
bad('bad category', (d) => { d.category = 'shield'; });
bad('bad materialClass', (d) => { d.materialClass = 'mithril'; });
bad('parts sum mismatch', (d) => { d.parts[0].tris += 10; });
bad('duplicate part name', (d) => { d.parts[1].name = d.parts[0].name; });
bad('anisotropic mismatch', (d) => { d.parts[0].anisotropic = false; });
const protoPolluted = JSON.parse(JSON.stringify(ITEMS[0]));
Object.defineProperty(protoPolluted, '__proto__', { value: { polluted: true }, enumerable: true });
check('proto key rejected', validateItem(protoPolluted).ok === false);
const ctorPolluted = clone(ITEMS[0]); ctorPolluted.constructor = 'x';
check('constructor key rejected', validateItem(ctorPolluted).ok === false);
const accessor = clone(ITEMS[0]);
Object.defineProperty(accessor, 'desktopTris', { get() { return 100; }, enumerable: true });
check('accessor rejected', validateItem(accessor).ok === false);
check('no prototype pollution', ({}).polluted === undefined);
// ---- 닷 MM2 반례: 비문자열 발광 id 예외 / 팩 검증 접근자 재읽기
for (const [label, badId] of [['symbol', Symbol('x')], ['number', 42], ['object', {}], ['bigint', 1n], ['null', null]]) {
  const d = clone(ITEMS[0]); d.id = badId; // ITEMS[0]은 발광 품목
  let r; let threw = false;
  try { r = validateItem(d); } catch { threw = true; }
  check(`glow non-string id ${label} no-throw error`, !threw && r.ok === false && r.errors.length > 0);
  let rp; threw = false;
  try { rp = validatePack([d]); } catch { threw = true; }
  check(`pack glow non-string id ${label} no-throw error`, !threw && rp.ok === false);
}
let getterCalls = 0;
const accessorPackItem = clone(ITEMS[0]);
for (const k of ['id', 'glowSourceTag', 'desktopTris', 'mobileTris']) {
  const v = accessorPackItem[k];
  Object.defineProperty(accessorPackItem, k, { get() { getterCalls += 1; throw new Error('getter must not run'); }, enumerable: true });
  void v;
}
let packResult; let packThrew = false;
try { packResult = validatePack([accessorPackItem]); } catch { packThrew = true; }
check('pack accessor item rejected without re-read', !packThrew && packResult.ok === false && getterCalls === 0, `calls=${getterCalls}`);
let arrayGetterCalls = 0;
const accessorArray = [clone(ITEMS[0])];
Object.defineProperty(accessorArray, '0', { get() { arrayGetterCalls += 1; throw new Error('getter must not run'); }, enumerable: true });
let arrResult; let arrThrew = false;
try { arrResult = validatePack(accessorArray); } catch { arrThrew = true; }
check('pack accessor element rejected without read', !arrThrew && arrResult.ok === false && arrayGetterCalls === 0);
const accessorParts = clone(ITEMS[0]);
Object.defineProperty(accessorParts.parts, '0', { get() { throw new Error('getter must not run'); }, enumerable: true });
let partsThrew = false; let partsResult;
try { partsResult = validateItem(accessorParts); } catch { partsThrew = true; }
check('parts accessor element rejected without read', !partsThrew && partsResult.ok === false);
for (const c of CATEGORIES) check(`category ${c} present`, ITEMS.some((i) => i.category === c));

console.log(`\n${pass} passed, ${failCount} failed`);
process.exit(failCount === 0 ? 0 : 1);
