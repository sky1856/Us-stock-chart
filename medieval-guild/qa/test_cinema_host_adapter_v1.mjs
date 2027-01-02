// test_cinema_host_adapter_v1.mjs — 로컬 QA (node 실행, 네트워크/DOM 없음)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BLOCK_META,
  EXPECTED_DEPENDENCIES,
  MEDIA_EVENTS,
  verifyDependencyContracts,
  createCinemaHostAdapter,
} from '../modules/cinema_host_adapter_v1.js';

let passed = 0;
let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`ok - ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL - ${name}: ${error && error.message ? error.message : error}`);
  }
}

class FakeTime {
  constructor() {
    this.nowMs = 0;
    this.nextId = 1;
    this.timers = new Map();
    this.clock = { now: () => this.nowMs };
    this.timerApi = {
      setTimeout: (cb, ms) => {
        const id = this.nextId++;
        this.timers.set(id, { at: this.nowMs + ms, cb });
        return id;
      },
      clearTimeout: (id) => { this.timers.delete(id); },
    };
  }

  advance(ms) {
    const target = this.nowMs + ms;
    for (;;) {
      let earliest = null;
      for (const [id, timer] of this.timers) {
        if (timer.at <= target && (earliest === null || timer.at < earliest.timer.at)) {
          earliest = { id, timer };
        }
      }
      if (!earliest) break;
      this.timers.delete(earliest.id);
      this.nowMs = earliest.timer.at;
      earliest.timer.cb();
    }
    this.nowMs = target;
  }
}

class FakeMedia {
  constructor() {
    this.listeners = new Map();
    this.currentTime = 0;
    this.duration = Number.NaN;
    this.paused = true;
    this.ended = false;
    this.error = null;
    this.playCount = 0;
    this.pauseCount = 0;
    this.playImpl = () => Promise.resolve();
  }

  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(handler);
  }

  removeEventListener(type, handler) {
    if (this.listeners.has(type)) this.listeners.get(type).delete(handler);
  }

  listenerCount() {
    let count = 0;
    for (const set of this.listeners.values()) count += set.size;
    return count;
  }

  handlerFor(type) {
    return [...(this.listeners.get(type) || [])][0];
  }

  emit(type) {
    for (const handler of [...(this.listeners.get(type) || [])]) handler({ type });
  }

  play() {
    this.playCount += 1;
    this.paused = false;
    return this.playImpl();
  }

  pause() {
    this.pauseCount += 1;
    this.paused = true;
  }
}

function makeLocks(log, behavior = {}) {
  const locks = {};
  for (const kind of ['input', 'combat', 'save']) {
    locks[kind] = {
      acquire: () => {
        log.push(`acquire:${kind}`);
        if (behavior.acquireRefuse === kind) return false;
        if (behavior.acquireThrow === kind) throw new Error('lock boom');
        return true;
      },
      release: () => {
        log.push(`release:${kind}`);
        if (behavior.releaseThrow === kind) throw new Error('release boom');
        return true;
      },
    };
  }
  return locks;
}

// 호스트 권위 기본값: game 경로는 구조적 바인딩만으로 열리지 않으므로
// QA 호스트가 파일 대조/seen persistence를 소유한 것처럼 주입한다.
// overrides.hostAuthority === null이면 권위 없는 preview 전용 어댑터다.
function makeHostAuthority(behavior = {}, calls = []) {
  return {
    verifyAssetBinding: (arg) => {
      calls.push(`verify:${arg.phase}:${arg.attemptId}`);
      if (behavior.verifyThrow) throw new Error('authority boom');
      if (behavior.verifyAsync) return Promise.resolve(true);
      return behavior.verifyResult === undefined ? true : behavior.verifyResult;
    },
    verifyRestoreReceipt: (arg) => {
      calls.push(`verify-restore:${arg.attemptId}`);
      return behavior.restoreResult === undefined ? true : behavior.restoreResult;
    },
    persistSeen: (arg) => {
      calls.push(`persist:${arg.attemptId}`);
      if (behavior.persistThrow) throw new Error('persist boom');
      if (behavior.persistResult !== undefined) return behavior.persistResult;
      return {
        attemptId: arg.attemptId, templateId: arg.templateId, assetId: arg.assetId,
        seenPersisted: true, receiptId: `receipt-${arg.attemptId}`,
      };
    },
  };
}

function makeAdapter(overrides = {}) {
  const time = overrides.time || new FakeTime();
  const media = overrides.media || new FakeMedia();
  const log = overrides.log || [];
  const authorityCalls = overrides.authorityCalls || [];
  const hostAuthority = overrides.hostAuthority === undefined
    ? makeHostAuthority(overrides.authorityBehavior, authorityCalls)
    : overrides.hostAuthority;
  const created = createCinemaHostAdapter({
    media,
    timers: time.timerApi,
    clock: time.clock,
    ...(hostAuthority ? { hostAuthority } : {}),
    locks: overrides.locks === undefined ? makeLocks(log, overrides.lockBehavior) : overrides.locks,
    ...(overrides.visibilitySource ? { visibilitySource: overrides.visibilitySource } : {}),
    ...(overrides.onEvent ? { onEvent: overrides.onEvent } : {}),
    ...(overrides.errorPolicy ? { errorPolicy: overrides.errorPolicy } : {}),
    watchdogIntervalMs: 100,
    startupTimeoutMs: overrides.startupTimeoutMs || 1000,
    stallTimeoutMs: overrides.stallTimeoutMs || 1000,
  });
  assert.equal(created.ok, true, JSON.stringify(created));
  return { adapter: created.adapter, media, time, log, authorityCalls };
}

// 현실적 재생: 500ms 간격으로 벽시계와 미디어 위치를 함께 전진시킨다.
function playRealistically(media, time, durationSec) {
  media.paused = false;
  media.emit('playing');
  for (let sec = 0.5; sec < durationSec; sec += 0.5) {
    time.advance(500);
    media.currentTime = sec;
    media.emit('timeupdate');
  }
  time.advance(Math.round((durationSec - Math.floor(durationSec * 2) / 2) * 1000) || 500);
  media.currentTime = durationSec;
  media.ended = true;
  media.emit('ended');
}

const bindingFor = (attemptId) => ({
  templateId: 'father_flashback', assetId: 'father_flashback_mobile_h264',
  tier: 'mobile', codec: 'h264', container: 'mp4',
  fileName: 'muse-father-flashback-mobile-21x9.mp4', bytes: 2500000,
  sha256: 'a'.repeat(64), durationSec: 20.02, aspect: '21:9',
  width: 1280, height: 548, manifestVersion: '1.0.0', attemptId,
  hashAuthority: 'host-file-bytes', hashVerifiedAgainstBytes: true,
});
const baseRequest = (attemptId, extra = {}) => ({
  attemptId,
  templateId: 'father_flashback',
  assetId: 'father_flashback_mobile_h264',
  assetBinding: bindingFor(attemptId),
  durationMs: 20020,
  skippable: true,
  fadeInMs: 0,
  ...extra,
});

await test('dependency contract exact versions', () => {
  const contract = verifyDependencyContracts();
  assert.equal(contract.ok, true, JSON.stringify(contract.checks));
  assert.equal(contract.verified, false);
  assert.equal(BLOCK_META.version, '1.1.0');
  assert.equal(BLOCK_META.deps.includes('dark_muse_video_engine_v1@4.7.0'), true);
  assert.equal(EXPECTED_DEPENDENCIES.cutscene_playback_fsm_v1.version, '1.1.0');
  assert.equal(EXPECTED_DEPENDENCIES.dark_muse_video_engine_v1.version, '4.7.0');
  assert.deepEqual([...MEDIA_EVENTS],
    ['play', 'playing', 'timeupdate', 'waiting', 'stalled', 'ended', 'error']);
});

