// ZZ8 몬스터 도감 30종 & 처치 마일스톤 보상 데이터 (신규 독립 모듈)
// 순수 ES module: DOM 없음, Math.random 없음, 입력 -> 반환만.
// 숫자는 테스트 가설이며 본편 통합·밸런스·실기기 검증과 구분한다.
// 보상 지급 시 영수증(codex:<monsterId>:<tier>)과 보상·처치 기록은 원자 저장해야 하며,
// 재접속/중복 클릭/재전송에도 1회만 지급한다. 위조·불완전 기록은 0 지급(fail-closed).

export const VERIFICATION_LEVELS = Object.freeze({
  module: '독립 모듈 QA',
  integration: '본편 통합 미검증',
  device: '실기기 미검증',
});

export const ACTS = Object.freeze([1, 2, 3]);
export const GRADES = Object.freeze(['normal', 'elite', 'miniboss', 'boss']);
export const ELEMENTS = Object.freeze([
  'physical', 'fire', 'frost', 'lightning', 'poison', 'shadow', 'holy',
]);
// 막별 등록 구역. 구역은 소속 막과 반드시 일치해야 한다.
export const ZONES_BY_ACT = Object.freeze({
  1: Object.freeze(['arden_field', 'byran_plain', 'crypt', 'blood_corridor']),
  2: Object.freeze(['harbor_fortress', 'coastal_cave', 'sunken_ruins', 'pirate_ship']),
  3: Object.freeze(['snow_foothills', 'frozen_ridge', 'howling_pass', 'glacier_sanctum', 'abyss_peak']),
});
// 막 보스 정본 ID (단일 ID, 완료 기록 boss_defeat:<id> 공유).
export const ACT_BOSS_IDS = Object.freeze({ 1: 'blood_lord', 2: 'fallen_archbishop', 3: 'abyss_avatar' });
// 막별 구성: 일반 6 · 정예 2 · 미니보스 1 · 보스 1 = 10종, 총 30종.
export const COMPOSITION_PER_ACT = Object.freeze({ normal: 6, elite: 2, miniboss: 1, boss: 1 });
export const MAX_KILL_COUNT = 1000000;
export const MAX_CLAIMED_RECEIPTS = 10000;

// 등급별 처치 마일스톤 3단계. 임계·보상은 단계마다 단조 증가하고 등급 상한을 넘지 않는다.
export const MILESTONES_BY_GRADE = Object.freeze({
  normal: Object.freeze([
    Object.freeze({ tier: 1, kills: 10, silver: 50, gems: 0 }),
    Object.freeze({ tier: 2, kills: 50, silver: 200, gems: 1 }),
    Object.freeze({ tier: 3, kills: 200, silver: 800, gems: 3 }),
  ]),
  elite: Object.freeze([
    Object.freeze({ tier: 1, kills: 5, silver: 150, gems: 1 }),
    Object.freeze({ tier: 2, kills: 25, silver: 600, gems: 3 }),
    Object.freeze({ tier: 3, kills: 100, silver: 2000, gems: 8 }),
  ]),
  miniboss: Object.freeze([
    Object.freeze({ tier: 1, kills: 3, silver: 400, gems: 3 }),
    Object.freeze({ tier: 2, kills: 10, silver: 1500, gems: 8 }),
    Object.freeze({ tier: 3, kills: 30, silver: 5000, gems: 20 }),
  ]),
  boss: Object.freeze([
    Object.freeze({ tier: 1, kills: 1, silver: 1000, gems: 10 }),
    Object.freeze({ tier: 2, kills: 3, silver: 4000, gems: 25 }),
    Object.freeze({ tier: 3, kills: 10, silver: 12000, gems: 60 }),
  ]),
});
const REWARD_CAPS = Object.freeze({ silver: 12000, gems: 60 });

