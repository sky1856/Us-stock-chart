// test_cinema_asset_runtime_v1.mjs — 로컬 QA (node 실행, 네트워크/DOM 없음)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  APPROVED_MASTERS,
  BLOCK_META,
  EXPECTED_DEPENDENCIES,
  validateCinemaFallback,
  verifyDependencyContracts,
  validateCinemaManifest,
  selectTierForDevice,
  selectCinemaAsset,
  buildCacheKey,
  createCinemaAssetRuntime,
} from '../modules/cinema_asset_runtime_v1.js';
import {
  planCachePolicy, planEncodeLadder, planFallback, planPreload,
} from '../modules/dark_muse_video_engine_v1.js';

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

function asset(templateId, tier, codec, overrides = {}) {
  const ladder = planEncodeLadder({ templateId });
  const tierPlan = ladder.tiers.find((t) => t.name === tier);
  const container = codec === 'vp9' ? 'webm' : 'mp4';
  const master = APPROVED_MASTERS[templateId];
  return {
    assetId: `${templateId}_${tier}_${codec}`,
    templateId,
    tier,
    codec,
    container,
    path: `assets/cinema/${tierPlan.fileName.replace(/\.mp4$/, `.${container}`)}`,
    bytes: tier === 'mobile' ? 5_000_000 : 9_000_000,
    sha256: 'a'.repeat(64),
    durationSec: master.masterDurationSec,
    width: tierPlan.width,
    height: tierPlan.height,
    aspect: '21:9',
    ...overrides,
  };
}

function manifest(overrides = {}) {
  return {
    manifestVersion: '1.0.0',
    assets: [
      asset('father_flashback', 'mobile', 'h264'),
      asset('father_flashback', 'mobile', 'vp9', { sha256: 'b'.repeat(64), bytes: 4_500_000 }),
      asset('father_flashback', 'standard', 'h264', { sha256: 'c'.repeat(64) }),
      asset('goddess_descent', 'mobile', 'h264', {
        sha256: 'd'.repeat(64),
        bytes: 4_000_000,
        subtitles: [{
          cueId: 'goddess_line', startMs: 8500, endMs: 11500,
          textKo: '용사여, 등불을 밝혀라', textEn: 'Brave hero, light the lantern.',
          fontFamily: 'Noto Serif KR',
        }],
      }),
    ],
    ...overrides,
  };
}

const canPlayAll = () => 'probably';
const mobileDevice = { mobile: true, viewportWidth: 390, devicePixelRatio: 3 };

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

await test('approved master constants distinct from template effective durations', () => {
  assert.equal(APPROVED_MASTERS.father_flashback.masterDurationSec, 20.02);
  assert.equal(APPROVED_MASTERS.father_flashback.templateEffectiveDurationSec, 22);
  assert.equal(APPROVED_MASTERS.goddess_descent.masterDurationSec, 13.5);
  assert.equal(APPROVED_MASTERS.goddess_descent.templateEffectiveDurationSec, 16);
  const contract = verifyDependencyContracts();
  assert.equal(contract.ok, true, JSON.stringify(contract.checks));
  assert.equal(contract.verified, false);
  assert.equal(BLOCK_META.version, '1.1.0');
  assert.equal(BLOCK_META.deps.includes('dark_muse_video_engine_v1@4.7.0'), true);
  assert.equal(EXPECTED_DEPENDENCIES.dark_muse_video_engine_v1.version, '4.7.0');
});

await test('source has no DOM globals / random / fetch', () => {
  const source = readFileSync(
    new URL('../modules/cinema_asset_runtime_v1.js', import.meta.url), 'utf8');
  assert.equal(/Math\.random|document\.|window\.|fetch\(|Date\.now/.test(source), false);
});

await test('valid manifest normalized with cache key, never verified', () => {
  const result = validateCinemaManifest(manifest());
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.assetCount, 4);
  assert.equal(result.verified, false);
  assert.equal(result.applied, false);
  assert.equal(result.evidence, 'structure-only');
  assert.equal(JSON.stringify(result).includes('PASS'), false);
  const father = result.assets[0];
  assert.equal(father.width, 1280);
  const exactKey = planCachePolicy({
    templateId: 'father_flashback', assetId: 'father_flashback_mobile_h264',
    codec: 'h264', tier: 'mobile', assetHash: 'a'.repeat(64),
  }).exactCacheKey;
  assert.equal(father.planExactCacheKey, exactKey);
  assert.equal(father.cacheKey, `${exactKey}:v1.0.0:5000000`);
  assert.equal(father.planCacheKey, planCachePolicy({ templateId: 'father_flashback' }).cacheKey);
  assert.equal(result.releaseReady, false);
  assert.equal(father.cachePath.endsWith(`?v=${'a'.repeat(16)}`), true);
  assert.equal(father.masterDurationSec, 20.02);
  assert.equal(father.templateEffectiveDurationSec, 22);
});