await test('source has no DOM globals / random / wall clock', () => {
  const source = readFileSync(
    new URL('../modules/cinema_host_adapter_v1.js', import.meta.url), 'utf8');
  assert.equal(/Math\.random|document\.|window\.|Date\.now|performance\.now/.test(source), false);
});

await test('getter/proxy options fail closed without calling getter', () => {
  let getterCalls = 0;
  const options = { timers: {}, clock: {} };
  Object.defineProperty(options, 'media', {
    enumerable: true,
    get() { getterCalls += 1; return new FakeMedia(); },
  });
  assert.equal(createCinemaHostAdapter(options).ok, false);
  assert.equal(getterCalls, 0);
  const proxy = new Proxy({}, {
    getPrototypeOf() { throw new Error('trap'); },
  });
  assert.equal(createCinemaHostAdapter(proxy).ok, false);
  assert.equal(createCinemaHostAdapter({ media: new FakeMedia() }).ok, false);
});

await test('happy path: locks, listeners, subtitle, ended, fade, settle once', async () => {
  const { adapter, media, time, log } = makeAdapter();
  media.duration = 20.02;
  const started = adapter.start(baseRequest('attempt-happy', {
    subtitles: [{ cueId: 'cue_1', startMs: 0, endMs: 5000, textKo: '아버지의 검' }],
  }));
  assert.equal(started.ok, true);
  assert.equal(started.generation, 1);
  assert.deepEqual(log, ['acquire:input', 'acquire:combat', 'acquire:save']);
  assert.equal(media.listenerCount(), 7);
  assert.equal(media.playCount, 1);
  media.emit('play');
  media.emit('playing');
  for (const sec of [0.5, 1, 1.5, 2]) {
    time.advance(500);
    media.currentTime = sec;
    media.emit('timeupdate');
  }
  const snapshot = adapter.getSnapshot();
  assert.equal(snapshot.fsmStatus, 'playing');
  assert.equal(snapshot.positionMs, 2000);
  assert.equal(snapshot.activeSubtitle.textKo, '아버지의 검');
  assert.equal(snapshot.subtitleFont.fontFamily, 'Noto Serif KR');
  assert.deepEqual(snapshot.locksHeld, ['input', 'combat', 'save']);
  // 나머지 구간도 벽시계와 위치를 함께 전진시켜 실제 재생으로 종료한다.
  for (let sec = 2.5; sec <= 20; sec += 0.5) {
    time.advance(500);
    media.currentTime = sec;
    media.emit('timeupdate');
  }
  time.advance(20);
  media.currentTime = 20.02;
  media.ended = true;
  media.emit('ended');
  assert.equal(media.listenerCount(), 7); // fade 중에는 아직 정리 전
  time.advance(1500); // father fadeOut 1.5초
  const result = await started.promise;
  assert.equal(result.outcome, 'finished');
  assert.equal(result.gameCompletion, true);
  assert.equal(result.seenPersisted, true);
  assert.equal(result.hostReceipt.receiptId, 'receipt-attempt-happy');
  assert.deepEqual(result.completionBlockedReasons, []);
  assert.equal(result.timingEvidence.seekDetected, false);
  assert.equal(result.timingEvidence.coveredSpanMs >= result.timingEvidence.requiredSpanMs, true);
  assert.equal(result.fsmStatus, 'completed');
  assert.equal(result.verified, false);
  assert.equal(result.applied, false);
  assert.deepEqual(log.slice(3), ['release:save', 'release:combat', 'release:input']);
  assert.equal(media.listenerCount(), 0);
  assert.equal(time.timers.size, 0);
  assert.equal(adapter.skip().ok, false);
  assert.equal(adapter.cancel().ok, false);
  assert.equal(adapter.getSnapshot().active, false);
});

await test('single ownership: busy adapter, busy media, duplicate attemptId', async () => {
  const { adapter, media, time } = makeAdapter();
  const first = adapter.start(baseRequest('attempt-one', { fadeOutMs: 0 }));
  assert.equal(first.ok, true);
  assert.equal(adapter.start(baseRequest('attempt-two')).code, 'busy');
  const other = createCinemaHostAdapter({
    media, timers: time.timerApi, clock: time.clock,
    hostAuthority: makeHostAuthority({}),
  });
  assert.equal(other.ok, true);
  assert.equal(other.adapter.start(baseRequest('attempt-other')).code, 'busy-media');
  assert.equal(adapter.cancel().ok, true);
  const cancelled = await first.promise;
  assert.equal(cancelled.outcome, 'cancelled');
  assert.equal(adapter.start(baseRequest('attempt-one')).code, 'duplicate-attempt-id');
  const second = adapter.start(baseRequest('attempt-two', { fadeOutMs: 0 }));
  assert.equal(second.ok, true);
  assert.equal(second.generation, 2);
  adapter.cancel();
  await second.promise;
});

await test('skip settles once; late promise rejection and late callback blocked', async () => {
  const { adapter, media } = makeAdapter();
  let rejectPlay;
  media.playImpl = () => new Promise((_, reject) => { rejectPlay = reject; });
  const started = adapter.start(baseRequest('attempt-skip', { fadeOutMs: 0 }));
  const lateEnded = media.handlerFor('ended');
  media.emit('playing');
  assert.equal(adapter.skip().ok, true);
  const result = await started.promise;
  assert.equal(result.outcome, 'skipped');
  assert.equal(media.pauseCount >= 1, true);
  rejectPlay(new Error('late rejection'));
  lateEnded(); // settle 뒤 늦은 콜백
  media.emit('ended'); // 리스너 제거됨
  await Promise.resolve();
  assert.equal(adapter.getSnapshot().active, false);
  assert.equal(media.listenerCount(), 0);
});

await test('skip not allowed when skippable=false', async () => {
  const { adapter } = makeAdapter();
  const started = adapter.start(baseRequest('attempt-noskip', { skippable: false, fadeOutMs: 0 }));
  assert.equal(adapter.skip().code, 'skip-not-allowed');
  adapter.cancel();
  assert.equal((await started.promise).outcome, 'cancelled');
});

await test('play rejection enters fallback timeline then fallback-finished', async () => {
  const { adapter, media, time, log } = makeAdapter();
  media.playImpl = () => Promise.reject(Object.assign(new Error('no'), { name: 'NotSupportedError' }));
  const started = adapter.start(baseRequest('attempt-fallback', {
    durationMs: 2000, mode: 'preview', assetBinding: undefined, fadeOutMs: 0,
  }));
  await Promise.resolve();
  await Promise.resolve();
  const snapshot = adapter.getSnapshot();
  assert.equal(snapshot.fsmStatus, 'fallback');
  assert.equal(snapshot.fallbackReason, 'unsupported_format');
  assert.deepEqual(snapshot.locksHeld, ['input', 'combat', 'save']); // fallback 중 잠금 유지
  time.advance(2000);
  const result = await started.promise;
  assert.equal(result.outcome, 'fallback-finished');
  assert.deepEqual(log.slice(3), ['release:save', 'release:combat', 'release:input']);
});