// [id, 한글 이름, 막, 구역, 등급, 권장레벨하한, 상한, 속성, 약점, 저항, 도감 설명]
const ROWS = [
  // 1막 아르덴·바이란·지하묘지·피의 회랑
  ['salt_wolf', '소금늑대', 1, 'byran_plain', 'normal', 1, 6, 'physical', 'fire', 'frost', '소금기 어린 평원을 떼 지어 도는 늑대'],
  ['field_bandit', '들판의 도적', 1, 'byran_plain', 'normal', 2, 8, 'physical', 'lightning', 'poison', '상단 길을 노리는 떠돌이 도적'],
  ['crypt_rat', '묘지 쥐떼', 1, 'crypt', 'normal', 3, 9, 'poison', 'fire', 'shadow', '지하묘지의 어둠에 길든 쥐떼'],
  ['bone_sentry', '뼈 파수꾼', 1, 'crypt', 'normal', 5, 12, 'shadow', 'holy', 'poison', '묘지를 지키던 병사의 뼈가 일어섰다'],
  ['blood_bat', '피박쥐', 1, 'blood_corridor', 'normal', 7, 14, 'shadow', 'lightning', 'frost', '피 냄새를 맡고 회랑을 맴도는 박쥐'],
  ['corridor_cultist', '회랑의 신도', 1, 'blood_corridor', 'normal', 9, 16, 'shadow', 'holy', 'fire', '피의 의식을 준비하는 광신도'],
  ['alpha_salt_wolf', '우두머리 소금늑대', 1, 'byran_plain', 'elite', 8, 15, 'frost', 'fire', 'physical', '무리를 이끄는 거대한 백늑대'],
  ['crypt_wraith', '묘지의 망령', 1, 'crypt', 'elite', 12, 19, 'shadow', 'holy', 'physical', '잠들지 못한 귀족의 원혼'],
  ['blood_knight', '피의 기사', 1, 'blood_corridor', 'miniboss', 16, 22, 'shadow', 'holy', 'frost', '피의 군주를 섬기는 타락한 기사'],
  ['blood_lord', '피의 군주', 1, 'blood_corridor', 'boss', 20, 25, 'shadow', 'holy', 'poison', '피의 회랑 깊은 곳의 지배자'],
  // 2막 항구 요새·해안 동굴·심해 유적·해적선
  ['harbor_thug', '항구의 불량배', 2, 'harbor_fortress', 'normal', 18, 24, 'physical', 'lightning', 'poison', '부두를 장악한 밀수 조직의 행동대원'],
  ['tide_crab', '조수게', 2, 'coastal_cave', 'normal', 19, 25, 'physical', 'lightning', 'frost', '해안 동굴의 단단한 껍질 게'],
  ['cave_eel', '동굴 전기뱀장어', 2, 'coastal_cave', 'normal', 21, 27, 'lightning', 'physical', 'frost', '물웅덩이에 전류를 흘리는 뱀장어'],
  ['drowned_sailor', '익사한 선원', 2, 'sunken_ruins', 'normal', 23, 29, 'frost', 'fire', 'poison', '심해 유적에 묶인 선원의 시신'],
  ['reef_siren', '암초의 세이렌', 2, 'sunken_ruins', 'normal', 25, 31, 'frost', 'lightning', 'shadow', '노래로 배를 암초로 이끄는 존재'],
  ['pirate_lookout', '해적 망꾼', 2, 'pirate_ship', 'normal', 26, 32, 'physical', 'fire', 'lightning', '돛대에서 침입자를 노리는 해적'],
  ['harbor_smuggler_boss', '밀수 조직 간부', 2, 'harbor_fortress', 'elite', 27, 33, 'poison', 'fire', 'shadow', '항구 뒷골목의 실세'],
  ['abyssal_horror', '심해의 공포', 2, 'sunken_ruins', 'elite', 29, 35, 'shadow', 'holy', 'frost', '유적 아래에서 기어오른 촉수 괴물'],
  ['pirate_captain', '해적선장', 2, 'pirate_ship', 'miniboss', 32, 38, 'physical', 'lightning', 'fire', '검은 돛의 주인'],
  ['fallen_archbishop', '타락한 대주교', 2, 'sunken_ruins', 'boss', 36, 42, 'shadow', 'holy', 'fire', '심해 제단에서 타락한 성직자'],
  // 3막 설산 고지대
  ['snow_fox', '설산 여우', 3, 'snow_foothills', 'normal', 34, 40, 'frost', 'fire', 'physical', '눈보라 속을 재빠르게 오가는 여우'],
  ['frost_goblin', '서리 고블린', 3, 'snow_foothills', 'normal', 35, 41, 'frost', 'fire', 'poison', '캠프의 식량을 훔치는 고블린'],
  ['ridge_harpy', '능선 하피', 3, 'frozen_ridge', 'normal', 37, 43, 'lightning', 'physical', 'frost', '얼어붙은 능선의 날개 달린 약탈자'],
  ['ice_golem', '얼음 골렘', 3, 'frozen_ridge', 'normal', 39, 45, 'frost', 'fire', 'lightning', '빙하 조각이 뭉쳐 움직이는 거인'],
  ['howling_wraith', '울부짖는 망령', 3, 'howling_pass', 'normal', 41, 47, 'shadow', 'holy', 'frost', '고개에서 얼어 죽은 여행자의 원혼'],
  ['sanctum_acolyte', '성소의 시종', 3, 'glacier_sanctum', 'normal', 43, 49, 'holy', 'shadow', 'fire', '빙하 성소를 지키는 광신적 시종'],
  ['blizzard_yeti', '눈보라 예티', 3, 'howling_pass', 'elite', 44, 50, 'frost', 'fire', 'physical', '눈보라와 함께 나타나는 설인'],
  ['frost_dragon_whelp', '서리 비룡 새끼', 3, 'frozen_ridge', 'elite', 46, 52, 'frost', 'lightning', 'fire', '능선 둥지의 어린 비룡'],
  ['glacier_guardian', '빙하 수호자', 3, 'glacier_sanctum', 'miniboss', 50, 56, 'frost', 'fire', 'shadow', '성소 문을 봉인한 고대 수호자'],
  ['abyss_avatar', '심연의 화신', 3, 'abyss_peak', 'boss', 55, 60, 'shadow', 'holy', 'frost', '심연의 정상에 강림한 존재'],
];

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

