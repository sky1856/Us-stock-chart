// 모바일 터치·HUD 정책 모듈 (MUSE, 블록 BB1) — 순수 함수만.
// 화면 접근·전역 난수 금지. 입력은 절대 변형하지 않는다. 실제 게임 효과는
// 만들지 않고, 실행 경로가 소비할 descriptor(action)만 반환한다.
//
// 배정(PR #1 7855304329) / 닷 지시(7855318495) 핵심:
// 1) 조이스틱 데드존·버튼 디바운스·터치 우선순위:
//    - 데드존 안 입력은 0, 밖은 (mag-dz)/(1-dz)로 다시 스케일해 경계에서
//      튀지 않고 최대 1로 클램프한다. 데드존은 품질과 무관하게 동일하다.
//    - 같은 컨트롤의 재누름은 디바운스 구간 안이면 버리되, 해제(up/cancel)는
//      절대 디바운스하지 않는다(눌린 상태가 남는 쪽이 더 위험하다).
//    - 한 포인터는 한 컨트롤만, 한 컨트롤은 한 포인터만 소유한다. 겹친
//      타깃은 modal > hud > skill/potion > joystick > world 순으로 하나만
//      이기고 나머지는 같은 포인터로 동시 발동하지 않는다. 이미 소유된
//      컨트롤/조이스틱을 두 번째 포인터가 가로채지 못하며, 첫 포인터가
//      풀려도 눌린 채 있던 두 번째 포인터가 자동 발동하지 않는다(새 down 필요).
// 2) FPS 기반 품질 정책 + 승강 히스테리시스:
//    - EMA FPS가 하향 임계(45) 아래로 연속 샘플만큼 머물면 한 단계 내리고,
//      상향 임계(55) 위로 더 오래 머물 때만 한 단계 올린다. 45~55 구간은
//      무변화 구간이라 경계에서 오르내리며 깜빡이지 않는다. 변경 사이에는
//      최소 체류 시간이 있고, 심각 저하(<20)만 이를 건너뛰어 즉시 내린다.
//    - 백그라운드/렌더 실패 중의 FPS 샘플은 무시한다(0 FPS로 오판해
//      복귀 직후 저품질로 떨어지지 않는다). 수동 품질 고정이 있으면
//      자동 승강은 하지 않는다.
// 3) 품질 무관 판정 + 저사양 시간/보상 불변:
//    - 품질 프로파일이 바꾸는 것은 픽셀비·파티클·그림자·장식 애니메이션뿐이다.
//      시뮬레이션 틱·판정 범위·타이머 배율·보상 배율·최소 터치 타깃·데드존은
//      모든 티어에서 동일하다. 판정/시간/보상 함수는 품질 입력을 읽지 않으며,
//      시간은 프레임 수가 아니라 타임스탬프 차이로 계산한다(30fps와 60fps에서
//      같은 경과 시간 = 같은 틱 수 = 같은 보상).
// 4) pointercancel/백그라운드 해제 + 입력 세대(generation):
//    - cancel은 해당 포인터만, 백그라운드/숨김/블러는 전 포인터를 즉시
//      해제하고 조이스틱을 0으로 만들며 epoch를 올린다. 어느 경우도 tap을
//      만들지 않는다(취소된 누름이 발동으로 바뀌지 않는다). 해제 뒤 도착한
//      옛 포인터의 move/up은 무시된다.
//    - 수락된 down마다 재사용 없는 generation을 발급해 press/tap/release
//      action에 실어 보낸다. 실제 이벤트 연결은
//      createTouchHudPointerAdapter/bindTouchHudPointerEvents를 써서 최초
//      down의 세대를 그 입력의 move/up/cancel 끝까지 유지해야 한다(브라우저
//      원본 이벤트에는 세대가 없다). 어댑터는 pointerId별 물리 입력을
//      FIFO로 보관하므로, 백그라운드 복귀 뒤 같은 pointerId를 재사용한 새
//      입력보다 먼저 도착한 옛 종료 이벤트에는 옛 세대가 찍혀 거부된다.
//    - 백그라운드/slide-off처럼 종료 이벤트를 보지 못하고 강제 해제한
//      세대는 retiredPointers에 남는다. 그 pointerId를 재사용한 새 누름은
//      generationRequired가 되어, 세대 없는 늦은 up/cancel/move가 새 누름을
//      tap으로 만들거나 해제하지 못한다(fail-closed). 옛 세대의 종료
//      이벤트가 도착하면 retired에서 지워지고, 재사용 전에 도착하면 이후
//      세대 없는 종료도 다시 허용된다.
// 5) WebGL 실패 분리:
//    - WebGL 초기화/컨텍스트/셰이더 실패는 렌더 모드만 fallback으로 바꾸고
//      품질 티어·터치 소유·조이스틱·판정·보상을 건드리지 않는다. 재시도는
//      상한이 있어 실패 루프를 만들지 않고, 복원돼도 품질을 임의로 올리지
//      않는다(승강은 다시 FPS 샘플로만 결정).
//
// 이벤트(handleTouchHudEvent) 형태:
//   { type:'pointerdown'|'pointermove'|'pointerup'|'pointercancel',
//     pointerId, nowMs, x?, y?, dx?, dy?, radius?, inside?,
//     targets?: [{ controlId, kind }], epoch?, generation? }
//   generation은 어댑터가 최초 down부터 종료까지 실어 보내는 값이다.
//   직접 호출자는 press action의 generation을 move/up/cancel에 그대로
//   되돌려 보내야 한다(특히 generationRequired 누름은 필수).
//   { type:'background'|'visibility_hidden'|'blur'|'foreground', nowMs }
//   { type:'fps_sample', nowMs, fps? , frameMs? }
//   { type:'webgl_failure', nowMs, kind, canvas2dAvailable? }
//   { type:'webgl_restored'|'webgl_retry', nowMs }
//   { type:'set_quality_override', tier|null, nowMs }
// 반환: { state, result } — result: { accepted, reason, actions: [...] }
// 잘못된 입력은 state를 같은 참조로 돌려주고 action을 만들지 않는다.

const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isPlainObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const isNonEmptyString = v => typeof v === 'string' && v.length > 0;
const pointerKey = id => (isNonEmptyString(id) || Number.isFinite(id) ? String(id) : null);
const isGeneration = v => (Number.isInteger(v) && v > 0) || isNonEmptyString(v);

export const QUALITY_TIERS = Object.freeze(['low', 'medium', 'high']);
export const RENDER_MODES = Object.freeze(['webgl', 'fallback2d', 'unavailable']);
export const TOUCH_KINDS = Object.freeze([
  'modal', 'hud_button', 'skill_button', 'potion_button', 'joystick', 'world',
]);
// 겹친 타깃 우선순위. 동률이면 controlId 사전순으로 결정론을 유지한다.
export const TOUCH_PRIORITY = Object.freeze({
  modal: 50, hud_button: 40, skill_button: 30, potion_button: 30,
  joystick: 20, world: 10,
});

