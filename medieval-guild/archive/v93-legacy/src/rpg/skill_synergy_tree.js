// medieval-guild/src/rpg/skill_synergy_tree.js
// 모듈 T — 4직업 × 3갈래 스킬 트리 + 디아블로2식 시너지 판정 엔진 (순수 ES 모듈).
// DOM·Math.random 금지. 난수는 함수 또는 { next() } 로 주입받는다.
//
// 핵심 규칙 (DOT 7843989788):
// 1) 시너지는 "직접 투자한 포인트(hard point)"만 기준으로 계산한다.
//    장비·부적의 올스킬(+all skills)이나 다른 시너지로 올라간 수치는
//    시너지 계산에 다시 투입되지 않는다 (재귀·복리 누적 없음).
// 2) 파생 보너스(시너지 %, 패시브, 유효 피해/마나)는 상태에 저장하지 않고
//    매번 직접 투자 원장에서 파생 계산한다. 따라서 초기화·재배분 후에는
//    Q 투사체 기준 피해/마나와 기존 패시브가 원래 값으로 정확히 돌아오며,
//    중복 누적이 구조적으로 불가능하다.
// 3) 장비 올스킬은 직접 투자 1 이상인 스킬의 유효 레벨만 올린다.
//    0포인트 스킬을 해금하지 못하고, 선행 조건·시너지 기준이 되지 못한다.
// 4) 은화 잔액은 입력 숫자를 그대로 보관한다(예: 287.2089609). 배분·지급처럼
//    은화를 건드리지 않는 연산은 잔액을 비트 단위 그대로 두고, 초기화 비용·
//    은화 지급처럼 실제로 움직이는 금액만 십진 문자열 BigInt 연산으로 정확히
//    더하고 빼서 잔액의 소수 자릿수가 반올림·절삭 없이 남는다. 센트 환산은
//    비용 표시용 파생값일 뿐 잔액 저장에 쓰지 않는다.
// 5) 모든 변경 연산은 opId 멱등 원장을 거친다. 같은 opId+같은 내용 재전송은
//    중복으로 무시하고, 같은 opId+다른 내용은 충돌로 거부한다.
//    저장/재로드(export/import) 후에도 원장이 유지되어 재전송이 차단된다.
//
// 수치는 테스트 가설이며 밸런스 확정 시 조정한다. 기존 파일은 수정하지 않는다.

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => Number.isInteger(v);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const SKILL_TREE_SCHEMA = 'skill-synergy-tree-v1';
export const MAX_RANK = 20;
export const MAX_LEVEL = 99;
export const MAX_GRANTED_POINTS = 200;
export const MAX_BONUS_LEVELS = 30; // 장비+부적 올스킬 합산 상한
export const MAX_SYNERGY_PCT = 300; // 시너지 총합 상한(%)
export const TIER_REQUIRED_LEVELS = Object.freeze([1, 6, 12, 18]);

