/**
 * Dark Salt — Batch 12
 * job_promotion_tree_v1.mjs (v1.3.0)
 *
 * 4직업 → 10갈래 고정 전직 트리 & 전직 변경권 리셋 정책 (순수 ESM · 의존성 0 · import 0)
 * - 전사(warrior): shield_knight(한손검+방패) · berserker(양손 대검/도끼) · lancer(창)
 * - 궁수(archer): ranger(단궁+화살통) · marksman(장궁/석궁)
 * - 마법사(mage): sage(완드+마법서) · archmage(지팡이/마법 대보주)
 * - 도적(rogue): assassin(쌍단검) · blood_claw(전투 손톱/쌍클로) · blademaster(양날 검/트윈블레이드)
 *
 * 후보(candidate) 계약 — 이 모듈은 아무것도 적용/검증하지 않는다:
 * - 모든 성공 반환은 applied:false · verified:false · requiresHostCas:true 이며
 *   hostCasCandidate 를 포함한다. 증거가 하나라도 부족하거나 서로 어긋나면
 *   후보조차 만들지 않는다(fail-closed). 호스트는 자기 저장 원본과 CAS 비교
 *   (accountId/characterId/revision/history)하고, txId·퀘스트 영수증·변경권을
 *   자기 원장에서 정확히 한 번 소비한 뒤에만 후보 state 를 커밋할 수 있다.
 * - hostContext 는 클라이언트 주장이 아니라 호스트가 자기 저장 원본에서
 *   구성해야 한다. 특히 hostHistory 를 클라이언트가 보낸 state.history 로
 *   그대로 복사하면 안 된다. 이 모듈은 제출된 증거들의 내부 결속을 검사할
 *   뿐, 그 출처의 진위를 스스로 증명하지 못하므로 verified 는 항상 false 다.
 *
 * v1.2.0 증거 결속 (닷 반례 대응):
 * - 정본 퀘스트: tier1 전직은 promotion_<branchId>, 최종 전직은
 *   final_<branchId> 만 허용한다. 예: lancer 최종 전직에 final_archmage 를
 *   내면 QUEST_ID_BRANCH_MISMATCH 로 거부한다. ctx.questId 와
 *   questReceipt.questId 가 둘 다 정본과 같아야 한다.
 * - 퀘스트 영수증 questReceipt 는 { receiptId, questId, accountId,
 *   characterId, baseClass, branchId, fromTier, toTier, issuedRevision,
 *   consumed } 정확히 이 필드만 허용한다. receiptId 는 ctx.questReceiptId 와,
 *   소유 account/character/baseClass/branch/fromTier/toTier 는 현재 전이와,
 *   issuedRevision 은 현재 revision 과 같아야 하고 consumed 는 false 여야
 *   한다. receiptId 가 state.consumedReceiptIds 나 history 에 이미 있으면
 *   재사용으로 거부한다.
 * - 변경권 scrollEvidence 는 { scrollItemUid, itemId, accountId,
 *   characterId, baseClass, fromBranchId, targetBranchId, fromTier, toTier,
 *   consumed, observedRevision } 정확히 이 필드만 허용한다. itemId 는
 *   정본 promotion_change_scroll, 소유자·출발/목표 branch·tier·현재
 *   revision 이 모두 현재 전이와 같고 consumed 는 false 여야 한다.
 *   scrollItemUid 가 state.consumedScrollItemUids 나 history 에 이미 있으면
 *   재사용으로 거부한다.
 * - NPC/거리 증거 npcEvidence 는 { npcId, accountId, characterId, baseClass,
 *   fromBranchId, targetBranchId, fromTier, toTier, distanceM,
 *   observedRevision } 정확히 이 필드만 허용하며 모든 전이에 필수다.
 *   npcId 는 baseClass 정본 NPC(PROMOTION_NPC_IDS), distanceM 은 유한수
 *   0..MAX_NPC_DISTANCE_M, 소유자·branch·tier·observedRevision 은 현재
 *   전이/revision 과 같아야 하고 ctx.npcId/distanceM 과도 일치해야 한다.
 * - 원본 이력 재도출: state 는 consumedTxIds·consumedReceiptIds·
 *   consumedScrollItemUids·history 를 함께 가진다. history 각 레코드는
 *   { revision, txId, kind, accountId, characterId, fromBranchId,
 *   toBranchId, fromTier, toTier, questId, questReceiptId, scrollItemUid,
 *   npcId, distanceM } 이며, 모듈이 처음(tier0)부터 순서대로 재생해
 *   현재 branch/tier/revision 과 세 소비 원장을 재도출한다. revision 은
 *   history 길이와 정확히 같아야 하고(임의 revision7 거부), 원장은
 *   history 에서 도출한 값과 순서까지 같아야 하며, 각 레코드의 퀘스트/
 *   변경권/NPC 증거도 정본과 맞아야 한다. branch 만 바꾼 state 는
 *   재도출 결과와 어긋나 거부된다.
 * - hostContext 는 base { accountId, characterId, expectedRevision, txId }
 *   에 더해 { hostRevision, hostBranchId, hostPromotionTier, hostHistory }
 *   를 필수로 가진다. hostHistory 를 같은 방식으로 재도출한 branch/tier 가
 *   hostBranchId/hostPromotionTier 및 state 와 같아야 하고, hostHistory 는
 *   state.history 와 레코드 단위로 같아야 하며, hostRevision 과
 *   expectedRevision 은 state.revision(= history 길이)과 같아야 한다.
 *   txId 는 미소비여야 하고 영수증/변경권 UID 와도 겹칠 수 없다.
 * - 전이별 hostContext 추가 필드:
 *     promote : { questId, questReceiptId, questReceipt, npcId, distanceM, npcEvidence }
 *     advance : { questId, questReceiptId, questReceipt, npcId, distanceM, npcEvidence }
 *     change  : { scrollItemUid, scrollEvidence, npcId, distanceM, npcEvidence }
 *   호출자 boolean(meetsQuestRequirement/hasChangeScroll/atVillageNpc 등)은
 *   증거가 아니며, 여분 필드는 UNEXPECTED_FIELD 로 거부한다.
 * - createCharacterClassState 도 accountId/characterId/baseClass 결속이
 *   필수이며 revision0·빈 history·빈 소비 원장인 tier0 후보만 만든다.
 * v1.3.0 호스트 경계 직업 매핑 (닷 8124306156 P1-1):
 * - 정본(호스트) 직업 id 는 warrior/ranger/mage/rogue 이고, 이 모듈 내부
 *   직업 id 는 warrior/archer/mage/rogue 다. ranger↔archer 가 유일한
 *   차이이며 나머지 3직업은 동일하다. 매핑 정본은 이 파일의
 *   HOST_CLASS_TO_MODULE_CLASS / MODULE_CLASS_TO_HOST_CLASS 단 하나뿐이고
 *   batch12 전 모듈(카탈로그·스킬책·상점/드랍·창고)이 여기서 import 한다.
 * - 경계 입력(create/listBranchesForClass/증거 baseClass)은 호스트형
 *   'ranger' 와 모듈형 'archer' 를 모두 받아 내부형으로 정규화하고,
 *   반환은 baseClass(모듈형)와 hostBaseClass(호스트형)를 함께 실어
 *   호스트가 별도 변환표 없이 왕복할 수 있게 한다. state 내부 저장형은
 *   모듈형(archer)이며, 갈래 id 'ranger'/'marksman' 은 그대로다.
 * - 입력/state/hostContext/증거/history 는 own-data-descriptor 스냅샷으로만
 *   읽는다. getter/Proxy/revoked Proxy/접근자/여분·누락 필드는 예외를
 *   전파하지 않고 fail-closed 로 거부한다. v1.1.0 이하 state 는 거부되며
 *   마이그레이션은 호스트 책임이다. 성공한 다음 state 는 JSON 직렬화 후
 *   다시 검증(재로드) 가능한 범위 안에 있다.
 * v1.5.0 변경권 스택 외부 전이 계보 (닷 8133324532 조건부 HOLD):
 * - 같은 UID 스택은 전직 소비 사이 NPC 매도·창고 입출고·구매 같은
 *   정당한 외부 변화로 보유량이 바뀔 수 있다. 직전 전직 잔량과 현재
 *   보유량이 다르면 scrollEvidence.externalTransitions 에 호스트 재고
 *   원장의 전이 영수증 체인이 필수다. 각 영수증은 { receiptId, kind,
 *   accountId, characterId, itemUid, itemId, qtyBefore, qtyAfter,
 *   deltaQty } 정확히 이 필드만 허용하고, kind 부호(npc_sale/
 *   stash_deposit 감소, shop_purchase/stash_withdraw/drop_grant 증가)와
 *   deltaQty, 체인 연속성(직전 잔량 → … → 현재 보유량)이 모두 맞아야
 *   한다. 영수증 없는 증가/감소, 체인 공백, 부호 불일치, 순변화 0 인
 *   우회 체인, 영수증 재사용은 거부한다. 잔량 0 으로 종단 소비된 UID 는
 *   구매 영수증을 붙여도 되살릴 수 없다(새 UID 필요).
 * - 사용한 계보 영수증은 history 레코드 scrollExternalTransitions 에
 *   그대로 기록돼 재로드 재도출에서도 같은 체인 검증을 받으며,
 *   hostCasCandidate.scrollExternalTransitionReceiptIds 로 호스트가
 *   자기 원장에서 각 영수증을 정확히 한 번 대조·소비해야 한다.
 *   영수증 자체의 진위는 여전히 호스트 CAS 몫이라 verified 는 false 다.
 * v1.6.0 완전 매도 종단·창고 0 경계·원장 revision 결속 (닷 8134072611 P1):
 * - npc_sale 로 보유량이 0 이 되면 그 UID 는 종단 소비다. 같은 UID 로
 *   shop_purchase/drop_grant/stash_withdraw 어떤 증가 영수증을 붙여도
 *   SCROLL_UID_TERMINALLY_SOLD 로 거부하며, 새 구매는 신규 UID 가 필수다.
 * - stash_deposit 로 캐릭터 보유량만 0 이 된 경우는 종단이 아니다.
 *   단 0 에서의 증가는 직전 stash_deposit 에 이은 stash_withdraw
 *   (실제 창고 영수증)만 허용하고, 구매/드랍으로 0 을 건너뛰는 부활은
 *   SCROLL_UID_ZERO_RESURRECTION_FORBIDDEN 으로 거부한다. 영수증이
 *   없으면 보유량 변화 자체가 SCROLL_QTY_LINEAGE_REQUIRED 로 거부된다.
 * - 동일 수량 왕복(예: 잔2 → npc_sale 1 → shop_purchase 2)도 정상
 *   전이로 허용하되, 반드시 영수증 체인으로 선언해야 한다. 이를 위해
 *   각 외부 전이 영수증은 해당 UID 스택 원장 revision 구간
 *   { ledgerRevisionBefore, ledgerRevisionAfter } 를 함께 싣고,
 *   scrollEvidence.externalLedgerRevision 과 hostContext.
 *   hostScrollLedgerRevision(호스트가 자기 원장에서 읽은, 해당
 *   account/character/itemUid 스택의 최신 revision — 전역 revision 이
 *   아니라 스택별 revision 이며 그 스택의 외부 전이마다 전진한다)
 *   이 서로 같아야 하며, 체인은 직전 전직 기록의
 *   scrollExternalLedgerRevision 에서 최신 revision 까지 끊김 없이
 *   이어져야 한다. 전이가 없으면 빈 체인 + revision 불변이어야 하므로,
 *   왕복 전이를 영수증 생략으로 숨기면 최신 revision 과 어긋나
 *   SCROLL_LEDGER_REVISION_MISMATCH 로 거부된다. 구형(v1.5.0 이하)
 *   증거 형태는 더 이상 받지 않는다. v1.5.0/v1.4.0/v1.3.0 state/history
 *   는 검증 후 v1.6.0 으로 올려 수용하되, 완전 매도 후 부활 체인이 든
 *   이력은 재도출에서 거부된다.
 * - 실제 host 권위 원장/CAS 는 여전히 별도이며 applied/verified 는
 *   false 다. 호스트는 hostCasCandidate 의 prior/latest ledger revision
 *   과 영수증 id 목록을 자기 원장에서 정확히 한 번 대조·소비해야 한다.
 */

