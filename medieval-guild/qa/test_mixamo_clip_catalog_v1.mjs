// test_mixamo_clip_catalog_v1.mjs — Node QA (의존성 없음)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MODULE_ID, VERSION, BLOCK_META, GAME_ACTIONS, CHARACTER_CLASSES,
  DEFAULT_CLIPS, DEFAULT_CATALOG, MixamoCatalogError,
  validateClipDescriptor, validateCatalog, createCatalog,
  getClip, resolveClip, findClips, searchClips, coverageReport, getManifest,
} from '../src/rpg/mixamo_clip_catalog_v1.mjs';

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}
function throwsCode(fn, code) {
  assert.throws(fn, (err) => err instanceof MixamoCatalogError && err.code === code);
}
const base = () => ({
  id: 'test-idle', action: 'idle', mixamoName: 'Idle', loop: true,
  rootMotion: 'none', playbackSpeed: 1, blendInSec: 0.15, blendOutSec: 0.15,
  durationSec: 2,
});

// 메타
check('MODULE_ID/VERSION/BLOCK_META', () => {
  assert.equal(MODULE_ID, 'mixamo_clip_catalog_v1');
  assert.equal(VERSION, '1.0.0');
  assert.equal(BLOCK_META.id, MODULE_ID);
  assert.equal(BLOCK_META.version, VERSION);
  assert.equal(BLOCK_META.deterministic, true);
  assert.equal(BLOCK_META.usesRandom, false);
  assert.equal(BLOCK_META.assetOwnershipClaim, false);
  assert.ok(Object.isFrozen(BLOCK_META));
});

check('기본 카탈로그 유효 + 동결', () => {
  assert.equal(validateCatalog(DEFAULT_CLIPS).ok, true);
  assert.equal(DEFAULT_CATALOG.size, DEFAULT_CLIPS.length);
  assert.ok(Object.isFrozen(DEFAULT_CATALOG));
  assert.ok(Object.isFrozen(DEFAULT_CATALOG.entries));
  assert.ok(DEFAULT_CATALOG.entries.every((e) => Object.isFrozen(e) && Object.isFrozen(e.classes) && Object.isFrozen(e.tags)));
  assert.ok(DEFAULT_CATALOG.entries.every((e) => e.assetStatus === 'catalog-only-not-verified'));
});

check('전 동작 common 커버 + 직업×동작 커버리지 완전', () => {
  for (const action of GAME_ACTIONS) {
    assert.equal(resolveClip(undefined, action, 'common').action, action);
  }
  const cov = coverageReport();
  assert.equal(cov.complete, true);
  assert.equal(cov.missing, 0);
  assert.equal(cov.total, GAME_ACTIONS.length * CHARACTER_CLASSES.length);
  assert.equal(cov.resolved, cov.total);
});

check('직업 전용 우선, 없으면 common 폴백', () => {
  assert.equal(resolveClip(undefined, 'attack', 'warrior').id, 'warrior-attack');
  assert.equal(resolveClip(undefined, 'attack', 'mage').id, 'mage-attack');
  assert.equal(resolveClip(undefined, 'torchWalk', 'rogue').id, 'common-torch-walk');
  assert.equal(resolveClip(undefined, 'talk', 'cleric').id, 'common-talk');
  assert.equal(resolveClip(undefined, 'bowShoot', 'archer').id, 'archer-bow-shoot');
  assert.equal(resolveClip(undefined, 'bowShoot', 'warrior').id, 'common-bow-shoot');
});

check('루프/루트모션/속도/블렌드 메타', () => {
  const death = resolveClip(undefined, 'death', 'warrior');
  assert.equal(death.loop, false);
  assert.equal(death.holdLastFrame, true);
  assert.equal(death.interruptible, false);
  const walk = resolveClip(undefined, 'walk', 'common');
  assert.equal(walk.loop, true);
  assert.equal(walk.rootMotion, 'forward');
  for (const e of DEFAULT_CLIPS) {
    assert.ok(e.playbackSpeed >= 0.1 && e.playbackSpeed <= 4);
    assert.ok(e.blendInSec >= 0 && e.blendInSec <= 2);
    assert.ok(e.blendOutSec >= 0 && e.blendOutSec <= 2);
    assert.ok(e.durationSec > 0);
  }
});

