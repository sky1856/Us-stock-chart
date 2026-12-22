// GGG7: 1막 4직업(전사/궁수/마법사/도적) 핵심 스킬 연계 콤보 12종 — 선행 조건→후속 보너스·쿨타임 단축 순수 로직.
// 신규 파일 전용 모듈. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·밸런스·실기기는 미검증.
// 스킬 id·쿨타임·해금 레벨·상태이상은 FFF5(act1_skill_tree_3class_v48) 정본과 일치시킨다.
// 궁수 정본 id는 ranger (archer 거부), 도적 정본 id는 rogue (assassin 거부). paladin은 범위 밖이라 거부한다.
// 도적 스킬 id는 본편 공격 id(rogue_dagger_strike/rogue_shadow_strike/rogue_fan_of_knives)를 따르고,
// 독날·연막은 같은 해금 단계(1/4/7/10/13) 규격으로 보완했다(닷 검수: 도적 class-unknown 수정).

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});

export const COMBO_CLASSES = Object.freeze(['warrior', 'ranger', 'mage', 'rogue']);
export const CLASS_LABELS_KO = Object.freeze({ warrior: '전사', ranger: '궁수', mage: '마법사', rogue: '도적' });
export const COMBO_COUNT = 12;
export const COMBOS_PER_CLASS = 3;
export const MAX_PROCESSED_EVENTS = 1000;
export const MIN_EFFECTIVE_COOLDOWN_SEC = 1;

const CAPS = Object.freeze({
  windowSec: 8,
  minWindowSec: 2,
  damageBonusPct: 40,
  minDamageBonusPct: 10,
  cooldownReductionPct: 40,
  minCooldownReductionPct: 10,
  manaRefund: 12,
  unlockLevel: 16,
  baseDamage: 1000000,
});

// FFF5 정본 스킬 레지스트리 (id → 직업/이름/해금/쿨타임/부여 상태).
// requiredStatus가 있는 콤보는 선행 스킬이 그 상태를 실제로 부여한 뒤에만 발동한다.
function reg(classId, nameKo, unlockLevel, cooldownSec, status) {
  return Object.freeze({ classId, nameKo, unlockLevel, cooldownSec, status });
}
export const SKILL_REGISTRY = Object.freeze({
  warrior_heavy_strike: reg('warrior', '강타', 1, 4, 'none'),
  warrior_whirlwind: reg('warrior', '회전베기', 4, 8, 'none'),
  warrior_shield_charge: reg('warrior', '방패돌진', 7, 10, 'stun'),
  warrior_blood_roar: reg('warrior', '피의 함성', 10, 20, 'buff'),
  warrior_executioner: reg('warrior', '처형', 13, 14, 'none'),
  ranger_quick_shot: reg('ranger', '속사', 1, 3, 'none'),
  ranger_piercing_arrow: reg('ranger', '관통화살', 4, 7, 'none'),
  ranger_trap_shot: reg('ranger', '덫사격', 7, 12, 'root'),
  ranger_rain_of_arrows: reg('ranger', '화살비', 10, 16, 'none'),
  ranger_sniper_shot: reg('ranger', '저격', 13, 15, 'none'),
  mage_fireball: reg('mage', '화염구', 1, 4, 'burn'),
  mage_frost_nova: reg('mage', '서리폭발', 4, 9, 'freeze'),
  mage_lightning_chain: reg('mage', '연쇄번개', 7, 8, 'none'),
  mage_arcane_shield: reg('mage', '비전보호막', 10, 18, 'shield'),
  mage_meteor: reg('mage', '메테오', 13, 20, 'burn'),
  rogue_dagger_strike: reg('rogue', '단검 찌르기', 1, 3, 'none'),
  rogue_poison_blade: reg('rogue', '독날', 4, 8, 'poison'),
  rogue_shadow_strike: reg('rogue', '그림자 일격', 7, 10, 'stun'),
  rogue_smoke_screen: reg('rogue', '연막', 10, 18, 'buff'),
  rogue_fan_of_knives: reg('rogue', '칼날 부채', 13, 14, 'none'),
});

