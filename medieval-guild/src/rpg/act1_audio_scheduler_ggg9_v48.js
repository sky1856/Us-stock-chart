// act1_audio_cues_v48.js — GGG9: 1막 오디오 큐 스케줄링 순수 로직 (신규 파일, 본체 무수정)
//
// 목적: 실제 재생(WebAudio)은 호출 측 몫이고, 이 모듈은 "지금 이 큐를 틀어도 되는가"만
// 결정한다 — 우선순위·쿨다운·보이스 제한·중복 이벤트·거리 감쇠·BGM 덕킹 계획.
// 기존 audio_cues_subtitles.js(신스 파라미터·자막)와 역할이 겹치지 않는다.
//
// 규칙:
//  - 순수 함수만. DOM/Math.random 없음, 입력 무변경, 반환값은 새 객체.
//  - 오염 입력(던지는 getter·sparse 배열·프로토타입 키·거대 수치)은 descriptor
//    스냅샷으로 fail-closed 거부하고 getter를 실행하지 않는다.
//  - 숫자는 테스트 가설이며 본편 통합·실기기 재생은 미검증이다.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});

export const AUDIO_CUE_CATEGORIES_V48 = Object.freeze([
  'ui', 'combat', 'loot', 'quest', 'town', 'dungeon', 'boss', 'system',
]);
export const AUDIO_CUE_CHANNELS_V48 = Object.freeze(['ui', 'sfx', 'voice', 'ambience']);

export const AUDIO_CUE_LIMITS_V48 = Object.freeze({
  maxVoicesGlobal: 16,
  maxGain: 1,
  maxDurationMs: 10000,
  maxCooldownMs: 60000,
  maxDistanceM: 60,
  priorityMin: 1,
  priorityMax: 5, // 5가 가장 높음 (보스 경고·시스템)
});

// priority: 5 보스/시스템 경고, 4 퀘스트/전설, 3 전투 핵심, 2 일반, 1 환경음
const C = (id, labelKo, category, channel, priority, gain, durationMs, cooldownMs, maxVoices, spatial) =>
  Object.freeze({ id, labelKo, category, channel, priority, gain, durationMs, cooldownMs, maxVoices, spatial });

export const ACT1_AUDIO_CUES_V48 = Object.freeze([
  C('ui_click', '버튼 클릭', 'ui', 'ui', 2, 0.35, 80, 40, 4, false),
  C('ui_open_panel', '패널 열기', 'ui', 'ui', 2, 0.4, 160, 120, 2, false),
  C('ui_error', '오류 알림', 'ui', 'ui', 4, 0.55, 300, 400, 1, false),
  C('combat_swing', '무기 휘두르기', 'combat', 'sfx', 2, 0.45, 180, 90, 4, true),
  C('combat_hit', '타격 적중', 'combat', 'sfx', 3, 0.65, 220, 70, 6, true),
  C('combat_crit', '치명타', 'combat', 'sfx', 4, 0.8, 420, 250, 2, true),
  C('combat_hurt', '피격', 'combat', 'sfx', 4, 0.75, 300, 300, 2, false),
  C('combat_dodge', '회피', 'combat', 'sfx', 3, 0.5, 200, 200, 2, false),
  C('loot_pickup', '전리품 획득', 'loot', 'sfx', 3, 0.55, 350, 150, 3, false),
  C('loot_legendary', '전설 장비 획득', 'loot', 'sfx', 5, 0.9, 1600, 1000, 1, false),
  C('loot_gold', '은화 획득', 'loot', 'sfx', 2, 0.4, 240, 100, 4, false),
  C('quest_accept', '퀘스트 수락', 'quest', 'ui', 3, 0.6, 700, 500, 1, false),
  C('quest_complete', '퀘스트 완료', 'quest', 'ui', 4, 0.75, 1200, 800, 1, false),
  C('town_bell', '마을 종소리', 'town', 'ambience', 1, 0.4, 2400, 8000, 1, true),
  C('town_blacksmith', '대장간 망치질', 'town', 'ambience', 1, 0.35, 500, 900, 2, true),
  C('town_goddess_prayer', '여신 성소 기도', 'town', 'voice', 3, 0.6, 2000, 3000, 1, true),
  C('dungeon_door', '카타콤 문 열림', 'dungeon', 'sfx', 3, 0.7, 1100, 1000, 1, true),
  C('dungeon_trap_warn', '함정 경고', 'dungeon', 'sfx', 4, 0.7, 450, 600, 2, true),
  C('dungeon_chest', '상자 열기', 'dungeon', 'sfx', 3, 0.65, 800, 600, 1, true),
  C('boss_intro_roar', '아즈고라스 포효', 'boss', 'voice', 5, 0.95, 2600, 5000, 1, true),
  C('boss_phase_warn', '보스 페이즈 경고', 'boss', 'sfx', 5, 0.9, 900, 2000, 1, false),
  C('boss_enrage_warn', '보스 격노 경고', 'boss', 'sfx', 5, 0.95, 1100, 3000, 1, false),
  C('boss_defeat', '보스 격파', 'boss', 'sfx', 5, 0.95, 3200, 5000, 1, false),
  C('system_level_up', '레벨 상승', 'system', 'ui', 4, 0.8, 1400, 1000, 1, false),
  C('system_save', '저장 완료', 'system', 'ui', 3, 0.45, 400, 1000, 1, false),
  C('system_death', '사망', 'system', 'sfx', 5, 0.9, 2200, 3000, 1, false),
]);

