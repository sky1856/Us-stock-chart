// equipment_affix_factory_v49.js — RRR1 다크뮤즈엔진 블록 공장: 장비 조합 생성기
// 배정: Us-stock-chart PR #1 댓글 7917898280 (초코 배정). 로컬 제작 전용.
// 베이스 모양: QQQ1~4 3D 방어구 모양 id + items_3d_weapons_pack2 무기 모양 id를
//   "카탈로그 데이터"로 내장한다. 이 모듈은 해당 모양의 실존/렌더 가능 여부를
//   단정하지 않는다(existenceAsserted:false). id 목록의 정합성만 검증한다.
// 순수 로직: DOM 없음, import 0, 무작위 난수 금지(시드 결정론 해시/RNG만 사용).
// 모든 공개 함수는 fail-closed: 실패 시 { ok:false, reason } 반환(throw 없음).
// 입력은 descriptor 스냅샷으로 검증한다: throwing getter 미실행, sparse 배열·
//   심볼/비열거 키·프로토타입 키·순환·거대/비유한 수치 거부.

function deepFreeze(v) {
  if (v !== null && typeof v === 'object' && !Object.isFrozen(v)) {
    for (const k of Object.keys(v)) deepFreeze(v[k]);
    Object.freeze(v);
  }
  return v;
}
const fail = (reason) => deepFreeze({ ok: false, reason });

export const BLOCK_META = deepFreeze({
  id: 'RRR1',
  version: 'v49',
  kind: 'equipment-affix-factory',
  deps: [], // import 0. 카탈로그 교체는 createEquipmentAffixFactory(deps) 주입으로만.
});

export const LIMITS_V49 = deepFreeze({
  maxDepth: 8,
  maxNodes: 512,
  maxStringLength: 512,
  maxArrayLength: 256,
  maxAbsNumber: 1e9, // 거대 수치 거부 상한
  maxItemLevel: 100,
  maxSerializedBytes: 2048, // 저장 상한 가드(장비 1건 JSON UTF-8 바이트)
  probabilityTotalBp: 10000, // 확률 합 100% = 10000bp
});

// 등급: 일반~신화. affixCount=총 옵션 수, prefixMax/suffixMax=슬롯 상한,
// totalPowerCapBp=옵션 수치(bp) 합산 밸런스 캡, priceMultiplierBp=가격 배율.
export const GRADES_V49 = deepFreeze([
  { id: 'common', labelKo: '일반', rank: 1, affixCount: 0, prefixMax: 0, suffixMax: 0, totalPowerCapBp: 0, priceMultiplierBp: 10000 },
  { id: 'uncommon', labelKo: '고급', rank: 2, affixCount: 1, prefixMax: 1, suffixMax: 1, totalPowerCapBp: 600, priceMultiplierBp: 16000 },
  { id: 'rare', labelKo: '희귀', rank: 3, affixCount: 2, prefixMax: 1, suffixMax: 1, totalPowerCapBp: 1400, priceMultiplierBp: 26000 },
  { id: 'epic', labelKo: '영웅', rank: 4, affixCount: 3, prefixMax: 2, suffixMax: 2, totalPowerCapBp: 2400, priceMultiplierBp: 45000 },
  { id: 'legendary', labelKo: '전설', rank: 5, affixCount: 4, prefixMax: 2, suffixMax: 2, totalPowerCapBp: 3600, priceMultiplierBp: 80000 },
  { id: 'mythic', labelKo: '신화', rank: 6, affixCount: 5, prefixMax: 3, suffixMax: 3, totalPowerCapBp: 5200, priceMultiplierBp: 150000 },
]);

// 기본 등급 확률(bp, 합 10000=100%): 일반55 고급25 희귀12 영웅6 전설1.8 신화0.2
export const GRADE_WEIGHTS_BP_V49 = deepFreeze([
  { grade: 'common', weightBp: 5500 },
  { grade: 'uncommon', weightBp: 2500 },
  { grade: 'rare', weightBp: 1200 },
  { grade: 'epic', weightBp: 600 },
  { grade: 'legendary', weightBp: 180 },
  { grade: 'mythic', weightBp: 20 },
]);

// 접두/접미 옵션 6종. capBpByGrade: 등급별 수치 상한(bp, 100bp=1%).
// minRatioBp: 굴림 하한 = 캡의 40%(결정론 굴림은 [하한, 캡] 구간).
export const AFFIXES_V49 = deepFreeze([
  { id: 'crit', labelKo: '치명', slot: 'prefix', unit: 'percent_bp', weightBp: 2000,
    capBpByGrade: { common: 0, uncommon: 300, rare: 500, epic: 800, legendary: 1100, mythic: 1500 } },
  { id: 'fire', labelKo: '화염', slot: 'prefix', unit: 'percent_bp', weightBp: 1700,
    capBpByGrade: { common: 0, uncommon: 400, rare: 700, epic: 1000, legendary: 1400, mythic: 1900 } },
  { id: 'holy_light', labelKo: '성광', slot: 'prefix', unit: 'percent_bp', weightBp: 1300,
    capBpByGrade: { common: 0, uncommon: 350, rare: 600, epic: 900, legendary: 1250, mythic: 1700 } },
  { id: 'lifesteal', labelKo: '흡혈', slot: 'suffix', unit: 'percent_bp', weightBp: 1500,
    capBpByGrade: { common: 0, uncommon: 200, rare: 350, epic: 500, legendary: 650, mythic: 800 } },
  { id: 'attack_speed', labelKo: '공속', slot: 'suffix', unit: 'percent_bp', weightBp: 2000,
    capBpByGrade: { common: 0, uncommon: 400, rare: 700, epic: 1000, legendary: 1400, mythic: 2000 } },
  { id: 'resistance', labelKo: '저항', slot: 'suffix', unit: 'percent_bp', weightBp: 1500,
    capBpByGrade: { common: 0, uncommon: 500, rare: 800, epic: 1100, legendary: 1500, mythic: 2000 } },
]); // weightBp 합 = 10000 (100%)

