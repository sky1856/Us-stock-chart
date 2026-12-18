// item_compare_score.js — 장비 비교/전투력 점수 모듈 (MUSE, 블록 Z2)
// 배정: PR #1 댓글 7845266938 (CHOCO Z1·Z2·Z3), DOT 조건 7845289673.
//
// 핵심 원칙 (DOT):
//  1. 후보 아이템만 따로 점수 매기지 않는다. "실제 장착 후" 장비 구성을
//     시뮬레이션하고, 본편 playerStats(src/dungeon/rules.js)와 같은 공식으로
//     전/후 스탯을 계산해 그 차이(delta)를 낸다.
//  2. 한 손/양손 교체 때 같이 빠지는 장비(양손 무기 장착 시 보조손,
//     보조손 장착 시 양손 무기)와 세트 해체/완성(2·4단계) 동반 효과를
//     모두 계산에 포함하고 displaced/setChanges 로 명시한다.
//  3. 점수는 추천일 뿐 자동 장착이 아니다. 이 모듈은 입력을 절대 변경하지
//     않고 장착을 실행하지 않으며, 결과에 autoEquip:false 를 항상 남긴다.
//
// playerStats 공식 재현 범위 (rules.js e451700 기준):
//  - PLAYER_BASE, 직업 오프셋(heroDelta), 레벨 성장, 무역 장비(trade),
//    대장간(forge), 신전(shrine), 업적/패시브/도감/전직/부적/유물 보너스,
//    수호 영약 guard 배율, 반올림(Math.round), crit 상한 0.75, 이동속도 캡.
//  - 장비 합산은 equippedGearStats 와 같은 모양({atk,def,hp,mp,crit,speed})을
//    입력으로 받는다. 세트 보너스는 items_legendary.setBonuses 와 같은 규칙
//    (서로 다른 부위 수, 2·4단계 누적, crit 등 상한)으로 여기서 합산한다.
//  - 본편이 실제로 장착한 뒤 playerStats 를 다시 부르면, 같은 context 를
//    넘긴 이 모듈의 after 값과 일치해야 한다(통합 측 계약).
//
// 입력 형태:
//  context: { classId, level, trade:{atk,def}, forge:{atk,def},
//             shrine:{maxHpPct,atkPct,defPct,critPct,spdPct},
//             achievement:{hp,atk,def,critRate},
//             passive:{hp,hpPct,mp,mpPct,atkPct,defPct,critChance,critMult,speedPct},
//             advancement:{hp,atk,def,crit,speed}, charm:{life,mana,moveSpeed},
//             relic:{attackPct,curseDefPct,curseSpeedPct},
//             bestiaryDmgPct, guard:boolean, setDefinitions? }
//           전부 선택 항목이며 빠진 값은 0(guard 는 1배)으로 본다.
//  equipped: { slot: item|null } 맵 또는 item 배열.
//  item: { uid?, id?, slot, setId?, hands?:1|2, twoHanded?:boolean,
//          stats?|effects?|base?+affixes?, lv? }
//        - stats/effects 가 있으면 그 값을, 없으면 base+affixes([{stat,value}])
//          합산을 장비 스탯으로 본다(본편 gearOfInstance/itemStats 결과 호환).
//        - lv(강화 단계)가 있고 enhanceApplied 가 true 가 아니면 본편
//          gearStatsAtLevel 과 같은 강화 배율(일반 +8%/단계, crit +4%/단계,
//          최대 10단계)을 적용한다. 이미 반영된 스탯이면 enhanceApplied:true.
//  슬롯: weapon/offhand/helmet/armor/gloves/ring/boots/amulet.
//        별칭 helm→helmet, shield→offhand. 본편 6슬롯에 없는 offhand/amulet
//        도 받아서 양손 교체·세트 계산에 포함한다(본편 연결 시 매핑은 통합 측).
//
// 순수 ES 모듈: DOM·Math.random·외부 상태 접근 없음. 오염 입력
// (null/NaN/Infinity/문자열 숫자/__proto__ 키/던지는 getter 등)은 예외 없이
// 거부하거나 안전한 기본값으로 정규화한다. 수치는 테스트 가설이며
// 닷 밸런스 기준표 확정 시 조정한다.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
// 오염 방어: 유한한 숫자만 인정하고, 폭주 방지를 위해 크기를 제한한다.
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, -1e6, 1e6) : d);
const round1 = (v) => Math.round(v * 10) / 10;
const round2 = (v) => Math.round(v * 100) / 100;
const round3 = (v) => Math.round(v * 1000) / 1000;
const round4 = (v) => Math.round(v * 10000) / 10000;
// 던지는 getter/Proxy 등에서도 예외가 새지 않게 안전하게 읽는다.
function safeGet(obj, key) {
  try { return isObj(obj) || Array.isArray(obj) ? obj[key] : undefined; } catch { return undefined; }
}
function safeKeys(obj) {
  try { return isObj(obj) ? Object.keys(obj) : []; } catch { return []; }
}
const safeStr = (v) => (typeof v === 'string' && v.length > 0 && v.length <= 128 ? v : null);

