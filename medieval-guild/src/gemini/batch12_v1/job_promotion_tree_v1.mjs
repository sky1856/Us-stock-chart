/**
 * Dark Salt — Batch 12
 * job_promotion_tree_v1.mjs (v1.1.0)
 *
 * 4직업 → 10갈래 고정 전직 트리 & 전직 변경권 리셋 정책 (순수 ESM · 의존성 0 · import 0)
 * - 전사(warrior): shield_knight(한손검+방패) · berserker(양손 대검/도끼) · lancer(창)
 * - 궁수(archer): ranger(단궁+화살통) · marksman(장궁/석궁)
 * - 마법사(mage): sage(완드+마법서) · archmage(지팡이/마법 대보주)
 * - 도적(rogue): assassin(쌍단검) · blood_claw(전투 손톱/쌍클로) · blademaster(양날 검/트윈블레이드)
 *
 * 후보(candidate) 계약 — 이 모듈은 아무것도 적용/검증하지 않는다:
 * - 모든 성공 반환은 applied:false · verified:false · requiresHostCas:true 이며
 *   hostCasCandidate 를 포함한다. 호스트가 자기 저장 상태와 CAS 비교
 *   (accountId/characterId/revision)하고, txId 를 정확히 한 번 소비하고,
 *   증거(퀘스트 영수증 / 변경권 아이템 / NPC 실거리)를 자기 원장에서
 *   검증·소비한 뒤에만 후보 state 를 커밋할 수 있다.
 * - 호출자가 넘긴 boolean(meetsQuestRequirement/hasChangeScroll/atVillageNpc)은
 *   더 이상 증거가 아니다. 해당 필드가 있으면 UNEXPECTED_FIELD 로 거부한다.
 * - 모든 전이는 hostContext 필수:
 *     promote : { accountId, characterId, expectedRevision, txId }
 *     advance : { accountId, characterId, expectedRevision, txId, questReceiptId, questId }
 *     change  : { accountId, characterId, expectedRevision, txId, scrollItemUid, npcId, distanceM }
 *   accountId/characterId 는 state 에 결속된 값과, expectedRevision 은
 *   state.revision 과 정확히 같아야 하고, txId 는 미소비여야 한다.
 *   distanceM 은 유한수이며 0 <= distanceM <= MAX_NPC_DISTANCE_M 이어야 한다.
 * - createCharacterClassState 도 accountId/characterId/baseClass 결속이 필수다.
 * - state 정합: tier0 은 branchId null · locked false · revision 0 · 소비 tx 0 인
 *   초기 상태만 허용한다. tier1 은 revision>=1 · 소비 tx>=1, tier2 는
 *   revision>=2 · 소비 tx>=2 를 요구하므로, 초기 상태에서 tier/locked/branch 만
 *   바꿔 만든 위조 state(revision0/tx0 tier1 등)는 어떤 전이로도 통과하지 못한다.
 *   tier1/2 의 branch 는 baseClass 소속이어야 하고, revision 은 소비 tx 수보다
 *   작을 수 없으며(전이마다 둘 다 +1, 호스트가 오래된 tx 를 가지치기하면
 *   revision 쪽이 더 커질 수만 있다), MAX_REVISION 상한을 지킨다.
 *   성공한 다음 state 는 JSON 직렬화 후 다시 검증(재로드) 가능한 범위 안에 있다.
 * - 입력/state/hostContext 는 own-data-descriptor 스냅샷으로만 읽는다.
 *   getter/Proxy/revoked Proxy/접근자/여분 필드는 예외를 전파하지 않고
 *   fail-closed 로 거부한다. v1.0.0 state(accountId 없음)는 거부되며,
 *   마이그레이션은 호스트 책임이다.
 */

export const MODULE_ID = 'job_promotion_tree_v1';
export const MODULE_VERSION = '1.1.0';
export const MAX_REVISION = 1_000_000_000;
export const MAX_CONSUMED_TX = 2048;
export const MAX_NPC_DISTANCE_M = 5;

export const BASE_CLASSES = Object.freeze(['warrior', 'archer', 'mage', 'rogue']);

