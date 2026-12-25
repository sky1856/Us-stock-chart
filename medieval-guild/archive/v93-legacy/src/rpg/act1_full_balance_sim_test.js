// DDD10 — 1막 전 구간(1레벨→아즈고라스 격파) 성장·경제·난이도 밸런스 시뮬레이션
// 순수 ES module. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 검증을 대체하지 않는다.
// 시뮬레이션은 seed 기반 결정론 LCG만 사용한다. 보스 정본 ID는 blood_lord 하나이며
// azgorath는 표시 이름 별칭으로만 매핑한다(기록·영수증은 정본 ID만 사용).
export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only', integration: 'not-verified', device: 'not-verified',
});
export const ACT1_BOSS_ID = 'blood_lord';
export const BOSS_ALIASES = Object.freeze({ azgorath: ACT1_BOSS_ID, blood_lord: ACT1_BOSS_ID });
export const CLASSES = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
export const SKILLS = Object.freeze(['low', 'normal', 'high']);
export const CAPS = Object.freeze({
  level: 30, kills: 500, xp: 1000000, silver: 1000000, hp: 1000000, dps: 100000,
  seconds: 86400, seed: 2147483647, runs: 1000,
});
// 직업별 기본 스탯(1레벨)과 성장률. archer/paladin은 정본 직업이 아니므로 거부한다.
export const CLASS_STATS = Object.freeze({
  warrior: Object.freeze({ hp: 260, dps: 22, hpGrowth: 0.08, dpsGrowth: 0.09, mitigation: 0.35 }),
  mage: Object.freeze({ hp: 180, dps: 30, hpGrowth: 0.06, dpsGrowth: 0.11, mitigation: 0.15 }),
  rogue: Object.freeze({ hp: 210, dps: 28, hpGrowth: 0.07, dpsGrowth: 0.10, mitigation: 0.22 }),
  ranger: Object.freeze({ hp: 220, dps: 26, hpGrowth: 0.07, dpsGrowth: 0.10, mitigation: 0.25 }),
});
const SKILL_FACTOR = Object.freeze({ low: 1.35, normal: 1, high: 0.7 }); // 받는 피해 배율
const SKILL_DPS = Object.freeze({ low: 0.85, normal: 1, high: 1.15 });

// S(id, 이름, 구역, 권장레벨, 처치수, 처치당XP, 처치당은화, 적HP, 적DPS, 장비배율, 이동초/전투, 고정비용)
const S = (id, nameKo, zone, recLevel, kills, xpPerKill, silverPerKill, enemyHp, enemyDps, gearFactor, travelSec, fixedCost) =>
  Object.freeze({ id, nameKo, zone, recLevel, kills, xpPerKill, silverPerKill, enemyHp, enemyDps, gearFactor, travelSec, fixedCost });
export const STAGES = Object.freeze([
  S('tutorial', '튜토리얼', 'arden_town', 1, 12, 20, 3, 60, 4, 1.0, 6, 0),
  S('blood_wasteland', '피의 황무지', 'blood_wasteland', 3, 60, 22, 9, 140, 7, 1.15, 8, 120),
  S('cursed_forest', '저주받은 숲', 'cursed_forest', 6, 70, 34, 14, 230, 10, 1.35, 9, 260),
  S('catacombs', '카타콤', 'catacombs', 9, 80, 52, 22, 410, 14, 1.6, 10, 520),
  S('blood_corridor', '피의 회랑', 'blood_corridor', 12, 70, 76, 34, 730, 18, 1.9, 10, 900),
  S('abyss_altar', '심연 제단', 'abyss_altar', 14, 50, 110, 52, 1220, 24, 2.2, 11, 1400),
  S('blood_lord', '아즈고라스', 'abyss_altar', 16, 1, 2200, 1200, 30000, 32, 2.45, 30, 800),
]);
const BY_ID = new Map(STAGES.map((s) => [s.id, s]));
const ZONES = new Set(['arden_town', 'blood_wasteland', 'cursed_forest', 'catacombs', 'blood_corridor', 'abyss_altar']);
const ID_RE = /^[a-z][a-z0-9_]{2,47}$/;
const KO_RE = /^[가-힣][가-힣 ]{0,23}$/;

