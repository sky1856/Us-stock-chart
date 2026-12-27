// Regression QA for ai_glb_lod_policy_v1 v1.4.0 (DOT 8114745497 declared-evidence boundary fix).
// Run: node --test qa/test_batch9_lod_fix.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MODULE_VERSION,
  MODULE_META,
  BUDGET_POLICY,
  CATEGORY_PROFILE_MAP,
  selectLodForAsset,
  evaluateSceneBudget,
} from '../ai_glb_lod_policy_v1.js';

const fullEvidence = (lodLevel, tris, suffix = '1') => ({
  measuredTris: tris,
  measuredIndexCount: tris * 3,
  measuredLodLevel: lodLevel,
  availableLodLevels: [lodLevel],
  selectedLodAssetId: `lod-asset-${suffix}`,
  selectedLodAssetVersion: 'v-test-1',
  loadStatus: 'loaded',
  loadReceiptId: `load-receipt-${suffix}`,
  loadRuntimeGeneration: 'gen-test-1',
});

test('version/meta: v1.4.0, verified/applied false', () => {
  assert.equal(MODULE_VERSION, '1.4.0');
  assert.equal(MODULE_META.version, '1.4.0');
  assert.equal(MODULE_META.verified, false);
  assert.equal(MODULE_META.applied, false);
  const r = selectLodForAsset({ sceneId: 'act1_small', assetCategory: 'armor', distanceMeters: 5 });
  assert.equal(r.meta.verified, false);
  assert.equal(r.meta.applied, false);
});

test('estimate is not measurement: 12 armor estimate 216,000 is unconfirmed, not withinBudget', () => {
  const assets = Array.from({ length: 12 }, () => ({ assetCategory: 'armor', distanceMeters: 5 }));
  const b = evaluateSceneBudget('act1_small', assets);
  assert.equal(b.ok, true);
  assert.equal(b.estimatedTotalTris, 216000);
  assert.equal(b.estimatedWithinBudget, true);
  // The old bug: withinBudget:true here. Now unconfirmed.
  assert.equal(b.withinBudget, null);
  assert.equal(b.withinBudgetConfirmed, false);
  assert.equal(b.estimateOnly, true);
  assert.equal(b.measuredTotalTris, null);
  assert.equal(b.totalTrisBasis, 'estimated');
  assert.equal(b.budgetVerdict, 'ESTIMATE_ONLY_UNCONFIRMED');
  assert.equal(b.overBudget, null);
});

test('measured input decides budget: 12 armor measured 403,148 over budget, LD-01 soft flag', () => {
  // 11 x 33,596 + 33,592 = 403,148 (actual 12 armor GLB total).
  const assets = Array.from({ length: 12 }, (_, i) => ({
    assetId: `armor-${i}`,
    assetCategory: 'armor',
    distanceMeters: 5,
    ...fullEvidence('LOD0_ORIGINAL', i === 0 ? 33592 : 33596, String(i)),
  }));
  const b = evaluateSceneBudget('act1_small', assets);
  assert.equal(b.ok, true); // LD-01: overrun is a soft flag, not ok:false
  assert.equal(b.measuredTotalTris, 403148);
  assert.equal(b.totalTris, 403148);
  assert.equal(b.totalTrisBasis, 'measured');
  assert.equal(b.withinBudget, false);
  assert.equal(b.overBudget, true);
  assert.equal(b.estimateOnly, false);
  assert.equal(b.budgetVerdict, 'MEASURED_OVER_BUDGET');
  assert.equal(BUDGET_POLICY.overBudget, 'soft_flag');
  assert.equal(b.resolved[0].assetId, 'armor-0');
  assert.equal(b.resolved[0].trianglesBasis, 'measured');
  assert.equal(b.resolved[0].actualIndexCount, 33592 * 3);
  assert.equal(b.resolved[0].actualIndexCountBasis, 'measured_index_count');
  assert.equal(b.resolved[0].confirmed, true);
  assert.equal(b.numericMeasuredWithinBudget, false);
});

