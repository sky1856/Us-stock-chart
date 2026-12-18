// 《잿빛 길드: 심연의 상인》 — 심연 보스 레이드 순수 모듈 (MUSE)
// 규칙: DOM 접근 없음, 내장 난수 금지, 상태 저장 없음(입력 -> 반환, 입력 불변).
// 난수는 인자 rng만 사용하며 두 형식을 모두 받는다:
//   1) 함수형: () => [0,1) 실수
//   2) 엔진형: { next: () => [0,1) 실수 }  (src/rng.js createRng 호환)
// 수치는 테스트 가설이며 닷 밸런스 기준표 확정 시 이 파일 안에서만 조정한다.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

// rng 두 형식에서 [0,1) 값 하나를 뽑는다. 유효한 rng가 없으면 null.
// (없는 rng를 0으로 취급하면 확률 판정이 항상 성공으로 기울므로 null로 구분한다.)
export function drawRng(rng) {
  const v = typeof rng === 'function' ? rng()
    : rng && typeof rng.next === 'function' ? rng.next()
    : NaN;
  return Number.isFinite(v) ? clamp(v, 0, 0.999999) : null;
}

// 페이즈 전환 기준 (남은 체력 비율). 경계값 포함: 정확히 70%면 2페이즈.
// 2페이즈 70%, 3페이즈 40%, 광폭화(4페이즈) 15% 이하 또는 enrageSec 경과.
export const PHASE_THRESHOLDS = Object.freeze([0.7, 0.4, 0.15]);
export const WEAKNESS_MULTIPLIER = 1.35;
export const ENRAGE_ATK_MULTIPLIER = 1.5;

// 예고 장판 패턴: telegraphSec 동안 장판이 예고된 뒤 coef 배율로 터진다.
// minPhase부터 패턴 풀에 들어간다.
const P = (id, name, minPhase, telegraphSec, shape, radius, coef) =>
  Object.freeze({ id, name, minPhase, telegraphSec, shape, radius, coef });

export const BOSSES = Object.freeze([
  {
    id: 'malaka', floor: 1, name: '해골 대주교 말라카',
    hp: 4200, atk: 38, def: 12, weakness: 'holy', enrageSec: 180,
    legendaryId: 'leg_bishop_crozier', repeatLegendaryChance: 0.12,
    patterns: [
      P('bone_nova', '뼈 폭발', 1, 2.2, 'circle', 4, 1.6),
      P('soul_chain', '영혼 사슬', 2, 1.8, 'line', 7, 1.3),
      P('grave_summon', '무덤 소환', 3, 3.0, 'summon', 0, 0),
    ],
  },
  {
    id: 'carmilla', floor: 2, name: '피의 백작 카르밀라',
    hp: 7600, atk: 54, def: 16, weakness: 'fire', enrageSec: 210,
    legendaryId: 'leg_blood_chalice', repeatLegendaryChance: 0.10,
    patterns: [
      P('blood_wave', '피의 파도', 1, 2.0, 'cone', 6, 1.8),
      P('crimson_mark', '진홍 표식', 2, 1.6, 'circle', 3, 2.1),
      P('bat_swarm', '박쥐 떼', 3, 2.6, 'circle', 8, 1.2),
    ],
  },
  {
    id: 'azgoras', floor: 3, name: '심연의 군주 아즈고라스',
    hp: 12800, atk: 76, def: 22, weakness: 'light', enrageSec: 240,
    legendaryId: 'leg_abyss_crown', repeatLegendaryChance: 0.08,
    patterns: [
      P('abyss_rift', '심연 균열', 1, 2.4, 'circle', 5, 2.2),
      P('salt_storm', '검은 소금 폭풍', 2, 3.0, 'circle', 9, 1.7),
      P('lord_judgement', '군주의 심판', 3, 2.0, 'line', 4, 2.8),
    ],
  },
].map((b) => Object.freeze({ ...b, patterns: Object.freeze(b.patterns) })));

const BY_ID = new Map(BOSSES.map((b) => [b.id, b]));
export const getBoss = (id) => BY_ID.get(id) || null;
export const bossForFloor = (floor) => BOSSES.find((b) => b.floor === floor) || null;

