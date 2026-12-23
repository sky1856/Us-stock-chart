// test_device_qa_autoplay_v1.mjs — 《다크 솔트》 실기기 자동플레이 하네스 v1.0 QA
// 실행: node --experimental-detect-module medieval-guild/qa/test_device_qa_autoplay_v1.mjs
//
//  · OFF zero-hook: ?autoplay=1 미지정 · force 없음 → install null(전역·리스너·타이머 없음) · 훅 단독 시 자동플레이 로더 미호출
//  · 정상 완주: 항상 fresh state(TITLE) → START_GAME → ENTER_DUNGEON village → DUNGEON_WARP 1층 → setMove/cast/dodge/potion → setAutoHunt
//      각 step은 실제 엔진 반환·state 변화를 receiptId로 확인한 pass만 기록 · 가짜 텔레포트/가짜 피해/치트 API 호출 0
//  · 정직 분류: 실패(fail) / 타임아웃(timeout) / 취소(cancelled) / 핸들러 예외(unknown) → status:'failed'|'cancelled' (pass 위장 금지)
//  · 중복 start/cancel 멱등성 · 취소 후 재시작 · #630 시나리오 수명주기(plan id/순서/타임아웃 소스 동결)
//  · 저장 격리: 실행 중 SAVE_KEY 쓰기 → 임시 키 우회 · 종료 시 원본 슬롯 복구 + 이전 state 복원(멱등)
//  · #635 훅 결합: ?devqa=1&autoplay=1 자동 시작 · 배지 [자동 테스트 시작/중단] 버튼 · 훅 보고서 autoplayReport 첨부 · 결합 export
//      (darksalt.devqa.combined.v1 · provenance → MUSE captureIdentityFromProvenance 입력 모양 · MUSE #638 normalizeAutoplay 필드 계약)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  AUTOPLAY_SCHEMA, AUTOPLAY_COMBINED_SCHEMA, AUTOPLAY_MODULE_ID, AUTOPLAY_VERSION, AUTOPLAY_SCENARIO_ID, AUTOPLAY_PLAN,
  AUTOPLAY_STEP_OUTCOMES, AUTOPLAY_STATUSES, isAutoplayRequested, createDeviceQaAutoplay, createSaveIsolation, installDeviceQaAutoplay,
} from '../src/dungeon/device_qa_autoplay_v1.js';
import {
  createDeviceQaHook, installDeviceQaHook, DEVQA_REPORT_SCHEMA, DEVQA_HOOK_ID,
} from '../src/dungeon/device_qa_hook_v1.js';

let checks = 0;
const eq = (a, b, msg) => { assert.equal(a, b, msg); checks++; };
const ok = (v, msg) => { assert.ok(v, msg); checks++; };
const matured = (v) => typeof v === 'boolean' || typeof v === 'number' || typeof v === 'string' || v === null;

// 실데이터 ctx — install 경로의 기본 fresh state(createInitialState(seed, __SW.ctx))를 실제로 돌린다.
const DATA_DIR = new URL('../data/', import.meta.url);
const balance = JSON.parse(fs.readFileSync(new URL('balance.json', DATA_DIR), 'utf8'));
const content = JSON.parse(fs.readFileSync(new URL('content.json', DATA_DIR), 'utf8'));
const CTX = { B: balance._, C: content };

/* ─────────────────────────────────────────────────────────────
 * 가짜 게임 — 실제 게임 API(__SW.dispatch / 엔진 setMove·cast·dodge·setAutoHunt·debug·playerPos)와 같은 모양.
 * 어떤 치트 메서드(텔레포트·직접 피해·직접 처치)도 두지 않는다. 모든 피해/처치는 cast/autoHunt 경로에서만 발생.
 * ───────────────────────────────────────────────────────────── */
