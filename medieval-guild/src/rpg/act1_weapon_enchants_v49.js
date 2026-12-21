// act1_weapon_enchants_v49.js — III8 무기 속성 인챈트 (순수 ES module, DOM/Math.random 없음)
//
// 배정 해석 명시: 배정 표기는 "4종(화염·냉기·번개·암흑/성광)"이다.
// 암흑과 성광은 서로 반대 속성이라 하나의 인챈트로 합치면 저항/색/지속효과가 모순되므로,
// 암흑·성광을 각각 독립 인챈트로 분리해 총 5종으로 구현한다(최소 4종 이상 요건 충족, 전 구간 일관).
//
// 수치 지위: 아래 모든 수치는 테스트 가설(hypothesis)이다. 본편 통합·밸런스·실렌더·실기기는 미검증.
// VERIFICATION_LEVELS 로 검증 수준을 구분해 표기한다.

export const VERIFICATION_LEVELS = Object.freeze({
  unit: 'unit-tested', // 이 파일의 순수 함수 + QA Node 테스트로 검증됨
  integration: 'integration-unverified', // 본편(전투/인벤토리/저장) 통합 미검증
  balance: 'balance-hypothesis', // 수치는 가설, 실플레이 밸런스 미검증
  render: 'render-unverified', // 실제 발광 렌더 미검증
  device: 'device-unverified', // 실기기(iPhone Safari 등) 미검증
});

export const ENCHANT_GRADES = Object.freeze(['common', 'rare', 'legendary']);

// 등급별 절대 상한. 일반(common) 발광 과다 금지: 0.35 를 넘을 수 없다.
export const GRADE_CAPS = Object.freeze({
  common: Object.freeze({ glowMax: 0.35, damageRatioMax: 0.08, flatDamageMax: 6, damageCapMax: 40, durationSecMax: 4 }),
  rare: Object.freeze({ glowMax: 0.65, damageRatioMax: 0.12, flatDamageMax: 10, damageCapMax: 90, durationSecMax: 6 }),
  legendary: Object.freeze({ glowMax: 1.0, damageRatioMax: 0.18, flatDamageMax: 16, damageCapMax: 180, durationSecMax: 8 }),
});

export const MAX_BASE_DAMAGE = 1000000; // 거대 수치 거부 경계
export const RESISTANCE_MIN = -0.5; // 음수 = 취약(vulnerable), 최대 +50% 추가 피해
export const RESISTANCE_MAX = 0.9; // 완전 면역(1.0)은 허용하지 않음 — 최소 10%는 통과

const EXPECTED_IDS = Object.freeze(['flame', 'frost', 'lightning', 'darkness', 'radiance']);
const KOREAN_NAME_RE = /^[가-힣]+(?: [가-힣]+)*$/; // 숫자·영어 이름 거부
const ID_RE = /^[a-z][a-z0-9_]*$/;
const COLOR_RE = /^#[0-9a-f]{6}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function tier(glow, damageRatio, flatDamage, damageCap, kind, durationSec, tickIntervalSec, tickRatio, maxStacks) {
  return Object.freeze({
    glow, damageRatio, flatDamage, damageCap,
    durationEffect: Object.freeze({ kind, durationSec, tickIntervalSec, tickRatio, maxStacks }),
  });
}

function enchant(id, nameKo, element, colorHex, tiers) {
  return Object.freeze({ id, nameKo, element, colorHex, tiers: Object.freeze(tiers) });
}

