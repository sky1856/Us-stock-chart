// AAA10 — 1~3막 연대기 아카이브 (스토리 요약 24장 · 인물 관계) 데이터
// 순수 ES module: DOM 없음, Math.random 없음, 입력→반환 순수 함수.
// 오염 입력은 descriptor 스냅샷으로 fail-closed (getter 미실행).
// 숫자는 테스트 가설이며 본편 통합·실기기 표시는 미검증이다.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});

export const ACT_BOSSES = Object.freeze({
  1: 'blood_lord',
  2: 'fallen_archbishop',
  3: 'abyss_avatar',
});

export const LOCATION_IDS = Object.freeze([
  'arden_town', 'salt_field', 'underground_cemetery', 'blood_corridor',
  'harbor_town', 'mist_dock', 'sunken_chapel', 'bishop_cathedral',
  'snow_camp', 'frozen_ridge', 'howling_pass', 'glacier_sanctum', 'abyss_summit',
]);

export const CHARACTER_IDS = Object.freeze([
  'hero', 'sera', 'ria', 'elin', 'guild_master', 'harbor_elder',
  'blood_lord', 'fallen_archbishop', 'abyss_avatar', 'salt_merchant',
]);

export const RELATION_TYPES = Object.freeze([
  'ally', 'mentor', 'rival', 'family', 'enemy', 'patron', 'oathbound',
]);

// 막마다 8장, 총 24장. 각 막 마지막 장에만 해당 막 보스가 등장한다.
const C = (id, act, order, titleKo, summaryKo, locationId, characterIds, bossId = null) =>
  Object.freeze({ id, act, order, titleKo, summaryKo, locationId, characterIds: Object.freeze(characterIds), bossId });

