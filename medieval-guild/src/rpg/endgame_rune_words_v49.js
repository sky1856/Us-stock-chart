// endgame_rune_words_v49.js — MMM8: 고대 룬 24종 · 상위 룬워드 15종 순수 로직
// 순수 ES module. 브라우저 전역·난수·외부 의존 없음. 결정론.
// 모든 수치는 테스트 가설(hypothesis)이며 본편 밸런스 확정값이 아니다.

export const VERIFICATION_LEVELS = Object.freeze({
  MODULE_QA: 'module-qa-only',
  INTEGRATION: 'not-integrated',
  DEVICE: 'not-device-verified',
  BALANCE: 'hypothesis',
});

export const LEDGER_LIMIT = 1000;
export const RECEIPT_PREFIX = 'mmm8:';
const RECEIPT_RE = /^mmm8:[a-z0-9][a-z0-9_-]{0,63}$/;
const KOREAN_NAME_RE = /^[가-힣]+( [가-힣]+)*$/;
const ID_RE = /^[a-z][a-z0-9_]{0,63}$/;

export const GEAR_TYPES = Object.freeze(['무기', '방패', '갑옷', '투구', '장갑', '신발', '목걸이', '반지']);
export const RUNE_GRADES = Object.freeze(['하급', '중급', '상급', '고대']);
export const STATS = Object.freeze(['공격', '방어', '생명', '치명', '속도', '저항', '마력', '행운']);
// 스탯별 효과 상한(가설)
export const STAT_CAPS = Object.freeze({ 공격: 120, 방어: 120, 생명: 600, 치명: 40, 속도: 40, 저항: 60, 마력: 120, 행운: 40 });

// 룬 24종: 하급 8 · 중급 8 · 상급 5 · 고대 3
const RUNE_ROWS = [
  ['rune_ember', '잿불', '하급', '공격', 4],
  ['rune_stone', '돌결', '하급', '방어', 4],
  ['rune_drop', '물방울', '하급', '생명', 20],
  ['rune_thorn', '가시', '하급', '치명', 2],
  ['rune_wind', '바람결', '하급', '속도', 2],
  ['rune_moss', '이끼', '하급', '저항', 3],
  ['rune_spark', '불꽃씨', '하급', '마력', 4],
  ['rune_clover', '네잎풀', '하급', '행운', 2],
  ['rune_flame', '화염', '중급', '공격', 9],
  ['rune_iron', '무쇠', '중급', '방어', 9],
  ['rune_spring', '샘물', '중급', '생명', 45],
  ['rune_fang', '송곳니', '중급', '치명', 4],
  ['rune_gale', '질풍', '중급', '속도', 4],
  ['rune_bark', '껍질', '중급', '저항', 6],
  ['rune_runelet', '룬조각', '중급', '마력', 9],
  ['rune_coin', '금화', '중급', '행운', 4],
  ['rune_inferno', '업화', '상급', '공격', 18],
  ['rune_aegis', '수호벽', '상급', '방어', 18],
  ['rune_heart', '심장석', '상급', '생명', 90],
  ['rune_storm', '폭풍', '상급', '속도', 8],
  ['rune_abyss', '심연', '상급', '마력', 18],
  ['rune_dragon', '용린', '고대', '공격', 30],
  ['rune_worldtree', '세계수', '고대', '생명', 160],
  ['rune_void', '공허', '고대', '저항', 14],
];

export const RUNES = Object.freeze(RUNE_ROWS.map(([id, name, grade, stat, value]) =>
  Object.freeze({ id, name, grade, effect: Object.freeze({ stat, value }) })));
const RUNE_BY_ID = new Map(RUNES.map((r) => [r.id, r]));