/* ── 직업 ─────────────────────────────────────────────────────────────── */
// 정규 ID는 본편/class_advancement 기준 warrior/mage/rogue/ranger.
// 레거시(hero_classes)·T 모듈 표기도 명시 별칭으로만 받는다(추측 매핑 없음).
export const CLASS_IDS = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
export const CLASS_ALIASES = Object.freeze({
  ash_knight: 'warrior', flame_mage: 'mage', fire_mage: 'mage',
  shadow_assassin: 'rogue', archer: 'ranger',
});
export function normalizeClassId(classId) {
  const id = safeStr(classId);
  if (!id) return null;
  if (CLASS_IDS.includes(id)) return id;
  return Object.prototype.hasOwnProperty.call(CLASS_ALIASES, id) ? CLASS_ALIASES[id] : null;
}

// 본편 PLAYER_BASE 와 직업 오프셋(heroDelta) 사본. 본편 값이 바뀌면 함께 갱신.
export const PLAYER_BASE = Object.freeze({
  hp: 150, mp: 90, atk: 16, def: 4, crit: 0.08, critMult: 1.75, moveSpeed: 7.4,
});
export const CLASS_DELTAS = Object.freeze({
  warrior: Object.freeze({ hp: 0, mp: 0, atk: 0, def: 0, crit: 0, speed: 0 }),
  mage: Object.freeze({ hp: -35, mp: 40, atk: 3, def: -3.5, crit: 0.03, speed: 0.14 }),
  rogue: Object.freeze({ hp: -25, mp: 15, atk: 2, def: -2.5, crit: 0.13, speed: 0.98 }),
  ranger: Object.freeze({ hp: -6, mp: 6, atk: 2, def: -1, crit: 0.045, speed: 0.35 }),
});

// 직업별 전투력 가중치(테스트 가설). 기준은 본편 itemScore
// (atk3·def2·hp0.25·mp0.15·crit120·speed6)이며 직업 역할로 기울인다.
// crit 가중치는 확률 1.0(=100%p) 기준이라 +1%p = 가중치/100 점이다.
export const CLASS_WEIGHTS = Object.freeze({
  warrior: Object.freeze({ atk: 3, def: 2.8, hp: 0.4, mp: 0.08, crit: 90, speed: 4 }),
  mage: Object.freeze({ atk: 3.6, def: 1.4, hp: 0.22, mp: 0.3, crit: 110, speed: 5 }),
  rogue: Object.freeze({ atk: 3.4, def: 1.6, hp: 0.25, mp: 0.12, crit: 150, speed: 7 }),
  ranger: Object.freeze({ atk: 3.4, def: 1.6, hp: 0.25, mp: 0.15, crit: 140, speed: 7 }),
});