// RNG: 함수 또는 { next() } 양쪽 호환. 누락·예외·비숫자·[0,1) 밖은 null 거부.
export function drawRng(rng) {
  let v;
  try {
    v = typeof rng === 'function' ? rng()
      : rng && typeof rng.next === 'function' ? rng.next() : NaN;
  } catch { return null; }
  return isNum(v) && v >= 0 && v < 1 ? v : null;
}
// 시드 RNG (mulberry32 계열). 같은 시드 → 같은 수열.
export function createRng(seed) {
  let s = (isNum(seed) ? seed >>> 0 : 0) || 0x9e3779b9;
  return {
    state() { return s >>> 0; },
    restore(v) { s = (isNum(v) ? v >>> 0 : 0) || 0x9e3779b9; },
    next() {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}

// 직업 4종 — Q(projectile_skills) CLASS_IDS와 동일 표기.
export const CLASS_IDS = Object.freeze(['warrior', 'fire_mage', 'shadow_assassin', 'archer']);
export const CLASS_NAMES = Object.freeze({
  warrior: '전사', fire_mage: '화염 마법사', shadow_assassin: '그림자 암살자', archer: '궁수',
});

// 갈래 정의: [branchId, 갈래명, 패시브 스탯, 패시브 랭크당, 스킬명 t1..t4, Q 투사체 id(t1)]
// t1은 Q 투사체 스킬과 연결되고, t2는 패시브, t3·t4는 액티브다.
const BRANCH_DEFS = {
  warrior: [
    ['blade', '검술', 'atkPct', 0.01, ['투척 도끼', '검의 호흡', '회전 베기', '천둥 강타'], 'warrior_throwing_axe'],
    ['guard', '수호', 'def', 1.5, ['검기 파동', '철벽 자세', '방패 돌격', '불굴의 맹세'], 'warrior_crescent_wave'],
    ['warlord', '전쟁군주', 'hp', 6, ['단검 부채', '전장의 함성', '파쇄 일격', '군주의 처형'], 'warrior_dagger_fan'],
  ],
  fire_mage: [
    ['flame', '화염', 'firePct', 0.012, ['화염구', '잔불 심장', '화염 폭발', '대화재'], 'fire_mage_fireball'],
    ['inferno', '지옥불', 'mpRegen', 0.4, ['화염 창', '용암 혈관', '지옥불 비', '심연의 문'], 'fire_mage_flame_lances'],
    ['ember', '잔불', 'critPct', 0.004, ['유성 파편', '재의 장막', '불씨 연쇄', '초신성'], 'fire_mage_meteor_shard'],
  ],
  shadow_assassin: [
    ['venom', '독', 'poisonPct', 0.012, ['독침', '독성 체질', '맹독 폭발', '역병의 왕'], 'shadow_poison_dart'],
    ['shadow', '그림자', 'movePct', 0.008, ['그림자 부채칼', '그림자 걸음', '환영 분신', '밤의 지배자'], 'shadow_fan_blades'],
    ['assassination', '암살', 'critPct', 0.005, ['관통 독창', '급소 간파', '그림자 처형', '죽음의 선고'], 'shadow_venom_piercer'],
  ],
  archer: [
    ['marksmanship', '사격술', 'atkPct', 0.01, ['관통 화살', '매의 눈', '속사', '하늘 꿰뚫기'], 'archer_piercing_arrow'],
    ['survival', '생존', 'hp', 5, ['다중 사격', '야생의 감각', '덫 사격', '불사조의 깃털'], 'archer_multishot'],
    ['elemental', '원소화살', 'coldPct', 0.012, ['빙결 화살', '서리 호흡', '폭풍 화살', '절대영도'], 'archer_frost_arrow'],
  ],
};

const TIER_BASE = [ // [기본 피해, 기본 마나, 발동 확률/랭크]
  [10, 5, 0.005], [0, 0, 0], [18, 9, 0.01], [30, 16, 0.015],
];
const skillIdOf = (classId, branchId, tier) => `${classId}_${branchId}_t${tier}`;

function buildSkills() {
  const skills = [];
  for (const classId of CLASS_IDS) {
    const branches = BRANCH_DEFS[classId];
    branches.forEach(([branchId, branchName, passiveStat, passivePerRank, names, projectileId], bi) => {
      const nextBranchId = branches[(bi + 1) % branches.length][0];
      for (let tier = 1; tier <= 4; tier += 1) {
        const id = skillIdOf(classId, branchId, tier);
        const [baseDamage, baseManaCost, procChancePerRank] = TIER_BASE[tier - 1];
        // 시너지: 출처 스킬의 직접 투자 랭크당 %. 자기 자신은 출처가 될 수 없다.
        const synergies = [];
        if (tier === 1) synergies.push({ fromSkillId: skillIdOf(classId, branchId, 3), perRankPct: 2 });
        if (tier === 2) synergies.push({ fromSkillId: skillIdOf(classId, branchId, 1), perRankPct: 1 });
        if (tier === 3) {
          synergies.push({ fromSkillId: skillIdOf(classId, branchId, 1), perRankPct: 4 });
          synergies.push({ fromSkillId: skillIdOf(classId, branchId, 2), perRankPct: 2 });
        }
        if (tier === 4) {
          synergies.push({ fromSkillId: skillIdOf(classId, branchId, 3), perRankPct: 3 });
          synergies.push({ fromSkillId: skillIdOf(classId, nextBranchId, 1), perRankPct: 3 });
        }
        skills.push(Object.freeze({
          id,
          classId,
          branchId,
          branchName,
          tier,
          nameKo: names[tier - 1],
          kind: tier === 2 ? 'passive' : 'active',
          maxRank: MAX_RANK,
          requiredLevel: TIER_REQUIRED_LEVELS[tier - 1],
          prerequisites: Object.freeze(tier === 1 ? []
            : [Object.freeze({ skillId: skillIdOf(classId, branchId, tier - 1), rank: 1 })]),
          synergies: Object.freeze(synergies.map((s) => Object.freeze(s))),
          baseDamage,
          baseManaCost,
          procChancePerRank,
          passive: tier === 2 ? Object.freeze({ stat: passiveStat, perRank: passivePerRank }) : null,
          projectileSkillId: tier === 1 ? projectileId : null,
        }));
      }
    });
  }
  return Object.freeze(skills);
}

export const SKILLS = buildSkills();
const BY_ID = new Map(SKILLS.map((s) => [s.id, s]));
export const SKILL_BY_ID = Object.freeze(Object.fromEntries(SKILLS.map((s) => [s.id, s])));
export const BRANCHES = Object.freeze(CLASS_IDS.flatMap((classId) => BRANCH_DEFS[classId].map(
  ([branchId, branchName]) => Object.freeze({ classId, branchId, nameKo: branchName }),
)));

export function getSkill(skillId) {
  return typeof skillId === 'string' ? BY_ID.get(skillId) || null : null;
}
export function listSkills(classId, branchId) {
  return SKILLS.filter((s) => (classId == null || s.classId === classId)
    && (branchId == null || s.branchId === branchId));
}

// --- 은화 (소수 보존) -------------------------------------------------------
// 잔액은 센트로 환산해 저장하지 않는다. 287.2089609 같은 잔액이 invalid_silver로
// 거부되거나 287.21/287.208961로 바뀌면 안 된다. 덧셈·뺄셈·비교는 십진 표기를
// BigInt로 맞춰 수행해 소수 자릿수를 정확히 보존한다.
export const MAX_SILVER = 1e15;
export function isValidSilver(silver) {
  return isNum(silver) && silver >= 0 && silver <= MAX_SILVER;
}
function parseDecimal(v) {
  const m = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(v));
  if (!m) return null;
  let digits = (m[2] + (m[3] || '')).replace(/^0+(?=\d)/, '');
  let scale = (m[3] || '').length - (m[4] ? Number(m[4]) : 0);
  if (scale < 0) { digits += '0'.repeat(-scale); scale = 0; }
  const n = BigInt(digits);
  return { value: m[1] === '-' ? -n : n, scale };
}
function decimalToNumber(value, scale) {
  const neg = value < 0n;
  let digits = (neg ? -value : value).toString().padStart(scale + 1, '0');
  if (scale > 0) digits = `${digits.slice(0, -scale)}.${digits.slice(-scale)}`;
  return Number(`${neg ? '-' : ''}${digits}`);
}
function addDecimal(a, b) { // b는 음수도 가능 (차감)
  const pa = parseDecimal(a); const pb = parseDecimal(b);
  if (!pa || !pb) return null;
  const scale = Math.max(pa.scale, pb.scale);
  const sum = pa.value * 10n ** BigInt(scale - pa.scale)
    + pb.value * 10n ** BigInt(scale - pb.scale);
  return decimalToNumber(sum, scale);
}
export const addSilverExact = (balance, amount) => addDecimal(balance, amount);
export const subtractSilverExact = (balance, cost) => (
  cost === 0 ? balance : addDecimal(balance, -cost));
function silverLessThan(balance, cost) {
  const pa = parseDecimal(balance); const pb = parseDecimal(cost);
  if (!pa || !pb) return balance < cost;
  const scale = Math.max(pa.scale, pb.scale);
  return pa.value * 10n ** BigInt(scale - pa.scale)
    < pb.value * 10n ** BigInt(scale - pb.scale);
}
// 센트 환산(파생 표시용): 센트 단위로 정확히 떨어지는 값만 정수 센트로 돌려준다.
// 잔액 자체의 유효성과는 무관하다(287.2089609는 유효한 잔액이지만 센트로는 null).
export function silverToCents(silver) {
  if (!isNum(silver) || silver < 0) return null;
  const cents = Math.round(silver * 100);
  if (Math.abs(silver * 100 - cents) > 1e-6) return null;
  if (!Number.isSafeInteger(cents)) return null;
  return cents;
}
export const centsToSilver = (cents) => cents / 100;
// 잔액의 센트 환산 파생값. 소수 센트(예: 28720.89609)도 십진 정확히 돌려준다.
function silverCentsOf(silver) {
  const p = parseDecimal(silver);
  if (!p) return silver * 100;
  return decimalToNumber(p.value * 100n, p.scale);
}
// 초기화 비용: 기본 10.25 + 환급 포인트당 0.35 + 초기화 횟수당 5.15 (은화).
export function respecCostCents(refundedPoints, respecCount) {
  if (!isInt(refundedPoints) || refundedPoints < 0 || !isInt(respecCount) || respecCount < 0) return null;
  return 1025 + 35 * refundedPoints + 515 * respecCount;
}

// --- 상태 -------------------------------------------------------------------
function validOpId(opId) {
  return typeof opId === 'string' && opId.length >= 1 && opId.length <= 80
    && !DANGEROUS_KEYS.has(opId);
}
const spentOf = (invested) => Object.values(invested).reduce((a, b) => a + b, 0);

export function createState(opts = {}) {
  if (!opts || typeof opts !== 'object' || Array.isArray(opts)) {
    return { ok: false, reason: 'invalid_options', state: null };
  }
  const { classId, level = 1, silver = 0 } = opts;
  const skillPoints = opts.skillPoints === undefined ? Math.max(0, level - 1) : opts.skillPoints;
  if (!CLASS_IDS.includes(classId)) return { ok: false, reason: 'unknown_class', state: null };
  if (!isInt(level) || level < 1 || level > MAX_LEVEL) {
    return { ok: false, reason: 'invalid_level', state: null };
  }
  if (!isInt(skillPoints) || skillPoints < 0 || skillPoints > MAX_GRANTED_POINTS) {
    return { ok: false, reason: 'invalid_skill_points', state: null };
  }
  if (!isValidSilver(silver)) return { ok: false, reason: 'invalid_silver', state: null };
  return {
    ok: true,
    state: {
      schema: SKILL_TREE_SCHEMA,
      classId,
      level,
      grantedPoints: skillPoints,
      invested: {},
      silver: silver === 0 ? 0 : silver,
      respecCount: 0,
      ops: {},
    },
  };
}

export function validateState(state) {
  const errors = [];
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    return { ok: false, errors: ['not_object'] };
  }
  for (const k of Object.keys(state)) {
    if (DANGEROUS_KEYS.has(k)) errors.push(`dangerous_key:${k}`);
  }
  const allowed = ['schema', 'classId', 'level', 'grantedPoints', 'invested', 'silver', 'respecCount', 'ops'];
  for (const k of Object.keys(state)) if (!allowed.includes(k)) errors.push(`unknown_key:${k}`);
  if (state.schema !== SKILL_TREE_SCHEMA) errors.push('bad_schema');
  if (!CLASS_IDS.includes(state.classId)) errors.push('unknown_class');
  if (!isInt(state.level) || state.level < 1 || state.level > MAX_LEVEL) errors.push('bad_level');
  if (!isInt(state.grantedPoints) || state.grantedPoints < 0
    || state.grantedPoints > MAX_GRANTED_POINTS) errors.push('bad_granted_points');
  if (!isValidSilver(state.silver)) errors.push('bad_silver');
  if (!isInt(state.respecCount) || state.respecCount < 0) errors.push('bad_respec_count');
  if (!state.invested || typeof state.invested !== 'object' || Array.isArray(state.invested)) {
    errors.push('bad_invested');
  } else {
    for (const [skillId, rank] of Object.entries(state.invested)) {
      if (DANGEROUS_KEYS.has(skillId)) { errors.push(`dangerous_key:${skillId}`); continue; }
      const skill = getSkill(skillId);
      if (!skill) { errors.push(`unknown_skill:${skillId}`); continue; }
      if (skill.classId !== state.classId) errors.push(`wrong_class_skill:${skillId}`);
      if (!isInt(rank) || rank < 1 || rank > skill.maxRank) errors.push(`bad_rank:${skillId}`);
      if (isInt(state.level) && skill.requiredLevel > state.level) {
        errors.push(`level_too_low:${skillId}`);
      }
      for (const pre of skill.prerequisites) {
        if (!isInt(state.invested[pre.skillId]) || state.invested[pre.skillId] < pre.rank) {
          errors.push(`missing_prerequisite:${skillId}`);
        }
      }
    }
    if (isInt(state.grantedPoints) && spentOf(state.invested) > state.grantedPoints) {
      errors.push('spent_exceeds_granted');
    }
  }
  if (!state.ops || typeof state.ops !== 'object' || Array.isArray(state.ops)) {
    errors.push('bad_ops');
  } else {
    const opIds = Object.keys(state.ops);
    if (opIds.length > 10000) errors.push('too_many_ops');
    for (const opId of opIds) {
      if (!validOpId(opId)) errors.push(`bad_op_id:${opId}`);
      const fp = state.ops[opId];
      if (typeof fp !== 'string' || fp.length < 1 || fp.length > 500) errors.push(`bad_op_fingerprint:${opId}`);
    }
  }
  return { ok: errors.length === 0, errors };
}

