// act1_long_quests_v44.js — RR1: 1막 장편 스토리·연계 서브퀘스트 & NPC 사연 체인
// 아르덴 성(브란·코르반·여관·길드 게시판·초코 여신) → 피의 황야 → 저주받은 숲 → 지옥 황무지.
// 순수 데이터 + 검증 함수. DOM/Math.random 없음. 오염 입력은 예외 없이 ok:false (fail-closed).
// 숫자(보상·수량·레벨)는 테스트 가설이며 본편 통합·밸런스·실기기 미검증.

export const VERIFICATION_LEVELS = Object.freeze({
  DATA: 'data-module-only',
  INTEGRATION: 'main-game-integration-unverified',
  DEVICE: 'real-device-unverified',
});

// 구역 진행 순서 (stage zoneIndex 단조 비감소 강제)
export const ACT1_ZONE_ORDER = Object.freeze([
  'arden_castle', 'blood_wasteland', 'cursed_forest', 'hell_wasteland',
]);
const ZONE_SET = new Set(ACT1_ZONE_ORDER);

// NPC/시설 등록 목록 — talk 목표·giver 는 이 목록과만 대조
export const ACT1_NPC_IDS = Object.freeze([
  'bran', 'corban', 'innkeeper_mira', 'guild_board', 'choco_goddess',
  'wasteland_scout', 'forest_hermit', 'hell_gate_warden',
]);
const NPC_SET = new Set(ACT1_NPC_IDS);

// 아이템/적 등록 목록 — collect/deliver/defeat 목표 대조용 (본편 대조 필요)
export const ACT1_ITEM_IDS = Object.freeze([
  'blood_salt_shard', 'cursed_bark', 'hell_ember', 'bran_letter',
  'corban_seal', 'goddess_offering', 'wasteland_banner',
]);
const ITEM_SET = new Set(ACT1_ITEM_IDS);
export const ACT1_ENEMY_IDS = Object.freeze([
  'blood_raider', 'salt_wraith', 'cursed_stag', 'forest_witch',
  'hell_hound', 'ember_knight', 'blood_lord',
]);
const ENEMY_SET = new Set(ACT1_ENEMY_IDS);

// 1막 완료 조건은 QQ3 출항 브리지와 하나의 본편 기록을 공유한다 (닷 7885809340).
// 본편 act_boss_3d_kit.js BOSS_KITS act 1 = 'blood_lord' (피의 군주).
// 가설 ID 'arden_gate_warlord'는 등록 목록에서 제거돼 목표 대조에서 거부된다.
// 선후: q8에서 blood_lord 처치 기록(bossDefeatRecord)을 남긴 뒤에만
// QQ3 planDeparture의 defeat_act1_boss 조건이 같은 기록으로 충족된다.
export const MAIN_ACT1_BOSS_ID = 'blood_lord';
export const ACT1_COMPLETION = Object.freeze({
  bossId: MAIN_ACT1_BOSS_ID,
  bossDefeatRecord: 'boss_defeat:blood_lord',
  sharedWith: 'act1_to_act2_bridge_v44:defeat_act1_boss',
  finaleStageId: 'q8_warlord_finale',
});

// 목표 유형 → 대상 종류. 미등록 유형(fly/constructor 등)은 거부.
export const OBJECTIVE_TYPES = Object.freeze({
  talk: 'npc', collect: 'item', deliver: 'item', defeat: 'enemy', reach: 'zone',
});

export const CHAIN_LIMITS = Object.freeze({
  minStages: 6, maxStages: 8,
  maxObjectivesPerStage: 3,
  maxQuantity: 50,
  maxRewardSilver: 500, maxRewardXp: 2000,
  minLevel: 1, maxLevel: 30,
});