/* ── 슬롯/스탯 ────────────────────────────────────────────────────────── */
export const COMPARE_SLOTS = Object.freeze([
  'weapon', 'offhand', 'helmet', 'armor', 'gloves', 'ring', 'boots', 'amulet',
]);
const SLOT_ALIASES = Object.freeze({ helm: 'helmet', shield: 'offhand' });
export function normalizeSlot(slot) {
  const s = safeStr(slot);
  if (!s) return null;
  if (COMPARE_SLOTS.includes(s)) return s;
  return Object.prototype.hasOwnProperty.call(SLOT_ALIASES, s) ? SLOT_ALIASES[s] : null;
}

export const GEAR_STAT_KEYS = Object.freeze(['atk', 'def', 'hp', 'mp', 'crit', 'speed']);
// items_legendary STAT_CAPS 와 동일: 장비 합산 단계 상한.
export const GEAR_STAT_CAPS = Object.freeze({
  crit: 0.75, cooldownReduction: 0.4, lifesteal: 0.25,
});
const EXTRA_STAT_KEYS = Object.freeze([
  'critDmg', 'cooldownReduction', 'lifesteal', 'goldFind', 'luck',
]);

// 세트 정의 기본값: items_legendary SETS 사본. context.setDefinitions 로
// 교체할 수 있으며, 알 수 없는 setId 는 보너스 없이 개수만 보고한다.
export const DEFAULT_SET_DEFINITIONS = Object.freeze({
  ash_warden: Object.freeze({
    bonus2: Object.freeze({ def: 8, hp: 40 }),
    bonus4: Object.freeze({ def: 14, hp: 90, cooldownReduction: 0.08 }),
  }),
  abyss_merchant: Object.freeze({
    bonus2: Object.freeze({ goldFind: 0.15, luck: 5 }),
    bonus4: Object.freeze({ goldFind: 0.3, luck: 12, lifesteal: 0.05 }),
  }),
  salt_wind: Object.freeze({
    bonus2: Object.freeze({ speed: 3, crit: 0.04 }),
    bonus4: Object.freeze({ speed: 6, crit: 0.08, critDmg: 0.25 }),
  }),
});

export const COMPARE_REASONS = Object.freeze({
  INVALID_CANDIDATE: 'invalid_candidate',
  UNKNOWN_SLOT: 'unknown_slot',
  ALREADY_EQUIPPED: 'already_equipped',
});
// isUpgrade 판정 임계값: 반올림 오차 수준의 점수 차이는 교체 추천으로 보지 않는다.
export const UPGRADE_EPSILON = 0.05;
export const ENHANCE_STEP_PCT = 0.08; // 본편 gearStatsAtLevel 과 동일
export const MAX_ENHANCE = 10;

/* ── 아이템 정규화 ────────────────────────────────────────────────────── */
function readStatBlock(src) {
  const out = {};
  if (!isObj(src)) return out;
  for (const k of [...GEAR_STAT_KEYS, ...EXTRA_STAT_KEYS]) {
    const v = safeGet(src, k);
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = round4(num(v));
  }
  return out;
}

function itemRawStats(item) {
  const stats = safeGet(item, 'stats');
  if (isObj(stats)) return readStatBlock(stats);
  const effects = safeGet(item, 'effects');
  if (isObj(effects)) return readStatBlock(effects);
  const out = readStatBlock(safeGet(item, 'base'));
  const affixes = safeGet(item, 'affixes');
  if (Array.isArray(affixes)) {
    for (const a of affixes.slice(0, 32)) {
      const stat = safeStr(safeGet(a, 'stat'));
      const value = safeGet(a, 'value');
      if (stat && [...GEAR_STAT_KEYS, ...EXTRA_STAT_KEYS].includes(stat)
        && typeof value === 'number' && Number.isFinite(value)) {
        out[stat] = round4((out[stat] || 0) + num(value));
      }
    }
  }
  // 소켓 보석 등은 본편이 미리 합산한 값을 gemStats/socketStats 로 받을 수 있다.
  for (const key of ['gemStats', 'socketStats']) {
    const extra = readStatBlock(safeGet(item, key));
    for (const [k, v] of Object.entries(extra)) out[k] = round4((out[k] || 0) + v);
  }
  return out;
}

