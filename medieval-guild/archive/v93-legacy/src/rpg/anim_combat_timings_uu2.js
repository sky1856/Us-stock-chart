// UU2 — 4직업·정예·보스 전투 모션 & 히트프레임 타이밍 규격 (순수 데이터/검증, DOM 없음)
// DARK ENGINE ANIMATION/AUDIO 모듈이 그대로 소비할 수 있도록 공격별
// blendDurationSec · hitWindowSec [start, end] · 사운드 큐 · 보행 주기를
// 초(second) 단위 정본으로 제공한다. 판정은 프레임 수가 아니라 시간 기준이다.
// 직업 id는 본편 기준 warrior/ranger/mage/rogue이며 archer/assassin/paladin
// 같은 별칭·향후 직업은 등록 목록에 없어 거부된다.
// 숫자(길이/블렌드/히트 구간/주기)는 테스트 가설이며 실제 클립·렌더·
// 오디오 재생·실기기 성능은 미검증이다.

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'catalog/validation/timing-plan logic only',
  integration: 'not verified: ANIMATION/AUDIO module wiring, real clip lengths',
  device: 'not verified: real iPhone Safari render/audio latency',
});

export const ACTOR_KINDS = Object.freeze(['class', 'elite', 'boss']);
export const CLASS_IDS = Object.freeze(['warrior', 'ranger', 'mage', 'rogue']);
export const ACTOR_IDS = Object.freeze([...CLASS_IDS, 'elite', 'boss']);

export const SOUND_CUE_KINDS = Object.freeze(['windup', 'swing', 'release', 'impact', 'voice']);
export const AUDIO_CHANNELS = Object.freeze(['sfx', 'voice']);

// 타이밍 상한/하한 (테스트 가설). 거대 수치·0/음수·비유한 값은 전부 거부.
export const TIMING_LIMITS = Object.freeze({
  durationSec: Object.freeze({ min: 0.2, max: 3.0 }),
  blendDurationSec: Object.freeze({ min: 0.03, max: 0.35 }),
  hitWidthSec: Object.freeze({ min: 0.03, max: 1.0 }),
  hitStartRatio: Object.freeze({ min: 0.1, max: 0.85 }),
  walkCycleSec: Object.freeze({ min: 0.6, max: 1.4 }),
  runCycleSec: Object.freeze({ min: 0.35, max: 0.9 }),
  strideLengthM: Object.freeze({ min: 0.4, max: 2.2 }),
  volume: Object.freeze({ min: 0.1, max: 1.0 }),
  pitch: Object.freeze({ min: 0.7, max: 1.4 }),
  playbackRate: Object.freeze({ min: 0.5, max: 2.0 }),
  speedMps: Object.freeze({ min: 0, max: 12 }),
  maxSoundCues: 4,
});

// 행위자별 기대 구성: 종류와 공격 id 집합을 고정해 교체/누락을 거부한다.
export const EXPECTED_ACTORS = Object.freeze({
  warrior: Object.freeze({ kind: 'class', attacks: Object.freeze(['warrior_slash_basic', 'warrior_shield_bash', 'warrior_whirlwind']) }),
  ranger: Object.freeze({ kind: 'class', attacks: Object.freeze(['ranger_quick_shot', 'ranger_piercing_shot', 'ranger_arrow_rain']) }),
  mage: Object.freeze({ kind: 'class', attacks: Object.freeze(['mage_arcane_bolt', 'mage_frost_nova', 'mage_meteor']) }),
  rogue: Object.freeze({ kind: 'class', attacks: Object.freeze(['rogue_dagger_strike', 'rogue_shadow_strike', 'rogue_fan_of_knives']) }),
  elite: Object.freeze({ kind: 'elite', attacks: Object.freeze(['elite_cleave', 'elite_charge', 'elite_slam']) }),
  boss: Object.freeze({ kind: 'boss', attacks: Object.freeze(['boss_sweep', 'boss_slam', 'boss_breath', 'boss_roar']) }),
});

const ID_RE = /^[a-z][a-z0-9_]*$/;
const NAME_KO_RE = /^[가-힣][가-힣 ]*$/;

