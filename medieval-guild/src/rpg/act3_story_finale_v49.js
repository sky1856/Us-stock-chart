// MMM2: 3막 최종 결전 10챕터 · 멀티 엔딩 3갈래 분기 (순수 로직, DOM/난수 없음)
// 검증 수준: module 전용. 본편 통합(integration)·실기기(device) 미검증.
// 아래 보상/점수/상한 숫자는 전부 테스트 가설이며 밸런스 확정값이 아니다.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module',
  integration: 'integration',
  device: 'device',
});

export const MODULE_META = Object.freeze({
  id: 'act3_story_finale_v49',
  verificationLevel: VERIFICATION_LEVELS.module,
  integrationVerified: false,
  deviceVerified: false,
  numbersAreTestHypotheses: true,
});

// 최종 챕터/엔딩의 정본 기록. 이 모듈은 기록을 생성하지 않는다(grantsRecord: null).
export const CANONICAL_FINAL_RECORD = 'boss_defeat:abyss_avatar';
export const CHAPTER_RECEIPT_PREFIX = 'act3_finale_v49:chapter:';
export const ENDING_RECEIPT_PREFIX = 'act3_finale_v49:ending:';
export const LEDGER_LIMIT = 1000; // 테스트 가설 상한

export const ENDING_AXES = Object.freeze(['compassion', 'sacrifice', 'dominion']);
// 동점 시 결정론 우선순위: 희생 > 자비 > 지배 (지배는 엄격한 우세일 때만)
const TIE_PRIORITY = Object.freeze({ sacrifice: 3, compassion: 2, dominion: 1 });

const FORBIDDEN_KEYS = new Set(['constructor', '__proto__', 'prototype']);
const ID_RE = /^[a-z][a-z0-9_]{0,63}$/;
const RECORD_RE = /^[a-z0-9][a-z0-9_:\-]{0,127}$/;
const RECEIPT_RE = /^[a-z0-9][a-z0-9_:\-./]{0,127}$/;
const HANGUL_RE = /[가-힣]/;
const LATIN_RE = /[A-Za-z]/;

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}
function copy(value) {
  return JSON.parse(JSON.stringify(value));
}

function chapter(order, titleKo, locationKo, speakerKo, linesKo, choices, reward) {
  const id = 'act3_ch' + String(order).padStart(2, '0');
  return {
    id,
    order,
    titleKo,
    locationKo,
    speakerKo,
    linesKo,
    choices: choices.map(([suffix, labelKo, axis, responseKo]) => ({
      id: id + '_' + suffix,
      labelKo,
      axis,
      points: order === 10 ? 2 : 1, // 최종 선택 가중치(가설)
      responseKo,
    })),
    reward,
    nextChapterId: order < 10 ? 'act3_ch' + String(order + 1).padStart(2, '0') : null,
    branch: order < 10 ? 'linear' : 'finale_branch',
    requiresRecord: order === 10 ? CANONICAL_FINAL_RECORD : null,
  };
}

