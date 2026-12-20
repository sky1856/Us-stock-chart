// OO2 아이템 아이콘 24종 자체 QA (node 실행, 외부 의존성 없음)
import {
  VERIFICATION_LEVELS, ICON_CATEGORIES, EXPECTED_ICON_COUNT, EXPECTED_CATEGORY_COUNTS,
  ITEM_ICONS_HD, ICON_IDS, validateIconCatalog, getItemIcon, listItemIcons, buildItemIconSvg,
} from '../src/rpg/item_icons_hd.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.error(`FAIL: ${name}`); }
}
function clone(v) { return JSON.parse(JSON.stringify(v)); }

// 기본 카탈로그
check('count-24', ITEM_ICONS_HD.length === EXPECTED_ICON_COUNT && EXPECTED_ICON_COUNT === 24);
check('ids-unique', new Set(ICON_IDS).size === 24);
check('catalog-valid', validateIconCatalog().ok === true);
check('catalog-valid-explicit', validateIconCatalog(clone(ITEM_ICONS_HD)).ok === true);
for (const cat of ICON_CATEGORIES) {
  const r = listItemIcons(cat);
  check(`category-${cat}`, r.ok && r.icons.length === EXPECTED_CATEGORY_COUNTS[cat]
    && r.icons.every((i) => i.category === cat));
}
check('list-all', listItemIcons().icons.length === 24);
for (const icon of ITEM_ICONS_HD) {
  check(`${icon.id}-gradients>=2`, icon.gradients.length >= 2);
  check(`${icon.id}-layers>=3`, icon.layers.length >= 3);
  check(`${icon.id}-highlight`, icon.layers.some((l) => l.highlight === true));
  check(`${icon.id}-names`, icon.nameKo.length > 0 && icon.nameEn.length > 0);
  check(`${icon.id}-frozen`, Object.isFrozen(icon) && Object.isFrozen(icon.layers) && Object.isFrozen(icon.gradients));
  const built = buildItemIconSvg(icon.id, { idPrefix: 'qa' });
  check(`${icon.id}-svg-ok`, built.ok && built.svg.startsWith('<svg') && built.svg.endsWith('</svg>'));
  check(`${icon.id}-svg-deterministic-with-prefix`,
    buildItemIconSvg(icon.id, { idPrefix: 'qa' }).svg === built.svg);
  check(`${icon.id}-svg-no-script`, !/<script|foreignObject|<image|on\w+=|https?:|javascript:/i.test(built.svg));
  for (const g of icon.gradients) {
    check(`${icon.id}-${g.id}-defined`, built.svg.includes(`id="qa-${g.id}"`));
  }
  check(`${icon.id}-get`, getItemIcon(icon.id)?.id === icon.id);
}

// 반환값 격리: 복사본을 바꿔도 원본 불변
const copy = getItemIcon('longsword');
check('copy-frozen', Object.isFrozen(copy) && Object.isFrozen(copy.layers[0]));
try { copy.layers[0].fill = '#000000'; } catch { /* frozen */ }
check('copy-isolated', getItemIcon('longsword').layers[0].fill !== '#000000');

// 크기/제목 옵션
check('size-ok', buildItemIconSvg('ring', { size: 128 }).svg.includes('width="128"'));
// 닷 반례: 작은 size가 0으로 반올림 출력되지 않는다
const tiny = buildItemIconSvg('ring', { size: 0.0001 });
check('size-tiny-not-zero', tiny.ok && tiny.svg.includes('width="0.0001"')
  && tiny.svg.includes('height="0.0001"') && !tiny.svg.includes('width="0"'));
const tinier = buildItemIconSvg('ring', { size: 1e-9 });
check('size-tinier-not-zero', tinier.ok && !tinier.svg.includes('width="0"')
  && /width="[^"]*[1-9][^"]*"/.test(tinier.svg));
