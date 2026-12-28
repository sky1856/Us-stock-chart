// party_4class_unique_v1.mjs — 순수 로직: 4직업 중복 ZERO 파티 + 성주 내정 + 부대 신설
// 계약 (PR #1 배정 8054314209 §2, 《꺼져가는 등불의 순례》 파티 규칙):
// - 4직업(warrior/mage/rogue/ranger) 중 플레이어가 고른 1직업은 동료 풀에서 자동 제외.
// - 남은 3직업이 1·2·3장에 순차 합류하는 고정 동료 3명 (직업 중복 0, 4인 만석).
//   합류 순서는 정규 직업 순서(CLASSES)에서 플레이어 직업을 뺀 순서로 결정론 고정.
// - 성주 내정 4적성(무력/지략/통솔/내정): 인재(동료·용병·영입 주민) 배치/판정 규칙.
// - 부대 신설: 부대명·문장 깃발·지휘관·4병종(방패/창/장궁/중기병) 편성 검증.
// - fail-closed: 어떤 입력에도 throw 하지 않고 { ok:false, reason } 으로 닫힌다.
// - 원본 변형 0: 입력은 스냅샷으로만 읽고, 반환 파티/결과는 동결된 새 객체다.
// - 결정론: 무작위/시간/DOM API 미사용. 같은 입력 = 같은 출력.

export const MODULE_ID = 'party_4class_unique_v1';
export const VERSION = '1.0.0';

const DANGEROUS = new Set(['__proto__', 'constructor', 'prototype']);
const ID_RE = /^[a-z][a-z0-9_]{0,63}$/;

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}
function fail(reason) { return deepFreeze({ ok: false, reason }); }

// ── 안전 스냅샷 읽기 ─────────────────────────────────────────────────────────
// throwing getter / Proxy / 위험 키 / 구멍 배열을 전부 fail-closed 로 닫는다.
// 반환: { ok:true, value } | { ok:false, reason }
function snapshotPlainObject(input, allowedKeys) {
  try {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return { ok: false, reason: 'not_plain_object' };
    }
    const proto = Object.getPrototypeOf(input);
    if (proto !== Object.prototype && proto !== null) {
      return { ok: false, reason: 'not_plain_object' };
    }
    const keys = Object.keys(input);
    const out = {};
    for (const key of keys) {
      if (DANGEROUS.has(key)) return { ok: false, reason: 'dangerous_key' };
      if (allowedKeys && !allowedKeys.has(key)) return { ok: false, reason: 'unknown_key' };
      const desc = Object.getOwnPropertyDescriptor(input, key);
      if (!desc || !('value' in desc)) return { ok: false, reason: 'accessor_not_allowed' };
      out[key] = desc.value; // getter 를 호출하지 않고 데이터 디스크립터만 읽는다
    }
    return { ok: true, value: out };
  } catch {
    return { ok: false, reason: 'invalid_input' };
  }
}
function snapshotArray(input, maxLen) {
  try {
    if (!Array.isArray(input)) return { ok: false, reason: 'not_array' };
    if (Object.getPrototypeOf(input) !== Array.prototype) return { ok: false, reason: 'not_array' };
    const lenDesc = Object.getOwnPropertyDescriptor(input, 'length');
    if (!lenDesc || !('value' in lenDesc)) return { ok: false, reason: 'invalid_input' };
    const len = lenDesc.value;
    if (!Number.isSafeInteger(len) || len < 0 || len > maxLen) return { ok: false, reason: 'array_length' };
    for (const key of Object.keys(input)) {
      if (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= len) {
        return { ok: false, reason: 'array_extra_key' };
      }
    }
    const out = [];
    for (let i = 0; i < len; i += 1) {
      const desc = Object.getOwnPropertyDescriptor(input, String(i));
      if (!desc || !('value' in desc)) return { ok: false, reason: 'array_hole_or_accessor' };
      out.push(desc.value);
    }
    return { ok: true, value: out };
  } catch {
    return { ok: false, reason: 'invalid_input' };
  }
}
function isSafeInt(v, min, max) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
}