function cue(atSec, cueId, kind, channel = 'sfx', volume = 0.8, pitch = 1.0) {
  return Object.freeze({ atSec, cueId, kind, channel, volume, pitch });
}
function attack(id, nameKo, durationSec, blendDurationSec, hitWindowSec, soundCues) {
  return Object.freeze({
    id, nameKo, durationSec, blendDurationSec,
    hitWindowSec: Object.freeze([...hitWindowSec]),
    soundCues: Object.freeze([...soundCues]),
  });
}
function actor(id, kind, nameKo, locomotion, attacks) {
  return Object.freeze({
    id, kind, nameKo,
    locomotion: Object.freeze({
      ...locomotion,
      footstepOffsets: Object.freeze([...locomotion.footstepOffsets]),
    }),
    attacks: Object.freeze([...attacks]),
  });
}

export const ANIM_COMBAT_TIMINGS = Object.freeze([
  actor('warrior', 'class', '전사',
    { walkCycleSec: 0.92, runCycleSec: 0.58, strideLengthM: 0.78, footstepOffsets: [0, 0.5], footstepCueId: 'footstep_heavy' },
    [
      attack('warrior_slash_basic', '베기', 0.62, 0.08, [0.22, 0.34], [
        cue(0.05, 'warrior_slash_windup', 'windup', 'sfx', 0.5, 0.95),
        cue(0.2, 'warrior_slash_swing', 'swing'),
        cue(0.24, 'warrior_slash_impact', 'impact', 'sfx', 0.9, 0.9),
      ]),
      attack('warrior_shield_bash', '방패 치기', 0.78, 0.1, [0.34, 0.46], [
        cue(0.08, 'warrior_bash_windup', 'windup', 'sfx', 0.55, 0.9),
        cue(0.36, 'warrior_bash_impact', 'impact', 'sfx', 1.0, 0.8),
      ]),
      attack('warrior_whirlwind', '회전 베기', 1.35, 0.14, [0.4, 1.05], [
        cue(0.12, 'warrior_whirl_voice', 'voice', 'voice', 0.7, 0.95),
        cue(0.45, 'warrior_whirl_impact_a', 'impact'),
        cue(0.7, 'warrior_whirl_impact_b', 'impact'),
        cue(0.95, 'warrior_whirl_impact_c', 'impact', 'sfx', 0.9, 0.9),
      ]),
    ]),
  actor('ranger', 'class', '궁수',
    { walkCycleSec: 0.84, runCycleSec: 0.52, strideLengthM: 0.82, footstepOffsets: [0, 0.5], footstepCueId: 'footstep_light' },
    [
      attack('ranger_quick_shot', '빠른 사격', 0.58, 0.07, [0.26, 0.32], [
        cue(0.06, 'ranger_bow_draw', 'windup', 'sfx', 0.45, 1.05),
        cue(0.27, 'ranger_arrow_release', 'release', 'sfx', 0.75, 1.1),
      ]),
      attack('ranger_piercing_shot', '관통 사격', 0.92, 0.11, [0.48, 0.58], [
        cue(0.1, 'ranger_pierce_draw', 'windup', 'sfx', 0.5, 1.0),
        cue(0.5, 'ranger_pierce_release', 'release', 'sfx', 0.85, 1.05),
      ]),
      attack('ranger_arrow_rain', '화살 비', 1.5, 0.16, [0.65, 1.25], [
        cue(0.15, 'ranger_rain_voice', 'voice', 'voice', 0.65, 1.05),
        cue(0.68, 'ranger_rain_release', 'release', 'sfx', 0.8, 1.0),
        cue(0.95, 'ranger_rain_impact', 'impact', 'sfx', 0.7, 1.1),
      ]),
    ]),
  actor('mage', 'class', '마법사',
    { walkCycleSec: 0.96, runCycleSec: 0.62, strideLengthM: 0.72, footstepOffsets: [0, 0.5], footstepCueId: 'footstep_cloth' },
    [
      attack('mage_arcane_bolt', '비전 화살', 0.72, 0.09, [0.38, 0.48], [
        cue(0.08, 'mage_bolt_cast', 'windup', 'sfx', 0.55, 1.15),
        cue(0.4, 'mage_bolt_release', 'release', 'sfx', 0.8, 1.1),
      ]),
      attack('mage_frost_nova', '서리 폭발', 1.05, 0.13, [0.52, 0.78], [
        cue(0.12, 'mage_nova_cast', 'windup', 'sfx', 0.6, 1.05),
        cue(0.55, 'mage_nova_impact', 'impact', 'sfx', 0.95, 0.9),
      ]),
      attack('mage_meteor', '운석 낙하', 1.8, 0.2, [1.05, 1.35], [
        cue(0.2, 'mage_meteor_voice', 'voice', 'voice', 0.75, 0.95),
        cue(0.7, 'mage_meteor_fall', 'windup', 'sfx', 0.65, 0.85),
        cue(1.1, 'mage_meteor_impact', 'impact', 'sfx', 1.0, 0.75),
      ]),
    ]),
  actor('rogue', 'class', '암살자',
    { walkCycleSec: 0.78, runCycleSec: 0.46, strideLengthM: 0.86, footstepOffsets: [0, 0.5], footstepCueId: 'footstep_soft' },
    [
      attack('rogue_dagger_strike', '단검 찌르기', 0.44, 0.05, [0.16, 0.24], [
        cue(0.04, 'rogue_dagger_swing', 'swing', 'sfx', 0.6, 1.2),
        cue(0.18, 'rogue_dagger_impact', 'impact', 'sfx', 0.8, 1.1),
      ]),
      attack('rogue_shadow_strike', '그림자 일격', 0.68, 0.07, [0.3, 0.42], [
        cue(0.06, 'rogue_shadow_windup', 'windup', 'sfx', 0.45, 1.1),
        cue(0.32, 'rogue_shadow_impact', 'impact', 'sfx', 0.9, 1.0),
      ]),
      attack('rogue_fan_of_knives', '칼날 부채', 1.05, 0.11, [0.42, 0.82], [
        cue(0.1, 'rogue_fan_voice', 'voice', 'voice', 0.6, 1.1),
        cue(0.45, 'rogue_fan_release', 'release', 'sfx', 0.8, 1.15),
        cue(0.65, 'rogue_fan_impact', 'impact', 'sfx', 0.75, 1.05),
      ]),
    ]),
  actor('elite', 'elite', '정예',
    { walkCycleSec: 1.02, runCycleSec: 0.66, strideLengthM: 0.95, footstepOffsets: [0, 0.5], footstepCueId: 'footstep_armored' },
    [
      attack('elite_cleave', '정예 베기', 0.95, 0.12, [0.44, 0.6], [
        cue(0.1, 'elite_cleave_windup', 'windup', 'sfx', 0.65, 0.85),
        cue(0.47, 'elite_cleave_impact', 'impact', 'sfx', 0.95, 0.8),
      ]),
      attack('elite_charge', '정예 돌진', 1.15, 0.14, [0.55, 0.85], [
        cue(0.12, 'elite_charge_voice', 'voice', 'voice', 0.8, 0.85),
        cue(0.6, 'elite_charge_impact', 'impact', 'sfx', 1.0, 0.8),
      ]),
      attack('elite_slam', '정예 내려찍기', 1.3, 0.16, [0.68, 0.92], [
        cue(0.15, 'elite_slam_windup', 'windup', 'sfx', 0.7, 0.8),
        cue(0.72, 'elite_slam_impact', 'impact', 'sfx', 1.0, 0.75),
      ]),
    ]),
  actor('boss', 'boss', '보스',
    { walkCycleSec: 1.18, runCycleSec: 0.78, strideLengthM: 1.25, footstepOffsets: [0, 0.5], footstepCueId: 'footstep_massive' },
    [
      attack('boss_sweep', '보스 휩쓸기', 1.25, 0.18, [0.58, 0.88], [
        cue(0.15, 'boss_sweep_windup', 'windup', 'sfx', 0.75, 0.75),
        cue(0.62, 'boss_sweep_impact', 'impact', 'sfx', 1.0, 0.7),
      ]),
      attack('boss_slam', '보스 내려찍기', 1.6, 0.22, [0.92, 1.18], [
        cue(0.2, 'boss_slam_voice', 'voice', 'voice', 0.9, 0.75),
        cue(0.95, 'boss_slam_impact', 'impact', 'sfx', 1.0, 0.7),
      ]),
      attack('boss_breath', '보스 숨결', 2.2, 0.26, [0.95, 1.85], [
        cue(0.25, 'boss_breath_windup', 'windup', 'sfx', 0.8, 0.75),
        cue(1.0, 'boss_breath_release', 'release', 'sfx', 0.95, 0.8),
        cue(1.5, 'boss_breath_impact', 'impact', 'sfx', 0.9, 0.75),
      ]),
      attack('boss_roar', '보스 포효', 1.9, 0.24, [0.8, 1.45], [
        cue(0.3, 'boss_roar_windup', 'windup', 'sfx', 0.7, 0.8),
        cue(0.85, 'boss_roar_voice', 'voice', 'voice', 1.0, 0.7),
        cue(1.1, 'boss_roar_impact', 'impact', 'sfx', 0.85, 0.75),
      ]),
    ]),
]);