export function exportState(state) {
  const v = validateState(state);
  if (!v.ok) return { ok: false, reason: 'invalid_state', errors: v.errors, data: null };
  return { ok: true, data: JSON.parse(JSON.stringify(state)) };
}
export function importState(data) {
  let parsed = data;
  if (typeof data === 'string') {
    try { parsed = JSON.parse(data); } catch {
      return { ok: false, reason: 'invalid_json', state: null };
    }
  }
  const v = validateState(parsed);
  if (!v.ok) return { ok: false, reason: 'invalid_state', errors: v.errors, state: null };
  // 깊은 복사본을 돌려줘 원본 객체 오염이 내부 상태로 번지지 않게 한다.
  return { ok: true, state: JSON.parse(JSON.stringify(parsed)) };
}

export function summary(state) {
  if (!validateState(state).ok) return null;
  const spentPoints = spentOf(state.invested);
  return {
    classId: state.classId,
    level: state.level,
    grantedPoints: state.grantedPoints,
    spentPoints,
    unspentPoints: state.grantedPoints - spentPoints,
    silver: state.silver,
    silverCents: silverCentsOf(state.silver),
    respecCount: state.respecCount,
    investedSkills: Object.keys(state.invested).length,
  };
}
export const directRank = (state, skillId) => (
  state && state.invested && isInt(state.invested[skillId]) ? state.invested[skillId] : 0);

