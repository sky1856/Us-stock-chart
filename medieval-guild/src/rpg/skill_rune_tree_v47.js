// AAA9 — 4직업 스킬 각성/룬 트리(직업별 12노드: 3갈래 × 4티어) 순수 로직 팩.
// 순수 ES module: DOM/Math.random 없음. 오염 입력은 descriptor 스냅샷으로 fail-closed 거부한다.
// 숫자는 테스트 가설이며 본편 통합·밸런스·실기기 렌더는 미검증이다.

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  integration: 'not-verified',
  render: 'not-verified',
  device: 'not-verified',
});

export const CLASS_IDS = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
const CLASS_SET = new Set(CLASS_IDS);
// 본편 외 별칭은 명시 거부 (archer/paladin 등 — 본편 직업은 warrior/mage/rogue/ranger)
export const REJECTED_CLASS_ALIASES = Object.freeze(['archer', 'assassin', 'paladin', 'knight', 'wizard', 'hunter']);

// 직업별 등록 스킬(각성 대상). 미등록 스킬 ID는 거부한다.
export const CLASS_SKILLS = Object.freeze({
  warrior: Object.freeze(['slash', 'shield_bash', 'whirlwind', 'war_cry']),
  mage: Object.freeze(['fireball', 'frost_nova', 'chain_lightning', 'meteor']),
  rogue: Object.freeze(['backstab', 'poison_blade', 'fan_of_knives', 'death_mark']),
  ranger: Object.freeze(['aimed_shot', 'multishot', 'piercing_arrow', 'rain_of_arrows']),
});

// 직업별 룬 갈래 3종
export const CLASS_BRANCHES = Object.freeze({
  warrior: Object.freeze(['might', 'guard', 'fury']),
  mage: Object.freeze(['flame', 'frost', 'storm']),
  rogue: Object.freeze(['shadow', 'venom', 'blade']),
  ranger: Object.freeze(['hawk', 'wind', 'thorn']),
});

// 티어 규격: 레벨 요구·포인트 비용·최대 랭크·종류·하위 티어 누적 포인트 게이트
export const TIER_TABLE = Object.freeze({
  1: Object.freeze({ levelReq: 1, pointCost: 1, maxRank: 5, kind: 'minor', lowerGate: 0 }),
  2: Object.freeze({ levelReq: 10, pointCost: 1, maxRank: 3, kind: 'major', lowerGate: 3 }),
  3: Object.freeze({ levelReq: 20, pointCost: 2, maxRank: 3, kind: 'major', lowerGate: 8 }),
  4: Object.freeze({ levelReq: 30, pointCost: 3, maxRank: 1, kind: 'keystone', lowerGate: 15 }),
});

export const TREE_LIMITS = Object.freeze({
  nodesPerClass: 12,
  branchesPerClass: 3,
  tiersPerBranch: 4,
  maxLevel: 60,
  maxTotalPoints: 60,
  maxSilver: 1000000000,
  resetSilverPerPoint: 20,
  keystonesPerClass: 1, // 핵심 룬은 직업당 1개만 각성 가능
});

// 효과 키별 랭크당 상한과 총합 상한(총합 초과분은 computeEffects에서 클램프하고 cappedKeys로 보고)
export const EFFECT_CAPS = Object.freeze({
  skillDmgPct: Object.freeze({ perRank: 5, total: 40 }),
  cooldownPct: Object.freeze({ perRank: 3, total: 20 }),
  critPct: Object.freeze({ perRank: 3, total: 15 }),
  critDmgPct: Object.freeze({ perRank: 6, total: 40 }),
  hpPct: Object.freeze({ perRank: 6, total: 40 }),
  defPct: Object.freeze({ perRank: 5, total: 35 }),
  manaPct: Object.freeze({ perRank: 6, total: 40 }),
  movePct: Object.freeze({ perRank: 3, total: 15 }),
  lifestealPct: Object.freeze({ perRank: 2, total: 10 }),
  dodgePct: Object.freeze({ perRank: 3, total: 15 }),
});
const EFFECT_KEYS = new Set(Object.keys(EFFECT_CAPS));