// 룬워드 15종: 정확한 순서 조합 · 소켓 수 = 조합 길이 · 장비 종류 제한 · 효과 상한
// bonuses: [stat, value, cap] — value는 cap을 넘을 수 없고 합산도 cap에서 잘린다.
const WORD_ROWS = [
  ['word_ember_oath', '잿불의 맹세', ['rune_ember', 'rune_thorn'], ['무기'], [['공격', 12, 20], ['치명', 3, 6]]],
  ['word_stone_guard', '돌결 수호', ['rune_stone', 'rune_moss'], ['방패', '갑옷'], [['방어', 12, 20], ['저항', 4, 8]]],
  ['word_spring_wind', '샘바람', ['rune_drop', 'rune_wind'], ['신발', '장갑'], [['생명', 50, 80], ['속도', 3, 6]]],
  ['word_flame_fang', '화염송곳', ['rune_flame', 'rune_fang', 'rune_spark'], ['무기'], [['공격', 24, 36], ['치명', 6, 10]]],
  ['word_iron_bark', '무쇠껍질', ['rune_iron', 'rune_bark', 'rune_stone'], ['갑옷', '방패'], [['방어', 24, 36], ['저항', 8, 14]]],
  ['word_gale_coin', '질풍금화', ['rune_gale', 'rune_coin', 'rune_clover'], ['신발', '목걸이', '반지'], [['속도', 6, 10], ['행운', 6, 10]]],
  ['word_inferno_storm', '업화폭풍', ['rune_inferno', 'rune_storm', 'rune_flame'], ['무기'], [['공격', 40, 55], ['속도', 8, 12]]],
  ['word_aegis_heart', '수호심장', ['rune_aegis', 'rune_heart', 'rune_spring'], ['갑옷', '투구'], [['방어', 36, 50], ['생명', 140, 200]]],
  ['word_abyss_rune', '심연룬문', ['rune_abyss', 'rune_runelet', 'rune_spark'], ['목걸이', '반지', '투구'], [['마력', 40, 55], ['저항', 8, 14]]],
  ['word_dragon_oath', '용린 맹세', ['rune_dragon', 'rune_inferno', 'rune_fang', 'rune_ember'], ['무기'], [['공격', 70, 90], ['치명', 10, 16]]],
  ['word_worldtree_guard', '세계수 수호', ['rune_worldtree', 'rune_aegis', 'rune_heart', 'rune_moss'], ['갑옷', '방패'], [['생명', 300, 420], ['방어', 44, 60]]],
  ['word_void_abyss', '공허심연', ['rune_void', 'rune_abyss', 'rune_bark', 'rune_moss'], ['투구', '갑옷', '목걸이'], [['저항', 30, 44], ['마력', 44, 60]]],
  ['word_storm_gale', '폭풍질풍', ['rune_storm', 'rune_gale', 'rune_wind'], ['신발', '장갑'], [['속도', 14, 20], ['치명', 6, 10]]],
  ['word_heart_spring', '심장샘', ['rune_heart', 'rune_spring', 'rune_drop'], ['투구', '목걸이'], [['생명', 180, 260], ['저항', 8, 14]]],
  ['word_dragon_void', '용린공허', ['rune_dragon', 'rune_void', 'rune_worldtree', 'rune_abyss'], ['무기', '갑옷'], [['공격', 80, 100], ['생명', 260, 380], ['저항', 20, 32]]],
];

export const RUNE_WORDS = Object.freeze(WORD_ROWS.map(([id, name, sequence, gearTypes, bonuses]) =>
  Object.freeze({
    id, name,
    sequence: Object.freeze([...sequence]),
    sockets: sequence.length,
    gearTypes: Object.freeze([...gearTypes]),
    bonuses: Object.freeze(bonuses.map(([stat, value, cap]) => Object.freeze({ stat, value, cap }))),
  })));
const WORD_BY_ID = new Map(RUNE_WORDS.map((w) => [w.id, w]));

