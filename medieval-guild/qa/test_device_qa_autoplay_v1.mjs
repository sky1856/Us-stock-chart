// test_device_qa_autoplay_v1.mjs — 《다크 솔트》 실기기 자동플레이 하네스 v1.0 QA
// 실행: node --experimental-detect-module medieval-guild/qa/test_device_qa_autoplay_v1.mjs
//
//  · OFF zero-hook: ?autoplay=1 미지정 · force 없음 → install null(전역·리스너·타이머 없음) · 훅 단독 시 자동플레이 로더 미호출
//  · 정상 완주: 항상 fresh state(TITLE) → START_GAME → ENTER_DUNGEON village → DUNGEON_WARP 1층 → setMove/cast/dodge/potion → setAutoHunt
//      각 step은 실제 엔진 반환·state 변화를 receiptId로 확인한 pass만 기록 · 가짜 텔레포트/가짜 피해/치트 API 호출 0
//  · 정직 분류: 실패(fail) / 타임아웃(timeout) / 취소(cancelled) / 핸들러 예외(unknown) → status:'failed'|'cancelled' (pass 위장 금지)
//  · 중복 start/cancel 멱등성 · 취소 후 재시작 · #630 시나리오 수명주기(plan id/순서/타임아웃 소스 동결)
//  · 저장 격리(원본 localStorage 절대 무수정): save.js 명시적 테스트 backend 훅(메모리 Map)만 사용
//      실제 브라우저 Storage 상속 모의 + save.js 실제 쓰기 경로로 원본 ORIGINAL 100% 불변 검증
//      begin 실패/예외 → started:false · 입력 0회 · end 원복 실패 숨김 없음 · pagehide/visibilitychange 정리
//  · #635 훅 결합: ?devqa=1&autoplay=1 자동 시작 · 배지 [자동 테스트 시작/중단] 버튼 · 훅 보고서 autoplayReport 첨부 · 결합 export
//      (darksalt.devqa.combined.v1 · provenance → MUSE captureIdentityFromProvenance 입력 모양 · MUSE #638 normalizeAutoplay 필드 계약)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  AUTOPLAY_SCHEMA, AUTOPLAY_COMBINED_SCHEMA, AUTOPLAY_MODULE_ID, AUTOPLAY_VERSION, AUTOPLAY_SCENARIO_ID, AUTOPLAY_PLAN,
  AUTOPLAY_STEP_OUTCOMES, AUTOPLAY_STATUSES, AUTOPLAY_STAGE, AUTOPLAY_ALLOWED_OVERLAY_CLICKS, AUTOPLAY_BLOCKERS,
  AUTOPLAY_BEAT_CHOICE_BRANCHES, autoplayBeatChoiceSelector,
  isAutoplayRequested, createDeviceQaAutoplay, createSaveIsolation, installDeviceQaAutoplay,
} from '../src/dungeon/device_qa_autoplay_v1.js';
import {
  createDeviceQaHook, installDeviceQaHook, DEVQA_REPORT_SCHEMA, DEVQA_HOOK_ID,
} from '../src/dungeon/device_qa_hook_v1.js';
import * as Save from '../src/save.js';
import { createInitialState } from '../src/state.js';
import * as MuseAutoplay638 from './fixtures/muse638/device_qa_autoplay_v1.mjs';
import { normalizeAutoplay as normalizeAutoplayReal } from '../src/dungeon/device_qa_autoplay_v1.mjs';
import * as MuseReport638 from './fixtures/muse638/device_qa_report_v1.mjs';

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
          id: opts.runIdFixed || ('run-' + state.seed + '-' + state.rpg.dungeon.runs), floor: opts.villageFloor != null ? opts.villageFloor : 0,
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
    setMove(x, z) {
      counts.setMove += 1;
      if (opts.setMoveThrows) throw new Error('boom-setMove');
      if (opts.setMoveRejects && (Number(x) !== 0 || Number(z) !== 0)) return false;
      joy = { x: Number(x) || 0, z: Number(z) || 0 };
    },
    setAutoHunt(v) { counts.autoHunt += 1; autoHunt = !!v && floor >= 1 && !opts.blockAutoHunt; return autoHunt; },
    isAutoHunt() { return autoHunt; },
    cast(id) {
      counts.cast[id] = (counts.cast[id] || 0) + 1;
      if (opts.castThrows) throw new Error('boom-cast');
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
    // 반례: 마을 첫 방향(0.9,0.25)만 벽에 막힘 — 4방향 회전 후에만 움직인다.
    const villageFirstDirBlocked = opts.villageBlockFirstDir && floor === 0
      && Math.abs(joy.x - 0.9) < 1e-9 && Math.abs(joy.z - 0.25) < 1e-9;
    if (m > 0.01 && !opts.neverMove && !villageFirstDirBlocked) {
      const sp = opts.moveSpeed || 6;
      player.x += joy.x * sp * dt; player.z += joy.z * sp * dt;
      if (floor === 0) player.x = Math.max(-10, Math.min(10, player.x));
    }
    // 반례: 엔진이 프레임마다 이동 입력을 리셋 — check마다 재assert하지 않으면 마을 이동이 멈춘다.
    if (opts.resetMoveEachAdvance) joy = { x: 0, z: 0 };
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
    get lastInput() { return { x: joy.x, z: joy.z, autoHunt }; },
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
    // 구조화 before/after 필드 — receiptId 120자 truncate와 분리해 보존(DOT #8000145218 P1-③)
    for (const k of ['beforeRunId', 'afterRunId', 'beforePhase', 'afterPhase']) {
      ok(s[k] === null || (typeof s[k] === 'string' && s[k].length <= 128), 'step structured ' + k + ': ' + s[k]);
    }
    if (s.outcome === 'pass') {
      ok(typeof s.beforePhase === 'string' && s.beforePhase.length > 0, 'pass beforePhase present');
      ok(typeof s.afterPhase === 'string' && s.afterPhase.length > 0, 'pass afterPhase present');
    }
    ok(typeof s.startedAtMs === 'number' && typeof s.endedAtMs === 'number');
    ok(s.endedAtMs >= s.startedAtMs);
    eq(s.required, true);
    // diagnostics — 차단 원인 기록(판정 아님): checks/wall·sim/frozen/input/좌표/targetDist/blocker
    const dg = s.diagnostics;
    ok(dg && typeof dg === 'object' && !Array.isArray(dg), s.id + ' diagnostics object');
    ok(Number.isSafeInteger(dg.checks) && dg.checks >= 0, s.id + ' diagnostics.checks');
    ok(typeof dg.wallDeltaMs === 'number' && dg.wallDeltaMs >= 0, s.id + ' diagnostics.wallDeltaMs');
    ok(dg.simDeltaMs === null || (typeof dg.simDeltaMs === 'number' && dg.simDeltaMs >= 0), s.id + ' diagnostics.simDeltaMs');
    eq(typeof dg.frozen, 'boolean');
    ok(Number.isSafeInteger(dg.inputAttempts) && dg.inputAttempts >= 0, s.id + ' diagnostics.inputAttempts');
    ok(Number.isSafeInteger(dg.inputAck) && dg.inputAck >= 0 && dg.inputAck <= dg.inputAttempts, s.id + ' diagnostics.inputAck');
    ok(dg.position && typeof dg.position === 'object', s.id + ' diagnostics.position');
    for (const pos of [dg.position.start, dg.position.end, dg.start, dg.end]) {
      ok(pos === null || (typeof pos.x === 'number' && typeof pos.z === 'number'), s.id + ' diagnostics coord');
    }
    ok(typeof dg.position.maxDelta === 'number' && dg.position.maxDelta >= 0 && dg.maxDelta === dg.position.maxDelta, s.id + ' diagnostics.maxDelta');
    ok(dg.targetDist === null || (typeof dg.targetDist === 'number' && dg.targetDist >= 0), s.id + ' diagnostics.targetDist');
    ok(dg.blockerCounts && typeof dg.blockerCounts === 'object', s.id + ' diagnostics.blockerCounts');
    for (const k of AUTOPLAY_BLOCKERS) {
      ok(Number.isSafeInteger(dg.blockerCounts[k]) && dg.blockerCounts[k] >= 0, s.id + ' blockerCounts.' + k);
    }
    ok(dg.lastBlocker === null || AUTOPLAY_BLOCKERS.includes(dg.lastBlocker), s.id + ' diagnostics.lastBlocker');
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
  // 정직 표기 — 1단계(1층·처치 1회)만 · loot/equip·귀환·재진입 미포함 명시
  eq(rep.stage, 1); eq(rep.stageId, 'stage-1');
  ok(rep.scope && Array.isArray(rep.scope.includedSteps) && rep.scope.includedSteps.length === AUTOPLAY_PLAN.length);
  ok(Array.isArray(rep.scope.notIncluded) && rep.scope.notIncluded.includes('loot/equip') && rep.scope.notIncluded.includes('return-to-town') && rep.scope.notIncluded.includes('re-entry'));
  ok(typeof rep.stageLabel === 'string' && rep.stageLabel.includes('1단계'));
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
  const ap = installDeviceQaAutoplay(envOn, { search: '?devqa=1&autoplay=1', game, hook: null, isolation: null, titleOnly: false, createFreshState: (seed) => game.createFreshState(seed), now: undefined });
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
  eq(AUTOPLAY_VERSION, '1.3.0');
  eq(AUTOPLAY_PLAN.length, 11);
  eq(AUTOPLAY_PLAN.map((p) => p.id).join(','), 'world-ready,start,enter-village,village-move,enter-floor-1,move,attack,skill,potion,dodge,auto-combat');
  ok(AUTOPLAY_PLAN.every((p) => p.timeoutMs > 0 && Number.isSafeInteger(p.timeoutMs)));
  // 정직 표기 — 1단계(1층 진입·처치 1회)만 · loot/equip·귀환·재진입 미포함
  eq(AUTOPLAY_STAGE.stage, 1); eq(AUTOPLAY_STAGE.id, 'stage-1');
  ok(AUTOPLAY_STAGE.label.includes('1단계') && AUTOPLAY_STAGE.label.includes('처치 1회'));
  eq(AUTOPLAY_STAGE.included.length, AUTOPLAY_PLAN.length);
  ok(['loot/equip', 'return-to-town', 're-entry'].every((x) => AUTOPLAY_STAGE.notIncluded.includes(x)));
  // 오버레이 자동 클릭 — generic `button` 셀렉터 없음 · 명시적 허용 목록만
  ok(AUTOPLAY_ALLOWED_OVERLAY_CLICKS.length >= 8);
  for (const rule of AUTOPLAY_ALLOWED_OVERLAY_CLICKS) {
    ok(typeof rule.id === 'string' && rule.id.length > 0);
    ok(typeof rule.selector === 'string' && rule.selector.length > 0);
    ok(!/(^|[\s,>+~])button(\b|:)/i.test(rule.selector), 'no generic button selector: ' + rule.selector);
    ok(!rule.selector.includes('button:not([disabled])'));
  }
  const autoplaySrc = fs.readFileSync(new URL('../src/dungeon/device_qa_autoplay_v1.js', import.meta.url), 'utf8');
  ok(!autoplaySrc.includes("'button:not([disabled])'"));
  ok(!autoplaySrc.includes('.sheet-close, button'));
  ok(autoplaySrc.includes('AUTOPLAY_ALLOWED_OVERLAY_CLICKS'));
  ok(!autoplaySrc.includes('Storage.prototype.setItem') && !autoplaySrc.includes('SP.setItem'));
  ok(!autoplaySrc.includes('backupRestored') && !autoplaySrc.includes('.autoplay-temp'));
  ok(autoplaySrc.includes('setSaveBackend') && autoplaySrc.includes('createMemorySaveBackend'));
  eq(AUTOPLAY_BLOCKERS.join(','), 'frozen,input-rejected,collision,no-target,out-of-range,mana,cooldown,cast-throws,receipt-unchanged');
  ok(autoplaySrc.includes('VILLAGE_MOVE_DIRS') && autoplaySrc.includes('directionRotations'));
  // timeout 연장 금지 — village-move timeout은 동결 plan 8000ms 그대로
  eq(AUTOPLAY_PLAN.find((p) => p.id === 'village-move').timeoutMs, 8000);
}

/* ─────────────────────────────────────────────────────────────
 * 1) 정상 완주 — 실제 경로·receipt·fresh state·이전 state 복원
 * ───────────────────────────────────────────────────────────── */
{
  const game = createFakeGame();
  // 사용자 진행 상태를 흉내: pre-run 스냅샷이 복원되어야 한다
  const userState = { phase: 'TITLE', seed: 5, silver: 777, rpg: { dungeon: { activeRun: null, runs: 3 }, guild: {} }, __user: true };
  game.store.set(userState);
  const nowRef = { t: 1000 };
  const ap = createDeviceQaAutoplay({}, {
    game, hook: null, now: () => nowRef.t, isolation: null, titleOnly: false,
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
  // diagnostics(정상 완주): village 좌표 이동·attack 접근 out-of-range/targetDist·input ack
  const villageDiag = rep.steps.find((s) => s.id === 'village-move').diagnostics;
  ok(villageDiag.checks >= 1 && villageDiag.inputAttempts >= 2 && villageDiag.inputAck >= 2, 'village diagnostics input: ' + JSON.stringify(villageDiag));
  ok(villageDiag.position.start && villageDiag.position.end && villageDiag.position.maxDelta >= 0.35, 'village diagnostics 좌표: ' + JSON.stringify(villageDiag.position));
  const attackDiag = rep.steps.find((s) => s.id === 'attack').diagnostics;
  ok(attackDiag.blockerCounts['out-of-range'] > 0, 'attack 접근 중 out-of-range 기록: ' + JSON.stringify(attackDiag.blockerCounts));
  ok(typeof attackDiag.targetDist === 'number' && attackDiag.minTargetDist <= 2.3, 'attack targetDist: ' + attackDiag.targetDist + '/' + attackDiag.minTargetDist);
  ok(rep.steps.every((s) => s.diagnostics && s.diagnostics.wallDeltaMs >= 0));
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
  const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: null, titleOnly: false, createFreshState: (seed) => game.createFreshState(seed), seed: 11 });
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
  const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: null, titleOnly: false, createFreshState: (seed) => game.createFreshState(seed), seed: 3 });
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
  // diagnostics: reason은 timeout 그대로, 원인은 collision + 재assert/회전 기록으로 남는다(강제 통과 없음)
  const vdg = last.diagnostics;
  ok(vdg.checks > 10, 'village checks: ' + vdg.checks);
  ok(vdg.inputAttempts >= vdg.checks, 'check마다 setMove 재assert: attempts=' + vdg.inputAttempts + ' checks=' + vdg.checks);
  ok(vdg.inputAck >= vdg.checks, 'setMove ack 기록: ' + vdg.inputAck);
  ok(vdg.blockerCounts.collision > 0, 'collision blocker: ' + JSON.stringify(vdg.blockerCounts));
  eq(vdg.lastBlocker, 'collision');
  ok(vdg.directionRotations >= 1, 'delta<0.05 지속 → 4방향 회전: ' + vdg.directionRotations);
  ok(vdg.position.start && vdg.position.end && vdg.position.maxDelta < 0.05, '좌표 start/end/maxDelta: ' + JSON.stringify(vdg.position));
  ok(vdg.wallDeltaMs >= 8000, 'wallDeltaMs: ' + vdg.wallDeltaMs);
  ok(typeof vdg.simDeltaMs === 'number' && vdg.simDeltaMs > 0, 'simDeltaMs: ' + vdg.simDeltaMs);
  eq(vdg.frozen, false);
  // 실제 DTO(normalizeAutoplay)도 diagnostics를 보존하되 outcome/reason은 timeout 그대로다
  const dto = normalizeAutoplayReal(rep);
  ok(dto.link !== 'invalid', 'real DTO invalid 아님: ' + JSON.stringify(dto.reasons));
  const dtoRow = dto.rows.find((r) => r.id === 'village-move');
  eq(dtoRow.outcome, 'timeout'); eq(dtoRow.reason, 'timeout');
  ok(dtoRow.diagnostics && dtoRow.diagnostics.blockerCounts.collision > 0 && dtoRow.diagnostics.lastBlocker === 'collision', 'DTO diagnostics 보존');
}

/* ─────────────────────────────────────────────────────────────
 * 4) 정직 분류 — 취소(cancel) · 취소 전/후 멱등성 · 취소 후 재시작
 * ───────────────────────────────────────────────────────────── */
{
  const game = createFakeGame();
  const nowRef = { t: 2000 };
  const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: null, titleOnly: false, createFreshState: (seed) => game.createFreshState(seed), seed: 21 });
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
  const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: null, titleOnly: false, createFreshState: (seed) => game.createFreshState(seed), seed: 31 });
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
  const ap2 = createDeviceQaAutoplay({}, { game: game2, hook: null, now: () => nowRef2.t, isolation: null, titleOnly: false, createFreshState: (seed) => game2.createFreshState(seed), seed: 5 });
  ap2.start();
  drive(ap2, game2, nowRef2, { maxLoops: 200 });
  const rep2 = ap2.getReport();
  eq(rep2.status, 'failed'); eq(rep2.endReason, 'step-fail');
  const l2 = rep2.steps[rep2.steps.length - 1];
  eq(l2.id, 'enter-village'); ok(l2.reason.includes('unexpected-floor'));
}

/* ─────────────────────────────────────────────────────────────
 * 6) 저장 격리 — save.js 명시적 테스트 backend 훅(메모리 Map) · 원본 localStorage 절대 무수정
 *    실제 브라우저 Storage 상속(non-own 프로토타입 메서드) + save.js 실제 쓰기 경로 회귀
 * ───────────────────────────────────────────────────────────── */
const TEST_SAVE_KEY = 'sw:save:v1';
const ORIGINAL_SAVE = 'ORIGINAL_USER_SAVE';
const ORIGINAL_BAK = 'ORIGINAL_USER_BAK';

