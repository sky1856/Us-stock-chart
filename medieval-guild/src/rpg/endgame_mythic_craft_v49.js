// endgame_mythic_craft_v49.js — 신화(Mythic) 등급 제련·옵션 재굴림·초월 각성 순수 로직 (MMM5)
//
// 순수 ES module. DOM 없음, Math.random 없음, import 없음, 결정론(rng 주입).
// 본편(index.html/dungeon3d.js/town_v45.js) 미연결 — 통합은 별도 단계.
//
// ── 숫자 가설 (전부 가설값, 밸런스 확정 아님) ─────────────────────────────
// - 제련 대상: epic(옵션 2개, 성공률 35%) / legendary(옵션 3개, 성공률 60%)
//   → 성공 시 mythic(옵션 4개, 기존 옵션 유지 + 신화 옵션 1개 신규 부여).
//   실패 시 등급·옵션 불변, 비용만 소모한다.
// - 제련 비용: 골드 = 등급계수(epic 400 / legendary 250) × 아이템레벨^2,
//   신화 파편 epic 20 / legendary 12 (+레벨 구간 25당 +2), 별의 핵 epic 2 /
//   legendary 1. [가설]
// - 재굴림(mythic 전용): 잠금 옵션은 id·값 그대로 유지, 비잠금 슬롯만
//   직업 허용 풀에서 중복 없이 재추첨. 골드 = ceil((10000 + 레벨×500)
//   × (1 + 재굴림횟수×0.25) × (1 + 잠금수×0.5)) — 횟수·잠금수에 단조 증가.
//   재료 재굴림 큐브 1 + 잠금수. [가설]
// - 초월 각성(mythic 전용, 단계 0→10 상한): 목표 단계별 성공률
//   90/85/80/75/65/55/45/35/25/15%, 골드 = 50000 × 목표단계^2,
//   초월석 = 목표단계, 별의 핵은 목표 6단계부터 목표-5개. [가설]
// - 초월 실패 규칙(명시): 현재 단계 0~4 실패 시 단계 유지. 현재 단계
//   5~9 실패 시 1단계 하락한다. 수호 부적(useProtection)을 쓰면 하락을
//   막고 부적 1개를 소모한다. 하락 위험이 없는 단계(0~4)에서 부적 사용
//   지정은 낭비 방지를 위해 거부한다. 단계는 0 아래로 내려가지 않는다.
//
// ── 영수증·멱등·원자 저장 규격 ─────────────────────────────────────────────
// - 영수증 ID 는 모듈이 장비 UID + 행동 + 시도 순번으로 고정 규칙으로 만든다
//   (`mythiccraft:<action>:<uid>:<seq>`). seq 는 장비의 시도 카운터+1 이다
//   (craftAttempts / rerollCount / transcendAttempts). 외부에서 receiptId 를
//   주입하면 어느 위치든 거부한다.
// - 멱등: 장부에 같은 영수증이 이미 있으면 비용 0, 지급/변경 0,
//   alreadyApplied=true 로 반환하고 rng 를 호출하지 않는다. 같은 시도
//   스냅샷을 재제출해도 이중 차감이 없다. 장부 안 우리 영수증 중복·변조
//   (ID 와 uid/action/seq 불일치)는 fail-closed 거부한다.
// - 원자 저장: plan 성공 결과의 atomicSave.writes
//   (deduct-cost → replace-equipment → append-receipt)는 전부 함께 저장
//   하거나 전부 롤백해야 한다(all-or-nothing). 이 모듈은 저장하지 않으며
//   계획(nextWallet/nextEquipment/receipt)만 낸다. 멱등 반환은 writes=[].
// - 무효 rng(함수 아님/예외/NaN/범위 밖 반환)면 계획 전체를 거부하고
//   비용 0, 대체 지급 0 이다. 부분 결과를 내지 않는다.
// - 장부는 원소를 읽기 전에 길이 상한 1000 을 먼저 검사한다.
// - 직업은 warrior/mage/rogue/ranger 만 허용한다(archer/paladin 거부).
//
// ── 오염 입력 fail-closed ──────────────────────────────────────────────────
// - 모든 객체/배열 입력은 descriptor 로만 읽는다. getter/setter 는 실행하지
//   않고 거부한다(비열거 속성 포함). symbol 키, 추가 키(비열거 포함),
//   constructor/__proto__ own 키, sparse 배열, 배열의 추가 own 속성 거부.
// - 숫자는 안전정수만 허용한다(1e250, Number.MAX_VALUE, NaN, 소수 거부).
// - 장비 이름은 한글(공백 구분)만 허용한다. 숫자 이름·영어 이름 거부.

export const VERIFICATION_LEVELS = Object.freeze({
  MODULE_QA: 'module-qa-only',
  MAIN_INTEGRATION: 'not-integrated',
  REAL_DEVICE: 'not-verified',
  BALANCE: 'hypothesis-not-confirmed',
});