// 갈래별 노드 정의: [id 접미사, 한글 이름, 스킬 인덱스, 랭크당 효과] × 티어 1~4
const BRANCH_DEFS = {
  warrior: {
    might: [
      ['heavy_grip', '묵직한 파지', 0, { skillDmgPct: 3 }],
      ['sundering', '갑옷 가르기', 0, { skillDmgPct: 4, critPct: 1 }],
      ['colossus', '거인의 힘', 2, { skillDmgPct: 5, hpPct: 3 }],
      ['world_splitter', '세계 가르는 검', 2, { skillDmgPct: 5, critDmgPct: 6 }],
    ],
    guard: [
      ['iron_stance', '철의 자세', 1, { defPct: 3 }],
      ['bulwark', '방벽', 1, { defPct: 4, hpPct: 2 }],
      ['aegis', '수호의 룬', 3, { defPct: 5, cooldownPct: 2 }],
      ['undying', '불멸의 수호자', 3, { hpPct: 6, defPct: 5 }],
    ],
    fury: [
      ['battle_heat', '전투의 열기', 3, { critPct: 2 }],
      ['blood_rush', '피의 질주', 2, { movePct: 2, lifestealPct: 1 }],
      ['berserk', '광전사', 0, { critPct: 3, critDmgPct: 4 }],
      ['red_avatar', '붉은 화신', 3, { lifestealPct: 2, critDmgPct: 6 }],
    ],
  },
  mage: {
    flame: [
      ['ember', '불씨 룬', 0, { skillDmgPct: 3 }],
      ['kindling', '점화', 0, { skillDmgPct: 4, critPct: 1 }],
      ['inferno', '업화', 3, { skillDmgPct: 5, manaPct: 3 }],
      ['phoenix', '불사조 각성', 3, { skillDmgPct: 5, cooldownPct: 3 }],
    ],
    frost: [
      ['rime', '서리 룬', 1, { defPct: 3 }],
      ['glacier', '빙하 갑옷', 1, { defPct: 4, hpPct: 2 }],
      ['absolute_zero', '절대영도', 1, { cooldownPct: 3, skillDmgPct: 3 }],
      ['winter_queen', '겨울 여왕', 3, { defPct: 5, manaPct: 6 }],
    ],
    storm: [
      ['spark', '번개 룬', 2, { critPct: 2 }],
      ['conductor', '도체', 2, { cooldownPct: 2, critPct: 1 }],
      ['tempest', '폭풍우', 2, { skillDmgPct: 5, movePct: 2 }],
      ['sky_judge', '하늘의 심판', 3, { critPct: 3, critDmgPct: 6 }],
    ],
  },
  rogue: {
    shadow: [
      ['silent_step', '무음 발걸음', 0, { dodgePct: 2 }],
      ['vanish', '사라짐', 2, { dodgePct: 3, movePct: 1 }],
      ['nightmare', '악몽', 3, { critPct: 3, dodgePct: 2 }],
      ['void_dancer', '공허 무희', 2, { dodgePct: 3, critDmgPct: 6 }],
    ],
    venom: [
      ['toxin', '독 룬', 1, { skillDmgPct: 3 }],
      ['corrosion', '부식', 1, { skillDmgPct: 4, lifestealPct: 1 }],
      ['plague', '역병', 2, { skillDmgPct: 5, cooldownPct: 2 }],
      ['basilisk', '바실리스크', 3, { skillDmgPct: 5, critPct: 3 }],
    ],
    blade: [
      ['keen', '예리함', 0, { critPct: 2 }],
      ['flurry', '난무', 2, { skillDmgPct: 4, movePct: 1 }],
      ['execution', '처형', 3, { critDmgPct: 6, critPct: 2 }],
      ['death_god', '죽음의 신', 3, { critPct: 3, critDmgPct: 6 }],
    ],
  },
  ranger: {
    hawk: [
      ['hawk_eye', '매의 눈', 0, { critPct: 2 }],
      ['weak_point', '약점 간파', 0, { critPct: 2, skillDmgPct: 2 }],
      ['sniper', '저격수', 2, { skillDmgPct: 5, critDmgPct: 4 }],
      ['sky_piercer', '하늘 꿰뚫기', 3, { skillDmgPct: 5, critPct: 3 }],
    ],
    wind: [
      ['swift', '바람 룬', 1, { movePct: 2 }],
      ['gale', '질풍', 1, { cooldownPct: 2, movePct: 1 }],
      ['hurricane', '허리케인', 3, { skillDmgPct: 5, cooldownPct: 3 }],
      ['storm_rider', '폭풍 기수', 3, { movePct: 3, critDmgPct: 6 }],
    ],
    thorn: [
      ['thorn_guard', '가시 수호', 2, { defPct: 3 }],
      ['briar', '찔레 덤불', 2, { defPct: 4, hpPct: 2 }],
      ['forest_wrath', '숲의 분노', 1, { skillDmgPct: 5, lifestealPct: 1 }],
      ['world_tree', '세계수 각성', 3, { hpPct: 6, lifestealPct: 2 }],
    ],
  },
};