export const CHAPTERS = Object.freeze([
  C('ch01_01', 1, 1, '소금 마을의 아침', '아르덴 마을에 도착한 영웅이 길드 게시판에서 첫 의뢰를 받는다.', 'arden_town', ['hero', 'guild_master']),
  C('ch01_02', 1, 2, '소금 상인의 소문', '소금 상인이 지하묘지에서 들려오는 종소리 소문을 전한다.', 'arden_town', ['hero', 'salt_merchant']),
  C('ch01_03', 1, 3, '소금 들판의 그림자', '들판의 몬스터가 늘어난 원인이 묘지의 봉인 약화와 닿아 있다.', 'salt_field', ['hero', 'sera']),
  C('ch01_04', 1, 4, '세라와의 맹세', '여전사 세라가 동료로 합류하고 묘지 조사를 함께하기로 한다.', 'salt_field', ['hero', 'sera']),
  C('ch01_05', 1, 5, '지하묘지의 문', '봉인된 묘지 문이 열리고 오래된 피의 문양이 드러난다.', 'underground_cemetery', ['hero', 'sera', 'ria']),
  C('ch01_06', 1, 6, '리아의 화살', '여궁수 리아의 도움으로 묘지 깊은 곳의 매복을 물리친다.', 'underground_cemetery', ['hero', 'ria']),
  C('ch01_07', 1, 7, '피의 회랑', '회랑 끝에서 피의 군주의 부활 의식이 진행되고 있음을 안다.', 'blood_corridor', ['hero', 'sera', 'ria', 'elin']),
  C('ch01_08', 1, 8, '피의 군주', '피의 군주를 쓰러뜨리고 마을에 평화가 돌아오지만 항구의 소식이 닿는다.', 'blood_corridor', ['hero', 'sera', 'ria', 'elin', 'blood_lord'], 'blood_lord'),
  C('ch02_01', 2, 1, '항구로 떠나는 배', '길드의 명으로 항구 마을을 향해 배에 오른다.', 'harbor_town', ['hero', 'guild_master', 'salt_merchant']),
  C('ch02_02', 2, 2, '안개 부두의 실종', '부두에서 선원들이 사라지고 항구 장로가 도움을 청한다.', 'mist_dock', ['hero', 'harbor_elder']),
  C('ch02_03', 2, 3, '가라앉은 예배당', '물에 잠긴 예배당에서 타락한 교단의 흔적을 찾는다.', 'sunken_chapel', ['hero', 'elin']),
  C('ch02_04', 2, 4, '엘린의 마법진', '여마법사 엘린이 예배당의 봉인을 풀어 숨은 통로를 연다.', 'sunken_chapel', ['hero', 'elin']),
  C('ch02_05', 2, 5, '항구의 소금 창고', '소금 창고에 숨겨진 교단의 보급로를 끊는다.', 'harbor_town', ['hero', 'sera', 'salt_merchant']),
  C('ch02_06', 2, 6, '대성당의 종', '대성당의 종이 울리고 타락한 대주교의 설교가 항구를 흔든다.', 'bishop_cathedral', ['hero', 'ria', 'harbor_elder']),
  C('ch02_07', 2, 7, '믿음의 균열', '대주교의 진짜 목적이 심연의 문을 여는 것임을 밝혀낸다.', 'bishop_cathedral', ['hero', 'sera', 'ria', 'elin']),
  C('ch02_08', 2, 8, '타락한 대주교', '대주교를 쓰러뜨리지만 심연의 기운은 설산 정상으로 흘러간다.', 'bishop_cathedral', ['hero', 'sera', 'ria', 'elin', 'fallen_archbishop'], 'fallen_archbishop'),
  C('ch03_01', 3, 1, '설산 기슭 캠프', '설산 기슭 캠프에서 마지막 여정을 준비한다.', 'snow_camp', ['hero', 'sera', 'ria', 'elin']),
  C('ch03_02', 3, 2, '얼어붙은 능선', '능선을 오르며 심연에 물든 몬스터들과 맞선다.', 'frozen_ridge', ['hero', 'sera']),
  C('ch03_03', 3, 3, '울부짖는 고개', '고개의 폭풍 속에서 동료들의 맹세가 다시 단단해진다.', 'howling_pass', ['hero', 'ria', 'elin']),
  C('ch03_04', 3, 4, '빙하 성소의 기록', '성소의 기록에서 심연의 화신과 소금의 계약을 읽는다.', 'glacier_sanctum', ['hero', 'elin']),
  C('ch03_05', 3, 5, '계약의 대가', '봉인을 완성하려면 누군가의 기억을 바쳐야 함을 안다.', 'glacier_sanctum', ['hero', 'sera', 'ria', 'elin']),
  C('ch03_06', 3, 6, '심연의 정상', '정상에서 심연의 문이 열리고 검은 소금이 눈처럼 내린다.', 'abyss_summit', ['hero', 'sera', 'ria', 'elin']),
  C('ch03_07', 3, 7, '마지막 맹세', '동료 전원이 기억을 나누어 바치는 길을 택한다.', 'abyss_summit', ['hero', 'sera', 'ria', 'elin']),
  C('ch03_08', 3, 8, '심연의 화신', '심연의 화신을 봉인하고 연대기의 마지막 장이 닫힌다.', 'abyss_summit', ['hero', 'sera', 'ria', 'elin', 'abyss_avatar'], 'abyss_avatar'),
]);

const R = (fromId, toId, type, noteKo) => Object.freeze({ fromId, toId, type, noteKo });

export const RELATIONSHIPS = Object.freeze([
  R('hero', 'sera', 'oathbound', '묘지 조사에서 맺은 동료의 맹세'),
  R('hero', 'ria', 'ally', '매복을 함께 물리친 뒤의 신뢰'),
  R('hero', 'elin', 'ally', '봉인 해석을 맡는 마법 동료'),
  R('hero', 'guild_master', 'patron', '의뢰와 출항을 지원하는 길드장'),
  R('hero', 'salt_merchant', 'ally', '소문과 보급을 전하는 상인'),
  R('hero', 'harbor_elder', 'ally', '항구 실종 사건의 의뢰인'),
  R('sera', 'ria', 'rival', '검과 활의 자존심 대결'),
  R('ria', 'elin', 'ally', '후방 화력을 나누는 사이'),
  R('guild_master', 'salt_merchant', 'ally', '길드와 상단의 오랜 거래'),
  R('hero', 'blood_lord', 'enemy', '첫 번째 막의 최종 대적'),
  R('hero', 'fallen_archbishop', 'enemy', '두 번째 막의 최종 대적'),
  R('hero', 'abyss_avatar', 'enemy', '세 번째 막의 최종 대적'),
]);

