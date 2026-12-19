// 《다크 솔트》 GG5 — Act I~III 보스 3D 키트 + DD1 전리품 귀환 연동 규격 (MUSE)
//
// 순수 ES module: DOM 없음, Math.random 없음, 시계/IO 없음. 모든 함수는
// 입력 -> 반환값이며, 오염 입력(알 수 없는 보스, 액트 불일치, getter/proxy,
// prototype 오염 키, 여분 키, 범위 밖 수치)은 추측하지 않고 fail-closed 거부한다.
// 반환값은 전부 깊은복사 + 깊은동결이다. 입력 상태는 절대 변형하지 않는다.
//
// 3D 규격: 보스 3종(피의 군주·타락한 대주교·심연의 화신)의 스케일, 전용
// 소켓(왕관/날개/오라), 파트별 삼각형 예산을 데이터로만 정의한다.
// 재질은 EE2 material_code_registry의 코드 문자열 참조만 쓴다 — PBR 수치
// (roughness/metalness 등)를 여기서 복제하지 않는다. 실제 렌더는 미검증이다.
//
// 전리품 연동 규격(DD1 town_portal_return 데이터 규격만, 본편 정산 미검증):
//   - 보스 처치 등록(registerBossDefeat)은 BOSS_SLAIN_LOOTING에 머문다.
//     자동 전환 없음: autoAdvanceTimer는 항상 null이고, tickBossLootReturn()에
//     아무리 큰 시간이 흘러도 단계는 바뀌지 않는다.
//   - 귀환(RETURN_TO_TOWN)은 enterBossTownPortal() 명시 호출로만 일어난다.
//   - 전리품 영수증 receiptId는 멱등하다: 같은 receiptId 재전송은
//     duplicate:true + 무지급(payout:null, paidSilverCents:'0')이며,
//     귀환 후 다른 receiptId로 다시 지급받는 것도 거부한다.
//   - 소수 은화 보존: 은화는 소수 문자열(silver, 예 '12.75')과 정수 센트
//     문자열(silverCents, 예 '1275'; 1 은화 = 100 센트)로 함께 표기한다.
//     센트보다 세밀한 소수(소수점 3자리 이상)는 반올림해 잃지 않고 거부한다.
//     숫자 타입 은화도 거부한다(부동소수 오차 유입 차단) — 문자열만 받는다.
//   - 잔여 전리품 경고: 바닥에 남은 전리품이 있으면 모든 결과에
//     remainingLootWarning({code:'remaining_loot', ...})를 실어 보내고,
//     포탈 귀환 후에도 잔여 목록을 상태에 보존한다(조용히 버리지 않음).
//
// 한계: 실제 3D 렌더, 본편(메인 게임) 정산/저장 연동은 이 모듈에서
// 검증되지 않았다. 이 파일은 규격 데이터와 순수 상태 전이만 제공한다.

export const KIT_VERSION = 1;

// EE2 material_code_registry의 표준 코드 문자열 참조(복제 아님 — PBR 값 없음).
export const EE2_MATERIAL_CODE_REFS = Object.freeze([
  'STEEL_BLADE',
  'WET_COBBLE',
  'ANCIENT_STONE',
  'PINE_WOOD',
  'DARK_IRON',
  'GOLD_TRIM',
  'RUNE_GLOW',
  'LEATHER_WORN',
]);

export const ACTS = Object.freeze([1, 2, 3]);
export const ACT_LABELS = Object.freeze({ 1: 'ACT_I', 2: 'ACT_II', 3: 'ACT_III' });

// DD1 town_portal_return과 같은 단계 이름.
export const LOOT_RETURN_PHASES = Object.freeze({
  IDLE: 'IDLE',
  BOSS_SLAIN_LOOTING: 'BOSS_SLAIN_LOOTING',
  RETURN_TO_TOWN: 'RETURN_TO_TOWN',
});

// 은화 표기 규격: 소수 문자열 + 정수 센트 문자열. 1 은화 = 100 센트.
export const SILVER_CENTS_PER_UNIT = 100;
export const SILVER_FORMAT = 'decimal-string+integer-cents-string';

export const BOSS_SCALE_LIMITS = Object.freeze({
  scaleMultiplier: Object.freeze([0.8, 1.25]),
  heightM: Object.freeze([2.4, 6]),
  radiusM: Object.freeze([0.6, 2.4]),
  socketOffsetM: Object.freeze([-5, 5]),
  socketRotationDeg: Object.freeze([-180, 180]),
  attachRadiusM: Object.freeze([0.05, 1.5]),
  triangleBudgetPerBoss: 60000,
});