await test('manifest rejects unapproved/template-duration/bad hash/bytes/resolution/path', () => {
  const withAsset = (a) => validateCinemaManifest({ manifestVersion: '1.0.0', assets: [a] });
  assert.equal(withAsset(asset('father_flashback', 'mobile', 'h264', {
    templateId: 'opening_trailer',
  })).code, 'unapproved-template');
  assert.equal(withAsset(asset('father_flashback', 'mobile', 'h264', {
    durationSec: 22,
  })).code, 'template-duration-not-master');
  assert.equal(withAsset(asset('goddess_descent', 'mobile', 'h264', {
    durationSec: 16, bytes: 4_000_000,
  })).code, 'template-duration-not-master');
  assert.equal(withAsset(asset('father_flashback', 'mobile', 'h264', {
    durationSec: 19,
  })).code, 'master-duration-mismatch');
  assert.equal(withAsset(asset('father_flashback', 'mobile', 'h264', {
    sha256: 'A'.repeat(64),
  })).code, 'invalid-sha256');
  assert.equal(withAsset(asset('father_flashback', 'mobile', 'h264', {
    sha256: 'abc',
  })).code, 'invalid-sha256');
  assert.equal(withAsset(asset('father_flashback', 'mobile', 'h264', {
    bytes: 0,
  })).code, 'invalid-bytes');
  assert.equal(withAsset(asset('father_flashback', 'mobile', 'h264', {
    bytes: 60_000_000,
  })).code, 'bytes-exceed-tier-budget');
  assert.equal(withAsset(asset('father_flashback', 'mobile', 'h264', {
    width: 1920,
  })).code, 'resolution-mismatch');
  assert.equal(withAsset(asset('father_flashback', 'mobile', 'h264', {
    path: 'assets/cinema/other.mp4',
  })).code, 'filename-mismatch');
  assert.equal(withAsset(asset('father_flashback', 'mobile', 'h264', {
    path: '../muse-father-flashback-mobile-21x9.mp4',
  })).code, 'invalid-path');
  assert.equal(validateCinemaManifest(manifest({ manifestVersion: '2.0.0' })).code,
    'unsupported-manifest-version');
});

await test('manifest rejects duplicates and bad subtitle timecodes/font', () => {
  const dup = manifest();
  dup.assets.push(asset('father_flashback', 'mobile', 'h264', { sha256: 'e'.repeat(64) }));
  assert.equal(validateCinemaManifest(dup).code, 'duplicate-asset-id');
  const withSubs = (subtitles) => validateCinemaManifest({
    manifestVersion: '1.0.0',
    assets: [asset('goddess_descent', 'mobile', 'h264', { bytes: 4_000_000, subtitles })],
  });
  assert.equal(withSubs([
    { cueId: 'cue_a', startMs: 0, endMs: 5000, textKo: '가' },
    { cueId: 'cue_b', startMs: 4000, endMs: 6000, textKo: '나' },
  ]).code, 'subtitle-timecode-out-of-range');
  assert.equal(withSubs([
    { cueId: 'cue_a', startMs: 12000, endMs: 14000, textKo: '가' },
  ]).code, 'subtitle-timecode-out-of-range'); // 마스터 13.5초 초과
  assert.equal(withSubs([
    { cueId: 'cue_a', startMs: 0, endMs: 1000, textKo: '가', fontFamily: 'Arial' },
  ]).code, 'subtitle-font-mismatch');
  assert.equal(withSubs([
    { cueId: 'cue_a', startMs: 0, endMs: 1000, textKo: '가', fontFamily: 'Noto Serif KR' },
  ]).ok, true);
});

await test('getter/proxy manifest fail closed without calling getter', () => {
  let getterCalls = 0;
  const bad = manifest();
  Object.defineProperty(bad.assets[0], 'sha256', {
    enumerable: true,
    get() { getterCalls += 1; return 'a'.repeat(64); },
  });
  assert.equal(validateCinemaManifest(bad).ok, false);
  assert.equal(getterCalls, 0);
  const proxy = new Proxy(manifest(), {
    getOwnPropertyDescriptor() { throw new Error('trap'); },
  });
  assert.equal(validateCinemaManifest(proxy).ok, false);
});