// 등급 단조: common < rare < legendary (발광·비율·고정값·상한·지속시간 전부)
export const WEAPON_ENCHANTS = Object.freeze([
  enchant('flame', '화염 인챈트', 'flame', '#ff6a2a', {
    common: tier(0.30, 0.05, 2, 30, 'burn', 3, 1, 0.20, 3),
    rare: tier(0.55, 0.09, 5, 70, 'burn', 4, 1, 0.25, 4),
    legendary: tier(0.90, 0.14, 10, 140, 'burn', 6, 0.5, 0.30, 5),
  }),
  enchant('frost', '냉기 인챈트', 'frost', '#57c8ff', {
    common: tier(0.28, 0.04, 2, 26, 'chill', 3, 1, 0.10, 3),
    rare: tier(0.52, 0.08, 4, 62, 'chill', 5, 1, 0.14, 4),
    legendary: tier(0.85, 0.12, 9, 126, 'chill', 7, 0.5, 0.18, 5),
  }),
  enchant('lightning', '번개 인챈트', 'lightning', '#ffe14d', {
    common: tier(0.32, 0.06, 1, 32, 'shock', 2, 0.5, 0.15, 2),
    rare: tier(0.60, 0.10, 4, 76, 'shock', 3, 0.5, 0.20, 3),
    legendary: tier(0.95, 0.15, 8, 152, 'shock', 4, 0.5, 0.25, 4),
  }),
  enchant('darkness', '암흑 인챈트', 'darkness', '#8a5cff', {
    common: tier(0.25, 0.05, 3, 30, 'curse', 4, 1, 0.12, 3),
    rare: tier(0.50, 0.09, 6, 70, 'curse', 5, 1, 0.16, 4),
    legendary: tier(0.88, 0.14, 12, 140, 'curse', 8, 1, 0.20, 5),
  }),
  enchant('radiance', '성광 인챈트', 'radiance', '#fff3b0', {
    common: tier(0.33, 0.04, 3, 28, 'sear', 3, 1, 0.14, 3),
    rare: tier(0.62, 0.08, 6, 66, 'sear', 4, 1, 0.18, 4),
    legendary: tier(1.0, 0.13, 11, 132, 'sear', 6, 0.5, 0.22, 5),
  }),
]);

const BY_ID = new Map(WEAPON_ENCHANTS.map((e) => [e.id, e]));

// ---- descriptor 스냅샷 (fail-closed) ----
// getter를 실행하지 않고 own property descriptor만 읽는다.
// accessor descriptor(get/set 존재), 비열거, 심볼 키, 금지 키가 있으면 거부한다.
function snapshotObject(value, allowedKeys, label, errors) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    errors.push(`${label}: 객체가 아님`);
    return null;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    errors.push(`${label}: 허용되지 않은 프로토타입`);
    return null;
  }
  let descriptors;
  try {
    descriptors = Object.getOwnPropertyDescriptors(value);
  } catch {
    errors.push(`${label}: descriptor 읽기 실패`);
    return null;
  }
  const out = Object.create(null);
  for (const key of Reflect.ownKeys(descriptors)) {
    if (typeof key !== 'string') { errors.push(`${label}: 심볼 키 거부`); return null; }
    if (FORBIDDEN_KEYS.has(key)) { errors.push(`${label}: 금지 키 ${key}`); return null; }
    if (!allowedKeys.includes(key)) { errors.push(`${label}: 허용되지 않은 키 ${key}`); return null; }
    const d = descriptors[key];
    if (!('value' in d)) { errors.push(`${label}.${key}: accessor(getter/setter) 거부`); return null; }
    if (!d.enumerable) { errors.push(`${label}.${key}: 비열거 속성 거부`); return null; }
    out[key] = d.value;
  }
  for (const key of allowedKeys) {
    if (!(key in out)) { errors.push(`${label}: 누락 키 ${key}`); return null; }
  }
  return out;
}

// sparse 배열 거부: 모든 인덱스가 own data descriptor로 존재해야 한다.
function snapshotArray(value, label, errors) {
  if (!Array.isArray(value)) { errors.push(`${label}: 배열이 아님`); return null; }
  let descriptors;
  try {
    descriptors = Object.getOwnPropertyDescriptors(value);
  } catch {
    errors.push(`${label}: descriptor 읽기 실패`);
    return null;
  }
  for (const key of Reflect.ownKeys(descriptors)) {
    if (typeof key !== 'string') { errors.push(`${label}: 심볼 키 거부`); return null; }
    if (key === 'length') continue;
    if (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= value.length) {
      errors.push(`${label}: 허용되지 않은 키 ${key}`); return null;
    }
    const d = descriptors[key];
    if (!('value' in d)) { errors.push(`${label}[${key}]: accessor 거부`); return null; }
  }
  const out = [];
  for (let i = 0; i < value.length; i += 1) {
    const d = descriptors[String(i)];
    if (!d) { errors.push(`${label}: sparse 배열 (인덱스 ${i} 누락)`); return null; }
    out.push(d.value);
  }
  return out;
}

function isFiniteIn(value, min, max) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