// 누적 XP → 레벨. 레벨 L 도달 누적 = 160*(L-1) + 70*(L-1)^2
export function xpForLevel(level) {
  if (!Number.isInteger(level) || level < 1 || level > CAPS.level) return null;
  const n = level - 1;
  return 160 * n + 70 * n * n;
}
export function levelForXp(xp) {
  if (typeof xp !== 'number' || !Number.isFinite(xp) || xp < 0 || xp > CAPS.xp) return null;
  let level = 1;
  while (level < CAPS.level && xpForLevel(level + 1) <= xp) level += 1;
  return level;
}
export function canonicalBossId(id) {
  return typeof id === 'string' && Object.hasOwn(BOSS_ALIASES, id) ? BOSS_ALIASES[id] : null;
}

// --- descriptor 전용 스냅샷 (getter 미실행, sparse/접근자/프로토타입 fail-closed) ---
function snapshotObject(input, allowedKeys) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const proto = Object.getPrototypeOf(input);
  if (proto !== Object.prototype && proto !== null) return null;
  const out = {};
  for (const key of Reflect.ownKeys(input)) {
    if (typeof key !== 'string' || !allowedKeys.includes(key)) return null;
    const d = Object.getOwnPropertyDescriptor(input, key);
    if (!d || !('value' in d)) return null;
    out[key] = d.value;
  }
  return out;
}
function snapshotArray(input, maxLen) {
  if (!Array.isArray(input) || input.length > maxLen) return null;
  const out = [];
  for (let i = 0; i < input.length; i += 1) {
    const d = Object.getOwnPropertyDescriptor(input, String(i));
    if (!d || !('value' in d)) return null; // sparse/accessor 거부
    out.push(d.value);
  }
  return out;
}
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

const STAGE_KEYS = ['id', 'nameKo', 'zone', 'recLevel', 'kills', 'xpPerKill', 'silverPerKill',
  'enemyHp', 'enemyDps', 'gearFactor', 'travelSec', 'fixedCost'];
export function validateStage(input) {
  const s = snapshotObject(input, STAGE_KEYS);
  if (!s) return { ok: false, reason: 'stage-shape' };
  if (typeof s.id !== 'string' || !ID_RE.test(s.id)) return { ok: false, reason: 'stage-id' };
  if (typeof s.nameKo !== 'string' || !KO_RE.test(s.nameKo)) return { ok: false, reason: 'stage-name' };
  if (!ZONES.has(s.zone)) return { ok: false, reason: 'stage-zone' };
  if (!isInt(s.recLevel, 1, CAPS.level)) return { ok: false, reason: 'stage-level' };
  if (!isInt(s.kills, 1, CAPS.kills)) return { ok: false, reason: 'stage-kills' };
  if (!isInt(s.xpPerKill, 0, CAPS.xp) || !isInt(s.silverPerKill, 0, CAPS.silver)) return { ok: false, reason: 'stage-reward' };
  if (!isNum(s.enemyHp, 1, CAPS.hp) || !isNum(s.enemyDps, 0, CAPS.dps)) return { ok: false, reason: 'stage-enemy' };
  if (!isNum(s.gearFactor, 0.5, 10) || !isNum(s.travelSec, 0, 600)) return { ok: false, reason: 'stage-gear' };
  if (!isInt(s.fixedCost, 0, CAPS.silver)) return { ok: false, reason: 'stage-cost' };
  if (s.id === ACT1_BOSS_ID && (s.kills !== 1 || s.zone !== 'abyss_altar')) return { ok: false, reason: 'stage-boss' };
  return { ok: true, stage: Object.freeze({ ...s }) };
}
export function validateCatalog(input) {
  const arr = snapshotArray(input, 32);
  if (!arr || arr.length === 0) return { ok: false, reason: 'catalog-shape' };
  const seen = new Set();
  let prevLevel = 0; let prevGear = 0; let bossCount = 0;
  for (const raw of arr) {
    const v = validateStage(raw);
    if (!v.ok) return v;
    if (seen.has(v.stage.id)) return { ok: false, reason: 'catalog-duplicate' };
    seen.add(v.stage.id);
    if (v.stage.recLevel < prevLevel) return { ok: false, reason: 'catalog-level-regression' };
    if (v.stage.gearFactor < prevGear) return { ok: false, reason: 'catalog-gear-regression' };
    prevLevel = v.stage.recLevel; prevGear = v.stage.gearFactor;
    if (v.stage.id === ACT1_BOSS_ID) bossCount += 1;
  }
  if (bossCount !== 1 || arr[arr.length - 1].id !== ACT1_BOSS_ID) return { ok: false, reason: 'catalog-boss' };
  return { ok: true, count: arr.length };
}
export function getStage(id) { return typeof id === 'string' && BY_ID.has(id) ? BY_ID.get(id) : null; }
export function listStages() { return STAGES.slice(); }

