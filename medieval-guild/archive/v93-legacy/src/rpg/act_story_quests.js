// act_story_quests.js — Act I~IV 정통 스토리 퀘스트 라인 (디아블로 블록 E)
//
// 순수 함수 모듈: 상태를 저장하지 않으며 입력(state/progress)을 절대 변경하지 않는다.
// 호출자는 반환된 새 state를 보관했다가 다음 호출에 다시 넘긴다. DOM 접근 없음.
//
// 구성: Act I 아르덴 수도원·지하묘지 / Act II 잿빛 사막 유적 /
//       Act III 저주받은 늪지 신전·아즈고라스 / Act IV 심연의 지옥 성채.
//       각 액트 메인 퀘스트 5개, 전역 순서(액트→순번)로 한 줄로 이어진다.
//
// 상태 머신: available -> active -> completed
//   - available: 이전 퀘스트(전역 순서상 바로 앞)가 completed인 퀘스트.
//                첫 퀘스트는 시작부터 available이다. 별도 저장 없이 파생한다.
//   - acceptQuest 로만 active가 되고, completeQuest 로만 completed가 된다.
//   - 순서 위반(이전 퀘스트 미완료)·조건 미충족·미수락 완료 시도는 거부되며
//     상태·보상·원장이 전혀 바뀌지 않는다(입력 state를 그대로 반환).
//
// 멱등성: 보상 지급과 claimedQuestIds 기록은 같은 새 state 객체 안에서
//   원자적으로 함께 일어난다. completed 집합과 claimedQuestIds는 항상 같아야
//   하며, 어긋난 저장본은 restoreStoryState가 거부한다. 저장·재로드(JSON
//   직렬화) 후 같은 퀘스트를 다시 완료 시도해도 duplicate:true로 재생만 하고
//   보상·구역 해금을 두 번 지급하지 않는다.
//
// 보상: 스킬 포인트 +1 / 스탯 포인트 +5 / 확정 룬·열쇠 아이템 /
//       다음 구역 해금 / 소수 은화(내림·절삭 없이 그대로 보존).
//
// RNG : 함수형 (() => number) 또는 { next() } 객체를 받는다. 대사 변형 선택에만
//       쓰이며, 생략하면 추첨 없이 첫 대사를 쓴다. 추첨값은 유한한 [0, 1)
//       숫자여야 하고, NaN/Infinity/범위 밖/예외 RNG는 클램프 없이
//       invalid_rng로 거부한다(상태 무변경). 비결정적 난수는 쓰지 않는다.
//
// 저장/재로드 계약 (본편 연결 시 반드시 이 경로만 사용할 것):
//   - createStoryState는 신규 게임 전용이다. claimedQuestIds를 항상 빈 배열로
//     시작하므로 저장본 재로드에 쓰면 수령 원장이 사라져 보상을 다시 받을 수
//     있다. 재로드는 serializeStoryState -> restoreStoryState 경로만 쓴다.

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

export const ACTS = deepFreeze([
  { act: 1, id: 'act1', name: 'Act I — 아르덴 수도원', zones: ['arden_monastery', 'monastery_crypt', 'crypt_depths'] },
  { act: 2, id: 'act2', name: 'Act II — 잿빛 사막 유적', zones: ['ashen_desert', 'sunken_ruins', 'tomb_of_kings'] },
  { act: 3, id: 'act3', name: 'Act III — 저주받은 늪지 신전', zones: ['cursed_swamp', 'swamp_temple', 'azgoras_lair'] },
  { act: 4, id: 'act4', name: 'Act IV — 심연의 지옥 성채', zones: ['hell_fortress_gate', 'hell_fortress', 'abyss_throne'] },
]);