// --- 멱등 연산 공통 ----------------------------------------------------------
// 성공 시 새 상태를, 실패/중복 시 입력 상태 참조를 그대로 돌려준다(무변경 보장).
function beginOp(state, opId, fingerprint) {
  if (!validateState(state).ok) return { error: 'invalid_state' };
  if (!validOpId(opId)) return { error: 'invalid_op_id' };
  if (has(state.ops, opId)) {
    return state.ops[opId] === fingerprint ? { duplicate: true } : { error: 'op_conflict' };
  }
  return {};
}
function commitOp(state, opId, fingerprint, patch) {
  return {
    ...state,
    ...patch,
    invested: patch.invested || { ...state.invested },
    ops: { ...state.ops, [opId]: fingerprint },
  };
}
const fail = (state, reason, extra = {}) => ({ ok: false, reason, state, ...extra });
// null·비객체 요청은 TypeError를 던지지 않고 무변경으로 거부한다.
const isRequest = (req) => !!req && typeof req === 'object' && !Array.isArray(req);

export function grantSkillPoints(state, req = {}) {
  if (!isRequest(req)) return fail(state, 'invalid_request');
  const { opId, points, source = 'quest' } = req;
  const fingerprint = JSON.stringify(['grant', points, source]);
  const gate = beginOp(state, opId, fingerprint);
  if (gate.duplicate) return { ok: true, duplicate: true, state, granted: 0 };
  if (gate.error) return fail(state, gate.error);
  if (!isInt(points) || points < 1 || points > 100) return fail(state, 'invalid_points');
  if (typeof source !== 'string' || source.length < 1 || source.length > 40) {
    return fail(state, 'invalid_source');
  }
  if (state.grantedPoints + points > MAX_GRANTED_POINTS) return fail(state, 'points_cap');
  const next = commitOp(state, opId, fingerprint, {
    grantedPoints: state.grantedPoints + points,
  });
  return { ok: true, duplicate: false, state: next, granted: points };
}