function createFakeGame(opts = {}) {
  let state = { phase: 'TITLE', seed: 1, rpg: { dungeon: { activeRun: null, runs: 0 }, guild: {} }, __fresh: true };
  const store = {
    get state() { return state; },
    set(n) { state = n; store.sets = (store.sets || 0) + 1; },
  };
  let time = 0;
  let floor = -1, active = false, died = false;
  let player = { x: 0, z: 12.3 };
  let hp = 100, maxHp = 100, mp = 30, maxMp = 30;
  let potions = { hp: 4, mp: 4 };
  let cds = {};
  let joy = { x: 0, z: 0 };
  let rolling = false, rollUntil = 0, dodgeReadyAt = 0, invulnUntil = 0;
  let autoHunt = false;
  let enemies = [];
  let seq = 0, killSeq = 0;
  const counts = { dispatch: {}, cast: {}, dodge: 0, setMove: 0, autoHunt: 0, debug: 0 };

  function run() { return state && state.rpg && state.rpg.dungeon ? state.rpg.dungeon.activeRun : null; }
  function mkEnemy(x, z) {
    seq += 1;
    return { id: seq, type: 'skeleton_warrior', x, z, hp: opts.enemyHp || 60, maxHp: opts.enemyHp || 60, alive: true, nextHitAt: 0 };
  }
  function setFloor(f) {
    floor = f; active = f >= 0;
    cds = {}; joy = { x: 0, z: 0 }; rolling = false; rollUntil = 0; dodgeReadyAt = 0; invulnUntil = 0; autoHunt = false; died = false;
    if (f === 0) { player = { x: 0, z: 12.3 }; enemies = []; hp = maxHp; mp = maxMp; }
    else if (f === 1) {
      player = { x: 0, z: opts.playerStartZ != null ? opts.playerStartZ : 15.5 };
      enemies = opts.noEnemies ? [] : [mkEnemy(-5.8, 7.2), mkEnemy(6.0, 6.8), mkEnemy(-11.5, 8.4), mkEnemy(12.5, 7.9)];
    } else { player = { x: 0, z: 0 }; enemies = opts.noEnemies ? [] : [mkEnemy(3, 0)]; }
  }
  function nearest() {
    let best = null, bd = Infinity;
    for (const e of enemies) {
      if (!e.alive) continue;
      const d = Math.hypot(e.x - player.x, e.z - player.z);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }
  function damageNearest(kind) {
    const t = nearest();
    if (!t) return false;
    const d = Math.hypot(t.x - player.x, t.z - player.z);
    if (d > (opts.cheatRange ? 999 : 3.2)) return false;
    t.hp -= (kind === 'attack' ? 30 : 30);
    if (t.hp <= 0) {
      t.alive = false; killSeq += 1;
      dispatch({ type: 'DUNGEON_KILL', enemyType: t.type, killId: 'k' + killSeq });
    }
    return true;
  }
  function dispatch(intent) {
    if (!intent || typeof intent.type !== 'string') return false;
    counts.dispatch[intent.type] = (counts.dispatch[intent.type] || 0) + 1;
    let r = true;
    switch (intent.type) {
      case 'START_GAME': if (state.phase !== 'TITLE') r = false; else state.phase = 'HUB'; break;
      case 'ENTER_DUNGEON': {
        if (intent.village !== true || state.phase !== 'HUB') { r = false; break; }
        state.phase = 'DUNGEON';
        state.rpg.dungeon.runs = (state.rpg.dungeon.runs || 0) + 1;
        state.rpg.dungeon.activeRun = {
          id: 'run-' + state.seed + '-' + state.rpg.dungeon.runs, floor: opts.villageFloor != null ? opts.villageFloor : 0,
          killed: 0, kills: {}, potionsUsed: 0, hitsTaken: 0, floorCleared: false, victory: false, defeated: false,
        };
        setFloor(state.rpg.dungeon.activeRun.floor);
        break;
      }
      case 'DUNGEON_WARP': {
        const rr = run();
        if (!rr || state.phase !== 'DUNGEON' || opts.warpReject) { r = false; break; }
        rr.floor = Number(intent.floor) || 1; rr.killed = 0; rr.kills = {}; rr.potionsUsed = 0; rr.hitsTaken = 0; rr.floorCleared = false;
        setFloor(rr.floor);
        break;
      }
      case 'DUNGEON_KILL': { const rr = run(); if (!rr) { r = false; break; } rr.killed += 1; rr.kills[intent.enemyType] = (rr.kills[intent.enemyType] || 0) + 1; break; }
      case 'DUNGEON_POTION_USED': { const rr = run(); if (!rr) { r = false; break; } rr.potionsUsed += 1; break; }
      case 'DUNGEON_HIT': { const rr = run(); if (rr) rr.hitsTaken += 1; break; }
      case 'DUNGEON_DEFEAT': break;
      default: break;
    }
    if (typeof opts.persist === 'function') { try { opts.persist(state); } catch { /* noop */ } }
    return r;
  }
  const engine = {
    get active() { return active; },
    playerPos() { return { x: +player.x.toFixed(2), z: +player.z.toFixed(2) }; },
    setMove(x, z) { counts.setMove += 1; joy = { x: Number(x) || 0, z: Number(z) || 0 }; },
    setAutoHunt(v) { counts.autoHunt += 1; autoHunt = !!v && floor >= 1 && !opts.blockAutoHunt; return autoHunt; },
    isAutoHunt() { return autoHunt; },
    cast(id) {
      counts.cast[id] = (counts.cast[id] || 0) + 1;
      if (floor < 0 || state.phase !== 'DUNGEON') return { ok: false, reason: 'inactive' };
      if (died) return { ok: false, reason: 'frozen' };
      if (opts.rejectCasts) return { ok: false, reason: 'cooldown' };
      if (id === 'potion_hp' || id === 'potion_mp') {
        if (id === 'potion_hp' && hp >= maxHp) return { ok: false, reason: 'full' };
        if (potions.hp <= 0) return { ok: false, reason: 'empty' };
        potions.hp -= 1; hp = Math.min(maxHp, hp + 40);
        dispatch({ type: 'DUNGEON_POTION_USED' });
        return { ok: true, skill: { id } };
      }
      if (typeof cds[id] === 'number' && cds[id] > time) return { ok: false, reason: 'cooldown' };
      if (id === 'attack') { cds.attack = time + 0.5; damageNearest('attack'); return { ok: true, skill: { id: 'attack' } }; }
      if (id === 'whirlwind' || id === 'smash' || id === 'charge') {
        if (opts.blockSkills) return { ok: false, reason: 'mana' };
        if (mp < 10) return { ok: false, reason: 'mana' };
        mp -= 10; cds[id] = time + 5; damageNearest(id);
        return { ok: true, skill: { id } };
      }
      return { ok: false, reason: 'unknown' };
    },
    dodge() {
      counts.dodge += 1;
      if (opts.dodgeThrows) throw new Error('boom-dodge');
      if (died || opts.noDodge) return false;
      if (time < dodgeReadyAt) return false;
      dodgeReadyAt = time + 1.5; invulnUntil = time + 0.44; rolling = true; rollUntil = time + 0.3;
      return true;
    },
    debug() {
      counts.debug += 1;
      const rr = run();
      return {
        active: active && state.phase === 'DUNGEON', frozen: !!opts.frozen, died, floor, floorId: floor === 0 ? 'village' : 'crypt',
        heroClass: 'warrior', classSkills: ['whirlwind', 'smash', 'charge'], time: +time.toFixed(2),
        player: { x: +player.x.toFixed(2), z: +player.z.toFixed(2), hp, maxHp, mp: Math.round(mp), maxMp },
        rt: { cds: { ...cds }, potions: { ...potions }, buffLeft: 0, shield: 0, hp, mp: Math.round(mp), maxHp },
        enemies: (opts.poisonEnemies && floor === 1)
          ? [{ id: 999, type: 'poison', x: 0, z: 0, hp: 1, maxHp: 1, get alive() { throw new Error('boom-enemy'); } }]
          : enemies.map((e) => ({ id: e.id, type: e.type, x: +e.x.toFixed(2), z: +e.z.toFixed(2), hp: e.hp, maxHp: e.maxHp, alive: e.alive })),
        alive: enemies.filter((e) => e.alive).length, total: enemies.length,
        auto: { on: autoHunt }, rolling, dodgeReady: +Math.max(0, dodgeReadyAt - time).toFixed(2), invuln: +Math.max(0, invulnUntil - time).toFixed(2),
        telemetry: { potionsUsed: rr ? rr.potionsUsed : 0, hitsTaken: rr ? rr.hitsTaken : 0 },
      };
    },
  };
  function advance(ms) {
    const dt = ms / 1000;
    time += dt;
    if (rolling && time >= rollUntil) rolling = false;
    if (floor < 0 || !active) return;
    const m = Math.hypot(joy.x, joy.z);
    if (m > 0.01 && !opts.neverMove) {
      const sp = opts.moveSpeed || 6;
      player.x += joy.x * sp * dt; player.z += joy.z * sp * dt;
      if (floor === 0) player.x = Math.max(-10, Math.min(10, player.x));
    }
    if (floor >= 1 && !died && !opts.enemiesNeverHit) {
      for (const en of enemies) {
        if (!en.alive) continue;
        const d = Math.hypot(en.x - player.x, en.z - player.z);
        if (d <= 2.4 && time >= en.nextHitAt) {
          en.nextHitAt = time + 1.0;
          if (opts.dieOnHit) { hp = 0; died = true; dispatch({ type: 'DUNGEON_DEFEAT' }); break; }
          hp = Math.max(1, hp - 8);
          dispatch({ type: 'DUNGEON_HIT' });
        }
      }
    }
    if (autoHunt && !died && !opts.noAutoKill) {
      const t = nearest();
      if (t) {
        const d = Math.hypot(t.x - player.x, t.z - player.z);
        if (d > 1.8) { player.x += ((t.x - player.x) / d) * 5 * dt; player.z += ((t.z - player.z) / d) * 5 * dt; }
        else engine.cast('attack');
      }
    }
    if (mp < maxMp) mp = Math.min(maxMp, mp + 3.2 * dt);
  }
  function createFreshState(seed) {
    return { phase: 'TITLE', seed, rpg: { dungeon: { activeRun: null, runs: 0 }, guild: {} }, __fresh: true };
  }
  return {
    getState: () => state,
    dispatch,
    getEngine: () => engine,
    getStore: () => store,
    getCtx: () => CTX,
    createFreshState,
    advance,
    counts,
    store,
    engine,
  };
}

function drive(ap, game, nowRef, { maxLoops = 600, stepMs = 100, onLoop } = {}) {
  let n = 0;
  while (ap.running && n < maxLoops) {
    nowRef.t += stepMs;
    game.advance(stepMs);
    ap.tick();
    n += 1;
    if (typeof onLoop === 'function') onLoop(n);
  }
  return n;
}

function assertReportShape(rep) {
  eq(rep.schema, AUTOPLAY_SCHEMA);
  ok(AUTOPLAY_STATUSES.includes(rep.status), 'status in enum: ' + rep.status);
  eq(typeof rep.cancelled, 'boolean');
  eq(typeof rep.durationMs, 'number');
  ok(rep.durationMs >= 0);
  eq(rep.attested, false); eq(rep.finalPass, false); eq(rep.mergeAllowed, false); eq(rep.authorized, false);
  ok(Array.isArray(rep.steps) && rep.steps.length <= 128);
  for (let i = 0; i < rep.steps.length; i++) {
    const s = rep.steps[i];
    // MUSE #638 normalizeAutoplay가 own() data property만 읽는다 — getter 아님 확인
    const d = Object.getOwnPropertyDescriptor(s, 'outcome');
    ok(d && Object.hasOwn(d, 'value'), 'outcome own data prop');
    eq(s.index, i);
    ok(typeof s.id === 'string' && s.id.length > 0 && s.id.length <= 128);
    ok(AUTOPLAY_STEP_OUTCOMES.includes(s.outcome), 'step outcome enum: ' + s.outcome);
    ok(matured(s.receiptId));
    ok(matured(s.reason));
    ok(typeof s.startedAtMs === 'number' && typeof s.endedAtMs === 'number');
    ok(s.endedAtMs >= s.startedAtMs);
    eq(s.required, true);
    if (s.outcome === 'pass') { ok(typeof s.receiptId === 'string' && s.receiptId.length > 0, 'pass step must carry receiptId'); }
    if (s.outcome === 'fail' || s.outcome === 'timeout' || s.outcome === 'cancelled') { ok(typeof s.reason === 'string' && s.reason.length > 0, 'non-pass carries reason'); }
  }
  const sum = rep.summary;
  eq(sum.steps, rep.steps.length);
  for (const k of ['pass', 'fail', 'unknown', 'timeout', 'cancelled']) {
    eq(sum[k], rep.steps.filter((s) => s.outcome === k).length, 'summary.' + k);
  }
  ok(typeof rep.runId === 'string' && rep.runId.length <= 128);
  if (rep.attemptId !== null) ok(typeof rep.attemptId === 'string' && rep.attemptId.length <= 128);
  ok(rep.buildId === null || (typeof rep.buildId === 'string' && rep.buildId.length <= 128));
  ok(rep.deviceId === null || (typeof rep.deviceId === 'string' && rep.deviceId.length <= 128));
  eq(rep.scenarioId, AUTOPLAY_SCENARIO_ID);
  // 직렬화 가능(JSON 첨부용)
  const round = JSON.parse(JSON.stringify(rep));
  eq(round.schema, AUTOPLAY_SCHEMA);
}

/* ─────────────────────────────────────────────────────────────
 * 0) 게이트 · OFF zero-overhead · 정적 계약
 * ───────────────────────────────────────────────────────────── */
eq(isAutoplayRequested(''), false);
eq(isAutoplayRequested('?devqa=1'), false);
eq(isAutoplayRequested('?autoplay=0'), false);
eq(isAutoplayRequested('?autoplay=1'), true);
eq(isAutoplayRequested('?devqa=1&autoplay=1'), true);
eq(isAutoplayRequested('?v=90&devqa=1&autoplay=1'), true);
{
  const env = { location: { search: '?devqa=1' } };
  const r = installDeviceQaAutoplay(env, { search: '?devqa=1' });
  eq(r, null);
  eq(Object.prototype.hasOwnProperty.call(env, '__DARKSALT_DEVQA_AUTOPLAY__'), false);
  const r2 = installDeviceQaAutoplay({}, { search: '' });
  eq(r2, null);
  // ?autoplay=1 이면 설치(force 없이)
  const game = createFakeGame();
  const envOn = { location: { search: '?devqa=1&autoplay=1' } };
  const ap = installDeviceQaAutoplay(envOn, { search: '?devqa=1&autoplay=1', game, hook: null, isolation: null, createFreshState: (seed) => game.createFreshState(seed), now: undefined });
  ok(ap && typeof ap.start === 'function' && typeof ap.cancel === 'function' && typeof ap.getReport === 'function' && typeof ap.exportCombinedReportJson === 'function');
  eq(envOn.__DARKSALT_DEVQA_AUTOPLAY__, ap);
  // 같은 env 재설치 → 같은 인스턴스(멱등)
  eq(installDeviceQaAutoplay(envOn, { search: '?devqa=1&autoplay=1', game }), ap);
  ap.destroy();
  eq(Object.prototype.hasOwnProperty.call(envOn, '__DARKSALT_DEVQA_AUTOPLAY__'), false);
  // 정적 계약: 훅은 자동플레이를 동적 import로만 연결(정적 import 없음) · main.js 무수정(자동플레이 미언급)
  const hookSrc = fs.readFileSync(new URL('../src/dungeon/device_qa_hook_v1.js', import.meta.url), 'utf8');
  ok(hookSrc.includes("import('./device_qa_autoplay_v1.js')"));
  ok(!/^import[^\n]*device_qa_autoplay_v1/m.test(hookSrc));
  const mainSrc = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  ok(!mainSrc.includes('autoplay'));
  ok(!mainSrc.includes('device_qa_autoplay'));
  eq(AUTOPLAY_MODULE_ID, 'darksalt_device_qa_autoplay_v1');
  eq(AUTOPLAY_VERSION, '1.0.0');
  eq(AUTOPLAY_PLAN.length, 11);
  eq(AUTOPLAY_PLAN.map((p) => p.id).join(','), 'world-ready,start,enter-village,village-move,enter-floor-1,move,attack,skill,potion,dodge,auto-combat');
  ok(AUTOPLAY_PLAN.every((p) => p.timeoutMs > 0 && Number.isSafeInteger(p.timeoutMs)));
}

/* ─────────────────────────────────────────────────────────────
 * 1) 정상 완주 — 실제 경로·receipt·fresh state·이전 state 복원
 * ───────────────────────────────────────────────────────────── */
{
  const game = createFakeGame();
  // 사용자 진행 상태를 흉내: pre-run 스냅샷이 복원되어야 한다
  const userState = { phase: 'HUB', seed: 5, silver: 777, rpg: { dungeon: { activeRun: null, runs: 3 }, guild: {} }, __user: true };
  game.store.set(userState);
  const nowRef = { t: 1000 };
  const ap = createDeviceQaAutoplay({}, {
    game, hook: null, now: () => nowRef.t, isolation: null,
    createFreshState: (seed) => game.createFreshState(seed), seed: 7,
  });
  const idle = ap.getReport();
  eq(idle.status, 'idle'); eq(idle.steps.length, 0); eq(idle.cancelled, false);
  assertReportShape(idle);

  const st = ap.start();
  eq(st.started, true); eq(st.alreadyRunning, false);
  ok(/^autoplay-1-7$/.test(st.attemptId));
  eq(ap.status, 'running');
  // 중복 start 멱등 — 새 attempting/새 fresh state 없음
  const setsAfterStart = game.store.sets;
  const st2 = ap.start();
  eq(st2.started, false); eq(st2.alreadyRunning, true); eq(st2.attemptId, st.attemptId);
  eq(game.store.sets, setsAfterStart);
  eq(game.getState().__fresh, true); // fresh state로 교체됨
  eq(game.getState().phase, 'TITLE');

  const loops = drive(ap, game, nowRef, { maxLoops: 600, stepMs: 100 });
  ok(loops < 600, 'completed within loop budget (loops=' + loops + ')');
  const rep = ap.getReport();
  assertReportShape(rep);
  eq(rep.status, 'completed');
  eq(rep.cancelled, false);
  eq(rep.endReason, 'all-steps-passed');
  eq(rep.steps.length, AUTOPLAY_PLAN.length);
  eq(rep.steps.map((s) => s.id).join(','), AUTOPLAY_PLAN.map((p) => p.id).join(','));
  ok(rep.steps.every((s) => s.outcome === 'pass'));
  ok(rep.steps.every((s) => typeof s.receiptId === 'string' && s.receiptId.startsWith('rcpt:')));
  eq(rep.summary.pass, AUTOPLAY_PLAN.length);
  eq(rep.summary.fail, 0); eq(rep.summary.timeout, 0); eq(rep.summary.cancelled, 0); eq(rep.summary.unknown, 0);
  ok(rep.durationMs > 0);
  eq(rep.rawCaptureRef, null);
  ok(rep.isolation && rep.isolation.freshState === true && rep.isolation.seed === 7);
  // 경로 확인 — 정식 FSM intent · 엔진 입력 API
  ok(game.counts.dispatch.START_GAME >= 1);
  ok(game.counts.dispatch.ENTER_DUNGEON >= 1);
  ok(game.counts.dispatch.DUNGEON_WARP >= 1);
  ok(game.counts.dispatch.DUNGEON_HIT >= 1);
  ok(game.counts.dispatch.DUNGEON_POTION_USED >= 1);
  ok(game.counts.dispatch.DUNGEON_KILL >= 1);
  ok(game.counts.cast.attack >= 1 && game.counts.cast.potion_hp >= 1);
  ok(game.counts.dodge >= 1 && game.counts.autoHunt >= 1);
  // receipt가 실제 근거를 담는다
  ok(rep.steps.find((s) => s.id === 'village-move').receiptId.includes('input:setMove'));
  ok(rep.steps.find((s) => s.id === 'attack').receiptId.includes('engine.cast=ok'));
  ok(rep.steps.find((s) => s.id === 'skill').receiptId.includes('engine.cast='));
  ok(rep.steps.find((s) => s.id === 'potion').receiptId.includes('potions.hp='));
  ok(rep.steps.find((s) => s.id === 'dodge').receiptId.includes('engine.dodge=ok'));
  ok(rep.steps.find((s) => s.id === 'auto-combat').receiptId.includes('fsm:DUNGEON_KILL'));
  // 완료 후 running false (이전 state 복원은 저장 격리와 함께 §6에서 검증)
  eq(ap.running, false);
  // 완료 후 tick은 no-op
  const before = JSON.stringify(ap.getReport().steps);
  nowRef.t += 500; game.advance(500); ap.tick();
  eq(JSON.stringify(ap.getReport().steps), before);
  // 완료 후 재시작 가능(새 attempt)
  const st3 = ap.start();
  ok(st3.started === true && /^autoplay-2-7$/.test(st3.attemptId));
  ok(ap.cancel('stop-restart') === true);
  eq(ap.getReport().status, 'cancelled');
}

/* ─────────────────────────────────────────────────────────────
 * 2) 정직 분류 — 실패(player-defeated) → status:'failed' · endReason:'step-fail'
 * ───────────────────────────────────────────────────────────── */
{
  const game = createFakeGame({ dieOnHit: true });
  const nowRef = { t: 500 };
  const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: null, createFreshState: (seed) => game.createFreshState(seed), seed: 11 });
  ap.start();
  drive(ap, game, nowRef, { maxLoops: 400 });
  const rep = ap.getReport();
  assertReportShape(rep);
  eq(rep.status, 'failed');
  eq(rep.cancelled, false);
  eq(rep.endReason, 'step-fail');
  const last = rep.steps[rep.steps.length - 1];
  ok(last.outcome === 'fail', 'failing step outcome fail: ' + last.outcome);
  ok(last.reason.includes('player-defeated'), 'reason: ' + last.reason);
  eq(last.receiptId, null);
  ok(rep.steps.length < AUTOPLAY_PLAN.length);
  ok(rep.steps.slice(0, -1).every((s) => s.outcome === 'pass'));
  eq(rep.summary.fail, 1);
  eq(ap.running, false);
  // 실패 후 tick no-op · cancel false
  const n = rep.steps.length;
  nowRef.t += 1000; game.advance(1000); ap.tick();
  eq(ap.getReport().steps.length, n);
  eq(ap.cancel(), false);
}