const HUMAN_BASE_HEIGHT_M = 1.8;

// 보스 카탈로그(내부 원본). 외부로는 깊은복사+동결본만 나간다.
const BOSS_KITS = [
  {
    bossId: 'blood_lord',
    nameKo: '피의 군주',
    act: 1,
    actLabel: 'ACT_I',
    scale: { heightM: 3.24, radiusM: 1.05, scaleMultiplier: 1.8 },
    dedicatedSocketKind: 'crown',
    sockets: [
      {
        id: 'blood_crown', kind: 'crown', bone: 'head',
        offsetM: { x: 0, y: 3.3, z: 0 }, rotationDeg: { x: 0, y: 0, z: 0 },
        attachRadiusM: 0.42, materialCode: 'GOLD_TRIM',
      },
      {
        id: 'right_hand', kind: 'weapon', bone: 'hand_r',
        offsetM: { x: 0.95, y: 1.7, z: 0.15 }, rotationDeg: { x: 0, y: 0, z: -90 },
        attachRadiusM: 0.16, materialCode: 'STEEL_BLADE',
      },
      {
        id: 'chest_core', kind: 'core', bone: 'chest',
        offsetM: { x: 0, y: 2.2, z: 0.45 }, rotationDeg: { x: 0, y: 0, z: 0 },
        attachRadiusM: 0.3, materialCode: 'RUNE_GLOW',
      },
    ],
    parts: [
      { id: 'body', materialCode: 'DARK_IRON', triangleBudget: 18000 },
      { id: 'cloak', materialCode: 'LEATHER_WORN', triangleBudget: 6000 },
      { id: 'crown', materialCode: 'GOLD_TRIM', triangleBudget: 3500 },
      { id: 'greatsword', materialCode: 'STEEL_BLADE', triangleBudget: 2500 },
    ],
    triangleBudget: 30000,
  },
  {
    bossId: 'fallen_archbishop',
    nameKo: '타락한 대주교',
    act: 2,
    actLabel: 'ACT_II',
    scale: { heightM: 3.78, radiusM: 1.25, scaleMultiplier: 2.1 },
    dedicatedSocketKind: 'wings',
    sockets: [
      {
        id: 'fallen_wings', kind: 'wings', bone: 'back',
        offsetM: { x: 0, y: 2.9, z: -0.55 }, rotationDeg: { x: -12, y: 0, z: 0 },
        attachRadiusM: 1.4, materialCode: 'ANCIENT_STONE',
      },
      {
        id: 'right_hand', kind: 'weapon', bone: 'hand_r',
        offsetM: { x: 1.05, y: 1.95, z: 0.2 }, rotationDeg: { x: 0, y: 0, z: -90 },
        attachRadiusM: 0.16, materialCode: 'GOLD_TRIM',
      },
      {
        id: 'halo', kind: 'halo', bone: 'head',
        offsetM: { x: 0, y: 4.05, z: -0.1 }, rotationDeg: { x: 70, y: 0, z: 0 },
        attachRadiusM: 0.5, materialCode: 'RUNE_GLOW',
      },
    ],
    parts: [
      { id: 'body', materialCode: 'LEATHER_WORN', triangleBudget: 19000 },
      { id: 'vestments', materialCode: 'ANCIENT_STONE', triangleBudget: 8000 },
      { id: 'wings', materialCode: 'ANCIENT_STONE', triangleBudget: 9000 },
      { id: 'crozier', materialCode: 'GOLD_TRIM', triangleBudget: 3000 },
    ],
    triangleBudget: 39000,
  },
  {
    bossId: 'abyss_avatar',
    nameKo: '심연의 화신',
    act: 3,
    actLabel: 'ACT_III',
    scale: { heightM: 4.5, radiusM: 1.6, scaleMultiplier: 2.5 },
    dedicatedSocketKind: 'aura',
    sockets: [
      {
        id: 'abyss_aura', kind: 'aura', bone: 'root',
        offsetM: { x: 0, y: 2.25, z: 0 }, rotationDeg: { x: 0, y: 0, z: 0 },
        attachRadiusM: 1.5, materialCode: 'RUNE_GLOW',
      },
      {
        id: 'left_claw', kind: 'claw', bone: 'hand_l',
        offsetM: { x: -1.45, y: 2.1, z: 0.3 }, rotationDeg: { x: 0, y: 0, z: 90 },
        attachRadiusM: 0.28, materialCode: 'DARK_IRON',
      },
      {
        id: 'right_claw', kind: 'claw', bone: 'hand_r',
        offsetM: { x: 1.45, y: 2.1, z: 0.3 }, rotationDeg: { x: 0, y: 0, z: -90 },
        attachRadiusM: 0.28, materialCode: 'DARK_IRON',
      },
      {
        id: 'chest_core', kind: 'core', bone: 'chest',
        offsetM: { x: 0, y: 3.0, z: 0.7 }, rotationDeg: { x: 0, y: 0, z: 0 },
        attachRadiusM: 0.45, materialCode: 'RUNE_GLOW',
      },
    ],
    parts: [
      { id: 'body', materialCode: 'DARK_IRON', triangleBudget: 24000 },
      { id: 'aura_shell', materialCode: 'RUNE_GLOW', triangleBudget: 7000 },
      { id: 'claws', materialCode: 'STEEL_BLADE', triangleBudget: 4000 },
      { id: 'horns', materialCode: 'ANCIENT_STONE', triangleBudget: 5000 },
    ],
    triangleBudget: 40000,
  },
];