function buildNodes() {
  const nodes = [];
  for (const classId of CLASS_IDS) {
    const prefix = classId.slice(0, 3);
    for (const branch of CLASS_BRANCHES[classId]) {
      const defs = BRANCH_DEFS[classId][branch];
      defs.forEach(([suffix, nameKo, skillIdx, effects], i) => {
        const tier = i + 1;
        const spec = TIER_TABLE[tier];
        nodes.push(Object.freeze({
          id: `${prefix}_${branch}_${suffix}`,
          classId,
          branch,
          tier,
          kind: spec.kind,
          skillId: CLASS_SKILLS[classId][skillIdx],
          nameKo,
          levelReq: spec.levelReq,
          pointCost: spec.pointCost,
          maxRank: spec.maxRank,
          prereq: Object.freeze(i === 0 ? [] : [`${prefix}_${branch}_${defs[i - 1][0]}`]),
          effects: Object.freeze({ ...effects }),
        }));
      });
    }
  }
  return Object.freeze(nodes);
}

export const RUNE_NODES = buildNodes();
const NODE_BY_ID = new Map(RUNE_NODES.map((n) => [n.id, n]));

// ---------- descriptor 스냅샷 (getter 미실행 fail-closed) ----------
function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

// 허용 키만, accessor/심볼/미지 키 거부. 실패 시 null.
function snapObject(input, allowedKeys, requiredKeys = allowedKeys) {
  if (!isPlainObject(input)) return null;
  const allowed = new Set(allowedKeys);
  const descriptors = Object.getOwnPropertyDescriptors(input);
  const out = {};
  for (const key of Reflect.ownKeys(descriptors)) {
    if (typeof key !== 'string' || !allowed.has(key)) return null;
    const d = descriptors[key];
    if (!('value' in d)) return null; // getter/setter는 호출하지 않고 거부
    out[key] = d.value;
  }
  for (const key of requiredKeys) {
    if (!(key in out)) return null;
  }
  return out;
}

// sparse/접근자/추가 속성 배열 거부. 실패 시 null.
function snapArray(input, maxLen) {
  if (!Array.isArray(input)) return null;
  const descriptors = Object.getOwnPropertyDescriptors(input);
  const lenDesc = descriptors.length;
  if (!lenDesc || !('value' in lenDesc)) return null;
  const len = lenDesc.value;
  if (!Number.isInteger(len) || len < 0 || len > maxLen) return null;
  const out = [];
  for (const key of Reflect.ownKeys(descriptors)) {
    if (key === 'length') continue;
    if (typeof key !== 'string' || !/^(0|[1-9]\d*)$/.test(key) || Number(key) >= len) return null;
    const d = descriptors[key];
    if (!('value' in d)) return null;
  }
  for (let i = 0; i < len; i++) {
    const d = descriptors[String(i)];
    if (!d || !('value' in d)) return null; // 구멍(sparse) 거부
    out.push(d.value);
  }
  return out;
}

// allocated 맵({nodeId: rank}) 스냅샷. accessor 거부.
function snapAllocated(input) {
  if (!isPlainObject(input)) return null;
  const descriptors = Object.getOwnPropertyDescriptors(input);
  const out = {};
  for (const key of Reflect.ownKeys(descriptors)) {
    if (typeof key !== 'string') return null;
    const d = descriptors[key];
    if (!('value' in d)) return null;
    out[key] = d.value;
  }
  return out;
}

const ID_RE = /^[a-z][a-z0-9_]{2,47}$/;
const NAME_KO_RE = /^[가-힣][가-힣 ]{1,11}$/;

function isIntIn(v, lo, hi) {
  return Number.isInteger(v) && v >= lo && v <= hi;
}

const NODE_KEYS = ['id', 'classId', 'branch', 'tier', 'kind', 'skillId', 'nameKo', 'levelReq', 'pointCost', 'maxRank', 'prereq', 'effects'];

