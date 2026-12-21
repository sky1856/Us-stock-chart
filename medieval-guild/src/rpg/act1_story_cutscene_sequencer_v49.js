// RRR2: 1막 스토리 컷신 시퀀서 v49 — 다크뮤즈엔진 블록 조립용 순수 로직.
// 아르덴 성 출발 → 황무지 조우 → 카타콤 진입 → 아즈고라스 등장/격파 →
// 에필로그까지 6컷을 끊김 없이 잇는 3D 카메라/동작/대사 시퀀스 데이터와
// 연속성·순서·도달 가능성·사이클·총 재생 시간 예산·모바일(390px) 가드 검증.
// 보스 정본 ID는 blood_lord 하나이며 아즈고라스/azgorath 별칭 매핑은
// 이 파일 한 곳(BOSS_ALIASES)에서만 정의한다. 격파 후 에필로그는 보상
// 지급과 분리된다 — 시퀀서는 조회 전용이고 payout은 항상 0이다.
// import 0, DOM/Math.random 없음, deps 주입 가능(createAct1StoryCutsceneSequencer).
// 모든 입력은 descriptor 스냅샷으로만 읽는다(getter 미실행, sparse·
// 프로토타입 오염·거대/비유한 수치 거부). 실패는 fail-closed {ok:false,reason}.

export const MODULE_ID = 'act1_story_cutscene_sequencer';
export const MODULE_VERSION = 49;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID,
  version: MODULE_VERSION,
  kind: 'pure',
  deps: Object.freeze([]),
});
export const VERIFICATION_LEVELS = Object.freeze(['module', 'integration-contract', 'main-game', 'real-device']);

export const BOSS_CANONICAL_ID = 'blood_lord';
export const BOSS_DISPLAY_NAME = '아즈고라스';
export const BOSS_DEFEAT_RECORD = 'boss_defeat:blood_lord';
// 별칭 매핑은 이 한 곳에서만 정의한다. 컷 데이터 안의 bossId는 정본만 허용.
const BOSS_ALIASES = Object.freeze({
  blood_lord: 'blood_lord',
  azgorath: 'blood_lord',
  '아즈고라스': 'blood_lord',
});

export const TOTAL_BUDGET_MS = 60000;
export const MOBILE_REFERENCE_WIDTH_PX = 390;
export const MIN_VIEWPORT_WIDTH_PX = 320;
export const MAX_VIEWPORT_WIDTH_PX = 10000;
export const SKIP_TOUCH_MIN_PX = 44;

export const ACT1_ZONES = Object.freeze([
  Object.freeze({ id: 'arden_castle', labelKo: '아르덴 성' }),
  Object.freeze({ id: 'wasteland', labelKo: '황무지' }),
  Object.freeze({ id: 'catacombs', labelKo: '카타콤' }),
  Object.freeze({ id: 'boss_arena', labelKo: '피의 제단' }),
]);
const ZONE_IDS = new Set(ACT1_ZONES.map((z) => z.id));
const MOTIONS = new Set(['depart', 'encounter', 'descend', 'appear', 'defeat', 'return']);
const EASINGS = new Set(['linear', 'ease_in_out', 'ease_out']);
const TRANSITION_TYPES = new Set(['continuous', 'fade']);

