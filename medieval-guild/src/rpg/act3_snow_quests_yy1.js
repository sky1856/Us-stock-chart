// act3_snow_quests_yy1.js — YY1: 3막 설산 고지대 장편 스토리 퀘스트 체인
// 설산 기슭 캠프 → 얼어붙은 능선 → 울부짖는 고개 → 빙하 성소 → 심연의 정상.
// 순수 데이터 + 검증 함수. DOM/Math.random 없음. 오염 입력은 예외 없이 ok:false (fail-closed).
// 숫자(보상·수량·레벨)는 테스트 가설이며 본편 통합·밸런스·실기기 미검증.

export const VERIFICATION_LEVELS = Object.freeze({
  DATA: 'data-module-only',
  INTEGRATION: 'main-game-integration-unverified',
  DEVICE: 'real-device-unverified',
});

// 구역 진행 순서 (stage zoneIndex 단조 비감소 강제)
export const ACT3_ZONE_ORDER = Object.freeze([
  'snow_foothill_camp', 'frozen_ridge', 'howling_pass', 'glacier_shrine', 'abyss_peak',
]);
const ZONE_SET = new Set(ACT3_ZONE_ORDER);

// NPC/시설 등록 목록 — talk 목표·giver 는 이 목록과만 대조 (본편 대조 필요)
export const ACT3_NPC_IDS = Object.freeze([
  'camp_guide_halla', 'frost_smith_borin', 'pass_warden_yuna',
  'shrine_keeper_iseul', 'choco_goddess', 'lost_climber_rin',
]);
const NPC_SET = new Set(ACT3_NPC_IDS);

// 아이템/적 등록 목록 — collect/deliver/defeat 목표 대조용 (본편 대조 필요)
export const ACT3_ITEM_IDS = Object.freeze([
  'frost_salt_crystal', 'glacier_heart_shard', 'warden_signal_horn',
  'shrine_offering_candle', 'abyss_seal_fragment', 'climber_rope',
]);
const ITEM_SET = new Set(ACT3_ITEM_IDS);
export const ACT3_ENEMY_IDS = Object.freeze([
  'snow_wolf', 'frost_wraith', 'ice_golem', 'howling_yeti',
  'glacier_cultist', 'abyss_avatar',
]);
const ENEMY_SET = new Set(ACT3_ENEMY_IDS);

// 3막 완료 조건은 본편 보스 기록 하나를 공유한다.
// 본편 act_boss_3d_kit.js BOSS_KITS act 3 = 'abyss_avatar' (심연의 화신).
// 진입 조건: 2막 완료 기록(boss_defeat:fallen_archbishop)이 있어야 해금된다.
// 선후: 최종 단계에서 abyss_avatar 처치 기록을 남긴 뒤에만 3막 완료로 인정된다.
export const MAIN_ACT3_BOSS_ID = 'abyss_avatar';
export const ACT3_ENTRY = Object.freeze({
  requiresRecord: 'boss_defeat:fallen_archbishop',
  minLevel: 30,
});
export const ACT3_COMPLETION = Object.freeze({
  bossId: MAIN_ACT3_BOSS_ID,
  bossDefeatRecord: 'boss_defeat:abyss_avatar',
  finaleStageId: 's8_abyss_peak_finale',
});

// 목표 유형 → 대상 종류. 미등록 유형(fly/constructor 등)은 거부.
export const OBJECTIVE_TYPES = Object.freeze({
  talk: 'npc', collect: 'item', deliver: 'item', defeat: 'enemy', reach: 'zone',
});

export const CHAIN_LIMITS = Object.freeze({
  minStages: 6, maxStages: 10,
  maxObjectivesPerStage: 3,
  maxQuantity: 50,
  maxSilverReward: 3000,
  maxXpReward: 8000,
  minLevel: 1, maxLevel: 60,
});

function stage(id, zone, giver, minLevel, objectives, silver, xp) {
  return Object.freeze({
    id, zone, giver, minLevel,
    objectives: Object.freeze(objectives.map((o) => Object.freeze({ ...o }))),
    reward: Object.freeze({ silver, xp }),
  });
}