// ── 4직업 정의 ───────────────────────────────────────────────────────────────
// appearanceSlots: 기존 4직업 × 남녀 8종 2K 에셋 재활용 전제 — 성별·외형 슬롯을
// 데이터로만 붙인다 (렌더는 본편 몫, 이 모듈은 슬롯 id 계약만 고정).
export const CLASSES = deepFreeze(['warrior', 'mage', 'rogue', 'ranger']);
const CLASS_SET = new Set(CLASSES);
export const CLASS_DEFS = deepFreeze([
  { id: 'warrior', nameKo: '전사', role: 'frontline', appearanceSlots: ['warrior_male', 'warrior_female'] },
  { id: 'mage', nameKo: '마법사', role: 'arcane', appearanceSlots: ['mage_male', 'mage_female'] },
  { id: 'rogue', nameKo: '도적', role: 'skirmish', appearanceSlots: ['rogue_male', 'rogue_female'] },
  { id: 'ranger', nameKo: '레인저', role: 'ranged', appearanceSlots: ['ranger_male', 'ranger_female'] },
]);
export const PARTY_MAX = 4;
export const JOIN_CHAPTERS = deepFreeze([1, 2, 3]);

export function isClassId(v) {
  try { return typeof v === 'string' && CLASS_SET.has(v); } catch { return false; }
}

// 플레이어 직업 → 동료 풀(잔여 3직업, 정규 순서) / 합류 계획
export function companionPoolFor(playerClass) {
  try {
    if (!isClassId(playerClass)) return fail('unknown_class');
    return deepFreeze({
      ok: true, reason: null, playerClass,
      pool: CLASSES.filter((c) => c !== playerClass),
    });
  } catch { return fail('invalid_input'); }
}

export function planForPlayerClass(playerClass) {
  try {
    if (!isClassId(playerClass)) return fail('unknown_class');
    const pool = CLASSES.filter((c) => c !== playerClass);
    const companions = pool.map((classId, i) => ({
      classId, kind: 'companion', chapter: JOIN_CHAPTERS[i], joinOrder: i + 1,
      slot: i + 1, appearanceSlots: [...CLASS_DEFS[CLASSES.indexOf(classId)].appearanceSlots],
    }));
    return deepFreeze({
      ok: true, reason: null, playerClass,
      player: { classId: playerClass, kind: 'player', chapter: 0, joinOrder: 0, slot: 0 },
      companions,
      fullPartyClasses: [playerClass, ...pool],
    });
  } catch { return fail('invalid_input'); }
}

// 전 직업 선택 경우의 수 (4종) — 결정론 표
export const COMPANION_PLANS = deepFreeze(
  Object.fromEntries(CLASSES.map((c) => [c, planForPlayerClass(c)])),
);

// ── 파티 상태 ────────────────────────────────────────────────────────────────
// party = { version:1, playerClass: classId|null,
//           members: [{ classId, kind:'player'|'companion', chapter }] }
// 불변식: 직업 유일, 최대 4인, 플레이어 최대 1명이며 slot 0,
//         동료 chapter 는 1..3 오름차순이고 플레이어 계획과 일치.
const PARTY_KEYS = new Set(['version', 'playerClass', 'members']);
const MEMBER_KEYS = new Set(['classId', 'kind', 'chapter']);