export const MODULE_ID = 'job_promotion_tree_v1';
export const MODULE_VERSION = '1.6.0';
export const MAX_REVISION = 1_000_000_000;
export const MAX_CONSUMED_TX = 2048;
export const MAX_HISTORY = 2048;
export const MAX_NPC_DISTANCE_M = 5;
export const CHANGE_SCROLL_ITEM_ID = 'promotion_change_scroll';
export const MAX_SCROLL_EXTERNAL_TRANSITIONS = 64;
/** 변경권 스택 외부 전이 종류와 보유량 변화 부호 정본 (v1.5.0). */
export const SCROLL_EXTERNAL_TRANSITION_SIGNS = Object.freeze({
  npc_sale: -1,
  stash_deposit: -1,
  shop_purchase: 1,
  stash_withdraw: 1,
  drop_grant: 1,
});

export const BASE_CLASSES = Object.freeze(['warrior', 'archer', 'mage', 'rogue']);

/**
 * 호스트 경계 단일 매핑 정본 (v1.3.0).
 * 호스트 정본 직업 id: warrior · ranger · mage · rogue.
 * 모듈 내부 직업 id:   warrior · archer · mage · rogue.
 * ranger↔archer 만 다르고 나머지 3직업은 항등이다. 다른 batch12 모듈은
 * 자체 변환표를 만들지 말고 이 표/함수만 import 해서 쓴다.
 */
export const HOST_BASE_CLASSES = Object.freeze(['warrior', 'ranger', 'mage', 'rogue']);
export const HOST_CLASS_TO_MODULE_CLASS = Object.freeze({
  warrior: 'warrior',
  ranger: 'archer',
  mage: 'mage',
  rogue: 'rogue',
});
export const MODULE_CLASS_TO_HOST_CLASS = Object.freeze({
  warrior: 'warrior',
  archer: 'ranger',
  mage: 'mage',
  rogue: 'rogue',
});
export const CLASS_ID_MAPPING = Object.freeze({
  hostBaseClasses: HOST_BASE_CLASSES,
  moduleBaseClasses: BASE_CLASSES,
  hostToModule: HOST_CLASS_TO_MODULE_CLASS,
  moduleToHost: MODULE_CLASS_TO_HOST_CLASS,
  differingPair: Object.freeze({ hostClassId: 'ranger', moduleClassId: 'archer' }),
});

/**
 * 경계 입력 직업 id 정규화: 호스트형(ranger)과 모듈형(archer)을 모두
 * 받아 모듈형으로 돌려준다. 어느 쪽도 아니면 null (fail-closed).
 * 문자열 강제변환은 하지 않는다.
 */
export function normalizeModuleClassId(classId) {
  try {
    if (typeof classId !== 'string') return null;
    if (Object.prototype.hasOwnProperty.call(HOST_CLASS_TO_MODULE_CLASS, classId)) {
      return HOST_CLASS_TO_MODULE_CLASS[classId];
    }
    if (Object.prototype.hasOwnProperty.call(MODULE_CLASS_TO_HOST_CLASS, classId)) {
      return classId;
    }
    return null;
  } catch {
    return null;
  }
}

/** 모듈형/호스트형 어느 쪽이든 받아 호스트형으로 돌려준다. 아니면 null. */
export function normalizeHostClassId(classId) {
  const moduleClassId = normalizeModuleClassId(classId);
  return moduleClassId === null ? null : MODULE_CLASS_TO_HOST_CLASS[moduleClassId];
}

export const PROMOTION_NPC_IDS = Object.freeze({
  warrior: 'npc_promotion_warrior',
  archer: 'npc_promotion_archer',
  mage: 'npc_promotion_mage',
  rogue: 'npc_promotion_rogue',
});

/** 호스트형 직업 id 로 조회하는 전직 NPC 정본 (ranger → 궁수 NPC). */
export const HOST_PROMOTION_NPC_IDS = Object.freeze({
  warrior: PROMOTION_NPC_IDS.warrior,
  ranger: PROMOTION_NPC_IDS.archer,
  mage: PROMOTION_NPC_IDS.mage,
  rogue: PROMOTION_NPC_IDS.rogue,
});

export const PROMOTION_QUEST_IDS = Object.freeze({
  shield_knight: 'promotion_shield_knight',
  berserker: 'promotion_berserker',
  lancer: 'promotion_lancer',
  ranger: 'promotion_ranger',
  marksman: 'promotion_marksman',
  sage: 'promotion_sage',
  archmage: 'promotion_archmage',
  assassin: 'promotion_assassin',
  blood_claw: 'promotion_blood_claw',
  blademaster: 'promotion_blademaster',
});

export const FINAL_PROMOTION_QUEST_IDS = Object.freeze({
  shield_knight: 'final_shield_knight',
  berserker: 'final_berserker',
  lancer: 'final_lancer',
  ranger: 'final_ranger',
  marksman: 'final_marksman',
  sage: 'final_sage',
  archmage: 'final_archmage',
  assassin: 'final_assassin',
  blood_claw: 'final_blood_claw',
  blademaster: 'final_blademaster',
});

export const PROMOTION_BRANCHES = Object.freeze({
  shield_knight: Object.freeze({ id: 'shield_knight', baseClass: 'warrior', hostBaseClass: 'warrior', nameKo: '방패기사', weaponLine: 'one_hand_sword_shield', tier: 1, finalTier: 2, finalNameKo: '성벽 수호기사', promotionQuestId: PROMOTION_QUEST_IDS.shield_knight, finalQuestId: FINAL_PROMOTION_QUEST_IDS.shield_knight, npcId: PROMOTION_NPC_IDS.warrior }),
  berserker: Object.freeze({ id: 'berserker', baseClass: 'warrior', hostBaseClass: 'warrior', nameKo: '광전사', weaponLine: 'greatsword_axe', tier: 1, finalTier: 2, finalNameKo: '혈풍의 파쇄자', promotionQuestId: PROMOTION_QUEST_IDS.berserker, finalQuestId: FINAL_PROMOTION_QUEST_IDS.berserker, npcId: PROMOTION_NPC_IDS.warrior }),
  lancer: Object.freeze({ id: 'lancer', baseClass: 'warrior', hostBaseClass: 'warrior', nameKo: '창기사', weaponLine: 'spear', tier: 1, finalTier: 2, finalNameKo: '철창의 선봉장', promotionQuestId: PROMOTION_QUEST_IDS.lancer, finalQuestId: FINAL_PROMOTION_QUEST_IDS.lancer, npcId: PROMOTION_NPC_IDS.warrior }),
  ranger: Object.freeze({ id: 'ranger', baseClass: 'archer', hostBaseClass: 'ranger', nameKo: '레인저', weaponLine: 'shortbow_quiver', tier: 1, finalTier: 2, finalNameKo: '바람추적 사냥꾼', promotionQuestId: PROMOTION_QUEST_IDS.ranger, finalQuestId: FINAL_PROMOTION_QUEST_IDS.ranger, npcId: PROMOTION_NPC_IDS.archer }),
  marksman: Object.freeze({ id: 'marksman', baseClass: 'archer', hostBaseClass: 'ranger', nameKo: '명사수', weaponLine: 'longbow_crossbow', tier: 1, finalTier: 2, finalNameKo: '철시위 저격수', promotionQuestId: PROMOTION_QUEST_IDS.marksman, finalQuestId: FINAL_PROMOTION_QUEST_IDS.marksman, npcId: PROMOTION_NPC_IDS.archer }),
  sage: Object.freeze({ id: 'sage', baseClass: 'mage', hostBaseClass: 'mage', nameKo: '현자', weaponLine: 'wand_grimoire', tier: 1, finalTier: 2, finalNameKo: '비전 서고장', promotionQuestId: PROMOTION_QUEST_IDS.sage, finalQuestId: FINAL_PROMOTION_QUEST_IDS.sage, npcId: PROMOTION_NPC_IDS.mage }),
  archmage: Object.freeze({ id: 'archmage', baseClass: 'mage', hostBaseClass: 'mage', nameKo: '대마법사', weaponLine: 'staff_orb', tier: 1, finalTier: 2, finalNameKo: '별빛 대현자', promotionQuestId: PROMOTION_QUEST_IDS.archmage, finalQuestId: FINAL_PROMOTION_QUEST_IDS.archmage, npcId: PROMOTION_NPC_IDS.mage }),
  assassin: Object.freeze({ id: 'assassin', baseClass: 'rogue', hostBaseClass: 'rogue', nameKo: '암살자', weaponLine: 'twin_dagger', tier: 1, finalTier: 2, finalNameKo: '그림자 송곳니', promotionQuestId: PROMOTION_QUEST_IDS.assassin, finalQuestId: FINAL_PROMOTION_QUEST_IDS.assassin, npcId: PROMOTION_NPC_IDS.rogue }),
  blood_claw: Object.freeze({ id: 'blood_claw', baseClass: 'rogue', hostBaseClass: 'rogue', nameKo: '혈조', weaponLine: 'battle_claw', tier: 1, finalTier: 2, finalNameKo: '붉은 발톱', promotionQuestId: PROMOTION_QUEST_IDS.blood_claw, finalQuestId: FINAL_PROMOTION_QUEST_IDS.blood_claw, npcId: PROMOTION_NPC_IDS.rogue }),
  blademaster: Object.freeze({ id: 'blademaster', baseClass: 'rogue', hostBaseClass: 'rogue', nameKo: '검무사', weaponLine: 'twinblade', tier: 1, finalTier: 2, finalNameKo: '쌍인 무희', promotionQuestId: PROMOTION_QUEST_IDS.blademaster, finalQuestId: FINAL_PROMOTION_QUEST_IDS.blademaster, npcId: PROMOTION_NPC_IDS.rogue }),
});