/* ─────────────────────────────────────────────────────────────
 * 3) 정직 분류 — 타임아웃(village-move: neverMove) → outcome:'timeout' · status:'failed' · endReason:'step-timeout'
 * ───────────────────────────────────────────────────────────── */
{
  const game = createFakeGame({ neverMove: true });
  const nowRef = { t: 0 };
  const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: null, createFreshState: (seed) => game.createFreshState(seed), seed: 3 });
  ap.start();
  const loops = drive(ap, game, nowRef, { maxLoops: 400, stepMs: 100 });
  const rep = ap.getReport();
  assertReportShape(rep);
  eq(rep.status, 'failed');
  eq(rep.endReason, 'step-timeout');
  eq(rep.cancelled, false);
  const last = rep.steps[rep.steps.length - 1];
  eq(last.id, 'village-move');
  eq(last.outcome, 'timeout');
  eq(last.reason, 'timeout');
  eq(last.receiptId, null);
  // 도달한 step 수: world-ready,start,enter-village,village-move(4)
  eq(rep.steps.length, 4);
  eq(rep.steps[0].outcome, 'pass'); eq(rep.steps[1].outcome, 'pass'); eq(rep.steps[2].outcome, 'pass');
  eq(rep.summary.timeout, 1); eq(rep.summary.pass, 3);
  ok(loops < 400);
  // timeout은 plan.timeoutMs(village-move=8000ms) 이상 경과 후에만
  ok(last.endedAtMs - last.startedAtMs >= 8000);
}