// objective.type: reach_zone | clear_zone | defeat_boss | collect_item | slay
// reward: { skillPoints?, statPoints?, silver?, items?: {id: count}, unlockZone? }
export const QUESTS = deepFreeze([
  // ---- Act I — 아르덴 수도원 · 지하묘지 -----------------------------------
  {
    id: 'act1_q1_monastery_bell', act: 1, order: 1, title: '수도원의 종소리',
    giver: '수도원장 엘리아스', zone: 'arden_monastery',
    startDialogue: [
      '종이 울리지 않은 지 사흘째다. 수도원 안뜰을 살펴봐 주게.',
      '자네가 그 소문의 길드 용병인가. 안뜰부터 확인해 주게.',
    ],
    completeDialogue: ['안뜰의 망자들이… 지하에서 올라온 것이 틀림없네.'],
    objective: { type: 'reach_zone', targetId: 'arden_monastery', count: 1 },
    reward: { silver: 50.5, unlockZone: 'monastery_crypt' },
  },
  {
    id: 'act1_q2_crypt_cleansing', act: 1, order: 2, title: '지하묘지 정화',
    giver: '수도원장 엘리아스', zone: 'monastery_crypt',
    startDialogue: ['지하묘지의 망자들을 잠재워 주게. 열 구면 길이 열릴 걸세.'],
    completeDialogue: ['고맙네. 묘지 깊은 곳에서 낯선 기척이 느껴진다네.'],
    objective: { type: 'slay', targetId: 'crypt_skeleton', count: 10 },
    reward: { statPoints: 5, silver: 75.25 },
  },
  {
    id: 'act1_q3_sealed_relic', act: 1, order: 3, title: '봉인된 성유물',
    giver: '기록관 미라', zone: 'monastery_crypt',
    startDialogue: ['봉인된 성유물을 되찾아 주세요. 망자들이 지키고 있을 거예요.'],
    completeDialogue: ['이 성유물이면 심층부의 봉인을 약하게 만들 수 있어요.'],
    objective: { type: 'collect_item', targetId: 'sealed_relic', count: 1 },
    reward: { skillPoints: 1, items: { 'rune:tal': 1 } },
  },
  {
    id: 'act1_q4_crypt_depths', act: 1, order: 4, title: '묘지 심층부',
    giver: '기록관 미라', zone: 'crypt_depths',
    startDialogue: ['심층부로 내려가 봉인의 근원을 확인해 주세요.'],
    completeDialogue: ['봉인은 안쪽에서 풀리고 있었군요. 누군가 손을 쓴 겁니다.'],
    objective: { type: 'clear_zone', targetId: 'crypt_depths', count: 1 },
    reward: { silver: 120.5, items: { crypt_key: 1 } },
  },
  {
    id: 'act1_q5_bone_warden', act: 1, order: 5, title: '뼈의 감시자',
    giver: '수도원장 엘리아스', zone: 'crypt_depths',
    startDialogue: ['뼈의 감시자를 쓰러뜨리게. 그래야 사막으로 가는 길이 열리네.'],
    completeDialogue: ['감시자가 무너졌네. 잿빛 사막의 유적이 자네를 기다리네.'],
    objective: { type: 'defeat_boss', targetId: 'bone_warden', count: 1 },
    reward: { skillPoints: 1, statPoints: 5, unlockZone: 'ashen_desert' },
  },
  // ---- Act II — 잿빛 사막 유적 ---------------------------------------------
  {
    id: 'act2_q1_ashen_desert', act: 2, order: 1, title: '잿빛 사막 횡단',
    giver: '카라반 대장 하산', zone: 'ashen_desert',
    startDialogue: ['사막을 건너 유적 입구까지 닿으면 카라반이 길을 열겠네.'],
    completeDialogue: ['살아 돌아왔군. 유적 입구는 저 모래 언덕 너머일세.'],
    objective: { type: 'reach_zone', targetId: 'ashen_desert', count: 1 },
    reward: { silver: 100.75, unlockZone: 'sunken_ruins' },
  },
  {
    id: 'act2_q2_sunken_ruins', act: 2, order: 2, title: '가라앉은 유적',
    giver: '카라반 대장 하산', zone: 'sunken_ruins',
    startDialogue: ['유적 안의 모래 망령들을 쓸어 주게.'],
    completeDialogue: ['망령이 걷히니 왕들의 무덤 문양이 드러나는군.'],
    objective: { type: 'slay', targetId: 'sand_wraith', count: 15 },
    reward: { statPoints: 5, silver: 150.5 },
  },
  {
    id: 'act2_q3_tomb_key', act: 2, order: 3, title: '무덤의 열쇠 조각',
    giver: '유적 안내인 세라', zone: 'sunken_ruins',
    startDialogue: ['열쇠 조각 세 개를 모아 주세요. 무덤 문을 열 수 있어요.'],
    completeDialogue: ['조각이 맞물렸어요. 왕들의 무덤으로 가죠.'],
    objective: { type: 'collect_item', targetId: 'tomb_key_shard', count: 3 },
    reward: { skillPoints: 1, items: { tomb_key: 1 } },
  },
  {
    id: 'act2_q4_tomb_of_kings', act: 2, order: 4, title: '왕들의 무덤',
    giver: '유적 안내인 세라', zone: 'tomb_of_kings',
    startDialogue: ['무덤 내부를 정화해 주세요. 왕들의 잠을 깨운 자가 있어요.'],
    completeDialogue: ['왕들의 분노가 가라앉았어요. 하지만 최심층에 무언가 있어요.'],
    objective: { type: 'clear_zone', targetId: 'tomb_of_kings', count: 1 },
    reward: { silver: 200.25, items: { 'rune:ral': 1 } },
  },
  {
    id: 'act2_q5_sand_sovereign', act: 2, order: 5, title: '모래의 군주',
    giver: '카라반 대장 하산', zone: 'tomb_of_kings',
    startDialogue: ['모래의 군주를 꺾게. 늪지로 가는 옛길이 열릴 걸세.'],
    completeDialogue: ['군주가 모래로 돌아갔네. 늪지 신전의 저주가 자네를 부르네.'],
    objective: { type: 'defeat_boss', targetId: 'sand_sovereign', count: 1 },
    reward: { skillPoints: 1, statPoints: 5, unlockZone: 'cursed_swamp' },
  },
  // ---- Act III — 저주받은 늪지 신전 · 아즈고라스 ---------------------------
  {
    id: 'act3_q1_cursed_swamp', act: 3, order: 1, title: '저주받은 늪지',
    giver: '늪지 은자 오르문', zone: 'cursed_swamp',
    startDialogue: ['늪의 안개를 뚫고 신전 앞까지 닿아 보게.'],
    completeDialogue: ['안개 너머 신전이 보이네. 저주는 신전 안에서 시작됐네.'],
    objective: { type: 'reach_zone', targetId: 'cursed_swamp', count: 1 },
    reward: { silver: 175.5, unlockZone: 'swamp_temple' },
  },
  {
    id: 'act3_q2_swamp_acolytes', act: 3, order: 2, title: '늪의 사도들',
    giver: '늪지 은자 오르문', zone: 'swamp_temple',
    startDialogue: ['아즈고라스의 사도들을 처단하게. 열두 명이면 의식이 멈추네.'],
    completeDialogue: ['의식이 끊겼네. 아즈고라스가 분노하고 있네.'],
    objective: { type: 'slay', targetId: 'swamp_acolyte', count: 12 },
    reward: { statPoints: 5, silver: 225.75 },
  },
  {
    id: 'act3_q3_purifying_incense', act: 3, order: 3, title: '정화의 향',
    giver: '신전 수호자 린', zone: 'swamp_temple',
    startDialogue: ['정화의 향 두 개를 모아 주세요. 소굴의 독기를 걷어낼 수 있어요.'],
    completeDialogue: ['향이 준비됐어요. 아즈고라스의 소굴로 들어갈 수 있어요.'],
    objective: { type: 'collect_item', targetId: 'purifying_incense', count: 2 },
    reward: { skillPoints: 1, items: { 'rune:ort': 1 } },
  },
  {
    id: 'act3_q4_azgoras_lair', act: 3, order: 4, title: '아즈고라스의 소굴',
    giver: '신전 수호자 린', zone: 'azgoras_lair',
    startDialogue: ['소굴을 정화해 주세요. 아즈고라스가 그 안에 있어요.'],
    completeDialogue: ['소굴의 독기가 걷혔어요. 이제 아즈고라스 본체만 남았어요.'],
    objective: { type: 'clear_zone', targetId: 'azgoras_lair', count: 1 },
    reward: { silver: 300.5, items: { temple_key: 1 } },
  },
  {
    id: 'act3_q5_azgoras', act: 3, order: 5, title: '아즈고라스',
    giver: '늪지 은자 오르문', zone: 'azgoras_lair',
    startDialogue: ['아즈고라스를 쓰러뜨리게. 심연의 문이 그 뒤에 있네.'],
    completeDialogue: ['아즈고라스가 무너졌네. 지옥 성채의 문이 열렸네.'],
    objective: { type: 'defeat_boss', targetId: 'azgoras', count: 1 },
    reward: { skillPoints: 1, statPoints: 5, unlockZone: 'hell_fortress_gate' },
  },
  // ---- Act IV — 심연의 지옥 성채 -------------------------------------------
  {
    id: 'act4_q1_hell_gate', act: 4, order: 1, title: '지옥 성채의 문',
    giver: '길드장 바르토', zone: 'hell_fortress_gate',
    startDialogue: ['성채 문 앞까지 닿아라. 길드의 전부가 거기 걸렸다.'],
    completeDialogue: ['문 앞이다. 안쪽에서 심연의 숨결이 새어 나온다.'],
    objective: { type: 'reach_zone', targetId: 'hell_fortress_gate', count: 1 },
    reward: { silver: 250.25, unlockZone: 'hell_fortress' },
  },
  {
    id: 'act4_q2_hell_legion', act: 4, order: 2, title: '지옥 군단',
    giver: '길드장 바르토', zone: 'hell_fortress',
    startDialogue: ['성채 안 지옥 군단을 스무 마리 베어라.'],
    completeDialogue: ['군단이 물러났다. 옥좌로 가는 길이 보인다.'],
    objective: { type: 'slay', targetId: 'hell_legionnaire', count: 20 },
    reward: { statPoints: 5, silver: 400.5 },
  },
  {
    id: 'act4_q3_abyss_rune', act: 4, order: 3, title: '심연의 룬',
    giver: '기록관 미라', zone: 'hell_fortress',
    startDialogue: ['심연의 룬을 회수해 주세요. 옥좌의 봉인을 여는 열쇠예요.'],
    completeDialogue: ['룬이 공명하고 있어요. 옥좌의 봉인이 풀릴 거예요.'],
    objective: { type: 'collect_item', targetId: 'abyss_rune_stone', count: 1 },
    reward: { skillPoints: 1, items: { 'rune:thul': 1, abyss_key: 1 } },
  },
  {
    id: 'act4_q4_abyss_throne', act: 4, order: 4, title: '심연의 옥좌',
    giver: '기록관 미라', zone: 'abyss_throne',
    startDialogue: ['옥좌의 방을 정화해 주세요. 심연의 군주가 깨어나고 있어요.'],
    completeDialogue: ['방이 정화됐어요. 군주가 직접 모습을 드러낼 거예요.'],
    objective: { type: 'clear_zone', targetId: 'abyss_throne', count: 1 },
    reward: { silver: 500.75, items: { 'rune:amn': 1 } },
  },
  {
    id: 'act4_q5_abyss_lord', act: 4, order: 5, title: '심연의 군주',
    giver: '길드장 바르토', zone: 'abyss_throne',
    startDialogue: ['심연의 군주를 끝내라. 이야기의 마지막 장이다.'],
    completeDialogue: ['군주가 쓰러졌다. 잿빛 길드의 이름이 전설이 됐다.'],
    objective: { type: 'defeat_boss', targetId: 'abyss_lord', count: 1 },
    reward: { skillPoints: 1, statPoints: 5, silver: 1000.5, unlockZone: 'abyss_throne_cleared' },
  },
]);