// ---------- descriptor 스냅샷 (getter 미실행, fail-closed) ----------
function snapshot(value) {
  if (value === null || typeof value !== 'object') return { ok: false };
  if (Array.isArray(value)) {
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, i);
      if (!d || !('value' in d)) return { ok: false }; // sparse/accessor 거부
      out.push(d.value);
    }
    return { ok: true, value: out };
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return { ok: false };
  const out = {};
  for (const key of Object.keys(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !('value' in d)) return { ok: false };
    out[key] = d.value;
  }
  // 비열거 접근자도 거부
  for (const key of Object.getOwnPropertyNames(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (d && !('value' in d)) return { ok: false };
  }
  return { ok: true, value: out };
}

const isKo = (s, max) => typeof s === 'string' && s.length > 0 && s.length <= max && /[가-힣]/.test(s) && !/[A-Za-z0-9]/.test(s);
const inList = (list, v) => typeof v === 'string' && list.includes(v);

export function validateChapter(raw) {
  const s = snapshot(raw);
  if (!s.ok) return { ok: false, errors: ['snapshot'] };
  const c = s.value;
  const errors = [];
  const keys = ['id', 'act', 'order', 'titleKo', 'summaryKo', 'locationId', 'characterIds', 'bossId'];
  if (Object.keys(c).some((k) => !keys.includes(k))) errors.push('extra-key');
  if (![1, 2, 3].includes(c.act)) errors.push('act');
  if (!Number.isInteger(c.order) || c.order < 1 || c.order > 8) errors.push('order');
  if (typeof c.id !== 'string' || c.id !== `ch0${c.act}_0${c.order}`) errors.push('id');
  if (!isKo(c.titleKo, 20)) errors.push('titleKo');
  if (!isKo(c.summaryKo, 90)) errors.push('summaryKo');
  if (!inList(LOCATION_IDS, c.locationId)) errors.push('locationId');
  const chars = snapshot(c.characterIds);
  if (!chars.ok || chars.value.length === 0 || chars.value.length > 6) errors.push('characterIds');
  else {
    if (chars.value.some((id) => !inList(CHARACTER_IDS, id))) errors.push('characterIds-unregistered');
    if (new Set(chars.value).size !== chars.value.length) errors.push('characterIds-duplicate');
    if (!chars.value.includes('hero')) errors.push('characterIds-hero');
  }
  const expectedBoss = c.order === 8 ? ACT_BOSSES[c.act] : null;
  if (c.bossId !== expectedBoss) errors.push('bossId');
  if (c.bossId !== null && chars.ok && !chars.value.includes(c.bossId)) errors.push('bossId-not-in-characters');
  return { ok: errors.length === 0, errors };
}

export function validateRelationship(raw) {
  const s = snapshot(raw);
  if (!s.ok) return { ok: false, errors: ['snapshot'] };
  const r = s.value;
  const errors = [];
  if (Object.keys(r).some((k) => !['fromId', 'toId', 'type', 'noteKo'].includes(k))) errors.push('extra-key');
  if (!inList(CHARACTER_IDS, r.fromId)) errors.push('fromId');
  if (!inList(CHARACTER_IDS, r.toId)) errors.push('toId');
  if (r.fromId === r.toId) errors.push('self');
  if (!inList(RELATION_TYPES, r.type)) errors.push('type');
  if (!isKo(r.noteKo, 40)) errors.push('noteKo');
  return { ok: errors.length === 0, errors };
}

