// act1_story_cinematics_v49.js — 《다크 솔트》 1막 실시간 3D 스토리 시네마틱 6컷 (v4.9 · 본편 ?v=80)
// ════════════════════════════════════════════════════════════════════════════
// 박지훈 님 요청: "1막 스토리 중간중간에 애니메이션도 넣고, 스토리를 이어가는 영상이 나와야지"
//   아르덴 성 출발 → 잿빛 황무지 조우 → 성소/카타콤 진입 → 아즈고라스 등장 → 격파 → 에필로그
//   6컷을 사건 사이사이에 실시간 3D 시네마틱으로 잇는다.
//
//  ■ 이 파일이 하는 일
//    1) STORY_CINEMATICS — 6컷 정의(카메라 키프레임 · 자막 · 배우 모션 큐).
//       카메라 키프레임은 darkchoco_cutscene_v48 의 evaluateCutscene 규격(t·pos·look·fov·roll·shake·ease)을
//       그대로 사용해 좌표계·보간이 한 벌로 유지된다(원점 기준 상대 좌표, play() 의 origin 으로 오프셋).
//    2) createStoryCinematicPlayer(THREE, { camera, getActors, scene, ... }) — 실시간 3D 재생기.
//       · 카메라: 키프레임 보간 + 결정론 셰이크 + 롤 + FOV (reducedMotion 이면 셰이크 0)
//       · 배우 모션: 영웅(전진·무기 뽑기·무기 들기·손짓) · 보스(등장·포효·쓰러짐) · NPC(손짓) · 망령(등장)
//       · 영웅 무기 모션은 엔진 핸들(UAL/hero3d 공통 triggerAttack·update)을 그대로 구동해 실제 클립이 재생된다.
//       · 보스·NPC·망령은 3D 액터의 22본 프록시(armR·armL)와 그룹 변형을 엔진과 같은 model.update 로 구동한다.
//       · 수명주기: play(id) → update(dt) → (자연 종료 | skip()) → 카메라·배우 변형 100% 원상복구.
//       · 스킵: 어느 시점에서든 즉시 원위치(멱등), onComplete 는 자연 종료에서만.
//    3) 순수 검증: validateCinematic / validateCatalog / getCinematic / listCinematics.
//       Node QA(qa/test_act1_story_cinematics_v49.js) — DOM·THREE 없이 데이터·검증·의존성 0.
//
//  ■ 설계 원칙
//    · 모듈 로드 시 DOM/window/THREE 를 건드리지 않는다(Node QA 안전). THREE·camera 는 createStoryCinematicPlayer 인자로 주입.
//    · 외부 네트워크·난수 없음 — 카메라 자세는 시간의 순수 함수(결정론).
//    · 실패는 조용히 폴백(예외로 게임을 깨뜨리지 않는다) — 배우를 못 찾으면 카메라·자막만으로 재생.
//    · 기존 darkchoco_cutscene_v48(4컷 카메라 감독)은 수정하지 않는다(파일 겹침 0).
// ════════════════════════════════════════════════════════════════════════════
'use strict';

import { evaluateCutscene, cutsceneShakeOffset, EASING_IDS } from './darkchoco_cutscene_v48.js';

export const MODULE_ID = 'act1_story_cinematics_v49';
export const MODULE_VERSION = '49.0.0';

export const ACTORS = Object.freeze(['hero', 'boss', 'wraith', 'npc', 'altar']);
export const MOTIONS = Object.freeze([
  'step_forward', 'draw_weapon', 'raise_weapon', 'gesture',   // 영웅
  'emerge', 'roar', 'collapse',                                // 보스·망령
  'wave', 'kneel',                                             // NPC
  'seal_crack', 'golden_ring',                                 // 장면 FX
]);
const HERO_MOTIONS = Object.freeze(['step_forward', 'draw_weapon', 'raise_weapon', 'gesture']);
const MODEL_MOTIONS = Object.freeze(['emerge', 'roar', 'collapse', 'wave', 'kneel']);
const FX_MOTIONS = Object.freeze(['seal_crack', 'golden_ring']);
const SPEAKER_ID_RE = /^[a-z][a-z0-9_]*$/;
const MAX_TOTAL_SEC = 30;

const K = (t, pos, look, fov, ease, shake, roll) => Object.freeze({
  t, pos: Object.freeze(pos), look: Object.freeze(look), fov,
  ease: ease || 'smoothstep', shake: shake == null ? 0 : shake, roll: roll == null ? 0 : roll,
});
const SUB = (at, dur, speaker, speakerId, text) => Object.freeze({ at, dur, speaker, speakerId, text });
const ACT = (at, dur, actor, motion, extra) => Object.freeze(Object.assign({ at, dur, actor, motion }, extra || {}));

/* ══════════════════════════════════════════════════════════════════════════
   1. 1막 스토리 시네마틱 6컷 — 아르덴 성 출발 → 황무지 조우 → 카타콤 진입 → 보스 등장 → 격파 → 에필로그
   ══════════════════════════════════════════════════════════════════════════ */