// ---------- 오염 fail-closed 스냅샷 ----------
// descriptor를 읽어 getter/setter를 실행하지 않고 거부한다(비열거 포함).
// sparse 배열, __proto__/constructor/prototype 키, 심볼 키, 클래스 인스턴스 거부.
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function snapshot(value, depth) {
  if (depth > 12) return { ok: false, reason: 'too_deep' };
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return { ok: true, value };
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Math.abs(value) > 1e15) return { ok: false, reason: 'number_out_of_range' };
    return { ok: true, value };
  }
  if (typeof value !== 'object') return { ok: false, reason: 'bad_type' };
  const isArr = Array.isArray(value);
  const proto = Object.getPrototypeOf(value);
  if (isArr ? proto !== Array.prototype : (proto !== Object.prototype && proto !== null)) {
    return { ok: false, reason: 'bad_prototype' };
  }
  let descriptors;
  try { descriptors = Object.getOwnPropertyDescriptors(value); } catch { return { ok: false, reason: 'descriptor_error' }; }
  if (Object.getOwnPropertySymbols(value).length > 0) return { ok: false, reason: 'symbol_key' };
  const keys = Object.keys(descriptors);
  for (const key of keys) {
    if (FORBIDDEN_KEYS.has(key)) return { ok: false, reason: 'forbidden_key:' + key };
    const d = descriptors[key];
    if ('get' in d || 'set' in d) return { ok: false, reason: 'accessor:' + key };
    if (!d.enumerable && !(isArr && key === 'length')) return { ok: false, reason: 'non_enumerable:' + key };
  }
  if (isArr) {
    const len = descriptors.length.value;
    if (!Number.isSafeInteger(len) || len < 0 || len > 10000) return { ok: false, reason: 'bad_length' };
    const out = new Array(len);
    for (let i = 0; i < len; i++) {
      const d = descriptors[String(i)];
      if (!d) return { ok: false, reason: 'sparse_array' };
      const s = snapshot(d.value, depth + 1);
      if (!s.ok) return s;
      out[i] = s.value;
    }
    if (keys.length !== len + 1) return { ok: false, reason: 'array_extra_keys' };
    return { ok: true, value: out };
  }
  const out = {};
  for (const key of keys) {
    const s = snapshot(descriptors[key].value, depth + 1);
    if (!s.ok) return s;
    out[key] = s.value;
  }
  return { ok: true, value: out };
}

function exactKeys(obj, allowed, required) {
  const keys = Object.keys(obj);
  for (const k of keys) if (!allowed.includes(k)) return 'unexpected_key:' + k;
  for (const k of required) if (!keys.includes(k)) return 'missing_key:' + k;
  return null;
}
const isSafeInt = (n) => typeof n === 'number' && Number.isSafeInteger(n);
const fail = (reason) => Object.freeze({ ok: false, reason });

// ---------- 조회 ----------
export function listRunes() { return RUNES; }
export function listRuneWords() { return RUNE_WORDS; }
export function getRune(id) {
  if (typeof id !== 'string' || !ID_RE.test(id)) return null;
  return RUNE_BY_ID.get(id) ?? null;
}
export function getRuneWord(id) {
  if (typeof id !== 'string' || !ID_RE.test(id)) return null;
  return WORD_BY_ID.get(id) ?? null;
}