export const MYTHIC_CRAFT = Object.freeze({
  ITEM_LEVEL_MIN: 1,
  ITEM_LEVEL_MAX: 100,
  TRANSCEND_MAX: 10,
  LEDGER_MAX: 1000,
  RECEIPT_PREFIX: 'mythiccraft:',
  GOLD_MAX: 1000000000000,
  MATERIAL_MAX: 1000000000,
  ATTEMPT_MAX: 1000000,
});

const CLASSES = Object.freeze([
  Object.freeze({ id: 'warrior', name: '전사' }),
  Object.freeze({ id: 'mage', name: '마법사' }),
  Object.freeze({ id: 'rogue', name: '도적' }),
  Object.freeze({ id: 'ranger', name: '순찰자' }),
]);

const SLOTS = Object.freeze(['weapon', 'armor', 'helm', 'boots', 'ring', 'amulet']);

// 등급별 옵션 개수. 제련 성공 시 정확히 1개 늘어난다.
const GRADE_OPTION_COUNT = Object.freeze({ epic: 2, legendary: 3, mythic: 4 });

const CRAFT_RULES = Object.freeze({
  epic: Object.freeze({
    successPct: 35, goldFactor: 400, mythicShard: 20, starCore: 2,
  }),
  legendary: Object.freeze({
    successPct: 60, goldFactor: 250, mythicShard: 12, starCore: 1,
  }),
});

// 목표 단계(1..10)별 초월 성공률 [가설]. 단조 감소.
const TRANSCEND_SUCCESS_PCT = Object.freeze([90, 85, 80, 75, 65, 55, 45, 35, 25, 15]);
// 실패 시 하락이 시작되는 현재 단계.
const TRANSCEND_DROP_FROM_STAGE = 5;

const MATERIALS = Object.freeze([
  Object.freeze({ id: 'mythic_shard', name: '신화 파편' }),
  Object.freeze({ id: 'star_core', name: '별의 핵' }),
  Object.freeze({ id: 'reroll_cube', name: '재굴림 큐브' }),
  Object.freeze({ id: 'transcend_stone', name: '초월석' }),
  Object.freeze({ id: 'protection_charm', name: '수호 부적' }),
]);
const MATERIAL_IDS = Object.freeze(MATERIALS.map((m) => m.id));

// 옵션 풀. ranges 는 등급별 [min, max] 정수 범위 [가설].
// classes 는 해당 옵션이 붙을 수 있는 직업이다.
const OPTION_POOL = Object.freeze([
  { id: 'attack', name: '공격력', classes: ['warrior', 'rogue', 'ranger'],
    ranges: { epic: [40, 80], legendary: [70, 130], mythic: [120, 220] } },
  { id: 'magic_power', name: '마력', classes: ['mage'],
    ranges: { epic: [45, 90], legendary: [80, 145], mythic: [135, 245] } },
  { id: 'hp', name: '생명력', classes: ['warrior', 'mage', 'rogue', 'ranger'],
    ranges: { epic: [300, 600], legendary: [550, 1000], mythic: [950, 1700] } },
  { id: 'defense', name: '방어력', classes: ['warrior', 'mage', 'rogue', 'ranger'],
    ranges: { epic: [25, 50], legendary: [45, 85], mythic: [80, 140] } },
  { id: 'crit_rate', name: '치명타 확률', classes: ['warrior', 'mage', 'rogue', 'ranger'],
    ranges: { epic: [3, 6], legendary: [5, 9], mythic: [8, 14] } },
  { id: 'crit_damage', name: '치명타 피해', classes: ['warrior', 'mage', 'rogue', 'ranger'],
    ranges: { epic: [10, 20], legendary: [18, 32], mythic: [30, 55] } },
  { id: 'speed', name: '이동 속도', classes: ['warrior', 'mage', 'rogue', 'ranger'],
    ranges: { epic: [2, 4], legendary: [3, 6], mythic: [5, 9] } },
  { id: 'cooldown_reduction', name: '재사용 대기 감소', classes: ['mage', 'rogue'],
    ranges: { epic: [3, 5], legendary: [5, 8], mythic: [8, 13] } },
  { id: 'lifesteal', name: '흡혈', classes: ['warrior', 'rogue'],
    ranges: { epic: [1, 3], legendary: [2, 5], mythic: [4, 8] } },
  { id: 'boss_damage', name: '보스 피해', classes: ['warrior', 'mage', 'rogue', 'ranger'],
    ranges: { epic: [5, 10], legendary: [9, 16], mythic: [15, 28] } },
].map((o) => Object.freeze({
  ...o,
  classes: Object.freeze([...o.classes]),
  ranges: Object.freeze({
    epic: Object.freeze([...o.ranges.epic]),
    legendary: Object.freeze([...o.ranges.legendary]),
    mythic: Object.freeze([...o.ranges.mythic]),
  }),
})));

// ── 오염 안전 읽기 헬퍼 ────────────────────────────────────────────────────

function fail(error) {
  return Object.freeze({ ok: false, error });
}