// ?v=89 — 컷신이 너무 짧다는 피드백: 컷당 10~12초 → 17~18.5초, 자막당 2.7~4.0초 → 4.8~5.6초(글자 수 비례)
export const STORY_CINEMATICS = Object.freeze([
  Object.freeze({
    id: 'arden_departure',
    ko: '아르덴 성 출발',
    chapterId: 'ch02_gate',
    legacyMuseId: 'ashen_gate_departure',
    desc: '잿빛 성문 앞 — 경비대장의 손짓, 영웅의 전진과 무기 뽑기, 성문이 열리며 황무지로.',
    duration: 17.2,
    keyframes: Object.freeze([
      K(0.0, [7.6, 3.2, 5.8], [0, 2.6, 0], 46, 'smoothstep', 0, 0),
      K(5.0, [4.4, 1.9, 4.0], [0, 3.1, 0], 40, 'cubic', 0.03, 0.025),
      K(10.6, [3.3, 1.35, 2.6], [0, 4.6, 0], 34, 'cubic', 0.07, -0.03),
      K(17.2, [8.4, 4.4, 6.8], [0, 2.4, 0], 46, 'smoothstep', 0, 0),
    ]),
    subtitles: Object.freeze([
      SUB(0.4, 5.0, '나레이션', 'narrator', '새벽, 잿빛 성문 앞에 길드의 깃발이 올랐다.'),
      SUB(5.9, 5.2, '경비대장', 'guard_captain', '문 너머는 황무지다. 돌아올 길은 네가 만들어라.'),
      SUB(11.6, 4.9, '아셀', 'asel', '다녀오겠습니다. 반드시, 모두의 이름으로.'),
    ]),
    actions: Object.freeze([
      ACT(0.4, 2.2, 'npc', 'wave', { npcRole: 'guard' }),
      ACT(3.3, 3.0, 'hero', 'step_forward', { dist: 0.9 }),
      ACT(6.4, 1.5, 'hero', 'draw_weapon'),
      ACT(7.2, 2.4, 'hero', 'raise_weapon'),
      ACT(0.5, 3.0, 'altar', 'golden_ring', { color: 0xffc46a, scale: 3.2 }),
    ]),
  }),
  Object.freeze({
    id: 'wasteland_encounter',
    ko: '잿빛 황무지 조우',
    chapterId: 'ch03_wasteland',
    legacyMuseId: null,
    desc: '붉은 모래 황무지 — 망령이 흙먼지 속에서 일어나고 영웅이 무기를 뽑아 맞선다.',
    duration: 18.0,
    keyframes: Object.freeze([
      K(0.0, [-14.0, 6.6, 12.0], [0, 1.6, 0], 55, 'smoothstep', 0, 0),
      K(5.4, [-7.5, 3.2, 8.5], [0, 1.7, 0], 48, 'cubic', 0.04, 0.02),
      K(11.4, [3.4, 2.2, 6.2], [0, 1.9, 0], 42, 'cubic', 0.09, -0.035),
      K(18.0, [7.2, 4.2, 9.2], [0, 1.8, 0], 50, 'smoothstep', 0, 0),
    ]),
    subtitles: Object.freeze([
      SUB(0.4, 5.2, '나레이션', 'narrator', '붉은 모래 위, 부서진 마차와 뒤틀린 발자국이 길을 가리켰다.'),
      SUB(6.1, 4.9, '리아', 'ria', '이 기척… 황무지의 망령이에요. 조심해요!'),
      SUB(11.5, 5.6, '아셀', 'asel', '소금의 주인이 누구든, 길은 카타콤으로 이어져 있다.'),
    ]),
    actions: Object.freeze([
      ACT(3.4, 2.6, 'wraith', 'emerge'),
      ACT(6.6, 1.5, 'hero', 'draw_weapon'),
      ACT(8.6, 2.0, 'hero', 'gesture'),
      ACT(6.8, 3.4, 'altar', 'seal_crack', { color: 0xb05cff, scale: 3.6 }),
    ]),
  }),
  Object.freeze({
    id: 'catacomb_entry',
    ko: '성소/카타콤 진입',
    chapterId: 'ch06_catacombs',
    legacyMuseId: 'catacomb_seal_release',
    desc: '카타콤 봉인문 — 나선 푸시인, 영웅의 전진과 손짓, 봉인이 금빛 균열로 풀린다.',
    duration: 17.0,
    keyframes: Object.freeze([
      K(0.0, [0.0, 3.6, 10.2], [0, 2.8, 0], 42, 'smoothstep', 0, 0),
      K(5.2, [3.1, 2.2, 6.2], [0, 2.5, 0], 36, 'cubic', 0.04, 0.03),
      K(10.6, [0.9, 1.35, 3.5], [0, 2.2, 0], 30, 'cubic', 0.13, -0.045),
      K(17.0, [0.0, 2.7, 6.8], [0, 2.1, 0], 40, 'smoothstep', 0.02, 0),
    ]),
    subtitles: Object.freeze([
      SUB(0.4, 5.3, '나레이션', 'narrator', '아르덴 성 아래, 잊힌 성자들의 묘역. 봉인 문양이 숨을 쉬고 있었다.'),
      SUB(6.2, 4.8, '아셀', 'asel', '여신께서 말씀하신 울음이… 바로 여기야.'),
      SUB(11.5, 5.0, '나레이션', 'narrator', '손끝이 닿자, 천 년의 봉인이 금빛 균열을 내며 풀려났다.'),
    ]),
    actions: Object.freeze([
      ACT(0.5, 2.0, 'hero', 'gesture'),
      ACT(3.4, 2.4, 'hero', 'step_forward', { dist: 0.8 }),
      ACT(6.0, 2.4, 'altar', 'seal_crack', { color: 0xffb347, scale: 3.4 }),
      ACT(6.4, 1.5, 'hero', 'draw_weapon'),
      ACT(8.0, 1.8, 'hero', 'raise_weapon'),
    ]),
  }),
  Object.freeze({
    id: 'boss_appearance',
    ko: '아즈고라스 등장',
    chapterId: 'ch09_battle',
    legacyMuseId: 'azgoras_arrival',
    desc: '심연 제단 — 검은 소금의 주인이 옥좌에서 일어나 포효하고, 영웅이 무기를 뽑아 맞선다.',
    duration: 18.5,
    keyframes: Object.freeze([
      K(0.0, [0.0, 6.2, 15.2], [0, 1.4, 0], 48, 'smoothstep', 0, 0),
      K(5.6, [3.2, 2.6, 9.6], [0, 1.8, 0], 42, 'cubic', 0.05, 0.03),
      K(11.4, [0.85, 1.75, 5.4], [0, 2.3, 0], 34, 'cubic', 0.2, -0.05),
      K(18.5, [0.0, 3.0, 8.2], [0, 2.2, 0], 40, 'smoothstep', 0.05, 0),
    ]),
    subtitles: Object.freeze([
      SUB(0.4, 5.4, '나레이션', 'narrator', '불타는 심연 제단. 옥좌 위에서 검은 소금의 주인이 천천히 고개를 들었다.'),
      SUB(6.3, 5.0, '아즈고라스', 'azgorath', '작은 이름이여, 네 맹세는 내 제단에 바쳐질 것이다.'),
      SUB(11.8, 5.6, '아셀', 'asel', '아르덴의 소금은 네 것이 아니다. 오늘 그 왕좌를 무너뜨리겠다.'),
    ]),
    actions: Object.freeze([
      ACT(0.5, 3.0, 'boss', 'emerge'),
      ACT(4.2, 2.2, 'boss', 'roar'),
      ACT(7.4, 1.5, 'hero', 'draw_weapon'),
      ACT(9.4, 2.0, 'hero', 'raise_weapon'),
      ACT(4.4, 2.2, 'altar', 'seal_crack', { color: 0xff3a2a, scale: 4.0 }),
    ]),
  }),
  Object.freeze({
    id: 'boss_defeat',
    ko: '아즈고라스 격파',
    chapterId: null,
    legacyMuseId: null,
    desc: '아즈고라스가 쓰러지며 심연의 제단이 금빛으로 물들고, 영웅이 무기를 들어 승리를 선언한다.',
    duration: 17.0,
    keyframes: Object.freeze([
      K(0.0, [0.0, 4.2, 10.5], [0, 2.6, 0], 48, 'smoothstep', 0.1, 0),
      K(5.2, [5.2, 2.4, 7.5], [0, 1.8, 0], 42, 'cubic', 0.06, 0.03),
      K(10.4, [0.6, 1.6, 4.6], [0, 2.2, 0], 36, 'cubic', 0.03, -0.02),
      K(17.0, [0.0, 3.4, 8.8], [0, 2.0, 0], 44, 'smoothstep', 0, 0),
    ]),
    subtitles: Object.freeze([
      SUB(0.4, 5.2, '나레이션', 'narrator', '검은 소금의 왕좌가 무너지며, 심연의 제단이 금빛으로 물들었다.'),
      SUB(6.1, 4.8, '아즈고라스', 'azgorath', '피의 계약이… 끊어지는구나…'),
      SUB(11.4, 5.2, '아셀', 'asel', '끝났다. 아르덴의 소금길은 다시 열린다.'),
    ]),
    actions: Object.freeze([
      ACT(0.4, 2.6, 'boss', 'collapse'),
      ACT(4.6, 1.8, 'hero', 'raise_weapon'),
      ACT(6.7, 2.0, 'hero', 'gesture'),
      ACT(4.4, 3.4, 'altar', 'golden_ring', { color: 0xffd27a, scale: 4.4 }),
    ]),
  }),
  Object.freeze({
    id: 'epilogue',
    ko: '에필로그 — 잿빛 새벽',
    chapterId: 'ch10_dawn',
    legacyMuseId: null,
    desc: '아르덴 성에 새벽이 밝는다 — 경비대장의 손짓, 영웅의 전진과 맹세, 여신의 작별 인사.',
    duration: 17.4,
    keyframes: Object.freeze([
      K(0.0, [0.0, 8.0, 20.0], [0, 3.0, 0], 52, 'smoothstep', 0, 0),
      K(5.4, [6.0, 4.0, 11.0], [0, 2.4, 0], 45, 'cubic', 0.02, 0.02),
      K(10.8, [0.0, 2.6, 6.4], [0, 2.6, 0], 38, 'cubic', 0, 0),
      K(17.4, [0.0, 5.2, 13.5], [0, 2.4, 0], 48, 'smoothstep', 0, 0),
    ]),
    subtitles: Object.freeze([
      SUB(0.4, 5.1, '나레이션', 'narrator', '새벽빛이 성문 위로 번졌다. 아르덴에 아침이 돌아왔다.'),
      SUB(6.0, 5.1, '초코 여신', 'choco_goddess', '아르덴에 아침이 돌아왔어요, 작은 영웅아.'),
      SUB(11.6, 5.3, '아셀', 'asel', '하지만 항구의 그림자가 아직 남아 있다. 다음 여정은 항구 요새다.'),
    ]),
    actions: Object.freeze([
      ACT(0.6, 2.6, 'hero', 'step_forward', { dist: 0.8 }),
      ACT(3.6, 2.4, 'npc', 'wave', { npcRole: 'guard' }),
      ACT(6.9, 2.0, 'hero', 'gesture'),
      ACT(0.8, 3.2, 'altar', 'golden_ring', { color: 0xffe0a0, scale: 3.8 }),
    ]),
  }),
]);

