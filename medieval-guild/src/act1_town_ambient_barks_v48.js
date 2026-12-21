// GGG2 — 아르덴 성 마을 말풍선(ambient barks) v4.8
// 주민·상인·경비병 12명 × 4종 = 48종. 시간대(새벽/낮/황혼/밤)와
// 퀘스트 진행도(시작 전/진행 중/보스 격파 후)에 따라 순수 함수로 선택한다.
// DOM·Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 미검증.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});

export const TIME_BANDS = Object.freeze(['dawn', 'day', 'dusk', 'night']);
export const QUEST_STAGES = Object.freeze(['not_started', 'in_progress', 'boss_defeated']);
export const BOSS_DEFEAT_RECORD = 'boss_defeat:blood_lord';
export const MAX_SIMULTANEOUS_BARKS = 3;

export const TOWN_NPCS = Object.freeze([
  { id: 'bram', name: '브람', role: 'blacksmith', roleLabel: '대장장이' },
  { id: 'mira', name: '미라', role: 'herbalist', roleLabel: '약초상' },
  { id: 'thomas', name: '토마스', role: 'merchant', roleLabel: '잡화상인' },
  { id: 'sera', name: '세라', role: 'innkeeper', roleLabel: '여관 주인' },
  { id: 'garrick', name: '개릭', role: 'guard_captain', roleLabel: '경비대장' },
  { id: 'hilda', name: '힐다', role: 'baker', roleLabel: '제빵사' },
  { id: 'rosa', name: '로사', role: 'tailor', roleLabel: '재봉사' },
  { id: 'anselm', name: '안셀름', role: 'priest', roleLabel: '사제' },
  { id: 'rina', name: '리나', role: 'alchemist', roleLabel: '연금술사' },
  { id: 'pyotr', name: '표트르', role: 'stablehand', roleLabel: '마구간지기' },
  { id: 'yuna', name: '유나', role: 'guild_clerk', roleLabel: '길드 접수원' },
  { id: 'fen', name: '펜 할아버지', role: 'elder', roleLabel: '마을 장로' },
].map((n) => Object.freeze(n)));

const NPC_IDS = new Set(TOWN_NPCS.map((n) => n.id));

