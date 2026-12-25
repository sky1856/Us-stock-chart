// EEE9: UAL 46개 클립과 3직업(전사·궁수·마법사) 상태기계 매핑 테이블.
// 순수 ES module. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실렌더 미검증.
// 궁수 정본 ID는 ranger이며 archer 별칭은 받지 않는다. 도적(rogue)은 이 팩 범위 밖이다.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'main-game-integration-unverified',
  device: 'real-device-unverified',
});

export const JOBS = Object.freeze(['warrior', 'ranger', 'mage']);
export const STATES = Object.freeze(['idle', 'move', 'attack', 'hit', 'death', 'cutscene']);

export const STATE_PRIORITY = Object.freeze({
  idle: 10, move: 20, cutscene: 30, attack: 50, hit: 70, death: 100,
});

// 상태 전이 허용표. death는 종료 상태이며, attack/hit에서는 cutscene으로 바로 못 간다.
export const TRANSITIONS = Object.freeze({
  idle: Object.freeze(['idle', 'move', 'attack', 'hit', 'death', 'cutscene']),
  move: Object.freeze(['idle', 'move', 'attack', 'hit', 'death', 'cutscene']),
  attack: Object.freeze(['idle', 'move', 'attack', 'hit', 'death']),
  hit: Object.freeze(['idle', 'move', 'hit', 'death']),
  death: Object.freeze(['death']),
  cutscene: Object.freeze(['idle', 'cutscene', 'death']),
});

const ALL = Object.freeze(['warrior', 'ranger', 'mage']);
const clip = (id, nameKo, state, jobs, loop, durationMs, blendMs, rootMotion, interruptible) =>
  Object.freeze({ id, nameKo, state, jobs, loop, durationMs, blendMs, rootMotion, interruptible });

