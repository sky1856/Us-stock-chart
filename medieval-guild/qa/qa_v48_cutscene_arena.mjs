// qa_v48_cutscene_arena.mjs — 《다크 솔트》 다크초코 3D 엔진 v4.8 「실시간 3D 컷신 카메라 감독 · 보스 아레나 금빛 마법진」 Node 단위 QA
// 실행: node --experimental-default-type=module medieval-guild/qa/qa_v48_cutscene_arena.mjs
//        (예: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/qa_v48_cutscene_arena.mjs)
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · 정적 규율(no import/require/Math.random/DOM) · 동결 상수 · 옵션 fail-closed
//  · 컷신: 4종 프리셋 검증 · 이징(linear/smoothstep/cubic) · 키프레임 연속성 · FOV/롤/셰이크 보간 ·
//    play/update 자연 종료 복원 · 자막 큐 콜백 · skip 즉시 복원/조작 잠금 해제(멱등) · seek · origin 오프셋 ·
//    reducedMotion 셰이크 0 · 콜백 예외 격리 · 진행 중 교체 · dispose · 잘못된 런타임 입력 무시
//  · 아레나: 옵션/프리셋 fail-closed · 메시 3개(드로우콜 3) · ShaderMaterial 플래그 · 유니폼 초기값 ·
//    GLSL 소스 정합 · update(t) 결정론/NaN 무시 · setPhase/setIntensity/setVisible ·
//    dispose 정확히 1회(멱등 · geometry/material.dispose 스파이) · 타겟 하이라이트 링(드로우콜 1)
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import CS, {
  MODULE_ID as CS_ID, MODULE_VERSION as CS_VER,
  EASING_IDS, EASE_FN, CUTSCENE_DEFAULTS, CUTSCENE_RANGES, KEYFRAME_RANGES,
  SEQUENCES, SEQUENCE_IDS, SEQUENCE_INDEX,
  easeCutscene, getSequence, validateSequence, evaluateCutscene, sampleCutscene,
  cutsceneShakeOffset, normalizeDirectorOptions, createCutsceneDirector,
} from '../src/dungeon/darkchoco_cutscene_v48.js';
import AR, {
  MODULE_ID as AR_ID, MODULE_VERSION as AR_VER,
  ARENA_DEFAULTS, ARENA_RANGES, ARENA_PRESETS, ARENA_PRESET_IDS,
  HIGHLIGHT_DEFAULTS, HIGHLIGHT_RANGES, SHADER_SOURCES,
  ARENA_VERTEX_SHADER, SIGIL_FRAGMENT_SHADER, RUNE_FRAGMENT_SHADER, WAVE_FRAGMENT_SHADER, HIGHLIGHT_FRAGMENT_SHADER,
  normalizeArenaOptions, normalizeHighlightOptions, createBossArena, createTargetHighlightRing,
} from '../src/dungeon/darkchoco_arena_v48.js';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');
if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name); }
}
function throwsType(fn, ctor, name) {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  check(name, err !== null && (ctor ? err instanceof ctor : true));
  if (err && ctor && !(err instanceof ctor)) console.log('  → got ' + err.constructor.name + ': ' + err.message);
}
const near = (a, b, eps = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
const nearArr = (a, b, eps = 1e-6) => a.length === b.length && a.every((v, i) => near(v, b[i], eps));
const allFinite = (arr) => arr.every((v) => Number.isFinite(v));
const hexNear = (hex, want) => {
  const dr = Math.abs(((hex >> 16) & 255) - ((want >> 16) & 255));
  const dg = Math.abs(((hex >> 8) & 255) - ((want >> 8) & 255));
  const db = Math.abs((hex & 255) - (want & 255));
  return dr <= 1 && dg <= 1 && db <= 1;
};
const isFrozenDeep = (o) => { if (!o || typeof o !== 'object') return true; if (!Object.isFrozen(o)) return false; return Object.keys(o).every((k) => isFrozenDeep(o[k])); };
const CS_SOURCE = readFileSync(new URL('../src/dungeon/darkchoco_cutscene_v48.js', import.meta.url), 'utf8');
const AR_SOURCE = readFileSync(new URL('../src/dungeon/darkchoco_arena_v48.js', import.meta.url), 'utf8');

/* ════════════════════ 1. 정적 규율 · 상수 · THREE ════════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
for (const [label, src] of [['cutscene', CS_SOURCE], ['arena', AR_SOURCE]]) {
  check(label + ': Math.random 없음', !src.includes('Math.random('));
  check(label + ': 정적 import 없음', !/^\s*import\s/m.test(src));
  check(label + ': require 없음', !src.includes('require('));
  check(label + ': DOM(window/document) 없음', !/(^|[^\w])(window|document|navigator)\./.test(src));
  check(label + ': Date.now/performance.now 없음', !/(Date\.now|performance\.now)/.test(src));
}
check('cutscene MODULE_ID/VERSION', CS_ID === 'darkchoco_cutscene_v48' && CS_VER === '48.0.0');
check('arena MODULE_ID/VERSION', AR_ID === 'darkchoco_arena_v48' && AR_VER === '48.0.0');
check('cutscene default export = named set', CS.createCutsceneDirector === createCutsceneDirector && CS.evaluateCutscene === evaluateCutscene && CS.SEQUENCES === SEQUENCES);
check('arena default export = named set', AR.createBossArena === createBossArena && AR.createTargetHighlightRing === createTargetHighlightRing && AR.SHADER_SOURCES === SHADER_SOURCES);
check('동결 상수(cutscene)', isFrozenDeep(SEQUENCES) && isFrozenDeep(CUTSCENE_DEFAULTS) && isFrozenDeep(CUTSCENE_RANGES) && isFrozenDeep(KEYFRAME_RANGES) && Object.isFrozen(EASING_IDS) && Object.isFrozen(EASE_FN));
check('동결 상수(arena)', isFrozenDeep(ARENA_DEFAULTS) && isFrozenDeep(ARENA_RANGES) && isFrozenDeep(ARENA_PRESETS) && isFrozenDeep(HIGHLIGHT_DEFAULTS) && isFrozenDeep(HIGHLIGHT_RANGES) && isFrozenDeep(SHADER_SOURCES));
check('동결 상수(SEQUENCE_IDS/INDEX)', Object.isFrozen(SEQUENCE_IDS) && Object.isFrozen(SEQUENCE_INDEX) && Object.isFrozen(ARENA_PRESET_IDS));

/* ════════════════════ 2. 컷신 프리셋 4종 ════════════════════ */
const EXPECTED_IDS = ['goddess_awakening', 'ash_gate_departure', 'catacomb_unseal', 'azgoras_entrance'];
check('시퀀스 4종 id', SEQUENCE_IDS.length === 4 && EXPECTED_IDS.every((id, i) => SEQUENCE_IDS[i] === id));
check('SEQUENCE_INDEX 정합', EXPECTED_IDS.every((id, i) => SEQUENCE_INDEX[id] === i));
check('한글 제목 4종', getSequence('goddess_awakening').ko === '초코 여신 강림' && getSequence('ash_gate_departure').ko === '잿빛 성문 출정'
  && getSequence('catacomb_unseal').ko === '카타콤 봉인 해제' && getSequence('azgoras_entrance').ko === '아즈고라스 등장');
check('미지의 id → getSequence null', getSequence('nope') === null && getSequence(null) === null && getSequence(42) === null);
for (const id of SEQUENCE_IDS) {
  const seq = SEQUENCES[id];
  check(id + ': validateSequence 0 오류', validateSequence(seq).length === 0);
  check(id + ': 키프레임 4개·t=0 시작·마지막 t=duration', seq.keyframes.length === 4 && seq.keyframes[0].t === 0 && seq.keyframes[3].t === seq.duration);
  check(id + ': 자막 3개 · 일렬 비겹침', seq.subtitles.length === 3 && seq.subtitles.every((s, i) => i === 0 || s.at >= seq.subtitles[i - 1].at + seq.subtitles[i - 1].dur - 1e-9));
  check(id + ': 키프레임 값 유한·범위', seq.keyframes.every((k) => allFinite(k.pos) && allFinite(k.look) && k.fov >= KEYFRAME_RANGES.fov.min && k.fov <= KEYFRAME_RANGES.fov.max
    && k.shake >= 0 && k.shake <= 1 && EASING_IDS.includes(k.ease)));
  check(id + ': 자막 필드 · 한글 텍스트', seq.subtitles.every((s) => s.speaker.length > 0 && /^[a-z][a-z0-9_]*$/.test(s.speakerId) && s.text.length > 4 && s.at + s.dur <= seq.duration + 1e-9));
}
check('goddess: smoothstep→cubic→smoothstep 이징', SEQUENCES.goddess_awakening.keyframes.map((k) => k.ease).join(',') === 'smoothstep,cubic,cubic,smoothstep');
check('azgoras: 최대 셰이크 0.2', SEQUENCES.azgoras_entrance.keyframes[2].shake === 0.2);

function makeSeq(overrides) {
  return Object.assign({
    id: 'test_seq', ko: '테스트', act: 1, desc: 't', duration: 2,
    keyframes: [
      { t: 0, pos: [0, 0, 0], look: [0, 0, 0], fov: 40, ease: 'linear', shake: 0, roll: 0 },
      { t: 2, pos: [2, 4, 6], look: [1, 2, 3], fov: 60, ease: 'linear', shake: 0, roll: 0 },
    ],
    subtitles: [{ at: 0.5, dur: 1, speaker: '나', speakerId: 'me', text: '안녕하세요' }],
  }, overrides);
}
check('validateSequence 정상 커스텀 0오류', validateSequence(makeSeq({})).length === 0);
check('validateSequence: 자막 겹침 검출', validateSequence(makeSeq({ subtitles: [{ at: 0.5, dur: 1, speaker: '나', speakerId: 'me', text: '하나둘' }, { at: 1.2, dur: 0.5, speaker: '나', speakerId: 'me', text: '셋넷다' }] })).some((e) => e.includes('겹칩니다')));
check('validateSequence: 시간 비증가 검출', validateSequence(makeSeq({ keyframes: [{ t: 0, pos: [0, 0, 0], look: [0, 0, 0], fov: 40, ease: 'linear', shake: 0, roll: 0 }, { t: 0, pos: [1, 1, 1], look: [0, 0, 0], fov: 40, ease: 'linear', shake: 0, roll: 0 }], duration: 0 })).length > 0);
check('validateSequence: duration≠마지막 t 검출', validateSequence(makeSeq({ duration: 3 })).some((e) => e.includes('duration')));
check('validateSequence: 나쁜 ease 검출', validateSequence(makeSeq({ keyframes: [{ t: 0, pos: [0, 0, 0], look: [0, 0, 0], fov: 40, ease: 'bounce', shake: 0, roll: 0 }, { t: 2, pos: [1, 1, 1], look: [0, 0, 0], fov: 40, ease: 'linear', shake: 0, roll: 0 }] })).some((e) => e.includes('ease')));

/* ════════════════════ 3. 이징 · 타임라인 평가 ════════════════════ */
check('ease linear', near(EASE_FN.linear(0.25), 0.25));
check('ease smoothstep 0.5 = 0.5 · 0.25 = 0.15625', near(EASE_FN.smoothstep(0.5), 0.5) && near(EASE_FN.smoothstep(0.25), 0.15625));
check('ease cubic 0.25 = 0.0625 · 0.5 = 0.5 · 0.75 = 0.9375', near(EASE_FN.cubic(0.25), 0.0625) && near(EASE_FN.cubic(0.5), 0.5) && near(EASE_FN.cubic(0.75), 0.9375));
check('easeCutscene: 포화·미지 null', near(easeCutscene('cubic', -3), 0) && near(easeCutscene('cubic', 9), 1) && easeCutscene('bounce', 0.5) === null && easeCutscene(null, 0.5) === null);

const G = SEQUENCES.goddess_awakening;
const A = SEQUENCES.azgoras_entrance;
const e0 = evaluateCutscene(G, 0);
check('evaluate t=0 = 첫 키프레임', nearArr(e0.position, G.keyframes[0].pos) && nearArr(e0.look, G.keyframes[0].look) && near(e0.fov, 46) && e0.segment === 0 && e0.localT === 0);
const eEnd = evaluateCutscene(G, G.duration);
check('evaluate t=duration = 마지막 키프레임', nearArr(eEnd.position, G.keyframes[3].pos) && nearArr(eEnd.look, G.keyframes[3].look) && near(eEnd.fov, 42) && eEnd.segment === 2 && eEnd.localT === 1);
check('evaluate t<0 → t=0 클램프', nearArr(evaluateCutscene(G, -5).position, G.keyframes[0].pos) && evaluateCutscene(G, -5).time === 0);
check('evaluate t>duration → 끝 클램프', nearArr(evaluateCutscene(G, 999).position, G.keyframes[3].pos) && evaluateCutscene(G, 999).time === G.duration);
check('evaluate NaN t → 0 취급', nearArr(evaluateCutscene(G, NaN).position, G.keyframes[0].pos));
check('evaluate 결정론(같은 t 두 번 동일)', JSON.stringify(evaluateCutscene(A, 5.4321)) === JSON.stringify(evaluateCutscene(A, 5.4321)));
check('evaluate null 안전', evaluateCutscene(null, 1) === null && evaluateCutscene({}, 1) === null);

// smoothstep 구간 중점 = 정확히 선형 중간값
const gm = evaluateCutscene(G, G.keyframes[1].t / 2);
check('goddess 0→3.2 smoothstep 중점 = 중앙값', near(gm.eased, 0.5, 1e-9) && nearArr(gm.position, [2.4, 2.6, 10.5]) && near(gm.fov, 43) && near(gm.look[1], 3.4));
// cubic 구간 25% 지점 = 0.0625 이징
const a25 = evaluateCutscene(A, 3.4 + (6.8 - 3.4) * 0.25);
check('azgoras 3.4→6.8 cubic 25% = 0.0625 이징', near(a25.eased, 0.0625, 1e-9)
  && nearArr(a25.position, [3.2 + (0.85 - 3.2) * 0.0625, 2.6 + (1.75 - 2.6) * 0.0625, 9.6 + (5.4 - 9.6) * 0.0625])
  && near(a25.fov, 42 + (34 - 42) * 0.0625));
// 키프레임 경계 연속성 (좌극한 = 키프레임 값)
for (const id of SEQUENCE_IDS) {
  const seq = SEQUENCES[id];
  let ok = true;
  for (let k = 1; k < seq.keyframes.length; k += 1) {
    const key = seq.keyframes[k];
    const left = evaluateCutscene(seq, key.t - 1e-7);
    const at = evaluateCutscene(seq, key.t);
    if (!nearArr(left.position, key.pos, 1e-4) || !nearArr(at.position, key.pos, 1e-9) || !near(at.fov, key.fov)) ok = false;
    if (left.segment !== k - 1 || at.segment !== Math.min(k, seq.keyframes.length - 2)) ok = false;
  }
  check(id + ': 키프레임 경계 좌연속 · 세그먼트 인덱스', ok);
}
// push-in 구간 FOV 단조 감소
let prevFov = Infinity; let mono = true;
for (let t = 3.4; t <= 6.8 + 1e-9; t += 0.1) { const f = evaluateCutscene(A, t).fov; if (f > prevFov + 1e-9) mono = false; prevFov = f; }
check('azgoras 푸시인 FOV 단조 감소(42→34)', mono && near(evaluateCutscene(A, 6.8).fov, 34));
check('sampleCutscene: id 샘플 · 미지 null', nearArr(sampleCutscene('azgoras_entrance', 6.8).position, [0.85, 1.75, 5.4]) && sampleCutscene('nope', 1) === null);

/* ════════════════════ 4. 셰이크 노이즈 ════════════════════ */
const sh0 = cutsceneShakeOffset(1.23, 0, 1);
check('shake 진폭 0 → 영벡터', sh0.x === 0 && sh0.y === 0 && sh0.z === 0 && sh0.roll === 0);
const shA = cutsceneShakeOffset(1.23, 0.2, 1);
const shB = cutsceneShakeOffset(1.23, 0.2, 1);
check('shake 결정론 · 비영 · 진폭 상한', JSON.stringify(shA) === JSON.stringify(shB) && Math.abs(shA.x) > 1e-6 && Math.abs(shA.x) <= 0.2 && Math.abs(shA.roll) <= 0.2 * 0.35 + 1e-9);
check('shake NaN/음수 안전', JSON.stringify(cutsceneShakeOffset(NaN, 0.2, 1)) === JSON.stringify(cutsceneShakeOffset(0, 0.2, 1)));

/* ════════════════════ 5. 감독 옵션 검증 (fail-closed) ════════════════════ */
function makeCamera() {
  const cam = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 220);
  cam.position.set(3.5, 7.25, 11.125);
  cam.lookAt(0.5, 1.5, -2.5);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  return cam;
}
const cam0 = makeCamera();
const camSnap = () => ({ p: cam0.position.toArray(), q: cam0.quaternion.toArray(), fov: cam0.fov });
throwsType(() => createCutsceneDirector(null, { camera: cam0 }), TypeError, 'THREE 누락 → TypeError');
throwsType(() => createCutsceneDirector({}, { camera: cam0 }), TypeError, '가짜 THREE → TypeError');
throwsType(() => createCutsceneDirector(THREE, {}), TypeError, 'camera 누락 → TypeError');
throwsType(() => createCutsceneDirector(THREE, { camera: { fov: 40 } }), TypeError, '불완전 camera → TypeError');
throwsType(() => createCutsceneDirector(THREE, { camera: cam0, bogus: 1 }), TypeError, '알 수 없는 옵션 → TypeError');
throwsType(() => createCutsceneDirector(THREE, { camera: cam0, timeScale: 99 }), RangeError, 'timeScale 범위 밖 → RangeError');
throwsType(() => createCutsceneDirector(THREE, { camera: cam0, timeScale: NaN }), TypeError, 'timeScale NaN → TypeError');
throwsType(() => createCutsceneDirector(THREE, { camera: cam0, reducedMotion: 'yes' }), TypeError, 'reducedMotion 비bool → TypeError');
throwsType(() => createCutsceneDirector(THREE, { camera: cam0, controls: 5 }), TypeError, 'controls 비객체 → TypeError');
throwsType(() => createCutsceneDirector(THREE, { camera: cam0, onSubtitle: 'x' }), TypeError, 'onSubtitle 비함수 → TypeError');
throwsType(() => createCutsceneDirector(THREE, { camera: cam0, maxShake: 9 }), RangeError, 'maxShake 범위 밖 → RangeError');
const normDir = normalizeDirectorOptions({ camera: cam0 });
check('normalizeDirectorOptions 기본값', normDir.timeScale === 1 && normDir.reducedMotion === false && normDir.maxShake === CUTSCENE_DEFAULTS.maxShake && normDir.controls === null);

