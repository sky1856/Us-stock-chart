// 잿빛 길드 — 순서형 룬워드 소켓 (I 모듈, 뮤즈)
// 순수 함수만. DOM·Math.random 금지. RNG는 함수 rng() 또는 {next()} 양쪽 호환.
// 규칙: 소켓 수(2~4)·슬롯 순서·장비 부위가 모두 정확히 일치할 때만 활성화.
//       매직/유니크 등 비일반 장비 삽입 차단, 초기화 시 룬 회수·스탯 원복.
// 닷 ACK 반영: 출처 태그(source)로 기존 룬/오브·장비 슬롯과의 중복 적용 차단,
//       삽입 실패 시 룬 무차감, 초기화 재요청 시 이중 반환 없음(처리 ID 멱등 원장).
//       삽입·초기화는 인벤토리+장비+원장을 한 state로 원자 처리한다.
// 실패 경로는 입력 state를 변경하지 않고 원본 참조를 그대로 반환한다.
// 수치는 테스트 가설이며 닷 밸런스 기준표 확정 시 조정한다.

export const SOURCE = 'rune_word_sockets';
export const MIN_SOCKETS = 2;
export const MAX_SOCKETS = 4;
export const EQUIP_PARTS = Object.freeze(['weapon', 'armor', 'shield', 'helm']);
const PART_ALIASES = Object.freeze({
  weapon: 'weapon', armor: 'armor', shield: 'shield', helm: 'helm', helmet: 'helm',
  '무기': 'weapon', '갑옷': 'armor', '방패': 'shield', '투구': 'helm',
});
// 룬워드는 일반(normal)·상급(superior) 장비에만. 매직/레어/유니크/세트 등은 차단.
export const SOCKETABLE_RARITIES = Object.freeze(['normal', 'superior']);
const RATE_STATS = new Set(['critChance', 'critMult', 'lifeLeechPct', 'attackSpeedPct', 'moveSpeedPct', 'blockChance']);

// ── 룬 16종 ───────────────────────────────────────────────────
const R = (id, name) => Object.freeze({ id, name });
export const RUNES = Object.freeze([
  R('ember', '잿불'), R('frost', '서리'), R('storm', '폭풍'), R('stone', '바위'),
  R('venom', '맹독'), R('spirit', '영혼'), R('blood', '피'), R('shadow', '그림자'),
  R('light', '빛'), R('iron', '철'), R('tide', '조수'), R('thorn', '가시'),
  R('ash', '재'), R('gold', '황금'), R('moon', '달'), R('sun', '태양'),
]);
export const RUNE_BY_ID = Object.freeze(Object.fromEntries(RUNES.map(r => [r.id, r])));

