// ual_essential_anims_v93.js — 《다크 솔트》 UAL 7등신 필수 모션 7종 연결 (v93)
// 'use strict';
//
// 이미 assets/models/cc0/ual_standard.glb(46클립)에 들어 있는 리깅 클립 중 실제 플레이에서 체감되는 7종만 골라 연결한다.
//   1) roll      Roll               회피 구르기(dodge) 실행 순간 — 1회성(LoopOnce + clamp)
//   2) sprint    Sprint_Loop        돌진(dash) 등 빠른 이동 상태 — 반복
//   3) hit       Hit_Chest          피격 순간 — 1회성
//   4) death     Death01            체력 0 / 사망 — 1회성 + 쓰러진 자세 유지(clampWhenFinished)
//   5) talk      Idle_Talking_Loop  마을 NPC·동료 대화 창 열림 시 대기 — 반복
//   6) torch     Idle_Torch_Loop    어두운 던전(등불) 대기 — 반복
//   7) interact  Interact           상자·대장간·성소·시설 상호작용 순간 — 1회성
//   + combatIdle Sword_Idle         전투 중 대기(적이 가까울 때) 한정 — 반복(선택)
// 기존 3종(Idle_Loop · Walk_Loop · Sword_Attack/Spell_Simple_Shoot)은 그대로 유지한다.
//
// · Dance · Swim · Pistol · Driving · Punch · Jump · Crouch · Sitting 등 불필요 클립은 후보에서도 빼고
//   키워드 부분 일치(fallback)에서도 절대 고르지 않는다(isExcludedClip).
// · 클립이 없는 다른 모델(knight.glb · skeleton_warrior.glb 등)은 상태별 차선 후보 → null 로 안전하게 떨어지고,
//   호출부(dungeon3d)는 반환된 클립이 null 이면 기존 동작(또는 이전 클립 유지)으로 자연스럽게 폴백한다.
// · THREE 비의존 순수 모듈 — Node 단위 테스트(qa/test_ual_essential_anims_v93.mjs)에서 직접 돈다.
//   실제 재생은 ual_pbr_hero_v48.js 의 hero.playClip(name, { loop, clampWhenFinished, fade, timeScale }) 가 맡는다.

export const UAL_ESSENTIAL_ANIMS_V93_VERSION = 'v93.1';

/** 이번 연결에서 다루는 상태 순서(문서·테스트용). */
export const ESSENTIAL_STATE_IDS = Object.freeze([
  'idle', 'walk', 'attack', 'combatIdle', 'torch', 'talk', 'sprint', 'roll', 'hit', 'interact', 'death',
]);

/** 필수 7종(계획서 명시) + 기존 유지 3종 + 전투 대기(선택). */
export const ESSENTIAL_SEVEN_IDS = Object.freeze(['roll', 'sprint', 'hit', 'death', 'talk', 'torch', 'interact']);
export const BASE_KEEP_IDS = Object.freeze(['idle', 'walk', 'attack']);

/** 불필요 클립 제외 패턴 — 후보·키워드 fallback 어느 경로에서도 선택하지 않는다. */
export const EXCLUDED_CLIP_PATTERNS = Object.freeze([
  'dance', 'swim', 'pistol', 'driving', 'punch', 'jump', 'crouch', 'sitting', 'sit_', 'sitfloor',
  'lie_', 'lying', 'spawn_', 'tpose', 't-pose', 'cheer', 'block', 'push', 'sleep', 'awaken',
  'inactive', 'a_tpose',
]);

export function isExcludedClip(name) {
  if (!name) return true;
  const s = String(name).toLowerCase();
  for (const p of EXCLUDED_CLIP_PATTERNS) if (s.indexOf(p) >= 0) return true;
  return false;
}

