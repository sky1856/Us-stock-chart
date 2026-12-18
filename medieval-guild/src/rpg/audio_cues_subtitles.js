// audio_cues_subtitles.js — 순수 데이터/함수 모듈 (본체 무수정, 별도 PR용)
//
// 목적:
//  1) Web Audio 신스가 바로 읽을 수 있는 이벤트별 음향 파라미터 프리셋
//     (주파수·파형·엔벨로프·duration·gain 등). 이 모듈은 소리를 내지 않고
//     파라미터만 반환한다. 실제 재생은 호출 측 신스의 몫이다.
//  2) 1~3막 컷신 및 보스 조우/광폭화 자막 타임라인 데이터와 선택기.
//     시각 t(초)를 넣으면 그 순간 활성 자막을 반환한다.
//
// 규칙:
//  - 순수 함수만. 외부 상태 저장 없음, 입력 무변경(반환값은 복사본).
//  - 미지 이벤트/막/시각에도 throw 없이 fallback 또는 빈 결과 반환.
//    새 콘텐츠가 없어도 플레이가 멈추지 않는 것이 기준이다.
//  - 난수가 필요한 선택기는 함수형 rng 또는 { next() } 객체 양쪽 호환.

const WAVEFORMS = ['sine', 'square', 'sawtooth', 'triangle'];
const FILTER_TYPES = ['lowpass', 'highpass', 'bandpass', 'none'];

export const AUDIO_CUE_CATEGORIES = Object.freeze([
  'combat', 'boss', 'loot', 'enhance', 'achievement', 'ui',
]);

// 유효 범위 (검증/클램프 기준)
export const AUDIO_CUE_RANGES = Object.freeze({
  frequency: Object.freeze({ min: 20, max: 20000 }),
  gain: Object.freeze({ min: 0, max: 1 }),
  duration: Object.freeze({ min: 0.01, max: 10 }),
  attack: Object.freeze({ min: 0, max: 5 }),
  decay: Object.freeze({ min: 0, max: 5 }),
  sustain: Object.freeze({ min: 0, max: 1 }), // sustain은 레벨(0~1)
  release: Object.freeze({ min: 0, max: 5 }),
  detuneCents: Object.freeze({ min: -1200, max: 1200 }),
  pan: Object.freeze({ min: -1, max: 1 }),
  filterFrequency: Object.freeze({ min: 20, max: 20000 }),
});

function preset(id, category, labelKo, waveform, frequency, frequencyEnd,
  attack, decay, sustain, release, duration, gain, extra) {
  const e = extra || {};
  return Object.freeze({
    id,
    event: id,
    category,
    labelKo,
    waveform,
    frequency,
    frequencyEnd,
    detuneCents: e.detuneCents ?? 0,
    envelope: Object.freeze({ attack, decay, sustain, release }),
    duration,
    gain,
    pan: e.pan ?? 0,
    filterType: e.filterType ?? 'lowpass',
    filterFrequency: e.filterFrequency ?? 8000,
  });
}