export const DEFAULT_CONFIG = Object.freeze({
  deadzone: 0.18,          // 조이스틱 데드존(반경 대비 비율). 품질 무관.
  debounceMs: 120,         // 같은 컨트롤 재누름 디바운스. 해제는 제외.
  maxPointers: 5,          // 동시 소유 포인터 상한
  fpsEmaAlpha: 0.2,
  downgradeFps: 45,        // EMA가 이 아래로 머물면 하향 후보
  upgradeFps: 55,          // EMA가 이 위로 머물 때만 상향 후보(히스테리시스)
  severeFps: 20,           // 이 아래면 체류 시간을 건너뛰고 즉시 하향
  downgradeStreak: 3,      // 하향에 필요한 연속 샘플
  upgradeStreak: 10,       // 상향은 더 오래 확인한다(깜빡임 방지)
  qualityDwellMs: 3000,    // 품질 변경 사이 최소 체류
  maxWebglRetries: 2,
  simulationTickMs: 1000 / 60,
  minTouchTargetPx: 44,
});

function resolveConfig(config) {
  const c = isPlainObject(config) ? config : {};
  const d = DEFAULT_CONFIG;
  const cfg = {
    deadzone: clamp(num(c.deadzone, d.deadzone), 0, 0.9),
    debounceMs: Math.max(0, num(c.debounceMs, d.debounceMs)),
    maxPointers: Math.max(1, Math.floor(num(c.maxPointers, d.maxPointers))),
    fpsEmaAlpha: clamp(num(c.fpsEmaAlpha, d.fpsEmaAlpha), 0.01, 1),
    downgradeFps: Math.max(1, num(c.downgradeFps, d.downgradeFps)),
    upgradeFps: Math.max(1, num(c.upgradeFps, d.upgradeFps)),
    severeFps: Math.max(0, num(c.severeFps, d.severeFps)),
    downgradeStreak: Math.max(1, Math.floor(num(c.downgradeStreak, d.downgradeStreak))),
    upgradeStreak: Math.max(1, Math.floor(num(c.upgradeStreak, d.upgradeStreak))),
    qualityDwellMs: Math.max(0, num(c.qualityDwellMs, d.qualityDwellMs)),
    maxWebglRetries: Math.max(0, Math.floor(num(c.maxWebglRetries, d.maxWebglRetries))),
    simulationTickMs: num(c.simulationTickMs, d.simulationTickMs) > 0
      ? num(c.simulationTickMs, d.simulationTickMs) : d.simulationTickMs,
    minTouchTargetPx: Math.max(1, num(c.minTouchTargetPx, d.minTouchTargetPx)),
  };
  // 히스테리시스 보장: 상향 임계가 하향보다 낮거나 같으면 무변화 구간이
  // 사라져 깜빡이므로, 잘못된 설정은 기본 간격으로 되돌린다.
  if (cfg.upgradeFps <= cfg.downgradeFps) {
    cfg.upgradeFps = cfg.downgradeFps + (d.upgradeFps - d.downgradeFps);
  }
  if (cfg.severeFps >= cfg.downgradeFps) cfg.severeFps = d.severeFps;
  return cfg;
}

// ── 품질 프로파일: 장식만 다르고 판정/시간/보상/입력은 전부 동일 ──
const INVARIANT = Object.freeze({
  simulationTickMs: DEFAULT_CONFIG.simulationTickMs,
  judgementRangeScale: 1,
  timerScale: 1,
  rewardMultiplier: 1,
  minTouchTargetPx: DEFAULT_CONFIG.minTouchTargetPx,
  joystickDeadzone: DEFAULT_CONFIG.deadzone,
  debounceMs: DEFAULT_CONFIG.debounceMs,
});
const profile = (tier, visual) => Object.freeze({ tier, ...visual, ...INVARIANT });
export const QUALITY_PROFILES = Object.freeze({
  low: profile('low', {
    pixelRatioCap: 1, particleScale: 0.3, shadows: false,
    postFx: false, hudDecorAnimation: false, ambientEffects: false,
  }),
  medium: profile('medium', {
    pixelRatioCap: 1.5, particleScale: 0.6, shadows: false,
    postFx: false, hudDecorAnimation: true, ambientEffects: true,
  }),
  high: profile('high', {
    pixelRatioCap: 2, particleScale: 1, shadows: true,
    postFx: true, hudDecorAnimation: true, ambientEffects: true,
  }),
});
export const qualityProfile = tier => QUALITY_PROFILES[tier] || QUALITY_PROFILES.medium;

// ── 상태 ─────────────────────────────────────────────────────────
const zeroJoystick = () => ({ pointerId: null, x: 0, y: 0, magnitude: 0, active: false });

export function createMobileTouchHudState(options = {}) {
  const o = isPlainObject(options) ? options : {};
  return {
    version: 1,
    config: resolveConfig(o.config),
    qualityTier: QUALITY_TIERS.includes(o.qualityTier) ? o.qualityTier : 'high',
    qualityOverride: QUALITY_TIERS.includes(o.qualityOverride) ? o.qualityOverride : null,
    emaFps: null,
    lowStreak: 0,
    highStreak: 0,
    lastQualityChangeMs: null,
    renderMode: RENDER_MODES.includes(o.renderMode) ? o.renderMode : 'webgl',
    webglFailures: 0,
    webglRetries: 0,
    epoch: 0,
    backgrounded: false,
    activePointers: {},   // key -> { pointerId, controlId, kind, startedAtMs,
                          //          generation, generationRequired }
    pointerOrder: [],
    nextPointerGeneration: 1, // 수락된 down마다 증가, 절대 재사용하지 않음
    retiredPointers: {},  // key -> [generation] 종료를 못 보고 강제 해제한 세대
    pressed: {},          // controlId -> pointer key
    joystick: zeroJoystick(),
    lastAcceptedMs: {},   // controlId -> ms (디바운스 기준)
    lastEventMs: null,
  };
}