// 실제 브라우저 Storage 모양: 메서드는 프로토타입에만 있고 인스턴스 own 속성이 아니다(non-own method).
class BrowserStorage {
  constructor(initial) {
    this._m = new Map(Object.entries(initial || {}));
    this.calls = { get: 0, set: 0, remove: 0, keys: [] };
  }
  getItem(k) { this.calls.get++; this.calls.keys.push('get:' + k); return this._m.has(String(k)) ? this._m.get(String(k)) : null; }
  setItem(k, v) { this.calls.set++; this.calls.keys.push('set:' + k); this._m.set(String(k), String(v)); }
  removeItem(k) { this.calls.remove++; this.calls.keys.push('remove:' + k); this._m.delete(String(k)); }
  clear() { this._m.clear(); }
  key(i) { return Array.from(this._m.keys())[i] ?? null; }
  get length() { return this._m.size; }
  peek(k) { return this._m.has(String(k)) ? this._m.get(String(k)) : null; } // 호출 수집 없이 내부 값 확인
  totalCalls() { return this.calls.get + this.calls.set + this.calls.remove; }
  resetCalls() { this.calls = { get: 0, set: 0, remove: 0, keys: [] }; }
}
const prevGlobalLocalStorage = globalThis.localStorage;
function withLocalStorage(ls) { globalThis.localStorage = ls; }
function restoreGlobalLocalStorage() {
  try { if (prevGlobalLocalStorage === undefined) delete globalThis.localStorage; else globalThis.localStorage = prevGlobalLocalStorage; } catch { /* noop */ }
}

// 6-A) save.js 기본값(backend 없음)은 기존 localStorage와 100% 동일 + backend API 검증
{
  const ls = new BrowserStorage({ [TEST_SAVE_KEY]: ORIGINAL_SAVE, [TEST_SAVE_KEY + '.bak']: ORIGINAL_BAK });
  withLocalStorage(ls);
  eq(Save.getSaveBackend(), null);
  eq(Object.hasOwn(ls, 'setItem'), false, 'browser-like Storage: setItem is inherited (non-own)');
  eq(ls.setItem, BrowserStorage.prototype.setItem);
  const userState = createInitialState(4321, CTX);
  userState.phase = 'HUB';
  eq(Save.save(userState), true);
  ok(ls.peek(TEST_SAVE_KEY) !== ORIGINAL_SAVE);
  eq(JSON.parse(ls.peek(TEST_SAVE_KEY)).seed, 4321);
  eq(ls.peek(TEST_SAVE_KEY + '.bak'), ORIGINAL_BAK); // prev가 playable이 아니면 .bak은 그대로(기존 동작 동일)
  ok(ls.totalCalls() > 0, '기본 경로는 기존처럼 localStorage를 쓴다');
  eq(Save.hasSave(), true);
  eq(Save.load().seed, 4321);
  // backend API 검증 — 잘못된 backend는 거부(기본값 유지)
  assert.throws(() => Save.setSaveBackend({}), /getItem\/setItem\/removeItem/);
  assert.throws(() => Save.setSaveBackend(42), /getItem\/setItem\/removeItem/);
  eq(Save.getSaveBackend(), null);
  // 메모리 backend는 localStorage와 완전히 분리
  ls.resetCalls();
  const mem = Save.createMemorySaveBackend();
  eq(mem.kind, 'memory-save-backend');
  eq(mem.getItem(TEST_SAVE_KEY), null);
  mem.setItem(TEST_SAVE_KEY, 'MEM_ONLY');
  eq(mem.getItem(TEST_SAVE_KEY), 'MEM_ONLY');
  mem.removeItem(TEST_SAVE_KEY);
  eq(mem.getItem(TEST_SAVE_KEY), null);
  eq(ls.totalCalls(), 0);
  eq(Save.getSaveBackend(), null);
  restoreGlobalLocalStorage();
}

// 6-B) 격리 begin → save.js 모든 읽기/쓰기/삭제가 메모리 backend로만 · localStorage 접근 0회 · 원본 불변
{
  const ls = new BrowserStorage({ [TEST_SAVE_KEY]: ORIGINAL_SAVE, [TEST_SAVE_KEY + '.bak']: ORIGINAL_BAK, 'other:tab': 'KEEP' });
  withLocalStorage(ls);
  ls.resetCalls();
  const store = { state: { phase: 'HUB', silver: 123 }, sets: 0, set(n) { this.state = n; this.sets += 1; } };
  const iso = createSaveIsolation({ localStorage: ls }, { saveKey: TEST_SAVE_KEY });
  eq(iso.verify(), false);
  const b = iso.begin(store, 99);
  eq(b.ok, true); eq(b.active, true); eq(b.explicitBackend, true);
  eq(b.originalSlotsTouched, false);
  eq(b.kind, 'explicit-memory-save-backend');
  eq(iso.verify(), true);
  eq(Save.getSaveBackend().kind, 'memory-save-backend');
  eq(ls.totalCalls(), 0, 'isolation.begin는 localStorage를 전혀 건드리지 않는다');
  const be = Save.getSaveBackend();
  const st = createInitialState(777, CTX); st.phase = 'HUB';
  eq(Save.save(st), true);
  ok(be.has(TEST_SAVE_KEY), '쓰기는 메모리 backend로만');
  ok(!be.has(TEST_SAVE_KEY + '.bak'));
  eq(Save.hasSave(), true);
  eq(Save.load().seed, 777);
  eq(Save.loadBackup(), null);
  // prev가 playable이면 .bak 쓰기도 메모리 backend로만
  eq(Save.save(st), true);
  ok(be.has(TEST_SAVE_KEY + '.bak'));
  Save.clear();
  eq(be.has(TEST_SAVE_KEY), false); eq(be.has(TEST_SAVE_KEY + '.bak'), false);
  eq(Save.hasSave(), false);
  eq(Save.load(), null);
  // 원본 localStorage는 그대로 — 읽기·쓰기·삭제 0회
  eq(ls.totalCalls(), 0, '격리 중 localStorage 접근 0회');
  eq(ls.peek(TEST_SAVE_KEY), ORIGINAL_SAVE);
  eq(ls.peek(TEST_SAVE_KEY + '.bak'), ORIGINAL_BAK);
  eq(ls.peek('other:tab'), 'KEEP');
  // 종료 → backend 원복 + 이전 state 복원 + 원본 그대로
  store.state = { phase: 'DUNGEON', silver: 999 };
  const e = iso.end(store);
  eq(e.restoreOk, true); eq(e.active, false); eq(e.explicitBackend, false); eq(e.priorStateRestored, true);
  eq(Save.getSaveBackend(), null);
  eq(store.state.silver, 123); eq(store.sets, 1);
  eq(iso.verify(), false);
  eq(ls.totalCalls(), 0);
  eq(ls.peek(TEST_SAVE_KEY), ORIGINAL_SAVE);
  eq(ls.peek(TEST_SAVE_KEY + '.bak'), ORIGINAL_BAK);
  // end 멱등
  const e2 = iso.end(store);
  eq(store.sets, 1); eq(e2.restoreOk, true); eq(e2.ends, 1); eq(e2.active, false);

  // 원본이 없던 사용자 → 격리 중 저장/해제 후에도 localStorage에 아무 키도 생기지 않음
  const lsEmpty = new BrowserStorage({});
  withLocalStorage(lsEmpty);
  lsEmpty.resetCalls();
  const iso2 = createSaveIsolation({ localStorage: lsEmpty }, { saveKey: TEST_SAVE_KEY });
  iso2.begin({ state: null, set() {} }, 1);
  Save.save(st);
  eq(lsEmpty.totalCalls(), 0);
  eq(lsEmpty.peek(TEST_SAVE_KEY), null);
  iso2.end({ state: null, set() {} });
  eq(lsEmpty.peek(TEST_SAVE_KEY), null);
  eq(lsEmpty.peek(TEST_SAVE_KEY + '.bak'), null);
  eq(Save.getSaveBackend(), null);
  restoreGlobalLocalStorage();
}

// 6-C) 실제 브라우저 Storage 상속 환경 + save.js 실제 쓰기 경로로 완주 — 실행 중/후 원본 ORIGINAL 100% 불변
//      (DOT HOLD ①: `SP.setItem === ls.setItem`이라 구 몽키패치가 실패하던 실제 브라우저 모양 재현)
{
  const ls = new BrowserStorage({ [TEST_SAVE_KEY]: ORIGINAL_SAVE, [TEST_SAVE_KEY + '.bak']: ORIGINAL_BAK });
  withLocalStorage(ls);
  eq(Object.hasOwn(ls, 'getItem'), false); eq(Object.hasOwn(ls, 'setItem'), false); eq(Object.hasOwn(ls, 'removeItem'), false);
  eq(ls.getItem, BrowserStorage.prototype.getItem); eq(ls.setItem, BrowserStorage.prototype.setItem);
  const iso = createSaveIsolation({ localStorage: ls }, { saveKey: TEST_SAVE_KEY });
  let persistCalls = 0;
  const game = createFakeGame({ persist: () => { persistCalls += 1; Save.save(game.getState()); } });
  const userState = { phase: 'TITLE', seed: 1, silver: 777, rpg: { dungeon: { activeRun: null, runs: 3 }, guild: {} }, __user: true };
  game.store.set(userState);
  const nowRef = { t: 1000 };
  ls.resetCalls();
  const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: iso, createFreshState: (seed) => game.createFreshState(seed), seed: 77 });
  const startRes = ap.start();
  eq(startRes.started, true); eq(startRes.isolationVerified, true);
  let midChecked = 0, backendWrites = 0, backendSaved = null;
  drive(ap, game, nowRef, {
    maxLoops: 600, stepMs: 100,
    onLoop: (n) => {
      if (ls.peek(TEST_SAVE_KEY) !== ORIGINAL_SAVE) throw new Error('ORIGINAL changed during run at loop ' + n);
      if (ls.peek(TEST_SAVE_KEY + '.bak') !== ORIGINAL_BAK) throw new Error('BAK changed during run at loop ' + n);
      const beNow = Save.getSaveBackend();
      if (beNow && beNow.has(TEST_SAVE_KEY)) { backendWrites = 1; if (backendSaved === null) backendSaved = beNow.getItem(TEST_SAVE_KEY); }
      if (n === 5) midChecked = 1;
    },
  });
  const rep = ap.getReport();
  eq(midChecked, 1);
  eq(rep.status, 'completed');
  eq(backendWrites, 1, '실제 save.js 쓰기가 메모리 backend로 향했다');
  ok(backendSaved !== null && JSON.parse(backendSaved).seed === 77, '자동플레이 fresh state가 메모리 backend에만 저장됨');
  ok(persistCalls > 0);
  eq(ls.totalCalls(), 0, '실행 전체에서 localStorage 접근 0회(실제 Storage 프로토타입 상속 환경)');
  eq(ls.peek(TEST_SAVE_KEY), ORIGINAL_SAVE);
  eq(ls.peek(TEST_SAVE_KEY + '.bak'), ORIGINAL_BAK);
  eq(ls.peek(TEST_SAVE_KEY + '.autoplay-temp'), null);
  eq(Save.getSaveBackend(), null);
  const isoInfo = rep.isolation;
  ok(isoInfo && isoInfo.kind === 'explicit-memory-save-backend' && isoInfo.freshState === true && isoInfo.priorStateRestored === true);
  eq(isoInfo.originalSlotsTouched, false); eq(isoInfo.restoreOk, true); eq(isoInfo.explicitBackend, false);
  eq(rep.isolationRestoreOk, true);
  eq(game.getState().__user, true); eq(game.getState().silver, 777);
  ok(game.counts.dispatch.START_GAME >= 1);
  // 종료 후 다시 기본 localStorage 경로(정상 게임) — 원복 확인
  const post = createInitialState(9, CTX); post.phase = 'HUB';
  eq(Save.save(post), true);
  ok(ls.totalCalls() > 0, 'end 후에는 기본 localStorage로 복귀');
  eq(JSON.parse(ls.peek(TEST_SAVE_KEY)).seed, 9);

  // 6-C2) 실행 중 다른 탭이 원본 슬롯에 저장해도 우리 복구가 덮어쓰지 않는다(원본 복사/복원 없음)
  {
    const ls2 = new BrowserStorage({ [TEST_SAVE_KEY]: ORIGINAL_SAVE, [TEST_SAVE_KEY + '.bak']: ORIGINAL_BAK });
    withLocalStorage(ls2);
    const isoAlt = createSaveIsolation({ localStorage: ls2 }, { saveKey: TEST_SAVE_KEY });
    const game2 = createFakeGame({ persist: () => { Save.save(game2.getState()); } });
    game2.store.set({ phase: 'TITLE', seed: 1, silver: 42, rpg: { dungeon: { activeRun: null, runs: 1 }, guild: {} }, __user: true });
    const nowRef2 = { t: 1000 };
    ls2.resetCalls();
    const ap2 = createDeviceQaAutoplay({}, { game: game2, hook: null, now: () => nowRef2.t, isolation: isoAlt, createFreshState: (seed) => game2.createFreshState(seed), seed: 55 });
    ap2.start();
    let otherTab = 0;
    drive(ap2, game2, nowRef2, {
      maxLoops: 600, stepMs: 100,
      onLoop: (n) => {
        if (n === 5) {
          ls2._m.set(TEST_SAVE_KEY, 'OTHER_TAB_NEWER_SAVE');
          ls2._m.set(TEST_SAVE_KEY + '.bak', 'OTHER_TAB_NEWER_BAK');
          otherTab = 1;
        }
      },
    });
    eq(otherTab, 1);
    eq(ap2.getReport().status, 'completed');
    eq(ls2.peek(TEST_SAVE_KEY), 'OTHER_TAB_NEWER_SAVE', '다른 탭의 저장을 덮어쓰지 않는다');
    eq(ls2.peek(TEST_SAVE_KEY + '.bak'), 'OTHER_TAB_NEWER_BAK');
    eq(ls2.totalCalls(), 0);
    eq(Save.getSaveBackend(), null);
  }
  restoreGlobalLocalStorage();
}

// 6-D) 원본 localStorage getItem/setItem/removeItem이 모두 예외를 던져도(백업 getItem 예외 시나리오)
//      격리는 localStorage를 아예 호출하지 않아 원본 삭제/오염 0건 — DOT HOLD ② 회귀
{
  let calls = 0;
  const throwing = {
    _m: new Map([[TEST_SAVE_KEY, ORIGINAL_SAVE], [TEST_SAVE_KEY + '.bak', ORIGINAL_BAK]]),
    getItem() { calls += 1; throw new Error('SecurityError:getItem'); },
    setItem() { calls += 1; throw new Error('SecurityError:setItem'); },
    removeItem() { calls += 1; throw new Error('SecurityError:removeItem'); },
  };
  withLocalStorage(throwing);
  const iso = createSaveIsolation({ localStorage: throwing }, { saveKey: TEST_SAVE_KEY });
  const game = createFakeGame({ persist: () => { Save.save(game.getState()); } });
  game.store.set({ phase: 'TITLE', seed: 1, silver: 42, rpg: { dungeon: { activeRun: null, runs: 1 }, guild: {} }, __user: true });
  const nowRef = { t: 1000 };
  const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: iso, createFreshState: (seed) => game.createFreshState(seed), seed: 66 });
  const r = ap.start();
  eq(r.started, true);
  drive(ap, game, nowRef, { maxLoops: 600, stepMs: 100 });
  const rep = ap.getReport();
  eq(rep.status, 'completed');
  eq(rep.isolation.restoreOk, true);
  eq(calls, 0, 'localStorage getItem/setItem/removeItem 호출 0회');
  eq(throwing._m.get(TEST_SAVE_KEY), ORIGINAL_SAVE);
  eq(throwing._m.get(TEST_SAVE_KEY + '.bak'), ORIGINAL_BAK);
  eq(throwing._m.has(TEST_SAVE_KEY + '.autoplay-temp'), false);
  eq(Save.getSaveBackend(), null);
  restoreGlobalLocalStorage();
}

// 6-E) 격리 begin 실패/예외 → started:false · 입력/엔진 동작 0회 · fresh state 미적용 · 원본 불변 — DOT HOLD ④ 회귀
{
  const cases = [
    ['begin throws', { begin() { throw new Error('boom-begin'); }, end() { throw new Error('end must not be called'); } }, 'boom-begin'],
    ['begin ok:false', { begin() { return { ok: false, active: false, beginError: 'no-backend' }; }, end() { throw new Error('end must not be called'); } }, 'no-backend'],
    ['begin active:false', { begin() { return { ok: true, active: false }; }, end() { throw new Error('end must not be called'); } }, 'isolation-begin-returned-inactive'],
    ['begin missing', { end() { throw new Error('end must not be called'); } }, 'isolation-api-missing'],
  ];
  for (const [label, badIso, expectErr] of cases) {
    const ls = new BrowserStorage({ [TEST_SAVE_KEY]: ORIGINAL_SAVE, [TEST_SAVE_KEY + '.bak']: ORIGINAL_BAK });
    withLocalStorage(ls);
    ls.resetCalls();
    const game = createFakeGame({ persist: () => { Save.save(game.getState()); } });
    const userState = { phase: 'TITLE', seed: 1, silver: 777, rpg: { dungeon: { activeRun: null, runs: 1 }, guild: {} }, __user: true };
    game.store.set(userState);
    const setsBefore = game.store.sets;
    const nowRef = { t: 1000 };
    const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: badIso, createFreshState: (seed) => game.createFreshState(seed), seed: 5 });
    const r = ap.start();
    eq(r.started, false, label + ': started:false');
    eq(r.reason, 'isolation-failed', label + ': reason');
    eq(r.status, 'failed', label + ': status');
    eq(r.endReason, 'isolation-failed', label + ': endReason');
    eq(ap.running, false); eq(ap.status, 'failed');
    const rep = ap.getReport();
    assertReportShape(rep);
    eq(rep.status, 'failed', label + ': report status');
    eq(rep.endReason, 'isolation-failed', label + ': report endReason');
    eq(rep.steps.length, 0, label + ': no steps');
    ok(typeof rep.isolationError === 'string' && rep.isolationError.includes(expectErr), label + ': isolationError=' + rep.isolationError);
    ok(rep.isolation && rep.isolation.ok === false, label + ': isolation.ok false');
    eq(game.store.sets, setsBefore, label + ': fresh state/store.set 0회');
    eq(game.getState().__user, true, label + ': state unchanged');
    eq(Object.keys(game.counts.dispatch).length, 0, label + ': dispatch 0회');
    eq(Object.keys(game.counts.cast).length, 0, label + ': cast 0회');
    eq(game.counts.setMove, 0, label + ': setMove 0회');
    eq(game.counts.autoHunt, 0, label + ': autoHunt 0회');
    eq(game.counts.dodge, 0); eq(game.counts.debug, 0);
    nowRef.t += 500; game.advance(500); ap.tick();
    eq(ap.getReport().steps.length, 0); eq(ap.getReport().status, 'failed');
    eq(ls.totalCalls(), 0, label + ': localStorage 접근 0회');
    eq(ls.peek(TEST_SAVE_KEY), ORIGINAL_SAVE);
    eq(ls.peek(TEST_SAVE_KEY + '.bak'), ORIGINAL_BAK);
    restoreGlobalLocalStorage();
  }
  // real isolation — 부분 설치 후 검증 실패 시 롤백 후 예외
  let fakeBackend = null; const setCalls = [];
  const partialApi = {
    createMemorySaveBackend: () => Save.createMemorySaveBackend(),
    setSaveBackend(next) { const prev = fakeBackend; fakeBackend = next; setCalls.push(next); return prev; },
    getSaveBackend() { return null; }, // 설치 확인 실패
  };
  const isoPartial = createSaveIsolation({}, { saveKey: TEST_SAVE_KEY, saveApi: partialApi });
  let threw = null;
  try { isoPartial.begin({ state: null, set() {} }, 1); } catch (e) { threw = e; }
  ok(threw && String(threw.message).includes('save-isolation-begin-failed'));
  eq(fakeBackend, null, '부분 설치가 롤백됨');
  eq(setCalls.length, 2);
  eq(isoPartial.verify(), false);
  eq(isoPartial.snapshot().active, false);
  ok(String(isoPartial.snapshot().beginError).includes('save-backend-not-active'));
  // alloc 실패
  const isoAlloc = createSaveIsolation({}, { saveKey: TEST_SAVE_KEY, saveApi: { createMemorySaveBackend() { throw new Error('alloc-fail'); }, setSaveBackend() { throw new Error('must not be called'); }, getSaveBackend() { return null; } } });
  threw = null;
  try { isoAlloc.begin({ state: null, set() {} }, 1); } catch (e) { threw = e; }
  ok(threw && threw.message.includes('alloc-fail'));

  // real isolation begin은 실제 save.js backend를 설치한다 — start 거부 케이스에서 원래 backend 유지 확인
  const lsReal = new BrowserStorage({ [TEST_SAVE_KEY]: ORIGINAL_SAVE });
  withLocalStorage(lsReal); lsReal.resetCalls();
  const isoGood = createSaveIsolation({ localStorage: lsReal }, { saveKey: TEST_SAVE_KEY });
  const gameGood = createFakeGame({ persist: () => { Save.save(gameGood.getState()); } });
  gameGood.store.set({ phase: 'TITLE', seed: 1, silver: 42, rpg: { dungeon: { activeRun: null, runs: 1 }, guild: {} }, __user: true });
  const apGood = createDeviceQaAutoplay({}, { game: gameGood, hook: null, now: () => 1000, isolation: isoGood, createFreshState: () => { throw new Error('fresh-boom'); }, seed: 5 });
  const rg = apGood.start();
  eq(rg.started, false); eq(rg.reason, 'fresh-state-failed'); eq(rg.endReason, 'isolation-failed');
  eq(Save.getSaveBackend(), null, 'fresh 실패 시 backend 원복');
  eq(apGood.getReport().isolation.restoreOk, true);
  eq(lsReal.totalCalls(), 0);
  eq(lsReal.peek(TEST_SAVE_KEY), ORIGINAL_SAVE);
  eq(gameGood.counts.dispatch && Object.keys(gameGood.counts.dispatch).length, 0);
  eq(gameGood.store.sets, 2, '초기 set 1회 + 격리 원복 시 이전 state 복원 1회(fresh state 적용 0회)');
  eq(gameGood.getState().__user, true);
  restoreGlobalLocalStorage();
}

