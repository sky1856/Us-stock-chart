// XX4: 2막 항구 요새 장편 스토리 1편 & 항구 NPC 대사 데이터.
// 순수 ES module: DOM 없음, Math.random 없음, 입력 -> 반환만 한다.
// 숫자는 테스트 가설이며 본편 통합·밸런스·실기기 검증 전이다.
// 오염 입력(던지는 getter/접근자/sparse/순환/프로토타입 키/거대 수치)은
// 디스크립터 값만 읽는 스냅샷으로 fail-closed 거부한다.

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});

export const ACT2_BOSS_ID = 'fallen_archbishop';
export const ACT1_COMPLETION_RECORD = 'boss_defeat:blood_lord';

// QQ3 출항 브리지 도착 뒤에만 열리는 2막 메인 체인. 1막 완료 기록을 대체하지 않는다.
export const HARBOR_ENTRY = Object.freeze({
  bridgeId: 'act1_to_act2_departure',
  bridgeModuleId: 'act1_to_act2_bridge_v44',
  requiredBridgeStates: Object.freeze(['arrived', 'completed']),
  requiredRecord: ACT1_COMPLETION_RECORD,
  arrivalZoneId: 'harbor_arrival',
  minLevel: 12,
});

export const HARBOR_NPCS = Object.freeze([
  Object.freeze({ id: 'harbormaster_bren', nameKo: '항만장 브렌', roleKo: '항만장' }),
  Object.freeze({ id: 'captain_sela', nameKo: '선장 셀라', roleKo: '선장' }),
  Object.freeze({ id: 'lighthouse_keeper_mara', nameKo: '등대지기 마라', roleKo: '등대지기' }),
  Object.freeze({ id: 'salt_merchant_odo', nameKo: '소금 상인 오도', roleKo: '소금 상인' }),
  Object.freeze({ id: 'tide_priest_lune', nameKo: '조수 사제 루네', roleKo: '조수 사제' }),
]);

export const HARBOR_ZONE_IDS = Object.freeze([
  'harbor_arrival', 'harbor_docks', 'salt_warehouse', 'lighthouse_point',
  'coastal_cave', 'harbor_fortress', 'fallen_chapel',
]);

export const HARBOR_ITEM_IDS = Object.freeze([
  'harbor_seal', 'tide_chart', 'salt_crate', 'lamp_oil',
  'drowned_bell_clapper', 'fortress_key', 'chapel_candle', 'archbishop_relic',
]);

export const HARBOR_ENEMY_IDS = Object.freeze([
  'tide_crab', 'dock_rat_swarm', 'salt_golem', 'cave_eel',
  'fortress_sentinel', 'drowned_acolyte', ACT2_BOSS_ID,
]);

export const OBJECTIVE_TYPES = Object.freeze({
  talk: 'npc', collect: 'item', deliver: 'item', defeat: 'enemy', reach: 'zone',
});

const TARGET_REGISTRIES = Object.freeze({
  npc: new Set(HARBOR_NPCS.map((n) => n.id)),
  item: new Set(HARBOR_ITEM_IDS),
  enemy: new Set(HARBOR_ENEMY_IDS),
  zone: new Set(HARBOR_ZONE_IDS),
});

export const REQUIRED_STAGE_IDS = Object.freeze([
  'h1_arrival_seal', 'h2_tide_chart', 'h3_salt_warehouse', 'h4_lighthouse_oil',
  'h5_coastal_cave_bell', 'h6_fortress_key', 'h7_fortress_gate', 'h8_fallen_archbishop',
]);

function stage(id, order, titleKo, zoneId, minLevel, giverNpcId, prerequisiteId, objectives, reward, summaryKo) {
  return Object.freeze({
    id, order, titleKo, zoneId, minLevel, giverNpcId, prerequisiteId,
    objectives: Object.freeze(objectives.map((o) => Object.freeze(o))),
    reward: Object.freeze(reward), summaryKo,
  });
}