// plan 계열 실패는 항상 비용 0·지급 0 을 명시한다.
function planFail(error) {
  return Object.freeze({
    ok: false,
    error,
    costGold: 0,
    materialCost: Object.freeze([]),
    grant: null,
    receipt: null,
    alreadyApplied: false,
  });
}

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

// 객체를 descriptor 로만 읽어 정확히 allowed 키 집합인지 검사한다.
// getter/setter(비열거 포함)·symbol 키·추가 키·비열거 키는 전부 거부.
function readExactObject(input, allowedKeys, requiredKeys) {
  if (!isPlainObject(input)) return fail('not-plain-object');
  const descriptors = Object.getOwnPropertyDescriptors(input);
  const ownKeys = Reflect.ownKeys(descriptors);
  for (const key of ownKeys) {
    if (typeof key !== 'string') return fail('symbol-key');
    if (key === 'constructor' || key === '__proto__' || key === 'prototype') {
      return fail('forbidden-key');
    }
    if (!allowedKeys.includes(key)) return fail('unexpected-key:' + key);
    const d = descriptors[key];
    if (!('value' in d)) return fail('accessor-key:' + key);
    if (!d.enumerable) return fail('non-enumerable-key:' + key);
  }
  for (const key of requiredKeys) {
    if (!Object.prototype.hasOwnProperty.call(descriptors, key)) {
      return fail('missing-key:' + key);
    }
  }
  const values = new Map();
  for (const key of ownKeys) values.set(key, descriptors[key].value);
  return { ok: true, values };
}

// 배열을 descriptor 로만 읽는다. sparse·getter 원소·추가 own 속성 거부.
function readDenseArray(input, maxLength) {
  if (!Array.isArray(input)) return fail('not-array');
  const descriptors = Object.getOwnPropertyDescriptors(input);
  const lenDesc = descriptors.length;
  if (!lenDesc || !('value' in lenDesc)) return fail('bad-length');
  const len = lenDesc.value;
  if (!Number.isSafeInteger(len) || len < 0) return fail('bad-length');
  if (len > maxLength) return fail('array-too-long');
  const ownKeys = Reflect.ownKeys(descriptors);
  if (ownKeys.length !== len + 1) return fail('sparse-or-extra');
  const out = new Array(len);
  for (let i = 0; i < len; i += 1) {
    const d = descriptors[String(i)];
    if (!d) return fail('sparse-array');
    if (!('value' in d)) return fail('accessor-element');
    if (!d.enumerable) return fail('non-enumerable-element');
    out[i] = d.value;
  }
  return { ok: true, values: out };
}

function isSafeIntIn(v, min, max) {
  return Number.isSafeInteger(v) && v >= min && v <= max;
}

const KOREAN_NAME_RE = /^[가-힣]+( [가-힣]+)*$/;
const UID_RE = /^[a-z][a-z0-9_-]{2,63}$/;

export function validateName(name) {
  if (typeof name !== 'string') return fail('name-not-string');
  if (name.length < 1 || name.length > 40) return fail('name-length');
  if (!KOREAN_NAME_RE.test(name)) return fail('name-not-korean');
  return Object.freeze({ ok: true, name });
}

export function validateClassId(classId) {
  if (typeof classId !== 'string') return fail('class-not-string');
  const found = CLASSES.find((c) => c.id === classId);
  if (!found) return fail('class-not-allowed');
  return Object.freeze({ ok: true, classId, name: found.name });
}

export function listClasses() {
  return CLASSES;
}

export function listMaterials() {
  return MATERIALS;
}

export function listOptionPool(classId) {
  if (classId === undefined) return OPTION_POOL;
  const v = validateClassId(classId);
  if (!v.ok) return v;
  return Object.freeze(OPTION_POOL.filter((o) => o.classes.includes(classId)));
}

function optionById(optionId) {
  return OPTION_POOL.find((o) => o.id === optionId) || null;
}

// ── 장비/지갑 검증 ─────────────────────────────────────────────────────────

// option: { optionId, value, locked } — grade/class 맥락에서 범위 검사.
export function validateOption(option, grade, classId) {
  const cv = validateClassId(classId);
  if (!cv.ok) return cv;
  if (!Object.prototype.hasOwnProperty.call(GRADE_OPTION_COUNT, grade)) {
    return fail('grade-not-allowed');
  }
  const read = readExactObject(
    option,
    ['optionId', 'value', 'locked'],
    ['optionId', 'value', 'locked'],
  );
  if (!read.ok) return read;
  const optionId = read.values.get('optionId');
  if (typeof optionId !== 'string') return fail('option-id-not-string');
  const def = optionById(optionId);
  if (!def) return fail('option-not-in-pool');
  if (!def.classes.includes(classId)) return fail('option-class-mismatch');
  const value = read.values.get('value');
  const [min, max] = def.ranges[grade];
  if (!isSafeIntIn(value, min, max)) return fail('option-value-range');
  const locked = read.values.get('locked');
  if (typeof locked !== 'boolean') return fail('option-locked-not-boolean');
  return Object.freeze({ ok: true, optionId, value, locked });
}