// 카탈로그 자체 검증: 24/15, 중복 없음, 한글 이름, 상한 준수
export function validateCatalog() {
  const errors = [];
  if (RUNES.length !== 24) errors.push('rune_count');
  if (RUNE_WORDS.length !== 15) errors.push('word_count');
  if (new Set(RUNES.map((r) => r.id)).size !== RUNES.length) errors.push('rune_dup_id');
  if (new Set(RUNES.map((r) => r.name)).size !== RUNES.length) errors.push('rune_dup_name');
  if (new Set(RUNE_WORDS.map((w) => w.id)).size !== RUNE_WORDS.length) errors.push('word_dup_id');
  for (const r of RUNES) {
    if (!KOREAN_NAME_RE.test(r.name)) errors.push('rune_name:' + r.id);
    if (!RUNE_GRADES.includes(r.grade)) errors.push('rune_grade:' + r.id);
    if (!STATS.includes(r.effect.stat) || !isSafeInt(r.effect.value) || r.effect.value <= 0) errors.push('rune_effect:' + r.id);
  }
  for (const w of RUNE_WORDS) {
    if (!KOREAN_NAME_RE.test(w.name)) errors.push('word_name:' + w.id);
    if (w.sockets !== w.sequence.length || w.sockets < 2 || w.sockets > 4) errors.push('word_sockets:' + w.id);
    if (new Set(w.sequence).size !== w.sequence.length) errors.push('word_dup_rune:' + w.id);
    for (const rid of w.sequence) if (!RUNE_BY_ID.has(rid)) errors.push('word_unknown_rune:' + w.id);
    if (w.gearTypes.length === 0) errors.push('word_gear_empty:' + w.id);
    for (const g of w.gearTypes) if (!GEAR_TYPES.includes(g)) errors.push('word_gear:' + w.id);
    for (const b of w.bonuses) {
      if (!STATS.includes(b.stat) || !isSafeInt(b.value) || !isSafeInt(b.cap) || b.value <= 0 || b.value > b.cap || b.cap > STAT_CAPS[b.stat]) {
        errors.push('word_bonus_cap:' + w.id);
      }
    }
  }
  return Object.freeze({ ok: errors.length === 0, errors: Object.freeze(errors), runeCount: RUNES.length, wordCount: RUNE_WORDS.length });
}

// 외부 입력 이름 검증: 한글 이름만 허용, 숫자/영어 이름 거부
export function validateKoreanName(input) {
  const s = snapshot(input, 0);
  if (!s.ok) return fail(s.reason);
  const obj = s.value;
  if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) return fail('not_object');
  const kerr = exactKeys(obj, ['name'], ['name']);
  if (kerr) return fail(kerr);
  if (typeof obj.name !== 'string' || !KOREAN_NAME_RE.test(obj.name)) return fail('name_not_korean');
  return Object.freeze({ ok: true, name: obj.name });
}

// ---------- 조합 판정 ----------
// status: exact | partial(접두 일치) | wrong_order(같은 룬 집합, 순서 틀림)
//       | socket_mismatch | gear_not_allowed | no_match | invalid
export function evaluateCombination(input) {
  const s = snapshot(input, 0);
  if (!s.ok) return Object.freeze({ ok: false, status: 'invalid', reason: s.reason });
  const obj = s.value;
  if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) return Object.freeze({ ok: false, status: 'invalid', reason: 'not_object' });
  const kerr = exactKeys(obj, ['gearType', 'sockets', 'runeIds'], ['gearType', 'sockets', 'runeIds']);
  if (kerr) return Object.freeze({ ok: false, status: 'invalid', reason: kerr });
  if (!GEAR_TYPES.includes(obj.gearType)) return Object.freeze({ ok: false, status: 'invalid', reason: 'bad_gear_type' });
  if (!isSafeInt(obj.sockets) || obj.sockets < 0 || obj.sockets > 8) return Object.freeze({ ok: false, status: 'invalid', reason: 'bad_sockets' });
  if (!Array.isArray(obj.runeIds) || obj.runeIds.length > 8) return Object.freeze({ ok: false, status: 'invalid', reason: 'bad_rune_ids' });
  for (const rid of obj.runeIds) {
    if (typeof rid !== 'string' || !RUNE_BY_ID.has(rid)) return Object.freeze({ ok: false, status: 'invalid', reason: 'unknown_rune' });
  }
  if (new Set(obj.runeIds).size !== obj.runeIds.length) return Object.freeze({ ok: false, status: 'invalid', reason: 'duplicate_rune' });
  if (obj.runeIds.length > obj.sockets) return Object.freeze({ ok: false, status: 'invalid', reason: 'more_runes_than_sockets' });

  const seqEq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  for (const w of RUNE_WORDS) {
    if (seqEq(obj.runeIds, w.sequence)) {
      if (obj.sockets !== w.sockets) return Object.freeze({ ok: true, status: 'socket_mismatch', wordId: w.id, requiredSockets: w.sockets });
      if (!w.gearTypes.includes(obj.gearType)) return Object.freeze({ ok: true, status: 'gear_not_allowed', wordId: w.id, allowedGearTypes: w.gearTypes });
      return Object.freeze({ ok: true, status: 'exact', wordId: w.id, effects: computeEffects(obj.runeIds, w) });
    }
  }
  // 순서 틀림: 같은 집합
  for (const w of RUNE_WORDS) {
    if (obj.runeIds.length === w.sequence.length && obj.runeIds.every((r) => w.sequence.includes(r))) {
      return Object.freeze({ ok: true, status: 'wrong_order', wordId: w.id });
    }
  }
  // 부분 일치: 어떤 룬워드의 진접두사
  let best = null;
  for (const w of RUNE_WORDS) {
    if (obj.runeIds.length > 0 && obj.runeIds.length < w.sequence.length &&
        obj.runeIds.every((r, i) => w.sequence[i] === r)) {
      if (!best || w.sequence.length < best.sequence.length) best = w;
    }
  }
  if (best) {
    return Object.freeze({
      ok: true, status: 'partial', wordId: best.id,
      matched: obj.runeIds.length, remaining: best.sequence.length - obj.runeIds.length,
      nextRuneId: best.sequence[obj.runeIds.length],
    });
  }
  return Object.freeze({ ok: true, status: 'no_match', effects: computeEffects(obj.runeIds, null) });
}