// 6-F) end() 원복 실패는 숨기지 않는다 — restoreOk:false · completed로 보고하지 않음 — DOT HOLD ③ 회귀
{
  let current = null; let failRestore = false;
  const fakeSaveApi = {
    createMemorySaveBackend: () => Save.createMemorySaveBackend(),
    setSaveBackend(next) {
      if (next === null && failRestore) throw new Error('restore-boom');
      const prev = current; current = next; return prev;
    },
    getSaveBackend() { return current; },
  };
  const iso = createSaveIsolation({}, { saveKey: TEST_SAVE_KEY, saveApi: fakeSaveApi });
  const game = createFakeGame();
  game.store.set({ phase: 'TITLE', seed: 1, silver: 42, rpg: { dungeon: { activeRun: null, runs: 1 }, guild: {} }, __user: true });
  const nowRef = { t: 1000 };
  const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: iso, createFreshState: (seed) => game.createFreshState(seed), seed: 88 });
  eq(ap.start().started, true);
  failRestore = true;
  drive(ap, game, nowRef, { maxLoops: 600, stepMs: 100 });
  const rep = ap.getReport();
  eq(rep.status, 'failed', '격리 원복 실패를 completed로 보고하지 않는다');
  eq(rep.endReason, 'isolation-restore-failed');
  eq(rep.isolationRestoreOk, false);
  eq(rep.isolation.restoreOk, false);
  ok(typeof rep.isolation.restoreError === 'string' && rep.isolation.restoreError.includes('restore-boom'));
  eq(rep.isolation.explicitBackend, true, '원복 실패 시 아직 우리 backend임을 정직하게 표기');
  eq(rep.summary.pass, AUTOPLAY_PLAN.length); // 단계 자체는 실제로 수행됨
  ok(current && current.kind === 'memory-save-backend');
  // 테스트 정리
  failRestore = false; current = null;
}

// 6-G) 실행 중 예외(핸들러 오류) 종료 → 엔진 입력 정지 · backend 원복 · 이전 state 복원
{
  const ls = new BrowserStorage({ [TEST_SAVE_KEY]: ORIGINAL_SAVE });
  withLocalStorage(ls); ls.resetCalls();
  const iso = createSaveIsolation({ localStorage: ls }, { saveKey: TEST_SAVE_KEY });
  const game = createFakeGame({ poisonEnemies: true, persist: () => { Save.save(game.getState()); } });
  game.store.set({ phase: 'TITLE', seed: 1, silver: 42, rpg: { dungeon: { activeRun: null, runs: 1 }, guild: {} }, __user: true });
  const nowRef = { t: 100 };
  const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: iso, createFreshState: (seed) => game.createFreshState(seed), seed: 31 });
  eq(ap.start().started, true);
  drive(ap, game, nowRef, { maxLoops: 400 });
  const rep = ap.getReport();
  eq(rep.status, 'failed'); eq(rep.endReason, 'step-unknown');
  eq(Save.getSaveBackend(), null, '예외 종료 후 backend 원복');
  eq(rep.isolation.restoreOk, true); eq(rep.isolationRestoreOk, true);
  eq(game.lastInput.x, 0); eq(game.lastInput.z, 0); eq(game.lastInput.autoHunt, false);
  eq(ls.peek(TEST_SAVE_KEY), ORIGINAL_SAVE);
  eq(ls.totalCalls(), 0);
  eq(game.getState().__user, true);
  restoreGlobalLocalStorage();
}

// 6-H) pagehide / visibilitychange(hidden) → 타이머·리스너·입력 정지 · backend 원복 · cancelled 정직 표기
async function flush6(times = 12) { for (let i = 0; i < times; i++) await Promise.resolve(); await settle(20); }
{
  const ls = new BrowserStorage({ [TEST_SAVE_KEY]: ORIGINAL_SAVE, [TEST_SAVE_KEY + '.bak']: ORIGINAL_BAK });
  withLocalStorage(ls); ls.resetCalls();
  const env = makeHookEnv({ search: '?v=90&devqa=1&autoplay=1' });
  const game = createFakeGame({ persist: () => { Save.save(game.getState()); } });
  game.store.set({ phase: 'TITLE', seed: 1, silver: 42, rpg: { dungeon: { activeRun: null, runs: 1 }, guild: {} }, __user: true });
  attachGame(env, game);
  const hook = installDeviceQaHook(env, { search: '?v=90&devqa=1&autoplay=1', badge: false, loadAutoplay: () => import('../src/dungeon/device_qa_autoplay_v1.js') });
  const docVisBase = (env.__docListeners.visibilitychange || []).length; // 훅 자체 리스너 수(자동플레이 도입 전)
  await flush6();
  const ap = env.__DARKSALT_DEVQA_AUTOPLAY__;
  ok(ap && ap.running === true, '?devqa=1&autoplay=1 auto-start');
  eq(env.__timers.size, 1, '실행 중 50ms 타이머 1개');
  eq((env.__winListeners.pagehide || []).length, 1);
  eq((env.__docListeners.visibilitychange || []).length, docVisBase + 1);
  for (let i = 0; i < 4; i++) { env.__advance(100); env.__raf.step(); for (let k = 0; k < 2; k++) gameRender(env, hook); game.advance(100); ap.tick(); }
  ok(ap.running === true);
  ok(Save.getSaveBackend() && Save.getSaveBackend().kind === 'memory-save-backend');
  eq(ls.peek(TEST_SAVE_KEY), ORIGINAL_SAVE);
  eq(ls.totalCalls(), 0, '실행 중 localStorage 접근 0회');

  // pagehide → 즉시 정리
  env.dispatch('pagehide');
  eq(ap.running, false);
  const rep = ap.getReport();
  assertReportShape(rep);
  eq(rep.status, 'cancelled'); eq(rep.cancelled, true); eq(rep.endReason, 'pagehide');
  eq(Save.getSaveBackend(), null, 'pagehide 후 backend 원복');
  eq(rep.isolation.restoreOk, true); eq(rep.isolationRestoreOk, true);
  eq(env.__timers.size, 0, 'pagehide 후 타이머 정지');
  eq((env.__winListeners.pagehide || []).length, 0, 'pagehide 리스너 해제');
  eq((env.__docListeners.visibilitychange || []).length, docVisBase, 'visibilitychange 리스너 해제(훅 자체 리스너만 남음)');
  eq(game.lastInput.x, 0); eq(game.lastInput.z, 0); eq(game.lastInput.autoHunt, false);
  eq(ls.peek(TEST_SAVE_KEY), ORIGINAL_SAVE);
  eq(ls.peek(TEST_SAVE_KEY + '.bak'), ORIGINAL_BAK);
  eq(ls.totalCalls(), 0, 'pagehide 경로에서도 localStorage 접근 0회');
  eq(game.getState().__user, true);

  // 재시작 → visibilitychange(hidden). main.js처럼 먼저 등록된 persist 리스너가 앞에서 돌아도 원본 불변
  const mainLike = () => { if (env.document.visibilityState === 'hidden') Save.save(game.getState()); };
  env.__doc.addEventListener('visibilitychange', mainLike);
  const r2 = ap.start();
  eq(r2.started, true);
  eq(env.__timers.size, 1);
  eq((env.__docListeners.visibilitychange || []).length, docVisBase + 2, '훅 + main 유사 + 자동플레이');
  for (let i = 0; i < 3; i++) { env.__advance(100); env.__raf.step(); game.advance(100); ap.tick(); }
  env.document.visibilityState = 'hidden';
  env.__doc.dispatch('visibilitychange');
  eq(ap.running, false);
  eq((env.__docListeners.visibilitychange || []).length, docVisBase + 1, '자동플레이 리스너만 해제');
  const rep2 = ap.getReport();
  eq(rep2.status, 'cancelled'); eq(rep2.cancelled, true); eq(rep2.endReason, 'visibility-hidden');
  eq(Save.getSaveBackend(), null, 'visibility hidden 후 backend 원복');
  eq(rep2.isolation.restoreOk, true);
  eq(env.__timers.size, 0);
  eq(ls.peek(TEST_SAVE_KEY), ORIGINAL_SAVE, '먼저 실행된 main 유사 persist도 메모리 backend로만 향해 원본 불변');
  eq(ls.totalCalls(), 0);
  eq(game.getState().__user, true);
  env.document.visibilityState = 'visible';
  hook.destroy();
  restoreGlobalLocalStorage();
}

// 6-I) 오버레이 자동 클릭 — 허용 목록만 조회/클릭 · generic button 절대 클릭 안 함
{
  const queried = [];
  const clicked = [];
  const el = (id) => ({ id, disabled: false, click() { clicked.push(id); } });
  const fakeDoc = {
    querySelector(sel) {
      queried.push(sel);
      if (/(^|[\s,>+~])button(\b|:)/i.test(sel)) return el('GENERIC:' + sel);
      if (sel === '#dgModal:not([hidden]) [data-dg-act="modal-close"]:not([disabled])') return el('modal-close');
      return null;
    },
  };
  const game = createFakeGame();
  const nowRef = { t: 0 };
  const ap = createDeviceQaAutoplay({ document: fakeDoc }, { game, hook: null, now: () => nowRef.t, isolation: null, titleOnly: false, createFreshState: (seed) => game.createFreshState(seed), seed: 12 });
  ap.start();
  drive(ap, game, nowRef, { maxLoops: 600, stepMs: 100 });
  eq(ap.getReport().status, 'completed');
  ok(clicked.includes('modal-close'));
  ok(!clicked.some((x) => x.startsWith('GENERIC:')), 'generic button은 클릭되지 않는다');
  const allowed = new Set(AUTOPLAY_ALLOWED_OVERLAY_CLICKS.map((r) => r.selector));
  // 명시 시나리오 분기(beat-choice) 확인용 — 모달/제목 조회와 사전 정의된 분기 선택자만 추가 허용
  allowed.add('#dgModal:not([hidden])');
  allowed.add('h2');
  for (const br of AUTOPLAY_BEAT_CHOICE_BRANCHES) allowed.add(autoplayBeatChoiceSelector(br.choiceIndex));
  ok(queried.length > 0 && queried.every((s) => allowed.has(s)), '허용 목록 외 셀렉터를 조회/클릭하지 않는다');
  ok(ap.getReport().overlaysDismissed > 0);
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
function FakeCanvas(id) { this.id = id; this.isConnected = true; this.listeners = {}; this.width = 844; this.height = 390; }
FakeCanvas.prototype.addEventListener = function (t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); };
FakeCanvas.prototype.removeEventListener = function (t, fn) { const a = this.listeners[t]; if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } };
FakeCanvas.prototype.getContext = function () { return null; };
FakeCanvas.prototype.getBoundingClientRect = function () { return { width: 844, height: 390 }; };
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
  // window 리스너(pagehide/beforeunload) · 타이머(install 자동플레이 50ms interval) 모의
  const winListeners = {};
  env.addEventListener = (t, fn) => { (winListeners[t] = winListeners[t] || []).push(fn); };
  env.removeEventListener = (t, fn) => { const a = winListeners[t]; if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } };
  env.dispatch = (t, ev = {}) => { for (const fn of [...(winListeners[t] || [])]) fn({ type: t, preventDefault() {}, ...ev }); };
  env.__winListeners = winListeners;
  let timerSeq = 1; const timers = new Map();
  env.setInterval = (fn, ms) => { const id = timerSeq++; timers.set(id, { fn, ms }); return id; };
  env.clearInterval = (id) => { timers.delete(id); };
  env.__timers = timers;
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
    game, hook, now: () => env.__getNow(), isolation: null, titleOnly: false,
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

/* ─────────────────────────────────────────────────────────────
 * 10) DOT #7999267748 종합 P0/P1 7개 반례 회귀
 *   R1 복원 순서/실패 안전 잠금 · R2 backend 소유권 잠금 · R3 lifecycle · R4 훅 연동 가드
 *   R5 capture identity 고정 · R6 exportCombinedReportJson 단일 snapshot(#638 strict) · R7 명시 액션·영수증 강제
 * ───────────────────────────────────────────────────────────── */

// R1-a) prior state clone 실패(순환) → isolation.begin 거부(ok:false) · started:false · 입력 0 · backend 미설치
{
  const ls = new BrowserStorage({ [TEST_SAVE_KEY]: ORIGINAL_SAVE, [TEST_SAVE_KEY + '.bak']: ORIGINAL_BAK });
  withLocalStorage(ls); ls.resetCalls();
  const iso = createSaveIsolation({ localStorage: ls }, { saveKey: TEST_SAVE_KEY });
  const circular = { phase: 'TITLE' }; circular.self = circular;
  const store = { state: circular, sets: 0, set(n) { this.state = n; this.sets += 1; } };
  const b = iso.begin(store, 5);
  eq(b.ok, false, 'clone 실패 begin ok:false');
  eq(b.active, false);
  eq(b.beginError, 'prior-state-clone-failed');
  eq(Save.getSaveBackend(), null, 'clone 실패 시 backend 설치 0');
  eq(iso.verify(), false);
  // core start 도 started:false · 입력/엔진/state 호출 0
  const game = createFakeGame({ persist: () => { Save.save(game.getState()); } });
  game.store.set(circular);
  const setsBefore = game.store.sets;
  const nowRef = { t: 100 };
  const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: iso, createFreshState: (seed) => game.createFreshState(seed), seed: 5 });
  const r = ap.start();
  eq(r.started, false); eq(r.reason, 'isolation-failed'); eq(r.status, 'failed');
  const rep = ap.getReport();
  eq(rep.status, 'failed'); eq(rep.endReason, 'isolation-failed');
  ok(String(rep.isolationError).includes('prior-state-clone-failed'), 'isolationError: ' + rep.isolationError);
  eq(rep.steps.length, 0);
  eq(game.store.sets, setsBefore);
  eq(game.getState().self, game.getState());
  eq(Object.keys(game.counts.dispatch).length, 0); eq(Object.keys(game.counts.cast).length, 0);
  eq(game.counts.setMove, 0); eq(game.counts.autoHunt, 0); eq(game.counts.dodge, 0);
  eq(ls.totalCalls(), 0); eq(ls.peek(TEST_SAVE_KEY), ORIGINAL_SAVE); eq(ls.peek(TEST_SAVE_KEY + '.bak'), ORIGINAL_BAK);
  eq(Save.getSaveBackend(), null);
  restoreGlobalLocalStorage();
}

