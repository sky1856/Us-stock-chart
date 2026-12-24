// test_ual_essential_anims_v93.mjs — ?v=93 UAL 필수 모션 7종 연결 계약 테스트 (Node)
//
//  · ual_standard.glb 실제 46클립(이름·길이를 GLB JSON 청크에서 직접 읽음)에서
//    필수 7종(Roll · Sprint_Loop · Hit_Chest · Death01 · Idle_Talking_Loop · Idle_Torch_Loop · Interact)과
//    기존 유지 3종(Idle_Loop · Walk_Loop · Sword_Attack/Spell_Simple_Shoot), 전투 대기 Sword_Idle 이
//    우선순위대로 선택되는지 검증한다.
//  · 쓰레기/불필요 클립(Dance · Swim · Pistol · Driving · Punch · Jump · Crouch · Sitting ...)은
//    후보·키워드 fallback 어느 경로에서도 선택되지 않는다.
//  · 클립이 없는 다른 모델(knight.glb · skeleton_warrior.glb 실제 클립 이름)에서는 차선 후보로 안전하게 떨어진다.
//  · 1회성 클립(Roll · Hit_Chest · Death01 · Interact)의 LoopOnce · clampWhenFinished · 종료 후 복귀/사망 유지.
//  · 실제 THREE r147 + 실제 GLB 리그(ual_rig_probe_v91 + ual_hero_harness_v91)로 createUALHero(playClip) 를 돌려
//    AnimationAction.loop === THREE.LoopOnce · clampWhenFinished · paused(종료 유지) 를 실측한다.
//  · dungeon3d.js / ual_pbr_hero_v48.js 정적 훅 검증.
//
// 실행: node medieval-guild/qa/test_ual_essential_anims_v93.mjs   (Node 22+ ESM 자동 감지)

import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import {
  UAL_ESSENTIAL_ANIMS_V93_VERSION, ESSENTIAL_STATE_IDS, ESSENTIAL_SEVEN_IDS, BASE_KEEP_IDS,
  EXCLUDED_CLIP_PATTERNS, isExcludedClip, essentialClipSpec, resolveEssentialClips, createEssentialAnimController,
} from '../src/dungeon/ual_essential_anims_v93.js';
import { loadUALRig } from './ual_rig_probe_v91.mjs';
import { makeKitV91, buildActorV91 } from './ual_hero_harness_v91.mjs';
import { createUALHero } from '../src/dungeon/ual_pbr_hero_v48.js';

let pass = 0, fail = 0;
const fails = [];
function check(name, cond, extra) {
  if (cond) pass += 1;
  else { fail += 1; fails.push(name); console.log('FAIL: ' + name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); }
}
function eq(a, b, name) { check(name, a === b, { got: a, want: b }); }

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');
const GLB_ROOT = new URL('../assets/models/cc0/', import.meta.url).pathname;

/** GLB JSON 청크에서 애니메이션 이름·길이(초)를 읽는다. */
function parseGlbClips(file) {
  const buf = readFileSync(file);
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
  const acc = json.accessors || [];
  const out = [];
  for (const a of (json.animations || [])) {
    let dur = 0;
    for (const s of (a.samplers || [])) {
      const inp = acc[s.input];
      if (inp && inp.max && inp.max.length) dur = Math.max(dur, +inp.max[0]);
    }
    out.push({ name: a.name, duration: dur });
  }
  return out;
}

const ualClips = parseGlbClips(GLB_ROOT + 'ual_standard.glb');
const knightClips = parseGlbClips(GLB_ROOT + 'knight.glb');
const skelClips = parseGlbClips(GLB_ROOT + 'skeleton_warrior.glb');
const ualNames = ualClips.map((c) => c.name);
const knightNames = knightClips.map((c) => c.name);
const skelNames = skelClips.map((c) => c.name);
const durOf = (n) => (ualClips.find((c) => c.name === n) || { duration: 0 }).duration;

/* ── §1 원본 클립 목록 확인 ─────────────────────────────── */
eq(ualClips.length, 46, '§1 ual_standard.glb 46클립');
eq(knightClips.length, 76, '§1 knight.glb 76클립');
eq(skelClips.length, 95, '§1 skeleton_warrior.glb 95클립');
for (const n of ['Idle_Loop', 'Walk_Loop', 'Sword_Attack', 'Spell_Simple_Shoot', 'Sword_Idle', ...ESSENTIAL_SEVEN_IDS.flatMap((s) => essentialClipSpec(s, 'warrior').candidates.slice(0, 1))]) {
  // Idle_Torch_Loop etc.
  check('§1 ual 클립 존재: ' + n, ualNames.indexOf(n) >= 0);
}