export const ACT3_SNOW_CHAIN = Object.freeze({
  id: 'act3_snow_main_chain',
  act: 3,
  entry: ACT3_ENTRY,
  completion: ACT3_COMPLETION,
  stages: Object.freeze([
    stage('s1_camp_arrival', 'snow_foothill_camp', 'camp_guide_halla', 30,
      [{ type: 'talk', target: 'camp_guide_halla', quantity: 1 },
       { type: 'collect', target: 'climber_rope', quantity: 1 }], 200, 600),
    stage('s2_frost_smith', 'snow_foothill_camp', 'frost_smith_borin', 31,
      [{ type: 'collect', target: 'frost_salt_crystal', quantity: 5 },
       { type: 'deliver', target: 'frost_salt_crystal', quantity: 5 }], 350, 900),
    stage('s3_frozen_ridge', 'frozen_ridge', 'camp_guide_halla', 33,
      [{ type: 'reach', target: 'frozen_ridge', quantity: 1 },
       { type: 'defeat', target: 'snow_wolf', quantity: 6 }], 500, 1300),
    stage('s4_lost_climber', 'frozen_ridge', 'lost_climber_rin', 34,
      [{ type: 'talk', target: 'lost_climber_rin', quantity: 1 },
       { type: 'defeat', target: 'frost_wraith', quantity: 4 }], 600, 1600),
    stage('s5_howling_pass', 'howling_pass', 'pass_warden_yuna', 36,
      [{ type: 'reach', target: 'howling_pass', quantity: 1 },
       { type: 'defeat', target: 'howling_yeti', quantity: 3 },
       { type: 'collect', target: 'warden_signal_horn', quantity: 1 }], 800, 2100),
    stage('s6_glacier_shrine', 'glacier_shrine', 'shrine_keeper_iseul', 38,
      [{ type: 'talk', target: 'shrine_keeper_iseul', quantity: 1 },
       { type: 'collect', target: 'glacier_heart_shard', quantity: 3 },
       { type: 'deliver', target: 'shrine_offering_candle', quantity: 1 }], 1000, 2600),
    stage('s7_abyss_seal', 'glacier_shrine', 'choco_goddess', 40,
      [{ type: 'defeat', target: 'glacier_cultist', quantity: 6 },
       { type: 'collect', target: 'abyss_seal_fragment', quantity: 2 }], 1300, 3400),
    stage('s8_abyss_peak_finale', 'abyss_peak', 'choco_goddess', 42,
      [{ type: 'reach', target: 'abyss_peak', quantity: 1 },
       { type: 'defeat', target: 'abyss_avatar', quantity: 1 }], 2500, 7000),
  ]),
});

// ---- descriptor 스냅샷: getter를 실행하지 않고 값만 읽는다 (fail-closed) ----
function snapshot(value, depth = 0) {
  if (depth > 8) return { ok: false };
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'function' || typeof value === 'symbol' || typeof value === 'bigint') return { ok: false };
    return { ok: true, value };
  }
  const proto = Object.getPrototypeOf(value);
  if (Array.isArray(value)) {
    if (proto !== Array.prototype) return { ok: false };
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, i);
      if (!d || !('value' in d)) return { ok: false }; // sparse/accessor 거부
      const s = snapshot(d.value, depth + 1);
      if (!s.ok) return { ok: false };
      out.push(s.value);
    }
    return { ok: true, value: out };
  }
  if (proto !== Object.prototype && proto !== null) return { ok: false };
  const out = {};
  for (const key of Object.keys(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !('value' in d)) return { ok: false }; // accessor 거부, getter 미실행
    const s = snapshot(d.value, depth + 1);
    if (!s.ok) return { ok: false };
    out[key] = s.value;
  }
  return { ok: true, value: out };
}

const isInt = (v) => typeof v === 'number' && Number.isFinite(v) && Number.isInteger(v);
const isId = (v) => typeof v === 'string' && /^[a-z][a-z0-9_]*$/.test(v);

function exactKeys(obj, keys) {
  const ks = Object.keys(obj);
  return ks.length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(obj, k));
}

function targetOk(type, target) {
  if (!Object.prototype.hasOwnProperty.call(OBJECTIVE_TYPES, type)) return false;
  const kind = OBJECTIVE_TYPES[type];
  if (kind === 'npc') return NPC_SET.has(target);
  if (kind === 'item') return ITEM_SET.has(target);
  if (kind === 'enemy') return ENEMY_SET.has(target);
  return ZONE_SET.has(target);
}

