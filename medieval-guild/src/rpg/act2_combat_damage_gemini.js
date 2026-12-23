// GEMINI 7번 일감: 2막 대미지 공식 & 저항/치명타 전투 시뮬레이터 순수 모듈.
// 순수 ES module: import 0, 외부 의존성 0, DOM 0, Math.random 0 (Mulberry32 시드 PRNG).
// 2번(AI FSM)·3번(루트 밸런스)과 분리된 독립 공식 모듈이다.

export const MODULE_ID = 'act2_combat_damage_gemini';
export const MODULE_VERSION = '1.0.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID,
  version: MODULE_VERSION,
  kind: 'pure',
  deps: Object.freeze([]),
});

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});

export const DAMAGE_TYPES = Object.freeze([
  'physical',
  'fire',
  'cold',
  'lightning',
  'holy',
  'dark',
]);

export const COMBAT_LIMITS = Object.freeze({
  minRes: -50,
  maxRes: 75,
  maxCritRate: 0.85,
  maxCritMultiplier: 3.5,
  maxArmorPenPct: 0.8,
  maxBaseDamage: 1_000_000,
  maxArmor: 1_000_000,
  maxSimHits: 100_000,
  armorK: 100,
});

const DAMAGE_TYPE_SET = new Set(DAMAGE_TYPES);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function safeSnapshot(value, path, errors, seen) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      errors.push(`${path}:non-finite`);
      return undefined;
    }
    return value;
  }
  if (typeof value !== 'object') {
    errors.push(`${path}:unsupported-type`);
    return undefined;
  }
  if (seen.has(value)) {
    errors.push(`${path}:cycle`);
    return undefined;
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (Object.keys(value).length !== value.length) {
        errors.push(`${path}:sparse-or-extra`);
        return undefined;
      }
      const out = [];
      for (let i = 0; i < value.length; i += 1) {
        const desc = Object.getOwnPropertyDescriptor(value, String(i));
        if (!desc || !('value' in desc)) {
          errors.push(`${path}[${i}]:accessor`);
          return undefined;
        }
        const item = safeSnapshot(desc.value, `${path}[${i}]`, errors, seen);
        if (item === undefined && errors.length > 0) return undefined;
        out.push(item);
      }
      return out;
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      errors.push(`${path}:not-plain-object`);
      return undefined;
    }
    const out = Object.create(null);
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(key)) {
        errors.push(`${path}.${key}:forbidden-key`);
        return undefined;
      }
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (!desc || !('value' in desc)) {
        errors.push(`${path}.${key}:accessor`);
        return undefined;
      }
      const item = safeSnapshot(desc.value, `${path}.${key}`, errors, seen);
      if (item === undefined && errors.length > 0) return undefined;
      out[key] = item;
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function readCleanObject(raw, label) {
  if (raw === undefined || raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: `${label}:must-be-plain-object` };
  }
  const errors = [];
  const data = safeSnapshot(raw, label, errors, new WeakSet());
  if (errors.length > 0) return { ok: false, error: errors[0] };
  return { ok: true, data };
}

