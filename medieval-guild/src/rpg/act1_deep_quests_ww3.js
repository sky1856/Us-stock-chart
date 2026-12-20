// act1_deep_quests_ww3.js — WW3: 1막 장편 스토리 후반부 연계 퀘스트 체인
// 지옥 황무지(q7 완료) → 카타콤 상층 → 카타콤 심층 → 잊힌 성소 → 여신에게 귀환.
// RR1(act1_long_quests_v44) q8/blood_lord 완료 기록을 대체하지 않는 연계 체인이다.
// 순수 데이터 + 검증/계획 함수. DOM/Math.random 없음. 오염 입력 fail-closed.
// 숫자(보상·수량·레벨)는 테스트 가설이며 본편 통합·밸런스·실기기 미검증.

export const VERIFICATION_LEVELS = Object.freeze({
  DATA: 'data-module-only',
  INTEGRATION: 'main-game-integration-unverified',
  DEVICE: 'real-device-unverified',
});

export const DEEP_ZONE_ORDER = Object.freeze([
  'hell_wasteland', 'catacombs_upper', 'catacombs_deep', 'forgotten_sanctuary',
]);
const ZONE_SET = new Set(DEEP_ZONE_ORDER);

export const DEEP_NPC_IDS = Object.freeze([
  'hell_gate_warden', 'catacomb_lamplighter', 'sanctuary_keeper', 'choco_goddess', 'bran',
]);
const NPC_SET = new Set(DEEP_NPC_IDS);

export const DEEP_ITEM_IDS = Object.freeze([
  'hell_ember', 'catacomb_key_shard', 'funeral_salt', 'sanctuary_salt_relic', 'keeper_letter',
]);
const ITEM_SET = new Set(DEEP_ITEM_IDS);

export const DEEP_ENEMY_IDS = Object.freeze([
  'hell_hound', 'salt_wraith', 'catacomb_acolyte', 'catacomb_warden', 'sanctuary_guardian',
]);
const ENEMY_SET = new Set(DEEP_ENEMY_IDS);

// RR1과의 연계 규격: q7 완료 뒤 해금, q8(blood_lord) 완료 기록은 그대로 별도.
// 이 체인 완료가 boss_defeat:blood_lord 를 만들거나 대체하면 안 된다.
export const DEEP_ENTRY = Object.freeze({
  requiresStageId: 'q7_hell_wasteland',
  sourceChainId: 'act1_salt_of_arden',
  doesNotReplaceBossDefeatRecord: 'boss_defeat:blood_lord',
  finaleStageId: 'd6_relic_return',
  completionRecord: 'deep_quest:sanctuary_salt_relic_returned',
});

export const OBJECTIVE_TYPES = Object.freeze({
  talk: 'npc', collect: 'item', deliver: 'item', defeat: 'enemy', reach: 'zone',
});

export const DEEP_LIMITS = Object.freeze({
  minStages: 6, maxStages: 6,
  maxObjectivesPerStage: 3,
  maxQuantity: 30,
  maxRewardSilver: 400, maxRewardXp: 1500,
  minLevel: 10, maxLevel: 20,
  maxTotalSilver: 1500, maxTotalXp: 6000,
});