/* ── §2 우선순위 해석(ual_standard 46클립 · 직업별 공격) ───── */
{
  const r = resolveEssentialClips(ualNames, { cls: 'warrior' });
  eq(r.idle, 'Idle_Loop', '§2 idle → Idle_Loop');
  eq(r.walk, 'Walk_Loop', '§2 walk → Walk_Loop');
  eq(r.attack, 'Sword_Attack', '§2 warrior attack → Sword_Attack');
  eq(r.roll, 'Roll', '§2 roll → Roll (Roll_RM 아님)');
  eq(r.sprint, 'Sprint_Loop', '§2 sprint → Sprint_Loop');
  eq(r.hit, 'Hit_Chest', '§2 hit → Hit_Chest');
  eq(r.death, 'Death01', '§2 death → Death01');
  eq(r.talk, 'Idle_Talking_Loop', '§2 talk → Idle_Talking_Loop');
  eq(r.torch, 'Idle_Torch_Loop', '§2 torch → Idle_Torch_Loop');
  eq(r.interact, 'Interact', '§2 interact → Interact');
  eq(r.combatIdle, 'Sword_Idle', '§2 combatIdle → Sword_Idle');
  for (const s of ESSENTIAL_STATE_IDS) check('§2 상태 해석됨: ' + s, typeof r[s] === 'string' && r[s].length > 0, r[s]);
  eq(resolveEssentialClips(ualNames, { cls: 'mage' }).attack, 'Spell_Simple_Shoot', '§2 mage attack → Spell_Simple_Shoot 유지');
  eq(resolveEssentialClips(ualNames, { cls: 'archer' }).attack, 'Sword_Attack', '§2 archer attack → Sword_Attack 유지');
  eq(resolveEssentialClips(ualNames, { cls: 'assassin' }).attack, 'Sword_Attack', '§2 assassin 공격 → Sword_Attack 폴백');
  check('§2 후보 우선순위 Idle_Loop > Idle', resolveEssentialClips(['Idle', 'Idle_Loop'], {}).idle === 'Idle_Loop');
  check('§2 후보 우선순위 Idle_Combat > Sword_Idle (idle 상태)', resolveEssentialClips(['Sword_Idle', 'Idle_Combat'], {}).idle === 'Idle_Combat');
  check('§2 Roll 이 없으면 Roll_RM 로 폴백', resolveEssentialClips(['Roll_RM'], {}).roll === 'Roll_RM');
  check('§2 Interact 가 없으면 PickUp_Table 로 폴백', resolveEssentialClips(['PickUp_Table'], {}).interact === 'PickUp_Table');
  check('§2 토치가 없으면 Idle_Loop 폴백', resolveEssentialClips(['Idle_Loop'], {}).torch === 'Idle_Loop');
  check('§2 토크가 없으면 Idle_Loop 폴백', resolveEssentialClips(['Idle_Loop'], {}).talk === 'Idle_Loop');
  check('§2 sprint 가 없으면 Jog_Fwd_Loop 폴백', resolveEssentialClips(['Jog_Fwd_Loop'], {}).sprint === 'Jog_Fwd_Loop');
  eq(UAL_ESSENTIAL_ANIMS_V93_VERSION, 'v93.1', '§2 모듈 버전');
}

/* ── §3 쓰레기/불필요 클립 제외 ───────────────────────────── */
{
  const banned = ['Dance_Loop', 'Swim_Fwd_Loop', 'Swim_Idle_Loop', 'Pistol_Idle_Loop', 'Pistol_Shoot', 'Driving_Loop',
    'Punch_Jab', 'Punch_Cross', 'Jump_Loop', 'Jump_Start', 'Crouch_Idle_Loop', 'Crouch_Fwd_Loop', 'Sitting_Idle_Loop', 'Sitting_Talking_Loop', 'A_TPose'];
  for (const n of banned) check('§3 제외 패턴 감지: ' + n, isExcludedClip(n) === true);
  for (const n of ['Idle_Loop', 'Walk_Loop', 'Sword_Attack', 'Spell_Simple_Shoot', 'Roll', 'Sprint_Loop', 'Hit_Chest', 'Death01', 'Idle_Talking_Loop', 'Idle_Torch_Loop', 'Interact', 'Sword_Idle']) {
    check('§3 정상 클립은 제외 아님: ' + n, isExcludedClip(n) === false);
  }
  const r = resolveEssentialClips(banned, {});
  for (const s of ESSENTIAL_STATE_IDS) eq(r[s], null, '§3 불필요 클립만 있으면 ' + s + ' → null');
  // 키워드 부분 일치(fallback) 경로에서도 제외 클립을 절대 고르지 않는다: Sitting_Talking_Loop / Crouch_Idle_Loop 등만 있는 상황
  const r2 = resolveEssentialClips(['Sitting_Talking_Loop', 'Crouch_Idle_Loop', 'Pistol_Reload', 'Jump_Land', 'Dance_Loop'], {});
  for (const s of ESSENTIAL_STATE_IDS) eq(r2[s], null, '§3 fallback 제외: ' + s);
  // 일부 정상 + 제외 혼합 — 키워드 fallback 이 정상 클립을 고른다
  const r3 = resolveEssentialClips(['Crouch_Idle_Loop', 'Hero_Idle', 'Sitting_Talking_Loop', 'Villain_Talk'], {});
  eq(r3.idle, 'Hero_Idle', '§3 fallback idle → Hero_Idle (Crouch_Idle_Loop 무시)');
  eq(r3.talk, 'Villain_Talk', '§3 fallback talk → Villain_Talk (Sitting_Talking_Loop 무시)');
}

