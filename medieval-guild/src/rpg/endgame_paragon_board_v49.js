// endgame_paragon_board_v49.js — MMM6
// 만렙 이후 정복자(Paragon) 36노드 보드 스탯 분배 순수 로직.
//
// - 순수 ES module: DOM 없음, Math.random 없음, import 없음, 결정론.
// - 본편(index.html/dungeon3d.js/town_v45.js)에 연결하지 않은 독립 모듈이다.
// - 모든 숫자는 가설이다(밸런스 미확정). 닷 검수 전 머지 금지, 통합은 별도 작업.
// - 오염 입력은 fail-closed: descriptor 전용 읽기(getter 미실행, 비열거 포함),
//   sparse 배열, constructor/__proto__ 키, symbol/추가/누락 키,
//   1e250/Number.MAX_VALUE/소수/음수 포인트 등을 전부 거부한다.
// - 영수증(receiptId)은 내부에서만 파생한다. 외부 receiptId 입력은 거부한다.
// - 장부(ledger)는 최대 1000건까지만 허용하며, 길이·안전정수를 먼저 검사한다.

export const VERIFICATION_LEVELS = Object.freeze([
  'module-qa-only',
  'not-integrated',
  'balance-hypothesis',
  'real-device-unverified',
]);

// ---- 숫자 가설 상수 -------------------------------------------------------
export const PARAGON_CONSTANTS = Object.freeze({
  nodeCount: 36,
  branchCount: 4,
  nodesPerBranch: 9,
  maxParagonLevel: 200, // 정복자 레벨 상한(가설)
  pointsPerLevel: 1, // 레벨당 포인트(가설)
  maxTotalPoints: 200,
  maxLedgerEntries: 1000,
  resetBaseCost: 500, // 초기화 기본 비용(골드, 가설)
  resetCostPerPoint: 50, // 사용 포인트당 추가 비용(가설)
});

export const PARAGON_JOBS = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);

// 스탯 합산 상한(가설). 보드 전체를 찍어도 상한을 넘지 않는다.
export const PARAGON_STAT_CAPS = Object.freeze({
  attack: 30,
  defense: 35,
  hp: 200,
  mana: 40,
  critChance: 6,
  speed: 8,
});

const STAT_KEYS = Object.freeze(Object.keys(PARAGON_STAT_CAPS));

// 직업별 추천 가지(표시용 가설, 스탯 계산에는 영향 없음)
const JOB_BRANCH_HINTS = Object.freeze({
  warrior: Object.freeze(['offense', 'defense']),
  mage: Object.freeze(['offense', 'utility']),
  rogue: Object.freeze(['offense', 'utility']),
  ranger: Object.freeze(['offense', 'core']),
});

// ---- 36노드 보드 정의 ------------------------------------------------------
// 가지 4개 x 9노드 = 36. 핵심(core) 1번이 시작 노드다.
// 각 가지 1번 노드는 핵심 가지 중간 노드를 선행으로 요구하고,
// 가지 안에서는 직전 노드가 선행이다. 따라서 해금 집합은 항상
// 시작 노드에서 연결된 부분그래프이며 선행을 건너뛸 수 없다.
// connections는 표시/연결성 검사용 인접 목록(선행 + 가지 간 교차 연결)이다.