// R1-b) end()에서 store.set(prior) throw → backend 유지(원본 write 차단) · completed 금지 · isolation-restore-failed
{
  const ls = new BrowserStorage({ [TEST_SAVE_KEY]: ORIGINAL_SAVE, [TEST_SAVE_KEY + '.bak']: ORIGINAL_BAK });
  withLocalStorage(ls); ls.resetCalls();
  const iso = createSaveIsolation({ localStorage: ls }, { saveKey: TEST_SAVE_KEY });
  const game = createFakeGame({ persist: () => { Save.save(game.getState()); } });
  const userState = { phase: 'TITLE', seed: 1, silver: 777, rpg: { dungeon: { activeRun: null, runs: 3 }, guild: {} }, __user: true };
  game.store.set(userState);
  const realSet = game.store.set.bind(game.store);
  let failRestore = false; let setCalls = 0;
  game.store.set = (n) => { setCalls += 1; if (failRestore) throw new Error('restore-boom'); realSet(n); };
  const nowRef = { t: 1000 };
  const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: iso, createFreshState: (seed) => game.createFreshState(seed), seed: 91 });
  const sr = ap.start();
  eq(sr.started, true);
  eq(setCalls, 1, 'fresh state 적용 1회');
  failRestore = true;
  drive(ap, game, nowRef, { maxLoops: 600, stepMs: 100 });
  const rep = ap.getReport();
  assertReportShape(rep);
  eq(rep.status, 'failed', '복원 실패를 completed로 보고하지 않는다');
  eq(rep.endReason, 'isolation-restore-failed');
  eq(rep.isolationRestoreOk, false);
  eq(rep.isolation.restoreOk, false);
  eq(rep.isolation.priorStateRestored, false);
  ok(String(rep.isolation.priorStateRestoreError).includes('restore-boom'), 'priorStateRestoreError: ' + rep.isolation.priorStateRestoreError);
  eq(rep.isolation.active, true, '복구 확인까지 메모리 backend 유지');
  eq(rep.isolation.explicitBackend, true);
  eq(rep.isolation.restorePending, true);
  eq(rep.summary.pass, AUTOPLAY_PLAN.length, '단계 자체는 수행됨');
  ok(Save.getSaveBackend() && Save.getSaveBackend().kind === 'memory-save-backend', 'backend=null로 해제 금지');
  eq(iso.verify(), true);
  // 원본 write 차단 확인 — 격리 backend 유지 중 Save.save는 메모리로만
  const probeState = game.getState();
  eq(Save.save(probeState), true);
  eq(ls.totalCalls(), 0, '복원 실패 후에도 원본 localStorage 접근 0');
  eq(ls.peek(TEST_SAVE_KEY), ORIGINAL_SAVE); eq(ls.peek(TEST_SAVE_KEY + '.bak'), ORIGINAL_BAK);
  eq(game.getState().__fresh, true, '임시 state가 원본 슬롯으로 저장되지 않음(store는 아직 fresh)');
  // 복구 가능해지면 재시도 end로 원래 state 복원 + backend 원복 성공
  failRestore = false;
  const e2 = iso.end(game.store);
  eq(e2.restoreOk, true); eq(e2.priorStateRestored, true); eq(e2.active, false); eq(e2.explicitBackend, false);
  eq(Save.getSaveBackend(), null);
  eq(game.getState().__user, true); eq(game.getState().silver, 777); eq(game.getState().phase, 'TITLE');
  eq(ls.totalCalls(), 0); eq(ls.peek(TEST_SAVE_KEY), ORIGINAL_SAVE);
  restoreGlobalLocalStorage();
}

// 실제 save.js와 같은 잠금 계약을 구현한 모의 saveApi — 우회 변조(steal)로 backend-stolen 경로 자체를 검증한다.
function createLockableFakeSaveApi() {
  let cur = null, lock = null;
  return {
    api: {
      createMemorySaveBackend: () => Save.createMemorySaveBackend(),
      setSaveBackend(next, token) {
        const target = next === undefined ? null : next;
        if (lock) {
          if (token !== lock.token) throw new Error('locked');
          if (target !== cur) throw new Error('release-required');
          return cur;
        }
        const prev = cur; cur = target; return prev;
      },
      releaseSaveBackend(token) {
        if (!lock) throw new Error('not-locked');
        if (token !== lock.token) throw new Error('denied');
        const prior = lock.prior; cur = prior; lock = null; return prior;
      },
      getSaveBackend() { return cur; },
      claimSaveBackendOwnership(b, token, prior) {
        if (cur !== b) return false;
        lock = { token, prior: prior === undefined || prior === null ? null : prior };
        return true;
      },
      getSaveBackendOwner() { return lock ? lock.token : null; },
    },
    steal(next) { cur = next; },
    peek: () => cur,
  };
}

// R2-a) 소유권 잠금 계약 — 실행 중 외부 setSaveBackend(null)/교체는 setter 자체가 즉시 거부 · 원본 불변 · 정상 완주(DOT #8000145218 P0)
{
  const ls = new BrowserStorage({ [TEST_SAVE_KEY]: ORIGINAL_SAVE, [TEST_SAVE_KEY + '.bak']: ORIGINAL_BAK });
  withLocalStorage(ls); ls.resetCalls();
  const iso = createSaveIsolation({ localStorage: ls }, { saveKey: TEST_SAVE_KEY });
  const game = createFakeGame({ persist: () => { Save.save(game.getState()); } });
  game.store.set({ phase: 'TITLE', seed: 1, silver: 42, rpg: { dungeon: { activeRun: null, runs: 1 }, guild: {} }, __user: true });
  const nowRef = { t: 1000 };
  const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: iso, createFreshState: (seed) => game.createFreshState(seed), seed: 44 });
  eq(ap.start().started, true);
  const ourBackend = Save.getSaveBackend();
  const owner = Save.getSaveBackendOwner();
  ok(ourBackend && ourBackend.kind === 'memory-save-backend'); eq(owner, iso.ownershipToken);
  eq(Save.isSaveBackendLocked(), true);
  let lockRejected = 0, wrongTokenRejected = 0, releaseRejected = 0;
  drive(ap, game, nowRef, {
    maxLoops: 600, stepMs: 100,
    onLoop: (n) => {
      if (n === 5) {
        // 외부 setSaveBackend(null) — 즉시 throw, backend 교체 0
        let e1 = null; try { Save.setSaveBackend(null); } catch (e) { e1 = e; }
        ok(e1 && e1.code === 'save-backend-locked', 'setSaveBackend(null) 즉시 거부: ' + (e1 && e1.code));
        lockRejected = e1 ? 1 : 0;
        // 다른 backend 교체 · 잘못된 token 도 거부
        let e2 = null; try { Save.setSaveBackend(Save.createMemorySaveBackend()); } catch (e) { e2 = e; }
        ok(e2 && /잠겨|locked/.test(String(e2.message)));
        let e3 = null; try { Save.setSaveBackend(null, 'wrong-token'); } catch (e) { e3 = e; }
        ok(e3 && /잠겨|locked/.test(String(e3.message))); wrongTokenRejected = e3 ? 1 : 0;
        // 같은 token이어도 해제는 releaseSaveBackend 전용
        let e4 = null; try { Save.setSaveBackend(null, iso.ownershipToken); } catch (e) { e4 = e; }
        ok(e4 && e4.code === 'save-backend-locked-release-required', 'token 일치도 setter 해제 거부: ' + (e4 && e4.code));
        // 잘못된 token으로 release 거부
        let e5 = null; try { Save.releaseSaveBackend('wrong-token'); } catch (e) { e5 = e; }
        ok(e5 && /token/.test(String(e5.message))); releaseRejected = e5 ? 1 : 0;
        // main visibility/beforeunload persist — 원본이 아니라 메모리 backend로만 향함
        eq(Save.save(game.getState()), true);
        eq(ls.totalCalls(), 0); eq(ls.peek(TEST_SAVE_KEY), ORIGINAL_SAVE); eq(ls.peek(TEST_SAVE_KEY + '.bak'), ORIGINAL_BAK);
        Save.clear(); // clear도 원본이 아닌 메모리 backend만
        eq(ls.totalCalls(), 0); eq(ls.peek(TEST_SAVE_KEY), ORIGINAL_SAVE);
      }
      if (ap.running) eq(Save.getSaveBackend(), ourBackend, 'loop ' + n + ': backend 유지');
      eq(ls.peek(TEST_SAVE_KEY), ORIGINAL_SAVE);
    },
  });
  eq(lockRejected, 1); eq(wrongTokenRejected, 1); eq(releaseRejected, 1);
  const rep = ap.getReport();
  assertReportShape(rep);
  eq(rep.status, 'completed', '외부 교체 거부 후 정상 완주');
  eq(rep.ownershipLost, false);
  eq(rep.isolationRestoreOk, true);
  eq(ls.totalCalls(), 0, '실행 전체에서 원본 localStorage 접근 0회');
  eq(ls.peek(TEST_SAVE_KEY), ORIGINAL_SAVE); eq(ls.peek(TEST_SAVE_KEY + '.bak'), ORIGINAL_BAK);
  eq(Save.getSaveBackend(), null, '정상 end에서만 release로 잠금 해제·원복');
  eq(Save.isSaveBackendLocked(), false);
  eq(Save.getSaveBackendOwner(), null);
  eq(game.getState().__user, true);
  restoreGlobalLocalStorage();
}

// R2-a2) 우회 변조로 backend 소유권이 실제로 사라지면 — 모든 tick/action 전 verify, 즉시 backend-stolen · end 성공 처리 금지
{
  const fake = createLockableFakeSaveApi();
  const iso = createSaveIsolation({}, { saveKey: TEST_SAVE_KEY, saveApi: fake.api });
  const game = createFakeGame();
  game.store.set({ phase: 'TITLE', seed: 1, silver: 42, rpg: { dungeon: { activeRun: null, runs: 1 }, guild: {} }, __user: true });
  const nowRef = { t: 1000 };
  const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: iso, createFreshState: (seed) => game.createFreshState(seed), seed: 44 });
  eq(ap.start().started, true);
  drive(ap, game, nowRef, {
    maxLoops: 600, stepMs: 100,
    onLoop: (n) => { if (n === 5) fake.steal(null); },
  });
  const rep = ap.getReport();
  assertReportShape(rep);
  eq(rep.status, 'failed'); eq(rep.endReason, 'backend-stolen'); eq(rep.cancelled, false);
  eq(rep.ownershipLost, true); eq(rep.isolationRestoreOk, false);
  eq(rep.isolation.restoreOk, false); eq(rep.isolation.ownershipLost, true); eq(rep.isolation.explicitBackend, false);
  eq(ap.running, false);
  eq(game.getState().__fresh, true, 'state 복원 시도 없음(안전 종료)');
  const dispBefore = JSON.stringify(game.counts.dispatch); const castBefore = JSON.stringify(game.counts.cast);
  const moveBefore = game.counts.setMove;
  nowRef.t += 500; game.advance(500); ap.tick();
  eq(JSON.stringify(game.counts.dispatch), dispBefore); eq(JSON.stringify(game.counts.cast), castBefore); eq(game.counts.setMove, moveBefore);
  // 소유권 mismatch 시 end()는 절대 성공 처리 금지 · 다른 backend도 건드리지 않음
  const other = Save.createMemorySaveBackend();
  fake.steal(other);
  let threw = null;
  try { iso.end(game.store); } catch (e) { threw = e; }
  ok(threw && /backend-stolen/.test(String(threw.message)), 'end must throw backend-stolen');
  eq(fake.peek(), other, '남의 backend를 건드리지 않는다');
}

// R2-b) action(dispatch/persist) 안의 외부 setSaveBackend(null)은 거부되어 무시되고 · 격리 유지 · 원본 불변 · 완주
{
  const ls = new BrowserStorage({ [TEST_SAVE_KEY]: ORIGINAL_SAVE });
  withLocalStorage(ls); ls.resetCalls();
  const iso = createSaveIsolation({ localStorage: ls }, { saveKey: TEST_SAVE_KEY });
  let gameRef = null; let threwInsidePersist = 0;
  const game = createFakeGame({ persist: () => { if (gameRef && gameRef.getState().phase === 'HUB' && gameRef.counts.dispatch.START_GAME === 1) { try { Save.setSaveBackend(null); } catch { threwInsidePersist = 1; } } Save.save(gameRef.getState()); } });
  gameRef = game;
  game.store.set({ phase: 'TITLE', seed: 1, silver: 42, rpg: { dungeon: { activeRun: null, runs: 1 }, guild: {} }, __user: true });
  const nowRef = { t: 100 };
  const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: iso, createFreshState: (seed) => game.createFreshState(seed), seed: 45 });
  eq(ap.start().started, true);
  drive(ap, game, nowRef, { maxLoops: 600, stepMs: 100 });
  eq(threwInsidePersist, 1, 'persist 중 외부 해제 시도가 setter에서 거부됨');
  const rep = ap.getReport();
  eq(rep.status, 'completed');
  eq(rep.ownershipLost, false);
  eq(game.counts.dispatch.START_GAME, 1);
  eq(ls.totalCalls(), 0, '원본 localStorage 접근 0회');
  eq(ls.peek(TEST_SAVE_KEY), ORIGINAL_SAVE);
  eq(Save.getSaveBackend(), null);
  eq(game.getState().__user, true);
  restoreGlobalLocalStorage();
}

// R2-b2) action(dispatch) 안에서 우회 변조로 backend가 실제로 바뀌는 반례 — 그 결과 반영 없이 즉시 backend-stolen
{
  const fake = createLockableFakeSaveApi();
  const iso = createSaveIsolation({}, { saveKey: TEST_SAVE_KEY, saveApi: fake.api });
  let gameRef = null;
  const game = createFakeGame({ persist: () => { if (gameRef && gameRef.getState().phase === 'HUB' && gameRef.counts.dispatch.START_GAME === 1) fake.steal(null); } });
  gameRef = game;
  game.store.set({ phase: 'TITLE', seed: 1, silver: 42, rpg: { dungeon: { activeRun: null, runs: 1 }, guild: {} }, __user: true });
  const nowRef = { t: 100 };
  const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: iso, createFreshState: (seed) => game.createFreshState(seed), seed: 45 });
  eq(ap.start().started, true);
  for (let i = 0; i < 5; i++) { nowRef.t += 100; game.advance(100); ap.tick(); }
  const rep = ap.getReport();
  eq(rep.status, 'failed'); eq(rep.endReason, 'backend-stolen'); eq(rep.ownershipLost, true);
  eq(game.counts.dispatch.START_GAME, 1);
  eq(Object.keys(game.counts.cast).length, 0, '소유권 상실 후 엔진 action 0');
  eq(game.counts.setMove, 0); eq(game.counts.autoHunt, 0); eq(game.counts.dodge, 0);
}

// R3-a) 설치 래퍼 lifecycle — 중복 start는 기존 타이머/리스너 유지 · 설치 실패 fail-close · destroy 후 재사용 방지
{
  const game = createFakeGame();
  const env = makeHookEnv({ search: '?autoplay=1' });
  attachGame(env, game);
  const ap = installDeviceQaAutoplay(env, { force: true, search: '?autoplay=1', hook: null, game, createFreshState: (seed) => game.createFreshState(seed), now: () => env.__getNow(), seed: 5 });
  ok(ap);
  const r1 = ap.start();
  eq(r1.started, true);
  const timerIds = [...env.__timers.keys()];
  eq(timerIds.length, 1);
  eq((env.__winListeners.pagehide || []).length, 1);
  const docVis = (env.__docListeners.visibilitychange || []).length;
  // 연타 — alreadyRunning true · 타이머/리스너 유지(중단 금지)
  const r2 = ap.start();
  eq(r2.alreadyRunning, true);
  eq(ap.running, true);
  eq(env.__timers.size, 1, '연타 후에도 타이머 유지');
  eq([...env.__timers.keys()][0], timerIds[0]);
  eq((env.__winListeners.pagehide || []).length, 1, '연타 후에도 pagehide 리스너 유지');
  eq((env.__docListeners.visibilitychange || []).length, docVis);
  eq(Save.getSaveBackend().kind, 'memory-save-backend');
  ap.destroy();
  eq(Object.prototype.hasOwnProperty.call(env, '__DARKSALT_DEVQA_AUTOPLAY__'), false);
  eq(env.__timers.size, 0);
  eq((env.__winListeners.pagehide || []).length, 0);
  eq((env.__docListeners.visibilitychange || []).length, docVis - 1);
  eq(Save.getSaveBackend(), null, 'destroy 시 실행기 취소 + backend 원복');
  // destroy 후 API 재사용 방지
  const after = ap.start();
  eq(after.started, false); eq(after.reason, 'destroyed');
  eq(ap.cancel(), false);
  eq(ap.running, false);
  const snapAfter = JSON.stringify(ap.getSnapshot());
  eq(JSON.stringify(ap.getSnapshot()), snapAfter);
  // install 후변이: 새 설치 가능(전역 정리됨)
  const env2 = makeHookEnv({ search: '?autoplay=1' });
  const game2 = createFakeGame(); attachGame(env2, game2);
  const ap2 = installDeviceQaAutoplay(env2, { force: true, search: '?autoplay=1', hook: null, game: game2, createFreshState: (seed) => game2.createFreshState(seed), now: () => env2.__getNow(), seed: 5 });
  ok(ap2 && env2.__DARKSALT_DEVQA_AUTOPLAY__ === ap2);
  // 시작 전 cancel(실패 false)라도 타이머/리스너 정리 상태 유지
  eq(ap2.cancel('not-running'), false);
  eq(env2.__timers.size, 0);
  eq((env2.__winListeners.pagehide || []).length, 0);
  ap2.destroy();
}

// R3-b) setInterval throw → fail-close 정리(started:false · timer-install-failed · 타이머/리스너/backend 정리)
{
  const game = createFakeGame();
  game.store.set({ phase: 'TITLE', seed: 1, silver: 42, rpg: { dungeon: { activeRun: null, runs: 1 }, guild: {} }, __user: true });
  const env = makeHookEnv({ search: '?autoplay=1' });
  attachGame(env, game);
  env.setInterval = () => { throw new Error('timer-boom'); };
  const ap = installDeviceQaAutoplay(env, { force: true, search: '?autoplay=1', hook: null, game, createFreshState: (seed) => game.createFreshState(seed), now: () => env.__getNow(), seed: 5 });
  const r = ap.start();
  eq(r.started, false); eq(r.reason, 'timer-install-failed'); eq(r.endReason, 'timer-install-failed'); eq(r.status, 'failed');
  eq(ap.running, false);
  eq(env.__timers.size, 0);
  eq((env.__winListeners.pagehide || []).length, 0);
  eq((env.__docListeners.visibilitychange || []).length, 0);
  eq(Save.getSaveBackend(), null, 'fail-close backend 원복');
  const rep = ap.getReport();
  eq(rep.status, 'failed'); eq(rep.endReason, 'timer-install-failed');
  eq(rep.steps.length, 0);
  eq(Object.keys(game.counts.dispatch).length, 0);
  eq(game.getState().__user, true);
  ap.destroy();
}