check('size-fraction-preserved', buildItemIconSvg('ring', { size: 12.3456 }).svg.includes('width="12.3456"'));
// 닷 반례: 같은 아이콘 인라인 반복 시 gradient id 중복 없음
function svgIds(svg) { return [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]); }
function svgUrlRefs(svg) { return [...svg.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]); }
const inlineA = buildItemIconSvg('longsword').svg;
const inlineB = buildItemIconSvg('longsword').svg;
const inlineC = buildItemIconSvg('shield').svg;
const allInlineIds = [...svgIds(inlineA), ...svgIds(inlineB), ...svgIds(inlineC)];
check('inline-no-duplicate-gradient-ids', new Set(allInlineIds).size === allInlineIds.length);
check('inline-default-unique-per-call', inlineA !== inlineB);
for (const [name, svg] of [['a', inlineA], ['b', inlineB], ['c', inlineC]]) {
  const ids = new Set(svgIds(svg));
  check(`inline-refs-resolve-${name}`, svgUrlRefs(svg).every((r) => ids.has(r)));
  check(`inline-ids-unique-${name}`, ids.size === svgIds(svg).length);
}
const prefixed = buildItemIconSvg('longsword', { idPrefix: 'slot1' }).svg;
check('id-prefix-applied', svgIds(prefixed).every((i) => i.startsWith('slot1-longsword-'))
  && svgUrlRefs(prefixed).every((r) => r.startsWith('slot1-longsword-')));
check('title-escaped', buildItemIconSvg('ring', { title: '<b>"x"</b>' }).svg.includes('&lt;b&gt;&quot;x&quot;&lt;/b&gt;'));
check('title-no-raw-tag', !buildItemIconSvg('ring', { title: '<script>' }).svg.includes('<script>'));

// fail-closed 반례: 조회/생성
for (const bad of [null, undefined, 42, '', 'LONG SWORD', '__proto__', 'constructor', 'no_such_icon', ['ring'], {}]) {
  check(`get-bad-${String(bad)}`, getItemIcon(bad) === null);
  check(`build-bad-${String(bad)}`, buildItemIconSvg(bad).ok === false);
}
for (const badOpts of [null, [], 'x', 42, { size: 0 }, { size: -1 }, { size: NaN }, { size: Infinity },
  { size: Number.MAX_VALUE }, { size: '64' }, { size: 513 }, { title: '' }, { title: 42 },
  { title: 'x'.repeat(81) }, { unknown: 1 }, { size: 64, extra: true },
  { idPrefix: '' }, { idPrefix: 'Bad Id' }, { idPrefix: 42 }, { idPrefix: null },
  { idPrefix: '-x' }, { idPrefix: 'x'.repeat(42) }, { idPrefix: 'a"b' }, { idPrefix: ['a'] }]) {
  check(`build-bad-opts-${JSON.stringify(badOpts)}`, buildItemIconSvg('ring', badOpts).ok === false);
}
for (const badCat of [null, 42, '', 'weapon ', 'WEAPON', '__proto__', ['weapon']]) {
  const r = listItemIcons(badCat);
  check(`list-bad-${String(badCat)}`, r.ok === false && r.icons.length === 0);
}