export const BOSS_IDS = Object.freeze(BOSS_KITS.map((b) => b.bossId));

// ------------------------------------------------------------ 내부 유틸

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  try {
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

// getter/proxy/심볼 키/비열거 키가 섞인 객체는 null(오염)로 본다.
function readPlainEntries(value) {
  if (!isPlainObject(value)) return null;
  try {
    if (Object.getOwnPropertySymbols(value).length > 0) return null;
    const names = Object.getOwnPropertyNames(value);
    const keys = Object.keys(value);
    if (names.length !== keys.length) return null;
    const entries = new Map();
    for (const key of keys) {
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (!desc || !('value' in desc)) return null;
      entries.set(key, desc.value);
    }
    return entries;
  } catch {
    return null;
  }
}

function readExactEntries(value, allowedKeys) {
  const entries = readPlainEntries(value);
  if (!entries) return null;
  for (const key of entries.keys()) {
    if (!allowedKeys.includes(key)) return null;
  }
  return entries;
}

function readArray(value) {
  if (!Array.isArray(value)) return null;
  try {
    if (Object.getOwnPropertySymbols(value).length > 0) return null;
    const names = Object.getOwnPropertyNames(value);
    // 'length' + 인덱스만 허용(여분 속성/구멍 거부).
    if (names.length !== value.length + 1) return null;
    const out = [];
    for (let i = 0; i < value.length; i += 1) {
      const desc = Object.getOwnPropertyDescriptor(value, String(i));
      if (!desc || !('value' in desc)) return null;
      out.push(desc.value);
    }
    return out;
  } catch {
    return null;
  }
}

function deepFreeze(value) {
  if (value !== null && typeof value === 'object') {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

function cloneFrozen(value) {
  return deepFreeze(JSON.parse(JSON.stringify(value)));
}

function fail(error) {
  return deepFreeze({ ok: false, error });
}

function inRange(v, range) {
  return typeof v === 'number' && Number.isFinite(v) && v >= range[0] && v <= range[1];
}

const ID_PATTERN = /^[a-z][a-z0-9_-]{0,63}$/;
const RECEIPT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

function isValidId(v) {
  return typeof v === 'string' && ID_PATTERN.test(v);
}
function isValidReceiptId(v) {
  return typeof v === 'string' && RECEIPT_PATTERN.test(v)
    && v !== '__proto__' && v !== 'constructor' && v !== 'prototype';
}

// 소수 문자열(센트 정밀도까지) -> 정수 센트 BigInt. 실패 시 null.
// 숫자 타입, 지수 표기, 부호, 소수점 3자리 이상은 거부(반올림 손실 방지).
function parseSilverToCents(value) {
  if (typeof value !== 'string') return null;
  const m = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(value);
  if (!m) return null;
  const frac = (m[2] || '').padEnd(2, '0');
  return BigInt(m[1]) * 100n + BigInt(frac || '0');
}

function formatCents(cents) {
  const units = cents / 100n;
  const frac = (cents % 100n).toString().padStart(2, '0');
  return `${units.toString()}.${frac}`;
}

function silverPair(cents) {
  return { silver: formatCents(cents), silverCents: cents.toString() };
}

function findBoss(bossId) {
  if (typeof bossId !== 'string') return null;
  return BOSS_KITS.find((b) => b.bossId === bossId) || null;
}

function kitView(boss) {
  const view = cloneFrozen(boss);
  return view;
}

// ------------------------------------------------------------ 보스 키트 조회

export function listActBosses() {
  return deepFreeze({
    ok: true,
    bosses: BOSS_KITS.map((b) => ({
      bossId: b.bossId,
      nameKo: b.nameKo,
      act: b.act,
      actLabel: b.actLabel,
      dedicatedSocketKind: b.dedicatedSocketKind,
      triangleBudget: b.triangleBudget,
    })),
  });
}

export function getActBossKit(bossId) {
  const boss = findBoss(bossId);
  if (!boss) return fail('unknown_boss');
  return deepFreeze({ ok: true, kit: kitView(boss) });
}

export function getActBossKitForAct(act) {
  if (!ACTS.includes(act)) return fail('unknown_act');
  const boss = BOSS_KITS.find((b) => b.act === act);
  return deepFreeze({ ok: true, kit: kitView(boss) });
}

export function getBossSocket(bossId, socketId) {
  const boss = findBoss(bossId);
  if (!boss) return fail('unknown_boss');
  if (typeof socketId !== 'string') return fail('invalid_socket_id');
  const socket = boss.sockets.find((s) => s.id === socketId);
  if (!socket) return fail('unknown_socket');
  return deepFreeze({ ok: true, socket: cloneFrozen(socket) });
}

// 결정론적 3D 스펙 빌드. act를 주면 보스의 액트와 일치해야 한다(불일치 거부).
// scaleMultiplier는 키트 기준 스케일에 곱하는 배율(길이 계열만 비례, 예산 불변).
export function buildActBoss3dSpec(bossId, options) {
  const boss = findBoss(bossId);
  if (!boss) return fail('unknown_boss');
  let multiplier = 1;
  if (options !== undefined) {
    const entries = readExactEntries(options, ['act', 'scaleMultiplier']);
    if (!entries) return fail('invalid_options');
    if (entries.has('act') && entries.get('act') !== boss.act) {
      return fail('act_mismatch');
    }
    if (entries.has('scaleMultiplier')) {
      const v = entries.get('scaleMultiplier');
      if (!inRange(v, BOSS_SCALE_LIMITS.scaleMultiplier)) {
        return fail('invalid_scale_multiplier');
      }
      multiplier = v;
    }
  }
  const spec = JSON.parse(JSON.stringify(boss));
  spec.scaleMultiplierApplied = multiplier;
  spec.scale.heightM *= multiplier;
  spec.scale.radiusM *= multiplier;
  spec.scale.scaleMultiplier = spec.scale.heightM / HUMAN_BASE_HEIGHT_M;
  for (const socket of spec.sockets) {
    socket.offsetM.x *= multiplier;
    socket.offsetM.y *= multiplier;
    socket.offsetM.z *= multiplier;
    socket.attachRadiusM *= multiplier;
  }
  spec.materialCodes = [...new Set([
    ...spec.sockets.map((s) => s.materialCode),
    ...spec.parts.map((p) => p.materialCode),
  ])].sort();
  spec.renderVerified = false; // 실제 렌더 미검증 명시
  return deepFreeze({ ok: true, spec });
}

// 카탈로그 자체 검증: 액트 1:1, 전용 소켓 존재/유일, EE2 코드 참조만,
// 파트 예산 합 = 총 예산 <= 상한, 스케일 범위.
export function validateActBossKitCatalog() {
  const details = [];
  if (BOSS_KITS.length !== 3) details.push('boss_count_not_3');
  const seenActs = new Set();
  const seenBosses = new Set();
  const seenDedicated = new Set();
  for (const boss of BOSS_KITS) {
    if (seenBosses.has(boss.bossId)) details.push(`duplicate_boss:${boss.bossId}`);
    seenBosses.add(boss.bossId);
    if (!ACTS.includes(boss.act) || seenActs.has(boss.act)) {
      details.push(`act_not_unique:${boss.bossId}`);
    }
    seenActs.add(boss.act);
    if (ACT_LABELS[boss.act] !== boss.actLabel) details.push(`act_label:${boss.bossId}`);
    if (seenDedicated.has(boss.dedicatedSocketKind)) {
      details.push(`dedicated_socket_not_unique:${boss.bossId}`);
    }
    seenDedicated.add(boss.dedicatedSocketKind);
    const dedicated = boss.sockets.filter((s) => s.kind === boss.dedicatedSocketKind);
    if (dedicated.length !== 1) details.push(`dedicated_socket_count:${boss.bossId}`);
    const socketIds = new Set();
    for (const socket of boss.sockets) {
      if (socketIds.has(socket.id)) details.push(`duplicate_socket:${boss.bossId}/${socket.id}`);
      socketIds.add(socket.id);
      if (!EE2_MATERIAL_CODE_REFS.includes(socket.materialCode)) {
        details.push(`unknown_material_code:${boss.bossId}/${socket.id}`);
      }
      for (const axis of ['x', 'y', 'z']) {
        if (!inRange(socket.offsetM[axis], BOSS_SCALE_LIMITS.socketOffsetM)) {
          details.push(`socket_offset_range:${boss.bossId}/${socket.id}`);
        }
        if (!inRange(socket.rotationDeg[axis], BOSS_SCALE_LIMITS.socketRotationDeg)) {
          details.push(`socket_rotation_range:${boss.bossId}/${socket.id}`);
        }
      }
      if (!inRange(socket.attachRadiusM, BOSS_SCALE_LIMITS.attachRadiusM)) {
        details.push(`socket_attach_radius_range:${boss.bossId}/${socket.id}`);
      }
    }
    if (!inRange(boss.scale.heightM, BOSS_SCALE_LIMITS.heightM)) {
      details.push(`height_range:${boss.bossId}`);
    }
    if (!inRange(boss.scale.radiusM, BOSS_SCALE_LIMITS.radiusM)) {
      details.push(`radius_range:${boss.bossId}`);
    }
    const expectedMultiplier = boss.scale.heightM / HUMAN_BASE_HEIGHT_M;
    if (Math.abs(boss.scale.scaleMultiplier - expectedMultiplier) > 1e-9) {
      details.push(`scale_multiplier_inconsistent:${boss.bossId}`);
    }
    let partSum = 0;
    for (const part of boss.parts) {
      if (!EE2_MATERIAL_CODE_REFS.includes(part.materialCode)) {
        details.push(`unknown_material_code:${boss.bossId}/${part.id}`);
      }
      if (!Number.isSafeInteger(part.triangleBudget) || part.triangleBudget <= 0) {
        details.push(`part_budget:${boss.bossId}/${part.id}`);
      } else {
        partSum += part.triangleBudget;
      }
      // PBR 복제 금지: 파트/소켓에 재질 수치 필드가 있으면 안 된다.
      for (const key of Object.keys(part)) {
        if (['roughness', 'metalness', 'wetMask', 'aoStrength', 'rimPower'].includes(key)) {
          details.push(`pbr_duplicated:${boss.bossId}/${part.id}`);
        }
      }
    }
    if (partSum !== boss.triangleBudget) details.push(`triangle_budget_sum:${boss.bossId}`);
    if (boss.triangleBudget > BOSS_SCALE_LIMITS.triangleBudgetPerBoss) {
      details.push(`triangle_budget_over_limit:${boss.bossId}`);
    }
  }
  if (details.length > 0) {
    return deepFreeze({ ok: false, error: 'invalid_catalog', details });
  }
  return deepFreeze({ ok: true, bossCount: BOSS_KITS.length, details: [] });
}

// ------------------------------------------------------------ 전리품 귀환 상태
//
// 상태 형태:
//   { version:1, phase, encounterId, bossId, act,
//     remainingLoot: [{lootId, silver, silverCents}],
//     collectedLootIds: { [lootId]: true },
//     collectedSilver, collectedSilverCents,   // 소수 문자열 + 정수 센트 문자열
//     totalSilver, totalSilverCents,           // collected + remaining 불변식
//     autoAdvanceTimer: null,                  // 항상 null — 자동 전환 없음
//     payoutReceiptId: string|null,
//     seenReceiptIds: { [receiptId]: true },   // 지급 완료 영수증(멱등) }

const STATE_KEYS = [
  'version', 'phase', 'encounterId', 'bossId', 'act', 'remainingLoot',
  'collectedLootIds', 'collectedSilver', 'collectedSilverCents',
  'totalSilver', 'totalSilverCents', 'autoAdvanceTimer',
  'payoutReceiptId', 'seenReceiptIds',
];

function emptyState() {
  return {
    version: KIT_VERSION,
    phase: LOOT_RETURN_PHASES.IDLE,
    encounterId: null,
    bossId: null,
    act: null,
    remainingLoot: [],
    collectedLootIds: {},
    collectedSilver: '0.00',
    collectedSilverCents: '0',
    totalSilver: '0.00',
    totalSilverCents: '0',
    autoAdvanceTimer: null,
    payoutReceiptId: null,
    seenReceiptIds: {},
  };
}

export function createBossLootReturnState() {
  return deepFreeze({ ok: true, state: emptyState() });
}

function readIdMap(value, idCheck) {
  const entries = readPlainEntries(value);
  if (!entries) return null;
  const out = {};
  for (const [key, v] of entries) {
    if (!idCheck(key) || v !== true) return null;
    out[key] = true;
  }
  return out;
}

// 상태 검증 + 정규화 복사. 오염/불일치면 null(fail-closed).
function normalizeState(state) {
  const entries = readExactEntries(state, STATE_KEYS);
  if (!entries || entries.size !== STATE_KEYS.length) return null;
  if (entries.get('version') !== KIT_VERSION) return null;
  const phase = entries.get('phase');
  if (!Object.values(LOOT_RETURN_PHASES).includes(phase)) return null;
  if (entries.get('autoAdvanceTimer') !== null) return null;

  const collectedCents = parseSilverToCents(entries.get('collectedSilver'));
  const totalCents = parseSilverToCents(entries.get('totalSilver'));
  if (collectedCents === null || totalCents === null) return null;
  if (entries.get('collectedSilverCents') !== collectedCents.toString()) return null;
  if (entries.get('totalSilverCents') !== totalCents.toString()) return null;
  if (entries.get('collectedSilver') !== formatCents(collectedCents)) return null;
  if (entries.get('totalSilver') !== formatCents(totalCents)) return null;

  const rawRemaining = readArray(entries.get('remainingLoot'));
  if (!rawRemaining) return null;
  const remainingLoot = [];
  const remainingIds = new Set();
  let remainingCents = 0n;
  for (const item of rawRemaining) {
    const itemEntries = readExactEntries(item, ['lootId', 'silver', 'silverCents']);
    if (!itemEntries || itemEntries.size !== 3) return null;
    const lootId = itemEntries.get('lootId');
    if (!isValidId(lootId) || remainingIds.has(lootId)) return null;
    const cents = parseSilverToCents(itemEntries.get('silver'));
    if (cents === null) return null;
    if (itemEntries.get('silverCents') !== cents.toString()) return null;
    if (itemEntries.get('silver') !== formatCents(cents)) return null;
    remainingIds.add(lootId);
    remainingCents += cents;
    remainingLoot.push({ lootId, ...silverPair(cents) });
  }
  if (collectedCents + remainingCents !== totalCents) return null;

  const collectedLootIds = readIdMap(entries.get('collectedLootIds'), isValidId);
  const seenReceiptIds = readIdMap(entries.get('seenReceiptIds'), isValidReceiptId);
  if (!collectedLootIds || !seenReceiptIds) return null;
  for (const lootId of Object.keys(collectedLootIds)) {
    if (remainingIds.has(lootId)) return null; // 주운 것과 남은 것 동시 존재 금지
  }

  const encounterId = entries.get('encounterId');
  const bossId = entries.get('bossId');
  const act = entries.get('act');
  const payoutReceiptId = entries.get('payoutReceiptId');

  if (phase === LOOT_RETURN_PHASES.IDLE) {
    if (encounterId !== null || bossId !== null || act !== null) return null;
    if (remainingLoot.length !== 0 || Object.keys(collectedLootIds).length !== 0) return null;
    if (totalCents !== 0n || payoutReceiptId !== null) return null;
    if (Object.keys(seenReceiptIds).length !== 0) return null;
  } else {
    if (!isValidId(encounterId)) return null;
    const boss = findBoss(bossId);
    if (!boss || boss.act !== act) return null; // 보스/액트 불일치 상태 거부
    if (phase === LOOT_RETURN_PHASES.BOSS_SLAIN_LOOTING) {
      if (payoutReceiptId !== null) return null;
      if (Object.keys(seenReceiptIds).length !== 0) return null;
    } else {
      if (!isValidReceiptId(payoutReceiptId)) return null;
      if (seenReceiptIds[payoutReceiptId] !== true) return null;
      if (Object.keys(seenReceiptIds).length !== 1) return null;
    }
  }

  return {
    version: KIT_VERSION,
    phase,
    encounterId,
    bossId,
    act,
    remainingLoot,
    collectedLootIds,
    ...{ collectedSilver: formatCents(collectedCents), collectedSilverCents: collectedCents.toString() },
    ...{ totalSilver: formatCents(totalCents), totalSilverCents: totalCents.toString() },
    autoAdvanceTimer: null,
    payoutReceiptId,
    seenReceiptIds,
  };
}

export function validateBossLootReturnState(state) {
  const normalized = normalizeState(state);
  if (!normalized) return fail('invalid_state');
  return deepFreeze({ ok: true, state: normalized });
}

function remainingWarning(state) {
  if (state.remainingLoot.length === 0) return null;
  let cents = 0n;
  for (const item of state.remainingLoot) cents += BigInt(item.silverCents);
  return {
    code: 'remaining_loot',
    count: state.remainingLoot.length,
    lootIds: state.remainingLoot.map((i) => i.lootId),
    ...silverPair(cents),
  };
}

export function getRemainingLootWarning(state) {
  const normalized = normalizeState(state);
  if (!normalized) return fail('invalid_state');
  return deepFreeze({ ok: true, warning: remainingWarning(normalized) });
}

function stateResult(state, extra) {
  return deepFreeze({
    ok: true,
    state,
    remainingLootWarning: remainingWarning(state),
    ...(extra || {}),
  });
}

function rejectWithState(state, error) {
  return deepFreeze({
    ok: false,
    error,
    state,
    remainingLootWarning: remainingWarning(state),
  });
}

// 보스 처치 등록: 루팅 단계 진입만 한다. 자동 귀환/자동 전환 없음.
export function registerBossDefeat(state, input) {
  const current = normalizeState(state);
  if (!current) return fail('invalid_state');
  const entries = readExactEntries(input, ['encounterId', 'bossId', 'act', 'loot']);
  if (!entries || entries.size !== 4) return rejectWithState(current, 'invalid_input');
  if (current.phase !== LOOT_RETURN_PHASES.IDLE) {
    return rejectWithState(current, 'already_in_encounter');
  }
  const encounterId = entries.get('encounterId');
  const bossId = entries.get('bossId');
  const act = entries.get('act');
  if (!isValidId(encounterId)) return rejectWithState(current, 'invalid_encounter_id');
  const boss = findBoss(bossId);
  if (!boss) return rejectWithState(current, 'unknown_boss');
  if (act !== boss.act) return rejectWithState(current, 'act_mismatch');

  const rawLoot = readArray(entries.get('loot'));
  if (!rawLoot) return rejectWithState(current, 'invalid_loot');
  const remainingLoot = [];
  const seen = new Set();
  let totalCents = 0n;
  for (const item of rawLoot) {
    const itemEntries = readExactEntries(item, ['lootId', 'silver']);
    if (!itemEntries || itemEntries.size !== 2) {
      return rejectWithState(current, 'invalid_loot');
    }
    const lootId = itemEntries.get('lootId');
    if (!isValidId(lootId) || seen.has(lootId)) {
      return rejectWithState(current, 'invalid_loot_id');
    }
    const cents = parseSilverToCents(itemEntries.get('silver'));
    if (cents === null) return rejectWithState(current, 'invalid_loot_silver');
    seen.add(lootId);
    totalCents += cents;
    remainingLoot.push({ lootId, ...silverPair(cents) });
  }

  const next = {
    ...emptyState(),
    phase: LOOT_RETURN_PHASES.BOSS_SLAIN_LOOTING,
    encounterId,
    bossId,
    act,
    remainingLoot,
    totalSilver: formatCents(totalCents),
    totalSilverCents: totalCents.toString(),
  };
  // transition:null — 처치 직후 자동 전환이 없음을 결과에도 명시한다.
  return stateResult(next, { transition: null, autoReturn: false });
}

// 전리품 줍기: 소수 은화를 센트 정수로 정확히 누적. 중복 줍기는 멱등(무지급).
export function collectBossLoot(state, input) {
  const current = normalizeState(state);
  if (!current) return fail('invalid_state');
  const entries = readExactEntries(input, ['lootId']);
  if (!entries || entries.size !== 1) return rejectWithState(current, 'invalid_input');
  const lootId = entries.get('lootId');
  if (!isValidId(lootId)) return rejectWithState(current, 'invalid_loot_id');
  if (current.phase !== LOOT_RETURN_PHASES.BOSS_SLAIN_LOOTING) {
    return rejectWithState(current, 'not_looting');
  }
  if (current.collectedLootIds[lootId] === true) {
    return stateResult(current, { duplicate: true, collected: null });
  }
  const index = current.remainingLoot.findIndex((i) => i.lootId === lootId);
  if (index < 0) return rejectWithState(current, 'loot_not_found');
  const item = current.remainingLoot[index];
  const collectedCents = BigInt(current.collectedSilverCents) + BigInt(item.silverCents);
  const next = {
    ...current,
    remainingLoot: current.remainingLoot.filter((_, i) => i !== index),
    collectedLootIds: { ...current.collectedLootIds, [lootId]: true },
    collectedSilver: formatCents(collectedCents),
    collectedSilverCents: collectedCents.toString(),
  };
  return stateResult(next, { duplicate: false, collected: { ...item } });
}

// 시간 진행: 아무리 흘러도 자동 귀환/자동 전환 없음(핵심 반례).
export function tickBossLootReturn(state, input) {
  const current = normalizeState(state);
  if (!current) return fail('invalid_state');
  const entries = readExactEntries(input, ['elapsedMs']);
  if (!entries || entries.size !== 1) return rejectWithState(current, 'invalid_input');
  const elapsedMs = entries.get('elapsedMs');
  if (typeof elapsedMs !== 'number' || !Number.isFinite(elapsedMs) || elapsedMs < 0) {
    return rejectWithState(current, 'invalid_elapsed_ms');
  }
  return stateResult(current, { transition: null, autoReturn: false });
}

// 포탈 진입 시에만 귀환 + 전리품 영수증 지급. receiptId 멱등:
// 같은 receiptId 재전송은 duplicate:true, payout:null, 무지급.
export function enterBossTownPortal(state, input) {
  const current = normalizeState(state);
  if (!current) return fail('invalid_state');
  const entries = readExactEntries(input, ['receiptId']);
  if (!entries || entries.size !== 1) return rejectWithState(current, 'invalid_input');
  const receiptId = entries.get('receiptId');
  if (!isValidReceiptId(receiptId)) return rejectWithState(current, 'invalid_receipt_id');

  if (current.phase === LOOT_RETURN_PHASES.RETURN_TO_TOWN) {
    if (receiptId === current.payoutReceiptId) {
      return stateResult(current, {
        duplicate: true,
        payout: null,
        paidSilver: '0.00',
        paidSilverCents: '0',
        transition: null,
      });
    }
    return rejectWithState(current, 'already_returned');
  }
  if (current.phase !== LOOT_RETURN_PHASES.BOSS_SLAIN_LOOTING) {
    return rejectWithState(current, 'not_looting');
  }

  const next = {
    ...current,
    phase: LOOT_RETURN_PHASES.RETURN_TO_TOWN,
    payoutReceiptId: receiptId,
    seenReceiptIds: { [receiptId]: true },
  };
  const payout = {
    receiptId,
    encounterId: current.encounterId,
    bossId: current.bossId,
    act: current.act,
    silver: current.collectedSilver,
    silverCents: current.collectedSilverCents,
    remainingLootCount: current.remainingLoot.length,
  };
  return stateResult(next, {
    duplicate: false,
    payout,
    paidSilver: current.collectedSilver,
    paidSilverCents: current.collectedSilverCents,
    transition: LOOT_RETURN_PHASES.RETURN_TO_TOWN,
    // 본편 정산 미검증: 이 영수증은 데이터 규격이며 실제 지급은 본편 몫.
    settlementVerified: false,
  });
}

export default {
  KIT_VERSION,
  EE2_MATERIAL_CODE_REFS,
  ACTS,
  ACT_LABELS,
  BOSS_IDS,
  BOSS_SCALE_LIMITS,
  LOOT_RETURN_PHASES,
  SILVER_CENTS_PER_UNIT,
  SILVER_FORMAT,
  listActBosses,
  getActBossKit,
  getActBossKitForAct,
  getBossSocket,
  buildActBoss3dSpec,
  validateActBossKitCatalog,
  createBossLootReturnState,
  validateBossLootReturnState,
  getRemainingLootWarning,
  registerBossDefeat,
  collectBossLoot,
  tickBossLootReturn,
  enterBossTownPortal,
};
