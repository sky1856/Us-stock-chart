// QQ3 — 1막 아르덴 성 → 2막 항구 요새 출항 전환·퀘스트 브리지 데이터 (순수 모듈)
// OO3(act2_harbor_data) NPC/퀘스트 id와 연결. DOM/Math.random 없음.
// 수치는 테스트 가설이며 로드/렌더/판정/밸런스 검증이 아니다. 실제 지급·저장은 본편 몫.

export const VERIFICATION_LEVELS = Object.freeze({
  DATA_DEFINITION: 'data_definition', LOAD: 'load', RENDER: 'render', JUDGMENT: 'judgment',
});
export const MODULE_VERIFICATION = Object.freeze({
  level: VERIFICATION_LEVELS.DATA_DEFINITION,
  loadVerified: false, renderVerified: false, judgmentVerified: false,
  balanceVerified: false, numbersAreTestHypotheses: true,
});

const F = (o) => Object.freeze(o);
const FA = (a) => Object.freeze(a.map((x) => (x && typeof x === 'object' ? F(x) : x)));

// 등록 목록(명시): 여기 없는 id/유형/상태는 fail-closed 거부.
export const BRIDGE_ID = 'act1_to_act2_departure';
export const FROM_ZONE_ID = 'arden_castle_town'; // OO3 HARBOR.connectsFrom
export const TO_ZONE_ID = 'act2_harbor';          // OO3 HARBOR.id
export const CAPTAIN_NPC_ID = 'captain_sella';
// 본편 대조: medieval-guild/src/act_boss_3d_kit.js BOSS_KITS act:1 = blood_lord(피의 군주).
export const MAIN_ACT_BOSS_IDS = F({ 1: 'blood_lord', 2: 'fallen_archbishop', 3: 'abyss_avatar' });
export const ACT1_BOSS_ID = MAIN_ACT_BOSS_IDS[1];
export const HARBOR_NPC_IDS = FA(['harbormaster_bren', 'salt_merchant_ila', 'shipwright_tomas', 'lighthouse_keeper_mara']);
export const HARBOR_QUEST_IDS = FA(['harbor_arrival', 'dim_lighthouse', 'salt_for_the_fleet', 'bell_beyond_light']);
export const ARRIVAL_QUEST_ID = 'harbor_arrival';
export const MIN_DEPARTURE_LEVEL = 12; // OO3 harbor_arrival.minLevel과 동일
export const REWARD_ITEM_IDS = FA(['gray_salt_pouch', 'salted_ration', 'brine_tonic']);
export const REWARD_CAPS = F({ silver: 500, xp: 1000 });

export const CAPTAIN_NPC = F({
  id: CAPTAIN_NPC_ID, nameKo: '선장 셀라', nameEn: 'Captain Sella',
  role: 'quest_giver', zoneId: FROM_ZONE_ID,
  services: FA(['quest', 'travel']),
  dialogue: FA([
    '아르덴의 종이 멎었으니, 이제 소금바람이 부르는 쪽으로 갑시다.',
    '항구에 닿으면 항만장 브렌을 찾으세요. 내 인장을 보여 주면 됩니다.',
  ]),
});

// 출항 조건: 전부 충족해야 ready. objectiveId는 본편 목표 추적 키.
export const DEPARTURE_CONDITIONS = FA([
  { objectiveId: 'defeat_act1_boss', type: 'defeat', targetId: ACT1_BOSS_ID, count: 1 },
  { objectiveId: 'talk_captain_sella', type: 'talk', targetId: CAPTAIN_NPC_ID, count: 1 },
  { objectiveId: 'reach_departure_level', type: 'level', targetId: null, count: MIN_DEPARTURE_LEVEL },
]);
export const CONDITION_TYPES = F({ defeat: 'enemy', talk: 'npc', level: 'none' });
export const REQUIRED_OBJECTIVE_IDS = FA(['defeat_act1_boss', 'talk_captain_sella', 'reach_departure_level']);
// 목표 ID별 기대 유형·대상·수량 동시 대조표(닷 반례: defeat_act1_boss를 talk/선장으로 바꿔도 통과 금지).
export const EXPECTED_CONDITIONS = F({
  defeat_act1_boss: F({ type: 'defeat', targetId: ACT1_BOSS_ID, count: 1 }),
  talk_captain_sella: F({ type: 'talk', targetId: CAPTAIN_NPC_ID, count: 1 }),
  reach_departure_level: F({ type: 'level', targetId: null, count: MIN_DEPARTURE_LEVEL }),
});