// 6컷 고정 시퀀스. 구역 순서: 성 → 황무지 → 카타콤 → 보스(등장/격파) → 성(에필로그).
// 같은 구역 연속 컷(등장→격파)은 카메라 연속 이동, 구역이 바뀌면 fade 전환.
export const ACT1_STORY_CUTS = Object.freeze([
  Object.freeze({
    id: 'arden_departure', order: 1, zoneId: 'arden_castle', bossId: null,
    camera: Object.freeze({
      from: Object.freeze({ x: 0, y: 6, z: 18 }), to: Object.freeze({ x: 0, y: 3, z: 10 }),
      targetFrom: Object.freeze({ x: 0, y: 2, z: 0 }), targetTo: Object.freeze({ x: 0, y: 2, z: -4 }),
      fovDeg: 55, moveMs: 6000, easing: 'ease_in_out',
    }),
    durationMs: 8000,
    action: Object.freeze({ actorId: 'hero', motion: 'depart', labelKo: '성문을 나서다' }),
    dialogue: Object.freeze([
      Object.freeze({ speakerId: 'hero', speakerLabelKo: '용병', textKo: '아르덴의 소금이 끊긴 이유, 직접 확인하겠다.' }),
      Object.freeze({ speakerId: 'gatekeeper', speakerLabelKo: '문지기', textKo: '황무지를 지나 카타콤까지… 살아 돌아오시오.' }),
    ]),
    skippableFirstView: true,
    transitionToNext: Object.freeze({ type: 'fade', fadeMs: 600 }),
    nextCutId: 'wasteland_encounter', payout: 0, grantsReward: false,
  }),
  Object.freeze({
    id: 'wasteland_encounter', order: 2, zoneId: 'wasteland', bossId: null,
    camera: Object.freeze({
      from: Object.freeze({ x: -14, y: 4, z: 12 }), to: Object.freeze({ x: -6, y: 2.5, z: 8 }),
      targetFrom: Object.freeze({ x: 0, y: 1.5, z: 0 }), targetTo: Object.freeze({ x: 2, y: 1.5, z: -2 }),
      fovDeg: 60, moveMs: 7000, easing: 'ease_out',
    }),
    durationMs: 9000,
    action: Object.freeze({ actorId: 'wasteland_wraith', motion: 'encounter', labelKo: '황무지의 망령과 조우' }),
    dialogue: Object.freeze([
      Object.freeze({ speakerId: 'wasteland_wraith', speakerLabelKo: '망령', textKo: '소금의 주인이… 너를 부르고 있다…' }),
      Object.freeze({ speakerId: 'hero', speakerLabelKo: '용병', textKo: '그 주인이 누구든, 길은 카타콤으로 이어지는군.' }),
    ]),
    skippableFirstView: true,
    transitionToNext: Object.freeze({ type: 'fade', fadeMs: 600 }),
    nextCutId: 'catacombs_entry', payout: 0, grantsReward: false,
  }),
  Object.freeze({
    id: 'catacombs_entry', order: 3, zoneId: 'catacombs', bossId: null,
    camera: Object.freeze({
      from: Object.freeze({ x: 0, y: 5, z: 14 }), to: Object.freeze({ x: 0, y: 2, z: 6 }),
      targetFrom: Object.freeze({ x: 0, y: 1, z: -6 }), targetTo: Object.freeze({ x: 0, y: 1, z: -12 }),
      fovDeg: 50, moveMs: 6000, easing: 'ease_in_out',
    }),
    durationMs: 8000,
    action: Object.freeze({ actorId: 'hero', motion: 'descend', labelKo: '카타콤으로 내려가다' }),
    dialogue: Object.freeze([
      Object.freeze({ speakerId: 'hero', speakerLabelKo: '용병', textKo: '피 냄새가 짙어진다. 제단이 가까워.' }),
    ]),
    skippableFirstView: true,
    transitionToNext: Object.freeze({ type: 'fade', fadeMs: 800 }),
    nextCutId: 'boss_appearance', payout: 0, grantsReward: false,
  }),
  Object.freeze({
    id: 'boss_appearance', order: 4, zoneId: 'boss_arena', bossId: 'blood_lord',
    camera: Object.freeze({
      from: Object.freeze({ x: 0, y: 1.5, z: 16 }), to: Object.freeze({ x: 0, y: 4, z: 10 }),
      targetFrom: Object.freeze({ x: 0, y: 3, z: 0 }), targetTo: Object.freeze({ x: 0, y: 5, z: 0 }),
      fovDeg: 45, moveMs: 8000, easing: 'ease_in_out',
    }),
    durationMs: 10000,
    action: Object.freeze({ actorId: 'blood_lord', motion: 'appear', labelKo: '아즈고라스 등장' }),
    dialogue: Object.freeze([
      Object.freeze({ speakerId: 'blood_lord', speakerLabelKo: '아즈고라스', textKo: '소금을 탐하는 자여, 피로 값을 치러라.' }),
      Object.freeze({ speakerId: 'hero', speakerLabelKo: '용병', textKo: '아르덴의 소금은 네 것이 아니다.' }),
    ]),
    skippableFirstView: false,
    transitionToNext: Object.freeze({ type: 'continuous', fadeMs: 0 }),
    nextCutId: 'boss_defeat', payout: 0, grantsReward: false,
  }),
  Object.freeze({
    id: 'boss_defeat', order: 5, zoneId: 'boss_arena', bossId: 'blood_lord',
    camera: Object.freeze({
      from: Object.freeze({ x: 0, y: 4, z: 10 }), to: Object.freeze({ x: 5, y: 3, z: 8 }),
      targetFrom: Object.freeze({ x: 0, y: 5, z: 0 }), targetTo: Object.freeze({ x: 0, y: 1, z: 0 }),
      fovDeg: 50, moveMs: 7000, easing: 'ease_out',
    }),
    durationMs: 9000,
    action: Object.freeze({ actorId: 'blood_lord', motion: 'defeat', labelKo: '아즈고라스 격파' }),
    dialogue: Object.freeze([
      Object.freeze({ speakerId: 'blood_lord', speakerLabelKo: '아즈고라스', textKo: '피의 계약이… 끊어지는구나…' }),
      Object.freeze({ speakerId: 'hero', speakerLabelKo: '용병', textKo: '끝났다. 소금길은 다시 열린다.' }),
    ]),
    skippableFirstView: false,
    transitionToNext: Object.freeze({ type: 'fade', fadeMs: 800 }),
    nextCutId: 'epilogue', payout: 0, grantsReward: false,
  }),
  Object.freeze({
    id: 'epilogue', order: 6, zoneId: 'arden_castle', bossId: null,
    camera: Object.freeze({
      from: Object.freeze({ x: 0, y: 8, z: 22 }), to: Object.freeze({ x: 0, y: 5, z: 14 }),
      targetFrom: Object.freeze({ x: 0, y: 3, z: 0 }), targetTo: Object.freeze({ x: 0, y: 2, z: 0 }),
      fovDeg: 55, moveMs: 6000, easing: 'ease_in_out',
    }),
    durationMs: 8000,
    action: Object.freeze({ actorId: 'hero', motion: 'return', labelKo: '아르덴으로 귀환' }),
    dialogue: Object.freeze([
      Object.freeze({ speakerId: 'gatekeeper', speakerLabelKo: '문지기', textKo: '돌아왔구려! 소금 수레가 다시 움직이기 시작했소.' }),
      Object.freeze({ speakerId: 'hero', speakerLabelKo: '용병', textKo: '이제 길드의 다음 의뢰를 받을 차례다.' }),
    ]),
    skippableFirstView: false,
    transitionToNext: null,
    nextCutId: null, payout: 0, grantsReward: false,
  }),
]);
export const CUT_IDS = Object.freeze(ACT1_STORY_CUTS.map((c) => c.id));
const EXPECTED_ZONE_ORDER = Object.freeze(ACT1_STORY_CUTS.map((c) => c.zoneId));
const BY_ID = new Map(ACT1_STORY_CUTS.map((c) => [c.id, c]));