export function gainLevels(state, req = {}) {
  if (!isRequest(req)) return fail(state, 'invalid_request');
  const { opId, levels } = req;
  const fingerprint = JSON.stringify(['gain_levels', levels]);
  const gate = beginOp(state, opId, fingerprint);
  if (gate.duplicate) return { ok: true, duplicate: true, state, gained: 0 };
  if (gate.error) return fail(state, gate.error);
  if (!isInt(levels) || levels < 1) return fail(state, 'invalid_levels');
  if (state.level + levels > MAX_LEVEL) return fail(state, 'level_cap');
  if (state.grantedPoints + levels > MAX_GRANTED_POINTS) return fail(state, 'points_cap');
  const next = commitOp(state, opId, fingerprint, {
    level: state.level + levels,
    grantedPoints: state.grantedPoints + levels,
  });
  return { ok: true, duplicate: false, state: next, gained: levels };
}

export function addSilver(state, req = {}) {
  if (!isRequest(req)) return fail(state, 'invalid_request');
  const { opId, amount } = req;
  const fingerprint = JSON.stringify(['add_silver', amount]);
  const gate = beginOp(state, opId, fingerprint);
  if (gate.duplicate) return { ok: true, duplicate: true, state, addedCents: 0 };
  if (gate.error) return fail(state, gate.error);
  if (!isValidSilver(amount) || amount <= 0) return fail(state, 'invalid_silver');
  const silver = addSilverExact(state.silver, amount);
  if (silver === null || !isValidSilver(silver)) return fail(state, 'silver_cap');
  const next = commitOp(state, opId, fingerprint, { silver });
  return {
    ok: true, duplicate: false, state: next,
    addedSilver: amount, addedCents: silverCentsOf(amount),
  };
}