await test('settle-error policy: media error settles immediately with mapped reason', async () => {
  const { adapter, media } = makeAdapter({ errorPolicy: 'settle-error' });
  const started = adapter.start(baseRequest('attempt-error', { fadeOutMs: 0 }));
  media.emit('playing');
  media.error = { code: 3 };
  media.emit('error');
  const result = await started.promise;
  assert.equal(result.outcome, 'error');
  assert.equal(result.reason, 'decode_error');
  assert.equal(media.listenerCount(), 0);
});

await test('waiting/stalled watchdog -> fallback, playing recovers, ended finished', async () => {
  const { adapter, media, time } = makeAdapter({ stallTimeoutMs: 1000 });
  const started = adapter.start(baseRequest('attempt-stall', {
    durationMs: 10000, mode: 'preview', assetBinding: undefined, fadeOutMs: 0,
  }));
  media.emit('playing');
  media.currentTime = 1;
  time.advance(500);
  media.emit('timeupdate');
  media.emit('waiting');
  media.emit('stalled');
  time.advance(1100); // 진전 없이 stallTimeout 초과
  let snapshot = adapter.getSnapshot();
  assert.equal(snapshot.fsmStatus, 'fallback');
  assert.equal(snapshot.fallbackReason, 'load_timeout');
  media.paused = false; // 실제 재생 재개 상태
  media.emit('playing'); // 복구
  snapshot = adapter.getSnapshot();
  assert.equal(snapshot.fsmStatus, 'playing');
  assert.equal(snapshot.fallbackReason, null);
  media.currentTime = 10;
  media.ended = true;
  media.emit('ended');
  const result = await started.promise;
  assert.equal(result.outcome, 'finished');
  assert.equal(result.stallCount >= 2, true);
});

await test('startup watchdog: no playing within timeout -> fallback', async () => {
  const { adapter, time } = makeAdapter({ startupTimeoutMs: 1000 });
  const started = adapter.start(baseRequest('attempt-startup', {
    durationMs: 3000, mode: 'preview', assetBinding: undefined, fadeOutMs: 0,
  }));
  time.advance(1100);
  assert.equal(adapter.getSnapshot().fsmStatus, 'fallback');
  time.advance(2000);
  assert.equal((await started.promise).outcome, 'fallback-finished');
});

await test('visibility hidden pauses and excludes hidden time; visible resumes', async () => {
  const { adapter, media, time } = makeAdapter();
  const started = adapter.start(baseRequest('attempt-visibility', {
    durationMs: 5000, mode: 'preview', assetBinding: undefined, fadeOutMs: 0,
  }));
  media.emit('playing');
  time.advance(500);
  assert.equal(adapter.notifyVisibility(true).ok, true);
  assert.equal(media.paused, true);
  const playCountBefore = media.playCount;
  time.advance(10000); // 숨김 중 watchdog/타임라인 정지
  assert.equal(adapter.getSnapshot().fsmStatus, 'playing');
  assert.equal(adapter.notifyVisibility(false).ok, true);
  assert.equal(media.playCount, playCountBefore + 1);
  media.currentTime = 5;
  media.ended = true;
  media.emit('ended');
  assert.equal((await started.promise).outcome, 'finished');
});

await test('visibility source wiring and cleanup', async () => {
  const source = new FakeMedia();
  source.hidden = false;
  const { adapter, media } = makeAdapter({ visibilitySource: source });
  const started = adapter.start(baseRequest('attempt-vis-source', { fadeOutMs: 0 }));
  media.emit('playing');
  source.hidden = true;
  source.emit('visibilitychange');
  assert.equal(adapter.getSnapshot().hidden, true);
  source.hidden = false;
  source.emit('visibilitychange');
  assert.equal(adapter.getSnapshot().hidden, false);
  adapter.cancel();
  await started.promise;
  assert.equal(source.listenerCount(), 0);
});

await test('lock acquire refusal rolls back partial locks, media never plays', async () => {
  const log = [];
  const { adapter, media } = makeAdapter({
    log, lockBehavior: { acquireRefuse: 'combat' },
  });
  const started = adapter.start(baseRequest('attempt-lock-refuse'));
  const result = await started.promise;
  assert.equal(result.outcome, 'error');
  assert.equal(result.code, 'lock-acquire-refused:combat');
  assert.equal(media.playCount, 0);
  assert.deepEqual(log, ['acquire:input', 'acquire:combat', 'release:input']);
});

await test('lock release throw still releases others and settles', async () => {
  const log = [];
  const { adapter } = makeAdapter({ log, lockBehavior: { releaseThrow: 'combat' } });
  const started = adapter.start(baseRequest('attempt-lock-release', { fadeOutMs: 0 }));
  adapter.cancel();
  const result = await started.promise;
  assert.equal(result.outcome, 'cancelled');
  assert.deepEqual(result.lockReleaseErrors, ['combat:release-threw']);
  assert.deepEqual(log.slice(3), ['release:save', 'release:combat', 'release:input']);
});

await test('invalid request: getter, unknown key, unknown template, bad attemptId', () => {
  const { adapter } = makeAdapter();
  let getterCalls = 0;
  const request = baseRequest('attempt-getter');
  Object.defineProperty(request, 'subtitles', {
    enumerable: true,
    get() { getterCalls += 1; return []; },
  });
  assert.equal(adapter.start(request).ok, false);
  assert.equal(getterCalls, 0);
  assert.equal(adapter.start({ ...baseRequest('attempt-x'), evil: 1 }).ok, false);
  assert.equal(adapter.start(baseRequest('attempt-y', { templateId: 'unknown_template' })).code,
    'unknown-template');
  assert.equal(adapter.start(baseRequest('bad id!')).code, 'invalid-attempt-id');
  const proxy = new Proxy(baseRequest('attempt-proxy'), {
    getOwnPropertyDescriptor() { throw new Error('trap'); },
  });
  assert.equal(adapter.start(proxy).ok, false);
});

await test('duration mismatch on timeupdate enters fallback (master vs template guard)', async () => {
  const { adapter, media, time } = makeAdapter();
  media.duration = 22; // 템플릿 유효길이 파일을 마스터 20.02초로 주장한 경우
  const started = adapter.start(baseRequest('attempt-duration', { fadeOutMs: 0 }));
  media.emit('playing');
  media.currentTime = 1;
  media.emit('timeupdate');
  assert.equal(adapter.getSnapshot().fsmStatus, 'fallback');
  assert.equal(adapter.getSnapshot().fallbackReason, 'unsupported_format');
  adapter.cancel();
  await started.promise;
  assert.equal(time.timers.size, 0);
});

await test('onEvent throw does not break settle; dispose cancels and blocks start', async () => {
  const { adapter } = makeAdapter({
    onEvent: () => { throw new Error('host callback boom'); },
  });
  const started = adapter.start(baseRequest('attempt-onevent', { fadeOutMs: 0 }));
  assert.equal(adapter.dispose().ok, true);
  const result = await started.promise;
  assert.equal(result.outcome, 'cancelled');
  assert.equal(result.code, 'adapter-disposed');
  assert.equal(adapter.start(baseRequest('attempt-after-dispose')).code, 'disposed');
  assert.equal(adapter.dispose().alreadyDisposed, true);
});

await test('onEvent reentrant cancel during started prevents play/watchdog', async () => {
  let adapterRef = null;
  const { adapter, media, time } = makeAdapter({
    onEvent: (event) => {
      if (event.type === 'started' && adapterRef) adapterRef.cancel();
    },
  });
  adapterRef = adapter;
  const started = adapter.start(baseRequest('attempt-reentrant', { fadeOutMs: 0 }));
  assert.equal((await started.promise).outcome, 'cancelled');
  assert.equal(media.playCount, 0);
  assert.equal(media.listenerCount(), 0);
  assert.equal(time.timers.size, 0);
});