export const CINEMATIC_IDS = Object.freeze(STORY_CINEMATICS.map((c) => c.id));
const BY_ID = new Map(STORY_CINEMATICS.map((c) => [c.id, c]));
const ID_RE = /^[a-z][a-z0-9_]*$/;

/* ══════════════════════════════════════════════════════════════════════════
   2. 순수 검증 (DOM·THREE 없음)
   ══════════════════════════════════════════════════════════════════════════ */
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);

export function getCinematic(id) {
  if (typeof id !== 'string' || !BY_ID.has(id)) return null;
  return BY_ID.get(id);
}

export function listCinematics() {
  return STORY_CINEMATICS.map((c) => ({ id: c.id, ko: c.ko, chapterId: c.chapterId, duration: c.duration }));
}

/** 시네마틱 1컷 검증 — 문제 문자열 배열(빈 배열 = 정상). */
export function validateCinematic(def) {
  const errors = [];
  if (!def || typeof def !== 'object') return ['def'];
  if (typeof def.id !== 'string' || !ID_RE.test(def.id)) errors.push('id');
  if (typeof def.ko !== 'string' || def.ko.length < 2) errors.push('ko');
  if (def.chapterId !== null && typeof def.chapterId !== 'string') errors.push('chapterId');
  if (def.legacyMuseId !== null && typeof def.legacyMuseId !== 'string') errors.push('legacyMuseId');
  if (!isFiniteNum(def.duration) || def.duration <= 0 || def.duration > MAX_TOTAL_SEC) errors.push('duration');

  const keys = def.keyframes;
  if (!Array.isArray(keys) || keys.length < 2) {
    errors.push('keyframes');
  } else {
    let prevT = -1;
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      const lab = 'keyframes[' + i + ']';
      if (!k || typeof k !== 'object') { errors.push(lab); continue; }
      if (!isFiniteNum(k.t) || k.t < 0) errors.push(lab + '.t');
      else if (k.t <= prevT) errors.push(lab + '.t:시간은 엄격히 증가');
      else prevT = k.t;
      for (const f of ['pos', 'look']) {
        const v = k[f];
        if (!Array.isArray(v) || v.length !== 3 || v.some((x) => !isFiniteNum(x) || Math.abs(x) > 500)) errors.push(lab + '.' + f);
      }
      if (!isFiniteNum(k.fov) || k.fov < 20 || k.fov > 100) errors.push(lab + '.fov');
      if (!isFiniteNum(k.roll) || Math.abs(k.roll) > Math.PI / 2) errors.push(lab + '.roll');
      if (!isFiniteNum(k.shake) || k.shake < 0 || k.shake > 1) errors.push(lab + '.shake');
      if (typeof k.ease !== 'string' || EASING_IDS.indexOf(k.ease) < 0) errors.push(lab + '.ease');
    }
    if (keys.length >= 2) {
      if (isFiniteNum(def.duration) && keys[keys.length - 1].t !== def.duration) errors.push('duration:마지막 키프레임 t 와 같아야 함');
      if (keys[0].t !== 0) errors.push('keyframes[0].t:0 에서 시작');
    }
  }

  const subs = def.subtitles;
  if (!Array.isArray(subs) || subs.length < 1) {
    errors.push('subtitles');
  } else {
    for (let i = 0; i < subs.length; i += 1) {
      const s = subs[i];
      const lab = 'subtitles[' + i + ']';
      if (!s || typeof s !== 'object') { errors.push(lab); continue; }
      if (!isFiniteNum(s.at) || s.at < 0 || s.at > def.duration) errors.push(lab + '.at');
      if (!isFiniteNum(s.dur) || s.dur <= 0) errors.push(lab + '.dur');
      if (isFiniteNum(s.at) && isFiniteNum(s.dur) && isFiniteNum(def.duration) && s.at + s.dur > def.duration + 1e-9) errors.push(lab + '.초과');
      if (typeof s.speaker !== 'string' || !s.speaker) errors.push(lab + '.speaker');
      if (typeof s.speakerId !== 'string' || !SPEAKER_ID_RE.test(s.speakerId)) errors.push(lab + '.speakerId');
      if (typeof s.text !== 'string' || s.text.length < 2 || s.text.length > 70) errors.push(lab + '.text');
      if (i > 0 && isFiniteNum(s.at) && isFiniteNum(subs[i - 1].at) && isFiniteNum(subs[i - 1].dur)
        && s.at < subs[i - 1].at + subs[i - 1].dur - 1e-9) errors.push(lab + '.이전 자막과 겹침');
    }
  }

  const acts = def.actions;
  if (!Array.isArray(acts) || acts.length < 1) {
    errors.push('actions');
  } else {
    for (let i = 0; i < acts.length; i += 1) {
      const a = acts[i];
      const lab = 'actions[' + i + ']';
      if (!a || typeof a !== 'object') { errors.push(lab); continue; }
      if (!isFiniteNum(a.at) || a.at < 0 || a.at > def.duration) errors.push(lab + '.at');
      if (!isFiniteNum(a.dur) || a.dur <= 0) errors.push(lab + '.dur');
      if (isFiniteNum(a.at) && isFiniteNum(a.dur) && isFiniteNum(def.duration) && a.at + a.dur > def.duration + 1e-9) errors.push(lab + '.초과');
      if (ACTORS.indexOf(a.actor) < 0) errors.push(lab + '.actor');
      if (MOTIONS.indexOf(a.motion) < 0) errors.push(lab + '.motion');
      if (HERO_MOTIONS.indexOf(a.motion) >= 0 && a.actor !== 'hero') errors.push(lab + ':영웅 전용 모션');
      if (MODEL_MOTIONS.indexOf(a.motion) >= 0 && a.actor === 'hero') errors.push(lab + ':모델 전용 모션');
      if (a.motion === 'step_forward' && a.dist != null && (!isFiniteNum(a.dist) || Math.abs(a.dist) > 4)) errors.push(lab + '.dist');
      if (a.motion === 'golden_ring' || a.motion === 'seal_crack') {
        if (a.scale != null && (!isFiniteNum(a.scale) || a.scale <= 0 || a.scale > 12)) errors.push(lab + '.scale');
      }
    }
  }
  return errors;
}

