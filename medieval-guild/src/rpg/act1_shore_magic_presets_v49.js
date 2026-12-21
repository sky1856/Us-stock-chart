// act1_shore_magic_presets_v49.js — III1 해안 물거품 구역 + 마법진 4모드 스킬 프리셋 (순수 데이터/함수)
// 배정: PR #1 댓글 7909131189. DOM·난수 없음, 상대 import 없음(단독 모듈).
// 모든 수치는 테스트 가설이다: 본편 통합·실렌더·실기기 검증 전에는 확정값으로 취급하지 않는다.
// 입력 검증은 descriptor 스냅샷 기반 fail-closed: 접근자(getter)는 실행하지 않고 거부한다.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module_only', // 이 파일 + Node QA로 검증되는 범위
  mainIntegration: 'not_integrated', // 본편(index/dungeon3d/town) 미연결
  realRender: 'unverified', // 실렌더(three.js/WebGL) 미검증
  realDevice: 'unverified', // 실기기(iPhone Safari 등) 미검증
});

export const FOAM_ZONE_IDS = Object.freeze(['shore', 'stream', 'puddle', 'harbor_edge', 'tidal_pool']);
export const MAGIC_MODES = Object.freeze(['cast', 'telegraph', 'heal', 'buff']);
export const MAGIC_SKILL_IDS = Object.freeze([
  'ember_bolt', 'frost_shard', 'boss_slam', 'salt_eruption',
  'mend', 'tide_blessing', 'guard_aura', 'swift_sigil',
]);
export const QUALITIES = Object.freeze(['desktop', 'mobile']);

// 구역 id -> 정식 한글명 (위조 방지: 이름이 정식명과 다르면 거부)
const ZONE_NAMES = Object.freeze({
  shore: '해안 물거품',
  stream: '개울 물거품',
  puddle: '웅덩이 물거품',
  harbor_edge: '항구 가장자리 물거품',
  tidal_pool: '조수 웅덩이 물거품',
});
// 스킬 id -> 정식 모드 (모드 위조 방지)
const SKILL_MODES = Object.freeze({
  ember_bolt: 'cast', frost_shard: 'cast',
  boss_slam: 'telegraph', salt_eruption: 'telegraph',
  mend: 'heal', tide_blessing: 'heal',
  guard_aura: 'buff', swift_sigil: 'buff',
});
const SKILL_NAMES = Object.freeze({
  ember_bolt: '잿불 화살', frost_shard: '서리 파편',
  boss_slam: '우두머리 내려찍기', salt_eruption: '소금 분출',
  mend: '치유의 손길', tide_blessing: '조수의 축복',
  guard_aura: '수호의 기운', swift_sigil: '신속의 인장',
});

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype', 'toString', 'valueOf', 'hasOwnProperty']);
const ID_RE = /^[a-z][a-z0-9_]{1,63}$/;
const KO_NAME_RE = /^[가-힣][가-힣0-9 ·\-]*$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function deepFreeze(v) {
  if (v !== null && typeof v === 'object') {
    for (const k of Object.keys(v)) deepFreeze(v[k]);
    Object.freeze(v);
  }
  return v;
}
function clone(v) { return JSON.parse(JSON.stringify(v)); }