const CUE_BY_ID = new Map(ACT1_AUDIO_CUES_V48.map((c) => [c.id, c]));
const ID_RE = /^[a-z][a-z0-9_]{1,63}$/;
const HANGUL_RE = /[가-힣]/;

// --- descriptor 스냅샷: getter를 실행하지 않고 데이터 프로퍼티만 복사 ---
function snapshot(value, depth = 0) {
  if (value === null || typeof value !== 'object') return { ok: true, value };
  if (depth > 6) return { ok: false };
  if (Array.isArray(value)) {
    const lenDesc = Object.getOwnPropertyDescriptor(value, 'length');
    if (!lenDesc || typeof lenDesc.value !== 'number' || lenDesc.value > 4096) return { ok: false };
    const out = [];
    for (let i = 0; i < lenDesc.value; i += 1) {
      const d = Object.getOwnPropertyDescriptor(value, String(i));
      if (!d || !('value' in d)) return { ok: false }; // sparse/accessor 거부
      const s = snapshot(d.value, depth + 1);
      if (!s.ok) return { ok: false };
      out.push(s.value);
    }
    return { ok: true, value: out };
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return { ok: false };
  const out = {};
  for (const key of Object.keys(value)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') return { ok: false };
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !('value' in d)) return { ok: false };
    const s = snapshot(d.value, depth + 1);
    if (!s.ok) return { ok: false };
    out[key] = s.value;
  }
  // 비열거 접근자도 거부 (숨은 getter 실행 방지)
  for (const key of Object.getOwnPropertyNames(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (d && !('value' in d)) return { ok: false };
  }
  return { ok: true, value: out };
}

const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const round4 = (v) => Math.round(v * 10000) / 10000;

export function validateCue(cue) {
  const snap = snapshot(cue);
  if (!snap.ok || snap.value === null || typeof snap.value !== 'object' || Array.isArray(snap.value)) {
    return { ok: false, reason: 'cue-shape' };
  }
  const c = snap.value;
  const known = CUE_BY_ID.get(c.id);
  if (typeof c.id !== 'string' || !ID_RE.test(c.id) || !known) return { ok: false, reason: 'cue-unknown' };
  if (typeof c.labelKo !== 'string' || !HANGUL_RE.test(c.labelKo) || c.labelKo !== known.labelKo) {
    return { ok: false, reason: 'cue-label' };
  }
  if (c.category !== known.category || c.channel !== known.channel) return { ok: false, reason: 'cue-class' };
  if (!Number.isInteger(c.priority) || c.priority < 1 || c.priority > 5 || c.priority !== known.priority) {
    return { ok: false, reason: 'cue-priority' };
  }
  if (!isFiniteNum(c.gain) || c.gain <= 0 || c.gain > AUDIO_CUE_LIMITS_V48.maxGain) return { ok: false, reason: 'cue-gain' };
  if (!isFiniteNum(c.durationMs) || c.durationMs <= 0 || c.durationMs > AUDIO_CUE_LIMITS_V48.maxDurationMs) {
    return { ok: false, reason: 'cue-duration' };
  }
  if (!isFiniteNum(c.cooldownMs) || c.cooldownMs < 0 || c.cooldownMs > AUDIO_CUE_LIMITS_V48.maxCooldownMs) {
    return { ok: false, reason: 'cue-cooldown' };
  }
  if (!Number.isInteger(c.maxVoices) || c.maxVoices < 1 || c.maxVoices > AUDIO_CUE_LIMITS_V48.maxVoicesGlobal) {
    return { ok: false, reason: 'cue-voices' };
  }
  if (typeof c.spatial !== 'boolean' || c.spatial !== known.spatial) return { ok: false, reason: 'cue-spatial' };
  // 정본 수치와 다르면 변조로 본다 (카탈로그가 단일 진실)
  if (c.gain !== known.gain || c.durationMs !== known.durationMs
    || c.cooldownMs !== known.cooldownMs || c.maxVoices !== known.maxVoices) {
    return { ok: false, reason: 'cue-tampered' };
  }
  return { ok: true, cue: { ...known } };
}

export function validateCatalog(cues = ACT1_AUDIO_CUES_V48) {
  const snap = snapshot(cues);
  if (!snap.ok || !Array.isArray(snap.value)) return { ok: false, reason: 'catalog-shape' };
  if (snap.value.length !== ACT1_AUDIO_CUES_V48.length) return { ok: false, reason: 'catalog-count' };
  const seen = new Set();
  for (const cue of snap.value) {
    const v = validateCue(cue);
    if (!v.ok) return v;
    if (seen.has(v.cue.id)) return { ok: false, reason: 'catalog-duplicate' };
    seen.add(v.cue.id);
  }
  for (const id of CUE_BY_ID.keys()) {
    if (!seen.has(id)) return { ok: false, reason: 'catalog-missing' };
  }
  // 카테고리 커버리지: 8종 모두 최소 1개
  for (const cat of AUDIO_CUE_CATEGORIES_V48) {
    if (!snap.value.some((c) => c.category === cat)) return { ok: false, reason: 'catalog-category' };
  }
  return { ok: true, count: seen.size };
}

export function getCue(id) {
  if (typeof id !== 'string') return null;
  const cue = CUE_BY_ID.get(id);
  return cue ? { ...cue } : null;
}

export function listCues(category) {
  if (category === undefined) return ACT1_AUDIO_CUES_V48.map((c) => ({ ...c }));
  if (!AUDIO_CUE_CATEGORIES_V48.includes(category)) return [];
  return ACT1_AUDIO_CUES_V48.filter((c) => c.category === category).map((c) => ({ ...c }));
}

// 거리 감쇠: 0m=1, maxDistanceM 이상=0 (선형), 비공간 큐는 항상 1
export function distanceGain(cueId, distanceM) {
  const cue = getCue(cueId);
  if (!cue) return 0;
  if (!cue.spatial) return 1;
  if (!isFiniteNum(distanceM) || distanceM < 0) return 0;
  if (distanceM >= AUDIO_CUE_LIMITS_V48.maxDistanceM) return 0;
  return round4(1 - distanceM / AUDIO_CUE_LIMITS_V48.maxDistanceM);
}

function parseActive(active, nowMs) {
  // active: [{cueId, startedAtMs, eventId?}] — 만료된 보이스는 제외해 반환
  if (active === undefined) return { ok: true, live: [] };
  if (!Array.isArray(active) || active.length > 256) return { ok: false };
  const live = [];
  for (const entry of active) {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) return { ok: false };
    const cue = CUE_BY_ID.get(entry.cueId);
    if (!cue || !isFiniteNum(entry.startedAtMs) || entry.startedAtMs < 0 || entry.startedAtMs > nowMs) {
      return { ok: false };
    }
    if (entry.eventId !== undefined && (typeof entry.eventId !== 'string' || entry.eventId.length > 128)) {
      return { ok: false };
    }
    if (nowMs - entry.startedAtMs < cue.durationMs) live.push({ cue, entry });
  }
  return { ok: true, live };
}

