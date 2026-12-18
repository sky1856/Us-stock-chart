// 《잿빛 길드: 심연의 상인》 — 동료/용병 순수 데이터 모듈 (MUSE)
// 규칙: DOM 접근 없음, 난수는 인자 rng만 사용, 상태 저장 없음(입력 -> 반환).
// 본체 조립 시 초코가 state 연결을 맡는다. 수치는 테스트 가설이며
// 닷 밸런스 기준표 확정 시 이 파일 안에서만 조정한다.

export const AFFINITY_MAX = 100;
export const PARTY_MAX = 5;

export const NAMED_COMPANIONS = Object.freeze([
  {
    id: 'kaela', kind: 'named', name: '카엘라', title: '잿빛 검객',
    role: 'striker', aiType: 'aggressive',
    base: { hp: 120, mp: 30, atk: 18, def: 8, spd: 14 },
    growth: { hp: 14, mp: 3, atk: 2.4, def: 0.9, spd: 0.4 },
    skills: [
      { id: 'kaela_ash_slash', name: '잿빛 베기', kind: 'attack', mpCost: 6, cooldown: 0, power: 1.4 },
      { id: 'kaela_ember_step', name: '잔불 보법', kind: 'buff', mpCost: 10, cooldown: 3, power: 1.25 },
      { id: 'kaela_final_ember', name: '마지막 불씨', kind: 'attack', mpCost: 22, cooldown: 5, power: 2.6 },
    ],
    join: { minAffinity: 0, requiredFlag: 'act1_tavern_met', gold: 0 },
    affinity: { likes: ['combat_win', 'honest_trade'], dislikes: ['bribe', 'flee'] },
    joinLines: ['검은 빌려주지 않아. 다만, 네 길에 서는 건 허락하지.', '빚쟁이 상인이라. 마음에 들어. 나도 갚을 게 있거든.'],
    personalQuestId: 'kaela_ashen_oath',
  },
  {
    id: 'sera', kind: 'named', name: '세라', title: '심연을 듣는 연금술사',
    role: 'support', aiType: 'cautious',
    base: { hp: 88, mp: 70, atk: 11, def: 7, spd: 11 },
    growth: { hp: 9, mp: 8, atk: 1.5, def: 0.8, spd: 0.3 },
    skills: [
      { id: 'sera_salt_vial', name: '검은 소금 병', kind: 'attack', mpCost: 8, cooldown: 0, power: 1.2 },
      { id: 'sera_mend', name: '봉합의 향', kind: 'heal', mpCost: 14, cooldown: 2, power: 1.8 },
      { id: 'sera_abyss_echo', name: '심연의 메아리', kind: 'debuff', mpCost: 20, cooldown: 4, power: 0.7 },
    ],
    join: { minAffinity: 10, requiredFlag: 'act1_alchemist_met', gold: 0 },
    affinity: { likes: ['rumor_bought', 'relic_found'], dislikes: ['curse_ignored', 'reckless_trade'] },
    joinLines: ['소금이 속삭여요. 당신 장부에, 제 이름도 적어 주세요.', '저주는 계산할 수 있어요. 대가만 정확히 치르면요.'],
    personalQuestId: 'sera_black_salt',
  },
  {
    id: 'valen', kind: 'named', name: '발렌', title: '파문당한 성기사',
    role: 'tank', aiType: 'protective',
    base: { hp: 165, mp: 36, atk: 14, def: 15, spd: 8 },
    growth: { hp: 19, mp: 4, atk: 1.8, def: 1.6, spd: 0.2 },
    skills: [
      { id: 'valen_oath_shield', name: '맹세의 방패', kind: 'buff', mpCost: 8, cooldown: 2, power: 1.4 },
      { id: 'valen_judgement', name: '잿빛 심판', kind: 'attack', mpCost: 12, cooldown: 1, power: 1.5 },
      { id: 'valen_last_bastion', name: '최후의 보루', kind: 'buff', mpCost: 24, cooldown: 6, power: 2.0 },
    ],
    join: { minAffinity: 20, requiredFlag: 'act2_chapel_met', gold: 0 },
    affinity: { likes: ['escort_done', 'debt_paid'], dislikes: ['smuggling', 'bribe'] },
    joinLines: ['교단은 나를 버렸지만, 맹세는 아직 내 것이다.', '네 수레 뒤에 서겠다. 빚이든 괴물이든, 먼저 나를 지나야 한다.'],
    personalQuestId: 'valen_broken_oath',
  },
]);