export const PROMOTION_BRANCHES = Object.freeze({
  shield_knight: Object.freeze({ id: 'shield_knight', baseClass: 'warrior', nameKo: '방패기사', weaponLine: 'one_hand_sword_shield', tier: 1, finalTier: 2, finalNameKo: '성벽 수호기사' }),
  berserker: Object.freeze({ id: 'berserker', baseClass: 'warrior', nameKo: '광전사', weaponLine: 'greatsword_axe', tier: 1, finalTier: 2, finalNameKo: '혈풍의 파쇄자' }),
  lancer: Object.freeze({ id: 'lancer', baseClass: 'warrior', nameKo: '창기사', weaponLine: 'spear', tier: 1, finalTier: 2, finalNameKo: '철창의 선봉장' }),
  ranger: Object.freeze({ id: 'ranger', baseClass: 'archer', nameKo: '레인저', weaponLine: 'shortbow_quiver', tier: 1, finalTier: 2, finalNameKo: '바람추적 사냥꾼' }),
  marksman: Object.freeze({ id: 'marksman', baseClass: 'archer', nameKo: '명사수', weaponLine: 'longbow_crossbow', tier: 1, finalTier: 2, finalNameKo: '철시위 저격수' }),
  sage: Object.freeze({ id: 'sage', baseClass: 'mage', nameKo: '현자', weaponLine: 'wand_grimoire', tier: 1, finalTier: 2, finalNameKo: '비전 서고장' }),
  archmage: Object.freeze({ id: 'archmage', baseClass: 'mage', nameKo: '대마법사', weaponLine: 'staff_orb', tier: 1, finalTier: 2, finalNameKo: '별빛 대현자' }),
  assassin: Object.freeze({ id: 'assassin', baseClass: 'rogue', nameKo: '암살자', weaponLine: 'twin_dagger', tier: 1, finalTier: 2, finalNameKo: '그림자 송곳니' }),
  blood_claw: Object.freeze({ id: 'blood_claw', baseClass: 'rogue', nameKo: '혈조', weaponLine: 'battle_claw', tier: 1, finalTier: 2, finalNameKo: '붉은 발톱' }),
  blademaster: Object.freeze({ id: 'blademaster', baseClass: 'rogue', nameKo: '검무사', weaponLine: 'twinblade', tier: 1, finalTier: 2, finalNameKo: '쌍인 무희' }),
});

const FAIL = (error, detail = null) => Object.freeze({
  ok: false,
  error,
  detail,
  applied: false,
  verified: false,
  requiresHostCas: true,
});