const EQUIPMENT_KEYS = [
  'uid', 'name', 'classId', 'slot', 'grade', 'itemLevel', 'options',
  'transcendStage', 'craftAttempts', 'rerollCount', 'transcendAttempts',
];

// equipment: { uid, name, classId, slot, grade, itemLevel, options,
//              transcendStage, craftAttempts, rerollCount, transcendAttempts }
export function validateEquipment(equipment) {
  const read = readExactObject(equipment, EQUIPMENT_KEYS, EQUIPMENT_KEYS);
  if (!read.ok) return read;
  const uid = read.values.get('uid');
  if (typeof uid !== 'string' || !UID_RE.test(uid)) return fail('uid-format');
  const nameCheck = validateName(read.values.get('name'));
  if (!nameCheck.ok) return nameCheck;
  const classId = read.values.get('classId');
  const cv = validateClassId(classId);
  if (!cv.ok) return cv;
  const slot = read.values.get('slot');
  if (typeof slot !== 'string' || !SLOTS.includes(slot)) return fail('slot-not-allowed');
  const grade = read.values.get('grade');
  if (typeof grade !== 'string'
    || !Object.prototype.hasOwnProperty.call(GRADE_OPTION_COUNT, grade)) {
    return fail('grade-not-allowed');
  }
  const itemLevel = read.values.get('itemLevel');
  if (!isSafeIntIn(itemLevel, MYTHIC_CRAFT.ITEM_LEVEL_MIN, MYTHIC_CRAFT.ITEM_LEVEL_MAX)) {
    return fail('item-level-range');
  }
  const optionsRead = readDenseArray(read.values.get('options'), 4);
  if (!optionsRead.ok) return optionsRead;
  const options = optionsRead.values;
  if (options.length !== GRADE_OPTION_COUNT[grade]) return fail('option-count-grade');
  const seen = new Set();
  const cleanOptions = [];
  for (const option of options) {
    const ov = validateOption(option, grade, classId);
    if (!ov.ok) return ov;
    if (seen.has(ov.optionId)) return fail('option-duplicate');
    seen.add(ov.optionId);
    cleanOptions.push(Object.freeze({
      optionId: ov.optionId, value: ov.value, locked: ov.locked,
    }));
  }
  const transcendStage = read.values.get('transcendStage');
  if (!isSafeIntIn(transcendStage, 0, MYTHIC_CRAFT.TRANSCEND_MAX)) {
    return fail('transcend-stage-range');
  }
  const craftAttempts = read.values.get('craftAttempts');
  const rerollCount = read.values.get('rerollCount');
  const transcendAttempts = read.values.get('transcendAttempts');
  for (const [key, v] of [
    ['craftAttempts', craftAttempts],
    ['rerollCount', rerollCount],
    ['transcendAttempts', transcendAttempts],
  ]) {
    if (!isSafeIntIn(v, 0, MYTHIC_CRAFT.ATTEMPT_MAX)) return fail(key + '-range');
  }
  // 불변식: 초월/재굴림은 mythic 전용이다.
  if (grade !== 'mythic' && (transcendStage !== 0 || rerollCount !== 0
    || transcendAttempts !== 0)) {
    return fail('non-mythic-progress');
  }
  return Object.freeze({
    ok: true,
    equipment: Object.freeze({
      uid,
      name: read.values.get('name'),
      classId,
      slot,
      grade,
      itemLevel,
      options: Object.freeze(cleanOptions),
      transcendStage,
      craftAttempts,
      rerollCount,
      transcendAttempts,
    }),
  });
}

// wallet: { gold, materials: { mythic_shard, star_core, reroll_cube,
//           transcend_stone, protection_charm } } — 재료 키 정확히 5개.
export function validateWallet(wallet) {
  const read = readExactObject(wallet, ['gold', 'materials'], ['gold', 'materials']);
  if (!read.ok) return read;
  const gold = read.values.get('gold');
  if (!isSafeIntIn(gold, 0, MYTHIC_CRAFT.GOLD_MAX)) return fail('gold-range');
  const matRead = readExactObject(
    read.values.get('materials'), MATERIAL_IDS, MATERIAL_IDS,
  );
  if (!matRead.ok) return matRead;
  const materials = {};
  for (const id of MATERIAL_IDS) {
    const count = matRead.values.get(id);
    if (!isSafeIntIn(count, 0, MYTHIC_CRAFT.MATERIAL_MAX)) {
      return fail('material-range:' + id);
    }
    materials[id] = count;
  }
  return Object.freeze({
    ok: true,
    wallet: Object.freeze({ gold, materials: Object.freeze(materials) }),
  });
}

// ── 비용 규칙 (get/list) ───────────────────────────────────────────────────

function materialCostList(pairs) {
  return Object.freeze(
    pairs
      .filter(([, count]) => count > 0)
      .map(([materialId, count]) => Object.freeze({ materialId, count })),
  );
}

