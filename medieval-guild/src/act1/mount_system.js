// mount_system.js — 《다크 솔트: 꺼져가는 등불의 순례》 군마(탈것) 5대 기능 코어 모듈
// ─────────────────────────────────────────────────────────────────────────────
// · 박지훈 님 확정 규칙(2026-12-25): 「군마(탈것) 핵심 기능 5종」
//    ① 호루라기 소환 — 제자리에서 즉시 소환(지연 summonDelayMs 후 도착 · 재소환 쿨다운 summonCooldownMs)
//    ② 탑승·하차 — 야외 전용, 탑승 중 이동속도 ×1.75(5.95 m/s) · 하차 시 도보
//    ③ 질주 돌진 — 넉백(chargeKnockbackDistance) + 짧은 기절(chargeStunMs) · 대상 1회 판정 · 쿨다운
//    ④ 마상 베기 — 부채꼴 판정(거리 slashRange · 각 slashArcDeg) + 쿨다운 + 피해 배율
//    ⑤ 안장 가방 — 군마가 곁에 있을 때(소환 완료/탑승 중) 가방 +12칸
//   + PR #795(낡은 군마·흑마·백마) · PR #799(중갑 흑마·중갑 백마 판금 마갑) 군마 5종 .glb 레지스트리 매핑
// ─────────────────────────────────────────────────────────────────────────────
// · 이동 속도 밸런스 정본(2026-12-27 개정 · player_stats_speed.js 와 1:1 — 2026-12-26 20:35 확정의 상대 배율 유지):
//    · 기본 도보 100% = 3.40 m/s (야외 마을·필드 · 2026-12-27 "스케이트보드탄줄" 보정으로 4.20 → 3.40)
//    · 실내(오두막·촌장집·여관·던전·수로) 도보 = ×0.60 = 2.04 m/s
//    · 도보 최종 상한 CAP = 135% = 4.59 m/s (야외) · 2.754 m/s (실내)
//    · 신발 등급별 이동 속도: 일반 +4% · 고급 +7% · 희귀 +10% · 영웅 +13% · 세트 +15% · 전설 +16% · 유니크 +18% · 신화 +20%
//    · 군마 탑승 기본 = ×1.75 = 5.95 m/s (신발 옵션은 50%만 반영)
//    · 군마 질주 돌진 = ×1.20(탑승 기준) → 최종 상한 ×2.10 = 7.14 m/s
//    · 가방 이동 속도 스탯 창과 실제 인게임 player.speed 가 항상 1:1 동일한 computeMoveSpeed() 공식을 공유한다.
// ─────────────────────────────────────────────────────────────────────────────
// · 공개 API (본편 act1.html 에 다음 PR에서 1줄로 붙인다):
//     import { createMountSystem, computeMoveSpeed, MOUNT_MODELS } from './src/act1/mount_system.js';
//     const mount = createMountSystem({ modelId: 'old_warhorse', onWhistle(){...}, onSummoned(){...} });
//     mount.whistle() → mount.update(dtMs) → mount.mount(distance) → mount.charge(dir) / mount.slash(yaw)
//     mount.getMoveSpeed().speed (m/s) · mount.getInventoryCapacity(24) → { base:24, bonus:12, capacity:36 }
//   헤드리스(Node)에서도 전부 동작(결정적 · 시계는 update(dtMs) 로만 흐른다 · 난수 0).
// ─────────────────────────────────────────────────────────────────────────────
// · 금지/부작용 없음: 의존성 0(정적 import 0) · THREE 0 · DOM 0 · Math.random 0 · localStorage 0.
//   잘못된 입력(미지 모델·NaN·프로토타입 오염 키)은 상태를 바꾸지 않고 { ok:false, reason } 만 반환한다.
// ─────────────────────────────────────────────────────────────────────────────
export const MODULE_ID = 'act1_mount_system';
export const MODULE_VERSION = '1.0.0';

/* ═══════════════════════════════════════════════════════════════════════════
   안전 헬퍼
   ═══════════════════════════════════════════════════════════════════════════ */