// R3-c) 리스너 설치 실패(pagehide 추가 후 beforeunload throw) → 부분 리스너 롤백 + fail-close
{
  const game = createFakeGame();
  game.store.set({ phase: 'TITLE', seed: 1, silver: 42, rpg: { dungeon: { activeRun: null, runs: 1 }, guild: {} }, __user: true });
  const env = makeHookEnv({ search: '?autoplay=1' });
  attachGame(env, game);
  const origAdd = env.addEventListener;
  env.addEventListener = (t, fn) => { if (t === 'beforeunload') throw new Error('listener-boom'); origAdd(t, fn); };
  const ap = installDeviceQaAutoplay(env, { force: true, search: '?autoplay=1', hook: null, game, createFreshState: (seed) => game.createFreshState(seed), now: () => env.__getNow(), seed: 5 });
  const r = ap.start();
  eq(r.started, false); eq(r.reason, 'listener-install-failed'); eq(r.status, 'failed');
  eq(ap.running, false);
  eq(env.__timers.size, 0, '리스너 실패 시 타이머 정리');
  eq((env.__winListeners.pagehide || []).length, 0, '부분 설치 pagehide 롤백');
  eq((env.__docListeners.visibilitychange || []).length, 0, 'visibilitychange 미설치');
  eq(Save.getSaveBackend(), null);
  eq(Object.keys(game.counts.dispatch).length, 0);
  eq(game.getState().__user, true);
  ap.destroy();
}

// R4-a) 훅 autoplay:false — 배지 자동 테스트 버튼 생성 금지 · 로더/자동 시작 금지
{
  let loaderCalls = 0;
  const env = makeHookEnv({ search: '?v=90&devqa=1&autoplay=1' });
  const game = createFakeGame(); attachGame(env, game);
  const hook = installDeviceQaHook(env, { search: '?v=90&devqa=1&autoplay=1', autoplay: false, loadAutoplay: () => { loaderCalls += 1; return Promise.resolve(null); } });
  await flush();
  eq(loaderCalls, 0, 'autoplay:false 이면 자동 로더 미호출');
  eq(env.__DARKSALT_DEVQA_AUTOPLAY__, undefined);
  const badge = env.__doc.body.children.find((n) => n.id === 'darksaltDevQaBadge');
  ok(badge);
  const panel = badge.children[1];
  const btns = panel.children[2];
  eq(btns.children.length, 4);
  eq(btnLabels(btns), '복사,JSON 저장,리셋,숨기기');
  eq(panel.children.length, 4, 'autoplay:false 이면 자동 테스트 버튼 행이 없다');
  eq(panel.children[4], undefined);
  // 모든 텍스트에 자동 테스트 버튼 부재
  const allLabels = [];
  (function walk(n) { if (n && typeof n.textContent === 'string' && n.textContent.includes('자동 테스트')) allLabels.push(n.textContent); (n.children || []).forEach(walk); })(badge);
  eq(allLabels.length, 0);
  const p = hook.startAutoplay({ autoStart: true });
  await flush();
  eq(loaderCalls, 0, 'startAutoplay도 gate에 막힘');
  eq(env.__DARKSALT_DEVQA_AUTOPLAY__, undefined);
  hook.destroy();
}

// R4-c) 훅 stop/reset 정책 — 측정만 멈추고/리셋하며 실행 중 자동플레이를 취소하지 않는다(취소는 cancel/destroy만)
{
  const env = makeHookEnv({ search: '?v=90&devqa=1&autoplay=1' });
  const game = createFakeGame(); attachGame(env, game);
  game.store.set({ phase: 'TITLE', seed: 1, silver: 42, rpg: { dungeon: { activeRun: null, runs: 1 }, guild: {} }, __user: true });
  const hook = installDeviceQaHook(env, { search: '?v=90&devqa=1&autoplay=1', badge: false, loadAutoplay: () => import('../src/dungeon/device_qa_autoplay_v1.js') });
  await flush();
  const ap = env.__DARKSALT_DEVQA_AUTOPLAY__;
  ok(ap && ap.running === true);
  hook.stop();
  eq(ap.running, true, 'hook.stop()은 자동플레이를 취소하지 않는다(측정만 정지)');
  hook.reset();
  eq(ap.running, true, 'hook.reset()은 자동플레이를 취소하지 않는다(측정만 리셋)');
  eq(env.__timers.size, 1);
  ap.cancel('cleanup');
  eq(ap.running, false);
  hook.destroy();
  eq(Save.getSaveBackend(), null);
  eq(game.getState().__user, true);
}

// R4-b) dynamic import 대기 중 취소/훅 destroy → 늦은 .then()으로 시작 금지(통합 generation token)
{
  const mod = await import('../src/dungeon/device_qa_autoplay_v1.js');
  // (1) 배지 [자동 테스트 시작] → 대기 중 [자동 테스트 중단] 취소
  let resolveLoader = null;
  const deferredPromise = new Promise((r) => { resolveLoader = r; });
  const env = makeHookEnv({ search: '?v=90&devqa=1' });
  const game = createFakeGame(); attachGame(env, game);
  const hook = installDeviceQaHook(env, { search: '?v=90&devqa=1', loadAutoplay: () => deferredPromise });
  hook.toggleBadgePanel();
  const badge = env.__doc.body.children.find((n) => n.id === 'darksaltDevQaBadge');
  const autoRow = badge.children[1].children[4];
  autoRow.children[0].click(); // 시작 준비 중(import 대기)
  eq(env.__DARKSALT_DEVQA_AUTOPLAY__, undefined);
  autoRow.children[1].click(); // 대기 중 취소
  resolveLoader(mod);
  await flush();
  eq(env.__DARKSALT_DEVQA_AUTOPLAY__, undefined, '대기 중 취소 후 늦은 import는 설치/시작 금지');
  hook.destroy();

  // (2) 대기 중 hook.destroy() → 늦은 .then() 시작 금지
  let resolveLoader2 = null;
  const deferredPromise2 = new Promise((r) => { resolveLoader2 = r; });
  const env2 = makeHookEnv({ search: '?v=90&devqa=1&autoplay=1' });
  const game2 = createFakeGame(); attachGame(env2, game2);
  const hook2 = installDeviceQaHook(env2, { search: '?v=90&devqa=1&autoplay=1', badge: false, loadAutoplay: () => deferredPromise2 });
  eq(env2.__DARKSALT_DEVQA_AUTOPLAY__, undefined);
  hook2.destroy();
  resolveLoader2(mod);
  await flush();
  eq(env2.__DARKSALT_DEVQA_AUTOPLAY__, undefined, 'destroy 후 늦은 import는 시작 금지');

  // (3) hook.destroy() → 실행 중 실행기 자동 취소 + 정리
  const env3 = makeHookEnv({ search: '?v=90&devqa=1&autoplay=1' });
  const game3 = createFakeGame(); attachGame(env3, game3);
  game3.store.set({ phase: 'TITLE', seed: 1, silver: 42, rpg: { dungeon: { activeRun: null, runs: 1 }, guild: {} }, __user: true });
  const hook3 = installDeviceQaHook(env3, { search: '?v=90&devqa=1&autoplay=1', badge: false, loadAutoplay: () => import('../src/dungeon/device_qa_autoplay_v1.js') });
  await flush();
  const ap3 = env3.__DARKSALT_DEVQA_AUTOPLAY__;
  ok(ap3 && ap3.running === true);
  eq(env3.__timers.size, 1);
  hook3.destroy();
  eq(ap3.running, false, 'hook.destroy()가 실행기를 자동 취소');
  eq(ap3.getReport().status, 'cancelled');
  eq(ap3.getReport().endReason, 'hook-destroy');
  eq(env3.__DARKSALT_DEVQA_AUTOPLAY__, undefined);
  eq(env3.__timers.size, 0);
  eq((env3.__winListeners.pagehide || []).length, 0);
  eq(Save.getSaveBackend(), null);
  eq(game3.getState().__user, true);
}

// R5) capture identity 고정 — 도중 hook reset(runId first→second) → 첫 신원 유지 · 변경 감지 실패 · rawCaptureRef null · exact:false 유지
{
  const env = makeHookEnv({ search: '?v=90&devqa=1&autoplay=1' });
  const game = createFakeGame(); attachGame(env, game);
  game.store.set({ phase: 'TITLE', seed: 1, silver: 42, rpg: { dungeon: { activeRun: null, runs: 1 }, guild: {} }, __user: true });
  const hook = installDeviceQaHook(env, { search: '?v=90&devqa=1&autoplay=1', badge: false, loadAutoplay: () => import('../src/dungeon/device_qa_autoplay_v1.js') });
  await flush();
  const ap = env.__DARKSALT_DEVQA_AUTOPLAY__;
  ok(ap && ap.running === true);
  const firstRunId = hook.getReport().render.runId;
  ok(typeof firstRunId === 'string' && firstRunId.length > 0);
  // 몇 틱 진행해 실제 pass step을 만든다
  for (let i = 0; i < 4; i++) { env.__advance(100); env.__raf.step(); game.advance(100); ap.tick(); }
  ok(ap.running === true);
  const runningRep = ap.getReport();
  eq(runningRep.status, 'running');
  eq(runningRep.runId, firstRunId);
  ok(runningRep.rawCaptureRef && runningRep.rawCaptureRef.runId === firstRunId);
  eq(runningRep.rawCaptureRef.buildExact, false, 'exact:false 유지');
  eq(runningRep.captureIdentityFrozen, true);
  const stepsBefore = runningRep.steps.length;
  ok(stepsBefore >= 1, 'steps before drift: ' + stepsBefore);
  // 훅 신원 변경(first → second)
  hook.reset();
  const secondRunId = hook.getReport().render.runId;
  ok(secondRunId !== firstRunId, 'hook runId changed');
  // getReport()에서 즉시 감지 — runId는 최초(first) 고정, second로 덮지 않는다
  const rep = ap.getReport();
  assertReportShape(rep);
  eq(rep.status, 'failed');
  eq(rep.endReason, 'capture-identity-changed');
  eq(rep.runId, firstRunId, 'runId는 최초 고정값 유지(second 아님)');
  eq(rep.attachable, undefined); // attachable은 내부 키 아님
  eq(rep.rawCaptureRef, null, '신원 변경 후 rawCaptureRef 비움');
  ok(rep.captureIdentityMismatch && Array.isArray(rep.captureIdentityMismatch.fields));
  ok(rep.captureIdentityMismatch.fields.includes('runId'));
  ok(rep.captureIdentityMismatch.fields.includes('epoch'));
  eq(rep.captureIdentityMismatch.expected.runId, firstRunId);
  eq(rep.captureIdentityMismatch.observed.runId, secondRunId);
  ok(rep.steps.length >= stepsBefore, '기존 step 유지');
  for (let i = 0; i < stepsBefore; i++) eq(rep.steps[i].id, runningRep.steps[i].id);
  eq(rep.summary.pass >= 1, true);
  // 훅 보고서에 첨부된 스냅샷도 최초 신원 유지 · 두 번째 신원과 섞이지 않음
  const hrAfter = hook.getReport();
  ok(hrAfter.autoplayReport && hrAfter.autoplayReport.runId === firstRunId);
  eq(hrAfter.autoplayReport.status, 'failed');
  eq(hrAfter.autoplayReport.endReason, 'capture-identity-changed');
  eq(hrAfter.autoplayReport.rawCaptureRef, null);
  eq(Save.getSaveBackend(), null, '신원 변경 실패 종료 시 격리 정리');
  eq(game.getState().__user, true);
  hook.destroy();
}

// R6) exportCombinedReportJson 단일 snapshot — outer/embedded 동일 report · rawCaptureRef/durationMs 불일치 0 · #638 strict parser 호환
{
  const env = makeHookEnv({ search: '?v=90&devqa=1' });
  const hook = installDeviceQaHook(env, { search: '?v=90&devqa=1', badge: false });
  const game = createFakeGame(); attachGame(env, game);
  game.store.set({ phase: 'TITLE', seed: 1, silver: 42, rpg: { dungeon: { activeRun: null, runs: 1 }, guild: {} }, __user: true });
  const ap = createDeviceQaAutoplay(env, { game, hook, now: () => env.__getNow(), isolation: null, titleOnly: false, createFreshState: (seed) => game.createFreshState(seed), seed: 404 });
  env.__DARKSALT_DEVQA_AUTOPLAY__ = ap;
  ap.start();
  // 진행 중(running) combined — 실제로 실패하던 반례: outer rawCaptureRef 있음 · inner null · durationMs 불일치
  for (let i = 0; i < 8; i++) { env.__advance(100); env.__raf.step(); for (let k = 0; k < 3; k++) gameRender(env, hook); game.advance(100); ap.tick(); }
  ok(ap.running === true);
  const combinedJson = ap.exportCombinedReportJson();
  const combined = JSON.parse(combinedJson);
  eq(combined.schema, AUTOPLAY_COMBINED_SCHEMA);
  const outer = combined.autoplayReport;
  const inner = combined.devqaReport.autoplayReport;
  ok(outer && inner);
  eq(outer.status, 'running');
  ok(outer.rawCaptureRef && outer.rawCaptureRef.available === true);
  eq(JSON.stringify(inner), JSON.stringify(outer), 'outer/embedded report 완전 동일(단일 snapshot)');
  eq(inner.rawCaptureRef.runId, outer.rawCaptureRef.runId);
  eq(inner.rawCaptureRef.summary.samples, outer.rawCaptureRef.summary.samples);
  eq(inner.durationMs, outer.durationMs);
  eq(outer.durationMs, inner.durationMs);
  eq(outer.rawCaptureRef.buildExact, false);
  // #638 strict parser: combined → ok · autoplay normalize invalid 아님
  const parsedRunning = MuseReport638.parseInputText(combinedJson);
  eq(parsedRunning.ok, true, 'MUSE #638 combined parse ok: ' + JSON.stringify(parsedRunning.errors));
  eq(parsedRunning.kind, 'darksalt.devqa.combined.v1');
  const refinedRunning = MuseReport638.validateAutoplayReportShape(parsedRunning.autoplayReport);
  eq(refinedRunning.ok, true, 'strict autoplayReport shape ok: ' + JSON.stringify(refinedRunning.errors));
  const normRunning = MuseAutoplay638.normalizeAutoplay(parsedRunning.autoplayReport);
  ok(normRunning.link !== 'invalid', 'normalizeAutoplay invalid 아님: ' + JSON.stringify(normRunning.reasons));
  eq(normRunning.identity.runId, outer.runId);
  ok(!normRunning.reasons.includes('wrapper-runId') && !normRunning.reasons.includes('wrapper-build'));
  // export → re-import 대조(같은 텍스트 재파싱)
  const reimportRunning = MuseReport638.parseInputText(combinedJson);
  eq(reimportRunning.ok, true);
  eq(JSON.stringify(reimportRunning.autoplayReport), JSON.stringify(parsedRunning.autoplayReport));
  const previewRunning = MuseAutoplay638.previewAutoplayText(JSON.stringify(combined.autoplayReport), MuseAutoplay638.captureIdentityFromProvenance(combined.provenance));
  ok(previewRunning.link !== 'invalid');
  // 완료까지 진행 → completed combined strict 검증
  let guard = 0;
  while (ap.running && guard < 600) {
    env.__advance(100); env.__raf.step();
    for (let k = 0; k < 3; k++) gameRender(env, hook);
    game.advance(100); ap.tick(); guard += 1;
  }
  eq(ap.getReport().status, 'completed');
  const doneJson = ap.exportCombinedReportJson();
  const done = JSON.parse(doneJson);
  eq(done.autoplayReport.status, 'completed');
  eq(JSON.stringify(done.devqaReport.autoplayReport), JSON.stringify(done.autoplayReport), '완료 combined 단일 snapshot');
  const parsedDone = MuseReport638.parseInputText(doneJson);
  eq(parsedDone.ok, true, 'MUSE #638 completed combined parse ok: ' + JSON.stringify(parsedDone.errors));
  eq(MuseAutoplay638.normalizeAutoplay(parsedDone.autoplayReport).link !== 'invalid', true);
  // standalone #635 export의 autoplayReport도 strict 검증 통과
  const standaloneParsed = MuseReport638.parseInputText(hook.exportReportJson());
  eq(standaloneParsed.ok, true, 'MUSE #638 standalone hook export parse ok: ' + JSON.stringify(standaloneParsed.errors));
  eq(standaloneParsed.autoplayAttached, true);
  const doneReimport = MuseReport638.parseInputText(doneJson);
  eq(JSON.stringify(doneReimport.autoplayReport), JSON.stringify(parsedDone.autoplayReport));
  hook.destroy();
}

// R6-b) 실패/취소 상태의 combined — outer/embedded 동일 · #638 strict parser 정상
{
  // 실패 상태
  const envF = makeHookEnv({ search: '?v=90&devqa=1' });
  const hookF = installDeviceQaHook(envF, { search: '?v=90&devqa=1', badge: false });
  const gameF = createFakeGame({ dieOnHit: true }); attachGame(envF, gameF);
  const apF = createDeviceQaAutoplay(envF, { game: gameF, hook: hookF, now: () => envF.__getNow(), isolation: null, titleOnly: false, createFreshState: (seed) => gameF.createFreshState(seed), seed: 501 });
  envF.__DARKSALT_DEVQA_AUTOPLAY__ = apF;
  apF.start();
  let gF = 0;
  while (apF.running && gF < 500) { envF.__advance(100); envF.__raf.step(); gameF.advance(100); apF.tick(); gF += 1; }
  eq(apF.getReport().status, 'failed');
  const failJson = apF.exportCombinedReportJson();
  const failObj = JSON.parse(failJson);
  eq(JSON.stringify(failObj.devqaReport.autoplayReport), JSON.stringify(failObj.autoplayReport));
  const pf = MuseReport638.parseInputText(failJson);
  eq(pf.ok, true, 'failed combined strict: ' + JSON.stringify(pf.errors));
  ok(MuseAutoplay638.normalizeAutoplay(pf.autoplayReport).link !== 'invalid');
  ok(MuseAutoplay638.previewAutoplayText(failJson).link === 'invalid'); // combined wrapper를 autoplay 단독으로 넣으면 invalid(정상)
  hookF.destroy();

  // 취소 상태
  const envC = makeHookEnv({ search: '?v=90&devqa=1' });
  const hookC = installDeviceQaHook(envC, { search: '?v=90&devqa=1', badge: false });
  const gameC = createFakeGame(); attachGame(envC, gameC);
  const apC = createDeviceQaAutoplay(envC, { game: gameC, hook: hookC, now: () => envC.__getNow(), isolation: null, titleOnly: false, createFreshState: (seed) => gameC.createFreshState(seed), seed: 502 });
  envC.__DARKSALT_DEVQA_AUTOPLAY__ = apC;
  apC.start();
  for (let i = 0; i < 5; i++) { envC.__advance(100); envC.__raf.step(); gameC.advance(100); apC.tick(); }
  eq(apC.cancel('user-stop'), true);
  eq(apC.getReport().status, 'cancelled');
  const cancelJson = apC.exportCombinedReportJson();
  const cancelObj = JSON.parse(cancelJson);
  eq(JSON.stringify(cancelObj.devqaReport.autoplayReport), JSON.stringify(cancelObj.autoplayReport));
  const pc = MuseReport638.parseInputText(cancelJson);
  eq(pc.ok, true, 'cancelled combined strict: ' + JSON.stringify(pc.errors));
  ok(MuseAutoplay638.normalizeAutoplay(pc.autoplayReport).link !== 'invalid');
  hookC.destroy();
}

