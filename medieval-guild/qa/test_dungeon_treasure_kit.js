// test_dungeon_treasure_kit.js — MM3 dungeon_treasure_kit 단위 테스트 (MUSE).
// 실행: node medieval-guild/qa/test_dungeon_treasure_kit.js
// 데이터 정의만 검증한다. 로드/렌더/판정은 검증하지 않는다.
import { readFileSync } from 'node:fs';
import {
  VERIFICATION_LEVELS, STD_MATERIAL_CODES, ANISOTROPIC_METAL_CODES,
  SMOOTHING_TAGS, RARITIES, CHEST_STATES, TREASURE_LIMITS,
  listTreasureIds, getTreasure, listTreasures, validateTreasure,
  validateRegistry, chestStateSpec, sampleBeam, beamForRarity,
  summarizeBudget, buildTreasureSpec,
} from '../src/dungeon/dungeon_treasure_kit.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const clone = (v) => JSON.parse(JSON.stringify(v));
const noThrow = (fn) => { try { return { ok: true, v: fn() }; } catch { return { ok: false }; } };

// 검증 수준
check('verification levels 4', VERIFICATION_LEVELS.length === 4);
check('only data-definition verified',
  VERIFICATION_LEVELS.filter((v) => v.verifiedByThisModule).length === 1
  && VERIFICATION_LEVELS[0].id === 'data-definition');
for (const id of ['load', 'render', 'judgment']) {
  check(`${id} unverified`,
    VERIFICATION_LEVELS.find((v) => v.id === id).verifiedByThisModule === false);
}
check('std codes 8', STD_MATERIAL_CODES.length === 8);
check('aniso metals 3', ANISOTROPIC_METAL_CODES.length === 3);
check('rarities 4', RARITIES.length === 4);
check('chest states 4', CHEST_STATES.length === 4);

// 레지스트리
check('registry valid', validateRegistry().length === 0);
const ids = listTreasureIds();
check('items >= 8', ids.length >= 8);
check('ids unique', new Set(ids).size === ids.length);
for (const r of RARITIES) {
  check(`chest rarity ${r}`, listTreasures({ kind: 'chest', rarity: r }).length === 1);
}
for (const id of ids) {
  const it = getTreasure(id);
  check(`${id} valid`, validateTreasure(clone(it)).length === 0);
  check(`${id} originY 0`, it.originY === 0);
  check(`${id} frozen`, Object.isFrozen(it) && Object.isFrozen(it.parts));
  check(`${id} mobile<=desktop`, it.budget.mobileTris <= it.budget.desktopTris);
  check(`${id} mobile ratio`, it.budget.mobileTris / it.budget.desktopTris
    <= TREASURE_LIMITS.mobileTrisRatioMax);
  check(`${id} parts sum`, it.parts.reduce((s, p) => s + p.tris, 0) === it.budget.desktopTris);
  check(`${id} meshes=parts`, it.budget.meshes === it.parts.length);
  for (const p of it.parts) {
    check(`${id}.${p.slot} std`, STD_MATERIAL_CODES.includes(p.stdCode));
    check(`${id}.${p.slot} tag`, p.smoothingTag === null || SMOOTHING_TAGS.includes(p.smoothingTag));
    check(`${id}.${p.slot} aniso`, p.anisotropic === ANISOTROPIC_METAL_CODES.includes(p.stdCode));
  }
}
check('unknown id null', getTreasure('nope') === null && getTreasure(null) === null
  && getTreasure(42) === null && getTreasure('__proto__') === null);
check('list all', listTreasures().length === ids.length);
check('list bad filter null', listTreasures({ kind: 'nope' }) === null
  && listTreasures(null) === null && listTreasures([]) === null
  && listTreasures({ rarity: 1 }) === null);

// 상태 표
for (const st of CHEST_STATES) {
  const s = chestStateSpec('chest_legendary', st);
  check(`state ${st}`, s !== null && s.state === st && Number.isFinite(s.lidDeg));
}
check('closed lid 0', chestStateSpec('chest_common', 'closed').lidDeg === 0);
check('open lid > closed', chestStateSpec('chest_common', 'open').lidDeg > 0);
check('looted beam 0', chestStateSpec('chest_common', 'looted').beamScale === 0);
check('closed interactable', chestStateSpec('chest_common', 'closed').interactable === true);
check('bad state null', chestStateSpec('chest_common', 'nope') === null
  && chestStateSpec(null, 'open') === null && chestStateSpec('nope', 'open') === null);

