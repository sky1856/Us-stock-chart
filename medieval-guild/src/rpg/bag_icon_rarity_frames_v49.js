// PPP4 bag_icon_rarity_frames_v49.js — 가방 장비 종류×등급 프레임/광채/아이콘 매핑 메타 (신규, 본편 미연결)
// 눈 편한 차분한 톤: 저채도 프레임, 약한 정적 광채(펄스/깜빡임 없음), 등급은 색+모양(모서리·핍·장식)으로 이중 구분.
// 순수 ES module. DOM/Math.random/외부 참조 없음. 오염 입력은 descriptor 스냅샷으로 fail-closed(getter 미실행).
// 색·수치는 테스트 가설이며 실제 화면/실기기 가독성은 별도 검증 대상이다.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa',
  catalogIntegrity: 'module-qa',
  contrastMath: 'module-qa',
  browserRender: 'unverified',
  mainGameIntegration: 'unverified',
  realDevice: 'unverified',
});

export const EQUIPMENT_KINDS = Object.freeze(['weapon', 'shield', 'helm', 'armor', 'gloves', 'boots', 'ring', 'amulet']);
export const RARITIES = Object.freeze(['common', 'rare', 'epic', 'legendary']);
export const FRAME_STATES = Object.freeze(['normal', 'selected', 'disabled', 'locked']);
export const EXPECTED_FRAME_COUNT = EQUIPMENT_KINDS.length * RARITIES.length; // 32
// 차분한 톤 상한/대비 하한 (검증 기준)
export const CALM_LIMITS = Object.freeze({
  maxFrameSaturation: 0.55, // HSL 채도 상한 — 네온/형광 배제
  maxGlowOpacity: 0.28,
  minFrameContrast: 3, // 비텍스트 UI 대비(WCAG 1.4.11 수준)
  minLabelContrast: 4.5, // 텍스트 대비(WCAG AA)
});

// 종류별 아이콘 매핑 메타. iconId는 기존 아이콘 카탈로그 id와 맞춘 매핑일 뿐, 연결 자체는 미검증.
const KIND_META = Object.freeze({
  weapon: { labelKo: '무기', iconId: 'longsword', motif: 'blade', iconScale: 0.88, opticalOffsetY: 0 },
  shield: { labelKo: '방패', iconId: 'shield', motif: 'crest', iconScale: 0.84, opticalOffsetY: 0 },
  helm: { labelKo: '투구', iconId: 'helm', motif: 'arch', iconScale: 0.82, opticalOffsetY: 1 },
  armor: { labelKo: '갑옷', iconId: 'cuirass', motif: 'plate', iconScale: 0.86, opticalOffsetY: 0 },
  gloves: { labelKo: '장갑', iconId: 'gauntlets', motif: 'cuff', iconScale: 0.8, opticalOffsetY: 1 },
  boots: { labelKo: '신발', iconId: 'boots', motif: 'sole', iconScale: 0.82, opticalOffsetY: -1 },
  ring: { labelKo: '반지', iconId: 'ring', motif: 'gem_circle', iconScale: 0.78, opticalOffsetY: 1 },
  amulet: { labelKo: '목걸이', iconId: 'amulet', motif: 'pendant_drop', iconScale: 0.8, opticalOffsetY: 0 },
});

