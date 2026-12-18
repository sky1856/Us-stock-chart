// 파티 전술 명령 & 합동 콤보 모듈 (뮤즈, 블록 13) — 순수 함수만.
// 화면 접근·전역 난수 금지. 상태는 입력으로 받아 새 객체로 반환하고,
// 입력은 절대 변형하지 않는다. 난수는 함수 rng() 또는 {next()} 양쪽 호환.
//
// 닷 ACK(7833422253) 핵심: 콤보 추가 피해는 같은 전투 이벤트(eventId)당
// 정확히 1회만 들어간다. 유효한 평가는 성공/실패 굴림·쿨다운 차단·
// 콤보 없음 여부와 무관하게 eventId를 1회 소비하므로, 같은 이벤트를
// 다시 보내거나 저장→복원 후 재처리해도 재굴림으로 추가 피해를
// 다시 얻을 수 없다(멱등). 잘못된 입력(미지 스킬·eventId 누락·
// 잘못된 피해/턴)은 eventId를 소비하지 않고 입력 state를 같은 참조로
// 반환하며 난수도 소비하지 않는다.
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isPlainObject = v => !!v && typeof v === 'object' && !Array.isArray(v);

export function drawRng(rng) {
  const v = typeof rng === 'function' ? rng()
    : rng && typeof rng.next === 'function' ? rng.next() : NaN;
  return Number.isFinite(v) ? clamp(v, 0, 0.999999) : 0;
}

// ── 전술 스탠스 4종 ──────────────────────────────────────────────
// weights: 아군 AI 행동 가중치(공격/방어/치유/도주), 합계 1.
export const AI_ACTIONS = Object.freeze(['attack', 'defense', 'heal', 'flee']);

const stance = (id, name, weights, desc) =>
  Object.freeze({ id, name, weights: Object.freeze(weights), desc });

export const STANCES = Object.freeze([
  stance('vanguard', '선봉 돌격',
    { attack: 0.65, defense: 0.15, heal: 0.15, flee: 0.05 },
    '전열이 밀어붙인다. 공격 우선, 도주는 거의 없다.'),
  stance('rearguard', '후위 호위',
    { attack: 0.30, defense: 0.35, heal: 0.30, flee: 0.05 },
    '후위를 지킨다. 방어와 치유 비중이 높다.'),
  stance('boss_focus', '보스 집중',
    { attack: 0.55, defense: 0.20, heal: 0.20, flee: 0.05 },
    '한 대상에 화력을 모은다. 공격과 생존을 함께 챙긴다.'),
  stance('survival', '생존 우선',
    { attack: 0.20, defense: 0.30, heal: 0.30, flee: 0.20 },
    '살아서 돌아온다. 치유·방어·도주 비중이 가장 높다.'),
]);

const STANCE_BY_KEY = new Map();
for (const s of STANCES) { STANCE_BY_KEY.set(s.id, s); STANCE_BY_KEY.set(s.name, s); }
export const getStance = key => STANCE_BY_KEY.get(key) || null;

// 스탠스 가중치 복사본 반환(원본 오염 방지). 미지 스탠스면 null.
export function stanceWeights(key) {
  const s = getStance(key);
  return s ? { ...s.weights } : null;
}

// 상황 보정 가중치: context {hpRatio, allyHpRatio} (0~1, 생략 시 1).
// - 다친 아군이 없으면(allyHpRatio>=1) 치유 가중치를 공격/방어로 재배분.
// - 본인 체력이 낮을수록(<0.35) 도주·방어 비중을 끌어올린다.
// 반환 가중치 합계는 항상 1. 미지 스탠스면 null.
export function adjustedWeights(key, context = {}) {
  const base = stanceWeights(key);
  if (!base) return null;
  const ctx = isPlainObject(context) ? context : {};
  const hp = clamp(num(ctx.hpRatio, 1), 0, 1);
  const allyHp = clamp(num(ctx.allyHpRatio, 1), 0, 1);
  const w = { ...base };
  if (allyHp >= 1) {
    w.attack += w.heal * 0.6;
    w.defense += w.heal * 0.4;
    w.heal = 0;
  } else if (allyHp < 0.35) {
    const boost = w.attack * 0.5;
    w.attack -= boost;
    w.heal += boost;
  }
  if (hp < 0.35) {
    const shift = w.attack * (0.35 - hp) / 0.35 * 0.6;
    w.attack -= shift;
    w.flee += shift * 0.6;
    w.defense += shift * 0.4;
  }
  const total = AI_ACTIONS.reduce((sum, a) => sum + w[a], 0);
  for (const a of AI_ACTIONS) w[a] = total > 0 ? w[a] / total : 0;
  return w;
}

