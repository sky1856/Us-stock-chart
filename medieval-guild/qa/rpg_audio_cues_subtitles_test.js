// rpg_audio_cues_subtitles_test.js — 반례 중심 테스트 (node 실행)
// 실행: node medieval-guild/qa/rpg_audio_cues_subtitles_test.js
import assert from 'node:assert/strict';
import mod, {
  AUDIO_CUE_PRESETS, AUDIO_CUE_CATEGORIES, SUBTITLE_TIMELINES,
  getAudioCue, hasAudioCue, listAudioCues, chooseAudioCue, scaleAudioCue,
  buildAudioCueSequence, validateAudioCuePreset,
  listSubtitleScenes, getSubtitleTimeline, getActiveSubtitle,
  getNextSubtitle, getSubtitlesInSpan, subtitleProgress,
  validateSubtitleTimeline,
} from '../src/rpg/audio_cues_subtitles.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

// --- 프리셋 수/중복/카테고리 ---
test('프리셋 30종 이상', () => assert.ok(AUDIO_CUE_PRESETS.length >= 30));
test('프리셋 id 중복 없음', () => {
  const ids = AUDIO_CUE_PRESETS.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
});
test('전투/보스/파밍/강화/업적 카테고리 모두 존재', () => {
  for (const c of ['combat', 'boss', 'loot', 'enhance', 'achievement']) {
    assert.ok(listAudioCues(c).length >= 3, c);
    assert.ok(AUDIO_CUE_CATEGORIES.includes(c), c);
  }
});
test('listAudioCues 전체/미지 카테고리', () => {
  assert.equal(listAudioCues().length, AUDIO_CUE_PRESETS.length);
  assert.deepEqual(listAudioCues('nope'), []);
  assert.deepEqual(listAudioCues(42), []);
  assert.deepEqual(listAudioCues({}), []);
});

// --- 모든 파라미터 유한·범위 내 ---
test('모든 프리셋 파라미터 유효 범위', () => {
  for (const p of AUDIO_CUE_PRESETS) {
    const v = validateAudioCuePreset(p);
    assert.ok(v.ok, `${p.id}: ${v.errors.join(',')}`);
    assert.ok(Number.isFinite(p.frequency) && p.frequency > 0, p.id);
    assert.ok(Number.isFinite(p.frequencyEnd) && p.frequencyEnd > 0, p.id);
    assert.ok(p.gain >= 0 && p.gain <= 1, p.id);
    assert.ok(p.duration > 0, p.id);
    for (const k of ['attack', 'decay', 'sustain', 'release']) {
      assert.ok(Number.isFinite(p.envelope[k]) && p.envelope[k] >= 0, `${p.id}.${k}`);
    }
    assert.ok(p.envelope.sustain <= 1, p.id);
    assert.ok(p.envelope.attack + p.envelope.decay + p.envelope.release <= p.duration + 1e-9, p.id);
    assert.ok(['sine', 'square', 'sawtooth', 'triangle'].includes(p.waveform), p.id);
    assert.ok(p.pan >= -1 && p.pan <= 1, p.id);
  }
});
test('validateAudioCuePreset 반례 검출', () => {
  assert.equal(validateAudioCuePreset(null).ok, false);
  assert.equal(validateAudioCuePreset('crit').ok, false);
  const bad = { ...getAudioCue('crit'), frequency: -10, gain: 2 };
  const v = validateAudioCuePreset(bad);
  assert.equal(v.ok, false);
  assert.ok(v.errors.includes('frequency') && v.errors.includes('gain'));
  const badEnv = getAudioCue('crit');
  badEnv.envelope.attack = 99;
  assert.equal(validateAudioCuePreset(badEnv).ok, false);
  const nan = { ...getAudioCue('crit'), frequency: NaN };
  assert.equal(validateAudioCuePreset(nan).ok, false);
});

// --- 조회/fallback 무throw ---
test('알려진 이벤트 조회 + 복사본(원본 무변경)', () => {
  const p = getAudioCue('crit');
  assert.equal(p.id, 'crit');
  assert.equal(p.isFallback, false);
  p.gain = 0;
  p.envelope.attack = 99;
  const again = getAudioCue('crit');
  assert.notEqual(again.gain, 0);
  assert.notEqual(again.envelope.attack, 99);
});
test('미지/잘못된 이벤트 fallback 무throw', () => {
  for (const bad of ['no_such_event', '', null, undefined, 42, {}, [], NaN]) {
    const p = getAudioCue(bad);
    assert.equal(p.id, 'fallback');
    assert.equal(p.isFallback, true);
    assert.ok(validateAudioCuePreset(p).ok);
  }
  assert.equal(getAudioCue('no_such_event').requestedEvent, 'no_such_event');
  assert.equal(hasAudioCue('crit'), true);
  assert.equal(hasAudioCue('nope'), false);
  assert.equal(hasAudioCue(null), false);
});