test('measured index count, instance count, texture/memory kept distinct', () => {
  const r = selectLodForAsset({
    sceneId: 'act1_small', assetId: 'wpn-1', assetCategory: 'weapon',
    distanceMeters: 3, instanceCount: 4,
    measuredIndexCount: 30000, // 10,000 tris per instance
    measuredLodLevel: 'LOD0_ORIGINAL',
    availableLodLevels: ['LOD0_ORIGINAL'],
    selectedLodAssetId: 'wpn-1-lod0', selectedLodAssetVersion: 'v-test-1',
    textureBytesPerInstance: 1024, memoryBytesPerInstance: 2048,
    loadStatus: 'loaded', loadReceiptId: 'load-wpn-1', loadRuntimeGeneration: 'gen-test-1',
  });
  assert.equal(r.ok, true);
  assert.equal(r.measuredTrianglesPerInstance, 10000);
  assert.equal(r.measuredTriangles, 40000);
  assert.equal(r.triangles, 40000);
  assert.equal(r.actualIndexCount, 120000);
  assert.equal(r.actualIndexCountBasis, 'measured_index_count');
  assert.equal(r.estimatedTriangles, 6500 * 4);
  assert.equal(r.textureBytes, 4096);
  assert.equal(r.memoryBytes, 8192);
  assert.equal(r.effectiveLodLevel, 'LOD0_ORIGINAL');
  assert.equal(r.lodAssetStatus, 'measured');
  assert.equal(r.confirmed, true);
  assert.equal(r.hold, false);

  const mismatch = selectLodForAsset({
    sceneId: 'act1_small', assetId: 'wpn-2', assetCategory: 'weapon',
    distanceMeters: 3, measuredTris: 100, measuredIndexCount: 303,
  });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.reason, 'MEASURED_TRIS_INDEX_MISMATCH');

  const noId = selectLodForAsset({
    sceneId: 'act1_small', assetCategory: 'weapon', distanceMeters: 3, measuredTris: 100,
  });
  assert.equal(noId.ok, false);
  assert.equal(noId.reason, 'MEASURED_REQUIRES_ASSET_ID');
});

test('partial measured: withinBudget stays null', () => {
  const b = evaluateSceneBudget('act1_small', [
    { assetId: 'a1', assetCategory: 'armor', distanceMeters: 5, ...fullEvidence('LOD0_ORIGINAL', 33596) },
    { assetCategory: 'armor', distanceMeters: 5 },
  ]);
  assert.equal(b.ok, true);
  assert.equal(b.withinBudget, null);
  assert.equal(b.partialMeasured, true);
  assert.equal(b.measuredSubtotalTris, 33596);
  assert.equal(b.budgetVerdict, 'PARTIAL_MEASURED_UNCONFIRMED');
});

test('LOD1/LOD2 without actual asset: unsupported HOLD, effective null, LOD0 fallback estimate', () => {
  const a2 = selectLodForAsset({ sceneId: 'act2_siege', assetCategory: 'armor', distanceMeters: 5 });
  assert.equal(a2.ok, true);
  assert.equal(a2.lodLevel, 'LOD2_LIGHTWEIGHT');
  assert.equal(a2.effectiveLodLevel, null);
  assert.equal(a2.lodAssetStatus, 'unsupported_hold');
  assert.equal(a2.hold, true);
  assert.deepEqual(a2.holdReasons, ['LOD_ASSET_UNSUPPORTED']);
  assert.equal(a2.estimated, true);
  assert.equal(a2.estimateOnly, true);
  assert.equal(a2.fallbackLodLevel, 'LOD0_ORIGINAL');
  assert.equal(a2.fallbackEstimatedTrianglesPerInstance, 18000);
  assert.equal(a2.usableForRender, false);

  const declared = selectLodForAsset({
    sceneId: 'act2_siege', assetCategory: 'armor', distanceMeters: 5,
    availableLodLevels: ['LOD0_ORIGINAL', 'LOD2_LIGHTWEIGHT'],
  });
  assert.equal(declared.effectiveLodLevel, 'LOD2_LIGHTWEIGHT');
  assert.equal(declared.lodAssetStatus, 'declared_available_unmeasured');
  assert.equal(declared.hold, false);
  assert.equal(declared.estimateOnly, true); // declared is still not measured

  const b = evaluateSceneBudget('act2_siege', [
    { assetCategory: 'armor', distanceMeters: 5 },
    { assetCategory: 'weapon', distanceMeters: 5 },
  ]);
  assert.equal(b.withinBudget, null);
  assert.equal(b.unsupportedLodCount, 2);
  assert.equal(b.budgetVerdict, 'HOLD_UNSUPPORTED_LOD_ESTIMATE_ONLY');
});