export function getCraftRecipe(grade, itemLevel) {
  if (typeof grade !== 'string'
    || !Object.prototype.hasOwnProperty.call(CRAFT_RULES, grade)) {
    return fail('craft-grade-not-allowed');
  }
  if (!isSafeIntIn(itemLevel, MYTHIC_CRAFT.ITEM_LEVEL_MIN, MYTHIC_CRAFT.ITEM_LEVEL_MAX)) {
    return fail('item-level-range');
  }
  const rule = CRAFT_RULES[grade];
  const costGold = rule.goldFactor * itemLevel * itemLevel;
  if (!Number.isSafeInteger(costGold)) return fail('cost-overflow');
  return Object.freeze({
    ok: true,
    fromGrade: grade,
    toGrade: 'mythic',
    itemLevel,
    successPct: rule.successPct,
    costGold,
    materialCost: materialCostList([
      ['mythic_shard', rule.mythicShard + Math.floor(itemLevel / 25) * 2],
      ['star_core', rule.starCore],
    ]),
  });
}

// 재굴림 비용: rerollCount 와 lockedCount 각각에 단조 증가.
export function getRerollCost(itemLevel, rerollCount, lockedCount) {
  if (!isSafeIntIn(itemLevel, MYTHIC_CRAFT.ITEM_LEVEL_MIN, MYTHIC_CRAFT.ITEM_LEVEL_MAX)) {
    return fail('item-level-range');
  }
  if (!isSafeIntIn(rerollCount, 0, MYTHIC_CRAFT.ATTEMPT_MAX)) {
    return fail('reroll-count-range');
  }
  if (!isSafeIntIn(lockedCount, 0, 4)) return fail('locked-count-range');
  const base = 10000 + itemLevel * 500;
  // 정수 연산: base × (100 + 25×횟수) × (100 + 50×잠금) / 10000 올림.
  const numerator = base * (100 + 25 * rerollCount) * (100 + 50 * lockedCount);
  if (!Number.isSafeInteger(numerator)) return fail('cost-overflow');
  const costGold = Math.ceil(numerator / 10000);
  if (!Number.isSafeInteger(costGold) || costGold < 1) return fail('cost-overflow');
  return Object.freeze({
    ok: true,
    itemLevel,
    rerollCount,
    lockedCount,
    costGold,
    materialCost: materialCostList([['reroll_cube', 1 + lockedCount]]),
  });
}

// 현재 단계 stage 에서 다음 단계로 가는 규칙.
export function getTranscendRule(stage) {
  if (!isSafeIntIn(stage, 0, MYTHIC_CRAFT.TRANSCEND_MAX)) {
    return fail('transcend-stage-range');
  }
  if (stage === MYTHIC_CRAFT.TRANSCEND_MAX) {
    return Object.freeze({
      ok: true, stage, atMax: true, targetStage: null, successPct: null,
      costGold: 0, materialCost: Object.freeze([]),
      dropOnFailure: false, protectionAllowed: false,
    });
  }
  const targetStage = stage + 1;
  const costGold = 50000 * targetStage * targetStage;
  if (!Number.isSafeInteger(costGold)) return fail('cost-overflow');
  const dropOnFailure = stage >= TRANSCEND_DROP_FROM_STAGE;
  return Object.freeze({
    ok: true,
    stage,
    atMax: false,
    targetStage,
    successPct: TRANSCEND_SUCCESS_PCT[stage],
    costGold,
    materialCost: materialCostList([
      ['transcend_stone', targetStage],
      ['star_core', targetStage >= 6 ? targetStage - 5 : 0],
    ]),
    dropOnFailure,
    failureStage: dropOnFailure ? stage - 1 : stage,
    protectionAllowed: dropOnFailure,
  });
}

export function listTranscendRules() {
  const rules = [];
  for (let s = 0; s <= MYTHIC_CRAFT.TRANSCEND_MAX; s += 1) rules.push(getTranscendRule(s));
  return Object.freeze(rules);
}

// ── 영수증/장부 ────────────────────────────────────────────────────────────

const ACTIONS = Object.freeze(['craft', 'reroll', 'transcend']);

export function receiptIdFor(action, uid, seq) {
  if (typeof action !== 'string' || !ACTIONS.includes(action)) {
    return fail('action-not-allowed');
  }
  if (typeof uid !== 'string' || !UID_RE.test(uid)) return fail('uid-format');
  if (!isSafeIntIn(seq, 1, MYTHIC_CRAFT.ATTEMPT_MAX + 1)) return fail('seq-range');
  return Object.freeze({
    ok: true,
    receiptId: MYTHIC_CRAFT.RECEIPT_PREFIX + action + ':' + uid + ':' + seq,
  });
}