// 36종 프리셋. attack+decay+release <= duration 을 지킨다.
export const AUDIO_CUE_PRESETS = Object.freeze([
  // --- 전투 (combat) ---
  preset('swing', 'combat', '무기 휘두르기', 'sawtooth', 900, 300, 0.01, 0.08, 0.2, 0.06, 0.18, 0.25, { filterType: 'bandpass', filterFrequency: 1800 }),
  preset('hit_light', 'combat', '가벼운 타격', 'square', 220, 140, 0.005, 0.05, 0.3, 0.04, 0.12, 0.4),
  preset('hit_heavy', 'combat', '무거운 타격', 'square', 130, 60, 0.005, 0.12, 0.4, 0.1, 0.3, 0.6, { filterFrequency: 1200 }),
  preset('crit', 'combat', '치명타', 'sawtooth', 1400, 2400, 0.005, 0.1, 0.5, 0.12, 0.32, 0.55, { filterFrequency: 12000 }),
  preset('miss', 'combat', '빗나감', 'sine', 700, 500, 0.01, 0.06, 0.15, 0.05, 0.15, 0.18, { filterType: 'bandpass', filterFrequency: 1000 }),
  preset('dodge', 'combat', '회피', 'triangle', 500, 950, 0.01, 0.07, 0.25, 0.06, 0.18, 0.3),
  preset('block', 'combat', '막기', 'square', 340, 260, 0.003, 0.06, 0.35, 0.05, 0.14, 0.45, { filterFrequency: 2500 }),
  preset('player_hurt', 'combat', '플레이어 피격', 'sawtooth', 280, 120, 0.005, 0.1, 0.4, 0.1, 0.28, 0.5, { filterFrequency: 2000 }),
  preset('enemy_death', 'combat', '적 처치', 'triangle', 420, 70, 0.01, 0.18, 0.2, 0.16, 0.45, 0.5),
  preset('skill_cast', 'combat', '스킬 시전', 'sine', 520, 1040, 0.04, 0.12, 0.6, 0.1, 0.4, 0.4, { filterFrequency: 6000 }),
  preset('skill_explosion', 'combat', '스킬 폭발', 'sawtooth', 160, 40, 0.01, 0.3, 0.3, 0.3, 0.8, 0.7, { filterFrequency: 900 }),
  preset('heal', 'combat', '회복', 'sine', 660, 990, 0.05, 0.15, 0.7, 0.2, 0.6, 0.35, { filterFrequency: 5000 }),
  // --- 보스 (boss) ---
  preset('boss_encounter', 'boss', '보스 조우', 'sawtooth', 98, 65, 0.08, 0.4, 0.8, 0.5, 1.6, 0.75, { filterFrequency: 700 }),
  preset('boss_roar', 'boss', '보스 포효', 'sawtooth', 180, 90, 0.05, 0.35, 0.85, 0.4, 1.2, 0.8, { detuneCents: -50, filterFrequency: 1100 }),
  preset('boss_slam', 'boss', '보스 내려찍기', 'square', 90, 35, 0.005, 0.25, 0.5, 0.35, 0.9, 0.85, { filterFrequency: 600 }),
  preset('boss_enrage', 'boss', '보스 광폭화', 'sawtooth', 220, 440, 0.03, 0.3, 0.9, 0.4, 1.1, 0.8, { detuneCents: 30, filterFrequency: 3000 }),
  preset('boss_phase', 'boss', '보스 페이즈 전환', 'triangle', 330, 660, 0.06, 0.25, 0.7, 0.35, 1.0, 0.6),
  preset('boss_defeat', 'boss', '보스 처치', 'triangle', 523, 1046, 0.05, 0.3, 0.8, 0.6, 1.5, 0.65, { filterFrequency: 7000 }),
  // --- 파밍 (loot) ---
  preset('loot_common', 'loot', '일반 전리품', 'sine', 880, 880, 0.01, 0.08, 0.4, 0.08, 0.22, 0.3),
  preset('loot_rare', 'loot', '희귀 전리품', 'triangle', 988, 1318, 0.01, 0.12, 0.6, 0.14, 0.38, 0.42),
  preset('loot_epic', 'loot', '영웅 전리품', 'triangle', 1046, 1568, 0.015, 0.16, 0.7, 0.2, 0.55, 0.5),
  preset('loot_legendary', 'loot', '전설 전리품', 'sine', 1175, 1760, 0.02, 0.25, 0.85, 0.45, 1.0, 0.6, { filterFrequency: 10000 }),
  preset('gold_pickup', 'loot', '금화 획득', 'square', 1568, 2093, 0.003, 0.05, 0.3, 0.05, 0.14, 0.28, { filterFrequency: 12000 }),
  preset('chest_open', 'loot', '상자 열기', 'triangle', 392, 587, 0.04, 0.18, 0.6, 0.22, 0.65, 0.45),
  preset('material_pickup', 'loot', '재료 획득', 'sine', 740, 740, 0.01, 0.06, 0.35, 0.06, 0.18, 0.25),
  // --- 강화 (enhance) ---
  preset('enhance_start', 'enhance', '강화 시작', 'triangle', 440, 660, 0.03, 0.15, 0.65, 0.12, 0.45, 0.4),
  preset('enhance_success', 'enhance', '강화 성공', 'triangle', 784, 1175, 0.01, 0.18, 0.75, 0.25, 0.65, 0.55),
  preset('enhance_great', 'enhance', '강화 대성공', 'sine', 988, 1976, 0.015, 0.25, 0.9, 0.4, 0.95, 0.62, { filterFrequency: 11000 }),
  preset('enhance_fail', 'enhance', '강화 실패', 'sawtooth', 330, 165, 0.01, 0.18, 0.4, 0.2, 0.55, 0.45, { filterFrequency: 1800 }),
  // --- 업적/성장 (achievement) ---
  preset('achievement_unlock', 'achievement', '업적 달성', 'triangle', 880, 1320, 0.02, 0.2, 0.8, 0.35, 0.85, 0.55),
  preset('level_up', 'achievement', '레벨업', 'triangle', 659, 1318, 0.03, 0.25, 0.85, 0.4, 1.0, 0.6),
  preset('quest_complete', 'achievement', '퀘스트 완료', 'sine', 784, 1046, 0.02, 0.18, 0.75, 0.3, 0.75, 0.5),
  // --- UI/시스템 (ui) ---
  preset('ui_click', 'ui', 'UI 클릭', 'sine', 1200, 1200, 0.002, 0.03, 0.25, 0.03, 0.08, 0.2),
  preset('ui_confirm', 'ui', 'UI 확인', 'sine', 880, 1175, 0.005, 0.07, 0.5, 0.07, 0.2, 0.3),
  preset('ui_error', 'ui', 'UI 오류', 'square', 220, 185, 0.005, 0.1, 0.45, 0.08, 0.25, 0.35, { filterFrequency: 1600 }),
  preset('fallback', 'ui', '기본음(미지 이벤트)', 'sine', 660, 660, 0.01, 0.06, 0.3, 0.06, 0.18, 0.22),
]);

