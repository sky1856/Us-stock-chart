// GGG4: 1막 정예 몬스터 특수 접두사 8종 — 생성→발동 위력 일관 계약 통합본.
// 핵심 계약: 생성(planEliteSpawn) 시점에 레벨 스케일링으로 확정된 powerPct를
// 발동(planAffixTrigger)이 그대로 사용한다. 발동 단계에서 기본값(basePowerPct)으로
// 되돌아가는 경로는 없으며, 확정 위력이 없거나 재계산값과 다르면 fail-closed로 거부한다.
// 순수 ES module: DOM/Math.random 없음. 숫자 수치는 테스트 가설이다.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'main-game-integration-unverified',
  device: 'real-device-unverified',
});

export const AFFIX_CONTRACT_VERSION = 'ggg4-v48-1';
// 레벨당 위력 증가율: 게이트 레벨 초과 1레벨마다 +2% (예: 용암 Lv16 = 35 * 1.20 = 42)
export const POWER_SCALE_PER_LEVEL_PCT = 2;
export const MAX_ELITE_LEVEL = 30;

const TIERS = Object.freeze({
  elite: Object.freeze({ maxAffixes: 1, hpMulPct: 300 }),
  champion: Object.freeze({ maxAffixes: 2, hpMulPct: 450 }),
  rare: Object.freeze({ maxAffixes: 3, hpMulPct: 650 }),
});

// triggerKind: on-hit(타격 시) / aura(범위 내 대상) / threshold(체력 임계) / periodic(자기 주기)
export const ELITE_AFFIXES = Object.freeze([
  Object.freeze({ id: 'molten', nameKo: '용암', kind: 'fire', triggerKind: 'on-hit', minLevel: 6, basePowerPct: 35, maxPowerPct: 70, cooldownSec: 6, rangeM: 3, durationSec: 3, incompatibleWith: Object.freeze(['frost']) }),
  Object.freeze({ id: 'frost', nameKo: '냉기', kind: 'cold', triggerKind: 'aura', minLevel: 6, basePowerPct: 25, maxPowerPct: 50, cooldownSec: 8, rangeM: 5, durationSec: 2, incompatibleWith: Object.freeze(['molten']) }),
  Object.freeze({ id: 'lightning', nameKo: '번개', kind: 'lightning', triggerKind: 'on-hit', minLevel: 8, basePowerPct: 30, maxPowerPct: 60, cooldownSec: 5, rangeM: 7, durationSec: 0, incompatibleWith: Object.freeze([]) }),
  Object.freeze({ id: 'vampiric', nameKo: '흡혈', kind: 'blood', triggerKind: 'on-hit', minLevel: 8, basePowerPct: 20, maxPowerPct: 40, cooldownSec: 4, rangeM: 3, durationSec: 0, incompatibleWith: Object.freeze([]) }),
  Object.freeze({ id: 'splitting', nameKo: '분열', kind: 'summon', triggerKind: 'threshold', minLevel: 10, basePowerPct: 50, maxPowerPct: 80, cooldownSec: 30, rangeM: 0, durationSec: 0, hpThresholdPct: 50, incompatibleWith: Object.freeze(['barrier']) }),
  Object.freeze({ id: 'barrier', nameKo: '결계', kind: 'shield', triggerKind: 'periodic', minLevel: 10, basePowerPct: 30, maxPowerPct: 55, cooldownSec: 12, rangeM: 0, durationSec: 4, incompatibleWith: Object.freeze(['splitting']) }),
  Object.freeze({ id: 'berserk', nameKo: '광폭', kind: 'rage', triggerKind: 'threshold', minLevel: 12, basePowerPct: 40, maxPowerPct: 75, cooldownSec: 20, rangeM: 0, durationSec: 6, hpThresholdPct: 30, incompatibleWith: Object.freeze([]) }),
  Object.freeze({ id: 'silence', nameKo: '침묵', kind: 'curse', triggerKind: 'aura', minLevel: 12, basePowerPct: 15, maxPowerPct: 35, cooldownSec: 10, rangeM: 6, durationSec: 3, incompatibleWith: Object.freeze([]) }),
]);

const BY_ID = new Map(ELITE_AFFIXES.map((a) => [a.id, a]));