// 본편 gearStatsAtLevel 재현: crit 는 +4%/단계, 나머지는 +8%/단계.
function applyEnhance(stats, lv) {
  const L = clamp(Math.floor(num(lv)), 0, MAX_ENHANCE);
  if (L <= 0) return stats;
  const mult = 1 + ENHANCE_STEP_PCT * L;
  const out = {};
  for (const [k, v] of Object.entries(stats)) {
    out[k] = k === 'crit' ? round3(v * (1 + 0.04 * L)) : round2(v * mult);
  }
  return out;
}

export function isTwoHanded(item) {
  if (!isObj(item)) return false;
  if (safeGet(item, 'twoHanded') === true) return true;
  const hands = safeGet(item, 'hands');
  return hands === 2 || hands === '2' || hands === 'two' || hands === 'two-handed';
}

// 아이템 1개를 비교용 정규 형태로. 슬롯을 모르면 null(예외 없음).
export function normalizeItem(item) {
  if (!isObj(item)) return null;
  const slot = normalizeSlot(safeGet(item, 'slot'));
  if (!slot) return null;
  let stats = itemRawStats(item);
  if (safeGet(item, 'enhanceApplied') !== true) {
    stats = applyEnhance(stats, safeGet(item, 'lv') ?? safeGet(item, 'enhanceLevel'));
  }
  return Object.freeze({
    uid: safeStr(safeGet(item, 'uid')),
    id: safeStr(safeGet(item, 'id')) || safeStr(safeGet(item, 'itemId'))
      || safeStr(safeGet(item, 'templateId')),
    name: safeStr(safeGet(item, 'name')),
    slot,
    setId: safeStr(safeGet(item, 'setId')),
    twoHanded: slot === 'weapon' && isTwoHanded(item),
    stats: Object.freeze(stats),
  });
}

// equipped 맵/배열 → { slot: normalizedItem } (슬롯당 1개, 같은 uid 중복 제거).
// 양손 무기와 보조손이 동시에 들어온 오염 구성은 양손 무기 우선으로 정리하고
// 버려진 보조손을 dropped 로 보고한다(실제 장착 상태일 수 없기 때문).
export function normalizeEquipment(equipped) {
  const map = {};
  const dropped = [];
  const seenUids = new Set();
  const put = (raw, slotHint) => {
    const item = normalizeItem(raw);
    if (!item) return;
    // 맵 키와 아이템 슬롯이 다르면 아이템 슬롯을 믿는다(본편도 슬롯 불일치 무시).
    void slotHint;
    if (item.uid && seenUids.has(item.uid)) { dropped.push(item); return; }
    if (map[item.slot]) { dropped.push(map[item.slot]); }
    map[item.slot] = item;
    if (item.uid) seenUids.add(item.uid);
  };
  if (Array.isArray(equipped)) {
    for (const raw of equipped.slice(0, 64)) put(raw, null);
  } else if (isObj(equipped)) {
    for (const key of safeKeys(equipped).slice(0, 64)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      put(safeGet(equipped, key), key);
    }
  }
  if (map.weapon && map.weapon.twoHanded && map.offhand) {
    dropped.push(map.offhand);
    delete map.offhand;
  }
  return { equipment: map, dropped };
}

/* ── 장비 합산 + 세트 ─────────────────────────────────────────────────── */
function setDefinitionsOf(context) {
  const custom = safeGet(context, 'setDefinitions');
  return isObj(custom) ? custom : DEFAULT_SET_DEFINITIONS;
}

