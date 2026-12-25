// cinema_asset_runtime_v1.js — 다크뮤즈 시네마 자산 런타임 v1.0.0
//
// 목적: 승인된 컷신 마스터 자산의 매니페스트 검증, 모바일 tier 선택,
// 코덱 지원 검사, 제한된 선로딩(abort/fallback/캐시)을 담당한다.
// 파일 바이트를 직접 읽거나 네트워크를 직접 쓰지 않는다: 로더와
// canPlayType은 주입받는다. DOM 전역·난수·벽시계를 쓰지 않는다.
//
// 승인 마스터와 템플릿 유효길이는 다른 값이다(혼동 금지):
// - father_flashback 승인 마스터 20.02초 / 템플릿 유효길이 22초
//   (템플릿 본편 20초 + hold 0.5초 + fade 1.5초, #759 v4.4.1)
// - goddess_descent 승인 마스터 13.5초 / 템플릿 유효길이 16초
//   (템플릿 본편 12초 + hold 1초 + fade 3초)
// 매니페스트 durationSec는 승인 마스터 길이에 맞아야 하며, 템플릿
// 유효길이를 주장하면 'template-duration-not-master'로 거부한다.
// #759 validateDeliveryReceipt의 duration 검사는 템플릿 유효길이 기준이라
// 승인 마스터 검증에 그대로 쓰지 않는다. tier 치수/파일명은
// planEncodeLadder 정본 표와 대조한다.
//
// 증빙 규칙: 구조 검증·로더 주장(바이트/해시 일치 주장 포함)은 권위 있는
// 증빙이 아니다. 모든 결과는 verified:false / applied:false이며, 실제
// 파일 해시 대조·기기 재생·본편 배선은 호스트/검수 증거가 별도로 필요하다.
// 'PASS' 같은 통과 주장을 만들지 않는다.
//
// 입력 객체는 own data descriptor만 읽는다. getter는 호출하지 않고
// 거부하며, Proxy trap이 throw해도 공개 함수는 throw하지 않는다.

import {
  MODULE_ID as VIDEO_MODULE_ID,
  MODULE_VERSION as VIDEO_MODULE_VERSION,
  BLOCK_META as VIDEO_META,
  QUEUE_ORDER,
  planCutsceneQueue,
  planHostElement,
  planEncodeLadder,
} from './dark_muse_video_engine_v1.js';
import {
  BLOCK_META as FSM_META,
  SUBTITLE_FONT_CONTRACT,
} from './cutscene_playback_fsm_v1.js';

export const MODULE_ID = 'cinema_asset_runtime_v1';
export const MODULE_VERSION = '1.0.0';

function deepFreeze(value) {
  try {
    if (value !== null && typeof value === 'object') {
      for (const key of Object.keys(value)) deepFreeze(value[key]);
      Object.freeze(value);
    }
  } catch { /* 내부 복사본 전용 */ }
  return value;
}

export const BLOCK_META = deepFreeze({
  id: MODULE_ID,
  version: MODULE_VERSION,
  kind: 'asset-runtime',
  deps: ['cutscene_playback_fsm_v1@1.1.0', 'dark_muse_video_engine_v1@4.4.1'],
  verification: { module: 'module-qa-only', integration: 'not-verified', device: 'not-verified' },
});

export const EXPECTED_DEPENDENCIES = deepFreeze({
  cutscene_playback_fsm_v1: { id: 'cutscene_playback_fsm_v1', version: '1.1.0' },
  dark_muse_video_engine_v1: { id: 'dark_muse_video_engine_v1', version: '4.4.1' },
});

// 승인 마스터 정본. templateEffectiveDurationSec는 계획값일 뿐 자산 길이가 아니다.
export const APPROVED_MASTERS = deepFreeze({
  father_flashback: {
    templateId: 'father_flashback',
    masterDurationSec: 20.02,
    templateDurationSec: 20,
    templateEffectiveDurationSec: 22,
    aspect: '21:9',
  },
  goddess_descent: {
    templateId: 'goddess_descent',
    masterDurationSec: 13.5,
    templateDurationSec: 12,
    templateEffectiveDurationSec: 16,
    aspect: '21:9',
  },
});
export const APPROVED_TEMPLATE_IDS = deepFreeze(Object.keys(APPROVED_MASTERS));
export const MASTER_DURATION_TOLERANCE_SEC = 0.05;

export const SUPPORTED_MANIFEST_VERSIONS = deepFreeze(['1.0.0']);
export const TIERS = deepFreeze(['mobile', 'standard', 'master']);
export const CODECS = deepFreeze(['h264', 'vp9', 'av1']);
export const CONTAINERS = deepFreeze(['mp4', 'webm']);
// 코덱/컨테이너 조합과 canPlayType 질의 문자열(호스트 주입 함수에 전달).
export const CODEC_MIME = deepFreeze({
  'h264:mp4': 'video/mp4; codecs="avc1.640028, mp4a.40.2"',
  'vp9:webm': 'video/webm; codecs="vp9, opus"',
  'av1:mp4': 'video/mp4; codecs="av01.0.08M.08, mp4a.40.2"',
  'av1:webm': 'video/webm; codecs="av01.0.08M.08, opus"',
});
export const MAX_ASSET_BYTES = 64 * 1024 * 1024;
export const MAX_MANIFEST_ASSETS = 64;
export const MAX_SUBTITLE_CUES = 200;