/* ── §4 다른 모델(knight · skeleton_warrior) 안전 폴백 ──────── */
{
  const k = resolveEssentialClips(knightNames, { cls: 'warrior' });
  eq(k.idle, 'Idle', '§4 knight idle → Idle');
  eq(k.walk, 'Walking_A', '§4 knight walk → Walking_A');
  eq(k.sprint, 'Running_A', '§4 knight sprint → Running_A');
  eq(k.attack, '1H_Melee_Attack_Chop', '§4 knight attack → 1H_Melee_Attack_Chop');
  eq(k.roll, 'Dodge_Forward', '§4 knight roll → Dodge_Forward');
  eq(k.hit, 'Hit_A', '§4 knight hit → Hit_A');
  eq(k.death, 'Death_A', '§4 knight death → Death_A');
  eq(k.talk, 'Idle', '§4 knight talk → Idle');
  eq(k.torch, 'Idle', '§4 knight torch → Idle');
  eq(k.interact, 'Interact', '§4 knight interact → Interact');
  eq(k.combatIdle, 'Idle', '§4 knight combatIdle → Idle');
  const s = resolveEssentialClips(skelNames, { cls: 'mage' });
  eq(s.idle, 'Idle', '§4 skeleton idle → Idle');
  eq(s.sprint, 'Running_A', '§4 skeleton sprint → Running_A');
  eq(s.attack, 'Spellcast_Shoot', '§4 skeleton mage attack → Spellcast_Shoot');
  eq(s.hit, 'Hit_A', '§4 skeleton hit → Hit_A');
  eq(s.death, 'Death_A', '§4 skeleton death → Death_A (차선 후보)');
  eq(s.combatIdle, 'Idle_Combat', '§4 skeleton combatIdle → Idle_Combat');
  const none = resolveEssentialClips([], {});
  for (const st of ESSENTIAL_STATE_IDS) eq(none[st], null, '§4 클립 0개 모델 ' + st + ' → null');
}