// 장부 스캔. 길이 1000 선검사 후 우리 영수증만 엄격 검증, 타 장부는 무시.
// 우리 영수증 중복(같은 ID 2회)은 변조로 거부한다.
function scanLedger(ledger, expectedReceiptId) {
  if (!Array.isArray(ledger)) return fail('ledger-not-array');
  const lenDesc = Object.getOwnPropertyDescriptor(ledger, 'length');
  if (!lenDesc || !('value' in lenDesc) || !Number.isSafeInteger(lenDesc.value)) {
    return fail('ledger-bad-length');
  }
  if (lenDesc.value > MYTHIC_CRAFT.LEDGER_MAX) return fail('ledger-too-long');
  const read = readDenseArray(ledger, MYTHIC_CRAFT.LEDGER_MAX);
  if (!read.ok) return read;
  let claimed = false;
  const seen = new Set();
  for (const entry of read.values) {
    if (!isPlainObject(entry)) return fail('ledger-entry-not-object');
    const descriptors = Object.getOwnPropertyDescriptors(entry);
    const idDesc = descriptors.receiptId;
    if (!idDesc) return fail('ledger-entry-missing-receipt-id');
    if (!('value' in idDesc)) return fail('ledger-entry-accessor');
    if (!idDesc.enumerable) return fail('ledger-entry-non-enumerable');
    const receiptId = idDesc.value;
    if (typeof receiptId !== 'string') return fail('ledger-receipt-id-not-string');
    if (!receiptId.startsWith(MYTHIC_CRAFT.RECEIPT_PREFIX)) continue;
    const entryRead = readExactObject(
      entry,
      ['receiptId', 'uid', 'action', 'seq'],
      ['receiptId', 'uid', 'action', 'seq'],
    );
    if (!entryRead.ok) return entryRead;
    const canonical = receiptIdFor(
      entryRead.values.get('action'),
      entryRead.values.get('uid'),
      entryRead.values.get('seq'),
    );
    if (!canonical.ok || canonical.receiptId !== receiptId) {
      return fail('ledger-receipt-mismatch');
    }
    if (seen.has(receiptId)) return fail('ledger-receipt-duplicate');
    seen.add(receiptId);
    if (receiptId === expectedReceiptId) claimed = true;
  }
  return { ok: true, claimed };
}

// ── rng / 비용 차감 공통 ───────────────────────────────────────────────────

// rng 한 번 뽑기. 무효면 null (호출자가 비용 0 으로 전체 거부).
function draw(rng) {
  let v;
  try {
    v = rng();
  } catch {
    return null;
  }
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v >= 1) return null;
  return v;
}

// 성공률 pct 판정: roll*100 < pct. 무효 rng 면 null.
function rollSuccess(rng, successPct) {
  const v = draw(rng);
  if (v === null) return null;
  return v * 100 < successPct;
}

function pickValue(rng, min, max) {
  const v = draw(rng);
  if (v === null) return null;
  return min + Math.floor(v * (max - min + 1));
}

// 비용 차감 가능 여부와 차감 후 지갑. 부족하면 null.
function deduct(wallet, costGold, materialCost) {
  if (wallet.gold < costGold) return null;
  const materials = { ...wallet.materials };
  for (const { materialId, count } of materialCost) {
    if (materials[materialId] < count) return null;
    materials[materialId] -= count;
  }
  const nextWallet = Object.freeze({
    gold: wallet.gold - costGold,
    materials: Object.freeze(materials),
  });
  // 안전정수 선검사(차감 결과 재확인).
  if (!Number.isSafeInteger(nextWallet.gold) || nextWallet.gold < 0) return null;
  for (const id of MATERIAL_IDS) {
    if (!Number.isSafeInteger(materials[id]) || materials[id] < 0) return null;
  }
  return nextWallet;
}

function atomicSaveSpec(receipt) {
  return Object.freeze({
    mode: 'all-or-nothing',
    writes: Object.freeze(['deduct-cost', 'replace-equipment', 'append-receipt']),
    onFailure: 'rollback-all',
    receiptId: receipt.receiptId,
  });
}

function alreadyAppliedResult(action, equipment, wallet, receiptId) {
  return Object.freeze({
    ok: true,
    action,
    alreadyApplied: true,
    success: null,
    costGold: 0,
    materialCost: Object.freeze([]),
    grant: null,
    receipt: null,
    receiptId,
    nextWallet: wallet,
    nextEquipment: equipment,
    atomicSave: Object.freeze({
      mode: 'all-or-nothing',
      writes: Object.freeze([]),
      onFailure: 'rollback-all',
      receiptId,
    }),
  });
}

// plan 공통 앞단: 입력 읽기 → 장비/지갑 검증 → 영수증 파생 → 장부 스캔.
// 반환 { ok, equipment, wallet, rng, seq, receiptId, claimed } 또는 planFail.
function preparePlan(input, extraKeys) {
  const keys = ['equipment', 'wallet', 'ledger', 'rng', ...extraKeys];
  const read = readExactObject(input, keys, keys);
  if (!read.ok) return planFail(read.error);
  const ev = validateEquipment(read.values.get('equipment'));
  if (!ev.ok) return planFail('equipment:' + ev.error);
  const wv = validateWallet(read.values.get('wallet'));
  if (!wv.ok) return planFail('wallet:' + wv.error);
  return {
    ok: true,
    read,
    equipment: ev.equipment,
    wallet: wv.wallet,
    rng: read.values.get('rng'),
    ledger: read.values.get('ledger'),
  };
}