const ASSET_ID_PATTERN = /^[a-z][a-z0-9_]{1,79}$/;
const CUE_ID_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;
const SHA256_PATTERN = /^[a-f0-9]{64}$/;
const RELATIVE_PATH_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._\-/]*\.(mp4|webm)$/;

function fail(code, extra = {}) {
  return deepFreeze({ ok: false, code, verified: false, applied: false, ...extra });
}

// --- 입력 스냅샷 (host adapter와 같은 규칙: descriptor만, getter 미호출) ---
function snapshotPlain(value, depth = 0) {
  try {
    if (value === null || typeof value !== 'object') return { ok: true, value };
    if (depth > 8) return { ok: false };
    if (Array.isArray(value)) {
      const descriptors = Object.getOwnPropertyDescriptors(value);
      const lengthDesc = descriptors.length;
      if (!lengthDesc || !('value' in lengthDesc)
        || !Number.isInteger(lengthDesc.value) || lengthDesc.value < 0
        || lengthDesc.value > 1000) return { ok: false };
      if (Object.keys(descriptors).length !== lengthDesc.value + 1) return { ok: false };
      const out = [];
      for (let i = 0; i < lengthDesc.value; i += 1) {
        const desc = descriptors[String(i)];
        if (!desc || !('value' in desc) || !desc.enumerable) return { ok: false };
        const item = snapshotPlain(desc.value, depth + 1);
        if (!item.ok) return { ok: false };
        out.push(item.value);
      }
      return { ok: true, value: out };
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return { ok: false };
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const out = {};
    for (const key of Reflect.ownKeys(descriptors)) {
      if (typeof key !== 'string') return { ok: false };
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') return { ok: false };
      const d = descriptors[key];
      if (!d || !('value' in d) || !d.enumerable) return { ok: false };
      const item = snapshotPlain(d.value, depth + 1);
      if (!item.ok) return { ok: false };
      out[key] = item.value;
    }
    return { ok: true, value: out };
  } catch {
    return { ok: false };
  }
}

function snapshotTop(input, allowedKeys, requiredKeys) {
  try {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) return null;
    const proto = Object.getPrototypeOf(input);
    if (proto !== Object.prototype && proto !== null) return null;
    const descriptors = Object.getOwnPropertyDescriptors(input);
    const keys = Reflect.ownKeys(descriptors);
    if (keys.length > allowedKeys.length) return null;
    const out = {};
    for (const key of keys) {
      if (typeof key !== 'string' || !allowedKeys.includes(key)) return null;
      const d = descriptors[key];
      if (!d || !('value' in d) || !d.enumerable) return null;
      out[key] = d.value;
    }
    for (const key of requiredKeys) if (!Object.hasOwn(out, key)) return null;
    return out;
  } catch {
    return null;
  }
}

function exactKeys(obj, required, optional = []) {
  const keys = Object.keys(obj);
  return required.every((k) => keys.includes(k))
    && keys.every((k) => required.includes(k) || optional.includes(k));
}
function isPlainObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function captureFn(owner, key) {
  try {
    if (owner === null || (typeof owner !== 'object' && typeof owner !== 'function')) return null;
    const fn = owner[key];
    return typeof fn === 'function' ? fn : null;
  } catch {
    return null;
  }
}

// --- 의존성 정확 계약 검증 ---
export function verifyDependencyContracts() {
  try {
    const checks = [];
    const check = (name, cond) => { checks.push({ name, ok: cond === true }); };
    check('fsm-id-version', FSM_META
      && FSM_META.id === EXPECTED_DEPENDENCIES.cutscene_playback_fsm_v1.id
      && FSM_META.version === EXPECTED_DEPENDENCIES.cutscene_playback_fsm_v1.version);
    check('fsm-subtitle-font', SUBTITLE_FONT_CONTRACT
      && SUBTITLE_FONT_CONTRACT.fontFamily === 'Noto Serif KR');
    check('video-id-version', VIDEO_MODULE_ID === EXPECTED_DEPENDENCIES.dark_muse_video_engine_v1.id
      && VIDEO_MODULE_VERSION === EXPECTED_DEPENDENCIES.dark_muse_video_engine_v1.version
      && VIDEO_META && VIDEO_META.version === VIDEO_MODULE_VERSION);
    check('video-functions', typeof planCutsceneQueue === 'function'
      && typeof planHostElement === 'function'
      && typeof planEncodeLadder === 'function');
    // 승인 템플릿은 큐 정본에 있어야 하고, 래더 tier가 정본과 같아야 한다.
    const queue = planCutsceneQueue({ seenTemplateIds: [] });
    check('approved-in-queue', queue.ok === true
      && APPROVED_TEMPLATE_IDS.every((id) => queue.queue.some((item) => item.templateId === id))
      && QUEUE_ORDER.length === 3);
    for (const templateId of APPROVED_TEMPLATE_IDS) {
      const ladder = planEncodeLadder({ templateId });
      const host = planHostElement({ templateId });
      check(`ladder-${templateId}`, ladder.ok === true
        && ladder.tiers.map((t) => t.name).join(',') === TIERS.join(','));
      check(`host-${templateId}`, host.ok === true
        && host.subtitleStyle.fontFamily.includes('Noto Serif KR'));
      // 템플릿 유효길이가 승인 마스터 상수와 구분되는지 대조한다.
      const queueItem = queue.ok ? queue.queue.find((item) => item.templateId === templateId) : null;
      check(`template-effective-${templateId}`, queueItem !== null
        && queueItem.effectiveDurationSec === APPROVED_MASTERS[templateId].templateEffectiveDurationSec
        && queueItem.effectiveDurationSec !== APPROVED_MASTERS[templateId].masterDurationSec);
    }
    const ok = checks.every((c) => c.ok);
    return deepFreeze({
      ok,
      code: ok ? 'dependency-contract-ok' : 'dependency-contract-mismatch',
      moduleId: MODULE_ID,
      version: MODULE_VERSION,
      dependencies: EXPECTED_DEPENDENCIES,
      checks,
      verified: false,
      applied: false,
    });
  } catch {
    return fail('dependency-contract-mismatch');
  }
}