/* ════════════════════ 6. 감독 생애주기 (정확 자세는 reducedMotion) ════════════════════ */
{
  const cam = makeCamera();
  const ctrl = { enabled: true };
  const base = camSnap.call(null, cam);
  const baseP = cam.position.toArray(); const baseQ = cam.quaternion.toArray(); const baseF = cam.fov;
  cam.zoom = 1.25;
  const subs = []; const comps = [];
  let projCalls = 0; const origProj = cam.updateProjectionMatrix.bind(cam);
  cam.updateProjectionMatrix = () => { projCalls += 1; origProj(); };
  const dir = createCutsceneDirector(THREE, {
    camera: cam, controls: ctrl, reducedMotion: true,
    onSubtitle: (s) => subs.push(s), onComplete: (c) => comps.push(c),
  });
  check('초기 상태: not playing', !dir.isPlaying() && dir.getActiveId() === null && dir.getSubtitle() === null);
  check('idle update 는 무시', dir.update(1).updated === false && cam.position.toArray().join(',') === baseP.join(','));
  check('idle skip 은 no-op', dir.skip().ok === false && dir.skip().skipped === false);
  check('idle seek 은 false', dir.seek(1) === false);

  const r = dir.play('azgoras_entrance');
  check('play 성공 반환', r && r.ok === true && r.id === 'azgoras_entrance' && r.ko === '아즈고라스 등장' && r.duration === 11);
  check('play → controls.enabled=false 잠금', ctrl.enabled === false && dir.getState().locked === true);
  const at0 = evaluateCutscene(A, 0);
  check('play 즉시 t=0 자세 적용(위치·FOV)', nearArr(cam.position.toArray(), at0.position) && cam.fov === 48 && dir.isPlaying() && dir.getActiveId() === 'azgoras_entrance');
  check('play 즉시 projection 갱신', projCalls >= 1);
  check('play 직후 자막 없음(첫 큐 0.4)', dir.getSubtitle() === null && subs.length === 0);

  // 자막 큐 진입
  dir.update(0.39);
  check('t=0.39 자막 없음', dir.getSubtitle() === null && subs.length === 0);
  dir.update(0.02); // 0.41
  check('t=0.41 자막 1번 진입 · 콜백', subs.length === 1 && subs[0] && subs[0].sequenceId === 'azgoras_entrance' && subs[0].index === 0
    && subs[0].speaker === '나레이션' && subs[0].speakerId === 'narrator' && subs[0].text.includes('불타는 심연 제단') && Object.isFrozen(subs[0]));
  check('getSubtitle 진행률', near(dir.getSubtitle().progress, (0.41 - 0.4) / 2.8, 0.01));

  // 같은 자막 구간 연속 update → 중복 콜백 없음
  dir.update(0.5); // 0.91
  check('같은 자막 구간 중복 콜백 없음', subs.length === 1);

  // 자막 2 전환 (3.4)
  dir.update(3.0); // 3.91
  check('t=3.91 자막 2(아즈고라스) 전환', subs.length === 2 && subs[1].index === 1 && subs[1].speaker === '아즈고라스' && subs[1].speakerId === 'azgorath' && subs[1].text.includes('검은 소금의 채무'));

  // 중간 자세 = evaluate 와 정확히 일치(reducedMotion)
  const evT = dir.getTime();
  const evNow = evaluateCutscene(A, evT);
  check('update 자세 = evaluateCutscene(정확 · reducedMotion)', nearArr(cam.position.toArray(), evNow.position, 1e-6) && near(cam.fov, evNow.fov, 1e-6) && projCalls >= 2);
  // lookAt 적용 확인: 카메라 전방(-Z)이 look 방향과 일치
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
  const want = new THREE.Vector3(...evNow.look).sub(cam.position).normalize();
  check('lookAt → 카메라 전방 = 시선 벡터', fwd.dot(want) > 0.9999);

  // 자막 3 (7.2) · 자막 종료 null (10.6)
  dir.update(3.2); // 7.11 → 아직 자막 2 (3.4+3.6=7.0 → wait 7.11 > 7.0, before 7.2 → null 통지 후 7.2 진입)
  check('t=7.11 자막2 종료 null 통지', subs.length === 3 && subs[2] === null);
  dir.update(0.2); // 7.31
  check('t=7.31 자막 3(발렌)', subs.length === 4 && subs[3].index === 2 && subs[3].speaker === '발렌' && subs[3].text.includes('아즈고라스를 찌르기'));
  dir.update(3.3); // 10.61 → 자막3 종료(10.6) null
  check('t=10.61 자막 종료 null', dir.getSubtitle() === null && subs.length === 5 && subs[4] === null && dir.isPlaying());
  const stEnd = dir.update(1.0); // 11.0 완료
  check('자연 종료: completed · playing false', stEnd.completed === true && stEnd.playing === false && !dir.isPlaying());
  check('자연 종료: onComplete 1회 {id,duration}', comps.length === 1 && comps[0].id === 'azgoras_entrance' && comps[0].duration === 11 && Object.isFrozen(comps[0]));
  check('자연 종료: 카메라 자세 정확 복원(위치·쿼터니언·FOV·zoom)', nearArr(cam.position.toArray(), baseP) && nearArr(cam.quaternion.toArray(), baseQ) && cam.fov === baseF && cam.zoom === 1.25);
  check('자연 종료: controls 잠금 해제', ctrl.enabled === true && dir.getState().locked === false);
  check('종료 후 update 무시', dir.update(0.1).updated === false && comps.length === 1);
  dir.dispose();
}