await test('async lock acquire rejected promise is swallowed, fail-closed', async () => {
  const log = [];
  const locks = makeLocks(log);
  locks.combat.acquire = () => Promise.reject(new Error('async lock'));
  const { adapter, media } = makeAdapter({ locks, log });
  const started = adapter.start(baseRequest('attempt-async-lock'));
  const result = await started.promise;
  assert.equal(result.outcome, 'error');
  assert.equal(result.code, 'lock-acquire-async:combat');
  assert.equal(media.playCount, 0);
  assert.deepEqual(log, ['acquire:input', 'release:input']);
});

await test('regression: initial watchdog setTimeout throw settles and next start works', async () => {
  const time = new FakeTime();
  const realSet = time.timerApi.setTimeout;
  let throwTimers = true;
  time.timerApi.setTimeout = (cb, ms) => {
    if (throwTimers) throw new Error('timer boom');
    return realSet(cb, ms);
  };
  const { adapter, media, log } = makeAdapter({ time });
  const started = adapter.start(baseRequest('attempt-timer-throw', { fadeOutMs: 0 }));
  assert.equal(started.ok, true);
  const result = await started.promise;
  assert.equal(result.outcome, 'error');
  assert.equal(result.code, 'timer-schedule-failed:watchdog');
  assert.equal(result.cleanupErrors.includes('timer-schedule-failed:watchdog'), true);
  assert.equal(adapter.getSnapshot().active, false);
  assert.equal(media.listenerCount(), 0);
  assert.deepEqual(log.slice(3), ['release:save', 'release:combat', 'release:input']);
  throwTimers = false;
  const next = adapter.start(baseRequest('attempt-timer-next', { fadeOutMs: 0 }));
  assert.equal(next.ok, true);
  assert.equal(adapter.getSnapshot().active, true);
  adapter.cancel();
  assert.equal((await next.promise).outcome, 'cancelled');
});

await test('regression: watchdog reschedule throw settles once and cleans up', async () => {
  const time = new FakeTime();
  const realSet = time.timerApi.setTimeout;
  let calls = 0;
  time.timerApi.setTimeout = (cb, ms) => {
    calls += 1;
    if (calls === 2) throw new Error('reschedule boom');
    return realSet(cb, ms);
  };
  const { adapter, media, log } = makeAdapter({ time });
  const started = adapter.start(baseRequest('attempt-watchdog-throw', { fadeOutMs: 0 }));
  media.emit('playing');
  time.advance(100); // watchdog tick -> 재예약 throw
  const result = await started.promise;
  assert.equal(result.outcome, 'error');
  assert.equal(result.code, 'timer-schedule-failed:watchdog');
  assert.equal(adapter.getSnapshot().active, false);
  assert.equal(media.listenerCount(), 0);
  assert.deepEqual(log.slice(3), ['release:save', 'release:combat', 'release:input']);
  const next = adapter.start(baseRequest('attempt-watchdog-next', { fadeOutMs: 0 }));
  assert.equal(next.ok, true);
  adapter.cancel();
  await next.promise;
});

await test('regression: fade reschedule throw on ended and skip settles error', async () => {
  const time = new FakeTime();
  const realSet = time.timerApi.setTimeout;
  let throwTimers = false;
  time.timerApi.setTimeout = (cb, ms) => {
    if (throwTimers) throw new Error('fade timer boom');
    return realSet(cb, ms);
  };
  const { adapter, media } = makeAdapter({ time });
  const started = adapter.start(baseRequest('attempt-fade-throw', {
    durationMs: 12000, mode: 'preview', assetBinding: undefined, fadeOutMs: 1500,
  }));
  media.emit('playing');
  media.currentTime = 12;
  media.ended = true;
  throwTimers = true;
  media.emit('ended');
  const result = await started.promise;
  assert.equal(result.outcome, 'error');
  assert.equal(result.code, 'timer-schedule-failed:fade');
  assert.equal(adapter.getSnapshot().active, false);
  assert.equal(media.listenerCount(), 0);

  throwTimers = false;
  media.ended = false;
  media.currentTime = 0;
  media.paused = true;
  const second = adapter.start(baseRequest('attempt-skip-fade-throw', { fadeOutMs: 1000 }));
  media.emit('playing');
  throwTimers = true;
  const skipResult = adapter.skip();
  assert.equal(skipResult.ok, false);
  assert.equal(skipResult.code, 'timer-schedule-failed:fade');
  assert.equal((await second.promise).outcome, 'error');
  assert.equal(adapter.getSnapshot().active, false);
  assert.equal(media.listenerCount(), 0);
});

await test('regression: lock acquire reentrant cancel rolls back late lock', async () => {
  const log = [];
  let adapterRef = null;
  let reenter = true;
  let releaseThrowOnce = false;
  const locks = makeLocks(log);
  const inputAcquire = locks.input.acquire;
  locks.input.acquire = () => {
    const acquired = inputAcquire();
    if (reenter && adapterRef) adapterRef.cancel();
    return acquired;
  };
  const inputRelease = locks.input.release;
  locks.input.release = () => {
    if (releaseThrowOnce) {
      releaseThrowOnce = false;
      log.push('release:input');
      throw new Error('late release boom');
    }
    return inputRelease();
  };
  const { adapter, media } = makeAdapter({ locks, log });
  adapterRef = adapter;
  const started = adapter.start(baseRequest('attempt-lock-reenter', { fadeOutMs: 0 }));
  const result = await started.promise;
  assert.equal(result.outcome, 'cancelled');
  assert.deepEqual(log, ['acquire:input', 'release:input']); // combat/save 미획득, 늦은 input 롤백
  assert.equal(media.listenerCount(), 0);
  assert.equal(adapter.getSnapshot().active, false);
  assert.deepEqual(adapter.getSnapshot().lastCleanupErrors, []);

  // 늦은 롤백 release 실패는 취소 promise 뒤 스냅샷에 노출된다.
  log.length = 0;
  releaseThrowOnce = true;
  const second = adapter.start(baseRequest('attempt-lock-reenter-2', { fadeOutMs: 0 }));
  assert.equal((await second.promise).outcome, 'cancelled');
  assert.deepEqual(log, ['acquire:input', 'release:input']);
  assert.deepEqual(adapter.getSnapshot().lastCleanupErrors, ['input:release-threw']);
  assert.equal(adapter.getSnapshot().cleanupOk, false);

  reenter = false;
  const third = adapter.start(baseRequest('attempt-lock-next', { fadeOutMs: 0 }));
  assert.equal(third.ok, true);
  assert.equal(adapter.getSnapshot().locksHeld.length, 3);
  adapter.cancel();
  await third.promise;
});

await test('regression: listener remove and lock release failures exposed, settle once', async () => {
  const media = new FakeMedia();
  const realRemove = media.removeEventListener.bind(media);
  media.removeEventListener = (type, handler) => {
    if (type === 'ended') throw new Error('remove boom');
    return realRemove(type, handler);
  };
  const { adapter } = makeAdapter({
    media, lockBehavior: { releaseThrow: 'combat' },
  });
  const started = adapter.start(baseRequest('attempt-cleanup-errors', { fadeOutMs: 0 }));
  media.emit('playing');
  const cancelResult = adapter.cancel();
  assert.equal(cancelResult.ok, false);
  assert.equal(cancelResult.code, 'cleanup-failed');
  const result = await started.promise;
  assert.equal(result.outcome, 'cancelled');
  assert.equal(result.ok, false);
  assert.equal(result.cleanupOk, false);
  assert.equal(result.cleanupErrors.includes('listener-remove-failed:ended'), true);
  assert.equal(result.cleanupErrors.includes('combat:release-threw'), true);
  assert.deepEqual(adapter.getSnapshot().lastCleanupErrors, result.cleanupErrors);
  assert.equal(adapter.cancel().code, 'not-active'); // settle 1회
});