export function normalizeMobileTouchHudState(state) {
  if (!isPlainObject(state)) return createMobileTouchHudState();
  const next = createMobileTouchHudState({
    config: state.config,
    qualityTier: state.qualityTier,
    qualityOverride: state.qualityOverride,
    renderMode: state.renderMode,
  });
  next.emaFps = Number.isFinite(state.emaFps) && state.emaFps > 0 ? state.emaFps : null;
  next.lowStreak = Math.max(0, Math.floor(num(state.lowStreak, 0)));
  next.highStreak = Math.max(0, Math.floor(num(state.highStreak, 0)));
  next.lastQualityChangeMs = Number.isFinite(state.lastQualityChangeMs)
    ? state.lastQualityChangeMs : null;
  next.webglFailures = Math.max(0, Math.floor(num(state.webglFailures, 0)));
  next.webglRetries = Math.max(0, Math.floor(num(state.webglRetries, 0)));
  next.epoch = Math.max(0, Math.floor(num(state.epoch, 0)));
  next.backgrounded = state.backgrounded === true;
  next.lastEventMs = Number.isFinite(state.lastEventMs) ? state.lastEventMs : null;
  if (isPlainObject(state.lastAcceptedMs)) {
    for (const id of Object.keys(state.lastAcceptedMs).sort()) {
      if (Number.isFinite(state.lastAcceptedMs[id])) next.lastAcceptedMs[id] = state.lastAcceptedMs[id];
    }
  }
  // 강제 해제됐지만 종료 이벤트를 아직 못 본 세대를 복원한다. 이 기록이
  // 사라지면 재사용된 pointerId의 늦은 종료 이벤트를 다시 구분할 수 없다.
  let maxGeneration = 0;
  if (isPlainObject(state.retiredPointers)) {
    for (const key of Object.keys(state.retiredPointers).sort()) {
      const gens = state.retiredPointers[key];
      if (!Array.isArray(gens)) continue;
      const clean = [...new Set(gens.filter(g => Number.isInteger(g) && g > 0))];
      if (clean.length > 0) {
        next.retiredPointers[key] = clean;
        maxGeneration = Math.max(maxGeneration, ...clean);
      }
    }
  }
  // 소유 관계는 activePointers에서 다시 세워 pressed/joystick과의 어긋남을
  // 복원 시점에 제거한다. 컨트롤 중복 소유는 먼저 온 포인터만 남긴다.
  const droppedGenerations = [];
  if (isPlainObject(state.activePointers) && !next.backgrounded) {
    const order = Array.isArray(state.pointerOrder) ? state.pointerOrder : [];
    const keys = [...order.map(String),
      ...Object.keys(state.activePointers).sort()].filter((k, i, a) => a.indexOf(k) === i);
    for (const key of keys) {
      const p = state.activePointers[key];
      if (!isPlainObject(p) || !isNonEmptyString(p.controlId)) continue;
      if (!TOUCH_KINDS.includes(p.kind)) continue;
      if (next.pressed[p.controlId] !== undefined) continue;
      if (next.pointerOrder.length >= next.config.maxPointers) break;
      const generation = Number.isInteger(p.generation) && p.generation > 0
        ? p.generation : null;
      if (generation !== null) maxGeneration = Math.max(maxGeneration, generation);
      next.activePointers[key] = {
        pointerId: p.pointerId ?? key,
        controlId: p.controlId,
        kind: p.kind,
        startedAtMs: Number.isFinite(p.startedAtMs) ? p.startedAtMs : 0,
        generation,
        // 세대 기록이 없는 옛 저장본이라도, 미관측 종료가 남아 있는
        // pointerId면 세대 없는 종료를 믿지 않는다.
        generationRequired: p.generationRequired === true
          || (next.retiredPointers[key] || []).length > 0,
      };
      next.pointerOrder.push(key);
      next.pressed[p.controlId] = key;
      if (p.kind === 'joystick' && !next.joystick.active) {
        const j = isPlainObject(state.joystick) ? state.joystick : {};
        next.joystick = {
          pointerId: p.pointerId ?? key,
          x: clamp(num(j.x, 0), -1, 1),
          y: clamp(num(j.y, 0), -1, 1),
          magnitude: clamp(num(j.magnitude, 0), 0, 1),
          active: true,
        };
      }
    }
  } else if (isPlainObject(state.activePointers)) {
    // 백그라운드 상태로 복원되며 버려진 누름도 종료를 못 본 세대다.
    for (const key of Object.keys(state.activePointers)) {
      const p = state.activePointers[key];
      if (isPlainObject(p) && Number.isInteger(p.generation) && p.generation > 0) {
        droppedGenerations.push([key, p.generation]);
      }
    }
  }
  for (const [key, generation] of droppedGenerations) {
    const queue = next.retiredPointers[key] || (next.retiredPointers[key] = []);
    if (!queue.includes(generation)) queue.push(generation);
    maxGeneration = Math.max(maxGeneration, generation);
  }
  next.nextPointerGeneration = Math.max(
    Number.isInteger(state.nextPointerGeneration) && state.nextPointerGeneration > 0
      ? state.nextPointerGeneration : 1,
    maxGeneration + 1,
  );
  // 세대 없는 활성 포인터(옛 저장본)에는 새 세대를 발급한다. 발급이
  // nextPointerGeneration을 밀어 이후 세대와 겹치지 않게 한다. 손상된
  // 저장본에서 세대가 겹치면(활성끼리, 또는 활성과 retired) 뒤쪽을
  // 버리거나 새로 발급해 세대 유일성을 복원한다.
  const seenGenerations = new Set();
  for (const key of next.pointerOrder) {
    const pointer = next.activePointers[key];
    if (pointer.generation !== null && seenGenerations.has(pointer.generation)) {
      pointer.generation = null;
    }
    if (pointer.generation === null) {
      pointer.generation = next.nextPointerGeneration;
      next.nextPointerGeneration += 1;
    }
    seenGenerations.add(pointer.generation);
  }
  for (const key of Object.keys(next.retiredPointers)) {
    const clean = next.retiredPointers[key].filter(g => !seenGenerations.has(g));
    for (const g of clean) seenGenerations.add(g);
    if (clean.length > 0) next.retiredPointers[key] = clean;
    else delete next.retiredPointers[key];
    const active = next.activePointers[key];
    if (active) active.generationRequired = clean.length > 0
      ? active.generationRequired : false;
  }
  return next;
}