/* ════════════════════ 7. skip · 교체 · seek · origin · timeScale ════════════════════ */
{
  const cam = makeCamera();
  const baseP = cam.position.toArray(); const baseQ = cam.quaternion.toArray(); const baseF = cam.fov;
  const ctrl = { enabled: true };
  const subs = []; const comps = [];
  const dir = createCutsceneDirector(THREE, { camera: cam, controls: ctrl, reducedMotion: true, onSubtitle: (s) => subs.push(s), onComplete: (c) => comps.push(c) });
  dir.play('goddess_awakening');
  dir.update(1.0); // narrator 자막 active
  check('skip 전: 자막 active · controls 잠금', dir.getSubtitle() !== null && ctrl.enabled === false && cam.position.toArray().join(',') !== baseP.join(','));
  const sk = dir.skip();
  check('skip: 즉시 원위치 복원 · 잠금 해제', sk.ok === true && sk.skipped === true && sk.id === 'goddess_awakening' && sk.time === 1 && sk.restored === true && sk.controlsRestored === true);
  check('skip 후: 카메라·controls 원복 · playing false · 자막 null 통지', nearArr(cam.position.toArray(), baseP) && nearArr(cam.quaternion.toArray(), baseQ) && cam.fov === baseF && ctrl.enabled === true
    && !dir.isPlaying() && subs[subs.length - 1] === null && comps.length === 0);
  const sk2 = dir.skip();
  check('skip 멱등(2회차 no-op)', sk2.ok === false && sk2.skipped === false && ctrl.enabled === true);
  check('skip 후 재생 가능', dir.play('ash_gate_departure').ok === true && ctrl.enabled === false);
  // 진행 중 다른 컷신으로 교체 — 원위치(기본 자세) 기준 저장이어야 한다
  dir.update(4.0);
  const repl = dir.play('catacomb_unseal');
  check('진행 중 교체: 새 id 활성 · 이전 자막 null 통지', repl.ok === true && dir.getActiveId() === 'catacomb_unseal' && subs[subs.length - 1] === null);
  dir.update(100); // 자연 종료
  check('교체 후 종료 시 원래 기본 자세로 복원(중간 자세 아님)', nearArr(cam.position.toArray(), baseP) && nearArr(cam.quaternion.toArray(), baseQ) && cam.fov === baseF && ctrl.enabled === true && comps.length === 1);

  // 잘못된 play 입력
  check('미지 id → false', dir.play('nope') === false && !dir.isPlaying());
  check('잘못된 play 옵션 → false', dir.play('azgoras_entrance', { bogus: 1 }) === false && dir.play('azgoras_entrance', { timeScale: 99 }) === false
    && dir.play('azgoras_entrance', { origin: [1, 2] }) === false && dir.play('azgoras_entrance', { reducedMotion: 'no' }) === false && dir.play('azgoras_entrance', { onSubtitle: 5 }) === false);
  check('잘못된 play 는 상태 미변경', !dir.isPlaying() && ctrl.enabled === true);

  // origin 오프셋 + timeScale
  dir.play('azgoras_entrance', { origin: [10, 0.5, -5], timeScale: 2 });
  check('origin 오프셋 t=0 자세', nearArr(cam.position.toArray(), [10, 0.5 + 6.2, -5 + 15.2]));
  dir.update(0.5);
  check('timeScale 2 → 0.5초에 1.0초 진행', near(dir.getTime(), 1.0, 1e-9));
  check('origin 오프셋 t=1 자세', nearArr(cam.position.toArray(), [10 + evaluateCutscene(A, 1).position[0], 0.5 + evaluateCutscene(A, 1).position[1], -5 + evaluateCutscene(A, 1).position[2]], 1e-6));
  check('seek(6.8): FOV 34 · 자막 아즈고라스', dir.seek(6.8) === true && near(cam.fov, 34, 1e-6) && dir.getSubtitle() && dir.getSubtitle().index === 1 && near(dir.getTime(), 6.8));
  check('seek(-1) → 0 · seek(NaN) false · seek(999) → duration', dir.seek(-1) === true && dir.getTime() === 0 && dir.seek(NaN) === false && dir.seek(999) === true && dir.getTime() === 11 && dir.isPlaying());
  dir.dispose();
  check('dispose 중 재생 → skip 복원', nearArr(cam.position.toArray(), baseP) && ctrl.enabled === true && dir.isDisposed());
  const d2 = dir.dispose();
  check('dispose 멱등', d2.disposed === true && d2.alreadyDisposed === true);
  check('dispose 후 play/update/seek 무해', dir.play('goddess_awakening') === false && dir.update(0.1).updated === false && dir.seek(1) === false);
}