// ---- descriptor 스냅샷 (getter 미실행, 비열거 접근자 포함 탐지) ----
// 성공: {ok:true, value:{...복사본}} / 실패: {ok:false, errors:[...]}
// destructuring/프로퍼티 접근 전에 반드시 이 검사를 거친다.
function snapshotRecord(input, allowedKeys, label) {
  const errors = [];
  let isArr;
  try { isArr = Array.isArray(input); } catch { return { ok: false, errors: [`${label}: plain object required`] }; }
  if (input === null || typeof input !== 'object' || isArr) {
    return { ok: false, errors: [`${label}: plain object required`] };
  }
  let proto; let descs;
  try {
    proto = Object.getPrototypeOf(input);
    descs = Object.getOwnPropertyDescriptors(input);
  } catch { return { ok: false, errors: [`${label}: descriptors unreadable`] }; }
  if (proto !== Object.prototype && proto !== null) {
    return { ok: false, errors: [`${label}: plain object prototype required`] };
  }
  const allowed = new Set(allowedKeys);
  for (const key of Reflect.ownKeys(descs)) {
    if (typeof key === 'symbol') { errors.push(`${label}: symbol key forbidden`); continue; }
    if (FORBIDDEN_KEYS.has(key) || !allowed.has(key)) errors.push(`${label}: unknown key ${key}`);
  }
  const out = {};
  for (const key of allowedKeys) {
    const d = descs[key];
    if (!d) { errors.push(`${label}: missing ${key}`); continue; }
    if (!('value' in d)) { errors.push(`${label}: accessor forbidden ${key}`); continue; } // getter 실행 안 함
    if (!d.enumerable) { errors.push(`${label}: non-enumerable ${key}`); continue; }
    out[key] = d.value;
  }
  return errors.length ? { ok: false, errors } : { ok: true, value: out, errors: [] };
}

function snapshotArray(input, label, maxLen) {
  let isArr; let proto; let descs;
  try {
    isArr = Array.isArray(input);
    if (!isArr) return { ok: false, errors: [`${label}: array required`] };
    proto = Object.getPrototypeOf(input);
    descs = Object.getOwnPropertyDescriptors(input);
  } catch { return { ok: false, errors: [`${label}: descriptors unreadable`] }; }
  if (proto !== Array.prototype) return { ok: false, errors: [`${label}: plain array required`] };
  const lenDesc = descs.length;
  if (!lenDesc || !('value' in lenDesc) || !Number.isInteger(lenDesc.value) || lenDesc.value < 0 || lenDesc.value > maxLen) {
    return { ok: false, errors: [`${label}: invalid length`] };
  }
  const len = lenDesc.value;
  const errors = [];
  for (const key of Reflect.ownKeys(descs)) {
    if (key === 'length') continue;
    if (typeof key === 'symbol' || !/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= len) {
      errors.push(`${label}: unknown key ${String(key)}`);
    }
  }
  const out = new Array(len);
  for (let i = 0; i < len; i++) {
    const d = descs[String(i)];
    if (!d) { errors.push(`${label}: sparse index ${i}`); continue; }
    if (!('value' in d)) { errors.push(`${label}: accessor forbidden index ${i}`); continue; }
    if (!d.enumerable) { errors.push(`${label}: non-enumerable index ${i}`); continue; }
    out[i] = d.value;
  }
  return errors.length ? { ok: false, errors } : { ok: true, value: out, errors: [] };
}

function checkId(v, label, errors) {
  if (typeof v !== 'string' || FORBIDDEN_KEYS.has(v) || !ID_RE.test(v)) errors.push(`${label}: invalid id`);
}
function checkKoName(v, label, errors) {
  // 숫자만/영어 이름 거부: 한글 음절 2자 이상, 라틴 문자 금지
  if (typeof v !== 'string' || !KO_NAME_RE.test(v) || (v.match(/[가-힣]/g) || []).length < 2) {
    errors.push(`${label}: Korean name required`);
  }
}
function checkNum(v, label, min, max, errors, integer = false) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max || (integer && !Number.isInteger(v))) {
    errors.push(`${label}: number out of range [${min},${max}]`);
  }
}

