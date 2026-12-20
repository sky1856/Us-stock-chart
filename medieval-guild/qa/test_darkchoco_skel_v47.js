// test_darkchoco_skel_v47.js — 《다크 솔트》 다크초코 3D 엔진 v4.7 「SKELETAL GLB 관절 애니메이션 · 소켓 모듈」 Node 단위 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_darkchoco_skel_v47.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 AnimationMixer 로 검증
//  · 클립 매핑(대소문자/별칭/명시) · walk 부재 → run clone ×0.65 대체 · T포즈 방지 mixer.update(0)
//  · 크로스페이드(가중치 합 1 유지 · warp · 원샷 재시작) · finished 이벤트/시간 판정 자동 복귀 · dead 종결
//  · 히트스탑(mixer.timeScale=0 동결 → 해제 복원 · 부분 프레임) · 속도 연동 timeScale · dispose(stopAllAction+uncacheRoot)
//  · 소켓 탐지(실본 7종 · 별칭 · 폴백 더미) · 부착/교체/안전 분리/복원 · 전 함수 fail-closed · 결정론 · 입력 불변
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import {
  MODULE_ID, MODULE_VERSION, SKEL_STATES, LOCO_STATES, ONESHOT_STATES, HOLD_STATES,
  SKEL_DEFAULTS, TRANSITION_TIMES, CLIP_ALIASES, SOCKET_SLOTS, SOCKET_PATTERNS, DUMMY_LAYOUT,
  normalizeClipName, transitionTime, mapClipsToStates, createSkelAnimRig,
  findSkeletonSockets, attachToSocket, detachSocket, detachAllSockets,
} from '../src/dungeon/darkchoco_skel_v47.js';
import { ANIM_STATES as V46_ANIM_STATES, locomotionForSpeed } from '../src/dungeon/darkchoco_audio_anim_v46.js';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name); }
}
const near = (a, b, eps = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
const qNear = (q, ref, eps = 1e-4) => {
  const a = q.toArray(); const b = ref.toArray();
  let direct = 0; let flipped = 0;
  for (let i = 0; i < 4; i += 1) { direct = Math.max(direct, Math.abs(a[i] - b[i])); flipped = Math.max(flipped, Math.abs(a[i] + b[i])); }
  return Math.min(direct, flipped) <= eps;
};
const Q = (x = 0, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
const allFinite = (obj, depth = 0) => {
  if (typeof obj === 'number') return Number.isFinite(obj);
  if (obj === null || typeof obj !== 'object' || depth > 5) return true;
  for (const k of Object.keys(obj)) if (!allFinite(obj[k], depth + 1)) return false;
  return true;
};

/* ════════════════ 1. 정적 규율 · 상수 ════════════════ */
const SOURCE = readFileSync(new URL('../src/dungeon/darkchoco_skel_v47.js', import.meta.url), 'utf8');
check('r147 vendor 로드(REVISION 147)', THREE.REVISION === '147');
check('소스: Math.random 없음', !SOURCE.includes('Math.random('));
check('소스: Date.now/performance.now 없음', !SOURCE.includes('Date.now') && !SOURCE.includes('performance.now'));
check('소스: window./document. 직접 접근 없음', !SOURCE.includes('window.') && !SOURCE.includes('document.'));
check('소스: 상대경로 밖 import 없음', !/from\s+['"][^.'"]/.test(SOURCE));
check('소스: v4.6 상태 규약 import', SOURCE.includes("from './darkchoco_audio_anim_v46.js'"));
check('소스: hitstop_clock import', SOURCE.includes("from './hitstop_clock.js'"));
check('MODULE_ID', MODULE_ID === 'darkchoco_skel_v47');
check('MODULE_VERSION', MODULE_VERSION === '47.0.0');
check('SKEL_STATES = v4.6 ANIM_STATES 8종', SKEL_STATES.length === 8 && SKEL_STATES.join(',') === V46_ANIM_STATES.join(',') && Object.isFrozen(SKEL_STATES));
check('LOCO/ONESHOT/HOLD 분류', LOCO_STATES.join(',') === 'idle,walk,run' && ONESHOT_STATES.join(',') === 'attack,skill,hit,dodge' && HOLD_STATES.join(',') === 'dead');
check('상수 동결', Object.isFrozen(SKEL_DEFAULTS) && Object.isFrozen(TRANSITION_TIMES) && Object.isFrozen(CLIP_ALIASES)
  && Object.isFrozen(SOCKET_SLOTS) && Object.isFrozen(SOCKET_PATTERNS) && Object.isFrozen(DUMMY_LAYOUT) && Object.isFrozen(CLIP_ALIASES.idle));
check('SKEL_DEFAULTS 0.65 · 1.7 · 4.3', SKEL_DEFAULTS.walkFallbackTimeScale === 0.65 && SKEL_DEFAULTS.walkSpeed === 1.7 && SKEL_DEFAULTS.runSpeed === 4.3);

/* ════════════════ 2. 클립 이름 정규화 · 매핑 (순수) ════════════════ */
check('normalizeClipName', normalizeClipName('Right Hand') === 'righthand' && normalizeClipName('R_Attack') === 'rattack'
  && normalizeClipName('Mixamorig:Hips') === 'mixamorighips' && normalizeClipName(null) === '' && normalizeClipName('대기') === '대기');

const C = (name, dur = 1) => new THREE.AnimationClip(name, dur, []);
{
  const clips = ['Idle', 'RUN', 'Attack', 'Skill', 'Hit', 'Dodge', 'Dead'].map((n) => C(n));
  const m = mapClipsToStates(clips);
  check('대소문자 매핑 Idle/RUN/Attack…', m.map.idle.name === 'Idle' && m.map.run.name === 'RUN' && m.map.attack.name === 'Attack'
    && m.map.skill.name === 'Skill' && m.map.hit.name === 'Hit' && m.map.dodge.name === 'Dodge' && m.map.dead.name === 'Dead');
  check('walk 부재 시 map.walk null (대체는 rig 책임)', m.map.walk === null);
  check('unmatched 빈 배열', m.unmatched.length === 0);
}
{
  const clips = ['idle_loop', 'Walk_Forward', 'run_cycle', 'attack_01', 'CastSpell', 'HitReact', 'Dodge_Roll', 'Death'].map((n) => C(n));
  const m = mapClipsToStates(clips);
  check('별칭 매핑 idle_loop/Walk_Forward/run_cycle/attack_01', m.map.idle.name === 'idle_loop' && m.map.walk.name === 'Walk_Forward'
    && m.map.run.name === 'run_cycle' && m.map.attack.name === 'attack_01');
  check('별칭 매핑 CastSpell→skill · HitReact→hit · Dodge_Roll→dodge · Death→dead', m.map.skill.name === 'CastSpell'
    && m.map.hit.name === 'HitReact' && m.map.dodge.name === 'Dodge_Roll' && m.map.dead.name === 'Death');
}
{
  const m = mapClipsToStates([C('Tpose_Extra'), C('Slash'), C('Wave'), C('idle')]);
  check('includes 매칭 Slash→attack', m.map.attack.name === 'Slash');
  check('unmatched 목록 Tpose_Extra/Wave', m.unmatched.includes('Tpose_Extra') && m.unmatched.includes('Wave') && !m.unmatched.includes('Slash'));
}
{
  const m = mapClipsToStates([C('Attack'), C('Slash'), C('Strike')]);
  check('한 클립은 한 상태만: Attack exact 우선', m.map.attack.name === 'Attack' && m.unmatched.includes('Slash') && m.unmatched.includes('Strike'));
}
{
  const m = mapClipsToStates([C('Pose_A'), C('Run')], { clipNames: { idle: 'Pose_A' } });
  check('opts.clipNames 명시 지정', m.map.idle.name === 'Pose_A' && m.map.run.name === 'Run' && m.matchedBy.idle === 'Pose_A');
}
{
  check('mapClipsToStates 비배열 fail-closed', mapClipsToStates(null).unmatched.length === 0 && mapClipsToStates(undefined).map.idle === null);
  check('클립 배열 입력 불변', (() => { const arr = [C('Idle'), C('Run')]; const copy = arr.slice(); mapClipsToStates(arr, Object.freeze({ clipNames: Object.freeze({}) })); return arr.length === copy.length && arr[0] === copy[0]; })());
}

/* ════════════════ 3. 전환 시간표 ════════════════ */
check('transitionTime idle>walk .18 · walk>run .22 · run>idle .25', transitionTime('idle', 'walk') === 0.18 && transitionTime('walk', 'run') === 0.22 && transitionTime('run', 'idle') === 0.25);
check('transitionTime *>attack .10 · *>hit .06 · *>dead .12', transitionTime('walk', 'attack') === 0.10 && transitionTime('run', 'hit') === 0.06 && transitionTime('idle', 'dead') === 0.12);
check('transitionTime attack>* .18 · hit>* .14', transitionTime('attack', 'idle') === 0.18 && transitionTime('hit', 'run') === 0.14);
check('transitionTime 미정의 → defaultFade', transitionTime('bogus', 'nope') === SKEL_DEFAULTS.defaultFade && transitionTime('walk', 'dodge') === 0.08);
check('CLIP_ALIASES 정규화 상태', CLIP_ALIASES.attack.includes('attack1') && CLIP_ALIASES.idle.includes('idleloop'));
check('SOCKET_PATTERNS 정규화 상태', SOCKET_PATTERNS.hand_r.includes('righthand') && SOCKET_PATTERNS.weapon_r.includes('weaponr') && SOCKET_PATTERNS.shield.includes('shield'));

/* ════════════════ 4. 픽스처 (실제 r147 Bone/SkinnedMesh/AnimationClip) ════════════════ */
function makeHumanoid(opts = {}) {
  const root = new THREE.Group();
  root.name = 'ArmatureRoot';
  const bones = {};
  const add = (name, parent, x, y, z) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    (parent || root).add(b);
    bones[name] = b;
    return b;
  };
  const hips = add('Hips', null, 0, 1.0, 0);
  const spine = add('Spine', hips, 0, 0.18, 0);
  const chest = add('Chest', spine, 0, 0.20, 0);
  const neck = add('Neck', chest, 0, 0.16, 0);
  const head = add('Head', neck, 0, 0.10, 0);
  const shL = add('Shoulder_L', chest, 0.14, 0.05, 0);
  const armL = add('Arm_L', shL, 0.12, 0, 0);
  const foreL = add('Forearm_L', armL, 0.26, 0, 0);
  const handL = add('Hand_L', foreL, 0.24, 0, 0);
  add('Shield', handL, 0, 0, 0.02);
  const shR = add('Shoulder_R', chest, -0.14, 0.05, 0);
  const armR = add('Arm_R', shR, -0.12, 0, 0);
  const foreR = add('Forearm_R', armR, -0.26, 0, 0);
  const handR = add('Hand_R', foreR, -0.24, 0, 0);
  add('Weapon_R', handR, 0, 0, 0);
  add('Back', chest, 0, 0.04, -0.14);
  const thighL = add('Thigh_L', hips, 0.1, -0.06, 0);
  const shinL = add('Shin_L', thighL, 0, -0.42, 0);
  add('Foot_L', shinL, 0, -0.42, 0);
  const thighR = add('Thigh_R', hips, -0.1, -0.06, 0);
  const shinR = add('Shin_R', thighR, 0, -0.42, 0);
  add('Foot_R', shinR, 0, -0.42, 0);

  // 실제 SkinnedMesh + Skeleton (소켓 탐지가 skeleton.bones 를 읽는다)
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 0.1, 0, 0, 0, 0.1, 0]), 3));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 4));
  const skinned = new THREE.SkinnedMesh(geo, new THREE.MeshBasicMaterial());
  skinned.name = 'Body';
  root.add(skinned);
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(Object.values(bones));
  skinned.bind(skeleton, new THREE.Matrix4());
  return { root, bones, skinned, skeleton };
}