/* ════════════════════ 8. 셰이크 발현 · 콜백 예외 격리 · controls 없음 ════════════════════ */
{
  const camA = makeCamera(); const camB = makeCamera();
  const dirA = createCutsceneDirector(THREE, { camera: camA, controls: null, reducedMotion: false });
  const dirB = createCutsceneDirector(THREE, { camera: camB, controls: null, reducedMotion: false });
  dirA.play('azgoras_entrance'); dirB.play('azgoras_entrance');
  dirA.seek(6.8); dirB.seek(6.8);
  const ev = evaluateCutscene(A, 6.8);
  const off = camA.position.toArray().map((v, i) => v - ev.position[i]);
  check('셰이크 발현: reducedMotion=false → 위치 오프셋 비영 · maxShake 이내', off.some((v) => Math.abs(v) > 1e-5) && off.every((v) => Math.abs(v) <= CUTSCENE_DEFAULTS.maxShake + 1e-6));
  check('셰이크 결정론: 두 감독 동일', nearArr(camA.position.toArray(), camB.position.toArray(), 1e-9) && nearArr(camA.quaternion.toArray(), camB.quaternion.toArray(), 1e-9));
  const dirR = createCutsceneDirector(THREE, { camera: makeCamera(), controls: null, reducedMotion: true });
  dirR.play('azgoras_entrance'); dirR.seek(6.8);
  check('reducedMotion=true → 셰이크 0', nearArr(dirR.camera.position.toArray(), ev.position, 1e-6));
  dirR.setReducedMotion(false);
  dirR.seek(6.8);
  check('setReducedMotion 런타임 반영 · 잘못된 값 무시', nearArr(dirR.camera.position.toArray(), camA.position.toArray(), 1e-9) && dirR.setReducedMotion('x') === false);
  check('setTimeScale 런타임 · 잘못된 값 무시', dirR.setTimeScale(2) === 2 && dirR.setTimeScale(0.05) === 2 && dirR.setTimeScale('fast') === 2);
  dirR.dispose(); dirA.dispose(); dirB.dispose();

  // 콜백 예외 격리
  const camE = makeCamera(); const basePE = camE.position.toArray(); const ctrlE = { enabled: true };
  let completeCalled = false;
  const dirE = createCutsceneDirector(THREE, {
    camera: camE, controls: ctrlE, reducedMotion: true,
    onSubtitle: () => { throw new Error('subtitle boom'); },
    onComplete: () => { completeCalled = true; throw new Error('complete boom'); },
  });
  dirE.play('catacomb_unseal');
  let threw = false;
  try { dirE.update(1.0); dirE.update(10); } catch (e) { threw = true; }
  check('콜백 예외 격리: 던져도 감독 계속 · 복원 · 완료콜백 호출', !threw && completeCalled && nearArr(camE.position.toArray(), basePE) && ctrlE.enabled === true && dirE.getCallbackErrors() >= 2);
  dirE.dispose();
}