// npcId -> [낮 시간대, 밤 시간대, 진행 중, 격파 후] 대사
const LINES = {
  bram: [
    '화로가 달궈졌으니 칼날부터 손보게.',
    '밤새 망치 소리가 시끄러웠다면 미안하네.',
    '카타콤에 갈 거면 방패 끈부터 단단히 조이게.',
    '아즈고라스를 꺾은 칼이라니, 평생 자랑거리야!',
  ],
  mira: [
    '아침 이슬 맞은 약초가 제일 싱싱해요.',
    '밤길엔 독버섯을 밟지 않게 조심하세요.',
    '상처가 깊어지기 전에 물약부터 챙기세요.',
    '이제 숲에서도 약초를 마음 놓고 캘 수 있겠어요.',
  ],
  thomas: [
    '오늘 들어온 물건은 눈여겨볼 만합니다.',
    '가게 문은 닫았지만 단골은 언제나 환영이죠.',
    '던전 다녀오실 거면 횃불 값은 아끼지 마세요.',
    '성문이 다시 붐비니 장사도 살아나겠어요!',
  ],
  sera: [
    '따뜻한 수프 한 그릇 하고 가세요.',
    '늦은 밤엔 빈방이 얼마 남지 않았어요.',
    '모험 전에 푹 자두는 게 제일 좋은 준비예요.',
    '오늘 밤은 영웅을 위한 잔치가 열릴 거예요!',
  ],
  garrick: [
    '성문 경비는 이상 없습니다, 여행자.',
    '밤 순찰 중이니 수상한 소리가 나면 알려주시오.',
    '카타콤 입구는 위험하니 혼자 깊이 들어가지 마시오.',
    '피의 군주가 쓰러졌으니 경비도 한결 가벼워졌소.',
  ],
  hilda: [
    '갓 구운 빵 냄새 맡고 오셨죠?',
    '내일 아침 빵 반죽을 미리 재워두는 중이에요.',
    '먼 길 떠날 땐 건빵을 넉넉히 챙기세요.',
    '승전 빵을 구웠으니 하나 가져가세요!',
  ],
  rosa: [
    '망토 자락이 해졌네요, 수선해 드릴까요?',
    '촛불 아래선 바느질이 영 더디네요.',
    '던전의 찬 기운엔 두꺼운 겉옷이 필요해요.',
    '영웅의 망토에 금실 자수를 놓아 드릴게요.',
  ],
  anselm: [
    '여신의 축복이 그대의 아침을 비추길.',
    '밤의 기도는 잃어버린 이들을 위한 것입니다.',
    '어둠 속에서도 성소의 빛을 잊지 마십시오.',
    '잿빛 새벽이 밝았습니다. 감사의 기도를 올립시다.',
  ],
  rina: [
    '새 물약 배합이 드디어 안정됐어요!',
    '밤 실험은 폭발 위험이 커서 조심해야 해요.',
    '정예 몬스터의 피는 좋은 재료가 되니 챙겨 오세요.',
    '아즈고라스의 잔재로 뭘 만들 수 있을지 궁금하네요.',
  ],
  pyotr: [
    '말들이 아침부터 기운이 넘치네요.',
    '밤엔 마구간 문단속을 꼭 확인합니다.',
    '먼 여정 전엔 편자부터 살펴보세요.',
    '이제 성 밖 길도 안전하게 달릴 수 있겠어요!',
  ],
  yuna: [
    '길드 게시판에 새 의뢰가 붙었어요.',
    '접수는 마감됐지만 내일 아침 일찍 오세요.',
    '의뢰 진행 상황은 제가 기록해 두고 있어요.',
    '1막 완료 기록, 길드 연대기에 남길게요!',
  ],
  fen: [
    '젊을 적엔 나도 성문 밖을 누볐지.',
    '밤바람이 차니 일찍들 들어가게.',
    '카타콤의 종소리가 들리면 뒤를 조심하게.',
    '살아서 이런 새벽을 볼 줄이야, 고맙네.',
  ],
};

function buildBarks() {
  const barks = [];
  for (const npc of TOWN_NPCS) {
    const [dayLine, nightLine, questLine, afterLine] = LINES[npc.id];
    barks.push(
      { id: `bark:${npc.id}:day`, npcId: npc.id, timeBands: ['dawn', 'day'], questStage: 'any', priority: 10, cooldownSec: 45, text: dayLine },
      { id: `bark:${npc.id}:night`, npcId: npc.id, timeBands: ['dusk', 'night'], questStage: 'any', priority: 10, cooldownSec: 45, text: nightLine },
      { id: `bark:${npc.id}:quest`, npcId: npc.id, timeBands: [...TIME_BANDS], questStage: 'in_progress', priority: 30, cooldownSec: 60, text: questLine },
      { id: `bark:${npc.id}:after`, npcId: npc.id, timeBands: [...TIME_BANDS], questStage: 'boss_defeated', priority: 50, cooldownSec: 90, text: afterLine },
    );
  }
  return barks;
}

export const AMBIENT_BARKS = Object.freeze(
  buildBarks().map((b) => Object.freeze({ ...b, timeBands: Object.freeze([...b.timeBands]) })),
);

// ---------- fail-closed 입력 스냅샷 (getter 미실행) ----------
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function snapshot(value, depth = 0, seen = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return { ok: true, value };
  if (typeof value === 'number') return Number.isFinite(value) ? { ok: true, value } : { ok: false };
  if (typeof value !== 'object' || depth > 6 || seen.has(value)) return { ok: false };
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const out = [];
      for (let i = 0; i < value.length; i += 1) {
        const d = Object.getOwnPropertyDescriptor(value, String(i));
        if (!d || !('value' in d)) return { ok: false }; // sparse·접근자 거부
        const s = snapshot(d.value, depth + 1, seen);
        if (!s.ok) return { ok: false };
        out.push(s.value);
      }
      return { ok: true, value: out };
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return { ok: false };
    const out = {};
    for (const key of Object.getOwnPropertyNames(value)) {
      if (FORBIDDEN_KEYS.has(key)) return { ok: false };
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !('value' in d)) return { ok: false };
      const s = snapshot(d.value, depth + 1, seen);
      if (!s.ok) return { ok: false };
      out[key] = s.value;
    }
    return { ok: true, value: out };
  } finally {
    seen.delete(value);
  }
}

