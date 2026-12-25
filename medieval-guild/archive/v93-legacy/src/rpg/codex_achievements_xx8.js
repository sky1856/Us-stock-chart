// XX8 — 1~2막 몬스터·보스·유물 도감 & 업적 보상 30종 (순수 데이터/검증 모듈)
// 숫자는 테스트 가설. 실제 처치/획득 판정·지급·본편 ID 대조는 미검증.

export const VERIFICATION_LEVELS = Object.freeze({
  dataValidation: 'module-tested',
  mainGameIntegration: 'unverified',
  rewardPayment: 'unverified',
  targetIdMapping: 'unverified',
  device: 'unverified',
});

export const CATEGORIES = Object.freeze(['monster', 'boss', 'relic']);
export const CATEGORY_COUNTS = Object.freeze({ monster: 12, boss: 8, relic: 10 });
export const ACTS = Object.freeze([1, 2]);

// 도감 대상 등록 목록: category -> { targetId: act }
export const CODEX_TARGETS = Object.freeze({
  monster: Object.freeze({
    blood_wasteland_hound: 1, cursed_forest_wraith: 1, catacomb_skeleton: 1,
    hell_wasteland_imp: 1, arden_outskirts_bandit: 1, blood_mire_leech: 1,
    harbor_drowned_sailor: 2, coastal_cave_crab: 2, harbor_fortress_guard: 2,
    tide_serpent: 2, salt_mine_ghoul: 2, reef_siren: 2,
  }),
  boss: Object.freeze({
    blood_lord: 1, catacomb_warden: 1, bloodied_brute: 1, forgotten_sanctum_guardian: 1,
    fallen_archbishop: 2, harbor_warden: 2, coastal_cave_matriarch: 2, fortress_salt_admiral: 2,
  }),
  relic: Object.freeze({
    funeral_salt: 1, choco_goddess_tear: 1, arden_gate_key: 1, sanctum_relic: 1, blood_chalice: 1,
    harbor_seal: 2, tide_compass: 2, archbishop_mitre: 2, salt_crown_fragment: 2, drowned_bell: 2,
  }),
});

export const REWARD_CAPS = Object.freeze({
  monster: Object.freeze({ silver: 300, xp: 1200, points: 30 }),
  boss: Object.freeze({ silver: 1000, xp: 4000, points: 100 }),
  relic: Object.freeze({ silver: 600, xp: 2000, points: 60 }),
});
export const THRESHOLD_CAPS = Object.freeze({ monster: 1000, boss: 100, relic: 50 });

const A = (id, category, act, targetId, nameKo, threshold, silver, xp, points) =>
  ({ id, category, act, targetId, nameKo, descKo: `${nameKo} 도감 기록`, threshold, reward: { silver, xp, points } });