// 자막 타임코드 검증: [startMs, endMs), 오름차순, 겹침 금지, 마스터 길이 이내.
function validateSubtitles(cues, masterDurationSec) {
  if (!Array.isArray(cues) || cues.length > MAX_SUBTITLE_CUES) return 'invalid-subtitles';
  const maxMs = Math.round(masterDurationSec * 1000);
  const seen = new Set();
  let prevEnd = 0;
  for (const cue of cues) {
    if (!isPlainObject(cue)
      || !exactKeys(cue, ['cueId', 'startMs', 'endMs', 'textKo'], ['textEn', 'fontFamily'])) {
      return 'invalid-subtitle-cue';
    }
    if (typeof cue.cueId !== 'string' || !CUE_ID_PATTERN.test(cue.cueId) || seen.has(cue.cueId)) {
      return 'invalid-subtitle-cue';
    }
    seen.add(cue.cueId);
    if (!Number.isInteger(cue.startMs) || !Number.isInteger(cue.endMs)
      || cue.startMs < 0 || cue.endMs > maxMs
      || cue.startMs >= cue.endMs || cue.startMs < prevEnd) {
      return 'subtitle-timecode-out-of-range';
    }
    prevEnd = cue.endMs;
    if (typeof cue.textKo !== 'string' || cue.textKo.length === 0 || cue.textKo.length > 300) {
      return 'invalid-subtitle-cue';
    }
    if (cue.textEn !== undefined
      && (typeof cue.textEn !== 'string' || cue.textEn.length > 300)) return 'invalid-subtitle-cue';
    if (cue.fontFamily !== undefined
      && cue.fontFamily !== SUBTITLE_FONT_CONTRACT.fontFamily) return 'subtitle-font-mismatch';
  }
  return null;
}

const ASSET_KEYS = ['assetId', 'templateId', 'tier', 'codec', 'container', 'path',
  'bytes', 'sha256', 'durationSec', 'width', 'height', 'aspect'];
const ASSET_OPTIONAL_KEYS = ['subtitles'];