const PRESET_BY_ID = new Map(AUDIO_CUE_PRESETS.map((p) => [p.id, p]));

function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}
function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}
function clonePreset(p) {
  return { ...p, envelope: { ...p.envelope } };
}

// 이벤트 id로 프리셋 복사본 반환. 미지/잘못된 입력은 fallback 프리셋
// (isFallback:true, requestedEvent 기록) — throw 없음.
export function getAudioCue(eventId) {
  const key = typeof eventId === 'string' ? eventId.trim() : '';
  const found = PRESET_BY_ID.get(key);
  if (found) return { ...clonePreset(found), isFallback: false };
  const fb = clonePreset(PRESET_BY_ID.get('fallback'));
  return { ...fb, isFallback: true, requestedEvent: key || null };
}

export function hasAudioCue(eventId) {
  return typeof eventId === 'string' && PRESET_BY_ID.has(eventId.trim());
}

// 카테고리별 목록(복사본). 인자 없으면 전체, 미지 카테고리는 빈 배열.
export function listAudioCues(category) {
  if (category === undefined || category === null) {
    return AUDIO_CUE_PRESETS.map(clonePreset);
  }
  if (typeof category !== 'string') return [];
  const key = category.trim();
  return AUDIO_CUE_PRESETS.filter((p) => p.category === key).map(clonePreset);
}