export function validateMobileTouchHudState(state) {
  if (!isPlainObject(state)) return false;
  if (!QUALITY_TIERS.includes(state.qualityTier)) return false;
  if (!(state.qualityOverride === null || QUALITY_TIERS.includes(state.qualityOverride))) return false;
  if (!RENDER_MODES.includes(state.renderMode)) return false;
  if (!isPlainObject(state.activePointers) || !isPlainObject(state.pressed)) return false;
  if (!Array.isArray(state.pointerOrder) || !isPlainObject(state.joystick)) return false;
  const owners = new Set();
  for (const key of state.pointerOrder) {
    const p = state.activePointers[key];
    if (!isPlainObject(p) || state.pressed[p.controlId] !== key) return false;
    if (owners.has(p.controlId)) return false;
    owners.add(p.controlId);
  }
  if (state.backgrounded && state.pointerOrder.length > 0) return false;
  // 세대 필드가 있으면 일관돼야 한다(없는 옛 상태는 normalize가 채운다).
  if (state.nextPointerGeneration !== undefined
    && !(Number.isInteger(state.nextPointerGeneration)
      && state.nextPointerGeneration > 0)) return false;
  if (state.retiredPointers !== undefined) {
    if (!isPlainObject(state.retiredPointers)) return false;
    for (const gens of Object.values(state.retiredPointers)) {
      if (!Array.isArray(gens)
        || gens.some(g => !(Number.isInteger(g) && g > 0))
        || new Set(gens).size !== gens.length) return false;
    }
  }
  const generations = new Set();
  for (const key of state.pointerOrder) {
    const p = state.activePointers[key];
    if (p.generation !== undefined) {
      if (!(Number.isInteger(p.generation) && p.generation > 0)) return false;
      if (generations.has(p.generation)) return false;
      if (state.nextPointerGeneration !== undefined
        && p.generation >= state.nextPointerGeneration) return false;
      if ((state.retiredPointers?.[key] || []).includes(p.generation)) return false;
      generations.add(p.generation);
    }
    if (p.generationRequired !== undefined
      && typeof p.generationRequired !== 'boolean') return false;
  }
  if (state.joystick.active) {
    const key = pointerKey(state.joystick.pointerId);
    if (!key || !state.activePointers[key]
      || state.activePointers[key].kind !== 'joystick') return false;
  } else if (state.joystick.x !== 0 || state.joystick.y !== 0) return false;
  return true;
}

// ── 조이스틱 데드존 ──────────────────────────────────────────────
// dx/dy는 반경으로 나눈 정규화 입력(-1..1 근처)이거나, radius가 주어지면
// 픽셀 오프셋으로 본다. 데드존 경계에서 연속: mag=dz -> 0, mag=1 -> 1.
export function applyJoystickDeadzone(dx, dy, options = {}) {
  const o = isPlainObject(options) ? options : {};
  const deadzone = clamp(num(o.deadzone, DEFAULT_CONFIG.deadzone), 0, 0.9);
  let nx = num(dx, NaN);
  let ny = num(dy, NaN);
  if (!Number.isFinite(nx) || !Number.isFinite(ny)) {
    return { x: 0, y: 0, magnitude: 0, active: false, rawMagnitude: 0 };
  }
  const radius = num(o.radius, NaN);
  if (Number.isFinite(radius) && radius > 0) { nx /= radius; ny /= radius; }
  const raw = Math.hypot(nx, ny);
  if (raw <= deadzone || raw === 0) {
    return { x: 0, y: 0, magnitude: 0, active: false, rawMagnitude: raw };
  }
  const scaled = clamp((Math.min(raw, 1) - deadzone) / (1 - deadzone), 0, 1);
  return {
    x: (nx / raw) * scaled,
    y: (ny / raw) * scaled,
    magnitude: scaled,
    active: scaled > 0,
    rawMagnitude: raw,
  };
}

// ── 터치 우선순위 ────────────────────────────────────────────────
export function resolveTouchTarget(targets) {
  if (!Array.isArray(targets)) return null;
  const valid = targets.filter(t => isPlainObject(t)
    && isNonEmptyString(t.controlId) && TOUCH_KINDS.includes(t.kind));
  if (valid.length === 0) return null;
  valid.sort((a, b) => {
    const pa = TOUCH_PRIORITY[a.kind];
    const pb = TOUCH_PRIORITY[b.kind];
    if (pa !== pb) return pb - pa;
    return a.controlId < b.controlId ? -1 : a.controlId > b.controlId ? 1 : 0;
  });
  return { controlId: valid[0].controlId, kind: valid[0].kind };
}

// ── 품질 무관 판정·시간·보상 ─────────────────────────────────────
// 아래 함수들은 qualityTier/renderMode/fps를 읽지 않는다. 같은 입력이면
// 저사양·fallback에서도 같은 판정·같은 시간·같은 보상이 나온다.
export function simulationTicksForDuration(durationMs, tickMs = DEFAULT_CONFIG.simulationTickMs) {
  const duration = num(durationMs, NaN);
  const tick = num(tickMs, NaN);
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(tick) || tick <= 0) return 0;
  return Math.floor(duration / tick);
}

export function elapsedMsBetween(startMs, nowMs) {
  if (!Number.isFinite(startMs) || !Number.isFinite(nowMs)) return 0;
  return Math.max(0, nowMs - startMs); // 시계 역행은 음수 시간으로 만들지 않는다
}

export function evaluateJudgement(input) {
  if (!isPlainObject(input)) return { hit: false, reason: 'invalid_input' };
  const distance = num(input.distance, NaN);
  const range = num(input.range, NaN);
  if (!Number.isFinite(distance) || distance < 0 || !Number.isFinite(range) || range < 0) {
    return { hit: false, reason: 'invalid_input' };
  }
  const cooldownReady = num(input.cooldownRemainingMs, 0) <= 0;
  if (!cooldownReady) return { hit: false, reason: 'cooldown', distance, range };
  return distance <= range
    ? { hit: true, reason: 'in_range', distance, range }
    : { hit: false, reason: 'out_of_range', distance, range };
}

export function rewardForCompletion(input) {
  if (!isPlainObject(input)) return 0;
  const base = Math.max(0, num(input.baseReward, 0));
  const elapsed = Math.max(0, num(input.elapsedMs, 0));
  const par = num(input.parMs, NaN);
  // 시간 보너스는 경과 시간만으로 결정한다. 프레임 수·품질·렌더 모드는
  // 입력에 있어도 읽지 않으므로 저사양에서 보상이 줄지 않는다.
  let bonus = 0;
  if (Number.isFinite(par) && par > 0 && elapsed > 0 && elapsed <= par) {
    bonus = Math.floor(base * 0.5 * (1 - elapsed / par));
  }
  return Math.floor(base) + bonus;
}