export function investPoint(state, req = {}) {
  if (!isRequest(req)) return fail(state, 'invalid_request');
  const { opId, skillId, points = 1 } = req;
  const fingerprint = JSON.stringify(['invest', skillId, points]);
  const gate = beginOp(state, opId, fingerprint);
  if (gate.duplicate) return { ok: true, duplicate: true, state, invested: 0 };
  if (gate.error) return fail(state, gate.error);
  const skill = getSkill(skillId);
  if (!skill) return fail(state, 'unknown_skill');
  if (skill.classId !== state.classId) return fail(state, 'wrong_class');
  if (!isInt(points) || points < 1 || points > MAX_RANK) return fail(state, 'invalid_points');
  if (state.level < skill.requiredLevel) {
    return fail(state, 'level_too_low', { requiredLevel: skill.requiredLevel });
  }
  for (const pre of skill.prerequisites) {
    if (directRank(state, pre.skillId) < pre.rank) {
      return fail(state, 'missing_prerequisite', { prerequisite: { ...pre } });
    }
  }
  const current = directRank(state, skillId);
  if (current + points > skill.maxRank) return fail(state, 'max_rank', { rank: current });
  const unspent = state.grantedPoints - spentOf(state.invested);
  if (points > unspent) return fail(state, 'not_enough_points', { unspentPoints: unspent });
  const next = commitOp(state, opId, fingerprint, {
    invested: { ...state.invested, [skillId]: current + points },
  });
  return { ok: true, duplicate: false, state: next, invested: points, rank: current + points };
}