const BRANCH_DEFS = [
  {
    branch: 'core',
    branchName: '핵심',
    prefix: 'core',
    rootPrerequisite: null,
    grants: [
      ['hp', 20], ['defense', 2], ['hp', 20], ['mana', 10], ['hp', 30],
      ['defense', 3], ['hp', 20], ['mana', 10], ['hp', 60],
    ],
    names: ['각성의 심장', '단단한 결의', '생명의 맥동', '마나의 샘', '불굴의 핵',
      '강철 의지', '재생의 숨결', '심연의 그릇', '정복자의 심장'],
  },
  {
    branch: 'offense',
    branchName: '공격',
    prefix: 'off',
    rootPrerequisite: 'core-02',
    grants: [
      ['attack', 3], ['critChance', 1], ['attack', 3], ['attack', 4], ['critChance', 2],
      ['attack', 4], ['critChance', 1], ['attack', 5], ['attack', 12],
    ],
    names: ['예리한 일격', '약점 포착', '파쇄의 힘', '맹공의 흐름', '치명적 본능',
      '처형자의 손', '사냥꾼의 눈', '폭풍의 칼날', '멸망의 일격'],
  },
  {
    branch: 'defense',
    branchName: '방어',
    prefix: 'def',
    rootPrerequisite: 'core-03',
    grants: [
      ['defense', 3], ['hp', 15], ['defense', 3], ['defense', 4], ['hp', 25],
      ['defense', 4], ['hp', 15], ['defense', 5], ['defense', 12],
    ],
    names: ['방벽의 자세', '견고한 체력', '갑옷 숙련', '충격 흡수', '수호자의 맹세',
      '불락의 성벽', '인내의 피', '철벽의 의지', '절대 방벽'],
  },
  {
    branch: 'utility',
    branchName: '유틸',
    prefix: 'util',
    rootPrerequisite: 'core-04',
    grants: [
      ['speed', 1], ['mana', 10], ['speed', 1], ['critChance', 1], ['speed', 2],
      ['mana', 15], ['speed', 1], ['critChance', 2], ['speed', 4],
    ],
    names: ['바람의 발걸음', '흐르는 마나', '민첩한 몸놀림', '기민한 감각', '질풍의 길',
      '깊은 마나샘', '그림자 보법', '예리한 직감', '시간을 넘는 자'],
  },
];

function nodeCost(indexInBranch) {
  // 5번째 노드 2포인트, 9번째(키스톤) 3포인트, 그 외 1포인트(가설).
  if (indexInBranch === 8) return 3;
  if (indexInBranch === 4) return 2;
  return 1;
}

function buildBoard() {
  const nodes = [];
  for (const def of BRANCH_DEFS) {
    for (let i = 0; i < PARAGON_CONSTANTS.nodesPerBranch; i += 1) {
      const id = `${def.prefix}-${String(i + 1).padStart(2, '0')}`;
      const prerequisites = [];
      if (i > 0) prerequisites.push(`${def.prefix}-${String(i).padStart(2, '0')}`);
      else if (def.rootPrerequisite) prerequisites.push(def.rootPrerequisite);
      nodes.push({
        id,
        name: def.names[i],
        branch: def.branch,
        branchName: def.branchName,
        tier: i + 1,
        isStart: id === 'core-01',
        isKeystone: i === 8,
        cost: nodeCost(i),
        stat: def.grants[i][0],
        amount: def.grants[i][1],
        prerequisites,
        connections: [...prerequisites],
      });
    }
  }
  // 가지 간 교차 연결(표시/연결성용, 선행 조건은 아님)
  const cross = [['off-05', 'def-05'], ['def-05', 'util-05'], ['util-05', 'off-05'],
    ['off-09', 'def-09'], ['def-09', 'util-09'], ['core-09', 'off-09']];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  // 선행 간선은 양방향 연결로 만든다(연결 대칭 보장).
  for (const node of nodes) {
    for (const pre of node.prerequisites) byId.get(pre).connections.push(node.id);
  }
  for (const [a, b] of cross) {
    byId.get(a).connections.push(b);
    byId.get(b).connections.push(a);
  }
  for (const node of nodes) {
    node.connections = [...new Set(node.connections)].sort();
    node.prerequisites = Object.freeze(node.prerequisites);
    node.connections = Object.freeze(node.connections);
    Object.freeze(node);
  }
  return Object.freeze(nodes);
}

export const PARAGON_NODES = buildBoard();
export const PARAGON_START_NODE_ID = 'core-01';
const NODE_BY_ID = new Map(PARAGON_NODES.map((n) => [n.id, n]));
export const PARAGON_TOTAL_BOARD_COST = PARAGON_NODES.reduce((sum, n) => sum + n.cost, 0);