// 룬 개별 효과 + 룬워드 보너스, 스탯 상한에서 절단
function computeEffects(runeIds, word) {
  const totals = {};
  const add = (stat, value, cap) => {
    const limit = Math.min(cap, STAT_CAPS[stat]);
    totals[stat] = Math.min(limit, (totals[stat] ?? 0) + value);
  };
  for (const rid of runeIds) { const e = RUNE_BY_ID.get(rid).effect; add(e.stat, e.value, STAT_CAPS[e.stat]); }
  if (word) for (const b of word.bonuses) add(b.stat, b.value, b.cap + (totals[b.stat] ?? 0) > STAT_CAPS[b.stat] ? STAT_CAPS[b.stat] : (totals[b.stat] ?? 0) + b.cap);
  return Object.freeze(totals);
}
export function computeRuneEffects(runeIds, wordId) {
  const s = snapshot({ runeIds, wordId: wordId ?? null }, 0);
  if (!s.ok) return fail(s.reason);
  const { runeIds: ids, wordId: wid } = s.value;
  if (!Array.isArray(ids) || ids.some((r) => typeof r !== 'string' || !RUNE_BY_ID.has(r))) return fail('unknown_rune');
  if (new Set(ids).size !== ids.length) return fail('duplicate_rune');
  const word = wid === null ? null : getRuneWord(wid);
  if (wid !== null && !word) return fail('unknown_word');
  return Object.freeze({ ok: true, effects: computeEffects(ids, word) });
}