export const ACT1_DEEP_CHAIN = Object.freeze({
  id: 'act1_catacomb_sanctuary',
  act: 1,
  title: '카타콤 심층과 잊힌 성소',
  entry: DEEP_ENTRY,
  stages: Object.freeze([
    { id: 'd1_warden_warning', stage: 1, zone: 'hell_wasteland', giver: 'hell_gate_warden',
      title: '문지기의 경고', requires: [],
      objectives: [{ type: 'talk', target: 'hell_gate_warden', quantity: 1 },
                   { type: 'collect', target: 'hell_ember', quantity: 2 }],
      reward: { silver: 80, xp: 500 }, minLevel: 10 },
    { id: 'd2_catacomb_descent', stage: 2, zone: 'catacombs_upper', giver: 'catacomb_lamplighter',
      title: '등불을 든 자', requires: ['d1_warden_warning'],
      objectives: [{ type: 'reach', target: 'catacombs_upper', quantity: 1 },
                   { type: 'defeat', target: 'salt_wraith', quantity: 6 },
                   { type: 'collect', target: 'catacomb_key_shard', quantity: 3 }],
      reward: { silver: 140, xp: 700 }, minLevel: 11 },
    { id: 'd3_funeral_salt', stage: 3, zone: 'catacombs_upper', giver: 'catacomb_lamplighter',
      title: '장례의 소금', requires: ['d2_catacomb_descent'],
      objectives: [{ type: 'collect', target: 'funeral_salt', quantity: 5 },
                   { type: 'defeat', target: 'catacomb_acolyte', quantity: 5 }],
      reward: { silver: 180, xp: 850 }, minLevel: 12 },
    { id: 'd4_deep_warden', stage: 4, zone: 'catacombs_deep', giver: 'sanctuary_keeper',
      title: '심층의 파수꾼', requires: ['d3_funeral_salt'],
      objectives: [{ type: 'reach', target: 'catacombs_deep', quantity: 1 },
                   { type: 'defeat', target: 'catacomb_warden', quantity: 1 }],
      reward: { silver: 260, xp: 1100 }, minLevel: 13 },
    { id: 'd5_forgotten_sanctuary', stage: 5, zone: 'forgotten_sanctuary', giver: 'sanctuary_keeper',
      title: '잊힌 성소의 수호자', requires: ['d4_deep_warden'],
      objectives: [{ type: 'talk', target: 'sanctuary_keeper', quantity: 1 },
                   { type: 'defeat', target: 'sanctuary_guardian', quantity: 1 },
                   { type: 'collect', target: 'sanctuary_salt_relic', quantity: 1 }],
      reward: { silver: 320, xp: 1300 }, minLevel: 14 },
    { id: 'd6_relic_return', stage: 6, zone: 'forgotten_sanctuary', giver: 'choco_goddess',
      title: '성물 귀환', requires: ['d5_forgotten_sanctuary'],
      objectives: [{ type: 'deliver', target: 'sanctuary_salt_relic', quantity: 1 },
                   { type: 'talk', target: 'choco_goddess', quantity: 1 }],
      reward: { silver: 400, xp: 1500 }, minLevel: 14 },
  ]),
});

function snapshot(value, errors, path, depth = 0) {
  if (depth > 12) { errors.push(`${path}:too-deep`); return undefined; }
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, String(i));
      if (!d || !('value' in d)) { errors.push(`${path}[${i}]:sparse-or-accessor`); out.push(undefined); continue; }
      out.push(snapshot(d.value, errors, `${path}[${i}]`, depth + 1));
    }
    return out;
  }
  const out = {};
  for (const k of Object.keys(value)) {
    const d = Object.getOwnPropertyDescriptor(value, k);
    if (!d || !('value' in d)) { errors.push(`${path}.${k}:accessor`); continue; }
    out[k] = snapshot(d.value, errors, `${path}.${k}`, depth + 1);
  }
  return out;
}
const isStr = (v) => typeof v === 'string' && v.length > 0 && v.length <= 80;
const isIntIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

function validateObjective(o, errors, path) {
  if (!isObj(o)) { errors.push(`${path}:not-object`); return; }
  if (Object.keys(o).sort().join(',') !== 'quantity,target,type') errors.push(`${path}:keys-must-be-exact`);
  if (!isStr(o.type) || !Object.prototype.hasOwnProperty.call(OBJECTIVE_TYPES, o.type)) {
    errors.push(`${path}.type:unregistered-objective-type`); return;
  }
  const kind = OBJECTIVE_TYPES[o.type];
  const registry = kind === 'npc' ? NPC_SET : kind === 'item' ? ITEM_SET
    : kind === 'enemy' ? ENEMY_SET : ZONE_SET;
  if (!isStr(o.target) || !registry.has(o.target)) errors.push(`${path}.target:unregistered-${kind}`);
  if (!isIntIn(o.quantity, 1, DEEP_LIMITS.maxQuantity)) errors.push(`${path}.quantity:out-of-range`);
  if ((o.type === 'talk' || o.type === 'reach') && o.quantity !== 1) errors.push(`${path}.quantity:must-be-1`);
  if (o.target === 'blood_lord') errors.push(`${path}.target:blood-lord-belongs-to-rr1-finale`);
}