function normalizeParty(input) {
  const snap = snapshotPlainObject(input, PARTY_KEYS);
  if (!snap.ok) return snap;
  const p = snap.value;
  if (p.version !== 1) return { ok: false, reason: 'bad_version' };
  if (p.playerClass !== null && !isClassId(p.playerClass)) {
    return { ok: false, reason: 'unknown_class' };
  }
  const arr = snapshotArray(p.members, PARTY_MAX);
  if (!arr.ok) return { ok: false, reason: arr.reason === 'array_length' ? 'party_overfull' : arr.reason };
  const members = [];
  const seen = new Set();
  let playerCount = 0;
  let lastChapter = 0;
  for (let i = 0; i < arr.value.length; i += 1) {
    const ms = snapshotPlainObject(arr.value[i], MEMBER_KEYS);
    if (!ms.ok) return ms;
    const m = ms.value;
    if (!isClassId(m.classId)) return { ok: false, reason: 'unknown_class' };
    if (seen.has(m.classId)) return { ok: false, reason: 'duplicate_class' };
    seen.add(m.classId);
    if (m.kind !== 'player' && m.kind !== 'companion') return { ok: false, reason: 'bad_kind' };
    if (!isSafeInt(m.chapter, 0, 3)) return { ok: false, reason: 'bad_chapter' };
    if (m.kind === 'player') {
      playerCount += 1;
      if (playerCount > 1) return { ok: false, reason: 'multiple_players' };
      if (i !== 0 || m.chapter !== 0) return { ok: false, reason: 'player_not_first' };
      if (p.playerClass !== m.classId) return { ok: false, reason: 'player_class_mismatch' };
    } else {
      if (m.chapter < 1) return { ok: false, reason: 'bad_chapter' };
      if (m.chapter <= lastChapter) return { ok: false, reason: 'join_order_violation' };
      lastChapter = m.chapter;
      if (p.playerClass === null) return { ok: false, reason: 'companion_without_player' };
      if (m.classId === p.playerClass) return { ok: false, reason: 'duplicate_class' };
      // 고정 합류 계획과 1:1 일치해야 한다 (직업·장 순서 위반 fail-closed)
      const planned = COMPANION_PLANS[p.playerClass].companions[m.chapter - 1];
      if (!planned || planned.classId !== m.classId) {
        return { ok: false, reason: 'join_plan_mismatch' };
      }
      // 중간 장을 건너뛴 합류 금지: chapter 는 연속이어야 한다
      if (m.chapter !== i) return { ok: false, reason: 'join_order_violation' };
    }
    members.push({ classId: m.classId, kind: m.kind, chapter: m.chapter });
  }
  if (p.playerClass !== null && playerCount !== 1) {
    return { ok: false, reason: 'player_class_mismatch' };
  }
  return { ok: true, value: { version: 1, playerClass: p.playerClass, members } };
}

function partyResult(party) {
  const classes = party.members.map((m) => m.classId);
  return deepFreeze({
    ok: true, reason: null,
    party: deepFreeze({
      version: 1, playerClass: party.playerClass,
      members: party.members.map((m) => ({ ...m })),
    }),
    size: party.members.length,
    isFull: party.members.length === PARTY_MAX,
    classes,
    missingClasses: CLASSES.filter((c) => !classes.includes(c)),
  });
}

export function createParty(playerClass) {
  try {
    if (playerClass === null || playerClass === undefined) {
      return partyResult({ version: 1, playerClass: null, members: [] });
    }
    if (!isClassId(playerClass)) return fail('unknown_class');
    return partyResult({
      version: 1, playerClass,
      members: [{ classId: playerClass, kind: 'player', chapter: 0 }],
    });
  } catch { return fail('invalid_input'); }
}

export function validateParty(party) {
  try {
    const n = normalizeParty(party);
    if (!n.ok) return fail(n.reason);
    return partyResult(n.value);
  } catch { return fail('invalid_input'); }
}

export function availableClasses(party) {
  try {
    const n = normalizeParty(party);
    if (!n.ok) return fail(n.reason);
    const used = new Set(n.value.members.map((m) => m.classId));
    return deepFreeze({
      ok: true, reason: null,
      available: CLASSES.filter((c) => !used.has(c)),
      used: [...used],
    });
  } catch { return fail('invalid_input'); }
}