// rng: 함수 () => [0,1) 또는 { next() } 객체. 없거나 깨지면 0으로 취급.
function rngValue(rng) {
  let v = NaN;
  try {
    if (typeof rng === 'function') v = rng();
    else if (rng && typeof rng.next === 'function') v = rng.next();
    else if (rng && typeof rng.random === 'function') v = rng.random();
  } catch {
    v = NaN;
  }
  if (!isFiniteNumber(v)) return 0;
  return clamp(v, 0, 0.999999999);
}

// 후보 이벤트 중 하나를 rng로 골라 프리셋 반환. 후보가 비면 fallback.
export function chooseAudioCue(eventIds, rng) {
  const list = Array.isArray(eventIds)
    ? eventIds.filter((e) => typeof e === 'string' && e.trim())
    : [];
  if (list.length === 0) return getAudioCue(null);
  const idx = Math.floor(rngValue(rng) * list.length);
  return getAudioCue(list[clamp(idx, 0, list.length - 1)]);
}

// 프리셋(또는 이벤트 id)에 음정/볼륨 배율을 적용한 복사본. 범위 클램프,
// 잘못된 옵션은 무시, 입력 무변경, 미지 이벤트는 fallback 기반.
export function scaleAudioCue(presetOrEvent, options) {
  const base = (presetOrEvent && typeof presetOrEvent === 'object')
    ? clonePreset({
      ...getAudioCue(presetOrEvent.id),
      ...presetOrEvent,
      envelope: { ...getAudioCue(presetOrEvent.id).envelope, ...(presetOrEvent.envelope || {}) },
    })
    : getAudioCue(presetOrEvent);
  const o = (options && typeof options === 'object') ? options : {};
  const semis = isFiniteNumber(o.pitchSemitones) ? clamp(o.pitchSemitones, -24, 24) : 0;
  const factor = Math.pow(2, semis / 12);
  const gainScale = isFiniteNumber(o.gainScale) ? clamp(o.gainScale, 0, 2) : 1;
  const fr = AUDIO_CUE_RANGES.frequency;
  base.frequency = clamp((isFiniteNumber(base.frequency) ? base.frequency : 660) * factor, fr.min, fr.max);
  base.frequencyEnd = clamp((isFiniteNumber(base.frequencyEnd) ? base.frequencyEnd : base.frequency) * factor, fr.min, fr.max);
  base.gain = clamp((isFiniteNumber(base.gain) ? base.gain : 0.2) * gainScale, 0, 1);
  if (isFiniteNumber(o.pan)) base.pan = clamp(o.pan, -1, 1);
  return base;
}

// 이벤트 나열을 순차 스케줄로 변환: [{ event, startAt, preset }].
// startAt은 누적 duration + gapSec. 잘못된 입력은 빈 배열/gap 0.
export function buildAudioCueSequence(eventIds, options) {
  const list = Array.isArray(eventIds) ? eventIds : [];
  const o = (options && typeof options === 'object') ? options : {};
  const gap = isFiniteNumber(o.gapSec) ? clamp(o.gapSec, 0, 5) : 0;
  const start = isFiniteNumber(o.startAt) ? Math.max(0, o.startAt) : 0;
  let cursor = start;
  return list.map((eventId) => {
    const p = getAudioCue(eventId);
    const item = { event: p.id, requestedEvent: p.requestedEvent ?? null, startAt: cursor, preset: p };
    cursor += p.duration + gap;
    return item;
  });
}