// 재생 계획: 쿨다운·중복 이벤트·보이스 제한·음소거·거리·우선순위 선점
export function planCuePlayback(input) {
  const snap = snapshot(input);
  if (!snap.ok || snap.value === null || typeof snap.value !== 'object' || Array.isArray(snap.value)) {
    return { ok: false, reason: 'input-shape', gain: 0 };
  }
  const req = snap.value;
  const cue = typeof req.cueId === 'string' ? CUE_BY_ID.get(req.cueId) : undefined;
  if (!cue) return { ok: false, reason: 'cue-unknown', gain: 0 };
  if (!isFiniteNum(req.nowMs) || req.nowMs < 0 || req.nowMs > Number.MAX_SAFE_INTEGER) {
    return { ok: false, reason: 'now-invalid', gain: 0 };
  }
  const master = req.masterVolume === undefined ? 1 : req.masterVolume;
  if (!isFiniteNum(master) || master < 0 || master > 1) return { ok: false, reason: 'master-invalid', gain: 0 };
  if (req.muted === true || master === 0) return { ok: false, reason: 'muted', gain: 0 };
  if (req.muted !== undefined && typeof req.muted !== 'boolean') return { ok: false, reason: 'muted-invalid', gain: 0 };

  // 중복 이벤트: 같은 eventId 재전송은 재접속/더블탭이어도 1회만
  if (req.eventId !== undefined) {
    if (typeof req.eventId !== 'string' || req.eventId.length === 0 || req.eventId.length > 128) {
      return { ok: false, reason: 'event-invalid', gain: 0 };
    }
    if (req.recentEventIds !== undefined) {
      if (!Array.isArray(req.recentEventIds) || req.recentEventIds.length > 1024
        || req.recentEventIds.some((e) => typeof e !== 'string')) {
        return { ok: false, reason: 'event-ledger-shape', gain: 0 };
      }
      if (req.recentEventIds.includes(req.eventId)) return { ok: false, reason: 'duplicate-event', gain: 0 };
    }
  }

  // 쿨다운: 마지막 재생 시각 기준
  if (req.lastPlayedAtMs !== undefined) {
    if (!isFiniteNum(req.lastPlayedAtMs) || req.lastPlayedAtMs < 0 || req.lastPlayedAtMs > req.nowMs) {
      return { ok: false, reason: 'last-played-invalid', gain: 0 };
    }
    const elapsed = req.nowMs - req.lastPlayedAtMs;
    if (elapsed < cue.cooldownMs) {
      return { ok: false, reason: 'cooldown', gain: 0, retryAfterMs: cue.cooldownMs - elapsed };
    }
  }

  const distGain = distanceGain(cue.id, req.distanceM === undefined ? 0 : req.distanceM);
  if (cue.spatial && req.distanceM !== undefined && (!isFiniteNum(req.distanceM) || req.distanceM < 0)) {
    return { ok: false, reason: 'distance-invalid', gain: 0 };
  }
  if (distGain === 0) return { ok: false, reason: 'out-of-range', gain: 0 };

  const parsed = parseActive(req.active, req.nowMs);
  if (!parsed.ok) return { ok: false, reason: 'active-shape', gain: 0 };
  const live = parsed.live;
  const sameCue = live.filter((v) => v.cue.id === cue.id).length;

  // 같은 큐 보이스 상한
  if (sameCue >= cue.maxVoices) return { ok: false, reason: 'cue-voice-limit', gain: 0 };

  // 전역 보이스 상한: 가득 차면 더 낮은 우선순위 보이스를 선점(steal)할 수 있을 때만 허용
  let stealEventId = null;
  if (live.length >= AUDIO_CUE_LIMITS_V48.maxVoicesGlobal) {
    const candidates = live
      .filter((v) => v.cue.priority < cue.priority && typeof v.entry.eventId === 'string')
      .sort((a, b) => a.cue.priority - b.cue.priority || a.entry.startedAtMs - b.entry.startedAtMs);
    if (candidates.length === 0) return { ok: false, reason: 'voice-limit', gain: 0 };
    stealEventId = candidates[0].entry.eventId;
  }

  return {
    ok: true,
    cueId: cue.id,
    channel: cue.channel,
    priority: cue.priority,
    gain: round4(cue.gain * master * distGain),
    durationMs: cue.durationMs,
    stealEventId,
    // 호출 측은 재생과 함께 eventId를 원자적으로 기록해야 중복이 막힌다
    recordEventId: req.eventId === undefined ? null : req.eventId,
    verification: VERIFICATION_LEVELS.module,
  };
}