// --- 오염 입력 fail-closed 스냅샷 (descriptor만 읽고 getter는 실행하지 않음) ---
function snapshotObject(input, allowedKeys) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return null;
  const proto = Object.getPrototypeOf(input);
  if (proto !== Object.prototype && proto !== null) return null;
  if (Object.getOwnPropertySymbols(input).length > 0) return null;
  const desc = Object.getOwnPropertyDescriptors(input);
  const out = {};
  for (const key of Object.keys(desc)) {
    if (!allowedKeys.includes(key)) return null;
    const d = desc[key];
    if (!('value' in d) || d.enumerable !== true) return null; // 접근자/비열거 거부
    out[key] = d.value;
  }
  return out;
}

function snapshotArray(input, maxLen) {
  if (!Array.isArray(input) || input.length > maxLen) return null;
  if (Object.getOwnPropertySymbols(input).length > 0) return null;
  const desc = Object.getOwnPropertyDescriptors(input);
  const out = [];
  for (let i = 0; i < input.length; i++) {
    const d = desc[String(i)];
    if (!d || !('value' in d) || d.enumerable !== true) return null; // sparse/접근자 거부
    out.push(d.value);
  }
  for (const key of Object.keys(desc)) {
    if (key !== 'length' && !/^(0|[1-9]\d*)$/.test(key)) return null;
  }
  return out;
}

const isIntIn = (v, lo, hi) => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
const isNumIn = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const fail = (reason, extra = {}) => ({ ok: false, reason, ...extra });

// --- 카탈로그 ---
export function getAffix(id) {
  if (typeof id !== 'string') return null;
  const a = BY_ID.get(id);
  return a ? { ...a, incompatibleWith: [...a.incompatibleWith] } : null;
}

export function listAffixes() {
  return ELITE_AFFIXES.map((a) => ({ ...a, incompatibleWith: [...a.incompatibleWith] }));
}

const AFFIX_KEYS = ['id', 'nameKo', 'kind', 'triggerKind', 'minLevel', 'basePowerPct', 'maxPowerPct', 'cooldownSec', 'rangeM', 'durationSec', 'hpThresholdPct', 'incompatibleWith'];

export function validateAffix(input) {
  const a = snapshotObject(input, AFFIX_KEYS);
  if (!a) return fail('affix-shape');
  const canon = typeof a.id === 'string' ? BY_ID.get(a.id) : undefined;
  if (!canon) return fail('affix-unknown');
  const inc = snapshotArray(a.incompatibleWith, 8);
  if (!inc) return fail('affix-shape');
  const same = a.nameKo === canon.nameKo && a.kind === canon.kind && a.triggerKind === canon.triggerKind
    && a.minLevel === canon.minLevel && a.basePowerPct === canon.basePowerPct
    && a.maxPowerPct === canon.maxPowerPct && a.cooldownSec === canon.cooldownSec
    && a.rangeM === canon.rangeM && a.durationSec === canon.durationSec
    && a.hpThresholdPct === canon.hpThresholdPct
    && inc.length === canon.incompatibleWith.length
    && inc.every((v, i) => v === canon.incompatibleWith[i]);
  return same ? { ok: true, id: canon.id } : fail('affix-tampered');
}

export function validateCatalog(input = ELITE_AFFIXES) {
  const list = snapshotArray(input, 64);
  if (!list || list.length !== ELITE_AFFIXES.length) return fail('catalog-size');
  const seen = new Set();
  for (const item of list) {
    const v = validateAffix(item);
    if (!v.ok) return v;
    if (seen.has(v.id)) return fail('catalog-duplicate');
    seen.add(v.id);
  }
  return { ok: true, count: seen.size };
}

// 생성 시점 확정 위력: 단일 정본 계산식. 발동 검증도 같은 식으로 재계산해 대조한다.
export function scaledPowerPct(affixId, level) {
  const canon = typeof affixId === 'string' ? BY_ID.get(affixId) : undefined;
  if (!canon || !isIntIn(level, canon.minLevel, MAX_ELITE_LEVEL)) return null;
  const scaled = Math.round(canon.basePowerPct * (1 + (POWER_SCALE_PER_LEVEL_PCT / 100) * (level - canon.minLevel)));
  return Math.min(canon.maxPowerPct, scaled);
}