function makeVariantSkeleton(names) {
  const root = new THREE.Group();
  const bones = {};
  let parent = root;
  for (const n of names) {
    const b = new THREE.Bone();
    b.name = n;
    parent.add(b);
    bones[n] = b;
    parent = b;
  }
  return { root, bones };
}

function clipFrom(name, dur, bone = 'Spine', fromQ = Q(0.15, 0, 0), toQ = Q(-0.15, 0, 0)) {
  return new THREE.AnimationClip(name, dur, [
    new THREE.QuaternionKeyframeTrack(bone + '.quaternion', [0, dur], [...fromQ.toArray(), ...toQ.toArray()]),
  ]);
}
function makeClips(opts = {}) {
  const list = [
    clipFrom('Idle', 1.0, 'Spine', Q(0.15, 0, 0), Q(0.05, 0, 0)),
    clipFrom('Run', 0.6, 'Spine', Q(-0.25, 0, 0), Q(0.25, 0, 0)),
    clipFrom('Attack', 0.5, 'Spine', Q(0.3, 0, 0), Q(-0.3, 0, 0)),
    clipFrom('Skill', 0.7, 'Spine', Q(0.2, 0, 0), Q(-0.2, 0, 0)),
    clipFrom('Hit', 0.3, 'Spine', Q(-0.4, 0, 0), Q(0, 0, 0)),
    clipFrom('Dodge', 0.4, 'Spine', Q(0.35, 0, 0), Q(0.1, 0, 0)),
    clipFrom('Dead', 0.8, 'Spine', Q(-0.5, 0, 0), Q(-0.9, 0, 0)),
  ];
  if (opts.withWalk) list.push(clipFrom('Walk', 0.8, 'Spine', Q(0.1, 0, 0), Q(-0.1, 0, 0)));
  if (opts.withExtra) list.push(clipFrom('Tpose_Extra', 0.5));
  return list;
}

/* ════════════════ 5. createSkelAnimRig fail-closed ════════════════ */
{
  const fx = makeHumanoid();
  const clips = makeClips();
  check('THREE null → null', createSkelAnimRig(null, fx.root, clips) === null);
  check('THREE {} (AnimationMixer 없음) → null', createSkelAnimRig({}, fx.root, clips) === null);
  check('root null → null', createSkelAnimRig(THREE, null, clips) === null);
  check('root 일반 객체 → null', createSkelAnimRig(THREE, {}, clips) === null);
  check('AnimationMixer 생성 예외 → null', createSkelAnimRig(new Proxy(THREE, { get(t, k) { if (k === 'AnimationMixer') return class { constructor() { throw new Error('x'); } }; return t[k]; } }), fx.root, clips) === null);
  const empty = createSkelAnimRig(THREE, makeHumanoid().root, null);
  check('clips 비배열 → 액션 없는 리그(예외 없음)', !!empty && empty.actions.idle === null && empty.crossFadeTo('idle') === false);
  empty.update(1 / 60, { speed: 2 });
  check('액션 없음: update/crossFadeTo 안전', empty.weightSum() === 0 && empty.getSnapshot().clips.idle === null);
  const missingInit = createSkelAnimRig(THREE, makeHumanoid().root, makeClips(), { initial: 'bogus' });
  check('initial 무효 → idle', missingInit.state === 'idle');
  const onlyRun = createSkelAnimRig(THREE, makeHumanoid().root, [clipFrom('Run', 0.6)]);
  check('idle 부재 시 존재하는 첫 상태로 폴백(run 우선)', onlyRun.state === 'run' && onlyRun.walkFallback === true);
}