// 등급별 프레임. 색만이 아니라 cornerShape/pips/ornament/pattern이 함께 달라져 색각 이상에서도 구분된다.
const RARITY_META = Object.freeze({
  common: {
    rank: 1, labelKo: '일반', frameColor: '#9aa3ad', innerColor: '#565d66', background: '#262a30',
    glowColor: '#6b7280', glowOpacity: 0.05, glowRadiusPct: 55, glowBlurPx: 6, labelColor: '#d6dae0',
    frameWidthPx: 1, borderStyle: 'solid', cornerShape: 'rounded', cornerRadiusPx: 8,
    ornamentShape: 'none', ornamentCount: 0, pips: 1, pattern: 'plain',
  },
  rare: {
    rank: 2, labelKo: '희귀', frameColor: '#7fa8c9', innerColor: '#4a6a86', background: '#232c36',
    glowColor: '#5b84a8', glowOpacity: 0.12, glowRadiusPct: 65, glowBlurPx: 8, labelColor: '#cfe2f2',
    frameWidthPx: 2, borderStyle: 'solid', cornerShape: 'chamfered', cornerRadiusPx: 4,
    ornamentShape: 'dot', ornamentCount: 2, pips: 2, pattern: 'corner_ticks',
  },
  epic: {
    rank: 3, labelKo: '영웅', frameColor: '#a48fc4', innerColor: '#6a5a86', background: '#2b2736',
    glowColor: '#7d6ba3', glowOpacity: 0.18, glowRadiusPct: 75, glowBlurPx: 10, labelColor: '#e2d9f2',
    frameWidthPx: 2, borderStyle: 'double', cornerShape: 'notched', cornerRadiusPx: 3,
    ornamentShape: 'diamond', ornamentCount: 4, pips: 3, pattern: 'diamond_corners',
  },
  legendary: {
    rank: 4, labelKo: '전설', frameColor: '#c9a86a', innerColor: '#8a7040', background: '#332b20',
    glowColor: '#a8894f', glowOpacity: 0.24, glowRadiusPct: 85, glowBlurPx: 12, labelColor: '#f0dfba',
    frameWidthPx: 3, borderStyle: 'double', cornerShape: 'crowned', cornerRadiusPx: 3,
    ornamentShape: 'crown', ornamentCount: 4, pips: 4, pattern: 'crown_corners',
  },
});

const HEX_RE = /^#[0-9a-f]{6}$/;
const MAX_DEPTH = 6;
const MAX_ARRAY = 64;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// descriptor 스냅샷: getter를 실행하지 않고, sparse/accessor/심볼키/금지키/순환/공유참조/비유한수를 거부한다.
function snap(v, depth = 0, seen = new Set()) {
  if (depth > MAX_DEPTH) return undefined;
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) && !Object.is(v, -0) ? v : undefined;
  if (typeof v !== 'object') return undefined; // undefined/function/symbol/bigint 거부
  if (seen.has(v)) return undefined; // 순환·공유 참조(별칭 변조) 거부
  seen.add(v);
  if (Object.getOwnPropertySymbols(v).length > 0) return undefined;
  if (Array.isArray(v)) {
    if (v.length > MAX_ARRAY) return undefined;
    // 인덱스 외 own 키(예: arr.extra)도 거부
    if (Object.getOwnPropertyNames(v).length !== v.length + 1) return undefined; // +length
    const out = [];
    for (let i = 0; i < v.length; i += 1) {
      const d = Object.getOwnPropertyDescriptor(v, i);
      if (!d || !('value' in d) || !d.enumerable) return undefined; // sparse/accessor 거부
      const s = snap(d.value, depth + 1, seen);
      if (s === undefined) return undefined;
      out.push(s);
    }
    return out;
  }
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) return undefined;
  const out = {};
  for (const k of Object.getOwnPropertyNames(v)) {
    if (FORBIDDEN_KEYS.has(k)) return undefined;
    const d = Object.getOwnPropertyDescriptor(v, k);
    if (!d || !('value' in d) || !d.enumerable) return undefined;
    const s = snap(d.value, depth + 1, seen);
    if (s === undefined) return undefined;
    out[k] = s;
  }
  return out;
}

function deepFreeze(v) {
  if (v !== null && typeof v === 'object') {
    for (const k of Object.keys(v)) deepFreeze(v[k]);
    Object.freeze(v);
  }
  return v;
}
function deepCopy(v) {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(deepCopy);
  const out = {};
  for (const k of Object.keys(v)) out[k] = deepCopy(v[k]);
  return out;
}
const exactKeys = (obj, keys) => {
  const ks = Object.keys(obj);
  return ks.length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(obj, k));
};

// --- 색 수학 (순수) ---
function parseHex(hex) {
  if (typeof hex !== 'string' || !HEX_RE.test(hex)) return null;
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
}
export function relativeLuminance(hex) {
  const rgb = parseHex(hex);
  if (!rgb) return null;
  const lin = rgb.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}