// 초기화: 직접 투자를 전부 환급하고 비용(소수 은화)을 차감한다.
// 파생 보너스는 저장된 적이 없으므로 초기화 즉시 원래 값으로 돌아온다.
// 투자 내역이 없으면 비용을 받지 않는다. 같은 opId 재전송은 이중 차감하지 않는다.
export function respec(state, req = {}) {
  if (!isRequest(req)) return fail(state, 'invalid_request');
  const { opId } = req;
  const fingerprint = JSON.stringify(['respec']);
  const gate = beginOp(state, opId, fingerprint);
  if (gate.duplicate) return { ok: true, duplicate: true, state, refundedPoints: 0, costCents: 0 };
  if (gate.error) return fail(state, gate.error);
  const refundedPoints = spentOf(state.invested);
  if (refundedPoints === 0) {
    const next = commitOp(state, opId, fingerprint, { invested: {} });
    return { ok: true, duplicate: false, state: next, refundedPoints: 0, costCents: 0, costSilver: 0 };
  }
  const costCents = respecCostCents(refundedPoints, state.respecCount);
  const costSilver = centsToSilver(costCents);
  if (silverLessThan(state.silver, costSilver)) {
    return fail(state, 'not_enough_silver', {
      costCents, costSilver, silver: state.silver,
    });
  }
  // 비용만 정확히 차감하고 잔액의 나머지 소수 자릿수는 그대로 남긴다.
  const next = commitOp(state, opId, fingerprint, {
    invested: {},
    silver: subtractSilverExact(state.silver, costSilver),
    respecCount: state.respecCount + 1,
  });
  return {
    ok: true, duplicate: false, state: next, refundedPoints,
    costCents, costSilver: centsToSilver(costCents),
  };
}

// --- 시너지·유효 수치 (파생 계산, 저장 없음) ---------------------------------
// 시너지 %는 출처 스킬의 직접 투자 랭크만 본다. 장비 올스킬·타 시너지 상승분은
// 입력으로 받지도 않으므로 재투입이 불가능하다.
export function synergyBonus(state, skillId) {
  const skill = getSkill(skillId);
  if (!skill || !validateState(state).ok) return null;
  const sources = skill.synergies.map((syn) => {
    const rank = directRank(state, syn.fromSkillId);
    return {
      fromSkillId: syn.fromSkillId,
      directRank: rank,
      perRankPct: syn.perRankPct,
      pct: rank * syn.perRankPct,
    };
  });
  const rawPct = sources.reduce((a, s) => a + s.pct, 0);
  return { skillId, sources, rawPct, synergyPct: Math.min(MAX_SYNERGY_PCT, rawPct) };
}

function bonusLevelsOf(opts) {
  const gear = opts.gearAllSkills === undefined ? 0 : opts.gearAllSkills;
  const charm = opts.charmAllSkills === undefined ? 0 : opts.charmAllSkills;
  if (!isInt(gear) || gear < 0 || !isInt(charm) || charm < 0) return null;
  return Math.min(MAX_BONUS_LEVELS, gear + charm);
}

