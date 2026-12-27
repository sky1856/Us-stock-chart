/**
 * Dark Salt — Batch 11
 * bowstring_fx_policy_v1.js
 *
 * 활시위 8단계 등급 발광 & 불꽃 쉐이더 정책표 + setDraw(0..1) 곡선 계산기 (순수 ESM · 의존성 0 · import 0)
 * - BW-01 팔레트 정본: 일반 #6B6B6B · 고급 #C29B61 · 희귀 #3B82F6 · 영웅 #A855F7 · 세트 #10D97E · 전설 #F5C542 · 유니크 #FF6D1A · 신화 #E53935
 * - 일반~영웅: 발광 OFF / 세트: 에메랄드 중간 오라 / 전설·유니크·신화(이중 오라): 발광 ON + 노크 빛 + 화염 일렁임 파라미터
 * - glowIntensity 는 정책 maxGlowIntensity 상한으로 클램프 (flicker 가산 후에도 초과 금지)
 * - low perf guard: qualityTier 'low' 는 activeEmbers 를 MAX_EMBER_BUDGET_LOW 로 캡, 캡 적용 시 perfGuardApplied
 * - own data descriptor 검증, getter/Proxy(해지된 revoked Proxy 포함 전 경계)/타입 강제변환 fail-closed, Math.random 미사용
 */

export const MODULE_VERSION = '1.1.0';
export const MAX_EMBER_BUDGET_LOW = 6;
export const MAX_EMBER_BUDGET_HIGH = 24;

export const RARITY_IDS = Object.freeze([
  'common',
  'uncommon',
  'rare',
  'epic',
  'set',
  'legendary',
  'unique',
  'mythic',
]);

export const BOWSTRING_FX_POLICY = Object.freeze({
  common: Object.freeze({
    rarityId: 'common',
    nameKo: '일반',
    colorHex: '#6B6B6B',
    glowEnabled: false,
    dualAura: false,
    nockLightEnabled: false,
    auraLevel: 'none',
    baseGlowIntensity: 0,
    maxGlowIntensity: 0,
    flameFrequencyHz: 0,
    emberCount: 0,
    secondaryColorHex: null,
  }),
  uncommon: Object.freeze({
    rarityId: 'uncommon',
    nameKo: '고급',
    colorHex: '#C29B61',
    glowEnabled: false,
    dualAura: false,
    nockLightEnabled: false,
    auraLevel: 'none',
    baseGlowIntensity: 0,
    maxGlowIntensity: 0,
    flameFrequencyHz: 0,
    emberCount: 0,
    secondaryColorHex: null,
  }),
  rare: Object.freeze({
    rarityId: 'rare',
    nameKo: '희귀',
    colorHex: '#3B82F6',
    glowEnabled: false,
    dualAura: false,
    nockLightEnabled: false,
    auraLevel: 'none',
    baseGlowIntensity: 0,
    maxGlowIntensity: 0,
    flameFrequencyHz: 0,
    emberCount: 0,
    secondaryColorHex: null,
  }),
  epic: Object.freeze({
    rarityId: 'epic',
    nameKo: '영웅',
    colorHex: '#A855F7',
    glowEnabled: false,
    dualAura: false,
    nockLightEnabled: false,
    auraLevel: 'none',
    baseGlowIntensity: 0,
    maxGlowIntensity: 0,
    flameFrequencyHz: 0,
    emberCount: 0,
    secondaryColorHex: null,
  }),
  set: Object.freeze({
    rarityId: 'set',
    nameKo: '세트',
    colorHex: '#10D97E',
    glowEnabled: true,
    dualAura: false,
    nockLightEnabled: false,
    auraLevel: 'emerald_medium',
    baseGlowIntensity: 0.35,
    maxGlowIntensity: 0.72,
    flameFrequencyHz: 2.2,
    emberCount: 4,
    secondaryColorHex: null,
  }),
  legendary: Object.freeze({
    rarityId: 'legendary',
    nameKo: '전설',
    colorHex: '#F5C542',
    glowEnabled: true,
    dualAura: false,
    nockLightEnabled: true,
    auraLevel: 'high',
    baseGlowIntensity: 0.65,
    maxGlowIntensity: 1.25,
    flameFrequencyHz: 4.5,
    emberCount: 10,
    secondaryColorHex: '#FFF1A8',
  }),
  unique: Object.freeze({
    rarityId: 'unique',
    nameKo: '유니크',
    colorHex: '#FF6D1A',
    glowEnabled: true,
    dualAura: false,
    nockLightEnabled: true,
    auraLevel: 'very_high',
    baseGlowIntensity: 0.80,
    maxGlowIntensity: 1.50,
    flameFrequencyHz: 6.0,
    emberCount: 14,
    secondaryColorHex: '#FFB74D',
  }),
  mythic: Object.freeze({
    rarityId: 'mythic',
    nameKo: '신화',
    colorHex: '#E53935',
    glowEnabled: true,
    dualAura: true,
    nockLightEnabled: true,
    auraLevel: 'dual_mythic',
    baseGlowIntensity: 1.00,
    maxGlowIntensity: 1.95,
    flameFrequencyHz: 7.5,
    emberCount: 20,
    secondaryColorHex: '#FF8A80',
  }),
});

const FAIL = (error, detail = null) => Object.freeze({ ok: false, error, detail });