const FAIL = (error, detail = null) => Object.freeze({
  ok: false,
  error,
  detail,
  applied: false,
  verified: false,
  requiresHostCas: true,
});

/**
 * 호스트→모듈 직업 변환 (경계 단일 매핑). 호스트형/모듈형 모두 받아
 * 양쪽 표기를 함께 돌려준다. 미지 직업은 fail-closed.
 */
export function toModuleClassId(classId) {
  const moduleClassId = normalizeModuleClassId(classId);
  if (moduleClassId === null) return FAIL('INVALID_BASE_CLASS');
  return Object.freeze({
    ok: true,
    hostClassId: MODULE_CLASS_TO_HOST_CLASS[moduleClassId],
    moduleClassId,
    hostBaseClass: MODULE_CLASS_TO_HOST_CLASS[moduleClassId],
    moduleBaseClass: moduleClassId,
    baseClass: moduleClassId,
  });
}

/** 모듈→호스트 직업 변환 (경계 단일 매핑). 미지 직업은 fail-closed. */
export function toHostClassId(classId) {
  const moduleClassId = normalizeModuleClassId(classId);
  if (moduleClassId === null) return FAIL('INVALID_BASE_CLASS');
  return Object.freeze({
    ok: true,
    hostClassId: MODULE_CLASS_TO_HOST_CLASS[moduleClassId],
    moduleClassId,
    hostBaseClass: MODULE_CLASS_TO_HOST_CLASS[moduleClassId],
    moduleBaseClass: moduleClassId,
    baseClass: moduleClassId,
  });
}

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

function isValidDistance(v) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= MAX_NPC_DISTANCE_M;
}

function normalizeDistance(v) {
  return v === 0 ? 0 : v;
}

function isKnownBranch(v) {
  return isStrictString(v)
    && Object.prototype.hasOwnProperty.call(PROMOTION_BRANCHES, v);
}