await test('mobile tier selection rules', () => {
  assert.equal(selectTierForDevice(mobileDevice).tier, 'mobile');
  assert.equal(selectTierForDevice({ mobile: false, saveData: true }).reason, 'save-data');
  assert.equal(selectTierForDevice({ mobile: false, effectiveType: '3g' }).tier, 'mobile');
  assert.equal(selectTierForDevice({
    mobile: false, viewportWidth: 1440, devicePixelRatio: 1,
  }).tier, 'standard');
  assert.equal(selectTierForDevice({
    mobile: false, viewportWidth: 1440, devicePixelRatio: 2,
  }).tier, 'master');
  assert.equal(selectTierForDevice({
    mobile: false, viewportWidth: 1440, devicePixelRatio: 2, maxTier: 'standard',
  }).tier, 'standard');
  assert.equal(selectTierForDevice({ mobile: 'yes' }).ok, false);
});

await test('asset selection: mobile h264, codec fallback, tier downgrade', () => {
  const selected = selectCinemaAsset({
    manifest: manifest(), templateId: 'father_flashback',
    device: mobileDevice, canPlayType: canPlayAll,
  });
  assert.equal(selected.ok, true);
  assert.equal(selected.selected.assetId, 'father_flashback_mobile_h264');
  assert.equal(selected.fallbacks[0].assetId, 'father_flashback_mobile_vp9');
  assert.equal(selected.verified, false);

  const vp9Only = selectCinemaAsset({
    manifest: manifest(), templateId: 'father_flashback', device: mobileDevice,
    canPlayType: (mime) => (mime.includes('vp9') ? 'maybe' : ''),
  });
  assert.equal(vp9Only.selected.codec, 'vp9');

  const desktop = selectCinemaAsset({
    manifest: manifest(), templateId: 'goddess_descent',
    device: { mobile: false, viewportWidth: 1440, devicePixelRatio: 2 },
    canPlayType: canPlayAll,
  });
  assert.equal(desktop.requestedTier, 'master');
  assert.equal(desktop.selected.tier, 'mobile'); // 없는 tier는 아래로 fallback

  const preference = selectCinemaAsset({
    manifest: manifest(), templateId: 'father_flashback', device: mobileDevice,
    canPlayType: canPlayAll, codecPreference: ['vp9', 'h264'],
  });
  assert.equal(preference.selected.codec, 'vp9');
});

await test('codec support fail-closed: empty/garbage/throwing canPlayType', () => {
  for (const canPlayType of [() => '', () => 'yes', () => { throw new Error('boom'); }]) {
    const result = selectCinemaAsset({
      manifest: manifest(), templateId: 'father_flashback',
      device: mobileDevice, canPlayType,
    });
    assert.equal(result.ok, false);
    assert.equal(result.code, 'no-supported-codec');
    assert.equal(result.verified, false);
  }
  assert.equal(selectCinemaAsset({
    manifest: manifest(), templateId: 'opening_trailer',
    device: mobileDevice, canPlayType: canPlayAll,
  }).code, 'unapproved-template');
});

await test('cache key changes with hash', () => {
  const a = buildCacheKey({
    manifestVersion: '1.0.0', asset: asset('father_flashback', 'mobile', 'h264'),
  });
  const b = buildCacheKey({
    manifestVersion: '1.0.0',
    asset: asset('father_flashback', 'mobile', 'h264', { sha256: 'f'.repeat(64) }),
  });
  assert.equal(a.ok, true);
  assert.notEqual(a.cacheKey, b.cacheKey);
  assert.notEqual(a.cachePath, b.cachePath);
});