function clamp(value, min, max) {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function parseDamageParams(rawInput) {
  const snap = readCleanObject(rawInput, 'input');
  if (!snap.ok) return { ok: false, error: snap.error };
  const p = snap.data;

  if (typeof p.damageType !== 'string' || !DAMAGE_TYPE_SET.has(p.damageType)) {
    return { ok: false, error: `input.damageType:invalid:${String(p.damageType)}` };
  }
  if (!Number.isFinite(p.baseDamage) || p.baseDamage < 0 || p.baseDamage > COMBAT_LIMITS.maxBaseDamage) {
    return { ok: false, error: 'input.baseDamage:invalid' };
  }
  const armor = p.armor === undefined ? 0 : p.armor;
  if (!Number.isFinite(armor) || armor < 0 || armor > COMBAT_LIMITS.maxArmor) {
    return { ok: false, error: 'input.armor:invalid' };
  }
  const armorPenFlat = p.armorPenFlat === undefined ? 0 : p.armorPenFlat;
  if (!Number.isFinite(armorPenFlat) || armorPenFlat < 0 || armorPenFlat > COMBAT_LIMITS.maxArmor) {
    return { ok: false, error: 'input.armorPenFlat:invalid' };
  }
  const armorPenPct = p.armorPenPct === undefined ? 0 : p.armorPenPct;
  if (!Number.isFinite(armorPenPct) || armorPenPct < 0 || armorPenPct > COMBAT_LIMITS.maxArmorPenPct) {
    return { ok: false, error: 'input.armorPenPct:invalid' };
  }
  const resistance = p.resistance === undefined ? 0 : p.resistance;
  if (!Number.isFinite(resistance) || resistance < -200 || resistance > 200) {
    return { ok: false, error: 'input.resistance:invalid' };
  }
  const resPen = p.resPen === undefined ? 0 : p.resPen;
  if (!Number.isFinite(resPen) || resPen < 0 || resPen > 100) {
    return { ok: false, error: 'input.resPen:invalid' };
  }
  const critRate = p.critRate === undefined ? 0 : p.critRate;
  if (!Number.isFinite(critRate) || critRate < 0 || critRate > 1) {
    return { ok: false, error: 'input.critRate:invalid' };
  }
  const critMultiplier = p.critMultiplier === undefined ? 1.5 : p.critMultiplier;
  if (!Number.isFinite(critMultiplier) || critMultiplier < 1 || critMultiplier > COMBAT_LIMITS.maxCritMultiplier) {
    return { ok: false, error: 'input.critMultiplier:invalid' };
  }
  const armorK = p.armorK === undefined ? COMBAT_LIMITS.armorK : p.armorK;
  if (!Number.isFinite(armorK) || armorK <= 0) {
    return { ok: false, error: 'input.armorK:must-be-positive' };
  }

  return {
    ok: true,
    params: {
      damageType: p.damageType,
      baseDamage: p.baseDamage,
      armor,
      armorPenFlat,
      armorPenPct,
      resistance,
      resPen,
      critRate: clamp(critRate, 0, COMBAT_LIMITS.maxCritRate),
      critMultiplier,
      armorK,
      isCrit: p.isCrit === true,
    },
  };
}

export function calculateDamage(rawInput) {
  const parsed = parseDamageParams(rawInput);
  if (!parsed.ok) return parsed;
  const p = parsed.params;

  let effectiveArmor = 0;
  let mitigationFactor = 1;
  let effectiveRes = 0;
  let resFactor = 1;

  if (p.damageType === 'physical') {
    effectiveArmor = Math.max(0, (p.armor - p.armorPenFlat) * (1 - p.armorPenPct));
    const denom = effectiveArmor + p.armorK;
    if (!Number.isFinite(denom) || denom <= 0) {
      return { ok: false, error: 'armor-denominator:invalid' };
    }
    mitigationFactor = p.armorK / denom;
  } else {
    // 원소/신성/암흑: 저항 상한(+75%) 클램프 후 관통 적용
    const cappedRes = clamp(p.resistance, COMBAT_LIMITS.minRes, COMBAT_LIMITS.maxRes);
    effectiveRes = clamp(cappedRes - p.resPen, COMBAT_LIMITS.minRes, COMBAT_LIMITS.maxRes);
    resFactor = 1 - effectiveRes / 100;
  }

  const critFactor = p.isCrit ? p.critMultiplier : 1;
  const rawFinal = p.baseDamage * mitigationFactor * resFactor * critFactor;
  if (!Number.isFinite(rawFinal) || rawFinal < 0) {
    return { ok: false, error: 'final-damage:non-finite' };
  }
  const finalDamage = p.baseDamage === 0 ? 0 : Math.max(1, Math.round(rawFinal));
  const expectedDamage =
    p.baseDamage === 0
      ? 0
      : Math.max(
          1,
          p.baseDamage *
            mitigationFactor *
            resFactor *
            (1 + p.critRate * (p.critMultiplier - 1))
        );

  return {
    ok: true,
    damageType: p.damageType,
    finalDamage,
    expectedDamage: Number(expectedDamage.toFixed(4)),
    isCrit: p.isCrit,
    effectiveArmor: Number(effectiveArmor.toFixed(4)),
    effectiveRes,
    mitigationFactor: Number(mitigationFactor.toFixed(6)),
    resFactor: Number(resFactor.toFixed(6)),
  };
}

export function simulateCombatHits(rawInput, rawSimOptions) {
  const parsed = parseDamageParams(rawInput);
  if (!parsed.ok) return parsed;
  const optSnap = readCleanObject(rawSimOptions, 'simOptions');
  if (!optSnap.ok) return optSnap;
  const opts = optSnap.data;

  const hits = opts.hits;
  if (!Number.isInteger(hits) || hits < 1 || hits > COMBAT_LIMITS.maxSimHits) {
    return { ok: false, error: 'simOptions.hits:invalid' };
  }
  const seed = opts.seed;
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    return { ok: false, error: 'simOptions.seed:invalid' };
  }

  const p = parsed.params;
  const rng = mulberry32(seed);
  let totalDamage = 0;
  let critCount = 0;
  let minDamage = Infinity;
  let maxDamage = 0;

  for (let i = 0; i < hits; i += 1) {
    const isCrit = rng() < p.critRate;
    const hitRes = calculateDamage({ ...p, isCrit });
    if (!hitRes.ok) return hitRes;
    if (isCrit) critCount += 1;
    totalDamage += hitRes.finalDamage;
    if (hitRes.finalDamage < minDamage) minDamage = hitRes.finalDamage;
    if (hitRes.finalDamage > maxDamage) maxDamage = hitRes.finalDamage;
  }

  const avgDamage = totalDamage / hits;
  const expectedRes = calculateDamage({ ...p, isCrit: false });

  return {
    ok: true,
    hits,
    seed,
    critCount,
    critRatio: Number((critCount / hits).toFixed(4)),
    totalDamage,
    avgDamage: Number(avgDamage.toFixed(4)),
    expectedDamage: expectedRes.expectedDamage,
    minDamage,
    maxDamage,
  };
}