const fail = (reason, extra) => ({ ok: false, reason, ...(extra || {}) });
const isInt = (n, lo, hi) => Number.isSafeInteger(n) && n >= lo && n <= hi;
const isCoord = (n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 500;
const ID_RE = /^[a-z][a-z0-9_]*$/;
const KOREAN = /[가-힣]/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// descriptor 스냅샷: getter/setter를 실행하지 않고 데이터 프로퍼티만 복사한다.
// sparse 배열, 프로토타입 오염 키, 비plain 객체, 거대/비유한 수치, 과도한
// 깊이·길이·문자열을 거부한다. 실패 시 null.
function snapshot(value, depth = 0) {
  if (depth > 8) return null;
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) && Math.abs(value) <= 1e9 ? value : null;
  if (typeof value === 'string') return value.length <= 1000 ? value : null;
  if (typeof value !== 'object') return null; // undefined/function/symbol/bigint 거부
  if (Array.isArray(value)) {
    if (value.length > 1000) return null;
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, String(i));
      if (!d || 'get' in d || 'set' in d) return null; // sparse/getter 거부
      const v = snapshot(d.value, depth + 1);
      if (v === null && d.value !== null) return null;
      out.push(v);
    }
    // 인덱스/length 외 추가 프로퍼티가 붙은 배열 거부
    for (const k of Object.keys(value)) if (!/^(0|[1-9][0-9]*)$/.test(k)) return null;
    return out;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return null;
  const out = {};
  for (const k of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(k)) return null;
    const d = Object.getOwnPropertyDescriptor(value, k);
    if (!d || 'get' in d || 'set' in d) return null; // getter 미실행
    const v = snapshot(d.value, depth + 1);
    if (v === null && d.value !== null) return null;
    out[k] = v;
  }
  return out;
}
// 허용 키만 있는 plain 객체인지 확인하며 스냅샷한다. 누락 키는 undefined로 둔다.
function snapKeys(obj, keys) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  for (const k of Object.keys(obj)) if (!keys.includes(k)) return null; // 미등록 키(보상 끼워넣기 등) 거부
  const s = snapshot(obj);
  return s && !Array.isArray(s) ? s : null;
}
function snapStrArray(v, max = 1000) {
  const s = snapshot(v);
  if (!Array.isArray(s) || s.length > max) return null;
  for (const x of s) if (typeof x !== 'string' || !x) return null;
  return s;
}
const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

