// EEE6 — 1막 사운드 믹스 프리셋(마을·필드·카타콤·보스전·컷신) 순수 로직 팩
// 순수 ES module. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 검증을 대체하지 않는다.
// 실제 오디오 재생·믹싱은 본편이 담당하고, 이 모듈은 볼륨·크로스페이드·덕킹 계획만 반환한다.
export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only', integration: 'not-verified', device: 'not-verified',
});
export const ZONES = Object.freeze(['town', 'field', 'catacombs', 'boss', 'cutscene']);
export const CHANNELS = Object.freeze(['bgm', 'sfx', 'ambience', 'voice', 'ui']);
export const FADE_CURVES = Object.freeze(['linear', 'equal_power', 'smoothstep']);
export const DUCK_TRIGGERS = Object.freeze(['voice_line', 'boss_roar', 'cutscene_dialogue', 'ui_alert']);
export const CAPS = Object.freeze({
  volumePct: 100, crossfadeMs: 6000, duckAmountPct: 60,
  attackMs: 1000, releaseMs: 5000, reverbWetPct: 80, priority: 100,
});
const ZONE_SET = new Set(ZONES), CURVE_SET = new Set(FADE_CURVES), TRIGGER_SET = new Set(DUCK_TRIGGERS);
const ID_RE = /^[a-z][a-z0-9_]{2,47}$/;
const KO_RE = /^[가-힣][가-힣 ]{0,23}$/;
// 구역별 정본 트랙. 다른 구역 트랙을 끼워 넣은 프리셋은 위조로 거부한다.
export const ZONE_TRACKS = Object.freeze({
  town: 'bgm_arden_town', field: 'bgm_blood_wasteland', catacombs: 'bgm_catacombs_deep',
  boss: 'bgm_blood_lord_boss', cutscene: 'bgm_cutscene_theme',
});
export const ZONE_AMBIENCE = Object.freeze({
  town: 'amb_town_bells', field: 'amb_field_wind', catacombs: 'amb_catacomb_drips',
  boss: 'amb_boss_arena_fire', cutscene: 'amb_cutscene_room',
});

const P = (zone, labelKo, volumes, crossfadeMs, fadeCurve, reverbWetPct, priority, duck) => Object.freeze({
  id: `mix_${zone}`, zone, labelKo, bgmTrackId: ZONE_TRACKS[zone], ambienceId: ZONE_AMBIENCE[zone],
  volumes: Object.freeze({ ...volumes }), crossfadeMs, fadeCurve, reverbWetPct, priority,
  duck: Object.freeze({ target: 'bgm', ...duck }),
});
export const SOUND_MIX_PRESETS = Object.freeze([
  P('town', '아르덴 성 마을', { bgm: 45, sfx: 55, ambience: 70, voice: 80, ui: 60 },
    2500, 'equal_power', 10, 10, { trigger: 'voice_line', amountPct: 35, attackMs: 120, releaseMs: 800 }),
  P('field', '피의 황무지 필드', { bgm: 55, sfx: 75, ambience: 60, voice: 80, ui: 60 },
    2000, 'equal_power', 15, 20, { trigger: 'voice_line', amountPct: 30, attackMs: 100, releaseMs: 700 }),
  P('catacombs', '카타콤 심층', { bgm: 40, sfx: 80, ambience: 45, voice: 75, ui: 55 },
    1800, 'smoothstep', 55, 30, { trigger: 'ui_alert', amountPct: 25, attackMs: 80, releaseMs: 600 }),
  P('boss', '아즈고라스 보스전', { bgm: 80, sfx: 90, ambience: 35, voice: 85, ui: 60 },
    800, 'equal_power', 35, 50, { trigger: 'boss_roar', amountPct: 40, attackMs: 50, releaseMs: 1200 }),
  P('cutscene', '컷신 대사', { bgm: 35, sfx: 40, ambience: 30, voice: 100, ui: 50 },
    3000, 'smoothstep', 20, 40, { trigger: 'cutscene_dialogue', amountPct: 50, attackMs: 150, releaseMs: 1000 }),
]);
const BY_ZONE = new Map(SOUND_MIX_PRESETS.map((p) => [p.zone, p]));