export function contrastRatio(a, b) {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  if (la === null || lb === null) return null;
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}
export function hslSaturation(hex) {
  const rgb = parseHex(hex);
  if (!rgb) return null;
  const max = Math.max(...rgb);
  const min = Math.min(...rgb);
  if (max === min) return 0;
  const l = (max + min) / 2;
  return (max - min) / (1 - Math.abs(2 * l - 1));
}

// --- 카탈로그 생성 (종류×등급 전 조합, 항목마다 독립 객체) ---
function buildEntry(kind, rarity) {
  const k = KIND_META[kind];
  const r = RARITY_META[rarity];
  return {
    id: `${kind}_${rarity}`,
    kind,
    kindLabelKo: k.labelKo,
    rarity,
    rarityLabelKo: r.labelKo,
    rank: r.rank,
    frame: {
      color: r.frameColor, innerColor: r.innerColor, widthPx: r.frameWidthPx,
      borderStyle: r.borderStyle, cornerShape: r.cornerShape, cornerRadiusPx: r.cornerRadiusPx,
      ornamentShape: r.ornamentShape, ornamentCount: r.ornamentCount, pips: r.pips, pattern: r.pattern,
    },
    background: {
      base: r.background, gradient: 'radial',
      glowColor: r.glowColor, glowOpacity: r.glowOpacity, glowRadiusPct: r.glowRadiusPct,
      glowBlurPx: r.glowBlurPx, pulse: 'none', // 정적 광채만 — 깜빡임/펄스로 눈 피로 유발 금지
    },
    icon: { iconId: k.iconId, motif: k.motif, scale: k.iconScale, anchor: 'center', opticalOffsetY: k.opticalOffsetY },
    text: { labelColor: r.labelColor },
    accessibility: {
      // 색을 못 봐도 등급을 알 수 있는 모양 단서 (렌더러가 반드시 함께 그려야 함)
      shapeCue: `${r.cornerShape}+pips${r.pips}+${r.pattern}`,
      colorOnly: false,
    },
  };
}

export const BAG_ICON_RARITY_FRAMES = deepFreeze(
  EQUIPMENT_KINDS.flatMap((kind) => RARITIES.map((rarity) => buildEntry(kind, rarity))),
);

const ENTRY_KEYS = Object.freeze(['id', 'kind', 'kindLabelKo', 'rarity', 'rarityLabelKo', 'rank', 'frame', 'background', 'icon', 'text', 'accessibility']);
const FRAME_KEYS = Object.freeze(['color', 'innerColor', 'widthPx', 'borderStyle', 'cornerShape', 'cornerRadiusPx', 'ornamentShape', 'ornamentCount', 'pips', 'pattern']);
const BG_KEYS = Object.freeze(['base', 'gradient', 'glowColor', 'glowOpacity', 'glowRadiusPct', 'glowBlurPx', 'pulse']);
const ICON_KEYS = Object.freeze(['iconId', 'motif', 'scale', 'anchor', 'opticalOffsetY']);

