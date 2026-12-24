// PPP4 QA — bag_icon_rarity_frames_v49 (Node, 순수 로직만; 렌더/실기기 미검증)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  VERIFICATION_LEVELS, EQUIPMENT_KINDS, RARITIES, FRAME_STATES, EXPECTED_FRAME_COUNT, CALM_LIMITS,
  BAG_ICON_RARITY_FRAMES, validateFrameCatalog, getBagIconFrame, listBagIconFrames,
  resolveBagIconFrame, contrastRatio, relativeLuminance, hslSaturation,
} from '../src/rpg/bag_icon_rarity_frames_v49.js';

let pass = 0;
const t = (name, fn) => { fn(); pass += 1; };
const clone = (v) => JSON.parse(JSON.stringify(v));

t('verification levels honest', () => {
  assert.equal(VERIFICATION_LEVELS.module, 'module-qa');
  assert.equal(VERIFICATION_LEVELS.browserRender, 'unverified');
  assert.equal(VERIFICATION_LEVELS.mainGameIntegration, 'unverified');
  assert.equal(VERIFICATION_LEVELS.realDevice, 'unverified');
});
t('catalog 8 kinds x 4 rarities = 32, complete matrix', () => {
  assert.equal(EQUIPMENT_KINDS.length, 8);
  assert.equal(RARITIES.length, 4);
  assert.equal(EXPECTED_FRAME_COUNT, 32);
  assert.equal(BAG_ICON_RARITY_FRAMES.length, 32);
  const pairs = new Set(BAG_ICON_RARITY_FRAMES.map((e) => `${e.kind}/${e.rarity}`));
  assert.equal(pairs.size, 32);
  for (const k of EQUIPMENT_KINDS) for (const r of RARITIES) assert.ok(pairs.has(`${k}/${r}`), `${k}/${r}`);
  assert.equal(new Set(BAG_ICON_RARITY_FRAMES.map((e) => e.id)).size, 32);
});
t('canonical catalog validates', () => assert.deepEqual(validateFrameCatalog(), { ok: true, errors: [] }));
t('deep-frozen catalog, mutation throws in strict ESM', () => {
  assert.ok(Object.isFrozen(BAG_ICON_RARITY_FRAMES));
  assert.ok(Object.isFrozen(BAG_ICON_RARITY_FRAMES[0].frame));
  assert.throws(() => { BAG_ICON_RARITY_FRAMES[0].frame.color = '#ff0000'; }, TypeError);
});
t('contrast math known values', () => {
  assert.ok(Math.abs(contrastRatio('#000000', '#ffffff') - 21) < 1e-9);
  assert.equal(contrastRatio('#262a30', '#262a30'), 1);
  assert.equal(contrastRatio('#fff', '#ffffff'), null); // 3자리 hex 거부
  assert.equal(contrastRatio('red', '#ffffff'), null);
  assert.equal(contrastRatio(null, '#ffffff'), null);
  assert.equal(relativeLuminance('#GGGGGG'), null);
  assert.equal(hslSaturation('#808080'), 0);
});
t('every frame/label meets contrast floors vs its background', () => {
  for (const e of BAG_ICON_RARITY_FRAMES) {
    assert.ok(contrastRatio(e.frame.color, e.background.base) >= CALM_LIMITS.minFrameContrast, e.id);
    assert.ok(contrastRatio(e.text.labelColor, e.background.base) >= CALM_LIMITS.minLabelContrast, e.id);
  }
});
t('calm tones: low saturation, weak static glow, no pulse', () => {
  for (const e of BAG_ICON_RARITY_FRAMES) {
    assert.ok(hslSaturation(e.frame.color) <= CALM_LIMITS.maxFrameSaturation, e.id);
    assert.ok(e.background.glowOpacity <= CALM_LIMITS.maxGlowOpacity, e.id);
    assert.equal(e.background.pulse, 'none');
    assert.notEqual(e.frame.color, '#ffffff');
    assert.notEqual(e.background.base, '#000000');
  }
});
t('rarity distinguished by shape, not color only', () => {
  const byRarity = RARITIES.map((r) => BAG_ICON_RARITY_FRAMES.find((e) => e.rarity === r));
  assert.equal(new Set(byRarity.map((e) => e.frame.cornerShape)).size, 4);
  assert.equal(new Set(byRarity.map((e) => e.frame.pattern)).size, 4);
  assert.deepEqual(byRarity.map((e) => e.frame.pips), [1, 2, 3, 4]);
  assert.deepEqual(byRarity.map((e) => e.rank), [1, 2, 3, 4]);
  for (const e of BAG_ICON_RARITY_FRAMES) {
    assert.equal(e.accessibility.colorOnly, false);
    assert.ok(e.accessibility.shapeCue.includes(e.frame.cornerShape));
  }
});
t('glow/width monotonic with rarity per kind', () => {
  for (const k of EQUIPMENT_KINDS) {
    const rows = RARITIES.map((r) => getBagIconFrame(k, r));
    for (let i = 1; i < 4; i += 1) {
      assert.ok(rows[i].background.glowOpacity > rows[i - 1].background.glowOpacity, k);
      assert.ok(rows[i].frame.widthPx >= rows[i - 1].frame.widthPx, k);
      assert.ok(rows[i].background.glowRadiusPct > rows[i - 1].background.glowRadiusPct, k);
    }
  }
});
t('icon mapping per kind stable across rarities, distinct motifs', () => {
  const motifs = new Set();
  for (const k of EQUIPMENT_KINDS) {
    const icons = RARITIES.map((r) => getBagIconFrame(k, r).icon);
    assert.ok(icons.every((ic) => ic.iconId === icons[0].iconId && ic.motif === icons[0].motif));
    motifs.add(icons[0].motif);
  }
  assert.equal(motifs.size, 8);
  assert.equal(getBagIconFrame('weapon', 'epic').icon.iconId, 'longsword');
  assert.equal(getBagIconFrame('armor', 'rare').icon.iconId, 'cuirass');
});
t('get: unknown kind/rarity fail-closed, copy isolation', () => {
  assert.equal(getBagIconFrame('potion', 'rare'), null);
  assert.equal(getBagIconFrame('weapon', 'mythic'), null);
  assert.equal(getBagIconFrame('constructor', 'rare'), null);
  assert.equal(getBagIconFrame(null, null), null);
  const a = getBagIconFrame('ring', 'legendary');
  assert.ok(Object.isFrozen(a) && Object.isFrozen(a.background));
  assert.notEqual(a, getBagIconFrame('ring', 'legendary'));
});
t('list: filters and bad input', () => {
  assert.equal(listBagIconFrames().frames.length, 32);
  assert.equal(listBagIconFrames({ kind: 'boots' }).frames.length, 4);
  assert.equal(listBagIconFrames({ rarity: 'epic' }).frames.length, 8);
  assert.equal(listBagIconFrames({ kind: 'boots', rarity: 'epic' }).frames.length, 1);
  assert.equal(listBagIconFrames({ kind: 'potion' }).ok, false);
  assert.equal(listBagIconFrames({ rarity: 'mythic' }).ok, false);
  assert.equal(listBagIconFrames({ extra: 1 }).ok, false);
  assert.equal(listBagIconFrames('boots').ok, false);
  assert.equal(listBagIconFrames(null).ok, false);
});
t('resolve states preserve shape cue', () => {
  for (const state of FRAME_STATES) {
    const r = resolveBagIconFrame({ kind: 'helm', rarity: 'epic', state });
    assert.equal(r.ok, true, state);
    assert.equal(r.frame.render.shapeCuePreserved, true);
    assert.equal(r.frame.frame.cornerShape, 'notched');
    assert.equal(r.frame.frame.pips, 3);
    assert.equal(r.frame.render.pulse, 'none');
  }
  const sel = resolveBagIconFrame({ kind: 'helm', rarity: 'epic', state: 'selected' }).frame;
  assert.equal(sel.render.selectionRing.widthPx, 2);
  const dis = resolveBagIconFrame({ kind: 'helm', rarity: 'epic', state: 'disabled' }).frame;
  assert.equal(dis.render.iconOpacity, 0.45);
  assert.ok(dis.render.glowOpacity < dis.background.glowOpacity);
  assert.equal(dis.render.lockBadge, false);
  assert.equal(resolveBagIconFrame({ kind: 'helm', rarity: 'epic', state: 'locked' }).frame.render.lockBadge, true);
  assert.equal(resolveBagIconFrame({ kind: 'helm', rarity: 'rare' }).frame.state, 'normal'); // 기본값
});
t('resolve bad input fail-closed', () => {
  assert.equal(resolveBagIconFrame(null).ok, false);
  assert.equal(resolveBagIconFrame({ kind: 'helm' }).ok, false);
  assert.equal(resolveBagIconFrame({ kind: 'helm', rarity: 'epic', state: 'hover' }).ok, false);
  assert.equal(resolveBagIconFrame({ kind: 'helm', rarity: 'epic', onclick: 'x' }).ok, false);
  assert.equal(resolveBagIconFrame([{ kind: 'helm' }]).ok, false);
});
t('descriptor: getter never runs (resolve + catalog)', () => {
  let n = 0;
  const evil = { kind: 'weapon', rarity: 'rare' };
  Object.defineProperty(evil, 'state', { enumerable: true, get() { n += 1; throw new Error('x'); } });
  assert.equal(resolveBagIconFrame(evil).ok, false);
  const cat = clone(BAG_ICON_RARITY_FRAMES);
  Object.defineProperty(cat[0], 'id', { enumerable: true, get() { n += 1; throw new Error('x'); } });
  assert.equal(validateFrameCatalog(cat).ok, false);
  assert.equal(n, 0);
});
t('catalog tamper rejected even if plausible', () => {
  const c1 = clone(BAG_ICON_RARITY_FRAMES); c1[0].frame.color = '#a8b0b8'; // 대비 통과할 법한 색
  assert.deepEqual(validateFrameCatalog(c1).errors, ['catalog:tampered']);
  const c2 = clone(BAG_ICON_RARITY_FRAMES); c2[5].background.glowOpacity = 0.2;
  assert.equal(validateFrameCatalog(c2).ok, false);
  const c3 = clone(BAG_ICON_RARITY_FRAMES); c3[0].extra = 1;
  assert.equal(validateFrameCatalog(c3).ok, false);
  const c4 = clone(BAG_ICON_RARITY_FRAMES); delete c4[0].frame.pips;
  assert.equal(validateFrameCatalog(c4).ok, false);
  const c5 = clone(BAG_ICON_RARITY_FRAMES); c5[0].frame.color = '#FF0000'; // 대문자/네온
  assert.equal(validateFrameCatalog(c5).ok, false);
});
t('catalog duplicate / missing / sparse rejected', () => {
  const dup = clone(BAG_ICON_RARITY_FRAMES); dup[1] = clone(dup[0]);
  const r = validateFrameCatalog(dup);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes('duplicate')));
  assert.ok(r.errors.some((e) => e.includes('missing')));
  const short = clone(BAG_ICON_RARITY_FRAMES).slice(0, 31);
  assert.equal(validateFrameCatalog(short).ok, false);
  const sparse = clone(BAG_ICON_RARITY_FRAMES); delete sparse[3];
  assert.equal(validateFrameCatalog(sparse).ok, false);
  const extra = clone(BAG_ICON_RARITY_FRAMES); extra.push(clone(extra[0]));
  assert.equal(validateFrameCatalog(extra).ok, false);
  assert.equal(validateFrameCatalog('nope').ok, false);
  assert.equal(validateFrameCatalog(null).ok, false);
  assert.equal(validateFrameCatalog({}).ok, false);
});
t('catalog aliasing / cycle / symbol / proto keys rejected', () => {
  const alias = clone(BAG_ICON_RARITY_FRAMES); alias[1].frame = alias[0].frame; // 공유 참조
  assert.equal(validateFrameCatalog(alias).ok, false);
  const cyc = clone(BAG_ICON_RARITY_FRAMES); cyc[0].frame.self = cyc[0].frame;
  assert.equal(validateFrameCatalog(cyc).ok, false);
  const sym = clone(BAG_ICON_RARITY_FRAMES); sym[0][Symbol('x')] = 1;
  assert.equal(validateFrameCatalog(sym).ok, false);
  const proto = JSON.parse(JSON.stringify(BAG_ICON_RARITY_FRAMES));
  Object.defineProperty(proto[0], '__proto__', { enumerable: true, value: { polluted: true } });
  assert.equal(validateFrameCatalog(proto).ok, false);
  assert.equal({}.polluted, undefined);
  const arrExtra = clone(BAG_ICON_RARITY_FRAMES); arrExtra.extra = 1;
  assert.equal(validateFrameCatalog(arrExtra).ok, false);
});
t('non-finite / -0 numbers rejected via snapshot', () => {
  const c = clone(BAG_ICON_RARITY_FRAMES); c[0].background.glowOpacity = NaN;
  assert.equal(validateFrameCatalog(c).ok, false);
  const c2 = clone(BAG_ICON_RARITY_FRAMES); c2[0].icon.opticalOffsetY = -0;
  assert.equal(validateFrameCatalog(c2).ok, false);
});
t('source has no DOM / Math.random / timers / network', () => {
  const src = readFileSync(new URL('../src/rpg/bag_icon_rarity_frames_v49.js', import.meta.url), 'utf8')
    .split('\n').filter((line) => !line.trim().startsWith('//')).join('\n');
  for (const bad of ['Math.random', 'document.', 'window.', 'setInterval', 'setTimeout', 'fetch(', 'localStorage']) {
    assert.ok(!src.includes(bad), bad);
  }
});

console.log(`PPP4 QA ${pass} pass, 0 fail`);