// 상태 전이: locked→ready→boarded→arrived→completed. 역행·건너뛰기 금지.
export const BRIDGE_STATES = FA(['locked', 'ready', 'boarded', 'arrived', 'completed']);
export const STATE_TRANSITIONS = F({
  locked: FA(['ready']), ready: FA(['boarded']), boarded: FA(['arrived']),
  arrived: FA(['completed']), completed: FA([]),
});

// 대화/보상 브리지: 도착 시 항만장에게 인계, harbor_arrival 활성화.
// rewardReceiptId로 본편이 원자 저장해 재접속 중복 지급 방지(모듈은 계획만).
export const BRIDGE = F({
  id: BRIDGE_ID, fromZoneId: FROM_ZONE_ID, toZoneId: TO_ZONE_ID,
  captainNpcId: CAPTAIN_NPC_ID, handoffNpcId: 'harbormaster_bren',
  activatesQuestId: ARRIVAL_QUEST_ID,
  minLevel: MIN_DEPARTURE_LEVEL,
  conditions: DEPARTURE_CONDITIONS,
  reward: F({ silver: 150, xp: 400, itemIds: FA(['salted_ration']) }),
  rewardReceiptId: 'receipt_act1_to_act2_departure',
  verification: MODULE_VERIFICATION,
});

// 항해 영수증 규격: state 문자열만으로 보상 금지. 본편은 출항 시 boardedSeq,
// 도착 시 arrivedSeq(>boardedSeq)를 같은 영수증에 원자 저장하고, 보상 지급과
// claimedReceiptIds 추가를 같은 저장에 묶어야 한다(재접속·재시도 중복 차단).
export const VOYAGE_RECEIPT_SPEC = F({
  bridgeId: BRIDGE_ID, fromZoneId: FROM_ZONE_ID, toZoneId: TO_ZONE_ID,
  rewardReceiptId: BRIDGE.rewardReceiptId,
  requiredForStates: FA(['boarded', 'arrived', 'completed']),
  arrivedRequiredForStates: FA(['arrived', 'completed']),
});

// 완료·수령 원자 규격(닷 보완2): completed 전이와 claimedReceiptIds 추가는
// 보상 지급과 같은 저장에 묶어야 한다. completed인데 미수령이면 정상 완료로
// 반환하지 않고 복구(recovery) 대상으로 보상 계획을 다시 내며, 수령됐는데
// arrived에 머물면 재지급 없이 completed로 복구한다. 도착 전 수령은 위조 거부.
export const COMPLETION_CLAIM_SPEC = F({
  atomicSaveWith: FA(['claimedReceiptIds', 'state', 'voyageReceipt']),
  completedRequiresClaimedReceipt: true,
  recoveryKinds: FA(['completed_unclaimed_reward', 'claimed_before_completed']),
});

// ---- fail-closed 검증 (descriptor 스냅샷: 던지는 getter·접근자 거부) ----
const isId = (v) => typeof v === 'string' && /^[a-z][a-z0-9_]*$/.test(v);
function snap(v, depth) {
  if (depth > 6) return undefined;
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (Array.isArray(v)) {
    const out = [];
    for (let i = 0; i < v.length; i++) {
      const d = Object.getOwnPropertyDescriptor(v, i);
      if (!d || !('value' in d)) return undefined; // sparse/accessor
      const s = snap(d.value, depth + 1);
      if (s === undefined) return undefined;
      out.push(s);
    }
    return out;
  }
  if (typeof v === 'object') {
    const out = {};
    for (const k of Object.keys(v)) {
      const d = Object.getOwnPropertyDescriptor(v, k);
      if (!d || !('value' in d)) return undefined;
      const s = snap(d.value, depth + 1);
      if (s === undefined) return undefined;
      out[k] = s;
    }
    return out;
  }
  return undefined;
}
const inList = (list, v) => typeof v === 'string' && list.indexOf(v) !== -1;