/** 배열 껍데기를 descriptor 로 검사하고 원소 descriptor 값 목록을 돌려준다. */
function snapshotArrayValues(arr, maxLen) {
  try {
    if (!Array.isArray(arr)) return { ok: false, error: 'INVALID_ARRAY' };
    if (Object.getPrototypeOf(arr) !== Array.prototype) return { ok: false, error: 'INVALID_ARRAY' };
    if (Object.getOwnPropertySymbols(arr).length > 0) return { ok: false, error: 'SYMBOL_FIELD_FORBIDDEN' };
    const lenDesc = Object.getOwnPropertyDescriptor(arr, 'length');
    if (!lenDesc || 'get' in lenDesc || 'set' in lenDesc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    const len = lenDesc.value;
    if (!isStrictNonNegInt(len, maxLen)) return { ok: false, error: 'ARRAY_LENGTH_INVALID' };
    const names = Object.getOwnPropertyNames(arr);
    if (names.length !== len + 1) return { ok: false, error: 'UNEXPECTED_ARRAY_FIELD' };
    const out = [];
    for (let i = 0; i < len; i++) {
      const desc = Object.getOwnPropertyDescriptor(arr, String(i));
      if (!desc) return { ok: false, error: 'SPARSE_ARRAY_FORBIDDEN' };
      if ('get' in desc || 'set' in desc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
      if (!desc.enumerable) return { ok: false, error: 'NON_ENUMERABLE_FIELD_FORBIDDEN' };
      out.push(desc.value);
    }
    return { ok: true, value: out };
  } catch {
    return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
  }
}

function snapshotStringArray(arr, maxLen = MAX_CONSUMED_TX) {
  const snap = snapshotArrayValues(arr, maxLen);
  if (!snap.ok) return snap;
  const seen = new Set();
  for (const value of snap.value) {
    if (!isStrictString(value)) return { ok: false, error: 'INVALID_ARRAY_ELEMENT' };
    if (seen.has(value)) return { ok: false, error: 'DUPLICATE_ARRAY_ELEMENT' };
    seen.add(value);
  }
  return snap;
}

const HISTORY_KEYS = [
  'revision', 'txId', 'kind', 'accountId', 'characterId',
  'fromBranchId', 'toBranchId', 'fromTier', 'toTier',
  'questId', 'questReceiptId', 'scrollItemUid', 'npcId', 'distanceM',
  // v1.4.0 스택 변경권 부분 소비: 사용 전 보유/사용 후 잔량.
  // v1.3.0 레코드는 이 두 필드가 없으며 owned=1/remaining=0 으로 읽는다.
  'scrollOwnedQty', 'scrollRemainingQty',
  // v1.5.0 외부 전이 계보 영수증 체인. v1.4.0 레코드는 이 필드가
  // 없고 빈 체인으로, v1.3.0 레코드는 수량 필드도 없이 읽는다.
  'scrollExternalTransitions',
  // v1.6.0 이 전직 시점의 해당 UID 스택 원장 최신 revision 결속.
  // v1.5.0 이하 레코드는 이 필드가 없고 null(미결속 레거시)로 읽는다.
  'scrollExternalLedgerRevision',
];
const V15_HISTORY_KEYS = HISTORY_KEYS.slice(0, -1);
const V14_HISTORY_KEYS = HISTORY_KEYS.slice(0, -2);
const LEGACY_HISTORY_KEYS = HISTORY_KEYS.slice(0, -4);
// 수량 필드 없이 계보 필드만 있는 혼합 레코드도 같은 레거시로 읽는다.
const LEGACY_WITH_LINEAGE_HISTORY_KEYS = [...LEGACY_HISTORY_KEYS, 'scrollExternalTransitions'];

const HISTORY_KINDS = Object.freeze(['PROMOTE_TIER_1', 'ADVANCE_FINAL', 'CHANGE_BRANCH']);

function snapshotHistory(rawHistory) {
  const snap = snapshotArrayValues(rawHistory, MAX_HISTORY);
  if (!snap.ok) return snap;
  const records = [];
  for (const rawRecord of snap.value) {
    let recordSnap = snapshotExactObject(rawRecord, HISTORY_KEYS);
    if (!recordSnap.ok) {
      const v15Snap = snapshotExactObject(rawRecord, V15_HISTORY_KEYS);
      if (v15Snap.ok) {
        recordSnap = { ok: true, value: { ...v15Snap.value, scrollExternalLedgerRevision: null } };
      } else {
        const v14Snap = snapshotExactObject(rawRecord, V14_HISTORY_KEYS);
        if (v14Snap.ok) {
          recordSnap = {
            ok: true,
            value: { ...v14Snap.value, scrollExternalTransitions: [], scrollExternalLedgerRevision: null },
          };
        } else {
          let legacySnap = snapshotExactObject(rawRecord, LEGACY_HISTORY_KEYS);
          if (legacySnap.ok) {
            legacySnap = { ok: true, value: { ...legacySnap.value, scrollExternalTransitions: [] } };
          } else {
            legacySnap = snapshotExactObject(rawRecord, LEGACY_WITH_LINEAGE_HISTORY_KEYS);
          }
          if (!legacySnap.ok) {
            return recordSnap.error === 'INVALID_OBJECT'
              ? { ok: false, error: 'INVALID_HISTORY_RECORD' }
              : recordSnap;
          }
          recordSnap = {
            ok: true,
            value: {
              ...legacySnap.value,
              scrollOwnedQty: null,
              scrollRemainingQty: null,
              scrollExternalLedgerRevision: null,
            },
          };
        }
      }
    }
    records.push(recordSnap.value);
  }
  return { ok: true, value: records };
}

const SCROLL_EXTERNAL_TRANSITION_KEYS = [
  'receiptId', 'kind', 'accountId', 'characterId', 'itemUid', 'itemId',
  'qtyBefore', 'qtyAfter', 'deltaQty',
  // v1.6.0 해당 UID 스택 원장 revision 구간 결속.
  'ledgerRevisionBefore', 'ledgerRevisionAfter',
];
const LEGACY_SCROLL_EXTERNAL_TRANSITION_KEYS = SCROLL_EXTERNAL_TRANSITION_KEYS.slice(0, -2);

/**
 * 변경권 스택 외부 전이 영수증 체인 검증 (v1.6.0, 닷 8134072611 P1).
 * startQty(직전 전직 잔량)에서 endQty(현재 보유량)까지 각 영수증이
 * 끊김 없이 이어져야 한다. 동일 수량 왕복(순변화 0)도 영수증 체인이
 * 있으면 정상 전이로 허용하되, 영수증 생략은 아래 revision 결속으로
 * 차단한다. 변화가 있는데 체인이 비면 SCROLL_QTY_LINEAGE_REQUIRED.
 *
 * 종단/0 경계 규칙:
 * - npc_sale 로 0 이 되면 UID 종단 소비다. 이후 어떤 증가 영수증으로도
 *   되살릴 수 없다(SCROLL_UID_TERMINALLY_SOLD, 새 구매는 신규 UID).
 * - stash_deposit 로 캐릭터 보유량만 0 이 된 뒤의 증가는 직전 입고에
 *   이은 stash_withdraw(실제 창고 영수증)만 허용한다. 구매/드랍으로
 *   0 을 건너뛰면 SCROLL_UID_ZERO_RESURRECTION_FORBIDDEN.
 *
 * revision 결속 (requireLedgerRevision=true 인 v1.6.0 증거/레코드):
 * - 각 영수증은 ledgerRevisionBefore < ledgerRevisionAfter 이고 체인
 *   안에서 다음 영수증의 before 가 직전 after 와 같아야 한다.
 * - priorLedgerRevision(직전 전직 기록의 결속값)이 알려져 있으면 첫
 *   영수증 before 가 그 값과 같아야 하고, 빈 체인이면
 *   endLedgerRevision 이 그 값과 같아야 한다(전이 없음 선언).
 * - 체인이 있으면 마지막 영수증 after 가 endLedgerRevision(증거의
 *   externalLedgerRevision = 호스트 최신 revision)과 같아야 한다.
 *   따라서 왕복 전이를 생략하면 최신 revision 과 어긋나 거부된다.
 * - priorLedgerRevision 이 null(첫 사용/레거시 이력)이면 체인 내부
 *   연속성과 최신 revision 일치까지만 검사하고 이번 값을 새 기준으로
 *   기록한다. 레거시 레코드(requireLedgerRevision=false)는 구형 영수증
 *   형태를 읽되 종단/0 경계 규칙은 소급 적용한다.
 * reservedIds 에 이미 있는 영수증 id 는 재사용으로 거부한다.
 */
function snapshotScrollExternalTransitions(raw, identity, startQty, endQty, reservedIds, binding = {}) {
  const requireLedgerRevision = binding.requireLedgerRevision === true;
  const priorLedgerRevision = binding.priorLedgerRevision ?? null;
  const endLedgerRevision = binding.endLedgerRevision ?? null;
  if (requireLedgerRevision && !isStrictNonNegInt(endLedgerRevision, MAX_REVISION)) {
    return { ok: false, error: 'INVALID_SCROLL_LEDGER_REVISION' };
  }
  if (priorLedgerRevision !== null && !isStrictNonNegInt(priorLedgerRevision, MAX_REVISION)) {
    return { ok: false, error: 'INVALID_SCROLL_LEDGER_REVISION' };
  }
  const snap = snapshotArrayValues(raw, MAX_SCROLL_EXTERNAL_TRANSITIONS);
  if (!snap.ok) return { ok: false, error: 'INVALID_SCROLL_EXTERNAL_TRANSITIONS' };
  if (snap.value.length === 0) {
    if (startQty !== endQty) return { ok: false, error: 'SCROLL_QTY_LINEAGE_REQUIRED' };
    // 전이 없음 선언: 결속된 직전 revision 이 있으면 최신 revision 이
    // 그대로여야 한다. 왕복 전이가 있었으면 호스트 최신 revision 이
    // 전진해 있어 생략이 여기서 걸린다.
    if (requireLedgerRevision && priorLedgerRevision !== null
      && endLedgerRevision !== priorLedgerRevision) {
      return { ok: false, error: 'SCROLL_LEDGER_REVISION_MISMATCH' };
    }
    return { ok: true, value: [] };
  }
  const receiptKeys = requireLedgerRevision
    ? SCROLL_EXTERNAL_TRANSITION_KEYS
    : LEGACY_SCROLL_EXTERNAL_TRANSITION_KEYS;
  const receipts = [];
  const seen = new Set();
  let qty = startQty;
  let ledgerRevision = priorLedgerRevision;
  let previousKind = null;
  for (const rawReceipt of snap.value) {
    const receiptSnap = snapshotExactObject(rawReceipt, receiptKeys);
    if (!receiptSnap.ok) return { ok: false, error: 'INVALID_SCROLL_EXTERNAL_TRANSITION' };
    const r = receiptSnap.value;
    if (!isStrictString(r.receiptId)) return { ok: false, error: 'INVALID_SCROLL_TRANSITION_RECEIPT_ID' };
    if (seen.has(r.receiptId) || reservedIds.has(r.receiptId)) {
      return { ok: false, error: 'SCROLL_TRANSITION_RECEIPT_REUSED', detail: r.receiptId };
    }
    seen.add(r.receiptId);
    if (!Object.prototype.hasOwnProperty.call(SCROLL_EXTERNAL_TRANSITION_SIGNS, r.kind)) {
      return { ok: false, error: 'INVALID_SCROLL_TRANSITION_KIND', detail: r.kind };
    }
    if (r.accountId !== identity.accountId) return { ok: false, error: 'SCROLL_TRANSITION_ACCOUNT_MISMATCH' };
    if (r.characterId !== identity.characterId) return { ok: false, error: 'SCROLL_TRANSITION_CHARACTER_MISMATCH' };
    if (r.itemUid !== identity.itemUid) return { ok: false, error: 'SCROLL_TRANSITION_UID_MISMATCH' };
    if (r.itemId !== CHANGE_SCROLL_ITEM_ID) return { ok: false, error: 'SCROLL_TRANSITION_ITEM_MISMATCH' };
    if (!isStrictNonNegInt(r.qtyBefore, 99) || !isStrictNonNegInt(r.qtyAfter, 99)
      || typeof r.deltaQty !== 'number' || !Number.isSafeInteger(r.deltaQty)
      || r.deltaQty === 0 || r.deltaQty !== r.qtyAfter - r.qtyBefore) {
      return { ok: false, error: 'SCROLL_TRANSITION_QTY_MISMATCH' };
    }
    if (Math.sign(r.deltaQty) !== SCROLL_EXTERNAL_TRANSITION_SIGNS[r.kind]) {
      return { ok: false, error: 'SCROLL_TRANSITION_KIND_SIGN_MISMATCH', detail: r.kind };
    }
    if (r.qtyBefore !== qty) return { ok: false, error: 'SCROLL_QTY_LINEAGE_GAP', detail: r.receiptId };
    // 0 경계: 완전 매도는 종단, 창고 입고 뒤 복귀는 출고 영수증만.
    if (r.kind === 'npc_sale' && r.qtyAfter === 0) {
      return { ok: false, error: 'SCROLL_UID_TERMINALLY_SOLD', detail: r.receiptId };
    }
    if (r.qtyBefore === 0 && !(previousKind === 'stash_deposit' && r.kind === 'stash_withdraw')) {
      return { ok: false, error: 'SCROLL_UID_ZERO_RESURRECTION_FORBIDDEN', detail: r.receiptId };
    }
    if (requireLedgerRevision) {
      if (!isStrictNonNegInt(r.ledgerRevisionBefore, MAX_REVISION)
        || !isStrictNonNegInt(r.ledgerRevisionAfter, MAX_REVISION)
        || r.ledgerRevisionAfter <= r.ledgerRevisionBefore) {
        return { ok: false, error: 'SCROLL_TRANSITION_LEDGER_REVISION_MISMATCH', detail: r.receiptId };
      }
      if (ledgerRevision !== null && r.ledgerRevisionBefore !== ledgerRevision) {
        return { ok: false, error: 'SCROLL_LEDGER_REVISION_GAP', detail: r.receiptId };
      }
      ledgerRevision = r.ledgerRevisionAfter;
    }
    qty = r.qtyAfter;
    previousKind = r.kind;
    receipts.push(r);
  }
  if (qty !== endQty) return { ok: false, error: 'SCROLL_QTY_LINEAGE_GAP' };
  if (requireLedgerRevision && ledgerRevision !== endLedgerRevision) {
    return { ok: false, error: 'SCROLL_LEDGER_REVISION_MISMATCH' };
  }
  return { ok: true, value: receipts };
}

/**
 * history 를 tier0 부터 재생해 현재 branch/tier 와 소비 원장을 재도출한다.
 * 각 레코드의 증거(정본 questId/영수증/변경권/NPC/거리)까지 검사하므로,
 * branch·revision·tx 만 바꾼 위조 이력은 여기서 걸린다.
 */
function deriveFromHistory(records, identity) {
  let branchId = null;
  let tier = 0;
  const consumedTxIds = [];
  const consumedReceiptIds = [];
  const consumedScrollItemUids = [];
  const seenIds = new Set();
  const scrollRemainingByUid = new Map();
  const scrollLedgerRevisionByUid = new Map();
  const normalized = [];

  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (!isStrictNonNegInt(r.revision, MAX_REVISION) || r.revision !== i + 1) {
      return { ok: false, error: 'HISTORY_REVISION_SEQUENCE_MISMATCH', detail: i };
    }
    if (!isStrictString(r.txId)) return { ok: false, error: 'INVALID_HISTORY_TX_ID', detail: i };
    if (r.accountId !== identity.accountId) return { ok: false, error: 'HISTORY_ACCOUNT_MISMATCH', detail: i };
    if (r.characterId !== identity.characterId) return { ok: false, error: 'HISTORY_CHARACTER_MISMATCH', detail: i };
    if (!HISTORY_KINDS.includes(r.kind)) return { ok: false, error: 'INVALID_HISTORY_KIND', detail: i };
    if (r.fromBranchId !== null && !isKnownBranch(r.fromBranchId)) {
      return { ok: false, error: 'INVALID_HISTORY_FROM_BRANCH', detail: i };
    }
    if (!isKnownBranch(r.toBranchId)) return { ok: false, error: 'INVALID_HISTORY_TO_BRANCH', detail: i };
    if (!isStrictNonNegInt(r.fromTier, 2) || !isStrictNonNegInt(r.toTier, 2)) {
      return { ok: false, error: 'INVALID_HISTORY_TIER', detail: i };
    }
    if (r.fromBranchId !== branchId || r.fromTier !== tier) {
      return { ok: false, error: 'HISTORY_LINEAGE_MISMATCH', detail: i };
    }
    if (r.npcId !== PROMOTION_NPC_IDS[identity.baseClass]) {
      return { ok: false, error: 'HISTORY_NPC_MISMATCH', detail: i };
    }
    if (!isValidDistance(r.distanceM)) return { ok: false, error: 'HISTORY_DISTANCE_INVALID', detail: i };
    if (seenIds.has(r.txId)) return { ok: false, error: 'DUPLICATE_HISTORY_ID', detail: r.txId };
    seenIds.add(r.txId);

    const toBranch = PROMOTION_BRANCHES[r.toBranchId];
    if (toBranch.baseClass !== identity.baseClass) {
      return { ok: false, error: 'HISTORY_BRANCH_CLASS_MISMATCH', detail: i };
    }

    if (r.kind === 'PROMOTE_TIER_1') {
      if (branchId !== null || tier !== 0 || r.toTier !== 1) {
        return { ok: false, error: 'HISTORY_TRANSITION_MISMATCH', detail: i };
      }
      if (r.questId !== PROMOTION_QUEST_IDS[r.toBranchId]) {
        return { ok: false, error: 'HISTORY_QUEST_ID_MISMATCH', detail: i };
      }
      if (!isStrictString(r.questReceiptId)) return { ok: false, error: 'INVALID_HISTORY_QUEST_RECEIPT_ID', detail: i };
      if (r.scrollItemUid !== null || r.scrollOwnedQty !== null || r.scrollRemainingQty !== null
        || r.scrollExternalLedgerRevision !== null
        || !Array.isArray(r.scrollExternalTransitions) || r.scrollExternalTransitions.length !== 0) {
        return { ok: false, error: 'HISTORY_SCROLL_NOT_ALLOWED', detail: i };
      }
      if (seenIds.has(r.questReceiptId)) return { ok: false, error: 'DUPLICATE_HISTORY_ID', detail: r.questReceiptId };
      seenIds.add(r.questReceiptId);
      consumedReceiptIds.push(r.questReceiptId);
    } else if (r.kind === 'ADVANCE_FINAL') {
      if (tier !== 1 || r.toBranchId !== branchId || r.toTier !== 2) {
        return { ok: false, error: 'HISTORY_TRANSITION_MISMATCH', detail: i };
      }
      if (r.questId !== FINAL_PROMOTION_QUEST_IDS[r.toBranchId]) {
        return { ok: false, error: 'HISTORY_QUEST_ID_MISMATCH', detail: i };
      }
      if (!isStrictString(r.questReceiptId)) return { ok: false, error: 'INVALID_HISTORY_QUEST_RECEIPT_ID', detail: i };
      if (r.scrollItemUid !== null || r.scrollOwnedQty !== null || r.scrollRemainingQty !== null
        || r.scrollExternalLedgerRevision !== null
        || !Array.isArray(r.scrollExternalTransitions) || r.scrollExternalTransitions.length !== 0) {
        return { ok: false, error: 'HISTORY_SCROLL_NOT_ALLOWED', detail: i };
      }
      if (seenIds.has(r.questReceiptId)) return { ok: false, error: 'DUPLICATE_HISTORY_ID', detail: r.questReceiptId };
      seenIds.add(r.questReceiptId);
      consumedReceiptIds.push(r.questReceiptId);
    } else {
      // CHANGE_BRANCH
      if (tier < 1 || r.toBranchId === branchId || r.toTier !== 1) {
        return { ok: false, error: 'HISTORY_TRANSITION_MISMATCH', detail: i };
      }
      if (r.questId !== null || r.questReceiptId !== null) {
        return { ok: false, error: 'HISTORY_QUEST_NOT_ALLOWED', detail: i };
      }
      if (!isStrictString(r.scrollItemUid)) return { ok: false, error: 'INVALID_HISTORY_SCROLL_ITEM_UID', detail: i };
      const scrollOwnedQty = r.scrollOwnedQty ?? 1;
      const scrollRemainingQty = r.scrollRemainingQty ?? 0;
      if (!isStrictNonNegInt(scrollOwnedQty, 99) || scrollOwnedQty < 1
        || scrollRemainingQty !== scrollOwnedQty - 1) {
        return { ok: false, error: 'HISTORY_SCROLL_QTY_MISMATCH', detail: i };
      }
      if (seenIds.has(r.scrollItemUid) || r.txId === r.scrollItemUid) {
        return { ok: false, error: 'DUPLICATE_HISTORY_ID', detail: r.scrollItemUid };
      }
      // 스택 잔량이 남으면 같은 UID 재사용 가능하되, 보유량 변화는
      // 외부 전이 영수증 체인으로 직전 잔량에서 이어져야 한다
      // (매도/창고/구매 등 정당한 외부 변화 허용, 무영수증 위조 거부).
      // 잔량 0 종단 소비 뒤에는 어떤 체인으로도 되살릴 수 없다.
      const priorRemaining = scrollRemainingByUid.has(r.scrollItemUid)
        ? scrollRemainingByUid.get(r.scrollItemUid)
        : null;
      if (priorRemaining === 0) {
        return { ok: false, error: 'HISTORY_SCROLL_ALREADY_CONSUMED', detail: i };
      }
      const priorLedgerRevision = scrollLedgerRevisionByUid.has(r.scrollItemUid)
        ? scrollLedgerRevisionByUid.get(r.scrollItemUid)
        : null;
      // 한 번 결속된 UID 를 레거시 형태 레코드로 되돌려 revision
      // 기준을 지우는 다운그레이드 이력은 거부한다.
      if (priorLedgerRevision !== null && r.scrollExternalLedgerRevision === null) {
        return { ok: false, error: 'HISTORY_SCROLL_LEDGER_REVISION_MISSING', detail: i };
      }
      const lineage = snapshotScrollExternalTransitions(
        r.scrollExternalTransitions,
        { accountId: identity.accountId, characterId: identity.characterId, itemUid: r.scrollItemUid },
        priorRemaining ?? scrollOwnedQty,
        scrollOwnedQty,
        new Set([...seenIds, r.txId, r.scrollItemUid]),
        {
          requireLedgerRevision: r.scrollExternalLedgerRevision !== null,
          priorLedgerRevision,
          endLedgerRevision: r.scrollExternalLedgerRevision,
        },
      );
      if (!lineage.ok) return { ...lineage, detail: lineage.detail ?? i };
      for (const receipt of lineage.value) seenIds.add(receipt.receiptId);
      r.scrollExternalTransitions = lineage.value;
      scrollRemainingByUid.set(r.scrollItemUid, scrollRemainingQty);
      scrollLedgerRevisionByUid.set(r.scrollItemUid, r.scrollExternalLedgerRevision);
      if (scrollRemainingQty === 0) consumedScrollItemUids.push(r.scrollItemUid);
    }

    consumedTxIds.push(r.txId);
    branchId = r.toBranchId;
    tier = r.toTier;
    normalized.push({ ...r, distanceM: normalizeDistance(r.distanceM) });
  }

  return {
    ok: true,
    branchId,
    promotionTier: tier,
    revision: records.length,
    consumedTxIds,
    consumedReceiptIds,
    consumedScrollItemUids,
    history: normalized,
  };
}

function stringArraysEqual(a, b) {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

function historiesEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    for (const key of HISTORY_KEYS) {
      if (key === 'scrollExternalTransitions') {
        const la = a[i][key];
        const lb = b[i][key];
        if (!Array.isArray(la) || !Array.isArray(lb) || la.length !== lb.length) return false;
        for (let j = 0; j < la.length; j++) {
          for (const receiptKey of SCROLL_EXTERNAL_TRANSITION_KEYS) {
            if (la[j][receiptKey] !== lb[j][receiptKey]) return false;
          }
        }
      } else if (a[i][key] !== b[i][key]) return false;
    }
  }
  return true;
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
    consumedReceiptIds: Object.freeze([...s.consumedReceiptIds]),
    consumedScrollItemUids: Object.freeze([...s.consumedScrollItemUids]),
    history: Object.freeze(s.history.map((record) => Object.freeze({
      ...record,
      scrollExternalTransitions: Object.freeze(
        (record.scrollExternalTransitions ?? []).map((receipt) => Object.freeze({ ...receipt })),
      ),
    }))),
  });
}