function validateAsset(asset, manifestVersion) {
  if (!isPlainObject(asset) || !exactKeys(asset, ASSET_KEYS, ASSET_OPTIONAL_KEYS)) {
    return { ok: false, code: 'invalid-asset' };
  }
  if (typeof asset.assetId !== 'string' || !ASSET_ID_PATTERN.test(asset.assetId)) {
    return { ok: false, code: 'invalid-asset-id' };
  }
  // 승인 자산만: 승인 마스터가 없는 템플릿(예: opening_trailer)은 거부한다.
  if (typeof asset.templateId !== 'string'
    || !Object.hasOwn(APPROVED_MASTERS, asset.templateId)) {
    return { ok: false, code: 'unapproved-template' };
  }
  const master = APPROVED_MASTERS[asset.templateId];
  if (!TIERS.includes(asset.tier)) return { ok: false, code: 'invalid-tier' };
  if (!CODECS.includes(asset.codec) || !CONTAINERS.includes(asset.container)) {
    return { ok: false, code: 'invalid-codec' };
  }
  const mime = CODEC_MIME[`${asset.codec}:${asset.container}`];
  if (!mime) return { ok: false, code: 'unsupported-codec-container' };
  if (asset.aspect !== master.aspect) return { ok: false, code: 'aspect-mismatch' };

  // tier 치수/파일명은 #759 인코딩 래더 정본과 정확히 대조한다.
  const ladder = planEncodeLadder({ templateId: asset.templateId });
  if (!ladder.ok) return { ok: false, code: 'dependency-contract-mismatch' };
  const tierPlan = ladder.tiers.find((t) => t.name === asset.tier);
  if (!tierPlan || asset.width !== tierPlan.width || asset.height !== tierPlan.height) {
    return { ok: false, code: 'resolution-mismatch' };
  }
  if (typeof asset.path !== 'string' || asset.path.length > 200
    || !RELATIVE_PATH_PATTERN.test(asset.path)
    || asset.path.includes('..') || asset.path.includes('//')
    || !asset.path.endsWith(`.${asset.container}`)) {
    return { ok: false, code: 'invalid-path' };
  }
  const baseName = asset.path.split('/').pop();
  // 래더 파일명은 mp4 기준이다. webm 변형은 확장자만 바꾼 같은 이름을 쓴다.
  const expectedBase = tierPlan.fileName.replace(/\.mp4$/, `.${asset.container}`);
  if (baseName !== expectedBase) return { ok: false, code: 'filename-mismatch' };

  if (!Number.isSafeInteger(asset.bytes) || asset.bytes <= 0 || asset.bytes > MAX_ASSET_BYTES) {
    return { ok: false, code: 'invalid-bytes' };
  }
  // tier 비트레이트 예산: 마스터 길이 × 상한 비트레이트의 1.25배를 넘으면 거부.
  const budgetBytes = Math.floor(
    master.masterDurationSec * tierPlan.maxBitrateMbps * 1e6 / 8 * 1.25,
  );
  if (asset.bytes > budgetBytes) return { ok: false, code: 'bytes-exceed-tier-budget' };

  if (typeof asset.sha256 !== 'string' || !SHA256_PATTERN.test(asset.sha256)) {
    return { ok: false, code: 'invalid-sha256' };
  }

  if (typeof asset.durationSec !== 'number' || !Number.isFinite(asset.durationSec)) {
    return { ok: false, code: 'invalid-duration' };
  }
  if (Math.abs(asset.durationSec - master.templateEffectiveDurationSec)
      <= MASTER_DURATION_TOLERANCE_SEC) {
    return { ok: false, code: 'template-duration-not-master' };
  }
  if (Math.abs(asset.durationSec - master.masterDurationSec) > MASTER_DURATION_TOLERANCE_SEC) {
    return { ok: false, code: 'master-duration-mismatch' };
  }

  const subtitles = asset.subtitles === undefined ? [] : asset.subtitles;
  const subtitleError = validateSubtitles(subtitles, master.masterDurationSec);
  if (subtitleError) return { ok: false, code: subtitleError };

  const normalized = {
    assetId: asset.assetId,
    templateId: asset.templateId,
    tier: asset.tier,
    codec: asset.codec,
    container: asset.container,
    mime,
    path: asset.path,
    bytes: asset.bytes,
    sha256: asset.sha256,
    durationSec: asset.durationSec,
    masterDurationSec: master.masterDurationSec,
    templateEffectiveDurationSec: master.templateEffectiveDurationSec,
    width: asset.width,
    height: asset.height,
    aspect: asset.aspect,
    subtitles: subtitles.map((cue) => ({ ...cue })),
    cacheKey: buildCacheKeyValue(manifestVersion, asset),
    cachePath: `${asset.path}?v=${asset.sha256.slice(0, 16)}`,
  };
  return { ok: true, asset: deepFreeze(normalized) };
}

function buildCacheKeyValue(manifestVersion, asset) {
  // 매니페스트 버전+해시가 바뀌면 키가 바뀌어 옛 캐시가 재사용되지 않는다.
  return `cinema:v${manifestVersion}:${asset.assetId}:${asset.tier}:${asset.codec}`
    + `:${asset.sha256.slice(0, 16)}:${asset.bytes}`;
}

export function buildCacheKey(input) {
  const snap = snapshotPlain(input);
  if (!snap.ok || !isPlainObject(snap.value)
    || !exactKeys(snap.value, ['manifestVersion', 'asset'])) return fail('invalid-input');
  const { manifestVersion, asset } = snap.value;
  if (!SUPPORTED_MANIFEST_VERSIONS.includes(manifestVersion)) {
    return fail('unsupported-manifest-version');
  }
  const validated = validateAsset(asset, manifestVersion);
  if (!validated.ok) return fail(validated.code);
  return deepFreeze({
    ok: true,
    cacheKey: validated.asset.cacheKey,
    cachePath: validated.asset.cachePath,
    verified: false,
    applied: false,
  });
}

export function validateCinemaManifest(input) {
  try {
    const contract = verifyDependencyContracts();
    if (!contract.ok) return fail('dependency-contract-mismatch');
    const snap = snapshotPlain(input);
    if (!snap.ok || !isPlainObject(snap.value)
      || !exactKeys(snap.value, ['manifestVersion', 'assets'])) return fail('invalid-manifest');
    const manifest = snap.value;
    if (!SUPPORTED_MANIFEST_VERSIONS.includes(manifest.manifestVersion)) {
      return fail('unsupported-manifest-version');
    }
    if (!Array.isArray(manifest.assets)
      || manifest.assets.length === 0
      || manifest.assets.length > MAX_MANIFEST_ASSETS) return fail('invalid-manifest-assets');

    const assets = [];
    const seenAssetIds = new Set();
    const seenCombos = new Set();
    for (const raw of manifest.assets) {
      const validated = validateAsset(raw, manifest.manifestVersion);
      if (!validated.ok) return fail(validated.code);
      const asset = validated.asset;
      if (seenAssetIds.has(asset.assetId)) return fail('duplicate-asset-id');
      seenAssetIds.add(asset.assetId);
      const combo = `${asset.templateId}:${asset.tier}:${asset.codec}`;
      if (seenCombos.has(combo)) return fail('duplicate-asset-combo');
      seenCombos.add(combo);
      assets.push(asset);
    }
    return deepFreeze({
      ok: true,
      manifestVersion: manifest.manifestVersion,
      assets,
      assetCount: assets.length,
      evidence: 'structure-only',
      verified: false,
      applied: false,
      note: 'manifest structure only: file bytes, hash match and device playback unverified',
    });
  } catch {
    return fail('invalid-manifest');
  }
}