const TIER_KEYS = ['glow', 'damageRatio', 'flatDamage', 'damageCap', 'durationEffect'];
const EFFECT_KEYS = ['kind', 'durationSec', 'tickIntervalSec', 'tickRatio', 'maxStacks'];
const ENCHANT_KEYS = ['id', 'nameKo', 'element', 'colorHex', 'tiers'];

// 카탈로그 검증. 인자 없으면 내장 카탈로그, 있으면 외부 카탈로그를 fail-closed로 검증.
export function validateWeaponEnchants(catalog = WEAPON_ENCHANTS) {
  const errors = [];
  const items = snapshotArray(catalog, 'catalog', errors);
  if (!items) return Object.freeze({ ok: false, errors: Object.freeze(errors) });
  if (items.length !== EXPECTED_IDS.length) {
    errors.push(`catalog: 인챈트 ${EXPECTED_IDS.length}종이어야 함 (실제 ${items.length})`);
  }
  const seenIds = new Set();
  const seenColors = new Set();
  for (let i = 0; i < items.length; i += 1) {
    const label = `catalog[${i}]`;
    const e = snapshotObject(items[i], ENCHANT_KEYS, label, errors);
    if (!e) continue;
    if (typeof e.id !== 'string' || !ID_RE.test(e.id) || FORBIDDEN_KEYS.has(e.id)) {
      errors.push(`${label}.id: 잘못된 id`); continue;
    }
    if (seenIds.has(e.id)) errors.push(`${label}.id: 중복 id ${e.id}`);
    seenIds.add(e.id);
    if (!EXPECTED_IDS.includes(e.id)) errors.push(`${label}.id: 알 수 없는 id ${e.id}`);
    if (typeof e.nameKo !== 'string' || !KOREAN_NAME_RE.test(e.nameKo)) {
      errors.push(`${label}.nameKo: 한글 이름만 허용 (숫자·영어 거부)`);
    }
    if (e.element !== e.id) errors.push(`${label}.element: id와 일치해야 함`);
    if (typeof e.colorHex !== 'string' || !COLOR_RE.test(e.colorHex)) {
      errors.push(`${label}.colorHex: #rrggbb 형식이어야 함`);
    } else if (seenColors.has(e.colorHex)) {
      errors.push(`${label}.colorHex: 중복 색상`);
    } else {
      seenColors.add(e.colorHex);
    }
    const tiers = snapshotObject(e.tiers, [...ENCHANT_GRADES], `${label}.tiers`, errors);
    if (!tiers) continue;
    let prev = null;
    for (const grade of ENCHANT_GRADES) {
      const caps = GRADE_CAPS[grade];
      const tLabel = `${label}.tiers.${grade}`;
      const t = snapshotObject(tiers[grade], TIER_KEYS, tLabel, errors);
      if (!t) { prev = null; continue; }
      if (!isFiniteIn(t.glow, 0, caps.glowMax)) errors.push(`${tLabel}.glow: 0..${caps.glowMax} 상한 초과/비유한`);
      if (!isFiniteIn(t.damageRatio, 0, caps.damageRatioMax)) errors.push(`${tLabel}.damageRatio: 상한 초과/비유한`);
      if (!isFiniteIn(t.flatDamage, 0, caps.flatDamageMax)) errors.push(`${tLabel}.flatDamage: 상한 초과/비유한`);
      if (!isFiniteIn(t.damageCap, 0, caps.damageCapMax)) errors.push(`${tLabel}.damageCap: 상한 초과/비유한`);
      const fx = snapshotObject(t.durationEffect, EFFECT_KEYS, `${tLabel}.durationEffect`, errors);
      if (fx) {
        if (typeof fx.kind !== 'string' || !ID_RE.test(fx.kind)) errors.push(`${tLabel}.durationEffect.kind: 잘못된 kind`);
        if (!isFiniteIn(fx.durationSec, 0, caps.durationSecMax)) errors.push(`${tLabel}.durationEffect.durationSec: 상한 초과/비유한`);
        if (!isFiniteIn(fx.tickIntervalSec, 0.1, 5)) errors.push(`${tLabel}.durationEffect.tickIntervalSec: 범위 밖`);
        if (!isFiniteIn(fx.tickRatio, 0, 1)) errors.push(`${tLabel}.durationEffect.tickRatio: 범위 밖`);
        if (!Number.isInteger(fx.maxStacks) || fx.maxStacks < 1 || fx.maxStacks > 10) {
          errors.push(`${tLabel}.durationEffect.maxStacks: 1..10 정수여야 함`);
        }
        t._fx = fx;
      }
      if (prev) {
        // 등급 역전 거부: 상위 등급은 하위보다 모든 축에서 크거나 같아야 하고, 발광·비율은 엄격히 커야 한다.
        if (!(t.glow > prev.glow)) errors.push(`${tLabel}.glow: 등급 단조(엄격) 위반`);
        if (!(t.damageRatio > prev.damageRatio)) errors.push(`${tLabel}.damageRatio: 등급 단조(엄격) 위반`);
        if (!(t.flatDamage >= prev.flatDamage)) errors.push(`${tLabel}.flatDamage: 등급 역전`);
        if (!(t.damageCap >= prev.damageCap)) errors.push(`${tLabel}.damageCap: 등급 역전`);
        if (t._fx && prev._fx && !(t._fx.durationSec >= prev._fx.durationSec)) {
          errors.push(`${tLabel}.durationEffect.durationSec: 등급 역전`);
        }
      }
      prev = t;
    }
  }
  for (const id of EXPECTED_IDS) {
    if (!seenIds.has(id)) errors.push(`catalog: 누락 인챈트 ${id}`);
  }
  return Object.freeze({ ok: errors.length === 0, errors: Object.freeze(errors) });
}