// R7-a) 명시 액션·영수증 강제 — before/after runId·phase가 구조화 필드로 실제로 담긴다(receiptId는 짧게)
{
  const game = createFakeGame();
  const nowRef = { t: 0 };
  const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: null, titleOnly: false, createFreshState: (seed) => game.createFreshState(seed), seed: 71 });
  ap.start();
  drive(ap, game, nowRef, { maxLoops: 600, stepMs: 100 });
  const rep = ap.getReport();
  eq(rep.status, 'completed');
  const byId = Object.fromEntries(rep.steps.map((s) => [s.id, s]));
  ok(byId['start'].receiptId.includes('fsm:START_GAME=ok'), 'start receipt: ' + byId['start'].receiptId);
  eq(byId['start'].beforePhase, 'TITLE'); eq(byId['start'].afterPhase, 'HUB');
  eq(byId['start'].beforeRunId, null); eq(byId['start'].afterRunId, null);
  ok(byId['enter-village'].receiptId.includes('fsm:ENTER_DUNGEON'), 'enter-village receipt: ' + byId['enter-village'].receiptId);
  eq(byId['enter-village'].beforePhase, 'HUB'); eq(byId['enter-village'].afterPhase, 'DUNGEON');
  eq(byId['enter-village'].beforeRunId, null); ok(typeof byId['enter-village'].afterRunId === 'string' && byId['enter-village'].afterRunId.startsWith('run-'), 'afterRunId: ' + byId['enter-village'].afterRunId);
  ok(byId['enter-floor-1'].receiptId.includes('fsm:DUNGEON_WARP') && byId['enter-floor-1'].receiptId.includes('floor=0->1'), 'enter-floor-1 receipt: ' + byId['enter-floor-1'].receiptId);
  eq(byId['enter-floor-1'].beforeRunId, byId['enter-floor-1'].afterRunId, 'enter-floor-1 same runId before/after');
  eq(byId['enter-floor-1'].beforePhase, 'DUNGEON'); eq(byId['enter-floor-1'].afterPhase, 'DUNGEON');
  for (const id of ['world-ready', 'start', 'enter-village', 'village-move', 'enter-floor-1', 'move', 'attack', 'skill', 'potion', 'dodge', 'auto-combat']) {
    ok(typeof byId[id].beforePhase === 'string' && typeof byId[id].afterPhase === 'string', id + ' structured phase: ' + byId[id].receiptId);
  }
  for (const id of ['village-move', 'enter-floor-1', 'move', 'attack', 'skill', 'potion', 'dodge', 'auto-combat']) {
    eq(byId[id].beforeRunId, byId[id].afterRunId, id + ' same runId before/after');
    ok(typeof byId[id].beforeRunId === 'string' && byId[id].beforeRunId.startsWith('run-'), id + ' beforeRunId: ' + byId[id].beforeRunId);
    eq(byId[id].beforePhase, 'DUNGEON'); eq(byId[id].afterPhase, 'DUNGEON');
  }
  ok(rep.steps.every((s) => s.receiptId.length <= 120));
  ok(rep.steps.every((s) => !s.receiptId.includes('runId=') && !s.receiptId.includes('phase=')), 'receiptId는 짧은 증거 문자열 — before/after는 구조화 필드로 분리');
  eq(rep.captureIdentitySource, 'attemptId-fallback-not-identity', '훅 없는 독립 실행은 attemptId 대체이며 capture identity 아님');
  eq(rep.captureIdentityFrozen, false);
  // 소유권 종료 후 상태 복원·격리 해제 없음(isolation:null) 정상
  eq(ap.running, false);
}

// R7-b) 기존 상태만으로 START pass 금지 — fresh state가 이미 HUB면 START_GAME dispatch 없이 pass 불가
{
  const game = createFakeGame();
  const nowRef = { t: 0 };
  const ap = createDeviceQaAutoplay({}, {
    game, hook: null, now: () => nowRef.t, isolation: null, titleOnly: false, seed: 72,
    createFreshState: (seed) => ({ phase: 'HUB', seed, rpg: { dungeon: { activeRun: null, runs: 0 }, guild: {} } }),
  });
  ap.start();
  drive(ap, game, nowRef, { maxLoops: 400, stepMs: 100 });
  const rep = ap.getReport();
  assertReportShape(rep);
  eq(rep.status, 'failed');
  const last = rep.steps[rep.steps.length - 1];
  eq(last.id, 'start');
  ok(last.outcome === 'fail', 'start must fail without dispatch: ' + JSON.stringify(last));
  ok(String(last.reason).includes('start-without-title'), 'reason: ' + last.reason);
  eq(game.counts.dispatch.START_GAME || 0, 0, 'START_GAME dispatch 0회');
}

// R7-c) TITLE 전용 시작 가드 — 진행 중(HUB) state에서는 start 거부(입력 0 · 원본 불변)
{
  const ls = new BrowserStorage({ [TEST_SAVE_KEY]: ORIGINAL_SAVE, [TEST_SAVE_KEY + '.bak']: ORIGINAL_BAK });
  withLocalStorage(ls); ls.resetCalls();
  const iso = createSaveIsolation({ localStorage: ls }, { saveKey: TEST_SAVE_KEY });
  const game = createFakeGame({ persist: () => { Save.save(game.getState()); } });
  const hubState = { phase: 'HUB', seed: 3, silver: 999, rpg: { dungeon: { activeRun: null, runs: 3 }, guild: {} }, __user: true };
  game.store.set(hubState);
  const setsBefore = game.store.sets;
  const nowRef = { t: 100 };
  const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: iso, createFreshState: (seed) => game.createFreshState(seed), seed: 73 });
  const r = ap.start();
  eq(r.started, false); eq(r.reason, 'requires-title-phase'); eq(r.status, 'failed'); eq(r.endReason, 'not-title-phase');
  eq(ap.running, false);
  const rep = ap.getReport();
  eq(rep.status, 'failed'); eq(rep.endReason, 'not-title-phase');
  eq(rep.titleOnly, true); eq(rep.steps.length, 0);
  ok(String(rep.startFailure).includes('requires-title-phase'));
  eq(game.store.sets, setsBefore, 'state 교체 0회');
  eq(game.getState().__user, true); eq(game.getState().silver, 999);
  eq(Object.keys(game.counts.dispatch || {}).length, 0);
  eq(Object.keys(game.counts.cast || {}).length, 0);
  eq(game.counts.setMove, 0); eq(game.counts.autoHunt, 0); eq(game.counts.dodge, 0); eq(game.counts.debug, 0);
  eq(Save.getSaveBackend(), null, 'TITLE 아님 거부 시 isolation.begin/backend 설치 0');
  eq(ls.totalCalls(), 0); eq(ls.peek(TEST_SAVE_KEY), ORIGINAL_SAVE); eq(ls.peek(TEST_SAVE_KEY + '.bak'), ORIGINAL_BAK);
  // 같은 게임이라도 titleOnly:false(독립 QA 세션 명시)면 기존 HUB 상태에서 시작 가능
  ap.start(); // 위는 거부됐으므로 run이 finished 상태
  const ap2 = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: null, titleOnly: false, createFreshState: (seed) => game.createFreshState(seed), seed: 74 });
  const r2 = ap2.start();
  eq(r2.started, true);
  ap2.cancel('cleanup');
  restoreGlobalLocalStorage();
}

// R7-d) ENTER_DUNGEON이 실제 상태 전환 없이 ok만 반환하면 enter-village pass 금지(타임아웃까지 대기)
{
  const game = createFakeGame();
  const origDispatch = game.dispatch;
  game.dispatch = (intent) => (intent && intent.type === 'ENTER_DUNGEON' ? true : origDispatch(intent));
  const nowRef = { t: 0 };
  const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: null, titleOnly: false, createFreshState: (seed) => game.createFreshState(seed), seed: 75 });
  ap.start();
  drive(ap, game, nowRef, { maxLoops: 400, stepMs: 100 });
  const rep = ap.getReport();
  eq(rep.status, 'failed');
  const last = rep.steps[rep.steps.length - 1];
  eq(last.id, 'enter-village');
  eq(last.outcome, 'timeout', '상태 전환 없는 dispatch 성공은 pass 아님: ' + JSON.stringify(last));
  ok(rep.steps.filter((s) => s.id === 'enter-village').every((s) => s.outcome !== 'pass'));
}

// R7-e) beat-choice — 명시 시나리오 분기(제목 일치 + 지정 선택지)만 클릭 · 임의 선택지 클릭 금지
{
  const branches = AUTOPLAY_BEAT_CHOICE_BRANCHES;
  ok(branches.length >= 3);
  ok(branches.every((b) => typeof b.beatId === 'string' && typeof b.title === 'string' && Number.isSafeInteger(b.choiceIndex)));
  ok(!AUTOPLAY_ALLOWED_OVERLAY_CLICKS.some((r) => r.selector.includes('beat-choice')), 'generic beat-choice selector 제거');
  function makeBeatDoc(title, labelMap) {
    const clicked = [];
    const queried = [];
    const modal = {
      querySelector(sel) {
        queried.push(sel);
        if (sel === 'h2') return { textContent: title };
        const m = /\[data-idx="(\d+)"\]/.exec(sel);
        if (m && sel.includes('beat-choice')) {
          const idx = Number(m[1]);
          return { disabled: false, click() { clicked.push(idx); } };
        }
        return null;
      },
    };
    const doc = {
      querySelector(sel) {
        queried.push(sel);
        if (sel === '#dgModal:not([hidden])') return modal;
        return null;
      },
    };
    return { doc, clicked, queried };
  }
  // 허용된 분기 제목: 지정 choiceIndex만 클릭
  {
    const br = branches[0];
    const { doc, clicked, queried } = makeBeatDoc(br.title);
    const game = createFakeGame();
    const nowRef = { t: 0 };
    const ap = createDeviceQaAutoplay({ document: doc }, { game, hook: null, now: () => nowRef.t, isolation: null, titleOnly: false, createFreshState: (seed) => game.createFreshState(seed), seed: 76 });
    ap.start();
    drive(ap, game, nowRef, { maxLoops: 50, stepMs: 100 });
    ok(clicked.length > 0 && clicked.every((i) => i === br.choiceIndex), 'branch choiceIndex만 클릭: ' + JSON.stringify(clicked));
    ok(queried.some((s) => s.includes('[data-dg-act="beat-choice"]') && s.includes('data-idx="' + br.choiceIndex + '"')));
    ok(ap.getReport().overlaysDismissed > 0);
    ap.cancel('done');
  }
  // 허용되지 않은 제목: beat-choice를 아예 클릭하지 않는다
  {
    const { doc, clicked } = makeBeatDoc('알 수 없는 이야기 · 미등록 비트');
    const game = createFakeGame();
    const nowRef = { t: 0 };
    const ap = createDeviceQaAutoplay({ document: doc }, { game, hook: null, now: () => nowRef.t, isolation: null, titleOnly: false, createFreshState: (seed) => game.createFreshState(seed), seed: 77 });
    ap.start();
    drive(ap, game, nowRef, { maxLoops: 50, stepMs: 100 });
    eq(clicked.length, 0, '미등록 비트의 beat-choice는 클릭하지 않는다');
    ap.cancel('done');
  }
}

/* ─────────────────────────────────────────────────────────────
 * 11) DOT #8000145218 종합 RECHECK HOLD — 실제 host 연결·setter 잠금 5건 반례 회귀
 *   G1 P0 save.js setter 자체 소유권 잠금 + releaseSaveBackend + restorePending 새 실행 거부
 *   G2 P1 실제 ui.js queueMicrotask ENTER_DUNGEON(village:true) 자동 전환 수용 · 중복 진입 금지
 *   G3 P1 receiptId(짧게) ↔ before/after runId·phase 구조화 필드 분리 · 긴 seed/ID
 *   G4 P1 50ms tick 경량 identitySnapshot만 호출(full report는 종료/export만)
 *   G5 P1 훅 신원 부재/부분 누락 → 보수 중단 · 독립 QA는 명시 분리
 * ───────────────────────────────────────────────────────────── */

// G1-a) save.js setter 자체 소유권 잠금 + 전용 releaseSaveBackend API 계약
{
  const ls = new BrowserStorage({ [TEST_SAVE_KEY]: ORIGINAL_SAVE, [TEST_SAVE_KEY + '.bak']: ORIGINAL_BAK });
  withLocalStorage(ls); ls.resetCalls();
  eq(Save.getSaveBackend(), null); eq(Save.isSaveBackendLocked(), false);
  const mem = Save.createMemorySaveBackend();
  eq(Save.setSaveBackend(mem), null);
  eq(Save.setSaveBackend(mem), mem, '잠금 전 같은 backend 재설치 관례 유지');
  eq(Save.claimSaveBackendOwnership(mem, 'tok-1', null), true);
  eq(Save.claimSaveBackendOwnership(mem, 'other-token', null), false, '다른 token으로 재잠금 금지');
  eq(Save.getSaveBackendOwner(), 'tok-1');
  eq(Save.isSaveBackendLocked(), true);
  let e = null; try { Save.setSaveBackend(null); } catch (err) { e = err; }
  ok(e && e.code === 'save-backend-locked', '외부 setSaveBackend(null) 즉시 거부: ' + (e && e.code));
  e = null; try { Save.setSaveBackend(Save.createMemorySaveBackend()); } catch (err) { e = err; }
  ok(e && /잠겨|locks?ed/.test(String(e.message)), '외부 backend 교체 거부');
  e = null; try { Save.setSaveBackend(mem, 'wrong-token'); } catch (err) { e = err; }
  ok(e && e.code === 'save-backend-locked');
  eq(Save.getSaveBackend(), mem, '거부 후 backend 불변');
  eq(Save.setSaveBackend(mem, 'tok-1'), mem, '같은 backend·owner token은 no-op');
  e = null; try { Save.setSaveBackend(null, 'tok-1'); } catch (err) { e = err; }
  ok(e && e.code === 'save-backend-locked-release-required', 'token이 같아도 setter 해제 금지: ' + (e && e.code));
  e = null; try { Save.releaseSaveBackend('wrong-token'); } catch (err) { e = err; }
  ok(e && e.code === 'save-backend-release-denied', 'release token 불일치 거부');
  // 잠금 중 원본 localStorage save/clear/load/hasSave 접근 0회
  eq(Save.save({ v: 1, phase: 'HUB', seed: 1 }), true);
  Save.clear();
  eq(Save.hasSave(), false);
  eq(Save.load(), null);
  eq(ls.totalCalls(), 0, '잠금 중 원본 localStorage 접근 0회');
  eq(ls.peek(TEST_SAVE_KEY), ORIGINAL_SAVE); eq(ls.peek(TEST_SAVE_KEY + '.bak'), ORIGINAL_BAK);
  // 유효 token release → 이전 backend(prior=null) 원복 + 잠금 해제
  eq(Save.releaseSaveBackend('tok-1'), null);
  eq(Save.getSaveBackend(), null); eq(Save.isSaveBackendLocked(), false); eq(Save.getSaveBackendOwner(), null);
  // 잠금 해제 후에만 기본 localStorage 경로 복귀
  eq(Save.save({ v: 1, phase: 'HUB', seed: 2 }), true);
  ok(ls.totalCalls() > 0, '해제 후 기본 localStorage 경로 복귀');
  e = null; try { Save.releaseSaveBackend('tok-1'); } catch (err) { e = err; }
  ok(e && e.code === 'save-backend-not-locked');
  restoreGlobalLocalStorage();
}

// G1-b) restorePending — 안전 종료/재시도 안내 + 새 실행 즉시 거부 + 복원 재시도 후에만 새 실행 허용
{
  const ls = new BrowserStorage({ [TEST_SAVE_KEY]: ORIGINAL_SAVE, [TEST_SAVE_KEY + '.bak']: ORIGINAL_BAK });
  withLocalStorage(ls); ls.resetCalls();
  const iso = createSaveIsolation({ localStorage: ls }, { saveKey: TEST_SAVE_KEY });
  const game = createFakeGame({ persist: () => { Save.save(game.getState()); } });
  game.store.set({ phase: 'TITLE', seed: 1, silver: 777, rpg: { dungeon: { activeRun: null, runs: 3 }, guild: {} }, __user: true });
  const realSet = game.store.set.bind(game.store);
  let failRestore = false;
  game.store.set = (n) => { if (failRestore) throw new Error('restore-boom'); realSet(n); };
  const nowRef = { t: 1000 };
  const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: iso, createFreshState: (seed) => game.createFreshState(seed), seed: 91 });
  eq(ap.start().started, true);
  failRestore = true;
  drive(ap, game, nowRef, { maxLoops: 600, stepMs: 100 });
  const rep = ap.getReport();
  eq(rep.status, 'failed'); eq(rep.endReason, 'isolation-restore-failed');
  eq(rep.restorePending, true); eq(rep.isolation.restorePending, true); eq(rep.isolationRestoreOk, false);
  ok(typeof rep.restoreMessage === 'string' && rep.restoreMessage.includes('새로고침') && rep.restoreMessage.includes('재시도'), 'restoreMessage: ' + rep.restoreMessage);
  ok(typeof rep.isolation.restoreMessage === 'string' && rep.isolation.restoreMessage.length > 0);
  // 원본 write 차단 유지 + 잠금 유지
  ok(Save.getSaveBackend() && Save.getSaveBackend().kind === 'memory-save-backend');
  eq(Save.isSaveBackendLocked(), true);
  let le = null; try { Save.setSaveBackend(null); } catch (err) { le = err; }
  ok(le && le.code === 'save-backend-locked');
  eq(Save.save(game.getState()), true);
  eq(ls.totalCalls(), 0); eq(ls.peek(TEST_SAVE_KEY), ORIGINAL_SAVE); eq(ls.peek(TEST_SAVE_KEY + '.bak'), ORIGINAL_BAK);
  // restorePending 중 새 begin/새 실행 즉시 거부
  const b2 = iso.begin(game.store, 92);
  eq(b2.ok, false); eq(b2.beginError, 'restore-pending-retry-required'); eq(b2.restorePending, true);
  const dispBefore = JSON.stringify(game.counts.dispatch); const castBefore = JSON.stringify(game.counts.cast);
  const setsBefore2 = game.store.sets;
  const ap2 = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: iso, createFreshState: (seed) => game.createFreshState(seed), seed: 92 });
  const r2 = ap2.start();
  eq(r2.started, false); eq(r2.reason, 'isolation-failed'); eq(r2.restorePending, true);
  ok(typeof r2.restoreMessage === 'string' && r2.restoreMessage.includes('새로고침'));
  const rep2 = ap2.getReport();
  eq(rep2.status, 'failed'); eq(rep2.endReason, 'isolation-failed'); eq(rep2.restorePending, true); eq(rep2.isolation.restorePending, true);
  ok(String(rep2.isolationError).includes('restore-pending-retry-required'), 'isolationError: ' + rep2.isolationError);
  eq(rep2.steps.length, 0); eq(rep2.summary.pass, 0);
  eq(JSON.stringify(game.counts.dispatch), dispBefore, '새 실행 거부 — dispatch 0');
  eq(JSON.stringify(game.counts.cast), castBefore); eq(game.store.sets, setsBefore2);
  eq(ls.totalCalls(), 0); eq(ls.peek(TEST_SAVE_KEY), ORIGINAL_SAVE);
  // 복원 재시도(안전 종료) → 원래 state 복원 + 잠금 해제(prior null)
  failRestore = false;
  const e2 = iso.retryEnd(game.store);
  eq(e2.restoreOk, true); eq(e2.restorePending, false); eq(e2.priorStateRestored, true); eq(e2.active, false);
  eq(Save.getSaveBackend(), null); eq(Save.isSaveBackendLocked(), false);
  eq(game.getState().__user, true); eq(game.getState().silver, 777);
  eq(ls.totalCalls(), 0); eq(ls.peek(TEST_SAVE_KEY), ORIGINAL_SAVE);
  // 복원 완료 후에만 새 실행 허용
  const ap3 = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: iso, createFreshState: (seed) => game.createFreshState(seed), seed: 93 });
  eq(ap3.start().started, true); eq(ap3.cancel('cleanup'), true);
  eq(Save.getSaveBackend(), null);
  restoreGlobalLocalStorage();
}