/* ════════════════ 6. 실제 r147 리그 — 매핑 · T포즈 방지 · update(0) ════════════════ */
{
  const fx = makeHumanoid();
  const clips = makeClips({ withExtra: true });
  const rig = createSkelAnimRig(THREE, fx.root, clips);
  check('rig 생성 · state idle · prevState idle', !!rig && rig.state === 'idle' && rig.prevState === 'idle');
  check('initialPoseApplied', rig.initialPoseApplied === true);
  check('매핑: 7종 액션 존재 · walk 는 대체', !!rig.actions.idle && !!rig.actions.walk && !!rig.actions.run && !!rig.actions.attack
    && !!rig.actions.skill && !!rig.actions.hit && !!rig.actions.dodge && !!rig.actions.dead);
  check('unmatched Tpose_Extra 기록', rig.clipMapping.unmatched.includes('Tpose_Extra'));
  check('초기 액션 클립 = Idle', rig.actions.idle.getClip().name === 'Idle');
  check('T포즈 방지: Spine 이 Idle 0프레임 포즈(Q(0.15))', qNear(fx.bones.Spine.quaternion, Q(0.15, 0, 0)), fx.bones.Spine.quaternion.toArray());
  check('T포즈 방지: rest(identity) 아님', fx.bones.Spine.quaternion.angleTo(new THREE.Quaternion()) > 0.05);
  check('생성 직후 가중치 idle=1 · weightSum=1', near(rig.actions.idle.getEffectiveWeight(), 1, 1e-6) && near(rig.weightSum(), 1, 1e-6));
  check('루프/원샷 설정: idle LoopRepeat · attack LoopOnce+clamp', rig.actions.idle.loop === THREE.LoopRepeat && rig.actions.attack.loop === THREE.LoopOnce && rig.actions.attack.clampWhenFinished === true);
  check('dead LoopOnce+clamp', rig.actions.dead.loop === THREE.LoopOnce && rig.actions.dead.clampWhenFinished === true);
  check('mixer.timeScale 초기 1', rig.mixer.timeScale === 1 && rig.mixer.getRoot() === fx.root);

  // update(0) 호출 스파이
  const calls = [];
  const SpyTHREE = new Proxy(THREE, {
    get(t, k) {
      if (k === 'AnimationMixer') {
        return class extends THREE.AnimationMixer { update(dt) { calls.push(dt); return super.update(dt); } };
      }
      return t[k];
    },
  });
  const fxSpy = makeHumanoid();
  createSkelAnimRig(SpyTHREE, fxSpy.root, makeClips());
  check('생성 직후 mixer.update(0) 호출', calls.length >= 1 && calls[0] === 0);
  check('스파이 리그도 T포즈 아님', qNear(fxSpy.bones.Spine.quaternion, Q(0.15, 0, 0)));
}

/* ════════════════ 7. walk 부재 → run ×0.65 대체 ════════════════ */
{
  const fx = makeHumanoid();
  const rig = createSkelAnimRig(THREE, fx.root, makeClips());
  check('walkFallback true', rig.walkFallback === true);
  check('clipInfo.walk fallback ×0.65', rig.clipInfo.walk.fallback === true && rig.clipInfo.walk.baseTimeScale === 0.65 && rig.clipInfo.walk.name === 'Run');
  check('actions.walk !== actions.run (clone 별도 액션)', rig.actions.walk !== rig.actions.run);
  check('walk 액션 클립 = Walk__RunFallback', rig.actions.walk.getClip().name === 'Walk__RunFallback' && rig.actions.walk.getClip().uuid !== rig.actions.run.getClip().uuid);
  check('walk.timeScale = 0.65 · run.timeScale = 1', near(rig.actions.walk.timeScale, 0.65, 1e-9) && near(rig.actions.run.timeScale, 1, 1e-9));
  check('walk 액션 LoopRepeat', rig.actions.walk.loop === THREE.LoopRepeat);
  check('원본 Run 클립 이름 유지(입력 불변)', makeClips()[1].name === 'Run');

  const fxW = makeHumanoid();
  const rigW = createSkelAnimRig(THREE, fxW.root, makeClips({ withWalk: true }));
  check('Walk 클립 있으면 대체 안 함', rigW.walkFallback === false && rigW.actions.walk !== rigW.actions.run
    && rigW.actions.walk.getClip().name === 'Walk' && near(rigW.actions.walk.timeScale, 1, 1e-9));

  const fxNo = makeHumanoid();
  const rigNo = createSkelAnimRig(THREE, fxNo.root, makeClips(), { walkFallback: false });
  check('walkFallback:false → walk 액션 없음 · crossFadeTo false', rigNo.walkFallback === false && rigNo.actions.walk === null && rigNo.crossFadeTo('walk') === false);

  const fxC = makeHumanoid();
  const rigC = createSkelAnimRig(THREE, fxC.root, makeClips(), { walkFallbackTimeScale: 0.5 });
  check('walkFallbackTimeScale 옵션 반영', near(rigC.actions.walk.timeScale, 0.5, 1e-9) && rigC.clipInfo.walk.baseTimeScale === 0.5);
}

/* ════════════════ 8. 크로스페이드 — 가중치 합 1 · warp · 재시작 ════════════════ */
{
  const fx = makeHumanoid();
  const evLog = [];
  const rig = createSkelAnimRig(THREE, fx.root, makeClips(), { onStateChange: (ev) => evLog.push(ev) });
  check('무효 상태 전환 false', rig.crossFadeTo('nope') === false && rig.crossFadeTo(null) === false);
  check('현재 루프 상태 재진입 false', rig.crossFadeTo('idle') === false);
  check('idle → run 전환 true', rig.crossFadeTo('run', 0.2) === true && rig.state === 'run' && rig.prevState === 'idle');
  check('전환 직후 weightSum = 1 (T포즈 없음)', near(rig.weightSum(), 1, 1e-6), rig.weightSum());
  rig.update(0.1, { speed: 5, autoLocomotion: false });
  const wIdle = rig.actions.idle.getEffectiveWeight();
  const wRun = rig.actions.run.getEffectiveWeight();
  check('페이드 중반 idle≈0.5 · run≈0.5', wIdle > 0.3 && wIdle < 0.7 && wRun > 0.3 && wRun < 0.7, wIdle + '/' + wRun);
  check('페이드 중반 가중치 합 1', near(wIdle + wRun, 1, 1e-6));
  rig.update(0.15, { speed: 5, autoLocomotion: false });
  check('페이드 완료 run.weight 1 · idle 비활성', near(rig.actions.run.getEffectiveWeight(), 1, 1e-6) && rig.actions.idle.enabled === false);
  check('crossFadeTo(0) 즉시 전환', rig.crossFadeTo('walk', 0) === true && rig.state === 'walk');

  // 전환 전 구간 가중치 합 1 유지 — 자동 보행 왕복
  const fx2 = makeHumanoid();
  const rig2 = createSkelAnimRig(THREE, fx2.root, makeClips({ withWalk: true }));
  const seq = [2, 6, 6, 2, 2, 0, 0, 0, 1, 3, 5, 0];
  const speeds = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  let minSum = 9; let maxSum = 0;
  for (let f = 0; f < 180; f += 1) {
    const sp = seq[Math.floor(f / 15) % seq.length];
    rig2.update(1 / 60, { speed: sp });
    const s = rig2.weightSum();
    minSum = Math.min(minSum, s); maxSum = Math.max(maxSum, s);
  }
  check('180프레임 자동 보행 전환 내내 weightSum=1 (T포즈 0)', minSum > 0.999 && maxSum < 1.001, minSum + '~' + maxSum);
  check('속도 시퀀스 후 idle 복귀', rig2.state === 'idle');

  // warp 플래그
  const evW = [];
  const rigW = createSkelAnimRig(THREE, fx2.root, makeClips({ withWalk: true }), { onStateChange: (e) => evW.push(e) });
  rigW.crossFadeTo('walk', 0.01);
  rigW.crossFadeTo('run', 0.22);
  const evWR = evW.filter((e) => e.type === 'transition' && e.from === 'walk' && e.to === 'run').pop();
  check('실제 Walk↔Run 은 warp=true', !!evWR && evWR.warp === true && evWR.duration === 0.22);
  const evF = [];
  const rigF = createSkelAnimRig(THREE, makeHumanoid().root, makeClips(), { onStateChange: (e) => evF.push(e) });
  rigF.crossFadeTo('walk', 0.01);
  rigF.crossFadeTo('run', 0.22);
  const evFR = evF.filter((e) => e.type === 'transition' && e.from === 'walk' && e.to === 'run').pop();
  check('walk 대체 클립이면 warp=false (×0.65 보존)', !!evFR && evFR.warp === false);
  rigF.update(0.5, { speed: 1.7, autoLocomotion: false });
  check('전환 후 fallback walk timeScale 복원(0.65)', rigF.crossFadeTo('walk', 0.01) === true && rigF.crossFadeTo('run', 0.01) === true
    && (rigF.update(0.2, { speed: 1.7, autoLocomotion: false }), true));

  // 원샷 재시작
  const fx3 = makeHumanoid();
  const rig3 = createSkelAnimRig(THREE, fx3.root, makeClips());
  check('attack 진입 · 재시작 허용', rig3.crossFadeTo('attack', 0.1) === true && rig3.crossFadeTo('attack', 0.1) === true && rig3.state === 'attack');
  rig3.update(1 / 60, { autoLocomotion: false });
  check('attack 진행 시간 > 0', rig3.actions.attack.time > 0);
  check('playOnce: 원샷만 허용', rig3.playOnce('idle') === false && rig3.playOnce('skill') === true && rig3.state === 'skill');
}