const STATUSES = Object.freeze(['none', 'stun', 'root', 'freeze', 'burn', 'shield', 'buff', 'poison']);

function combo(id, classId, nameKo, openerSkillId, finisherSkillId, windowSec,
  damageBonusPct, cooldownReductionPct, manaRefund, requiredStatus, descriptionKo) {
  const unlockLevel = Math.max(
    SKILL_REGISTRY[openerSkillId].unlockLevel,
    SKILL_REGISTRY[finisherSkillId].unlockLevel,
  );
  return Object.freeze({
    id, classId, nameKo, openerSkillId, finisherSkillId, windowSec,
    damageBonusPct, cooldownReductionPct, manaRefund, requiredStatus,
    unlockLevel, descriptionKo,
  });
}

export const COMBOS = Object.freeze([
  // 전사
  combo('combo_warrior_charge_strike', 'warrior', '돌진 강타',
    'warrior_shield_charge', 'warrior_heavy_strike', 4, 25, 30, 4, 'stun',
    '방패돌진으로 기절시킨 적에게 강타를 연계하면 피해가 늘고 쿨타임이 줄어든다'),
  combo('combo_warrior_break_whirl', 'warrior', '파쇄 회전',
    'warrior_heavy_strike', 'warrior_whirlwind', 5, 20, 25, 4, 'none',
    '강타 직후 회전베기를 연계하면 피해가 늘고 쿨타임이 줄어든다'),
  combo('combo_warrior_blood_execution', 'warrior', '피의 처형',
    'warrior_blood_roar', 'warrior_executioner', 6, 35, 20, 6, 'buff',
    '피의 함성 버프가 유지되는 동안 처형을 연계하면 큰 피해 보너스를 얻는다'),
  // 궁수 (ranger)
  combo('combo_ranger_trap_pierce', 'ranger', '덫 관통',
    'ranger_trap_shot', 'ranger_piercing_arrow', 5, 30, 30, 4, 'root',
    '덫사격으로 묶인 적에게 관통화살을 연계하면 피해가 늘고 쿨타임이 줄어든다'),
  combo('combo_ranger_quick_rain', 'ranger', '속사 화살비',
    'ranger_quick_shot', 'ranger_rain_of_arrows', 4, 20, 25, 6, 'none',
    '속사 직후 화살비를 연계하면 피해가 늘고 쿨타임이 줄어든다'),
  combo('combo_ranger_pierce_snipe', 'ranger', '관통 저격',
    'ranger_piercing_arrow', 'ranger_sniper_shot', 5, 35, 20, 6, 'none',
    '관통화살 직후 저격을 연계하면 큰 피해 보너스를 얻는다'),
  // 마법사
  combo('combo_mage_frost_chain', 'mage', '빙결 연쇄',
    'mage_frost_nova', 'mage_lightning_chain', 4, 30, 25, 6, 'freeze',
    '서리폭발로 얼린 적에게 연쇄번개를 연계하면 피해가 늘고 쿨타임이 줄어든다'),
  combo('combo_mage_flame_meteor', 'mage', '화염 메테오',
    'mage_fireball', 'mage_meteor', 6, 25, 20, 8, 'burn',
    '화염구로 불붙은 적에게 메테오를 연계하면 피해가 늘고 쿨타임이 줄어든다'),
  combo('combo_mage_arcane_flame', 'mage', '비전 화염',
    'mage_arcane_shield', 'mage_fireball', 5, 20, 40, 4, 'shield',
    '비전보호막이 유지되는 동안 화염구를 연계하면 쿨타임이 크게 줄어든다'),
  // 도적 (rogue)
  combo('combo_rogue_poison_shadow', 'rogue', '독 그림자',
    'rogue_poison_blade', 'rogue_shadow_strike', 5, 30, 25, 4, 'poison',
    '독날로 중독시킨 적에게 그림자 일격을 연계하면 피해가 늘고 쿨타임이 줄어든다'),
  combo('combo_rogue_dagger_fan', 'rogue', '단검 부채',
    'rogue_dagger_strike', 'rogue_fan_of_knives', 4, 20, 25, 6, 'none',
    '단검 찌르기 직후 칼날 부채를 연계하면 피해가 늘고 쿨타임이 줄어든다'),
  combo('combo_rogue_smoke_ambush', 'rogue', '연막 기습',
    'rogue_smoke_screen', 'rogue_shadow_strike', 6, 35, 20, 6, 'buff',
    '연막 버프가 유지되는 동안 그림자 일격을 연계하면 큰 피해 보너스를 얻는다'),
]);