const ACTOR_KEYS = Object.freeze(['id', 'kind', 'nameKo', 'locomotion', 'attacks']);
const LOCOMOTION_KEYS = Object.freeze(['walkCycleSec', 'runCycleSec', 'strideLengthM', 'footstepOffsets', 'footstepCueId']);
const ATTACK_KEYS = Object.freeze(['id', 'nameKo', 'durationSec', 'blendDurationSec', 'hitWindowSec', 'soundCues']);
const CUE_KEYS = Object.freeze(['atSec', 'cueId', 'kind', 'channel', 'volume', 'pitch']);

// descriptor 기반 깊은 스냅샷: 던지는 getter/접근자·sparse·순환·클래스 인스턴스를
// 실행 없이 거부한다. 오염 입력은 어떤 형태로도 통과하지 않는다(fail-closed).
function snapshot(value, seen = new Set()) {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return undefined;
  seen.add(value);
  let out;
  if (Array.isArray(value)) {
    out = [];
    for (let i = 0; i < value.length; i++) {
      if (!(i in value)) return undefined; // sparse 거부
      const d = Object.getOwnPropertyDescriptor(value, String(i));
      if (!d || !('value' in d)) return undefined;
      const v = snapshot(d.value, seen);
      if (v === undefined && d.value !== undefined) return undefined;
      out.push(v);
    }
    // 배열에 얹힌 여분 속성 거부
    for (const k of Object.keys(value)) {
      if (!/^(0|[1-9][0-9]*)$/.test(k) || Number(k) >= value.length) return undefined;
    }
  } else {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return undefined;
    out = {};
    for (const k of Object.keys(value)) {
      const d = Object.getOwnPropertyDescriptor(value, k);
      if (!d || !('value' in d)) return undefined;
      const v = snapshot(d.value, seen);
      if (v === undefined && d.value !== undefined) return undefined;
      out[k] = v;
    }
  }
  seen.delete(value);
  return out;
}