// 빛기둥 샘플 결정론 + 비유한 거부
const b1 = sampleBeam('loot_beam', 1.5); const b2 = sampleBeam('loot_beam', 1.5);
check('beam deterministic', JSON.stringify(b1) === JSON.stringify(b2));
check('beam finite', Number.isFinite(b1.heightM) && b1.opacity >= 0 && b1.opacity <= 1);
for (const t of [Number.NaN, Number.POSITIVE_INFINITY, -1, '1', null, undefined]) {
  const r = noThrow(() => sampleBeam('loot_beam', t));
  check(`beam t=${String(t)} null`, r.ok && r.v === null);
}
check('beam huge t finite or null', (() => {
  const r = noThrow(() => sampleBeam('loot_beam', Number.MAX_VALUE));
  return r.ok && (r.v === null || Number.isFinite(r.v.heightM));
})());
for (const r of RARITIES) {
  const beam = beamForRarity(r);
  check(`beam rarity ${r}`, beam !== null && beam.heightM > 0);
}
check('beam heights ascend', beamForRarity('common').heightM < beamForRarity('rare').heightM
  && beamForRarity('rare').heightM < beamForRarity('epic').heightM
  && beamForRarity('epic').heightM < beamForRarity('legendary').heightM);
check('beam bad rarity null', beamForRarity('mythic') === null && beamForRarity(null) === null);

// 예산 요약
const sum = summarizeBudget();
check('summary count', sum.count === ids.length);
check('summary mobile<=desktop', sum.mobileTris <= sum.desktopTris && sum.mobileRatio <= 0.65);

// 스펙 빌드
check('spec desktop', buildTreasureSpec('chest_rare').tier === 'desktop');
check('spec mobile tris', buildTreasureSpec('chest_rare', { tier: 'mobile' }).tris
  === getTreasure('chest_rare').budget.mobileTris);
check('spec bad tier null', buildTreasureSpec('chest_rare', { tier: 'vr' }) === null);
check('spec bad options null', buildTreasureSpec('chest_rare', null) === null
  && buildTreasureSpec('chest_rare', []) === null
  && buildTreasureSpec('nope') === null);

// ---- 오염 입력 반례 (예외 없이 fail-closed) ----
const base = () => clone(getTreasure('chest_rare'));
const badCases = [
  ['null input', null], ['array input', []], ['number input', 42],
  ['string input', 'chest'], ['undefined input', undefined],
];
for (const [name, v] of badCases) {
  const r = noThrow(() => validateTreasure(v));
  check(`validate ${name}`, r.ok && Array.isArray(r.v) && r.v.length > 0);
}
{
  const v = base(); v.parts = [null];
  const r = noThrow(() => validateTreasure(v));
  check('parts=[null] no throw + errors', r.ok && r.v.includes('part:not-plain-object'));
}
{
  const v = base(); v.parts = [undefined, 42, 'x'];
  const r = noThrow(() => validateTreasure(v));
  check('parts mixed junk', r.ok && r.v.length > 0);
}
{
  const v = base(); const sparse = []; sparse[2] = v.parts[0]; v.parts = sparse;
  const r = noThrow(() => validateTreasure(v));
  check('sparse parts rejected', r.ok && r.v.includes('sparse-parts'));
}
{
  const v = base(); v.parts = 'not-array';
  check('non-array parts', validateTreasure(v).includes('bad-parts'));
  const w = base(); w.parts = { 0: w.parts[0] };
  check('object parts', validateTreasure(w).includes('bad-parts'));
}
{
  const v = base(); v.heightM = Number.NaN;
  check('NaN height', validateTreasure(v).includes('bad-height'));
  const w = base(); w.beam.heightM = Number.POSITIVE_INFINITY;
  check('Infinity beam', validateTreasure(w).includes('beam:bad-height'));
  const u = base(); u.glow.emissiveIntensity = Number.MAX_VALUE;
  check('MAX_VALUE glow', validateTreasure(u).includes('glow:bad-intensity'));
}
{
  const v = base(); v.budget.mobileTris = v.budget.desktopTris + 1;
  check('mobile>desktop rejected', validateTreasure(v).includes('budget:mobile-exceeds-desktop'));
  const w = base(); w.budget.mobileTris = w.budget.desktopTris;
  check('mobile ratio rejected', validateTreasure(w).includes('budget:mobile-ratio'));
}
{
  const v = JSON.parse('{"__proto__":{"polluted":true}}');
  Object.assign(v, base());
  const r = noThrow(() => validateTreasure(v));
  check('proto key rejected', r.ok && r.v.includes('polluted-key'));
  check('no global pollution', {}.polluted === undefined);
  const w = base(); w.glow = JSON.parse('{"color":"#FF0000","emissiveIntensity":1,'
    + '"particleRatePerSec":1,"bloomOwner":"engine","constructor":1}');
  check('nested constructor key', validateTreasure(w).includes('polluted-key'));
}
{
  const v = base(); v.parts[0].anisotropic = !v.parts[0].anisotropic;
  check('aniso mismatch', validateTreasure(v).includes('part:anisotropic-mismatch'));
  const w = base(); w.parts[0].stdCode = 'UNOBTAINIUM';
  check('bad std code', validateTreasure(w).length > 0);
  const u = base(); u.parts[0].smoothingTag = 42;
  check('non-string tag', validateTreasure(u).includes('part:bad-smoothing-tag'));
  const s = base(); s.parts[1].slot = s.parts[0].slot;
  check('duplicate slot', validateTreasure(s).includes('part:duplicate-slot'));
}
{
  const v = base(); v.lid = null;
  check('chest lid required', validateTreasure(v).includes('lid:required-for-chest'));
  const w = base(); w.collision = { shape: 'none', radiusM: 0.5, interactRadiusM: 1 };
  check('none collision radius', validateTreasure(w).includes('collision:none-must-zero'));
  const u = base(); u.dispose.preserveSharedPbrCache = false;
  check('dispose cache', validateTreasure(u).includes('dispose:must-preserve-cache'));
}