export const HARBOR_QUEST_STAGES = Object.freeze([
  stage('h1_arrival_seal', 1, '도착의 인장', 'harbor_arrival', 12, 'harbormaster_bren', null,
    [{ id: 'h1_talk_bren', type: 'talk', targetId: 'harbormaster_bren', count: 1 },
     { id: 'h1_collect_seal', type: 'collect', targetId: 'harbor_seal', count: 1 }],
    { silver: 120, xp: 400, itemId: null },
    '항구에 닿은 첫날, 항만장의 인장을 받아 요새의 소문을 듣는다.'),
  stage('h2_tide_chart', 2, '조수 지도', 'harbor_docks', 13, 'captain_sela', 'h1_arrival_seal',
    [{ id: 'h2_talk_sela', type: 'talk', targetId: 'captain_sela', count: 1 },
     { id: 'h2_defeat_crab', type: 'defeat', targetId: 'tide_crab', count: 6 },
     { id: 'h2_deliver_chart', type: 'deliver', targetId: 'tide_chart', count: 1 }],
    { silver: 180, xp: 650, itemId: 'tide_chart' },
    '선장 셀라의 조수 지도를 되찾아 간조 때만 열리는 길을 확인한다.'),
  stage('h3_salt_warehouse', 3, '소금 창고의 그림자', 'salt_warehouse', 14, 'salt_merchant_odo', 'h2_tide_chart',
    [{ id: 'h3_defeat_rat', type: 'defeat', targetId: 'dock_rat_swarm', count: 8 },
     { id: 'h3_collect_crate', type: 'collect', targetId: 'salt_crate', count: 4 }],
    { silver: 240, xp: 900, itemId: null },
    '소금 창고를 뒤진 무리의 흔적이 요새 쪽으로 이어진다.'),
  stage('h4_lighthouse_oil', 4, '꺼져 가는 등대', 'lighthouse_point', 15, 'lighthouse_keeper_mara', 'h3_salt_warehouse',
    [{ id: 'h4_collect_oil', type: 'collect', targetId: 'lamp_oil', count: 3 },
     { id: 'h4_defeat_golem', type: 'defeat', targetId: 'salt_golem', count: 2 },
     { id: 'h4_talk_mara', type: 'talk', targetId: 'lighthouse_keeper_mara', count: 1 }],
    { silver: 300, xp: 1150, itemId: 'lamp_oil' },
    '등대를 다시 밝히자 해안 동굴 입구의 종소리가 드러난다.'),
  stage('h5_coastal_cave_bell', 5, '물에 잠긴 종', 'coastal_cave', 16, 'tide_priest_lune', 'h4_lighthouse_oil',
    [{ id: 'h5_reach_cave', type: 'reach', targetId: 'coastal_cave', count: 1 },
     { id: 'h5_defeat_eel', type: 'defeat', targetId: 'cave_eel', count: 5 },
     { id: 'h5_collect_clapper', type: 'collect', targetId: 'drowned_bell_clapper', count: 1 }],
    { silver: 380, xp: 1500, itemId: 'drowned_bell_clapper' },
    '잠긴 종의 추를 건져 올리면 요새 지하 수문이 열린다.'),
  stage('h6_fortress_key', 6, '요새의 열쇠', 'harbor_fortress', 17, 'harbormaster_bren', 'h5_coastal_cave_bell',
    [{ id: 'h6_defeat_sentinel', type: 'defeat', targetId: 'fortress_sentinel', count: 4 },
     { id: 'h6_collect_key', type: 'collect', targetId: 'fortress_key', count: 1 }],
    { silver: 460, xp: 1900, itemId: 'fortress_key' },
    '파수병이 지키던 열쇠로 요새 안뜰에 들어선다.'),
  stage('h7_fortress_gate', 7, '예배당으로 가는 길', 'harbor_fortress', 18, 'tide_priest_lune', 'h6_fortress_key',
    [{ id: 'h7_defeat_acolyte', type: 'defeat', targetId: 'drowned_acolyte', count: 6 },
     { id: 'h7_deliver_candle', type: 'deliver', targetId: 'chapel_candle', count: 2 },
     { id: 'h7_reach_chapel', type: 'reach', targetId: 'fallen_chapel', count: 1 }],
    { silver: 560, xp: 2400, itemId: 'chapel_candle' },
    '촛불을 밝혀 타락한 예배당의 문을 연다.'),
  stage('h8_fallen_archbishop', 8, '타락한 대주교', 'fallen_chapel', 19, 'captain_sela', 'h7_fortress_gate',
    [{ id: 'h8_defeat_boss', type: 'defeat', targetId: ACT2_BOSS_ID, count: 1 },
     { id: 'h8_collect_relic', type: 'collect', targetId: 'archbishop_relic', count: 1 }],
    { silver: 900, xp: 4000, itemId: 'archbishop_relic' },
    '타락한 대주교를 쓰러뜨리고 항구의 조수를 되돌린다.'),
]);