const STATE_KEYS = [
  'moduleId', 'version', 'accountId', 'characterId', 'baseClass',
  'branchId', 'promotionTier', 'locked', 'revision',
  'consumedTxIds', 'consumedReceiptIds', 'consumedScrollItemUids', 'history',
];

function validateState(raw) {
  const snap = snapshotExactObject(raw, STATE_KEYS);
  if (!snap.ok) return snap.error === 'INVALID_OBJECT' ? { ok: false, error: 'INVALID_STATE' } : snap;
  const s = snap.value;
  if (s.moduleId !== MODULE_ID) return { ok: false, error: 'INVALID_MODULE_ID' };
  if (s.version !== MODULE_VERSION && s.version !== '1.5.0' && s.version !== '1.4.0' && s.version !== '1.3.0') return { ok: false, error: 'INVALID_VERSION' };
  if (!isStrictString(s.accountId)) return { ok: false, error: 'INVALID_ACCOUNT_ID' };
  if (!isStrictString(s.characterId)) return { ok: false, error: 'INVALID_CHARACTER_ID' };
  // state 경계에서도 호스트형 'ranger' 를 받아 모듈형으로 정규화한다.
  const normalizedBaseClass = isStrictString(s.baseClass)
    ? normalizeModuleClassId(s.baseClass)
    : null;
  if (normalizedBaseClass === null) return { ok: false, error: 'INVALID_BASE_CLASS' };
  s.baseClass = normalizedBaseClass;
  if (!isStrictNonNegInt(s.promotionTier, 2)) return { ok: false, error: 'INVALID_PROMOTION_TIER' };
  if (typeof s.locked !== 'boolean') return { ok: false, error: 'INVALID_LOCKED_FLAG' };
  if (!isStrictNonNegInt(s.revision, MAX_REVISION)) return { ok: false, error: 'INVALID_REVISION' };
  if (s.branchId !== null && !isKnownBranch(s.branchId)) return { ok: false, error: 'INVALID_BRANCH_ID' };

  const tx = snapshotStringArray(s.consumedTxIds);
  if (!tx.ok) return tx;
  const receipts = snapshotStringArray(s.consumedReceiptIds);
  if (!receipts.ok) return receipts;
  const scrolls = snapshotStringArray(s.consumedScrollItemUids);
  if (!scrolls.ok) return scrolls;
  const historySnap = snapshotHistory(s.history);
  if (!historySnap.ok) return historySnap;

  const derived = deriveFromHistory(historySnap.value, s);
  if (!derived.ok) return derived;

  // 현재 branch/tier/revision/원장은 전부 history 재도출 결과와 같아야 한다.
  if (s.revision !== derived.revision) return { ok: false, error: 'REVISION_HISTORY_MISMATCH' };
  if (s.branchId !== derived.branchId) return { ok: false, error: 'BRANCH_HISTORY_MISMATCH' };
  if (s.promotionTier !== derived.promotionTier) return { ok: false, error: 'TIER_HISTORY_MISMATCH' };
  if (s.locked !== (derived.promotionTier > 0)) return { ok: false, error: 'LOCKED_HISTORY_MISMATCH' };
  if (!stringArraysEqual(tx.value, derived.consumedTxIds)) {
    return { ok: false, error: 'TX_LEDGER_HISTORY_MISMATCH' };
  }
  if (!stringArraysEqual(receipts.value, derived.consumedReceiptIds)) {
    return { ok: false, error: 'RECEIPT_LEDGER_HISTORY_MISMATCH' };
  }
  if (!stringArraysEqual(scrolls.value, derived.consumedScrollItemUids)) {
    return { ok: false, error: 'SCROLL_LEDGER_HISTORY_MISMATCH' };
  }

  s.consumedTxIds = tx.value;
  s.consumedReceiptIds = receipts.value;
  s.consumedScrollItemUids = scrolls.value;
  s.history = derived.history;
  return { ok: true, state: s };
}