// 현재 페이즈 1~4. 체력 0 이하면 0(격파). 시간 광폭화는 체력과 무관하게 4.
export function phaseFor(bossId, hpRatio, elapsedSec = 0) {
  const b = getBoss(bossId);
  if (!b) return null;
  const r = clamp(num(hpRatio, 1), 0, 1);
  if (r <= 0) return 0;
  if (num(elapsedSec) >= b.enrageSec || r <= PHASE_THRESHOLDS[2]) return 4;
  if (r <= PHASE_THRESHOLDS[1]) return 3;
  if (r <= PHASE_THRESHOLDS[0]) return 2;
  return 1;
}

export function partyScaling(bossId, partySize = 1) {
  const b = getBoss(bossId);
  if (!b) return null;
  const n = clamp(Math.floor(num(partySize, 1)), 1, 5);
  return {
    partySize: n,
    hp: Math.round(b.hp * (1 + (n - 1) * 0.65)),
    atk: Math.round(b.atk * (1 + (n - 1) * 0.12)),
  };
}

export function createBossState(bossId, partySize = 1) {
  const scaled = partyScaling(bossId, partySize);
  if (!scaled) return null;
  return {
    bossId, partySize: scaled.partySize,
    hp: scaled.hp, maxHp: scaled.hp, atk: scaled.atk,
    phase: 1, elapsedSec: 0, defeated: false,
  };
}

// from 페이즈에서 to 페이즈까지 순서대로 거치는 페이즈 목록.
// 큰 피해로 기준을 여러 개 넘겨도 중간 페이즈를 건너뛰지 않고 전부 기록한다.
function crossedBetween(from, to) {
  const out = [];
  for (let p = from + 1; p <= to; p += 1) out.push(p);
  return out;
}

// 피해 적용. opts: { element, elapsedSec(이번 타격까지 흐른 시간) }
// 반환 state는 새 객체이며 입력 state는 바꾸지 않는다.
// 격파 시 phase=0, crossedPhases=[] — 죽은 보스의 페이즈 전환 연출/소환은
// 실행하지 않는다(원샷 격파는 페이즈를 건너뛰는 것이 정당하다).
// 살아남으면 넘긴 기준을 전부 crossedPhases에 순서대로 담아 호출자가
// 2->3->4 전환을 차례로 처리할 수 있게 한다.
export function applyBossDamage(state, damage, opts = {}) {
  if (!state || state.defeated) {
    return { state, dealt: 0, weaknessHit: false, crossedPhases: [], defeated: !!(state && state.defeated) };
  }
  const b = getBoss(state.bossId);
  if (!b) return { state, dealt: 0, weaknessHit: false, crossedPhases: [], defeated: false };
  const weaknessHit = !!opts.element && opts.element === b.weakness;
  const dealt = Math.max(0, Math.round(num(damage) * (weaknessHit ? WEAKNESS_MULTIPLIER : 1)));
  const hp = Math.max(0, num(state.hp) - dealt);
  const elapsedSec = num(state.elapsedSec) + Math.max(0, num(opts.elapsedSec));
  const maxHp = num(state.maxHp) > 0 ? num(state.maxHp) : b.hp;
  const defeated = hp <= 0;
  const phase = defeated ? 0 : phaseFor(b.id, hp / maxHp, elapsedSec);
  const crossedPhases = defeated ? [] : crossedBetween(state.phase || 1, phase);
  return {
    state: { ...state, hp, maxHp, elapsedSec, phase, defeated },
    dealt, weaknessHit, crossedPhases, defeated,
  };
}

// 시간 경과만으로 광폭화에 닿는 경우(피해 없음)도 페이즈 전환을 기록한다.
export function tickBoss(state, seconds = 1) {
  if (!state || state.defeated) return { state, crossedPhases: [], defeated: !!(state && state.defeated) };
  const b = getBoss(state.bossId);
  if (!b) return { state, crossedPhases: [], defeated: false };
  const elapsedSec = num(state.elapsedSec) + Math.max(0, num(seconds));
  const maxHp = num(state.maxHp) > 0 ? num(state.maxHp) : b.hp;
  const phase = phaseFor(b.id, num(state.hp) / maxHp, elapsedSec);
  return {
    state: { ...state, elapsedSec, phase },
    crossedPhases: crossedBetween(state.phase || 1, phase),
    defeated: false,
  };
}