export function validateChain(chain = ACT3_SNOW_CHAIN) {
  const snap = snapshot(chain);
  if (!snap.ok) return { ok: false, errors: ['polluted-input'] };
  const c = snap.value;
  const errors = [];
  if (!c || typeof c !== 'object' || Array.isArray(c)) return { ok: false, errors: ['chain:not-object'] };
  if (!exactKeys(c, ['id', 'act', 'entry', 'completion', 'stages'])) errors.push('chain:keys');
  if (!isId(c.id)) errors.push('chain:id');
  if (c.act !== 3) errors.push('chain:act');
  // entry/completion 규격 정확 일치
  const entryOk = c.entry && typeof c.entry === 'object' && !Array.isArray(c.entry)
    && exactKeys(c.entry, ['requiresRecord', 'minLevel'])
    && c.entry.requiresRecord === ACT3_ENTRY.requiresRecord
    && c.entry.minLevel === ACT3_ENTRY.minLevel;
  if (!entryOk) errors.push('chain:entry');
  const compOk = c.completion && typeof c.completion === 'object' && !Array.isArray(c.completion)
    && exactKeys(c.completion, ['bossId', 'bossDefeatRecord', 'finaleStageId'])
    && c.completion.bossId === ACT3_COMPLETION.bossId
    && c.completion.bossDefeatRecord === ACT3_COMPLETION.bossDefeatRecord
    && c.completion.finaleStageId === ACT3_COMPLETION.finaleStageId;
  if (!compOk) errors.push('chain:completion');

  if (!Array.isArray(c.stages)) { errors.push('stages:not-array'); return { ok: false, errors }; }
  if (c.stages.length < CHAIN_LIMITS.minStages || c.stages.length > CHAIN_LIMITS.maxStages) {
    errors.push('stages:count');
  }
  const seen = new Set();
  let prevZoneIdx = -1;
  let prevLevel = 0;
  c.stages.forEach((s, idx) => {
    const tag = `stage[${idx}]`;
    if (!s || typeof s !== 'object' || Array.isArray(s)) { errors.push(`${tag}:not-object`); return; }
    if (!exactKeys(s, ['id', 'zone', 'giver', 'minLevel', 'objectives', 'reward'])) errors.push(`${tag}:keys`);
    if (!isId(s.id) || seen.has(s.id)) errors.push(`${tag}:id`);
    seen.add(s.id);
    const zoneIdx = ACT3_ZONE_ORDER.indexOf(s.zone);
    if (zoneIdx < 0) errors.push(`${tag}:zone`);
    else if (zoneIdx < prevZoneIdx) errors.push(`${tag}:zone-regress`);
    else prevZoneIdx = zoneIdx;
    if (!NPC_SET.has(s.giver)) errors.push(`${tag}:giver`);
    if (!isInt(s.minLevel) || s.minLevel < CHAIN_LIMITS.minLevel || s.minLevel > CHAIN_LIMITS.maxLevel) {
      errors.push(`${tag}:minLevel`);
    } else if (s.minLevel < prevLevel) errors.push(`${tag}:level-regress`);
    else prevLevel = s.minLevel;

    if (!Array.isArray(s.objectives) || s.objectives.length < 1
      || s.objectives.length > CHAIN_LIMITS.maxObjectivesPerStage) {
      errors.push(`${tag}:objectives`);
    } else {
      const objSeen = new Set();
      for (const o of s.objectives) {
        if (!o || typeof o !== 'object' || Array.isArray(o)
          || !exactKeys(o, ['type', 'target', 'quantity'])) { errors.push(`${tag}:objective-keys`); continue; }
        if (!targetOk(o.type, o.target)) errors.push(`${tag}:objective-target`);
        if (!isInt(o.quantity) || o.quantity < 1 || o.quantity > CHAIN_LIMITS.maxQuantity) {
          errors.push(`${tag}:objective-quantity`);
        }
        const key = `${o.type}:${o.target}`;
        if (objSeen.has(key)) errors.push(`${tag}:objective-duplicate`);
        objSeen.add(key);
        // 보스 처치는 최종 단계에서 정확히 1회만
        if (o.target === MAIN_ACT3_BOSS_ID
          && !(idx === c.stages.length - 1 && o.type === 'defeat' && o.quantity === 1)) {
          errors.push(`${tag}:boss-objective`);
        }
      }
    }
    const r = s.reward;
    if (!r || typeof r !== 'object' || Array.isArray(r) || !exactKeys(r, ['silver', 'xp'])
      || !isInt(r.silver) || r.silver < 0 || r.silver > CHAIN_LIMITS.maxSilverReward
      || !isInt(r.xp) || r.xp < 0 || r.xp > CHAIN_LIMITS.maxXpReward) {
      errors.push(`${tag}:reward`);
    }
  });
  // 최종 단계는 completion.finaleStageId 이고 보스 처치 목표를 포함해야 한다
  const finale = c.stages[c.stages.length - 1];
  if (!finale || finale.id !== ACT3_COMPLETION.finaleStageId) errors.push('finale:id');
  else if (!Array.isArray(finale.objectives)
    || !finale.objectives.some((o) => o && o.type === 'defeat' && o.target === MAIN_ACT3_BOSS_ID && o.quantity === 1)) {
    errors.push('finale:boss-objective');
  }
  return { ok: errors.length === 0, errors };
}

export function listStages() {
  return ACT3_SNOW_CHAIN.stages.map((s) => s.id);
}

export function getStage(stageId) {
  if (typeof stageId !== 'string') return null;
  return ACT3_SNOW_CHAIN.stages.find((s) => s.id === stageId) ?? null;
}