function exactKeys(obj, keys, label, errors) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    errors.push(`${label}:not-plain-object`);
    return false;
  }
  for (const k of Object.keys(obj)) if (!keys.includes(k)) errors.push(`${label}:unknown-key:${k}`);
  for (const k of keys) if (!(k in obj)) errors.push(`${label}:missing:${k}`);
  return true;
}

function checkRange(value, limit, label, errors) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    errors.push(`${label}:not-finite-number`);
    return false;
  }
  if (value < limit.min || value > limit.max) {
    errors.push(`${label}:out-of-range`);
    return false;
  }
  return true;
}

function checkNameKo(value, label, errors) {
  if (typeof value !== 'string' || !NAME_KO_RE.test(value) || value !== value.trim()) {
    errors.push(`${label}:bad-korean-name`);
  }
}

export function validateAttack(input) {
  const errors = [];
  const a = snapshot(input);
  if (a === undefined || !exactKeys(a, ATTACK_KEYS, 'attack', errors)) {
    if (a === undefined) errors.push('attack:not-plain-object');
    return { ok: false, errors };
  }
  if (typeof a.id !== 'string' || !ID_RE.test(a.id)) errors.push('attack.id:bad');
  checkNameKo(a.nameKo, 'attack.nameKo', errors);
  const durOk = checkRange(a.durationSec, TIMING_LIMITS.durationSec, 'durationSec', errors);
  const blendOk = checkRange(a.blendDurationSec, TIMING_LIMITS.blendDurationSec, 'blendDurationSec', errors);
  if (durOk && blendOk && a.blendDurationSec >= a.durationSec / 2) {
    errors.push('blendDurationSec:not-less-than-half-duration');
  }

  let hit = null;
  if (!Array.isArray(a.hitWindowSec) || a.hitWindowSec.length !== 2) {
    errors.push('hitWindowSec:not-pair');
  } else {
    const [start, end] = a.hitWindowSec;
    const numsOk = [start, end].every((v) => typeof v === 'number' && Number.isFinite(v));
    if (!numsOk) {
      errors.push('hitWindowSec:not-finite-number');
    } else {
      hit = [start, end];
      if (start < 0) errors.push('hitWindowSec:start-negative');
      if (start >= end) errors.push('hitWindowSec:start-not-before-end');
      checkRange(end - start, TIMING_LIMITS.hitWidthSec, 'hitWindowSec.width', errors);
      if (durOk) {
        if (end > a.durationSec) errors.push('hitWindowSec:end-after-duration');
        checkRange(start / a.durationSec, TIMING_LIMITS.hitStartRatio, 'hitWindowSec.start-ratio', errors);
      }
    }
  }

  if (!Array.isArray(a.soundCues) || a.soundCues.length === 0) {
    errors.push('soundCues:empty');
  } else {
    if (a.soundCues.length > TIMING_LIMITS.maxSoundCues) errors.push('soundCues:too-many');
    const cueIds = new Set();
    let prevAt = -Infinity;
    let hasHitCue = false;
    a.soundCues.forEach((c, i) => {
      const label = `soundCues[${i}]`;
      if (!exactKeys(c, CUE_KEYS, label, errors)) return;
      if (typeof c.cueId !== 'string' || !ID_RE.test(c.cueId)) errors.push(`${label}.cueId:bad`);
      else if (cueIds.has(c.cueId)) errors.push(`${label}.cueId:duplicate`);
      else cueIds.add(c.cueId);
      if (!SOUND_CUE_KINDS.includes(c.kind)) errors.push(`${label}.kind:unregistered`);
      if (!AUDIO_CHANNELS.includes(c.channel)) errors.push(`${label}.channel:unregistered`);
      if (c.kind === 'voice' && c.channel !== 'voice') errors.push(`${label}:voice-kind-needs-voice-channel`);
      if (c.channel === 'voice' && c.kind !== 'voice') errors.push(`${label}:voice-channel-needs-voice-kind`);
      checkRange(c.volume, TIMING_LIMITS.volume, `${label}.volume`, errors);
      checkRange(c.pitch, TIMING_LIMITS.pitch, `${label}.pitch`, errors);
      if (typeof c.atSec !== 'number' || !Number.isFinite(c.atSec)) {
        errors.push(`${label}.atSec:not-finite-number`);
        return;
      }
      if (c.atSec < 0 || (durOk && c.atSec > a.durationSec)) errors.push(`${label}.atSec:out-of-clip`);
      if (c.atSec <= prevAt) errors.push(`${label}.atSec:not-strictly-increasing`);
      prevAt = c.atSec;
      if (hit && (c.kind === 'impact' || c.kind === 'release')
          && c.atSec >= hit[0] && c.atSec <= hit[1]) hasHitCue = true;
    });
    // 히트 구간 안에 타격/발사 사운드가 반드시 있어야 AUDIO와 판정이 어긋나지 않는다.
    if (hit && !hasHitCue) errors.push('soundCues:no-impact-or-release-inside-hit-window');
  }
  return { ok: errors.length === 0, errors };
}