// 해당 페이즈에서 쓸 수 있는 예고 장판 패턴 풀 (광폭화 4페이즈는 전체 풀).
export function patternPool(bossId, phase = 1) {
  const b = getBoss(bossId);
  if (!b) return [];
  const p = clamp(Math.floor(num(phase, 1)), 1, 4);
  return b.patterns.filter((pat) => pat.minPhase <= p);
}

// 다음 패턴 선택. rng가 있으면 추첨, 없으면 turn 순환(결정적).
// 반환값에 예고 정보(telegraphSec/shape/radius)와 광폭화 배율을 함께 담는다.
export function nextPattern(bossId, phase = 1, turn = 0, rng) {
  const pool = patternPool(bossId, phase);
  if (pool.length === 0) return null;
  const roll = rng === undefined ? null : drawRng(rng);
  const idx = roll !== null
    ? Math.floor(roll * pool.length)
    : Math.abs(Math.floor(num(turn))) % pool.length;
  const pat = pool[clamp(idx, 0, pool.length - 1)];
  const enraged = num(phase, 1) >= 4;
  return { ...pat, enraged, coef: enraged ? pat.coef * ENRAGE_ATK_MULTIPLIER : pat.coef };
}

export function patternDamage(bossId, patternId, phase = 1, atk) {
  const b = getBoss(bossId);
  if (!b) return null;
  const pat = b.patterns.find((p) => p.id === patternId);
  if (!pat) return null;
  const enraged = num(phase, 1) >= 4;
  const baseAtk = num(atk) > 0 ? num(atk) : b.atk;
  return Math.round(baseAtk * pat.coef * (enraged ? ENRAGE_ATK_MULTIPLIER : 1));
}

// 전설 드롭. 첫 클리어는 확정 지급이며 rng를 소비하지 않는다.
// 반복 클리어는 repeatLegendaryChance 확률 추첨 1회 — rng가 없으면
// 지급하지 않고 rng_required를 반환한다(없는 난수를 성공으로 치지 않음).
// opts: { firstClear } 또는 { clearCount(이번 클리어 포함 횟수) }, { rng }
export function legendaryDrop(bossId, opts = {}) {
  const b = getBoss(bossId);
  if (!b) return { granted: false, itemId: null, guaranteed: false, reason: 'unknown_boss' };
  const firstClear = opts.firstClear !== undefined
    ? !!opts.firstClear
    : num(opts.clearCount, 1) <= 1;
  if (firstClear) {
    return { granted: true, itemId: b.legendaryId, guaranteed: true, reason: 'first_clear' };
  }
  const roll = drawRng(opts.rng);
  if (roll === null) {
    return { granted: false, itemId: null, guaranteed: false, reason: 'rng_required' };
  }
  return roll < b.repeatLegendaryChance
    ? { granted: true, itemId: b.legendaryId, guaranteed: false, reason: 'repeat_roll', roll }
    : { granted: false, itemId: null, guaranteed: false, reason: 'repeat_roll', roll };
}

export function validateBossData() {
  const errors = [];
  const ids = new Set();
  for (const b of BOSSES) {
    if (ids.has(b.id)) errors.push(`duplicate boss id: ${b.id}`);
    ids.add(b.id);
    if (!(b.hp > 0 && b.atk > 0 && b.enrageSec > 0)) errors.push(`bad stats: ${b.id}`);
    if (!b.weakness || !b.legendaryId) errors.push(`missing weakness/legendary: ${b.id}`);
    if (!(b.repeatLegendaryChance > 0 && b.repeatLegendaryChance < 1)) {
      errors.push(`bad repeat chance: ${b.id}`);
    }
    if (b.patterns.length < 3) errors.push(`too few patterns: ${b.id}`);
    for (const pat of b.patterns) {
      if (!(pat.telegraphSec > 0)) errors.push(`pattern without telegraph: ${b.id}/${pat.id}`);
      if (pat.minPhase < 1 || pat.minPhase > 3) errors.push(`bad minPhase: ${b.id}/${pat.id}`);
    }
  }
  if (BOSSES.length !== 3) errors.push('expected 3 bosses (floors 1-3)');
  if ([1, 2, 3].some((f) => !bossForFloor(f))) errors.push('missing floor boss');
  return errors;
}
