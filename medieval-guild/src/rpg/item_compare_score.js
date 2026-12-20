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
// ⚠️ 본편 연결 경로 (DOT 보완, PR #146):
//  본편 상태는 equipped:{슬롯→UID} 맵 + 장비 인스턴스 {uid,itemId,lv,...}
//  구조이고 equippedGearStats 는 룬/오브/전설 접사/보석까지 합산하므로,
//  그 상태를 아래 compareItem(표시용 재현 공식)에 직접 넣으면 안 된다
//  (현재 합계 0·unknown_slot 오판). 본편 연결은 반드시
//  compareItemWithMainState(state, candidateUid, calcStats, options) 를 쓴다:
//   - 상태를 복제해 후보 장착 전/후 상태를 만들고(입력 무변경),
//   - 주입된 본편 공용 계산 함수 calcStats(clonedState) (= playerStats 등)
//     로 전/후를 계산한다. 룬/오브/접사/보석/세트 규칙은 전부 그 함수가
//     소유하며 이 모듈은 규칙을 중복 구현하지 않는다.
//   - calcStats 미주입 시 자체 공식으로 대체 계산하지 않고
//     reason:'missing_calc_stats' 로 명시 거부한다.
//   - 슬롯 판정은 options.resolveSlot / templates(itemId→{slot,...}) /
//     인스턴스 slot 순으로 하며, 알 수 없는 슬롯 후보는 실제 장착 판정과
//     동일하게 reason:'unknown_slot' 으로 거부한다(계산 함수 호출 없음).
//  compareItem/simulatePlayerStats 는 표시·단독 테스트용 재현 경로로만
//  유지되며 결과에 source:'display_simulation' 을 남긴다. 본편 경로 결과는
//  source:'injected_calc' 다. 어느 경로든 자동 장착은 하지 않는다.
//
// playerStats 공식 재현 범위 (rules.js e451700 기준, 표시용 경로 한정):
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
// 2026-12-20 본편 생존력 보강(rules.js): hp 150→220 · def 4→7 · 레벨당 HP 14→24 · 레벨당 DEF 0.8→1.
export const PLAYER_BASE = Object.freeze({
  hp: 220, mp: 90, atk: 16, def: 7, crit: 0.08, critMult: 1.75, moveSpeed: 7.4,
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
  // 본편 어댑터(compareItemWithMainState) 전용 거부 사유.
  MISSING_CALC_STATS: 'missing_calc_stats',
  CALC_FAILED: 'calc_failed',
  INVALID_STATE: 'invalid_state',
  UNKNOWN_CANDIDATE: 'unknown_candidate',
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

  const maxHp = Math.round((PLAYER_BASE.hp + hc.hp + (lvl - 1) * 24 + tradeDef * 2
    + g('hp') + ach('hp') + pas('hp') + adv('hp') + charm('life'))
    * (1 + sm('maxHpPct') + pas('hpPct') / 100));
  const maxMp = Math.round((PLAYER_BASE.mp + hc.mp + (lvl - 1) * 6
    + g('mp') + pas('mp') + charm('mana')) * (1 + pas('mpPct') / 100));
  const atk = Math.round((PLAYER_BASE.atk + hc.atk + (lvl - 1) * 1.5 + tradeAtk * 0.6
    + g('atk') + ctxNum(ctx, 'forge', 'atk') + ach('atk')
    + num(safeGet(ctx, 'bestiaryDmgPct')) + adv('atk'))
    * (1 + sm('atkPct') + pas('atkPct') / 100 + relic('attackPct') / 100));
  const def = Math.round((PLAYER_BASE.def + hc.def + (lvl - 1) * 1 + tradeDef * 0.5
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
      source: 'display_simulation',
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
      source: 'display_simulation',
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
    isUpgrade, recommendation, autoEquip: false, source: 'display_simulation',
  };
}

/* ── 본편 상태 어댑터 (equipped 슬롯→UID + 인스턴스, 계산 함수 주입) ── */
// 본편 인스턴스 컬렉션을 찾을 때 확인하는 상태 키(우선순위는 후보 UID를
// 실제로 보유한 컬렉션 > 이 순서). options.instancesKey 로 명시할 수 있다.
export const MAIN_INSTANCE_KEYS = Object.freeze([
  'instances', 'gearInstances', 'equipmentInstances', 'gear', 'equipment',
  'items', 'inventory', 'ownedItems', 'ownedGear',
]);
const PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// 오염·순환·던지는 getter 에도 예외 없이 깊은 복제. 프로토타입 키는 버리고,
// 함수는 복제본에 싣지 않는다(상태는 데이터라는 본편 계약).
function deepCloneSafe(value, seen = new WeakMap()) {
  if (value === null || typeof value !== 'object') {
    return typeof value === 'function' ? undefined : value;
  }
  if (value instanceof Date) return new Date(value.getTime());
  if (seen.has(value)) return seen.get(value);
  if (Array.isArray(value)) {
    const arr = [];
    seen.set(value, arr);
    for (const v of value.slice(0, 100000)) arr.push(deepCloneSafe(v, seen));
    return arr;
  }
  const out = {};
  seen.set(value, out);
  for (const key of safeKeys(value).slice(0, 4096)) {
    if (PROTO_KEYS.has(key)) continue;
    const v = safeGet(value, key);
    if (typeof v === 'function') continue;
    out[key] = deepCloneSafe(v, seen);
  }
  return out;
}

// UID는 문자열/유한 숫자만 인정. 매칭 키는 문자열화하되 원본 값은 보존한다.
function safeUid(v) {
  if (typeof v === 'string' && v.length > 0 && v.length <= 128) return v;
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  return null;
}
const uidKey = (v) => String(v);

function normalizeSlotWithAliases(slot, options) {
  const direct = normalizeSlot(slot);
  if (direct) return direct;
  const aliases = safeGet(options, 'slotAliases');
  const s = safeStr(slot);
  if (s && isObj(aliases) && !PROTO_KEYS.has(s)
    && Object.prototype.hasOwnProperty.call(aliases, s)) {
    return normalizeSlot(safeGet(aliases, s));
  }
  return null;
}

// 인스턴스 메타데이터(슬롯/양손/세트) 해석. 우선순위:
// options.resolveSlot·isTwoHanded·resolveSetId(주입 판정) > 인스턴스 필드
// > templates[itemId] (options.templates/itemTemplates/templateMap) >
// options.resolveTemplate(instance). 해석 함수가 던져도 예외를 흘리지 않고,
// 해석 함수에는 복제본을 넘겨 입력 인스턴스를 건드리지 못하게 한다.
function templateOf(instance, options) {
  const itemId = safeStr(safeGet(instance, 'itemId')) || safeStr(safeGet(instance, 'id'))
    || safeStr(safeGet(instance, 'templateId'));
  if (itemId && !PROTO_KEYS.has(itemId)) {
    for (const key of ['templates', 'itemTemplates', 'templateMap']) {
      const map = safeGet(options, key);
      if (isObj(map) && Object.prototype.hasOwnProperty.call(map, itemId)) {
        const t = safeGet(map, itemId);
        if (isObj(t)) return t;
      }
    }
  }
  const resolver = safeGet(options, 'resolveTemplate');
  if (typeof resolver === 'function') {
    try {
      const t = resolver(deepCloneSafe(instance));
      if (isObj(t)) return t;
    } catch { /* 해석 실패는 메타데이터 없음으로 처리 */ }
  }
  return null;
}

function callResolver(fn, instance, template) {
  if (typeof fn !== 'function') return undefined;
  try { return fn(deepCloneSafe(instance), template ? deepCloneSafe(template) : null); }
  catch { return undefined; }
}

// sources: [상태 내 인스턴스, 호출자가 준 후보 객체] 순으로 메타데이터 탐색.
function resolveInstanceMeta(sources, options) {
  const primary = sources.find((s) => isObj(s)) || {};
  const template = templateOf(primary, options)
    || sources.slice(1).map((s) => (isObj(s) ? templateOf(s, options) : null)).find(Boolean)
    || null;
  let rawSlot = callResolver(safeGet(options, 'resolveSlot'), primary, template);
  if (typeof rawSlot !== 'string') {
    rawSlot = null;
    for (const src of [...sources, template]) {
      const v = safeStr(safeGet(src, 'slot'));
      if (v) { rawSlot = v; break; }
    }
  }
  let twoHanded = callResolver(safeGet(options, 'isTwoHanded'), primary, template);
  if (typeof twoHanded !== 'boolean') {
    twoHanded = sources.some((s) => isTwoHanded(s)) || isTwoHanded(template);
  }
  let setId = callResolver(safeGet(options, 'resolveSetId'), primary, template);
  if (typeof setId !== 'string') {
    setId = null;
    for (const src of [...sources, template]) {
      const v = safeStr(safeGet(src, 'setId'));
      if (v) { setId = v; break; }
    }
  }
  const itemId = safeStr(safeGet(primary, 'itemId')) || safeStr(safeGet(primary, 'id'))
    || safeStr(safeGet(primary, 'templateId'));
  return {
    uid: safeUid(safeGet(primary, 'uid')),
    id: itemId,
    name: safeStr(safeGet(primary, 'name')) || safeStr(safeGet(template, 'name')),
    rawSlot,
    slot: normalizeSlotWithAliases(rawSlot, options),
    setId,
    twoHanded: twoHanded === true,
  };
}

// 인스턴스 컬렉션(배열 또는 UID→인스턴스 맵) 탐색.
// 반환: { key, kind:'array'|'map', byUid:Map<uidKey,instance> } | null
function findInstanceCollection(state, options, candidateUid) {
  const external = safeGet(options, 'instances');
  const candidates = [];
  if (Array.isArray(external) || isObj(external)) {
    candidates.push({
      key: safeStr(safeGet(options, 'instancesKey')) || 'instances',
      container: external, external: true,
    });
  }
  const explicitKey = safeStr(safeGet(options, 'instancesKey'));
  const keys = explicitKey ? [explicitKey, ...MAIN_INSTANCE_KEYS] : MAIN_INSTANCE_KEYS;
  for (const key of [...new Set(keys)]) {
    if (PROTO_KEYS.has(key)) continue;
    const container = safeGet(state, key);
    if (Array.isArray(container) || isObj(container)) {
      candidates.push({ key, container, external: false });
    }
  }
  const describe = ({ key, container, external: ext }) => {
    const byUid = new Map();
    if (Array.isArray(container)) {
      for (const inst of container.slice(0, 100000)) {
        const uid = safeUid(safeGet(inst, 'uid'));
        if (uid !== null && !byUid.has(uidKey(uid))) byUid.set(uidKey(uid), inst);
      }
      return { key, kind: 'array', byUid, external: ext };
    }
    for (const k of safeKeys(container).slice(0, 100000)) {
      if (PROTO_KEYS.has(k)) continue;
      const inst = safeGet(container, k);
      if (!isObj(inst)) continue;
      const uid = safeUid(safeGet(inst, 'uid')) ?? safeUid(k);
      if (uid !== null && !byUid.has(uidKey(uid))) byUid.set(uidKey(uid), inst);
    }
    return { key, kind: 'map', byUid, external: ext };
  };
  const described = candidates.map(describe);
  // 후보 UID를 실제로 보유한 컬렉션을 최우선으로 쓴다(동명 키 오인 방지).
  if (candidateUid !== null) {
    const hit = described.find((d) => d.byUid.has(uidKey(candidateUid)));
    if (hit) return hit;
  }
  return described[0] || null;
}

// 복제 상태에 후보 인스턴스가 없으면 전/후 복제본 모두에 넣는다.
// (후보를 소유한 상태에서 장착만 바꾸는 시뮬레이션이므로 전/후 동일하게 존재)
function ensureCandidateInClone(clone, collection, candidateClone) {
  if (!collection) {
    clone.instances = [candidateClone];
    return;
  }
  let container = safeGet(clone, collection.key);
  if (!Array.isArray(container) && !isObj(container)) {
    container = collection.kind === 'map' ? {} : [];
    clone[collection.key] = container;
  }
  const uid = safeUid(safeGet(candidateClone, 'uid'));
  if (Array.isArray(container)) {
    if (!container.some((i) => safeUid(safeGet(i, 'uid')) !== null
      && uidKey(safeGet(i, 'uid')) === uidKey(uid))) {
      container.push(candidateClone);
    }
  } else if (!Object.prototype.hasOwnProperty.call(container, uidKey(uid))) {
    container[uidKey(uid)] = candidateClone;
  }
}

function setCountsOf(equippedEntries, instanceByUid, candidateMeta, options) {
  const slotsBySet = new Map();
  for (const { rawSlot, uid } of equippedEntries) {
    let meta;
    if (candidateMeta && uidKey(uid) === uidKey(candidateMeta.uid)) {
      meta = candidateMeta;
    } else {
      const inst = instanceByUid.get(uidKey(uid));
      if (!inst) continue;
      meta = resolveInstanceMeta([inst], options);
    }
    if (!meta.setId) continue;
    if (!slotsBySet.has(meta.setId)) slotsBySet.set(meta.setId, new Set());
    slotsBySet.get(meta.setId).add(meta.slot || rawSlot);
  }
  const definitions = setDefinitionsOf(options);
  const sets = {};
  for (const [setId, slots] of slotsBySet) {
    const def = !PROTO_KEYS.has(setId) ? safeGet(definitions, setId) : null;
    // 단계 표시는 보고용이다. 실제 보너스 수치는 주입 계산 결과가 소유한다.
    const tiers = isObj(def)
      ? [2, 4].filter((t) => isObj(safeGet(def, `bonus${t}`)))
      : [2, 4];
    sets[setId] = {
      count: slots.size,
      active: tiers.filter((t) => slots.size >= t),
    };
  }
  return sets;
}

// 본편 상태 복제 + 후보 장착 시뮬레이션 상태 생성(계산은 하지 않음).
// state: { equipped:{슬롯:UID|null}, <인스턴스 컬렉션>, ...본편 필드 }
// candidate: UID(문자열/숫자) 또는 인스턴스 {uid,itemId,lv,...}.
// options: { instances?, instancesKey?, equipped?, templates?,
//            resolveSlot?, resolveTemplate?, isTwoHanded?, resolveSetId?,
//            slotAliases?, setDefinitions? }
// 반환: { ok, reason, candidate, displaced, setChanges, warnings,
//         beforeState, afterState, autoEquip:false }
// 입력 상태·후보·options 는 변경하지 않는다. 알 수 없는 슬롯 후보와
// UID가 아닌 equipped 값(표시용 아이템 객체 등)은 명시 거부한다.
export function simulateMainEquip(state, candidate, options = {}) {
  const opts = isObj(options) ? options : {};
  const fail = (reason, warnings = []) => ({
    ok: false, reason, candidate: null, displaced: [], setChanges: [], warnings,
    beforeState: null, afterState: null, autoEquip: false,
    source: 'main_state_simulation',
  });
  if (!isObj(state)) return fail(COMPARE_REASONS.INVALID_STATE, ['state_not_object']);
  const equippedSrc = safeGet(opts, 'equipped') ?? safeGet(state, 'equipped');
  if (!isObj(equippedSrc)) return fail(COMPARE_REASONS.INVALID_STATE, ['equipped_not_object']);

  // equipped 검증: 값은 UID 또는 빈 값만. 아이템 객체를 직접 넣은
  // 표시용 형태는 본편 상태가 아니므로 조용히 0으로 계산하지 않고 거부한다.
  const equippedEntries = [];
  for (const rawSlot of safeKeys(equippedSrc).slice(0, 64)) {
    if (PROTO_KEYS.has(rawSlot)) continue;
    const value = safeGet(equippedSrc, rawSlot);
    if (value === null || value === undefined || value === '') continue;
    const uid = safeUid(value);
    if (uid === null) {
      return fail(COMPARE_REASONS.INVALID_STATE,
        [`equipped_value_not_uid:${rawSlot}`]);
    }
    equippedEntries.push({ rawSlot, uid });
  }

  const candidateUid = isObj(candidate) ? safeUid(safeGet(candidate, 'uid'))
    : safeUid(candidate);
  if (candidateUid === null) return fail(COMPARE_REASONS.INVALID_CANDIDATE);

  const collection = findInstanceCollection(state, opts, candidateUid);
  const stateInstance = collection ? collection.byUid.get(uidKey(candidateUid)) : undefined;
  if (!stateInstance && !isObj(candidate)) {
    return fail(COMPARE_REASONS.UNKNOWN_CANDIDATE, ['candidate_uid_not_found']);
  }
  // 상태 내 인스턴스가 정본이다. 호출자 객체는 슬롯 등 메타데이터 폴백으로만 쓴다.
  const meta = resolveInstanceMeta(
    [stateInstance, isObj(candidate) ? candidate : null].filter(Boolean), opts);
  meta.uid = candidateUid;
  meta.twoHanded = meta.slot === 'weapon' && meta.twoHanded;

  const warnings = [];
  const instanceByUid = collection ? collection.byUid : new Map();
  for (const { rawSlot, uid } of equippedEntries) {
    if (!instanceByUid.has(uidKey(uid)) && uidKey(uid) !== uidKey(candidateUid)) {
      warnings.push(`equipped_uid_not_found:${rawSlot}`);
    }
  }

  const makeClone = () => {
    const clone = deepCloneSafe(state);
    if (safeGet(opts, 'equipped') !== undefined) {
      clone.equipped = deepCloneSafe(equippedSrc);
    }
    if (collection && collection.external) {
      clone[collection.key] = deepCloneSafe(safeGet(opts, 'instances'));
    }
    if (!stateInstance && isObj(candidate)) {
      ensureCandidateInClone(clone, collection, deepCloneSafe(candidate));
    }
    return clone;
  };
  const beforeState = makeClone();
  const afterState = makeClone();
  const candidateSummary = {
    uid: meta.uid, id: meta.id, name: meta.name, slot: meta.slot,
    rawSlot: meta.rawSlot, setId: meta.setId, twoHanded: meta.twoHanded,
    reason: 'candidate',
  };

  // 이미 장착 중이면 슬롯 해석과 무관하게 교체가 아니다.
  const already = equippedEntries.find((e) => uidKey(e.uid) === uidKey(candidateUid));
  if (already) {
    return {
      ok: true, reason: COMPARE_REASONS.ALREADY_EQUIPPED,
      candidate: { ...candidateSummary, slot: meta.slot || normalizeSlotWithAliases(already.rawSlot, opts), rawSlot: already.rawSlot },
      displaced: [], setChanges: [], warnings: [...warnings, 'already_equipped'],
      beforeState, afterState, autoEquip: false, source: 'main_state_simulation',
    };
  }

  // 알 수 없는 슬롯은 실제 장착 판정과 동일하게 거부한다(상태 복제본 미반환).
  if (!meta.slot) return fail(COMPARE_REASONS.UNKNOWN_SLOT, warnings);

  // 장착 후 equipped 구성: 같은 부위 교체 + 한 손/양손 동반 해제.
  // 본편 슬롯 키 표기(helm/shield 등)는 기존 키를 재사용해 보존한다.
  const afterEquipped = isObj(afterState.equipped) ? afterState.equipped : {};
  afterState.equipped = afterEquipped;
  const displaced = [];
  const displaceEntry = (entry, reason) => {
    const inst = instanceByUid.get(uidKey(entry.uid));
    const m = inst ? resolveInstanceMeta([inst], opts) : null;
    displaced.push({
      uid: entry.uid, id: m ? m.id : null, name: m ? m.name : null,
      slot: normalizeSlotWithAliases(entry.rawSlot, opts) || (m ? m.slot : null),
      rawSlot: entry.rawSlot, setId: m ? m.setId : null,
      twoHanded: !!(m && m.slot === 'weapon' && m.twoHanded), reason,
    });
    delete afterEquipped[entry.rawSlot];
  };
  const sameSlot = equippedEntries.filter(
    (e) => normalizeSlotWithAliases(e.rawSlot, opts) === meta.slot);
  for (const entry of sameSlot) displaceEntry(entry, 'same_slot');
  if (meta.slot === 'weapon' && meta.twoHanded) {
    const offhands = equippedEntries.filter(
      (e) => normalizeSlotWithAliases(e.rawSlot, opts) === 'offhand'
        && !displaced.some((d) => d.rawSlot === e.rawSlot));
    if (offhands.length) warnings.push('offhand_displaced_by_two_handed');
    for (const entry of offhands) displaceEntry(entry, 'two_handed_weapon');
  }
  if (meta.slot === 'offhand') {
    const weapons = equippedEntries.filter(
      (e) => normalizeSlotWithAliases(e.rawSlot, opts) === 'weapon');
    for (const entry of weapons) {
      const inst = instanceByUid.get(uidKey(entry.uid));
      const m = inst ? resolveInstanceMeta([inst], opts) : null;
      if (m && m.twoHanded) {
        warnings.push('two_handed_weapon_displaced_by_offhand');
        displaceEntry(entry, 'offhand_equipped');
      }
    }
  }
  if (meta.slot === 'weapon' && !meta.twoHanded) {
    const prevWeapon = sameSlot[0];
    const inst = prevWeapon ? instanceByUid.get(uidKey(prevWeapon.uid)) : null;
    const m = inst ? resolveInstanceMeta([inst], opts) : null;
    if (m && m.twoHanded) warnings.push('offhand_left_empty');
  }
  const targetKey = sameSlot.length ? sameSlot[0].rawSlot : (meta.rawSlot || meta.slot);
  afterEquipped[targetKey] = candidateUid;

  const afterEntries = Object.entries(afterEquipped)
    .filter(([, v]) => safeUid(v) !== null)
    .map(([rawSlot, uid]) => ({ rawSlot, uid: safeUid(uid) }));
  const setChanges = setChangesOf(
    setCountsOf(equippedEntries, instanceByUid, null, opts),
    setCountsOf(afterEntries, instanceByUid, meta, opts));
  for (const change of setChanges) {
    if (change.lostTiers.length) warnings.push(`set_tier_lost:${change.setId}`);
    if (change.gainedTiers.length) warnings.push(`set_tier_gained:${change.setId}`);
  }

  return {
    ok: true, reason: null, candidate: candidateSummary, displaced, setChanges,
    warnings, beforeState, afterState, autoEquip: false,
    source: 'main_state_simulation',
  };
}

function normalizeCalcStats(raw) {
  if (!isObj(raw)) return null;
  const pick = (...keys) => {
    for (const k of keys) {
      const v = safeGet(raw, k);
      if (typeof v === 'number' && Number.isFinite(v)) return v;
    }
    return null;
  };
  const atk = pick('atk');
  const def = pick('def');
  const maxHp = pick('maxHp', 'hp');
  if (atk === null || def === null || maxHp === null) return null;
  const maxMp = pick('maxMp', 'mp');
  const crit = pick('crit');
  const moveSpeed = pick('moveSpeed', 'speed');
  const gearRaw = safeGet(raw, 'gear');
  const gear = isObj(gearRaw) ? readStatBlock(gearRaw) : null;
  return {
    stats: {
      maxHp, maxMp: maxMp ?? 0, atk, def,
      crit: crit ?? 0, moveSpeed: moveSpeed ?? 0,
      ...(gear ? { gear } : {}),
    },
    partial: maxMp === null || crit === null || moveSpeed === null,
  };
}

// 본편 연결용 비교: 상태 복제 후 주입된 공용 계산 함수로 전/후 계산.
// calcStats(clonedState) 는 본편 playerStats 등 실제 규칙 소유 함수여야 하며
// {maxHp,maxMp,atk,def,crit,moveSpeed} 를 반환해야 한다. 미주입 시
// missing_calc_stats 로 거부하고 표시용 공식으로 대체하지 않는다.
// 세 번째 인자에 {calcStats|playerStats, ...options} 객체를 줘도 된다.
// 반환 형태는 compareItem 과 같고 source:'injected_calc',
// simulatedEquipped:{before,after} 가 추가된다. 자동 장착은 하지 않는다.
export function compareItemWithMainState(state, candidate, calcStats, options = {}) {
  let calc = calcStats;
  let opts = isObj(options) ? options : {};
  if (isObj(calcStats)) {
    opts = { ...calcStats, ...opts };
    calc = safeGet(opts, 'calcStats') ?? safeGet(opts, 'playerStats');
  }
  const classId = normalizeClassId(safeGet(opts, 'classId'))
    || normalizeClassId(safeGet(state, 'classId'))
    || normalizeClassId(safeGet(state, 'class'))
    || normalizeClassId(safeGet(state, 'heroClass')) || 'warrior';
  const fail = (reason, warnings = [], extra = {}) => ({
    ok: false, reason, classId, candidate: null, displaced: [], setChanges: [],
    warnings, before: null, after: null,
    deltaAtk: 0, deltaDef: 0, deltaHp: 0, deltaMp: 0, deltaCrit: 0, deltaSpeed: 0,
    deltaGear: null, scoreBefore: null, scoreAfter: null, deltaScore: 0,
    isUpgrade: false, recommendation: 'invalid', autoEquip: false,
    source: 'injected_calc', simulatedEquipped: null, ...extra,
  });
  if (typeof calc !== 'function') {
    return fail(COMPARE_REASONS.MISSING_CALC_STATS, ['calc_stats_not_injected']);
  }
  const sim = simulateMainEquip(state, candidate, opts);
  if (!sim.ok) return fail(sim.reason, sim.warnings);
  const simulatedEquipped = {
    before: { ...(isObj(sim.beforeState.equipped) ? sim.beforeState.equipped : {}) },
    after: { ...(isObj(sim.afterState.equipped) ? sim.afterState.equipped : {}) },
  };
  const runCalc = (clonedState, phase) => {
    let raw;
    try { raw = calc(clonedState); } catch { return { error: phase }; }
    const normalized = normalizeCalcStats(raw);
    return normalized ? { ...normalized } : { error: phase };
  };
  const beforeRes = runCalc(sim.beforeState, 'before');
  if (beforeRes.error) {
    return fail(COMPARE_REASONS.CALC_FAILED, [`calc_failed:${beforeRes.error}`],
      { candidate: sim.candidate, displaced: sim.displaced, setChanges: sim.setChanges, simulatedEquipped });
  }
  const before = beforeRes.stats;
  const scoreBefore = combatScore(before, classId);
  const warnings = [...sim.warnings];
  if (beforeRes.partial) warnings.push('calc_stats_partial');

  if (sim.reason === COMPARE_REASONS.ALREADY_EQUIPPED) {
    return {
      ok: true, reason: sim.reason, classId, candidate: sim.candidate,
      displaced: [], setChanges: [], warnings, before, after: before,
      deltaAtk: 0, deltaDef: 0, deltaHp: 0, deltaMp: 0, deltaCrit: 0, deltaSpeed: 0,
      deltaGear: before.gear ? { atk: 0, def: 0, hp: 0, mp: 0, crit: 0, speed: 0 } : null,
      scoreBefore, scoreAfter: scoreBefore, deltaScore: 0,
      isUpgrade: false, recommendation: 'already_equipped', autoEquip: false,
      source: 'injected_calc', simulatedEquipped,
    };
  }
  const afterRes = runCalc(sim.afterState, 'after');
  if (afterRes.error) {
    return fail(COMPARE_REASONS.CALC_FAILED, [`calc_failed:${afterRes.error}`],
      { candidate: sim.candidate, displaced: sim.displaced, setChanges: sim.setChanges, simulatedEquipped });
  }
  const after = afterRes.stats;
  if (afterRes.partial && !warnings.includes('calc_stats_partial')) {
    warnings.push('calc_stats_partial');
  }
  const scoreAfter = combatScore(after, classId);
  const deltaScore = round1(scoreAfter - scoreBefore);
  const isUpgrade = deltaScore > UPGRADE_EPSILON;
  const recommendation = isUpgrade ? 'upgrade'
    : deltaScore < -UPGRADE_EPSILON ? 'downgrade' : 'sidegrade';
  return {
    ok: true, reason: null, classId, candidate: sim.candidate,
    displaced: sim.displaced, setChanges: sim.setChanges, warnings,
    before, after,
    deltaAtk: round4(after.atk - before.atk),
    deltaDef: round4(after.def - before.def),
    deltaHp: round4(after.maxHp - before.maxHp),
    deltaMp: round4(after.maxMp - before.maxMp),
    deltaCrit: round4(after.crit - before.crit),
    deltaSpeed: round4(after.moveSpeed - before.moveSpeed),
    deltaGear: before.gear && after.gear ? {
      atk: round4(num(after.gear.atk) - num(before.gear.atk)),
      def: round4(num(after.gear.def) - num(before.gear.def)),
      hp: round4(num(after.gear.hp) - num(before.gear.hp)),
      mp: round4(num(after.gear.mp) - num(before.gear.mp)),
      crit: round4(num(after.gear.crit) - num(before.gear.crit)),
      speed: round4(num(after.gear.speed) - num(before.gear.speed)),
    } : null,
    scoreBefore, scoreAfter, deltaScore, isUpgrade, recommendation,
    autoEquip: false, source: 'injected_calc', simulatedEquipped,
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