// ── 룬워드 14종 ───────────────────────────────────────────────
// stats: [최소, 최대] 가변 범위. roll(0~1)과 레벨로 산출한다.
// aura/skill은 룬워드별 고유. power는 레벨 스케일 대상.
const W = (id, name, part, runes, stats, aura, skill) => Object.freeze({
  id, name, part, runes: Object.freeze(runes.slice()), sockets: runes.length,
  stats: Object.freeze(Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, Object.freeze(v.slice())]))),
  aura: Object.freeze({ ...aura }), skill: Object.freeze({ ...skill }),
});
export const RUNE_WORDS = Object.freeze([
  W('emberbrand', '잿불인장', 'weapon', ['ember', 'iron'],
    { atk: [8, 14], critChance: [0.02, 0.04] },
    { id: 'aura_ember', name: '잿불 오라', radius: 3, power: 4 },
    { id: 'skill_ember_slash', name: '잿불 베기', cooldownSec: 6, power: 18 }),
  W('tideguard', '조수방벽', 'shield', ['frost', 'tide'],
    { def: [6, 10], resCold: [10, 18], blockChance: [0.03, 0.05] },
    { id: 'aura_tide', name: '조수 오라', radius: 3, power: 3 },
    { id: 'skill_tide_wall', name: '조수 장벽', cooldownSec: 14, power: 12 }),
  W('thornplate', '가시판금', 'armor', ['stone', 'thorn'],
    { def: [10, 16], hp: [24, 40], thorns: [4, 8] },
    { id: 'aura_thorn', name: '가시 오라', radius: 2, power: 3 },
    { id: 'skill_thorn_burst', name: '가시 폭발', cooldownSec: 12, power: 14 }),
  W('dawnhelm', '새벽투구', 'helm', ['light', 'spirit'],
    { mp: [16, 28], resLight: [8, 14], critChance: [0.01, 0.03] },
    { id: 'aura_dawn', name: '새벽 오라', radius: 4, power: 3 },
    { id: 'skill_dawn_blessing', name: '새벽 축복', cooldownSec: 20, power: 10 }),
  W('stormforge', '폭풍대장간', 'weapon', ['ember', 'storm', 'iron'],
    { atk: [16, 26], attackSpeedPct: [0.08, 0.14], critMult: [0.15, 0.3] },
    { id: 'aura_storm', name: '폭풍 오라', radius: 4, power: 7 },
    { id: 'skill_storm_strike', name: '폭풍 일격', cooldownSec: 9, power: 34 }),
  W('bloodshade', '피그림자', 'weapon', ['shadow', 'venom', 'blood'],
    { atk: [14, 22], lifeLeechPct: [0.02, 0.04], critChance: [0.03, 0.06] },
    { id: 'aura_bloodshade', name: '피그림자 오라', radius: 3, power: 6 },
    { id: 'skill_shadow_fang', name: '그림자 송곳니', cooldownSec: 8, power: 30 }),
  W('glaciermail', '빙하사슬', 'armor', ['frost', 'stone', 'tide'],
    { def: [18, 28], hp: [40, 64], resCold: [16, 26] },
    { id: 'aura_glacier', name: '빙하 오라', radius: 4, power: 5 },
    { id: 'skill_glacier_shell', name: '빙하 껍질', cooldownSec: 18, power: 22 }),
  W('sunspire', '태양첨탑', 'helm', ['sun', 'light', 'spirit'],
    { mp: [30, 48], atk: [5, 9], resLight: [14, 22] },
    { id: 'aura_sun', name: '태양 오라', radius: 5, power: 6 },
    { id: 'skill_sun_ray', name: '태양 광선', cooldownSec: 11, power: 28 }),
  W('gildedbulwark', '금박보루', 'shield', ['iron', 'stone', 'thorn', 'gold'],
    { def: [24, 38], hp: [56, 88], blockChance: [0.05, 0.09], goldFindPct: [12, 24] },
    { id: 'aura_gilded', name: '금박 오라', radius: 4, power: 8 },
    { id: 'skill_bulwark_stance', name: '보루 태세', cooldownSec: 22, power: 30 }),
  W('ashenstorm', '잿빛폭풍', 'weapon', ['storm', 'ember', 'ash', 'blood'],
    { atk: [28, 44], critChance: [0.04, 0.08], critMult: [0.25, 0.45], lifeLeechPct: [0.02, 0.05] },
    { id: 'aura_ashen', name: '잿빛 오라', radius: 5, power: 11 },
    { id: 'skill_ashen_tempest', name: '잿빛 폭풍', cooldownSec: 16, power: 58 }),
  W('moonveil', '달의장막', 'helm', ['moon', 'shadow', 'spirit', 'light'],
    { mp: [44, 70], critChance: [0.03, 0.06], moveSpeedPct: [0.05, 0.1], resShadow: [16, 28] },
    { id: 'aura_moon', name: '달빛 오라', radius: 5, power: 9 },
    { id: 'skill_moon_veil', name: '달의 장막', cooldownSec: 24, power: 36 }),
  W('abyssalmail', '심연사슬', 'armor', ['tide', 'frost', 'venom', 'stone'],
    { def: [30, 46], hp: [72, 112], resCold: [18, 30], resPoison: [18, 30] },
    { id: 'aura_abyss', name: '심연 오라', radius: 5, power: 10 },
    { id: 'skill_abyss_pull', name: '심연 끌어당김', cooldownSec: 20, power: 40 }),
  W('kingsplate', '왕의판금', 'armor', ['gold', 'sun', 'iron'],
    { def: [20, 30], hp: [48, 72], goldFindPct: [16, 30] },
    { id: 'aura_king', name: '왕의 오라', radius: 4, power: 7 },
    { id: 'skill_king_decree', name: '왕의 칙령', cooldownSec: 26, power: 24 }),
  W('briarwall', '찔레장벽', 'shield', ['thorn', 'blood', 'iron'],
    { def: [16, 24], thorns: [10, 18], lifeLeechPct: [0.01, 0.03] },
    { id: 'aura_briar', name: '찔레 오라', radius: 3, power: 6 },
    { id: 'skill_briar_wall', name: '찔레 장벽', cooldownSec: 15, power: 26 }),
]);
export const RUNE_WORD_BY_ID = Object.freeze(Object.fromEntries(RUNE_WORDS.map(w => [w.id, w])));