/** 한 상태의 후보·재생 규칙. candidates 는 우선순위 순. */
export function essentialClipSpec(state, cls) {
  switch (state) {
    case 'idle':
      return { candidates: ['Idle_Loop', 'Idle', 'Idle_Combat', 'Sword_Idle', 'Unarmed_Idle'], keywords: ['idle', 'stand'], loop: true, fade: 0.18 };
    case 'walk':
      return { candidates: ['Walk_Loop', 'Jog_Fwd_Loop', 'Walking_A', 'Run_Loop', 'Running_A'], keywords: ['walk'], loop: true, fade: 0.15 };
    case 'attack':
      // 기존 createUalHeroHandle 의 직업별 공격 클립 우선순위를 그대로 확장한다.
      if (cls === 'mage') return { candidates: ['Spell_Simple_Shoot', 'Spellcast_Shoot', 'Sword_Attack', '1H_Melee_Attack_Chop'], keywords: ['shoot', 'spell', 'attack'], loop: true, fade: 0.06 };
      if (cls === 'archer') return { candidates: ['Sword_Attack', '1H_Ranged_Shoot', 'Jog_Fwd_Loop', 'Running_A'], keywords: ['shoot', 'attack'], loop: true, fade: 0.06 };
      return { candidates: ['Sword_Attack', '1H_Melee_Attack_Chop'], keywords: ['attack', 'slash', 'melee'], loop: true, fade: 0.06 };
    case 'combatIdle':
      return { candidates: ['Sword_Idle', 'Idle_Combat', 'Idle_Loop', 'Idle', '2H_Melee_Idle'], keywords: ['sword', 'combat'], loop: true, fade: 0.18 };
    case 'torch':
      return { candidates: ['Idle_Torch_Loop', 'Idle_Loop', 'Idle'], keywords: ['torch', 'lantern', 'lamp'], loop: true, fade: 0.22 };
    case 'talk':
      return { candidates: ['Idle_Talking_Loop', 'Idle_Loop', 'Idle'], keywords: ['talk', 'chat', 'speak'], loop: true, fade: 0.20 };
    case 'sprint':
      return { candidates: ['Sprint_Loop', 'Jog_Fwd_Loop', 'Run_Loop', 'Running_A', 'Running_B', 'Running_C'], keywords: ['sprint', 'run', 'jog'], loop: true, fade: 0.12 };
    case 'roll':
      return { candidates: ['Roll', 'Roll_RM', 'Dodge_Forward', 'Dodge_Backward', 'Dodge_Left', 'Dodge_Right'], keywords: ['roll', 'dodge'], loop: false, clampWhenFinished: true, playSec: 0.72, fade: 0.06, priority: 4 };
    case 'hit':
      return { candidates: ['Hit_Chest', 'Hit_Head', 'Hit_A', 'Hit_B'], keywords: ['hit', 'hurt'], loop: false, clampWhenFinished: false, playSec: 0.34, fade: 0.05, priority: 3 };
    case 'interact':
      return { candidates: ['Interact', 'PickUp_Table', 'PickUp', 'Use_Item'], keywords: ['interact', 'pickup'], loop: false, clampWhenFinished: false, playSec: 1.1, fade: 0.12, priority: 2 };
    case 'death':
      return { candidates: ['Death01', 'Death_A', 'Death_B', 'Death_C_Skeletons'], keywords: ['death', 'die'], loop: false, clampWhenFinished: true, fade: 0.10, priority: 9 };
    default:
      return null;
  }
}

function normalizeNames(names) {
  const out = [];
  for (const n of (Array.isArray(names) ? names : [])) {
    const s = typeof n === 'string' ? n : (n && n.name);
    if (s) out.push(String(s));
  }
  return out;
}

/**
 * 클립 이름 목록에서 상태별 클립을 고른다(후보 우선순위 → 키워드 부분 일치 fallback, 제외 클립은 항상 무시).
 * @returns {{[state:string]: string|null}}
 */
export function resolveEssentialClips(names, opts) {
  const list = normalizeNames(names);
  const lower = list.map((s) => s.toLowerCase());
  const cls = opts && opts.cls;
  const res = {};
  for (const state of ESSENTIAL_STATE_IDS) {
    const spec = essentialClipSpec(state, cls);
    let picked = null;
    for (const c of spec.candidates) {
      if (!isExcludedClip(c) && list.indexOf(c) >= 0) { picked = c; break; }
    }
    if (!picked && spec.keywords) {
      for (const kw of spec.keywords) {
        let hit = -1;
        for (let i = 0; i < lower.length; i += 1) {
          if (lower[i].indexOf(kw) >= 0 && !isExcludedClip(list[i])) { hit = i; break; }
        }
        if (hit >= 0) { picked = list[hit]; break; }
      }
    }
    res[state] = picked;
  }
  return res;
}

/** 반복 상태가 클립을 못 찾았을 때 빌려 쓸 수 있는 상태 사슬(앞이 우선). */
const BASE_FALLBACK_CHAIN = Object.freeze({
  idle: ['idle'],
  walk: ['walk', 'idle'],
  combatIdle: ['combatIdle', 'idle'],
  torch: ['torch', 'idle'],
  talk: ['talk', 'idle'],
  sprint: ['sprint', 'walk', 'idle'],
  attack: ['attack', 'idle'],
});