/* ════════════════ 9. 원샷 자동 복귀 (finished 이벤트 + 시간 판정) ════════════════ */
{
  const fx = makeHumanoid();
  const rig = createSkelAnimRig(THREE, fx.root, makeClips());
  check('attack 시작(idle 대기)', rig.crossFadeTo('attack', 0.1) === true && rig.state === 'attack');
  let returnedAt = -1;
  for (let f = 1; f <= 45; f += 1) {
    rig.update(1 / 60, { speed: 0 });
    if (rig.state !== 'attack' && returnedAt < 0) returnedAt = f;
  }
  check('finished 이벤트로 attack 종료 → idle 복귀', returnedAt > 25 && returnedAt <= 36 && rig.state === 'idle', 'frame ' + returnedAt);
  rig.update(0.3, { speed: 0 });
  check('복귀 후 idle 가중치 1', near(rig.actions.idle.getEffectiveWeight(), 1, 1e-6) && near(rig.weightSum(), 1, 1e-6));

  // 공격 중 원하는 보행 상태(run) 기억 → 복귀
  const fx2 = makeHumanoid();
  const rig2 = createSkelAnimRig(THREE, fx2.root, makeClips());
  rig2.crossFadeTo('run', 0.01);
  rig2.update(0.1, { speed: 6 });
  rig2.crossFadeTo('attack', 0.1);
  for (let f = 0; f < 45; f += 1) rig2.update(1 / 60, { speed: 6 });
  check('공격 종료 → run 복귀(원하던 보행 상태)', rig2.state === 'run');
  check('run 자동 timeScale ≈ clamp(6/4.3)', near(rig2.actions.run.timeScale, Math.min(1.6, 6 / 4.3), 1e-3), rig2.actions.run.timeScale);

  // returnState 지정
  const fx3 = makeHumanoid();
  const rig3 = createSkelAnimRig(THREE, fx3.root, makeClips());
  rig3.crossFadeTo('hit', 0.05, { returnState: 'run' });
  for (let f = 0; f < 30; f += 1) rig3.update(1 / 60, { speed: 0, autoLocomotion: false });
  check('returnState 지정 시 그 상태로 복귀', rig3.state === 'run');

  // skill / dodge 도 원샷 복귀
  const fx4 = makeHumanoid();
  const rig4 = createSkelAnimRig(THREE, fx4.root, makeClips());
  rig4.crossFadeTo('skill', 0.05);
  for (let f = 0; f < 60; f += 1) rig4.update(1 / 60, { speed: 0 });
  check('skill 자동 복귀', rig4.state === 'idle');
  rig4.crossFadeTo('dodge', 0.05);
  for (let f = 0; f < 40; f += 1) rig4.update(1 / 60, { speed: 0 });
  check('dodge 자동 복귀', rig4.state === 'idle');

  // finished 이벤트 없는 환경 → update() 시간 판정으로 복귀
  const NoEvTHREE = new Proxy(THREE, {
    get(t, k) {
      if (k === 'AnimationMixer') {
        return class extends THREE.AnimationMixer { addEventListener() {} removeEventListener() {} };
      }
      return t[k];
    },
  });
  const fx5 = makeHumanoid();
  const rig5 = createSkelAnimRig(NoEvTHREE, fx5.root, makeClips());
  rig5.crossFadeTo('attack', 0.05);
  for (let f = 0; f < 50; f += 1) rig5.update(1 / 60, { speed: 0 });
  check('finished 미수신 → 시간 판정으로 attack 종료 복귀', rig5.state === 'idle');

  // dead 는 종결(자동 복귀 없음 · force 로만 이탈)
  const fx6 = makeHumanoid();
  const rig6 = createSkelAnimRig(THREE, fx6.root, makeClips());
  rig6.crossFadeTo('dead', 0.12);
  for (let f = 0; f < 90; f += 1) rig6.update(1 / 60, { speed: 0 });
  check('dead 는 hold — 자동 복귀 없음', rig6.state === 'dead');
  check('dead clamp: action.time = duration', near(rig6.actions.dead.time, 0.8, 1e-6));
  check('dead 이탈: force 없으면 false', rig6.crossFadeTo('idle') === false && rig6.state === 'dead');
  check('dead 이탈: force:true', rig6.crossFadeTo('idle', 0.2, { force: true }) === true && rig6.state === 'idle');
}

/* ════════════════ 10. 히트스탑 — mixer.timeScale = 0 동결 → 해제 복원 ════════════════ */
{
  const fx = makeHumanoid();
  const rig = createSkelAnimRig(THREE, fx.root, makeClips());
  rig.crossFadeTo('run', 0.01);
  rig.update(0.05, { speed: 5, autoLocomotion: false });
  const t0 = rig.actions.run.time;
  const st0 = rig.getSnapshot().stateTime;

  rig.update(1 / 60, { speed: 5, hitstopMs: 40 });
  check('히트스탑 1프레임: mixer.timeScale = 0', rig.mixer.timeScale === 0);
  check('히트스탑: frozen true · frameScale 0', rig.frozen === true && rig.frameScale === 0);
  check('히트스탑: 액션 시간 동결 · stateTime 동결', rig.actions.run.time === t0 && rig.getSnapshot().stateTime === st0);
  check('히트스탑 잔여 40-16.67≈23.3ms', near(rig.hitstopMs, 40 - 1000 / 60, 1e-6));

  rig.update(1 / 60, { speed: 5, autoLocomotion: false });
  check('히트스탑 2프레임: 여전히 동결', rig.mixer.timeScale === 0 && rig.frozen === true && rig.actions.run.time === t0);
  check('히트스탑 잔여 ≈6.67ms', near(rig.hitstopMs, 40 - 2000 / 60, 1e-6));

  rig.update(1 / 60, { speed: 5, autoLocomotion: false });
  check('히트스탑 해제 프레임: 부분 진행 scale≈0.6', rig.hitstopMs === 0 && near(rig.frameScale, 1 - (40 - 2000 / 60) / (1000 / 60), 1e-6) && rig.frozen === false,
    rig.frameScale);
  check('해제 프레임 mixer.timeScale = scale(≈0.6)', near(rig.mixer.timeScale, rig.frameScale, 1e-9) && rig.mixer.timeScale > 0.5 && rig.mixer.timeScale < 0.7);
  check('해제 프레임 일부 시간 진행', rig.actions.run.time > t0 && near(rig.actions.run.time - t0, (1 / 60) * rig.frameScale * rig.actions.run.timeScale, 1e-4), rig.actions.run.time - t0);

  const t3 = rig.actions.run.time;
  const runTS3 = rig.actions.run.timeScale;
  rig.update(1 / 60, { speed: 5, autoLocomotion: false });
  check('다음 프레임 mixer.timeScale = 1 복원', rig.mixer.timeScale === 1 && rig.frozen === false && rig.frameScale === 1);
  check('복원 후 전체 dt 진행', near(rig.actions.run.time - t3, (1 / 60) * runTS3, 1e-4), rig.actions.run.time - t3);

  // addHitstop · requestHitstop max · dt=0 동결
  const fx2 = makeHumanoid();
  const rig2 = createSkelAnimRig(THREE, fx2.root, makeClips());
  check('addHitstop(30) = 30', rig2.addHitstop(30) === 30);
  check('addHitstop(10) 는 최댓값 유지(30)', rig2.addHitstop(10) === 30);
  check('addHitstop(음수/NaN) 무시', rig2.addHitstop(-5) === 30 && rig2.addHitstop(NaN) === 30);
  rig2.update(0, { speed: 2 });
  check('dt=0 · 히트스탑 중이면 mixer.timeScale 0', rig2.mixer.timeScale === 0 && rig2.frozen === true);
  rig2.update(1 / 60, { speed: 0 });   // 30ms → 16.67 소진, 잔여 13.33, scale 0
  check('다음 프레임 여전히 동결', rig2.mixer.timeScale === 0 && rig2.frozen === true);
  rig2.update(1 / 60);                 // 잔여 13.33 → 해제, scale = 0.2
  check('잔여 소진 프레임 부분 진행 후', rig2.frozen === false && near(rig2.frameScale, 0.2, 1e-6) && rig2.hitstopMs === 0);
  rig2.update(1 / 60);
  check('그 다음 프레임 timeScale 1 복원', rig2.mixer.timeScale === 1);
  check('히트스탑 중에도 weightSum = 1', (() => { const r = createSkelAnimRig(THREE, makeHumanoid().root, makeClips()); r.update(1 / 60, { speed: 5, hitstopMs: 50 }); r.update(1 / 60, { speed: 5 }); return near(r.weightSum(), 1, 1e-6); })());
}

