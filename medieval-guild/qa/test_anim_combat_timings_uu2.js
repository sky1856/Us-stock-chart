// UU2 QA — 전투 모션/히트프레임 타이밍 규격 독립 검증
import assert from 'node:assert/strict';
import {
  VERIFICATION_LEVELS, ACTOR_IDS, CLASS_IDS, EXPECTED_ACTORS, TIMING_LIMITS,
  ANIM_COMBAT_TIMINGS, validateAttack, validateLocomotion, validateActor,
  validateCatalog, getActor, listActors, getAttack, planAttack,
  sampleAttackPhase, planLocomotion,
} from '../src/rpg/anim_combat_timings_uu2.js';

let pass = 0; let fail = 0;
function check(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.error(`FAIL ${name}: ${e.message}`); }
}
const clone = (v) => JSON.parse(JSON.stringify(v));

// --- 카탈로그 기본 ---
check('verification levels 구분', () => {
  assert.ok(VERIFICATION_LEVELS.data.includes('only'));
  assert.ok(VERIFICATION_LEVELS.integration.includes('not verified'));
  assert.ok(VERIFICATION_LEVELS.device.includes('not verified'));
});
check('카탈로그 전체 통과', () => {
  const r = validateCatalog();
  assert.equal(r.ok, true, r.errors.join(','));
  assert.equal(r.actorCount, 6);
  assert.equal(r.attackCount, 19);
});
check('행위자 구성 4직업+정예+보스', () => {
  assert.deepEqual([...ACTOR_IDS], ['warrior', 'ranger', 'mage', 'rogue', 'elite', 'boss']);
  assert.deepEqual([...CLASS_IDS], ['warrior', 'ranger', 'mage', 'rogue']);
  assert.equal(listActors('class').length, 4);
  assert.equal(listActors('elite').length, 1);
  assert.equal(listActors('boss').length, 1);
  assert.equal(listActors().length, 6);
});
check('미등록 종류 조회 거부', () => assert.equal(listActors('npc'), null));
check('별칭/향후 직업 거부', () => {
  for (const id of ['archer', 'assassin', 'paladin', 'constructor', 'toString', '', 42, null]) {
    assert.equal(getActor(id), null, String(id));
  }
});
check('행위자별 공격 구성 고정', () => {
  for (const id of ACTOR_IDS) {
    const a = getActor(id);
    assert.deepEqual(a.attacks.map((x) => x.id), [...EXPECTED_ACTORS[id].attacks]);
    assert.equal(validateActor(a).ok, true);
  }
});
check('공격 조회는 행위자 범위 안', () => {
  assert.ok(getAttack('boss', 'boss_slam'));
  assert.equal(getAttack('warrior', 'boss_slam'), null);
  assert.equal(getAttack('warrior', 'constructor'), null);
  assert.equal(getAttack('archer', 'ranger_quick_shot'), null);
});

// --- 타이밍 불변식 전수 ---
for (const actor of ANIM_COMBAT_TIMINGS) {
  check(`${actor.id} 보행 주기 불변식`, () => {
    const l = actor.locomotion;
    assert.equal(validateLocomotion(l).ok, true);
    assert.ok(l.runCycleSec < l.walkCycleSec);
    assert.deepEqual([...l.footstepOffsets], [0, 0.5]);
  });
  for (const atk of actor.attacks) {
    check(`${atk.id} 타이밍 불변식`, () => {
      assert.equal(validateAttack(atk).ok, true, validateAttack(atk).errors.join(','));
      assert.ok(atk.blendDurationSec < atk.durationSec / 2);
      const [s, e] = atk.hitWindowSec;
      assert.ok(s >= 0 && s < e && e <= atk.durationSec);
      assert.ok(atk.soundCues.some((c) => (c.kind === 'impact' || c.kind === 'release')
        && c.atSec >= s && c.atSec <= e));
      const ats = atk.soundCues.map((c) => c.atSec);
      assert.deepEqual(ats, [...ats].sort((x, y) => x - y));
      assert.equal(new Set(ats).size, ats.length);
    });
  }
}