const HOST_CONTEXT_BASE_KEYS = [
  'accountId', 'characterId', 'expectedRevision', 'txId',
  'hostRevision', 'hostBranchId', 'hostPromotionTier', 'hostHistory',
];

/**
 * hostContext 를 스냅샷하고 호스트 원본(hostRevision/hostHistory 재도출
 * branch·tier)과 state 의 결속을 검사한다. 여기서 통과해도 증거 출처가
 * 검증된 것은 아니다 — 호스트 CAS/원장 검증이 남는다.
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
  if (!isStrictNonNegInt(ctx.hostRevision, MAX_REVISION)) return { ok: false, error: 'INVALID_HOST_REVISION' };
  if (ctx.hostBranchId !== null && !isKnownBranch(ctx.hostBranchId)) return { ok: false, error: 'INVALID_HOST_BRANCH_ID' };
  if (!isStrictNonNegInt(ctx.hostPromotionTier, 2)) return { ok: false, error: 'INVALID_HOST_PROMOTION_TIER' };
  if (ctx.accountId !== state.accountId) return { ok: false, error: 'HOST_ACCOUNT_MISMATCH' };
  if (ctx.characterId !== state.characterId) return { ok: false, error: 'HOST_CHARACTER_MISMATCH' };

  const hostHistorySnap = snapshotHistory(ctx.hostHistory);
  if (!hostHistorySnap.ok) return hostHistorySnap;
  const hostDerived = deriveFromHistory(hostHistorySnap.value, state);
  if (!hostDerived.ok) return hostDerived;

  if (ctx.hostRevision !== hostDerived.revision) return { ok: false, error: 'HOST_REVISION_HISTORY_MISMATCH' };
  if (ctx.hostBranchId !== hostDerived.branchId) return { ok: false, error: 'HOST_BRANCH_HISTORY_MISMATCH' };
  if (ctx.hostPromotionTier !== hostDerived.promotionTier) return { ok: false, error: 'HOST_TIER_HISTORY_MISMATCH' };
  if (ctx.expectedRevision !== state.revision) return { ok: false, error: 'EXPECTED_REVISION_MISMATCH' };
  if (ctx.hostRevision !== state.revision) return { ok: false, error: 'HOST_REVISION_MISMATCH' };
  if (ctx.hostBranchId !== state.branchId) return { ok: false, error: 'HOST_BRANCH_MISMATCH' };
  if (ctx.hostPromotionTier !== state.promotionTier) return { ok: false, error: 'HOST_TIER_MISMATCH' };
  if (!historiesEqual(hostDerived.history, state.history)) return { ok: false, error: 'HOST_HISTORY_MISMATCH' };

  if (state.consumedTxIds.includes(ctx.txId)) return { ok: false, error: 'DUPLICATE_TX_ID' };
  if (state.consumedReceiptIds.includes(ctx.txId)
    || state.consumedScrollItemUids.includes(ctx.txId)) {
    return { ok: false, error: 'TX_ID_EVIDENCE_ID_COLLISION' };
  }
  if (state.history.length >= MAX_HISTORY) return { ok: false, error: 'HISTORY_FULL' };
  if (state.consumedTxIds.length >= MAX_CONSUMED_TX) return { ok: false, error: 'TX_LEDGER_FULL' };
  if (state.revision >= MAX_REVISION) return { ok: false, error: 'REVISION_EXHAUSTED' };

  ctx.hostHistory = hostDerived.history;
  return { ok: true, input: snap.value, context: ctx };
}

const NPC_EVIDENCE_KEYS = [
  'npcId', 'accountId', 'characterId', 'baseClass',
  'fromBranchId', 'targetBranchId', 'fromTier', 'toTier',
  'distanceM', 'observedRevision',
];

/** NPC/거리 증거가 정본 NPC·현재 전이·현재 revision 에 결속됐는지 검사한다. */
function validateNpcEvidence(ctx, state, transition) {
  if (!isStrictString(ctx.npcId)) return { ok: false, error: 'INVALID_NPC_ID' };
  if (typeof ctx.distanceM !== 'number' || !Number.isFinite(ctx.distanceM) || ctx.distanceM < 0) {
    return { ok: false, error: 'INVALID_NPC_DISTANCE' };
  }
  if (ctx.distanceM > MAX_NPC_DISTANCE_M) return { ok: false, error: 'NPC_DISTANCE_TOO_FAR' };
  if (ctx.npcId !== PROMOTION_NPC_IDS[state.baseClass]) return { ok: false, error: 'NPC_ID_MISMATCH' };

  const snap = snapshotExactObject(ctx.npcEvidence, NPC_EVIDENCE_KEYS);
  if (!snap.ok) return snap.error === 'INVALID_OBJECT' ? { ok: false, error: 'INVALID_NPC_EVIDENCE' } : snap;
  const ev = snap.value;
  if (ev.npcId !== ctx.npcId) return { ok: false, error: 'NPC_EVIDENCE_ID_MISMATCH' };
  if (ev.accountId !== state.accountId) return { ok: false, error: 'NPC_EVIDENCE_ACCOUNT_MISMATCH' };
  if (ev.characterId !== state.characterId) return { ok: false, error: 'NPC_EVIDENCE_CHARACTER_MISMATCH' };
  if (normalizeModuleClassId(ev.baseClass) !== state.baseClass) return { ok: false, error: 'NPC_EVIDENCE_BASE_CLASS_MISMATCH' };
  if (ev.fromBranchId !== transition.fromBranchId) return { ok: false, error: 'NPC_EVIDENCE_FROM_BRANCH_MISMATCH' };
  if (ev.targetBranchId !== transition.targetBranchId) return { ok: false, error: 'NPC_EVIDENCE_TARGET_BRANCH_MISMATCH' };
  if (ev.fromTier !== transition.fromTier) return { ok: false, error: 'NPC_EVIDENCE_FROM_TIER_MISMATCH' };
  if (ev.toTier !== transition.toTier) return { ok: false, error: 'NPC_EVIDENCE_TO_TIER_MISMATCH' };
  if (!isValidDistance(ev.distanceM)) return { ok: false, error: 'NPC_EVIDENCE_DISTANCE_INVALID' };
  if (ev.distanceM !== ctx.distanceM) return { ok: false, error: 'NPC_EVIDENCE_DISTANCE_MISMATCH' };
  if (ev.observedRevision !== state.revision) return { ok: false, error: 'NPC_EVIDENCE_REVISION_MISMATCH' };
  return { ok: true, npcId: ctx.npcId, distanceM: normalizeDistance(ctx.distanceM) };
}

const QUEST_RECEIPT_KEYS = [
  'receiptId', 'questId', 'accountId', 'characterId', 'baseClass',
  'branchId', 'fromTier', 'toTier', 'issuedRevision', 'consumed',
];

/**
 * 퀘스트 증거 결속: ctx.questId 와 영수증 questId 가 해당 branch/tier
 * 정본과 같고, 영수증 소유자·branch·tier·발급 revision 이 현재 전이와
 * 같으며, 아직 소비되지 않았고 소비 원장에도 없어야 한다.
 */
function validateQuestEvidence(ctx, state, transition) {
  if (!isStrictString(ctx.questReceiptId)) return { ok: false, error: 'INVALID_QUEST_RECEIPT_ID' };
  if (!isStrictString(ctx.questId)) return { ok: false, error: 'INVALID_QUEST_ID' };
  if (ctx.questId !== transition.canonicalQuestId) {
    return { ok: false, error: 'QUEST_ID_BRANCH_MISMATCH', detail: transition.canonicalQuestId };
  }

  const snap = snapshotExactObject(ctx.questReceipt, QUEST_RECEIPT_KEYS);
  if (!snap.ok) return snap.error === 'INVALID_OBJECT' ? { ok: false, error: 'INVALID_QUEST_RECEIPT' } : snap;
  const receipt = snap.value;
  if (receipt.receiptId !== ctx.questReceiptId) return { ok: false, error: 'QUEST_RECEIPT_ID_MISMATCH' };
  if (receipt.questId !== transition.canonicalQuestId) {
    return { ok: false, error: 'QUEST_RECEIPT_QUEST_ID_MISMATCH', detail: transition.canonicalQuestId };
  }
  if (receipt.accountId !== state.accountId) return { ok: false, error: 'QUEST_RECEIPT_ACCOUNT_MISMATCH' };
  if (receipt.characterId !== state.characterId) return { ok: false, error: 'QUEST_RECEIPT_CHARACTER_MISMATCH' };
  if (normalizeModuleClassId(receipt.baseClass) !== state.baseClass) return { ok: false, error: 'QUEST_RECEIPT_BASE_CLASS_MISMATCH' };
  if (receipt.branchId !== transition.branchId) return { ok: false, error: 'QUEST_RECEIPT_BRANCH_MISMATCH' };
  if (receipt.fromTier !== transition.fromTier) return { ok: false, error: 'QUEST_RECEIPT_FROM_TIER_MISMATCH' };
  if (receipt.toTier !== transition.toTier) return { ok: false, error: 'QUEST_RECEIPT_TO_TIER_MISMATCH' };
  if (receipt.issuedRevision !== state.revision) return { ok: false, error: 'QUEST_RECEIPT_REVISION_MISMATCH' };
  if (receipt.consumed !== false) return { ok: false, error: 'QUEST_RECEIPT_ALREADY_CONSUMED' };
  if (state.consumedReceiptIds.includes(ctx.questReceiptId)) {
    return { ok: false, error: 'QUEST_RECEIPT_ALREADY_CONSUMED' };
  }
  if (state.history.some((record) => record.questReceiptId === ctx.questReceiptId)) {
    return { ok: false, error: 'QUEST_RECEIPT_ALREADY_CONSUMED' };
  }
  if (ctx.questReceiptId === ctx.txId
    || state.consumedTxIds.includes(ctx.questReceiptId)
    || state.consumedScrollItemUids.includes(ctx.questReceiptId)) {
    return { ok: false, error: 'QUEST_RECEIPT_ID_COLLISION' };
  }
  return { ok: true, questId: ctx.questId, questReceiptId: ctx.questReceiptId };
}