function scanFor(prep, action, seq) {
  const receipt = receiptIdFor(action, prep.equipment.uid, seq);
  if (!receipt.ok) return planFail(receipt.error);
  const scan = scanLedger(prep.ledger, receipt.receiptId);
  if (!scan.ok) return planFail(scan.error);
  return { ok: true, receiptId: receipt.receiptId, claimed: scan.claimed };
}

function finishPlan(prep, action, seq, receiptId, costGold, materialCost, nextEquipment, extra) {
  const nextWallet = deduct(prep.wallet, costGold, materialCost);
  if (nextWallet === null) return planFail('insufficient-funds');
  const receipt = Object.freeze({
    receiptId, uid: prep.equipment.uid, action, seq,
  });
  return Object.freeze({
    ok: true,
    action,
    alreadyApplied: false,
    costGold,
    materialCost,
    grant: null,
    receipt,
    receiptId,
    nextWallet,
    nextEquipment: Object.freeze({
      ...nextEquipment,
      options: Object.freeze(nextEquipment.options.map((o) => Object.freeze({ ...o }))),
    }),
    atomicSave: atomicSaveSpec(receipt),
    ...extra,
  });
}

// ── 제련 계획 ──────────────────────────────────────────────────────────────

// input: { equipment, wallet, ledger, rng }
// rng 소비 순서: 성공 판정 1회 → 성공 시 신규 옵션 선택 1회, 값 1회.
export function planCraft(input) {
  const prep = preparePlan(input, []);
  if (!prep.ok) return prep;
  const eq = prep.equipment;
  const seq = eq.craftAttempts + 1;
  const scanned = scanFor(prep, 'craft', seq);
  if (!scanned.ok) return scanned;
  if (scanned.claimed) {
    return alreadyAppliedResult('craft', eq, prep.wallet, scanned.receiptId);
  }
  if (eq.grade === 'mythic') return planFail('already-mythic');
  const recipe = getCraftRecipe(eq.grade, eq.itemLevel);
  if (!recipe.ok) return planFail(recipe.error);
  // 비용 선검사: rng 를 뽑기 전에 잔액 부족을 확정한다(뽑은 뒤 실패 방지).
  if (deduct(prep.wallet, recipe.costGold, recipe.materialCost) === null) {
    return planFail('insufficient-funds');
  }
  if (typeof prep.rng !== 'function') return planFail('rng-not-function');
  const success = rollSuccess(prep.rng, recipe.successPct);
  if (success === null) return planFail('rng-invalid');
  let nextOptions = eq.options;
  let grantedOption = null;
  if (success) {
    const existing = new Set(eq.options.map((o) => o.optionId));
    const candidates = OPTION_POOL.filter(
      (o) => o.classes.includes(eq.classId) && !existing.has(o.id),
    );
    if (candidates.length === 0) return planFail('option-pool-exhausted');
    const pickRoll = draw(prep.rng);
    if (pickRoll === null) return planFail('rng-invalid');
    const def = candidates[Math.floor(pickRoll * candidates.length)];
    const [min, max] = def.ranges.mythic;
    const value = pickValue(prep.rng, min, max);
    if (value === null) return planFail('rng-invalid');
    grantedOption = Object.freeze({ optionId: def.id, value, locked: false });
    // 기존 옵션은 신화 범위로 승격되지 않는다(값 유지). 단, 기존 값이
    // 신화 최소 미만일 수 있어 검증 규칙과 충돌하므로, 승격 시 각 기존
    // 옵션 값을 신화 최소값으로 끌어올린다(결정론, rng 소비 없음).
    nextOptions = eq.options.map((o) => {
      const d = optionById(o.optionId);
      const mythicMin = d.ranges.mythic[0];
      return { optionId: o.optionId, value: Math.max(o.value, mythicMin), locked: o.locked };
    });
    nextOptions = [...nextOptions, grantedOption];
  }
  const nextEquipment = {
    ...eq,
    grade: success ? 'mythic' : eq.grade,
    options: nextOptions,
    craftAttempts: seq,
  };
  const check = validateEquipment(nextEquipment);
  if (!check.ok) return planFail('next-equipment:' + check.error);
  return finishPlan(
    prep, 'craft', seq, scanned.receiptId,
    recipe.costGold, recipe.materialCost, check.equipment,
    Object.freeze({ success, successPct: recipe.successPct, grantedOption }),
  );
}

// ── 재굴림 계획 ────────────────────────────────────────────────────────────