// G1-c) restorePending — release 실패(backend 원복) 경로에서도 새 실행 거부 + 재시도 성공
{
  const fake = createLockableFakeSaveApi();
  let failRelease = true;
  const origRelease = fake.api.releaseSaveBackend;
  fake.api.releaseSaveBackend = (t) => { if (failRelease) { failRelease = false; throw new Error('release-boom'); } return origRelease(t); };
  const iso = createSaveIsolation({}, { saveKey: TEST_SAVE_KEY, saveApi: fake.api });
  const game = createFakeGame();
  game.store.set({ phase: 'TITLE', seed: 1, silver: 42, rpg: { dungeon: { activeRun: null, runs: 1 }, guild: {} }, __user: true });
  const nowRef = { t: 1000 };
  const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: iso, createFreshState: (seed) => game.createFreshState(seed), seed: 94 });
  eq(ap.start().started, true);
  drive(ap, game, nowRef, { maxLoops: 600, stepMs: 100 });
  const rep = ap.getReport();
  eq(rep.status, 'failed'); eq(rep.endReason, 'isolation-restore-failed');
  eq(rep.restorePending, true); eq(rep.isolation.restorePending, true);
  ok(String(rep.isolation.restoreError).includes('release-boom'), 'restoreError: ' + rep.isolation.restoreError);
  ok(fake.peek() && fake.peek().kind === 'memory-save-backend', '원복 실패 시 메모리 backend 유지');
  eq(iso.verify(), true);
  const b = iso.begin(game.store, 95);
  eq(b.ok, false); eq(b.beginError, 'restore-pending-retry-required');
  const e2 = iso.retryEnd(game.store);
  eq(e2.restoreOk, true); eq(e2.active, false); eq(fake.peek(), null);
  eq(game.getState().__user, true);
}

// G1 정적 — main.js 호스트 영수증 배선 · save.js lock/release · hook API 존재
{
  const mainSrcG = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  ok(mainSrcG.includes('noteHostDispatch') && mainSrcG.includes('__DARKSALT_DEVQA__') && mainSrcG.includes('getHostDispatchReceipts'));
  ok(!mainSrcG.includes('autoplay') && !mainSrcG.includes('device_qa_autoplay'), 'main.js는 자동플레이 모듈을 모른다(훅 API로만 통지)');
  const saveSrcG = fs.readFileSync(new URL('../src/save.js', import.meta.url), 'utf8');
  ok(saveSrcG.includes('releaseSaveBackend') && saveSrcG.includes('saveBackendLock') && saveSrcG.includes('save-backend-locked'));
  const hookSrcG = fs.readFileSync(new URL('../src/dungeon/device_qa_hook_v1.js', import.meta.url), 'utf8');
  ok(hookSrcG.includes('getIdentitySnapshot') && hookSrcG.includes('noteHostDispatch') && hookSrcG.includes('getHostDispatchReceipts'));
  const uiSrcG = fs.readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  ok(uiSrcG.includes("queueMicrotask(() => { legacyPhaseRedirect = false; if (s().phase === 'HUB') run({ type: 'ENTER_DUNGEON', village: true }); })"), '실제 ui.js microtask 패턴 존재');
}

// 호스트 dispatch 영수증 랩퍼 — main.dispatch 레시피(성공/실패 모두 before/after, 훅 통지) + ui.js HUB queueMicrotask 재현
function attachHostDispatch(game, opts = {}) {
  const log = [];
  let seq = 0;
  const orig = game.dispatch;
  const stateId = (s) => {
    const r = s && s.rpg && s.rpg.dungeon ? s.rpg.dungeon.activeRun : null;
    return { phase: s && typeof s.phase === 'string' ? s.phase : null, runId: r && r.id != null ? String(r.id) : null, floor: r && Number.isFinite(Number(r.floor)) ? Number(r.floor) : null };
  };
  const enqueueAutoEnter = () => {
    const times = opts.autoEnterCount != null ? opts.autoEnterCount : 1;
    for (let i = 0; i < times; i++) {
      queueMicrotask(() => {
        const s = game.getState();
        if (s && s.phase === 'HUB') game.dispatch({ type: 'ENTER_DUNGEON', village: true });
      });
    }
  };
  game.dispatch = (intent) => {
    const before = stateId(game.getState());
    const ok = orig(intent);
    const after = stateId(game.getState());
    if (!opts.silent) {
      const rec = {
        seq: ++seq, source: 'main.dispatch', type: intent && intent.type ? intent.type : null,
        village: !!(intent && intent.village === true),
        floor: intent && intent.floor !== undefined && Number.isFinite(Number(intent.floor)) ? Number(intent.floor) : null,
        ok: !!ok, before, after, at: Date.now(),
      };
      log.push(rec);
      if (opts.hook && typeof opts.hook.noteHostDispatch === 'function') opts.hook.noteHostDispatch(rec);
    }
    if (ok && intent && intent.type === 'START_GAME' && opts.autoEnterOnStart) enqueueAutoEnter();
    return ok;
  };
  game.getHostDispatchReceipts = () => log.map((r) => ({ ...r, before: { ...r.before }, after: { ...r.after } }));
  return { log, restore() { game.dispatch = orig; } };
}

// G2-a) 실제 [START_GAME, ENTER_DUNGEON(village:true)] queueMicrotask 패턴 → host-auto 진입을 정식 증거로 인정 · 중복 진입 금지
{
  const env = makeHookEnv({ search: '?v=90&devqa=1' });
  const hook = createDeviceQaHook(env, { badge: false });
  const game = createFakeGame();
  game.store.set({ phase: 'TITLE', seed: 1, silver: 42, rpg: { dungeon: { activeRun: null, runs: 0 }, guild: {} }, __user: true });
  const host = attachHostDispatch(game, { hook, autoEnterOnStart: true });
  const nowRef = { t: 0 };
  const ap = createDeviceQaAutoplay(env, { game, hook, now: () => nowRef.t, isolation: null, titleOnly: false, createFreshState: (seed) => game.createFreshState(seed), seed: 644 });
  env.__DARKSALT_DEVQA_AUTOPLAY__ = ap;
  eq(ap.start().started, true);
  let guard = 0;
  while (ap.running && guard < 600) {
    nowRef.t += 100; game.advance(100); ap.tick();
    await Promise.resolve(); // ui.js render()의 queueMicrotask ENTER_DUNGEON 실행 지점
    guard += 1;
  }
  await Promise.resolve();
  ok(guard < 600, 'host-auto microtask 경로 완주 (guard=' + guard + ')');
  const rep = ap.getReport();
  assertReportShape(rep);
  eq(rep.status, 'completed');
  eq(rep.steps.length, AUTOPLAY_PLAN.length);
  ok(rep.steps.every((s) => s.outcome === 'pass'));
  const ev = rep.steps.find((s) => s.id === 'enter-village');
  ok(ev.receiptId && ev.receiptId.startsWith('rcpt:enter-village:host:ENTER_DUNGEON:village:floor=0'), 'host-auto receipt: ' + ev.receiptId);
  eq(ev.beforePhase, 'HUB'); eq(ev.afterPhase, 'DUNGEON');
  eq(ev.beforeRunId, null); eq(ev.afterRunId, 'run-644-1');
  // 같은 tick/중복 진입 금지 — host 자동 ENTER_DUNGEON 1회 성공, autoplay 추가 dispatch 0(같은 tick 중복 금지)
  const entryBeforeDup = host.log.filter((r) => r.type === 'ENTER_DUNGEON');
  eq(entryBeforeDup.length, 1, '자동 진입 ENTER_DUNGEON은 정확히 1회 — autoplay가 추가 dispatch하지 않는다');
  eq(entryBeforeDup[0].ok, true); eq(entryBeforeDup[0].village, true);
  eq(entryBeforeDup[0].before.phase, 'HUB'); eq(entryBeforeDup[0].after.phase, 'DUNGEON');
  // 중복 ENTER_DUNGEON 시도는 reduce가 거부(ok:false) — run 추가 0
  const dupOk = game.dispatch({ type: 'ENTER_DUNGEON', village: true });
  eq(dupOk, false, '중복 ENTER_DUNGEON 거부');
  eq(host.log.filter((r) => r.type === 'ENTER_DUNGEON').length, 2);
  eq(host.log.filter((r) => r.type === 'ENTER_DUNGEON' && r.ok === false).length, 1, '중복 시도 ok:false 기록');
  eq(game.getState().rpg.dungeon.runs, 1, '중복 진입으로 run이 추가되지 않는다');
  eq(rep.hookIdentityStatus, 'frozen');
  eq(rep.captureIdentityFrozen, true);
  const snapNow = hook.getIdentitySnapshot();
  eq(rep.runId, snapNow.runId); eq(rep.buildId, snapNow.buildId);
  ok(rep.rawCaptureRef && rep.rawCaptureRef.runId === snapNow.runId);
  const hrHost = hook.getReport();
  ok(hrHost.autoplayReport && hrHost.autoplayReport.status === 'completed');
  ok(hrHost.autoplayReport.steps.find((s) => s.id === 'enter-village').receiptId.startsWith('rcpt:enter-village:host:ENTER_DUNGEON'));
  ok(!hrHost.autoplayReport.steps.find((s) => s.id === 'enter-village').receiptId.includes('fsm:ENTER_DUNGEON'));
  // combined strict parser 호환
  const combinedG2 = MuseReport638.parseInputText(ap.exportCombinedReportJson());
  eq(combinedG2.ok, true, 'host-auto combined strict: ' + JSON.stringify(combinedG2.errors));
  ok(MuseAutoplay638.normalizeAutoplay(combinedG2.autoplayReport).link !== 'invalid');
  hook.destroy();
}

// G2-b) 영수증 없는 자동 진입은 여전히 실패 · 시작 전 영수증(seq <= baseline)은 소비하지 않는다
{
  // (1) host microtask가 state를 DUNGEON으로 바꿨지만 QA 훅에 영수증이 없음 → already-in-dungeon-without-entry
  const env = makeHookEnv({ search: '?v=90&devqa=1' });
  const hook = createDeviceQaHook(env, { badge: false });
  const game = createFakeGame();
  game.store.set({ phase: 'TITLE', seed: 1, silver: 42, rpg: { dungeon: { activeRun: null, runs: 0 }, guild: {} }, __user: true });
  const host = attachHostDispatch(game, { silent: true, autoEnterOnStart: true });
  const nowRef = { t: 0 };
  const ap = createDeviceQaAutoplay(env, { game, hook, now: () => nowRef.t, isolation: null, titleOnly: false, createFreshState: (seed) => game.createFreshState(seed), seed: 648 });
  ap.start();
  let guard = 0;
  while (ap.running && guard < 400) { nowRef.t += 100; game.advance(100); ap.tick(); await Promise.resolve(); guard += 1; }
  const rep = ap.getReport();
  eq(rep.status, 'failed');
  const ev = rep.steps.find((s) => s.id === 'enter-village');
  ok(ev && ev.outcome === 'fail' && String(ev.reason).includes('already-in-dungeon-without-entry'), 'no receipt → fail: ' + JSON.stringify(ev));
  eq(rep.summary.pass, 2, 'world-ready·start만 pass');
  hook.destroy();

  // (2) 시작 전의 오래된 ENTER_DUNGEON 영수증은 baseline 이하라 소비하지 않는다
  const env2 = makeHookEnv({ search: '?v=90&devqa=1' });
  const hook2 = createDeviceQaHook(env2, { badge: false });
  hook2.noteHostDispatch({ seq: 1, source: 'main.dispatch', type: 'ENTER_DUNGEON', village: true, ok: true, before: { phase: 'HUB', runId: null, floor: null }, after: { phase: 'DUNGEON', runId: 'run-old-1', floor: 0 } });
  const game2 = createFakeGame();
  game2.store.set({ phase: 'TITLE', seed: 1, silver: 42, rpg: { dungeon: { activeRun: null, runs: 0 }, guild: {} }, __user: true });
  attachHostDispatch(game2, { silent: true, autoEnterOnStart: true });
  const nowRef2 = { t: 0 };
  const ap2 = createDeviceQaAutoplay(env2, { game: game2, hook: hook2, now: () => nowRef2.t, isolation: null, titleOnly: false, createFreshState: (seed) => game2.createFreshState(seed), seed: 649 });
  ap2.start();
  let guard2 = 0;
  while (ap2.running && guard2 < 400) { nowRef2.t += 100; game2.advance(100); ap2.tick(); await Promise.resolve(); guard2 += 1; }
  const rep2 = ap2.getReport();
  eq(rep2.status, 'failed');
  const ev2 = rep2.steps.find((s) => s.id === 'enter-village');
  ok(ev2 && ev2.outcome === 'fail' && String(ev2.reason).includes('already-in-dungeon-without-entry'), 'stale receipt ignored: ' + JSON.stringify(ev2));
  hook2.destroy();
}

// G3) receiptId(짧게) ↔ before/after 구조화 필드 분리 · 긴 seed/ID(run-4294967295-1-1, 114자) 회귀
{
  const checkLong = (label, runIdFixed) => {
    const game = createFakeGame({ runIdFixed });
    const nowRef = { t: 0 };
    const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: null, titleOnly: false, createFreshState: (seed) => game.createFreshState(seed), seed: 4294967295 });
    ap.start();
    drive(ap, game, nowRef, { maxLoops: 600, stepMs: 100 });
    const rep = ap.getReport();
    assertReportShape(rep);
    eq(rep.status, 'completed', label + ' completed');
    const byId = Object.fromEntries(rep.steps.map((s) => [s.id, s]));
    eq(byId['enter-village'].beforeRunId, null);
    eq(byId['enter-village'].afterRunId, runIdFixed, label + ' enter-village afterRunId 전체 보존');
    eq(byId['enter-village'].afterRunId.length, runIdFixed.length);
    eq(byId['enter-village'].beforePhase, 'HUB'); eq(byId['enter-village'].afterPhase, 'DUNGEON');
    eq(byId['enter-floor-1'].beforeRunId, runIdFixed); eq(byId['enter-floor-1'].afterRunId, runIdFixed);
    eq(byId['enter-floor-1'].beforePhase, 'DUNGEON'); eq(byId['enter-floor-1'].afterPhase, 'DUNGEON');
    for (const id of ['world-ready', 'start', 'enter-village', 'village-move', 'enter-floor-1', 'move', 'attack', 'skill', 'potion', 'dodge', 'auto-combat']) {
      ok(byId[id].receiptId.length <= 120, id + ' receiptId <= 120: ' + byId[id].receiptId.length);
      ok(!byId[id].receiptId.includes(runIdFixed.slice(0, 16)), id + ' receiptId에 long runId 잘림 없음: ' + byId[id].receiptId);
    }
    for (const id of ['village-move', 'enter-floor-1', 'move', 'attack', 'skill', 'potion', 'dodge', 'auto-combat']) {
      eq(byId[id].beforeRunId, runIdFixed, id + ' beforeRunId');
      eq(byId[id].afterRunId, runIdFixed, id + ' afterRunId');
    }
    // JSON 직렬화/복원에도 전체 보존
    const round = JSON.parse(JSON.stringify(rep));
    eq(round.steps.find((s) => s.id === 'enter-village').afterRunId, runIdFixed);
    // MUSE #638 strict parser 호환(추가 구조화 필드 무시 · pass receiptId 존재)
    const shape = MuseReport638.validateAutoplayReportShape(rep);
    eq(shape.ok, true, label + ' MUSE strict shape: ' + JSON.stringify(shape.errors));
    const norm = MuseAutoplay638.normalizeAutoplay(rep);
    ok(norm.link !== 'invalid', label + ' normalizeAutoplay invalid 아님: ' + JSON.stringify(norm.reasons));
    eq(norm.summary.pass, AUTOPLAY_PLAN.length);
  };
  checkLong('DOT 반례 run-4294967295-1-1', 'run-4294967295-1-1');
  checkLong('114자 runId', 'run-' + '9'.repeat(110));
}