// HUD 배치: 품질은 장식 애니메이션만 끄고, 터치 타깃 크기는 줄이지 않는다.
export function hudLayoutPolicy(input = {}) {
  const o = isPlainObject(input) ? input : {};
  const profileForTier = qualityProfile(o.qualityTier);
  const width = Math.max(0, num(o.viewportWidth, 390));
  const height = Math.max(0, num(o.viewportHeight, 844));
  const scale = clamp(Math.min(width, height) / 390, 0.85, 1.15);
  const safe = isPlainObject(o.safeArea) ? o.safeArea : {};
  return {
    scale,
    buttonSizePx: Math.max(profileForTier.minTouchTargetPx, Math.round(56 * scale)),
    minTouchTargetPx: profileForTier.minTouchTargetPx,
    joystickRadiusPx: Math.max(48, Math.round(60 * scale)),
    joystickDeadzone: profileForTier.joystickDeadzone,
    decorAnimation: profileForTier.hudDecorAnimation,
    safeArea: {
      top: Math.max(0, num(safe.top, 0)),
      right: Math.max(0, num(safe.right, 0)),
      bottom: Math.max(0, num(safe.bottom, 0)),
      left: Math.max(0, num(safe.left, 0)),
    },
  };
}

// ── 이벤트 처리 ──────────────────────────────────────────────────
const rejected = (state, reason) => ({ state, result: { accepted: false, reason, actions: [] } });
const accepted = (state, reason, actions) => ({ state, result: { accepted: true, reason, actions } });

function retireGeneration(state, key, generation) {
  if (!(Number.isInteger(generation) && generation > 0)) return;
  const queue = state.retiredPointers[key] || (state.retiredPointers[key] = []);
  if (!queue.includes(generation)) queue.push(generation);
}

// 옛 세대의 종료 이벤트가 도착했음을 기록한다. 남은 미관측 종료가 없으면
// 활성 누름의 generationRequired도 풀린다(모호함이 사라졌으므로).
function consumeRetiredGeneration(state, key, generation) {
  const queue = state.retiredPointers[key];
  if (!queue) return false;
  const index = generation === undefined ? 0 : queue.indexOf(generation);
  if (index < 0) return false;
  queue.splice(index, 1);
  if (queue.length === 0) {
    delete state.retiredPointers[key];
    const active = state.activePointers[key];
    if (active) active.generationRequired = false;
  }
  return true;
}

function releasePointer(state, key, reason,
  { emitTap = false, nowMs = 0, retire = false } = {}) {
  const pointer = state.activePointers[key];
  if (!pointer) return [];
  const actions = [];
  if (emitTap && pointer.kind !== 'joystick' && pointer.kind !== 'world') {
    actions.push({
      type: 'tap', controlId: pointer.controlId, kind: pointer.kind,
      pointerId: pointer.pointerId, generation: pointer.generation,
      heldMs: Math.max(0, nowMs - pointer.startedAtMs),
    });
  }
  actions.push({
    type: 'release', controlId: pointer.controlId, kind: pointer.kind,
    pointerId: pointer.pointerId, generation: pointer.generation, reason,
  });
  // 종료 이벤트를 보지 못한 강제 해제(백그라운드/slide-off)는 세대를
  // retired에 남겨, 같은 pointerId 재사용 뒤 늦게 오는 종료와 구분한다.
  if (retire) retireGeneration(state, key, pointer.generation);
  delete state.activePointers[key];
  delete state.pressed[pointer.controlId];
  state.pointerOrder = state.pointerOrder.filter(k => k !== key);
  if (pointer.kind === 'joystick') {
    state.joystick = zeroJoystick();
    actions.push({ type: 'joystick', x: 0, y: 0, magnitude: 0, active: false, reason });
  }
  return actions;
}

function releaseAll(state, reason) {
  const actions = [];
  for (const key of [...state.pointerOrder]) {
    actions.push(...releasePointer(state, key, reason, { retire: true }));
  }
  state.joystick = zeroJoystick();
  return actions;
}

// move/up/cancel의 세대를 활성 누름과 대조한다.
// - 세대 있음 + 불일치: 옛 세대의 늦은 이벤트. retired 기록이 있으면
//   소비하고, 활성 누름은 건드리지 않은 채 거부한다.
// - 세대 없음 + generationRequired: 미관측 종료가 남아 있어 이 이벤트가
//   옛 입력 것인지 새 입력 것인지 구분할 수 없다. tap/해제를 만들지 않고
//   거부한다(fail-closed). 어댑터를 거치면 항상 세대가 실려 온다.
// 반환값이 null이면 통과, 아니면 그대로 돌려줄 거부 결과다.
function generationGate(state, event, key) {
  const pointer = state.activePointers[key];
  if (event.generation !== undefined) {
    if (!isGeneration(event.generation)) return rejected(state, 'stale_generation');
    if (event.generation === pointer.generation) return null;
    const next = normalizeMobileTouchHudState(state);
    if (consumeRetiredGeneration(next, key, event.generation)) {
      next.lastEventMs = num(event.nowMs, next.lastEventMs);
      return { state: next, result: { accepted: false, reason: 'stale_generation', actions: [] } };
    }
    return rejected(state, 'stale_generation');
  }
  if (pointer.generationRequired) return rejected(state, 'generation_required');
  return null;
}

function handlePointerDown(state, event, nowMs) {
  if (state.backgrounded) return rejected(state, 'backgrounded');
  const key = pointerKey(event.pointerId);
  if (!key) return rejected(state, 'invalid_input');
  if (Number.isFinite(event.epoch) && event.epoch !== state.epoch) {
    return rejected(state, 'stale_epoch');
  }
  if (state.activePointers[key]) return rejected(state, 'pointer_already_active');
  const target = resolveTouchTarget(event.targets);
  if (!target) return rejected(state, 'no_target');
  if (state.pointerOrder.length >= state.config.maxPointers) {
    return rejected(state, 'too_many_pointers');
  }
  // 소유 중이면 가로채지 않는다. 눌린 채 기다리다 자동 발동하는 일도 없다:
  // 이 down은 버려지고, 다시 누르려면 새 down이 필요하다.
  if (state.pressed[target.controlId] !== undefined) return rejected(state, 'control_busy');
  if (target.kind === 'joystick' && state.joystick.active) {
    return rejected(state, 'joystick_busy');
  }
  // 디바운스: 같은 컨트롤의 직전 수락 누름으로부터 구간 안이면 버린다.
  // 다른 컨트롤·해제에는 영향을 주지 않는다. 조이스틱은 연속 조작이라
  // cancel 직후 즉시 다시 잡을 수 있어야 하므로 디바운스에서 제외한다.
  const last = state.lastAcceptedMs[target.controlId];
  if (target.kind !== 'joystick'
    && Number.isFinite(last) && nowMs - last < state.config.debounceMs) {
    return rejected(state, 'debounced');
  }
  const next = normalizeMobileTouchHudState(state);
  const generation = next.nextPointerGeneration;
  next.nextPointerGeneration += 1;
  next.activePointers[key] = {
    pointerId: event.pointerId, controlId: target.controlId,
    kind: target.kind, startedAtMs: nowMs, generation,
    // 같은 pointerId의 미관측 종료가 남아 있으면, 세대 없는 종료
    // 이벤트로는 이 누름을 끝낼 수 없다(옛 종료와 구분 불가).
    generationRequired: (next.retiredPointers[key] || []).length > 0,
  };
  next.pointerOrder.push(key);
  next.pressed[target.controlId] = key;
  next.lastAcceptedMs[target.controlId] = nowMs;
  next.lastEventMs = nowMs;
  const actions = [{
    type: 'press', controlId: target.controlId, kind: target.kind,
    pointerId: event.pointerId, generation,
  }];
  if (target.kind === 'joystick') {
    const vec = applyJoystickDeadzone(event.dx ?? 0, event.dy ?? 0, {
      deadzone: next.config.deadzone, radius: event.radius,
    });
    next.joystick = {
      pointerId: event.pointerId, x: vec.x, y: vec.y,
      magnitude: vec.magnitude, active: true,
    };
    actions.push({
      type: 'joystick', x: vec.x, y: vec.y,
      magnitude: vec.magnitude, active: vec.active, reason: 'down',
    });
  }
  return accepted(next, 'pressed', actions);
}