check('getClip / 미등록 fail-closed', () => {
  assert.equal(getClip(undefined, 'common-idle').mixamoName, 'Idle');
  throwsCode(() => getClip(undefined, 'no-such-clip'), 'UNREGISTERED_CLIP');
  throwsCode(() => getClip(undefined, ''), 'INVALID_ID');
  throwsCode(() => getClip(undefined, 42), 'INVALID_ID');
  throwsCode(() => resolveClip(undefined, 'fly', 'warrior'), 'UNREGISTERED_ACTION');
  throwsCode(() => resolveClip(undefined, 'idle', 'paladin'), 'UNREGISTERED_CLASS');
  throwsCode(() => resolveClip(undefined, 'idle', 'warrior', { variant: 'alt' }), 'UNREGISTERED_CLIP');
  throwsCode(() => resolveClip(undefined, 'idle', 'warrior', { bogus: 1 }), 'UNKNOWN_FIELD');
});

check('findClips 필터 + 잘못된 필터 fail-closed', () => {
  const torch = findClips(undefined, { tag: 'torch' });
  assert.deepEqual(torch.map((e) => e.id), ['common-torch-idle', 'common-torch-walk']);
  assert.ok(findClips(undefined, { loop: true }).every((e) => e.loop));
  assert.ok(findClips(undefined, { action: 'attack', classId: 'warrior' })
    .every((e) => e.action === 'attack' && e.classes.includes('warrior')));
  throwsCode(() => findClips(undefined, { action: 'fly' }), 'UNREGISTERED_ACTION');
  throwsCode(() => findClips(undefined, { nope: 1 }), 'UNKNOWN_FIELD');
  throwsCode(() => findClips(undefined, null), 'CORRUPT_FILTERS');
});

check('searchClips 결정론 + 대소문자 무시', () => {
  const a = searchClips(undefined, 'MAGIC').map((e) => e.id);
  const b = searchClips(undefined, 'magic').map((e) => e.id);
  assert.deepEqual(a, b);
  assert.ok(a.length > 0);
  assert.equal(searchClips(undefined, '').length, DEFAULT_CLIPS.length);
  assert.equal(searchClips(undefined, 'zzz-no-match').length, 0);
  throwsCode(() => searchClips(undefined, 7), 'INVALID_QUERY');
});

check('결정론: 입력 순서 무관 동일 정렬, 입력 불변', () => {
  const reversed = [...DEFAULT_CLIPS].reverse();
  const snapshot = reversed.map((e) => e.id);
  const cat = createCatalog(reversed);
  assert.deepEqual(cat.entries.map((e) => e.id), DEFAULT_CATALOG.entries.map((e) => e.id));
  assert.deepEqual(reversed.map((e) => e.id), snapshot);
  assert.deepEqual(
    createCatalog(DEFAULT_CLIPS).entries.map((e) => e.id),
    createCatalog(DEFAULT_CLIPS).entries.map((e) => e.id),
  );
});

check('중복 id / 슬롯 fail-closed', () => {
  const dupId = [base(), { ...base(), action: 'talk' }];
  const r1 = validateCatalog(dupId);
  assert.equal(r1.ok, false);
  assert.ok(r1.errors.some((e) => e.code === 'DUPLICATE_ID'));
  throwsCode(() => createCatalog(dupId), 'INVALID_CATALOG');

  const dupSlot = [base(), { ...base(), id: 'other-idle' }];
  const r2 = validateCatalog(dupSlot);
  assert.equal(r2.ok, false);
  assert.ok(r2.errors.some((e) => e.code === 'DUPLICATE_SLOT'));

  // variant가 다르면 같은 action/class라도 허용
  const okVariants = [base(), { ...base(), id: 'test-idle-alt', variant: 'alt' }];
  assert.equal(validateCatalog(okVariants).ok, true);
  assert.equal(resolveClip(okVariants, 'idle', 'common', { variant: 'alt' }).id, 'test-idle-alt');
});