export const ACT3_CHAPTERS = deepFreeze([
  chapter(1, '균열의 문턱', '심연 균열 입구', '길드 안내자',
    ['균열이 다시 열렸습니다. 이번에는 돌아올 길을 먼저 정해야 합니다.', '소금 등불이 꺼지기 전에, 당신의 결심을 들려주세요.'],
    [['mercy', '다친 정찰병을 먼저 부축한다', 'compassion', '정찰병이 등불을 건네며 고개를 숙였다.'],
     ['offer', '내 소금 주머니를 봉인 재료로 바친다', 'sacrifice', '소금이 빛나며 균열의 입구가 좁아졌다.'],
     ['command', '균열의 기운을 내 검에 묶는다', 'dominion', '검날에 검은 소금 결정이 돋아났다.']],
    { gold: 300, exp: 120 }),
  chapter(2, '잿빛 다리', '무너진 소금 다리', '다리 지기',
    ['다리는 한 사람분의 무게만 견딥니다. 누구를 먼저 건너게 하겠습니까?', '심연의 바람이 이름 없는 속삭임을 실어 옵니다.'],
    [['mercy', '피난민 아이들을 먼저 건너게 한다', 'compassion', '아이들의 웃음이 바람을 밀어냈다.'],
     ['offer', '내 갑옷을 벗어 다리의 추로 삼는다', 'sacrifice', '갑옷이 가라앉고 다리가 안정을 찾았다.'],
     ['command', '바람의 속삭임을 거꾸로 명령한다', 'dominion', '속삭임이 복종하며 길을 비켰다.']],
    { gold: 350, exp: 140 }),
  chapter(3, '소금 거울의 방', '거울 회랑', '거울 속 목소리',
    ['거울은 당신이 버린 얼굴들을 비춥니다.', '어느 얼굴과 마주 서겠습니까?'],
    [['mercy', '버린 얼굴에게 용서를 구한다', 'compassion', '거울이 맑아지며 출구가 드러났다.'],
     ['offer', '내 이름 하나를 거울에 남긴다', 'sacrifice', '이름이 사라지고 회랑이 조용해졌다.'],
     ['command', '거울 속 얼굴들을 내 군세로 부른다', 'dominion', '수많은 그림자가 뒤를 따랐다.']],
    { gold: 400, exp: 160 }),
  chapter(4, '심연 시장의 빚', '검은 시장', '심연 상인',
    ['빚은 소금으로 갚거나, 기억으로 갚거나, 남의 운명으로 갚는 법이지.', '자, 어느 쪽으로 계산할까?'],
    [['mercy', '빚진 자들의 장부를 불태워 준다', 'compassion', '상인이 처음으로 웃으며 길을 열었다.'],
     ['offer', '내 기억 한 조각을 값으로 낸다', 'sacrifice', '잊은 얼굴 하나가 등 뒤에서 멀어졌다.'],
     ['command', '시장 전체의 빚을 내 이름으로 옮긴다', 'dominion', '모든 장부에 당신의 인장이 찍혔다.']],
    { gold: 450, exp: 180 }),
  chapter(5, '침묵의 종탑', '균열 종탑', '종지기',
    ['종이 울리면 심연이 눈을 뜹니다. 그래도 울려야 합니까?', '침묵도 하나의 답이 될 수 있습니다.'],
    [['mercy', '종지기 대신 종줄을 잡아 준다', 'compassion', '두 사람의 손에서 종이 부드럽게 울렸다.'],
     ['offer', '내 목소리를 종의 울림과 바꾼다', 'sacrifice', '목소리 없이도 종은 멀리 울려 퍼졌다.'],
     ['command', '종소리를 심연을 향한 선전포고로 바꾼다', 'dominion', '균열 깊은 곳에서 응답이 돌아왔다.']],
    { gold: 500, exp: 200 }),
  chapter(6, '길드의 마지막 회의', '잿빛 길드 홀', '길드 마스터',
    ['길드는 당신의 선택을 기록할 뿐, 대신 정하지 않습니다.', '마지막 회의의 결론을 들려주세요.'],
    [['mercy', '길드원 전원의 귀환을 최우선으로 삼는다', 'compassion', '회의장이 조용한 결의로 가득 찼다.'],
     ['offer', '내 길드 인장을 봉인 핵으로 내놓는다', 'sacrifice', '인장이 핵과 공명하며 빛을 냈다.'],
     ['command', '길드를 내 직속 군단으로 재편한다', 'dominion', '인장이 검은 소금으로 물들었다.']],
    { gold: 550, exp: 220 }),
  chapter(7, '균열 심장부', '심장 회랑', '심연의 메아리',
    ['심장이 뛸 때마다 세상의 소금이 조금씩 검어집니다.', '박동을 멈출 것인가, 박동을 빼앗을 것인가?'],
    [['mercy', '심장의 고통을 나누어 받는다', 'compassion', '박동이 느려지고 회랑에 온기가 돌았다.'],
     ['offer', '내 심장 박동을 봉인과 맞물리게 한다', 'sacrifice', '두 박동이 하나로 겹쳐졌다.'],
     ['command', '심장의 박동을 내 맥박에 종속시킨다', 'dominion', '균열 전체가 당신의 리듬으로 뛰었다.']],
    { gold: 600, exp: 240 }),
  chapter(8, '아바타의 그림자', '그림자 전장', '그림자 기사',
    ['심연의 아바타가 그림자부터 보냈습니다.', '그림자를 베는 자는 본체와 마주할 자격을 얻습니다.'],
    [['mercy', '그림자 기사에게 원래 이름을 불러 준다', 'compassion', '그림자가 무릎 꿇고 길을 비켰다.'],
     ['offer', '내 그림자를 미끼로 내어 준다', 'sacrifice', '그림자 둘이 서로를 붙잡고 사라졌다.'],
     ['command', '그림자 기사를 내 전령으로 삼는다', 'dominion', '전령이 심연에 당신의 이름을 전했다.']],
    { gold: 700, exp: 280 }),
  chapter(9, '봉인 의식', '소금 제단', '대사제',
    ['의식은 세 갈래 길 중 하나로만 완성됩니다.', '제단에 무엇을 올리겠습니까?'],
    [['mercy', '모두의 소원 한 줌씩을 올린다', 'compassion', '제단이 새벽빛으로 물들었다.'],
     ['offer', '내 남은 수명의 일부를 올린다', 'sacrifice', '제단의 불꽃이 하얗게 타올랐다.'],
     ['command', '아바타의 왕관을 제단 위에 올린다', 'dominion', '왕관이 스스로 당신의 머리를 찾았다.']],
    { gold: 800, exp: 320 }),
  chapter(10, '심연의 아바타', '균열 최심부', '심연의 아바타',
    ['마침내 마주 섰구나, 소금의 후계자여.', '나를 쓰러뜨린 기록이 있어야만 이 이야기는 끝난다.'],
    [['mercy', '아바타에게도 돌아갈 새벽을 약속한다', 'compassion', '균열이 새벽빛 봉인으로 닫히기 시작했다.'],
     ['offer', '내 자리를 봉인의 마지막 쐐기로 삼는다', 'sacrifice', '당신의 이름이 봉인 그 자체가 되었다.'],
     ['command', '아바타의 왕좌를 계승하겠다고 선언한다', 'dominion', '심연이 새로운 주인을 맞이했다.']],
    { gold: 1500, exp: 600 }),
]);