/* ─────────────────────────────────────────────────────────────
 * 4) 정직 분류 — 취소(cancel) · 취소 전/후 멱등성 · 취소 후 재시작
 * ───────────────────────────────────────────────────────────── */
{
  const game = createFakeGame();
  const nowRef = { t: 2000 };
  const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: null, createFreshState: (seed) => game.createFreshState(seed), seed: 21 });
  eq(ap.cancel(), false); // 시작 전 cancel → false(멱등)
  ap.start();
  const st = ap.start();
  eq(st.alreadyRunning, true); // 중복 start 멱등
  // 몇 틱 진행해 step이 실제로 진행 중(activeStepId 존재)일 때 취소
  let atCancel = 0;
  drive(ap, game, nowRef, {
    maxLoops: 300, stepMs: 100,
    onLoop: (n) => {
      if (!atCancel && n >= 4) {
        const snap = ap.getSnapshot();
        if (snap.running === true && typeof snap.activeStepId === 'string') {
          eq(ap.cancel('user-stop'), true);
          atCancel = n;
        }
      }
    },
  });
  ok(atCancel >= 4);
  const rep = ap.getReport();
  assertReportShape(rep);
  eq(rep.status, 'cancelled');
  eq(rep.cancelled, true);
  eq(rep.endReason, 'user-stop');
  const last = rep.steps[rep.steps.length - 1];
  eq(last.outcome, 'cancelled');
  eq(last.reason, 'user-stop');
  eq(last.receiptId, null);
  ok(rep.steps.slice(0, -1).every((s) => s.outcome === 'pass'));
  eq(rep.summary.cancelled, 1);
  eq(ap.running, false);
  // 중복 cancel → false · 기록 변화 없음 · 추가 tick no-op
  eq(ap.cancel(), false);
  eq(ap.cancel('again'), false);
  const n = rep.steps.length;
  nowRef.t += 500; game.advance(500); ap.tick();
  eq(ap.getReport().steps.length, n);
  eq(ap.getReport().status, 'cancelled');
  // 취소 후 재시작 → 완주 가능
  const again = ap.start();
  eq(again.started, true);
  drive(ap, game, nowRef, { maxLoops: 600, stepMs: 100 });
  eq(ap.getReport().status, 'completed');
  eq(ap.getReport().steps.length, AUTOPLAY_PLAN.length);
}