const QUEST_INDEX = new Map(QUESTS.map((q, i) => [q.id, i]));

export function getQuest(questId) {
  const i = QUEST_INDEX.get(questId);
  return i === undefined ? null : QUESTS[i];
}

export function listQuestsByAct(act) {
  return QUESTS.filter((q) => q.act === act);
}

// ---- 입력 검증 ---------------------------------------------------------------

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function isNonNegFinite(v) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

function isNonNegInt(v) {
  return Number.isInteger(v) && v >= 0;
}

function isStringArray(v) {
  return Array.isArray(v) && v.every((x) => typeof x === 'string' && x.length > 0);
}

function validInventory(inv) {
  return isPlainObject(inv)
    && Object.entries(inv).every(([k, n]) => k.length > 0 && Number.isInteger(n) && n > 0);
}

// 상태 무결성: completed 집합 == claimedQuestIds 집합, 완료는 전역 순서의
// 접두사(prefix)여야 하고, active는 최대 1개이며 그 이전 퀘스트는 완료 상태.
// 어긋난(오염된) 상태는 예외 없이 거부 대상이다.
export function isValidStoryState(state) {
  if (!isPlainObject(state)) return false;
  if (state.version !== 1) return false;
  if (!isNonNegFinite(state.silver)) return false;
  if (!isNonNegInt(state.skillPoints) || !isNonNegInt(state.statPoints)) return false;
  if (!validInventory(state.inventory)) return false;
  if (!isStringArray(state.unlockedZones)) return false;
  if (new Set(state.unlockedZones).size !== state.unlockedZones.length) return false;
  if (!isPlainObject(state.questStatus)) return false;
  if (!isStringArray(state.claimedQuestIds)) return false;
  if (new Set(state.claimedQuestIds).size !== state.claimedQuestIds.length) return false;

  const claimed = new Set(state.claimedQuestIds);
  let seenIncomplete = false;
  let activeCount = 0;
  for (const quest of QUESTS) {
    const status = state.questStatus[quest.id];
    if (status !== undefined && status !== 'active' && status !== 'completed') return false;
    const completed = status === 'completed';
    if (completed !== claimed.has(quest.id)) return false; // 지급-원장 불일치
    if (completed && seenIncomplete) return false; // 순서 건너뛴 완료
    if (!completed) seenIncomplete = true;
    if (status === 'active') {
      activeCount += 1;
      if (activeCount > 1) return false;
    }
  }
  for (const id of Object.keys(state.questStatus)) {
    if (!QUEST_INDEX.has(id)) return false;
  }
  for (const id of claimed) {
    if (!QUEST_INDEX.has(id)) return false;
  }
  // active 퀘스트의 이전 퀘스트는 모두 completed여야 한다(접두사 검사로 보장:
  // active보다 뒤의 completed가 있으면 위에서 이미 거부된다).
  return true;
}