const SCROLL_EVIDENCE_KEYS = [
  'scrollItemUid', 'itemId', 'accountId', 'characterId', 'baseClass',
  'fromBranchId', 'targetBranchId', 'fromTier', 'toTier',
  'consumed', 'observedRevision',
  // v1.4.0 스택 부분 소비: 보유 ownedQty 중 consumedQty=1 사용.
  'ownedQty', 'consumedQty', 'remainingQty',
  // v1.5.0 외부 전이 계보 영수증 체인.
  'externalTransitions',
  // v1.6.0 해당 UID 스택 원장 최신 revision. hostContext 의
  // hostScrollLedgerRevision 과 같아야 하며, 구형 증거 형태는
  // 영수증 생략 우회를 막기 위해 더 이상 받지 않는다.
  'externalLedgerRevision',
];

/** 변경권 증거 결속: 정본 아이템·소유자·전이·revision·미소비·원장 중복 금지. */
function validateScrollEvidence(ctx, state, transition) {
  if (!isStrictString(ctx.scrollItemUid)) return { ok: false, error: 'INVALID_SCROLL_ITEM_UID' };

  const snap = snapshotExactObject(ctx.scrollEvidence, SCROLL_EVIDENCE_KEYS);
  if (!snap.ok) {
    return snap.error === 'INVALID_OBJECT' ? { ok: false, error: 'INVALID_SCROLL_EVIDENCE' } : snap;
  }
  if (!isStrictNonNegInt(ctx.hostScrollLedgerRevision, MAX_REVISION)) {
    return { ok: false, error: 'INVALID_HOST_SCROLL_LEDGER_REVISION' };
  }
  const ev = snap.value;
  if (ev.scrollItemUid !== ctx.scrollItemUid) return { ok: false, error: 'SCROLL_EVIDENCE_UID_MISMATCH' };
  if (ev.itemId !== CHANGE_SCROLL_ITEM_ID) return { ok: false, error: 'SCROLL_EVIDENCE_ITEM_MISMATCH' };
  if (ev.accountId !== state.accountId) return { ok: false, error: 'SCROLL_EVIDENCE_ACCOUNT_MISMATCH' };
  if (ev.characterId !== state.characterId) return { ok: false, error: 'SCROLL_EVIDENCE_CHARACTER_MISMATCH' };
  if (normalizeModuleClassId(ev.baseClass) !== state.baseClass) return { ok: false, error: 'SCROLL_EVIDENCE_BASE_CLASS_MISMATCH' };
  if (ev.fromBranchId !== transition.fromBranchId) return { ok: false, error: 'SCROLL_EVIDENCE_FROM_BRANCH_MISMATCH' };
  if (ev.targetBranchId !== transition.targetBranchId) return { ok: false, error: 'SCROLL_EVIDENCE_TARGET_BRANCH_MISMATCH' };
  if (ev.fromTier !== transition.fromTier) return { ok: false, error: 'SCROLL_EVIDENCE_FROM_TIER_MISMATCH' };
  if (ev.toTier !== 1) return { ok: false, error: 'SCROLL_EVIDENCE_TO_TIER_MISMATCH' };
  if (ev.observedRevision !== state.revision) return { ok: false, error: 'SCROLL_EVIDENCE_REVISION_MISMATCH' };
  if (!isStrictNonNegInt(ev.externalLedgerRevision, MAX_REVISION)
    || ev.externalLedgerRevision !== ctx.hostScrollLedgerRevision) {
    return { ok: false, error: 'SCROLL_LEDGER_REVISION_MISMATCH' };
  }
  if (ev.consumed !== false) return { ok: false, error: 'SCROLL_ALREADY_CONSUMED' };
  if (!isStrictNonNegInt(ev.ownedQty, 99) || ev.ownedQty < 1
    || ev.consumedQty !== 1 || ev.remainingQty !== ev.ownedQty - 1) {
    return { ok: false, error: 'SCROLL_EVIDENCE_QTY_MISMATCH' };
  }
  if (state.consumedScrollItemUids.includes(ctx.scrollItemUid)) {
    return { ok: false, error: 'SCROLL_ALREADY_CONSUMED' };
  }
  const priorUses = state.history.filter((record) => record.scrollItemUid === ctx.scrollItemUid);
  const lastRemaining = priorUses.length > 0
    ? (priorUses[priorUses.length - 1].scrollRemainingQty ?? 0)
    : null;
  if (lastRemaining === 0) return { ok: false, error: 'SCROLL_ALREADY_CONSUMED' };
  const reservedIds = new Set([
    ctx.txId, ctx.scrollItemUid,
    ...state.consumedTxIds, ...state.consumedReceiptIds, ...state.consumedScrollItemUids,
  ]);
  for (const record of state.history) {
    reservedIds.add(record.txId);
    if (record.questReceiptId) reservedIds.add(record.questReceiptId);
    for (const receipt of record.scrollExternalTransitions ?? []) reservedIds.add(receipt.receiptId);
  }
  const priorLedgerRevision = priorUses.length > 0
    ? (priorUses[priorUses.length - 1].scrollExternalLedgerRevision ?? null)
    : null;
  const lineage = snapshotScrollExternalTransitions(
    ev.externalTransitions,
    { accountId: state.accountId, characterId: state.characterId, itemUid: ctx.scrollItemUid },
    lastRemaining ?? ev.ownedQty,
    ev.ownedQty,
    reservedIds,
    {
      requireLedgerRevision: true,
      priorLedgerRevision,
      endLedgerRevision: ev.externalLedgerRevision,
    },
  );
  if (!lineage.ok) return lineage;
  if (ctx.scrollItemUid === ctx.txId
    || state.consumedTxIds.includes(ctx.scrollItemUid)
    || state.consumedReceiptIds.includes(ctx.scrollItemUid)) {
    return { ok: false, error: 'SCROLL_UID_COLLISION' };
  }
  return {
    ok: true,
    scrollItemUid: ctx.scrollItemUid,
    ownedQty: ev.ownedQty,
    consumedQty: 1,
    remainingQty: ev.remainingQty,
    externalTransitions: lineage.value,
    externalLedgerRevision: ev.externalLedgerRevision,
    priorExternalLedgerRevision: priorLedgerRevision,
  };
}