function setBonusFor(definitions, setId, count) {
  const def = isObj(definitions) ? safeGet(definitions, setId) : null;
  const active = [];
  const bonus = {};
  if (isObj(def)) {
    if (count >= 2) {
      active.push(2);
      for (const [k, v] of Object.entries(readStatBlock(safeGet(def, 'bonus2')))) {
        bonus[k] = round4((bonus[k] || 0) + v);
      }
    }
    if (count >= 4) {
      active.push(4);
      for (const [k, v] of Object.entries(readStatBlock(safeGet(def, 'bonus4')))) {
        bonus[k] = round4((bonus[k] || 0) + v);
      }
    }
  }
  return { active, bonus };
}

// 장비 맵 → { gear:{atk..speed}, extra:{...}, sets:{setId:{count,active,bonus}} }
// 세트 개수는 서로 다른 부위 수만 센다(items_legendary.countSetPieces 동일).
export function aggregateEquipment(equipment, context = {}) {
  const { equipment: map } = normalizeEquipment(equipment);
  const definitions = setDefinitionsOf(context);
  const gear = { atk: 0, def: 0, hp: 0, mp: 0, crit: 0, speed: 0 };
  const extra = {};
  const slotsBySet = new Map();
  for (const slot of COMPARE_SLOTS) {
    const item = map[slot];
    if (!item) continue;
    for (const k of GEAR_STAT_KEYS) gear[k] = round4(gear[k] + num(item.stats[k]));
    for (const k of EXTRA_STAT_KEYS) {
      if (item.stats[k]) extra[k] = round4((extra[k] || 0) + item.stats[k]);
    }
    if (item.setId) {
      if (!slotsBySet.has(item.setId)) slotsBySet.set(item.setId, new Set());
      slotsBySet.get(item.setId).add(slot);
    }
  }
  const sets = {};
  for (const [setId, slots] of slotsBySet) {
    const { active, bonus } = setBonusFor(definitions, setId, slots.size);
    sets[setId] = { count: slots.size, active, bonus };
    for (const k of GEAR_STAT_KEYS) gear[k] = round4(gear[k] + num(bonus[k]));
    for (const k of EXTRA_STAT_KEYS) {
      if (bonus[k]) extra[k] = round4((extra[k] || 0) + bonus[k]);
    }
  }
  // 장비 단계 상한(items_legendary.applyCaps) + 본편 crit 3자리 반올림.
  gear.crit = round3(clamp(gear.crit, -0.75, GEAR_STAT_CAPS.crit));
  for (const k of ['cooldownReduction', 'lifesteal']) {
    if (typeof extra[k] === 'number') extra[k] = round4(clamp(extra[k], 0, GEAR_STAT_CAPS[k]));
  }
  return { gear, extra, sets, equipment: map };
}

/* ── playerStats 공식 재현 ────────────────────────────────────────────── */
function contextBlock(context, key) {
  const v = safeGet(context, key);
  return isObj(v) ? v : {};
}
const ctxNum = (context, block, key) => num(safeGet(contextBlock(context, block), key));