function cloneState(state) {
  return {
    version: 1,
    silver: state.silver,
    skillPoints: state.skillPoints,
    statPoints: state.statPoints,
    inventory: { ...state.inventory },
    unlockedZones: [...state.unlockedZones],
    questStatus: { ...state.questStatus },
    claimedQuestIds: [...state.claimedQuestIds],
  };
}

// ---- 생성 / 저장 / 재로드 -----------------------------------------------------

// 신규 게임 전용. 오염 입력은 예외 없이 null을 반환한다.
export function createStoryState(init) {
  const input = init === undefined ? {} : init;
  if (!isPlainObject(input)) return null;
  const silver = input.silver === undefined ? 0 : input.silver;
  const skillPoints = input.skillPoints === undefined ? 0 : input.skillPoints;
  const statPoints = input.statPoints === undefined ? 0 : input.statPoints;
  const inventory = input.inventory === undefined ? {} : input.inventory;
  const unlockedZones = input.unlockedZones === undefined ? ['arden_monastery'] : input.unlockedZones;
  if (!isNonNegFinite(silver)) return null;
  if (!isNonNegInt(skillPoints) || !isNonNegInt(statPoints)) return null;
  if (!validInventory(inventory)) return null;
  if (!isStringArray(unlockedZones)) return null;
  if (new Set(unlockedZones).size !== unlockedZones.length) return null;
  return {
    version: 1,
    silver,
    skillPoints,
    statPoints,
    inventory: { ...inventory },
    unlockedZones: [...unlockedZones],
    questStatus: {},
    claimedQuestIds: [],
  };
}