check('손상 descriptor 검사 (던지지 않고 ok:false)', () => {
  const cases = [
    null, undefined, 42, 'idle', [], () => {},
    { ...base(), extra: 1 },
    { ...base(), playbackSpeed: Number.NaN },
    { ...base(), playbackSpeed: Infinity },
    { ...base(), playbackSpeed: 99 },
    { ...base(), blendInSec: -1 },
    { ...base(), durationSec: 0 },
    { ...base(), loop: 'yes' },
    { ...base(), loop: false }, // idle은 loop=true 강제
    { ...base(), action: 'fly' },
    { ...base(), rootMotion: 'teleport' },
    { ...base(), mixamoName: 'idle.fbx' },
    { ...base(), mixamoName: 'path/to/Idle' },
    { ...base(), classes: ['warrior', 'warrior'] },
    { ...base(), classes: ['common', 'warrior'] },
    { ...base(), classes: ['paladin'] },
    { ...base(), tags: ['ok', 'ok'] },
    { ...base(), priority: 1.5 },
    { ...base(), assetStatus: 'owned' },
  ];
  for (const c of cases) {
    const r = validateClipDescriptor(c);
    assert.equal(r.ok, false, JSON.stringify(c));
    assert.ok(r.errors.length > 0);
  }
  const missing = base();
  delete missing.mixamoName;
  assert.equal(validateClipDescriptor(missing).ok, false);
  // throwing getter
  const evil = {};
  Object.defineProperty(evil, 'id', { enumerable: true, get() { throw new Error('boom'); } });
  assert.equal(validateClipDescriptor(evil).ok, false);
  assert.equal(validateClipDescriptor(evil).errors[0].code, 'CORRUPT_DESCRIPTOR');
  // 정상 케이스
  assert.equal(validateClipDescriptor(base()).ok, true);
});

check('death 의미 규칙 강제', () => {
  const death = {
    ...base(), id: 'test-death', action: 'death', mixamoName: 'Dying', loop: false,
  };
  assert.equal(validateClipDescriptor(death).ok, false); // holdLastFrame 누락
  assert.equal(validateClipDescriptor({ ...death, holdLastFrame: true }).ok, true);
});

check('손상 카탈로그 입력 fail-closed', () => {
  assert.equal(validateCatalog(null).ok, false);
  assert.equal(validateCatalog([]).ok, false);
  assert.equal(validateCatalog('nope').ok, false);
  throwsCode(() => createCatalog([null]), 'INVALID_CATALOG');
  throwsCode(() => getClip(42, 'common-idle'), 'CORRUPT_CATALOG');
  throwsCode(() => getClip({ entries: [{ bogus: true }] }, 'x'), 'INVALID_CATALOG');
});

check('manifest', () => {
  const m = getManifest();
  assert.equal(m.moduleId, MODULE_ID);
  assert.equal(m.version, VERSION);
  assert.equal(m.clipCount, DEFAULT_CLIPS.length);
  assert.equal(m.actionCount, GAME_ACTIONS.length);
  assert.equal(m.classCount, CHARACTER_CLASSES.length);
  assert.equal(m.coverageComplete, true);
  assert.equal(m.assetOwnershipClaim, false);
  assert.ok(Object.isFrozen(m));
});

check('소스에 Math.random / Date / 네트워크 없음', () => {
  const src = readFileSync(new URL('../src/rpg/mixamo_clip_catalog_v1.mjs', import.meta.url), 'utf8');
  assert.ok(!src.includes('Math.random'));
  assert.ok(!/\bDate\s*\(/.test(src) && !src.includes('Date.now'));
  assert.ok(!src.includes('fetch('));
});

console.log(`\nPASS ${passed} checks`);
console.log(JSON.stringify(getManifest(), null, 2));