// --- 계획/단계 판정 ---
check('planAttack 기본 속도', () => {
  const p = planAttack('warrior', 'warrior_slash_basic');
  assert.equal(p.ok, true);
  assert.equal(p.durationSec, 0.62);
  assert.deepEqual(p.hitWindowSec, [0.22, 0.34]);
  assert.equal(p.judgmentBasis, 'seconds-not-frames');
});
check('planAttack 재생속도 스케일', () => {
  const p = planAttack('warrior', 'warrior_slash_basic', 2);
  assert.equal(p.durationSec, 0.31);
  assert.deepEqual(p.hitWindowSec, [0.11, 0.17]);
  assert.equal(p.blendDurationSec, 0.04);
  assert.equal(p.soundCues[2].atSec, 0.12);
  // 정규화 구간은 속도와 무관
  const base = planAttack('warrior', 'warrior_slash_basic', 1);
  assert.deepEqual(p.hitWindowNormalized, base.hitWindowNormalized);
});
check('planAttack 속도 경계', () => {
  assert.equal(planAttack('mage', 'mage_meteor', TIMING_LIMITS.playbackRate.min).ok, true);
  assert.equal(planAttack('mage', 'mage_meteor', TIMING_LIMITS.playbackRate.max).ok, true);
  for (const r of [0, 0.49, 2.01, NaN, Infinity, '1', null]) {
    assert.equal(planAttack('mage', 'mage_meteor', r).ok, false, String(r));
  }
});
check('planAttack 미등록 거부', () => {
  assert.equal(planAttack('archer', 'ranger_quick_shot').ok, false);
  assert.equal(planAttack('ranger', 'boss_slam').ok, false);
  assert.equal(planAttack('ranger', null).ok, false);
});
check('단계 판정 경계 [start,end)', () => {
  const at = (t) => sampleAttackPhase('rogue', 'rogue_dagger_strike', t).phase;
  assert.equal(at(0), 'windup');
  assert.equal(at(0.159), 'windup');
  assert.equal(at(0.16), 'active');
  assert.equal(at(0.239), 'active');
  assert.equal(at(0.24), 'recovery');
  assert.equal(at(0.439), 'recovery');
  assert.equal(at(0.44), 'done');
  assert.equal(at(99), 'done');
});
check('단계 판정 속도 반영', () => {
  // 2배속이면 히트 구간 [0.08,0.12)
  assert.equal(sampleAttackPhase('rogue', 'rogue_dagger_strike', 0.08, 2).isHitActive, true);
  assert.equal(sampleAttackPhase('rogue', 'rogue_dagger_strike', 0.12, 2).isHitActive, false);
});
check('단계 판정 오염 입력 거부', () => {
  for (const t of [-0.1, NaN, Infinity, '0.2', null, undefined]) {
    assert.equal(sampleAttackPhase('rogue', 'rogue_dagger_strike', t).ok, false, String(t));
  }
});
check('보행 계획 idle/walk/run', () => {
  assert.equal(planLocomotion('warrior', 0).mode, 'idle');
  assert.equal(planLocomotion('warrior', 0).cycleSec, null);
  const walk = planLocomotion('warrior', 1.7);
  assert.equal(walk.mode, 'walk');
  assert.ok(walk.cycleSec <= getActor('warrior').locomotion.walkCycleSec);
  const run = planLocomotion('warrior', 6);
  assert.equal(run.mode, 'run');
  assert.equal(run.cycleSec, getActor('warrior').locomotion.runCycleSec);
  assert.deepEqual(run.footstepTimesSec, [0, run.cycleSec / 2]);
});
check('보행 계획 오염 입력 거부', () => {
  for (const s of [-1, 12.01, NaN, Infinity, Number.MAX_VALUE, '3', null]) {
    assert.equal(planLocomotion('warrior', s).ok, false, String(s));
  }
  assert.equal(planLocomotion('paladin', 3).ok, false);
});