export function serializeStoryState(state) {
  if (!isValidStoryState(state)) return null;
  return JSON.stringify(cloneState(state));
}

// JSON 문자열 또는 파싱된 객체를 받는다. 오염·불일치 저장본은 null.
export function restoreStoryState(saved) {
  let parsed = saved;
  if (typeof saved === 'string') {
    try {
      parsed = JSON.parse(saved);
    } catch {
      return null;
    }
  }
  if (!isValidStoryState(parsed)) return null;
  return cloneState(parsed);
}

// ---- 조회 ---------------------------------------------------------------------

// 'available' | 'active' | 'completed' | 'locked' | null(미지 퀘스트/오염 상태)
export function getQuestStatus(state, questId) {
  if (!isValidStoryState(state)) return null;
  const idx = QUEST_INDEX.get(questId);
  if (idx === undefined) return null;
  const stored = state.questStatus[questId];
  if (stored) return stored;
  if (idx === 0) return 'available';
  return state.questStatus[QUESTS[idx - 1].id] === 'completed' ? 'available' : 'locked';
}

export function availableQuests(state) {
  if (!isValidStoryState(state)) return [];
  return QUESTS.filter((q) => getQuestStatus(state, q.id) === 'available');
}

export function isZoneUnlocked(state, zoneId) {
  return isValidStoryState(state) && state.unlockedZones.includes(zoneId);
}