export function validateLocomotion(input) {
  const errors = [];
  const l = snapshot(input);
  if (l === undefined || !exactKeys(l, LOCOMOTION_KEYS, 'locomotion', errors)) {
    if (l === undefined) errors.push('locomotion:not-plain-object');
    return { ok: false, errors };
  }
  const walkOk = checkRange(l.walkCycleSec, TIMING_LIMITS.walkCycleSec, 'walkCycleSec', errors);
  const runOk = checkRange(l.runCycleSec, TIMING_LIMITS.runCycleSec, 'runCycleSec', errors);
  if (walkOk && runOk && l.runCycleSec >= l.walkCycleSec) {
    errors.push('runCycleSec:not-faster-than-walk');
  }
  checkRange(l.strideLengthM, TIMING_LIMITS.strideLengthM, 'strideLengthM', errors);
  if (!Array.isArray(l.footstepOffsets) || l.footstepOffsets.length !== 2) {
    errors.push('footstepOffsets:not-pair');
  } else {
    const [o1, o2] = l.footstepOffsets;
    const numsOk = [o1, o2].every((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1);
    if (!numsOk) errors.push('footstepOffsets:out-of-unit-range');
    else if (!(o1 < o2) || o2 - o1 < 0.4 || o2 - o1 > 0.6) {
      errors.push('footstepOffsets:not-alternating-half-cycle');
    }
  }
  if (typeof l.footstepCueId !== 'string' || !ID_RE.test(l.footstepCueId)) {
    errors.push('footstepCueId:bad');
  }
  return { ok: errors.length === 0, errors };
}

export function validateActor(input) {
  const errors = [];
  const a = snapshot(input);
  if (a === undefined || !exactKeys(a, ACTOR_KEYS, 'actor', errors)) {
    if (a === undefined) errors.push('actor:not-plain-object');
    return { ok: false, errors };
  }
  const registered = typeof a.id === 'string'
    && Object.prototype.hasOwnProperty.call(EXPECTED_ACTORS, a.id);
  if (!registered) {
    errors.push('actor.id:unregistered');
  } else {
    const expected = EXPECTED_ACTORS[a.id];
    if (a.kind !== expected.kind) errors.push('actor.kind:mismatch');
    if (!Array.isArray(a.attacks)) {
      errors.push('attacks:not-array');
    } else {
      const ids = a.attacks.map((x) => (x && typeof x === 'object' ? x.id : null));
      const sameSet = ids.length === expected.attacks.length
        && expected.attacks.every((id) => ids.includes(id))
        && new Set(ids).size === ids.length;
      if (!sameSet) errors.push('attacks:composition-mismatch');
    }
  }
  if (!ACTOR_KINDS.includes(a.kind)) errors.push('actor.kind:unregistered');
  checkNameKo(a.nameKo, 'actor.nameKo', errors);
  validateLocomotion(a.locomotion).errors.forEach((e) => errors.push(e));
  if (Array.isArray(a.attacks)) {
    a.attacks.forEach((atk, i) => {
      validateAttack(atk).errors.forEach((e) => errors.push(`attacks[${i}].${e}`));
      if (registered && atk && typeof atk.id === 'string'
          && !atk.id.startsWith(`${a.id}_`)) {
        errors.push(`attacks[${i}].id:actor-prefix-mismatch`);
      }
    });
  }
  return { ok: errors.length === 0, errors };
}

export function validateCatalog(input = ANIM_COMBAT_TIMINGS) {
  const errors = [];
  const catalog = snapshot(input);
  if (catalog === undefined || !Array.isArray(catalog)) {
    return { ok: false, errors: ['catalog:not-array'] };
  }
  if (catalog.length === 0) errors.push('catalog:empty');
  const actorIds = new Set();
  const attackIds = new Set();
  const cueIds = new Set();
  let attackCount = 0;
  catalog.forEach((a, i) => {
    validateActor(a).errors.forEach((e) => errors.push(`[${i}]${e}`));
    if (!a || typeof a !== 'object') return;
    if (typeof a.id === 'string') {
      if (actorIds.has(a.id)) errors.push(`catalog:duplicate-actor:${a.id}`);
      actorIds.add(a.id);
    }
    if (Array.isArray(a.attacks)) {
      a.attacks.forEach((atk) => {
        attackCount++;
        if (atk && typeof atk.id === 'string') {
          if (attackIds.has(atk.id)) errors.push(`catalog:duplicate-attack:${atk.id}`);
          attackIds.add(atk.id);
        }
        if (atk && Array.isArray(atk.soundCues)) {
          atk.soundCues.forEach((c) => {
            if (c && typeof c.cueId === 'string') {
              if (cueIds.has(c.cueId)) errors.push(`catalog:duplicate-cue:${c.cueId}`);
              cueIds.add(c.cueId);
            }
          });
        }
      });
    }
  });
  for (const id of ACTOR_IDS) {
    if (!actorIds.has(id)) errors.push(`catalog:missing-actor:${id}`);
  }
  if (actorIds.size !== ACTOR_IDS.length) errors.push('catalog:actor-count-mismatch');
  return { ok: errors.length === 0, errors, actorCount: actorIds.size, attackCount };
}

export function getActor(actorId) {
  if (typeof actorId !== 'string') return null;
  return ANIM_COMBAT_TIMINGS.find((a) => a.id === actorId) || null;
}

export function listActors(kind) {
  if (kind === undefined) return [...ANIM_COMBAT_TIMINGS];
  if (!ACTOR_KINDS.includes(kind)) return null;
  return ANIM_COMBAT_TIMINGS.filter((a) => a.kind === kind);
}

export function getAttack(actorId, attackId) {
  const a = getActor(actorId);
  if (!a || typeof attackId !== 'string') return null;
  return a.attacks.find((x) => x.id === attackId) || null;
}

function checkPlaybackRate(rate) {
  return typeof rate === 'number' && Number.isFinite(rate)
    && rate >= TIMING_LIMITS.playbackRate.min && rate <= TIMING_LIMITS.playbackRate.max;
}

// ANIMATION/AUDIO 소비용 계획: 재생 속도를 적용한 초 단위 타이밍.
// 히트 판정 구간은 [start, end) 반개구간으로 정의한다(끝 시각은 회복 단계).
export function planAttack(actorId, attackId, playbackRate = 1) {
  const a = getActor(actorId);
  if (!a) return { ok: false, errors: ['actorId:unregistered'] };
  const atk = getAttack(actorId, attackId);
  if (!atk) return { ok: false, errors: ['attackId:unregistered-for-actor'] };
  if (!checkPlaybackRate(playbackRate)) return { ok: false, errors: ['playbackRate:out-of-range'] };
  const scale = (sec) => sec / playbackRate;
  return {
    ok: true,
    actorId: a.id,
    attackId: atk.id,
    playbackRate,
    durationSec: scale(atk.durationSec),
    blendDurationSec: scale(atk.blendDurationSec),
    hitWindowSec: [scale(atk.hitWindowSec[0]), scale(atk.hitWindowSec[1])],
    hitWindowNormalized: [
      atk.hitWindowSec[0] / atk.durationSec,
      atk.hitWindowSec[1] / atk.durationSec,
    ],
    soundCues: atk.soundCues.map((c) => ({ ...c, atSec: scale(c.atSec) })),
    judgmentBasis: 'seconds-not-frames',
  };
}

// 경과 시간 기준 단계 판정. FPS와 무관하게 같은 경과 시간이면 같은 결과다.
export function sampleAttackPhase(actorId, attackId, elapsedSec, playbackRate = 1) {
  const plan = planAttack(actorId, attackId, playbackRate);
  if (!plan.ok) return plan;
  if (typeof elapsedSec !== 'number' || !Number.isFinite(elapsedSec) || elapsedSec < 0) {
    return { ok: false, errors: ['elapsedSec:bad'] };
  }
  const [hitStart, hitEnd] = plan.hitWindowSec;
  let phase;
  if (elapsedSec < hitStart) phase = 'windup';
  else if (elapsedSec < hitEnd) phase = 'active';
  else if (elapsedSec < plan.durationSec) phase = 'recovery';
  else phase = 'done';
  return { ok: true, phase, isHitActive: phase === 'active', plan };
}

// 속도 기준 보행/달리기 주기 계획. 정지(0)는 idle로 분리한다.
export function planLocomotion(actorId, speedMps) {
  const a = getActor(actorId);
  if (!a) return { ok: false, errors: ['actorId:unregistered'] };
  if (typeof speedMps !== 'number' || !Number.isFinite(speedMps)
      || speedMps < TIMING_LIMITS.speedMps.min || speedMps > TIMING_LIMITS.speedMps.max) {
    return { ok: false, errors: ['speedMps:out-of-range'] };
  }
  const loco = a.locomotion;
  if (speedMps === 0) {
    return { ok: true, actorId: a.id, mode: 'idle', cycleSec: null, footstepOffsets: [...loco.footstepOffsets], footstepCueId: loco.footstepCueId };
  }
  // 한 주기(양발)에 strideLengthM*2 이동을 가정한 케이던스, 등록 주기 범위로 클램프.
  const rawCycle = (loco.strideLengthM * 2) / speedMps;
  const mode = rawCycle >= (loco.walkCycleSec + loco.runCycleSec) / 2 ? 'walk' : 'run';
  const cycleSec = Math.min(loco.walkCycleSec, Math.max(loco.runCycleSec, rawCycle));
  return {
    ok: true,
    actorId: a.id,
    mode,
    cycleSec,
    footstepOffsets: [...loco.footstepOffsets],
    footstepTimesSec: loco.footstepOffsets.map((o) => o * cycleSec),
    footstepCueId: loco.footstepCueId,
  };
}