// ---------- 장착/해제 plan (멱등 영수증) ----------
// state: { inventory:{runeId:count}, gear:{gearId,gearType,sockets,socketed:[runeId]|null}, ledger:[receipt] }
// receipt: { receiptId, origin:'mmm8', action:'socket'|'unsocket', gearId, runeIds:[...] }
// 외부 receiptId(접두사 불일치)·외부 origin 영수증은 거부. 장부 1000 상한·안전정수 선검사.
function validateState(state) {
  if (typeof state !== 'object' || state === null || Array.isArray(state)) return 'state_not_object';
  const kerr = exactKeys(state, ['inventory', 'gear', 'ledger'], ['inventory', 'gear', 'ledger']);
  if (kerr) return kerr;
  const inv = state.inventory;
  if (typeof inv !== 'object' || inv === null || Array.isArray(inv)) return 'inventory_not_object';
  for (const [rid, count] of Object.entries(inv)) {
    if (!RUNE_BY_ID.has(rid)) return 'inventory_unknown_rune';
    if (!isSafeInt(count) || count < 0) return 'inventory_bad_count';
  }
  const gear = state.gear;
  if (typeof gear !== 'object' || gear === null || Array.isArray(gear)) return 'gear_not_object';
  const gerr = exactKeys(gear, ['gearId', 'gearType', 'sockets', 'socketed'], ['gearId', 'gearType', 'sockets', 'socketed']);
  if (gerr) return gerr;
  if (typeof gear.gearId !== 'string' || !ID_RE.test(gear.gearId)) return 'bad_gear_id';
  if (!GEAR_TYPES.includes(gear.gearType)) return 'bad_gear_type';
  if (!isSafeInt(gear.sockets) || gear.sockets < 0 || gear.sockets > 8) return 'bad_sockets';
  if (gear.socketed !== null) {
    if (!Array.isArray(gear.socketed) || gear.socketed.length > gear.sockets) return 'bad_socketed';
    for (const rid of gear.socketed) if (typeof rid !== 'string' || !RUNE_BY_ID.has(rid)) return 'socketed_unknown_rune';
    if (new Set(gear.socketed).size !== gear.socketed.length) return 'socketed_duplicate';
  }
  if (!Array.isArray(state.ledger)) return 'ledger_not_array';
  if (state.ledger.length > LEDGER_LIMIT) return 'ledger_over_limit';
  const seen = new Set();
  for (const r of state.ledger) {
    if (typeof r !== 'object' || r === null || Array.isArray(r)) return 'receipt_not_object';
    const rerr = exactKeys(r, ['receiptId', 'origin', 'action', 'gearId', 'runeIds'], ['receiptId', 'origin', 'action', 'gearId', 'runeIds']);
    if (rerr) return rerr;
    if (r.origin !== 'mmm8') return 'external_receipt';
    if (typeof r.receiptId !== 'string' || !RECEIPT_RE.test(r.receiptId)) return 'external_receipt_id';
    if (seen.has(r.receiptId)) return 'ledger_duplicate_receipt';
    seen.add(r.receiptId);
    if (r.action !== 'socket' && r.action !== 'unsocket') return 'receipt_bad_action';
    if (typeof r.gearId !== 'string' || !ID_RE.test(r.gearId)) return 'receipt_bad_gear';
    if (!Array.isArray(r.runeIds) || r.runeIds.some((x) => typeof x !== 'string' || !RUNE_BY_ID.has(x))) return 'receipt_bad_runes';
    if (new Set(r.runeIds).size !== r.runeIds.length) return 'receipt_duplicate_rune';
  }
  return null;
}