// 베이스 모양 카탈로그(데이터 전용, 실존 단정 금지).
// source: QQQ1 투구 / QQQ2 갑옷 / QQQ3 방패 / QQQ4 장갑·장화 /
//         items_3d_weapons_pack2 무기. baseSilverText: 은화 기준가(십진 문자열).
const shape = (id, labelKo, category, slot, source, baseSilverText) =>
  ({ id, labelKo, category, slot, source, baseSilverText, existenceAsserted: false });
export const BASE_SHAPES_V49 = deepFreeze([
  shape('leather_hood', '가죽 두건', 'armor', 'head', 'QQQ1', '42.5'),
  shape('iron_pot_helm', '철제 냄비투구', 'armor', 'head', 'QQQ1', '68.25'),
  shape('viking_horn_helm', '바이킹 뿔투구', 'armor', 'head', 'QQQ1', '96.75'),
  shape('sanctuary_visor_helm', '성소 바이저 헬름', 'armor', 'head', 'QQQ1', '148.5'),
  shape('rune_circlet', '룬 서클릿', 'armor', 'head', 'QQQ1', '121.375'),
  shape('legendary_crown', '전설 왕관', 'armor', 'head', 'QQQ1', '287.20896'),
  shape('traveler_cloth', '여행자 천옷', 'armor', 'chest', 'QQQ2', '55.5'),
  shape('leather_vest', '가죽 조끼', 'armor', 'chest', 'QQQ2', '82.75'),
  shape('chainmail', '사슬 갑옷', 'armor', 'chest', 'QQQ2', '134.5'),
  shape('arden_plate', '아르덴 판금', 'armor', 'chest', 'QQQ2', '198.25'),
  shape('rune_light', '룬 경갑', 'armor', 'chest', 'QQQ2', '176.625'),
  shape('sanctuary_gold', '성소 황금 흉갑', 'armor', 'chest', 'QQQ2', '264.5'),
  shape('round_wooden', '원형 나무방패', 'armor', 'offhand', 'QQQ3', '38.25'),
  shape('iron_rim_buckler', '철테 버클러', 'armor', 'offhand', 'QQQ3', '74.5'),
  shape('infantry_tower', '보병 타워실드', 'armor', 'offhand', 'QQQ3', '118.75'),
  shape('sanctuary_kite', '성소 카이트 실드', 'armor', 'offhand', 'QQQ3', '162.5'),
  shape('spiked_rune', '가시 룬 방패', 'armor', 'offhand', 'QQQ3', '149.375'),
  shape('immortal_aegis', '불멸의 아이기스', 'armor', 'offhand', 'QQQ3', '301.75'),
  shape('gloves_cloth', '천 장갑', 'armor', 'hands', 'QQQ4', '24.5'),
  shape('gloves_leather', '가죽 장갑', 'armor', 'hands', 'QQQ4', '41.25'),
  shape('gloves_steel_gauntlet', '강철 건틀릿', 'armor', 'hands', 'QQQ4', '88.5'),
  shape('gloves_rune_gauntlet', '전설 룬 건틀릿', 'armor', 'hands', 'QQQ4', '156.75'),
  shape('boots_cloth', '천 장화', 'armor', 'feet', 'QQQ4', '27.75'),
  shape('boots_leather', '가죽 장화', 'armor', 'feet', 'QQQ4', '46.5'),
  shape('boots_steel_greaves', '강철 그리브', 'armor', 'feet', 'QQQ4', '94.25'),
  shape('boots_rune_greaves', '전설 룬 그리브', 'armor', 'feet', 'QQQ4', '168.5'),
  shape('hellfire_axe', '지옥불 도끼', 'weapon', 'mainhand', 'items_3d_weapons_pack2', '215.5'),
  shape('frost_scythe', '서리 낫', 'weapon', 'mainhand', 'items_3d_weapons_pack2', '203.25'),
  shape('holy_light_mace', '성광 철퇴', 'weapon', 'mainhand', 'items_3d_weapons_pack2', '189.75'),
  shape('dark_crossbow', '암흑 석궁', 'weapon', 'mainhand', 'items_3d_weapons_pack2', '197.5'),
  shape('lightning_staff', '번개 지팡이', 'weapon', 'mainhand', 'items_3d_weapons_pack2', '224.625'),
  shape('blood_pact_twin_swords', '혈맹 쌍검', 'weapon', 'mainhand', 'items_3d_weapons_pack2', '238.75'),
]);