// MM3 DOT counterexamples: default spec path, budget caps, accessor safety
{
  const a = buildTreasureSpec('chest_common');
  const b = buildTreasureSpec('chest_common', {});
  check('spec default tris unified', a.tris === 1200 && b.tris === 1200 && a.tier === b.tier);
  const c = buildTreasureSpec('chest_common', { tier: 'desktop' });
  check('spec explicit desktop same', c.tris === a.tris);
}
{
  const v = base(); v.budget.verts = 1000000000;
  check('verts 1e9 rejected', validateTreasure(v).includes('budget:bad-verts'));
  const w = base(); w.budget.meshes = 1000000000;
  check('meshes 1e9 rejected', validateTreasure(w).includes('budget:bad-meshes'));
  const u = base(); u.budget.verts = 30001;
  check('verts over cap rejected', validateTreasure(u).includes('budget:bad-verts'));
  const t = base(); t.budget.verts = 30000;
  check('verts at cap ok', !validateTreasure(t).includes('budget:bad-verts'));
}
{
  const v = base();
  Object.defineProperty(v, 'id', { enumerable: true, get() { throw new Error('boom'); } });
  const r = noThrow(() => validateTreasure(v));
  check('accessor id no throw + rejected', r.ok && r.v.includes('accessor-property'));
  const w = base();
  Object.defineProperty(w.budget, 'verts', { enumerable: true, get() { throw new Error('boom'); } });
  const r2 = noThrow(() => validateTreasure(w));
  check('nested accessor no throw + rejected', r2.ok && r2.v.includes('accessor-property'));
  const u = base();
  Object.defineProperty(u.parts, '0', { enumerable: true, get() { throw new Error('boom'); } });
  const r3 = noThrow(() => validateTreasure(u));
  check('parts accessor no throw + rejected', r3.ok && r3.v.includes('accessor-property'));
  const opts = {};
  Object.defineProperty(opts, 'tier', { enumerable: true, get() { throw new Error('boom'); } });
  const r4 = noThrow(() => buildTreasureSpec('chest_common', opts));
  check('options accessor no throw + null', r4.ok && r4.v === null);
  const filt = {};
  Object.defineProperty(filt, 'kind', { enumerable: true, get() { throw new Error('boom'); } });
  const r5 = noThrow(() => listTreasures(filt));
  check('filter accessor no throw + null', r5.ok && r5.v === null);
}

// 소스 위생: DOM/Math.random 없음
const src = readFileSync(new URL('../src/dungeon/dungeon_treasure_kit.js', import.meta.url), 'utf8');
check('no Math.random', !src.includes('Math.random('));
check('no DOM', !/\bdocument\b|\bwindow\b/.test(src));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