// --- descriptor 전용 스냅샷 (getter 미실행, sparse/접근자 fail-closed) ---
function snapshotObject(input, allowedKeys) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const proto = Object.getPrototypeOf(input);
  if (proto !== Object.prototype && proto !== null) return null;
  const out = {};
  for (const key of Reflect.ownKeys(input)) {
    if (typeof key !== 'string' || !allowedKeys.includes(key)) return null;
    const d = Object.getOwnPropertyDescriptor(input, key);
    if (!d || !('value' in d)) return null;
    out[key] = d.value;
  }
  return out;
}
function snapshotArray(input, maxLen) {
  if (!Array.isArray(input) || input.length > maxLen) return null;
  const out = [];
  for (let i = 0; i < input.length; i++) {
    const d = Object.getOwnPropertyDescriptor(input, String(i));
    if (!d || !('value' in d)) return null;
    out.push(d.value);
  }
  for (const key of Reflect.ownKeys(input)) {
    if (key !== 'length' && !/^(0|[1-9]\d*)$/.test(String(key))) return null;
  }
  return out;
}
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const fail = (reason) => Object.freeze({ ok: false, reason });

export function validatePreset(input) {
  const p = snapshotObject(input, ['id', 'zone', 'labelKo', 'bgmTrackId', 'ambienceId',
    'volumes', 'crossfadeMs', 'fadeCurve', 'reverbWetPct', 'priority', 'duck']);
  if (!p) return fail('preset-shape');
  if (!ZONE_SET.has(p.zone)) return fail('preset-zone');
  if (p.id !== `mix_${p.zone}`) return fail('preset-id');
  if (typeof p.labelKo !== 'string' || !KO_RE.test(p.labelKo)) return fail('preset-label');
  if (p.bgmTrackId !== ZONE_TRACKS[p.zone] || p.ambienceId !== ZONE_AMBIENCE[p.zone]) return fail('preset-track');
  const v = snapshotObject(p.volumes, CHANNELS.slice());
  if (!v || CHANNELS.some((c) => !isInt(v[c], 0, CAPS.volumePct))) return fail('preset-volumes');
  if (!isInt(p.crossfadeMs, 0, CAPS.crossfadeMs)) return fail('preset-crossfade');
  if (!CURVE_SET.has(p.fadeCurve)) return fail('preset-curve');
  if (!isInt(p.reverbWetPct, 0, CAPS.reverbWetPct)) return fail('preset-reverb');
  if (!isInt(p.priority, 0, CAPS.priority)) return fail('preset-priority');
  const d = snapshotObject(p.duck, ['target', 'trigger', 'amountPct', 'attackMs', 'releaseMs']);
  if (!d || d.target !== 'bgm' || !TRIGGER_SET.has(d.trigger)
    || !isInt(d.amountPct, 0, CAPS.duckAmountPct)
    || !isInt(d.attackMs, 1, CAPS.attackMs) || !isInt(d.releaseMs, 1, CAPS.releaseMs)
    || d.attackMs > d.releaseMs) return fail('preset-duck');
  // 구역 성격 규칙: 보스전은 빠르고 크게, 컷신은 대사 우선, 마을은 환경음 우선.
  if (p.zone === 'boss' && (v.bgm < 70 || v.sfx < 85 || p.crossfadeMs > 1200)) return fail('boss-mix');
  if (p.zone === 'cutscene' && (v.voice < 95 || v.bgm > 45 || v.sfx > 50 || p.crossfadeMs < 2000)) return fail('cutscene-mix');
  if (p.zone === 'town' && (v.ambience < v.bgm || v.bgm > 55)) return fail('town-mix');
  if (p.zone === 'catacombs' && (p.reverbWetPct < 40 || v.ambience >= v.sfx)) return fail('catacombs-mix');
  if (p.zone === 'field' && v.sfx <= v.bgm) return fail('field-mix');
  return Object.freeze({ ok: true, reason: null });
}

export function validateCatalog(input = SOUND_MIX_PRESETS) {
  const list = snapshotArray(input, 16);
  if (!list || list.length !== ZONES.length) return fail('catalog-size');
  const zones = new Set(), labels = new Set(), priorities = new Map();
  for (const item of list) {
    const v = validatePreset(item);
    if (!v.ok) return v;
    const p = snapshotObject(item, ['id', 'zone', 'labelKo', 'bgmTrackId', 'ambienceId',
      'volumes', 'crossfadeMs', 'fadeCurve', 'reverbWetPct', 'priority', 'duck']);
    if (zones.has(p.zone) || labels.has(p.labelKo)) return fail('catalog-duplicate');
    zones.add(p.zone); labels.add(p.labelKo); priorities.set(p.zone, p.priority);
  }
  if (ZONES.some((z) => !zones.has(z))) return fail('catalog-coverage');
  // 우선순위: 보스 > 컷신 > 카타콤 > 필드 > 마을 (전투·대사가 마을 음악에 밀리지 않게)
  const order = ['boss', 'cutscene', 'catacombs', 'field', 'town'];
  for (let i = 1; i < order.length; i++) {
    if (priorities.get(order[i - 1]) <= priorities.get(order[i])) return fail('catalog-priority');
  }
  return Object.freeze({ ok: true, reason: null, count: list.length });
}

