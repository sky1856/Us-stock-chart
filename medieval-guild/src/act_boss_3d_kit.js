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
//     duplicate:true + 무지급(payout:null, paidSilverScaled:'0')이며,
//     귀환 후 다른 receiptId로 다시 지급받는 것도 거부한다.
//   - 소수 은화 정밀도(DOT 7860921181): 기존 본편 원장의 소수 2자리 초과
//     값(예 '287.2089609')도 그대로 받는다. 원장 값은 정확한 소수 문자열
//     (silver)과 BigInt 스케일 정수 문자열(silverScaled)+자릿수(silverScale,
//     예 scaled '2872089609', scale 7)로 보존하며, 덧셈도 스케일을 맞춰
//     BigInt로만 한다 — 반올림/절단/부동소수 변환이 없다. 숫자 타입은
//     이미 부동소수 오차가 섞일 수 있어 거부한다(원장에서 문자열로 전달).
//   - 화면 표시(silverDisplay)는 정수 부분 문자열로 따로만 제공한다.
//     표시값은 원장 계산에 쓰지 않으며, 표시를 정수화해도 원장 정밀도는
//     그대로 남는다. silverCents는 센트로 정확히 떨어질 때만 문자열이고,
//     아니면 null이다(절단한 센트값을 정확한 값처럼 내보내지 않는다).
//   - 잔여 전리품 경고: 바닥에 남은 전리품이 있으면 모든 결과에
//     remainingLootWarning({code:'remaining_loot', ...})를 실어 보내고,
//     포탈 귀환 후에도 잔여 목록을 상태에 보존한다(조용히 버리지 않음).
//
// 한계: 실제 3D 렌더, 본편(메인 게임) 정산/저장 연동은 이 모듈에서
// 검증되지 않았다. 이 파일은 규격 데이터와 순수 상태 전이만 제공한다.
// 특히 #169 '전리품 회수 전 재접속'은 이 모듈을 붙이는 것만으로 고쳐지지
// 않는다: 본편 이어하기가 이 상태를 실제로 저장/복원해 미수령 전리품을
// 보존하고, 이미 받은 보상의 재지급이 본편 원장에서도 막히는지는
// 본편 통합+실기기 재접속으로 따로 확인해야 한다(미검증).

export const KIT_VERSION = 2;
const LEGACY_KIT_VERSION = 1; // 센트 정밀도(소수 2자리)까지만 있던 구 저장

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

// 은화 표기 규격: 정확한 소수 문자열 + BigInt 스케일 정수 문자열 +
// 정수 표시 문자열(표시 전용). silverCents는 정확히 떨어질 때만 문자열.
export const SILVER_CENTS_PER_UNIT = 100;
export const SILVER_MIN_SCALE = 2; // 기존 센트 표기와의 호환 하한
export const SILVER_MAX_INTEGER_DIGITS = 256;
export const SILVER_MAX_FRACTION_DIGITS = 256;
export const SILVER_FORMAT =
  'exact-decimal-string+bigint-scaled-string+integer-display-string';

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

// 정확한 소수 문자열 -> { scaled: BigInt, scale } (값 = scaled / 10^scale).
// 소수 자릿수는 입력 그대로 보존하되 최소 SILVER_MIN_SCALE(센트 호환).
// 숫자 타입, 지수 표기, 부호, 선행 0, 빈 소수부는 거부한다. 자릿수 상한을
// 넘는 입력도 반올림하지 않고 거부한다(fail-closed).
function parseSilverDecimalValue(value) {
  if (typeof value !== 'string') return null;
  const m = /^(0|[1-9]\d*)(?:\.(\d+))?$/.exec(value);
  if (!m) return null;
  const intPart = m[1];
  const fracPart = m[2] || '';
  if (intPart.length > SILVER_MAX_INTEGER_DIGITS) return null;
  if (fracPart.length > SILVER_MAX_FRACTION_DIGITS) return null;
  const scale = Math.max(SILVER_MIN_SCALE, fracPart.length);
  const scaled = BigInt(intPart + fracPart.padEnd(scale, '0'));
  return { scaled, scale };
}