// 카탈로그 검증: 구조·완전성·중복·대비·차분한 톤·등급 모양 구분을 검사하고,
// 마지막으로 정규 카탈로그와 바이트 단위 동일성까지 요구해 임의 변조를 거부한다(fail-closed).
export function validateFrameCatalog(catalog = BAG_ICON_RARITY_FRAMES) {
  const cat = snap(catalog);
  if (!Array.isArray(cat)) return { ok: false, errors: ['catalog:not-dense-snapshot'] };
  const errors = [];
  if (cat.length !== EXPECTED_FRAME_COUNT) errors.push(`catalog:count:${cat.length}`);
  const seenIds = new Set();
  const seenPairs = new Set();
  const rarityShapes = new Map(); // rarity -> shape signature (등급 간 서로 달라야 함)
  const byKindGlow = new Map(); // kind -> 등급순 glowOpacity (단조 증가 확인)
  for (let i = 0; i < cat.length; i += 1) {
    const e = cat[i];
    const label = e && typeof e.id === 'string' ? e.id : `catalog[${i}]`;
    if (!e || typeof e !== 'object' || Array.isArray(e) || !exactKeys(e, ENTRY_KEYS)) { errors.push(`${label}:shape`); continue; }
    if (seenIds.has(e.id)) errors.push(`${label}:duplicate-id`);
    seenIds.add(e.id);
    if (!EQUIPMENT_KINDS.includes(e.kind) || !RARITIES.includes(e.rarity)) { errors.push(`${label}:kind-rarity`); continue; }
    if (e.id !== `${e.kind}_${e.rarity}`) errors.push(`${label}:id-mismatch`);
    const pair = `${e.kind}/${e.rarity}`;
    if (seenPairs.has(pair)) errors.push(`${label}:duplicate-pair`);
    seenPairs.add(pair);
    if (e.rank !== RARITIES.indexOf(e.rarity) + 1) errors.push(`${label}:rank`);
    const f = e.frame; const b = e.background; const ic = e.icon;
    if (!f || !exactKeys(f, FRAME_KEYS) || !b || !exactKeys(b, BG_KEYS) || !ic || !exactKeys(ic, ICON_KEYS)
      || !e.text || !exactKeys(e.text, ['labelColor'])
      || !e.accessibility || !exactKeys(e.accessibility, ['shapeCue', 'colorOnly'])) {
      errors.push(`${label}:sub-shape`); continue;
    }
    for (const hex of [f.color, f.innerColor, b.base, b.glowColor, e.text.labelColor]) {
      if (typeof hex !== 'string' || !HEX_RE.test(hex)) errors.push(`${label}:bad-hex:${hex}`);
    }
    if (errors.some((x) => x.startsWith(`${label}:bad-hex`))) continue;
    // 대비: 프레임은 배경 대비 3:1 이상, 등급 라벨 텍스트는 4.5:1 이상
    if (contrastRatio(f.color, b.base) < CALM_LIMITS.minFrameContrast) errors.push(`${label}:frame-contrast`);
    if (contrastRatio(e.text.labelColor, b.base) < CALM_LIMITS.minLabelContrast) errors.push(`${label}:label-contrast`);
    // 차분한 톤: 프레임 저채도, 광채 약하게, 펄스 없음
    if (hslSaturation(f.color) > CALM_LIMITS.maxFrameSaturation) errors.push(`${label}:frame-saturation`);
    if (!(b.glowOpacity >= 0 && b.glowOpacity <= CALM_LIMITS.maxGlowOpacity)) errors.push(`${label}:glow-opacity`);
    if (b.pulse !== 'none' || b.gradient !== 'radial') errors.push(`${label}:glow-style`);
    // 등급 모양 구분: 핍=등급순위, 색상 단독 구분 금지
    if (f.pips !== e.rank || e.accessibility.colorOnly !== false) errors.push(`${label}:shape-cue`);
    const sig = `${f.cornerShape}|${f.pips}|${f.ornamentShape}|${f.pattern}|${f.borderStyle}`;
    if (rarityShapes.has(e.rarity) && rarityShapes.get(e.rarity) !== sig) errors.push(`${label}:rarity-shape-inconsistent`);
    rarityShapes.set(e.rarity, sig);
    if (!byKindGlow.has(e.kind)) byKindGlow.set(e.kind, []);
    byKindGlow.get(e.kind).push({ rank: e.rank, glow: b.glowOpacity, width: f.widthPx });
    if (ic.iconId !== KIND_META[e.kind].iconId || ic.motif !== KIND_META[e.kind].motif) errors.push(`${label}:icon-mapping`);
    if (!(ic.scale > 0.5 && ic.scale <= 1) || ic.anchor !== 'center') errors.push(`${label}:icon-scale`);
  }
  // 완전성: 8×4 전 조합 존재
  for (const kind of EQUIPMENT_KINDS) {
    for (const rarity of RARITIES) {
      if (!seenPairs.has(`${kind}/${rarity}`)) errors.push(`catalog:missing:${kind}/${rarity}`);
    }
    const rows = (byKindGlow.get(kind) || []).slice().sort((a, b2) => a.rank - b2.rank);
    for (let i = 1; i < rows.length; i += 1) {
      if (rows[i].glow < rows[i - 1].glow) errors.push(`catalog:glow-not-monotonic:${kind}`);
      if (rows[i].width < rows[i - 1].width) errors.push(`catalog:width-not-monotonic:${kind}`);
    }
  }
  // 등급별 모양 서명이 서로 모두 달라야 한다 (색 없이도 구분 가능)
  const sigs = [...rarityShapes.values()];
  if (new Set(sigs).size !== sigs.length) errors.push('catalog:rarity-shapes-not-distinct');
  // 변조 거부: 구조가 그럴듯해도 정규 카탈로그와 다르면 거부
  if (errors.length === 0 && JSON.stringify(cat) !== JSON.stringify(BAG_ICON_RARITY_FRAMES)) {
    errors.push('catalog:tampered');
  }
  return { ok: errors.length === 0, errors };
}

