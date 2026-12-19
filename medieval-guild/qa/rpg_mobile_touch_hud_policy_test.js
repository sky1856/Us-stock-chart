// 모바일 터치·HUD 정책 순수 모듈 테스트
// node qa/rpg_mobile_touch_hud_policy_test.js (ESM)
// 핵심: 데드존/디바운스/터치 우선순위, FPS 품질 승강 히스테리시스,
// 품질 무관 판정, pointercancel/백그라운드 해제, 저사양 시간/보상 불변,
// WebGL 실패 분리, 입력 세대(generation) 재사용 회귀.
import { readFileSync } from 'node:fs';
import {
  QUALITY_TIERS, QUALITY_PROFILES, DEFAULT_CONFIG, TOUCH_PRIORITY,
  createMobileTouchHudState, normalizeMobileTouchHudState,
  validateMobileTouchHudState, applyJoystickDeadzone, resolveTouchTarget,
  simulationTicksForDuration, elapsedMsBetween, evaluateJudgement,
  rewardForCompletion, hudLayoutPolicy, qualityProfile, handleTouchHudEvent,
  createTouchHudPointerAdapter, bindTouchHudPointerEvents,
} from '../src/rpg/mobile_touch_hud_policy.js';

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; } else { fail++; console.log('FAIL:', name); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const near = (a, b) => Math.abs(a - b) < 1e-9;
const deepFreeze = o => {
  Object.values(o).forEach(v => { if (v && typeof v === 'object') deepFreeze(v); });
  return Object.freeze(o);
};
const ev = (state, event) => handleTouchHudEvent(state, event);
const down = (state, pointerId, targets, nowMs, extra = {}) =>
  ev(state, { type: 'pointerdown', pointerId, targets, nowMs, ...extra });
const joy = [{ controlId: 'stick', kind: 'joystick' }];
const skill = [{ controlId: 'skill1', kind: 'skill_button' }];

// 소스 가드: 화면 접근·전역 난수 없음
{
  const src = readFileSync(new URL('../src/rpg/mobile_touch_hud_policy.js', import.meta.url), 'utf8');
  check('no global random / screen access in source',
    !src.includes('Math' + '.random') && !src.includes('document' + '.')
    && !src.includes('window' + '.'));
}

// ── 조이스틱 데드존 ──────────────────────────────────────────────
{
  const dz = DEFAULT_CONFIG.deadzone;
  check('inside deadzone -> zero, inactive',
    eq(applyJoystickDeadzone(dz / 2, 0), { x: 0, y: 0, magnitude: 0, active: false, rawMagnitude: dz / 2 }));
  check('exactly at deadzone boundary -> zero (continuous, no jump)',
    applyJoystickDeadzone(dz, 0).magnitude === 0);
  const mid = applyJoystickDeadzone((dz + 1) / 2, 0);
  check('midway past deadzone rescales to 0.5', near(mid.magnitude, 0.5) && near(mid.x, 0.5));
  const full = applyJoystickDeadzone(3, 4); // raw 5, 방향 3-4-5
  check('beyond radius clamps to magnitude 1, direction preserved',
    near(full.magnitude, 1) && near(full.x, 0.6) && near(full.y, 0.8));
  const px = applyJoystickDeadzone(30, 0, { radius: 60 }); // 정규화 0.5
  check('pixel offset with radius normalizes first',
    near(px.magnitude, (0.5 - dz) / (1 - dz)));
  check('zero / NaN input -> zero vector, no NaN leak',
    applyJoystickDeadzone(0, 0).magnitude === 0
    && applyJoystickDeadzone(NaN, 1).x === 0
    && applyJoystickDeadzone(undefined, undefined).active === false);
  check('deadzone identical across quality tiers',
    QUALITY_TIERS.every(t => QUALITY_PROFILES[t].joystickDeadzone === dz));
}

// ── 터치 우선순위 ────────────────────────────────────────────────
{
  check('priority order modal>hud>skill= potion>joystick>world',
    TOUCH_PRIORITY.modal > TOUCH_PRIORITY.hud_button
    && TOUCH_PRIORITY.hud_button > TOUCH_PRIORITY.skill_button
    && TOUCH_PRIORITY.skill_button === TOUCH_PRIORITY.potion_button
    && TOUCH_PRIORITY.skill_button > TOUCH_PRIORITY.joystick
    && TOUCH_PRIORITY.joystick > TOUCH_PRIORITY.world);
  check('overlapping skill+joystick -> skill wins alone',
    eq(resolveTouchTarget([...joy, ...skill]), { controlId: 'skill1', kind: 'skill_button' }));
  check('tie broken by controlId order (deterministic)',
    resolveTouchTarget([
      { controlId: 'b', kind: 'skill_button' },
      { controlId: 'a', kind: 'potion_button' },
    ]).controlId === 'a');
  check('invalid targets ignored / empty -> null',
    resolveTouchTarget([{ controlId: '', kind: 'skill_button' }, { controlId: 'x', kind: 'nope' }]) === null
    && resolveTouchTarget(null) === null && resolveTouchTarget([]) === null);

  // 겹친 down: 한 포인터가 스킬과 조이스틱을 동시 발동하지 않는다.
  let s = createMobileTouchHudState();
  const r = down(s, 1, [...joy, ...skill], 0, { dx: 1, dy: 0 });
  s = r.state;
  check('overlapped down presses only winner, joystick untouched',
    r.result.accepted && r.result.actions.length === 1
    && r.result.actions[0].controlId === 'skill1'
    && s.joystick.active === false && validateMobileTouchHudState(s));
}

// ── 소유권: 가로채기 금지, 자동 발동 금지 ────────────────────────
{
  let s = createMobileTouchHudState();
  s = down(s, 1, joy, 0, { dx: 1, dy: 0 }).state;
  const steal = down(s, 2, joy, 10, { dx: -1, dy: 0 });
  check('second pointer cannot steal joystick',
    !steal.result.accepted && steal.result.reason === 'control_busy'
    && steal.state === s && s.joystick.x > 0);
  // 멀티터치: 조이스틱을 잡은 채 다른 포인터로 스킬은 가능.
  const multi = down(s, 2, skill, 20);
  check('multi-touch: joystick + skill by different pointers',
    multi.result.accepted && multi.state.joystick.active
    && multi.state.pressed.skill1 === '2');
  s = multi.state;
  const busy = down(s, 3, skill, 30);
  check('second pointer on same button rejected, not queued',
    !busy.result.accepted && busy.result.reason === 'control_busy');
  // 첫 포인터 해제 후에도 눌린 채 있던 세 번째 포인터는 자동 발동하지 않는다.
  s = ev(s, { type: 'pointerup', pointerId: 2, nowMs: 200 }).state;
  check('release does not auto-press waiting pointer',
    s.pressed.skill1 === undefined
    && ev(s, { type: 'pointerup', pointerId: 3, nowMs: 210 }).result.reason === 'unknown_pointer');
  const dup = down(s, 1, skill, 300);
  check('same pointer second down rejected',
    !dup.result.accepted && dup.result.reason === 'pointer_already_active');
}

// ── 디바운스: 재누름만, 해제는 절대 아님 ─────────────────────────
{
  let s = createMobileTouchHudState();
  s = down(s, 1, skill, 1000).state;
  const up = ev(s, { type: 'pointerup', pointerId: 1, nowMs: 1010 });
  check('release inside debounce window still releases + taps',
    up.result.accepted && up.result.actions.some(a => a.type === 'tap')
    && up.state.pressed.skill1 === undefined);
  s = up.state;
  const again = down(s, 1, skill, 1050); // 50ms < 120ms
  check('re-press inside debounce rejected', !again.result.accepted
    && again.result.reason === 'debounced' && again.state === s);
  const other = down(s, 1, [{ controlId: 'potion1', kind: 'potion_button' }], 1050);
  check('debounce is per-control, other button unaffected', other.result.accepted);
  const later = down(s, 1, skill, 1000 + DEFAULT_CONFIG.debounceMs);
  check('re-press at debounce boundary accepted', later.result.accepted);
  // 조이스틱은 디바운스 제외: cancel 직후 즉시 재잡기 가능
  let js = down(createMobileTouchHudState(), 1, joy, 0, { dx: 1, dy: 0 }).state;
  js = ev(js, { type: 'pointercancel', pointerId: 1, nowMs: 10 }).state;
  check('joystick re-grab right after cancel not debounced',
    down(js, 1, joy, 20, { dx: 1, dy: 0 }).result.accepted);
}

// ── pointercancel / slide-off / up 밖: tap 없음 ──────────────────
{
  let s = createMobileTouchHudState();
  s = down(s, 1, joy, 0, { dx: 1, dy: 0 }).state;
  s = down(s, 2, skill, 10).state;
  const cancel = ev(s, { type: 'pointercancel', pointerId: 2, nowMs: 50 });
  check('pointercancel releases button without tap',
    cancel.result.accepted && !cancel.result.actions.some(a => a.type === 'tap')
    && cancel.state.pressed.skill1 === undefined
    && cancel.state.joystick.active === true);
  const cancelJoy = ev(cancel.state, { type: 'pointercancel', pointerId: 1, nowMs: 60 });
  check('pointercancel zeroes joystick',
    cancelJoy.state.joystick.active === false && cancelJoy.state.joystick.x === 0
    && cancelJoy.result.actions.some(a => a.type === 'joystick' && a.magnitude === 0));

  let s2 = down(createMobileTouchHudState(), 1, skill, 0).state;
  const slide = ev(s2, { type: 'pointermove', pointerId: 1, nowMs: 30, inside: false });
  check('slide off button releases without tap',
    slide.result.reason === 'slide_off' && slide.state.pressed.skill1 === undefined
    && !slide.result.actions.some(a => a.type === 'tap'));
  check('sliding back in does not re-press (pointer already released)',
    ev(slide.state, { type: 'pointermove', pointerId: 1, nowMs: 40, inside: true })
      .result.reason === 'unknown_pointer');

  s2 = down(createMobileTouchHudState(), 1, skill, 0).state;
  const upOutside = ev(s2, { type: 'pointerup', pointerId: 1, nowMs: 30, inside: false });
  check('pointerup outside releases without tap',
    upOutside.result.accepted && !upOutside.result.actions.some(a => a.type === 'tap'));
}

// ── 백그라운드 해제 + epoch ──────────────────────────────────────
{
  let s = createMobileTouchHudState();
  s = down(s, 1, joy, 0, { dx: 1, dy: 0 }).state;
  s = down(s, 2, skill, 10).state;
  const epochBefore = s.epoch;
  const bg = ev(s, { type: 'background', nowMs: 100 });
  s = bg.state;
  check('background releases all pointers, zeroes joystick, no taps',
    s.pointerOrder.length === 0 && s.joystick.active === false && s.joystick.x === 0
    && eq(s.pressed, {}) && !bg.result.actions.some(a => a.type === 'tap')
    && s.backgrounded === true && s.epoch === epochBefore + 1
    && validateMobileTouchHudState(s));
  check('stale pointerup/move after background ignored',
    ev(s, { type: 'pointerup', pointerId: 2, nowMs: 110 }).result.reason === 'unknown_pointer'
    && ev(s, { type: 'pointermove', pointerId: 1, nowMs: 110, dx: 1, dy: 0 })
      .result.reason === 'unknown_pointer');
  check('down while backgrounded rejected',
    down(s, 3, skill, 120).result.reason === 'backgrounded');
  s = ev(s, { type: 'foreground', nowMs: 200 }).state;
  check('foreground does not resurrect presses/joystick',
    s.backgrounded === false && s.pointerOrder.length === 0 && s.joystick.active === false);
  check('down carrying old epoch rejected after background cycle',
    down(s, 3, skill, 300, { epoch: epochBefore }).result.reason === 'stale_epoch');
  const fresh = down(s, 3, skill, 300);
  check('fresh down after foreground works', fresh.result.accepted);
  check('stale-epoch pointerup cannot release the fresh press',
    ev(fresh.state, { type: 'pointerup', pointerId: 3, nowMs: 310, epoch: epochBefore })
      .result.reason === 'stale_epoch'
    && fresh.state.pressed.skill1 === '3');
  // blur / visibility_hidden도 같은 해제 규칙
  for (const type of ['blur', 'visibility_hidden']) {
    let t = down(createMobileTouchHudState(), 1, skill, 0).state;
    t = ev(t, { type, nowMs: 10 }).state;
    check(`${type} releases all`, t.pointerOrder.length === 0 && t.backgrounded === true);
  }
}

// ── FPS 품질 정책 + 승강 히스테리시스 ────────────────────────────
const feedFps = (state, fps, startMs, count, stepMs = 100) => {
  let s = state; let last = null;
  for (let i = 0; i < count; i++) {
    last = ev(s, { type: 'fps_sample', fps, nowMs: startMs + i * stepMs });
    s = last.state;
  }
  return { state: s, last };
};
{
  // 하향: EMA 40 지속 -> streak 충족 시 한 단계만
  let s = createMobileTouchHudState();
  const r = feedFps(s, 40, 0, DEFAULT_CONFIG.downgradeStreak);
  check('sustained fps below downgrade -> one tier down',
    r.state.qualityTier === 'medium'
    && r.last.result.actions.some(a => a.type === 'quality_change'
      && a.from === 'high' && a.to === 'medium'));
  // 체류 시간 안에서는 추가 하향 없음
  const r2 = feedFps(r.state, 40, 1000, 5);
  check('dwell time blocks immediate second downgrade', r2.state.qualityTier === 'medium');
  const r3 = feedFps(r2.state, 40, 4000, 3);
  check('after dwell, sustained low fps downgrades again', r3.state.qualityTier === 'low');
  const r4 = feedFps(r3.state, 40, 9000, 5);
  check('already low stays low', r4.state.qualityTier === 'low');

  // 히스테리시스 무변화 구간(45~55): 어느 티어에서도 승강 없음
  for (const tier of QUALITY_TIERS) {
    const t = feedFps(createMobileTouchHudState({ qualityTier: tier }), 50, 0, 30);
    check(`fps in hysteresis band keeps ${tier}`, t.state.qualityTier === tier);
  }
  // 경계 진동: 44/56 번갈아도 EMA가 구간 안에 머물러 깜빡이지 않는다
  let osc = createMobileTouchHudState({ qualityTier: 'medium' });
  for (let i = 0; i < 40; i++) {
    osc = ev(osc, { type: 'fps_sample', fps: i % 2 ? 56 : 44, nowMs: i * 100 }).state;
  }
  check('oscillating fps around thresholds does not flap tier',
    osc.qualityTier === 'medium');

  // 상향: 더 긴 streak 필요, 한 번에 한 단계
  let up = feedFps(createMobileTouchHudState({ qualityTier: 'low' }), 60, 0,
    DEFAULT_CONFIG.upgradeStreak - 1);
  check('upgrade streak not yet met -> stays low', up.state.qualityTier === 'low');
  up = feedFps(up.state, 60, 2000, 1);
  check('full upgrade streak -> one tier up only', up.state.qualityTier === 'medium');

  // 심각 저하: 체류 시간 건너뛰고 즉시 하향
  let sev = createMobileTouchHudState();
  sev = feedFps(sev, 40, 0, 3).state; // medium, lastChange=200
  const sevR = ev(sev, { type: 'fps_sample', fps: 5, nowMs: 300 });
  check('severe fps drop bypasses dwell',
    sevR.state.emaFps < DEFAULT_CONFIG.severeFps
      ? sevR.state.qualityTier === 'low'
      : sevR.result.reason === 'stable');
  const sev2 = ev(createMobileTouchHudState(), { type: 'fps_sample', fps: 10, nowMs: 0 });
  check('first sample severe -> immediate downgrade', sev2.state.qualityTier === 'medium');

  // frameMs 입력 변환
  const fm = ev(createMobileTouchHudState(), { type: 'fps_sample', frameMs: 25, nowMs: 0 });
  check('frameMs converted to fps (25ms -> 40)', near(fm.state.emaFps, 40));

  // 백그라운드 FPS 무시: 복귀 후 저품질 오판 없음
  let bgS = ev(createMobileTouchHudState(), { type: 'background', nowMs: 0 }).state;
  const bgFps = ev(bgS, { type: 'fps_sample', fps: 1, nowMs: 100 });
  check('fps sample while backgrounded ignored',
    !bgFps.result.accepted && bgFps.result.reason === 'backgrounded'
    && bgFps.state.qualityTier === 'high' && bgFps.state.emaFps === null);

  // 수동 고정: 자동 승강 없음, 해제하면 다시 자동
  let locked = ev(createMobileTouchHudState(), {
    type: 'set_quality_override', tier: 'low', nowMs: 0,
  }).state;
  locked = feedFps(locked, 120, 100, 20).state;
  check('manual quality override blocks auto upgrade',
    locked.qualityTier === 'low' && locked.qualityOverride === 'low');
  locked = ev(locked, { type: 'set_quality_override', tier: null, nowMs: 5000 }).state;
  locked = feedFps(locked, 120, 5100, DEFAULT_CONFIG.upgradeStreak).state;
  check('clearing override resumes auto quality', locked.qualityTier === 'medium');

  // 잘못된 히스테리시스 설정(상향<=하향)은 기본 간격으로 교정
  const badCfg = createMobileTouchHudState({
    config: { downgradeFps: 50, upgradeFps: 40 },
  });
  check('inverted hysteresis thresholds corrected',
    badCfg.config.upgradeFps > badCfg.config.downgradeFps);
}

// ── 품질 무관 판정 / 저사양 시간·보상 불변 ───────────────────────
{
  const invariantKeys = ['simulationTickMs', 'judgementRangeScale', 'timerScale',
    'rewardMultiplier', 'minTouchTargetPx', 'joystickDeadzone', 'debounceMs'];
  check('gameplay invariants identical in every tier profile',
    invariantKeys.every(k => QUALITY_TIERS.every(
      t => QUALITY_PROFILES[t][k] === QUALITY_PROFILES.high[k])));
  check('only visuals differ (pixel ratio / particles shrink on low)',
    QUALITY_PROFILES.low.pixelRatioCap < QUALITY_PROFILES.high.pixelRatioCap
    && QUALITY_PROFILES.low.particleScale < QUALITY_PROFILES.high.particleScale
    && QUALITY_PROFILES.low.shadows === false);

  // 같은 판정 입력 + 다른 품질/렌더/FPS -> 같은 결과
  const judgementInputs = QUALITY_TIERS.map(tier => ({
    distance: 2.4, range: 2.4, cooldownRemainingMs: 0,
    qualityTier: tier, renderMode: tier === 'low' ? 'fallback2d' : 'webgl', fps: 15,
  }));
  check('hit judgement identical across quality (boundary inclusive)',
    judgementInputs.every(i => evaluateJudgement(i).hit === true));
  check('miss/cooldown judgement identical across quality',
    QUALITY_TIERS.every(tier => !evaluateJudgement({
      distance: 2.41, range: 2.4, qualityTier: tier,
    }).hit)
    && QUALITY_TIERS.every(tier => evaluateJudgement({
      distance: 0, range: 2.4, cooldownRemainingMs: 100, qualityTier: tier,
    }).reason === 'cooldown'));

  // 시간: 프레임 수가 아니라 경과 시간 기준. 30fps/60fps 같은 10초 = 같은 틱
  check('same duration -> same simulation ticks regardless of frame rate',
    simulationTicksForDuration(10000) === 600
    && simulationTicksForDuration(10000, DEFAULT_CONFIG.simulationTickMs) === 600);
  check('elapsed from timestamps, clock rollback clamped to 0',
    elapsedMsBetween(1000, 11000) === 10000 && elapsedMsBetween(11000, 1000) === 0);

  // 보상: 품질/FPS/렌더가 달라도 동일
  const rewards = QUALITY_TIERS.map(tier => rewardForCompletion({
    baseReward: 1000, elapsedMs: 30000, parMs: 60000,
    qualityTier: tier, fps: tier === 'low' ? 20 : 60,
    renderMode: tier === 'low' ? 'fallback2d' : 'webgl',
  }));
  check('reward identical on low spec / fallback',
    rewards.every(r => r === rewards[0]) && rewards[0] === 1250);
  check('reward: over par -> base only, invalid -> 0/base floor',
    rewardForCompletion({ baseReward: 1000, elapsedMs: 90000, parMs: 60000 }) === 1000
    && rewardForCompletion(null) === 0
    && rewardForCompletion({ baseReward: -5, elapsedMs: 1, parMs: 10 }) === 0);

  // 품질 변경이 진행 중 터치/조이스틱을 흔들지 않는다
  let s = createMobileTouchHudState();
  s = down(s, 1, joy, 0, { dx: 1, dy: 0 }).state;
  s = down(s, 2, skill, 10).state;
  const joyBefore = { ...s.joystick };
  s = feedFps(s, 10, 100, 1).state; // 심각 저하로 하향
  check('quality downgrade preserves touch ownership + joystick vector',
    s.qualityTier === 'medium' && eq(s.joystick, joyBefore)
    && s.pressed.skill1 === '2' && validateMobileTouchHudState(s));
}

// ── HUD 배치: 저품질에서도 터치 타깃 축소 없음 ───────────────────
{
  const layouts = QUALITY_TIERS.map(tier => hudLayoutPolicy({
    viewportWidth: 360, viewportHeight: 740, qualityTier: tier,
    safeArea: { top: 24, bottom: 16 },
  }));
  check('touch target size identical across quality, >= minimum',
    layouts.every(l => l.buttonSizePx === layouts[0].buttonSizePx
      && l.buttonSizePx >= DEFAULT_CONFIG.minTouchTargetPx
      && l.joystickRadiusPx === layouts[0].joystickRadiusPx));
  check('only decor animation differs by quality',
    layouts[0].decorAnimation === false && layouts[2].decorAnimation === true);
  check('safe area passed through, garbage clamped',
    layouts[0].safeArea.top === 24 && layouts[0].safeArea.bottom === 16
    && hudLayoutPolicy({ safeArea: { top: -5 } }).safeArea.top === 0);
  check('tiny viewport still keeps minimum touch target',
    hudLayoutPolicy({ viewportWidth: 200, viewportHeight: 300 }).buttonSizePx
      >= DEFAULT_CONFIG.minTouchTargetPx);
}

// ── WebGL 실패 분리 ──────────────────────────────────────────────
{
  let s = createMobileTouchHudState({ qualityTier: 'medium' });
  s = down(s, 1, joy, 0, { dx: 1, dy: 0 }).state;
  s = down(s, 2, skill, 10).state;
  const joyBefore = { ...s.joystick };
  const failR = ev(s, { type: 'webgl_failure', kind: 'context_lost', nowMs: 100 });
  s = failR.state;
  check('webgl failure -> fallback2d, quality/touch/joystick untouched',
    s.renderMode === 'fallback2d' && s.qualityTier === 'medium'
    && eq(s.joystick, joyBefore) && s.pressed.skill1 === '2'
    && failR.result.actions[0].type === 'render_fallback'
    && validateMobileTouchHudState(s));
  const again = ev(s, { type: 'webgl_failure', kind: 'init_failed', nowMs: 110 });
  check('repeated failure idempotent (no double count)',
    again.result.reason === 'already_fallback' && again.state === s
    && s.webglFailures === 1);
  check('fps samples ignored in fallback (no quality drift)',
    ev(s, { type: 'fps_sample', fps: 5, nowMs: 120 }).result.reason === 'render_fallback'
    && s.qualityTier === 'medium');
  check('judgement/reward unchanged in fallback',
    evaluateJudgement({ distance: 1, range: 2, renderMode: s.renderMode }).hit
    && rewardForCompletion({
      baseReward: 500, elapsedMs: 10000, parMs: 20000, renderMode: s.renderMode,
    }) === rewardForCompletion({ baseReward: 500, elapsedMs: 10000, parMs: 20000 }));
  // 재시도 상한
  let r = ev(s, { type: 'webgl_retry', nowMs: 200 });
  check('retry requested once', r.result.accepted && r.state.webglRetries === 1);
  r = ev(r.state, { type: 'webgl_retry', nowMs: 210 });
  r = ev(r.state, { type: 'webgl_retry', nowMs: 220 });
  check('retry cap stops failure loop',
    !r.result.accepted && r.result.reason === 'retry_exhausted'
    && r.state.renderMode === 'fallback2d');
  const restored = ev(r.state, { type: 'webgl_restored', nowMs: 300 });
  check('restore returns webgl without auto quality upgrade',
    restored.state.renderMode === 'webgl' && restored.state.qualityTier === 'medium'
    && restored.state.webglRetries === 0);
  const noCanvas = ev(createMobileTouchHudState(), {
    type: 'webgl_failure', kind: 'unsupported', canvas2dAvailable: false, nowMs: 0,
  });
  check('no 2d canvas -> unavailable, still separated from quality',
    noCanvas.state.renderMode === 'unavailable'
    && noCanvas.state.qualityTier === 'high');
  check('retry/restore while webgl healthy rejected',
    ev(createMobileTouchHudState(), { type: 'webgl_retry', nowMs: 0 }).result.reason === 'already_webgl'
    && ev(createMobileTouchHudState(), { type: 'webgl_restored', nowMs: 0 }).result.reason === 'already_webgl');
}

// ── 결정론·무변경·잘못된 입력·복원 ──────────────────────────────
{
  const run = () => {
    let s = createMobileTouchHudState();
    s = down(s, 1, joy, 0, { dx: 0.8, dy: 0.2 }).state;
    s = ev(s, { type: 'pointermove', pointerId: 1, nowMs: 16, dx: 0.1, dy: 0 }).state;
    s = feedFps(s, 40, 100, 3).state;
    s = ev(s, { type: 'background', nowMs: 500 }).state;
    return s;
  };
  check('same event sequence -> identical state (deterministic)', eq(run(), run()));

  const frozen = deepFreeze(down(createMobileTouchHudState(), 1, joy, 0, { dx: 1, dy: 0 }).state);
  const moved = ev(frozen, { type: 'pointermove', pointerId: 1, nowMs: 16, dx: 0, dy: 1 });
  check('input state not mutated', moved.result.accepted && frozen.joystick.y === 0
    && moved.state.joystick.y > 0);

  const s = createMobileTouchHudState();
  const bad = [null, {}, { type: 'pointerdown' },
    { type: 'pointerdown', pointerId: 1, targets: joy }, // nowMs 없음
    { type: 'nope', nowMs: 0 },
    { type: 'fps_sample', fps: NaN, nowMs: 0 },
    { type: 'set_quality_override', tier: 'ultra', nowMs: 0 }];
  check('invalid events -> rejected, same state reference, no actions',
    bad.every(e => {
      const r = ev(s, e);
      return !r.result.accepted && r.state === s && r.result.actions.length === 0;
    }));

  // 저장→복원: 소유 관계 재구성, 중복 소유/백그라운드 잔재 제거
  let live = createMobileTouchHudState();
  live = down(live, 1, joy, 0, { dx: 1, dy: 0 }).state;
  live = down(live, 2, skill, 10).state;
  const restored = normalizeMobileTouchHudState(JSON.parse(JSON.stringify(live)));
  check('save/restore round-trip keeps ownership + joystick',
    validateMobileTouchHudState(restored) && restored.pressed.skill1 === '2'
    && restored.joystick.active && restored.joystick.x > 0);
  const corrupt = normalizeMobileTouchHudState({
    qualityTier: 'ultra', renderMode: 'x', backgrounded: true,
    activePointers: { 1: { pointerId: 1, controlId: 'skill1', kind: 'skill_button' } },
    pointerOrder: ['1'], pressed: { skill1: '1' },
    joystick: { pointerId: 1, x: 1, y: 0, magnitude: 1, active: true },
  });
  check('corrupt/backgrounded restore drops stale pointers',
    corrupt.qualityTier === 'high' && corrupt.renderMode === 'webgl'
    && corrupt.pointerOrder.length === 0 && corrupt.joystick.active === false
    && validateMobileTouchHudState(corrupt));
  check('normalize garbage -> fresh valid state',
    validateMobileTouchHudState(normalizeMobileTouchHudState(null))
    && validateMobileTouchHudState(normalizeMobileTouchHudState('x')));
  check('qualityProfile fallback for unknown tier',
    qualityProfile('ultra').tier === 'medium');
}

// ── 입력 세대: background 복귀 후 pointerId 재사용 (닷 #153) ─────
// 반례: down(7) -> background -> foreground -> down(7) 뒤에 세대 없는
// 옛 pointerup이 도착하면 새 누름이 tap이 되면 안 된다.
{
  const pressGen = r => r.result.actions.find(a => a.type === 'press').generation;
  const taps = r => r.result.actions.filter(a => a.type === 'tap').length;

  // 세대 없는 늦은 up/cancel/move는 새 누름에 영향 없음
  let s = createMobileTouchHudState();
  const first = down(s, 7, skill, 0); s = first.state;
  const gen1 = pressGen(first);
  s = ev(s, { type: 'background', nowMs: 50 }).state;
  check('background retires unended generation',
    eq(s.retiredPointers['7'], [gen1]) && validateMobileTouchHudState(s));
  s = ev(s, { type: 'foreground', nowMs: 1000 }).state;
  const second = down(s, 7, skill, 1100); s = second.state;
  const gen2 = pressGen(second);
  check('reused pointerId gets fresh generation, generationRequired set',
    second.result.accepted && gen2 > gen1
    && s.activePointers['7'].generationRequired === true);
  const lateUp = ev(s, { type: 'pointerup', pointerId: 7, nowMs: 1150 });
  check('generation-less late up creates no tap, press survives',
    !lateUp.result.accepted && lateUp.result.reason === 'generation_required'
    && taps(lateUp) === 0 && lateUp.state.pressed.skill1 === '7');
  const lateCancel = ev(s, { type: 'pointercancel', pointerId: 7, nowMs: 1160 });
  check('generation-less late cancel does not release new press',
    lateCancel.result.reason === 'generation_required'
    && lateCancel.state.pressed.skill1 === '7');
  const lateMove = ev(s, { type: 'pointermove', pointerId: 7, nowMs: 1170, inside: false });
  check('generation-less late move cannot slide off new press',
    lateMove.result.reason === 'generation_required'
    && lateMove.state.pressed.skill1 === '7');
  const genuine = ev(s, { type: 'pointerup', pointerId: 7, nowMs: 1200, generation: gen2 });
  check('genuine end with its generation taps exactly once',
    genuine.result.accepted && taps(genuine) === 1
    && genuine.result.actions.find(a => a.type === 'tap').generation === gen2
    && genuine.state.pressed.skill1 === undefined);
  check('extra generation-less up after genuine end taps nothing',
    taps(ev(genuine.state, { type: 'pointerup', pointerId: 7, nowMs: 1210 })) === 0);

  // 옛 세대를 실은 늦은 up/cancel/move도 새 누름에 영향 없음
  for (const lateType of ['pointerup', 'pointercancel']) {
    let t = down(createMobileTouchHudState(), 7, skill, 0).state;
    const g1 = t.activePointers['7'].generation;
    t = ev(t, { type: 'background', nowMs: 50 }).state;
    t = ev(t, { type: 'foreground', nowMs: 1000 }).state;
    t = down(t, 7, skill, 1100).state;
    const g2 = t.activePointers['7'].generation;
    const late = ev(t, { type: lateType, pointerId: 7, nowMs: 1150, generation: g1 });
    check(`late ${lateType} with old generation rejected, new press intact`,
      late.result.reason === 'stale_generation' && taps(late) === 0
      && late.state.pressed.skill1 === '7'
      && late.state.retiredPointers['7'] === undefined
      && late.state.activePointers['7'].generationRequired === false);
    const end = ev(late.state, { type: 'pointerup', pointerId: 7, nowMs: 1200, generation: g2 });
    check(`genuine up after late ${lateType} still taps once`,
      end.result.accepted && taps(end) === 1);
  }
  {
    let t = down(createMobileTouchHudState(), 7, skill, 0).state;
    const g1 = t.activePointers['7'].generation;
    t = ev(t, { type: 'blur', nowMs: 50 }).state;
    t = ev(t, { type: 'focus', nowMs: 1000 }).state;
    t = down(t, 7, skill, 1100).state;
    const lateMove2 = ev(t, {
      type: 'pointermove', pointerId: 7, nowMs: 1150, inside: false, generation: g1,
    });
    check('late move with old generation cannot slide off new press',
      lateMove2.result.reason === 'stale_generation'
      && lateMove2.state.pressed.skill1 === '7');
  }

  // 늦은 종료가 재사용 전에 도착하면 이후 세대 없는 종료도 허용
  {
    let t = down(createMobileTouchHudState(), 7, skill, 0).state;
    t = ev(t, { type: 'background', nowMs: 50 }).state;
    const late = ev(t, { type: 'pointerup', pointerId: 7, nowMs: 60 });
    check('late end before reuse consumed without tap',
      late.result.reason === 'unknown_pointer' && taps(late) === 0
      && late.state.retiredPointers['7'] === undefined);
    t = ev(late.state, { type: 'foreground', nowMs: 1000 }).state;
    t = down(t, 7, skill, 1100).state;
    check('no generationRequired once retired end observed',
      t.activePointers['7'].generationRequired === false);
    const end = ev(t, { type: 'pointerup', pointerId: 7, nowMs: 1150 });
    check('generation-less genuine up taps when unambiguous',
      end.result.accepted && taps(end) === 1);
  }

  // slide-off도 종료 미관측 강제 해제: 재사용 뒤 세대 없는 up은 tap 없음
  {
    let t = down(createMobileTouchHudState(), 7, skill, 0).state;
    const g1 = t.activePointers['7'].generation;
    t = ev(t, { type: 'pointermove', pointerId: 7, nowMs: 30, inside: false }).state;
    check('slide-off retires generation', eq(t.retiredPointers['7'], [g1]));
    t = down(t, 7, skill, 200).state;
    const g2 = t.activePointers['7'].generation;
    const late = ev(t, { type: 'pointerup', pointerId: 7, nowMs: 250 });
    check('generation-less up after slide-off reuse creates no tap',
      late.result.reason === 'generation_required' && taps(late) === 0
      && late.state.pressed.skill1 === '7');
    const end = ev(t, { type: 'pointerup', pointerId: 7, nowMs: 260, generation: g2 });
    check('genuine generation up after slide-off reuse taps once',
      end.result.accepted && taps(end) === 1);
  }

  // 조이스틱 재사용: 세대 없는 move/cancel이 새 조이스틱을 건드리지 않음
  {
    let t = down(createMobileTouchHudState(), 1, joy, 0, { dx: 1, dy: 0 }).state;
    t = ev(t, { type: 'background', nowMs: 50 }).state;
    t = ev(t, { type: 'foreground', nowMs: 1000 }).state;
    t = down(t, 1, joy, 1100, { dx: 0, dy: 0 }).state;
    const g2 = t.activePointers['1'].generation;
    const lateMove3 = ev(t, { type: 'pointermove', pointerId: 1, nowMs: 1150, dx: 1, dy: 0 });
    check('generation-less late move does not move reused joystick',
      lateMove3.result.reason === 'generation_required'
      && lateMove3.state.joystick.x === 0);
    const lateCancel2 = ev(t, { type: 'pointercancel', pointerId: 1, nowMs: 1160 });
    check('generation-less late cancel does not zero reused joystick',
      lateCancel2.result.reason === 'generation_required'
      && lateCancel2.state.joystick.active === true);
    const move = ev(t, {
      type: 'pointermove', pointerId: 1, nowMs: 1170, dx: 1, dy: 0, generation: g2,
    });
    check('genuine generation move drives reused joystick',
      move.result.accepted && move.state.joystick.x > 0);
  }

  // 저장/복원 뒤에도 세대 요구가 유지됨
  {
    let t = down(createMobileTouchHudState(), 7, skill, 0).state;
    t = ev(t, { type: 'background', nowMs: 50 }).state;
    t = ev(t, { type: 'foreground', nowMs: 1000 }).state;
    t = down(t, 7, skill, 1100).state;
    const restored2 = normalizeMobileTouchHudState(JSON.parse(JSON.stringify(t)));
    check('restore keeps generation + retired + requirement',
      validateMobileTouchHudState(restored2)
      && restored2.activePointers['7'].generation === t.activePointers['7'].generation
      && restored2.activePointers['7'].generationRequired === true
      && eq(restored2.retiredPointers, t.retiredPointers)
      && restored2.nextPointerGeneration === t.nextPointerGeneration);
    check('generation-less late up still blocked after restore',
      ev(restored2, { type: 'pointerup', pointerId: 7, nowMs: 1150 })
        .result.reason === 'generation_required');
  }
}

// ── 실제 이벤트 연결 어댑터: 원본 이벤트에 세대 유지 ─────────────
{
  // 가짜 이벤트 타깃: 브라우저처럼 세대 없는 원본 이벤트만 흘린다.
  const fakeTarget = () => {
    const listeners = new Map();
    return {
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
      emit(type, raw) { for (const fn of [...(listeners.get(type) || [])]) fn({ type, ...raw }); },
      listenerCount() {
        let n = 0; for (const set of listeners.values()) n += set.size; return n;
      },
    };
  };
  const harness = () => {
    let state = createMobileTouchHudState();
    const results = [];
    const dispatch = event => {
      const out = handleTouchHudEvent(state, event);
      state = out.state;
      results.push(out.result);
      return out;
    };
    return { dispatch, results, get state() { return state; } };
  };
  const tapCount = results => results
    .reduce((n, r) => n + r.actions.filter(a => a.type === 'tap').length, 0);

  // DOT 반례를 실제 연결로: 늦은 옛 up이 새 tap을 만들지 않음
  for (const lateType of ['pointerup', 'pointercancel']) {
    const h = harness();
    const target = fakeTarget();
    const { adapter, unbind } = bindTouchHudPointerEvents(target, {
      dispatch: h.dispatch, resolveTargets: () => skill,
    });
    target.emit('pointerdown', { pointerId: 7, timeStamp: 0 });
    adapter.handleLifecycle('background', 50);
    adapter.handleLifecycle('foreground', 1000);
    target.emit('pointerdown', { pointerId: 7, timeStamp: 1100 });
    check(`adapter: reused pointerId pressed (${lateType} case)`,
      h.state.pressed.skill1 === '7' && adapter.pendingCount(7) === 2);
    target.emit(lateType, { pointerId: 7, timeStamp: 1150 }); // 늦은 옛 종료
    check(`adapter: late ${lateType} stamped old generation, no tap/release`,
      h.results.at(-1).reason === 'stale_generation'
      && tapCount(h.results) === 0 && h.state.pressed.skill1 === '7');
    target.emit('pointerup', { pointerId: 7, timeStamp: 1200 }); // 진짜 종료
    check(`adapter: genuine up after late ${lateType} taps exactly once`,
      tapCount(h.results) === 1 && h.state.pressed.skill1 === undefined
      && adapter.pendingCount() === 0);
    unbind();
    check('adapter: unbind removes listeners', target.listenerCount() === 0);
    target.emit('pointerdown', { pointerId: 7, timeStamp: 2000 });
    check('adapter: no dispatch after unbind', h.state.pressed.skill1 === undefined);
  }

  // 정상 흐름 + 거부된 down의 종료가 다른 누름을 tap으로 만들지 않음
  {
    const h = harness();
    const adapter = createTouchHudPointerAdapter({
      dispatch: h.dispatch, resolveTargets: () => skill,
    });
    adapter.handlePointerEvent({ type: 'pointerdown', pointerId: 7, timeStamp: 0 });
    adapter.handlePointerEvent({ type: 'pointerup', pointerId: 7, timeStamp: 50 });
    check('adapter: normal down/up taps once', tapCount(h.results) === 1);
    // 디바운스 구간 재누름은 거부되지만 그 up이 tap을 만들면 안 됨
    adapter.handlePointerEvent({ type: 'pointerdown', pointerId: 7, timeStamp: 60 });
    adapter.handlePointerEvent({ type: 'pointerup', pointerId: 7, timeStamp: 70 });
    check('adapter: debounced press end creates no tap',
      tapCount(h.results) === 1 && adapter.pendingCount() === 0);
    adapter.handlePointerEvent({ type: 'pointerdown', pointerId: 7, timeStamp: 500 });
    adapter.handlePointerEvent({ type: 'pointercancel', pointerId: 7, timeStamp: 550 });
    check('adapter: genuine cancel releases without tap',
      tapCount(h.results) === 1 && h.state.pressed.skill1 === undefined);
  }

  // 옛 종료가 끝내 안 오면: 새 종료가 옛 세대로 소비돼 tap은 없지만,
  // 다음 down에서 남은 누름을 tap 없이 정리하고 자가복구한다.
  {
    const h = harness();
    const adapter = createTouchHudPointerAdapter({
      dispatch: h.dispatch, resolveTargets: () => skill,
    });
    adapter.handlePointerEvent({ type: 'pointerdown', pointerId: 7, timeStamp: 0 });
    adapter.handleLifecycle('background', 50);
    adapter.handleLifecycle('foreground', 1000);
    adapter.handlePointerEvent({ type: 'pointerdown', pointerId: 7, timeStamp: 1100 });
    adapter.handlePointerEvent({ type: 'pointerup', pointerId: 7, timeStamp: 1150 });
    check('adapter: ambiguous end never fabricates tap',
      tapCount(h.results) === 0 && h.state.pressed.skill1 === '7');
    adapter.handlePointerEvent({ type: 'pointerdown', pointerId: 7, timeStamp: 2000 });
    check('adapter: next down self-heals stuck press without tap',
      tapCount(h.results) === 0 && h.state.pressed.skill1 === '7'
      && adapter.pendingCount(7) === 1);
    adapter.handlePointerEvent({ type: 'pointerup', pointerId: 7, timeStamp: 2050 });
    check('adapter: healed press taps once on genuine up',
      tapCount(h.results) === 1 && h.state.pressed.skill1 === undefined
      && adapter.pendingCount() === 0);
  }
}

console.log(`mobile_touch_hud_policy: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