await test('regression: listener attach partial failure cleans partial listeners', async () => {
  const media = new FakeMedia();
  const realAdd = media.addEventListener.bind(media);
  let failAttach = true;
  media.addEventListener = (type, handler) => {
    realAdd(type, handler);
    if (failAttach && type === 'stalled') throw new Error('attach boom');
  };
  const { adapter, log } = makeAdapter({ media });
  const started = adapter.start(baseRequest('attempt-attach-fail', { fadeOutMs: 0 }));
  const result = await started.promise;
  assert.equal(result.outcome, 'error');
  assert.equal(result.code, 'listener-attach-failed');
  assert.equal(media.listenerCount(), 0);
  assert.deepEqual(log.slice(3), ['release:save', 'release:combat', 'release:input']);
  failAttach = false;
  const next = adapter.start(baseRequest('attempt-attach-next', { fadeOutMs: 0 }));
  assert.equal(next.ok, true);
  adapter.cancel();
  await next.promise;
});

await test('regression: spurious ended without actual end does not finish', async () => {
  const { adapter, media } = makeAdapter();
  const started = adapter.start(baseRequest('attempt-spurious-ended', {
    durationMs: 12000, mode: 'preview', assetBinding: undefined, fadeOutMs: 0, assetId: 'father_flashback_mobile_h264',
  }));
  media.ended = false;
  media.currentTime = 0;
  media.emit('ended');
  let snapshot = adapter.getSnapshot();
  assert.equal(snapshot.active, true);
  assert.equal(snapshot.spuriousEventCount, 1);
  assert.notEqual(snapshot.positionMs, 12000);
  media.emit('playing');
  media.ended = true; // 플래그만 있고 위치는 0
  media.emit('ended');
  snapshot = adapter.getSnapshot();
  assert.equal(snapshot.active, true);
  assert.equal(snapshot.spuriousEventCount, 2);
  media.currentTime = 12;
  media.emit('ended');
  const result = await started.promise;
  assert.equal(result.outcome, 'finished');
  assert.equal(result.positionMs, 12000);
  assert.equal(result.assetId, 'father_flashback_mobile_h264');
});

await test('regression: previous source/asset/old handler cannot reach next session', async () => {
  const media = new FakeMedia();
  media.src = 'father.mp4';
  media.assetId = 'father_flashback_mobile_h264';
  const { adapter } = makeAdapter({ media });
  const first = adapter.start(baseRequest('attempt-source-1', {
    durationMs: 12000, mode: 'preview', assetBinding: undefined, fadeOutMs: 0, assetId: 'father_flashback_mobile_h264',
  }));
  const oldEnded = media.handlerFor('ended');
  media.emit('playing');
  media.currentTime = 12;
  media.ended = true;
  oldEnded({
    assetId: 'goddess_descent_mobile_h264',
    attemptId: 'attempt-source-1',
    generation: 1,
  });
  assert.equal(adapter.getSnapshot().active, true); // 다른 자산 이벤트 무시
  media.src = 'goddess.mp4';
  media.emit('ended');
  assert.equal(adapter.getSnapshot().active, true); // 소스 교체 이벤트 무시
  assert.equal(adapter.getSnapshot().spuriousEventCount, 2);
  media.src = 'father.mp4';
  media.emit('ended');
  assert.equal((await first.promise).outcome, 'finished');

  media.ended = false;
  media.currentTime = 0;
  media.paused = true;
  const second = adapter.start(baseRequest('attempt-source-2', {
    durationMs: 12000, mode: 'preview', assetBinding: undefined, fadeOutMs: 0, assetId: 'father_flashback_mobile_h264',
  }));
  assert.equal(second.generation, 2);
  media.currentTime = 12;
  media.ended = true;
  oldEnded(); // 이전 세션 핸들러
  assert.equal(adapter.getSnapshot().active, true);
  assert.equal(adapter.getSnapshot().playbackConfirmed, false);
  media.currentTime = 0;
  media.ended = false;
  media.emit('playing');
  media.currentTime = 12;
  media.ended = true;
  media.emit('ended');
  assert.equal((await second.promise).outcome, 'finished');
});

await test('regression: hidden at start rejected without consuming attempt', async () => {
  const source = new FakeMedia();
  source.hidden = true;
  const { adapter, media, log } = makeAdapter({ visibilitySource: source });
  const rejected = adapter.start(baseRequest('attempt-hidden-start', { fadeOutMs: 0 }));
  assert.equal(rejected.ok, false);
  assert.equal(rejected.code, 'hidden-at-start');
  assert.equal(media.listenerCount(), 0);
  assert.equal(media.playCount, 0);
  assert.deepEqual(log, []);
  source.hidden = false;
  const started = adapter.start(baseRequest('attempt-hidden-start', { fadeOutMs: 0 }));
  assert.equal(started.ok, true); // 같은 attemptId 재사용 가능
  adapter.cancel();
  await started.promise;

  const second = makeAdapter();
  assert.equal(second.adapter.notifyVisibility(true).ok, true);
  assert.equal(second.adapter.start(baseRequest('attempt-hidden-notify')).code, 'hidden-at-start');
  assert.equal(second.adapter.notifyVisibility(false).ok, true);
  const restarted = second.adapter.start(baseRequest('attempt-hidden-notify', { fadeOutMs: 0 }));
  assert.equal(restarted.ok, true);
  second.adapter.cancel();
  await restarted.promise;
});

await test('regression: hidden before playing, visible replays but confirms only on progress', async () => {
  const { adapter, media, time } = makeAdapter();
  const started = adapter.start(baseRequest('attempt-hidden-early', {
    durationMs: 5000, mode: 'preview', assetBinding: undefined, fadeOutMs: 0,
  }));
  assert.equal(adapter.getSnapshot().playbackConfirmed, false);
  assert.equal(adapter.notifyVisibility(true).ok, true);
  media.paused = false;
  media.emit('playing'); // 숨김 중 신호는 확정 금지
  assert.equal(adapter.getSnapshot().playbackConfirmed, false);
  assert.equal(adapter.getSnapshot().spuriousEventCount, 1);
  time.advance(10000);
  const playBefore = media.playCount;
  assert.equal(adapter.notifyVisibility(false).ok, true);
  assert.equal(media.playCount, playBefore + 1); // 재생 전 숨김도 복귀 시 재요청
  assert.equal(adapter.getSnapshot().playbackConfirmed, false);
  media.emit('playing');
  assert.equal(adapter.getSnapshot().playbackConfirmed, true);
  media.currentTime = 5;
  media.ended = true;
  media.emit('ended');
  assert.equal((await started.promise).outcome, 'finished');
});