export function validateNode(node) {
  const errors = [];
  const n = snapObject(node, NODE_KEYS);
  if (!n) return { ok: false, errors: ['node-shape'] };
  if (typeof n.id !== 'string' || !ID_RE.test(n.id)) errors.push('id');
  if (!CLASS_SET.has(n.classId)) errors.push('classId');
  if (CLASS_SET.has(n.classId) && !CLASS_BRANCHES[n.classId].includes(n.branch)) errors.push('branch');
  if (CLASS_SET.has(n.classId) && !CLASS_SKILLS[n.classId].includes(n.skillId)) errors.push('skillId');
  if (typeof n.nameKo !== 'string' || !NAME_KO_RE.test(n.nameKo)) errors.push('nameKo');
  if (!isIntIn(n.tier, 1, 4)) {
    errors.push('tier');
  } else {
    const spec = TIER_TABLE[n.tier];
    if (n.kind !== spec.kind) errors.push('kind');
    if (n.levelReq !== spec.levelReq) errors.push('levelReq');
    if (n.pointCost !== spec.pointCost) errors.push('pointCost');
    if (n.maxRank !== spec.maxRank) errors.push('maxRank');
    const prereq = snapArray(n.prereq, 1);
    if (!prereq) errors.push('prereq-shape');
    else if (n.tier === 1 && prereq.length !== 0) errors.push('prereq-tier1');
    else if (n.tier > 1 && (prereq.length !== 1 || typeof prereq[0] !== 'string' || !ID_RE.test(prereq[0]) || prereq[0] === n.id)) errors.push('prereq');
  }
  const effects = snapObject(n.effects, [...EFFECT_KEYS], []);
  if (!effects) errors.push('effects-shape');
  else {
    const keys = Object.keys(effects);
    if (keys.length < 1 || keys.length > 2) errors.push('effects-count');
    for (const key of keys) {
      const v = effects[key];
      if (!Number.isInteger(v) || v <= 0 || v > EFFECT_CAPS[key].perRank) errors.push(`effect:${key}`);
    }
  }
  return { ok: errors.length === 0, errors };
}

export function validateCatalog(nodes = RUNE_NODES) {
  const errors = [];
  const list = snapArray(nodes, 48);
  if (!list) return { ok: false, errors: ['catalog-shape'] };
  if (list.length !== 48) errors.push('catalog-count');
  const seen = new Set();
  const byId = new Map();
  for (const raw of list) {
    const v = validateNode(raw);
    if (!v.ok) { errors.push(...v.errors); continue; }
    const n = snapObject(raw, NODE_KEYS);
    if (seen.has(n.id)) errors.push(`duplicate:${n.id}`);
    seen.add(n.id);
    byId.set(n.id, n);
  }
  for (const classId of CLASS_IDS) {
    const mine = [...byId.values()].filter((n) => n.classId === classId);
    if (mine.length !== TREE_LIMITS.nodesPerClass) errors.push(`class-count:${classId}`);
    for (let tier = 1; tier <= 4; tier++) {
      if (mine.filter((n) => n.tier === tier).length !== 3) errors.push(`tier-count:${classId}:${tier}`);
    }
    for (const branch of CLASS_BRANCHES[classId]) {
      const inBranch = mine.filter((n) => n.branch === branch);
      if (inBranch.length !== 4) errors.push(`branch-count:${classId}:${branch}`);
      if (inBranch.filter((n) => n.kind === 'keystone').length !== 1) errors.push(`keystone-count:${classId}:${branch}`);
    }
    for (const skillId of CLASS_SKILLS[classId]) {
      if (!mine.some((n) => n.skillId === skillId)) errors.push(`skill-coverage:${classId}:${skillId}`);
    }
  }
  // 선행 노드는 같은 직업·같은 갈래·바로 아래 티어여야 한다
  for (const n of byId.values()) {
    if (n.tier === 1) continue;
    const pre = byId.get(snapArray(n.prereq, 1)[0]);
    if (!pre) errors.push(`prereq-missing:${n.id}`);
    else if (pre.classId !== n.classId || pre.branch !== n.branch || pre.tier !== n.tier - 1) errors.push(`prereq-mismatch:${n.id}`);
  }
  return { ok: errors.length === 0, errors };
}

export function getNode(id) {
  if (typeof id !== 'string') return null;
  return NODE_BY_ID.get(id) ?? null;
}

export function listNodes(classId) {
  if (!CLASS_SET.has(classId)) return [];
  return RUNE_NODES.filter((n) => n.classId === classId);
}