await test('preload loaded claim stays unverified; second is cache-hit', async () => {
  let calls = 0;
  const created = createCinemaAssetRuntime({
    manifest: manifest(),
    canPlayType: canPlayAll,
    loader: {
      load: async ({ asset: a }) => {
        calls += 1;
        return { bytes: a.bytes, sha256: a.sha256 };
      },
    },
  });
  assert.equal(created.ok, true);
  const selection = selectCinemaAsset({
    manifest: manifest(), templateId: 'father_flashback',
    device: mobileDevice, canPlayType: canPlayAll,
  });
  const first = created.runtime.preload({ selection });
  assert.equal(first.ok, true);
  const firstResult = await first.promise;
  assert.equal(firstResult.status, 'loaded');
  assert.equal(firstResult.claimedSha256Matches, true);
  assert.equal(firstResult.verification, 'loader-claimed-sha256');
  assert.equal(firstResult.hashVerified, false);
  assert.equal(firstResult.releaseReady, false);
  assert.equal(firstResult.verified, false); // 로더 주장은 권위 증빙이 아님
  assert.equal(firstResult.applied, false);
  const second = created.runtime.preload({ selection });
  const secondResult = await second.promise;
  assert.equal(secondResult.status, 'cache-hit');
  assert.equal(calls, 1);
  assert.equal(created.runtime.getSnapshot().cacheEntries, 1);
});

await test('preload fallback on bytes mismatch / rejection / bad claim', async () => {
  const created = createCinemaAssetRuntime({
    manifest: manifest(),
    canPlayType: canPlayAll,
    loader: async ({ asset: a }) => {
      if (a.codec === 'h264') return { bytes: a.bytes - 1 };
      return { bytes: a.bytes, sha256: a.sha256 };
    },
  });
  const handle = created.runtime.preload({
    assetId: 'father_flashback_mobile_h264',
    fallbackAssetIds: ['father_flashback_mobile_vp9'],
  });
  const result = await handle.promise;
  assert.equal(result.status, 'fallback-loaded');
  assert.equal(result.assetId, 'father_flashback_mobile_vp9');
  assert.equal(result.attempts, 2);

  const failing = createCinemaAssetRuntime({
    manifest: manifest(),
    canPlayType: canPlayAll,
    loader: async () => { throw new Error('network'); },
  });
  const failedHandle = failing.runtime.preload({
    assetId: 'father_flashback_mobile_h264',
    fallbackAssetIds: ['father_flashback_mobile_vp9'],
  });
  const failedResult = await failedHandle.promise;
  assert.equal(failedResult.ok, false);
  assert.equal(failedResult.status, 'failed');
  assert.equal(failedResult.attempts, 2);
  assert.equal(failedResult.verified, false);
});

await test('preload abort active: loader abort called, late resolve ignored', async () => {
  const gate = deferred();
  let abortCalls = 0;
  const created = createCinemaAssetRuntime({
    manifest: manifest(),
    loader: () => ({
      promise: gate.promise,
      abort: () => { abortCalls += 1; },
    }),
  });
  const handle = created.runtime.preload({ assetId: 'father_flashback_mobile_h264' });
  assert.equal(handle.abort().ok, true);
  const result = await handle.promise;
  assert.equal(result.status, 'aborted');
  assert.equal(abortCalls, 1);
  gate.resolve({ bytes: 5_000_000 });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(created.runtime.getSnapshot().cacheEntries, 0);
  assert.equal(created.runtime.abort(handle.preloadId).code, 'not-active');
});

await test('preload concurrency, queue limit, queued abort, byte budget', async () => {
  const gates = [];
  const created = createCinemaAssetRuntime({
    manifest: manifest(),
    maxConcurrent: 1,
    maxQueue: 1,
    maxPreloadBytes: 20_000_000,
    loader: ({ asset: a }) => {
      const gate = deferred();
      gates.push({ gate, asset: a });
      return gate.promise;
    },
  });
  const first = created.runtime.preload({ assetId: 'father_flashback_mobile_h264' });
  const second = created.runtime.preload({ assetId: 'goddess_descent_mobile_h264' });
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.equal(gates.length, 1); // 동시 1개 제한
  assert.equal(created.runtime.preload({
    assetId: 'father_flashback_mobile_vp9',
  }).code, 'preload-queue-full');
  assert.equal(created.runtime.abort(second.preloadId).ok, true);
  assert.equal((await second.promise).status, 'aborted');
  gates[0].gate.resolve({ bytes: gates[0].asset.bytes });
  assert.equal((await first.promise).status, 'loaded-unverified'); // bytes만 주장
  assert.equal(created.runtime.getSnapshot().reservedBytes, 0);

  const tiny = createCinemaAssetRuntime({
    manifest: manifest(),
    maxPreloadBytes: 1_000_000,
    loader: async ({ asset: a }) => ({ bytes: a.bytes }),
  });
  assert.equal(tiny.runtime.preload({
    assetId: 'father_flashback_mobile_h264',
  }).code, 'preload-byte-budget-exceeded');
});