/* ════════════════════ 9. 아레나 옵션 검증 ════════════════════ */
const dOpt = normalizeArenaOptions();
check('arena 기본 옵션', dOpt.radius === 9 && dOpt.intensity === 1 && dOpt.phase === 1 && dOpt.runeCount === 24 && dOpt.goldColor === 0xf2c14e && dOpt.seed === 20261221 && dOpt.preset === null);
throwsType(() => normalizeArenaOptions({ bogus: 1 }), TypeError, 'arena 알 수 없는 옵션 → TypeError');
throwsType(() => normalizeArenaOptions([]), TypeError, 'arena 배열 옵션 → TypeError');
throwsType(() => normalizeArenaOptions({ radius: 1 }), RangeError, 'arena radius 하한 → RangeError');
throwsType(() => normalizeArenaOptions({ radius: 99 }), RangeError, 'arena radius 상한 → RangeError');
throwsType(() => normalizeArenaOptions({ radius: NaN }), TypeError, 'arena radius NaN → TypeError');
throwsType(() => normalizeArenaOptions({ phase: 4 }), RangeError, 'arena phase 4 → RangeError');
throwsType(() => normalizeArenaOptions({ phase: 1.5 }), TypeError, 'arena phase 소수 → TypeError');
throwsType(() => normalizeArenaOptions({ runeCount: 5 }), RangeError, 'arena runeCount 하한 → RangeError');
throwsType(() => normalizeArenaOptions({ runeCount: 24.5 }), TypeError, 'arena runeCount 소수 → TypeError');
throwsType(() => normalizeArenaOptions({ goldColor: -1 }), RangeError, 'arena 색 하한 → RangeError');
throwsType(() => normalizeArenaOptions({ waveColor: 0x1000000 }), RangeError, 'arena 색 상한 → RangeError');
throwsType(() => normalizeArenaOptions({ hotColor: 1.5 }), TypeError, 'arena 색 비정수 → TypeError');
throwsType(() => normalizeArenaOptions({ intensity: 0 }), RangeError, 'arena intensity 하한 → RangeError');
throwsType(() => normalizeArenaOptions({ preset: 'nope' }), RangeError, 'arena 미지 프리셋 → RangeError');
throwsType(() => normalizeArenaOptions({ seed: -1 }), RangeError, 'arena seed 음수 → RangeError');
const bp = normalizeArenaOptions({ preset: 'blood_lord' });
check('arena 프리셋 blood_lord 기본값', bp.preset === 'blood_lord' && bp.radius === 8.5 && bp.runeCount === 24 && bp.waveColor === 0xd8281c);
const bp2 = normalizeArenaOptions({ preset: 'blood_lord', radius: 7.25, runeCount: 12 });
check('arena 프리셋 + 명시 옵션 우선', bp2.radius === 7.25 && bp2.runeCount === 12 && bp2.preset === 'blood_lord');
check('arena 프리셋 3종 반경·룬 단조 증가', ARENA_PRESET_IDS.length === 3 && ARENA_PRESETS.blood_lord.radius < ARENA_PRESETS.fallen_archbishop.radius && ARENA_PRESETS.fallen_archbishop.radius < ARENA_PRESETS.abyss_avatar.radius
  && ARENA_PRESETS.blood_lord.runeCount < ARENA_PRESETS.fallen_archbishop.runeCount && ARENA_PRESETS.fallen_archbishop.runeCount < ARENA_PRESETS.abyss_avatar.runeCount);
