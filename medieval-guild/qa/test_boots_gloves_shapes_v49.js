// QQQ4 QA — boots_gloves_shapes_v49 (Node, 순수 데이터 검증만)
// 실행: node qa/test_boots_gloves_shapes_v49.js
import { readFileSync } from 'node:fs';
import {
  VERIFICATION_LEVELS, ITEM_KINDS, MATERIALS, GRADES, MATERIAL_GRADE,
  KIND_SOCKETS, PART_COMPONENTS, REFLECT_RANGES, ITEM_LIMITS,
  BOOTS_GLOVES_CATALOG, validateItem, validateCatalog, validatePairSymmetry,
  getItem, listItems, planEquip,
} from '../src/rpg/boots_gloves_shapes_v49.js';

let passed = 0;
let failed = 0;
function check(label, cond) {
  if (cond) { passed += 1; } else { failed += 1; console.error(`FAIL: ${label}`); }
}
function clone(v) { return JSON.parse(JSON.stringify(v)); }

// --- 카탈로그 기본 ---
check('catalog 8 items', BOOTS_GLOVES_CATALOG.length === 8);
check('catalog validates', validateCatalog().ok);
check('gloves 4', listItems({ kind: 'gloves' }).items.length === 4);
check('boots 4', listItems({ kind: 'boots' }).items.length === 4);
for (const kind of ITEM_KINDS) {
  for (const material of MATERIALS) {
    check(`coverage ${kind}/${material}`,
      listItems({ kind, material }).items.length === 1);
  }
}
for (const grade of GRADES) {
  check(`grade ${grade} x2`, listItems({ grade }).items.length === 2);
}
check('legendary are rune gauntlet/greaves',
  listItems({ grade: 'legendary' }).items.map((i) => i.id).sort().join(',')
  === 'boots_rune_greaves,gloves_rune_gauntlet');
check('korean names', BOOTS_GLOVES_CATALOG.every((i) => /[가-힣]/.test(i.name)));
check('catalog frozen', Object.isFrozen(BOOTS_GLOVES_CATALOG)
  && BOOTS_GLOVES_CATALOG.every((i) => Object.isFrozen(i) && Object.isFrozen(i.pair)
    && Object.isFrozen(i.pair.left) && Object.isFrozen(i.components) && Object.isFrozen(i.lod.near)));

// --- 소켓 hands/feet + 쌍 대칭 ---
check('gloves slot hands', KIND_SOCKETS.gloves.slot === 'hands');
check('boots slot feet', KIND_SOCKETS.boots.slot === 'feet');
for (const entry of BOOTS_GLOVES_CATALOG) {
  check(`${entry.id} pair symmetry`, validatePairSymmetry(entry.kind, entry.pair).ok);
  check(`${entry.id} sockets`, entry.pair.left.socket === KIND_SOCKETS[entry.kind].sockets[0]
    && entry.pair.right.socket === KIND_SOCKETS[entry.kind].sockets[1]);
  check(`${entry.id} pair tris sum = near`,
    entry.pair.left.tris + entry.pair.right.tris === entry.lod.near.tris);
  check(`${entry.id} mobile<=desktop`, ['tris', 'verts', 'meshes']
    .every((a) => entry.lod.mobile[a] <= entry.lod.near[a]));
  check(`${entry.id} lod monotonic`, ['tris', 'verts', 'meshes']
    .every((a) => entry.lod.near[a] >= entry.lod.mid[a] && entry.lod.mid[a] >= entry.lod.far[a]));
  check(`${entry.id} grade-material`, entry.grade === MATERIAL_GRADE[entry.material]);
  check(`${entry.id} reflect in range`, ['metalness', 'roughness', 'envMapIntensity']
    .every((a) => entry.reflect[a] >= REFLECT_RANGES[entry.material][a][0]
      && entry.reflect[a] <= REFLECT_RANGES[entry.material][a][1]));
  check(`${entry.id} components registered`,
    entry.components.every((c) => PART_COMPONENTS[entry.kind].includes(c)));
  check(`${entry.id} within caps`, entry.lod.near.tris <= ITEM_LIMITS.nearTris
    && entry.lod.mobile.tris <= ITEM_LIMITS.mobileTris);
}

// 금속 반사 순서: 강철/룬 금속성 > 가죽 > 천, 거칠기는 역순 경향
const cloth = getItem('gloves_cloth');
const leather = getItem('gloves_leather');
const steel = getItem('gloves_steel_gauntlet');
const rune = getItem('gloves_rune_gauntlet');
check('metalness order', rune.reflect.metalness > leather.reflect.metalness
  && steel.reflect.metalness > leather.reflect.metalness
  && leather.reflect.metalness >= cloth.reflect.metalness);
check('roughness order', cloth.reflect.roughness > leather.reflect.roughness
  && leather.reflect.roughness > steel.reflect.roughness);
check('rune glow only legendary', BOOTS_GLOVES_CATALOG
  .filter((i) => i.reflectTag === 'reflect_rune_glow')
  .every((i) => i.grade === 'legendary' && i.material === 'rune'));

// --- planEquip / getItem / listItems ---
const plan = planEquip('gloves_steel_gauntlet', 'boots_rune_greaves');
check('planEquip ok', plan.ok && plan.plan.length === 2
  && plan.plan[0].slot === 'hands' && plan.plan[1].slot === 'feet');