function handlePointerMove(state, event, nowMs) {
  const key = pointerKey(event.pointerId);
  if (!key || !state.activePointers[key]) return rejected(state, 'unknown_pointer');
  if (Number.isFinite(event.epoch) && event.epoch !== state.epoch) {
    return rejected(state, 'stale_epoch');
  }
  const gate = generationGate(state, event, key);
  if (gate) return gate;
  const pointer = state.activePointers[key];
  const next = normalizeMobileTouchHudState(state);
  next.lastEventMs = nowMs;
  if (pointer.kind === 'joystick') {
    const vec = applyJoystickDeadzone(event.dx ?? 0, event.dy ?? 0, {
      deadzone: next.config.deadzone, radius: event.radius,
    });
    next.joystick = {
      pointerId: pointer.pointerId, x: vec.x, y: vec.y,
      magnitude: vec.magnitude, active: true,
    };
    return accepted(next, 'joystick_move', [{
      type: 'joystick', x: vec.x, y: vec.y,
      magnitude: vec.magnitude, active: vec.active, reason: 'move',
    }]);
  }
  // 버튼 밖으로 미끄러지면 눌림을 해제한다. 다시 안으로 들어와도 재발동하지
  // 않는다(포인터 자체를 놓아주므로 새 down이 필요하다).
  if (event.inside === false) {
    const actions = releasePointer(next, key, 'slide_off', { retire: true });
    return accepted(next, 'slide_off', actions);
  }
  return accepted(next, 'move', []);
}

function handlePointerEnd(state, event, nowMs, cancelled) {
  const key = pointerKey(event.pointerId);
  if (!key) return rejected(state, 'unknown_pointer');
  if (!state.activePointers[key]) {
    // 활성 누름이 없을 때 도착한 종료는 강제 해제된 옛 입력의 늦은
    // 종료로 본다. retired를 소비해, 이후 같은 pointerId 재사용이
    // generationRequired에 묶이지 않게 한다. tap은 만들지 않는다.
    const retired = isPlainObject(state.retiredPointers)
      ? state.retiredPointers[key] : undefined;
    if (Array.isArray(retired) && retired.length > 0
      && (event.generation === undefined || retired.includes(event.generation))) {
      const next = normalizeMobileTouchHudState(state);
      consumeRetiredGeneration(next, key, event.generation);
      next.lastEventMs = nowMs;
      return { state: next, result: { accepted: false, reason: 'unknown_pointer', actions: [] } };
    }
    return rejected(state, 'unknown_pointer');
  }
  if (Number.isFinite(event.epoch) && event.epoch !== state.epoch) {
    // 백그라운드 이전 포인터의 늦은 up이 같은 id로 새로 잡은 누름을
    // 해제하지 못하게 한다.
    return rejected(state, 'stale_epoch');
  }
  const gate = generationGate(state, event, key);
  if (gate) return gate;
  // 해제는 디바운스하지 않는다. cancel/밖에서 뗀 up은 tap을 만들지 않는다.
  const next = normalizeMobileTouchHudState(state);
  next.lastEventMs = nowMs;
  const actions = releasePointer(next, key, cancelled ? 'pointercancel' : 'pointerup', {
    emitTap: !cancelled && event.inside !== false,
    nowMs,
  });
  return accepted(next, cancelled ? 'cancelled' : 'released', actions);
}

function handleFpsSample(state, event, nowMs) {
  // 백그라운드·렌더 실패 중 샘플은 품질 판단에 쓰지 않는다.
  if (state.backgrounded) return rejected(state, 'backgrounded');
  if (state.renderMode !== 'webgl') return rejected(state, 'render_fallback');
  let fps = num(event.fps, NaN);
  if (!Number.isFinite(fps) && Number.isFinite(event.frameMs) && event.frameMs > 0) {
    fps = 1000 / event.frameMs;
  }
  if (!Number.isFinite(fps) || fps <= 0) return rejected(state, 'invalid_input');
  fps = clamp(fps, 0, 240);

  const next = normalizeMobileTouchHudState(state);
  next.lastEventMs = nowMs;
  const alpha = next.config.fpsEmaAlpha;
  next.emaFps = next.emaFps === null ? fps : next.emaFps + alpha * (fps - next.emaFps);
  const ema = next.emaFps;
  next.lowStreak = ema < next.config.downgradeFps ? next.lowStreak + 1 : 0;
  next.highStreak = ema > next.config.upgradeFps ? next.highStreak + 1 : 0;

  if (next.qualityOverride !== null) return accepted(next, 'quality_locked', []);
  const tierIndex = QUALITY_TIERS.indexOf(next.qualityTier);
  const dwellOk = next.lastQualityChangeMs === null
    || nowMs - next.lastQualityChangeMs >= next.config.qualityDwellMs;
  let toIndex = tierIndex;
  let reason = 'stable';
  if (tierIndex > 0 && ema < next.config.severeFps) {
    toIndex = tierIndex - 1; reason = 'severe_fps_drop'; // 체류 시간 건너뜀
  } else if (tierIndex > 0 && next.lowStreak >= next.config.downgradeStreak && dwellOk) {
    toIndex = tierIndex - 1; reason = 'fps_below_downgrade';
  } else if (tierIndex < QUALITY_TIERS.length - 1
    && next.highStreak >= next.config.upgradeStreak && dwellOk) {
    toIndex = tierIndex + 1; reason = 'fps_above_upgrade';
  }
  if (toIndex === tierIndex) return accepted(next, 'stable', []);
  const from = next.qualityTier;
  next.qualityTier = QUALITY_TIERS[toIndex];
  next.lastQualityChangeMs = nowMs;
  next.lowStreak = 0;
  next.highStreak = 0;
  // 품질 변경은 터치 소유·조이스틱 벡터를 건드리지 않는다(next에 그대로 복사됨).
  return accepted(next, reason, [{
    type: 'quality_change', from, to: next.qualityTier, emaFps: ema, reason,
  }]);
}