const BY_ID = new Map(COMBOS.map((c) => [c.id, c]));
const BY_PAIR = new Map(COMBOS.map((c) => [`${c.openerSkillId}>${c.finisherSkillId}`, c]));

// --- 오염 입력 fail-closed: descriptor 스냅샷 (getter 미실행) ---
const BAD = Symbol('bad');
function snapshot(value, depth = 0) {
  if (depth > 6) return BAD;
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : BAD;
  if (typeof value !== 'object') return BAD;
  if (Array.isArray(value)) {
    const out = [];
    for (let i = 0; i < value.length; i += 1) {
      const d = Object.getOwnPropertyDescriptor(value, i);
      if (!d || !('value' in d)) return BAD; // sparse/accessor 거부
      const v = snapshot(d.value, depth + 1);
      if (v === BAD) return BAD;
      out.push(v);
    }
    return out;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return BAD;
  const out = {};
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string') return BAD;
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !('value' in d)) return BAD; // getter(비열거 포함) 미실행 거부
    const v = snapshot(d.value, depth + 1);
    if (v === BAD) return BAD;
    out[key] = v;
  }
  return out;
}

const isInt = (v) => typeof v === 'number' && Number.isSafeInteger(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const KOREAN = /^[가-힣][가-힣 ]*$/;
const EVENT_ID = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,63}$/;
const round2 = (v) => Math.round(v * 100) / 100;

function fail(reason, extra) { return { ok: false, reason, ...(extra || {}) }; }
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

// 구조 검증 + 정본 대조: 등록 id면 전 필드가 카탈로그와 일치해야 한다(변조 거부).
export function validateCombo(input) {
  const c = snapshot(input);
  if (c === BAD || typeof c !== 'object' || c === null || Array.isArray(c)) return fail('combo-shape');
  if (typeof c.id !== 'string' || !BY_ID.has(c.id)) return fail('combo-unknown');
  if (!COMBO_CLASSES.includes(c.classId)) return fail('combo-class');
  if (typeof c.nameKo !== 'string' || !KOREAN.test(c.nameKo)) return fail('combo-name');
  if (typeof c.descriptionKo !== 'string' || !KOREAN.test(c.descriptionKo)) return fail('combo-description');
  const opener = SKILL_REGISTRY[c.openerSkillId];
  const finisher = SKILL_REGISTRY[c.finisherSkillId];
  if (!opener || !finisher) return fail('combo-skill-unknown');
  if (c.openerSkillId === c.finisherSkillId) return fail('combo-same-skill');
  if (opener.classId !== c.classId || finisher.classId !== c.classId) return fail('combo-skill-class');
  if (!isNum(c.windowSec) || c.windowSec < CAPS.minWindowSec || c.windowSec > CAPS.windowSec) {
    return fail('combo-window');
  }
  if (!isInt(c.damageBonusPct)
    || c.damageBonusPct < CAPS.minDamageBonusPct || c.damageBonusPct > CAPS.damageBonusPct) {
    return fail('combo-damage-bonus');
  }
  if (!isInt(c.cooldownReductionPct)
    || c.cooldownReductionPct < CAPS.minCooldownReductionPct
    || c.cooldownReductionPct > CAPS.cooldownReductionPct) {
    return fail('combo-cooldown-reduction');
  }
  if (!isInt(c.manaRefund) || c.manaRefund < 0 || c.manaRefund > CAPS.manaRefund) {
    return fail('combo-mana-refund');
  }
  if (!STATUSES.includes(c.requiredStatus)) return fail('combo-required-status');
  // 상태 요구는 선행 스킬이 실제로 부여하는 상태여야 한다(연계 불가 콤보 거부).
  if (c.requiredStatus !== 'none' && opener.status !== c.requiredStatus) {
    return fail('combo-status-mismatch');
  }
  if (!isInt(c.unlockLevel) || c.unlockLevel < 1 || c.unlockLevel > CAPS.unlockLevel) {
    return fail('combo-unlock');
  }
  if (c.unlockLevel !== Math.max(opener.unlockLevel, finisher.unlockLevel)) {
    return fail('combo-unlock-mismatch');
  }
  const canon = BY_ID.get(c.id);
  for (const key of Object.keys(canon)) {
    if (c[key] !== canon[key]) return fail('combo-tampered');
  }
  if (Object.keys(c).length !== Object.keys(canon).length) return fail('combo-tampered');
  return { ok: true, combo: canon };
}