// 동시 요청 큐: 우선순위 내림차순 → 요청 시각 오름차순, 중복 이벤트 제거, 상한 적용
export function planCueQueue(input) {
  const snap = snapshot(input);
  if (!snap.ok || snap.value === null || typeof snap.value !== 'object' || Array.isArray(snap.value)) {
    return { ok: false, reason: 'input-shape', queue: [] };
  }
  const req = snap.value;
  if (!Array.isArray(req.requests) || req.requests.length > 256) {
    return { ok: false, reason: 'requests-shape', queue: [] };
  }
  const limit = req.limit === undefined ? AUDIO_CUE_LIMITS_V48.maxVoicesGlobal : req.limit;
  if (!Number.isInteger(limit) || limit < 1 || limit > AUDIO_CUE_LIMITS_V48.maxVoicesGlobal) {
    return { ok: false, reason: 'limit-invalid', queue: [] };
  }
  const seenEvents = new Set();
  const items = [];
  for (const r of req.requests) {
    if (r === null || typeof r !== 'object' || Array.isArray(r)) return { ok: false, reason: 'request-shape', queue: [] };
    const cue = typeof r.cueId === 'string' ? CUE_BY_ID.get(r.cueId) : undefined;
    if (!cue) return { ok: false, reason: 'cue-unknown', queue: [] };
    if (!isFiniteNum(r.atMs) || r.atMs < 0) return { ok: false, reason: 'at-invalid', queue: [] };
    if (r.eventId !== undefined) {
      if (typeof r.eventId !== 'string' || r.eventId.length === 0 || r.eventId.length > 128) {
        return { ok: false, reason: 'event-invalid', queue: [] };
      }
      if (seenEvents.has(r.eventId)) continue; // 중복 이벤트는 조용히 1개로
      seenEvents.add(r.eventId);
    }
    items.push({ cueId: cue.id, priority: cue.priority, atMs: r.atMs, eventId: r.eventId ?? null });
  }
  items.sort((a, b) => b.priority - a.priority || a.atMs - b.atMs || (a.cueId < b.cueId ? -1 : 1));
  // 같은 큐 maxVoices 초과분은 큐에서 제외
  const perCue = new Map();
  const queue = [];
  for (const item of items) {
    const cue = CUE_BY_ID.get(item.cueId);
    const n = perCue.get(item.cueId) ?? 0;
    if (n >= cue.maxVoices) continue;
    perCue.set(item.cueId, n + 1);
    queue.push(item);
    if (queue.length >= limit) break;
  }
  return { ok: true, queue, dropped: items.length - queue.length };
}