// 가중치로 AI 행동 1개 추첨. 미지 스탠스면 null이고 난수를 소비하지 않는다.
export function chooseAiAction(key, rng, context = {}) {
  const w = adjustedWeights(key, context);
  if (!w) return null;
  let roll = drawRng(rng);
  for (const a of AI_ACTIONS) {
    if (roll < w[a]) return a;
    roll -= w[a];
  }
  return AI_ACTIONS[AI_ACTIONS.length - 1];
}

// ── 합동 스킬 콤보 ──────────────────────────────────────────────
// 스킬 태그(속성/상태). 한국어 별칭도 받는다.
export const SKILL_TAGS = Object.freeze([
  'fire', 'explosion', 'stun', 'pierce', 'ice', 'lightning',
  'poison', 'bleed', 'holy', 'shadow', 'wind', 'earth',
]);
const TAG_ALIAS = Object.freeze({
  화염: 'fire', 폭발: 'explosion', 기절: 'stun', 관통: 'pierce',
  냉기: 'ice', 번개: 'lightning', 독: 'poison', 출혈: 'bleed',
  신성: 'holy', 그림자: 'shadow', 바람: 'wind', 대지: 'earth',
});
const KNOWN_TAGS = new Set(SKILL_TAGS);
export const normalizeTag = tag =>
  (typeof tag === 'string' && (KNOWN_TAGS.has(tag) ? tag : TAG_ALIAS[tag])) || null;

// bonusPct: 기본 피해 대비 추가 피해 비율. successRate: 발동 확률.
// cooldownTurns: 같은 콤보 재발동까지 필요한 턴 수.
const combo = (id, name, tags, bonusPct, successRate, cooldownTurns, desc) =>
  Object.freeze({ id, name, tags: Object.freeze(tags), bonusPct, successRate, cooldownTurns, desc });

export const COMBOS = Object.freeze([
  combo('firestorm', '화염 폭풍', ['fire', 'explosion'], 0.50, 0.85, 3, '화염이 폭발과 만나 폭풍이 된다.'),
  combo('armor_break', '방어 파쇄', ['stun', 'pierce'], 0.45, 0.90, 3, '기절한 적의 방어를 관통으로 부순다.'),
  combo('frost_thunder', '빙뢰 파쇄', ['ice', 'lightning'], 0.40, 0.85, 3, '얼어붙은 몸에 번개가 내리친다.'),
  combo('toxic_blast', '맹독 폭발', ['poison', 'fire'], 0.45, 0.80, 4, '독이 화염에 닿아 터진다.'),
  combo('hemorrhage', '과다 출혈', ['bleed', 'pierce'], 0.35, 0.90, 2, '관통이 출혈을 치명상으로 키운다.'),
  combo('judgment', '빛과 그림자', ['holy', 'shadow'], 0.55, 0.75, 4, '신성과 그림자가 충돌한다.'),
  combo('wildfire', '들불 확산', ['fire', 'wind'], 0.35, 0.90, 2, '바람이 화염을 번지게 한다.'),
  combo('quake_shatter', '대지 분쇄', ['earth', 'explosion'], 0.40, 0.85, 3, '폭발이 대지를 갈라놓는다.'),
]);
const COMBO_BY_ID = new Map(COMBOS.map(c => [c.id, c]));
export const getCombo = id => COMBO_BY_ID.get(id) || null;