export const ACHIEVEMENTS = Object.freeze([
  A('ach_mon_hound_10', 'monster', 1, 'blood_wasteland_hound', '피의 황야 사냥꾼', 10, 60, 200, 10),
  A('ach_mon_hound_50', 'monster', 1, 'blood_wasteland_hound', '황야의 지배자', 50, 200, 700, 20),
  A('ach_mon_wraith_10', 'monster', 1, 'cursed_forest_wraith', '저주받은 숲 정화', 10, 80, 300, 10),
  A('ach_mon_skeleton_25', 'monster', 1, 'catacomb_skeleton', '카타콤 청소부', 25, 120, 450, 15),
  A('ach_mon_imp_10', 'monster', 1, 'hell_wasteland_imp', '지옥 황무지 돌파', 10, 100, 400, 15),
  A('ach_mon_bandit_15', 'monster', 1, 'arden_outskirts_bandit', '아르덴 치안 유지', 15, 70, 250, 10),
  A('ach_mon_leech_20', 'monster', 1, 'blood_mire_leech', '피의 늪 탐험가', 20, 90, 350, 10),
  A('ach_mon_sailor_15', 'monster', 2, 'harbor_drowned_sailor', '익사한 선원의 안식', 15, 120, 500, 15),
  A('ach_mon_crab_20', 'monster', 2, 'coastal_cave_crab', '해안 동굴 탐사', 20, 110, 450, 15),
  A('ach_mon_guard_15', 'monster', 2, 'harbor_fortress_guard', '항구 요새 침투', 15, 150, 600, 20),
  A('ach_mon_serpent_5', 'monster', 2, 'tide_serpent', '조수 뱀 사냥꾼', 5, 200, 800, 25),
  A('ach_mon_siren_5', 'monster', 2, 'reef_siren', '암초의 노래를 끊다', 5, 200, 800, 25),
  A('ach_boss_blood_lord_1', 'boss', 1, 'blood_lord', '피의 군주 처치', 1, 500, 2000, 50),
  A('ach_boss_blood_lord_5', 'boss', 1, 'blood_lord', '피의 군주 재대결', 5, 800, 3000, 80),
  A('ach_boss_warden_1', 'boss', 1, 'catacomb_warden', '카타콤 파수꾼 처치', 1, 300, 1200, 40),
  A('ach_boss_brute_1', 'boss', 1, 'bloodied_brute', '피투성이 거한 처치', 1, 300, 1200, 40),
  A('ach_boss_sanctum_1', 'boss', 1, 'forgotten_sanctum_guardian', '잊힌 성소 수호자 처치', 1, 400, 1600, 50),
  A('ach_boss_archbishop_1', 'boss', 2, 'fallen_archbishop', '타락한 대주교 처치', 1, 700, 2800, 70),
  A('ach_boss_harbor_warden_1', 'boss', 2, 'harbor_warden', '항구의 파수꾼 처치', 1, 450, 1800, 50),
  A('ach_boss_admiral_1', 'boss', 2, 'fortress_salt_admiral', '소금 제독 처치', 1, 600, 2400, 60),
  A('ach_relic_funeral_salt', 'relic', 1, 'funeral_salt', '장례의 소금 수집', 1, 150, 500, 20),
  A('ach_relic_goddess_tear', 'relic', 1, 'choco_goddess_tear', '초코 여신의 눈물', 1, 300, 1000, 40),
  A('ach_relic_gate_key', 'relic', 1, 'arden_gate_key', '아르덴 성문 열쇠', 1, 100, 400, 15),
  A('ach_relic_sanctum', 'relic', 1, 'sanctum_relic', '성소 성물 회수', 1, 350, 1200, 45),
  A('ach_relic_chalice', 'relic', 1, 'blood_chalice', '피의 성배', 1, 250, 900, 35),
  A('ach_relic_harbor_seal', 'relic', 2, 'harbor_seal', '항구 인장', 1, 200, 700, 25),
  A('ach_relic_compass', 'relic', 2, 'tide_compass', '조수 나침반', 1, 200, 700, 25),
  A('ach_relic_mitre', 'relic', 2, 'archbishop_mitre', '대주교의 관', 1, 400, 1500, 50),
  A('ach_relic_crown', 'relic', 2, 'salt_crown_fragment', '소금 왕관 파편', 1, 350, 1300, 45),
  A('ach_relic_bell', 'relic', 2, 'drowned_bell', '익사한 종', 1, 250, 900, 35),
].map((e) => Object.freeze({ ...e, reward: Object.freeze(e.reward) })));

const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isPlain = (v) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
};

// 접근자(getter)를 실행하지 않고 plain 데이터만 스냅샷. 오염 입력은 null.
function snapshot(v, seen = new Set()) {
  if (v === null || typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v !== 'object' || seen.has(v)) return undefined;
  seen.add(v);
  try {
    if (Array.isArray(v)) {
      if (Object.keys(v).length !== v.length) return undefined; // sparse/여분 키
      const out = [];
      for (let i = 0; i < v.length; i++) {
        const d = Object.getOwnPropertyDescriptor(v, i);
        if (!d || !('value' in d)) return undefined;
        const s = snapshot(d.value, seen);
        if (s === undefined) return undefined;
        out.push(s);
      }
      return out;
    }
    if (!isPlain(v)) return undefined;
    const out = {};
    for (const k of Object.keys(v)) {
      const d = Object.getOwnPropertyDescriptor(v, k);
      if (!d || !('value' in d)) return undefined;
      const s = snapshot(d.value, seen);
      if (s === undefined) return undefined;
      out[k] = s;
    }
    return out;
  } finally { seen.delete(v); }
}

const ID_RE = /^[a-z][a-z0-9_]{2,63}$/;
const HANGUL_RE = /[가-힣]/;
const exactKeys = (o, keys) => {
  const ks = Object.keys(o);
  return ks.length === keys.length && keys.every((k) => hasOwn(o, k));
};
const intIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

