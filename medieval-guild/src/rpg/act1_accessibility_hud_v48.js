// act1_accessibility_hud_v48.js — HHH9 모바일 한손/큰글씨/색약 외곽선 HUD 프리셋 (순수 로직/데이터)
// 배정: PR #1 댓글 7908226247 HHH9. 신규 파일, 기존 index.html/dungeon3d.js/town_v45.js 무수정.
// 순수 ES module: DOM/Math.random 없음. 오염 입력은 descriptor 스냅샷으로 fail-closed.
// 숫자는 테스트 가설이며 본편 통합·실기기 표시는 미검증이다.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});

export const TOUCH_MIN_PX = 44;
export const TEXT_CONTRAST_MIN = 4.5;
export const OUTLINE_CONTRAST_MIN = 3;
export const FONT_MIN_PX = 12;

export const HANDEDNESS = Object.freeze(['two_hand', 'one_hand_right', 'one_hand_left']);
export const COLOR_VISION = Object.freeze(['normal', 'deuteranopia', 'protanopia', 'tritanopia', 'monochrome']);

// 색만으로 구분하지 않는다: 등급마다 모양+무늬를 함께 고정한다.
export const RARITY_MARKS = Object.freeze({
  common:    Object.freeze({ label: '일반', shape: 'circle',   pattern: 'solid' }),
  rare:      Object.freeze({ label: '희귀', shape: 'triangle', pattern: 'striped' }),
  epic:      Object.freeze({ label: '영웅', shape: 'diamond',  pattern: 'crosshatch' }),
  legendary: Object.freeze({ label: '전설', shape: 'star',     pattern: 'double' }),
});

const RARITY_COLORS = Object.freeze({
  normal:       Object.freeze({ common: '#c8c8c8', rare: '#3fa7ff', epic: '#b45cff', legendary: '#ffb02e' }),
  deuteranopia: Object.freeze({ common: '#c8c8c8', rare: '#2e7fe8', epic: '#8a5cff', legendary: '#f2c230' }),
  protanopia:   Object.freeze({ common: '#c8c8c8', rare: '#2e7fe8', epic: '#7a6cff', legendary: '#e8d23a' }),
  tritanopia:   Object.freeze({ common: '#c8c8c8', rare: '#2ec4a6', epic: '#e85c9a', legendary: '#ffb02e' }),
  monochrome:   Object.freeze({ common: '#9a9a9a', rare: '#c4c4c4', epic: '#e6e6e6', legendary: '#ffffff' }),
});

// 진영 외곽선: 색+선 모양(실선/점선/이중선) 동시 구분.
export const FACTION_OUTLINES = Object.freeze({
  friendly:     Object.freeze({ label: '아군', line: 'solid',  widthPx: 2 }),
  enemy:        Object.freeze({ label: '적',   line: 'dashed', widthPx: 3 }),
  interactable: Object.freeze({ label: '상호작용', line: 'double', widthPx: 2 }),
  boss:         Object.freeze({ label: '보스', line: 'dashed', widthPx: 4 }),
});

const FACTION_COLORS = Object.freeze({
  normal:       Object.freeze({ friendly: '#4ade80', enemy: '#f87171', interactable: '#facc15', boss: '#ef4444' }),
  deuteranopia: Object.freeze({ friendly: '#38bdf8', enemy: '#fb923c', interactable: '#facc15', boss: '#f97316' }),
  protanopia:   Object.freeze({ friendly: '#38bdf8', enemy: '#fbbf24', interactable: '#facc15', boss: '#f59e0b' }),
  tritanopia:   Object.freeze({ friendly: '#4ade80', enemy: '#fb7185', interactable: '#fda4af', boss: '#e11d48' }),
  monochrome:   Object.freeze({ friendly: '#e6e6e6', enemy: '#ffffff', interactable: '#c4c4c4', boss: '#ffffff' }),
});