await test('regression: cancel while hidden cleans up and restart needs actual progress', async () => {
  const { adapter, media } = makeAdapter();
  const started = adapter.start(baseRequest('attempt-hidden-cancel', {
    durationMs: 5000, mode: 'preview', assetBinding: undefined, fadeOutMs: 0,
  }));
  const oldPlaying = media.handlerFor('playing');
  adapter.notifyVisibility(true);
  assert.equal(adapter.cancel().ok, true);
  assert.equal((await started.promise).outcome, 'cancelled');
  assert.equal(media.listenerCount(), 0);
  oldPlaying();
  assert.equal(adapter.getSnapshot().active, false);
  assert.equal(adapter.start(baseRequest('attempt-hidden-restart')).code, 'hidden-at-start');
  adapter.notifyVisibility(false);
  media.currentTime = 0;
  media.ended = false;
  const restarted = adapter.start(baseRequest('attempt-hidden-restart', {
    durationMs: 5000, mode: 'preview', assetBinding: undefined, fadeOutMs: 0,
  }));
  assert.equal(restarted.ok, true);
  assert.equal(adapter.getSnapshot().playbackConfirmed, false);
  media.emit('playing');
  media.currentTime = 5;
  media.ended = true;
  media.emit('ended');
  assert.equal((await restarted.promise).outcome, 'finished');
});

await test('regression: error restart blocked until media reset, then actual progress', async () => {
  const { adapter, media } = makeAdapter({ errorPolicy: 'settle-error' });
  const started = adapter.start(baseRequest('attempt-error-1', {
    durationMs: 5000, mode: 'preview', assetBinding: undefined, fadeOutMs: 0,
  }));
  media.emit('playing');
  media.error = { code: 3 };
  media.emit('error');
  assert.equal((await started.promise).outcome, 'error');
  assert.equal(adapter.start(baseRequest('attempt-error-2')).code, 'media-error-at-start');
  media.error = null;
  media.currentTime = 0;
  media.ended = false;
  media.paused = true;
  const restarted = adapter.start(baseRequest('attempt-error-2', {
    durationMs: 5000, mode: 'preview', assetBinding: undefined, fadeOutMs: 0,
  }));
  assert.equal(restarted.ok, true);
  media.emit('ended'); // 가짜 ended
  assert.equal(adapter.getSnapshot().active, true);
  media.emit('playing');
  media.currentTime = 5;
  media.ended = true;
  media.emit('ended');
  assert.equal((await restarted.promise).outcome, 'finished');
});

await test('regression: playing/timeupdate while paused are not progress', async () => {
  const { adapter, media } = makeAdapter();
  const started = adapter.start(baseRequest('attempt-paused-signal', {
    durationMs: 5000, mode: 'preview', assetBinding: undefined, fadeOutMs: 0,
  }));
  media.paused = true;
  media.emit('playing');
  media.currentTime = 1;
  media.emit('timeupdate');
  let snapshot = adapter.getSnapshot();
  assert.equal(snapshot.playbackConfirmed, false);
  assert.equal(snapshot.lastPositionMs, 0);
  assert.equal(snapshot.spuriousEventCount, 2);
  media.paused = false;
  media.emit('playing');
  media.emit('timeupdate');
  snapshot = adapter.getSnapshot();
  assert.equal(snapshot.playbackConfirmed, true);
  assert.equal(snapshot.lastPositionMs, 1000);
  adapter.cancel();
  await started.promise;
});

await test('regression: setTimeout reentrant cancel leaves no timer/lock/listener', async () => {
  const time = new FakeTime();
  const realSet = time.timerApi.setTimeout;
  let adapterRef = null;
  let reenter = true;
  time.timerApi.setTimeout = (cb, ms) => {
    if (reenter && adapterRef) adapterRef.cancel();
    return realSet(cb, ms);
  };
  const { adapter, media, log } = makeAdapter({ time });
  adapterRef = adapter;
  const started = adapter.start(baseRequest('attempt-timer-reenter', { fadeOutMs: 0 }));
  assert.equal((await started.promise).outcome, 'cancelled');
  assert.equal(time.timers.size, 0);
  assert.equal(media.listenerCount(), 0);
  assert.deepEqual(log.slice(3), ['release:save', 'release:combat', 'release:input']);
  assert.equal(adapter.getSnapshot().active, false);
  reenter = false;
  const next = adapter.start(baseRequest('attempt-timer-reenter-next', { fadeOutMs: 0 }));
  assert.equal(next.ok, true);
  adapter.cancel();
  await next.promise;
});

await test('DOT counterexamples: reset position, exact binding, preview separation', async () => {
  // (1) 19.95s에서 시작해 0.07s만 재생해 finished 금지
  {
    const media = new FakeMedia(); media.currentTime = 19.95; media.duration = 20.02;
    const { adapter } = makeAdapter({ media });
    assert.equal(adapter.start(baseRequest('attempt-not-reset')).code, 'media-not-reset-at-start');
    const okStart = adapter.start(baseRequest('attempt-restore', { fadeOutMs: 0,
      restoreReceipt: { attemptId: 'attempt-restore', assetId: 'father_flashback_mobile_h264', positionMs: 19950, reason: 'approved-restore' },
    }));
    assert.equal(okStart.ok, true);
    media.paused = false; media.emit('playing');
    // restore segment(70ms)만큼 실제 벽시계가 흘러야 게임 완료가 된다.
    media.currentTime = 20.02; media.ended = true; media.emit('ended');
    const r = await okStart.promise;
    assert.equal(r.outcome, 'finished');
    assert.equal(r.gameCompletion, false); // 벽시계 0ms segment는 완료 아님
    assert.equal(r.completionEvidence, 'restore-receipt+played-segment');
    assert.equal(r.startPositionMs, 19950);
  }
  // (2) prefix만 맞는 가짜 자산/1s duration은 게임 경로 거부, preview는 게임 완료 아님
  {
    const { adapter, media } = makeAdapter();
    assert.equal(adapter.start(baseRequest('attempt-fake-asset', {
      assetId: 'father_flashback_fake', durationMs: 1000,
    })).code, 'asset-binding-mismatch');
    assert.equal(adapter.start({ attemptId: 'attempt-no-binding', templateId: 'father_flashback', durationMs: 20020 }).code, 'asset-binding-required');
    const prev = adapter.start(baseRequest('attempt-preview', { mode: 'preview', assetBinding: undefined, durationMs: 1000, fadeOutMs: 0 }));
    assert.equal(prev.ok, true);
    media.paused = false; media.emit('playing');
    media.currentTime = 1; media.ended = true; media.emit('ended');
    const r = await prev.promise;
    assert.equal(r.outcome, 'finished');
    assert.equal(r.previewOnly, true);
    assert.equal(r.gameCompletion, false);
  }
});