// 장편 체인 1개, 8단계. 각 단계는 직전 단계를 선행으로 참조(선형 + 사연 분기 표기).
export const ACT1_LONG_CHAIN = Object.freeze({
  id: 'act1_salt_of_arden',
  act: 1,
  title: '아르덴의 소금',
  completion: ACT1_COMPLETION,
  stages: Object.freeze([
    { id: 'q1_board_notice', stage: 1, zone: 'arden_castle', giver: 'guild_board',
      title: '게시판의 붉은 의뢰', requires: [],
      objectives: [{ type: 'talk', target: 'bran', quantity: 1 }],
      reward: { silver: 20, xp: 50 }, minLevel: 1 },
    { id: 'q2_bran_letter', stage: 2, zone: 'arden_castle', giver: 'bran',
      title: '브란의 편지', requires: ['q1_board_notice'],
      objectives: [{ type: 'deliver', target: 'bran_letter', quantity: 1 },
                   { type: 'talk', target: 'innkeeper_mira', quantity: 1 }],
      reward: { silver: 30, xp: 80 }, minLevel: 2 },
    { id: 'q3_corban_seal', stage: 3, zone: 'arden_castle', giver: 'corban',
      title: '코르반의 인장', requires: ['q2_bran_letter'],
      objectives: [{ type: 'talk', target: 'corban', quantity: 1 },
                   { type: 'collect', target: 'corban_seal', quantity: 1 }],
      reward: { silver: 40, xp: 120 }, minLevel: 3 },
    { id: 'q4_goddess_offering', stage: 4, zone: 'arden_castle', giver: 'choco_goddess',
      title: '초코 여신의 공물', requires: ['q3_corban_seal'],
      objectives: [{ type: 'deliver', target: 'goddess_offering', quantity: 1 }],
      reward: { silver: 0, xp: 150 }, minLevel: 4 },
    { id: 'q5_blood_wasteland', stage: 5, zone: 'blood_wasteland', giver: 'wasteland_scout',
      title: '피의 황야 정찰', requires: ['q4_goddess_offering'],
      objectives: [{ type: 'reach', target: 'blood_wasteland', quantity: 1 },
                   { type: 'defeat', target: 'blood_raider', quantity: 8 },
                   { type: 'collect', target: 'blood_salt_shard', quantity: 5 }],
      reward: { silver: 120, xp: 400 }, minLevel: 6 },
    { id: 'q6_cursed_forest', stage: 6, zone: 'cursed_forest', giver: 'forest_hermit',
      title: '저주받은 숲의 은둔자', requires: ['q5_blood_wasteland'],
      objectives: [{ type: 'talk', target: 'forest_hermit', quantity: 1 },
                   { type: 'collect', target: 'cursed_bark', quantity: 6 },
                   { type: 'defeat', target: 'cursed_stag', quantity: 3 }],
      reward: { silver: 180, xp: 650 }, minLevel: 8 },
    { id: 'q7_hell_wasteland', stage: 7, zone: 'hell_wasteland', giver: 'hell_gate_warden',
      title: '지옥 황무지의 문지기', requires: ['q6_cursed_forest'],
      objectives: [{ type: 'reach', target: 'hell_wasteland', quantity: 1 },
                   { type: 'defeat', target: 'hell_hound', quantity: 10 },
                   { type: 'collect', target: 'hell_ember', quantity: 4 }],
      reward: { silver: 260, xp: 1000 }, minLevel: 10 },
    { id: 'q8_warlord_finale', stage: 8, zone: 'hell_wasteland', giver: 'bran',
      title: '아르덴의 소금, 마지막 장', requires: ['q7_hell_wasteland'],
      objectives: [{ type: 'defeat', target: 'blood_lord', quantity: 1 },
                   { type: 'talk', target: 'choco_goddess', quantity: 1 }],
      reward: { silver: 500, xp: 2000 }, minLevel: 12 },
  ]),
});

// --- fail-closed 스냅샷: 던지는 getter/접근자는 실행 없이 거부 ---
function snapshot(value, errors, path) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, String(i));
      if (!d || !('value' in d)) { errors.push(`${path}[${i}]:sparse-or-accessor`); out.push(undefined); continue; }
      out.push(snapshot(d.value, errors, `${path}[${i}]`));
    }
    return out;
  }
  const out = {};
  for (const k of Object.keys(value)) {
    const d = Object.getOwnPropertyDescriptor(value, k);
    if (!d || !('value' in d)) { errors.push(`${path}.${k}:accessor`); continue; }
    out[k] = snapshot(d.value, errors, `${path}.${k}`);
  }
  return out;
}
const isStr = (v) => typeof v === 'string' && v.length > 0;
const isIntIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