const WEBGL_FAILURE_KINDS = Object.freeze([
  'init_failed', 'context_lost', 'unsupported', 'shader_compile',
]);

function handleWebglFailure(state, event, nowMs) {
  const kind = WEBGL_FAILURE_KINDS.includes(event.kind) ? event.kind : 'init_failed';
  if (state.renderMode !== 'webgl') {
    // 이미 fallback이면 멱등: 실패를 겹쳐 세거나 상태를 흔들지 않는다.
    return accepted(state, 'already_fallback', []);
  }
  const next = normalizeMobileTouchHudState(state);
  next.lastEventMs = nowMs;
  next.webglFailures += 1;
  // 렌더 모드만 바꾼다. 품질·터치·조이스틱·디바운스 기록은 그대로다.
  next.renderMode = event.canvas2dAvailable === false ? 'unavailable' : 'fallback2d';
  return accepted(next, 'webgl_failure', [{
    type: 'render_fallback', kind, renderMode: next.renderMode,
    qualityTier: next.qualityTier,
  }]);
}

export function handleTouchHudEvent(state, event) {
  if (!isPlainObject(state) || !isPlainObject(event) || !isNonEmptyString(event.type)) {
    return { state, result: { accepted: false, reason: 'invalid_input', actions: [] } };
  }
  const nowMs = num(event.nowMs, NaN);
  if (!Number.isFinite(nowMs)) return rejected(state, 'invalid_input');

  switch (event.type) {
    case 'pointerdown': return handlePointerDown(state, event, nowMs);
    case 'pointermove': return handlePointerMove(state, event, nowMs);
    case 'pointerup': return handlePointerEnd(state, event, nowMs, false);
    case 'pointercancel': return handlePointerEnd(state, event, nowMs, true);
    case 'background':
    case 'visibility_hidden':
    case 'blur': {
      // 전 포인터 즉시 해제, tap 없음, epoch를 올려 옛 포인터를 무효화.
      // 디바운스 기록은 남겨 복귀 직후 유령 재누름을 막는다.
      const next = normalizeMobileTouchHudState(state);
      const actions = releaseAll(next, event.type);
      next.backgrounded = true;
      next.epoch += 1;
      next.lastEventMs = nowMs;
      return accepted(next, 'backgrounded', actions);
    }
    case 'foreground':
    case 'visibility_visible':
    case 'focus': {
      const next = normalizeMobileTouchHudState(state);
      next.backgrounded = false;
      next.lastEventMs = nowMs;
      // 복귀만으로 눌림/조이스틱이 되살아나지 않는다. 새 down이 필요하다.
      return accepted(next, 'foregrounded', []);
    }
    case 'fps_sample': return handleFpsSample(state, event, nowMs);
    case 'webgl_failure': return handleWebglFailure(state, event, nowMs);
    case 'webgl_retry': {
      if (state.renderMode === 'webgl') return rejected(state, 'already_webgl');
      if (state.webglRetries >= state.config.maxWebglRetries) {
        return rejected(state, 'retry_exhausted');
      }
      const next = normalizeMobileTouchHudState(state);
      next.webglRetries += 1;
      next.lastEventMs = nowMs;
      return accepted(next, 'retry_requested', [{
        type: 'webgl_retry', attempt: next.webglRetries,
      }]);
    }
    case 'webgl_restored': {
      if (state.renderMode === 'webgl') return rejected(state, 'already_webgl');
      const next = normalizeMobileTouchHudState(state);
      next.renderMode = 'webgl';
      next.webglRetries = 0;
      next.lastEventMs = nowMs;
      // 복원이 품질을 올리지는 않는다. 승강은 이후 FPS 샘플로만.
      return accepted(next, 'webgl_restored', [{
        type: 'render_restored', renderMode: 'webgl', qualityTier: next.qualityTier,
      }]);
    }
    case 'set_quality_override': {
      if (!(event.tier === null || QUALITY_TIERS.includes(event.tier))) {
        return rejected(state, 'invalid_input');
      }
      const next = normalizeMobileTouchHudState(state);
      next.qualityOverride = event.tier;
      if (event.tier !== null) next.qualityTier = event.tier;
      next.lowStreak = 0;
      next.highStreak = 0;
      next.lastEventMs = nowMs;
      return accepted(next, event.tier === null ? 'quality_auto' : 'quality_locked', [{
        type: 'quality_change', from: state.qualityTier, to: next.qualityTier,
        reason: event.tier === null ? 'override_cleared' : 'override_set',
      }]);
    }
    default:
      return rejected(state, 'invalid_input');
  }
}