export function resolveBossId(id) {
  if (typeof id !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(BOSS_ALIASES, id) ? BOSS_ALIASES[id] : null;
}

function validVec3(v) {
  if (!isPlain(v)) return false;
  const keys = Object.keys(v);
  if (keys.length !== 3 || !keys.every((k) => k === 'x' || k === 'y' || k === 'z')) return false;
  return isCoord(v.x) && isCoord(v.y) && isCoord(v.z);
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

const CUT_KEYS = ['id', 'order', 'zoneId', 'bossId', 'camera', 'durationMs', 'action',
  'dialogue', 'skippableFirstView', 'transitionToNext', 'nextCutId', 'payout', 'grantsReward'];

export function validateCut(cut) {
  const s = snapKeys(cut, CUT_KEYS);
  if (!s) return fail('invalid-cut');
  if (typeof s.id !== 'string' || !ID_RE.test(s.id)) return fail('invalid-id');
  if (!isInt(s.order, 1, 6)) return fail('invalid-order');
  if (!ZONE_IDS.has(s.zoneId)) return fail('unknown-zone');
  // 보스 구역 컷은 정본 ID만, 그 외 컷은 bossId null 고정(별칭 데이터 유입 금지)
  if (s.zoneId === 'boss_arena') {
    if (s.bossId !== BOSS_CANONICAL_ID) return fail('boss-id-not-canonical');
  } else if (s.bossId !== null) return fail('unexpected-boss-id');
  if (!isPlain(s.camera)) return fail('invalid-camera');
  const camKeys = Object.keys(s.camera);
  if (camKeys.length !== 7 || !camKeys.every((k) => ['from', 'to', 'targetFrom', 'targetTo', 'fovDeg', 'moveMs', 'easing'].includes(k))) return fail('invalid-camera');
  if (!validVec3(s.camera.from) || !validVec3(s.camera.to)
    || !validVec3(s.camera.targetFrom) || !validVec3(s.camera.targetTo)) return fail('invalid-camera-position');
  if (!isInt(s.camera.fovDeg, 30, 90)) return fail('invalid-fov');
  if (!isInt(s.durationMs, 1000, 30000)) return fail('invalid-duration');
  if (!isInt(s.camera.moveMs, 0, 30000) || s.camera.moveMs > s.durationMs) return fail('invalid-camera-move');
  if (!EASINGS.has(s.camera.easing)) return fail('unknown-easing');
  if (!isPlain(s.action) || Object.keys(s.action).length !== 3) return fail('invalid-action');
  if (typeof s.action.actorId !== 'string' || !ID_RE.test(s.action.actorId)) return fail('invalid-actor');
  if (s.zoneId === 'boss_arena' && s.action.actorId !== BOSS_CANONICAL_ID) return fail('boss-actor-not-canonical');
  if (!MOTIONS.has(s.action.motion)) return fail('unknown-motion');
  if (typeof s.action.labelKo !== 'string' || !KOREAN.test(s.action.labelKo) || s.action.labelKo.length > 30) return fail('invalid-action-label');
  if (!Array.isArray(s.dialogue) || s.dialogue.length < 1 || s.dialogue.length > 3) return fail('invalid-dialogue');
  for (const line of s.dialogue) {
    if (!isPlain(line) || Object.keys(line).length !== 3) return fail('invalid-dialogue');
    if (typeof line.speakerId !== 'string' || !ID_RE.test(line.speakerId)) return fail('invalid-speaker');
    if (typeof line.speakerLabelKo !== 'string' || !KOREAN.test(line.speakerLabelKo) || line.speakerLabelKo.length > 20) return fail('invalid-speaker-label');
    if (typeof line.textKo !== 'string' || !KOREAN.test(line.textKo) || line.textKo.length > 80) return fail('invalid-dialogue-text');
  }
  if (typeof s.skippableFirstView !== 'boolean') return fail('invalid-skip-flag');
  if (s.nextCutId !== null && (typeof s.nextCutId !== 'string' || !ID_RE.test(s.nextCutId))) return fail('invalid-next-cut');
  if (s.nextCutId === null) {
    if (s.transitionToNext !== null) return fail('unexpected-transition');
  } else {
    if (!isPlain(s.transitionToNext) || Object.keys(s.transitionToNext).length !== 2) return fail('invalid-transition');
    if (!TRANSITION_TYPES.has(s.transitionToNext.type)) return fail('unknown-transition');
    if (s.transitionToNext.type === 'continuous' && s.transitionToNext.fadeMs !== 0) return fail('continuous-fade-must-be-0');
    if (s.transitionToNext.type === 'fade' && !isInt(s.transitionToNext.fadeMs, 300, 1000)) return fail('invalid-fade-ms');
  }
  // 시퀀서는 보상 지급과 분리: payout 0, grantsReward false 고정
  if (s.payout !== 0 || s.grantsReward !== false) return fail('payout-must-be-0');
  return { ok: true, cut: s };
}

// 6컷 전체 검증: 누락/중복/순서/구역 흐름/연결 끊김/사이클/도달 가능성/
// 카메라 연속성/총 시간 예산. options.totalBudgetMs로 예산 주입 가능.
export function validateSequence(cuts = ACT1_STORY_CUTS, options) {
  let budgetMs = TOTAL_BUDGET_MS;
  if (options !== undefined) {
    const o = snapKeys(options, ['totalBudgetMs']);
    if (!o) return fail('invalid-options');
    if (o.totalBudgetMs !== undefined) {
      if (!isInt(o.totalBudgetMs, 1000, 600000)) return fail('invalid-budget');
      budgetMs = o.totalBudgetMs;
    }
  }
  if (!Array.isArray(cuts)) return fail('invalid-sequence');
  if (cuts.length !== CUT_IDS.length) return fail('cut-count-mismatch', { expected: CUT_IDS.length, actual: cuts.length });
  const validated = [];
  for (let i = 0; i < cuts.length; i++) {
    const d = Object.getOwnPropertyDescriptor(cuts, String(i));
    if (!d || 'get' in d || 'set' in d) return fail('sparse-sequence');
    const v = validateCut(d.value);
    if (!v.ok) return v;
    validated.push(v.cut);
  }
  const byId = new Map();
  for (const c of validated) {
    if (byId.has(c.id)) return fail('duplicate-cut', { id: c.id });
    byId.set(c.id, c);
  }
  for (const id of CUT_IDS) if (!byId.has(id)) return fail('missing-cut', { id });
  // 연결 그래프 순회: 끊긴 연결/사이클/도달 불가 컷 탐지
  const visited = new Set();
  let cur = byId.get(CUT_IDS[0]);
  while (cur) {
    if (visited.has(cur.id)) return fail('cycle-detected', { id: cur.id });
    visited.add(cur.id);
    if (cur.nextCutId === null) break;
    const next = byId.get(cur.nextCutId);
    if (!next) return fail('broken-link', { from: cur.id, to: cur.nextCutId });
    cur = next;
  }
  if (visited.size !== CUT_IDS.length) return fail('unreachable-cut', { visited: visited.size });
  // 순서·구역 흐름·직후 연결·전환/카메라 연속성
  let totalMs = 0; let cutDurationMs = 0; let fadeMs = 0;
  for (let i = 0; i < validated.length; i++) {
    const c = validated[i];
    if (c.id !== CUT_IDS[i] || c.order !== i + 1) return fail('order-mismatch', { index: i, id: c.id });
    if (c.zoneId !== EXPECTED_ZONE_ORDER[i]) return fail('zone-flow-mismatch', { id: c.id });
    const expectedNext = i + 1 < validated.length ? CUT_IDS[i + 1] : null;
    if (c.nextCutId !== expectedNext) return fail('link-mismatch', { id: c.id });
    cutDurationMs += c.durationMs; fadeMs += c.transitionToNext?.fadeMs ?? 0; totalMs += c.durationMs + (c.transitionToNext?.fadeMs ?? 0);
    if (expectedNext) {
      const next = validated[i + 1];
      if (c.zoneId === next.zoneId) {
        if (c.transitionToNext.type !== 'continuous') return fail('same-zone-must-be-continuous', { id: c.id });
        if (dist(c.camera.to, next.camera.from) > 25 || dist(c.camera.targetTo, next.camera.targetFrom) > 25)
          return fail('camera-discontinuity', { from: c.id, to: next.id });
      } else if (c.transitionToNext.type !== 'fade') {
        return fail('zone-change-must-fade', { id: c.id });
      }
    }
  }
  if (totalMs > budgetMs) return fail('total-duration-over-budget', { totalMs, budgetMs });
  return { ok: true, count: validated.length, totalMs, cutDurationMs, fadeMs, fadeContract: 'fade-separate-from-cut-duration', budgetMs, cutIds: [...CUT_IDS] };
}

export function getCut(id) {
  return typeof id === 'string' && BY_ID.has(id) ? BY_ID.get(id) : null;
}
export function listCuts() {
  return [...ACT1_STORY_CUTS];
}

// 모바일 가드: 390px 기준 레이아웃 수치와 스킵 버튼 터치 영역을 계획한다.
export function planMobileGuard(input) {
  const s = snapKeys(input ?? {}, ['viewportWidthPx']);
  if (!s) return fail('invalid-input');
  const width = s.viewportWidthPx ?? MOBILE_REFERENCE_WIDTH_PX;
  if (!isInt(width, MIN_VIEWPORT_WIDTH_PX, MAX_VIEWPORT_WIDTH_PX)) return fail('invalid-viewport-width');
  const isMobile = width <= 480;
  return {
    ok: true,
    viewportWidthPx: width,
    referenceWidthPx: MOBILE_REFERENCE_WIDTH_PX,
    isMobile,
    layout: isMobile ? 'mobile-portrait' : 'desktop',
    subtitleMaxCharsPerLine: isMobile ? 18 : 42,
    subtitleFontPx: isMobile ? 15 : 18,
    skipButtonMinPx: SKIP_TOUCH_MIN_PX,
    safeAreaPaddingPx: isMobile ? 16 : 24,
  };
}

// 스킵 정책: 첫 시청은 컷별 플래그, 재시청(viewCount>0)은 항상 스킵 가능.
export function planSkip(input) {
  const s = snapKeys(input, ['cutId', 'viewCount']);
  if (!s || !getCut(s.cutId)) return { ok: false, reason: 'unknown-cut', canSkip: false };
  const viewCount = s.viewCount ?? 0;
  if (!isInt(viewCount, 0, 100000)) return { ok: false, reason: 'invalid-view-count', canSkip: false };
  const canSkip = viewCount > 0 || getCut(s.cutId).skippableFirstView;
  return { ok: true, cutId: s.cutId, canSkip, reason: canSkip ? 'allowed' : 'first-view-locked' };
}

// 재생 계획(조회 전용): 컷별 시작/종료 시각, 카메라/동작/대사, 스킵 가능
// 여부, 모바일 가드. 보상 지급 없음(payout 0, grantsReward false).
export function planSequence(input, options) {
  const s = snapKeys(input ?? {}, ['viewportWidthPx', 'viewCount', 'bossId']);
  if (!s) return fail('invalid-input');
  if (s.bossId !== undefined && !resolveBossId(s.bossId)) return fail('unknown-boss');
  const viewCount = s.viewCount ?? 0;
  if (!isInt(viewCount, 0, 100000)) return fail('invalid-view-count');
  const guard = planMobileGuard(s.viewportWidthPx === undefined ? {} : { viewportWidthPx: s.viewportWidthPx });
  if (!guard.ok) return guard;
  const v = validateSequence(ACT1_STORY_CUTS, options);
  if (!v.ok) return v;
  let startMs = 0;
  const timeline = ACT1_STORY_CUTS.map((c) => {
    const entry = {
      cutId: c.id, order: c.order, zoneId: c.zoneId, bossId: c.bossId,
      startMs, endMs: startMs + c.durationMs, durationMs: c.durationMs,
      camera: c.camera, action: c.action, dialogue: c.dialogue,
      transitionToNext: c.transitionToNext, nextCutId: c.nextCutId,
      canSkip: viewCount > 0 || c.skippableFirstView,
      payout: 0,
    };
    startMs += c.durationMs + (c.transitionToNext?.fadeMs ?? 0);
    return entry;
  });
  return {
    ok: true, readOnly: true, previewOnly: true, epilogueRequiresRecord: BOSS_DEFEAT_RECORD, payout: 0, grantsReward: false,
    bossId: BOSS_CANONICAL_ID, totalMs: v.totalMs, cutDurationMs: v.cutDurationMs, fadeMs: v.fadeMs, fadeContract: v.fadeContract, budgetMs: v.budgetMs,
    mobileGuard: guard, timeline,
  };
}

// 에필로그 조회: 정본 격파 기록이 있을 때만 열리며, 보상은 지급하지 않는다
// (지급은 별도 장부 경로 담당). 기록을 만들지도 않는다.
export function planEpilogueView(input) {
  const s = snapKeys(input, ['bossId', 'records']);
  if (!s) return fail('invalid-input');
  if (!resolveBossId(s.bossId ?? BOSS_CANONICAL_ID)) return fail('unknown-boss');
  const records = snapStrArray(s.records ?? []);
  if (!records) return fail('invalid-records');
  if (!records.includes(BOSS_DEFEAT_RECORD))
    return { ok: false, reason: 'defeat-record-required', requiresRecord: BOSS_DEFEAT_RECORD, payout: 0 };
  const epilogue = getCut('epilogue');
  return {
    ok: true, readOnly: true, payout: 0, grantsReward: false, grantsRecord: null,
    bossId: BOSS_CANONICAL_ID,
    cut: { cutId: epilogue.id, zoneId: epilogue.zoneId, camera: epilogue.camera, action: epilogue.action, dialogue: epilogue.dialogue, durationMs: epilogue.durationMs },
  };
}

// deps 주입형 팩토리: 총 시간 예산만 주입 가능, 그 외 동작은 동일하다.
export function createAct1StoryCutsceneSequencer(deps) {
  const s = snapKeys(deps ?? {}, ['totalBudgetMs']);
  if (!s) return fail('invalid-deps');
  if (s.totalBudgetMs !== undefined && !isInt(s.totalBudgetMs, 1000, 600000)) return fail('invalid-budget');
  const options = s.totalBudgetMs === undefined ? undefined : { totalBudgetMs: s.totalBudgetMs };
  return {
    ok: true,
    meta: BLOCK_META,
    validateSequence: (cuts) => validateSequence(cuts ?? ACT1_STORY_CUTS, options),
    planSequence: (input) => planSequence(input, options),
    planSkip,
    planMobileGuard,
    planEpilogueView,
    resolveBossId,
    getCut,
    listCuts,
  };
}