await test('DOT HOLD 8070798549 (1): durationSec bad/fake asset/structural binding cannot enter game', async () => {
  const { adapter } = makeAdapter();
  // 재현 케이스 그대로: durationSec:'bad' + father_flashback_fake + durationMs 1000
  // + 구조적 assetBinding 자기주장 -> 게임 경로 거부 (NaN 우회 차단)
  const reproBinding = {
    ...bindingFor('attempt-repro'), assetId: 'father_flashback_fake', durationSec: 'bad',
  };
  assert.equal(adapter.start(baseRequest('attempt-repro', {
    assetId: 'father_flashback_fake', durationMs: 1000, assetBinding: reproBinding,
  })).code, 'asset-binding-mismatch');
  // canonical 자산이어도 durationSec가 문자열/NaN/Infinity/0/음수면 거부
  for (const [i, bad] of ['bad', '20.02', Number.NaN, Number.POSITIVE_INFINITY, 0, -20.02].entries()) {
    const attemptId = `attempt-bad-duration-${i}`;
    assert.equal(adapter.start(baseRequest(attemptId, {
      assetBinding: { ...bindingFor(attemptId), durationSec: bad },
    })).code, 'asset-binding-mismatch', `durationSec=${String(bad)}`);
  }
  // 가짜 assetId / 임의 durationMs / 비canonical codec-container / 길이 변조 거부
  assert.equal(adapter.start(baseRequest('attempt-fake-id', {
    assetId: 'father_flashback_fake',
    assetBinding: { ...bindingFor('attempt-fake-id'), assetId: 'father_flashback_fake' },
  })).code, 'asset-binding-mismatch');
  assert.equal(adapter.start(baseRequest('attempt-short', {
    durationMs: 1000,
  })).code, 'asset-binding-mismatch');
  assert.equal(adapter.start(baseRequest('attempt-codec', {
    assetBinding: { ...bindingFor('attempt-codec'), container: 'webm', fileName: 'muse-father-flashback-mobile-21x9.webm' },
  })).code, 'asset-binding-mismatch');
  assert.equal(adapter.start(baseRequest('attempt-near', {
    assetBinding: { ...bindingFor('attempt-near'), durationSec: 20.0 },
  })).code, 'asset-binding-mismatch');
  // goddess canonical exact tuple(13.5s)은 게임 경로 진입 가능
  const goddessBinding = {
    templateId: 'goddess_descent', assetId: 'goddess_descent_mobile_h264',
    tier: 'mobile', codec: 'h264', container: 'mp4',
    fileName: 'muse-goddess-descent-mobile-21x9.mp4', bytes: 2000000,
    sha256: 'b'.repeat(64), durationSec: 13.5, aspect: '21:9',
    width: 1280, height: 548, manifestVersion: '1.0.0', attemptId: 'attempt-goddess',
    hashAuthority: 'host-file-bytes', hashVerifiedAgainstBytes: true,
  };
  const goddess = adapter.start({
    attemptId: 'attempt-goddess', templateId: 'goddess_descent',
    assetId: 'goddess_descent_mobile_h264', assetBinding: goddessBinding,
    durationMs: 13500, skippable: true, fadeInMs: 0, fadeOutMs: 0,
  });
  assert.equal(goddess.ok, true);
  adapter.cancel();
  assert.equal((await goddess.promise).gameCompletion, false);
  // goddess canonical + 실제 13.5초 재생 -> 게임 완료
  const g2 = makeAdapter();
  g2.media.duration = 13.5;
  const goddess2 = g2.adapter.start({
    attemptId: 'attempt-goddess', templateId: 'goddess_descent',
    assetId: 'goddess_descent_mobile_h264', assetBinding: goddessBinding,
    durationMs: 13500, skippable: true, fadeInMs: 0, fadeOutMs: 0,
  });
  assert.equal(goddess2.ok, true);
  playRealistically(g2.media, g2.time, 13.5);
  const gr = await goddess2.promise;
  assert.equal(gr.gameCompletion, true);
  assert.equal(gr.hostReceipt.receiptId, 'receipt-attempt-goddess');
});

await test('DOT HOLD 8070798549 (1b): no host authority -> game rejected, preview separated', async () => {
  const { adapter, media } = makeAdapter({ hostAuthority: null });
  assert.equal(adapter.start(baseRequest('attempt-no-authority')).code,
    'host-authority-required');
  // 같은 attemptId로 preview는 가능하지만 게임 완료가 아니다
  const prev = adapter.start(baseRequest('attempt-no-authority', {
    mode: 'preview', assetBinding: undefined, durationMs: 1000, fadeOutMs: 0,
  }));
  assert.equal(prev.ok, true);
  media.paused = false; media.emit('playing');
  media.currentTime = 1; media.ended = true; media.emit('ended');
  const r = await prev.promise;
  assert.equal(r.outcome, 'finished');
  assert.equal(r.gameCompletion, false);
  assert.deepEqual(r.completionBlockedReasons, ['preview-only']);
  assert.equal(r.seenPersisted, false);
  assert.equal(r.hostReceipt, null);
  // 권위가 거부/throw/thenable이면 game start 거부
  for (const behavior of [{ verifyResult: false }, { verifyThrow: true }, { verifyAsync: true }]) {
    const rejected = makeAdapter({ authorityBehavior: behavior });
    assert.equal(rejected.adapter.start(baseRequest('attempt-authority-no')).code,
      'host-authority-rejected');
  }
});

await test('DOT HOLD 8070798549 (2): input release throw -> cleanupOk false, gameCompletion false, seen not persisted', async () => {
  const authorityCalls = [];
  const { adapter, media, time } = makeAdapter({
    authorityCalls, lockBehavior: { releaseThrow: 'input' },
  });
  media.duration = 20.02;
  const started = adapter.start(baseRequest('attempt-release-throw', { fadeOutMs: 0 }));
  assert.equal(started.ok, true);
  playRealistically(media, time, 20.02);
  const r = await started.promise;
  assert.equal(r.outcome, 'finished');
  assert.equal(r.cleanupOk, false);
  assert.equal(r.lockReleaseErrors.includes('input:release-threw'), true);
  assert.equal(r.gameCompletion, false);
  assert.equal(r.completionBlockedReasons.includes('cleanup-failed'), true);
  assert.equal(r.seenPersisted, false);
  assert.equal(r.hostReceipt, null);
  assert.equal(r.ok, false);
  assert.equal(authorityCalls.some((c) => c.startsWith('persist:')), false);
});

await test('DOT HOLD 8070798549 (2b): seen persistence / host receipt failure -> gameCompletion false', async () => {
  const behaviors = [
    { persistThrow: true },
    { persistResult: false },
    { persistResult: { attemptId: 'attempt-other', templateId: 'father_flashback', assetId: 'father_flashback_mobile_h264', seenPersisted: true, receiptId: 'receipt-x' } },
    { persistResult: { attemptId: 'attempt-persist', templateId: 'father_flashback', assetId: 'father_flashback_mobile_h264', seenPersisted: false, receiptId: 'receipt-x' } },
  ];
  for (const behavior of behaviors) {
    const { adapter, media, time } = makeAdapter({ authorityBehavior: behavior });
    media.duration = 20.02;
    const started = adapter.start(baseRequest('attempt-persist', { fadeOutMs: 0 }));
    playRealistically(media, time, 20.02);
    const r = await started.promise;
    assert.equal(r.outcome, 'finished');
    assert.equal(r.cleanupOk, true);
    assert.equal(r.gameCompletion, false);
    assert.deepEqual(r.completionBlockedReasons, ['seen-persistence-failed']);
    assert.equal(r.seenPersisted, false);
    assert.equal(r.hostReceipt, null);
    assert.equal(r.ok, false);
  }
});