export function getPreset(zone) {
  return ZONE_SET.has(zone) ? BY_ZONE.get(zone) : null;
}
export function listPresets() {
  return Object.freeze(SOUND_MIX_PRESETS.slice());
}

// 크로스페이드 게인 샘플. t=0에서 이전 트랙만, t=1에서 새 트랙만 들린다.
export function sampleCrossfade(curve, t) {
  if (!CURVE_SET.has(curve) || typeof t !== 'number' || !Number.isFinite(t) || t < 0 || t > 1) {
    return fail('crossfade-input');
  }
  let fromGain, toGain;
  if (curve === 'linear') { fromGain = 1 - t; toGain = t; }
  else if (curve === 'equal_power') {
    fromGain = Math.cos(t * Math.PI / 2); toGain = Math.sin(t * Math.PI / 2);
  } else { const s = t * t * (3 - 2 * t); fromGain = 1 - s; toGain = s; }
  const round = (x) => Math.round(x * 10000) / 10000;
  return Object.freeze({ ok: true, reason: null, fromGain: round(fromGain), toGain: round(toGain) });
}

// 구역 전환 계획. 사용자 볼륨(마스터/BGM/SFX)을 프리셋에 곱해 실효 볼륨을 낸다.
export function planTransition(input) {
  const req = snapshotObject(input, ['fromZone', 'toZone', 'masterPct', 'bgmPct', 'sfxPct', 'muted', 'reducedMotion']);
  if (!req || !ZONE_SET.has(req.fromZone) || !ZONE_SET.has(req.toZone)) return fail('transition-zone');
  const master = req.masterPct === undefined ? 100 : req.masterPct;
  const userBgm = req.bgmPct === undefined ? 100 : req.bgmPct;
  const userSfx = req.sfxPct === undefined ? 100 : req.sfxPct;
  if (!isInt(master, 0, 100) || !isInt(userBgm, 0, 100) || !isInt(userSfx, 0, 100)) return fail('transition-volume');
  if ((req.muted !== undefined && typeof req.muted !== 'boolean')
    || (req.reducedMotion !== undefined && typeof req.reducedMotion !== 'boolean')) return fail('transition-flag');
  const from = BY_ZONE.get(req.fromZone), to = BY_ZONE.get(req.toZone);
  const same = req.fromZone === req.toZone;
  const scale = (base, user) => (req.muted ? 0 : Math.round(base * master / 100 * user / 100));
  const volumes = Object.freeze({
    bgm: scale(to.volumes.bgm, userBgm), sfx: scale(to.volumes.sfx, userSfx),
    ambience: scale(to.volumes.ambience, 100), voice: scale(to.volumes.voice, 100),
    ui: scale(to.volumes.ui, 100),
  });
  // 움직임 축소 설정에서는 긴 페이드를 줄여 화면 전환과 어긋나지 않게 한다.
  const crossfadeMs = same ? 0 : (req.reducedMotion ? Math.min(to.crossfadeMs, 800) : to.crossfadeMs);
  return Object.freeze({
    ok: true, reason: null, fromZone: req.fromZone, toZone: req.toZone,
    trackChange: !same, fromTrackId: from.bgmTrackId, toTrackId: to.bgmTrackId,
    ambienceId: to.ambienceId, volumes, crossfadeMs, fadeCurve: to.fadeCurve,
    reverbWetPct: to.reverbWetPct, priority: to.priority, duck: to.duck,
    atomicSave: 'mix-state-and-zone-in-one-write',
  });
}

// 덕킹 계획. 프리셋 트리거와 일치할 때만 BGM을 낮춘다.
export function planDuck(input) {
  const req = snapshotObject(input, ['zone', 'trigger', 'active']);
  if (!req || !ZONE_SET.has(req.zone) || !TRIGGER_SET.has(req.trigger)
    || typeof req.active !== 'boolean') return fail('duck-input');
  const preset = BY_ZONE.get(req.zone);
  const applies = req.active && preset.duck.trigger === req.trigger;
  const bgmPct = applies
    ? Math.round(preset.volumes.bgm * (100 - preset.duck.amountPct) / 100)
    : preset.volumes.bgm;
  return Object.freeze({
    ok: true, reason: null, zone: req.zone, ducked: applies, bgmPct,
    attackMs: preset.duck.attackMs, releaseMs: preset.duck.releaseMs,
  });
}