throwsType(() => createBossArena(null), TypeError, 'createBossArena THREE 누락 → TypeError');
throwsType(() => createBossArena({}), TypeError, 'createBossArena 가짜 THREE → TypeError');

/* ════════════════════ 10. createBossArena 메시·셰이더·유니폼 ════════════════════ */
{
  const arena = createBossArena(THREE, { phase: 2, seed: 1234 });
  check('arena kind/moduleId', arena.kind === 'boss_arena' && arena.moduleId === AR_ID && arena.moduleVersion === AR_VER);
  check('arena group 이름 · 위치', arena.group.name === 'v48BossArena' && nearArr(arena.group.position.toArray(), [0, 0.03, 0]));
  const kids = arena.group.children;
  check('arena 메시 정확히 3개 (드로우콜 3 ≤ 3)', kids.length === 3 && arena.stats.meshes === 3 && arena.stats.drawCalls === 3);
  check('arena 메시 이름 순서', kids[0].name === 'arenaSigil' && kids[1].name === 'arenaRunes' && kids[2].name === 'arenaWave');
  check('arena 메시 타입·지오메트리', kids.every((m) => m.isMesh && m.material && m.material.isShaderMaterial)
    && kids[0].geometry.type === 'CircleGeometry' && kids[1].geometry.type === 'RingGeometry' && kids[2].geometry.type === 'RingGeometry');
  check('arena 메시 평면 배치(-π/2) · renderOrder 1/2/3 · frustumCulled false', kids.every((m, i) => near(m.rotation.x, -Math.PI / 2) && m.renderOrder === i + 1 && m.frustumCulled === false));
  check('arena 재질 플래그(투명·깊이쓰기 off·가산·양면·toneMapped/fog off)', kids.every((m) => m.material.transparent === true && m.material.depthWrite === false && m.material.blending === THREE.AdditiveBlending
    && m.material.side === THREE.FrontSide && m.material.toneMapped === false && m.material.fog === false));
  check('재질 FrontSide(단일 패스 → 실제 드로우콜 = 메시 수)', arena.group.children.every((m) => m.material.side === THREE.FrontSide));
  const sigil = arena.uniforms.sigil; const rune = arena.uniforms.runes; const wave = arena.uniforms.wave;
  check('sigil 유니폼 초기값', sigil.uTime.value === 0 && sigil.uIntensity.value === 1 && sigil.uSigilAngle.value === 0 && near(sigil.uPhase.value, 0.5) && sigil.uRadius.value === 9
    && hexNear(sigil.uGold.value.getHex(), 0xf2c14e) && hexNear(sigil.uHot.value.getHex(), 0xffe3a1));
  check('rune 유니폼 초기값', rune.uTime.value === 0 && rune.uRuneAngle.value === 0 && rune.uInner.value === 0.655 && rune.uOuter.value === 0.795 && rune.uRuneCount.value === 24 && rune.uSeed.value === (1234 % 997)
    && near(rune.uPhase.value, 0.5));
  check('wave 유니폼 초기값(페이즈 2)', wave.uWaveStrength.value === 0.82 && hexNear(wave.uWave.value.getHex(), 0xd8281c) && hexNear(wave.uWaveHot.value.getHex(), 0xff7a2e) && near(wave.uPhase.value, 0.5));
  check('셰이더 소스: 정점 varying vP · gl_Position', ARENA_VERTEX_SHADER.includes('varying vec2 vP') && ARENA_VERTEX_SHADER.includes('gl_Position'));
  for (const [name, src, uniforms] of [['sigil', SIGIL_FRAGMENT_SHADER, sigil], ['runes', RUNE_FRAGMENT_SHADER, rune], ['wave', WAVE_FRAGMENT_SHADER, wave]]) {
    check(name + ' FS: precision/main/gl_FragColor', src.includes('precision highp float') && src.includes('void main()') && src.includes('gl_FragColor'));
    check(name + ' FS: 모든 유니폼 선언', Object.keys(uniforms).every((k) => src.includes('uniform') && new RegExp('uniform\\s+\\w+\\s+' + k + '\\s*;').test(src)));
    check(name + ' FS: for 루프 없음(모바일 안전)', !src.includes('for ('));
  }
  check('셰이더 소스 문자열이 JS 상수와 동일', SHADER_SOURCES.sigil === SIGIL_FRAGMENT_SHADER && SHADER_SOURCES.highlight === HIGHLIGHT_FRAGMENT_SHADER);

  // update(t) — 시간의 순수 함수
  const s05 = arena.update(0.5);
  check('update(0.5): uTime 0.5 · 각도 갱신 · 반환 상태', sigil.uTime.value === 0.5 && rune.uTime.value === 0.5 && wave.uTime.value === 0.5
    && s05.time === 0.5 && near(s05.sigilAngle, 0.5 * 0.11 * 1.55) && near(s05.runeAngle, -0.5 * 0.19 * 1.55) && s05.drawCalls === 3);
  const s2a = arena.update(2.0); const s2b = arena.update(2.0);
  check('update(2.0) 결정론', JSON.stringify(s2a) === JSON.stringify(s2b) && sigil.uSigilAngle.value === s2a.sigilAngle);
  const before = arena.getState();
  check('update(NaN) 무시', arena.update(NaN).time === before.time && sigil.uTime.value === before.time);
  check('update(-1) 무시', arena.update(-1).time === before.time);
  check('update(Infinity) 무시', arena.update(Infinity).time === before.time);
  check('update(0) → 각도 0', arena.update(0).time === 0 && sigil.uSigilAngle.value === 0 && rune.uRuneAngle.value === 0);

  // setPhase · setIntensity · setVisible
  arena.update(1.0);
  const angPhase2 = sigil.uSigilAngle.value;
  check('setPhase(3) → 3 · uPhase 1 · waveStrength 1.05', arena.setPhase(3) === 3 && sigil.uPhase.value === 1 && rune.uPhase.value === 1 && wave.uPhase.value === 1 && wave.uWaveStrength.value === 1.05);
  arena.update(1.0);
  check('페이즈 상승 → 같은 t 에서 회전각 증가(단조)', Math.abs(sigil.uSigilAngle.value) > Math.abs(angPhase2));
  check('setPhase 잘못된 입력 무시', arena.setPhase(4) === 3 && arena.setPhase(0) === 3 && arena.setPhase(1.5) === 3 && arena.setPhase('2') === 3);
  check('setPhase(1) 복귀', arena.setPhase(1) === 1 && wave.uWaveStrength.value === 0.55 && sigil.uPhase.value === 0);
  check('setIntensity(1.5) 반영 · clamp · 잘못된 값 무시', arena.setIntensity(1.5) === 1.5 && sigil.uIntensity.value === 1.5 && wave.uIntensity.value === 1.5
    && arena.setIntensity(99) === 3 && arena.setIntensity(NaN) === 3 && arena.setIntensity('x') === 3);
  check('setVisible(false/true)', arena.setVisible(false) === false && arena.group.visible === false && arena.setVisible(true) === true && arena.group.visible === true);

  // dispose — 정확히 1회
  const geoDisposeCount = new Map(); const matDisposeCount = new Map();
  for (const g of Object.values(arena.geometries)) { const orig = g.dispose.bind(g); geoDisposeCount.set(g, 0); g.dispose = () => { geoDisposeCount.set(g, geoDisposeCount.get(g) + 1); orig(); }; }
  for (const m of Object.values(arena.materials)) { const orig = m.dispose.bind(m); matDisposeCount.set(m, 0); m.dispose = () => { matDisposeCount.set(m, matDisposeCount.get(m) + 1); orig(); }; }
  const holder = new THREE.Group(); holder.add(arena.group);
  const rep = arena.dispose();
  check('dispose 보고서 {disposed, geometries 3, materials 3, errors 0}', rep.disposed === true && rep.geometries === 3 && rep.materials === 3 && rep.errors === 0 && Object.isFrozen(rep));
  check('dispose: 각 geometry/material 정확히 1회 dispose', Array.from(geoDisposeCount.values()).every((c) => c === 1) && Array.from(matDisposeCount.values()).every((c) => c === 1));
  check('dispose: isDisposed · group 비움 · 부모 분리 · visible false', arena.isDisposed() === true && arena.group.children.length === 0 && arena.group.parent === null && arena.group.visible === false);
  const rep2 = arena.dispose();
  check('dispose 멱등: 2회차 동일 보고서 · 추가 dispose 없음', rep2 === rep && Array.from(geoDisposeCount.values()).every((c) => c === 1));
  const beforeDisposeTime = arena.getState().time;
  let afterThrew = false;
  try { arena.update(5); arena.setPhase(2); arena.setIntensity(2); arena.setVisible(true); } catch (e) { afterThrew = true; }
  check('dispose 후 update/set 무해', !afterThrew && arena.update(5).time === beforeDisposeTime);
}