export const ACT3_ENDINGS = deepFreeze([
  {
    id: 'ending_seal_dawn', axis: 'compassion', titleKo: '새벽 봉인 엔딩',
    summaryKo: '자비의 누적이 균열을 새벽빛 봉인으로 닫고, 길드는 모두의 귀환을 기록한다.',
    linesKo: ['새벽이 균열 위에 떠올랐다.', '아무도 남겨지지 않았다는 기록이 길드에 남았다.'],
    reward: { gold: 2000, exp: 800 }, requiresRecord: CANONICAL_FINAL_RECORD,
  },
  {
    id: 'ending_salt_sacrifice', axis: 'sacrifice', titleKo: '소금 희생 엔딩',
    summaryKo: '희생의 누적이 봉인의 쐐기가 되어, 이름은 사라지고 세상은 남는다.',
    linesKo: ['소금 기둥 하나가 균열을 영원히 막았다.', '길드는 이름 없는 영웅의 빈자리를 지켰다.'],
    reward: { gold: 2000, exp: 800 }, requiresRecord: CANONICAL_FINAL_RECORD,
  },
  {
    id: 'ending_abyss_throne', axis: 'dominion', titleKo: '심연 왕좌 엔딩',
    summaryKo: '지배의 누적이 엄격히 우세할 때만 심연의 왕좌가 새 주인을 받아들인다.',
    linesKo: ['검은 소금 왕관이 제자리를 찾았다.', '균열은 닫히지 않았다. 다만 주인이 바뀌었을 뿐이다.'],
    reward: { gold: 2000, exp: 800 }, requiresRecord: CANONICAL_FINAL_RECORD,
  },
]);

const CHAPTER_BY_ID = new Map(ACT3_CHAPTERS.map((c) => [c.id, c]));
const ENDING_BY_ID = new Map(ACT3_ENDINGS.map((e) => [e.id, e]));
const CHOICE_BY_ID = new Map();
for (const c of ACT3_CHAPTERS) for (const ch of c.choices) CHOICE_BY_ID.set(ch.id, { chapter: c, choice: ch });

export function chapterReceiptKey(chapterId) {
  return CHAPTER_BY_ID.has(chapterId) ? CHAPTER_RECEIPT_PREFIX + chapterId : null;
}
export function endingReceiptKey(endingId) {
  return ENDING_BY_ID.has(endingId) ? ENDING_RECEIPT_PREFIX + endingId : null;
}
export function listChapters() { return copy(ACT3_CHAPTERS); }
export function listEndings() { return copy(ACT3_ENDINGS); }
export function getChapter(id) {
  if (typeof id !== 'string' || FORBIDDEN_KEYS.has(id)) return null;
  const c = CHAPTER_BY_ID.get(id);
  return c ? copy(c) : null;
}
export function getEnding(id) {
  if (typeof id !== 'string' || FORBIDDEN_KEYS.has(id)) return null;
  const e = ENDING_BY_ID.get(id);
  return e ? copy(e) : null;
}

// ---------- 오염 입력 fail-closed 스냅샷 (getter 미실행, 비열거 포함) ----------
function fail(code, messageKo) {
  return {
    ok: false, code, reason: code, messageKo: messageKo || '입력이 유효하지 않습니다.',
    reward: { gold: 0, exp: 0 }, grantsRecord: null,
    verificationLevel: VERIFICATION_LEVELS.module,
  };
}

// plain object를 descriptor로만 읽는다. getter/setter/심볼/프로토타입 키/미지 키/비열거 거부.
function snapObject(value, allowedKeys) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ok: false, code: 'NOT_PLAIN_OBJECT' };
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return { ok: false, code: 'NOT_PLAIN_OBJECT' };
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const out = new Map();
  for (const key of Reflect.ownKeys(descriptors)) {
    if (typeof key !== 'string') return { ok: false, code: 'SYMBOL_KEY_REJECTED' };
    if (key === 'receiptId') return { ok: false, code: 'EXTERNAL_RECEIPT_ID_REJECTED' };
    if (FORBIDDEN_KEYS.has(key)) return { ok: false, code: 'PROTOTYPE_KEY_REJECTED' };
    if (!allowedKeys.has(key)) return { ok: false, code: 'UNKNOWN_KEY_REJECTED' };
    const d = descriptors[key];
    if (!('value' in d)) return { ok: false, code: 'GETTER_REJECTED' };
    if (!d.enumerable) return { ok: false, code: 'NON_ENUMERABLE_REJECTED' };
    out.set(key, d.value);
  }
  return { ok: true, values: out };
}

// 배열을 descriptor로만 읽는다. sparse/추가 프로퍼티/getter/비열거 거부.
function snapArray(value, maxLength) {
  if (!Array.isArray(value)) return { ok: false, code: 'NOT_ARRAY' };
  if (Object.getPrototypeOf(value) !== Array.prototype) return { ok: false, code: 'NOT_ARRAY' };
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const lengthDesc = descriptors.length;
  if (!lengthDesc || !('value' in lengthDesc)) return { ok: false, code: 'POLLUTED_ARRAY' };
  const length = lengthDesc.value;
  if (!Number.isSafeInteger(length) || length < 0 || length > maxLength) {
    return { ok: false, code: 'ARRAY_TOO_LARGE' };
  }
  const out = new Array(length);
  const seen = new Set();
  for (const key of Reflect.ownKeys(descriptors)) {
    if (key === 'length') continue;
    if (typeof key !== 'string') return { ok: false, code: 'SYMBOL_KEY_REJECTED' };
    if (key === 'receiptId') return { ok: false, code: 'EXTERNAL_RECEIPT_ID_REJECTED' };
    if (FORBIDDEN_KEYS.has(key)) return { ok: false, code: 'PROTOTYPE_KEY_REJECTED' };
    const idx = Number(key);
    if (!Number.isSafeInteger(idx) || idx < 0 || idx >= length || String(idx) !== key) {
      return { ok: false, code: 'ARRAY_EXTRA_PROPERTY_REJECTED' };
    }
    const d = descriptors[key];
    if (!('value' in d)) return { ok: false, code: 'GETTER_REJECTED' };
    if (!d.enumerable) return { ok: false, code: 'NON_ENUMERABLE_REJECTED' };
    out[idx] = d.value;
    seen.add(idx);
  }
  if (seen.size !== length) return { ok: false, code: 'SPARSE_ARRAY_REJECTED' };
  return { ok: true, values: out };
}

