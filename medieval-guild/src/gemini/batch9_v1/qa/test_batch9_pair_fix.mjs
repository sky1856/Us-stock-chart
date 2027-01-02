import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  MODULE_ID,
  MODULE_VERSION,
  MODULE_META,
  VALID_SPLIT_MODES,
  PAIR_SLOT_MAPPINGS,
  AXIS_CUT_CONTRACT,
  SPLIT_VERIFICATION_CONTRACT,
  LEGACY_BONE_ALIASES,
  CANONICAL_BONES,
  getPairSlotMapping,
  resolveGlbAttachments,
  listAllPairCategories,
} from '../ai_glb_pair_slot_map_v1.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('version/meta: v1.1.0, verified/applied false', () => {
  assert.equal(MODULE_ID, 'ai_glb_pair_slot_map_v1');
  assert.equal(MODULE_VERSION, '1.1.0');
  assert.equal(MODULE_META.version, '1.1.0');
  assert.equal(MODULE_META.verified, false);
  assert.equal(MODULE_META.applied, false);
  const g = resolveGlbAttachments({ category: 'gloves', sourceMeshId: 'g.glb' });
  assert.equal(g.version, '1.1.0');
  assert.equal(g.verified, false);
  assert.equal(g.applied, false);
  const bad = resolveGlbAttachments({ category: 'nope', sourceMeshId: 'g.glb' });
  assert.equal(bad.ok, false);
  assert.equal(bad.verified, false);
  assert.equal(bad.applied, false);
});

test('axis canon: left=+X (x>=0, boundary x=0 left), right=-X (x<0)', () => {
  assert.equal(AXIS_CUT_CONTRACT.left, 'x>=0');
  assert.equal(AXIS_CUT_CONTRACT.right, 'x<0');
  assert.equal(AXIS_CUT_CONTRACT.boundary, 0);
  assert.equal(AXIS_CUT_CONTRACT.boundarySide, 'left');
  for (const cat of ['gloves', 'boots']) {
    const r = resolveGlbAttachments({ category: cat, sourceMeshId: 'pair.glb' });
    assert.equal(r.ok, true);
    const bySide = Object.fromEntries(r.attachments.map((a) => [a.side, a]));
    assert.equal(bySide.left.axisCut, 'x>=0', cat);
    assert.equal(bySide.right.axisCut, 'x<0', cat);
  }
});

test('bone canon: DEF-* targets, legacy names only as aliases', () => {
  const expect = {
    gloves: { right: 'DEF-hand.R', left: 'DEF-hand.L' },
    boots: { right: 'DEF-foot.R', left: 'DEF-foot.L' },
    dual_swords: { right: 'DEF-hand.R', left: 'DEF-hand.L' },
    dual_daggers: { right: 'DEF-hand.R', left: 'DEF-hand.L' },
    weapon: { right: 'DEF-hand.R' },
    shield: { left: 'DEF-forearm.L' },
  };
  for (const [cat, sides] of Object.entries(expect)) {
    const r = resolveGlbAttachments({ category: cat, sourceMeshId: 'x.glb' });
    assert.equal(r.ok, true, cat);
    for (const a of r.attachments) {
      assert.equal(a.bone, sides[a.side], `${cat}/${a.side}`);
      assert.equal(a.socketBone, a.bone);
      assert.equal(a.boneStatus, 'canonical');
      // Legacy alias maps back to the canonical bone, never the reverse.
      assert.equal(LEGACY_BONE_ALIASES[a.legacyBoneAlias], a.bone);
      assert.notEqual(a.bone, a.legacyBoneAlias);
    }
  }
  assert.equal(CANONICAL_BONES.weapon, 'DEF-hand.R');
  assert.equal(CANONICAL_BONES.shield, 'DEF-forearm.L');
  // No target anywhere still uses a legacy bone name.
  for (const spec of Object.values(PAIR_SLOT_MAPPINGS)) {
    for (const t of spec.targets) {
      assert.equal(Object.hasOwn(LEGACY_BONE_ALIASES, t.bone), false, t.bone);
      assert.match(t.bone, /^DEF-/);
    }
  }
});

test('helm/armor: rig-style candidate bones marked unverified', () => {
  for (const [cat, bone] of [['helm', 'DEF-head'], ['armor', 'DEF-spine']]) {
    const r = resolveGlbAttachments({ category: cat, sourceMeshId: 'x.glb' });
    assert.equal(r.ok, true, cat);
    assert.equal(r.attachments[0].bone, bone);
    assert.equal(r.attachments[0].boneStatus, 'candidate-unverified');
    assert.equal(r.attachments[0].verified, false);
  }
});

