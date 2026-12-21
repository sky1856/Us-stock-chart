// FFF6: Act I elite affixes (8) — pure logic, no DOM, no Math.random.
// Numbers are test hypotheses until main-game integration / real-device QA.
export const VERIFICATION_LEVELS = Object.freeze({
  MODULE_QA: 'module-qa',
  MAIN_INTEGRATION: 'main-integration-unverified',
  REAL_DEVICE: 'real-device-unverified',
});

const MAX_LEVEL = 30;
const MAX_TIME_SEC = 86400;

function snapshot(value) {
  if (value === null || typeof value !== 'object') return null;
  if (Array.isArray(value)) {
    const desc = Object.getOwnPropertyDescriptors(value);
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const d = desc[String(i)];
      if (!d || !('value' in d)) return null; // hole or accessor: fail closed, never invoke getter
      const v = snapshotValue(d.value);
      if (v === INVALID) return null;
      out.push(v);
    }
    // reject extra own keys beyond indices/length
    for (const k of Object.keys(desc)) {
      if (k === 'length') continue;
      if (!/^(0|[1-9]\d*)$/.test(k) || Number(k) >= value.length) return null;
    }
    return out;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return null;
  const desc = Object.getOwnPropertyDescriptors(value);
  const out = {};
  for (const k of Object.keys(desc)) {
    const d = desc[k];
    if (!('value' in d)) return null; // accessor: do not invoke
    const v = snapshotValue(d.value);
    if (v === INVALID) return null;
    out[k] = v;
  }
  return out;
}
const INVALID = Symbol('invalid');
function snapshotValue(v) {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : INVALID;
  if (typeof v === 'object') {
    const s = snapshot(v);
    return s === null ? INVALID : s;
  }
  return INVALID;
}
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const hasHangul = (v) => typeof v === 'string' && /[가-힣]/.test(v) && v.length <= 40;

function affix(id, nameKo, element, minLevel, cooldownSec, powerPct, radiusM, durationSec, counterplayKo, incompatibleWith) {
  return Object.freeze({ id, nameKo, element, minLevel, cooldownSec, powerPct, radiusM, durationSec, counterplayKo, incompatibleWith: Object.freeze([...incompatibleWith]) });
}

export const ELITE_AFFIXES = Object.freeze([
  affix('molten', '용암', 'fire', 6, 8, 35, 3.5, 4, '죽은 자리에서 벗어나기', ['frozen']),
  affix('frozen', '빙결', 'frost', 6, 10, 25, 4, 2, '얼음 구체 범위 밖으로 이동', ['molten']),
  affix('arcane', '비전', 'arcane', 10, 12, 45, 5, 6, '회전 광선 사이 빈틈 유지', ['shielding']),
  affix('jailer', '속박', 'physical', 8, 14, 20, 9, 2.5, '이동기로 속박 해제', ['teleporter']),
  affix('waller', '장벽', 'physical', 9, 12, 15, 6, 5, '장벽 틈으로 빠져나가기', ['vortex']),
  affix('vortex', '소용돌이', 'arcane', 11, 13, 30, 8, 1, '끌려온 뒤 즉시 이동기 사용', ['waller']),
  affix('teleporter', '순간이동', 'arcane', 8, 7, 20, 10, 0.5, '이동 직후 방향 전환 대비', ['jailer']),
  affix('shielding', '보호막', 'holy', 12, 16, 50, 0, 4, '보호막이 꺼질 때 집중 공격', ['arcane']),
]);
const BY_ID = new Map(ELITE_AFFIXES.map((a) => [a.id, a]));
export const ELITE_TIERS = Object.freeze({
  elite: Object.freeze({ maxAffixes: 1, hpMulPct: 250, xpMulPct: 200 }),
  champion: Object.freeze({ maxAffixes: 2, hpMulPct: 400, xpMulPct: 300 }),
  rare: Object.freeze({ maxAffixes: 3, hpMulPct: 650, xpMulPct: 450 }),
});

export function validateAffix(input) {
  const a = snapshot(input);
  if (!a || Array.isArray(a)) return { ok: false, reason: 'affix-shape' };
  const spec = BY_ID.get(a.id);
  if (!spec) return { ok: false, reason: 'affix-unknown' };
  const keys = Object.keys(a).sort();
  const want = Object.keys(spec).sort();
  if (keys.length !== want.length || keys.some((k, i) => k !== want[i])) return { ok: false, reason: 'affix-fields' };
  if (!hasHangul(a.nameKo) || !hasHangul(a.counterplayKo)) return { ok: false, reason: 'affix-label' };
  if (!isInt(a.minLevel, 1, MAX_LEVEL) || !isNum(a.cooldownSec, 0.5, 60) ||
      !isNum(a.powerPct, 1, 100) || !isNum(a.radiusM, 0, 20) || !isNum(a.durationSec, 0.1, 30)) {
    return { ok: false, reason: 'affix-range' };
  }
  // Canonical spec must match exactly: tampered numbers/labels are rejected.
  for (const k of want) {
    if (k === 'incompatibleWith') {
      if (!Array.isArray(a[k]) || a[k].length !== spec[k].length || a[k].some((v, i) => v !== spec[k][i])) {
        return { ok: false, reason: 'affix-spec' };
      }
    } else if (a[k] !== spec[k]) return { ok: false, reason: 'affix-spec' };
  }
  return { ok: true, affix: spec };
}