// allocated 검증: 등록 노드·같은 직업·랭크 범위·선행 충족·티어 게이트·핵심 룬 1개·총 포인트 상한
function checkAllocated(classId, allocated) {
  const errors = [];
  let spent = 0;
  const spentByTier = { 1: 0, 2: 0, 3: 0, 4: 0 };
  let keystones = 0;
  for (const [id, rank] of Object.entries(allocated)) {
    const node = NODE_BY_ID.get(id);
    if (!node) { errors.push(`unknown-node:${id}`); continue; }
    if (node.classId !== classId) { errors.push(`other-class:${id}`); continue; }
    if (!isIntIn(rank, 1, node.maxRank)) { errors.push(`rank:${id}`); continue; }
    spent += rank * node.pointCost;
    spentByTier[node.tier] += rank * node.pointCost;
    if (node.kind === 'keystone') keystones++;
  }
  if (errors.length) return { ok: false, errors, spent, spentByTier };
  for (const id of Object.keys(allocated)) {
    const node = NODE_BY_ID.get(id);
    for (const pre of node.prereq) {
      if (!isIntIn(allocated[pre], 1, NODE_BY_ID.get(pre).maxRank)) errors.push(`prereq-unmet:${id}`);
    }
    const lowerSpent = [1, 2, 3].filter((t) => t < node.tier).reduce((s, t) => s + spentByTier[t], 0);
    if (lowerSpent < TIER_TABLE[node.tier].lowerGate) errors.push(`tier-gate:${id}`);
  }
  if (keystones > TREE_LIMITS.keystonesPerClass) errors.push('keystone-limit');
  if (spent > TREE_LIMITS.maxTotalPoints) errors.push('points-cap');
  return { ok: errors.length === 0, errors, spent, spentByTier };
}

// 정본 정산 키: 외부 receiptId를 받지 않고 결과 상태 지문으로 내부 생성한다(재전송 우회 차단)
function fingerprint(classId, allocated) {
  const parts = Object.keys(allocated).sort().map((id) => `${id}:${allocated[id]}`);
  return `rune:${classId}:${parts.join(',') || 'empty'}`;
}

function checkProcessedKeys(input) {
  if (input === undefined) return [];
  const list = snapArray(input, 1000);
  if (!list) return null;
  if (!list.every((k) => typeof k === 'string' && k.length >= 1 && k.length <= 512)) return null;
  if (new Set(list).size !== list.length) return null;
  return list;
}

export function computeEffects(classId, allocatedInput) {
  if (!CLASS_SET.has(classId)) return { ok: false, errors: ['classId'] };
  const allocated = snapAllocated(allocatedInput);
  if (!allocated) return { ok: false, errors: ['allocated-shape'] };
  const check = checkAllocated(classId, allocated);
  if (!check.ok) return { ok: false, errors: check.errors };
  const rawTotals = {};
  let keystoneId = null;
  for (const [id, rank] of Object.entries(allocated)) {
    const node = NODE_BY_ID.get(id);
    if (node.kind === 'keystone') keystoneId = id;
    for (const [key, per] of Object.entries(node.effects)) {
      rawTotals[key] = (rawTotals[key] ?? 0) + per * rank;
    }
  }
  const totals = {};
  const cappedKeys = [];
  for (const [key, raw] of Object.entries(rawTotals)) {
    totals[key] = Math.min(raw, EFFECT_CAPS[key].total);
    if (raw > EFFECT_CAPS[key].total) cappedKeys.push(key);
  }
  return { ok: true, totals, rawTotals, cappedKeys, spentPoints: check.spent, keystoneId };
}