// ---------- descriptor 스냅샷 (getter 미실행) ----------
const PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
function snapshot(raw, path, depth, state) {
  state.nodes += 1;
  if (state.nodes > LIMITS_V49.maxNodes) return fail(`${path}:too-many-nodes`);
  if (depth > LIMITS_V49.maxDepth) return fail(`${path}:too-deep`);
  if (raw === null) return { ok: true, value: null };
  const t = typeof raw;
  if (t === 'string') {
    if (raw.length > LIMITS_V49.maxStringLength) return fail(`${path}:string-too-long`);
    return { ok: true, value: raw };
  }
  if (t === 'number') {
    if (!Number.isFinite(raw)) return fail(`${path}:non-finite-number`);
    if (Math.abs(raw) > LIMITS_V49.maxAbsNumber) return fail(`${path}:huge-number`);
    return { ok: true, value: raw === 0 ? 0 : raw }; // -0 정규화
  }
  if (t === 'boolean') return { ok: true, value: raw };
  if (t !== 'object') return fail(`${path}:unsupported-type:${t}`); // undefined/function/symbol/bigint
  if (state.seen.has(raw)) return fail(`${path}:cycle`);
  state.seen.add(raw);
  try {
    if (Array.isArray(raw)) {
      if (raw.length > LIMITS_V49.maxArrayLength) return fail(`${path}:array-too-long`);
      const descs = Object.getOwnPropertyDescriptors(raw);
      for (const k of Reflect.ownKeys(descs)) {
        if (typeof k === 'symbol') return fail(`${path}:symbol-key`);
        if (k !== 'length' && !/^(0|[1-9]\d*)$/.test(k)) return fail(`${path}:array-extra-key:${k}`);
      }
      const out = [];
      for (let i = 0; i < raw.length; i += 1) {
        const d = descs[String(i)];
        if (!d) return fail(`${path}:sparse-array:${i}`);
        if ('get' in d || 'set' in d) return fail(`${path}:accessor:${i}`);
        if (!d.enumerable) return fail(`${path}:non-enumerable:${i}`);
        const s = snapshot(d.value, `${path}[${i}]`, depth + 1, state);
        if (!s.ok) return s;
        out.push(s.value);
      }
      return { ok: true, value: out };
    }
    const proto = Object.getPrototypeOf(raw);
    if (proto !== Object.prototype && proto !== null) return fail(`${path}:non-plain-object`);
    const descs = Object.getOwnPropertyDescriptors(raw);
    const out = {};
    for (const k of Reflect.ownKeys(descs)) {
      if (typeof k === 'symbol') return fail(`${path}:symbol-key`);
      if (PROTO_KEYS.has(k)) return fail(`${path}:prototype-key:${k}`);
      const d = descs[k];
      if ('get' in d || 'set' in d) return fail(`${path}:accessor:${k}`);
      if (!d.enumerable) return fail(`${path}:non-enumerable:${k}`);
      const s = snapshot(d.value, `${path}.${k}`, depth + 1, state);
      if (!s.ok) return s;
      out[k] = s.value;
    }
    return { ok: true, value: out };
  } finally {
    state.seen.delete(raw);
  }
}
function snap(raw, path) {
  if (raw === undefined) return fail(`${path}:undefined`);
  return snapshot(raw, path, 0, { nodes: 0, seen: new Set() });
}
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
function strictKeys(obj, allowed, path) {
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) return fail(`${path}:unknown-key:${k}`);
  return { ok: true };
}
const ID_RE = /^[a-z][a-z0-9_]{0,63}$/;
const isInt = (v) => Number.isInteger(v);