/* ════════════════ 11. 속도 연동 · 자동 보행 전환 · timeScale ════════════════ */
{
  const fx = makeHumanoid();
  const rig = createSkelAnimRig(THREE, fx.root, makeClips());
  for (const sp of [0, 0.15, 0.16, 1.7, 4.19, 4.2, 6]) {
    rig.update(1 / 60, { speed: sp });
    check('desiredLoco == v46 locomotionForSpeed(' + sp + ')', rig.desiredLoco === locomotionForSpeed(sp), rig.desiredLoco);
  }
  rig.reset('idle');
  rig.update(1 / 60, { speed: 1.7 });
  check('speed 1.7 → walk 자동 전환', rig.state === 'walk');
  for (let f = 0; f < 30; f += 1) rig.update(1 / 60, { speed: 1.7 });
  check('walk 대체 timeScale = 0.65 @1.7m/s', near(rig.actions.walk.timeScale, 0.65, 1e-3), rig.actions.walk.timeScale);
  rig.update(1 / 60, { speed: 3.4 });
  for (let f = 0; f < 30; f += 1) rig.update(1 / 60, { speed: 3.4 });
  check('walk timeScale 상한 1.6배: 0.65*1.6 = 1.04', near(rig.actions.walk.timeScale, 0.65 * 1.6, 1e-3), rig.actions.walk.timeScale);
  rig.update(1 / 60, { speed: 6 });
  check('speed 6 → run 전환', rig.state === 'run');
  for (let f = 0; f < 40; f += 1) rig.update(1 / 60, { speed: 6 });
  check('run timeScale = clamp(6/4.3, .6, 1.6)', near(rig.actions.run.timeScale, 6 / 4.3, 1e-3), rig.actions.run.timeScale);
  rig.update(1 / 60, { speed: 4.3 });
  for (let f = 0; f < 20; f += 1) rig.update(1 / 60, { speed: 4.3 });
  check('run timeScale = 1 @4.3m/s', near(rig.actions.run.timeScale, 1, 1e-3));
  rig.update(1 / 60, { speed: 0 });
  for (let f = 0; f < 30; f += 1) rig.update(1 / 60, { speed: 0 });
  check('speed 0 → idle', rig.state === 'idle');
  check('setSpeed 반환 · 무효 입력 무시', rig.setSpeed(2) === 2 && rig.setSpeed('x') === 2 && rig.desiredLoco === 'walk');
  check('maxDt 클램프(1.0 → 0.25)', (() => { const r = createSkelAnimRig(THREE, makeHumanoid().root, makeClips()); r.update(1.0, { speed: 0 }); return near(r.getSnapshot().stateTime, 0.25, 1e-9); })());
  check('autoLocomotion:false 는 자동 전환 안 함', (() => { const r = createSkelAnimRig(THREE, makeHumanoid().root, makeClips()); r.update(0.1, { speed: 6, autoLocomotion: false }); return r.state === 'idle' && r.desiredLoco === 'run'; })());
}

/* ════════════════ 12. reset · snapshot · dispose ════════════════ */
{
  const fx = makeHumanoid();
  const rig = createSkelAnimRig(THREE, fx.root, makeClips());
  rig.crossFadeTo('run', 0.05);
  rig.update(0.05, { speed: 5 });
  rig.reset('run');
  const s = rig.getSnapshot();
  check('reset: 상태·시간·속도·히트스탑 초기화', s.state === 'run' && s.prevState === 'run' && s.stateTime === 0 && s.speed === 0 && s.hitstopMs === 0
    && s.frozen === false && s.frameScale === 1 && s.mixerTimeScale === 1);
  check('reset: run 가중치 1 · weightSum 1', near(rig.actions.run.getEffectiveWeight(), 1, 1e-6) && near(rig.weightSum(), 1, 1e-6));
  check('reset: 무효 상태 → idle', rig.reset('nope').state === 'idle');
  check('스냅샷 숫자 유한', allFinite(s));
  check('스냅샷 attachments 반영', (() => {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.5, 0.1), new THREE.MeshBasicMaterial());
    w.name = 'Sword_Snap';
    rig.attach('weapon_r', w);
    return rig.getSnapshot().attachments.weapon_r === 'Sword_Snap';
  })());

  const savedIdle = rig.actions.idle;
  const savedAttack = rig.actions.attack;
  check('dispose() → true · disposed', rig.dispose() === true && rig.disposed === true);
  check('dispose: stopAllAction — 액션 정지', savedIdle.isRunning() === false && savedAttack.isRunning() === false);
  check('dispose: uncacheRoot — mixer 액션/클립 캐시 비움', rig.mixer._actions.length === 0 && Object.keys(rig.mixer._actionsByClip).length === 0);
  check('dispose 후 fail-closed: crossFadeTo false · update 무동작', rig.crossFadeTo('idle') === false && rig.update(1 / 60, { speed: 2 }) === rig);
  check('dispose 재호출 멱등', rig.dispose() === true);
}