const hasOwn = (obj, key) => obj != null && Object.prototype.hasOwnProperty.call(obj, key);

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    const keys = Object.keys(value);
    for (let i = 0; i < keys.length; i++) deepFreeze(value[keys[i]]);
  }
  return value;
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function round3(v) { return Math.round(v * 1000) / 1000; }
function round2(v) { return Math.round(v * 100) / 100; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

/* ═══════════════════════════════════════════════════════════════════════════
   단일 기준표 ① — 이동 속도 밸런스 정본 (2026-12-27 개정 · player_stats_speed.js 와 1:1)
   ═══════════════════════════════════════════════════════════════════════════ */
export const BASE_WALK_SPEED = 3.4;          // 기본 도보 100% — 야외(마을·필드) 맨발 기준 (m/s)
export const INDOOR_SPEED_MULT = 0.6;        // 실내(오두막·촌장집·여관·던전·수로) 도보 배율
export const INDOOR_WALK_SPEED = 2.04;       // 3.4 × 0.6
export const WALK_SPEED_CAP_MULT = 1.35;     // 도보 최종 상한 135%
export const WALK_SPEED_CAP = 4.59;          // 3.4 × 1.35 (야외)
export const INDOOR_WALK_SPEED_CAP = 2.754;  // 2.04 × 1.35 (실내)
export const MOUNT_SPEED_MULT = 1.75;        // 군마 탑승 기본 ×1.75
export const MOUNT_BASE_SPEED = 5.95;        // 3.4 × 1.75
export const MOUNT_SHOE_REFLECT = 0.5;       // 탑승 시 신발 옵션은 50%만 반영
export const MOUNT_CHARGE_BOOST = 1.2;       // 질주 돌진 = 탑승 속도 × 1.20 (1.75 × 1.2 = 2.10)
export const MOUNT_SPEED_CAP_MULT = 2.1;     // 탑승·질주 최종 상한 210%
export const MOUNT_SPEED_CAP = 7.14;         // 3.4 × 2.10
export const SADDLE_BAG_SLOTS = 12;          // 안장 가방 +12칸

export const SHOE_GRADES = deepFreeze({
  common: { key: 'common', nameKo: '일반', bonus: 0.04 },
  advanced: { key: 'advanced', nameKo: '고급', bonus: 0.07 },
  rare: { key: 'rare', nameKo: '희귀', bonus: 0.10 },
  epic: { key: 'epic', nameKo: '영웅', bonus: 0.13 },
  set: { key: 'set', nameKo: '세트', bonus: 0.15 },
  legendary: { key: 'legendary', nameKo: '전설', bonus: 0.16 },
  unique: { key: 'unique', nameKo: '유니크', bonus: 0.18 },
  mythic: { key: 'mythic', nameKo: '신화', bonus: 0.20 }
});
export const SHOE_GRADE_ORDER = deepFreeze(['common', 'advanced', 'rare', 'epic', 'set', 'legendary', 'unique', 'mythic']);

const SHOE_ALIASES = deepFreeze({
  normal: 'common', common: 'common', '일반': 'common',
  uncommon: 'advanced', advanced: 'advanced', '고급': 'advanced',
  rare: 'rare', '희귀': 'rare',
  epic: 'epic', hero: 'epic', '영웅': 'epic',
  set: 'set', '세트': 'set',
  legendary: 'legendary', legend: 'legendary', '전설': 'legendary',
  unique: 'unique', '유니크': 'unique',
  mythic: 'mythic', myth: 'mythic', '신화': 'mythic'
});

/** 신발 등급(영문 키 또는 한글 이름) → 이동 속도 보너스(0.04 … 0.20). 모르면 0. */
export function resolveShoeGrade(grade) {
  if (typeof grade !== 'string') return null;
  const raw = grade.trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (hasOwn(SHOE_ALIASES, raw)) return SHOE_ALIASES[raw];
  if (hasOwn(SHOE_ALIASES, lower)) return SHOE_ALIASES[lower];
  const keys = Object.keys(SHOE_GRADES);
  for (let i = 0; i < keys.length; i++) {
    if (SHOE_GRADES[keys[i]].nameKo === raw) return keys[i];
  }
  return null;
}

export function resolveShoeBonus(gradeOrBonus) {
  if (typeof gradeOrBonus === 'number') return Number.isFinite(gradeOrBonus) ? clamp(gradeOrBonus, 0, 1) : 0;
  const key = resolveShoeGrade(gradeOrBonus);
  return key ? SHOE_GRADES[key].bonus : 0;
}

/**
 * 이동 속도 단일 공식 — 가방 스탯 창과 인게임 player.speed 가 항상 같은 값을 쓴다.
 * @param {object} input { mounted?:boolean, charging?:boolean, shoeGrade?:string, shoeBonus?:number, walkBuffPct?:number, indoor?:boolean }
 * @returns {object} speed(m/s) · multiplier(×) · percent(%) + 도보/탑승/질주 각각의 계산값
 */
export function computeMoveSpeed(input = {}) {
  const o = input && typeof input === 'object' ? input : {};
  let shoe = 0;
  if (Number.isFinite(o.shoeBonus)) {
    shoe = clamp(o.shoeBonus, 0, 1);
  } else if (o.shoeGrade != null) {
    shoe = resolveShoeBonus(o.shoeGrade);
  }
  const buff = clamp(finiteOr(o.walkBuffPct, finiteOr(o.buffPct, 0)), 0, 1);
  const bonus = clamp(shoe + buff, 0, 1);
  const indoor = o.indoor === true;
  const baseSpeed = indoor ? INDOOR_WALK_SPEED : BASE_WALK_SPEED;

  // ① 도보: (실내 배율 0.60) × (100% + 신발/버프) → 상한 135% (야외 4.59 m/s · 실내 2.754 m/s)
  const walkMultRaw = 1 + bonus;
  const walkMult = Math.min(walkMultRaw, WALK_SPEED_CAP_MULT);
  const walkSpeed = round3(baseSpeed * walkMult);

  // ② 군마 탑승 (야외 전용): ×1.75 × (1 + 보너스 × 50%) → 상한 210% (7.14 m/s)
  const mountMultRaw = MOUNT_SPEED_MULT * (1 + bonus * MOUNT_SHOE_REFLECT);
  const mountMult = Math.min(mountMultRaw, MOUNT_SPEED_CAP_MULT);
  const mountSpeed = round3(BASE_WALK_SPEED * mountMult);

  // ③ 질주 돌진: 탑승 속도 × 1.20 → 상한 210% (7.14 m/s)
  const chargeMultRaw = mountMult * MOUNT_CHARGE_BOOST;
  const chargeMult = Math.min(chargeMultRaw, MOUNT_SPEED_CAP_MULT);
  const chargeSpeed = round3(BASE_WALK_SPEED * chargeMult);

  const mounted = o.mounted === true;
  const charging = mounted && o.charging === true;
  const multiplier = charging ? chargeMult : mounted ? mountMult : walkMult;
  const speed = charging ? chargeSpeed : mounted ? mountSpeed : walkSpeed;

  return {
    mounted, charging, indoor,
    shoeBonus: shoe, buffBonus: buff, totalBonus: bonus,
    base: BASE_WALK_SPEED, baseSpeed, indoorMult: indoor ? INDOOR_SPEED_MULT : 1,
    walkMult: round3(walkMult), walkSpeed, walkCapped: walkMultRaw > WALK_SPEED_CAP_MULT + 1e-9,
    mountMult: round3(mountMult), mountSpeed, mountCapped: mountMultRaw > MOUNT_SPEED_CAP_MULT + 1e-9,
    chargeMult: round3(chargeMult), chargeSpeed, chargeCapped: chargeMultRaw > MOUNT_SPEED_CAP_MULT + 1e-9,
    multiplier: round3(multiplier), percent: round2(multiplier * 100), speed
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
   단일 기준표 ② — 군마 5종 .glb 레지스트리 (PR #795 · PR #799)
   ═══════════════════════════════════════════════════════════════════════════ */
export const MOUNT_MODELS = deepFreeze({
  old_warhorse: {
    id: 'old_warhorse', modelId: 'old_warhorse', nameKo: '낡은 군마', tierKo: '기본', roleKo: '경갑 · 탐험용',
    barding: false, speedMult: MOUNT_SPEED_MULT,
    file: './assets/glb/mount-old-warhorse.glb', icon: './assets/icons/glb/mount-old-warhorse.png',
    sourcePr: '#795', noteKo: '밤색 · 3구역(낡은 망루 폐허) 실배치 · 첫 군마'
  },
  black_warhorse: {
    id: 'black_warhorse', modelId: 'black_warhorse', nameKo: '흑마', tierKo: '기본', roleKo: '경갑 · 탐험용',
    barding: false, speedMult: MOUNT_SPEED_MULT,
    file: './assets/glb/mount-black-warhorse.glb', icon: './assets/icons/glb/mount-black-warhorse.png',
    sourcePr: '#795', noteKo: '검은 털 · SF3D 2K .glb'
  },
  white_warhorse: {
    id: 'white_warhorse', modelId: 'white_warhorse', nameKo: '백마', tierKo: '기본', roleKo: '경갑 · 탐험용',
    barding: false, speedMult: MOUNT_SPEED_MULT,
    file: './assets/glb/mount-white-warhorse.glb', icon: './assets/icons/glb/mount-white-warhorse.png',
    sourcePr: '#795', noteKo: '백색 털 · SF3D 2K .glb'
  },
  heavy_black_barded: {
    id: 'heavy_black_barded', modelId: 'heavy_black_barded', nameKo: '중갑 흑마', tierKo: '중갑기병', roleKo: '중갑기병 전용 · 판금 마갑',
    barding: true, speedMult: MOUNT_SPEED_MULT,
    file: './assets/glb/mount-heavy-black-barded.glb', icon: './assets/icons/glb/mount-heavy-black-barded.png',
    sourcePr: '#799', noteKo: '판금 마갑(Barding) · 중갑기병 전용 .glb'
  },
  heavy_white_barded: {
    id: 'heavy_white_barded', modelId: 'heavy_white_barded', nameKo: '중갑 백마', tierKo: '중갑기병', roleKo: '중갑기병 전용 · 판금 마갑',
    barding: true, speedMult: MOUNT_SPEED_MULT,
    file: './assets/glb/mount-heavy-white-barded.glb', icon: './assets/icons/glb/mount-heavy-white-barded.png',
    sourcePr: '#799', noteKo: '판금 마갑(Barding) · 중갑기병 전용 .glb'
  }
});

export const MOUNT_MODEL_ORDER = deepFreeze([
  'old_warhorse', 'black_warhorse', 'white_warhorse', 'heavy_black_barded', 'heavy_white_barded'
]);

export function getMountModel(id) {
  if (typeof id !== 'string' || !hasOwn(MOUNT_MODELS, id)) return null;
  return MOUNT_MODELS[id];
}

export function listMountModels() {
  return MOUNT_MODEL_ORDER.map((id) => MOUNT_MODELS[id]);
}

/** 레지스트리 무결성 — 5종 · 중복 0 · 필드 완비 · (exists 함수가 있으면) .glb/.png 실존 확인. */
export function validateMountRegistry(options = {}) {
  const opt = options && typeof options === 'object' ? options : {};
  const exists = typeof opt.exists === 'function' ? opt.exists : null;
  const problems = [];
  const missingFiles = [];

  if (MOUNT_MODEL_ORDER.length !== 5) problems.push('MOUNT_MODEL_ORDER length !== 5');
  const seen = new Set();
  for (let i = 0; i < MOUNT_MODEL_ORDER.length; i++) {
    const id = MOUNT_MODEL_ORDER[i];
    if (seen.has(id)) problems.push('duplicate id: ' + id);
    seen.add(id);
    if (!hasOwn(MOUNT_MODELS, id)) { problems.push('missing model: ' + id); continue; }
    const m = MOUNT_MODELS[id];
    if (m.id !== id) problems.push('id mismatch: ' + id);
    if (!m.nameKo) problems.push('missing nameKo: ' + id);
    if (!m.file || m.file.slice(-4) !== '.glb') problems.push('bad file: ' + id);
    if (!m.icon || m.icon.slice(-4) !== '.png') problems.push('bad icon: ' + id);
    if (m.sourcePr !== '#795' && m.sourcePr !== '#799') problems.push('bad sourcePr: ' + id);
    if (typeof m.barding !== 'boolean') problems.push('bad barding flag: ' + id);
    if (m.speedMult !== MOUNT_SPEED_MULT) problems.push('speedMult must equal ' + MOUNT_SPEED_MULT + ': ' + id);
  }
  const barded = MOUNT_MODEL_ORDER.filter((id) => MOUNT_MODELS[id].barding);
  if (barded.length !== 2) problems.push('barded models must be 2 (PR #799)');
  if (MOUNT_MODEL_ORDER.filter((id) => MOUNT_MODELS[id].sourcePr === '#795').length !== 3) problems.push('PR #795 models must be 3');

  if (exists) {
    for (let i = 0; i < MOUNT_MODEL_ORDER.length; i++) {
      const m = MOUNT_MODELS[MOUNT_MODEL_ORDER[i]];
      if (!exists(m.file)) missingFiles.push(m.file);
      if (!exists(m.icon)) missingFiles.push(m.icon);
    }
    if (missingFiles.length) problems.push('missing files: ' + missingFiles.length);
  }
  return { ok: problems.length === 0, count: MOUNT_MODEL_ORDER.length, problems, missingFiles };
}

/* ═══════════════════════════════════════════════════════════════════════════
   군마 5대 기능 파라미터 기본값
   ═══════════════════════════════════════════════════════════════════════════ */
export const MOUNT_STATE = deepFreeze({
  STABLED: 'stabled',       // 마구간/대기 — 호루라기 가능
  SUMMONING: 'summoning',   // 호루라기 소환 중(달려오는 중)
  SUMMONED: 'summoned',     // 곁에 도착 — 탑승 가능 · 안장 가방 활성
  MOUNTED: 'mounted'        // 탑승 중 — ×1.75 · 질주/마상 베기 가능 · 안장 가방 활성
});

export const MOUNT_DEFAULTS = deepFreeze({
  modelId: 'old_warhorse',
  // ① 호루라기 소환
  summonCooldownMs: 12000,
  summonDelayMs: 1200,
  summonDistance: 6.0,
  // ② 탑승·하차
  mountRange: 3.0,
  // ③ 질주 돌진
  chargeCooldownMs: 6000,
  chargeDurationMs: 450,
  chargeHitRadius: 2.2,
  chargeKnockbackDistance: 4.0,
  chargeStunMs: 700,
  // ④ 마상 베기
  slashCooldownMs: 1100,
  slashRange: 2.8,
  slashArcDeg: 120,
  slashDamageMult: 1.6,
  // ⑤ 안장 가방
  saddleBagSlots: SADDLE_BAG_SLOTS,
  // 한 스텝 최대 시간(탭 복귀 등 큰 dt 폭주 방지)
  maxStepMs: 5000
});

/** setLocationType 이 야외로 인정하는 값(필드는 전부 야외 · 실내/던전은 탑승 금지). */
export const OUTDOOR_LOCATIONS = deepFreeze(['outdoor', 'field', 'village', 'east_field', 'town', 'square', '야외', '필드', '마을']);

export function isOutdoorLocationType(type) {
  if (typeof type !== 'string') return false;
  const t = type.trim();
  if (!t) return false;
  const lower = t.toLowerCase();
  for (let i = 0; i < OUTDOOR_LOCATIONS.length; i++) {
    if (OUTDOOR_LOCATIONS[i] === t || OUTDOOR_LOCATIONS[i] === lower) return true;
  }
  return false;
}

/* ═══════════════════════════════════════════════════════════════════════════
   순수 기하 헬퍼 — 마상 베기 부채꼴 판정(yaw 규약: 0 = +Z, atan2(dx, dz))
   ═══════════════════════════════════════════════════════════════════════════ */
export function normalizeAngle(rad) {
  const TWO_PI = Math.PI * 2;
  let a = finiteOr(rad, 0);
  while (a > Math.PI) a -= TWO_PI;
  while (a <= -Math.PI) a += TWO_PI;
  return a;
}

/**
 * 마상 베기 판정 — origin 에서 facingYaw(라디안) 방향 부채꼴 안에 target 이 있는지.
 * @returns {{hit:boolean, reason:string|null, distance:number, angleDeg:number, range:number, arcDeg:number, damageMult:number}}
 */
export function computeSlashHit(origin, facingYaw, target, params = {}) {
  const p = params && typeof params === 'object' ? params : {};
  const range = finiteOr(p.range, MOUNT_DEFAULTS.slashRange);
  const arcDeg = finiteOr(p.arcDeg, MOUNT_DEFAULTS.slashArcDeg);
  const damageMult = finiteOr(p.damageMult, MOUNT_DEFAULTS.slashDamageMult);
  const out = { hit: false, reason: null, distance: 0, angleDeg: 0, range, arcDeg, damageMult };

  if (!origin || !target || !Number.isFinite(origin.x) || !Number.isFinite(origin.z) || !Number.isFinite(target.x) || !Number.isFinite(target.z)) {
    out.reason = 'no_position';
    return out;
  }
  const dx = target.x - origin.x;
  const dz = target.z - origin.z;
  const distance = Math.sqrt(dx * dx + dz * dz);
  out.distance = round3(distance);
  if (distance > range + 1e-9) { out.reason = 'out_of_range'; return out; }
  const targetYaw = Math.atan2(dx, dz);
  const diff = normalizeAngle(targetYaw - finiteOr(facingYaw, 0));
  out.angleDeg = round2(Math.abs(diff) * 180 / Math.PI);
  if (out.angleDeg > arcDeg / 2 + 1e-6) { out.reason = 'out_of_arc'; return out; }
  out.hit = true;
  out.reason = null;
  return out;
}

/* ═══════════════════════════════════════════════════════════════════════════
   컨트롤러 — createMountSystem(opts)
   ═══════════════════════════════════════════════════════════════════════════ */
export function createMountSystem(options = {}) {
  const opt = options && typeof options === 'object' ? options : {};
  const cfg = Object.assign({}, MOUNT_DEFAULTS, opt.config && typeof opt.config === 'object' ? opt.config : {});

  let modelId = (typeof opt.modelId === 'string' && hasOwn(MOUNT_MODELS, opt.modelId)) ? opt.modelId : MOUNT_DEFAULTS.modelId;
  let state = MOUNT_STATE.STABLED;

  const externalClock = typeof opt.now === 'function';
  let offsetMs = 0;
  function now() {
    let base = 0;
    if (externalClock) {
      try { base = finiteOr(Number(opt.now()), 0); } catch (e) { base = 0; }
    }
    return base + offsetMs;
  }

  let arriveAt = 0;
  let summonReadyAt = -Infinity;
  let chargeReadyAt = -Infinity;
  let slashReadyAt = -Infinity;
  let charging = null; // { dir, startedAt, until, hits:Set }
  let chargeCount = 0;
  let slashCount = 0;
  let whistleCount = 0;

  let locationType = typeof opt.locationType === 'string' && opt.locationType
    ? opt.locationType
    : (opt.outdoor === false ? 'indoor' : 'outdoor');
  let outdoor = isOutdoorLocationType(locationType) || opt.outdoor === true;

  const equip = {
    shoeGrade: opt.shoeGrade != null ? opt.shoeGrade : null,
    shoeBonus: Number.isFinite(opt.shoeBonus) ? opt.shoeBonus : undefined,
    walkBuffPct: finiteOr(opt.walkBuffPct, 0)
  };

  let inventoryAdapter = (opt.inventory && typeof opt.inventory === 'object') ? opt.inventory : null;
  let hadSaddleBag = false;

  function emit(name, payload) {
    const key = 'on' + name;
    if (typeof opt[key] === 'function') { try { opt[key](payload); } catch (e) { /* 사용자 훅 오류는 상태 진행을 막지 않는다 */ } }
  }

  function currentModel() { return MOUNT_MODELS[modelId]; }
  function isMounted() { return state === MOUNT_STATE.MOUNTED; }
  function isSummoned() { return state === MOUNT_STATE.SUMMONED; }
  function isSummoning() { return state === MOUNT_STATE.SUMMONING; }
  function isCharging() { return !!charging; }
  function isSaddleBagAvailable() { return state === MOUNT_STATE.SUMMONED || state === MOUNT_STATE.MOUNTED; }
  function getSaddleBagBonus() { return isSaddleBagAvailable() ? cfg.saddleBagSlots : 0; }

  function notifySaddleBag(reason) {
    const available = isSaddleBagAvailable();
    if (available === hadSaddleBag && reason !== 'init') return;
    hadSaddleBag = available;
    const bonus = getSaddleBagBonus();
    const info = { available, bonus, slots: cfg.saddleBagSlots, reason: reason || null };
    if (inventoryAdapter) {
      try {
        if (typeof inventoryAdapter.onCapacityChange === 'function') {
          const base = typeof inventoryAdapter.getBaseCapacity === 'function' ? inventoryAdapter.getBaseCapacity()
            : Number.isFinite(inventoryAdapter.baseCapacity) ? inventoryAdapter.baseCapacity
              : Number.isFinite(inventoryAdapter.capacity) ? inventoryAdapter.capacity : 0;
          inventoryAdapter.onCapacityChange(finiteOr(base, 0) + bonus, info);
        }
      } catch (e) { /* 어댑터 오류 무시 */ }
    }
    emit('SaddleBagChange', info);
  }

  function getMoveSpeed(overrides = {}) {
    const o = overrides && typeof overrides === 'object' ? overrides : {};
    const input = {
      mounted: o.mounted != null ? !!o.mounted : isMounted(),
      charging: o.charging != null ? !!o.charging : isCharging(),
      indoor: o.indoor != null ? !!o.indoor : !outdoor,
      buffPct: o.buffPct != null ? o.buffPct : (o.walkBuffPct != null ? o.walkBuffPct : equip.walkBuffPct)
    };
    if (o.shoeBonus != null) input.shoeBonus = o.shoeBonus;
    else if (o.shoeGrade != null) input.shoeGrade = o.shoeGrade;
    else if (equip.shoeBonus != null) input.shoeBonus = equip.shoeBonus;
    else if (equip.shoeGrade != null) input.shoeGrade = equip.shoeGrade;
    const res = computeMoveSpeed(input);
    res.modelId = modelId;
    res.state = state;
    return res;
  }

  function endCharge(reason) {
    if (!charging) return null;
    const ended = { dir: charging.dir, durationMs: now() - charging.startedAt, hits: charging.hits.size, reason: reason || 'finished' };
    charging = null;
    emit('ChargeEnd', ended);
    return ended;
  }

  function setState(next, reason) {
    if (state === next) return;
    state = next;
    emit('StateChange', { state, reason: reason || null });
  }

  /* ── ① 호루라기 소환 ────────────────────────────────────────────────── */
  function whistle() {
    if (state === MOUNT_STATE.MOUNTED) return { ok: false, reason: 'already_mounted', state };
    if (state === MOUNT_STATE.SUMMONING) return { ok: false, reason: 'summoning', remainingMs: Math.max(0, arriveAt - now()), state };
    if (state === MOUNT_STATE.SUMMONED) return { ok: false, reason: 'already_summoned', state };
    const t = now();
    const cd = Math.max(0, summonReadyAt - t);
    if (cd > 0) return { ok: false, reason: 'cooldown', remainingMs: cd, state };

    arriveAt = t + cfg.summonDelayMs;
    summonReadyAt = t + cfg.summonCooldownMs;
    whistleCount += 1;
    setState(MOUNT_STATE.SUMMONING, 'whistle');
    const payload = { modelId, model: currentModel(), delayMs: cfg.summonDelayMs, distance: cfg.summonDistance, arriveAt, cooldownMs: cfg.summonCooldownMs, count: whistleCount };
    emit('Whistle', payload);
    return { ok: true, state, modelId, model: currentModel(), delayMs: cfg.summonDelayMs, arriveAt, cooldownMs: cfg.summonCooldownMs };
  }

  /* ── 시계 진행 — 소환 도착·질주 종료 처리 ───────────────────────────── */
  function update(dtMs = 16) {
    const dt = clamp(finiteOr(Number(dtMs), 0), 0, cfg.maxStepMs);
    offsetMs += dt;
    const t = now();
    if (state === MOUNT_STATE.SUMMONING && t >= arriveAt) {
      setState(MOUNT_STATE.SUMMONED, 'arrived');
      emit('Summoned', { modelId, model: currentModel(), at: t });
      notifySaddleBag('summoned');
    }
    if (charging && t >= charging.until) endCharge('finished');
    return getState();
  }

  /* ── ② 탑승·하차 ───────────────────────────────────────────────────── */
  function mount(distance = 0) {
    if (state === MOUNT_STATE.MOUNTED) return { ok: false, reason: 'already_mounted', state };
    if (state !== MOUNT_STATE.SUMMONED) return { ok: false, reason: state === MOUNT_STATE.SUMMONING ? 'not_arrived' : 'not_summoned', state };
    if (!outdoor) return { ok: false, reason: 'indoor_not_allowed', state, locationType };
    const d = finiteOr(Number(distance), 0);
    if (d > cfg.mountRange + 1e-9) return { ok: false, reason: 'too_far', state, distance: d, maxDistance: cfg.mountRange };

    setState(MOUNT_STATE.MOUNTED, 'mount');
    const spd = getMoveSpeed();
    const payload = { modelId, model: currentModel(), speed: spd.speed, speedMult: spd.multiplier, percent: spd.percent };
    emit('Mount', payload);
    return Object.assign({ ok: true, state: state, distance: d }, payload);
  }

  function dismount() {
    if (state !== MOUNT_STATE.MOUNTED) return { ok: false, reason: 'not_mounted', state };
    const ended = endCharge('dismount');
    setState(MOUNT_STATE.SUMMONED, 'dismount');
    const spd = getMoveSpeed();
    emit('Dismount', { modelId, state, chargeEnded: !!ended, speed: spd.speed, speedMult: spd.multiplier });
    return { ok: true, state, chargeEnded: !!ended, speed: spd.speed, speedMult: spd.multiplier, percent: spd.percent };
  }

  /** 군마를 돌려보낸다(탑승 중이면 자동 하차). 안장 가방 비활성 → 호루라기 재소환으로 다시 소환. */
  function dismiss() {
    if (state === MOUNT_STATE.STABLED) return { ok: false, reason: 'already_stabled', state };
    const wasMounted = state === MOUNT_STATE.MOUNTED;
    if (charging) endCharge('dismiss');
    arriveAt = 0;
    setState(MOUNT_STATE.STABLED, 'dismiss');
    notifySaddleBag('dismiss');
    emit('Dismiss', { modelId, wasMounted, state });
    return { ok: true, state, wasMounted, saddleBagBonus: getSaddleBagBonus() };
  }

  /** 야외/실내 전환 — 실내·던전으로 들어가면 탑승(또는 소환된 군마)을 자동 해제한다(야외 전용). */
  function setLocationType(type) {
    if (typeof type !== 'string' || !type.trim()) return { ok: false, reason: 'invalid_location', locationType, outdoor };
    const next = type.trim();
    const nextOutdoor = isOutdoorLocationType(next);
    locationType = next;
    outdoor = nextOutdoor;
    let autoDismounted = false;
    let autoDismissed = false;
    if (!outdoor && state !== MOUNT_STATE.STABLED) {
      if (charging) endCharge('location');
      autoDismounted = state === MOUNT_STATE.MOUNTED;
      autoDismissed = true;
      arriveAt = 0;
      setState(MOUNT_STATE.STABLED, 'left_outdoor');
      notifySaddleBag('left_outdoor');
      emit('Dismiss', { modelId, wasMounted: autoDismounted, forced: true, reason: 'left_outdoor', state });
    }
    emit('LocationChange', { locationType, outdoor, autoDismounted, autoDismissed });
    return { ok: true, locationType, outdoor, autoDismounted, autoDismissed };
  }

  function setOutdoor(flag) { return setLocationType(flag ? 'outdoor' : 'indoor'); }

  /* ── ③ 질주 돌진(넉백 + 짧은 기절) ─────────────────────────────────── */
  function charge(direction = 1) {
    if (state !== MOUNT_STATE.MOUNTED) return { ok: false, reason: 'not_mounted', state };
    if (charging) return { ok: false, reason: 'charging', remainingMs: Math.max(0, charging.until - now()), state };
    const t = now();
    const cd = Math.max(0, chargeReadyAt - t);
    if (cd > 0) return { ok: false, reason: 'cooldown', remainingMs: cd, state };

    charging = { dir: direction == null ? 1 : direction, startedAt: t, until: t + cfg.chargeDurationMs, hits: new Set() };
    chargeReadyAt = t + cfg.chargeCooldownMs;
    chargeCount += 1;
    const spd = getMoveSpeed();
    const params = {
      knockbackDistance: cfg.chargeKnockbackDistance, stunMs: cfg.chargeStunMs,
      hitRadius: cfg.chargeHitRadius, hitOnce: true
    };
    const payload = {
      dir: charging.dir, durationMs: cfg.chargeDurationMs, cooldownMs: cfg.chargeCooldownMs,
      speed: spd.speed, speedMult: spd.multiplier, percent: spd.percent, params, count: chargeCount
    };
    emit('Charge', payload);
    return Object.assign({ ok: true, state, direction: charging.dir, until: charging.until }, payload);
  }

  /** 돌진 중 대상 1명 판정 — 부딪힌 대상은 그 돌진 1회당 딱 1번만(넉백 + 기절). */
  function resolveChargeHit(targetId, distance) {
    if (!charging) return { hit: false, reason: 'not_charging', targetId: targetId == null ? null : String(targetId) };
    const id = targetId == null ? '' : String(targetId);
    if (!id) return { hit: false, reason: 'no_target' };
    if (charging.hits.has(id)) return { hit: false, reason: 'already_hit', targetId: id };
    const d = finiteOr(Number(distance), Infinity);
    if (!(d >= 0) || d > cfg.chargeHitRadius + 1e-9) {
      return { hit: false, reason: 'out_of_range', targetId: id, distance: Number.isFinite(d) ? round3(d) : null, radius: cfg.chargeHitRadius };
    }
    charging.hits.add(id);
    const result = {
      hit: true, targetId: id, distance: round3(d),
      knockback: { distance: cfg.chargeKnockbackDistance, direction: charging.dir },
      stunMs: cfg.chargeStunMs
    };
    emit('ChargeHit', result);
    return result;
  }

  /* ── ④ 마상 베기(부채꼴 판정 + 쿨타임) ─────────────────────────────── */
  function slash(facingYaw = 0, attackOpts = {}) {
    if (state !== MOUNT_STATE.MOUNTED) return { ok: false, reason: 'not_mounted', state };
    const t = now();
    const cd = Math.max(0, slashReadyAt - t);
    if (cd > 0) return { ok: false, reason: 'cooldown', remainingMs: cd, state };

    const ao = attackOpts && typeof attackOpts === 'object' ? attackOpts : {};
    slashReadyAt = t + cfg.slashCooldownMs;
    slashCount += 1;
    const hitbox = {
      range: cfg.slashRange, arcDeg: cfg.slashArcDeg, halfArcDeg: cfg.slashArcDeg / 2,
      damageMult: cfg.slashDamageMult, cooldownMs: cfg.slashCooldownMs
    };
    const hits = [];
    if (ao.origin && Array.isArray(ao.targets)) {
      for (let i = 0; i < ao.targets.length; i++) {
        const tg = ao.targets[i];
        if (!tg || !Number.isFinite(tg.x) || !Number.isFinite(tg.z)) continue;
        const r = computeSlashHit(ao.origin, facingYaw, tg, hitbox);
        if (r.hit) {
          const h = { targetId: tg.id != null ? String(tg.id) : ('#' + i), distance: r.distance, angleDeg: r.angleDeg, damageMult: r.damageMult };
          hits.push(h);
          emit('SlashHit', h);
        }
      }
    }
    const payload = { facingYaw: finiteOr(facingYaw, 0), hitbox, cooldownMs: cfg.slashCooldownMs, hits, count: slashCount, at: t };
    emit('Slash', payload);
    return Object.assign({ ok: true, state }, payload);
  }

  /** 쿨타임과 무관하게 마상 베기 판정만 계산(게임의 개별 타격 판정에서 재사용). */
  function resolveSlashHit(facingYaw, origin, target) {
    const r = computeSlashHit(origin, facingYaw, target, {
      range: cfg.slashRange, arcDeg: cfg.slashArcDeg, damageMult: cfg.slashDamageMult
    });
    if (r.hit) emit('SlashHit', { targetId: target && target.id != null ? String(target.id) : null, distance: r.distance, angleDeg: r.angleDeg, damageMult: r.damageMult });
    return r;
  }

  /* ── ⑤ 안장 가방(+12칸) ────────────────────────────────────────────── */
  function getInventoryCapacity(baseCapacity) {
    let base = Number.isFinite(baseCapacity) ? baseCapacity : NaN;
    if (!Number.isFinite(base) && inventoryAdapter) {
      if (typeof inventoryAdapter.getBaseCapacity === 'function') base = finiteOr(Number(inventoryAdapter.getBaseCapacity()), 0);
      else if (Number.isFinite(inventoryAdapter.baseCapacity)) base = inventoryAdapter.baseCapacity;
      else if (Number.isFinite(inventoryAdapter.capacity)) base = inventoryAdapter.capacity;
    }
    if (!Number.isFinite(base)) base = 0;
    const bonus = getSaddleBagBonus();
    return { base, bonus, capacity: base + bonus, extra: bonus, available: isSaddleBagAvailable() };
  }

  function setInventory(adapter) {
    inventoryAdapter = adapter && typeof adapter === 'object' ? adapter : null;
    hadSaddleBag = !isSaddleBagAvailable(); // 다음 notify 에서 강제 통지
    notifySaddleBag('adapter');
    return getInventoryCapacity();
  }

  /* ── 모델·장비 설정 ───────────────────────────────────────────────── */
  function setModel(id) {
    if (typeof id !== 'string' || !hasOwn(MOUNT_MODELS, id)) return { ok: false, reason: 'unknown_model', modelId };
    modelId = id;
    emit('ModelChange', { modelId, model: currentModel() });
    return { ok: true, modelId, model: currentModel() };
  }

  function setEquip(next = {}) {
    const n = next && typeof next === 'object' ? next : {};
    if (hasOwn(n, 'shoeGrade')) {
      equip.shoeGrade = n.shoeGrade;
      equip.shoeBonus = undefined;
    }
    if (Number.isFinite(n.shoeBonus)) {
      equip.shoeBonus = clamp(n.shoeBonus, 0, 1);
      equip.shoeGrade = null;
    }
    if (Number.isFinite(n.walkBuffPct)) equip.walkBuffPct = clamp(n.walkBuffPct, 0, 1);
    return getMoveSpeed();
  }

  function reset() {
    state = MOUNT_STATE.STABLED;
    arriveAt = 0;
    summonReadyAt = -Infinity;
    chargeReadyAt = -Infinity;
    slashReadyAt = -Infinity;
    charging = null;
    chargeCount = 0;
    slashCount = 0;
    whistleCount = 0;
    offsetMs = 0;
    notifySaddleBag('reset');
    emit('StateChange', { state, reason: 'reset' });
    return getState();
  }

  function getState() {
    const t = now();
    const spd = getMoveSpeed();
    return {
      module: MODULE_ID, version: MODULE_VERSION,
      modelId, model: currentModel(),
      state, mounted: isMounted(), summoned: isSummoned(), summoning: isSummoning(), charging: !!charging,
      charge: charging ? { dir: charging.dir, remainingMs: Math.max(0, charging.until - t), hits: charging.hits.size, hitTargets: Array.from(charging.hits) } : null,
      outdoor, locationType,
      cooldowns: {
        whistleRemainingMs: Math.max(0, summonReadyAt - t),
        chargeRemainingMs: Math.max(0, chargeReadyAt - t),
        slashRemainingMs: Math.max(0, slashReadyAt - t)
      },
      saddleBag: { available: isSaddleBagAvailable(), bonus: getSaddleBagBonus(), slots: cfg.saddleBagSlots },
      equip: { shoeGrade: equip.shoeGrade, shoeBonus: equip.shoeBonus != null ? equip.shoeBonus : null, walkBuffPct: equip.walkBuffPct },
      speed: spd,
      counts: { whistle: whistleCount, charge: chargeCount, slash: slashCount },
      now: t
    };
  }

  return {
    cfg, MOUNT_STATE,
    whistle, summon: whistle,
    update,
    mount, dismount, dismiss,
    setLocationType, setOutdoor,
    charge, resolveChargeHit,
    slash, resolveSlashHit,
    isSaddleBagAvailable, getSaddleBagBonus, getInventoryCapacity, setInventory,
    getMoveSpeed,
    setModel, getModel: currentModel, setEquip, reset, getState,
    isMounted, isSummoned, isSummoning, isCharging,
    getStateName: () => state
  };
}

export default createMountSystem;