// ---- 카탈로그 데이터 (수치는 테스트 가설) ----
export const FOAM_ZONES = deepFreeze([
  { id: 'shore', nameKo: '해안 물거품', densityPerM2: 14, bubbleSizeM: 0.09, lifetimeMs: 2400, riseSpeedMps: 0.12, desktopCap: 420, mobileCap: 180 },
  { id: 'stream', nameKo: '개울 물거품', densityPerM2: 9, bubbleSizeM: 0.06, lifetimeMs: 1800, riseSpeedMps: 0.2, desktopCap: 260, mobileCap: 110 },
  { id: 'puddle', nameKo: '웅덩이 물거품', densityPerM2: 5, bubbleSizeM: 0.045, lifetimeMs: 3200, riseSpeedMps: 0.05, desktopCap: 120, mobileCap: 50 },
  { id: 'harbor_edge', nameKo: '항구 가장자리 물거품', densityPerM2: 11, bubbleSizeM: 0.08, lifetimeMs: 2100, riseSpeedMps: 0.1, desktopCap: 340, mobileCap: 140 },
  { id: 'tidal_pool', nameKo: '조수 웅덩이 물거품', densityPerM2: 7, bubbleSizeM: 0.055, lifetimeMs: 2800, riseSpeedMps: 0.07, desktopCap: 180, mobileCap: 75 },
]);

export const MAGIC_CIRCLE_PRESETS = deepFreeze([
  { skillId: 'ember_bolt', nameKo: '잿불 화살', mode: 'cast', radiusM: 0.9, rotationRadPerSec: 2.4, color: '#ff7a33', opacity: 0.85, durationMs: 900, ringCount: 2, runeCount: 8 },
  { skillId: 'frost_shard', nameKo: '서리 파편', mode: 'cast', radiusM: 1.1, rotationRadPerSec: -1.8, color: '#66ccff', opacity: 0.8, durationMs: 1100, ringCount: 3, runeCount: 10 },
  { skillId: 'boss_slam', nameKo: '우두머리 내려찍기', mode: 'telegraph', radiusM: 3.2, rotationRadPerSec: 0.6, color: '#ff3344', opacity: 0.65, durationMs: 1800, ringCount: 2, runeCount: 12 },
  { skillId: 'salt_eruption', nameKo: '소금 분출', mode: 'telegraph', radiusM: 2.4, rotationRadPerSec: -0.9, color: '#ffaa22', opacity: 0.7, durationMs: 1500, ringCount: 3, runeCount: 12 },
  { skillId: 'mend', nameKo: '치유의 손길', mode: 'heal', radiusM: 1.4, rotationRadPerSec: 1.2, color: '#55dd88', opacity: 0.75, durationMs: 1600, ringCount: 2, runeCount: 8 },
  { skillId: 'tide_blessing', nameKo: '조수의 축복', mode: 'heal', radiusM: 2.0, rotationRadPerSec: -1.0, color: '#33ddbb', opacity: 0.7, durationMs: 2200, ringCount: 3, runeCount: 10 },
  { skillId: 'guard_aura', nameKo: '수호의 기운', mode: 'buff', radiusM: 1.6, rotationRadPerSec: 0.8, color: '#ffdd55', opacity: 0.6, durationMs: 4000, ringCount: 2, runeCount: 8 },
  { skillId: 'swift_sigil', nameKo: '신속의 인장', mode: 'buff', radiusM: 1.2, rotationRadPerSec: 3.0, color: '#bb88ff', opacity: 0.65, durationMs: 3500, ringCount: 2, runeCount: 6 },
]);

const ZONE_KEYS = ['id', 'nameKo', 'densityPerM2', 'bubbleSizeM', 'lifetimeMs', 'riseSpeedMps', 'desktopCap', 'mobileCap'];
const MAGIC_KEYS = ['skillId', 'nameKo', 'mode', 'radiusM', 'rotationRadPerSec', 'color', 'opacity', 'durationMs', 'ringCount', 'runeCount'];