export function validateCatalog(input) {
  const list = input === undefined ? COMBOS : snapshot(input);
  if (list === BAD || !Array.isArray(list)) return fail('catalog-shape');
  if (list.length !== COMBO_COUNT) return fail('catalog-count');
  const ids = new Set();
  const pairs = new Set();
  const perClass = { warrior: 0, ranger: 0, mage: 0, rogue: 0 };
  for (const item of list) {
    const v = validateCombo(item);
    if (!v.ok) return v;
    if (ids.has(v.combo.id)) return fail('catalog-duplicate-id');
    ids.add(v.combo.id);
    const pair = `${v.combo.openerSkillId}>${v.combo.finisherSkillId}`;
    if (pairs.has(pair)) return fail('catalog-duplicate-pair');
    pairs.add(pair);
    perClass[v.combo.classId] += 1;
  }
  for (const classId of COMBO_CLASSES) {
    if (perClass[classId] !== COMBOS_PER_CLASS) return fail('catalog-class-count');
  }
  return { ok: true, count: list.length, perClass };
}

export function getCombo(comboId) {
  return typeof comboId === 'string' && BY_ID.has(comboId) ? BY_ID.get(comboId) : null;
}

export function comboForPair(openerSkillId, finisherSkillId) {
  if (typeof openerSkillId !== 'string' || typeof finisherSkillId !== 'string') return null;
  return BY_PAIR.get(`${openerSkillId}>${finisherSkillId}`) || null;
}

export function listCombos(classId) {
  if (classId === undefined) return COMBOS.slice();
  if (!COMBO_CLASSES.includes(classId)) return [];
  return COMBOS.filter((c) => c.classId === classId);
}

// 배운 스킬·레벨 기준 사용 가능 콤보와 잠김 사유.
export function planAvailableCombos(input) {
  const s = snapshot(input);
  if (s === BAD || typeof s !== 'object' || s === null || Array.isArray(s)) return fail('input-shape');
  if (!COMBO_CLASSES.includes(s.classId)) return fail('class-unknown');
  if (!isInt(s.level) || s.level < 1 || s.level > CAPS.unlockLevel) return fail('level-range');
  if (!Array.isArray(s.learnedSkillIds)) return fail('learned-shape');
  const learned = new Set();
  for (const id of s.learnedSkillIds) {
    if (typeof id !== 'string' || !has(SKILL_REGISTRY, id)) return fail('learned-unknown');
    if (SKILL_REGISTRY[id].classId !== s.classId) return fail('learned-class');
    if (learned.has(id)) return fail('learned-duplicate');
    learned.add(id);
  }
  const available = [];
  const locked = [];
  for (const c of listCombos(s.classId)) {
    if (s.level < c.unlockLevel) locked.push({ comboId: c.id, reason: 'level', unlockLevel: c.unlockLevel });
    else if (!learned.has(c.openerSkillId)) locked.push({ comboId: c.id, reason: 'opener-not-learned' });
    else if (!learned.has(c.finisherSkillId)) locked.push({ comboId: c.id, reason: 'finisher-not-learned' });
    else available.push(c.id);
  }
  return { ok: true, classId: s.classId, level: s.level, available, locked };
}