export const CLIPS = Object.freeze([
  // 공통 대기 3
  clip('idle_breath', '숨 고르기 대기', 'idle', ALL, true, 2400, 200, false, true),
  clip('idle_look_around', '주위 둘러보기', 'idle', ALL, false, 3000, 250, false, true),
  clip('idle_weapon_ready', '무기 경계 대기', 'idle', ALL, true, 1800, 150, false, true),
  // 공통 이동 9
  clip('walk', '걷기', 'move', ALL, true, 900, 180, true, true),
  clip('run', '달리기', 'move', ALL, true, 650, 150, true, true),
  clip('sprint', '전력 질주', 'move', ALL, true, 520, 120, true, true),
  clip('strafe_left', '왼쪽 측면 이동', 'move', ALL, true, 700, 140, true, true),
  clip('strafe_right', '오른쪽 측면 이동', 'move', ALL, true, 700, 140, true, true),
  clip('backpedal', '뒷걸음질', 'move', ALL, true, 800, 160, true, true),
  clip('turn_in_place', '제자리 회전', 'move', ALL, false, 450, 120, false, true),
  clip('jump_start', '점프 시작', 'move', ALL, false, 380, 80, true, false),
  clip('land', '착지', 'move', ALL, false, 420, 90, false, true),
  // 공통 피격 6
  clip('hit_light', '가벼운 피격', 'hit', ALL, false, 350, 60, false, true),
  clip('hit_heavy', '무거운 피격', 'hit', ALL, false, 650, 70, true, false),
  clip('knockback', '밀려남', 'hit', ALL, false, 800, 80, true, false),
  clip('stun', '기절 비틀거림', 'hit', ALL, false, 1600, 100, false, false),
  clip('block_guard', '막기 경직', 'hit', ALL, false, 400, 60, false, true),
  clip('fall_down', '쓰러짐', 'hit', ALL, false, 900, 90, true, false),
  // 공통 사망 3
  clip('death_fall', '앞으로 쓰러져 사망', 'death', ALL, false, 1400, 100, true, false),
  clip('death_kneel', '무릎 꿇고 사망', 'death', ALL, false, 1800, 120, false, false),
  clip('death_dissolve', '빛으로 흩어져 사망', 'death', ALL, false, 2000, 150, false, false),
  // 공통 컷신 7
  clip('cutscene_greet', '인사하기', 'cutscene', ALL, false, 1600, 250, false, false),
  clip('cutscene_bow', '고개 숙여 예의', 'cutscene', ALL, false, 1800, 250, false, false),
  clip('cutscene_kneel_pray', '무릎 꿇고 기도', 'cutscene', ALL, false, 3200, 300, false, false),
  clip('cutscene_raise_weapon', '무기 치켜들기', 'cutscene', ALL, false, 2000, 250, false, false),
  clip('cutscene_look_sky', '하늘 올려다보기', 'cutscene', ALL, false, 2600, 300, false, false),
  clip('cutscene_wave', '손 흔들기', 'cutscene', ALL, false, 1500, 200, false, false),
  clip('cutscene_victory', '승리 환호', 'cutscene', ALL, false, 2400, 250, false, false),
  // 전사 공격 6
  clip('warrior_slash_1', '전사 베기 일격', 'attack', Object.freeze(['warrior']), false, 550, 80, true, false),
  clip('warrior_slash_2', '전사 베기 이격', 'attack', Object.freeze(['warrior']), false, 520, 70, true, false),
  clip('warrior_slash_3', '전사 베기 삼격', 'attack', Object.freeze(['warrior']), false, 700, 80, true, false),
  clip('warrior_overhead', '전사 내려찍기', 'attack', Object.freeze(['warrior']), false, 900, 100, true, false),
  clip('warrior_whirlwind', '전사 회전 베기', 'attack', Object.freeze(['warrior']), false, 1200, 120, true, false),
  clip('warrior_charge', '전사 돌진 베기', 'attack', Object.freeze(['warrior']), false, 850, 90, true, false),
  // 궁수 공격 6
  clip('ranger_shot', '궁수 기본 사격', 'attack', Object.freeze(['ranger']), false, 600, 80, false, false),
  clip('ranger_rapid', '궁수 연사', 'attack', Object.freeze(['ranger']), false, 900, 90, false, false),
  clip('ranger_charged', '궁수 차지 사격', 'attack', Object.freeze(['ranger']), false, 1100, 100, false, false),
  clip('ranger_arrow_rain', '궁수 화살비', 'attack', Object.freeze(['ranger']), false, 1300, 120, false, false),
  clip('ranger_backflip_shot', '궁수 백덤블링 사격', 'attack', Object.freeze(['ranger']), false, 950, 90, true, false),
  clip('ranger_trap_throw', '궁수 덫 던지기', 'attack', Object.freeze(['ranger']), false, 700, 80, false, false),
  // 마법사 공격 6
  clip('mage_bolt', '마법사 마력탄', 'attack', Object.freeze(['mage']), false, 620, 80, false, false),
  clip('mage_fireball', '마법사 화염구', 'attack', Object.freeze(['mage']), false, 950, 100, false, false),
  clip('mage_frost_nova', '마법사 서리 폭발', 'attack', Object.freeze(['mage']), false, 1000, 110, false, false),
  clip('mage_lightning', '마법사 번개 연쇄', 'attack', Object.freeze(['mage']), false, 900, 90, false, false),
  clip('mage_missiles', '마법사 비전 미사일', 'attack', Object.freeze(['mage']), false, 1150, 100, false, false),
  clip('mage_meteor', '마법사 운석 소환', 'attack', Object.freeze(['mage']), false, 1600, 150, false, false),
]);

const CLIP_KEYS = ['id', 'nameKo', 'state', 'jobs', 'loop', 'durationMs', 'blendMs', 'rootMotion', 'interruptible'];
const ID_RE = /^[a-z][a-z0-9_]{1,47}$/;
const KO_RE = /^[가-힣][가-힣 ]{1,23}$/;