function isSafeNonNegativeInt(v) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
}
function isKoreanText(v, maxLen) {
  return typeof v === 'string' && v.length >= 1 && v.length <= (maxLen || 200)
    && HANGUL_RE.test(v) && !LATIN_RE.test(v);
}

// ---------- 카탈로그 검증 ----------
function validateRewardShape(value, errors) {
  const snap = snapObject(value, new Set(['gold', 'exp']));
  if (!snap.ok || snap.values.size !== 2) { errors.push('REWARD_SHAPE'); return; }
  for (const k of ['gold', 'exp']) {
    const v = snap.values.get(k);
    if (!isSafeNonNegativeInt(v) || v > 1000000) errors.push('REWARD_NOT_SAFE_INTEGER');
  }
}

export function validateCatalog(catalog) {
  try {
    const input = catalog === undefined ? { chapters: ACT3_CHAPTERS, endings: ACT3_ENDINGS } : catalog;
    const snap = snapObject(input, new Set(['chapters', 'endings']));
    if (!snap.ok) return { ok: false, errors: [snap.code], chapterCount: 0, endingCount: 0, verificationLevel: 'module' };
    if (snap.values.size !== 2) return { ok: false, errors: ['CATALOG_MISSING_SECTION'], chapterCount: 0, endingCount: 0, verificationLevel: 'module' };
    const chaptersSnap = snapArray(snap.values.get('chapters'), 20);
    const endingsSnap = snapArray(snap.values.get('endings'), 10);
    if (!chaptersSnap.ok || !endingsSnap.ok) {
      return { ok: false, errors: [chaptersSnap.ok ? endingsSnap.code : chaptersSnap.code], chapterCount: 0, endingCount: 0, verificationLevel: 'module' };
    }
    const errors = [];
    const chapters = chaptersSnap.values;
    const endings = endingsSnap.values;
    if (chapters.length !== 10) errors.push('CHAPTER_COUNT_NOT_10');
    if (endings.length !== 3) errors.push('ENDING_COUNT_NOT_3');

    const chapterIds = new Set();
    const choiceIds = new Set();
    const orders = new Set();
    chapters.forEach((raw, i) => {
      const s = snapObject(raw, new Set(['id', 'order', 'titleKo', 'locationKo', 'speakerKo', 'linesKo', 'choices', 'reward', 'nextChapterId', 'branch', 'requiresRecord']));
      if (!s.ok || s.values.size !== 11) { errors.push('CHAPTER_SHAPE:' + i); return; }
      const v = s.values;
      const id = v.get('id');
      const order = v.get('order');
      if (typeof id !== 'string' || !/^act3_ch(0[1-9]|10)$/.test(id)) errors.push('CHAPTER_ID:' + i);
      else if (chapterIds.has(id)) errors.push('DUPLICATE_CHAPTER:' + id);
      else chapterIds.add(id);
      if (!Number.isSafeInteger(order) || order < 1 || order > 10) errors.push('CHAPTER_ORDER:' + i);
      else if (orders.has(order)) errors.push('DUPLICATE_ORDER:' + order);
      else orders.add(order);
      if (typeof id === 'string' && Number.isSafeInteger(order)
        && id !== 'act3_ch' + String(order).padStart(2, '0')) errors.push('CHAPTER_ID_ORDER_MISMATCH:' + i);
      for (const k of ['titleKo', 'locationKo', 'speakerKo']) {
        if (!isKoreanText(v.get(k), 60)) errors.push('NON_KOREAN_NAME:' + k + ':' + i);
      }
      const lines = snapArray(v.get('linesKo'), 6);
      if (!lines.ok || lines.values.length < 1 || !lines.values.every((l) => isKoreanText(l, 200))) {
        errors.push('NON_KOREAN_LINES:' + i);
      }
      const choicesSnap = snapArray(v.get('choices'), 6);
      if (!choicesSnap.ok || choicesSnap.values.length !== 3) {
        errors.push('CHOICE_COUNT:' + i);
      } else {
        const axes = new Set();
        for (const rawChoice of choicesSnap.values) {
          const cs = snapObject(rawChoice, new Set(['id', 'labelKo', 'axis', 'points', 'responseKo']));
          if (!cs.ok || cs.values.size !== 5) { errors.push('CHOICE_SHAPE:' + i); continue; }
          const cv = cs.values;
          const cid = cv.get('id');
          if (typeof cid !== 'string' || !ID_RE.test(cid) || FORBIDDEN_KEYS.has(cid)) errors.push('CHOICE_ID:' + i);
          else if (choiceIds.has(cid)) errors.push('DUPLICATE_CHOICE:' + cid);
          else choiceIds.add(cid);
          if (!isKoreanText(cv.get('labelKo'), 80)) errors.push('NON_KOREAN_CHOICE_LABEL:' + i);
          if (!isKoreanText(cv.get('responseKo'), 200)) errors.push('NON_KOREAN_CHOICE_RESPONSE:' + i);
          if (!ENDING_AXES.includes(cv.get('axis'))) errors.push('CHOICE_AXIS:' + i);
          else axes.add(cv.get('axis'));
          const pts = cv.get('points');
          if (!Number.isSafeInteger(pts) || pts < 1 || pts > 2) errors.push('CHOICE_POINTS:' + i);
        }
        if (axes.size !== 3) errors.push('CHOICE_AXES_INCOMPLETE:' + i);
      }
      validateRewardShape(v.get('reward'), errors);
      const expectedNext = Number.isSafeInteger(order) && order < 10
        ? 'act3_ch' + String(order + 1).padStart(2, '0') : null;
      if (v.get('nextChapterId') !== expectedNext) errors.push('CHAPTER_CHAIN:' + i);
      if (order === 10) {
        if (v.get('requiresRecord') !== CANONICAL_FINAL_RECORD) errors.push('FINAL_REQUIRES_RECORD');
        if (v.get('branch') !== 'finale_branch') errors.push('FINAL_BRANCH');
      } else {
        if (v.get('requiresRecord') !== null) errors.push('NON_FINAL_REQUIRES_RECORD:' + i);
        if (v.get('branch') !== 'linear') errors.push('CHAPTER_BRANCH:' + i);
      }
    });
    for (let o = 1; o <= 10; o++) if (!orders.has(o)) errors.push('MISSING_ORDER:' + o);

    const endingIds = new Set();
    const endingAxes = new Set();
    endings.forEach((raw, i) => {
      const s = snapObject(raw, new Set(['id', 'axis', 'titleKo', 'summaryKo', 'linesKo', 'reward', 'requiresRecord']));
      if (!s.ok || s.values.size !== 7) { errors.push('ENDING_SHAPE:' + i); return; }
      const v = s.values;
      const id = v.get('id');
      if (typeof id !== 'string' || !/^ending_[a-z_]{1,40}$/.test(id)) errors.push('ENDING_ID:' + i);
      else if (endingIds.has(id)) errors.push('DUPLICATE_ENDING:' + id);
      else endingIds.add(id);
      if (!ENDING_AXES.includes(v.get('axis'))) errors.push('ENDING_AXIS:' + i);
      else if (endingAxes.has(v.get('axis'))) errors.push('DUPLICATE_ENDING_AXIS:' + i);
      else endingAxes.add(v.get('axis'));
      if (!isKoreanText(v.get('titleKo'), 60)) errors.push('NON_KOREAN_ENDING_TITLE:' + i);
      if (!isKoreanText(v.get('summaryKo'), 200)) errors.push('NON_KOREAN_ENDING_SUMMARY:' + i);
      const lines = snapArray(v.get('linesKo'), 6);
      if (!lines.ok || lines.values.length < 1 || !lines.values.every((l) => isKoreanText(l, 200))) {
        errors.push('NON_KOREAN_ENDING_LINES:' + i);
      }
      validateRewardShape(v.get('reward'), errors);
      if (v.get('requiresRecord') !== CANONICAL_FINAL_RECORD) errors.push('ENDING_REQUIRES_RECORD:' + i);
    });
    for (const axis of ENDING_AXES) if (!endingAxes.has(axis)) errors.push('MISSING_ENDING_AXIS:' + axis);

    return {
      ok: errors.length === 0, errors,
      chapterCount: chapters.length, endingCount: endings.length,
      verificationLevel: VERIFICATION_LEVELS.module,
      numbersAreTestHypotheses: true,
    };
  } catch {
    return { ok: false, errors: ['POLLUTED_INPUT'], chapterCount: 0, endingCount: 0, verificationLevel: 'module' };
  }
}