// ── 입력 검증 유틸 ────────────────────────────────────────────
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const isPlainObject = v => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
};
const isFiniteNum = v => typeof v === 'number' && Number.isFinite(v);
const isNonNegInt = v => Number.isInteger(v) && v >= 0;
const isId = v => typeof v === 'string' && v.length > 0 && v.length <= 128 && !DANGEROUS_KEYS.has(v);

// 오염 키·순환·NaN/Infinity·함수 등 비정상 입력을 무예외로 거부하기 위한 심층 검사.
function isCleanData(v, seen = new Set(), depth = 0) {
  if (depth > 32) return false;
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return true;
  if (typeof v === 'number') return Number.isFinite(v);
  if (Array.isArray(v)) {
    if (seen.has(v)) return false;
    seen.add(v);
    const ok = v.every(x => isCleanData(x, seen, depth + 1));
    seen.delete(v);
    return ok;
  }
  if (isPlainObject(v)) {
    if (seen.has(v)) return false;
    seen.add(v);
    for (const k of Object.keys(v)) {
      if (DANGEROUS_KEYS.has(k) || !isCleanData(v[k], seen, depth + 1)) { seen.delete(v); return false; }
    }
    seen.delete(v);
    return true;
  }
  return false;
}
function deepClone(v) {
  if (Array.isArray(v)) return v.map(deepClone);
  if (isPlainObject(v)) {
    const o = {};
    for (const k of Object.keys(v)) o[k] = deepClone(v[k]);
    return o;
  }
  return v;
}
export function normalizePart(part) {
  return typeof part === 'string' && Object.prototype.hasOwnProperty.call(PART_ALIASES, part)
    ? PART_ALIASES[part] : null;
}
// RNG: 함수 또는 {next()}. 비정상(범위 밖·NaN·예외·형식 오류)은 null 반환 → 호출측 무변경 거부.
export function drawRoll(rng) {
  let v;
  try {
    if (typeof rng === 'function') v = rng();
    else if (rng && typeof rng.next === 'function') v = rng.next();
    else return null;
  } catch { return null; }
  return isFiniteNum(v) && v >= 0 && v < 1 ? v : null;
}
const round6 = v => Math.round(v * 1e6) / 1e6; // 스탯 전용. 은화 잔액에는 절대 쓰지 않는다.

// 은화 표시 전용 헬퍼. 실제 잔액(inventory.silver)은 이 값으로 대체하지 않는다.
export function formatSilverDisplay(silver) {
  return isFiniteNum(silver) ? silver.toFixed(2) : null;
}
// 소수 정확 차감(#125 보존 규칙): 두 수의 십진 표기를 BigInt로 맞춰 빼므로
// 잔액의 소수 자릿수가 그대로 남는다. 예: 287.2089609 - 12.5 = 274.7089609.
function parseDecimal(v) {
  const m = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(v));
  if (!m) return null;
  let digits = (m[2] + (m[3] || '')).replace(/^0+(?=\d)/, '');
  let scale = (m[3] || '').length - (m[4] ? Number(m[4]) : 0);
  if (scale < 0) { digits += '0'.repeat(-scale); scale = 0; }
  const n = BigInt(digits);
  return { value: m[1] === '-' ? -n : n, scale };
}
function subtractSilver(balance, cost) {
  if (cost === 0) return balance; // 무료 작업은 잔액을 그대로 둔다.
  const a = parseDecimal(balance); const b = parseDecimal(cost);
  if (!a || !b) return balance - cost;
  const scale = Math.max(a.scale, b.scale);
  const diff = a.value * 10n ** BigInt(scale - a.scale)
    - b.value * 10n ** BigInt(scale - b.scale);
  const neg = diff < 0n;
  let digits = (neg ? -diff : diff).toString().padStart(scale + 1, '0');
  if (scale > 0) digits = `${digits.slice(0, -scale)}.${digits.slice(-scale)}`;
  return Number(`${neg ? '-' : ''}${digits}`);
}