// 모바일 tier 선택: 데이터 절약/느린 연결/모바일은 mobile 우선,
// 그 외에는 표시 폭(뷰포트×DPR)이 tier 폭을 채울 때만 상향한다.
export function selectTierForDevice(device) {
  const snap = snapshotPlain(device);
  if (!snap.ok || !isPlainObject(snap.value)
    || !exactKeys(snap.value, ['mobile'],
      ['viewportWidth', 'devicePixelRatio', 'saveData', 'effectiveType', 'maxTier'])) {
    return fail('invalid-device');
  }
  const d = snap.value;
  if (typeof d.mobile !== 'boolean') return fail('invalid-device');
  const viewportWidth = d.viewportWidth === undefined ? 390 : d.viewportWidth;
  const dpr = d.devicePixelRatio === undefined ? 1 : d.devicePixelRatio;
  const saveData = d.saveData === undefined ? false : d.saveData;
  const effectiveType = d.effectiveType === undefined ? '4g' : d.effectiveType;
  const maxTier = d.maxTier === undefined ? 'master' : d.maxTier;
  if (!Number.isFinite(viewportWidth) || viewportWidth < 200 || viewportWidth > 10000
    || !Number.isFinite(dpr) || dpr < 0.5 || dpr > 5
    || typeof saveData !== 'boolean'
    || !['slow-2g', '2g', '3g', '4g'].includes(effectiveType)
    || !TIERS.includes(maxTier)) return fail('invalid-device');

  let tier = 'mobile';
  let reason = 'mobile-default';
  if (saveData || effectiveType === 'slow-2g' || effectiveType === '2g' || effectiveType === '3g') {
    tier = 'mobile';
    reason = saveData ? 'save-data' : 'slow-connection';
  } else if (d.mobile) {
    tier = 'mobile';
    reason = 'mobile-device';
  } else {
    const displayWidth = viewportWidth * dpr;
    if (displayWidth >= 2000) { tier = 'master'; reason = 'wide-display'; }
    else if (displayWidth >= 1300) { tier = 'standard'; reason = 'standard-display'; }
    else { tier = 'mobile'; reason = 'narrow-display'; }
  }
  if (TIERS.indexOf(tier) > TIERS.indexOf(maxTier)) {
    tier = maxTier;
    reason = 'max-tier-cap';
  }
  return deepFreeze({ ok: true, tier, reason, verified: false, applied: false });
}

// canPlayType 주입 검사: ''=미지원, 'maybe'/'probably'=지원. 그 외/throw는 미지원.
function codecSupport(canPlayType, mime) {
  try {
    const result = canPlayType(mime);
    if (result === 'probably') return 2;
    if (result === 'maybe') return 1;
    return 0;
  } catch {
    return 0;
  }
}

export function selectCinemaAsset(input) {
  try {
    const opts = snapshotTop(input,
      ['manifest', 'templateId', 'device', 'canPlayType', 'codecPreference'],
      ['manifest', 'templateId', 'device', 'canPlayType']);
    if (!opts) return fail('invalid-input');
    if (typeof opts.canPlayType !== 'function') return fail('invalid-can-play-type');
    if (typeof opts.templateId !== 'string'
      || !Object.hasOwn(APPROVED_MASTERS, opts.templateId)) return fail('unapproved-template');
    const preference = opts.codecPreference === undefined
      ? ['h264', 'vp9', 'av1'] : opts.codecPreference;
    const prefSnap = snapshotPlain(preference);
    if (!prefSnap.ok || !Array.isArray(prefSnap.value)
      || prefSnap.value.length === 0 || prefSnap.value.length > CODECS.length
      || prefSnap.value.some((c) => !CODECS.includes(c))
      || new Set(prefSnap.value).size !== prefSnap.value.length) {
      return fail('invalid-codec-preference');
    }
    const validated = validateCinemaManifest(opts.manifest);
    if (!validated.ok) return validated;
    const tierPick = selectTierForDevice(opts.device);
    if (!tierPick.ok) return tierPick;

    const candidates = validated.assets.filter((a) => a.templateId === opts.templateId);
    if (candidates.length === 0) return fail('no-asset-for-template');

    // 선택 순서: 목표 tier부터 아래로, 각 tier 안에서는 코덱 선호 순.
    // 지원 점수(probably>maybe)가 선호보다 우선하지는 않는다: 선호 순서를
    // 지키되 미지원('')만 제외한다. fallback은 남은 후보 전체를 순서대로.
    const ordered = [];
    for (let t = TIERS.indexOf(tierPick.tier); t >= 0; t -= 1) {
      for (const codec of prefSnap.value) {
        const asset = candidates.find((a) => a.tier === TIERS[t] && a.codec === codec);
        if (asset) ordered.push(asset);
      }
    }
    // 목표보다 높은 tier는 선택/fallback에 넣지 않는다(모바일 예산 보호).
    const supported = [];
    const supportByAssetId = {};
    for (const asset of ordered) {
      const score = codecSupport(opts.canPlayType, asset.mime);
      supportByAssetId[asset.assetId] = score === 2 ? 'probably' : score === 1 ? 'maybe' : '';
      if (score > 0) supported.push(asset);
    }
    if (supported.length === 0) return fail('no-supported-codec', { supportByAssetId });

    const [selected, ...fallbacks] = supported;
    return deepFreeze({
      ok: true,
      templateId: opts.templateId,
      requestedTier: tierPick.tier,
      tierReason: tierPick.reason,
      selected,
      fallbacks,
      supportByAssetId,
      manifestVersion: validated.manifestVersion,
      evidence: 'structure-only',
      verified: false,
      applied: false,
      note: 'selection only: codec support is host-reported, playback unverified',
    });
  } catch {
    return fail('invalid-input');
  }
}