export const MERCENARIES = Object.freeze([
  {
    id: 'pyromancer', kind: 'mercenary', name: '화염술사', title: '용병 화염술사',
    role: 'striker', aiType: 'aggressive',
    base: { hp: 82, mp: 64, atk: 17, def: 6, spd: 10 },
    growth: { hp: 8, mp: 7, atk: 2.2, def: 0.6, spd: 0.3 },
    skills: [{ id: 'merc_fireball', name: '화염구', kind: 'attack', mpCost: 12, cooldown: 1, power: 1.7 }],
    hire: { gold: 90, upkeepPerTurn: 12 },
    joinLines: ['불은 정직해요. 값만 치르면, 다 태워 드리죠.'],
  },
  {
    id: 'saint', kind: 'mercenary', name: '성녀', title: '순례 성녀',
    role: 'support', aiType: 'cautious',
    base: { hp: 92, mp: 66, atk: 9, def: 9, spd: 10 },
    growth: { hp: 10, mp: 7, atk: 1.1, def: 1.0, spd: 0.3 },
    skills: [{ id: 'merc_blessing', name: '축복', kind: 'heal', mpCost: 12, cooldown: 2, power: 1.6 }],
    hire: { gold: 100, upkeepPerTurn: 14 },
    joinLines: ['상처 입은 자 곁에 서는 것이 제 순례입니다.'],
  },
  {
    id: 'lancer', kind: 'mercenary', name: '창병', title: '용병 창병',
    role: 'striker', aiType: 'balanced',
    base: { hp: 118, mp: 24, atk: 15, def: 10, spd: 12 },
    growth: { hp: 13, mp: 2, atk: 2.0, def: 1.1, spd: 0.4 },
    skills: [{ id: 'merc_pierce', name: '관통 찌르기', kind: 'attack', mpCost: 7, cooldown: 1, power: 1.45 }],
    hire: { gold: 70, upkeepPerTurn: 9 },
    joinLines: ['창끝은 거짓말을 안 합니다. 계약서만 쓰시죠.'],
  },
  {
    id: 'marksman', kind: 'mercenary', name: '명사수', title: '용병 명사수',
    role: 'striker', aiType: 'cautious',
    base: { hp: 90, mp: 30, atk: 16, def: 7, spd: 15 },
    growth: { hp: 9, mp: 3, atk: 2.1, def: 0.7, spd: 0.5 },
    skills: [{ id: 'merc_deadeye', name: '저격', kind: 'attack', mpCost: 10, cooldown: 2, power: 1.9 }],
    hire: { gold: 85, upkeepPerTurn: 11 },
    joinLines: ['한 발이면 됩니다. 빗나가면 환불해 드리죠.'],
  },
  {
    id: 'shieldbearer', kind: 'mercenary', name: '방패병', title: '용병 방패병',
    role: 'tank', aiType: 'protective',
    base: { hp: 150, mp: 20, atk: 11, def: 14, spd: 7 },
    growth: { hp: 17, mp: 2, atk: 1.4, def: 1.5, spd: 0.2 },
    skills: [{ id: 'merc_wall', name: '방패벽', kind: 'buff', mpCost: 6, cooldown: 2, power: 1.35 }],
    hire: { gold: 75, upkeepPerTurn: 10 },
    joinLines: ['제 방패 뒤는 안전합니다. 그게 제 상품이죠.'],
  },
]);

const ALL = [...NAMED_COMPANIONS, ...MERCENARIES];

export function getCompanion(id) {
  return ALL.find((c) => c.id === id) || null;
}

export function listCompanions(kind) {
  if (!kind) return [...ALL];
  return ALL.filter((c) => c.kind === kind);
}

function clampLevel(level) {
  const n = Number.isFinite(level) ? Math.floor(level) : 1;
  return Math.min(30, Math.max(1, n));
}

// 레벨별 스탯: base + growth*(level-1), 정수 반올림. 입력 불변.
export function companionStatsAtLevel(id, level) {
  const c = getCompanion(id);
  if (!c) return null;
  const lv = clampLevel(level);
  const stats = {};
  for (const key of Object.keys(c.base)) {
    stats[key] = Math.round(c.base[key] + c.growth[key] * (lv - 1));
  }
  return { id: c.id, level: lv, ...stats };
}

export function affinityTier(points) {
  const p = Number.isFinite(points) ? points : 0;
  if (p >= 80) return 'bonded';
  if (p >= 50) return 'trusted';
  if (p >= 20) return 'friendly';
  if (p > 0) return 'acquainted';
  return 'stranger';
}

// 호감도 증감: 0..AFFINITY_MAX 클램프, 새 값 반환(입력 불변).
export function applyAffinity(current, delta, companionId) {
  const c = getCompanion(companionId);
  let d = Number.isFinite(delta) ? delta : 0;
  // 취향 태그는 호출측이 delta 부호로 반영하되, 여기서 배율은 두지 않는다.
  void c;
  const cur = Number.isFinite(current) ? current : 0;
  return Math.min(AFFINITY_MAX, Math.max(0, cur + d));
}

export function affinityDeltaForEvent(companionId, eventTag, baseDelta) {
  const c = getCompanion(companionId);
  const base = Number.isFinite(baseDelta) ? Math.abs(baseDelta) : 0;
  if (!c || c.kind !== 'named') return 0;
  if (c.affinity.likes.includes(eventTag)) return base;
  if (c.affinity.dislikes.includes(eventTag)) return -base;
  return 0;
}