function planAction(input, action) {
  const s = snapshot(input, 0);
  if (!s.ok) return fail(s.reason);
  const obj = s.value;
  if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) return fail('not_object');
  const allowed = action === 'socket' ? ['receiptId', 'state', 'runeIds'] : ['receiptId', 'state'];
  const kerr = exactKeys(obj, allowed, allowed);
  if (kerr) return fail(kerr);
  if (typeof obj.receiptId !== 'string' || !RECEIPT_RE.test(obj.receiptId)) return fail('external_receipt_id');
  const serr = validateState(obj.state);
  if (serr) return fail(serr);
  const { inventory, gear, ledger } = obj.state;

  let runeIds;
  if (action === 'socket') {
    if (!Array.isArray(obj.runeIds) || obj.runeIds.length === 0 || obj.runeIds.length > 8) return fail('bad_rune_ids');
    for (const rid of obj.runeIds) if (typeof rid !== 'string' || !RUNE_BY_ID.has(rid)) return fail('unknown_rune');
    if (new Set(obj.runeIds).size !== obj.runeIds.length) return fail('duplicate_rune');
    runeIds = [...obj.runeIds];
  } else {
    runeIds = gear.socketed === null ? [] : [...gear.socketed];
  }

  // 멱등: 같은 receiptId + 같은 내용이면 변경 없이 기존 영수증 반환
  const existing = ledger.find((r) => r.receiptId === obj.receiptId);
  if (existing) {
    const same = existing.action === action && existing.gearId === gear.gearId &&
      existing.runeIds.length === runeIds.length && existing.runeIds.every((r, i) => r === runeIds[i]);
    if (!same) return fail('receipt_id_conflict');
    return Object.freeze({ ok: true, idempotent: true, receipt: Object.freeze({ ...existing, runeIds: Object.freeze([...existing.runeIds]) }), state: freezeState(obj.state) });
  }
  if (ledger.length >= LEDGER_LIMIT) return fail('ledger_full');

  const nextInventory = { ...inventory };
  let nextSocketed;
  let evaluation = null;
  if (action === 'socket') {
    if (gear.socketed !== null && gear.socketed.length > 0) return fail('already_socketed');
    if (runeIds.length > gear.sockets) return fail('more_runes_than_sockets');
    for (const rid of runeIds) {
      const have = nextInventory[rid] ?? 0;
      if (!isSafeInt(have) || have < 1) return fail('insufficient_rune:' + rid);
    }
    evaluation = evaluateCombination({ gearType: gear.gearType, sockets: gear.sockets, runeIds });
    if (!evaluation.ok) return fail(evaluation.reason);
    if (evaluation.status === 'gear_not_allowed') return fail('gear_not_allowed');
    if (evaluation.status === 'socket_mismatch') return fail('socket_mismatch');
    for (const rid of runeIds) nextInventory[rid] = (nextInventory[rid] ?? 0) - 1;
    nextSocketed = [...runeIds];
  } else {
    if (gear.socketed === null || gear.socketed.length === 0) return fail('nothing_socketed');
    // 반환 후 안전정수 상한 선검사
    for (const rid of runeIds) {
      const have = nextInventory[rid] ?? 0;
      if (!isSafeInt(have) || have + 1 > Number.MAX_SAFE_INTEGER) return fail('inventory_overflow');
    }
    for (const rid of runeIds) nextInventory[rid] = (nextInventory[rid] ?? 0) + 1;
    nextSocketed = null;
  }

  const receipt = Object.freeze({
    receiptId: obj.receiptId, origin: 'mmm8', action, gearId: gear.gearId,
    runeIds: Object.freeze([...runeIds]),
  });
  const nextState = freezeState({
    inventory: nextInventory,
    gear: { gearId: gear.gearId, gearType: gear.gearType, sockets: gear.sockets, socketed: nextSocketed },
    ledger: [...ledger, receipt],
  });
  return Object.freeze({ ok: true, idempotent: false, receipt, evaluation, state: nextState });
}

function freezeState(state) {
  return Object.freeze({
    inventory: Object.freeze({ ...state.inventory }),
    gear: Object.freeze({
      gearId: state.gear.gearId, gearType: state.gear.gearType, sockets: state.gear.sockets,
      socketed: state.gear.socketed === null ? null : Object.freeze([...state.gear.socketed]),
    }),
    ledger: Object.freeze(state.ledger.map((r) => Object.freeze({ ...r, runeIds: Object.freeze([...r.runeIds]) }))),
  });
}

export function planSocketRunes(input) { return planAction(input, 'socket'); }
export function planUnsocketRunes(input) { return planAction(input, 'unsocket'); }
export function planRuneWordAction(input) {
  const s = snapshot(input, 0);
  if (!s.ok) return fail(s.reason);
  const obj = s.value;
  if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) return fail('not_object');
  if (obj.action !== 'socket' && obj.action !== 'unsocket') return fail('bad_action');
  const { action, ...rest } = obj;
  return planAction(rest, action);
}

// 상태 검증 공개 API
export function validateRuneState(input) {
  const s = snapshot(input, 0);
  if (!s.ok) return fail(s.reason);
  const err = validateState(s.value);
  return err ? fail(err) : Object.freeze({ ok: true });
}