function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296; };
}
const round2 = (v) => Math.round(v * 100) / 100;

// 전 구간 1회 시뮬레이션. 입력은 descriptor 스냅샷으로만 읽는다.
export function simulateRun(input) {
  const req = snapshotObject(input ?? {}, ['classId', 'seed', 'skill']);
  if (!req) return { ok: false, reason: 'request-shape' };
  const classId = req.classId ?? 'warrior';
  const seed = req.seed ?? 1;
  const skill = req.skill ?? 'normal';
  if (!CLASSES.includes(classId)) return { ok: false, reason: 'class' };
  if (!SKILLS.includes(skill)) return { ok: false, reason: 'skill' };
  if (!isInt(seed, 0, CAPS.seed)) return { ok: false, reason: 'seed' };
  const base = CLASS_STATS[classId];
  const rng = makeRng(seed);
  let xp = 0; let silver = 0; let spent = 0; let potions = 0; let deaths = 0; let totalSec = 0;
  const rows = [];
  for (const stage of STAGES) {
    const levelBefore = levelForXp(xp);
    const hp = base.hp * Math.pow(1 + base.hpGrowth, levelBefore - 1) * (0.7 + 0.3 * stage.gearFactor);
    const dps = base.dps * Math.pow(1 + base.dpsGrowth, levelBefore - 1) * stage.gearFactor * SKILL_DPS[skill];
    const variance = 0.9 + rng() * 0.2; // ±10% 결정론 변동
    const ttk = (stage.enemyHp * variance) / dps;
    const dmgPerFight = stage.enemyDps * ttk * (1 - base.mitigation) * SKILL_FACTOR[skill];
    const stageDamage = dmgPerFight * stage.kills;
    // 물약: 누적 피해가 최대 HP의 70%를 넘을 때마다 1개(회복 60%), 개당 25은화
    const stagePotions = Math.max(0, Math.ceil(stageDamage / (hp * 0.7)) - 1);
    // 사망 추정: 물약 회복을 감안해도 한 전투 피해가 HP의 2.5배를 넘으면 사망 위험으로 계수
    const stageDeaths = dmgPerFight > hp * 2.5 ? Math.ceil(stage.kills * Math.min(1, dmgPerFight / (hp * 2.5) - 1)) : 0;
    const stageSec = stage.kills * (ttk + stage.travelSec);
    const stageXp = stage.kills * stage.xpPerKill;
    const stageSilver = stage.kills * stage.silverPerKill;
    const stageSpent = stage.fixedCost + stagePotions * 25 + stageDeaths * 50;
    xp += stageXp; silver += stageSilver; spent += stageSpent;
    potions += stagePotions; deaths += stageDeaths; totalSec += stageSec;
    rows.push(Object.freeze({
      stageId: stage.id, levelBefore, levelAfter: levelForXp(xp),
      ttkSec: round2(ttk), damagePerFightPct: round2((dmgPerFight / hp) * 100),
      potions: stagePotions, deaths: stageDeaths, minutes: round2(stageSec / 60),
      xp: stageXp, silver: stageSilver, spent: stageSpent,
    }));
  }
  const bossRow = rows[rows.length - 1];
  return {
    ok: true, classId, seed, skill, stages: rows,
    finalLevel: levelForXp(xp), bossLevel: bossRow.levelBefore,
    totalXp: xp, totalSilver: silver, totalSpent: spent,
    netSilver: silver - spent, surplusRatio: round2(silver / Math.max(1, spent)),
    potions, deaths, totalMinutes: round2(totalSec / 60),
    bossTtkSec: bossRow.ttkSec, bossDamagePct: bossRow.damagePerFightPct,
    bossRecord: `boss_defeat:${ACT1_BOSS_ID}`,
    atomicSave: 'reward+receipt+record in one transaction',
  };
}