export function validateCatalog(chapters = CHAPTERS, relationships = RELATIONSHIPS) {
  const cs = snapshot(chapters);
  const rs = snapshot(relationships);
  if (!cs.ok || !rs.ok) return { ok: false, errors: ['snapshot'] };
  const errors = [];
  if (cs.value.length !== 24) errors.push('chapter-count');
  const ids = new Set();
  const titles = new Set();
  for (const c of cs.value) {
    const v = validateChapter(c);
    if (!v.ok) errors.push(`chapter:${v.errors.join(',')}`);
    const snap = snapshot(c);
    if (snap.ok) {
      if (ids.has(snap.value.id)) errors.push('duplicate-id');
      ids.add(snap.value.id);
      if (titles.has(snap.value.titleKo)) errors.push('duplicate-title');
      titles.add(snap.value.titleKo);
    }
  }
  for (const act of [1, 2, 3]) {
    const inAct = cs.value.filter((c) => snapshot(c).ok && snapshot(c).value.act === act);
    if (inAct.length !== 8) errors.push(`act${act}-count`);
  }
  const pairs = new Set();
  for (const r of rs.value) {
    const v = validateRelationship(r);
    if (!v.ok) errors.push(`relation:${v.errors.join(',')}`);
    const snap = snapshot(r);
    if (snap.ok) {
      const pair = [snap.value.fromId, snap.value.toId].sort().join('|');
      if (pairs.has(pair)) errors.push('duplicate-pair');
      pairs.add(pair);
    }
  }
  // 각 막 보스와 hero의 enemy 관계가 있어야 한다
  for (const act of [1, 2, 3]) {
    const boss = ACT_BOSSES[act];
    const found = rs.value.some((r) => {
      const snap = snapshot(r);
      return snap.ok && snap.value.type === 'enemy' &&
        ((snap.value.fromId === 'hero' && snap.value.toId === boss) ||
         (snap.value.fromId === boss && snap.value.toId === 'hero'));
    });
    if (!found) errors.push(`boss-relation-act${act}`);
  }
  return { ok: errors.length === 0, errors };
}

export function getChapter(id) {
  if (typeof id !== 'string') return null;
  return CHAPTERS.find((c) => c.id === id) ?? null;
}

export function listChapters(act) {
  if (act === undefined) return [...CHAPTERS];
  if (![1, 2, 3].includes(act)) return [];
  return CHAPTERS.filter((c) => c.act === act);
}

export function listRelationships(characterId) {
  if (!inList(CHARACTER_IDS, characterId)) return [];
  return RELATIONSHIPS.filter((r) => r.fromId === characterId || r.toId === characterId);
}

// 해금 계획: 완료 기록은 선형 접두사만 허용(위조 완료 거부).
// 입력 { completedChapterIds: string[], bossDefeatRecords: string[] }
// 막 보스 장 완료에는 boss_defeat:<bossId> 정본 기록이 함께 있어야 한다.
export function planUnlock(raw) {
  const s = snapshot(raw);
  if (!s.ok) return { ok: false, errors: ['snapshot'] };
  const input = s.value;
  if (Object.keys(input).some((k) => !['completedChapterIds', 'bossDefeatRecords'].includes(k))) {
    return { ok: false, errors: ['extra-key'] };
  }
  const done = snapshot(input.completedChapterIds);
  const boss = snapshot(input.bossDefeatRecords);
  if (!done.ok || !boss.ok) return { ok: false, errors: ['snapshot-array'] };
  if (done.value.some((id) => typeof id !== 'string' || !getChapter(id))) {
    return { ok: false, errors: ['unregistered-chapter'] };
  }
  if (new Set(done.value).size !== done.value.length) return { ok: false, errors: ['duplicate'] };
  const bossRecords = new Set();
  for (const rec of boss.value) {
    if (typeof rec !== 'string' || !Object.values(ACT_BOSSES).some((b) => rec === `boss_defeat:${b}`)) {
      return { ok: false, errors: ['unregistered-boss-record'] };
    }
    bossRecords.add(rec);
  }
  // 선형 접두사 강제
  for (let i = 0; i < done.value.length; i++) {
    if (done.value[i] !== CHAPTERS[i].id) return { ok: false, errors: ['non-prefix-completion'] };
    const ch = CHAPTERS[i];
    if (ch.bossId !== null && !bossRecords.has(`boss_defeat:${ch.bossId}`)) {
      return { ok: false, errors: ['boss-record-missing'] };
    }
  }
  const unlockedCount = Math.min(done.value.length + 1, CHAPTERS.length);
  return {
    ok: true,
    completedCount: done.value.length,
    unlockedChapterIds: CHAPTERS.slice(0, unlockedCount).map((c) => c.id),
    nextChapterId: done.value.length < CHAPTERS.length ? CHAPTERS[done.value.length].id : null,
    archiveComplete: done.value.length === CHAPTERS.length,
    // 통합 조건: 완료 기록·보스 기록은 본편 정본 저장과 원자적으로 함께 저장되어야 한다.
    atomicSaveRequired: true,
  };
}