// 다음 장 동료 합류 — 계획된 직업만, 순서대로만
export function joinNextCompanion(party) {
  try {
    const n = normalizeParty(party);
    if (!n.ok) return fail(n.reason);
    const p = n.value;
    if (p.playerClass === null) return fail('companion_without_player');
    if (p.members.length >= PARTY_MAX) return fail('party_full');
    const nextChapter = p.members.length; // player(0) + 동료 수 = 다음 장
    const planned = COMPANION_PLANS[p.playerClass].companions[nextChapter - 1];
    if (!planned) return fail('party_full');
    return partyResult({
      version: 1, playerClass: p.playerClass,
      members: [...p.members, { classId: planned.classId, kind: 'companion', chapter: planned.chapter }],
    });
  } catch { return fail('invalid_input'); }
}

// 임의 멤버 추가 — 중복/만석/계획 위반 전부 거부 (fail-closed)
export function addMember(party, member) {
  try {
    const n = normalizeParty(party);
    if (!n.ok) return fail(n.reason);
    const ms = snapshotPlainObject(member, MEMBER_KEYS);
    if (!ms.ok) return fail(ms.reason);
    const candidate = {
      version: 1, playerClass: n.value.playerClass,
      members: [...n.value.members, ms.value],
    };
    // 플레이어 추가는 playerClass 선언과 함께여야 한다
    if (ms.value.kind === 'player' && n.value.playerClass === null
        && isClassId(ms.value.classId)) {
      candidate.playerClass = ms.value.classId;
    }
    const v = normalizeParty(candidate);
    if (!v.ok) return fail(v.reason);
    return partyResult(v.value);
  } catch { return fail('invalid_input'); }
}

// 동료 제거 — 플레이어 제거 금지. 제거 후 뒤 장 동료가 남으면 순서 위반으로 거부
// (연속 합류 불변식 유지: 마지막 동료부터만 제거 가능).
export function removeMember(party, classId) {
  try {
    const n = normalizeParty(party);
    if (!n.ok) return fail(n.reason);
    if (!isClassId(classId)) return fail('unknown_class');
    const idx = n.value.members.findIndex((m) => m.classId === classId);
    if (idx < 0) return fail('member_not_found');
    if (n.value.members[idx].kind === 'player') return fail('player_immutable');
    const members = n.value.members.filter((_, i) => i !== idx);
    const v = normalizeParty({ version: 1, playerClass: n.value.playerClass, members });
    if (!v.ok) return fail(v.reason);
    return partyResult(v.value);
  } catch { return fail('invalid_input'); }
}

// 동료 교체 — 고정 계획상 교체 가능한 동료는 없으므로(직업 유일+계획 고정)
// 계획과 다른 직업으로의 교체는 거부되고, 같은 직업 교체만 멱등 허용된다.
export function replaceMember(party, fromClassId, toClassId) {
  try {
    const n = normalizeParty(party);
    if (!n.ok) return fail(n.reason);
    if (!isClassId(fromClassId) || !isClassId(toClassId)) return fail('unknown_class');
    const idx = n.value.members.findIndex((m) => m.classId === fromClassId);
    if (idx < 0) return fail('member_not_found');
    if (n.value.members[idx].kind === 'player') return fail('player_immutable');
    if (fromClassId === toClassId) return partyResult(n.value);
    if (n.value.members.some((m) => m.classId === toClassId)) return fail('duplicate_class');
    const members = n.value.members.map((m, i) => (i === idx ? { ...m, classId: toClassId } : m));
    const v = normalizeParty({ version: 1, playerClass: n.value.playerClass, members });
    if (!v.ok) return fail(v.reason);
    return partyResult(v.value);
  } catch { return fail('invalid_input'); }
}

// 플레이어 직업 변경 — 동료가 이미 합류했으면 계획이 깨지므로 거부
export function changePlayerClass(party, nextClass) {
  try {
    const n = normalizeParty(party);
    if (!n.ok) return fail(n.reason);
    if (!isClassId(nextClass)) return fail('unknown_class');
    if (n.value.members.length > 1) return fail('companions_already_joined');
    return createParty(nextClass);
  } catch { return fail('invalid_input'); }
}