function formatSilverDecimal(dec) {
  const digits = dec.scaled.toString().padStart(dec.scale + 1, '0');
  return `${digits.slice(0, -dec.scale)}.${digits.slice(-dec.scale)}`;
}

// 표시 전용 정수 부분(음수가 없으므로 내림과 같다). 원장 계산에 쓰지 않는다.
function silverDisplayOf(dec) {
  return (dec.scaled / (10n ** BigInt(dec.scale))).toString();
}

// 센트로 정확히 떨어질 때만 센트 문자열, 아니면 null(절단 금지).
function silverCentsExactOf(dec) {
  if (dec.scale <= SILVER_MIN_SCALE) {
    return (dec.scaled * (10n ** BigInt(SILVER_MIN_SCALE - dec.scale))).toString();
  }
  const divisor = 10n ** BigInt(dec.scale - SILVER_MIN_SCALE);
  if (dec.scaled % divisor !== 0n) return null;
  return (dec.scaled / divisor).toString();
}

function silverFields(dec) {
  return {
    silver: formatSilverDecimal(dec),
    silverScaled: dec.scaled.toString(),
    silverScale: dec.scale,
    silverDisplay: silverDisplayOf(dec),
    silverCents: silverCentsExactOf(dec),
  };
}

// collected/total/paid 접두사 형태: collectedSilver, collectedSilverScaled, ...
function prefixedSilverFields(prefix, dec) {
  const f = silverFields(dec);
  return {
    [`${prefix}Silver`]: f.silver,
    [`${prefix}SilverScaled`]: f.silverScaled,
    [`${prefix}SilverScale`]: f.silverScale,
    [`${prefix}SilverDisplay`]: f.silverDisplay,
    [`${prefix}SilverCents`]: f.silverCents,
  };
}

const ZERO_SILVER = Object.freeze({ scaled: 0n, scale: SILVER_MIN_SCALE });

function addSilver(a, b) {
  const scale = Math.max(a.scale, b.scale);
  const scaled = a.scaled * (10n ** BigInt(scale - a.scale))
    + b.scaled * (10n ** BigInt(scale - b.scale));
  return { scaled, scale };
}

function sumSilver(list) {
  let total = ZERO_SILVER;
  for (const dec of list) total = addSilver(total, dec);
  return total;
}

function silverEquals(a, b) {
  const scale = Math.max(a.scale, b.scale);
  return a.scaled * (10n ** BigInt(scale - a.scale))
    === b.scaled * (10n ** BigInt(scale - b.scale));
}