export function getBagIconFrame(kind, rarity) {
  if (!EQUIPMENT_KINDS.includes(kind) || !RARITIES.includes(rarity)) return null;
  const found = BAG_ICON_RARITY_FRAMES.find((e) => e.kind === kind && e.rarity === rarity);
  return found ? deepFreeze(deepCopy(found)) : null;
}

export function listBagIconFrames(raw) {
  if (raw === undefined) return { ok: true, errors: [], frames: deepFreeze(deepCopy(BAG_ICON_RARITY_FRAMES)) };
  const input = snap(raw);
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, errors: ['shape'], frames: [] };
  if (!Object.keys(input).every((k) => k === 'kind' || k === 'rarity')) return { ok: false, errors: ['unknown-key'], frames: [] };
  if (input.kind !== undefined && !EQUIPMENT_KINDS.includes(input.kind)) return { ok: false, errors: ['bad-kind'], frames: [] };
  if (input.rarity !== undefined && !RARITIES.includes(input.rarity)) return { ok: false, errors: ['bad-rarity'], frames: [] };
  const frames = BAG_ICON_RARITY_FRAMES.filter(
    (e) => (input.kind === undefined || e.kind === input.kind) && (input.rarity === undefined || e.rarity === input.rarity),
  );
  return { ok: true, errors: [], frames: deepFreeze(deepCopy(frames)) };
}

// 상태(normal/selected/disabled/locked)까지 합친 렌더 메타. 어떤 상태에서도 모양 단서는 유지된다.
export function resolveBagIconFrame(raw) {
  const input = snap(raw);
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, errors: ['shape'] };
  if (!Object.keys(input).every((k) => ['kind', 'rarity', 'state'].includes(k))) return { ok: false, errors: ['unknown-key'] };
  const state = input.state === undefined ? 'normal' : input.state;
  if (!FRAME_STATES.includes(state)) return { ok: false, errors: ['bad-state'] };
  const base = getBagIconFrame(input.kind, input.rarity);
  if (!base) return { ok: false, errors: ['bad-kind-rarity'] };
  const dimmed = state === 'disabled' || state === 'locked';
  const resolved = {
    ...deepCopy(base),
    state,
    render: {
      // 선택: 라벨색 외곽 링을 프레임 바깥에 추가(등급 프레임 자체는 안 건드림)
      selectionRing: state === 'selected' ? { color: base.text.labelColor, widthPx: 2, offsetPx: 2 } : null,
      iconOpacity: dimmed ? 0.45 : 1,
      saturationScale: dimmed ? 0.35 : 1,
      glowOpacity: Math.round(base.background.glowOpacity * (dimmed ? 0.35 : 1) * 1000) / 1000,
      lockBadge: state === 'locked',
      // 비활성/잠금에서도 모서리·핍·장식은 그대로 — 등급 식별이 색에만 의존하지 않음
      shapeCuePreserved: true,
      pulse: 'none',
    },
  };
  return { ok: true, errors: [], frame: deepFreeze(resolved) };
}