// G4) 50ms tick 경량 identitySnapshot만 호출 — 실행 중 hook.getReport full snapshot 0회 · 종료/export만
{
  const env = makeHookEnv({ search: '?v=90&devqa=1' });
  const hook = createDeviceQaHook(env, { badge: false });
  const snap = hook.getIdentitySnapshot();
  ok(Object.isFrozen(snap), 'getIdentitySnapshot immutable(frozen)');
  for (const k of ['epoch', 'sessionSeq', 'runId', 'buildId', 'exact']) ok(Object.prototype.hasOwnProperty.call(snap, k), 'snapshot key ' + k);
  eq(typeof snap.epoch, 'number'); eq(typeof snap.sessionSeq, 'number');
  ok(typeof snap.runId === 'string' && snap.runId.length > 0);
  ok(typeof snap.buildId === 'string' && snap.buildId.length > 0);
  eq(snap.exact, false);
  ok(!Object.prototype.hasOwnProperty.call(snap, 'frameTiming') && !Object.prototype.hasOwnProperty.call(snap, 'steps'), '경량(전체 보고서 아님)');
  const hrBase = hook.getReport();
  eq(snap.runId, hrBase.render.runId); eq(snap.buildId, hrBase.buildMeta.value); eq(snap.epoch, hrBase.session.epoch); eq(snap.sessionSeq, hrBase.session.sessionSeq);
  const game = createFakeGame();
  game.store.set({ phase: 'TITLE', seed: 1, silver: 42, rpg: { dungeon: { activeRun: null, runs: 0 }, guild: {} }, __user: true });
  let reportCalls = 0;
  const origGetReport = hook.getReport.bind(hook);
  hook.getReport = (...a) => { reportCalls += 1; return origGetReport(...a); };
  const ap = createDeviceQaAutoplay(env, { game, hook, now: () => env.__getNow(), isolation: null, titleOnly: false, createFreshState: (seed) => game.createFreshState(seed), seed: 645 });
  env.__DARKSALT_DEVQA_AUTOPLAY__ = ap;
  eq(reportCalls, 0);
  ap.start();
  let maxReportCallsWhileRunning = 0;
  let guard = 0;
  while (ap.running && guard < 600) {
    env.__advance(100); env.__raf.step();
    for (let k = 0; k < 3; k++) gameRender(env, hook);
    game.advance(100); ap.tick();
    if (ap.running) maxReportCallsWhileRunning = Math.max(maxReportCallsWhileRunning, reportCalls);
    guard += 1;
  }
  ok(guard < 600);
  eq(maxReportCallsWhileRunning, 0, '실행 중 tick에서 hook.getReport full snapshot 0회');
  ok(reportCalls >= 1 && reportCalls <= 2, '종료 시에만 full report 호출: ' + reportCalls);
  const rep = ap.getReport();
  eq(rep.status, 'completed');
  ok(rep.instrumentation && rep.instrumentation.ticks > 0, 'instrumentation.ticks');
  ok(rep.instrumentation.identitySnapshotCalls >= 1, 'identitySnapshotCalls=' + rep.instrumentation.identitySnapshotCalls);
  ok(rep.instrumentation.identitySnapshotCalls >= rep.instrumentation.ticks, 'tick마다 identitySnapshot 호출');
  eq(rep.instrumentation.hookFullReportCalls, reportCalls, 'instrumentation과 실호출 일치');
  ok(rep.instrumentation.hookFullReportCalls <= 2);
  // exportCombinedReportJson은 종료 후에도 동작 · strict parser 통과
  const parsedG4 = MuseReport638.parseInputText(ap.exportCombinedReportJson());
  eq(parsedG4.ok, true, 'G4 combined strict: ' + JSON.stringify(parsedG4.errors));
  const repAfter = ap.getReport();
  eq(repAfter.status, 'completed');
  ok(parsedG4.autoplayReport.instrumentation.hookFullReportCalls <= 2);
  hook.destroy();
}

// G5-a) 훅 신원 부재/부분 누락 → 확인 불가로 보수 중단 · 기존 completion에 연결 금지
{
  const setup = () => {
    const game = createFakeGame();
    game.store.set({ phase: 'TITLE', seed: 1, silver: 777, rpg: { dungeon: { activeRun: null, runs: 0 }, guild: {} }, __user: true });
    return game;
  };
  const runRejected = (label, hookObj, expectStatus, expectReason, expectMissing) => {
    const game = setup();
    const setsBefore = game.store.sets;
    const calls = { snap: 0, rep: 0 };
    const wrapped = {
      getIdentitySnapshot() { calls.snap += 1; return typeof hookObj.getIdentitySnapshot === 'function' ? hookObj.getIdentitySnapshot() : undefined; },
      getReport() { calls.rep += 1; return typeof hookObj.getReport === 'function' ? hookObj.getReport() : null; },
    };
    const nowRef = { t: 100 };
    const ap = createDeviceQaAutoplay({}, { game, hook: wrapped, now: () => nowRef.t, isolation: null, titleOnly: false, createFreshState: (seed) => game.createFreshState(seed), seed: 646 });
    const r = ap.start();
    eq(r.started, false, label + ' started:false');
    eq(r.reason, 'hook-identity-invalid', label + ' reason');
    eq(r.endReason, 'hook-identity-invalid', label + ' endReason');
    eq(r.status, 'failed', label + ' status');
    ok(r.hookIdentityError && r.hookIdentityError.reason === expectReason, label + ' error.reason=' + (r.hookIdentityError && r.hookIdentityError.reason));
    if (expectMissing) eq((r.hookIdentityError.missing || []).slice().sort().join(','), expectMissing.slice().sort().join(','), label + ' missing');
    const rep = ap.getReport();
    eq(rep.status, 'failed', label + ' report.failed');
    eq(rep.endReason, 'hook-identity-invalid', label + ' report.endReason');
    eq(rep.hookIdentityStatus, expectStatus, label + ' hookIdentityStatus');
    ok(rep.hookIdentityError && rep.hookIdentityError.reason === expectReason);
    eq(rep.steps.length, 0, label + ' steps 0');
    eq(rep.summary.pass, 0);
    eq(rep.captureIdentityFrozen, false);
    eq(rep.rawCaptureRef, null, label + ' rawCaptureRef null(기존 completion 연결 금지)');
    eq(ap.running, false);
    eq(game.store.sets, setsBefore, label + ' fresh/state 교체 0');
    eq(Object.keys(game.counts.dispatch).length, 0, label + ' dispatch 0');
    eq(Object.keys(game.counts.cast).length, 0); eq(game.counts.setMove, 0); eq(game.counts.autoHunt, 0); eq(game.counts.dodge, 0); eq(game.counts.debug, 0);
    eq(calls.rep, 0, label + ' full report 호출 없음');
    eq(game.getState().__user, true);
    return { rep, calls };
  };
  // (1) 전체 누락 — getIdentitySnapshot null
  runRejected('missing-all', { getIdentitySnapshot: () => null }, 'invalid-missing', 'hook-identity-missing', ['runId', 'epoch', 'sessionSeq', 'buildId']);
  // (2) 부분 missing — runId 없음
  runRejected('partial-runId', { getIdentitySnapshot: () => ({ epoch: 2, sessionSeq: 3, runId: null, buildId: 'medieval-guild@v90', exact: false }) }, 'invalid-partial', 'hook-identity-partial', ['runId']);
  // (3) 부분 missing — epoch/sessionSeq 없음
  runRejected('partial-epoch-session', { getIdentitySnapshot: () => ({ epoch: null, sessionSeq: undefined, runId: 'darksalt-run-e2-s3', buildId: 'medieval-guild@v90', exact: false }) }, 'invalid-partial', 'hook-identity-partial', ['epoch', 'sessionSeq']);
  // (4) getIdentitySnapshot API 없음 + 구 getReport도 신원 없는 보고서 → missing
  runRejected('no-api-report-missing', { getReport: () => ({ render: {}, buildMeta: {}, session: {} }) }, 'invalid-missing', 'hook-identity-missing', ['runId', 'epoch', 'sessionSeq', 'buildId']);
  // (5) 훅 없음(hook:null)=명시적 독립 QA — 기존 계약 유지(성공 완주 가능)하되 completion에 훅 신원 연결 없음
  {
    const game = setup();
    const nowRef = { t: 0 };
    const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: null, titleOnly: false, createFreshState: (seed) => game.createFreshState(seed), seed: 647 });
    ap.start();
    drive(ap, game, nowRef, { maxLoops: 600, stepMs: 100 });
    const rep = ap.getReport();
    eq(rep.status, 'completed');
    eq(rep.hookIdentityStatus, 'independent-qa-no-hook');
    eq(rep.captureIdentitySource, 'attemptId-fallback-not-identity');
    eq(rep.captureIdentityFrozen, false);
    eq(rep.rawCaptureRef, null, '독립 QA — capture에 연결하지 않는다');
    eq(rep.hookIdentityError, null);
  }
}

// G5-b) 실행 도중 훅 신원이 사라지면 — 보수 중단(capture-identity-changed · hookIdentityMissing) · rawCaptureRef null · 기존 step 유지
{
  let missing = false;
  const goodSnap = { epoch: 1, sessionSeq: 1, runId: 'darksalt-run-e1-s1', buildId: 'medieval-guild@v90', exact: false, deviceId: 'dev' };
  const hookObj = {
    getIdentitySnapshot() { return missing ? null : { ...goodSnap }; },
    getReport() {
      if (missing) return null;
      return {
        schema: DEVQA_REPORT_SCHEMA, render: { runId: goodSnap.runId, activeRenderFrames: 1 }, buildMeta: { value: goodSnap.buildId, exact: false },
        policy: { device: goodSnap.deviceId }, session: { epoch: goodSnap.epoch, sessionSeq: goodSnap.sessionSeq },
        frameTiming: { samples: 1, observedMs: 100 }, classification: { status: 'incomplete' }, gaps: { contextLost: 0 },
      };
    },
  };
  const game = createFakeGame();
  game.store.set({ phase: 'TITLE', seed: 1, silver: 42, rpg: { dungeon: { activeRun: null, runs: 0 }, guild: {} }, __user: true });
  const nowRef = { t: 0 };
  const ap = createDeviceQaAutoplay({}, { game, hook: hookObj, now: () => nowRef.t, isolation: null, titleOnly: false, createFreshState: (seed) => game.createFreshState(seed), seed: 650 });
  ap.start();
  drive(ap, game, nowRef, { maxLoops: 600, stepMs: 100, onLoop: (n) => { if (n === 4) missing = true; } });
  const rep = ap.getReport();
  assertReportShape(rep);
  eq(rep.status, 'failed');
  eq(rep.endReason, 'capture-identity-changed');
  eq(rep.captureIdentityFrozen, true);
  ok(rep.captureIdentityMismatch && Array.isArray(rep.captureIdentityMismatch.fields) && rep.captureIdentityMismatch.fields.includes('hookIdentityMissing'), 'mismatch fields: ' + JSON.stringify(rep.captureIdentityMismatch && rep.captureIdentityMismatch.fields));
  eq(rep.rawCaptureRef, null, '신원 소실 후 rawCaptureRef null');
  ok(rep.steps.length >= 1, '기존 step 유지: ' + rep.steps.length);
  ok(rep.steps.slice(0, -1).every((s) => s.outcome === 'pass' || s.outcome === 'fail'));
  eq(rep.runId, goodSnap.runId, '최초 고정 runId 유지');
}

/* ─────────────────────────────────────────────────────────────
 * 12) diagnostics blocker 반례 — frozen/input-rejected/collision/no-target/
 *     out-of-range/mana/cooldown/cast-throws/receipt-unchanged
 *     전부 outcome/reason은 기존 판정(timeout 등) 그대로, 원인만 diagnostics에 남는다.
 * ───────────────────────────────────────────────────────────── */
{
  const runCase = (opts = {}, { stepMs = 100, mutate = null, seed = 900 } = {}) => {
    const game = createFakeGame(opts);
    if (mutate) mutate(game);
    const nowRef = { t: 0 };
    const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: null, titleOnly: false, createFreshState: (s) => game.createFreshState(s), seed });
    ap.start();
    drive(ap, game, nowRef, { maxLoops: 800, stepMs });
    const rep = ap.getReport();
    assertReportShape(rep);
    return { rep, game, ap };
  };
  const lastStep = (rep) => rep.steps[rep.steps.length - 1];

  // frozen — enter-village에서 얼어붙으면 timeout + frozen blocker(강제 통과 없음)
  {
    const { rep } = runCase({ frozen: true }, { seed: 901 });
    const last = lastStep(rep);
    eq(rep.status, 'failed'); eq(last.id, 'enter-village');
    eq(last.outcome, 'timeout'); eq(last.reason, 'timeout');
    eq(last.diagnostics.frozen, true);
    ok(last.diagnostics.blockerCounts.frozen > 0, 'frozen blocker: ' + JSON.stringify(last.diagnostics.blockerCounts));
    eq(last.diagnostics.lastBlocker, 'frozen');
    ok(last.diagnostics.checks > 10 && last.diagnostics.wallDeltaMs >= 12000);
  }
  // input-rejected — setMove가 명시적으로 false 반환하면 village-move timeout + ack 0
  {
    const { rep } = runCase({ setMoveRejects: true }, { seed: 902 });
    const last = lastStep(rep);
    eq(last.id, 'village-move'); eq(last.outcome, 'timeout'); eq(last.reason, 'timeout');
    ok(last.diagnostics.blockerCounts['input-rejected'] > 0, 'input-rejected blocker');
    eq(last.diagnostics.lastBlocker, 'input-rejected');
    eq(last.diagnostics.inputAck, 0);
    ok(last.diagnostics.inputAttempts >= last.diagnostics.checks, '거부돼도 check마다 재assert');
    ok(last.diagnostics.position.maxDelta < 0.05);
  }
  // collision + 4방향 회전 — 첫 방향만 막히면 회전 후 실제 이동으로 pass(timeout 연장 아님)
  {
    const { rep } = runCase({ villageBlockFirstDir: true }, { seed: 903 });
    eq(rep.status, 'completed');
    const village = rep.steps.find((s) => s.id === 'village-move');
    eq(village.outcome, 'pass');
    ok(village.diagnostics.blockerCounts.collision > 0, 'collision 기록 후 회전');
    ok(village.diagnostics.directionRotations >= 1, 'directionRotations: ' + village.diagnostics.directionRotations);
    ok(village.diagnostics.position.maxDelta >= 0.35);
    ok(village.diagnostics.wallDeltaMs < 8000, '기존 timeout 안에서 pass: ' + village.diagnostics.wallDeltaMs);
  }
  // 입력 리셋 반례 — 프레임마다 joy가 지워져도 check마다 재assert해 마을 이동이 이어진다
  {
    const game = createFakeGame({ resetMoveEachAdvance: true });
    const nowRef = { t: 0 };
    const ap = createDeviceQaAutoplay({}, { game, hook: null, now: () => nowRef.t, isolation: null, titleOnly: false, createFreshState: (s) => game.createFreshState(s), seed: 904 });
    ap.start();
    drive(ap, game, nowRef, {
      maxLoops: 400, stepMs: 16,
      onLoop: () => { if (ap.getSnapshot().activeStepId === 'enter-floor-1') ap.cancel('village-done'); },
    });
    const rep = ap.getReport();
    const village = rep.steps.find((s) => s.id === 'village-move');
    ok(village && village.outcome === 'pass', '입력 리셋에도 재assert로 village-move pass: ' + JSON.stringify(village));
    ok(village.diagnostics.checks >= 3, '여러 check에 걸쳐 이동: checks=' + village.diagnostics.checks);
    ok(village.diagnostics.inputAttempts >= village.diagnostics.checks, 'check마다 setMove 재assert');
    ok(village.diagnostics.inputAck >= village.diagnostics.checks);
  }
  // no-target — 적 0명이면 enter-floor-1 timeout + no-target
  {
    const { rep } = runCase({ noEnemies: true }, { seed: 905 });
    const last = lastStep(rep);
    eq(last.id, 'enter-floor-1'); eq(last.outcome, 'timeout'); eq(last.reason, 'timeout');
    ok(last.diagnostics.blockerCounts['no-target'] > 0, 'no-target blocker');
    eq(last.diagnostics.lastBlocker, 'no-target');
    eq(last.diagnostics.targetDist, null);
  }
  // cooldown — cast가 cooldown으로 거부되면 attack timeout + cooldown
  {
    const { rep } = runCase({ rejectCasts: true }, { seed: 906 });
    const last = lastStep(rep);
    eq(last.id, 'attack'); eq(last.outcome, 'timeout'); eq(last.reason, 'timeout');
    ok(last.diagnostics.blockerCounts.cooldown > 0, 'cooldown blocker: ' + JSON.stringify(last.diagnostics.blockerCounts));
    eq(last.diagnostics.lastBlocker, 'cooldown');
    ok(typeof last.diagnostics.targetDist === 'number' && last.diagnostics.minTargetDist <= 2.3);
  }
  // cast-throws — cast 예외는 핸들러 unknown이 아니라 cast-throws blocker + timeout으로 기록
  {
    const { rep } = runCase({ castThrows: true }, { seed: 907 });
    const last = lastStep(rep);
    eq(last.id, 'attack'); eq(last.outcome, 'timeout'); eq(last.reason, 'timeout');
    ok(last.diagnostics.blockerCounts['cast-throws'] > 0, 'cast-throws blocker');
    eq(last.diagnostics.lastBlocker, 'cast-throws');
    ok(last.diagnostics.inputAttempts > last.diagnostics.inputAck, 'throw한 cast는 ack 아님');
  }
  // mana — 스킬이 mana로 거부되면 skill timeout + mana
  {
    const { rep } = runCase({ blockSkills: true }, { seed: 908 });
    const last = lastStep(rep);
    eq(last.id, 'skill'); eq(last.outcome, 'timeout'); eq(last.reason, 'timeout');
    ok(last.diagnostics.blockerCounts.mana > 0, 'mana blocker: ' + JSON.stringify(last.diagnostics.blockerCounts));
    eq(last.diagnostics.lastBlocker, 'mana');
  }
  // receipt-unchanged — cast ok인데 쿨다운 영수증이 안 바뀌면 pass 금지 + receipt-unchanged
  {
    const { rep } = runCase({}, {
      seed: 909,
      mutate: (game) => {
        const origCast = game.engine.cast.bind(game.engine);
        game.engine.cast = (id) => (id === 'attack' ? { ok: true, skill: { id } } : origCast(id));
      },
    });
    const last = lastStep(rep);
    eq(last.id, 'attack'); eq(last.outcome, 'timeout'); eq(last.reason, 'timeout');
    eq(last.receiptId, null);
    ok(last.diagnostics.blockerCounts['receipt-unchanged'] > 0, 'receipt-unchanged blocker');
    eq(last.diagnostics.lastBlocker, 'receipt-unchanged');
    ok(last.diagnostics.inputAck > 0, 'cast ack는 있으나 영수증 불변이라 pass 아님');
  }
}

console.log('Device QA autoplay v1 QA ' + checks + ' PASS');