/* ── §5 컨트롤러(가짜 hero) — 우선순위 · LoopOnce · 복귀 · 유지 ── */
function makeFakeHero(names, durations) {
  const calls = [];
  return {
    calls,
    clipNames: () => names.slice(),
    clipDuration: (n) => (durations && durations[n]) || 0,
    playClip(name, opts) { calls.push({ name, opts: Object.assign({}, opts) }); },
    last() { return calls[calls.length - 1]; },
  };
}
{
  const durations = {};
  for (const c of ualClips) durations[c.name] = c.duration;
  const fake = makeFakeHero(ualNames, durations);
  const anims = createEssentialAnimController(fake, ualNames, { cls: 'warrior' });
  eq(anims.state(), 'idle', '§5 초기 상태 idle');
  anims.update(0, { moving: false });
  eq(anims.state(), 'idle', '§5 update(0) → idle');
  eq(fake.last().name, 'Idle_Loop', '§5 idle 첫 재생 → Idle_Loop');
  eq(fake.last().opts.loop, true, '§5 Idle_Loop 반복');
  const idleCalls = fake.calls.length;
  anims.update(1 / 60, { moving: false });
  eq(fake.calls.length, idleCalls, '§5 같은 반복 클립은 재시작하지 않음');

  // 이동 → Walk_Loop
  anims.update(1 / 60, { moving: true });
  eq(anims.state(), 'walk', '§5 moving → walk');
  eq(fake.last().name, 'Walk_Loop', '§5 walk → Walk_Loop');

  // 돌진(빠른 이동) → Sprint_Loop
  anims.update(1 / 60, { moving: true, sprint: true });
  eq(anims.state(), 'sprint', '§5 sprint → 상태 sprint');
  eq(fake.last().name, 'Sprint_Loop', '§5 sprint → Sprint_Loop');
  eq(fake.last().opts.loop, true, '§5 Sprint_Loop 반복');
  check('§5 Sprint_Loop 전환 crossfade fade>0', fake.last().opts.fade > 0);
  // 돌진(dash) 중 이동 입력이 없어도 sprint 상태 유지
  anims.update(1 / 60, { moving: false, sprint: true });
  eq(anims.state(), 'sprint', '§5 ctx.sprint(이동 입력 없음) → sprint');
  eq(anims.trigger('sprint', { dur: 0.34 }), true, '§5 trigger(sprint) 성공(dash 스킬)');
  eq(fake.last().name, 'Sprint_Loop', '§5 trigger(sprint) → Sprint_Loop');
  eq(fake.last().opts.loop, true, '§5 dash Sprint_Loop 반복');
  for (let i = 0; i < 8; i += 1) anims.update(1 / 60, { moving: false, sprint: false });
  eq(anims.state(), 'sprint', '§5 dash sprint 0.34s 이내 유지');
  for (let i = 0; i < 14; i += 1) anims.update(1 / 60, { moving: false, sprint: false });
  eq(anims.state(), 'idle', '§5 dash sprint 종료 → idle 복귀');
  // 정지 + 어두운 던전 → Idle_Torch_Loop
  anims.update(1 / 60, { moving: false, sprint: false, torch: true, combat: false, talk: false });
  eq(anims.state(), 'torch', '§5 어두운 던전 대기 → torch');
  eq(fake.last().name, 'Idle_Torch_Loop', '§5 torch → Idle_Torch_Loop');
  eq(fake.last().opts.loop, true, '§5 Idle_Torch_Loop 반복');

  // 전투 중 대기 → Sword_Idle
  anims.update(1 / 60, { moving: false, combat: true, torch: true });
  eq(anims.state(), 'combatIdle', '§5 전투 대기 → combatIdle (torch 보다 우선)');
  eq(fake.last().name, 'Sword_Idle', '§5 combatIdle → Sword_Idle');

  // 토치 + 전투 없음
  anims.update(1 / 60, { combat: false });
  eq(fake.last().name, 'Idle_Torch_Loop', '§5 combat 해제 → Idle_Torch_Loop 복귀');

  // 마을 대화창 → Idle_Talking_Loop
  anims.update(1 / 60, { talk: true, torch: false, moving: false });
  eq(anims.state(), 'talk', '§5 talk → 상태 talk');
  eq(fake.last().name, 'Idle_Talking_Loop', '§5 talk → Idle_Talking_Loop');
  eq(fake.last().opts.loop, true, '§5 Idle_Talking_Loop 반복');
  anims.update(1 / 60, { talk: true, moving: true });
  eq(fake.last().name, 'Walk_Loop', '§5 대화 중 이동하면 walk 우선');
  anims.update(1 / 60, { talk: false, moving: false });

  // Roll — 1회성 · LoopOnce + clamp
  const okRoll = anims.trigger('roll');
  check('§5 roll 트리거 성공', okRoll === true);
  eq(anims.state(), 'roll', '§5 roll 상태');
  eq(fake.last().name, 'Roll', '§5 roll → Roll');
  eq(fake.last().opts.loop, false, '§5 Roll LoopOnce');
  eq(fake.last().opts.clampWhenFinished, true, '§5 Roll clampWhenFinished');
  check('§5 Roll timeScale = 클립길이/0.72', Math.abs(fake.last().opts.timeScale - (durOf('Roll') / 0.72)) < 1e-6, fake.last().opts.timeScale);

  // Roll 도중 Hit/Attack 은 무시(우선순위)
  eq(anims.trigger('hit'), false, '§5 Roll 중 hit 무시');
  eq(anims.triggerAttack(0.5), false, '§5 Roll 중 attack 무시');
  eq(anims.state(), 'roll', '§5 Roll 유지');
  // Roll 0.72초 동안 이동을 계속 눌러도 Roll 유지
  for (let i = 0; i < Math.ceil(0.72 * 60) - 2; i += 1) anims.update(1 / 60, { moving: true });
  eq(anims.state(), 'roll', '§5 Roll 지속시간 동안 유지');
  anims.update(1 / 20, { moving: true });
  eq(anims.state(), 'walk', '§5 Roll 종료 → 이동 중이면 walk 복귀');
  eq(fake.last().name, 'Walk_Loop', '§5 Roll 종료 후 Walk_Loop');
  eq(fake.last().opts.loop, true, '§5 Walk_Loop 복귀 시 반복');

  // Hit_Chest — 0.34초 1회성, LoopOnce, clamp 없음 → Idle 복귀
  anims.update(1 / 60, { moving: false });
  eq(anims.trigger('hit'), true, '§5 hit 트리거 성공');
  eq(fake.last().name, 'Hit_Chest', '§5 hit → Hit_Chest');
  eq(fake.last().opts.loop, false, '§5 Hit_Chest LoopOnce');
  eq(fake.last().opts.clampWhenFinished, false, '§5 Hit_Chest clamp 없음');
  for (let i = 0; i < 12; i += 1) anims.update(1 / 60, {});
  eq(anims.state(), 'hit', '§5 Hit_Chest 0.34초 이내 유지');
  for (let i = 0; i < 14; i += 1) anims.update(1 / 60, {});
  eq(anims.state(), 'idle', '§5 Hit_Chest 종료 → idle 복귀');

  // Interact — 1회성, LoopOnce, 끝나면 idle 복귀
  eq(anims.trigger('interact'), true, '§5 interact 트리거 성공');
  eq(fake.last().name, 'Interact', '§5 interact → Interact');
  eq(fake.last().opts.loop, false, '§5 Interact LoopOnce');
  eq(fake.last().opts.clampWhenFinished, false, '§5 Interact clamp 없음');
  check('§5 Interact timeScale = 클립길이/1.1', Math.abs(fake.last().opts.timeScale - (durOf('Interact') / 1.1)) < 1e-6, fake.last().opts.timeScale);
  for (let i = 0; i < 70; i += 1) anims.update(1 / 60, {});
  eq(anims.state(), 'idle', '§5 Interact 종료 → idle 복귀');

  // Attack — 기존 계약(dur 초 유지 후 복귀)
  eq(anims.triggerAttack(0.5), true, '§5 attack 트리거 성공');
  eq(fake.last().name, 'Sword_Attack', '§5 attack → Sword_Attack');
  eq(anims.debug().attackOn, true, '§5 attackOn 표시');
  for (let i = 0; i < 20; i += 1) anims.update(1 / 60, {});
  check('§5 attackT 진행', anims.debug().attackT > 0.3 && anims.debug().attackT < 1, anims.debug().attackT);
  for (let i = 0; i < 15; i += 1) anims.update(1 / 60, {});
  eq(anims.state(), 'idle', '§5 attack 종료 → idle 복귀');

  // Attack 중 Hit — hit 우선으로 끼어들고 끝나면 대기 복귀
  anims.triggerAttack(0.6);
  eq(anims.trigger('hit'), true, '§5 attack 중 hit 허용');
  eq(anims.state(), 'hit', '§5 attack 중 hit 이 우선');
  for (let i = 0; i < 30; i += 1) anims.update(1 / 60, {});
  eq(anims.state(), 'idle', '§5 hit 종료 → idle');

  // Death01 — LoopOnce + clamp, 끝난 뒤에도 쓰러진 자세 유지, revive 후 idle
  const okDeath = anims.trigger('death');
  check('§5 death 트리거 성공', okDeath === true);
  eq(anims.state(), 'death', '§5 death 상태');
  eq(fake.last().name, 'Death01', '§5 death → Death01');
  eq(fake.last().opts.loop, false, '§5 Death01 LoopOnce');
  eq(fake.last().opts.clampWhenFinished, true, '§5 Death01 clampWhenFinished');
  const deathCalls = fake.calls.length;
  for (let i = 0; i < 300; i += 1) anims.update(1 / 60, { moving: true, dead: true }); // 5초(Death01 2.4초보다 길게)
  eq(anims.state(), 'death', '§5 Death01 종료 후에도 death 유지(쓰러진 자세)');
  eq(fake.calls.length, deathCalls, '§5 death 유지 중 재트리거/재시작 없음');
  eq(anims.trigger('roll'), false, '§5 사망 중 roll 무시');
  eq(anims.trigger('hit'), false, '§5 사망 중 hit 무시');
  eq(anims.triggerAttack(0.5), false, '§5 사망 중 attack 무시');
  anims.setDead(false);
  anims.update(1 / 60, { moving: false, dead: false });
  eq(anims.state(), 'idle', '§5 revive 후 idle 복귀');
  eq(fake.last().name, 'Idle_Loop', '§5 revive 후 Idle_Loop');

  // dead ctx 로 진입/해제
  anims.update(1 / 60, { dead: true });
  eq(anims.state(), 'death', '§5 ctx.dead=true → death');
  anims.update(1 / 60, { dead: false });
  eq(anims.state(), 'idle', '§5 ctx.dead=false → idle');
}