test('mirrorRightToLeft present in resolve output (top-level + per attachment)', () => {
  for (const cat of listAllPairCategories()) {
    const r = resolveGlbAttachments({ category: cat, sourceMeshId: 'x.glb' });
    assert.equal(r.ok, true, cat);
    assert.equal(typeof r.mirrorRightToLeft, 'boolean', cat);
    assert.equal(r.mirrorRightToLeft, PAIR_SLOT_MAPPINGS[cat].mirrorRightToLeft);
    for (const a of r.attachments) assert.equal(a.mirrorRightToLeft, r.mirrorRightToLeft);
  }
  assert.equal(resolveGlbAttachments({ category: 'gloves', sourceMeshId: 'x.glb' }).mirrorRightToLeft, true);
  assert.equal(resolveGlbAttachments({ category: 'boots', sourceMeshId: 'x.glb' }).mirrorRightToLeft, true);
  assert.equal(resolveGlbAttachments({ category: 'weapon', sourceMeshId: 'x.glb' }).mirrorRightToLeft, false);
});

test('gloves: 3D attach main-unimplemented/unwired, asset reference names', () => {
  const g = resolveGlbAttachments({ category: 'gloves', sourceMeshId: 'eq-gauntlets' });
  assert.equal(g.attach3dVisual, false);
  assert.equal(g.attach3dStatus, 'main-unimplemented-unwired');
  assert.equal(g.wiringStatus, 'unwired-candidate');
  assert.equal(g.referenceAssetName, 'eq-gauntlets');
  assert.equal(g.referenceAssetNameStatus, 'reference-only-unverified');
  for (const a of g.attachments) assert.equal(a.attach3dVisual, false);

  const b = resolveGlbAttachments({ category: 'boots', sourceMeshId: 'eq-cloth-boots' });
  assert.equal(b.referenceAssetName, 'eq-cloth-boots');
  assert.equal(b.attach3dVisual, false);
  assert.equal(b.wiringStatus, 'unwired-candidate');
});

test('split verification contract: candidate only, host/toolkit verifies', () => {
  assert.equal(SPLIT_VERIFICATION_CONTRACT.verified, false);
  assert.equal(SPLIT_VERIFICATION_CONTRACT.applied, false);
  assert.equal(SPLIT_VERIFICATION_CONTRACT.verifier, 'host/glb_toolkit');
  for (const check of [
    'left-right-socket-assignment',
    'material-assignment-shared-or-cloned',
    'original-clone-lifetime-and-single-dispose',
    'boundary-x0-assigned-to-left-only',
  ]) {
    assert.ok(SPLIT_VERIFICATION_CONTRACT.requiredChecks.includes(check), check);
  }
  const g = resolveGlbAttachments({ category: 'gloves', sourceMeshId: 'g.glb' });
  assert.equal(g.splitVerification.verified, false);
  assert.match(g.splitVerification.socketPolicy, /host-must-verify/);
  assert.match(g.splitVerification.materialPolicy, /host-must-verify/);
  assert.match(g.splitVerification.cloneLifetimePolicy, /host-must-verify/);
});

test('existing API preserved: categories, split modes, clone flag, frozen', () => {
  assert.ok(listAllPairCategories().length >= 8);
  assert.deepEqual([...VALID_SPLIT_MODES], ['x-cut', 'single-clone', 'none']);
  const ds = resolveGlbAttachments({ category: 'dual_swords', sourceMeshId: 'twin.glb' });
  assert.equal(ds.splitMode, 'single-clone');
  assert.equal(ds.attachments[1].cloneFromSource, true);
  assert.equal(ds.attachments[0].cloneFromSource, false);
  assert.equal(resolveGlbAttachments({ category: 'helm', sourceMeshId: 'h.glb' }).splitMode, 'none');
  assert.equal(getPairSlotMapping('gloves').category, 'gloves');
  assert.equal(getPairSlotMapping('unknown'), null);
  assert.equal(getPairSlotMapping('__proto__'), null);
  assert.equal(getPairSlotMapping(42), null);
  assert.ok(Object.isFrozen(ds));
  assert.ok(Object.isFrozen(ds.attachments));
  assert.ok(Object.isFrozen(PAIR_SLOT_MAPPINGS.gloves.targets[0]));
});

test('Proxy inputs fail closed without propagating exceptions', () => {
  const throwing = new Proxy({}, {
    getPrototypeOf() { throw new Error('trap'); },
    getOwnPropertyDescriptor() { throw new Error('trap'); },
    ownKeys() { throw new Error('trap'); },
  });
  let r;
  assert.doesNotThrow(() => { r = resolveGlbAttachments(throwing); });
  assert.equal(r.ok, false);

  const { proxy, revoke } = Proxy.revocable(
    { category: 'gloves', sourceMeshId: 'g.glb' }, {},
  );
  revoke();
  assert.doesNotThrow(() => { r = resolveGlbAttachments(proxy); });
  assert.equal(r.ok, false);

  // Proxy that lies about descriptors / keys still cannot smuggle values.
  const lying = new Proxy({ category: 'gloves', sourceMeshId: 'g.glb' }, {
    ownKeys() { return ['category', 'sourceMeshId', 'evil']; },
  });
  assert.equal(resolveGlbAttachments(lying).ok, false);

  for (const bad of [null, undefined, 42, 'gloves', [], () => {}]) {
    assert.equal(resolveGlbAttachments(bad).ok, false);
  }
});

test('getter/accessor properties are rejected and never invoked', () => {
  let called = false;
  const req = { sourceMeshId: 'g.glb' };
  Object.defineProperty(req, 'category', {
    enumerable: true,
    get() { called = true; return 'gloves'; },
  });
  const r = resolveGlbAttachments(req);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'ACCESSOR_PROPERTY_FORBIDDEN');
  assert.equal(called, false);
});

