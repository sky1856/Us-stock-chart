// test_mixamo_clip_catalog_v1.mjs — Node QA (의존성 없음)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MODULE_ID, VERSION, BLOCK_META, GAME_ACTIONS, CHARACTER_CLASSES, CLASS_ALIASES,
  RESERVED_EXTENSION_CLASSES,
  canonicalClassId,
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
  assert.equal(VERSION, '1.0.2');
  assert.equal(BLOCK_META.id, MODULE_ID);
  assert.equal(BLOCK_META.version, VERSION);
  assert.equal(BLOCK_META.deterministic, true);
  assert.equal(BLOCK_META.usesRandom, false);
  assert.equal(BLOCK_META.assetOwnershipClaim, false);
  assert.ok(Object.isFrozen(BLOCK_META));
  assert.deepEqual([...CHARACTER_CLASSES], ['warrior', 'mage', 'rogue', 'ranger']);
  assert.deepEqual({ ...CLASS_ALIASES }, { archer: 'ranger' });
  assert.ok(Object.isFrozen(CLASS_ALIASES));
  assert.equal(canonicalClassId('archer'), 'ranger');
  assert.equal(canonicalClassId('ranger'), 'ranger');
  assert.equal(canonicalClassId('common'), 'common');
  assert.equal(canonicalClassId('cleric'), null);
  assert.equal(canonicalClassId('paladin'), null);
  assert.equal(canonicalClassId(42), null);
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
  assert.equal(resolveClip(undefined, 'talk', 'mage').id, 'common-talk');
  assert.equal(resolveClip(undefined, 'bowShoot', 'ranger').id, 'ranger-bow-shoot');
  assert.equal(resolveClip(undefined, 'bowShoot', 'archer').id, 'ranger-bow-shoot'); // alias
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
  throwsCode(() => resolveClip(undefined, 'idle', 'cleric'), 'UNREGISTERED_CLASS');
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
  assert.deepEqual([...m.classes], ['warrior', 'mage', 'rogue', 'ranger']);
  assert.deepEqual({ ...m.classAliases }, { archer: 'ranger' });
  assert.deepEqual([...m.reservedExtensionClasses], ['cleric']);
  assert.equal(m.assetOwnershipClaim, false);
  assert.ok(Object.isFrozen(m));
});

check('archer alias 정규화 (descriptor/find/중복 슬롯)', () => {
  const aliasClip = { ...base(), id: 'alias-idle', classes: ['archer'] };
  assert.equal(validateClipDescriptor(aliasClip).ok, true);
  const cat = createCatalog([aliasClip]);
  assert.deepEqual([...cat.entries[0].classes], ['ranger']);
  assert.equal(resolveClip(cat, 'idle', 'archer').id, 'alias-idle');
  assert.equal(resolveClip(cat, 'idle', 'ranger').id, 'alias-idle');
  assert.deepEqual(findClips(undefined, { classId: 'archer' }).map((e) => e.id),
    findClips(undefined, { classId: 'ranger' }).map((e) => e.id));
  assert.ok(findClips(undefined, { classId: 'archer' }).length > 0);
  // 정규화 후 중복: classes 내부 + 슬롯
  assert.equal(validateClipDescriptor({ ...base(), classes: ['archer', 'ranger'] }).ok, false);
  const dupSlot = [aliasClip, { ...base(), id: 'ranger-idle', classes: ['ranger'] }];
  const r = validateCatalog(dupSlot);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.code === 'DUPLICATE_SLOT'));
  // 기본 카탈로그에 archer/cleric 정규 직업 없음
  assert.ok(DEFAULT_CLIPS.every((e) => e.classes.every((c) => c !== 'archer' && c !== 'cleric')));
});