export const DIALOGUE_MOMENTS = Object.freeze(['greeting', 'active', 'done']);

export const HARBOR_DIALOGUES = Object.freeze({
  harbormaster_bren: Object.freeze({
    greeting: Object.freeze(['먼 바다를 건너왔군. 인장부터 확인하세.', '요새 쪽 바람이 심상치 않네.']),
    active: Object.freeze(['창고와 요새를 잇는 흔적을 놓치지 말게.', '열쇠를 쥔 파수병은 안뜰에 있네.']),
    done: Object.freeze(['항구가 자네 덕에 숨을 돌렸네.', '인장은 이제 자네 이름으로 남겠네.']),
  }),
  captain_sela: Object.freeze({
    greeting: Object.freeze(['내 배는 자네를 여기까지 데려왔지.', '조수는 거짓말을 하지 않아.']),
    active: Object.freeze(['간조가 끝나기 전에 지도를 되찾아 줘.', '예배당 종소리가 다시 들리기 시작했어.']),
    done: Object.freeze(['바다가 제 리듬을 찾았어.', '다음 항해는 설산 쪽이 될지도 몰라.']),
  }),
  lighthouse_keeper_mara: Object.freeze({
    greeting: Object.freeze(['등대 불이 약해져 걱정이었어요.', '밤바다에서는 빛 하나가 목숨이에요.']),
    active: Object.freeze(['기름만 채우면 동굴 입구가 보일 거예요.', '소금 골렘은 빛을 싫어해요.']),
    done: Object.freeze(['등대가 다시 환하게 빛나요.', '덕분에 배들이 길을 잃지 않겠어요.']),
  }),
  salt_merchant_odo: Object.freeze({
    greeting: Object.freeze(['소금은 항구의 목숨줄이지요.', '창고가 어수선해 장사가 안 됩니다.']),
    active: Object.freeze(['쥐 떼가 상자를 갉아먹고 있어요.', '흔적이 요새로 이어진다니 놀랍군요.']),
    done: Object.freeze(['창고가 깨끗해졌어요. 고맙습니다.', '좋은 소금은 좋은 항구에서 나오지요.']),
  }),
  tide_priest_lune: Object.freeze({
    greeting: Object.freeze(['조수는 모든 것을 제자리로 돌려놓지요.', '잠긴 종이 아직 울리고 있어요.']),
    active: Object.freeze(['종의 추를 건지면 수문이 열립니다.', '촛불 두 개면 예배당 문이 열려요.']),
    done: Object.freeze(['종소리가 맑아졌어요.', '항구의 기도가 다시 닿기 시작했어요.']),
  }),
});

export const HARBOR_CATALOG = Object.freeze({
  id: 'act2_harbor_main_xx4',
  act: 2,
  entry: HARBOR_ENTRY,
  stages: HARBOR_QUEST_STAGES,
  dialogues: HARBOR_DIALOGUES,
});

export const LIMITS = Object.freeze({
  minLevel: 12, maxLevel: 30,
  maxObjectiveCount: 50, maxObjectivesPerStage: 3,
  maxStageSilver: 2000, maxStageXp: 6000,
  maxTotalSilver: 6000, maxTotalXp: 16000,
  maxLineLength: 80,
});