function makeInstance(canon, tier, level) {
  return Object.freeze({
    contractVersion: AFFIX_CONTRACT_VERSION,
    affixId: canon.id,
    nameKo: canon.nameKo,
    tier,
    level,
    basePowerPct: canon.basePowerPct,
    powerPct: scaledPowerPct(canon.id, level), // 생성 시 확정 — 발동이 이 값을 그대로 쓴다
    cooldownSec: canon.cooldownSec,
    rangeM: canon.rangeM,
    durationSec: canon.durationSec,
  });
}

const INSTANCE_KEYS = ['contractVersion', 'affixId', 'nameKo', 'tier', 'level', 'basePowerPct', 'powerPct', 'cooldownSec', 'rangeM', 'durationSec'];

// 발동 전 인스턴스 검증: 확정 위력이 재계산값과 정확히 같아야 한다.
// powerPct 누락/기본값 대체/위조는 모두 거부 (기본값 폴백 없음).
export function validateAffixInstance(input) {
  const inst = snapshotObject(input, INSTANCE_KEYS);
  if (!inst) return fail('instance-shape');
  const canon = typeof inst.affixId === 'string' ? BY_ID.get(inst.affixId) : undefined;
  if (!canon) return fail('affix-unknown');
  if (inst.contractVersion !== AFFIX_CONTRACT_VERSION) return fail('contract-version');
  if (typeof inst.tier !== 'string' || !Object.prototype.hasOwnProperty.call(TIERS, inst.tier)) return fail('tier-unknown');
  if (!isIntIn(inst.level, canon.minLevel, MAX_ELITE_LEVEL)) return fail('instance-level');
  const expected = scaledPowerPct(canon.id, inst.level);
  if (inst.powerPct !== expected) return fail('power-mismatch', { expectedPowerPct: expected });
  if (inst.nameKo !== canon.nameKo || inst.basePowerPct !== canon.basePowerPct
    || inst.cooldownSec !== canon.cooldownSec || inst.rangeM !== canon.rangeM
    || inst.durationSec !== canon.durationSec) return fail('instance-tampered');
  return { ok: true, affixId: canon.id, powerPct: expected };
}

// --- 생성 ---
export function planEliteSpawn(input) {
  const req = snapshotObject(input, ['tier', 'level', 'affixIds']);
  if (!req) return fail('spawn-shape');
  if (typeof req.tier !== 'string' || !Object.prototype.hasOwnProperty.call(TIERS, req.tier)) return fail('tier-unknown');
  if (!isIntIn(req.level, 1, MAX_ELITE_LEVEL)) return fail('level-range');
  const ids = snapshotArray(req.affixIds, 8);
  if (!ids) return fail('affix-shape');
  const tier = TIERS[req.tier];
  if (ids.length < 1 || ids.length > tier.maxAffixes) return fail('affix-count', { maxAffixes: tier.maxAffixes });
  const seen = new Set();
  const instances = [];
  for (const id of ids) {
    const canon = typeof id === 'string' ? BY_ID.get(id) : undefined;
    if (!canon) return fail('affix-unknown');
    if (seen.has(id)) return fail('affix-duplicate');
    seen.add(id);
    if (req.level < canon.minLevel) return fail('affix-level-gate', { affixId: id, minLevel: canon.minLevel });
    instances.push(makeInstance(canon, req.tier, req.level));
  }
  for (const inst of instances) {
    for (const bad of BY_ID.get(inst.affixId).incompatibleWith) {
      if (seen.has(bad)) return fail('affix-incompatible', { affixId: inst.affixId, conflictsWith: bad });
    }
  }
  return {
    ok: true,
    contractVersion: AFFIX_CONTRACT_VERSION,
    tier: req.tier,
    level: req.level,
    hpMulPct: tier.hpMulPct,
    affixes: instances,
    verification: VERIFICATION_LEVELS.module,
  };
}