// input: { equipment, wallet, ledger, rng } — mythic 전용.
// rng 소비 순서: 비잠금 슬롯 순서대로 (옵션 선택 1회, 값 1회) 반복.
export function planReroll(input) {
  const prep = preparePlan(input, []);
  if (!prep.ok) return prep;
  const eq = prep.equipment;
  const seq = eq.rerollCount + 1;
  const scanned = scanFor(prep, 'reroll', seq);
  if (!scanned.ok) return scanned;
  if (scanned.claimed) {
    return alreadyAppliedResult('reroll', eq, prep.wallet, scanned.receiptId);
  }
  if (eq.grade !== 'mythic') return planFail('reroll-requires-mythic');
  const locked = eq.options.filter((o) => o.locked);
  const unlockedCount = eq.options.length - locked.length;
  if (unlockedCount === 0) return planFail('all-options-locked');
  const cost = getRerollCost(eq.itemLevel, eq.rerollCount, locked.length);
  if (!cost.ok) return planFail(cost.error);
  if (deduct(prep.wallet, cost.costGold, cost.materialCost) === null) {
    return planFail('insufficient-funds');
  }
  if (typeof prep.rng !== 'function') return planFail('rng-not-function');
  const lockedIds = new Set(locked.map((o) => o.optionId));
  let candidates = OPTION_POOL.filter(
    (o) => o.classes.includes(eq.classId) && !lockedIds.has(o.id),
  );
  if (candidates.length < unlockedCount) return planFail('option-pool-exhausted');
  const nextOptions = [];
  for (const option of eq.options) {
    if (option.locked) {
      nextOptions.push({ ...option }); // 잠금 옵션 id·값 그대로 유지
      continue;
    }
    const pickRoll = draw(prep.rng);
    if (pickRoll === null) return planFail('rng-invalid');
    const idx = Math.floor(pickRoll * candidates.length);
    const def = candidates[idx];
    candidates = candidates.filter((_, i) => i !== idx); // 중복 없이
    const [min, max] = def.ranges.mythic;
    const value = pickValue(prep.rng, min, max);
    if (value === null) return planFail('rng-invalid');
    nextOptions.push({ optionId: def.id, value, locked: false });
  }
  const nextEquipment = { ...eq, options: nextOptions, rerollCount: seq };
  const check = validateEquipment(nextEquipment);
  if (!check.ok) return planFail('next-equipment:' + check.error);
  return finishPlan(
    prep, 'reroll', seq, scanned.receiptId,
    cost.costGold, cost.materialCost, check.equipment,
    Object.freeze({ success: true, lockedCount: locked.length }),
  );
}

// ── 초월 각성 계획 ─────────────────────────────────────────────────────────

// input: { equipment, wallet, ledger, rng, useProtection } — mythic 전용.
// rng 소비: 성공 판정 1회.
export function planTranscend(input) {
  const prep = preparePlan(input, ['useProtection']);
  if (!prep.ok) return prep;
  const useProtection = prep.read.values.get('useProtection');
  if (typeof useProtection !== 'boolean') return planFail('use-protection-not-boolean');
  const eq = prep.equipment;
  const seq = eq.transcendAttempts + 1;
  const scanned = scanFor(prep, 'transcend', seq);
  if (!scanned.ok) return scanned;
  if (scanned.claimed) {
    return alreadyAppliedResult('transcend', eq, prep.wallet, scanned.receiptId);
  }
  if (eq.grade !== 'mythic') return planFail('transcend-requires-mythic');
  const rule = getTranscendRule(eq.transcendStage);
  if (!rule.ok) return planFail(rule.error);
  if (rule.atMax) return planFail('transcend-at-max');
  if (useProtection && !rule.protectionAllowed) {
    return planFail('protection-not-needed');
  }
  const materialCost = useProtection
    ? materialCostList([
      ...rule.materialCost.map((m) => [m.materialId, m.count]),
      ['protection_charm', 1],
    ])
    : rule.materialCost;
  if (deduct(prep.wallet, rule.costGold, materialCost) === null) {
    return planFail('insufficient-funds');
  }
  if (typeof prep.rng !== 'function') return planFail('rng-not-function');
  const success = rollSuccess(prep.rng, rule.successPct);
  if (success === null) return planFail('rng-invalid');
  let nextStage;
  let dropped = false;
  if (success) {
    nextStage = rule.targetStage;
  } else if (rule.dropOnFailure && !useProtection) {
    nextStage = rule.failureStage;
    dropped = true;
  } else {
    nextStage = eq.transcendStage;
  }
  const nextEquipment = {
    ...eq, transcendStage: nextStage, transcendAttempts: seq,
  };
  const check = validateEquipment(nextEquipment);
  if (!check.ok) return planFail('next-equipment:' + check.error);
  return finishPlan(
    prep, 'transcend', seq, scanned.receiptId,
    rule.costGold, materialCost, check.equipment,
    Object.freeze({
      success,
      successPct: rule.successPct,
      fromStage: eq.transcendStage,
      toStage: nextStage,
      dropped,
      protectionUsed: useProtection,
    }),
  );
}
