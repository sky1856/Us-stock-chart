// EEE9 QA: UAL 애니메이션 상태 맵
import {
  CLIPS, JOBS, STATES, validateClip, validateCatalog, getClip, listClips,
  canTransition, planTransition, sampleClip,
} from '../src/rpg/ual_animation_state_map_v48.js';

let pass = 0; let fail = 0;
function ok(cond, label) { if (cond) pass++; else { fail++; console.log('FAIL', label); } }
function eq(a, b, label) { ok(a === b, `${label} (${a} !== ${b})`); }

// 카탈로그 기본
eq(CLIPS.length, 46, 'clip count 46');
ok(validateCatalog().ok, 'catalog valid');
for (const job of JOBS) {
  for (const state of STATES) {
    const r = listClips({ job, state });
    ok(r.ok && r.count > 0, `coverage ${job}/${state}`);
  }
  eq(listClips({ job, state: 'attack' }).count, 6, `attack 6 ${job}`);
}
eq(listClips({ state: 'idle' }).count, 3, 'idle 3');
eq(listClips({ state: 'move' }).count, 9, 'move 9');
eq(listClips({ state: 'hit' }).count, 6, 'hit 6');
eq(listClips({ state: 'death' }).count, 3, 'death 3');
eq(listClips({ state: 'cutscene' }).count, 7, 'cutscene 7');
eq(listClips({ state: 'attack' }).count, 18, 'attack total 18');
ok(getClip('warrior_slash_1') !== null, 'getClip known');
eq(getClip('nope'), null, 'getClip unknown');
eq(getClip(42), null, 'getClip numeric');
ok(!listClips({ job: 'archer' }).ok, 'archer alias rejected');
ok(!listClips({ job: 'rogue' }).ok, 'rogue out of pack');
ok(!listClips({ job: 'constructor' }).ok, 'prototype job rejected');
ok(!listClips({ state: 'fly' }).ok, 'unknown state rejected');

// validateClip 반례
const base = { ...CLIPS[0], jobs: [...CLIPS[0].jobs] };
ok(validateClip(base).ok, 'validate base');
ok(!validateClip({ ...base, id: 'Bad Id' }).ok, 'bad id');
ok(!validateClip({ ...base, nameKo: 'idle123' }).ok, 'numeric name');
ok(!validateClip({ ...base, nameKo: 'Idle' }).ok, 'english name');
ok(!validateClip({ ...base, state: 'constructor' }).ok, 'prototype state');
ok(!validateClip({ ...base, jobs: ['warrior', 'warrior', 'mage'] }).ok, 'dup jobs');
ok(!validateClip({ ...base, jobs: ['warrior'] }).ok, 'common clip single job');
ok(!validateClip({ ...base, durationMs: 1e250 }).ok, 'huge duration');
ok(!validateClip({ ...base, durationMs: Number.MAX_VALUE }).ok, 'max duration');
ok(!validateClip({ ...base, blendMs: 2400 }).ok, 'blend >= duration');
ok(!validateClip({ ...base, extra: 1 }).ok, 'extra key');
const sparseJobs = ['warrior', , 'mage'];
ok(!validateClip({ ...base, jobs: sparseJobs }).ok, 'sparse jobs');
let getterCalls = 0;
const evil = { ...base };
Object.defineProperty(evil, 'durationMs', { enumerable: true, get() { getterCalls++; throw new Error('x'); } });
ok(!validateClip(evil).ok && getterCalls === 0, 'throwing getter not executed');
const nonEnum = { ...base };
Object.defineProperty(nonEnum, 'loop', { enumerable: false, value: true });
ok(!validateClip(nonEnum).ok, 'non-enumerable rejected');
const atk = CLIPS.find((c) => c.id === 'mage_meteor');
ok(!validateClip({ ...atk, loop: true }).ok, 'attack loop rejected');
ok(!validateClip({ ...atk, jobs: ['mage', 'warrior'] }).ok, 'attack multi-job rejected');
const death = CLIPS.find((c) => c.id === 'death_fall');
ok(!validateClip({ ...death, interruptible: true }).ok, 'death interruptible rejected');
const cut = CLIPS.find((c) => c.id === 'cutscene_greet');
ok(!validateClip({ ...cut, rootMotion: true }).ok, 'cutscene root motion rejected');

// 카탈로그 변조
ok(!validateCatalog(CLIPS.slice(0, 45)).ok, 'catalog 45 rejected');
const dup = [...CLIPS]; dup[45] = CLIPS[0];
ok(!validateCatalog(dup).ok, 'catalog duplicate rejected');
const sparseCat = [...CLIPS]; delete sparseCat[10];
ok(!validateCatalog(sparseCat).ok, 'catalog sparse rejected');

// 전이표
ok(canTransition('idle', 'attack'), 'idle->attack');
ok(canTransition('attack', 'hit'), 'attack->hit');
ok(!canTransition('attack', 'cutscene'), 'attack->cutscene forbidden');
ok(!canTransition('hit', 'attack'), 'hit->attack forbidden');
ok(!canTransition('death', 'idle'), 'death terminal');
ok(canTransition('death', 'death'), 'death->death');
ok(!canTransition('cutscene', 'hit'), 'cutscene->hit forbidden');
ok(!canTransition('constructor', 'idle'), 'prototype from rejected');