// ── 실제 이벤트 연결 어댑터 ──────────────────────────────────────
// 브라우저 원본 pointer 이벤트에는 세대가 없다. 이 어댑터가 최초 down에서
// 발급된 세대를 그 물리 입력의 move/up/cancel 끝까지 실어 보낸다.
//
// pointerId별 물리 입력을 FIFO 큐로 보관한다. 백그라운드 복귀 뒤 같은
// pointerId가 재사용돼도 옛 입력 항목이 큐 앞에 남아 있으므로, 늦게 도착한
// 옛 up/cancel에는 옛 세대가 찍혀 코어가 stale_generation으로 거부하고
// 새 누름은 tap도 해제도 당하지 않는다. 그 다음 종료 이벤트가 새 입력의
// 것으로 새 세대를 받는다.
//
// dispatch(event)는 handleTouchHudEvent 결과({ state, result })나 result
// 자체를 돌려줘야 한다. 상태 소유는 호출자 몫이다.
// resolveTargets(rawEvent)는 down의 targets를 돌려준다(raw.targets가
// 있으면 그쪽 우선). raw.nowMs가 없으면 raw.timeStamp를 쓴다.
export function createTouchHudPointerAdapter(options = {}) {
  const o = isPlainObject(options) ? options : {};
  const dispatch = typeof o.dispatch === 'function' ? o.dispatch : () => null;
  const resolveTargets = typeof o.resolveTargets === 'function' ? o.resolveTargets : null;
  // key -> [{ generation, coreActive, endsSeenWhileQueued }]
  // coreActive: 코어에 누름이 살아 있음. endsSeenWhileQueued: 이 항목이
  // 큐에 있는 동안 같은 id의 종료 이벤트가 몇 번 지나갔는지(아래 자가복구).
  const queues = new Map();
  let localSeq = 0;

  const queueFor = key => {
    let q = queues.get(key);
    if (!q) { q = []; queues.set(key, q); }
    return q;
  };
  const send = event => {
    const out = dispatch(event);
    return isPlainObject(out) && isPlainObject(out.result) ? out.result : out;
  };
  const nowOf = raw => (Number.isFinite(raw.nowMs) ? raw.nowMs : num(raw.timeStamp, NaN));
  const baseEvent = raw => {
    const event = { type: raw.type, pointerId: raw.pointerId, nowMs: nowOf(raw) };
    for (const field of ['dx', 'dy', 'radius', 'inside', 'x', 'y']) {
      if (raw[field] !== undefined) event[field] = raw[field];
    }
    return event;
  };

  function handlePointerDown(raw) {
    const key = pointerKey(raw.pointerId);
    if (!key) return send(baseEvent(raw));
    const queue = queueFor(key);
    // 자가복구: 옛 종료가 끝내 오지 않아 새 입력의 종료가 옛 세대로
    // 소비된 경우, 코어 누름만 남는다. 그 사이 종료 이벤트를 본 항목이
    // 있는데 같은 id로 새 down이 왔다는 것은 물리 입력이 이미 끝났다는
    // 뜻이므로, 남은 누름을 tap 없이 cancel로 정리하고 새 down을 받는다.
    const stuck = queue.find(e => e.coreActive && e.endsSeenWhileQueued > 0);
    if (stuck) {
      send({
        type: 'pointercancel', pointerId: raw.pointerId,
        nowMs: nowOf(raw), generation: stuck.generation,
      });
      stuck.coreActive = false;
      queue.splice(queue.indexOf(stuck), 1);
    }
    const event = baseEvent(raw);
    event.targets = raw.targets !== undefined ? raw.targets
      : (resolveTargets ? resolveTargets(raw) : undefined);
    const result = send(event);
    const press = result && Array.isArray(result.actions)
      ? result.actions.find(a => a.type === 'press') : null;
    if (press && isGeneration(press.generation)) {
      queue.push({ generation: press.generation, coreActive: true, endsSeenWhileQueued: 0 });
    } else {
      // 거부된 down도 물리 입력이다. 로컬 세대를 붙여 보관해야 그 종료
      // 이벤트가 같은 id의 다른 누름을 tap으로 만들지 못한다.
      localSeq += 1;
      queue.push({ generation: `adapter:${localSeq}`, coreActive: false, endsSeenWhileQueued: 0 });
    }
    return result;
  }

  function handlePointerMove(raw) {
    const key = pointerKey(raw.pointerId);
    const queue = key ? queues.get(key) : null;
    const event = baseEvent(raw);
    // 가장 오래된 미종료 물리 입력의 세대를 찍는다. 옛 입력이 아직 큐
    // 앞에 있으면 move의 주인을 확정할 수 없으므로 옛 세대로 보내
    // 코어가 거부하게 한다(새 조이스틱/버튼이 옛 move에 반응하지 않음).
    if (queue && queue.length > 0) event.generation = queue[0].generation;
    const result = send(event);
    if (result && result.reason === 'slide_off' && queue && queue.length > 0) {
      queue[0].coreActive = false; // 물리 종료는 아직 안 왔다. 항목 유지.
    }
    return result;
  }

  function handlePointerEnd(raw) {
    const key = pointerKey(raw.pointerId);
    const queue = key ? queues.get(key) : null;
    const event = baseEvent(raw);
    if (queue && queue.length > 0) {
      // 종료는 down 순서대로 도착한다고 보고 가장 오래된 항목의 세대를
      // 찍는다. 늦은 옛 종료는 옛 세대로 거부되고 새 누름은 남는다.
      const entry = queue.shift();
      event.generation = entry.generation;
      for (const rest of queue) rest.endsSeenWhileQueued += 1;
      if (queue.length === 0) queues.delete(key);
    }
    return send(event);
  }

  // background/visibility_hidden/blur: 코어는 전 누름을 강제 해제하지만
  // 물리 입력 항목은 큐에 남긴다. 늦은 종료가 옛 세대를 받기 위해서다.
  // foreground/visibility_visible/focus: 항목을 되살리지 않는다.
  function handleLifecycle(type, nowMs) {
    const result = send({ type, nowMs });
    if (type === 'background' || type === 'visibility_hidden' || type === 'blur') {
      for (const queue of queues.values()) {
        for (const entry of queue) entry.coreActive = false;
      }
    }
    return result;
  }

  function handlePointerEvent(raw) {
    if (!isPlainObject(raw)) return null;
    switch (raw.type) {
      case 'pointerdown': return handlePointerDown(raw);
      case 'pointermove': return handlePointerMove(raw);
      case 'pointerup':
      case 'pointercancel': return handlePointerEnd(raw);
      default: return null;
    }
  }

  return {
    handlePointerEvent,
    handleLifecycle,
    // 진단/테스트용: 아직 종료를 못 본 물리 입력 수.
    pendingCount(pointerId) {
      if (pointerId === undefined) {
        let total = 0;
        for (const queue of queues.values()) total += queue.length;
        return total;
      }
      const queue = queues.get(pointerKey(pointerId));
      return queue ? queue.length : 0;
    },
  };
}

// 실제 이벤트 타깃(요소 등)에 어댑터를 연결한다. lifecycleTarget을 주면
// blur/focus도 같은 어댑터로 흘려보낸다. visibilitychange는 숨김 여부를
// 호출자가 알아야 하므로 adapter.handleLifecycle('visibility_hidden', t)
// 로 직접 전달한다. 반환된 unbind()로 전부 해제한다.
export function bindTouchHudPointerEvents(target, options = {}) {
  const o = isPlainObject(options) ? options : {};
  const adapter = createTouchHudPointerAdapter(o);
  const bindings = [];
  const listen = (obj, type, fn) => {
    if (obj && typeof obj.addEventListener === 'function') {
      obj.addEventListener(type, fn);
      bindings.push([obj, type, fn]);
    }
  };
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
    listen(target, type, raw => adapter.handlePointerEvent(raw));
  }
  const lifecycleNow = raw => (Number.isFinite(raw?.nowMs)
    ? raw.nowMs : num(raw?.timeStamp, NaN));
  listen(o.lifecycleTarget, 'blur', raw => adapter.handleLifecycle('blur', lifecycleNow(raw)));
  listen(o.lifecycleTarget, 'focus', raw => adapter.handleLifecycle('focus', lifecycleNow(raw)));
  return {
    adapter,
    unbind() {
      for (const [obj, type, fn] of bindings) {
        if (typeof obj.removeEventListener === 'function') obj.removeEventListener(type, fn);
      }
      bindings.length = 0;
    },
  };
}