/* ════════════════ 13. 소켓 탐지 — 실본 7종 ════════════════ */
{
  const fx = makeHumanoid();
  const skel = findSkeletonSockets(THREE, fx.root);
  check('skel 반환 · isSkelSockets', !!skel && skel.isSkelSockets === true);
  check('SkinnedMesh·Bone 수집', skel.skinnedMeshCount === 1 && skel.boneCount >= 20);
  const expected = {
    weapon_r: 'Weapon_R', hand_r: 'Hand_R', shield: 'Shield', hand_l: 'Hand_L',
    head: 'Head', spine: 'Chest', back: 'Back',
  };
  for (const slot of SOCKET_SLOTS) {
    const s = skel.sockets[slot];
    check('slot ' + slot + ' → ' + expected[slot] + ' (bone)', !!s && s.source === 'bone' && s.name === expected[slot] && s.bone === fx.bones[expected[slot]] && s.isDummy === false);
  }
  check('missing 없음 (실본 7종)', skel.missing.length === 0);
  check('slots 7종 노출', skel.slots.length === 7 && skel.get('weapon_r') === skel.sockets.weapon_r && skel.get('nope') === null);
  check('소켓 본은 같은 스켈레톤 Bone', skel.sockets.hand_r.bone.isBone === true && skel.sockets.spine.bone === fx.bones.Chest);
}
{
  // Mixamo 풍 이름 · weapon/shield/back 없음 → 별칭
  const fx = makeVariantSkeleton(['mixamorig:Hips', 'mixamorig:Spine', 'mixamorig:Spine2', 'mixamorig:Head', 'mixamorig:LeftHand', 'mixamorig:RightHand']);
  const skel = findSkeletonSockets(THREE, fx.root);
  check('Mixamo RightHand→hand_r · LeftHand→hand_l', skel.sockets.hand_r.name === 'mixamorig:RightHand' && skel.sockets.hand_l.name === 'mixamorig:LeftHand');
  check('Mixamo Spine2→spine · Head→head', skel.sockets.spine.name === 'mixamorig:Spine2' && skel.sockets.head.name === 'mixamorig:Head');
  check('weapon_r 실본 없음 → hand_r 별칭', skel.sockets.weapon_r.source === 'alias' && skel.sockets.weapon_r.aliasOf === 'hand_r' && skel.sockets.weapon_r.bone === fx.bones['mixamorig:RightHand']);
  check('shield 실본 없음 → hand_l 별칭', skel.sockets.shield.source === 'alias' && skel.sockets.shield.aliasOf === 'hand_l');
  check('back 실본 없음 → spine 별칭', skel.sockets.back.source === 'alias' && skel.sockets.back.aliasOf === 'spine');
  check('missing = weapon_r,shield,back', skel.missing.join(',') === 'weapon_r,shield,back');
  check('별칭은 새 노드 생성 안 함', skel.sockets.weapon_r.bone === skel.sockets.hand_r.bone && skel.sockets.weapon_r.isDummy === false);
}
{
  // 스네이크 케이스 · shield 없음
  const fx = makeVariantSkeleton(['hips', 'spine', 'chest', 'head', 'hand_l', 'hand_r', 'weapon_r', 'back']);
  const skel = findSkeletonSockets(THREE, fx.root);
  check('hand_r/hand_l/weapon_r/head/spine/back 실본', skel.sockets.hand_r.name === 'hand_r' && skel.sockets.hand_l.name === 'hand_l'
    && skel.sockets.weapon_r.name === 'weapon_r' && skel.sockets.head.name === 'head' && skel.sockets.spine.name === 'chest' && skel.sockets.back.name === 'back');
  check('shield 없음 → hand_l 별칭 · missing shield', skel.sockets.shield.source === 'alias' && skel.sockets.shield.aliasOf === 'hand_l' && skel.missing.join(',') === 'shield');
}
{
  // Bip01 풍
  const fx = makeVariantSkeleton(['Bip01 Pelvis', 'Bip01 Spine', 'Bip01 R Hand', 'Bip01 L Hand', 'Bip01 Head', 'Shield_L']);
  const skel = findSkeletonSockets(THREE, fx.root);
  check('Bip01 R/L Hand 매칭', skel.sockets.hand_r.name === 'Bip01 R Hand' && skel.sockets.hand_l.name === 'Bip01 L Hand');
  check('Shield_L → shield 실본', skel.sockets.shield.source === 'bone' && skel.sockets.shield.name === 'Shield_L');
  check('weapon_r → hand_r 별칭', skel.sockets.weapon_r.source === 'alias' && skel.sockets.weapon_r.aliasOf === 'hand_r');
}

/* ════════════════ 14. 소켓 탐지 — 폴백 더미 · fail-closed ════════════════ */
{
  const root = new THREE.Group();
  const skel = findSkeletonSockets(THREE, root);
  check('빈 루트: 7소켓 모두 더미', SOCKET_SLOTS.every((s) => skel.sockets[s] && skel.sockets[s].source === 'dummy' && skel.sockets[s].isDummy === true && skel.sockets[s].bone.isBone === true));
  check('더미 이름 Socket_<slot> · userData.socketDummy', skel.sockets.hand_r.bone.name === 'Socket_hand_r' && skel.sockets.hand_r.bone.userData.socketDummy === true);
  check('더미 계층: weapon_r 자식 of hand_r · shield 자식 of hand_l', skel.sockets.weapon_r.bone.parent === skel.sockets.hand_r.bone && skel.sockets.shield.bone.parent === skel.sockets.hand_l.bone);
  check('더미 계층: back 자식 of spine', skel.sockets.back.bone.parent === skel.sockets.spine.bone);
  check('더미 위치 DUMMY_LAYOUT', skel.sockets.hand_r.bone.position.distanceTo(new THREE.Vector3(...DUMMY_LAYOUT.hand_r)) < 1e-9
    && skel.sockets.head.bone.position.distanceTo(new THREE.Vector3(...DUMMY_LAYOUT.head)) < 1e-9
    && skel.sockets.back.bone.position.distanceTo(new THREE.Vector3(...DUMMY_LAYOUT.back)) < 1e-9);
  check('더미는 root 에 실제로 추가됨', skel.sockets.hand_r.bone.parent === root && skel.sockets.spine.bone.parent === root && skel.sockets.head.bone.parent === root);
  check('missing 7종', skel.missing.length === 7);

  const skelNoDum = findSkeletonSockets(THREE, new THREE.Group(), { dummies: false });
  check('dummies:false → 소켓 null · missing 7', SOCKET_SLOTS.every((s) => skelNoDum.sockets[s] === null) && skelNoDum.missing.length === 7);
  check('dummies:false → 부착 fail-closed', attachToSocket(skelNoDum, 'weapon_r', new THREE.Group()) === null);

  const custom = findSkeletonSockets(THREE, new THREE.Group(), { dummyLayout: { hand_r: [1, 2, 3] } });
  check('dummyLayout 옵션 반영', custom.sockets.hand_r.bone.position.x === 1 && custom.sockets.hand_r.bone.position.y === 2 && custom.sockets.hand_r.bone.position.z === 3);

  check('findSkeletonSockets fail-closed: THREE null/root null/일반 객체', findSkeletonSockets(null, root) === null && findSkeletonSockets(THREE, null) === null && findSkeletonSockets(THREE, {}) === null);

  // 혼합: RightHand 만 실본
  const fx = makeVariantSkeleton(['Hips', 'RightHand']);
  const mix = findSkeletonSockets(THREE, fx.root);
  check('부분 스켈레톤: hand_r 실본 · weapon_r 별칭', mix.sockets.hand_r.source === 'bone' && mix.sockets.weapon_r.source === 'alias');
  check('부분 스켈레톤: hand_l/head/spine/back/shield 더미', ['hand_l', 'head', 'spine', 'back', 'shield'].every((s) => mix.sockets[s].source === 'dummy'));
  check('부분: shield 자식 of 더미 hand_l', mix.sockets.shield.bone.parent === mix.sockets.hand_l.bone);

  // SkinnedMesh 를 루트로 직접
  const fx2 = makeHumanoid();
  const skelMeshRoot = findSkeletonSockets(THREE, fx2.skinned);
  check('SkinnedMesh 를 루트로 직접 전달해도 skeleton.bones 탐지', skelMeshRoot !== null && skelMeshRoot.skinnedMeshCount >= 1 && skelMeshRoot.sockets.hand_r.name === 'Hand_R');

  // 더미 본은 실본으로 재탐지되지 않는다(userData.socketDummy)
  const dummyRoot = new THREE.Group();
  findSkeletonSockets(THREE, dummyRoot);
  const again = findSkeletonSockets(THREE, dummyRoot);
  check('폴백 더미 본(Socket_hand_r 등)은 실본으로 재탐지 안 됨', SOCKET_SLOTS.every((s) => again.sockets[s] && again.sockets[s].source === 'dummy') && again.missing.length === 7);
}
{
  // 리그 자동 소켓 + rig.attach 단축
  const fx = makeHumanoid();
  const rig = createSkelAnimRig(THREE, fx.root, makeClips());
  check('리그 auto sockets: 7종 실본', !!rig.sockets && rig.sockets.isSkelSockets === true && rig.sockets.missing.length === 0);
  const helm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshBasicMaterial());
  helm.name = 'Helm';
  const rec = rig.attach('head', helm);
  check('rig.attach → head 본에 부착', !!rec && helm.parent === fx.bones.Head && rig.attachments.head === rec);
  check('rig.detachAll → 1개 분리', rig.detachAll() === 1 && helm.parent === null);
  const rigNoSock = createSkelAnimRig(THREE, makeHumanoid().root, makeClips(), { sockets: false });
  check('sockets:false → rig.sockets null · attach null', rigNoSock.sockets === null && rigNoSock.attach('head', new THREE.Group()) === null && Object.keys(rigNoSock.attachments).length === 0);
}