// gear(장비 합산) + context → 본편 playerStats 와 같은 최종 스탯.
// 알 수 없는 직업은 본편 heroClassOf 처럼 warrior 로 폴백하고 표시한다.
export function simulatePlayerStats(context, gear) {
  const ctx = isObj(context) ? context : {};
  const classId = normalizeClassId(safeGet(ctx, 'classId')) || 'warrior';
  const classFallback = normalizeClassId(safeGet(ctx, 'classId')) === null
    && safeGet(ctx, 'classId') !== undefined && safeGet(ctx, 'classId') !== null;
  const hc = CLASS_DELTAS[classId];
  const lvl = clamp(Math.floor(num(safeGet(ctx, 'level'), 1)), 1, 99);
  const dg = isObj(gear) ? gear : {};
  const g = (k) => num(safeGet(dg, k));
  const tradeAtk = ctxNum(ctx, 'trade', 'atk');
  const tradeDef = ctxNum(ctx, 'trade', 'def');
  const sm = (k) => ctxNum(ctx, 'shrine', k);
  const pas = (k) => ctxNum(ctx, 'passive', k);
  const ach = (k) => ctxNum(ctx, 'achievement', k);
  const adv = (k) => ctxNum(ctx, 'advancement', k);
  const charm = (k) => ctxNum(ctx, 'charm', k);
  const relic = (k) => ctxNum(ctx, 'relic', k);
  const guard = safeGet(ctx, 'guard') === true ? 1.15 : 1;

  const maxHp = Math.round((PLAYER_BASE.hp + hc.hp + (lvl - 1) * 14 + tradeDef * 2
    + g('hp') + ach('hp') + pas('hp') + adv('hp') + charm('life'))
    * (1 + sm('maxHpPct') + pas('hpPct') / 100));
  const maxMp = Math.round((PLAYER_BASE.mp + hc.mp + (lvl - 1) * 6
    + g('mp') + pas('mp') + charm('mana')) * (1 + pas('mpPct') / 100));
  const atk = Math.round((PLAYER_BASE.atk + hc.atk + (lvl - 1) * 1.5 + tradeAtk * 0.6
    + g('atk') + ctxNum(ctx, 'forge', 'atk') + ach('atk')
    + num(safeGet(ctx, 'bestiaryDmgPct')) + adv('atk'))
    * (1 + sm('atkPct') + pas('atkPct') / 100 + relic('attackPct') / 100));
  const def = Math.round((PLAYER_BASE.def + hc.def + (lvl - 1) * 0.8 + tradeDef * 0.5
    + g('def') + ctxNum(ctx, 'forge', 'def') + ach('def') + adv('def'))
    * (1 + sm('defPct') + pas('defPct') / 100) * guard
    * Math.max(0.5, 1 - relic('curseDefPct') / 100));
  const crit = clamp(PLAYER_BASE.crit + hc.crit + g('crit') + sm('critPct')
    + ach('critRate') + pas('critChance') / 100 + adv('crit'), 0, 0.75);
  const moveSpeed = (PLAYER_BASE.moveSpeed + hc.speed + Math.min(2.4, g('speed') * 0.55)
    + sm('spdPct') * 2 + adv('speed') * 0.35)
    * (1 + pas('speedPct') / 100 + charm('moveSpeed') / 100)
    * Math.max(0.6, 1 - relic('curseSpeedPct') / 100);
  return {
    classId, classFallback, level: lvl,
    maxHp, maxMp, atk, def, crit: round4(crit),
    critMult: round4(PLAYER_BASE.critMult + pas('critMult')),
    moveSpeed: round4(moveSpeed),
    gear: { atk: g('atk'), def: g('def'), hp: g('hp'), mp: g('mp'), crit: g('crit'), speed: g('speed') },
  };
}

/* ── 전투력 점수 ──────────────────────────────────────────────────────── */
// 최종 스탯(playerStats 결과) 기준 점수. 장비 원스탯이 아니라 배율·상한·
// 반올림을 거친 실제 수치로 매기므로, crit 상한 초과분은 점수에 안 들어간다.
export function combatScore(stats, classId) {
  const id = normalizeClassId(classId) || 'warrior';
  const w = CLASS_WEIGHTS[id];
  const s = isObj(stats) ? stats : {};
  const hp = num(safeGet(s, 'maxHp') ?? safeGet(s, 'hp'));
  const mp = num(safeGet(s, 'maxMp') ?? safeGet(s, 'mp'));
  const speed = num(safeGet(s, 'moveSpeed') ?? safeGet(s, 'speed'));
  return round1(
    num(safeGet(s, 'atk')) * w.atk
    + num(safeGet(s, 'def')) * w.def
    + hp * w.hp + mp * w.mp
    + clamp(num(safeGet(s, 'crit')), 0, 0.75) * w.crit
    + speed * w.speed,
  );
}