export function validateFoamZone(input) {
  const snap = snapshotRecord(input, ZONE_KEYS, 'foamZone');
  if (!snap.ok) return { ok: false, errors: snap.errors };
  const z = snap.value; const errors = [];
  checkId(z.id, 'foamZone.id', errors);
  checkKoName(z.nameKo, 'foamZone.nameKo', errors);
  if (!FOAM_ZONE_IDS.includes(z.id)) errors.push('foamZone.id: unknown zone (forgery rejected)');
  else if (ZONE_NAMES[z.id] !== z.nameKo) errors.push('foamZone.nameKo: does not match canonical name');
  checkNum(z.densityPerM2, 'densityPerM2', 0.1, 100, errors);
  checkNum(z.bubbleSizeM, 'bubbleSizeM', 0.01, 1, errors);
  checkNum(z.lifetimeMs, 'lifetimeMs', 100, 30000, errors, true);
  checkNum(z.riseSpeedMps, 'riseSpeedMps', 0, 5, errors);
  checkNum(z.desktopCap, 'desktopCap', 1, 5000, errors, true);
  checkNum(z.mobileCap, 'mobileCap', 1, 5000, errors, true);
  if (Number.isFinite(z.desktopCap) && Number.isFinite(z.mobileCap) && z.mobileCap > z.desktopCap) {
    errors.push('mobileCap must be <= desktopCap');
  }
  return errors.length ? { ok: false, errors } : { ok: true, errors: [], value: deepFreeze(clone(z)) };
}

export function validateMagicPreset(input) {
  const snap = snapshotRecord(input, MAGIC_KEYS, 'magicPreset');
  if (!snap.ok) return { ok: false, errors: snap.errors };
  const p = snap.value; const errors = [];
  checkId(p.skillId, 'magicPreset.skillId', errors);
  checkKoName(p.nameKo, 'magicPreset.nameKo', errors);
  if (!MAGIC_SKILL_IDS.includes(p.skillId)) errors.push('magicPreset.skillId: unknown skill (forgery rejected)');
  else {
    if (SKILL_NAMES[p.skillId] !== p.nameKo) errors.push('magicPreset.nameKo: does not match canonical name');
    if (SKILL_MODES[p.skillId] !== p.mode) errors.push('magicPreset.mode: does not match canonical mode (forgery rejected)');
  }
  if (!MAGIC_MODES.includes(p.mode)) errors.push('magicPreset.mode: must be cast/telegraph/heal/buff');
  checkNum(p.radiusM, 'radiusM', 0.1, 20, errors);
  checkNum(p.rotationRadPerSec, 'rotationRadPerSec', -20, 20, errors);
  if (typeof p.color !== 'string' || !COLOR_RE.test(p.color)) errors.push('color: #rrggbb required');
  checkNum(p.opacity, 'opacity', 0.05, 1, errors);
  checkNum(p.durationMs, 'durationMs', 100, 60000, errors, true);
  checkNum(p.ringCount, 'ringCount', 1, 8, errors, true);
  checkNum(p.runeCount, 'runeCount', 0, 64, errors, true);
  if (p.mode === 'telegraph' && Number.isFinite(p.durationMs) && p.durationMs < 800) {
    errors.push('telegraph durationMs must be >= 800 (readable warning hypothesis)');
  }
  return errors.length ? { ok: false, errors } : { ok: true, errors: [], value: deepFreeze(clone(p)) };
}

export function validateCatalogs(input) {
  const snap = snapshotRecord(input, ['foamZones', 'magicPresets'], 'catalogs');
  if (!snap.ok) return { ok: false, errors: snap.errors };
  const errors = [];
  const zones = snapshotArray(snap.value.foamZones, 'foamZones', 64);
  const presets = snapshotArray(snap.value.magicPresets, 'magicPresets', 128);
  if (!zones.ok) errors.push(...zones.errors);
  if (!presets.ok) errors.push(...presets.errors);
  if (errors.length) return { ok: false, errors };

  const seenZones = new Set();
  for (const z of zones.value) {
    const r = validateFoamZone(z);
    if (!r.ok) { errors.push(...r.errors); continue; }
    if (seenZones.has(r.value.id)) errors.push(`duplicate foam zone ${r.value.id}`);
    seenZones.add(r.value.id);
  }
  for (const id of FOAM_ZONE_IDS) if (!seenZones.has(id)) errors.push(`missing foam zone ${id}`);
  if (zones.value.length !== FOAM_ZONE_IDS.length) errors.push('foamZones length must equal canonical zone count');

  const seenSkills = new Set(); const modeCounts = { cast: 0, telegraph: 0, heal: 0, buff: 0 };
  for (const p of presets.value) {
    const r = validateMagicPreset(p);
    if (!r.ok) { errors.push(...r.errors); continue; }
    if (seenSkills.has(r.value.skillId)) errors.push(`duplicate magic skill ${r.value.skillId}`);
    seenSkills.add(r.value.skillId);
    modeCounts[r.value.mode] += 1;
  }
  for (const id of MAGIC_SKILL_IDS) if (!seenSkills.has(id)) errors.push(`missing magic skill ${id}`);
  if (presets.value.length !== MAGIC_SKILL_IDS.length) errors.push('magicPresets length must equal canonical skill count');
  for (const m of MAGIC_MODES) if (modeCounts[m] < 1) errors.push(`missing magic mode ${m}`);
  return { ok: errors.length === 0, errors };
}

