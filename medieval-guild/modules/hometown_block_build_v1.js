'use strict';
/**
 * hometown_block_build_v1 — 고향 마을 블록 배치(계획/의도) 순수 로직.
 *
 * ★ #732 wall_defense_build_v1 기존 원본의 "확장 개념"이다. 중복원장 금지:
 *   - 자원(wood/stone/iron/gold) 원장, 건물 built 카운트, 방어시설 원장은
 *     전부 #732가 단독 소유한다. 이 모듈은 그 값을 저장·차감·환급하지 않는다.
 *   - 입력 state/인자에 resources/built/gold 등 원장 키가 있으면
 *     'duplicate-ledger-forbidden'으로 fail-closed 거부한다.
 *   - 이 모듈이 소유하는 것은 마을 부지(plot) 배치와 pending "의도(intent)"뿐.
 *     실제 건설 확정은 외부(#732 측) 영수증(receipt)이 있어야만 반영된다.
 *   - appliedReceiptIds 대조: 확정 영수증 전문을 receiptLog에 남기고,
 *     appliedReceiptIds == receiptLog id 정렬집합, receiptLog를 빈 상태에서
 *     리플레이한 결과 == placements 를 state 검증에서 강제한다. 영수증 없이
 *     배치만 위조하거나 영수증만 남긴 스냅샷은 거부된다.
 *   - 외부 확정 영수증 결합(v1.2.0, DOT 8063350493): confirmIntent는 선택
 *     인자 externalReceiptIds(호출자 임의 ID 목록)를 받지 않는다. #732
 *     어댑터 규격의 확정 영수증 전문 1건만 받으며, 영수증은 state의
 *     ownerId, pending intent의 intentId, adapterId/adapterVersion
 *     (wall_defense_build_v1 / 1.0.0 = #732 실제 VERSION), 단조 증가하는
 *     externalRevision, 의도 전문(kind/plot/block/from/to/rotation),
 *     confirmed:true 를 전부 결합해야 한다. 하나라도 어긋나면 무변경 거부.
 *     reconcileReceipts도 ID 목록이 아닌 영수증 전문 목록과 대조한다.
 *     순수 모듈은 서명을 검증할 수 없으므로, 영수증 발급·보관의 신뢰 경계는
 *     호스트(#732 어댑터)이며 이 모듈은 결합·재사용·역행만 fail-closed로 막는다.
 *   - #732 단계 해금은 읽기 전용 투영 completedStageIds(접두사)로만 받는다.
 * 결정론: 난수/시간/DOM/네트워크 없음. 모든 반환 동결, 입력 무변형.
 * 실패: { ok:false, reason, state } — 손상 state면 state:null, 그 외 입력 state 동일 참조.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HometownBlockBuildV1 = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const MODULE_ID = 'hometown_block_build_v1';
  const VERSION = '1.2.0';
  const ADAPTER_ID = 'wall_defense_build_v1';
  const ADAPTER_VERSION = '1.0.0'; // #732 wall_defense_build_v1 실제 VERSION
  const BLOCK_META = Object.freeze({
    id: MODULE_ID, version: VERSION, kind: 'pure-logic', deterministic: true,
    failClosed: true, dependencies: Object.freeze([]),
    extends: 'wall_defense_build_v1 (#732)',
    ledgerOwner: 'wall_defense_build_v1',
    ownsResourceLedger: false, ownsBuildingLedger: false,
    duplicateLedgerForbidden: true, emitsIntentsOnly: true,
    receiptReconciliation: 'appliedReceiptIds==sorted(receiptLog.ids) && replay(receiptLog)==placements',
    receiptBinding: 'ownerId+intentId+adapterId/adapterVersion+externalRevision(monotonic)+intent-fields+confirmed',
    adapterId: ADAPTER_ID, adapterVersion: ADAPTER_VERSION,
    externalReceiptIdsForbidden: true,
  });
  // #732 STAGE_ORDER와 동일한 단계 id (읽기 전용 투영 검증용, 원장 아님)
  const EXTERNAL_STAGE_ORDER = Object.freeze(['cabin', 'palisade', 'stone_fortress', 'grand_castle']);
  const LEDGER_KEYS = Object.freeze(['resources', 'built', 'gold', 'wood', 'stone', 'iron', 'defenses', 'pending']);
  const ROTATIONS = Object.freeze([0, 90, 180, 270]);
  const MAX_TIER = 3;

  // 부지: 4x3 격자, 구역별 허용 블록이 다르다.
  const PLOTS = Object.freeze([
    plot('plot_01', 0, 0, 'residential'), plot('plot_02', 1, 0, 'residential'),
    plot('plot_03', 2, 0, 'market'), plot('plot_04', 3, 0, 'market'),
    plot('plot_05', 0, 1, 'residential'), plot('plot_06', 1, 1, 'commons'),
    plot('plot_07', 2, 1, 'craft'), plot('plot_08', 3, 1, 'craft'),
    plot('plot_09', 0, 2, 'shrine'), plot('plot_10', 1, 2, 'commons'),
    plot('plot_11', 2, 2, 'market'), plot('plot_12', 3, 2, 'residential'),
  ]);
  function plot(id, x, y, district) { return Object.freeze({ id, x, y, district }); }
  const PLOT_BY_ID = new Map(PLOTS.map((p) => [p.id, p]));

  // requiredStage: #732 단계 완성 투영이 있어야 계획 가능(null=무조건).
  // 비용은 의도적으로 없다 — 비용표/차감은 #732 원장 소관(중복원장 금지).
  const BLOCK_TYPES = Object.freeze([
    blk('house', '민가', ['residential'], null),
    blk('well', '우물', ['commons', 'residential'], null),
    blk('granary', '곡물창고', ['commons', 'market'], 'cabin'),
    blk('market_stall', '시장가판', ['market'], 'cabin'),
    blk('workshop', '작업장', ['craft'], 'palisade'),
    blk('smithy', '대장간', ['craft'], 'stone_fortress'),
    blk('shrine', '사당', ['shrine'], 'palisade'),
    blk('inn', '여관', ['market', 'commons'], 'grand_castle'),
  ]);
  function blk(id, labelKo, districts, requiredStage) {
    return Object.freeze({ id, labelKo, districts: Object.freeze(districts.slice()), requiredStage, maxTier: MAX_TIER });
  }
  const BLOCK_BY_ID = new Map(BLOCK_TYPES.map((b) => [b.id, b]));
  // 인접 시너지(점수만, 자원 아님): 정렬된 타입쌍 -> 점수
  const SYNERGY = Object.freeze({ 'house|well': 3, 'granary|market_stall': 4, 'smithy|workshop': 4, 'inn|market_stall': 3, 'house|shrine': 2 });

  // ---- 검증 유틸 ----
  const isInt = (v) => typeof v === 'number' && Number.isSafeInteger(v);
  function deepFreeze(v) {
    if (v && typeof v === 'object' && !Object.isFrozen(v)) {
      for (const k of Object.keys(v)) deepFreeze(v[k]);
      Object.freeze(v);
    }
    return v;
  }
  function isPlain(v) {
    try {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
      const p = Object.getPrototypeOf(v);
      if (p !== Object.prototype && p !== null) return false;
      for (const k of Object.keys(v)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') return false;
        const d = Object.getOwnPropertyDescriptor(v, k);
        if (!d || !('value' in d)) return false; // getter 미호출 거부
      }
      return true;
    } catch { return false; }
  }
  const exactKeys = (v, keys) => isPlain(v) && Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
  const subsetKeys = (v, keys) => isPlain(v) && Object.keys(v).every((k) => keys.includes(k));
  const hasLedgerKey = (v) => isPlain(v) && Object.keys(v).some((k) => LEDGER_KEYS.includes(k));
  const ID_RE = /^[a-z][a-z0-9_-]{0,63}$/;
  function fail(state, reason, info) { return deepFreeze({ ok: false, reason, state, ...(info ? { info } : {}) }); }
  function succeed(state, info) { return deepFreeze({ ok: true, reason: null, state, ...(info ? { info } : {}) }); }

  // completedStageIds: EXTERNAL_STAGE_ORDER의 접두사여야 한다(건너뛰기/중복/미지 거부).
  function validStageProjection(v) {
    if (!Array.isArray(v) || v.length > EXTERNAL_STAGE_ORDER.length) return false;
    try {
      if (Object.getPrototypeOf(v) !== Array.prototype) return false;
      for (let i = 0; i < v.length; i += 1) {
        const d = Object.getOwnPropertyDescriptor(v, String(i));
        if (!d || !('value' in d) || d.value !== EXTERNAL_STAGE_ORDER[i]) return false;
      }
      return Object.keys(v).length === v.length;
    } catch { return false; }
  }
  function stageSatisfied(required, completed) {
    if (required === null) return true;
    return completed.includes(required);
  }

  const STATE_KEYS = ['schema', 'version', 'ownerId', 'placements', 'pendingIntent', 'appliedReceiptIds', 'receiptLog'];
  const RECEIPT_KEYS = ['receiptId', 'intentId', 'ownerId', 'adapterId', 'adapterVersion', 'externalRevision', 'kind', 'plotId', 'blockType', 'fromTier', 'toTier', 'rotation', 'confirmed'];
  const RECEIPT_LOG_KEYS = RECEIPT_KEYS.filter((k) => k !== 'confirmed');
  const PLACEMENT_KEYS = ['plotId', 'blockType', 'tier', 'rotation'];
  const INTENT_KEYS = ['intentId', 'ownerId', 'adapterId', 'adapterVersion', 'kind', 'plotId', 'blockType', 'fromTier', 'toTier', 'rotation', 'ledgerOwner', 'requiresExternalConfirm'];
  const RECEIPT_CONTRACT = Object.freeze({
    adapterId: ADAPTER_ID, adapterVersion: ADAPTER_VERSION,
    requiredFields: Object.freeze(RECEIPT_KEYS.slice()),
    binds: Object.freeze(['ownerId', 'intentId', 'adapterId', 'adapterVersion', 'externalRevision', 'kind', 'plotId', 'blockType', 'fromTier', 'toTier', 'rotation', 'confirmed']),
    externalRevisionRule: 'safe-integer >=1, strictly greater than last applied externalRevision',
    idListAloneForbidden: true,
  });

  function validIntent(p, placements, ownerId, receiptLog) {
    if (p === null) return true;
    if (!exactKeys(p, INTENT_KEYS)) return false;
    if (typeof p.intentId !== 'string' || !ID_RE.test(p.intentId)) return false;
    if (receiptLog.some((r) => r.intentId === p.intentId)) return false; // 확정된 의도 재사용 금지
    if (p.ownerId !== ownerId || p.adapterId !== ADAPTER_ID || p.adapterVersion !== ADAPTER_VERSION) return false;
    if (p.ledgerOwner !== ADAPTER_ID || p.requiresExternalConfirm !== true) return false;
    const plotDef = PLOT_BY_ID.get(p.plotId);
    const blkDef = BLOCK_BY_ID.get(p.blockType);
    if (!plotDef || !blkDef || !blkDef.districts.includes(plotDef.district)) return false;
    if (!ROTATIONS.includes(p.rotation)) return false;
    const existing = placements.find((x) => x.plotId === p.plotId) || null;
    if (p.kind === 'place') return !existing && p.fromTier === 0 && p.toTier === 1;
    if (!existing || existing.blockType !== p.blockType) return false;
    if (p.kind === 'upgrade') return existing.tier === p.fromTier && p.toTier === p.fromTier + 1 && p.toTier <= MAX_TIER && existing.rotation === p.rotation;
    if (p.kind === 'remove') return existing.tier === p.fromTier && p.toTier === 0 && existing.rotation === p.rotation;
    return false;
  }
  // receiptLog 리플레이 대조: 빈 배치에서 순서대로 적용한 결과가 placements와
  // 정확히 같아야 하고, appliedReceiptIds는 로그 id의 정렬집합과 같아야 한다.
  function receiptLogReconciles(placements, appliedReceiptIds, receiptLog, ownerId) {
    if (!Array.isArray(receiptLog) || receiptLog.length > 10000) return false;
    if (appliedReceiptIds.length !== receiptLog.length) return false;
    const ids = new Set();
    const intentIds = new Set();
    let lastRevision = 0;
    const replay = new Map(); // plotId -> placement
    for (const r of receiptLog) {
      if (!exactKeys(r, RECEIPT_LOG_KEYS)) return false;
      if (typeof r.receiptId !== 'string' || !ID_RE.test(r.receiptId) || ids.has(r.receiptId)) return false;
      if (typeof r.intentId !== 'string' || !ID_RE.test(r.intentId) || intentIds.has(r.intentId)) return false;
      if (r.ownerId !== ownerId || r.adapterId !== ADAPTER_ID || r.adapterVersion !== ADAPTER_VERSION) return false;
      if (!isInt(r.externalRevision) || r.externalRevision <= lastRevision) return false; // 역행/중복 revision 금지
      lastRevision = r.externalRevision;
      ids.add(r.receiptId);
      intentIds.add(r.intentId);
      const plotDef = PLOT_BY_ID.get(r.plotId);
      const blkDef = BLOCK_BY_ID.get(r.blockType);
      if (!plotDef || !blkDef || !blkDef.districts.includes(plotDef.district)) return false;
      if (!ROTATIONS.includes(r.rotation)) return false;
      const cur = replay.get(r.plotId) || null;
      if (r.kind === 'place') {
        if (cur || r.fromTier !== 0 || r.toTier !== 1) return false;
        replay.set(r.plotId, { plotId: r.plotId, blockType: r.blockType, tier: 1, rotation: r.rotation });
      } else if (r.kind === 'upgrade') {
        if (!cur || cur.blockType !== r.blockType || cur.rotation !== r.rotation) return false;
        if (cur.tier !== r.fromTier || r.toTier !== r.fromTier + 1 || r.toTier > MAX_TIER) return false;
        cur.tier = r.toTier;
      } else if (r.kind === 'remove') {
        if (!cur || cur.blockType !== r.blockType || cur.rotation !== r.rotation) return false;
        if (cur.tier !== r.fromTier || r.toTier !== 0) return false;
        replay.delete(r.plotId);
      } else return false;
    }
    const sortedIds = [...ids].sort();
    for (let i = 0; i < sortedIds.length; i += 1) if (appliedReceiptIds[i] !== sortedIds[i]) return false;
    const replayed = [...replay.values()].sort((a, b) => (a.plotId < b.plotId ? -1 : 1));
    if (replayed.length !== placements.length) return false;
    for (let i = 0; i < replayed.length; i += 1) {
      const a = replayed[i]; const b = placements[i];
      if (a.plotId !== b.plotId || a.blockType !== b.blockType || a.tier !== b.tier || a.rotation !== b.rotation) return false;
    }
    return true;
  }
  function isValidState(s) {
    try {
      if (hasLedgerKey(s)) return false;
      if (!exactKeys(s, STATE_KEYS) || s.schema !== MODULE_ID || s.version !== VERSION) return false;
      if (typeof s.ownerId !== 'string' || !ID_RE.test(s.ownerId)) return false;
      if (!Array.isArray(s.placements) || s.placements.length > PLOTS.length) return false;
      let prev = '';
      for (const pl of s.placements) {
        if (!exactKeys(pl, PLACEMENT_KEYS)) return false;
        const plotDef = PLOT_BY_ID.get(pl.plotId);
        const blkDef = BLOCK_BY_ID.get(pl.blockType);
        if (!plotDef || !blkDef || !blkDef.districts.includes(plotDef.district)) return false;
        if (!isInt(pl.tier) || pl.tier < 1 || pl.tier > MAX_TIER) return false;
        if (!ROTATIONS.includes(pl.rotation)) return false;
        if (pl.plotId <= prev) return false; // 정렬+중복 금지
        prev = pl.plotId;
      }
      if (!Array.isArray(s.appliedReceiptIds) || s.appliedReceiptIds.length > 10000) return false;
      let prevR = '';
      for (const r of s.appliedReceiptIds) {
        if (typeof r !== 'string' || !ID_RE.test(r) || r <= prevR) return false;
        prevR = r;
      }
      if (!receiptLogReconciles(s.placements, s.appliedReceiptIds, s.receiptLog, s.ownerId)) return false;
      return validIntent(s.pendingIntent, s.placements, s.ownerId, s.receiptLog);
    } catch { return false; }
  }
  const guard = (s) => (isValidState(s) ? s : null);
  function clone(s) {
    return {
      schema: MODULE_ID, version: VERSION, ownerId: s.ownerId,
      placements: s.placements.map((p) => ({ ...p })),
      pendingIntent: s.pendingIntent ? { ...s.pendingIntent } : null,
      appliedReceiptIds: s.appliedReceiptIds.slice(),
      receiptLog: s.receiptLog.map((r) => ({ ...r })),
    };
  }
  const make = (s) => deepFreeze(clone(s));

  function createState(input = {}) {
    if (hasLedgerKey(input)) return fail(null, 'duplicate-ledger-forbidden');
    if (!exactKeys(input, ['ownerId'])) return fail(null, 'invalid-input');
    if (typeof input.ownerId !== 'string' || !ID_RE.test(input.ownerId)) return fail(null, 'invalid-owner-id');
    return succeed(make({ ownerId: input.ownerId, placements: [], pendingIntent: null, appliedReceiptIds: [], receiptLog: [] }));
  }
  function listPlots() { return deepFreeze(PLOTS.map((p) => ({ ...p }))); }
  function listBlockTypes() {
    return deepFreeze(BLOCK_TYPES.map((b) => ({ ...b, districts: b.districts.slice() })));
  }

  // 공통 계획 가드: state/pending/원장키/투영 검증
  function planGuard(state, input, allowedKeys) {
    if (!guard(state)) return { error: fail(null, 'invalid-state') };
    if (hasLedgerKey(input)) return { error: fail(state, 'duplicate-ledger-forbidden') };
    if (!subsetKeys(input, allowedKeys)) return { error: fail(state, 'invalid-input') };
    if (state.pendingIntent) return { error: fail(state, 'pending-intent-exists') };
    if (typeof input.intentId !== 'string' || !ID_RE.test(input.intentId)) return { error: fail(state, 'invalid-intent-id') };
    if (state.receiptLog.some((r) => r.intentId === input.intentId)) return { error: fail(state, 'duplicate-intent') };
    const completed = Object.hasOwn(input, 'completedStageIds') ? input.completedStageIds : [];
    if (!validStageProjection(completed)) return { error: fail(state, 'invalid-stage-projection') };
    return { completed };
  }
  function withIntent(state, intent) {
    const next = clone(state);
    next.pendingIntent = intent;
    return succeed(make(next), { intent: deepFreeze({ ...intent }) });
  }
  const intentBase = (state, intentId, kind, plotId, blockType, fromTier, toTier, rotation) => ({
    intentId, ownerId: state.ownerId, adapterId: ADAPTER_ID, adapterVersion: ADAPTER_VERSION,
    kind, plotId, blockType, fromTier, toTier, rotation,
    ledgerOwner: ADAPTER_ID, requiresExternalConfirm: true,
  });

  function planPlace(state, input) {
    const g = planGuard(state, input, ['intentId', 'plotId', 'blockType', 'rotation', 'completedStageIds']);
    if (g.error) return g.error;
    const plotDef = PLOT_BY_ID.get(input.plotId);
    if (!plotDef) return fail(state, 'unknown-plot');
    const blkDef = BLOCK_BY_ID.get(input.blockType);
    if (!blkDef) return fail(state, 'unknown-block-type');
    const rotation = Object.hasOwn(input, 'rotation') ? input.rotation : 0;
    if (!ROTATIONS.includes(rotation)) return fail(state, 'invalid-rotation');
    if (!blkDef.districts.includes(plotDef.district)) return fail(state, 'district-mismatch', { district: plotDef.district });
    if (state.placements.some((p) => p.plotId === plotDef.id)) return fail(state, 'plot-occupied');
    if (!stageSatisfied(blkDef.requiredStage, g.completed)) {
      return fail(state, 'external-stage-incomplete', { requiredStage: blkDef.requiredStage });
    }
    return withIntent(state, intentBase(state, input.intentId, 'place', plotDef.id, blkDef.id, 0, 1, rotation));
  }
  function planUpgrade(state, input) {
    const g = planGuard(state, input, ['intentId', 'plotId', 'completedStageIds']);
    if (g.error) return g.error;
    const existing = state.placements.find((p) => p.plotId === input.plotId) || null;
    if (!PLOT_BY_ID.has(input.plotId)) return fail(state, 'unknown-plot');
    if (!existing) return fail(state, 'plot-empty');
    if (existing.tier >= MAX_TIER) return fail(state, 'max-tier');
    const blkDef = BLOCK_BY_ID.get(existing.blockType);
    if (!stageSatisfied(blkDef.requiredStage, g.completed)) {
      return fail(state, 'external-stage-incomplete', { requiredStage: blkDef.requiredStage });
    }
    return withIntent(state, intentBase(state, input.intentId, 'upgrade', existing.plotId, existing.blockType, existing.tier, existing.tier + 1, existing.rotation));
  }
  function planRemove(state, input) {
    const g = planGuard(state, input, ['intentId', 'plotId']);
    if (g.error) return g.error;
    if (!PLOT_BY_ID.has(input.plotId)) return fail(state, 'unknown-plot');
    const existing = state.placements.find((p) => p.plotId === input.plotId) || null;
    if (!existing) return fail(state, 'plot-empty');
    // 환급 계산 없음: 환급/원장은 #732 소관(중복원장 금지)
    return withIntent(state, intentBase(state, input.intentId, 'remove', existing.plotId, existing.blockType, existing.tier, 0, existing.rotation));
  }

  const lastExternalRevision = (state) => (state.receiptLog.length
    ? state.receiptLog[state.receiptLog.length - 1].externalRevision : 0);
  // 영수증 전문 1건의 구조 검증(결합 검증은 confirmIntent에서). -> true|false
  function validReceiptShape(r) {
    return exactKeys(r, RECEIPT_KEYS)
      && typeof r.receiptId === 'string' && ID_RE.test(r.receiptId)
      && typeof r.intentId === 'string' && ID_RE.test(r.intentId)
      && typeof r.ownerId === 'string' && ID_RE.test(r.ownerId)
      && isInt(r.externalRevision) && r.externalRevision >= 1;
  }
  const receiptProjection = (r) => ({
    receiptId: r.receiptId, intentId: r.intentId, ownerId: r.ownerId,
    adapterId: r.adapterId, adapterVersion: r.adapterVersion,
    externalRevision: r.externalRevision, kind: r.kind, plotId: r.plotId,
    blockType: r.blockType, fromTier: r.fromTier, toTier: r.toTier, rotation: r.rotation,
  });
  const sameReceipt = (a, b) => RECEIPT_LOG_KEYS.every((k) => a[k] === b[k]);

  // 외부 원장 영수증 전문 목록과 로컬 receiptLog 대조(읽기 전용, 무변경).
  // ID 목록만으로는 증명이 되지 않으므로 externalReceiptIds는 거부한다.
  function reconcileReceipts(state, input) {
    if (!guard(state)) return fail(null, 'invalid-state');
    if (hasLedgerKey(input)) return fail(state, 'duplicate-ledger-forbidden');
    if (isPlain(input) && Object.hasOwn(input, 'externalReceiptIds')) {
      return fail(state, 'external-receipt-list-forbidden');
    }
    if (!exactKeys(input, ['externalReceipts'])) return fail(state, 'invalid-input');
    const list = input.externalReceipts;
    try {
      if (!Array.isArray(list) || list.length > 10000) return fail(state, 'invalid-external-receipts');
      if (Object.getPrototypeOf(list) !== Array.prototype || Object.keys(list).length !== list.length) {
        return fail(state, 'invalid-external-receipts');
      }
    } catch { return fail(state, 'invalid-external-receipts'); }
    const external = new Map();
    for (let i = 0; i < list.length; i += 1) {
      const d = Object.getOwnPropertyDescriptor(list, String(i));
      if (!d || !('value' in d)) return fail(state, 'invalid-external-receipts');
      const r = d.value;
      if (hasLedgerKey(r) || !validReceiptShape(r) || r.confirmed !== true) {
        return fail(state, 'invalid-external-receipts');
      }
      if (external.has(r.receiptId)) return fail(state, 'invalid-external-receipts');
      external.set(r.receiptId, receiptProjection(r));
    }
    const local = new Map(state.receiptLog.map((r) => [r.receiptId, r]));
    const missingLocally = [...external.keys()].filter((id) => !local.has(id)).sort();
    const unknownExternally = [...local.keys()].filter((id) => !external.has(id)).sort();
    const mismatched = [...local.keys()]
      .filter((id) => external.has(id) && !sameReceipt(local.get(id), external.get(id))).sort();
    const info = {
      matched: local.size - unknownExternally.length - mismatched.length,
      localCount: local.size, externalCount: external.size,
      missingLocally, unknownExternally, mismatched,
    };
    if (missingLocally.length || unknownExternally.length || mismatched.length) {
      return fail(state, 'receipt-reconciliation-mismatch', info);
    }
    return succeed(state, info);
  }

  // 외부 확정 영수증 전문으로만 확정(DOT 8063350493). 선택 인자 ID 목록 없음:
  // 영수증이 ownerId/intentId/adapterId/adapterVersion/externalRevision(단조)/
  // 의도 전문/confirmed를 전부 결합해야 하며, 재사용·중복 의도는 거부한다.
  function confirmIntent(state, input) {
    if (!guard(state)) return fail(null, 'invalid-state');
    if (hasLedgerKey(input)) return fail(state, 'duplicate-ledger-forbidden');
    if (isPlain(input) && Object.hasOwn(input, 'externalReceiptIds')) {
      return fail(state, 'external-receipt-list-forbidden');
    }
    if (!exactKeys(input, ['receipt'])) return fail(state, 'invalid-input');
    const r = input.receipt;
    if (hasLedgerKey(r)) return fail(state, 'duplicate-ledger-forbidden');
    if (!validReceiptShape(r) || r.confirmed !== true) return fail(state, 'invalid-receipt');
    const p = state.pendingIntent;
    if (!p) return fail(state, 'no-pending-intent');
    if (r.ownerId !== state.ownerId) return fail(state, 'receipt-owner-mismatch');
    if (r.intentId !== p.intentId) return fail(state, 'receipt-intent-mismatch');
    if (r.adapterId !== ADAPTER_ID || r.adapterVersion !== ADAPTER_VERSION) {
      return fail(state, 'receipt-adapter-mismatch');
    }
    if (r.externalRevision <= lastExternalRevision(state)) return fail(state, 'receipt-revision-stale');
    if (r.kind !== p.kind || r.plotId !== p.plotId || r.blockType !== p.blockType
      || r.fromTier !== p.fromTier || r.toTier !== p.toTier || r.rotation !== p.rotation) {
      return fail(state, 'receipt-mismatch');
    }
    if (state.appliedReceiptIds.includes(r.receiptId)) return fail(state, 'duplicate-receipt');
    const next = clone(state);
    if (p.kind === 'place') {
      next.placements.push({ plotId: p.plotId, blockType: p.blockType, tier: 1, rotation: p.rotation });
      next.placements.sort((a, b) => (a.plotId < b.plotId ? -1 : 1));
    } else if (p.kind === 'upgrade') {
      next.placements.find((x) => x.plotId === p.plotId).tier = p.toTier;
    } else {
      next.placements = next.placements.filter((x) => x.plotId !== p.plotId);
    }
    next.appliedReceiptIds.push(r.receiptId);
    next.appliedReceiptIds.sort();
    next.receiptLog.push(receiptProjection(r));
    next.pendingIntent = null;
    return succeed(make(next), { applied: deepFreeze({ ...p }), receiptId: r.receiptId, externalRevision: r.externalRevision });
  }
  function cancelIntent(state) {
    if (!guard(state)) return fail(null, 'invalid-state');
    if (!state.pendingIntent) return fail(state, 'no-pending-intent');
    const next = clone(state);
    const cancelled = deepFreeze({ ...state.pendingIntent });
    next.pendingIntent = null;
    return succeed(make(next), { cancelled });
  }

  function getSummary(state) {
    if (!guard(state)) return deepFreeze({ ok: false, reason: 'invalid-state' });
    const byType = {}; const byDistrict = {};
    for (const pl of state.placements) {
      byType[pl.blockType] = (byType[pl.blockType] || 0) + 1;
      const d = PLOT_BY_ID.get(pl.plotId).district;
      byDistrict[d] = (byDistrict[d] || 0) + 1;
    }
    let synergyScore = 0;
    const pairs = [];
    for (let i = 0; i < state.placements.length; i += 1) {
      for (let j = i + 1; j < state.placements.length; j += 1) {
        const a = state.placements[i]; const b = state.placements[j];
        const pa = PLOT_BY_ID.get(a.plotId); const pb = PLOT_BY_ID.get(b.plotId);
        if (Math.abs(pa.x - pb.x) + Math.abs(pa.y - pb.y) !== 1) continue;
        const key = [a.blockType, b.blockType].sort().join('|');
        const score = SYNERGY[key] || 0;
        if (score > 0) { synergyScore += score; pairs.push({ a: a.plotId, b: b.plotId, score }); }
      }
    }
    return deepFreeze({
      ok: true, placed: state.placements.length, emptyPlots: PLOTS.length - state.placements.length,
      byType, byDistrict, synergyScore, synergyPairs: pairs,
      hasPendingIntent: state.pendingIntent !== null,
      ownerId: state.ownerId, lastExternalRevision: lastExternalRevision(state),
      appliedReceiptCount: state.appliedReceiptIds.length,
      ledgerOwner: 'wall_defense_build_v1', ownsResourceLedger: false,
    });
  }
  function snapshotState(state) {
    if (!guard(state)) return deepFreeze({ ok: false, reason: 'invalid-state', snapshot: null });
    return deepFreeze({ ok: true, reason: null, snapshot: { kind: 'snapshot', ...clone(state) } });
  }
  function restoreState(snapshot) {
    try {
      if (hasLedgerKey(snapshot)) return fail(null, 'duplicate-ledger-forbidden');
      if (!exactKeys(snapshot, ['kind', ...STATE_KEYS]) || snapshot.kind !== 'snapshot') return fail(null, 'invalid-snapshot');
      const candidate = {
        schema: snapshot.schema, version: snapshot.version, ownerId: snapshot.ownerId,
        placements: snapshot.placements,
        pendingIntent: snapshot.pendingIntent, appliedReceiptIds: snapshot.appliedReceiptIds,
        receiptLog: snapshot.receiptLog,
      };
      if (!isValidState(candidate)) return fail(null, 'invalid-snapshot');
      return succeed(make(candidate));
    } catch { return fail(null, 'invalid-snapshot'); }
  }

  return Object.freeze({
    MODULE_ID, VERSION, BLOCK_META, ADAPTER_ID, ADAPTER_VERSION, RECEIPT_CONTRACT,
    EXTERNAL_STAGE_ORDER, ROTATIONS, MAX_TIER,
    PLOTS, BLOCK_TYPES, createState, listPlots, listBlockTypes,
    planPlace, planUpgrade, planRemove, confirmIntent, cancelIntent, reconcileReceipts,
    getSummary, snapshotState, restoreState,
  });
});
