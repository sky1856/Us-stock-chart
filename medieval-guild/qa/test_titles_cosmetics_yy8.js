import assert from 'node:assert/strict';
import { TITLES, CAPES, AURAS, COSMETICS, validateCatalog, validateTitle, validateCosmetic, getTitle, getCosmetic, listTitles, listCosmetics, planTitleProgress, planEquipCosmetics } from '../src/rpg/titles_cosmetics_yy8.js';
let n = 0; const t = (name, fn) => { fn(); n++; };
t('catalog ok counts 20/10/10', () => { assert.equal(validateCatalog().ok, true); assert.equal(TITLES.length, 20); assert.equal(CAPES.length, 10); assert.equal(AURAS.length, 10); });
t('unique ids/names', () => { assert.equal(new Set(COSMETICS.map(c => c.id)).size, 20); assert.equal(new Set(TITLES.map(x => x.nameKo)).size, 20); });
t('all entries valid + cosmeticOnly', () => { TITLES.forEach(x => assert.equal(validateTitle(x).ok, true, x.id)); COSMETICS.forEach(c => { assert.equal(validateCosmetic(c).ok, true, c.id); assert.equal(c.cosmeticOnly, true); }); });
t('mobile<=desktop particles/tris', () => COSMETICS.forEach(c => { assert.ok(c.render.particlesMobile <= c.render.particlesDesktop, c.id); assert.ok(c.render.trisMobile <= c.render.trisDesktop, c.id); }));
t('get/list + prototype/unregistered', () => {
  assert.equal(getTitle('title_abyss_slayer').nameKo, '심연을 베어낸 자');
  assert.equal(getTitle('constructor'), null); assert.equal(getCosmetic('__proto__'), null);
  assert.equal(listTitles({ category: 'legend' }).length, 3);
  assert.equal(listTitles({ category: 'fly' }), null);
  assert.equal(listCosmetics({ kind: 'cape' }).length, 10);
  assert.equal(listCosmetics({ element: 'flame' }).length, 2);
  assert.equal(listCosmetics({ kind: 'hat' }), null);
});
t('title counterexamples', () => {
  assert.equal(validateTitle({ ...TITLES[0], bonusPct: 5 }).ok, false); // common cap 0
  assert.equal(validateTitle({ ...TITLES[18], category: 'combat' }).ok, true); // 단일 검증은 통과, 카탈로그에서 거부
  assert.equal(validateTitle({ ...TITLES[0], condition: { type: 'fly', targetId: 'hero', threshold: 1 } }).ok, false);
  assert.equal(validateTitle({ ...TITLES[0], condition: { type: 'boss_defeat', targetId: 'constructor', threshold: 1 } }).ok, false);
  assert.equal(validateTitle({ ...TITLES[0], condition: { type: 'level_reach', targetId: 'hero', threshold: 61 } }).ok, false);
  assert.equal(validateTitle({ ...TITLES[0], nameKo: 123 }).ok, false);
  assert.equal(validateTitle({ ...TITLES[0], nameKo: 'Novice' }).ok, false);
});
t('cosmetic counterexamples', () => {
  assert.equal(validateCosmetic({ ...CAPES[0], render: { ...CAPES[0].render, particlesMobile: 500 } }).ok, false);
  assert.equal(validateCosmetic({ ...CAPES[0], render: { ...CAPES[0].render, particlesDesktop: 10, particlesMobile: 11 } }).ok, false);
  assert.equal(validateCosmetic({ ...AURAS[0], render: { ...AURAS[0].render, trisDesktop: 100 } }).ok, false);
  assert.equal(validateCosmetic({ ...CAPES[0], cosmeticOnly: false }).ok, false);
  assert.equal(validateCosmetic({ ...CAPES[0], colorHex: 'red' }).ok, false);
  assert.equal(validateCosmetic({ ...CAPES[0], element: 'constructor' }).ok, false);
  assert.equal(validateCosmetic({ ...CAPES[0], render: { ...CAPES[0].render, emissive: 1e250 } }).ok, false);
});
t('catalog count/duplicate/mythic-category', () => {
  assert.equal(validateCatalog(TITLES.slice(0, 19)).ok, false);
  assert.equal(validateCatalog([...TITLES.slice(0, 19), TITLES[0]]).ok, false);
  const bad = TITLES.map(x => x.id === 'title_abyss_slayer' ? { ...x, category: 'combat' } : x);
  assert.equal(validateCatalog(bad).ok, false);
  assert.equal(validateCatalog(TITLES, AURAS, CAPES).ok, false);
});
t('progress plan', () => {
  const p = planTitleProgress({ titleId: 'title_monster_hunter', progress: { monster_kill: { any: 250 } } });
  assert.equal(p.ok, true); assert.equal(p.unlocked, false); assert.equal(p.remaining, 250); assert.equal(p.ratioPct, 50);
  assert.equal(planTitleProgress({ titleId: 'title_blood_lord_slayer', progress: { boss_defeat: { blood_lord: 1 } } }).unlocked, true);
  assert.equal(planTitleProgress({ titleId: 'title_blood_lord_slayer', progress: {} }).unlocked, false);
  assert.equal(planTitleProgress({ titleId: 'constructor', progress: {} }).ok, false);
  assert.equal(planTitleProgress({ titleId: 'title_novice', progress: { fly: { hero: 1 } } }).ok, false);
  assert.equal(planTitleProgress({ titleId: 'title_novice', progress: { level_reach: { hero: 1e250 } } }).ok, false);
  assert.equal(planTitleProgress({ titleId: 'title_novice', progress: { level_reach: { hero: -1 } } }).ok, false);
});
t('equip plan', () => {
  const p = planEquipCosmetics({ ownedTitleIds: ['title_abyss_slayer'], ownedCapeIds: ['cape_abyss'], ownedAuraIds: ['aura_abyss'], titleId: 'title_abyss_slayer', capeId: 'cape_abyss', auraId: 'aura_abyss' });
  assert.equal(p.ok, true); assert.equal(p.titleBonusPct, 5); assert.equal(p.cosmeticOnly, true);
  assert.ok(p.particles.mobile <= p.particles.desktop);
  const empty = planEquipCosmetics({ ownedTitleIds: [], ownedCapeIds: [], ownedAuraIds: [], titleId: null, capeId: null, auraId: null });
  assert.equal(empty.ok, true); assert.equal(empty.titleBonusPct, 0);
  assert.equal(planEquipCosmetics({ ownedTitleIds: [], ownedCapeIds: [], ownedAuraIds: [], capeId: 'cape_abyss' }).ok, false);
  assert.equal(planEquipCosmetics({ ownedTitleIds: ['constructor'], ownedCapeIds: [], ownedAuraIds: [] }).ok, false);
  assert.equal(planEquipCosmetics({ ownedTitleIds: ['title_novice', 'title_novice'], ownedCapeIds: [], ownedAuraIds: [] }).ok, false);
  assert.equal(planEquipCosmetics({ ownedTitleIds: [], ownedCapeIds: ['aura_abyss'], ownedAuraIds: [] }).ok, false); // 오라를 망토 보유로 위조
});
t('sparse/getter not invoked', () => {
  const sparse = []; sparse[2] = 'title_novice';
  assert.equal(planEquipCosmetics({ ownedTitleIds: sparse, ownedCapeIds: [], ownedAuraIds: [] }).ok, false);
  let calls = 0; const bad = { ownedCapeIds: [], ownedAuraIds: [] };
  Object.defineProperty(bad, 'ownedTitleIds', { enumerable: true, get() { calls++; throw new Error('x'); } });
  assert.equal(planEquipCosmetics(bad).ok, false); assert.equal(calls, 0);
  let calls2 = 0; const bad2 = { progress: {} };
  Object.defineProperty(bad2, 'titleId', { enumerable: true, get() { calls2++; return 'title_novice'; } });
  assert.equal(planTitleProgress(bad2).ok, false); assert.equal(calls2, 0);
  const badTitle = { ...TITLES[0] }; let calls3 = 0;
  Object.defineProperty(badTitle, 'bonusPct', { enumerable: true, get() { calls3++; return 0; } });
  assert.equal(validateTitle(badTitle).ok, false); assert.equal(calls3, 0);
});
console.log(`${n} pass, 0 fail`);