/* ─────────────────────────────────────────────────────────────
 * 5) 정직 분류 — 핸들러 예외(unknown) · receipt 없는 pass 강등(내부 불변식) · 상태 없음(start 거부)
 * ───────────────────────────────────────────────────────────── */
{
  const game = createFakeGame({ poisonEnemies: true }); // debug().enemies 원소 getter가 throw → step 핸들러 예외
  const nowRef = { t: 100 };
  const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: null, createFreshState: (seed) => game.createFreshState(seed), seed: 31 });
  ap.start();
  drive(ap, game, nowRef, { maxLoops: 400 });
  const rep = ap.getReport();
  assertReportShape(rep);
  eq(rep.status, 'failed');
  eq(rep.endReason, 'step-unknown');
  const last = rep.steps[rep.steps.length - 1];
  eq(last.id, 'enter-floor-1');
  eq(last.outcome, 'unknown');
  ok(last.reason.includes('handler-error') && last.reason.includes('boom-enemy'), 'reason: ' + last.reason);
  eq(last.receiptId, null);
  // 예외는 격리되어(tick 밖으로 안 던짐) 이후 tick이 no-op이고 게임은 죽지 않는다
  nowRef.t += 500; game.advance(500); ap.tick();
  eq(ap.getReport().status, 'failed');
  // 게임 API 없음 → start 거부
  const noGame = createDeviceQaAutoplay({}, { game: null, hook: null, now: () => 0 });
  const r = noGame.start();
  eq(r.started, false); eq(r.reason, 'game-api-unavailable');
  eq(noGame.getReport().status, 'idle');
  // 잘못된 상태(enter-village가 floor 2로 시작) → unexpected-floor fail(정직)
  const game2 = createFakeGame({ villageFloor: 2 });
  const nowRef2 = { t: 0 };
  const ap2 = createDeviceQaAutoplay({}, { game: game2, hook: null, now: () => nowRef2.t, isolation: null, createFreshState: (seed) => game2.createFreshState(seed), seed: 5 });
  ap2.start();
  drive(ap2, game2, nowRef2, { maxLoops: 200 });
  const rep2 = ap2.getReport();
  eq(rep2.status, 'failed'); eq(rep2.endReason, 'step-fail');
  const l2 = rep2.steps[rep2.steps.length - 1];
  eq(l2.id, 'enter-village'); ok(l2.reason.includes('unexpected-floor'));
}

/* ─────────────────────────────────────────────────────────────
 * 6) 저장 격리 — 실행 중 SAVE_KEY 쓰기 임시 키 우회 · 종료 시 원본 슬롯/이전 state 복구(멱등)
 * ───────────────────────────────────────────────────────────── */