// fail-closed 반례: 카탈로그 오염 (예외 없이 ok:false)
function expectInvalid(name, mutate) {
  const c = clone(ITEM_ICONS_HD);
  mutate(c);
  let r;
  try { r = validateIconCatalog(c); } catch { r = null; }
  check(`invalid-${name}`, r !== null && r.ok === false && r.errors.length > 0);
}
check('invalid-null-catalog', validateIconCatalog(null).ok === false);
check('invalid-object-catalog', validateIconCatalog({}).ok === false);
check('invalid-string-catalog', validateIconCatalog('x').ok === false);
const sparse = clone(ITEM_ICONS_HD); delete sparse[3];
check('invalid-sparse-catalog', validateIconCatalog(sparse).ok === false);
expectInvalid('count-23', (c) => { c.pop(); });
expectInvalid('count-25', (c) => { c.push(clone(c[0])); });
expectInvalid('null-icon', (c) => { c[0] = null; });
expectInvalid('array-icon', (c) => { c[0] = []; });
expectInvalid('duplicate-id', (c) => { c[1].id = c[0].id; });
expectInvalid('bad-id', (c) => { c[0].id = 'Bad Id!'; });
expectInvalid('proto-id', (c) => { c[0].id = '__proto__'; });
expectInvalid('bad-category', (c) => { c[0].category = 'food'; });
expectInvalid('category-count', (c) => { c[0].category = 'loot'; });
expectInvalid('bad-viewbox', (c) => { c[0].viewBox = '0 0 32 32'; });
expectInvalid('unknown-key', (c) => { c[0].evil = 1; });
expectInvalid('name-injection', (c) => { c[0].nameKo = '<script>'; });
expectInvalid('empty-name', (c) => { c[0].nameEn = ''; });
expectInvalid('gradients-null', (c) => { c[0].gradients = null; });
expectInvalid('gradients-one', (c) => { c[0].gradients = [c[0].gradients[0]]; });
expectInvalid('gradient-null', (c) => { c[0].gradients[0] = null; });
expectInvalid('gradient-duplicate', (c) => { c[1].gradients[0].id = c[0].gradients[0].id; });
expectInvalid('gradient-not-namespaced', (c) => { c[0].gradients[0].id = 'other-g0'; });
expectInvalid('gradient-bad-kind', (c) => { c[0].gradients[0].kind = 'radial'; });
expectInvalid('gradient-nan', (c) => { c[0].gradients[0].x1 = NaN; });
expectInvalid('gradient-stop-null', (c) => { c[0].gradients[0].stops[0] = null; });
expectInvalid('gradient-stop-color', (c) => { c[0].gradients[0].stops[0].color = 'red'; });
expectInvalid('gradient-stop-offset-order', (c) => { c[0].gradients[0].stops[1].offset = 0; });
expectInvalid('layers-null', (c) => { c[0].layers = null; });
expectInvalid('layers-sparse', (c) => { delete c[0].layers[1]; });
expectInvalid('layer-null', (c) => { c[0].layers[0] = null; });
expectInvalid('layer-undefined', (c) => { c[0].layers[0] = undefined; });
expectInvalid('layer-number', (c) => { c[0].layers[0] = 42; });
expectInvalid('layer-bad-kind', (c) => { c[0].layers[0].kind = 'image'; });
expectInvalid('layer-unknown-key', (c) => { c[0].layers[0].href = 'x'; });
expectInvalid('layer-unresolved-fill', (c) => { c[0].layers[0].fill = 'no-such-gradient'; });
expectInvalid('layer-fill-url', (c) => { c[0].layers[0].fill = 'url(evil)'; });
expectInvalid('layer-bad-stroke', (c) => { c[0].layers[1].stroke = 'white'; });
expectInvalid('layer-opacity-nan', (c) => { c[0].layers[1].opacity = NaN; });
expectInvalid('layer-opacity-over', (c) => { c[0].layers[1].opacity = 1.5; });
expectInvalid('layer-highlight-string', (c) => { c[0].layers[1].highlight = 'yes'; });
expectInvalid('no-highlight', (c) => { for (const l of c[0].layers) delete l.highlight; });
expectInvalid('path-injection', (c) => {
  const p = c.flatMap((i) => i.layers).find((l) => l.kind === 'path');
  p.d = 'M0 0"/><script>alert(1)</script>';
});
expectInvalid('points-injection', (c) => {
  const p = c.flatMap((i) => i.layers).find((l) => l.kind === 'polygon');
  p.points = '0,0 1,1"/><script>';
});
expectInvalid('circle-nan', (c) => {
  const p = c.flatMap((i) => i.layers).find((l) => l.kind === 'circle');
  p.r = NaN;
});
expectInvalid('circle-negative', (c) => {
  const p = c.flatMap((i) => i.layers).find((l) => l.kind === 'circle');
  p.r = -3;
});
expectInvalid('rect-zero-width', (c) => {
  const p = c.flatMap((i) => i.layers).find((l) => l.kind === 'rect');
  p.width = 0;
});
expectInvalid('rotate-huge', (c) => { c[2].layers[2].rotate = Number.MAX_VALUE; });

// VERIFICATION_LEVELS 구분 표기
check('verification-levels', VERIFICATION_LEVELS.dataDefinition === 'verified-by-unit-tests'
  && VERIFICATION_LEVELS.browserRender === 'unverified'
  && VERIFICATION_LEVELS.mainGameIntegration === 'unverified'
  && VERIFICATION_LEVELS.realDevice === 'unverified'
  && Object.isFrozen(VERIFICATION_LEVELS));

console.log(`OO2 item_icons_hd: ${pass} pass, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