function safeIsPlainObject(value) {
  try {
    // Array.isArray 도 try 안에서: 해지된(revoked) Proxy 는 IsArray 에서 TypeError 를 던진다.
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function safeReadOwnData(obj, key) {
  try {
    if (obj === null || typeof obj !== 'object') return { ok: false, error: 'INVALID_OBJECT' };
    const desc = Object.getOwnPropertyDescriptor(obj, key);
    if (!desc) return { ok: true, exists: false, value: undefined };
    if ('get' in desc || 'set' in desc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    return { ok: true, exists: true, value: desc.value };
  } catch {
    return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
  }
}

function isStrictString(v, maxLen = 64) {
  return typeof v === 'string' && v.length > 0 && v.length <= maxLen && v.trim() === v;
}

function isStrictFiniteNumber(v, min = -Infinity, max = Infinity) {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}

export function getBowstringPolicy(rarityId) {
  if (!isStrictString(rarityId)) return FAIL('INVALID_RARITY_ID');
  if (!Object.prototype.hasOwnProperty.call(BOWSTRING_FX_POLICY, rarityId)) {
    return FAIL('UNKNOWN_RARITY_ID', rarityId);
  }
  const p = BOWSTRING_FX_POLICY[rarityId];
  return Object.freeze({ ok: true, policy: Object.freeze({ ...p }) });
}

export function evaluateBowstringDraw(rawInput) {
  if (!safeIsPlainObject(rawInput)) return FAIL('INVALID_INPUT');
  const rarityRead = safeReadOwnData(rawInput, 'rarityId');
  const drawRead = safeReadOwnData(rawInput, 'draw');
  const qualityRead = safeReadOwnData(rawInput, 'qualityTier');
  const timeSecRead = safeReadOwnData(rawInput, 'elapsedSec');
  if (!rarityRead.ok) return FAIL(rarityRead.error);
  if (!drawRead.ok) return FAIL(drawRead.error);
  if (!qualityRead.ok) return FAIL(qualityRead.error);
  if (!timeSecRead.ok) return FAIL(timeSecRead.error);

  if (!rarityRead.exists || !isStrictString(rarityRead.value)) return FAIL('INVALID_RARITY_ID');
  const rarityId = rarityRead.value;
  if (!Object.prototype.hasOwnProperty.call(BOWSTRING_FX_POLICY, rarityId)) {
    return FAIL('UNKNOWN_RARITY_ID', rarityId);
  }

  if (!drawRead.exists || !isStrictFiniteNumber(drawRead.value, 0, 1)) {
    return FAIL('INVALID_DRAW_RATIO');
  }
  const draw = drawRead.value;

  const qualityTier = qualityRead.exists ? qualityRead.value : 'high';
  if (qualityTier !== 'low' && qualityTier !== 'high') return FAIL('INVALID_QUALITY_TIER');

  const elapsedSec = timeSecRead.exists ? timeSecRead.value : 0;
  if (!isStrictFiniteNumber(elapsedSec, 0, 1_000_000)) return FAIL('INVALID_ELAPSED_SEC');

  const policy = BOWSTRING_FX_POLICY[rarityId];
  // 시위 장력은 모든 등급에서 비선형 ease-out 곡선으로 계산
  const tension = Number((1 - Math.pow(1 - draw, 2)).toFixed(4));
  const stringPullCm = Number((draw * 68).toFixed(2));

  if (!policy.glowEnabled) {
    return Object.freeze({
      ok: true,
      rarityId,
      colorHex: policy.colorHex,
      secondaryColorHex: null,
      draw,
      tension,
      stringPullCm,
      glowEnabled: false,
      dualAura: false,
      nockLightEnabled: false,
      auraLevel: policy.auraLevel,
      glowIntensity: 0,
      nockLightIntensity: 0,
      flameFlicker: 0,
      activeEmbers: 0,
      perfGuardApplied: false,
    });
  }

  const drawCurve = Math.pow(draw, 1.35);
  const rawGlow = policy.baseGlowIntensity + (policy.maxGlowIntensity - policy.baseGlowIntensity) * drawCurve;
  const flickerWave = Math.sin(elapsedSec * policy.flameFrequencyHz * Math.PI * 2);
  const flameFlicker = Number((0.08 * flickerWave * (0.4 + 0.6 * draw)).toFixed(4));
  const glowIntensity = Number(Math.min(policy.maxGlowIntensity, Math.max(0, rawGlow + flameFlicker)).toFixed(4));
  const nockLightIntensity = policy.nockLightEnabled
    ? Number((0.25 + 1.15 * drawCurve + Math.max(0, flameFlicker * 0.5)).toFixed(4))
    : 0;

  const emberCap = qualityTier === 'low' ? MAX_EMBER_BUDGET_LOW : MAX_EMBER_BUDGET_HIGH;
  const targetEmbers = Math.round(policy.emberCount * (0.35 + 0.65 * draw));
  const activeEmbers = Math.min(emberCap, targetEmbers);
  const perfGuardApplied = targetEmbers > emberCap;

  return Object.freeze({
    ok: true,
    rarityId,
    colorHex: policy.colorHex,
    secondaryColorHex: policy.secondaryColorHex,
    draw,
    tension,
    stringPullCm,
    glowEnabled: true,
    dualAura: policy.dualAura,
    nockLightEnabled: policy.nockLightEnabled,
    auraLevel: policy.auraLevel,
    glowIntensity,
    nockLightIntensity,
    flameFlicker,
    activeEmbers,
    perfGuardApplied,
  });
}

export function setDraw(rarityId, draw, opts = {}) {
  if (!safeIsPlainObject(opts)) return FAIL('INVALID_OPTIONS');
  const q = safeReadOwnData(opts, 'qualityTier');
  const t = safeReadOwnData(opts, 'elapsedSec');
  if (!q.ok) return FAIL(q.error);
  if (!t.ok) return FAIL(t.error);
  const payload = { rarityId, draw };
  if (q.exists) payload.qualityTier = q.value;
  if (t.exists) payload.elapsedSec = t.value;
  return evaluateBowstringDraw(payload);
}