// ---- 오염 fail-closed 읽기 헬퍼 --------------------------------------------
// 값은 오직 own property descriptor로만 읽는다. getter/setter가 있으면
// 실행하지 않고 거부한다. 비열거 속성도 키로 세어 추가/누락을 판정한다.

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

// 정확히 allowedKeys만 가진 plain object를 descriptor로 읽는다.
// 성공 시 { ok:true, values:Map } / 실패 시 { ok:false, errors:[...] }
function readExactObject(value, allowedKeys, label) {
  const errors = [];
  if (!isPlainObject(value)) return { ok: false, errors: [`${label}:not-plain-object`] };
  const ownKeys = Reflect.ownKeys(value);
  const allowed = new Set(allowedKeys);
  const values = new Map();
  for (const key of ownKeys) {
    if (typeof key === 'symbol') { errors.push(`${label}:symbol-key`); continue; }
    if (key === 'constructor' || key === '__proto__' || key === 'prototype') {
      errors.push(`${label}:forbidden-key:${key}`);
      continue;
    }
    if (!allowed.has(key)) { errors.push(`${label}:extra-key:${key}`); continue; }
    const desc = Object.getOwnPropertyDescriptor(value, key);
    if (!desc || !('value' in desc)) { errors.push(`${label}:accessor:${key}`); continue; }
    if (!desc.enumerable) { errors.push(`${label}:non-enumerable:${key}`); continue; }
    values.set(key, desc.value);
  }
  for (const key of allowedKeys) {
    if (!values.has(key) && !errors.some((e) => e.endsWith(`:${key}`))) {
      errors.push(`${label}:missing-key:${key}`);
    }
  }
  return errors.length ? { ok: false, errors } : { ok: true, values };
}

// dense 배열만 허용: sparse, accessor, 비열거, 추가 키 전부 거부.
// maxLength 선검사: 길이가 상한을 넘으면 원소를 읽기 전에 거부한다.
function readDenseArray(value, maxLength, label) {
  if (!Array.isArray(value)) return { ok: false, errors: [`${label}:not-array`] };
  const lengthDesc = Object.getOwnPropertyDescriptor(value, 'length');
  if (!lengthDesc || !('value' in lengthDesc)) return { ok: false, errors: [`${label}:bad-length`] };
  const length = lengthDesc.value;
  if (!Number.isSafeInteger(length) || length < 0) return { ok: false, errors: [`${label}:bad-length`] };
  if (length > maxLength) return { ok: false, errors: [`${label}:too-long`] };
  const errors = [];
  const items = new Array(length);
  for (const key of Reflect.ownKeys(value)) {
    if (key === 'length') continue;
    if (typeof key === 'symbol') { errors.push(`${label}:symbol-key`); continue; }
    if (key === 'constructor' || key === '__proto__' || key === 'prototype') {
      errors.push(`${label}:forbidden-key:${key}`);
      continue;
    }
    const index = Number(key);
    if (!Number.isSafeInteger(index) || index < 0 || index >= length || String(index) !== key) {
      errors.push(`${label}:extra-key:${key}`);
      continue;
    }
    const desc = Object.getOwnPropertyDescriptor(value, key);
    if (!desc || !('value' in desc)) { errors.push(`${label}:accessor:${key}`); continue; }
    if (!desc.enumerable) { errors.push(`${label}:non-enumerable:${key}`); continue; }
    items[index] = desc.value;
  }
  for (let i = 0; i < length; i += 1) {
    if (!(i in items)) errors.push(`${label}:sparse:${i}`);
  }
  return errors.length ? { ok: false, errors } : { ok: true, items };
}

function isSafeNonNegativeInt(value) {
  return typeof value === 'number' && Number.isSafeInteger(value)
    && value >= 0 && !Object.is(value, -0);
}