// --- 선로딩 런타임 ---
// loader 계약: load({ asset, cacheKey, cachePath })가
//   Promise<{ bytes, sha256? }> 또는 { promise, abort() }를 반환한다.
// 반환 바이트가 매니페스트와 다르면 실패로 보고 fallback을 시도한다.
// 바이트/해시가 일치한다는 로더 주장도 verified로 승격하지 않는다.
const RUNTIME_OPTION_KEYS = ['manifest', 'loader', 'maxConcurrent', 'maxPreloadBytes',
  'maxQueue', 'maxCacheEntries', 'maxFallbacks'];

export function createCinemaAssetRuntime(options) {
  try {
    const opts = snapshotTop(options, RUNTIME_OPTION_KEYS, ['manifest', 'loader']);
    if (!opts) return fail('invalid-options');
    const validated = validateCinemaManifest(opts.manifest);
    if (!validated.ok) return validated;
    const loadFn = captureFn(opts.loader, 'load') || (typeof opts.loader === 'function' ? opts.loader : null);
    if (!loadFn) return fail('invalid-loader');
    const loaderOwner = typeof opts.loader === 'function' ? null : opts.loader;

    const maxConcurrent = opts.maxConcurrent === undefined ? 2 : opts.maxConcurrent;
    const maxPreloadBytes = opts.maxPreloadBytes === undefined
      ? 32 * 1024 * 1024 : opts.maxPreloadBytes;
    const maxQueue = opts.maxQueue === undefined ? 8 : opts.maxQueue;
    const maxCacheEntries = opts.maxCacheEntries === undefined ? 16 : opts.maxCacheEntries;
    const maxFallbacks = opts.maxFallbacks === undefined ? 2 : opts.maxFallbacks;
    if (!Number.isInteger(maxConcurrent) || maxConcurrent < 1 || maxConcurrent > 4
      || !Number.isSafeInteger(maxPreloadBytes) || maxPreloadBytes < 1
      || maxPreloadBytes > 256 * 1024 * 1024
      || !Number.isInteger(maxQueue) || maxQueue < 0 || maxQueue > 64
      || !Number.isInteger(maxCacheEntries) || maxCacheEntries < 1 || maxCacheEntries > 128
      || !Number.isInteger(maxFallbacks) || maxFallbacks < 0 || maxFallbacks > 8) {
      return fail('invalid-limits');
    }

    let manifestVersion = validated.manifestVersion;
    let assetsById = new Map(validated.assets.map((a) => [a.assetId, a]));
    const cache = new Map(); // cacheKey -> { assetId, bytes } (LRU 순서 유지)
    const queue = [];
    const active = new Map(); // preloadId -> job
    let seq = 0;
    let reservedBytes = 0; // 활성+대기 작업이 예약한 바이트 합

    function cachePut(asset) {
      if (cache.has(asset.cacheKey)) cache.delete(asset.cacheKey);
      cache.set(asset.cacheKey, { assetId: asset.assetId, bytes: asset.bytes });
      while (cache.size > maxCacheEntries) {
        cache.delete(cache.keys().next().value); // 가장 오래된 항목 제거
      }
    }

    function settleJob(job, result) {
      if (job.settled) return false;
      job.settled = true;
      active.delete(job.preloadId);
      const queueIndex = queue.indexOf(job);
      if (queueIndex >= 0) queue.splice(queueIndex, 1);
      reservedBytes = Math.max(0, reservedBytes - job.reservedBytes);
      job.resolve(deepFreeze({
        preloadId: job.preloadId,
        manifestVersion: job.manifestVersion,
        evidence: 'loader-claim-unverified',
        verified: false,
        applied: false,
        ...result,
      }));
      pump();
      return true;
    }

    function tryNextAsset(job) {
      if (job.aborted) {
        settleJob(job, { ok: false, status: 'aborted', code: 'aborted-by-host' });
        return;
      }
      const asset = job.chain[job.chainIndex];
      if (!asset) {
        settleJob(job, {
          ok: false, status: 'failed', code: job.lastErrorCode || 'load-failed',
          attempts: job.attempts,
        });
        return;
      }
      if (cache.has(asset.cacheKey)) {
        const hit = cache.get(asset.cacheKey);
        cache.delete(asset.cacheKey);
        cache.set(asset.cacheKey, hit); // LRU 갱신
        settleJob(job, {
          ok: true,
          status: job.chainIndex === 0 ? 'cache-hit' : 'fallback-cache-hit',
          assetId: asset.assetId,
          cacheKey: asset.cacheKey,
          cachePath: asset.cachePath,
          bytes: asset.bytes,
          attempts: job.attempts,
        });
        return;
      }
      job.currentAsset = asset;
      job.attempts += 1;
      let returned;
      try {
        returned = loadFn.call(loaderOwner, deepFreeze({
          asset,
          cacheKey: asset.cacheKey,
          cachePath: asset.cachePath,
          preloadId: job.preloadId,
        }));
      } catch {
        job.lastErrorCode = 'loader-threw';
        job.chainIndex += 1;
        tryNextAsset(job);
        return;
      }
      // { promise, abort } 형태와 Promise 형태를 모두 받는다. getter throw는 실패.
      let promise = null;
      let abortFn = null;
      try {
        if (returned !== null && (typeof returned === 'object' || typeof returned === 'function')) {
          if (typeof returned.then === 'function') {
            promise = returned;
          } else if (returned.promise && typeof returned.promise.then === 'function') {
            promise = returned.promise;
            abortFn = typeof returned.abort === 'function' ? returned.abort : null;
          }
        }
      } catch {
        promise = null;
      }
      if (!promise) {
        job.lastErrorCode = 'loader-invalid-return';
        job.chainIndex += 1;
        tryNextAsset(job);
        return;
      }
      job.abortCurrent = abortFn;
      const attemptToken = job.attempts;
      try {
        promise.then(
        (claim) => {
          // abort/settle 뒤 늦은 완료, 이전 시도 완료는 차단한다.
          if (job.settled || job.aborted || job.attempts !== attemptToken) return;
          const claimSnap = snapshotPlain(claim);
          if (!claimSnap.ok || !isPlainObject(claimSnap.value)
            || !exactKeys(claimSnap.value, ['bytes'], ['sha256'])) {
            job.lastErrorCode = 'loader-claim-invalid';
            job.chainIndex += 1;
            tryNextAsset(job);
            return;
          }
          if (claimSnap.value.bytes !== asset.bytes) {
            job.lastErrorCode = 'loader-bytes-mismatch';
            job.chainIndex += 1;
            tryNextAsset(job);
            return;
          }
          let claimedShaMatches = null;
          if (claimSnap.value.sha256 !== undefined) {
            if (typeof claimSnap.value.sha256 !== 'string'
              || !SHA256_PATTERN.test(claimSnap.value.sha256)) {
              job.lastErrorCode = 'loader-sha256-invalid';
              job.chainIndex += 1;
              tryNextAsset(job);
              return;
            }
            claimedShaMatches = claimSnap.value.sha256 === asset.sha256;
            if (!claimedShaMatches) {
              job.lastErrorCode = 'loader-sha256-mismatch';
              job.chainIndex += 1;
              tryNextAsset(job);
              return;
            }
          }
          // 매니페스트가 교체된 뒤 끝난 옛 작업은 새 캐시를 오염시키지 않는다.
          if (job.manifestVersion === manifestVersion
            && assetsById.get(asset.assetId)?.cacheKey === asset.cacheKey) cachePut(asset);
          settleJob(job, {
            ok: true,
            status: job.chainIndex === 0 ? 'loaded' : 'fallback-loaded',
            assetId: asset.assetId,
            cacheKey: asset.cacheKey,
            cachePath: asset.cachePath,
            bytes: asset.bytes,
            claimedSha256Matches: claimedShaMatches,
            attempts: job.attempts,
          });
        },
        () => {
          if (job.settled || job.aborted || job.attempts !== attemptToken) return;
          job.lastErrorCode = 'loader-rejected';
          job.chainIndex += 1;
          tryNextAsset(job);
        },
        );
      } catch {
        if (!job.settled && !job.aborted) {
          job.lastErrorCode = 'loader-then-threw';
          job.chainIndex += 1;
          tryNextAsset(job);
        }
      }
    }

    function pump() {
      while (active.size < maxConcurrent && queue.length > 0) {
        const job = queue.shift();
        if (job.settled || job.aborted) continue;
        active.set(job.preloadId, job);
        tryNextAsset(job);
      }
    }

    // selection(selectCinemaAsset 결과) 또는 { assetId, fallbackAssetIds }를 받는다.
    function preload(input) {
      try {
        const optsIn = snapshotTop(input,
          ['selection', 'assetId', 'fallbackAssetIds', 'priority'], []);
        if (!optsIn) return fail('invalid-preload');
        let chainIds = null;
        if (optsIn.selection !== undefined) {
          const sel = snapshotTop(optsIn.selection,
            ['ok', 'selected', 'fallbacks', 'templateId', 'requestedTier',
              'tierReason', 'supportByAssetId', 'manifestVersion',
              'evidence', 'verified', 'applied', 'note'],
            ['ok', 'selected', 'fallbacks']);
          if (!sel || sel.ok !== true) return fail('invalid-selection');
          if (sel.manifestVersion !== undefined && sel.manifestVersion !== manifestVersion) {
            return fail('manifest-version-mismatch');
          }
          // selected는 정규화 자산 전체라 assetId만 descriptor로 읽는다.
          let selectedId = null;
          try {
            const desc = Object.getOwnPropertyDescriptor(sel.selected, 'assetId');
            if (desc && 'value' in desc && typeof desc.value === 'string') selectedId = desc.value;
          } catch { selectedId = null; }
          if (!selectedId) return fail('invalid-selection');
          chainIds = [selectedId];
          const fallbacksSnap = snapshotPlain(
            Array.isArray(sel.fallbacks)
              ? sel.fallbacks.map((f) => {
                try {
                  const d = Object.getOwnPropertyDescriptor(f, 'assetId');
                  return d && 'value' in d ? d.value : null;
                } catch { return null; }
              })
              : null,
          );
          if (!fallbacksSnap.ok || !Array.isArray(fallbacksSnap.value)
            || fallbacksSnap.value.some((id) => typeof id !== 'string')) {
            return fail('invalid-selection');
          }
          chainIds.push(...fallbacksSnap.value);
        } else if (typeof optsIn.assetId === 'string') {
          chainIds = [optsIn.assetId];
          if (optsIn.fallbackAssetIds !== undefined) {
            const fb = snapshotPlain(optsIn.fallbackAssetIds);
            if (!fb.ok || !Array.isArray(fb.value)
              || fb.value.some((id) => typeof id !== 'string')) return fail('invalid-preload');
            chainIds.push(...fb.value);
          }
        } else {
          return fail('invalid-preload');
        }
        const priority = optsIn.priority === undefined ? 'normal' : optsIn.priority;
        if (priority !== 'normal' && priority !== 'high') return fail('invalid-priority');

        // 체인은 현재 매니페스트 자산으로 다시 해석한다(위조 selection 차단).
        const chain = [];
        for (const id of chainIds.slice(0, 1 + maxFallbacks)) {
          const asset = assetsById.get(id);
          if (!asset) return fail('unknown-asset-id');
          if (!chain.some((a) => a.assetId === id)) chain.push(asset);
        }
        if (chain.length === 0) return fail('invalid-preload');

        const reserved = Math.max(...chain.map((a) => a.bytes));
        if (reservedBytes + reserved > maxPreloadBytes) {
          return fail('preload-byte-budget-exceeded', {
            reservedBytes, maxPreloadBytes, requestedBytes: reserved,
          });
        }
        if (active.size >= maxConcurrent && queue.length >= maxQueue) {
          return fail('preload-queue-full', { maxQueue });
        }

        seq += 1;
        const preloadId = `preload-${seq}`;
        const job = {
          preloadId,
          manifestVersion,
          chain,
          chainIndex: 0,
          attempts: 0,
          reservedBytes: reserved,
          aborted: false,
          settled: false,
          abortCurrent: null,
          currentAsset: null,
          lastErrorCode: null,
          resolve: null,
        };
        const promise = new Promise((resolve) => { job.resolve = resolve; });
        reservedBytes += reserved;
        if (priority === 'high') queue.unshift(job);
        else queue.push(job);
        pump();
        return deepFreeze({
          ok: true,
          preloadId,
          promise,
          abort: () => abort(preloadId),
          verified: false,
          applied: false,
        });
      } catch {
        return fail('invalid-preload');
      }
    }

    function abort(preloadId) {
      try {
        if (typeof preloadId !== 'string') return fail('invalid-preload-id');
        const job = active.get(preloadId) || queue.find((j) => j.preloadId === preloadId);
        if (!job || job.settled) return fail('not-active');
        job.aborted = true;
        if (job.abortCurrent) {
          try {
            const aborted = job.abortCurrent();
            if (aborted && typeof aborted.then === 'function') aborted.then(() => {}, () => {});
          } catch { /* abort 실패해도 settle은 진행 */ }
          job.abortCurrent = null;
        }
        settleJob(job, { ok: false, status: 'aborted', code: 'aborted-by-host', attempts: job.attempts });
        return deepFreeze({ ok: true, preloadId, verified: false, applied: false });
      } catch {
        return fail('abort-failed');
      }
    }

    // 매니페스트 교체: 버전이 바뀌면 캐시를 비워 옛 키 재사용을 막는다.
    // 진행 중 작업은 기존 체인으로 끝나되, 결과 manifestVersion은 시작 시점 값이다.
    function setManifest(nextManifest) {
      try {
        const next = validateCinemaManifest(nextManifest);
        if (!next.ok) return next;
        const versionChanged = next.manifestVersion !== manifestVersion;
        manifestVersion = next.manifestVersion;
        assetsById = new Map(next.assets.map((a) => [a.assetId, a]));
        if (versionChanged) cache.clear();
        return deepFreeze({
          ok: true,
          manifestVersion,
          assetCount: next.assetCount,
          cacheCleared: versionChanged,
          verified: false,
          applied: false,
        });
      } catch {
        return fail('invalid-manifest');
      }
    }

    function getSnapshot() {
      return deepFreeze({
        ok: true,
        manifestVersion,
        assetCount: assetsById.size,
        activeCount: active.size,
        queuedCount: queue.length,
        cacheEntries: cache.size,
        cacheKeys: [...cache.keys()],
        reservedBytes,
        limits: { maxConcurrent, maxPreloadBytes, maxQueue, maxCacheEntries, maxFallbacks },
        verified: false,
        applied: false,
      });
    }

    const runtime = deepFreeze({
      moduleId: MODULE_ID,
      version: MODULE_VERSION,
      preload,
      abort,
      setManifest,
      getSnapshot,
    });
    return deepFreeze({ ok: true, runtime, verified: false, applied: false });
  } catch {
    return fail('invalid-options');
  }
}