// 프리셋 유효성 검사. { ok, errors[] } — throw 없음.
export function validateAudioCuePreset(p) {
  const errors = [];
  if (!p || typeof p !== 'object') return { ok: false, errors: ['not_an_object'] };
  if (typeof p.id !== 'string' || !p.id) errors.push('id');
  if (!AUDIO_CUE_CATEGORIES.includes(p.category)) errors.push('category');
  if (!WAVEFORMS.includes(p.waveform)) errors.push('waveform');
  if (!FILTER_TYPES.includes(p.filterType)) errors.push('filterType');
  const check = (name, v, range) => {
    if (!isFiniteNumber(v) || v < range.min || v > range.max) errors.push(name);
  };
  check('frequency', p.frequency, AUDIO_CUE_RANGES.frequency);
  check('frequencyEnd', p.frequencyEnd, AUDIO_CUE_RANGES.frequency);
  check('gain', p.gain, AUDIO_CUE_RANGES.gain);
  check('duration', p.duration, AUDIO_CUE_RANGES.duration);
  check('detuneCents', p.detuneCents, AUDIO_CUE_RANGES.detuneCents);
  check('pan', p.pan, AUDIO_CUE_RANGES.pan);
  check('filterFrequency', p.filterFrequency, AUDIO_CUE_RANGES.filterFrequency);
  const env = p.envelope;
  if (!env || typeof env !== 'object') {
    errors.push('envelope');
  } else {
    check('attack', env.attack, AUDIO_CUE_RANGES.attack);
    check('decay', env.decay, AUDIO_CUE_RANGES.decay);
    check('sustain', env.sustain, AUDIO_CUE_RANGES.sustain);
    check('release', env.release, AUDIO_CUE_RANGES.release);
    if (isFiniteNumber(env.attack) && isFiniteNumber(env.decay)
      && isFiniteNumber(env.release) && isFiniteNumber(p.duration)
      && env.attack + env.decay + env.release > p.duration + 1e-9) {
      errors.push('envelope_exceeds_duration');
    }
  }
  return { ok: errors.length === 0, errors };
}

// ---------------------------------------------------------------------------
// 자막 타임라인
// 규칙: cue는 start 오름차순 정렬, 서로 겹치지 않음(다음 start >= 이전 end).
// 활성 구간은 반열림 [start, end): 시작 시각 정확히 = 활성, 종료 시각 정확히
// = 비활성(다음 cue가 그 시각에 시작하면 그 cue가 활성).
// ---------------------------------------------------------------------------

function cue(id, start, end, speaker, textKo) {
  return Object.freeze({ id, start, end, speaker, textKo });
}
function timeline(id, titleKo, cues) {
  const duration = cues.length ? cues[cues.length - 1].end : 0;
  return Object.freeze({ id, titleKo, duration, cues: Object.freeze(cues) });
}