// 장비 1개 자체의 원점수(참고용). 추천 판정은 compareItem 의 deltaScore 기준.
export function itemRawScore(item, classId) {
  const normalized = normalizeItem(item);
  if (!normalized) return null;
  const id = normalizeClassId(classId) || 'warrior';
  const w = CLASS_WEIGHTS[id];
  const s = normalized.stats;
  return round1(num(s.atk) * w.atk + num(s.def) * w.def + num(s.hp) * w.hp
    + num(s.mp) * w.mp + clamp(num(s.crit), -0.75, 0.75) * w.crit
    + num(s.speed) * w.speed);
}

/* ── 비교 본체 ────────────────────────────────────────────────────────── */
function summarizeItem(item, reason) {
  return {
    uid: item.uid, id: item.id, name: item.name, slot: item.slot,
    setId: item.setId, twoHanded: item.twoHanded, reason,
  };
}

function setChangesOf(beforeSets, afterSets) {
  const ids = new Set([...Object.keys(beforeSets), ...Object.keys(afterSets)]);
  const changes = [];
  for (const setId of [...ids].sort()) {
    const b = beforeSets[setId] || { count: 0, active: [] };
    const a = afterSets[setId] || { count: 0, active: [] };
    if (b.count === a.count && b.active.join(',') === a.active.join(',')) continue;
    changes.push({
      setId,
      countBefore: b.count, countAfter: a.count,
      activeBefore: [...b.active], activeAfter: [...a.active],
      lostTiers: b.active.filter((t) => !a.active.includes(t)),
      gainedTiers: a.active.filter((t) => !b.active.includes(t)),
    });
  }
  return changes;
}