function candidateResult(state, event, hostCasCandidate, extra = {}) {
  return Object.freeze({
    ok: true,
    state: freezeState(state),
    baseClass: state.baseClass,
    moduleBaseClass: state.baseClass,
    hostBaseClass: MODULE_CLASS_TO_HOST_CLASS[state.baseClass],
    event,
    ...extra,
    hostCasCandidate: Object.freeze({ moduleId: MODULE_ID, ...hostCasCandidate }),
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}

/** 전이 레코드를 history/원장에 append 한 다음 후보 state 를 만든다. */
function nextState(state, ctx, transition) {
  const record = {
    revision: state.revision + 1,
    txId: ctx.txId,
    kind: transition.kind,
    accountId: state.accountId,
    characterId: state.characterId,
    fromBranchId: transition.fromBranchId,
    toBranchId: transition.toBranchId,
    fromTier: transition.fromTier,
    toTier: transition.toTier,
    questId: transition.questId ?? null,
    questReceiptId: transition.questReceiptId ?? null,
    scrollItemUid: transition.scrollItemUid ?? null,
    scrollOwnedQty: transition.scrollOwnedQty ?? null,
    scrollRemainingQty: transition.scrollRemainingQty ?? null,
    scrollExternalTransitions: transition.scrollExternalTransitions ?? [],
    scrollExternalLedgerRevision: transition.scrollExternalLedgerRevision ?? null,
    npcId: transition.npcId,
    distanceM: transition.distanceM,
  };
  return {
    accountId: state.accountId,
    characterId: state.characterId,
    baseClass: state.baseClass,
    branchId: transition.toBranchId,
    promotionTier: transition.toTier,
    locked: true,
    revision: state.revision + 1,
    consumedTxIds: [...state.consumedTxIds, ctx.txId],
    consumedReceiptIds: transition.questReceiptId
      ? [...state.consumedReceiptIds, transition.questReceiptId]
      : [...state.consumedReceiptIds],
    consumedScrollItemUids: transition.scrollItemUid && transition.scrollRemainingQty === 0
      ? [...state.consumedScrollItemUids, transition.scrollItemUid]
      : [...state.consumedScrollItemUids],
    history: [...state.history, record],
  };
}

function hostCasBase(ctx, state, kind) {
  return {
    kind,
    accountId: ctx.accountId,
    characterId: ctx.characterId,
    expectedRevision: ctx.expectedRevision,
    hostRevision: ctx.hostRevision,
    nextRevision: state.revision + 1,
    txId: ctx.txId,
    baseClass: state.baseClass,
    moduleBaseClass: state.baseClass,
    hostBaseClass: MODULE_CLASS_TO_HOST_CLASS[state.baseClass],
    historyLengthBefore: state.history.length,
    historyLengthAfter: state.history.length + 1,
  };
}

const QUEST_CONTEXT_KEYS = ['questId', 'questReceiptId', 'questReceipt', 'npcId', 'distanceM', 'npcEvidence'];
const SCROLL_CONTEXT_KEYS = ['scrollItemUid', 'scrollEvidence', 'hostScrollLedgerRevision', 'npcId', 'distanceM', 'npcEvidence'];

export function listBranchesForClass(baseClass) {
  try {
    const moduleBaseClass = isStrictString(baseClass) ? normalizeModuleClassId(baseClass) : null;
    if (moduleBaseClass === null) return FAIL('INVALID_BASE_CLASS');
    const branches = Object.values(PROMOTION_BRANCHES)
      .filter((b) => b.baseClass === moduleBaseClass)
      .map((b) => Object.freeze({ ...b }));
    return Object.freeze({
      ok: true,
      baseClass: moduleBaseClass,
      moduleBaseClass,
      hostBaseClass: MODULE_CLASS_TO_HOST_CLASS[moduleBaseClass],
      branches: Object.freeze(branches),
    });
  } catch {
    return FAIL('FAIL_CLOSED_EXCEPTION');
  }
}

export function createCharacterClassState(rawInput) {
  try {
    const snap = snapshotExactObject(rawInput, ['accountId', 'characterId', 'baseClass']);
    if (!snap.ok) return FAIL(snap.error === 'INVALID_OBJECT' ? 'INVALID_INPUT' : snap.error, snap.detail ?? null);
    const { accountId, characterId } = snap.value;
    if (!isStrictString(accountId)) return FAIL('INVALID_ACCOUNT_ID');
    if (!isStrictString(characterId)) return FAIL('INVALID_CHARACTER_ID');
    // 호스트형 'ranger' 도 받아 모듈형 'archer' 로 정규화한다.
    const baseClass = isStrictString(snap.value.baseClass)
      ? normalizeModuleClassId(snap.value.baseClass)
      : null;
    if (baseClass === null) return FAIL('INVALID_BASE_CLASS');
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
        consumedReceiptIds: [],
        consumedScrollItemUids: [],
        history: [],
      },
      'CHARACTER_CLASS_CREATED',
      {
        kind: 'CREATE_CHARACTER_CLASS',
        accountId,
        characterId,
        baseClass,
        moduleBaseClass: baseClass,
        hostBaseClass: MODULE_CLASS_TO_HOST_CLASS[baseClass],
        expectedRevision: null,
        hostRevision: null,
        nextRevision: 0,
        txId: null,
        fromBranchId: null,
        toBranchId: null,
        fromTier: null,
        toTier: 0,
        historyLengthBefore: null,
        historyLengthAfter: 0,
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
    const vh = validateHostContext(rawInput, vs.state, { inputKeys: ['branchId'], contextKeys: QUEST_CONTEXT_KEYS });
    if (!vh.ok) return FAIL(vh.error, vh.detail ?? null);
    const { branchId } = vh.input;
    const ctx = vh.context;
    if (!isStrictString(branchId)) return FAIL('INVALID_BRANCH_ID');
    if (!Object.prototype.hasOwnProperty.call(PROMOTION_BRANCHES, branchId)) return FAIL('UNKNOWN_BRANCH_ID', branchId);

    const s = vs.state;
    const branch = PROMOTION_BRANCHES[branchId];
    if (branch.baseClass !== s.baseClass) return FAIL('BRANCH_CLASS_MISMATCH', `${s.baseClass}->${branch.id}`);
    if (s.promotionTier !== 0 || s.locked) return FAIL('ALREADY_PROMOTED_USE_CHANGE_SCROLL');

    const quest = validateQuestEvidence(ctx, s, {
      branchId: branch.id, fromTier: 0, toTier: 1,
      canonicalQuestId: PROMOTION_QUEST_IDS[branch.id],
    });
    if (!quest.ok) return FAIL(quest.error, quest.detail ?? null);
    const npc = validateNpcEvidence(ctx, s, {
      fromBranchId: null, targetBranchId: branch.id, fromTier: 0, toTier: 1,
    });
    if (!npc.ok) return FAIL(npc.error, npc.detail ?? null);

    return candidateResult(
      nextState(s, ctx, {
        kind: 'PROMOTE_TIER_1',
        fromBranchId: null, toBranchId: branch.id, fromTier: 0, toTier: 1,
        questId: quest.questId, questReceiptId: quest.questReceiptId,
        npcId: npc.npcId, distanceM: npc.distanceM,
      }),
      'PROMOTED_TIER_1',
      {
        ...hostCasBase(ctx, s, 'PROMOTE_CHARACTER'),
        branchId: branch.id,
        fromBranchId: null,
        toBranchId: branch.id,
        fromTier: 0,
        toTier: 1,
        questId: quest.questId,
        questReceiptId: quest.questReceiptId,
        npcId: npc.npcId,
        distanceM: npc.distanceM,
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
      contextKeys: QUEST_CONTEXT_KEYS,
    });
    if (!vh.ok) return FAIL(vh.error, vh.detail ?? null);
    const ctx = vh.context;

    const s = vs.state;
    if (s.promotionTier !== 1 || !s.branchId) return FAIL('INVALID_CURRENT_TIER', s.promotionTier);

    const quest = validateQuestEvidence(ctx, s, {
      branchId: s.branchId, fromTier: 1, toTier: 2,
      canonicalQuestId: FINAL_PROMOTION_QUEST_IDS[s.branchId],
    });
    if (!quest.ok) return FAIL(quest.error, quest.detail ?? null);
    const npc = validateNpcEvidence(ctx, s, {
      fromBranchId: s.branchId, targetBranchId: s.branchId, fromTier: 1, toTier: 2,
    });
    if (!npc.ok) return FAIL(npc.error, npc.detail ?? null);

    const branch = PROMOTION_BRANCHES[s.branchId];
    return candidateResult(
      nextState(s, ctx, {
        kind: 'ADVANCE_FINAL',
        fromBranchId: s.branchId, toBranchId: s.branchId, fromTier: 1, toTier: 2,
        questId: quest.questId, questReceiptId: quest.questReceiptId,
        npcId: npc.npcId, distanceM: npc.distanceM,
      }),
      'PROMOTED_FINAL_TIER',
      {
        ...hostCasBase(ctx, s, 'ADVANCE_FINAL_PROMOTION'),
        branchId: s.branchId,
        fromBranchId: s.branchId,
        toBranchId: s.branchId,
        fromTier: 1,
        toTier: branch.finalTier,
        questId: quest.questId,
        questReceiptId: quest.questReceiptId,
        npcId: npc.npcId,
        distanceM: npc.distanceM,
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
      contextKeys: SCROLL_CONTEXT_KEYS,
    });
    if (!vh.ok) return FAIL(vh.error, vh.detail ?? null);
    const { targetBranchId } = vh.input;
    const ctx = vh.context;
    if (!isStrictString(targetBranchId)) return FAIL('INVALID_BRANCH_ID');
    if (!Object.prototype.hasOwnProperty.call(PROMOTION_BRANCHES, targetBranchId)) return FAIL('UNKNOWN_BRANCH_ID');

    const s = vs.state;
    const target = PROMOTION_BRANCHES[targetBranchId];
    if (s.promotionTier < 1 || !s.branchId) return FAIL('NOT_YET_PROMOTED');
    if (target.baseClass !== s.baseClass) return FAIL('BRANCH_CLASS_MISMATCH');
    if (target.id === s.branchId) return FAIL('SAME_BRANCH_NO_CHANGE');

    const scroll = validateScrollEvidence(ctx, s, {
      fromBranchId: s.branchId, targetBranchId: target.id, fromTier: s.promotionTier,
    });
    if (!scroll.ok) return FAIL(scroll.error, scroll.detail ?? null);
    const npc = validateNpcEvidence(ctx, s, {
      fromBranchId: s.branchId, targetBranchId: target.id,
      fromTier: s.promotionTier, toTier: 1,
    });
    if (!npc.ok) return FAIL(npc.error, npc.detail ?? null);

    return candidateResult(
      nextState(s, ctx, {
        kind: 'CHANGE_BRANCH',
        fromBranchId: s.branchId, toBranchId: target.id,
        fromTier: s.promotionTier, toTier: 1,
        scrollItemUid: scroll.scrollItemUid,
        scrollOwnedQty: scroll.ownedQty,
        scrollRemainingQty: scroll.remainingQty,
        scrollExternalTransitions: scroll.externalTransitions,
        scrollExternalLedgerRevision: scroll.externalLedgerRevision,
        npcId: npc.npcId, distanceM: npc.distanceM,
      }),
      'PROMOTION_CHANGED',
      {
        ...hostCasBase(ctx, s, 'CHANGE_PROMOTION_WITH_SCROLL'),
        previousBranchId: s.branchId,
        targetBranchId: target.id,
        fromBranchId: s.branchId,
        toBranchId: target.id,
        fromTier: s.promotionTier,
        toTier: 1,
        scrollItemUid: scroll.scrollItemUid,
        scrollItemId: CHANGE_SCROLL_ITEM_ID,
        scrollOwnedQty: scroll.ownedQty,
        scrollConsumedQty: scroll.consumedQty,
        scrollRemainingQty: scroll.remainingQty,
        scrollExternalTransitions: Object.freeze(
          scroll.externalTransitions.map((receipt) => Object.freeze({ ...receipt })),
        ),
        scrollExternalTransitionReceiptIds: Object.freeze(
          scroll.externalTransitions.map((receipt) => receipt.receiptId),
        ),
        // 호스트는 자기 스택 원장에서 prior→latest revision 구간과
        // 위 영수증 id 들을 정확히 한 번 대조·소비해야 한다. 전이가
        // 없으면 prior 와 latest 가 같아야 하며(첫 사용/레거시는
        // prior=null 이고 latest 가 새 결속 기준이 된다).
        scrollPriorExternalLedgerRevision: scroll.priorExternalLedgerRevision,
        scrollExternalLedgerRevision: scroll.externalLedgerRevision,
        scrollExternalTransitionCount: scroll.externalTransitions.length,
        scrollExternalLedgerRevisionScope: 'per_uid_stack',
        npcId: npc.npcId,
        distanceM: npc.distanceM,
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