// descriptor 전용 스냅샷: getter를 실행하지 않고, 접근자/비열거/심볼/추가 키를 거부한다.
function snapRecord(input, allowed, required) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return null;
  const proto = Object.getPrototypeOf(input);
  if (proto !== Object.prototype && proto !== null) return null;
  if (Object.getOwnPropertySymbols(input).length > 0) return null;
  const out = {};
  for (const key of Object.getOwnPropertyNames(input)) {
    if (!allowed.includes(key)) return null;
    const d = Object.getOwnPropertyDescriptor(input, key);
    if (!d || !('value' in d) || d.enumerable !== true) return null;
    out[key] = d.value;
  }
  for (const key of required) if (!(key in out)) return null;
  return out;
}

function snapArray(input, maxLen) {
  if (!Array.isArray(input)) return null;
  const lenDesc = Object.getOwnPropertyDescriptor(input, 'length');
  if (!lenDesc || !('value' in lenDesc)) return null;
  const len = lenDesc.value;
  if (!Number.isSafeInteger(len) || len < 0 || len > maxLen) return null;
  if (Object.getOwnPropertySymbols(input).length > 0) return null;
  const names = Object.getOwnPropertyNames(input);
  if (names.length !== len + 1) return null; // sparse/추가 키 거부
  const out = [];
  for (let i = 0; i < len; i++) {
    const d = Object.getOwnPropertyDescriptor(input, String(i));
    if (!d || !('value' in d) || d.enumerable !== true) return null;
    out.push(d.value);
  }
  return out;
}

const isInt = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const isNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

export function validateClip(input) {
  const c = snapRecord(input, CLIP_KEYS, CLIP_KEYS);
  if (!c) return { ok: false, reason: 'clip-shape' };
  if (typeof c.id !== 'string' || !ID_RE.test(c.id)) return { ok: false, reason: 'clip-id' };
  if (typeof c.nameKo !== 'string' || !KO_RE.test(c.nameKo)) return { ok: false, reason: 'clip-name' };
  if (!STATES.includes(c.state)) return { ok: false, reason: 'clip-state' };
  const jobs = snapArray(c.jobs, 3);
  if (!jobs || jobs.length === 0) return { ok: false, reason: 'clip-jobs' };
  if (new Set(jobs).size !== jobs.length || jobs.some((j) => !JOBS.includes(j))) {
    return { ok: false, reason: 'clip-jobs' };
  }
  if (typeof c.loop !== 'boolean' || typeof c.rootMotion !== 'boolean' || typeof c.interruptible !== 'boolean') {
    return { ok: false, reason: 'clip-flags' };
  }
  if (!isInt(c.durationMs, 100, 10000)) return { ok: false, reason: 'clip-duration' };
  if (!isInt(c.blendMs, 0, 500) || c.blendMs >= c.durationMs) return { ok: false, reason: 'clip-blend' };
  // 상태별 규격: 공격/피격/사망/컷신은 루프 금지, 사망은 중단 불가, 컷신은 루트모션 금지.
  if (c.loop && !['idle', 'move'].includes(c.state)) return { ok: false, reason: 'clip-loop-state' };
  if (c.state === 'death' && c.interruptible) return { ok: false, reason: 'clip-death-interrupt' };
  if (c.state === 'cutscene' && c.rootMotion) return { ok: false, reason: 'clip-cutscene-root' };
  if (c.state === 'attack' && jobs.length !== 1) return { ok: false, reason: 'clip-attack-job' };
  if (c.state !== 'attack' && jobs.length !== 3) return { ok: false, reason: 'clip-common-jobs' };
  return { ok: true, clip: Object.freeze({ ...c, jobs: Object.freeze(jobs) }) };
}