function makeStorage(initial) {
  const m = new Map(Object.entries(initial || {}));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(String(k), String(v)); },
    removeItem: (k) => { m.delete(String(k)); },
    _map: m,
  };
}
{
  const SAVE_KEY = 'sw:save:v1';
  const ls = makeStorage({ [SAVE_KEY]: 'USER_SAVE', [SAVE_KEY + '.bak']: 'USER_BAK' });
  const env = { localStorage: ls };
  const iso = createSaveIsolation(env, { saveKey: SAVE_KEY });
  const store = { state: { phase: 'HUB', silver: 123 }, sets: 0, set(n) { this.state = n; this.sets += 1; } };
  const b = iso.begin(store, 99);
  eq(b.active, true); eq(b.redirectedWrites, true); eq(b.backupSaved, true);
  eq(ls.getItem(SAVE_KEY), 'USER_SAVE');
  // 실행 중 세이브 쓰기(SAVE_KEY) — 원본 슬롯 무변경, 임시 키로 우회
  ls.setItem(SAVE_KEY, 'TEST_STATE_1');
  ls.setItem(SAVE_KEY, 'TEST_STATE_2');
  ls.setItem(SAVE_KEY + '.bak', 'TEST_BAK');
  eq(ls.getItem(SAVE_KEY), 'USER_SAVE');
  eq(ls.getItem(SAVE_KEY + '.bak'), 'USER_BAK');
  eq(ls.getItem(SAVE_KEY + '.autoplay-temp'), 'TEST_STATE_2');
  // removeItem(SAVE_KEY)도 임시 키 삭제로 우회(원본 무변경)
  ls.removeItem(SAVE_KEY);
  eq(ls.getItem(SAVE_KEY), 'USER_SAVE');
  eq(ls.getItem(SAVE_KEY + '.autoplay-temp'), null);
  ls.setItem(SAVE_KEY, 'TEST_STATE_3');
  eq(ls.getItem(SAVE_KEY + '.autoplay-temp'), 'TEST_STATE_3');
  // 무관한 키는 그대로 통과
  ls.setItem('other:key', 'x'); eq(ls.getItem('other:key'), 'x');
  store.state = { phase: 'DUNGEON', silver: 999 };
  const e = iso.end(store);
  ok(e.backupRestored && e.priorStateRestored);
  eq(ls.getItem(SAVE_KEY), 'USER_SAVE');
  eq(ls.getItem(SAVE_KEY + '.bak'), 'USER_BAK');
  eq(ls.getItem(SAVE_KEY + '.autoplay-temp'), null);
  eq(store.state.silver, 123); eq(store.sets, 1);
  // end 멱등
  const e2 = iso.end(store);
  eq(store.sets, 1); ok(e2 && e2.active === false);
  // 패치 해제 확인 — 이후 SAVE_KEY 쓰기는 정상 동작
  ls.setItem(SAVE_KEY, 'POST_RUN_SAVE'); eq(ls.getItem(SAVE_KEY), 'POST_RUN_SAVE');
  // 원본이 없던 사용자 → end 후에도 비어 있어야 한다(테스트 데이터가 남지 않음)
  const lsEmpty = makeStorage({});
  const iso2 = createSaveIsolation({ localStorage: lsEmpty }, { saveKey: SAVE_KEY });
  iso2.begin({ state: null, set() {} }, 1);
  lsEmpty.setItem(SAVE_KEY, 'TEST');
  eq(lsEmpty.getItem(SAVE_KEY), null);
  iso2.end({ state: null, set() {} });
  eq(lsEmpty.getItem(SAVE_KEY), null);
  eq(lsEmpty.getItem(SAVE_KEY + '.bak'), null);
  eq(lsEmpty.getItem(SAVE_KEY + '.autoplay-temp'), null);
}
{
  // 자동플레이 실행에 격리 결합 — 실행 중 원본 슬롯 불변 · 종료 후 원본 복구
  const SAVE_KEY = 'sw:save:v1';
  const ls = makeStorage({ [SAVE_KEY]: 'USER_ORIGINAL' });
  const env = { localStorage: ls };
  const iso = createSaveIsolation(env, { saveKey: SAVE_KEY });
  const game = createFakeGame({ persist: (st) => { ls.setItem(SAVE_KEY, JSON.stringify({ phase: st.phase, seed: st.seed })); } });
  game.store.set({ phase: 'HUB', seed: 1, silver: 42, rpg: { dungeon: { activeRun: null, runs: 1 }, guild: {} }, __user: true });
  const nowRef = { t: 1000 };
  const ap = createDeviceQaAutoplay(env, {
    game, hook: null, now: () => nowRef.t, isolation: iso,
    createFreshState: (seed) => game.createFreshState(seed), seed: 77,
  });
  ap.start();
  let midChecked = 0;
  drive(ap, game, nowRef, {
    maxLoops: 600, stepMs: 100,
    onLoop: (n) => {
      if (n === 5) { eq(ls.getItem(SAVE_KEY), 'USER_ORIGINAL'); midChecked = 1; }
    },
  });
  eq(midChecked, 1);
  eq(ap.getReport().status, 'completed');
  eq(ls.getItem(SAVE_KEY), 'USER_ORIGINAL');
  eq(ls.getItem(SAVE_KEY + '.autoplay-temp'), null);
  eq(game.getState().__user, true); eq(game.getState().silver, 42);
  const isoInfo = ap.getReport().isolation;
  ok(isoInfo && isoInfo.freshState === true && isoInfo.backupRestored === true && isoInfo.priorStateRestored === true && isoInfo.redirectedWrites === true);
  ok(game.counts.dispatch.START_GAME >= 1);
}

/* ─────────────────────────────────────────────────────────────
 * 7) #635 훅 결합 — 실제 createDeviceQaHook(성공 endRender 프레임) + 자동플레이 → combined export
 * ───────────────────────────────────────────────────────────── */