// 본편 원장 연동용 공개 파서: 정확한 소수 문자열만 받아 스케일/표시를 분리.
export function parseSilverDecimal(value) {
  const dec = parseSilverDecimalValue(value);
  if (!dec) return fail('invalid_silver');
  return deepFreeze({ ok: true, ...silverFields(dec) });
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
// 상태 형태(version 2):
//   { version:2, phase, encounterId, bossId, act,
//     remainingLoot: [{lootId, silver, silverScaled, silverScale,
//                      silverDisplay, silverCents}],
//     collectedLootIds: { [lootId]: true },
//     collectedSilver(+Scaled/Scale/Display/Cents),
//     totalSilver(+Scaled/Scale/Display/Cents), // collected+remaining 불변식
//     autoAdvanceTimer: null,                  // 항상 null — 자동 전환 없음
//     payoutReceiptId: string|null,
//     seenReceiptIds: { [receiptId]: true },   // 지급 완료 영수증(멱등) }
// 구 version 1 저장(센트 정밀도, silver/silverCents만)은 복원 시 읽어
// version 2로 정규화한다. 단 v1에 소수 2자리 초과 값을 절단한 센트와
// 함께 넣은 상태는 정밀도 손실이 이미 일어난 것으로 보고 거부한다.

const LEGACY_STATE_KEYS = [
  'version', 'phase', 'encounterId', 'bossId', 'act', 'remainingLoot',
  'collectedLootIds', 'collectedSilver', 'collectedSilverCents',
  'totalSilver', 'totalSilverCents', 'autoAdvanceTimer',
  'payoutReceiptId', 'seenReceiptIds',
];
const STATE_KEYS = [
  'version', 'phase', 'encounterId', 'bossId', 'act', 'remainingLoot',
  'collectedLootIds',
  'collectedSilver', 'collectedSilverScaled', 'collectedSilverScale',
  'collectedSilverDisplay', 'collectedSilverCents',
  'totalSilver', 'totalSilverScaled', 'totalSilverScale',
  'totalSilverDisplay', 'totalSilverCents',
  'autoAdvanceTimer', 'payoutReceiptId', 'seenReceiptIds',
];
const LOOT_ITEM_KEYS = [
  'lootId', 'silver', 'silverScaled', 'silverScale', 'silverDisplay',
  'silverCents',
];
const LEGACY_LOOT_ITEM_KEYS = ['lootId', 'silver', 'silverCents'];

function emptyState() {
  return {
    version: KIT_VERSION,
    phase: LOOT_RETURN_PHASES.IDLE,
    encounterId: null,
    bossId: null,
    act: null,
    remainingLoot: [],
    collectedLootIds: {},
    ...prefixedSilverFields('collected', ZERO_SILVER),
    ...prefixedSilverFields('total', ZERO_SILVER),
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

function hasExactKeys(entries, keys) {
  return entries.size === keys.length && keys.every((k) => entries.has(k));
}

// 접두사 은화 필드 검증. silver 문자열이 원본이며 Scaled/Scale/Display/
// Cents가 그 값과 정확히 일치해야 한다(하나라도 어긋나면 오염으로 거부).
// legacy(v1)에서는 silverCents가 정확히 떨어지는 경우만 허용한다.
function readPrefixedSilver(entries, prefix, legacy) {
  const dec = parseSilverDecimalValue(entries.get(`${prefix}Silver`));
  if (!dec) return null;
  if (entries.get(`${prefix}Silver`) !== formatSilverDecimal(dec)) return null;
  const cents = silverCentsExactOf(dec);
  if (entries.get(`${prefix}SilverCents`) !== cents) return null;
  if (legacy) return cents === null ? null : dec;
  if (entries.get(`${prefix}SilverScaled`) !== dec.scaled.toString()) return null;
  if (entries.get(`${prefix}SilverScale`) !== dec.scale) return null;
  if (entries.get(`${prefix}SilverDisplay`) !== silverDisplayOf(dec)) return null;
  return dec;
}

function readLootItemSilver(itemEntries, legacy) {
  const dec = parseSilverDecimalValue(itemEntries.get('silver'));
  if (!dec) return null;
  if (itemEntries.get('silver') !== formatSilverDecimal(dec)) return null;
  const cents = silverCentsExactOf(dec);
  if (itemEntries.get('silverCents') !== cents) return null;
  if (legacy) return cents === null ? null : dec;
  if (itemEntries.get('silverScaled') !== dec.scaled.toString()) return null;
  if (itemEntries.get('silverScale') !== dec.scale) return null;
  if (itemEntries.get('silverDisplay') !== silverDisplayOf(dec)) return null;
  return dec;
}

// 상태 검증 + 정규화 복사. 오염/불일치면 null(fail-closed).
// v1 저장은 v2 형태로 정규화해 돌려준다(저장/복원 호환).
function normalizeState(state) {
  const entries = readExactEntries(state, STATE_KEYS);
  if (!entries) return null;
  const version = entries.get('version');
  const legacy = version === LEGACY_KIT_VERSION;
  if (!legacy && version !== KIT_VERSION) return null;
  if (!hasExactKeys(entries, legacy ? LEGACY_STATE_KEYS : STATE_KEYS)) return null;
  const phase = entries.get('phase');
  if (!Object.values(LOOT_RETURN_PHASES).includes(phase)) return null;
  if (entries.get('autoAdvanceTimer') !== null) return null;

  const collected = readPrefixedSilver(entries, 'collected', legacy);
  const total = readPrefixedSilver(entries, 'total', legacy);
  if (!collected || !total) return null;

  const rawRemaining = readArray(entries.get('remainingLoot'));
  if (!rawRemaining) return null;
  const remainingLoot = [];
  const remainingIds = new Set();
  const remainingDecs = [];
  for (const item of rawRemaining) {
    const itemKeys = legacy ? LEGACY_LOOT_ITEM_KEYS : LOOT_ITEM_KEYS;
    const itemEntries = readExactEntries(item, itemKeys);
    if (!itemEntries || !hasExactKeys(itemEntries, itemKeys)) return null;
    const lootId = itemEntries.get('lootId');
    if (!isValidId(lootId) || remainingIds.has(lootId)) return null;
    const dec = readLootItemSilver(itemEntries, legacy);
    if (!dec) return null;
    remainingIds.add(lootId);
    remainingDecs.push(dec);
    remainingLoot.push({ lootId, ...silverFields(dec) });
  }
  // 불변식: collected + remaining = total (스케일 맞춰 BigInt 비교)
  if (!silverEquals(addSilver(collected, sumSilver(remainingDecs)), total)) {
    return null;
  }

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
    if (total.scaled !== 0n || payoutReceiptId !== null) return null;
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
    ...prefixedSilverFields('collected', collected),
    ...prefixedSilverFields('total', total),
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
  const decs = state.remainingLoot.map(
    (item) => parseSilverDecimalValue(item.silver),
  );
  return {
    code: 'remaining_loot',
    count: state.remainingLoot.length,
    lootIds: state.remainingLoot.map((i) => i.lootId),
    ...silverFields(sumSilver(decs)),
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
  const lootDecs = [];
  for (const item of rawLoot) {
    const itemEntries = readExactEntries(item, ['lootId', 'silver']);
    if (!itemEntries || itemEntries.size !== 2) {
      return rejectWithState(current, 'invalid_loot');
    }
    const lootId = itemEntries.get('lootId');
    if (!isValidId(lootId) || seen.has(lootId)) {
      return rejectWithState(current, 'invalid_loot_id');
    }
    const dec = parseSilverDecimalValue(itemEntries.get('silver'));
    if (!dec) return rejectWithState(current, 'invalid_loot_silver');
    seen.add(lootId);
    lootDecs.push(dec);
    remainingLoot.push({ lootId, ...silverFields(dec) });
  }

  const next = {
    ...emptyState(),
    phase: LOOT_RETURN_PHASES.BOSS_SLAIN_LOOTING,
    encounterId,
    bossId,
    act,
    remainingLoot,
    ...prefixedSilverFields('total', sumSilver(lootDecs)),
  };
  // transition:null — 처치 직후 자동 전환이 없음을 결과에도 명시한다.
  return stateResult(next, { transition: null, autoReturn: false });
}

// 전리품 줍기: 소수 은화를 BigInt 스케일로 정확히 누적. 중복 줍기는 멱등(무지급).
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
  const collected = addSilver(
    parseSilverDecimalValue(current.collectedSilver),
    parseSilverDecimalValue(item.silver),
  );
  const next = {
    ...current,
    remainingLoot: current.remainingLoot.filter((_, i) => i !== index),
    collectedLootIds: { ...current.collectedLootIds, [lootId]: true },
    ...prefixedSilverFields('collected', collected),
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
        ...prefixedSilverFields('paid', ZERO_SILVER),
        transition: null,
        settlementVerified: false,
        reconnectVerified: false,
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
  const collected = parseSilverDecimalValue(current.collectedSilver);
  const payout = {
    receiptId,
    encounterId: current.encounterId,
    bossId: current.bossId,
    act: current.act,
    ...silverFields(collected),
    remainingLootCount: current.remainingLoot.length,
  };
  return stateResult(next, {
    duplicate: false,
    payout,
    ...prefixedSilverFields('paid', collected),
    transition: LOOT_RETURN_PHASES.RETURN_TO_TOWN,
    // 본편 정산 미검증: 이 영수증은 데이터 규격이며 실제 지급은 본편 몫.
    settlementVerified: false,
    // #169 재접속 미검증: 이 모듈만으로 재접속 보존이 보장되지 않는다.
    reconnectVerified: false,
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
  SILVER_MIN_SCALE,
  SILVER_MAX_INTEGER_DIGITS,
  SILVER_MAX_FRACTION_DIGITS,
  SILVER_FORMAT,
  parseSilverDecimal,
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