export function validateCatalog(input = ELITE_AFFIXES) {
  const list = snapshot(input);
  if (!list || !Array.isArray(list) || list.length !== ELITE_AFFIXES.length) return { ok: false, reason: 'catalog-size' };
  const seen = new Set();
  for (const item of list) {
    const v = validateAffix(item);
    if (!v.ok) return v;
    if (seen.has(v.affix.id)) return { ok: false, reason: 'catalog-duplicate' };
    seen.add(v.affix.id);
  }
  for (const a of ELITE_AFFIXES) if (!seen.has(a.id)) return { ok: false, reason: 'catalog-missing' };
  // Incompatibility must be symmetric and reference known affixes.
  for (const a of ELITE_AFFIXES) {
    for (const other of a.incompatibleWith) {
      const o = BY_ID.get(other);
      if (!o || !o.incompatibleWith.includes(a.id)) return { ok: false, reason: 'catalog-incompatible' };
    }
  }
  return { ok: true, count: seen.size };
}

export function getAffix(id) {
  if (typeof id !== 'string') return null;
  return BY_ID.get(id) ?? null;
}
export function listAffixes() {
  return ELITE_AFFIXES.map((a) => ({ ...a, incompatibleWith: [...a.incompatibleWith] }));
}

// Plan an elite spawn: tier caps affix count, level gates each affix,
// duplicates and incompatible pairs are rejected (fail closed).
export function planEliteSpawn(input) {
  const s = snapshot(input);
  if (!s || Array.isArray(s)) return { ok: false, reason: 'spawn-shape' };
  const tier = ELITE_TIERS[s.tier];
  if (!tier || typeof s.tier !== 'string') return { ok: false, reason: 'tier-unknown' };
  if (!isInt(s.level, 1, MAX_LEVEL)) return { ok: false, reason: 'level-range' };
  if (!Array.isArray(s.affixIds) || s.affixIds.length < 1 || s.affixIds.length > tier.maxAffixes) {
    return { ok: false, reason: 'affix-count' };
  }
  const seen = new Set();
  const affixes = [];
  for (const id of s.affixIds) {
    const spec = typeof id === 'string' ? BY_ID.get(id) : undefined;
    if (!spec) return { ok: false, reason: 'affix-unknown' };
    if (seen.has(id)) return { ok: false, reason: 'affix-duplicate' };
    if (s.level < spec.minLevel) return { ok: false, reason: 'affix-level-gate', affixId: id, minLevel: spec.minLevel };
    for (const other of spec.incompatibleWith) {
      if (seen.has(other)) return { ok: false, reason: 'affix-incompatible', pair: [other, id] };
    }
    seen.add(id);
    // Deterministic scaling: +2% power per level above the gate, capped at +40%.
    const scalePct = Math.min(140, 100 + (s.level - spec.minLevel) * 2);
    affixes.push({
      id: spec.id, nameKo: spec.nameKo, element: spec.element,
      cooldownSec: spec.cooldownSec, radiusM: spec.radiusM, durationSec: spec.durationSec,
      powerPct: Math.round(spec.powerPct * scalePct) / 100,
      counterplayKo: spec.counterplayKo,
    });
  }
  return {
    ok: true, tier: s.tier, level: s.level, affixes,
    hpMulPct: tier.hpMulPct, xpMulPct: tier.xpMulPct,
    verification: VERIFICATION_LEVELS.MODULE_QA,
  };
}

// Plan one affix trigger. Cooldown and range are checked; a trigger inside
// cooldown or out of range never fires. No reward is minted here.
export function planAffixTrigger(input) {
  const s = snapshot(input);
  if (!s || Array.isArray(s)) return { ok: false, reason: 'trigger-shape' };
  const spec = typeof s.affixId === 'string' ? BY_ID.get(s.affixId) : undefined;
  if (!spec) return { ok: false, reason: 'affix-unknown' };
  if (!isNum(s.nowSec, 0, MAX_TIME_SEC)) return { ok: false, reason: 'time-range' };
  if (!(s.lastTriggerSec === null || isNum(s.lastTriggerSec, 0, MAX_TIME_SEC))) return { ok: false, reason: 'time-range' };
  if (s.lastTriggerSec !== null && s.lastTriggerSec > s.nowSec) return { ok: false, reason: 'time-order' };
  if (!isNum(s.distanceM, 0, 100)) return { ok: false, reason: 'distance-range' };
  if (s.targetAlive !== true) return { ok: false, reason: 'target-not-alive' };
  const nextAvailableSec = s.lastTriggerSec === null ? 0 : s.lastTriggerSec + spec.cooldownSec;
  if (s.nowSec < nextAvailableSec) {
    return { ok: false, reason: 'cooldown', nextAvailableSec, remainingSec: Math.round((nextAvailableSec - s.nowSec) * 1000) / 1000 };
  }
  // Self-buff (radius 0, shielding) ignores distance; others need target in radius.
  if (spec.radiusM > 0 && s.distanceM > spec.radiusM) {
    return { ok: false, reason: 'out-of-range', radiusM: spec.radiusM };
  }
  return {
    ok: true, affixId: spec.id, nameKo: spec.nameKo, element: spec.element,
    powerPct: spec.powerPct, radiusM: spec.radiusM, durationSec: spec.durationSec,
    counterplayKo: spec.counterplayKo,
    nextAvailableSec: s.nowSec + spec.cooldownSec,
    verification: VERIFICATION_LEVELS.MODULE_QA,
  };
}