function findZone(id) {
  if (typeof id !== 'string' || FORBIDDEN_KEYS.has(id) || !FOAM_ZONE_IDS.includes(id)) return null;
  return FOAM_ZONES.find((z) => z.id === id) || null;
}
function findPreset(skillId) {
  if (typeof skillId !== 'string' || FORBIDDEN_KEYS.has(skillId) || !MAGIC_SKILL_IDS.includes(skillId)) return null;
  return MAGIC_CIRCLE_PRESETS.find((p) => p.skillId === skillId) || null;
}

export function getFoamZone(id) { const z = findZone(id); return z ? deepFreeze(clone(z)) : null; }
export function listFoamZones() { return deepFreeze(clone(FOAM_ZONES)); }
export function getMagicPreset(skillId) { const p = findPreset(skillId); return p ? deepFreeze(clone(p)) : null; }
export function listMagicModes() { return Object.freeze([...MAGIC_MODES]); }
export function listMagicPresets(mode) {
  if (mode === undefined) return deepFreeze(clone(MAGIC_CIRCLE_PRESETS));
  if (!MAGIC_MODES.includes(mode)) return null;
  return deepFreeze(clone(MAGIC_CIRCLE_PRESETS.filter((p) => p.mode === mode)));
}

// 결정적 샘플링 (난수 금지): 32비트 정수 LCG
function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

export function planFoamZone(zoneId, options) {
  const zone = findZone(zoneId);
  if (!zone) return { ok: false, errors: ['unknown foam zone'] };
  const snap = snapshotRecord(options, ['quality', 'areaM2', 'seed'], 'foamPlanOptions');
  if (!snap.ok) return { ok: false, errors: snap.errors };
  const { quality, areaM2, seed } = snap.value; const errors = [];
  if (!QUALITIES.includes(quality)) errors.push('quality must be desktop/mobile');
  checkNum(areaM2, 'areaM2', 0.01, 10000, errors);
  checkNum(seed, 'seed', 0, 4294967295, errors, true);
  if (errors.length) return { ok: false, errors };
  const cap = quality === 'mobile' ? zone.mobileCap : zone.desktopCap;
  const particleCount = Math.min(cap, Math.max(0, Math.round(zone.densityPerM2 * areaM2)));
  const rand = lcg(seed);
  const samples = [];
  for (let i = 0; i < particleCount; i++) {
    samples.push(Object.freeze({
      u: rand(), v: rand(),
      sizeM: zone.bubbleSizeM * (0.6 + 0.8 * rand()),
      phaseMs: Math.floor(rand() * zone.lifetimeMs),
    }));
  }
  return {
    ok: true, errors: [],
    value: deepFreeze({
      zoneId: zone.id, nameKo: zone.nameKo, quality, cap, particleCount,
      capped: particleCount >= cap && zone.densityPerM2 * areaM2 > cap,
      lifetimeMs: zone.lifetimeMs, riseSpeedMps: zone.riseSpeedMps, samples,
    }),
  };
}