export function validateCatalog(list = STORY_CINEMATICS) {
  if (!Array.isArray(list) || list.length !== 6) return { ok: false, reason: 'count' };
  const ids = new Set();
  let total = 0;
  for (const def of list) {
    const errs = validateCinematic(def);
    if (errs.length) return { ok: false, reason: def && def.id ? def.id + ':' + errs[0] : 'def' };
    if (ids.has(def.id)) return { ok: false, reason: 'duplicate:' + def.id };
    ids.add(def.id);
    total += def.duration;
  }
  return { ok: true, count: list.length, totalSec: Math.round(total * 10) / 10 };
}

/* ══════════════════════════════════════════════════════════════════════════
   3. 실시간 3D 재생기 — 카메라 감독 + 배우 모션 (THREE·camera 주입)
   ══════════════════════════════════════════════════════════════════════════ */
const PLAY_OPTION_KEYS = Object.freeze(['onSubtitle', 'onComplete', 'origin', 'reducedMotion']);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const clamp01 = (u) => clamp(u, 0, 1);
const easeOutCubic = (u) => 1 - Math.pow(1 - clamp01(u), 3);
const easeInQuad = (u) => clamp01(u) * clamp01(u);
const smooth = (u) => { const x = clamp01(u); return x * x * (3 - 2 * x); };