// 스킬 입력 정규화: 'fire' | {tags:[...]} | {tag} | {element} | {status}.
// 반환 {id, tags} 또는 null(태그 없음/미지 태그 포함 시 엄격히 거부).
export function normalizeSkill(skill) {
  let raw = null;
  let id = null;
  if (typeof skill === 'string') raw = [skill];
  else if (isPlainObject(skill)) {
    id = typeof skill.id === 'string' && skill.id ? skill.id : null;
    if (Array.isArray(skill.tags)) raw = skill.tags;
    else raw = [skill.tag, skill.element, skill.status].filter(v => v != null);
  }
  if (!raw || raw.length === 0) return null;
  const tags = [];
  for (const t of raw) {
    const n = normalizeTag(t);
    if (!n) return null;
    if (!tags.includes(n)) tags.push(n);
  }
  return { id, tags };
}

// 두 스킬의 태그 교차 조합으로 콤보 찾기(순서 무관).
// 한 스킬이 두 태그를 모두 가져도 상대 스킬 태그와 짝이 맞아야 한다.
// 미지 스킬/콤보 없음이면 null.
export function findCombo(skillA, skillB) {
  const a = normalizeSkill(skillA);
  const b = normalizeSkill(skillB);
  if (!a || !b) return null;
  for (const c of COMBOS) {
    const [x, y] = c.tags;
    if ((a.tags.includes(x) && b.tags.includes(y))
      || (a.tags.includes(y) && b.tags.includes(x))) return c;
  }
  return null;
}

// 미리보기용 추가 피해(난수·상태 없음): 기본 피해 × bonusPct 반올림.
export function comboBonusPreview(comboId, baseDamage) {
  const c = getCombo(comboId);
  if (!c || !Number.isFinite(baseDamage) || baseDamage <= 0) return 0;
  return Math.round(baseDamage * c.bonusPct);
}

// ── 전술 상태와 콤보 정산 ───────────────────────────────────────
// state: {stance, processedEventIds: string[], cooldowns: {comboId: readyTurn}}
// 본체는 이 state를 전투 보상과 함께 한 번에 저장해야 멱등이 유지된다.
export function createTacticsState(stanceKey = 'vanguard') {
  const s = getStance(stanceKey);
  return {
    stance: s ? s.id : 'vanguard',
    processedEventIds: [],
    cooldowns: {},
  };
}

const normalizeEventId = v => {
  if (typeof v === 'string') return v.trim() ? v.trim() : null;
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return null;
};

// 저장본 정규화: 중복 eventId 제거, 알 수 없는 쿨다운 키/값 제거.
export function normalizeTacticsState(state) {
  const base = createTacticsState(isPlainObject(state) ? state.stance : undefined);
  if (!isPlainObject(state)) return base;
  const ids = Array.isArray(state.processedEventIds) ? state.processedEventIds : [];
  base.processedEventIds = [...new Set(ids.map(normalizeEventId).filter(Boolean))];
  const cd = isPlainObject(state.cooldowns) ? state.cooldowns : {};
  for (const [id, ready] of Object.entries(cd)) {
    if (COMBO_BY_ID.has(id) && Number.isFinite(ready)) {
      base.cooldowns[id] = Math.max(0, Math.floor(ready));
    }
  }
  return base;
}

export function validateTacticsState(state) {
  if (!isPlainObject(state)) return { ok: false, reason: 'not_object' };
  if (!getStance(state.stance)) return { ok: false, reason: 'unknown_stance' };
  if (!Array.isArray(state.processedEventIds)) return { ok: false, reason: 'bad_event_ids' };
  const ids = state.processedEventIds.map(normalizeEventId);
  if (ids.some(id => !id)) return { ok: false, reason: 'bad_event_id' };
  if (new Set(ids).size !== ids.length) return { ok: false, reason: 'duplicate_event_id' };
  if (!isPlainObject(state.cooldowns)) return { ok: false, reason: 'bad_cooldowns' };
  for (const [id, ready] of Object.entries(state.cooldowns)) {
    if (!COMBO_BY_ID.has(id) || !Number.isFinite(ready) || ready < 0) {
      return { ok: false, reason: 'bad_cooldown' };
    }
  }
  return { ok: true, reason: null };
}