// ── 장비 정규화/검사 ──────────────────────────────────────────
// 장비: {id, part|slot, rarity, socketCount|sockets, socketed?:[runeId...],
//        baseStats?:{stat:수치}, mods?:[{source,stat,value}], runeWord?:{id,roll,source,txId}}
function equipPart(eq) { return normalizePart(eq && (eq.part ?? eq.slot)); }
function socketCountOf(eq) {
  const n = eq.socketCount ?? eq.sockets;
  return isNonNegInt(n) ? n : null;
}
function socketedOf(eq) {
  if (eq.socketed === undefined) return [];
  if (!Array.isArray(eq.socketed)) return null;
  // 빈 슬롯(null/'')은 미삽입으로 본다. 중간 빈 슬롯은 순서 판정에서 불일치 처리.
  return eq.socketed.slice();
}
function filledRunes(socketed) { return socketed.filter(r => r !== null && r !== undefined && r !== ''); }
function hasSourceTag(eq) {
  if (eq.runeWord && eq.runeWord.source === SOURCE) return true;
  return Array.isArray(eq.mods) && eq.mods.some(m => m && m.source === SOURCE);
}
function validateEquipmentShape(eq) {
  if (!isPlainObject(eq)) return 'invalid_equipment';
  if (!equipPart(eq)) return 'invalid_part';
  if (typeof eq.rarity !== 'string') return 'invalid_rarity';
  const sc = socketCountOf(eq);
  if (sc === null) return 'invalid_socket_count';
  if (socketedOf(eq) === null) return 'invalid_socketed';
  if (eq.baseStats !== undefined && !isPlainObject(eq.baseStats)) return 'invalid_base_stats';
  if (eq.baseStats && !Object.values(eq.baseStats).every(isFiniteNum)) return 'invalid_base_stats';
  if (eq.mods !== undefined && !Array.isArray(eq.mods)) return 'invalid_mods';
  if (Array.isArray(eq.mods)) {
    for (const m of eq.mods) {
      if (!isPlainObject(m) || typeof m.stat !== 'string' || !isFiniteNum(m.value)) return 'invalid_mods';
    }
  }
  if (!isCleanData(eq)) return 'invalid_equipment';
  return null;
}

// 순서·부위·소켓 수로 룬워드 후보를 찾고, 실패 사유를 구분한다.
function matchRuneword(part, socketCount, runeIds) {
  const exact = RUNE_WORDS.find(w => w.part === part && w.sockets === socketCount
    && w.runes.every((r, i) => r === runeIds[i]));
  if (exact) return { word: exact };
  // 같은 순서의 룬워드가 다른 부위에만 있으면 부위 불일치.
  const sameSeq = RUNE_WORDS.find(w => w.sockets === runeIds.length
    && w.runes.every((r, i) => r === runeIds[i]));
  if (sameSeq) return { reason: 'part_mismatch', word: sameSeq };
  // 같은 부위·같은 룬 구성인데 순서만 다르면 순서 불일치.
  const sorted = runeIds.slice().sort().join(',');
  const perm = RUNE_WORDS.find(w => w.part === part && w.sockets === socketCount
    && w.runes.slice().sort().join(',') === sorted);
  if (perm) return { reason: 'order_mismatch', word: perm };
  return { reason: 'no_runeword_match' };
}