const ONE_SHOT_PRIORITY = Object.freeze({ attack: 1, sprint: 1, interact: 2, hit: 3, roll: 4 });

/**
 * UAL 영웅용 필수 모션 컨트롤러.
 *  · ual: createUALHero(...) 가 돌려주는 hero 객체(playClip / clipDuration / clipNames 사용, 없으면 setPose 폴백)
 *  · names: 클립 이름 목록(지정 안 하면 ual.clipNames())
 *  · opts: { cls, fade }
 *
 * 사용:
 *   const anims = createEssentialAnimController(ual, names, { cls });
 *   anims.trigger('roll');              // 회피
 *   anims.trigger('hit');               // 피격
 *   anims.trigger('interact');          // 상호작용
 *   anims.triggerAttack(0.58);          // 기존 triggerAttack 호환
 *   anims.update(dt, { moving, sprint, talk, torch, combat, dead });
 */
export function createEssentialAnimController(ual, names, opts) {
  const o = opts || {};
  const cls = o.cls;
  const defaultFade = Number.isFinite(+o.fade) ? Math.max(0, +o.fade) : 0.15;
  const list = normalizeNames(names && names.length ? names : (ual && typeof ual.clipNames === 'function' ? ual.clipNames() : []));
  const clips = resolveEssentialClips(list, { cls });

  let dead = false;
  let oneShot = null;       // { state, remaining, total, hold }
  let current = null;       // 현재 상태 id
  let currentClip = null;   // 실제 재생 중인 클립 이름
  let currentKey = '';      // clip|loop|timeScale 시그니처(같은 반복 클립 재시작 방지)
  let lastCtx = { moving: false, sprint: false, talk: false, torch: false, combat: false, dead: false };

  function clipDuration(name) {
    if (!name) return 0;
    try {
      const d = (ual && typeof ual.clipDuration === 'function') ? +ual.clipDuration(name) : 0;
      return Number.isFinite(d) && d > 0 ? d : 0;
    } catch (e) { return 0; }
  }

  function startClip(clipName, playOpts) {
    if (!clipName) return false;
    const key = clipName + '|' + (playOpts.loop ? 'L' : 'O') + '|' + (playOpts.timeScale || 1);
    if (playOpts.loop && currentKey === key) return true; // 같은 반복 클립이면 끊지 않는다
    let ok = false;
    try {
      if (ual && typeof ual.playClip === 'function') { ual.playClip(clipName, playOpts); ok = true; }
      else if (ual && typeof ual.setPose === 'function') { ual.setPose(clipName, 0); ok = true; }
    } catch (e) { ok = false; }
    if (!ok) return false;
    currentKey = key; currentClip = clipName;
    return true;
  }

  function baseStateFor(ctx) {
    if (ctx.talk && !ctx.moving) return 'talk';
    if (ctx.moving) return ctx.sprint ? 'sprint' : 'walk';
    if (ctx.sprint) return 'sprint';   // 돌진(dash) 중 — 이동 입력 없이도 질주 상태
    if (ctx.combat) return 'combatIdle';
    if (ctx.torch) return 'torch';
    return 'idle';
  }

  function applyBase(state) {
    const chain = BASE_FALLBACK_CHAIN[state] || [state, 'idle'];
    for (const s of chain) {
      const name = clips[s];
      if (!name) continue;
      const spec = essentialClipSpec(s, cls) || {};
      const loop = spec.loop !== false;
      startClip(name, { loop, fade: spec.fade != null ? spec.fade : defaultFade, clampWhenFinished: false, timeScale: 1 });
      current = state;
      return state;
    }
    current = state; // 재생할 클립이 없어도 상태는 기록(다른 모델 폴백)
    return state;
  }

  function playDeath() {
    current = 'death';
    const name = clips.death;
    if (!name) { currentClip = null; currentKey = ''; return false; }
    startClip(name, { loop: false, clampWhenFinished: true, fade: 0.10, timeScale: 1, restart: true });
    return true;
  }

  function setDead(v) {
    const want = !!v;
    lastCtx.dead = want;
    if (want === dead) return dead;
    dead = want;
    if (dead) { oneShot = null; playDeath(); }
    else { current = null; currentKey = ''; currentClip = null; oneShot = null; }
    return dead;
  }

  function trigger(state, params) {
    if (dead) return false;
    if (state === 'death') { setDead(true); return true; }
    const spec = essentialClipSpec(state, cls);
    const prio = ONE_SHOT_PRIORITY[state];
    if (!spec || prio == null) return false;
    if (oneShot && (ONE_SHOT_PRIORITY[oneShot.state] || 0) > prio) return false; // 우선순위 높은 1회성 모션 유지
    let name = clips[state];
    if (state === 'attack' && !name) name = clips.idle; // 기존 clipAtk || clipIdle 폴백과 동일
    if (state === 'sprint' && !name) name = clips.walk || clips.idle;
    if (!name) return false;                              // 클립이 없으면 기존 상태 유지(안전 폴백)

    if (state === 'attack') {
      // 기존 triggerAttack 계약: dur 초 동안 공격 클립을 반복 재생하고 이동/대기로 복귀.
      const dur = Math.max(0.18, Math.min(1.2, +(params && params.dur) || 0.58));
      startClip(name, { loop: true, fade: spec.fade, clampWhenFinished: false, timeScale: 1, restart: true });
      oneShot = { state: 'attack', remaining: dur, total: dur, hold: false };
      current = 'attack';
      return true;
    }
    if (state === 'sprint') {
      // 돌진(dash) 스킬 등 빠른 이동 — Sprint_Loop 을 dur 초 반복 재생 후 복귀.
      const dur = Math.max(0.2, Math.min(1.0, +(params && params.dur) || 0.34));
      startClip(name, { loop: true, fade: spec.fade, clampWhenFinished: false, timeScale: 1, restart: true });
      oneShot = { state: 'sprint', remaining: dur, total: dur, hold: false };
      current = 'sprint';
      return true;
    }

    const cd = clipDuration(name);
    const playSec = spec.playSec || (cd > 0 ? cd : 0.4);
    const timeScale = cd > 0 ? Math.max(0.25, Math.min(4, cd / playSec)) : 1;
    startClip(name, { loop: false, clampWhenFinished: !!spec.clampWhenFinished, fade: spec.fade != null ? spec.fade : defaultFade, timeScale, restart: true });
    oneShot = { state, remaining: playSec, total: playSec, hold: !!spec.clampWhenFinished };
    current = state;
    return true;
  }

  function triggerAttack(dur) {
    return trigger('attack', { dur });
  }

  /**
   * 매 프레임 호출. ctx 는 누적 병합된다(부분 전달 가능).
   * @returns {string} 현재 상태 id
   */
  function update(dt, ctx) {
    if (ctx) {
      for (const k of ['moving', 'sprint', 'talk', 'torch', 'combat', 'dead']) {
        if (ctx[k] !== undefined) lastCtx[k] = !!ctx[k];
      }
    }
    dt = Math.max(0, Math.min(0.1, +dt || 0));
    if (lastCtx.dead !== dead) setDead(lastCtx.dead);
    if (dead) return 'death';

    if (oneShot) {
      oneShot.remaining -= dt;
      if (oneShot.remaining <= 0) oneShot = null;
    }
    if (oneShot) { current = oneShot.state; return current; }
    return applyBase(baseStateFor(lastCtx));
  }

  function debug() {
    const one = oneShot ? { state: oneShot.state, remaining: +Math.max(0, oneShot.remaining).toFixed(3), total: oneShot.total } : null;
    const atk = one && one.state === 'attack' ? one : null;
    const availability = {};
    for (const s of ESSENTIAL_STATE_IDS) availability[s] = !!clips[s];
    return {
      version: UAL_ESSENTIAL_ANIMS_V93_VERSION,
      state: current, clip: currentClip, oneShot: one,
      attackOn: !!atk, attackT: atk ? +clamp01(1 - atk.remaining / (atk.total || 1)).toFixed(3) : 0,
      dead, clips: Object.assign({}, clips), availability,
      missing: ESSENTIAL_SEVEN_IDS.filter((s) => !clips[s]),
      excluded: list.filter((n) => isExcludedClip(n)).length,
    };
  }

  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }

  return {
    version: UAL_ESSENTIAL_ANIMS_V93_VERSION,
    clips,
    state() { return current || 'idle'; },
    clip() { return currentClip; },
    isDead() { return dead; },
    oneShot() { return oneShot ? { state: oneShot.state, remaining: oneShot.remaining, total: oneShot.total } : null; },
    trigger, triggerAttack, setDead, update, debug,
  };
}

export default {
  UAL_ESSENTIAL_ANIMS_V93_VERSION, ESSENTIAL_STATE_IDS, ESSENTIAL_SEVEN_IDS, BASE_KEEP_IDS,
  EXCLUDED_CLIP_PATTERNS, isExcludedClip, essentialClipSpec, resolveEssentialClips, createEssentialAnimController,
};
