// BBB1: 1막 핵심 컷신 4종 카메라 무빙/자막/대사 스크립트 팩 (독립 데이터 모듈)
// 순수 입력->반환, DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실렌더·실기기는 미검증.
// 기존 dungeon3d.js/index.html 수정 없이, 본편은 planCutscene 결과를 재생기로 소비하는 계약이다.

export const VERIFICATION_LEVELS = Object.freeze({
  MODULE: 'module-qa-only',
  INTEGRATION: 'main-integration-unverified',
  DEVICE: 'real-device-unverified',
});

export const SPEAKERS = Object.freeze({
  narrator: '내레이션',
  choco_goddess: '초코 여신',
  hero: '영웅',
  guild_captain: '길드 대장',
  town_elder: '마을 장로',
  azgoras: '아즈고라스',
});

export const CAMERA_MOVES = Object.freeze([
  'static', 'dolly_in', 'dolly_out', 'pan_left', 'pan_right',
  'crane_up', 'crane_down', 'orbit', 'shake', 'fade_black',
]);

export const FOCALS = Object.freeze([
  'hero', 'choco_goddess', 'ashen_gate', 'catacomb_seal', 'azgoras',
  'town_square', 'guild_banner', 'abyss_altar',
]);

export const FX_CUES = Object.freeze([
  'none', 'golden_light', 'ash_fall', 'seal_crack', 'ember_burst',
  'bell_toll', 'gate_open', 'dark_mist',
]);

const MAX_BEATS = 12;
const MAX_TOTAL_SEC = 90;
const MAX_LINE_CHARS = 70;
const MAX_SUBTITLE_CHARS = 46;
const HANGUL = /[가-힣]/;

function beat(id, atSec, durSec, cameraMove, focal, fov, speaker, lineKo, subtitleKo, fxCue) {
  return Object.freeze({
    id, atSec, durSec, cameraMove, focal, fov, speaker, lineKo, subtitleKo, fxCue,
  });
}