export function planMagicCircle(skillId, options) {
  const preset = findPreset(skillId);
  if (!preset) return { ok: false, errors: ['unknown magic skill'] };
  const snap = snapshotRecord(options, ['quality', 'elapsedMs'], 'magicPlanOptions');
  if (!snap.ok) return { ok: false, errors: snap.errors };
  const { quality, elapsedMs } = snap.value; const errors = [];
  if (!QUALITIES.includes(quality)) errors.push('quality must be desktop/mobile');
  checkNum(elapsedMs, 'elapsedMs', 0, 600000, errors);
  if (errors.length) return { ok: false, errors };
  const progress = Math.min(1, elapsedMs / preset.durationMs);
  // 투명도 포락선 가설: 시작/끝 20% 구간 페이드, telegraph는 충전 진행도 별도 제공
  const fade = Math.min(1, progress / 0.2, (1 - progress) / 0.2);
  const ringRadiiM = [];
  for (let i = 0; i < preset.ringCount; i++) ringRadiiM.push(preset.radiusM * ((i + 1) / preset.ringCount));
  const runeAnglesRad = [];
  for (let i = 0; i < preset.runeCount; i++) runeAnglesRad.push((2 * Math.PI * i) / Math.max(1, preset.runeCount));
  return {
    ok: true, errors: [],
    value: deepFreeze({
      skillId: preset.skillId, mode: preset.mode, quality,
      radiusM: preset.radiusM, color: preset.color.toLowerCase(),
      opacity: preset.opacity * Math.max(0, fade),
      progress, chargeProgress: preset.mode === 'telegraph' ? progress : null,
      rotationRad: preset.rotationRadPerSec * (elapsedMs / 1000),
      ringRadiiM, runeAnglesRad,
      // 모바일 룬 상한 가설: desktop 전량, mobile 절반(올림)
      visibleRuneCount: quality === 'mobile' ? Math.ceil(preset.runeCount / 2) : preset.runeCount,
      active: elapsedMs < preset.durationMs,
    }),
  };
}

export function qualityBudget(input) {
  const snap = snapshotRecord(input, ['quality', 'foamZoneIds', 'skillIds'], 'budgetInput');
  if (!snap.ok) return { ok: false, errors: snap.errors };
  const { quality } = snap.value; const errors = [];
  if (!QUALITIES.includes(quality)) errors.push('quality must be desktop/mobile');
  const zoneIds = snapshotArray(snap.value.foamZoneIds, 'foamZoneIds', 64);
  const skillIds = snapshotArray(snap.value.skillIds, 'skillIds', 128);
  if (!zoneIds.ok) errors.push(...zoneIds.errors);
  if (!skillIds.ok) errors.push(...skillIds.errors);
  if (errors.length) return { ok: false, errors };

  const seenZ = new Set(); let foamCapTotal = 0; let foamDesktopTotal = 0;
  for (const id of zoneIds.value) {
    const z = findZone(id);
    if (!z) { errors.push(`unknown foam zone ${String(id)}`); continue; }
    if (seenZ.has(id)) { errors.push(`duplicate foam zone ${id}`); continue; }
    seenZ.add(id);
    foamCapTotal += quality === 'mobile' ? z.mobileCap : z.desktopCap;
    foamDesktopTotal += z.desktopCap;
  }
  const seenS = new Set(); let runeTotal = 0; let ringTotal = 0;
  for (const id of skillIds.value) {
    const p = findPreset(id);
    if (!p) { errors.push(`unknown magic skill ${String(id)}`); continue; }
    if (seenS.has(id)) { errors.push(`duplicate magic skill ${id}`); continue; }
    seenS.add(id);
    runeTotal += quality === 'mobile' ? Math.ceil(p.runeCount / 2) : p.runeCount;
    ringTotal += p.ringCount;
  }
  if (errors.length) return { ok: false, errors };
  if (quality === 'mobile' && foamCapTotal > foamDesktopTotal) return { ok: false, errors: ['mobile budget exceeds desktop'] };
  return {
    ok: true, errors: [],
    value: deepFreeze({ quality, foamCapTotal, foamDesktopTotal, runeTotal, ringTotal, zoneCount: seenZ.size, skillCount: seenS.size }),
  };
}