check('희소 배열 거부 (entries/classes/tags)', () => {
  const sparseEntries = [base(), , { ...base(), id: 'other-talk', action: 'talk' }];
  const r1 = validateCatalog(sparseEntries);
  assert.equal(r1.ok, false);
  assert.ok(r1.errors.some((e) => e.code === 'SPARSE_ARRAY'));
  throwsCode(() => createCatalog(sparseEntries), 'INVALID_CATALOG');
  throwsCode(() => resolveClip(sparseEntries, 'idle', 'common'), 'INVALID_CATALOG');

  const sparseClasses = { ...base(), classes: ['warrior', , 'mage'] };
  const r2 = validateClipDescriptor(sparseClasses);
  assert.equal(r2.ok, false);
  assert.ok(r2.errors.some((e) => e.code === 'SPARSE_ARRAY'));

  const sparseTags = { ...base(), tags: ['ok', , 'fine'] };
  const r3 = validateClipDescriptor(sparseTags);
  assert.equal(r3.ok, false);
  assert.ok(r3.errors.some((e) => e.code === 'SPARSE_ARRAY'));

  const trailingHole = [base()];
  trailingHole.length = 2;
  assert.equal(validateCatalog(trailingHole).ok, false);
});

check('descriptor 단일 스냅샷: getter 0회 호출', () => {
  let calls = 0;
  const evil = { ...base() };
  Object.defineProperty(evil, 'id', {
    enumerable: true,
    get() { calls += 1; return 'evil-idle'; },
  });
  const r = validateClipDescriptor(evil);
  assert.equal(r.ok, false);
  assert.equal(r.errors[0].code, 'CORRUPT_DESCRIPTOR');
  assert.equal(calls, 0);
  throwsCode(() => createCatalog([evil]), 'INVALID_CATALOG');
  assert.equal(calls, 0);

  // classes 원소 getter
  let classCalls = 0;
  const evilClasses = ['warrior'];
  Object.defineProperty(evilClasses, '0', {
    enumerable: true,
    get() { classCalls += 1; return 'warrior'; },
  });
  assert.equal(validateClipDescriptor({ ...base(), classes: evilClasses }).ok, false);
  assert.equal(classCalls, 0);

  // entries 원소 getter
  let entryCalls = 0;
  const evilEntries = [base()];
  Object.defineProperty(evilEntries, '0', {
    enumerable: true,
    get() { entryCalls += 1; return base(); },
  });
  assert.equal(validateCatalog(evilEntries).ok, false);
  assert.equal(entryCalls, 0);

  // options/filters getter
  let optCalls = 0;
  const evilOpts = {};
  Object.defineProperty(evilOpts, 'variant', {
    enumerable: true,
    get() { optCalls += 1; return 'default'; },
  });
  throwsCode(() => resolveClip(undefined, 'idle', 'warrior', evilOpts), 'CORRUPT_OPTIONS');
  throwsCode(() => findClips(undefined, evilOpts), 'CORRUPT_FILTERS');
  assert.equal(optCalls, 0);

  // 스냅샷 이후 원본 변경이 정규화 결과에 영향 없음
  const mutable = { ...base(), classes: ['archer'], tags: ['one'] };
  const cat = createCatalog([mutable]);
  mutable.id = 'changed-id';
  mutable.classes[0] = 'mage';
  mutable.tags.push('two');
  assert.equal(cat.entries[0].id, 'test-idle');
  assert.deepEqual([...cat.entries[0].classes], ['ranger']);
  assert.deepEqual([...cat.entries[0].tags], ['one']);
});

// --- DOT HOLD 보완 회귀 (PR #738) ---

check('HOLD1: ranger 정규 직업, archer alias, cleric 확장 분리', () => {
  // 실제 정규 직업 4종이 각자 전용 attack 클립을 가진다.
  assert.deepEqual([...CHARACTER_CLASSES], ['warrior', 'mage', 'rogue', 'ranger']);
  for (const classId of CHARACTER_CLASSES) {
    assert.equal(resolveClip(undefined, 'attack', classId).id, `${classId}-attack`);
  }
  assert.deepEqual(Object.keys(coverageReport().byClass),
    ['warrior', 'mage', 'rogue', 'ranger']);
  // archer는 정규 직업이 아니라 ranger alias로만 동작한다.
  assert.ok(!CHARACTER_CLASSES.includes('archer'));
  assert.equal(canonicalClassId('archer'), 'ranger');
  assert.equal(resolveClip(undefined, 'attack', 'archer').id, 'ranger-attack');
  // cleric은 확장 예약일 뿐 미등록: 모든 경계에서 거부된다.
  assert.deepEqual([...RESERVED_EXTENSION_CLASSES], ['cleric']);
  assert.ok(!CHARACTER_CLASSES.includes('cleric'));
  assert.equal(canonicalClassId('cleric'), null);
  const r = validateClipDescriptor({ ...base(), classes: ['cleric'] });
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.code === 'UNREGISTERED_CLASS'));
  throwsCode(() => createCatalog([{ ...base(), classes: ['cleric'] }]), 'INVALID_CATALOG');
  throwsCode(() => resolveClip(undefined, 'idle', 'cleric'), 'UNREGISTERED_CLASS');
  throwsCode(() => findClips(undefined, { classId: 'cleric' }), 'UNREGISTERED_CLASS');
  assert.ok(!getManifest().classes.includes('cleric'));
  assert.ok(DEFAULT_CLIPS.every((e) => e.classes.every((c) => c !== 'cleric')));
});

