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

function makeAdapter(overrides = {}) {
  const time = overrides.time || new FakeTime();
  const media = overrides.media || new FakeMedia();
  const log = overrides.log || [];
  const created = createCinemaHostAdapter({
    media,
    timers: time.timerApi,
    clock: time.clock,
    locks: overrides.locks === undefined ? makeLocks(log, overrides.lockBehavior) : overrides.locks,
    ...(overrides.visibilitySource ? { visibilitySource: overrides.visibilitySource } : {}),
    ...(overrides.onEvent ? { onEvent: overrides.onEvent } : {}),
    ...(overrides.errorPolicy ? { errorPolicy: overrides.errorPolicy } : {}),
    watchdogIntervalMs: 100,
    startupTimeoutMs: overrides.startupTimeoutMs || 1000,
    stallTimeoutMs: overrides.stallTimeoutMs || 1000,
  });
  assert.equal(created.ok, true, JSON.stringify(created));
  return { adapter: created.adapter, media, time, log };
}

const baseRequest = (attemptId, extra = {}) => ({
  attemptId,
  templateId: 'father_flashback',
  durationMs: 20020,
  skippable: true,
  fadeInMs: 0,
  ...extra,
});

await test('dependency contract exact versions', () => {
  const contract = verifyDependencyContracts();
  assert.equal(contract.ok, true, JSON.stringify(contract.checks));
  assert.equal(contract.verified, false);
  assert.equal(BLOCK_META.version, '1.0.0');
  assert.equal(EXPECTED_DEPENDENCIES.cutscene_playback_fsm_v1.version, '1.1.0');
  assert.equal(EXPECTED_DEPENDENCIES.dark_muse_video_engine_v1.version, '4.4.1');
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
  media.currentTime = 20.02;
  media.ended = true;
  media.emit('ended');
  assert.equal(media.listenerCount(), 7); // fade 중에는 아직 정리 전
  time.advance(1500); // father fadeOut 1.5초
  const result = await started.promise;
  assert.equal(result.outcome, 'finished');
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
    durationMs: 2000, fadeOutMs: 0,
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
    durationMs: 10000, fadeOutMs: 0,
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
    durationMs: 3000, fadeOutMs: 0,
  }));
  time.advance(1100);
  assert.equal(adapter.getSnapshot().fsmStatus, 'fallback');
  time.advance(2000);
  assert.equal((await started.promise).outcome, 'fallback-finished');
});

await test('visibility hidden pauses and excludes hidden time; visible resumes', async () => {
  const { adapter, media, time } = makeAdapter();
  const started = adapter.start(baseRequest('attempt-visibility', {
    durationMs: 5000, fadeOutMs: 0,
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

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