export function validateBridgeData(data) {
  const errors = [];
  const d = snap(data === undefined ? BRIDGE : data, 0);
  if (!d || typeof d !== 'object' || Array.isArray(d)) return F({ ok: false, errors: FA(['bridge:not-plain-object']) });
  if (d.id !== BRIDGE_ID) errors.push('bridge:id-mismatch');
  if (d.fromZoneId !== FROM_ZONE_ID) errors.push('bridge:from-zone-mismatch');
  if (d.toZoneId !== TO_ZONE_ID) errors.push('bridge:to-zone-mismatch');
  if (d.captainNpcId !== CAPTAIN_NPC_ID) errors.push('bridge:captain-mismatch');
  if (!inList(HARBOR_NPC_IDS, d.handoffNpcId)) errors.push('bridge:handoff-npc-unregistered');
  if (!inList(HARBOR_QUEST_IDS, d.activatesQuestId) || d.activatesQuestId !== ARRIVAL_QUEST_ID) errors.push('bridge:quest-mismatch');
  if (d.minLevel !== MIN_DEPARTURE_LEVEL) errors.push('bridge:min-level-mismatch');
  if (!isId(d.rewardReceiptId)) errors.push('bridge:bad-receipt-id');
  // 조건: 필수 목표 전부 + 유형/대상 대조
  if (!Array.isArray(d.conditions) || d.conditions.length === 0) errors.push('conditions:empty');
  else {
    const seen = new Set();
    for (const c of d.conditions) {
      if (!c || typeof c !== 'object') { errors.push('condition:not-object'); continue; }
      if (!inList(REQUIRED_OBJECTIVE_IDS, c.objectiveId)) errors.push(`condition:unregistered:${String(c.objectiveId)}`);
      if (seen.has(c.objectiveId)) errors.push(`condition:duplicate:${c.objectiveId}`);
      seen.add(c.objectiveId);
      if (!Object.prototype.hasOwnProperty.call(CONDITION_TYPES, c.type)) errors.push(`condition:unregistered-type:${String(c.type)}`);
      const exp = Object.prototype.hasOwnProperty.call(EXPECTED_CONDITIONS, c.objectiveId) ? EXPECTED_CONDITIONS[c.objectiveId] : null;
      if (exp) {
        if (c.type !== exp.type) errors.push(`condition:type-mismatch:${c.objectiveId}`);
        if (c.targetId !== exp.targetId) errors.push(`condition:target-mismatch:${c.objectiveId}`);
        if (c.count !== exp.count) errors.push(`condition:count-mismatch:${c.objectiveId}`);
      }
      const keys = Object.keys(c).sort().join(',');
      if (keys !== 'count,objectiveId,targetId,type') errors.push(`condition:bad-keys:${String(c.objectiveId)}`);
      if (!Number.isSafeInteger(c.count) || c.count < 1 || c.count > 100) errors.push('condition:bad-count');
    }
    for (const req of REQUIRED_OBJECTIVE_IDS) if (!seen.has(req)) errors.push(`condition:missing-required:${req}`);
  }
  // 보상: 상한·등록 아이템만
  const r = d.reward;
  if (!r || typeof r !== 'object') errors.push('reward:missing');
  else {
    if (!Number.isSafeInteger(r.silver) || r.silver < 0 || r.silver > REWARD_CAPS.silver) errors.push('reward:silver-out-of-cap');
    if (!Number.isSafeInteger(r.xp) || r.xp < 0 || r.xp > REWARD_CAPS.xp) errors.push('reward:xp-out-of-cap');
    if (!Array.isArray(r.itemIds)) errors.push('reward:items-not-array');
    else for (const it of r.itemIds) if (!inList(REWARD_ITEM_IDS, it)) errors.push(`reward:item-unregistered:${String(it)}`);
  }
  return F({ ok: errors.length === 0, errors: FA(errors) });
}

export function validateTransition(from, to) {
  if (!inList(BRIDGE_STATES, from) || !inList(BRIDGE_STATES, to)) return F({ ok: false, errors: FA(['transition:unregistered-state']) });
  const allowed = STATE_TRANSITIONS[from];
  return allowed.indexOf(to) !== -1
    ? F({ ok: true, errors: FA([]) })
    : F({ ok: false, errors: FA([`transition:illegal:${from}->${to}`]) });
}