// ---------- 결정론 해시/RNG (xmur3 + mulberry32) ----------
function hashSeedString(str) {
  let h1 = 1779033703; let h2 = 3144134277; let h3 = 1013904242; let h4 = 2773480762;
  for (let i = 0; i < str.length; i += 1) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  return (h1 ^ h2 ^ h3 ^ h4) >>> 0;
}
function makeRng(seedText) {
  let a = hashSeedString(seedText) || 0x9e3779b9;
  return function nextUint32() { // mulberry32
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}
// [0, bound) 결정론 정수 (모듈로 편향 제거용 거부 샘플링)
function nextBelow(next, bound) {
  const limit = Math.floor(4294967296 / bound) * bound;
  let x = next();
  while (x >= limit) x = next();
  return x % bound;
}

// ---------- 십진 은화 가격 (정밀도 보존) ----------
// 십진 문자열을 BigInt 분자/10^k 로 파싱하고, 배율은 bp 정수 연산만 사용한다.
// 결과는 exactText(손실 없는 십진 문자열) + displaySilver(표시용 정수, 분리)로 반환.
const DECIMAL_RE = /^(0|[1-9]\d{0,9})(\.\d{1,10})?$/;
function parseDecimal(text) {
  if (typeof text !== 'string' || !DECIMAL_RE.test(text)) return null;
  const [intPart, fracPart = ''] = text.split('.');
  return { num: BigInt(intPart + fracPart), scale: fracPart.length };
}
function decimalText(num, scale) { // num / 10^scale, 말단 0 제거(값 손실 없음)
  let digits = num.toString();
  if (scale === 0) return digits;
  digits = digits.padStart(scale + 1, '0');
  const intPart = digits.slice(0, digits.length - scale);
  const fracPart = digits.slice(digits.length - scale).replace(/0+$/, '');
  return fracPart ? `${intPart}.${fracPart}` : intPart;
}
export function computeSilverPriceV49(raw) {
  const s = snap(raw, 'price');
  if (!s.ok) return s;
  const v = s.value;
  if (!isObj(v)) return fail('price:not-object');
  const k = strictKeys(v, ['baseSilverText', 'gradeMultiplierBp', 'affixPowerBp', 'itemLevel'], 'price');
  if (!k.ok) return k;
  const base = parseDecimal(v.baseSilverText);
  if (!base) return fail('price:baseSilverText-invalid-decimal');
  const mult = v.gradeMultiplierBp === undefined ? 10000 : v.gradeMultiplierBp;
  const power = v.affixPowerBp === undefined ? 0 : v.affixPowerBp;
  const level = v.itemLevel === undefined ? 1 : v.itemLevel;
  if (!isInt(mult) || mult < 0 || mult > 10000000) return fail('price:gradeMultiplierBp-out-of-range');
  if (!isInt(power) || power < 0 || power > 100000) return fail('price:affixPowerBp-out-of-range');
  if (!isInt(level) || level < 1 || level > LIMITS_V49.maxItemLevel) return fail('price:itemLevel-out-of-range');
  // price = base * (mult/10000) * (1 + power/20000) * (1 + (level-1)/50)
  //       = base * mult * (20000+power) * (49+level) / (10000*20000*50)
  const num = base.num * BigInt(mult) * BigInt(20000 + power) * BigInt(49 + level);
  const den = 10000n * 20000n * 50n; // = 10^10
  const exactText = decimalText(num, base.scale + 10);
  const displaySilver = Number(num / (den * 10n ** BigInt(base.scale))); // 표시용 정수(내림), exact와 분리
  if (!Number.isSafeInteger(displaySilver)) return fail('price:display-overflow');
  return deepFreeze({
    ok: true,
    price: {
      currency: 'silver',
      exactText, // 소수 정밀도 보존본 (예: 287.20896 손실 금지)
      exactNumber: Number(exactText),
      displaySilver, // 표시는 정수 분리
      baseSilverText: v.baseSilverText,
      gradeMultiplierBp: mult,
      affixPowerBp: power,
      itemLevel: level,
    },
  });
}

// ---------- 테이블 검증 (중복 id·캡·확률 합) ----------
function validateGrades(grades) {
  if (!Array.isArray(grades) || grades.length !== 6) return fail('grades:must-have-6');
  const ids = new Set();
  let prevCap = -1;
  for (let i = 0; i < grades.length; i += 1) {
    const g = grades[i];
    if (!isObj(g)) return fail(`grades[${i}]:not-object`);
    if (typeof g.id !== 'string' || !ID_RE.test(g.id)) return fail(`grades[${i}]:id-invalid`);
    if (ids.has(g.id)) return fail(`grades:duplicate-id:${g.id}`);
    ids.add(g.id);
    if (g.rank !== i + 1) return fail(`grades[${i}]:rank-mismatch`);
    if (!isInt(g.affixCount) || g.affixCount < 0 || g.affixCount > 6) return fail(`grades[${i}]:affixCount-out-of-range`);
    if (!isInt(g.prefixMax) || g.prefixMax < 0 || g.prefixMax > 3) return fail(`grades[${i}]:prefixMax-out-of-range`);
    if (!isInt(g.suffixMax) || g.suffixMax < 0 || g.suffixMax > 3) return fail(`grades[${i}]:suffixMax-out-of-range`);
    if (g.affixCount > g.prefixMax + g.suffixMax) return fail(`grades[${i}]:affixCount-exceeds-slot-max`);
    if (!isInt(g.totalPowerCapBp) || g.totalPowerCapBp < 0 || g.totalPowerCapBp > 100000) return fail(`grades[${i}]:totalPowerCapBp-out-of-range`);
    if (g.totalPowerCapBp < prevCap) return fail(`grades[${i}]:cap-not-monotonic`);
    prevCap = g.totalPowerCapBp;
    if (!isInt(g.priceMultiplierBp) || g.priceMultiplierBp <= 0 || g.priceMultiplierBp > 10000000) return fail(`grades[${i}]:priceMultiplierBp-out-of-range`);
  }
  return { ok: true, ids };
}
function validateAffixes(affixes, gradeIds) {
  if (!Array.isArray(affixes) || affixes.length === 0 || affixes.length > 32) return fail('affixes:invalid-length');
  const ids = new Set();
  let weightSum = 0;
  for (let i = 0; i < affixes.length; i += 1) {
    const a = affixes[i];
    if (!isObj(a)) return fail(`affixes[${i}]:not-object`);
    if (typeof a.id !== 'string' || !ID_RE.test(a.id)) return fail(`affixes[${i}]:id-invalid`);
    if (ids.has(a.id)) return fail(`affixes:duplicate-id:${a.id}`);
    ids.add(a.id);
    if (a.slot !== 'prefix' && a.slot !== 'suffix') return fail(`affixes[${i}]:slot-invalid`);
    if (!isInt(a.weightBp) || a.weightBp <= 0 || a.weightBp > 10000) return fail(`affixes[${i}]:weightBp-out-of-range`);
    weightSum += a.weightBp;
    if (!isObj(a.capBpByGrade)) return fail(`affixes[${i}]:capBpByGrade-not-object`);
    for (const gid of gradeIds) {
      const cap = a.capBpByGrade[gid];
      if (!isInt(cap) || cap < 0 || cap > 10000) return fail(`affixes[${i}]:cap-out-of-range:${gid}`);
    }
    for (const gid of Object.keys(a.capBpByGrade)) if (!gradeIds.has(gid)) return fail(`affixes[${i}]:cap-unknown-grade:${gid}`);
  }
  if (weightSum !== LIMITS_V49.probabilityTotalBp) return fail(`affixes:weight-sum-not-100-percent:${weightSum}`);
  return { ok: true, ids };
}
function validateShapes(shapes) {
  if (!Array.isArray(shapes) || shapes.length === 0 || shapes.length > 128) return fail('baseShapes:invalid-length');
  const ids = new Set();
  for (let i = 0; i < shapes.length; i += 1) {
    const b = shapes[i];
    if (!isObj(b)) return fail(`baseShapes[${i}]:not-object`);
    if (typeof b.id !== 'string' || !ID_RE.test(b.id)) return fail(`baseShapes[${i}]:id-invalid`);
    if (ids.has(b.id)) return fail(`baseShapes:duplicate-id:${b.id}`);
    ids.add(b.id);
    if (b.category !== 'armor' && b.category !== 'weapon') return fail(`baseShapes[${i}]:category-invalid`);
    if (typeof b.slot !== 'string' || !ID_RE.test(b.slot)) return fail(`baseShapes[${i}]:slot-invalid`);
    if (!parseDecimal(b.baseSilverText)) return fail(`baseShapes[${i}]:baseSilverText-invalid-decimal`);
    if (b.existenceAsserted !== false) return fail(`baseShapes[${i}]:existence-must-not-be-asserted`);
  }
  return { ok: true, ids };
}
export function validateGradeWeightsV49(raw, gradeIdsRaw) {
  const s = snap(raw, 'gradeWeights');
  if (!s.ok) return s;
  const gradeIds = gradeIdsRaw || new Set(GRADES_V49.map((g) => g.id));
  return checkWeights(s.value, gradeIds, 'grade', 'gradeWeights');
}
function checkWeights(entries, validIds, idField, path) {
  if (!Array.isArray(entries) || entries.length === 0) return fail(`${path}:not-nonempty-array`);
  const seen = new Set();
  let sum = 0;
  for (let i = 0; i < entries.length; i += 1) {
    const e = entries[i];
    if (!isObj(e)) return fail(`${path}[${i}]:not-object`);
    const id = e[idField];
    if (typeof id !== 'string' || !validIds.has(id)) return fail(`${path}[${i}]:unknown-id:${String(id)}`);
    if (seen.has(id)) return fail(`${path}:duplicate-id:${id}`);
    seen.add(id);
    if (!isInt(e.weightBp) || e.weightBp < 0 || e.weightBp > 10000) return fail(`${path}[${i}]:weightBp-out-of-range`);
    sum += e.weightBp;
  }
  if (sum !== LIMITS_V49.probabilityTotalBp) return fail(`${path}:probability-sum-not-100-percent:${sum}`);
  return deepFreeze({ ok: true, totalBp: sum, count: entries.length });
}

function utf8Bytes(text) {
  let n = 0;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.codePointAt(i);
    if (c > 0xffff) i += 1;
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
  }
  return n;
}
export function serializedSizeGuardV49(raw, maxBytesRaw) {
  const maxBytes = maxBytesRaw === undefined ? LIMITS_V49.maxSerializedBytes : maxBytesRaw;
  if (!isInt(maxBytes) || maxBytes <= 0 || maxBytes > 1048576) return fail('serialized:maxBytes-out-of-range');
  const s = snap(raw, 'serialized');
  if (!s.ok) return s;
  const bytes = utf8Bytes(JSON.stringify(s.value));
  if (bytes > maxBytes) return fail(`serialized:size-exceeds-save-cap:${bytes}>${maxBytes}`);
  return deepFreeze({ ok: true, bytes, maxBytes });
}