// 삽입 가능 여부만 검사(상태 변경 없음). runeIds는 슬롯 순서대로의 전체 시퀀스.
export function validateInsertion(equipment, runeIds) {
  const shapeErr = validateEquipmentShape(equipment);
  if (shapeErr) return { ok: false, reason: shapeErr };
  if (!Array.isArray(runeIds) || !runeIds.every(isId)) return { ok: false, reason: 'invalid_runes' };
  for (const id of runeIds) if (!RUNE_BY_ID[id]) return { ok: false, reason: 'unknown_rune', runeId: id };
  if (!SOCKETABLE_RARITIES.includes(equipment.rarity)) {
    return { ok: false, reason: 'rarity_blocked', rarity: equipment.rarity };
  }
  const sc = socketCountOf(equipment);
  if (sc < MIN_SOCKETS || sc > MAX_SOCKETS) return { ok: false, reason: 'socket_count_out_of_range', socketCount: sc };
  if (runeIds.length > sc) return { ok: false, reason: 'socket_overflow', socketCount: sc };
  if (runeIds.length < sc) return { ok: false, reason: 'incomplete_sockets', socketCount: sc };
  const socketed = socketedOf(equipment);
  if (filledRunes(socketed).length > 0) return { ok: false, reason: 'already_socketed' };
  if (hasSourceTag(equipment)) return { ok: false, reason: 'duplicate_source' };
  const m = matchRuneword(equipPart(equipment), sc, runeIds);
  if (!m.word || m.reason) return { ok: false, reason: m.reason, runewordId: m.word ? m.word.id : null };
  return { ok: true, runeword: m.word, part: equipPart(equipment), socketCount: sc };
}

// 장비에 박힌 룬으로 활성 룬워드 판정. 조건 하나라도 어긋나면 비활성 + 사유.
export function evaluateRuneword(equipment) {
  const shapeErr = validateEquipmentShape(equipment);
  if (shapeErr) return { active: false, reason: shapeErr, runeword: null };
  const socketed = socketedOf(equipment);
  const filled = filledRunes(socketed);
  if (filled.length === 0) return { active: false, reason: 'empty_sockets', runeword: null };
  if (!filled.every(isId) || filled.some(id => !RUNE_BY_ID[id])) {
    return { active: false, reason: 'unknown_rune', runeword: null };
  }
  if (!SOCKETABLE_RARITIES.includes(equipment.rarity)) {
    return { active: false, reason: 'rarity_blocked', runeword: null };
  }
  const sc = socketCountOf(equipment);
  if (sc < MIN_SOCKETS || sc > MAX_SOCKETS || filled.length > sc) {
    return { active: false, reason: 'socket_overflow', runeword: null };
  }
  if (socketed.length !== filled.length || filled.length < sc) {
    return { active: false, reason: 'incomplete_sockets', runeword: null };
  }
  const m = matchRuneword(equipPart(equipment), sc, filled);
  if (!m.word || m.reason) return { active: false, reason: m.reason, runeword: null };
  return { active: true, reason: null, runeword: m.word, part: equipPart(equipment), socketCount: sc };
}

// ── 가변 스탯 산출(순수 함수) ─────────────────────────────────
// roll: 0~1 (미지정 시 중간값 0.5). level: 1~50 스케일(비율 스탯은 스케일 제외).
export function computeRunewordBonuses(runewordOrId, options = {}) {
  const word = typeof runewordOrId === 'string' ? RUNE_WORD_BY_ID[runewordOrId] : runewordOrId;
  if (!word || !RUNE_WORD_BY_ID[word.id] || word !== RUNE_WORD_BY_ID[word.id]) {
    return { ok: false, reason: 'unknown_runeword' };
  }
  if (!isPlainObject(options)) return { ok: false, reason: 'invalid_options' };
  const roll = options.roll === undefined ? 0.5 : options.roll;
  if (!isFiniteNum(roll) || roll < 0 || roll >= 1) return { ok: false, reason: 'invalid_roll' };
  const level = options.level === undefined ? 1 : options.level;
  if (!Number.isInteger(level) || level < 1 || level > 50) return { ok: false, reason: 'invalid_level' };
  if (!isCleanData(options)) return { ok: false, reason: 'invalid_options' };
  const scale = 1 + (level - 1) * 0.02;
  const stats = {};
  for (const [stat, [lo, hi]] of Object.entries(word.stats)) {
    const base = lo + (hi - lo) * roll;
    stats[stat] = round6(RATE_STATS.has(stat) ? base : base * scale);
  }
  return {
    ok: true, runewordId: word.id, source: SOURCE, roll, level, stats,
    aura: { ...word.aura, power: round6(word.aura.power * scale), source: SOURCE },
    skill: { ...word.skill, power: round6(word.skill.power * scale), source: SOURCE },
  };
}