test('12m/30m distance policy and act1/armor rules unchanged', () => {
  const at = (d) => selectLodForAsset({ sceneId: 'act2_siege', assetCategory: 'weapon', distanceMeters: d });
  assert.equal(at(0).lodLevel, 'LOD1_MEDIUM');
  assert.equal(at(11.999).lodLevel, 'LOD1_MEDIUM');
  assert.equal(at(12).lodLevel, 'LOD1_MEDIUM');
  assert.equal(at(29.999).lodLevel, 'LOD1_MEDIUM');
  assert.equal(at(30).lodLevel, 'LOD2_LIGHTWEIGHT');
  assert.equal(at(10000).lodLevel, 'LOD2_LIGHTWEIGHT');
  assert.equal(selectLodForAsset({ sceneId: 'act2_siege', assetCategory: 'armor', distanceMeters: 0 }).lodLevel, 'LOD2_LIGHTWEIGHT');
  assert.equal(selectLodForAsset({ sceneId: 'act1_small', assetCategory: 'weapon', distanceMeters: 9999 }).lodLevel, 'LOD0_ORIGINAL');
});

test('LD-02: accessory 0 tris kept, but sibling fields validated before short-circuit', () => {
  for (const acc of ['ring1', 'ring2', 'amulet', 'belt']) {
    const r = selectLodForAsset({ sceneId: 'act2_siege', slotId: acc });
    assert.equal(r.ok, true);
    assert.equal(r.lodLevel, 'NONE_STAT_ONLY');
    assert.equal(r.triangles, 0);
    assert.equal(r.attach3dVisual, false);
  }
  const badCat = selectLodForAsset({ sceneId: 'act2_siege', slotId: 'ring1', assetCategory: 'bogus' });
  assert.equal(badCat.ok, false);
  assert.equal(badCat.reason, 'UNKNOWN_ASSET_CATEGORY');
  const badDist = selectLodForAsset({ sceneId: 'act2_siege', slotId: 'amulet', distanceMeters: -1 });
  assert.equal(badDist.ok, false);
  assert.equal(badDist.reason, 'INVALID_DISTANCE');
  const nanDist = selectLodForAsset({ sceneId: 'act2_siege', slotId: 'belt', distanceMeters: NaN });
  assert.equal(nanDist.ok, false);
  const badCount = selectLodForAsset({ sceneId: 'act2_siege', slotId: 'ring2', instanceCount: 0 });
  assert.equal(badCount.ok, false);
  assert.equal(badCount.reason, 'INVALID_INSTANCE_COUNT');
});

test('distance/count finite+range validation, no silent defaults', () => {
  assert.equal(selectLodForAsset({ sceneId: 'act1_small', assetCategory: 'armor' }).reason, 'INVALID_DISTANCE');
  for (const d of [-0.1, 10000.1, NaN, Infinity, '5', null]) {
    assert.equal(
      selectLodForAsset({ sceneId: 'act1_small', assetCategory: 'armor', distanceMeters: d }).ok,
      false, `distance ${String(d)}`,
    );
  }
  for (const c of [0, -1, 1.5, NaN, Infinity, '2', 10001]) {
    assert.equal(
      selectLodForAsset({ sceneId: 'act1_small', assetCategory: 'armor', distanceMeters: 5, instanceCount: c }).ok,
      false, `instanceCount ${String(c)}`,
    );
  }
  const one = selectLodForAsset({ sceneId: 'act1_small', assetCategory: 'armor', distanceMeters: 5 });
  assert.equal(one.instanceCount, 1);
  assert.equal(one.instanceCountProvided, false); // explicit, not silent
});

test('non-profile categories map explicitly to prop; unknown rejected', () => {
  for (const cat of ['rune', 'helm', 'gloves', 'boots', 'cloak']) {
    assert.equal(CATEGORY_PROFILE_MAP[cat], 'prop');
    const r = selectLodForAsset({ sceneId: 'act1_small', assetCategory: cat, distanceMeters: 5 });
    assert.equal(r.ok, true, cat);
    assert.equal(r.profileCategory, 'prop');
    assert.equal(r.categoryMapped, true);
    assert.equal(r.categoryMapping, 'prop_fallback_explicit');
    assert.equal(r.estimatedTrianglesPerInstance, 3000);
  }
  const bad = selectLodForAsset({ sceneId: 'act1_small', assetCategory: 'potion', distanceMeters: 5 });
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, 'UNKNOWN_ASSET_CATEGORY');
});