export function validateChain(input) {
  const errors = [];
  const chain = snapshot(input, errors, 'chain');
  if (!isObj(chain)) return { ok: false, errors: [...errors, 'chain:not-object'] };
  if (chain.id !== ACT1_DEEP_CHAIN.id) errors.push('chain.id:must-match');
  if (chain.act !== 1) errors.push('chain.act:must-be-1');
  if (!isStr(chain.title)) errors.push('chain.title:invalid');
  const e = chain.entry;
  if (!isObj(e) || Object.keys(e).length !== Object.keys(DEEP_ENTRY).length
      || Object.entries(DEEP_ENTRY).some(([k, v]) => e[k] !== v)) {
    errors.push('chain.entry:must-match-deep-entry-spec');
  }
  const stages = chain.stages;
  if (!Array.isArray(stages) || stages.length !== DEEP_LIMITS.maxStages) {
    errors.push('chain.stages:count-out-of-range');
    return { ok: false, errors };
  }
  const ids = new Set(); const seenZones = new Set(); const seenGivers = new Set();
  let prevZoneIdx = -1; let prevLevel = 0; let totalSilver = 0; let totalXp = 0;
  stages.forEach((s, i) => {
    const p = `stages[${i}]`;
    if (!isObj(s)) { errors.push(`${p}:not-object`); return; }
    if (!isStr(s.id)) errors.push(`${p}.id:invalid`);
    else if (ids.has(s.id)) errors.push(`${p}.id:duplicate`);
    else ids.add(s.id);
    if (s.stage !== i + 1) errors.push(`${p}.stage:not-contiguous`);
    if (!isStr(s.title)) errors.push(`${p}.title:invalid`);
    if (!isStr(s.zone) || !ZONE_SET.has(s.zone)) errors.push(`${p}.zone:unregistered`);
    else {
      seenZones.add(s.zone);
      const zi = DEEP_ZONE_ORDER.indexOf(s.zone);
      if (zi < prevZoneIdx) errors.push(`${p}.zone:regresses`);
      prevZoneIdx = Math.max(prevZoneIdx, zi);
    }
    if (!isStr(s.giver) || !NPC_SET.has(s.giver)) errors.push(`${p}.giver:unregistered-npc`);
    else seenGivers.add(s.giver);
    if (!isIntIn(s.minLevel, DEEP_LIMITS.minLevel, DEEP_LIMITS.maxLevel)) errors.push(`${p}.minLevel:out-of-range`);
    else {
      if (s.minLevel < prevLevel) errors.push(`${p}.minLevel:regresses`);
      prevLevel = Math.max(prevLevel, s.minLevel);
    }
    if (!Array.isArray(s.requires)) errors.push(`${p}.requires:not-array`);
    else {
      // 선형 체인: 첫 단계는 빈 배열, 이후는 직전 단계 정확히 1개.
      const expected = i === 0 ? [] : [stages[i - 1] && stages[i - 1].id];
      if (s.requires.length !== expected.length || s.requires.some((r, j) => r !== expected[j])) {
        errors.push(`${p}.requires:must-be-previous-stage-only`);
      }
    }
    if (!Array.isArray(s.objectives) || s.objectives.length < 1
        || s.objectives.length > DEEP_LIMITS.maxObjectivesPerStage) {
      errors.push(`${p}.objectives:count-out-of-range`);
    } else {
      const seen = new Set();
      s.objectives.forEach((o, j) => {
        validateObjective(o, errors, `${p}.objectives[${j}]`);
        const key = isObj(o) ? `${o.type}:${o.target}` : `bad${j}`;
        if (seen.has(key)) errors.push(`${p}.objectives[${j}]:duplicate`);
        seen.add(key);
      });
    }
    if (!isObj(s.reward) || Object.keys(s.reward).sort().join(',') !== 'silver,xp'
        || !isIntIn(s.reward.silver, 0, DEEP_LIMITS.maxRewardSilver)
        || !isIntIn(s.reward.xp, 0, DEEP_LIMITS.maxRewardXp)) {
      errors.push(`${p}.reward:out-of-range`);
    } else { totalSilver += s.reward.silver; totalXp += s.reward.xp; }
  });
  for (const z of DEEP_ZONE_ORDER) if (!seenZones.has(z)) errors.push(`chain.zones:missing-${z}`);
  for (const n of ['hell_gate_warden', 'catacomb_lamplighter', 'sanctuary_keeper', 'choco_goddess']) {
    if (!seenGivers.has(n)) errors.push(`chain.givers:missing-${n}`);
  }
  if (totalSilver > DEEP_LIMITS.maxTotalSilver) errors.push('chain.reward:total-silver-over-cap');
  if (totalXp > DEEP_LIMITS.maxTotalXp) errors.push('chain.reward:total-xp-over-cap');
  const finale = stages[stages.length - 1];
  if (!isObj(finale) || finale.id !== DEEP_ENTRY.finaleStageId
      || !Array.isArray(finale.objectives)
      || !finale.objectives.some((o) => isObj(o) && o.type === 'deliver' && o.target === 'sanctuary_salt_relic' && o.quantity === 1)) {
    errors.push('chain.finale:must-deliver-sanctuary-salt-relic');
  }
  return { ok: errors.length === 0, errors };
}