await test('forged selection / unknown asset / version mismatch rejected', () => {
  const created = createCinemaAssetRuntime({
    manifest: manifest(),
    loader: async ({ asset: a }) => ({ bytes: a.bytes }),
  });
  assert.equal(created.runtime.preload({ assetId: 'nope_asset' }).code, 'unknown-asset-id');
  assert.equal(created.runtime.preload({
    selection: {
      ok: true, manifestVersion: '9.9.9',
      selected: { assetId: 'father_flashback_mobile_h264' }, fallbacks: [],
    },
  }).code, 'manifest-version-mismatch');
  assert.equal(created.runtime.preload({
    selection: { ok: true, selected: { assetId: 'forged_asset' }, fallbacks: [] },
  }).code, 'unknown-asset-id');
});

await test('setManifest with new hash invalidates cache entry via new key', async () => {
  let calls = 0;
  const created = createCinemaAssetRuntime({
    manifest: manifest(),
    loader: async ({ asset: a }) => { calls += 1; return { bytes: a.bytes, sha256: a.sha256 }; },
  });
  const first = created.runtime.preload({ assetId: 'father_flashback_mobile_h264' });
  assert.equal((await first.promise).status, 'loaded');
  const next = manifest();
  next.assets[0] = asset('father_flashback', 'mobile', 'h264', { sha256: '9'.repeat(64) });
  const replaced = created.runtime.setManifest(next);
  assert.equal(replaced.ok, true);
  assert.equal(replaced.cachePruned, 1); // 옛 해시 캐시 즉시 제거
  const second = created.runtime.preload({ assetId: 'father_flashback_mobile_h264' });
  assert.equal((await second.promise).status, 'loaded'); // 새 해시라 캐시 미스
  assert.equal(calls, 2);
});

await test('loader then() throwing falls back instead of leaking job', async () => {
  const created = createCinemaAssetRuntime({
    manifest: manifest(),
    canPlayType: canPlayAll,
    loader: ({ asset: a }) => (a.codec === 'h264'
      ? { then() { throw new Error('then boom'); } }
      : Promise.resolve({ bytes: a.bytes, sha256: a.sha256 })),
  });
  const handle = created.runtime.preload({
    assetId: 'father_flashback_mobile_h264',
    fallbackAssetIds: ['father_flashback_mobile_vp9'],
  });
  const result = await handle.promise;
  assert.equal(result.status, 'fallback-loaded');
  assert.equal(created.runtime.getSnapshot().activeCount, 0);
  assert.equal(created.runtime.getSnapshot().reservedBytes, 0);
});

await test('regression: cross-template/tier/codec fallback rejected before loader', async () => {
  let calls = 0;
  const created = createCinemaAssetRuntime({
    manifest: manifest(),
    canPlayType: canPlayAll,
    loader: async ({ asset: a }) => { calls += 1; return { bytes: a.bytes, sha256: a.sha256 }; },
  });
  const cross = created.runtime.preload({
    assetId: 'father_flashback_mobile_h264',
    fallbackAssetIds: ['goddess_descent_mobile_h264'],
  });
  assert.equal(cross.ok, false);
  assert.equal(cross.code, 'fallback-template-mismatch');
  assert.equal(calls, 0);
  assert.equal(validateCinemaFallback({
    manifest: manifest(),
    primaryAssetId: 'father_flashback_mobile_h264',
    fallbackAssetId: 'goddess_descent_mobile_h264',
    canPlayType: canPlayAll,
  }).code, 'fallback-template-mismatch');
  assert.equal(created.runtime.preload({
    assetId: 'father_flashback_mobile_h264',
    fallbackAssetIds: ['father_flashback_standard_h264'],
  }).code, 'fallback-tier-not-allowed');
  assert.equal(calls, 0);

  const h264Only = createCinemaAssetRuntime({
    manifest: manifest(),
    canPlayType: (mime) => (mime.includes('avc1') ? 'probably' : ''),
    loader: async ({ asset: a }) => ({ bytes: a.bytes, sha256: a.sha256 }),
  });
  assert.equal(h264Only.runtime.preload({
    assetId: 'father_flashback_mobile_h264',
    fallbackAssetIds: ['father_flashback_mobile_vp9'],
  }).code, 'fallback-codec-unsupported');

  const noCodecCheck = createCinemaAssetRuntime({
    manifest: manifest(),
    loader: async ({ asset: a }) => ({ bytes: a.bytes, sha256: a.sha256 }),
  });
  assert.equal(noCodecCheck.runtime.preload({
    assetId: 'father_flashback_mobile_h264',
    fallbackAssetIds: ['father_flashback_mobile_vp9'],
  }).code, 'fallback-codec-unverified');
});