function validateProcessedIds(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;
  if (value.length > MAX_PROCESSED_EVENTS) return null;
  const seen = new Set();
  for (const id of value) {
    if (typeof id !== 'string' || !EVENT_ID.test(id)) return null;
    if (seen.has(id)) return null;
    seen.add(id);
  }
  return value.slice();
}

function validateTargetStatuses(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > STATUSES.length) return null;
  const seen = new Set();
  for (const st of value) {
    if (!STATUSES.includes(st) || st === 'none') return null;
    if (seen.has(st)) return null;
    seen.add(st);
  }
  return value.slice();
}

// 콤보 발동 판정: 선행 신호 + 시간창 이내 + 요구 상태 + 레벨을 모두 만족해야 보너스가 붙는다.
// 공격형 선행은 openerHit(명중), 연막·함성·보호막 같은 비공격 선행은 공격 명중이 없으므로
// openerCastSuccess(시전 성공) 또는 openerBuffApplied(버프/보호막 적용) 신호로 판정한다(닷 검수).
// eventId는 후속 스킬 시전 이벤트의 발급 ID로, 같은 이벤트 재전송은 보너스 0(중복 지급 차단).
// 보너스+eventId 기록은 한 번의 저장으로 원자 반영해야 한다(atomicSave).
export function planComboTrigger(input) {
  const s = snapshot(input);
  if (s === BAD || typeof s !== 'object' || s === null || Array.isArray(s)) return fail('input-shape');
  if (has(s, 'receiptId')) return fail('receipt-external');
  if (!COMBO_CLASSES.includes(s.classId)) return fail('class-unknown');
  if (!isInt(s.level) || s.level < 1 || s.level > CAPS.unlockLevel) return fail('level-range');
  const comboDef = comboForPair(s.openerSkillId, s.finisherSkillId);
  if (!comboDef) return fail('combo-pair-unknown');
  if (comboDef.classId !== s.classId) return fail('combo-class');
  if (s.comboId !== undefined && s.comboId !== comboDef.id) return fail('combo-id-mismatch');
  if (typeof s.eventId !== 'string' || !EVENT_ID.test(s.eventId)) return fail('event-id');
  const processed = validateProcessedIds(s.processedEventIds);
  if (processed === null) return fail('processed-shape');
  if (typeof s.openerHit !== 'boolean') return fail('opener-hit-shape');
  if (s.openerCastSuccess !== undefined && typeof s.openerCastSuccess !== 'boolean') return fail('opener-cast-shape');
  if (s.openerBuffApplied !== undefined && typeof s.openerBuffApplied !== 'boolean') return fail('opener-buff-shape');
  const nonAttackOpener = comboDef.requiredStatus === 'buff' || comboDef.requiredStatus === 'shield';
  const openerSignal = nonAttackOpener
    ? (s.openerBuffApplied === true ? 'buff-applied' : (s.openerCastSuccess === true ? 'cast-success' : null))
    : (s.openerHit ? 'hit' : null);
  if (!isNum(s.secondsSinceOpener) || s.secondsSinceOpener < 0 || s.secondsSinceOpener > 3600) {
    return fail('elapsed-range');
  }
  const targetStatuses = validateTargetStatuses(s.targetStatuses);
  if (targetStatuses === null) return fail('target-status-shape');
  const baseDamage = s.baseDamage === undefined ? 0 : s.baseDamage;
  if (!isNum(baseDamage) || baseDamage < 0 || baseDamage > CAPS.baseDamage) return fail('base-damage-range');
  const registryCooldown = SKILL_REGISTRY[comboDef.finisherSkillId].cooldownSec;
  const baseCooldown = s.finisherCooldownSec === undefined ? registryCooldown : s.finisherCooldownSec;
  // 랭크 강화로 줄어든 쿨타임은 허용하되 정본보다 길거나 하한 미만이면 위조로 거부.
  if (!isNum(baseCooldown) || baseCooldown < MIN_EFFECTIVE_COOLDOWN_SEC || baseCooldown > registryCooldown) {
    return fail('cooldown-range');
  }

  // 평가된 시전 이벤트는 보너스 여부와 무관하게 기록한다.
  // 같은 eventId로 조건만 바꿔 재전송해 보너스를 얻는 우회를 차단하기 위함이다.
  const noBonus = (reason) => ({
    ok: true, triggered: false, duplicate: false, reason, comboId: comboDef.id,
    damageBonusPct: 0, bonusDamage: 0, manaRefund: 0,
    baseCooldownSec: baseCooldown, effectiveCooldownSec: baseCooldown,
    nextProcessedEventIds: [...processed, s.eventId],
  });

  if (processed.includes(s.eventId)) {
    return {
      ok: true, triggered: false, duplicate: true, reason: 'duplicate-event', comboId: comboDef.id,
      damageBonusPct: 0, bonusDamage: 0, manaRefund: 0,
      baseCooldownSec: baseCooldown, effectiveCooldownSec: baseCooldown,
      nextProcessedEventIds: processed,
    };
  }
  // 성공·실패 모두 eventId를 기록하므로, 반환 전에 기록 용량을 선검사한다.
  if (processed.length >= MAX_PROCESSED_EVENTS) return fail('save-capacity');
  if (s.level < comboDef.unlockLevel) return noBonus('level-locked');
  if (nonAttackOpener && openerSignal === null) return noBonus('opener-cast-not-confirmed');
  if (!nonAttackOpener && !s.openerHit) return noBonus('opener-missed');
  if (s.secondsSinceOpener > comboDef.windowSec) return noBonus('window-expired');
  if (comboDef.requiredStatus !== 'none' && !targetStatuses.includes(comboDef.requiredStatus)) {
    return noBonus('status-missing');
  }
  const effectiveCooldownSec = Math.max(
    MIN_EFFECTIVE_COOLDOWN_SEC,
    round2(baseCooldown * (1 - comboDef.cooldownReductionPct / 100)),
  );
  return {
    ok: true,
    triggered: true,
    duplicate: false,
    openerSignal,
    comboId: comboDef.id,
    nameKo: comboDef.nameKo,
    damageBonusPct: comboDef.damageBonusPct,
    bonusDamage: round2(baseDamage * comboDef.damageBonusPct / 100),
    cooldownReductionPct: comboDef.cooldownReductionPct,
    baseCooldownSec: baseCooldown,
    effectiveCooldownSec,
    manaRefund: comboDef.manaRefund,
    windowRemainingSec: round2(comboDef.windowSec - s.secondsSinceOpener),
    nextProcessedEventIds: [...processed, s.eventId],
    atomicSave: 'bonus+eventId를 한 번의 저장으로 반영',
  };
}