function makeNode(tag) {
  const node = {
    tagName: String(tag).toUpperCase(), style: {}, attributes: {}, children: [], listeners: {},
    textContent: '', id: '', type: '', href: '', download: '', rel: '', value: '', isConnected: true, parentNode: null,
    setAttribute(k, v) { this.attributes[k] = String(v); if (k === 'id') this.id = String(v); },
    getAttribute(k) { return this.attributes[k] == null ? null : this.attributes[k]; },
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
    removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; return c; },
    remove() { if (this.parentNode && this.parentNode.removeChild) this.parentNode.removeChild(this); },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    removeEventListener(t, fn) { const a = this.listeners[t]; if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } },
    dispatch(t, ev = {}) { for (const fn of [...(this.listeners[t] || [])]) fn({ type: t, preventDefault() {}, ...ev }); },
    click() { this.clicks = (this.clicks || 0) + 1; for (const fn of [...(this.listeners.click || [])]) fn({ type: 'click', preventDefault() {} }); },
  };
  return node;
}
class FakeCanvas {
  constructor(id) { this.id = id; this.isConnected = true; this.listeners = {}; this.width = 844; this.height = 390; }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  removeEventListener(t, fn) { const a = this.listeners[t]; if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } }
  getContext() { return null; }
  getBoundingClientRect() { return { width: 844, height: 390 }; }
}
function makeHookEnv(opts = {}) {
  const env = {};
  env.window = env; env.self = env;
  env.navigator = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', maxTouchPoints: 5, platform: 'iPhone', language: 'ko-KR', hardwareConcurrency: 6 };
  const search = opts.search !== undefined ? opts.search : '?v=90&devqa=1';
  env.location = { search, href: 'https://sky1856.github.io/Us-stock-chart/medieval-guild/' + search };
  let now = 0;
  env.performance = { now: () => now };
  env.__advance = (ms) => { now += ms; };
  env.__getNow = () => now;
  env.innerWidth = 844; env.innerHeight = 390; env.devicePixelRatio = 3;
  let nextRafId = 1; const rafQueue = new Map();
  env.requestAnimationFrame = (cb) => { const id = nextRafId++; rafQueue.set(id, cb); return id; };
  env.cancelAnimationFrame = (id) => { rafQueue.delete(id); };
  env.__raf = { pending: () => rafQueue.size, step: () => { const items = [...rafQueue.entries()]; rafQueue.clear(); for (const [, cb] of items) cb(now); } };
  const docListeners = {};
  const elements = new Map();
  const body = makeNode('body');
  env.__created = [];
  const doc = {
    visibilityState: 'visible', body,
    addEventListener(t, fn) { (docListeners[t] = docListeners[t] || []).push(fn); },
    removeEventListener(t, fn) { const a = docListeners[t]; if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } },
    dispatch(t, ev = {}) { for (const fn of [...(docListeners[t] || [])]) fn({ type: t, preventDefault() {}, ...ev }); },
    getElementById(id) { return elements.get(id) || null; },
    querySelector() { return null; },
    createElement(tag) { const n = makeNode(tag); env.__created.push(n); return n; },
    execCommand() { return false; },
  };
  env.document = doc; env.__doc = doc; env.__docListeners = docListeners; env.__elements = elements;
  const canvas = new FakeCanvas(opts.canvasId || 'dungeonCanvas');
  elements.set(canvas.id, canvas); env.__canvas = canvas;
  const clip = { copied: null, writeText: async (t) => { clip.copied = t; } };
  env.navigator.clipboard = clip; env.__clip = clip;
  env.__downloads = [];
  env.URL = { createObjectURL: (b) => { const u = 'blob:fake-' + (env.__downloads.length + 1); env.__downloads.push({ url: u, blob: b }); return u; }, revokeObjectURL: () => {} };
  env.Blob = class FakeBlob { constructor(parts, o) { this.parts = parts; this.type = o && o.type; } };
  return env;
}
function gameRender(env, hook) {
  const ticket = hook.beginRender({ canvas: env.__canvas, gl: null, scenario: 'darksalt-dungeon' });
  hook.endRender(ticket, { success: true });
}
function attachGame(env, game) {
  env.__SW = {
    get state() { return game.getState(); },
    ctx: CTX,
    dispatch: (i) => game.dispatch(i),
    store: game.getStore(),
    get dungeon() { return game.getEngine(); },
  };
}
// MUSE #638 normalizeAutoplay 핵심 계약을 로컬에서 최소 재현(모듈은 MUSE Draft 브랜치에 있어 main에 없음)
function museNormalizeCheck(raw) {
  eq(raw.schema, 'darksalt.autoplay.report.v1');
  for (const k of ['attested', 'finalPass', 'mergeAllowed', 'authorized']) if (raw[k] !== undefined) eq(raw[k], false, 'claim ' + k);
  const str = (x) => typeof x === 'string' && x.length > 0 && x.length <= 128;
  for (const k of ['runId', 'attemptId', 'buildId', 'deviceId', 'scenarioId']) ok(raw[k] === null || raw[k] === undefined || str(raw[k]), 'identity ' + k);
  ok(Array.isArray(raw.steps) && raw.steps.length <= 128);
  const seen = new Set();
  for (let i = 0; i < raw.steps.length; i++) {
    const s = raw.steps[i];
    ok(str(s.id) && !seen.has(s.id)); seen.add(s.id);
    ok(Number.isSafeInteger(s.index) && s.index >= 0 && s.index < 128);
    ok(AUTOPLAY_STEP_OUTCOMES.includes(s.outcome));
    ok(s.receiptId === null || s.receiptId === undefined || str(s.receiptId));
    if (s.outcome === 'pass') ok(str(s.receiptId), 'MUSE: pass without receiptId is downgraded to unknown');
  }
  // index 연속(선행 누락 없음)
  for (let i = 0; i < raw.steps.length; i++) eq(raw.steps[i].index, i);
}
async function settle(ms = 15) { await new Promise((r) => setTimeout(r, ms)); }
{
  const env = makeHookEnv({ search: '?v=90&devqa=1' });
  const hook = installDeviceQaHook(env, { search: '?v=90&devqa=1', badge: false });
  ok(hook && hook.running === true);
  const game = createFakeGame();
  attachGame(env, game);
  const ap = createDeviceQaAutoplay(env, {
    game, hook, now: () => env.__getNow(), isolation: null,
    createFreshState: (seed) => game.createFreshState(seed), seed: 404,
  });
  eq(env.__DARKSALT_DEVQA_AUTOPLAY__, undefined);
  env.__DARKSALT_DEVQA_AUTOPLAY__ = ap; // installDeviceQaAutoplay가 하는 것과 같은 전역 노출(훅의 autoplayReport 첨부 경로)
  ap.start();
  let guard = 0;
  while (ap.running && guard < 600) {
    env.__advance(100);
    env.__raf.step();
    for (let k = 0; k < 6; k++) gameRender(env, hook); // 60fps 상당 성공 endRender 프레임
    game.advance(100);
    ap.tick();
    guard += 1;
  }
  ok(guard < 600);
  const hr = hook.getReport();
  eq(hr.schema, DEVQA_REPORT_SCHEMA);
  ok(hr.render.activeRenderFrames > 0, 'hook collected real successful endRender frames');
  ok(hr.frameTiming.session.samples > 0);
  ok(Array.isArray(hr.render.scenariosObserved) && hr.render.scenariosObserved.includes('darksalt-dungeon'));
  const rep = ap.getReport();
  eq(rep.status, 'completed');
  // #635 훅 보고서에 autoplayReport 첨부 + 신원(runId/buildId) 정합
  ok(hr.autoplayReport && hr.autoplayReport.schema === AUTOPLAY_SCHEMA);
  eq(hr.autoplayReport.status, 'completed');
  eq(hr.autoplayReport.steps.length, AUTOPLAY_PLAN.length);
  eq(rep.runId, hr.render.runId);
  eq(rep.buildId, hr.buildMeta.value);
  eq(rep.buildId, 'medieval-guild@v90');
  eq(hr.buildMeta.exact, false);
  // rawCaptureRef — #635 보고서 요약 참조
  ok(rep.rawCaptureRef && rep.rawCaptureRef.available === true);
  eq(rep.rawCaptureRef.kind, DEVQA_REPORT_SCHEMA);
  eq(rep.rawCaptureRef.hookId, DEVQA_HOOK_ID);
  eq(rep.rawCaptureRef.runId, hr.render.runId);
  eq(rep.rawCaptureRef.buildId, hr.buildMeta.value);
  eq(rep.rawCaptureRef.buildExact, false);
  eq(rep.rawCaptureRef.attested, false);
  ok(rep.rawCaptureRef.summary.activeRenderFrames > 0);
  ok(rep.rawCaptureRef.summary.samples > 0);
  museNormalizeCheck(rep);
  // 결합 export JSON
  const combined = JSON.parse(ap.exportCombinedReportJson());
  eq(combined.schema, AUTOPLAY_COMBINED_SCHEMA);
  eq(combined.attested, false); eq(combined.finalPass, false); eq(combined.mergeAllowed, false); eq(combined.authorized, false);
  eq(combined.autoplayReport.status, 'completed');
  eq(combined.devqaReport.schema, DEVQA_REPORT_SCHEMA);
  eq(combined.devqaReport.autoplayReport.status, 'completed');
  eq(combined.devqaReport.autoplayReport.steps.length, AUTOPLAY_PLAN.length);
  ok(combined.devqaReport.render.activeRenderFrames > 0);
  // provenance = MUSE captureIdentityFromProvenance 입력 모양 { render:{ runId }, build:{ value, exact } }
  eq(combined.provenance.render.runId, combined.devqaReport.render.runId);
  eq(combined.provenance.build.value, combined.devqaReport.buildMeta.value);
  eq(combined.provenance.build.exact, false);
  // MUSE 병합 판정 모사: identity 충돌 없음 · buildExact=false → linked-unverified 아님(정직하게 unlinked)
  const cap = combined.provenance;
  ok(combined.autoplayReport.runId === cap.render.runId);
  eq(combined.autoplayReport.buildId, cap.build.value);
  eq(cap.build.exact, false, 'build.exact는 host-reported 참고값이라 항상 false');
  hook.destroy();
}