// 출항 계획(순수): player={level, defeatedBossIds, talkedNpcIds, state, claimedReceiptIds}
// 조건 미충족이면 locked 유지·미충족 목록 반환. 보상 계획은 arrived에서 1회만.
export function planDeparture(player) {
  const p = snap(player, 0);
  const fail = (errors) => F({ ok: false, state: 'locked', unmet: FA([]), rewardPlan: null, recovery: null, errors: FA(errors) });
  if (!p || typeof p !== 'object' || Array.isArray(p)) return fail(['player:not-plain-object']);
  if (!inList(BRIDGE_STATES, p.state)) return fail(['player:unregistered-state']);
  if (!Number.isSafeInteger(p.level) || p.level < 1 || p.level > 100) return fail(['player:bad-level']);
  const idList = (v, kind) => {
    if (!Array.isArray(v)) return null;
    for (const x of v) if (!isId(x)) return null;
    if (new Set(v).size !== v.length) return null;
    return v;
  };
  const defeated = idList(p.defeatedBossIds); const talked = idList(p.talkedNpcIds); const claimed = idList(p.claimedReceiptIds);
  if (!defeated || !talked || !claimed) return fail(['player:bad-id-list']);
  // 항해 영수증 근거 검증(boarded 이상 필수, arrived 이상은 도착 기록 필수)
  const vr = p.voyageReceipt;
  const needsVoyage = inList(VOYAGE_RECEIPT_SPEC.requiredForStates, p.state);
  const needsArrival = inList(VOYAGE_RECEIPT_SPEC.arrivedRequiredForStates, p.state);
  if (needsVoyage) {
    if (!vr || typeof vr !== 'object' || Array.isArray(vr)) return fail(['player:missing-voyage-receipt']);
    if (!isId(vr.id)) return fail(['player:bad-voyage-receipt-id']);
    if (vr.bridgeId !== BRIDGE_ID || vr.fromZoneId !== FROM_ZONE_ID || vr.toZoneId !== TO_ZONE_ID) return fail(['player:voyage-receipt-route-mismatch']);
    if (vr.rewardReceiptId !== BRIDGE.rewardReceiptId) return fail(['player:voyage-receipt-reward-mismatch']);
    if (!Number.isSafeInteger(vr.boardedSeq) || vr.boardedSeq < 1) return fail(['player:bad-boarded-seq']);
    if (needsArrival && (!Number.isSafeInteger(vr.arrivedSeq) || vr.arrivedSeq <= vr.boardedSeq)) return fail(['player:bad-arrived-seq']);
    if (!needsArrival && vr.arrivedSeq !== null && vr.arrivedSeq !== undefined) return fail(['player:arrived-seq-before-arrival']);
  } else if (vr !== null && vr !== undefined) return fail(['player:voyage-receipt-before-boarding']);
  if (claimed.indexOf(BRIDGE.rewardReceiptId) !== -1 && !needsArrival) return fail(['player:claimed-before-arrival']);
  const unmet = [];
  if (defeated.indexOf(ACT1_BOSS_ID) === -1) unmet.push('defeat_act1_boss');
  if (talked.indexOf(CAPTAIN_NPC_ID) === -1) unmet.push('talk_captain_sella');
  if (p.level < MIN_DEPARTURE_LEVEL) unmet.push('reach_departure_level');
  if (p.state === 'locked' && unmet.length) return F({ ok: true, state: 'locked', unmet: FA(unmet), rewardPlan: null, recovery: null, errors: FA([]) });
  if (p.state === 'locked') return F({ ok: true, state: 'ready', unmet: FA([]), rewardPlan: null, recovery: null, errors: FA([]) });
  if (unmet.length) return fail(['player:state-ahead-of-conditions']); // 위조 상태 거부
  const isClaimed = claimed.indexOf(BRIDGE.rewardReceiptId) !== -1;
  const rewardPlan = () => F({ receiptId: BRIDGE.rewardReceiptId, voyageReceiptId: vr.id, idempotencyKey: `${BRIDGE.rewardReceiptId}:${vr.id}`, nextState: 'completed', claimReceiptId: BRIDGE.rewardReceiptId, atomicSaveWith: COMPLETION_CLAIM_SPEC.atomicSaveWith, silver: BRIDGE.reward.silver, xp: BRIDGE.reward.xp, itemIds: BRIDGE.reward.itemIds, activatesQuestId: ARRIVAL_QUEST_ID, handoffNpcId: BRIDGE.handoffNpcId });
  if (p.state === 'arrived' && !isClaimed) {
    return F({ ok: true, state: 'arrived', unmet: FA([]), rewardPlan: rewardPlan(), recovery: null, errors: FA([]) });
  }
  // 불일치 복구: completed+미수령은 보상 복구 계획, arrived+수령은 무지급 완료 복구.
  if (p.state === 'completed' && !isClaimed) {
    return F({ ok: true, state: 'completed', unmet: FA([]), rewardPlan: rewardPlan(),
      recovery: F({ kind: 'completed_unclaimed_reward', action: 'pay_reward_once_and_claim_atomically', receiptId: BRIDGE.rewardReceiptId, atomicSaveWith: COMPLETION_CLAIM_SPEC.atomicSaveWith }),
      errors: FA([]) });
  }
  if (p.state === 'arrived' && isClaimed) {
    return F({ ok: true, state: 'completed', unmet: FA([]), rewardPlan: null,
      recovery: F({ kind: 'claimed_before_completed', action: 'mark_completed_without_reward', receiptId: BRIDGE.rewardReceiptId, atomicSaveWith: COMPLETION_CLAIM_SPEC.atomicSaveWith }),
      errors: FA([]) });
  }
  return F({ ok: true, state: p.state, unmet: FA([]), rewardPlan: null, recovery: null, errors: FA([]) });
}