function isSafePositiveInt(value) {
  return isSafeNonNegativeInt(value) && value > 0;
}

// 이름은 한글만 허용(숫자/영어/공백/기호 거부), 2~12자.
const NAME_PATTERN = /^[가-힣]{2,12}$/u;
const RECEIPT_PATTERN = /^paragon:(earn|alloc|reset):[a-z0-9:>-]{1,80}$/;

function fail(errors) {
  return Object.freeze({ ok: false, errors: Object.freeze([...errors]) });
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

// ---- 상태 검증 --------------------------------------------------------------
// state: { name, job, paragonLevel, totalPoints, allocatedNodeIds, ledger }
// 불변식: totalPoints = min(paragonLevel * pointsPerLevel, maxTotalPoints),
// 사용 포인트 <= totalPoints, 해금 집합은 선행 닫힘 + 시작 노드 연결.

export function validateParagonState(state) {
  const read = readExactObject(
    state,
    ['name', 'job', 'paragonLevel', 'totalPoints', 'allocatedNodeIds', 'ledger'],
    'state',
  );
  if (!read.ok) return fail(read.errors);
  const errors = [];
  const name = read.values.get('name');
  const job = read.values.get('job');
  const paragonLevel = read.values.get('paragonLevel');
  const totalPoints = read.values.get('totalPoints');

  if (typeof name !== 'string' || !NAME_PATTERN.test(name)) errors.push('state:invalid-name');
  if (typeof job !== 'string' || !PARAGON_JOBS.includes(job)) errors.push('state:invalid-job');
  if (!isSafeNonNegativeInt(paragonLevel) || paragonLevel > PARAGON_CONSTANTS.maxParagonLevel) {
    errors.push('state:invalid-paragon-level');
  }
  if (!isSafeNonNegativeInt(totalPoints) || totalPoints > PARAGON_CONSTANTS.maxTotalPoints) {
    errors.push('state:invalid-total-points');
  }
  if (errors.length) return fail(errors);

  const expectedPoints = Math.min(
    paragonLevel * PARAGON_CONSTANTS.pointsPerLevel,
    PARAGON_CONSTANTS.maxTotalPoints,
  );
  if (totalPoints !== expectedPoints) errors.push('state:points-level-mismatch');

  const allocatedRead = readDenseArray(
    read.values.get('allocatedNodeIds'), PARAGON_CONSTANTS.nodeCount, 'allocatedNodeIds',
  );
  if (!allocatedRead.ok) return fail([...errors, ...allocatedRead.errors]);
  const allocated = allocatedRead.items;
  const allocatedSet = new Set();
  for (const id of allocated) {
    if (typeof id !== 'string' || !NODE_BY_ID.has(id)) { errors.push(`state:unknown-node:${String(id)}`); continue; }
    if (allocatedSet.has(id)) { errors.push(`state:duplicate-node:${id}`); continue; }
    allocatedSet.add(id);
  }
  if (errors.length) return fail(errors);

  // 선행 강제 + 시작 노드 연결성
  if (allocatedSet.size > 0 && !allocatedSet.has(PARAGON_START_NODE_ID)) {
    errors.push('state:start-node-missing');
  }
  for (const id of allocatedSet) {
    for (const pre of NODE_BY_ID.get(id).prerequisites) {
      if (!allocatedSet.has(pre)) errors.push(`state:prerequisite-missing:${id}:${pre}`);
    }
  }
  if (allocatedSet.size > 0) {
    const seen = new Set([PARAGON_START_NODE_ID]);
    const queue = [PARAGON_START_NODE_ID];
    while (queue.length) {
      const current = queue.pop();
      for (const next of NODE_BY_ID.get(current).connections) {
        if (allocatedSet.has(next) && !seen.has(next)) { seen.add(next); queue.push(next); }
      }
    }
    if (seen.size !== allocatedSet.size) errors.push('state:disconnected-allocation');
  }

  const spentPoints = [...allocatedSet].reduce((sum, id) => sum + NODE_BY_ID.get(id).cost, 0);
  if (!Number.isSafeInteger(spentPoints) || spentPoints > totalPoints) {
    errors.push('state:spent-exceeds-total');
  }

  // 장부: 길이(<=1000) 선검사 후 항목 검사
  const ledgerRead = readDenseArray(
    read.values.get('ledger'), PARAGON_CONSTANTS.maxLedgerEntries, 'ledger',
  );
  if (!ledgerRead.ok) return fail([...errors, ...ledgerRead.errors]);
  const ledger = ledgerRead.items;
  const ledgerSet = new Set();
  for (const entry of ledger) {
    if (typeof entry !== 'string' || !RECEIPT_PATTERN.test(entry)) {
      errors.push('state:invalid-ledger-entry');
      continue;
    }
    if (ledgerSet.has(entry)) { errors.push('state:duplicate-ledger-entry'); continue; }
    ledgerSet.add(entry);
  }
  if (errors.length) return fail(errors);

  const normalized = deepFreeze({
    name,
    job,
    paragonLevel,
    totalPoints,
    allocatedNodeIds: [...allocatedSet].sort(),
    ledger: [...ledger],
  });
  return Object.freeze({
    ok: true,
    state: normalized,
    spentPoints,
    availablePoints: totalPoints - spentPoints,
  });
}

export function createParagonState(input) {
  const read = readExactObject(input, ['name', 'job'], 'input');
  if (!read.ok) return fail(read.errors);
  return validateParagonState({
    name: read.values.get('name'),
    job: read.values.get('job'),
    paragonLevel: 0,
    totalPoints: 0,
    allocatedNodeIds: [],
    ledger: [],
  });
}

// ---- 조회 -------------------------------------------------------------------

export function getParagonNode(nodeId) {
  if (typeof nodeId !== 'string' || !NODE_BY_ID.has(nodeId)) {
    return fail([`node:unknown:${String(nodeId)}`]);
  }
  return Object.freeze({ ok: true, node: NODE_BY_ID.get(nodeId) });
}

export function listParagonNodes(filter) {
  let branch = null;
  if (filter !== undefined) {
    const read = readExactObject(filter, ['branch'], 'filter');
    if (!read.ok) return fail(read.errors);
    branch = read.values.get('branch');
    if (!BRANCH_DEFS.some((d) => d.branch === branch)) return fail([`filter:unknown-branch:${String(branch)}`]);
  }
  const nodes = branch ? PARAGON_NODES.filter((n) => n.branch === branch) : [...PARAGON_NODES];
  return Object.freeze({ ok: true, nodes: Object.freeze(nodes) });
}

function computeStats(allocatedNodeIds) {
  const raw = {};
  for (const key of STAT_KEYS) raw[key] = 0;
  for (const id of allocatedNodeIds) {
    const node = NODE_BY_ID.get(id);
    raw[node.stat] += node.amount;
  }
  const capped = {};
  const excess = {};
  for (const key of STAT_KEYS) {
    capped[key] = Math.min(raw[key], PARAGON_STAT_CAPS[key]);
    excess[key] = raw[key] - capped[key];
  }
  return { raw, capped, excess };
}

function unlockableNodes(state, availablePoints) {
  const allocated = new Set(state.allocatedNodeIds);
  return PARAGON_NODES
    .filter((n) => !allocated.has(n.id)
      && n.prerequisites.every((p) => allocated.has(p))
      && (allocated.size > 0 || n.isStart))
    .map((n) => Object.freeze({ id: n.id, cost: n.cost, affordable: n.cost <= availablePoints }));
}

export function getParagonSummary(state) {
  const validated = validateParagonState(state);
  if (!validated.ok) return validated;
  const { raw, capped, excess } = computeStats(validated.state.allocatedNodeIds);
  return deepFreeze({
    ok: true,
    name: validated.state.name,
    job: validated.state.job,
    paragonLevel: validated.state.paragonLevel,
    totalPoints: validated.state.totalPoints,
    spentPoints: validated.spentPoints,
    availablePoints: validated.availablePoints,
    allocatedCount: validated.state.allocatedNodeIds.length,
    boardComplete: validated.state.allocatedNodeIds.length === PARAGON_CONSTANTS.nodeCount,
    rawStats: raw,
    stats: capped,
    cappedExcess: excess,
    statCaps: { ...PARAGON_STAT_CAPS },
    recommendedBranches: [...JOB_BRANCH_HINTS[validated.state.job]],
    unlockable: unlockableNodes(validated.state, validated.availablePoints),
    ledgerSize: validated.state.ledger.length,
    verificationLevels: [...VERIFICATION_LEVELS],
  });
}

// ---- 계획(plan) 공통 ---------------------------------------------------------
// plan은 상태를 직접 바꾸지 않는다. nextState와 영수증을 돌려주며,
// 호출자가 원자적으로 저장해야 한다. 외부 receiptId는 입력 키 자체를 거부한다.

function ledgerFull(validated) {
  return validated.state.ledger.length >= PARAGON_CONSTANTS.maxLedgerEntries;
}

function makePlan(kind, receiptId, idempotent, nextState, extra) {
  const summary = getParagonSummary(nextState);
  return deepFreeze({
    ok: true,
    kind,
    receiptId,
    idempotent,
    nextState,
    summary: summary.ok ? summary : null,
    ...extra,
  });
}

// 포인트 획득: 정복자 레벨 상승분만큼 포인트 지급. 상한 초과/음수/소수 거부.
export function planEarnPoints(state, input) {
  const validated = validateParagonState(state);
  if (!validated.ok) return validated;
  const read = readExactObject(input, ['levels'], 'input');
  if (!read.ok) return fail(read.errors);
  const levels = read.values.get('levels');
  if (!isSafePositiveInt(levels)) return fail(['input:invalid-levels']);
  const fromLevel = validated.state.paragonLevel;
  const toLevel = fromLevel + levels;
  if (!Number.isSafeInteger(toLevel) || toLevel > PARAGON_CONSTANTS.maxParagonLevel) {
    return fail(['plan:paragon-level-cap-exceeded']);
  }
  if (ledgerFull(validated)) return fail(['plan:ledger-full']);
  const receiptId = `paragon:earn:${validated.state.job}:${fromLevel}>${toLevel}:${validated.state.ledger.length}`;
  if (validated.state.ledger.includes(receiptId)) return fail(['plan:duplicate-receipt']);
  const nextState = deepFreeze({
    ...validated.state,
    paragonLevel: toLevel,
    totalPoints: Math.min(toLevel * PARAGON_CONSTANTS.pointsPerLevel, PARAGON_CONSTANTS.maxTotalPoints),
    allocatedNodeIds: [...validated.state.allocatedNodeIds],
    ledger: [...validated.state.ledger, receiptId],
  });
  return makePlan('earn', receiptId, false, nextState, {
    levelsGained: levels,
    pointsGained: nextState.totalPoints - validated.state.totalPoints,
    goldCost: 0,
  });
}

// 포인트 분배: 선행 충족 + 연결 + 가용 포인트 안에서만 해금.
// 이미 해금된 노드를 같은 장부로 재시도하면 비용 0 멱등 영수증을 돌려준다.
export function planAllocateNode(state, input) {
  const validated = validateParagonState(state);
  if (!validated.ok) return validated;
  const read = readExactObject(input, ['nodeId'], 'input');
  if (!read.ok) return fail(read.errors);
  const nodeId = read.values.get('nodeId');
  if (typeof nodeId !== 'string' || !NODE_BY_ID.has(nodeId)) {
    return fail([`input:unknown-node:${String(nodeId)}`]);
  }
  const node = NODE_BY_ID.get(nodeId);
  const allocated = new Set(validated.state.allocatedNodeIds);

  if (allocated.has(nodeId)) {
    const prefix = `paragon:alloc:${validated.state.job}:${nodeId}:`;
    const existing = validated.state.ledger.find((e) => e.startsWith(prefix));
    if (existing) {
      return makePlan('alloc', existing, true, validated.state, {
        nodeId, pointCost: 0, goldCost: 0,
      });
    }
    return fail([`plan:already-allocated:${nodeId}`]);
  }
  const missing = node.prerequisites.filter((p) => !allocated.has(p));
  if (missing.length) return fail(missing.map((p) => `plan:prerequisite-missing:${nodeId}:${p}`));
  if (allocated.size === 0 && !node.isStart) return fail([`plan:not-connected-to-start:${nodeId}`]);
  if (!isSafeNonNegativeInt(node.cost) || node.cost > validated.availablePoints) {
    return fail(['plan:insufficient-points']);
  }
  if (ledgerFull(validated)) return fail(['plan:ledger-full']);
  const receiptId = `paragon:alloc:${validated.state.job}:${nodeId}:${validated.state.ledger.length}`;
  if (validated.state.ledger.includes(receiptId)) return fail(['plan:duplicate-receipt']);
  const nextState = deepFreeze({
    ...validated.state,
    allocatedNodeIds: [...validated.state.allocatedNodeIds, nodeId].sort(),
    ledger: [...validated.state.ledger, receiptId],
  });
  return makePlan('alloc', receiptId, false, nextState, {
    nodeId, pointCost: node.cost, goldCost: 0,
  });
}

// 초기화: 사용 포인트 비례 골드 비용, 포인트 전액 반환.
// 적용 후(빈 보드) 같은 초기화를 재시도하면 마지막 reset 영수증으로 멱등 처리.
export function planResetBoard(state, input) {
  const validated = validateParagonState(state);
  if (!validated.ok) return validated;
  const read = readExactObject(input, ['gold'], 'input');
  if (!read.ok) return fail(read.errors);
  const gold = read.values.get('gold');
  if (!isSafeNonNegativeInt(gold)) return fail(['input:invalid-gold']);

  if (validated.state.allocatedNodeIds.length === 0) {
    const last = validated.state.ledger[validated.state.ledger.length - 1];
    if (typeof last === 'string' && last.startsWith(`paragon:reset:${validated.state.job}:`)) {
      return makePlan('reset', last, true, validated.state, {
        refundedPoints: 0, goldCost: 0, goldAfter: gold,
      });
    }
    return fail(['plan:nothing-to-reset']);
  }
  const goldCost = PARAGON_CONSTANTS.resetBaseCost
    + validated.spentPoints * PARAGON_CONSTANTS.resetCostPerPoint;
  if (!Number.isSafeInteger(goldCost)) return fail(['plan:cost-overflow']);
  if (gold < goldCost) return fail(['plan:insufficient-gold']);
  if (ledgerFull(validated)) return fail(['plan:ledger-full']);
  // 영수증은 해금 개수+사용 포인트+장부 순번으로 파생한다(순번이 유일성 보장).
  const receiptId = `paragon:reset:${validated.state.job}:n${validated.state.allocatedNodeIds.length}p${validated.spentPoints}:${validated.state.ledger.length}`;
  if (validated.state.ledger.includes(receiptId)) return fail(['plan:duplicate-receipt']);
  return finishReset(validated, receiptId, gold, goldCost);
}

function finishReset(validated, receiptId, gold, goldCost) {
  const nextState = deepFreeze({
    ...validated.state,
    allocatedNodeIds: [],
    ledger: [...validated.state.ledger, receiptId],
  });
  return makePlan('reset', receiptId, false, nextState, {
    refundedPoints: validated.spentPoints,
    goldCost,
    goldAfter: gold - goldCost,
  });
}