// ---- RNG (대사 변형 선택 전용) -------------------------------------------------

// 성공 시 [0,1) 숫자, 실패 시 null. 함수형·{next()} 양쪽 호환.
function drawUnit(rng) {
  try {
    const v = typeof rng === 'function' ? rng() : rng && typeof rng.next === 'function' ? rng.next() : undefined;
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1 ? v : null;
  } catch {
    return null;
  }
}

// rng 생략 시 첫 대사. 잘못된 rng면 null(호출자가 invalid_rng로 거부).
function pickDialogue(lines, rng) {
  if (rng === undefined || rng === null) return lines[0];
  const v = drawUnit(rng);
  if (v === null) return null;
  return lines[Math.floor(v * lines.length)];
}

// ---- 목표 조건 -----------------------------------------------------------------

// progress: { zones?: string[], clearedZones?: string[], bosses?: string[],
//             items?: {id: count}, slain?: {id: count} }
// 오염된 progress는 예외 없이 false.
export function checkObjective(quest, progress) {
  if (!quest || !isPlainObject(quest.objective) || !isPlainObject(progress)) return false;
  const { type, targetId, count } = quest.objective;
  if (typeof targetId !== 'string' || !Number.isInteger(count) || count < 1) return false;
  switch (type) {
    case 'reach_zone':
      return isStringArray(progress.zones ?? []) && (progress.zones ?? []).includes(targetId);
    case 'clear_zone':
      return isStringArray(progress.clearedZones ?? []) && (progress.clearedZones ?? []).includes(targetId);
    case 'defeat_boss':
      return isStringArray(progress.bosses ?? []) && (progress.bosses ?? []).includes(targetId);
    case 'collect_item': {
      const n = isPlainObject(progress.items) ? progress.items[targetId] : undefined;
      return Number.isInteger(n) && n >= count;
    }
    case 'slay': {
      const n = isPlainObject(progress.slain) ? progress.slain[targetId] : undefined;
      return Number.isInteger(n) && n >= count;
    }
    default:
      return false;
  }
}