check('HOLD2: 희소 배열 거부 — validateCatalog(Array(3)) ok:false', () => {
  const r = validateCatalog(Array(3));
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.code === 'SPARSE_ARRAY'));
  throwsCode(() => createCatalog(Array(3)), 'INVALID_CATALOG');
  // 일부만 채운 희소 배열, 거대한 희소 배열도 거부(길이 비례 순회 없음).
  const partial = Array(3);
  partial[1] = base();
  assert.equal(validateCatalog(partial).ok, false);
  assert.equal(validateCatalog(Array(10_000_000)).ok, false);
  // descriptor 내부 classes/tags의 Array(n) 희소 배열도 거부.
  for (const field of ['classes', 'tags']) {
    const rr = validateClipDescriptor({ ...base(), [field]: Array(2) });
    assert.equal(rr.ok, false, field);
    assert.ok(rr.errors.some((e) => e.code === 'SPARSE_ARRAY'), field);
  }
});

check('HOLD3: playbackSpeed getter TOCTOU — 단일 스냅샷, getter 0회', () => {
  // 읽을 때마다 값이 바뀌는 getter: 검증 통과 후 정규화에서
  // 다른 값을 읽는 TOCTOU가 없어야 한다(getter 자체를 호출 안 함).
  for (const field of ['playbackSpeed', 'blendInSec', 'blendOutSec', 'durationSec']) {
    let calls = 0;
    const evil = { ...base() };
    Object.defineProperty(evil, field, {
      enumerable: true,
      get() { calls += 1; return calls === 1 ? 1 : 99; },
    });
    const r = validateClipDescriptor(evil);
    assert.equal(r.ok, false, field);
    assert.equal(r.errors[0].code, 'CORRUPT_DESCRIPTOR', field);
    throwsCode(() => createCatalog([evil]), 'INVALID_CATALOG');
    assert.equal(calls, 0, field);
  }
  // Proxy: 각 필드 디스크립터를 한 번만 읽어 스냅샷 값으로 정규화한다.
  // 재조회 시 값이 바뀌어도(TOCTOU) 결과에 영향이 없고, get은 0회다.
  let speedReads = 0;
  let getCalls = 0;
  const target = { ...base(), playbackSpeed: 1.5 };
  const proxy = new Proxy(target, {
    get(t, prop, receiver) { getCalls += 1; return Reflect.get(t, prop, receiver); },
    getOwnPropertyDescriptor(t, prop) {
      if (prop === 'playbackSpeed') {
        speedReads += 1;
        if (speedReads > 1) {
          return { value: 99, enumerable: true, configurable: true, writable: true };
        }
      }
      return Object.getOwnPropertyDescriptor(t, prop);
    },
  });
  const cat = createCatalog([proxy]);
  assert.equal(speedReads, 1);
  assert.equal(getCalls, 0);
  assert.equal(cat.entries[0].playbackSpeed, 1.5);
});

check('소스에 Math.random / Date / 네트워크 없음', () => {
  const src = readFileSync(new URL('../src/rpg/mixamo_clip_catalog_v1.mjs', import.meta.url), 'utf8');
  assert.ok(!src.includes('Math.random'));
  assert.ok(!/\bDate\s*\(/.test(src) && !src.includes('Date.now'));
  assert.ok(!src.includes('fetch('));
});

console.log(`\nPASS ${passed} checks`);
console.log(JSON.stringify(getManifest(), null, 2));