// --- RNG 양쪽 호환 ---
test('chooseAudioCue 함수형 rng', () => {
  assert.equal(chooseAudioCue(['swing', 'crit'], () => 0).id, 'swing');
  assert.equal(chooseAudioCue(['swing', 'crit'], () => 0.99).id, 'crit');
  assert.equal(chooseAudioCue(['swing', 'crit'], () => 1).id, 'crit'); // 1도 클램프
  assert.equal(chooseAudioCue(['swing', 'crit'], () => -5).id, 'swing');
  assert.equal(chooseAudioCue(['swing', 'crit'], () => NaN).id, 'swing');
});
test('chooseAudioCue {next()} rng + 깨진 rng/후보', () => {
  assert.equal(chooseAudioCue(['swing', 'crit'], { next: () => 0.6 }).id, 'crit');
  assert.equal(chooseAudioCue(['swing'], { next: () => { throw new Error('x'); } }).id, 'swing');
  assert.equal(chooseAudioCue([], () => 0.5).id, 'fallback');
  assert.equal(chooseAudioCue(null, null).id, 'fallback');
  assert.equal(chooseAudioCue([null, 42], () => 0.5).id, 'fallback');
  assert.equal(chooseAudioCue(['unknown_evt'], () => 0).id, 'fallback');
});

// --- scale: 클램프/입력 무변경 ---
test('scaleAudioCue 음정/볼륨 클램프, 입력 무변경', () => {
  const orig = getAudioCue('loot_rare');
  const snapshot = JSON.stringify(orig);
  const up = scaleAudioCue(orig, { pitchSemitones: 12, gainScale: 10, pan: 5 });
  assert.equal(JSON.stringify(orig), snapshot);
  assert.ok(Math.abs(up.frequency - orig.frequency * 2) < 1e-6);
  assert.equal(up.gain, Math.min(1, orig.gain * 2)); // gainScale 상한 2배 클램프
  assert.equal(up.pan, 1);
  const down = scaleAudioCue('loot_rare', { pitchSemitones: -999, gainScale: -1 });
  assert.ok(down.frequency >= 20 && down.gain === 0);
  const weird = scaleAudioCue('nope', { pitchSemitones: NaN, gainScale: 'x' });
  assert.equal(weird.id, 'fallback');
  assert.ok(validateAudioCuePreset(weird).ok);
  assert.ok(validateAudioCuePreset(scaleAudioCue(null, null)).ok);
});

// --- 시퀀스 ---
test('buildAudioCueSequence 누적 시각/fallback/잘못된 입력', () => {
  const seq = buildAudioCueSequence(['swing', 'unknown_evt', 'crit'], { gapSec: 0.1 });
  assert.equal(seq.length, 3);
  assert.equal(seq[0].startAt, 0);
  assert.ok(Math.abs(seq[1].startAt - (seq[0].preset.duration + 0.1)) < 1e-9);
  assert.equal(seq[1].event, 'fallback');
  assert.equal(seq[1].requestedEvent, 'unknown_evt');
  assert.ok(seq[2].startAt > seq[1].startAt);
  assert.deepEqual(buildAudioCueSequence(null), []);
  assert.deepEqual(buildAudioCueSequence('crit'), []);
  assert.equal(buildAudioCueSequence(['swing'], { gapSec: NaN })[0].startAt, 0);
});