/* ── §5b 클립이 없는 hero(다른 모델·로드 실패) — 안전 폴백 ─── */
{
  const fake = makeFakeHero(['Idle_Loop', 'Walk_Loop'], { Idle_Loop: 2.5, Walk_Loop: 1.333 });
  const anims = createEssentialAnimController(fake, ['Idle_Loop', 'Walk_Loop'], { cls: 'warrior' });
  anims.update(0, { moving: false });
  eq(fake.last().name, 'Idle_Loop', '§5b 기본 idle 동작');
  eq(anims.trigger('roll'), false, '§5b Roll 없으면 트리거 no-op');
  eq(anims.trigger('hit'), false, '§5b Hit 없으면 트리거 no-op');
  eq(anims.trigger('interact'), false, '§5b Interact 없으면 트리거 no-op');
  eq(anims.triggerAttack(0.4), true, '§5b Attack 없으면 idle 클립으로 공격 타이머(기존 clipAtk||clipIdle)');
  eq(fake.last().name, 'Idle_Loop', '§5b attack 폴백 → Idle_Loop');
  for (let i = 0; i < 30; i += 1) anims.update(1 / 60, {});
  eq(anims.state(), 'idle', '§5b 공격 타이머 종료 후 idle');
  // 토치/대화/전투 대기 → idle 폴백 클립 사용
  anims.update(1 / 60, { torch: true });
  eq(anims.state(), 'torch', '§5b torch 상태');
  eq(fake.last().name, 'Idle_Loop', '§5b torch 클립 없으면 idle 폴백');
  anims.update(1 / 60, { torch: false, talk: true });
  eq(fake.last().name, 'Idle_Loop', '§5b talk 클립 없으면 idle 폴백');
  anims.update(1 / 60, { talk: false, moving: true, sprint: true });
  eq(anims.state(), 'sprint', '§5b sprint 상태');
  eq(fake.last().name, 'Walk_Loop', '§5b sprint 클립 없으면 walk 폴백');
  anims.update(1 / 60, { moving: false });
  anims.update(1 / 60, { dead: true });
  eq(anims.state(), 'death', '§5b Death 클립 없어도 death 상태 유지');
  check('§5b missing 목록에 death 포함', anims.debug().missing.indexOf('death') >= 0);
  // 클립 0개 hero — 아무 것도 throw 하지 않는다
  const empty = makeFakeHero([], {});
  const a2 = createEssentialAnimController(empty, [], { cls: 'warrior' });
  a2.update(0, { moving: false });
  eq(a2.trigger('roll'), false, '§5b 클립 0개 roll no-op');
  a2.update(0.1, { moving: true });
  eq(a2.state(), 'walk', '§5b 클립 0개 moving → walk 상태');
  a2.triggerAttack(0.3); a2.update(0.5, {});
  eq(empty.calls.length, 0, '§5b 클립 0개는 playClip 호출 0');
  // 메서드 없는 hero (setPose 만 있는 구형) 도 안전
  let setPoseCalls = 0;
  const legacy = { setPose(name) { setPoseCalls += 1; }, clipNames: () => ['Idle_Loop', 'Roll'], clipDuration: () => 1.467 };
  const a3 = createEssentialAnimController(legacy, ['Idle_Loop', 'Roll'], { cls: 'warrior' });
  a3.update(0, { moving: false });
  a3.trigger('roll');
  check('§5b setPose 폴백 동작', setPoseCalls >= 2, setPoseCalls);
}