test('assets array: index getter never invoked, holes/custom iterator/Proxy fail closed', () => {
  let getterCalls = 0;
  const withGetter = [];
  Object.defineProperty(withGetter, '0', {
    enumerable: true,
    get() { getterCalls += 1; return { assetCategory: 'armor', distanceMeters: 5 }; },
  });
  withGetter.length = 1;
  const r1 = evaluateSceneBudget('act1_small', withGetter);
  assert.equal(r1.ok, false);
  assert.equal(r1.reason, 'ACCESSOR_PROPERTY_FORBIDDEN');
  assert.equal(getterCalls, 0);

  const holey = [{ assetCategory: 'armor', distanceMeters: 5 }, , { assetCategory: 'armor', distanceMeters: 5 }];
  const r2 = evaluateSceneBudget('act1_small', holey);
  assert.equal(r2.ok, false);
  assert.equal(r2.reason, 'ASSET_LIST_HOLE');

  const customIter = [{ assetCategory: 'armor', distanceMeters: 5 }];
  customIter[Symbol.iterator] = function* gen() { yield { assetCategory: 'armor', distanceMeters: 5 }; };
  const r3 = evaluateSceneBudget('act1_small', customIter);
  assert.equal(r3.ok, false);
  assert.equal(r3.reason, 'CUSTOM_ITERATOR_FORBIDDEN');

  const throwingProxy = new Proxy([{ assetCategory: 'armor', distanceMeters: 5 }], {
    getOwnPropertyDescriptor() { throw new Error('trap'); },
  });
  const r4 = evaluateSceneBudget('act1_small', throwingProxy);
  assert.equal(r4.ok, false);

  const extraProp = [{ assetCategory: 'armor', distanceMeters: 5 }];
  extraProp.extra = 1;
  assert.equal(evaluateSceneBudget('act1_small', extraProp).ok, false);
  assert.equal(evaluateSceneBudget('act1_small', 'nope').reason, 'INVALID_ASSET_LIST');
  assert.equal(evaluateSceneBudget('act1_small', null).ok, false);
});

test('entry/request getters never invoked; unknown fields rejected', () => {
  let calls = 0;
  const item = { assetCategory: 'armor', distanceMeters: 5 };
  Object.defineProperty(item, 'measuredTris', {
    enumerable: true,
    get() { calls += 1; return 1; },
  });
  const r = evaluateSceneBudget('act1_small', [item]);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'ACCESSOR_PROPERTY_FORBIDDEN');
  assert.equal(calls, 0);

  const typo = selectLodForAsset({
    sceneId: 'act1_small', assetCategory: 'armor', distanceMeters: 5, measuredTri: 10,
  });
  assert.equal(typo.ok, false);
  assert.equal(typo.reason, 'UNKNOWN_FIELD');
});