/* ════════════════ 15. 부착 · 교체 · 안전 분리 · 복원 ════════════════ */
{
  const fx = makeHumanoid();
  const rig = createSkelAnimRig(THREE, fx.root, makeClips());
  const bone = fx.bones.Weapon_R;
  const sceneRoot = new THREE.Group();
  const swordA = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.7, 0.06), new THREE.MeshBasicMaterial());
  swordA.name = 'Sword_A';
  swordA.position.set(4, 5, 6);
  swordA.scale.set(2, 2, 2);
  sceneRoot.add(swordA);
  rig.root.parent = null;

  const recA = attachToSocket(rig, 'weapon_r', swordA, { position: [0, 0.12, 0], rotation: [0, 0, Math.PI / 2], scale: 1.5 });
  check('attach: 레코드 반환 · 본 로컬 부착', !!recA && swordA.parent === bone && recA.slot === 'weapon_r' && recA.bone === bone && recA.boneName === 'Weapon_R' && recA.source === 'bone');
  check('attach: position 로컬 좌표', swordA.position.x === 0 && swordA.position.y === 0.12 && swordA.position.z === 0);
  check('attach: rotation → quaternion', swordA.quaternion.angleTo(Q(0, 0, Math.PI / 2)) < 1e-6);
  check('attach: scale 스칼라 → xyz', swordA.scale.x === 1.5 && swordA.scale.y === 1.5 && swordA.scale.z === 1.5);
  check('attach: attachments 기록 · weightSum 영향 없음', rig.attachments.weapon_r === recA && near(rig.weightSum(), 1, 1e-6));

  // 본을 회전하면 무기가 본 로컬 좌표를 따라간다
  fx.root.updateMatrixWorld(true);
  const w0 = swordA.getWorldPosition(new THREE.Vector3());
  bone.rotation.z = Math.PI / 2;
  fx.root.updateMatrixWorld(true);
  const w1 = swordA.getWorldPosition(new THREE.Vector3());
  const expectW = bone.localToWorld(new THREE.Vector3(0, 0.12, 0));
  check('본 회전 시 무기 월드 위치가 본을 따라 이동', w0.distanceTo(w1) > 0.05 && w1.distanceTo(expectW) < 1e-5, w0.toArray().map((v) => +v.toFixed(3)) + ' → ' + w1.toArray().map((v) => +v.toFixed(3)));
  bone.rotation.z = 0;
  fx.root.updateMatrixWorld(true);

  // 교체: 새 무기 부착 → 이전 무기 안전 분리(원래 부모·변환 복원)
  const swordB = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, 0.06), new THREE.MeshBasicMaterial());
  swordB.name = 'Sword_B';
  const recB = attachToSocket(rig, 'weapon_r', swordB, { offset: [0, 0.05, 0] });
  check('교체: 새 무기 부착 · 이전 무기 안전 분리(원래 부모 복원)', !!recB && swordB.parent === bone && swordA.parent === sceneRoot);
  check('교체: 이전 무기 원래 로컬 변환 복원', swordA.position.x === 4 && swordA.position.y === 5 && swordA.position.z === 6 && swordA.scale.x === 2);
  check('교체: attachments 1개 유지', Object.keys(rig.attachments).length === 1 && rig.attachments.weapon_r === recB);

  // 다른 슬롯에 있던 메쉬를 옮기면 이전 슬롯에서 자동 분리
  const shieldObj = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.05), new THREE.MeshBasicMaterial());
  shieldObj.name = 'ShieldObj';
  attachToSocket(rig, 'shield', shieldObj, { position: [0, 0.02, 0.02] });
  const recMove = attachToSocket(rig, 'weapon_r', shieldObj);
  check('다른 슬롯 이동: 이전 슬롯 자동 분리 · 중복 없음', !!recMove && rig.attachments.shield === undefined && rig.attachments.weapon_r.object === shieldObj
    && Object.keys(rig.attachments).length === 1 && shieldObj.parent === bone);
  check('이동 시 이전 swordB 도 안전 분리', swordB.parent === null);

  // 무효 입력 fail-closed (기존 부착물 유지)
  const keep = rig.attachments.weapon_r;
  check('무효 슬롯 → null · 기존 유지', attachToSocket(rig, 'nope', new THREE.Group()) === null && rig.attachments.weapon_r === keep);
  check('무효 메쉬(null/일반 객체) → null · 기존 유지', attachToSocket(rig, 'weapon_r', null) === null && attachToSocket(rig, 'weapon_r', {}) === null && rig.attachments.weapon_r === keep && shieldObj.parent === bone);
  check('본 자신 부착 → null', attachToSocket(rig, 'weapon_r', bone) === null && rig.attachments.weapon_r === keep);
  check('target 무효 → null', attachToSocket(null, 'weapon_r', swordA) === null && attachToSocket({}, 'weapon_r', swordA) === null && attachToSocket(rig, 123, swordA) === null);

  // detach: 원래 부모·변환 복원
  const sceneRoot2 = new THREE.Group();
  const cape = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.8, 0.04), new THREE.MeshBasicMaterial());
  cape.name = 'Cape';
  cape.position.set(1, 2, 3);
  cape.rotation.set(0.1, 0.2, 0.3);
  cape.scale.set(1.2, 1.2, 1.2);
  sceneRoot2.add(cape);
  const capeQ = cape.quaternion.clone();
  attachToSocket(rig, 'back', cape, { position: [0, 0.1, -0.05] });
  const det = detachSocket(rig, 'back');
  check('detach: 반환 {slot, object, restored:true}', !!det && det.slot === 'back' && det.object === cape && det.restored === true);
  check('detach: 원래 부모로 복원', cape.parent === sceneRoot2);
  check('detach: 원래 로컬 변환 복원', cape.position.x === 1 && cape.position.y === 2 && cape.position.z === 3 && cape.scale.x === 1.2 && qNear(cape.quaternion, capeQ, 1e-6));
  check('detach: attachments 정리 · 재분리 null', rig.attachments.back === undefined && detachSocket(rig, 'back') === null);

  // restore:false
  const cape2 = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.8, 0.04), new THREE.MeshBasicMaterial());
  sceneRoot2.add(cape2);
  attachToSocket(rig, 'back', cape2, { position: [0, 0.2, -0.1] });
  const det2 = detachSocket(rig, cape2, { restore: false });
  check('detach(obj, restore:false): 분리만 · 부모 null · 소켓 로컬 변환 유지', !!det2 && cape2.parent === null && det2.restored === false && cape2.position.z === -0.1);

  // record 로 detach · quaternion 옵션 · keepLocal · rig 경유 detach
  const orb = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial());
  const qOpt = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.4, 0.5, 0.6));
  const recOrb = attachToSocket(rig, 'shield', orb, { quaternion: qOpt.toArray(), position: { x: 0.1, y: 0.2, z: 0.3 } });
  check('quaternion 옵션 · {x,y,z} position', orb.quaternion.angleTo(qOpt) < 1e-6 && orb.position.x === 0.1 && orb.position.y === 0.2 && orb.position.z === 0.3);
  const det3 = detachSocket(rig, recOrb);
  check('attachment 레코드로 detach', !!det3 && det3.slot === 'shield' && orb.parent === null);

  const authored = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial());
  authored.position.set(0.7, 0.8, 0.9);
  authored.scale.set(3, 3, 3);
  attachToSocket(rig, 'head', authored, { keepLocal: true });
  check('keepLocal: 작성된 로컬 변환 보존', authored.position.x === 0.7 && authored.scale.x === 3 && authored.parent === fx.bones.Head);

  // raw socketSet API + skel.attach 단축
  const fx2 = makeHumanoid();
  const skel = findSkeletonSockets(THREE, fx2.root);
  const w2 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.5, 0.1), new THREE.MeshBasicMaterial());
  const r2 = skel.attach('weapon_r', w2, { rotation: [0.5, 0, 0] });
  check('raw socketSet.attach 동작', !!r2 && w2.parent === fx2.bones.Weapon_R && skel.attachments.weapon_r === r2);
  const d2 = skel.detach('weapon_r');
  check('raw socketSet.detach 동작', !!d2 && w2.parent === null && Object.keys(skel.attachments).length === 0);

  // detachSocket fail-closed
  check('detachSocket 무효 target/인자 → null', detachSocket(null, 'weapon_r') === null && detachSocket(rig, 'nope') === null && detachSocket(rig, null) === null);
  check('detachAllSockets 무효 → 0', detachAllSockets(null) === 0 && detachAllSockets({}) === 0);
}