test('requestedSides array snapshot: holes/getter/custom iterator/extra blocked', () => {
  const base = { category: 'gloves', sourceMeshId: 'g.glb' };
  // Valid exact snapshot (target order: right, left).
  assert.equal(resolveGlbAttachments({ ...base, requestedSides: ['right', 'left'] }).ok, true);

  const holey = ['right', ,]; // eslint-disable-line no-sparse-arrays
  holey.length = 2;
  assert.equal(resolveGlbAttachments({ ...base, requestedSides: holey }).ok, false);

  let called = false;
  const getterArr = ['right', 'left'];
  Object.defineProperty(getterArr, '1', {
    enumerable: true,
    get() { called = true; return 'left'; },
  });
  assert.equal(resolveGlbAttachments({ ...base, requestedSides: getterArr }).ok, false);
  assert.equal(called, false);

  const customIter = ['right', 'left'];
  customIter[Symbol.iterator] = function* gen() { yield 'right'; yield 'left'; };
  assert.equal(resolveGlbAttachments({ ...base, requestedSides: customIter }).ok, false);

  const extra = ['right', 'left'];
  extra.extra = true;
  assert.equal(resolveGlbAttachments({ ...base, requestedSides: extra }).ok, false);

  class Sub extends Array {}
  assert.equal(
    resolveGlbAttachments({ ...base, requestedSides: Sub.from(['right', 'left']) }).ok,
    false,
  );

  const proxyArr = new Proxy(['right', 'left'], {
    getOwnPropertyDescriptor() { throw new Error('trap'); },
  });
  let r;
  assert.doesNotThrow(() => { r = resolveGlbAttachments({ ...base, requestedSides: proxyArr }); });
  assert.equal(r.ok, false);

  // Duplicates, wrong order, subset, unknown side, non-array.
  assert.equal(resolveGlbAttachments({ ...base, requestedSides: ['right', 'right'] }).ok, false);
  assert.equal(resolveGlbAttachments({ ...base, requestedSides: ['left', 'right'] }).ok, false);
  assert.equal(resolveGlbAttachments({ ...base, requestedSides: ['right'] }).ok, false);
  assert.equal(resolveGlbAttachments({ ...base, requestedSides: ['right', 'middle'] }).ok, false);
  assert.equal(resolveGlbAttachments({ ...base, requestedSides: 'right,left' }).ok, false);
  assert.equal(resolveGlbAttachments({ ...base, requestedSides: undefined }).ok, false);
});

test('no silent defaults: unknown keys, present-undefined, version/range checks', () => {
  const base = { category: 'gloves', sourceMeshId: 'g.glb' };
  assert.equal(resolveGlbAttachments({ ...base, bogus: 1 }).reason, 'UNKNOWN_REQUEST_FIELD');
  assert.equal(resolveGlbAttachments({ ...base, overrideSplitMode: undefined }).ok, false);
  assert.equal(resolveGlbAttachments({ ...base, overrideSplitMode: null }).ok, false);
  assert.equal(resolveGlbAttachments({ ...base, overrideSplitMode: 'none' }).reason, 'SPLIT_MODE_MISMATCH');
  assert.equal(resolveGlbAttachments({ ...base, overrideSplitMode: 'x-cut' }).ok, true);
  assert.equal(resolveGlbAttachments({ ...base, expectedModuleVersion: '1.1.0' }).ok, true);
  assert.equal(resolveGlbAttachments({ ...base, expectedModuleVersion: '1.0.0' }).reason, 'VERSION_MISMATCH');
  assert.equal(resolveGlbAttachments({ ...base, expectedModuleVersion: undefined }).ok, false);
  assert.equal(resolveGlbAttachments({ category: 'gloves' }).ok, false);
  assert.equal(resolveGlbAttachments({ sourceMeshId: 'g.glb' }).ok, false);
  assert.equal(resolveGlbAttachments({ category: '', sourceMeshId: 'g.glb' }).ok, false);
  assert.equal(resolveGlbAttachments({ category: ' gloves', sourceMeshId: 'g.glb' }).ok, false);
  assert.equal(resolveGlbAttachments({ category: 'gloves', sourceMeshId: 'x'.repeat(129) }).ok, false);
  assert.equal(resolveGlbAttachments({ category: 'gloves', sourceMeshId: 'x'.repeat(128) }).ok, true);
  assert.equal(resolveGlbAttachments({ category: 'gloves', sourceMeshId: 'a\u0000b' }).ok, false);
});

test('static purity: 0 imports, 0 external URLs, no unseeded RNG', () => {
  const content = fs.readFileSync(
    path.join(__dirname, '..', 'ai_glb_pair_slot_map_v1.js'), 'utf8',
  );
  assert.equal(/\bimport\s+/.test(content), false);
  assert.equal(/\brequire\s*\(/.test(content), false);
  assert.equal(/\bMath\.random\b/.test(content), false);
  assert.equal(/https?:\/\//i.test(content), false);
});