export const SUBTITLE_TIMELINES = Object.freeze([
  timeline('act1', '1막 — 소금 마을의 밤', [
    cue('act1_01', 0, 3.5, '내레이션', '소금 냄새가 바람에 실려 오는 마을, 오늘도 문은 닫히지 않았다.'),
    cue('act1_02', 3.5, 7, '촌장', '길드 인장이 빛난 건 십 년 만일세. 자네가 그걸 쥐었다는 건…'),
    cue('act1_03', 7.5, 11, '주인공', '심연의 문이 열렸다는 소문, 직접 확인하러 가겠습니다.'),
    cue('act1_04', 11, 14.5, '촌장', '무기와 플라스크를 챙기게. 살아 돌아오는 게 첫 번째 계약이야.'),
    cue('act1_05', 15, 18, '내레이션', '횃불이 흔들리고, 길드의 첫 출정이 시작됐다.'),
  ]),
  timeline('act2', '2막 — 잿빛 길', [
    cue('act2_01', 0, 3.5, '내레이션', '잿빛 길 끝에서, 버려진 카라반의 종이 울렸다.'),
    cue('act2_02', 4, 7.5, '동료', '이 흔적… 네메시스가 먼저 다녀간 거야. 조심해.'),
    cue('act2_03', 8, 11.5, '주인공', '빼앗긴 화물은 되찾는다. 길드의 이름으로.'),
    cue('act2_04', 12, 15.5, '동료', '좋아, 뒤는 내가 맡을게. 앞만 봐.'),
    cue('act2_05', 16, 19, '내레이션', '재 위의 발자국은, 심연 쪽으로 이어져 있었다.'),
  ]),
  timeline('act3', '3막 — 심연의 상인', [
    cue('act3_01', 0, 4, '심연의 상인', '어서 오게. 값을 치르면, 무엇이든 팔지.'),
    cue('act3_02', 4.5, 8, '주인공', '내가 살 건 마을의 내일이다. 대가는 내가 정해.'),
    cue('act3_03', 8.5, 12, '심연의 상인', '흥미롭군. 그럼 계약의 마지막 조항을 읽어 보게.'),
    cue('act3_04', 12.5, 16, '동료', '저 문 너머에, 우리가 잃어버린 것들이 있어.'),
    cue('act3_05', 16.5, 20, '내레이션', '마지막 거래가 시작되고, 소금의 밤이 깊어 갔다.'),
  ]),
  timeline('boss_encounter', '보스 조우', [
    cue('boss_enc_01', 0, 3, '내레이션', '땅이 울린다. 거대한 그림자가 성문을 가렸다.'),
    cue('boss_enc_02', 3, 6, '보스', '작은 길드여, 여기가 너희 무덤이다.'),
    cue('boss_enc_03', 6.5, 9.5, '주인공', '물러서지 않는다. 전원, 전투 준비!'),
    cue('boss_enc_04', 10, 12.5, '내레이션', '심연의 수문장이, 천천히 몸을 일으켰다.'),
  ]),
  timeline('boss_enrage', '보스 광폭화', [
    cue('boss_enr_01', 0, 3, '보스', '감히… 이 몸에 상처를 입히다니!'),
    cue('boss_enr_02', 3, 6, '내레이션', '붉은 기운이 치솟는다. 광폭화가 시작됐다.'),
    cue('boss_enr_03', 6.5, 9.5, '동료', '공격이 빨라져! 회피 타이밍을 놓치지 마!'),
    cue('boss_enr_04', 10, 13, '주인공', '조금만 더 버텨. 끝은, 우리가 정한다.'),
  ]),
]);

const TIMELINE_BY_ID = new Map(SUBTITLE_TIMELINES.map((t) => [t.id, t]));
const SCENE_ALIASES = new Map([
  ['1', 'act1'], ['act1', 'act1'], ['1막', 'act1'],
  ['2', 'act2'], ['act2', 'act2'], ['2막', 'act2'],
  ['3', 'act3'], ['act3', 'act3'], ['3막', 'act3'],
  ['boss', 'boss_encounter'], ['boss_encounter', 'boss_encounter'], ['보스조우', 'boss_encounter'],
  ['enrage', 'boss_enrage'], ['boss_enrage', 'boss_enrage'], ['광폭화', 'boss_enrage'],
]);

function resolveSceneId(scene) {
  if (isFiniteNumber(scene)) return SCENE_ALIASES.get(String(Math.trunc(scene))) || null;
  if (typeof scene !== 'string') return null;
  return SCENE_ALIASES.get(scene.trim().toLowerCase()) || null;
}

export function listSubtitleScenes() {
  return SUBTITLE_TIMELINES.map((t) => ({
    id: t.id, titleKo: t.titleKo, duration: t.duration, cueCount: t.cues.length,
  }));
}

// 타임라인 복사본. 미지 장면은 빈 fallback 타임라인(isFallback:true).
export function getSubtitleTimeline(scene) {
  const id = resolveSceneId(scene);
  const found = id ? TIMELINE_BY_ID.get(id) : null;
  if (!found) {
    return { id: 'fallback', titleKo: '', duration: 0, cues: [], isFallback: true, requestedScene: scene ?? null };
  }
  return {
    id: found.id,
    titleKo: found.titleKo,
    duration: found.duration,
    cues: found.cues.map((c) => ({ ...c })),
    isFallback: false,
  };
}