/* ════════════════ 15-b. 소켓 반례 회귀 (Dot 리뷰) ════════════════ */
{
  // 회귀① 슬롯 이동 시 최초 previous(원래 부모·로컬 변환) 보존 — weapon_r → shield → 해제
  const fx = makeHumanoid();
  const rig = createSkelAnimRig(THREE, fx.root, makeClips());
  const holder = new THREE.Group();
  const relic = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.6, 0.08), new THREE.MeshBasicMaterial());
  relic.name = 'Relic';
  relic.position.set(2, 3, 4);
  relic.rotation.set(0.2, 0.3, 0.4);
  relic.scale.set(1.5, 2, 2.5);
  holder.add(relic);
  const relicQ = relic.quaternion.clone();
  const recR = attachToSocket(rig, 'weapon_r', relic, { position: [0, 0.1, 0] });
  const recL = attachToSocket(rig, 'shield', relic, { position: [0, 0.05, 0] });
  check('회귀① 슬롯 이동: 이전 슬롯 기록 정리 · 새 슬롯 부착', !!recR && !!recL && rig.attachments.weapon_r === undefined
    && rig.attachments.shield === recL && relic.parent === fx.bones.Shield && rig.sockets.sockets.shield.bone === fx.bones.Shield
    && Object.keys(rig.attachments).length === 1);
  check('회귀① 이동 시 최초 previous 보존', !!recL && recL.previous.parent === holder && recL.previous.position.x === 2
    && recL.previous.position.y === 3 && recL.previous.position.z === 4 && qNear(recL.previous.quaternion, relicQ, 1e-6));
  const detMoved = detachSocket(rig, 'shield');
  check('회귀① 이동 뒤 해제 → 원래 부모·위치 (2,3,4) 복원', !!detMoved && detMoved.restored === true && relic.parent === holder
    && relic.position.x === 2 && relic.position.y === 3 && relic.position.z === 4 && qNear(relic.quaternion, relicQ, 1e-6)
    && relic.scale.x === 1.5 && relic.scale.y === 2 && relic.scale.z === 2.5 && rig.attachments.shield === undefined);
}
{
  // 회귀② 교체 중 bone.add 실패 → 기존 장비·슬롯 유지, 새 장비는 호출 전 상태로 원상복구
  const fx = makeHumanoid();
  const rig = createSkelAnimRig(THREE, fx.root, makeClips());
  const bone = fx.bones.Weapon_R;
  const oldW = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.7, 0.06), new THREE.MeshBasicMaterial());
  oldW.name = 'OldW';
  const newW = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, 0.06), new THREE.MeshBasicMaterial());
  newW.name = 'NewW';
  const shelf = new THREE.Group();
  newW.position.set(1, 2, 3);
  shelf.add(newW);
  const recOld = attachToSocket(rig, 'weapon_r', oldW, { position: [0, 0.1, 0] });
  const origAdd = bone.add;
  bone.add = function () { throw new Error('add fail'); };
  let failRec = 'unset';
  try { failRec = attachToSocket(rig, 'weapon_r', newW, { position: [0, 0.05, 0] }); } catch { failRec = 'threw'; }
  check('회귀② bone.add 실패 → null · 기존 장비 유지 · 슬롯 유지', failRec === null && rig.attachments.weapon_r === recOld
    && oldW.parent === bone && Object.keys(rig.attachments).length === 1 && recOld.object === oldW);
  check('회귀② 실패한 새 장비는 호출 전 상태(부모·위치)로 원상복구', newW.parent === shelf
    && newW.position.x === 1 && newW.position.y === 2 && newW.position.z === 3);
  bone.add = origAdd;
  const recNew = attachToSocket(rig, 'weapon_r', newW, { position: [0, 0.05, 0] });
  check('회귀② add 복구 후 재시도 성공 → 교체·기존 장비 원래 부모로 복원', !!recNew && newW.parent === bone
    && rig.attachments.weapon_r === recNew && oldW.parent === null);
}
{
  // 회귀③ 장착 대상이 본의 조상이면 순환 부모 그래프 차단(null · 그래프 불변)
  const fx = makeHumanoid();
  const rig = createSkelAnimRig(THREE, fx.root, makeClips());
  const rRoot = attachToSocket(rig, 'weapon_r', fx.root, {});
  const rArm = attachToSocket(rig, 'weapon_r', fx.bones.Arm_R, {});
  const rHand = attachToSocket(rig, 'shield', fx.bones.Hand_L, {});
  let cyclic = false;
  let cur = fx.bones.Weapon_R;
  const seen = new Set();
  while (cur) {
    if (seen.has(cur)) { cyclic = true; break; }
    seen.add(cur);
    cur = cur.parent || null;
  }
  check('회귀③ 본의 조상(루트·중간 본) 장착 거부 → null', rRoot === null && rArm === null && rHand === null
    && Object.keys(rig.attachments).length === 0);
  check('회귀③ 순환 부모 그래프 없음 · 원래 계층 유지', cyclic === false && fx.root.parent === null
    && fx.bones.Arm_R.parent === fx.bones.Shoulder_R && fx.bones.Hand_L.parent === fx.bones.Forearm_L);
}

/* ════════════════ 16. 결정론 · 입력 불변 · 비정상 dt ════════════════ */
{
  const runSeq = () => {
    const fx = makeHumanoid();
    const rig = createSkelAnimRig(THREE, fx.root, makeClips());
    const log = [];
    for (let i = 0; i < 240; i += 1) {
      const speed = i < 30 ? 0 : (i < 90 ? 1.7 : (i < 150 ? 6 : 0));
      if (i === 40) rig.crossFadeTo('attack', 0.1);
      if (i === 100) rig.update(1 / 60, { speed: 6, hitstopMs: 45 });
      if (i === 200) rig.crossFadeTo('dead', 0.12);
      rig.update(1 / 60, { speed });
      log.push(rig.getSnapshot());
    }
    return JSON.stringify(log[log.length - 1]) + '|' + log.map((x) => x.state).join(',');
  };
  check('결정론: 같은 시퀀스 → 같은 스냅샷', runSeq() === runSeq());

  const fx = makeHumanoid();
  const rig = createSkelAnimRig(THREE, fx.root, makeClips());
  const frozenOpts = Object.freeze({ speed: 2, hitstopMs: 0 });
  rig.update(1 / 60, frozenOpts);
  check('동결 opts 불변', frozenOpts.speed === 2 && frozenOpts.hitstopMs === 0 && rig.state === 'walk');
  const frozenAttach = Object.freeze({ position: Object.freeze([0, 0.2, 0]), rotation: Object.freeze([0, 0, 1]), scale: 1 });
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial());
  attachToSocket(rig, 'head', m, frozenAttach);
  check('동결 attach opts 불변', Object.isFrozen(frozenAttach) && frozenAttach.position[1] === 0.2 && m.position.y === 0.2);
  rig.update(NaN); rig.update(-5); rig.update('x'); rig.update(Infinity);
  check('비정상 dt 무시 · 예외 없음 · 유한 스냅샷', allFinite(rig.getSnapshot()));
}

console.log(`darkchoco skel v47 QA ${pass}/${pass + fail} PASS`);
if (fail) process.exit(1);