// ---------- 팩토리 (deps 주입 가능, 기본은 내장 카탈로그) ----------
export function createEquipmentAffixFactoryV49(depsRaw) {
  let grades = GRADES_V49; let affixes = AFFIXES_V49; let shapes = BASE_SHAPES_V49;
  if (depsRaw !== undefined) {
    const s = snap(depsRaw, 'deps');
    if (!s.ok) return s;
    if (!isObj(s.value)) return fail('deps:not-object');
    const k = strictKeys(s.value, ['grades', 'affixes', 'baseShapes'], 'deps');
    if (!k.ok) return k;
    if (s.value.grades !== undefined) grades = s.value.grades;
    if (s.value.affixes !== undefined) affixes = s.value.affixes;
    if (s.value.baseShapes !== undefined) shapes = s.value.baseShapes;
  }
  const gv = validateGrades(grades); if (!gv.ok) return gv;
  const av = validateAffixes(affixes, gv.ids); if (!av.ok) return av;
  const sv = validateShapes(shapes); if (!sv.ok) return sv;
  // 슬롯별 옵션 수가 등급 affixCount를 채울 수 있는지(밸런스 실현 가능성)
  const prefixPool = affixes.filter((a) => a.slot === 'prefix');
  const suffixPool = affixes.filter((a) => a.slot === 'suffix');
  for (const g of grades) {
    if (g.affixCount > Math.min(g.prefixMax, prefixPool.length) + Math.min(g.suffixMax, suffixPool.length)) {
      return fail(`grades:${g.id}:affixCount-unfillable`);
    }
  }
  const gradeById = new Map(grades.map((g) => [g.id, g]));
  const affixById = new Map(affixes.map((a) => [a.id, a]));
  const shapeById = new Map(shapes.map((b) => [b.id, b]));

  function rollWeighted(next, entries, idField) { // entries weightBp 합 10000 전제
    let r = nextBelow(next, LIMITS_V49.probabilityTotalBp);
    for (const e of entries) {
      if (r < e.weightBp) return e[idField];
      r -= e.weightBp;
    }
    return entries[entries.length - 1][idField]; // 도달 불가(합 검증됨)
  }
  function pickAffixes(next, pool, count, weightOf) {
    const rest = pool.slice();
    const picked = [];
    for (let n = 0; n < count; n += 1) {
      const total = rest.reduce((sum, a) => sum + weightOf(a), 0);
      if (total <= 0) return null; // 호출측에서 fail-closed 처리
      let r = nextBelow(next, total);
      let idx = 0;
      while (r >= weightOf(rest[idx])) { r -= weightOf(rest[idx]); idx += 1; }
      picked.push(rest.splice(idx, 1)[0]);
    }
    return picked;
  }

  function generate(raw) {
    const s = snap(raw, 'generate');
    if (!s.ok) return s;
    const v = s.value;
    if (!isObj(v)) return fail('generate:not-object');
    const k = strictKeys(v, ['seed', 'baseShapeId', 'grade', 'itemLevel', 'gradeWeightsBp', 'affixWeightsBp', 'instanceId'], 'generate');
    if (!k.ok) return k;
    let seedText;
    if (typeof v.seed === 'string' && v.seed.length > 0) seedText = v.seed;
    else if (isInt(v.seed)) seedText = String(v.seed);
    else return fail('generate:seed-required-string-or-integer');
    const itemLevel = v.itemLevel === undefined ? 1 : v.itemLevel;
    if (v.instanceId !== undefined && (typeof v.instanceId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(v.instanceId))) return fail('generate:instanceId-invalid');
    if (!isInt(itemLevel) || itemLevel < 1 || itemLevel > LIMITS_V49.maxItemLevel) return fail('generate:itemLevel-out-of-range');
    if (v.baseShapeId !== undefined && !shapeById.has(v.baseShapeId)) return fail(`generate:unknown-baseShapeId:${String(v.baseShapeId)}`);
    if (v.grade !== undefined && !gradeById.has(v.grade)) return fail(`generate:unknown-grade:${String(v.grade)}`);
    let gradeWeights = GRADE_WEIGHTS_BP_V49.filter((e) => gradeById.has(e.grade));
    if (v.gradeWeightsBp !== undefined) {
      const w = checkWeights(v.gradeWeightsBp, gv.ids, 'grade', 'generate.gradeWeightsBp');
      if (!w.ok) return w;
      gradeWeights = v.gradeWeightsBp;
    } else {
      const w = checkWeights(gradeWeights, gv.ids, 'grade', 'generate.gradeWeightsBp(default)');
      if (!w.ok) return w; // 커스텀 등급표에 기본 확률이 안 맞으면 명시 요구
    }
    const affixWeight = new Map(affixes.map((a) => [a.id, a.weightBp]));
    if (v.affixWeightsBp !== undefined) {
      const w = checkWeights(v.affixWeightsBp, av.ids, 'affix', 'generate.affixWeightsBp');
      if (!w.ok) return w;
      for (const e of v.affixWeightsBp) affixWeight.set(e.affix, e.weightBp);
      for (const a of affixes) if (!v.affixWeightsBp.some((e) => e.affix === a.id)) affixWeight.set(a.id, 0);
      // 슬롯 풀 가중치가 전부 0이면 뽑을 수 없음 → fail-closed
      for (const pool of [prefixPool, suffixPool]) {
        if (pool.length && pool.every((a) => affixWeight.get(a.id) === 0)) return fail('generate:affixWeightsBp-slot-all-zero');
      }
    }

    const next = makeRng(`RRR1|${seedText}`);
    const base = v.baseShapeId !== undefined
      ? shapeById.get(v.baseShapeId)
      : shapes[nextBelow(next, shapes.length)];
    const grade = v.grade !== undefined
      ? gradeById.get(v.grade)
      : gradeById.get(rollWeighted(next, gradeWeights, 'grade'));

    // 접두/접미 배분: 슬롯 상한·풀 크기 안에서 결정론 배분
    const pMin = Math.max(0, grade.affixCount - Math.min(grade.suffixMax, suffixPool.length));
    const pMax = Math.min(grade.prefixMax, prefixPool.length, grade.affixCount);
    const prefixCount = pMin + (pMax > pMin ? nextBelow(next, pMax - pMin + 1) : 0);
    const suffixCount = grade.affixCount - prefixCount;
    const weightOf = (a) => affixWeight.get(a.id); // 0 가중치 옵션은 뽑히지 않음
    const pickedPrefix = pickAffixes(next, prefixPool, prefixCount, weightOf);
    const pickedSuffix = pickAffixes(next, suffixPool, suffixCount, weightOf);
    if (!pickedPrefix || !pickedSuffix) return fail('generate:affixWeightsBp-unfillable-slot');
    const chosen = [...pickedPrefix, ...pickedSuffix];
    const rolled = chosen.map((a) => {
      const cap = a.capBpByGrade[grade.id];
      const min = Math.ceil(cap * 0.4);
      const valueBp = cap === 0 ? 0 : min + nextBelow(next, cap - min + 1);
      return { id: a.id, labelKo: a.labelKo, slot: a.slot, valueBp, capBp: cap };
    });
    // 밸런스 캡: 합산 초과 시 비례 축소(결정론, 캡 이내 보장). 축소 후에도 각 값<=캡.
    let totalPowerBp = rolled.reduce((sum, a) => sum + a.valueBp, 0);
    if (totalPowerBp > grade.totalPowerCapBp && totalPowerBp > 0) {
      let acc = 0;
      rolled.forEach((a, i) => {
        if (i === rolled.length - 1) a.valueBp = grade.totalPowerCapBp - acc;
        else { a.valueBp = Math.floor((a.valueBp * grade.totalPowerCapBp) / totalPowerBp); acc += a.valueBp; }
      });
      totalPowerBp = rolled.reduce((sum, a) => sum + a.valueBp, 0);
    }
    const priceRes = computeSilverPriceV49({
      baseSilverText: base.baseSilverText,
      gradeMultiplierBp: grade.priceMultiplierBp,
      affixPowerBp: totalPowerBp,
      itemLevel,
    });
    if (!priceRes.ok) return priceRes;
    const combinationId = `eqc_${hashSeedString(`${seedText}|${base.id}|${grade.id}|lv${itemLevel}|${rolled.map((a) => `${a.id}:${a.valueBp}`).join(',')}`).toString(16).padStart(8, '0')}`;
    const item = {
      id: combinationId,
      combinationId,
      instanceId: v.instanceId ?? `eqi_${hashSeedString(`${seedText}|${combinationId}`).toString(16).padStart(8, '0')}`,
      seed: seedText,
      baseShapeId: base.id,
      baseLabelKo: base.labelKo,
      category: base.category,
      slot: base.slot,
      catalogSource: base.source,
      existenceAsserted: false, // 카탈로그 데이터일 뿐 실존 단정 아님
      grade: grade.id,
      gradeLabelKo: grade.labelKo,
      itemLevel,
      prefixes: rolled.filter((a) => a.slot === 'prefix'),
      suffixes: rolled.filter((a) => a.slot === 'suffix'),
      affixCount: rolled.length,
      totalPowerBp,
      totalPowerCapBp: grade.totalPowerCapBp,
      price: priceRes.price,
      version: BLOCK_META.version,
    };
    const guard = serializedSizeGuardV49(item);
    if (!guard.ok) return guard;
    const check = validateEquipment(item);
    if (!check.ok) return fail(`generate:self-validation-failed:${check.reason}`);
    return deepFreeze({ ok: true, item, serializedBytes: guard.bytes });
  }

  function validateEquipment(raw) {
    const s = snap(raw, 'equipment');
    if (!s.ok) return s;
    const v = s.value;
    if (!isObj(v)) return fail('equipment:not-object');
    const ek = strictKeys(v, ['id', 'combinationId', 'instanceId', 'seed', 'baseShapeId', 'baseLabelKo', 'category', 'slot', 'catalogSource', 'existenceAsserted', 'grade', 'gradeLabelKo', 'itemLevel', 'prefixes', 'suffixes', 'affixCount', 'totalPowerBp', 'totalPowerCapBp', 'price', 'version'], 'equipment');
    if (!ek.ok) return ek;
    const base = shapeById.get(v.baseShapeId);
    if (!base) return fail(`equipment:unknown-baseShapeId:${String(v.baseShapeId)}`);
    if (v.existenceAsserted !== false) return fail('equipment:existence-must-not-be-asserted');
    if (v.category !== base.category || v.slot !== base.slot) return fail('equipment:base-category-slot-mismatch');
    const grade = gradeById.get(v.grade);
    if (!grade) return fail(`equipment:unknown-grade:${String(v.grade)}`);
    if (!isInt(v.itemLevel) || v.itemLevel < 1 || v.itemLevel > LIMITS_V49.maxItemLevel) return fail('equipment:itemLevel-out-of-range');
    if (typeof v.instanceId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(v.instanceId)) return fail('equipment:instanceId-invalid');
    if (v.id !== v.combinationId) return fail('equipment:id-must-equal-combinationId');
    if (!Array.isArray(v.prefixes) || !Array.isArray(v.suffixes)) return fail('equipment:prefixes-suffixes-not-array');
    if (v.prefixes.length > grade.prefixMax) return fail('equipment:prefix-count-exceeds-grade-max');
    if (v.suffixes.length > grade.suffixMax) return fail('equipment:suffix-count-exceeds-grade-max');
    const all = [...v.prefixes, ...v.suffixes];
    if (all.length !== grade.affixCount) return fail(`equipment:affix-count-mismatch-grade:${all.length}!=${grade.affixCount}`);
    if (v.affixCount !== all.length) return fail('equipment:affixCount-field-mismatch');
    const seen = new Set();
    let total = 0;
    for (const entry of all) {
      if (!isObj(entry)) return fail('equipment:affix-not-object');
      const ak = strictKeys(entry, ['id', 'labelKo', 'slot', 'valueBp', 'capBp'], 'equipment.affix');
      if (!ak.ok) return ak;
      const def = affixById.get(entry.id);
      if (!def) return fail(`equipment:unknown-affix:${String(entry.id)}`);
      if (seen.has(entry.id)) return fail(`equipment:duplicate-affix:${entry.id}`);
      seen.add(entry.id);
      if (entry.slot !== def.slot) return fail(`equipment:affix-slot-mismatch:${entry.id}`);
      const cap = def.capBpByGrade[grade.id];
      if (entry.capBp !== cap) return fail(`equipment:affix-cap-mismatch:${entry.id}`);
      if (!isInt(entry.valueBp) || entry.valueBp < 0) return fail(`equipment:affix-value-invalid:${entry.id}`);
      if (entry.valueBp > cap) return fail(`equipment:affix-value-exceeds-cap:${entry.id}:${entry.valueBp}>${cap}`);
      total += entry.valueBp;
    }
    const expectedCombinationId = `eqc_${hashSeedString(`${v.seed}|${base.id}|${grade.id}|lv${v.itemLevel}|${all.map((a) => `${a.id}:${a.valueBp}`).join(',')}`).toString(16).padStart(8, '0')}`;
    if (v.combinationId !== expectedCombinationId) return fail('equipment:combinationId-mismatch');
    if (total !== v.totalPowerBp) return fail('equipment:totalPowerBp-mismatch');
    if (total > grade.totalPowerCapBp) return fail(`equipment:total-power-exceeds-balance-cap:${total}>${grade.totalPowerCapBp}`);
    if (v.totalPowerCapBp !== grade.totalPowerCapBp) return fail('equipment:totalPowerCapBp-mismatch');
    // 가격 재계산 대조(정밀도 보존 exactText까지 일치해야 함)
    const priceRes = computeSilverPriceV49({
      baseSilverText: base.baseSilverText,
      gradeMultiplierBp: grade.priceMultiplierBp,
      affixPowerBp: total,
      itemLevel: v.itemLevel,
    });
    if (!priceRes.ok) return priceRes;
    if (!isObj(v.price) || v.price.exactText !== priceRes.price.exactText
      || v.price.displaySilver !== priceRes.price.displaySilver) {
      return fail('equipment:price-mismatch');
    }
    const guard = serializedSizeGuardV49(v);
    if (!guard.ok) return guard;
    return deepFreeze({ ok: true, grade: grade.id, affixCount: all.length, totalPowerBp: total, serializedBytes: guard.bytes });
  }

  function validateInventory(raw) {
    const s = snap(raw, 'inventory');
    if (!s.ok) return s;
    if (!Array.isArray(s.value)) return fail('inventory:not-array');
    const seen = new Set();
    for (const item of s.value) {
      const check = validateEquipment(item);
      if (!check.ok) return check;
      if (seen.has(item.instanceId)) return fail(`inventory:duplicate-instanceId:${item.instanceId}`);
      seen.add(item.instanceId);
    }
    return deepFreeze({ ok: true, count: s.value.length, uniqueInstanceIds: seen.size });
  }

  return deepFreeze({
    ok: true,
    meta: BLOCK_META,
    grades, affixes, baseShapes: shapes,
    generate,
    validateEquipment,
    validateInventory,
    validateGradeWeights: (raw) => {
      const s = snap(raw, 'gradeWeights');
      return s.ok ? checkWeights(s.value, gv.ids, 'grade', 'gradeWeights') : s;
    },
    computeSilverPrice: computeSilverPriceV49,
  });
}

const defaultFactory = createEquipmentAffixFactoryV49();
if (!defaultFactory.ok) throw new Error(`RRR1 catalog invalid: ${defaultFactory.reason}`);
export function generateEquipmentV49(raw) { return defaultFactory.generate(raw); }
export function validateEquipmentV49(raw) { return defaultFactory.validateEquipment(raw); }
export function validateEquipmentInventoryV49(raw) { return defaultFactory.validateInventory(raw); }
export function listBaseShapesV49() { return BASE_SHAPES_V49; }