// ── 성주 내정 4적성 ──────────────────────────────────────────────────────────
export const APTITUDES = deepFreeze(['might', 'strategy', 'command', 'administration']);
export const APTITUDE_DEFS = deepFreeze([
  { id: 'might', nameKo: '무력' },
  { id: 'strategy', nameKo: '지략' },
  { id: 'command', nameKo: '통솔' },
  { id: 'administration', nameKo: '내정' },
]);
const APTITUDE_SET = new Set(APTITUDES);
export const PERSON_KINDS = deepFreeze(['companion', 'mercenary', 'citizen']);
const PERSON_KIND_SET = new Set(PERSON_KINDS);
export const POST_DEFS = deepFreeze([
  { id: 'guard_captain', nameKo: '수비대장', aptitude: 'might', minScore: 50 },
  { id: 'advisor', nameKo: '군사(軍師)', aptitude: 'strategy', minScore: 50 },
  { id: 'marshal', nameKo: '총사령관', aptitude: 'command', minScore: 60 },
  { id: 'steward', nameKo: '집정관', aptitude: 'administration', minScore: 50 },
]);
const POST_MAP = new Map(POST_DEFS.map((p) => [p.id, p]));

const PERSON_KEYS = new Set(['id', 'kind', 'aptitudes']);
function normalizePerson(input) {
  const snap = snapshotPlainObject(input, PERSON_KEYS);
  if (!snap.ok) return snap;
  const p = snap.value;
  if (typeof p.id !== 'string' || !ID_RE.test(p.id) || DANGEROUS.has(p.id)) {
    return { ok: false, reason: 'bad_person_id' };
  }
  if (!PERSON_KIND_SET.has(p.kind)) return { ok: false, reason: 'bad_person_kind' };
  const as = snapshotPlainObject(p.aptitudes, APTITUDE_SET);
  if (!as.ok) return as;
  const aptitudes = {};
  for (const a of APTITUDES) {
    if (!isSafeInt(as.value[a], 0, 100)) return { ok: false, reason: 'bad_aptitude_score' };
    aptitudes[a] = as.value[a];
  }
  return { ok: true, value: { id: p.id, kind: p.kind, aptitudes } };
}

export function gradeForScore(score) {
  try {
    if (!isSafeInt(score, 0, 100)) return fail('bad_aptitude_score');
    const grade = score >= 90 ? 'S' : score >= 75 ? 'A' : score >= 60 ? 'B' : score >= 40 ? 'C' : 'D';
    return deepFreeze({ ok: true, reason: null, score, grade });
  } catch { return fail('invalid_input'); }
}

export function evaluatePlacement(person, postId) {
  try {
    const n = normalizePerson(person);
    if (!n.ok) return fail(n.reason);
    if (typeof postId !== 'string' || !POST_MAP.has(postId)) return fail('unknown_post');
    const post = POST_MAP.get(postId);
    const score = n.value.aptitudes[post.aptitude];
    return deepFreeze({
      ok: true, reason: null, personId: n.value.id, postId,
      aptitude: post.aptitude, score, grade: gradeForScore(score).grade,
      minScore: post.minScore, eligible: score >= post.minScore,
    });
  } catch { return fail('invalid_input'); }
}

// 최고 적성 추천 — 동점은 정규 적성 순서로 결정론 tie-break
export function recommendPost(person) {
  try {
    const n = normalizePerson(person);
    if (!n.ok) return fail(n.reason);
    let best = null;
    for (const post of POST_DEFS) {
      const score = n.value.aptitudes[post.aptitude];
      if (!best || score > best.score) {
        best = { postId: post.id, aptitude: post.aptitude, score, eligible: score >= post.minScore };
      }
    }
    return deepFreeze({ ok: true, reason: null, personId: n.value.id, ...best, grade: gradeForScore(best.score).grade });
  } catch { return fail('invalid_input'); }
}