export function availableStages(input) {
  const errors = [];
  const state = snapshot(input, errors, 'state');
  if (!isObj(state)) return { ok: false, errors: [...errors, 'state:not-object'], available: [] };
  if (state.entryStageCompleted !== true) errors.push('state.entry:q7-not-completed');
  if (!Array.isArray(state.completedStageIds)) errors.push('state.completedStageIds:not-array');
  const done = new Set();
  if (Array.isArray(state.completedStageIds)) {
    for (const id of state.completedStageIds) {
      if (!isStr(id) || !ACT1_DEEP_CHAIN.stages.some((s) => s.id === id)) {
        errors.push(`state.completedStageIds:unregistered-${String(id)}`);
      } else if (done.has(id)) errors.push(`state.completedStageIds:duplicate-${id}`);
      else done.add(id);
    }
    // 위조 완료 거부: 완료 집합은 체인 접두사여야 한다.
    ACT1_DEEP_CHAIN.stages.forEach((s, i) => {
      if (done.has(s.id) && i > 0 && !done.has(ACT1_DEEP_CHAIN.stages[i - 1].id)) {
        errors.push(`state.completedStageIds:gap-before-${s.id}`);
      }
    });
  }
  if (errors.length) return { ok: false, errors, available: [] };
  const next = ACT1_DEEP_CHAIN.stages.find((s) => !done.has(s.id));
  return { ok: true, errors: [], available: next ? [next.id] : [],
    chainComplete: !next, completionRecord: next ? null : DEEP_ENTRY.completionRecord };
}

// 보상 지급 계획: 영수증 1회, 재접속/중복 클릭 시 0. 완료·영수증 원자 저장 명시.
export function planStageReward(input) {
  const errors = [];
  const req = snapshot(input, errors, 'request');
  if (!isObj(req)) return { ok: false, errors: [...errors, 'request:not-object'], payout: null };
  const stage = ACT1_DEEP_CHAIN.stages.find((s) => s.id === req.stageId);
  if (!stage) errors.push('request.stageId:unregistered');
  if (!Array.isArray(req.claimedReceiptIds)
      || req.claimedReceiptIds.some((id) => !isStr(id))) {
    errors.push('request.claimedReceiptIds:invalid');
  }
  if (errors.length) return { ok: false, errors, payout: null };
  const receiptId = `deep_quest_reward:${stage.id}`;
  if (req.claimedReceiptIds.includes(receiptId)) {
    return { ok: true, errors: [], payout: { silver: 0, xp: 0, receiptId, alreadyClaimed: true } };
  }
  return { ok: true, errors: [], payout: {
    silver: stage.reward.silver, xp: stage.reward.xp, receiptId, alreadyClaimed: false,
    idempotencyKey: receiptId,
    atomicSaveWith: ['claimedReceiptIds', 'completedStageIds'],
  } };
}