await test('regression: same asset parallel preload coalesces, cancel isolated', async () => {
  const gate = deferred();
  let calls = 0;
  let abortCalls = 0;
  const created = createCinemaAssetRuntime({
    manifest: manifest(),
    canPlayType: canPlayAll,
    loader: ({ asset: a }) => {
      calls += 1;
      return {
        promise: gate.promise.then(() => ({ bytes: a.bytes, sha256: a.sha256 })),
        abort: () => { abortCalls += 1; },
      };
    },
  });
  const first = created.runtime.preload({ assetId: 'father_flashback_mobile_h264' });
  const second = created.runtime.preload({ assetId: 'father_flashback_mobile_h264' });
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.equal(calls, 1); // 즉시 병렬 두 요청, loader 1회
  assert.equal(created.runtime.getSnapshot().inflightCount, 1);
  assert.equal(created.runtime.getSnapshot().coalescedCount, 1);
  assert.equal(first.abort().ok, true);
  assert.equal((await first.promise).status, 'aborted');
  assert.equal(abortCalls, 0); // 다른 대기자가 있어 실제 로드 유지
  gate.resolve();
  const secondResult = await second.promise;
  assert.equal(secondResult.status, 'loaded');
  assert.equal(secondResult.coalesced, true);
  assert.equal(calls, 1);
  const third = created.runtime.preload({ assetId: 'father_flashback_mobile_h264' });
  assert.equal((await third.promise).status, 'cache-hit');
  assert.equal(calls, 1);
});

await test('regression: bytes-only claim is loaded-unverified and not cached', async () => {
  let calls = 0;
  const created = createCinemaAssetRuntime({
    manifest: manifest(),
    loader: async ({ asset: a }) => {
      calls += 1;
      return calls === 1 ? { bytes: a.bytes } : { bytes: a.bytes, sha256: a.sha256 };
    },
  });
  const first = await created.runtime.preload({
    assetId: 'father_flashback_mobile_h264',
  }).promise;
  assert.equal(first.status, 'loaded-unverified');
  assert.equal(first.claimedSha256Matches, null);
  assert.equal(first.verification, 'bytes-only-unverified');
  assert.equal(first.hashVerified, false);
  assert.equal(first.releaseReady, false);
  assert.equal(first.cached, false);
  assert.equal(created.runtime.getSnapshot().cacheEntries, 0);
  const second = await created.runtime.preload({
    assetId: 'father_flashback_mobile_h264',
  }).promise;
  assert.equal(second.status, 'loaded');
  assert.equal(second.cached, true);
  assert.equal(calls, 2);
  const third = await created.runtime.preload({
    assetId: 'father_flashback_mobile_h264',
  }).promise;
  assert.equal(third.status, 'cache-hit');
  assert.equal(third.releaseReady, false);
  assert.equal(calls, 2);
});

await test('regression: loader timeout falls back, late result ignored', async () => {
  const timers = new Map();
  let nextId = 1;
  const fakeTimers = {
    setTimeout: (cb, ms) => {
      const id = nextId++;
      timers.set(id, { cb, ms });
      return id;
    },
    clearTimeout: (id) => { timers.delete(id); },
  };
  const gate = deferred();
  let abortCalls = 0;
  const created = createCinemaAssetRuntime({
    manifest: manifest(),
    canPlayType: canPlayAll,
    timers: fakeTimers,
    loadTimeoutMs: 1000,
    loader: ({ asset: a }) => (a.codec === 'h264'
      ? { promise: gate.promise, abort: () => { abortCalls += 1; } }
      : Promise.resolve({ bytes: a.bytes, sha256: a.sha256 })),
  });
  const handle = created.runtime.preload({
    assetId: 'father_flashback_mobile_h264',
    fallbackAssetIds: ['father_flashback_mobile_vp9'],
  });
  assert.equal(timers.size, 1);
  const [timer] = [...timers.values()];
  timers.clear();
  timer.cb(); // 무응답 타임아웃
  const result = await handle.promise;
  assert.equal(result.status, 'fallback-loaded');
  assert.equal(result.assetId, 'father_flashback_mobile_vp9');
  assert.equal(result.attempts, 2);
  assert.equal(abortCalls, 1);
  gate.resolve({ bytes: 5_000_000, sha256: 'a'.repeat(64) });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(created.runtime.getSnapshot().cacheEntries, 1); // vp9만, 늦은 h264 무시
  assert.equal(created.runtime.getSnapshot().inflightCount, 0);
});