function isPlainRecord(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

const HANGUL = /[가-힣]/;

export function timeBandForHour(hour) {
  if (typeof hour !== 'number' || !Number.isFinite(hour) || hour < 0 || hour >= 24) return null;
  if (hour >= 5 && hour < 9) return 'dawn';
  if (hour >= 9 && hour < 17) return 'day';
  if (hour >= 17 && hour < 20) return 'dusk';
  return 'night';
}

export function validateBark(bark) {
  const s = snapshot(bark);
  if (!s.ok || !isPlainRecord(s.value)) return { ok: false, reason: 'bark-shape' };
  const b = s.value;
  const keys = Object.keys(b).sort().join(',');
  if (keys !== 'cooldownSec,id,npcId,priority,questStage,text,timeBands') {
    return { ok: false, reason: 'bark-keys' };
  }
  if (!NPC_IDS.has(b.npcId)) return { ok: false, reason: 'npc-unknown' };
  if (typeof b.id !== 'string' || !b.id.startsWith(`bark:${b.npcId}:`) || b.id.length > 48) {
    return { ok: false, reason: 'bark-id' };
  }
  if (!Array.isArray(b.timeBands) || b.timeBands.length < 1 || b.timeBands.length > 4) {
    return { ok: false, reason: 'time-bands' };
  }
  if (new Set(b.timeBands).size !== b.timeBands.length
    || b.timeBands.some((t) => !TIME_BANDS.includes(t))) {
    return { ok: false, reason: 'time-bands' };
  }
  if (b.questStage !== 'any' && !QUEST_STAGES.includes(b.questStage)) {
    return { ok: false, reason: 'quest-stage' };
  }
  if (!Number.isInteger(b.priority) || b.priority < 0 || b.priority > 100) {
    return { ok: false, reason: 'priority' };
  }
  if (!Number.isInteger(b.cooldownSec) || b.cooldownSec < 5 || b.cooldownSec > 600) {
    return { ok: false, reason: 'cooldown' };
  }
  if (typeof b.text !== 'string' || b.text.length < 4 || b.text.length > 60 || !HANGUL.test(b.text)) {
    return { ok: false, reason: 'text' };
  }
  return { ok: true };
}

export function validateCatalog(barks = AMBIENT_BARKS) {
  const s = snapshot(barks);
  if (!s.ok || !Array.isArray(s.value)) return { ok: false, reason: 'catalog-shape' };
  const list = s.value;
  if (list.length !== 48) return { ok: false, reason: 'catalog-count', count: list.length };
  const ids = new Set();
  const texts = new Set();
  const perNpc = new Map(TOWN_NPCS.map((n) => [n.id, []]));
  for (const b of list) {
    const v = validateBark(b);
    if (!v.ok) return v;
    if (ids.has(b.id)) return { ok: false, reason: 'duplicate-id', id: b.id };
    if (texts.has(b.text)) return { ok: false, reason: 'duplicate-text', id: b.id };
    ids.add(b.id);
    texts.add(b.text);
    perNpc.get(b.npcId).push(b);
  }
  for (const npc of TOWN_NPCS) {
    const own = perNpc.get(npc.id);
    if (own.length !== 4) return { ok: false, reason: 'npc-count', npcId: npc.id };
    const covered = new Set(own.flatMap((b) => b.timeBands));
    if (TIME_BANDS.some((t) => !covered.has(t))) return { ok: false, reason: 'time-coverage', npcId: npc.id };
    if (!own.some((b) => b.questStage === 'in_progress')) return { ok: false, reason: 'quest-line-missing', npcId: npc.id };
    if (!own.some((b) => b.questStage === 'boss_defeated')) return { ok: false, reason: 'after-line-missing', npcId: npc.id };
    const after = own.find((b) => b.questStage === 'boss_defeated');
    const quest = own.find((b) => b.questStage === 'in_progress');
    const generic = own.filter((b) => b.questStage === 'any');
    if (!(after.priority > quest.priority && generic.every((g) => quest.priority > g.priority))) {
      return { ok: false, reason: 'priority-order', npcId: npc.id };
    }
  }
  return { ok: true, count: 48, npcCount: 12 };
}

export function getBark(id) {
  if (typeof id !== 'string') return null;
  return AMBIENT_BARKS.find((b) => b.id === id) ?? null;
}

export function listBarks(filter = {}) {
  const s = snapshot(filter);
  if (!s.ok || !isPlainRecord(s.value)) return { ok: false, reason: 'filter-shape', barks: [] };
  const { npcId, timeBand, questStage } = s.value;
  if (npcId !== undefined && !NPC_IDS.has(npcId)) return { ok: false, reason: 'npc-unknown', barks: [] };
  if (timeBand !== undefined && !TIME_BANDS.includes(timeBand)) return { ok: false, reason: 'time-band', barks: [] };
  if (questStage !== undefined && !QUEST_STAGES.includes(questStage)) return { ok: false, reason: 'quest-stage', barks: [] };
  const barks = AMBIENT_BARKS.filter((b) => (npcId === undefined || b.npcId === npcId)
    && (timeBand === undefined || b.timeBands.includes(timeBand))
    && (questStage === undefined || b.questStage === 'any' || b.questStage === questStage));
  return { ok: true, barks };
}

function extractRng(input) {
  const d = Object.getOwnPropertyDescriptor(input, 'rng');
  if (!d) return { ok: true, rng: null };
  if (!('value' in d)) return { ok: false };
  const r = d.value;
  if (r === undefined || r === null) return { ok: true, rng: null };
  if (typeof r === 'function') return { ok: true, rng: r };
  if (isPlainRecord(r)) {
    const nd = Object.getOwnPropertyDescriptor(r, 'next');
    if (nd && 'value' in nd && typeof nd.value === 'function') {
      return { ok: true, rng: () => nd.value.call(r) };
    }
  }
  return { ok: false };
}

export function planBark(input) {
  if (!isPlainRecord(input)) return { ok: false, reason: 'input-shape', bark: null };
  const rngPart = extractRng(input);
  if (!rngPart.ok) return { ok: false, reason: 'rng-shape', bark: null };
  const rest = {};
  for (const key of Object.getOwnPropertyNames(input)) {
    if (key === 'rng') continue;
    const d = Object.getOwnPropertyDescriptor(input, key);
    if (!d || !('value' in d)) return { ok: false, reason: 'input-accessor', bark: null };
    if (d.value !== undefined) rest[key] = d.value;
  }
  const s = snapshot(rest);
  if (!s.ok || !isPlainRecord(s.value)) return { ok: false, reason: 'input-shape', bark: null };
  const { npcId, hour, questStage, recentBarkIds = [], records } = s.value;
  if (!NPC_IDS.has(npcId)) return { ok: false, reason: 'npc-unknown', bark: null };
  const band = timeBandForHour(hour);
  if (!band) return { ok: false, reason: 'hour', bark: null };
  if (!QUEST_STAGES.includes(questStage)) return { ok: false, reason: 'quest-stage', bark: null };
  if (!Array.isArray(recentBarkIds) || recentBarkIds.length > 48
    || recentBarkIds.some((id) => typeof id !== 'string')) {
    return { ok: false, reason: 'recent-shape', bark: null };
  }
  if (records !== undefined && (!Array.isArray(records) || records.length > 1000
    || records.some((r) => typeof r !== 'string'))) {
    return { ok: false, reason: 'records-shape', bark: null };
  }
  // 격파 후 대사는 정본 기록이 있을 때만. 기록 없으면 진행 중으로 강등해
  // 위조된 진행도로 엔딩 대사가 새지 않게 한다.
  let stage = questStage;
  let downgraded = false;
  if (stage === 'boss_defeated' && !(records ?? []).includes(BOSS_DEFEAT_RECORD)) {
    stage = 'in_progress';
    downgraded = true;
  }
  const recent = new Set(recentBarkIds);
  const candidates = AMBIENT_BARKS
    .filter((b) => b.npcId === npcId && b.timeBands.includes(band)
      && (b.questStage === 'any' || b.questStage === stage))
    .sort((a, b) => b.priority - a.priority || (a.id < b.id ? -1 : 1));
  const fresh = candidates.filter((b) => !recent.has(b.id));
  if (fresh.length === 0) {
    return { ok: true, bark: null, reason: 'all-on-cooldown', timeBand: band, questStage: stage, downgraded };
  }
  const topPriority = fresh[0].priority;
  const top = fresh.filter((b) => b.priority === topPriority);
  let index = 0;
  if (rngPart.rng && top.length > 1) {
    let roll;
    try { roll = rngPart.rng(); } catch { return { ok: false, reason: 'rng-threw', bark: null }; }
    if (typeof roll !== 'number' || !Number.isFinite(roll) || roll < 0 || roll >= 1) {
      return { ok: false, reason: 'rng-invalid', bark: null };
    }
    index = Math.floor(roll * top.length);
  }
  const bark = top[index];
  return {
    ok: true,
    bark,
    npc: TOWN_NPCS.find((n) => n.id === npcId),
    timeBand: band,
    questStage: stage,
    downgraded,
    cooldownSec: bark.cooldownSec,
    verification: VERIFICATION_LEVELS.module,
  };
}

// 여러 NPC가 동시에 말풍선을 띄울 때: 가까운 순 최대 3개, 같은 대사 중복 없음.
export function planTownBarks(input) {
  if (!isPlainRecord(input)) return { ok: false, reason: 'input-shape', barks: [] };
  const d = Object.getOwnPropertyDescriptor(input, 'nearby');
  if (!d || !('value' in d) || !Array.isArray(d.value)) return { ok: false, reason: 'nearby-shape', barks: [] };
  const s = snapshot({ nearby: d.value });
  if (!s.ok) return { ok: false, reason: 'nearby-shape', barks: [] };
  const nearby = s.value.nearby;
  if (nearby.length > 12) return { ok: false, reason: 'nearby-count', barks: [] };
  const seenNpc = new Set();
  for (const entry of nearby) {
    if (!isPlainRecord(entry) || !NPC_IDS.has(entry.npcId)) return { ok: false, reason: 'npc-unknown', barks: [] };
    if (seenNpc.has(entry.npcId)) return { ok: false, reason: 'duplicate-npc', barks: [] };
    seenNpc.add(entry.npcId);
    if (typeof entry.distanceM !== 'number' || !Number.isFinite(entry.distanceM)
      || entry.distanceM < 0 || entry.distanceM > 1000) {
      return { ok: false, reason: 'distance', barks: [] };
    }
  }
  const sorted = [...nearby].sort((a, b) => a.distanceM - b.distanceM
    || (a.npcId < b.npcId ? -1 : 1));
  const barks = [];
  for (const entry of sorted) {
    if (barks.length >= MAX_SIMULTANEOUS_BARKS) break;
    const plan = planBark({
      npcId: entry.npcId,
      hour: entry.hour,
      questStage: entry.questStage,
      recentBarkIds: entry.recentBarkIds ?? [],
      records: entry.records,
    });
    if (!plan.ok) return { ok: false, reason: plan.reason, npcId: entry.npcId, barks: [] };
    if (plan.bark) barks.push({ npcId: entry.npcId, distanceM: entry.distanceM, bark: plan.bark });
  }
  return { ok: true, barks, maxSimultaneous: MAX_SIMULTANEOUS_BARKS };
}