// 다회 시뮬레이션 요약(결정론). seed는 baseSeed+i.
export function simulateMany(input) {
  const req = snapshotObject(input ?? {}, ['classId', 'skill', 'runs', 'baseSeed']);
  if (!req) return { ok: false, reason: 'request-shape' };
  const runs = req.runs ?? 50;
  const baseSeed = req.baseSeed ?? 1;
  if (!isInt(runs, 1, CAPS.runs)) return { ok: false, reason: 'runs' };
  if (!isInt(baseSeed, 0, CAPS.seed - CAPS.runs)) return { ok: false, reason: 'seed' };
  const results = [];
  for (let i = 0; i < runs; i += 1) {
    const r = simulateRun({ classId: req.classId ?? 'warrior', skill: req.skill ?? 'normal', seed: baseSeed + i });
    if (!r.ok) return r;
    results.push(r);
  }
  const pick = (key) => results.map((r) => r[key]).sort((a, b) => a - b);
  const stat = (key) => {
    const v = pick(key);
    return { min: v[0], median: v[Math.floor(v.length / 2)], max: v[v.length - 1] };
  };
  return {
    ok: true, runs,
    totalMinutes: stat('totalMinutes'), netSilver: stat('netSilver'),
    deaths: stat('deaths'), bossTtkSec: stat('bossTtkSec'), finalLevel: stat('finalLevel'),
    clearRate: round2(results.filter((r) => r.deaths === 0).length / runs),
  };
}

// 밸런스 합격 기준 검사. 기준 이탈 시 어떤 축이 깨졌는지 명시한다.
export const BALANCE_TARGETS = Object.freeze({
  bossLevelMin: 14, bossLevelMax: 20, totalMinutesMin: 60, totalMinutesMax: 360,
  surplusRatioMin: 1.1, surplusRatioMax: 4, bossTtkSecMin: 60, bossTtkSecMax: 600,
  bossDamagePctMax: 400,
});
export function balanceReport(input) {
  const req = snapshotObject(input ?? {}, ['skill']);
  if (!req) return { ok: false, reason: 'request-shape' };
  const skill = req.skill ?? 'normal';
  if (!SKILLS.includes(skill)) return { ok: false, reason: 'skill' };
  const perClass = {};
  const failures = [];
  for (const classId of CLASSES) {
    const r = simulateRun({ classId, seed: 42, skill });
    perClass[classId] = r;
    const t = BALANCE_TARGETS;
    if (r.bossLevel < t.bossLevelMin || r.bossLevel > t.bossLevelMax) failures.push(`${classId}:bossLevel`);
    if (r.totalMinutes < t.totalMinutesMin || r.totalMinutes > t.totalMinutesMax) failures.push(`${classId}:totalMinutes`);
    if (r.surplusRatio < t.surplusRatioMin || r.surplusRatio > t.surplusRatioMax) failures.push(`${classId}:surplusRatio`);
    if (r.bossTtkSec < t.bossTtkSecMin || r.bossTtkSec > t.bossTtkSecMax) failures.push(`${classId}:bossTtk`);
    if (r.bossDamagePct > t.bossDamagePctMax) failures.push(`${classId}:bossDamage`);
    if (r.netSilver < 0) failures.push(`${classId}:netSilver`);
  }
  return { ok: failures.length === 0, skill, failures, perClass };
}