await test('DOT HOLD 8070798549 (3): virtual-time ended (5ms) and seek jumps cannot complete game', async () => {
  // 0초 playing -> 실제 5ms 뒤 20.02 ended
  {
    const authorityCalls = [];
    const { adapter, media, time } = makeAdapter({ authorityCalls });
    media.duration = 20.02;
    const started = adapter.start(baseRequest('attempt-virtual', { fadeOutMs: 0 }));
    media.paused = false; media.emit('playing');
    time.advance(5);
    media.currentTime = 20.02; media.ended = true; media.emit('ended');
    const r = await started.promise;
    assert.equal(r.outcome, 'finished');
    assert.equal(r.gameCompletion, false);
    assert.equal(r.completionBlockedReasons.includes('seek-jump-detected'), true);
    assert.equal(r.completionBlockedReasons.includes('active-wall-time-too-short'), true);
    assert.equal(r.timingEvidence.seekDetected, true);
    assert.equal(r.seenPersisted, false);
    assert.equal(authorityCalls.some((c) => c.startsWith('persist:')), false);
  }
  // 벽시계만 20초 흘리고 위치 점프: covered span/연속 progress 부족으로 차단
  {
    const { adapter, media, time } = makeAdapter({ stallTimeoutMs: 60000, startupTimeoutMs: 60000 });
    media.duration = 20.02;
    const started = adapter.start(baseRequest('attempt-wait-jump', { fadeOutMs: 0 }));
    media.paused = false; media.emit('playing');
    time.advance(20020);
    media.currentTime = 20.02; media.ended = true; media.emit('ended');
    const r = await started.promise;
    assert.equal(r.gameCompletion, false);
    // 벽시계 총량만으로는 부족하다: 연속 progress 표본이 없어 차단된다.
    assert.equal(r.completionBlockedReasons.includes('progress-samples-too-few'), true);
    assert.equal(r.completionBlockedReasons.includes('progress-gap-too-large'), true);
  }
  // 희소 표본(0/10/20초)만으로는 연속 progress로 인정하지 않는다
  {
    const { adapter, media, time } = makeAdapter({ stallTimeoutMs: 60000 });
    media.duration = 20.02;
    const started = adapter.start(baseRequest('attempt-sparse', { fadeOutMs: 0 }));
    media.paused = false; media.emit('playing');
    time.advance(10000); media.currentTime = 10; media.emit('timeupdate');
    time.advance(10020); media.currentTime = 20.02; media.ended = true; media.emit('ended');
    const r = await started.promise;
    assert.equal(r.gameCompletion, false);
    assert.equal(r.completionBlockedReasons.includes('progress-gap-too-large'), true);
  }
  // 중간 seek 점프 후 끝까지 재생해도 게임 완료 아님
  {
    const { adapter, media, time } = makeAdapter();
    media.duration = 20.02;
    const started = adapter.start(baseRequest('attempt-seek', { fadeOutMs: 0 }));
    media.paused = false; media.emit('playing');
    for (let sec = 0.5; sec <= 5; sec += 0.5) {
      time.advance(500); media.currentTime = sec; media.emit('timeupdate');
    }
    media.currentTime = 15; media.emit('timeupdate'); // seek 점프
    for (let sec = 15.5; sec <= 20; sec += 0.5) {
      time.advance(500); media.currentTime = sec; media.emit('timeupdate');
    }
    time.advance(20); media.currentTime = 20.02; media.ended = true; media.emit('ended');
    const r = await started.promise;
    assert.equal(r.outcome, 'finished');
    assert.equal(r.gameCompletion, false);
    assert.equal(r.completionBlockedReasons.includes('seek-jump-detected'), true);
  }
});

await test('DOT HOLD 8070798549 (3b): restore segment needs authority and its own wall time', async () => {
  // 권위 없는 restore는 game 경로 거부
  {
    const media = new FakeMedia(); media.currentTime = 19.95; media.duration = 20.02;
    const authority = makeHostAuthority({});
    delete authority.verifyRestoreReceipt;
    const { adapter } = makeAdapter({ media, hostAuthority: authority });
    assert.equal(adapter.start(baseRequest('attempt-restore-noauth', {
      fadeOutMs: 0,
      restoreReceipt: { attemptId: 'attempt-restore-noauth', assetId: 'father_flashback_mobile_h264', positionMs: 19950, reason: 'approved-restore' },
    })).code, 'restore-authority-required');
  }
  // 권위 있는 restore + segment 벽시계 경과 -> 게임 완료 가능
  {
    const media = new FakeMedia(); media.currentTime = 19.95; media.duration = 20.02;
    const { adapter, time } = makeAdapter({ media });
    const started = adapter.start(baseRequest('attempt-restore-ok', {
      fadeOutMs: 0,
      restoreReceipt: { attemptId: 'attempt-restore-ok', assetId: 'father_flashback_mobile_h264', positionMs: 19950, reason: 'approved-restore' },
    }));
    assert.equal(started.ok, true);
    media.paused = false; media.emit('playing');
    time.advance(100);
    media.currentTime = 20.02; media.ended = true; media.emit('ended');
    const r = await started.promise;
    assert.equal(r.outcome, 'finished');
    assert.equal(r.gameCompletion, true);
    assert.equal(r.seenPersisted, true);
    assert.equal(r.timingEvidence.requiredSpanMs, 0);
  }
});

await test('DOT HOLD 8070798549 (2c): authority revoked at completion, hidden excluded, fallback/skip not completion', async () => {
  // 시작 승인 뒤 완료 시점 권위 철회 -> 차단, seen 미기록
  {
    let persistCalls = 0;
    const authority = {
      verifyAssetBinding: (arg) => arg.phase === 'start',
      verifyRestoreReceipt: () => true,
      persistSeen: () => { persistCalls += 1; return false; },
    };
    const { adapter, media, time } = makeAdapter({ hostAuthority: authority });
    media.duration = 20.02;
    const started = adapter.start(baseRequest('attempt-revoked', { fadeOutMs: 0 }));
    playRealistically(media, time, 20.02);
    const r = await started.promise;
    assert.equal(r.gameCompletion, false);
    assert.deepEqual(r.completionBlockedReasons, ['host-authority-rejected']);
    assert.equal(persistCalls, 0);
  }
  // hidden 구간은 active wall time에서 제외되고, 복귀 후 실제 재생이면 완료 가능
  {
    const { adapter, media, time } = makeAdapter();
    media.duration = 20.02;
    const started = adapter.start(baseRequest('attempt-hidden-game', { fadeOutMs: 0 }));
    media.paused = false; media.emit('playing');
    for (let sec = 0.5; sec <= 5; sec += 0.5) {
      time.advance(500); media.currentTime = sec; media.emit('timeupdate');
    }
    assert.equal(adapter.notifyVisibility(true).ok, true);
    time.advance(30000);
    assert.equal(adapter.notifyVisibility(false).ok, true);
    media.paused = false; media.emit('playing');
    for (let sec = 5.5; sec <= 20; sec += 0.5) {
      time.advance(500); media.currentTime = sec; media.emit('timeupdate');
    }
    time.advance(20); media.currentTime = 20.02; media.ended = true; media.emit('ended');
    const r = await started.promise;
    assert.equal(r.outcome, 'finished');
    assert.equal(r.gameCompletion, true, JSON.stringify(r.completionBlockedReasons));
  }
  // fallback 진입 세션과 skip은 게임 완료가 아니다
  {
    const { adapter, media, time } = makeAdapter({ stallTimeoutMs: 1000 });
    media.duration = 20.02;
    const started = adapter.start(baseRequest('attempt-fallback-game', { fadeOutMs: 0 }));
    media.paused = false; media.emit('playing');
    time.advance(1100); // stall -> fallback
    assert.equal(adapter.getSnapshot().fsmStatus, 'fallback');
    adapter.cancel();
    assert.equal((await started.promise).gameCompletion, false);
  }
  {
    const authorityCalls = [];
    const { adapter, media } = makeAdapter({ authorityCalls });
    const started = adapter.start(baseRequest('attempt-skip-game', { fadeOutMs: 0 }));
    media.paused = false; media.emit('playing');
    assert.equal(adapter.skip().ok, true);
    const r = await started.promise;
    assert.equal(r.outcome, 'skipped');
    assert.equal(r.gameCompletion, false);
    assert.equal(r.seenPersisted, false);
    assert.equal(authorityCalls.some((c) => c.startsWith('persist:')), false);
  }
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