function safeIsPlainObject(value) {
  try {
    if (value === null || typeof value !== 'object') return false;
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

/**
 * plain object 를 own data descriptor 로만 스냅샷한다.
 * - 정확히 allowedKeys 집합과 같은 own 문자열 키만 허용 (여분/누락 거부)
 * - symbol 키, 접근자(get/set), 비열거 필드 거부 (getter 를 절대 호출하지 않음)
 * - Proxy/revoked Proxy 트랩 예외는 PROXY_OR_TRAP_ERROR 로 fail-closed
 */
function snapshotExactObject(raw, allowedKeys) {
  try {
    if (!safeIsPlainObject(raw)) return { ok: false, error: 'INVALID_OBJECT' };
    const symbolKeys = Object.getOwnPropertySymbols(raw);
    if (symbolKeys.length > 0) return { ok: false, error: 'SYMBOL_FIELD_FORBIDDEN' };
    const names = Object.getOwnPropertyNames(raw);
    const allowed = new Set(allowedKeys);
    for (const name of names) {
      if (!allowed.has(name)) return { ok: false, error: 'UNEXPECTED_FIELD', detail: name };
    }
    const out = {};
    for (const key of allowedKeys) {
      const desc = Object.getOwnPropertyDescriptor(raw, key);
      if (!desc) return { ok: false, error: `MISSING_FIELD_${key}` };
      if ('get' in desc || 'set' in desc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN', detail: key };
      if (!desc.enumerable) return { ok: false, error: 'NON_ENUMERABLE_FIELD_FORBIDDEN', detail: key };
      out[key] = desc.value;
    }
    return { ok: true, value: out };
  } catch {
    return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
  }
}

function isStrictString(v, maxLen = 128) {
  return typeof v === 'string'
    && v.length > 0
    && v.length <= maxLen
    && v.trim() === v
    && !/[\u0000-\u001F\u007F]/.test(v);
}

function isStrictNonNegInt(v, max = MAX_REVISION) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= max;
}

function snapshotStringArray(arr, maxLen = MAX_CONSUMED_TX) {
  try {
    if (!Array.isArray(arr)) return { ok: false, error: 'INVALID_ARRAY' };
    if (Object.getPrototypeOf(arr) !== Array.prototype) return { ok: false, error: 'INVALID_ARRAY' };
    if (Object.getOwnPropertySymbols(arr).length > 0) return { ok: false, error: 'SYMBOL_FIELD_FORBIDDEN' };
    const lenDesc = Object.getOwnPropertyDescriptor(arr, 'length');
    if (!lenDesc || 'get' in lenDesc || 'set' in lenDesc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    const len = lenDesc.value;
    if (!isStrictNonNegInt(len, maxLen)) return { ok: false, error: 'ARRAY_LENGTH_INVALID' };
    // own 키가 length + 0..len-1 인덱스뿐인지 확인 (커스텀 프로퍼티/이터레이터 차단)
    const names = Object.getOwnPropertyNames(arr);
    if (names.length !== len + 1) return { ok: false, error: 'UNEXPECTED_ARRAY_FIELD' };
    const out = [];
    const seen = new Set();
    for (let i = 0; i < len; i++) {
      const desc = Object.getOwnPropertyDescriptor(arr, String(i));
      if (!desc) return { ok: false, error: 'SPARSE_ARRAY_FORBIDDEN' };
      if ('get' in desc || 'set' in desc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
      if (!desc.enumerable) return { ok: false, error: 'NON_ENUMERABLE_FIELD_FORBIDDEN' };
      if (!isStrictString(desc.value)) return { ok: false, error: 'INVALID_ARRAY_ELEMENT' };
      if (seen.has(desc.value)) return { ok: false, error: 'DUPLICATE_ARRAY_ELEMENT' };
      seen.add(desc.value);
      out.push(desc.value);
    }
    return { ok: true, value: out };
  } catch {
    return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
  }
}

function freezeState(s) {
  return Object.freeze({
    moduleId: MODULE_ID,
    version: MODULE_VERSION,
    accountId: s.accountId,
    characterId: s.characterId,
    baseClass: s.baseClass,
    branchId: s.branchId,
    promotionTier: s.promotionTier,
    locked: s.locked,
    revision: s.revision,
    consumedTxIds: Object.freeze([...s.consumedTxIds]),
  });
}

const STATE_KEYS = [
  'moduleId', 'version', 'accountId', 'characterId', 'baseClass',
  'branchId', 'promotionTier', 'locked', 'revision', 'consumedTxIds',
];

function validateState(raw) {
  const snap = snapshotExactObject(raw, STATE_KEYS);
  if (!snap.ok) return snap.error === 'INVALID_OBJECT' ? { ok: false, error: 'INVALID_STATE' } : snap;
  const s = snap.value;
  if (s.moduleId !== MODULE_ID) return { ok: false, error: 'INVALID_MODULE_ID' };
  if (s.version !== MODULE_VERSION) return { ok: false, error: 'INVALID_VERSION' };
  if (!isStrictString(s.accountId)) return { ok: false, error: 'INVALID_ACCOUNT_ID' };
  if (!isStrictString(s.characterId)) return { ok: false, error: 'INVALID_CHARACTER_ID' };
  if (!isStrictString(s.baseClass) || !BASE_CLASSES.includes(s.baseClass)) return { ok: false, error: 'INVALID_BASE_CLASS' };
  if (!isStrictNonNegInt(s.promotionTier, 2)) return { ok: false, error: 'INVALID_PROMOTION_TIER' };
  if (typeof s.locked !== 'boolean') return { ok: false, error: 'INVALID_LOCKED_FLAG' };
  if (!isStrictNonNegInt(s.revision, MAX_REVISION)) return { ok: false, error: 'INVALID_REVISION' };
  if (s.branchId !== null) {
    if (!isStrictString(s.branchId) || !Object.prototype.hasOwnProperty.call(PROMOTION_BRANCHES, s.branchId)) {
      return { ok: false, error: 'INVALID_BRANCH_ID' };
    }
    if (PROMOTION_BRANCHES[s.branchId].baseClass !== s.baseClass) {
      return { ok: false, error: 'BRANCH_CLASS_MISMATCH' };
    }
  }
  const tx = snapshotStringArray(s.consumedTxIds);
  if (!tx.ok) return tx;
  s.consumedTxIds = tx.value;

  // 전이 이력과 모순되는 state 는 위조로 보고 차단한다.
  if (s.revision < s.consumedTxIds.length) return { ok: false, error: 'REVISION_TX_LEDGER_MISMATCH' };
  if (s.promotionTier === 0) {
    if (s.branchId !== null || s.locked) return { ok: false, error: 'INCONSISTENT_TIER_0' };
    if (s.revision !== 0 || s.consumedTxIds.length !== 0) return { ok: false, error: 'INCONSISTENT_TIER_0' };
  } else {
    if (s.branchId === null || !s.locked) return { ok: false, error: 'INCONSISTENT_PROMOTED_STATE' };
    // tier1 도달에는 최소 1회, tier2 도달에는 최소 2회의 전이(revision+tx)가 필요하다.
    if (s.revision < s.promotionTier || s.consumedTxIds.length < s.promotionTier) {
      return { ok: false, error: 'INCONSISTENT_PROMOTED_STATE' };
    }
  }
  return { ok: true, state: s };
}

const HOST_CONTEXT_BASE_KEYS = ['accountId', 'characterId', 'expectedRevision', 'txId'];

/**
 * hostContext 를 스냅샷하고 state 결속(계정/캐릭터/revision/미소비 tx)을 검사한다.
 * 여기서 통과해도 증거가 검증된 것은 아니다 — 호스트 CAS/원장 검증이 남는다.
 */
function validateHostContext(rawInput, state, extraKeys) {
  const snap = snapshotExactObject(rawInput, ['hostContext', ...extraKeys.inputKeys]);
  if (!snap.ok) return snap;
  const ctxSnap = snapshotExactObject(snap.value.hostContext, [...HOST_CONTEXT_BASE_KEYS, ...extraKeys.contextKeys]);
  if (!ctxSnap.ok) {
    return ctxSnap.error === 'INVALID_OBJECT'
      ? { ok: false, error: 'INVALID_HOST_CONTEXT' }
      : ctxSnap;
  }
  const ctx = ctxSnap.value;
  if (!isStrictString(ctx.accountId)) return { ok: false, error: 'INVALID_ACCOUNT_ID' };
  if (!isStrictString(ctx.characterId)) return { ok: false, error: 'INVALID_CHARACTER_ID' };
  if (!isStrictNonNegInt(ctx.expectedRevision, MAX_REVISION)) return { ok: false, error: 'INVALID_EXPECTED_REVISION' };
  if (!isStrictString(ctx.txId)) return { ok: false, error: 'INVALID_TX_ID' };
  if (ctx.accountId !== state.accountId) return { ok: false, error: 'HOST_ACCOUNT_MISMATCH' };
  if (ctx.characterId !== state.characterId) return { ok: false, error: 'HOST_CHARACTER_MISMATCH' };
  if (ctx.expectedRevision !== state.revision) return { ok: false, error: 'EXPECTED_REVISION_MISMATCH' };
  if (state.consumedTxIds.includes(ctx.txId)) return { ok: false, error: 'DUPLICATE_TX_ID' };
  if (state.consumedTxIds.length >= MAX_CONSUMED_TX) return { ok: false, error: 'TX_LEDGER_FULL' };
  if (state.revision >= MAX_REVISION) return { ok: false, error: 'REVISION_EXHAUSTED' };
  return { ok: true, input: snap.value, context: ctx };
}

function candidateResult(state, event, hostCasCandidate, extra = {}) {
  return Object.freeze({
    ok: true,
    state: freezeState(state),
    event,
    ...extra,
    hostCasCandidate: Object.freeze({ moduleId: MODULE_ID, ...hostCasCandidate }),
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}

export function listBranchesForClass(baseClass) {
  try {
    if (!isStrictString(baseClass) || !BASE_CLASSES.includes(baseClass)) return FAIL('INVALID_BASE_CLASS');
    const branches = Object.values(PROMOTION_BRANCHES)
      .filter((b) => b.baseClass === baseClass)
      .map((b) => Object.freeze({ ...b }));
    return Object.freeze({ ok: true, baseClass, branches: Object.freeze(branches) });
  } catch {
    return FAIL('FAIL_CLOSED_EXCEPTION');
  }
}

export function createCharacterClassState(rawInput) {
  try {
    const snap = snapshotExactObject(rawInput, ['accountId', 'characterId', 'baseClass']);
    if (!snap.ok) return FAIL(snap.error === 'INVALID_OBJECT' ? 'INVALID_INPUT' : snap.error, snap.detail ?? null);
    const { accountId, characterId, baseClass } = snap.value;
    if (!isStrictString(accountId)) return FAIL('INVALID_ACCOUNT_ID');
    if (!isStrictString(characterId)) return FAIL('INVALID_CHARACTER_ID');
    if (!isStrictString(baseClass) || !BASE_CLASSES.includes(baseClass)) return FAIL('INVALID_BASE_CLASS');
    return candidateResult(
      {
        accountId,
        characterId,
        baseClass,
        branchId: null,
        promotionTier: 0,
        locked: false,
        revision: 0,
        consumedTxIds: [],
      },
      'CHARACTER_CLASS_CREATED',
      {
        kind: 'CREATE_CHARACTER_CLASS',
        accountId,
        characterId,
        baseClass,
        expectedRevision: null,
        nextRevision: 0,
        txId: null,
        fromTier: null,
        toTier: 0,
      },
    );
  } catch {
    return FAIL('FAIL_CLOSED_EXCEPTION');
  }
}

export function promoteCharacter(rawState, rawInput) {
  try {
    const vs = validateState(rawState);
    if (!vs.ok) return FAIL(vs.error, vs.detail ?? null);
    const vh = validateHostContext(rawInput, vs.state, { inputKeys: ['branchId'], contextKeys: [] });
    if (!vh.ok) return FAIL(vh.error, vh.detail ?? null);
    const { branchId } = vh.input;
    const ctx = vh.context;
    if (!isStrictString(branchId)) return FAIL('INVALID_BRANCH_ID');
    if (!Object.prototype.hasOwnProperty.call(PROMOTION_BRANCHES, branchId)) return FAIL('UNKNOWN_BRANCH_ID', branchId);

    const s = vs.state;
    const branch = PROMOTION_BRANCHES[branchId];
    if (branch.baseClass !== s.baseClass) return FAIL('BRANCH_CLASS_MISMATCH', `${s.baseClass}->${branch.id}`);
    if (s.promotionTier !== 0 || s.locked) return FAIL('ALREADY_PROMOTED_USE_CHANGE_SCROLL');

    return candidateResult(
      {
        accountId: s.accountId,
        characterId: s.characterId,
        baseClass: s.baseClass,
        branchId: branch.id,
        promotionTier: 1,
        locked: true,
        revision: s.revision + 1,
        consumedTxIds: [...s.consumedTxIds, ctx.txId],
      },
      'PROMOTED_TIER_1',
      {
        kind: 'PROMOTE_CHARACTER',
        accountId: ctx.accountId,
        characterId: ctx.characterId,
        expectedRevision: ctx.expectedRevision,
        nextRevision: s.revision + 1,
        txId: ctx.txId,
        baseClass: s.baseClass,
        branchId: branch.id,
        fromTier: 0,
        toTier: 1,
      },
      { weaponLine: branch.weaponLine },
    );
  } catch {
    return FAIL('FAIL_CLOSED_EXCEPTION');
  }
}

export function advanceFinalPromotion(rawState, rawInput) {
  try {
    const vs = validateState(rawState);
    if (!vs.ok) return FAIL(vs.error, vs.detail ?? null);
    const vh = validateHostContext(rawInput, vs.state, {
      inputKeys: [],
      contextKeys: ['questReceiptId', 'questId'],
    });
    if (!vh.ok) return FAIL(vh.error, vh.detail ?? null);
    const ctx = vh.context;
    if (!isStrictString(ctx.questReceiptId)) return FAIL('INVALID_QUEST_RECEIPT_ID');
    if (!isStrictString(ctx.questId)) return FAIL('INVALID_QUEST_ID');

    const s = vs.state;
    if (s.promotionTier !== 1 || !s.branchId) return FAIL('INVALID_CURRENT_TIER', s.promotionTier);

    const branch = PROMOTION_BRANCHES[s.branchId];
    return candidateResult(
      {
        accountId: s.accountId,
        characterId: s.characterId,
        baseClass: s.baseClass,
        branchId: s.branchId,
        promotionTier: branch.finalTier,
        locked: true,
        revision: s.revision + 1,
        consumedTxIds: [...s.consumedTxIds, ctx.txId],
      },
      'PROMOTED_FINAL_TIER',
      {
        kind: 'ADVANCE_FINAL_PROMOTION',
        accountId: ctx.accountId,
        characterId: ctx.characterId,
        expectedRevision: ctx.expectedRevision,
        nextRevision: s.revision + 1,
        txId: ctx.txId,
        baseClass: s.baseClass,
        branchId: s.branchId,
        fromTier: 1,
        toTier: branch.finalTier,
        questReceiptId: ctx.questReceiptId,
        questId: ctx.questId,
      },
      { finalNameKo: branch.finalNameKo },
    );
  } catch {
    return FAIL('FAIL_CLOSED_EXCEPTION');
  }
}

export function changePromotionWithScroll(rawState, rawInput) {
  try {
    const vs = validateState(rawState);
    if (!vs.ok) return FAIL(vs.error, vs.detail ?? null);
    const vh = validateHostContext(rawInput, vs.state, {
      inputKeys: ['targetBranchId'],
      contextKeys: ['scrollItemUid', 'npcId', 'distanceM'],
    });
    if (!vh.ok) return FAIL(vh.error, vh.detail ?? null);
    const { targetBranchId } = vh.input;
    const ctx = vh.context;
    if (!isStrictString(targetBranchId)) return FAIL('INVALID_BRANCH_ID');
    if (!isStrictString(ctx.scrollItemUid)) return FAIL('INVALID_SCROLL_ITEM_UID');
    if (!isStrictString(ctx.npcId)) return FAIL('INVALID_NPC_ID');
    if (typeof ctx.distanceM !== 'number' || !Number.isFinite(ctx.distanceM) || ctx.distanceM < 0) {
      return FAIL('INVALID_NPC_DISTANCE');
    }
    if (ctx.distanceM > MAX_NPC_DISTANCE_M) return FAIL('NPC_DISTANCE_TOO_FAR');
    if (!Object.prototype.hasOwnProperty.call(PROMOTION_BRANCHES, targetBranchId)) return FAIL('UNKNOWN_BRANCH_ID');

    const s = vs.state;
    const target = PROMOTION_BRANCHES[targetBranchId];
    if (s.promotionTier < 1 || !s.branchId) return FAIL('NOT_YET_PROMOTED');
    if (target.baseClass !== s.baseClass) return FAIL('BRANCH_CLASS_MISMATCH');
    if (target.id === s.branchId) return FAIL('SAME_BRANCH_NO_CHANGE');

    const distanceM = ctx.distanceM === 0 ? 0 : ctx.distanceM;
    return candidateResult(
      {
        accountId: s.accountId,
        characterId: s.characterId,
        baseClass: s.baseClass,
        branchId: target.id,
        promotionTier: 1,
        locked: true,
        revision: s.revision + 1,
        consumedTxIds: [...s.consumedTxIds, ctx.txId],
      },
      'PROMOTION_CHANGED',
      {
        kind: 'CHANGE_PROMOTION_WITH_SCROLL',
        accountId: ctx.accountId,
        characterId: ctx.characterId,
        expectedRevision: ctx.expectedRevision,
        nextRevision: s.revision + 1,
        txId: ctx.txId,
        baseClass: s.baseClass,
        previousBranchId: s.branchId,
        targetBranchId: target.id,
        fromTier: s.promotionTier,
        toTier: 1,
        scrollItemUid: ctx.scrollItemUid,
        npcId: ctx.npcId,
        distanceM,
      },
      {
        previousBranchId: s.branchId,
        resetPolicy: Object.freeze({
          resetBranchSkills: true,
          resetStatAllocation: true,
          preserveSharedAuras: true,
          refundSkillPoints: true,
          preserveTier: false,
        }),
      },
    );
  } catch {
    return FAIL('FAIL_CLOSED_EXCEPTION');
  }
}