// planTransition 정상
let r = planTransition({ job: 'warrior', fromState: 'idle', toState: 'move', speedMps: 1.5 });
ok(r.ok && r.clipId === 'walk', 'walk by speed');
r = planTransition({ job: 'ranger', fromState: 'move', toState: 'move', speedMps: 4 });
ok(r.ok && r.clipId === 'run', 'run by speed');
r = planTransition({ job: 'mage', fromState: 'move', toState: 'move', speedMps: 7 });
ok(r.ok && r.clipId === 'sprint', 'sprint by speed');
r = planTransition({ job: 'warrior', fromState: 'idle', toState: 'attack', comboIndex: 4 });
ok(r.ok && r.clipId === 'warrior_whirlwind', 'combo clip');
r = planTransition({ job: 'ranger', fromState: 'idle', toState: 'attack' });
ok(r.ok && r.clipId === 'ranger_shot', 'default attack');
r = planTransition({ job: 'mage', fromState: 'attack', toState: 'hit', currentClipId: 'mage_meteor', elapsedMs: 100 });
ok(r.ok && r.clipId === 'hit_light', 'hit interrupts attack');
r = planTransition({ job: 'warrior', fromState: 'hit', toState: 'death', hpPct: 0, currentClipId: 'stun', elapsedMs: 100 });
ok(r.ok && r.clipId === 'death_fall', 'death interrupts stun');
r = planTransition({ job: 'mage', fromState: 'idle', toState: 'cutscene', requestedClipId: 'cutscene_kneel_pray' });
ok(r.ok && r.clipId === 'cutscene_kneel_pray', 'requested cutscene clip');

// planTransition 반례
ok(!planTransition({ job: 'archer', fromState: 'idle', toState: 'move', speedMps: 2 }).ok, 'archer rejected');
ok(!planTransition({ job: 'warrior', fromState: 'death', toState: 'idle' }).ok, 'revive forbidden');
ok(!planTransition({ job: 'warrior', fromState: 'idle', toState: 'death', hpPct: 50 }).ok, 'death while alive');
ok(!planTransition({ job: 'warrior', fromState: 'idle', toState: 'move', speedMps: 2, hpPct: 0 }).ok, 'move while dead');
ok(!planTransition({ job: 'warrior', fromState: 'idle', toState: 'move', speedMps: 0 }).ok, 'move speed 0');
ok(!planTransition({ job: 'warrior', fromState: 'move', toState: 'idle', speedMps: 3 }).ok, 'idle while moving');
ok(!planTransition({ job: 'warrior', fromState: 'idle', toState: 'attack', comboIndex: 6 }).ok, 'combo out of range');
ok(!planTransition({ job: 'warrior', fromState: 'idle', toState: 'attack', speedMps: 1e250 }).ok, 'huge speed');
ok(!planTransition({ job: 'mage', fromState: 'idle', toState: 'attack', requestedClipId: 'warrior_slash_1' }).ok, 'other job clip');
ok(!planTransition({ job: 'mage', fromState: 'idle', toState: 'idle', requestedClipId: 'mage_bolt' }).ok, 'requested state mismatch');
ok(!planTransition({ job: 'mage', fromState: 'idle', toState: 'idle', currentClipId: 'mage_bolt' }).ok, 'current state mismatch');
ok(!planTransition({ job: 'mage', fromState: 'attack', toState: 'idle', currentClipId: 'warrior_slash_1' }).ok, 'current job mismatch');
const locked = planTransition({ job: 'warrior', fromState: 'attack', toState: 'idle', currentClipId: 'warrior_overhead', elapsedMs: 300 });
ok(!locked.ok && locked.reason === 'transition-locked' && locked.retryAfterMs === 600, 'attack locked with retry');
const afterDone = planTransition({ job: 'warrior', fromState: 'attack', toState: 'idle', currentClipId: 'warrior_overhead', elapsedMs: 900 });
ok(afterDone.ok && afterDone.clipId === 'idle_breath', 'attack finished to idle');
let g2 = 0;
const evilReq = { job: 'warrior', fromState: 'idle', toState: 'move' };
Object.defineProperty(evilReq, 'speedMps', { enumerable: true, get() { g2++; throw new Error('x'); } });
ok(!planTransition(evilReq).ok && g2 === 0, 'transition getter not executed');
ok(!planTransition({ job: 'warrior', fromState: 'idle', toState: 'move', receiptId: 'x' }).ok, 'extra key rejected');

// sampleClip
let s = sampleClip({ clipId: 'run', elapsedMs: 1400 });
ok(s.ok && s.positionMs === 100 && s.loopCount === 2 && !s.finished, 'loop wrap');
s = sampleClip({ clipId: 'mage_meteor', elapsedMs: 1600 });
ok(s.ok && s.finished && s.progress === 1, 'non-loop finished');
s = sampleClip({ clipId: 'mage_meteor', elapsedMs: 800 });
ok(s.ok && !s.finished && s.progress === 0.5, 'non-loop half');
ok(!sampleClip({ clipId: 'nope', elapsedMs: 0 }).ok, 'sample unknown');
ok(!sampleClip({ clipId: 'run', elapsedMs: -1 }).ok, 'sample negative');
ok(!sampleClip({ clipId: 'run', elapsedMs: Number.MAX_VALUE }).ok, 'sample huge');

console.log(`QA ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