// --- fail-closed snapshot -------------------------------------------------
function snapshot(value, path, errors, seen) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) { errors.push(`${path}:non-finite`); return undefined; }
    return value;
  }
  if (typeof value !== 'object') { errors.push(`${path}:unsupported-type`); return undefined; }
  if (seen.has(value)) { errors.push(`${path}:cycle`); return undefined; }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const keys = Object.keys(value);
      if (keys.length !== value.length) { errors.push(`${path}:sparse-or-extra`); return undefined; }
      const out = [];
      for (let i = 0; i < value.length; i += 1) {
        const desc = Object.getOwnPropertyDescriptor(value, String(i));
        if (!desc || !('value' in desc)) { errors.push(`${path}[${i}]:accessor`); return undefined; }
        const item = snapshot(desc.value, `${path}[${i}]`, errors, seen);
        if (item === undefined && errors.length) return undefined;
        out.push(item);
      }
      return out;
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) { errors.push(`${path}:not-plain-object`); return undefined; }
    const out = {};
    for (const key of Object.keys(value)) {
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (!desc || !('value' in desc)) { errors.push(`${path}.${key}:accessor`); return undefined; }
      const item = snapshot(desc.value, `${path}.${key}`, errors, seen);
      if (item === undefined && errors.length) return undefined;
      out[key] = item;
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function snapInput(value, path) {
  const errors = [];
  const data = snapshot(value, path, errors, new Set());
  return { data, errors };
}

const ID_RE = /^[a-z][a-z0-9_]*$/;
const HANGUL_RE = /[가-힣]/;
const LATIN_RE = /[A-Za-z]/;

function exactKeys(obj, keys, path, errors) {
  const actual = Object.keys(obj).sort();
  const expected = [...keys].sort();
  if (actual.length !== expected.length || actual.some((k, i) => k !== expected[i])) {
    errors.push(`${path}:keys`);
    return false;
  }
  return true;
}

function isIntIn(v, lo, hi) { return Number.isInteger(v) && v >= lo && v <= hi; }
function isKoreanText(v, max = LIMITS.maxLineLength) {
  return typeof v === 'string' && v.length >= 2 && v.length <= max
    && HANGUL_RE.test(v) && !LATIN_RE.test(v);
}
function deepEqual(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

// --- catalog validation ---------------------------------------------------
export function validateCatalog(input = HARBOR_CATALOG) {
  const { data, errors } = snapInput(input, 'catalog');
  if (errors.length) return { ok: false, errors };
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, errors: ['catalog:not-object'] };
  exactKeys(data, ['id', 'act', 'entry', 'stages', 'dialogues'], 'catalog', errors);
  if (data.id !== 'act2_harbor_main_xx4') errors.push('catalog:id');
  if (data.act !== 2) errors.push('catalog:act');
  if (!deepEqual(data.entry, JSON.parse(JSON.stringify(HARBOR_ENTRY)))) errors.push('catalog:entry-mismatch');

  const stages = data.stages;
  if (!Array.isArray(stages) || stages.length !== REQUIRED_STAGE_IDS.length) {
    errors.push('stages:required-count');
  } else {
    const objectiveIds = new Set();
    const givers = new Set();
    let totalSilver = 0;
    let totalXp = 0;
    let bossObjectives = 0;
    stages.forEach((s, i) => {
      const p = `stages[${i}]`;
      if (!s || typeof s !== 'object' || Array.isArray(s)) { errors.push(`${p}:not-object`); return; }
      exactKeys(s, ['id', 'order', 'titleKo', 'zoneId', 'minLevel', 'giverNpcId',
        'prerequisiteId', 'objectives', 'reward', 'summaryKo'], p, errors);
      if (s.id !== REQUIRED_STAGE_IDS[i]) errors.push(`${p}:required-id-order`);
      if (s.order !== i + 1) errors.push(`${p}:order`);
      if (!isKoreanText(s.titleKo, 30)) errors.push(`${p}:titleKo`);
      if (!isKoreanText(s.summaryKo, 90)) errors.push(`${p}:summaryKo`);
      const zoneIdx = HARBOR_ZONE_IDS.indexOf(s.zoneId);
      if (zoneIdx < 0) errors.push(`${p}:zone-unregistered`);
      if (i > 0 && zoneIdx < HARBOR_ZONE_IDS.indexOf(stages[i - 1].zoneId)) errors.push(`${p}:zone-regress`);
      if (!isIntIn(s.minLevel, LIMITS.minLevel, LIMITS.maxLevel)) errors.push(`${p}:minLevel`);
      if (i > 0 && Number.isInteger(s.minLevel) && s.minLevel < stages[i - 1].minLevel) errors.push(`${p}:level-regress`);
      if (!TARGET_REGISTRIES.npc.has(s.giverNpcId)) errors.push(`${p}:giver-unregistered`);
      else givers.add(s.giverNpcId);
      const expectedPre = i === 0 ? null : REQUIRED_STAGE_IDS[i - 1];
      if (s.prerequisiteId !== expectedPre) errors.push(`${p}:prerequisite-chain`);

      if (!Array.isArray(s.objectives) || s.objectives.length < 1
        || s.objectives.length > LIMITS.maxObjectivesPerStage) {
        errors.push(`${p}:objectives-count`);
      } else {
        const seenPair = new Set();
        s.objectives.forEach((o, j) => {
          const op = `${p}.objectives[${j}]`;
          if (!o || typeof o !== 'object' || Array.isArray(o)) { errors.push(`${op}:not-object`); return; }
          exactKeys(o, ['id', 'type', 'targetId', 'count'], op, errors);
          if (typeof o.id !== 'string' || !ID_RE.test(o.id)) errors.push(`${op}:id`);
          else if (objectiveIds.has(o.id)) errors.push(`${op}:id-duplicate`);
          else objectiveIds.add(o.id);
          if (!Object.prototype.hasOwnProperty.call(OBJECTIVE_TYPES, o.type)) {
            errors.push(`${op}:type-unregistered`);
          } else if (!TARGET_REGISTRIES[OBJECTIVE_TYPES[o.type]].has(o.targetId)) {
            errors.push(`${op}:target-mismatch`);
          }
          const pair = `${o.type}:${o.targetId}`;
          if (seenPair.has(pair)) errors.push(`${op}:pair-duplicate`);
          seenPair.add(pair);
          if (!isIntIn(o.count, 1, LIMITS.maxObjectiveCount)) errors.push(`${op}:count`);
          if (o.targetId === ACT2_BOSS_ID) {
            bossObjectives += 1;
            if (i !== stages.length - 1 || o.type !== 'defeat' || o.count !== 1) errors.push(`${op}:boss-only-finale`);
          }
          if (o.targetId === 'blood_lord') errors.push(`${op}:act1-boss-not-act2`);
        });
      }

      const r = s.reward;
      if (!r || typeof r !== 'object' || Array.isArray(r)) errors.push(`${p}:reward`);
      else {
        exactKeys(r, ['silver', 'xp', 'itemId'], `${p}.reward`, errors);
        if (!isIntIn(r.silver, 0, LIMITS.maxStageSilver)) errors.push(`${p}:reward-silver`);
        else totalSilver += r.silver;
        if (!isIntIn(r.xp, 0, LIMITS.maxStageXp)) errors.push(`${p}:reward-xp`);
        else totalXp += r.xp;
        if (r.itemId !== null && !TARGET_REGISTRIES.item.has(r.itemId)) errors.push(`${p}:reward-item`);
      }
    });
    if (bossObjectives !== 1) errors.push('stages:boss-exactly-once');
    if (givers.size !== HARBOR_NPCS.length) errors.push('stages:every-npc-gives');
    if (totalSilver > LIMITS.maxTotalSilver) errors.push('stages:total-silver-cap');
    if (totalXp > LIMITS.maxTotalXp) errors.push('stages:total-xp-cap');
  }

  const dialogues = data.dialogues;
  if (!dialogues || typeof dialogues !== 'object' || Array.isArray(dialogues)) {
    errors.push('dialogues:not-object');
  } else {
    exactKeys(dialogues, HARBOR_NPCS.map((n) => n.id), 'dialogues', errors);
    const allLines = new Set();
    for (const npc of HARBOR_NPCS) {
      const d = dialogues[npc.id];
      const p = `dialogues.${npc.id}`;
      if (!d || typeof d !== 'object' || Array.isArray(d)) { errors.push(`${p}:not-object`); continue; }
      exactKeys(d, [...DIALOGUE_MOMENTS], p, errors);
      for (const moment of DIALOGUE_MOMENTS) {
        const lines = d[moment];
        if (!Array.isArray(lines) || lines.length !== 2) { errors.push(`${p}.${moment}:count`); continue; }
        lines.forEach((line, j) => {
          if (!isKoreanText(line)) errors.push(`${p}.${moment}[${j}]:korean-line`);
          else if (allLines.has(line)) errors.push(`${p}.${moment}[${j}]:line-duplicate`);
          else allLines.add(line);
        });
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

// --- progress helpers -----------------------------------------------------
function checkCompletedPrefix(completed, path, errors) {
  if (!Array.isArray(completed)) { errors.push(`${path}:not-array`); return false; }
  if (completed.length > REQUIRED_STAGE_IDS.length) { errors.push(`${path}:too-long`); return false; }
  for (let i = 0; i < completed.length; i += 1) {
    if (completed[i] !== REQUIRED_STAGE_IDS[i]) { errors.push(`${path}:not-prefix`); return false; }
  }
  return true;
}

export function availableStages(completedStageIds = []) {
  const { data, errors } = snapInput(completedStageIds, 'completedStageIds');
  if (!errors.length) checkCompletedPrefix(data, 'completedStageIds', errors);
  if (errors.length) return { ok: false, errors };
  const next = data.length < REQUIRED_STAGE_IDS.length ? REQUIRED_STAGE_IDS[data.length] : null;
  return {
    ok: true, errors: [], completedCount: data.length,
    availableStageIds: next ? [next] : [], nextStageId: next,
    isComplete: next === null,
  };
}

export function planRewardClaim(input) {
  const { data, errors } = snapInput(input, 'claim');
  if (errors.length) return { ok: false, errors };
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, errors: ['claim:not-object'] };
  exactKeys(data, ['stageId', 'completedStageIds', 'claimedReceiptIds'], 'claim', errors);
  const stageIdx = REQUIRED_STAGE_IDS.indexOf(data.stageId);
  if (stageIdx < 0) errors.push('claim:stage-unregistered');
  checkCompletedPrefix(data.completedStageIds, 'claim.completedStageIds', errors);
  if (stageIdx >= 0 && Array.isArray(data.completedStageIds)
    && !data.completedStageIds.includes(data.stageId)) errors.push('claim:stage-not-completed');
  if (!Array.isArray(data.claimedReceiptIds)) errors.push('claim:claimed-not-array');
  else {
    const seen = new Set();
    for (const receipt of data.claimedReceiptIds) {
      if (typeof receipt !== 'string' || seen.has(receipt)) { errors.push('claim:receipt-duplicate'); continue; }
      seen.add(receipt);
      const m = /^quest_reward:([a-z][a-z0-9_]*)$/.exec(receipt);
      if (!m || !Array.isArray(data.completedStageIds) || !data.completedStageIds.includes(m[1])) {
        errors.push('claim:receipt-forged');
      }
    }
  }
  if (errors.length) return { ok: false, errors };
  const receiptId = `quest_reward:${data.stageId}`;
  const alreadyClaimed = data.claimedReceiptIds.includes(receiptId);
  const reward = HARBOR_QUEST_STAGES[stageIdx].reward;
  return {
    ok: true, errors: [], stageId: data.stageId, receiptId,
    idempotencyKey: receiptId, alreadyClaimed,
    reward: alreadyClaimed ? { silver: 0, xp: 0, itemId: null } : { ...reward },
    atomicSaveWith: ['claimedReceiptIds', 'completedStageIds'],
  };
}

export function planDialogue(input) {
  const { data, errors } = snapInput(input, 'dialogue');
  if (errors.length) return { ok: false, errors };
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, errors: ['dialogue:not-object'] };
  exactKeys(data, ['npcId', 'moment', 'completedStageIds'], 'dialogue', errors);
  if (!TARGET_REGISTRIES.npc.has(data.npcId)) errors.push('dialogue:npc-unregistered');
  if (!DIALOGUE_MOMENTS.includes(data.moment)) errors.push('dialogue:moment-unregistered');
  checkCompletedPrefix(data.completedStageIds, 'dialogue.completedStageIds', errors);
  if (data.moment === 'done' && Array.isArray(data.completedStageIds)
    && data.completedStageIds.length === 0) errors.push('dialogue:done-before-progress');
  if (errors.length) return { ok: false, errors };
  const lines = HARBOR_DIALOGUES[data.npcId][data.moment];
  const lineIndex = Math.min(data.completedStageIds.length, lines.length - 1);
  const npc = HARBOR_NPCS.find((n) => n.id === data.npcId);
  return {
    ok: true, errors: [], npcId: data.npcId, npcNameKo: npc.nameKo,
    moment: data.moment, lineIndex, lineKo: lines[lineIndex],
  };
}

export function getStage(stageId) {
  if (typeof stageId !== 'string') return null;
  return HARBOR_QUEST_STAGES.find((s) => s.id === stageId) || null;
}

export function listStages() { return [...HARBOR_QUEST_STAGES]; }
export function listNpcs() { return [...HARBOR_NPCS]; }