// 룬 1랭크 각성 계획. 상태 변경·포인트 차감·정산 키 기록은 원자 저장 규격으로 묶어 반환한다.
export function planAllocate(input) {
  const req = snapObject(input, ['classId', 'level', 'availablePoints', 'allocated', 'nodeId', 'processedKeys'],
    ['classId', 'level', 'availablePoints', 'allocated', 'nodeId']);
  if (!req) return { ok: false, errors: ['request-shape'] };
  if (!CLASS_SET.has(req.classId)) return { ok: false, errors: ['classId'] };
  if (!isIntIn(req.level, 1, TREE_LIMITS.maxLevel)) return { ok: false, errors: ['level'] };
  if (!isIntIn(req.availablePoints, 0, TREE_LIMITS.maxTotalPoints)) return { ok: false, errors: ['availablePoints'] };
  const node = getNode(req.nodeId);
  if (!node) return { ok: false, errors: ['nodeId'] };
  if (node.classId !== req.classId) return { ok: false, errors: ['other-class'] };
  const allocated = snapAllocated(req.allocated);
  if (!allocated) return { ok: false, errors: ['allocated-shape'] };
  const processedKeys = checkProcessedKeys(req.processedKeys);
  if (!processedKeys) return { ok: false, errors: ['processedKeys'] };
  const before = checkAllocated(req.classId, allocated);
  if (!before.ok) return { ok: false, errors: before.errors };
  if (req.level < node.levelReq) return { ok: false, errors: ['level-req'] };
  const currentRank = allocated[node.id] ?? 0;
  if (currentRank >= node.maxRank) return { ok: false, errors: ['max-rank'] };
  if (node.kind === 'keystone' && Object.keys(allocated).some((id) => NODE_BY_ID.get(id).kind === 'keystone')) {
    return { ok: false, errors: ['keystone-limit'] };
  }
  for (const pre of node.prereq) {
    if (!isIntIn(allocated[pre], 1, NODE_BY_ID.get(pre).maxRank)) return { ok: false, errors: ['prereq-unmet'] };
  }
  const lowerSpent = [1, 2, 3].filter((t) => t < node.tier).reduce((s, t) => s + before.spentByTier[t], 0);
  if (lowerSpent < TIER_TABLE[node.tier].lowerGate) return { ok: false, errors: ['tier-gate'] };
  if (req.availablePoints < node.pointCost) return { ok: false, errors: ['points'] };
  if (before.spent + node.pointCost > Math.min(TREE_LIMITS.maxTotalPoints, req.level)) {
    return { ok: false, errors: ['points-cap'] };
  }
  const nextAllocated = { ...allocated, [node.id]: currentRank + 1 };
  const settlementKey = fingerprint(req.classId, nextAllocated);
  if (processedKeys.includes(settlementKey)) return { ok: false, errors: ['duplicate-settlement'] };
  return {
    ok: true,
    nodeId: node.id,
    newRank: currentRank + 1,
    pointCost: node.pointCost,
    allocated: nextAllocated,
    spentPoints: before.spent + node.pointCost,
    remainingPoints: req.availablePoints - node.pointCost,
    settlementKey,
    saveSpec: Object.freeze({
      atomic: true,
      fields: Object.freeze(['allocated', 'availablePoints', 'processedSettlementKeys']),
      note: '각성 상태·포인트 차감·정산 키를 한 번에 저장하고, 같은 키 재전송은 지급/차감 없이 거부한다',
    }),
  };
}

// 룬 전체 초기화 계획: 은화 비용·포인트 환급·정산 키를 원자 계획으로 반환한다.
export function planReset(input) {
  const req = snapObject(input, ['classId', 'allocated', 'silver', 'processedKeys'], ['classId', 'allocated', 'silver']);
  if (!req) return { ok: false, errors: ['request-shape'] };
  if (!CLASS_SET.has(req.classId)) return { ok: false, errors: ['classId'] };
  if (!isIntIn(req.silver, 0, TREE_LIMITS.maxSilver)) return { ok: false, errors: ['silver'] };
  const allocated = snapAllocated(req.allocated);
  if (!allocated) return { ok: false, errors: ['allocated-shape'] };
  const processedKeys = checkProcessedKeys(req.processedKeys);
  if (!processedKeys) return { ok: false, errors: ['processedKeys'] };
  const before = checkAllocated(req.classId, allocated);
  if (!before.ok) return { ok: false, errors: before.errors };
  if (before.spent === 0) return { ok: false, errors: ['nothing-to-reset'] };
  const silverCost = before.spent * TREE_LIMITS.resetSilverPerPoint;
  if (req.silver < silverCost) return { ok: false, errors: ['silver-short'] };
  const settlementKey = `rune-reset:${fingerprint(req.classId, allocated)}`;
  if (processedKeys.includes(settlementKey)) return { ok: false, errors: ['duplicate-settlement'] };
  return {
    ok: true,
    allocated: {},
    refundPoints: before.spent,
    silverCost,
    remainingSilver: req.silver - silverCost,
    settlementKey,
    saveSpec: Object.freeze({
      atomic: true,
      fields: Object.freeze(['allocated', 'availablePoints', 'silver', 'processedSettlementKeys']),
      note: '초기화·포인트 환급·은화 차감·정산 키를 한 번에 저장한다',
    }),
  };
}