export const HUD_ELEMENTS = Object.freeze([
  Object.freeze({ id: 'joystick',    label: '이동 조이스틱', interactive: true,  zone: 'thumb', baseSizePx: 96 }),
  Object.freeze({ id: 'attack',      label: '공격',         interactive: true,  zone: 'thumb', baseSizePx: 64 }),
  Object.freeze({ id: 'skill_1',     label: '스킬 1',       interactive: true,  zone: 'thumb', baseSizePx: 52 }),
  Object.freeze({ id: 'skill_2',     label: '스킬 2',       interactive: true,  zone: 'thumb', baseSizePx: 52 }),
  Object.freeze({ id: 'skill_3',     label: '스킬 3',       interactive: true,  zone: 'thumb', baseSizePx: 52 }),
  Object.freeze({ id: 'potion',      label: '물약',         interactive: true,  zone: 'thumb', baseSizePx: 48 }),
  Object.freeze({ id: 'interact',    label: '상호작용',     interactive: true,  zone: 'thumb', baseSizePx: 56 }),
  Object.freeze({ id: 'hp_bar',      label: '체력 바',      interactive: false, zone: 'top',   baseSizePx: 44 }),
  Object.freeze({ id: 'minimap',     label: '미니맵',       interactive: true,  zone: 'top',   baseSizePx: 88 }),
  Object.freeze({ id: 'quest',       label: '퀘스트 추적',  interactive: false, zone: 'info',  baseSizePx: 44 }),
  Object.freeze({ id: 'menu',        label: '메뉴',         interactive: true,  zone: 'top',   baseSizePx: 44 }),
  Object.freeze({ id: 'bag',         label: '가방',         interactive: true,  zone: 'top',   baseSizePx: 44 }),
]);
const ELEMENT_BY_ID = new Map(HUD_ELEMENTS.map((e) => [e.id, e]));

function preset(id, label, handedness, textScale, colorVision, extra = {}) {
  return Object.freeze({
    id, label, handedness, textScale, colorVision,
    touchScale: extra.touchScale ?? 1,
    reduceMotion: extra.reduceMotion ?? false,
    flashReduction: extra.flashReduction ?? false,
    textColor: '#ffffff',
    panelColor: '#14100c',
  });
}

export const ACCESSIBILITY_PRESETS = Object.freeze([
  preset('default', '기본', 'two_hand', 1, 'normal'),
  preset('one_hand_right', '오른손 한손', 'one_hand_right', 1, 'normal', { touchScale: 1.15 }),
  preset('one_hand_left', '왼손 한손', 'one_hand_left', 1, 'normal', { touchScale: 1.15 }),
  preset('large_text', '큰 글씨', 'two_hand', 1.3, 'normal', { touchScale: 1.1 }),
  preset('extra_large_text', '아주 큰 글씨', 'two_hand', 1.6, 'normal', { touchScale: 1.25 }),
  preset('colorblind_deuteranopia', '적록 색약(녹)', 'two_hand', 1, 'deuteranopia'),
  preset('colorblind_protanopia', '적록 색약(적)', 'two_hand', 1, 'protanopia'),
  preset('colorblind_tritanopia', '청황 색약', 'two_hand', 1, 'tritanopia'),
  preset('monochrome_outline', '흑백 외곽선', 'two_hand', 1.15, 'monochrome', { flashReduction: true }),
  preset('one_hand_large_colorblind', '한손+큰글씨+색약', 'one_hand_right', 1.3, 'deuteranopia',
    { touchScale: 1.25, reduceMotion: true, flashReduction: true }),
]);
const PRESET_BY_ID = new Map(ACCESSIBILITY_PRESETS.map((p) => [p.id, p]));

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function snapshot(value, depth = 0) {
  if (depth > 6) return undefined;
  if (value === null || typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, String(i));
      if (!d || !('value' in d)) return undefined;
      const v = snapshot(d.value, depth + 1);
      if (v === undefined && d.value !== undefined) return undefined;
      out.push(v);
    }
    return out;
  }
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return undefined;
    const out = {};
    for (const key of Object.keys(Object.getOwnPropertyDescriptors(value))) {
      if (FORBIDDEN_KEYS.has(key)) return undefined;
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !('value' in d)) return undefined;
      const v = snapshot(d.value, depth + 1);
      if (v === undefined && d.value !== undefined) return undefined;
      out[key] = v;
    }
    return out;
  }
  return undefined;
}