// 장비 최종 스탯 = baseStats + 타 출처 mods + 활성 룬워드 보너스.
// externalMods에 본 모듈 출처(SOURCE)가 섞이면 중복 적용으로 보고 거부한다.
// 장비 mods 안의 SOURCE 항목도 룬워드 보너스와 중복이므로 합산하지 않고 거부한다.
export function computeEquipmentStats(equipment, externalMods = [], options = {}) {
  const shapeErr = validateEquipmentShape(equipment);
  if (shapeErr) return { ok: false, reason: shapeErr };
  if (!Array.isArray(externalMods) || !isCleanData(externalMods)) return { ok: false, reason: 'invalid_mods' };
  const seenSourceIds = new Set();
  for (const m of externalMods) {
    if (!isPlainObject(m) || typeof m.stat !== 'string' || !isFiniteNum(m.value)) {
      return { ok: false, reason: 'invalid_mods' };
    }
    if (m.source === SOURCE) return { ok: false, reason: 'duplicate_source' };
    const key = `${m.source ?? ''}:${m.id ?? m.stat}`;
    if (m.source && seenSourceIds.has(key)) return { ok: false, reason: 'duplicate_source' };
    seenSourceIds.add(key);
  }
  const ownMods = Array.isArray(equipment.mods) ? equipment.mods : [];
  if (ownMods.some(m => m.source === SOURCE)) return { ok: false, reason: 'duplicate_source' };

  const stats = {};
  const add = (stat, value) => { stats[stat] = round6((stats[stat] ?? 0) + value); };
  for (const [stat, value] of Object.entries(equipment.baseStats ?? {})) add(stat, value);
  for (const m of ownMods) add(m.stat, m.value);
  for (const m of externalMods) add(m.stat, m.value);

  const ev = evaluateRuneword(equipment);
  let bonuses = null;
  if (ev.active) {
    const storedRoll = equipment.runeWord && equipment.runeWord.source === SOURCE
      ? equipment.runeWord.roll : undefined;
    bonuses = computeRunewordBonuses(ev.runeword.id, {
      roll: options.roll ?? storedRoll ?? 0.5,
      level: options.level ?? 1,
    });
    if (!bonuses.ok) return bonuses;
    for (const [stat, value] of Object.entries(bonuses.stats)) add(stat, value);
  }
  return {
    ok: true, stats, active: ev.active, reason: ev.reason,
    runewordId: ev.active ? ev.runeword.id : null,
    aura: bonuses ? bonuses.aura : null, skill: bonuses ? bonuses.skill : null,
  };
}

// ── 원자 state: 인벤토리 + 장비 + 원장 ───────────────────────
// state = { inventory:{runes:{runeId:개수}, silver},
//           equipment:{equipId:장비} | [장비...],
//           ledger:{processed:{txId:{type,fingerprint,...}}, entries:[...]} }
export function createState(init = {}) {
  if (!isPlainObject(init) || !isCleanData(init)) return { ok: false, reason: 'invalid_state' };
  const inv = init.inventory ?? {};
  if (!isPlainObject(inv)) return { ok: false, reason: 'invalid_inventory' };
  const runes = inv.runes ?? {};
  if (!isPlainObject(runes) || !Object.entries(runes).every(([k, v]) => RUNE_BY_ID[k] && isNonNegInt(v))) {
    return { ok: false, reason: 'invalid_inventory' };
  }
  const silver = inv.silver ?? init.silver ?? 0;
  if (!isFiniteNum(silver) || silver < 0) return { ok: false, reason: 'invalid_silver' };
  let equipment = init.equipment ?? {};
  if (Array.isArray(equipment)) {
    const map = {};
    for (const eq of equipment) {
      if (!isPlainObject(eq) || !isId(eq.id) || map[eq.id]) return { ok: false, reason: 'invalid_equipment' };
      map[eq.id] = deepClone(eq);
    }
    equipment = map;
  } else if (isPlainObject(equipment)) {
    equipment = deepClone(equipment);
  } else return { ok: false, reason: 'invalid_equipment' };
  for (const eq of Object.values(equipment)) {
    const err = validateEquipmentShape(eq);
    if (err) return { ok: false, reason: err };
  }
  const ledger = init.ledger ?? { processed: {}, entries: [] };
  if (!isPlainObject(ledger) || !isPlainObject(ledger.processed) || !Array.isArray(ledger.entries)) {
    return { ok: false, reason: 'invalid_ledger' };
  }
  return {
    ok: true,
    state: {
      inventory: { runes: { ...runes }, silver },
      equipment,
      ledger: deepClone(ledger),
    },
  };
}