export function validateCatalog(input = CLIPS) {
  const arr = snapArray(input, 64);
  if (!arr) return { ok: false, reason: 'catalog-shape' };
  if (arr.length !== 46) return { ok: false, reason: 'catalog-count', count: arr.length };
  const seen = new Set();
  const perJobState = new Map();
  for (const raw of arr) {
    const v = validateClip(raw);
    if (!v.ok) return v;
    if (seen.has(v.clip.id)) return { ok: false, reason: 'catalog-duplicate', id: v.clip.id };
    seen.add(v.clip.id);
    for (const job of v.clip.jobs) {
      const key = `${job}:${v.clip.state}`;
      perJobState.set(key, (perJobState.get(key) || 0) + 1);
    }
  }
  for (const job of JOBS) {
    for (const state of STATES) {
      const n = perJobState.get(`${job}:${state}`) || 0;
      if (n === 0) return { ok: false, reason: 'catalog-coverage', job, state };
      if (state === 'attack' && n !== 6) return { ok: false, reason: 'catalog-attack-count', job, count: n };
    }
  }
  return { ok: true, count: 46 };
}

export function getClip(id) {
  if (typeof id !== 'string') return null;
  return CLIPS.find((c) => c.id === id) || null;
}

export function listClips(input = {}) {
  const q = snapRecord(input, ['job', 'state'], []);
  if (!q) return { ok: false, reason: 'query-shape' };
  if (q.job !== undefined && !JOBS.includes(q.job)) return { ok: false, reason: 'query-job' };
  if (q.state !== undefined && !STATES.includes(q.state)) return { ok: false, reason: 'query-state' };
  const clips = CLIPS.filter((c) =>
    (q.job === undefined || c.jobs.includes(q.job)) &&
    (q.state === undefined || c.state === q.state));
  return { ok: true, clips, count: clips.length };
}

export function canTransition(fromState, toState) {
  if (!STATES.includes(fromState) || !STATES.includes(toState)) return false;
  return TRANSITIONS[fromState].includes(toState);
}

function defaultClipId(job, state, speedMps, comboIndex) {
  if (state === 'idle') return 'idle_breath';
  if (state === 'move') {
    if (speedMps >= 6) return 'sprint';
    if (speedMps >= 3) return 'run';
    return 'walk';
  }
  if (state === 'attack') {
    const attacks = CLIPS.filter((c) => c.state === 'attack' && c.jobs[0] === job);
    return attacks[comboIndex].id;
  }
  if (state === 'hit') return 'hit_light';
  if (state === 'death') return 'death_fall';
  return 'cutscene_greet';
}

const TRANSITION_KEYS = ['job', 'fromState', 'toState', 'currentClipId', 'elapsedMs', 'speedMps', 'comboIndex', 'hpPct', 'requestedClipId'];