// ---------- 진행 상태 파싱 ----------
function parseStringArray(value, maxLength) {
  const snap = snapArray(value, maxLength);
  if (!snap.ok) return snap;
  for (const item of snap.values) {
    if (typeof item !== 'string' || item.length < 1 || item.length > 128) {
      return { ok: false, code: 'STRING_ENTRY_INVALID' };
    }
  }
  return snap;
}

// 영수증 분류: 정본 접두사만 인정, 타 시스템은 무시, 접두사 없는 완료 위조는 거부.
function classifyReceipts(receiptStrings) {
  const chapterReceipts = new Set();
  const endingReceipts = new Set();
  for (const r of receiptStrings) {
    if (!RECEIPT_RE.test(r)) return { ok: false, code: 'RECEIPT_MALFORMED' };
    if (r.startsWith(CHAPTER_RECEIPT_PREFIX)) {
      const id = r.slice(CHAPTER_RECEIPT_PREFIX.length);
      if (!CHAPTER_BY_ID.has(id)) return { ok: false, code: 'FORGED_RECEIPT' };
      if (chapterReceipts.has(id)) return { ok: false, code: 'DUPLICATE_RECEIPT' };
      chapterReceipts.add(id);
    } else if (r.startsWith(ENDING_RECEIPT_PREFIX)) {
      const id = r.slice(ENDING_RECEIPT_PREFIX.length);
      if (!ENDING_BY_ID.has(id)) return { ok: false, code: 'FORGED_RECEIPT' };
      if (endingReceipts.has(id)) return { ok: false, code: 'DUPLICATE_RECEIPT' };
      endingReceipts.add(id);
    } else if (
      r.includes('act3_finale') || r.includes('act3_ch') || r.includes('ending_')
      || [...CHAPTER_BY_ID.keys()].some((id) => r.includes(id))
    ) {
      return { ok: false, code: 'FORGED_RECEIPT_NO_PREFIX' };
    }
    // 그 외 타 시스템 영수증은 무시한다.
  }
  return { ok: true, chapterReceipts, endingReceipts };
}

