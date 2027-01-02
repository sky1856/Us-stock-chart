'use strict';
/**
 * adapter_unique_cooking_v1 — #751 unique_items_8pack_v1 ↔
 * #755 campfire_cooking_4recipes_v1 어댑터 계약 테스트/투영 순수 모듈.
 * 본편 배선이 아니다. 유니크 효과와 요리 버프의 중첩 투영만 계산하며,
 * host proof(호스트 원장 증빙)가 없거나 결합이 어긋나면 적용 금지
 * (applied:false, projection:null)로 fail-closed 한다. 증빙이 맞아도
 * 이 모듈은 적용하지 않는다: readyForHostApply:true + applied:false로
 * 호스트가 자체 원장에서 재확인한 뒤 적용하는 경계만 제시한다.
 * 카탈로그 값은 #751/#755 로컬 정본에서 가져온 계약 스냅샷이다
 * (유니크 8종 effect/trigger, 요리 4종 buff bp, 버프 10분).
 * getter는 호출하지 않는다(descriptor 스냅샷, getter=거부).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AdapterUniqueCookingV1 = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const MODULE_ID = 'adapter_unique_cooking_v1';
  const VERSION = '1.0.0';
  const UNIQUE_SOURCE = Object.freeze({
    pr: '#751', moduleId: 'unique_items_8pack_v1',
    // #751 모듈 export VERSION=1(숫자), manifest version='1.1.0'. 둘 다 고정해
    // 어느 쪽이 바뀌어도 계약 테스트가 깨지게 한다.
    exportVersion: 1, manifestVersion: '1.1.0',
    requiredExports: Object.freeze([
      'listUniqueItems', 'getUniqueItem', 'validateUniqueLoadout',
      'summarizeVerifiedUniqueLoadout', 'toSharedItemInstance', 'toUnverifiedItemReference',
    ]),
  });
  const COOKING_SOURCE = Object.freeze({
    pr: '#755', moduleId: 'campfire_cooking_4recipes_v1', version: '2.0.0',
    requiredExports: Object.freeze(['listRecipes', 'getRecipe', 'createState', 'validateState']),
    buffMinutes: 10, cookMinutes: 10,
  });
  const HOST_PROOF_SOURCE = 'host_ledger';
  const MAX_STACK_BP = 3000; // 같은 축 중첩 상한(투영 규칙 가설)
  const BLOCK_META = Object.freeze({
    id: MODULE_ID, version: VERSION, kind: 'pure-logic', deterministic: true,
    failClosed: true, dependencies: Object.freeze([]),
    adapterFor: Object.freeze(['#751 unique_items_8pack_v1', '#755 campfire_cooking_4recipes_v1']),
    hostProofRequiredForApply: true, appliesEffects: false, getterFailClosed: true,
    integrationVerified: false,
  });
  // #751 유니크 8종: id -> effectId/trigger (정본 스냅샷)
  const UNIQUE_CATALOG = Object.freeze([
    u('ash_fang_ring', 'ash_bleed', 'on_crit'),
    u('giant_ore_belt', 'giant_stance', 'passive'),
    u('swamp_black_knight_cloak', 'swamp_ward', 'on_hit_taken'),
    u('ash_commander_helm', 'ash_command', 'party_aura'),
    u('dawn_hearth_greatsword', 'hearth_ignite', 'on_hit'),
    u('frostmoon_star_staff', 'frostmoon_chill', 'on_cast'),
    u('wind_tearing_boots', 'wind_dash', 'on_dash'),
    u('undying_sacred_heart_amulet', 'undying_flame', 'on_fatal_blow'),
  ]);
  function u(itemId, effectId, trigger) { return Object.freeze({ itemId, effectId, trigger }); }
  const UNIQUE_BY_ID = new Map(UNIQUE_CATALOG.map((x) => [x.itemId, x]));
  // #755 요리 4종: id -> buff bp (정본 스냅샷)
  const RECIPE_CATALOG = Object.freeze([
    r('grilled_meat', { attackBp: 1500 }),
    r('herb_stew', { defenseBp: 2000 }),
    r('honey_bread', { moveSpeedBp: 1500 }),
    r('fortress_feast', { experienceBp: 2000, dropRateBp: 2000 }),
  ]);
  function r(recipeId, buffBp) { return Object.freeze({ recipeId, buffBp: Object.freeze({ ...buffBp }) }); }
  const RECIPE_BY_ID = new Map(RECIPE_CATALOG.map((x) => [x.recipeId, x]));
  // 유니크 효과의 중첩 축 매핑(어댑터 규칙 가설): 요리 버프와 같은 축이면 상한 적용.
  const EFFECT_AXIS_BP = Object.freeze({
    ash_bleed: Object.freeze({ attackBp: 800 }),
    giant_stance: Object.freeze({ defenseBp: 600 }),
    swamp_ward: Object.freeze({ defenseBp: 700 }),
    ash_command: Object.freeze({ attackBp: 800, defenseBp: 800 }),
    hearth_ignite: Object.freeze({ attackBp: 900 }),
    frostmoon_chill: Object.freeze({ moveSpeedBp: -500 }),
    wind_dash: Object.freeze({ moveSpeedBp: 1200 }),
    undying_flame: Object.freeze({}),
  });

  const isInt = (v) => typeof v === 'number' && Number.isSafeInteger(v);
  const ID_RE = /^[a-z][a-z0-9_-]{0,63}$/;
  const RECEIPT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
  const isReceiptId = (v) => typeof v === 'string' && RECEIPT_ID_RE.test(v);
  function deepFreeze(v) {
    if (v && typeof v === 'object' && !Object.isFrozen(v)) {
      for (const k of Object.keys(v)) deepFreeze(v[k]);
      Object.freeze(v);
    }
    return v;
  }
  function snap(v, keys) {
    try {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
      const p = Object.getPrototypeOf(v);
      if (p !== Object.prototype && p !== null) return null;
      if (Object.getOwnPropertySymbols(v).length !== 0) return null;
      const d = Object.getOwnPropertyDescriptors(v);
      if (Object.keys(d).length !== keys.length) return null;
      const out = {};
      for (const k of keys) {
        const desc = d[k];
        if (!desc || !desc.enumerable || !('value' in desc)) return null;
        out[k] = desc.value;
      }
      return out;
    } catch { return null; }
  }
  function snapStringArray(v, max) {
    try {
      if (!Array.isArray(v)) return null;
      if (Object.getOwnPropertySymbols(v).length !== 0) return null;
      const d = Object.getOwnPropertyDescriptors(v);
      const len = d.length;
      if (!len || !('value' in len) || !isInt(len.value) || len.value < 0 || len.value > max) return null;
      if (Object.keys(d).length !== len.value + 1) return null;
      const out = [];
      for (let i = 0; i < len.value; i += 1) {
        const desc = d[String(i)];
        if (!desc || !desc.enumerable || !('value' in desc) || typeof desc.value !== 'string') return null;
        out.push(desc.value);
      }
      return out;
    } catch { return null; }
  }
  const denied = (reason, info) => deepFreeze({
    ok: false, reason, applied: false, readyForHostApply: false, projection: null,
    ...(info ? { info } : {}),
  });

  const UNIQUE_INPUT_KEYS = ['itemId', 'effectId', 'trigger', 'ownerId', 'instanceId'];
  const COOKING_INPUT_KEYS = ['recipeId', 'ownerId', 'stockVersion'];
  const PROOF_KEYS = ['source', 'ownerId', 'instanceId', 'itemId', 'recipeId', 'stockVersion', 'receiptId'];

  /**
   * 중첩 투영 평가. hostProof 없으면 무조건 적용 금지(projection 미노출).
   * proof 결합: source/owner/instance/item/recipe/stockVersion 전부 일치.
   */
  function evaluateAdapter(rawInput) {
    const input = snap(rawInput, ['unique', 'cooking', 'hostProof']);
    if (!input) return denied('invalid-input');
    const unique = snap(input.unique, UNIQUE_INPUT_KEYS);
    const cooking = snap(input.cooking, COOKING_INPUT_KEYS);
    if (!unique || !cooking) return denied('invalid-input');
    const catalogUnique = UNIQUE_BY_ID.get(unique.itemId);
    if (!catalogUnique) return denied('unknown-unique-item');
    if (unique.effectId !== catalogUnique.effectId || unique.trigger !== catalogUnique.trigger) {
      return denied('unique-effect-mismatch');
    }
    const recipe = RECIPE_BY_ID.get(cooking.recipeId);
    if (!recipe) return denied('unknown-recipe');
    if (!isReceiptId(unique.ownerId) || !isReceiptId(cooking.ownerId)) return denied('invalid-owner');
    if (unique.ownerId !== cooking.ownerId) return denied('owner-mismatch');
    if (!isReceiptId(unique.instanceId) || unique.instanceId === unique.itemId) return denied('invalid-instance');
    if (!isInt(cooking.stockVersion) || cooking.stockVersion < 0) return denied('invalid-stock-version');
    // --- host proof 게이트: 없으면 여기서 종료, 투영 수치를 만들지 않는다.
    if (input.hostProof === null || input.hostProof === undefined) return denied('host-proof-required');
    const proof = snap(input.hostProof, PROOF_KEYS);
    if (!proof) return denied('host-proof-required');
    if (proof.source !== HOST_PROOF_SOURCE || proof.ownerId !== unique.ownerId
      || proof.instanceId !== unique.instanceId || proof.itemId !== unique.itemId
      || proof.recipeId !== cooking.recipeId || proof.stockVersion !== cooking.stockVersion
      || !isReceiptId(proof.receiptId)) return denied('host-proof-mismatch');
    // 중첩 투영: 축별 합산 후 양수 축은 MAX_STACK_BP 상한, 음수는 그대로.
    const axisBp = {};
    for (const [k, v] of Object.entries(recipe.buffBp)) axisBp[k] = (axisBp[k] || 0) + v;
    for (const [k, v] of Object.entries(EFFECT_AXIS_BP[catalogUnique.effectId])) axisBp[k] = (axisBp[k] || 0) + v;
    const cappedAxes = [];
    for (const k of Object.keys(axisBp)) {
      if (axisBp[k] > MAX_STACK_BP) { axisBp[k] = MAX_STACK_BP; cappedAxes.push(k); }
    }
    cappedAxes.sort();
    return deepFreeze({
      ok: true, reason: null, applied: false, readyForHostApply: true,
      projection: {
        itemId: unique.itemId, effectId: unique.effectId, trigger: unique.trigger,
        recipeId: cooking.recipeId, buffMinutes: COOKING_SOURCE.buffMinutes,
        axisBp, cappedAxes, maxStackBp: MAX_STACK_BP,
      },
      note: 'host must re-verify proof in its own ledger before applying',
    });
  }

  /**
   * 계약 테스트: 호스트가 제시한 모듈 디스크립터가 #751/#755 계약과
   * 일치하는지 점검. 디스크립터는 데이터일 뿐이며 실제 모듈 로딩/실행은
   * 하지 않는다. 통과해도 승인 플래그는 전부 false.
   * descriptor: {unique:{moduleId,exportVersion,manifestVersion,exports[]},
   *              cooking:{moduleId,version,exports[]}}
   */
  function runContractChecks(rawDescriptor) {
    const d = snap(rawDescriptor, ['unique', 'cooking']);
    if (!d) return denied('invalid-descriptor');
    const unique = snap(d.unique, ['moduleId', 'exportVersion', 'manifestVersion', 'exports']);
    const cooking = snap(d.cooking, ['moduleId', 'version', 'exports']);
    if (!unique || !cooking) return denied('invalid-descriptor');
    const uniqueExports = snapStringArray(unique.exports, 128);
    const cookingExports = snapStringArray(cooking.exports, 128);
    if (!uniqueExports || !cookingExports) return denied('invalid-descriptor');
    const checks = [];
    const check = (name, pass) => checks.push(Object.freeze({ name, pass: !!pass }));
    check('unique-module-id', unique.moduleId === UNIQUE_SOURCE.moduleId);
    check('unique-export-version', unique.exportVersion === UNIQUE_SOURCE.exportVersion);
    check('unique-manifest-version', unique.manifestVersion === UNIQUE_SOURCE.manifestVersion);
    for (const e of UNIQUE_SOURCE.requiredExports) check(`unique-export:${e}`, uniqueExports.includes(e));
    check('cooking-module-id', cooking.moduleId === COOKING_SOURCE.moduleId);
    check('cooking-version', cooking.version === COOKING_SOURCE.version);
    for (const e of COOKING_SOURCE.requiredExports) check(`cooking-export:${e}`, cookingExports.includes(e));
    check('unique-catalog-size-8', UNIQUE_CATALOG.length === 8);
    check('recipe-catalog-size-4', RECIPE_CATALOG.length === 4);
    const passed = checks.filter((c) => c.pass).length;
    return deepFreeze({
      ok: passed === checks.length,
      reason: passed === checks.length ? null : 'contract-mismatch',
      applied: false, readyForHostApply: false, projection: null,
      checks, passed, total: checks.length,
      approval: { mergeAllowed: false, integrationApproved: false, finalPass: false },
    });
  }

  const CONTRACT = deepFreeze({
    adapterId: MODULE_ID, adapterVersion: VERSION,
    uniqueSource: UNIQUE_SOURCE, cookingSource: COOKING_SOURCE,
    hostProof: {
      required: true, source: HOST_PROOF_SOURCE, fields: Object.freeze(PROOF_KEYS.slice()),
      binds: Object.freeze(['ownerId', 'instanceId', 'itemId', 'recipeId', 'stockVersion', 'receiptId']),
      withoutProof: 'applied:false, projection:null (적용 금지)',
      withProof: 'readyForHostApply:true, applied:false (호스트 원장 재확인 후 적용)',
    },
    maxStackBp: MAX_STACK_BP,
  });

  return Object.freeze({
    MODULE_ID, VERSION, BLOCK_META, CONTRACT, UNIQUE_SOURCE, COOKING_SOURCE,
    HOST_PROOF_SOURCE, MAX_STACK_BP,
    listUniqueCatalog: () => UNIQUE_CATALOG,
    listRecipeCatalog: () => RECIPE_CATALOG,
    evaluateAdapter, runContractChecks,
  });
});