await test('regression: runtime dispose aborts all and rejects later work', async () => {
  const gates = [];
  let abortCalls = 0;
  const created = createCinemaAssetRuntime({
    manifest: manifest(),
    canPlayType: canPlayAll,
    loader: () => {
      const gate = deferred();
      gates.push(gate);
      return { promise: gate.promise, abort: () => { abortCalls += 1; } };
    },
  });
  const first = created.runtime.preload({ assetId: 'father_flashback_mobile_h264' });
  const second = created.runtime.preload({ assetId: 'goddess_descent_mobile_h264' });
  const disposed = created.runtime.dispose();
  assert.equal(disposed.ok, true);
  assert.equal(disposed.abortedCount, 2);
  assert.equal(abortCalls, 2);
  assert.equal((await first.promise).code, 'runtime-disposed');
  assert.equal((await second.promise).code, 'runtime-disposed');
  const snapshot = created.runtime.getSnapshot();
  assert.equal(snapshot.disposed, true);
  assert.equal(snapshot.inflightCount, 0);
  assert.equal(snapshot.cacheEntries, 0);
  assert.equal(snapshot.reservedBytes, 0);
  assert.equal(created.runtime.preload({ assetId: 'father_flashback_mobile_h264' }).code, 'disposed');
  assert.equal(created.runtime.setManifest(manifest()).code, 'disposed');
  assert.equal(created.runtime.dispose().alreadyDisposed, true);
  for (const gate of gates) gate.resolve({ bytes: 1 });
});

await test('regression: manifest replacement isolates late inflight result', async () => {
  const gate = deferred();
  let calls = 0;
  const created = createCinemaAssetRuntime({
    manifest: manifest(),
    loader: ({ asset: a }) => {
      calls += 1;
      if (calls === 1) {
        return gate.promise.then(() => ({ bytes: a.bytes, sha256: a.sha256 }));
      }
      return Promise.resolve({ bytes: a.bytes, sha256: a.sha256 });
    },
  });
  const first = created.runtime.preload({ assetId: 'father_flashback_mobile_h264' });
  const next = manifest();
  next.assets[0] = asset('father_flashback', 'mobile', 'h264', { sha256: '9'.repeat(64) });
  assert.equal(created.runtime.setManifest(next).ok, true);
  gate.resolve();
  const firstResult = await first.promise;
  assert.equal(firstResult.status, 'loaded');
  assert.equal(firstResult.staleManifest, true);
  assert.equal(firstResult.cached, false); // 옛 결과가 새 캐시 오염 금지
  assert.equal(created.runtime.getSnapshot().cacheEntries, 0);
  const second = await created.runtime.preload({
    assetId: 'father_flashback_mobile_h264',
  }).promise;
  assert.equal(second.status, 'loaded');
  assert.equal(second.staleManifest, false);
  assert.equal(calls, 2);
  assert.equal(created.runtime.getSnapshot().cacheEntries, 1);
});