function parseReceiptEntries(value) {
  const snap = snapArray(value, 1000);
  if (!snap.ok) return snap;
  const strings = [];
  for (const entry of snap.values) {
    if (typeof entry === 'string') { strings.push(entry); continue; }
    // 객체형 영수증은 receiptId 데이터 프로퍼티 하나만 허용(getter 미실행).
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return { ok: false, code: 'RECEIPT_ENTRY_INVALID' };
    const proto = Object.getPrototypeOf(entry);
    if (proto !== Object.prototype && proto !== null) return { ok: false, code: 'RECEIPT_ENTRY_INVALID' };
    const descriptors = Object.getOwnPropertyDescriptors(entry);
    const keys = Reflect.ownKeys(descriptors);
    if (keys.length !== 1 || keys[0] !== 'receiptId') return { ok: false, code: 'RECEIPT_ENTRY_INVALID' };
    const d = descriptors.receiptId;
    if (!('value' in d) || !d.enumerable || typeof d.value !== 'string') return { ok: false, code: 'RECEIPT_ENTRY_INVALID' };
    strings.push(d.value);
  }
  return { ok: true, values: strings };
}

function parseLedger(value) {
  const snap = snapArray(value, 10000);
  if (!snap.ok) return snap;
  if (snap.values.length > LEDGER_LIMIT) return { ok: false, code: 'LEDGER_OVER_LIMIT' };
  for (const entry of snap.values) {
    if (typeof entry === 'string') {
      if (!RECEIPT_RE.test(entry)) return { ok: false, code: 'LEDGER_ENTRY_INVALID' };
      continue;
    }
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return { ok: false, code: 'LEDGER_ENTRY_INVALID' };
    const proto = Object.getPrototypeOf(entry);
    if (proto !== Object.prototype && proto !== null) return { ok: false, code: 'LEDGER_ENTRY_INVALID' };
    const descriptors = Object.getOwnPropertyDescriptors(entry);
    for (const key of Reflect.ownKeys(descriptors)) {
      if (typeof key !== 'string' || FORBIDDEN_KEYS.has(key)) return { ok: false, code: 'LEDGER_ENTRY_INVALID' };
      const d = descriptors[key];
      if (!('value' in d) || !d.enumerable) return { ok: false, code: 'LEDGER_ENTRY_INVALID' };
      const v = d.value;
      if (typeof v === 'number' && !Number.isSafeInteger(v)) return { ok: false, code: 'LEDGER_ENTRY_INVALID' };
      if (typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean' && v !== null) {
        return { ok: false, code: 'LEDGER_ENTRY_INVALID' };
      }
      if (typeof v === 'string' && v.length > 128) return { ok: false, code: 'LEDGER_ENTRY_INVALID' };
    }
  }
  return { ok: true, count: snap.values.length };
}

function parseBalances(value) {
  const snap = snapObject(value, new Set(['gold', 'exp']));
  if (!snap.ok) return snap;
  if (snap.values.size !== 2) return { ok: false, code: 'BALANCES_MISSING_FIELD' };
  const gold = snap.values.get('gold');
  const exp = snap.values.get('exp');
  if (!isSafeNonNegativeInt(gold) || !isSafeNonNegativeInt(exp)) {
    return { ok: false, code: 'BALANCE_NOT_SAFE_INTEGER' };
  }
  return { ok: true, balances: { gold, exp } };
}

// completed/history/receipts/records 공통 검증. completed는 1..N 접두 체인이어야 한다.
function parseProgress(values) {
  const completedSnap = parseStringArray(values.get('completedChapterIds'), 10);
  if (!completedSnap.ok) return completedSnap;
  const completed = completedSnap.values;
  for (let i = 0; i < completed.length; i++) {
    if (completed[i] !== ACT3_CHAPTERS[i].id) return { ok: false, code: 'COMPLETED_NOT_PREFIX_CHAIN' };
  }
  const historySnap = snapArray(values.get('choiceHistory'), 10);
  if (!historySnap.ok) return historySnap;
  if (historySnap.values.length !== completed.length) return { ok: false, code: 'HISTORY_LENGTH_MISMATCH' };
  const history = [];
  const scores = { compassion: 0, sacrifice: 0, dominion: 0 };
  for (let i = 0; i < historySnap.values.length; i++) {
    const s = snapObject(historySnap.values[i], new Set(['chapterId', 'choiceId']));
    if (!s.ok) return s;
    if (s.values.size !== 2) return { ok: false, code: 'HISTORY_ENTRY_SHAPE' };
    const chapterId = s.values.get('chapterId');
    const choiceId = s.values.get('choiceId');
    if (chapterId !== completed[i]) return { ok: false, code: 'HISTORY_CHAPTER_MISMATCH' };
    const found = typeof choiceId === 'string' ? CHOICE_BY_ID.get(choiceId) : undefined;
    if (!found || found.chapter.id !== chapterId) return { ok: false, code: 'HISTORY_CHOICE_INVALID' };
    history.push({ chapterId, choiceId });
    scores[found.choice.axis] += found.choice.points;
  }
  const receiptsParsed = parseReceiptEntries(values.get('receipts'));
  if (!receiptsParsed.ok) return receiptsParsed;
  const classified = classifyReceipts(receiptsParsed.values);
  if (!classified.ok) return classified;
  // 완료와 영수증은 원자 저장 규격상 항상 함께 있어야 한다.
  for (const id of completed) {
    if (!classified.chapterReceipts.has(id)) return { ok: false, code: 'COMPLETED_WITHOUT_RECEIPT' };
  }
  for (const id of classified.chapterReceipts) {
    if (!completed.includes(id)) return { ok: false, code: 'RECEIPT_WITHOUT_COMPLETION' };
  }
  if (classified.endingReceipts.size > 0 && completed.length !== 10) {
    return { ok: false, code: 'ENDING_RECEIPT_BEFORE_FINALE' };
  }
  if (classified.endingReceipts.size > 1) return { ok: false, code: 'MULTIPLE_ENDING_RECEIPTS' };
  const recordsSnap = parseStringArray(values.get('records'), 1000);
  if (!recordsSnap.ok) return recordsSnap;
  const records = recordsSnap.values;
  const recordSet = new Set();
  for (const r of records) {
    if (!RECORD_RE.test(r)) return { ok: false, code: 'RECORD_MALFORMED' };
    if (recordSet.has(r)) return { ok: false, code: 'DUPLICATE_RECORD' };
    recordSet.add(r);
  }
  return {
    ok: true, completed, history, scores, records,
    hasFinalRecord: recordSet.has(CANONICAL_FINAL_RECORD),
    endingReceipts: classified.endingReceipts,
  };
}