export function validateAchievement(raw) {
  const e = snapshot(raw);
  const errors = [];
  if (!isPlain(e)) return { ok: false, errors: ['not-plain-object'] };
  if (!exactKeys(e, ['id', 'category', 'act', 'targetId', 'nameKo', 'descKo', 'threshold', 'reward'])) errors.push('keys');
  if (typeof e.id !== 'string' || !ID_RE.test(e.id)) errors.push('id');
  if (!CATEGORIES.includes(e.category)) errors.push('category');
  if (!ACTS.includes(e.act)) errors.push('act');
  if (CATEGORIES.includes(e.category)) {
    const targets = CODEX_TARGETS[e.category];
    if (typeof e.targetId !== 'string' || !hasOwn(targets, e.targetId)) errors.push('target-unregistered');
    else if (targets[e.targetId] !== e.act) errors.push('target-act-mismatch');
    if (!intIn(e.threshold, 1, THRESHOLD_CAPS[e.category])) errors.push('threshold');
  }
  for (const f of ['nameKo', 'descKo']) {
    if (typeof e[f] !== 'string' || !HANGUL_RE.test(e[f]) || e[f].length > 60) errors.push(f);
  }
  if (!isPlain(e.reward) || !exactKeys(e.reward, ['silver', 'xp', 'points'])) errors.push('reward-keys');
  else if (CATEGORIES.includes(e.category)) {
    const caps = REWARD_CAPS[e.category];
    for (const k of ['silver', 'xp', 'points']) if (!intIn(e.reward[k], 0, caps[k])) errors.push(`reward-${k}`);
    if (e.reward.silver + e.reward.xp + e.reward.points === 0) errors.push('reward-empty');
  }
  return { ok: errors.length === 0, errors };
}

export function validateCatalog(raw = ACHIEVEMENTS) {
  const list = snapshot(raw);
  const errors = [];
  if (!Array.isArray(list)) return { ok: false, errors: ['not-array'] };
  if (list.length !== 30) errors.push(`count:${list.length}`);
  const ids = new Set(); const pairs = new Set(); const counts = { monster: 0, boss: 0, relic: 0 };
  for (const e of list) {
    const r = validateAchievement(e);
    if (!r.ok) errors.push(`${e?.id ?? '?'}:${r.errors.join('|')}`);
    if (isPlain(e)) {
      if (ids.has(e.id)) errors.push(`dup-id:${e.id}`);
      ids.add(e.id);
      const pair = `${e.category}:${e.targetId}:${e.threshold}`;
      if (pairs.has(pair)) errors.push(`dup-pair:${pair}`);
      pairs.add(pair);
      if (hasOwn(counts, e.category)) counts[e.category]++;
    }
  }
  for (const c of CATEGORIES) if (counts[c] !== CATEGORY_COUNTS[c]) errors.push(`category-count:${c}=${counts[c]}`);
  return { ok: errors.length === 0, errors };
}

export function getAchievement(id) {
  if (typeof id !== 'string') return null;
  return ACHIEVEMENTS.find((e) => e.id === id) ?? null;
}

export function listAchievements(filter = {}) {
  const f = snapshot(filter);
  if (!isPlain(f) || !Object.keys(f).every((k) => ['category', 'act'].includes(k))) return null;
  if (f.category !== undefined && !CATEGORIES.includes(f.category)) return null;
  if (f.act !== undefined && !ACTS.includes(f.act)) return null;
  return ACHIEVEMENTS.filter((e) =>
    (f.category === undefined || e.category === f.category) &&
    (f.act === undefined || e.act === f.act));
}

// 보상 1회 지급 계획. claimedIds에 이미 있으면 0 지급(재접속/중복 클릭 안전).
export function planClaim(raw) {
  const input = snapshot(raw);
  if (!isPlain(input) || !exactKeys(input, ['achievementId', 'progress', 'claimedIds'])) return null;
  const entry = getAchievement(input.achievementId);
  if (!entry) return null;
  if (!intIn(input.progress, 0, THRESHOLD_CAPS[entry.category] * 10)) return null;
  if (!Array.isArray(input.claimedIds) || input.claimedIds.length > 30) return null;
  if (!input.claimedIds.every((id) => typeof id === 'string' && getAchievement(id))) return null;
  if (new Set(input.claimedIds).size !== input.claimedIds.length) return null;
  const receiptId = `achievement:${entry.id}`;
  if (input.claimedIds.includes(entry.id)) {
    return { ok: true, payable: false, reason: 'already-claimed', reward: { silver: 0, xp: 0, points: 0 }, receiptId };
  }
  if (input.progress < entry.threshold) {
    return { ok: true, payable: false, reason: 'threshold-not-met', remaining: entry.threshold - input.progress, reward: { silver: 0, xp: 0, points: 0 }, receiptId };
  }
  return {
    ok: true, payable: true, reason: 'claimable',
    reward: { ...entry.reward }, receiptId,
    idempotencyKey: receiptId,
    atomicSaveWith: ['claimedAchievementIds', 'silver', 'xp', 'achievementPoints'],
  };
}