export const CUTSCENES = Object.freeze([
  Object.freeze({
    id: 'choco_goddess_descent',
    titleKo: '초코 여신 강림',
    triggerRecord: 'story:act1_intro_start',
    completionRecord: 'cutscene:choco_goddess_descent:seen',
    skippableAfterFirstView: true,
    beats: Object.freeze([
      beat('descent_01', 0, 4, 'crane_down', 'town_square', 55, 'narrator', '잿빛 하늘 아래, 아르덴의 종이 울음을 멈췄다.', '아르덴, 잿빛 하늘', 'ash_fall'),
      beat('descent_02', 4, 4, 'dolly_in', 'hero', 48, 'hero', '하늘이… 갈라지고 있어?', '하늘이 갈라진다', 'golden_light'),
      beat('descent_03', 8, 5, 'crane_up', 'choco_goddess', 42, 'choco_goddess', '작은 영웅아, 어둠이 이 땅의 이름을 지우려 한다.', '초코 여신의 강림', 'golden_light'),
      beat('descent_04', 13, 5, 'orbit', 'choco_goddess', 45, 'choco_goddess', '피의 회랑 깊은 곳, 봉인이 먼저 울고 있구나.', '피의 회랑의 봉인', 'ember_burst'),
      beat('descent_05', 18, 4, 'dolly_in', 'hero', 46, 'hero', '제가 가겠습니다. 아르덴은 무너지지 않아요.', '영웅의 맹세', 'none'),
      beat('descent_06', 22, 4, 'fade_black', 'town_square', 55, 'narrator', '그날, 한 사람의 출정이 도시의 운명이 되었다.', '출정의 서막', 'bell_toll'),
    ]),
  }),
  Object.freeze({
    id: 'ashen_gate_departure',
    titleKo: '잿빛 성문 출정',
    triggerRecord: 'quest:act1_departure_accepted',
    completionRecord: 'cutscene:ashen_gate_departure:seen',
    skippableAfterFirstView: true,
    beats: Object.freeze([
      beat('gate_01', 0, 4, 'pan_right', 'ashen_gate', 58, 'narrator', '새벽, 잿빛 성문 앞에 길드의 깃발이 올랐다.', '잿빛 성문, 새벽', 'ash_fall'),
      beat('gate_02', 4, 4, 'dolly_in', 'guild_banner', 50, 'guild_captain', '문 너머는 황무지다. 돌아올 길은 네가 만들어라.', '길드 대장의 당부', 'none'),
      beat('gate_03', 8, 4, 'static', 'hero', 47, 'town_elder', '아이야, 소금 한 줌과 용기 한 줌이면 길은 열린단다.', '마을 장로의 축복', 'none'),
      beat('gate_04', 12, 5, 'crane_up', 'ashen_gate', 60, 'narrator', '육중한 성문이, 오랜 침묵을 깨고 열리기 시작했다.', '성문이 열린다', 'gate_open'),
      beat('gate_05', 17, 4, 'dolly_out', 'hero', 52, 'hero', '다녀오겠습니다. 반드시, 모두의 이름으로.', '출정', 'bell_toll'),
      beat('gate_06', 21, 3, 'fade_black', 'ashen_gate', 58, 'narrator', '영웅의 발자국이 황무지의 첫 지도가 되었다.', '황무지로', 'ash_fall'),
    ]),
  }),
  Object.freeze({
    id: 'catacomb_seal_release',
    titleKo: '카타콤 봉인 해제',
    triggerRecord: 'dungeon:catacomb_seal_reached',
    completionRecord: 'cutscene:catacomb_seal_release:seen',
    skippableAfterFirstView: false,
    beats: Object.freeze([
      beat('seal_01', 0, 4, 'dolly_in', 'catacomb_seal', 44, 'narrator', '카타콤 가장 깊은 곳, 봉인의 문양이 숨을 쉬고 있었다.', '카타콤의 봉인', 'dark_mist'),
      beat('seal_02', 4, 4, 'static', 'hero', 46, 'hero', '여신께서 말씀하신 울음이… 바로 여기야.', '봉인의 울음', 'none'),
      beat('seal_03', 8, 5, 'shake', 'catacomb_seal', 48, 'narrator', '손끝이 닿자, 천 년의 금이 빛을 토해 냈다.', '봉인에 금이 간다', 'seal_crack'),
      beat('seal_04', 13, 5, 'orbit', 'abyss_altar', 50, 'choco_goddess', '조심하렴. 봉인 너머의 것은 네 이름을 알고 있다.', '여신의 경고', 'golden_light'),
      beat('seal_05', 18, 4, 'dolly_out', 'catacomb_seal', 55, 'hero', '알고 있다면, 더는 숨지 못하게 하겠어.', '결의', 'ember_burst'),
      beat('seal_06', 22, 4, 'fade_black', 'abyss_altar', 52, 'narrator', '봉인이 풀리며, 심연의 제단이 모습을 드러냈다.', '심연의 제단', 'dark_mist'),
    ]),
  }),
  Object.freeze({
    id: 'azgoras_arrival',
    titleKo: '아즈고라스 등장',
    triggerRecord: 'boss:azgoras_encounter_start',
    completionRecord: 'cutscene:azgoras_arrival:seen',
    skippableAfterFirstView: true,
    beats: Object.freeze([
      beat('azgoras_01', 0, 4, 'pan_left', 'abyss_altar', 56, 'narrator', '제단의 불꽃이 거꾸로 타오르기 시작했다.', '거꾸로 타는 불꽃', 'dark_mist'),
      beat('azgoras_02', 4, 4, 'shake', 'abyss_altar', 54, 'hero', '이 기척은… 여태 만난 것들과 달라!', '압도적인 기척', 'ember_burst'),
      beat('azgoras_03', 8, 5, 'crane_up', 'azgoras', 40, 'azgoras', '작은 이름이여, 네 맹세는 내 제단에 바쳐질 것이다.', '아즈고라스 등장', 'dark_mist'),
      beat('azgoras_04', 13, 5, 'orbit', 'azgoras', 44, 'azgoras', '아르덴의 종도, 여신의 빛도 여기 닿지 못한다.', '심연의 선언', 'ember_burst'),
      beat('azgoras_05', 18, 4, 'dolly_in', 'hero', 45, 'hero', '닿지 못한다면, 내가 빛을 들고 가겠어!', '영웅의 응수', 'golden_light'),
      beat('azgoras_06', 22, 3, 'static', 'azgoras', 48, 'narrator', '1막의 운명을 가를 전투가, 지금 시작된다.', '결전 개시', 'bell_toll'),
    ]),
  }),
]);

