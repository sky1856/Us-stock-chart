// enemy_ai_balance.js — 《다크 솔트: 꺼져가는 등불의 순례》 1막 기본기 코어: #9 몬스터 선공/비선공 & 몰림 방지 AI
// ─────────────────────────────────────────────────────────────────────────────
// · 박지훈 님 확정 규칙(2026-12-26, notes/act1-master-checklist.md #9 · notes/darksalt-lantern-pilgrimage-plan.md):
//    · 비선공(먼저 공격해야 반격): 들쥐(field_mouse) · 잿빛 슬라임(ash_slime)
//    · 선공(인식 반경 내 진입 시 추적): 어린 늑대(young_wolf) · 떠돌이 고블린(goblin) · 정찰대장(scout_captain) · 던전 정예(dungeon_elite) · 던전 보스(dungeon_boss)
//    · 동시 추적/공격 상한: 1막 필드 최대 2마리 · 보스전(부하 포함) 3마리 · 던전 최대 3~4마리
//    · 리쉬(복귀 거리): 스폰 지점 12~14m 이탈 시 즉시 어그로 해제 → 제자리 복귀 + HP 회복
//    · 공격 시차(0.4~0.7s): 동시 프레임 겹침 폭딜 방지 스태거(개체별 첫 공격·연속 공격 간격 보호)
//    · 개별 인식: 한 마리를 쳐도 주변 무리가 우르르 다 따라오지 않고 가까운 소수(최대 1마리·4m 이내)만 반응
// ─────────────────────────────────────────────────────────────────────────────
// · 공개 API (본편 전투 루프에서 이대로 호출):
//     import { createEnemyAI, computeAttackStaggerMs, resolveChaserCap } from './src/act1/enemy_ai_balance.js';
//     const ai = createEnemyAI({ zone: 'field' });                 // 'field' | 'dungeon' · 보스전은 setBossFight(true)
//     ai.addEnemy({ id: 'wolf-1', type: '어린 늑대', x: 71.8, z: 3.0 });
//     ai.addEnemy({ id: 'mouse-1', type: '들쥐', x: 15.8, z: -2.2 });
//     ai.onPlayerAttack('mouse-1', player);                        // 플레이어가 먼저 때리면 반격(+가까운 선공 1마리만 합류)
//     ai.tick(dtMs, { x: 20, z: 2.5, inSafeZone: false, isDead: false });
//     ai.getState() → { chaserCount, chaserCap, chasers, maxChasersSeen, enemies:[...], counters }
//   헤드리스(Node)에서 전부 동작(결정적 · 시계는 tick(dtMs) 로만 · 난수 0 · Math.random 0).
// ─────────────────────────────────────────────────────────────────────────────
// · 제약: 의존성 0(정적 import 0) · THREE 0 · DOM 0 · Math.random 0 · localStorage 0.
//   잘못된 입력(미지 타입·중복 id·NaN 좌표·음수 dt)은 상태를 바꾸지 않고 { ok:false, reason } 또는 무시로 끝난다.
// ─────────────────────────────────────────────────────────────────────────────
export const MODULE_ID = 'act1_enemy_ai_balance';
export const MODULE_VERSION = '1.0.0';

/* ═══════════════════════════════════════════════════════════════════════════
   안전 헬퍼
   ═══════════════════════════════════════════════════════════════════════════ */