check('planEquip swapped kinds rejected', !planEquip('boots_cloth', 'gloves_cloth').ok);
check('planEquip unknown rejected', !planEquip('gloves_nope', 'boots_cloth').ok);
check('planEquip non-string rejected', !planEquip(42, null).ok);
check('getItem unknown null', getItem('nope') === null && getItem('__proto__') === null);
check('listItems bad filter rejected', !listItems({ kind: 'helm' }).ok);
check('listItems unknown key rejected', !listItems({ color: 'red' }).ok);
check('listItems accessor filter rejected', (() => {
  const f = {}; Object.defineProperty(f, 'kind', { enumerable: true, get() { throw new Error('boom'); } });
  return !listItems(f).ok;
})());

// --- fail-closed 변조 거부 ---
function tampered(label, mutate) {
  const copy = clone(steel);
  mutate(copy);
  check(`reject ${label}`, !validateItem(copy).ok);
}
tampered('huge tris', (c) => { c.lod.near.tris = 1e12; });
tampered('huge silhouette', (c) => { c.silhouette.widthM = 1e9; });
tampered('NaN metalness', (c) => { c.reflect.metalness = NaN; });
tampered('Infinity offset', (c) => { c.pair.left.offset[0] = Infinity; });
tampered('mobile exceeds desktop', (c) => { c.lod.mobile.tris = c.lod.near.tris + 1; });
tampered('lod not monotonic', (c) => { c.lod.far.tris = c.lod.near.tris + 1; });
tampered('grade-material mismatch', (c) => { c.grade = 'common'; });
tampered('cloth with steel reflect', (c) => {
  c.material = 'cloth'; c.grade = 'common'; c.reflectTag = 'reflect_matte';
});
tampered('rune glow on steel', (c) => { c.reflectTag = 'reflect_rune_glow'; });
tampered('rune inlay on steel', (c) => { c.components.push('rune_inlay'); });
tampered('duplicate component', (c) => { c.components.push('cuff'); });
tampered('unregistered component', (c) => { c.components.push('cape'); });
tampered('boots component on gloves', (c) => { c.components.push('sole'); });
tampered('extra key', (c) => { c.power = 9999; });
tampered('missing key', (c) => { delete c.reflect; });
tampered('string tris coercion', (c) => { c.lod.near.tris = '1600'; });
tampered('pair tris differs', (c) => { c.pair.right.tris += 2; });
tampered('pair offset not mirrored', (c) => { c.pair.right.offset[0] += 0.01; });
tampered('pair left-right swapped', (c) => {
  const t = c.pair.left; c.pair.left = c.pair.right; c.pair.right = t;
});
tampered('wrong socket', (c) => { c.pair.left.socket = 'FootSocketL'; });
tampered('scale huge', (c) => { c.pair.left.scale = 100; c.pair.right.scale = 100; });
tampered('empty name', (c) => { c.name = '  '; });
tampered('bad id', (c) => { c.id = 'Gloves Steel!'; });

// sparse / accessor / prototype 키
check('reject sparse components', (() => {
  const c = clone(steel); c.components = ['cuff', , 'palm']; // eslint-disable-line no-sparse-arrays
  return !validateItem(c).ok;
})());
check('reject sparse catalog', !validateCatalog([BOOTS_GLOVES_CATALOG[0], , BOOTS_GLOVES_CATALOG[1]]).ok); // eslint-disable-line no-sparse-arrays
check('reject accessor item field without invoking', (() => {
  const c = clone(steel); let invoked = false;
  Object.defineProperty(c, 'name', { get() { invoked = true; return 'x'; } });
  return !validateItem(c).ok && !invoked;
})());
check('reject accessor nested reflect', (() => {
  const c = clone(steel);
  Object.defineProperty(c.reflect, 'metalness', { get() { throw new Error('boom'); } });
  return !validateItem(c).ok;
})());
check('reject __proto__ key', (() => {
  const c = clone(steel);
  Object.defineProperty(c, '__proto__', { value: { polluted: true }, enumerable: true });
  return !validateItem(c).ok && {}.polluted === undefined;
})());
check('reject constructor key', (() => {
  const c = clone(steel); c.constructor = 'x';
  return !validateItem(c).ok;
})());
check('reject class instance', (() => {
  class Fake {} const f = Object.assign(new Fake(), clone(steel));
  return !validateItem(f).ok;
})());
check('reject null/array/string item',
  !validateItem(null).ok && !validateItem([]).ok && !validateItem('gloves_cloth').ok);
check('reject duplicate catalog id', (() => {
  const dup = [...BOOTS_GLOVES_CATALOG, BOOTS_GLOVES_CATALOG[0]];
  return !validateCatalog(dup).ok;
})());
check('reject catalog missing kind/material',
  !validateCatalog(BOOTS_GLOVES_CATALOG.slice(0, 7)).ok);
check('reject huge catalog',
  !validateCatalog(Array.from({ length: 100 }, () => BOOTS_GLOVES_CATALOG[0])).ok);
check('reject pair wrong kind', !validatePairSymmetry('helm', steel.pair).ok);

// --- 소스 규율 + 검증 수준 ---
const src = readFileSync(new URL('../src/rpg/boots_gloves_shapes_v49.js', import.meta.url), 'utf8');
check('no Math.random call', !src.includes('Math.random('));
check('no DOM access', !/\b(document|window)\s*\./.test(src));
check('verification levels honest',
  VERIFICATION_LEVELS.data.includes('tests-only')
  && VERIFICATION_LEVELS.integration.startsWith('not-verified')
  && VERIFICATION_LEVELS.render.startsWith('not-verified')
  && VERIFICATION_LEVELS.device.startsWith('not-verified'));

console.log(`boots_gloves_shapes_v49 QA: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