function validateState(state) {
  if (!isPlainObject(state)) return 'invalid_state';
  const inv = state.inventory;
  if (!isPlainObject(inv) || !isPlainObject(inv.runes)) return 'invalid_inventory';
  if (!Object.entries(inv.runes).every(([k, v]) => RUNE_BY_ID[k] && isNonNegInt(v))) return 'invalid_inventory';
  if (!isFiniteNum(inv.silver) || inv.silver < 0) return 'invalid_silver';
  if (!isPlainObject(state.equipment) && !Array.isArray(state.equipment)) return 'invalid_equipment';
  if (!isPlainObject(state.ledger) || !isPlainObject(state.ledger.processed)
    || !Array.isArray(state.ledger.entries)) return 'invalid_ledger';
  if (!isCleanData(state)) return 'invalid_state';
  return null;
}
function findEquipment(state, equipId) {
  if (Array.isArray(state.equipment)) return state.equipment.find(e => e && e.id === equipId) ?? null;
  return Object.prototype.hasOwnProperty.call(state.equipment, equipId)
    ? state.equipment[equipId] : null;
}
function fingerprint(payload) {
  return JSON.stringify(payload, Object.keys(payload).sort());
}
// 처리 ID 멱등 검사: 같은 ID+같은 내용이면 재실행 없이 성공으로, 다른 내용이면 충돌 거부.
function checkLedger(state, txId, fp) {
  const prev = state.ledger.processed[txId];
  if (!prev) return null;
  if (prev.fingerprint === fp) return { idempotent: true, prev };
  return { conflict: true };
}
function validFee(fee) { return fee === undefined || (isFiniteNum(fee) && fee >= 0); }

// 룬 삽입(원자): 검증 전부 통과 후에만 룬 차감+장비 기록+원장 기록을 한 번에 적용.
// 실패 시 원본 state 참조 그대로 반환(룬 무차감). rng 미지정 시 roll=0.5.
export function insertRunes(state, request = {}) {
  const fail = reason => ({ ok: false, reason, state });
  if (!isPlainObject(request)) return fail('invalid_request');
  const { txId, equipId, runeIds, rng } = request;
  const feeSilver = request.feeSilver ?? 0;
  if (!isId(txId) || !isId(equipId)) return fail('invalid_request');
  if (!Array.isArray(runeIds) || !runeIds.every(isId)) return fail('invalid_runes');
  if (!validFee(feeSilver)) return fail('invalid_fee');
  if (request.level !== undefined
    && (!Number.isInteger(request.level) || request.level < 1 || request.level > 50)) return fail('invalid_level');
  const stateErr = validateState(state);
  if (stateErr) return fail(stateErr);

  const fp = fingerprint({ type: 'insert', equipId, runeIds, feeSilver });
  const led = checkLedger(state, txId, fp);
  if (led && led.conflict) return fail('tx_conflict');
  if (led && led.idempotent) return { ok: true, idempotent: true, state, txId, runewordId: led.prev.runewordId };

  const equipment = findEquipment(state, equipId);
  if (!equipment) return fail('equipment_not_found');
  const chk = validateInsertion(equipment, runeIds);
  if (!chk.ok) return fail(chk.reason);

  const need = {};
  for (const id of runeIds) need[id] = (need[id] ?? 0) + 1;
  for (const [id, n] of Object.entries(need)) {
    if ((state.inventory.runes[id] ?? 0) < n) return fail('insufficient_runes');
  }
  if (state.inventory.silver < feeSilver) return fail('insufficient_silver');

  let roll = 0.5;
  if (rng !== undefined) {
    roll = drawRoll(rng);
    if (roll === null) return fail('invalid_rng');
  }

  const next = deepClone(state);
  for (const [id, n] of Object.entries(need)) next.inventory.runes[id] -= n;
  next.inventory.silver = subtractSilver(next.inventory.silver, feeSilver); // 무료면 무변경, 유료면 소수 완전 보존
  const eq = findEquipment(next, equipId);
  eq.socketed = runeIds.slice();
  eq.runeWord = { id: chk.runeword.id, roll, source: SOURCE, txId };
  const entry = { txId, type: 'insert', equipId, runeIds: runeIds.slice(), runewordId: chk.runeword.id, roll, feeSilver };
  next.ledger.processed[txId] = { ...entry, fingerprint: fp };
  next.ledger.entries.push(entry);
  const bonuses = computeRunewordBonuses(chk.runeword.id, { roll, level: request.level ?? 1 });
  return { ok: true, idempotent: false, state: next, txId, runewordId: chk.runeword.id, roll, bonuses };
}