// 배치표 검증: 사람 중복/직책 중복/자격 미달/미지 참조 전부 fail-closed
const ASSIGNMENT_KEYS = new Set(['personId', 'postId']);
export function validateAssignments(people, assignments) {
  try {
    const pa = snapshotArray(people, 64);
    if (!pa.ok) return fail(pa.reason);
    const aa = snapshotArray(assignments, POST_DEFS.length);
    if (!aa.ok) return fail(aa.reason);
    const personMap = new Map();
    for (const raw of pa.value) {
      const n = normalizePerson(raw);
      if (!n.ok) return fail(n.reason);
      if (personMap.has(n.value.id)) return fail('duplicate_person');
      personMap.set(n.value.id, n.value);
    }
    const usedPeople = new Set();
    const usedPosts = new Set();
    const placed = [];
    for (const raw of aa.value) {
      const s = snapshotPlainObject(raw, ASSIGNMENT_KEYS);
      if (!s.ok) return fail(s.reason);
      const { personId, postId } = s.value;
      if (typeof personId !== 'string' || !personMap.has(personId)) return fail('unknown_person');
      if (typeof postId !== 'string' || !POST_MAP.has(postId)) return fail('unknown_post');
      if (usedPeople.has(personId)) return fail('duplicate_person');
      if (usedPosts.has(postId)) return fail('duplicate_post');
      usedPeople.add(personId);
      usedPosts.add(postId);
      const ev = evaluatePlacement(personMap.get(personId), postId);
      if (!ev.ok) return fail(ev.reason);
      if (!ev.eligible) return fail('aptitude_below_minimum');
      placed.push({ personId, postId, aptitude: ev.aptitude, score: ev.score, grade: ev.grade });
    }
    return deepFreeze({ ok: true, reason: null, assignments: placed, count: placed.length });
  } catch { return fail('invalid_input'); }
}

// ── 부대 신설 ────────────────────────────────────────────────────────────────
export const TROOP_TYPES = deepFreeze(['shield', 'spear', 'longbow', 'heavy_cavalry']);
export const TROOP_DEFS = deepFreeze([
  { id: 'shield', nameKo: '방패병' },
  { id: 'spear', nameKo: '창병' },
  { id: 'longbow', nameKo: '장궁병' },
  { id: 'heavy_cavalry', nameKo: '중기병' },
]);
const TROOP_SET = new Set(TROOP_TYPES);
export const BANNER_COLORS = deepFreeze(['ash', 'crimson', 'azure', 'gold', 'verdant', 'violet', 'ivory', 'onyx']);
export const BANNER_EMBLEMS = deepFreeze(['lantern', 'salt', 'wolf', 'tower', 'wave', 'flame', 'star', 'shield']);
const BANNER_COLOR_SET = new Set(BANNER_COLORS);
const BANNER_EMBLEM_SET = new Set(BANNER_EMBLEMS);
export const SQUAD_RULES = deepFreeze({
  nameMin: 2, nameMax: 24, totalMin: 20, totalMax: 200,
  perTypeMin: 1, perTypeMax: 100, heavyCavalryMaxRatio: 0.25,
  commanderMinCommand: 60, commanderMinMight: 40,
});

const SQUAD_KEYS = new Set(['name', 'banner', 'commander', 'composition']);
const BANNER_KEYS = new Set(['color', 'emblem']);

function normalizeSquadName(name) {
  if (typeof name !== 'string') return null;
  // 제어문자/양끝 공백/연속 공백 정규화 후 길이 판정 (유니코드 코드포인트 기준)
  if (/[\u0000-\u001f\u007f]/.test(name)) return null;
  const trimmed = name.trim().replace(/\s+/g, ' ');
  const len = [...trimmed].length;
  if (len < SQUAD_RULES.nameMin || len > SQUAD_RULES.nameMax) return null;
  return trimmed;
}