// ---- 전이 -----------------------------------------------------------------------

function reject(state, error) {
  return { ok: false, error, state, duplicate: false, reward: null, dialogue: null };
}

// available -> active. 순서 위반·재수락·완료 퀘스트 수락은 무변경 거부.
export function acceptQuest(state, questId, rng) {
  if (!isValidStoryState(state)) return reject(state, 'invalid_state');
  const quest = getQuest(questId);
  if (!quest) return reject(state, 'unknown_quest');
  const status = getQuestStatus(state, questId);
  if (status === 'completed') return reject(state, 'already_completed');
  if (status === 'active') return reject(state, 'already_active');
  if (status !== 'available') return reject(state, 'prerequisite_incomplete');
  const dialogue = pickDialogue(quest.startDialogue, rng);
  if (dialogue === null) return reject(state, 'invalid_rng');
  const next = cloneState(state);
  next.questStatus[questId] = 'active';
  return { ok: true, error: null, state: next, quest, dialogue, duplicate: false, reward: null };
}

// active -> completed. 보상 지급 + claimedQuestIds 기록 + 구역 해금을 한
// state에서 원자적으로 적용한다. 이미 완료된 퀘스트는 duplicate:true로
// 재생만 하고 아무것도 다시 지급하지 않는다(RNG도 소비하지 않는다).
export function completeQuest(state, questId, progress, rng) {
  if (!isValidStoryState(state)) return reject(state, 'invalid_state');
  const quest = getQuest(questId);
  if (!quest) return reject(state, 'unknown_quest');
  const status = getQuestStatus(state, questId);
  if (status === 'completed') {
    return { ok: true, error: null, state, quest, dialogue: quest.completeDialogue[0], duplicate: true, reward: null };
  }
  if (status !== 'active') return reject(state, 'not_active');
  if (!checkObjective(quest, progress)) return reject(state, 'objective_incomplete');
  const dialogue = pickDialogue(quest.completeDialogue, rng);
  if (dialogue === null) return reject(state, 'invalid_rng');

  const r = quest.reward;
  const next = cloneState(state);
  next.questStatus[questId] = 'completed';
  next.claimedQuestIds.push(questId);
  next.skillPoints += r.skillPoints ?? 0;
  next.statPoints += r.statPoints ?? 0;
  next.silver += r.silver ?? 0; // 소수 은화 보존: 내림/절삭 없음
  for (const [itemId, n] of Object.entries(r.items ?? {})) {
    next.inventory[itemId] = (next.inventory[itemId] ?? 0) + n;
  }
  let unlockedZone = null;
  if (r.unlockZone && !next.unlockedZones.includes(r.unlockZone)) {
    next.unlockedZones.push(r.unlockZone);
    unlockedZone = r.unlockZone;
  }
  return {
    ok: true,
    error: null,
    state: next,
    quest,
    dialogue,
    duplicate: false,
    reward: {
      skillPoints: r.skillPoints ?? 0,
      statPoints: r.statPoints ?? 0,
      silver: r.silver ?? 0,
      items: { ...(r.items ?? {}) },
      unlockZone: unlockedZone,
    },
  };
}

export default {
  ACTS,
  QUESTS,
  getQuest,
  listQuestsByAct,
  isValidStoryState,
  createStoryState,
  serializeStoryState,
  restoreStoryState,
  getQuestStatus,
  availableQuests,
  isZoneUnlocked,
  checkObjective,
  acceptQuest,
  completeQuest,
};