// 합류/고용 가능 판정. ctx: {gold, partySize, affinityById, flags}
export function canJoin(id, ctx = {}) {
  const c = getCompanion(id);
  if (!c) return { ok: false, reason: 'unknown_companion' };
  const partySize = Number.isFinite(ctx.partySize) ? ctx.partySize : 0;
  if (partySize >= PARTY_MAX) return { ok: false, reason: 'party_full' };
  const gold = Number.isFinite(ctx.gold) ? ctx.gold : 0;
  if (c.kind === 'mercenary') {
    if (gold < c.hire.gold) return { ok: false, reason: 'not_enough_gold', need: c.hire.gold };
    return { ok: true, reason: 'hire', cost: c.hire.gold, upkeepPerTurn: c.hire.upkeepPerTurn };
  }
  const flags = ctx.flags || {};
  if (c.join.requiredFlag && !flags[c.join.requiredFlag]) {
    return { ok: false, reason: 'not_met', needFlag: c.join.requiredFlag };
  }
  const affinity = (ctx.affinityById && ctx.affinityById[id]) || 0;
  if (affinity < c.join.minAffinity) {
    return { ok: false, reason: 'affinity_low', need: c.join.minAffinity };
  }
  return { ok: true, reason: 'join', cost: 0 };
}

// 파티 전투력 지표(가설): 레벨 스탯 가중합. 밸런스 확정 전 비교용.
export function partyPower(members) {
  if (!Array.isArray(members)) return 0;
  let total = 0;
  for (const m of members) {
    const s = companionStatsAtLevel(m && m.id, m && m.level);
    if (!s) continue;
    total += s.hp * 0.2 + s.atk * 3 + s.def * 2 + s.spd + s.mp * 0.3;
  }
  return Math.round(total);
}

// rng 이중 형식 지원: 함수형 rng()와 엔진 형식 { next() } 모두 [0,1) 추첨 1회.
// 그 외 형식/비유한 값은 0으로 취급(결정론 유지).
function drawRng(rng) {
  let value;
  if (typeof rng === 'function') value = rng();
  else if (rng && typeof rng.next === 'function') value = rng.next();
  else return 0;
  return Number.isFinite(value) ? value : 0;
}

// AI 행동 선택(결정론): rng는 함수 또는 { next() } 객체 인자. 쿨다운/마나 부족
// 스킬 제외, aiType별 가중치로 선택. 쓸 스킬이 없으면 기본 공격.
export function chooseAiAction(id, battleCtx = {}, rng) {
  const c = getCompanion(id);
  if (!c) return null;
  const mp = Number.isFinite(battleCtx.mp) ? battleCtx.mp : 0;
  const cooldowns = battleCtx.cooldowns || {};
  const hpRatio = Number.isFinite(battleCtx.hpRatio) ? battleCtx.hpRatio : 1;
  const usable = c.skills.filter((s) => mp >= s.mpCost && !(cooldowns[s.id] > 0));
  if (usable.length === 0) return { skillId: 'basic_attack', kind: 'attack', power: 1 };
  const weight = (s) => {
    let w = s.power;
    if (c.aiType === 'aggressive' && s.kind === 'attack') w *= 1.6;
    if (c.aiType === 'protective' && s.kind === 'buff') w *= 1.6;
    if (c.aiType === 'cautious' && s.kind === 'heal') w *= hpRatio < 0.5 ? 2.2 : 0.4;
    if (c.aiType === 'balanced') w *= 1.1;
    return w;
  };
  const total = usable.reduce((sum, s) => sum + weight(s), 0);
  const roll = drawRng(rng) * total;
  let acc = 0;
  for (const s of usable) {
    acc += weight(s);
    if (roll < acc) return { skillId: s.id, kind: s.kind, power: s.power };
  }
  const last = usable[usable.length - 1];
  return { skillId: last.id, kind: last.kind, power: last.power };
}

export function validateCompanionData() {
  const errors = [];
  const ids = new Set();
  for (const c of ALL) {
    if (ids.has(c.id)) errors.push(`duplicate id: ${c.id}`);
    ids.add(c.id);
    for (const key of ['hp', 'mp', 'atk', 'def', 'spd']) {
      if (!(c.base[key] > 0)) errors.push(`${c.id} base.${key} must be > 0`);
      if (!(c.growth[key] >= 0)) errors.push(`${c.id} growth.${key} must be >= 0`);
    }
    if (!c.skills.length) errors.push(`${c.id} needs a skill`);
    for (const s of c.skills) {
      if (!(s.mpCost >= 0) || !(s.cooldown >= 0) || !(s.power > 0)) {
        errors.push(`${c.id} skill ${s.id} invalid numbers`);
      }
    }
    if (c.kind === 'mercenary' && !(c.hire.gold > 0 && c.hire.upkeepPerTurn >= 0)) {
      errors.push(`${c.id} hire invalid`);
    }
    if (!c.joinLines.length) errors.push(`${c.id} needs joinLines`);
  }
  if (NAMED_COMPANIONS.length !== 3) errors.push('named companions must be 3');
  if (MERCENARIES.length < 4 || MERCENARIES.length > 5) errors.push('mercenaries must be 4-5');
  return errors;
}