const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const HEX = /^#[0-9a-f]{6}$/i;

export function contrastRatio(fg, bg) {
  if (typeof fg !== 'string' || typeof bg !== 'string' || !HEX.test(fg) || !HEX.test(bg)) return null;
  const lum = (hex) => {
    const ch = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  };
  const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

export function validatePreset(raw) {
  const p = snapshot(raw);
  if (!p || typeof p !== 'object' || Array.isArray(p)) return { ok: false, reason: 'preset-shape' };
  if (typeof p.id !== 'string' || !/^[a-z][a-z0-9_]*$/.test(p.id)) return { ok: false, reason: 'preset-id' };
  if (typeof p.label !== 'string' || !/[가-힣]/.test(p.label)) return { ok: false, reason: 'preset-label' };
  if (!HANDEDNESS.includes(p.handedness)) return { ok: false, reason: 'handedness' };
  if (!COLOR_VISION.includes(p.colorVision)) return { ok: false, reason: 'color-vision' };
  if (!isFiniteNum(p.textScale) || p.textScale < 0.9 || p.textScale > 1.8) return { ok: false, reason: 'text-scale' };
  if (!isFiniteNum(p.touchScale) || p.touchScale < 1 || p.touchScale > 1.5) return { ok: false, reason: 'touch-scale' };
  if (typeof p.reduceMotion !== 'boolean' || typeof p.flashReduction !== 'boolean') return { ok: false, reason: 'flags' };
  if (typeof p.textColor !== 'string' || typeof p.panelColor !== 'string'
      || !HEX.test(p.textColor) || !HEX.test(p.panelColor)) return { ok: false, reason: 'colors' };
  if (contrastRatio(p.textColor, p.panelColor) < TEXT_CONTRAST_MIN) return { ok: false, reason: 'text-contrast' };
  if (p.handedness !== 'two_hand' && p.touchScale < 1.1) return { ok: false, reason: 'one-hand-touch' };
  if (Math.round(FONT_MIN_PX * p.textScale) < FONT_MIN_PX) return { ok: false, reason: 'font-min' };
  return { ok: true, preset: p };
}

export function validateCatalog(raw = ACCESSIBILITY_PRESETS) {
  const list = snapshot(raw);
  if (!Array.isArray(list) || list.length === 0) return { ok: false, reason: 'catalog-shape' };
  const seen = new Set();
  for (const p of list) {
    const v = validatePreset(p);
    if (!v.ok) return { ok: false, reason: v.reason, id: p && p.id };
    if (seen.has(p.id)) return { ok: false, reason: 'duplicate-id', id: p.id };
    seen.add(p.id);
  }
  for (const id of PRESET_BY_ID.keys()) if (!seen.has(id)) return { ok: false, reason: 'missing-preset', id };
  const shapes = new Set(), patterns = new Set();
  for (const m of Object.values(RARITY_MARKS)) { shapes.add(m.shape); patterns.add(m.pattern); }
  if (shapes.size !== 4 || patterns.size !== 4) return { ok: false, reason: 'rarity-marks' };
  for (const vision of COLOR_VISION) {
    for (const color of Object.values(FACTION_COLORS[vision])) {
      if (contrastRatio(color, '#14100c') < OUTLINE_CONTRAST_MIN) return { ok: false, reason: 'outline-contrast', vision };
    }
  }
  return { ok: true, count: list.length };
}

export function getPreset(id) {
  if (typeof id !== 'string' || FORBIDDEN_KEYS.has(id)) return null;
  return PRESET_BY_ID.get(id) ?? null;
}

export function listPresets() {
  return ACCESSIBILITY_PRESETS.map((p) => ({ id: p.id, label: p.label }));
}

export function resolveSettings(raw) {
  const s = snapshot(raw ?? {});
  if (!s || typeof s !== 'object' || Array.isArray(s)) return { ok: false, reason: 'settings-shape' };
  const handedness = s.handedness ?? 'two_hand';
  const colorVision = s.colorVision ?? 'normal';
  const textScale = s.textScale ?? 1;
  if (!HANDEDNESS.includes(handedness)) return { ok: false, reason: 'handedness' };
  if (!COLOR_VISION.includes(colorVision)) return { ok: false, reason: 'color-vision' };
  if (!isFiniteNum(textScale) || textScale < 0.9 || textScale > 1.8) return { ok: false, reason: 'text-scale' };
  const touchScale = handedness === 'two_hand' ? Math.max(1, textScale * 0.9) : Math.max(1.15, textScale * 0.95);
  const derived = {
    id: 'custom', label: '사용자 설정', handedness, colorVision, textScale,
    touchScale: Math.min(1.5, Math.round(touchScale * 100) / 100),
    reduceMotion: s.reduceMotion === true,
    flashReduction: s.flashReduction === true,
    textColor: '#ffffff', panelColor: '#14100c',
  };
  const v = validatePreset(derived);
  return v.ok ? { ok: true, preset: derived } : v;
}

export function rarityStyle(colorVision, rarity) {
  if (!COLOR_VISION.includes(colorVision)) return null;
  const mark = Object.hasOwn(RARITY_MARKS, rarity) ? RARITY_MARKS[rarity] : null;
  if (!mark) return null;
  return { rarity, label: mark.label, color: RARITY_COLORS[colorVision][rarity], shape: mark.shape, pattern: mark.pattern };
}

export function factionOutline(colorVision, faction) {
  if (!COLOR_VISION.includes(colorVision)) return null;
  const o = Object.hasOwn(FACTION_OUTLINES, faction) ? FACTION_OUTLINES[faction] : null;
  if (!o) return null;
  return { faction, label: o.label, color: FACTION_COLORS[colorVision][faction], line: o.line, widthPx: o.widthPx };
}

// 뷰포트 배치 계획. 축소해서 욱여넣지 않는다: 안 들어가면 fail-closed.
// 좌/우 한손은 서로 거울상이어야 한다.
export function planLayout(raw) {
  const input = snapshot(raw);
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, reason: 'layout-shape' };
  const p = typeof input.presetId === 'string' ? getPreset(input.presetId)
    : (input.preset ? validatePreset(input.preset).preset : null);
  if (!p) return { ok: false, reason: 'preset-unknown' };
  const { widthPx, heightPx } = input;
  if (!isFiniteNum(widthPx) || !isFiniteNum(heightPx) || widthPx < 320 || heightPx < 480
      || widthPx > 4096 || heightPx > 4096) return { ok: false, reason: 'viewport' };

  const margin = 12;
  const fontPx = Math.round(14 * p.textScale);
  const smallFontPx = Math.round(FONT_MIN_PX * p.textScale);
  // 조이스틱은 이미 커서 확대 상한 1.1배 — 좁은 화면에서 액션 열과 겹치지 않게.
  const sizeOf = (el) => Math.max(el.interactive ? TOUCH_MIN_PX : 0,
    Math.round(el.baseSizePx * (el.interactive ? Math.min(p.touchScale, el.id === 'joystick' ? 1.1 : 1.5) : 1)));

  const placed = [];
  const put = (el, x, y) => placed.push({
    id: el.id, label: el.label, x: Math.round(x), y: Math.round(y),
    sizePx: sizeOf(el), interactive: el.interactive, zone: el.zone,
  });

  const thumbRight = p.handedness !== 'one_hand_left';
  const topSideX = (size) => (thumbRight ? widthPx - margin - size : margin);
  put(ELEMENT_BY_ID.get('hp_bar'), thumbRight ? margin : widthPx - margin - sizeOf(ELEMENT_BY_ID.get('hp_bar')), margin);
  put(ELEMENT_BY_ID.get('minimap'), topSideX(sizeOf(ELEMENT_BY_ID.get('minimap'))), margin);
  put(ELEMENT_BY_ID.get('menu'), topSideX(sizeOf(ELEMENT_BY_ID.get('menu'))),
    margin + sizeOf(ELEMENT_BY_ID.get('minimap')) + 8);
  put(ELEMENT_BY_ID.get('bag'), topSideX(sizeOf(ELEMENT_BY_ID.get('bag'))),
    margin + sizeOf(ELEMENT_BY_ID.get('minimap')) + 8 + sizeOf(ELEMENT_BY_ID.get('menu')) + 8);
  put(ELEMENT_BY_ID.get('quest'), thumbRight ? margin : widthPx - margin - sizeOf(ELEMENT_BY_ID.get('quest')),
    margin + sizeOf(ELEMENT_BY_ID.get('hp_bar')) + 8);

  const joy = ELEMENT_BY_ID.get('joystick');
  const actions = ['attack', 'skill_1', 'skill_2', 'skill_3', 'potion', 'interact']
    .map((id) => ELEMENT_BY_ID.get(id));
  if (p.handedness === 'two_hand') {
    put(joy, margin, heightPx - margin - sizeOf(joy));
    const rows = [['attack', 'potion', 'interact'], ['skill_1', 'skill_2', 'skill_3']]
      .map((row) => row.map((id) => ELEMENT_BY_ID.get(id)));
    let yBottom = heightPx - margin;
    for (const row of rows) {
      const rowH = Math.max(...row.map(sizeOf));
      let x = widthPx - margin;
      for (const el of row) { x -= sizeOf(el); put(el, x, yBottom - sizeOf(el)); x -= 8; }
      if (x + 8 < margin + sizeOf(joy)) return { ok: false, reason: 'layout-overflow' };
      yBottom -= rowH + 8;
    }
  } else {
    const colW = Math.max(...actions.map(sizeOf), sizeOf(joy));
    const rows = [joy, ...actions];
    let y = heightPx - margin;
    let col = 0;
    for (const el of rows) {
      const size = sizeOf(el);
      if (col === 0) y -= size;
      const x = thumbRight
        ? widthPx - margin - colW - col * (colW + 8) + (colW - size)
        : margin + col * (colW + 8);
      put(el, x, y);
      col = 1 - col;
      if (col === 0) y -= 8;
    }
    if (y < heightPx * 0.35) return { ok: false, reason: 'layout-overflow' };
  }

  for (const a of placed) {
    if (a.x < 0 || a.y < 0 || a.x + a.sizePx > widthPx || a.y + a.sizePx > heightPx) {
      return { ok: false, reason: 'layout-out-of-bounds', id: a.id };
    }
    if (a.interactive && a.sizePx < TOUCH_MIN_PX) return { ok: false, reason: 'touch-min', id: a.id };
  }
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      const a = placed[i], b = placed[j];
      if (a.x < b.x + b.sizePx && b.x < a.x + a.sizePx && a.y < b.y + b.sizePx && b.y < a.y + a.sizePx) {
        return { ok: false, reason: 'layout-overlap', ids: [a.id, b.id] };
      }
    }
  }

  return {
    ok: true,
    presetId: p.id,
    handedness: p.handedness,
    colorVision: p.colorVision,
    fontPx,
    smallFontPx,
    reduceMotion: p.reduceMotion,
    flashReduction: p.flashReduction,
    elements: placed,
    rarity: Object.keys(RARITY_MARKS).map((r) => rarityStyle(p.colorVision, r)),
    factions: Object.keys(FACTION_OUTLINES).map((f) => factionOutline(p.colorVision, f)),
    verification: VERIFICATION_LEVELS,
  };
}