const PROGRESS_KEYS = ['completedChapterIds', 'choiceHistory', 'receipts', 'records'];

export function validateProgress(input) {
  try {
    const snap = snapObject(input, new Set(PROGRESS_KEYS));
    if (!snap.ok) return fail(snap.code);
    if (snap.values.size !== PROGRESS_KEYS.length) return fail('MISSING_FIELD');
    const progress = parseProgress(snap.values);
    if (!progress.ok) return fail(progress.code);
    return {
      ok: true, completedCount: progress.completed.length,
      nextChapterId: progress.completed.length < 10 ? ACT3_CHAPTERS[progress.completed.length].id : null,
      scores: progress.scores, hasFinalRecord: progress.hasFinalRecord,
      grantsRecord: null, verificationLevel: VERIFICATION_LEVELS.module,
    };
  } catch {
    return fail('POLLUTED_INPUT');
  }
}

export function scoreChoiceHistory(choiceHistory) {
  try {
    const snap = snapArray(choiceHistory, 10);
    if (!snap.ok) return fail(snap.code);
    const scores = { compassion: 0, sacrifice: 0, dominion: 0 };
    for (let i = 0; i < snap.values.length; i++) {
      const s = snapObject(snap.values[i], new Set(['chapterId', 'choiceId']));
      if (!s.ok || s.values.size !== 2) return fail(s.ok ? 'HISTORY_ENTRY_SHAPE' : s.code);
      if (s.values.get('chapterId') !== ACT3_CHAPTERS[i].id) return fail('HISTORY_CHAPTER_MISMATCH');
      const found = CHOICE_BY_ID.get(s.values.get('choiceId'));
      if (!found || found.chapter.id !== ACT3_CHAPTERS[i].id) return fail('HISTORY_CHOICE_INVALID');
      scores[found.choice.axis] += found.choice.points;
    }
    return { ok: true, scores, totalChoices: snap.values.length, verificationLevel: 'module' };
  } catch {
    return fail('POLLUTED_INPUT');
  }
}

// 보상 지급 전 선검사: 장부 상한 + 안전정수 오버플로.
function precheckReward(ledgerCount, balances, reward) {
  if ((reward.gold > 0 || reward.exp > 0) && ledgerCount >= LEDGER_LIMIT) {
    return { ok: false, code: 'LEDGER_FULL' };
  }
  if (balances.gold + reward.gold > Number.MAX_SAFE_INTEGER
    || balances.exp + reward.exp > Number.MAX_SAFE_INTEGER) {
    return { ok: false, code: 'BALANCE_OVERFLOW' };
  }
  return { ok: true };
}

function atomicSaveSpec(receiptKey, writes) {
  return {
    atomic: true,
    mode: 'single_transaction',
    receiptKey,
    writes,
    rollbackOnFailure: true,
    grantsRecord: null,
    createsRecord: false,
  };
}