function normalizeSquad(input) {
  const snap = snapshotPlainObject(input, SQUAD_KEYS);
  if (!snap.ok) return snap;
  const s = snap.value;
  const name = normalizeSquadName(s.name);
  if (name === null) return { ok: false, reason: 'bad_squad_name' };
  const bs = snapshotPlainObject(s.banner, BANNER_KEYS);
  if (!bs.ok) return bs;
  if (!BANNER_COLOR_SET.has(bs.value.color) || !BANNER_EMBLEM_SET.has(bs.value.emblem)) {
    return { ok: false, reason: 'bad_banner' };
  }
  const commander = normalizePerson(s.commander);
  if (!commander.ok) return commander;
  if (commander.value.aptitudes.command < SQUAD_RULES.commanderMinCommand
      || commander.value.aptitudes.might < SQUAD_RULES.commanderMinMight) {
    return { ok: false, reason: 'commander_not_qualified' };
  }
  const cs = snapshotPlainObject(s.composition, TROOP_SET);
  if (!cs.ok) return cs;
  const composition = {};
  let total = 0;
  for (const t of TROOP_TYPES) {
    const v = cs.value[t];
    if (!isSafeInt(v, SQUAD_RULES.perTypeMin, SQUAD_RULES.perTypeMax)) {
      return { ok: false, reason: 'bad_troop_count' };
    }
    composition[t] = v;
    total += v;
  }
  if (total < SQUAD_RULES.totalMin || total > SQUAD_RULES.totalMax) {
    return { ok: false, reason: 'bad_squad_size' };
  }
  if (composition.heavy_cavalry * 4 > total) {
    return { ok: false, reason: 'heavy_cavalry_over_ratio' };
  }
  return {
    ok: true,
    value: {
      name,
      nameKey: name.toLowerCase(),
      banner: { color: bs.value.color, emblem: bs.value.emblem },
      bannerKey: `${bs.value.color}:${bs.value.emblem}`,
      commanderId: commander.value.id,
      commander: commander.value,
      composition, total,
    },
  };
}

export function createSquad(input) {
  try {
    const n = normalizeSquad(input);
    if (!n.ok) return fail(n.reason);
    const { nameKey, bannerKey, ...squad } = n.value;
    return deepFreeze({ ok: true, reason: null, squad: deepFreeze(squad), total: squad.total });
  } catch { return fail('invalid_input'); }
}

// 부대 명부 검증: 부대명/깃발/지휘관 중복 fail-closed
export function validateSquadRoster(squads) {
  try {
    const arr = snapshotArray(squads, 64);
    if (!arr.ok) return fail(arr.reason);
    const names = new Set();
    const banners = new Set();
    const commanders = new Set();
    const out = [];
    for (const raw of arr.value) {
      const n = normalizeSquad(raw);
      if (!n.ok) return fail(n.reason);
      if (names.has(n.value.nameKey)) return fail('duplicate_squad_name');
      if (banners.has(n.value.bannerKey)) return fail('duplicate_banner');
      if (commanders.has(n.value.commanderId)) return fail('duplicate_commander');
      names.add(n.value.nameKey);
      banners.add(n.value.bannerKey);
      commanders.add(n.value.commanderId);
      const { nameKey, bannerKey, ...squad } = n.value;
      out.push(deepFreeze(squad));
    }
    return deepFreeze({ ok: true, reason: null, squads: out, count: out.length });
  } catch { return fail('invalid_input'); }
}

export const BLOCK_META = deepFreeze({
  id: MODULE_ID,
  version: VERSION,
  kind: 'pure-logic',
  deterministic: true,
  failClosed: true,
  mutatesInput: false,
  classes: [...CLASSES],
  partyMax: PARTY_MAX,
  joinChapters: [...JOIN_CHAPTERS],
  aptitudes: [...APTITUDES],
  posts: POST_DEFS.map((p) => p.id),
  troopTypes: [...TROOP_TYPES],
  squadRules: { ...SQUAD_RULES },
});