// 룬 회수/초기화(원자): 박힌 룬을 인벤토리로 반환하고 출처 태그를 제거해 스탯 원복.
// 같은 txId 재요청은 멱등(두 번 반환 없음). 빈 장비에 새 txId로 요청하면 거부.
export function resetSockets(state, request = {}) {
  const fail = reason => ({ ok: false, reason, state });
  if (!isPlainObject(request)) return fail('invalid_request');
  const { txId, equipId } = request;
  const feeSilver = request.feeSilver ?? 0;
  if (!isId(txId) || !isId(equipId)) return fail('invalid_request');
  if (!validFee(feeSilver)) return fail('invalid_fee');
  const stateErr = validateState(state);
  if (stateErr) return fail(stateErr);

  const fp = fingerprint({ type: 'reset', equipId, feeSilver });
  const led = checkLedger(state, txId, fp);
  if (led && led.conflict) return fail('tx_conflict');
  if (led && led.idempotent) {
    return { ok: true, idempotent: true, state, txId, returnedRunes: led.prev.returnedRunes.slice() };
  }

  const equipment = findEquipment(state, equipId);
  if (!equipment) return fail('equipment_not_found');
  const shapeErr = validateEquipmentShape(equipment);
  if (shapeErr) return fail(shapeErr);
  const returned = filledRunes(socketedOf(equipment));
  if (returned.length === 0) return fail('nothing_to_reset');
  if (returned.some(id => !RUNE_BY_ID[id])) return fail('unknown_rune');
  if (state.inventory.silver < feeSilver) return fail('insufficient_silver');

  const next = deepClone(state);
  for (const id of returned) next.inventory.runes[id] = (next.inventory.runes[id] ?? 0) + 1;
  next.inventory.silver = subtractSilver(next.inventory.silver, feeSilver); // 무료면 무변경, 유료면 소수 완전 보존
  const eq = findEquipment(next, equipId);
  eq.socketed = [];
  delete eq.runeWord;
  if (Array.isArray(eq.mods)) eq.mods = eq.mods.filter(m => m.source !== SOURCE);
  const entry = { txId, type: 'reset', equipId, returnedRunes: returned.slice(), feeSilver };
  next.ledger.processed[txId] = { ...entry, fingerprint: fp };
  next.ledger.entries.push(entry);
  return { ok: true, idempotent: false, state: next, txId, returnedRunes: returned.slice() };
}

// 저장·재로드: 원장(처리 ID)을 포함해 직렬화하므로 재로드 후 재요청도 멱등하다.
export function serializeState(state) {
  const err = validateState(state);
  if (err) return { ok: false, reason: err };
  return { ok: true, json: JSON.stringify(state) };
}
export function deserializeState(json) {
  let parsed = json;
  if (typeof json === 'string') {
    try { parsed = JSON.parse(json); } catch { return { ok: false, reason: 'invalid_json' }; }
  }
  const err = validateState(parsed);
  if (err) return { ok: false, reason: err };
  for (const eq of (Array.isArray(parsed.equipment) ? parsed.equipment : Object.values(parsed.equipment))) {
    const shapeErr = validateEquipmentShape(eq);
    if (shapeErr) return { ok: false, reason: shapeErr };
  }
  return { ok: true, state: deepClone(parsed) };
}
