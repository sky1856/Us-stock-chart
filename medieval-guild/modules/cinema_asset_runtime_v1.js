// cinema_asset_runtime_v1.js — 다크뮤즈 시네마 자산 런타임 v1.1.0
//
// 목적: 승인된 컷신 마스터 자산의 매니페스트 검증, 모바일 tier 선택,
// 코덱 지원 검사, 제한된 선로딩(abort/fallback/캐시)을 담당한다.
// 파일 바이트를 직접 읽거나 네트워크를 직접 쓰지 않는다: 로더와
// canPlayType은 주입받는다. DOM 전역·난수·벽시계를 쓰지 않는다.
//
// 승인 마스터와 템플릿 유효길이는 다른 값이다(혼동 금지):
// - father_flashback 승인 마스터 20.02초 / 템플릿 유효길이 22초
//   (템플릿 본편 20초 + hold 0.5초 + fade 1.5초, #759 v4.7.0 exact)
// - goddess_descent 승인 마스터 13.5초 / 템플릿 유효길이 16초
//   (템플릿 본편 12초 + hold 1초 + fade 3초)
// 매니페스트 durationSec는 승인 마스터 길이에 맞아야 하며, 템플릿
// 유효길이를 주장하면 'template-duration-not-master'로 거부한다.
// #759 validateDeliveryReceipt의 duration 검사는 템플릿 유효길이 기준이라
// 승인 마스터 검증에 그대로 쓰지 않는다. tier 치수/파일명은
// planEncodeLadder 정본 표와 대조한다.
//
// 증빙 규칙: 구조 검증·로더 주장(바이트/해시 일치 주장 포함)은 권위 있는
// 증빙이 아니다(#759 validateAssetManifest structureValidIsNotVerification,
// 권위 검증은 이 런타임 #776 몫). 모든 결과는 verified:false /
// applied:false / releaseReady:false이며, 실제 파일 해시 대조·기기 재생·
// 본편 배선은 호스트/검수 증거가 별도로 필요하다.
// fallback은 같은 template/master identity/duration/aspect, primary 이하
// 허용 tier, codec 지원 확인을 통과한 자산만 허용한다. 같은 자산 동시
// 요청은 inflight coalesce+참조계수 취소 격리, bytes만 주장은
// loaded-unverified(캐시 금지), loader 무응답 타임아웃과 dispose를 둔다.
// 캐시 키는 #759 planCachePolicy 접두/exactCacheKey(asset/codec/tier/hash
// 전부 있을 때)를 정본으로 공유한다.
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
  planCachePolicy,
  planFallback,
  planPreload,
  validateAssetManifest,
  lookupCanonicalMasterAsset,
  isStrictPositiveDurationSec,
} from './dark_muse_video_engine_v1.js';
import {
  BLOCK_META as FSM_META,
  SUBTITLE_FONT_CONTRACT,
} from './cutscene_playback_fsm_v1.js';

export const MODULE_ID = 'cinema_asset_runtime_v1';
export const MODULE_VERSION = '1.1.0';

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
  deps: ['cutscene_playback_fsm_v1@1.1.0', 'dark_muse_video_engine_v1@4.7.0'],
  verification: { module: 'module-qa-only', integration: 'not-verified', device: 'not-verified' },
});