// --- descriptor 전용 스냅샷: getter를 실행하지 않고 오염 입력을 fail-closed로 거른다 ---
function snapshot(value, depth = 0) {
  if (depth > 6) return undefined;
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (Array.isArray(value)) {
    const out = [];
    for (let i = 0; i < value.length; i += 1) {
      const d = Object.getOwnPropertyDescriptor(value, i);
      if (!d || !('value' in d)) return undefined; // sparse/accessor 거부
      const v = snapshot(d.value, depth + 1);
      if (v === undefined && d.value !== undefined) return undefined;
      out.push(v);
    }
    return out;
  }
  if (typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value)) {
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !('value' in d)) return undefined;
      const v = snapshot(d.value, depth + 1);
      if (v === undefined && d.value !== undefined) return undefined;
      out[key] = v;
    }
    // 비열거 접근자도 거부
    for (const key of Object.getOwnPropertyNames(value)) {
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (d && !('value' in d)) return undefined;
    }
    return out;
  }
  return undefined;
}

function isPlainRecord(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function exactKeys(obj, keys) {
  const ks = Object.keys(obj);
  return ks.length === keys.length && keys.every((k) => Object.hasOwn(obj, k));
}

const BEAT_KEYS = ['id', 'atSec', 'durSec', 'cameraMove', 'focal', 'fov', 'speaker', 'lineKo', 'subtitleKo', 'fxCue'];
const CUTSCENE_KEYS = ['id', 'titleKo', 'triggerRecord', 'completionRecord', 'skippableAfterFirstView', 'beats'];
const ID_RE = /^[a-z][a-z0-9_]{2,47}$/;
const RECORD_RE = /^[a-z]+:[a-z0-9_:]{2,63}$/;

function validateBeat(raw) {
  const b = snapshot(raw);
  if (!isPlainRecord(b) || !exactKeys(b, BEAT_KEYS)) return false;
  if (typeof b.id !== 'string' || !ID_RE.test(b.id)) return false;
  if (!Number.isFinite(b.atSec) || b.atSec < 0 || b.atSec > MAX_TOTAL_SEC) return false;
  if (!Number.isFinite(b.durSec) || b.durSec < 1 || b.durSec > 10) return false;
  if (b.atSec + b.durSec > MAX_TOTAL_SEC) return false;
  if (!CAMERA_MOVES.includes(b.cameraMove)) return false;
  if (!FOCALS.includes(b.focal)) return false;
  if (!Number.isFinite(b.fov) || b.fov < 30 || b.fov > 70) return false;
  if (!Object.hasOwn(SPEAKERS, b.speaker)) return false;
  if (typeof b.lineKo !== 'string' || !HANGUL.test(b.lineKo) || b.lineKo.length > MAX_LINE_CHARS) return false;
  if (typeof b.subtitleKo !== 'string' || !HANGUL.test(b.subtitleKo) || b.subtitleKo.length > MAX_SUBTITLE_CHARS) return false;
  if (!FX_CUES.includes(b.fxCue)) return false;
  return true;
}

export function validateCutscene(raw) {
  const c = snapshot(raw);
  if (!isPlainRecord(c) || !exactKeys(c, CUTSCENE_KEYS)) return { ok: false, reason: 'shape' };
  if (typeof c.id !== 'string' || !ID_RE.test(c.id)) return { ok: false, reason: 'id' };
  if (typeof c.titleKo !== 'string' || !HANGUL.test(c.titleKo) || c.titleKo.length > 24) return { ok: false, reason: 'title' };
  if (typeof c.triggerRecord !== 'string' || !RECORD_RE.test(c.triggerRecord)) return { ok: false, reason: 'trigger' };
  if (c.completionRecord !== `cutscene:${c.id}:seen`) return { ok: false, reason: 'completion_record' };
  if (typeof c.skippableAfterFirstView !== 'boolean') return { ok: false, reason: 'skippable' };
  if (!Array.isArray(c.beats) || c.beats.length < 3 || c.beats.length > MAX_BEATS) return { ok: false, reason: 'beats' };
  const beatIds = new Set();
  let prevEnd = 0;
  for (let i = 0; i < c.beats.length; i += 1) {
    const b = c.beats[i];
    if (!validateBeat(b)) return { ok: false, reason: `beat_${i}` };
    if (beatIds.has(b.id)) return { ok: false, reason: 'beat_duplicate' };
    beatIds.add(b.id);
    if (i === 0 && b.atSec !== 0) return { ok: false, reason: 'first_at' };
    if (b.atSec < prevEnd) return { ok: false, reason: 'overlap' }; // 겹침/역행 금지, 간격은 허용
    prevEnd = b.atSec + b.durSec;
  }
  if (prevEnd > MAX_TOTAL_SEC) return { ok: false, reason: 'total' };
  return { ok: true, totalSec: prevEnd, beatCount: c.beats.length };
}

export function validateCatalog(raw = CUTSCENES) {
  const list = snapshot(raw);
  if (!Array.isArray(list) || list.length !== 4) return { ok: false, reason: 'count' };
  const ids = new Set();
  const triggers = new Set();
  for (const c of list) {
    const v = validateCutscene(c);
    if (!v.ok) return { ok: false, reason: v.reason };
    if (ids.has(c.id) || triggers.has(c.triggerRecord)) return { ok: false, reason: 'duplicate' };
    ids.add(c.id);
    triggers.add(c.triggerRecord);
  }
  return { ok: true, count: list.length };
}

export function getCutscene(id) {
  if (typeof id !== 'string') return null;
  return CUTSCENES.find((c) => c.id === id) || null;
}

export function listCutscenes() {
  return CUTSCENES.map((c) => ({ id: c.id, titleKo: c.titleKo, triggerRecord: c.triggerRecord }));
}

// 재생 계획: 트리거 기록이 실제로 있을 때만, 완료 기록이 있으면 재시청(skippable) 규격으로 분리.
// 완료 기록 저장은 본편이 completionRecord를 원자 저장해야 하며, 이 모듈은 지급/저장을 하지 않는다.
export function planCutscene(rawInput) {
  const input = snapshot(rawInput);
  if (!isPlainRecord(input) || !exactKeys(input, ['cutsceneId', 'records'])) {
    return { ok: false, reason: 'shape' };
  }
  const cutscene = getCutscene(input.cutsceneId);
  if (!cutscene) return { ok: false, reason: 'unknown_cutscene' };
  if (!Array.isArray(input.records) || input.records.length > 512) return { ok: false, reason: 'records' };
  const records = new Set();
  for (const r of input.records) {
    if (typeof r !== 'string' || !RECORD_RE.test(r)) return { ok: false, reason: 'record_shape' };
    records.add(r);
  }
  if (!records.has(cutscene.triggerRecord)) return { ok: false, reason: 'trigger_missing' };
  const alreadySeen = records.has(cutscene.completionRecord);
  const v = validateCutscene(cutscene);
  return {
    ok: true,
    cutsceneId: cutscene.id,
    titleKo: cutscene.titleKo,
    totalSec: v.totalSec,
    alreadySeen,
    skippable: alreadySeen && cutscene.skippableAfterFirstView,
    completionRecordToSaveAtomically: alreadySeen ? null : cutscene.completionRecord,
    steps: cutscene.beats.map((b) => ({
      beatId: b.id,
      startSec: b.atSec,
      endSec: b.atSec + b.durSec,
      cameraMove: b.cameraMove,
      focal: b.focal,
      fov: b.fov,
      speaker: b.speaker,
      speakerKo: SPEAKERS[b.speaker],
      lineKo: b.lineKo,
      subtitleKo: b.subtitleKo,
      fxCue: b.fxCue,
    })),
    verification: VERIFICATION_LEVELS.MODULE,
  };
}

// 건너뛰기 계획: 처음 보는 컷신은 건너뛸 수 없고, 재시청 + 허용 컷신만 가능하다.
export function planSkip(rawInput) {
  const input = snapshot(rawInput);
  if (!isPlainRecord(input) || !exactKeys(input, ['cutsceneId', 'records', 'elapsedSec'])) {
    return { ok: false, reason: 'shape' };
  }
  if (!Number.isFinite(input.elapsedSec) || input.elapsedSec < 0 || input.elapsedSec > MAX_TOTAL_SEC) {
    return { ok: false, reason: 'elapsed' };
  }
  const plan = planCutscene({ cutsceneId: input.cutsceneId, records: input.records });
  if (!plan.ok) return plan;
  if (!plan.skippable) return { ok: false, reason: 'not_skippable', alreadySeen: plan.alreadySeen };
  return { ok: true, cutsceneId: plan.cutsceneId, jumpToSec: plan.totalSec, completionRecordToSaveAtomically: null };
}