// --- 자막 타임라인 구조 ---
test('1~3막 + 보스 조우/광폭화 타임라인 존재', () => {
  const ids = SUBTITLE_TIMELINES.map((t) => t.id);
  for (const id of ['act1', 'act2', 'act3', 'boss_encounter', 'boss_enrage']) {
    assert.ok(ids.includes(id), id);
  }
  assert.equal(listSubtitleScenes().length, SUBTITLE_TIMELINES.length);
});
test('모든 타임라인 정렬/겹침 없음/유효 구간', () => {
  for (const tl of SUBTITLE_TIMELINES) {
    const v = validateSubtitleTimeline(tl);
    assert.ok(v.ok, `${tl.id}: ${v.errors.join(',')}`);
    for (let i = 1; i < tl.cues.length; i += 1) {
      assert.ok(tl.cues[i].start >= tl.cues[i - 1].end, tl.id);
    }
    assert.equal(tl.duration, tl.cues[tl.cues.length - 1].end);
  }
});
test('자막 cue id 전역 중복 없음', () => {
  const ids = SUBTITLE_TIMELINES.flatMap((t) => t.cues.map((c) => c.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.length >= 15);
});
test('validateSubtitleTimeline 반례 검출', () => {
  const overlap = { cues: [
    { id: 'a', start: 0, end: 5, textKo: '가' },
    { id: 'b', start: 4, end: 6, textKo: '나' },
  ] };
  assert.ok(validateSubtitleTimeline(overlap).errors.some((e) => e.startsWith('overlap')));
  const dup = { cues: [
    { id: 'a', start: 0, end: 1, textKo: '가' },
    { id: 'a', start: 1, end: 2, textKo: '나' },
  ] };
  assert.ok(validateSubtitleTimeline(dup).errors.some((e) => e.startsWith('duplicate_id')));
  const unsorted = { cues: [
    { id: 'a', start: 5, end: 6, textKo: '가' },
    { id: 'b', start: 1, end: 2, textKo: '나' },
  ] };
  assert.equal(validateSubtitleTimeline(unsorted).ok, false);
  assert.equal(validateSubtitleTimeline(null).ok, false);
  assert.equal(validateSubtitleTimeline({ cues: [{ id: 'a', start: 2, end: 2, textKo: '' }] }).ok, false);
});

// --- 자막 선택기 경계/미지 입력 ---
test('getActiveSubtitle 경계 시각 [start, end)', () => {
  const tl = getSubtitleTimeline('act1');
  const first = tl.cues[0];
  assert.equal(getActiveSubtitle('act1', first.start).id, first.id); // 시작 정확히 = 활성
  assert.equal(getActiveSubtitle('act1', first.end - 1e-9).id, first.id);
  // 종료 정확히: 다음 cue가 같은 시각 시작하면 그 cue, 아니면 null
  const second = tl.cues[1];
  assert.equal(second.start, first.end);
  assert.equal(getActiveSubtitle('act1', first.end).id, second.id);
  // 빈 구간(7~7.5)에서는 null
  assert.equal(getActiveSubtitle('act1', 7.2), null);
  // 마지막 종료 정확히 = 비활성
  assert.equal(getActiveSubtitle('act1', tl.duration), null);
  assert.equal(getActiveSubtitle('act1', tl.duration + 100), null);
});
test('getActiveSubtitle 미지 장면/시각 무throw', () => {
  for (const bad of ['act99', '', null, undefined, {}, []]) {
    assert.equal(getActiveSubtitle(bad, 1), null);
  }
  for (const badT of [-1, NaN, Infinity, '1', null, undefined]) {
    assert.equal(getActiveSubtitle('act1', badT), null);
  }
});
test('막 별칭(숫자/한글) 선택', () => {
  assert.equal(getSubtitleTimeline(1).id, 'act1');
  assert.equal(getSubtitleTimeline(2).id, 'act2');
  assert.equal(getSubtitleTimeline('3막').id, 'act3');
  assert.equal(getSubtitleTimeline('boss').id, 'boss_encounter');
  assert.equal(getSubtitleTimeline('광폭화').id, 'boss_enrage');
  assert.equal(getActiveSubtitle(1, 0).sceneId, 'act1');
});
test('미지 장면 fallback 타임라인(빈 결과)', () => {
  const tl = getSubtitleTimeline('act99');
  assert.equal(tl.isFallback, true);
  assert.deepEqual(tl.cues, []);
  assert.equal(tl.duration, 0);
  assert.equal(getSubtitleTimeline(null).isFallback, true);
});
test('타임라인/자막 복사본 — 원본 무변경', () => {
  const tl = getSubtitleTimeline('act1');
  tl.cues[0].textKo = '바뀜';
  tl.cues.length = 0;
  const again = getSubtitleTimeline('act1');
  assert.ok(again.cues.length > 0);
  assert.notEqual(again.cues[0].textKo, '바뀜');
  const active = getActiveSubtitle('act1', 0);
  active.textKo = '바뀜';
  assert.notEqual(getActiveSubtitle('act1', 0).textKo, '바뀜');
});
test('getNextSubtitle / getSubtitlesInSpan / progress', () => {
  assert.equal(getNextSubtitle('act1', 0).id, 'act1_01');
  assert.equal(getNextSubtitle('act1', 3.5).id, 'act1_02');
  assert.equal(getNextSubtitle('act1', 999), null);
  assert.equal(getNextSubtitle('nope', 0), null);
  assert.equal(getNextSubtitle('act1', NaN), null);
  const span = getSubtitlesInSpan('act1', 0, 8);
  assert.ok(span.length >= 2 && span[0].id === 'act1_01');
  assert.deepEqual(getSubtitlesInSpan('act1', 0, -1), []);
  assert.deepEqual(getSubtitlesInSpan('nope', 0, 5), []);
  assert.deepEqual(getSubtitlesInSpan('act1', NaN, 5), []);
  assert.equal(subtitleProgress('act1', 0), 0);
  assert.equal(subtitleProgress('act1', 9999), 1);
  assert.equal(subtitleProgress('nope', 1), 0);
  assert.equal(subtitleProgress('act1', NaN), 0);
  const mid = subtitleProgress('act1', getSubtitleTimeline('act1').duration / 2);
  assert.ok(mid > 0.49 && mid < 0.51);
});
test('보스 조우/광폭화 자막 활성 확인', () => {
  assert.equal(getActiveSubtitle('boss_encounter', 0).id, 'boss_enc_01');
  assert.equal(getActiveSubtitle('boss_enrage', 3).id, 'boss_enr_02');
  assert.equal(getActiveSubtitle('boss_enrage', 13), null);
});

// --- export 형태 ---
test('default export에 주요 함수 포함', () => {
  for (const k of ['getAudioCue', 'getActiveSubtitle', 'AUDIO_CUE_PRESETS', 'SUBTITLE_TIMELINES']) {
    assert.ok(k in mod, k);
  }
});

console.log(`\nPASS ${passed} tests / presets ${AUDIO_CUE_PRESETS.length} / subtitle cues ${SUBTITLE_TIMELINES.reduce((n, t) => n + t.cues.length, 0)}`);