export const MONSTERS = deepFreeze(ROWS.map(([id, nameKo, act, zone, grade, levelMin, levelMax, element, weakness, resistance, loreKo]) => ({
  id, nameKo, act, zone, grade, levelMin, levelMax, element, weakness, resistance, loreKo,
  milestones: MILESTONES_BY_GRADE[grade].map((m) => ({ ...m })),
})));

const BY_ID = new Map(MONSTERS.map((m) => [m.id, m]));
const ID_RE = /^[a-z][a-z0-9_]{1,47}$/;
const KO_RE = /^[가-힣][가-힣 ]*$/;

// --- descriptor 전용 스냅샷: getter를 절대 실행하지 않고 오염 입력을 fail-closed로 거부 ---
function snapObject(value, allowedKeys, requiredKeys) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return null;
  const out = {};
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string' || !allowedKeys.includes(key)) return null;
    const desc = Object.getOwnPropertyDescriptor(value, key);
    if (!desc || !('value' in desc) || desc.enumerable !== true) return null;
    out[key] = desc.value;
  }
  for (const key of requiredKeys) if (!(key in out)) return null;
  return out;
}

function snapArray(value, maxLength) {
  if (!Array.isArray(value)) return null;
  const lenDesc = Object.getOwnPropertyDescriptor(value, 'length');
  if (!lenDesc || !('value' in lenDesc)) return null;
  const len = lenDesc.value;
  if (!Number.isInteger(len) || len < 0 || len > maxLength) return null;
  const out = [];
  for (let i = 0; i < len; i += 1) {
    const desc = Object.getOwnPropertyDescriptor(value, String(i));
    if (!desc || !('value' in desc) || desc.enumerable !== true) return null; // sparse/accessor 거부
    out.push(desc.value);
  }
  for (const key of Reflect.ownKeys(value)) {
    if (key === 'length') continue;
    if (typeof key !== 'string' || !/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= len) return null;
  }
  return out;
}

const isIntIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const fail = (reason) => ({ ok: false, reason });

const ENTRY_KEYS = ['id', 'nameKo', 'act', 'zone', 'grade', 'levelMin', 'levelMax',
  'element', 'weakness', 'resistance', 'loreKo', 'milestones'];
const MILESTONE_KEYS = ['tier', 'kills', 'silver', 'gems'];