export function planChapterComplete(input) {
  try {
    const allowed = new Set(['chapterId', 'choiceId', ...PROGRESS_KEYS, 'ledger', 'balances']);
    const snap = snapObject(input, allowed);
    if (!snap.ok) return fail(snap.code);
    if (snap.values.size !== allowed.size) return fail('MISSING_FIELD');
    const chapterId = snap.values.get('chapterId');
    const choiceId = snap.values.get('choiceId');
    if (typeof chapterId !== 'string' || FORBIDDEN_KEYS.has(chapterId) || !CHAPTER_BY_ID.has(chapterId)) {
      return fail('CHAPTER_UNKNOWN');
    }
    const chapter = CHAPTER_BY_ID.get(chapterId);
    const found = typeof choiceId === 'string' ? CHOICE_BY_ID.get(choiceId) : undefined;
    if (!found || found.chapter.id !== chapterId) return fail('CHOICE_INVALID');
    const progress = parseProgress(snap.values);
    if (!progress.ok) return fail(progress.code);
    const ledger = parseLedger(snap.values.get('ledger'));
    if (!ledger.ok) return fail(ledger.code);
    const balancesParsed = parseBalances(snap.values.get('balances'));
    if (!balancesParsed.ok) return fail(balancesParsed.code);
    const balances = balancesParsed.balances;
    const receiptKey = CHAPTER_RECEIPT_PREFIX + chapterId;

    // 멱등: 이미 완료(영수증 동반 확인됨)면 보상 0, 선택 변경은 거부.
    if (progress.completed.includes(chapterId)) {
      const prior = progress.history[chapter.order - 1];
      if (!prior || prior.choiceId !== choiceId) return fail('CHOICE_ALREADY_LOCKED');
      return {
        ok: true, status: 'already_completed', chapterId, choiceId, receiptKey,
        reward: { gold: 0, exp: 0 }, grantsRecord: null,
        completedCount: progress.completed.length,
        nextChapterId: progress.completed.length < 10 ? ACT3_CHAPTERS[progress.completed.length].id : null,
        endingEligible: progress.completed.length === 10,
        scores: progress.scores,
        nextRecords: [...progress.records],
        saveSpec: atomicSaveSpec(receiptKey, []),
        verificationLevel: VERIFICATION_LEVELS.module, numbersAreTestHypotheses: true,
      };
    }
    if (chapter.order !== progress.completed.length + 1) return fail('CHAPTER_OUT_OF_ORDER');
    if (chapter.requiresRecord && !progress.hasFinalRecord) {
      // 별칭 기록은 대체 불가. 기록은 생성하지 않는다.
      return { ...fail('FINAL_RECORD_MISSING', '정본 기록이 없어 최종 챕터를 완료할 수 없습니다.'), chapterId, receiptKey };
    }
    const reward = { gold: chapter.reward.gold, exp: chapter.reward.exp };
    const pre = precheckReward(ledger.count, balances, reward);
    if (!pre.ok) return fail(pre.code);
    const scoresAfter = { ...progress.scores };
    scoresAfter[found.choice.axis] += found.choice.points;
    const completedCount = progress.completed.length + 1;
    return {
      ok: true, status: 'planned', chapterId, choiceId, receiptKey,
      reward, grantsRecord: null,
      completedCount,
      nextChapterId: completedCount < 10 ? ACT3_CHAPTERS[completedCount].id : null,
      endingEligible: completedCount === 10,
      scores: scoresAfter,
      nextCompletedChapterIds: [...progress.completed, chapterId],
      nextChoiceHistory: [...progress.history, { chapterId, choiceId }],
      nextBalances: { gold: balances.gold + reward.gold, exp: balances.exp + reward.exp },
      nextRecords: [...progress.records], // 기록 생성 없음
      saveSpec: atomicSaveSpec(receiptKey, [
        { type: 'append_receipt', receiptKey },
        { type: 'append_completed_chapter', chapterId },
        { type: 'append_choice_history', chapterId, choiceId },
        { type: 'append_ledger_entry', receiptKey, gold: reward.gold, exp: reward.exp },
        { type: 'apply_balances', goldDelta: reward.gold, expDelta: reward.exp },
      ]),
      verificationLevel: VERIFICATION_LEVELS.module, numbersAreTestHypotheses: true,
    };
  } catch {
    return fail('POLLUTED_INPUT');
  }
}

function determineEnding(scores) {
  let best = null;
  for (const ending of ACT3_ENDINGS) {
    const score = scores[ending.axis];
    if (!best || score > best.score
      || (score === best.score && TIE_PRIORITY[ending.axis] > TIE_PRIORITY[best.ending.axis])) {
      best = { ending, score };
    }
  }
  return best.ending;
}

export function planEnding(input) {
  try {
    const allowed = new Set([...PROGRESS_KEYS, 'ledger', 'balances']);
    const snap = snapObject(input, allowed);
    if (!snap.ok) return fail(snap.code);
    if (snap.values.size !== allowed.size) return fail('MISSING_FIELD');
    const progress = parseProgress(snap.values);
    if (!progress.ok) return fail(progress.code);
    const ledger = parseLedger(snap.values.get('ledger'));
    if (!ledger.ok) return fail(ledger.code);
    const balancesParsed = parseBalances(snap.values.get('balances'));
    if (!balancesParsed.ok) return fail(balancesParsed.code);
    const balances = balancesParsed.balances;
    if (progress.completed.length !== 10) return fail('FINALE_INCOMPLETE');
    if (!progress.hasFinalRecord) {
      return fail('FINAL_RECORD_MISSING', '정본 기록이 없어 엔딩을 판정할 수 없습니다.');
    }
    const ending = determineEnding(progress.scores);
    const receiptKey = ENDING_RECEIPT_PREFIX + ending.id;
    if (progress.endingReceipts.size === 1) {
      const existing = [...progress.endingReceipts][0];
      if (existing !== ending.id) return fail('ENDING_CONFLICT');
      return {
        ok: true, status: 'already_recorded', endingId: ending.id, axis: ending.axis,
        titleKo: ending.titleKo, receiptKey, reward: { gold: 0, exp: 0 },
        grantsRecord: null, scores: progress.scores,
        nextRecords: [...progress.records],
        saveSpec: atomicSaveSpec(receiptKey, []),
        verificationLevel: VERIFICATION_LEVELS.module, numbersAreTestHypotheses: true,
      };
    }
    const reward = { gold: ending.reward.gold, exp: ending.reward.exp };
    const pre = precheckReward(ledger.count, balances, reward);
    if (!pre.ok) return fail(pre.code);
    return {
      ok: true, status: 'planned', endingId: ending.id, axis: ending.axis,
      titleKo: ending.titleKo, summaryKo: ending.summaryKo, linesKo: [...ending.linesKo],
      receiptKey, reward, grantsRecord: null, scores: progress.scores,
      nextBalances: { gold: balances.gold + reward.gold, exp: balances.exp + reward.exp },
      nextRecords: [...progress.records], // 기록 생성 없음
      saveSpec: atomicSaveSpec(receiptKey, [
        { type: 'append_receipt', receiptKey },
        { type: 'append_ledger_entry', receiptKey, gold: reward.gold, exp: reward.exp },
        { type: 'apply_balances', goldDelta: reward.gold, expDelta: reward.exp },
      ]),
      verificationLevel: VERIFICATION_LEVELS.module, numbersAreTestHypotheses: true,
    };
  } catch {
    return fail('POLLUTED_INPUT');
  }
}