function validateObjective(o, errors, path) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) { errors.push(`${path}:not-object`); return; }
  if (!isStr(o.type) || !Object.prototype.hasOwnProperty.call(OBJECTIVE_TYPES, o.type)) {
    errors.push(`${path}.type:unregistered-objective-type`); return;
  }
  const kind = OBJECTIVE_TYPES[o.type];
  const registry = kind === 'npc' ? NPC_SET : kind === 'item' ? ITEM_SET
    : kind === 'enemy' ? ENEMY_SET : ZONE_SET;
  if (!isStr(o.target) || !registry.has(o.target)) {
    errors.push(`${path}.target:unregistered-${kind}`);
  }
  if (!isIntIn(o.quantity, 1, CHAIN_LIMITS.maxQuantity)) {
    errors.push(`${path}.quantity:out-of-range`);
  }
  if ((o.type === 'talk' || o.type === 'reach') && o.quantity !== 1) {
    errors.push(`${path}.quantity:must-be-1`);
  }
}

export function validateChain(input) {
  const errors = [];
  const chain = snapshot(input, errors, 'chain');
  if (!chain || typeof chain !== 'object' || Array.isArray(chain)) {
    return { ok: false, errors: [...errors, 'chain:not-object'] };
  }
  if (!isStr(chain.id)) errors.push('chain.id:invalid');
  if (chain.act !== 1) errors.push('chain.act:must-be-1');
  if (!isStr(chain.title)) errors.push('chain.title:invalid');
  const comp = chain.completion;
  if (!comp || typeof comp !== 'object' || Array.isArray(comp)
      || comp.bossId !== ACT1_COMPLETION.bossId
      || comp.bossDefeatRecord !== ACT1_COMPLETION.bossDefeatRecord
      || comp.sharedWith !== ACT1_COMPLETION.sharedWith
      || comp.finaleStageId !== ACT1_COMPLETION.finaleStageId
      || Object.keys(comp).length !== 4) {
    errors.push('chain.completion:must-match-shared-act1-completion');
  }
  const stages = chain.stages;
  if (!Array.isArray(stages) || stages.length < CHAIN_LIMITS.minStages
      || stages.length > CHAIN_LIMITS.maxStages) {
    errors.push('chain.stages:count-out-of-range');
    return { ok: false, errors };
  }
  const ids = new Set();
  let prevZoneIdx = -1, prevLevel = 0;
  stages.forEach((s, i) => {
    const p = `stages[${i}]`;
    if (!s || typeof s !== 'object' || Array.isArray(s)) { errors.push(`${p}:not-object`); return; }
    if (!isStr(s.id)) errors.push(`${p}.id:invalid`);
    else if (ids.has(s.id)) errors.push(`${p}.id:duplicate`);
    else ids.add(s.id);
    if (s.stage !== i + 1) errors.push(`${p}.stage:not-contiguous`);
    if (!isStr(s.title)) errors.push(`${p}.title:invalid`);
    if (!isStr(s.zone) || !ZONE_SET.has(s.zone)) errors.push(`${p}.zone:unregistered`);
    else {
      const zi = ACT1_ZONE_ORDER.indexOf(s.zone);
      if (zi < prevZoneIdx) errors.push(`${p}.zone:regresses`);
      prevZoneIdx = Math.max(prevZoneIdx, zi);
    }
    if (!isStr(s.giver) || !NPC_SET.has(s.giver)) errors.push(`${p}.giver:unregistered-npc`);
    if (!isIntIn(s.minLevel, CHAIN_LIMITS.minLevel, CHAIN_LIMITS.maxLevel)) {
      errors.push(`${p}.minLevel:out-of-range`);
    } else {
      if (s.minLevel < prevLevel) errors.push(`${p}.minLevel:regresses`);
      prevLevel = s.minLevel;
    }
    if (!Array.isArray(s.objectives) || s.objectives.length === 0
        || s.objectives.length > CHAIN_LIMITS.maxObjectivesPerStage) {
      errors.push(`${p}.objectives:count-out-of-range`);
    } else {
      const seen = new Set();
      s.objectives.forEach((o, j) => {
        validateObjective(o, errors, `${p}.objectives[${j}]`);
        const key = o && `${o.type}:${o.target}`;
        if (seen.has(key)) errors.push(`${p}.objectives[${j}]:duplicate`);
        seen.add(key);
      });
    }
    const r = s.reward;
    if (!r || typeof r !== 'object' || Array.isArray(r)) errors.push(`${p}.reward:not-object`);
    else {
      if (!isIntIn(r.silver, 0, CHAIN_LIMITS.maxRewardSilver)) errors.push(`${p}.reward.silver:out-of-range`);
      if (!isIntIn(r.xp, 0, CHAIN_LIMITS.maxRewardXp)) errors.push(`${p}.reward.xp:out-of-range`);
      if (r.silver === 0 && r.xp === 0) errors.push(`${p}.reward:empty`);
    }
    if (!Array.isArray(s.requires)) errors.push(`${p}.requires:not-array`);
  });
  // 선행 참조: 존재·자기참조 금지·순환 금지·선행은 더 이른 단계만
  const byId = new Map(stages.filter((s) => s && isStr(s.id)).map((s) => [s.id, s]));
  stages.forEach((s, i) => {
    if (!s || !Array.isArray(s.requires)) return;
    const seen = new Set();
    for (const req of s.requires) {
      if (!isStr(req) || !byId.has(req)) { errors.push(`stages[${i}].requires:unknown:${String(req)}`); continue; }
      if (req === s.id) errors.push(`stages[${i}].requires:self-reference`);
      if (seen.has(req)) errors.push(`stages[${i}].requires:duplicate`);
      seen.add(req);
      if (byId.get(req).stage >= s.stage) errors.push(`stages[${i}].requires:not-earlier-stage`);
    }
    if (i === 0 && s.requires.length !== 0) errors.push('stages[0].requires:must-be-empty');
    if (i > 0 && s.requires.length === 0) errors.push(`stages[${i}].requires:missing-prerequisite`);
  });
  // 순환 탐지 (DFS) — stage 규칙과 별개로 명시 검증
  const state = new Map(); // 1=visiting 2=done
  const visit = (id) => {
    if (state.get(id) === 1) { errors.push(`requires:cycle:${id}`); return; }
    if (state.get(id) === 2) return;
    state.set(id, 1);
    const s = byId.get(id);
    if (s && Array.isArray(s.requires)) for (const r of s.requires) if (byId.has(r)) visit(r);
    state.set(id, 2);
  };
  for (const id of byId.keys()) visit(id);
  // 최종 단계는 공유 완료 기록의 보스를 정확히 1회 처치해야 한다
  const finale = stages[stages.length - 1];
  const finaleDefeats = finale && Array.isArray(finale.objectives)
    ? finale.objectives.filter((o) => o && o.type === 'defeat') : [];
  if (!finale || finale.id !== ACT1_COMPLETION.finaleStageId
      || finaleDefeats.length !== 1
      || finaleDefeats[0].target !== MAIN_ACT1_BOSS_ID
      || finaleDefeats[0].quantity !== 1) {
    errors.push('chain.finale:must-defeat-main-act1-boss-once');
  }
  // 4구역 모두 등장 + 아르덴 NPC 사연(브란·코르반·여관·게시판·여신) 등장
  const zonesUsed = new Set(stages.map((s) => s && s.zone));
  for (const z of ACT1_ZONE_ORDER) if (!zonesUsed.has(z)) errors.push(`chain:missing-zone:${z}`);
  const npcsUsed = new Set();
  for (const s of stages) {
    if (!s) continue;
    if (isStr(s.giver)) npcsUsed.add(s.giver);
    if (Array.isArray(s.objectives)) for (const o of s.objectives) {
      if (o && o.type === 'talk' && isStr(o.target)) npcsUsed.add(o.target);
    }
  }
  for (const n of ['bran', 'corban', 'innkeeper_mira', 'guild_board', 'choco_goddess']) {
    if (!npcsUsed.has(n)) errors.push(`chain:missing-npc-story:${n}`);
  }
  return { ok: errors.length === 0, errors };
}

export function getStage(chain, stageId) {
  const v = validateChain(chain);
  if (!v.ok || !isStr(stageId)) return null;
  return chain.stages.find((s) => s.id === stageId) ?? null;
}

// 완료 집합 기준 다음 진행 가능 단계 (선행 전부 완료 + 미완료). 오염 입력은 빈 배열.
export function availableStages(chain, completedIds) {
  if (!validateChain(chain).ok) return [];
  const errors = [];
  const done = snapshot(completedIds, errors, 'completedIds');
  if (errors.length || !Array.isArray(done)) return [];
  const doneSet = new Set();
  const validIds = new Set(chain.stages.map((s) => s.id));
  for (const id of done) {
    if (!isStr(id) || !validIds.has(id) || doneSet.has(id)) return [];
    doneSet.add(id);
  }
  // 선행 없이 완료 표시된 단계가 있으면 위조로 간주
  for (const s of chain.stages) {
    if (doneSet.has(s.id) && s.requires.some((r) => !doneSet.has(r))) return [];
  }
  return chain.stages
    .filter((s) => !doneSet.has(s.id) && s.requires.every((r) => doneSet.has(r)))
    .map((s) => s.id);
}