function captureActor(actor) {
  if (!actor || !actor.group) return null;
  const g = actor.group;
  const b = actor.body || null;
  return {
    actor,
    gx: g.position.x, gy: g.position.y, gz: g.position.z,
    rx: g.rotation.x, ry: g.rotation.y, rz: g.rotation.z,
    hasBody: !!b,
    bx: b ? b.position.x : 0, by: b ? b.position.y : 0, bz: b ? b.position.z : 0,
    brx: b ? b.rotation.x : 0, bry: b ? b.rotation.y : 0, brz: b ? b.rotation.z : 0,
    bsx: b ? b.scale.x : 1, bsy: b ? b.scale.y : 1, bsz: b ? b.scale.z : 1,
  };
}

export function createStoryCinematicPlayer(THREE, opts) {
  if (!THREE || typeof THREE !== 'object') throw new TypeError('act1_story_cinematics_v49: THREE 를 주입해야 합니다');
  const o = opts && typeof opts === 'object' ? opts : {};
  const camera = o.camera;
  if (!camera || !camera.position || typeof camera.position.set !== 'function'
    || !camera.quaternion || typeof camera.quaternion.set !== 'function'
    || typeof camera.lookAt !== 'function' || typeof camera.rotateZ !== 'function' || !isFiniteNum(camera.fov)) {
    throw new TypeError('act1_story_cinematics_v49: camera 가 필요합니다');
  }
  const getActors = typeof o.getActors === 'function' ? o.getActors : null;
  const scene = o.scene || null;
  const baseOnSubtitle = typeof o.onSubtitle === 'function' ? o.onSubtitle : null;
  const baseOnComplete = typeof o.onComplete === 'function' ? o.onComplete : null;

  let disposed = false;
  let activesWraith = null; // 컷 시작 시 확정한 망령/적 액터
  let reducedMotion = !!o.reducedMotion;
  let active = null;            // { def, time, subIndex, onSubtitle, onComplete, origin, reducedMotion, snaps, started, fx }
  let savedCam = null;
  let fxRoot = null;
  let lastPose = Object.freeze({ position: Object.freeze([0, 0, 0]), look: Object.freeze([0, 0, 0]), fov: camera.fov, roll: 0, shake: 0 });
  let callbackErrors = 0;
  let motionErrors = 0;

  function callSafe(fn, arg) {
    if (typeof fn !== 'function') return false;
    try { fn(arg); return true; } catch (e) { callbackErrors += 1; return false; }
  }

  function captureCamera() {
    const p = camera.position; const q = camera.quaternion;
    return {
      px: p.x, py: p.y, pz: p.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w,
      fov: camera.fov, zoom: isFiniteNum(camera.zoom) ? camera.zoom : 1,
    };
  }
  function restoreCamera() {
    if (!savedCam) return false;
    camera.position.set(savedCam.px, savedCam.py, savedCam.pz);
    camera.quaternion.set(savedCam.qx, savedCam.qy, savedCam.qz, savedCam.qw);
    camera.fov = savedCam.fov;
    if (isFiniteNum(camera.zoom)) camera.zoom = savedCam.zoom;
    if (typeof camera.updateProjectionMatrix === 'function') camera.updateProjectionMatrix();
    savedCam = null;
    return true;
  }

  function readActors() {
    if (!active || !getActors) return null;
    try { const a = getActors(); return a && typeof a === 'object' ? a : null; } catch (e) { return null; }
  }

  function actorFor(kind, a) {
    const acts = active && active.actors;
    if (!acts) return null;
    if (kind === 'hero') return acts.hero || null;
    if (kind === 'boss') return acts.boss || null;
    if (kind === 'wraith') {
      if (activesWraith && activesWraith.group) return activesWraith;
      const list = acts.enemies || [];
      return list[0] || null;
    }
    if (kind === 'npc') {
      const list = acts.npcs || [];
      if (a && a.npcRole) { const m = list.find((n) => n && n.role === a.npcRole); if (m) return m; }
      return list[0] || null;
    }
    if (kind === 'altar') return null; // FX 전용(원점)
    return null;
  }

  function captureActors(def) {
    // 이 컷의 actions 가 쓰는 배우만 스냅샷 — 첫 등장 시점 기준(매 프레임 재캡처 금지)
    const snaps = { hero: null, boss: null, wraith: null, npc: null };
    const acts = readActors();
    if (!acts) return snaps;
    active.actors = acts;
    const wantHero = def.actions.some((a) => a.actor === 'hero');
    const wantBoss = def.actions.some((a) => a.actor === 'boss');
    const wantWraith = def.actions.some((a) => a.actor === 'wraith');
    const wantNpc = def.actions.some((a) => a.actor === 'npc');
    if (wantHero && acts.hero) snaps.hero = captureActor(acts.hero);
    if (wantBoss && acts.boss) snaps.boss = captureActor(acts.boss);
    if (wantWraith) { activesWraith = actorFor('wraith', null); if (activesWraith) snaps.wraith = captureActor(activesWraith); }
    if (wantNpc) {
      const list = acts.npcs || [];
      let picked = list[0] || null;
      for (const a of def.actions) if (a.actor === 'npc' && a.npcRole) { const m = list.find((n) => n && n.role === a.npcRole); if (m) { picked = m; break; } }
      if (picked) snaps.npc = captureActor(picked);
    }
    active.snapPick = { npc: snaps.npc ? snaps.npc.actor : null, wraith: snaps.wraith ? snaps.wraith.actor : null };
    return snaps;
  }

  function restoreActorSnap(snap) {
    if (!snap) return;
    const a = snap.actor; if (!a) return;
    const g = a.group; const b = a.body; const m = a.model;
    if (g) { g.position.set(snap.gx, snap.gy, snap.gz); g.rotation.set(snap.rx, snap.ry, snap.rz); }
    if (snap.hasBody && b) { b.position.set(snap.bx, snap.by, snap.bz); b.rotation.set(snap.brx, snap.bry, snap.brz); b.scale.set(snap.bsx, snap.bsy, snap.bsz); }
    if (m && m.armR && m.armR.rotation && typeof m.armR.rotation.set === 'function') {
      try { m.armR.rotation.set(0, 0, 0); m.armL.rotation.set(0, 0, 0); } catch (e) { /* */ }
    }
  }
  function restoreAllActors() {
    if (!active || !active.snaps) return;
    for (const k of ['hero', 'boss', 'wraith', 'npc']) restoreActorSnap(active.snaps[k]);
  }

  /* ── 장면 FX (링 펄스) ─────────────────────────────────────────────── */
  function ensureFxRoot() {
    if (fxRoot) return fxRoot;
    if (!scene || typeof scene.add !== 'function' || typeof THREE.RingGeometry !== 'function' || typeof THREE.MeshBasicMaterial !== 'function') return null;
    try {
      fxRoot = new THREE.Group();
      fxRoot.name = 'Act1StoryCinematicsFX_v49';
      scene.add(fxRoot);
    } catch (e) { fxRoot = null; }
    return fxRoot;
  }
  function spawnFxRing(cue, origin) {
    const root = ensureFxRoot();
    if (!root || !active) return;
    try {
      const color = isFiniteNum(cue.color) ? cue.color : 0xffd27a;
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const geo = new THREE.RingGeometry(0.86, 1.0, 56);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(origin[0], Math.max(0.08, origin[1] - 2.45), origin[2]);
      mesh.scale.setScalar(0.3);
      mesh.visible = false;
      root.add(mesh);
      active.fx.push({ mesh, mat, geo, at: cue.at, dur: cue.dur, scale: isFiniteNum(cue.scale) ? cue.scale : 3.6 });
    } catch (e) { motionErrors += 1; }
  }
  function updateFx(time) {
    if (!active || !active.fx.length) return;
    for (let i = active.fx.length - 1; i >= 0; i -= 1) {
      const f = active.fx[i];
      const u = (time - f.at) / f.dur;
      if (u < 0) { f.mesh.visible = false; continue; }
      if (u >= 1) {
        try { f.mesh.parent && f.mesh.parent.remove(f.mesh); f.geo.dispose(); f.mat.dispose(); } catch (e) { /* */ }
        active.fx.splice(i, 1);
        continue;
      }
      const k = easeOutCubic(u);
      f.mesh.visible = true;
      f.mesh.scale.setScalar(0.4 + (f.scale - 0.4) * k);
      f.mat.opacity = (1 - u) * 0.85;
      f.mesh.rotation.z = u * 2.4;
    }
  }
  function clearFx() {
    if (!active || !active.fx) return;
    for (const f of active.fx) {
      try { f.mesh.parent && f.mesh.parent.remove(f.mesh); f.geo.dispose(); f.mat.dispose(); } catch (e) { /* */ }
    }
    active.fx.length = 0;
  }

  /* ── 배우 모션 적용(매 프레임, 기준 자세 + 활성 큐 델타) ───────────── */
  function applyActors(time, dt) {
    if (!active) return;
    const snaps = active.snaps || {};
    // 1) 기준 자세로 리셋
    for (const k of ['hero', 'boss', 'wraith', 'npc']) if (snaps[k]) restoreSnapBase(snaps[k]);
    // 2) 활성 큐 델타 누적
    const heroSnap = snaps.hero;
    const modelTouched = { boss: false, wraith: false, npc: false };
    let heroModelUpdate = false;
    const cues = active.def.actions;
    for (let i = 0; i < cues.length; i += 1) {
      const a = cues[i];
      const u = (time - a.at) / a.dur;
      if (u < 0 || u >= 1) continue;
      const uu = clamp01(u);
      const kind = a.actor;
      const snap = snaps[kind] || null;
      if (kind === 'hero' && snap) {
        const g = snap.actor.group; const b = snap.actor.body;
        if (!g) continue;
        if (a.motion === 'step_forward') {
          const d = (isFiniteNum(a.dist) ? a.dist : 0.9) * smooth(uu);
          g.position.x = snap.gx + Math.sin(snap.ry) * d;
          g.position.z = snap.gz + Math.cos(snap.ry) * d;
          if (b) b.position.y = snap.by + Math.abs(Math.sin(uu * Math.PI * 3)) * 0.05;
        } else if (a.motion === 'raise_weapon') {
          g.position.y = snap.gy + Math.sin(uu * Math.PI) * 0.12;
          if (b) b.rotation.x = snap.brx - Math.sin(uu * Math.PI) * 0.08;
        } else if (a.motion === 'draw_weapon' || a.motion === 'gesture') {
          if (b) b.rotation.x = snap.brx - Math.sin(uu * Math.PI) * 0.05;
        }
        heroModelUpdate = true;
      } else if (snap && snap.actor.group && (a.motion === 'emerge' || a.motion === 'roar' || a.motion === 'collapse' || a.motion === 'wave' || a.motion === 'kneel')) {
        const g = snap.actor.group; const b = snap.actor.body; const m = snap.actor.model;
        if (a.motion === 'emerge') {
          const k = easeOutCubic(uu);
          g.position.y = snap.gy - 2.1 * (1 - k);
          if (b) { const s = 0.62 + 0.38 * k; b.scale.set(snap.bsx * s, snap.bsy * s, snap.bsz * s); }
        } else if (a.motion === 'roar') {
          const env = Math.sin(Math.PI * uu);
          if (b) { const s = 1 + 0.07 * env; b.scale.set(snap.bsx * s, snap.bsy * s, snap.bsz * s); }
          if (m && m.armR) { m.armR.rotation.x = -1.45 * env; m.armL.rotation.x = -1.1 * env; }
        } else if (a.motion === 'collapse') {
          const k = easeInQuad(uu);
          g.rotation.x = snap.rx - 1.35 * k;
          g.position.y = snap.gy - 0.45 * k;
          if (m && m.armR) { m.armR.rotation.x = 0.4 * k; m.armL.rotation.x = -0.6 * k; }
        } else if (a.motion === 'wave') {
          const env = Math.sin(Math.PI * Math.min(1, uu * 1.08));
          if (m && m.armR) {
            m.armR.rotation.x = (-2.15 + 0.32 * Math.sin(uu * Math.PI * 7)) * env;
            m.armR.rotation.z = -0.25 * env;
          }
        } else if (a.motion === 'kneel') {
          const env = Math.sin(Math.PI * uu);
          if (b) b.position.y = snap.by - 0.22 * env;
          g.rotation.x = snap.rx + 0.22 * env;
        }
        if (kind === 'boss') modelTouched.boss = true;
        else if (kind === 'wraith') modelTouched.wraith = true;
        else if (kind === 'npc') modelTouched.npc = true;
      }
    }
    // 3) 모델 갱신 — 프록시·본 반영(엔진과 같은 model.update)
    const callModelUpdate = (snap) => {
      if (!snap) return;
      const m = snap.actor.model;
      if (m && typeof m.update === 'function') { try { m.update(dt, time, {}); } catch (e) { motionErrors += 1; } }
    };
    if (snaps.boss) callModelUpdate(snaps.boss); // 등장 전에도 idle 유지
    if (snaps.wraith && modelTouched.wraith) callModelUpdate(snaps.wraith);
    if (snaps.npc && modelTouched.npc) callModelUpdate(snaps.npc);
    // 4) 영웅 핸들(UAL/hero3d) — 무기 모션 클립 구동
    if (heroSnap && heroSnap.actor.handle) {
      const h = heroSnap.actor.handle;
      if (heroModelUpdate && typeof h.update === 'function') { try { h.update(dt, { moving: false }); } catch (e) { motionErrors += 1; } }
    }
  }
  function restoreSnapBase(snap) {
    const a = snap.actor; const g = a.group; const b = a.body; const m = a.model;
    if (g) { g.position.set(snap.gx, snap.gy, snap.gz); g.rotation.set(snap.rx, snap.ry, snap.rz); }
    if (snap.hasBody && b) { b.position.set(snap.bx, snap.by, snap.bz); b.rotation.set(snap.brx, snap.bry, snap.brz); b.scale.set(snap.bsx, snap.bsy, snap.bsz); }
    if (m && m.armR && m.armR.rotation && typeof m.armR.rotation.set === 'function') {
      try { m.armR.rotation.set(0, 0, 0); m.armL.rotation.set(0, 0, 0); } catch (e) { /* */ }
    }
  }

  function triggerCues(time) {
    if (!active) return;
    const cues = active.def.actions;
    for (let i = 0; i < cues.length; i += 1) {
      if (active.cueStarted[i]) continue;
      const a = cues[i];
      if (time < a.at) continue;
      active.cueStarted[i] = true;
      if (FX_MOTIONS.indexOf(a.motion) >= 0) spawnFxRing(Object.assign({ at: a.at, dur: a.dur }, a), active.origin);
      if (a.actor === 'hero' && HERO_MOTIONS.indexOf(a.motion) >= 0) {
        const hs = active.snaps && active.snaps.hero;
        const h = hs && hs.actor ? hs.actor.handle : null;
        if (h && typeof h.triggerAttack === 'function') {
          try { h.triggerAttack(clamp(a.dur, 0.4, 1.2)); } catch (e) { motionErrors += 1; }
        }
      }
    }
  }

  /* ── 카메라 자세 ───────────────────────────────────────────────────── */
  function applyPose(ev, origin, useReducedMotion) {
    const pos = ev.position; const look = ev.look;
    const amp = useReducedMotion ? 0 : clamp(ev.shake, 0, 1) * 0.42;
    const s = cutsceneShakeOffset(ev.time, amp, 1.0);
    camera.position.set(origin[0] + pos[0] + s.x, origin[1] + pos[1] + s.y, origin[2] + pos[2] + s.z);
    camera.lookAt(origin[0] + look[0], origin[1] + look[1], origin[2] + look[2]);
    const roll = ev.roll + s.roll;
    if (roll !== 0) camera.rotateZ(roll);
    if (camera.fov !== ev.fov) {
      camera.fov = ev.fov;
      if (typeof camera.updateProjectionMatrix === 'function') camera.updateProjectionMatrix();
    }
    lastPose = Object.freeze({
      position: Object.freeze([camera.position.x, camera.position.y, camera.position.z]),
      look: Object.freeze([origin[0] + look[0], origin[1] + look[1], origin[2] + look[2]]),
      fov: camera.fov, roll, shake: amp,
    });
    return lastPose;
  }

  function subtitlePayload(index, time) {
    const cue = active.def.subtitles[index];
    return Object.freeze({
      sequenceId: active.def.id, index,
      speaker: cue.speaker, speakerId: cue.speakerId, text: cue.text,
      at: cue.at, duration: cue.dur, time,
      progress: clamp((time - cue.at) / cue.dur, 0, 1),
    });
  }
  function activeSubtitleIndex(def, time) {
    const subs = def.subtitles;
    for (let i = 0; i < subs.length; i += 1) {
      const s = subs[i];
      if (time >= s.at && time < s.at + s.dur) return i;
    }
    return -1;
  }
  function syncSubtitles(time) {
    if (!active) return;
    const idx = activeSubtitleIndex(active.def, time);
    if (idx === active.subIndex) return;
    const prev = active.subIndex;
    active.subIndex = idx;
    if (idx >= 0) callSafe(active.onSubtitle, subtitlePayload(idx, time));
    else if (prev >= 0) callSafe(active.onSubtitle, null);
  }
  function getSubtitle() {
    if (!active || active.subIndex < 0) return null;
    return subtitlePayload(active.subIndex, active.time);
  }
  function stateSnapshot(extra) {
    const playing = !!active;
    const out = {
      playing,
      id: playing ? active.def.id : null,
      ko: playing ? active.def.ko : null,
      time: playing ? active.time : 0,
      duration: playing ? active.def.duration : 0,
      progress: playing ? clamp(active.time / active.def.duration, 0, 1) : 1,
      subtitle: getSubtitle(),
      pose: lastPose,
      reducedMotion,
    };
    if (extra) Object.assign(out, extra);
    return Object.freeze(out);
  }

  /* ── 수명주기 ─────────────────────────────────────────────────────── */
  function play(id, playOpts) {
    if (disposed) return { ok: false, reason: 'disposed' };
    const def = getCinematic(id);
    if (!def) return { ok: false, reason: 'unknown_id' };
    const po = playOpts && typeof playOpts === 'object' ? playOpts : {};
    for (const k of Object.keys(po)) if (PLAY_OPTION_KEYS.indexOf(k) < 0) return { ok: false, reason: 'option:' + k };
    let origin = [0, 0, 0];
    if (po.origin !== undefined) {
      if (!Array.isArray(po.origin) || po.origin.length !== 3 || po.origin.some((v) => !isFiniteNum(v) || Math.abs(v) > 500)) return { ok: false, reason: 'origin' };
      origin = [po.origin[0], po.origin[1], po.origin[2]];
    }
    if (active) skip(); // 진행 중 교체 — 이전 컷 조용히 복원
    savedCam = captureCamera();
    active = {
      def, time: 0, subIndex: -1,
      onSubtitle: typeof po.onSubtitle === 'function' ? po.onSubtitle : baseOnSubtitle,
      onComplete: typeof po.onComplete === 'function' ? po.onComplete : baseOnComplete,
      origin,
      reducedMotion: typeof po.reducedMotion === 'boolean' ? po.reducedMotion : reducedMotion,
      snaps: null, actors: null, snapPick: null, fx: [], cueStarted: new Array(def.actions.length).fill(false),
      enter: true,
    };
    active.snaps = captureActors(def);
    // 등장 시점에 이미 지난 큐(0초) 처리 + 첫 자세
    const ev = evaluateCutscene(def, 0);
    if (ev) applyPose(ev, origin, active.reducedMotion);
    syncSubtitles(0);
    triggerCues(0);
    applyActors(0, 0);
    updateFx(0);
    return Object.freeze({ ok: true, id: def.id, ko: def.ko, duration: def.duration });
  }

  function update(dt) {
    if (disposed) return stateSnapshot({ updated: false, completed: false });
    if (!active) return stateSnapshot({ updated: false, completed: false });
    if (!isFiniteNum(dt) || dt <= 0) return stateSnapshot({ updated: false, completed: false });
    const def = active.def;
    active.time = Math.min(def.duration, active.time + dt);
    const ev = evaluateCutscene(def, active.time);
    if (ev) applyPose(ev, active.origin, active.reducedMotion);
    syncSubtitles(active.time);
    triggerCues(active.time);
    applyActors(active.time, dt);
    updateFx(active.time);
    if (active.time >= def.duration) {
      const id = def.id; const dur = def.duration;
      const onComplete = active.onComplete;
      if (active.subIndex >= 0) { active.subIndex = -1; callSafe(active.onSubtitle, null); }
      restoreAllActors(); clearFx(); restoreCamera();
      active = null;
      callSafe(onComplete, Object.freeze({ id, duration: dur }));
      return stateSnapshot({ updated: true, completed: true, id, duration: dur });
    }
    return stateSnapshot({ updated: true, completed: false });
  }

  function skip() {
    if (disposed || !active) {
      if (savedCam) restoreCamera();
      return Object.freeze({ ok: false, skipped: false, id: null, restored: false });
    }
    const id = active.def.id; const time = active.time;
    const hadSub = active.subIndex >= 0; const onSub = active.onSubtitle;
    active.subIndex = -1;
    if (hadSub) callSafe(onSub, null);
    restoreAllActors(); clearFx(); restoreCamera();
    active = null;
    return Object.freeze({ ok: true, skipped: true, id, time, restored: true });
  }

  function seek(t) {
    if (disposed || !active) return false;
    if (!isFiniteNum(t)) return false;
    active.time = clamp(t, 0, active.def.duration);
    const ev = evaluateCutscene(active.def, active.time);
    if (ev) applyPose(ev, active.origin, active.reducedMotion);
    syncSubtitles(active.time);
    triggerCues(active.time);
    applyActors(active.time, 0);
    updateFx(active.time);
    return true;
  }

  function getState() { return stateSnapshot({ updated: false, completed: false }); }
  function isPlaying() { return !!active && !disposed; }
  function getActiveId() { return active ? active.def.id : null; }
  function getTime() { return active ? active.time : 0; }
  function getDuration() { return active ? active.def.duration : 0; }
  function getProgress() { return active ? clamp(active.time / active.def.duration, 0, 1) : 0; }
  function setReducedMotion(v) { if (typeof v === 'boolean') reducedMotion = v; return reducedMotion; }
  function getReducedMotion() { return reducedMotion; }
  function getErrorCounts() { return { callbackErrors, motionErrors }; }

  function dispose() {
    if (disposed) return { disposed: true, alreadyDisposed: true };
    if (active) skip();
    if (fxRoot) { try { fxRoot.parent && fxRoot.parent.remove(fxRoot); } catch (e) { /* */ } fxRoot = null; }
    disposed = true;
    return { disposed: true, alreadyDisposed: false };
  }

  return {
    kind: 'story_cinematic_player', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    camera,
    play, update, skip, seek,
    getState, getSubtitle, isPlaying, getActiveId, getTime, getDuration, getProgress,
    setReducedMotion, getReducedMotion, getErrorCounts, getLastPose: () => lastPose,
    dispose, isDisposed: () => disposed,
  };
}

export default {
  MODULE_ID, MODULE_VERSION, ACTORS, MOTIONS, STORY_CINEMATICS, CINEMATIC_IDS,
  getCinematic, listCinematics, validateCinematic, validateCatalog, createStoryCinematicPlayer,
};