await test('regression: planCachePolicy/planFallback/planPreload single contract', () => {
  const built = buildCacheKey({
    manifestVersion: '1.0.0', asset: asset('father_flashback', 'mobile', 'h264'),
  });
  assert.equal(built.planCacheKey, planCachePolicy({ templateId: 'father_flashback' }).cacheKey);
  // #759 v4.7.0 보완본 exactCacheKey(asset/codec/tier/hash 전부 있을 때만)를 정본으로 쓴다.
  const exactKey = planCachePolicy({
    templateId: 'father_flashback', assetId: 'father_flashback_mobile_h264',
    codec: 'h264', tier: 'mobile', assetHash: 'a'.repeat(64),
  }).exactCacheKey;
  assert.equal(built.planExactCacheKey, exactKey);
  assert.equal(built.cacheKey, `${exactKey}:v1.0.0:5000000`);
  assert.equal(built.cachePolicy.strategy, 'cache-first-versioned');
  assert.equal(built.videoEngineVersion, '4.7.0');
  assert.equal(built.releaseReady, false);
  const contract = verifyDependencyContracts();
  assert.equal(contract.checks.some((c) => c.name
    === 'asset-manifest-structure-not-verification' && c.ok), true);
  const selection = selectCinemaAsset({
    manifest: manifest(), templateId: 'father_flashback',
    device: mobileDevice, canPlayType: canPlayAll,
  });
  assert.deepEqual(selection.fallbackPlan.show,
    planFallback({ templateId: 'father_flashback', errorKind: 'decode' }).show);
  assert.equal(selection.fallbackPlan.marksSeen, false);
  assert.equal(selection.preloadPlan.preload,
    planPreload({ templateId: 'father_flashback', network: 'wifi' }).preload);
  const created = createCinemaAssetRuntime({
    manifest: manifest(),
    canPlayType: canPlayAll,
    network: '4g',
    loader: async ({ asset: a }) => ({ bytes: a.bytes, sha256: a.sha256 }),
  });
  assert.equal(created.runtime.getSnapshot().preloadPolicies.father_flashback.preload,
    'metadata-only');
  const offline = createCinemaAssetRuntime({
    manifest: manifest(),
    network: 'offline',
    loader: async ({ asset: a }) => ({ bytes: a.bytes, sha256: a.sha256 }),
  });
  const rejected = offline.runtime.preload({ assetId: 'father_flashback_mobile_h264' });
  assert.equal(rejected.code, 'preload-not-allowed-on-network');
  assert.equal(rejected.preloadPlan.preload, 'poster-plus-text');
});

await test('regression: loader abort failure exposed in result and snapshot', async () => {
  const gate = deferred();
  const created = createCinemaAssetRuntime({
    manifest: manifest(),
    loader: () => ({
      promise: gate.promise,
      abort: () => { throw new Error('abort boom'); },
    }),
  });
  const handle = created.runtime.preload({ assetId: 'father_flashback_mobile_h264' });
  const abortResult = handle.abort();
  assert.equal(abortResult.ok, false);
  assert.equal(abortResult.code, 'cleanup-failed');
  assert.deepEqual(abortResult.cleanupErrors,
    ['loader-abort-failed:father_flashback_mobile_h264']);
  const result = await handle.promise;
  assert.equal(result.status, 'aborted');
  assert.deepEqual(result.cleanupErrors, abortResult.cleanupErrors);
  assert.deepEqual(created.runtime.getSnapshot().cleanupErrors, abortResult.cleanupErrors);
  gate.resolve({ bytes: 5_000_000 });
});

await test('regression: primary codec unsupported skips loader to fallback', async () => {
  const loadedCodecs = [];
  const created = createCinemaAssetRuntime({
    manifest: manifest(),
    canPlayType: (mime) => (mime.includes('vp9') ? 'probably' : ''),
    loader: async ({ asset: a }) => {
      loadedCodecs.push(a.codec);
      return { bytes: a.bytes, sha256: a.sha256 };
    },
  });
  const result = await created.runtime.preload({
    assetId: 'father_flashback_mobile_h264',
    fallbackAssetIds: ['father_flashback_mobile_vp9'],
  }).promise;
  assert.equal(result.status, 'fallback-loaded');
  assert.deepEqual(loadedCodecs, ['vp9']);
  assert.equal(result.attempts, 2);
});

await test('DOT HOLD 8070798549: fake assetId and bad durationSec rejected in manifest', () => {
  const withAsset = (a) => validateCinemaManifest({ manifestVersion: '1.0.0', assets: [a] });
  assert.equal(withAsset(asset('father_flashback', 'mobile', 'h264', {
    assetId: 'father_flashback_fake',
  })).code, 'non-canonical-asset-id');
  assert.equal(withAsset(asset('father_flashback', 'mobile', 'h264', {
    assetId: 'father_flashback_standard_h264',
  })).code, 'non-canonical-asset-id');
  for (const bad of ['bad', '20.02', Number.NaN, Number.POSITIVE_INFINITY, 0, -20.02]) {
    assert.equal(withAsset(asset('father_flashback', 'mobile', 'h264', {
      durationSec: bad,
    })).code, 'invalid-duration', `durationSec=${String(bad)}`);
  }
  assert.equal(withAsset(asset('goddess_descent', 'mobile', 'h264', {
    durationSec: 'bad', bytes: 4_000_000,
  })).code, 'invalid-duration');
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