export const EXPECTED_DEPENDENCIES = deepFreeze({
  cutscene_playback_fsm_v1: { id: 'cutscene_playback_fsm_v1', version: '1.1.0' },
  dark_muse_video_engine_v1: { id: 'dark_muse_video_engine_v1', version: '4.7.0' },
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
      && typeof planEncodeLadder === 'function'
      && typeof planCachePolicy === 'function'
      && typeof planFallback === 'function'
      && typeof planPreload === 'function'
      && typeof validateAssetManifest === 'function');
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
      // #759 v4.6 plan과 한 계약으로 연결: 캐시 키 접두/폴백/프리로드 정본 대조.
      const cachePolicy = planCachePolicy({ templateId });
      check(`cache-policy-${templateId}`, cachePolicy.ok === true
        && cachePolicy.cacheKey === `dark-muse-video-4.7.0-${templateId}`
        && cachePolicy.strategy === 'cache-first-versioned'
        && cachePolicy.evictOnVersionChange === true
        // exactCacheKey는 asset/codec/tier/hash가 전부 있을 때만 나온다:
        // template만 준 호출에서 exact를 주장하면 계약 위반이다.
        && (cachePolicy.exactCacheKey === undefined || cachePolicy.exactCacheKey === null));
      const fallbackPlan = planFallback({ templateId, errorKind: 'decode' });
      check(`fallback-plan-${templateId}`, fallbackPlan.ok === true
        && fallbackPlan.marksSeen === false
        && Array.isArray(fallbackPlan.show) && fallbackPlan.show.includes('poster'));
      const preloadPlan = planPreload({ templateId, network: '4g' });
      check(`preload-plan-${templateId}`, preloadPlan.ok === true
        && preloadPlan.preload === 'metadata-only' && preloadPlan.tier === 'mobile');
    }
    // #759 validateAssetManifest 구조 통과는 검증이 아니다. 권위 검증은
    // 이 런타임(#776) 몫이며, 그래도 실제 파일 확인 전 releaseReady 금지.
    const structure = validateAssetManifest({
      templateId: 'father_flashback',
      fileName: 'muse-father-flashback-mobile-21x9.mp4',
      checksum: 'a'.repeat(64),
      sizeBytes: 5000000,
      width: 1280,
      height: 548,
      durationSec: 22,
    });
    check('asset-manifest-structure-not-verification', structure.ok === true
      && structure.verified === false && structure.applied === false
      && (structure.structureValidIsNotVerification === undefined
        || structure.structureValidIsNotVerification === true)
      && (structure.authoritativeVerifier === undefined
        || String(structure.authoritativeVerifier).includes('776')
        || String(structure.authoritativeVerifier).includes('cinema_asset')));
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
  // canonical exact tuple: assetId는 `${templateId}_${tier}_${codec}`와
  // 정확히 같아야 한다. father_flashback_fake 같은 prefix 가짜 자산 거부.
  const canonical = lookupCanonicalMasterAsset({
    templateId: asset.templateId, tier: asset.tier,
    codec: asset.codec, container: asset.container,
  });
  if (!canonical.ok) return { ok: false, code: 'non-canonical-codec-container' };
  if (asset.assetId !== canonical.assetId) {
    return { ok: false, code: 'non-canonical-asset-id' };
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

  // strict: 'bad' 문자열은 NaN 비교 우회로 tolerance 검사를 통과하므로 거부.
  if (!isStrictPositiveDurationSec(asset.durationSec)) {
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
    masterIdentity: `${asset.templateId}:${master.masterDurationSec}:${master.aspect}`,
    planCacheKey: planCacheKeyValue(asset.templateId),
    planExactCacheKey: planExactCacheKeyValue(asset),
    cachePolicy: cachePolicyValue(asset.templateId),
    cacheKey: buildCacheKeyValue(manifestVersion, asset),
    cachePath: `${asset.path}?v=${asset.sha256.slice(0, 16)}`,
  };
  return { ok: true, asset: deepFreeze(normalized) };
}