/* ─────────────────────────────────────────────────────────────
 * 8) 훅 자동 시작 게이트 — ?devqa=1 단독은 로더 미호출 · ?devqa=1&autoplay=1 이면 실제 모듈 로드 후 자동 시작
 * ───────────────────────────────────────────────────────────── */
async function flush(times = 12) { for (let i = 0; i < times; i++) await Promise.resolve(); await settle(20); }
{
  // ?devqa=1 단독 → loadAutoplay 미호출(zero overhead)
  let loaderCalls = 0;
  const env = makeHookEnv({ search: '?devqa=1' });
  const game = createFakeGame(); attachGame(env, game);
  const hook = installDeviceQaHook(env, { search: '?devqa=1', badge: false, loadAutoplay: () => { loaderCalls += 1; return Promise.resolve(null); } });
  await flush();
  eq(loaderCalls, 0);
  eq(env.__DARKSALT_DEVQA_AUTOPLAY__, undefined);
  eq(hook.getReport().autoplayReport, undefined); // 자동플레이 미설치 → 훅 보고서 키 없음(기존 계약 유지)
  hook.destroy();

  // ?devqa=1&autoplay=1 → 실제 모듈 동적 로드 · force 설치 · 자동 시작
  const env2 = makeHookEnv({ search: '?v=90&devqa=1&autoplay=1' });
  const game2 = createFakeGame(); attachGame(env2, game2);
  const hook2 = installDeviceQaHook(env2, { search: '?v=90&devqa=1&autoplay=1', badge: false, loadAutoplay: () => import('../src/dungeon/device_qa_autoplay_v1.js') });
  await flush();
  const ap = env2.__DARKSALT_DEVQA_AUTOPLAY__;
  ok(ap && ap.running === true, 'auto-start via ?devqa=1&autoplay=1');
  // 기본 createFreshState가 실제 createInitialState(seed, __SW.ctx)로 fresh 임시 상태를 넣었다(원래 seed 1 → 새 seed)
  ok(game2.getState().seed !== 1, 'fresh state seeded via real createInitialState');
  eq(game2.getState().phase, 'TITLE');
  // 자동 시작된 하네스를 실제로 완주시킨다(install의 50ms 인터벌은 수동 tick과 병행 가능)
  let guard = 0;
  while (ap.running && guard < 600) {
    env2.__advance(100); env2.__raf.step();
    for (let k = 0; k < 3; k++) gameRender(env2, hook2);
    game2.advance(100);
    ap.tick();
    guard += 1;
  }
  ok(guard < 600);
  eq(ap.getReport().status, 'completed');
  eq(ap.getReport().steps.length, AUTOPLAY_PLAN.length);
  const hr2 = hook2.getReport();
  ok(hr2.autoplayReport && hr2.autoplayReport.status === 'completed');
  eq(hr2.autoplayReport.steps.length, AUTOPLAY_PLAN.length);
  museNormalizeCheck(ap.getReport());
  hook2.destroy();
}

/* ─────────────────────────────────────────────────────────────
 * 9) DEVQA 배지 [자동 테스트 시작/중단] 버튼 — 기존 4버튼 계약 유지 · 버튼으로 로드/시작/취소
 * ───────────────────────────────────────────────────────────── */
{
  const env = makeHookEnv({ search: '?v=90&devqa=1' });
  const game = createFakeGame(); attachGame(env, game);
  const hook = installDeviceQaHook(env, { search: '?v=90&devqa=1', loadAutoplay: () => import('../src/dungeon/device_qa_autoplay_v1.js') });
  eq(env.__DARKSALT_DEVQA_AUTOPLAY__, undefined); // 버튼 누르기 전에는 로드 안 함
  hook.toggleBadgePanel();
  const badge = env.__doc.body.children.find((n) => n.id === 'darksaltDevQaBadge');
  ok(badge && badge.children.length === 2);
  const panel = badge.children[1];
  const btns = panel.children[2];
  eq(btns.children.length, 4); // 기존 #635 배지 4버튼 계약 유지
  eq(btnLabels(btns), '복사,JSON 저장,리셋,숨기기');
  const autoRow = panel.children[4];
  ok(autoRow && autoRow.children.length === 2);
  eq(btnLabels(autoRow), '자동 테스트 시작,자동 테스트 중단');
  // [자동 테스트 시작] → 모듈 로드 · 설치 · 시작
  autoRow.children[0].click();
  await flush();
  const ap = env.__DARKSALT_DEVQA_AUTOPLAY__;
  ok(ap && ap.running === true, 'badge start button starts autoplay');
  // [자동 테스트 중단] → cancel → status:'cancelled'
  autoRow.children[1].click();
  eq(ap.running, false);
  eq(ap.getReport().status, 'cancelled');
  eq(ap.getReport().cancelled, true);
  // 중단 버튼 재클릭 → 무해(멱등)
  autoRow.children[1].click();
  eq(ap.getReport().status, 'cancelled');
  // 다시 시작 버튼 → 재시작 가능
  autoRow.children[0].click();
  await flush();
  ok(ap.running === true);
  ap.cancel('cleanup');
  hook.destroy();
}
function btnLabels(row) {
  return row.children.map((b) => b.textContent).join(',');
}

console.log('Device QA autoplay v1 QA ' + checks + ' PASS');