// 후보를 실제 장착했다고 가정하고 전/후를 비교한다. 입력은 변경하지 않는다.
// 반환: { ok, reason, classId, candidate, displaced, setChanges, warnings,
//         before, after, deltaAtk, deltaDef, deltaHp, deltaMp, deltaCrit,
//         deltaSpeed, scoreBefore, scoreAfter, deltaScore, isUpgrade,
//         recommendation, autoEquip:false }
export function compareItem(context, equipped, candidate) {
  const ctx = isObj(context) ? context : {};
  const classId = normalizeClassId(safeGet(ctx, 'classId')) || 'warrior';
  const cand = normalizeItem(candidate);
  if (!cand) {
    return {
      ok: false,
      reason: isObj(candidate) ? COMPARE_REASONS.UNKNOWN_SLOT : COMPARE_REASONS.INVALID_CANDIDATE,
      classId, candidate: null, displaced: [], setChanges: [], warnings: [],
      before: null, after: null,
      deltaAtk: 0, deltaDef: 0, deltaHp: 0, deltaMp: 0, deltaCrit: 0, deltaSpeed: 0,
      scoreBefore: null, scoreAfter: null, deltaScore: 0,
      isUpgrade: false, recommendation: 'invalid', autoEquip: false,
    };
  }

  const beforeAgg = aggregateEquipment(equipped, ctx);
  const beforeMap = beforeAgg.equipment;
  const before = simulatePlayerStats(ctx, beforeAgg.gear);
  const scoreBefore = combatScore(before, classId);

  // 이미 같은 uid 가 장착돼 있으면 교체가 아니다(중복 장착으로 세지 않음).
  const alreadySlot = cand.uid
    ? COMPARE_SLOTS.find((s) => beforeMap[s] && beforeMap[s].uid === cand.uid)
    : null;
  if (alreadySlot) {
    return {
      ok: true, reason: COMPARE_REASONS.ALREADY_EQUIPPED, classId,
      candidate: summarizeItem(cand, 'candidate'), displaced: [], setChanges: [],
      warnings: ['already_equipped'],
      before, after: before,
      deltaAtk: 0, deltaDef: 0, deltaHp: 0, deltaMp: 0, deltaCrit: 0, deltaSpeed: 0,
      scoreBefore, scoreAfter: scoreBefore, deltaScore: 0,
      isUpgrade: false, recommendation: 'already_equipped', autoEquip: false,
    };
  }

  // 장착 후 구성 시뮬레이션: 같은 부위 교체 + 한 손/양손 동반 해제.
  const afterMap = { ...beforeMap };
  const displaced = [];
  const warnings = [];
  const displace = (slot, reason) => {
    if (afterMap[slot]) {
      displaced.push(summarizeItem(afterMap[slot], reason));
      delete afterMap[slot];
    }
  };
  displace(cand.slot, 'same_slot');
  if (cand.slot === 'weapon' && cand.twoHanded) {
    if (afterMap.offhand) warnings.push('offhand_displaced_by_two_handed');
    displace('offhand', 'two_handed_weapon');
  }
  if (cand.slot === 'offhand' && afterMap.weapon && afterMap.weapon.twoHanded) {
    warnings.push('two_handed_weapon_displaced_by_offhand');
    displace('weapon', 'offhand_equipped');
  }
  if (cand.slot === 'weapon' && !cand.twoHanded
    && beforeMap.weapon && beforeMap.weapon.twoHanded) {
    warnings.push('offhand_left_empty');
  }
  afterMap[cand.slot] = cand;

  const afterAgg = aggregateEquipment(afterMap, ctx);
  const after = simulatePlayerStats(ctx, afterAgg.gear);
  const scoreAfter = combatScore(after, classId);
  const deltaScore = round1(scoreAfter - scoreBefore);
  const setChanges = setChangesOf(beforeAgg.sets, afterAgg.sets);
  for (const change of setChanges) {
    if (change.lostTiers.length) warnings.push(`set_tier_lost:${change.setId}`);
    if (change.gainedTiers.length) warnings.push(`set_tier_gained:${change.setId}`);
  }
  // crit 상한에 걸려 후보의 치명타가 일부 버려지는 경우를 알린다.
  if (num(cand.stats.crit) > 0 && after.crit >= 0.75 && before.crit >= 0.75) {
    warnings.push('crit_cap_wasted');
  }
  if (before.classFallback) warnings.push('class_fallback_warrior');

  const isUpgrade = deltaScore > UPGRADE_EPSILON;
  const recommendation = isUpgrade ? 'upgrade'
    : deltaScore < -UPGRADE_EPSILON ? 'downgrade' : 'sidegrade';
  return {
    ok: true, reason: null, classId,
    candidate: summarizeItem(cand, 'candidate'),
    displaced, setChanges, warnings,
    before, after,
    deltaAtk: after.atk - before.atk,
    deltaDef: after.def - before.def,
    deltaHp: after.maxHp - before.maxHp,
    deltaMp: after.maxMp - before.maxMp,
    deltaCrit: round4(after.crit - before.crit),
    deltaSpeed: round4(after.moveSpeed - before.moveSpeed),
    deltaGear: {
      atk: round4(afterAgg.gear.atk - beforeAgg.gear.atk),
      def: round4(afterAgg.gear.def - beforeAgg.gear.def),
      hp: round4(afterAgg.gear.hp - beforeAgg.gear.hp),
      mp: round4(afterAgg.gear.mp - beforeAgg.gear.mp),
      crit: round4(afterAgg.gear.crit - beforeAgg.gear.crit),
      speed: round4(afterAgg.gear.speed - beforeAgg.gear.speed),
    },
    scoreBefore, scoreAfter, deltaScore,
    isUpgrade, recommendation, autoEquip: false,
  };
}

// 후보 목록을 deltaScore 내림차순으로 정렬한 추천 목록. 동점은 입력 순서 유지.
// 잘못된 후보는 맨 뒤에 reason 과 함께 남긴다. 장착은 실행하지 않는다.
export function rankCandidates(context, equipped, candidates) {
  const list = Array.isArray(candidates) ? candidates.slice(0, 256) : [];
  const results = list.map((candidate, index) => ({
    index, ...compareItem(context, equipped, candidate),
  }));
  results.sort((a, b) => {
    if (a.ok !== b.ok) return a.ok ? -1 : 1;
    if (b.deltaScore !== a.deltaScore) return b.deltaScore - a.deltaScore;
    return a.index - b.index;
  });
  return results.map(({ index, ...rest }) => rest);
}