function planCacheKeyValue(templateId) {
  const policy = planCachePolicy({ templateId });
  return policy.ok ? policy.cacheKey : null;
}
function cachePolicyValue(templateId) {
  const policy = planCachePolicy({ templateId });
  if (!policy.ok) return null;
  return {
    strategy: policy.strategy,
    maxAgeDays: policy.maxAgeDays,
    evictOnVersionChange: policy.evictOnVersionChange,
    videoEngineVersion: VIDEO_MODULE_VERSION,
  };
}
// #759 보완 계약: planCachePolicy exactCacheKey는 asset/codec/tier/hash가
// 전부 있을 때만 제공된다. 제공되면 그 값을 정본 exact 키로 쓰고, 없으면
// (구본) plan 접두 뒤에 같은 요소들을 붙인 키를 쓴다. 어느 쪽이든 키는
// asset/codec/tier/hash를 모두 포함한다.
function planExactCacheKeyValue(asset) {
  const variants = [
    { templateId: asset.templateId, assetId: asset.assetId, codec: asset.codec, tier: asset.tier, sha256: asset.sha256 },
    { templateId: asset.templateId, assetId: asset.assetId, codec: asset.codec, tier: asset.tier, hash: asset.sha256 },
    { templateId: asset.templateId, asset: asset.assetId, codec: asset.codec, tier: asset.tier, sha256: asset.sha256 },
    { templateId: asset.templateId, assetId: asset.assetId, codec: asset.codec, tier: asset.tier, checksum: asset.sha256 },
  ];
  for (const input of variants) {
    try {
      const policy = planCachePolicy(input);
      if (policy && policy.ok === true && typeof policy.exactCacheKey === 'string'
        && policy.exactCacheKey.length > 0) return policy.exactCacheKey;
    } catch { /* 다음 형태 시도 */ }
  }
  return null;
}
function buildCacheKeyValue(manifestVersion, asset) {
  const exact = planExactCacheKeyValue(asset);
  if (exact !== null) return `${exact}:v${manifestVersion}:${asset.bytes}`;
  return `${planCacheKeyValue(asset.templateId)}:v${manifestVersion}:${asset.assetId}`
    + `:${asset.tier}:${asset.codec}:${asset.sha256.slice(0, 16)}:${asset.bytes}`;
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
    planCacheKey: validated.asset.planCacheKey,
    planExactCacheKey: validated.asset.planExactCacheKey,
    cachePolicy: validated.asset.cachePolicy,
    videoEngineVersion: VIDEO_MODULE_VERSION,
    releaseReady: false,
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
      releaseReady: false,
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

// fallback 자격: 같은 template/master identity/duration/aspect, 허용 tier
// (primary tier 이하 + allowedTiers), codec 지원 확인이 모두 필요하다.
// 다른 템플릿 자산(예: father 실패 -> goddess)은 절대 fallback이 아니다.
function fallbackRejectionCode(primary, candidate, options = {}) {
  if (!primary || !candidate || candidate.assetId === primary.assetId) {
    return 'fallback-same-asset';
  }
  if (candidate.templateId !== primary.templateId) return 'fallback-template-mismatch';
  if (candidate.masterIdentity !== primary.masterIdentity
    || candidate.masterDurationSec !== primary.masterDurationSec
    || candidate.aspect !== primary.aspect
    || !isStrictPositiveDurationSec(candidate.durationSec)
    || !isStrictPositiveDurationSec(primary.durationSec)
    || Math.abs(candidate.durationSec - primary.durationSec) > MASTER_DURATION_TOLERANCE_SEC) {
    return 'fallback-master-mismatch';
  }
  if (TIERS.indexOf(candidate.tier) > TIERS.indexOf(primary.tier)
    || (options.allowedTiers && !options.allowedTiers.includes(candidate.tier))) {
    return 'fallback-tier-not-allowed';
  }
  if (typeof options.canPlayType === 'function') {
    if (codecSupport(options.canPlayType, candidate.mime) === 0) {
      return 'fallback-codec-unsupported';
    }
  } else if (options.requireCodecSupport) {
    return 'fallback-codec-unverified';
  }
  const plan = planFallback({ templateId: primary.templateId, errorKind: 'decode' });
  if (!plan.ok || plan.marksSeen !== false) return 'dependency-contract-mismatch';
  return null;
}

export function validateCinemaFallback(input) {
  try {
    const opts = snapshotTop(input,
      ['manifest', 'primaryAssetId', 'fallbackAssetId', 'canPlayType', 'allowedTiers'],
      ['manifest', 'primaryAssetId', 'fallbackAssetId']);
    if (!opts) return fail('invalid-input');
    if (opts.canPlayType !== undefined && typeof opts.canPlayType !== 'function') {
      return fail('invalid-can-play-type');
    }
    let allowedTiers = null;
    if (opts.allowedTiers !== undefined) {
      const snap = snapshotPlain(opts.allowedTiers);
      if (!snap.ok || !Array.isArray(snap.value) || snap.value.length === 0
        || snap.value.some((t) => !TIERS.includes(t))
        || new Set(snap.value).size !== snap.value.length) return fail('invalid-allowed-tiers');
      allowedTiers = snap.value;
    }
    const validated = validateCinemaManifest(opts.manifest);
    if (!validated.ok) return validated;
    const primary = validated.assets.find((a) => a.assetId === opts.primaryAssetId);
    const candidate = validated.assets.find((a) => a.assetId === opts.fallbackAssetId);
    if (!primary || !candidate) return fail('unknown-asset-id');
    const code = fallbackRejectionCode(primary, candidate, {
      canPlayType: opts.canPlayType,
      allowedTiers,
      requireCodecSupport: true,
    });
    if (code) return fail(code, { primaryAssetId: primary.assetId, fallbackAssetId: candidate.assetId });
    return deepFreeze({
      ok: true,
      primaryAssetId: primary.assetId,
      fallbackAssetId: candidate.assetId,
      templateId: primary.templateId,
      masterIdentity: primary.masterIdentity,
      fallbackPlan: planFallback({ templateId: primary.templateId, errorKind: 'decode' }),
      releaseReady: false,
      verified: false,
      applied: false,
    });
  } catch {
    return fail('invalid-input');
  }
}

function preloadPlanFor(templateId, network) {
  const plan = planPreload({ templateId, network });
  return plan.ok ? plan : null;
}
function fallbackPlanFor(templateId, errorKind = 'decode') {
  const plan = planFallback({ templateId, errorKind });
  return plan.ok ? plan : null;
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

    const [selected, ...rawFallbacks] = supported;
    // 선택 단계에서도 fallback 자격을 다시 검증한다(같은 master/tier/codec).
    const fallbacks = rawFallbacks.filter((candidate) => fallbackRejectionCode(
      selected, candidate, { canPlayType: opts.canPlayType, requireCodecSupport: true },
    ) === null);
    const deviceSnap = snapshotPlain(opts.device);
    const device = deviceSnap.ok && isPlainObject(deviceSnap.value) ? deviceSnap.value : {};
    const network = device.saveData || ['slow-2g', '2g', '3g'].includes(device.effectiveType)
      ? '3g' : device.effectiveType === '4g' ? '4g' : 'wifi';
    return deepFreeze({
      ok: true,
      templateId: opts.templateId,
      requestedTier: tierPick.tier,
      tierReason: tierPick.reason,
      selected,
      fallbacks,
      supportByAssetId,
      manifestVersion: validated.manifestVersion,
      fallbackPlan: fallbackPlanFor(opts.templateId),
      preloadPlan: preloadPlanFor(opts.templateId, network),
      evidence: 'structure-only',
      releaseReady: false,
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
// - fallback은 같은 template/master identity/duration/aspect, primary 이하
//   허용 tier, canPlayType codec 지원 확인을 모두 통과한 자산만 허용한다.
// - 같은 자산 동시 요청은 inflight 하나로 coalesce하고 참조계수로 취소
//   격리한다(한 요청 abort가 다른 요청의 로드를 죽이지 않는다).
// - {bytes}만 주장하면 loaded-unverified이며 캐시에 넣지 않는다.
//   bytes+sha256 주장이 맞아도 loader claim일 뿐 실제 파일 검증이 아니므로
//   hashVerified/releaseReady는 항상 false다.
// - loader 무응답은 loadTimeoutMs(주입 timers 또는 호스트 타이머)로 닫고,
//   dispose는 활성/대기 작업을 전부 abort한다.
const RUNTIME_OPTION_KEYS = ['manifest', 'loader', 'maxConcurrent', 'maxPreloadBytes',
  'maxQueue', 'maxCacheEntries', 'maxFallbacks', 'canPlayType', 'allowedTiers',
  'timers', 'loadTimeoutMs', 'network'];

export function createCinemaAssetRuntime(options) {
  try {
    const opts = snapshotTop(options, RUNTIME_OPTION_KEYS, ['manifest', 'loader']);
    if (!opts) return fail('invalid-options');
    const validated = validateCinemaManifest(opts.manifest);
    if (!validated.ok) return validated;
    const loadFn = captureFn(opts.loader, 'load') || (typeof opts.loader === 'function' ? opts.loader : null);
    if (!loadFn) return fail('invalid-loader');
    const loaderOwner = typeof opts.loader === 'function' ? null : opts.loader;
    const canPlayType = opts.canPlayType === undefined ? null : opts.canPlayType;
    if (canPlayType !== null && typeof canPlayType !== 'function') {
      return fail('invalid-can-play-type');
    }
    let allowedTiers = null;
    if (opts.allowedTiers !== undefined) {
      const snap = snapshotPlain(opts.allowedTiers);
      if (!snap.ok || !Array.isArray(snap.value) || snap.value.length === 0
        || snap.value.some((t) => !TIERS.includes(t))
        || new Set(snap.value).size !== snap.value.length) return fail('invalid-allowed-tiers');
      allowedTiers = snap.value;
    }
    const network = opts.network === undefined ? 'wifi' : opts.network;
    if (!['wifi', '4g', '3g', 'offline'].includes(network)) return fail('invalid-network');

    let timerSet = null;
    let timerClear = null;
    let timerOwner = null;
    if (opts.timers !== undefined) {
      timerSet = captureFn(opts.timers, 'setTimeout');
      timerClear = captureFn(opts.timers, 'clearTimeout');
      timerOwner = opts.timers;
      if (!timerSet || !timerClear) return fail('invalid-timers');
    } else if (typeof globalThis.setTimeout === 'function'
      && typeof globalThis.clearTimeout === 'function') {
      timerSet = globalThis.setTimeout;
      timerClear = globalThis.clearTimeout;
      timerOwner = globalThis;
    }
    const loadTimeoutMs = opts.loadTimeoutMs === undefined ? 15000 : opts.loadTimeoutMs;
    if (!Number.isInteger(loadTimeoutMs) || loadTimeoutMs < 100 || loadTimeoutMs > 120000
      || !timerSet || !timerClear) return fail('invalid-load-timeout');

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

    let disposed = false;
    let manifestVersion = validated.manifestVersion;
    let manifestGeneration = 1;
    let assetsById = new Map(validated.assets.map((a) => [a.assetId, a]));
    const cache = new Map(); // cacheKey -> { assetId, bytes, verification } (LRU)
    const queue = [];
    const active = new Map(); // preloadId -> job
    const inflight = new Map(); // generation:cacheKey -> shared load entry
    const runtimeCleanupErrors = [];
    let seq = 0;
    let reservedBytes = 0;
    let loaderCallCount = 0;
    let coalescedCount = 0;

    function recordCleanup(job, error) {
      if (!runtimeCleanupErrors.includes(error)) runtimeCleanupErrors.push(error);
      if (job && !job.cleanupErrors.includes(error)) job.cleanupErrors.push(error);
    }

    function cachePut(asset) {
      if (cache.has(asset.cacheKey)) cache.delete(asset.cacheKey);
      cache.set(asset.cacheKey, {
        assetId: asset.assetId,
        bytes: asset.bytes,
        verification: 'loader-claimed-sha256',
      });
      while (cache.size > maxCacheEntries) {
        cache.delete(cache.keys().next().value);
      }
    }

    function errorKindFor(code) {
      if (code === 'loader-timeout' || code === 'loader-rejected'
        || code === 'loader-threw' || code === 'loader-timer-failed') return 'network';
      return 'decode';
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
        manifestGeneration: job.manifestGeneration,
        staleManifest: job.manifestGeneration !== manifestGeneration,
        evidence: 'loader-claim-unverified',
        hashVerified: false,
        releaseReady: false,
        fallbackPlan: fallbackPlanFor(job.chain[0].templateId,
          errorKindFor(job.lastErrorCode || 'decode')),
        preloadPlan: preloadPlanFor(job.chain[0].templateId, network),
        cleanupErrors: [...job.cleanupErrors],
        cleanupOk: job.cleanupErrors.length === 0,
        verified: false,
        applied: false,
        ...result,
      }));
      pump();
      return true;
    }

    function clearEntryTimer(entry, job) {
      if (entry.timerId === null) return;
      const id = entry.timerId;
      entry.timerId = null;
      try {
        timerClear.call(timerOwner, id);
      } catch {
        recordCleanup(job, `loader-timer-clear-failed:${entry.asset.assetId}`);
      }
    }

    function callEntryAbort(entry, job) {
      if (!entry.abortFn) return;
      const abortFn = entry.abortFn;
      entry.abortFn = null;
      try {
        const returned = abortFn();
        if (returned && typeof returned.then === 'function') {
          returned.then(() => {}, () => {
            recordCleanup(job, `loader-abort-failed:${entry.asset.assetId}`);
          });
        } else if (returned === false) {
          recordCleanup(job, `loader-abort-refused:${entry.asset.assetId}`);
        }
      } catch {
        recordCleanup(job, `loader-abort-failed:${entry.asset.assetId}`);
      }
    }

    // 공유 로드 종료: 대기자 전원에게 같은 결과를 전달한다. 성공이어도
    // 해시 주장이 없으면 캐시에 넣지 않고 loaded-unverified로 구분한다.
    function finishEntry(entry, outcome) {
      if (entry.settled) return false;
      entry.settled = true;
      if (inflight.get(entry.key) === entry) inflight.delete(entry.key);
      clearEntryTimer(entry, null);
      const waiters = [...entry.waiters];
      entry.waiters.clear();
      let cached = false;
      if (outcome.ok && outcome.claimedSha256Matches === true
        && entry.manifestGeneration === manifestGeneration
        && assetsById.get(entry.asset.assetId)?.cacheKey === entry.asset.cacheKey) {
        cachePut(entry.asset);
        cached = true;
      }
      for (const job of waiters) {
        if (job.waitingEntry === entry) job.waitingEntry = null;
        if (job.settled || job.aborted) continue;
        if (outcome.ok) {
          const unverified = outcome.claimedSha256Matches !== true;
          settleJob(job, {
            ok: true,
            status: job.chainIndex === 0
              ? (unverified ? 'loaded-unverified' : 'loaded')
              : (unverified ? 'fallback-loaded-unverified' : 'fallback-loaded'),
            assetId: entry.asset.assetId,
            templateId: entry.asset.templateId,
            cacheKey: entry.asset.cacheKey,
            cachePath: entry.asset.cachePath,
            planCacheKey: entry.asset.planCacheKey,
            bytes: entry.asset.bytes,
            claimedSha256Matches: outcome.claimedSha256Matches,
            verification: unverified ? 'bytes-only-unverified' : 'loader-claimed-sha256',
            cached,
            coalesced: job.coalesced,
            attempts: job.attempts,
          });
        } else {
          job.lastErrorCode = outcome.code;
          job.chainIndex += 1;
          tryNextAsset(job);
        }
      }
      return true;
    }

    function startEntryLoad(entry) {
      // 타임아웃을 먼저 걸어 loader 무응답/동기 재진입에도 상한이 있게 한다.
      try {
        entry.timerId = timerSet.call(timerOwner, () => {
          entry.timerId = null;
          if (entry.settled) return;
          const abortFn = entry.abortFn;
          finishEntry(entry, { ok: false, code: 'loader-timeout' });
          if (abortFn) {
            entry.abortFn = abortFn;
            callEntryAbort(entry, null);
          }
        }, loadTimeoutMs);
      } catch {
        finishEntry(entry, { ok: false, code: 'loader-timer-failed' });
        return;
      }
      if (entry.settled) { // 타이머 콜백 동기 실행 등
        clearEntryTimer(entry, null);
        return;
      }
      loaderCallCount += 1;
      let returned;
      try {
        returned = loadFn.call(loaderOwner, deepFreeze({
          asset: entry.asset,
          cacheKey: entry.asset.cacheKey,
          cachePath: entry.asset.cachePath,
          preloadId: entry.firstPreloadId,
        }));
      } catch {
        finishEntry(entry, { ok: false, code: 'loader-threw' });
        return;
      }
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
      if (entry.settled) {
        // loader 안에서 abort/dispose/timeout이 먼저 끝난 경우: 늦게 받은
        // abort 핸들을 호출하고 늦은 완료는 캐시에 닿지 않게 막는다.
        if (promise) {
          try { promise.then(() => {}, () => {}); } catch { /* 무시 */ }
        }
        if (abortFn) {
          entry.abortFn = abortFn;
          callEntryAbort(entry, null);
        }
        clearEntryTimer(entry, null);
        return;
      }
      if (!promise) {
        finishEntry(entry, { ok: false, code: 'loader-invalid-return' });
        return;
      }
      entry.abortFn = abortFn;
      try {
        promise.then(
          (claim) => {
            if (entry.settled) return; // abort/timeout/dispose 뒤 늦은 완료 차단
            const claimSnap = snapshotPlain(claim);
            if (!claimSnap.ok || !isPlainObject(claimSnap.value)
              || !exactKeys(claimSnap.value, ['bytes'], ['sha256'])) {
              finishEntry(entry, { ok: false, code: 'loader-claim-invalid' });
              return;
            }
            if (claimSnap.value.bytes !== entry.asset.bytes) {
              finishEntry(entry, { ok: false, code: 'loader-bytes-mismatch' });
              return;
            }
            let claimedShaMatches = null;
            if (claimSnap.value.sha256 !== undefined) {
              if (typeof claimSnap.value.sha256 !== 'string'
                || !SHA256_PATTERN.test(claimSnap.value.sha256)) {
                finishEntry(entry, { ok: false, code: 'loader-sha256-invalid' });
                return;
              }
              claimedShaMatches = claimSnap.value.sha256 === entry.asset.sha256;
              if (!claimedShaMatches) {
                finishEntry(entry, { ok: false, code: 'loader-sha256-mismatch' });
                return;
              }
            }
            finishEntry(entry, { ok: true, claimedSha256Matches: claimedShaMatches });
          },
          () => {
            if (entry.settled) return;
            finishEntry(entry, { ok: false, code: 'loader-rejected' });
          },
        );
      } catch {
        finishEntry(entry, { ok: false, code: 'loader-then-threw' });
      }
    }

    function tryNextAsset(job) {
      if (job.settled) return;
      if (job.aborted || disposed) {
        settleJob(job, {
          ok: false, status: 'aborted',
          code: disposed ? 'runtime-disposed' : 'aborted-by-host',
          attempts: job.attempts,
        });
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
      job.currentAsset = asset;
      // codec 미지원 자산은 loader를 부르지 않고 다음 fallback으로 간다.
      if (canPlayType && codecSupport(canPlayType, asset.mime) === 0) {
        job.attempts += 1;
        job.lastErrorCode = job.chainIndex === 0
          ? 'primary-codec-unsupported' : 'fallback-codec-unsupported';
        job.chainIndex += 1;
        tryNextAsset(job);
        return;
      }
      if (cache.has(asset.cacheKey)
        && job.manifestGeneration === manifestGeneration) {
        const hit = cache.get(asset.cacheKey);
        cache.delete(asset.cacheKey);
        cache.set(asset.cacheKey, hit); // LRU 갱신
        settleJob(job, {
          ok: true,
          status: job.chainIndex === 0 ? 'cache-hit' : 'fallback-cache-hit',
          assetId: asset.assetId,
          templateId: asset.templateId,
          cacheKey: asset.cacheKey,
          cachePath: asset.cachePath,
          planCacheKey: asset.planCacheKey,
          bytes: asset.bytes,
          claimedSha256Matches: true,
          verification: hit.verification,
          cached: true,
          coalesced: job.coalesced,
          attempts: job.attempts,
        });
        return;
      }
      job.attempts += 1;
      const key = `${job.manifestGeneration}:${asset.cacheKey}`;
      const existing = inflight.get(key);
      if (existing && !existing.settled
        && existing.asset.masterIdentity === asset.masterIdentity
        && existing.asset.sha256 === asset.sha256
        && existing.asset.bytes === asset.bytes) {
        existing.waiters.add(job);
        job.waitingEntry = existing;
        job.coalesced = true;
        coalescedCount += 1;
        return;
      }
      const entry = {
        key,
        asset,
        manifestGeneration: job.manifestGeneration,
        firstPreloadId: job.preloadId,
        waiters: new Set([job]),
        abortFn: null,
        timerId: null,
        settled: false,
      };
      job.waitingEntry = entry;
      inflight.set(key, entry);
      startEntryLoad(entry);
    }

    function pump() {
      while (!disposed && active.size < maxConcurrent && queue.length > 0) {
        const job = queue.shift();
        if (job.settled || job.aborted) continue;
        active.set(job.preloadId, job);
        tryNextAsset(job);
      }
    }

    function detachFromEntry(job) {
      const entry = job.waitingEntry;
      if (!entry) return;
      job.waitingEntry = null;
      entry.waiters.delete(job);
      // 참조계수 0일 때만 실제 로드를 abort한다. 다른 대기자가 있으면 유지.
      if (entry.waiters.size === 0 && !entry.settled) {
        entry.settled = true;
        if (inflight.get(entry.key) === entry) inflight.delete(entry.key);
        clearEntryTimer(entry, job);
        callEntryAbort(entry, job);
      }
    }

    function abortJob(job, code) {
      if (job.settled) return false;
      job.aborted = true;
      detachFromEntry(job);
      settleJob(job, {
        ok: false, status: 'aborted', code, attempts: job.attempts,
      });
      return true;
    }

    // selection(selectCinemaAsset 결과) 또는 { assetId, fallbackAssetIds }를 받는다.
    function preload(input) {
      try {
        if (disposed) return fail('disposed');
        const optsIn = snapshotTop(input,
          ['selection', 'assetId', 'fallbackAssetIds', 'priority'], []);
        if (!optsIn) return fail('invalid-preload');
        let chainIds = null;
        if (optsIn.selection !== undefined) {
          const sel = snapshotTop(optsIn.selection,
            ['ok', 'selected', 'fallbacks', 'templateId', 'requestedTier',
              'tierReason', 'supportByAssetId', 'manifestVersion',
              'fallbackPlan', 'preloadPlan', 'evidence', 'releaseReady',
              'verified', 'applied', 'note'],
            ['ok', 'selected', 'fallbacks']);
          if (!sel || sel.ok !== true) return fail('invalid-selection');
          if (sel.manifestVersion !== undefined && sel.manifestVersion !== manifestVersion) {
            return fail('manifest-version-mismatch');
          }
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
        const primary = chain[0];
        if (allowedTiers && !allowedTiers.includes(primary.tier)) {
          return fail('tier-not-allowed', { assetId: primary.assetId, tier: primary.tier });
        }
        // fallback 자격을 시작 전에 전부 검증한다. 다른 템플릿/마스터,
        // 상위 tier, codec 미지원/미확인 fallback은 로드 자체를 거부한다.
        for (const candidate of chain.slice(1)) {
          const code = fallbackRejectionCode(primary, candidate, {
            canPlayType,
            allowedTiers,
            requireCodecSupport: true,
          });
          if (code) {
            return fail(code, {
              primaryAssetId: primary.assetId,
              fallbackAssetId: candidate.assetId,
            });
          }
        }
        const preloadPlan = preloadPlanFor(primary.templateId, network);
        if (network === 'offline' || network === '3g') {
          return fail('preload-not-allowed-on-network', { network, preloadPlan });
        }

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
          manifestGeneration,
          chain,
          chainIndex: 0,
          attempts: 0,
          reservedBytes: reserved,
          aborted: false,
          settled: false,
          waitingEntry: null,
          currentAsset: null,
          lastErrorCode: null,
          coalesced: false,
          cleanupErrors: [],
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
          releaseReady: false,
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
        abortJob(job, 'aborted-by-host');
        return deepFreeze({
          ok: job.cleanupErrors.length === 0,
          ...(job.cleanupErrors.length > 0 ? { code: 'cleanup-failed' } : {}),
          preloadId,
          cleanupErrors: [...job.cleanupErrors],
          verified: false,
          applied: false,
        });
      } catch {
        return fail('abort-failed');
      }
    }

    // 매니페스트 교체: generation을 올려 옛 inflight 결과와 새 캐시를
    // 분리하고, 현재 매니페스트에 없는 캐시 항목은 즉시 제거한다.
    function setManifest(nextManifest) {
      try {
        if (disposed) return fail('disposed');
        const next = validateCinemaManifest(nextManifest);
        if (!next.ok) return next;
        const versionChanged = next.manifestVersion !== manifestVersion;
        manifestVersion = next.manifestVersion;
        manifestGeneration += 1;
        assetsById = new Map(next.assets.map((a) => [a.assetId, a]));
        let cachePruned = 0;
        if (versionChanged) {
          cachePruned = cache.size;
          cache.clear();
        } else {
          const validKeys = new Set(next.assets.map((a) => a.cacheKey));
          for (const key of [...cache.keys()]) {
            if (!validKeys.has(key)) {
              cache.delete(key);
              cachePruned += 1;
            }
          }
        }
        return deepFreeze({
          ok: true,
          manifestVersion,
          manifestGeneration,
          assetCount: next.assetCount,
          cacheCleared: versionChanged,
          cachePruned,
          releaseReady: false,
          verified: false,
          applied: false,
        });
      } catch {
        return fail('invalid-manifest');
      }
    }

    function dispose() {
      try {
        if (disposed) {
          return deepFreeze({
            ok: runtimeCleanupErrors.length === 0,
            alreadyDisposed: true,
            disposed: true,
            cleanupErrors: [...runtimeCleanupErrors],
            verified: false,
            applied: false,
          });
        }
        disposed = true;
        const jobs = [...active.values(), ...queue];
        let abortedCount = 0;
        for (const job of jobs) {
          if (abortJob(job, 'runtime-disposed')) abortedCount += 1;
        }
        cache.clear();
        return deepFreeze({
          ok: runtimeCleanupErrors.length === 0,
          ...(runtimeCleanupErrors.length > 0 ? { code: 'cleanup-failed' } : {}),
          disposed: true,
          abortedCount,
          cleanupErrors: [...runtimeCleanupErrors],
          releaseReady: false,
          verified: false,
          applied: false,
        });
      } catch {
        return fail('dispose-failed');
      }
    }

    function getSnapshot() {
      return deepFreeze({
        ok: true,
        disposed,
        manifestVersion,
        manifestGeneration,
        assetCount: assetsById.size,
        activeCount: active.size,
        queuedCount: queue.length,
        inflightCount: inflight.size,
        inflightAssetIds: [...inflight.values()].map((e) => e.asset.assetId),
        loaderCallCount,
        coalescedCount,
        cacheEntries: cache.size,
        cacheKeys: [...cache.keys()],
        reservedBytes,
        network,
        preloadPolicies: {
          father_flashback: preloadPlanFor('father_flashback', network),
          goddess_descent: preloadPlanFor('goddess_descent', network),
        },
        cleanupErrors: [...runtimeCleanupErrors],
        cleanupOk: runtimeCleanupErrors.length === 0,
        releaseReady: false,
        limits: {
          maxConcurrent, maxPreloadBytes, maxQueue, maxCacheEntries,
          maxFallbacks, loadTimeoutMs,
        },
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
      dispose,
    });
    return deepFreeze({ ok: true, runtime, verified: false, applied: false });
  } catch {
    return fail('invalid-options');
  }
}