export function validateSpawn(input) {
  const spawn = snapshotObject(input, ['ok', 'contractVersion', 'tier', 'level', 'hpMulPct', 'affixes', 'verification']);
  if (!spawn || spawn.ok !== true || spawn.contractVersion !== AFFIX_CONTRACT_VERSION) return fail('spawn-shape');
  const list = snapshotArray(spawn.affixes, 8);
  if (!list) return fail('affix-shape');
  const replanned = planEliteSpawn({ tier: spawn.tier, level: spawn.level, affixIds: list.map((i) => snapshotObject(i, INSTANCE_KEYS)?.affixId) });
  if (!replanned.ok) return replanned;
  if (spawn.hpMulPct !== replanned.hpMulPct || list.length !== replanned.affixes.length) return fail('spawn-tampered');
  for (let i = 0; i < list.length; i++) {
    const v = validateAffixInstance(list[i]);
    if (!v.ok) return v;
    if (list[i].tier !== spawn.tier || list[i].level !== spawn.level) return fail('spawn-tampered');
  }
  return { ok: true, count: list.length };
}

// --- 발동: 생성 시 확정된 powerPct를 그대로 반환한다 ---
export function planAffixTrigger(input) {
  const req = snapshotObject(input, ['instance', 'nowSec', 'lastTriggerSec', 'distanceM', 'targetAlive', 'casterAlive', 'hpPct']);
  if (!req) return fail('trigger-shape');
  const v = validateAffixInstance(req.instance);
  if (!v.ok) return v;
  const inst = snapshotObject(req.instance, INSTANCE_KEYS);
  const canon = BY_ID.get(inst.affixId);
  if (!isNumIn(req.nowSec, 0, 1e9)) return fail('time-range');
  if (!(req.lastTriggerSec === null || req.lastTriggerSec === undefined || isNumIn(req.lastTriggerSec, 0, 1e9))) return fail('time-range');
  if (typeof req.lastTriggerSec === 'number' && req.lastTriggerSec > req.nowSec) return fail('time-order');
  if (req.casterAlive !== true) return fail('caster-dead');
  if (canon.triggerKind === 'on-hit' || canon.triggerKind === 'aura') {
    if (req.targetAlive !== true) return fail('target-dead');
    if (!isNumIn(req.distanceM, 0, 1e4)) return fail('distance-range');
    if (req.distanceM > canon.rangeM) return fail('out-of-range', { rangeM: canon.rangeM });
  }
  if (canon.triggerKind === 'threshold') {
    if (!isNumIn(req.hpPct, 0, 100)) return fail('hp-range');
    if (req.hpPct > canon.hpThresholdPct) return fail('hp-threshold', { hpThresholdPct: canon.hpThresholdPct });
  }
  if (typeof req.lastTriggerSec === 'number') {
    const readyAt = req.lastTriggerSec + canon.cooldownSec;
    if (req.nowSec < readyAt) return fail('cooldown', { remainingSec: readyAt - req.nowSec, nextAvailableSec: readyAt });
  }
  return {
    ok: true,
    affixId: canon.id,
    nameKo: canon.nameKo,
    triggerKind: canon.triggerKind,
    powerPct: inst.powerPct, // 생성 확정값 그대로 — 기본값 재계산 없음
    durationSec: canon.durationSec,
    rangeM: canon.rangeM,
    triggeredAtSec: req.nowSec,
    nextAvailableSec: req.nowSec + canon.cooldownSec,
    verification: VERIFICATION_LEVELS.module,
  };
}

// 생성 결과에서 접두사를 골라 발동까지 잇는 통합 경로.
export function planSpawnAffixTrigger(input) {
  const req = snapshotObject(input, ['spawn', 'affixId', 'nowSec', 'lastTriggerSec', 'distanceM', 'targetAlive', 'casterAlive', 'hpPct']);
  if (!req) return fail('trigger-shape');
  const sv = validateSpawn(req.spawn);
  if (!sv.ok) return sv;
  const spawn = snapshotObject(req.spawn, ['ok', 'contractVersion', 'tier', 'level', 'hpMulPct', 'affixes', 'verification']);
  const list = snapshotArray(spawn.affixes, 8);
  const instance = list.find((i) => snapshotObject(i, INSTANCE_KEYS)?.affixId === req.affixId);
  if (!instance) return fail('affix-not-spawned');
  return planAffixTrigger({
    instance,
    nowSec: req.nowSec,
    lastTriggerSec: req.lastTriggerSec,
    distanceM: req.distanceM,
    targetAlive: req.targetAlive,
    casterAlive: req.casterAlive,
    hpPct: req.hpPct,
  });
}