// --- 반례: 공격 검증 ---
const baseAttack = () => clone(getAttack('warrior', 'warrior_slash_basic'));
check('히트 구간 역전 거부', () => {
  const a = baseAttack(); a.hitWindowSec = [0.34, 0.22];
  assert.equal(validateAttack(a).ok, false);
});
check('히트 구간 클립 초과 거부', () => {
  const a = baseAttack(); a.hitWindowSec = [0.22, 0.9];
  assert.equal(validateAttack(a).ok, false);
});
check('히트 구간 0폭/과폭 거부', () => {
  const a = baseAttack(); a.hitWindowSec = [0.3, 0.3];
  assert.equal(validateAttack(a).ok, false);
  const b = baseAttack(); b.durationSec = 3; b.hitWindowSec = [0.5, 2.5];
  assert.equal(validateAttack(b).ok, false);
});
check('블렌드 과대 거부', () => {
  const a = baseAttack(); a.blendDurationSec = 0.35; // duration/2=0.31 이상
  assert.equal(validateAttack(a).ok, false);
  const b = baseAttack(); b.blendDurationSec = 0;
  assert.equal(validateAttack(b).ok, false);
});
check('거대/비유한 수치 거부', () => {
  for (const v of [1e250, Number.MAX_VALUE, Infinity, NaN, -1, '0.62']) {
    const a = baseAttack(); a.durationSec = v;
    assert.equal(validateAttack(a).ok, false, String(v));
  }
});
check('사운드 큐 히트 구간 밖만 있으면 거부', () => {
  const a = baseAttack();
  a.soundCues = a.soundCues.filter((c) => c.kind !== 'impact');
  assert.equal(validateAttack(a).ok, false);
});
check('사운드 큐 순서/중복/범위 거부', () => {
  const a = baseAttack(); a.soundCues.reverse();
  assert.equal(validateAttack(a).ok, false);
  const b = baseAttack(); b.soundCues[1].cueId = b.soundCues[0].cueId;
  assert.equal(validateAttack(b).ok, false);
  const c = baseAttack(); c.soundCues[0].atSec = 99;
  assert.equal(validateAttack(c).ok, false);
  const d = baseAttack(); d.soundCues = [];
  assert.equal(validateAttack(d).ok, false);
});
check('사운드 큐 미등록 종류/채널 거부', () => {
  const a = baseAttack(); a.soundCues[0].kind = 'explosion';
  assert.equal(validateAttack(a).ok, false);
  const b = baseAttack(); b.soundCues[0].channel = 'music';
  assert.equal(validateAttack(b).ok, false);
  const c = baseAttack(); c.soundCues[0].kind = 'voice'; // channel sfx와 불일치
  assert.equal(validateAttack(c).ok, false);
});
check('볼륨/피치 상한 거부', () => {
  const a = baseAttack(); a.soundCues[0].volume = 2;
  assert.equal(validateAttack(a).ok, false);
  const b = baseAttack(); b.soundCues[0].pitch = 0.1;
  assert.equal(validateAttack(b).ok, false);
});
check('숫자/영어 이름 거부', () => {
  const a = baseAttack(); a.nameKo = 123;
  assert.equal(validateAttack(a).ok, false);
  const b = baseAttack(); b.nameKo = 'Slash';
  assert.equal(validateAttack(b).ok, false);
});
check('여분/누락 키 거부', () => {
  const a = baseAttack(); a.extra = 1;
  assert.equal(validateAttack(a).ok, false);
  const b = baseAttack(); delete b.blendDurationSec;
  assert.equal(validateAttack(b).ok, false);
});

// --- 반례: 행위자/카탈로그 ---
check('행위자 종류 교체 거부', () => {
  const a = clone(getActor('boss')); a.kind = 'class';
  assert.equal(validateActor(a).ok, false);
});
check('공격 누락/교체 거부', () => {
  const a = clone(getActor('mage')); a.attacks.pop();
  assert.equal(validateActor(a).ok, false);
  const b = clone(getActor('mage'));
  b.attacks[0] = clone(getAttack('boss', 'boss_slam'));
  assert.equal(validateActor(b).ok, false);
});
check('보행 주기 역전 거부', () => {
  const a = clone(getActor('rogue'));
  a.locomotion.runCycleSec = a.locomotion.walkCycleSec;
  assert.equal(validateActor(a).ok, false);
  const b = clone(getActor('rogue'));
  b.locomotion.footstepOffsets = [0, 0.1];
  assert.equal(validateActor(b).ok, false);
});
check('카탈로그 빈/누락/중복 거부', () => {
  assert.equal(validateCatalog([]).ok, false);
  assert.equal(validateCatalog(clone(ANIM_COMBAT_TIMINGS).slice(1)).ok, false);
  const dup = clone(ANIM_COMBAT_TIMINGS); dup.push(clone(dup[0]));
  assert.equal(validateCatalog(dup).ok, false);
  assert.equal(validateCatalog('nope').ok, false);
  assert.equal(validateCatalog(null).ok, false);
});
check('sparse 배열 거부', () => {
  const sparse = clone(ANIM_COMBAT_TIMINGS);
  delete sparse[2];
  assert.equal(validateCatalog(sparse).ok, false);
  const a = baseAttack(); a.hitWindowSec = [0.22, ,]; // eslint-disable-line no-sparse-arrays
  assert.equal(validateAttack(a).ok, false);
});
check('던지는 getter 미실행 거부', () => {
  let ran = false;
  const evil = {};
  Object.defineProperty(evil, 'id', { enumerable: true, get() { ran = true; throw new Error('boom'); } });
  assert.equal(validateActor(evil).ok, false);
  assert.equal(ran, false);
  const a = baseAttack();
  Object.defineProperty(a, 'durationSec', { enumerable: true, get() { ran = true; return 0.62; } });
  assert.equal(validateAttack(a).ok, false);
  assert.equal(ran, false);
});
check('순환 참조 거부', () => {
  const a = clone(getActor('elite'));
  a.self = a;
  assert.equal(validateActor(a).ok, false);
});
check('원본 카탈로그 동결', () => {
  assert.ok(Object.isFrozen(ANIM_COMBAT_TIMINGS));
  assert.ok(Object.isFrozen(getActor('boss').attacks));
  assert.ok(Object.isFrozen(getAttack('boss', 'boss_slam').hitWindowSec));
});

console.log(`UU2 QA: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