export function getEnchant(id) {
  if (typeof id !== 'string' || FORBIDDEN_KEYS.has(id)) return null;
  return BY_ID.get(id) ?? null;
}

export function listEnchants() {
  return Object.freeze([...WEAPON_ENCHANTS]);
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

// 추가 피해 계산: extra = min(baseDamage * damageRatio + flatDamage, damageCap) * (1 - resistance)
// 입력도 descriptor 스냅샷으로 fail-closed 검증한다. 잘못된 입력은 { ok:false, errors }.
export function computeEnchantDamage(input) {
  const errors = [];
  const req = snapshotObject(input, ['enchantId', 'grade', 'baseDamage', 'resistance'], 'input', errors);
  if (!req) return Object.freeze({ ok: false, errors: Object.freeze(errors) });
  const enchantDef = getEnchant(req.enchantId);
  if (!enchantDef) errors.push('input.enchantId: 알 수 없는 인챈트');
  if (!ENCHANT_GRADES.includes(req.grade)) errors.push('input.grade: common/rare/legendary 중 하나여야 함');
  if (!isFiniteIn(req.baseDamage, 0, MAX_BASE_DAMAGE)) {
    errors.push(`input.baseDamage: 0..${MAX_BASE_DAMAGE} 유한수여야 함 (음수·거대 수치·NaN 거부)`);
  }
  if (!isFiniteIn(req.resistance, RESISTANCE_MIN, RESISTANCE_MAX)) {
    errors.push(`input.resistance: ${RESISTANCE_MIN}..${RESISTANCE_MAX} 유한수여야 함`);
  }
  if (errors.length > 0) return Object.freeze({ ok: false, errors: Object.freeze(errors) });

  const t = enchantDef.tiers[req.grade];
  const rawExtra = req.baseDamage * t.damageRatio + t.flatDamage;
  const cappedExtra = Math.min(rawExtra, t.damageCap);
  const resistanceMultiplier = 1 - req.resistance;
  const extraDamage = round2(cappedExtra * resistanceMultiplier);
  return Object.freeze({
    ok: true,
    enchantId: enchantDef.id,
    grade: req.grade,
    baseDamage: req.baseDamage,
    rawExtra: round2(rawExtra),
    cappedExtra: round2(cappedExtra),
    capped: rawExtra > t.damageCap,
    resistance: req.resistance,
    resistanceMultiplier: round2(resistanceMultiplier),
    extraDamage,
    totalDamage: round2(req.baseDamage + extraDamage),
    durationEffect: t.durationEffect,
    verification: VERIFICATION_LEVELS.balance,
  });
}

// 저항 적용 계획: 속성별 저항 맵에서 해당 인챈트 속성의 배율/분류를 계획한다.
export function planResistance(input) {
  const errors = [];
  const req = snapshotObject(input, ['enchantId', 'resistanceByElement'], 'input', errors);
  if (!req) return Object.freeze({ ok: false, errors: Object.freeze(errors) });
  const enchantDef = getEnchant(req.enchantId);
  if (!enchantDef) errors.push('input.enchantId: 알 수 없는 인챈트');
  // 저항 맵: 알려진 속성 키만, 값은 범위 내 유한수. 누락 속성은 0(중립)으로 계획.
  const map = req.resistanceByElement;
  const resistance = Object.create(null);
  if (map === null || typeof map !== 'object' || Array.isArray(map)) {
    errors.push('input.resistanceByElement: 객체여야 함');
  } else {
    let descriptors = null;
    try { descriptors = Object.getOwnPropertyDescriptors(map); } catch { errors.push('input.resistanceByElement: descriptor 읽기 실패'); }
    if (descriptors) {
      const proto = Object.getPrototypeOf(map);
      if (proto !== Object.prototype && proto !== null) errors.push('input.resistanceByElement: 허용되지 않은 프로토타입');
      for (const key of Reflect.ownKeys(descriptors)) {
        if (typeof key !== 'string' || FORBIDDEN_KEYS.has(key) || !EXPECTED_IDS.includes(key)) {
          errors.push(`input.resistanceByElement: 허용되지 않은 키 ${String(key)}`);
          continue;
        }
        const d = descriptors[key];
        if (!('value' in d) || !d.enumerable) { errors.push(`input.resistanceByElement.${key}: accessor/비열거 거부`); continue; }
        if (!isFiniteIn(d.value, RESISTANCE_MIN, RESISTANCE_MAX)) {
          errors.push(`input.resistanceByElement.${key}: ${RESISTANCE_MIN}..${RESISTANCE_MAX} 유한수여야 함`);
          continue;
        }
        resistance[key] = d.value;
      }
    }
  }
  if (errors.length > 0) return Object.freeze({ ok: false, errors: Object.freeze(errors) });
  const value = resistance[enchantDef.element] ?? 0;
  const category = value > 0 ? 'resistant' : value < 0 ? 'vulnerable' : 'neutral';
  return Object.freeze({
    ok: true,
    enchantId: enchantDef.id,
    element: enchantDef.element,
    resistance: value,
    multiplier: round2(1 - value),
    category,
    verification: VERIFICATION_LEVELS.balance,
  });
}

// 발광 계획: 등급 상한을 절대 넘지 않고, mobile <= desktop 을 보장한다.
export function planGlow(input) {
  const errors = [];
  const req = snapshotObject(input, ['enchantId', 'grade', 'platform', 'intensityScale'], 'input', errors);
  if (!req) return Object.freeze({ ok: false, errors: Object.freeze(errors) });
  const enchantDef = getEnchant(req.enchantId);
  if (!enchantDef) errors.push('input.enchantId: 알 수 없는 인챈트');
  if (!ENCHANT_GRADES.includes(req.grade)) errors.push('input.grade: common/rare/legendary 중 하나여야 함');
  if (req.platform !== 'mobile' && req.platform !== 'desktop') errors.push('input.platform: mobile/desktop 중 하나여야 함');
  if (!isFiniteIn(req.intensityScale, 0, 1)) errors.push('input.intensityScale: 0..1 유한수여야 함 (상한 초과 변조 거부)');
  if (errors.length > 0) return Object.freeze({ ok: false, errors: Object.freeze(errors) });

  const caps = GRADE_CAPS[req.grade];
  const baseGlow = enchantDef.tiers[req.grade].glow;
  const platformFactor = req.platform === 'mobile' ? 0.6 : 1.0;
  const glowIntensity = round2(Math.min(baseGlow * req.intensityScale * platformFactor, caps.glowMax));
  const particleBudget = Math.round((req.platform === 'mobile' ? 24 : 64) * glowIntensity);
  return Object.freeze({
    ok: true,
    enchantId: enchantDef.id,
    grade: req.grade,
    platform: req.platform,
    colorHex: enchantDef.colorHex,
    glowIntensity,
    glowCap: caps.glowMax,
    particleBudget,
    verification: VERIFICATION_LEVELS.render,
  });
}