/* ════════════════════ 11. 프리셋 3종 생성 · 타겟 하이라이트 링 ════════════════════ */
for (const pid of ARENA_PRESET_IDS) {
  const a = createBossArena(THREE, { preset: pid });
  check('프리셋 ' + pid + ' 생성: 메시 3 · 반경 일치', a.group.children.length === 3 && a.config.radius === ARENA_PRESETS[pid].radius && a.uniforms.sigil.uRadius.value === ARENA_PRESETS[pid].radius
    && a.uniforms.runes.uRuneCount.value === ARENA_PRESETS[pid].runeCount);
  a.dispose();
}
const hOpt = normalizeHighlightOptions();
check('highlight 기본 옵션', hOpt.radius === 0.85 && hOpt.thickness === 0.055 && hOpt.pulseHz === 1.8 && hOpt.color === 0xf5cc63);
throwsType(() => normalizeHighlightOptions({ bogus: 1 }), TypeError, 'highlight 알 수 없는 옵션 → TypeError');
throwsType(() => normalizeHighlightOptions({ radius: 0.1 }), RangeError, 'highlight radius 하한');
throwsType(() => normalizeHighlightOptions({ thickness: 0.5 }), RangeError, 'highlight thickness 상한');
throwsType(() => normalizeHighlightOptions({ pulseHz: 9 }), RangeError, 'highlight pulseHz 상한');
throwsType(() => normalizeHighlightOptions({ color: 'gold' }), TypeError, 'highlight 색 타입');
throwsType(() => createTargetHighlightRing({}), TypeError, 'highlight THREE 누락 → TypeError');
{
  const hl = createTargetHighlightRing(THREE, { radius: 1.1, x: 2, z: -3, pulseHz: 2.5 });
  check('highlight kind · 그룹 1메시 · mesh 이름', hl.kind === 'target_highlight_ring' && hl.group.children.length === 1 && hl.group.children[0] === hl.mesh && hl.mesh.name === 'targetHighlightRing');
  check('highlight RingGeometry · 평면 · 스케일=반경 · renderOrder 4', hl.geometry.type === 'RingGeometry' && near(hl.mesh.rotation.x, -Math.PI / 2) && nearArr(hl.mesh.scale.toArray(), [1.1, 1.1, 1.1]) && hl.mesh.renderOrder === 4);
  check('highlight 재질 플래그 · 드로우콜 1', hl.material.isShaderMaterial && hl.material.blending === THREE.AdditiveBlending && hl.material.depthWrite === false && hl.material.transparent === true && hl.stats.drawCalls === 1);
  check('highlight 유니폼 초기값 · 위치', hl.uniforms.uTime.value === 0 && hl.uniforms.uPulseHz.value === 2.5 && hl.uniforms.uThickness.value === 0.055
    && nearArr(hl.group.position.toArray(), [2, 0.035, -3]) && hexNear(hl.uniforms.uColor.value.getHex(), 0xf5cc63));
  check('highlight FS 유니폼 선언 정합', Object.keys(hl.uniforms).every((k) => new RegExp('uniform\\s+\\w+\\s+' + k + '\\s*;').test(HIGHLIGHT_FRAGMENT_SHADER)));
  check('highlight update(1.25) · 결정론 · NaN 무시', hl.update(1.25).time === 1.25 && hl.uniforms.uTime.value === 1.25 && hl.update(NaN).time === 1.25 && hl.update(-3).time === 1.25);
  check('highlight setPosition 유효/무효', hl.setPosition(3, 4) === true && nearArr(hl.group.position.toArray(), [3, 0.035, 4]) && hl.setPosition(3, 4, 0.2) === true && hl.group.position.y === 0.2
    && hl.setPosition(NaN, 1) === false && hl.setPosition(1e5, 1) === false && near(hl.group.position.x, 3));
  check('highlight setIntensity 1회 clamp', hl.setIntensity(2.2) === 2.2 && hl.uniforms.uIntensity.value === 2.2 && hl.setIntensity(NaN) === 2.2);
  hl.update(1);
  const hrep = hl.dispose();
  check('highlight dispose 보고서 · 멱등 · children 0', hrep.disposed === true && hrep.geometries === 1 && hrep.materials === 1 && hrep.errors === 0 && hl.dispose() === hrep && hl.group.children.length === 0 && hl.isDisposed());
  check('highlight dispose 후 update 무해', hl.update(3).time === 1);
}