/* ── §6 실제 THREE r147 + 실제 GLB 리그 — LoopOnce · clamp 실측 ── */
{
  const rig = loadUALRig(THREE, GLB_ROOT + 'ual_standard.glb');
  const kit = makeKitV91(THREE);
  const lib = { cloneActor: () => buildActorV91(THREE, rig) };
  // 실제 46클립의 이름·길이 그대로, 트랙 하나(DEF-hips 위치)로 가벼운 AnimationClip 구성
  const clips = ualClips.map((c) => new THREE.AnimationClip(c.name, c.duration, [
    new THREE.VectorKeyframeTrack('DEF-hips.position', [0, Math.max(0.01, c.duration)], [0, 0, 0, 0, 0.01, 0]),
  ]));
  const hero = createUALHero(THREE, lib, clips, kit, { cls: 'warrior', showHelm: false });
  check('§6 실제 UAL hero 생성 + playClip/clipDuration 제공', typeof hero.playClip === 'function' && typeof hero.clipDuration === 'function' && hero.clipNames().length === 46);
  check('§6 clipDuration 실측(Death01 2.4s · Roll 1.467s)', Math.abs(hero.clipDuration('Death01') - 2.4) < 0.01 && Math.abs(hero.clipDuration('Roll') - 1.467) < 0.01, [hero.clipDuration('Death01'), hero.clipDuration('Roll')]);

  const anims = createEssentialAnimController(hero, hero.clipNames(), { cls: 'warrior' });
  anims.update(0, { moving: false });
  hero.update(0.05);
  let st = hero.animationState();
  eq(st.clip, 'Idle_Loop', '§6 시작 Idle_Loop');
  eq(st.loop, THREE.LoopRepeat, '§6 Idle_Loop LoopRepeat');
  eq(st.clampWhenFinished, false, '§6 Idle_Loop clamp 없음');

  // Roll → LoopOnce + clamp, timeScale 적용, 끝나면 paused(마지막 자세 고정)
  anims.trigger('roll');
  st = hero.animationState();
  eq(st.clip, 'Roll', '§6 Roll 액션');
  eq(st.loop, THREE.LoopOnce, '§6 Roll LoopOnce(2200)');
  eq(st.clampWhenFinished, true, '§6 Roll clampWhenFinished');
  check('§6 Roll timeScale>1(0.72초 압축)', st.timeScale > 1.5, st.timeScale);
  for (let i = 0; i < 60; i += 1) { anims.update(1 / 60, { moving: true }); hero.update(1 / 60); }
  eq(anims.state(), 'walk', '§6 Roll 1초 후 walk 복귀');
  hero.update(0.2);
  st = hero.animationState();
  eq(st.clip, 'Walk_Loop', '§6 Walk_Loop 로 crossfade 완료');
  eq(st.loop, THREE.LoopRepeat, '§6 Walk_Loop LoopRepeat');

  // Hit_Chest → LoopOnce, clamp 없음, 끝나면 idle
  anims.update(1 / 60, { moving: false });
  hero.update(1 / 60);
  anims.trigger('hit');
  st = hero.animationState();
  eq(st.clip, 'Hit_Chest', '§6 Hit_Chest 액션');
  eq(st.loop, THREE.LoopOnce, '§6 Hit_Chest LoopOnce');
  eq(st.clampWhenFinished, false, '§6 Hit_Chest clamp 없음');
  for (let i = 0; i < 30; i += 1) { anims.update(1 / 60, {}); hero.update(1 / 60); }
  eq(anims.state(), 'idle', '§6 Hit_Chest 후 idle 복귀');
  st = hero.animationState();
  eq(st.clip, 'Idle_Loop', '§6 Hit_Chest 후 Idle_Loop 액션');

  // Interact → LoopOnce, 끝나면 idle
  anims.trigger('interact');
  st = hero.animationState();
  eq(st.clip, 'Interact', '§6 Interact 액션');
  eq(st.loop, THREE.LoopOnce, '§6 Interact LoopOnce');
  for (let i = 0; i < 75; i += 1) { anims.update(1 / 60, {}); hero.update(1 / 60); }
  eq(anims.state(), 'idle', '§6 Interact 후 idle 복귀');

  // Death01 → LoopOnce + clampWhenFinished → 2.4초 뒤 paused · time 이 끝에 고정 · 상태 death 유지 · revive 후 idle
  anims.setDead(true);
  st = hero.animationState();
  eq(st.clip, 'Death01', '§6 Death01 액션');
  eq(st.loop, THREE.LoopOnce, '§6 Death01 LoopOnce');
  eq(st.clampWhenFinished, true, '§6 Death01 clampWhenFinished');
  for (let i = 0; i < 200; i += 1) { anims.update(1 / 60, { dead: true }); hero.update(1 / 60); }
  st = hero.animationState();
  eq(anims.state(), 'death', '§6 Death01 종료 후 상태 death 유지');
  eq(st.clip, 'Death01', '§6 Death01 클립 유지');
  eq(st.paused, true, '§6 Death01 종료 후 paused(clampWhenFinished)');
  check('§6 Death01 시간이 끝(2.4s)에 고정', Math.abs(st.time - 2.4) < 0.05, st.time);
  anims.setDead(false);
  anims.update(1 / 60, { dead: false, moving: false });
  hero.update(0.3);
  st = hero.animationState();
  eq(anims.state(), 'idle', '§6 revive 후 idle');
  eq(st.clip, 'Idle_Loop', '§6 revive 후 Idle_Loop 재생');
  eq(st.paused, false, '§6 revive 후 Idle_Loop 진행');

  // 대화/토치/전투 대기 클립 실재생
  anims.update(1 / 60, { talk: true });
  hero.update(1 / 60);
  eq(hero.animationState().clip, 'Idle_Talking_Loop', '§6 talk → Idle_Talking_Loop');
  anims.update(1 / 60, { talk: false, torch: true });
  hero.update(1 / 60);
  eq(hero.animationState().clip, 'Idle_Torch_Loop', '§6 torch → Idle_Torch_Loop');
  anims.update(1 / 60, { torch: false, combat: true });
  hero.update(1 / 60);
  eq(hero.animationState().clip, 'Sword_Idle', '§6 combatIdle → Sword_Idle');
  anims.update(1 / 60, { combat: false, moving: true, sprint: true });
  hero.update(1 / 60);
  eq(hero.animationState().clip, 'Sprint_Loop', '§6 sprint → Sprint_Loop');

  // 클립이 7종뿐인(다른 모델) hero 로도 실제 crossfade 안전
  const miniClips = clips.filter((c) => ['Idle_Loop', 'Roll'].indexOf(c.name) >= 0);
  const hero2 = createUALHero(THREE, lib, miniClips, kit, { cls: 'warrior', showHelm: false });
  const a2 = createEssentialAnimController(hero2, hero2.clipNames(), { cls: 'warrior' });
  a2.update(0, { moving: false }); hero2.update(0.1);
  eq(a2.trigger('hit'), false, '§6 클립 없는 hero 액션 손쉽게 폴백(hit no-op)');
  a2.trigger('roll'); hero2.update(0.1);
  eq(hero2.animationState().clip, 'Roll', '§6 다른 모델 roll 폴백 클립 재생');
  for (let i = 0; i < 60; i += 1) { a2.update(1 / 60, {}); hero2.update(1 / 60); }
  eq(hero2.animationState().clip, 'Idle_Loop', '§6 roll 후 idle 폴백 복귀');
}