// 선형 체인: 완료 집합은 접두사(prefix)여야 하고, 다음 단계 하나만 해금된다.
// 진입 기록/레벨이 없으면 잠김. 위조 완료 집합은 ok:false.
export function availableStages(input) {
  const snap = snapshot(input);
  if (!snap.ok) return { ok: false, errors: ['polluted-input'] };
  const v = snap.value;
  if (!v || typeof v !== 'object' || Array.isArray(v)
    || !exactKeys(v, ['completedStageIds', 'records', 'level'])) {
    return { ok: false, errors: ['input:keys'] };
  }
  if (!Array.isArray(v.completedStageIds) || !Array.isArray(v.records)
    || !isInt(v.level) || v.level < CHAIN_LIMITS.minLevel || v.level > CHAIN_LIMITS.maxLevel) {
    return { ok: false, errors: ['input:types'] };
  }
  const ids = listStages();
  const done = v.completedStageIds;
  if (done.length > ids.length || done.some((id, i) => id !== ids[i])) {
    return { ok: false, errors: ['completed:not-prefix'] };
  }
  if (v.records.some((r) => typeof r !== 'string')) return { ok: false, errors: ['records:types'] };
  const entered = v.records.includes(ACT3_ENTRY.requiresRecord) && v.level >= ACT3_ENTRY.minLevel;
  if (!entered) return { ok: true, unlocked: [], lockedReason: 'entry-not-met', complete: false };
  if (done.length === ids.length) {
    // 전 단계 완료인데 보스 기록이 없으면 완료로 인정하지 않는다 (복구 대상)
    if (!v.records.includes(ACT3_COMPLETION.bossDefeatRecord)) {
      return { ok: true, unlocked: [], lockedReason: 'boss-record-missing', complete: false, recovery: 'replay-finale' };
    }
    return { ok: true, unlocked: [], lockedReason: null, complete: true };
  }
  const next = ACT3_SNOW_CHAIN.stages[done.length];
  if (v.level < next.minLevel) {
    return { ok: true, unlocked: [], lockedReason: 'level-too-low', complete: false, nextStageId: next.id };
  }
  return { ok: true, unlocked: [next.id], lockedReason: null, complete: false };
}

// 단계 보상 1회 지급 계획. 영수증이 이미 있으면 0 지급 (재접속/중복 클릭 안전).
// 보상·영수증·완료 단계는 원자 저장해야 한다.
// 최종 단계: 실제 전투가 남긴 정본 처치 기록(records의 boss_defeat:abyss_avatar)이
// 있어야만 보상 계획을 세운다. 퀘스트 보상이 처치 기록을 새로 만들지 않는다
// (grantsRecord는 항상 null, 닷 7891359963).
export function planStageReward(input) {
  const snap = snapshot(input);
  if (!snap.ok) return { ok: false, errors: ['polluted-input'] };
  const v = snap.value;
  if (!v || typeof v !== 'object' || Array.isArray(v)
    || !(exactKeys(v, ['stageId', 'claimedReceiptIds'])
      || exactKeys(v, ['stageId', 'claimedReceiptIds', 'records']))) {
    return { ok: false, errors: ['input:keys'] };
  }
  const s = getStage(v.stageId);
  if (!s) return { ok: false, errors: ['stage:unknown'] };
  if (!Array.isArray(v.claimedReceiptIds)
    || v.claimedReceiptIds.some((r) => typeof r !== 'string')) {
    return { ok: false, errors: ['claimed:types'] };
  }
  if ('records' in v && (!Array.isArray(v.records)
    || v.records.some((r) => typeof r !== 'string'))) {
    return { ok: false, errors: ['records:types'] };
  }
  const receiptId = `act3_snow:${s.id}`;
  const isFinale = s.id === ACT3_COMPLETION.finaleStageId;
  if (isFinale && !v.claimedReceiptIds.includes(receiptId)
    && !(Array.isArray(v.records) && v.records.includes(ACT3_COMPLETION.bossDefeatRecord))) {
    return { ok: false, errors: ['boss-record-missing'], stageId: s.id, receiptId, silver: 0, xp: 0, grantsRecord: null };
  }
  if (v.claimedReceiptIds.includes(receiptId)) {
    return { ok: true, stageId: s.id, receiptId, silver: 0, xp: 0, alreadyClaimed: true };
  }
  return {
    ok: true,
    stageId: s.id,
    receiptId,
    idempotencyKey: receiptId,
    silver: s.reward.silver,
    xp: s.reward.xp,
    alreadyClaimed: false,
    atomicSaveWith: ['claimedReceiptIds', 'completedStageIds', 'records'],
    grantsRecord: null, // 처치 기록은 실제 전투만 남긴다; 퀘스트 보상은 생성하지 않음
    requiresRecord: isFinale ? ACT3_COMPLETION.bossDefeatRecord : null,
  };
}