// 스탠스 변경: 미지 스탠스면 입력 state 같은 참조 반환(무변경).
export function setStance(state, stanceKey) {
  const s = getStance(stanceKey);
  if (!s || !isPlainObject(state)) return state;
  if (state.stance === s.id) return state;
  return { ...normalizeTacticsState(state), stance: s.id };
}

const invalid = (state, reason) => ({
  ok: false, reason, state, combo: null, bonusDamage: 0,
  alreadyProcessed: false, onCooldown: false,
});

// 콤보 정산. event: {eventId, skillA, skillB, baseDamage, turn}
// 반환: {ok, reason, state, combo, bonusDamage, alreadyProcessed, onCooldown}
// - 잘못된 입력: ok:false, state 같은 참조, 난수 미소비, eventId 미소비.
// - 이미 처리된 eventId: ok:false/alreadyProcessed, state 같은 참조,
//   추가 피해 0, 난수 미소비. 스킬/피해를 바꿔 보내도 차단된다.
// - 유효한 평가: eventId를 소비한 새 state 반환. 콤보 없음/쿨다운/
//   발동 실패면 bonusDamage 0이지만 eventId는 소비된다(재굴림 차단).
// - 발동 성공: 성공 굴림 1회 + 피해 굴림(0.9~1.1배) 1회, 쿨다운 설정.
export function resolveCombo(state, event, rng) {
  if (!isPlainObject(state) || !isPlainObject(event)) return invalid(state, 'invalid_input');
  const eventId = normalizeEventId(event.eventId);
  if (!eventId) return invalid(state, 'missing_event_id');

  const current = normalizeTacticsState(state);
  if (current.processedEventIds.includes(eventId)) {
    return { ...invalid(state, 'already_processed'), alreadyProcessed: true };
  }

  const a = normalizeSkill(event.skillA);
  const b = normalizeSkill(event.skillB);
  if (!a || !b) return invalid(state, 'unknown_skill');
  if (a.id && a.id === b.id) return invalid(state, 'same_skill');
  if (!Number.isFinite(event.baseDamage) || event.baseDamage <= 0) {
    return invalid(state, 'invalid_damage');
  }
  if (!Number.isFinite(event.turn) || event.turn < 0) return invalid(state, 'invalid_turn');
  const turn = Math.floor(event.turn);

  // 여기부터 유효한 평가: eventId를 정확히 1회 소비한다.
  const next = {
    ...current,
    processedEventIds: [...current.processedEventIds, eventId],
    cooldowns: { ...current.cooldowns },
  };
  const found = findCombo(event.skillA, event.skillB);
  if (!found) {
    return {
      ok: true, reason: 'no_combo', state: next, combo: null,
      bonusDamage: 0, alreadyProcessed: false, onCooldown: false,
    };
  }
  const readyTurn = next.cooldowns[found.id] ?? 0;
  if (turn < readyTurn) {
    return {
      ok: true, reason: 'on_cooldown', state: next, combo: found,
      bonusDamage: 0, alreadyProcessed: false, onCooldown: true,
    };
  }
  if (drawRng(rng) >= found.successRate) {
    next.cooldowns[found.id] = turn + found.cooldownTurns;
    return {
      ok: true, reason: 'combo_failed', state: next, combo: found,
      bonusDamage: 0, alreadyProcessed: false, onCooldown: false,
    };
  }
  const variance = 0.9 + 0.2 * drawRng(rng);
  next.cooldowns[found.id] = turn + found.cooldownTurns;
  return {
    ok: true, reason: 'combo_triggered', state: next, combo: found,
    bonusDamage: Math.round(event.baseDamage * found.bonusPct * variance),
    alreadyProcessed: false, onCooldown: false,
  };
}