export function validateEntry(entry) {
  const e = snapObject(entry, ENTRY_KEYS, ENTRY_KEYS);
  if (!e) return fail('entry:shape');
  if (typeof e.id !== 'string' || !ID_RE.test(e.id)) return fail('entry:id');
  if (typeof e.nameKo !== 'string' || e.nameKo.length < 2 || e.nameKo.length > 20 || !KO_RE.test(e.nameKo)) return fail('entry:nameKo');
  if (!ACTS.includes(e.act)) return fail('entry:act');
  if (!ZONES_BY_ACT[e.act].includes(e.zone)) return fail('entry:zone');
  if (!GRADES.includes(e.grade)) return fail('entry:grade');
  if (!isIntIn(e.levelMin, 1, 60) || !isIntIn(e.levelMax, 1, 60) || e.levelMin > e.levelMax) return fail('entry:level');
  for (const key of ['element', 'weakness', 'resistance']) {
    if (!ELEMENTS.includes(e[key])) return fail(`entry:${key}`);
  }
  if (e.weakness === e.element || e.resistance === e.weakness) return fail('entry:element-conflict');
  if (typeof e.loreKo !== 'string' || e.loreKo.length < 5 || e.loreKo.length > 60 || !KO_RE.test(e.loreKo)) return fail('entry:loreKo');
  if (e.grade === 'boss' && ACT_BOSS_IDS[e.act] !== e.id) return fail('entry:boss-id');
  if (e.grade !== 'boss' && Object.values(ACT_BOSS_IDS).includes(e.id)) return fail('entry:boss-id');
  const milestones = snapArray(e.milestones, 3);
  if (!milestones || milestones.length !== 3) return fail('entry:milestones');
  const expected = MILESTONES_BY_GRADE[e.grade];
  for (let i = 0; i < 3; i += 1) {
    const m = snapObject(milestones[i], MILESTONE_KEYS, MILESTONE_KEYS);
    if (!m) return fail('entry:milestone-shape');
    if (m.tier !== expected[i].tier || m.kills !== expected[i].kills
      || m.silver !== expected[i].silver || m.gems !== expected[i].gems) return fail('entry:milestone-spec');
    if (!isIntIn(m.silver, 0, REWARD_CAPS.silver) || !isIntIn(m.gems, 0, REWARD_CAPS.gems)) return fail('entry:reward-cap');
  }
  return { ok: true, entry: e };
}

export function validateCatalog(entries = MONSTERS) {
  const list = snapArray(entries, 30);
  if (!list || list.length !== 30) return fail('catalog:size');
  const ids = new Set();
  const names = new Set();
  const counts = { 1: {}, 2: {}, 3: {} };
  const bossLevel = {};
  const maxNonBossLevel = { 1: 0, 2: 0, 3: 0 };
  for (const raw of list) {
    const v = validateEntry(raw);
    if (!v.ok) return v;
    const e = v.entry;
    if (ids.has(e.id)) return fail('catalog:duplicate-id');
    if (names.has(e.nameKo)) return fail('catalog:duplicate-name');
    ids.add(e.id);
    names.add(e.nameKo);
    counts[e.act][e.grade] = (counts[e.act][e.grade] || 0) + 1;
    if (e.grade === 'boss') bossLevel[e.act] = e.levelMin;
    else maxNonBossLevel[e.act] = Math.max(maxNonBossLevel[e.act], e.levelMin);
  }
  for (const act of ACTS) {
    for (const grade of GRADES) {
      if (counts[act][grade] !== COMPOSITION_PER_ACT[grade]) return fail('catalog:composition');
    }
    if (!(bossLevel[act] > maxNonBossLevel[act])) return fail('catalog:boss-level');
  }
  return { ok: true, size: 30 };
}

export function getMonster(id) {
  if (typeof id !== 'string') return null;
  return BY_ID.get(id) ?? null; // 'constructor' 등 프로토타입 키는 Map에서 안전하게 미등록 처리
}

export function listMonsters(filter = {}) {
  const f = snapObject(filter, ['act', 'grade', 'zone', 'element'], []);
  if (!f) return fail('filter:shape');
  if ('act' in f && !ACTS.includes(f.act)) return fail('filter:act');
  if ('grade' in f && !GRADES.includes(f.grade)) return fail('filter:grade');
  if ('element' in f && !ELEMENTS.includes(f.element)) return fail('filter:element');
  if ('zone' in f && !Object.values(ZONES_BY_ACT).flat().includes(f.zone)) return fail('filter:zone');
  const monsters = MONSTERS.filter((m) => Object.entries(f).every(([k, v]) => m[k] === v));
  return { ok: true, monsters };
}

export function receiptIdFor(monsterId, tier) {
  const monster = getMonster(monsterId);
  if (!monster || !isIntIn(tier, 1, 3)) return null;
  return `codex:${monsterId}:${tier}`;
}

// 공통 장부의 타 유형 영수증은 무시하고, codex: 영수증만 검증한다(위조 시 fail-closed).
function parseClaimedReceipts(value) {
  const list = snapArray(value, MAX_CLAIMED_RECEIPTS);
  if (!list) return null;
  const seen = new Set();
  const claimed = new Map(); // monsterId -> Set(tier)
  for (const receipt of list) {
    if (typeof receipt !== 'string' || receipt.length === 0 || receipt.length > 80) return null;
    if (seen.has(receipt)) return null;
    seen.add(receipt);
    if (!receipt.startsWith('codex:')) continue;
    const parts = receipt.split(':');
    if (parts.length !== 3) return null;
    const monster = getMonster(parts[1]);
    const tier = Number(parts[2]);
    if (!monster || String(tier) !== parts[2] || !isIntIn(tier, 1, 3)) return null;
    if (!claimed.has(monster.id)) claimed.set(monster.id, new Set());
    claimed.get(monster.id).add(tier);
  }
  return claimed;
}