test('load failure distinguished: measured but failed load holds the verdict', () => {
  const b = evaluateSceneBudget('act1_small', [
    { assetId: 'a1', assetCategory: 'armor', distanceMeters: 5, measuredTris: 1000, loadStatus: 'failed' },
  ]);
  assert.equal(b.ok, true);
  assert.equal(b.withinBudget, null);
  assert.equal(b.loadFailedCount, 1);
  assert.equal(b.budgetVerdict, 'HOLD_LOAD_FAILURE');
  assert.equal(b.resolved[0].hold, true);
  assert.equal(b.resolved[0].holdReasons.includes('LOAD_FAILED'), true);
  assert.equal(b.resolved[0].confirmed, false);

  const bad = selectLodForAsset({
    sceneId: 'act1_small', assetCategory: 'armor', distanceMeters: 5, loadStatus: 'maybe',
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, 'INVALID_LOAD_STATUS');
});

test('measured LOD differing from policy is flagged, budget uses actual measured', () => {
  const r = selectLodForAsset({
    sceneId: 'act2_siege', assetId: 'armor-x', assetCategory: 'armor', distanceMeters: 5,
    measuredTris: 33596, measuredLodLevel: 'LOD0_ORIGINAL', loadStatus: 'loaded',
  });
  assert.equal(r.ok, true);
  assert.equal(r.lodLevel, 'LOD2_LIGHTWEIGHT');
  assert.equal(r.effectiveLodLevel, 'LOD0_ORIGINAL');
  assert.equal(r.lodPolicyMet, false);
  assert.equal(r.lodAssetStatus, 'measured_different_lod');
  assert.equal(r.hold, true);
  assert.equal(r.triangles, 33596);
});

test('stat-only scene confirms; empty scene is distinct and unconfirmed; outputs frozen', () => {
  const b = evaluateSceneBudget('act2_siege', [{ slotId: 'ring1' }, { slotId: 'amulet' }]);
  assert.equal(b.ok, true);
  assert.equal(b.withinBudget, true);
  assert.equal(b.totalTris, 0);
  assert.equal(b.budgetVerdict, 'STAT_ONLY_WITHIN_BUDGET');
  assert.equal(Object.isFrozen(b), true);
  assert.equal(Object.isFrozen(b.resolved), true);
  assert.equal(Object.isFrozen(b.resolved[0]), true);
  const empty = evaluateSceneBudget('act1_small', []);
  assert.equal(empty.ok, true);
  assert.equal(empty.assetCount, 0);
  assert.equal(empty.budgetVerdict, 'EMPTY_SCENE_NO_ASSETS');
  assert.equal(empty.sceneEvidenceClass, 'empty');
  assert.equal(empty.withinBudget, null);
  assert.equal(empty.withinBudgetConfirmed, false);
  assert.equal(b.sceneEvidenceClass, 'accessory_only');
});

test('DOT-1: act2 armor measuredTris=1000 alone does not confirm LOD2/load', () => {
  const r = selectLodForAsset({
    sceneId: 'act2_siege', assetId: 'armor-1', assetCategory: 'armor',
    distanceMeters: 5, measuredTris: 1000,
  });
  assert.equal(r.ok, true);
  assert.equal(r.measuredTriangles, 1000);
  assert.equal(r.lodLevel, 'LOD2_LIGHTWEIGHT');
  assert.equal(r.effectiveLodLevel, null);
  assert.equal(r.measuredLodLevel, null);
  assert.equal(r.confirmed, false);
  assert.equal(r.hold, true);
  assert.equal(r.lodAssetStatus, 'measured_evidence_incomplete_hold');
  for (const m of ['MEASURED_LOD_LEVEL_MISSING', 'MEASURED_INDEX_COUNT_MISSING',
    'AVAILABLE_LOD_LEVELS_MISSING', 'SELECTED_LOD_ASSET_ID_MISSING',
    'SELECTED_LOD_ASSET_VERSION_MISSING', 'LOAD_NOT_CONFIRMED_LOADED',
    'LOAD_RECEIPT_MISSING']) {
    assert.equal(r.missingEvidence.includes(m), true, m);
  }
  const b = evaluateSceneBudget('act2_siege', [
    { assetId: 'armor-1', assetCategory: 'armor', distanceMeters: 5, measuredTris: 1000 },
  ]);
  assert.equal(b.measuredTotalTris, 1000);
  assert.equal(b.numericMeasuredWithinBudget, true);
  assert.equal(b.withinBudget, null);
  assert.equal(b.withinBudgetConfirmed, false);
  assert.equal(b.hold, true);
  assert.equal(b.budgetVerdict, 'HOLD_LOD_EVIDENCE_INCOMPLETE');
});

test('DOT-2: availableLodLevels=[LOD0] or [] contradicts measured LOD2 claim', () => {
  for (const availableLodLevels of [['LOD0_ORIGINAL'], []]) {
    const r = selectLodForAsset({
      sceneId: 'act2_siege', assetId: 'armor-1', assetCategory: 'armor',
      distanceMeters: 5, measuredTris: 1000, availableLodLevels,
    });
    assert.equal(r.ok, true);
    assert.equal(r.measuredTriangles, 1000);
    assert.equal(r.effectiveLodLevel, null);
    assert.equal(r.confirmed, false);
    assert.equal(r.hold, true);
    assert.equal(r.lodAssetStatus, 'evidence_contradiction_hold');
    const b = evaluateSceneBudget('act2_siege', [
      { assetId: 'armor-1', assetCategory: 'armor', distanceMeters: 5, measuredTris: 1000, availableLodLevels },
    ]);
    assert.equal(b.budgetVerdict, 'HOLD_EVIDENCE_CONTRADICTION');
    assert.equal(b.withinBudget, null);
    assert.equal(b.measuredTotalTris, 1000);
  }
  const explicit = selectLodForAsset({
    sceneId: 'act2_siege', assetId: 'armor-1', assetCategory: 'armor', distanceMeters: 5,
    ...fullEvidence('LOD2_LIGHTWEIGHT', 1000), availableLodLevels: ['LOD0_ORIGINAL'],
  });
  assert.equal(explicit.effectiveLodLevel, null);
  assert.equal(explicit.hold, true);
  assert.equal(explicit.holdReasons.includes('AVAILABLE_LOD_CONTRADICTS_MEASURED'), true);
});

test('DOT-3: explicit measured LOD0 in act2 holds the aggregate verdict', () => {
  const asset = {
    assetId: 'armor-1', assetCategory: 'armor', distanceMeters: 5,
    ...fullEvidence('LOD0_ORIGINAL', 1000),
  };
  const b = evaluateSceneBudget('act2_siege', [asset]);
  assert.equal(b.resolved[0].hold, true);
  assert.equal(b.resolved[0].effectiveLodLevel, 'LOD0_ORIGINAL');
  assert.equal(b.measuredTotalTris, 1000);
  assert.equal(b.numericMeasuredWithinBudget, true);
  assert.equal(b.budgetVerdict, 'HOLD_MEASURED_LOD_DIFFERS_FROM_POLICY');
  assert.equal(b.withinBudget, null);
  assert.equal(b.withinBudgetConfirmed, false);
  assert.equal(b.hold, true);
});

test('DOT-4: empty list is not stat-only; accessory-only is', () => {
  const empty = evaluateSceneBudget('act2_siege', []);
  assert.equal(empty.budgetVerdict, 'EMPTY_SCENE_NO_ASSETS');
  assert.equal(empty.accessoryCount, 0);
  assert.equal(empty.withinBudget, null);
  const acc = evaluateSceneBudget('act2_siege', [{ slotId: 'ring1' }]);
  assert.equal(acc.budgetVerdict, 'STAT_ONLY_WITHIN_BUDGET');
  assert.equal(acc.accessoryCount, 1);
  assert.equal(acc.withinBudget, true);
  assert.equal(acc.withinBudgetConfirmed, true);
});

test('complete evidence confirms selected LOD; removing any piece holds', () => {
  const asset = {
    assetId: 'armor-1', assetCategory: 'armor', distanceMeters: 5,
    ...fullEvidence('LOD2_LIGHTWEIGHT', 1000),
  };
  const b = evaluateSceneBudget('act2_siege', [asset]);
  assert.equal(b.budgetVerdict, 'MEASURED_WITHIN_BUDGET');
  assert.equal(b.withinBudget, true);
  assert.equal(b.withinBudgetConfirmed, true);
  assert.equal(b.hold, false);
  assert.equal(b.resolved[0].effectiveLodLevel, 'LOD2_LIGHTWEIGHT');
  assert.equal(b.resolved[0].selectedLodAssetId, 'lod-asset-1');
  assert.equal(b.resolved[0].actualIndexCount, 3000);
  for (const drop of ['measuredIndexCount', 'measuredLodLevel', 'availableLodLevels',
    'selectedLodAssetId', 'selectedLodAssetVersion', 'loadReceiptId', 'loadRuntimeGeneration']) {
    const partial = { ...asset };
    delete partial[drop];
    const r = evaluateSceneBudget('act2_siege', [partial]);
    assert.equal(r.withinBudget, null, drop);
    assert.equal(r.hold, true, drop);
    assert.equal(r.measuredTotalTris, 1000, drop);
  }
  const notLoaded = evaluateSceneBudget('act2_siege', [{ ...asset, loadStatus: 'unknown' }]);
  assert.equal(notLoaded.withinBudget, null);
  assert.equal(notLoaded.hold, true);
  const receiptOnly = selectLodForAsset({
    sceneId: 'act2_siege', ...asset, loadStatus: 'unknown',
  });
  assert.equal(receiptOnly.effectiveLodLevel, null);
  assert.equal(receiptOnly.holdReasons.includes('LOAD_RECEIPT_CONTRADICTS_STATUS'), true);
});

test('DOT2-1: one receipt reused with differing evidence tuples holds all sharers', () => {
  const mk = (id, over) => ({
    assetId: id, assetCategory: 'armor', distanceMeters: 5,
    ...fullEvidence('LOD2_LIGHTWEIGHT', 1000, id),
    loadReceiptId: 'receipt1', ...over,
  });
  // Differing selected asset/version/index under one receipt.
  const b = evaluateSceneBudget('act2_siege', [
    mk('armor-a', {}),
    mk('armor-b', { selectedLodAssetVersion: 'v-other', measuredTris: 2000, measuredIndexCount: 6000 }),
  ]);
  assert.equal(b.budgetVerdict, 'HOLD_EVIDENCE_CONTRADICTION');
  assert.equal(b.withinBudget, null);
  assert.equal(b.withinBudgetConfirmed, false);
  assert.equal(b.measuredTotalTris, 3000); // numbers preserved
  for (const row of b.resolved) {
    assert.equal(row.confirmed, false);
    assert.equal(row.hold, true);
    assert.equal(row.holdReasons.includes('LOAD_RECEIPT_TUPLE_CONFLICT'), true);
    assert.equal(row.effectiveLodLevel, null);
  }
  // Differing runtime generation alone also conflicts.
  const gen = evaluateSceneBudget('act2_siege', [
    mk('armor-a', {}),
    mk('armor-b', { selectedLodAssetId: 'lod-asset-armor-a', loadRuntimeGeneration: 'gen-2' }),
  ]);
  assert.equal(gen.budgetVerdict, 'HOLD_EVIDENCE_CONTRADICTION');
  // Identical tuple may share a receipt (shared resource).
  const shared = evaluateSceneBudget('act2_siege', [
    mk('armor-a', {}),
    mk('armor-b', { selectedLodAssetId: 'lod-asset-armor-a' }),
  ]);
  assert.equal(shared.budgetVerdict, 'MEASURED_WITHIN_BUDGET');
  assert.equal(shared.withinBudget, true);
  // Missing runtime generation is incomplete, never confirmed.
  const noGen = { ...mk('armor-a', {}) };
  delete noGen.loadRuntimeGeneration;
  const r = evaluateSceneBudget('act2_siege', [noGen]);
  assert.equal(r.withinBudget, null);
  assert.equal(r.hold, true);
  assert.equal(r.resolved[0].missingEvidence.includes('LOAD_RUNTIME_GENERATION_MISSING'), true);
});

test('DOT2-2: stat-only accessory with visual-load evidence holds, not STAT_ONLY pass', () => {
  const dot = evaluateSceneBudget('act2_siege', [{
    slotId: 'ring1', assetCategory: 'armor', loadStatus: 'loaded',
    selectedLodAssetId: 'actual-mesh', selectedLodAssetVersion: 'v1',
    loadReceiptId: 'r', loadRuntimeGeneration: 'gen-1', textureBytes: 1000000,
  }]);
  assert.equal(dot.budgetVerdict, 'HOLD_EVIDENCE_CONTRADICTION');
  assert.equal(dot.withinBudget, null);
  assert.equal(dot.withinBudgetConfirmed, false);
  assert.equal(dot.resolved[0].confirmed, false);
  assert.equal(dot.resolved[0].hold, true);
  assert.equal(dot.resolved[0].holdReasons.includes('STAT_ONLY_EVIDENCE_CONFLICT'), true);
  assert.equal(dot.resolved[0].triangles, 0);
  // Each visual-evidence piece alone conflicts; plain accessory still passes.
  for (const over of [
    { loadStatus: 'loaded' },
    { selectedLodAssetId: 'actual-mesh' },
    { selectedLodAssetVersion: 'v1' },
    { textureBytes: 1 },
    { memoryBytes: 1 },
  ]) {
    const r = selectLodForAsset({ sceneId: 'act2_siege', slotId: 'amulet', ...over });
    assert.equal(r.hold, true, JSON.stringify(over));
    assert.equal(r.confirmed, false, JSON.stringify(over));
  }
  const plain = evaluateSceneBudget('act2_siege', [{ slotId: 'ring1', textureBytes: 0 }]);
  assert.equal(plain.budgetVerdict, 'STAT_ONLY_WITHIN_BUDGET');
  assert.equal(plain.withinBudget, true);
});

test('DOT3-1: stat-only slot with mixed 3D availability holds, not STAT_ONLY pass', () => {
  // Exact DOT counterexample, both orders and every visual level.
  for (const availableLodLevels of [
    ['NONE_STAT_ONLY', 'LOD0_ORIGINAL'],
    ['LOD0_ORIGINAL', 'NONE_STAT_ONLY'],
    ['NONE_STAT_ONLY', 'LOD1_MEDIUM'],
    ['NONE_STAT_ONLY', 'LOD2_LIGHTWEIGHT'],
    ['LOD0_ORIGINAL'],
  ]) {
    const b = evaluateSceneBudget('act2_siege', [{ slotId: 'ring1', availableLodLevels }]);
    assert.equal(b.budgetVerdict, 'HOLD_EVIDENCE_CONTRADICTION', JSON.stringify(availableLodLevels));
    assert.equal(b.withinBudget, null);
    assert.equal(b.withinBudgetConfirmed, false);
    assert.equal(b.resolved[0].confirmed, false);
    assert.equal(b.resolved[0].hold, true);
    assert.equal(b.resolved[0].holdReasons.includes('STAT_ONLY_EVIDENCE_CONFLICT'), true);
    assert.equal(b.resolved[0].holdReasons.includes('STAT_ONLY_AVAILABILITY_NOT_EXCLUSIVE'), true);
    const r = selectLodForAsset({ sceneId: 'act2_siege', slotId: 'ring1', availableLodLevels });
    assert.equal(r.hold, true);
    assert.equal(r.confirmed, false);
  }
  // Empty declared availability is not an exclusive NONE declaration.
  const empty = evaluateSceneBudget('act2_siege', [{ slotId: 'ring1', availableLodLevels: [] }]);
  assert.equal(empty.budgetVerdict, 'HOLD_EVIDENCE_CONTRADICTION');
  assert.equal(empty.withinBudget, null);
  assert.equal(empty.resolved[0].holdReasons.includes('STAT_ONLY_AVAILABILITY_NOT_EXCLUSIVE'), true);
  // Exclusive NONE (or no declaration) still confirms stat-only.
  for (const row of [{ slotId: 'ring1', availableLodLevels: ['NONE_STAT_ONLY'] }, { slotId: 'ring1' }]) {
    const b = evaluateSceneBudget('act2_siege', [row]);
    assert.equal(b.budgetVerdict, 'STAT_ONLY_WITHIN_BUDGET');
    assert.equal(b.withinBudget, true);
  }
  // Symmetric: visual asset declaring NONE_STAT_ONLY, mixed or alone, holds
  // even with otherwise complete evidence.
  const asset = {
    assetId: 'armor-1', assetCategory: 'armor', distanceMeters: 5,
    ...fullEvidence('LOD2_LIGHTWEIGHT', 1000),
  };
  for (const availableLodLevels of [['NONE_STAT_ONLY', 'LOD2_LIGHTWEIGHT'], ['NONE_STAT_ONLY']]) {
    const b = evaluateSceneBudget('act2_siege', [{ ...asset, availableLodLevels }]);
    assert.equal(b.budgetVerdict, 'HOLD_EVIDENCE_CONTRADICTION', JSON.stringify(availableLodLevels));
    assert.equal(b.withinBudget, null);
    assert.equal(b.measuredTotalTris, 1000); // numbers preserved
    assert.equal(b.resolved[0].confirmed, false);
    assert.equal(b.resolved[0].effectiveLodLevel, null);
    assert.equal(b.resolved[0].holdReasons.includes('AVAILABLE_LOD_INCLUDES_STAT_ONLY'), true);
  }
});

test('DOT3-2: shared receipt with differing texture/memory meta holds all sharers', () => {
  const mk = (id, over) => ({
    assetId: id, assetCategory: 'armor', distanceMeters: 5,
    ...fullEvidence('LOD2_LIGHTWEIGHT', 1000, 'shared'),
    ...over,
  });
  // Exact DOT counterexample: same receipt/asset/generation/index, bytes
  // 1 vs 99,999,999. Neither row may confirm.
  const dot = evaluateSceneBudget('act2_siege', [
    mk('armor-a', { textureBytes: 1, memoryBytes: 1 }),
    mk('armor-b', { textureBytes: 99999999, memoryBytes: 99999999 }),
  ]);
  assert.equal(dot.budgetVerdict, 'HOLD_EVIDENCE_CONTRADICTION');
  assert.equal(dot.withinBudget, null);
  assert.equal(dot.withinBudgetConfirmed, false);
  assert.equal(dot.measuredTotalTris, 2000); // numbers preserved, not estimated
  for (const row of dot.resolved) {
    assert.equal(row.confirmed, false);
    assert.equal(row.hold, true);
    assert.equal(row.holdReasons.includes('LOAD_RECEIPT_TUPLE_CONFLICT'), true);
    assert.equal(row.effectiveLodLevel, null);
  }
  // Texture-only, memory-only, declared-vs-omitted, category and
  // availability-set meta mismatches under one receipt all hold.
  for (const [a, bRow] of [
    [{ textureBytesPerInstance: 1 }, { textureBytesPerInstance: 2 }],
    [{ memoryBytesPerInstance: 1 }, { memoryBytesPerInstance: 2 }],
    [{ textureBytes: 1 }, {}],
    [{}, { memoryBytes: 1 }],
    [{}, { assetCategory: 'weapon' }],
    [{ availableLodLevels: ['LOD2_LIGHTWEIGHT', 'LOD0_ORIGINAL'] }, {}],
  ]) {
    const b = evaluateSceneBudget('act2_siege', [mk('armor-a', a), mk('armor-b', bRow)]);
    assert.equal(b.budgetVerdict, 'HOLD_EVIDENCE_CONTRADICTION', JSON.stringify([a, bRow]));
    assert.equal(b.withinBudget, null);
    assert.equal(b.resolved.every((r) => !r.confirmed && r.hold), true);
  }
  // Identical shared-resource meta may share a receipt and confirm;
  // availability order is a set, not a mismatch.
  const shared = evaluateSceneBudget('act2_siege', [
    mk('armor-a', {
      textureBytes: 4096, memoryBytes: 8192,
      availableLodLevels: ['LOD0_ORIGINAL', 'LOD2_LIGHTWEIGHT'],
    }),
    mk('armor-b', {
      textureBytesPerInstance: 4096, memoryBytesPerInstance: 8192,
      availableLodLevels: ['LOD2_LIGHTWEIGHT', 'LOD0_ORIGINAL'],
    }),
  ]);
  assert.equal(shared.budgetVerdict, 'MEASURED_WITHIN_BUDGET');
  assert.equal(shared.withinBudget, true);
  assert.equal(shared.resolved.every((r) => r.confirmed), true);
});