/* ── §7 정적 훅 검증 — dungeon3d.js · ual_pbr_hero_v48.js ── */
{
  const d3 = readFileSync(new URL('../src/dungeon3d.js', import.meta.url), 'utf8');
  const hv = readFileSync(new URL('../src/dungeon/ual_pbr_hero_v48.js', import.meta.url), 'utf8');
  const an = readFileSync(new URL('../src/dungeon/ual_essential_anims_v93.js', import.meta.url), 'utf8');
  check('§7 dungeon3d: ual_essential_anims_v93 모듈 import', /import \* as UalEssentialAnimsV93 from '\.\/dungeon\/ual_essential_anims_v93\.js'/.test(d3));
  check('§7 dungeon3d: createEssentialAnimController 연결', d3.indexOf('UalEssentialAnimsV93.createEssentialAnimController(ual, names') >= 0);
  check('§7 dungeon3d: dodge() → triggerRoll', /dodge\(\)[\s\S]{0,900}heroAnimEvent\('triggerRoll'\)/.test(d3));
  check('§7 dungeon3d: hurtPlayer → triggerHurt', /function hurtPlayer[\s\S]{0,1600}heroAnimEvent\('triggerHurt'\)/.test(d3));
  check('§7 dungeon3d: hp<=0 → triggerDeath', /if \(rt\.hp <= 0\) \{[\s\S]{0,200}heroAnimEvent\('triggerDeath'\)/.test(d3));
  check('§7 dungeon3d: 층 재시작 → revive', /died = false;[\s\S]{0,200}heroAnimEvent\('revive'\)/.test(d3));
  check('§7 dungeon3d: interactNearest → triggerInteract', /interactNearest\(\)[\s\S]{0,700}heroAnimEvent\('triggerInteract'\)/.test(d3));
  check('§7 dungeon3d: talkUi + TALK_FACILITY_IDS', d3.indexOf('let talkUi = false') >= 0 && d3.indexOf('TALK_FACILITY_IDS') >= 0);
  check('§7 dungeon3d: setUiPaused(false) → talkUi 해제', /setUiPaused\(v\) \{ uiPaused = !!v; if \(!uiPaused\) talkUi = false;/.test(d3));
  check('§7 dungeon3d: frozen 중 사망/대화 모션 전진', /if \(died\) \{ try \{ player\.hero\.update\(hr, \{ moving: false, dead: true/.test(d3) && /else if \(uiPaused && !forcedFrozen && cfg\.isVillage && talkUi\)/.test(d3));
  check('§7 dungeon3d: applyPlayerPose ctx(sprint/torch/combat/talk/dead)', /sprint: sprinting, torch: torchLit, combat: combatNear && !moving, talk: talkUi && uiPaused && !!cfg\.isVillage, dead: died/.test(d3));
  check('§7 dungeon3d: roll 분기 중 hero.update 진행', /구르기 0\.3초 동안에도 UAL Roll 클립이 진행[\s\S]{0,220}player\.hero\.update\(dt, \{ moving: false, sprint: false, combat: false \}\)/.test(d3));
  check('§7 dungeon3d: handle 노출 훅(triggerRoll/Hurt/Interact/Death·revive)', ['triggerRoll()', 'triggerHurt()', 'triggerInteract()', 'triggerDeath()', 'revive()'].every((s) => d3.indexOf(s) >= 0));
  check('§7 dungeon3d: 돌진(dash) 스킬 → Sprint_Loop 연결', /kind === 'dash' && anims\.clips && anims\.clips\.sprint\) \{ anims\.trigger\('sprint', \{ dur: 0\.34 \}\)/.test(d3));
  check('§7 dungeon3d: debug().essential 포함(기존 anim/attackOn/attackT/clip 유지)', d3.indexOf('attackOn: d.attackOn, attackT: d.attackT, clip: d.clip') >= 0 && d3.indexOf('essential: { state: d.state') >= 0);
  // 쓰레기 클립을 dungeon3d 본편이 직접 참조하지 않는다
  for (const bad of ['Dance_Loop', 'Swim_Fwd_Loop', 'Swim_Idle_Loop', 'Pistol_', 'Driving_Loop', 'Punch_Jab', 'Jump_Loop', 'Crouch_Idle_Loop', 'Sitting_Idle_Loop']) {
    check('§7 dungeon3d 에 불필요 클립 참조 없음: ' + bad, d3.indexOf(bad) < 0);
  }
  check('§7 ual_pbr_hero_v48: playClip LoopOnce/clampWhenFinished/crossFadeFrom', hv.indexOf('THREE.LoopOnce') >= 0 && hv.indexOf('action.clampWhenFinished = !loop && !!o.clampWhenFinished') >= 0 && hv.indexOf('action.crossFadeFrom(currentAction, fade, false)') >= 0);
  check('§7 ual_pbr_hero_v48: playClip · clipDuration · animationState 노출', hv.indexOf('    playClip,') >= 0 && hv.indexOf('clipDuration(name)') >= 0 && hv.indexOf('animationState()') >= 0);
  check('§7 ual_pbr_hero_v48: 기존 setPose 유지', hv.indexOf('function setPose(clipName, time)') >= 0);
  // 모듈 후보에 제외 클립이 섞여 있지 않다
  for (const p of ['Dance', 'Swim', 'Pistol', 'Driving', 'Punch', 'Jump', 'Crouch', 'Sitting']) {
    check('§7 모듈 후보에 ' + p + ' 없음', an.indexOf("'" + p) < 0);
  }
  eq(ESSENTIAL_SEVEN_IDS.length, 7, '§7 필수 7종 상수');
  eq(BASE_KEEP_IDS.length, 3, '§7 기존 유지 3종 상수');
  check('§7 제외 패턴 8종 이상', EXCLUDED_CLIP_PATTERNS.length >= 8);
}

console.log('UAL essential anims v93 QA: ' + pass + ' pass, ' + fail + ' fail');
if (fail > 0) { console.log('FAILED: ' + fails.join(' | ')); process.exit(1); }