// Q 투사체 등 본편 기준값(baseDamage/baseManaCost)에 트리 보너스를 얹는다.
// 직접 투자 0이면 장비 올스킬이 있어도 기준값 그대로다(해금·누적 없음).
export function effectiveSkillStats(state, skillId, opts = {}) {
  const skill = getSkill(skillId);
  if (!skill || !validateState(state).ok || !opts || typeof opts !== 'object') return null;
  const bonusLevels = bonusLevelsOf(opts);
  if (bonusLevels === null) return null;
  const baseDamage = opts.baseDamage === undefined ? skill.baseDamage : opts.baseDamage;
  const baseManaCost = opts.baseManaCost === undefined ? skill.baseManaCost : opts.baseManaCost;
  if (!isNum(baseDamage) || baseDamage < 0 || !isNum(baseManaCost) || baseManaCost < 0) return null;
  const rank = directRank(state, skillId);
  const synergy = synergyBonus(state, skillId);
  if (rank === 0) {
    return {
      skillId, usable: false, directRank: 0, bonusLevels, effectiveRank: 0,
      synergyPct: synergy.synergyPct, appliedSynergyPct: 0,
      damage: baseDamage, manaCost: baseManaCost,
    };
  }
  const effectiveRank = rank + bonusLevels;
  const levelMultiplier = 1 + 0.10 * (effectiveRank - 1);
  return {
    skillId,
    usable: true,
    directRank: rank,
    bonusLevels,
    effectiveRank,
    synergyPct: synergy.synergyPct,
    appliedSynergyPct: synergy.synergyPct,
    damage: baseDamage * levelMultiplier * (1 + synergy.synergyPct / 100),
    manaCost: baseManaCost * (1 + 0.04 * (effectiveRank - 1)),
  };
}

// 패시브 총합도 파생 계산이다. 장비 올스킬은 직접 투자한 패시브의 유효 랭크만
// 올리고, 시너지 %는 직접 투자 기준으로만 붙는다. 초기화하면 전부 0으로 돌아온다.
export function passiveBonuses(state, opts = {}) {
  if (!validateState(state).ok || !opts || typeof opts !== 'object') return null;
  const bonusLevels = bonusLevelsOf(opts);
  if (bonusLevels === null) return null;
  const totals = {};
  const details = [];
  for (const skill of SKILLS) {
    if (skill.kind !== 'passive' || skill.classId !== state.classId) continue;
    const rank = directRank(state, skill.id);
    if (rank === 0) continue;
    const synergyPct = synergyBonus(state, skill.id).synergyPct;
    const value = skill.passive.perRank * (rank + bonusLevels) * (1 + synergyPct / 100);
    totals[skill.passive.stat] = (totals[skill.passive.stat] || 0) + value;
    details.push({ skillId: skill.id, directRank: rank, bonusLevels, synergyPct, stat: skill.passive.stat, value });
  }
  return { totals, details };
}

// 발동 확률은 직접 투자 랭크만으로 정한다(장비 올스킬 미반영).
export function rollSkillProc(state, req = {}) {
  if (!isRequest(req)) return { ok: false, reason: 'invalid_request' };
  const { skillId, rng } = req;
  const skill = getSkill(skillId);
  if (!skill) return { ok: false, reason: 'unknown_skill' };
  if (!validateState(state).ok) return { ok: false, reason: 'invalid_state' };
  const rank = directRank(state, skillId);
  const chance = Math.min(0.35, skill.procChancePerRank * rank);
  if (chance <= 0) return { ok: true, proc: false, chance: 0, roll: null, directRank: rank };
  const roll = drawRng(rng);
  if (roll === null) return { ok: false, reason: 'invalid_rng', chance, directRank: rank };
  return { ok: true, proc: roll < chance, chance, roll, directRank: rank };
}