// 시각 t에 활성인 자막 복사본(sceneId/index 포함) 또는 null.
// 경계: start 포함, end 제외. 음수/NaN/미지 장면은 null.
export function getActiveSubtitle(scene, t) {
  if (!isFiniteNumber(t) || t < 0) return null;
  const tl = getSubtitleTimeline(scene);
  if (tl.isFallback) return null;
  for (let i = 0; i < tl.cues.length; i += 1) {
    const c = tl.cues[i];
    if (t >= c.start && t < c.end) return { ...c, sceneId: tl.id, index: i };
    if (t < c.start) break;
  }
  return null;
}

// t 이후 가장 먼저 시작하는 자막 또는 null. (t 정확히 시작하는 cue 포함)
export function getNextSubtitle(scene, t) {
  if (!isFiniteNumber(t)) return null;
  const tl = getSubtitleTimeline(scene);
  if (tl.isFallback) return null;
  for (let i = 0; i < tl.cues.length; i += 1) {
    const c = tl.cues[i];
    if (c.start >= t) return { ...c, sceneId: tl.id, index: i };
  }
  return null;
}

// [t, t+spanSec] 구간과 겹치는 자막 목록. 잘못된 입력은 빈 배열.
export function getSubtitlesInSpan(scene, t, spanSec) {
  if (!isFiniteNumber(t) || !isFiniteNumber(spanSec) || spanSec < 0) return [];
  const tl = getSubtitleTimeline(scene);
  if (tl.isFallback) return [];
  const end = t + spanSec;
  return tl.cues
    .map((c, i) => ({ ...c, sceneId: tl.id, index: i }))
    .filter((c) => c.start < end && c.end > t);
}

// 진행률 0~1. 미지 장면/잘못된 시각은 0, 종료 이후는 1로 클램프.
export function subtitleProgress(scene, t) {
  const tl = getSubtitleTimeline(scene);
  if (tl.isFallback || tl.duration <= 0 || !isFiniteNumber(t)) return 0;
  return clamp(t / tl.duration, 0, 1);
}

// 타임라인 구조 검증: 정렬·중복 id·겹침·유효 구간. { ok, errors[] }
export function validateSubtitleTimeline(tl) {
  const errors = [];
  if (!tl || typeof tl !== 'object' || !Array.isArray(tl.cues)) {
    return { ok: false, errors: ['not_a_timeline'] };
  }
  const seen = new Set();
  let prev = null;
  for (const c of tl.cues) {
    if (!c || typeof c !== 'object') { errors.push('cue_not_object'); continue; }
    if (typeof c.id !== 'string' || !c.id) errors.push('cue_id');
    else if (seen.has(c.id)) errors.push(`duplicate_id:${c.id}`);
    else seen.add(c.id);
    if (!isFiniteNumber(c.start) || !isFiniteNumber(c.end) || c.start < 0 || c.end <= c.start) {
      errors.push(`bad_span:${c.id || '?'}`);
    }
    if (typeof c.textKo !== 'string' || !c.textKo) errors.push(`empty_text:${c.id || '?'}`);
    if (prev && isFiniteNumber(c.start) && isFiniteNumber(prev.start)) {
      if (c.start < prev.start) errors.push(`unsorted:${c.id || '?'}`);
      if (isFiniteNumber(prev.end) && c.start < prev.end) errors.push(`overlap:${c.id || '?'}`);
    }
    prev = c;
  }
  return { ok: errors.length === 0, errors };
}

export default {
  AUDIO_CUE_CATEGORIES,
  AUDIO_CUE_RANGES,
  AUDIO_CUE_PRESETS,
  SUBTITLE_TIMELINES,
  getAudioCue,
  hasAudioCue,
  listAudioCues,
  chooseAudioCue,
  scaleAudioCue,
  buildAudioCueSequence,
  validateAudioCuePreset,
  listSubtitleScenes,
  getSubtitleTimeline,
  getActiveSubtitle,
  getNextSubtitle,
  getSubtitlesInSpan,
  subtitleProgress,
  validateSubtitleTimeline,
};