// 상태 전이 계획: 허용표·우선순위·중단 가능 여부·HP 정합을 검사하고 재생 클립을 고른다.
export function planTransition(input) {
  const q = snapRecord(input, TRANSITION_KEYS, ['job', 'fromState', 'toState']);
  if (!q) return { ok: false, reason: 'transition-shape' };
  if (!JOBS.includes(q.job)) return { ok: false, reason: 'transition-job' };
  if (!STATES.includes(q.fromState) || !STATES.includes(q.toState)) return { ok: false, reason: 'transition-state' };
  if (q.elapsedMs !== undefined && !isInt(q.elapsedMs, 0, 60000)) return { ok: false, reason: 'transition-elapsed' };
  if (q.speedMps !== undefined && !isNum(q.speedMps, 0, 20)) return { ok: false, reason: 'transition-speed' };
  if (q.comboIndex !== undefined && !isInt(q.comboIndex, 0, 5)) return { ok: false, reason: 'transition-combo' };
  if (q.hpPct !== undefined && !isNum(q.hpPct, 0, 100)) return { ok: false, reason: 'transition-hp' };
  if (q.currentClipId !== undefined && typeof q.currentClipId !== 'string') return { ok: false, reason: 'transition-current' };
  if (q.requestedClipId !== undefined && typeof q.requestedClipId !== 'string') return { ok: false, reason: 'transition-requested' };

  if (!canTransition(q.fromState, q.toState)) return { ok: false, reason: 'transition-forbidden' };
  if (q.hpPct !== undefined) {
    if (q.hpPct === 0 && q.toState !== 'death') return { ok: false, reason: 'transition-hp-dead' };
    if (q.hpPct > 0 && q.toState === 'death') return { ok: false, reason: 'transition-hp-alive' };
  }
  if (q.toState === 'move' && q.speedMps !== undefined && q.speedMps < 0.1) {
    return { ok: false, reason: 'transition-move-speed' };
  }
  if (q.toState === 'idle' && q.speedMps !== undefined && q.speedMps >= 0.1) {
    return { ok: false, reason: 'transition-idle-speed' };
  }

  let current = null;
  if (q.currentClipId !== undefined) {
    current = getClip(q.currentClipId);
    if (!current) return { ok: false, reason: 'transition-current-unknown' };
    if (current.state !== q.fromState) return { ok: false, reason: 'transition-current-state' };
    if (!current.jobs.includes(q.job)) return { ok: false, reason: 'transition-current-job' };
  }

  // 재생 중 클립 잠금: 끝나지 않았고 중단 불가면, 더 높은 우선순위 전이만 끊을 수 있다.
  const elapsed = q.elapsedMs === undefined ? 0 : q.elapsedMs;
  if (current && !current.loop && elapsed < current.durationMs && !current.interruptible) {
    if (STATE_PRIORITY[q.toState] <= STATE_PRIORITY[q.fromState]) {
      return { ok: false, reason: 'transition-locked', retryAfterMs: current.durationMs - elapsed };
    }
  }

  let clipId;
  if (q.requestedClipId !== undefined) {
    const req = getClip(q.requestedClipId);
    if (!req) return { ok: false, reason: 'transition-requested-unknown' };
    if (req.state !== q.toState) return { ok: false, reason: 'transition-requested-state' };
    if (!req.jobs.includes(q.job)) return { ok: false, reason: 'transition-requested-job' };
    clipId = req.id;
  } else {
    clipId = defaultClipId(q.job, q.toState, q.speedMps || 0, q.comboIndex || 0);
  }
  const next = getClip(clipId);
  return {
    ok: true,
    job: q.job,
    fromState: q.fromState,
    toState: q.toState,
    clipId,
    loop: next.loop,
    durationMs: next.durationMs,
    blendMs: next.blendMs,
    priority: STATE_PRIORITY[q.toState],
    verification: VERIFICATION_LEVELS.module,
  };
}

// 클립 재생 위치 샘플: 루프는 감싸고, 비루프는 종료를 보고한다.
export function sampleClip(input) {
  const q = snapRecord(input, ['clipId', 'elapsedMs'], ['clipId', 'elapsedMs']);
  if (!q) return { ok: false, reason: 'sample-shape' };
  if (typeof q.clipId !== 'string') return { ok: false, reason: 'sample-clip' };
  if (!isInt(q.elapsedMs, 0, 3600000)) return { ok: false, reason: 'sample-elapsed' };
  const c = getClip(q.clipId);
  if (!c) return { ok: false, reason: 'sample-unknown' };
  if (c.loop) {
    const pos = q.elapsedMs % c.durationMs;
    return { ok: true, clipId: c.id, positionMs: pos, progress: pos / c.durationMs, finished: false, loopCount: Math.floor(q.elapsedMs / c.durationMs) };
  }
  const finished = q.elapsedMs >= c.durationMs;
  const pos = finished ? c.durationMs : q.elapsedMs;
  return { ok: true, clipId: c.id, positionMs: pos, progress: pos / c.durationMs, finished, loopCount: 0 };
}