const hasOwn = (obj, key) => obj != null && Object.prototype.hasOwnProperty.call(obj, key);
function isPlainObject(v) { return v != null && typeof v === 'object' && !Array.isArray(v); }
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function round3(v) { return Math.round(v * 1000) / 1000; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

/* ═══════════════════════════════════════════════════════════════════════════
   단일 기준표 ① — 선공/비선공 몬스터 프로필
   ═══════════════════════════════════════════════════════════════════════════ */
export const AGGRO_MODE = Object.freeze({ PASSIVE: 'passive', AGGRESSIVE: 'aggressive' });

export const LEASH_RANGE_MIN = 12;          // 리쉬(복귀 거리) 하한 12m
export const LEASH_RANGE_MAX = 14;          // 리쉬(복귀 거리) 상한 14m
export const STAGGER_MIN_MS = 400;          // 공격 시차 하한 0.4s
export const STAGGER_MAX_MS = 700;          // 공격 시차 상한 0.7s
export const FIELD_CHASER_CAP = 2;          // 1막 필드 동시 추적 상한 2마리
export const FIELD_BOSS_CHASER_CAP = 3;     // 보스전(부하 포함) 3마리
export const DUNGEON_CHASER_CAP_MIN = 3;    // 던전 최대 3~4마리
export const DUNGEON_CHASER_CAP_MAX = 4;
export const DEFAULT_DUNGEON_CHASER_CAP = 4;

export const SOCIAL_AGGRO = Object.freeze({ radiusMeters: 4.0, maxHelpers: 1 });   // 개별 인식 — 가까운 소수만 반응
export const LOST_RANGE_MUL = 1.9;          // 인식 반경 × 1.9 이상 멀어지면 추적 포기(기존 act1_combat 규칙과 동일)
export const MIN_LOST_BASE_RADIUS = 4.0;    // 비선공(반격) 몹의 추적 포기 기준 반경
export const RETURN_SPEED_MUL = 1.15;       // 복귀 이동 속도 배율
export const RETURN_HEAL_PER_SEC = 0.25;    // 복귀 중 초당 최대 HP 회복 비율(제자리 도착 시 풀 회복)
export const DEFAULT_ATTACK_GAP_MS = 120;   // 같은 프레임 겹침 방지 최소 공격 간격

export const ENEMY_PROFILES = Object.freeze({
  field_mouse: Object.freeze({
    id: 'field_mouse', nameKo: '들쥐', aggroMode: AGGRO_MODE.PASSIVE, aggroRadius: 0,
    leashRadius: 12, attackRange: 1.4, attackCooldownMs: 1300, moveSpeed: 3.2, group: 'field'
  }),
  ash_slime: Object.freeze({
    id: 'ash_slime', nameKo: '잿빛 슬라임', aggroMode: AGGRO_MODE.PASSIVE, aggroRadius: 0,
    leashRadius: 12, attackRange: 1.6, attackCooldownMs: 1500, moveSpeed: 2.6, group: 'field'
  }),
  young_wolf: Object.freeze({
    id: 'young_wolf', nameKo: '어린 늑대', aggroMode: AGGRO_MODE.AGGRESSIVE, aggroRadius: 8.5,
    leashRadius: 12, attackRange: 1.8, attackCooldownMs: 1200, moveSpeed: 4.3, group: 'field'
  }),
  goblin: Object.freeze({
    id: 'goblin', nameKo: '떠돌이 고블린', aggroMode: AGGRO_MODE.AGGRESSIVE, aggroRadius: 9.0,
    leashRadius: 13, attackRange: 1.9, attackCooldownMs: 1300, moveSpeed: 3.7, group: 'field'
  }),
  scout_captain: Object.freeze({
    id: 'scout_captain', nameKo: '정찰대장', aggroMode: AGGRO_MODE.AGGRESSIVE, aggroRadius: 11.0,
    leashRadius: 14, attackRange: 2.4, attackCooldownMs: 1500, moveSpeed: 3.8, group: 'field_boss'
  }),
  dungeon_elite: Object.freeze({
    id: 'dungeon_elite', nameKo: '던전 정예', aggroMode: AGGRO_MODE.AGGRESSIVE, aggroRadius: 9.0,
    leashRadius: 13, attackRange: 2.0, attackCooldownMs: 1400, moveSpeed: 3.8, group: 'dungeon'
  }),
  dungeon_boss: Object.freeze({
    id: 'dungeon_boss', nameKo: '던전 보스', aggroMode: AGGRO_MODE.AGGRESSIVE, aggroRadius: 11.0,
    leashRadius: 14, attackRange: 2.6, attackCooldownMs: 1600, moveSpeed: 3.2, group: 'dungeon'
  }),
  /* 2026-12-28 — 1→2막 연결 가도 2필드 몹 (노을 가도 · 성문 언덕길) */
  road_boar: Object.freeze({
    id: 'road_boar', nameKo: '들멧돼지', aggroMode: AGGRO_MODE.AGGRESSIVE, aggroRadius: 8.0,
    leashRadius: 12, attackRange: 1.9, attackCooldownMs: 1350, moveSpeed: 3.5, group: 'field'
  }),
  road_bandit: Object.freeze({
    id: 'road_bandit', nameKo: '산적 잔당', aggroMode: AGGRO_MODE.AGGRESSIVE, aggroRadius: 9.0,
    leashRadius: 13, attackRange: 1.9, attackCooldownMs: 1250, moveSpeed: 3.8, group: 'field'
  }),
  arden_crossbow_guard: Object.freeze({
    id: 'arden_crossbow_guard', nameKo: '아덴 석궁병', aggroMode: AGGRO_MODE.AGGRESSIVE, aggroRadius: 9.5,
    leashRadius: 13, attackRange: 2.2, attackCooldownMs: 1400, moveSpeed: 3.5, group: 'field'
  })
});
export const ENEMY_TYPE_ORDER = Object.freeze(['field_mouse', 'ash_slime', 'young_wolf', 'goblin', 'scout_captain', 'dungeon_elite', 'dungeon_boss', 'road_boar', 'road_bandit', 'arden_crossbow_guard']);
export const PASSIVE_TYPES = Object.freeze(['field_mouse', 'ash_slime']);
export const AGGRESSIVE_TYPES = Object.freeze(['young_wolf', 'goblin', 'scout_captain', 'dungeon_elite', 'dungeon_boss', 'road_boar', 'road_bandit', 'arden_crossbow_guard']);

const TYPE_ALIASES = Object.freeze({
  field_mouse: 'field_mouse', mouse: 'field_mouse', rat: 'field_mouse', '들쥐': 'field_mouse',
  ash_slime: 'ash_slime', slime: 'ash_slime', '잿빛 슬라임': 'ash_slime', '슬라임': 'ash_slime',
  young_wolf: 'young_wolf', wolf: 'young_wolf', '어린 늑대': 'young_wolf', '늑대': 'young_wolf',
  goblin: 'goblin', wander_goblin: 'goblin', '떠돌이 고블린': 'goblin', '고블린': 'goblin',
  scout_captain: 'scout_captain', captain: 'scout_captain', '정찰대장': 'scout_captain', '잿빛 깃발 · 정찰대장': 'scout_captain',
  dungeon_elite: 'dungeon_elite', elite: 'dungeon_elite', '던전 정예': 'dungeon_elite', '정예': 'dungeon_elite',
  dungeon_boss: 'dungeon_boss', '던전 보스': 'dungeon_boss', '보스': 'dungeon_boss',
  road_boar: 'road_boar', boar: 'road_boar', '들멧돼지': 'road_boar', '멧돼지': 'road_boar',
  road_bandit: 'road_bandit', '산적 잔당': 'road_bandit', '산적': 'road_bandit',
  arden_crossbow_guard: 'arden_crossbow_guard', crossbow_guard: 'arden_crossbow_guard', '아덴 석궁병': 'arden_crossbow_guard', '석궁병': 'arden_crossbow_guard'
});

/** 몬스터 종류(정규 키·한글 이름·별칭) → 정규 키. 모르면 null. */
export function resolveEnemyType(type) {
  if (typeof type !== 'string') return null;
  const raw = type.trim();
  if (!raw) return null;
  if (hasOwn(TYPE_ALIASES, raw)) return TYPE_ALIASES[raw];
  const lower = raw.toLowerCase();
  if (hasOwn(TYPE_ALIASES, lower)) return TYPE_ALIASES[lower];
  return null;
}

export function getEnemyProfile(type) {
  const key = resolveEnemyType(type);
  return key ? ENEMY_PROFILES[key] : null;
}
export function isAggressive(type) { const p = getEnemyProfile(type); return !!p && p.aggroMode === AGGRO_MODE.AGGRESSIVE; }
export function isPassive(type) { const p = getEnemyProfile(type); return !!p && p.aggroMode === AGGRO_MODE.PASSIVE; }
export function getAggroRadius(type) { const p = getEnemyProfile(type); return p ? p.aggroRadius : 0; }
export function getLeashRadius(type) { const p = getEnemyProfile(type); return p ? p.leashRadius : 0; }

/* ═══════════════════════════════════════════════════════════════════════════
   단일 기준표 ② — 동시 추적 상한 · 공격 시차 스태거
   ═══════════════════════════════════════════════════════════════════════════ */
/**
 * 지역별 동시 추적/공격 상한.
 * @param {object} options { zone?:'field'|'dungeon'|'field_boss', bossFight?:boolean, dungeonCap?:3|4 }
 */
export function resolveChaserCap(options = {}) {
  const o = isPlainObject(options) ? options : {};
  const zoneRaw = typeof o.zone === 'string' ? o.zone.trim().toLowerCase() : 'field';
  if (zoneRaw === 'dungeon' || zoneRaw === '던전') {
    const requested = Number.isInteger(o.dungeonCap) ? o.dungeonCap : DEFAULT_DUNGEON_CHASER_CAP;
    const cap = clamp(requested, DUNGEON_CHASER_CAP_MIN, DUNGEON_CHASER_CAP_MAX);
    return { zone: 'dungeon', bossFight: false, cap, min: DUNGEON_CHASER_CAP_MIN, max: DUNGEON_CHASER_CAP_MAX, clamped: cap !== requested };
  }
  if (o.bossFight === true || zoneRaw === 'field_boss' || zoneRaw === 'boss') {
    return { zone: 'field', bossFight: true, cap: FIELD_BOSS_CHASER_CAP, min: 1, max: FIELD_BOSS_CHASER_CAP, clamped: false };
  }
  return { zone: 'field', bossFight: false, cap: FIELD_CHASER_CAP, min: 1, max: FIELD_CHASER_CAP, clamped: false };
}

/**
 * 공격 시차 스태거(ms) — 0.4~0.7s 범위 안에서 개체 슬롯을 고르게 분배한다(결정적).
 *   예: 2마리 → 400 / 700 · 3마리 → 400 / 550 / 700 · 4마리 → 400 / 500 / 600 / 700
 */
export function computeAttackStaggerMs(slotIndex, attackerCount = 1) {
  const count = Math.floor(clamp(finiteOr(Number(attackerCount), 1), 1, 99));
  const slot = Math.floor(clamp(finiteOr(Number(slotIndex), 0), 0, count - 1));
  if (count === 1) return STAGGER_MIN_MS;
  return Math.round(STAGGER_MIN_MS + (STAGGER_MAX_MS - STAGGER_MIN_MS) * (slot / (count - 1)));
}

/** 밸런스 기준표 무결성 검증(프로필·상한·리쉬·스태거). */
export function validateAiBalance() {
  const problems = [];
  const keys = Object.keys(ENEMY_PROFILES);
  if (keys.length !== ENEMY_TYPE_ORDER.length) problems.push('profile_count_mismatch');
  const passive = keys.filter((k) => ENEMY_PROFILES[k].aggroMode === AGGRO_MODE.PASSIVE).sort();
  const aggressive = keys.filter((k) => ENEMY_PROFILES[k].aggroMode === AGGRO_MODE.AGGRESSIVE).sort();
  if (passive.join(',') !== PASSIVE_TYPES.slice().sort().join(',')) problems.push('passive_roster_mismatch');
  if (aggressive.join(',') !== AGGRESSIVE_TYPES.slice().sort().join(',')) problems.push('aggressive_roster_mismatch');
  for (let i = 0; i < keys.length; i++) {
    const p = ENEMY_PROFILES[keys[i]];
    if (p.id !== keys[i]) problems.push('id_mismatch:' + keys[i]);
    if (!p.nameKo) problems.push('missing_nameKo:' + keys[i]);
    if (!(p.leashRadius >= LEASH_RANGE_MIN && p.leashRadius <= LEASH_RANGE_MAX)) problems.push('leash_out_of_range:' + keys[i]);
    if (p.aggroMode === AGGRO_MODE.PASSIVE && p.aggroRadius !== 0) problems.push('passive_aggro_must_be_0:' + keys[i]);
    if (p.aggroMode === AGGRO_MODE.AGGRESSIVE && !(p.aggroRadius > 0)) problems.push('aggressive_aggro_missing:' + keys[i]);
    if (!(p.attackRange > 0)) problems.push('bad_attackRange:' + keys[i]);
    if (!(p.attackCooldownMs > 0)) problems.push('bad_cooldown:' + keys[i]);
    if (!(p.moveSpeed > 0)) problems.push('bad_moveSpeed:' + keys[i]);
  }
  if (resolveChaserCap({ zone: 'field' }).cap !== FIELD_CHASER_CAP) problems.push('field_cap_mismatch');
  if (resolveChaserCap({ zone: 'field', bossFight: true }).cap !== FIELD_BOSS_CHASER_CAP) problems.push('field_boss_cap_mismatch');
  if (resolveChaserCap({ zone: 'dungeon' }).cap !== DEFAULT_DUNGEON_CHASER_CAP) problems.push('dungeon_cap_default_mismatch');
  if (resolveChaserCap({ zone: 'dungeon', dungeonCap: 3 }).cap !== 3) problems.push('dungeon_cap_3_mismatch');
  if (resolveChaserCap({ zone: 'dungeon', dungeonCap: 9 }).cap !== DUNGEON_CHASER_CAP_MAX) problems.push('dungeon_cap_clamp_mismatch');
  const s2 = [computeAttackStaggerMs(0, 2), computeAttackStaggerMs(1, 2)];
  const s3 = [computeAttackStaggerMs(0, 3), computeAttackStaggerMs(1, 3), computeAttackStaggerMs(2, 3)];
  if (s2.join(',') !== '400,700') problems.push('stagger_2_mismatch');
  if (s3.join(',') !== '400,550,700') problems.push('stagger_3_mismatch');
  for (let i = 0; i < 4; i++) { const v = computeAttackStaggerMs(i, 4); if (!(v >= STAGGER_MIN_MS && v <= STAGGER_MAX_MS)) problems.push('stagger_out_of_range:' + i); }
  if (!(SOCIAL_AGGRO.radiusMeters > 0) || !(SOCIAL_AGGRO.maxHelpers >= 1)) problems.push('bad_social_aggro');
  return { ok: problems.length === 0, problems, count: keys.length, passive, aggressive };
}

/* ═══════════════════════════════════════════════════════════════════════════
   AI 컨트롤러 — createEnemyAI(options)
   ═══════════════════════════════════════════════════════════════════════════ */
const ENEMY_STATE = Object.freeze({ IDLE: 'idle', CHASE: 'chase', ATTACK: 'attack', RETURN: 'return' });
export const ENEMY_STATES = ENEMY_STATE;

export const AI_DEFAULTS = Object.freeze({
  zone: 'field',
  bossFight: false,
  dungeonCap: DEFAULT_DUNGEON_CHASER_CAP,
  socialRadiusMeters: SOCIAL_AGGRO.radiusMeters,
  socialMaxHelpers: SOCIAL_AGGRO.maxHelpers,
  socialForPassive: false,
  lostRangeMul: LOST_RANGE_MUL,
  returnSpeedMul: RETURN_SPEED_MUL,
  returnHealPerSec: RETURN_HEAL_PER_SEC,
  attackGapMs: DEFAULT_ATTACK_GAP_MS,
  maxStepMs: 5000
});

function normalizePlayer(player) {
  if (!isPlainObject(player)) return null;
  const x = Number(player.x), z = Number(player.z);
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  return { x, z, inSafeZone: player.inSafeZone === true, isDead: player.isDead === true || player.dead === true };
}

function dist2D(ax, az, bx, bz) { const dx = ax - bx, dz = az - bz; return Math.sqrt(dx * dx + dz * dz); }

export function createEnemyAI(options = {}) {
  const opt = isPlainObject(options) ? options : {};
  const cfg = Object.assign({}, AI_DEFAULTS);
  if (typeof opt.zone === 'string' && opt.zone.trim()) cfg.zone = opt.zone.trim();
  if (opt.bossFight === true) cfg.bossFight = true;
  if (Number.isInteger(opt.dungeonCap)) cfg.dungeonCap = clamp(opt.dungeonCap, DUNGEON_CHASER_CAP_MIN, DUNGEON_CHASER_CAP_MAX);
  if (Number.isFinite(opt.socialRadiusMeters) && opt.socialRadiusMeters >= 0) cfg.socialRadiusMeters = opt.socialRadiusMeters;
  if (Number.isInteger(opt.socialMaxHelpers) && opt.socialMaxHelpers >= 0) cfg.socialMaxHelpers = opt.socialMaxHelpers;
  if (typeof opt.socialForPassive === 'boolean') cfg.socialForPassive = opt.socialForPassive;
  if (Number.isFinite(opt.attackGapMs) && opt.attackGapMs >= 0) cfg.attackGapMs = opt.attackGapMs;
  if (Number.isFinite(opt.maxStepMs) && opt.maxStepMs > 0) cfg.maxStepMs = opt.maxStepMs;

  const enemies = new Map();
  const order = [];
  let capInfo = resolveChaserCap({ zone: cfg.zone, bossFight: cfg.bossFight, dungeonCap: cfg.dungeonCap });

  let offsetMs = 0;
  let lastAttackAt = -Infinity;
  let lastPlayerPos = null;
  let tickEvents = [];
  let recentEvents = [];
  const disengageReasons = {};
  const counters = { attacks: 0, engages: 0, disengages: 0, returns: 0, provokes: 0, socialJoins: 0, maxChasersSeen: 0, evictions: 0 };

  function emit(name, payload) {
    const fn = opt['on' + name];
    if (typeof fn === 'function') { try { fn(payload); } catch (e) { /* 사용자 훅 오류는 AI 진행을 막지 않는다 */ } }
  }

  function logEvent(type, payload) {
    const ev = Object.assign({}, payload || {}, { type, at: offsetMs });
    tickEvents.push(ev);
    recentEvents.push(ev);
    if (recentEvents.length > 30) recentEvents.shift();
    return ev;
  }

  function engagedList() {
    const out = [];
    for (let i = 0; i < order.length; i++) {
      const e = enemies.get(order[i]);
      if (e && e.aggro && e.hp > 0 && (e.state === ENEMY_STATE.CHASE || e.state === ENEMY_STATE.ATTACK)) out.push(e);
    }
    return out;
  }
  function engagedCount() { return engagedList().length; }

  function disengage(e, now, reason) {
    if (!e || (!e.aggro && e.state !== ENEMY_STATE.CHASE && e.state !== ENEMY_STATE.ATTACK)) return false;
    e.aggro = false;
    e.state = ENEMY_STATE.RETURN;
    e.lastReason = reason;
    counters.disengages += 1;
    disengageReasons[reason] = (disengageReasons[reason] || 0) + 1;
    logEvent('disengage', { id: e.id, reason });
    emit('Disengage', { id: e.id, type: e.type, reason, at: now });
    return true;
  }

  function evictFarthest(exceptId, refPos) {
    const engaged = engagedList();
    let victim = null;
    let best = -1;
    for (let i = 0; i < engaged.length; i++) {
      const e = engaged[i];
      if (e.id === exceptId) continue;
      const d = refPos ? dist2D(e.x, e.z, refPos.x, refPos.z) : dist2D(e.x, e.z, e.spawnX, e.spawnZ);
      if (d > best + 1e-9) { best = d; victim = e; }
    }
    if (victim) { counters.evictions += 1; disengage(victim, offsetMs, 'cap_evicted'); }
    return victim ? victim.id : null;
  }

  function engage(e, now, reason, staggerPlan) {
    if (!e || e.hp <= 0) return false;
    if (e.aggro) return false;
    if (e.state === ENEMY_STATE.RETURN) return false; // 복귀 중에는 다시 달려들지 않는다
    let evicted = null;
    if (engagedCount() >= capInfo.cap) {
      if (reason !== 'provoked') return false;
      evicted = evictFarthest(e.id, lastPlayerPos); // 직접 맞은 몹은 반드시 반격 — 가장 먼 추격자 1마리를 내보내 상한 유지
      if (engagedCount() >= capInfo.cap) return false;
    }
    const existing = engagedCount();
    const plan = staggerPlan && Number.isFinite(staggerPlan.slot) && Number.isFinite(staggerPlan.count) ? staggerPlan : null;
    e.aggro = true;
    e.state = ENEMY_STATE.CHASE;
    e.lastReason = reason;
    e.staggerMs = plan ? computeAttackStaggerMs(plan.slot, plan.count) : computeAttackStaggerMs(existing, existing + 1);
    e.nextAttackAt = now + e.staggerMs;
    counters.engages += 1;
    logEvent('engage', { id: e.id, reason, staggerMs: e.staggerMs, evicted });
    emit('Engage', { id: e.id, type: e.type, reason, staggerMs: e.staggerMs, at: now, evicted });
    return true;
  }

  /* ── 몬스터 등록 / 제거 ─────────────────────────────────────────────── */
  function addEnemy(spec) {
    if (!isPlainObject(spec)) return { ok: false, reason: 'invalid_spec' };
    const id = spec.id != null ? String(spec.id).trim() : '';
    if (!id) return { ok: false, reason: 'missing_id' };
    if (enemies.has(id)) return { ok: false, reason: 'duplicate_id', id };
    const typeKey = resolveEnemyType(spec.type);
    if (!typeKey) return { ok: false, reason: 'unknown_type', type: spec.type == null ? null : String(spec.type) };
    const x = Number(spec.x), z = Number(spec.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return { ok: false, reason: 'invalid_position' };
    const profile = ENEMY_PROFILES[typeKey];
    let maxHp = Number.isFinite(Number(spec.maxHp)) && Number(spec.maxHp) > 0 ? Number(spec.maxHp) : 100;
    let hp = Number.isFinite(Number(spec.hp)) ? clamp(Number(spec.hp), 0, maxHp) : maxHp;
    if (spec.hp === undefined && spec.maxHp === undefined) hp = 100;
    const e = {
      id, type: typeKey, nameKo: profile.nameKo, aggroMode: profile.aggroMode,
      aggroRadius: profile.aggroRadius, leashRadius: profile.leashRadius,
      attackRange: profile.attackRange, attackCooldownMs: profile.attackCooldownMs, moveSpeed: profile.moveSpeed,
      spawnX: x, spawnZ: z, x, z, hp, maxHp,
      state: ENEMY_STATE.IDLE, aggro: false, staggerMs: 0, nextAttackAt: 0, lastReason: null
    };
    enemies.set(id, e);
    order.push(id);
    return { ok: true, id, enemy: describeEnemy(e) };
  }

  function removeEnemy(id) {
    const key = id != null ? String(id) : '';
    if (!enemies.has(key)) return { ok: false, reason: 'unknown_enemy', id: key || null };
    enemies.delete(key);
    const idx = order.indexOf(key);
    if (idx !== -1) order.splice(idx, 1);
    return { ok: true, id: key };
  }

  /* ── 플레이어 선제 공격 / 도발 — 개별 인식 ──────────────────────────── */
  function provoke(targetId, playerOrOpts, maybeOpts) {
    const key = targetId != null ? String(targetId) : '';
    const target = enemies.get(key);
    if (!target) return { ok: false, reason: 'unknown_enemy', id: key || null };
    if (target.hp <= 0) return { ok: false, reason: 'dead_enemy', id: key };
    let p = null;
    let o = {};
    const firstIsPlayer = isPlainObject(playerOrOpts) && Number.isFinite(Number(playerOrOpts.x)) && Number.isFinite(Number(playerOrOpts.z));
    if (firstIsPlayer) {
      p = normalizePlayer(playerOrOpts);
      if (isPlainObject(maybeOpts)) o = maybeOpts;
    } else if (isPlainObject(playerOrOpts)) {
      o = playerOrOpts; // provoke(id) · provoke(id, { social:false }) · onPlayerAttack(id, null, opts)
      if (isPlainObject(maybeOpts)) o = maybeOpts;
    }
    if (p) lastPlayerPos = p;
    counters.provokes += 1;
    const now = offsetMs;
    const wasAggro = target.aggro;
    const engagedDirect = target.aggro ? true : engage(target, now, 'provoked');
    const helpers = [];
    if (o.social !== false && (target.aggroMode === AGGRO_MODE.AGGRESSIVE || cfg.socialForPassive)) {
      const maxHelpers = Math.max(0, Number.isInteger(o.maxHelpers) ? o.maxHelpers : cfg.socialMaxHelpers);
      const radius = Number.isFinite(o.radius) ? Number(o.radius) : cfg.socialRadiusMeters;
      const cands = [];
      for (let i = 0; i < order.length; i++) {
        const e = enemies.get(order[i]);
        if (!e || e.id === target.id) continue;
        if (e.aggro || e.state !== ENEMY_STATE.IDLE || e.hp <= 0) continue;
        if (e.aggroMode !== AGGRO_MODE.AGGRESSIVE && !cfg.socialForPassive) continue;
        const d = dist2D(e.x, e.z, target.x, target.z);
        if (d <= radius + 1e-9) cands.push({ e, d });
      }
      cands.sort((a, b) => (a.d - b.d) || (a.e.id < b.e.id ? -1 : a.e.id > b.e.id ? 1 : 0));
      const baseEngaged = engagedCount();
      const room = Math.max(0, capInfo.cap - baseEngaged);
      const newHelpers = Math.max(0, Math.min(maxHelpers, room, cands.length));
      for (let i = 0; i < cands.length && helpers.length < maxHelpers; i++) {
        const helper = cands[i].e;
        if (engage(helper, now, 'social_aggro', { slot: baseEngaged + helpers.length, count: baseEngaged + newHelpers })) { helpers.push(helper.id); counters.socialJoins += 1; }
      }
    }
    logEvent('provoke', { id: target.id, engaged: engagedDirect, wasAggro, helpers });
    emit('Provoked', { id: target.id, type: target.type, engaged: engagedDirect, wasAggro, helpers, at: now });
    return { ok: true, id: target.id, engaged: engagedDirect, wasAggro, helpers, chaserCount: engagedCount(), cap: capInfo.cap };
  }

  function onPlayerAttack(targetId, player, opts = {}) { return provoke(targetId, player, opts); }

  /* ── 시계 진행 — tick(dtMs, player) ─────────────────────────────────── */
  function tick(dtMs = 16, player = null) {
    const raw = Number(dtMs);
    if (!Number.isFinite(raw) || raw < 0) return getState(); // 음수/NaN dt 무시
    const dt = Math.min(raw, cfg.maxStepMs);
    offsetMs += dt;
    const now = offsetMs;
    const p = normalizePlayer(player);
    if (p) lastPlayerPos = { x: p.x, z: p.z };
    tickEvents = [];

    const cannotAggro = !!p && (p.isDead || p.inSafeZone);

    // 1) 안전지대·사망 → 즉시 어그로 해제
    if (cannotAggro) {
      const reason = p.isDead ? 'player_dead' : 'safe_zone';
      const engaged = engagedList();
      for (let i = 0; i < engaged.length; i++) disengage(engaged[i], now, reason);
    }

    // 2) 리쉬(스폰 12~14m 이탈) · 추적 포기 거리 → 즉시 어그로 해제
    const all = order.map((id) => enemies.get(id)).filter(Boolean);
    for (let i = 0; i < all.length; i++) {
      const e = all[i];
      if (!e.aggro) continue;
      const dSpawn = dist2D(e.x, e.z, e.spawnX, e.spawnZ);
      if (dSpawn > e.leashRadius + 1e-9) { disengage(e, now, 'leash'); continue; }
      if (p) {
        const dPlayer = dist2D(e.x, e.z, p.x, p.z);
        const lostRadius = Math.max(e.aggroRadius, MIN_LOST_BASE_RADIUS) * cfg.lostRangeMul;
        if (dPlayer > lostRadius + 1e-9) disengage(e, now, 'lost');
      }
    }

    // 3) 복귀 — 제자리로 걸어가며 HP 회복, 도착하면 풀 회복 + 대기
    for (let i = 0; i < all.length; i++) {
      const e = all[i];
      if (e.state !== ENEMY_STATE.RETURN) continue;
      if (e.hp > 0) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * cfg.returnHealPerSec * (dt / 1000));
      const dSpawn = dist2D(e.x, e.z, e.spawnX, e.spawnZ);
      const step = e.moveSpeed * cfg.returnSpeedMul * (dt / 1000);
      if (step >= dSpawn - 1e-9 || dSpawn <= 1e-9) {
        e.x = e.spawnX; e.z = e.spawnZ;
        if (e.hp > 0) { e.hp = e.maxHp; e.state = ENEMY_STATE.IDLE; counterReturn(e, now); }
      } else if (dSpawn > 0) {
        const k = step / dSpawn;
        e.x += (e.spawnX - e.x) * k;
        e.z += (e.spawnZ - e.z) * k;
      }
    }

    // 4) 추격·공격 — 상한 안의 개체만. 공격은 스태거 + 최소 간격 보호로 같은 프레임 겹침 방지
    if (p && !cannotAggro) {
      for (let i = 0; i < all.length; i++) {
        const e = all[i];
        if (!e.aggro || e.hp <= 0) continue;
        const d = dist2D(e.x, e.z, p.x, p.z);
        if (d > e.attackRange + 1e-9) {
          const step = e.moveSpeed * (dt / 1000);
          const remain = d - e.attackRange;
          if (step >= remain) {
            e.x += (p.x - e.x) * (remain / d);
            e.z += (p.z - e.z) * (remain / d);
          } else {
            e.x += (p.x - e.x) * (step / d);
            e.z += (p.z - e.z) * (step / d);
          }
        }
        const dNow = dist2D(e.x, e.z, p.x, p.z);
        if (dNow <= e.attackRange + 1e-9) {
          e.state = ENEMY_STATE.ATTACK;
          if (now >= e.nextAttackAt - 1e-9) {
            if (now - lastAttackAt < cfg.attackGapMs - 1e-9) {
              e.nextAttackAt = lastAttackAt + cfg.attackGapMs; // 같은 프레임 동시 타격 금지
            } else {
              lastAttackAt = now;
              e.nextAttackAt = now + e.attackCooldownMs;
              counters.attacks += 1;
              logEvent('attack', { id: e.id, enemyType: e.type });
              emit('Attack', { id: e.id, type: e.type, at: now, player: { x: p.x, z: p.z } });
            }
          }
        } else {
          e.state = ENEMY_STATE.CHASE;
        }
      }
    }

    // 5) 선공 인식 — 인식 반경 내 진입 시 가까운 순서로 상한까지
    if (p && !cannotAggro) {
      const idle = [];
      for (let i = 0; i < all.length; i++) {
        const e = all[i];
        if (!e || e.aggro || e.state !== ENEMY_STATE.IDLE || e.hp <= 0) continue;
        if (e.aggroMode !== AGGRO_MODE.AGGRESSIVE) continue;
        const d = dist2D(e.x, e.z, p.x, p.z);
        if (d > e.aggroRadius + 1e-9) continue;
        if (dist2D(e.x, e.z, e.spawnX, e.spawnZ) > e.leashRadius + 1e-9) continue;
        idle.push({ e, d });
      }
      idle.sort((a, b) => (a.d - b.d) || (a.e.id < b.e.id ? -1 : a.e.id > b.e.id ? 1 : 0));
      const baseEngaged = engagedCount();
      const room = Math.max(0, capInfo.cap - baseEngaged);
      const newCount = Math.max(0, Math.min(idle.length, room));
      for (let i = 0; i < idle.length && i < newCount; i++) {
        engage(idle[i].e, now, 'aggro_radius', { slot: baseEngaged + i, count: baseEngaged + newCount });
      }
    }

    const ch = engagedCount();
    if (ch > counters.maxChasersSeen) counters.maxChasersSeen = ch;
    return getState();
  }

  function counterReturn(e, now) {
    counters.returns += 1;
    e.lastReason = 'returned';
    logEvent('returned', { id: e.id });
    emit('Return', { id: e.id, type: e.type, at: now });
  }

  /* ── 지역·상한 변경 ─────────────────────────────────────────────────── */
  function enforceCap() {
    const engaged = engagedList();
    if (engaged.length <= capInfo.cap) return [];
    engaged.sort((a, b) => {
      const da = lastPlayerPos ? dist2D(a.x, a.z, lastPlayerPos.x, lastPlayerPos.z) : dist2D(a.x, a.z, a.spawnX, a.spawnZ);
      const db = lastPlayerPos ? dist2D(b.x, b.z, lastPlayerPos.x, lastPlayerPos.z) : dist2D(b.x, b.z, b.spawnX, b.spawnZ);
      return (db - da) || (a.id < b.id ? -1 : 1);
    });
    const evicted = [];
    for (let i = 0; i < engaged.length && engagedCount() > capInfo.cap; i++) {
      counters.evictions += 1;
      if (disengage(engaged[i], offsetMs, 'cap_evicted')) evicted.push(engaged[i].id);
    }
    return evicted;
  }

  function setZone(zone, opts = {}) {
    const z = typeof zone === 'string' && zone.trim() ? zone.trim() : cfg.zone;
    const o = isPlainObject(opts) ? opts : {};
    cfg.zone = z;
    if (typeof o.bossFight === 'boolean') cfg.bossFight = o.bossFight;
    if (Number.isInteger(o.dungeonCap)) cfg.dungeonCap = clamp(o.dungeonCap, DUNGEON_CHASER_CAP_MIN, DUNGEON_CHASER_CAP_MAX);
    capInfo = resolveChaserCap({ zone: cfg.zone, bossFight: cfg.bossFight, dungeonCap: cfg.dungeonCap });
    const evicted = enforceCap();
    return Object.assign({ ok: true, evicted }, capInfo);
  }
  function setBossFight(flag) { return setZone(cfg.zone, { bossFight: flag === true }); }
  function setDungeonCap(n) {
    if (!Number.isInteger(n)) return { ok: false, reason: 'invalid_dungeon_cap', dungeonCap: cfg.dungeonCap };
    const clamped = clamp(n, DUNGEON_CHASER_CAP_MIN, DUNGEON_CHASER_CAP_MAX);
    cfg.dungeonCap = clamped;
    capInfo = resolveChaserCap({ zone: cfg.zone, bossFight: cfg.bossFight, dungeonCap: cfg.dungeonCap });
    const evicted = enforceCap();
    return Object.assign({}, capInfo, { ok: true, clamped: clamped !== n, evicted });
  }

  function reset() {
    enemies.clear(); order.length = 0;
    offsetMs = 0; lastAttackAt = -Infinity; lastPlayerPos = null;
    tickEvents = []; recentEvents = [];
    for (const k of Object.keys(disengageReasons)) delete disengageReasons[k];
    counters.attacks = 0; counters.engages = 0; counters.disengages = 0; counters.returns = 0;
    counters.provokes = 0; counters.socialJoins = 0; counters.maxChasersSeen = 0; counters.evictions = 0;
    capInfo = resolveChaserCap({ zone: cfg.zone, bossFight: cfg.bossFight, dungeonCap: cfg.dungeonCap });
    return getState();
  }

  function describeEnemy(e) {
    return {
      id: e.id, type: e.type, nameKo: e.nameKo, aggroMode: e.aggroMode,
      x: round3(e.x), z: round3(e.z), spawnX: e.spawnX, spawnZ: e.spawnZ,
      hp: round3(e.hp), maxHp: e.maxHp, state: e.state, aggro: e.aggro,
      staggerMs: e.staggerMs, nextAttackAt: round3(e.nextAttackAt), lastReason: e.lastReason
    };
  }

  function getState() {
    const engaged = engagedList();
    return {
      module: MODULE_ID, version: MODULE_VERSION,
      zone: capInfo.zone, bossFight: capInfo.bossFight,
      chaserCap: capInfo.cap, chaserCount: engaged.length, chasers: engaged.map((e) => e.id),
      maxChasersSeen: counters.maxChasersSeen,
      enemies: order.map((id) => describeEnemy(enemies.get(id))).filter(Boolean),
      counters: Object.assign({}, counters),
      disengageReasons: Object.assign({}, disengageReasons),
      events: tickEvents.slice(), recentEvents: recentEvents.slice(),
      now: round3(offsetMs)
    };
  }

  return {
    cfg, capInfo: () => Object.assign({}, capInfo),
    addEnemy, removeEnemy,
    provoke, onPlayerAttack,
    tick,
    setZone, setBossFight, setDungeonCap,
    reset, getState,
    getEnemy: (id) => { const e = enemies.get(String(id)); return e ? describeEnemy(e) : null; },
    engagedCount,
    enemies
  };
}

export default createEnemyAI;