/* ════════════════════ 12. 교차 정합 — 4컷신 카메라 × 아레나 동시 구동 ════════════════════ */
{
  const cam = makeCamera(); const ctrl = { enabled: true };
  const arena = createBossArena(THREE, { preset: 'abyss_avatar', phase: 3 });
  const dir = createCutsceneDirector(THREE, { camera: cam, controls: ctrl, onSubtitle: () => {} });
  const scenes = [];
  for (const id of SEQUENCE_IDS) {
    dir.play(id);
    let ok = true;
    for (let i = 0; i < 120; i += 1) {
      dir.update(0.1);
      arena.update(i * 0.1);
      if (!allFinite(cam.position.toArray()) || !Number.isFinite(cam.fov)) ok = false;
      if (!dir.isPlaying()) break;
    }
    scenes.push({ id, ok, finished: !dir.isPlaying(), fov: cam.fov, ctrl: ctrl.enabled });
  }
  check('4종 시퀀스 순차 완주 × 아레나 동시 구동: 전부 유한·완료·controls 복원', scenes.every((s) => s.ok && s.finished && s.ctrl === true));
  check('4종 완주 후 카메라 FOV 원복(40)', cam.fov === 40);
  dir.dispose(); arena.dispose();
}

console.log('QA v4.8 cutscene+arena : ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail === 0 ? 0 : 1);