// 시전 시퀀스 평가: 인접한 선행→후속 쌍만 콤보로 인정한다(한 시전이 앞 콤보를 닫고 다음 콤보를 열 수 있다).
// 각 후속 시전은 자기 eventId로 멱등 처리되며, 이미 처리된 이벤트는 보너스 0이다.
export function planComboSequence(input) {
  const s = snapshot(input);
  if (s === BAD || typeof s !== 'object' || s === null || Array.isArray(s)) return fail('input-shape');
  if (has(s, 'receiptId')) return fail('receipt-external');
  if (!COMBO_CLASSES.includes(s.classId)) return fail('class-unknown');
  if (!isInt(s.level) || s.level < 1 || s.level > CAPS.unlockLevel) return fail('level-range');
  if (!Array.isArray(s.casts) || s.casts.length === 0 || s.casts.length > 64) return fail('casts-shape');
  let processed = validateProcessedIds(s.processedEventIds);
  if (processed === null) return fail('processed-shape');

  const casts = [];
  const eventIds = new Set();
  let prevAt = null;
  for (const cast of s.casts) {
    if (typeof cast !== 'object' || cast === null || Array.isArray(cast)) return fail('cast-shape');
    if (typeof cast.skillId !== 'string' || !has(SKILL_REGISTRY, cast.skillId)) return fail('cast-skill-unknown');
    if (SKILL_REGISTRY[cast.skillId].classId !== s.classId) return fail('cast-skill-class');
    if (!isNum(cast.atSec) || cast.atSec < 0 || cast.atSec > 3600) return fail('cast-time-range');
    if (prevAt !== null && cast.atSec < prevAt) return fail('cast-time-order');
    prevAt = cast.atSec;
    if (typeof cast.hit !== 'boolean') return fail('cast-hit-shape');
    if (cast.castSuccess !== undefined && typeof cast.castSuccess !== 'boolean') return fail('cast-success-shape');
    if (cast.buffApplied !== undefined && typeof cast.buffApplied !== 'boolean') return fail('cast-buff-shape');
    if (typeof cast.eventId !== 'string' || !EVENT_ID.test(cast.eventId)) return fail('event-id');
    if (eventIds.has(cast.eventId)) return fail('event-duplicate-in-sequence');
    eventIds.add(cast.eventId);
    const statuses = validateTargetStatuses(cast.targetStatuses);
    if (statuses === null) return fail('target-status-shape');
    const baseDamage = cast.baseDamage === undefined ? 0 : cast.baseDamage;
    if (!isNum(baseDamage) || baseDamage < 0 || baseDamage > CAPS.baseDamage) {
      return fail('base-damage-range');
    }
    casts.push({ ...cast, targetStatuses: statuses, baseDamage });
  }

  const triggers = [];
  for (let i = 1; i < casts.length; i += 1) {
    const opener = casts[i - 1];
    const finisher = casts[i];
    const comboDef = comboForPair(opener.skillId, finisher.skillId);
    if (!comboDef) continue;
    const r = planComboTrigger({
      classId: s.classId,
      level: s.level,
      openerSkillId: opener.skillId,
      finisherSkillId: finisher.skillId,
      openerHit: opener.hit,
      ...(opener.castSuccess !== undefined ? { openerCastSuccess: opener.castSuccess } : {}),
      ...(opener.buffApplied !== undefined ? { openerBuffApplied: opener.buffApplied } : {}),
      secondsSinceOpener: round2(finisher.atSec - opener.atSec),
      targetStatuses: finisher.targetStatuses,
      baseDamage: finisher.baseDamage,
      eventId: finisher.eventId,
      processedEventIds: processed,
    });
    if (!r.ok) return r;
    processed = r.nextProcessedEventIds;
    triggers.push({
      comboId: comboDef.id,
      eventId: finisher.eventId,
      triggered: r.triggered,
      duplicate: r.duplicate,
      ...(r.reason ? { reason: r.reason } : {}),
      bonusDamage: r.bonusDamage,
      effectiveCooldownSec: r.effectiveCooldownSec,
      manaRefund: r.manaRefund,
    });
  }

  return {
    ok: true,
    classId: s.classId,
    triggers,
    triggeredCount: triggers.filter((t) => t.triggered).length,
    totalBonusDamage: round2(triggers.reduce((sum, t) => sum + (t.bonusDamage || 0), 0)),
    totalManaRefund: triggers.reduce((sum, t) => sum + (t.manaRefund || 0), 0),
    nextProcessedEventIds: processed,
    atomicSave: '보너스+eventId 기록을 한 번의 저장으로 반영',
  };
}