function validateKillCount(value) {
  return isIntIn(value, 0, MAX_KILL_COUNT) ? value : null;
}

// 처치 수 기준 마일스톤 수령 계획. 이미 수령한 단계는 0 지급(멱등), 처치 기록 없는 영수증은 위조로 거부.
export function planMilestoneClaim(input) {
  const inp = snapObject(input, ['monsterId', 'killCount', 'claimedReceiptIds'],
    ['monsterId', 'killCount', 'claimedReceiptIds']);
  if (!inp) return fail('claim:shape');
  const monster = getMonster(inp.monsterId);
  if (!monster) return fail('claim:monster');
  const killCount = validateKillCount(inp.killCount);
  if (killCount === null) return fail('claim:killCount');
  const claimed = parseClaimedReceipts(inp.claimedReceiptIds);
  if (!claimed) return fail('claim:receipts');
  const claimedTiers = claimed.get(monster.id) ?? new Set();
  for (const tier of claimedTiers) {
    if (killCount < monster.milestones[tier - 1].kills) return fail('claim:receipt-without-kills');
  }
  const payable = [];
  const alreadyClaimedTiers = [];
  let nextThreshold = null;
  for (const m of monster.milestones) {
    if (claimedTiers.has(m.tier)) { alreadyClaimedTiers.push(m.tier); continue; }
    if (killCount >= m.kills) {
      payable.push({ tier: m.tier, kills: m.kills, silver: m.silver, gems: m.gems, receiptId: receiptIdFor(monster.id, m.tier) });
    } else if (nextThreshold === null) {
      nextThreshold = { tier: m.tier, kills: m.kills, remaining: m.kills - killCount };
    }
  }
  return {
    ok: true,
    monsterId: monster.id,
    killCount,
    payable,
    totalSilver: payable.reduce((sum, p) => sum + p.silver, 0),
    totalGems: payable.reduce((sum, p) => sum + p.gems, 0),
    alreadyClaimedTiers,
    nextThreshold,
    completed: alreadyClaimedTiers.length + payable.length === 3,
    // 보상·영수증·처치 기록은 한 번의 저장으로 원자 반영해야 한다(중복 지급 차단).
    atomicSave: { receipts: payable.map((p) => p.receiptId), withRewardAndKillRecord: true },
  };
}

// 도감 전체 진행도. 미등록 몬스터 처치 기록·처치 없는 영수증은 위조로 거부한다.
export function planCodexProgress(input) {
  const inp = snapObject(input, ['killCounts', 'claimedReceiptIds'], ['killCounts', 'claimedReceiptIds']);
  if (!inp) return fail('progress:shape');
  const rawCounts = snapObject(inp.killCounts, MONSTERS.map((m) => m.id), []);
  if (!rawCounts) return fail('progress:killCounts');
  const claimed = parseClaimedReceipts(inp.claimedReceiptIds);
  if (!claimed) return fail('progress:receipts');
  let discovered = 0;
  let completedCount = 0;
  let claimableSilver = 0;
  let claimableGems = 0;
  const perMonster = [];
  for (const monster of MONSTERS) {
    const killCount = validateKillCount(rawCounts[monster.id] ?? 0);
    if (killCount === null) return fail('progress:killCount');
    const plan = planMilestoneClaim({
      monsterId: monster.id,
      killCount,
      claimedReceiptIds: [...(claimed.get(monster.id) ?? [])].map((t) => receiptIdFor(monster.id, t)),
    });
    if (!plan.ok) return plan;
    if (killCount > 0) discovered += 1;
    if (plan.completed && plan.payable.length === 0) completedCount += 1;
    claimableSilver += plan.totalSilver;
    claimableGems += plan.totalGems;
    perMonster.push({
      monsterId: monster.id, killCount,
      claimedTiers: plan.alreadyClaimedTiers,
      claimableTiers: plan.payable.map((p) => p.tier),
      nextThreshold: plan.nextThreshold,
    });
  }
  return {
    ok: true,
    total: MONSTERS.length,
    discovered,
    completedCount,
    claimableSilver,
    claimableGems,
    perMonster,
  };
}