// BGM 덕킹: 음성/고우선순위 큐가 살아 있으면 BGM을 낮춘다
export function planDucking(input) {
  const snap = snapshot(input);
  if (!snap.ok || snap.value === null || typeof snap.value !== 'object' || Array.isArray(snap.value)) {
    return { ok: false, reason: 'input-shape', bgmGain: 1 };
  }
  const req = snap.value;
  if (!isFiniteNum(req.nowMs) || req.nowMs < 0) return { ok: false, reason: 'now-invalid', bgmGain: 1 };
  const parsed = parseActive(req.active, req.nowMs);
  if (!parsed.ok) return { ok: false, reason: 'active-shape', bgmGain: 1 };
  const live = parsed.live;
  if (live.length === 0) return { ok: true, bgmGain: 1, duckDb: 0, reason: 'idle' };
  const hasVoice = live.some((v) => v.cue.channel === 'voice');
  const maxPriority = Math.max(...live.map((v) => v.cue.priority));
  let duckDb = 0;
  if (hasVoice) duckDb = -12;
  else if (maxPriority >= 5) duckDb = -9;
  else if (maxPriority >= 4) duckDb = -6;
  else if (maxPriority >= 3) duckDb = -3;
  return {
    ok: true,
    duckDb,
    bgmGain: round4(10 ** (duckDb / 20)),
    reason: hasVoice ? 'voice' : maxPriority >= 3 ? 'priority' : 'idle',
  };
}
